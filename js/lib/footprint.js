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
  /* 簡化輪廓分不出來的小地方，直接用範圍指定：[西, 南, 東, 北, 編號]（直島、豐島屬於香川縣） */
  const FIX = { W: [[103.6, 1.2, 104.1, 1.48, 'SGP'], [113.83, 22.15, 114.45, 22.56, 'HKG'], [113.52, 22.1, 113.6, 22.22, 'MAC'], [-161, 18, -154, 23, 'USA']], J: [[133.94, 34.42, 134.12, 34.505, 'JP-37']], T: [] };
  /** 這個位置在哪一塊。海邊、小島可能因為輪廓簡化落在外面 → 找最近的，太遠就回空字串 */
  function at(k, lat, lng) {
    if (lat == null || lng == null || lat === '' || !isFinite(lat) || !isFinite(lng)) return '';
    const fx = FIX[k].find((b) => lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3]); if (fx) return fx[4];
    const m = G[k], [x, y] = xy(m, +lat, +lng); let hit = '', best = k === 'W' ? 2.5 : 22;
    for (let i = m.r.length - 1; i >= 0; i--) if (m.r[i][2].some((r) => inRing(r, x, y))) return m.r[i][0];
    m.r.forEach((q) => q[2].forEach((r) => { for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const dx = r[i] - r[j], dy = r[i + 1] - r[j + 1], t = Math.max(0, Math.min(1, ((x - r[j]) * dx + (y - r[j + 1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x - r[j] - t * dx, y - r[j + 1] - t * dy); if (d < best) { best = d; hit = q[0]; } } }));
    return hit;
  }
  const name = (k, id) => (G[k].r.find((x) => x[0] === id) || [])[1] || '';
  const ALIAS = { 南韓: 'KOR', 大韓民國: 'KOR', 臺灣: 'TWN', 澳大利亞: 'AUS', 捷克共和國: 'CZE', 印度尼西亞: 'IDN', 新西蘭: 'NZL', 中國大陸: 'CHN', 英格蘭: 'GBR', 蘇格蘭: 'GBR' };
  /** 「奧地利、德國、捷克」→ 國家編號。認不得的不猜 */
  const countries = (txt) => [...new Set(String(txt || '').split(/[、，,・\/\s＋+]+/).map((n) => ALIAS[n] || (G.W.r.find((x) => x[1] === n) || [])[0]).filter(Boolean))];
  /** 文字裡提到的縣市（「京都大阪」「盛岡、仙台」）。都市名用對照表 */
  const CITY = { 札幌: '北海道', 小樽: '北海道', 函館: '北海道', 旭川: '北海道', 富良野: '北海道', 仙台: '宮城', 盛岡: '岩手', 金澤: '石川', 鎌倉: '神奈川', 橫濱: '神奈川', 箱根: '神奈川', 名古屋: '愛知', 神戶: '兵庫', 姬路: '兵庫', 松山: '愛媛', 高松: '香川', 高山: '岐阜', 輕井澤: '長野', 日光: '栃木', 熊野: '和歌山' };
  const regions = (k, txt) => { txt = String(txt || '').replace(/臺/g, '台').replace(/京都大阪/, '京都、大阪'); const t = k === 'J' ? txt.replace(/東京都/g, '東京') : txt, s = Object.keys(CITY).filter((c) => k === 'J' && t.includes(c)).map((c) => CITY[c]); return G[k].r.filter((x) => { const n = x[1].replace(/[都府縣市]$/, ''); return t.includes(n) || s.includes(n) || s.includes(x[1]); }).map((x) => x[0]); };

  /** docs：{trips, stops, places, visits, today}；opt：{year, who}（who＝只算這個人有去的，members 要給）
   *  → {W, J, T}，每個是 {編號: {st: 'been'|'plan'|'want', trips: [...], years: [...], names: [...]}} */
  function collect(docs, opt) {
    opt = opt || {}; const out = { W: {}, J: {}, T: {} }, rank = { want: 0, plan: 1, been: 2 };
    const put = (k, id, st, x) => { if (!id) return; const o = out[k][id] || (out[k][id] = { st, trips: [], visits: [], years: [], names: [] }); if (rank[st] > rank[o.st]) o.st = st; if (x.trip && !o.trips.includes(x.trip)) o.trips.push(x.trip); if (x.visit) o.visits.push(x.visit); if (st === 'been' && x.year && !o.years.includes(x.year)) o.years.push(x.year); if (x.name && !o.names.includes(x.name)) o.names.push(x.name); };
    docs.trips.forEach((t) => {
      const d = t.data, year = (d.start || '').slice(0, 4), st = d.stage === 'review' || (d.end && d.end < docs.today) || (d.start && d.start <= docs.today) ? 'been' : 'plan';
      if (opt.year && year !== opt.year) return;
      if (opt.who && !(docs.members || []).some((m) => m.trip === t.id && m.data.name === opt.who)) return;
      const list = docs.stops.filter((s) => s.trip === t.id && s.data.day > 0 && s.data.lat != null && !/交通/.test(s.data.cat || '') && !/機場|空港|airport/i.test(s.data.name)), said = countries(d.country);
      const cs = said.length ? said : [...new Set(list.map((s) => at('W', s.data.lat, s.data.lng)).filter(Boolean))];
      cs.forEach((c) => put('W', c, st, { trip: t.id, year }));
      for (const k in SUB) {
        if (!cs.includes(SUB[k])) continue;
        const hit = list.map((s) => [at('W', s.data.lat, s.data.lng) === SUB[k] || cs.length === 1 ? at(k, s.data.lat, s.data.lng) : '', s.data.name]).filter((x) => x[0]);
        hit.forEach((x) => put(k, x[0], st, { trip: t.id, year, name: x[1] }));
        if (!hit.length) regions(k, d.city).forEach((r) => put(k, r, st, { trip: t.id, year }));
      }
    });
    (docs.visits || []).forEach((v) => { const d = v.data; if ((opt.year && d.year !== opt.year) || (opt.who && d.who && d.who !== opt.who)) return; put('W', d.country, 'been', { visit: v.id, year: d.year }); (d.regions || []).forEach((r) => put(d.country === 'TWN' ? 'T' : 'J', r, 'been', { visit: v.id, year: d.year })); });
    if (!opt.year && !opt.who) docs.places.forEach((p) => { const d = p.data, c = d.lat != null ? at('W', d.lat, d.lng) : countries(d.country)[0]; put('W', c, 'want', { name: d.name }); for (const k in SUB) if (c === SUB[k]) put(k, d.lat != null ? at(k, d.lat, d.lng) : regions(k, d.city)[0], 'want', { name: d.name }); });
    return out;
  }
  const api = { G, SUB, at, xy, name, countries, regions, collect, size };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_FOOT = api;
})(typeof window !== 'undefined' ? window : this);
