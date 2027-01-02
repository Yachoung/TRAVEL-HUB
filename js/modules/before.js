/* 模組：行前。#/before/<旅程編號>[/book|todo|list|weather|sos|check] */
(function () {
  'use strict';
  const { esc, icon } = TH, DD = TH.dd, P = window.TH_PREP, C = window.TH_CTRY;
  const wd = (d) => (d ? P.md(d) + '（' + '日一二三四五六'[new Date(d + 'T00:00:00').getDay()] + '）' : '');

  /** 離線準備：真的去看手機裡有沒有，不是只記「按過」 */
  async function pack(o) {
    const refs = [].concat(...(o.edit ? o.bookings : []).concat(o.mine, o.coupons).map((b) => (b.data.files || []).filter((r) => !/^data:/.test(r)))); let have = 0;
    for (const r of refs) if (await TH.meta.get('pf:' + r)) have++;
    const dirty = (await TH.docs.dirty()).length, at = await TH.meta.get('pack:' + o.id, 0); let app = true;
    if (location.protocol === 'https:' && window.caches) { app = false; for (const k of await caches.keys()) if (/^travelhub-/.test(k) && (await (await caches.open(k)).match('js/core.js', { ignoreSearch: true }))) app = true; }
    return { refs: refs.length, have, dirty, at, app, ok: !!at && app && !dirty && have === refs.length };
  }
  async function all(id) {
    const o = await DD.load(id); if (!o) return null;
    const today = DD.today(), date = (d) => (d ? DD.dateIso(o.d, d) : ''), days = [];
    for (let i = 1; i <= o.n; i++) {
      const dy = DD.day(o, i), rows = [], backs = [], last = i === o.n;
      dy.routes.forEach((r) => {
        r.rows.forEach((x) => { const leg = x.leg && { min: x.leg.min, walk: DD.isWalk(x.leg), real: x.leg.real }, had = rows.find((y) => y.s.id === x.s.id); if (!had) rows.push({ s: x.s, leg }); else if (leg && (!had.leg || leg.min > had.leg.min)) had.leg = leg; });
        const e = r.rows[r.rows.length - 1], q = r.back && e && { s: e.s, min: r.back.min, walk: DD.isWalk(r.back), real: r.back.real }; if (q && !backs.some((y) => y.s.id === q.s.id)) backs.push(q);
      });
      days.push({ day: i, date: date(i), rows, backs, start: DD.startBase(o, i), night: last ? null : DD.nights(o, i) || undefined });
    }
    const ids = {}; o.stops.forEach((s) => (ids[s.id] = 1));
    const c = C.of(o.d.country), left = o.d.start ? P.diff(today, o.d.start) : null;
    const m = { o, days, today, left, c, date, pack: await pack(o), maps: await TH.tmap.need(o), cancels: P.cancels(o.bookings, today), books: P.basics(o.d, o.bookings, today).concat(P.books(o.stops, o.bookings, date)),
      todos: P.merge(P.autos(days, o.stops, o.d.start, !!((o.d.plan && o.d.plan.bases) || []).length), o.todos, 'todo', ids), list: P.merge(C.list(c), o.todos, 'list', ids), finals: P.finals(days, o.reports, o.d.start, today) };
    m.packed = m.pack.ok; return m;
  }
  const cnt = (l) => l.filter((x) => x.done).length + ' / ' + l.length, open = (l) => l.filter((x) => !x.done).map((x) => x.title || x.name);
  const some = (l, ok) => { const q = open(l); return q.length ? q.slice(0, 2).join('、') + (q.length > 2 ? '…' : '') : ok; };
  const till = (x) => '免費取消' + (x.left === 0 ? '到今天' : x.left === 1 ? '到明天' : '到 ' + wd(x.by));
  const packTxt = (p) => (p.ok ? '離線準備完成' : p.dirty ? '有 ' + p.dirty + ' 筆修改還沒上傳' : p.have < p.refs ? '還有 ' + (p.refs - p.have) + ' 張票面沒存' : p.at ? 'App 還沒存好，再按一次' : '還沒下載');

  function nextCard(m) {
    const n = P.next(m), x = n.x || {}, base = '#/before/' + m.o.id + '/';
    const T = {
      cancel: () => [x.name + '，' + till(x), '想換的話，先決定。時間以訂單寫的為準', m.o.edit ? ['確定保留', 'keep', x.id] : null, ['看訂單', 'tk', x.id]],
      bad: () => [x.s.data.name + ' 有問題', wd(x.date) + '，要換個計畫', ['去改行程', 'go', '#/plan/' + m.o.id + '/' + x.day]],
      look: () => ['最後看一眼', '還有 ' + n.n + ' 個地方要看有沒有臨時休息', ['開始看', 'go', base + 'check']],
      pack: () => ['把這趟存到手機', packTxt(m.pack), ['全部下載到手機', 'pack', '']],
      map: () => ['下載詳細地圖', '行程還有 ' + n.n + ' 個地方沒存。用 Wi-Fi 下載，沒網路也能看', ['選哪幾天下載', 'map', '']],
      book: () => [x.name + ' 還沒訂', [wd(x.date), n.n > 1 ? '另外還有 ' + (n.n - 1) + ' 個' : ''].filter(Boolean).join('，'), ['看要訂的', 'go', base + 'book']],
      todo: () => [x.title, x.sub || (x.due ? P.md(x.due) + ' 前' : ''), ['看待辦', 'go', base + 'todo']],
      list: () => ['出發前清單還有 ' + n.n + ' 項', some(m.list, ''), ['看清單', 'go', base + 'list']],
      ok: () => ['都準備好了', m.left > P.CHECK_DAYS ? wd(m.finals.from) + ' 再來看一眼有沒有臨時休息' : '出發吧'],
    }[n.t]();
    const bt = (b, k) => (b ? '<button class="vbtn ' + k + '" data-do="' + b[1] + '" data-x="' + esc(b[2]) + '">' + esc(b[0]) + '</button>' : '');
    return '<section class="vcard pad nx"><span class="cap">' + (n.t === 'ok' ? '準備進度' : '先做這件') + '</span><h2>' + esc(T[0]) + '</h2><p class="cap">' + esc(T[1]) + '</p>' + (T[2] || T[3] ? '<div class="' + (T[2] && T[3] ? 'two' : 'one') + '">' + bt(T[2], 'main') + bt(T[3], 'gray') + '</div>' : '') + '</section>';
  }

  function home(m) {
    const o = m.o, l = m.left, f = m.finals, row = (k, ic, t, sub, r) => '<button class="tk" data-do="go" data-x="#/before/' + o.id + '/' + k + '"><span class="bx">' + icon(ic, 22) + '</span><span class="grow"><b>' + t + '</b><small>' + esc(sub) + '</small></span><span class="n">' + r + '</span>' + icon('chevron-right', 20) + '</button>';
    const cx = m.cancels[0], city = String(o.d.city || '').split(/[、,]/)[0];
    const cs = TH.look.coverShot(o.d, o.stops); return '<div class="hero low">' + TH.look.img(cs, DD.scene(o.d, city)) + TH.look.credit(cs, true) + '<div class="hb"><span class="l">' + esc(o.d.name) + '<h1 class="serif">' + (l == null ? '還沒定日期' : l > 0 ? '再 ' + l + ' 天出發' : l === 0 ? '今天出發' : '已經出發了') + '</h1></span></div></div>' + nextCard(m) +
      '<section><h2 class="sec">準備進度</h2><div class="vcard rows">' +
      row('book', 'ticket', '預約買票', cx && cx.left <= 14 ? cx.name + '，' + till(cx) : some(m.books, m.books.length ? '都訂好了' : '沒有要訂的'), m.books.length ? cnt(m.books) : '') +
      row('', 'lock', '我的票券', '入境 QR、eSIM，只有你看得到', m.o.mine.length || '').replace('data-do="go"', 'data-do="mine"') + row('', 'tag', '優惠券', '結帳前打開給店員掃', m.o.coupons.length || '').replace('data-do="go"', 'data-do="coupon"') +
      row('todo', 'list-checks', '待辦清單', some(m.todos, m.todos.length ? '都做完了' : '目前沒有'), m.todos.length ? cnt(m.todos) : '') +
      row('list', 'luggage', '出發前清單', some(m.list, '都準備好了'), cnt(m.list)) +
      row('check', 'eye', '最後看一眼', f.open ? (f.bad.length ? f.bad.length + ' 個有問題' : f.done < f.items.length ? '看有沒有臨時休息' : '都看過了') : f.from ? wd(f.from) + ' 開始' : '出發前 3 天', f.open && f.items.length ? f.done + ' / ' + f.items.length : '') +
      (m.maps.any ? row('', 'map', '詳細地圖', m.maps.miss.length ? '沒網路也能看，出發前用 Wi-Fi 下載' : '要去的地方都存好了', (m.maps.total - m.maps.miss.length) + ' / ' + m.maps.total).replace('data-do="go"', 'data-do="map"') : '') +
      row('weather', 'shirt', '天氣穿搭', l != null && l <= 7 ? '每天的天氣和衣服' : '出發前 7 天開始更新', '') + (m.c.home ? '' : row('', 'luggage', '退稅和行李', '不能託運的、不能帶回台灣的', '').replace('data-do="go"', 'data-do="rules"')) + row('sos', 'siren', '緊急聯絡', '沒網路也看得到', '') + '</div></section>' + packCard(m);
  }
  function packCard(m) {
    const p = m.pack, li = (ok, t) => '<p class="ln">' + icon(ok ? 'check' : 'circle-help', 18) + t + '</p>', d = p.at ? new Date(p.at) : null;
    return '<section class="vcard pad pk"><div class="ckh"><span class="bx">' + icon(p.ok ? 'check' : 'wifi-off', 22) + '</span><span class="grow"><h2>旅程離線包</h2><small class="cap">' + esc(packTxt(p)) + (d ? '，' + (d.getMonth() + 1) + '/' + d.getDate() + ' 下載過' : '') + '</small></span></div>' +
      li(p.app, 'App 和行程') + li(p.have === p.refs, '票券和優惠券圖片 ' + p.have + ' / ' + p.refs) + li(!p.dirty, p.dirty ? p.dirty + ' 筆修改還沒上傳' : '修改都上傳了') +
      '<button class="vbtn soft" data-do="pack">' + icon('download', 20) + (p.ok ? '檢查有沒有更新' : '全部下載到手機') + '</button><p class="cap">每支手機都要各按一次。</p>' + (m.maps.any ? '' : '<button class="vbtn soft" data-do="map">' + icon('map', 20) + '離線地圖</button>') + '</section>';
  }

  const head = (m, t, s) => '<header><h1 class="serif">' + t + '</h1>' + (s ? '<p class="cap">' + s + '</p>' : '') + '</header>';
  const tick = (m, g, list) => '<div class="vcard rows">' + list.map((t, i) => '<div class="ti' + (t.done ? ' dn' : '') + '"><button class="tick" data-do="tick" data-g="' + g + '" data-x="' + i + '" role="checkbox" aria-checked="' + t.done + '" aria-label="' + esc(t.title) + '"' + (m.o.edit ? '' : ' disabled') + '>' + (t.done ? icon('check', 18) : '') + '</button><span class="grow"><b>' + esc(t.title) + '</b>' + (t.sub || t.due ? '<small>' + esc([t.sub, !t.done && t.due ? P.md(t.due) + ' 前' + (P.diff(m.today, t.due) < 0 ? '（過期了）' : '') : ''].filter(Boolean).join('，')) + '</small>' : '') + (t.url ? '<a class="lk" target="_blank" rel="noopener" href="' + esc(t.url) + '">' + icon('external-link', 16) + esc(t.label) + '</a>' : '') + '</span>' +
    (t.go && !t.done ? '<button class="mini" data-do="go" data-x="#/' + esc(t.go.replace(/^(\w+)\//, '$1/' + m.o.id + '/')) + '">去看</button>' : t.own && m.o.edit ? '<button class="icb s" data-do="del" data-x="' + t.ids[0] + '" aria-label="刪除">' + icon('trash-2', 18) + '</button>' : '') + '</div>').join('') + '</div>';
  const addBtn = (m, g) => (m.o.edit ? '<button class="vbtn ghost" data-do="add" data-x="' + g + '">' + icon('plus', 20) + '自己加一項</button>' : '');

  const PAGE = {
    book(m) {
      const od = m.books.filter((b) => !b.done), ok = m.books.filter((b) => b.done), bk = (id) => m.o.bookings.find((b) => b.id === id), cxl = (id) => { const x = bk(id).data; if (!x.cancelBy) return ''; const n = P.diff(m.today, x.cancelBy); return '免費取消到 ' + wd(x.cancelBy) + '，' + (x.cancelKeep ? '已決定保留' : P.leftTxt(n)); };
      return head(m, '預約買票', '付款都由你自己按。') +
        (m.cancels.length ? '<section><h2 class="sec">免費取消期限</h2><div class="vcard rows">' + m.cancels.map((c) => '<div class="ti"><span class="grow"><b>' + esc(c.name) + '</b><small' + (c.left <= 3 ? ' class="hot"' : '') + '>到 ' + wd(c.by) + '，' + P.leftTxt(c.left) + '</small></span>' + (m.o.edit ? '<button class="mini" data-do="keep" data-x="' + c.id + '">保留</button>' : '') + '<button class="mini" data-do="tk" data-x="' + c.id + '">訂單</button></div>').join('') + '</div></section>' : '') +
        '<section><h2 class="sec">還沒訂 ' + od.length + '</h2>' + (od.length ? '<div class="vcard rows">' + od.map((b) => b.basic ? '<div class="ti"><span class="grow"><b>' + esc(b.name) + '</b><small>' + '訂好後記進來，到時候不用翻信找' + '</small>' + (m.o.edit ? '<button class="lk" data-do="nob" data-x="' + b.type + '">不用訂</button>' : '') + '</span>' + (m.o.edit ? '<button class="mini" data-do="find" data-x="' + b.type + '">去找</button><button class="mini" data-do="gotb" data-x="' + b.type + '">訂好了</button>' : '') + '</div>' : '<div class="ti"><span class="grow"><b>' + esc(b.name) + '</b><small>' + esc(b.wait ? '還沒排進哪一天' : wd(b.date)) + '</small><a class="lk" target="_blank" rel="noopener" href="' + esc(site(m.o.stops.find((s) => s.id === b.stop).data)) + '">' + icon('external-link', 16) + '找官網</a></span>' + (m.o.edit ? '<button class="mini" data-do="got" data-x="' + b.stop + '">訂好了</button>' : '') + '</div>').join('') + '</div>' : '<div class="vcard pad mid"><p class="cap">沒有漏訂的</p></div>') + '</section>' +
        (ok.length ? '<section><h2 class="sec">已經有的 ' + ok.length + '</h2><div class="vcard rows">' + ok.map((b) => '<button class="tk" data-do="tk" data-x="' + b.booking + '"><span class="bx">' + icon('ticket', 22) + '</span><span class="grow"><b>' + esc(b.name) + '</b><small>' + esc([wd(b.date), cxl(b.booking)].filter(Boolean).join('。')) + '</small>' + (b.gone ? '<span class="tgs"><span class="vt amber">行程已移除，要退票嗎？</span></span>' : '') + '</span>' + icon('chevron-right', 20) + '</button>').join('') + '</div></section>' : '') +
        (m.o.edit ? '<button class="vbtn ghost" data-do="newtk">' + icon('plus', 20) + '加機票、住宿或其他票券</button><p class="cap mid">在「排行程」把景點標「要預約或買票」，就會出現在這裡。</p>' : '');
    },
    todo: (m) => head(m, '待辦清單', '行程改了，這裡會自動跟著改。') + (m.todos.length ? tick(m, 'todos', m.todos) : '<div class="vcard pad mid"><p class="cap">目前沒有待辦</p></div>') + addBtn(m, 'todo'),
    list: (m) => head(m, '出發前清單', m.c.todo ? '這個國家的資料還沒整理，入境規定請看官網。' : '全家共用一張，勾了大家都看得到。') + tick(m, 'list', m.list) + addBtn(m, 'list'),
    sos(m) {
      const c = m.c, seen = {}, bs = (m.o.d.plan && m.o.d.plan.bases) || [], hs = (bs.length ? bs : [].concat(m.o.base || [])).filter((b) => { const k = b.name + '|' + b.from + '|' + b.to; return !seen[k] && (seen[k] = 1); }), own = m.o.todos.filter((t) => t.data.group === 'sos').map((t) => ({ id: t.id, name: t.data.title, tel: t.data.tel || '' }));
      const call = (t, x) => '<div class="ti"><span class="grow"><b>' + esc(t.name) + '</b><small>' + esc([t.tel, t.note].filter(Boolean).join('。')) + '</small></span>' + (x || '') + '<a class="icb s" href="tel:' + esc((t.dial || t.tel).replace(/[^\d+]/g, '')) + '" aria-label="打給' + esc(t.name) + '">' + icon('phone', 20) + '</a></div>';
      const age = c.checkedAt ? P.diff(c.checkedAt, m.today) : 0;
      return head(m, '緊急聯絡', '存在手機裡，沒網路也看得到。') + '<section><h2 class="sec">' + esc(c.name || '電話') + '</h2><div class="vcard rows">' + c.tel.map((t) => call(t)).join('') + '</div>' + (c.more ? '<a class="lk" target="_blank" rel="noopener" href="' + c.more.url + '">' + icon('external-link', 16) + c.more.label + '</a>' : '') +
        (c.checkedAt ? '<p class="cap">' + (c.home ? '' : '來源是日本觀光局、外交部，') + P.md(c.checkedAt) + ' 查證' + (age > 180 ? '。超過半年了，出發前重查一次' : '') + '</p>' : '') + '</section>' +
        '<section><h2 class="sec">自己加的電話</h2>' + (own.length ? '<div class="vcard rows">' + own.map((t) => call(t, m.o.edit ? '<button class="icb s" data-do="nosos" data-x="' + t.id + '" aria-label="刪除">' + icon('trash-2', 18) + '</button>' : '')).join('') + '</div>' : '<div class="vcard pad"><p class="cap">保險公司、信用卡掛失、家人，先加進來。</p></div>') + (m.o.edit ? '<button class="vbtn ghost" data-do="sos">' + icon('plus', 20) + '加電話</button>' : '') + '</section>' +
        '<section><h2 class="sec">住宿</h2>' + (hs.length ? '<div class="vcard rows">' + hs.map((b) => '<div class="ti"><span class="grow"><b>' + esc(b.name) + '</b><small>' + (b.from ? '第 ' + b.from + (b.to !== b.from ? '–' + b.to : '') + ' 晚' : '整趟') + '</small></span><a class="icb s" target="_blank" rel="noopener" href="' + esc(DD.nav(b)) + '" aria-label="導航到' + esc(b.name) + '">' + icon('navigation', 20) + '</a></div>').join('') + '</div>' : '<div class="vcard pad"><p class="cap">還沒設定住宿</p></div>') + '</section>';
    },
    weather: (m) => head(m, '天氣穿搭', '越接近出發越準。') + (m.left == null ? '<div class="vcard pad mid"><p class="cap">先填出發日期</p></div>' : m.left > 7 ? '<div class="vcard pad mid"><h2>' + wd(P.add(m.o.d.start, -7)) + ' 開始更新</h2><p class="cap">太早查不準</p></div>' : '<div class="vcard rows" id="wxl"><p class="cap none">查詢中</p></div><p class="cap mid">資料來源：Open-Meteo</p>'),
    check(m) {
      const f = m.finals, o = m.o;
      if (!f.items.length) return head(m, '最後看一眼', '') + '<div class="vcard pad mid"><p class="cap">沒有要特別確認的地方。標「必去」、搭車要 1 小時以上、有人回報過的，會列在這裡。</p></div>';
      return head(m, '最後看一眼', f.open ? '打開最近的貼文或評論，看有沒有臨時休息。' : (f.from ? wd(f.from) + ' 開始確認，太早看不準。' : '先填出發日期。') + '這些地方到時候要看：') + (f.open ? '<div class="pg"><span><i style="width:' + Math.round((f.done / f.items.length) * 100) + '%"></i></span><b>' + f.done + ' / ' + f.items.length + '</b></div>' : '') +
        f.items.map((i) => { const x = i.s.data, q = encodeURIComponent(x.ja || x.name), a = (u, t) => '<a target="_blank" rel="noopener" href="' + esc(u) + '">' + t + '</a>';
          return '<section class="vcard pad lookc"><b>' + esc(x.name) + '</b><small class="cap">' + esc([wd(i.date), i.why.join('、')].filter(Boolean).join('，')) + (i.old && f.open ? '，' + P.md(i.old) + ' 看過，要再看一次' : '') + '</small><div class="lks">' + a(site(x), '找官網') + a('https://www.google.com/maps/search/?api=1&query=' + q + (x.gid ? '&query_place_id=' + encodeURIComponent(x.gid) : ''), '最新評論') + a('https://www.instagram.com/explore/search/keyword/?q=' + q, 'IG') + a('https://x.com/search?f=live&q=' + q, 'X') + '</div>' +
            (f.open && o.edit ? '<div class="pick2"><button data-do="ok" data-x="' + i.s.id + '" data-d="' + i.date + '" aria-pressed="' + (i.state === 'ok') + '">有開</button><button data-do="ng" data-x="' + i.s.id + '" data-d="' + i.date + '" aria-pressed="' + (i.state === 'bad') + '">有問題</button></div>' : '') + (i.state === 'bad' ? '<button class="vbtn main" data-do="go" data-x="#/plan/' + o.id + '/' + i.day + '">換個計畫</button>' : '') + '</section>'; }).join('');
    },
  };
  const site = (x) => 'https://www.google.com/search?q=' + encodeURIComponent((x.ja || x.name) + ' ' + (x.ja ? '公式サイト' : '官網'));

  async function download(m, b) {
    if (!navigator.onLine) return TH.toast('現在沒有網路，連上再按一次');
    b.disabled = true; b.textContent = '下載中'; const o = m.o; let err = '';
    try {   // 背景正在同步就等它做完再跑一次；真的同步成功才算數
      let r = await TH.sync.run(); for (let i = 0; r.busy && i < 60; i++) { await new Promise((ok) => setTimeout(ok, 500)); r = await TH.sync.run(); }
      if (r.skipped && (r.busy || (await TH.settings.get('backendUrl')))) err = '還沒連上，等一下再按一次';
    } catch (e) { err = e.message; }
    const fresh = await DD.load(o.id); let miss = await DD.prefetch(fresh);
    if (o.edit) for (const x of await TH.docs.list('shot', { trip: o.id })) for (const ref of x.data.files || []) try { await DD.file(x, ref); } catch (e) { miss++; }   // 旅途中的截圖
    if (m.left != null && m.left <= 7) for (let i = 1; i <= o.n; i++) try { await DD.wx(fresh, DD.dateIso(o.d, i)); } catch (e) { /* 天氣沒有就算了 */ }
    try { for (const c of String(o.d.country || '').split(/[、,，]/).filter(Boolean)) { await TH.meta.set('sp:cities', { at: TH.now(), v: (await TH.api('sp.cities', {})).cities }); await TH.meta.set('sp:' + c, { at: TH.now(), v: (await TH.api('sp.list', { country: c })).items }); } } catch (e) { /* 名產庫沒抓到不影響離線包 */ }
    if (navigator.storage && navigator.storage.persist) try { await navigator.storage.persist(); } catch (e) { /* 有些手機不支援 */ }
    if (!err) await TH.meta.set('pack:' + o.id, TH.now());
    const p = await pack(fresh); TH.toast(err ? '同步失敗：' + err : miss ? miss + ' 張圖沒下載到，再按一次' : p.ok ? '都存到手機了' : packTxt(p), 3500); TH.render();
  }
  const form = (t, fields, done) => TH.sheet.open('<div class="v2"><h1 class="serif">' + t + '</h1>' + fields.map(([k, n, ty, ph]) => '<label class="f"><span>' + n + '</span><input type="' + ty + '" id="b_' + k + '" placeholder="' + (ph || '') + '"></label>').join('') + '<button class="vbtn main" id="b_ok">儲存</button></div>',
    (card) => { TH.$('#b_ok', card).onclick = async () => { const v = {}; fields.forEach(([k]) => (v[k] = TH.$('#b_' + k, card).value.trim())); if ((await done(v)) === false) return; TH.sheet.close(); TH.render(); }; });

  async function render(view, args) {
    const m = await all(args[0]); if (!m) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    const o = m.o, sec = PAGE[args[1]] ? args[1] : '', root = '#/before/' + o.id, trip = { trip: o.id };
    TH.setTitle(sec ? { book: '預約買票', todo: '待辦清單', list: '出發前清單', weather: '天氣穿搭', sos: '緊急聯絡', check: '最後看一眼' }[sec] : '行前準備', sec ? root : '#/trips/' + o.id);
    view.innerHTML = '<div class="v2 before">' + (sec ? PAGE[sec](m) : home(m)) + '</div>';
    const bk = (id) => o.bookings.find((b) => b.id === id), stop = (id) => o.stops.find((s) => s.id === id);
    const look = async (b, ok) => { await TH.docs.patch(b.dataset.x, { look: { at: DD.today(), date: b.dataset.d, ok } }); const y = scrollY; await TH.render(); scrollTo(0, y); };
    const DO = {
      go: (b) => TH.go(b.dataset.x), mine: () => DD.mineKit((T) => T.all(o)), coupon: () => DD.mineKit((T) => T.coupons(o)), map: () => TH.tmap.sheet(o, null, () => TH.render()), pack: (b) => download(m, b), rules: () => TH.kit((T) => T.rules(o)).catch((e) => TH.toast(e.message)), tk: (b) => DD.ticketView(o, bk(b.dataset.x)), newtk: () => DD.ticketEdit(o, null, { type: '機票' }),
      got: (b) => { const s = stop(b.dataset.x), x = s.data; DD.ticketEdit(o, null, { name: x.name, ref: s.id, useDate: m.date(x.day), useTime: x.arrive || '', type: /餐/.test(x.cat || x.name) ? '餐廳訂位' : '門票' }); },
      find: (b) => (b.dataset.x === '機票' ? open('https://www.google.com/travel/flights?hl=zh-TW&q=' + encodeURIComponent('到' + (o.d.city || o.d.country || '') + '的機票 ' + o.d.start + ' 到 ' + (o.d.end || '')), '_blank', 'noopener') : TH.go('#/plan/' + o.id + '/wizard/3')),
      gotb: (b) => (b.dataset.x === '機票' ? TH.flight.open(o, () => TH.render()) : DD.ticketEdit(o, null, { type: b.dataset.x, name: '', useDate: o.d.start || '' })),
      nob: async (b) => { const t = b.dataset.x, was = o.d.noBook || []; await TH.docs.patch(o.id, { noBook: was.concat(t) }); await TH.render(); TH.undo(t + '不再提醒', '', async () => { await TH.docs.patch(o.id, { noBook: was }); TH.render(); }); },
      keep: async (b) => { const x = bk(b.dataset.x); await TH.docs.patch(x.id, { cancelKeep: true }); TH.toast('好，不再提醒'); TH.render(); },
      tick: async (b) => { const t = m[b.dataset.g][+b.dataset.x], done = !t.done, g = b.dataset.g === 'list' ? 'list' : 'todo'; if (t.ids.length) for (const id of t.ids) { await TH.docs.patch(id, { done }); } else await TH.docs.save('todo', { group: g, key: t.key, from: t.from || '', title: t.title, due: t.due || '', done }, trip); const y = scrollY; await TH.render(); scrollTo(0, y); },
      del: async (b) => { if (!confirm('刪除這一項？')) return; await TH.docs.remove(b.dataset.x); TH.render(); },
      add: (b) => form('加一項', [['title', '要做什麼', 'text'], ['due', '哪天以前（可空白）', 'date']], async (v) => { if (!v.title) { TH.toast('請輸入內容'); return false; } await TH.docs.save('todo', { group: b.dataset.x, title: v.title, due: v.due, done: false }, trip); }),
      sos: () => form('加電話', [['name', '名稱', 'text', '例如 旅平險'], ['tel', '電話', 'tel', '從國外打，前面加 +886']], async (v) => { if (!v.name || !/\d{3}/.test(v.tel)) { TH.toast('請填名稱和電話'); return false; } await TH.docs.save('todo', { group: 'sos', title: v.name, tel: v.tel }, trip); }),
      nosos: async (b) => { if (!confirm('刪除這支電話？')) return; await TH.docs.remove(b.dataset.x); TH.render(); },
      ok: (b) => look(b, true), ng: (b) => look(b, false),
    };
    view.querySelectorAll('[data-do]').forEach((b) => (b.onclick = () => DO[b.dataset.do](b)));
    const wl = view.querySelector('#wxl');
    if (wl) { let h = ''; for (const d of m.days) { let w = null; try { w = await DD.wx(o, d.date); } catch (e) { /* 沒網路 */ } h += '<div class="ti"><span class="grow"><b>' + wd(d.date) + '</b><small>' + (w ? esc(P.wear(w.lo, w.hi, w.wet)) : '還沒有預報') + '</small></span><span class="n">' + (w ? esc(w.txt) : '') + '</span></div>'; } if (wl.isConnected) wl.innerHTML = h; }
  }
  TH.register({ id: 'before', title: '行前準備', tab: null, parent: 'trips', render });
})();
