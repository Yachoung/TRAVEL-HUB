/* 模組：每天自動收集。選好地區（或從旅程帶入）後，後端每天找餐廳、購物、景點，飯店記價格；出發當天自動停。
 * #/gather 清單、#/gather/編號[/eat|shop|sight|hotel]。店家資料是 Google 即時查的，不存在手機；按「想去」才會存成收藏。 */
(function () {
  'use strict';
  const { esc, icon } = TH, F = window.TH_FOOT, X = window.TH_TAX, T = (TH.gather = {});
  const KINDS = [['sight', '景點'], ['eat', '餐廳'], ['shop', '購物'], ['hotel', '飯店']], CONT = [['1', '亞洲'], ['2', '歐洲'], ['3', '美洲'], ['4', '大洋洲'], ['5', '非洲']];
  /* 看過的先留著，換分頁、回上一頁不用重等。店家是 Google 即時查的，只放記憶體（10 分鐘，關掉 App 就沒了）；收集了幾個是自己的數字，可以存手機 */
  const SEEN = new Map(), FRESH = 6e5, seenKey = (id, kind, S) => [id, kind, S.area, S.week].join('|');
  const status = async (first) => { if (first) { const c = await TH.meta.get('ga:status', null); if (c) first(c); } const r = await TH.api('gather.status'); TH.meta.set('ga:status', r).catch(() => {}); return r; };
  const MAX = 3;   // 同時收集的地區數，跟後端一樣（免費次數才夠）
  const split = (s) => String(s || '').split(/[、，,\/\s]+/).filter(Boolean), money = (n) => 'NT$' + Number(n).toLocaleString();
  /* 選整個國家時輪流找這些城市；只用國名搜尋，每次都是同樣那幾個。沒列到的國家可以自己填 */
  const CITY = { CHE: '蘇黎世 琉森 因特拉肯 格林德瓦 策馬特 伯恩 日內瓦 洛桑 聖莫里茲 盧加諾', AUT: '維也納 薩爾斯堡 哈修塔特 茵斯布魯克 格拉茨', DEU: '慕尼黑 柏林 法蘭克福 漢堡 科隆 海德堡 羅騰堡 德勒斯登', FRA: '巴黎 里昂 尼斯 史特拉斯堡 科爾馬 亞維儂 波爾多', ITA: '羅馬 佛羅倫斯 威尼斯 米蘭 拿坡里 比薩 維洛納 五漁村', GBR: '倫敦 愛丁堡 牛津 劍橋 巴斯 約克 利物浦', ESP: '巴塞隆納 馬德里 塞維亞 格拉納達 瓦倫西亞 托雷多', PRT: '里斯本 波多 辛特拉', NLD: '阿姆斯特丹 鹿特丹 烏特勒支 海牙', BEL: '布魯塞爾 布魯日 根特 安特衛普', CZE: '布拉格 庫倫洛夫 卡羅維瓦利 布爾諾', HUN: '布達佩斯', GRC: '雅典 聖托里尼 米克諾斯', ISL: '雷克雅維克 維克 阿克雷里', NOR: '奧斯陸 卑爾根 特羅姆瑟', FIN: '赫爾辛基 羅瓦涅米', DNK: '哥本哈根', SWE: '斯德哥爾摩 哥特堡', POL: '克拉科夫 華沙 格但斯克', HRV: '札格雷布 杜布羅夫尼克 斯普利特', TUR: '伊斯坦堡 卡帕多奇亞 棉堡', KOR: '首爾 釜山 濟州 慶州 大邱 江陵', THA: '曼谷 清邁 普吉島 芭達雅 華欣', VNM: '河內 胡志明市 峴港 會安 富國島 芽莊', MYS: '吉隆坡 檳城 馬六甲 亞庇 蘭卡威', IDN: '峇里島 日惹 雅加達', PHL: '宿霧 長灘島 薄荷島 馬尼拉', USA: '紐約 洛杉磯 舊金山 西雅圖 拉斯維加斯 芝加哥 檀香山', CAN: '溫哥華 多倫多 班夫 蒙特婁 魁北克市', AUS: '雪梨 墨爾本 布里斯本 黃金海岸 伯斯', NZL: '奧克蘭 皇后鎮 基督城 羅托魯瓦' };
  const live = (d) => d.on !== false && (!d.start || d.start > TH.dd.today());
  const canEdit = async () => (await TH.settings.get('role')) !== 'viewer';
  const plus = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
  /** 旅程 → 收集設定：城市、日期、每段住宿的位置（飯店價格用） */
  async function fromTrip(t) {
    const d = t.data, st = (await TH.docs.list('stop', { trip: t.id })).filter((s) => s.data.day > 0 && s.data.lat != null && !/交通/.test(s.data.cat || '')), mid = (k) => st.map((s) => +s.data[k]).sort((a, b) => a - b)[st.length >> 1];
    const p = d.plan || {}, bs = (p.bases && p.bases.length ? p.bases : p.base ? [p.base] : []).filter((b) => b.lat != null).map((b) => ({ lat: b.lat, lng: b.lng, ci: d.start ? plus(d.start, (b.from || 1) - 1) : '', co: d.start && b.to ? plus(d.start, b.to) : d.end || '' }));
    return { name: TH.look.name(d.name)[0], country: d.country || '', areas: split(d.city).slice(0, 4), start: d.start || '', end: d.end || '', lat: st.length ? mid('lat') : bs.length ? bs[0].lat : null, lng: st.length ? mid('lng') : bs.length ? bs[0].lng : null, bases: bs };
  }
  /** 額度只給 id 這個地區：其他收集中的先暫停 */
  async function only(id, list) { for (const g of list || (await TH.docs.list('gather'))) if (g.id !== id && live(g.data)) await TH.docs.patch(g.id, { on: false }); }
  /** 還有沒有額度：有別的在收集就問要不要先暫停；已經滿了回 false。skip＝不算的那一份 */
  async function room(name, skip) {
    const have = (await TH.docs.list('gather')).filter((g) => g.id !== skip && live(g.data));
    if (have.length && confirm('現在每天在收集「' + have.map((g) => g.data.name).join('、') + '」。\n\n要改成把每天的額度都給「' + name + '」嗎？\n\n確定：原本的先暫停，找到的都還在。\n取消：一起收集，額度平分。')) await only(null, have);
    else if (have.length >= MAX) { TH.toast('同時最多收集 ' + MAX + ' 個地區，先停掉一個', 3500); return false; }
    return true;
  }
  async function start(data, trip) {
    if (!(await room(data.name))) return null;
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
      view.innerHTML = '<div class="v2 gat"><p class="cap">選好地區後，每天早上自動到 Google 地圖找資料：先把必去景點抓完，再往下找其他景點、餐廳和購物；景點會附介紹。每天的額度由收集中的地區平分，只留一個就全部給它。有出發日期的也會記錄飯店價格，出發當天自動停。</p>' +
        list.map((g) => { const d = g.data, s = S && S.targets[g.id], n = s && s.n; return '<button class="vcard pad lnb gcard" data-go="#/gather/' + g.id + '">' + icon('map-pin', 22) + '<span class="grow"><b>' + esc(d.name) + '</b><small>' + (live(d) ? '收集中' : '已停止') + '，' + esc(when(d)) + (n ? '<br>餐廳 ' + n.eat + '、購物 ' + n.shop + '、景點 ' + n.sight + (n.hotel ? '、飯店 ' + n.hotel : '') + (s.week ? '，<span class="hot">近 7 天新增 ' + s.week + '</span>' : '') : '') + '</small></span>' + icon('chevron-right', 20) + '</button>'; }).join('') +
        (ed ? (nw.length ? '<section><h2 class="sec">從旅程開始</h2><div class="vcard rows">' + nw.map((t) => '<button class="tk" data-t="' + t.id + '"><span class="grow"><b>' + esc(t.data.name) + '</b><small>' + esc(t.data.city) + '，' + esc(when(t.data)) + '</small></span>' + icon('plus', 20) + '</button>').join('') + '</div></section>' : '') + '<button class="vbtn ' + (list.length ? 'soft' : 'main') + '" id="gnew">' + icon('plus', 20) + '選其他地區</button>' : '') + '</div>';
      view.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => TH.go(b.dataset.go)));
      view.querySelectorAll('[data-t]').forEach((b) => (b.onclick = async () => { const t = trips.find((x) => x.id === b.dataset.t); b.disabled = true; if (!(await start(await fromTrip(t), t.id))) b.disabled = false; }));
      const n = TH.$('#gnew', view); if (n) n.onclick = pick; };
    draw(); if (list.length) try { S = await status((c) => { S = c; draw(); }); if (location.hash === '#/gather') draw(); } catch (e) { /* 離線：只顯示清單 */ }
  }
  /** 選大洲 → 國家 → 區域 */
  T.pick = pick; T.live = live;
  /* 州、縣的名稱（約 60 KB，只有名字）：打開選地區才載入，之後離線也有 */
  let stP = null;
  const states = () => (window.TH_STATES ? Promise.resolve() : (stP = stP || new Promise((ok) => { const e = document.createElement('script'); e.src = 'js/lib/geo_states.js'; e.onload = ok; e.onerror = () => { stP = null; ok(); }; document.head.appendChild(e); })));
  function pick(at) {
    const s = Object.assign({ cont: '1', c: 'JPN', reg: '', pr: [], tab: '', q: '' }, at && at.cont ? at : {});
    TH.sheet.open('<div class="v2 gat"><h3 class="serif">選地區</h3><div id="gp"></div></div>', (card) => {
      const box = TH.$('#gp', card); states().then(() => { if (box.isConnected && s.c && !['JPN', 'TWN'].includes(s.c)) draw(); }); const draw = () => {
        const cs = F.G.W.r.filter((x) => String(x[3]) === s.cont).sort((a, b) => F.size.W[b[0]] - F.size.W[a[0]] || 0).map((x) => [x[0], x[1]]), first = ['JPN', 'KOR', 'TWN', 'THA', 'VNM', 'SGP', 'MYS']; cs.sort((a, b) => (first.indexOf(a[0]) + 99) % 99 - (first.indexOf(b[0]) + 99) % 99);
        const pf = s.c === 'JPN' ? (s.reg ? X.REGIONS[s.reg].split(' ') : []) : s.c === 'TWN' ? F.G.T.r.map((x) => x[1]) : null, hot = !pf && CITY[s.c] ? CITY[s.c].split(' ') : [], sts = pf ? [] : (((window.TH_STATES || {})[s.c]) || '').split('、').filter(Boolean), tab = s.tab || (hot.length ? 'c' : 's'), own = !pf && !!s.c, list = !own ? [] : tab === 'c' ? hot : sts, chip = (a, l, on) => '<button type="button" data-' + a + '="' + esc(l[0]) + '" aria-pressed="' + on + '">' + esc(l[1]) + '</button>';
        box.innerHTML = '<div class="vchips">' + CONT.map((c) => chip('ct', c, c[0] === s.cont)).join('') + '</div><label class="f"><span>國家</span><select id="gc"><option value="">請選</option>' + cs.map((c) => '<option value="' + c[0] + '"' + (c[0] === s.c ? ' selected' : '') + '>' + esc(c[1]) + '</option>').join('') + '</select></label>' +
          (s.c === 'JPN' ? '<span class="cap">地區</span><div class="vchips">' + Object.keys(X.REGIONS).map((r) => chip('rg', [r, r], r === s.reg)).join('') + '</div>' : '') +
          (pf && pf.length ? '<span class="cap">' + (s.c === 'JPN' ? '縣' : '縣市') + '（最多 4 個' + (s.c === 'JPN' ? '，不選就是整個地區' : '') + '）</span><div class="vchips">' + pf.map((r) => chip('pf', [r, r], s.pr.includes(r))).join('') + '</div>' : own ? (hot.length && sts.length ? '<div class="vseg" style="grid-template-columns:1fr 1fr"><button type="button" data-tb="c" aria-pressed="' + (tab === 'c') + '"><b>熱門城市</b></button><button type="button" data-tb="s" aria-pressed="' + (tab === 's') + '"><b>州・縣</b></button></div>' : '') +
            (s.pr.length ? '<div class="vchips">' + s.pr.map((r) => '<button type="button" data-pf="' + esc(r) + '" aria-pressed="true">' + esc(r) + ' ✕</button>').join('') + '</div>' : '') +
            '<span class="cap">' + (s.pr.length ? '已選 ' + s.pr.length + ' 個，最多 10 個' : '可以選好幾個；不選就是' + (hot.length ? '熱門城市輪流找' : '整個國家')) + '</span>' + (tab === 's' && list.length > 24 ? '<input id="gq" type="search" placeholder="搜尋 ' + list.length + ' 個州、縣" value="' + esc(s.q) + '">' : '') +
            (list.length ? '<div class="vchips gst2" id="gl2">' + list.filter((r) => !s.pr.includes(r)).map((r) => chip('pf', [r, r], false)).join('') + '</div>' : '') + '<label class="f"><span>自己填其他地名（用頓號分開，可不填）</span><input id="gt" type="text" value="' + esc(s.tx || '') + '" placeholder="例如 格林德瓦、琉森湖"></label>' : '') +
          '<button class="vbtn main" id="gok">' + (s.id ? '改成這些地方' : '開始每天收集') + '</button>';
        const on = (a, f) => box.querySelectorAll('[data-' + a + ']').forEach((b) => (b.onclick = () => { f(b.dataset[a]); draw(); }));
        on('tb', (v) => { s.tab = v; }); on('ct', (v) => { s.cont = v; s.c = ''; s.reg = ''; s.pr = []; s.tab = ''; s.q = ''; s.tx = ''; }); on('rg', (v) => { s.reg = v; s.pr = []; }); on('pf', (v) => { s.pr = s.pr.includes(v) ? s.pr.filter((x) => x !== v) : s.pr.concat(v).slice(own ? -10 : -4); });
        const q = TH.$('#gq', box), flt = () => box.querySelectorAll('#gl2 button').forEach((b) => (b.hidden = !!s.q && !b.dataset.pf.includes(s.q.trim()))); if (q) { q.oninput = () => { s.q = q.value; flt(); }; flt(); }
        const tx0 = TH.$('#gt', box); if (tx0) tx0.oninput = () => (s.tx = tx0.value);
        TH.$('#gc', box).onchange = (e) => { s.c = e.target.value; s.reg = ''; s.pr = []; s.tab = ''; s.q = ''; s.tx = ''; draw(); };
        TH.$('#gok', box).onclick = async (e) => {
          if (!s.c) return TH.toast('請選國家'); if (s.c === 'JPN' && !s.reg) return TH.toast('請選日本的地區');
          const tx = TH.$('#gt', box), ex = own ? s.pr.concat(split(tx.value).filter((x) => !s.pr.includes(x))).slice(0, 10) : [], areas = pf ? (s.pr.length ? s.pr : s.c === 'JPN' ? pf : []) : ex.length ? ex : hot, country = F.name('W', s.c); if (s.c === 'TWN' && !areas.length) return TH.toast('請選縣市');
          e.target.disabled = true; const nm = s.c === 'JPN' ? (s.pr.length ? s.pr.join('、') : '日本' + s.reg) : own ? country + (ex.length ? '：' + ex.slice(0, 3).join('、') + (ex.length > 3 ? '等 ' + ex.length + ' 處' : '') : '') : areas.length ? areas.join('、') : country;
          /* 換成別的國家：原本找到的要留在原本那一份，不可以整份改名（使用者 2026-12-30：瑞士改成北海道，瑞士的就看不到了） */
          const L = await TH.docs.list('gather'), cur = s.id && L.find((g) => g.id === s.id), other = cur && cur.data.country && cur.data.country !== country;
          if (other) { if (live(cur.data)) await TH.docs.patch(cur.id, { on: false }); s.id = ''; }
          /* 這個國家以前收集過、停掉的：接著用，不要從零開始。日本每次選的地區不同，要一樣才算 */
          const old = !s.id && L.find((g) => !g.trip && !live(g.data) && (!cur || g.id !== cur.id) && g.data.country === country && (s.c !== 'JPN' || split((g.data.areas || []).join('、')).sort().join() === areas.slice().sort().join()));
          if (old) { if (!(await room(nm, old.id))) { e.target.disabled = false; return; } await TH.docs.patch(old.id, { on: true, name: nm, areas: areas.length ? areas : [country] }); TH.sheet.close(); TH.toast('接著上次的「' + nm + '」繼續找，之前找到的都在', 3500); await TH.sync.run().catch(() => {}); return TH.go('#/gather/' + old.id); }
          if (s.id) { await TH.docs.patch(s.id, { name: nm, country, areas: areas.length ? areas : [country] }); TH.sheet.close(); TH.toast('改好了，明天開始照新的範圍找'); await TH.sync.run().catch(() => {}); return TH.render(); }
          if (await start({ name: nm, country, areas: areas.length ? areas : [country], start: '', end: '', lat: null, lng: null, bases: [] })) TH.sheet.close(); else e.target.disabled = false;
        };
      }; draw();
    });
  }
  async function show(view, id, kind) {
    const g = await TH.docs.get(id); if (!g || g.deleted) { view.innerHTML = '<div class="empty">找不到這個地區</div>'; return; }
    const d = g.data, ed = await canEdit(); kind = KINDS.some((k) => k[0] === kind) ? kind : 'sight'; TH.setTitle(d.name, g.trip ? '#/trips/' + g.trip : '#/gather');
    const S = { area: '', week: false, items: [], next: 0, total: 0 }, here = () => location.hash.startsWith('#/gather/' + id), mine = new Set((await TH.docs.list('place')).map((p) => p.data.gid).filter(Boolean));
    view.innerHTML = '<div class="v2 gat"><div class="vcard pad gst" id="gs"><p class="cap">讀取中…</p></div><div class="vseg" style="grid-template-columns:repeat(4,1fr)">' + KINDS.map((k) => '<button data-k="' + k[0] + '" aria-pressed="' + (k[0] === kind) + '"><b>' + k[1] + '</b><small></small></button>').join('') + '</div>' +
      ((d.areas || []).length > 1 && kind !== 'hotel' ? '<div class="vchips"><button data-a="" aria-pressed="true">全部</button>' + d.areas.map((a) => '<button data-a="' + esc(a) + '" aria-pressed="false">' + esc(a) + '</button>').join('') + '</div>' : '') + (kind !== 'hotel' ? '<div class="vchips"><button id="gw" aria-pressed="false">只看近 7 天新增</button></div>' : '') + '<div id="gl" class="glist"></div></div>'; const gw = TH.$('#gw', view); if (gw) gw.onclick = () => { S.week = !S.week; gw.setAttribute('aria-pressed', S.week); more(0); };
    view.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => TH.go('#/gather/' + id + '/' + b.dataset.k)));
    view.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { S.area = b.dataset.a; view.querySelectorAll('[data-a]').forEach((x) => x.setAttribute('aria-pressed', x === b)); S.items = []; more(0); }));
    const box = TH.$('#gl', view);
    async function stat(old) {
      const r = old || await status(), s = r.targets[id], rest = (await TH.docs.list('gather')).filter((g) => g.id !== id && live(g.data)); if (!here() || !s) return s; const L = s.last;
      TH.$('#gs', view).innerHTML = '<div class="btw"><span><b>' + (s.active ? '每天自動收集中' : '已停止收集') + '</b><small>' + (L ? '上次：' + L.at.slice(5).split('-').map(Number).join('/') + (s.week ? '，近 7 天新增 ' + s.week + ' 個' : '') : '還沒開始') + (d.start ? '，' + esc(when(d)) : '') + '</small></span>' + (ed ? '<button class="vbtn soft" id="gt1">' + (d.on === false ? '重新開始' : '停止') + '</button>' : '') + '</div>' + (ed && !g.trip && F.countries(d.country)[0] ? '<button class="vbtn soft" id="gedit" style="width:100%;margin-top:10px">改範圍（城市、州、縣）</button>' : '') + (ed && s.active && rest.length ? '<button class="vbtn soft" id="gonly" style="width:100%;margin-top:10px">額度全部給這裡（' + esc(rest.map((g) => g.data.name).join('、')) + '先暫停）</button>' : '') + (L && L.errors.length ? '<p class="cap">有些沒查到：' + esc(L.errors[0]) + '</p>' : '') + (!d.start ? '<p class="cap">還沒有出發日期，先不查飯店價格。</p>' : '');
      view.querySelectorAll('[data-k]').forEach((b) => (b.querySelector('small').textContent = s.n[b.dataset.k] || '0'));
      const ge = TH.$('#gedit', view); if (ge) ge.onclick = () => { const c = F.countries(d.country)[0], ct = String((F.G.W.r.find((x) => x[0] === c) || [])[3] || 1); pick({ id, cont: ct, c, pr: c === 'JPN' || (CITY[c] || '').split(' ').join() === (d.areas || []).join() || (d.areas || [])[0] === d.country ? [] : (d.areas || []).slice() }); };
      const go1 = TH.$('#gonly', view); if (go1) go1.onclick = async () => { await only(id); TH.toast('每天的額度都給「' + d.name + '」了'); await TH.sync.run().catch(() => {}); TH.render(); };
      const t = TH.$('#gt1', view); if (t) t.onclick = async () => { await TH.docs.patch(id, { on: d.on === false }); await TH.sync.run().catch(() => {}); TH.render(); }; return s;
    }
    const pic = (x) => (x.intro && x.intro.p ? 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(x.intro.p) + '?width=500' : '');   // 維基百科那一頁的主圖，免費可用的
    const cardOf = (x) => kind === 'hotel' ? hotel(x) : '<div class="vcard pad gi" data-key="' + esc(x.key) + '">' + (pic(x) ? '<img class="gip" loading="lazy" decoding="async" src="' + esc(pic(x)) + '" alt="" onerror="this.remove()">' : '') + '<div><b>' + esc(x.name) + '</b>' + (x.must ? ' <span class="vt">必去</span>' : '') + (x.fresh ? ' <span class="vt amber">今天新增</span>' : x.first && window.TH_PREP.diff(x.first, TH.dd.today()) < 7 ? ' <span class="vt amber">' + window.TH_PREP.md(x.first) + ' 新增</span>' : '') + '<small>★ ' + (x.rating || '–') + '（' + Number(x.count || 0).toLocaleString() + ' 則）' + (x.type ? '，' + esc(x.type) : '') + '</small><small>' + esc([x.area, x.addr].filter(Boolean).join('，')) + '</small>' + (/CLOSED_TEMP/.test(x.status) ? '<small class="hot">目前暫停營業</small>' : '') + '</div>' + (x.intro && x.intro.i ? '<p class="gin">' + esc(x.intro.i) + ' <a target="_blank" rel="noopener" href="' + esc(x.intro.u) + '">維基百科</a></p>' : kind === 'sight' && !x.intro ? '<p class="cap">介紹整理中</p>' : '') + (x.hours && x.hours.length ? '<details><summary>營業時間</summary><small>' + x.hours.map(esc).join('<br>') + '</small></details>' : '') + '<div class="tb">' + (ed ? '<button class="vbtn soft" data-want>' + (mine.has(x.gid) ? '已收藏' : '想去') + '</button><button class="vbtn soft" data-no>不要</button>' : '') + '<a class="vbtn soft" target="_blank" rel="noopener" href="' + esc(x.maps || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(x.name)) + '">地圖</a></div></div>';
    function hotel(x) {
      const h = x.hist || [], first = h.length ? h[0][1] : x.price, low = Math.min(...h.map((q) => q[1]), x.price), df = x.price - first;
      return '<div class="vcard gh" data-key="' + esc(x.key) + '">' + (x.img ? '<img src="' + esc(x.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') + '<div class="pad"><div class="btw"><b>' + esc(x.name) + '</b><span class="gp2">' + money(x.price) + '<small>每晚</small></span></div><small>★ ' + (x.rating || '–') + '（' + Number(x.reviews || 0).toLocaleString() + ' 則）' + (x.cls ? '，' + x.cls + ' 星級' : '') + (x.station ? '，' + esc(x.station.name) + '步行' + (x.station.src === 'est' ? '估' : '') + ' ' + x.station.min + ' 分' : '') + '</small><small>' + esc(x.ci.slice(5).replace('-', '/') + '–' + x.co.slice(5).replace('-', '/')) + (h.length > 1 ? '，查過 ' + h.length + ' 次，最低 ' + money(low) + (df ? '，<span class="' + (df < 0 ? 'good' : 'hot') + '">比第一次' + (df < 0 ? '便宜 ' : '貴 ') + money(Math.abs(df)) + '</span>' : '') : '，剛開始記錄') + '</small><div class="tb">' + (x.link ? '<a class="vbtn soft" target="_blank" rel="noopener" href="' + esc(x.link) + '">官網</a>' : '') + '<a class="vbtn soft" target="_blank" rel="noopener" href="' + esc(window.TH_HOTEL.links(x, { ci: x.ci, co: x.co, adults: d.adults || 2, city: '' })[0][1]) + '">比價</a><a class="vbtn soft" target="_blank" rel="noopener" href="' + esc(window.TH_HOTEL.links(x, { ci: x.ci, co: x.co, adults: d.adults || 2, city: '' })[1][1]) + '">Booking</a>' + (ed ? '<button class="vbtn soft" data-no>不要</button>' : '') + '</div></div></div>';
    }
    async function more(from) {
      const seq = (S.seq = (S.seq || 0) + 1), key = seenKey(id, kind, S), c = !from && SEEN.get(key); if (c && Date.now() - c.at < FRESH) { S.items = c.items.slice(); S.next = c.next; return draw(c.total); } if (!from) box.innerHTML = '<p class="cap mid">讀取中…</p>';
      let r; try { r = await TH.api('gather.view', { id, kind, from, area: S.area, week: S.week }); } catch (e) { if (seq === S.seq) box.innerHTML = '<p class="cap mid">讀取失敗：' + esc(e.message) + '</p>'; return; }
      if (!here() || seq !== S.seq) return; if (!from) S.items = []; S.items.push(...r.items); S.next = r.next; if (S.items.length) SEEN.set(key, { at: Date.now(), items: S.items.slice(), next: S.next, total: r.total }); draw(r.total);
    }
    function draw(total) {
      box.innerHTML = S.items.map(cardOf).join('') + (S.next ? '<button class="vbtn soft" id="gm">再看 8 個</button>' : '') + (S.items.length ? '<p class="cap">' + (kind === 'hotel' ? '這裡是 Google 的參考價。按「比價」或「Booking」會帶入日期和人數，看現在能不能訂。' : '評分和營業時間來自 Google 地圖，依評分和評論數排序。') + '</p>' : '<div class="vcard pad mid"><p>' + (S.week ? '近 7 天沒有新增的' : kind === 'hotel' && !d.start ? '旅程有日期後才查得到飯店價格' : total ? '這一頁都看完了' : '還沒有資料，明天早上會自動再找') + '</p></div>');
      const m = TH.$('#gm', box); if (m) m.onclick = () => { m.disabled = true; more(S.next); };
      box.querySelectorAll('[data-key]').forEach((el) => { const x = S.items.find((q) => q.key === el.dataset.key), w = el.querySelector('[data-want]'), n = el.querySelector('[data-no]');
        if (w) w.onclick = async () => { if (mine.has(x.gid)) return TH.toast('已經在收藏裡'); await TH.docs.save('place', { name: x.name, type: { eat: /咖啡|甜點|蛋糕|茶/.test(x.type) ? '咖啡甜點' : '餐廳', shop: /百貨/.test(x.type) ? '百貨' : '購物', sight: '景點' }[kind], country: d.country, city: x.area || '', area: '', note: (x.intro && x.intro.i) || '', img: pic(x), tags: ['每日收集'].concat(x.must ? ['必去'] : []), shots: [], url: (x.intro && x.intro.u) || '', gid: x.gid, gname: x.name, lat: x.lat, lng: x.lng, geoAt: Date.now(), geoSrc: 'google', geoLevel: '精準', status: '已確認', source: 'gather' }, { trip: null }); mine.add(x.gid); w.textContent = '已收藏'; TH.toast('已加入收藏，排行程時會用到'); };
        if (n) n.onclick = async () => { n.disabled = true; try { await TH.api('gather.hide', { id, key: x.key }); S.items = S.items.filter((q) => q !== x); SEEN.clear(); if (S.next) S.next--; draw(1); } catch (e) { n.disabled = false; TH.toast('沒有成功：' + e.message); } }; });
    }
    try {
      const c = await TH.meta.get('ga:status', null), had = c && (c.targets[id] || {}).last; if (had) stat(c);   // 收集過的：數字先顯示上次的，清單同時去拿
      let list = had ? more(0) : null, s = await stat();
      if ((!s || !s.last) && ed && live(d)) { box.innerHTML = '<p class="cap mid">第一次收集，大約 10 秒…</p>'; await TH.sync.run().catch(() => {}); for (let i = 0; i < 6 && (await TH.docs.get(id)).dirty; i++) { await new Promise((k) => setTimeout(k, 700)); await TH.sync.run().catch(() => {}); } await TH.api('gather.run', { id }); s = await stat(); list = null; }
      await (list || more(0));
    } catch (e) { if (here()) { TH.$('#gs', view).innerHTML = '<p>' + (/fetch|Load failed|Network/i.test(e.message) ? '沒有網路，連上後再看' : esc(e.message)) + '</p>'; if (!S.items.length) box.innerHTML = ''; } }
  }
  TH.register({ id: 'gather', parent: 'explore', title: '每天自動收集', async render(view, a) { if (!(await TH.settings.get('backendUrl'))) { view.innerHTML = '<div class="empty">要先連上雲端同步才能自動收集</div>'; return; } return a[0] ? show(view, a[0], a[1]) : home(view); } });
})();
