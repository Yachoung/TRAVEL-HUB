/* 模組：探索（口袋名單 v0）
 * 現在：手動加入地點、貼文網址、截圖、地區標籤，一鍵搜尋。
 * 之後：上傳後 AI 自動分析截圖、對應 Google 地點、查營業時間（見「口袋名單功能規劃」）。
 */
(function () {
  'use strict';
  const { esc } = TH;
  const TYPES = ['餐廳', '咖啡甜點', '景點', '購物', '百貨', '伴手禮', '住宿', '其他'];
  let filter = { q: '', area: '' };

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
    view.innerHTML =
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
    TH.$('#add', view).onclick = () => edit();
  }

  function card(p) {
    const d = p.data;
    return '<div class="card"><div class="row"><div class="grow"><div class="title">' + esc(d.name) + '</div>' +
      '<div class="muted small">' + esc([d.type, [d.country, d.city, d.area].filter(Boolean).join('・')].filter(Boolean).join('｜')) + '</div></div>' +
      '<button class="btn sec small" data-edit="' + esc(p.id) + '">修改</button></div>' +
      (d.note ? '<div class="small" style="margin-top:6px;white-space:pre-wrap">' + esc(d.note) + '</div>' : '') +
      ((d.tags || []).length ? '<div>' + d.tags.map((t) => '<span class="tag">' + esc(t) + '</span>').join('') + '</div>' : '') +
      ((d.shots || []).length ? '<div class="thumbs">' + d.shots.map((s) => '<img src="' + esc(TH.fileUrl(s)) + '" alt="收藏截圖">').join('') + '</div>' : '') +
      '<div class="qs">' + (d.url ? '<a href="' + esc(d.url) + '" target="_blank" rel="noopener">原貼文（' + esc(platformOf(d.url)) + '）</a>' : '') +
      TH.quickSearch(d.name, d.city).map((x) => '<a href="' + esc(x[1]) + '" target="_blank" rel="noopener">' + x[0] + '</a>').join('') + '</div></div>';
  }

  function edit(doc) {
    const d = Object.assign({ shots: [], tags: [] }, doc && doc.data);
    let shots = d.shots.slice();
    TH.sheet.open(
      '<h3>' + (doc ? '修改收藏' : '收藏地點') + '</h3>' +
      '<label class="f"><span>貼文或網頁網址（IG、脆、FB、YouTube）</span><input type="url" id="p_url" value="' + esc(d.url || '') + '" placeholder="貼上網址"></label>' +
      '<label class="f"><span>店名或景點名稱</span><input type="text" id="p_name" value="' + esc(d.name || '') + '"></label>' +
      '<div class="grid3"><label class="f"><span>國家</span><input type="text" id="p_country" value="' + esc(d.country || '') + '"></label>' +
      '<label class="f"><span>縣市</span><input type="text" id="p_city" value="' + esc(d.city || '') + '"></label>' +
      '<label class="f"><span>地區</span><input type="text" id="p_area" value="' + esc(d.area || '') + '"></label></div>' +
      '<label class="f"><span>類型</span><select id="p_type">' + TYPES.map((t) => '<option' + (t === d.type ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
      '<label class="f"><span>連鎖店或所屬百貨（可空白）</span><input type="text" id="p_chain" value="' + esc(d.chain || '') + '" placeholder="例如 阪急百貨梅田本店 B1"></label>' +
      '<label class="f"><span>標籤（用空格分開）</span><input type="text" id="p_tags" value="' + esc(d.tags.join(' ')) + '" placeholder="拉麵 要排隊 早上去"></label>' +
      '<label class="f"><span>筆記（推薦品項、注意事項）</span><textarea id="p_note">' + esc(d.note || '') + '</textarea></label>' +
      '<label class="f"><span>截圖（最多 3 張）</span><input type="file" id="p_shots" accept="image/*" multiple></label>' +
      '<div class="thumbs" id="p_thumbs"></div>' +
      '<p class="muted small">之後會自動分析截圖，幫你填好店名和地區。</p>' +
      '<button class="btn block" id="p_save">儲存</button>' +
      (doc ? '<button class="btn sec block" id="p_del" style="margin-top:8px;color:var(--bad)">刪除</button>' : ''),
      (c) => {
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
          }), { id: doc && doc.id, trip: null });
          TH.sheet.close(); TH.toast('已收藏'); TH.render();
        };
        const del = TH.$('#p_del', c);
        if (del) del.onclick = async () => { if (!confirm('確定刪除？')) return; await TH.docs.remove(doc.id); TH.sheet.close(); TH.render(); };
      });
  }

  TH.register({ id: 'explore', title: '探索・口袋名單', tab: '探索', icon: '📌', render: (v) => list(v) });
})();
