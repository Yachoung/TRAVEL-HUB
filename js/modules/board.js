/* 模組：排行程（取代 plan.js 舊的行程草稿）。#/plan/<旅程編號>[/第幾天，0＝待排] */
(function () {
  'use strict';
  const { esc, icon } = TH, D = window.TH_DAY, DD = TH.dd, S = {};

  TH.board = async function board(view, tripId, want) {
    if (want === 'auto') return TH.auto.page(view, tripId);
    const o = await DD.load(tripId); if (!o) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    const st = (S[tripId] = S[tripId] || { day: 1, open: '', route: '' }), again = () => board(view, tripId);
    if (want !== undefined && /^\d+$/.test(want)) { st.day = +want; st.open = ''; history.replaceState(null, '', '#/plan/' + tripId); }
    st.day = Math.min(st.day, o.n);
    TH.setTitle('排行程', '#/trips/' + tripId);
    if (!o.stops.length) { view.innerHTML = '<div class="empty"><p>還沒有行程</p>' + (o.edit ? '<button class="btn" id="go">開始引導規劃</button>' : '') + '</div>'; const g = TH.$('#go', view); if (g) g.onclick = () => TH.go('#/plan/' + tripId + '/wizard'); return; }
    const day = st.day, date = DD.dateIso(o.d, day), wait = o.stops.filter((s) => !s.data.day || s.data.day > o.n), dy = DD.day(o, day), rt = DD.myRoute(o, dy, st.route), tracks = o.tracks.filter((x) => x.data.day === day);
    const save = (s, p) => TH.docs.patch(s.id, p), stop = (id) => o.stops.find((s) => s.id === id);
    const dayList = (k) => o.stops.filter((s) => s.data.day === k).sort((a, b) => a.data.order - b.data.order), nextOrder = (k) => Math.max(0, ...dayList(k).map((s) => s.data.order || 0)) + 1;
    const dayOpts = (cur) => Array.from({ length: o.n }, (_, i) => i + 1).filter((k) => k !== cur).map((k) => '<option value="' + k + '">Day ' + k + '　' + TH.plan.dateOf(o.d, k) + '</option>').join('');

    let h = '<div class="v2 plan"><div class="dtabs"><button data-day="0" aria-pressed="' + (day === 0) + '">待排 ' + wait.length + '</button>' + Array.from({ length: o.n }, (_, i) => '<button data-day="' + (i + 1) + '" aria-pressed="' + (day === i + 1) + '">Day ' + (i + 1) + '</button>').join('') + '</div>';
    if (o.edit && o.d.stage !== 'review') h += '<button class="vcard pad autob" id="auto_go">' + icon('sparkles', 22) + '<span class="grow"><b>幫我排好整趟</b><small>自動分天、排順序，補三餐和休息</small></span>' + icon('chevron-right', 20) + '</button>' + ((await TH.auto.canUndo(tripId)) ? '<button class="vbtn ghost" id="auto_undo">' + (await TH.auto.undoName(tripId)) + '</button>' : '');
    h += '<div data-cstrip="' + tripId + '"></div>'; let rows = [];
    if (day === 0) {
      if (wait.some((s) => D.located(s.data))) h += '<button class="vbtn soft" id="wmap">' + icon('map', 20) + '在地圖上看</button>';
      h += '<p class="cap">還沒排進哪一天的地方。</p>' + (wait.length ? wait.map((s) => '<div class="vcard pad wt"><b>' + esc(s.data.name) + '</b><span class="tgs">' + (DD.unsure(s.data) ? '<span class="vt amber">位置待確認</span>' : '') + (s.data.must ? '<span class="vt must">必去</span>' : '') + '<span class="vt">' + esc(window.TH_TAX.catOf(s.data.cat, s.data.name)) + '</span>' + (s.data.area ? '<span class="vt">' + esc(s.data.area) + '</span>' : '') + '</span>' + (o.edit ? '<div class="btw"><select data-mv="' + s.id + '" aria-label="排到哪天"><option value="">排到哪天</option>' + dayOpts(0) + '</select><button class="icb s" data-rm="' + s.id + '" aria-label="移除">' + icon('trash-2', 20) + '</button></div>' : '') + '</div>').join('') : '<div class="vcard pad mid"><p class="cap">都排好了</p></div>');
    } else {
      const lim = DD.limitOf(o, rt), dt = date ? new Date(date + 'T00:00:00') : null;
      const LK = TH.look.day(o, day), away = rt.rows.reduce((m, r) => m + (r.leg ? r.leg.min : 0), 0) + (rt.back ? rt.back.min : 0), nt = DD.nights(o, day), hm = (m) => (m >= 60 ? Math.floor(m / 60) + ' 小時' + (m % 60 ? ' ' + (m % 60) + ' 分' : '') : m + ' 分');
      h += '<div class="hero dayh"><img src="' + LK.img + '" alt=""><div class="ht"><span class="hp">Day ' + day + '</span>' + (o.edit ? '<button class="hp" id="split">' + icon('git-branch', 16) + '分開走</button>' : '') + '</div><div class="hb"><div class="l">' + (dt ? (dt.getMonth() + 1) + ' 月 ' + dt.getDate() + ' 日 星期' + '日一二三四五六'[dt.getDay()] : '第 ' + day + ' 天') + (tracks.length ? '，分開走' : '') + '<h1 class="serif">' + esc(LK.title) + '</h1></div></div></div>' + DD.routeSeg(o, dy, rt);
      if (rt.rows.length) h += '<div class="vcard ds"><div class="st3">' + (o.edit && o.d.stage !== 'review' ? '<button id="tms"><small>出門到結束' + icon('pencil', 13) + '</small><b>' + D.T(rt.start) + '–' + D.T(rt.end) + '</b></button>' : '<div><small>出門到結束</small><b>' + D.T(rt.start) + '–' + D.T(rt.end) + '</b></div>') + '<div><small>走路</small><b class="' + (rt.steps > lim ? 'bad' : '') + '">' + rt.steps.toLocaleString() + ' 步</b></div><div><small>路上時間</small><b>' + hm(Math.round(away)) + '</b></div></div>' + TH.look.map(rt.rows, DD.ends(o, day)) + (nt ? '<div class="nite">' + icon('hotel', 18) + '<span>今晚住 <b>' + esc(nt.name || '') + '</b></span></div>' : '') + '</div>';
      o.ins = o.edit && o.d.stage !== 'review'; if (o.edit && rt.rows.length) h += '<button class="vbtn soft" id="edit">' + icon('arrow-up-down', 20) + '調整順序、加減行程</button>';
      h += DD.timeline(o, dy, rt, st.open, (r) => {
        const s = r.s, x = s.data, i = rt.rows.indexOf(r), pv = i ? rt.rows[i - 1].s.data : DD.startBase(o, day), tk = o.bookings.filter((b) => b.data.ref === s.id), dw = (x.pid && o.dw[x.pid]) || x.dwell;
        const stays = DD.STAYS.some((q) => q[0] === +x.stay) ? DD.STAYS : DD.STAYS.concat([[+x.stay || 0, DD.stayTxt(x.stay)]]);
        return DD.reportHTML(o, s) + (DD.unsure(x) && (o.d.stage !== 'review' || D.located(x)) ? '<div class="note amber sm">' + icon('map-pin', 18) + '<span><b>' + (D.located(x) ? '可能不是正確的地點' : '還沒定位，算不出交通時間') + '</b>' + (x.geoWhy ? '<br><small>' + esc([].concat(x.geoWhy).join('；')) + '</small>' : '') + '</span>' + (o.edit ? '<button data-fix="' + s.id + '">確認位置</button>' : '') + '</div>' : '') +
          DD.hoursP(s, date) + TH.plan.crowdHTML(dw, o.d, day, r.arrive, r.leave) +
          (o.edit ? '<div class="set"><label><span>停留</span><select data-stay="' + s.id + '">' + stays.map((q) => '<option value="' + q[0] + '"' + (q[0] === +x.stay ? ' selected' : '') + '>' + q[1] + '</option>').join('') + '</select></label><label><span>約好幾點到</span><span class="tmi"><input type="time" data-at="' + s.id + '" value="' + esc(x.arrive || '') + '">' + (x.arrive ? '<button data-atx="' + s.id + '" aria-label="改回自動">' + icon('x', 18) + '</button>' : '') + '</span></label>' +
            (tracks.length ? '<label><span>誰去</span><select data-tr="' + s.id + '"><option value="">大家一起</option>' + tracks.map((q) => '<option value="' + q.id + '"' + (q.id === x.track ? ' selected' : '') + '>' + esc(q.data.name) + '</option>').join('') + '</select></label>' : '') +
            '<label><span>移到</span><select data-mv="' + s.id + '"><option value="">Day ' + day + '</option>' + dayOpts(day) + '<option value="0">待排</option></select></label></div>' +
            '<div class="vchips"><button data-tg="must" data-id="' + s.id + '" aria-pressed="' + !!x.must + '">必去</button><button data-tg="needBook" data-id="' + s.id + '" aria-pressed="' + !!x.needBook + '">要預約或買票</button><button data-lg="' + s.id + '">填班次</button><button data-rm="' + s.id + '">' + icon('trash-2', 16) + '刪除</button></div>' : '') +
          tk.map((b) => '<button class="lnb" data-tk="' + b.id + '">' + icon('ticket', 18) + esc(b.data.name) + icon('chevron-right', 18) + '</button>').join('') +
          '<div class="act3"><a target="_blank" rel="noopener" href="' + esc(DD.nav(x, pv, DD.isWalk(r.leg))) + '">' + icon('navigation', 20) + '導航</a><button data-gr="' + s.id + '">' + icon('star', 20) + '評論</button><button data-rp="' + s.id + '">' + icon('flag', 20) + '回報</button>' +
          (o.edit ? '<button data-food="' + s.id + '">' + icon('utensils', 20) + '附近找店</button><button data-ntk="' + s.id + '">' + icon('ticket', 20) + '加票券</button><button data-ed="' + i + '">' + icon('arrow-up-down', 20) + '調整順序</button><button data-pic="' + s.id + '">' + icon('image', 20) + '換插圖</button>' : '') + '</div>';
      });
      if (!rt.rows.length) h += '<div class="vcard pad mid"><p class="cap">這天還沒有安排</p></div>';
    }
    if (o.edit) h += (day > 0 && rt.rows.length ? (o.d.stage === 'review' ? '<button class="vbtn ghost" id="add">' + icon('plus', 20) + '加景點</button>' : '<button class="vbtn soft" id="more1">' + icon('plus', 20) + '加行程</button>') : '<button class="vbtn ghost" id="add">' + icon('plus', 20) + '加景點</button>');

    if (day > 0 && rt.rows.length) {
      const limits = {}; dy.routes.forEach((r) => (limits[r.id] = DD.limitOf(o, r)));
      const mine = date ? window.TH_CHECKS.run(D.forChecks(dy, { date, limits, breakfast: o.d.stage !== 'review' && !(day === 1 && !DD.ends(o, 1).start), mealOff: TH.auto.mealOff(o, day), booked: (id) => DD.booked(o, id), hub: (s) => /move|hotel/.test(TH.look.kind(s.data)), open: (s, at) => (/move|hotel/.test(TH.look.kind(s.data)) || !D.located(s.data) || window.TH_TAX.isFest(s.data.name) || (s.data.meal && !s.data.gid) ? false : DD.openOf(o, s, date, at)) })).filter((c) => c.route === rt.name) : [];
      rt.rows.forEach((r) => { if (window.TH_TAX.isFest(r.s.data.name)) mine.unshift({ level: '提醒', title: '這是活動，要確認日期', stop: r.s.data.name, detail: '不是這幾天就不會有', id: r.s.id }); });
      if (o.d.stage !== 'review') mine.unshift(...DD.tripCheck(o).filter((c) => c.day === day));
      const late = mine.filter((c) => c.title === '會合會遲到').map((c) => c.stop), g = {};
      mine.forEach((c) => { if (c.title === '趕不上' && late.includes(c.stop)) return; if (c.title === '會合會遲到') c.id = (rt.rows.find((r) => r.s.data.name === c.stop) || { s: {} }).s.id; (g[c.title] = g[c.title] || { level: c.level, title: c.title, list: [] }).list.push(c); });
      if (o.edit && o.d.stage !== 'review') TH.fill.thin(o, day, rt).forEach((x) => (g['thin' + x.half] = { level: '提醒', title: x.half + '有點空', fill: 1, list: [{ detail: x.why }] }));
      if (o.edit && o.d.stage !== 'review' && TH.fill.low(o, day, rt)) g.low = { level: '提醒', title: '步數偏少', fill: 1, low: 1, list: [{ detail: '約 ' + rt.steps.toLocaleString() + ' 步，下限 ' + Number(o.stepMin).toLocaleString() + '。可以在兩站中間多排幾個地方' }] };
      rows = Object.values(g); const nh = g['沒有營業時間資料'], bad = rows.filter((x) => x.level === '錯誤').length, tip = rows.filter((x) => x.level === '提醒').length;
      h += '<section class="vcard pad ck"><div class="ckh"><span class="bx">' + icon('shield-check', 22) + '</span><span class="grow"><h2>檢查小幫手</h2><small>' + (!date ? '旅程填了日期才能檢查' : !rows.length ? '沒有發現問題' : [bad && bad + ' 個問題', tip && tip + ' 個提醒', nh && nh.list.length + ' 個地方還沒查營業時間'].filter(Boolean).join('、')) + '</small></span></div>' +
        rows.map((x, i) => '<div class="ckr"><span class="grow"><b>' + (x.level === '錯誤' ? icon('triangle-alert', 17) : '') + esc(x.title === '沒有營業時間資料' ? '營業時間還沒查' : x.title) + '</b><small>' + esc(x.list.length > 1 || x.title === '沒有營業時間資料' ? x.list.map((c) => c.stop).filter(Boolean).join('、') : [x.list[0].stop, x.list[0].detail + (x.title === '步數超過上限' ? '，移一個到別天，或改搭車' : '')].filter(Boolean).join('：')) + '</small></span>' + (/^(步數超過上限|跟前一天接不起來)$/.test(x.title) ? '' : '<button data-ck="' + i + '">' + (x.low ? '找地方' : x.fill ? '幫我挑' : x.title === '沒有營業時間資料' ? '現在查' : /沒排/.test(x.title) ? '找餐廳' : x.title === '還沒預約或買票' ? '加票券' : /^(前面空了很久|有一段空檔|太早結束|玩的時間偏少)$/.test(x.title) ? '加景點' : /^(沒有設定住宿|同一晚有兩間住宿|住宿天數不平均)$/.test(x.title) ? '設定住宿' : x.title === '沒寫怎麼過去' ? '填班次' : x.list[0].bus ? '查公車' : /飛機|航班/.test(x.title) ? '填航班' : '看這站') + '</button>') + (/^沒排/.test(x.title) ? '<button data-nomeal="' + x.title.slice(2) + '">不用排</button>' : '') + '</div>').join('') + '</section>';
    }
    h += '<div class="foot"><button id="tod">看今天頁</button><button data-allnt>這趟的筆記' + (o.notes.length ? ' ' + o.notes.length : '') + '</button>' + (o.edit ? '<button id="redo">重新引導</button><button id="hotel">' + (o.base ? '換住宿' : '設定住宿') + '</button>' : '') + (day > 0 && rt.rows.length && DD.startBase(o, day) && DD.nights(o, day) && o.edit ? '<button id="rt">查真實交通時間</button>' : '') + '</div><p class="cap">' + (rt.real && day ? '走路時間來自 Google 路線。' : '交通時間是用距離估的。') + '日本的電車班次請按「導航」看。</p></div>';
    view.innerHTML = h;

    /* ---------- 操作 ---------- */
    const rm = view.querySelector('.rmap'); if (rm) { view.querySelector('.rmo').onclick = () => TH.tmap.trip(o, day); TH.tmap.mini(rm, TH.tmap.groupsOf(o).find((g) => g.day === day)); }
    if (o.d.stage !== 'review') TH.cost.strip(view.querySelector('[data-cstrip]'), tripId);
    const on = (q, f, ev) => view.querySelectorAll(q).forEach((b) => (b[ev || 'onclick'] = () => f(b)));
    const mealOf = (s) => { const r = rt && rt.rows.find((q) => q.s.id === s.id); return r ? TH.auto.mealOf(s.data, r.arrive) : ''; };
    const edit = (opt) => TH.edit.open(o, day, tracks.length ? rt.id : '', again, opt), seen = () => (day > 0 && rt ? TH.edit.watch(o, day, tracks.length ? rt.id : '', again) : async () => {});
    on('[data-pic]', async (b) => { try { if (!TH.artPick) await new Promise((ok, no) => { const e = document.createElement('script'); e.src = 'js/modules/artpick.js'; e.onload = ok; e.onerror = no; document.head.append(e); }); TH.artPick(stop(b.dataset.pic), again); } catch (e) { TH.toast('連上網路再試一次'); } });
    on('[data-ins]', (b) => edit({ insert: +b.dataset.ins })); on('[data-ed]', () => edit());
    const move = async (s, to) => { const w = seen(); if (to !== s.data.day && s.data.day) await TH.auto.skipMeal(o, s.data.day, mealOf(s)); const p = { day: to, order: to ? nextOrder(to) : 0, track: '' }; if (s.data.arrive && to !== s.data.day) p.arrive = ''; await save(s, p); st.open = ''; await again(); w(s.data.name + (to ? ' 移到 Day ' + to : ' 放回待排')); TH.toast(to ? '已移到 Day ' + to : '已放回待排'); };
    on('[data-go]', (b) => TH.go(b.dataset.go)); on('[data-day]', (b) => { st.day = +b.dataset.day; st.open = ''; st.route = ''; again(); }); DD.bindTimeline(view, st, again); DD.bindNotes(view, o); on('[data-allnt]', () => DD.noteKit((T) => T.all(o)));
    on('[data-stay]', async (b) => { const w = seen(); await save(stop(b.dataset.stay), { stay: +b.value, stayLocked: true }); await again(); w('停留時間改好了'); }, 'onchange');
    on('[data-at]', async (b) => { if (b.value === (stop(b.dataset.at).data.arrive || '')) return; await save(stop(b.dataset.at), { arrive: b.value }); again(); }, 'onblur');
    on('[data-atx]', async (b) => { await save(stop(b.dataset.atx), { arrive: '' }); again(); });
    on('[data-tr]', async (b) => { await save(stop(b.dataset.tr), { track: b.value }); again(); }, 'onchange');
    on('[data-mv]', (b) => { if (b.value !== '') move(stop(b.dataset.mv), +b.value); }, 'onchange');
    on('[data-rm]', async (b) => { const s = stop(b.dataset.rm); if (!confirm('從這趟移除「' + s.data.name + '」？')) return; const m = mealOf(s), w = seen(); await TH.docs.remove(s.id); await TH.auto.skipMeal(o, s.data.day, m); await again(); w('已移除 ' + s.data.name); if (m) TH.toast('這天的' + m + '不會再自動補', 3000); });
    on('[data-tg]', async (b) => { const s = stop(b.dataset.id), k = b.dataset.tg; await save(s, { [k]: !s.data[k] }); again(); });
    on('[data-lg]', (b) => { const s = stop(b.dataset.lg), k = rt.rows.findIndex((r) => r.s.id === s.id); TH.stays.leg(o, s, k > 0 ? rt.rows[k - 1].s.data : DD.startBase(o, day), again); });
    on('[data-gr]', (b) => { const s = stop(b.dataset.gr); TH.gplace(s.data, o.edit ? (gid) => save(s, { gid }) : null); });
    on('[data-rp]', (b) => DD.report(o, stop(b.dataset.rp))); on('[data-tk]', (b) => DD.ticketView(o, o.bookings.find((x) => x.id === b.dataset.tk)));
    const newTk = (s) => DD.ticketEdit(o, null, { name: s.data.name, ref: s.id, useDate: date, useTime: s.data.arrive || '', type: /餐/.test(s.data.cat || s.data.name) ? '餐廳訂位' : '門票' });
    on('[data-ntk]', (b) => newTk(stop(b.dataset.ntk)));
    const food = (s) => { if (!D.located(s.data)) return TH.toast('這站還沒定位'); TH.plan.findFood(tripId, day, s.data, dayList(day), s.id, s.data.track || rt.id); };
    on('[data-food]', (b) => food(stop(b.dataset.food))); on('[data-fix]', (b) => fixGeo(o, stop(b.dataset.fix), again));
    on('[data-ck]', async (b) => {
      const x = rows[+b.dataset.ck], c = x.list[0], s = stop(c.id); if (x.fill) return TH.fill.open(o, day, rt, again);
      if (c.bus) { const k = rt.rows.findIndex((r) => r.s.id === c.id), me = s.data; return void window.open(c.bus === 2 ? DD.nav(DD.nights(o, day), me) : DD.nav(me, k > 0 ? rt.rows[k - 1].s.data : DD.startBase(o, day)), '_blank', 'noopener'); }
      if (x.title === '沒有營業時間資料') {
        b.disabled = true; b.textContent = '查詢中';
        try { const r = await DD.checkHours(o, rt.rows.filter((q) => x.list.some((y) => y.id === q.s.id)), date); TH.toast('查好 ' + r.ok + ' 個' + (r.miss ? '，' + r.miss + ' 個 Google 上找不到，請看官網' : ''), 3500); } catch (e) { TH.toast('查詢失敗：' + e.message, 3500); }
        return again();
      }
      if (x.title === '沒排早餐') { const b0 = DD.startBase(o, day); for (const q of dayList(day)) await save(q, { order: q.data.order + 1 }); await TH.docs.save('stop', { name: '早餐', cat: '餐廳', meal: '早餐', stay: 40, lat: D.located(b0) ? b0.lat : null, lng: D.located(b0) ? b0.lng : null, geoLevel: '精準', note: '隨意吃，不一定要餐廳', day, order: 1 }, { trip: tripId }); return again(); }
      if (/沒排/.test(x.title)) { const at = /午餐/.test(x.title) ? 720 : 1080, near = rt.rows.filter((r) => D.located(r.s.data)).sort((p, q) => Math.abs(p.leave - at) - Math.abs(q.leave - at))[0]; return near ? food(near.s) : TH.toast('先幫景點定位'); }
      if (x.title === '還沒預約或買票') return newTk(s);
      if (x.title === '沒有設定住宿') return TH.go('#/plan/' + tripId + ((o.d.plan && (o.d.plan.bases || []).length) || o.base ? '/stays' : '/wizard/3')); if (/^(同一晚有兩間住宿|住宿天數不平均)$/.test(x.title)) return TH.go('#/plan/' + tripId + '/stays');
      if (/飛機|航班/.test(x.title)) return TH.flight.open(o, again);
      if (x.title === '沒寫怎麼過去') { const k = rt.rows.findIndex((r) => r.s.id === c.id); return TH.stays.leg(o, s, k > 0 ? rt.rows[k - 1].s.data : DD.startBase(o, day), again); }
      if (/^(太早結束|玩的時間偏少)$/.test(x.title)) return addStop(o, day, tracks.length ? rt.id : '', again);
      if (/^(前面空了很久|有一段空檔)$/.test(x.title)) return addStop(o, day, tracks.length ? rt.id : '', again, s);
      const id = c.id || (rt.rows[rt.rows.length - 1] || { s: {} }).s.id; st.open = id; await again(); const el = document.getElementById('c_' + id); if (el) el.scrollIntoView({ block: 'center' });
    });
    const click = (id, f) => { const b = view.querySelector('#' + id); if (b) b.onclick = () => f(b); };
    /* 以前這裡有四個長得很像的按鈕，合成一個，按了再選（使用者 12/27） */
    click('more1', () => {
      const M = [['fitin', 'sparkles', '收藏排進來', '自動找哪一天最順路，放不下就給建議', () => { TH.sheet.close(); TH.go('#/plan/' + tripId + '/fit'); }], ['add', 'map-pin', '景點', '從待排、收藏挑，或打名稱找', () => addStop(o, day, tracks.length ? rt.id : '', again)], ['tea', 'coffee', '休息站', '附近評價好的咖啡、甜點', () => TH.fill.tea(o, day, rt, again, 'eat')], ['buy', 'gift', '順路購物', '商店街、當地名產', () => TH.fill.tea(o, day, rt, again, 'shop')], ['fill', 'sparkles', '不知道加什麼，幫我挑', '看哪裡有空檔，列建議給你勾', () => TH.fill.open(o, day, rt, again)]];
      const c = TH.sheet.open('<div class="v2"><h1 class="serif">加到 Day ' + day + '</h1><div class="vcard rows">' + M.map((m) => '<button class="tk" id="' + m[0] + '"><span class="bx">' + icon(m[1], 22) + '</span><span class="grow"><b>' + m[2] + '</b><small>' + m[3] + '</small></span>' + icon('chevron-right', 20) + '</button>').join('') + '</div></div>');
      M.forEach((m) => { TH.$('#' + m[0], c).onclick = m[4]; });
    });
    on('[data-more]', async (b) => { const s = stop(b.dataset.more), q = s.data.more[+b.dataset.q]; b.disabled = true; await TH.fill.put(o, day, s.id, q); TH.toast('已加入 ' + q.name); again(); });
    on('[data-nomeal]', async (b) => { await TH.auto.skipMeal(o, day, b.dataset.nomeal); again(); });
    click('wmap', () => TH.tmap.trip(o, -1)); click('auto_go', () => TH.go('#/plan/' + tripId + '/auto')); click('edit', () => edit()); click('tms', () => TH.auto.times(o, day, rt, again));
    click('auto_undo', async () => { if (!confirm('行程會回到這次重排之前的樣子。之後你自己新加的站會留著。確定？')) return; await TH.auto.undo(tripId); again(); TH.toast('已經回到之前'); });
    click('add', () => addStop(o, day, tracks.length ? rt.id : '', again)); click('tod', () => TH.go('#/today/' + tripId)); click('split', () => splitSheet(o, day, tracks, again));
    click('redo', () => confirm('重新引導會重排整趟。必去、約好時間、分開走和有票券的站會留著，其他會清掉重排。要繼續嗎？') && TH.go('#/plan/' + tripId + '/wizard/1')); click('hotel', () => TH.go('#/plan/' + tripId + (o.base || (o.d.plan && (o.d.plan.bases || []).length) ? '/stays' : '/wizard/3')));
    click('rt', async (b) => {
      const L = rt.rows.map((r) => r.s), sb = DD.startBase(o, day), eb = DD.nights(o, day), pts = [sb].concat(L.map((s) => s.data), [eb]); if (pts.some((p) => !D.located(p))) return TH.toast('有景點還沒定位');
      b.disabled = true; b.textContent = '查詢中';
      try {
        const ll = (p) => ({ lat: +p.lat, lng: +p.lng }), r = await TH.api('routes.legs', { legs: pts.slice(0, -1).map((p, i) => ({ from: ll(p), to: ll(pts[i + 1]) })) }), mk = (i) => (r.legs[i] ? Object.assign({ k: TH.plan.legKey(pts[i], pts[i + 1]), at: TH.now() }, r.legs[i]) : null);
        for (let i = 0; i < L.length; i++) await save(L[i], i === L.length - 1 ? { rt: mk(i), rtBack: mk(i + 1) } : { rt: mk(i) });
        TH.toast('已更新交通時間');
      } catch (e) { TH.toast('查詢失敗：' + e.message, 3500); }
      again();
    });
    const cur = view.querySelector('.dtabs [aria-pressed=true]'); if (cur) cur.parentNode.scrollLeft = cur.offsetLeft - 120;
  };

  /* ---------- 加景點：待排 → 收藏 → 用名稱找 ---------- */
  function addStop(o, day, track, done, before) {
    const used = new Set(o.stops.map((s) => s.data.pid).filter(Boolean)), names = new Set(o.stops.map((s) => s.data.name)), city = String(o.d.city || '');
    const near = (p) => (p.data.city && city.includes(p.data.city.replace(/[市区區]$/, '')) ? 0 : 1);
    const wait = day ? o.stops.filter((s) => !s.data.day) : [], fav = o.places.filter((p) => !used.has(p.id) && !names.has(p.data.name)).sort((a, b) => near(a) - near(b));
    const card = TH.sheet.open('<div class="v2"><h1 class="serif">加景點</h1><p class="cap">' + (day ? '加到 Day ' + day : '加到待排') + (track ? '，' + esc((o.tracks.find((t) => t.id === track) || { data: {} }).data.name) : '') + '</p><label class="f"><input type="text" id="a_q" placeholder="搜尋收藏，或輸入新地點"></label><div id="a_l"></div></div>');
    const box = TH.$('#a_l', card), inp = TH.$('#a_q', card); let found = [];
    const put = async (data, id) => {
      const list = o.stops.filter((s) => s.data.day === day).sort((a, b) => a.data.order - b.data.order), order = Math.max(0, ...list.map((s) => s.data.order || 0)) + 1;
      const doc = await TH.docs.save('stop', Object.assign({}, data, { day, order, track }), { id, trip: o.id });
      if (before) { const ids = list.map((s) => s.id).filter((x) => x !== doc.id); ids.splice(ids.indexOf(before.id), 0, doc.id); for (let k = 0; k < ids.length; k++) { const s = await TH.docs.get(ids[k]); if (s.data.order !== k + 1) await TH.docs.patch(s.id, { order: k + 1 }); } }
      TH.sheet.close(); TH.toast('已加入'); done();
    };
    const row = (k, i, a, b) => '<button class="tk" data-k="' + k + '" data-i="' + i + '"><span class="grow"><b>' + esc(a) + '</b><small>' + esc(b) + '</small></span>' + icon('plus', 20) + '</button>';
    const draw = () => {
      const q = inp.value.trim().toLowerCase(), ok = (x) => !q || [x.name, x.ja, x.city, x.area].some((v) => String(v || '').toLowerCase().includes(q)), L = [['待排', 'w', wait], ['收藏', 'f', fav]];
      box.innerHTML = L.map(([t, k, l]) => { const h = l.map((s, i) => (ok(s.data) ? row(k, i, s.data.name, [s.data.city || s.data.area, window.TH_TAX.catOf(s.data.type || s.data.cat, s.data.name)].filter(Boolean).join('，')) : '')).join(''); return h ? '<h2 class="sec">' + t + '</h2><div class="vcard rows">' + h + '</div>' : ''; }).join('') +
        (found.length ? '<h2 class="sec">地圖上找到的</h2><div class="vcard rows">' + found.map((g, i) => row('g', i, g.name || inp.value, g.label)).join('') + '</div>' : '') + (q ? '<button class="vbtn soft" id="a_g">' + icon('map-pin', 20) + '在地圖上找「' + esc(inp.value.trim()) + '」</button><button class="vbtn ghost" id="a_n">先加名稱，之後再定位</button>' : '');
      const g = TH.$('#a_g', box), n = TH.$('#a_n', box);
      if (g) g.onclick = async () => { g.disabled = true; g.textContent = '查詢中'; try { found = await TH.geoSearch(inp.value.trim()); if (!found.length) TH.toast('找不到，換個寫法試試'); } catch (e) { TH.toast('查詢失敗：' + e.message); } draw(); };
      if (n) n.onclick = () => put({ name: inp.value.trim(), cat: '其他', stay: 60, geoLevel: '未定位' });
    };
    inp.oninput = () => { found = []; draw(); }; draw();
    box.onclick = (e) => {
      const b = e.target.closest('[data-k]'); if (!b) return; const i = +b.dataset.i;
      if (b.dataset.k === 'w') return put(wait[i].data, wait[i].id);
      if (b.dataset.k === 'g') { const g = found[i], name = g.name || inp.value.trim(), c = window.TH_TAX.catOf('景點', name); return put({ name, cat: c, stay: window.TH_TAX.stay(c), lat: g.lat, lng: g.lng, area: g.city, geoLevel: '精準', geoSrc: 'osm' }); }
      const p = fav[i], x = p.data, c = x.type || '景點'; put({ name: x.name, ja: x.ja || '', cat: c, stay: TH.dwellStay(x.dwell) || window.TH_TAX.stay(window.TH_TAX.catOf(c, x.name)), lat: x.lat, lng: x.lng, area: x.city || x.area || '', gid: x.gid || '', wd: x.wd || null, pid: p.id, geoLevel: x.geoLevel || '', geoWhy: x.geoWhy || '' });
    };
  }

  /* ---------- 確認位置 ---------- */
  function fixGeo(o, s, done) {
    const x = s.data, card = TH.sheet.open('<div class="v2"><h1 class="serif">' + esc(x.name) + '</h1><p class="cap">' + esc([].concat(x.geoWhy || '選正確的位置').join('；')) + '</p>' + (D.located(x) ? '<a class="vbtn soft" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + x.lat + ',' + x.lng + (x.gid ? '&query_place_id=' + encodeURIComponent(x.gid) : '') + '">' + icon('map', 20) + '看目前存的位置</a><button class="vbtn main" id="g_ok">位置是對的</button>' : '') + '<label class="f"><span>用別的名稱找</span><input type="text" id="g_q" value="' + esc(x.ja || x.name) + '"></label><button class="vbtn soft" id="g_go">' + icon('map-pin', 20) + '在地圖上找</button><div id="g_l"></div></div>');
    const put = async (p) => { await TH.docs.patch(s.id, p); TH.sheet.close(); TH.toast('位置已確認'); done(); };
    const ok = TH.$('#g_ok', card); if (ok) ok.onclick = async () => { const pl = x.pid && (await TH.docs.get(x.pid)); if (pl && !pl.deleted) await TH.docs.patch(pl.id, { geoLevel: '精準', geoSrc: '手動', geoWhy: '' }); put({ geoLevel: '精準', geoSrc: '手動', geoWhy: '' }); };
    TH.$('#g_go', card).onclick = async () => { const l = TH.$('#g_l', card); l.innerHTML = '<p class="cap">查詢中</p>'; try { const r = await TH.geoSearch(TH.$('#g_q', card).value.trim()); l.innerHTML = r.length ? '<div class="vcard rows">' + r.map((g, i) => '<button class="tk" data-i="' + i + '"><span class="grow"><b>' + esc(g.name || '這裡') + '</b><small>' + esc(g.label) + '</small></span></button>').join('') + '</div>' : '<p class="cap">找不到，換個寫法試試</p>'; l.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { const g = r[+b.dataset.i]; put({ lat: g.lat, lng: g.lng, gid: '', rt: null, geoLevel: '精準', geoSrc: '手動', geoWhy: '' }); })); } catch (e) { l.innerHTML = '<p class="cap">查詢失敗：' + esc(e.message) + '</p>'; } };
  }

  /* ---------- 分開走 ---------- */
  function splitSheet(o, day, tracks, done) {
    const rows = tracks.length ? tracks.map((t) => ({ id: t.id, name: t.data.name, m: (t.data.members || []).slice() })) : [{ name: 'A 路線', m: o.members.map((m) => m.id) }, { name: 'B 路線', m: [] }], drop = [];
    const card = TH.sheet.open('<div class="v2"><h1 class="serif">分開走</h1><p class="cap">Day ' + day + '，點名字換路線。一個人只在一條路線。</p><div id="s_l"></div><button class="vbtn ghost" id="s_a">' + icon('plus', 20) + '再加一條</button><button class="vbtn main" id="s_ok">儲存</button>' + (tracks.length ? '<button class="vbtn ghost bad" id="s_x">改回大家一起</button>' : '') + '</div>'), box = TH.$('#s_l', card);
    const draw = () => { box.innerHTML = rows.map((r, i) => '<div class="vcard pad"><div class="btw"><input type="text" data-n="' + i + '" value="' + esc(r.name) + '" aria-label="路線名稱">' + (rows.length > 2 ? '<button class="icb s" data-d="' + i + '" aria-label="刪除路線">' + icon('trash-2', 20) + '</button>' : '') + '</div><div class="vchips">' + o.members.map((m) => '<button type="button" data-r="' + i + '" data-m="' + m.id + '" aria-pressed="' + r.m.includes(m.id) + '">' + esc(m.data.name) + '</button>').join('') + '</div></div>').join(''); };
    draw();
    box.oninput = (e) => { if (e.target.dataset.n) rows[+e.target.dataset.n].name = e.target.value; };
    box.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.d) { const r = rows.splice(+b.dataset.d, 1)[0]; if (r.id) drop.push(r.id); rows[0].m = rows[0].m.concat(r.m); } else rows.forEach((r, i) => { r.m = r.m.filter((x) => x !== b.dataset.m); if (i === +b.dataset.r) r.m.push(b.dataset.m); }); draw(); };
    TH.$('#s_a', card).onclick = () => { rows.push({ name: 'ABCDEFGH'[rows.length] + ' 路線', m: [] }); draw(); };
    const toShared = async (ids) => { for (const s of o.stops) if (ids.includes(s.data.track)) await TH.docs.patch(s.id, { track: '' }); for (const id of ids) await TH.docs.remove(id); };
    TH.$('#s_ok', card).onclick = async () => {
      if (rows.some((r) => !r.name.trim())) return TH.toast('請填路線名稱');
      await toShared(drop); for (const r of rows) { const tk = o.tracks.find((t) => t.id === r.id); await TH.docs.saveForm('track', tk, Object.assign({}, tk && tk.data, { day, order: rows.indexOf(r) + 1, name: r.name.trim(), members: r.m }), { id: r.id, trip: o.id }); }
      TH.sheet.close(); done(); if (!tracks.length) TH.toast('展開行程卡，選「誰去」就能分開', 3500);
    };
    const x = TH.$('#s_x', card); if (x) x.onclick = async () => { if (!confirm('兩邊的行程會合併成一條，確定？')) return; await toShared(tracks.map((t) => t.id)); TH.sheet.close(); done(); };
  }
})();
