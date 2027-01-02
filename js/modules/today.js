/* 模組：今天。#/today/<旅程編號>[/第幾天] */
(function () {
  'use strict';
  const { esc, icon } = TH, D = window.TH_DAY, DD = TH.dd, S = {};
  const WX = [[0, '晴'], [2, '晴時多雲'], [3, '陰'], [48, '霧'], [57, '毛毛雨'], [67, '雨'], [77, '雪'], [82, '陣雨'], [86, '陣雪'], [99, '雷雨']];
  /** 天氣（Open-Meteo，不用金鑰；只送住宿附近的座標，取到小數 1 位）。太遠的日期沒有預報就不顯示 */
  DD.wx = async function (o, date) {
    const dn = DD.dayOfDate(o.d, date), p = [DD.nights(o, dn), DD.startBase(o, dn)].concat(o.stops.filter((s) => s.data.day === dn).map((s) => s.data), o.stops.map((s) => s.data)).find((x) => D.located(x)), n = Math.round((new Date(date) - new Date(DD.today())) / 864e5);
    if (!D.located(p) || !(n >= 0 && n <= 14)) return null;
    const k = 'wx:' + (+p.lat).toFixed(1) + ',' + (+p.lng).toFixed(1), c = await TH.meta.get(k); let w = c;
    if (navigator.onLine && (!c || TH.now() - c.at > 3 * 36e5)) try {
      const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + (+p.lat).toFixed(1) + '&longitude=' + (+p.lng).toFixed(1) + '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=15'), j = await r.json();
      w = { at: TH.now(), d: j.daily }; await TH.meta.set(k, w);
    } catch (e) { /* 沒網路就用上次的 */ }
    const i = w && w.d ? w.d.time.indexOf(date) : -1; if (i < 0) return null;
    const lo = Math.round(w.d.temperature_2m_min[i]), hi = Math.round(w.d.temperature_2m_max[i]), code = w.d.weather_code[i], sky = (WX.find((x) => code <= x[0]) || ['', ''])[1];
    return { lo, hi, wet: code >= 51, sky, txt: sky + ' ' + lo + '–' + hi + '°' };
  };

  /** 旅途中工具（翻譯、常用句、查班次、天氣、集合…）：用到才載入。TH.kit((T) => T.rules(o)) */
  let kt = null; const js = (f) => new Promise((ok, no) => { const e = document.createElement('script'); e.src = f; e.onload = ok; e.onerror = () => { kt = null; no(new Error('工具還沒存到手機，連上網路再試一次')); }; document.head.append(e); });
  TH.kit = (f) => (kt = kt || js('js/lib/triptools.js').then(() => js('js/modules/tools.js'))).then(() => f(TH.tools));

  async function render(view, args) {
    const o = await DD.load(args[0]); if (!o) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    const st = (S[o.id] = S[o.id] || { open: '', route: '' }), now = DD.dayOfDate(o.d, DD.today()), live = now >= 1 && now <= o.n;
    if (args[1]) st.day = Math.min(o.n, Math.max(1, +args[1] || 1)); else if (!st.day || st.live !== now) st.day = live ? now : 1;
    st.live = now;
    const day = st.day, dy = DD.day(o, day), rt = DD.myRoute(o, dy, st.route), date = DD.dateIso(o.d, day), isToday = live && day === now, go = (x) => { st.day = x; st.open = ''; st.route = ''; if (args[1]) history.replaceState(null, '', '#/today/' + o.id); render(view, [o.id]); };
    TH.setTitle('今天', '#/trips/' + o.id);
    const c = new Date(), mins = c.getHours() * 60 + c.getMinutes(), idx = isToday ? rt.rows.findIndex((r) => r.leave > mins) : 0, next = rt.rows[idx], tks = DD.ticketsOf(o, day, rt), own = o.mine.filter((b) => date && b.data.useDate === date);
    const city = [...new Set(rt.rows.map((r) => r.s.data.area).filter(Boolean).map((a) => a.split('・')[0]))].slice(0, 2).join('、') || String(o.d.city || '').split(/[、,]/)[0];
    const dt = date ? new Date(date + 'T00:00:00') : null;
    const sh = TH.look.dayShot(o, day); let h = '<div class="v2 today"><div class="hero">' + TH.look.img(sh, DD.scene(o.d, city)) + TH.look.credit(sh, true) + '<div class="ht"><span class="hp">' + (isToday ? '今天' : live ? (day < now ? '已經過了' : now + 1 === day ? '明天' : '還沒到') : esc(o.d.start ? '還沒出發' : '日期未定')) + '</span><span class="hp" id="wx" hidden></span></div><div class="hb"><h1 class="serif">Day ' + day + '</h1><span>' + esc(city) + '<br>' + (dt ? (dt.getMonth() + 1) + ' 月 ' + dt.getDate() + ' 日 星期' + '日一二三四五六'[dt.getDay()] : '') + '</span></div></div>';
    h += '<div class="days">' + Array.from({ length: o.n }, (_, i) => { const x = i + 1, q = o.d.start ? new Date(DD.dateIso(o.d, x) + 'T00:00:00') : null; return '<button data-day="' + x + '" class="' + (x === now ? 'now' : '') + '" aria-pressed="' + (x === day) + '"><small>' + (x === now ? '今天' : q ? '日一二三四五六'[q.getDay()] : 'Day') + '</small><b>' + (q ? q.getDate() : x) + '</b></button>'; }).join('') + '</div>';
    h += DD.routeSeg(o, dy, rt);
    if (next) {
      const x = next.s.data, there = isToday && mins >= next.arrive, out = next.arrive - (next.leg ? next.leg.min : 0);
      h += '<section class="vcard pad"><div class="btw cap"><span>' + (there ? '現在在這裡' : isToday ? '下一站' : '第一站') + '</span><span>' + (there ? D.T(next.leave) + ' 離開' : next.leg ? D.T(out) + ' 出門' : D.T(next.arrive) + ' 到') + '</span></div><h2>' + esc(x.name) + '</h2><p class="cap">' + (next.leg ? esc(DD.legTxt(next.leg)) + (next.leg.real ? '' : '（估算）') : next.unknown ? '還沒定位，按導航用名稱找' : '') + '</p><div class="nav1"><a class="vbtn main" target="_blank" rel="noopener" href="' + esc(DD.nav(x, null, DD.isWalk(next.leg))) + '">' + icon('navigation', 20) + '開始導航</a><button class="icb" data-taxi="' + next.s.id + '" aria-label="給司機看">' + icon('car', 22) + '</button></div></section>';
    } else h += '<section class="vcard pad mid"><h2>' + (rt.rows.length ? '今天的行程都走完了' : '這天還沒排行程') + '</h2>' + (rt.rows.length ? '' : '<button class="vbtn main" data-plan>去排行程</button>') + '</section>';
    h += '<div id="kt"></div>';
    h += '<section><div class="btw"><h2 class="sec">' + (isToday ? '今天' : '這天') + '的票券</h2>' + (o.edit ? '<button class="icb s" data-addtk aria-label="加票券">' + icon('plus', 20) + '</button>' : '') + '</div><div class="vcard rows">' +
      own.map((b) => '<button class="tk" data-mn="' + b.id + '"><span class="bx">' + icon('lock', 22) + '</span><span class="grow"><b>' + esc(b.data.name) + '</b><small>' + esc([b.data.useTime, '只有你看得到'].filter(Boolean).join('，')) + '</small></span>' + icon('chevron-right', 20) + '</button>').join('') +
      (tks.length ? tks.map((b) => '<button class="tk" data-tk="' + b.id + '"><span class="bx">' + icon('ticket', 22) + '</span><span class="grow"><b>' + esc(b.data.name) + '</b><small>' + esc([b.data.useTime, b.data.type].filter(Boolean).join('，')) + '</small></span>' + icon('chevron-right', 20) + '</button>').join('') : own.length ? '' : '<p class="cap none">這天沒有票券</p>') + '</div><p class="cap" id="off"></p></section>';
    if (rt.rows.length) h += '<section><h2 class="sec">' + (isToday ? '今天' : '這天') + '怎麼走</h2>' + DD.timeline(o, dy, rt, st.open, (r) => {
      const x = r.s.data, i = rt.rows.indexOf(r), pv = i ? rt.rows[i - 1].s.data : DD.startBase(o, day), tk = o.bookings.filter((b) => b.data.ref === r.s.id);
      return DD.reportHTML(o, r.s) + DD.hoursP(r.s, date) + tk.map((b) => '<button class="lnb" data-tk="' + b.id + '">' + icon('ticket', 18) + esc(b.data.name) + icon('chevron-right', 18) + '</button>').join('') +
        '<div class="act3"><a target="_blank" rel="noopener" href="' + esc(DD.nav(x, pv, DD.how(r.leg))) + '">' + icon('navigation', 20) + '導航</a><button data-gr="' + r.s.id + '">' + icon('star', 20) + '評論</button><button data-rp="' + r.s.id + '">' + icon('flag', 20) + '回報</button>' + (D.located(x) ? '<button data-near="' + r.s.id + '">' + icon('utensils', 20) + '附近找店</button>' : '') + '</div>'; }) + '</section>';
    h += '<div class="tiles"><button data-plan>' + icon('shuffle', 24) + '改行程</button><button data-hotel>' + icon('hotel', 24) + '回住宿</button><button data-money>' + icon('receipt-text', 24) + (o.edit ? '記一筆' : '看帳目') + '</button></div><section id="kb"></section></div>';
    view.innerHTML = h;
    const on = (q, f) => view.querySelectorAll(q).forEach((b) => (b.onclick = () => f(b))), stop = (id) => o.stops.find((s) => s.id === id), bk = (id) => o.bookings.find((b) => b.id === id);
    on('[data-day]', (b) => go(+b.dataset.day)); DD.bindTimeline(view, st, () => render(view, [o.id])); DD.bindNotes(view, o);
    on('[data-plan]', () => TH.go('#/plan/' + o.id + '/' + day)); on('[data-money]', () => (o.edit ? TH.budget.quick(o.id) : TH.go('#/budget/' + o.id)));
    on('[data-tk]', (b) => DD.ticketView(o, bk(b.dataset.tk))); on('[data-addtk]', () => DD.ticketEdit(o, null, { useDate: date }));
    on('[data-gr]', (b) => { const s = stop(b.dataset.gr); TH.gplace(s.data, o.edit ? (gid) => TH.docs.patch(s.id, { gid }) : null); }); on('[data-rp]', (b) => DD.report(o, stop(b.dataset.rp)));
    on('[data-near]', (b) => TH.plan.findFood(o.id, day, stop(b.dataset.near).data));
    const taxi = (x) => TH.sheet.open('<div class="v2 taxi"><p class="cap">給司機看</p>' + (/日本/.test(o.d.country || '') ? '<p class="say">ここまでお願いします</p>' : '') + '<h1>' + esc(x.ja || x.name) + '</h1>' + (x.ja && x.ja !== x.name ? '<p class="cap">' + esc(x.name) + '</p>' : '') + '<a class="vbtn main" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(D.located(x) ? x.lat + ',' + x.lng : x.ja || x.name) + (x.gid ? '&query_place_id=' + encodeURIComponent(x.gid) : '') + '">' + icon('map-pin', 20) + '打開地圖和地址</a><a class="vbtn soft" id="ub" target="_blank" rel="noopener" hidden>' + icon('car', 20) + '用 Uber 叫車</a></div>', (c) => { const u = TH.$('#ub', c); TH.kit((T) => { u.href = T.uber(x); u.hidden = false; }).catch(() => {}); });
    on('[data-taxi]', (b) => taxi(stop(b.dataset.taxi).data)); on('[data-hotel]', () => { const b = DD.nights(o, day) || DD.startBase(o, day); if (b) taxi(b); else TH.toast('還沒設定住宿'); });
    const cur = view.querySelector('.days [aria-pressed=true]'); if (cur) cur.parentNode.scrollLeft = cur.offsetLeft - 150;
    const at = isToday ? rt.rows.filter((r) => r.arrive <= mins).pop() : null;
    TH.kit((T) => view.contains(cur) && T.today(view, o, { day, date, live: isToday, rt, next: next && next.s.data, nextOut: next && next.leg ? D.T(next.arrive - next.leg.min) : '', here: at ? at.s.data : null, start: DD.startBase(o, day), hotel: DD.nights(o, day) })).catch(() => {});
    if (date) DD.wx(o, date).then((w) => { const e = view.querySelector('#wx'); if (w && e) { e.hidden = false; e.innerHTML = icon('cloud-sun', 18) + esc(w.txt); } }).catch(() => {});
    if (o.bookings.concat(o.mine, o.coupons).some((b) => (b.data.files || []).length)) DD.prefetch(o).then((m) => { const e = view.querySelector('#off'); if (e) e.innerHTML = m ? '還有 ' + m + ' 張票面沒存到手機，連上網路再打開這頁' : icon('check', 15) + '票面都存在手機了，沒網路也打得開'; });
  }
  TH.register({ id: 'today', title: '今天', tab: null, parent: 'trips', render });
  TH.events.on('sync.pulled', () => { if (/^#\/?(today|before|plan\/[^/]+(\/\d+)?$)/.test(location.hash) && document.getElementById('sheet').hidden) TH.render(); });
})();
