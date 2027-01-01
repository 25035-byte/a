import { useStore } from './store';
import type { Me } from './types';

// Public by design: every permission is enforced inside the database.
const BASE = (import.meta.env.VITE_SUPABASE_URL as string) || 'https://fgvpmnlluqvxcwhcramp.supabase.co';
const KEY = (import.meta.env.VITE_SUPABASE_KEY as string) || 'sb_publishable_B77lA3mB5RZmtIm_77fnuw_qjjkjHmq';
export { BASE, KEY };
const TENTS_BASE = (import.meta.env.VITE_TENTS_BRIDGE_URL as string) || 'https://brxhxiudrrjrkljvqyjf.supabase.co/functions/v1/tent-bridge';
const TENTS_PUBLIC = (import.meta.env.VITE_TENTS_PUBLIC_KEY as string) || '';

// The access token lives in memory only. The refresh token is an HttpOnly cookie that scripts cannot read.
let token: string | null = null;
let expires = 0;
let refreshing: Promise<string | null> | null = null;
export const getToken = () => (token && Date.now() < expires - 60_000 ? Promise.resolve(token) : token || hinted() ? refresh() : Promise.resolve(null));
const hinted = () => { try { return localStorage.getItem('mj_in') === '1'; } catch { return true; } };
const hint = (on: boolean) => { try { if (on) localStorage.setItem('mj_in', '1'); else localStorage.removeItem('mj_in'); } catch { /* private mode */ } };

async function call(url: string, body: unknown, headers: Record<string, string> = {}) {
  let r: Response;
  try {
    r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  } catch { throw new Error('network'); }
  const text = await r.text();
  let data: { error?: string; message?: string } | null = null;
  try { data = text ? JSON.parse(text) : null; } catch { throw new Error(r.ok ? 'server' : 'network'); }
  if (!r.ok) throw new Error(data?.error ?? data?.message ?? 'server');
  return data as unknown;
}
const auth = (action: string, body: unknown = {}, headers = {}) => call(`/api/auth/${action}`, body, headers) as Promise<{ token: string | null; expires_in: number }>;
const take = (s: { token: string | null; expires_in: number }) => { token = s.token; expires = Date.now() + (s.expires_in ?? 0) * 1000; hint(!!token); return token; };

function refresh(): Promise<string | null> {
  // one refresh at a time, across tabs too, because each refresh token is single-use
  const go = () => auth('refresh').then(take);
  refreshing ??= (navigator.locks ? navigator.locks.request('mj-refresh', go) : go()).finally(() => { refreshing = null; }) as Promise<string | null>;
  return refreshing;
}

export async function rpc<R = unknown>(fn: string, args: Record<string, unknown> = {}, retry = true): Promise<R> {
  const t = await getToken();
  try {
    const isTent = fn === 'tents_list' || fn.startsWith('tent_');
    return (await call(isTent ? TENTS_BASE : `${BASE}/rest/v1/rpc/${fn}`, isTent ? {action:fn,args} : args, { ...(isTent?(TENTS_PUBLIC?{apikey:TENTS_PUBLIC}:{}):{apikey:KEY}), ...(t ? { authorization: `Bearer ${t}` } : {}) })) as R;
  } catch (e) {
    const m = (e as Error).message;
    if ((m === 'auth_required' || /jwt/i.test(m)) && t && retry) { expires = 0; if (await refresh()) return rpc(fn, args, false); }
    if (m === 'auth_required' && useStore.getState().status === 'in') signedOut();
    if (m === 'banned') useStore.setState({ status: 'banned' });
    throw e;
  }
}
export const account = async <R = { code: string }>(action: string, body: Record<string, unknown>) => {
  const t = await getToken();
  return call(`${BASE}/functions/v1/account`, { action, ...body }, { apikey: KEY, ...(t ? { authorization: `Bearer ${t}` } : {}) }) as Promise<R>;
};

const onOut = new Set<() => void>();
export const onSignOut = (f: () => void) => { onOut.add(f); };
function signedOut() { token = null; hint(false); onOut.forEach((f) => f()); useStore.setState({ status: 'guest', me: null }); }

export async function loadMe() {
  const me = await rpc<Me>('me_get');
  useStore.setState({ me, status: 'in' });
  return me;
}
export async function boot() {
  try {
    if (!(await getToken())) return useStore.setState({ status: 'guest' });
    await loadMe();
  } catch (e) {
    const s = useStore.getState().status;
    if ((e as Error).message === 'network') { setTimeout(boot, 3000); return; }
    if (s !== 'banned') useStore.setState({ status: 'guest' });
  }
}
export async function login(username: string, password: string) {
  take(await auth('login', { username, password }));
  await rpc('reactivate');
  return loadMe();
}
export async function logout() {
  await auth('logout', {}, token ? { authorization: `Bearer ${token}` } : {}).catch(() => undefined);
  signedOut();
}

export const mediaUrl = (path: string) => `${BASE}/storage/v1/object/public/media/${path}`;
/** Upload with progress. File names are random, so a public URL never says who posted it. */
export async function upload(bucket: 'media' | 'chat', prefix: string, blob: Blob, onProgress?: (p: number) => void): Promise<string> {
  const type = blob.type.split(';')[0];
  const ext = ({ 'image/webp': 'webp', 'image/jpeg': 'jpg', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' } as Record<string, string>)[type] ?? 'webm';
  const path = `${prefix}/${crypto.randomUUID()}.${ext}`;
  const t = await getToken();
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${BASE}/storage/v1/object/${bucket}/${path}`);
    x.setRequestHeader('apikey', KEY); x.setRequestHeader('authorization', `Bearer ${t}`);
    x.setRequestHeader('content-type', type); x.setRequestHeader('cache-control', 'max-age=31536000');
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => (x.status < 300 ? ok(path) : no(new Error('server')));
    x.onerror = () => no(new Error('network'));
    x.send(blob);
  });
}
const files = new Map<string, Promise<string>>();
/** Private chat files are fetched with the member's token and kept as in-memory object URLs. */
export function chatFile(path: string) {
  let f = files.get(path);
  if (!f) {
    f = getToken().then((t) => fetch(`${BASE}/storage/v1/object/authenticated/chat/${path}`, { headers: { apikey: KEY, authorization: `Bearer ${t}` } }))
      .then((r) => { if (!r.ok) throw new Error('not_found'); return r.blob(); }).then((b) => URL.createObjectURL(b));
    f.catch(() => files.delete(path));
    files.set(path, f);
  }
  return f;
}
onSignOut(() => { files.forEach((f) => f.then(URL.revokeObjectURL, () => undefined)); files.clear(); });
