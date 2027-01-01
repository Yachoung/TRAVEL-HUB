/* 預估花費的規則（使用者 2026-12-28）：把機票、住宿、車資、門票、餐飲加總，標出每一項是哪來的；沒有價格的列出來，不當成 0。純計算。
 * 每一項：{key, cat, name, day, amt（原幣、全部人）, cur, twd, st:'paid'|'ok'|'est'|'none', src, url, at, ref} */
(function (root) {
  'use strict';
  const CATS = { flight: '機票', hotel: '住宿', home: '台灣來回機場', port: '當地機場來回', long: '長途車、船', city: '市內交通', car: '租車、開車', ticket: '門票、體驗', food: '餐飲', other: '其他' };
  const ST = { paid: '已付', ok: '查到的', est: '估的', none: '還沒有價格' }, r0 = Math.round;
  const BOAT = /渡輪|船|フェリー|ferry/i, FAR = /特急|新幹線|高鐵|火車|JR|快線|巴士|客運|train|bus/i;
  /**
   * o：{ n 人數, fx {幣別:台幣}, country, stays:[{name, from, to, h, tax}], legs:[{id, day, name, mode, min, km, walk, set, fare, port}], stops:[{id, day, name, food, costs}], plans:[{id,title,cat,amt,cur,per,src,at,est}], paid:[{id,title,cat,twd,ref}],
   *      passes:[{id, day, days, name, amt, cur, per, src, at, op}], est(leg)→{amt,cur}|null, foodDay:{amt,cur}|null, days, today }
   */
  function build(o) {
    const L = [], tw = (a, c) => a * (o.fx[c] || 0), ref = {}, moved = [], kx = (p) => p.ref || (p.est && p.est.key) || ''; o.paid.forEach((p) => { if (p.ref) ref[p.ref] = p; ((p.est && p.est.keys) || []).forEach((k) => (ref[k] = p)); });
    const cat = (p) => (p.est && CATS[p.est.cat] ? p.est.cat : CATS[p.cat] ? p.cat : p.cat === 'transit' ? 'long' : 'other');
    /* 訂了又換飯店：付的是舊的那家 → 新的照樣算進來，並提醒去處理舊的 */
    const left = (key, name) => { const p = ref[key], w = p && ((p.est && p.est.hotel) || ((/^(.*)，\d+ 晚$/.exec(p.title || '') || [])[1])); return !!(w && name && w !== name); };
    const add = (key, cat, name, x) => { const pd = ref[key]; if (pd && !(x.hotel && left(key, x.hotel))) return; if (pd) moved.push({ id: pd.id, was: (pd.est && pd.est.hotel) || pd.title.replace(/，\d+ 晚$/, ''), now: x.hotel, twd: +pd.twd || 0, day: x.day }); const has = x.amt != null && isFinite(x.amt) && x.amt !== '', amt = has ? +x.amt * (x.per === 'group' ? 1 : o.n) : null; L.push({ key, cat, name, day: x.day || 0, amt, one: has ? +x.amt : null, per: x.per || 'person', cur: x.cur || 'TWD', twd: has ? tw(amt, x.cur || 'TWD') : 0, st: !has ? 'none' : x.est ? 'est' : 'ok', src: x.src || '', url: x.url || '', at: x.at || '', ref: x.ref || '', note: x.note || '', hotel: x.hotel || '' }); };
    o.paid.forEach((p) => L.push({ key: 'paid:' + p.id, cat: cat(p), name: p.title, day: 0, est: p.est ? +p.est.twd || 0 : null, estName: p.est ? p.est.name : '', kx: kx(p), pool: kx(p) ? '' : p.cat === 'food' ? 'food' : p.cat === 'transit' ? 'city' : '', amt: p.twd, one: p.twd, per: 'group', cur: 'TWD', twd: +p.twd || 0, st: 'paid', src: '記帳', at: p.date || '', url: '', ref: '', note: '' }));
    o.plans.forEach((p) => add('plan:' + p.id, CATS[p.cat] ? p.cat : p.cat === 'transit' ? 'long' : 'other', p.title, p));
    (o.cars || []).forEach((c) => add('car:' + c.id, 'car', c.name, c));
    const had = (c) => L.some((x) => x.cat === c); if (o.abroad && !had('flight')) add('flight', 'flight', '來回機票', {}); if (o.abroad && !had('home')) add('home', 'home', '家裡到機場來回', {});
    o.stays.forEach((s) => { const k = 'hotel:' + s.from, nt = s.to - s.from + 1, h = s.h || {}, tot = h.total || (h.price ? h.price * nt : null); add(k, 'hotel', (s.name || '還沒決定住哪裡') + '，' + nt + ' 晚', { amt: tot, cur: 'TWD', per: 'group', day: s.from, est: !h.by, src: h.by || (tot ? 'Google 飯店參考價' : ''), url: h.url, at: h.at, hotel: s.name || '', note: h.rooms > 1 ? h.rooms + ' 間' : '' });
      if (s.tax && s.tax.amt) add('tax:' + s.from, 'hotel', '住宿稅（' + s.name + '）', { amt: s.tax.amt * nt, cur: s.tax.cur, per: 'person', day: s.from, est: s.tax.est, src: s.tax.src }); });
    /* 一日券：有買就取代它包含的那幾段 */
    const cover = {}; o.passes.forEach((p) => { (p.legs || []).forEach((i) => (cover[i] = p)); add('pass:' + p.id, 'city', p.name, Object.assign({}, p)); });
    const md = (g) => String(g.mode || '').split(/[，,→]/)[0].slice(0, 16); let near = {}; o.legs.forEach((g) => {
      if (g.walk || cover[g.id]) return; const cat = g.port ? 'port' : BOAT.test(g.mode || '') || (g.set && FAR.test(g.mode || '') && (g.km == null || g.km > 25)) ? 'long' : 'city', nm = g.name;
      if (g.fare && g.fare.amt != null) return add('leg:' + g.id, cat, nm, Object.assign({}, g.fare, { day: g.day, note: md(g) }));
      if (/免費/.test(g.mode || '')) return; const e = !g.set || cat === 'city' ? o.est(g) : null; if (e && e.amt === 0) return; if (e) return add('leg:' + g.id, cat, nm, { amt: e.amt, cur: e.cur, day: g.day, est: true, src: '用距離估的' });
      if (g.set || cat !== 'city') return add('leg:' + g.id, cat, nm, { day: g.day, note: md(g) }); (near[g.day] = near[g.day] || []).push(g);
    });
    const N = Object.keys(near); if (N.length) add('citybus', 'city', '市內交通（Day ' + N.join('、') + '）', {});
    const F = o.stops.filter((s) => s.food), fd = o.foodDay && o.foodDay.amt;
    o.stops.forEach((s) => { if (s.food && fd) return; (s.costs || []).forEach((c, i) => { if (c.amt > 0) add('stop:' + s.id + ':' + i, s.food ? 'food' : 'ticket', s.name + (c.label && !/^(門票|餐費|費用)$/.test(c.label) ? '，' + c.label : ''), Object.assign({}, c, { day: s.day })); }); if (!(s.costs || []).length && !s.food && !s.open) add('stop:' + s.id, 'ticket', s.name, { day: s.day }); });
    if (fd) add('food', 'food', '每天餐飲 × ' + o.days + ' 天', { amt: o.foodDay.amt * o.days, cur: o.foodDay.cur, est: true, src: '自己設定的每日預算' }); else { const no = F.filter((s) => !(s.costs || []).length); if (no.length) add('food', 'food', '餐飲（還有 ' + no.length + ' 餐沒填）', {}); }
    /* 旅途中零散記的餐費、車資：從每天的預算裡扣，不跟預估重複加 */
    L.forEach((x) => { if (x.st !== 'paid') { x.est = x.twd; x.used = 0; } });
    ['food', 'city'].forEach((k) => { let pot = L.reduce((m, x) => m + (x.pool === k ? x.twd : 0), 0); L.forEach((x) => { if (x.st === 'paid' || x.cat !== k || !(pot > 0)) return; const t = Math.min(pot, x.twd); pot -= t; x.used = t; if (t) { x.twd -= t; x.amt = x.twd / (o.fx[x.cur] || 1); x.note = '已經花了 ' + r0(t).toLocaleString('en-US'); } }); });
    const by = {}; Object.keys(CATS).forEach((c) => { const l = L.filter((x) => x.cat === c); if (l.length) by[c] = { sum: l.reduce((m, x) => m + x.twd, 0), miss: l.filter((x) => x.st === 'none').length, est: l.filter((x) => x.st === 'est').length, n: l.length }; });
    const sum = L.reduce((m, x) => m + x.twd, 0), buf = sum * (o.buf == null ? 8 : +o.buf) / 100;
    return { items: L, by, sum, buf, all: sum + buf, miss: L.filter((x) => x.st === 'none'), n: o.n, moved, noAmt: o.paid.filter((p) => p.blank).map((p) => ({ id: p.id, title: p.title, who: p.blank })) };
  }
  /** 預估和實際對照。每一列 {cat, name, est 預估（null＝記帳時還沒有預估）, act 實際, st:'paid'|'part'|'none'}；餐飲、零散車資合成一列 */
  function report(R) {
    const rows = [], P = {}; R.items.forEach((x) => {
      const k = x.pool || (x.st !== 'paid' && (x.cat === 'food' || x.cat === 'city') ? x.cat : ''); if (!k) return rows.push({ cat: x.cat, name: x.estName && x.cat !== 'hotel' ? x.estName : x.name, est: x.st === 'paid' ? x.est : x.st === 'none' ? null : x.est, act: x.st === 'paid' ? x.twd : 0, st: x.st === 'paid' ? 'paid' : 'none', add: x.st === 'paid' && x.est == null });
      const q = P[k] || (P[k] = { cat: k, name: k === 'food' ? '餐飲' : '市內交通', est: 0, act: 0, st: 'none', pool: 1 }); if (x.st === 'paid') { q.act += x.twd; q.st = 'part'; } else q.est += x.est || 0; });
    Object.values(P).forEach((q) => rows.push(q)); const cats = Object.keys(CATS).map((c) => { const l = rows.filter((r) => r.cat === c); return { cat: c, rows: l, est: l.reduce((m, r) => m + (r.est || 0), 0), act: l.reduce((m, r) => m + r.act, 0), open: l.filter((r) => r.st === 'none').length }; }).filter((c) => c.rows.length);
    const s = (k) => cats.reduce((m, c) => m + c[k], 0), done = rows.filter((r) => r.st === 'paid' && r.est != null); return { cats, est: s('est'), act: s('act'), open: s('open'), same: done.reduce((m, r) => m + r.act - r.est, 0) };
  }
  /** 一日券划不划算：同一天的市內交通加起來，跟使用者填的券比 → [{pass, sum, save}] */
  function passes(o) { return o.passes.map((p) => { const G = o.legs.filter((g) => (p.legs || []).includes(g.id)), c = p.cur, sum = G.reduce((m, g) => { const f = g.fare || o.est(g); return m + (f && f.cur === c ? +f.amt : 0); }, 0); return { pass: p, sum, save: sum - p.amt, all: G.length > 0 && G.every((g) => (g.fare || o.est(g) || {}).cur === c) }; }); }
  /** 兩次比較：行程改了（多一項、少一項、換飯店）跟價格自己變了分開。a、b：{key: [名稱, 原幣金額, 幣別, 台幣]} */
  function diff(a, b) {
    const trip = [], price = []; let fx = 0;
    Object.keys(Object.assign({}, a, b)).forEach((k) => { const x = a[k], y = b[k];
      if (!x || !y || x[0] !== y[0]) { const d = r0((y ? y[3] : 0) - (x ? x[3] : 0)); if (d || (x && x[1] != null) || (y && y[1] != null)) if (d) trip.push({ n: x && y ? x[0] + ' → ' + y[0] : (y || x)[0], how: x && y ? 'swap' : y ? 'add' : 'del', was: x ? r0(x[3]) : 0, now: y ? r0(y[3]) : 0, d }); return; }
      if (x[1] !== y[1] || x[2] !== y[2]) { const d = r0(y[3] - x[3]); if (d) price.push({ n: y[0], was: r0(x[3]), now: r0(y[3]), d, first: x[1] == null }); } else fx += y[3] - x[3]; });
    const s = (o) => r0(Object.values(o).reduce((m, x) => m + (x[3] || 0), 0)); return { was: s(a), now: s(b), trip, price, fx: r0(fx) };
  }
  /** 付了錢不算行程變動：用原本那一項比，只看金額有沒有差；零散的餐費、車資併回預算 */
  const flat = (R) => { const F = {}, pool = {}; R.items.forEach((x) => { if (x.pool) { pool[x.pool] = (pool[x.pool] || 0) + x.twd; return; } F[x.st === 'paid' && x.kx ? x.kx + (F[x.kx] ? '#' + x.key : '') : x.key] = [x.estName || x.name, x.amt, x.cur, Math.round(x.twd * 100) / 100]; });
    Object.keys(pool).forEach((k) => { const x = R.items.find((y) => y.cat === k && y.st !== 'paid' && y.used); if (x && F[x.key]) { F[x.key][3] = Math.round((F[x.key][3] + pool[k]) * 100) / 100; F[x.key][1] = F[x.key][3]; F[x.key][2] = 'TWD'; } else F['pool:' + k] = [k === 'food' ? '餐飲' : '市內交通', pool[k], 'TWD', pool[k]]; }); return F; };
  /** 查證超過半年，或快出發前還沒重查的，要提醒 */
  const old = (x, today, start) => { if (!x.at || x.st === 'paid') return false; const D = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5, age = D(String(x.at).slice(0, 10), today); return age > 180 || (start && D(today, start) <= 30 && D(today, start) >= 0 && age > 30); };
  const api = { CATS, ST, build, report, passes, diff, flat, old };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_COST = api;
})(typeof window !== 'undefined' ? window : globalThis);
