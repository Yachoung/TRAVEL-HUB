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
        '<span><b>' + money(x.pp) + '</b> ›</span></a>' +
        '<div style="text-align:right;margin:-2px 0 8px"><button class="btn small" data-cf="' + esc(c.code) + '|' + x.out + '|' + x.ret + '|' + n + '">🔍 確認真實價格・找賣家</button></div>').join('') +
        '<p class="small muted" style="margin:8px 0 0">點日期會開 Google Flights；按「確認真實價格」會在 App 裡查真實航班和各網站售價（每天最多 20 次）。</p></div>';
    }
    return h + '</div>';
  }


  /* ---------- 確認真實價格：去程航班 → 回程 → 各網站售價 ---------- */
  const hm = (t) => String(t || '').slice(11, 16);
  const dur = (m) => Math.floor(m / 60) + ' 小時' + (m % 60 ? ' ' + (m % 60) + ' 分' : '');
  const segTxt = (o) => o.segs.map((g) => esc(g.airline) + ' ' + esc(g.no) + '・' + hm(g.dep) + ' → ' + hm(g.arr)).join('<br>');
  function openBooking(sel) {
    if (!sel.url) return;
    if (!sel.post) { window.open(sel.url, '_blank'); return; }
    const f = document.createElement('form'); f.method = 'POST'; f.action = sel.url; f.target = '_blank';
    sel.post.split('&').forEach((kv) => { const i = kv.indexOf('='), inp = document.createElement('input'); inp.type = 'hidden';
      inp.name = decodeURIComponent(kv.slice(0, i).replace(/\+/g, ' ')); inp.value = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); f.appendChild(inp); });
    document.body.appendChild(f); f.submit(); f.remove();
  }
  async function confirm(code, out, ret, adults) {
    const city = (F.cities.find((c) => c.code === code) || {}).name || code;
    const card = TH.sheet.open('<h3>' + esc(city) + '・' + md(out) + ' → ' + md(ret) + '・' + adults + ' 人</h3><div id="cf" class="muted">查詢真實航班中…（約 5～10 秒）</div>');
    const box = TH.$('#cf', card);
    const left = (u) => u ? '<p class="small muted">今天還能確認 ' + Math.max(0, u.max - u.used) + ' 次。</p>' : '';
    try {
      const r = await TH.api('flights.confirmOut', { code, out, ret, adults });
      if (!r.outs.length) { box.innerHTML = '<p>Google 上沒有查到這天的航班。</p>' + (r.gfUrl ? '<a class="btn sec" href="' + esc(r.gfUrl) + '" target="_blank" rel="noopener">開 Google Flights 看看</a>' : ''); return; }
      const lv = { low: '偏低 👍', typical: '一般', high: '偏高' }[r.insights.level] || '';
      box.className = '';
      box.innerHTML = (lv ? '<p>Google 判斷這個價格：<b>' + lv + '</b>' + (r.insights.typical ? '（常見 ' + money(r.insights.typical[0]) + '–' + money(r.insights.typical[1]) + '）' : '') + '</p>' : '') +
        '<p class="small">選一班去程，再查回程和賣家：</p>' +
        r.outs.map((o, i) => '<button class="opt" data-o="' + i + '" style="width:100%;text-align:left"><span class="small">' + segTxt(o) + '<br><span class="muted">' + dur(o.dur) + '</span></span><span><b>' + money(o.pp) + '</b><br><span class="small muted">每人・來回</span></span></button>').join('') +
        '<p class="small muted">來回總價／人數＝每人價，不含托運行李。</p>' + left(r.usage);
      box.querySelectorAll('[data-o]').forEach((b) => (b.onclick = () => book(box, { code, out, ret, adults, dt: r.outs[+b.dataset.o].dt })));
    } catch (e) { box.className = ''; box.innerHTML = '<p>查詢失敗：' + esc(e.message) + '</p>'; }
  }
  async function book(box, q) {
    box.className = 'muted'; box.textContent = '查回程和各網站售價中…';
    try {
      const r = await TH.api('flights.confirmBook', q);
      box.className = '';
      let h = '';
      if (r.rets && r.rets.length) h += '<p class="small">回程（自動選最便宜的一班）：<br>' + segTxt(r.rets[0]) + '</p>';
      if (!r.sellers.length) h += '<p>' + esc(r.note || '沒有查到賣家') + '</p>';
      else h += '<h4 style="margin:10px 0 6px">在哪裡買</h4>' + r.sellers.map((x, i) => '<div class="card" style="padding:10px 12px"><div class="row"><div class="grow"><b>' + esc(x.seller) + '</b>' + (x.part ? ' <span class="badge norm">' + x.part + '</span>' : '') +
        (x.title ? '<br><span class="small muted">' + esc(x.title) + '</span>' : '') + (x.ext.length ? '<br><span class="small muted">' + x.ext.slice(0, 3).map(esc).join('・') + '</span>' : '') + '</div>' +
        '<div style="text-align:right"><b>' + (x.pp ? money(x.pp) : '—') + '</b><br><span class="small muted">每人</span></div></div>' +
        (x.url ? '<button class="btn small" data-b="' + i + '" style="margin-top:6px">前往購買 ›</button>' : x.phone ? '<div class="small">電話訂位：' + esc(x.phone) + '</div>' : '') + '</div>').join('') +
        '<p class="small muted">按「前往購買」會開啟該網站，付款請自己在網站上確認。價格可能隨時變動。</p>';
      if (r.gfUrl) h += '<a class="btn sec small" href="' + esc(r.gfUrl) + '" target="_blank" rel="noopener">在 Google Flights 開啟</a>';
      box.innerHTML = h + (r.usage ? '<p class="small muted">今天還能確認 ' + Math.max(0, r.usage.max - r.usage.used) + ' 次。</p>' : '');
      box.querySelectorAll('[data-b]').forEach((b) => (b.onclick = () => openBooking(r.sellers[+b.dataset.b])));
    } catch (e) { box.className = ''; box.innerHTML = '<p>查詢失敗：' + esc(e.message) + '</p>'; }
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
      const cf = e.target.closest('[data-cf]');
      if (cf) { const p = cf.dataset.cf.split('|'); confirm(p[0], p[1], p[2], +p[3]); return; }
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
