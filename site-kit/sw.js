/* Lightweight Service Worker for Big Brain Arcade PWA.
   Caches same-origin shell and static assets for faster repeat loads on mobile,
   while bypassing cross-origin requests (Supabase, Google Fonts, PeerJS). */
const CACHE = 'bb-arcade-v2';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './site.webmanifest']).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* 没带 ?v= 的脚本和样式也先取新的：不然刚更新完，新页面会配上存着的旧脚本。断网时才用存着的 */
  const isBareCode = /\.(css|js|json)$/i.test(url.pathname) && !url.searchParams.has('v');
  const isNav = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  if (isNav || isBareCode) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || (isNav ? caches.match('./index.html') : Response.error())))
    );
    return;
  }

  if (/\.(css|js|png|webp|svg|woff2|ico|json)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const net = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
  }
});
