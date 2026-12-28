/* 旅遊整合 TRAVEL-HUB 核心（所有模組共用）
 * 規格見專案文件「地基規格」。
 * - 資料文件：{id, kind, trip, owner, v, updated, deleted, schema, data}
 * - 先存在手機（IndexedDB），有設定後端時再同步。
 * - 模組只透過 TH.docs / TH.api / TH.events 溝通。
 */
(function () {
  'use strict';
  const TH = (window.TH = {});
  TH.VERSION = '0.49.0';

  /* ---------- 小工具 ---------- */
  TH.$ = (sel, el) => (el || document).querySelector(sel);
  TH.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* 使用者貼的網址：只接受 http、https（審查 A14） */
  TH.href = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
  TH.now = () => Date.now();
  TH.toast = function (msg, ms) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms || 2200);
  };

  /* ---------- 編號：前綴＋ULID（依時間排序、全球唯一） ---------- */
  const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  function ulid() {
    let t = Date.now(), ts = '';
    for (let i = 0; i < 10; i++) { ts = B32[t % 32] + ts; t = Math.floor(t / 32); }
    const r = new Uint8Array(16); crypto.getRandomValues(r);
    let rnd = ''; for (let i = 0; i < 16; i++) rnd += B32[r[i] % 32];
    return ts + rnd;
  }
  TH.PREFIX = { trip: 'trp', member: 'mem', place: 'plc', source: 'src', souvenir: 'svn', stop: 'stp',
    booking: 'bkg', watch: 'wch', expense: 'exp', photo: 'pho', event: 'evt', person: 'per',
    track: 'trk', meet: 'met', leg: 'leg', todo: 'tdo', fest: 'fst', vote: 'vot', change: 'chg', check: 'chk', visit: 'vst', rating: 'rat', phrase: 'phr', pack: 'pck', art: 'art', report: 'rpt', conflict: 'cfl', gather: 'gat' };
  TH.newId = (kind) => (TH.PREFIX[kind] || kind.slice(0, 3)) + '_' + ulid();

  /* ---------- 手機本機資料庫（IndexedDB） ---------- */
  let dbp;
  function db() {
    if (!dbp) dbp = new Promise((ok, no) => {
      const r = indexedDB.open('travelhub', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        const s = d.createObjectStore('docs', { keyPath: 'id' });
        s.createIndex('kind', 'kind'); s.createIndex('trip', 'trip'); s.createIndex('dirty', 'dirty');
        d.createObjectStore('meta');
      };
      r.onsuccess = () => { const d = r.result; d.onclose = () => { dbp = null; }; d.onversionchange = () => { dbp = null; d.close(); }; ok(d); };
      r.onerror = () => { dbp = null; no(r.error); };
    });
    return dbp;
  }
  /* iPhone、iPad 的 Safari 有時會自己把資料庫連線關掉（放到背景太久、空間清理）：重開一次再做，不要讓使用者看到錯誤（使用者 2026-12-26） */
  async function tx(store, mode, fn) {
    for (let k = 0; ; k++) {
      const d = await db(); let t;
      try { t = d.transaction(store, mode); } catch (e) { if (k > 1 || e.name !== 'InvalidStateError') throw e; dbp = null; try { d.close(); } catch (x) { /* 已經關了 */ } await new Promise((r) => setTimeout(r, k * 300)); continue; }
      return new Promise((ok, no) => {
        const s = t.objectStore(store); let out; const req = fn(s);
        if (req) req.onsuccess = () => { out = req.result; };
        t.oncomplete = () => ok(out); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('手機資料庫中斷，請再試一次'));
      });
    }
  }
  TH.meta = {
    get: (k, def) => tx('meta', 'readonly', (s) => s.get(k)).then((v) => (v === undefined ? def : v)),
    set: (k, v) => tx('meta', 'readwrite', (s) => s.put(v, k)),
  };

  /* ---------- 設定（存在手機） ---------- */
  TH.DEFAULTS = { backendUrl: '', token: '', myName: '', stepLimit: 18000, stepMin: 15000, hotelYears: 5, radarUrl: '' };
  TH.settings = {
    async all() { return Object.assign({}, TH.DEFAULTS, await TH.meta.get('settings', {})); },
    async get(k) { return (await this.all())[k]; },
    async set(patch) { const cur = await TH.meta.get('settings', {}); await TH.meta.set('settings', Object.assign(cur, patch)); },
  };

  /* ---------- 資料文件 ---------- */
  const turns = new Map();
  const inTurn = (id, fn) => { const p = (turns.get(id) || Promise.resolve()).then(fn, fn), done = () => { if (turns.get(id) === p) turns.delete(id); }; turns.set(id, p); p.then(done, done); return p; };
  TH.docs = {
    get: (id) => tx('docs', 'readonly', (s) => s.get(id)),
    async list(kind, opt) {
      opt = opt || {};
      const all = await tx('docs', 'readonly', (s) => s.index('kind').getAll(kind));
      return all.filter((d) => !d.deleted && (opt.trip === undefined || d.trip === opt.trip))
        .sort((a, b) => (opt.asc ? a.id.localeCompare(b.id) : b.id.localeCompare(a.id)));
    },
    /* 改之前的版本：同步時後端用它逐欄合併（兩個人改不同欄位不會互相蓋掉） */
    baseOf: (old) => (!old ? undefined : old.dirty ? old.base : { v: old.v, data: old.data }),
    /* 同一筆的「讀→改→存」排隊做：同時改兩個欄位（例如背景補停留時間、你正在改備註）不會掉一個（2026-12-28 審查 A8） */
    async _put(kind, id, data, trip) {
      const old = await this.get(id);
      const me = await TH.settings.get('myName');
      const doc = {
        id, kind, trip: trip !== undefined ? trip : old ? old.trip : null,
        owner: old ? old.owner : me || null,
        v: old ? old.v + 1 : 1, updated: TH.now(), deleted: false, schema: 1,
        data: typeof data === 'function' ? data(old) : data, dirty: 1,
      };
      const base = this.baseOf(old); if (base) doc.base = base;
      await tx('docs', 'readwrite', (s) => s.put(doc));
      TH.events.local(kind + (old ? '.changed' : '.added'), doc);
      TH.sync.soon();
      return doc;
    },
    /** 新增或修改。data 會整份取代；回傳存好的文件 */
    save(kind, data, opt) {
      opt = opt || {};
      const id = opt.id || TH.newId(kind);
      return inTurn(id, () => this._put(kind, id, data, opt.trip));
    },
    /** 只改幾個欄位：儲存當下重讀最新版再套上去，表單開著時別人的修改不會被蓋回舊的 */
    patch(id, p) {
      return inTurn(id, async () => {
        const cur = await this.get(id); if (!cur || cur.deleted) return null;
        return this._put(cur.kind, id, (old) => Object.assign({}, old.data, p), cur.trip);
      });
    },
    /** 表單用：before＝打開時的內容，after＝儲存時的內容，回傳真的改過的欄位 */
    diff(before, after) { const o = {}; Object.keys(after).forEach((k) => { if (JSON.stringify(after[k]) !== JSON.stringify((before || {})[k])) o[k] = after[k]; }); return o; },
    /** 表單儲存：doc＝打開表單時的那筆（沒有就是新增）。只送真的改過的欄位，不會把家人剛改的蓋回去（審查 A1）。
     *  表單開著時那筆被別人刪掉：照原本的做法存成完整的一筆，填的內容不會不見 */
    async saveForm(kind, doc, after, opt) {
      if (!doc || !doc.id) return this.save(kind, after, opt);
      return (await this.patch(doc.id, this.diff(doc.data, after))) || this.save(kind, after, Object.assign({}, opt, { id: doc.id }));
    },
    _flag(id, deleted, ev) {
      return inTurn(id, async () => {
        const old = await this.get(id); if (!old || (!deleted && !old.deleted)) return;
        const base = this.baseOf(old); if (base) old.base = base;
        old.deleted = deleted; old.v += 1; old.updated = TH.now(); old.dirty = 1;
        await tx('docs', 'readwrite', (s) => s.put(old));
        TH.events.local(old.kind + ev, old);
        TH.sync.soon();
      });
    },
    remove(id) { return this._flag(id, true, '.removed'); },
    /** 把刪掉的放回來 */
    restore(id) { return this._flag(id, false, '.changed'); },
    /** 同步用：送出的那筆（sent）有結果了，cloud＝雲端版本。本機沒再改過 → 換成雲端版；送出期間又改過 → 把新改的欄位接在雲端版上，下次再送（審查 A6） */
    settle(sent, cloud) {
      return inTurn(sent.id, async () => {
        const cur = await this.get(sent.id), to = cloud || sent;
        if (!cur || cur.v === sent.v) return this.putRemote(to);
        cur.data = Object.assign({}, to.data, this.diff(sent.data, cur.data)); cur.base = { v: to.v, data: to.data }; cur.v = Math.max(cur.v, to.v + 1);
        return this.putLocal(cur);
      });
    },
    /** 下載到的：本機有還沒上傳的修改就先不動，等上傳時由後端合併。回傳有沒有真的換 */
    receive(doc) {
      return inTurn(doc.id, async () => {
        const mine = await this.get(doc.id);
        if (mine && (mine.dirty || (mine.v === doc.v && mine.updated === doc.updated))) return false;   // 後半：下載會往回多抓一分鐘，已經有的不用再放一次
        await this.putRemote(doc); return true;
      });
    },
    /** 從後端收到的文件（不標記 dirty） */
    putRemote: (doc) => tx('docs', 'readwrite', (s) => { const c = Object.assign({}, doc, { dirty: 0 }); delete c.base; return s.put(c); }),
    putLocal: (doc) => tx('docs', 'readwrite', (s) => s.put(doc)),
    dirty: () => tx('docs', 'readonly', (s) => s.index('dirty').getAll(1)),
    all: () => tx('docs', 'readonly', (s) => s.getAll()),
  };

  /* ---------- 事件：畫面內即時通知＋寫成 event 文件給其他模組 ---------- */
  const handlers = {};
  TH.events = {
    on(type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
    local(type, payload) {
      (handlers[type] || []).concat(handlers['*'] || []).forEach((fn) => { try { fn(payload, type); } catch (e) { console.error(e); } });
    },
    /** 需要其他模組（包含後端排程）處理的事件 */
    emit(type, ref, payload, trip) {
      TH.events.local(type, { ref, payload });
      return TH.docs.save('event', { type, ref, payload: payload || null, handledBy: [] }, { trip: trip || null });
    },
  };

  /* ---------- 接口：/api/<模組>.<動作> ---------- */
  TH.api = async function (name, args, opt) {   // opt.ms：這麼久沒回應就放棄（只有同步用；影片分析、上傳照片本來就要很久）
    const s = await TH.settings.all();
    if (!s.backendUrl) throw new Error('尚未設定後端');
    const ac = opt && opt.ms ? new AbortController() : null, tm = ac && setTimeout(() => ac.abort(), opt.ms);
    let j;
    try {
    const res = await fetch(s.backendUrl, {
      method: 'POST', signal: ac ? ac.signal : undefined,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // 用 text/plain 避免 CORS 預檢（Apps Script 不支援）
      body: JSON.stringify({ api: name, args: args || {}, token: TH._adminToken || s.token }),
    });
    j = await res.json();
    } catch (e) { if (ac && ac.signal.aborted) throw new Error('連線太久沒有回應'); throw e; } finally { clearTimeout(tm); }
    if (!j.ok) throw new Error(j.error || '後端錯誤');
    return j.data;
  };

  /* 要跑一兩分鐘的分析：iPhone 約一分鐘沒回應、或切出 App 就會斷線，但後端會做完。斷線後改用編號去拿結果，不重新分析 */
  TH.apiJob = async function (name, args, onWait) {
    const id = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join(''), net = (e) => e instanceof TypeError || /Load failed|Failed to fetch|NetworkError|Unexpected token|JSON/i.test(e.message);
    try { return await TH.api(name, Object.assign({}, args, { _job: id })); } catch (e) { if (!net(e)) throw e; }
    if (onWait) onWait(); const t0 = Date.now(); let none = 0;
    while (Date.now() - t0 < 300000) {
      await new Promise((r) => setTimeout(r, TH._jobNap || 4000)); if (document.hidden) continue;
      let r; try { r = await TH.api('job.get', { id }); } catch (e) { if (net(e)) continue; throw e; }
      if (r.state === 'done') return r.data; if (r.state === 'fail') throw new Error(r.error);
      if (r.state === 'none' && ++none > 4) throw new Error('網路斷線，資料沒有傳到。請再按一次「開始分析」');
    }
    throw new Error('等太久了，請再按一次「開始分析」');
  };

  /* ---------- 同步 ---------- */
  let syncTimer, syncing = false, again = false, failSaid = '';
  const PUSH_MS = 180000, PULL_MS = 90000;   // 後端一次最多跑 6 分鐘，但超過這個時間多半是連線卡住；重送由後端比對，不會變兩筆
  TH.sync = {
    /* 同步到一半又改了東西：這次結束後再跑一次（審查 A5） */
    soon() { clearTimeout(syncTimer); syncTimer = setTimeout(() => TH.sync.run().then((r) => { if (r.busy) again = true; }).catch(() => {}), 1500); },
    async run() {
      const s = await TH.settings.all();
      if (!s.backendUrl || !navigator.onLine || syncing) return { skipped: true, busy: syncing };
      syncing = true; TH.sync.status('同步中');
      try {
        const dirty = await TH.docs.dirty();
        let conflicts = [], errors = [], cloud = {};
        if (dirty.length) {
          const send = dirty.map((d) => { const c = Object.assign({}, d); delete c.dirty; return c; });
          const r = await TH.api('sync.push', { docs: send, priv: 1 }, { ms: PUSH_MS });   // priv：這版看得懂私人收據
          cloud = Object.fromEntries((r.docs || []).map((x) => [x.id, x]));   // 合併後（或衝突時）的雲端版本
          errors = r.errors || []; const bad = new Set(errors.map((e) => e.id));   // 後端沒收的：留在手機、照樣標「還沒上傳」
          conflicts = (r.conflicts || []).filter((id) => !bad.has(id));
          for (const d of dirty) {
            if (bad.has(d.id) || (!cloud[d.id] && (conflicts.includes(d.id) || (r.merged || []).includes(d.id)))) continue;
            await TH.docs.settle(d, cloud[d.id]);
          }
        }
        const since = await TH.meta.get('lastPull', 0);
        const p = await TH.api('sync.pull', { since }, { ms: PULL_MS }), fresh = [];
        for (const d of p.docs || []) if (await TH.docs.receive(d)) fresh.push(d);
        await TH.meta.set('lastPull', p.serverTime);
        /* 只差在背景自動補的欄位（停留時間）的衝突：用雲端版本再補回來，不用通知 */
        const AUTO = ['dwell', 'dwellTry', 'dwellTry2'];
        let real = 0;
        for (const id of conflicts) {
          const mine = dirty.find((x) => x.id === id), now = cloud[id] || (await TH.docs.get(id));
          if (!mine || !now || mine.kind !== now.kind) { real++; continue; }
          const keys = new Set(Object.keys(mine.data || {}).concat(Object.keys(now.data || {})));
          const diff = [...keys].filter((k) => JSON.stringify((mine.data || {})[k]) !== JSON.stringify((now.data || {})[k]));
          if (diff.length && diff.every((k) => AUTO.includes(k))) {
            const add = {};
            AUTO.forEach((k) => { if ((mine.data || {})[k] != null && now.data[k] == null) add[k] = mine.data[k]; });
            if (Object.keys(add).length) await TH.docs.patch(id, add);
          } else if (diff.length) real++;
        }
        if (real) TH.toast('有 ' + real + ' 筆被別人改過，已改用雲端版本');
        if (fresh.length || Object.keys(cloud).length) TH.events.local('sync.pulled', fresh);
        /* 有沒收的要說出來，不可以顯示「已同步」（審查 A4）；同一批只跳一次說明 */
        const say = errors.map((e) => e.id).sort().join();
        if (errors.length && say !== failSaid) TH.toast(errors.length + ' 筆沒有上傳：' + errors[0].error + '。資料還在這支手機', 6000);
        failSaid = say;
        TH.sync.status(errors.length ? errors.length + ' 筆沒上傳' : '已同步', !!errors.length);
        return { pushed: dirty.length - errors.length, pulled: fresh.length, failed: errors.length };
      } catch (e) {
        TH.sync.status('同步失敗', true); throw e;
      } finally { syncing = false; if (again) { again = false; TH.sync.soon(); } }
    },
    async status(txt, bad) {
      const el = document.getElementById('net'); if (!el) return;
      const s = await TH.settings.all();
      if (!navigator.onLine) { el.textContent = '離線'; el.className = 'pill warn'; return; }
      if (!s.backendUrl) { el.textContent = '只存在手機'; el.className = 'pill'; return; }
      el.textContent = txt || '已連線'; el.className = 'pill ' + (bad ? 'warn' : 'on');
    },
  };
  addEventListener('online', () => { TH.sync.status(); TH.sync.soon(); });
  addEventListener('offline', () => TH.sync.status());

  /* ---------- 模組註冊與畫面切換 ---------- */
  TH.modules = [];
  TH.register = (m) => TH.modules.push(m);
  TH.go = (hash) => { if (location.hash === hash) TH.render(); else location.hash = hash; };
  /* 刪掉或大改之後，下方跳出「復原」；換頁就收掉。back() 做還原 */
  let ub = null, uh = 0; const ugone = () => { clearTimeout(uh); if (ub) ub.remove(); ub = null; };
  addEventListener('hashchange', ugone);
  TH.undo = function (msg, sub, back, ms) {
    ugone(); const el = (ub = document.createElement('div')); el.className = 'dfb v2'; el.id = 'undo'; el.setAttribute('role', 'status');
    el.innerHTML = '<span class="grow"><b>' + TH.esc(msg) + '</b>' + (sub ? '<small>' + TH.esc(sub) + '</small>' : '') + '</span><button class="vbtn soft" data-b="undo">' + TH.icon('undo-2', 18) + '復原</button><button class="icb s" data-b="x" aria-label="關閉">' + TH.icon('x', 18) + '</button>';
    el.onclick = async (e) => { const b = e.target.closest('[data-b]'); if (!b) return; ugone(); if (b.dataset.b === 'undo') { await back(); TH.toast('已經復原'); } };
    document.body.appendChild(el); uh = setTimeout(ugone, ms || 15000);
  };
  TH.setTitle = (t, back) => {
    document.getElementById('title').textContent = t;
    const b = document.getElementById('back');
    b.hidden = !back; b.onclick = back ? () => TH.go(back) : null;
  };
  let rNo = 0, rDone = 0;
  TH.render = async function () {
    const no = ++rNo, at = location.hash, parts = (location.hash.replace(/^#\/?/, '') || 'trips').split('/').map(decodeURIComponent);
    const m = TH.modules.find((x) => x.id === parts[0]) || TH.modules[0];
    document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('cur', a.dataset.id === (m.parent || m.id)));
    const view = document.getElementById('view');
    TH._day = new Date().toDateString();
    TH.setTitle(m.title, null);
    try { await m.render(view, parts.slice(1)); } catch (e) { console.error(e); view.innerHTML = '<div class="empty">畫面出錯：' + TH.esc(e.message) + '</div>'; }
    /* 舊頁面畫得慢（例如正在同步），畫完時已經換到別頁而且那頁先畫好了 → 會被蓋掉，重畫現在這頁 */
    if (no === rNo && TH.from && /^(explore|watch|album)$/.test(parts[0]) && document.getElementById('back').hidden) TH.setTitle(document.getElementById('title').textContent, '#/trips/' + TH.from);   // 從旅程點進來的，按返回回到那趟
    if (no === rNo) rDone = no; else if (at !== location.hash && rDone === rNo) return TH.render();
    view.focus({ preventScroll: true });
  };

  /* ---------- 底部面板（表單用） ---------- */
  TH.sheet = {
    /* opts.onClose()：按 ✕、點外面、按 Esc 時先呼叫（例如存草稿），回傳 false 就不關 */
    open(html, onMount, opts) {
      const sh = document.getElementById('sheet'), card = sh.firstElementChild;
      card.innerHTML = '<div class="sheet-bar"><button type="button" class="sheet-x" aria-label="關閉">✕</button></div>' + html;
      sh.hidden = false; card.scrollTop = 0;
      TH.sheet._onClose = (opts && opts.onClose) || null; TH.sheet._typed = false;
      card.oninput = (e) => { if (e.target.closest('label.f') && /^(text|number|url|tel|textarea)$/.test(e.target.type)) TH.sheet._typed = true; };   // 打過字：不小心點到外面時先問
      sh.onclick = (e) => { if (e.target === sh) TH.sheet.dismiss(); };
      card.querySelector('.sheet-x').onclick = () => TH.sheet.dismiss();
      if (onMount) onMount(card);
      return card;
    },
    /* 使用者主動關閉（會先跑 onClose） */
    async dismiss() {
      const f = TH.sheet._onClose;
      if (f) { if ((await f()) === false) return; } else if (TH.sheet._typed && !confirm('剛才填的還沒儲存，要關掉嗎？')) return;
      TH.sheet.close();
    },
    /* 程式關閉（存好之後用，不跑 onClose） */
    close() { TH.sheet._onClose = null; document.getElementById('sheet').hidden = true; },
  };

  /* ---------- 分享（iPhone 會跳出分享選單：LINE、訊息、複製連結…） ---------- */
  TH.appUrl = () => location.origin + location.pathname;
  TH.share = async function (o) {
    const data = { title: o.title || '旅遊整合', text: o.text || '', url: o.url || '' };
    if (!data.text) delete data.text;
    if (!data.url) delete data.url;
    if (navigator.share) {
      try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const txt = [o.text, o.url].filter(Boolean).join('\n');
    try { await navigator.clipboard.writeText(txt); TH.toast('已複製，可以貼給朋友'); }
    catch (e) { prompt('複製下面的內容分享給朋友', txt); }
  };

  /* ---------- 用名稱找地區（OpenStreetMap，免費、不用金鑰；找不到就手動填） ---------- */
  TH.geoSearch = async function (q) {
    const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&accept-language=zh-TW&q=' + encodeURIComponent(q);
    const r = await fetch(u, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('查詢失敗 ' + r.status);
    return (await r.json()).map((x) => {
      const a = x.address || {};
      return {
        label: x.display_name, name: x.name || '',
        country: a.country || '',
        city: a.city || a.town || a.village || a.county || a.state || a.province || '',
        area: a.city_district || a.suburb || a.quarter || a.neighbourhood || a.borough || '',
        lat: Number(x.lat), lng: Number(x.lon),
      };
    });
  };

  /* ---------- 從 Google 地圖網址抓名稱和座標 ---------- */
  TH.parseMapsUrl = function (url) {
    const out = {};
    const m = /google\.[^/]+\/maps\/place\/([^/?#]+)/.exec(url || '');
    if (m) { try { out.name = decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { out.name = m[1]; } }
    const c = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(url || '') || /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(url || '');
    if (c) { out.lat = Number(c[1]); out.lng = Number(c[2]); }
    out.short = /maps\.app\.goo\.gl|goo\.gl\/maps/.test(url || '');
    return out;
  };

  /* ---------- 圖片壓縮（截圖存手機用） ---------- */
  TH.shrinkImage = (file, max) => new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, (max || 1280) / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = no; img.src = url;
  });

  /* ---------- 檔案位址：drive:<編號>、nas:<路徑> 轉成真正網址（搬到 NAS 時只改這裡） ---------- */
  TH.fileUrl = function (ref) {
    if (!ref) return '';
    if (ref.startsWith('drive:')) return 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(ref.slice(6)) + '=w1200';
    if (ref.startsWith('nas:')) return ref.slice(4); // 之後改成 NAS 網址
    return ref; // data: 或一般網址
  };

  /* ---------- 相簿照片的網址：後端給 Drive 編號，或家裡 NAS 的簽章路徑（nas/到期時間/簽章/旅程/每天/檔名） ---------- */
  const isNas = (ref) => String(ref || '').startsWith('nas/');
  TH.setNas = function (base) { if (base) TH._nas = base; };      // 後端每次給清單時一起給
  TH.photoUrl = function (ref, w) {   // w：想要的寬度；0＝最大
    if (!isNas(ref)) return 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(ref) + '=' + (w ? 'w' + w : 's0');
    return (TH._nas || '') + '/' + (!w || w > 1600 ? 'l' : w > 600 ? 'm' : 's') + '/' + ref.slice(4).split('/').map(encodeURIComponent).join('/');
  };
  TH.photoIsNas = isNas;
  TH.photoStale = (ref) => isNas(ref) && +ref.split('/')[1] * 1000 < Date.now() + 600000;   // 簽章過期（手機裡存的舊清單）
  /* 看過的 NAS 照片存在這台裝置：網址每兩天換一次，瀏覽器自己的暫存留不住，每次打開都要重抓（使用者 2026-12-26）。
   * 用旅程／檔名當鑰匙；存超過 7 天先顯示舊的、背景換新（照片可能重修過）。小圖最多約 24,000 張（12/28 全部約 15,000 張，存一次就不用再等）、大圖 400 張，舊的先丟。 */
  const PICS = 'th-photos', jobs = new WeakMap(), mem = new Map(), wait = [], lost = new Set(); let puts = 0, run = 0, front = 0, full = false, plainTo = 0, rawSaid = 0, boxP = null;   // plainTo：網路剛斷過，這個時間之前先讓瀏覽器直接載（只是暫時；以前斷一次就整天不再存，使用者 12/27 放五分鐘也沒存到）
  const plain = () => Date.now() < plainTo;
  const picKey = (u) => { const m = /\/([sml])\/\d+\/[^/]+\/(.+)$/.exec(u); return m && m[1] !== 'l' ? 'https://photo.local/' + m[1] + '/' + m[2] : ''; };
  const box = () => (boxP = boxP || (window.caches ? caches.open(PICS).catch(() => null) : Promise.resolve(null)));
  const naps = new Set(), rest = (ms) => new Promise((r) => { const f = () => { clearTimeout(t); naps.delete(f); r(); }, t = setTimeout(f, ms); naps.add(f); });   // 等著重試的：網路回來、切回 App 就不等了，馬上試
  const seen = () => (document.hidden ? new Promise((r) => { const f = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', f); r(); } }; document.addEventListener('visibilitychange', f); }) : null);
  function keep(key, b) { if (!key || key.indexOf('/s/') < 0) return; mem.delete(key); mem.set(key, b); if (mem.size > 500) mem.delete(mem.keys().next().value); }   // 剛看過的小圖留在記憶體，重畫、切回來馬上有
  async function trim(c) {
    const ks = await c.keys();
    for (const [t, max, cut] of [['/s/', 24000, 1000], ['/m/', 400, 100]]) { const l = ks.filter((k) => k.url.startsWith('https://photo.local' + t)); if (l.length > max) for (const k of l.slice(0, l.length - max + cut)) await c.delete(k); }
  }
  /* 一次最多 10 張，排隊來：全部一起要，慢的時候會每一張都卡住。15 秒完全沒有新資料才放掉重來；慢但還在收的就讓它收完（切出去再回來，舊連線常常已經死了） */
  /* 排隊（使用者 2026-12-28：跳到還沒存過的日期，整片空白很久）：畫面上的先、離畫面近的再來、背景預先存的最後，而且背景最多 4 張，留位置給正在看的 */
  let lows = 0; const far = (w) => { if (!w.im) return 0; const q = w.im.getBoundingClientRect(); return Math.max(0, -q.bottom, q.top - innerHeight); };
  const next = () => { while (run < 10 && wait.length) { let w = null, d = Infinity; for (const x of wait) if (!x.low) { const y = far(x); if (y < d) { d = y; w = x; } } if (!w) { if (lows >= 4) break; w = wait[0]; } wait.splice(wait.indexOf(w), 1); if (w.signal && w.signal.aborted) continue; run++; if (w.low) lows++; w.go(); } };
  /* 連線斷掉時可能只收到一半，下半截會是灰的：看檔案結尾對不對，不完整就不存、重抓 */
  async function whole(b) {
    const h = new Uint8Array(await b.slice(0, 12).arrayBuffer()), e = new Uint8Array(await b.slice(-2).arrayBuffer());
    if (h[0] === 0x52 && h[1] === 0x49 && h[8] === 0x57) return h[4] + h[5] * 256 + h[6] * 65536 + h[7] * 16777216 + 8 <= b.size;   // WebP
    return !(h[0] === 0xff && h[1] === 0xd8) || (e[0] === 0xff && e[1] === 0xd9);   // JPEG
  }
  async function grab(u, key, c, signal, low, im, first) {   // first：幾毫秒內完全沒回應就放掉重來
    await new Promise((go, no) => { const w = { go, signal, im, low: !!low }; if (signal) signal.addEventListener('abort', () => { const k = wait.indexOf(w); if (k >= 0) { wait.splice(k, 1); no(new DOMException('', 'AbortError')); } }, { once: true }); wait.push(w); next(); });
    const ac = new AbortController(), off = () => ac.abort(); let t = setTimeout(off, first || 15000); if (signal) { if (signal.aborted) off(); signal.addEventListener('abort', off, { once: true }); }
    try {
      const r = await fetch(u, { signal: ac.signal }); if (!r.ok) { const e = new Error('照片 ' + r.status); e.status = r.status; throw e; }
      if (key.indexOf('/s/') > 0 && !/webp/.test(r.headers.get('Content-Type') || '')) { if (!rawSaid++) TH.toast('家裡 NAS 還在做這本的小圖，會先慢一點', 5000); if (low) { ac.abort(); return null; } }   // NAS 還沒做小圖，給的是大圖：預先存的時候不抓
      let b; if (r.body && r.body.getReader) { const rd = r.body.getReader(), l = []; for (;;) { const x = await rd.read(); if (x.done) break; l.push(x.value); clearTimeout(t); t = setTimeout(off, 15000); } b = new Blob(l, { type: r.headers.get('Content-Type') || '' }); } else b = await r.blob();
      if (!(await whole(b)) && (/webp/.test(b.type) || +r.headers.get('Content-Length') !== b.size)) throw new Error('照片只收到一半');
      if (!low) keep(key, b);
      if (c && key) c.put(key, new Response(b, { headers: { 'Content-Type': b.type, 'x-at': String(Date.now()) } })).then(() => (++puts % 300 ? 0 : trim(c))).catch(() => { full = true; });   // 空間不夠：不存也能看
      return b;
    } finally { clearTimeout(t); run--; if (low) lows--; next(); }
  }
  const blurs = new Map();
  TH.pic = {
    /* 原本有圖就先留著，新的好了才換；還沒好之前不放網址，才不會出現「？」 */
    load(im, ref, w) {
      TH.pic.stop(im); const u = TH.photoUrl(ref, w), job = { ac: new AbortController() }; jobs.set(im, job);
      const live = () => jobs.get(im) === job, end = () => { if (live()) jobs.delete(im); };
      if (!isNas(ref)) { im.onload = im.onerror = () => { im.onload = im.onerror = null; end(); }; job.raw = true; im.src = u; return; }
      const show = (b) => { if (!live()) return; end(); const o = URL.createObjectURL(b), f = () => { im.removeEventListener('load', f); im.removeEventListener('error', f); URL.revokeObjectURL(o); }; im.addEventListener('load', f); im.addEventListener('error', f); im.src = o; };
      const direct = () => new Promise((ok) => { const n = job.im = new Image(); n.onload = () => { if (live()) { end(); im.src = u; } ok(true); }; n.onerror = () => ok(false); n.src = u; });
      (async () => {
        const key = picKey(u), m = key && mem.get(key); if (m) return show(m);
        const c = await box(); if (!live()) return;
        try { const hit = c && key ? await c.match(key) : null; if (hit) { const b = await hit.blob(); if (!(await whole(b))) { await c.delete(key); throw 0; } keep(key, b); show(b); if (Date.now() - hit.headers.get('x-at') > 6048e5) grab(u, key, c, null, true).catch(() => {}); return; } } catch (e) { /* 讀不到就重抓 */ }
        for (let k = 0; live(); k++) {   // 家裡網路偶爾斷、切到別的 App 會斷：自己重試，還在畫面附近就不放棄（滑走了 photos.js 會取消）
          if (k === 4) TH.nasDown(ref); if (k) await rest([0, 500, 1500, 4000][k] || 10000); await seen(); if (!live()) return;
          if (plain()) { if (await direct()) return; continue; }
          try { return show(await grab(u, key, c, job.ac.signal, false, im, [9000, 12000, 15000][k] || 20000)); } catch (e) { if (!live()) return; if (e.status && k >= 2) break; if (e instanceof TypeError && k === 2 && await direct()) { plainTo = Date.now() + 30000; return; } }
        }
        if (!live()) return; end(); if (!im.isConnected) return; lost.add({ im, ref, w }); TH.nasDown(ref);
      })();
    },
    stop(im) { const j = jobs.get(im); if (!j) return false; jobs.delete(im); j.ac.abort(); if (j.im) { j.im.onload = j.im.onerror = null; j.im.src = ''; } if (j.raw) { im.onload = im.onerror = null; if (!im.complete) im.removeAttribute('src'); } return true; },
    /* 有空時把整本的小圖先存好，從 at()（正在看的那張）往後、往前找最近的；滑到哪就先存哪附近（使用者 2026-12-27：放著五分鐘，後面幾天還是空白） */
    async ahead(refs, w, signal, at, bg) {   // bg＝沒在看相簿時的背景下載 { have, tick }：有相簿正在存就先讓它
      const c = await box(); if (!c) return; if (!bg) front++; try { let bad = 0, turn = 0, later = []; if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // 請手機不要自己清掉
      const have = (bg && bg.have) || new Set((await c.keys()).map((k) => k.url)), left = new Map();
      refs.forEach((r, i) => { if (!isNas(r)) return; const u = TH.photoUrl(r, w), key = picKey(u); if (key && !have.has(new URL(key).href)) left.set(i, [u, key, i]); });
      const pick = () => { const n = refs.length, a = at ? at() : 0; for (let d = 0; d < n; d++) for (const i of [a + d, a - d]) if (left.has(i)) { const x = left.get(i); left.delete(i); return x; } return null; };
      const hold = (ms) => new Promise((r) => { const f = () => { clearTimeout(k); signal.removeEventListener('abort', f); r(); }, k = setTimeout(f, ms); signal.addEventListener('abort', f); if (signal.aborted) f(); });   // 離開相簿就不再等：以前重試最多等一分鐘，這段時間「先存照片」會停住
      const one = async () => {
        while (!signal.aborted) {
          if (!left.size) { if (!later.length || turn++ > 60) return; const l = later; later = []; l.forEach((x) => left.set(x[2], x)); }   // 沒抓到的最後再試一輪
          if (plain() || (bg && front)) { await hold(bg ? 1500 : 5000); continue; }
          if (bg && full) return;
          await seen(); if (signal.aborted) return; const x = pick(); if (!x) return;
          try { if (!(await c.match(x[1]))) await grab(x[0], x[1], c, signal, true); if (bg) { have.add(new URL(x[1]).href); bg.tick(); } bad = 0; } catch (e) { if (signal.aborted) return; if (e.status !== 404) later.push(x); await hold(Math.min(60000, 3000 * 2 ** Math.min(5, bad++ / 5 | 0))); }   // 斷線就等一下再接著存，不放棄整本
        }
      };
      await Promise.all([one(), one(), one(), one()]); } finally { if (!bg) front--; }
    },
    peek(ref, w) { const b = isNas(ref) && mem.get(picKey(TH.photoUrl(ref, w))); return b ? URL.createObjectURL(b) : ''; },   // 記憶體裡有才給，不另外下載
    has: (refs, have) => refs.filter((r) => have.has(picKey(TH.photoUrl(r, 400)))).length,
    urls: async () => { const c = await box(); return new Set(c ? (await c.keys()).map((k) => k.url) : []); },
    isFull: () => full,
    /* 手機裡存過的小圖（不另外下載） */
    async kept(ref) { const key = isNas(ref) && picKey(TH.photoUrl(ref, 400)); if (!key) return ''; const b = mem.get(key); if (b) return URL.createObjectURL(b); const c = await box(), r = c && await c.match(key); return r ? URL.createObjectURL(await r.blob()) : ''; },
    /* 清單檔附的模糊預覽（54 個字）→ 24×24 小圖。照片還沒下載完先鋪在後面 */
    blur(z) {
      if (!z || z.length !== 54) return ''; const hit = blurs.get(z); if (hit) return hit;
      const n = 24, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), im = g.createImageData(n, n), v = [...z].map((q) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(q) * 4 + 2);
      const at = (o, s, x, y) => { const X = Math.max(0, Math.min(s - 1, (x + .5) * s / n - .5)), Y = Math.max(0, Math.min(s - 1, (y + .5) * s / n - .5)), a = X | 0, b = Y | 0, c = Math.min(s - 1, a + 1), d = Math.min(s - 1, b + 1), p = X - a, q = Y - b; return (v[o + b * s + a] * (1 - p) + v[o + b * s + c] * p) * (1 - q) + (v[o + d * s + a] * (1 - p) + v[o + d * s + c] * p) * q; };
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const Y = at(0, 6, x, y), B = at(36, 3, x, y) - 128, R = at(45, 3, x, y) - 128, i = (y * n + x) * 4; im.data[i] = Y + 1.402 * R; im.data[i + 1] = Y - .344 * B - .714 * R; im.data[i + 2] = Y + 1.772 * B; im.data[i + 3] = 255; }
      g.putImageData(im, 0, 0); const u = 'url("' + cv.toDataURL() + '")'; if (blurs.size > 2000) blurs.clear(); blurs.set(z, u); return u;
    },
    /* 「我」頁的照片暫存：張數和大約大小（抽樣估，全部讀一次太慢） */
    async stored() {
      const c = await box(); if (!c) return { n: 0, bytes: 0 }; const ks = await c.keys(); let bytes = 0;
      for (const z of ['/s/', '/m/']) { const l = ks.filter((k) => k.url.includes('photo.local' + z)), step = Math.max(1, Math.floor(l.length / 24)), pick = l.filter((_, i) => i % step === 0); let sum = 0; for (const k of pick) { const r = await c.match(k); if (r) sum += (await r.blob()).size; } if (pick.length) bytes += sum / pick.length * l.length; }
      return { n: ks.length, bytes };
    },
    async forget() { full = false; mem.clear(); boxP = null; if (window.caches) await caches.delete(PICS); },
    /* 頁面上的 <img data-ref data-rw>：快看到才載入；換頁就取消 */
    lazy(root) {
      const l = [...root.querySelectorAll('img[data-ref]')], here = location.hash;
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); TH.pic.load(e.target, e.target.dataset.ref, +e.target.dataset.rw); } }), { rootMargin: '500px 0px' });
      l.forEach((im) => io.observe(im));
      const off = () => { if (location.hash === here) return; removeEventListener('hashchange', off); io.disconnect(); l.forEach((im) => TH.pic.stop(im)); }; addEventListener('hashchange', off);
    },
  };
  const relook = () => { if (document.hidden) return; plainTo = 0; [...naps].forEach((f) => f()); const l = [...lost]; lost.clear(); l.forEach((x) => { if (x.im.isConnected && !x.im.hasAttribute('src')) TH.pic.load(x.im, x.ref, x.w); }); };
  document.addEventListener('visibilitychange', relook); addEventListener('online', relook);
  let nasSaid = 0;
  TH.nasDown = function (ref) { if (isNas(ref) && Date.now() - nasSaid > 60000) { nasSaid = Date.now(); TH.toast('連不到家裡的照片，晚點再試', 4000); } };

  /* ---------- 快速搜尋清單（自己看、自己截圖，不用別人的圖） ---------- */
  TH.quickSearch = function (name, extra) {
    const q = encodeURIComponent([name, extra].filter(Boolean).join(' '));
    return [
      ['Google 圖片', 'https://www.google.com/search?tbm=isch&q=' + q],
      ['Google 地圖', 'https://www.google.com/maps/search/?api=1&query=' + q],
      ['YouTube', 'https://www.youtube.com/results?search_query=' + q],
      ['Instagram', 'https://www.instagram.com/explore/search/keyword/?q=' + q],
      ['Threads', 'https://www.threads.com/search?q=' + q],
    ];
  };
})();
