/* 模組：每天自動收集。選好地區（或從旅程帶入）後，後端每天找餐廳、購物、景點，飯店記價格；出發當天自動停。
 * #/gather 清單、#/gather/編號[/eat|shop|sight|hotel]。店家資料是 Google 即時查的，不存在手機；按「想去」才會存成收藏。 */
(function () {
  'use strict';
  const { esc, icon } = TH, F = window.TH_FOOT, X = window.TH_TAX, T = (TH.gather = {});
  const KINDS = [['eat', '餐廳'], ['shop', '購物'], ['sight', '景點'], ['hotel', '飯店']], CONT = [['1', '亞洲'], ['2', '歐洲'], ['3', '美洲'], ['4', '大洋洲'], ['5', '非洲']];
  const MAX = 3;   // 同時收集的地區數，跟後端一樣（免費次數才夠）
  const split = (s) => String(s || '').split(/[、，,\/\s]+/).filter(Boolean), money = (n) => 'NT$' + Number(n).toLocaleString();
  const live = (d) => d.on !== false && (!d.start || d.start > TH.dd.today());
  const canEdit = async () => (await TH.settings.get('role')) !== 'viewer';
  const plus = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
  /** 旅程 → 收集設定：城市、日期、每段住宿的位置（飯店價格用） */
  async function fromTrip(t) {
    const d = t.data, st = (await TH.docs.list('stop', { trip: t.id })).filter((s) => s.data.day > 0 && s.data.lat != null && !/交通/.test(s.data.cat || '')), mid = (k) => st.map((s) => +s.data[k]).sort((a, b) => a - b)[st.length >> 1];
    const p = d.plan || {}, bs = (p.bases && p.bases.length ? p.bases : p.base ? [p.base] : []).filter((b) => b.lat != null).map((b) => ({ lat: b.lat, lng: b.lng, ci: d.start ? plus(d.start, (b.from || 1) - 1) : '', co: d.start && b.to ? plus(d.start, b.to) : d.end || '' }));
    return { name: TH.look.name(d.name)[0], country: d.country || '', areas: split(d.city).slice(0, 4), start: d.start || '', end: d.end || '', lat: st.length ? mid('lat') : bs.length ? bs[0].lat : null, lng: st.length ? mid('lng') : bs.length ? bs[0].lng : null, bases: bs };
  }
  async function start(data, trip) {
    const have = (await TH.docs.list('gather')).filter((g) => live(g.data)); if (have.length >= MAX) { TH.toast('同時最多收集 ' + MAX + ' 個地區，先停掉一個', 3500); return null; }
    if (data.lat == null && data.start && data.areas[0]) { try { const r = (await TH.geoSearch([data.areas[0], data.country].filter(Boolean).join(' ')))[0]; if (r) { data.lat = r.lat; data.lng = r.lng; } } catch (e) { /* 沒有位置：只是先不查飯店 */ } }
    const doc = await TH.docs.save('gather', Object.assign({ on: true }, data), { trip: trip || null });
    TH.go('#/gather/' + doc.id); return doc;
  }
  /** 旅程頁的入口：已經出發或回來的不顯示 */
  T.card = async function (t) {
    const d = t.data; if (d.stage === 'review' || (d.start && d.start <= TH.dd.today()) || !d.city || !(await TH.settings.get('backendUrl'))) return '';
    const g = (await TH.docs.list('gather', { trip: t.id }))[0], on = g && live(g.data); if (!g && !(await canEdit())) return '';
    return '<button class="vcard pad lnb gcard" data-gather="' + (g ? g.id : '') + '">' + icon('sparkles', 22) + '<span class="grow"><b>' + (on ? '每天自動收集中' : g ? '自動收集已停止' : '每天自動找資料') + '</b><small>' + (on ? '看' + esc(split(d.city).join('、')) + '的餐廳、購物、景點、飯店' : '從現在到出發前，每天找餐廳、購物、景點，記錄飯店價格') + '</small></span>' + icon('chevron-right', 20) + '</button>';
  };
  T.bind = (view, t) => { const b = TH.$('[data-gather]', view); if (b) b.onclick = async () => { if (b.dataset.gather) return TH.go('#/gather/' + b.dataset.gather); b.disabled = true; if (!(await start(await fromTrip(t), t.id))) b.disabled = false; }; };
  const when = (d) => (d.start ? d.start.slice(0, 4) + ' 年 ' + d.start.slice(5).split('-').map(Number).join('/') + ' 出發' : '還沒定日期');
  async function home(view) {
    TH.setTitle('每天自動收集', '#/explore'); const list = await TH.docs.list('gather'), trips = await TH.docs.list('trip'), ed = await canEdit(); let S = null;
    const draw = () => { const nw = trips.filter((t) => t.data.stage !== 'review' && t.data.city && (!t.data.start || t.data.start > TH.dd.today()) && !list.some((g) => g.trip === t.id));
      view.innerHTML = '<div class="v2 gat"><p class="cap">選好地區後，每天早上自動找幾家評價好的餐廳、購物和景點。有出發日期的也會記錄飯店價格。出發當天自動停。</p>' +
        list.map((g) => { const d = g.data, s = S && S.targets[g.id], n = s && s.n; return '<button class="vcard pad lnb gcard" data-go="#/gather/' + g.id + '">' + icon('map-pin', 22) + '<span class="grow"><b>' + esc(d.name) + '</b><small>' + (live(d) ? '收集中' : '已停止') + '，' + esc(when(d)) + (n ? '<br>餐廳 ' + n.eat + '、購物 ' + n.shop + '、景點 ' + n.sight + (n.hotel ? '、飯店 ' + n.hotel : '') + (s.fresh ? '，<span class="hot">今天新增 ' + s.fresh + '</span>' : '') : '') + '</small></span>' + icon('chevron-right', 20) + '</button>'; }).join('') +
        (ed ? (nw.length ? '<section><h2 class="sec">從旅程開始</h2><div class="vcard rows">' + nw.map((t) => '<button class="tk" data-t="' + t.id + '"><span class="grow"><b>' + esc(t.data.name) + '</b><small>' + esc(t.data.city) + '，' + esc(when(t.data)) + '</small></span>' + icon('plus', 20) + '</button>').join('') + '</div></section>' : '') + '<button class="vbtn ' + (list.length ? 'soft' : 'main') + '" id="gnew">' + icon('plus', 20) + '選其他地區</button>' : '') + '</div>';
      view.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => TH.go(b.dataset.go)));
      view.querySelectorAll('[data-t]').forEach((b) => (b.onclick = async () => { const t = trips.find((x) => x.id === b.dataset.t); b.disabled = true; if (!(await start(await fromTrip(t), t.id))) b.disabled = false; }));
      const n = TH.$('#gnew', view); if (n) n.onclick = pick; };
    draw(); if (list.length) try { S = await TH.api('gather.status'); if (location.hash === '#/gather') draw(); } catch (e) { /* 離線：只顯示清單 */ }
  }
  /** 選大洲 → 國家 → 區域 */
  function pick() {
    const s = { cont: '1', c: 'JPN', reg: '', pr: [] };
    TH.sheet.open('<div class="v2 gat"><h3 class="serif">選地區</h3><div id="gp"></div></div>', (card) => {
      const box = TH.$('#gp', card), draw = () => {
        const cs = F.G.W.r.filter((x) => String(x[3]) === s.cont).sort((a, b) => F.size.W[b[0]] - F.size.W[a[0]] || 0).map((x) => [x[0], x[1]]), first = ['JPN', 'KOR', 'TWN', 'THA', 'VNM', 'SGP', 'MYS']; cs.sort((a, b) => (first.indexOf(a[0]) + 99) % 99 - (first.indexOf(b[0]) + 99) % 99);
        const pf = s.c === 'JPN' ? (s.reg ? X.REGIONS[s.reg].split(' ') : []) : s.c === 'TWN' ? F.G.T.r.map((x) => x[1]) : null, chip = (a, l, on) => '<button type="button" data-' + a + '="' + esc(l[0]) + '" aria-pressed="' + on + '">' + esc(l[1]) + '</button>';
        box.innerHTML = '<div class="vchips">' + CONT.map((c) => chip('ct', c, c[0] === s.cont)).join('') + '</div><label class="f"><span>國家</span><select id="gc"><option value="">請選</option>' + cs.map((c) => '<option value="' + c[0] + '"' + (c[0] === s.c ? ' selected' : '') + '>' + esc(c[1]) + '</option>').join('') + '</select></label>' +
          (s.c === 'JPN' ? '<span class="cap">地區</span><div class="vchips">' + Object.keys(X.REGIONS).map((r) => chip('rg', [r, r], r === s.reg)).join('') + '</div>' : '') +
          (pf && pf.length ? '<span class="cap">' + (s.c === 'JPN' ? '縣' : '縣市') + '（最多 4 個' + (s.c === 'JPN' ? '，不選就是整個地區' : '') + '）</span><div class="vchips">' + pf.map((r) => chip('pf', [r, r], s.pr.includes(r))).join('') + '</div>' : !pf && s.c ? '<label class="f"><span>城市（可多個，用頓號分開）</span><input id="gt" type="text" placeholder="例如 首爾、釜山"></label>' : '') +
          '<button class="vbtn main" id="gok">開始每天收集</button>';
        const on = (a, f) => box.querySelectorAll('[data-' + a + ']').forEach((b) => (b.onclick = () => { f(b.dataset[a]); draw(); }));
        on('ct', (v) => { s.cont = v; s.c = ''; s.reg = ''; s.pr = []; }); on('rg', (v) => { s.reg = v; s.pr = []; }); on('pf', (v) => { s.pr = s.pr.includes(v) ? s.pr.filter((x) => x !== v) : s.pr.concat(v).slice(-4); });
        TH.$('#gc', box).onchange = (e) => { s.c = e.target.value; s.reg = ''; s.pr = []; draw(); };
        TH.$('#gok', box).onclick = async (e) => {
          if (!s.c) return TH.toast('請選國家'); if (s.c === 'JPN' && !s.reg) return TH.toast('請選日本的地區');
          const tx = TH.$('#gt', box), areas = pf ? (s.pr.length ? s.pr : s.c === 'JPN' ? pf : []) : split(tx.value).slice(0, 4), country = F.name('W', s.c); if (s.c === 'TWN' && !areas.length) return TH.toast('請選縣市');
          e.target.disabled = true; const nm = s.c === 'JPN' ? (s.pr.length ? s.pr.join('、') : '日本' + s.reg) : areas.length ? areas.join('、') : country;
          if (await start({ name: nm, country, areas: areas.length ? areas : [country], start: '', end: '', lat: null, lng: null, bases: [] })) TH.sheet.close(); else e.target.disabled = false;
        };
      }; draw();
    });
  }
  async function show(view, id, kind) {
    const g = await TH.docs.get(id); if (!g || g.deleted) { view.innerHTML = '<div class="empty">找不到這個地區</div>'; return; }
    const d = g.data, ed = await canEdit(); kind = KINDS.some((k) => k[0] === kind) ? kind : 'eat'; TH.setTitle(d.name, g.trip ? '#/trips/' + g.trip : '#/gather');
    const S = { area: '', items: [], next: 0, total: 0 }, here = () => location.hash.startsWith('#/gather/' + id), mine = new Set((await TH.docs.list('place')).map((p) => p.data.gid).filter(Boolean));
    view.innerHTML = '<div class="v2 gat"><div class="vcard pad gst" id="gs"><p class="cap">讀取中…</p></div><div class="vseg" style="grid-template-columns:repeat(4,1fr)">' + KINDS.map((k) => '<button data-k="' + k[0] + '" aria-pressed="' + (k[0] === kind) + '"><b>' + k[1] + '</b><small></small></button>').join('') + '</div>' +
      ((d.areas || []).length > 1 && kind !== 'hotel' ? '<div class="vchips"><button data-a="" aria-pressed="true">全部</button>' + d.areas.map((a) => '<button data-a="' + esc(a) + '" aria-pressed="false">' + esc(a) + '</button>').join('') + '</div>' : '') + '<div id="gl" class="glist"></div></div>';
    view.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => TH.go('#/gather/' + id + '/' + b.dataset.k)));
    view.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { S.area = b.dataset.a; view.querySelectorAll('[data-a]').forEach((x) => x.setAttribute('aria-pressed', x === b)); S.items = []; more(0); }));
    const box = TH.$('#gl', view);
    async function stat() {
      const r = await TH.api('gather.status'), s = r.targets[id]; if (!here() || !s) return s; const L = s.last;
      TH.$('#gs', view).innerHTML = '<div class="btw"><span><b>' + (s.active ? '每天自動收集中' : '已停止收集') + '</b><small>' + (L ? '上次：' + L.at.slice(5).split('-').map(Number).join('/') + (s.fresh ? '，今天新增 ' + s.fresh + ' 個' : '') : '還沒開始') + (d.start ? '，' + esc(when(d)) : '') + '</small></span>' + (ed ? '<button class="vbtn soft" id="gt1">' + (d.on === false ? '重新開始' : '停止') + '</button>' : '') + '</div>' + (L && L.errors.length ? '<p class="cap">有些沒查到：' + esc(L.errors[0]) + '</p>' : '') + (!d.start ? '<p class="cap">還沒有出發日期，先不查飯店價格。</p>' : '');
      view.querySelectorAll('[data-k]').forEach((b) => (b.querySelector('small').textContent = s.n[b.dataset.k] || '0'));
      const t = TH.$('#gt1', view); if (t) t.onclick = async () => { await TH.docs.patch(id, { on: d.on === false }); await TH.sync.run().catch(() => {}); TH.render(); }; return s;
    }
    const cardOf = (x) => kind === 'hotel' ? hotel(x) : '<div class="vcard pad gi" data-key="' + esc(x.key) + '"><div><b>' + esc(x.name) + '</b>' + (x.fresh ? ' <span class="vt amber">今天新增</span>' : '') + '<small>★ ' + (x.rating || '–') + '（' + Number(x.count || 0).toLocaleString() + ' 則）' + (x.type ? '，' + esc(x.type) : '') + '</small><small>' + esc([x.area, x.addr].filter(Boolean).join('，')) + '</small>' + (/CLOSED_TEMP/.test(x.status) ? '<small class="hot">目前暫停營業</small>' : '') + '</div>' + (x.hours && x.hours.length ? '<details><summary>營業時間</summary><small>' + x.hours.map(esc).join('<br>') + '</small></details>' : '') + '<div class="tb">' + (ed ? '<button class="vbtn soft" data-want>' + (mine.has(x.gid) ? '已收藏' : '想去') + '</button><button class="vbtn soft" data-no>不要</button>' : '') + '<a class="vbtn soft" target="_blank" rel="noopener" href="' + esc(x.maps || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(x.name)) + '">地圖</a></div></div>';
    function hotel(x) {
      const h = x.hist || [], first = h.length ? h[0][1] : x.price, low = Math.min(...h.map((q) => q[1]), x.price), df = x.price - first;
      return '<div class="vcard gh" data-key="' + esc(x.key) + '">' + (x.img ? '<img src="' + esc(x.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') + '<div class="pad"><div class="btw"><b>' + esc(x.name) + '</b><span class="gp2">' + money(x.price) + '<small>每晚</small></span></div><small>★ ' + (x.rating || '–') + '（' + Number(x.reviews || 0).toLocaleString() + ' 則）' + (x.cls ? '，' + x.cls + ' 星級' : '') + (x.station ? '，' + esc(x.station.name) + '步行' + (x.station.src === 'est' ? '估' : '') + ' ' + x.station.min + ' 分' : '') + '</small><small>' + esc(x.ci.slice(5).replace('-', '/') + '–' + x.co.slice(5).replace('-', '/')) + (h.length > 1 ? '，查過 ' + h.length + ' 次，最低 ' + money(low) + (df ? '，<span class="' + (df < 0 ? 'good' : 'hot') + '">比第一次' + (df < 0 ? '便宜 ' : '貴 ') + money(Math.abs(df)) + '</span>' : '') : '，剛開始記錄') + '</small><div class="tb">' + (x.link ? '<a class="vbtn soft" target="_blank" rel="noopener" href="' + esc(x.link) + '">官網</a>' : '') + '<a class="vbtn soft" target="_blank" rel="noopener" href="https://www.google.com/travel/search?q=' + encodeURIComponent(x.name) + '">比價</a>' + (ed ? '<button class="vbtn soft" data-no>不要</button>' : '') + '</div></div></div>';
    }
    async function more(from) {
      const seq = (S.seq = (S.seq || 0) + 1); if (!from) box.innerHTML = '<p class="cap mid">讀取中…</p>';
      let r; try { r = await TH.api('gather.view', { id, kind, from, area: S.area }); } catch (e) { if (seq === S.seq) box.innerHTML = '<p class="cap mid">讀取失敗：' + esc(e.message) + '</p>'; return; }
      if (!here() || seq !== S.seq) return; if (!from) S.items = []; S.items.push(...r.items); S.next = r.next; draw(r.total);
    }
    function draw(total) {
      box.innerHTML = S.items.map(cardOf).join('') + (S.next ? '<button class="vbtn soft" id="gm">再看 8 個</button>' : '') + (S.items.length ? '<p class="cap">' + (kind === 'hotel' ? '價格由 Google 飯店提供，訂房前請再確認。' : '評分和營業時間來自 Google 地圖，依評分和評論數排序。') + '</p>' : '<div class="vcard pad mid"><p>' + (kind === 'hotel' && !d.start ? '旅程有日期後才查得到飯店價格' : total ? '這一頁都看完了' : '還沒有資料，明天早上會自動再找') + '</p></div>');
      const m = TH.$('#gm', box); if (m) m.onclick = () => { m.disabled = true; more(S.next); };
      box.querySelectorAll('[data-key]').forEach((el) => { const x = S.items.find((q) => q.key === el.dataset.key), w = el.querySelector('[data-want]'), n = el.querySelector('[data-no]');
        if (w) w.onclick = async () => { if (mine.has(x.gid)) return TH.toast('已經在收藏裡'); await TH.docs.save('place', { name: x.name, type: { eat: /咖啡|甜點|蛋糕|茶/.test(x.type) ? '咖啡甜點' : '餐廳', shop: /百貨/.test(x.type) ? '百貨' : '購物', sight: '景點' }[kind], country: d.country, city: x.area || '', area: '', note: '', tags: ['每日收集'], shots: [], url: '', gid: x.gid, gname: x.name, lat: x.lat, lng: x.lng, geoAt: Date.now(), geoSrc: 'google', geoLevel: '精準', status: '已確認', source: 'gather' }, { trip: null }); mine.add(x.gid); w.textContent = '已收藏'; TH.toast('已加入收藏，排行程時會用到'); };
        if (n) n.onclick = async () => { n.disabled = true; try { await TH.api('gather.hide', { id, key: x.key }); S.items = S.items.filter((q) => q !== x); if (S.next) S.next--; draw(1); } catch (e) { n.disabled = false; TH.toast('沒有成功：' + e.message); } }; });
    }
    try {
      let s = await stat();
      if ((!s || !s.last) && ed && live(d)) { box.innerHTML = '<p class="cap mid">第一次收集，大約 10 秒…</p>'; await TH.sync.run().catch(() => {}); for (let i = 0; i < 6 && (await TH.docs.get(id)).dirty; i++) { await new Promise((k) => setTimeout(k, 700)); await TH.sync.run().catch(() => {}); } await TH.api('gather.run', { id }); s = await stat(); }
      await more(0);
    } catch (e) { if (here()) { TH.$('#gs', view).innerHTML = '<p>' + (/fetch|Load failed|Network/i.test(e.message) ? '沒有網路，連上後再看' : esc(e.message)) + '</p>'; box.innerHTML = ''; } }
  }
  TH.register({ id: 'gather', parent: 'explore', title: '每天自動收集', async render(view, a) { if (!(await TH.settings.get('backendUrl'))) { view.innerHTML = '<div class="empty">要先連上雲端同步才能自動收集</div>'; return; } return a[0] ? show(view, a[0], a[1]) : home(view); } });
})();
