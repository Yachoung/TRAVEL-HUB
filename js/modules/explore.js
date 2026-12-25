/* 模組：探索（口袋名單 v0）
 * 現在：手動加入地點、貼文網址、截圖、地區標籤，一鍵搜尋。
 * 之後：上傳後 AI 自動分析截圖、對應 Google 地點、查營業時間（見「口袋名單功能規劃」）。
 */
(function () {
  'use strict';
  const { esc } = TH;
  const TYPES = ['餐廳', '咖啡甜點', '景點', '購物', '百貨', '伴手禮', '住宿', '其他'];
  let filter = { q: '', area: '' };
  let mode = 'mine'; // mine＝我的收藏；lib＝城市景點庫
  const LIB = { areas: null, area: '', cat: '', places: {}, showNo: false, err: '' };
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
  async function render(view, parts) {
    parts = parts || [];
    if (parts[0] === 'video') {
      mode = 'video';
      if (parts[1]) return TH.video.result(view, parts[1]);
      await TH.video.home(view, segHTML()); return bindSeg(view);
    }
    if (parts[0] === 'gift') { mode = 'gift'; await TH.souvenir.render(view, segHTML()); return bindSeg(view); }
    if (mode === 'video' || mode === 'gift') mode = 'mine';
    return mode === 'lib' ? lib(view) : list(view);
  }

  const stars = (pop) => (pop >= 20 ? '★★★' : pop >= 8 ? '★★' : '★');
  const imgUrl = (u) => (u ? String(u).replace(/^http:/, 'https:') + (String(u).includes('?') ? '&' : '?') + 'width=360' : '');

  async function lib(view) {
    const s = await TH.settings.all();
    if (!s.backendUrl) {
      view.innerHTML = segHTML() + '<div class="empty"><div class="big">🗺️</div><p>要先設定雲端同步</p><p class="muted">到「我 › 雲端同步」貼上後端網址和權杖。</p></div>';
      return bindSeg(view);
    }
    if (!LIB.areas) {
      view.innerHTML = segHTML() + '<div class="empty"><p class="muted">讀取景點庫…</p></div>'; bindSeg(view);
      try { LIB.areas = (await TH.api('places.areas')).areas; LIB.err = ''; } catch (e) { LIB.err = e.message; LIB.areas = null; }
      if (!LIB.areas) { view.innerHTML = segHTML() + '<div class="empty"><p>讀不到景點庫</p><p class="muted small">' + esc(LIB.err) + '</p></div>'; return bindSeg(view); }
      if (!LIB.area && LIB.areas[0]) LIB.area = LIB.areas[0].area;
    }
    let h = segHTML() + '<div class="chips scroll">' + LIB.areas.map((a) =>
      '<button data-la="' + esc(a.area) + '" class="' + (LIB.area === a.area ? 'cur' : '') + '">' + esc(a.area) + ' <span class="muted">' + a.total + '</span></button>').join('') + '</div>';
    let ps = LIB.places[LIB.area];
    if (!ps) {
      view.innerHTML = h + '<div class="empty"><p class="muted">讀取「' + esc(LIB.area) + '」…</p></div>'; bindLib(view);
      try { ps = LIB.places[LIB.area] = (await TH.api('places.list', { area: LIB.area })).places; }
      catch (e) { view.innerHTML = h + '<div class="empty"><p>讀取失敗</p><p class="muted small">' + esc(e.message) + '</p></div>'; return bindLib(view); }
    }
    const cats = [...new Set(ps.map((p) => p.cat))];
    const shown = ps.filter((p) => (!LIB.cat || p.cat === LIB.cat) && (LIB.showNo || p.status !== '不去'));
    h += '<div class="chips"><button data-lc="" class="' + (LIB.cat ? '' : 'cur') + '">全部</button>' +
      cats.map((c) => '<button data-lc="' + esc(c) + '" class="' + (LIB.cat === c ? 'cur' : '') + '">' + esc(c) + '</button>').join('') + '</div>' +
      '<div class="row small muted" style="margin:0 2px 8px"><span class="grow">依人氣排序・' + shown.length + ' 個</span>' +
      '<label><input type="checkbox" id="l_no"' + (LIB.showNo ? ' checked' : '') + '> 顯示「不去」</label></div>' +
      shown.map(pcard).join('') +
      '<p class="muted small">景點清單來自 Wikidata（公共領域資料），人氣＝有幾種語言的維基百科介紹它。按「想去」會同時加進你的口袋名單。</p>';
    view.innerHTML = h; bindLib(view);
  }

  function pcard(p) {
    const st = p.status && p.status !== '未看' ? '<span class="tag ' + (p.status === '想去' ? 'ok' : '') + '">' + esc(p.status) + '</span>' : '';
    return '<div class="card place"><div class="row" style="align-items:flex-start">' +
      (p.img ? '<img class="pimg" loading="lazy" src="' + esc(imgUrl(p.img)) + '" alt="">' : '') +
      '<div class="grow"><div class="title">' + esc(p.name) + ' ' + st + '</div>' +
      (p.ja && p.ja !== p.name ? '<div class="muted small">' + esc(p.ja) + '</div>' : '') +
      '<div class="small" style="color:var(--sub)">' + esc(p.cat) + (p.adm ? '・' + esc(p.adm) : '') + ' <span class="stars">' + stars(Number(p.pop) || 0) + '</span></div>' +
      (p.desc ? '<div class="small" style="margin-top:4px">' + esc(p.desc) + '</div>' : '') + '</div></div>' +
      '<div class="row" style="margin-top:8px;flex-wrap:wrap">' +
      '<button class="btn small" data-want="' + esc(p.id) + '">' + (p.status === '想去' ? '已想去' : '想去') + '</button>' +
      '<button class="btn sec small" data-no="' + esc(p.id) + '">' + (p.status === '不去' ? '取消不去' : '不去') + '</button>' +
      '<button class="btn sec small" data-gp="' + esc(p.id) + '">⭐ Google 評分</button>' +
      '<a class="btn sec small" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent((p.ja || p.name) + (p.lat ? ' ' : '')) + '">Google 地圖</a>' +
      (p.wiki ? '<a class="btn sec small" target="_blank" rel="noopener" href="' + esc(p.wiki) + '">維基百科</a>' : '') + '</div></div>';
  }

  function bindLib(view) {
    bindSeg(view);
    view.querySelectorAll('[data-la]').forEach((b) => (b.onclick = () => { LIB.area = b.dataset.la; LIB.cat = ''; lib(view); }));
    view.querySelectorAll('[data-lc]').forEach((b) => (b.onclick = () => { LIB.cat = b.dataset.lc; lib(view); }));
    const no = TH.$('#l_no', view); if (no) no.onchange = () => { LIB.showNo = no.checked; lib(view); };
    const find = (id) => (LIB.places[LIB.area] || []).find((x) => x.id === id);
    view.querySelectorAll('[data-want]').forEach((b) => (b.onclick = async () => {
      const p = find(b.dataset.want); if (!p) return;
      const next = p.status === '想去' ? '未看' : '想去';
      b.disabled = true;
      try {
        await TH.api('places.mark', { id: p.id, status: next });
        p.status = next;
        if (next === '想去') {
          const mine = await TH.docs.list('place');
          if (!mine.some((x) => x.data.wd === p.id)) {
            await TH.docs.save('place', {
              name: p.name, type: CAT_TO_TYPE[p.cat] || '景點', country: '', city: p.adm || '', area: p.area || '',
              note: p.desc || '', tags: [p.cat], shots: [], url: p.wiki || '', lat: p.lat || null, lng: p.lng || null,
              wd: p.id, status: '已確認', source: 'wikidata',
            }, { trip: null });
          }
          TH.toast('已加進口袋名單');
        }
      } catch (e) { TH.toast('失敗：' + e.message); }
      lib(view);
    }));
    view.querySelectorAll('[data-gp]').forEach((b) => (b.onclick = () => {
      const p = find(b.dataset.gp); if (!p) return;
      TH.gplace(Object.assign({}, p, { wd: p.id }), (gid) => { p.gid = gid; });
    }));
    view.querySelectorAll('[data-no]').forEach((b) => (b.onclick = async () => {
      const p = find(b.dataset.no); if (!p) return;
      const next = p.status === '不去' ? '未看' : '不去';
      b.disabled = true;
      try { await TH.api('places.mark', { id: p.id, status: next }); p.status = next; } catch (e) { TH.toast('失敗：' + e.message); }
      lib(view);
    }));
  }

  const platformOf = (url) => {
    if (!url) return '';
    if (/instagram\.com/.test(url)) return 'Instagram';
    if (/threads\.(com|net)/.test(url)) return 'Threads';
    if (/facebook\.com|fb\.me/.test(url)) return 'Facebook';
    if (/youtu\.?be/.test(url)) return 'YouTube';
    return '網頁';
  };

  async function list(view) {
    const all = await TH.docs.list('place');
    const areas = [...new Set(all.map((p) => p.data.city).filter(Boolean))];
    const q = filter.q.toLowerCase();
    const shown = all.filter((p) => {
      const d = p.data;
      if (filter.area && d.city !== filter.area) return false;
      if (!q) return true;
      return [d.name, d.country, d.city, d.area, d.type, d.note, (d.tags || []).join(' ')].join(' ').toLowerCase().includes(q);
    });
    view.innerHTML = segHTML() + (all.length || (await TH.settings.get('backendUrl')) ? '<button class="vcard pad lnb gcard" id="gat" style="margin-bottom:12px">' + TH.icon('sparkles', 22) + '<span class="grow"><b>每天自動收集</b><small>選地區，每天找餐廳、購物、景點，記錄飯店價格</small></span>' + TH.icon('chevron-right', 20) + '</button>' : '') +
      '<div class="searchbar"><input type="text" id="q" placeholder="搜尋名稱、地區、標籤" value="' + esc(filter.q) + '"></div>' +
      (areas.length ? '<div class="chips"><button data-a="" class="' + (filter.area ? '' : 'cur') + '">全部</button>' +
        areas.map((a) => '<button data-a="' + esc(a) + '" class="' + (filter.area === a ? 'cur' : '') + '">' + esc(a) + '</button>').join('') + '</div>' : '') +
      (shown.length ? '<div class="v2 plist">' + shown.map(card).join('') + '</div>' :
        '<div class="empty"><div class="big">📌</div><p>口袋名單是空的</p><p class="muted">在 IG、脆、FB 看到想去的店或景點，按「＋ 收藏」把網址和截圖存進來。</p></div>') +
      '<button class="btn fab" id="add">＋ 收藏</button>';
    dwellSweep(view); const gb = TH.$('#gat', view); if (gb) gb.onclick = () => TH.go('#/gather');
    const qi = TH.$('#q', view);
    qi.oninput = () => { filter.q = qi.value; clearTimeout(qi._t); qi._t = setTimeout(() => list(view).then(() => { const n = TH.$('#q', view); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }), 250); };
    view.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { filter.area = b.dataset.a; list(view); }));
    view.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = async () => edit(await TH.docs.get(b.dataset.edit))));
    view.querySelectorAll('[data-loc]').forEach((b) => (b.onclick = async () => locate(await TH.docs.get(b.dataset.loc))));
    view.querySelectorAll('[data-share]').forEach((b) => (b.onclick = async (e) => { e.preventDefault(); sharePlace(await TH.docs.get(b.dataset.share)); }));
    view.querySelectorAll('[data-ok]').forEach((b) => (b.onclick = async () => { const x = await TH.docs.get(b.dataset.ok); await TH.docs.save('place', Object.assign({}, x.data, { status: '已確認' }), { id: x.id, trip: null }); list(view); }));
    view.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { if (!confirm('刪除這筆收藏？')) return; await TH.docs.remove(b.dataset.del); list(view); }));
    TH.$('#add', view).onclick = () => edit();
    bindSeg(view);
  }

  function card(p) {
    const d = p.data, ic = TH.icon, img = d.img || ((d.shots || [])[0] ? TH.fileUrl(d.shots[0]) : ''), art = TH.look.art(d), sc = art ? '' : TH.look.sceneOf(d);
    const fresh = d.status === '待確認' && d.source === 'shortcut', costs = d.costs || (d.cost ? [d.cost] : []);
    const facts = [d.dwell && d.dwell.text && d.dwell.max != null && TH.dwellZh ? '停留 ' + TH.dwellZh(d.dwell) : '', ...costs.map((x) => (x.label ? x.label + ' ' : '') + TH.costText(x)), ...(d.tags || []).filter((t) => t !== '捷徑')].filter(Boolean);
    return '<div class="vcard pcd">' + (fresh ? '<div class="note amber sm">' + ic('sparkles', 18) + '<span>捷徑自動加入，地點對嗎？</span><button data-ok="' + esc(p.id) + '">對</button><button data-del="' + esc(p.id) + '">刪除</button></div>' : '') +
      '<div class="pt">' + (img || sc ? '<img class="th" src="' + esc(img || sc) + '" alt="" referrerpolicy="no-referrer">' : TH.look.thumb(d, 24)) + '<div class="grow"><small>' + esc([d.type, d.city, d.area].filter(Boolean).join('，')) + '</small><b>' + esc(d.name) + '</b></div></div>' +
      (d.note ? '<p class="nt">' + esc(d.note) + '</p>' : '') + (facts.length ? '<div class="tgs">' + facts.map((x) => '<span class="vt">' + esc(x) + '</span>').join('') + '</div>' : '') +
      ((d.shots || []).length > 1 ? '<div class="thumbs">' + d.shots.map((s) => '<img src="' + esc(TH.fileUrl(s)) + '" alt="收藏截圖">').join('') + '</div>' : '') +
      '<div class="pa">' + (d.gid ? '<a href="' + esc(mapsLink(d)) + '" target="_blank" rel="noopener">' + ic('map-pin', 18) + '地圖</a>' : '<button class="hot" data-loc="' + esc(p.id) + '">' + ic('map-pin', 18) + '幫它定位</button>') + '<button data-edit="' + esc(p.id) + '">' + ic('pencil', 18) + '修改</button><details><summary>' + ic('ellipsis', 18) + '更多</summary><div class="qs">' + (d.url ? '<a href="' + esc(d.url) + '" target="_blank" rel="noopener">原貼文（' + esc(platformOf(d.url)) + '）</a>' : '') +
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
    await TH.docs.save('place', Object.assign({}, o, {
      note: uniq([o.note, data.note]).join('\n'), shots: uniq((o.shots || []).concat(data.shots || [])).slice(0, 3),
      costs: (o.costs || []).concat((data.costs || []).filter((c) => !(o.costs || []).some((x) => x.label === c.label && x.amt === c.amt))),
      tags: uniq((o.tags || []).concat(data.tags || [])), url: o.url || data.url || '', img: o.img || data.img || '', status: '已確認',
    }), { id: other.id, trip: null });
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
          await TH.docs.save('place', Object.assign({}, d, pickData(x), { country: d.country || x.country, city: d.city || x.city, area: d.area || x.area,
            name: /^（待確認）/.test(d.name) ? x.gname : d.name, status: '已確認' }), { id: doc.id, trip: null });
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
          else if (m.short) TH.toast('Google 地圖短網址讀不到店名，請在上面輸入店名搜尋');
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
          await TH.docs.save('place', Object.assign({}, d, {
            name: name || geo.gname || '（待確認）' + platformOf(url) + ' 收藏', url, platform: url ? platformOf(url) : (d.platform || ''),
            country: $('country').value.trim(), city: $('city').value.trim(), area: $('area').value.trim(),
            type: $('type').value, chain: $('chain').value.trim(),
            tags: $('tags').value.split(/\s+/).filter(Boolean), note: $('note').value.trim(), shots,
            costs: readCosts().filter((x) => x.amt > 0).map((x) => Object.assign(x, { label: x.label || '費用' })), cost: null,
            status: name || geo.gid ? (geo.gid ? '已確認' : (d.status || '已確認')) : '待確認',
            lat: geo.lat != null ? geo.lat : null, lng: geo.lng != null ? geo.lng : null,
            gid: geo.gid || '', gname: geo.gname || '', geoAt: geo.geoAt || 0, geoSrc: geo.geoSrc || '',
          }), { id: doc && doc.id, trip: null });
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
        await TH.docs.save('place', Object.assign({}, cur.data, { dwell: r && (r.text || r.busy) ? { text: r.text || '', min: r.min, max: r.max, busy: r.busy || null, v: 2 } : (cur.data.dwell || null), dwellTry2: TH.now() }), { id: p.id, trip: null });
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
