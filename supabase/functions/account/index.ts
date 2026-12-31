// Account operations that need the service role: login by number or username, register, recover, change password, new code, delete.
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const db = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "content-type": "application/json", "cache-control": "no-store" } });
const fail = (code: string, status = 400) => json({ error: code }, status);

const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const cleanCode = (c: string) => c.toUpperCase().replace(/[^A-Z2-9]/g, "");
function newCode() { // 100 bits, no look-alike characters
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const c = [...crypto.getRandomValues(new Uint8Array(20))].map((b) => A[b % 32]).join("");
  return c.match(/.{5}/g)!.join("-");
}
// .invalid can never receive mail, so no mailbox can take an account over.
const mail = (u: string) => `${u.toLowerCase()}@users.majhoul.invalid`;

async function rpc(fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}
async function passwordOk(username: string, password: string) {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" }, body: JSON.stringify({ email: mail(username), password }) });
  if (!r.ok) { await r.body?.cancel(); return false; }
  const s = await r.json();
  await fetch(`${URL_}/auth/v1/logout?scope=local`, { method: "POST", headers: { apikey: ANON, authorization: `Bearer ${s.access_token}` } });
  return true;
}
async function human(token: unknown, ip: string) {
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  if (!secret) return true;
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: new URLSearchParams({ secret, response: String(token ?? ""), remoteip: ip }) });
  return (await r.json()).success === true;
}
const goodPassword = (p: unknown): p is string => typeof p === "string" && p.length >= 8 && p.length <= 72;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("bad_input", 405);
  try {
    const b = await req.json();
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
    const ipKey = (await sha(ip + new Date().toISOString().slice(0, 10))).slice(0, 24);

    // The number is matched here, on the server. The answer never says whether it exists.
    if (b.action === "login") {
      const id = String(b.id ?? "").slice(0, 40), password = String(b.password ?? "");
      await rpc("svc_limit", { k: "login:" + (await sha(id.toLowerCase().replace(/[\s@+.-]/g, ""))), max_hits: 20, secs: 600 });
      const u = await rpc("svc_find", { p_id: id });
      const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json", "user-agent": req.headers.get("user-agent") ?? "" }, body: JSON.stringify({ email: mail(u?.username ?? "nobody"), password: password || "x" }) });
      if (!r.ok) { await r.body?.cancel(); return fail(r.status === 429 ? "rate_limited" : "bad_login", r.status === 429 ? 429 : 400); }
      const s = await r.json();
      return json({ access_token: s.access_token, refresh_token: s.refresh_token, expires_in: s.expires_in, user: { id: s.user.id } });
    }

    if (b.action === "register") {
      if (b.website) return fail("bad_input"); // honeypot
      if (!goodPassword(b.password)) return fail("weak_password");
      if (!["18+", "13-17"].includes(b.age)) return fail("too_young");
      if (!["male", "female"].includes(b.gender)) return fail("bad_input");
      // Mobile carriers share addresses, so the limit is per hour rather than per person
      await rpc("svc_limit", { k: "reg:" + ipKey, max_hits: 15, secs: 3600 });
      if (!(await human(b.turnstile, ip))) return fail("captcha");
      const username = String(b.username ?? "").toLowerCase();
      if (!(await rpc("username_available", { u: username }))) return fail("username_taken");
      if (!(await rpc("svc_phone_free", { p_phone: String(b.phone ?? "") }))) return fail("phone_taken");
      const code = newCode();
      const { data, error } = await db.auth.admin.createUser({ email: mail(username), password: b.password, email_confirm: true });
      if (error || !data.user) return fail(error?.code === "email_exists" ? "username_taken" : error?.code === "weak_password" ? "weak_password" : "server");
      try {
        await rpc("svc_register", { p_id: data.user.id, p: { username, name: b.name, avatar: b.avatar, lang: b.lang, interests: b.interests ?? [], age: b.age, gender: b.gender, recovery_hash: await sha(cleanCode(code)) } });
        await rpc("svc_set_phone", { p_id: data.user.id, p_phone: String(b.phone) });
      } catch (e) {
        await db.auth.admin.deleteUser(data.user.id);
        throw e;
      }
      return json({ code });
    }

    if (b.action === "recover") {
      await rpc("svc_limit", { k: "rec:" + ipKey, max_hits: 10, secs: 3600 });
      const id = String(b.id ?? b.username ?? "").slice(0, 40);
      await rpc("svc_limit", { k: "recu:" + (await sha(id.toLowerCase().replace(/[\s@+.-]/g, ""))), max_hits: 10, secs: 3600 });
      if (!goodPassword(b.password)) return fail("weak_password");
      const u = await rpc("svc_find", { p_id: id });
      if (!u?.hash || u.hash !== (await sha(cleanCode(String(b.code ?? ""))))) return fail("bad_recovery");
      const { error } = await db.auth.admin.updateUserById(u.id, { password: b.password });
      if (error) return fail("weak_password");
      const code = newCode();
      await rpc("svc_set_recovery", { p_id: u.id, h: await sha(cleanCode(code)) });
      await rpc("svc_drop_sessions", { p_id: u.id });
      return json({ code, username: u.username });
    }

    // Everything below acts on the signed-in account and asks for the password again
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer /i, "");
    const { data: who } = await db.auth.getUser(token);
    if (!who.user) return fail("auth_required", 401);
    const me = await rpc("svc_user_by_id", { p_id: who.user.id });
    if (!me) return fail("auth_required", 401);
    await rpc("svc_limit", { k: "acct:" + me.id, max_hits: 10, secs: 900 });
    if (!(await passwordOk(me.username, String(b.password ?? "")))) return fail("bad_password");

    if (b.action === "change_password") {
      if (!goodPassword(b.new_password)) return fail("weak_password");
      const { error } = await db.auth.admin.updateUserById(me.id, { password: b.new_password });
      if (error) return fail("weak_password");
      const sid = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).session_id;
      await rpc("svc_drop_sessions", { p_id: me.id, keep: sid });
      return json({ ok: true });
    }
    if (b.action === "set_phone") {
      await rpc("svc_set_phone", { p_id: me.id, p_phone: String(b.phone ?? "") });
      return json({ ok: true });
    }
    if (b.action === "new_code") {
      const code = newCode();
      await rpc("svc_set_recovery", { p_id: me.id, h: await sha(cleanCode(code)) });
      return json({ code });
    }
    if (b.action === "delete") {
      const { error } = await db.auth.admin.deleteUser(me.id);
      return error ? fail("server", 500) : json({ ok: true });
    }
    return fail("bad_input");
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return fail(/^[a-z_]+$/.test(m) ? m : "server");
  }
});
