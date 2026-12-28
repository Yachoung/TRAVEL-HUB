/* 照片牆＋看大圖（相簿用）。操作照蘋果「照片」：
 * 照片牆：滿版方格、照時間排；兩指或「－／＋」換大小（1、3、5、9 欄），手指下的那張會留在原位。
 * 看大圖：左右滑、兩指或點兩下放大、往下滑關掉、下面一排小圖；有修圖的可以切「修圖前」。
 * 下載只在「選取」裡和大圖右下角，準備中隨時可以取消。
 */
(function () {
  'use strict';
  const esc = (s) => TH.esc(s), P = (TH.photos = {});
  const url = TH.photoUrl;
  const WD = '日一二三四五六', COLS = [1, 3, 5, 9], SIZE = { 1: 1200, 3: 400, 5: 260, 9: 160 };
  const isV = (x) => x.kind === 'video', len = (s) => Math.floor((s || 0) / 60) + ':' + String(Math.round(s || 0) % 60).padStart(2, '0');
  const count = (l) => { const v = l.filter(isV).length, n = l.length - v; return [n ? n + ' 張' : '', v ? v + ' 部影片' : ''].filter(Boolean).join('・'); };
  P.count = count;
  const day = (d) => { const t = new Date(d + 'T12:00:00'); return (t.getMonth() + 1) + '/' + t.getDate() + '（' + WD[t.getDay()] + '）'; };
  const when = (x) => (x.t ? day(x.t.slice(0, 10)) + ' ' + x.t.slice(11, 16) : x.day ? day(x.day) : '日期不明');
  const dist = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  const mid = (e) => [(e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2];

  /* ---------- 下載：分批準備（可取消），再交給手機的分享面板「儲存影像」。
   * 存第 1 批時就在背景準備第 2 批；存完的馬上放掉，幾百張也不會把手機記憶體用完。手機一次收不了那麼多張就自動改小批 ---------- */
  /** 把拍攝時間寫進 JPEG（EXIF）：存進手機相簿後，照拍的時間排，不會照下載的先後排（使用者 12/27）。
   *  用 App 時間軸上的時間（相機時差已經校正過），不寫位置 */
  P.stamp = function (buf, t) {
    const u = new Uint8Array(buf), m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/.exec(t || ''); if (!m || u[0] !== 0xff || u[1] !== 0xd8) return buf;
    let way = 1;   // 原本有記轉向的要留著，不然直的照片會躺下來
    for (let i = 2; i + 4 < u.length && u[i] === 0xff && u[i + 1] !== 0xda; i += 2 + (u[i + 2] << 8) + u[i + 3]) if (u[i + 1] === 0xe1 && u[i + 4] === 69 && u[i + 5] === 120) {
      const b = i + 10, le = u[b] === 73, g2 = (o) => (le ? u[o] | (u[o + 1] << 8) : (u[o] << 8) | u[o + 1]), g4 = (o) => (le ? g2(o) | (g2(o + 2) << 16) : (g2(o) << 16) | g2(o + 2)), d = b + g4(b + 4);
      for (let k = 0; k < g2(d) && d + 14 + k * 12 < u.length; k++) if (g2(d + 2 + k * 12) === 0x0112) { const v = g2(d + 10 + k * 12); if (v >= 1 && v <= 8) way = v; }
    }
    const s = m[1] + ':' + m[2] + ':' + m[3] + ' ' + m[4] + ':' + m[5] + ':' + m[6] + '\0', x = [];
    const w2 = (n) => x.push(n >> 8, n & 255), w4 = (n) => { w2(n >>> 16); w2(n & 65535); }, str = (q) => { for (const c of q) x.push(c.charCodeAt(0)); }, tag = (id, ty, n, v) => { w2(id); w2(ty); w4(n); w4(v); };
    str('MM'); w2(42); w4(8);                                   // TIFF 檔頭
    w2(3); tag(0x0112, 3, 1, way * 65536); tag(0x0132, 2, 20, 50); tag(0x8769, 4, 1, 70); w4(0);     // 轉向、修改時間、EXIF 區
    str(s);                                                      // 50～69
    w2(2); tag(0x9003, 2, 20, 100); tag(0x9004, 2, 20, 120); w4(0); str(s); str(s);   // 拍攝時間、數位化時間
    const seg = [0xff, 0xe1, (x.length + 8) >> 8, (x.length + 8) & 255, 69, 120, 105, 102, 0, 0, ...x], keep = [[0, 2]]; let i = 2;
    while (i + 4 < u.length && u[i] === 0xff && u[i + 1] !== 0xda) { const n = 2 + (u[i + 2] << 8) + u[i + 3], ex = u[i + 1] === 0xe1 && u[i + 4] === 69 && u[i + 5] === 120; if (!ex) keep.push([i, i + n]); i += n; }   // 舊的 EXIF 拿掉
    keep.push([i, u.length]); const at = u[2] === 0xff && u[3] === 0xe0 ? 2 : 1, out = new Uint8Array(seg.length + keep.reduce((a, k) => a + k[1] - k[0], 0)); let o = 0;
    keep.forEach((k, n) => { if (n === at) { out.set(seg, o); o += seg.length; } out.set(u.subarray(k[0], k[1]), o); o += k[1] - k[0]; }); return out.buffer;
  };
  P.batch = 30;
  P.download = function (list) {
    const nv = list.filter(isV).length; list = list.filter((x) => !isV(x));
    if (nv) TH.toast(list.length ? '影片不在這次下載裡，請打開影片單獨下載' : '影片請打開後，按右下角下載');
    if (!list.length) return;
    const ac = new AbortController(), jobs = []; let size = P.batch, miss = 0, saved = 0, left = list.slice();
    const card = TH.sheet.open('<div class="title">下載 ' + list.length + ' 張照片</div><div class="muted small" id="dl_t" style="margin:6px 0 12px" role="status">準備中…</div><div class="dl-bar"><i></i></div>' +
      '<button class="btn block" id="dl_ok" hidden></button><button class="btn sec block" id="dl_no" style="margin-top:10px">取消下載</button>', null, { onClose() { ac.abort(); } });
    const q = (s) => card.querySelector(s), end = () => { ac.abort(); TH.sheet.close(); }, bar = (n) => { q('.dl-bar i').style.width = n * 100 + '%'; };
    q('#dl_no').onclick = end;
    const one = async (x) => {
      try { const r = await fetch(url(x.fid), { signal: ac.signal }); if (!r.ok) throw new Error(r.status);
        let b = await r.arrayBuffer(); try { b = P.stamp(b, x.t); } catch (e) { /* 寫不進去就用原本的 */ }
        return new File([b], (x.t ? x.t.slice(0, 19).replace(/[-:]/g, '').replace('T', '_') : x.id) + '_' + x.src + '.jpg', Object.assign({ type: 'image/jpeg' }, x.t ? { lastModified: new Date(x.t).getTime() || Date.now() } : {}));
      } catch (e) { return null; }
    };
    /* 準備一批：同時抓 3 張 */
    const make = () => { const part = left.splice(0, size), job = { n: part.length, k: 0, files: [], on: null }; if (!part.length) return null; const out = []; let i = 0;
      job.done = Promise.all([0, 1, 2].map(async () => { while (i < part.length && !ac.signal.aborted) { const a = i++; out[a] = await one(part[a]); job.k++; if (job.on) job.on(); } })).then(() => { job.files = out.filter(Boolean); job.miss = part.length - job.files.length; });
      jobs.push(job); return job; };
    const step = async () => {
      const job = jobs[0] || make(); if (!job) { end(); return TH.toast(miss ? '存好了，有 ' + miss + ' 張下載失敗' : '都存好了', 3500); }
      const from = saved + 1, more = list.length > size;
      job.on = () => { if (job !== jobs[0]) return; q('#dl_t').textContent = '準備中 ' + Math.min(list.length, saved + job.k + 1) + '／' + list.length; bar((saved + job.k) / list.length); };
      q('#dl_ok').hidden = true; job.on(); await job.done; if (ac.signal.aborted) return; job.on = null; miss += job.miss; job.miss = 0;
      if (!job.files.length) { jobs.shift(); saved += job.n; if (left.length || jobs.length) return step(); if (saved === miss) { q('#dl_t').textContent = '下載失敗，請確認網路後再試一次。'; q('#dl_no').textContent = '關閉'; return; } return step(); }
      if (!jobs[1]) make();
      q('#dl_t').textContent = (miss ? miss + ' 張下載失敗。' : '') + (jobs[1] ? '分批存比較穩，下一批已經在準備。' : more ? '最後一批了。' : '準備好了。') + '按儲存後，選「儲存影像」就會進手機相簿，照拍攝時間排。';
      q('#dl_ok').hidden = false; q('#dl_ok').disabled = false; q('#dl_ok').textContent = more ? '儲存第 ' + from + '～' + (saved + job.n) + ' 張' : '儲存';
      q('#dl_no').textContent = saved ? '先存到這裡' : '取消下載';
      q('#dl_ok').onclick = async () => {
        const f = job.files, can = navigator.canShare && navigator.canShare({ files: f.slice(0, 1) });
        if (can) { q('#dl_ok').disabled = true;
          try { await navigator.share({ files: f }); } catch (e) {
            q('#dl_ok').disabled = false; if (e.name === 'AbortError' || f.length <= 10) return;   // 在分享面板按取消：留在這裡，可以再按或關掉
            size = 10; const parts = []; for (let i = 0; i < f.length; i += 10) { const g = f.slice(i, i + 10); parts.push({ n: g.length, k: g.length, files: g, miss: 0, done: Promise.resolve() }); }
            parts[parts.length - 1].n += job.n - f.length; jobs.splice(0, 1, ...parts); return step();   // 手機一次收不了這麼多：改成一次 10 張
          } }
        else f.forEach((x) => { const a = document.createElement('a'); a.href = URL.createObjectURL(x); a.download = x.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); });
        saved += job.n; jobs.shift(); job.files = []; step();
      };
    };
    step();
  };

  /* ---------- 照片牆 ---------- */
  /* o：{ items（照時間排好）, days:[{date,label}], canDownload, onDay(日期) }，items[i]._seg＝這張開頭的時段文字、_place＝地點 */
  P.wall = function (box, o) {
    let cols = 3; try { const c = +localStorage.getItem('th.photoCols'); if (COLS.includes(c)) cols = c; } catch (e) { /* 沒有就用 3 欄 */ }
    let sel = null, raf = 0, curDay = null;
    const by = {}; o.items.forEach((x, i) => (by[x.day] = by[x.day] || []).push(i));
    box.innerHTML = '<div class="pw-lab" aria-live="off"><span></span></div><div class="pw-g">' + o.days.filter((d) => by[d.date]).map((d) =>
      '<div class="pw-d" data-d="' + esc(d.date) + '"><b>' + esc(d.label) + '</b><span>' + count(by[d.date].map((i) => o.items[i])) + '</span><button class="pw-all" data-all="' + esc(d.date) + '">選整天</button></div>' +
      by[d.date].map((i) => { const x = o.items[i]; return '<button class="pw-t" data-i="' + i + '" style="--r:' + (x.w && x.h ? x.w + '/' + x.h : '1') + '" aria-label="' + (isV(x) ? '影片 ' : '') + esc(when(x)) + '"><img alt="" decoding="async">' + (isV(x) ? '<u>' + len(x.dur) + '</u>' : '') + (x._seg ? '<em>' + esc(x._seg) + '</em>' : '') + '<i class="pw-c"></i></button>'; }).join('')).join('') + '</div>' +
      '<div class="pw-z" role="group" aria-label="照片大小"><button data-z="1" aria-label="縮小，一次看更多">' + TH.icon('minus', 20) + '</button><button data-z="-1" aria-label="放大">' + TH.icon('plus', 20) + '</button></div>' +
      '<div class="pw-bar" hidden><button class="btn small sec" data-b="no">取消</button><b></b><button class="btn small" data-b="ok">下載</button></div>';
    const g = box.querySelector('.pw-g'), tiles = [...box.querySelectorAll('.pw-t')], heads = [...box.querySelectorAll('.pw-d')], lab = box.querySelector('.pw-lab'), bar = box.querySelector('.pw-bar');
    /* 只載入看得到附近的；放大時先留著舊圖，新圖好了才換 */
    /* 滑過去了、離開這一頁：還沒載完的就取消。不取消會一直排隊，家裡 NAS 一次只能傳幾張，下一頁的照片會等到像當掉（使用者 2026-12-26） */
    const drop = (im) => { if (TH.pic.stop(im)) im.dataset.w = im.hasAttribute('src') ? 1 : 0; };
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      const im = e.target.firstChild; if (!e.isIntersecting) return drop(im);
      const w = SIZE[cols], old = +im.dataset.w || 0; if (old >= w) return; const x = o.items[e.target.dataset.i]; im.dataset.w = w;
      if (old > 1 && url(x.fid, old) === url(x.fid, w)) return;   // 同一個檔案，不用重載
      TH.pic.load(im, x.fid, w);
    }), { rootMargin: '700px 0px' });
    /* 模糊預覽先鋪好，範圍比載照片的大：快速滑過去也不會是空白 */
    const bio = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; bio.unobserve(e.target); const z = TH.pic.blur(o.items[e.target.dataset.i].z); if (z) { const x = o.items[e.target.dataset.i], r = (x.w || 1) / (x.h || 1); e.target.style.backgroundImage = z; e.target.style.setProperty('--bs', r > 1 ? r * 100 + '% 100%' : '100% ' + 100 / r + '%'); } }), { rootMargin: '4000px 0px' });
    tiles.forEach((t) => bio.observe(t));
    const watch = () => { io.disconnect(); tiles.forEach((t) => io.observe(t)); };
    const topY = () => document.getElementById('top').offsetHeight + (box.previousElementSibling ? box.previousElementSibling.offsetHeight : 0);
    function nearest(x, y) { // 離手指最近的那張
      let best = null, bd = 1e9;
      for (const t of tiles) { const r = t.getBoundingClientRect(); if (r.bottom < -50 || r.top > innerHeight + 50) continue; const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); if (d < bd) { bd = d; best = t; } }
      return best;
    }
    function setCols(n, x, y) {
      if (n === cols) return; if (x == null) { x = innerWidth / 2; y = innerHeight / 2; }
      const t = nearest(x, y), r = t && t.getBoundingClientRect(), f = r ? (y - r.top) / r.height : 0;
      cols = n; try { localStorage.setItem('th.photoCols', n); } catch (e) { /* 存不了沒關係 */ }
      paint(); if (t) { const q = t.getBoundingClientRect(); scrollBy(0, q.top + q.height * f - y); if (n < 9) { t.classList.remove('hit'); void t.offsetWidth; t.classList.add('hit'); } }
      watch(); tick();
    }
    function paint() { g.dataset.c = cols; box.querySelector('[data-z="1"]').disabled = cols === 9; box.querySelector('[data-z="-1"]').disabled = cols === 1; }
    const step = (d, x, y) => { const n = COLS[COLS.indexOf(cols) + d]; if (n) setCols(n, x, y); };
    let cur = 0;   // 畫面最上面那張
    function tick() { // 上面的日期時間、天數按鈕跟著捲動
      raf = 0; if (!box.isConnected) return removeEventListener('scroll', onScroll);
      const y = topY() + 24; let lo = 0, hi = tiles.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (tiles[m].getBoundingClientRect().bottom < y) lo = m + 1; else hi = m; }
      const x = tiles[lo] && o.items[tiles[lo].dataset.i]; if (!x) return; cur = +tiles[lo].dataset.i;
      const ty = topY(), inside = g.getBoundingClientRect().top < ty - 30 && !heads.some((h) => { const r = h.getBoundingClientRect(); return r.top < ty + 46 && r.bottom > ty; });
      lab.classList.toggle('on', inside); lab.firstChild.textContent = when(x) + (x._place ? '　' + x._place : '');
      if (x.day !== curDay) { curDay = x.day; if (o.onDay) o.onDay(curDay); }
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(tick); };
    addEventListener('scroll', onScroll, { passive: true });
    /* 兩指 */
    let d0 = 0, m0 = null;
    g.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { d0 = dist(e); m0 = mid(e); const r = g.getBoundingClientRect(); g.style.transformOrigin = (m0[0] - r.left) + 'px ' + (m0[1] - r.top) + 'px'; } }, { passive: true });
    g.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 2 || !d0) return; e.preventDefault(); const k = dist(e) / d0;
      if ((k > 1.45 && cols > 1) || (k < 0.69 && cols < 9)) { g.style.transform = ''; step(k > 1 ? -1 : 1, m0[0], m0[1]); d0 = dist(e); const r = g.getBoundingClientRect(); g.style.transformOrigin = (m0[0] - r.left) + 'px ' + (m0[1] - r.top) + 'px'; }
      else g.style.transform = 'scale(' + Math.max(0.85, Math.min(1.25, k)) + ')';
    }, { passive: false });
    const up = (e) => { if (e.touches.length < 2 && d0) { d0 = 0; P._pinched = Date.now(); g.style.transform = ''; } };
    g.addEventListener('touchend', up); g.addEventListener('touchcancel', up); g.addEventListener('gesturestart', (e) => e.preventDefault());
    let wh = 0; g.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); wh += e.deltaY; if (Math.abs(wh) > 40) { step(wh > 0 ? 1 : -1, e.clientX, e.clientY); wh = 0; } }, { passive: false });
    /* 選取 */
    function showSel() {
      g.classList.toggle('sel', !!sel); bar.hidden = !sel; document.body.classList.toggle('pw-selecting', !!sel); if (o.onSelect) o.onSelect(!!sel);
      tiles.forEach((t) => { const on = !!sel && sel.has(+t.dataset.i); t.classList.toggle('on', on); if (sel) t.setAttribute('aria-pressed', on); else t.removeAttribute('aria-pressed'); });
      if (!sel) return; bar.querySelector('b').textContent = sel.size ? '已選 ' + count([...sel].map((i) => o.items[i])) : '點照片來選'; bar.querySelector('[data-b=ok]').disabled = !sel.size;
      box.querySelectorAll('.pw-all').forEach((b) => (b.textContent = by[b.dataset.all].every((i) => sel.has(i)) ? '取消整天' : '選整天'));
    }
    box.onclick = (e) => {
      const z = e.target.closest('[data-z]'), t = e.target.closest('.pw-t'), a = e.target.closest('.pw-all'), b = e.target.closest('[data-b]');
      if (z) return step(+z.dataset.z);
      if (b) { if (b.dataset.b === 'ok') { const l = [...sel].sort((p, q) => p - q).map((i) => o.items[i]); sel = null; showSel(); P.download(l); } else { sel = null; showSel(); } return; }
      if (a && sel) { const l = by[a.dataset.all], all = l.every((i) => sel.has(i)); l.forEach((i) => (all ? sel.delete(i) : sel.add(i))); return showSel(); }
      if (!t || Date.now() - (P._pinched || 0) < 350) return; const i = +t.dataset.i;
      if (sel) { if (sel.has(i)) sel.delete(i); else sel.add(i); return showSel(); }
      P.view(o.items, i, { canDownload: o.canDownload, folder: o.folder, canEdit: o.canEdit, album: o.album, from: t, onClose(n, ch) { if (ch && o.onHide) return o.onHide(); const q = box.querySelector('.pw-t[data-i="' + n + '"]'), r = q.getBoundingClientRect(); if (r.top < topY() || r.bottom > innerHeight - 90) q.scrollIntoView({ block: 'center' }); q.focus({ preventScroll: true }); } });
    };
    const ac = new AbortController(), pre = setTimeout(() => TH.pic.ahead(o.items.map((x) => x.fid), 400, ac.signal, () => cur).catch(() => {}), 1500);
    const here = location.hash, left = () => { if (location.hash !== here) stop(); };
    function stop() { clearTimeout(pre); ac.abort(); io.disconnect(); bio.disconnect(); tiles.forEach((t) => drop(t.firstChild)); removeEventListener('scroll', onScroll); removeEventListener('hashchange', left); document.body.classList.remove('pw-selecting'); }
    addEventListener('hashchange', left);
    paint(); watch(); tick();
    return {
      select() { sel = sel ? null : new Set(); showSel(); },
      go(d) { const h = g.querySelector('.pw-d[data-d="' + d + '"]'); if (h) scrollBy({ top: h.getBoundingClientRect().top - topY(), behavior: 'instant' }); },
      stop,
    };
  };

  /* ---------- 看大圖 ---------- */
  P.view = function (list, idx, o) {
    let el = document.getElementById('album-viewer'); if (el) el.remove();
    el = document.createElement('div'); el.id = 'album-viewer'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '看照片'); el.tabIndex = -1;
    el.innerHTML = '<div class="av-s">' + list.map(() => '<div class="av-p"></div>').join('') + '</div><div class="av-top"><button class="av-x" aria-label="關閉">' + TH.icon('x', 24) + '</button><div class="av-t"></div><span class="av-n"></span></div>' +
      '<div class="av-bot"><div class="av-ba"></div><div class="av-f"></div><div class="av-a"><span class="av-src"></span>' + (o.canEdit && o.album ? '<button class="av-hd"></button>' : '') + (o.canDownload ? '<button class="av-dl">' + TH.icon('download', 20) + '下載這張</button>' : '') + '</div></div>';
    document.body.appendChild(el); document.body.style.overflow = 'hidden';
    const S = el.querySelector('.av-s'), pages = [...S.children], $ = (s) => el.querySelector(s);
    let fio = null, z = { s: 1, x: 0, y: 0 }, mode = 0, closed = false, moved = false;
    const wrap = () => pages[idx].firstChild;
    function fill(i, big) {
      const p = pages[i]; if (!p || p.firstChild) return;
      p.innerHTML = '<div class="av-w"><img alt="' + esc(when(list[i])) + '" draggable="false"></div>'; const im = p.firstChild.firstChild;
      const bg = TH.photoIsNas(list[i].fid) ? TH.pic.peek(list[i].fid, 400) : url(list[i].fid, 400); if (bg) im.style.backgroundImage = 'url("' + bg + '")'; else { im.style.backgroundImage = TH.pic.blur(list[i].z); TH.pic.kept(list[i].fid).then((u) => { if (!u) return; if (!im.naturalWidth) im.style.backgroundImage = 'url("' + u + '")'; setTimeout(() => URL.revokeObjectURL(u), 60000); }).catch(() => {}); } if (bg.startsWith('blob:')) im.addEventListener('load', () => setTimeout(() => URL.revokeObjectURL(bg), 500), { once: true }); im.style.aspectRatio = (list[i].w || 4) + '/' + (list[i].h || 3); p.firstChild.style.setProperty('--r', (list[i].w || 4) / (list[i].h || 3));
      TH.pic.load(im, list[i].fid, 1600);
      if (isV(list[i])) p.firstChild.insertAdjacentHTML('beforeend', '<button class="av-play" aria-label="播放影片"></button>');
    }
    /* 影片：按播放才載入 Google Drive 的播放器；換張就停 */
    function play() { const w = wrap(), x = list[idx]; if (!w || w.classList.contains('playing')) return; w.classList.add('playing'); if (TH.photoIsNas(x.vid)) return playNas(w, x); w.insertAdjacentHTML('beforeend', '<iframe class="av-if" title="影片" allow="autoplay; fullscreen" allowfullscreen src="https://drive.google.com/file/d/' + encodeURIComponent(x.vid) + '/preview"></iframe>'); }
    /* 照片在 NAS：用手機內建的播放器，直接從 NAS 播 */
    function playNas(w, x) {
      const v = document.createElement('video'); v.className = 'av-if'; v.controls = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v.poster = url(x.fid, 1600); v.src = url(x.vid);
      ['touchstart', 'touchmove', 'touchend', 'click', 'wheel'].forEach((n) => v.addEventListener(n, (e) => e.stopPropagation()));   // 播放鍵、進度條自己處理，不當成滑照片
      v.onerror = () => { if (!v.isConnected) return; TH.toast('影片讀不到，晚點再試'); stopPlay(); };
      w.appendChild(v); const p = v.play(); if (p) p.catch(() => {});
    }
    function stopPlay() { el.querySelectorAll('.av-if').forEach((f) => { if (f.pause) { f.onerror = null; f.pause(); f.removeAttribute('src'); f.load(); } f.parentNode.classList.remove('playing'); f.remove(); }); }
    function setZ(a) { const w = wrap(); if (!w) return; if (isV(list[idx])) z = { s: 1, x: 0, y: 0 }; w.classList.toggle('mv', !!a); if (z.s <= 1.02) z = { s: 1, x: 0, y: 0 }; const r = [w.offsetWidth * z.s - innerWidth, w.offsetHeight * z.s - innerHeight].map((n) => Math.max(0, n / 2)); z.x = Math.max(-r[0], Math.min(r[0], z.x)); z.y = Math.max(-r[1], Math.min(r[1], z.y));
      w.style.transform = z.s === 1 ? '' : 'translate(' + z.x + 'px,' + z.y + 'px) scale(' + z.s + ')'; S.classList.toggle('lock', z.s > 1);
      if (z.s > 1.3) { const im = w.firstChild; if (!im.dataset.big) { im.dataset.big = 1; const n = new Image(); n.onload = () => (im.src = n.src); n.src = url(list[idx].fid, 2560); } } }
    /* mode：0 修圖後、1 修圖前、2 並排（橫的照片上下放，直的左右放）。換張時會記住，方便一張一張比 */
    function setMode(m) {
      mode = m; const w = wrap(), x = list[idx]; if (!w) return; const can = x.edited && x.bfid; let b = w.querySelector('.av-b');
      if (m && can && !b) {
        b = document.createElement('img'); b.className = 'av-b'; b.alt = '修圖前'; b.draggable = false; b.onload = () => b.classList.add('ok');
        b.onerror = () => { const cur = b.closest('.av-w') === wrap(); b.remove(); w.classList.remove('cmp'); if (cur && mode) { TH.toast('修圖前的照片讀不到，晚點再試'); setMode(0); } };
        b.src = url(x.bfid, 1600); w.appendChild(b);
      }
      if (b) b.classList.toggle('on', m === 1); const cmp = m === 2 && !!can; if (cmp !== w.classList.contains('cmp')) { z = { s: 1, x: 0, y: 0 }; w.classList.toggle('cmp', cmp); w.classList.toggle('pt', (x.w || 4) < (x.h || 3)); setZ(); }
      el.querySelectorAll('.av-ba [data-v]').forEach((q) => q.setAttribute('aria-pressed', String(+q.dataset.v === m)));
    }
    function show() {
      const x = list[idx]; for (let i = idx - 1; i <= idx + 1; i++) fill(i); pages.forEach((p, i) => { if (p.firstChild && Math.abs(i - idx) > 3) { TH.pic.stop(p.firstChild.firstChild); p.innerHTML = ''; } });
      pages.forEach((p, i) => { const b = i !== idx && p.querySelector('.av-b'); if (b) { b.classList.remove('on'); p.firstChild.classList.remove('cmp'); } });
      $('.av-t').innerHTML = '<b>' + esc(when(x)) + '</b>' + (x._place ? '<span>' + esc(x._place) + '</span>' : ''); $('.av-n').textContent = (idx + 1) + '／' + list.length; src(); hideBtn();
      if (o.canDownload) $('.av-dl').lastChild.textContent = isV(x) ? '下載影片' : '下載這張';
      $('.av-ba').innerHTML = isV(x) ? '<span>影片 ' + len(x.dur) + (x.hint ? '・程式先收起來：' + esc(x.hint) : '') + '</span>' : x.edited && x.bfid ? '<button data-v="1">修圖前</button><button data-v="0">修圖後</button><button data-v="2">並排</button>' : '<span>' + (!x.edited ? (x.chk === 1 ? '檢查過，這張不用修' : x.chk === 0 ? '還沒輪到修圖，會自動補上' : '這張沒有修圖') : o.canDownload ? '已修圖，修圖前的版本還沒上傳' : '') + '</span>';
      const a = Math.max(0, idx - 14), f = $('.av-f'); f.querySelectorAll('img').forEach((q) => TH.pic.stop(q)); f.innerHTML = list.slice(a, idx + 15).map((q, k) => '<button data-g="' + (a + k) + '"' + (a + k === idx ? ' class="cur" aria-current="true"' : '') + ' aria-label="第 ' + (a + k + 1) + ' 張"><img alt="" data-k="' + (a + k) + '"></button>').join(''); if (fio) fio.disconnect(); fio = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { fio.unobserve(e.target); TH.pic.load(e.target, list[+e.target.dataset.k].fid, 160); } }), { root: f, rootMargin: '0px 80px' }); f.querySelectorAll('img').forEach((q) => fio.observe(q));
      const c = f.querySelector('.cur'); f.scrollLeft = c.offsetLeft + c.offsetWidth / 2 - f.clientWidth / 2; setMode(mode);
    }
    /* 從相簿收起來／放回去：按了留在這張，可以馬上反悔；關掉後照片牆才更新 */
    function hideBtn() { const b = $('.av-hd'), x = list[idx]; if (!b) return; b.innerHTML = TH.icon(x.hide ? 'eye' : 'trash-2', 20) + (x.hide ? '放回' : '移除'); b.setAttribute('aria-label', x.hide ? '放回相簿' : '從相簿移除'); el.classList.toggle('hid', !!x.hide); }
    async function toggleHide() {
      const x = list[idx], v = !x.hide, b = $('.av-hd'); b.disabled = true;
      try { await TH.api('album.hide', { nas: 1, folder: o.album, id: x.id, hide: v }); x.hide = v; delete x.hint; moved = true; TH.toast(v ? '從相簿移除了，原檔還在 NAS' : '放回相簿了'); } catch (e) { TH.toast(e.message); }
      b.disabled = false; if (list[idx] === x) hideBtn();
    }
    /* 誰拍的、照片裡有誰；可以編輯的人點一下改這張的名單 */
    function src() {
      const x = list[idx], w = x.who || [], ed = o.folder && o.canEdit && !isV(x) && x.nf != null;
      const short = ed || w.length;   // 有人物名字時，其他字縮短，名字才放得下
      if (o.canDownload) $('.av-dl').lastChild.textContent = short ? '下載' : isV(x) ? '下載影片' : '下載這張';
      $('.av-src').innerHTML = '<span class="av-by">' + esc(x.src) + (short ? '' : ' 拍的') + '</span>' + (ed ? '<button class="av-who">' + TH.icon('user', 16) + '<span>' + esc(w.length ? w.join('、') : '加人物') + '</span></button>' : w.length ? '<span class="av-who">' + TH.icon('user', 16) + '<span>' + esc(w.join('、')) + '</span></span>' : '');
      const b = $('button.av-who'); if (b) b.onclick = () => TH.faces.fix(o.folder, x, () => { if (list[idx] === x) src(); });
    }
    const go = (i, smooth) => { if (i < 0 || i >= list.length) return; z = { s: 1, x: 0, y: 0 }; setZ(); fill(i); S.scrollTo({ left: i * S.clientWidth, behavior: smooth ? 'smooth' : 'instant' }); if (!smooth) settle(i); };
    const settle = (i) => { if (i === idx && wrap()) return; stopPlay(); if (wrap()) { z = { s: 1, x: 0, y: 0 }; setZ(); } idx = i; show(); };
    S.addEventListener('scroll', () => { if (closed || z.s > 1) return; const i = Math.round(S.scrollLeft / S.clientWidth); if (i !== idx && list[i]) settle(i); }, { passive: true });
    function close() { if (closed) return; closed = true; removeEventListener('keydown', key, true); removeEventListener('popstate', pop); removeEventListener('resize', rs); pages.forEach((p) => p.firstChild && TH.pic.stop(p.firstChild.firstChild)); el.remove(); document.body.style.overflow = ''; if (o.onClose) o.onClose(idx, moved); }
    /* 手機的「上一頁」手勢＝關掉大圖，不離開相簿 */
    const pop = () => close(), quit = () => { if (history.state && history.state.av) history.back(); else close(); };
    history.pushState({ av: 1 }, ''); addEventListener('popstate', pop);
    const key = (e) => { if (!document.getElementById('sheet').hidden) return; const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (k) { e.preventDefault(); go(idx + k); } else if (e.key === 'Escape') { e.stopPropagation(); quit(); } };
    addEventListener('keydown', key, true); const rs = () => { S.scrollLeft = idx * S.clientWidth; }; addEventListener('resize', rs);
    /* 手勢：點一下藏按鈕、點兩下放大、兩指放大、放大後拖曳、往下滑關閉 */
    let g0 = null, tap = 0, th = 0;
    const zoomAt = (s, cx, cy, b) => { const k = s / b.s, x0 = cx - innerWidth / 2, y0 = cy - innerHeight / 2; z = { s, x: x0 - (x0 - b.x) * k, y: y0 - (y0 - b.y) * k }; };
    const tapped = (x, y, hit) => { clearTimeout(th); if (hit && hit.closest && hit.closest('.av-play')) return play(); if (isV(list[idx])) { tap = 0; el.classList.toggle('bare'); return; } if (Date.now() - tap < 280) { tap = 0; if (z.s > 1) z.s = 1; else zoomAt(2.5, x, y, z); setZ(true); } else { tap = Date.now(); th = setTimeout(() => { el.classList.toggle('bare'); }, 290); } };
    S.addEventListener('touchstart', (e) => { const t = e.touches; if (t.length === 2) { g0 = { p: dist(e), m: mid(e), z: { ...z } }; S.classList.add('lock'); } else if (t.length === 1) g0 = { x: t[0].clientX, y: t[0].clientY, z: { ...z }, at: Date.now(), l: S.scrollLeft }; }, { passive: true });
    S.addEventListener('touchmove', (e) => {
      if (!g0) return; const t = e.touches;
      if (t.length === 2 && g0.p) { e.preventDefault(); const m = mid(e); zoomAt(Math.max(0.8, Math.min(6, g0.z.s * dist(e) / g0.p)), g0.m[0], g0.m[1], g0.z); z.x += m[0] - g0.m[0]; z.y += m[1] - g0.m[1]; g0.mv = 1; const w = wrap(); if (z.s < 1.02) { w.classList.remove('mv'); w.style.transform = 'scale(' + z.s + ')'; } else setZ(); return; }
      if (t.length !== 1 || g0.p) return; const dx = t[0].clientX - g0.x, dy = t[0].clientY - g0.y; if (Math.abs(dx) + Math.abs(dy) > 8) g0.mv = 1;
      if (z.s > 1) { e.preventDefault(); z.x = g0.z.x + dx; z.y = g0.z.y + dy; setZ(); return; }
      if (g0.dn || (dy > 12 && dy > Math.abs(dx) * 1.4 && Math.abs(S.scrollLeft - g0.l) < 4)) { g0.dn = dy; if (e.cancelable) e.preventDefault(); const w = wrap(); w.classList.remove('mv'); w.style.transform = 'translate(' + dx + 'px,' + Math.max(0, dy) + 'px) scale(' + Math.max(0.6, 1 - dy / 900) + ')'; el.style.setProperty('--o', Math.max(0, 1 - dy / 350)); }
    }, { passive: false });
    S.addEventListener('touchend', (e) => {
      if (!g0 || e.touches.length) { if (g0 && g0.p) { g0 = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, z: { ...z }, mv: 1, l: S.scrollLeft } : null; } return; }
      const g = g0; g0 = null; if (g.dn > 90) return quit(); if (g.dn) { el.style.setProperty('--o', 1); z.s = 1; setZ(true); return; }
      if (g.p || z.s < 1) { setZ(true); return; }
      if (!g.mv && Date.now() - g.at < 300) { e.preventDefault(); tapped(e.changedTouches[0].clientX, e.changedTouches[0].clientY, e.target); }
    });
    S.addEventListener('touchcancel', () => { g0 = null; el.style.setProperty('--o', 1); setZ(true); });
    S.addEventListener('click', (e) => tapped(e.clientX, e.clientY, e.target)); el.addEventListener('gesturestart', (e) => e.preventDefault());
    S.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); zoomAt(Math.max(1, Math.min(6, z.s * Math.exp(-e.deltaY / 200))), e.clientX, e.clientY, z); setZ(); }, { passive: false });
    $('.av-x').onclick = quit; if ($('.av-hd')) $('.av-hd').onclick = toggleHide; if (o.canDownload) $('.av-dl').onclick = () => { const x = list[idx]; if (isV(x)) open(TH.photoIsNas(x.vid) ? url(x.vid) + '?dl=1' : 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(x.vid), '_blank', 'noopener'); else P.download([x]); };
    $('.av-ba').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) setMode(+b.dataset.v); };
    $('.av-f').onclick = (e) => { const b = e.target.closest('[data-g]'); if (b) go(+b.dataset.g); };
    fill(idx); S.scrollLeft = idx * S.clientWidth; show(); el.focus({ preventScroll: true });
  };
})();
