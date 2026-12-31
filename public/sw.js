// Caches the app shell and public post images only. API answers and private files are never cached.
const SHELL = 'mj-shell-v1', MEDIA = 'mj-media-v1';
self.addEventListener('install', (e) => e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/icon.svg', '/boot.js'])).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== SHELL && n !== MEDIA).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (e.request.mode === 'navigate' && u.origin === location.origin) {
    e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(SHELL).then((x) => x.put('/', c)); } return r; }).catch(() => caches.match('/')));
  } else if (u.origin === location.origin && u.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then((h) => h || fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(SHELL).then((x) => x.put(e.request, c)); } return r; })));
  } else if (u.pathname.startsWith('/storage/v1/object/public/media/')) {
    e.respondWith(caches.open(MEDIA).then(async (c) => { const h = await c.match(e.request); if (h) return h; const r = await fetch(e.request); if (r.ok) { c.put(e.request, r.clone()); c.keys().then((k) => { if (k.length > 150) c.delete(k[0]); }); } return r; }));
  }
});
self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(d.title || 'مجهول', { body: d.body, tag: d.tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((w) => { for (const c of w) if ('focus' in c) { c.navigate(url); return c.focus(); } return self.clients.openWindow(url); }));
});
