/* 預估花費的規則（使用者 2026-12-28）：把機票、住宿、車資、門票、餐飲加總，標出每一項是哪來的；沒有價格的列出來，不當成 0。純計算。
 * 每一項：{key, cat, name, day, amt（原幣、全部人）, cur, twd, st:'paid'|'ok'|'est'|'none', src, url, at, ref} */
(function (root) {
  'use strict';
  const CATS = { flight: '機票', hotel: '住宿', home: '台灣來回機場', port: '當地機場來回', long: '長途車、船', city: '市內交通', ticket: '門票、體驗', food: '餐飲', other: '其他' };
  const ST = { paid: '已付', ok: '查到的', est: '估的', none: '還沒有價格' }, r0 = Math.round;
  const BOAT = /渡輪|船|フェリー|ferry/i, FAR = /特急|新幹線|高鐵|火車|JR|快線|巴士|客運|train|bus/i;
  /**
   * o：{ n 人數, fx {幣別:台幣}, country, stays:[{name, from, to, h, tax}], legs:[{id, day, name, mode, min, km, walk, set, fare, port}], stops:[{id, day, name, food, costs}], plans:[{id,title,cat,amt,cur,per,src,at,est}], paid:[{id,title,cat,twd,ref}],
   *      passes:[{id, day, days, name, amt, cur, per, src, at, op}], est(leg)→{amt,cur}|null, foodDay:{amt,cur}|null, days, today }
   */
  function build(o) {
    const L = [], tw = (a, c) => a * (o.fx[c] || 0), ref = {}; o.paid.forEach((p) => { if (p.ref) ref[p.ref] = p; });
    const add = (key, cat, name, x) => { const pd = ref[key]; if (pd) return; const has = x.amt != null && isFinite(x.amt) && x.amt !== '', amt = has ? +x.amt * (x.per === 'group' ? 1 : o.n) : null; L.push({ key, cat, name, day: x.day || 0, amt, one: has ? +x.amt : null, per: x.per || 'person', cur: x.cur || 'TWD', twd: has ? tw(amt, x.cur || 'TWD') : 0, st: !has ? 'none' : x.est ? 'est' : 'ok', src: x.src || '', url: x.url || '', at: x.at || '', ref: x.ref || '', note: x.note || '' }); };
    o.paid.forEach((p) => L.push({ key: 'paid:' + p.id, cat: CATS[p.cat] ? p.cat : p.cat === 'transit' ? 'long' : 'other', name: p.title, day: 0, amt: p.twd, one: p.twd, per: 'group', cur: 'TWD', twd: +p.twd || 0, st: 'paid', src: '記帳', at: p.date || '', url: '', ref: '', note: '' }));
    o.plans.forEach((p) => add('plan:' + p.id, CATS[p.cat] ? p.cat : p.cat === 'transit' ? 'long' : 'other', p.title, p));
    const had = (c) => L.some((x) => x.cat === c); if (o.abroad && !had('flight')) add('flight', 'flight', '來回機票', {}); if (o.abroad && !had('home')) add('home', 'home', '家裡到機場來回', {});
    o.stays.forEach((s) => { const k = 'hotel:' + s.from, nt = s.to - s.from + 1, h = s.h || {}, tot = h.total || (h.price ? h.price * nt : null); add(k, 'hotel', (s.name || '還沒決定住哪裡') + '，' + nt + ' 晚', { amt: tot, cur: 'TWD', per: 'group', day: s.from, est: !h.by, src: h.by || (tot ? 'Google 飯店參考價' : ''), url: h.url, at: h.at });
      if (s.tax && s.tax.amt) add('tax:' + s.from, 'hotel', '住宿稅（' + s.name + '）', { amt: s.tax.amt * nt, cur: s.tax.cur, per: 'person', day: s.from, est: s.tax.est, src: s.tax.src }); });
    /* 一日券：有買就取代它包含的那幾段 */
    const cover = {}; o.passes.forEach((p) => { (p.legs || []).forEach((i) => (cover[i] = p)); add('pass:' + p.id, 'city', p.name, Object.assign({}, p)); });
    let near = {}; o.legs.forEach((g) => {
      if (g.walk || cover[g.id]) return; const cat = g.port ? 'port' : BOAT.test(g.mode || '') || (g.set && FAR.test(g.mode || '') && (g.km == null || g.km > 25)) ? 'long' : 'city', nm = g.name;
      if (g.fare && g.fare.amt != null) return add('leg:' + g.id, cat, nm, Object.assign({}, g.fare, { day: g.day }));
      if (/免費/.test(g.mode || '')) return; const e = !g.set || cat === 'city' ? o.est(g) : null; if (e && e.amt === 0) return; if (e) return add('leg:' + g.id, cat, nm, { amt: e.amt, cur: e.cur, day: g.day, est: true, src: '用距離估的' });
      if (g.set || cat !== 'city') return add('leg:' + g.id, cat, nm, { day: g.day }); (near[g.day] = near[g.day] || []).push(g);
    });
    const N = Object.keys(near); if (N.length) add('citybus', 'city', '市內交通（Day ' + N.join('、') + '）', {});
    const F = o.stops.filter((s) => s.food), fd = o.foodDay && o.foodDay.amt;
    o.stops.forEach((s) => { if (s.food && fd) return; (s.costs || []).forEach((c, i) => { if (c.amt > 0) add('stop:' + s.id + ':' + i, s.food ? 'food' : 'ticket', s.name + (c.label && !/^(門票|餐費|費用)$/.test(c.label) ? '，' + c.label : ''), Object.assign({}, c, { day: s.day })); }); if (!(s.costs || []).length && !s.food && !s.open) add('stop:' + s.id, 'ticket', s.name, { day: s.day }); });
    if (fd) add('food', 'food', '每天餐飲 × ' + o.days + ' 天', { amt: o.foodDay.amt * o.days, cur: o.foodDay.cur, est: true, src: '自己設定的每日預算' }); else { const no = F.filter((s) => !(s.costs || []).length); if (no.length) add('food', 'food', '餐飲（還有 ' + no.length + ' 餐沒填）', {}); }
    const by = {}; Object.keys(CATS).forEach((c) => { const l = L.filter((x) => x.cat === c); if (l.length) by[c] = { sum: l.reduce((m, x) => m + x.twd, 0), miss: l.filter((x) => x.st === 'none').length, est: l.filter((x) => x.st === 'est').length, n: l.length }; });
    const sum = L.reduce((m, x) => m + x.twd, 0), buf = sum * (o.buf == null ? 8 : +o.buf) / 100;
    return { items: L, by, sum, buf, all: sum + buf, miss: L.filter((x) => x.st === 'none'), n: o.n };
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
  const flat = (R) => Object.fromEntries(R.items.map((x) => [x.key, [x.name, x.amt, x.cur, Math.round(x.twd * 100) / 100]]));
  /** 查證超過半年，或快出發前還沒重查的，要提醒 */
  const old = (x, today, start) => { if (!x.at || x.st === 'paid') return false; const D = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5, age = D(String(x.at).slice(0, 10), today); return age > 180 || (start && D(today, start) <= 30 && D(today, start) >= 0 && age > 30); };
  const api = { CATS, ST, build, passes, diff, flat, old };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_COST = api;
})(typeof window !== 'undefined' ? window : globalThis);
