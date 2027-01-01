/* 今天頁、排行程共用：讀一天的資料、畫時間軸、票券、回報 */
(function () {
  'use strict';
  const { esc, icon } = TH, D = window.TH_DAY;
  const DD = (TH.dd = {});
  const STAYS = [[30, '30 分'], [45, '45 分'], [60, '1 小時'], [90, '90 分'], [120, '2 小時'], [150, '150 分'], [180, '3 小時'], [240, '4 小時'], [300, '半天'], [420, '整天']];
  DD.STAYS = STAYS;
  DD.stayTxt = (m) => { m = Number(m) || 0; const f = STAYS.find((s) => s[0] === m); return f ? f[1] : m >= 60 ? (m % 60 ? Math.floor(m / 60) + ' 小時 ' + (m % 60) + ' 分' : m / 60 + ' 小時') : m + ' 分'; };
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  DD.today = () => iso(new Date());
  DD.dateIso = (t, i) => { if (!t.start) return ''; const d = new Date(t.start + 'T00:00:00'); d.setDate(d.getDate() + i - 1); return iso(d); };
  DD.dayOfDate = (t, s) => (t.start && s ? Math.round((new Date(s) - new Date(t.start)) / 864e5) + 1 : 0);
  DD.canEdit = async () => (await TH.settings.get('role')) !== 'viewer';

  /** 讀整趟資料 */
  DD.load = async function (tripId) {
    const t = await TH.docs.get(tripId); if (!t || t.deleted) return null;
    const get = (k) => TH.docs.list(k, { trip: tripId, asc: true });
    const [stops, tracks, members, bookings, reports, todos, places, notes, mineAll, coupons] = await Promise.all([get('stop'), get('track'), get('member'), get('booking'), get('report'), get('todo'), TH.docs.list('place'), get('note'), get('mine'), get('coupon')]);
    tracks.sort((a, b) => (a.data.order || 0) - (b.data.order || 0));
    const st = await TH.settings.all(), p = st.role ? null : await TH.people.me(), pid = st.personId || (p ? p.id : '');
    const me = members.find((m) => pid && m.data.personId === pid) || null;
    const base = (t.data.plan && t.data.plan.base) || null, dw = {}; places.forEach((x) => { if (x.data.dwell) dw[x.id] = x.data.dwell; });
    return { t, d: t.data, id: tripId, n: TH.plan.dayCount(t.data), stops, tracks, members, bookings, reports, todos, places, notes, mine: mineAll.filter((b) => !b.priv || b.priv === 'owner' || b.priv === pid), coupons, me, base, dw, stepLimit: st.stepLimit || 18000, stepMin: st.stepMin == null ? 15000 : +st.stepMin, edit: st.role !== 'viewer' };
  };
  /* 每天的交通方式、租車還車（js/lib/ride.js） */
  const RD = window.TH_RIDE, RP = { km: (a, b) => TH.plan.km(a, b), est: (a, b) => TH.plan.leg(a, b), real: (a, b, rt) => TH.plan.realLeg(a, b, rt), same: (a, b, rt) => rt.k === TH.plan.legKey(a, b) };
  DD.ride = (o) => RD.resolve(o.stops, o.n, o.d.plan);
  /** 換飯店：trip.plan.bases = [{name, lat, lng, from, to}]，from～to 是「住第幾天晚上」。沒設就整趟同一間 */
  DD.nights = (o, d) => { const L = (o.d.plan && o.d.plan.bases) || []; return L.length ? L.find((b) => d >= b.from && d <= b.to) || null : o.base; };
  DD.startBase = (o, d) => DD.nights(o, ((o.d.plan && o.d.plan.bases) || []).length ? d - 1 : d);
  /** 一天的頭尾（畫面顯示用）。start、end＝住宿；swap＝今天換飯店；missing＝晚上沒有設定住宿。
   *  第一天從機場或車站開始、最後一天在機場結束的，不會畫成從飯店出發或回飯店 */
  DD.ends = (o, day) => {
    const L = o.stops.filter((s) => s.data.day === day).sort((a, b) => a.data.order - b.data.order), hub = (s) => !!s && TH.look.kind(s.data) === 'move', same = (a, b) => !!a && !!b && (a === b || a.name === b.name);
    const start = day === 1 && hub(L[0]) ? null : DD.startBase(o, day), end = day === o.n && (hub(L[L.length - 1]) || ((o.d.plan && o.d.plan.bases) || []).length) ? null : DD.nights(o, day), swap = !!(start && end && !same(start, end));
    return { start, end, swap, missing: !end && day < o.n && L.length > 0, last: day === o.n, drop: L.findIndex((s) => TH.look.kind(s.data) === 'hotel') };
  };
  DD.day = (o, day) => { const t = ((o.d.plan && o.d.plan.times) || {})[day]; return D.day(o.stops.filter((s) => s.data.day === day), o.tracks.filter((x) => x.data.day === day), DD.ends(o, day).start, RD.maker(RP, DD.ride(o), day, DD.startBase(o, day), (x) => TH.plan.insideOf(x)), DD.ends(o, day).end, t && t.start ? D.M(t.start) : null); };
  /** 整趟檢查（規則在 js/lib/tripcheck.js）。分開走時每條路線都查，同樣的只列一次 */
  DD.tripCheck = (o) => {
    const mk = (pick) => window.TH_TRIPCHECK.run({ n: o.n, bases: (o.d.plan && o.d.plan.bases) || [], days: Array.from({ length: o.n }, (_, i) => {
      const day = i + 1, e = DD.ends(o, day), all = DD.day(o, day).routes, rt = all[pick] || all[0];
      return { day, start: e.start, end: e.end, swap: e.swap, last: e.last, out: rt.start, home: rt.end, back: rt.back && { min: rt.back.min, set: !!(rt.back.real || rt.back.car) }, rows: rt.rows.map((r) => { const x = r.s.data; return { id: r.s.id, name: x.name, kind: TH.look.kind(x), lat: x.lat, lng: x.lng, arrive: r.arrive, leave: r.leave, eta: r.eta, bagOk: !!x.bagOk || x.meal === '早餐' || !!(r.leg && r.leg.car), plane: !!r.leg && TH.look.legIcon(r.leg) === 'plane', leg: r.leg && { min: r.leg.min, set: !!(r.leg.set || r.leg.real || r.leg.car) } }; }) };
    }) });
    const most = Math.max(1, ...Array.from({ length: o.n }, (_, i) => o.tracks.filter((t) => t.data.day === i + 1).length)), seen = {}, out = [];
    for (let k = 0; k < most; k++) mk(k).forEach((c) => { const key = [c.day, c.title, c.id].join('|'); if (!seen[key]) { seen[key] = 1; out.push(c); } });
    /* 時間夠不夠（js/lib/timecheck.js） */
    for (let k = 0; k < most; k++) window.TH_TIMECHECK.run(Array.from({ length: o.n }, (_, i) => { const all = DD.day(o, i + 1).routes, rt = all[k] || all[0]; return { day: i + 1, plan: o.d.stage !== 'review', back: rt.back && DD.isWalk(rt.back) && DD.ends(o, i + 1).end ? { name: DD.ends(o, i + 1).end.name, min: rt.back.min } : null, rows: rt.rows.map((r) => { const x = r.s.data; return { id: r.s.id, name: x.name, kind: TH.look.kind(x), arrive: r.arrive, leave: r.leave, eta: r.eta, fixed: r.fixed, note: x.note || '', more: (x.more || []).length, book: !!x.needBook || DD.booked(o, r.s.id), walk: DD.isWalk(r.leg), plane: !!r.leg && TH.look.legIcon(r.leg) === 'plane', leg: r.leg && { note: r.leg.note || '', set: !!r.leg.set, min: r.leg.min } }; }) }; })).forEach((c) => { const key = [c.day, c.title, c.id].join('|'); if (!seen[key]) { seen[key] = 1; out.push(c); } });
    if (TH.flight) out.push(...TH.flight.check(o));
    return out;
  };
  DD.limitOf = (o, r) => { const ms = r.members.length ? o.members.filter((m) => r.members.includes(m.id)) : o.members; const l = ms.map((m) => Number(m.data.stepLimit) || 0).filter(Boolean); return l.length ? Math.min(...l) : o.stepLimit; };
  /** 預設看自己那條路線 */
  DD.myRoute = (o, dy, want) => dy.routes.find((r) => r.id === want) || dy.routes.find((r) => o.me && r.members.includes(o.me.id)) || dy.routes[0];

  /* ---------- 票券：綁行程卡的跟著卡片換天；沒綁的看使用日期 ---------- */
  DD.ticketDay = (o, b) => { const s = b.data.ref && o.stops.find((x) => x.id === b.data.ref); return s ? s.data.day : DD.dayOfDate(o.d, b.data.useDate); };
  DD.ticketsOf = (o, day, route) => o.bookings.filter((b) => { if (DD.ticketDay(o, b) !== day) return false; const s = b.data.ref && o.stops.find((x) => x.id === b.data.ref); return !route || !s || !s.data.track || s.data.track === route.id; })
    .sort((a, b) => (a.data.useTime || '99').localeCompare(b.data.useTime || '99'));
  DD.booked = (o, id) => o.bookings.some((b) => b.data.ref === id);
  const ENTRY = { qr: ['掃 QR', ['打開票面，螢幕亮度調到最亮', 'QR 對準掃描的地方', '一個人掃一張']], paper: ['插紙本票', ['票插進閘門', '過去後記得拿回票', '出站還要再用一次']], ic: ['IC 卡加特急券', ['先拿 IC 卡感應閘門', '進站後，手機打開特急券', '找到車廂和座位']], swap: ['現場換票', ['帶護照和訂單編號', '到指定櫃台換票', '換好再進場']], show: ['出示畫面', ['打開票面給工作人員看']], other: ['其他', []] };
  const TYPES = ['門票', '餐廳訂位', '車票', '機票', '住宿', '其他'];

  /* 票面圖、收據：上傳後變成 priv:<編號>，看過或預先下載過就存在手機，沒網路也打得開 */
  DD.file = async function (b, ref) {
    if (/^data:/.test(ref)) return ref;
    const hit = await TH.meta.get('pf:' + ref); if (hit) return hit;
    const r = await TH.api('files.get', { id: b.id, ref }); await TH.meta.set('pf:' + ref, r.url); return r.url;
  };
  DD.prefetch = async function (o) {
    let miss = 0;
    for (const b of (o.edit ? o.bookings : []).concat(o.mine, o.coupons)) for (const ref of b.data.files || []) { try { await DD.file(b, ref); } catch (e) { miss++; } }
    return miss;
  };

  DD.ticketView = async function (o, b) {
    const x = b.data, e = ENTRY[x.entry], s = x.ref && o.stops.find((q) => q.id === x.ref), day = DD.ticketDay(o, b), steps = String(x.entryNote || '').split('\n').map((q) => q.trim()).filter(Boolean);
    const moved = x.useDate && s && s.data.day > 0 && DD.dateIso(o.d, s.data.day) !== x.useDate, who = o.members.filter((m) => (x.members || []).includes(m.id)).map((m) => m.data.name);
    const card = TH.sheet.open('<div class="v2"><span class="cap">' + esc([x.type, day > 0 ? TH.plan.dateOf(o.d, day) : x.useDate, x.useTime].filter(Boolean).join('　')) + '</span><h1 class="serif">' + esc(x.name) + '</h1>' +
      (moved ? '<div class="note amber">' + icon('triangle-alert', 22) + '<span><b>日期對不上</b><br>票券是 ' + esc(x.useDate.slice(5).replace('-', '/')) + '，行程已改到 ' + TH.plan.dateOf(o.d, s.data.day) + '。</span></div>' : '') +
      '<div id="tk_f" class="tkf">' + ((x.files || []).length ? '<p class="cap">讀取票面…</p>' : '') + '</div>' +
      '<section class="entry"><span>進站方式</span><h2>' + (e ? esc(e[0]) : '待確認') + '</h2>' + (steps.length ? steps : e ? e[1] : ['還沒填，看購票確認信或官網再填']).map((q, i) => '<div><b>' + (i + 1) + '</b><span>' + esc(q) + '</span></div>').join('') + (e && !steps.length ? '<small>這是一般步驟，實際以票券說明為準</small>' : '') + '</section>' +
      '<div class="vcard rows">' + (who.length ? '<div class="kv"><span class="cap">誰要用</span><b>' + who.map(esc).join('、') + '</b></div>' : '') + (x.cancelBy ? '<div class="kv"><span class="cap">免費取消到</span><b>' + esc(x.cancelBy.slice(5).replace('-', '/')) + (x.cancelKeep ? '，已決定保留' : '') + '</b></div>' : '') + (x.confirmCode ? '<div class="kv"><span class="cap">訂位代號</span><b>' + esc(x.confirmCode) + '</b></div>' : '') + (s ? '<div class="kv"><span class="cap">對應行程</span><b>' + esc(s.data.name) + '</b></div>' : '') + '</div>' +
      (o.edit && x.cancelBy && x.cancelKeep ? '<button class="vbtn ghost" id="tk_r">恢復取消提醒</button>' : '') + (o.edit ? '<button class="vbtn soft" id="tk_e">' + icon('pencil', 20) + '修改</button>' : '') + '</div>');
    const ed = TH.$('#tk_e', card); if (ed) ed.onclick = () => DD.ticketEdit(o, b);
    const rb = TH.$('#tk_r', card); if (rb) rb.onclick = async () => { await TH.docs.patch(b.id, { cancelKeep: false }); TH.sheet.close(); TH.toast('會再提醒取消期限'); TH.render(); };
    const box = TH.$('#tk_f', card); let h = '';
    for (const ref of x.files || []) { try { h += '<img src="' + esc(await DD.file(b, ref)) + '" alt="票面">'; } catch (err) { h += '<div class="note amber">' + icon('wifi-off', 22) + '<span>這張票面還沒存到手機，要有網路才看得到。</span></div>'; } }
    box.innerHTML = h;
  };

  DD.ticketEdit = function (o, b, preset) {
    const x = Object.assign({ type: '門票', entry: '', files: [] }, preset, b && b.data), files = (x.files || []).slice();
    const opt = (list, cur) => list.map((q) => '<option value="' + esc(q[0]) + '"' + (String(q[0]) === String(cur || '') ? ' selected' : '') + '>' + esc(q[1]) + '</option>').join('');
    const card = TH.sheet.open('<div class="v2"><h1 class="serif">' + (b ? '修改票券' : '加票券') + '</h1>' +
      '<label class="f"><span>名稱</span><input type="text" id="k_n" value="' + esc(x.name || '') + '" placeholder="例如 環球影城門票"></label>' +
      '<div class="grid2"><label class="f"><span>種類</span><select id="k_t">' + opt(TYPES.map((q) => [q, q]), x.type) + '</select></label><label class="f"><span>對應行程卡</span><select id="k_r"><option value="">沒有</option>' + opt(o.stops.slice().sort((p, q) => (p.data.day || 99) - (q.data.day || 99) || p.data.order - q.data.order).map((s) => [s.id, (s.data.day ? 'Day ' + s.data.day + ' ' : '待排 ') + s.data.name]), x.ref) + '</select></label></div>' +
      '<div class="grid2"><label class="f"><span>使用日期</span><input type="date" id="k_d" value="' + esc(x.useDate || '') + '"></label><label class="f"><span>時間</span><input type="time" id="k_h" value="' + esc(x.useTime || '') + '"></label></div>' +
      '<label class="f"><span>免費取消到哪天（沒有就空白，看訂單填）</span><input type="date" id="k_x2" value="' + esc(x.cancelBy || '') + '"></label>' +
      '<label class="f"><span>進站方式（看確認信填，不確定就選待確認）</span><select id="k_e">' + opt([['', '待確認']].concat(Object.keys(ENTRY).map((k) => [k, ENTRY[k][0]])), x.entry) + '</select></label>' +
      '<label class="f"><span>步驟（一行一步，可空白）</span><textarea id="k_s">' + esc(x.entryNote || '') + '</textarea></label>' +
      '<label class="f"><span>訂位代號（只能看的人看不到）</span><input type="text" id="k_c" value="' + esc(x.confirmCode || '') + '"></label>' +
      '<div class="f"><span class="cap">誰要用</span><div class="vchips" id="k_m">' + o.members.map((m) => '<button type="button" data-m="' + m.id + '" aria-pressed="' + (!x.members || !x.members.length || x.members.includes(m.id)) + '">' + esc(m.data.name) + '</button>').join('') + '</div></div>' +
      '<div id="k_f" class="thumbs"></div><label class="vbtn soft filebtn">' + icon('camera', 20) + '加票面截圖<input type="file" id="k_u" accept="image/*" multiple hidden></label>' +
      '<button class="vbtn main" id="k_ok">儲存</button>' + (b ? '<button class="vbtn ghost bad" id="k_x">刪除票券</button>' : '') + '</div>');
    const $ = (q) => TH.$('#' + q, card);
    const draw = async () => { const h = []; for (let i = 0; i < files.length; i++) { let u = ''; try { u = b ? await DD.file(b, files[i]) : files[i]; } catch (e) { /* 沒網路 */ } h.push('<button type="button" class="thumb" data-i="' + i + '" aria-label="移除這張">' + (u ? '<img src="' + esc(u) + '" alt="">' : '圖') + '<i>✕</i></button>'); } $('k_f').innerHTML = h.join(''); };
    draw();
    $('k_f').onclick = (e) => { const q = e.target.closest('[data-i]'); if (q) { files.splice(+q.dataset.i, 1); draw(); } };
    $('k_m').onclick = (e) => { const q = e.target.closest('button'); if (q) q.setAttribute('aria-pressed', q.getAttribute('aria-pressed') !== 'true'); };
    $('k_u').onchange = async (e) => { for (const f of [...e.target.files]) { if (files.length >= 6) { TH.toast('一張票券最多 6 張圖'); break; } files.push(await TH.shrinkImage(f, 1600)); } e.target.value = ''; draw(); };
    $('k_ok').onclick = async () => {
      const name = $('k_n').value.trim(); if (!name) return TH.toast('請輸入名稱');
      const on = [...$('k_m').querySelectorAll('[aria-pressed=true]')].map((q) => q.dataset.m);
      const nx = { name, type: $('k_t').value, ref: $('k_r').value, useDate: $('k_d').value, useTime: $('k_h').value, cancelBy: $('k_x2').value, cancelKeep: !!x.cancelKeep && $('k_x2').value === (x.cancelBy || ''), entry: $('k_e').value, entryNote: $('k_s').value.trim(), confirmCode: $('k_c').value.trim(), members: on.length === o.members.length ? [] : on, files };
      if (b) { const was = Object.assign({ ref: '', useDate: '', useTime: '', cancelBy: '', cancelKeep: false, entry: '', entryNote: '', confirmCode: '', members: [], files: [] }, b.data); if (!(await TH.docs.patch(b.id, TH.docs.diff(was, nx)))) return TH.toast('這張票券已經被刪除了'); } else await TH.docs.save('booking', nx, { trip: o.id });
      TH.sheet.close(); TH.toast('已儲存'); TH.render();
    };
    if (b) $('k_x').onclick = async () => { if (!confirm('刪除「' + x.name + '」？')) return; await TH.docs.remove(b.id); TH.sheet.close(); TH.render(); };
  };

  /* ---------- 現場回報 ---------- */
  DD.report = function (o, s) {
    const K = ['已經歇業', '時間變了', '要排很久', '位置不對', '有電梯', '其他'], on = {};
    const card = TH.sheet.open('<div class="v2"><h1 class="serif">' + esc(s.data.name) + '</h1><p class="cap">同行的人會馬上看到。</p><div class="pick2" id="r_k">' + K.map((k) => '<button type="button" aria-pressed="false">' + k + '</button>').join('') + '</div><label class="f"><span>想補充什麼</span><textarea id="r_n" placeholder="例如 南側出口有電梯"></textarea></label><button class="vbtn main" id="r_ok">告訴大家</button><p class="cap mid">沒網路也能送，有訊號會自動傳</p></div>');
    TH.$('#r_k', card).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; on[b.textContent] = !on[b.textContent]; b.setAttribute('aria-pressed', !!on[b.textContent]); };
    TH.$('#r_ok', card).onclick = async () => {
      const kinds = K.filter((k) => on[k]), note = TH.$('#r_n', card).value.trim(); if (!kinds.length && !note) return TH.toast('選一項或寫一句');
      await TH.docs.save('report', { target: s.id, place: s.data.pid || '', name: s.data.name, kinds, note, by: (o.me && o.me.data.name) || (await TH.settings.get('myName')) || '', at: TH.now(), handled: false }, { trip: o.id });
      TH.sheet.close(); TH.toast('已告訴大家'); TH.render();
    };
  };
  DD.reportHTML = (o, s) => o.reports.filter((r) => r.data.target === s.id).slice(-2).map((r) => { const d = new Date(r.data.at); return '<div class="note amber sm">' + icon('flag', 18) + '<span><b>' + esc(r.data.kinds.concat(r.data.note || []).join('、')) + '</b><br><small>' + esc(r.data.by || '同行的人') + ' 回報，' + (d.getMonth() + 1) + '/' + d.getDate() + '</small></span></div>'; }).join('');

  /* ---------- 筆記：行程卡上看得到，寫和改在 js/modules/notes.js（用到才載入） ---------- */
  let nk = null, mk = null;
  /* 我的票券、優惠券：畫面在 js/modules/mine.js（用到才載入） */
  DD.mineKit = (f) => (mk = mk || new Promise((ok, no) => { const e = document.createElement('script'); e.src = 'js/modules/mine.js'; e.onload = ok; e.onerror = () => { mk = null; no(new Error('這個功能還沒存到手機，連上網路再試一次')); }; document.head.append(e); })).then(() => f(TH.mine)).catch((e) => TH.toast(e.message, 3000));
  /* 這一站用得到的優惠券：指定這張卡，或店名對得上；用過、過期的不出現 */
  const plain = (t) => String(t || '').toLowerCase().replace(/[\s・･\-]/g, '');
  DD.couponsOf = (o, s) => o.coupons.filter((b) => { const x = b.data, k = plain(x.store); return !x.used && !(x.until && x.until < DD.today()) && (x.ref === s.id || (k.length > 1 && (plain(s.data.name) + '|' + plain(s.data.ja)).includes(k))); });
  DD.couponHTML = (o, s) => DD.couponsOf(o, s).map((b) => '<button class="lnb" data-cp="' + b.id + '">' + icon('tag', 18) + esc(b.data.name) + icon('chevron-right', 18) + '</button>').join('');
  DD.noteKit = (f) => (nk = nk || new Promise((ok, no) => { const e = document.createElement('script'); e.src = 'js/modules/notes.js'; e.onload = ok; e.onerror = () => { nk = null; no(new Error('筆記功能還沒存到手機，連上網路再試一次')); }; document.head.append(e); })).then(() => f(TH.notes)).catch((e) => TH.toast(e.message, 3000));
  DD.noteRow = (o, n, lost) => { const d = new Date(n.data.at), k = o.edit ? 'button' : 'div'; return '<' + k + ' class="ntr"' + (o.edit ? ' data-nt="' + n.id + '"' : '') + '><span>' + esc(n.data.text) + '</span><small>' + esc([lost && n.data.name, n.data.by || '同行的人', (d.getMonth() + 1) + '/' + d.getDate()].filter(Boolean).join('，')) + '</small></' + k + '>'; };
  /* 重排行程會把同一個地方刪掉再建一張新卡：原本那張不在了，就接到同名的第一張 */
  DD.notesOf = (o, s) => (o.notes || []).filter((n) => { const t = n.data.target; if (!t || t === s.id) return !!t; return !!n.data.name && n.data.name === s.data.name && !o.stops.some((x) => x.id === t) && o.stops.find((x) => x.data.name === n.data.name) === s; });
  DD.notesHTML = (o, s) => DD.notesOf(o, s).map((n) => DD.noteRow(o, n)).join('') + (o.edit ? '<button class="lnb" data-nn="' + s.id + '">' + icon('pencil', 18) + '寫筆記' + icon('plus', 18) + '</button>' : '');
  DD.bindNotes = (view, o) => { view.querySelectorAll('[data-cp]').forEach((b) => (b.onclick = () => DD.mineKit((T) => T.coupon(o, o.coupons.find((x) => x.id === b.dataset.cp))))); view.querySelectorAll('[data-mn]').forEach((b) => (b.onclick = () => DD.mineKit((T) => T.view(o, o.mine.find((x) => x.id === b.dataset.mn))))); const stop = (id) => o.stops.find((s) => s.id === id); view.querySelectorAll('[data-nn]').forEach((b) => (b.onclick = () => DD.noteKit((T) => T.edit(o, stop(b.dataset.nn))))); view.querySelectorAll('[data-nt]').forEach((b) => (b.onclick = () => { const n = o.notes.find((x) => x.id === b.dataset.nt); DD.noteKit((T) => T.edit(o, stop(n.data.target), n)); })); };

  DD.nav = (x, from, walk) => 'https://www.google.com/maps/dir/?api=1' + (D.located(from) ? '&origin=' + from.lat + ',' + from.lng : '') + '&destination=' + encodeURIComponent(D.located(x) ? x.lat + ',' + x.lng : x.ja || x.name) + (x.gid ? '&destination_place_id=' + encodeURIComponent(x.gid) : '') + '&travelmode=' + (typeof walk === 'string' ? walk : walk ? 'walking' : 'transit');
  DD.how = (l) => RD.how(l);
  DD.isWalk = (l) => !!l && (l.walk || l.mode === '走路');
  DD.legTxt = (l) => l.mode + (l.note ? '，' + l.note : '，約 ' + (l.min >= 60 ? Math.floor(l.min / 60) + ' 小時' + (l.min % 60 ? ' ' + (l.min % 60) + ' 分' : '') : l.min + ' 分'));

  DD.unsure = (x) => !D.located(x) || ['待確認', '區域', '未定位'].includes(x.geoLevel);
  DD.tags = function (o, dy, r, noMust) {
    const x = r.s.data, out = [];
    if (DD.unsure(x) && (o.d.stage !== 'review' || D.located(x))) out.push(['amber', D.located(x) ? '位置待確認' : '還沒定位']);
    if (r.late && o.d.stage !== 'review') out.push(['amber', '趕不上']);
    if (x.must && !noMust) out.push(['must', '必去']);
    if (Number(x.stay)) out.push(['', '停留 ' + DD.stayTxt(x.stay)]);
    if (DD.booked(o, r.s.id)) out.push(['', '有票券']); else if (x.needBook) out.push(['amber', '還沒訂']);
    const nn = DD.notesOf(o, r.s).length; if (nn) out.push(['', nn + ' 則筆記']);
    if (dy.meets.includes(r.s.id)) out.push(['', '在這裡會合']);
    return out.slice(0, 5).map((g) => '<span class="vt ' + g[0] + '">' + g[1] + '</span>').join('');
  };
  /** 時間軸。more(row) 回傳展開後的內容 */
  DD.timeline = function (o, dy, route, open, more) {
    const day = route.rows.length ? route.rows[0].s.data.day : 0, E = DD.ends(o, day), plan = o.d.stage !== 'review', gapTxt = (m) => (m >= 60 ? Math.floor(m / 60) + ' 小時' + (m % 60 ? ' ' + (m % 60) + ' 分' : '') : m + ' 分');
    const swp = (b) => { if (!o.edit || !plan || !TH.hotels) return ''; const L = TH.stays.list(o), i = L.findIndex((x) => x.name === b.name && (b.from == null || x.from === b.from)); return i < 0 ? '' : '<button class="mini" data-go="#/hotels/' + o.id + '/' + i + '">更換</button>'; }, cost = (b) => (b.h && b.h.total ? 'NT$ ' + Math.round(TH.hotels ? TH.hotels.total(o, TH.stays.list(o).find((x) => x.name === b.name && (b.from == null || x.from === b.from)) || b) || b.h.total : b.h.total).toLocaleString('en-US') + '，' + (b.h.cls ? b.h.cls + ' 星，' : '') + (b.h.big ? esc(b.h.big.name) + ' ' + window.TH_HOTEL.say(b.h.big.km) : '') : '');
    const hotel = (b, at, head, sub, end) => '<div class="st bed"><i class="no">' + icon('hotel', 15) + '</i><div class="vcard"><span class="grow"><span class="tm">' + at + '<em>' + head + '</em></span><b>' + esc(b.name || '住宿') + '</b>' + (sub ? '<span class="nt">' + sub + '</span>' : '') + (end && cost(b) ? '<span class="nt">' + cost(b) + '</span>' : '') + '</span>' + (end ? swp(b) : '') + '</div></div>';
    /* 每一段點了可以換怎麼去（js/modules/ride.js） */
    const RL = DD.ride(o), RW = (id) => (o.ins ? ' class="rw" role="button" tabindex="0" data-ride="' + id + '"' : ''), tail = (l, r) => (!plan ? '' : (l.pend ? '<small class="rwn">路線待查</small>' : '') + (r && r.off ? '<small class="rwn">這段查到的是' + r.off + '，先照原本的</small>' : '') + (l.warn ? '<small class="rwn">' + esc(l.warn) + '</small>' : ''));
    let h = '<div class="vtl">';
    if (E.start && route.rows.length) h += hotel(E.start, D.T(route.start), '出發', E.swap ? '今天換飯店，退房帶行李' : E.last ? '退房，帶行李出發' : '');
    const plus = (i) => (o.ins ? '<button class="ins" data-ins="' + i + '" aria-label="在這裡加行程">' + icon('plus', 18) + '</button>' : '');
    route.rows.forEach((r, ri) => {
      const gap = ri && r.fixed && plan && !(r.leg && TH.look.legIcon(r.leg) === 'plane') ? r.arrive - r.eta : 0;
      if (gap >= 20) h += '<div class="lg gap"><i>' + icon('clock', 16) + '</i><span>' + (r.leg && r.leg.set && !DD.isWalk(r.leg) ? '等車或自由活動 ' : '自由活動 ') + gapTxt(gap) + '</span></div>';
      if (r.leg) h += '<div class="lg' + (r.leg.set ? ' big' : '') + '"><i>' + icon(TH.look.legIcon(r.leg), 16) + '</i><span' + RW(r.s.id) + '>' + (r.leg.set && r.leg.note ? '<b>' + esc(r.leg.mode) + '</b><small>' + esc(r.leg.note) + '</small>' : esc(DD.legTxt(r.leg))) + tail(r.leg, RL.leg[r.s.id]) + '</span>' + plus(ri) + '</div>';
      else if (o.ins) h += '<div class="lg nl"><span>' + (r.unknown ? '交通時間算不出來' : '') + '</span>' + plus(ri) + '</div>';
      else if (r.unknown && o.d.stage !== 'review') h += '<div class="lg"><i>' + icon('circle-help', 16) + '</i><span>交通時間算不出來</span></div>';
      const on = open === r.s.id;
      const x = r.s.data, k = TH.look.kind(x), art = TH.look.art(x), own = art && window.TH_ART.BY[art], img = own && own.day ? window.TH_ART.url(art) : k === 'sight' && !art ? TH.look.sceneOf(x, o.d) : '', ph = TH.guide ? TH.guide.photos(x)[0] : null, big = !!(ph || (img && x.must)), n = route.rows.indexOf(r) + 1;
      h += '<div class="st k-' + k + (on ? ' on' : '') + (x.must ? ' mu' : '') + '" id="c_' + r.s.id + '"><i class="no">' + n + '</i><div class="vcard">' + (big ? '<div class="pic' + (ph ? ' ph' : '') + '"><img src="' + esc(ph ? ph.url : img) + '" alt=""' + (ph ? ' loading="lazy"' : '') + '>' + (x.must ? '<span class="vt must">必去</span>' : '') + (ph ? '<small class="cr">' + TH.guide.credit(ph) + '</small>' : '') + '</div>' : '') +
        '<button class="sh" data-open="' + r.s.id + '" aria-expanded="' + on + '">' + (big ? '' : img ? '<img class="th" src="' + img + '" alt="">' : TH.look.thumb(x)) +
        '<span class="grow"><span class="tm">' + D.T(r.arrive) + (r.fixed ? '' : '<small>左右</small>') + '<em>' + esc(TH.look.what(x, r.arrive)) + '</em></span><b>' + esc(x.name) + '</b>' + (x.note && !on ? '<span class="nt">' + esc(x.note) + '</span>' : '') + (on ? '' : TH.look.todo(x)) + '<span class="tgs">' + DD.tags(o, dy, r, big) + '</span></span>' + icon('chevron-down', 20) + '</button>' + (on ? '<div class="mo">' + (x.ja && x.ja !== x.name ? '<p class="cap">' + esc(x.ja) + '</p>' : '') + (x.note ? '<p>' + esc(x.note) + '</p>' : '') + (TH.guide ? TH.guide.btn(x, r.s.id) : '') + TH.look.todo(x, true) + TH.look.more(x, o.edit && r.s.id) + DD.couponHTML(o, r.s) + DD.notesHTML(o, r.s) + more(r) + '</div>' : '') + '</div></div>';
    });
    if (route.back) h += '<div class="lg"><i>' + icon(TH.look.legIcon(route.back), 16) + '</i><span' + RW('back') + '>' + esc(DD.legTxt(route.back)) + tail(route.back, RL.back[day]) + '</span>' + plus(route.rows.length) + '</div>'; else if (o.ins && route.rows.length) h += '<div class="lg nl"><span></span>' + plus(route.rows.length) + '</div>';
    if (E.end && route.rows.length) h += hotel(E.end, D.T(route.end), E.start && !E.swap ? '回到住宿' : '今晚住這裡', '', true);
    else if (E.missing && plan) h += '<div class="note amber sm">' + icon('hotel', 18) + '<span><b>今晚還沒設定住哪裡</b><br>明天的出發點也會不知道</span></div>';
    return h + '</div>';
  };
  DD.routeSeg = (o, dy, cur) => (dy.routes.length < 2 ? '' : '<div class="vseg" style="grid-template-columns:repeat(' + dy.routes.length + ',minmax(0,1fr))">' + dy.routes.map((r) => '<button data-route="' + r.id + '" aria-pressed="' + (r.id === cur.id) + '"><b>' + esc(r.name) + '</b><small>' + (r.members.length + ' 人' + (o.me && r.members.includes(o.me.id) ? '，你在這條' : '')) + '</small></button>').join('') + '</div>');
  DD.bindTimeline = (view, st, redraw) => {
    view.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { st.open = st.open === b.dataset.open ? '' : b.dataset.open; redraw(); }));
    view.querySelectorAll('[data-guide]').forEach((b) => (b.onclick = async () => { const s = await TH.docs.get(b.dataset.guide); if (s) TH.guide.open(s); }));
    view.querySelectorAll('.pic.ph img').forEach((i) => (i.onerror = () => { i.closest('.pic').remove(); }));
    view.querySelectorAll('[data-route]').forEach((b) => (b.onclick = () => { st.route = b.dataset.route; st.open = ''; redraw(); }));
  };

  /* ---------- 營業時間：即時查、只放記憶體；行程卡只記「哪天查的、有沒有問題」（規則書 R-A5、S6） ---------- */
  const HOURS = {};
  /** at＝幾點到（分鐘）：中午有休息的店，看那個時段；落在休息時間就算還沒開 */
  const toOpen = (g, wd, at) => { const p = g.periods; if (/^CLOSED/.test(g.status || '')) return { closed: [], gone: g.status === 'CLOSED_PERMANENTLY' ? '已歇業' : '暫停營業' }; if (!p) return null; if (p.length === 1 && !p[0].c) return { closed: [], from: '00:00', to: '24:00' }; const q = p.filter((v) => v.d === wd); if (!q.length) return { closed: [wd] };
    q.sort((a, b) => a.o.localeCompare(b.o)); const end = (v) => (v.c <= v.o ? 9999 : D.M(v.c));
    if (at != null && q.length > 1) { const v = q.find((x) => at >= D.M(x.o) && at < end(x)); if (v) return { closed: [], from: v.o, to: v.c, gap: true }; const n = q.find((x) => at < D.M(x.o)); if (n && n !== q[0]) return { closed: [], from: n.o, to: n.c, gap: true, rest: true }; }
    const cl = q.map((v) => v.c).sort(); const night = q.find((v) => v.c <= v.o); return { closed: [], from: q.map((v) => v.o).sort()[0], to: night ? night.c : cl[cl.length - 1], gap: q.length > 1 }; };
  DD.openOf = (o, s, date, at) => { const h = s.data.gid && HOURS[s.data.gid]; if (h) return toOpen(h, new Date(date + 'T00:00:00Z').getUTCDay(), at); const c = s.data.hoursChk; return c && c.date === date && TH.now() - c.at < 7 * 864e5 && !c.bad ? false : null; };
  DD.putHours = (gid, g) => { HOURS[gid] = g; };
  DD.checkHours = async function (o, rows, date) {
    let ok = 0, miss = 0;
    for (const r of rows) {
      const s = r.s, had = s.data; let g;
      if (!s.data.gid) {   // 景點庫來的沒有 Google 編號，先用名稱和位置比對
        try { const x = s.data, m = await TH.api('places.matchGoogle', { q: [x.ja || x.name, x.area || ''].join(' ').trim(), lat: x.lat, lng: x.lng, wd: x.wd || '' }); if (!m.gid) { miss++; continue; } s.data = Object.assign({}, x, { gid: m.gid }); }
        catch (e) { if (/權杖|額度|上限|HTTP 429/.test(e.message)) throw e; miss++; continue; }
      }
      try { g = await TH.api('places.google', { gid: s.data.gid }); if (!had.gid && D.located(g) && TH.plan.km(had, g) > 1.5) { s.data = had; miss++; continue; } HOURS[s.data.gid] = g; ok++; } catch (e) { if (/權杖|額度|上限|HTTP 429/.test(e.message)) throw e; miss++; continue; }
      const op = toOpen(HOURS[s.data.gid], new Date(date + 'T00:00:00Z').getUTCDay(), r.arrive), end = op && D.M(op.to) <= D.M(op.from) ? 9999 : op && D.M(op.to);
      const bad = !op ? '沒有資料' : op.gone ? op.gone : op.closed.length ? '公休' : r.arrive < D.M(op.from) || r.arrive >= end ? '沒開' : '';
      if (o.edit) await TH.docs.patch(s.id, { gid: s.data.gid, hoursChk: { at: TH.now(), date, bad } });
    }
    return { ok, miss };
  };
  /** 機場、車站、住宿不用查營業時間 */
  DD.hoursP = (s, date) => (/move|hotel/.test(TH.look.kind(s.data)) ? '' : '<p class="ln">' + icon('clock', 18) + esc(DD.hoursLine(s, date)) + '</p>');
  DD.hoursLine = (s, date) => { const h = s.data.gid && HOURS[s.data.gid], op = h && date && toOpen(h, new Date(date + 'T00:00:00Z').getUTCDay()), c = s.data.hoursChk;
    if (op && op.gone) return 'Google 顯示' + op.gone; if (op) return op.closed.length ? '這天公休' : '這天 ' + op.from + '–' + op.to + (op.gap ? '（中間有休息）' : ''); if (!c || c.date !== date) return '這天的營業時間還沒查'; const n = Math.floor((TH.now() - c.at) / 864e5);
    return (c.bad && c.bad !== '沒有資料' ? '查過：這天' + c.bad : c.bad ? 'Google 沒有營業時間資料' : '查過，這天有開') + '（' + (n ? n + ' 天前' : '今天') + (n >= 7 ? '，該重查了' : '') + '）'; };

  DD.scene = (d, city) => { const s = [city, d.city, d.name].join(' '); return 'img/scenes/' + (/京都/.test(city || '') ? 'kyoto' : /大阪/.test(city || '') ? 'osaka' : /大阪/.test(s) ? 'osaka' : /京都/.test(s) ? 'kyoto' : /北海道|札幌|小樽|函館|旭川|富良野|青森|長野/.test(s) ? 'snow' : /奈良|金澤|鎌倉/.test(s) ? 'temple' : 'fuji') + '.webp'; };
})();
