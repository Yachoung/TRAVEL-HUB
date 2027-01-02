/* 離線程式：先用手機裡的版本（沒網路也打得開），同時在背景下載新版。
 * 每次改版要把 CACHE 的版本號加 1。 */
const CACHE = 'travelhub-v110';
const SHELL = [
  './', 'index.html', 'css/app.css', 'css/v2.css', 'css/v3.css', 'css/album.css', 'css/art.css', 'css/map.css', 'manifest.webmanifest',
  'js/lib/picbox.js', 'js/core.js', 'js/app.js', 'js/lib/icons.js', 'js/lib/taxonomy.js', 'js/lib/kinds.js', 'js/lib/art.js', 'js/lib/flat.js', 'js/lib/dayplan.js', 'js/lib/ride.js', 'js/lib/fill.js', 'js/lib/complete.js', 'js/lib/maptiles.js', 'js/lib/edit.js', 'js/lib/bases.js', 'js/lib/checks.js', 'js/lib/geo.js', 'js/lib/flight.js', 'js/lib/airports.js', 'js/lib/fares.js', 'js/lib/hotels.js', 'js/lib/costs.js', 'js/lib/split.js', 'js/modules/hotels.js', 'js/modules/costs.js', 'js/modules/flight.js', 'js/lib/footprint.js', 'js/lib/albumsort.js', 'js/lib/geo_city.js', 'js/lib/geo_states.js', 'js/lib/tripcheck.js', 'js/lib/timecheck.js', 'js/lib/prep.js', 'js/lib/countries.js', 'js/lib/triptools.js', 'js/lib/proxy.js', 'js/lib/shopcat.js', 'js/modules/proxy.js', 'js/modules/tools.js', 'js/modules/notes.js', 'js/modules/mine.js',
  'js/modules/daydata.js', 'js/modules/look.js', 'js/modules/today.js', 'js/modules/board.js', 'js/modules/guide.js', 'js/modules/fill.js', 'js/modules/map.js', 'js/modules/gather.js', 'js/modules/complete.js', 'js/modules/tmap.js', 'js/modules/edit.js', 'js/modules/stays.js', 'js/modules/ride.js', 'js/modules/extras.js', 'js/modules/before.js', 'js/modules/journalpages.js', 'js/modules/journal.js', 'js/lib/paint.js',
  'img/scenes/osaka.webp', 'img/scenes/kyoto.webp', 'img/scenes/temple.webp', 'img/scenes/fuji.webp', 'img/scenes/snow.webp', 'img/scenes/castle.webp', 'img/scenes/onsen.webp', 'img/scenes/sea.webp', 'img/scenes/garden.webp', 'img/scenes/town.webp', 'img/scenes/museum.webp', 'img/scenes/sakura.webp', 'img/scenes/flight.webp', 'img/scenes/alps.webp',
  'js/modules/trips.js', 'js/modules/explore.js', 'js/modules/gadd.js', 'js/modules/watch.js', 'js/modules/photos.js', 'js/modules/faces.js', 'js/modules/upload.js', 'js/modules/album.js', 'js/modules/me.js', 'js/modules/plan.js', 'js/modules/video.js', 'js/lib/fit.js', 'js/modules/fit.js', 'js/lib/grab.js', 'js/modules/budget.js', 'js/modules/join.js', 'js/modules/souvenir.js', 'js/modules/shoppick.js', 'js/modules/artedit.js', 'js/modules/artpick.js', 'js/modules/special.js', 'js/modules/people.js',
  /* 地圖程式和字型（約 2 MB）：沒網路也要能看離線地圖 */
  'vendor/map/maplibre-gl.js', 'vendor/map/maplibre-gl.css', 'vendor/map/pmtiles.js', 'vendor/map/basemaps.js', 'vendor/map/font/Regular-0-255.pbf', 'vendor/map/font/Regular-256-511.pbf', 'vendor/map/font/Regular-7680-7935.pbf', 'vendor/map/font/Regular-8192-8447.pbf', 'vendor/map/font/Medium-0-255.pbf', 'vendor/map/font/Medium-256-511.pbf', 'vendor/map/font/Medium-7680-7935.pbf', 'vendor/map/font/Medium-8192-8447.pbf', 'vendor/map/sprite/light.json', 'vendor/map/sprite/light.png', 'vendor/map/sprite/light@2x.json', 'vendor/map/sprite/light@2x.png',
  /* 手繪素材（共約 2 MB），離線也要看得到 */
  'img/art/beer.webp', 'img/art/ropeway.webp', 'img/art/museum.webp', 'img/art/bg-alps-valley.webp', 'img/art/bg-asakusa.webp', 'img/art/bg-bamboo.webp', 'img/art/bg-gion.webp', 'img/art/bg-hoi-an.webp', 'img/art/bg-lake-chapel.webp', 'img/art/bg-lake-town.webp', 'img/art/bg-maple-garden.webp', 'img/art/bg-maple-pavilion.webp', 'img/art/bg-old-town-clock.webp', 'img/art/bg-osaka-castle.webp', 'img/art/bg-pine-isles.webp', 'img/art/bg-red-roofs.webp', 'img/art/bg-river.webp', 'img/art/bg-seoul-palace.webp', 'img/art/bg-seto-castle.webp', 'img/art/bg-snow-town.webp', 'img/art/boat.webp', 'img/art/bus.webp', 'img/art/carriage.webp', 'img/art/castle-tower.webp', 'img/art/castle.webp', 'img/art/church-lake.webp', 'img/art/church-twin.webp', 'img/art/church-white.webp', 'img/art/clock-tower.webp', 'img/art/croquette.webp', 'img/art/cruise.webp', 'img/art/curry.webp', 'img/art/dango.webp', 'img/art/daruma.webp', 'img/art/donburi.webp', 'img/art/duck-brown.webp', 'img/art/duck.webp', 'img/art/financier-set.webp', 'img/art/financier.webp', 'img/art/fried-fish.webp', 'img/art/gate.webp', 'img/art/gift-bag.webp', 'img/art/ginkgo.webp', 'img/art/gold-lantern.webp', 'img/art/gyoza.webp', 'img/art/hall.webp', 'img/art/horse.webp', 'img/art/hotel.webp', 'img/art/karaage.webp', 'img/art/kyoto-tower.webp', 'img/art/latte.webp', 'img/art/maple-leaf.webp', 'img/art/matcha-ice.webp', 'img/art/neuschwanstein.webp', 'img/art/okonomiyaki.webp', 'img/art/onsen.webp', 'img/art/pagoda.webp', 'img/art/plane.webp', 'img/art/pretzel.webp', 'img/art/ramen.webp', 'img/art/sakura.webp', 'img/art/sandwich.webp', 'img/art/shinkansen.webp', 'img/art/shrine-stage.webp', 'img/art/stone-lantern.webp', 'img/art/stone-pagoda.webp', 'img/art/strawberry.webp', 'img/art/street-lamp.webp', 'img/art/suitcase.webp', 'img/art/tahoto.webp', 'img/art/tiramisu.webp', 'img/art/toast.webp', 'img/art/tomato.webp', 'img/art/torii.webp', 'img/art/train-red.webp', 'img/art/tram.webp', 'img/art/festival-float.webp', 'img/art/mikoshi.webp', 'img/art/oxcart.webp', 'img/art/koinobori.webp', 'img/art/tulip.webp', 'img/art/snow-wall.webp', 'img/art/snowman.webp', 'img/art/hydrangea.webp', 'img/art/kadomatsu.webp', 'img/art/kimono.webp', 'img/art/lanterns.webp', 'img/art/umbrella.webp', 'img/art/taiko.webp', 'img/art/bunting.webp',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
/* 開 App 用的合併檔：60 多個程式和樣式併成一個網頁＋一個程式檔，單獨放一個小暫存，不用一個一個要（使用者 2026-12-29：剛打開空白約 4 秒）。
 * 安裝時由離線程式自己併，改程式不用多做什麼；併不出來就照舊一個一個載。 */
const BOOT = CACHE.replace('hub-', 'hub-boot-');
async function boot() {
  const c = await caches.open(CACHE), txt = async (u) => { const r = await c.match(new Request(u)); if (!r) throw new Error('少了 ' + u); return r.text(); };
  let h = await txt('index.html'); const js = [], css = [];
  h = h.replace(/<script src="(js\/[^"]+)"><\/script>\n?/g, (_, u) => { js.push(u); return ''; }).replace(/<link rel="stylesheet" href="(css\/[^"]+)">\n?/g, (_, u) => { css.push(u); return ''; });
  if (!js.length || js[0] !== 'js/core.js') throw new Error('網頁格式不對');
  const style = '<style>\n' + (await Promise.all(css.map(txt))).join('\n').replace(/<\/style/gi, '<\\/style') + '\n</style>';
  const code = (await Promise.all(js.map(txt))).map((t, i) => '/* ' + js[i] + ' */\n' + t + '\n;').join('\n');
  /* 先讓手機把上次的首頁畫出來，再跑程式：程式約 1 MB，一起跑的話畫面要等它跑完 */
  const run = '<script>(function(){var d=0;function go(){if(d)return;d=1;var s=document.createElement("script");s.src="js/boot.js";document.body.appendChild(s)}requestAnimationFrame(function(){setTimeout(go,0)});setTimeout(go,2500)})()</script>';
  h = h.replace('</head>', () => '<link rel="preload" as="script" href="js/boot.js">\n' + style + '\n</head>').replace('</body>', () => run + '\n</body>');
  const b = await caches.open(BOOT), T = (t, m) => new Response(t, { headers: { 'Content-Type': m + ';charset=utf-8' } });
  await b.put('js/boot.js', T(code, 'text/javascript')); await b.put('boot.html', T(h, 'text/html'));   // 網頁最後放：有網頁就一定有程式
}
/* 併好的檔案；手機清掉一部分的話重併一次 */
async function booted(k) { const b = await caches.open(BOOT); let r = await b.match(k); if (!r && k === 'js/boot.js') { await boot(); r = await b.match(k); } return r; }
const HOME = new URL('./', self.location.href).href, BJS = new URL('js/boot.js', self.location.href).href;
const OWN = new Set(SHELL.map((x) => new URL(x, self.location.href).href));
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => boot().catch(() => caches.delete(BOOT))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== BOOT && k !== 'th-photos').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // 後端接口、外部網站不處理
  const at = u.origin + u.pathname, one = at === BJS ? 'js/boot.js' : e.request.mode === 'navigate' && (at === HOME || at === HOME + 'index.html') ? 'boot.html' : '';
  if (one) return e.respondWith(booted(one).catch(() => null).then((r) => r || old(e, u)));
  e.respondWith(old(e, u));
});
function old(e, u) {
  return caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    /* 清單裡的檔案整組一起換（上面 install），平常不重抓：以前每次打開都抓一遍，還會把新檔混進舊版（2026-12-28 審查 B3）。所以改版一定要把 CACHE 加 1 */
    if (hit && OWN.has(u.origin + u.pathname)) return hit;
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  });
}
