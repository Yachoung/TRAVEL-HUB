/* 由程式補滿整趟（使用者 12/25）。算法在 js/lib/complete.js；這裡管資料、連線、預覽和寫入。
 * 網址 #/plan/<旅程編號>/auto。按「照這樣排」之前什麼都不會改；排完可以一鍵回到之前。
 * 旅程上存：plan.times {天: {start, end}} 每天出門、最晚回來；plan.mealOff {天: ['午餐'…]} 使用者不要的餐，之後不再補 */
(function () {
  'use strict';
  const { esc, icon } = TH, D = window.TH_DAY, C = window.TH_COMPLETE, F = window.TH_FILL, X = window.TH_TAX, DD = TH.dd, A = (TH.auto = {}), W = {}, G = {};
  const MEALS = ['早餐', '午餐', '晚餐'], r5 = (n) => Math.round(n / 5) * 5, hm = DD.stayTxt;
  const gurl = (p) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.name) + (p.gid ? '&query_place_id=' + encodeURIComponent(p.gid) : '');
  /** 這一站是哪一餐（咖啡甜點不算正餐） */
  A.mealOf = (x, at) => { if (x.meal) return x.meal; const m = /(早餐|午餐|晚餐)/.exec(x.name || ''); if (m) return m[1]; if (TH.look.kind(x) !== 'food' || X.catOf(x.cat, x.name) === '咖啡甜點' || at == null) return ''; return at < 630 ? '早餐' : at < 900 ? '午餐' : at >= 990 ? '晚餐' : ''; };
  A.mealOff = (o, day) => ((o.d.plan && o.d.plan.mealOff) || {})[day] || [];
  const plan = async (id, f) => { const t = await TH.docs.get(id), p = JSON.parse(JSON.stringify(t.data.plan || {})); f(p); await TH.docs.patch(id, { plan: p }); };
  /** 使用者刪掉（或移走）某一餐：記下來，之後不再補、也不再提醒 */
  A.skipMeal = (o, day, meal) => (meal ? plan(o.id, (p) => { const m = (p.mealOff = p.mealOff || {}); m[day] = [...new Set((m[day] || []).concat(meal))]; }) : null);

  /* ---------- 把旅程換成算法看得懂的樣子 ---------- */
  function input(o, st) {
    if (st.bases) o = Object.assign({}, o, { d: Object.assign({}, o.d, { plan: Object.assign({}, o.d.plan, { bases: st.bases }) }) }); const many = ((o.d.plan && o.d.plan.bases) || []).length > 0;
    const limit = o.members.length ? DD.limitOf(o, { members: [] }) : o.stepLimit, booked = (s) => DD.booked(o, s.id), guess = many ? ((o.d.plan || {}).bases).some((b) => b.guess) : !o.base || o.base.guess, fake = st.center && { name: '住宿（還沒訂）', lat: st.center.lat, lng: st.center.lng };
    const days = [], free = [], fest = [], lost = [], gone = [];
    const stop = (s) => { const x = s.data, c = X.catOf(x.cat, x.name), g = G[s.id]; return { id: s.id, name: x.name, lat: D.located(x) ? +x.lat : null, lng: +x.lng, stay: Number(x.stay) || 60, steps: X.steps(c), cat: c, kind: TH.look.kind(x), icon: A.why(o, st, s) !== '' || st.keep.has(s.id), periods: g ? g.periods : null, arrive: null, meal: '' }; };
    for (let day = 1; day <= o.n; day++) {
      const E = DD.ends(o, day), tr = o.tracks.some((t) => t.data.day === day), rt = DD.day(o, day).routes[0], L = rt ? rt.rows : [], T0 = st.times[day], off = (st.mealOff[day] || []).slice(), iso = DD.dateIso(o.d, day), pins = [];
      L.forEach((r, ri) => {
        const s = r.s, x = s.data, k = TH.look.kind(x), meal = A.mealOf(x, r.arrive), auto = x.arrive && x.arrive === x.autoAt;
        if (x.auto && x.meal && !x.must && !x.locked && !booked(s) && (!x.arrive || auto)) { gone.push(s.id); return; }   // 上次程式補的餐，重新找
        if (meal && off.includes(meal) && !x.must && !booked(s)) { gone.push(s.id); return; }
        const keep = st.lock.has(day) || tr || x.locked || booked(s) || (x.arrive && !auto) || k === 'move' || k === 'hotel' || meal || !D.located(x);
        if (!keep) { if (X.isFest(x.name)) fest.push(s); else free.push(stop(s)); return; }
        const q = stop(s), m = x.move; q.pin = true; q.meal = meal; if (m && +m.min) q.mv = { min: +m.min, steps: m.steps == null ? 900 : +m.steps, prev: ri ? L[ri - 1].s.id : '', hard: /\d{1,2}:\d{2}/.test(m.note || '') || TH.look.legIcon(m) === 'plane', fly: TH.look.legIcon(m) === 'plane', dep: D.M((/(\d{1,2}:\d{2}) *→/.exec(m.note || '') || [])[1]) }; q.arrive = x.arrive && !auto ? D.M(x.arrive) : meal === '午餐' ? 720 : meal === '晚餐' ? 1080 : null; pins.push(q);
      });
      const first = pins[0], last = pins[pins.length - 1], hub1 = first && first.kind === 'move' && first.arrive != null, hub2 = day === o.n && last && last.kind === 'move' && last.arrive != null, edge = day === 1 || day === o.n;
      const base = day === 1 && hub1 ? null : E.start || (many ? (day === 1 ? E.end : null) : fake), endBase = hub2 ? null : E.end || (day === o.n ? E.start : null) || (many ? null : fake);
      let start = T0 && T0.start ? D.M(T0.start) : day === 1 ? 840 : 510, end = T0 && T0.end ? D.M(T0.end) : day === o.n ? 780 : 1230;
      if (day === 1 && hub1) { start = first.arrive; off.push('早餐'); } else if (first && first.arrive != null && !(T0 && T0.start)) { const l = D.located(base) && first.lat != null ? TH.plan.leg(base, first).min : 0; start = Math.min(start, first.arrive - l - (off.includes('早餐') || first.meal === '早餐' ? 0 : 45)); }
      if (hub2) end = last.arrive + last.stay; else if (last && last.arrive != null && !(T0 && T0.end)) end = Math.max(end, last.arrive + last.stay + (D.located(endBase) && last.lat != null ? TH.plan.leg(last, endBase).min : 0));   // 自己約好的最後一站就是這麼晚，不算晚回來
      const bag = E.swap && !L.some((r) => TH.look.kind(r.s.data) === 'hotel') && D.located(E.end) ? { name: E.end.name, lat: +E.end.lat, lng: +E.end.lng } : null;
      days.push({ day, start, end: Math.max(end, start + 60), set: !!T0, edge, base, endBase, bag, off, skip: st.lock.has(day) || tr, pins, weekday: iso ? new Date(iso + 'T00:00:00Z').getUTCDay() : null, iso, guess: edge && !T0 && !(day === 1 ? hub1 : hub2) });
    }
    o.stops.filter((s) => !s.data.day || s.data.day > o.n).forEach((s) => { if (!D.located(s.data)) lost.push(s); else if (X.isFest(s.data.name)) fest.push(s); else if (TH.look.kind(s.data) !== 'food') free.push(stop(s)); });
    st.adds.forEach((p) => { const c = X.catOf(p.cat, p.name); free.push({ id: p.key, name: p.name, lat: +p.lat, lng: +p.lng, stay: X.stay(c), steps: X.steps(c), cat: c, icon: true, periods: null, arrive: null, meal: '' }); });
    const ny = (iso) => /^(12-29|12-30|12-31|01-01|01-02|01-03)$/.test((iso || '').slice(5)), jp = /日本/.test(o.d.country || '');
    return { I: { days, stops: free.filter((s) => !st.out.has(s.id)), limit, leg: TH.plan.leg, avoid: (s, day) => jp && ny(days[day - 1].iso) && /博物館|見學|城/.test(s.cat) }, fest, lost, gone, guess, limit, ny: jp && days.some((d) => ny(d.iso)) };
  }
  /** 為什麼算指標景點（空白＝不是） */
  A.why = (o, st, s) => { const x = s.data, g = G[s.id]; if (x.must) return '你標了必去'; const q = st.icons.find((p) => (x.wd && p.id === x.wd) || p.name === x.name); if (q) return '維基百科有 ' + q.pop + ' 種語言介紹'; return C.famous(g) ? 'Google ' + Number(g.count).toLocaleString() + ' 則評論，' + g.rating + ' 分' : ''; };

  /* ---------- 連線：景點庫、Google 熱門程度和營業時間 ---------- */
  async function lookup(o, st, redraw) {
    const areas = [...new Set(((o.d.plan && o.d.plan.areas) || []).concat(String(o.d.city || '').split(/[、,，\/ ]+/)).filter(Boolean))].slice(0, 4); let lib = [];
    st.msg = '正在查哪些是熱門景點…'; redraw();
    for (const a of areas) { try { lib = lib.concat((await TH.api('places.list', { area: a })).places); st.icons = st.icons.concat(C.iconSet(lib.filter((x) => x.area === a), X.isFest)); } catch (e) { st.err = e.message; } }
    const has = (p) => o.stops.some((s) => (p.id && s.data.wd === p.id) || (p.gid && s.data.gid === p.gid) || s.data.name === p.name || (p.lat != null && D.located(s.data) && C.dist(p, s.data) < 0.12)); st.rec = [];
    const rec = (p, why) => { if (!has(p) && !st.rec.some((q) => q.name === p.name || C.dist(p, q) < 0.12)) st.rec.push(Object.assign({ key: 'r:' + (p.gid || p.id), why }, p)); };
    st.icons.forEach((p) => p.lat !== '' && p.lat != null && rec({ id: p.id, name: p.name, ja: p.ja || '', cat: p.cat, area: p.area, lat: +p.lat, lng: +p.lng }, '維基百科有 ' + p.pop + ' 種語言介紹'));
    if (st.center) try { const r = await TH.api('places.nearby', { lat: st.center.lat, lng: st.center.lng, radius: 3000, max: 20, types: ['tourist_attraction', 'museum', 'park', 'observation_deck', 'historical_landmark', 'market'] }); r.places.filter((p) => p.lat != null && C.famous(p)).forEach((p) => rec({ gid: p.gid, name: p.name, cat: X.catOf(p.type || '景點', p.name), lat: p.lat, lng: p.lng }, 'Google ' + p.count.toLocaleString() + ' 則評論，' + p.rating + ' 分')); } catch (e) { st.err = e.message; }
    redraw();
    const L = o.stops.filter((s) => D.located(s.data) && TH.look.kind(s.data) === 'sight' && !X.isFest(s.data.name)).slice(0, 30); let n = 0;
    for (const s of L) {
      st.msg = '正在查營業時間 ' + ++n + '/' + L.length; redraw(true);
      if (G[s.id]) continue;
      try { const x = s.data, gid = x.gid || (await TH.api('places.matchGoogle', { q: [x.ja || x.name, x.area || ''].join(' ').trim(), lat: x.lat, lng: x.lng, wd: x.wd || '' })).gid; if (!gid) continue; const g = await TH.api('places.google', { gid }); if (D.located(g) && C.dist(x, g) > 1.5) continue; G[s.id] = Object.assign({ gid }, g); if (DD.putHours) DD.putHours(gid, g); }
      catch (e) { st.err = e.message; if (/權杖|額度|上限|HTTP 429|網路/.test(e.message)) break; }
    }
    st.msg = ''; redraw();
  }

  /* ---------- 預覽 ---------- */
  A.page = async function (view, id) {
    const o = await DD.load(id); if (!o) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    if (!o.edit) return TH.go('#/plan/' + id);
    TH.setTitle('補滿整趟行程', '#/plan/' + id);
    const pts = o.stops.filter((s) => D.located(s.data) && TH.look.kind(s.data) === 'sight').map((s) => ({ name: s.data.name, lat: +s.data.lat, lng: +s.data.lng })), pl = o.d.plan || {}, ctr = pts.length ? TH.plan.centerOf(pts) : null;
    if (!pts.length) { view.innerHTML = '<div class="empty"><p>先選幾個想去的景點，程式才能接著排。</p><button class="btn" id="go">挑景點</button></div>'; TH.$('#go', view).onclick = () => TH.go('#/plan/' + id + '/wizard'); return; }
    const st = (W[id] = { times: JSON.parse(JSON.stringify(pl.times || {})), mealOff: JSON.parse(JSON.stringify(pl.mealOff || {})), keep: new Set(), out: new Set(), lock: new Set(), adds: [], icons: [], rec: [], center: ctr.c, msg: '', err: '', all: false });
    let R, Q; const alive = () => W[id] === st && view.querySelector('#auto');
    const calc = () => { Q = input(o, st); R = C.run(Q.I); };
    const nameOf = (i) => { const s = o.stops.find((q) => q.id === i), a = st.adds.find((q) => q.key === i); return s ? s.data.name : a ? a.name : ''; };
    const dayCard = (d) => {
      const c = Q.I.days[d.day - 1], off = st.mealOff[d.day] || [], see = d.items.filter((x) => x.type === 'stop' && !x.s.meal && x.s.kind !== 'move' && x.s.kind !== 'hotel');
      const li = d.items.map((x) => '<li class="' + (x.type === 'meal' || (x.s && x.s.meal) ? 'ml' : '') + '"><time>' + D.T(r5(x.at)) + '</time><span>' + (x.type === 'meal' ? x.meal + (x.meal === '早餐' ? '，隨意吃' : '') : x.type === 'bag' ? '到 ' + esc(x.name) + ' 放行李' : esc(x.name)) + (x.type === 'stop' && x.s.icon ? '<em>指標</em>' : '') + (d.closed.includes(x.id) ? '<small class="hot">這天可能沒開</small>' : '') + '</span></li>').join('');
      return '<section class="vcard pad au"><div class="btw"><h2>Day ' + d.day + '<small>' + esc(TH.plan.dateOf(o.d, d.day)) + '</small></h2><button class="lk" data-lock="' + d.day + '" aria-pressed="false">不要動這天</button></div>' +
        '<div class="set"><label><span>出門</span><input type="time" data-ts="' + d.day + '" value="' + D.T(r5(d.start)) + '"></label><label><span>' + (c.endBase ? '回到住宿' : '結束') + '</span><input type="time" data-te="' + d.day + '" value="' + D.T(r5(d.end)) + '"></label></div>' +
        (d.early ? '<p class="cap">這天車程約 ' + hm(r5(d.travel)) + '、走路不多，所以早一點出門</p>' : '') + (c.guess ? '<p class="cap">還沒填' + (d.day === 1 ? '抵達' : '回程') + '班機，先用這個時間算，可以直接改</p>' : '') +
        (see.length ? '' : '<p class="cap">' + (c.edge ? '還沒排景點' : '景點不夠，這天先空著，可以從上面加熱門景點') + '</p>') + '<ol>' + li + '</ol>' +
        '<div class="vchips meals">' + MEALS.map((m) => '<button data-meal="' + m + '" data-d="' + d.day + '" aria-pressed="' + !off.includes(m) + '">' + m + '</button>').join('') + '</div><p class="cap">約 ' + d.steps.toLocaleString() + ' 步，路上 ' + hm(r5(d.travel)) + (d.idle >= 45 ? '，還有約 ' + hm(Math.round(d.idle / 15) * 15) + '可以補咖啡或購物' : '') + '</p></section>';
    };
    const draw = () => {
      const n = R.days.reduce((m, d) => m + d.seq.length, 0), zones = pts.filter((p) => Q.I.days[1] && D.located(Q.I.days[1].base) && C.dist(p, Q.I.days[1].base) > 60).length, base = o.base && !o.base.guess && o.base.lat != null ? o.base : null;
      let hotel = ''; if (!base && !(pl.bases || []).some((b) => b.lat != null)) hotel = '<b>還沒訂住宿</b><br>先用「到各景點移動最少的位置」來算。訂好後再按一次，會更準'; else if (base && !(pl.bases || []).length) { const alt = C.run(Object.assign({}, Q.I, { days: Q.I.days.map((d) => Object.assign({}, d, { base: d.base && st.center, endBase: d.endBase && st.center })) })), save = R.travel - alt.travel; if (save >= 60 && save > R.travel * 0.15) hotel = '<b>住宿可以更順路</b><br>改住景點中間的位置，整趟大約少搭 ' + hm(r5(save)) + '的車'; }
      const cut = st.bases || (pl.bases || []).length ? null : window.TH_BASES.split(o.stops.filter((s) => D.located(s.data) && !st.out.has(s.id) && TH.look.kind(s.data) === 'sight' && !X.isFest(s.data.name)).map((s) => ({ name: s.data.name, lat: +s.data.lat, lng: +s.data.lng, stay: s.data.stay })), o.n, Q.I.days[0].base === null && Q.I.days[0].pins[0], (Q.I.days[o.n - 1].pins || []).slice(-1)[0]);
      if (cut) { const ck = JSON.stringify([cut, R.travel, R.drop.length]), r2 = st.cutK === ck ? st.cutR : (st.cutR = C.run(input(o, Object.assign({}, st, { bases: cut })).I)); st.cutK = ck; st.cut = cut; hotel = '<b>景點分成 ' + cut.length + ' 個相隔很遠的區域</b><br>' + cut.map((b) => esc(b.name) + ' ' + (b.to - b.from + 1) + ' 晚').join(' → ') + (R.travel - r2.travel >= 30 ? '，路上約少 ' + hm(r5(R.travel - r2.travel)) : '') + (r2.drop.length < R.drop.length ? '，少拿掉 ' + (R.drop.length - r2.drop.length) + ' 個景點' : ''); }
      else if (st.bases) hotel = ''; else if (zones >= 3 && !(pl.bases || []).length) hotel += (hotel ? '<br>' : '') + '<b>有 ' + zones + ' 個景點離住宿超過 60 公里</b>，建議分兩個地方住';
      const drops = R.drop.map((d) => ({ id: d.id, name: d.name, why: d.save >= 10 ? '拿掉可以少搭約 ' + d.save + ' 分的車' : '時間或步數排不下' }));
      const odd = o.stops.filter((s) => s.data.wd && s.data.cat === '其他' && X.catOf('其他', s.data.name) === '其他' && !s.data.must && !X.isFest(s.data.name) && !st.out.has(s.id) && !st.keep.has(s.id) && D.located(s.data)), airy = R.days.filter((d) => d.idle >= 120 || (!Q.I.days[d.day - 1].edge && !d.seq.length)).length;
      view.innerHTML = '<div class="v2 plan" id="auto"><div><h1 class="serif">幫你排好了</h1><p class="cap" id="au_m">' + (st.msg ? esc(st.msg) : '排進 ' + n + ' 站' + (drops.length ? '，建議拿掉 ' + drops.length + ' 個' : '') + '。確認後才會改行程') + '</p></div><button class="vbtn soft" id="au_map">' + icon('map', 20) + '在地圖上看每天怎麼走</button>' +
        (st.err ? '<div class="note amber sm"><span>有些資料沒查到：' + esc(st.err) + '</span></div>' : '') +
        (hotel ? '<div class="note amber">' + icon('hotel', 22) + '<span class="grow">' + hotel + '</span>' + (cut ? '<button id="au_cut">分開住</button>' : '<button id="au_h">找飯店</button>') + '</div>' : '') +
        (st.bases ? '<section class="vcard pad"><h2>分 ' + st.bases.length + ' 個地方住</h2>' + st.bases.map((b, i) => TH.stays.row(o, b, i, st.bases.length)).join('') + (TH.stays.msg(o, st.bases) ? '<p class="hot">' + TH.stays.msg(o, st.bases) + '</p>' : '') + '<p class="cap">還沒訂，先用景點中間的位置算。換飯店那天先去放行李，只排附近。</p><button class="vbtn ghost" id="au_one">改回住同一間</button></section>' : '') +
        (R.stuck.length ? '<section class="vcard pad"><h2>這幾天排太滿，請你決定</h2><p class="cap">剩下的都是指標景點或必去，程式不會自己刪。</p>' + R.stuck.map((x) => '<div class="ckr"><span class="grow"><b>Day ' + x.day + '，' + x.why + '</b>' + (x.ids.length ? '' : '<small>這天都是約好時間或訂好的，要到排行程裡改</small>') + '</span></div><div class="vchips">' + x.ids.map((i) => '<button data-out="' + esc(i) + '">拿掉 ' + esc(nameOf(i)) + '</button>').join('') + '</div>').join('') + '</section>' : '') +
        (drops.length || st.keep.size || st.out.size ? '<section class="vcard pad"><h2>建議拿掉</h2><p class="cap">排不下，從最繞路的開始挑。會放回待排，不會刪除。</p>' + drops.map((d) => '<div class="ckr"><span class="grow"><b>' + esc(d.name) + '</b><small>' + d.why + '</small></span><button data-keep="' + esc(d.id) + '">我要去</button></div>').join('') +
          [...st.keep].map((i) => '<div class="ckr"><span class="grow"><b>' + esc(nameOf(i)) + '</b><small>你說要去，已經排進去</small></span><button data-unkeep="' + esc(i) + '">改回建議</button></div>').join('') + [...st.out].map((i) => '<div class="ckr"><span class="grow"><b>' + esc(nameOf(i)) + '</b><small>你拿掉的，會放回待排</small></span><button data-back="' + esc(i) + '">放回來</button></div>').join('') + '</section>' : '') +
        (Q.fest.length || Q.lost.length ? '<section class="vcard pad"><h2>沒有排進去</h2>' + Q.fest.map((s) => '<div class="ckr"><span class="grow"><b>' + esc(s.data.name) + '</b><small>' + esc((s.data.desc ? s.data.desc + '。' : '') + '這是活動，日期對得上才去得成') + '</small></span></div>').join('') + Q.lost.map((s) => '<div class="ckr"><span class="grow"><b>' + esc(s.data.name) + '</b><small>還沒定位，算不出路線</small></span></div>').join('') + '</section>' : '') +
        (odd.length ? '<section class="vcard pad"><h2>這幾個可能不是景點</h2><p class="cap">之前引導時自動勾的，看看要不要留。</p>' + odd.map((s) => '<div class="ckr"><span class="grow"><b>' + esc(s.data.name) + '</b><small>' + esc(s.data.desc || '') + '</small></span><button data-out="' + s.id + '">拿掉</button></div>').join('') + '</section>' : '') +
        (st.rec.length || st.adds.length ? '<section class="vcard pad"><h2>這裡的熱門景點，你還沒選</h2>' + (airy ? '<p class="cap">有 ' + airy + ' 天還很空，加幾個會比較充實。</p>' : '') + st.adds.concat(st.rec.filter((p) => !st.adds.includes(p)).slice(0, st.all ? 30 : 5)).map((p) => { const on = st.adds.includes(p); return '<div class="ckr"><span class="grow"><b>' + esc(p.name) + '</b><small>' + esc(p.why) + '</small></span><button data-rec="' + esc(p.key) + '" aria-pressed="' + on + '">' + (on ? '已加入' : '加入') + '</button></div>'; }).join('') + (!st.all && st.rec.length > 5 + st.adds.length ? '<button class="vbtn ghost" id="au_all">再看 ' + (st.rec.length - 5 - st.adds.length) + ' 個</button>' : '') + '</section>' : '') +
        (Q.ny ? '<div class="note amber sm">' + icon('clock', 20) + '<span>12/29 到 1/3 日本很多館和餐廳休息，已經盡量把室內景點排到之後，出發前要再查</span></div>' : '') +
        Q.I.days.map((c) => { const d = R.days.find((x) => x.day === c.day); return d ? dayCard(d) : '<section class="vcard pad au"><div class="btw"><h2>Day ' + c.day + '<small>' + esc(TH.plan.dateOf(o.d, c.day)) + '</small></h2>' + (st.lock.has(c.day) ? '<button class="lk" data-lock="' + c.day + '" aria-pressed="true">不要動這天</button>' : '') + '</div><p class="cap">' + (st.lock.has(c.day) ? '保持原樣' : '這天有分開走，保持原樣') + '</p></section>'; }).join('') +
        '<button class="vbtn main stk" id="au_ok"' + (st.msg ? ' disabled' : '') + '>' + (st.msg ? '還在查資料' : '照這樣排') + '</button><p class="cap mid">接著會找附近的餐廳、咖啡和小店。排完不滿意，可以回到之前的樣子。</p></div>';
      bind();
    };
    const again = () => { const y = window.scrollY; calc(); draw(); window.scrollTo(0, y); }, on = (q, f, ev) => view.querySelectorAll(q).forEach((b) => (b[ev || 'onclick'] = () => f(b)));
    /** 改出門或回來時間：只填回來時間的話，倒推幾點要出門 */
    const setTime = (day, k, v) => { if (!v) return; const d = R.days.find((x) => x.day === day), T0 = Object.assign({ start: D.T(r5(d.start)), end: '' }, st.times[day]); if (k === 'start') { T0.start = v; T0.end = D.T(Math.min(1410, D.M(v) + Math.max(r5(d.end - d.start), Q.I.days[day - 1].end - Q.I.days[day - 1].start))); } else { const dl = D.M(v) - r5(d.end); T0.end = v; T0.start = D.T(Math.min(D.M(v) - 60, Math.max(300, r5(d.start) + dl))); } st.times[day] = T0; again(); };
    /** 預覽的結果也能先看地圖：每天一個顏色 */
    const onMap = () => { const G = R.days.map((d) => { let n = 0; const c = Q.I.days[d.day - 1], bed = (b) => (b && D.located(b) ? [{ id: '', n: '', name: b.name, sub: '住宿', lat: +b.lat, lng: +b.lng, bed: 1, x: b }] : []); return { day: d.day, name: 'Day ' + d.day, color: TH.tmap.color(d.day), pts: bed(c.base).concat(d.items.filter((x) => x.type === 'stop' && x.s.lat != null).map((x) => ({ id: '', n: ++n, name: x.name, sub: D.T(r5(x.at)) + '，停留 ' + hm(x.s.stay), lat: x.s.lat, lng: x.s.lng, x: x.s })), bed(c.endBase)) }; }).filter((g) => g.pts.some((p) => !p.bed)), w = R.drop.map((d) => Q.I.stops.find((s) => s.id === d.id)).filter(Boolean).map((s) => ({ id: '', n: '', name: s.name, sub: '建議拿掉', lat: s.lat, lng: s.lng, x: s })); if (w.length) G.push({ day: 0, name: '建議拿掉', color: TH.tmap.color(0), pts: w, line: false }); TH.tmap.open({ groups: G }); };
    function bind() {
      on('#au_map', onMap);
      on('[data-ts]', (b) => b.value !== D.T(r5(R.days.find((x) => x.day === +b.dataset.ts).start)) && setTime(+b.dataset.ts, 'start', b.value), 'onblur'); on('[data-te]', (b) => b.value !== D.T(r5(R.days.find((x) => x.day === +b.dataset.te).end)) && setTime(+b.dataset.te, 'end', b.value), 'onblur');
      on('[data-meal]', (b) => { const d = b.dataset.d, m = b.dataset.meal, L = st.mealOff[d] || []; st.mealOff[d] = L.includes(m) ? L.filter((q) => q !== m) : L.concat(m); again(); });
      on('[data-lock]', (b) => { const d = +b.dataset.lock; if (!st.lock.delete(d)) st.lock.add(d); again(); });
      on('[data-keep]', (b) => { st.keep.add(b.dataset.keep); again(); }); on('[data-unkeep]', (b) => { st.keep.delete(b.dataset.unkeep); again(); }); on('[data-out]', (b) => { st.out.add(b.dataset.out); st.keep.delete(b.dataset.out); again(); }); on('[data-back]', (b) => { st.out.delete(b.dataset.back); again(); });
      on('[data-rec]', (b) => { const p = st.rec.find((q) => q.key === b.dataset.rec), i = st.adds.indexOf(p); if (i < 0) st.adds.push(p); else st.adds.splice(i, 1); again(); }); on('#au_all', () => { st.all = true; draw(); }); on('#au_cut', () => { st.bases = st.cut; again(); }); on('#au_one', () => { st.bases = null; again(); }); on('.stay button', (b) => { st.bases = TH.stays.act(st.bases, b) || st.bases; again(); }); on('#au_h', () => TH.go('#/plan/' + id + '/wizard/3'));
      on('#au_ok', async (b) => { b.disabled = true; try { await apply(o, st, Q, R, (t) => { b.textContent = t; }); TH.go('#/plan/' + id + '/1'); scrollTo(0, 0); TH.toast('整趟排好了'); } catch (e) { console.error(e); TH.toast('排到一半出錯：' + e.message + '。可以按「回到補滿之前」', 6000); TH.go('#/plan/' + id + '/1'); } });
    }
    calc(); draw();
    if (await TH.settings.get('backendUrl')) await lookup(o, st, (small) => { if (!alive()) return; if (small) { const m = view.querySelector('#au_m'); if (m) m.textContent = st.msg; return; } if (!st.msg && !view.contains(document.activeElement)) again(); else if (!st.msg) again(); else { calc(); draw(); } });
  };

  /* ---------- 寫入 ---------- */
  const undoKey = (id) => 'autoUndo:' + id;
  A.canUndo = async (id) => { const u = await TH.meta.get(undoKey(id)); return !!u && TH.now() - u.at < 7 * 864e5; };
  /* 引導規劃整趟重排：排之前記一份，排完記下新加了哪些 */
  A.mark = (id, plan, stops, name) => TH.meta.set(undoKey(id), { at: TH.now(), redo: true, name: name || '', plan, stops: stops.map((s) => ({ id: s.id, data: s.data })) });
  A.made = async (id, old) => { const u = await TH.meta.get(undoKey(id)), was = new Set(old.map((s) => s.id)); if (!u) return; u.made = (await TH.docs.list('stop', { trip: id })).filter((s) => !was.has(s.id)).map((s) => s.id); await TH.meta.set(undoKey(id), u); };
  A.undoName = async (id) => { const u = await TH.meta.get(undoKey(id)); return u && u.name ? u.name : u && u.redo ? '回到重排之前' : '回到補滿之前'; };
  A.undo = async function (id) {
    const u = await TH.meta.get(undoKey(id)); if (!u) return; const old = new Set(u.stops.map((s) => s.id));
    for (const s of await TH.docs.list('stop', { trip: id })) if (!old.has(s.id) && (s.data.auto || (u.made || []).includes(s.id))) await TH.docs.remove(s.id);   // 自己後來加的留著
    for (const s of u.stops) { const c = await TH.docs.get(s.id); if (!c || c.deleted || JSON.stringify(c.data) !== JSON.stringify(s.data)) await TH.docs.save('stop', s.data, { id: s.id, trip: id }); }
    await TH.docs.patch(id, { plan: u.plan }); await TH.meta.set(undoKey(id), null);
  };
  async function apply(o, st, Q, R, say) {
    await TH.meta.set(undoKey(o.id), { at: TH.now(), plan: o.d.plan || null, stops: o.stops.map((s) => ({ id: s.id, data: s.data })) });
    say('正在排順序…'); const mk = (d) => TH.docs.save('stop', d, { trip: o.id }).then((x) => x.id), meals = [], placed = new Set();
    for (const i of Q.gone) await TH.docs.remove(i);
    for (const d of R.days) {
      const c = Q.I.days[d.day - 1]; let k = 0;
      for (const x of d.items) {
        k++; const at = D.T(r5(x.at)), fix = x.wait >= 10 ? { arrive: at, autoAt: at } : { arrive: '' };
        if (x.type === 'meal') { const p = x.near && x.near.lat != null ? x.near : c.endBase || c.base || {}, i = await mk(Object.assign({ name: x.meal, cat: '餐廳', meal: x.meal, auto: true, stay: C.MEAL[x.meal], lat: p.lat == null ? null : p.lat, lng: p.lng, geoLevel: '精準', day: d.day, order: k, note: x.meal === '早餐' ? '隨意吃，不一定要餐廳' : '先留時間，附近再找' }, fix)); meals.push({ id: i, meal: x.meal, day: d.day, at: r5(x.at), lat: p.lat, lng: p.lng }); continue; }
        if (x.type === 'bag') { await mk({ name: x.name + ' 放行李', cat: '住宿', auto: true, stay: 20, lat: x.lat, lng: x.lng, geoLevel: '精準', day: d.day, order: k, note: '先問能不能寄放或把行李寄過來' }); continue; }
        const a = st.adds.find((p) => p.key === x.id); placed.add(x.id);
        if (a) { await mk(Object.assign({ name: a.name, ja: a.ja || '', cat: a.cat, lat: a.lat, lng: a.lng, wd: a.id || null, gid: a.gid || '', area: a.area || '', stay: x.s.stay, geoLevel: '精準', auto: true, day: d.day, order: k }, fix)); continue; }
        const s = o.stops.find((q) => q.id === x.id), p = { day: d.day, order: k }; if (!s.data.gid && G[s.id]) p.gid = G[s.id].gid; if (x.s.pin) { /* 約好的時間不動 */ } else Object.assign(p, fix); if (s.data.autoAt && !p.autoAt) p.autoAt = '';
        await TH.docs.patch(s.id, p);
      }
    }
    let w = 0; for (const i of R.drop.map((d) => d.id).concat([...st.out], Q.fest.map((s) => s.id))) if (o.stops.some((s) => s.id === i)) await TH.docs.patch(i, { day: 0, order: ++w, arrive: '' });
    await plan(o.id, (p) => { p.times = p.times || {}; R.days.forEach((d) => { p.times[d.day] = Object.assign({}, st.times[d.day], { start: D.T(r5(d.start)) }); }); p.mealOff = st.mealOff; p.autoAt = TH.now(); if (st.bases) TH.stays.write(p, st.bases); if (!p.base && !(p.bases || []).length && st.center) p.base = { name: '景點中心（暫定住宿）', lat: st.center.lat, lng: st.center.lng, guess: true }; });
    if (!(await TH.settings.get('backendUrl'))) return;
    try { await food(o, Q, meals, say); await loose(o, say); } catch (e) { console.warn('補店家', e.message); TH.toast('景點排好了，店家沒查完：' + e.message, 5000); }
  }
  /** 找餐廳：午餐晚餐排評價最好的，另外兩家當備案；早餐只列幾家參考，連鎖店也可以 */
  async function food(o, Q, meals, say) {
    const used = {}, near = {}, wdOf = (day) => Q.I.days[day - 1].weekday; o.stops.forEach((s) => { used[s.data.gid] = used[s.data.name] = 1; }); let n = 0;
    for (const m of meals) {
      say('正在找餐廳 ' + ++n + '/' + meals.length); if (m.lat == null) continue; const bf = m.meal === '早餐', key = [bf, (+m.lat).toFixed(3), (+m.lng).toFixed(3)].join();
      if (bf && Q.guess) continue;   // 還沒訂飯店，附近的早餐店不準
      const L = (near[key] = near[key] || (await TH.api('places.nearby', { lat: m.lat, lng: m.lng, radius: bf ? 500 : 800, max: 20, types: bf ? ['breakfast_restaurant', 'cafe', 'bakery', 'coffee_shop'] : ['restaurant', 'ramen_restaurant', 'sushi_restaurant', 'japanese_restaurant'] })).places);
      const c = L.filter((p) => p.lat != null && (p.rating || 0) >= (bf ? 3.3 : 3.8) && p.count >= 30 && (bf || !used[p.gid])).map((p) => ({ p, km: C.dist(m, p) })).sort((a, b) => F.score(b.p, b.km) - F.score(a.p, a.km)).slice(0, 5); const ok = [];
      for (const q of c) { if (ok.length >= 3) break; let g = null; try { g = await TH.api('places.google', { gid: q.p.gid }); } catch (e) { if (/權杖|額度|上限|HTTP 429/.test(e.message)) throw e; } const op = g ? F.openAt(g, wdOf(m.day), m.at, 30) : null; if (op !== false) ok.push(Object.assign(q, { op })); }
      if (!ok.length) continue; const bk = (q) => ({ name: q.p.name, x: [q.p.type || '餐廳', '走路約 ' + F.walkMin(q.km) + ' 分'].join('，'), gid: q.p.gid, lat: q.p.lat, lng: q.p.lng, cat: bf ? '咖啡甜點' : '餐廳', stay: C.MEAL[m.meal], when: 'after' });
      if (bf) { await TH.docs.patch(m.id, { note: '隨意吃。附近有 ' + ok.map((q) => q.p.name).join('、') }); continue; }
      const t = ok[0]; used[t.p.gid] = 1; await TH.docs.patch(m.id, { name: t.p.name, gid: t.p.gid, lat: t.p.lat, lng: t.p.lng, source: 'google', note: m.meal + (t.op === null ? '，還沒確認有沒有開' : ''), more: ok.slice(1).map(bk) });
    }
  }
  /** 太空的日子：空檔補咖啡甜點和購物，優先當地的小店，連鎖店不列 */
  async function loose(o0, say) {
    const used = {}; o0.stops.forEach((s) => { used[s.data.gid] = used[s.data.name] = 1; });
    for (let day = 1; day <= o0.n; day++) {
      const o = await DD.load(o0.id), all = DD.day(o, day).routes; if (all.length !== 1) continue; const d = TH.fill.dayOf(o, day, all[0]);
      d.rows.forEach((r) => { used[r.name] = 1; if (r.gid) used[r.gid] = 1; }); let steps = d.steps;
      for (const g of C.slots(d.rows)) {
        say('正在幫 Day ' + day + ' 找咖啡和小店…'); const L = { eat: (await TH.fill.around(g)).eat, shop: await TH.fill.shops(o, g) }; let at = g.at, from = g, room = g.room, last = g.after;
        for (const k of g.order) {
          if (steps + 900 > d.limit) break; const c = F.near(L[k], from, at, d.weekday, k, used, 1)[0]; if (!c) continue; const stay = k === 'shop' && room > 150 ? 60 : 45; if (c.walk + stay + 15 > room) continue;
          const doc = await TH.docs.save('stop', { name: c.p.name, cat: TH.fill.catFor(c.p, k), lat: c.p.lat, lng: c.p.lng, gid: c.p.gid, stay, geoLevel: '精準', source: 'google', auto: true, day, order: 0 }, { trip: o.id });
          const ids = (await TH.docs.list('stop', { trip: o.id })).filter((s) => s.data.day === day && s.id !== doc.id).sort((a, b) => a.data.order - b.data.order).map((s) => s.id); ids.splice(ids.indexOf(last) + 1, 0, doc.id); for (let i = 0; i < ids.length; i++) await TH.docs.patch(ids[i], { order: i + 1 });
          last = doc.id; used[c.p.gid] = used[c.p.name] = 1; at += c.walk + stay; room -= c.walk + stay; from = c.p; steps += 900;
        }
      }
    }
  }

  /* ---------- 改當天的出門、回來時間 ---------- */
  /** 固定不能推的：票券、要預約、寫了班次的車船 */
  const anchored = (o, r) => DD.booked(o, r.s.id) || !!r.s.data.needBook || !!r.s.data.locked || !!(r.leg && r.leg.set && (/\d{1,2}:\d{2}/.test(r.leg.note || '') || TH.look.legIcon(r.leg) === 'plane'));
  function moved(o, day, rt, delta) {
    const sh = C.shift(rt.rows.map((r) => ({ id: r.s.id, name: r.s.data.name, fixed: r.fixed, arrive: r.arrive, anchor: r.fixed && anchored(o, r) })), delta), at = {}; sh.list.forEach((x) => (at[x.id] = D.T(x.arrive)));
    const p = Object.assign({}, o.d.plan), first = rt.rows[0]; p.times = Object.assign({}, p.times, { [day]: Object.assign({}, (p.times || {})[day], { start: D.T(rt.start + delta) }) });
    const o2 = Object.assign({}, o, { d: Object.assign({}, o.d, { plan: p }), stops: o.stops.map((s) => (at[s.id] ? Object.assign({}, s, { data: Object.assign({}, s.data, { arrive: at[s.id] }, s.data.autoAt ? { autoAt: at[s.id] } : {}) }) : s)) });
    return { at, o2, anchor: sh.anchor, stuck: !!sh.anchor && first && sh.anchor.id === first.s.id, rt: DD.myRoute(o2, DD.day(o2, day), rt.id) };
  }
  A.times = function (o, day, rt, done) {
    const S = r5(rt.start), E = r5(rt.end); let delta = 0;
    const card = TH.sheet.open('<div class="v2"><h1 class="serif">Day ' + day + ' 的時間</h1><p class="cap">改其中一個，後面會跟著推。</p><div class="set"><label><span>幾點出門</span><input type="time" id="t_s" value="' + D.T(S) + '"></label><label><span>幾點回來</span><input type="time" id="t_e" value="' + D.T(E) + '"></label></div><div class="vchips">' + [[-60, '早 1 小時'], [-30, '早 30 分'], [30, '晚 30 分'], [60, '晚 1 小時']].map((q) => '<button data-q="' + q[0] + '">' + q[1] + '</button>').join('') + '</div><div id="t_p"></div><button class="vbtn main" id="t_ok">儲存</button></div>'), $ = (q) => TH.$(q, card);
    const show = () => {
      const m = moved(o, day, rt, delta); $('#t_s').value = D.T(m.rt.start); $('#t_e').value = D.T(m.rt.end); const late = m.rt.rows.filter((r) => r.late);
      $('#t_p').innerHTML = (m.anchor && delta ? '<div class="note amber sm"><span>「' + esc(m.anchor.name) + '」是訂好或固定班次的時間，從這站開始不會跟著推</span></div>' : '') + (late.length ? '<div class="note amber sm"><span>這樣會趕不上 ' + late.map((r) => esc(r.s.data.name)).join('、') + '</span></div>' : '') +
        '<div class="vcard rows">' + m.rt.rows.map((r) => '<div class="kv"><span class="cap">' + D.T(r.arrive) + '</span><b>' + esc(r.s.data.name) + '</b></div>').join('') + '</div>'; return m;
    };
    $('#t_s').onchange = (e) => { if (e.target.value) { delta = D.M(e.target.value) - S; show(); } }; $('#t_e').onchange = (e) => { if (e.target.value) { delta = D.M(e.target.value) - E; show(); } }; card.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => { delta += +b.dataset.q; show(); })); show();
    $('#t_ok').onclick = async () => {
      if (!delta) return TH.sheet.close(); const m = show(); if (m.stuck) return TH.toast('第一站是固定時間，沒辦法整天往前後推', 3500);
      for (const i in m.at) { const s = o.stops.find((q) => q.id === i); await TH.docs.patch(i, Object.assign({ arrive: m.at[i] }, s.data.autoAt ? { autoAt: m.at[i] } : {})); }
      await plan(o.id, (p) => { p.times = p.times || {}; p.times[day] = Object.assign({}, p.times[day], { start: D.T(S + delta) }); }); TH.sheet.close(); TH.toast('時間改好了'); done();
    };
  };
})();
