/* 一天的時間表（今天頁、排行程、檢查小幫手共用）。不碰畫面。
 * 分開走：stop.data.track 空白＝大家一起；填路線編號＝只有那條路線去。
 *         所以分開後第一個「大家一起」的站就是會合點，不用另外設定。
 * 指定時間：stop.data.arrive '18:30' 是約好的時間；沒填就依前一站自動算。 */
(function (root) {
  'use strict';
  const START = 9 * 60 + 30, BASE_STEPS = 1500;
  const M = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const T = (n) => String(Math.floor(n / 60) % 24).padStart(2, '0') + ':' + String(Math.round(n) % 60).padStart(2, '0');
  const located = (x) => !!x && x.lat != null && x.lat !== '' && isFinite(x.lat);

  /** base＝早上出發的住宿，endBase＝晚上回去的住宿（換飯店那天不同，null＝沒有）。
   *  startAt＝自己訂的出門時間（分鐘）；第一站有約好時間的話以那個為準。
   *  stop.data.move {mode, min, note, steps}＝自己填的移動（例如查好的特急、船班），優先於估算。
   *  fn: {leg(a,b,rt,stop), steps(data)}，可以再給 begin()、move(stop)、done(stop)（js/lib/ride.js 用）；hold: 會合點要等到幾點 */
  function route(list, base, fn, hold, endBase, startAt) {
    if (endBase === undefined) endBase = base;
    if (fn.begin) fn.begin(); const rows = []; let prev = located(base) ? base : null, t = startAt == null ? START : startAt, steps = BASE_STEPS, out = null;
    list.forEach((s, i) => {
      const x = s.data, known = located(x), m = fn.move ? fn.move(s) : x.move, mv = m && m.min ? { mode: m.mode || '移動', min: +m.min, steps: m.steps == null ? 900 : +m.steps, note: m.note || '', real: true, set: true } : null,
        l = mv || (prev && known ? fn.leg(prev, x, x.rt, s) : null), fixed = M(x.arrive);
      if (i === 0 && fixed != null) t = fixed - (l ? l.min : 0);
      if (i === 0) out = t;
      const eta = t + (l ? l.min : 0), at = fixed != null ? fixed : Math.max(eta, (hold && hold[s.id]) || 0);
      rows.push({ s, leg: l, unknown: !l && (!known || (!prev && i > 0)), eta, arrive: at, leave: at + (Number(x.stay) || 0), fixed: fixed != null, late: fixed != null && i > 0 && eta > fixed });
      t = at + (Number(x.stay) || 0); steps += (l ? l.steps : 0) + fn.steps(x);
      if (known) prev = x; if (fn.done) fn.done(s);
    });
    let back = null;
    if (rows.length && located(endBase) && prev && prev !== endBase && fn.back !== false) { back = fn.leg(prev, endBase, list[list.length - 1].data.rtBack); steps += back.steps; t += back.min; }
    return { rows, back, start: out, end: t, steps, real: rows.length > 0 && rows.every((r) => r.leg && r.leg.real) };
  }

  /** 回傳每條路線的時間表。tracks 空白就只有一條「大家一起」 */
  function day(stops, tracks, base, fn, endBase, startAt) {
    const list = stops.slice().sort((a, b) => a.data.order - b.data.order), ids = tracks.map((t) => t.id);
    const mine = (id) => list.filter((s) => !s.data.track || ids.indexOf(s.data.track) < 0 || s.data.track === id);
    const defs = tracks.length ? tracks.map((t) => ({ id: t.id, name: t.data.name, members: t.data.members || [], list: mine(t.id) })) : [{ id: '', name: '大家一起', members: [], list }];
    let hold = {}, out = [];
    for (let k = 0; k < (tracks.length ? 6 : 1); k++) {
      out = defs.map((d) => Object.assign({ id: d.id, name: d.name, members: d.members }, route(d.list, base, fn, hold, endBase, startAt)));
      const h = {}; out.forEach((r) => r.rows.forEach((x) => { if (!x.s.data.track) h[x.s.id] = Math.max(h[x.s.id] || 0, x.arrive); }));
      if (JSON.stringify(h) === JSON.stringify(hold)) break; hold = h;
    }
    const meets = [];
    if (tracks.length > 1) { let apart = false; list.forEach((s) => { if (s.data.track && ids.indexOf(s.data.track) >= 0) apart = true; else if (apart) { meets.push(s.id); apart = false; } }); }
    return { routes: out, meets };
  }

  /** 轉成檢查小幫手看得懂的格式。opt: {date, limits:{路線:步數}, booked(id), open(stop)} */
  function forChecks(d, opt) {
    return { date: opt.date, breakfast: !!opt.breakfast, mealOff: opt.mealOff || [],
      meets: d.meets.map((id) => { const r = d.routes.map((x) => x.rows.find((y) => y.s.id === id)).find(Boolean); return { name: r.s.data.name, at: T(r.arrive), routes: d.routes.map((x) => x.name) }; }),
      routes: d.routes.map((r) => ({ name: r.name, baseSteps: r.steps, limit: opt.limits[r.id],
        stops: r.rows.map((x) => { const o = opt.open(x.s, x.arrive), s = x.s.data; return { id: x.s.id, name: s.name, arrive: T(x.arrive), stay: Number(s.stay) || 0, lat: located(s) ? s.lat : null, geoLevel: s.geoLevel || '', open: o || null, needOpen: o !== false, hub: !!(opt.hub && opt.hub(x.s)),
          needBook: !!s.needBook, booked: opt.booked(x.s.id), must: !!s.must, meal: /餐廳|咖啡|居酒屋|酒吧/.test(s.cat || '') || /[早午晚]餐|宵夜/.test(s.name) || Number(s.stay) >= 240, meet: d.meets.indexOf(x.s.id) >= 0 ? s.name : '' }; }),
        legs: r.rows.map((x) => (x.leg ? { min: x.leg.min, steps: 0, last: null } : null)) })) };
  }
  const api = { day, forChecks, M, T, located };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_DAY = api;
})(this);
