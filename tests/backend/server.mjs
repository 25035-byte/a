// Local stand-in for Supabase, for end-to-end tests: real Postgres + the real migrations,
// with thin emulations of PostgREST rpc, auth, storage and realtime. Not for production.
import http from 'node:http'; import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
import pg from 'pg'; import { WebSocketServer } from 'ws';
const db = new pg.Pool({ connectionString: process.env.DB ?? 'postgres://postgres@127.0.0.1:5499/mj' });
const FILES = process.env.FILES ?? '/tmp/mj-files'; const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const enc = (o) => 'x.' + Buffer.from(JSON.stringify(o)).toString('base64url') + '.x';
const dec = (t) => { try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url')); } catch { return null; } };
const claims = (req) => dec((req.headers.authorization ?? '').replace('Bearer ', ''));
const read = (req) => new Promise((r) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
async function as(cl, headers, fn) {
  const c = await db.connect();
  try {
    await c.query('begin'); await c.query(`select set_config('request.jwt.claims',$1,true), set_config('request.headers',$2,true)`, [JSON.stringify(cl ?? {}), JSON.stringify({ 'x-forwarded-for': headers['x-forwarded-for'] ?? '127.0.0.1' })]);
    await c.query(`set local role ${cl?.role ?? 'anon'}`); const r = await fn(c); await c.query('commit'); return r;
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}
const call = (c, fn, args) => { const k = Object.keys(args); return c.query(`select public."${fn}"(${k.map((x, i) => `"${x}" := $${i + 1}`)}) v`, k.map((x) => { const v = args[x]; return v && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : v; })).then((r) => r.rows[0]?.v ?? null); };
const svc = { role: 'service_role' };
const session = async (uid, ua) => { const { rows } = await db.query('insert into auth.sessions(user_id,user_agent) values ($1,$2) returning id', [uid, ua]); return rows[0].id; };
const token = (uid, sid) => enc({ sub: uid, session_id: sid, role: 'authenticated' });
const code = () => crypto.randomBytes(10).toString('hex').toUpperCase().replace(/[01]/g, 'A').match(/.{5}/g).join('-');
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'); const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const send = (s, b, h = {}) => { res.writeHead(s, { 'content-type': 'application/json', ...H, ...h }); res.end(Buffer.isBuffer(b) ? b : JSON.stringify(b)); };
  if (req.method === 'OPTIONS') return send(200, {});
  try {
    let m;
    if ((m = /^\/rest\/v1\/rpc\/(\w+)$/.exec(u.pathname))) { const b = JSON.parse((await read(req)).toString() || '{}'); return send(200, await as(claims(req), req.headers, (c) => call(c, m[1], b))); }
    if (u.pathname === '/functions/v1/account') {
      const b = JSON.parse(await read(req));
      if (b.action === 'register') {
        if (!(await as(svc, {}, (c) => call(c, 'username_available', { u: b.username })))) return send(400, { error: 'username_taken' });
        if (!(await as(svc, {}, (c) => call(c, 'svc_phone_free', { p_phone: b.phone ?? '' })))) return send(400, { error: 'phone_taken' });
        const k = code(); const { rows } = await db.query('insert into auth.users(email,pw) values ($1,$2) returning id', [b.username.toLowerCase(), sha(b.password)]);
        try { await as(svc, {}, (c) => call(c, 'svc_register', { p_id: rows[0].id, p: { ...b, recovery_hash: sha(k) } })); await as(svc, {}, (c) => call(c, 'svc_set_phone', { p_id: rows[0].id, p_phone: b.phone })); } catch (e) { await db.query('delete from auth.users where id=$1', [rows[0].id]); throw e; }
        return send(200, { code: k });
      }
      if (b.action === 'recover') { const x = await as(svc, {}, (c) => call(c, 'svc_find', { p_id: b.id })); if (x?.hash !== sha(b.code)) return send(400, { error: 'bad_recovery' }); const k = code(); await db.query('update auth.users set pw=$2 where id=$1', [x.id, sha(b.password)]); await as(svc, {}, (c) => call(c, 'svc_set_recovery', { p_id: x.id, h: sha(k) })); await as(svc, {}, (c) => call(c, 'svc_drop_sessions', { p_id: x.id })); return send(200, { code: k, username: x.username }); }
      const cl = claims(req); const { rows } = await db.query('select 1 from auth.users where id=$1 and pw=$2', [cl.sub, sha(b.password)]); if (!rows[0]) return send(400, { error: 'bad_password' });
      if (b.action === 'change_password') await db.query('update auth.users set pw=$2 where id=$1', [cl.sub, sha(b.new_password)]);
      if (b.action === 'set_phone') await as(svc, {}, (c) => call(c, 'svc_set_phone', { p_id: cl.sub, p_phone: b.phone }));
      if (b.action === 'delete') await db.query('delete from auth.users where id=$1', [cl.sub]);
      if (b.action === 'new_code') { const k = code(); await as(svc, {}, (c) => call(c, 'svc_set_recovery', { p_id: cl.sub, h: sha(k) })); return send(200, { code: k }); }
      return send(200, { ok: true });
    }
    if ((m = /^\/api\/auth\/(\w+)$/.exec(u.pathname))) {
      const ck = (v, age) => ({ 'set-cookie': `mj_rt=${v}; Path=/api/auth; HttpOnly; SameSite=Strict; Max-Age=${age}` }); const rt = /mj_rt=([^;]+)/.exec(req.headers.cookie ?? '')?.[1]; const raw = await read(req);
      if (m[1] === 'login') { const b = JSON.parse(raw); const x = await as(svc, {}, (c) => call(c, 'svc_find', { p_id: String(b.username) })); const { rows } = await db.query('select id from auth.users where id=$1 and pw=$2', [x?.id ?? null, sha(b.password)]); if (!rows[0]) return send(400, { error: 'bad_login' }); const sid = await session(rows[0].id, req.headers['user-agent']); return send(200, { token: token(rows[0].id, sid), expires_in: 3600, user_id: rows[0].id }, ck(rows[0].id + '.' + sid, 9e6)); }
      if (m[1] === 'refresh') { if (!rt) return send(200, { token: null }); const [id, sid] = rt.split('.'); const { rows } = await db.query('select 1 from auth.sessions where id=$1', [sid]); return rows[0] ? send(200, { token: token(id, sid), expires_in: 3600, user_id: id }) : send(200, { token: null }, ck('', 0)); }
      if (rt) await db.query('delete from auth.sessions where id=$1', [rt.split('.')[1]]); return send(200, { ok: true }, ck('', 0));
    }
    if ((m = /^\/storage\/v1\/object\/(public\/|authenticated\/)?(media|chat)\/(.+)$/.exec(u.pathname))) {
      const f = path.join(FILES, m[2], m[3]);
      if (req.method === 'POST') { const b = await read(req); const cl = claims(req); await as(cl, {}, (c) => c.query('insert into storage.objects(bucket_id,name,owner_id,metadata) values ($1,$2,$3,$4)', [m[2], m[3], cl.sub, { size: b.length }])); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); return send(200, { Key: m[3] }); }
      if (m[2] === 'chat') { const r = await as(claims(req), {}, (c) => c.query('select 1 from storage.objects where bucket_id=$1 and name=$2', ['chat', m[3]])); if (!r.rows[0]) return send(400, { message: 'not found' }); }
      return send(200, fs.readFileSync(f), { 'content-type': f.endsWith('webp') ? 'image/webp' : f.endsWith('jpg') ? 'image/jpeg' : 'audio/webm' });
    }
    send(404, { message: 'nope' });
  } catch (e) { send(400, { message: e.message, code: e.code }); }
});
// Realtime: Phoenix channels protocol, private topics checked with the same can_topic() policy function
const wss = new WebSocketServer({ server }); const subs = new Set();
wss.on('connection', (ws) => {
  ws.topics = new Map(); subs.add(ws); ws.on('close', () => subs.delete(ws));
  const out = (arr, v1) => ws.send(JSON.stringify(v1 ? { join_ref: arr[0], ref: arr[1], topic: arr[2], event: arr[3], payload: arr[4] } : arr));
  ws.on('message', async (raw, bin) => {
    let d;
    if (bin) { const [, a, b, c, e, m, js] = raw; let o = 7; const cut = (n) => raw.subarray(o, (o += n)).toString(); const jr = cut(a), rf = cut(b), tp = cut(c), ue = cut(e); cut(m); d = [jr, rf, tp, 'broadcast', { type: 'broadcast', event: ue, payload: js ? JSON.parse(raw.subarray(o)) : null }]; }
    else d = JSON.parse(raw); const v1 = !Array.isArray(d); ws.v1 = v1; if (v1) d = [d.join_ref, d.ref, d.topic, d.event, d.payload]; const [jr, ref, topic, ev, p] = d; const t = topic.replace(/^realtime:/, '');
    if (ev === 'phx_join') { const cl = dec(p.access_token ?? ''); const ok = cl && (await as(cl, {}, (c) => call(c, 'can_topic', { t, speak: false }))); if (ok) { ws.topics.set(t, jr); ws.claims = cl; } return out([jr, ref, topic, 'phx_reply', ok ? { status: 'ok', response: { postgres_changes: [] } } : { status: 'error', response: { reason: 'Unauthorized' } }], v1); }
    if (ev === 'phx_leave') ws.topics.delete(t);
    if (ev === 'broadcast' && ws.topics.has(t) && (await as(ws.claims, {}, (c) => call(c, 'can_topic', { t, speak: true })))) for (const o of subs) if (o !== ws && o.topics.has(t)) o.send(JSON.stringify(o.v1 ? { join_ref: null, ref: null, topic, event: 'broadcast', payload: p } : [null, null, topic, 'broadcast', p]));
    if (ref) out([jr, ref, topic, 'phx_reply', { status: 'ok', response: {} }], v1);
  });
});
const l = new pg.Client({ connectionString: process.env.DB ?? 'postgres://postgres@127.0.0.1:5499/mj' }); await l.connect(); await l.query('listen rt');
l.on('notification', (n) => { const { topic, event, payload } = JSON.parse(n.payload); for (const o of subs) if (o.topics.has(topic)) { const pl = { type: 'broadcast', event, payload }; o.send(JSON.stringify(o.v1 ? { join_ref: null, ref: null, topic: 'realtime:' + topic, event: 'broadcast', payload: pl } : [null, null, 'realtime:' + topic, 'broadcast', pl])); } });
server.listen(process.env.PORT ?? 5480, () => console.log('test backend ready'));
