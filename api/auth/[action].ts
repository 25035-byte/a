// Keeps the long-lived refresh token in an HttpOnly cookie. The browser's scripts only ever
// hold the short-lived access token, in memory.
import type { IncomingMessage, ServerResponse } from 'node:http';

type Req = IncomingMessage & { query: Record<string, string>; body?: Record<string, unknown> };
// Public values, the same ones the browser receives. Environment variables override them.
const BASE = process.env.VITE_SUPABASE_URL || 'https://fgvpmnlluqvxcwhcramp.supabase.co';
const KEY = process.env.VITE_SUPABASE_KEY || 'sb_publishable_B77lA3mB5RZmtIm_77fnuw_qjjkjHmq';
const COOKIE = 'mj_rt';

export default async function handler(req: Req, res: ServerResponse) {
  const send = (status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(body));
  };
  const setCookie = (v: string, age: number) =>
    res.setHeader('set-cookie', `${COOKIE}=${v}; Path=/api/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`);

  // CSRF: same-origin JSON POSTs only, on top of SameSite=Strict
  const origin = req.headers.origin;
  if (req.method !== 'POST' || !origin || new URL(origin).host !== req.headers.host || !String(req.headers['content-type']).includes('application/json')) {
    return send(403, { error: 'forbidden' });
  }
  const headers = { apikey: KEY, 'content-type': 'application/json', 'user-agent': String(req.headers['user-agent'] ?? '') };
  const cookie = /(?:^|;\s*)mj_rt=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
  const open = (s: { access_token: string; refresh_token: string; expires_in: number; user: { id: string } }) => {
    setCookie(encodeURIComponent(s.refresh_token), 60 * 60 * 24 * 60);
    send(200, { token: s.access_token, expires_in: s.expires_in, user_id: s.user.id });
  };

  try {
    if (req.query.action === 'login') {
      const username = String(req.body?.username ?? '').trim().toLowerCase().replace(/^@/, '');
      const password = String(req.body?.password ?? '');
      if (!/^[a-z][a-z0-9_]{2,19}$/.test(username) || !password) return send(400, { error: 'bad_login' });
      const limit = await fetch(`${BASE}/rest/v1/rpc/login_attempt`, { method: 'POST', headers, body: JSON.stringify({ p_username: username }) });
      if (!limit.ok) return send(429, { error: 'rate_limited' });
      const r = await fetch(`${BASE}/auth/v1/token?grant_type=password`, { method: 'POST', headers, body: JSON.stringify({ email: `${username}@users.majhoul.invalid`, password }) });
      if (!r.ok) return send(r.status === 429 ? 429 : 400, { error: r.status === 429 ? 'rate_limited' : 'bad_login' });
      return open(await r.json());
    }
    if (req.query.action === 'refresh') {
      if (!cookie) return send(200, { token: null });
      const r = await fetch(`${BASE}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers, body: JSON.stringify({ refresh_token: decodeURIComponent(cookie) }) });
      if (r.ok) return open(await r.json());
      if (r.status === 429 || r.status >= 500) return send(503, { error: 'network' }); // keep the session: this is not the member's fault
      setCookie('', 0);
      return send(200, { token: null });
    }
    if (req.query.action === 'logout') {
      const token = String(req.headers.authorization ?? '');
      if (token) await fetch(`${BASE}/auth/v1/logout?scope=local`, { method: 'POST', headers: { ...headers, authorization: token } }).catch(() => undefined);
      setCookie('', 0);
      return send(200, { ok: true });
    }
    return send(404, { error: 'not_found' });
  } catch {
    return send(502, { error: 'network' });
  }
}
