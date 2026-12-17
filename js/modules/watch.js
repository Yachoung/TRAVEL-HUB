/* 模組：價格追蹤（機票、住宿）。機票雷達已在另一個 Apps Script 運作，這裡先連過去。 */
(function () {
  'use strict';
  const { esc } = TH;
  TH.register({
    id: 'watch', title: '價格追蹤', tab: '追蹤', icon: '✈️',
    async render(view) {
      const s = await TH.settings.all();
      view.innerHTML =
        '<h2>機票</h2><div class="card"><div class="title">便宜機票雷達</div>' +
        '<div class="muted">高雄出發、週末出發和回來，每週自動掃描 13 個日本航點。</div>' +
        (s.radarUrl ? '<div style="margin-top:10px"><a class="btn small" href="' + esc(s.radarUrl) + '" target="_blank" rel="noopener">打開機票雷達</a></div>'
          : '<div style="margin-top:10px"><a class="btn small sec" href="#/me">先到「我」貼上機票雷達網址</a></div>') +
        '<div class="small muted" style="margin-top:8px">之後會直接在這裡列出各城市最低價和「一年一遇」特價，不用跳頁。</div></div>' +
        '<h2>住宿</h2><div class="card"><div class="title">住宿價格追蹤</div>' +
        '<div class="muted">目標價格、開業或翻新 ' + esc(s.hotelYears) + ' 年內、離車站距離、一星差評重點、Airbnb。' +
        '訂好機票後，機票追蹤會自動切換成住宿追蹤，輪流使用額度。</div>' +
        '<div class="small" style="margin-top:6px;color:var(--sub)">開發中</div></div>';
    },
  });
})();
