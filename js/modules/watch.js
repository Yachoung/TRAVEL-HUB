/* 模組：價格追蹤（機票、住宿）
 * 小旅行：每週一自動掃描高雄、台南直飛的航線（後端 flights.cities 讀機票雷達的紀錄），可以整個關掉。
 * 找目的地：想到才查一次，可以轉機，避開中國、香港、澳門；先看高雄，差很多才建議桃園（規則在 js/lib/fares.js）。
 */
(function () {
  'use strict';
  const { esc } = TH;
  const LV = { rare: '一年一遇', good: '便宜', norm: '一般' };
  const ORDER = { rare: 0, good: 1, norm: 2 };
  const R = window.TH_FARE, P = window.TH_AIR, ic = TH.icon;
  let F = null, open = '', err = '', mode = '', flt = { from: '', ct: '' }, Q = null, FS = null, MK = null;
  /* 機票價格一週才變一次：先顯示手機裡上次的，背景再問後端（使用者 2026-12-29：開資料要等很久）。
   * old：1＝手機裡的、還沒問到新的；2＝問不到，還是上次的；0＝最新。edits：問的途中改過航線，就不用問到的蓋掉 */
  let old = 0, edits = 0, asking = null;
  const keepF = () => TH.meta.set('fare:cities', F).catch(() => {}), edited = () => { edits++; keepF(); };
  function ask() {
    const n = edits;
    return (asking = asking || TH.api('flights.cities').then((r) => { if (!F || n === edits) { F = r; keepF(); } old = 0; err = ''; }, (e) => { if (F) old = 2; else err = e.message; }).then(() => { asking = null; }));
  }
  const mkt = (to) => (MK ? MK.list.find((x) => String(to).split(',').includes(x.code)) : null);
  const keyOf = (c) => (c.from || 'KHH') + '>' + c.code;

  const money = (n) => 'NT$ ' + Math.round(n).toLocaleString('en-US');
  const md = (s) => { const a = String(s).split('-'); return Number(a[1]) + '/' + Number(a[2]); };
  const trip = (o) => md(o.out) + ' (' + o.outDow + ') → ' + md(o.ret) + ' (' + o.retDow + ')';
  const days = (o) => Math.round((new Date(o.ret + 'T00:00:00') - new Date(o.out + 'T00:00:00')) / 864e5) + 1;
  const gf = (c, o, n) => 'https://www.google.com/travel/flights?hl=zh-TW&curr=TWD&q=' +
    encodeURIComponent('Flights from ' + (c.from || 'KHH') + ' to ' + c.code + ' on ' + o.out + ' returning ' + o.ret + ' nonstop ' + n + ' adults');

  function bar(c, v) {
    const span = (c.max - c.min) || 1, p = (x) => Math.max(0, Math.min(100, ((x - c.min) / span) * 100));
    return '<div class="bar"><i style="left:' + p(c.typLo) + '%;width:' + (p(c.typHi) - p(c.typLo)) + '%"></i>' +
      '<b class="' + (v < c.typLo ? 'lo' : '') + '" style="left:calc(' + p(v) + '% - 7px)"></b></div>';
  }

  function cityCard(c, radarUrl) {
    const o = c.best;
    const n = o.adults || 2;
    let h = '<div class="card tap flt" data-c="' + esc(keyOf(c)) + '">' +
      '<div class="row"><div class="grow"><span class="title">' + esc(c.name) + '</span> <span class="muted small">' + esc(P.HOME[c.from || 'KHH']) + '出發</span></div>' +
      '<span class="badge ' + c.level + '">' + LV[c.level] + '</span></div>' +
      '<div class="row" style="margin-top:4px"><span class="grow small">' + trip(o) + '・玩 ' + days(o) + ' 天</span><span class="best">' + money(o.pp) + '</span></div>' +
      bar(c, o.pp) +
      '<div class="row small muted"><span class="grow">每人・不含行李・直飛' + (c.dow && !/[六日]/.test(c.dow) ? '・平日出發' : '') + '</span><span>這次常見 ' + Math.round(c.typLo).toLocaleString() + '–' + Math.round(c.typHi).toLocaleString() + '</span></div>';
    if (open === keyOf(c)) {
      h += '<div style="margin-top:8px">' + c.opts.map((x) =>
        '<a class="opt" href="' + esc(gf(c, x, n)) + '" target="_blank" rel="noopener"><span><b>' + trip(x) + '</b><br><span class="small muted">玩 ' + days(x) + ' 天・' + n + ' 人共 ' + money(x.total) + '</span></span>' +
        '<span><b>' + money(x.pp) + '</b> ›</span></a>' +
        '<div style="text-align:right;margin:-2px 0 8px"><button class="btn small" data-cf="' + esc(keyOf(c)) + '|' + x.out + '|' + x.ret + '|' + n + '">查真的票價、去哪裡買</button></div>').join('') +
        '<p class="small muted" style="margin:8px 0 0">上面的價格是參考價，不一定買得到。按「查真的票價」會查到實際航班，再直接打開賣票的網站（每次用 1～3 次查價次數）。</p></div>';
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
  async function confirm(key, out, ret, adults) {
    const [from, code] = key.split('>'), city = (F.cities.find((c) => keyOf(c) === key) || {}).name || code;
    const card = TH.sheet.open('<h3>' + esc(city) + '・' + md(out) + ' → ' + md(ret) + '・' + adults + ' 人</h3><div id="cf" class="muted">查詢真實航班中…（約 5～10 秒）</div>');
    const box = TH.$('#cf', card);
    const left = (u) => u ? '<p class="small muted">今天還能確認 ' + Math.max(0, u.max - u.used) + ' 次。</p>' : '';
    try {
      const r = await TH.api('flights.confirmOut', { from, code, out, ret, adults });
      if (!r.outs.length) { box.innerHTML = '<p>Google 上沒有查到這天的航班。</p>' + (r.gfUrl ? '<a class="btn sec" href="' + esc(r.gfUrl) + '" target="_blank" rel="noopener">開 Google Flights 看看</a>' : ''); return; }
      const lv = { low: '偏低 👍', typical: '一般', high: '偏高' }[r.insights.level] || '';
      box.className = '';
      box.innerHTML = (lv ? '<p>Google 判斷這個價格：<b>' + lv + '</b>' + (r.insights.typical ? '（常見 ' + money(r.insights.typical[0]) + '–' + money(r.insights.typical[1]) + '）' : '') + '</p>' : '') +
        '<p class="small">選一班去程，再查回程和賣家：</p>' +
        r.outs.map((o, i) => '<button class="opt" data-o="' + i + '" style="width:100%;text-align:left"><span class="small">' + segTxt(o) + '<br><span class="muted">' + dur(o.dur) + '</span></span><span><b>' + money(o.pp) + '</b><br><span class="small muted">每人・來回</span></span></button>').join('') +
        '<p class="small muted">來回總價／人數＝每人價，不含托運行李。</p>' + left(r.usage);
      box.querySelectorAll('[data-o]').forEach((b) => (b.onclick = () => book(box, { from, code, out, ret, adults, dt: r.outs[+b.dataset.o].dt })));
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
    if (!mode) mode = (await TH.meta.get('fare:mode')) || 'trip';
    const tabs = '<div class="v2 fare"><div class="vseg" style="grid-template-columns:repeat(3,1fr)">' + [['trip', '小旅行', '直飛機票'], ['find', '找目的地', '可轉機'], ['hotel', '飯店', '房價和候選']].map((x) => '<button data-md="' + x[0] + '" aria-pressed="' + (mode === x[0]) + '"><b>' + x[1] + '</b><small>' + x[2] + '</small></button>').join('') + '</div></div>';
    const tabBind = () => view.querySelectorAll('[data-md]').forEach((b) => (b.onclick = () => { mode = b.dataset.md; TH.meta.set('fare:mode', mode); render(view); }));
    if (mode === 'hotel' && s.backendUrl) return TH.hotels.tab(view, tabs, tabBind);
    if (mode === 'find' && s.backendUrl) return find(view, s, tabs, tabBind);
    let h = tabs;
    if (s.backendUrl && !F && !err) { F = await TH.meta.get('fare:cities', null); if (F) old = 1; }
    if (!s.backendUrl) {
      h += '<div class="card"><div class="muted">要先到「我 › 雲端同步」設定後端，這裡才會直接顯示各城市的價格。</div></div>';
    } else if (!F && !err) {
      h += '<div class="card"><div class="muted">讀取價格中…</div></div>';
      view.innerHTML = h; tabBind();
      await ask(); return render(view);
    } else if (err) {
      h += '<div class="card"><div>讀不到價格</div><div class="small muted">' + esc(err) + '</div><button class="btn sec small" id="w_retry" style="margin-top:8px">重試</button></div>';
    } else {
      const on = F.cities.filter((c) => c.enabled), wk = !F.set || F.set.weekly !== false, froms = [...new Set(on.map((c) => c.from || 'KHH'))], land = (c) => (P.of(c.code) || {}).country || '其他', lands = [...new Set(on.map(land))];
      if (!froms.includes(flt.from)) flt.from = ''; if (!lands.includes(flt.ct)) flt.ct = '';
      const ok = (c) => (!flt.from || (c.from || 'KHH') === flt.from) && (!flt.ct || land(c) === flt.ct), ed = s.role !== 'viewer';
      const list = on.filter((c) => c.best && ok(c))
        .sort((a, b) => (ORDER[a.level] - ORDER[b.level]) || (a.best.pp / a.median - b.best.pp / b.median));
      const chip = (k, v, t) => '<button data-f="' + k + '" data-v="' + esc(v) + '" aria-pressed="' + (flt[k] === v) + '">' + esc(t) + '</button>';
      h += '<div class="v2 fare"><div class="vcard pad btw"><span class="grow"><b>每週自動追蹤</b><small>' + (wk ? '每週一更新 ' + on.length + ' 條航線，一個月約用 ' + R.month(on.length) + ' 次' : '暫停中，次數留給飯店和「找目的地」') + '</small></span><button class="sw" id="w_sw" role="switch" aria-checked="' + wk + '" aria-label="每週自動追蹤"' + (ed ? '' : ' disabled') + '><i></i></button></div>' +
        (froms.length > 1 ? '<div class="vchips">' + chip('from', '', '全部出發地') + froms.map((x) => chip('from', x, P.HOME[x] || x)).join('') + '</div>' : '') + (lands.length > 1 ? '<div class="vchips">' + chip('ct', '', '全部國家') + lands.map((x) => chip('ct', x, x)).join('') + '</div>' : '') +
        (ed ? '<button class="vbtn soft" id="w_mng">' + ic('sliders-horizontal', 20) + '管理航線（' + on.length + ' / ' + (F.max || R.MAX) + '）</button>' : '') + '</div>';
      h += '<div class="row small muted" style="margin:0 2px 8px"><span class="grow">最近更新 ' + esc((F.updated || '').slice(5, 16)) + (old === 1 ? '，正在看有沒有新的…' : old === 2 ? '。連不上，先看上次的' : '') + '</span><button class="btn sec small" id="w_reload">重新整理</button></div>';
      h += list.length ? list.map((c) => cityCard(c, s.radarUrl)).join('') : '<div class="card muted">還沒有價格資料。</div>';
      const none = on.filter((c) => !c.best && ok(c)).map((c) => (P.HOME[c.from || 'KHH']) + '－' + c.name);
      if (none.length) h += '<p class="small muted">還沒有價格（剛加入，或這段期間沒有直飛）：' + none.map(esc).join('、') + '</p>';
      h += '<p class="small muted">這裡都是 Google 的參考價，點開城市按「查真的票價」才是買得到的價格。「一年一遇」要累積 4 週以上的紀錄才會出現。</p>';
    }
    view.innerHTML = h; tabBind();
    view.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { flt[b.dataset.f] = b.dataset.v; render(view); }));
    const sw = TH.$('#w_sw', view), mg = TH.$('#w_mng', view); if (mg) mg.onclick = () => manage(() => render(view));
    if (sw) sw.onclick = async () => { const to = sw.getAttribute('aria-checked') !== 'true'; sw.disabled = true; try { F.set = await TH.api('fares.set', { set: { weekly: to } }); edited(); TH.toast(to ? '打開了，下週一開始更新' : '關閉了。之前的價格還看得到', 3000); } catch (e) { TH.toast('沒有成功：' + e.message, 3500); } render(view); };
    view.querySelectorAll('[data-c]').forEach((el) => (el.onclick = (e) => {
      if (e.target.closest('a')) return;
      const cf = e.target.closest('[data-cf]');
      if (cf) { const p = cf.dataset.cf.split('|'); confirm(p[0], p[1], p[2], +p[3]); return; }
      open = open === el.dataset.c ? '' : el.dataset.c; render(view);
    }));
    const rl = TH.$('#w_reload', view); if (rl) rl.onclick = () => { old = 1; render(view); };
    const rt = TH.$('#w_retry', view); if (rt) rt.onclick = () => { err = ''; F = null; render(view); };
    if (old === 1 && !asking) ask().then(async () => { if (mode !== 'trip' || !location.hash.startsWith('#/watch')) return; const y = scrollY; await render(view); scrollTo(0, y); });
  }

  /* ---------- 管理航線 ---------- */
  function manage(done) {
    const c = TH.sheet.open('<div class="v2 fare" id="mng"></div>', null, { onClose: () => setTimeout(done, 0) }), box = TH.$('#mng', c), N = { from: 'TNN', q: '', on: false };
    const land = (x) => (P.of(x.code) || {}).country || '其他', lands = () => [...new Set(F.cities.map(land))].map((n) => { const l = F.cities.filter((x) => land(x) === n); return [n, l.filter((x) => x.enabled).length, l.length]; }).sort((a, b) => b[2] - a[2]);
    const save = async (a, b, api) => { if (b) b.disabled = true; try { const r = await TH.api(api || 'fares.route', a); r.routes.forEach((x) => { const o = F.cities.find((q) => keyOf(q) === x.from + '>' + x.code); if (o) Object.assign(o, { enabled: x.on, days: x.days, dow: x.dow }); else F.cities.push({ name: x.name, code: x.code, from: x.from, days: x.days, dow: x.dow, enabled: x.on, opts: [] }); }); edited(); draw(); return true; } catch (e) { TH.toast(e.message, 3500); draw(); return false; } };
    const how = (x) => (x.dow ? '週' + x.dow + '去，' + x.days.split(',').join('、') + ' 天後回（沒有週末航班）' : x.days === '8' ? '週六去，下週日回' : '週末去，' + x.days.split(',').join('、') + ' 天後回');
    const draw = () => {
      const on = F.cities.filter((x) => x.enabled).length, max = F.max || R.MAX, l = F.cities.slice().sort((a, b) => (b.enabled - a.enabled) || keyOf(a).localeCompare(keyOf(b)));
      box.innerHTML = '<h1 class="serif">管理航線</h1><p class="cap">最多 ' + max + ' 條，現在 ' + on + ' 條。每條一個月約用 4 次查價次數。</p>' + (lands().length > 1 ? '<h2 class="sec">整個國家一起開關</h2><div class="vcard rows">' + lands().map(([n, a, b]) => '<div class="ti"><span class="grow"><b>' + esc(n) + '</b><small>' + (a ? '追蹤 ' + a + ' 條' : '已暫停') + '，共 ' + b + ' 條</small></span><button class="sw" role="switch" data-ld="' + esc(n) + '" aria-checked="' + !!a + '" aria-label="' + esc(n) + '"><i></i></button></div>').join('') + '</div><h2 class="sec">每一條航線</h2>' : '') + '<div class="vcard rows">' + l.map((x) => '<div class="ti"><span class="grow"><b>' + esc(P.HOME[x.from || 'KHH']) + ' → ' + esc(x.name) + '</b><small>' + esc(how(x)) + '</small></span><button class="sw" role="switch" data-rt="' + esc(keyOf(x)) + '" aria-checked="' + !!x.enabled + '" aria-label="' + esc(x.name) + '"><i></i></button></div>').join('') + '</div>' +
        (N.on ? '<div class="vcard pad"><h2 class="sec">加一條直飛航線</h2><div class="vchips">' + ['TNN', 'KHH'].map((k) => '<button data-nf="' + k + '" aria-pressed="' + (N.from === k) + '">' + P.HOME[k] + '出發</button>').join('') + '</div><input type="search" id="n_q" placeholder="輸入城市或國家，例如 曼谷" value="' + esc(N.q) + '"><div class="vchips" id="n_l"></div></div>' : '<button class="vbtn main" id="n_add">' + ic('plus', 20) + '加一條航線</button>');
      box.querySelectorAll('[data-rt]').forEach((b) => (b.onclick = () => { const x = F.cities.find((q) => keyOf(q) === b.dataset.rt); save({ from: x.from || 'KHH', code: x.code, on: !x.enabled }, b); }));
      box.querySelectorAll('[data-ld]').forEach((b) => (b.onclick = () => { const n = b.dataset.ld, on = b.getAttribute('aria-checked') !== 'true'; save({ land: n, codes: F.cities.filter((x) => land(x) === n).map((x) => x.code), on }, b, 'fares.land').then((ok) => ok && TH.toast(on ? '「' + n + '」打開了' : '「' + n + '」暫停了，之後再打開會回到原本那幾條', 3000)); }));
      const ad = TH.$('#n_add', box); if (ad) ad.onclick = () => { N.on = true; draw(); };
      box.querySelectorAll('[data-nf]').forEach((b) => (b.onclick = () => { N.from = b.dataset.nf; draw(); }));
      const q = TH.$('#n_q', box), hits = () => { const f = P.find(N.q).slice(0, 12); TH.$('#n_l', box).innerHTML = f.map((x) => '<button data-to="' + x.code.split(',')[0] + '" data-nm="' + esc(x.name) + '">' + esc(x.name) + ' <small>' + esc(x.country) + '</small></button>').join('') || (N.q ? '<p class="cap">找不到。中國、香港、澳門不列</p>' : ''); box.querySelectorAll('[data-to]').forEach((b) => (b.onclick = async () => { if (await save({ from: N.from, code: b.dataset.to, name: b.dataset.nm, days: '7', on: true }, b)) { N.on = false; N.q = ''; draw(); TH.toast('加好了，下週一開始有價格', 3000); } })); };
      if (q) { q.oninput = () => { N.q = q.value; hits(); }; hits(); }
    };
    draw();
  }

  /* ---------- 找目的地：想到才查 ---------- */
  const plus = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10), wd = (iso) => '日一二三四五六'[new Date(iso + 'T00:00:00').getDay()];
  const STOP = [[1, '直飛'], [2, '最多轉 1 次'], [3, '最多轉 2 次']];
  async function find(view, s, tabs, tabBind) {
    if (!Q) { const sv = await TH.meta.get('fare:q'), t = TH.dd.today(); Q = Object.assign({ from: ['KHH'], ct: '2', land: '', to: '', out: plus(t, 90), ret: plus(t, 104), adults: 2, stops: 2 }, sv); if (Q.out < t) { Q.out = plus(t, 90); Q.ret = plus(t, 104); } Q.r = null; }
    const here = () => mode === 'find' && location.hash.startsWith('#/watch'), set = Object.assign({}, R.SET, (F || {}).set, FS), ap = P.of(Q.to);
    const keep = () => { const { r, busy, ...o } = Q; TH.meta.set('fare:q', o); }, chip = (k, v, t, on) => '<button data-q="' + k + '" data-v="' + esc(v) + '" aria-pressed="' + on + '">' + t + '</button>';
    const cost = 1, left = Q.quota && Q.quota.left != null ? Q.quota.left - Q.quota.keep : null;
    view.innerHTML = tabs + '<div class="v2 fare"><section class="vcard pad fq"><h2 class="sec">去哪裡</h2><div class="vchips">' + P.CT.map((c) => chip('ct', c[0], c[1], Q.ct === c[0])).join('') + '</div><div class="vchips">' + (Q.land ? chip('land', Q.land, esc(Q.land), true) + '<button id="q_ct">換國家</button>' : P.countries(Q.ct).map((n) => chip('land', n, esc(n), false)).join('')) + '</div>' +
      (Q.land && P.D[Q.land] ? '<span class="cap">城市</span><div class="vchips">' + P.D[Q.land].l.map((x) => chip('to', x.code, esc(x.name), Q.to === x.code)).join('') + '</div>' : '') +
      '<h2 class="sec">從哪裡出發</h2><div class="vchips">' + ['KHH', 'TNN'].map((k) => chip('from', k, P.HOME[k], Q.from.includes(k))).join('') + '</div><p class="cap">先看高雄、台南。沒有合適的，或想知道差多少，再按一下比桃園。</p>' +
      '<div class="grid2"><label class="f"><span>出發</span><input type="date" id="q_out" min="' + TH.dd.today() + '" value="' + Q.out + '"></label><label class="f"><span>回來</span><input type="date" id="q_ret" min="' + Q.out + '" value="' + Q.ret + '"></label></div>' +
      '<div class="btw"><span><b>人數</b></span><span class="stp2"><button data-n="-1" aria-label="少一人">−</button><b>' + Q.adults + '</b><button data-n="1" aria-label="多一人">＋</button></span></div>' +
      '<div class="vchips">' + STOP.map((x) => chip('stops', x[0], x[1], Q.stops === x[0])).join('') + '</div>' +
      '<button class="lnb" id="q_set">' + ic('shield-check', 20) + '<span class="grow">不在這些地方轉機：' + esc(set.avoid.map((k) => R.AVOID[k][0]).join('；')) + '</span>' + ic('chevron-right', 18) + '</button>' +
      '<button class="vbtn main" id="q_go"' + (ap && !Q.busy ? '' : ' disabled') + '>' + (Q.busy ? '查詢中，大約 10 秒' : ap ? '查' + esc(ap.name) + '（用 ' + cost + ' 次）' : '先選城市') + '</button><p class="cap mid" id="q_left">' + (left == null ? '' : '這個月還能查 ' + Math.max(0, left) + ' 次') + '</p></section><div id="q_r"></div><div id="q_m"></div></div>';
    tabBind(); const again = () => { keep(); find(view, s, tabs, tabBind); };
    view.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => { const k = b.dataset.q, v = b.dataset.v; Q.r = null; if (k === 'ct') { Q.ct = v; Q.land = ''; Q.to = ''; } else if (k === 'land') { Q.land = v; Q.to = P.D[v].l.length === 1 ? P.D[v].l[0].code : ''; } else if (k === 'from') { const h = Q.from.includes(v) ? Q.from.filter((x) => x !== v) : Q.from.concat(v); if (!h.length) return TH.toast('至少留一個出發地'); Q.from = h; } else if (k === 'stops') Q.stops = +v; else Q[k] = v; again(); }));
    const cg = TH.$('#q_ct', view); if (cg) cg.onclick = () => { Q.land = ''; Q.to = ''; Q.r = null; again(); };
    view.querySelectorAll('[data-n]').forEach((b) => (b.onclick = () => { Q.adults = Math.max(1, Math.min(9, Q.adults + +b.dataset.n)); Q.r = null; again(); }));
    TH.$('#q_out', view).onchange = (e) => { const d = Math.max(1, Math.round((Date.parse(Q.ret) - Date.parse(Q.out)) / 864e5)); if (!e.target.value) return; Q.out = e.target.value; Q.ret = plus(Q.out, d); Q.r = null; again(); };
    TH.$('#q_ret', view).onchange = (e) => { if (!e.target.value || e.target.value <= Q.out) { TH.toast('回來要比出發晚'); return again(); } Q.ret = e.target.value; Q.r = null; again(); };
    TH.$('#q_set', view).onclick = () => rules(set, () => { Q.r = null; again(); }, s.role !== 'viewer');
    TH.$('#q_go', view).onclick = () => run('home');
    const args = (from) => ({ from, to: Q.to, out: Q.out, ret: Q.ret, adults: Q.adults, stops: Q.stops, ban: R.banned(set).join(',') });
    async function run(which) {
      if (!navigator.onLine) return TH.toast('現在沒有網路'); Q.busy = which; if (which === 'home') { Q.r = null; find(view, s, tabs, tabBind); } else results();
      const a = args(which === 'home' ? Q.from : ['TPE']); let r; try { r = await TH.api('fares.search', a); r.outs = r.outs.filter((o) => R.clean(o, set)); r.outs.forEach((o) => o.lay.forEach((l) => (l.name = (P.of(l.id) || {}).name || l.name || l.id))); } catch (e) { r = { err: e.message, outs: [] }; }
      Q.busy = ''; Q.r = Object.assign(which === 'home' ? {} : Q.r, { [which]: r, [which + 'Q']: a }); if (r.left != null && Q.quota) Q.quota.left = r.left;
      if (here()) { await find(view, s, tabs, tabBind); const el = TH.$('#q_r', view); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }
    function results() {
      const el = TH.$('#q_r', view), r = Q.r; if (!el || !r) return; const H = r.home || { outs: [] }, T = r.tpe, city = (ap || {}).name || Q.to;
      if (H.err) { el.innerHTML = '<div class="vcard pad"><p><b>沒有查到</b></p><p class="cap">' + esc(H.err) + '</p></div>'; return; }
      const v = R.advise(H.outs, T && !T.err ? T.outs : null, set), best = R.cheap(v.pick === 'TPE' ? T.outs : H.outs), vs = best && R.versus(best.pp, mkt(Q.to), Q.out), one = (o, k, i) => { const w = R.warn(o), a = o.segs[0], z = o.segs[o.segs.length - 1], d = Math.round((Date.parse(z.arr.slice(0, 10)) - Date.parse(a.dep.slice(0, 10))) / 864e5); return '<div class="vcard pad fo"><div class="btw"><span class="grow"><b>' + hm(a.dep) + ' → ' + hm(z.arr) + (d > 0 ? '<sup>+' + d + '</sup>' : '') + '</b><small>' + esc((P.HOME[a.from] || a.from) + ' → ' + city) + '，去程 ' + dur(o.dur) + '</small><small>' + (o.lay.length ? '轉 ' + o.lay.length + ' 次：' + o.lay.map((l) => esc((P.of(l.id) || {}).name || l.name || l.id) + ' 等 ' + dur(l.dur)).join('、') : '直飛') + '</small><small>' + esc([...new Set(o.segs.map((g) => g.airline))].join('、')) + '</small></span><span class="gp2">' + money(o.pp) + '<small>每人來回</small></span></div>' + (w.length ? '<p class="note amber sm">' + w.map(esc).join('<br>') + '</p>' : '') + '<button class="vbtn soft" data-bk="' + k + i + '">看回程和哪裡買（用 2 次）</button></div>'; };
      const sec = (t, k, l) => (l.length ? '<h2 class="sec">' + t + '</h2>' + l.slice(0, 5).map((o, i) => one(o, k, i)).join('') : ''), hs = sec((Q.from.map((x) => P.HOME[x]).join('、')) + '出發', 'h', H.outs), ts = T && !T.err ? sec('桃園出發', 't', T.outs) : '';
      el.innerHTML = '<section class="vcard pad fv ' + v.level + '"><span class="cap">' + esc(city) + '，' + md(Q.out) + '（' + wd(Q.out) + '）→ ' + md(Q.ret) + '（' + wd(Q.ret) + '），' + Q.adults + ' 人</span><h2>' + (v.pick === 'TPE' ? '建議看桃園' : v.pick ? '選高雄' + (Q.from.includes('TNN') ? '、台南' : '') : '沒有符合的') + '</h2><p>' + esc(v.text) + '</p>' + (vs ? '<p class="fmk ' + vs.level + '">' + esc(vs.text) + '</p>' : '') + (T ? (T.err ? '<p class="cap">桃園沒查到：' + esc(T.err) + '</p>' : '') : '<button class="vbtn soft" id="q_tpe"' + (Q.busy ? ' disabled' : '') + '>' + (Q.busy ? '查詢中，大約 10 秒' : '比一下桃園（再用 1 次）') + '</button>') + '</section>' + (v.pick === 'TPE' ? ts + hs : hs + ts) + '<p class="cap">價格是 Google Flights 現在的，不含托運行李，買之前以購買網站為準。便宜的常常要自己扣掉行李費再比。</p>';
      const t = TH.$('#q_tpe', el); if (t) t.onclick = () => run('tpe');
      el.querySelectorAll('[data-bk]').forEach((b) => (b.onclick = () => { const k = b.dataset.bk[0] === 'h' ? 'home' : 'tpe', o = Q.r[k].outs[+b.dataset.bk.slice(1)], card = TH.sheet.open('<h3>' + esc(city) + '，' + md(Q.out) + ' → ' + md(Q.ret) + '</h3><div id="cf"></div>'); book(TH.$('#cf', card), { q: Q.r[k + 'Q'], adults: Q.adults, dt: o.dt }); }));
    }
    results(); board();
    /* 市場行情：每天自動查一個，約一個月輪一遍。按一個就帶入上面的查詢 */
    function board() {
      const el = TH.$('#q_m', view); if (!el || !MK) return; const l = MK.list.map((x) => Object.assign({ p: P.of(x.code) }, x)).filter((x) => x.p && P.D[x.p.country].ct === Q.ct).sort((a, b) => a.mid - b.mid), on = MK.set.market !== false, n = (x) => Math.round(x).toLocaleString('en-US'), ed = s.role !== 'viewer';
      el.innerHTML = '<h2 class="sec">市場行情</h2><div class="vcard pad btw"><span class="grow"><b>每天查一個目的地</b><small>' + (on ? '高雄出發、最多轉 1 次，歐洲、美加、澳紐共 ' + MK.all.length + ' 個，約一個月輪一遍。次數不夠時會自己停' : '已關閉') + '</small></span><button class="sw" role="switch" id="m_sw" aria-checked="' + on + '" aria-label="市場行情"' + (ed ? '' : ' disabled') + '><i></i></button></div>' +
        (l.length ? '<div class="vcard rows">' + l.map((x) => '<button class="tk" data-mk="' + x.code + '"><span class="grow"><b>' + esc(x.p.name) + '</b><small>' + esc(x.p.country) + '，玩 ' + x.days + ' 天，' + md(x.at) + ' 查的</small></span><span class="gp2">' + n(x.p25) + '–' + n(x.p75) + '<small>最低 ' + n(x.min) + '</small></span></button>').join('') + '</div><p class="cap">每人來回，不含行李。低於左邊的數字算便宜。已排除中國、香港、卡達、阿提哈德等航空公司，阿聯酋（杜拜轉機）有算進來。</p>' : '<p class="cap">' + esc((P.CT.find((c) => c[0] === Q.ct) || [])[1]) + '還沒有資料' + (on ? '，會慢慢補上' : '') + '</p>');
      el.querySelectorAll('[data-mk]').forEach((b) => (b.onclick = () => { const p = P.of(b.dataset.mk); Q.land = p.country; Q.to = p.code; Q.r = null; again(); scrollTo(0, 0); }));
      const w = TH.$('#m_sw', el); if (w) w.onclick = async () => { w.disabled = true; try { MK.set = FS = await TH.api('fares.set', { set: { market: !on } }); } catch (e) { TH.toast('沒有成功：' + e.message, 3500); } board(); };
    }
    if (!MK) TH.api('fares.market').then((r) => { MK = r; if (here()) { board(); if (!Q.busy) results(); } }).catch(() => {});
    if (!F || old === 1) ask().then(() => { if (F && !old && here() && !Q.busy) find(view, s, tabs, tabBind); });   // 避開哪裡轉機要用最新的
    if (!Q.quota) { Q.quota = { left: null, keep: 0 }; TH.api('fares.quota').then((q) => { Q.quota = q; const el = TH.$('#q_left', view); if (el && q.left != null) el.textContent = '這個月還能查 ' + Math.max(0, q.left - q.keep) + ' 次' + (q.keep ? '（另外留 ' + q.keep + ' 次給每週追蹤，關掉就能用）' : ''); }).catch(() => {}); }
  }
  /** 找票的標準：價差、交通費、避開哪裡轉機 */
  function rules(set, done, ed) {
    const S = { avoid: set.avoid.slice() }, inp = (id, t, v) => '<label class="f"><span>' + t + '</span><input type="number" inputmode="numeric" id="' + id + '" value="' + v + '"' + (ed ? '' : ' disabled') + '></label>', c = TH.sheet.open('<div class="v2 fare"><h1 class="serif">找票的標準</h1><div class="vcard rows">' + Object.keys(R.AVOID).map((k) => '<div class="ti"><span class="grow"><b>不在' + esc(R.AVOID[k][0].replace(/（.*/, '')) + '轉機</b><small>' + (k === 'CN' ? '固定避開' : esc((/（(.*)）/.exec(R.AVOID[k][0]) || [])[1] || '')) + '</small></span><button class="sw" role="switch" data-av="' + k + '" aria-checked="' + S.avoid.includes(k) + '"' + (k === 'CN' || !ed ? ' disabled' : '') + ' aria-label="' + esc(R.AVOID[k][0]) + '"><i></i></button></div>').join('') + '</div>' +
      inp('r_w', '桃園每人省多少才提醒我', set.gapWarn) + inp('r_g', '桃園每人省多少才建議改桃園', set.gapGo) + inp('r_c', '去桃園的交通費（每人來回）', set.ground) + '<p class="cap">比價時會先扣掉交通費。</p>' + (ed ? '<button class="vbtn main" id="r_ok">儲存</button>' : '') + '</div>');
    c.querySelectorAll('[data-av]').forEach((b) => (b.onclick = () => { const k = b.dataset.av, on = !S.avoid.includes(k); S.avoid = on ? S.avoid.concat(k) : S.avoid.filter((x) => x !== k); b.setAttribute('aria-checked', on); }));
    const ok = TH.$('#r_ok', c); if (ok) ok.onclick = async () => { ok.disabled = true; try { const r = await TH.api('fares.set', { set: { avoid: S.avoid, gapWarn: TH.$('#r_w', c).value, gapGo: TH.$('#r_g', c).value, ground: TH.$('#r_c', c).value } }); FS = r; if (F) F.set = r; TH.sheet.close(); done(); } catch (e) { ok.disabled = false; TH.toast('沒有成功：' + e.message, 3500); } };
  }

  TH.register({ id: 'watch', title: '價格追蹤', tab: '追蹤', icon: '✈️', render });
})();
