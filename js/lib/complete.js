/* 由程式補滿整趟（使用者 12/25）：接手做到一半的行程，照規則查缺補漏。只算、不碰畫面、不連線。
 * 規則：靠近的排一起；依交通、營業時間分到各天；早午晚餐要排或留時間，使用者刪掉的那餐不再補；
 *       排不下只「建議」剔除，最繞路的先，指標景點和必去一律不剔除，留給使用者決定；
 *       每天有出門和回到住宿的時間；車程長但走路不多的那天，可以早一點出門、晚一點回來。
 * input：{ days:[{day, start, end, set, base, endBase, edge:第一天或最後一天, bag:換飯店要先去放行李的飯店, weekday, off:['早餐'…], skip, pins:[站]}], stops:[站], limit, leg(a,b), avoid(站,day) }
 *   站：{id, name, lat, lng, stay, steps, icon, periods, arrive:分鐘|null, meal:'午餐'|'', kind, mv:{min, steps, prev:前一站編號, hard:查好的班次, dep:幾點開}＝自己填好的班次}；pins 是不能動的站（照順序、留在那天）
 * 回傳 { days:[{day, items, start, end, over, travel, play, idle, steps, early}], drop:[{id, name, day, save}], stuck:[{day, ids, why}], travel } */
(function (root) {
  'use strict';
  const MEAL = { 早餐: 40, 午餐: 60, 晚餐: 75 }, FAR = 150, EXTRA = 60, BASE_STEPS = 1500;
  const M = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const dist = (a, b) => { if (!a || !b || a.lat == null || b.lat == null) return 0; const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  /** 到的時候要等多久才開：0＝有開或查不到，-1＝這天去不成 */
  function waitOpen(s, wd, at) {
    const q = s.periods; if (!q || !q.length || wd == null) return 0; if (q.length === 1 && !q[0].c) return 0; let best = -1;
    q.forEach((p) => { if (p.d !== wd) return; const o = M(p.o), c = M(p.c), e = c <= o ? c + 1440 : c, t = Math.max(at, o); if (t + Math.min(s.stay, 45) <= e && (best < 0 || t - at < best)) best = t - at; });
    return best;
  }
  /** 把一天走一遍。seq：景點順序（含不能動的） */
  function walk(d, seq, I, start) {
    const items = [], off = d.off || [], has = {}, end = d.end; let t = start, cur = d.base || null, pid = '', travel = 0, play = 0, idle = 0, steps = BASE_STEPS, bad = 0, late = 0;
    seq.forEach((s) => { if (s.meal) has[s.meal] = 1; });
    const due = { 早餐: !has.早餐 && !off.includes('早餐') && start <= 600, 午餐: !has.午餐 && !off.includes('午餐') && start <= 750, 晚餐: !has.晚餐 && !off.includes('晚餐') && end >= 1110 };
    const go = (s) => { if (s.mv && (s.mv.hard || s.mv.prev === pid)) return { min: s.mv.min, steps: s.mv.steps }; if (!cur || s.lat == null || cur.lat == null) return { min: 0, steps: 0 }; return I.leg(cur, s); };
    const eat = (k, from, at) => { const w = Math.max(0, at - t); idle += w; t += w; items.push({ type: 'meal', meal: k, at: t, leave: t + MEAL[k], near: from, wait: w }); t += MEAL[k]; steps += 300; due[k] = false; };
    if (d.bag && due.早餐) eat('早餐', cur, t);   // 換飯店那天：先在原本的地方吃，再搬
    if (d.bag) { const l = go(d.bag); travel += l.min; steps += l.steps; t += l.min; items.push({ type: 'bag', name: d.bag.name, lat: d.bag.lat, lng: d.bag.lng, at: t, leave: t + 20, leg: l }); t += 20; cur = d.bag; }
    if (due.早餐) eat('早餐', cur, t);
    seq.forEach((s) => {
      let l = go(s), fix = s.arrive != null, at = fix ? s.arrive : t + l.min, leave = at + s.stay;
      /* 這站玩完會錯過吃飯時間：已經接近用餐時間就在這裡先吃，還早就到下一站附近再吃 */
      [['午餐', 680, 660, 800], ['晚餐', 1035, 1020, 1170]].forEach(([k, now, open, last]) => {
        if (!due[k] || (!fix && leave <= last) || (fix && s.arrive < now)) return;
        if (t >= now || (fix && t + l.min + MEAL[k] > at)) { if (!(fix && Math.max(t, open) + MEAL[k] + l.min > at)) eat(k, cur || s, Math.max(t, open)); }
        else if (!s.meal) { travel += l.min; steps += l.steps; t += l.min; if (s.lat != null) cur = s; l = { min: 0, steps: 0 }; eat(k, s, Math.max(t, open)); }
        at = fix ? s.arrive : t + l.min; leave = at + s.stay;
      });
      if (s.mv && s.mv.dep != null && s.mv.prev !== pid && t > s.mv.dep - 15) late += t - s.mv.dep + 15;   // 前面插了別站：開車前 15 分要到
      travel += l.min; steps += l.steps + (s.steps || 0); t += l.min;
      if (fix) { if (t > s.arrive) late += t - s.arrive; else if (!(s.mv && s.mv.fly)) idle += s.arrive - t; t = Math.max(t, s.arrive); }
      else { const w = waitOpen(s, d.weekday, t); if (w < 0) bad += 1; else if (w) { idle += w; t += w; } }
      if (I.avoid && !s.pin && I.avoid(s, d.day)) bad += 0.4;
      items.push({ type: 'stop', id: s.id, name: s.name, at: t, leave: t + s.stay, leg: l, wait: fix ? 0 : t - at > 0 ? t - at : 0, s }); t += s.stay; if (!s.meal && s.kind !== 'move' && s.kind !== 'hotel') play += s.stay; if (s.lat != null) cur = s; pid = s.id;
    });
    const home = d.endBase, back = () => (home && cur && cur !== home && cur.lat != null ? I.leg(cur, home) : { min: 0, steps: 0 });
    if (due.午餐 && t >= 640 && t <= 840) eat('午餐', cur || home, Math.max(t, 690));
    /* 太早玩完：回住宿附近吃晚餐，中間那段記成空檔，之後補咖啡或購物 */
    if (due.晚餐) { if (t < 1000 && home) { const l = back(); const w = Math.max(t, 1065); const near = l.min <= 12 ? cur : home; if (near === home) { travel += l.min; steps += l.steps; t += l.min; cur = home; } eat('晚餐', near, w); } else eat('晚餐', cur || home, Math.max(t, 1050)); }
    const b = back(); travel += b.min; steps += b.steps; t += b.min;
    return { items, start, end: t, back: b, travel, play, idle, steps, bad, late };
  }
  /** 算一天：平常照預設時間；車程長、走路不多、超過一點點的，容許早一小時出門、晚一小時回來 */
  function sim(d, seq, I) {
    let r = walk(d, seq, I, d.start), lim = d.end; const far = r.travel >= FAR && r.steps <= I.limit * 0.85;
    if (far && !d.set && !d.edge && r.end > d.end) { const e = walk(d, seq, I, d.start - EXTRA); r = e; r.early = true; lim = d.end + EXTRA; }
    r.over = Math.max(0, r.end - lim); r.overSteps = Math.max(0, r.steps - I.limit); r.far = far; return r;
  }
  function cost(d, r) {
    const cap = Math.max(200, d.end - d.start - 180), k = r.play / cap, none = !d.edge && !r.items.some((x) => x.s) ? 260 : 0;   // 中間的日子不要整天空著
    /* 走路就到的景點排同一天 */
    const L = r.items.filter((x) => x.s && x.s.lat != null).map((x) => x.s); let near = 0; L.forEach((a, i) => L.forEach((b, j) => { if (j > i && dist(a, b) <= 1) near++; }));
    return r.travel * 1.5 - near * 60 + r.idle * 0.25 + r.over * 8 + r.overSteps / 40 + r.bad * 260 + r.late * 12 + none + cap * k * k * 0.9 + (d.bag ? r.items.filter((x) => x.s && !x.s.pin && dist(x.s, d.endBase) > 20).length * 150 : 0);
  }
  function solve(I, free) {
    const D = I.days.filter((d) => !d.skip), P = {}, C = {};
    D.forEach((d) => { P[d.day] = (d.pins || []).slice(); C[d.day] = cost(d, sim(d, P[d.day], I)); });
    /** 某站放進某天最好的位置。不能動的站之間順序不變 */
    const best = (d, seq, s) => { let b = null; for (let i = 0; i <= seq.length; i++) { const q = seq.slice(); q.splice(i, 0, s); const c = cost(d, sim(d, q, I)); if (!b || c < b.c) b = { c, q }; } return b; };
    const base = (s) => Math.min(...D.map((d) => dist(d.endBase || d.base, s)));
    free.slice().sort((a, b) => base(b) - base(a) || (a.id < b.id ? -1 : 1)).forEach((s) => { let b = null; D.forEach((d) => { const x = best(d, P[d.day], s), g = x.c - C[d.day]; if (!b || g < b.g) b = { g, d, x }; }); if (b) { P[b.d.day] = b.x.q; C[b.d.day] = b.x.c; } });
    const dayOf = (s) => D.find((d) => P[d.day].includes(s)), without = (q, s) => q.filter((x) => x !== s);
    for (let pass = 0; pass < 12; pass++) {
      let moved = false;
      free.forEach((s) => {
        const a = dayOf(s); if (!a) return; const qa = without(P[a.day], s), ca = cost(a, sim(a, qa, I)); let b = null;
        D.forEach((d) => { const x = best(d, d === a ? qa : P[d.day], s), g = d === a ? x.c - C[a.day] : ca - C[a.day] + x.c - C[d.day]; if (g < -0.5 && (!b || g < b.g)) b = { g, d, x }; });
        if (b) { P[a.day] = qa; C[a.day] = ca; P[b.d.day] = b.x.q; C[b.d.day] = b.x.c; moved = true; }
      });
      for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
        const s = free[i], u = free[j], a = dayOf(s), b = dayOf(u); if (!a || !b || a === b) continue;
        const x = best(a, without(P[a.day], s), u), y = best(b, without(P[b.day], u), s); if (x.c + y.c < C[a.day] + C[b.day] - 0.5) { P[a.day] = x.q; C[a.day] = x.c; P[b.day] = y.q; C[b.day] = y.c; moved = true; }
      }
      if (!moved) break;
    }
    return D.map((d) => ({ d, seq: P[d.day], r: sim(d, P[d.day], I) }));
  }
  const over = (x) => x.r.over > 15 || x.r.overSteps > 0, most = (n) => (n >= 60 ? Math.floor(n / 60) + ' 小時' + (n % 60 ? ' ' + (n % 60) + ' 分' : '') : n + ' 分');
  /** 整天都是約好時間的站：拿掉別的景點也沒用，不要因此去刪別天 */
  const can = (x) => over(x) && x.seq.some((s) => !s.pin);
  function run(I) {
    let free = I.stops.slice(), S = solve(I, free); const drop = [];
    /* 排不下：從塞不下的那幾天找最繞路的（拿掉可以少搭最多車）；那幾天都是指標景點，就從別天找，把位子讓出來 */
    for (let k = 0; k < I.stops.length && S.some(can); k++) {
      const pick = (L) => { let b = null; L.forEach((x) => x.seq.forEach((s) => { if (s.pin || s.icon) return; const save = x.r.travel - sim(x.d, x.seq.filter((y) => y !== s), I).travel, v = save + s.stay * 0.01; if (!b || v > b.v) b = { v, save, s, day: x.d.day }; })); return b; };
      const b = pick(S.filter(can)) || pick(S.filter((x) => !over(x))); if (!b) break;
      drop.push({ id: b.s.id, name: b.s.name, day: b.day, save: Math.max(0, Math.round(b.save)), s: b.s }); free = free.filter((s) => s !== b.s); S = solve(I, free);
    }
    /* 拿掉之後如果又有位子，把最不繞路的放回來 */
    if (!S.some(can)) for (let i = drop.length - 1; i >= 0; i--) { const t = solve(I, free.concat([drop[i].s])); if (!t.some(can)) { free.push(drop[i].s); S = t; drop.splice(i, 1); } }
    const days = S.map((x) => Object.assign({ day: x.d.day, seq: x.seq.map((s) => s.id), closed: x.seq.filter((s) => s.periods && x.r.items.some((q) => q.id === s.id && s.arrive == null && waitOpen(s, x.d.weekday, q.at) < 0)).map((s) => s.id) }, x.r));
    const stuck = S.filter(over).map((x) => ({ day: x.d.day, ids: x.seq.filter((s) => !s.pin).map((s) => s.id), why: x.r.overSteps ? '步數多 ' + Math.round(x.r.overSteps / 100) * 100 : '會晚 ' + most(Math.round(x.r.over)) + '回來' }));
    drop.forEach((d) => delete d.s);
    return { days, drop, stuck, travel: days.reduce((m, d) => m + d.travel, 0) };
  }
  /** 指標景點：自己標必去；景點庫同一區人氣前 15%（至少 6 個、最多 15 個，而且至少 8 種語言的維基百科有寫）；或 Google 評論 5,000 則以上、4.0 分以上 */
  function iconSet(lib, isFest) {
    const L = lib.filter((x) => x.cat !== '其他' && x.cat !== '住宿' && !(isFest && isFest(x.name))).sort((a, b) => (+b.pop || 0) - (+a.pop || 0)), n = Math.min(15, Math.max(6, Math.round(L.length * 0.15)));
    return L.slice(0, n).filter((x) => (+x.pop || 0) >= 8);
  }
  const famous = (g) => !!g && (g.count || 0) >= 5000 && (g.rating || 0) >= 4;
  /** 改出門時間：後面約好的時間跟著推，遇到訂位、固定班次就停下來。rows：[{id, name, fixed, arrive, anchor}] */
  function shift(rows, delta) {
    const out = []; for (const r of rows) { if (r.anchor) return { list: out, anchor: r }; if (r.fixed) out.push({ id: r.id, arrive: r.arrive + delta }); } return { list: out, anchor: null };
  }
  /** 兩站之間空很久（後面那站約好時間）：吃完飯先逛街再喝咖啡，看完景點先喝咖啡再逛街。回傳 [{after, kind:'eat'|'shop', at}] 的空位 */
  function slots(rows) {
    const out = [], food = (r) => r.kind === 'food';
    rows.forEach((r, i) => {
      const nx = rows[i + 1]; if (!nx || !nx.fixed || r.lat == null || r.kind === 'move' || r.kind === 'hotel') return;
      let room = nx.arrive - (nx.leg || 0) - r.leave; if (room < 70 || r.leave < 600) return;
      out.push({ after: r.id, lat: r.lat, lng: r.lng, at: r.leave, room, order: food(r) ? ['shop', 'eat', 'shop'] : ['eat', 'shop', 'shop'] });
    });
    return out;
  }
  const api = { slots, run, sim, iconSet, famous, shift, waitOpen, dist, MEAL };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_COMPLETE = api;
})(this);
