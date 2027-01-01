// Only immutable application assets and the static shell are cached. No API, messages or user media.
const SHELL = 'mj-shell-v10';
const STATIC = ['/', '/icon.svg', '/icon-192.png', '/boot.js', '/manifest.webmanifest', '/offline.html', '/offline.css'];
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(SHELL);
  await c.addAll(STATIC);
  const html = await (await c.match('/')).text();
  // Cache the build's linked entrypoint, stylesheet and preload chunks for a cold offline launch.
  const entry = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m)=>m[1]);
  await c.addAll([...new Set(entry)]);
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => (k.startsWith('mj-shell-') || k.startsWith('mj-media-')) && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || e.request.headers.has('authorization') || u.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(async (r) => {
      // All HTML routes are the same anonymous static SPA shell. Do not cache arbitrary URL responses.
      if (r.ok && u.pathname === '/' && !u.search && r.headers.get('content-type')?.includes('text/html')) {
        const copy = r.clone(); await (await caches.open(SHELL)).put('/', copy);
      }
      return r;
    }).catch(async () => (await caches.match('/')) || (await caches.match('/offline.html')) || Response.error()));
  } else if (u.pathname.startsWith('/assets/') || STATIC.includes(u.pathname)) {
    e.respondWith(caches.open(SHELL).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok && r.type === 'basic') await c.put(e.request, r.clone());
      return r;
    }));
  }
});
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch {}
  e.waitUntil(self.registration.showNotification(d.title || 'مجهول', { body: d.body, tag: d.tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || '/', location.origin);
  const url = target.origin === location.origin ? target.href : location.origin;
  // Prefer an installed launch context without navigating unrelated browser tabs.
  e.waitUntil(self.clients.openWindow(url));
});
