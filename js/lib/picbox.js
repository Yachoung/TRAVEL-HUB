/* 照片暫存：小圖、中圖存在這支裝置，下次打開不用重抓。
 * 2026-12-29 從 Cache Storage 搬到 IndexedDB：iPhone 的 Cache Storage 每張照片一個檔案，每次重開 App 要把全部檔案翻一遍才拿得到第一張，
 * 存到上萬張就變成整片空白等很久（使用者回報；同核心的 WebKit 實測 15,000 張：打開 1.5 秒、列清單 4 秒 → 0.005 秒、0.09 秒）。
 * 跟旅程資料分開一個資料庫，照片再多也不影響旅程。內容用 ArrayBuffer 存（存 Blob 的話又會變成一張一個檔案）。 */
(function () {
  const TH = (window.TH = window.TH || {}), OLD = 'th-photos', DONE = 'th-picbox-moved';
  let dbp = null, old = null, oldAt = 0, oldGone = false, moving = null, tell = null;
  const db = () => (dbp = dbp || new Promise((ok, no) => {
    const r = indexedDB.open('th-pics', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('p').createIndex('a', 'a'); r.result.createObjectStore('x'); };
    r.onsuccess = () => { const d = r.result; d.onclose = () => { dbp = null; }; d.onversionchange = () => { d.close(); dbp = null; }; ok(d); };
    r.onerror = () => { dbp = null; no(r.error); };
  }));
  /* Safari 放在背景會自己關掉連線：重連再試一次 */
  async function tx(s, mode, fn, again) {
    try {
      const d = await db();
      return await new Promise((ok, no) => { const t = d.transaction(s, mode), q = fn(t.objectStore(s)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error || (q && q.error) || new Error('照片暫存失敗')); });
    } catch (e) { if (again || (e && /Quota/i.test(e.name))) throw e; dbp = null; return tx(s, mode, fn, true); }
  }
  /* 手機從背景回來後，舊的讀取偶爾永遠不回應：超過時間就放掉重來 */
  const lim = (p, sec) => { let t; return Promise.race([p, new Promise((r, no) => { t = setTimeout(() => no(new Error('手機沒有回應')), sec * 1000); })]).finally(() => clearTimeout(t)); };
  const N = (k) => new URL(k).href, later = (ms) => new Promise((r) => setTimeout(r, ms, null));
  const done = () => { oldGone = true; old = null; try { localStorage.setItem(DONE, '1'); } catch (e) { /* 存不了就下次再看一次 */ } };
  /* 舊的暫存還在嗎（搬完就沒有了） */
  async function oldBox() {
    if (oldGone) return null; if (old) return old;
    try { if (localStorage.getItem(DONE)) { oldGone = true; return null; } } catch (e) { /* 不能用就照查 */ }
    old = (async () => { if (!window.caches || !(await caches.has(OLD))) { done(); return null; } return caches.open(OLD); })().catch(() => null);
    return old;
  }
  const fromOld = async (k) => { const c = await oldBox(), r = c && (await c.match(k)); return r ? { b: await r.blob(), at: +r.headers.get('x-at') || 0 } : null; };
  const rec = async (b, at) => ({ d: await b.arrayBuffer(), t: b.type, a: at || Date.now() });
  const B = TH.picBox = {
    async get(key) {
      const k = N(key); let r = null; try { r = await tx('p', 'readonly', (s) => s.get(k)); } catch (e) { /* 讀不到就當作沒有 */ }
      if (r) return { b: new Blob([r.d], { type: r.t }), at: r.a };
      if (oldGone) return null; oldAt = oldAt || Date.now();
      let slow = false; const h = await Promise.race([fromOld(k).catch(() => null), later(Math.max(1500, oldAt + 4000 - Date.now())).then(() => { slow = true; return null; })]);   // 舊的翻太久就先跟 NAS 要
      if (h && !slow) rec(h.b, h.at).then((v) => tx('p', 'readwrite', (s) => s.put(v, k))).catch(() => {});
      return h;
    },
    async put(key, b) { const v = await rec(b); await tx('p', 'readwrite', (s) => s.put(v, N(key))); },
    async del(key) { const k = N(key); await tx('p', 'readwrite', (s) => s.delete(k)); if (!oldGone) { const c = await oldBox(); if (c) await c.delete(k); } },
    async urls() { return new Set(await tx('p', 'readonly', (s) => s.getAllKeys())); },
    async clear() { await tx('p', 'readwrite', (s) => s.clear()); await tx('x', 'readwrite', (s) => s.clear()); if (window.caches) await caches.delete(OLD); done(); },
    /* 超過上限就從最舊的開始丟 */
    async trim(lim) {
      const ks = [...(await B.urls())];
      for (const [t, max, cut] of lim) {
        const n = ks.filter((k) => k.startsWith('https://photo.local' + t)).length; let left = n > max ? n - max + cut : 0; if (!left) continue;
        await tx('p', 'readwrite', (s) => { s.index('a').openKeyCursor().onsuccess = (e) => { const c = e.target.result; if (!c || !left) return; if (c.primaryKey.startsWith('https://photo.local' + t)) { s.delete(c.primaryKey); left--; } c.continue(); }; });
      }
    },
    /* 把舊暫存裡的照片搬過來，不重新下載。清單先記下來，中途關掉 App 下次接著搬；全部搬完才刪舊的。
     * 舊的還在的時候，每次開 App 都要等手機把它翻完（9,000 張：同核心 WebKit 實測拿到網頁 0.1 秒變 1 秒，使用者的 iPhone 白畫面 7 秒），所以要儘快搬完：
     * 只搬小圖；中圖、以前 NAS 還沒做小圖時存進來的大圖（一張 0.5～1 MB）不搬，要看時再抓。從最近存的開始搬。 */
    moving: () => !!moving,
    move(say) {
      if (say) tell = say;
      return (moving = moving || (async () => {
        const c = await lim(oldBox(), 180); if (!c) return true;
        let l = await tx('x', 'readonly', (s) => s.get('todo')); if (!l) { l = (await lim(c.keys(), 300)).map((k) => k.url); await tx('x', 'readwrite', (s) => s.put(l, 'todo')); }
        l = l.filter((k) => k.includes('photo.local/s/'));
        const have = await B.urls(), todo = l.filter((k) => !have.has(k)).reverse(), moved = []; let n = l.length - todo.length, lost = 0; const show = () => tell && tell(n, l.length); show();
        let lock = null; try { lock = todo.length > 200 && navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; } catch (e) { /* 不能讓螢幕亮著就算了 */ }
        try {
          for (let i = 0; i < todo.length; i += 40) {
            while (document.hidden) await later(1000); if (oldGone) return true;
            const part = todo.slice(i, i + 40), v = (await lim(Promise.all(part.map(async (k) => { const r = await c.match(k); if (!r) { lost++; return null; } return /webp/.test(r.headers.get('Content-Type') || '') ? [k, await rec(await r.blob(), +r.headers.get('x-at'))] : null; })), 40)).filter(Boolean);
            const save = () => tx('p', 'readwrite', (s) => { v.forEach(([k, x]) => s.put(x, k)); });
            try { await save(); } catch (e) { if (!/Quota/i.test(e.name)) throw e; for (const k of moved.splice(0)) await c.delete(k); await save(); }   // 空間不夠放兩份：先刪掉搬好的再繼續
            moved.push(...part); n += part.length; show();
            await later(0);
          }
        } finally { if (lock) lock.release().catch(() => {}); }
        if (oldGone) return true; if (lost > 100 && lost > todo.length / 2) throw new Error('舊照片讀不到');   // 手機一時讀不到，不可以當成搬完就刪
        await caches.delete(OLD); done(); await tx('x', 'readwrite', (s) => s.clear()); return true;
      })().catch((e) => { B.why = String((e && (e.message || e.name)) || e); old = null; return false; }).then((r) => { moving = null; return r; }));
    },
  };
})();
