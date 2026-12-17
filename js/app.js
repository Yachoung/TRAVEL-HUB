/* 啟動：畫底部分頁、註冊離線程式、第一次同步 */
(function () {
  'use strict';
  document.getElementById('tabs').innerHTML = TH.modules.map((m) =>
    '<a href="#/' + m.id + '" data-id="' + m.id + '"><span class="ic" aria-hidden="true">' + m.icon + '</span>' + TH.esc(m.tab) + '</a>').join('');
  addEventListener('hashchange', TH.render);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') TH.sheet.close(); });
  TH.render();
  TH.sync.status();
  TH.sync.soon();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('離線功能註冊失敗', e));
  }
})();
