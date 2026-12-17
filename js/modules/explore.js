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
    return '<div class="seg"><button data-mode="mine" class="' + (mode === 'mine' ? 'cur' : '') + '">我的收藏</button>' +
      '<button data-mode="lib" class="' + (mode === 'lib' ? 'cur' : '') + '">城市景點庫</button>' +
      '<button data-mode="video" class="' + (mode === 'video' ? 'cur' : '') + '">影片重點</button></div>';
  }
  function bindSeg(view) {
    view.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => {
      mode = b.dataset.mode;
      if (mode === 'video') TH.go('#/explore/video'); else if (location.hash.startsWith('#/explore/video')) TH.go('#/explore'); else render(view);
    }));
  }
  async function render(view, parts) {
    parts = parts || [];
    if (parts[0] === 'video') {
      mode = 'video';
      if (parts[1]) return TH.video.result(view, parts[1]);
      await TH.video.home(view, segHTML()); return bindSeg(view);
    }
    if (mode === 'video') mode = 'mine';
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
    view.innerHTML = segHTML() +
      '<div class="searchbar"><input type="text" id="q" placeholder="搜尋名稱、地區、標籤" value="' + esc(filter.q) + '"></div>' +
      (areas.length ? '<div class="chips"><button data-a="" class="' + (filter.area ? '' : 'cur') + '">全部</button>' +
        areas.map((a) => '<button data-a="' + esc(a) + '" class="' + (filter.area === a ? 'cur' : '') + '">' + esc(a) + '</button>').join('') + '</div>' : '') +
      (shown.length ? shown.map(card).join('') :
        '<div class="empty"><div class="big">📌</div><p>口袋名單是空的</p><p class="muted">在 IG、脆、FB 看到想去的店或景點，按「＋ 收藏」把網址和截圖存進來。</p></div>') +
      '<button class="btn fab" id="add">＋ 收藏</button>';
    const qi = TH.$('#q', view);
    qi.oninput = () => { filter.q = qi.value; clearTimeout(qi._t); qi._t = setTimeout(() => list(view).then(() => { const n = TH.$('#q', view); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }), 250); };
    view.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { filter.area = b.dataset.a; list(view); }));
    view.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = async () => edit(await TH.docs.get(b.dataset.edit))));
    view.querySelectorAll('[data-share]').forEach((b) => (b.onclick = async () => sharePlace(await TH.docs.get(b.dataset.share))));
    TH.$('#add', view).onclick = () => edit();
    bindSeg(view);
  }

  function card(p) {
    const d = p.data;
    return '<div class="card"><div class="row"><div class="grow"><div class="title">' + esc(d.name) + '</div>' +
      '<div class="muted small">' + esc([d.type, [d.country, d.city, d.area].filter(Boolean).join('・')].filter(Boolean).join('｜')) + '</div></div>' +
      '<button class="btn sec small" data-share="' + esc(p.id) + '">分享</button><button class="btn sec small" data-edit="' + esc(p.id) + '">修改</button></div>' +
      (d.note ? '<div class="small" style="margin-top:6px;white-space:pre-wrap">' + esc(d.note) + '</div>' : '') +
      ((d.tags || []).length ? '<div>' + d.tags.map((t) => '<span class="tag">' + esc(t) + '</span>').join('') + '</div>' : '') +
      ((d.shots || []).length ? '<div class="thumbs">' + d.shots.map((s) => '<img src="' + esc(TH.fileUrl(s)) + '" alt="收藏截圖">').join('') + '</div>' : '') +
      '<div class="qs">' + (d.url ? '<a href="' + esc(d.url) + '" target="_blank" rel="noopener">原貼文（' + esc(platformOf(d.url)) + '）</a>' : '') +
      TH.quickSearch(d.name, d.city).map((x) => '<a href="' + esc(x[1]) + '" target="_blank" rel="noopener">' + x[0] + '</a>').join('') + '</div></div>';
  }

  function mapsLink(d) {
    const q = d.lat != null && d.lng != null ? d.lat + ',' + d.lng : [d.name, d.chain, d.city, d.country].filter(Boolean).join(' ');
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
  }

  function sharePlace(p) {
    const d = p.data;
    const lines = [d.name, [d.type, d.city, d.area].filter(Boolean).join('・'), d.note, 'Google 地圖：' + mapsLink(d), d.url ? '原貼文：' + d.url : ''];
    TH.share({ title: d.name, text: lines.filter(Boolean).join('\n') });
  }

  const DRAFT = 'placeDraft';

  function edit(doc) {
    const d = Object.assign({ shots: [], tags: [] }, doc && doc.data);
    let shots = d.shots.slice();
    let geo = { lat: d.lat, lng: d.lng };
    TH.sheet.open(
      '<h3>' + (doc ? '修改收藏' : '收藏地點') + '</h3>' +
      '<div id="p_draft"></div>' +
      '<label class="f"><span>貼文或網頁網址（IG、脆、FB、YouTube）</span><input type="url" id="p_url" value="' + esc(d.url || '') + '" placeholder="貼上網址"></label>' +
      '<label class="f"><span>店名或景點名稱</span><input type="text" id="p_name" value="' + esc(d.name || '') + '"></label>' +
      '<div class="geo"><button type="button" class="btn sec small" id="p_geo">📍 用名稱自動填地區</button> <span class="muted small" id="p_geomsg"></span><div id="p_geolist"></div></div>' +
      '<div class="grid3"><label class="f"><span>國家</span><input type="text" id="p_country" value="' + esc(d.country || '') + '"></label>' +
      '<label class="f"><span>縣市</span><input type="text" id="p_city" value="' + esc(d.city || '') + '"></label>' +
      '<label class="f"><span>地區</span><input type="text" id="p_area" value="' + esc(d.area || '') + '"></label></div>' +
      '<label class="f"><span>類型</span><select id="p_type">' + TYPES.map((t) => '<option' + (t === d.type ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
      '<label class="f"><span>連鎖店或所屬百貨（可空白）</span><input type="text" id="p_chain" value="' + esc(d.chain || '') + '" placeholder="例如 阪急百貨梅田本店 B1"></label>' +
      '<label class="f"><span>標籤（用空格分開）</span><input type="text" id="p_tags" value="' + esc(d.tags.join(' ')) + '" placeholder="拉麵 要排隊 早上去"></label>' +
      '<label class="f"><span>筆記（推薦品項、注意事項）</span><textarea id="p_note">' + esc(d.note || '') + '</textarea></label>' +
      '<label class="f"><span>截圖（最多 3 張）</span><input type="file" id="p_shots" accept="image/*" multiple></label>' +
      '<div class="thumbs" id="p_thumbs"></div>' +
      '<p class="muted small">不用填地址：卡片上的「Google 地圖」會用店名找到位置。國家、縣市、地區是給你分類篩選用的，可以按上面的按鈕自動填。之後會自動分析截圖，幫你填好店名。</p>' +
      '<div class="row"><button class="btn sec" id="p_cancel" style="flex:1">取消</button><button class="btn" id="p_save" style="flex:2">儲存</button></div>' +
      (doc ? '<button class="btn sec block" id="p_del" style="margin-top:8px;color:var(--bad)">刪除</button>' : ''),
      (c) => {
        const F = ['url', 'name', 'country', 'city', 'area', 'type', 'chain', 'tags', 'note'];
        const read = () => { const o = {}; F.forEach((k) => (o[k] = TH.$('#p_' + k, c).value)); o.shots = shots; o.lat = geo.lat; o.lng = geo.lng; return o; };
        const fill = (o) => { F.forEach((k) => { if (o[k] != null) TH.$('#p_' + k, c).value = o[k]; }); shots = (o.shots || []).slice(); geo = { lat: o.lat, lng: o.lng }; drawThumbs(); };
        const hasInput = () => { const o = read(); return F.some((k) => k !== 'type' && String(o[k] || '').trim()) || shots.length; };
        if (!doc) {
          TH.meta.get(DRAFT, null).then((dr) => {
            if (!dr) return;
            fill(dr);
            TH.$('#p_draft', c).innerHTML = '<div class="draft"><span>已帶回上次沒存完的內容</span><button type="button" class="btn sec small" id="p_clear">清空</button></div>';
            TH.$('#p_clear', c).onclick = async () => { await TH.meta.set(DRAFT, null); TH.sheet.close(); edit(); };
          });
        }
        TH.sheet._onClose = async () => {
          if (!doc && hasInput()) { await TH.meta.set(DRAFT, read()); TH.toast('已先存成草稿，下次按「＋ 收藏」會帶回來'); }
          return true;
        };
        TH.$('#p_cancel', c).onclick = () => TH.sheet.dismiss();

        TH.$('#p_url', c).onchange = () => {
          const m = TH.parseMapsUrl(TH.$('#p_url', c).value.trim());
          if (m.name && !TH.$('#p_name', c).value.trim()) TH.$('#p_name', c).value = m.name;
          if (m.lat != null) geo = { lat: m.lat, lng: m.lng };
          if (m.name || m.lat != null) TH.toast('已從 Google 地圖網址帶入名稱');
          else if (m.short) TH.toast('這是 Google 地圖短網址，請填店名後按「自動填地區」');
        };

        TH.$('#p_geo', c).onclick = async () => {
          const name = TH.$('#p_name', c).value.trim();
          const msg = TH.$('#p_geomsg', c), box = TH.$('#p_geolist', c);
          if (!name) { msg.textContent = '先填店名或景點名稱'; return; }
          msg.textContent = '查詢中…'; box.innerHTML = '';
          const q = [name, TH.$('#p_city', c).value.trim(), TH.$('#p_country', c).value.trim()].filter(Boolean).join(' ');
          try {
            let rs = await TH.geoSearch(q);
            if (!rs.length && q !== name) rs = await TH.geoSearch(name);
            if (!rs.length) {
              msg.innerHTML = '找不到，請手動填。<a href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(name) + '" target="_blank" rel="noopener">在 Google 地圖查</a>';
              return;
            }
            msg.textContent = '選一個（資料來源 OpenStreetMap）';
            box.innerHTML = rs.map((r, i) => '<button type="button" class="opt" data-g="' + i + '"><b>' + esc([r.country, r.city, r.area].filter(Boolean).join('・')) + '</b><br><span class="muted small">' + esc(r.label) + '</span></button>').join('');
            box.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => {
              const r = rs[+b.dataset.g];
              TH.$('#p_country', c).value = r.country; TH.$('#p_city', c).value = r.city; TH.$('#p_area', c).value = r.area;
              geo = { lat: r.lat, lng: r.lng }; box.innerHTML = ''; msg.textContent = '已填入';
            }));
          } catch (e) { msg.textContent = '查詢失敗（' + e.message + '），請手動填'; }
        };

        const drawThumbs = () => { TH.$('#p_thumbs', c).innerHTML = shots.map((s, i) => '<img src="' + esc(TH.fileUrl(s)) + '" data-i="' + i + '" alt="截圖 ' + (i + 1) + '，點一下移除">').join(''); c.querySelectorAll('#p_thumbs img').forEach((im) => (im.onclick = () => { shots.splice(+im.dataset.i, 1); drawThumbs(); })); };
        drawThumbs();
        TH.$('#p_shots', c).onchange = async (e) => {
          for (const f of [...e.target.files]) { if (shots.length >= 3) break; shots.push(await TH.shrinkImage(f, 1100)); }
          drawThumbs();
        };
        TH.$('#p_save', c).onclick = async () => {
          const name = TH.$('#p_name', c).value.trim(), url = TH.$('#p_url', c).value.trim();
          if (!name && !url) return TH.toast('至少填名稱或網址');
          await TH.docs.save('place', Object.assign({}, d, {
            name: name || '（待確認）' + platformOf(url) + ' 收藏', url, platform: platformOf(url),
            country: TH.$('#p_country', c).value.trim(), city: TH.$('#p_city', c).value.trim(), area: TH.$('#p_area', c).value.trim(),
            type: TH.$('#p_type', c).value, chain: TH.$('#p_chain', c).value.trim(),
            tags: TH.$('#p_tags', c).value.split(/\s+/).filter(Boolean), note: TH.$('#p_note', c).value.trim(), shots,
            status: name ? (d.status || '已確認') : '待確認',
            lat: geo.lat != null ? geo.lat : null, lng: geo.lng != null ? geo.lng : null,
          }), { id: doc && doc.id, trip: null });
          if (!doc) await TH.meta.set(DRAFT, null);
          TH.sheet.close(); TH.toast('已收藏'); TH.render();
        };
        const del = TH.$('#p_del', c);
        if (del) del.onclick = async () => { if (!confirm('確定刪除？')) return; await TH.docs.remove(doc.id); TH.sheet.close(); TH.render(); };
      });
  }

  TH.register({ id: 'explore', title: '探索・口袋名單', tab: '探索', icon: '📌', render: (v, parts) => render(v, parts) });
})();
