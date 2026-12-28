/* 收藏 → 排進已經排好的行程（使用者 12/28）。算法在 js/lib/fit.js；時間重算沿用 js/lib/edit.js。
 * 網址 #/plan/<旅程編號>/fit[/<收藏編號>]。按「加進行程」之前什麼都不會改；加完可以復原。 */
(function () {
  'use strict';
  const { esc, icon } = TH, D = window.TH_DAY, E = window.TH_EDIT, X = window.TH_TAX, F = window.TH_FIT, DD = TH.dd, A = (TH.fit = {}), HRS = {};
  const hm = DD.stayTxt, num = (x) => D.located(x), km = (a, b) => TH.plan.km(a, b);
  /** 住宿、車站、機場不用排成景點 */
  const skipWhy = (d) => (/住宿|飯店|旅館/.test(d.type || '') || /ホテル|hotel|飯店/i.test(d.name) ? '是住宿，換飯店請到「住宿」改' : /(車站|[^神]站|駅)$/.test(d.name) || TH.look.kind({ name: d.name, cat: d.type }) === 'move' ? '是車站，路過就會到，不用另外排' : '');
  /** 還沒結束、而且就在收藏附近的旅程 */
  A.trips = async function (places) {
    const today = DD.today(), P = places.map((p) => p.data).filter(num), T = (await TH.docs.list('trip')).filter((t) => t.data.stage !== 'done' && (!t.data.end || t.data.end >= today)), out = [];
    for (const t of T) { const S = (await TH.docs.list('stop', { trip: t.id })).filter((s) => s.data.day && num(s.data)); const n = P.filter((p) => S.some((s) => km(p, s.data) <= 60)).length; if (n) out.push({ t, n }); }
    return out.sort((a, b) => b.n - a.n);
  };
  A.can = (d) => num(d) && !skipWhy(d);
  A.start = async function (id) {
    const all = (await TH.docs.list('place')).filter((p) => !id || p.id === id); if (id && all[0] && !num(all[0].data)) return TH.toast('這個還沒定位，先按「幫它定位」', 3500);
    const L = await A.trips(all), go = (t) => TH.go('#/plan/' + t.id + '/fit' + (id ? '/' + id : '')); if (!L.length) return TH.toast('附近沒有還沒出發、已經排好景點的旅程', 4000); if (L.length === 1) return go(L[0].t);
    const c = TH.sheet.open('<div class="v2"><h1 class="serif">加到哪一趟？</h1><div class="vcard rows">' + L.map((q, i) => '<button class="tk" data-i="' + i + '"><span class="grow"><b>' + esc(q.t.data.name) + '</b><small>' + (id ? '' : '附近有 ' + q.n + ' 個收藏，') + esc(q.t.data.start || '還沒定日期') + '</small></span>' + icon('chevron-right', 20) + '</button>').join('') + '</div></div>');
    c.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { TH.sheet.close(); go(L[+b.dataset.i].t); }));
  };
  /** 收藏卡片上顯示「已經在哪一趟哪一天」 */
  A.where = async function () {
    const today = DD.today(), out = []; for (const t of (await TH.docs.list('trip')).filter((q) => q.data.stage !== 'done' && (!q.data.end || q.data.end >= today))) (await TH.docs.list('stop', { trip: t.id })).forEach((s) => out.push({ d: s.data, pid: s.data.pid, t: (s.data.day ? 'Day ' + s.data.day : '待排') + '，' + t.data.name }));
    return (p) => { const q = out.find((s) => (s.pid && s.pid === p.id) || F.same(p.data, s.d)); return q ? q.t : ''; };
  };

  function input(o, one) {
    const swap = TH.edit.swap, book = (id, x) => DD.booked(o, id) || !!x.needBook || !!x.locked, F2 = window.TH_FILL, days = [], was = {}, S0 = {}, lim = {}, memo = {};
    const wrap = (s) => { const x = s.data, k = TH.look.kind(x), hold = book(s.id, x) || x.must || k === 'move' || k === 'hotel' || !num(x); return { id: s.id, data: x, food: k === 'food', free: !hold, trim: !hold && !x.stayLocked && k !== 'food' && +x.stay >= 60 ? Math.max(45, Math.round(+x.stay * 0.6 / 15) * 15) : 0, meal: '' }; };
    for (let day = 1; day <= o.n; day++) {
      const rt = DD.day(o, day).routes[0], split = o.tracks.some((t) => t.data.day === day), L = rt.rows.map((r) => Object.assign(wrap(r.s), { meal: TH.auto.mealOf(r.s.data, r.arrive) })), at = {}; rt.rows.forEach((r) => (at[r.s.id] = r));
      L.forEach((s, i) => { const k = TH.look.kind(s.data); if (s.meal === '早餐' || (k === 'hotel' && i < L.length / 2) || (k === 'move' && day === 1 && L.slice(i).length > 1)) s.head = true; if (k === 'move' && day === o.n) s.tail = true; });
      if (day === 1 && o.n > 1) L.forEach((s) => { if (TH.look.kind(s.data) === 'hotel') s.head = true; });
      const T0 = ((o.d.plan && o.d.plan.times) || {})[day]; was[day] = L; S0[day] = rt.rows.length ? D.T(rt.start) : ''; lim[day] = Math.max(T0 && T0.end ? D.M(T0.end) : 1260, rt.end || 0);
      days.push({ day, list: L, skip: split || !L.some((s) => num(s.data)), split, edge: day === 1 || day === o.n });
    }
    /* 自己查好的船班、特急（move）不可以換成直線距離估算：中間可能隔著海。插在這段路上時，看新的站靠近哪一頭，那段車船整段保留在另一頭 */
    const crossing = (x) => !!(x && x.move && +x.move.min && !/^走路/.test(x.move.mode || '')), timed = (m) => /\d{1,2}:\d{2}/.test((m && m.note) || ''), legMin = (a, b) => (num(a) && num(b) && km(a, b) > 0.05 ? TH.plan.leg(a, b).min : 0), set = (s, d) => Object.assign({}, s, { keep: true, data: Object.assign({}, s.data, d) });
    const join = (L, i, x) => {
      const a = i ? L[i - 1].data : null, n = L[i]; if (!n || !crossing(n.data)) return L.slice(0, i).concat([x], L.slice(i)); const d = n.data;
      if (a && num(a) && num(d) && km(a, x.data) <= km(d, x.data)) return L.slice(0, i).concat([x, set(n, {})], L.slice(i + 1));   // 靠近上一站：先去新的，再搭原本那班
      const w = legMin(d, x.data), y = set(x, { move: Object.assign({}, d.move, { min: +d.move.min + w }) }); if (timed(d.move) && d.arrive) y.data.arrive = D.T(D.M(d.arrive) + w);
      return L.slice(0, i).concat([y, set(n, { move: null, arrive: book(n.id, d) ? d.arrive : '' })], L.slice(i + 1));
    };
    const cut = (L, s) => {
      const i = L.indexOf(s), n = L[i + 1], out = L.filter((q) => q !== s); if (!n || !crossing(s.data)) return n && crossing(n.data) ? out.map((q) => (q === n ? set(n, {}) : q)) : out; const m = s.data.move, pv = i ? L[i - 1].data : null, k = crossing(n.data) ? +n.data.move.min : pv && num(pv) && km(pv, n.data) <= km(pv, s.data) ? 0 : legMin(s.data, n.data);   // 下一站比拿掉的這站還近，就不用再加
      return out.map((q) => (q === n ? set(n, { move: Object.assign({}, m, { min: +m.min + k, note: [m.note, crossing(n.data) ? n.data.move.note : ''].filter(Boolean).join('；') }) }) : q));
    };
    const real = (L) => L.map((s) => ({ id: s.id, data: s.data, keep: s.keep })), ML = (R) => R.map((r) => ({ id: r.s.id, name: r.s.data.name, at: r.arrive, food: TH.look.kind(r.s.data) === 'food' })), sum0 = {}, wd = (day) => { const i = DD.dateIso(o.d, day); return i ? new Date(i + 'T00:00:00Z').getUTCDay() : null; };
    const calc = (day, list) => { const a = real(was[day]), b = real(list), same = list === was[day], eta = (l) => DD.day(swap(o, day, l, S0[day]), day).routes[0].rows.map((r) => r.eta), r = same ? { list: b, dropped: [] } : E.relay(a, b, book, eta), o2 = swap(o, day, r.list, same ? '' : S0[day]); return Object.assign(r, { same, o2, sum: TH.edit.sum(o2, day, '') }); };
    const base = (day) => sum0[day] || (sum0[day] = calc(day, was[day]).sum), limit = o.members.length ? DD.limitOf(o, { members: [] }) : o.stepLimit;
    /** 放進去之後哪裡不對。原本就有的問題不算 */
    const ev = (day, list) => {
      const key = day + '|' + list.map((s) => s.id + ':' + s.data.stay + ':' + ((s.data.move || {}).min || '') + (s.data.arrive || '')).join(); if (memo[key]) return memo[key];
      const c = calc(day, list), a = base(day), R = c.sum.rt.rows, bad = [], at = {}, old = {}; a.rt.rows.forEach((r) => (old[r.s.id] = r)); R.forEach((r) => (at[r.s.id] = r.arrive));
      if (!c.same) {
        R.forEach((r) => { if (r.late && !(old[r.s.id] && old[r.s.id].late)) bad.push({ k: 'late', t: '會趕不上 ' + D.T(r.arrive) + ' 的' + r.s.data.name }); });
        if (c.sum.end > lim[day]) bad.push({ k: 'end', t: '會拖到 ' + D.T(Math.round(c.sum.end / 5) * 5) + ' 才結束' });
        if (c.sum.steps > limit && c.sum.steps > a.steps) bad.push({ k: 'steps', soft: c.sum.steps <= limit * 1.1, t: '步數會超過 ' + limit.toLocaleString() });
        E.lateMeals(ML(a.rt.rows), ML(R)).forEach((t) => bad.push({ k: 'meal', t }));
        list.filter((s) => s.item).forEach((s) => {
          const t = at[s.id], end = t + +s.data.stay, open = HRS[s.data.gid] ? F2.openAt(HRS[s.data.gid], wd(day), t, Math.min(+s.data.stay, 45)) : null;
          if (open === false) bad.push({ k: 'open', t: D.T(t) + ' 到，沒有開' }); else if (open === null && s.sight && s.slot !== '晚上' && end > 1050) bad.push({ k: 'dark', t: D.T(t) + ' 才到，可能已經關了' }); else if (open === null && !s.food && t < 510) bad.push({ k: 'early', t: D.T(t) + ' 就到，可能還沒開' });
          if (s.eat) { const m = t >= 650 && t <= 840 ? '午餐' : t >= 1020 && t <= 1200 ? '晚餐' : ''; if (!m) bad.push({ k: 'hour', t: D.T(t) + ' 到，不是吃飯時間' }); else { const q = R.find((r) => r.s.id !== s.id && TH.auto.mealOf(r.s.data, r.arrive) === m); if (q) bad.push({ k: 'dup', t: '那天的' + m + '已經有' + q.s.data.name }); } }
          else if (s.food && t > 640 && t < 800) bad.push({ k: 'hour', t: D.T(t) + ' 到，是午餐時間' }); else if (s.food && (t < 570 || t > 1080)) bad.push({ k: 'hour', t: D.T(t) + ' 到，不適合喝咖啡' });
        });
      }
      const fuss = c.same ? 0 : was[day].filter((s) => s.meal && at[s.id] != null).reduce((m, s) => m + Math.max(0, at[s.id] - old[s.id].arrive - 30) * 0.5, 0);
      return (memo[key] = { fuss, go: c.sum.go, end: c.sum.end, steps: c.sum.steps, bad, at });
    };
    const inTrip = o.stops.filter((s) => s.data.day && s.data.day <= o.n), wait = o.stops.filter((s) => !s.data.day || s.data.day > o.n), items = [], skip = [], pts = inTrip.map((s) => s.data).filter(num), far = [];
    const item = (id, data, from, stop) => { const c = X.catOf(data.cat, data.name), k = TH.look.kind(data); return { id, data, from, stop, item: true, food: k === 'food', eat: k === 'food' && c !== '咖啡甜點', sight: k === 'sight', slot: X.slot(c), meal: '', free: false, trim: 0 }; };
    o.places.filter((p) => !one || p.id === one).forEach((p) => {
      const d = p.data, k = TH.explore.facts(d), w = skipWhy(d); if (!num(d)) { if (one) skip.push({ name: d.name, why: '還沒定位，算不出順不順路' }); return; } if (!pts.some((q) => km(d, q) <= 60)) { if (one) far.push(d); return; }
      const hit = inTrip.find((s) => s.data.pid === p.id || F.same(d, s.data)); if (hit) return skip.push({ name: d.name, why: 'Day ' + hit.data.day + ' 已經有了' }); if (w) return skip.push({ name: d.name, why: w }); const st = /商店街/.test(d.name) && inTrip.find((s) => /商店街/.test(s.data.name) && num(s.data) && km(d, s.data) < 0.6); if (st) return skip.push({ name: d.name, why: '跟 Day ' + st.data.day + ' 的「' + st.data.name + '」連在一起' }); if (X.isFest(d.name)) return skip.push({ name: d.name, why: '是活動，要對日期，請自己加' });
      const ws = wait.find((s) => s.data.pid === p.id || F.same(d, s.data)); if (ws) return items.push(item(ws.id, Object.assign({}, ws.data, { gid: ws.data.gid || d.gid || '', pid: ws.data.pid || p.id }), '收藏，也在待排', ws));
      items.push(item('p:' + p.id, { name: d.name, ja: d.ja || '', cat: d.type || d.cat || '景點', stay: k.min || 60, lat: +d.lat, lng: +d.lng, area: d.city || d.area || '', gid: d.gid || '', wd: d.wd || null, pid: p.id, geoLevel: d.geoLevel || '', geoWhy: d.geoWhy || '' }, '收藏'));
    });
    if (!one) wait.forEach((s) => { if (items.some((x) => x.id === s.id) || !num(s.data)) return; if (TH.look.kind(s.data) === 'move' || TH.look.kind(s.data) === 'hotel') return; items.push(item(s.id, s.data, '待排', s)); });
    return { I: { days, items, ev, join, cut }, calc, base, was, S0, skip, far, clear: () => Object.keys(memo).forEach((k) => delete memo[k]) };
  }

  const FIX = { over: () => '照樣加', self: (f) => '自己只停 ' + hm(f.n), trim: (f) => '「' + f.name + '」縮短成 ' + hm(f.n), swap: (f) => '換掉「' + f.name + '」', wait: (f) => '「' + f.name + '」先放回待排' };
  A.page = async function (view, id, one) {
    const o = await DD.load(id); if (!o) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; } if (!o.edit) return TH.go('#/plan/' + id);
    TH.setTitle('排進行程', '#/plan/' + id); view.innerHTML = '<div class="v2"><p class="cap">正在比對每一天…</p></div>'; await new Promise((r) => setTimeout(r, 30));
    const Q = input(o, one); let picks = new Map(), R = F.run(Q.I, picks, true), msg = '', busy = false; const box = document.createElement('div'); box.className = 'v2 plan'; box.id = 'fit'; view.innerHTML = ''; view.appendChild(box); const alive = () => box.isConnected;
    const row = (x, small, side) => '<div class="ckr"><span class="grow"><b>' + esc(x.data.name) + '</b><small>' + small + '</small></span>' + side + '</div>', T5 = (t) => D.T(Math.round(t / 5) * 5), more = (n) => (n ? '多 ' + n + ' 分車程' : '不用多繞');
    const sec = (t, cap, L) => (L.length ? '<section class="vcard pad"><h2>' + t + '</h2>' + (cap ? '<p class="cap">' + cap + '</p>' : '') + L.join('') + '</section>' : '');
    const days = () => Q.I.days.filter((d) => R.S[d.day] !== d.list).map((d) => {
      const c = Q.calc(d.day, R.S[d.day]), g = E.compare(Q.base(d.day), c.sum), v = (k) => g.find((r) => r.k === k); return '<section class="vcard pad au"><h2>Day ' + d.day + ' 會變成<small>' + esc(TH.plan.dateOf(o.d, d.day)) + '</small></h2><ol>' + c.sum.rt.rows.map((r) => { const nw = R.placed.some((p) => p.x.id === r.s.id); return '<li' + (nw ? ' class="nw"' : '') + '><time>' + T5(r.arrive) + '</time><span>' + esc(r.s.data.name) + (nw ? '<em>新加</em>' : '') + '</span></li>'; }).join('') + '</ol><p class="cap">交通 ' + v('go').diff + '，' + v('end').now + ' 結束' + (v('end').diff === '不變' ? '' : '（' + v('end').diff + '）') + '，走路 ' + v('steps').diff + '</p>' +
        (c.dropped.length ? '<div class="note amber sm"><span><b>這幾段的班次要重查</b><br>' + c.dropped.map((q) => esc(q.name) + '：原本 ' + esc(q.note)).join('<br>') + '</span></div>' : '') + '</section>';
    });
    const draw = () => {
      const by = (k) => R.rest.filter((q) => q.b.kind === k), n = R.placed.length, hrs = (x) => (x.data.gid && !HRS[x.data.gid] && !msg ? '，營業時間還沒查到' : '');
      box.innerHTML = '<div><h1 class="serif">' + (one ? '加進「' : '收藏排進「') + esc(o.d.name) + '」</h1><p class="cap" id="ft_m">' + (msg || '原本的行程保留，只插入或小改。按最下面的按鈕才會改') + '</p></div>' +
        (R.lost.length ? '<div class="note amber sm"><span>加了別的之後，' + R.lost.map((x) => esc(x.data.name)).join('、') + ' 放不下了</span></div>' : '') +
        sec('要加的', '順路的先幫你勾好，不要的按「拿掉」。', R.placed.map((p) => row(p.x, 'Day ' + p.day + '，' + T5(p.at) + ' 到，' + more(p.ex) + (p.fix ? '。' + esc(FIX[p.fix.k](p.fix)) : '') + hrs(p.x), '<button data-off="' + esc(p.x.id) + '">拿掉</button>'))) +
        sec('可以加，但要繞一點', '', by('bend').map((q) => row(q.x, 'Day ' + q.b.day + '，' + T5(q.b.r.at[q.x.id]) + ' 到，' + more(q.b.ex) + hrs(q.x), '<button data-on="' + esc(q.x.id) + '">加入</button>'))) +
        sec('順路，但要改一下行程', '選一個改法才會加。訂位、固定班次和必去的不會動。', by('fix').map((q) => '<div class="ftx"><b>' + esc(q.x.data.name) + '</b><small>' + (q.b.first ? 'Day ' + q.b.first.day + ' 最順路（' + more(q.b.first.ex) + '），但改一個地方也排不下。Day ' + q.b.day + ' 可以，' : 'Day ' + q.b.day + ' 最順路，') + more(q.b.ex) + '，但' + (q.b.fixes[0].fix.k === 'swap' ? '那天的餐已經有「' + esc(q.b.fixes[0].fix.name) + '」' : q.b.why.length ? esc(q.b.why[0].t) : '時間不夠') + '</small>' + q.b.fixes.map((f, i) => '<button class="vbtn soft" data-fx="' + esc(q.x.id) + '" data-k="' + i + '">' + esc(FIX[f.fix.k](f.fix)) + '<small>Day ' + f.day + '，' + T5(f.r.at[q.x.id]) + ' 到' + (f.bad.length ? '，走約 ' + (Math.round(f.r.steps / 100) * 100).toLocaleString() + ' 步' : '') + '</small></button>').join('') + (q.b.alt ? '<button class="vbtn ghost" data-on="' + esc(q.x.id) + '">不改，放 Day ' + q.b.alt.day + '（' + more(q.b.alt.ex) + '）</button>' : '') + '</div>')) +
        sec('放不下或不順路', '先留著。之後行程有變，再打開這頁會重新算。', by('far').map((q) => row(q.x, q.b.ex == null ? '沒有可以放的一天' : q.b.ex > F.BEND ? '最近的 Day ' + q.b.day + ' 也要' + more(q.b.ex) : 'Day ' + q.b.day + ' 最近，但' + (q.b.why.length ? esc(q.b.why[0].t) : '時間不夠'), q.x.stop ? '<span class="cap">在待排</span>' : '<button data-wt="' + esc(q.x.id) + '">放待排</button>'))) +
        sec('不用加', '', Q.skip.map((s) => '<div class="ckr"><span class="grow"><b>' + esc(s.name) + '</b><small>' + esc(s.why) + '</small></span></div>')) +
        (Q.far.length ? '<p class="cap">' + esc(Q.far[0].name) + ' 離這趟的景點超過 60 公里，不適合加</p>' : '') + (!Q.I.items.length && !Q.skip.length && !Q.far.length ? '<div class="empty"><p>這趟附近沒有還沒排的收藏</p></div>' : '') + (Q.I.days.some((d) => d.split) ? '<p class="cap">有分開走的那天不會自動放，請到那天自己加。</p>' : '') +
        days().join('') + (n ? '<button class="vbtn main stk" id="ft_ok"' + (msg ? ' disabled' : '') + '>' + (msg ? '還在查營業時間' : '把這 ' + n + ' 個加進行程') + '</button>' : '') + (!one && Q.I.items.length ? '<button class="vbtn ghost" id="ft_re">改成整趟重排</button>' : '') + (one ? '<button class="vbtn ghost" id="ft_all">看全部收藏能放哪天</button>' : '') + '<p class="cap mid">時間是用距離估的，出發前要再查班次。加完可以復原。</p>';
      box.querySelectorAll('button').forEach((b) => (b.onclick = () => act(b)));
    };
    const again = () => { const y = scrollY; R = F.run(Q.I, picks, false); draw(); scrollTo(0, y); };
    async function act(b) {
      const v = b.dataset; if (busy) return; if (v.off) { picks.delete(v.off); return again(); } if (v.on) { picks.set(v.on, null); return again(); } if (v.fx) { const f = R.rest.find((q) => q.x.id === v.fx).b.fixes[+v.k].fix; picks.set(v.fx, { k: f.k, id: f.id }); return again(); }
      if (b.id === 'ft_all') return TH.go('#/plan/' + id + '/fit');
      if (b.id === 'ft_re') {   // 大改：選好的（沒選就全部）先放待排，再交給「補滿整趟」重排，那頁一樣先預覽
        const L = (R.placed.length ? R.placed.map((p) => p.x) : Q.I.items).filter((x) => /^p:/.test(x.id)); if (!confirm('會先把 ' + L.length + ' 個收藏放進待排，再重新排每一天。下一頁可以先看結果，按「照這樣排」才會改。要繼續嗎？')) return;
        busy = true; for (const x of L) await TH.docs.save('stop', Object.assign({}, x.data, { day: 0, order: 99 }), { trip: id }); return TH.go('#/plan/' + id + '/auto');
      }
      if (v.wt) { const x = Q.I.items.find((q) => q.id === v.wt); b.disabled = true; await TH.docs.save('stop', Object.assign({}, x.data, { day: 0, order: 99 }), { trip: id }); TH.toast('放進待排了'); return A.page(view, id, one); }
      if (b.id === 'ft_ok') { busy = true; b.disabled = true; b.textContent = '寫入中…'; try { const d = R.placed[0].day, n = R.placed.length; await apply(); TH.go('#/plan/' + id + '/' + d); scrollTo(0, 0); TH.toast('加好 ' + n + ' 個。不滿意可以按「回到加收藏之前」', 5000); } catch (e) { console.error(e); busy = false; TH.toast('加到一半出錯：' + e.message + '。可以到排行程頁按「回到加收藏之前」', 6000); draw(); } }
    }
    async function apply() {
      await TH.auto.mark(id, o.d.plan || null, o.stops, '回到加收藏之前'); let w = o.stops.filter((s) => !s.data.day).length;
      try {
        for (const d of Q.I.days) {
          const L = R.S[d.day]; if (L === d.list) continue; const c = Q.calc(d.day, L); let k = 0;
          for (const s of c.list) {
            k++; if (/^p:/.test(s.id)) { await TH.docs.save('stop', Object.assign({}, s.data, { day: d.day, order: k }), { trip: id }); continue; }
            const old = o.stops.find((q) => q.id === s.id), p = TH.docs.diff(old.data, Object.assign({}, s.data, { day: d.day, order: k })); if (old.data.move && !s.data.move) p.move = null; if (Object.keys(p).length) await TH.docs.patch(s.id, p);
          }
          for (const s of d.list) if (!L.some((q) => q.id === s.id)) await TH.docs.patch(s.id, { day: 0, order: ++w, arrive: '' });
          if (Q.S0[d.day]) { const t = await TH.docs.get(id), p = JSON.parse(JSON.stringify(t.data.plan || {})); p.times = p.times || {}; if ((p.times[d.day] || {}).start !== Q.S0[d.day]) { p.times[d.day] = Object.assign({}, p.times[d.day], { start: Q.S0[d.day] }); await TH.docs.patch(id, { plan: p }); } }
        }
      } finally { await TH.auto.made(id, o.stops); }
    }
    draw();
    /* 營業時間：只查還不知道的，查完再算一次 */
    const need = Q.I.items.filter((x) => x.data.gid && !HRS[x.data.gid]).slice(0, 20); if (!need.length || !(await TH.settings.get('backendUrl'))) return; let i = 0;
    for (const x of need) { msg = '正在查營業時間 ' + ++i + '/' + need.length; if (!alive()) return; const m = box.querySelector('#ft_m'), k = box.querySelector('#ft_ok'); if (m) m.textContent = msg; if (k) { k.disabled = true; k.textContent = '還在查營業時間'; } try { const g = await TH.api('places.google', { gid: x.data.gid }); if (g && g.periods) HRS[x.data.gid] = g; if (DD.putHours) DD.putHours(x.data.gid, g); } catch (e) { if (/權杖|額度|上限|HTTP 429|網路|Load failed/.test(e.message)) break; } }
    msg = ''; if (!alive()) return; Q.clear(); const auto = !picks.size || [...picks.values()].every((v) => !v); if (auto) picks = new Map(); R = F.run(Q.I, picks, auto); draw();
  };
})();
