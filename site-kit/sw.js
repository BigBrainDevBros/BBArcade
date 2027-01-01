/* Service Worker for Big Brain Arcade PWA.
   Precaches core Hub shell, uses stale-while-revalidate for static assets
   for fast cold Home Screen launches, and provides a clean offline fallback. */
const CACHE = 'bb-arcade-v17';
const SHELL = [
  './',
  './index.html',
  './site.webmanifest',
  './style.css',
  './hub.js',
  './apple-touch-icon.png',
  './bb/bb-tokens.css',
  './bb/bb-ui.css',
  './bb/bb-core.js',
  './bb/bb-ui.js',
  './bb/bb-diag.js',
  './bb/bb-feedback.css',
  './bb/bb-feedback.js',
  './bb/bb-changelog-home.css',
  './bb/bb-changelog-home.js',
  './bb/bb-pwa.css',
  './bb/bb-pwa.js',
  './changelog/'
];

const OFFLINE_HTML = '<!doctype html><html lang="zh-Hans"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Big Brain Arcade</title><style>html,body{margin:0;height:100%;display:grid;place-items:center;background:#0b0c1a;color:#f4efe6;font:500 16px/1.5 system-ui,-apple-system,"PingFang SC",sans-serif;text-align:center}a{display:inline-block;margin-top:16px;padding:12px 22px;border-radius:999px;background:#e6b85c;color:#161006;font-weight:700;text-decoration:none}</style></head><body><main><h1>当前处于离线状态</h1><p>检查网络后再试，或返回大厅继续已缓存的游戏。</p><a href="/">返回大厅</a></main></body></html>';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {}))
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

  /* 没带 ?v= 的脚本和样式先取新的：不然刚更新完，新页面会配上存着的旧脚本。断网时才用存着的 */
  const isChangelog = url.pathname.endsWith('/changelog.json');
  const isBareCode = /\.(css|js|json)$/i.test(url.pathname) && !url.searchParams.has('v');
  const isNav = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  if (isNav || isBareCode || isChangelog) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || (isNav ? (caches.match('./index.html') || new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })) : Response.error())))
    );
    return;
  }

  if (/\.(css|js|png|webp|svg|woff2|ico|json|webmanifest)$/i.test(url.pathname)) {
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
