/* 模組：探索（口袋名單 v0）
 * 現在：手動加入地點、貼文網址、截圖、地區標籤，一鍵搜尋。
 * 之後：上傳後 AI 自動分析截圖、對應 Google 地點、查營業時間（見「口袋名單功能規劃」）。
 */
(function () {
  'use strict';
  const { esc } = TH;
  const TYPES = ['餐廳', '咖啡甜點', '景點', '購物', '百貨', '伴手禮', '住宿', '其他'];
  let filter = { q: '', area: '', big: '', cat: '', stay: '', rain: false, hot: false, want: false };
  let mode = 'mine'; // mine＝我的收藏；lib＝城市景點庫
  const LIB = { areas: null, area: '', places: {}, showNo: false, err: '' };
  const CAT_TO_TYPE = { '市場・購物': '購物', '住宿': '住宿' };

  function segHTML() {
    return '<div class="seg seg4"><button data-mode="mine" class="' + (mode === 'mine' ? 'cur' : '') + '">收藏</button>' +
      '<button data-mode="lib" class="' + (mode === 'lib' ? 'cur' : '') + '">景點庫</button>' +
      '<button data-mode="video" class="' + (mode === 'video' ? 'cur' : '') + '">影片文章</button>' +
      '<button data-mode="gift" class="' + (mode === 'gift' ? 'cur' : '') + '">伴手禮</button></div>';
  }
  function bindSeg(view) {
    view.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => {
      mode = b.dataset.mode;
      if (mode === 'video') TH.go('#/explore/video'); else if (mode === 'gift') TH.go('#/explore/gift');
      else if (location.hash.startsWith('#/explore/')) TH.go('#/explore'); else render(view);
    }));
  }
  /** 回到「收藏」，條件清掉：剛加的在最上面 */
  function mine() { mode = 'mine'; Object.assign(filter, F0(), { area: '', fresh: false }); if (/^#\/explore\/?$/.test(location.hash)) TH.render(); else TH.go('#/explore'); scrollTo(0, 0); }
  async function render(view, parts) {
    parts = parts || [];
    if (parts[0] === 'video') {
      mode = 'video';
      if (parts[1]) return TH.video.result(view, parts[1]);
      await TH.video.home(view, segHTML()); return bindSeg(view);
    }
    if (parts[0] === 'gift') { mode = 'gift'; await TH.souvenir.render(view, segHTML(), parts); return bindSeg(view); }
    if (mode === 'video' || mode === 'gift') mode = 'mine';
    return mode === 'lib' ? lib(view) : list(view);
  }

  const X = window.TH_TAX, KD = window.TH_KINDS, ic = (n, z) => TH.icon(n, z);
  /* 評分：只用 Google 即時的（後端查，不存進資料庫）。以前的星星是「有幾種語言的維基百科」，會被當成評分，改成文字（使用者 12/27） */
  const known = (pop) => (pop >= 20 ? '國際知名' : pop >= 10 ? '知名' : ''), top = (g) => !!g && g.count >= 3000 && g.rating >= 4.1;
  const rate = (g) => (g && g.rating ? '<span class="gr"><i>★</i> ' + Number(g.rating).toFixed(1) + '<small>（Google ' + Number(g.count).toLocaleString() + ' 則）</small></span>' : '');
  /* ---------- Google 熱門：一個地區一次 20 個，這次開 App 內記著，不存手機 ---------- */
  const HOT = {}, norm = (s) => String(s || '').toLowerCase().replace(/[\s・·()（）「」]/g, '').replace(/[瀧滝]/g, '瀧').replace(/[嶋島]/g, '島'), dkm = (a, b) => TH.plan.km({ lat: +a.lat, lng: +a.lng }, { lat: +b.lat, lng: +b.lng });
  const GT = { sculpture: '建築・街景', nature_preserve: '自然・公園', art_museum: '美術館・博物館', history_museum: '美術館・博物館', museum: '美術館・博物館', art_gallery: '美術館・博物館', park: '自然・公園', national_park: '山岳・展望', garden: '自然・公園', botanical_garden: '自然・公園', shinto_shrine: '神社・寺', buddhist_temple: '神社・寺', place_of_worship: '神社・寺', church: '神社・寺', castle: '城・史蹟', historical_landmark: '城・史蹟', historical_place: '城・史蹟', zoo: '樂園・動物園・水族館', aquarium: '樂園・動物園・水族館', amusement_park: '樂園・動物園・水族館', observation_deck: '見學・展望設施', shopping_mall: '百貨・商場', market: '市場', beach: '海岸・湖泊', lake: '海岸・湖泊', hiking_area: '山岳・展望', mountain_peak: '山岳・展望', hot_spring: '溫泉', public_bath: '溫泉' };
  function join(area, lib, L) {
    lib.forEach((p) => { delete p.g; delete p.rank; }); const extra = [];
    L.forEach((g, i) => {
      const a = norm(g.name), hit = lib.filter((p) => p.lat).map((p) => { const d = dkm(p, g), n = [p.name, p.ja].map(norm).filter((x) => x.length > 1), same = n.some((x) => x === a), part = n.some((x) => a.includes(x) || x.includes(a)); return { p, d, s: same && d < 3 ? 0 : part && d < 1 ? 1 : 9 }; }).filter((q) => q.s < 9 && !q.p.g).sort((x, y) => x.s - y.s || x.d - y.d)[0];
      if (hit) { hit.p.g = g; hit.p.rank = i; hit.p.gid = hit.p.gid || g.gid; }
      else extra.push({ id: 'g:' + g.gid, gid: g.gid, name: g.name, ja: '', cat: GT[g.pt] || X.catOf('景點', g.name), adm: '', area, lat: g.lat, lng: g.lng, pop: 0, desc: '', intro: '', season: '', img: '', status: '未看', g, rank: i, only: true });
    });
    return extra;
  }
  /** 把 Google 熱門併進景點庫：對得到的加評分，對不到的補一張卡，熱門排前面。查不到就照原本的 */
  async function hot(area, lib) {
    try {
      if (!HOT[area]) { const P = lib.filter((p) => p.lat), mid = (k) => P.map((p) => +p[k]).sort((a, b) => a - b)[P.length >> 1]; HOT[area] = (await TH.api('places.hot', P.length ? { area, lat: mid('lat'), lng: mid('lng') } : { area })).places; }
      const base = lib.filter((p) => !p.only), extra = join(area, base, HOT[area]), mine = await TH.docs.list('place'); extra.forEach((p) => { if (mine.some((m) => m.data.gid === p.gid)) p.status = '想去'; });
      return base.concat(extra).sort((a, b) => (a.rank == null ? 99 : a.rank) - (b.rank == null ? 99 : b.rank) || (+b.pop || 0) - (+a.pop || 0));
    } catch (e) { console.warn('Google 熱門', e.message); return lib; }
  }
  const imgUrl = (u) => (u ? String(u).replace(/^http:/, 'https:') + (String(u).includes('?') ? '&' : '?') + 'width=330' : '');

  /* ---------- 類型、停留時間、篩選（收藏和景點庫共用；使用者 12/25） ---------- */
  const INDOOR = /美術館|百貨|伴手禮|藥妝|咖啡|餐廳/;
  /** 一個地點的重點：小類、大類、建議停留（Google 有「大家通常停留」就用那個，沒有就用這一類的一般值）、室內、時段 */
  const facts = (x) => { const c = X.catOf(x.type || x.cat, x.name), own = TH.dwellStay(x.dwell), min = own || X.stay(c); return { cat: c, big: X.CATS[c][0], min, own: !!own, indoor: INDOOR.test(c), slot: X.slot(c), fest: X.isFest(x.name) }; };
  const STAY = [['s', '1 小時內', (m) => m > 0 && m <= 60], ['m', '1～2 小時', (m) => m > 60 && m <= 120], ['l', '2 小時以上', (m) => m > 120]];
  const SEA = ['櫻花', '紅葉', '梅花', '繡球花', '薰衣草', '紫藤', '螢火蟲', '玩水', '滑雪', '樹冰'];
  const F0 = () => ({ sea: '', top: false, kd: '', big: '', cat: '', stay: '', rain: false, hot: false, want: false, next: false, q: '' });
  const pass = (f, x, k) => (!f.kd || KD.of(k.cat) === f.kd) && (!f.big || k.big === f.big) && (!f.cat || k.cat === f.cat) && (!f.stay || STAY.find((q) => q[0] === f.stay)[2](k.min)) && (!f.rain || k.indoor) && (!f.hot || (+x.pop || 0) >= 10 || !!x.g) && (!f.top || top(x.g)) && (!f.sea || String(x.season || '').includes(f.sea)) && (!f.fresh || x._new) && (!f.want || x.status === '想去') && (!f.next || (Array.isArray(x.tags) ? x.tags : []).includes('下次想去')) && (!f.q || [x.name, x.ja, x.adm, x.city, x.area, x.desc, x.intro, x.season, x.note, k.cat, (Array.isArray(x.tags) ? x.tags : []).join(' ')].join(' ').toLowerCase().includes(f.q.toLowerCase()));
  const count = (f) => ['sea', 'top', 'big', 'cat', 'stay', 'rain', 'hot', 'want', 'next'].filter((k) => f[k] && !(k === 'big' && f.cat)).length;
  const tags = (x, k) => '<div class="tgs"><span class="vt">' + esc(k.cat) + '</span>' + (k.min ? '<span class="vt">' + ic('clock', 14) + (k.own ? '停留 ' : '建議 ') + TH.dd.stayTxt(k.min) + '</span>' : '') + (k.indoor ? '<span class="vt">室內</span>' : '') + (k.slot === '早上' || k.slot === '晚上' ? '<span class="vt">' + k.slot + '去</span>' : '') + (k.fest ? '<span class="vt amber">活動，要對日期</span>' : '') + (x.season ? String(x.season).split('；').map((s) => '<span class="vt sea">' + esc(s) + '</span>').join('') : '') + '</div>';
  /** 篩選面板。items：目前這一區全部；數字會跟著條件變 */
  function filterSheet(f, items, lib, done) {
    const c = TH.sheet.open('<div class="v2" id="flt"></div>', null, { onClose: () => done() }), box = TH.$('#flt', c);
    const draw = () => {
      const K = items.map((x) => [x, facts(x)]), n = (p) => K.filter(([x, k]) => pass(Object.assign({}, f, p), x, k)).length, b = (k, v, t, p) => '<button data-k="' + k + '" data-v="' + esc(String(v)) + '" aria-pressed="' + (String(f[k]) === String(v)) + '">' + esc(t) + ' <small>' + n(p) + '</small></button>';
      const bigs = [...new Set(K.map((q) => q[1].big))].sort((a, b) => (a === '其他') - (b === '其他')), cats = f.big ? [...new Set(K.filter((q) => q[1].big === f.big).map((q) => q[1].cat))] : [];
      box.innerHTML = '<h1 class="serif">篩選</h1><h2 class="sec">類型</h2><div class="vchips">' + bigs.map((v) => b('big', v, v, { big: v, cat: '' })).join('') + '</div>' + (cats.length > 1 ? '<div class="vchips sub">' + cats.map((v) => b('cat', v, v, { cat: v })).join('') + '</div>' : '') +
        '<h2 class="sec">建議停留</h2><div class="vchips">' + STAY.map((q) => b('stay', q[0], q[1], { stay: q[0] })).join('') + '</div>' + (SEA.some((v) => K.some((q) => String(q[0].season || '').includes(v))) ? '<h2 class="sec">季節</h2><div class="vchips">' + SEA.filter((v) => K.some((q) => String(q[0].season || '').includes(v))).map((v) => b('sea', v, v, { sea: v })).join('') + '</div>' : '') + '<h2 class="sec">其他</h2><div class="vchips">' + (lib && K.some((q) => q[0].g) ? b('top', true, 'Google 熱門高分', { top: true }) : '') + b('rain', true, '室內，雨天可去', { rain: true }) + (lib ? b('hot', true, '知名景點', { hot: true }) + b('want', true, '已想去', { want: true }) : b('next', true, '下次想去', { next: true })) + '</div>' +
        '<button class="vbtn main" id="f_ok">看 ' + n({}) + ' 個</button>' + (count(f) ? '<button class="vbtn ghost" id="f_no">清除篩選</button>' : '') + '<p class="cap mid">建議停留是這一類的一般時間；有「大家通常停留」資料的會用那個。</p>';
      box.querySelectorAll('[data-k]').forEach((e) => (e.onclick = () => { const k = e.dataset.k, v = e.dataset.v === 'true' ? true : e.dataset.v; f[k] = String(f[k]) === String(v) ? (v === true ? false : '') : v; if (k === 'big') f.cat = ''; draw(); }));
      TH.$('#f_ok', box).onclick = () => { TH.sheet.close(); done(); }; const no = TH.$('#f_no', box); if (no) no.onclick = () => { Object.assign(f, F0(), { q: f.q }); draw(); };
    };
    draw();
  }
  const bar = (f, ph) => '<div class="xbar"><input type="search" id="x_q" placeholder="' + ph + '" value="' + esc(f.q) + '"><button class="vbtn soft" id="x_f">' + ic('sliders-horizontal', 20) + '篩選' + (count(f) ? '<b>' + count(f) + '</b>' : '') + '</button></div>';
  /** 一次只畫 20 張，捲到底再加 */
  const STEP = 20; let watch = null;
  function pour(box, items, one) {
    if (watch) watch.disconnect(); let at = 0; const end = document.createElement('div'); end.className = 'xend'; box.innerHTML = ''; box.appendChild(end);
    const more = () => { const h = items.slice(at, at + STEP).map(one).join(''); at += STEP; end.insertAdjacentHTML('beforebegin', h); if (at >= items.length && watch) watch.disconnect(); };
    watch = new IntersectionObserver((e) => { if (e.some((q) => q.isIntersecting)) more(); }, { rootMargin: '900px' }); more(); if (at < items.length) watch.observe(end);
  }

  /* ---------- 景點庫：存在手機，先顯示上次的，過期才在背景更新 ---------- */
  const OLD = 12 * 36e5, LF = F0(), saveLib = () => TH.meta.set('lib2:' + LIB.area, { at: LIB.at[LIB.area] || TH.now(), places: LIB.places[LIB.area].filter((p) => !p.only).map((p) => { const q = Object.assign({}, p); delete q.g; delete q.rank; return q; }) }); LIB.at = {};
  async function cached(key, api, args, pick, fresh) {
    const c = await TH.meta.get(key); if (c && TH.now() - c.at < OLD) return c.v || c.places;
    const get = async () => { const v = pick(await TH.api(api, args)); return v; };
    if (c) { if (navigator.onLine) get().then((v) => fresh(v)).catch(() => {}); return c.v || c.places; }
    return get().then((v) => { fresh(v, true); return v; });
  }
  let libNo = 0; const SHOP = {};
  /* 洲 → 國家 → 地區，跟足跡地圖一樣（使用者 2026-12-27）。景點庫的地區沒寫國家，外國的列在這裡，其他都是日本 */
  const CT = [['1', '亞洲'], ['2', '歐洲'], ['3', '美洲'], ['4', '大洋洲'], ['5', '非洲']], LC = { 首爾: 'KOR', 釜山: 'KOR', 曼谷: 'THA', 新加坡: 'SGP', 吉隆坡: 'MYS', 河內: 'VNM', 馬尼拉: 'PHL', 琉森: 'CHE', '因特拉肯・少女峰': 'CHE', 策馬特: 'CHE', 蘇黎世: 'CHE', 伯恩: 'CHE', '日內瓦・蒙特勒': 'CHE', 奧克蘭: 'NZL', 威靈頓: 'NZL', 基督城: 'NZL', 羅托魯瓦: 'NZL' }, F = window.TH_FOOT;
  const nat = (area) => LC[area] || 'JPN', cont = (c) => String((F.G.W.r.find((x) => x[0] === c) || [])[3] || 1);
  const auto = (gs) => '<button class="vcard pad lnb gcard" data-gat style="margin-bottom:12px">' + ic('sparkles', 22) + '<span class="grow"><b>每天自動收集</b><small>' + (gs.length ? '收集中：' + esc(gs.map((g) => g.data.name).join('、')) : '選一個國家，每天到 Google 地圖找餐廳、購物、景點') + '</small></span>' + ic('chevron-right', 20) + '</button>';
  const autoBind = (view) => { const b = view.querySelector('[data-gat]'); if (b) b.onclick = () => TH.go('#/gather'); };
  async function lib(view) {
    const s = await TH.settings.all(), no = ++libNo, here = () => no === libNo && view.isConnected && mode === 'lib' && /^#\/explore\/?$/.test(location.hash || '#/explore');
    if (!s.backendUrl) {
      view.innerHTML = segHTML() + '<div class="empty"><div class="big">🗺️</div><p>要先設定雲端同步</p><p class="muted">到「我 › 雲端同步」貼上後端網址和權杖。</p></div>';
      return bindSeg(view);
    }
    if (!LIB.areas) {
      view.innerHTML = segHTML() + '<div class="empty"><p class="muted">讀取景點庫…</p></div>'; bindSeg(view);
      try { LIB.areas = await cached('libareas3', 'places.areas', {}, (r) => r.areas, (v) => { LIB.areas = v; TH.meta.set('libareas3', { at: TH.now(), v }); }); LIB.err = ''; } catch (e) { LIB.err = e.message; LIB.areas = null; }
      if (!here()) return;
      if (!LIB.areas) { view.innerHTML = segHTML() + '<div class="empty"><p>讀不到景點庫</p><p class="muted small">' + esc(LIB.err) + '</p></div>'; return bindSeg(view); }
      LIB.area = LIB.area || (await TH.meta.get('liblast')) || (LIB.areas[0] || {}).area || '';
    }
    if (!LIB.areas.some((a) => a.area === LIB.area)) LIB.area = (LIB.areas[0] || {}).area || '';
    const gat = await TH.docs.list('gather'), gOf = (c) => gat.filter((g) => F.countries(g.data.country)[0] === c), on = gat.filter((g) => TH.gather.live(g.data)); if (!here()) return;
    if (!LIB.cn && !LIB.ct) LIB.cn = nat(LIB.area); if (LIB.cn) LIB.ct = cont(LIB.cn);
    const cs = [...new Set(LIB.areas.map((a) => nat(a.area)).concat(gat.map((g) => F.countries(g.data.country)[0]).filter(Boolean)))].filter((c) => cont(c) === LIB.ct).sort((a, b) => (b === 'JPN') - (a === 'JPN')), got = LIB.cn && LIB.cn !== 'JPN' ? gOf(LIB.cn) : [], mineA = LIB.areas.filter((a) => nat(a.area) === LIB.cn);
    const top = segHTML() + auto(on) + '<div class="v2 geo"><div class="vchips">' + CT.map((c) => '<button data-ct="' + c[0] + '" aria-pressed="' + (c[0] === LIB.ct) + '">' + c[1] + '</button>').join('') + '</div><div class="vchips sub">' + cs.map((c) => '<button data-cn="' + c + '" aria-pressed="' + (c === LIB.cn) + '">' + esc(F.name('W', c)) + '</button>').join('') + '<button data-cn="+">＋ 其他國家</button></div></div>' + (!mineA.length ? '' : '<div class="chips scroll">' + mineA.map((a) => '<button data-la="' + esc(a.area) + '" class="' + (LIB.area === a.area ? 'cur' : '') + '">' + esc(a.area) + ' <span class="muted">' + a.total + '</span></button>').join('') + '</div>') + (mineA.length ? got.map((g) => '<button class="vbtn soft" data-gg="' + g.id + '" style="margin:0 0 10px">看每天收集到的' + esc(g.data.name) + '</button>').join('') : '');
    const pickArea = () => { bindSeg(view); autoBind(view);
      view.querySelectorAll('[data-ct]').forEach((b) => (b.onclick = () => { LIB.ct = b.dataset.ct; LIB.cn = ''; const f = LIB.areas.find((a) => cont(nat(a.area)) === LIB.ct), g = gat.find((q) => cont(F.countries(q.data.country)[0]) === LIB.ct); if (f) { LIB.cn = nat(f.area); LIB.area = f.area; } else if (g) LIB.cn = F.countries(g.data.country)[0]; Object.assign(LF, F0()); lib(view); }));
      view.querySelectorAll('[data-cn]').forEach((b) => (b.onclick = () => { if (b.dataset.cn === '+') return TH.gather.pick({ cont: LIB.ct, c: LIB.ct === '1' ? 'JPN' : '' }); LIB.cn = b.dataset.cn; const f = LIB.areas.find((a) => nat(a.area) === LIB.cn); if (f) { LIB.area = f.area; TH.meta.set('liblast', f.area); } Object.assign(LF, F0()); lib(view); }));
      view.querySelectorAll('[data-gg]').forEach((b) => (b.onclick = () => TH.go('#/gather/' + b.dataset.gg))); view.querySelectorAll('[data-la]').forEach((b) => (b.onclick = () => { LIB.area = b.dataset.la; Object.assign(LF, F0()); TH.meta.set('liblast', LIB.area); lib(view); })); const c = view.querySelector('[data-la].cur'); if (c) c.parentNode.scrollLeft = c.offsetLeft - 100; };
    if (!mineA.length) {   // 這個國家（或這一洲）還沒有景點庫：看每天收集到的，或開始收集
      const gs = LIB.cn ? gOf(LIB.cn) : [], nm = LIB.cn ? F.name('W', LIB.cn) : CT.find((c) => c[0] === LIB.ct)[1];
      view.innerHTML = top + '<div class="v2"><div class="vcard pad mid"><p><b>' + esc(nm) + (gs.length ? '' : '還沒有資料') + '</b></p><p class="cap">' + (gs.length ? '每天從 Google 地圖找到的餐廳、購物和景點' : '選一個國家，之後每天自動到 Google 地圖找餐廳、購物和景點') + '</p>' + (gs.length ? gs.map((g) => '<button class="vbtn main" data-gg="' + g.id + '" style="margin-top:10px">看' + esc(g.data.name) + '</button>').join('') : '<button class="vbtn main" data-cn="+" style="margin-top:10px">選國家</button>') + '</div></div>';
      return pickArea();
    }
    if (!LIB.places[LIB.area]) {
      const area = LIB.area; view.innerHTML = top + '<div class="empty"><p class="muted">讀取「' + esc(area) + '」…</p></div>'; pickArea();
      const put = (v, first) => { LIB.places[area] = v; LIB.at[area] = TH.now(); TH.meta.set('lib2:' + area, { at: TH.now(), places: v }); if (!first && here() && LIB.area === area && scrollY < 200) lib(view); };
      try { LIB.places[area] = await cached('lib2:' + area, 'places.list', { area }, (r) => r.places, put); }
      catch (e) { if (here()) { view.innerHTML = top + '<div class="empty"><p>讀取失敗</p><p class="muted small">' + esc(e.message) + '</p></div>'; pickArea(); } return; }
      if (!here()) return;
    }
    let all = LIB.places[LIB.area];
    view.innerHTML = top + '<div class="v2 xl">' + '<div class="vchips spf kdr" id="l_kd"></div>' + bar(LF, '搜尋名稱、地區') + '<div class="btw xn"><span class="cap" id="x_n"></span><label class="cap"><input type="checkbox" id="l_no"' + (LIB.showNo ? ' checked' : '') + '> 顯示「不去」</label></div><div id="x_l" class="plist"></div><p class="cap">評分是 Google 現在的；景點和介紹來自 Wikidata、維基百科。季節是照維基百科提到的花和活動整理，每年會差一兩週。瑞士由 Claude 查證整理，票價和時間出發前再看官網。按「想去」會同時加進收藏。</p></div>' + (await TH.dd.canEdit() ? '<button class="btn fab" id="l_add">＋ 加店家</button>' : '');
    pickArea();
    const box = TH.$('#x_l', view), a1 = LIB.area, mid = (k) => { const v = all.filter((p) => p.lat).map((p) => +p[k]).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : null; };
    /* 上方的種類（使用者 2027-01-02）。餐廳、咖啡廳、購物景點庫很少，選了就到 Google 地圖找這一區的，只放記憶體 */
    const shops = (k) => (SHOP[a1 + '|' + k] || {}).list || [], base = () => (LF.kd ? all.concat(shops(LF.kd).filter((p) => !all.some((q) => q.gid === p.gid))) : all), kdRow = TH.$('#l_kd', view);
    /* 自己收藏、景點庫沒有的店（加店家、IG 存的）也列在這一區最上面（使用者 2027-01-02：加了一家，在景點庫看不到） */
    const spotsAt = all.filter((p) => p.lat), own = (await TH.docs.list('place')).filter((m) => m.data.gid && !m.data.wd && m.data.lat != null && !all.some((p) => !p.only && p.gid === m.data.gid) && spotsAt.some((p) => TH.plan.km({ lat: +p.lat, lng: +p.lng }, { lat: +m.data.lat, lng: +m.data.lng }) < 12)).map((m) => { const d = m.data; return { id: 'm:' + m.id, own: true, only: true, gid: d.gid, name: d.name, gname: d.gname, ja: '', cat: (d.tags || []).find((t) => X.CATS[t]) || X.catOf(d.type, d.name), type: '', adm: d.city || '', city: d.city, sub: d.area, country: d.country, addr: '', area: a1, lat: d.lat, lng: d.lng, pop: 0, desc: '', intro: '', season: '', img: d.img || '', note: d.note || '', status: '想去' }; }); if (!here()) return;
    const pool = () => { const B = base(); if (!own.length) return B; const at = {}; B.forEach((p) => { if (p.gid) at[p.gid] = p; }); own.forEach((p) => { const q = at[p.gid]; if (q) { p.g = q.g; p.addr = p.addr || q.addr; } }); return own.concat(B.filter((p) => !(p.only && own.some((q) => q.gid === p.gid)))); };
    const drawKd = () => { const n = {}; all.concat(own).forEach((p) => { if (!LIB.showNo && p.status === '不去') return; const k = KD.of(facts(p).cat); if (k) n[k] = (n[k] || 0) + 1; }); const x0 = kdRow.scrollLeft; kdRow.innerHTML = '<button data-kd="" aria-pressed="' + !LF.kd + '">全部</button>' + KD.chips(n, LIB.ct === '1').map((c) => '<button data-kd="' + c.k + '" aria-pressed="' + (LF.kd === c.k) + '">' + esc(c.t) + '</button>').join(''); kdRow.scrollLeft = x0; const c = kdRow.querySelector('[aria-pressed=true]'); if (LF.kd && c) kdRow.scrollLeft = c.offsetLeft - (kdRow.clientWidth - c.offsetWidth) / 2; };
    kdRow.onclick = (e) => { const b = e.target.closest('[data-kd]'); if (!b) return; LF.kd = b.dataset.kd; LF.big = LF.cat = ''; drawKd(); fill(); near(LF.kd); };
    const near = async (k) => {
      const d = KD.get(k), key = a1 + '|' + k; if (!d || !d.live || SHOP[key]) return;
      SHOP[key] = { list: [], wait: true }; fill();
      try { const mine = await TH.docs.list('place'), r = await TH.api('places.find', { q: a1.replace(/・/g, ' ') + ' ' + d.word, lat: mid('lat'), lng: mid('lng'), n: 20 }); SHOP[key] = { list: r.places.filter((g) => !/^CLOSED/.test(g.status) && KD.of(TH.gadd.catOf(g, k)) === k).sort((x, y) => (y.rating || 0) * Math.log(10 + (y.count || 0)) - (x.rating || 0) * Math.log(10 + (x.count || 0))).map((g) => ({ id: 'g:' + g.gid, gid: g.gid, name: g.name, gname: g.gname, ja: '', cat: TH.gadd.catOf(g, k), adm: g.city || '', city: g.city, sub: g.area, country: g.country, addr: g.addr, area: a1, lat: g.lat, lng: g.lng, pop: 0, desc: '', intro: '', season: '', img: '', status: mine.some((m) => m.data.gid === g.gid) ? '想去' : '未看', g, only: true })) }; }
      catch (x) { console.warn('找店家', x.message); delete SHOP[key]; if (here()) TH.toast('Google 地圖查不到：' + x.message, 3500); }
      if (here() && LIB.area === a1 && LF.kd === k) fill();
    };
    const fill = () => { if (!box.isConnected) return; const L = pool().filter((p) => (LIB.showNo || p.status !== '不去') && pass(LF, p, facts(p))), wait = (SHOP[a1 + '|' + LF.kd] || {}).wait; TH.$('#x_n', view).textContent = wait ? '到 Google 地圖找「' + a1 + '」的' + KD.get(LF.kd).t + '…' : L.length + ' 個，熱門的在前面'; if (L.length) pour(box, L, pcard); else { if (watch) watch.disconnect(); box.innerHTML = wait ? '' : '<div class="vcard pad mid"><p class="cap">沒有符合的，放寬條件看看</p></div>'; } };
    drawKd(); fill(); if (LF.kd) near(LF.kd); bindBar(view, LF, pool, true, fill, () => lib(view));
    { const ad = TH.$('#l_add', view); if (ad) ad.onclick = () => TH.gadd.open({ area: a1, lat: mid('lat'), lng: mid('lng'), done: (cat) => { if (!here()) return; Object.assign(LF, F0()); LF.kd = KD.of(cat) || ''; lib(view); scrollTo(0, 0); } }); }
    { const a0 = LIB.area; hot(a0, all).then((v) => { if (v === all || !here() || LIB.area !== a0) return; all = v; drawKd(); if (scrollY < 200) fill(); }); }
    TH.$('#l_no', view).onchange = (e) => { LIB.showNo = e.target.checked; drawKd(); fill(); };
    box.onclick = (e) => {
      const b = e.target.closest('[data-want],[data-no],[data-gp]'); if (!b) return; const p = pool().find((x) => x.id === (b.dataset.want || b.dataset.no || b.dataset.gp)); if (!p) return;
      if (b.dataset.gp) return TH.gplace(Object.assign({}, p, { wd: p.only ? '' : p.id }), (gid) => { p.gid = gid; }); mark(p, b.dataset.want ? '想去' : '不去', b.closest('.pcd'));
    };
  }
  /** 給「加行程」用：這趟地區的景點庫（有存過就不用等） */
  async function library(o) {
    const areas = LIB.areas || (await cached('libareas3', 'places.areas', {}, (r) => r.areas, (v) => TH.meta.set('libareas3', { at: TH.now(), v }))), want = ((o.d.plan && o.d.plan.areas) || []).concat(String(o.d.city || '').split(/[、,，\/ ]+/)).filter(Boolean), out = [];
    for (const a of areas.filter((x) => want.some((w) => x.area.includes(w) || w.includes(x.area.split('・')[0]))).slice(0, 4)) out.push(...(LIB.places[a.area] = LIB.places[a.area] || (await cached('lib2:' + a.area, 'places.list', { area: a.area }, (r) => r.places, (v) => TH.meta.set('lib2:' + a.area, { at: TH.now(), places: v })))));
    return out;
  }
  /** 給引導規劃用：地區、某一區的景點。探索頁存過就不用再等後端（使用者 2026-12-29） */
  const areas = async () => LIB.areas || cached('libareas3', 'places.areas', {}, (r) => r.areas, (v) => TH.meta.set('libareas3', { at: TH.now(), v }));
  const spots = async (area) => LIB.places[area] || cached('lib2:' + area, 'places.list', { area }, (r) => r.places, (v) => TH.meta.set('lib2:' + area, { at: TH.now(), places: v }));
  TH.explore = { mine, areas, spots, facts, pass, count, F0, filterSheet, library, hot, rate, top, tags, about, imgUrl, bar, pour, bindBar };
  function bindBar(view, f, items, isLib, fill, redraw) {
    const q = TH.$('#x_q', view); q.oninput = () => { f.q = q.value.trim(); clearTimeout(q._t); q._t = setTimeout(fill, 200); };
    TH.$('#x_f', view).onclick = () => filterSheet(f, items(), isLib, redraw);
  }
  /** 先改畫面再存；存失敗才改回來。只重畫這一張卡片 */
  async function mark(p, to, el) {
    if (p.only) return markG(p, to, el);
    const was = p.status, next = was === to ? '未看' : to, paint = () => { if (el && el.isConnected) { const t = document.createElement('div'); t.innerHTML = pcard(p); const n = t.firstElementChild; el.replaceWith(n); el = n; } };
    p.status = next; paint();
    try {
      await TH.api('places.mark', { id: p.id, status: next });
      if (next === '想去') {
        const mine = await TH.docs.list('place');
        if (!mine.some((x) => x.data.wd === p.id)) await TH.docs.save('place', { name: p.name, type: CAT_TO_TYPE[p.cat] || '景點', country: LC[p.area] ? F.name('W', LC[p.area]) : '', city: p.adm || '', area: p.area || '', note: [p.desc, p.note].filter(Boolean).join('。'), tags: [p.cat], shots: [], url: p.wiki || '', img: p.img ? imgUrl(p.img) : '', lat: p.lat || null, lng: p.lng || null, wd: p.id, dwell: p.dwell || null, status: '已確認', source: 'wikidata' }, { trip: null });
        TH.toast('已加進收藏');
      }
      saveLib();
    } catch (e) { p.status = was; paint(); TH.toast('失敗：' + e.message); }
  }
  /** 只有 Google 有、景點庫沒有的：想去就直接存進收藏 */
  async function markG(p, to, el) {
    const on = p.status === to; p.status = on ? '未看' : to; const t = document.createElement('div'); t.innerHTML = pcard(p); if (el && el.isConnected) el.replaceWith(t.firstElementChild);
    const mine = (await TH.docs.list('place')).find((x) => x.data.gid === p.gid);
    if (to === '想去' && !on && !mine) { await TH.gadd.save(Object.assign({}, p, { country: p.country || (LC[p.area] ? F.name('W', LC[p.area]) : ''), city: p.city || p.area || '', area: p.sub || p.area || '' })); TH.toast('已加進收藏'); }
    if (to === '想去' && on && mine) { await TH.docs.remove(mine.id); TH.toast('已從收藏拿掉'); }
  }
  /* 翻譯偶爾會整句留在日文，那種就不顯示 */
  const jp = (s) => (String(s || '').match(/[ぁ-ん]/g) || []).length > 5;
  function about(p) { return (jp(p.intro) ? '' : p.intro) || (/[ぁ-んァ-ヶ]/.test(p.desc || '') ? '' : p.desc || ''); }
  function pcard(p) {
    const k = facts(p), pop = Number(p.pop) || 0;
    return '<div class="vcard pcd' + (p.status === '不去' ? ' off' : '') + '"><div class="pt">' + (!p.img ? TH.look.thumb({ name: p.name, cat: k.cat }, 24) : '') + (p.img ? '<img class="th" loading="lazy" decoding="async" width="84" height="84" src="' + esc(imgUrl(p.img)) + '" alt="" onerror="this.remove()">' : '') + '<div class="grow"><small>' + esc([p.adm || p.area, known(pop)].filter(Boolean).join('，')) + (top(p.g) ? ' <em class="hotb">熱門</em>' : '') + (p.own ? ' <em class="hotb">已收藏</em>' : '') + '</small><b>' + esc(p.name) + '</b>' + (p.addr ? '<small>' + esc(p.addr) + '</small>' : '') + (p.ja && p.ja !== p.name ? '<small>' + esc(p.ja) + '</small>' : '') + rate(p.g) + '</div></div>' + tags(p, k) + (about(p) ? '<p class="nt">' + esc(about(p)) + '</p>' : '') + (p.note ? '<p class="cap" style="white-space:pre-line">' + esc(p.note) + '</p>' : '') +
      '<div class="pa"><button data-want="' + esc(p.id) + '" aria-pressed="' + (p.status === '想去') + '">' + ic(p.status === '想去' ? 'check' : 'plus', 18) + '想去</button>' + (p.only ? '' : '<button data-no="' + esc(p.id) + '" aria-pressed="' + (p.status === '不去') + '">' + ic('x', 18) + '不去</button>') + '<details><summary>' + ic('ellipsis', 18) + '更多</summary><div class="qs"><button class="btn sec small" data-gp="' + esc(p.id) + '">Google 評論</button><a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.ja || p.name) + '">Google 地圖</a>' + (p.wiki ? '<a target="_blank" rel="noopener" href="' + esc(p.wiki) + '">維基百科</a>' : '') + (/^https?:/.test(p.web || '') ? '<a target="_blank" rel="noopener" href="' + esc(p.web) + '">官網</a>' : '') + '</div></details></div></div>';
  }

  const platformOf = (url) => {
    if (!url) return '';
    if (/instagram\.com/.test(url)) return 'Instagram';
    if (/threads\.(com|net)/.test(url)) return 'Threads';
    if (/facebook\.com|fb\.me/.test(url)) return 'Facebook';
    if (/youtu\.?be/.test(url)) return 'YouTube';
    return '網頁';
  };

  /** 編號裡有建立時間（ULID）：近 7 天加進來的 */
  const born = (id) => [...String(id).split('_').pop().slice(0, 10)].reduce((t, c) => t * 32 + '0123456789ABCDEFGHJKMNPQRSTVWXYZ'.indexOf(c), 0), isNew = (id) => TH.now() - born(id) < 7 * 864e5;
  let whereOf = () => '', noAdd = false;
  async function list(view) {
    const all = await TH.docs.list('place');
    const areas = [...new Set(all.map((p) => p.data.city).filter(Boolean))];
    const flat = all.map((p) => Object.assign({}, p.data, { _p: p, _new: isNew(p.id) })), shownOf = () => flat.filter((d) => (!filter.area || d.city === filter.area) && pass(filter, d, facts(d))).map((d) => d._p);
    whereOf = await TH.fit.where(); const canEd = await TH.dd.canEdit(); noAdd = !canEd;
    const nw = flat.filter((d) => d._new).length, on = (await TH.docs.list('gather')).filter((g) => TH.gather.live(g.data)), hub = await TH.settings.get('backendUrl'); if (!nw) filter.fresh = false;
    view.innerHTML = segHTML() + (hub ? auto(on) : '') + (areas.length ? '<div class="chips scroll"><button data-a="" class="' + (filter.area ? '' : 'cur') + '">全部</button>' + (nw ? '<button data-new class="' + (filter.fresh ? 'cur' : '') + '">近 7 天新增 ' + nw + '</button>' : '') +
        areas.map((a) => '<button data-a="' + esc(a) + '" class="' + (filter.area === a ? 'cur' : '') + '">' + esc(a) + '</button>').join('') + '</div>' : '') +
      (all.length ? '<div class="v2 xl">' + bar(filter, '搜尋名稱、地區、標籤') + (canEd ? '<button class="vbtn soft" id="x_fit" style="margin:10px 0 2px">' + TH.icon('calendar-days', 20) + '把收藏排進行程</button><button class="vbtn soft" id="x_gad" style="margin:8px 0 2px">' + TH.icon('map-pin', 20) + '從 Google 地圖加</button>' : '') + '<span class="cap xn" id="x_n"></span><div class="plist" id="x_l"></div></div>' :
        '<div class="empty"><div class="big">📌</div><p>口袋名單是空的</p><p class="muted">在 IG、脆、FB 看到想去的店或景點，按「＋ 收藏」把網址和截圖存進來。</p></div>') +
      '<button class="btn fab" id="add">＋ 收藏</button>';
    const fill = () => { const L = shownOf(), box = TH.$('#x_l', view); if (!box) return; TH.$('#x_n', view).textContent = L.length + ' 個收藏'; if (L.length) pour(box, L, card); else { if (watch) watch.disconnect(); box.innerHTML = '<div class="vcard pad mid"><p class="cap">沒有符合的，放寬條件看看</p></div>'; } };
    if (all.length) { fill(); bindBar(view, filter, () => flat.filter((d) => !filter.area || d.city === filter.area), false, fill, () => list(view)); }
    dwellSweep(view);
    autoBind(view); const nb = view.querySelector('[data-new]'); if (nb) nb.onclick = () => { filter.fresh = !filter.fresh; list(view); };
    view.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { filter.area = b.dataset.a; list(view); }));
    const lb = TH.$('#x_l', view); if (lb) lb.onclick = async (e) => {
      const b = e.target.closest('[data-edit],[data-loc],[data-share],[data-ok],[data-del],[data-fit]'); if (!b) return; const v = b.dataset; if (v.fit) return TH.fit.start(v.fit);
      if (v.edit) { e.preventDefault(); return edit(await TH.docs.get(v.edit)); } if (v.loc) return locate(await TH.docs.get(v.loc)); if (v.share) { e.preventDefault(); return sharePlace(await TH.docs.get(v.share)); }
      if (v.ok) { await TH.docs.patch(v.ok, { status: '已確認' }); return list(view); } if (confirm('刪除這筆收藏？')) { await TH.docs.remove(v.del); list(view); }
    };
    TH.$('#add', view).onclick = () => edit(); const fb = TH.$('#x_fit', view); if (fb) fb.onclick = () => TH.fit.start(); const gb = TH.$('#x_gad', view); if (gb) gb.onclick = () => TH.gadd.open({ done: () => mine() });
    bindSeg(view);
  }

  function card(p) {
    const d = p.data, ic = TH.icon, img = d.img || ((d.shots || [])[0] ? TH.fileUrl(d.shots[0]) : ''), art = TH.look.art(d), sc = art ? '' : TH.look.sceneOf(d);
    const fresh = d.status === '待確認' && d.source === 'shortcut', costs = d.costs || (d.cost ? [d.cost] : []);
    const more = [...costs.map((x) => (x.label ? x.label + ' ' : '') + TH.costText(x)), ...(d.tags || []).filter((t) => t !== '捷徑' && !X.CATS[t] && X.catOf(t, '') === '其他')].filter(Boolean);
    return '<div class="vcard pcd">' + (fresh ? '<div class="note amber sm">' + ic('sparkles', 18) + '<span>捷徑自動加入，地點對嗎？</span><button data-ok="' + esc(p.id) + '">對</button><button data-del="' + esc(p.id) + '">刪除</button></div>' : '') +
      '<div class="pt">' + (img || sc ? '<img class="th" src="' + esc(img || sc) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : TH.look.thumb(d, 24)) + '<div class="grow"><small>' + esc([d.type, d.city, d.area].filter(Boolean).join('，')) + (isNew(p.id) ? ' <span class="vt amber">新增</span>' : '') + '</small><b>' + esc(d.name) + '</b></div></div>' +
      (d.note ? '<p class="nt">' + esc(d.note) + '</p>' : '') + tags(d, facts(d)) + (more.length ? '<div class="tgs">' + more.map((x) => '<span class="vt">' + esc(x) + '</span>').join('') + '</div>' : '') +
      ((d.shots || []).length > 1 ? '<div class="thumbs">' + d.shots.map((s) => '<img src="' + esc(TH.fileUrl(s)) + '" alt="收藏截圖">').join('') + '</div>' : '') +
      (whereOf(p) ? '<p class="cap ftw">' + ic('check', 16) + '已在 ' + esc(whereOf(p)) + '</p>' : '') +
      '<div class="pa">' + (d.gid || d.lat != null ? (noAdd || !TH.fit.can(d) || whereOf(p).startsWith('Day') ? '' : '<button data-fit="' + esc(p.id) + '">' + ic('calendar-days', 18) + '加進行程</button>') : '') + (d.gid ? '<a href="' + esc(mapsLink(d)) + '" target="_blank" rel="noopener">' + ic('map-pin', 18) + '地圖</a>' : '<button class="hot" data-loc="' + esc(p.id) + '">' + ic('map-pin', 18) + '幫它定位</button>') + '<details><summary>' + ic('ellipsis', 18) + '更多</summary><div class="qs"><a href="#" data-edit="' + esc(p.id) + '">修改</a>' + (d.url ? '<a href="' + esc(TH.href(d.url)) + '" target="_blank" rel="noopener">原貼文（' + esc(platformOf(d.url)) + '）</a>' : '') +
      TH.quickSearch(d.name, d.city).filter((x) => !(d.gid && /地圖/.test(x[0]))).map((x) => '<a href="' + esc(x[1]) + '" target="_blank" rel="noopener">' + x[0] + '</a>').join('') + '<a href="#" data-share="' + esc(p.id) + '">分享</a></div></details></div></div>';
  }

  function mapsLink(d) {
    if (d.gid) return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(d.gname || d.name) + '&query_place_id=' + encodeURIComponent(d.gid);
    const q = d.lat != null && d.lng != null ? d.lat + ',' + d.lng : [d.name, d.chain, d.city, d.country].filter(Boolean).join(' ');
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
  }

  function sharePlace(p) {
    const d = p.data;
    const lines = [d.name, [d.type, d.city, d.area].filter(Boolean).join('・'), d.note, 'Google 地圖：' + mapsLink(d), d.url ? '原貼文：' + d.url : ''];
    TH.share({ title: d.name, text: lines.filter(Boolean).join('\n') });
  }

  const DRAFT = 'placeDraft';

  const EU_CUR = { 法國: 'EUR', 德國: 'EUR', 義大利: 'EUR', 西班牙: 'EUR', 葡萄牙: 'EUR', 荷蘭: 'EUR', 比利時: 'EUR', 奧地利: 'EUR', 希臘: 'EUR', 芬蘭: 'EUR', 愛爾蘭: 'EUR', 克羅埃西亞: 'EUR', 斯洛維尼亞: 'EUR',
    英國: 'GBP', 瑞士: 'CHF', 捷克: 'CZK', 匈牙利: 'HUF', 丹麥: 'DKK', 瑞典: 'SEK', 挪威: 'NOK', 波蘭: 'PLN', 冰島: 'ISK', 土耳其: 'TRY' };
  const CURS = ['JPY', 'TWD', 'KRW', 'THB', 'USD', 'EUR', 'SGD', 'MYR', 'VND', 'PHP', 'HKD', 'CNY', 'GBP', 'CHF', 'CZK', 'HUF', 'DKK', 'SEK', 'NOK', 'PLN', 'ISK', 'TRY'];
  const CUR_NAME = { JPY: '円', TWD: '元', KRW: '₩', THB: '฿', USD: 'US$', EUR: '€', SGD: 'S$', MYR: 'RM', VND: '₫', PHP: '₱', HKD: 'HK$', CNY: '人民幣', GBP: '£', CHF: 'CHF', CZK: 'Kč', HUF: 'Ft', DKK: 'DKK', SEK: 'SEK', NOK: 'NOK', PLN: 'zł', ISK: 'ISK', TRY: '₺' };
  const GSTATUS = { CLOSED_TEMPORARILY: '⚠️ 暫停營業', CLOSED_PERMANENTLY: '❌ 已歇業' };
  TH.costText = (c) => (c && c.amt ? (c.cur === 'TWD' ? 'NT$' + Number(c.amt).toLocaleString() : Number(c.amt).toLocaleString() + ' ' + (CUR_NAME[c.cur] || c.cur)) + (c.per === 'group' ? '／全部' : '／人') : '');

  /** Google 地點候選清單（共用：收藏表單、定位、截圖辨識） */
  function candList(box, list, onPick, curGid) {
    box.innerHTML = list.length ? list.map((x, i) => '<button type="button" class="opt" data-k="' + i + '" style="width:100%;text-align:left"><span><b>' + esc(x.gname) + '</b>' +
      (x.gtype ? ' <span class="small muted">' + esc(x.gtype) + '</span>' : '') + '<br><span class="small muted">' + esc(x.addr) + '</span>' +
      (GSTATUS[x.status] ? '<br><span class="small">' + GSTATUS[x.status] + '</span>' : '') + '</span><span class="small">' + (x.gid === curGid ? '✓' : '選') + '</span></button>').join('') +
      '<p class="small muted" style="margin:4px 0 0">資料來源：Google 地圖</p>'
      : '<p class="small muted">Google 地圖上沒有找到，換個關鍵字試試（加分店名、城市，或用當地語言）。</p>';
    box.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => onPick(list[+b.dataset.k])));
  }
  async function gsearch(q) { return (await TH.api('places.search', { q })).cands; }
  const pickData = (x) => ({ gid: x.gid, gname: x.gname, lat: x.lat, lng: x.lng, geoAt: Date.now(), geoSrc: 'google' });

  /** 同一個 Google 地點已經收藏過 → 問要不要合併（避免口袋名單重複） */
  async function mergeIfDup(gid, selfId, data) {
    if (!gid) return false;
    const other = (await TH.docs.list('place')).find((p) => p.id !== selfId && p.data.gid === gid);
    if (!other) return false;
    if (!confirm('「' + other.data.name + '」已經在口袋名單裡了。\n要把這筆的筆記、截圖、費用合併過去嗎？（按取消會留兩筆）')) return false;
    const o = other.data, uniq = (a) => [...new Set(a.filter(Boolean))];
    await TH.docs.saveForm('place', other, Object.assign({}, o, {
      note: uniq([o.note, data.note]).join('\n'), shots: uniq((o.shots || []).concat(data.shots || [])).slice(0, 3),
      costs: (o.costs || []).concat((data.costs || []).filter((c) => !(o.costs || []).some((x) => x.label === c.label && x.amt === c.amt))),
      tags: uniq((o.tags || []).concat(data.tags || [])), url: o.url || data.url || '', img: o.img || data.img || '', status: '已確認',
    }), { trip: null });
    if (selfId) await TH.docs.remove(selfId);
    TH.toast('已合併到「' + o.name + '」');
    return true;
  }

  /** 只做定位（卡片上的「📍 定位」） */
  function locate(doc) {
    const d = doc.data;
    const c = TH.sheet.open('<h3>📍 定位：' + esc(d.name) + '</h3><div class="row" style="gap:6px"><input type="search" id="l_q" class="grow" value="' + esc([d.name, d.city].filter(Boolean).join(' ')) + '"><button class="btn small" id="l_go">搜尋</button></div><div id="l_list" style="margin-top:8px"></div>');
    const run = async () => {
      const box = TH.$('#l_list', c); box.innerHTML = '<p class="muted small">搜尋中…</p>';
      try {
        candList(box, await gsearch(TH.$('#l_q', c).value.trim()), async (x) => {
          if (await mergeIfDup(x.gid, doc.id, d)) { TH.sheet.close(); return TH.render(); }
          await TH.docs.saveForm('place', doc, Object.assign({}, d, pickData(x), { country: d.country || x.country, city: d.city || x.city, area: d.area || x.area,
            name: /^（待確認）/.test(d.name) ? x.gname : d.name, status: '已確認' }), { trip: null });
          TH.sheet.close(); TH.toast('已定位'); TH.render();
        }, d.gid);
      } catch (e) { box.innerHTML = '<p class="small">搜尋失敗：' + esc(e.message) + '</p>'; }
    };
    TH.$('#l_go', c).onclick = run; TH.$('#l_q', c).onkeydown = (e) => { if (e.key === 'Enter') run(); };
    run();
  }

  function edit(doc) {
    const d = Object.assign({ shots: [], tags: [] }, doc && doc.data);
    let shots = d.shots.slice();
    let geo = { lat: d.lat, lng: d.lng, gid: d.gid || '', gname: d.gname || '', geoAt: d.geoAt || 0, geoSrc: d.geoSrc || '' };
    let costs = (d.costs || (d.cost ? [Object.assign({ label: '門票' }, d.cost)] : [])).map((x) => Object.assign({}, x));
    TH.sheet.open(
      '<h3>' + (doc ? '修改收藏' : '收藏地點') + '</h3>' +
      '<div id="p_draft"></div>' +
      '<div class="findbox"><div class="small" style="font-weight:700;margin-bottom:6px">① 找地點（Google 地圖）</div>' +
      '<div class="row" style="gap:6px"><input type="search" id="p_q" class="grow" placeholder="店名或景點，例如 A-price 難波" enterkeyhint="search"><button type="button" class="btn small" id="p_go">搜尋</button></div>' +
      '<div class="row" style="gap:6px;margin-top:6px"><label class="btn sec small" style="flex:1;text-align:center">📷 從截圖辨識<input type="file" id="p_shotai" accept="image/*" multiple hidden></label>' +
      '<button type="button" class="btn sec small" id="p_paste" style="flex:1">📋 貼上網址</button></div>' +
      '<div id="p_found"></div><div id="p_cands" style="margin-top:6px"></div></div>' +
      '<label class="f"><span>名稱</span><input type="text" id="p_name" value="' + esc(d.name || '') + '"></label>' +
      '<div><label class="f"><span>類型</span><select id="p_type">' + TYPES.map((t) => '<option' + (t === d.type ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
      '</div><div class="f"><span>預估費用（可以多項：門票、特展、套餐…）</span><div id="p_costs"></div><button type="button" class="btn sec small" id="p_cadd">＋ 加一項</button></div>' +
      '<label class="f"><span>筆記（推薦品項、注意事項）</span><textarea id="p_note" rows="3">' + esc(d.note || '') + '</textarea></label>' +
      '<label class="f"><span>標籤（用空格分開）</span><input type="text" id="p_tags" value="' + esc(d.tags.join(' ')) + '" placeholder="拉麵 要排隊 早上去"></label>' +
      '<details' + (d.url || shots.length ? ' open' : '') + '><summary class="small" style="margin:6px 0">更多：原貼文網址、截圖、地區、連鎖店</summary>' +
      '<label class="f"><span>貼文或網頁網址（IG、脆、FB、YouTube、Google 地圖）</span><input type="url" id="p_url" value="' + esc(d.url || '') + '" placeholder="貼上網址"></label>' +
      '<label class="f"><span>截圖（最多 3 張）</span><input type="file" id="p_shots" accept="image/*" multiple></label><div class="thumbs" id="p_thumbs"></div>' +
      '<div class="grid3"><label class="f"><span>國家</span><input type="text" id="p_country" value="' + esc(d.country || '') + '"></label>' +
      '<label class="f"><span>縣市</span><input type="text" id="p_city" value="' + esc(d.city || '') + '"></label>' +
      '<label class="f"><span>地區</span><input type="text" id="p_area" value="' + esc(d.area || '') + '"></label></div>' +
      '<label class="f"><span>連鎖店或所屬百貨（可空白）</span><input type="text" id="p_chain" value="' + esc(d.chain || '') + '" placeholder="例如 阪急百貨梅田本店 B1"></label></details>' +
      '<div class="row" style="margin-top:10px"><button class="btn sec" id="p_cancel" style="flex:1">取消</button><button class="btn" id="p_save" style="flex:2">儲存</button></div>' +
      (doc ? '<button class="btn sec block" id="p_del" style="margin-top:8px;color:var(--bad)">刪除</button>' : ''),
      (c) => {
        const F = ['url', 'name', 'country', 'city', 'area', 'type', 'chain', 'tags', 'note'];
        const $ = (id) => TH.$('#p_' + id, c);
        const defCur = () => (costs[0] && costs[0].cur) || ({ 日本: 'JPY', 韓國: 'KRW', 南韓: 'KRW', 泰國: 'THB', 台灣: 'TWD', 新加坡: 'SGD', 馬來西亞: 'MYR', 越南: 'VND', 菲律賓: 'PHP', ...EU_CUR }[$('country').value.trim()] || 'JPY');
        const readCosts = () => { c.querySelectorAll('#p_costs .crow').forEach((r, i) => { costs[i] = { label: r.querySelector('.cl').value.trim(), amt: parseFloat(r.querySelector('.ca').value) || 0, cur: r.querySelector('.cc').value, per: r.querySelector('.cp').value }; }); return costs; };
        const drawCosts = () => {
          $('costs').innerHTML = costs.map((x, i) => '<div class="crow"><input class="cl" placeholder="項目" value="' + esc(x.label || '') + '" list="p_clist">' +
            '<input class="ca" type="number" inputmode="decimal" placeholder="金額" value="' + esc(x.amt || '') + '">' +
            '<select class="cc">' + CURS.map((k) => '<option value="' + k + '"' + (k === x.cur ? ' selected' : '') + '>' + (CUR_NAME[k] || k) + '</option>').join('') + '</select>' +
            '<select class="cp"><option value="person"' + (x.per !== 'group' ? ' selected' : '') + '>每人</option><option value="group"' + (x.per === 'group' ? ' selected' : '') + '>全部</option></select>' +
            '<button type="button" class="cx" data-cx="' + i + '" aria-label="刪除這項">✕</button></div>').join('') +
            '<datalist id="p_clist"><option>門票</option><option>特展</option><option>套票</option><option>餐費</option><option>體驗</option><option>交通</option><option>停車</option></datalist>';
          c.querySelectorAll('[data-cx]').forEach((b) => (b.onclick = () => { readCosts(); costs.splice(+b.dataset.cx, 1); drawCosts(); }));
        };
        const read = () => { const o = {}; F.forEach((k) => (o[k] = $(k).value)); o.shots = shots; o.geo = geo; o.costs = readCosts(); return o; };
        const fill = (o) => { F.forEach((k) => { if (o[k] != null) $(k).value = o[k]; }); shots = (o.shots || []).slice(); if (o.geo) geo = o.geo; costs = o.costs || []; drawCosts(); drawThumbs(); drawFound(); };
        const hasInput = () => { const o = read(); return F.some((k) => k !== 'type' && String(o[k] || '').trim()) || shots.length || o.costs.some((x) => x.amt); };
        drawCosts();
        $('cadd').onclick = () => { readCosts(); costs.push({ label: costs.length ? '' : '門票', amt: '', cur: defCur(), per: 'person' }); drawCosts(); const ins = c.querySelectorAll('#p_costs .cl'); ins[ins.length - 1].focus(); };

        const drawFound = () => {
          $('found').innerHTML = geo.gid ? '<div class="found">📍 <b>' + esc(geo.gname || $('name').value) + '</b><span class="small muted">　已在 Google 地圖定位，可以排路線</span> <button type="button" class="btn sec small" id="p_unpin">重找</button></div>'
            : geo.lat != null ? '<div class="found warn">📍 有大概位置（非 Google）。建議用上面搜尋重新定位。</div>'
            : (doc ? '<div class="found warn">⚠️ 還沒定位：排行程算不到路線。請用上面搜尋。</div>' : '');
          const u = TH.$('#p_unpin', c); if (u) u.onclick = () => { $('q').value = $('name').value; $('q').focus(); doSearch(); };
        };
        const apply = (x, extra) => {
          geo = pickData(x);
          if (!$('name').value.trim() || /^（待確認）/.test($('name').value)) $('name').value = (extra && extra.name) || x.gname;
          if (x.kind && (!doc || !d.type || d.type === '其他')) $('type').value = TYPES.includes(extra && extra.type) ? extra.type : x.kind;
          ['country', 'city', 'area'].forEach((k) => { if (x[k]) $(k).value = x[k]; });
          if (extra) {
            const add = [extra.items ? '推薦：' + extra.items : '', extra.tips ? '注意：' + extra.tips : ''].filter(Boolean).join('\n');
            if (add && !$('note').value.includes(add)) $('note').value = [$('note').value.trim(), add].filter(Boolean).join('\n');
            const m = String(extra.price || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
            if (m && !readCosts().some((x) => x.amt)) {
              const cur = /円|¥|yen/i.test(extra.price) ? 'JPY' : /NT|台幣|元/.test(extra.price) ? 'TWD' : /₩|원|韓元/.test(extra.price) ? 'KRW' : /฿|泰銖/.test(extra.price) ? 'THB' : /€|歐元/.test(extra.price) ? 'EUR' : /£|英鎊/.test(extra.price) ? 'GBP' : defCur();
              costs = [{ label: x.kind === '餐廳' || x.kind === '咖啡甜點' ? '餐費' : '門票', amt: +m[1], cur, per: 'person' }]; drawCosts();
            }
          }
          $('cands').innerHTML = ''; drawFound(); TH.toast('已定位：' + x.gname);
        };
        const doSearch = async () => {
          const q = $('q').value.trim() || $('name').value.trim();
          if (!q) return TH.toast('先輸入店名或景點');
          $('cands').innerHTML = '<p class="muted small">搜尋中…</p>';
          try { candList($('cands'), await gsearch(q), (x) => apply(x), geo.gid); }
          catch (e) { $('cands').innerHTML = '<p class="small">搜尋失敗：' + esc(e.message) + '（要先到「我 › 雲端同步」設定）</p>'; }
        };
        $('go').onclick = doSearch;
        $('q').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } };

        // 截圖辨識：AI 讀出店名 → Google 定位；同時把截圖存進收藏
        $('shotai').onchange = async (e) => {
          const files = [...e.target.files].slice(0, 3); if (!files.length) return;
          const imgs = [];
          for (const f of files) { const u = await TH.shrinkImage(f, 1100); imgs.push(u); if (shots.length < 3) shots.push(u); }
          drawThumbs();
          $('cands').innerHTML = '<p class="muted small">AI 正在讀截圖、到 Google 地圖找位置…（約 10 秒）</p>';
          try {
            const r = await TH.api('ai.shot', { images: imgs, hint: $('city').value.trim() });
            const ps = r.places.filter((p) => p.cands.length);
            if (!r.places.length) { $('cands').innerHTML = '<p class="small">截圖裡看不出店名，請直接在上面輸入搜尋。</p>'; return; }
            if (r.places.length === 1 && ps.length === 1) return apply(ps[0].cands[0], ps[0]);
            $('cands').innerHTML = '<p class="small" style="margin:4px 0">截圖裡有 ' + r.places.length + ' 個地點，選一個收藏（其他的可以再按「＋ 收藏」）：</p>' +
              r.places.map((p, i) => '<button type="button" class="opt" data-ai="' + i + '" style="width:100%;text-align:left"' + (p.cands.length ? '' : ' disabled') + '><span><b>' + esc(p.name) + '</b>' + (p.local && p.local !== p.name ? ' <span class="small muted">' + esc(p.local) + '</span>' : '') +
                '<br><span class="small muted">' + (p.cands.length ? '📍 ' + esc(p.cands[0].gname) + '・' + esc(p.cands[0].addr) : 'Google 上找不到') + '</span></span><span class="small">選</span></button>').join('');
            c.querySelectorAll('[data-ai]').forEach((b) => (b.onclick = () => { const p = r.places[+b.dataset.ai]; apply(p.cands[0], p); }));
          } catch (err) {
            $('cands').innerHTML = '<p class="small">辨識失敗：' + esc(err.message) + (/GEMINI_KEY/.test(err.message) ? '（還沒設定 AI 金鑰）' : '') + '。可以直接在上面輸入店名搜尋。</p>';
          }
          e.target.value = '';
        };

        // 貼上網址：Google 地圖網址直接帶名稱搜尋
        const onUrl = () => {
          const v = $('url').value.trim(); if (!v) return;
          const m = TH.parseMapsUrl(v);
          if (m.name) { $('q').value = m.name; doSearch(); }
          else if (m.lat != null && geo.lat == null) geo = Object.assign({}, geo, { lat: m.lat, lng: m.lng });
          else if (m.short) { $('cands').innerHTML = '<p class="muted small">讀 Google 地圖連結…</p>'; TH.api('places.link', { url: v }).then((r) => candList($('cands'), r.places.map((p) => Object.assign({ gtype: p.type }, p)), (x) => apply(x), geo.gid)).catch((e) => { $('cands').innerHTML = '<p class="small">' + esc(e.message) + '</p>'; }); }
        };
        $('url').onchange = onUrl;
        $('paste').onclick = async () => {
          try { const t = (await navigator.clipboard.readText()).trim(); if (!t) throw 0; $('url').value = t; c.querySelector('details').open = true; onUrl(); TH.toast('已貼上'); }
          catch (e) { c.querySelector('details').open = true; $('url').focus(); TH.toast('請在「貼文或網頁網址」欄長按貼上'); }
        };

        if (!doc) {
          TH.meta.get(DRAFT, null).then((dr) => {
            if (!dr) return;
            fill(dr);
            TH.$('#p_draft', c).innerHTML = '<div class="draft"><span>已帶回上次沒存完的內容</span><button type="button" class="btn sec small" id="p_clear">清空</button></div>';
            TH.$('#p_clear', c).onclick = async () => { await TH.meta.set(DRAFT, null); TH.sheet.close(); edit(); };
          });
          setTimeout(() => $('q').focus(), 250);
        }
        drawFound();
        TH.sheet._onClose = async () => {
          if (!doc && hasInput()) { await TH.meta.set(DRAFT, read()); TH.toast('已先存成草稿，下次按「＋ 收藏」會帶回來'); }
          return true;
        };
        $('cancel').onclick = () => TH.sheet.dismiss();

        const drawThumbs = () => { $('thumbs').innerHTML = shots.map((s, i) => '<img src="' + esc(TH.fileUrl(s)) + '" data-i="' + i + '" alt="截圖 ' + (i + 1) + '，點一下移除">').join(''); c.querySelectorAll('#p_thumbs img').forEach((im) => (im.onclick = () => { shots.splice(+im.dataset.i, 1); drawThumbs(); })); };
        drawThumbs();
        $('shots').onchange = async (e) => {
          for (const f of [...e.target.files]) { if (shots.length >= 3) break; shots.push(await TH.shrinkImage(f, 1100)); }
          drawThumbs();
        };
        $('save').onclick = async () => {
          const name = $('name').value.trim(), url = $('url').value.trim();
          if (!name && !url && !geo.gid) return TH.toast('先搜尋地點，或至少填名稱');
          if (geo.gid && geo.gid !== d.gid && await mergeIfDup(geo.gid, doc && doc.id, { note: $('note').value.trim(), shots, costs: readCosts().filter((x) => x.amt > 0), tags: $('tags').value.split(/\s+/).filter(Boolean), url })) {
            if (!doc) await TH.meta.set(DRAFT, null);
            TH.sheet._onClose = null; TH.sheet.close(); return TH.render();
          }
          await TH.docs.saveForm('place', doc, Object.assign({}, d, {
            name: name || geo.gname || '（待確認）' + platformOf(url) + ' 收藏', url, platform: url ? platformOf(url) : (d.platform || ''),
            country: $('country').value.trim(), city: $('city').value.trim(), area: $('area').value.trim(),
            type: $('type').value, chain: $('chain').value.trim(),
            tags: $('tags').value.split(/\s+/).filter(Boolean), note: $('note').value.trim(), shots,
            costs: readCosts().filter((x) => x.amt > 0).map((x) => Object.assign(x, { label: x.label || '費用' })), cost: null,
            status: name || geo.gid ? (geo.gid ? '已確認' : (d.status || '已確認')) : '待確認',
            lat: geo.lat != null ? geo.lat : null, lng: geo.lng != null ? geo.lng : null,
            gid: geo.gid || '', gname: geo.gname || '', geoAt: geo.geoAt || 0, geoSrc: geo.geoSrc || '',
          }), { trip: null });
          if (!doc) await TH.meta.set(DRAFT, null);
          TH.sheet.close(); TH.toast('已收藏'); TH.render();
        };
        const del = TH.$('#p_del', c);
        if (del) del.onclick = async () => { if (!confirm('確定刪除？')) return; await TH.docs.remove(doc.id); TH.sheet.close(); TH.render(); };
      });
  }

  /** 收藏有 Google 地點編號、還沒查過停留時間的，背景查（每次最多 3 個；查不到的 30 天內不再查） */
  let sweeping = false;
  const GL = { 日本: 'jp', 韓國: 'kr', 南韓: 'kr', 泰國: 'th', 台灣: 'tw', 新加坡: 'sg', 法國: 'fr', 德國: 'de', 義大利: 'it', 西班牙: 'es', 葡萄牙: 'pt', 荷蘭: 'nl', 比利時: 'be', 奧地利: 'at', 瑞士: 'ch', 英國: 'uk', 捷克: 'cz', 希臘: 'gr' };
  async function dwellSweep(view) {
    if (sweeping) return;
    sweeping = true;   /* 先上鎖再做任何 await，避免同時跑兩份、重複查（浪費額度） */
    let got = 0;
    try {
      const st = await TH.settings.all();
      if (!st.backendUrl || st.role === 'viewer') return;
      const todo = (await TH.docs.list('place')).filter((p) => p.data.gid && !(p.data.dwell && p.data.dwell.v === 2) && !(p.data.dwellTry2 && TH.now() - p.data.dwellTry2 < 30 * 864e5)).slice(0, 3);
      for (const p of todo) {
        let r;
        try { r = await TH.api('places.dwell', { gid: p.data.gid, name: [p.data.ja || p.data.gname || p.data.name, p.data.city].filter(Boolean).join(' '), gl: GL[p.data.country] || '', lat: p.data.lat, lng: p.data.lng }); }
        catch (e) { if (/上限|額度/.test(e.message)) break; r = null; }
        const cur = await TH.docs.get(p.id); if (!cur) continue;
        await TH.docs.patch(p.id, { dwell: r && (r.text || r.busy) ? { text: r.text || '', min: r.min, max: r.max, busy: r.busy || null, v: 2 } : (cur.data.dwell || null), dwellTry2: TH.now() });
        if (r && (r.text || r.busy)) got++;
      }
    } finally { sweeping = false; }
    if (got && view && view.isConnected && location.hash === '#/explore') list(view);
  }
  TH.events.on('place.added', (doc) => { if (doc && doc.data && doc.data.gid && !doc.data.dwellTry2) setTimeout(() => dwellSweep(null), 1500); });
  TH.events.on('place.changed', (doc) => { if (doc && doc.data && doc.data.gid && !doc.data.dwellTry2) setTimeout(() => dwellSweep(null), 1500); });
  TH.events.on('sync.pulled', () => setTimeout(() => dwellSweep(null), 3000));

  TH.register({ id: 'explore', title: '探索・口袋名單', tab: '探索', icon: '📌', render: (v, parts) => render(v, parts) });
})();
