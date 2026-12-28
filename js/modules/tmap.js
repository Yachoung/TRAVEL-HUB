/* App 裡的地圖（使用者 12/25：規劃時直接看，不用切到 Google 地圖）＋離線地圖。
 * 有網路：OpenFreeMap（免費、不用金鑰）。沒網路：手機裡下載好的圖磚；圖磚由家裡 NAS 提供（nas/photo-sorter/maps.sh）。
 * 不做離線的逐步導航（12/22 已決定），「導航」照舊開 Google 地圖。 */
(function () {
  'use strict';
  const { esc, icon } = TH, D = window.TH_DAY, DD = TH.dd, K = window.TH_TILES, M = (TH.tmap = {});
  const ONLINE = 'https://tiles.openfreemap.org/styles/liberty', DAY = ['#c2410c', '#1d4e89', '#2f6b3c', '#7a3e8e', '#a16207', '#0f766e', '#9f1239', '#475569'], WAIT = '#8a8578';
  M.color = (day) => (day ? DAY[(day - 1) % DAY.length] : WAIT);

  /* ---------- 手機裡的圖磚 ---------- */
  let dbp; const db = () => (dbp = dbp || new Promise((ok, no) => { const r = indexedDB.open('thmaps', 1); r.onupgradeneeded = () => { r.result.createObjectStore('tiles'); r.result.createObjectStore('areas', { keyPath: 'id' }); }; r.onsuccess = () => { r.result.onclose = () => { dbp = null; }; ok(r.result); }; r.onerror = () => { dbp = null; no(r.error); }; }));
  const tx = async (s, mode, f) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(s, mode), q = f(t.objectStore(s)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error || new Error('手機空間不夠')); }); };
  M.areas = () => tx('areas', 'readonly', (s) => s.getAll()).catch(() => []);
  const tile = (k) => tx('tiles', 'readonly', (s) => s.get(k)), keys = () => tx('tiles', 'readonly', (s) => s.getAllKeys());
  const unzip = async (u) => (u.length > 2 && u[0] === 0x1f && u[1] === 0x8b ? new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength));
  M.remove = async function (id) {
    const L = await M.areas(), keep = new Set(); L.filter((a) => a.id !== id).forEach((a) => K.tiles(a.parts).forEach((t) => keep.add(t))); const a = L.find((q) => q.id === id); if (!a) return;
    await tx('tiles', 'readwrite', (s) => { K.tiles(a.parts).forEach((t) => { if (!keep.has(t)) s.delete(t); }); }); await tx('areas', 'readwrite', (s) => { s.delete(id); });
  };

  /* ---------- 從 NAS 下載 ---------- */
  let src = null;
  async function files() { if (src && src.until * 1000 > Date.now() + 36e5) return src; src = await TH.api('maps.files', {}); return src; }
  /** 一般錯誤換成看得懂的說明 */
  const say = (e) => (/未知|unknown|沒有這個/i.test(e.message) ? '後端還沒更新，離線地圖要晚一點才能用' : /Failed to fetch|Load failed|NetworkError/i.test(e.message) ? '連不到家裡的 NAS，晚點再試' : e.message);
  const open = async (set) => { const f = await files(); if (!f || !f.files) throw new Error('家裡 NAS 的出口還沒打開，現在還不能下載離線地圖'); if (!f.files[set]) throw new Error('NAS 上還沒有這個國家的地圖'); return new window.pmtiles.PMTiles(new window.pmtiles.FetchSource(f.base + '/' + f.files[set])); };
  /** 查每塊圖磚在檔案的哪裡：回傳 [{k, o, n}]；沒有的（例如海上）不列 */
  async function locate(p, list) {
    const h = await p.getHeader(), out = [], B = window.pmtiles;
    for (const k of list) {
      const [z, x, y] = k.split('/').map(Number); if (z < h.minZoom || z > h.maxZoom) continue; const id = B.zxyToTileId(z, x, y); let o = h.rootDirectoryOffset, n = h.rootDirectoryLength;
      for (let d = 0; d < 4; d++) { const dir = await p.cache.getDirectory(p.source, o, n, h), e = B.findTile ? B.findTile(dir, id) : find(dir, id); if (!e) break; if (e.runLength > 0) { out.push({ k, o: h.tileDataOffset + e.offset, n: e.length }); break; } o = h.leafDirectoryOffset + e.offset; n = e.length; }
    }
    return out;
  }
  function find(L, id) { let a = 0, b = L.length - 1; while (a <= b) { const m = (a + b) >> 1, c = id - L[m].tileId; if (c > 0) a = m + 1; else if (c < 0) b = m - 1; else return L[m]; } if (b >= 0) { if (L[b].runLength === 0) return L[b]; if (id - L[b].tileId < L[b].runLength) return L[b]; } return null; }
  /** 算大小（還沒下載） */
  M.plan = async function (parts, set) {
    await libs(); const p = await open(set), have = new Set(await keys()), all = K.tiles(parts); if (all.length > 30000) throw new Error('範圍太大，請縮小一點'); const L = (await locate(p, all)).filter((t) => !have.has(t.k)), seen = new Set(); let n = 0;
    L.forEach((t) => { if (!seen.has(t.o)) { seen.add(t.o); n += t.n; } }); return { p, list: L, bytes: n, tiles: all.length };
  };
  /** 下載。中斷了再按一次會接著抓，抓過的不重抓。ctl.stop＝取消 */
  M.download = async function (area, pl, ctl, tell) {
    const C = K.chunks(pl.list, 65536, 2097152), run = async () => { while (C.length && !ctl.stop) { const c = C.shift(); let r; for (let i = 0; ; i++) { try { r = await pl.p.source.getBytes(c.o, c.n); break; } catch (e) { if (i >= 2) throw e; await new Promise((q) => setTimeout(q, 800 * (i + 1))); } } const u = new Uint8Array(r.data); await tx('tiles', 'readwrite', (s) => { c.items.forEach((t) => s.put(u.slice(t.o - c.o, t.o - c.o + t.n), t.k)); }); done += c.n; tell(Math.min(1, done / Math.max(1, total))); } };
    const total = C.reduce((m, c) => m + c.n, 0); let done = 0; if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    await Promise.all([run(), run(), run(), run()]); if (ctl.stop) return false;
    await tx('areas', 'readwrite', (s) => { s.put(Object.assign({ at: Date.now(), bytes: pl.bytes }, area)); }); return true;
  };

  /* ---------- 畫地圖 ---------- */
  let lib = null;
  function libs() {
    if (lib) return lib; const js = (u) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = () => no(new Error('地圖程式載入失敗')); document.head.appendChild(s); });
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'vendor/map/maplibre-gl.css'; document.head.appendChild(l);
    lib = Promise.all([js('vendor/map/maplibre-gl.js'), js('vendor/map/pmtiles.js'), js('vendor/map/basemaps.js')]).then(() => {
      const g = window.maplibregl;
      g.addProtocol('thmap', async (q) => { const u = await tile(q.url.slice(8)); if (!u) throw new Error('沒有下載這一塊'); return { data: await unzip(u) }; });
      g.addProtocol('thfont', async (q) => { const m = /^thfont:\/\/([^/]+)\/(\d+-\d+)/.exec(q.url), r = await fetch('vendor/map/font/' + (/Medium/.test(m[1]) ? 'Medium' : 'Regular') + '-' + m[2] + '.pbf').catch(() => null); return { data: r && r.ok ? await r.arrayBuffer() : new ArrayBuffer(0) }; });
    }).catch((e) => { lib = null; throw e; });
    return lib;
  }
  const offStyle = () => ({ version: 8, glyphs: 'thfont://{fontstack}/{range}', sprite: new URL('vendor/map/sprite/light', location.href).href, sources: { pm: { type: 'vector', tiles: ['thmap://{z}/{x}/{y}'], maxzoom: 15, attribution: '© OpenStreetMap，Protomaps' } }, layers: window.basemaps.layers('pm', window.basemaps.namedFlavor('light'), { lang: 'ja' }) });
  /** 用哪一種底圖：有網路用線上的；沒網路用下載好的 */
  M.mode = async (pts) => { if (navigator.onLine) return 'on'; const A = await M.areas(); return A.some((a) => K.covers(a.parts, pts.slice(0, 1))) || A.length ? 'off' : 'none'; };
  async function make(el, pts, opt) {
    await libs(); const m = await M.mode(pts); if (m === 'none') throw new Error('沒有網路，也還沒下載離線地圖');
    const b = K.bound(pts), map = new window.maplibregl.Map(Object.assign({ container: el, style: m === 'on' ? ONLINE : offStyle(), bounds: b, fitBoundsOptions: { padding: opt.pad || 44, maxZoom: 15 }, attributionControl: false, localIdeographFontFamily: '"PingFang TC","Hiragino Sans","Noto Sans CJK TC","Noto Sans TC",sans-serif', pitchWithRotate: false, dragRotate: false, maxZoom: 18 }, opt.map));
    map.touchZoomRotate.disableRotation(); map.addControl(new window.maplibregl.AttributionControl({ compact: true }), 'bottom-left'); map._mode = m; map.once('load', () => { const a = el.querySelector('.maplibregl-ctrl-attrib'); if (a) a.classList.remove('maplibregl-compact-show'); });
    if (m === 'on') map.once('styledata', () => { (map.getStyle().layers || []).forEach((l) => { if (l.type === 'fill-extrusion') map.removeLayer(l.id); }); });
    let bad = 0; map.on('error', (e) => { if (m === 'on' && !map.isStyleLoaded() && !bad++ && opt.fail) opt.fail(e.error); }); return map;
  }
  /** groups：[{day, name, color, pts:[{id, n, name, sub, lat, lng, bed, must, x}]}]。虛線只表示順序，不是真的路線 */
  const lines = (map, G) => {
    const data = { type: 'FeatureCollection', features: G.filter((g) => g.line !== false && g.pts.length > 1).map((g) => ({ type: 'Feature', properties: { c: g.color }, geometry: { type: 'LineString', coordinates: g.pts.map((p) => [p.lng, p.lat]) } })) }, s = map.getSource('th');
    if (s) return s.setData(data); map.addSource('th', { type: 'geojson', data }); map.addLayer({ id: 'th', type: 'line', source: 'th', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': 3, 'line-dasharray': [0.2, 2] } });
  };
  /** 同一個位置的幾站合成一個標記（飯店早晚各一次、同一棟樓的店） */
  const merge = (G) => { const out = []; G.forEach((g) => g.pts.forEach((p) => { const f = out.find((q) => q.g === g && Math.abs(q.lat - p.lat) < 0.00025 && Math.abs(q.lng - p.lng) < 0.0003); if (f) f.ps.push(p); else out.push({ g, lat: p.lat, lng: p.lng, ps: [p] }); })); return out; };
  const pin = (q, small) => { const ns = [...new Set(q.ps.map((p) => p.n))].filter((n) => n !== ''), b = document.createElement(small ? 'span' : 'button'); b.className = 'mk' + (q.ps.every((p) => p.bed) ? ' bed' : '') + (q.ps[0].tag ? ' tag ' + (q.ps.find((p) => p.cls) || { cls: '' }).cls : ''); b.style.setProperty('--c', q.g.color); b.innerHTML = q.ps[0].tag ? (q.ps.find((p) => p.cls === 'me') ? icon('hotel', 13) : '') + esc(q.ps[0].tag) : q.ps.every((p) => p.bed) ? icon('hotel', 14) : esc(ns.length > 2 ? ns[0] + '–' + ns[ns.length - 1] : ns.join('·') || '•'); if (!small) b.setAttribute('aria-label', q.ps.map((p) => p.name).join('、')); return b; };

  /** 旅程 → 每天一組點 */
  M.groupsOf = function (o) {
    const G = [];
    for (let day = 1; day <= o.n; day++) {
      const E = DD.ends(o, day), rt = DD.myRoute(o, DD.day(o, day), ''), bed = (b) => (D.located(b) ? [{ id: '', n: '', name: b.name || '住宿', sub: '住宿', lat: +b.lat, lng: +b.lng, bed: 1, x: b }] : []); if (!rt || !rt.rows.length) continue;
      const pts = bed(E.start).concat(rt.rows.map((r, i) => ({ r, i })).filter((q) => D.located(q.r.s.data)).map(({ r, i }) => ({ id: r.s.id, n: i + 1, name: r.s.data.name, sub: D.T(r.arrive) + '，停留 ' + DD.stayTxt(r.s.data.stay), lat: +r.s.data.lat, lng: +r.s.data.lng, must: r.s.data.must, x: r.s.data })), bed(E.end)); if (pts.length) G.push({ day, name: 'Day ' + day, color: M.color(day), pts });
    }
    const w = o.stops.filter((s) => (!s.data.day || s.data.day > o.n) && D.located(s.data)).map((s) => ({ id: s.id, n: '', name: s.data.name, sub: '還沒排', lat: +s.data.lat, lng: +s.data.lng, x: s.data })); if (w.length) G.push({ day: 0, name: '待排', color: WAIT, pts: w, line: false });
    return G;
  };
  /** 行程頁裡的小地圖：先看到原本的示意圖，載好再換成真的地圖 */
  let mini = null;
  M.mini = async function (el, g) {
    if (mini) { try { mini.remove(); } catch (e) { /* 已經拿掉 */ } mini = null; } if (!el || !g || !g.pts.length) return;
    const far = K.groups(g.pts, 150); const pts = far.sort((a, b) => b.length - a.length)[0], box = document.createElement('div'); box.className = 'live';
    try {
      if ((await M.mode(pts)) === 'none' || !el.isConnected) return; el.appendChild(box); const map = await make(box, pts, { pad: 34, map: { interactive: false } }); if (!el.isConnected) return map.remove(); mini = map;
      map.on('load', () => { lines(map, [g]); merge([g]).forEach((q) => new window.maplibregl.Marker({ element: pin(q, true) }).setLngLat([q.lng, q.lat]).addTo(map)); el.classList.add('on'); });
    } catch (e) { box.remove(); }
  };

  /** 全螢幕地圖。o.groups、o.day（先看哪天）、o.trip（有的話可以看行程卡、下載離線地圖） */
  let full = null;
  M.close = () => { if (!full) return; const f = full; full = null; if (f.map) f.map.remove(); f.el.remove(); document.body.classList.remove('mapon'); };
  addEventListener('hashchange', () => M.close());
  M.open = async function (o) {
    M.close(); const G = o.groups, el = document.createElement('div'), st = { day: o.day == null ? -1 : o.day }; if (!G.length) return TH.toast('還沒有定位好的地點'); if (st.day >= 0 && !G.some((g) => g.day === st.day)) st.day = -1;
    el.className = 'mpg v2'; el.innerHTML = '<div class="mp"></div><div class="mpt"><button class="icb" data-m="x" aria-label="關閉地圖">' + icon('x', 22) + '</button><div class="dch"></div></div><div class="mpr"><button class="icb" data-m="me" aria-label="我的位置">' + icon('navigation', 20) + '</button>' + (o.trip ? '<button class="icb" data-m="dl" aria-label="離線地圖">' + icon('download', 20) + '</button>' : '') + '</div><div class="mpb" hidden></div>';
    document.body.appendChild(el); document.body.classList.add('mapon'); const me = (full = { el, map: null }), $ = (q) => el.querySelector(q); let marks = [], pos = null;
    const shown = () => { const w = G.find((g) => g.day === st.day); return st.day < 0 ? G.filter((g) => !g.extra) : w && w.mix ? G.filter((g) => g === w || (g.day > 0 && !g.mix)) : G.filter((g) => g.day === st.day); }, pts = () => { const w = G.find((g) => g.day === st.day); return w && w.mix ? w.pts : shown().flatMap((g) => g.pts); };   // 看飯店時先對準飯店，遠的景點自己縮小看
    const chips = () => { $('.dch').innerHTML = '<button data-g="-1" aria-pressed="' + (st.day < 0) + '">全部</button>' + G.map((g) => '<button data-g="' + g.day + '" aria-pressed="' + (st.day === g.day) + '"><i style="background:' + g.color + '"></i>' + esc(g.name) + '</button>').join(''); const c = $('.dch [aria-pressed=true]'); if (c) c.parentNode.scrollLeft = c.offsetLeft - 90; };
    const acts = [], card = (q) => { acts.length = 0; const b = $('.mpb'); if (!q) { b.hidden = true; return; } b.hidden = false; b.innerHTML = q.ps.filter((p, i) => q.ps.findIndex((w) => w.name === p.name) === i).map((p) => '<div class="btw"><span class="grow"><b>' + esc(p.name) + '</b><small>' + esc([st.day < 0 ? q.g.name : '', p.sub].filter(Boolean).join('　')) + '</small></span>' + (p.id && o.trip ? '<button class="vbtn soft" data-go="' + q.g.day + '">看行程</button>' : '') + (p.act ? '<button class="vbtn main" data-act="' + acts.push(p.act[1]) + '">' + esc(p.act[0]) + '</button>' : '') + '<a class="vbtn soft" target="_blank" rel="noopener" href="' + esc(DD.nav(p.x, null, false)) + '">導航</a></div>').join(''); };
    const paint = (fit) => { if (!me.map) return; marks.forEach((k) => k.remove()); const S = shown(); lines(me.map, S); marks = merge(S).map((q) => { const e = pin(q); e.onclick = (v) => { v.stopPropagation(); card(q); me.map.easeTo({ center: [q.lng, q.lat] }); }; return new window.maplibregl.Marker({ element: e }).setLngLat([q.lng, q.lat]).addTo(me.map); }); if (fit) { const f = K.groups(pts(), 150).sort((a, b) => b.length - a.length)[0]; me.map.fitBounds(K.bound(st.day < 0 ? f : f), { padding: { top: 110, bottom: 130, left: 44, right: 64 }, maxZoom: 15.5, duration: 500 }); } };
    el.onclick = async (e) => {
      const b = e.target.closest('[data-m],[data-g],[data-go],[data-act]'); if (!b) return; if (b.dataset.act) return acts[+b.dataset.act - 1]();
      if (b.dataset.go) { M.close(); return TH.go('#/plan/' + o.trip.id + '/' + b.dataset.go); } if (b.dataset.g) { st.day = +b.dataset.g; chips(); card(null); return paint(true); }
      if (b.dataset.m === 'x') return M.close(); if (b.dataset.m === 'dl') return M.sheet(o.trip, me.map);
      if (!navigator.geolocation) return TH.toast('這支手機不能定位'); b.disabled = true; navigator.geolocation.getCurrentPosition((g) => { b.disabled = false; if (!me.map) return; const c = [g.coords.longitude, g.coords.latitude]; if (!pos) { const d = document.createElement('div'); d.className = 'mepos'; pos = new window.maplibregl.Marker({ element: d }); } pos.setLngLat(c).addTo(me.map); me.map.flyTo({ center: c, zoom: 15 }); }, () => { b.disabled = false; TH.toast('讀不到位置，請到手機設定允許定位', 3500); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
    };
    chips();
    try {
      const first = K.groups(pts(), 150).sort((a, b) => b.length - a.length)[0], map = await make($('.mp'), first, { pad: 60, fail: () => TH.toast('地圖載入失敗，請確認網路', 3500) }); if (full !== me) return map.remove(); me.map = map; M._last = map;
      if (map._mode === 'off') $('.dch').insertAdjacentHTML('beforeend', '<span class="offt">離線地圖</span>'); map.on('click', () => card(null)); map.on('load', () => paint(true));
    } catch (e) { console.error(e); $('.mp').innerHTML = '<div class="empty mperr"><p>' + esc(/webgl/i.test(e.message) ? '這台裝置畫不出地圖。重開 App 再試；還是不行，回行程頁按「用 Google 地圖看交通路線」。' : e.message) + '</p></div>'; }
  };
  /** 旅程地圖：多一層「飯店」（候選的位置和價格，沒網路也看得到） */
  M.trip = async (o, day) => { const h = o.d.stage === 'review' || !TH.hotels ? null : await TH.hotels.layer(o).catch(() => null); return M.open({ groups: M.groupsOf(o).concat(h || []), day, trip: o }); };

  /* ---------- 離線範圍 ---------- */
  /* 只算排進行程的（待排的還不一定會去）；一站都還沒排才全部算。排行程時用線上的地圖，不用下載（使用者 2026-12-27） */
  M.pts = (o, days) => { const G = M.groupsOf(o), L = G.filter((g) => g.day > 0); return (L.length ? L : G).filter((g) => !days || days.has(g.day)).flatMap((g) => g.pts.map((p) => Object.assign({}, p, { day: g.day }))).filter((p) => TH.look.kind(p.x) !== 'move' || K.setOf(p) !== 'tw'); };
  /** 行程裡哪些地方這支手機還沒有詳細地圖 → { total, miss:[{day,name}], any（有沒有這個國家的檔案） } */
  M.need = async (o) => {
    const seen = {}, L = M.pts(o).filter((p) => { const k = p.lat.toFixed(4) + ',' + p.lng.toFixed(4); return seen[k] ? false : (seen[k] = 1); }), can = L.filter((p) => K.setOf(p)), parts = (await M.areas()).flatMap((a) => a.parts);
    return { total: can.length, miss: can.filter((p) => !parts.length || !K.covers(parts, [p])).map((p) => ({ day: p.day, name: p.name })), any: can.length > 0 };
  };
  M.tripArea = async (o) => (await M.areas()).filter((a) => a.trip === o.id);
  M.sheet = async function (o, map, done) {
    const full = M.pts(o), DAYS = [...new Set(full.map((p) => p.day))].filter((d) => d > 0), need0 = await M.need(o), left = new Set(need0.miss.map((x) => x.day)), pickD = new Set(need0.miss.length && need0.miss.length < need0.total ? DAYS.filter((d) => left.has(d)) : DAYS);
    const all = () => (DAYS.length > 1 ? full.filter((p) => pickD.has(p.day)) : full), sets = () => [...new Set(all().map(K.setOf))].filter(Boolean), card = TH.sheet.open('<div class="v2" id="ofm"></div>', null, { onClose: () => { ctl.stop = true; if (done) setTimeout(done, 0); } }), box = TH.$('#ofm', card), ctl = { stop: false }, st = { pick: 'm', msg: '', busy: false, size: {} };
    const parts = (k, set) => (k === 'v' ? K.view(map.getBounds().toArray().flat()) : K.trip(all().filter((p) => K.setOf(p) === set), k)), setsOf = (k) => { if (k !== 'v') return sets(); const c = map.getCenter(); return [K.setOf({ lat: c.lat, lng: c.lng })].filter(Boolean); };
    const OPT = Object.entries(K.SIZE).map(([k, v]) => [k, v[0], v[1]]).concat(map ? [['v', '現在畫面的範圍', '先把地圖移到想要的地方']] : []);
    const draw = async () => {
      const A = await M.areas(), mine = A.filter((a) => a.trip === o.id), sum = A.reduce((m, a) => m + (a.bytes || 0), 0), N = await M.need(o), md = {}; N.miss.forEach((x) => (md[x.day] = (md[x.day] || 0) + 1));
      box.innerHTML = '<h1 class="serif">離線地圖</h1><p class="cap">排行程時有網路就能看，不用下載。出發前再把要去的地方存進手機，每支手機各存一次。</p>' +
        (N.any ? '<p class="ln">' + icon(N.miss.length ? 'circle-help' : 'check', 18) + (N.miss.length ? '行程 ' + N.total + ' 個地方，還有 ' + N.miss.length + ' 個沒有詳細地圖' : '行程 ' + N.total + ' 個地方都有詳細地圖了') + '</p>' : '') +
        (DAYS.length > 1 ? '<h2 class="sec">哪幾天要詳細地圖</h2><div class="vchips">' + DAYS.map((d) => '<button data-day="' + d + '" aria-pressed="' + pickD.has(d) + '"' + (st.pick === 'v' ? ' disabled' : '') + '>Day ' + d + (N.any && !md[d] ? ' ✓' : '') + '</button>').join('') + '</div>' : '') +
        (mine.length ? '<div class="vcard rows">' + mine.map((a) => { const d = new Date(a.at); return '<div class="btw ofr"><span class="grow"><b>' + esc(a.name) + '</b><small>' + K.mb(a.bytes || 0) + '，' + (d.getMonth() + 1) + '/' + d.getDate() + ' 下載</small></span><button class="icb s" data-rm="' + esc(a.id) + '" aria-label="刪除 ' + esc(a.name) + '">' + icon('trash-2', 20) + '</button></div>'; }).join('') + '</div>' : '') +
        '<h2 class="sec">' + '要多詳細' + '</h2><div class="vcard rows">' + OPT.map((q) => '<button class="tk" data-k="' + q[0] + '" role="radio" aria-checked="' + (st.pick === q[0]) + '"><span class="rd"></span><span class="grow"><b>' + q[1] + '</b><small>' + q[2] + '</small></span><small class="sz">' + esc(st.size[q[0]] || '') + '</small></button>').join('') + '</div>' +
        '<div class="prg"' + (st.busy ? '' : ' hidden') + '><i></i></div>' + (st.msg ? '<div class="note amber sm"><span>' + esc(st.msg) + '</span></div>' : '') + '<button class="vbtn main" id="of_ok">' + (st.busy ? '取消下載' : '下載') + '</button>' + (sum > (mine.reduce((m, a) => m + (a.bytes || 0), 0)) ? '<p class="cap mid">所有旅程的離線地圖共 ' + K.mb(sum) + '</p>' : '') + '<p class="cap mid">地圖資料 © OpenStreetMap</p>';
      box.querySelectorAll('[data-day]').forEach((b) => (b.onclick = () => { if (st.busy) return; const d = +b.dataset.day; if (pickD.has(d)) { if (pickD.size < 2) return TH.toast('至少留一天'); pickD.delete(d); } else pickD.add(d); st.size = {}; st.msg = ''; draw(); size(st.pick); }));
      box.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { if (st.busy) return; st.pick = b.dataset.k; st.msg = ''; draw(); size(st.pick); }));
      box.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => { if (st.busy || !confirm('從這支手機刪除這個離線範圍？')) return; await M.remove(b.dataset.rm); st.size = {}; draw(); }));
      TH.$('#of_ok', box).onclick = () => (st.busy ? (ctl.stop = true) : get());
    };
    const size = async (k) => { if (st.size[k]) return; const S = st.size; S[k] = '計算中'; draw(); try { let n = 0; for (const s of setsOf(k)) n += (await M.plan(parts(k, s), s)).bytes; S[k] = n ? '約 ' + K.mb(n) : '已經有了'; } catch (e) { S[k] = ''; st.msg = say(e); } if (box.isConnected && !st.busy) draw(); };
    const get = async () => {
      const k = st.pick, L = setsOf(k); if (!L.length) { st.msg = '這趟的國家還沒有離線地圖，目前有：' + Object.values(K.SETS).map((q) => q[0]).join('、'); return draw(); }
      st.busy = true; st.msg = ''; ctl.stop = false; await draw(); const bar = (v) => { const i = box.querySelector('.prg i'); if (i) i.style.width = Math.round(v * 100) + '%'; }; let ok = true;
      try { for (const s of L) { const q = parts(k, s), pl = await M.plan(q, s), nm = (OPT.find((w) => w[0] === k) || [])[1] + (k === 'v' ? '' : '（' + K.SETS[s][0] + '）' + (pickD.size < DAYS.length ? 'Day ' + [...pickD].sort((a, b) => a - b).join('、') : '')); ok = ok && (await M.download({ id: o.id + ':' + (k === 'v' ? 'v' + Date.now() : k + s + (pickD.size < DAYS.length ? [...pickD].sort((a, b) => a - b).join('-') : '')), trip: o.id, name: nm, set: s, parts: q }, pl, ctl, bar)); if (!ok) break; } st.msg = ok ? '' : '已取消。再按一次下載會接著抓'; if (ok) { TH.toast('離線地圖存好了'); st.size = {}; const r = new Set((await M.need(o)).miss.map((x) => x.day)), nx = DAYS.filter((d) => r.has(d)); if (nx.length) { pickD.clear(); nx.forEach((d) => pickD.add(d)); } } } catch (e) { st.msg = say(e); }
      st.busy = false; if (box.isConnected) draw();
    };
    await draw(); size(st.pick);
  };
})();
