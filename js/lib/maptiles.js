/* 離線地圖的範圍計算：哪些圖磚要下載、哪個檔案有。只算，不連線、不碰畫面。
 * 圖磚檔（NAS 上，PMTiles）一個國家一個；SETS 的範圍要跟 nas/photo-sorter/maps.sh 一樣。 */
(function (root) {
  'use strict';
  /* 有重疊時先列的先用。[西, 南, 東, 北] */
  const SETS = { tw: ['台灣', [118.1, 21.8, 122.1, 26.4]], kr: ['韓國', [125.8, 33.0, 129.65, 38.65]], jp: ['日本', [122.9, 24.0, 146.0, 45.6]], vn: ['越南', [102.1, 8.3, 109.6, 23.4]] };
  const ZMAX = 15, R = Math.PI / 180;
  const x = (lng, z) => Math.floor(((lng + 180) / 360) * 2 ** z), y = (lat, z) => { const s = Math.min(85, Math.max(-85, lat)) * R; return Math.floor(((1 - Math.log(Math.tan(s) + 1 / Math.cos(s)) / Math.PI) / 2) * 2 ** z); };
  const setOf = (p) => Object.keys(SETS).find((k) => { const b = SETS[k][1]; return p.lng >= b[0] && p.lng <= b[2] && p.lat >= b[1] && p.lat <= b[3]; }) || '';
  /** 一個點周圍 km 公里的方框 */
  const around = (p, km) => { const a = km / 111.3, o = a / Math.max(0.2, Math.cos(p.lat * R)); return [p.lng - o, p.lat - a, p.lng + o, p.lat + a]; };
  const bound = (pts) => [Math.min(...pts.map((p) => p.lng)), Math.min(...pts.map((p) => p.lat)), Math.max(...pts.map((p) => p.lng)), Math.max(...pts.map((p) => p.lat))];
  /** parts：[{box, z0, z1}] → 不重複的 ['z/x/y'] */
  function tiles(parts) {
    const out = new Set();
    parts.forEach((q) => { for (let z = q.z0; z <= q.z1; z++) { const a = x(q.box[0], z), b = x(q.box[2], z), c = y(q.box[3], z), d = y(q.box[1], z); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) out.add(z + '/' + i + '/' + j); } });
    return [...out];
  }
  /** 把點分成幾群（同一群互相在 km 公里內），每群一個大框，四國和東京不會連成一大片 */
  function groups(pts, km) {
    const left = pts.slice(), out = [];
    while (left.length) { const g = [left.shift()]; for (let i = 0; i < g.length; i++) for (let j = left.length - 1; j >= 0; j--) { const d = Math.hypot((g[i].lat - left[j].lat) * 111.3, (g[i].lng - left[j].lng) * 111.3 * Math.cos(g[i].lat * R)); if (d <= km) g.push(left.splice(j, 1)[0]); } out.push(g); }
    return out;
  }
  /** 三種大小。細圖（15 級看得到小巷和建築），外圍用粗一點的圖，才不會一離開景點就空白 */
  const SIZE = { s: ['景點附近', '每個景點周圍 1.5 公里', 1.5, 12], m: ['加大', '周圍 4 公里，走遠一點也有', 4, 13], l: ['整個地區', '周圍 8 公里，中間的路也看得清楚', 8, 14] };
  function trip(pts, size) {
    const s = SIZE[size], parts = []; if (!pts.length) return parts;
    groups(pts, 60).forEach((g) => { const b = bound(g), p = around({ lat: b[1], lng: b[0] }, 6), q = around({ lat: b[3], lng: b[2] }, 6); parts.push({ box: [p[0], p[1], q[2], q[3]], z0: 0, z1: s[3] }); });
    pts.forEach((p) => parts.push({ box: around(p, s[2]), z0: s[3], z1: ZMAX })); return parts;
  }
  const view = (box) => [{ box, z0: 0, z1: ZMAX }];
  /** 這些點都在下載過的範圍裡嗎（看最細那級的圖磚在不在） */
  const covers = (parts, pts) => { const t = new Set(tiles(parts.filter((q) => q.z1 === ZMAX).map((q) => Object.assign({}, q, { z0: ZMAX })))); return pts.length > 0 && pts.every((p) => t.has(ZMAX + '/' + x(p.lng, ZMAX) + '/' + y(p.lat, ZMAX))); };
  /** 相鄰的資料合併成一次下載：list [{o, n}]（位置、長度）→ [{o, n, items}] */
  function chunks(list, gap, max) {
    const out = []; list.slice().sort((a, b) => a.o - b.o).forEach((t) => { const c = out[out.length - 1]; if (c && t.o - (c.o + c.n) <= gap && t.o + t.n - c.o <= max) { c.n = Math.max(c.n, t.o + t.n - c.o); c.items.push(t); } else out.push({ o: t.o, n: t.n, items: [t] }); });
    return out;
  }
  const mb = (n) => (n >= 1e6 ? (n / 1048576).toFixed(n < 1e7 ? 1 : 0) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const api = { SETS, SIZE, ZMAX, x, y, setOf, around, bound, tiles, groups, trip, view, covers, chunks, mb };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_TILES = api;
})(this);
