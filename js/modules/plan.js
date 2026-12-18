/* 模組：行程規劃（引導式）v1
 * 路徑：#/plan/<旅程編號>          行程草稿（每天的站點、時間、步數）
 *       #/plan/<旅程編號>/wizard   引導：選區域 → 挑景點 → 住宿 → 產生草稿
 * 景點來源：城市景點庫（後端 places.*）＋ 口袋名單。
 * 時間、步數都是估算：直線距離 → 走路或搭車，之後接 Google 路線再改準。
 */
(function () {
  'use strict';
  const { esc } = TH;

  /* ---------- 估算參數 ---------- */
  const STAY = { '寺社': 60, '城跡・歷史': 75, '博物館・美術館': 90, '公園・庭園': 90, '溫泉': 120, '自然': 120, '市場・購物': 75, '景點・設施': 75, '住宿': 0, '其他': 60, '餐廳': 60, '咖啡甜點': 45, '購物': 75, '百貨': 90, '伴手禮': 30, '景點': 75 };
  const INSIDE = { '寺社': 2500, '城跡・歷史': 3500, '博物館・美術館': 2500, '公園・庭園': 4000, '溫泉': 800, '自然': 5000, '市場・購物': 2500, '景點・設施': 2500, '其他': 1500, '餐廳': 300, '咖啡甜點': 200, '購物': 2500, '百貨': 3000, '伴手禮': 800, '景點': 2500 };
  const DAY_START = 9 * 60 + 30;          // 09:30 出門
  const FULL_DAY = 8 * 60;                // 整天可用 8 小時（含交通）
  const FIRST_DAY = 3.5 * 60, LAST_DAY = 2.5 * 60;
  const BASE_STEPS = 1500;                // 飯店、吃飯等零碎步數

  function km(a, b) {
    if (a.lat == null || b.lat == null) return 2;
    const R = 6371, r = Math.PI / 180;
    const dLa = (b.lat - a.lat) * r, dLo = (b.lng - a.lng) * r;
    const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  /** 一段移動：1.2 公里內走路，其他搭車 */
  function leg(a, b) {
    const d = km(a, b) * 1.3; // 直線換成實際路程
    if (d <= 1.2) return { mode: '走路', min: Math.round(d * 14) + 3, steps: Math.round(d * 1350), km: d };
    return { mode: d > 25 ? '電車／巴士（長程）' : '電車／巴士', min: Math.round(18 + d * 2.2), steps: 900, km: d };
  }
  /** Google 真實路線（按「更新交通時間」才會有）：存在站點的 rt／rtBack，起點終點沒變才用 */
  const ptKey = (p) => (p && p.lat != null ? (+p.lat).toFixed(4) + ',' + (+p.lng).toFixed(4) : '?');
  const legKey = (a, b) => ptKey(a) + '>' + ptKey(b);
  const MODE_TXT = { WALK: '走路', TRANSIT: '電車／巴士', DRIVE: '開車／計程車' };
  function realLeg(a, b, rt) {
    if (!rt || rt.k !== legKey(a, b) || !rt.min) return null;
    if (rt.noTransit) { const e = leg(a, b); return Object.assign({}, e, { mode: e.mode + '（估算・計程車約 ' + rt.min + ' 分）', real: true }); }
    const mode = (MODE_TXT[rt.mode] || '移動') + (rt.lines && rt.lines.length ? '（' + rt.lines.slice(0, 3).join('→') + '）' : '');
    return { mode, min: rt.min + (rt.mode === 'TRANSIT' ? 5 : 0), steps: rt.mode === 'WALK' ? Math.round(rt.km * 1350) : rt.mode === 'TRANSIT' ? 900 : 200, km: rt.km, real: true, walk: rt.mode === 'WALK' };
  }
  const legOf = (a, b, rt) => realLeg(a, b, rt) || leg(a, b);
  const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const dayCount = (t) => (t.start && t.end ? Math.round((new Date(t.end) - new Date(t.start)) / 864e5) + 1 : 3);
  const dateOf = (t, i) => { if (!t.start) return '第 ' + i + ' 天'; const d = new Date(t.start + 'T00:00:00'); d.setDate(d.getDate() + i - 1); return (d.getMonth() + 1) + '/' + d.getDate() + '（' + '日一二三四五六'[d.getDay()] + '）'; };
  const capOf = (i, n) => (n === 1 ? FULL_DAY : i === 1 ? FIRST_DAY : i === n ? LAST_DAY : FULL_DAY);

  async function stepLimitOf(tripId) {
    const ms = await TH.docs.list('member', { trip: tripId });
    const lims = ms.map((m) => Number(m.data.stepLimit) || 0).filter(Boolean);
    return lims.length ? Math.min(...lims) : (await TH.settings.get('stepLimit')) || 18000;
  }

  /** 算每天的時間表和步數 */
  function schedule(stops, base, limit) {
    let t = DAY_START, prev = base, steps = BASE_STEPS;
    const rows = stops.map((s) => {
      const l = legOf(prev, s.data, s.data.rt);
      t += l.min;
      const row = { s, leg: l, arrive: t, leave: t + (Number(s.data.stay) || 0) };
      t = row.leave;
      steps += l.steps + (INSIDE[s.data.cat] || 1500);
      prev = s.data;
      return row;
    });
    if (stops.length && base) { const back = legOf(prev, base, stops[stops.length - 1].data.rtBack); steps += back.steps; t += back.min; }
    const real = rows.length > 0 && rows.every((r) => r.leg.real);
    return { rows, end: t, steps, over: steps > limit, real };
  }

  /* ---------- 產生草稿 ----------
   * 1. 整天的日子：先挑「離住宿最遠」的景點當當天的中心（例如小樽一日遊），再把它附近的景點串進來，
   *    每天的數量盡量平均，時間或步數滿了就停。
   * 2. 抵達日、回程日：只放住宿附近（8 公里內）剩下的景點。
   * 3. 每天的順序：從住宿出發，每次走最近的下一站。
   * 4. 放不下的進「備選」。 */
  function fits(dayList, c, base, cap, limit) {
    const test = dayList.concat([c]);
    const ordered = nnOrder(test, base);
    let t = 0, steps = BASE_STEPS, cur = base;
    ordered.forEach((x) => { const l = leg(cur, x); t += l.min + x.stay; steps += l.steps + (INSIDE[x.cat] || 1500); cur = x; });
    const back = leg(cur, base); t += back.min; steps += back.steps;
    return t <= cap && steps <= limit;
  }
  function nnOrder(list, base) {
    const pool = list.slice(), out = []; let cur = base;
    while (pool.length) { pool.sort((a, b) => km(cur, a) - km(cur, b)); cur = pool.shift(); out.push(cur); }
    return out;
  }
  function draft(spots, base, n, limit) {
    const pool = spots.slice();
    const plan = {};
    const middle = []; for (let i = 2; i < n; i++) middle.push(i);
    if (n <= 2) middle.push(1);
    const target = Math.max(2, Math.ceil(pool.length / Math.max(1, middle.length)));
    middle.forEach((day) => {
      plan[day] = [];
      if (!pool.length) return;
      pool.sort((a, b) => km(base, b) - km(base, a));             // 最遠的當中心
      const seed = pool.shift(); plan[day].push(seed);
      while (pool.length && plan[day].length < target + 1) {
        pool.sort((a, b) => Math.min(...plan[day].map((x) => km(x, a))) - Math.min(...plan[day].map((x) => km(x, b))));
        const c = pool[0];
        if (Math.min(...plan[day].map((x) => km(x, c))) > 15) break;   // 太遠就不同一天
        if (!fits(plan[day], c, base, capOf(day, n), limit)) break;
        plan[day].push(pool.shift());
      }
    });
    [1, n].forEach((day) => {
      if (plan[day]) return;
      plan[day] = [];
      pool.sort((a, b) => km(base, a) - km(base, b));
      while (pool.length && km(base, pool[0]) <= 8 && fits(plan[day], pool[0], base, capOf(day, n), limit)) plan[day].push(pool.shift());
    });
    const days = [];
    for (let i = 1; i <= n; i++) days.push(nnOrder(plan[i] || [], base));
    return { days, rest: pool };
  }

  /* ---------- 引導精靈 ---------- */
  const W = {};   // 每趟旅程的精靈狀態（只在記憶體）

  async function wizard(view, tripId) {
    const t = await TH.docs.get(tripId);
    if (!t) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    const d = t.data;
    TH.setTitle('規劃：' + d.name, '#/trips/' + tripId);
    const s = await TH.settings.all();
    const w = W[tripId] = W[tripId] || { step: 1, areas: (d.plan && d.plan.areas) || [], picked: {}, base: (d.plan && d.plan.base) || null, lib: {} };
    if (!s.backendUrl) { view.innerHTML = '<div class="empty"><p>要先到「我 › 雲端同步」設定後端，才讀得到景點庫。</p></div>'; return; }
    const head = '<div class="wsteps">' + ['選區域', '挑景點', '住宿', '草稿'].map((x, i) =>
      '<span class="' + (w.step === i + 1 ? 'cur' : w.step > i + 1 ? 'done' : '') + '">' + (i + 1) + '. ' + x + '</span>').join('') + '</div>';

    if (w.step === 1) {
      view.innerHTML = head + '<div class="card muted">讀取景點庫的區域…</div>';
      let areas;
      try { areas = (await TH.api('places.areas')).areas; } catch (e) { view.innerHTML = head + '<div class="card">讀取失敗：' + esc(e.message) + '</div>'; return; }
      if (!w.areas.length) {
        const toks = String(d.city || '').split(/[、,，\s]+/).filter(Boolean);
        w.areas = areas.filter((a) => toks.some((k) => a.area.includes(k) || k.includes(a.area.split('・')[0]))).map((a) => a.area);
      }
      view.innerHTML = head + '<h2>這趟要去哪些區域？</h2><p class="muted small">依旅程的城市「' + esc(d.city || '未填') + '」先幫你勾好，可以多選。沒有的區域跟 Claude 說，會加進景點庫。</p>' +
        '<div class="card">' + areas.map((a) => '<label class="list-item"><input type="checkbox" data-area="' + esc(a.area) + '"' + (w.areas.includes(a.area) ? ' checked' : '') + '> <span class="grow">' + esc(a.area) + '</span><span class="muted small">' + a.total + ' 個景點</span></label>').join('') + '</div>' +
        '<button class="btn block" id="w_next">下一步：挑景點</button>';
      TH.$('#w_next', view).onclick = () => {
        w.areas = [...view.querySelectorAll('[data-area]')].filter((x) => x.checked).map((x) => x.dataset.area);
        if (!w.areas.length) return TH.toast('至少選一個區域');
        w.step = 2; wizard(view, tripId);
      };
      return;
    }

    if (w.step === 2) {
      view.innerHTML = head + '<div class="card muted">讀取景點…</div>';
      try {
        for (const a of w.areas) if (!w.lib[a]) w.lib[a] = (await TH.api('places.list', { area: a })).places;
      } catch (e) { view.innerHTML = head + '<div class="card">讀取失敗：' + esc(e.message) + '</div>'; return; }
      const mine = (await TH.docs.list('place')).filter((p) => p.data.lat != null && w.areas.some((a) => [p.data.area, p.data.city].some((x) => x && (a.includes(x) || x.includes(a.split('・')[0])))));
      const all = [];
      mine.forEach((p) => all.push({ key: 'my:' + p.id, name: p.data.name, ja: '', cat: p.data.type || '景點', area: p.data.city || p.data.area, lat: p.data.lat, lng: p.data.lng, pop: 99, desc: p.data.note, mine: true, wd: p.data.wd, pid: p.id, gid: p.data.gid || '', costs: p.data.costs || [] }));
      w.areas.forEach((a) => (w.lib[a] || []).forEach((p) => {
        if (p.status === '不去' || p.cat === '住宿' || p.lat === '' || p.lat == null) return;
        if (all.some((x) => x.wd && x.wd === p.id)) return;
        all.push({ key: 'wd:' + p.id, name: p.name, ja: p.ja, cat: p.cat, area: a, lat: Number(p.lat), lng: Number(p.lng), pop: Number(p.pop) || 0, desc: p.desc, wd: p.id, want: p.status === '想去' });
      }));
      all.sort((a, b) => b.pop - a.pop);
      w.all = all;
      if (!Object.keys(w.picked).length) {
        // 預設勾：口袋名單、標過想去的、人氣前 12 名
        all.forEach((x, i) => { if (x.mine || x.want || (i < 12 && x.pop >= 4)) w.picked[x.key] = true; });
      }
      const n = dayCount(d);
      const cnt = () => Object.values(w.picked).filter(Boolean).length;
      const draw = () => {
        view.innerHTML = head + '<h2>想去哪些地方？</h2><p class="muted small">已先勾好口袋名單、你標過「想去」的，和人氣最高的景點。' + n + ' 天大約可以排 ' + Math.max(3, (n - 1) * 4) + ' 個，多勾的會放進「備選」。</p>' +
          '<div class="row small" style="margin:0 2px 8px"><span class="grow">已選 <b>' + cnt() + '</b> 個</span><button class="btn sec small" id="w_none">全部取消</button></div>' +
          all.map((x) => '<label class="card pick"><input type="checkbox" data-k="' + esc(x.key) + '"' + (w.picked[x.key] ? ' checked' : '') + '>' +
            '<span class="grow"><b>' + esc(x.name) + '</b>' + (x.mine ? ' <span class="tag ok">口袋名單</span>' : '') + (x.want ? ' <span class="tag ok">想去</span>' : '') +
            '<br><span class="small muted">' + esc(x.cat) + '・' + esc(x.area) + (x.pop && !x.mine ? '・' + (x.pop >= 20 ? '★★★' : x.pop >= 8 ? '★★' : '★') : '') + '</span>' +
            (x.desc ? '<br><span class="small">' + esc(String(x.desc).slice(0, 60)) + '</span>' : '') + '</span></label>').join('') +
          '<div class="wnav"><button class="btn sec" id="w_back">上一步</button><button class="btn" id="w_next">下一步：住宿</button></div>';
        view.querySelectorAll('[data-k]').forEach((c) => (c.onchange = () => { w.picked[c.dataset.k] = c.checked; TH.$('.row b', view).textContent = cnt(); }));
        TH.$('#w_none', view).onclick = () => { w.picked = {}; all.forEach((x) => (w.picked[x.key] = false)); draw(); };
        TH.$('#w_back', view).onclick = () => { w.step = 1; wizard(view, tripId); };
        TH.$('#w_next', view).onclick = () => { if (!cnt()) return TH.toast('至少選一個'); w.step = 3; wizard(view, tripId); };
      };
      draw();
      return;
    }

    if (w.step === 3) {
      const sel = (w.all || []).filter((x) => w.picked[x.key]);
      const c = sel.reduce((o, x) => ({ lat: o.lat + x.lat / sel.length, lng: o.lng + x.lng / sel.length }), { lat: 0, lng: 0 });
      const near = sel.slice().sort((a, b) => km(c, a) - km(c, b))[0];
      const city = w.areas[0].split('・')[0];
      const ci = d.start || '', co = d.end || '';
      const links = [
        ['Google 飯店', 'https://www.google.com/travel/hotels?hl=zh-TW&q=' + encodeURIComponent(city + ' 飯店') + (ci ? '&checkin=' + ci + '&checkout=' + co : '')],
        ['Booking.com', 'https://www.booking.com/searchresults.zh-tw.html?ss=' + encodeURIComponent(city) + (ci ? '&checkin=' + ci + '&checkout=' + co : '') + '&group_adults=2'],
        ['Agoda', 'https://www.agoda.com/zh-tw/search?textToSearch=' + encodeURIComponent(city) + (ci ? '&checkIn=' + ci + '&checkOut=' + co : '') + '&adults=2'],
        ['Airbnb', 'https://www.airbnb.com.tw/s/' + encodeURIComponent(city) + '/homes' + (ci ? '?checkin=' + ci + '&checkout=' + co + '&adults=2' : '')],
      ];
      view.innerHTML = head + '<h2>住在哪裡？</h2>' +
        '<div class="card"><div class="title">建議住在：' + esc(near ? (near.area + '・' + near.name + ' 附近') : city + ' 市中心') + '</div>' +
        '<div class="muted small">這是你選的景點的中心位置，住這附近每天移動最少。大城市建議選離地鐵或 JR 站 5 分鐘內的。</div>' +
        '<div class="qs" style="margin-top:8px">' + links.map((l) => '<a href="' + esc(l[1]) + '" target="_blank" rel="noopener">' + l[0] + '</a>').join('') + '</div>' +
        '<div class="small muted" style="margin-top:6px">住宿價格追蹤、開業年份和一星差評分析還在開發中，先用上面的網站比價。</div></div>' +
        '<div class="card"><div class="title">已經訂好或想住的地方（可空白）</div>' +
        '<label class="f"><span>飯店或區域名稱</span><input type="text" id="w_hotel" value="' + esc((w.base && w.base.name) || '') + '" placeholder="例如 札幌站、薄野、JR Tower Hotel"></label>' +
        '<button class="btn sec small" id="w_find">📍 找位置</button> <span class="small muted" id="w_msg">' + (w.base && w.base.lat ? '已設定位置' : '空白的話就用景點中心當起點') + '</span><div id="w_list"></div></div>' +
        '<div class="wnav"><button class="btn sec" id="w_back">上一步</button><button class="btn" id="w_next">產生草稿行程</button></div>';
      TH.$('#w_find', view).onclick = async () => {
        const q = TH.$('#w_hotel', view).value.trim(); if (!q) return;
        const msg = TH.$('#w_msg', view), box = TH.$('#w_list', view); msg.textContent = '查詢中…';
        try {
          const rs = await TH.geoSearch(q + ' ' + city);
          if (!rs.length) { msg.textContent = '找不到，換個寫法（例如加上「駅」或區名）'; return; }
          msg.textContent = '選一個';
          box.innerHTML = rs.map((r, i) => '<button type="button" class="opt btnlike" data-g="' + i + '">' + esc(r.label) + '</button>').join('');
          box.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => { const r = rs[+b.dataset.g]; w.base = { name: q, lat: r.lat, lng: r.lng }; box.innerHTML = ''; msg.textContent = '已設定位置'; }));
        } catch (e) { msg.textContent = '查詢失敗：' + e.message; }
      };
      TH.$('#w_back', view).onclick = () => { w.step = 2; wizard(view, tripId); };
      TH.$('#w_next', view).onclick = async () => {
        const name = TH.$('#w_hotel', view).value.trim();
        if (!w.base || !w.base.lat) w.base = { name: name || '景點中心（暫定住宿）', lat: c.lat, lng: c.lng, guess: true };
        else if (name) w.base.name = name;
        await generate(t, w, sel);
        delete W[tripId];
        TH.go('#/plan/' + tripId);
      };
    }
  }

  async function generate(t, w, sel) {
    const d = t.data, n = dayCount(d), limit = await stepLimitOf(t.id);
    const spots = sel.map((x) => ({ name: x.name, ja: x.ja || '', cat: x.cat, lat: x.lat, lng: x.lng, stay: STAY[x.cat] || 60, wd: x.wd || null, area: x.area, desc: x.desc || '' }));
    const r = draft(spots, w.base, n, limit);
    // 清掉舊的草稿站點（自己鎖定的保留）
    const old = await TH.docs.list('stop', { trip: t.id });
    for (const s of old) if (!s.data.locked) await TH.docs.remove(s.id);
    for (let i = 0; i < r.days.length; i++) {
      for (let j = 0; j < r.days[i].length; j++) await TH.docs.save('stop', Object.assign({}, r.days[i][j], { day: i + 1, order: j + 1 }), { trip: t.id });
    }
    for (let j = 0; j < r.rest.length; j++) await TH.docs.save('stop', Object.assign({}, r.rest[j], { day: 0, order: j + 1 }), { trip: t.id });
    await TH.docs.save('trip', Object.assign({}, d, { stage: d.stage === 'idea' ? 'plan' : d.stage, plan: { areas: w.areas, base: w.base, generated: TH.now(), limit } }), { id: t.id });
    TH.toast('草稿完成：排了 ' + r.days.reduce((a, x) => a + x.length, 0) + ' 個、備選 ' + r.rest.length + ' 個');
  }


  /* ---------- Google 評分、評論、營業時間（看的時候才查，不存） ---------- */
  const STATUS = { OPERATIONAL: '✅ 營業中', CLOSED_TEMPORARILY: '⚠️ 暫停營業', CLOSED_PERMANENTLY: '❌ 已歇業' };
  /** x: {name, ja, adm/area, lat, lng, wd, gid}；onGid(gid) 找到編號時呼叫（存回去） */
  TH.gplace = async function (x, onGid) {
    const card = TH.sheet.open('<h3>' + esc(x.name) + '</h3><div id="gp" class="muted">向 Google 查詢中…</div>');
    const box = TH.$('#gp', card);
    try {
      let gid = x.gid;
      if (!gid) {
        const q = [x.ja || x.name, x.adm || x.area || ''].join(' ').trim();
        gid = (await TH.api('places.matchGoogle', { q, lat: x.lat, lng: x.lng, wd: x.wd || '' })).gid;
        if (!gid) { box.textContent = 'Google 上找不到這個地點。'; return; }
        if (onGid) onGid(gid);
      }
      const g = await TH.api('places.google', { gid });
      box.className = '';
      box.innerHTML =
        '<div class="row"><b class="grow" style="font-size:17px">' + esc(g.name) + '</b>' + (g.status ? '<span class="small">' + (STATUS[g.status] || esc(g.status)) + '</span>' : '') + '</div>' +
        (g.rating ? '<div style="margin:4px 0"><span class="stars">★</span> <b>' + g.rating + '</b> <span class="muted small">（' + Number(g.count).toLocaleString() + ' 則評論）</span>' + (g.type ? '・<span class="small muted">' + esc(g.type) + '</span>' : '') + '</div>' : '') +
        (g.summary ? '<p class="small">' + esc(g.summary) + '</p>' : '') +
        (g.hours.length ? '<details><summary class="small">營業時間' + (g.openNow === true ? '（現在營業中）' : g.openNow === false ? '（現在休息中）' : '') + '</summary><div class="small">' + g.hours.map(esc).join('<br>') + '</div></details>' : '') +
        (g.reviews.length ? '<h4 style="margin:12px 0 6px">評論</h4>' + g.reviews.map((r) => '<div class="card" style="padding:10px 12px"><div class="small"><span class="stars">' + '★'.repeat(r.rating || 0) + '</span> ' +
          (r.authorUri ? '<a href="' + esc(r.authorUri) + '" target="_blank" rel="noopener">' + esc(r.author) + '</a>' : esc(r.author)) + '・' + esc(r.when) + '</div><div class="small" style="margin-top:4px;white-space:pre-wrap">' + esc(r.text) + '</div></div>').join('') : '') +
        '<div class="qs" style="margin-top:8px">' + (g.maps ? '<a href="' + esc(g.maps) + '" target="_blank" rel="noopener">在 Google 地圖看全部評論</a>' : '') + (g.web ? '<a href="' + esc(g.web) + '" target="_blank" rel="noopener">官方網站</a>' : '') + '</div>' +
        '<p class="small muted">資料來源：Google 地圖。評分和評論不會存進 App，每次打開都是最新的。</p>';
    } catch (e) { box.textContent = '查詢失敗：' + e.message; }
  };

  /* ---------- 找附近的餐廳（插進某一天） ---------- */
  async function findFood(tripId, day, anchor, list, after) {
    const card = TH.sheet.open('<h3>' + esc(anchor.name) + ' 附近的餐廳</h3><div class="chips" id="ff_t">' +
      [['restaurant', '餐廳'], ['ramen_restaurant', '拉麵'], ['sushi_restaurant', '壽司'], ['cafe', '咖啡'], ['bakery', '麵包甜點']].map((t, i) => '<button data-t="' + t[0] + '" class="' + (i ? '' : 'cur') + '">' + t[1] + '</button>').join('') +
      '</div><div id="ff" class="muted">查詢中…</div>');
    const run = async (type) => {
      const box = TH.$('#ff', card); box.className = 'muted'; box.textContent = '查詢中…';
      try {
        const r = await TH.api('places.nearby', { lat: anchor.lat, lng: anchor.lng, radius: 800, types: [type], max: 15 });
        box.className = '';
        box.innerHTML = (r.places.length ? r.places.map((p, i) => '<div class="card" style="padding:10px 12px"><div class="row"><div class="grow"><b>' + esc(p.name) + '</b><br><span class="small muted">' +
          (p.rating ? '★ ' + p.rating + '（' + Number(p.count).toLocaleString() + '）' : '沒有評分') + (p.type ? '・' + esc(p.type) : '') + (p.lat != null ? '・' + Math.round(km(anchor, p) * 1000) + ' 公尺' : '') + '</span></div>' +
          '<div class="col"><button class="btn small" data-add="' + i + '">加入</button><button class="btn sec small" data-info="' + i + '">評論</button></div></div></div>').join('')
          : '<p>附近 800 公尺內沒有找到。</p>') + '<p class="small muted">資料來源：Google 地圖，依評分和評論數排序。</p>';
        box.querySelectorAll('[data-add]').forEach((b) => (b.onclick = async () => {
          const p = r.places[+b.dataset.add];
          const after_ = list.findIndex((s) => s.id === after);
          const arr = list.slice();
          const doc = await TH.docs.save('stop', { name: p.name, cat: '餐廳', lat: p.lat, lng: p.lng, stay: 60, gid: p.gid, day, order: 0, source: 'google' }, { trip: tripId });
          arr.splice(after_ + 1, 0, doc);
          for (let k = 0; k < arr.length; k++) await TH.docs.save('stop', Object.assign({}, arr[k].data, { order: k + 1 }), { id: arr[k].id, trip: tripId });
          TH.sheet.close(); TH.toast('已加入'); TH.render();
        }));
        box.querySelectorAll('[data-info]').forEach((b) => (b.onclick = () => TH.gplace(Object.assign({}, r.places[+b.dataset.info]))));
      } catch (e) { box.textContent = '查詢失敗：' + e.message; }
    };
    card.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { card.querySelectorAll('[data-t]').forEach((x) => x.classList.toggle('cur', x === b)); run(b.dataset.t); }));
    run('restaurant');
  }

  /* ---------- 行程草稿畫面 ---------- */
  const curDay = {};

  async function board(view, tripId) {
    const t = await TH.docs.get(tripId);
    if (!t) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    const d = t.data, n = dayCount(d), base = (d.plan && d.plan.base) || null;
    TH.setTitle('行程：' + d.name, '#/trips/' + tripId);
    const limit = await stepLimitOf(tripId);
    const stops = await TH.docs.list('stop', { trip: tripId });
    if (!stops.length) {
      view.innerHTML = '<div class="empty"><div class="big">🧭</div><p>還沒有行程草稿</p><button class="btn" id="go">開始引導規劃</button></div>';
      TH.$('#go', view).onclick = () => TH.go('#/plan/' + tripId + '/wizard'); return;
    }
    const byDay = {}; stops.forEach((s) => (byDay[s.data.day] = byDay[s.data.day] || []).push(s));
    Object.values(byDay).forEach((a) => a.sort((x, y) => x.data.order - y.data.order));
    const day = curDay[tripId] === 0 ? 0 : Math.min(curDay[tripId] || 1, n);
    const list = byDay[day] || [], rest = byDay[0] || [];
    const sc = schedule(list, base, limit);
    let h = '<div class="chips scroll">' + Array.from({ length: n }, (_, i) => {
      const k = i + 1, ss = schedule(byDay[k] || [], base, limit);
      return '<button data-day="' + k + '" class="' + (k === day ? 'cur' : '') + '">' + dateOf(d, k) + (ss.over ? ' ⚠️' : '') + '</button>';
    }).join('') + '<button data-day="0" class="' + (day === 0 ? 'cur' : '') + '">備選 ' + rest.length + '</button></div>';
    if (base) h += '<div class="small muted" style="margin:0 2px 8px">🏨 住宿：' + esc(base.name) + (base.guess ? '（暫定，可在引導第 3 步改）' : '') + '</div>';
    if (day === 0) {
      h += '<p class="small muted">沒排進去的景點放這裡，可以排到任何一天。</p>';
      h += rest.length ? rest.map((s) => '<div class="card stop"><div class="row"><div class="grow"><div class="title">' + esc(s.data.name) + '</div><div class="small muted">' + esc(s.data.cat) + '・' + esc(s.data.area || '') + '</div></div>' +
        '<select data-mv="' + s.id + '"><option value="">排到…</option>' + Array.from({ length: n }, (_, k) => '<option value="' + (k + 1) + '">' + dateOf(d, k + 1) + '</option>').join('') + '</select></div></div>').join('')
        : '<div class="empty"><p class="muted">沒有備選</p></div>';
    } else {
      const pct = Math.min(100, Math.round((sc.steps / limit) * 100));
      h += '<div class="card"><div class="row"><b class="grow">' + dateOf(d, day) + (day === 1 ? '・抵達日' : day === n ? '・回程日' : '') + '</b>' +
        '<span class="small ' + (sc.over ? 'bad' : 'muted') + '">約 ' + sc.steps.toLocaleString() + ' / ' + limit.toLocaleString() + ' 步</span></div>' +
        '<div class="meter"><i style="width:' + pct + '%;background:' + (sc.over ? 'var(--bad)' : pct > 85 ? 'var(--warn)' : 'var(--ok)') + '"></i></div>' +
        '<div class="small muted">' + (list.length ? '09:30 出門 → 約 ' + hhmm(sc.end) + ' 回到住宿' : '這天還沒有安排') + (sc.over ? '・<b style="color:var(--bad)">超過步數上限，建議移一個到別天或改搭計程車</b>' : '') + '</div></div>';
      let prev = base;
      sc.rows.forEach((r, i) => {
        const s = r.s, x = s.data;
        const nav = 'https://www.google.com/maps/dir/?api=1' + (prev && prev.lat != null ? '&origin=' + prev.lat + ',' + prev.lng : '') + '&destination=' + encodeURIComponent(x.lat != null ? x.lat + ',' + x.lng : x.name) + '&travelmode=' + (r.leg.mode === '走路' || r.leg.walk ? 'walking' : 'transit');
        h += '<div class="leg small muted">↓ ' + r.leg.mode + ' 約 ' + r.leg.min + ' 分' + (r.leg.km ? '（' + r.leg.km.toFixed(1) + ' km）' : '') + ' <a href="' + esc(nav) + '" target="_blank" rel="noopener">導航</a></div>' +
          '<div class="card stop"><div class="row"><div class="grow"><div class="small" style="color:var(--accent)">' + hhmm(r.arrive) + '–' + hhmm(r.leave) + '</div>' +
          '<div class="title">' + esc(x.name) + '</div><div class="small muted">' + esc(x.cat) + (x.ja && x.ja !== x.name ? '・' + esc(x.ja) : '') + '</div></div>' +
          '<div class="col"><button class="btn sec small" data-up="' + s.id + '"' + (i ? '' : ' disabled') + '>↑</button><button class="btn sec small" data-dn="' + s.id + '"' + (i < list.length - 1 ? '' : ' disabled') + '>↓</button></div></div>' +
          '<div class="row small" style="margin-top:6px;flex-wrap:wrap">停留 <button class="btn sec small" data-st="' + s.id + '" data-v="-15">−</button><b>' + x.stay + ' 分</b><button class="btn sec small" data-st="' + s.id + '" data-v="15">＋</button>' +
          '<select data-mv="' + s.id + '"><option value="">移到…</option>' + Array.from({ length: n }, (_, k) => k + 1).filter((k) => k !== day).map((k) => '<option value="' + k + '">' + dateOf(d, k) + '</option>').join('') + '<option value="0">備選</option></select></div>' +
          '<div class="row" style="margin-top:6px;gap:6px"><button class="btn sec small" data-gr="' + s.id + '">⭐ 評分・營業時間</button>' +
          (x.cat !== '餐廳' ? '<button class="btn sec small" data-food="' + s.id + '">🍜 附近吃什麼</button>' : '') + '</div></div>';
        prev = x;
      });
      if (list.length && base) { const b = legOf(prev, base, list[list.length - 1].data.rtBack); h += '<div class="leg small muted">↓ ' + b.mode + ' 約 ' + b.min + ' 分 回到住宿</div>'; }
    }
    h += (day > 0 && list.length ? '<button class="btn block" id="p_rt" style="margin-top:8px">🚃 ' + (sc.real ? '重新查' : '用 Google 查') + '這天的真實交通時間</button>' : '') +
      '<div class="wnav"><button class="btn sec" id="p_redo">重新引導</button><button class="btn sec" id="p_map">整天路線地圖</button></div>' +
      '<p class="small muted">' + (sc.real ? '走路和計程車時間來自 Google 路線；日本的電車、巴士 Google 不提供給程式查，所以用估算，出發時按「導航」看 Google 地圖的實際班次。調整順序後要再按一次。' : '目前的交通時間是直線距離估算（1.2 公里內算走路，其他算搭車）。按上面的按鈕改用 Google 真實路線。') + '</p>';
    view.innerHTML = h;

    const save = (s, patch) => TH.docs.save('stop', Object.assign({}, s.data, patch), { id: s.id, trip: tripId });
    const find = (id) => stops.find((s) => s.id === id);
    const renum = async (arr) => { for (let i = 0; i < arr.length; i++) if (arr[i].data.order !== i + 1) await save(arr[i], { order: i + 1 }); };
    view.querySelectorAll('[data-day]').forEach((b) => (b.onclick = () => { curDay[tripId] = +b.dataset.day; board(view, tripId); }));
    view.querySelectorAll('[data-up],[data-dn]').forEach((b) => (b.onclick = async () => {
      const id = b.dataset.up || b.dataset.dn, arr = list.slice(), i = arr.findIndex((s) => s.id === id), j = b.dataset.up ? i - 1 : i + 1;
      [arr[i], arr[j]] = [arr[j], arr[i]]; await renum(arr); board(view, tripId);
    }));
    view.querySelectorAll('[data-st]').forEach((b) => (b.onclick = async () => {
      const s = find(b.dataset.st); await save(s, { stay: Math.max(15, (Number(s.data.stay) || 0) + Number(b.dataset.v)) }); board(view, tripId);
    }));
    view.querySelectorAll('[data-mv]').forEach((sel) => (sel.onchange = async () => {
      if (sel.value === '') return;
      const s = find(sel.dataset.mv), to = Number(sel.value);
      await save(s, { day: to, order: ((byDay[to] || []).length) + 1 });
      await renum((byDay[s.data.day] || []).filter((x) => x.id !== s.id));
      board(view, tripId);
    }));
    view.querySelectorAll('[data-gr]').forEach((b) => (b.onclick = () => {
      const s = find(b.dataset.gr);
      TH.gplace(s.data, (gid) => save(s, { gid }));
    }));
    view.querySelectorAll('[data-food]').forEach((b) => (b.onclick = () => {
      const s = find(b.dataset.food);
      findFood(tripId, day, s.data, list, s.id);
    }));
    const rtb = TH.$('#p_rt', view);
    if (rtb) rtb.onclick = async () => {
      if (!base) return TH.toast('還沒有住宿位置，先到引導第 3 步設定');
      const pts = [base].concat(list.map((x) => x.data)).concat([base]);
      if (pts.some((p) => p.lat == null)) return TH.toast('有景點沒有位置，先定位');
      rtb.disabled = true; rtb.textContent = '查詢中…';
      try {
        const legs = pts.slice(0, -1).map((p, i) => ({ from: { lat: +p.lat, lng: +p.lng }, to: { lat: +pts[i + 1].lat, lng: +pts[i + 1].lng } }));
        const r = await TH.api('routes.legs', { legs });
        for (let i = 0; i < list.length; i++) {
          const s0 = list[i], rt = r.legs[i] ? Object.assign({ k: legKey(pts[i], pts[i + 1]), at: Date.now() }, r.legs[i]) : null;
          const extra = { rt };
          if (i === list.length - 1) { const b = r.legs[i + 1]; extra.rtBack = b ? Object.assign({ k: legKey(pts[i + 1], base), at: Date.now() }, b) : null; }
          await TH.docs.save('stop', Object.assign({}, s0.data, extra), { id: s0.id, trip: tripId });
        }
        TH.toast('已更新交通時間'); board(view, tripId);
      } catch (e) { TH.toast('查詢失敗：' + e.message); rtb.disabled = false; rtb.textContent = '🚃 用 Google 查這天的真實交通時間'; }
    };
    TH.$('#p_redo', view).onclick = () => TH.go('#/plan/' + tripId + '/wizard');
    TH.$('#p_map', view).onclick = () => {
      const pts = list.map((s) => s.data).filter((x) => x.lat != null);
      if (!pts.length) return TH.toast('這天沒有站點');
      const o = base ? base.lat + ',' + base.lng : pts[0].lat + ',' + pts[0].lng;
      const way = pts.slice(0, 9).map((x) => x.lat + ',' + x.lng).join('|');
      window.open('https://www.google.com/maps/dir/?api=1&origin=' + o + '&destination=' + o + '&waypoints=' + encodeURIComponent(way) + '&travelmode=transit', '_blank');
    };
  }

  TH.register({
    id: 'plan', title: '行程規劃', tab: null,
    render: (view, args) => (args[1] === 'wizard' ? wizard(view, args[0]) : board(view, args[0])),
  });
  TH.plan = { draft, schedule, leg, km }; // 測試用
})();
