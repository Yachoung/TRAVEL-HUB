/* 啟動：畫底部分頁、註冊離線程式、第一次同步 */
(function () {
  'use strict';
  TH.t0 = performance.now();   // 開啟時間，在「我」頁按版本號看
  const IC = { trips: 'luggage', explore: 'compass', watch: 'trending-up', album: 'image', me: 'user' };
  document.getElementById('tabs').innerHTML = TH.modules.filter((m) => m.tab).map((m) =>
    '<a href="#/' + m.id + '" data-id="' + m.id + '"><span class="ic" aria-hidden="true">' + (IC[m.id] ? TH.icon(IC[m.id], 23) : m.icon) + '</span>' + TH.esc(m.tab) + '</a>').join('');
  document.getElementById('tabs').addEventListener('click', () => { TH.from = ''; });
  /* 沒網路時按導航：Google 地圖連不上，先問（使用者 2026-12-27）。有些人在 Google 地圖存了離線區域，所以不擋死 */
  document.addEventListener('click', (e) => { const a = !navigator.onLine && e.target.closest && e.target.closest('a[href*="google.com/maps/dir"]'); if (a && !confirm('現在沒有網路，Google 地圖可能不能導航。\n\n可以在 App 的地圖按右上角箭頭，看自己在哪裡。\n\n還是要打開 Google 地圖嗎？')) { e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener('hashchange', () => { if (!document.getElementById('sheet').hidden) TH.sheet.close(); TH.render(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.getElementById('sheet').hidden) TH.sheet.dismiss(); });
  document.getElementById('share').onclick = () => TH.share({ title: '旅遊整合', text: '旅遊整合 App：行程、口袋名單、便宜機票', url: TH.appUrl() });
  /* App 放著過了半夜：回來時重畫，倒數和取消期限才會對 */
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; TH.sync.soon(); if (TH._day !== new Date().toDateString() && document.getElementById('sheet').hidden) TH.render(); });
  /* 首頁畫好就存一份，下次打開先顯示（index.html） */
  const home = () => /^(#\/?(trips\/?)?)?$/.test(location.hash), view = document.getElementById('view');
  const snap = () => {
    if (!home() || view.dataset.snap || !view.querySelector('.home')) return;
    try { const h = view.innerHTML.replace(/src="blob:[^"]*"/g, 'src="data:image/gif;base64,R0lGODlhAQABAAAAACw="'); if (h.length < 1e6) localStorage.setItem('th-home', JSON.stringify({ h, t: document.getElementById('tabs').innerHTML, n: document.getElementById('title').textContent })); else localStorage.removeItem('th-home'); } catch (e) { /* 存不了就照舊 */ }
  };
  let sT; new MutationObserver(() => { clearTimeout(sT); sT = setTimeout(snap, 700); }).observe(view, { childList: true });
  /* 家人改過的素材名稱和用法：畫面出來前先套用，同步到新的也套用 */
  const arts = async () => { try { window.TH_ART.apply(await TH.docs.list('art')); } catch (e) { /* 讀不到就用原本的 */ } };
  TH.events.on('sync.pulled', (l) => { if ((l || []).some((d) => d.kind === 'art')) arts(); });
  arts().then(() => TH.render()).then(() => { TH.t1 = performance.now(); const t = window.TH_TAP && home() && view.querySelector(window.TH_TAP); window.TH_TAP = ''; if (t) t.click(); });
  TH.sync.status();
  TH.sync.soon();
  setTimeout(() => TH.extras.hours(), 6000);   // 快出發的旅程：自動重查營業時間
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const hadCtrl = !!navigator.serviceWorker.controller;
    let reloaded = false;
    /* 新版離線程式裝好後自動重新整理一次，不用使用者手動關掉再開 */
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadCtrl || reloaded) return;
      reloaded = true;
      /* 正在填表單就等關掉再換新版，填到一半的內容才不會不見 */
      const go = () => { if (document.getElementById('sheet').hidden) location.reload(); else setTimeout(go, 1500); };
      go();
    });
    navigator.serviceWorker.register('sw.js').then((r) => {
      /* 手機上的 App 常常只是從背景叫回來，不會重新載入：回來時也檢查新版（最多 10 分鐘一次） */
      let last = Date.now();
      document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 6e5) { last = Date.now(); r.update().catch(() => {}); } });
      return r.update();
    }).catch((e) => console.warn('離線功能註冊失敗', e));
  }
})();
