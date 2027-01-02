/* 模組：相簿（旅行回顧）。
 * 照片來源：NAS 每天整理、修圖、做展示版（長邊 2560）＋清單檔。清單檔經 Drive 給後端 album.*；照片從家裡 NAS（簽章網址）或 Drive 直接載入，由後端決定。
 * #/album                 所有旅程的相簿
 * #/album/<資料夾>/<天>    一趟旅程的回顧（天＝all 或 2026-12-06）
 * #/s/<分享編號>            分享網址：只能看、不能下載、沒有位置（沒加入的親友、長輩用）
 */
(function () {
  'use strict';
  const esc = (s) => TH.esc(s);
  const WD = ['日', '一', '二', '三', '四', '五', '六'];
  const GAP_MIN = 45; // 拍攝間隔超過 45 分鐘就分一段
  let cache = {}; // 資料夾 → 清單（同一次開 App 內重複用）

  function hhmm(t) { return t ? t.slice(11, 16) : ''; }
  function dayLabel(d, i) {
    if (!d) return '未知日期';
    const dt = new Date(d + 'T12:00:00');
    return 'Day' + (i + 1) + '・' + (dt.getMonth() + 1) + '/' + dt.getDate() + '（' + WD[dt.getDay()] + '）';
  }
  function km(a, b) {
    const R = 6371, r = Math.PI / 180;
    const x = (b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r), y = (b[0] - a[0]) * r;
    return Math.sqrt(x * x + y * y) * R;
  }

  /* 行程的景點（有座標的）：用來幫每一段照片取名字。對不到就只寫時間。 */
  async function stopsFor(album) {
    try {
      const trips = await TH.docs.list('trip');
      const t = trips.find((x) => x.id === album.hubTrip) || trips.find((x) => x.data.name === album.trip.name) || trips.find((x) => album.trip.start && x.data.start === album.trip.start);
      if (!t) return [];
      return (await TH.docs.list('stop', { trip: t.id })).filter((s) => s.data.lat != null && s.data.day > 0).map((s) => ({
        name: s.data.name, ll: [s.data.lat, s.data.lng], date: tripDate(t.data.start, s.data.day),
      }));
    } catch (e) { return []; }
  }
  function tripDate(start, day) {
    if (!start) return '';
    const d = new Date(start + 'T12:00:00'); d.setDate(d.getDate() + day - 1);
    return d.toISOString().slice(0, 10);
  }

  /* 每張照片在哪裡：自己有位置就用自己的；相機拍的沒有位置，借時間最近（30 分鐘內）那張手機照片的 */
  function locate(items) {
    const own = items.filter((x) => x.gps && x.t).map((x) => [Date.parse(x.t), x.gps]);
    let k = 0;
    return items.map((x) => {
      x._loc = x.gps ? 'own' : ''; if (x.gps) return x.gps;
      if (!x.t || !own.length) return null;
      const t = Date.parse(x.t);
      while (k + 1 < own.length && Math.abs(own[k + 1][0] - t) <= Math.abs(own[k][0] - t)) k++;
      if (Math.abs(own[k][0] - t) <= 1800000) { x._loc = 'near'; return own[k][1]; }
      /* 隔比較久，但前後的手機照片都在同一個地方（500 公尺內、3 小時內）→ 中間沒有離開，也算那裡 */
      const p = own[k][0] <= t ? k : k - 1, a = own[p], b = own[p + 1]; if (a && b && b[0] - a[0] <= 108e5 && km(a[1], b[1]) < 0.5) { x._loc = 'near'; return a[1]; }
      return null;
    });
  }
  /* 一天的照片切成段：隔超過 45 分鐘、走到另一個行程景點（400 公尺內最近的），或離開超過 600 公尺，就另一段。
   * 連續 3 張以上才算真的換地方（邊走邊拍、位置飄掉不算） */
  function segments(items, stops) {
    if (!items.length) return [];
    const day = items[0].day, own = stops.filter((st) => st.date === day), near = own.concat(stops.filter((st) => !st.date));
    const lls = locate(items), at = lls.map((ll) => {
      if (!ll) return '';
      let best = null; near.forEach((st) => { const d = km(ll, st.ll); if (d < 0.4 && (!best || d < best.d)) best = { d, name: st.name }; });
      return best ? best.name : '';
    });
    const segs = []; let cur = null, last = null;
    const same = (i) => !lls[i] || !cur.at || (at[i] ? at[i] === cur.place : !cur.place && km(lls[i], cur.at) < 0.6);
    const settle = (i) => { let n = 0; for (let k = i; k < items.length && n < 3; k++) { if (!lls[k]) continue; if (at[k] !== at[i] || km(lls[k], lls[i]) > 0.6) return false; n++; } return true; };
    items.forEach((x, i) => {
      const t = x.t ? Date.parse(x.t) : 0, gap = t && last && t - last > GAP_MIN * 60000;
      if (!cur || gap || (!same(i) && settle(i))) { cur = { items: [], place: '', at: null, pts: [], time: hhmm(x.t) }; segs.push(cur); }
      if (lls[i] && !cur.at) { cur.at = lls[i]; cur.place = at[i]; }
      if (lls[i]) cur.pts.push(lls[i]);
      cur.items.push(x); if (t) last = t;
    });
    segs.forEach((s) => {
      if (s.pts.length) { const mid = (k) => s.pts.map((p) => p[k]).sort((a, b) => a - b)[s.pts.length >> 1]; s.ll = [mid(0), mid(1)]; s.key = s.ll[0].toFixed(3) + ',' + s.ll[1].toFixed(3); }   // 用中位數：一兩張位置飄掉不影響
    });
    return segs;
  }

  /* 對不到行程的段：用照片位置問後端附近景點名稱（每趟一次，存在這次開 App 的記憶體） */
  const placeCache = {};
  async function fillPlaces(segs, canAsk) {
    if (!canAsk) return;
    const need = segs.filter((s) => !s.place && s.ll && !(s.key in placeCache));
    for (let i = 0; i < need.length; i += 20) {
      const part = need.slice(i, i + 20);
      try {
        const r = await TH.api('album.placeNames', { pts: part.map((s) => s.ll) });
        part.forEach((s, j) => (placeCache[s.key] = r.names[j] || ''));
      } catch (e) { part.forEach((s) => (placeCache[s.key] = '')); }
    }
    segs.forEach((s) => { if (!s.place && placeCache[s.key]) s.place = placeCache[s.key] + '附近'; });
  }

  /* 照片很多時後端分幾次數（每次約 15 秒），more＝還沒數完就再要一次；數過的會記住，下次就快了 */
  async function loadAll(ask, view) {
    let d = await ask(), fail = 0;
    for (let i = 0; d.more && i < 20; i++) {
      const el = view && view.querySelector('.empty'), all = d.items.length + (d.pending || 0);
      if (view && !el) break;   // 已經離開這一頁
      if (el) el.textContent = '第一次打開比較久，正在整理照片 ' + d.items.length + '／' + all;
      try { d = await ask(); fail = 0; } catch (e) { if (++fail > 1) throw e; }
    }
    return d;
  }
  /* 上次看過的清單存在手機：打開先顯示，再到背景跟後端對一次。換了權杖就不用舊的；後端說沒有權限就刪掉 */
  const KEEP = 600000;   // 這次開 App 內，10 分鐘內看過的不再問
  async function owner() { const x = await TH.settings.all(), t = x.backendUrl + '|' + x.token; let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h; }
  /* 照片在 NAS 時網址會過期（7～14 天）：太舊的清單不用，重新跟後端要 */
  function usable(d) { const f = d.trips ? (d.trips.find((t) => (t.covers || []).length) || { covers: [] }).covers[0] : (d.items[0] || (d.videos || [])[0] || {}).fid; if (TH.photoStale(f)) return null; TH.setNas(d.nas); return d; }
  const saved = {
    async raw(k) { try { const v = await TH.meta.get('album:' + k); return v && v.who === await owner() ? JSON.parse(v.d) : null; } catch (e) { return null; } },
    async get(k) { try { const v = await TH.meta.get('album:' + k); return v && v.who === await owner() ? usable(JSON.parse(v.d)) : null; } catch (e) { return null; } },
    async set(k, d) { try { const t = JSON.stringify(d); await TH.meta.set('album:' + k, { who: await owner(), d: t }); } catch (e) { /* 手機空間不夠：不存也能用 */ } },
    async del(k) { try { await TH.meta.set('album:' + k, null); } catch (e) { /* 沒存過 */ } },
  };
  const sig = (d) => JSON.stringify(d.trips ? [d.trips, d.canShare] : [d.trip, d.days, d.items, d.videos, d.pending, d.pendingVideos, d.canDownload, d.canShare]);
  const isNet = (e) => e instanceof TypeError || /Load failed|Failed to fetch|NetworkError/i.test(e.message);
  let turn = 0;   // 每次畫相簿加 1：背景回來時已經換頁就不要動畫面
  const got = (d) => { TH.setNas(d.nas); return d; };
  async function fetchTrip(folder, view) {
    const d = await loadAll(() => TH.api('album.manifest', { folder, nas: 1 }).then(got), view);
    if (!d.more) { await saved.set(folder, d); cache[folder] = { d, at: Date.now(), sig: sig(d) }; }
    return d;
  }
  /* 連不上時 iPhone 只會說「Load failed」，換成看得懂的話，並給重試鈕 */
  function failed(view, e, icon) {
    const net = isNet(e);
    view.innerHTML = '<div class="empty"><div class="big">' + (icon || '🖼️') + '</div>' + esc(net ? '等太久或網路不穩，這次沒有讀到。' : e.message) + (net ? '<div style="margin-top:16px"><button class="btn sec" id="al_re">再試一次</button></div>' : '') + '</div>';
    const b = view.querySelector('#al_re'); if (b) b.onclick = () => TH.render();
  }

  /* ---------- 一趟旅程的回顧（成員或分享網址共用）：照片牆和看大圖在 photos.js ---------- */
  let wall = null, view0 = null;   // view0：現在的篩選狀態，背景更新重畫時沿用
  function renderTrip(view, data, opt) {
    if (data.videos && data.videos.length) { data.items = data.items.concat(data.videos).sort((a, b) => ((a.t || '') < (b.t || '') ? -1 : (a.t || '') > (b.t || '') ? 1 : 0)); data.videos = null; }   // 影片照時間排進照片裡
    /* 日期照先後排：清單檔是照資料夾名字排的，10 天以上會變成 Day1、Day10、Day2… */
    const T = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    data.days = data.days.slice().sort((a, b) => T(a.date || '9', b.date || '9'));
    const st = view0 = opt.st || { hid: false, who: '', face: { names: [], all: false } }, srcs = [...new Set(data.items.map((x) => x.src))];
    const names = {}; data.days.forEach((d, i) => { const n = /^Day(\d+)/.exec(d.folder || ''); names[d.date] = (n ? dayLabel(d.date, n[1] - 1) : dayLabel(d.date, i).split('・')[1] || dayLabel(d.date, i)) + (d.place ? '　' + d.place : ''); });
    const first = data.items.length ? data.items[0].day : '', segs = {};
    data.days.forEach((d) => { const l = data.items.filter((x) => x.day === d.date); if (l.length) segs[d.date] = segments(l, opt.stops || []); });
    const mark = () => Object.values(segs).forEach((a) => a.forEach((s) => s.items.forEach((x) => { x._place = s.place || ''; })));
    mark();
    const shown = (x) => !!x.hide === st.hid && (!st.who || x.src === st.who) && TH.faces.match(st.face, x), faces = opt.folder && TH.faces.has(data.items);
    const drawer = () => data.items.filter((x) => x.hide);
    const draw = (keep) => {
      const items = data.items.filter(shown), y = scrollY; let prev = '';
      items.forEach((x) => { const s = (segs[x.day] || []).find((q) => q.items.includes(x)), k = s ? x.day + s.time : ''; x._seg = s && k !== prev ? (x.t || '').slice(11, 16) + (s.place ? ' ' + s.place : '') : ''; prev = k; });
      const has = new Set(items.map((x) => x.day)), days = data.days.filter((d) => has.has(d.date));
      if (wall) wall.stop();
      view.innerHTML = '<div class="ph-h"><div>' + (TH.photos.count(items) + (opt.head || '') + (st.who ? '・' + esc(st.who) + ' 拍的' : '')) + '</div>' + (st.hid ? '<button class="ph-f" id="ph_back">' + TH.icon('x', 16) + '移除的照片，回到相簿</button><div class="muted small" style="margin-top:8px">只有可以編輯的人看得到這裡。檔案都還在，打開後可以放回相簿。</div>' : TH.faces.on(st.face) ? '<button class="ph-f" id="ph_clr" aria-label="取消篩選">' + TH.icon('user', 16) + esc(TH.faces.label(st.face)) + TH.icon('x', 16) + '</button>' + (opt.canDownload && items.some((x) => x.kind !== 'video') ? '<button class="ph-f dl" id="ph_dl">' + TH.icon('download', 16) + '下載這 ' + items.filter((x) => x.kind !== 'video').length + ' 張</button>' : '') : '') + '</div>' +
        (items.length || TH.faces.on(st.face) || st.who || st.hid ? '<div class="ph-days"><div class="ph-ds">' + days.map((d) => '<button data-day="' + esc(d.date) + '">' + esc((/^Day/.test(names[d.date]) ? names[d.date].split('・')[0] + ' ' : '') + (d.date || '').slice(5).replace('-', '/')) + '</button>').join('') + '</div>' + (faces && !st.hid ? '<button id="ph_who" class="ph-b" aria-pressed="' + TH.faces.on(st.face) + '">篩選</button>' : '') + (opt.canDownload ? '<button id="ph_sel" class="ph-b">選取</button>' : '') + (opt.canDownload || srcs.length > 1 ? '<button class="ph-b ph-m" id="ph_more" aria-label="更多">' + TH.icon('ellipsis', 20) + '</button>' : '') + '</div><div class="pw">' + (items.length ? '' : '<div class="empty">沒有符合的照片</div>') + '</div>' : '<div class="empty">這趟還沒有照片</div>') +
        (data.pending || data.pendingVideos ? '<div class="muted small" style="margin:12px 16px">還有 ' + [data.pending ? data.pending + ' 張照片' : '', data.pendingVideos ? data.pendingVideos + ' 部影片' : ''].filter(Boolean).join('、') + '正在準備，晚一點再來看。</div>' : '');
      /* 重新拿每張照片有誰（用現在的叫法）；手機存的舊清單一起丟掉，下次打開才不會又跑出舊名字 */
      const reWho = async (loud) => { try { const d = await TH.api('album.manifest', { folder: opt.folder, nas: 1 }).then(got), by = {}; d.items.forEach((q) => (by[q.id] = q)); data.items.forEach((q) => { const n = by[q.id]; if (n && q.kind !== 'video') { q.who = n.who; q.ask = n.ask; } }); await saved.del(opt.folder); } catch (e) { if (loud) throw e; TH.toast('名字還沒更新完，等一下再打開看看'); } };
      const fw = view.querySelector('#ph_who'), fx = view.querySelector('#ph_clr'), setF = (f) => { st.face = f; draw(); scrollTo(0, 0); };
      if (fw) fw.onclick = () => TH.faces.pick({ folder: opt.folder, items: data.items, st: st.face, onApply: setF, refresh: reWho, people: { get: () => saved.raw('people:' + opt.folder), set: (r) => saved.set('people:' + opt.folder, r) }, async onChanged() { try { await reWho(true); const all = new Set(data.items.flatMap((q) => q.who || [])); st.face.names = st.face.names.filter((n) => all.has(n)); draw(true); } catch (e) { TH.toast('名字存好了，重新整理照片就會更新'); } } });
      const bk = view.querySelector('#ph_back'); if (bk) bk.onclick = () => { st.hid = false; draw(); scrollTo(0, 0); };
      if (fx) fx.onclick = () => setF({ names: [], all: false, kind: '', place: '', day: '', src: '' });
      document.documentElement.style.setProperty('--top', document.getElementById('top').offsetHeight + 'px');
      const dl = view.querySelector('#ph_dl'); if (dl) dl.onclick = () => TH.photos.download(items);
      const more = view.querySelector('#ph_more'); if (more) more.onclick = () => {
        TH.sheet.open('<div class="title">相簿</div>' + (srcs.length > 1 ? '<div class="muted small" style="margin:12px 0 6px">誰拍的</div><div class="vchips">' + ['', ...srcs].map((s) => '<button data-who="' + esc(s) + '" aria-pressed="' + (st.who === s) + '">' + esc(s || '所有人') + '</button>').join('') + '</div>' : '') +
          (opt.menu ? '<div style="margin-top:18px;display:grid;gap:10px">' + (data.canShare && !st.hid ? '<button class="btn sec block" id="ph_hid">移除的照片（' + drawer().length + '）</button>' : '') + opt.menu.map((m, i) => '<button class="btn sec block" data-m="' + i + '">' + esc(m[0]) + '</button>').join('') + '</div>' : ''), (card) => {
          card.querySelectorAll('[data-who]').forEach((b) => (b.onclick = () => { st.who = b.dataset.who; TH.sheet.close(); draw(); scrollTo(0, 0); }));
          const hb = card.querySelector('#ph_hid'); if (hb) hb.onclick = () => { st.hid = true; st.who = ''; st.face = { names: [], all: false }; TH.sheet.close(); draw(); scrollTo(0, 0); };
          card.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { TH.sheet.close(); opt.menu[b.dataset.m][1](); }));
        });
      };
      if (!items.length) return;
      document.documentElement.style.setProperty('--top', document.getElementById('top').offsetHeight + 'px');
      const bar = view.querySelector('.ph-ds');
      wall = TH.photos.wall(view.querySelector('.pw'), { items, canDownload: opt.canDownload, folder: faces ? opt.folder : '', canEdit: data.canShare, album: opt.folder, onHide() { saved.del(opt.folder); const c = cache[opt.folder], by = {}; data.items.forEach((x) => (by[x.id] = x)); if (c) [...c.d.items, ...(c.d.videos || [])].forEach((x) => { if (by[x.id]) x.hide = by[x.id].hide; }); draw(true); }, days: days.map((d) => ({ date: d.date, label: names[d.date] })),
        onSelect(on) { const b = view.querySelector('#ph_sel'); if (b) b.textContent = on ? '取消' : '選取'; },
        onDay(d) { bar.querySelectorAll('button').forEach((b) => { const on = b.dataset.day === d; b.classList.toggle('cur', on); if (on) bar.scrollLeft = b.offsetLeft - bar.clientWidth / 2 + b.offsetWidth / 2; }); } });
      bar.onclick = (e) => { const b = e.target.closest('[data-day]'); if (b) wall.go(b.dataset.day); };
      const sel = view.querySelector('#ph_sel'); if (sel) sel.onclick = () => wall.select();
      if (keep) scrollTo(0, y); else if (opt.day && opt.day !== 'all' && opt.day !== first) wall.go(opt.day);
    };
    draw(!!opt.st);
    /* 地點名稱晚一點才問到：只補文字，不重畫 */
    if (opt.canDownload) (async () => { const pg = location.hash; for (const a of Object.values(segs)) { await fillPlaces(a, true); if (location.hash !== pg || !view.querySelector('.pw')) return; mark(); const at = new Map(data.items.filter(shown).map((x, i) => [x, i])), tl = view.querySelectorAll('.pw-t'); a.forEach((s) => { const x = s.place && s.items.find((q) => q._seg); if (!x || x._seg.includes(' ')) return; x._seg += ' ' + s.place; const b = tl[at.get(x)], t = b && b.querySelector('em'); if (t) t.textContent = x._seg; }); } })();
  }

  /* ---------- 分享網址 ---------- */
  async function shareSheet(album) {
    TH.sheet.open('<div class="title">分享網址</div><div class="muted small" style="margin:4px 0 12px">拿到網址的人只能看、不能下載，也看不到拍照地點。看得到就擋不住截圖。</div>' +
      '<label class="f"><span>多久後失效</span><select id="sd"><option value="7">7 天</option><option value="30" selected>30 天</option><option value="90">90 天</option><option value="365">1 年</option></select></label>' +
      '<label class="f"><span>給誰（自己記得用，可不填）</span><input type="text" id="sn" maxlength="40" placeholder="例如：阿姨、同事"></label>' +
      '<button class="btn block" id="sgo">產生網址</button><h2>已發出的網址</h2><div id="slist" class="muted small">讀取中…</div>', async (card) => {
      const list = async () => {
        const r = await TH.api('album.shareList', { folder: album.folder });
        const box = card.querySelector('#slist');
        box.innerHTML = r.list.length ? r.list.map((s) => '<div class="row" style="margin:6px 0"><div class="grow">' + esc(s.note || '（沒寫給誰）') + '・' +
          (s.off ? '已停用' : (s.exp < Date.now() ? '已過期' : new Date(s.exp).toLocaleDateString() + ' 前有效')) + '</div>' +
          (s.off ? '' : '<button class="btn small sec" data-off="' + esc(s.id) + '">停用</button>') + '</div>').join('') : '還沒有';
        box.querySelectorAll('[data-off]').forEach((b) => (b.onclick = async () => { await TH.api('album.shareRevoke', { id: b.dataset.off }); TH.toast('已停用'); list(); }));
      };
      card.querySelector('#sgo').onclick = async (e) => {
        e.target.disabled = true;
        try {
          const r = await TH.api('album.shareCreate', { nas: 1, folder: album.folder, days: card.querySelector('#sd').value, note: card.querySelector('#sn').value });
          const url = TH.appUrl() + '#/s/' + r.id;
          await TH.share({ title: album.name + ' 相簿', text: album.name + ' 的旅行照片（只能看）', url });
          list();
        } catch (err) { TH.toast(err.message); }
        e.target.disabled = false;
      };
      list().catch((err) => (card.querySelector('#slist').textContent = err.message));
    });
  }

  TH.register({
    id: 'album', title: '相簿', tab: '相簿', icon: '🖼️',
    async render(view, parts) {
      if (!(await TH.settings.get('backendUrl'))) {
        view.innerHTML = '<div class="empty"><div class="big">🖼️</div>還沒連上後端。到「我」→ 管理員設定，或用家人給的邀請碼加入。</div>';
        return;
      }
      if (parts[0]) return this.trip(view, parts[0], parts[1]);
      const me = ++turn, old = await saved.get('trips'); this.docs = await TH.docs.list('trip'); this.seg = this.seg || (await TH.meta.get('album:seg')) || 'out';
      if (old) this.home(view, old); else view.innerHTML = '<div class="empty">讀取相簿中…</div>';
      let r;
      try { r = got(await TH.api('album.trips', { nas: 1 })); } catch (e) {
        if (!isNet(e)) await saved.del('trips');
        if (me === turn && location.hash === '#/album' && !(old && isNet(e))) failed(view, e);
        return;
      }
      await saved.set('trips', r);
      if (me === turn && location.hash === '#/album' && !(old && sig(old) === sig(r))) this.home(view, r);
    },
    home(view, r) {
      const up = '<button class="btn sec block" id="al_up">上傳旅行照片</button><div class="muted small" id="al_us" style="margin:8px 2px 0"></div>', all = r.trips.slice().sort((a, b) => ((a.start || '') < (b.start || '') ? 1 : -1)), by = { out: [], home: [] }; let y = '';
      all.forEach((t) => by[window.TH_ALBUMSORT.of(t, this.docs)].push(t)); const two = by.out.length && by.home.length, cur = this.seg === 'home' ? 'home' : 'out', list = two ? by[cur] : all;   // 只有一種就不分
      const seg = two ? '<div class="vseg al-seg" style="grid-template-columns:1fr 1fr">' + [['out', '國外旅遊'], ['home', '國內旅遊']].map((q) => '<button data-seg="' + q[0] + '" aria-pressed="' + (q[0] === cur) + '"><b>' + q[1] + '</b><small>' + by[q[0]].length + ' 本</small></button>').join('') + '</div>' : '';
      view.innerHTML = '<h2>旅行相簿</h2>' + seg + up + (list.length ? list.map((t) => {
        const c = t.covers || [], q = (t.start || '').slice(0, 4), d = (s) => esc((s || '').slice(5).replace('-', '/')), hd = q !== y ? '<h2 class="al-y">' + esc(q || '其他') + '</h2>' : ''; y = q;
        return hd + '<div class="cover tap" data-f="' + esc(t.folder) + '"><div class="mosaic">' +
          c.map((f) => '<img data-ref="' + esc(f) + '" data-rw="600" alt="">').join('') + '</div>' +
          '<div class="info"><b>' + esc(t.name) + '</b><div class="muted small">' + (/其他$/.test(t.name) ? '' : d(t.start) + (t.end && t.end !== t.start ? '–' + d(t.end) : '') + '・') + '照片 ' + (t.photos || 0) +
          (t.videos ? '・影片 ' + t.videos : '') + '</div>' + (t.place ? '<div class="muted small">' + esc(t.place) + '</div>' : '') + '</div></div>';
      }).join('') : '<div class="empty"><div class="big">🖼️</div>還沒有你看得到的相簿。管理員在照片裡認出你之後，有你的旅程就會出現在這裡。</div>');
      view.querySelectorAll('[data-seg]').forEach((b) => (b.onclick = () => { this.seg = b.dataset.seg; TH.meta.set('album:seg', this.seg); this.home(view, r); }));
      view.querySelectorAll('[data-f]').forEach((c) => (c.onclick = () => TH.go('#/album/' + encodeURIComponent(c.dataset.f))));
      TH.pic.lazy(view);
      view.querySelector('#al_up').onclick = () => TH.upload.open();
      TH.api('up.mine').then((m) => { const e = view.querySelector('#al_us'); if (e) e.textContent = m.ready || m.wait ? TH.upload.state(m).slice(0, m.ready && m.wait ? 2 : 1).join('。') : ''; }).catch(() => {});
    },
    async trip(view, folder, day) {
      TH.setTitle('相簿', '#/album');
      const me = ++turn, here = () => me === turn && location.hash.startsWith('#/album/');
      const show = async (data, st) => {
        TH.setTitle(data.trip.name, '#/album');
        const album = { folder, name: data.trip.name, trip: data.trip };
        const stops = await stopsFor(album);
        if (!here()) return;
        const menu = [['重新整理照片', async () => { cache[folder] = null; await saved.del(folder); TH.render(); }]]; if (data.canShare) menu.unshift(['分享網址', () => shareSheet(album)]);
        const st0 = await TH.settings.all(); if (!st0.role) menu.unshift(['誰看得到這本相簿', () => TH.faces.access(folder, album.name)]); if (!here()) return; menu.unshift(['上傳我的照片', () => TH.upload.open(album)]);
        renderTrip(view, data, { day, folder, canDownload: data.canDownload, stops, menu, st });
      };
      const mem = cache[folder];
      if (mem && Date.now() - mem.at < KEEP) return show(mem.d);
      const old = mem ? mem.d : await saved.get(folder), was = mem ? mem.sig : old && sig(old);
      if (!here()) return;
      if (!old) {
        view.innerHTML = '<div class="empty">讀取照片中…</div>';
        let data;
        try { data = await fetchTrip(folder, view); } catch (e) { if (here()) failed(view, e); return; }
        if (here()) await show(data);
        return;
      }
      await show(old);
      /* 背景對一次：沒變就不動畫面；有變就留在原位置、原篩選重畫（移除的照片才會馬上不見）；正在看大圖、選照片、開選單就等關掉再畫 */
      fetchTrip(folder, null).then(async (d) => {
        if (d.more || sig(d) === was || !here()) return;
        const busy = () => document.getElementById('album-viewer') || document.body.classList.contains('pw-selecting') || !document.getElementById('sheet').hidden;
        while (busy()) { await new Promise((r) => setTimeout(r, 500)); if (!here()) return; }
        await show(d, view0);
      }).catch(async (e) => {
        if (isNet(e)) return;   // 沒網路：繼續看手機裡的
        cache[folder] = null; await saved.del(folder); if (here()) failed(view, e);
      });
    },
  });

  /* ---------- 開著 App 就先把照片的小圖存進手機，不用等打開相簿（使用者 2026-12-28） ----------
   * 從最近的旅程開始，一趟一趟存；正在看的相簿優先。存過的不再抓。設定 picAuto：擁有者預設開、家人預設關（怕用掉行動網路流量），「我」頁可以改 */
  const MAXPIC = 20000; let job = null;
  /* 舊的照片暫存搬到新的（js/lib/picbox.js）。卡住就自己重來 */
  async function moveOld(st, stop) {
    let told = false; const say = (n, all) => { st.text = '整理手機裡的照片（不是重新下載）　' + n.toLocaleString() + '／' + all.toLocaleString() + ' 張'; if (!told && all - n > 500) { told = true; TH.toast('正在整理手機裡的照片，請讓 App 開著幾分鐘。整理完，開啟就會變快', 7000); } };
    for (let i = 0; i < 6 && !stop(); i++) { if (await TH.picBox.move(say)) return; st.text = '整理照片卡住（' + TH.picBox.why + '），馬上再試'; await new Promise((r) => setTimeout(r, 3000)); }
    if (!stop()) throw new Error('move');
  }
  const auto = TH.picAuto = {
    state: { run: false, text: '' },
    async on() { const s = await TH.settings.all(); return s.picAuto === undefined ? !s.role : !!s.picAuto; },
    async set(v) { await TH.settings.set({ picAuto: v }); if (v) auto.start(); else if (job) { job.abort(); job = null; auto.state = { run: false, text: '', at: Date.now() }; } },
    async start() {
      if (job || !TH.picBox || !(await auto.on())) return; const s = await TH.settings.all(); if (job || !s.backendUrl || !s.token) return;
      const ac = job = new AbortController(), st = auto.state = { run: true, text: '準備中' };
      try {
        await moveOld(st, () => ac.signal.aborted);   // 先把舊暫存搬好，免得又重抓一次
        if (ac.signal.aborted) return;
        const tr = (await saved.get('trips')) || got(await TH.api('album.trips', { nas: 1 })), have = await TH.pic.urls(); let bad = 0;
        for (const t of tr.trips.slice().sort((a, b) => (a.start < b.start ? 1 : -1))) {
          if (ac.signal.aborted || TH.pic.isFull() || have.size >= MAXPIC) break;
          let d; try { d = (cache[t.folder] || {}).d || (await saved.get(t.folder)) || (await fetchTrip(t.folder, null)); } catch (e) { bad++; continue; }
          const refs = [...d.items, ...(d.videos || [])].filter((x) => !x.hide && TH.photoIsNas(x.fid)).map((x) => x.fid); let n = TH.pic.has(refs, have);
          const say = () => { st.text = t.name + '　' + Math.min(n, refs.length).toLocaleString() + '／' + refs.length.toLocaleString() + ' 張'; }; say();
          if (n < refs.length) await TH.pic.ahead(refs, 400, ac.signal, null, { have, tick() { n++; say(); } });
        }
        st.text = TH.pic.isFull() || have.size >= MAXPIC ? '手機空間快滿了，先存到這裡' : bad ? '有 ' + bad + ' 趟連不到，下次打開 App 再試' : '都存好了';
      } catch (e) { st.text = e.message === 'move' ? '照片還沒整理完（' + TH.picBox.why + '），下次打開 App 接著做' : '連不到，下次打開 App 再試'; }
      if (job !== ac) return; st.run = false; st.at = Date.now(); job = null;
    },
  };
  setTimeout(() => auto.start().catch(() => {}).then(() => TH.picBox && moveOld({}, () => false)).catch(() => {}), 2500);   // 沒開「先存照片」的人也要搬
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !job && Date.now() - (auto.state.at || Date.now()) > 216e5) auto.start().catch(() => {}); });   // 放在背景很久才回來：再看有沒有新照片

  /* 分享網址：不用加入、不用設定後端 */
  TH.register({
    id: 's', title: '旅行相簿',
    async render(view, parts) {
      // 分享網址只看相簿：藏起底部分頁、同步狀態、App 的分享鈕
      ['tabs', 'net', 'share'].forEach((id) => { const e = document.getElementById(id); if (e) e.style.display = 'none'; });
      view.innerHTML = '<div class="empty">讀取照片中…</div>';
      try {
        const data = await loadAll(async () => {
          const res = await fetch(TH.HOME_BACKEND, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ api: 'album.shared', args: { id: parts[0] || '', nas: 1 } }) });
          const j = await res.json();
          if (!j.ok) throw new Error(j.error || '讀取失敗');
          return got(j.data);
        }, view);
        TH.setTitle(data.trip.name, null);
        view.classList.add('shared');
        renderTrip(view, data, { canDownload: false, head: '（' + new Date(data.exp).toLocaleDateString() + ' 前可以看）' });
      } catch (e) {
        failed(view, e, '🔒');
      }
    },
  });
})();
