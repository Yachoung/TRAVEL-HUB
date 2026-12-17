/* 模組：價格追蹤（機票、住宿）
 * 機票：後端 flights.cities 讀機票雷達的價格紀錄（雷達照常每週一自動掃描）。
 */
(function () {
  'use strict';
  const { esc } = TH;
  const LV = { rare: '一年一遇', good: '便宜', norm: '一般' };
  const ORDER = { rare: 0, good: 1, norm: 2 };
  let F = null, open = '', err = '';

  const money = (n) => 'NT$ ' + Math.round(n).toLocaleString('en-US');
  const md = (s) => { const a = String(s).split('-'); return Number(a[1]) + '/' + Number(a[2]); };
  const trip = (o) => md(o.out) + ' (' + o.outDow + ') → ' + md(o.ret) + ' (' + o.retDow + ')';
  const days = (o) => Math.round((new Date(o.ret + 'T00:00:00') - new Date(o.out + 'T00:00:00')) / 864e5) + 1;
  const gf = (c, o, n) => 'https://www.google.com/travel/flights?hl=zh-TW&curr=TWD&q=' +
    encodeURIComponent('Flights from KHH to ' + c.code + ' on ' + o.out + ' returning ' + o.ret + ' nonstop ' + n + ' adults');

  function bar(c, v) {
    const span = (c.max - c.min) || 1, p = (x) => Math.max(0, Math.min(100, ((x - c.min) / span) * 100));
    return '<div class="bar"><i style="left:' + p(c.typLo) + '%;width:' + (p(c.typHi) - p(c.typLo)) + '%"></i>' +
      '<b class="' + (v < c.typLo ? 'lo' : '') + '" style="left:calc(' + p(v) + '% - 7px)"></b></div>';
  }

  function cityCard(c, radarUrl) {
    const o = c.best;
    const n = o.adults || 2;
    let h = '<div class="card tap flt" data-c="' + esc(c.code) + '">' +
      '<div class="row"><div class="grow"><span class="title">' + esc(c.name) + '</span> <span class="muted small">' + esc(c.code) + '</span></div>' +
      '<span class="badge ' + c.level + '">' + LV[c.level] + '</span></div>' +
      '<div class="row" style="margin-top:4px"><span class="grow small">' + trip(o) + '・玩 ' + days(o) + ' 天</span><span class="best">' + money(o.pp) + '</span></div>' +
      bar(c, o.pp) +
      '<div class="row small muted"><span class="grow">每人・不含行李・直飛</span><span>這次常見 ' + Math.round(c.typLo).toLocaleString() + '–' + Math.round(c.typHi).toLocaleString() + '</span></div>';
    if (open === c.code) {
      h += '<div style="margin-top:8px">' + c.opts.map((x) =>
        '<a class="opt" href="' + esc(gf(c, x, n)) + '" target="_blank" rel="noopener"><span><b>' + trip(x) + '</b><br><span class="small muted">玩 ' + days(x) + ' 天・' + n + ' 人共 ' + money(x.total) + '</span></span>' +
        '<span><b>' + money(x.pp) + '</b> ›</span></a>').join('') +
        '<p class="small muted" style="margin:8px 0 0">點日期會開 Google Flights 選航班、看各網站售價。' +
        (radarUrl ? '要查真實航班和賣家，也可以用<a href="' + esc(radarUrl) + '" target="_blank" rel="noopener">機票雷達的「確認價格」</a>。' : '') + '</p></div>';
    }
    return h + '</div>';
  }

  async function render(view) {
    const s = await TH.settings.all();
    let h = '<h2>機票・高雄出發週末來回</h2>';
    if (!s.backendUrl) {
      h += '<div class="card"><div class="muted">要先到「我 › 雲端同步」設定後端，這裡才會直接顯示各城市的價格。</div></div>';
    } else if (!F && !err) {
      h += '<div class="card"><div class="muted">讀取價格中…</div></div>';
      view.innerHTML = h + hotelHTML(s);
      try { F = await TH.api('flights.cities'); } catch (e) { err = e.message; }
      return render(view);
    } else if (err) {
      h += '<div class="card"><div>讀不到價格</div><div class="small muted">' + esc(err) + '</div><button class="btn sec small" id="w_retry" style="margin-top:8px">重試</button></div>';
    } else {
      const list = F.cities.filter((c) => c.enabled && c.best)
        .sort((a, b) => (ORDER[a.level] - ORDER[b.level]) || (a.best.pp / a.median - b.best.pp / b.median));
      h += '<div class="row small muted" style="margin:0 2px 8px"><span class="grow">每週一自動更新・最近 ' + esc((F.updated || '').slice(5, 16)) + '</span><button class="btn sec small" id="w_reload">重新整理</button></div>';
      h += list.length ? list.map((c) => cityCard(c, s.radarUrl)).join('') : '<div class="card muted">還沒有價格資料。</div>';
      const none = F.cities.filter((c) => c.enabled && !c.best).map((c) => c.name);
      if (none.length) h += '<p class="small muted">這次沒查到週末來回的直飛：' + none.map(esc).join('、') + '</p>';
      h += '<p class="small muted">價格是 Google 價格日曆的參考價，實際以購買網站為準。「一年一遇」要累積 4 週以上的紀錄才會出現。</p>';
    }
    view.innerHTML = h + hotelHTML(s);
    view.querySelectorAll('[data-c]').forEach((el) => (el.onclick = (e) => {
      if (e.target.closest('a')) return;
      open = open === el.dataset.c ? '' : el.dataset.c; render(view);
    }));
    const rl = TH.$('#w_reload', view); if (rl) rl.onclick = () => { F = null; render(view); };
    const rt = TH.$('#w_retry', view); if (rt) rt.onclick = () => { err = ''; F = null; render(view); };
  }

  function hotelHTML(s) {
    return '<h2>住宿</h2><div class="card"><div class="title">住宿價格追蹤</div>' +
      '<div class="muted">目標價格、開業或翻新 ' + esc(s.hotelYears) + ' 年內、離車站距離、一星差評重點、Airbnb。' +
      '訂好機票後，機票追蹤會自動切換成住宿追蹤，輪流使用額度。</div>' +
      '<div class="small" style="margin-top:6px;color:var(--sub)">開發中</div></div>';
  }

  TH.register({ id: 'watch', title: '價格追蹤', tab: '追蹤', icon: '✈️', render });
})();
