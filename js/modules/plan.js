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
  /* 停留時間、步數只讀分類總表（規則書 4-4） */
  const X = window.TH_TAX, cat2 = (x) => X.catOf(x.cat, x.name);
  const stayOf = (x) => X.stay(cat2(x)), insideOf = (x) => X.steps(cat2(x));
  const FULL_DAY = 8 * 60;                // 整天可用 8 小時（含交通）
  const FIRST_DAY = 3.5 * 60, LAST_DAY = 2.5 * 60;
  const BASE_STEPS = 1500;                // 飯店、吃飯等零碎步數

  function km(a, b) {
    if (!a || !b || a.lat == null || b.lat == null) return Infinity;   // 沒定位不猜距離
    const R = 6371, r = Math.PI / 180;
    const dLa = (b.lat - a.lat) * r, dLo = (b.lng - a.lng) * r;
    const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  /** 一段移動：1.2 公里內走路，其他搭車 */
  function leg(a, b) {
    const d = km(a, b) * 1.3; // 直線換成實際路程
    if (d > 260 && [a, b].every((p) => /機場|空港|airport/i.test(p.name || ''))) return { mode: '飛機', min: Math.round(45 + d / 1.3 / 12), steps: 500, km: d };   // 還沒填航班時的估算
    if (d <= 1.2) return { mode: '走路', min: Math.round(d * 14) + 3, steps: Math.round(d * 1350), km: d };
    return { mode: d > 25 ? '電車／巴士（長程）' : '電車／巴士', min: Math.round(18 + Math.min(d, 60) * 2.2 + Math.max(0, d - 60) * 0.7), steps: 900, km: d };   // 60 公里以上當成特急；新幹線會更快，要自己填班次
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
  const capDef = (i, n) => (n === 1 ? FULL_DAY : i === 1 ? FIRST_DAY : i === n ? LAST_DAY : FULL_DAY);

  async function stepLimitOf(tripId) {
    const ms = await TH.docs.list('member', { trip: tripId });
    const lims = ms.map((m) => Number(m.data.stepLimit) || 0).filter(Boolean);
    return lims.length ? Math.min(...lims) : (await TH.settings.get('stepLimit')) || 18000;
  }

  /* ---------- 產生草稿 ----------
   * 1. 整天的日子：先挑「離住宿最遠」的景點當當天的中心（例如小樽一日遊），再把它附近的景點串進來，
   *    每天的數量盡量平均，時間或步數滿了就停。
   * 2. 抵達日、回程日：只放住宿附近（8 公里內）剩下的景點。
   * 3. 每天的順序：從住宿出發，每次走最近的下一站。
   * 4. 放不下的進「待排」。 */
  function fits(dayList, c, base, cap, limit) {
    const test = dayList.concat([c]);
    const ordered = nnOrder(test, base);
    let t = 0, steps = BASE_STEPS, cur = base;
    ordered.forEach((x) => { const l = leg(cur, x); t += l.min + x.stay; steps += l.steps + insideOf(x); cur = x; });
    const back = leg(cur, base); t += back.min; steps += back.steps;
    return t <= cap && steps <= limit;
  }
  function nnOrder(list, base) {
    const pool = list.slice(), out = []; let cur = base;
    while (pool.length) { pool.sort((a, b) => km(cur, a) - km(cur, b)); cur = pool.shift(); out.push(cur); }
    return out;
  }
  /** caps：有航班時間時，第一天和最後一天實際能玩幾分鐘 */
  function draft(spots, base, n, limit, caps) {
    const capOf = (i, k) => (caps && caps[i] != null ? caps[i] : capDef(i, k));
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
  const W = {};   // 每趟旅程的精靈狀態
  /* 選到一半關掉 App 也不會白選：區域和勾選存在手機，排好就清掉 */
  const keepW = (id, w) => TH.meta.set('wiz:' + id, w ? { step: Math.min(2, w.step), areas: w.areas, picked: w.picked } : null).catch(() => {});

  async function wizard(view, tripId, jump) {
    const t = await TH.docs.get(tripId);
    if (!t) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    const d = t.data;
    TH.setTitle('規劃：' + d.name, '#/trips/' + tripId);
    const s = await TH.settings.all();
    const sv = W[tripId] ? null : await TH.meta.get('wiz:' + tripId, null).catch(() => null);
    const w = W[tripId] = W[tripId] || (sv && { step: sv.step, areas: sv.areas, picked: sv.picked, base: (d.plan && d.plan.base) || null, lib: {} }) || { step: 1, areas: (d.plan && d.plan.areas) || [], picked: Object.fromEntries(((d.plan && d.plan.picked) || []).map((k) => [k, true])), base: (d.plan && d.plan.base) || null, lib: {} };
    const stopsNow = (await TH.docs.list('stop', { trip: tripId })).filter((x) => x.data.lat != null);
    /* 可以直接跳到某一步：網址 #/plan/<id>/wizard/3，或點上面的步驟 */
    if (jump) { w.step = Math.min(3, Math.max(1, Number(jump) || 1)); delete w.ctr; delete w.hres; if (jump !== true) { history.replaceState(null, '', '#/plan/' + tripId + '/wizard'); } }
    if (w.step === 2 && !w.areas.length) w.step = 1;
    if (w.step === 3 && !(w.all && Object.values(w.picked).some(Boolean)) && !stopsNow.length) w.step = w.areas.length ? 2 : 1;
    if (!s.backendUrl) { view.innerHTML = '<div class="empty"><p>要先到「我 › 雲端同步」設定後端，才讀得到景點庫。</p></div>'; return; }
    const head = '<div class="wsteps">' + ['選區域', '挑景點', '住宿', '排好了'].map((x, i) =>
      '<button type="button" data-step="' + (i + 1) + '" class="' + (w.step === i + 1 ? 'cur' : w.step > i + 1 ? 'done' : '') + '">' + (i + 1) + '. ' + x + '</button>').join('') + '</div>';
    /* 點上面的步驟直接跳過去（委派到 view，只綁一次） */
    view._wiz = { tripId, w, stops: stopsNow.length };
    if (!view._wizBound) {
      view._wizBound = true;
      view.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('.wsteps [data-step]'); if (!b || !view._wiz) return;
        const { tripId: id, w: ww, stops } = view._wiz, k = +b.dataset.step;
        if (k === 4) { if (!stops) return TH.toast('還沒有行程，先完成第 3 步'); return TH.go('#/plan/' + id); }
        if (k === 2 && !ww.areas.length) return TH.toast('先選區域');
        if (k === 3 && !(ww.all && Object.values(ww.picked).some(Boolean)) && !stops) return TH.toast('先挑景點');
        if (k === ww.step) return;
        if (k === 3) { delete ww.ctr; delete ww.hres; }
        ww.step = k; wizard(view, id);
      });
    }

    if (w.step === 1) {
      view.innerHTML = head + '<div class="card muted">讀取景點庫的區域…</div>';
      let areas;
      try { areas = await TH.explore.areas(); } catch (e) { view.innerHTML = head + '<div class="card">讀取失敗：' + esc(e.message) + '</div>'; return; }
      /* 收藏裡有、景點庫還沒有的城市（例如歐洲）也可以選，只用收藏排 */
      const mineAll = (await TH.docs.list('place')).filter((p) => p.data.lat != null);
      const extra = {};
      mineAll.forEach((p) => { const c = p.data.city || p.data.area; if (!c) return; if (areas.some((a) => a.area.includes(c) || c.includes(a.area.split('・')[0]))) return; extra[c] = (extra[c] || 0) + 1; });
      areas = areas.concat(Object.keys(extra).map((c) => ({ area: c, total: extra[c], mineOnly: true })));
      if (!w.areas.length) {
        const toks = String(d.city || '').split(/[、,，\s]+/).filter(Boolean);
        w.areas = areas.filter((a) => toks.some((k) => a.area.includes(k) || k.includes(a.area.split('・')[0]))).map((a) => a.area);
      }
      view.innerHTML = head + '<h2>這趟要去哪些區域？</h2><p class="muted small">依旅程的城市「' + esc(d.city || '未填') + '」先幫你勾好，可以多選。選好後會列出那裡的熱門景點讓你挑。</p>' +
        '<div class="card">' + areas.map((a) => '<label class="list-item"><input type="checkbox" data-area="' + esc(a.area) + '"' + (w.areas.includes(a.area) ? ' checked' : '') + '> <span class="grow">' + esc(a.area) + '</span><span class="muted small">' + (a.mineOnly ? '收藏 ' + a.total + ' 個（景點庫還沒有）' : a.total + ' 個景點') + '</span></label>').join('') + '</div>' +
        '<p class="small muted">清單裡沒有你要去的城市？先到「探索」把想去的地方按「＋ 收藏」，那個城市就會出現在這裡。</p><button class="btn block" id="w_next">下一步：挑景點</button>';
      TH.$('#w_next', view).onclick = () => {
        w.areas = [...view.querySelectorAll('[data-area]')].filter((x) => x.checked).map((x) => x.dataset.area);
        if (!w.areas.length) return TH.toast('至少選一個區域');
        w.step = 2; keepW(tripId, w); wizard(view, tripId);
      };
      return;
    }

    if (w.step === 2) {
      const E = TH.explore;
      view.innerHTML = head + '<div class="card muted">讀取景點…</div>';
      try {
        await Promise.all(w.areas.map(async (a) => { if (!w.lib[a]) w.lib[a] = await E.spots(a); }));
      } catch (e) { view.innerHTML = head + '<div class="card">讀取失敗：' + esc(e.message) + '</div>'; return; }
      const mine = (await TH.docs.list('place')).filter((p) => p.data.lat != null && w.areas.some((a) => [p.data.area, p.data.city].some((x) => x && (a.includes(x) || x.includes(a.split('・')[0])))));
      /* 先列出景點，Google 評分問到了再補：以前兩個都等完才出現。一區只問一次 */
      const rated = w.rated || (w.rated = {}), wait = w.areas.filter((a) => !rated[a] || rated[a].then);
      let all, auto = !Object.keys(w.picked).length || w.auto, loading = wait.length > 0;
      const build = () => { all = [];
      mine.forEach((p) => all.push({ key: 'my:' + p.id, name: p.data.name, ja: '', cat: p.data.type || '景點', area: p.data.city || p.data.area, lat: p.data.lat, lng: p.data.lng, pop: 99, geoLevel: p.data.geoLevel || '', desc: p.data.note, img: p.data.img || '', mine: true, wd: p.data.wd, pid: p.id, gid: p.data.gid || '', costs: p.data.costs || [], dwell: p.data.dwell || null }));
      w.areas.forEach((a) => (w.lib[a] || []).forEach((p) => {
        if (p.status === '不去' || p.cat === '住宿' || p.lat === '' || p.lat == null) return;
        const own = all.find((x) => (x.wd && x.wd === p.id) || (x.mine && ((x.gid && x.gid === p.gid) || (x.name === p.name && TH.plan.km({ lat: +x.lat, lng: +x.lng }, { lat: +p.lat, lng: +p.lng }) < 1))));
        if (own) { if (own.mine) { own.g = own.g || p.g || null; own.img = own.img || p.img || ''; own.season = own.season || p.season || ''; own.desc = own.desc || E.about(p); if (own.cat === '景點') own.cat = p.cat; } return; }   // 收藏過的只出現一次，把評分和介紹補上去
        all.push({ key: 'wd:' + p.id, name: p.name, ja: p.ja, cat: p.cat, area: a, lat: Number(p.lat), lng: Number(p.lng), pop: Number(p.pop) || 0, desc: E.about(p), intro: p.intro || '', season: p.season || '', img: p.img || '', g: p.g || null, rank: p.rank, gid: p.gid || '', wd: p.only ? null : p.id, want: p.status === '想去' });
      }));
      all.sort((a, b) => !!b.mine - !!a.mine || (a.rank == null ? 99 : a.rank) - (b.rank == null ? 99 : b.rank) || b.pop - a.pop);
      w.all = all;
      if (auto) {   // 還沒自己勾過：評分到了就用評分重挑
        w.auto = true; w.picked = {};
        // 預設勾：口袋名單、標過想去的、人氣前 12 名
        let hot = 0; all.forEach((x) => { const sight = x.cat !== '其他' && !X.isFest(x.name); if (x.mine || x.want || (sight && (x.g || x.pop >= 4) && hot++ < 12)) w.picked[x.key] = true; });
      }
      };
      build();
      const mineNow = () => { auto = w.auto = false; keepW(tripId, w); };
      const n = dayCount(d);
      const cnt = () => Object.values(w.picked).filter(Boolean).length;
      /* 你去的那幾天剛好是花季嗎：季節文字裡的月份跟旅程月份對一下 */
      const mon = d.start ? [...new Set([d.start, d.end || d.start].map((x) => +x.slice(5, 7)))] : [], now = (x) => String(x.season || '').split('；').filter((q) => { const m = (q.match(/\d+(?= 月)/g) || []).map(Number); return m.length && mon.some((k) => (m.length > 1 ? (m[0] <= m[m.length - 1] ? k >= m[0] && k <= m[m.length - 1] : k >= m[0] || k <= m[m.length - 1]) : k === m[0])); }).map((q) => q.split(' ')[0]);
      const f = w.f || (w.f = Object.assign(E.F0(), { only: false }));
      const one = (x) => { const k = E.facts(x), s0 = now(x); return '<label class="card pick pk2">' + (x.img ? '<img class="th" loading="lazy" decoding="async" src="' + esc(E.imgUrl(x.img)) + '" alt="" onerror="this.remove()">' : TH.look.thumb({ name: x.name, cat: k.cat }, 24)) +
        '<span class="grow"><b>' + esc(x.name) + '</b>' + (x.mine ? ' <span class="tag ok">收藏</span>' : '') + (x.want ? ' <span class="tag ok">想去</span>' : '') + (E.top(x.g) ? ' <em class="hotb">熱門</em>' : '') + E.rate(x.g) + '<span class="small muted">' + esc([k.cat, k.min ? '約 ' + TH.dd.stayTxt(k.min) : '', w.areas.length > 1 ? x.area : ''].filter(Boolean).join('，')) + '</span>' + (s0.length ? '<span class="seanow">你去的時候可能遇到' + s0.join('、') + '</span>' : '') + (x.desc ? '<span class="small dsc">' + esc(String(x.desc).slice(0, 90)) + '</span>' : '') + '</span><input type="checkbox" data-k="' + esc(x.key) + '"' + (w.picked[x.key] ? ' checked' : '') + ' aria-label="選 ' + esc(x.name) + '"></label>'; };
      const list = () => all.filter((x) => (!f.only || w.picked[x.key]) && E.pass(f, x, E.facts(x)));
      const fill = () => { const box = TH.$('#w_l', view); if (!box) return; const L = list(); TH.$('#w_n', view).textContent = L.length === all.length ? '' : '列出 ' + L.length + ' 個'; if (L.length) E.pour(box, L, one); else box.innerHTML = '<div class="card muted small">沒有符合的，放寬條件看看</div>'; };
      const draw = () => {
        view.innerHTML = head + '<h2>想去哪些地方？</h2><p class="muted small">已先勾好你的收藏和最熱門的。' + n + ' 天大約可以排 ' + Math.max(3, (n - 1) * 4) + ' 個，多勾沒關係，排不下的會放進「待排」。</p>' + (loading ? '<p class="muted small" id="w_g" role="status">正在補 Google 評分，可以先挑</p>' : '') +
          '<div class="v2 xl">' + E.bar(f, '搜尋名稱、想看的東西') + '</div><div class="row small" style="margin:10px 2px 8px"><span class="grow">已選 <b>' + cnt() + '</b> 個　<span id="w_n" class="muted"></span></span><button class="btn sec small" id="w_only" aria-pressed="' + f.only + '">' + (f.only ? '看全部' : '只看已選') + '</button><button class="btn sec small" id="w_none">全部取消</button></div><div id="w_l"></div>' +
          '<div class="wnav"><button class="btn sec" id="w_back">上一步</button><button class="btn" id="w_next">下一步：住宿</button></div>';
        fill(); E.bindBar(view, f, () => all, true, fill, draw);
        TH.$('#w_l', view).onchange = (e) => { const c = e.target.closest('[data-k]'); if (!c) return; w.picked[c.dataset.k] = c.checked; mineNow(); TH.$('.row b', view).textContent = cnt(); };
        TH.$('#w_only', view).onclick = () => { f.only = !f.only; draw(); };
        TH.$('#w_none', view).onclick = () => { const was = w.picked, n0 = cnt(); if (!n0) return; w.picked = {}; all.forEach((x) => (w.picked[x.key] = false)); mineNow(); draw(); TH.undo('取消了 ' + n0 + ' 個', '', () => { w.picked = was; keepW(tripId, w); if (w.step === 2) draw(); }); };
        TH.$('#w_back', view).onclick = () => { w.step = 1; wizard(view, tripId); };
        TH.$('#w_next', view).onclick = () => { if (!cnt()) return TH.toast('至少選一個'); delete w.ctr; delete w.hres; w.step = 3; wizard(view, tripId); };
      };
      draw();
      if (loading) {
        await Promise.all(wait.map((a) => (rated[a] = rated[a] || E.hot(a, w.lib[a]).then((v) => { w.lib[a] = v; rated[a] = true; }))));
        const box = TH.$('#w_g', view); loading = false; if (!box) return;   // 已經去別的步驟或別的頁
        /* 還沒動手就重排（熱門的排前面）；已經在勾或往下看了，只補評分，順序不動 */
        const was = all.map((x) => x.key), calm = auto && scrollY < 200 && !f.q; build();
        if (!calm) { const at = new Map(was.map((k, i) => [k, i])); all.sort((a, b) => (at.has(a.key) ? at.get(a.key) : 1e6) - (at.has(b.key) ? at.get(b.key) : 1e6)); }
        const y = scrollY; if (calm) draw(); else { box.remove(); if (document.activeElement !== TH.$('#x_q', view)) { fill(); scrollTo(0, y); } }
      }
      return;
    }

    if (w.step === 3) {
      /* 從第 2 步過來用勾選的景點；直接跳來（例如只想換飯店）就用目前行程裡的景點 */
      const fromStops = !(w.all && Object.values(w.picked).some(Boolean));
      const all0 = fromStops ? stopsNow.map((x) => Object.assign({ key: x.id }, x.data)) : w.all.filter((x) => w.picked[x.key]);
      /* 分幾個地方住：只看離這一處最近的景點、用這一處的入住和退房日 */
      const BS = w.stay != null ? (d.plan && d.plan.bases) || [] : [], ST = BS[w.stay], near = ST && all0.filter((x) => x.lat != null && BS.every((b) => b === ST || b.lat == null || km(ST, x) <= km(b, x))), sel = near && near.length ? near : all0;
      const city = (w.areas[0] || d.city || '').split('・')[0];
      const ci = ST && d.start ? TH.dd.dateIso(d, ST.from) : d.start || '', co = ST && d.start ? TH.dd.dateIso(d, ST.to + 1) : d.end || '';
      const ctr = w.ctr || (w.ctr = centerOf(sel));
      const c = ctr.c;
      if (!w.hq) {
        const ms = await TH.docs.list('member', { trip: tripId });
        w.hq = { adults: Math.max(1, ms.length || 2), children: 0, rentals: false, pmin: '', pmax: '', walk: 10, need: {}, rating: 0, sort: 'km' };
      }
      const q = w.hq;
      const links = [
        ['Google 飯店', 'https://www.google.com/travel/hotels?hl=zh-TW&q=' + encodeURIComponent(city + ' 飯店') + (ci ? '&checkin=' + ci + '&checkout=' + co : '')],
        ['Booking.com', 'https://www.booking.com/searchresults.zh-tw.html?ss=' + encodeURIComponent(city) + (ci ? '&checkin=' + ci + '&checkout=' + co : '') + '&group_adults=' + q.adults],
        ['Agoda', 'https://www.agoda.com/zh-tw/search?textToSearch=' + encodeURIComponent(city) + (ci ? '&checkIn=' + ci + '&checkOut=' + co : '') + '&adults=' + q.adults],
        ['Airbnb', 'https://www.airbnb.com.tw/s/' + encodeURIComponent(city) + '/homes' + (ci ? '?checkin=' + ci + '&checkout=' + co + '&adults=' + q.adults : '')],
      ];
      const NEED = [['washer', '洗衣機'], ['kitchen', '廚房'], ['breakfast', '早餐'], ['parking', '停車場'], ['bath', '大浴場・溫泉'], ['wifi', '免費 Wi-Fi']];
      const segBtns = (name, opts, cur) => '<div class="seg" data-seg="' + name + '">' + opts.map((o) => '<button type="button" data-v="' + o[0] + '"' + (String(cur) === String(o[0]) ? ' class="cur"' : '') + '>' + o[1] + '</button>').join('') + '</div>';
      view.innerHTML = head + '<h2>住在哪裡？</h2><p class="muted small">' + (fromStops ? '選好之後，每天的交通會從新的住宿重新算。' : '還沒訂也沒關係，直接按下面「排出每天行程」，之後隨時可以換。') + '</p>' +
        (!fromStops && window.TH_FLIGHT.abroad(d) ? '<div class="card" id="w_fl"><div class="title">✈️ 航班時間</div><div class="muted small" style="margin-bottom:8px">還沒訂就空著，照樣能排：先當成第一天下午 2 點開始、最後一天下午 1 點離開。之後填了會再檢查一次。</div>' + '<div class="v2">' + TH.flight.fields(d.flight) + '</div></div>' : '') +
        '<div class="card"><div class="title">📍 建議住這附近</div>' +
        '<div class="muted small">住這附近，到你選的 ' + ctr.used.length + ' 個景點最省時間。</div>' +
        '<div style="margin-top:6px"><b id="h_label">' + esc(w.hres ? w.hres.label + ' 附近' : '找飯店時會標出最近的車站') + '</b>　<a class="small" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + c.lat.toFixed(5) + ',' + c.lng.toFixed(5) + '">看地圖</a></div>' +
        '<div class="small muted">到各景點平均 ' + ctr.avg.toFixed(1) + ' km</div>' +
        (ctr.far.length ? '<div class="small" style="margin-top:6px">🚄 長程（沒算進中心，建議當天來回或另住一晚）：' + ctr.far.map((x) => esc(x.name) + '（' + Math.round(km(c, x)) + ' km）').join('、') + '</div>' : '') +
        '</div>' +
        '<div class="card"><div class="title">🔎 條件</div>' +
        segBtns('rentals', [['false', '飯店'], ['true', '民宿・公寓']], q.rentals) +
        '<div class="row" style="gap:8px"><label class="f grow"><span>大人</span><input type="number" min="1" max="20" id="h_ad" value="' + q.adults + '"></label><label class="f grow"><span>小孩</span><input type="number" min="0" max="10" id="h_ch" value="' + q.children + '"></label></div>' +
        '<div class="row" style="gap:8px"><label class="f grow"><span>每晚最低（台幣）</span><input type="number" inputmode="numeric" id="h_pmin" value="' + q.pmin + '" placeholder="不限"></label><label class="f grow"><span>每晚最高（台幣）</span><input type="number" inputmode="numeric" id="h_pmax" value="' + q.pmax + '" placeholder="不限"></label></div>' +
        '<div class="small muted">離車站走路</div>' + segBtns('walk', [[5, '5 分內'], [10, '10 分內'], [15, '15 分內'], [0, '不限']], q.walk) +
        '<div class="small muted">一定要有</div><div class="qs" style="margin:4px 0 10px">' + NEED.map((n) => '<label class="chip"><input type="checkbox" data-need="' + n[0] + '"' + (q.need[n[0]] ? ' checked' : '') + '>' + n[1] + '</label>').join('') + '</div>' +
        '<div class="small muted">評分</div>' + segBtns('rating', [[0, '不限'], [3.5, '3.5+'], [4, '4.0+'], [4.5, '4.5+']], q.rating) +
        '<div class="small muted">排序</div>' + segBtns('sort', [['km', '離中心'], ['price', '價格'], ['rating', '評分'], ['walk', '離車站']], q.sort) +
        '<button class="btn block" id="h_go">' + (w.hres ? '🔄 用新的人數／類型重新找' : '🔍 找中心附近的住宿') + '</button>' +
        '<div class="small muted" style="margin-top:6px">' + (ci ? esc(ci) + ' 入住・' + esc(co) + ' 退房。' : '⚠️ 這趟還沒有日期，查不到價格。') + '勾選條件會馬上篩選、不用重查；人數和類型改了才要重查（每次用 1 次查價額度，同樣條件 6 小時內不重扣）。</div>' +
        '</div>' +
        '<div id="h_res"></div>' +
        '<div class="card"><div class="title">已經訂好或想住的地方</div>' +
        '<div class="muted small" id="h_basemsg">' + (w.base && w.base.lat ? '目前：' + esc(w.base.name) : '從上面的清單按「設為住宿」，或在這裡輸入。空白就用中心點當起點。') + '</div>' +
        '<label class="f" style="margin-top:8px"><span>飯店或區域名稱</span><input type="text" id="w_hotel" value="' + esc((w.base && w.base.name) || '') + '" placeholder="例如 札幌站、薄野、JR Tower Hotel"></label>' +
        '<button class="btn sec small" id="w_find">📍 找位置</button> <span class="small muted" id="w_msg"></span><div id="w_list"></div>' +
        '<details style="margin-top:10px"><summary class="small muted">自己到訂房網站找</summary><div class="qs">' + links.map((l) => '<a href="' + esc(l[1]) + '" target="_blank" rel="noopener">' + l[0] + '</a>').join('') + '</div></details></div>' +
        '<div class="wnav"><button class="btn sec" id="w_back">上一步</button><button class="btn" id="w_next">排出每天行程</button></div>';

      const readQ = () => {
        q.adults = Math.max(1, Number(TH.$('#h_ad', view).value) || 1); q.children = Math.max(0, Number(TH.$('#h_ch', view).value) || 0);
        q.pmin = TH.$('#h_pmin', view).value; q.pmax = TH.$('#h_pmax', view).value;
      };
      view.querySelectorAll('[data-seg]').forEach((sg) => sg.querySelectorAll('button').forEach((b) => (b.onclick = () => {
        sg.querySelectorAll('button').forEach((x) => x.classList.toggle('cur', x === b));
        const k = sg.dataset.seg, v = b.dataset.v;
        q[k] = k === 'rentals' ? v === 'true' : (k === 'sort' ? v : Number(v));
        if (k !== 'rentals') drawRes();
      })));
      view.querySelectorAll('[data-need]').forEach((cb) => (cb.onchange = () => { q.need[cb.dataset.need] = cb.checked; drawRes(); }));
      ['#h_pmin', '#h_pmax'].forEach((s) => (TH.$(s, view).oninput = () => { readQ(); drawRes(); }));

      const fetchH = async (more) => {
        readQ();
        const box = TH.$('#h_res', view);
        if (!more) box.innerHTML = '<div class="card muted">找中心附近的住宿…（約 5～15 秒）</div>';
        try {
          const r = await TH.api('hotels.search', { lat: c.lat, lng: c.lng, city, ci, co, adults: q.adults, children: q.children, rentals: q.rentals, page: more ? w.hres.next : '' });
          if (more) { r.hotels = w.hres.hotels.concat(r.hotels.filter((h) => !w.hres.hotels.some((o) => o.name === h.name))); }
          w.hres = r; w.hq.fetched = q.rentals + '|' + q.adults + '|' + q.children;
          TH.$('#h_label', view).textContent = r.label + ' 附近';
          drawRes();
        } catch (e) { box.innerHTML = '<div class="card">查詢失敗：' + esc(e.message) + '</div>'; }
      };
      TH.$('#h_go', view).onclick = () => fetchH(false);

      function drawRes() {
        const box = TH.$('#h_res', view), r = w.hres;
        if (!r) { box.innerHTML = ''; return; }
        const pax = q.adults + q.children;
        let list = r.hotels.filter((h) => h.lat != null);
        list = list.filter((h) => {
          const am = h.amen.join('|');
          if (q.walk && (!h.station || h.station.min > q.walk)) return false;
          if (q.pmin && h.price && h.price < Number(q.pmin)) return false;
          if (q.pmax && h.price && h.price > Number(q.pmax)) return false;
          if (q.rating && (h.rating || 0) < q.rating) return false;
          for (const k in q.need) if (q.need[k] && !AMEN[k].test(am)) return false;
          if (h.sleeps && h.sleeps < pax) return false;
          return true;
        });
        const S = { km: (a, b) => a.km - b.km, price: (a, b) => (a.price || 9e9) - (b.price || 9e9), rating: (a, b) => (b.rating || 0) - (a.rating || 0), walk: (a, b) => ((a.station || {}).min || 99) - ((b.station || {}).min || 99) };
        list.sort(S[q.sort] || S.km);
        const nights = ci && co ? Math.max(1, Math.round((new Date(co) - new Date(ci)) / 864e5)) : 1;
        const bk = (h) => {
          const n = encodeURIComponent(h.name);
          return [
            ['Google 比價', 'https://www.google.com/travel/search?hl=zh-TW&q=' + n + (ci ? '&checkin=' + ci + '&checkout=' + co : '') + '&adults=' + q.adults],
            ['Booking', 'https://www.booking.com/searchresults.zh-tw.html?ss=' + n + (ci ? '&checkin=' + ci + '&checkout=' + co : '') + '&group_adults=' + q.adults + '&group_children=' + q.children + '&no_rooms=1'],
            ['Agoda', 'https://www.agoda.com/zh-tw/search?textToSearch=' + n + (ci ? '&checkIn=' + ci + '&checkOut=' + co + '&los=' + nights : '') + '&adults=' + q.adults + '&children=' + q.children + '&rooms=1'],
            h.type === 'vacation rental' ? ['Airbnb', 'https://www.airbnb.com.tw/s/' + encodeURIComponent(city) + '/homes?query=' + n + (ci ? '&checkin=' + ci + '&checkout=' + co : '') + '&adults=' + q.adults] : null,
            h.link ? ['官網', h.link] : null,
            ['地圖', 'https://www.google.com/maps/search/?api=1&query=' + h.lat + ',' + h.lng],
          ].filter(Boolean);
        };
        const needOn = Object.keys(q.need).filter((k) => q.need[k]);
        const noPrice = r.hotels.length && !r.hotels.some((h) => h.price);
        box.innerHTML = '<h2>符合的住宿 ' + list.length + ' / ' + r.hotels.length + ' 家</h2>' +
          (noPrice ? '<div class="card small">💡 入住日期還太遠（大約一年內才開放），Google 飯店還沒有價格，價格條件先不會篩掉。可以先依位置、設施挑，按「Google 比價」或各訂房網看實際能不能訂。</div>' : '') +
          (!q.rentals && (q.need.washer || q.need.kitchen) ? '<div class="card small">💡 日本飯店的投幣洗衣機 Google 常沒列出，篩完很少的話，切到「民宿・公寓」或到 Booking 用「洗衣機」條件再確認。</div>' : '') +
          (r.hotels.length && !list.length ? '<div class="card muted">條件太嚴了，放寬「離車站」或價格試試。</div>' : '') +
          list.map((h, i) => {
            const amTags = h.amen.filter((a) => needOn.some((k) => AMEN[k].test(a)) || /kitchen|washer|laundry|breakfast|parking|onsen|bath|hot tub|spa|kid/i.test(a)).slice(0, 6);
            return '<div class="card hotel">' + (h.img ? '<img src="' + esc(h.img) + '" alt="" loading="lazy">' : '') +
              '<div class="title">' + esc(h.name) + '</div>' +
              '<div class="small muted">' + (h.type === 'vacation rental' ? '民宿・公寓' : (h.cls ? h.cls + ' 星飯店' : '飯店')) +
              (h.rating ? '・⭐ ' + h.rating + '（' + h.reviews + ' 則）' : '') + (h.sleeps ? '・可住 ' + h.sleeps + ' 人' : '') + '</div>' +
              '<div style="margin:4px 0">' + (h.price ? '<b>NT$ ' + Math.round(h.price).toLocaleString() + '</b> / 晚' + (h.total ? '　共 NT$ ' + Math.round(h.total).toLocaleString() : '') : '<span class="muted small">沒有價格（可能已訂滿）</span>') + '</div>' +
              '<div class="small">📍 離中心 ' + h.km.toFixed(1) + ' km' + (h.station ? '　🚉 ' + esc(h.station.name) + ' 走路 ' + (h.station.src === 'est' ? '約 ' : '') + h.station.min + ' 分' : '') + '</div>' +
              (amTags.length ? '<div>' + amTags.map((a) => '<span class="tag' + (needOn.some((k) => AMEN[k].test(a)) ? ' ok' : '') + '">' + esc(zhAmen(a)) + '</span>').join('') + '</div>' : '') +
              (h.ess.length ? '<div class="small muted">' + esc(h.ess.map(zhAmen).join('・')) + '</div>' : '') +
              '<div class="qs">' + bk(h).map((l) => '<a href="' + esc(l[1]) + '" target="_blank" rel="noopener">' + l[0] + '</a>').join('') + '</div>' +
              '<div class="row" style="margin-top:8px;gap:8px"><button class="btn small" data-base="' + i + '">設為住宿</button>' + '</div>' +
              '</div>';
          }).join('') +
          (r.next ? '<button class="btn sec block" id="h_more">載入更多</button>' : '') +
          '<div class="small muted" style="margin:6px 2px 14px">價格來自 Google 飯店，可能未含稅；走路分鐘標「約」的是用直線距離估的。查價額度今天剩 ' + (r.usage ? r.usage.max - r.usage.used : '?') + ' 次' + (r.cached ? '（這次用快取，沒扣）' : '') + '。</div>';
        box.querySelectorAll('[data-base]').forEach((b) => (b.onclick = () => {
          const h = list[+b.dataset.base];
          w.base = { name: h.name, lat: h.lat, lng: h.lng, hotel: true };
          TH.$('#w_hotel', view).value = h.name; TH.$('#h_basemsg', view).textContent = '目前：' + h.name;
          TH.toast('已設為住宿：' + h.name);
        }));
        const mb = TH.$('#h_more', box);
        if (mb) mb.onclick = () => { mb.disabled = true; mb.textContent = '載入中…'; fetchH(true); };
      }
      drawRes();

      TH.$('#w_find', view).onclick = async () => {
        const qq = TH.$('#w_hotel', view).value.trim(); if (!qq) return;
        const msg = TH.$('#w_msg', view), box = TH.$('#w_list', view); msg.textContent = '查詢中…';
        try {
          const rs = await TH.geoSearch(qq + ' ' + city);
          if (!rs.length) { msg.textContent = '找不到，換個寫法（例如加上「駅」或區名）'; return; }
          msg.textContent = '選一個';
          box.innerHTML = rs.map((r, i) => '<button type="button" class="opt btnlike" data-g="' + i + '">' + esc(r.label) + '</button>').join('');
          box.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => { const r = rs[+b.dataset.g]; w.base = { name: qq, lat: r.lat, lng: r.lng }; box.innerHTML = ''; msg.textContent = ''; TH.$('#h_basemsg', view).textContent = '目前：' + qq; }));
        } catch (e) { msg.textContent = '查詢失敗：' + e.message; }
      };
      TH.$('#w_back', view).onclick = () => { w.step = 2; wizard(view, tripId); };
      if (fromStops) TH.$('#w_next', view).textContent = '儲存住宿，回到行程';
      TH.$('#w_next', view).onclick = async () => {
        const name = TH.$('#w_hotel', view).value.trim();
        if (!w.base || !w.base.lat) w.base = { name: name || ((w.hres ? w.hres.label + ' 附近' : '景點中心') + '（暫定住宿）'), lat: c.lat, lng: c.lng, guess: true };
        else if (name && !w.base.hotel) w.base.name = name;
        if (fromStops) {
          /* 只換住宿：行程不重排，每天的交通從新住宿重新算 */
          const t2 = await TH.docs.get(tripId);
          if (ST) { const p2 = JSON.parse(JSON.stringify(t2.data.plan || {})), was = JSON.parse(JSON.stringify(p2.bases)); p2.bases[w.stay] = Object.assign({}, p2.bases[w.stay], w.base, { guess: !!w.base.guess }); TH.stays.write(p2, p2.bases); await TH.docs.patch(tripId, { plan: p2 }); await TH.stays.bags(tripId, was, p2.bases); TH.toast('已改住宿：' + w.base.name); delete W[tripId]; TH.go('#/plan/' + tripId + '/stays'); return; }
          await TH.docs.patch(tripId, { plan: Object.assign({}, t2.data.plan || {}, { base: w.base, areas: w.areas }) });
          TH.toast('已改住宿：' + w.base.name);
          delete W[tripId]; TH.go('#/plan/' + tripId); return;
        }
        const redo = stopsNow.length, btn = TH.$('#w_next', view);
        if (redo && !confirm('這趟已經排了 ' + redo + ' 個地方，要整趟重排嗎？\n你設成必去、約好時間、有票券的會留著，其他會換掉。\n排完可以按「回到重排之前」。')) return;
        btn.disabled = true; btn.textContent = '正在排，約 10 秒…';
        const f1 = TH.$('#fl_in', view), f2 = TH.$('#fl_out', view); if (f1 && (f1.value || f2.value || d.flight)) await TH.flight.save(tripId, Object.assign({}, d.flight, { in: f1.value, out: f2.value }));
        try { await generate(await TH.docs.get(tripId), w, sel); } catch (e) { btn.disabled = false; btn.textContent = '再試一次'; return TH.toast('排到一半出錯：' + e.message, 5000); }
        delete W[tripId]; keepW(tripId, null);
        TH.go('#/plan/' + tripId);
      };
    }
  }

  /* 住宿條件比對（Google 飯店的設施是英文） */
  const AMEN = {
    washer: /washer|washing|coin laundry|self.?(service )?laundry|laundromat/i, kitchen: /kitchen/i, breakfast: /breakfast/i,
    parking: /parking/i, bath: /onsen|hot spring|hot tub|spa|public bath|open.?air bath/i, wifi: /wi-?fi/i,
  };
  const ZH = [[/free wi-?fi/i, '免費 Wi-Fi'], [/wi-?fi/i, 'Wi-Fi'], [/kitchenette/i, '小廚房'], [/kitchen/i, '廚房'], [/washer|washing machine/i, '洗衣機'], [/dryer/i, '烘衣機'],
    [/coin laundry|laundromat|self.?(service )?laundry/i, '投幣洗衣機'], [/laundry service/i, '洗衣服務'], [/laundry/i, '洗衣'], [/free breakfast/i, '免費早餐'], [/breakfast/i, '早餐'], [/free parking/i, '免費停車'], [/parking/i, '停車場'],
    [/open.?air bath/i, '露天浴池'], [/public bath/i, '大浴場'], [/kid-friendly/i, '適合親子'], [/^transfer$/i, '接送服務'], [/hot tub/i, '按摩浴缸'], [/spa/i, 'SPA'], [/onsen|hot spring/i, '溫泉'], [/air conditioning/i, '冷氣'], [/airport shuttle/i, '機場接駁'], [/accessible/i, '無障礙'],
    [/pet/i, '可帶寵物'], [/restaurant/i, '餐廳'], [/^bar$/i, '酒吧'], [/fitness/i, '健身房'], [/pool/i, '泳池'], [/smoke-free/i, '禁菸'], [/crib/i, '嬰兒床'],
    [/entire (apartment|condo|home|house)/i, '整套公寓'], [/sleeps (\d+)/i, '可住 $1 人'], [/(\d+) bedrooms?/i, '$1 間臥室'], [/(\d+) bathrooms?/i, '$1 間浴室'], [/(\d+) beds?/i, '$1 張床']];
  function zhAmen(a) { for (const [re, z] of ZH) if (re.test(a)) return a.replace(new RegExp('^.*?' + re.source + '.*$', 'i'), z); return a; }

  /** 移動最少的中心：先排除最遠的 20%（長途移動的那幾天），再用剩下的點算幾何中位數（到每個點距離加總最小） */
  function centerOf(sel) {
    const pts = sel.filter((x) => x.lat != null && isFinite(x.lat));
    if (!pts.length) return { c: { lat: 0, lng: 0 }, used: [], far: [], avg: 0 };
    const med = (ps) => {
      let c = ps.reduce((o, x) => ({ lat: o.lat + x.lat / ps.length, lng: o.lng + x.lng / ps.length }), { lat: 0, lng: 0 });
      for (let it = 0; it < 100; it++) {
        let wl = 0, wa = 0, wsum = 0;
        ps.forEach((p) => { const dd = Math.max(km(c, p), 0.05); wl += p.lat / dd; wa += p.lng / dd; wsum += 1 / dd; });
        const n2 = { lat: wl / wsum, lng: wa / wsum };
        const done = km(c, n2) < 0.001; c = n2; if (done) break;
      }
      return c;
    };
    let c = med(pts), used = pts, far = [];
    if (pts.length >= 5) {
      /* 排兩輪：最遠的 20% 不算進中心，算完新中心再重排一次（避免一開始就被遠的點拉偏） */
      const cut = Math.max(1, Math.round(pts.length * 0.2));
      for (let r = 0; r < 2; r++) {
        const byD = pts.slice().sort((x, y) => km(c, x) - km(c, y));
        used = byD.slice(0, pts.length - cut); far = byD.slice(pts.length - cut);
        c = med(used);
      }
    }
    const ds = used.map((p) => km(c, p)).sort((x, y) => x - y);
    const typ = ds[Math.floor(ds.length / 2)] || 1;
    /* 畫面上只把真的很遠的列為「長程」（排除掉但其實很近的不提） */
    const longTrip = far.filter((p) => km(c, p) > Math.max(10, 3 * typ)).sort((x, y) => km(c, y) - km(c, x));
    return { c, used, far: longTrip, cut: far.length, avg: ds.reduce((x, y) => x + y, 0) / ds.length };
  }


  /** Google「大家通常停留」換成排行程用的分鐘數：取區間中間、以 15 分為單位、20～240 分 */
  function dwellStay(dw) {
    if (!dw || dw.max == null) return 0;
    const mid = ((dw.min || 0) + dw.max) / 2 || dw.max;
    return Math.min(240, Math.max(20, Math.round(mid / 15) * 15));
  }
  TH.dwellStay = dwellStay;

  /** 人潮：用 Google 每小時人潮（0～100）看抵達到離開這段時間擠不擠，擠的話建議同一天比較空的時段 */
  function crowdHTML(dw, trip, day, arrive, leave) {
    const busy = dw && dw.busy;
    if (!busy || !trip.start || !day) return '';
    const dt = new Date(trip.start + 'T00:00:00'); dt.setDate(dt.getDate() + day - 1);
    const row = busy[dt.getDay()] || [];
    if (!row.some((v) => v > 0)) return '<div class="small muted" style="margin-top:4px">👥 Google 顯示' + '日一二三四五六'[dt.getDay()] + '這天通常沒開或沒資料</div>';
    const h0 = Math.floor(arrive / 60), h1 = Math.max(h0, Math.floor((leave - 1) / 60));
    let peak = 0; for (let h = h0; h <= h1; h++) peak = Math.max(peak, row[h] || 0);
    if (peak < 60) return peak ? '<div class="small" style="margin-top:4px;color:var(--ok)">👥 這時段通常人不多</div>' : '';
    /* 找同一天有開（>0）、最空的整點，至少跟目前差 2 小時才建議 */
    let best = -1;
    row.forEach((v, h) => { if (v > 0 && h >= 8 && h <= 19 && (best < 0 || v < row[best])) best = h; });
    const tip = best >= 0 && row[best] < peak - 20 && Math.abs(best - h0) >= 2 ? '，' + best + ' 點左右比較空（' + row[best] + '%）' : '';
    return '<div class="small" style="margin-top:4px;color:' + (peak >= 80 ? 'var(--bad)' : 'var(--warn)') + '">👥 這時段通常' + (peak >= 80 ? '很擠' : '人多') + '（尖峰 ' + peak + '%）' + tip + '</div>';
  }

  async function generate(t, w, sel) {
    const d = t.data, n = dayCount(d), limit = await stepLimitOf(t.id);
    const old = await TH.docs.list('stop', { trip: t.id });
    /* 自己設定過的（必去、約好時間、分開走、鎖定、綁了票券）留著，不重排 */
    const bk = (await TH.docs.list('booking', { trip: t.id })).map((x) => x.data.ref);
    const kept = old.filter((s) => s.data.locked || s.data.must || s.data.arrive || s.data.track || bk.includes(s.id));
    const same = (a, b) => (a.wd && a.wd === b.wd) || (a.gid && a.gid === b.gid) || (a.pid && a.pid === b.pid) || a.name === b.name;
    const spots = sel.filter((x) => !kept.some((k) => same(k.data, x))).map((x) => ({ name: x.name, ja: x.ja || '', cat: x.cat, lat: x.lat, lng: x.lng, stay: dwellStay(x.dwell) || stayOf(x), wd: x.wd || null, area: x.area, desc: x.desc || '', gid: x.gid || '', pid: x.pid || '', dwell: x.dwell || null, geoLevel: x.geoLevel || '' }));
    const F = window.TH_FLIGHT, e = F.edges(d), caps = {}, tm = {}; if (n > 1) { if (e.start != null) { caps[1] = Math.max(0, 1230 - e.start); tm[1] = { start: F.T(Math.ceil(e.start / 5) * 5) }; } if (e.end != null) { caps[n] = Math.max(0, e.end - 540); tm[n] = { start: '09:00', end: F.T(e.end) }; } }
    const r = draft(spots, w.base, n, limit, caps);
    if (old.length) await TH.auto.mark(t.id, d.plan || null, old);   // 重排前先存一份，可以回來
    // 清掉舊的草稿站點（自己鎖定的保留）
    for (const s of old) if (!kept.includes(s)) await TH.docs.remove(s.id);
    for (let i = 0; i < r.days.length; i++) {
      for (let j = 0; j < r.days[i].length; j++) await TH.docs.save('stop', Object.assign({}, r.days[i][j], { day: i + 1, order: j + 1 + kept.filter((k) => k.data.day === i + 1).length }), { trip: t.id });
    }
    for (let j = 0; j < r.rest.length; j++) await TH.docs.save('stop', Object.assign({}, r.rest[j], { day: 0, order: j + 1 }), { trip: t.id });
    /* 重排時留著：分段住宿、自訂的出門和回來時間、不要的餐（使用者 2026-12-28） */
    const keep = window.TH_BASES.carry(d.plan, w.base, n, tm);
    await TH.docs.patch(t.id, { stage: d.stage === 'idea' ? 'plan' : d.stage, plan: Object.assign({ areas: w.areas, base: w.base, generated: TH.now(), limit, picked: Object.keys(w.picked).filter((k) => w.picked[k]) }, keep) });
    TH.toast('正在景點附近找休息站和當地的店…', 8000);
    if (TH.fill) await TH.fill.auto(t.id);
    if (old.length) await TH.auto.made(t.id, old);
    const now = await TH.docs.list('stop', { trip: t.id }), wait = now.filter((s) => !s.data.day).length;
    TH.toast('排好了，共 ' + (now.length - wait) + ' 個地方' + (wait ? '。' + wait + ' 個排不下，放在最前面的「待排」' : ''), 5000);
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

  /* ---------- 這附近的餐廳、咖啡、超市、超商（opt.list 有給才可以插進那天；今天頁只看和導航） ---------- */
  const NEAR = [['restaurant', '餐廳'], ['convenience_store', '超商', '超市・超商', 10, 800], ['supermarket,grocery_store', '超市', '超市・超商', 30, 1500], ['cafe', '咖啡', '咖啡甜點', 45],
    ['ramen_restaurant', '拉麵'], ['sushi_restaurant', '壽司'], ['bakery', '麵包甜點', '咖啡甜點', 30], ['drugstore', '藥妝', '藥妝', 30, 1500]];
  async function findFood(tripId, day, anchor, list, after, track) {
    const card = TH.sheet.open('<h3>' + esc(anchor.name) + ' 附近</h3><div class="chips" id="ff_t">' + NEAR.map((t, i) => '<button data-t="' + i + '" class="' + (i ? '' : 'cur') + '">' + t[1] + '</button>').join('') + '</div><div id="ff" class="muted">查詢中…</div>');
    let turn = 0;
    const run = async (k) => {
      const [types, label, cat, stay, far] = NEAR[k], shop = /超|藥妝/.test(label), me = ++turn, R = far || 800, box = TH.$('#ff', card); box.className = 'muted'; box.textContent = '查詢中…';
      try {
        const r = await TH.api('places.nearby', { lat: anchor.lat, lng: anchor.lng, radius: R, types: types.split(','), max: 15, near: shop }); if (me !== turn) return;   // 已經改看別類
        const m = (p) => (p.lat != null ? Math.round(km(anchor, p) * 1000) : 9e9), L = shop ? r.places.sort((a, b) => m(a) - m(b)).slice(0, 8) : r.places;
        box.className = '';
        box.innerHTML = (L.length ? L.map((p, i) => '<div class="card" style="padding:10px 12px"><div class="row"><div class="grow"><b>' + esc(p.name) + '</b><br><span class="small muted">' +
          [shop && p.openNow != null ? (p.openNow ? '現在有開' : '現在沒開') : '', shop ? '' : p.rating ? '★ ' + p.rating + '（' + Number(p.count).toLocaleString() + '）' : '沒有評分', shop ? '' : p.type && esc(p.type), p.lat != null ? '直線 ' + m(p) + ' 公尺' : ''].filter(Boolean).join('・') + '</span></div>' +
          '<div style="display:flex;gap:8px;flex:none">' + (shop || !list ? '<a class="btn small" target="_blank" rel="noopener" href="' + esc(TH.dd.nav(p, null, m(p) < 1200)) + '">導航</a>' : '') + (list ? '<button class="btn small' + (shop ? ' sec' : '') + '" data-add="' + i + '">加入</button>' : '') + (shop ? '' : '<button class="btn sec small" data-info="' + i + '">評論</button>') + '</div></div></div>').join('')
          : '<p>' + (R >= 1000 ? R / 1000 + ' 公里' : R + ' 公尺') + '內沒有找到' + label + '。</p>') + '<p class="small muted">資料來源：Google 地圖，' + (shop ? '近的排前面。' : '依評分和評論數排序。') + '</p>';
        box.querySelectorAll('[data-add]').forEach((b) => (b.onclick = async () => {
          b.disabled = true; const p = L[+b.dataset.add], arr = list.slice();
          const doc = await TH.docs.save('stop', { name: p.name, cat: cat || '餐廳', lat: p.lat, lng: p.lng, stay: stay || 60, gid: p.gid, geoLevel: '精準', track: track || '', day, order: 0, source: 'google' }, { trip: tripId });
          arr.splice(arr.findIndex((s) => s.id === after) + 1, 0, doc);
          for (let i = 0; i < arr.length; i++) await TH.docs.patch(arr[i].id, { order: i + 1 });
          TH.sheet.close(); TH.toast('已加入'); TH.render();
        }));
        box.querySelectorAll('[data-info]').forEach((b) => (b.onclick = () => TH.gplace(Object.assign({}, L[+b.dataset.info]))));
      } catch (e) { if (me === turn) box.textContent = navigator.onLine ? '查詢失敗：' + e.message : '現在沒有網路，連上再查'; }
    };
    card.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { card.querySelectorAll('[data-t]').forEach((x) => x.classList.toggle('cur', x === b)); run(+b.dataset.t); }));
    run(0);
  }

  TH.register({
    id: 'plan', title: '行程規劃', tab: null, parent: 'trips',
    render: (view, args) => (args[1] === 'wizard' ? wizard(view, args[0], args[2]) : args[1] === 'fit' ? TH.fit.page(view, args[0], args[2]) : args[1] === 'stays' ? TH.stays.page(view, args[0]) : TH.board(view, args[0], args[1])),
  });
  /** 幫第 i 處住宿找飯店 */
  const hotelFor = async (tripId, i) => { const t = await TH.docs.get(tripId), b = ((t.data.plan || {}).bases || [])[i]; W[tripId] = { step: 3, areas: (t.data.plan && t.data.plan.areas) || [], picked: {}, base: b && !b.guess ? { name: b.name, lat: b.lat, lng: b.lng, hotel: true } : null, lib: {}, stay: b ? i : null }; TH.go('#/plan/' + tripId + '/wizard/3'); };
  TH.plan = { realLeg, hotelFor, centerOf, draft, leg, km, legOf, legKey, insideOf, stayOf, hhmm, dayCount, dateOf, crowdHTML, findFood, stepLimitOf };
})();
