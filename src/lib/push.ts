import { rpc } from './api';
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export async function pushState() { if (!pushSupported() || Notification.permission === 'denied') return pushSupported() ? 'denied' : 'none'; const r = await navigator.serviceWorker.getRegistration(); return (await r?.pushManager.getSubscription()) ? 'on' : 'off'; }
export async function pushOn() {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('not_allowed');
  const key = await rpc<string | null>('push_public_key'); if (!key) throw new Error('server');
  const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const s = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  await rpc('push_subscribe', { p: s.toJSON() });
}
export async function pushOff() { const s = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(); if (s) { await rpc('push_unsubscribe', { p_endpoint: s.endpoint }); await s.unsubscribe(); } }
