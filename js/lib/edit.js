/* 改一天的行程：換順序、插入、刪除之後，時間怎麼重算、差多少（使用者 12/25）。只算，不連線、不碰畫面。 */
(function (root) {
  'use strict';
  const M = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; }, T = (n) => String(Math.floor(n / 60) % 24).padStart(2, '0') + ':' + String(Math.round(n) % 60).padStart(2, '0');
  /** 從哪一站開始不一樣（順序、停留、多了或少了） */
  const firstDiff = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i].id === b[i].id && +a[i].data.stay === +b[i].data.stay) i++; return i; };
  /**
   * was、now：[{id, data}]（照順序）。book(id)＝有訂位或票券，不能動。eta(list)＝算出每站最快幾點到（分鐘）。
   * 前面沒變的站維持原樣；從第一個改變的地方開始，原本寫死的時間拿掉、重新往後推，
   * 有訂位的時間不動；前一站換掉了，原本查好的班次就不適用，也拿掉；吃飯時間如果還來得及就留著。
   * 回傳 {list, dropped:[換掉前一站、原本班次不能用的]}
   */
  function relay(was, now, book, eta) {
    const prev = {}, before = {}; was.forEach((s, i) => { prev[s.id] = i ? was[i - 1].id : ''; before[s.id] = s.data; }); const from = firstDiff(was, now), dropped = [], meals = {};
    const list = now.map((s, i) => {
      const x = Object.assign({}, s.data), p = i ? now[i - 1].id : ''; if (i < from && !(s.id in prev && prev[s.id] !== p)) return { id: s.id, data: x };
      if (x.move && x.move.min && !s.keep && prev[s.id] !== undefined && prev[s.id] !== p) { if (x.move.note || !/走路/.test(x.move.mode || '')) dropped.push({ id: s.id, name: x.name, note: [x.move.mode, x.move.note].filter(Boolean).join('，') }); delete x.move; }
      const timed = x.move && /\d{1,2}:\d{2}/.test(x.move.note || '');
      if (x.arrive && !book(s.id, x) && !timed) { if (/餐廳|居酒屋/.test(x.cat || '') || x.meal) meals[s.id] = x.arrive; x.arrive = ''; if (x.autoAt) x.autoAt = ''; }
      return { id: s.id, data: x };
    });
    for (let i = 0; i < list.length; i++) { const s = list[i], t = meals[s.id]; if (!t) continue; const e = eta(list)[i]; if (e != null && e <= M(t) && M(t) - e <= 150) { s.data.arrive = t; s.data.autoAt = t; } }
    return { list, dropped };
  }
  /** 交通費估算（一個人、大眾運輸、當地貨幣）。只有日本、韓國、台灣有算法，其他回 null，不猜 */
  const RATE = { 日本: ['円', (k) => Math.round(Math.max(190, 150 + 17 * k) / 10) * 10], 韓國: ['韓元', (k) => 1550 + Math.max(0, Math.ceil((k - 10) / 5)) * 100], 台灣: ['元', (k) => Math.round(Math.max(20, 12 + 1.5 * k) / 5) * 5] };
  function fare(country, legs) {
    const c = Object.keys(RATE).find((k) => String(country || '').includes(k)); if (!c) return null; let sum = 0;
    legs.forEach((l) => { if (!l || l.car || /走路|飛機|航空/.test(l.mode || '') || l.walk || !(l.km > 1.2)) return; sum += /計程車|包車|開車/.test(l.mode || '') && c === '日本' ? Math.round((500 + 420 * Math.max(0, l.km - 1)) / 100) * 100 : RATE[c][1](l.km); });
    return { cur: RATE[c][0], sum, car: legs.some((l) => l && l.car) };
  }
  const hm = (n) => { n = Math.round(n); return n >= 60 ? Math.floor(n / 60) + ' 小時' + (n % 60 ? ' ' + (n % 60) + ' 分' : '') : n + ' 分'; }, sign = (n, f) => (n > 0 ? '+' : n < 0 ? '−' : '') + f(Math.abs(n));
  /** a、b：{go, start, end, steps, see, fare, cost, stops} → [{k, name, was, now, diff, good}]；good：1 變好、-1 變差、0 不分 */
  function compare(a, b) {
    const R = [], add = (k, name, was, now, d, f, less) => R.push({ k, name, was, now, diff: d ? sign(d, f) : '不變', good: !d || less == null ? 0 : (d < 0) === less ? 1 : -1 });
    add('go', '交通時間', hm(a.go), hm(b.go), Math.round(b.go) - Math.round(a.go), hm, true);
    if (a.fare && b.fare) add('fare', a.fare.car || b.fare.car ? '車資（不含租車、油錢）' : '交通費（估）', a.fare.sum.toLocaleString('en-US') + ' ' + a.fare.cur, b.fare.sum.toLocaleString('en-US') + ' ' + b.fare.cur, b.fare.sum - a.fare.sum, (n) => n.toLocaleString('en-US') + ' ' + b.fare.cur, true);
    if (a.cost && b.cost && (a.cost.sum || b.cost.sum)) add('cost', '門票、餐費（有填的）', a.cost.sum.toLocaleString('en-US') + ' ' + b.cost.cur, b.cost.sum.toLocaleString('en-US') + ' ' + b.cost.cur, b.cost.sum - a.cost.sum, (n) => n.toLocaleString('en-US') + ' ' + b.cost.cur, true);
    add('all', '全天時間', hm(a.end - a.start), hm(b.end - b.start), Math.round(b.end - b.start) - Math.round(a.end - a.start), hm, null);
    add('end', '結束時間', T(a.end), T(b.end), Math.round(b.end) - Math.round(a.end), (n) => hm(n), null); const e = R[R.length - 1]; if (b.end !== a.end && e.diff !== '不變') e.diff = (b.end > a.end ? '晚 ' : '早 ') + hm(Math.abs(b.end - a.end));
    add('see', '玩的時間', hm(a.see), hm(b.see), Math.round(b.see) - Math.round(a.see), hm, false);
    add('steps', '走路', a.steps.toLocaleString('en-US') + ' 步', b.steps.toLocaleString('en-US') + ' 步', b.steps - a.steps, (n) => n.toLocaleString('en-US') + ' 步', null);
    return R;
  }
  /** 分開走時，畫面上只看得到自己那條路線：把新的順序放回整天的順序裡。all：整天原本的 id；was、now：看得到的 id */
  function weave(all, was, now) {
    const seen = new Set(was), out = [], q = now.slice(), last = all.reduce((m, id, i) => (seen.has(id) ? i : m), -1);
    all.forEach((id, i) => { if (!seen.has(id)) return out.push(id); if (q.length) out.push(q.shift()); if (i === last) while (q.length) out.push(q.shift()); }); return out.concat(q);
  }
  /** 午餐晚於 14:30、晚餐晚於 21:00：改完才變這樣的要提醒。was、now：[{id, name, at}] */
  function lateMeals(was, now) {
    const w = {}; was.forEach((s) => (w[s.id] = s)); const kind = (s) => (/早餐/.test(s.name) ? '早餐' : /午餐/.test(s.name) || (s.at >= 630 && s.at <= 870) ? '午餐' : /晚餐/.test(s.name) || s.at >= 1020 ? '晚餐' : ''), max = { 早餐: 630, 午餐: 870, 晚餐: 1260 };
    return now.filter((s) => s.food).map((s) => { const o = w[s.id], k = kind(o || s); return k && s.at > max[k] && !(o && o.at > max[k]) ? k + '變成 ' + T(s.at) + '，太晚了' : ''; }).filter(Boolean);
  }
  const api = { lateMeals, relay, fare, compare, weave, firstDiff };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_EDIT = api;
})(this);
