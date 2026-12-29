/* 飯店：追蹤頁的「飯店」分頁、每段住宿的候選清單（#/hotels/<旅程>/<第幾段>）、地圖上比位置、換成別家、查可訂的價格。
 * 規則在 js/lib/hotels.js；查價在後端 hotels.*。候選存在雲端（家人看得到）和手機（沒網路也看得到）。使用者 2026-12-28。 */
(function () {
  'use strict';
  const { esc, icon } = TH, R = window.TH_HOTEL, D = window.TH_DAY, DD = TH.dd, H = (TH.hotels = {}), V = {}, UI = {};
  const money = (n) => 'NT$ ' + Math.round(n).toLocaleString('en-US'), md = (s) => String(s).slice(5, 10).split('-').map(Number).join('/'), num = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('en-US');
  /** 'Apr 3'、'Fri, Apr 3' → 4/3；看不懂就照原樣 */
  const dz = (t) => { const m = /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})/.exec(t || ''); return m ? 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1]) / 3 + 1 + '/' + m[2] : t; }, tz = (t) => { const m = /(\d{1,2}):(\d\d)\s*([AP])M/i.exec(t || ''); return m ? (+m[1] % 12 + (/p/i.test(m[3]) ? 12 : 0)) + ':' + m[2] : t; };
  let SET = null, HD = null; H.set = () => SET;
  const regOf = (o) => R.region(String(o.d.country || '').split(/[、,，・]/)[0]), defs = () => (SET && SET.hdef) || HD || {};
  const nOf = (o) => Math.max(1, o.members.length || 2), perOf = (o, b) => (b && b.hf && b.hf.adults) || Math.min(2, nOf(o));
  /** 訂房網的價格是一間。人多要幾間、這段總共多少（自己填的已經是全部人） */
  H.rooms = (o, b, h) => ((h || b.h || {}).whole ? 1 : R.rooms(nOf(o), perOf(o, b), h || b.h));
  H.total = (o, b) => (b.h ? (b.h.total || (b.h.price || 0) * (b.to - b.from + 1)) * H.rooms(o, b) || null : null);

  /** 一段住宿的城市、日期、中心和條件 */
  H.stay = function (o, i) {
    const L = TH.stays.list(o), b = L[i]; if (!b) return null; const cs = String(o.d.city || '').split(/[、,，・]/).map((x) => x.trim()).filter(Boolean), f = Object.assign({}, R.defOf(regOf(o), defs()), b.hf);
    const city = f.city || cs.find((c) => String(b.name || '').includes(c)) || (cs.length === L.length ? cs[i] : '') || cs[0] || o.d.country || '', ci = DD.dateIso(o.d, b.from), co = DD.dateIso(o.d, b.to + 1), days = (s) => s.data.day >= b.from && s.data.day <= b.to + 1;
    const near = o.stops.filter((s) => days(s) && D.located(s.data) && TH.look.kind(s.data) !== 'move' && (!D.located(b) || TH.plan.km(b, s.data) < 40) && L.every((x) => x === b || !D.located(x) || TH.plan.km(b, s.data) <= TH.plan.km(x, s.data) + 0.01)).map((s) => s.data);
    const c = f.lat ? { lat: f.lat, lng: f.lng } : near.length >= 2 ? TH.plan.centerOf(near).c : D.located(b) ? { lat: +b.lat, lng: +b.lng } : near[0] ? { lat: +near[0].lat, lng: +near[0].lng } : null;
    return { b, i, L, f, city, ci, co, c, near, nights: b.to - b.from + 1, key: ci + '|' + co, q: c && { lat: +c.lat.toFixed(4), lng: +c.lng.toFixed(4), city, country: String(o.d.country || '').split(/[、,，・]/)[0], ci, co, adults: perOf(o, b), children: f.children || 0, kind: f.kind, pmin: f.pmin, pmax: f.pmax, rating: f.rating, cls: f.cls, cancel: f.cancel, area: f.near === 'big' ? 'station' : '' } };
  };
  /** 候選清單裡，哪一家是現在住的 */
  const nowOf = (b, list) => { const w = (s) => String(s || '').toLowerCase().split(/[\s\-・]+/)[0]; return list.find((h) => (b.h && (h.token && h.token === b.h.token)) || h.name === (b.h && b.h.en) || h.name === b.name) || (D.located(b) && !b.guess ? list.find((h) => TH.plan.km(b, h) < 0.12 && w(h.name) === w(b.name)) : null) || null; };
  H.nowOf = nowOf;

  /** 讀存著的候選：先給手機裡的，再跟雲端拿 */
  H.load = async function (id, fresh) {
    if (!HD) HD = await TH.meta.get('hdef');
    if (!V[id]) V[id] = (await TH.meta.get('hotels:' + id)) || { stays: {} };
    if (fresh !== false && (!V[id].got || fresh)) { try { const r = await TH.api('hotels.view', { trip: id }); V[id] = { stays: r.stays, left: r.left, got: Date.now() }; SET = r.set; HD = defs(); await TH.meta.set('hdef', HD); await TH.meta.set('hotels:' + id, V[id]); } catch (e) { V[id].err = /旅程還沒同步/.test(e.message) ? '' : e.message; } }
    return V[id];
  };
  const put = async (id, key, r, q) => { const v = V[id] || (V[id] = { stays: {} }); if (r.at) v.stays[key] = { at: r.at, hist: r.hist, r: { hub: r.hub, stations: r.stations, hotels: r.hotels, q } }; if (r.left != null) v.left = r.left; await TH.meta.set('hotels:' + id, v); };
  /** 現在住的那家有新價格就記進行程（預估花費才會跟著動） */
  H.adopt = async function (id) {
    const o = await DD.load(id), v = V[id]; if (!o || !v || !o.edit) return false; const L = TH.stays.list(o).map((b) => Object.assign({}, b)); let ch = false;
    L.forEach((b, i) => { const s = H.stay(o, i), c = s && v.stays[s.key]; if (!c || (b.h && (b.h.paid || (b.h.whole && b.h.ci === s.ci && b.h.co === s.co) || (b.h.ci === s.ci && b.h.co === s.co && b.h.at >= c.at)))) return; const h = nowOf(b, c.r.hotels || []); if (!h || !h.price || h.gone) return; b.h = Object.assign(R.snap(h, s, c.at), {}); ch = true; });
    if (ch) { const t = await TH.docs.get(id); await TH.docs.patch(id, { plan: TH.stays.write(JSON.parse(JSON.stringify(t.data.plan || {})), L) }); } return ch;
  };

  /* ---------- 追蹤頁：機票、飯店切換 ---------- */
  const modeOf = (s) => (!s ? '' : s.hotel ? (s.weekly ? 'both' : 'hotel') : s.weekly ? 'fare' : 'off');
  H.setMode = async (m) => { SET = await TH.api('fares.set', { set: { hotel: m === 'hotel' || m === 'both', weekly: m === 'fare' || m === 'both', market: m === 'fare' || m === 'both' } }); return SET; };
  const flown = (o) => o.bookings.some((b) => b.data.type === '機票'), coming = (d) => d.start && d.start > DD.today() && d.stage !== 'review';
  /** 機票訂好了，還在追機票 → 提醒要不要改追房價。每趟只問一次 */
  H.askCard = (o) => (SET && SET.weekly && coming(o.d) && flown(o) && !String(SET.asked || '').includes(o.id) && o.edit ? '<div class="note amber hask">' + icon('hotel', 22) + '<span><b>機票訂好了，要改追飯店價格嗎？</b><br>查價次數是共用的，改了就先停止每週查機票</span><span class="hab"><button data-ha="yes" data-id="' + o.id + '">改追飯店</button><button data-ha="no" data-id="' + o.id + '">先不用</button></span></div>' : '');
  H.askBind = (view, done) => view.querySelectorAll('[data-ha]').forEach((b) => (b.onclick = async () => { b.disabled = true; try { if (b.dataset.ha === 'yes') { await H.setMode('hotel'); await TH.docs.patch(b.dataset.id, { hotelOn: true }); } SET = await TH.api('fares.set', { set: { asked: b.dataset.id } }); TH.toast(b.dataset.ha === 'yes' ? '改追飯店了，每 3 天查一次' : '好，之後可以在「追蹤」自己切換', 3000); } catch (e) { TH.toast('沒有成功：' + e.message, 3500); } done(); }));

  H.tab = async function (view, tabs, bind) {
    const T = (await TH.docs.list('trip')).filter((t) => coming(t.data)).sort((a, b) => a.data.start.localeCompare(b.data.start)), O = []; for (const t of T) { const o = await DD.load(t.id); await H.load(t.id, false); O.push(o); } const here = () => /^#\/watch/.test(location.hash);
    const draw = () => {
      const m = modeOf(SET), v0 = O.map((o) => V[o.id]).find((v) => v && v.left != null), ed = O.some((o) => o.edit);
      view.innerHTML = tabs + '<div class="v2 hot"><div class="vcard pad"><h2 class="sec">自動查價</h2><div class="vseg" style="grid-template-columns:1fr 1fr;gap:4px">' + [['both', '都查', '次數夠用時'], ['fare', '只查機票', '每週一'], ['hotel', '只查飯店', '每 3 天'], ['off', '都不查', '自己按才查']].map((x) => '<button data-mo="' + x[0] + '" aria-pressed="' + (m === x[0]) + '"' + (ed && SET ? '' : ' disabled') + '><b>' + x[1] + '</b><small>' + x[2] + '</small></button>').join('') + '</div><p class="cap">' + (v0 ? '這個月還能查 ' + v0.left + ' 次，機票和飯店共用。' : '機票和飯店共用每個月的查價次數。') + '</p></div>' + O.map(H.askCard).join('') +
        (O.length ? O.map((o) => { const L = TH.stays.list(o), left = window.TH_PREP.diff(DD.today(), o.d.start); return '<section><div class="btw"><h2 class="sec">' + esc(o.d.name) + '</h2><button class="sw" role="switch" data-on="' + o.id + '" aria-checked="' + !!o.d.hotelOn + '" aria-label="自動查這趟的房價"' + (o.edit ? '' : ' disabled') + '><i></i></button></div><p class="cap">' + md(o.d.start) + '–' + md(o.d.end || o.d.start) + '，' + left + ' 天後出發。' + (o.d.hotelOn ? '自動查這趟的房價' : '沒有自動查') + '</p>' + (L.length ? L.map((b, i) => stayCard(o, i)).join('') : '<div class="vcard pad"><p class="cap">還沒有設定每晚住哪裡。</p><button class="vbtn soft" data-go="#/plan/' + o.id + '/stays">設定住宿</button></div>') + '</section>'; }).join('') : '<div class="vcard pad mid"><p class="cap">旅程填了日期，才查得到飯店價格。</p></div>') + '</div>';
      bind(); H.askBind(view, draw); view.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { TH.from = ''; TH.go(b.dataset.go); }));
      view.querySelectorAll('[data-mo]').forEach((b) => (b.onclick = async () => { if (b.getAttribute('aria-pressed') === 'true') return; view.querySelectorAll('[data-mo]').forEach((x) => (x.disabled = true)); try { await H.setMode(b.dataset.mo); TH.toast({ both: '機票、飯店都自動查', fare: '改成自動查機票，下週一開始', hotel: '改成自動查飯店', off: '都停止自動查了' }[b.dataset.mo], 3000); } catch (e) { TH.toast('沒有成功：' + e.message, 3500); } if (here()) draw(); }));
      view.querySelectorAll('[data-on]').forEach((b) => (b.onclick = async () => { const o = O.find((x) => x.id === b.dataset.on), to = !o.d.hotelOn; await TH.docs.patch(o.id, { hotelOn: to }); o.d.hotelOn = to; draw(); }));
    };
    draw(); for (const o of O) { await H.load(o.id, true); if (await H.adopt(o.id)) Object.assign(o, await DD.load(o.id)); } if (!SET) try { SET = (await TH.api('fares.set', { set: {} })); } catch (e) { /* 只能看的人改不了，也就不用知道 */ } if (here() && view.querySelector('.hot')) draw();
  };
  function stayCard(o, i) {
    const s = H.stay(o, i), c = V[o.id] && V[o.id].stays[s.key], P = c && R.pick(c.r.hotels || [], s.f, (nowOf(s.b, c.r.hotels || []) || {}).name), b = s.b, h = b.h && b.h.ci === s.ci && b.h.co === s.co ? b.h : null, t = c && h ? R.trend((c.hist || {})[h.en]) : null;
    return '<button class="vcard pad stc" data-go="#/hotels/' + o.id + '/' + i + '"><span class="btw"><span class="grow"><small>' + esc(s.city) + '，' + md(s.ci) + '–' + md(s.co) + '，' + s.nights + ' 晚</small><b>' + esc(b.name && !b.guess ? b.name : '還沒決定') + '</b></span>' + (h && h.total ? '<span class="gp2">' + money(H.total(o, b)) + '<small>' + s.nights + ' 晚' + (H.rooms(o, b) > 1 ? ' ' + H.rooms(o, b) + ' 間' : '') + (h.by ? '' : '，參考價') + '</small></span>' : '') + '</span>' + (t && t.n > 1 ? '<small class="' + (t.diff < 0 ? 'good' : t.diff > 0 ? 'hot' : '') + '">每晚比上次' + (t.diff ? (t.diff < 0 ? '便宜 ' : '貴 ') + money(Math.abs(t.diff)) : '沒有變') + '，查過 ' + t.n + ' 次最低 ' + money(t.low) + '</small>' : '') + '<small>' + (P ? '符合條件 ' + P.list.length + ' 家，' + md(c.at) + ' 查的' : '還沒查過，按進去設定範圍') + icon('chevron-right', 18) + '</small></button>';
  }

  /* ---------- 候選清單 ---------- */
  H.page = async function (view, id, k) {
    const i = +k || 0, u = (UI[id + i] = UI[id + i] || { mode: 'list', more: '', busy: '', n: 8 }); let o = await DD.load(id); if (!o) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    let s = H.stay(o, i); if (!s) return TH.go('#/plan/' + id + '/stays'); TH.setTitle('選飯店', '#/plan/' + id + '/' + s.b.from); const here = () => location.hash === '#/hotels/' + id + '/' + k; await H.load(id, false);
    const reload = async () => { o = await DD.load(id); s = H.stay(o, i); if (here()) draw(); };
    const cur = () => (V[id] || { stays: {} }).stays[s.key];
    const draw = () => {
      const c = cur(), hs = (c && c.r.hotels) || [], now = nowOf(s.b, hs), P = R.pick(hs, s.f, (now || {}).name), old = c && R.stale(Object.assign({ per: s.q && s.q.adults }, s.f), Object.assign({}, c.r.q, { city: s.f.city ? (c.r.q || {}).city : '' })), L = P.list.filter((h) => h !== P.list.find((x) => now && x.name === now.name)), cost = s.f.kind === 'both' ? 2 : 1, f = s.f, nw = P.list.find((x) => now && x.name === now.name);
      const chips = [R.KIND[f.kind][0], f.dist ? R.NEAR[f.near] + ' ' + R.say(f.dist) + '內' : '', f.pmax ? '每晚 ' + f.pmax.toLocaleString('en-US') + ' 內' : '', f.rating ? f.rating.toFixed(1) + ' 分以上' : '', f.cls ? f.cls + ' 星以上' : '', f.cancel ? '可免費取消' : ''].concat(f.need.map((x) => R.NEED[x])).filter(Boolean);
      view.innerHTML = '<div class="v2 hot"><header><h1 class="serif">' + esc(s.city) + '，' + s.nights + ' 晚</h1><p class="cap">' + md(s.ci) + ' 入住，' + md(s.co) + ' 退房，' + ((s.q || {}).adults || nOf(o)) + ' 位大人一間' + (H.rooms(o, s.b, {}) > 1 ? '，' + nOf(o) + ' 人要 ' + H.rooms(o, s.b, {}) + ' 間' : '') + '</p></header>' +
        '<button class="vcard pad fsum" id="h_f">' + icon('sliders-horizontal', 20) + '<span class="grow"><b>條件</b><span class="tgs">' + chips.map((x) => '<span class="vt">' + esc(x) + '</span>').join('') + '</span></span>' + icon('chevron-right', 20) + '</button>' +
        (R.tax(s.city) ? '<div class="note amber sm">' + icon('receipt-text', 20) + '<span>' + esc(s.city) + '有住宿稅，有的飯店要到現場另外付</span></div>' : '') +
        (!s.q ? '<div class="note amber sm"><span>還不知道要查哪裡。先在「條件」填城市。</span></div>' : !c || old ? '<button class="vbtn main" id="h_go"' + (u.busy || !o.edit ? ' disabled' : '') + '>' + icon('search', 20) + (u.busy ? '查詢中，約 10 秒' : (c ? '條件放寬了，重新查' : '查這幾天的飯店') + '（用 ' + cost + ' 次）') + '</button>' : '') +
        (u.err ? '<div class="note amber sm"><span>' + esc(u.err) + '</span></div>' : '') +
        (hs.length ? (nw ? '<section><h2 class="sec">現在排的</h2>' + card(nw, 1) + '</section>' : s.b.name && !s.b.guess ? '<section><h2 class="sec">現在排的</h2><div class="vcard pad"><b>' + esc(s.b.name) + '</b><p class="cap">這次沒有查到這家的價格。</p></div></section>' : '') +
          '<div class="btw"><h2 class="sec">' + (nw || s.b.name && !s.b.guess ? '可以換成' : '候選') + ' ' + L.length + ' 家</h2><div class="vchips tg2"><button data-md="list" aria-pressed="' + (u.mode === 'list') + '">清單</button><button data-md="map">地圖</button></div></div><div class="vchips so">' + [['score', '推薦'], ['price', '價格'], ['dist', '離車站'], ['rating', '評分']].map((x) => '<button data-so="' + x[0] + '" aria-pressed="' + (f.sort === x[0]) + '">' + x[1] + '</button>').join('') + '</div>' +
          (L.length ? L.slice(0, u.n).map((h, j) => card(h, 0, f.sort === 'score' ? j + 1 : 0)).join('') + (L.length > u.n ? '<button class="vbtn soft" id="h_more">再看 ' + Math.min(8, L.length - u.n) + ' 家</button>' : '') : '<div class="vcard pad mid"><p class="cap">沒有符合全部條件的。</p></div>') +
          (P.out ? '<button class="lnb" id="h_loose">' + icon('sliders-horizontal', 18) + '有 ' + P.out + ' 家不符合條件：' + Object.entries(P.why).sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0] + ' ' + x[1]).join('、') + '</button>' : '') +
          '<p class="cap">' + md(c.at) + ' ' + String(c.at).slice(11) + ' 查的，' + (V[id].left != null ? '這個月還能查 ' + V[id].left + ' 次。' : '') + '清單上是 Google 的參考價，按「查可訂的價格」才是訂房網現在的價格。距離是直線距離。</p>' + (o.edit && !old ? '<button class="vbtn ghost" id="h_re"' + (u.busy ? ' disabled' : '') + '>' + (u.busy ? '查詢中，約 10 秒' : '更新價格（用 ' + cost + ' 次）') + '</button>' : '') : c ? '<div class="vcard pad mid"><p class="cap">這個範圍沒有查到飯店，放寬條件再查。</p></div>' : '<p class="cap mid">查一次大約有 20 家。之後調整條件不用重查。</p>') + '</div>';
      on(hs, P, now);
    };
    const card = (h, me, rank) => {
      const c = cur(), tr = R.trend((c.hist || {})[h.name]), ty = R.type(h), tg = Object.keys(R.NEED).filter((x) => x !== 'wifi' && R.has(h, x)), open = u.more === h.name, d = h.d;
      return '<div class="vcard hc' + (me ? ' me' : '') + '" data-h="' + esc(h.name) + '"><div class="hct">' + (h.img ? '<img src="' + esc(h.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<span class="ni">' + icon('hotel', 28) + '</span>') + '<div class="grow"><b>' + (rank && rank < 4 ? '<i class="rk">' + rank + '</i>' : '') + esc(h.name) + '</b><small>' + R.TYPE[ty] + (h.cls ? '，' + h.cls + ' 星' : '') + '</small><small>' + (h.rating ? '★ ' + h.rating + '（' + Number(h.reviews).toLocaleString('en-US') + '）' : '還沒有評分') + '</small></div></div>' +
        '<div class="btw pr"><span class="grow">' + (h.price ? '<b>' + money(h.price) + '</b> 一晚' : '<b>沒有價格</b>') + (h.total ? '<small>' + s.nights + ' 晚' + (H.rooms(o, s.b, h) > 1 ? ' ' + H.rooms(o, s.b, h) + ' 間' : '') + '共 ' + money(h.total * H.rooms(o, s.b, h)) + (tr.n > 1 && tr.diff ? '，<em class="' + (tr.diff < 0 ? 'good' : 'hot') + '">比上次' + (tr.diff < 0 ? '便宜 ' : '貴 ') + Math.abs(tr.diff).toLocaleString('en-US') + '</em>' : '') + '</small>' : '') + '</span>' + (me ? '' : '<span class="scr"><b>' + h.s.n + '</b><small>推薦分</small></span>') + '</div>' +
        '<p class="ln">' + icon('train-front', 18) + (h.big ? esc(h.big.name) + ' ' + R.say(h.big.km) : h.station ? esc(h.station.name) + ' ' + R.say(h.station.km) : '附近沒有查到車站') + (h.big && h.station && h.station.name !== h.big.name && h.station.km < h.big.km - 0.15 ? '，' + esc(h.station.name) + ' ' + R.say(h.station.km) : '') + '</p>' + (tg.length ? '<span class="tgs">' + tg.map((x) => '<span class="vt">' + R.NEED[x] + '</span>').join('') + '</span>' : '') +
        (h.s.why.length ? '<p class="ln ok">' + icon('check', 18) + esc(h.s.why.join('；')) + '</p>' : '') + (h.s.but.length ? '<p class="ln no">' + icon('circle-help', 18) + esc(h.s.but.join('；')) + '</p>' : '') + (h.gone ? '<p class="ln no">' + icon('circle-help', 18) + '最近一次查沒有出現，價格是舊的</p>' : '') + (open ? detail(h) : '') +
        '<div class="tb">' + (me || !o.edit ? '' : '<button class="vbtn main" data-sw>換成這家</button>') + '<button class="vbtn soft" data-dt>' + (open ? '收起來' : d ? '看可訂的價格' : '查可訂的價格') + '</button></div></div>';
    };
    const detail = (h) => {
      const d = h.d, q = s.q; if (u.dt === h.name) return '<p class="cap">查詢各訂房網中…（用 1 次）</p>'; let x = '';
      if (d) { x += (d.offers.length ? '<div class="ofs">' + d.offers.slice(0, 5).map((p, j) => '<div class="btw"><span class="grow"><b>' + esc(p.s) + (p.off ? '（官網）' : '') + '</b><small>' + (p.free ? '可免費取消' + (/\d/.test(p.free) ? '到 ' + esc(dz(p.free)) : '') : '沒寫可以免費取消') + '</small>' + p.rooms.slice(0, 3).map((r) => '<small>' + esc([r.n, r.b].filter(Boolean).join('，')) + (r.t ? '　' + money(r.t) : '') + '</small>').join('') + '</span><span class="gp2">' + (p.tot ? money(p.tot) : money(p.one)) + '<small>' + (p.tot ? s.nights + ' 晚' : '一晚') + '</small></span>' + (p.url ? '<a class="vbtn soft" target="_blank" rel="noopener" href="' + esc(p.url) + '">去訂</a>' : '') + '</div>').join('') + '</div>' : '<p class="cap">這幾天沒有訂房網在賣，可能客滿了。</p>') + (d.typ ? '<p class="cap">這家平常一晚 ' + money(d.typ[0]) + '–' + money(d.typ[1]) + '。</p>' : '') + (d.bad.length ? '<p class="cap">負評提到：' + d.bad.map((b) => esc(b.n) + '（' + b.bad + ' / ' + b.all + '）').join('、') + '</p>' : '') + (d.checkin ? '<p class="cap">' + esc(tz(d.checkin)) + ' 後入住，' + esc(tz(d.checkout)) + ' 前退房。' + (d.addr ? esc(d.addr) : '') + '</p>' : '') + '<p class="cap">' + md(d.at) + ' 查的，' + s.q.adults + ' 位大人。付款前在訂房網再看一次含稅總價。</p>'; }
      return '<div class="hdt">' + x + '<div class="vchips">' + R.links(h, Object.assign({}, q, { city: s.city })).map((l) => '<a target="_blank" rel="noopener" href="' + esc(l[1]) + '">' + l[0] + '</a>').join('') + (h.link && /^https?:/.test(h.link) ? '<a target="_blank" rel="noopener" href="' + esc(h.link) + '">官網</a>' : '') + '</div></div>';
    };
    const run = async () => {
      if (!navigator.onLine) return TH.toast('要有網路才能查價格'); u.busy = 1; u.err = ''; draw(); const now = nowOf(s.b, ((cur() || { r: {} }).r.hotels) || []), q = Object.assign({ keep: [now && now.name, s.b.h && s.b.h.en].filter(Boolean) }, s.q);
      try { await TH.sync.run().catch(() => {}); const r = await TH.api('hotels.run', { trip: id, key: s.key, q }); await put(id, s.key, r, q); if (!r.hotels.length) u.err = '這個範圍沒有查到飯店。可能條件太嚴，或日期太遠還沒開放。'; if (!o.d.hotelOn && r.hotels.length) await TH.docs.patch(id, { hotelOn: true }); await H.adopt(id); } catch (e) { u.err = '沒有查成功：' + e.message; }
      u.busy = ''; u.n = 8; await reload();
    };
    const on = (hs, P, now) => {
      const $ = (q, f) => { const b = view.querySelector(q); if (b) b.onclick = () => f(b); }; $('#h_f', () => filter()); $('#h_loose', () => filter()); $('#h_go', run); $('#h_re', run); $('#h_more', () => { u.n += 8; draw(); }); $('[data-md=map]', () => map(P, now));
      view.querySelectorAll('[data-so]').forEach((b) => (b.onclick = async () => { await setF({ sort: b.dataset.so }); }));
      view.querySelectorAll('[data-h]').forEach((el) => { const h = hs.find((x) => x.name === el.dataset.h), a = el.querySelector('[data-sw]'), d = el.querySelector('[data-dt]'); if (a) a.onclick = () => H.compare(o, i, h, reload); if (d) d.onclick = () => offers(h); });
    };
    const offers = async (h) => {
      if (u.more === h.name) { u.more = ''; return draw(); } u.more = h.name; if (h.d && window.TH_PREP.diff(h.d.at, DD.today()) < 1) return draw(); if (!h.token || !o.edit) return draw(); u.dt = h.name; draw();
      try { const r = await TH.api('hotels.offers', { trip: id, key: s.key, q: { token: h.token, name: h.name, ci: s.ci, co: s.co, adults: s.q.adults, children: s.q.children } }); h.d = r; V[id].left = r.left; await TH.meta.set('hotels:' + id, V[id]); const now = nowOf(s.b, cur().r.hotels); if (now === h) { const L = TH.stays.list(o).map((b) => Object.assign({}, b)); L[i].h = Object.assign(R.snap(h, s, cur().at), {}); const t = await TH.docs.get(id); await TH.docs.patch(id, { plan: TH.stays.write(JSON.parse(JSON.stringify(t.data.plan || {})), L) }); o = await DD.load(id); s = H.stay(o, i); } } catch (e) { TH.toast('沒有查成功：' + e.message, 3500); }
      u.dt = ''; if (here()) draw();
    };
    const setF = async (p) => { const L = TH.stays.list(o).map((b) => Object.assign({}, b)); L[i].hf = Object.assign({}, L[i].hf, p); if (o.edit) { const t = await TH.docs.get(id); await TH.docs.patch(id, { plan: TH.stays.write(JSON.parse(JSON.stringify(t.data.plan || {})), L) }); await reload(); } else { s.b.hf = L[i].hf; s = H.stay(o, i); draw(); } };
    /** def＝在改哪個地區的預設（near／far）；沒給＝改這段住宿的條件 */
    const filter = (def) => {
      const f0 = def ? R.defOf(def, defs()) : s.f, f = Object.assign({}, f0, { need: (f0.need || []).slice() }), seg = (k, L) => '<div class="vchips">' + L.map((x) => '<button type="button" data-k="' + k + '" data-v="' + x[0] + '" aria-pressed="' + (String(f[k]) === String(x[0])) + '">' + x[1] + '</button>').join('') + '</div>', c = TH.sheet.open('<div class="v2 hot" id="hf"></div>'), box = TH.$('#hf', c); let ct = f.city || s.city, pm = [f.pmin || '', f.pmax || ''], ad = perOf(o, s.b);
      const keep = () => { if (!def) ct = TH.$('#hf_c', box).value.trim(); pm = [TH.$('#hf_a', box).value, TH.$('#hf_b', box).value]; if (!def) ad = +TH.$('#hf_n', box).value || 1; };
      const dr = () => {
        box.innerHTML = (def ? '<h1 class="serif">預設條件</h1><p class="cap">沒改過條件的住宿都照這個找，全家共用。已經自己改過的不會動。</p><div class="vchips">' + Object.keys(R.REG).map((k) => '<button type="button" data-rg="' + k + '" aria-pressed="' + (k === def) + '">' + R.REG[k][0] + '</button>').join('') + '</div>' : '<h1 class="serif">飯店條件</h1><label class="f"><span>住在哪個城市</span><input type="text" id="hf_c" value="' + esc(ct) + '"></label>') + '<h2 class="sec">住的類型</h2>' + seg('kind', Object.entries(R.KIND).map(([k, v]) => [k, v[0]])) + '<p class="cap">' + R.KIND[f.kind][1] + '</p><h2 class="sec">位置</h2>' + seg('near', Object.entries(R.NEAR)) + '<div style="height:8px"></div>' + seg('dist', R.DIST) +
          '<h2 class="sec">一晚多少（台幣，一間）</h2><div class="grid2"><label class="f"><span>最低</span><input type="number" inputmode="numeric" id="hf_a" value="' + pm[0] + '" placeholder="不限"></label><label class="f"><span>最高</span><input type="number" inputmode="numeric" id="hf_b" value="' + pm[1] + '" placeholder="不限"></label></div>' + (def ? '' : '<label class="f"><span>一間住幾位大人</span><input type="number" inputmode="numeric" min="1" max="10" id="hf_n" value="' + ad + '"></label>') +
          '<h2 class="sec">星級</h2>' + seg('cls', [[0, '不限'], [2, '2 星以上'], [3, '3 星以上'], [4, '4 星以上'], [5, '5 星']]) + '<h2 class="sec">評分</h2>' + seg('rating', [[0, '不限'], [3.5, '3.5 以上'], [4, '4.0 以上'], [4.5, '4.5 以上']]) + '<h2 class="sec">一定要有</h2><div class="vchips"><button type="button" data-c aria-pressed="' + !!f.cancel + '">可免費取消</button>' + Object.entries(R.NEED).map(([k, v]) => '<button type="button" data-n="' + k + '" aria-pressed="' + f.need.includes(k) + '">' + v + '</button>').join('') + '</div><p class="cap">洗衣機、廚房 Google 常常沒列。一定要有的話，類型選「公寓・民宿」比較找得到。</p><button class="vbtn main" id="hf_ok">' + (def ? '存成預設' : '套用') + '</button><button class="vbtn ghost" id="hf_d">' + (def ? '改回最初的設定' : '改回預設') + '</button>' + (def || !o.edit ? '' : '<button class="vbtn ghost" id="hf_g">調整預設條件</button>');
        box.querySelectorAll('[data-rg]').forEach((b) => (b.onclick = () => filter(b.dataset.rg))); const gd = TH.$('#hf_g', box); if (gd) gd.onclick = () => filter(regOf(o));
        box.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { keep(); const k = b.dataset.k, v = b.dataset.v; f[k] = k === 'kind' || k === 'near' ? v : +v; dr(); })); box.querySelector('[data-c]').onclick = () => { keep(); f.cancel = !f.cancel; dr(); };
        box.querySelectorAll('[data-n]').forEach((b) => (b.onclick = () => { keep(); const k = b.dataset.n; f.need = f.need.includes(k) ? f.need.filter((x) => x !== k) : f.need.concat(k); dr(); }));
        TH.$('#hf_d', box).onclick = () => { const q = R.defOf(def || regOf(o), def ? {} : defs()); Object.assign(f, q, { need: (q.need || []).slice() }); pm = [q.pmin || '', q.pmax || '']; if (def) return dr(); ad = Math.min(2, nOf(o)); f.adults = 0; dr(); };
        TH.$('#hf_ok', box).onclick = async (e) => {
          keep(); const p = Object.assign({}, f, { pmin: Math.max(0, +pm[0] || 0), pmax: Math.max(0, +pm[1] || 0), adults: Math.min(10, Math.max(1, ad)) }); if (ad === Math.min(2, nOf(o)) && !f.adults) p.adults = 0; if (p.pmax && p.pmin > p.pmax) return TH.toast('最低不能比最高還高');
          if (def) {   // 存全家共用的預設
            e.target.disabled = true; const d = {}; R.DKEYS.forEach((q) => (d[q] = p[q]));
            try { SET = await TH.api('fares.set', { set: { hdef: { [def]: d } } }); if (!(SET.hdef || {})[def]) throw new Error('後端還沒更新，等 10 分鐘再試'); HD = SET.hdef; await TH.meta.set('hdef', HD); TH.sheet.close(); TH.toast(R.REG[def][0] + '的預設改好了'); u.n = 8; await reload(); } catch (x) { e.target.disabled = false; TH.toast('沒有存成功：' + x.message, 3500); } return;
          }
          if (ct && ct !== s.city) { e.target.disabled = true; try { const g = (await TH.geoSearch(ct + ' ' + (o.d.country || '')))[0]; if (!g) throw new Error('找不到這個城市'); p.city = ct; p.lat = +g.lat; p.lng = +g.lng; } catch (x) { e.target.disabled = false; return TH.toast('找不到「' + ct + '」，換個寫法', 3000); } }
          TH.sheet.close(); u.n = 8; await setF(p);
        };
      }; dr();
    };
    const map = (P, now) => {
      const ds = []; for (let d = s.b.from; d <= Math.min(o.n, s.b.to + 1); d++) ds.push(d); const G = TH.tmap.groupsOf(o).filter((g) => ds.includes(g.day)).map((g) => Object.assign({}, g, { pts: g.pts.filter((p) => !p.bed && (!s.c || TH.plan.km(s.c, p) < 40)) })).filter((g) => g.pts.length), hot = H.pins(P.list, now, s, (h) => { TH.tmap.close(); setTimeout(() => H.compare(o, i, h, reload), 0); }, o.edit);
      const st = ((cur().r.stations) || []).filter((x) => x.big).slice(0, 2).map((x) => ({ id: '', n: '', name: x.name, sub: '大車站', lat: x.lat, lng: x.lng, tag: '🚉', cls: 'sta', x }));
      TH.tmap.open({ groups: [{ day: 98, name: '飯店', color: '#1d4e89', line: false, pts: hot.concat(st), mix: 1 }].concat(G), day: 98 });
    };
    draw(); await H.load(id, !V[id].got || Date.now() - V[id].got > 6e5); await H.adopt(id); if (here()) await reload();
  };
  /** 飯店在地圖上的圖釘：上面寫價格 */
  H.pins = (list, now, s, go, edit) => list.filter((h) => h.lat != null).map((h) => { const me = now && h.name === now.name; return { id: '', n: '', name: h.name, sub: [me ? '現在排的' : '', h.price ? money(h.price) + ' 一晚' : '沒有價格', h.cls ? h.cls + ' 星' : '', h.rating ? '★ ' + h.rating : '', h.big ? h.big.name + ' ' + R.say(h.big.km) : ''].filter(Boolean).join('，'), lat: +h.lat, lng: +h.lng, tag: h.price ? Math.round(h.price).toLocaleString('en-US') : '？', cls: me ? 'me' : '', x: h, act: !me && edit && go ? ['換這家', () => go(h)] : null }; });
  /** 旅程地圖上的「飯店」層：每段住宿的候選，沒網路時用手機裡存的 */
  H.layer = async function (o) {
    await H.load(o.id, false); const pts = TH.stays.list(o).flatMap((b, i) => { const s = H.stay(o, i), c = V[o.id].stays[s.key]; if (!c) return []; const now = nowOf(b, c.r.hotels || []); return H.pins(R.pick(c.r.hotels || [], s.f, (now || {}).name).list, now, s).map((p) => Object.assign(p, { sub: p.sub + '，' + md(c.at) + ' 查的' })); }); return pts.length ? { day: 99, name: '飯店', color: '#1d4e89', line: false, extra: 1, mix: 1, pts } : null;
  };

  /* ---------- 換飯店：先看差別，再決定 ---------- */
  /** 跟著飯店走的站（放行李、飯店早餐）一起換位置和名稱 */
  const follow = (o, was, now) => o.stops.filter((q) => q.data.day >= was.from && q.data.day <= was.to + 1 && ((TH.look.kind(q.data) === 'hotel' && /行李|入住|check/i.test(q.data.name)) || q.data.meal === '早餐' || /^早餐/.test(q.data.name)) && (!D.located(q.data) || !D.located(was) || TH.plan.km(q.data, was) < 0.2)).map((q) => ({ id: q.id, was: q.data, now: Object.assign({}, q.data, { lat: now.lat, lng: now.lng, rt: null, name: /行李/.test(q.data.name) ? now.name + ' 放行李' : /^早餐[：:]/.test(q.data.name) ? '早餐：' + now.name + ' 內' : q.data.name }) }));
  H.compare = async function (o0, i, h, done) {
    const o = await DD.load(o0.id), s = H.stay(o, i), b = s.b, c = V[o.id].stays[s.key], nb = Object.assign({}, b, { name: h.name, ja: '', gid: '', lat: h.lat, lng: h.lng, guess: false, hotel: true, h: R.snap(h, s, c && c.at) }), L = TH.stays.list(o).map((x, k) => (k === i ? nb : Object.assign({}, x))), F = follow(o, b, nb), plan = TH.stays.write(JSON.parse(JSON.stringify(o.d.plan || {})), L);
    const o2 = Object.assign({}, o, { d: Object.assign({}, o.d, { plan }), base: plan.base, stops: o.stops.map((q) => { const f = F.find((x) => x.id === q.id); return f ? { id: q.id, data: f.now } : q; }) }), ds = []; for (let d = b.from; d <= Math.min(o.n, b.to + 1); d++) ds.push(d);
    const S = (x) => ds.reduce((m, d) => { const q = TH.edit.sum(x, d, ''); return q.rt.rows.length ? { go: m.go + q.go, steps: m.steps + q.steps } : m; }, { go: 0, steps: 0 }), a = S(o), z = S(o2), h0 = H.total(o, b), h1 = H.total(o, nb), rm = H.rooms(o, nb), n = nOf(o), pd = (await TH.docs.list('expense', { trip: o.id })).find((e) => e.data.status === 'paid' && e.data.ref === 'hotel:' + b.from), D0 = (v, f, up) => '<em class="' + (v < 0 ? 'ok' : v > 0 ? 'no' : '') + '">' + (v ? (v > 0 ? '+' : '−') + f(Math.abs(v)) : '一樣') + '</em>', nn = (v) => Math.round(v).toLocaleString('en-US'), row = (t, w, x, e) => '<div><span class="cap">' + t + '</span><span>' + (w != null ? '<s>' + w + '</s>' : '') + '<b>' + x + '</b></span>' + e + '</div>', big = (x) => (x && x.big ? x.big.name + ' ' + R.say(x.big.km) : null);
    const c1 = TH.sheet.open('<div class="v2 hot"><h1 class="serif">換成這家？</h1><p class="cap">' + esc(b.name && !b.guess ? b.name : '還沒決定') + ' → <b>' + esc(h.name) + '</b></p><div class="vcard rows cmp3">' + row(s.nights + ' 晚房價（' + rm + ' 間）', h0 ? nn(h0) : null, h1 ? nn(h1) + ' 元' : '沒有價格', h0 && h1 ? D0(h1 - h0, (v) => nn(v) + ' 元') : '<em></em>') + (h1 ? row('每人分攤（' + n + ' 人）', h0 ? nn(h0 / n) : null, nn(h1 / n) + ' 元', h0 ? D0((h1 - h0) / n, (v) => nn(v) + ' 元') : '<em></em>') : '') +
      row('這 ' + ds.length + ' 天在路上的時間', DD.stayTxt(a.go), DD.stayTxt(z.go), D0(z.go - a.go, (v) => v + ' 分')) + row('這 ' + ds.length + ' 天走路', nn(a.steps), nn(z.steps) + ' 步', D0(z.steps - a.steps, (v) => nn(v))) + (big(h) ? row('離大車站', big(b.h), esc(big(h)), '<em></em>') : '') + '</div>' + (pd ? '<div class="note amber sm"><span>原本那家已經付了 ' + nn(pd.data.twd) + ' 元。先確認能不能取消，換好後到「記帳」處理退款。</span></div>' : '') + (nb.h.by ? '' : '<p class="cap">房價是參考價，換好後記得按「查可訂的價格」。</p>') + (F.length ? '<p class="cap">會一起改：' + esc([...new Set(F.map((x) => x.was.name))].join('、')) + '。已經查好的班次不會變，去車站的時間請再看一次。</p>' : '') + '<button class="vbtn main" id="cm_ok">換成這家</button><button class="vbtn ghost" id="cm_no">先不換</button></div>');
    TH.$('#cm_no', c1).onclick = () => TH.sheet.close();
    TH.$('#cm_ok', c1).onclick = async (e) => {
      e.target.disabled = true; const t = await TH.docs.get(o.id), was = JSON.parse(JSON.stringify(t.data.plan || {})); await TH.docs.patch(o.id, { plan }); for (const f of F) await TH.docs.patch(f.id, { name: f.now.name, lat: f.now.lat, lng: f.now.lng, rt: null }); TH.sheet.close(); await done();
      TH.undo('換成 ' + h.name, h0 && h1 && h1 !== h0 ? '房價 ' + num(h1 - h0) + ' 元' : '', async () => { await TH.docs.patch(o.id, { plan: was }); for (const f of F) await TH.docs.patch(f.id, { name: f.was.name, lat: f.was.lat, lng: f.was.lng, rt: f.was.rt || null }); await done(); });
    };
  };
  TH.register({ id: 'hotels', render: (view, a) => (a[0] ? H.page(view, a[0], a[1]) : TH.go('#/watch')) });
})();
