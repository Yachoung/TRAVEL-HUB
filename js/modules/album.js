/* 模組：相簿。現在照片在 Google Drive（京阪 App 相簿），之後搬到 NAS 的 Immich。 */
(function () {
  'use strict';
  TH.register({
    id: 'album', title: '相簿', tab: '相簿', icon: '🖼️',
    async render(view) {
      const trips = await TH.docs.list('trip');
      view.innerHTML =
        '<div class="card"><div class="title">旅行相簿</div><div class="muted">每趟旅程的照片會依日期和景點自動分好。' +
        '現在先存在 Google Drive，買了 NAS 之後改用 Immich（人臉辨識、文字搜尋照片、世界地圖）。</div>' +
        '<div class="small" style="margin-top:6px;color:var(--sub)">開發中</div></div>' +
        (trips.length ? '<h2>旅程</h2>' + trips.map((t) => '<div class="card tap" data-id="' + TH.esc(t.id) + '"><b>' + TH.esc(t.data.name) + '</b><div class="muted small">' + TH.esc(t.data.start || '') + '</div></div>').join('') : '');
      view.querySelectorAll('[data-id]').forEach((c) => (c.onclick = () => TH.go('#/trips/' + c.dataset.id)));
    },
  });
})();
