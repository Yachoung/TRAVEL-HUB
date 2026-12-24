/* 離線程式：先用手機裡的版本（沒網路也打得開），同時在背景下載新版。
 * 每次改版要把 CACHE 的版本號加 1。 */
const CACHE = 'travelhub-v42';
const SHELL = [
  './', 'index.html', 'css/app.css', 'css/v2.css', 'css/v3.css', 'css/album.css', 'manifest.webmanifest',
  'js/core.js', 'js/app.js', 'js/lib/icons.js', 'js/lib/taxonomy.js', 'js/lib/dayplan.js', 'js/lib/checks.js', 'js/lib/prep.js', 'js/lib/countries.js',
  'js/modules/daydata.js', 'js/modules/look.js', 'js/modules/today.js', 'js/modules/board.js', 'js/modules/before.js',
  'img/scenes/osaka.svg', 'img/scenes/kyoto.svg', 'img/scenes/temple.svg', 'img/scenes/fuji.svg', 'img/scenes/snow.svg', 'img/scenes/castle.svg', 'img/scenes/onsen.svg', 'img/scenes/sea.svg', 'img/scenes/garden.svg', 'img/scenes/town.svg', 'img/scenes/museum.svg', 'img/scenes/sakura.svg', 'img/scenes/flight.svg', 'img/scenes/alps.svg',
  'js/modules/trips.js', 'js/modules/explore.js', 'js/modules/watch.js', 'js/modules/photos.js', 'js/modules/faces.js', 'js/modules/album.js', 'js/modules/me.js', 'js/modules/plan.js', 'js/modules/video.js', 'js/modules/budget.js', 'js/modules/join.js', 'js/modules/souvenir.js', 'js/modules/people.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // 後端接口、外部網站不處理
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
