/* 模組：伴手禮・必買清單
 * 路徑：#/explore/gift
 * kind='souvenir'（trip=null，全家共用）：name、price（原文）、cost {amt,cur}、note、shop（店名）、placeId（口袋名單）、city、country、
 *   shots（給店員看的照片）、bought、boughtAt、boughtBy、source（manual／video／web／shortcut）、url
 * 來源：手動新增、影片・文章結果頁「加入伴手禮清單」、iPhone 捷徑（後端 quick.add 直接寫入）。
 */
(function () {
  'use strict';
  const { esc } = TH;
  const F = { city: '', showBought: false };

  const priceOf = (d) => (d.cost && d.cost.amt ? TH.costText(Object.assign({ per: 'person' }, d.cost)).replace('／人', '') : d.price || '');

  async function render(view, seg) {
    const all = await TH.docs.list('souvenir');
    const cities = [...new Set(all.map((x) => x.data.city).filter(Boolean))];
    if (F.city && !cities.includes(F.city)) F.city = '';
    const list = all.filter((x) => (!F.city || x.data.city === F.city));
    const todo = list.filter((x) => !x.data.bought), done = list.filter((x) => x.data.bought);
    const groups = {};
    (F.showBought ? list : todo).forEach((x) => { const k = x.data.shop || '（還沒指定店家）'; (groups[k] = groups[k] || []).push(x); });
    view.innerHTML = seg +
      (cities.length > 1 ? '<div class="chips"><button data-c="" class="' + (F.city ? '' : 'cur') + '">全部</button>' + cities.map((c) => '<button data-c="' + esc(c) + '" class="' + (F.city === c ? 'cur' : '') + '">' + esc(c) + '</button>').join('') + '</div>' : '') +
      '<div class="row small muted" style="margin:4px 2px 8px"><span class="grow">還沒買 <b>' + todo.length + '</b> 項・已買 ' + done.length + ' 項</span>' +
      (done.length ? '<label><input type="checkbox" id="g_sb"' + (F.showBought ? ' checked' : '') + '> 顯示已買</label>' : '') + '</div>' +
      (Object.keys(groups).length ? Object.keys(groups).map((shop) => {
        const items = groups[shop], pid = items.find((x) => x.data.placeId);
        return '<div class="card"><div class="row" style="margin-bottom:4px"><div class="grow title" style="font-size:15px">🏪 ' + esc(shop) + '</div>' +
          (pid ? '<a class="small" href="' + esc(mapUrl(pid.data, shop)) + '" target="_blank" rel="noopener">📍 地圖</a>' : '') + '</div>' +
          items.map((x) => { const d = x.data; return '<div class="gift' + (d.bought ? ' done' : '') + '"><input type="checkbox" class="chk" data-b="' + x.id + '"' + (d.bought ? ' checked' : '') + ' aria-label="已買">' +
            '<div class="grow" data-e="' + x.id + '"><div class="gname">' + esc(d.name) + (priceOf(d) ? ' <span class="small muted">' + esc(priceOf(d)) + '</span>' : '') + '</div>' +
            (d.note ? '<div class="small muted">' + esc(d.note) + '</div>' : '') +
            (d.bought && d.boughtBy ? '<div class="small muted">✓ ' + esc(d.boughtBy) + ' 買了</div>' : '') +
            ((d.shots || []).length ? '<div class="thumbs">' + d.shots.map((s) => '<img src="' + esc(TH.fileUrl(s)) + '" alt="商品照片">').join('') + '</div>' : '') + '</div></div>'; }).join('') + '</div>';
      }).join('') : '<div class="empty"><div class="big">🎁</div><p>' + (all.length ? '都買齊了！' : '還沒有伴手禮清單') + '</p><p class="muted small">按「＋ 伴手禮」自己加，或在「影片文章」的結果按「加入伴手禮清單」，iPhone 捷徑找到的商品也會自動放進來。</p></div>') +
      '<button class="btn fab" id="g_add">＋ 伴手禮</button>';
    view.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { F.city = b.dataset.c; render(view, seg); }));
    const sb = TH.$('#g_sb', view); if (sb) sb.onchange = () => { F.showBought = sb.checked; render(view, seg); };
    view.querySelectorAll('[data-b]').forEach((b) => (b.onchange = async () => {
      const x = await TH.docs.get(b.dataset.b);
      await TH.docs.save('souvenir', Object.assign({}, x.data, { bought: b.checked, boughtAt: b.checked ? Date.now() : 0, boughtBy: b.checked ? (await TH.settings.get('myName')) || '' : '' }), { id: x.id, trip: null });
      if (b.checked) TH.toast('✓ ' + x.data.name);
      setTimeout(() => render(view, seg), b.checked ? 500 : 0);
    }));
    view.querySelectorAll('[data-e]').forEach((b) => (b.onclick = async () => edit(await TH.docs.get(b.dataset.e), () => render(view, seg))));
    TH.$('#g_add', view).onclick = () => edit(null, () => render(view, seg));
  }
  const mapUrl = (d, shop) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(shop) + (d.placeGid ? '&query_place_id=' + encodeURIComponent(d.placeGid) : '');

  async function edit(doc, done) {
    const d = Object.assign({ name: '', price: '', note: '', shop: '', city: '', shots: [] }, doc && doc.data);
    let shots = (d.shots || []).slice();
    const places = (await TH.docs.list('place')).filter((p) => /購物|百貨|伴手禮|咖啡甜點|餐廳/.test(p.data.type || '') || p.id === d.placeId);
    const c = TH.sheet.open('<h3>' + (doc ? '修改伴手禮' : '新增伴手禮') + '</h3>' +
      '<label class="f"><span>名稱</span><input id="g_n" value="' + esc(d.name) + '" placeholder="例如 白色戀人 12 入"></label>' +
      '<div class="grid2"><label class="f"><span>價格</span><input id="g_p" value="' + esc(d.price) + '" placeholder="例如 1,080 円"></label>' +
      '<label class="f"><span>城市</span><input id="g_c" value="' + esc(d.city) + '"></label></div>' +
      '<label class="f"><span>在哪裡買</span><input id="g_s" value="' + esc(d.shop) + '" list="g_sl" placeholder="店名，或從口袋名單選"><datalist id="g_sl">' + places.map((p) => '<option value="' + esc(p.data.name) + '">').join('') + '</datalist></label>' +
      '<label class="f"><span>筆記（口味、限定、保存期限、幫誰買）</span><textarea id="g_t" rows="2">' + esc(d.note) + '</textarea></label>' +
      '<label class="f"><span>商品照片（可以直接拿給店員看）</span><input type="file" id="g_f" accept="image/*" multiple></label><div class="thumbs" id="g_th"></div>' +
      '<div class="row"><button class="btn sec" id="g_x" style="flex:1">' + (doc ? '刪除' : '取消') + '</button><button class="btn" id="g_ok" style="flex:2">儲存</button></div>');
    const draw = () => { TH.$('#g_th', c).innerHTML = shots.map((s, i) => '<img src="' + esc(TH.fileUrl(s)) + '" data-i="' + i + '" alt="照片，點一下移除">').join(''); c.querySelectorAll('#g_th img').forEach((im) => (im.onclick = () => { shots.splice(+im.dataset.i, 1); draw(); })); };
    draw();
    TH.$('#g_f', c).onchange = async (e) => { for (const f of [...e.target.files]) { if (shots.length >= 2) break; shots.push(await TH.shrinkImage(f, 1000)); } draw(); };
    TH.$('#g_x', c).onclick = async () => { if (doc) { if (!confirm('刪除？')) return; await TH.docs.remove(doc.id); } TH.sheet.close(); done && done(); };
    TH.$('#g_ok', c).onclick = async () => {
      const name = TH.$('#g_n', c).value.trim(); if (!name) return TH.toast('填名稱');
      const shop = TH.$('#g_s', c).value.trim(), pl = places.find((p) => p.data.name === shop);
      const price = TH.$('#g_p', c).value.trim(), m = price.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
      await TH.docs.save('souvenir', Object.assign({}, d, { name, price, shop, note: TH.$('#g_t', c).value.trim(), city: TH.$('#g_c', c).value.trim() || (pl && pl.data.city) || '', shots,
        placeId: pl ? pl.id : (shop === d.shop ? d.placeId || '' : ''), placeGid: pl ? pl.data.gid || '' : (d.placeGid || ''),
        cost: m ? { amt: +m[1], cur: /円|¥/.test(price) ? 'JPY' : /NT|元/.test(price) ? 'TWD' : /₩|원/.test(price) ? 'KRW' : (d.cost && d.cost.cur) || 'JPY' } : null,
        bought: !!d.bought, source: d.source || 'manual' }), { id: doc && doc.id, trip: null });
      TH.sheet.close(); TH.toast('已儲存'); done && done();
    };
  }

  /** 從影片・文章結果批次加入：items=[{name, where, price, note}] */
  async function addMany(items, ctx) {
    const have = (await TH.docs.list('souvenir')).map((x) => x.data.name + '|' + (x.data.shop || ''));
    let n = 0;
    for (const it of items) {
      if (!it.name || have.includes(it.name + '|' + (it.where || ''))) continue;
      const m = String(it.price || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
      await TH.docs.save('souvenir', { name: it.name, price: it.price || '', cost: m ? { amt: +m[1], cur: /円|¥/.test(it.price) ? 'JPY' : /NT|元/.test(it.price) ? 'TWD' : 'JPY' } : null,
        note: it.note || '', shop: it.where || '', city: ctx.city || '', country: ctx.country || '', bought: false, source: ctx.source || 'video', url: ctx.url || '', srcId: ctx.srcId || '' }, { trip: null });
      n++;
    }
    return n;
  }

  TH.souvenir = { render, edit, addMany };
})();
