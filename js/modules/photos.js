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

  /* ---------- 下載：先準備（可取消），再交給手機的分享面板「儲存影像」，一次最多 10 張 ---------- */
  P.download = function (list) {
    const nv = list.filter(isV).length; list = list.filter((x) => !isV(x));
    if (nv) TH.toast(list.length ? '影片不在這次下載裡，請打開影片單獨下載' : '影片請打開後，按右下角下載');
    if (!list.length) return;
    const ac = new AbortController(); let files = [], miss = 0, at = 0;
    const card = TH.sheet.open('<div class="title">下載 ' + list.length + ' 張照片</div><div class="muted small" id="dl_t" style="margin:6px 0 12px" role="status">準備中…</div><div class="dl-bar"><i></i></div>' +
      '<button class="btn block" id="dl_ok" hidden></button><button class="btn sec block" id="dl_no" style="margin-top:10px">取消下載</button>', null, { onClose() { ac.abort(); } });
    const q = (s) => card.querySelector(s), end = () => { ac.abort(); TH.sheet.close(); };
    q('#dl_no').onclick = end;
    const step = () => {
      const part = files.slice(at, at + 10), n = Math.ceil(files.length / 10);
      q('#dl_t').textContent = (miss ? miss + ' 張下載失敗。' : '') + (n > 1 ? '一次最多存 10 張，還有 ' + (files.length - at) + ' 張。' : '準備好了。');
      q('#dl_ok').hidden = false; q('#dl_ok').textContent = n > 1 ? '儲存第 ' + (at / 10 + 1) + '／' + n + ' 批' : '儲存';
      q('#dl_no').textContent = at ? '先不存了' : '取消下載';
      q('#dl_ok').onclick = async () => {
        if (navigator.canShare && navigator.canShare({ files: part })) { try { await navigator.share({ files: part }); } catch (e) { return; } }   // 在分享面板按取消：留在這裡，可以再按或關掉
        else part.forEach((f) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); });
        at += 10; if (at >= files.length) { end(); TH.toast('完成'); } else step();
      };
    };
    (async () => {
      for (let i = 0; i < list.length; i++) {
        if (ac.signal.aborted) return;
        q('#dl_t').textContent = '準備中 ' + (i + 1) + '／' + list.length; q('.dl-bar i').style.width = ((i + 1) / list.length) * 100 + '%';
        const x = list[i];
        try {
          const r = await fetch(url(x.fid), { signal: ac.signal }); if (!r.ok) throw new Error(r.status);
          files.push(new File([await r.blob()], (x.t ? x.t.slice(5, 19).replace(/[-T:]/g, '') : x.id) + '_' + x.src + '.jpg', { type: 'image/jpeg' }));
        } catch (e) { if (ac.signal.aborted) return; miss++; }
      }
      if (ac.signal.aborted) return;
      if (!files.length) { q('#dl_t').textContent = '下載失敗，請確認網路後再試一次。'; q('#dl_no').textContent = '關閉'; return; }
      step();
    })();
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
    const wait = new Map();   // 照片格 → 正在換的大圖
    const drop = (im) => { const n = wait.get(im); if (n) { n.onload = null; n.src = ''; wait.delete(im); im.dataset.w = 1; } if (im.hasAttribute('src') && !im.complete) { im.onerror = null; im.removeAttribute('src'); im.dataset.w = 0; } };
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return drop(e.target.firstChild);
      const im = e.target.firstChild, w = SIZE[cols]; if (+im.dataset.w >= w) return;
      const x = o.items[e.target.dataset.i]; im.dataset.w = w;
      if (!im.hasAttribute('src')) { let k = 0; im.onerror = () => { if (++k > 2) return TH.nasDown(x.fid); setTimeout(() => { if (im.isConnected && im.onerror) im.src = url(x.fid, SIZE[cols]) + (TH.photoIsNas(x.fid) ? '?r=' + k : ''); }, 1500 * k); }; im.src = url(x.fid, w); return; }   /* 家裡網路偶爾斷一下：先自己再試兩次 */
      const n = new Image(); wait.set(im, n); n.onload = () => { wait.delete(im); if (+im.dataset.w === w) im.src = n.src; }; n.onerror = () => wait.delete(im); n.src = url(x.fid, w);
    }), { rootMargin: '700px 0px' });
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
    function tick() { // 上面的日期時間、天數按鈕跟著捲動
      raf = 0; if (!box.isConnected) return removeEventListener('scroll', onScroll);
      const y = topY() + 24; let lo = 0, hi = tiles.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (tiles[m].getBoundingClientRect().bottom < y) lo = m + 1; else hi = m; }
      const x = tiles[lo] && o.items[tiles[lo].dataset.i]; if (!x) return;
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
    const here = location.hash, left = () => { if (location.hash !== here) stop(); };
    function stop() { io.disconnect(); tiles.forEach((t) => drop(t.firstChild)); removeEventListener('scroll', onScroll); removeEventListener('hashchange', left); document.body.classList.remove('pw-selecting'); }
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
    let z = { s: 1, x: 0, y: 0 }, mode = 0, closed = false, moved = false;
    const wrap = () => pages[idx].firstChild;
    function fill(i, big) {
      const p = pages[i]; if (!p || p.firstChild) return;
      p.innerHTML = '<div class="av-w"><img alt="' + esc(when(list[i])) + '" draggable="false"></div>'; const im = p.firstChild.firstChild;
      im.style.backgroundImage = 'url("' + url(list[i].fid, 400) + '")'; im.style.aspectRatio = (list[i].w || 4) + '/' + (list[i].h || 3); p.firstChild.style.setProperty('--r', (list[i].w || 4) / (list[i].h || 3));
      im.src = url(list[i].fid, 1600);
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
      const x = list[idx]; for (let i = idx - 1; i <= idx + 1; i++) fill(i); pages.forEach((p, i) => { if (p.firstChild && Math.abs(i - idx) > 3) p.innerHTML = ''; });
      pages.forEach((p, i) => { const b = i !== idx && p.querySelector('.av-b'); if (b) { b.classList.remove('on'); p.firstChild.classList.remove('cmp'); } });
      $('.av-t').innerHTML = '<b>' + esc(when(x)) + '</b>' + (x._place ? '<span>' + esc(x._place) + '</span>' : ''); $('.av-n').textContent = (idx + 1) + '／' + list.length; src(); hideBtn();
      if (o.canDownload) $('.av-dl').lastChild.textContent = isV(x) ? '下載影片' : '下載這張';
      $('.av-ba').innerHTML = isV(x) ? '<span>影片 ' + len(x.dur) + (x.hint ? '・程式先收起來：' + esc(x.hint) : '') + '</span>' : x.edited && x.bfid ? '<button data-v="1">修圖前</button><button data-v="0">修圖後</button><button data-v="2">並排</button>' : '<span>' + (!x.edited ? (x.chk === 1 ? '檢查過，這張不用修' : x.chk === 0 ? '還沒輪到修圖，會自動補上' : '這張沒有修圖') : o.canDownload ? '已修圖，修圖前的版本還沒上傳' : '') + '</span>';
      const a = Math.max(0, idx - 14), f = $('.av-f'); f.innerHTML = list.slice(a, idx + 15).map((q, k) => '<button data-g="' + (a + k) + '"' + (a + k === idx ? ' class="cur" aria-current="true"' : '') + ' aria-label="第 ' + (a + k + 1) + ' 張"><img alt="" src="' + url(q.fid, 160) + '"></button>').join('');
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
    function close() { if (closed) return; closed = true; removeEventListener('keydown', key, true); removeEventListener('popstate', pop); removeEventListener('resize', rs); el.remove(); document.body.style.overflow = ''; if (o.onClose) o.onClose(idx, moved); }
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
