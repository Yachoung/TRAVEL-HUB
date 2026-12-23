/* 模組：相簿（旅行回顧）。
 * 照片來源：NAS 每晚整理、修圖、做展示版（長邊 2560）＋清單檔 → Cloud Sync 上傳到 Drive「TRAVEL-HUB 展示區」→ 後端 album.* 給清單。
 * #/album                 所有旅程的相簿
 * #/album/<資料夾>/<天>    一趟旅程的回顧（天＝all 或 2026-12-06）
 * #/s/<分享編號>            分享網址：只能看、不能下載、沒有位置（沒加入的親友、長輩用）
 */
(function () {
  'use strict';
  const esc = (s) => TH.esc(s);
  const img = (fid, w) => 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(fid) + '=w' + w;
  const full = (fid) => 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(fid) + '=s0';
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
      const t = trips.find((x) => x.id === album.hubTrip) || trips.find((x) => x.data.name === album.trip.name);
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

  /* 一天的照片切成段：間隔超過 45 分鐘就另一段；段名＝最近的行程景點（500 公尺內） */
  function segments(items, stops) {
    const segs = [];
    let cur = null, last = null;
    items.forEach((x) => {
      const t = x.t ? Date.parse(x.t) : 0;
      if (!cur || (t && last && t - last > GAP_MIN * 60000)) { cur = { items: [] }; segs.push(cur); }
      cur.items.push(x); if (t) last = t;
    });
    segs.forEach((s) => {
      s.time = hhmm(s.items[0].t);
      const pts = s.items.filter((x) => x.gps).map((x) => x.gps);
      if (!pts.length) return;
      const c = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
      s.ll = c; s.key = c[0].toFixed(3) + ',' + c[1].toFixed(3);
      const day = s.items[0].day;
      let best = null;
      stops.filter((st) => !st.date || st.date === day).forEach((st) => { const d = km(c, st.ll); if (d < 0.5 && (!best || d < best.d)) best = { d, name: st.name }; });
      if (best) s.place = best.name;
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

  async function load(folder, force) {
    if (!force && cache[folder]) return cache[folder];
    cache[folder] = await TH.api('album.manifest', { folder });
    return cache[folder];
  }

  /* ---------- 下載：單張或一批（iPhone 用分享面板「儲存影像」，一次最多 10 張） ---------- */
  async function blobOf(x) {
    const r = await fetch(full(x.fid));
    if (!r.ok) throw new Error('下載失敗（' + r.status + '）');
    const b = await r.blob();
    return new File([b], (x.t ? x.t.slice(5, 16).replace(/[-T:]/g, '') : x.id) + '_' + x.src + '.jpg', { type: 'image/jpeg' });
  }
  async function download(list) {
    const files = [];
    for (let i = 0; i < list.length; i++) {
      TH.toast('準備下載 ' + (i + 1) + '/' + list.length + '…', 4000);
      try { files.push(await blobOf(list[i])); } catch (e) { console.warn(e); }
    }
    if (!files.length) return TH.toast('下載失敗，請稍後再試');
    for (let i = 0; i < files.length; i += 10) {
      const part = files.slice(i, i + 10);
      if (navigator.canShare && navigator.canShare({ files: part })) {
        try { await navigator.share({ files: part }); } catch (e) { if (e.name === 'AbortError') return; }
      } else {
        part.forEach((f) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
      }
    }
    TH.toast('完成：' + files.length + ' 張');
  }

  /* ---------- 單張檢視（左右滑換張） ---------- */
  function viewer(list, idx, canDownload) {
    let el = document.getElementById('album-viewer');
    if (!el) { el = document.createElement('div'); el.id = 'album-viewer'; document.body.appendChild(el); }
    const show = () => {
      const x = list[idx];
      el.innerHTML =
        '<div class="av-bar"><button class="av-x" aria-label="關閉">‹</button><span class="grow"></span><span>' + (idx + 1) + ' / ' + list.length + '</span></div>' +
        '<div class="av-pic"><img src="' + img(x.fid, 1600) + '" alt=""></div>' +
        '<div class="av-meta"><b>' + esc(dayShort(x)) + '・' + esc(x.src) + '拍的</b>' +
        (x.edited ? '<div class="av-sub">✨ 已自動修圖</div>' : '') +
        (canDownload ? '<div class="av-acts"><button class="btn small block av-dl">⬇ 下載</button></div>' : '<div class="av-sub">這個分享網址只能看、不能下載</div>') + '</div>';
      el.querySelector('.av-x').onclick = close;
      const dl = el.querySelector('.av-dl'); if (dl) dl.onclick = () => download([x]);
      // 預先載入下一張
      if (list[idx + 1]) new Image().src = img(list[idx + 1].fid, 1600);
    };
    const close = () => { el.hidden = true; document.body.style.overflow = ''; removeEventListener('keydown', key); };
    const go = (d) => { const n = idx + d; if (n >= 0 && n < list.length) { idx = n; show(); } };
    const key = (e) => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'Escape') close(); };
    let sx = null;
    el.ontouchstart = (e) => { sx = e.touches[0].clientX; };
    el.ontouchend = (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); };
    addEventListener('keydown', key);
    el.hidden = false; document.body.style.overflow = 'hidden';
    show();
  }
  function dayShort(x) {
    if (!x.t) return x.day || '';
    const d = new Date(x.t.slice(0, 10) + 'T12:00:00');
    return (d.getMonth() + 1) + '/' + d.getDate() + '（' + WD[d.getDay()] + '）' + hhmm(x.t);
  }

  /* ---------- 一趟旅程的回顧（成員或分享網址共用） ---------- */
  function renderTrip(view, data, opt) {
    const st = { day: opt.day || 'all', who: '' };
    const srcs = [...new Set(data.items.map((x) => x.src))];
    const dayIdx = {}; data.days.forEach((d, i) => { dayIdx[d.date] = i; });
    const segCache = {};
    const segsOf = (d, list) => {
      const k = d.date + '|' + st.who;
      if (!segCache[k]) {
        segCache[k] = segments(list, opt.stops || []);
        if (opt.canDownload) fillPlaces(segCache[k], true).then(() => { if (segCache[k].some((s) => s.place)) draw(); });
      }
      return segCache[k];
    };
    const draw = () => {
      const items = data.items.filter((x) => (st.day === 'all' || x.day === st.day) && (!st.who || x.src === st.who));
      const byDay = {};
      items.forEach((x) => (byDay[x.day] = byDay[x.day] || []).push(x));
      const days = data.days.filter((d) => byDay[d.date]);
      let html = '';
      if (opt.head) html += opt.head;
      html += '<div class="chips al-days"><button data-day="all" class="' + (st.day === 'all' ? 'cur' : '') + '">全部</button>' +
        data.days.map((d, i) => '<button data-day="' + esc(d.date) + '" class="' + (st.day === d.date ? 'cur' : '') + '">Day' + (i + 1) + ' ' + esc((d.date || '').slice(5).replace('-', '/')) + '</button>').join('') + '</div>';
      if (srcs.length > 1) html += '<div class="chips al-who"><button data-who="" class="' + (!st.who ? 'cur' : '') + '">所有人</button>' +
        srcs.map((s) => '<button data-who="' + esc(s) + '" class="' + (st.who === s ? 'cur' : '') + '">' + esc(s) + '</button>').join('') + '</div>';
      if (!items.length) html += '<div class="empty"><div class="big">🖼️</div>這天沒有照片</div>';
      const flat = [];
      days.forEach((d) => {
        const list = byDay[d.date];
        html += '<div class="dayhead"><b>' + esc(dayLabel(d.date, dayIdx[d.date])) + '</b><span>' + list.length + ' 張</span>' +
          (opt.canDownload ? '<button class="btn small sec al-dlday" data-day="' + esc(d.date) + '">⬇ 整天</button>' : '') + '</div>';
        segsOf(d, list).forEach((s) => {
          html += '<div class="slot">' + esc(s.time) + (s.place ? ' ' + esc(s.place) : '') + '<i></i></div><div class="phg">' +
            s.items.map((x) => { flat.push(x); return '<div data-i="' + (flat.length - 1) + '"><img loading="lazy" src="' + img(x.fid, 400) + '" alt=""><span class="who">' + esc(x.src) + '</span>' + (x.edited ? '<span class="ed">✨</span>' : '') + '</div>'; }).join('') + '</div>';
        });
      });
      if (data.pending) html += '<div class="muted small" style="margin-top:12px">還有 ' + data.pending + ' 張正在上傳到雲端，晚一點再來看。</div>';
      view.innerHTML = html;
      view.querySelectorAll('[data-day]').forEach((b) => { if (b.tagName === 'BUTTON' && !b.classList.contains('al-dlday')) b.onclick = () => { st.day = b.dataset.day; draw(); }; });
      view.querySelectorAll('[data-who]').forEach((b) => (b.onclick = () => { st.who = b.dataset.who; draw(); }));
      view.querySelectorAll('.phg [data-i]').forEach((c) => (c.onclick = () => viewer(flat, +c.dataset.i, opt.canDownload)));
      view.querySelectorAll('.al-dlday').forEach((b) => (b.onclick = () => download(flat.filter((x) => x.day === b.dataset.day))));
      if (opt.mount) opt.mount(view);
    };
    draw();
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
          const r = await TH.api('album.shareCreate', { folder: album.folder, days: card.querySelector('#sd').value, note: card.querySelector('#sn').value });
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
      view.innerHTML = '<div class="empty">讀取相簿中…</div>';
      let r;
      try { r = await TH.api('album.trips'); } catch (e) {
        view.innerHTML = '<div class="empty"><div class="big">🖼️</div>' + esc(e.message) + '</div>'; return;
      }
      if (!r.trips.length) { view.innerHTML = '<div class="empty"><div class="big">🖼️</div>還沒有整理好的旅行照片。照片傳到 NAS 收件夾後，隔天早上就會出現在這裡。</div>'; return; }
      view.innerHTML = '<h2>旅行相簿</h2>' + r.trips.map((t) => {
        const c = t.covers || [];
        return '<div class="cover tap" data-f="' + esc(t.folder) + '"><div class="mosaic">' +
          c.map((f) => '<img loading="lazy" src="' + img(f, 600) + '" alt="">').join('') + '</div>' +
          '<div class="info"><div class="row"><div class="grow"><b>' + esc(t.name) + '</b><div class="muted small">' +
          esc((t.start || '').slice(5).replace('-', '/')) + '–' + esc((t.end || '').slice(5).replace('-', '/')) + '・照片 ' + (t.photos || 0) +
          (t.videos ? '・影片 ' + t.videos : '') + '</div></div><span class="pill on">已整理</span></div></div></div>';
      }).join('');
      view.querySelectorAll('[data-f]').forEach((c) => (c.onclick = () => TH.go('#/album/' + encodeURIComponent(c.dataset.f))));
    },
    async trip(view, folder, day) {
      TH.setTitle('相簿', '#/album');
      view.innerHTML = '<div class="empty">讀取照片中…</div>';
      let data;
      try { data = await load(folder); } catch (e) { view.innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; return; }
      TH.setTitle(data.trip.name, '#/album');
      const album = { folder, name: data.trip.name, trip: data.trip };
      const stops = await stopsFor(album);
      const head = '<div class="card"><div class="row"><div class="grow"><b>' + data.items.length + ' 張照片</b><div class="muted small">依拍攝時間排好、已自動修圖。點照片可以放大、左右滑。</div></div></div>' +
        '<div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap">' + (data.canShare ? '<button class="btn small sec" id="al-share">🔗 分享網址</button>' : '') +
        '<button class="btn small sec" id="al-reload">↻ 重新整理</button></div></div>';
      renderTrip(view, data, { day, canDownload: data.canDownload, stops, head, mount(v) {
        const s = v.querySelector('#al-share'); if (s) s.onclick = () => shareSheet(album);
        v.querySelector('#al-reload').onclick = async () => { cache[folder] = null; TH.render(); };
      } });
    },
  });

  /* 分享網址：不用加入、不用設定後端 */
  TH.register({
    id: 's', title: '旅行相簿',
    async render(view, parts) {
      // 分享網址只看相簿：藏起底部分頁、同步狀態、App 的分享鈕
      ['tabs', 'net', 'share'].forEach((id) => { const e = document.getElementById(id); if (e) e.style.display = 'none'; });
      view.innerHTML = '<div class="empty">讀取照片中…</div>';
      try {
        const res = await fetch(TH.HOME_BACKEND, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ api: 'album.shared', args: { id: parts[0] || '' } }) });
        const j = await res.json();
        if (!j.ok) throw new Error(j.error || '讀取失敗');
        const data = j.data;
        TH.setTitle(data.trip.name, null);
        renderTrip(view, data, { canDownload: false, head: '<div class="muted small" style="margin-bottom:8px">' + esc(data.trip.name) + '・' + data.items.length + ' 張照片（' + new Date(data.exp).toLocaleDateString() + ' 前可以看）</div>' });
      } catch (e) {
        view.innerHTML = '<div class="empty"><div class="big">🔒</div>' + esc(e.message) + '</div>';
      }
    },
  });
})();
