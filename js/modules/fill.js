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
    return { weekday: iso ? new Date(iso + 'T00:00:00Z').getUTCDay() : null, limit: DD.limitOf(o, rt), steps: rt.steps, wait: o.stops.filter((s) => !s.data.day && D.located(s.data) && !X.isFest(s.data.name)).map((s) => ({ id: s.id, name: s.data.name, lat: +s.data.lat, lng: +s.data.lng, stay: Math.min(120, Number(s.data.stay) || 60), steps: X.steps(X.catOf(s.data.cat, s.data.name)) })), end: 1050, last: rows.length ? rows[rows.length - 1].leave : 0, rows };
  };
  T.thin = (o, day, rt) => F.thin(T.dayOf(o, day, rt));
  async function suggest(o, day, rt) {
    const d = T.dayOf(o, day, rt), near = {};
    for (const a of F.anchors(d)) near[a.id] = await TH.api('places.around', { lat: a.lat, lng: a.lng, radius: 950 });
    return F.plan(d, near);
  }
  async function add(o, day, rt, list) {
    const ids = o.stops.filter((s) => s.data.day === day).sort((a, b) => a.data.order - b.data.order).map((s) => s.id), last = {};
    for (const q of list) {
      const after = last[q.after] || q.after, ref = o.stops.find((s) => s.id === q.after);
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
    box.innerHTML = '<div class="vcard rows">' + list.map((q, i) => '<div class="ti"><button class="tick" role="checkbox" aria-checked="true" data-i="' + i + '" aria-label="加入 ' + esc(q.p.name) + '">' + icon('check', 18) + '</button><span class="grow"><b>' + esc(q.p.name) + '</b><small>' + D.T(q.start) + '，' + (q.kind === 'sight' ? '待排的景點，停留 ' + DD.stayTxt(q.stay) : q.kind === 'eat' ? '點心咖啡' : '順便逛逛') + (q.p.type ? '，' + esc(q.p.type) : '') + '</small><small>' + (q.kind === 'sight' ? '過去約 ' + q.walk + ' 分' : '★ ' + q.p.rating + '（' + q.p.count.toLocaleString() + ' 則）　走路約 ' + q.walk + ' 分') + '</small>' + (q.sure ? '' : '<small class="hot">查不到那個時間有沒有開</small>') + '</span><a class="mini lnk2" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q.p.name) + '&query_place_id=' + encodeURIComponent(q.p.gid || '') + '">' + (q.kind === 'sight' ? '地圖' : '評論') + '</a></div>').join('') + '</div>' + (list.some((q) => q.shift) ? '<div class="note amber sm">' + icon('train-front', 18) + '<span>會晚一點回飯店，原本的車要改搭晚一班</span></div>' : '') + '<button class="vbtn main" id="fl_ok">加入勾選的</button><p class="cap mid">資料來源：Google 地圖。營業時間出發前再查一次</p>';
    box.querySelectorAll('.tick').forEach((b) => (b.onclick = () => { const i = +b.dataset.i; on[i] = !on[i]; b.setAttribute('aria-checked', on[i]); }));
    TH.$('#fl_ok', box).onclick = async (e) => { const l = list.filter((_, i) => on[i]); if (!l.length) return TH.toast('至少勾一個'); e.target.disabled = true; await add(o, day, rt, l); TH.sheet.close(); TH.toast('已加入 ' + l.length + ' 個'); done(); };
  };
  /** 引導規劃排完後自動補每一天。查不到就算了，不擋住草稿 */
  T.auto = async function (tripId) {
    let n = 0;
    for (let day = 1; ; day++) {
      const o = await DD.load(tripId); if (!o || day > o.n) break;
      const dy = DD.day(o, day); if (dy.routes.length > 1 || !dy.routes[0].rows.length) continue;
      try { const l = await suggest(o, day, dy.routes[0]); await add(o, day, dy.routes[0], l); n += l.length; } catch (e) { if (/上限|權杖|額度/.test(e.message)) break; }
    }
    return n;
  };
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
