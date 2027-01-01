/* 每天怎麼移動：選一種方式 → 重算時間 → 看前後差別 → 按了才套用；租車點、還車點；單獨改一段（使用者 2026-12-31）。算法在 js/lib/ride.js */
(function () {
  'use strict';
  const { esc, icon } = TH, D = window.TH_DAY, R = window.TH_RIDE, E = window.TH_EDIT, DD = TH.dd, W = (TH.ride = {});
  const IC = { transit: 'train-front', rail: 'train-front', bus: 'bus', car: 'car', taxi: 'car', walk: 'footprints' }, SUB = { transit: '電車和公車都可以', rail: '不搭公車', bus: '不搭電車', car: '整天開車' };
  const hm = (n) => DD.stayTxt(Math.round(n)), kind = (x) => TH.look.kind(x), book = (o) => (id, x) => DD.booked(o, id) || !!x.needBook || !!x.locked;
  const dayOf = (L, d) => L.filter((s) => s.data.day === d).sort((a, b) => (a.data.order || 0) - (b.data.order || 0)), copy = (L) => L.map((s) => ({ id: s.id, data: Object.assign({}, s.data) }));
  const make = (o, stops, plan) => Object.assign({}, o, { stops, d: Object.assign({}, o.d, { plan }) });
  const was0 = (s) => ({ arrive: s.data.arrive || '', autoAt: s.data.autoAt || '', order: s.data.order || 0 });

  /**
   * 算「改成這樣會怎樣」，不存。m＝{go:{天:方式}, back:{天:方式}, leg:{站:方式}, add:[{day, after, data}], del:[站], short:第幾天要換順序, rt:{站:{rt, rtBack}}}
   * 回傳 {o2, days:[有變的天], warn, orders:換了順序嗎}
   */
  W.change = function (o, m) {
    const plan = JSON.parse(JSON.stringify(o.d.plan || {})), put = (k, v) => { plan[k] = Object.assign({}, plan[k], v); Object.keys(plan[k]).forEach((d) => { if (!plan[k][d] || (k === 'go' && plan[k][d] === 'transit')) delete plan[k][d]; }); };
    if (m.go) put('go', m.go); if (m.back) put('goBack', m.back); let stops = copy(o.stops).filter((s) => !(m.del || []).includes(s.id)); const touch = new Set((m.del || []).map((id) => (o.stops.find((s) => s.id === id) || { data: {} }).data.day));
    Object.entries(m.leg || {}).forEach(([id, v]) => { const s = stops.find((q) => q.id === id); if (s) { s.data.go = v; touch.add(s.data.day); } });
    const moved = []; (m.add || []).forEach((a, i) => { const L = dayOf(stops, a.day), k = a.after ? L.findIndex((s) => s.id === a.after) + 1 : 0; const nx = L[k], pv = L[k - 1]; if (nx && pv && nx.data.move && nx.data.move.min) moved.push({ day: a.day, id: nx.id, text: '「' + nx.data.name + '」那段查好的車是從「' + pv.data.name + '」出發，改成從「' + a.data.name + '」出發要重查' }); L.splice(k, 0, { id: 'new' + i, data: Object.assign({}, a.data, { day: a.day }) }); L.forEach((s, j) => (s.data.order = j + 1)); stops = stops.filter((s) => s.data.day !== a.day).concat(L); touch.add(a.day); });
    Object.entries(m.rt || {}).forEach(([id, v]) => { const s = stops.find((q) => q.id === id); if (s) Object.assign(s.data, v); });
    const R0 = R.resolve(o.stops, o.n, o.d.plan), R1 = R.resolve(stops, o.n, plan), days = []; let orders = 0; plan.goWas = Object.assign({}, plan.goWas);
    for (let d = 1; d <= o.n; d++) {
      if (!touch.has(d) && R.sign(R0, d, o.stops) === R.sign(R1, d, stops) && !(m.short && m.short === d)) continue;
      days.push(d); let L = dayOf(stops, d); const W0 = plan.goWas[d], real = L.filter((s) => !s.data.rent);
      /* 套用之後沒再動過，就從最早的時間開始算，來回切換不會越改越偏 */
      const same = W0 && W0.was && real.every((s) => W0.was[s.id] && W0.now && W0.now[s.id] === (o.stops.find((q) => q.id === s.id) || { data: {} }).data.arrive) && Object.keys(W0.was).every((id) => real.some((s) => s.id === id));
      if (same) { real.forEach((s) => Object.assign(s.data, { arrive: W0.was[s.id].arrive, autoAt: W0.was[s.id].autoAt })); if (!m.add && !L.some((s) => s.data.rent)) { real.forEach((s) => (s.data.order = W0.was[s.id].order)); L = dayOf(L, d); } }
      const first = same ? W0.was : Object.fromEntries(real.map((s) => [s.id, was0(s)]));
      const at = (list) => make(o, stops.filter((s) => s.data.day !== d).concat(list.map((s, i) => ({ id: s.id, data: Object.assign({}, s.data, { day: d, order: i + 1 }) }))), plan);
      const eta = (list) => { const e = {}; DD.day(at(list), d).routes.forEach((r) => r.rows.forEach((w) => (e[w.s.id] = w.eta))); return list.map((s) => e[s.id]); };
      if (R.plain(R1, d, stops) && same) delete plan.goWas[d];
      else {
        if (m.short === d) { const L0 = L, idx = R.free(L, R1, book(o), kind), car = (a, b) => R.driveMin(TH.plan.km(a, b) * 1.3) + 5, en = DD.ends(make(o, stops, plan), d), S = R.shorten(L, idx, R1.held[d] || (plan.go || {})[d] === 'car' ? car : (a, b) => TH.plan.leg(a, b).min, en.start, en.end); if (S !== L0) { L = S.map((s) => ({ id: s.id, data: Object.assign({}, s.data) })); orders++; } }
        if (!R.plain(R1, d, stops) || m.short === d) L = R.retime(L, R1, eta, book(o), kind, orders && m.short === d ? 1 : R.firstNew(L, R1));
        plan.goWas[d] = { was: first, now: {} };
      }
      L.forEach((s, i) => { s.data.order = i + 1; }); if (plan.goWas[d]) plan.goWas[d].now = Object.fromEntries(L.filter((s) => !s.data.rent).map((s) => [s.id, s.data.arrive || '']));
      stops = stops.filter((s) => s.data.day !== d).concat(L);
    }
    return { o2: make(o, stops, plan), days, orders, warn: R1.warn.filter((w) => days.includes(w.day)).concat(moved.filter((w) => (R1.leg[w.id] || {}).keep)) };
  };
  /** 存起來：只寫有變的欄位；排行程頁下方會出現「復原」 */
  W.save = async function (o, day, rtId, c, again, title) {
    const done = TH.edit.watch(o, day, rtId, again), ids = {};
    for (const s of c.o2.stops) { if (/^new/.test(s.id)) { ids[s.id] = (await TH.docs.save('stop', s.data, { trip: o.id })).id; continue; } const w = o.stops.find((q) => q.id === s.id), p = {}; ['arrive', 'autoAt', 'order', 'go'].forEach((k) => { if ((w.data[k] == null ? '' : w.data[k]) !== (s.data[k] == null ? '' : s.data[k])) p[k] = s.data[k] == null ? '' : s.data[k]; }); ['rt', 'rtBack'].forEach((k) => { if (JSON.stringify(w.data[k] || null) !== JSON.stringify(s.data[k] || null)) p[k] = s.data[k] || null; }); if (Object.keys(p).length && c.days.includes(s.data.day)) await TH.docs.patch(s.id, p); }
    for (const s of o.stops) if (!c.o2.stops.some((q) => q.id === s.id)) await TH.docs.remove(s.id);
    const t = await TH.docs.get(o.id), P = JSON.parse(JSON.stringify(t.data.plan || {})), N = c.o2.d.plan; ['go', 'goBack', 'goWas'].forEach((k) => { if (N[k] && Object.keys(N[k]).length) P[k] = N[k]; else delete P[k]; }); if (JSON.stringify(P) !== JSON.stringify(t.data.plan || {})) await TH.docs.patch(o.id, { plan: P });
    await again(); await done(title);
  };

  /* ---------- 排行程頁上的那一條 ---------- */
  const nameOf = (o, day, Q) => (Q.held[day] ? 'car' : ((o.d.plan || {}).go || {})[day] || 'transit');
  W.card = (o, day) => { const Q = DD.ride(o), m = nameOf(o, day, Q), L = dayOf(o.stops, day), rent = L.find((s) => s.data.rent === 'out'), back = L.find((s) => s.data.rent === 'in'), own = L.filter((s) => s.data.go).length + (((o.d.plan || {}).goBack || {})[day] ? 1 : 0);
    const sub = rent && back ? '租車到還車中間開車' : rent ? '租車以後開車' : back ? '還車以前開車' : Q.held[day] ? '租車中，自動開車' : m === 'rail' || m === 'bus' ? '打開 Google 地圖後，自己在選項勾' + (m === 'bus' ? '公車' : '電車') : SUB[m];
    return '<button class="vcard pad autob" id="ride_go">' + icon(IC[m], 22) + '<span class="grow"><b>這天' + (Q.held[day] && !rent && !back ? '開車' : rent || back ? '部分開車' : R.MODES[m]) + '</b><small>' + sub + (own ? '，' + own + ' 段另外選' : '') + '</small></span><span class="cap">更換</span>' + icon('chevron-right', 20) + '</button>'; };
  const going = (o, day, rtId) => TH.edit.sum(o, day, rtId);

  /* ---------- 選方式 ---------- */
  W.open = function (o, day, rtId, again) {
    const Q = DD.ride(o), cur = nameOf(o, day, Q), held = Q.held[day], all = o.stops.filter((s) => s.data.rent && s.data.day > 0).sort((a, b) => a.data.day - b.data.day || a.data.order - b.data.order), last = all[all.length - 1];
    const opt = (k) => { if (k === 'car' && Q.rent && !held && cur !== 'car') return '<div class="ti"><span class="bx">' + icon('car', 22) + '</span><span class="grow"><b>自駕</b><small>這天不在租車期間。要開車，把租車點提早或還車點延後</small></span></div>'; const o2 = k === cur ? o : W.change(o, { go: { [day]: k } }).o2, s = going(o2, day, rtId), q = DD.ride(o2), un = s.rt.rows.filter((r) => (q.leg[r.s.id] || {}).off).length; return '<button class="tk" data-go1="' + k + '" aria-pressed="' + (k === cur) + '"><span class="bx">' + icon(IC[k], 22) + '</span><span class="grow"><b>' + R.MODES[k] + '</b><small>' + (un ? un + ' 段路線還沒查到' : SUB[k]) + '</small></span><span class="gp2">' + hm(s.go) + '<small>' + (k === cur ? '現在' : '路上') + '</small></span></button>'; };
    const c = TH.sheet.open('<div class="v2" id="ride"><h1 class="serif">Day ' + day + ' 怎麼移動</h1>' + (held ? '<div class="note sm">' + icon('car', 20) + '<span>這天在租車期間，自動開車。要改的話，移動租車點或還車點；只改一段，就在時間軸點那一段。</span></div>' : '<div class="vcard rows">' + ['transit', 'rail', 'bus', 'car'].map(opt).join('') + '</div><p class="cap">選了會先給你看差別，按套用才會改。</p>') +
      '<h2 class="sec">租車</h2>' + (all.length ? '<div class="vcard rows">' + all.map((s) => '<div class="btw"><span class="grow"><b>Day ' + s.data.day + ' ' + esc(s.data.name) + '</b></span>' + (s.data.day === day ? '<button class="mini" data-off="' + s.id + '">拿掉</button>' : '') + '</div>').join('') + '</div>' : '<p class="cap">只有幾天開車時用。放了租車點，到還車點之前都會自動開車。</p>') +
      '<div class="two"><button class="vbtn soft" data-rent="out">' + icon('plus', 20) + '租車點</button><button class="vbtn ' + (last && last.data.rent === 'out' ? 'main' : 'soft') + '" data-rent="in"' + (all.length ? '' : ' disabled') + '>' + icon('plus', 20) + '還車點</button></div></div>');
    c.querySelectorAll('[data-go1]').forEach((b) => (b.onclick = () => { const k = b.dataset.go1; if (k === cur) return TH.sheet.close(); W.preview(o, day, rtId, { go: { [day]: k } }, R.MODES[k], again); }));
    c.querySelectorAll('[data-rent]').forEach((b) => (b.onclick = () => W.rent(o, day, rtId, b.dataset.rent, again)));
    c.querySelectorAll('[data-off]').forEach((b) => (b.onclick = () => W.preview(o, day, rtId, { del: [b.dataset.off] }, '拿掉' + o.stops.find((s) => s.id === b.dataset.off).data.name, again)));
  };

  /* ---------- 前後差別 ---------- */
  const legs = (o, day, rtId, S) => { const rt = S.rt, en = DD.ends(o, day), L = rt.rows.map((r) => [r.s.data.name, r.leg]); if (rt.back && en.end) L.push(['回 ' + en.end.name, rt.back]); return L.filter((x) => x[1]); };
  W.preview = function (o, day, rtId, m, title, again) {
    let short = false, asking = false, plainC, shortC, gain, canShort; const a = going(o, day, rtId), calc = () => { plainC = W.change(o, m); shortC = W.change(o, Object.assign({}, m, { short: day })); gain = Math.round(going(plainC.o2, day, rtId).go - going(shortC.o2, day, rtId).go); canShort = shortC.orders && gain >= 10; }, box = TH.sheet.open('<div class="v2" id="ridep"></div>'), el = TH.$('#ridep', box);
    const draw = () => {
      const c = short ? shortC : plainC, b = going(c.o2, day, rtId), T = E.compare(a, b), ml = (S) => S.rt.rows.map((r) => ({ id: r.s.id, name: r.s.data.name, at: r.arrive, food: kind(r.s.data) === 'food' })), late = E.lateMeals(ml(a), ml(b)).concat(b.rt.rows.filter((r) => r.late).map((r) => r.s.data.name + '：趕不上 ' + D.T(r.arrive) + '，最快 ' + D.T(r.eta) + ' 到')), other = c.days.filter((d) => d !== day), L = legs(c.o2, day, rtId, b), pend = L.filter((x) => x[1].pend).length, Q = DD.ride(c.o2), off = b.rt.rows.filter((r) => (Q.leg[r.s.id] || {}).off), tk = T.filter((r) => r.was !== r.now), car = L.some((x) => x[1].car);
      el.innerHTML = '<h1 class="serif">' + esc(title) + '</h1><p class="cap">Day ' + day + '，還沒套用' + (asking ? '。正在查實際開車時間…' : '') + '</p>' + (tk.length ? '<div class="vcard rows cmp3">' + tk.map((r) => '<div><span class="cap">' + r.name + '</span><span><s>' + r.was + '</s><b>' + r.now + '</b></span><em class="' + (r.good > 0 ? 'ok' : r.good < 0 ? 'no' : '') + '">' + r.diff + '</em></div>').join('') + '</div>' : '<div class="vcard pad"><p>這天的時間不變。</p></div>') +
        (canShort ? '<button class="vcard pad autob" id="rp_s" aria-pressed="' + short + '">' + icon(short ? 'check' : 'arrow-up-down', 22) + '<span class="grow"><b>' + (short ? '已換成比較順的順序' : '換個順序，路上再少 ' + hm(gain)) + '</b><small>' + (short ? '再按一次回到原本的順序' : '只換沒訂位的景點，三餐位置不動') + '</small></span></button>' : '') +
        (late.length ? '<div class="note amber sm"><span>' + late.map(esc).join('<br>') + '</span></div>' : '') + c.warn.map((w) => '<div class="note amber sm"><span>' + (w.day === day ? '' : 'Day ' + w.day + '：') + esc(w.text) + '</span></div>').join('') +
        (off.length ? '<div class="note amber sm"><span>' + off.length + ' 段查好的是' + [...new Set(off.map((r) => Q.leg[r.s.id].off))].join('、') + '，還沒有別的走法，先照原本的：' + esc(off.map((r) => r.s.data.name).join('、')) + '</span></div>' : '') + (pend ? '<div class="note amber sm"><span>' + pend + ' 段還沒有確定的路線，時間是用距離估的</span></div>' : '') +
        '<h2 class="sec">每一段</h2><div class="vcard rows">' + L.map((x) => '<div class="ti">' + icon(TH.look.legIcon(x[1]), 20) + '<span class="grow"><b>' + esc(x[0]) + '</b><small>' + esc(DD.legTxt(x[1])) + '</small></span></div>').join('') + '</div>' +
        (other.length ? '<h2 class="sec">其他天也會變</h2><div class="vcard rows">' + other.map((d) => { const p = TH.edit.sum(o, d), q = TH.edit.sum(c.o2, d); return '<div class="btw"><span class="grow"><b>Day ' + d + '</b><small>路上 ' + hm(p.go) + ' → ' + hm(q.go) + '，' + D.T(q.end) + ' 結束</small></span></div>'; }).join('') + '</div>' : '') +
        (car ? '<p class="cap">租車費、油錢、過路費、停車費另外算，在「預估花費」。營業時間沒有重查，提早到的地方請再看一次。</p>' : '') + '<button class="vbtn main" id="rp_ok">套用</button><button class="vbtn ghost" id="rp_no">不改</button>';
      TH.$('#rp_no', el).onclick = () => TH.sheet.close(); const s = TH.$('#rp_s', el); if (s) s.onclick = () => { short = !short; draw(); };
      TH.$('#rp_ok', el).onclick = async (e) => { e.target.disabled = true; try { TH.sheet.close(); await W.save(o, day, rtId, c, again, title); } catch (x) { console.error(x); TH.toast('儲存失敗：' + x.message, 4000); again(); } };
    };
    calc(); const c0 = plainC, D1 = c0.days.filter((d) => { const Q = DD.ride(c0.o2); return dayOf(c0.o2.stops, d).some((s) => (Q.leg[s.id] || {}).mode === 'car'); }); asking = D1.length > 0 && navigator.onLine; draw();
    /* 先用距離估，查到 Google 的實際開車時間再重算一次；查不到就用估的 */
    if (asking) W.ask(c0.o2, D1, true).then((v) => { m = Object.assign({}, m, { rt: v }); }).catch((e) => console.warn('開車時間', e.message)).then(() => { asking = false; if (el.isConnected) { calc(); draw(); } });
  };

  /* ---------- 租車點、還車點 ---------- */
  W.rent = function (o, day, rtId, k, again) {
    const t = k === 'out' ? '租車' : '還車', L = dayOf(o.stops, day), en = DD.ends(o, day), seen = {}, P = [];
    const add = (x, after) => { if (D.located(x) && !seen[x.name]) { seen[x.name] = 1; P.push({ name: x.name.replace(/ 放行李$/, ''), ja: x.ja || '', lat: +x.lat, lng: +x.lng, after }); } };
    const meal = L.length && /早餐/.test(L[0].data.name) ? L[0].id : ''; L.filter((s) => /move/.test(kind(s.data)) && !s.data.rent).forEach((s) => add(s.data, s.id)); if (en.start) add(en.start, meal); if (en.end && en.end !== en.start) add(en.end, (L[L.length - 1] || {}).id || '');
    const c = TH.sheet.open('<div class="v2"><h1 class="serif">在哪裡' + t + '</h1><p class="cap">Day ' + day + '。搜尋租車公司的分店，或先用附近的車站、機場。</p><form class="xbar" id="rq"><input type="search" id="rq_i" placeholder="例如 松山站 租車" enterkeyhint="search"><button class="vbtn main">找</button></form><div id="rq_l"></div></div>'), box = TH.$('#rq_l', c);
    const show = (A) => { box.innerHTML = A.length ? '<div class="vcard rows">' + A.map((p, i) => '<button class="tk" data-k="' + i + '"><span class="grow"><b>' + esc(p.name) + '</b>' + (p.sub ? '<small>' + esc(p.sub) + '</small>' : '') + '</span>' + icon('chevron-right', 20) + '</button>').join('') + '</div>' : '<p class="cap">找不到，換個寫法，或加上城市名。</p>'; box.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => place(A[+b.dataset.k]))); };
    if (P.length) show(P);
    TH.$('#rq', c).onsubmit = async (e) => { e.preventDefault(); const q = TH.$('#rq_i', c).value.trim(); if (!q) return; box.innerHTML = '<p class="cap">查詢中…</p>'; try { show((await TH.api('places.search', { q, city: String(o.d.city || '').split(/[、,]/)[0] })).cands.map((g) => ({ name: g.gname, sub: g.addr, lat: g.lat, lng: g.lng, gid: g.gid }))); } catch (x) { box.innerHTML = '<p class="cap">查詢失敗：' + esc(x.message) + '</p>'; } };
    function place(p) {
      const near = p.after !== undefined ? p.after : k === 'out' ? meal : (L[L.length - 1] || {}).id || '', s = TH.sheet.open('<div class="v2"><h1 class="serif">' + t + '：' + esc(p.name) + '</h1><label class="f"><span>排在哪裡</span><select id="rn_a"><option value="">一早，第一站之前</option>' + L.map((q) => '<option value="' + q.id + '"' + (q.id === near ? ' selected' : '') + '>' + esc(q.data.name) + ' 之後</option>').join('') + '</select></label><label class="f"><span>辦手續要多久</span><select id="rn_s">' + [[15, '15 分'], [20, '20 分'], [30, '30 分'], [45, '45 分'], [60, '1 小時']].map((q) => '<option value="' + q[0] + '"' + (q[0] === (k === 'out' ? 30 : 20) ? ' selected' : '') + '>' + q[1] + '</option>').join('') + '</select></label><button class="vbtn main" id="rn_ok">看前後差別</button></div>');
      TH.$('#rn_ok', s).onclick = () => W.preview(o, day, rtId, { add: [{ day, after: TH.$('#rn_a', s).value, data: { name: t + '：' + p.name, ja: p.ja || '', cat: '交通據點', stay: +TH.$('#rn_s', s).value, stayLocked: true, lat: p.lat, lng: p.lng, gid: p.gid || '', geoLevel: '精準', rent: k, track: rtId || '' } }] }, t + '：' + p.name, again);
    }
  };

  /* ---------- 只改一段 ---------- */
  W.leg = function (o, day, rt, id, rtId, again) {
    const i = rt.rows.findIndex((r) => r.s.id === id), end = id === 'back', en = DD.ends(o, day), to = end ? en.end : rt.rows[i].s.data, from = end ? (rt.rows[rt.rows.length - 1] || { s: {} }).s.data : i ? rt.rows[i - 1].s.data : en.start, Q = DD.ride(o), own = end ? (((o.d.plan || {}).goBack || {})[day] || '') : to.go || '', mk = (v) => (end ? { back: { [day]: v } } : { leg: { [id]: v } });
    const of = (v) => { const q = TH.edit.sum(W.change(o, mk(v)).o2, day, rtId).rt, r = end ? q.back : (q.rows.find((w) => w.s.id === id) || {}).leg; return r; }, held = Q.held[day], opts = [['', '跟這天一樣'], ['walk', '走路'], ['rail', '電車'], ['bus', '公車'], ['car', '開車'], ['taxi', '計程車']].filter((x) => x[0] !== 'car' || held || !Q.rent);
    const c = TH.sheet.open('<div class="v2" id="ridel"><h1 class="serif">怎麼去 ' + esc(to.name) + '</h1>' + (from ? '<p class="cap">從 ' + esc(from.name) + ' 出發，只改這一段</p>' : '') + '<div class="vcard rows">' + opts.map(([v, n]) => { const l = of(v); return '<button class="tk" data-v="' + v + '" aria-pressed="' + (v === own) + '"><span class="bx">' + icon(v ? IC[v] : TH.look.legIcon(l || { mode: '' }), 22) + '</span><span class="grow"><b>' + n + '</b><small>' + esc(l ? DD.legTxt(l) + (l.pend ? '（路線待查）' : '') : '算不出來') + '</small></span>' + (v === own ? icon('check', 20) : '') + '</button>'; }).join('') + '</div><a class="vbtn soft" target="_blank" rel="noopener" href="' + esc(DD.nav(to, from, DD.how(end ? rt.back : rt.rows[i].leg))) + '">' + icon('map', 20) + '用 Google 地圖看</a>' + (/日本/.test(o.d.country || '') && from ? '<button class="vbtn soft" id="rl_y">' + icon('train-front', 20) + '查乘換案內（班次、月台）</button>' : '') + (end ? '' : '<button class="vbtn ghost" id="rl_f">填路線或班次</button>') + '</div>');
    c.querySelectorAll('[data-v]').forEach((b) => (b.onclick = async () => { TH.sheet.close(); if (b.dataset.v === own) return; await W.save(o, day, rtId, W.change(o, mk(b.dataset.v)), again, '這一段改好了'); }));
    const y = TH.$('#rl_y', c); if (y) y.onclick = () => { const r = end ? null : rt.rows[i], last = rt.rows[rt.rows.length - 1], arr = r && (r.s.data.arrive || r.arrive != null), hm = arr ? r.s.data.arrive || D.T(r.arrive) : last && last.leave != null ? D.T(last.leave) : '18:00'; TH.kit((T) => T.trains(o, { from, to, kind: arr ? 'arr' : 'dep', time: hm, date: DD.dateIso(o.d, day), noBus: ((end ? Q.back[day] : Q.leg[id]) || {}).mode === 'rail' })); };
    const f = TH.$('#rl_f', c); if (f) f.onclick = () => TH.stays.leg(o, rt.rows[i].s, from, again);
  };

  /* ---------- 查真實交通時間：照每一段的方式問 Google；查好班次的那幾段不問 ---------- */
  W.ask = async function (o, days, carOnly) {
    const Q = DD.ride(o), ll = (p) => ({ lat: +p.lat, lng: +p.lng }), A = [], mode = (l, r) => (DD.how(l) === 'walking' ? { mode: 'WALK' } : DD.how(l) === 'driving' ? { mode: 'DRIVE' } : r.mode === 'rail' ? { mode: 'TRANSIT', allow: ['RAIL'] } : r.mode === 'bus' ? { mode: 'TRANSIT', allow: ['BUS'] } : { mode: 'TRANSIT' });
    days.forEach((day) => { const en = DD.ends(o, day), want = (l) => l && !l.set && (!carOnly || (DD.how(l) === 'driving' && !l.real)); DD.day(o, day).routes.forEach((rt) => { let at = en.start; rt.rows.forEach((r) => { const x = r.s.data; if (D.located(at) && D.located(x) && want(r.leg)) A.push({ id: r.s.id, a: at, b: x, r: Q.leg[r.s.id], l: r.leg }); if (D.located(x)) at = x; }); const L = rt.rows[rt.rows.length - 1]; if (rt.back && D.located(at) && D.located(en.end) && want(rt.back)) A.push({ id: L.s.id, back: 1, a: at, b: en.end, r: Q.back[day], l: rt.back }); }); });
    const out = {}, U = A.filter((x, i) => A.findIndex((y) => y.id === x.id && y.back === x.back) === i).slice(0, 25); if (!U.length) return out; const r = await TH.api('routes.legs', { legs: U.map((x) => Object.assign({ from: ll(x.a), to: ll(x.b) }, mode(x.l, x.r))) });
    U.forEach((x, i) => { const g = r.legs[i]; if (!g) return; const v = Object.assign({ k: TH.plan.legKey(x.a, x.b), at: TH.now() }, g, /rail|bus/.test(x.r.mode) ? { pref: x.r.mode } : {}); out[x.id] = Object.assign({}, out[x.id], x.back ? { rtBack: v } : { rt: v }); }); return out;
  };
  W.query = async function (o, day) { const v = await W.ask(o, [day]), k = Object.keys(v); for (const id of k) await TH.docs.patch(id, v[id]); return k.length; };
  W.bind = (view, o, day, rt, rtId, again) => { const b = view.querySelector('#ride_go'); if (b) b.onclick = () => W.open(o, day, rtId, again); view.querySelectorAll('[data-ride]').forEach((e) => { const f = () => W.leg(o, day, rt, e.dataset.ride, rtId, again); e.onclick = f; e.onkeydown = (k) => { if (k.key === 'Enter') f(); }; }); };
})();
