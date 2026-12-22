/* 啟動：畫底部分頁、註冊離線程式、第一次同步 */
(function () {
  'use strict';
  const IC = { trips: 'luggage', explore: 'compass', watch: 'trending-up', album: 'image', me: 'user' };
  document.getElementById('tabs').innerHTML = TH.modules.filter((m) => m.tab).map((m) =>
    '<a href="#/' + m.id + '" data-id="' + m.id + '"><span class="ic" aria-hidden="true">' + (IC[m.id] ? TH.icon(IC[m.id], 23) : m.icon) + '</span>' + TH.esc(m.tab) + '</a>').join('');
  addEventListener('hashchange', () => { if (!document.getElementById('sheet').hidden) TH.sheet.close(); TH.render(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.getElementById('sheet').hidden) TH.sheet.dismiss(); });
  document.getElementById('share').onclick = () => TH.share({ title: '旅遊整合', text: '旅遊整合 App：行程、口袋名單、便宜機票', url: TH.appUrl() });
  /* App 放著過了半夜：回來時重畫，倒數和取消期限才會對 */
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; TH.sync.soon(); if (TH._day !== new Date().toDateString() && document.getElementById('sheet').hidden) TH.render(); });
  TH.render();
  TH.sync.status();
  TH.sync.soon();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const hadCtrl = !!navigator.serviceWorker.controller;
    let reloaded = false;
    /* 新版離線程式裝好後自動重新整理一次，不用使用者手動關掉再開 */
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadCtrl && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch((e) => console.warn('離線功能註冊失敗', e));
  }
})();
