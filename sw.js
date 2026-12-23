// 연결되면 최신 파일을 쓰고, 오프라인이면 저장해 둔 파일로 연다.
// 파일을 고치면 CACHE와 index.html, app.js, 아래 목록의 ?v= 숫자를 함께 올린다. 새 파일과 예전 파일이 섞이는 것을 막는다.
const CACHE = 'mood-v6';
const FILES = ['./', 'style.css?v=6', 'app.js?v=6', 'db.js?v=6', 'model.js?v=6', 'analysis.js?v=6', 'chart.js?v=6', 'health.js?v=6', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('mood-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
    }
    return res;
  }).catch(async () => (await caches.match(e.request)) ?? (e.request.mode === 'navigate' ? caches.match('./') : Response.error())));
});
