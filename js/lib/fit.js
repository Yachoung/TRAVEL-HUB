/* 把收藏排進已經排好的行程（使用者 12/28）：每個景點試放每一天、每個位置，找最順路的；塞不下就找「改哪一個地方」放得下。
 * 只算，不連線、不碰畫面。原本的行程不動：訂位、固定班次、必去的一律不拿掉也不縮短。
 * I.join、I.cut：插入、拿掉一站時怎麼處理查好的班次（畫面那邊給）。
 * I：{ days:[{day, list:[站], skip}], items:[要加的], ev(day, list) → {go, end, steps, bad:[{k, t}], at:{id: 到的時間}} }
 *   站：{id, data, food, meal:'午餐'|'', fuss＝原本的餐被往後推多少, free:可以縮短或拿掉, trim:可以縮短到幾分, head:前面不能插, tail:後面不能插}；item 另有 stay
 * 結果 kind：ok 順路（多 15 分以內）、bend 要繞一點（16～40）、fix 順路但要改行程、far 不順路 */
(function (root) {
  'use strict';
  const NEAR = 15, BEND = 40;
  const put = (L, i, x) => L.slice(0, i).concat([x], L.slice(i));
  const clip = (x, stay) => Object.assign({}, x, { data: Object.assign({}, x.data, { stay }) });
  function spots(L) { let a = 0, b = L.length; L.forEach((s, i) => { if (s.head) a = i + 1; }); for (let i = L.length - 1; i >= 0; i--) if (L[i].tail) b = i; return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i); }
  /** 這天每個位置都試，壞處少的、繞得少的在前面 */
  function tries(I, day, L, x, base) {
    return spots(L).map((i) => { const list = I.join ? I.join(L, i, x) : put(L, i, x), r = I.ev(day, list); return { day, i, list, r, ex: Math.max(0, Math.round(r.go - base.go)), bad: r.bad }; }).sort((a, b) => a.bad.length - b.bad.length || a.ex + (a.r.fuss || 0) - b.ex - (b.r.fuss || 0) || a.r.end - b.r.end);
  }
  /** 塞不下時，只改一個地方能不能放下。回傳最多 2 個建議，改得少的在前 */
  function fixes(I, day, L, x, base) {
    const out = [], add = (k, id, name, n, L2, x2) => { if (out.some((q) => q.k === k)) return true; const T = tries(I, day, L2, x2 || x, base).filter((q) => q.ex <= BEND), soft = (q) => q.bad.length && q.bad.every((b) => b.soft), t = (k === 'over' ? null : T.find((q) => !q.bad.length)) || (k === 'over' || k === 'self' || k === 'swap' ? T.find(soft) : null); if (t) out.push(Object.assign(t, { fix: { k, id, name, n } })); return !!t; };
    add('over', x.id, x.data.name, 0, L);   // 只是步數多一點點：讓使用者自己決定
    if (!x.food && x.data.stay > 30) for (const m of [45, 30]) if (m < x.data.stay && !out.length && add('self', x.id, x.data.name, m, L, clip(x, m))) break;
    const T = L.filter((s) => s.trim && s.trim < +s.data.stay).sort((a, b) => b.data.stay - a.data.stay);
    cut: for (const less of [15, 30, 45, 60]) for (const s of T) if (+s.data.stay - less >= s.trim && add('trim', s.id, s.data.name, +s.data.stay - less, L.map((q) => (q === s ? clip(s, +s.data.stay - less) : q)))) break cut;
    if (x.food) for (const s of L) if (s.meal && s.meal !== '早餐' && s.free && add('swap', s.id, s.data.name, 0, I.cut ? I.cut(L, s) : L.filter((q) => q !== s))) break;
    if (out.length < 2) for (const s of L.filter((q) => q.free && !q.meal).sort((a, b) => a.data.stay - b.data.stay)) if (add('wait', s.id, s.data.name, 0, I.cut ? I.cut(L, s) : L.filter((q) => q !== s))) break;
    const w = { swap: 0, self: 1, over: 2, trim: 3, wait: 4 }; return out.sort((a, b) => (a.bad.length ? 1 : 0) + w[a.fix.k] / 2 - (b.bad.length ? 1 : 0) - w[b.fix.k] / 2).slice(0, 2);
  }
  /** 一個景點對目前的行程：最好放哪裡 */
  function best(I, S, x) {
    const D = I.days.filter((d) => !d.skip).map((d) => { const L = S[d.day], base = I.ev(d.day, L), t = tries(I, d.day, L, x, base); return { d, L, base, t }; }).filter((q) => q.t.length); if (!D.length) return { kind: 'far', ex: null };
    const clean = D.map((q) => q.t[0]).filter((t) => !t.bad.length).sort((a, b) => a.ex - b.ex)[0], low = D.map((q) => ({ q, t: q.t.slice().sort((a, b) => a.ex - b.ex || a.bad.length - b.bad.length)[0] })).sort((a, b) => a.t.ex - b.t.ex);
    if (clean && clean.ex <= NEAR) return Object.assign({ kind: 'ok' }, clean);
    /* 有一天明顯比較順，只是塞不下 → 先建議改那天 */
    const L = low.filter((q) => q.t.ex <= BEND && (!clean || q.t.ex + 15 < clean.ex)).slice(0, 2); let fx = [];
    for (const q of L) { fx = fixes(I, q.q.d.day, q.q.L, x, q.q.base); if (fx.length) return { kind: 'fix', first: q === low[0] ? null : { day: low[0].t.day, ex: low[0].t.ex }, day: q.t.day, ex: q.t.ex, why: q.t.bad, fixes: fx, alt: clean && clean.ex <= BEND ? clean : null }; }
    if (clean && clean.ex <= BEND) return Object.assign({ kind: 'bend' }, clean);
    const n = low[0].t; return { kind: 'far', day: n.day, ex: n.ex, why: n.ex <= BEND ? n.bad : [] };
  }
  /** 全部一起算。picks：Map(id → null 自動 | {k, id} 選了哪個建議)；auto＝先把順路的都勾起來 */
  function run(I, picks, auto) {
    const S = {}; I.days.forEach((d) => (S[d.day] = d.list)); const placed = [], lost = [], find = (id) => I.items.find((x) => x.id === id), use = (x, t) => { S[t.day] = t.list; placed.push({ x, day: t.day, ex: t.ex, fix: t.fix || null, at: t.r.at[x.id] }); };
    for (const [id, want] of picks) {
      const x = find(id); if (!x) continue; const b = best(I, S, x), t = want ? (b.fixes || []).find((f) => f.fix.k === want.k && f.fix.id === want.id) || (b.kind === 'ok' ? b : null) || (b.fixes || [])[0] : b.kind === 'ok' || b.kind === 'bend' ? b : b.alt;
      if (t) use(x, t); else { lost.push(x); picks.delete(id); }
    }
    let rest; for (;;) {
      rest = I.items.filter((x) => !placed.some((p) => p.x === x)).map((x) => ({ x, b: best(I, S, x) })); if (!auto) break;
      const n = rest.filter((q) => q.b.kind === 'ok').sort((a, b) => a.b.ex - b.b.ex)[0]; if (!n) break; picks.set(n.x.id, null); use(n.x, n.b);
    }
    return { S, placed, rest, lost };
  }
  /** 已經在行程或待排裡：Google 編號一樣，或很近而且名稱有一段一樣 */
  function same(a, b) {
    if (a.gid && b.gid && a.gid === b.gid) return true; const cut = (s) => String(s || '').split(/[\s（）()・、,，／/｜|]+/).filter((q) => q.length >= 2), A = cut(a.name).concat(cut(a.ja)), B = cut(b.name).concat(cut(b.ja)), full = String(a.name) === String(b.name);
    if (a.lat == null || b.lat == null) return full; const k = 111 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos(a.lat * Math.PI / 180));
    return k < 0.6 && (full || A.some((p) => B.some((q) => p === q || (Math.min(p.length, q.length) >= 3 && (p.includes(q) || q.includes(p))))));
  }
  const api = { run, best, same, NEAR, BEND };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_FIT = api;
})(this);
