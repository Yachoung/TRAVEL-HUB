/* 行前頁的規則（不碰畫面、不讀資料庫）。
 * 自動待辦不先存：每次從行程算出來，打勾才存一筆 todo（用 key 對回來）。
 * 所以行程卡刪掉，沒完成的自動消失；換日期，期限跟著改（規則書 6-2）。 */
(function (root) {
  'use strict';
  const FAR = 60, CHECK_DAYS = 3, MAP_DAYS = 7;
  const diff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const add = (d, n) => (d ? new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10) : '');
  const md = (d) => (d ? +d.slice(5, 7) + '/' + +d.slice(8, 10) : '');
  const hm = (n) => (n >= 60 ? Math.floor(n / 60) + ' 小時' + (n % 60 ? ' ' + (n % 60) + ' 分' : '') : n + ' 分');

  /** 免費取消期限：還沒過、還沒決定保留的，最近的排前面 */
  function cancels(bookings, today) {
    return bookings.filter((b) => b.data.cancelBy && !b.data.cancelKeep && diff(today, b.data.cancelBy) >= 0)
      .map((b) => ({ id: b.id, name: b.data.name, by: b.data.cancelBy, left: diff(today, b.data.cancelBy) })).sort((a, b) => a.left - b.left);
  }
  const leftTxt = (n) => (n < 0 ? '已經過了' : n === 0 ? '今天是最後一天' : n === 1 ? '明天是最後一天' : '還有 ' + n + ' 天');

  /** 預約買票：需要訂的行程卡＋已經有的票券。dateOf(day)→日期 */
  function books(stops, bookings, dateOf) {
    const out = [], used = {};
    stops.filter((s) => s.data.needBook).forEach((s) => {
      const bs = bookings.filter((b) => b.data.ref === s.id); bs.forEach((b) => (used[b.id] = 1));
      if (bs.length) bs.forEach((b) => out.push({ done: true, booking: b.id, name: b.data.name, date: dateOf(s.data.day) || b.data.useDate || '', gone: false }));
      else out.push({ done: false, stop: s.id, name: s.data.name, date: dateOf(s.data.day) || '', wait: !s.data.day });
    });
    bookings.forEach((b) => { if (used[b.id]) return; const s = b.data.ref && stops.find((x) => x.id === b.data.ref);
      out.push({ done: true, booking: b.id, name: b.data.name, date: (s && dateOf(s.data.day)) || b.data.useDate || '', gone: !!b.data.ref && !s }); });
    return out.sort((a, b) => (a.done - b.done) || (a.date || '9').localeCompare(b.date || '9'));
  }

  const home = (d) => /台灣|臺灣/.test(d.country || '');
  /** 出國一定要訂的兩樣：還沒記進來就提醒。出發後不提醒；說過不用訂的（trip.noBook）不提醒 */
  function basics(d, bookings, today) {
    if (!d.start || d.start <= today || d.end === d.start) return [];
    const p = d.plan || {}, set = [p.base].concat(p.bases || []).some((b) => b && b.lat != null && !b.guess);   // 已經選了飯店就算有
    const has = (t) => (t === '住宿' && set) || bookings.some((b) => b.data.type === t) || (d.noBook || []).includes(t);
    return [home(d) ? null : { type: '機票', name: '來回機票' }, { type: '住宿', name: '住宿' }].filter((x) => x && !has(x.type)).map((x) => ({ done: false, basic: true, type: x.type, name: x.name, date: d.start }));
  }

  /** 自動待辦。days: [{day, date, rows:[{s, leg}], backs:[{s, min}]（每條路線的回程）, start（早上的住宿）, night（晚上的住宿，最後一天 null）}] */
  function autos(days, stops, start, split) {
    const out = [], due = add(start, -CHECK_DAYS);
    days.forEach((d) => {
      const last = d.rows[d.rows.length - 1];
      (d.backs || []).filter((b) => b.min >= FAR && !b.walk).forEach((b) => out.push({ key: 'last:' + b.s.id, from: b.s.id, title: '查末班車：' + b.s.data.name, sub: md(d.date) + ' 回程約 ' + hm(b.min) + (b.real ? '' : '（估）'), due, go: 'plan/' + d.day }));
      const out2 = days.length > 1 && d.start && (!d.night || d.night.name !== d.start.name);
      if (last && out2) out.push({ key: 'lug:' + d.day, title: (md(d.date) ? md(d.date) + ' ' : '') + '退房後行李放哪裡', sub: '這天還有 ' + d.rows.length + ' 個地方要去', due, go: 'today/' + d.day });
      if (d.night === undefined) out.push({ key: 'night:' + d.day, title: '第 ' + d.day + ' 晚還沒有住宿', sub: [md(d.date), split ? '這趟分段住宿，App 還不能補' : ''].filter(Boolean).join('，'), due: '', go: split ? '' : 'plan/wizard/3' });
      else if (d.night && d.night.guess && !out.some((x) => x.key === 'guess')) out.push({ key: 'guess', title: '住宿還是暫定的', sub: d.night.name, due: '', go: 'plan/wizard/3' });
    });
    stops.filter((s) => s.data.day && (s.data.lat == null || s.data.lat === '')).forEach((s) => out.push({ key: 'geo:' + s.id, from: s.id, title: '確認位置：' + s.data.name, sub: '還沒定位，算不出交通時間', due, go: 'plan/' + s.data.day }));
    return out;
  }

  /** 自動待辦＋自己加的，合成一張清單。同一個 key 兩支手機各存一筆時，有一筆完成就算完成 */
  function merge(auto, docs, group, stopIds) {
    const mine = docs.filter((t) => (t.data.group || 'todo') === group), out = [];
    auto.forEach((a) => { const t = mine.filter((x) => x.data.key === a.key); out.push(Object.assign({}, a, { ids: t.map((x) => x.id), done: t.some((x) => x.data.done) })); });
    mine.forEach((t) => {
      const x = t.data; if (x.key) { if (x.done && x.from && !stopIds[x.from] && !out.some((o) => o.key === x.key)) out.push({ key: x.key, ids: [t.id], title: x.title, sub: '行程已移除', done: true, gone: true }); return; }
      out.push({ ids: [t.id], own: true, title: x.title, due: x.due || '', done: !!x.done });
    });
    return out.sort((a, b) => (a.done - b.done) || (a.due || '9').localeCompare(b.due || '9'));
  }

  /** 出發前 3 天快篩（S9）：必去、搭遠車、有人回報過。在 3 天內看過才算數 */
  function finals(days, reports, start, today) {
    const from = add(start, -CHECK_DAYS), open = !!start && today >= from, seen = {}, items = [];
    days.forEach((d) => (d.rows || []).forEach((r) => {
      const s = r.s, x = s.data; if (seen[s.id]) return;
      const why = []; if (x.must) why.push('必去'); if (r.leg && !r.leg.walk && r.leg.min >= FAR && !/交通|住宿/.test(x.cat || '')) why.push('搭車比較遠');   // 機場、車站、飯店不會臨時休息
      if (reports.some((p) => !p.data.handled && (p.data.target === s.id || (x.pid && p.data.place === x.pid)))) why.push('有人回報過');
      if (!why.length) return; seen[s.id] = 1;
      const k = x.look, ok = k && k.date === d.date && k.at >= from;
      items.push({ s, day: d.day, date: d.date, why, state: ok ? (k.ok ? 'ok' : 'bad') : '', old: k && !ok ? k.at : '' });
    }));
    return { open, from, items, done: items.filter((i) => i.state).length, bad: items.filter((i) => i.state === 'bad') };
  }

  /** 「先做這件」：只挑一件最急的 */
  function next(c) {
    const cx = c.cancels[0], due = c.todos.find((t) => !t.done && t.due && diff(c.today, t.due) <= 0), left = c.left;
    if (cx && cx.left <= 3) return { t: 'cancel', x: cx };
    if (c.finals.bad.length) return { t: 'bad', x: c.finals.bad[0] };
    if (left != null && left <= 1 && !c.packed) return { t: 'pack' };
    const mp = left != null && left >= 0 && left <= MAP_DAYS && c.maps ? c.maps.miss.length : 0; if (mp && left <= 1) return { t: 'map', n: mp };   // 詳細地圖：出發前 7 天才提醒，排行程時不吵（使用者 2026-12-27 16:29）
    if (c.finals.open && c.finals.done < c.finals.items.length) return { t: 'look', n: c.finals.items.length - c.finals.done };
    const bk = c.books.find((b) => !b.done); if (bk) return { t: 'book', x: bk, n: c.books.filter((b) => !b.done).length };
    if (due) return { t: 'todo', x: due };
    if (cx && cx.left <= 14) return { t: 'cancel', x: cx };
    if (left != null && left <= CHECK_DAYS && !c.packed) return { t: 'pack' };
    if (mp) return { t: 'map', n: mp };
    const td = c.todos.find((t) => !t.done); if (td) return { t: 'todo', x: td };
    const li = c.list.find((t) => !t.done); if (li) return { t: 'list', x: li, n: c.list.filter((t) => !t.done).length };
    return { t: 'ok' };
  }
  const wear = (lo, hi, wet) => (hi <= 5 ? '羽絨外套、毛帽、手套' : hi <= 12 ? '厚外套、毛衣' : hi <= 18 ? '薄外套，裡面多一層' : hi <= 24 ? '長袖或薄外套' : '短袖') + (hi - lo >= 10 ? '，早晚溫差大' : '') + (wet ? '，帶傘' : '');
  const api = { cancels, leftTxt, books, basics, home, autos, merge, finals, next, wear, diff, add, md, FAR, CHECK_DAYS, MAP_DAYS };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_PREP = api;
})(this);
