/* 足跡地圖的計算（純資料，不碰畫面）。去過哪些國家、日本的縣、台灣的縣市。
 * 過境轉機不算：國家以旅程填的為準；機場、車站這種交通據點不拿來判斷。day 0（待排、沒去成）也不算。 */
(function (root) {
  'use strict';
  const G = typeof module !== 'undefined' ? require('./geo.js') : root.TH_GEO;
  const SUB = { J: 'JPN', T: 'TWN' };
  const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
  const area = (r) => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += (r[j] - r[i]) * (r[j + 1] + r[i + 1]); return Math.abs(a / 2); };
  const size = {}; for (const k of 'WJT') { size[k] = {}; G[k].r.forEach((x) => (size[k][x[0]] = x[2].reduce((s, r) => s + area(r), 0))); G[k].r.sort((a, b) => size[k][b[0]] - size[k][a[0]]); }   // 大的先畫，被包住的小縣市才點得到
  /** 經緯度 → 地圖座標（離島照角落的小圖換算） */
  function xy(m, lat, lng) {
    const [x0, y1, s, k] = m.p;
    for (const [a, b, c, d, ix, iy, z] of m.in || []) if (lng >= a && lng <= c && lat >= b && lat <= d) return [ix + (lng - a) * k * s * z, iy + (d - lat) * s * z];
    return [((lng < -170 && m === G.W ? lng + 360 : lng) - x0) * k * s, (y1 - lat) * s];
  }
  /* 簡化輪廓分不出來的小地方，直接用範圍指定：[西, 南, 東, 北, 編號]（直島、豐島屬於香川縣；舊輕井澤屬於長野縣） */
  const FIX = { W: [[103.6, 1.2, 104.1, 1.48, 'SGP'], [113.83, 22.15, 114.45, 22.56, 'HKG'], [113.52, 22.1, 113.6, 22.22, 'MAC'], [-161, 18, -154, 23, 'USA']], J: [[133.94, 34.42, 134.12, 34.505, 'JP-37'], [138.53, 36.3, 138.65, 36.39, 'JP-20']], T: [] };
  /** 這個位置在哪一塊。海邊、小島可能因為輪廓簡化落在外面 → 找最近的，太遠就回空字串 */
  function find(k, lat, lng) {
    if (lat == null || lng == null || lat === '' || !isFinite(lat) || !isFinite(lng)) return '';
    const fx = FIX[k].find((b) => lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3]); if (fx) return fx[4];
    const m = G[k], [x, y] = xy(m, +lat, +lng); let hit = '', best = k === 'W' ? 2.5 : 22;
    for (let i = m.r.length - 1; i >= 0; i--) if (m.r[i][2].some((r) => inRing(r, x, y))) return m.r[i][0];
    m.r.forEach((q) => q[2].forEach((r) => { for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const dx = r[i] - r[j], dy = r[i + 1] - r[j + 1], t = Math.max(0, Math.min(1, ((x - r[j]) * dx + (y - r[j + 1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x - r[j] - t * dx, y - r[j + 1] - t * dy); if (d < best) { best = d; hit = q[0]; } } }));
    return hit;
  }
  /* 同一個座標的答案不會變：算過就記著（首頁小地圖以前每次都全部重算，審查 B2） */
  const memo = new Map(), at = (k, lat, lng) => { const q = k + lat + ',' + lng; let v = memo.get(q); if (v === undefined) memo.set(q, (v = find(k, lat, lng))); return v; };
  /* 隔著海、離很遠的國土分開塗：只去過西馬，東馬（在婆羅洲）不塗（使用者 2026-12-27 以為是印尼）。part＝最近的是第幾塊輪廓 */
  const SEP = ['MYS'], part = (id, lat, lng) => { const [x, y] = xy(G.W, +lat, +lng); let k = 0, best = 1e9; G.W.r.find((q) => q[0] === id)[2].forEach((r, n) => { if (inRing(r, x, y)) { best = -1; k = n; } for (let i = 0; i < r.length; i += 2) { const d = Math.hypot(r[i] - x, r[i + 1] - y); if (d < best) { best = d; k = n; } } }); return k; };
  /* 北海道分成 14 區；縣的數量還是算 1 個。舊紀錄只寫「北海道」的留 JP-01（列得出來，不塗色） */
  const HK = 'JP-01', pref = (id) => id.slice(0, 5), prefs = (o, st) => new Set(Object.keys(o).filter((i) => o[i].st === st).map(pref)).size;
  /* 相簿裡在機場附近拍的不算去過那個地方（轉機、出發、回程） */
  const AIR = [[35.77, 140.39], [35.55, 139.78], [34.43, 135.24], [34.79, 135.44], [42.78, 141.69], [41.77, 140.82], [33.59, 130.45], [39.43, 141.14], [38.14, 140.92], [40.73, 140.69], [40.55, 141.47], [34.86, 136.81], [32.84, 130.86], [31.8, 130.72], [31.88, 131.45], [33.48, 131.74], [32.92, 129.91], [33.83, 132.7], [34.21, 134.02], [26.2, 127.65], [13.69, 100.75], [13.91, 100.61], [48.11, 16.57], [48.35, 11.79], [50.1, 14.26], [47.79, 13.0], [2.75, 101.71], [16.04, 108.2], [37.46, 126.44], [35.18, 128.94], [22.58, 120.35], [25.08, 121.23], [25.07, 121.55], [24.26, 120.62], [1.36, 103.99], [22.31, 113.91]];
  const far = (a, b, c, d) => Math.hypot((a - c) * 111, (b - d) * 111 * Math.cos(a * Math.PI / 180));
  const least = (al) => ((al.pts || []).reduce((s, p) => s + p[2], 0) < 60 ? 2 : 5);   // 一個地方至少 5 張才算，搭車經過隨手拍的不算；整本有定位的不到 60 張（單眼沒有定位）就 2 張
  /** 一本相簿（pts：[緯度, 經度, 張數]）→ {國家: {n, J:{縣: 張數}, T:{…}}}。said：旅程自己填的國家，有填就照它，不多加過境的 */
  function fromPhotos(al, said) {
    const MIN = least(al), c = {}; (al.pts || []).forEach((p) => {
      if (AIR.some((a) => far(p[0], p[1], a[0], a[1]) < 3)) return; const w = at('W', p[0], p[1]); if (!w || (said && said.length && !said.includes(w))) return;
      const o = c[w] || (c[w] = { n: 0, J: {}, T: {}, C: {}, P: {} }); o.n += p[2]; if (SEP.includes(w)) o.P[part(w, p[0], p[1])] = 1; if (w === 'JPN') { const q = city(p[0], p[1]); if (q) o.C[q] = (o.C[q] || 0) + p[2]; } for (const k in SUB) if (w === SUB[k]) { const r = at(k, p[0], p[1]); if (r) o[k][r] = (o[k][r] || 0) + p[2]; }
    });
    for (const w in c) if (c[w].n < MIN) delete c[w];
    if (Object.keys(c).length > 1 && !(said || []).includes('TWN')) delete c.TWN;   // 出國那本裡在台灣拍的（出門、回家）
    for (const w in c) for (const r in c[w].C) if (c[w].C[r] < MIN) delete c[w].C[r];
    for (const w in c) for (const k in SUB) for (const r in c[w][k]) if (c[w][k][r] < MIN) delete c[w][k][r];
    return c;
  }
  /* 市區町村（geo_city.js，打開日本地圖才載入，座標放大 4 倍）。先用縣縮小範圍，縣界附近再看隔壁縣 */
  const setCity = (c) => { api.C = c; for (const p in c) c[p].forEach((x) => { let a = 1e9, b = 1e9, d = -1e9, e = -1e9; x[2].forEach((r) => { for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); d = Math.max(d, r[i]); b = Math.min(b, r[i + 1]); e = Math.max(e, r[i + 1]); } }); x[3] = [a, b, d, e]; }); };
  function city(lat, lng) {
    if (!api.C || lat == null || lng == null || lat === '') return ''; const q = xy(G.J, +lat, +lng), x = q[0] * 4, y = q[1] * 4; let hit = '', best = 6;
    for (const p in api.C) for (const c of api.C[p]) {
      const b = c[3]; if (x < b[0] - 6 || x > b[2] + 6 || y < b[1] - 6 || y > b[3] + 6) continue; if (c[2].some((r) => inRing(r, x, y))) return c[0];
      c[2].forEach((r) => { for (let i = 0; i < r.length; i += 2) { const d = Math.hypot(r[i] - x, r[i + 1] - y); if (d < best) { best = d; hit = c[0]; } } });   // 海邊的照片落在輪廓外：算最近的
    }
    return hit;
  }
  const cityName = (id) => ((((api.C || {})['JP-' + id.slice(0, 2)] || []).find((c) => c[0] === id)) || [])[1] || '';
  const name = (k, id) => id === HK ? '北海道（沒寫哪一區）' : (G[k].r.find((x) => x[0] === id) || [])[1] || '';
  const ALIAS = { 南韓: 'KOR', 大韓民國: 'KOR', 臺灣: 'TWN', 澳大利亞: 'AUS', 捷克共和國: 'CZE', 印度尼西亞: 'IDN', 新西蘭: 'NZL', 中國大陸: 'CHN', 英格蘭: 'GBR', 蘇格蘭: 'GBR' };
  /** 「奧地利、德國、捷克」→ 國家編號。認不得的不猜 */
  const countries = (txt) => [...new Set(String(txt || '').split(/[、，,・\/\s＋+]+/).map((n) => ALIAS[n] || (G.W.r.find((x) => x[1] === n) || [])[0]).filter(Boolean))];
  /** 文字裡提到的縣市（「京都大阪」「盛岡、仙台」）。都市名用對照表 */
  const HC = { 札幌: '01', 小樽: '03', 二世谷: '03', 新雪谷: '03', 登別: '04', 洞爺: '04', 函館: '06', 大沼: '06', 旭川: '08', 富良野: '08', 美瑛: '08', 稚內: '10', 網走: '11', 帶廣: '12', 釧路: '13' };
  const CITY = { 仙台: '宮城', 盛岡: '岩手', 金澤: '石川', 鎌倉: '神奈川', 橫濱: '神奈川', 箱根: '神奈川', 名古屋: '愛知', 神戶: '兵庫', 姬路: '兵庫', 松山: '愛媛', 高松: '香川', 高山: '岐阜', 輕井澤: '長野', 日光: '栃木', 熊野: '和歌山' };
  const regions = (k, txt) => { txt = String(txt || '').replace(/臺/g, '台').replace(/京都大阪/, '京都、大阪'); const t = k === 'J' ? txt.replace(/東京都/g, '東京') : txt, s = Object.keys(CITY).filter((c) => k === 'J' && t.includes(c)).map((c) => CITY[c]); const hk = k === 'J' ? [...new Set(Object.keys(HC).filter((c) => t.includes(c)).map((c) => HK + '-' + HC[c]))] : []; if (k === 'J' && !hk.length && t.includes('北海道')) hk.push(HK);
    return hk.concat(G[k].r.filter((x) => { if (x[0].startsWith(HK)) return false; const n = x[1].replace(/[都府縣市]$/, ''); return t.includes(n) || s.includes(n) || s.includes(x[1]); }).map((x) => x[0])); };

  /** docs：{trips, stops, places, visits, today}；opt：{year, who}（who＝只算這個人有去的，members 要給）
   *  → {W, J, T}，每個是 {編號: {st: 'been'|'plan'|'want', trips: [...], years: [...], names: [...]}} */
  function collect(docs, opt) {
    opt = opt || {}; const out = { W: {}, J: {}, T: {}, C: {} }, rank = { want: 0, plan: 1, been: 2 };
    const put = (k, id, st, x) => { if (!id) return; const o = out[k][id] || (out[k][id] = { st, trips: [], albums: [], visits: [], photos: 0, years: [], names: [], parts: [] }); (x.parts || []).forEach((q) => { if (!o.parts.includes(+q)) o.parts.push(+q); }); if (rank[st] > rank[o.st]) o.st = st; if (x.trip && !o.trips.includes(x.trip)) o.trips.push(x.trip); if (x.visit) o.visits.push(x.visit); if (x.album && !o.albums.includes(x.album)) o.albums.push(x.album); if (x.photos) o.photos += x.photos; if (st === 'been' && x.year && !o.years.includes(x.year)) o.years.push(x.year); if (x.name && !o.names.includes(x.name)) o.names.push(x.name); };
    docs.trips.forEach((t) => {
      const d = t.data, year = (d.start || '').slice(0, 4), st = d.stage === 'review' || (d.end && d.end < docs.today) || (d.start && d.start <= docs.today) ? 'been' : 'plan';
      if (opt.year && year !== opt.year) return;
      if (opt.who && !(docs.members || []).some((m) => m.trip === t.id && m.data.name === opt.who)) return;
      const list = docs.stops.filter((s) => s.trip === t.id && s.data.day > 0 && s.data.lat != null && !/交通/.test(s.data.cat || '') && !/機場|空港|airport/i.test(s.data.name)), said = countries(d.country);
      const cs = said.length ? said : [...new Set(list.map((s) => at('W', s.data.lat, s.data.lng)).filter(Boolean))];
      cs.forEach((c) => put('W', c, st, { trip: t.id, year, parts: SEP.includes(c) ? list.filter((s) => at('W', s.data.lat, s.data.lng) === c).map((s) => part(c, s.data.lat, s.data.lng)) : [] }));
      for (const k in SUB) {
        if (!cs.includes(SUB[k])) continue;
        const hit = list.map((s) => [at('W', s.data.lat, s.data.lng) === SUB[k] || cs.length === 1 ? at(k, s.data.lat, s.data.lng) : '', s.data.name]).filter((x) => x[0]);
        if (k === 'J') list.forEach((s) => { if (at('W', s.data.lat, s.data.lng) === 'JPN') put('C', city(s.data.lat, s.data.lng), st, { trip: t.id, year, name: s.data.name }); });
        hit.forEach((x) => put(k, x[0], st, { trip: t.id, year, name: x[1] }));
        if (!hit.length) regions(k, d.city).forEach((r) => put(k, r, st, { trip: t.id, year }));
      }
    });
    /* 相簿：照片的位置就是證據。同一趟有行程的歸到那趟；只有相簿的（九州、馬來西亞）也算去過（使用者 2026-12-27） */
    (docs.albums || []).forEach((al) => {
      const t = docs.trips.find((q) => q.id === al.hubTrip) || docs.trips.find((q) => { const d = q.data; return d.start && d.end && al.start && al.start <= d.end && al.end >= d.start; }), year = String(al.start || '').slice(0, 4);
      if ((opt.year && year !== opt.year) || (opt.who && !(t && (docs.members || []).some((m) => m.trip === t.id && m.data.name === opt.who)))) return;
      const c = fromPhotos(al, t ? countries(t.data.country) : null), ref = (n) => Object.assign({ year, photos: n, album: al.folder }, t ? { trip: t.id } : {});
      for (const w in c) { put('W', w, 'been', Object.assign(ref(c[w].n), { parts: Object.keys(c[w].P) })); for (const r in c[w].C) put('C', r, 'been', ref(c[w].C[r])); for (const k in SUB) for (const r in c[w][k]) put(k, r, 'been', ref(c[w][k][r])); }
    });
    (docs.visits || []).forEach((v) => { const d = v.data; if ((opt.year && d.year !== opt.year) || (opt.who && d.who && d.who !== opt.who)) return; put('W', d.country, 'been', { visit: v.id, year: d.year }); (d.regions || []).forEach((r) => put(d.country === 'TWN' ? 'T' : 'J', r, 'been', { visit: v.id, year: d.year })); });
    if (!opt.year && !opt.who) docs.places.forEach((p) => { const d = p.data, c = d.lat != null ? at('W', d.lat, d.lng) : countries(d.country)[0]; put('W', c, 'want', { name: d.name }); for (const k in SUB) if (c === SUB[k]) put(k, d.lat != null ? at(k, d.lat, d.lng) : regions(k, d.city)[0], 'want', { name: d.name }); });
    return out;
  }
  const api = { G, SUB, memo, at, xy, name, countries, regions, collect, size, inRing, fromPhotos, prefs, HK, setCity, city, cityName, C: null };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_FOOT = api;
})(typeof window !== 'undefined' ? window : this);
