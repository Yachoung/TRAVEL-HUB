/* 分幾個地方住（規則書 P14、P16）：景點分成相隔很遠的幾群時，算出每一群住哪裡、住幾晚、先後順序。只算，不連線、不碰畫面。 */
(function (root) {
  'use strict';
  const FAR = 50, ok = (p) => !!p && p.lat != null && p.lat !== '' && isFinite(p.lat) && isFinite(p.lng);
  const km = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  /** 到每個點加起來最近的位置：直接挑其中一個景點，才不會落在山裡或海上 */
  const mid = (L) => { let b = null; L.forEach((p) => { const s = L.reduce((m, q) => m + km(p, q), 0); if (!b || s < b.s) b = { p, s }; }); return b.p; };
  function halve(L) {
    let a = null, b = null, far = 0; L.forEach((p, i) => L.forEach((q, j) => { if (j > i && km(p, q) > far) { far = km(p, q); a = p; b = q; } })); if (far < FAR) return null;
    let A, B; for (let i = 0; i < 8; i++) { A = []; B = []; L.forEach((p) => (km(p, a) <= km(p, b) ? A : B).push(p)); if (!A.length || !B.length) return null; const c = mid(A), d = mid(B); if (c === a && d === b) break; a = c; b = d; }
    return A.length >= 2 && B.length >= 2 && km(a, b) >= FAR ? [A, B] : null;   // 只有一個遠的景點：當天來回，不換飯店
  }
  /** 照要玩的內容分晚數，每個地方至少 1 晚 */
  function share(w, nights) {
    const n = w.map(() => 1); let left = nights - w.length; const sum = w.reduce((a, b) => a + b, 0) || 1; while (left-- > 0) { let k = 0; w.forEach((x, i) => { if (x / sum * nights - n[i] > w[k] / sum * nights - n[k]) k = i; }); n[k]++; } return n;
  }
  /** 重新編第幾晚。L：[{…, nights}] */
  const number = (L) => { let d = 1; return L.map((b) => { const x = Object.assign({}, b, { from: d, to: d + b.nights - 1 }); d += b.nights; delete x.nights; return x; }); };
  const perms = (L) => (L.length < 2 ? [L] : L.flatMap((x, i) => perms(L.filter((_, j) => j !== i)).map((r) => [x].concat(r))));
  /**
   * pts：[{name, lat, lng, stay}]、n：天數、first：從哪裡開始、last：最後要去哪裡（都可以沒有）
   * 回傳 [{name, lat, lng, from, to, why, spots, guess}]；不用分就回 null
   */
  function split(pts, n, first, last) {
    let G = [pts.filter(ok)]; if (n < 3 || G[0].length < 4) return null; const max = Math.min(3, Math.floor((n - 1) / 2) || 1, n - 1); if (n === 3 || max < 2) { if (n < 3) return null; }
    while (G.length < Math.max(2, max)) { let k = -1, H = null; G.forEach((g, i) => { const h = halve(g); if (h && (k < 0 || g.length > G[k].length)) { k = i; H = h; } }); if (!H) break; G.splice(k, 1, H[0], H[1]); }
    if (G.length < 2) return null;
    const S = G.map((g) => { const c = mid(g); return { name: String(c.name || '').split(/[（(]/)[0].trim() + ' 附近', lat: +c.lat, lng: +c.lng, spots: g.length, w: g.reduce((m, p) => m + (+p.stay || 60), 60), guess: true }; });
    let best = null; perms(S).forEach((L) => { const d = (ok(first) ? km(first, L[0]) : 0) + (ok(last) ? km(L[L.length - 1], last) : 0) + L.reduce((m, x, i) => m + (i ? km(L[i - 1], x) : 0), 0); if (!best || d < best.d - 0.1) best = { d, L }; });
    const nn = share(best.L.map((x) => x.w), n - 1), top = Math.max(...nn);
    return number(best.L.map((x, i) => { const y = Object.assign({}, x, { nights: nn[i], why: top - Math.min(...nn) >= 2 && nn[i] === top ? '這邊想去的地方比較多，有 ' + x.spots + ' 個' : '' }); delete y.w; return y; }));
  }
  /** 哪幾晚沒有住宿、多出幾晚。bases 照順序 */
  function gaps(L, n) { const miss = []; for (let d = 1; d < n; d++) if (!L.some((b) => d >= b.from && d <= b.to)) miss.push(d); return { miss, over: Math.max(0, ...L.map((b) => b.to - (n - 1))) }; }
  /** 某一處多住或少住一晚，後面的往後推 */
  function nudge(L, i, by) { return number(L.map((b, k) => Object.assign({}, b, { nights: Math.max(1, b.to - b.from + 1 + (k === i ? by : 0)) }))); }
  /** 重新引導時要留著的（使用者 2026-12-28）：分段住宿、自訂的出門和回來時間、不要的餐。
   *  was＝舊的 plan、base＝這次引導選的住宿、n＝天數、edge＝航班算出來的第一天和最後一天時間 */
  function carry(was, base, n, edge) {
    const p = was || {}, out = {}, days = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => +k >= 1 && +k <= n)), b0 = p.base || {}, b1 = base || {};
    /* 這次另外選了飯店：照新選的，舊的分段就不適用了 */
    if ((p.bases || []).length && b0.name === b1.name && b0.lat === b1.lat && b0.lng === b1.lng) { const L = p.bases.filter((b) => b.from < n).map((b) => Object.assign({}, b, { to: Math.min(b.to, n - 1) })); if (L.length) out.bases = L; }
    const t = days(p.times), hm = (a, b, f) => (!a ? b : !b ? a : f ? (a > b ? a : b) : a < b ? a : b);   // 'HH:MM' 可以直接比大小
    Object.keys(edge || {}).forEach((k) => { const u = t[k] || {}, e = edge[k]; t[k] = Object.assign({}, e, u); if (+k === 1 && e.start) t[k].start = hm(u.start, e.start, true); if (e.end) t[k].end = hm(u.end, e.end, false); });   // 飛機還沒到、已經要去機場的時間不能照舊
    out.times = t; if (Object.keys(days(p.mealOff)).length) out.mealOff = days(p.mealOff);
    return out;
  }
  const api = { split, gaps, nudge, number, km, carry };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_BASES = api;
})(this);
