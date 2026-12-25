/* 沒有 NAS 的家人上傳旅行照片：App → 雲端暫存 → 家裡 NAS 每天來拿、整理、修圖 → 進相簿後清掉雲端那份。
 * 檔案切成 8 MB 一段傳，中途斷掉重選同一批會接著傳；傳過的自動跳過。
 */
(function () {
  'use strict';
  const PART = 8 * 1024 * 1024, MAX = 400 * 1024 * 1024, OK = /\.(jpe?g|heic|heif|png|mov|mp4|m4v)$/i;
  const hex = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const b64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(new Error('讀不到檔案')); r.readAsDataURL(blob); });
  const mb = (n) => (n < 1048576 ? '1 MB 以內' : Math.round(n / 1048576) + ' MB');

  /** 傳一個檔案。同一個人、同一個檔案編號固定，所以重傳不會變兩份 */
  async function send(f, folder, me, ac, tick) {
    const n = Math.max(1, Math.ceil(f.size / PART)), first = await f.slice(0, PART).arrayBuffer();
    const id = (await hex(new TextEncoder().encode([me, f.name, f.size, await hex(first)].join('|')))).slice(0, 32);
    for (let i = 0; i < n; i++) {
      const part = f.slice(i * PART, (i + 1) * PART), sha = await hex(await part.arrayBuffer()), data = await b64(part); let r;
      for (let k = 0; ; k++) {
        if (ac.stop) throw new Error('stop');
        try { r = await TH.api('up.part', { id, name: f.name, size: f.size, mtime: f.lastModified || 0, folder, n, i, sha, data }); break; } catch (e) {
          if (k >= 2 || !(e instanceof TypeError || /Load failed|Failed to fetch|NetworkError/i.test(e.message))) throw e;
          await new Promise((s) => setTimeout(s, 2000 * (k + 1)));
        }
      }
      tick(Math.min(f.size, (i + 1) * PART));
      if (r.status !== 'part') return i === 0 && n > 1 ? 'had' : r.status === 'ready' ? 'new' : 'had';
    }
    return 'new';
  }

  const state = (m) => [m.ready ? m.ready + ' 個等家裡的 NAS 來拿，整理後會出現在相簿' : '', m.wait ? m.wait + ' 個還沒進相簿：' + (m.notes || []).join('；') : '', m.done ? '已整理 ' + m.done + ' 個' : ''].filter(Boolean);
  const list = (m) => state(m).map((t) => '<div>' + TH.esc(t) + '</div>').join('');

  function open(o) { // o：{ folder, name }，從相簿首頁打開時沒有
    o = o || {}; const ac = { stop: false }; let busy = false;
    const card = TH.sheet.open('<div class="title">上傳旅行照片</div><div class="muted small fn-d" style="margin:4px 0 14px">' + (o.name ? '會放進「' + TH.esc(o.name) + '」。' : '') + '照片會照拍攝日期自動放進那一趟，每天早上 7:30 整理、修圖，之後就會出現在相簿。</div>' +
      '<label class="btn block up-pick">' + '選照片和影片<input type="file" id="up_f" multiple accept="image/*,video/*"></label>' +
      '<div id="up_p" hidden><div id="up_t" role="status" style="margin-bottom:10px"></div><div class="dl-bar"><i></i></div><button class="btn sec block" id="up_no" style="margin-top:12px">停止上傳</button></div>' +
      '<div class="muted small up-s" id="up_s" style="margin-top:14px"></div>', null, { onClose() { if (busy && !confirm('照片還在上傳，要停止嗎？已經傳好的會保留。')) return false; ac.stop = true; } });
    const q = (s) => card.querySelector(s), stat = async () => { try { const m = await TH.api('up.mine'); if (q('#up_s')) q('#up_s').innerHTML = list(m); } catch (e) { /* 看不到進度不影響上傳 */ } };
    stat();
    q('#up_no').onclick = () => { ac.stop = true; q('#up_t').textContent = '停止中…'; };
    q('#up_f').onchange = async (e) => {
      const all = [...e.target.files], fs = all.filter((f) => OK.test(f.name) && f.size && f.size <= MAX), skip = all.length - fs.length; e.target.value = ''; if (!all.length) return;
      if (!fs.length) return TH.toast('這些檔案不能上傳：只收照片和影片，一個最多 400 MB');
      const s = await TH.settings.all(), me = s.personId || s.memberId || 'own', sum = fs.reduce((a, f) => a + f.size, 0); let at = 0, ok = 0, had = 0, bad = [], why = ''; busy = true; ac.stop = false;
      q('.up-pick').hidden = true; q('#up_p').hidden = false; q('#up_no').hidden = false;
      const lock = navigator.wakeLock ? await navigator.wakeLock.request('screen').catch(() => null) : null;   // 上傳中螢幕不要自己關掉
      for (let i = 0; i < fs.length && !ac.stop; i++) {
        const f = fs[i], show = (d) => { q('#up_t').textContent = '上傳中 ' + (i + 1) + '／' + fs.length + '（' + mb(at + d) + '／' + mb(sum) + '）。請先不要離開這個畫面'; q('.dl-bar i').style.width = ((at + d) / sum) * 100 + '%'; };
        show(0);
        try { (await send(f, o.folder || '', me, ac, show)) === 'had' ? had++ : ok++; } catch (err) { if (ac.stop) break; bad.push(f.name); why = err.message; if (/權杖|權限|邀請碼|空間|quota|storage/i.test(why)) break; }
        at += f.size;
      }
      if (lock) lock.release().catch(() => {});
      busy = false; if (!q('#up_p')) return;
      const left = fs.length - ok - had - bad.length;
      q('#up_t').textContent = [ok ? '傳好 ' + ok + ' 個' : '', had ? had + ' 個之前傳過' : '', bad.length ? bad.length + ' 個失敗（' + why + '）' : '', left ? '還有 ' + left + ' 個沒傳' : '', skip ? skip + ' 個不能上傳（不是照片影片，或超過 400 MB）' : ''].filter(Boolean).join('，') + '。' + (bad.length || left ? '再選一次同一批，會接著傳。' : '');
      q('#up_no').hidden = true; q('.up-pick').hidden = false; q('.up-pick').firstChild.textContent = '再選其他照片'; stat();
    };
  }
  TH.upload = { open, state };
})();
