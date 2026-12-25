/* 補滿一天（點心、咖啡、購物）＋自動整理「這裡要做什麼」。算法在 js/lib/fill.js，這裡管連線和畫面 */
(function () {
  'use strict';
  const { esc, icon } = TH, D = window.TH_DAY, F = window.TH_FILL, X = window.TH_TAX, DD = TH.dd, T = (TH.fill = {});
  const CAT = (p, k) => (k === 'eat' ? '咖啡甜點' : /market/.test(p.pt) ? '市場' : /mall|department/.test(p.pt) ? '百貨・商場' : '伴手禮');
  /** 把一條路線的時間表換成 fill.js 看得懂的格式 */
  T.dayOf = (o, day, rt) => {
    const iso = DD.dateIso(o.d, day), rows = rt.rows.map((r) => {
      const x = r.s.data, c = X.catOf(x.cat, x.name), k = TH.look.kind(x);
      return { id: r.s.id, name: x.name, gid: x.gid, kind: c === '咖啡甜點' ? 'snack' : k, shop: c === '商店街' || c === '市場', lat: D.located(x) ? +x.lat : null, lng: +x.lng, arrive: r.arrive, leave: r.leave, stay: r.leave - r.arrive, leg: r.leg ? r.leg.min : 0, fixed: r.fixed };
    });
    return { edge: day === 1 || day === o.n, min: o.stepMin, weekday: iso ? new Date(iso + 'T00:00:00Z').getUTCDay() : null, limit: DD.limitOf(o, rt), steps: rt.steps, wait: o.stops.filter((s) => !s.data.day && D.located(s.data) && !X.isFest(s.data.name)).map((s) => ({ id: s.id, name: s.data.name, lat: +s.data.lat, lng: +s.data.lng, stay: Math.min(120, Number(s.data.stay) || 60), steps: X.steps(X.catOf(s.data.cat, s.data.name)) })), end: 1050, last: rows.length ? rows[rows.length - 1].leave : 0, rows };
  };
  T.thin = (o, day, rt) => F.thin(T.dayOf(o, day, rt));
  T.low = (o, day, rt) => F.low(T.dayOf(o, day, rt));
  const around = (a) => TH.api('places.around', { lat: a.lat, lng: a.lng, radius: 950 });
  async function suggest(o, day, rt) {
    const d = T.dayOf(o, day, rt), near = {}, m = F.low(d) && F.middle(d);
    /* 步數太少：在兩站中間找評價好的景點，跟待排、收藏裡的一起挑 */
    if (m) {
      const has = new Set(o.stops.map((s) => s.data.name)), gid = new Set(o.stops.map((s) => s.data.gid).filter(Boolean));
      o.places.filter((p) => D.located(p.data) && !has.has(p.data.name) && !/餐|咖啡|居酒屋/.test(X.catOf(p.data.type, p.data.name))).forEach((p) => { const c = X.catOf(p.data.type, p.data.name); d.wait.push({ id: 'p:' + p.id, ext: { name: p.data.name, ja: p.data.ja || '', cat: c, gid: p.data.gid || '', pid: p.id }, from: '收藏', name: p.data.name, lat: +p.data.lat, lng: +p.data.lng, stay: Math.min(120, X.stay(c)), steps: X.steps(c), rating: 6 }); });
      const r = await TH.api('places.nearby', { lat: m.lat, lng: m.lng, radius: 2000, max: 15, types: ['tourist_attraction', 'museum', 'park', 'garden', 'art_gallery', 'historical_landmark', 'observation_deck', 'market'] });
      r.places.filter((p) => p.lat != null && (p.rating || 0) >= 4 && p.count >= 100 && !has.has(p.name) && !gid.has(p.gid)).slice(0, 10).forEach((p) => { const c = X.catOf(p.type || '景點', p.name); d.wait.push({ id: 'g:' + p.gid, ext: { name: p.name, cat: c, gid: p.gid }, name: p.name, lat: p.lat, lng: p.lng, stay: Math.min(90, X.stay(c)), steps: X.steps(c), rating: p.rating, count: p.count, type: p.type }); });
    }
    for (const a of F.anchors(d)) near[a.id] = await around(a);
    return F.plan(d, near);
  }
  async function add(o, day, rt, list) {
    const ids = o.stops.filter((s) => s.data.day === day).sort((a, b) => a.data.order - b.data.order).map((s) => s.id), last = {};
    for (const q of list) {
      const after = last[q.after] || q.after, ref = o.stops.find((s) => s.id === q.after);
      if (q.kind === 'sight' && q.p.ext) { const doc = await TH.docs.save('stop', Object.assign({}, q.p.ext, { lat: q.p.lat, lng: q.p.lng, stay: q.stay, geoLevel: '精準', auto: true, track: (ref && ref.data.track) || '', day, order: 0 }), { trip: o.id }); ids.splice(ids.indexOf(after) + 1, 0, doc.id); last[q.after] = doc.id; continue; }
      if (q.kind === 'sight') { await TH.docs.patch(q.p.id, { day, stay: q.stay, track: (ref && ref.data.track) || '' }); ids.splice(ids.indexOf(after) + 1, 0, q.p.id); last[q.after] = q.p.id; continue; }
      const doc = await TH.docs.save('stop', { name: q.p.name, cat: CAT(q.p, q.kind), lat: q.p.lat, lng: q.p.lng, gid: q.p.gid, stay: q.stay, geoLevel: '精準', source: 'google', auto: true, track: (ref && ref.data.track) || '', day, order: 0 }, { trip: o.id });
      ids.splice(ids.indexOf(after) + 1, 0, doc.id); last[q.after] = doc.id;
    }
    /* 晚一點回飯店：改抵達時間；原本寫的班次已經不對，換成提醒 */
    const sh = list.map((q) => q.shift).filter(Boolean).pop();
    if (sh) { const s = await TH.docs.get(sh.id), at = Math.ceil(sh.to / 5) * 5, p = { arrive: D.T(at), stay: Math.max(15, (Number(s.data.stay) || 0) - (at - D.M(s.data.arrive))) }; if (s.data.move) p.move = Object.assign({}, s.data.move, { note: '改搭晚一點的班次，出發前再查' }); await TH.docs.patch(sh.id, p); }
    for (let i = 0; i < ids.length; i++) { const s = await TH.docs.get(ids[i]); if (s && s.data.order !== i + 1) await TH.docs.patch(ids[i], { order: i + 1 }); }
  }
  /** 按「補滿這一天」：列出建議，勾了才加 */
  T.open = async function (o, day, rt, done) {
    const card = TH.sheet.open('<div class="v2"><h1 class="serif">補滿 Day ' + day + '</h1><p class="cap">在大景點附近，找順路的點心、咖啡和可以逛的店。</p><div id="fl"><p class="cap">正在找附近評分好的店…</p></div></div>'), box = TH.$('#fl', card);
    let list; try { list = await suggest(o, day, rt); } catch (e) { box.innerHTML = '<p class="cap">查詢失敗：' + esc(e.message) + '</p>'; return; }
    if (!list.length) { box.innerHTML = '<div class="note amber"><span>附近沒有找到時間、步數都合適的店。可以按「加景點」自己加，或把待排的景點移過來。</span></div>'; return; }
    const on = list.map(() => true);
    box.innerHTML = '<div class="vcard rows">' + list.map((q, i) => '<div class="ti"><button class="tick" role="checkbox" aria-checked="true" data-i="' + i + '" aria-label="加入 ' + esc(q.p.name) + '">' + icon('check', 18) + '</button><span class="grow"><b>' + esc(q.p.name) + '</b><small>' + D.T(q.start) + '，' + (q.kind === 'sight' ? (q.p.ext ? (q.p.from ? '收藏裡的景點' : '附近的景點') : '待排的景點') + '，停留 ' + DD.stayTxt(q.stay) : q.kind === 'eat' ? '點心咖啡' : '順便逛逛') + (q.p.type ? '，' + esc(q.p.type) : '') + '</small><small>' + (q.kind === 'sight' ? (q.p.count ? '★ ' + q.p.rating + '（' + q.p.count.toLocaleString() + ' 則）　' : '') + '過去約 ' + q.walk + ' 分' : '★ ' + q.p.rating + '（' + q.p.count.toLocaleString() + ' 則）　走路約 ' + q.walk + ' 分') + '</small>' + (q.sure ? '' : '<small class="hot">查不到那個時間有沒有開</small>') + '</span><a class="mini lnk2" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q.p.name) + '&query_place_id=' + encodeURIComponent(q.p.gid || '') + '">' + (q.kind === 'sight' ? '地圖' : '評論') + '</a></div>').join('') + '</div>' + (list.some((q) => q.shift) ? '<div class="note amber sm">' + icon('train-front', 18) + '<span>會晚一點回飯店，原本的車要改搭晚一班</span></div>' : '') + '<button class="vbtn main" id="fl_ok">加入勾選的</button><p class="cap mid">資料來源：Google 地圖。營業時間出發前再查一次</p>';
    box.querySelectorAll('.tick').forEach((b) => (b.onclick = () => { const i = +b.dataset.i; on[i] = !on[i]; b.setAttribute('aria-checked', on[i]); }));
    TH.$('#fl_ok', box).onclick = async (e) => { const l = list.filter((_, i) => on[i]); if (!l.length) return TH.toast('至少勾一個'); e.target.disabled = true; await add(o, day, rt, l); TH.sheet.close(); TH.toast('已加入 ' + l.length + ' 個'); done(); };
  };
  /* ---------- 休息站、順路購物（使用者 12/25）：依時間建議靠近哪一站，列幾家評價好的，加進行程或先當備案 ---------- */
  const KIND = { eat: '咖啡甜點', shop: '當地購物' }, WORD = { 日本: ['商店街', '名産 お土産 老舗'], 韓國: ['전통시장', '지역 특산품 기념품'], 越南: ['chợ', 'đặc sản quà lưu niệm'] };
  /** 購物多查一次「商店街、名產店」：附近搜尋沒有這種分類。後端還沒更新就只用附近的店 */
  async function shops(o, a) {
    const c = Object.keys(WORD).find((k) => String(o.d.country || '').includes(k)), l = [];
    try { l.push(...(await TH.api('places.local', { lat: a.lat, lng: a.lng, radius: 1200, words: WORD[c] || ['local market', 'local specialty shop'] })).places); } catch (e) { console.warn('當地店家', e.message); }
    try { l.push(...(await around(a)).shop); } catch (e) { if (!l.length) throw e; } return l;
  }
  const findAt = async (o, d, a, kind) => { const used = {}; d.rows.forEach((r) => { used[r.name] = 1; if (r.gid) used[r.gid] = 1; }); return F.near(kind === 'eat' ? (await around(a)).eat : await shops(o, a), a, a.at, d.weekday, kind, used, 5); };
  const backup = (a, c, kind) => ({ name: c.p.name, x: [c.p.type || KIND[kind], '走路約 ' + c.walk + ' 分'].join('，'), gid: c.p.gid, lat: c.p.lat, lng: c.p.lng, cat: CAT(c.p, kind), stay: c.stay, when: a.when });
  async function keep(id, list) { const s = await TH.docs.get(id), old = (s && s.data.more) || [], add = list.filter((q) => !old.some((w) => w.gid === q.gid || w.name === q.name)); if (add.length) await TH.docs.patch(id, { more: old.concat(add) }); return add.length; }
  /** 把一家店排到某一站的前面或後面 */
  T.put = async function (o, day, id, q) {
    const ids = o.stops.filter((s) => s.data.day === day).sort((a, b) => a.data.order - b.data.order).map((s) => s.id), ref = o.stops.find((s) => s.id === id);
    const doc = await TH.docs.save('stop', { name: q.name, cat: q.cat, lat: q.lat, lng: q.lng, gid: q.gid, stay: q.stay || 40, geoLevel: '精準', source: 'google', track: (ref && ref.data.track) || '', day, order: 0 }, { trip: o.id });
    ids.splice(ids.indexOf(id) + (q.when === 'before' ? 0 : 1), 0, doc.id);
    for (let i = 0; i < ids.length; i++) { const s = await TH.docs.get(ids[i]); if (s && s.data.order !== i + 1) await TH.docs.patch(ids[i], { order: i + 1 }); }
    if (ref && (ref.data.more || []).some((w) => w.gid === q.gid)) await TH.docs.patch(id, { more: ref.data.more.filter((w) => w.gid !== q.gid) });
    return doc;
  };
  T.tea = async function (o, day, rt, done, kind) {
    const d = T.dayOf(o, day, rt), st = { kind: kind || 'eat', half: F.tea(d, '下午').length ? '下午' : '早上', i: 0 }; let run = 0, dirty = false;
    const card = TH.sheet.open('<div class="v2" id="teab"></div>', null, { onClose: () => { if (dirty) done(); } }), box = TH.$('#teab', card);
    const seg = (k, l) => '<div class="vchips">' + l.map(([v, t]) => '<button data-' + k + '="' + v + '" aria-pressed="' + (st[k] === v) + '">' + t + '</button>').join('') + '</div>';
    async function draw() {
      const L = F.tea(d, st.half), a = L[st.i], me = ++run;
      box.innerHTML = '<h1 class="serif">' + (st.kind === 'eat' ? '加休息站' : '順路購物') + '</h1>' + seg('kind', Object.entries(KIND)) + seg('half', [['早上', '上午 10 點左右'], ['下午', '下午 3 點左右']]) +
        (a ? '<h2 class="sec">要靠近哪裡</h2><div class="vchips near">' + L.map((q, i) => '<button data-i="' + i + '" aria-pressed="' + (i === st.i) + '">' + esc(q.name) + (q.best ? '<em>建議</em>' : '') + '</button>').join('') + '</div><p class="cap">' + esc(a.why) + '</p><div id="tl"><p class="cap">正在找附近評價好的店…</p></div>' : '<div class="note amber"><span>這個時段沒有已定位的景點，換另一個時段，或先幫景點確認位置。</span></div>');
      box.querySelectorAll('[data-kind],[data-half],[data-i]').forEach((b) => (b.onclick = () => { if (b.dataset.i) st.i = +b.dataset.i; else { st.i = 0; if (b.dataset.kind) st.kind = b.dataset.kind; else st.half = b.dataset.half; } draw(); }));
      if (!a) return; const tl = TH.$('#tl', box); let list; const kd = st.kind;
      try { list = await findAt(o, d, a, kd); } catch (e) { if (me === run) tl.innerHTML = '<p class="cap">查詢失敗：' + esc(e.message) + '</p>'; return; }
      if (me !== run) return;
      tl.innerHTML = list.length ? '<div class="vcard rows">' + list.map((c, i) => { const q = F.squeeze(d, a, c); return '<div class="tshop"><div class="btw"><span class="grow"><b>' + esc(c.p.name) + '</b><small>★ ' + c.p.rating + '（' + Number(c.p.count).toLocaleString() + ' 則）' + (c.p.type ? '　' + esc(c.p.type) : '') + '</small><small>走路約 ' + c.walk + ' 分，' + D.T(c.start) + ' 到，休息 ' + c.stay + ' 分</small>'.replace('休息', kd === 'eat' ? '休息' : '逛') + (c.sure ? '' : '<small class="hot">查不到那個時間有沒有開</small>') + (q ? '<small class="hot">下一個約好的時間會晚約 ' + q + ' 分</small>' : '') + '</span></div><div class="tb"><button class="vbtn main" data-in="' + i + '">加入行程</button><button class="vbtn soft" data-bk="' + i + '">先當備案</button><a class="vbtn ghost" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(c.p.name) + '&query_place_id=' + encodeURIComponent(c.p.gid || '') + '">評論</a></div></div>'; }).join('') + '</div><p class="cap">評分和評論來自 Google 地圖。連鎖店不列。</p>'
        : '<div class="note amber"><span>走路 1 公里內沒有找到評分 3.7 以上、那個時間有開的店。換一個靠近的景點試試。</span></div>';
      tl.querySelectorAll('[data-in]').forEach((b) => (b.onclick = async () => { b.disabled = true; dirty = false; await T.put(o, day, a.id, backup(a, list[+b.dataset.in], kd)); TH.sheet.close(); TH.toast('已加到 ' + a.name + (a.when === 'before' ? ' 前面' : ' 後面')); done(); }));
      tl.querySelectorAll('[data-bk]').forEach((b) => (b.onclick = async () => { b.disabled = true; b.textContent = '已存備案'; await keep(a.id, [backup(a, list[+b.dataset.bk], kd)]); dirty = true; TH.toast('存在「' + a.name + '」的備案，展開行程卡就看得到'); }));
    }
    draw();
  };
  /** 引導規劃排完後（使用者 12/25）：步數太少的天，把待排和收藏裡順路的景點補進來；上午、下午各找幾家點心，下午找幾家當地的店，全部先放備案讓人挑。
   *  查不到就算了，不擋住草稿。回傳 {sights, backups} */
  T.auto = async function (tripId) {
    const n = { sights: 0, backups: 0 }; let stop = false;
    for (let day = 1; ; day++) {
      let o = await DD.load(tripId); if (!o || day > o.n) break;
      let rt = DD.day(o, day).routes; if (rt.length > 1 || !rt[0].rows.length) continue; rt = rt[0];
      try {
        if (!stop && T.low(o, day, rt)) { const l = (await suggest(o, day, rt)).filter((q) => q.kind === 'sight' && (!q.p.ext || q.p.from)); if (l.length) { await add(o, day, rt, l); n.sights += l.length; o = await DD.load(tripId); rt = DD.day(o, day).routes[0]; } }
        const d = T.dayOf(o, day, rt);
        for (const [half, kind, max] of [['早上', 'eat', 2], ['下午', 'eat', 3], ['下午', 'shop', 2]]) { if (stop) break; const a = F.tea(d, half)[0]; if (!a) continue; const l = (await findAt(o, d, a, kind)).slice(0, max); n.backups += await keep(a.id, l.map((c) => backup(a, c, kind))); }
      } catch (e) { if (/上限|權杖|額度|網路/.test(e.message)) stop = true; console.warn('自動備案', e.message); }
    }
    return n;
  };
  T.around = around; T.shops = shops; T.catFor = CAT;
  /* ---------- 這裡要做什麼：還沒寫的景點，在背景請後端整理（維基百科原文 → AI，逐條對過原文） ---------- */
  let busy = false;
  T.lack = (s) => TH.look.kind(s.data) === 'sight' && !(s.data.do || []).length;
  T.guide = async function (o, day, done) {
    if (busy || !o.edit || !navigator.onLine || !(await TH.settings.get('backendUrl'))) return;
    const list = o.stops.filter((s) => T.lack(s) && s.data.day && TH.now() - (s.data.doTry || 0) > 7 * 864e5).sort((a, b) => (b.data.day === day) - (a.data.day === day) || a.data.day - b.data.day).slice(0, 6); if (!list.length) return;
    busy = true;
    try {
      const r = await TH.api('places.guide', { items: list.map((s) => ({ id: s.id, name: s.data.name, ja: s.data.ja || '', wd: s.data.wd || '', lat: s.data.lat, lng: s.data.lng })) }); let n = 0;
      for (const s of list) { const g = (r.guides || {})[s.id], cur = await TH.docs.get(s.id); if (!g || g.retry || !cur || cur.deleted || (cur.data.do || []).length) continue; const p = { doTry: TH.now() }; if (g.do.length) { p.do = g.do; if (!(cur.data.src || []).length) { p.src = g.src; p.srcAt = DD.today(); } n++; } await TH.docs.patch(s.id, p); }
      if (n) done();
    } catch (e) { console.warn('景點特色', e.message); } finally { busy = false; }
  };
})();
