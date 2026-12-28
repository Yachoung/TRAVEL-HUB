/* 模組：伴手禮・必買清單
 * 路徑：#/explore/gift[/t/旅程]（要買的）、#/explore/gift/lib[/旅程]（名產庫，js/modules/special.js，用到才載入）
 * kind='souvenir'（trip=null，全家共用）：name、price（原文）、cost {amt,cur}、note、shop（店名）、placeId（口袋名單）、city、country、
 *   forTrip（哪一趟要買，空白＝照城市對）、qty、local（原文）、carry（攜帶提醒）、spId（名產庫的哪一項）、
 *   shots（給店員看的照片）、bought、boughtAt、boughtBy、source（manual／video／web／shortcut）、url
 * 來源：手動新增、影片・文章結果頁「加入伴手禮清單」、iPhone 捷徑（後端 quick.add 直接寫入）。
 */
(function () {
  'use strict';
  const { esc } = TH;
  const F = { city: '', showBought: false };

  const priceOf = (d) => (d.cost && d.cost.amt ? TH.costText(Object.assign({ per: 'person' }, d.cost)).replace('／人', '') : d.price || '');

  /* ---------- 哪些是這趟要買的：指定了旅程的，或沒指定、還沒買、城市對得到的。手繪手帳和紙本手冊用同一套規則 ---------- */
  const bare = (c) => String(c || '').trim().replace(/[市縣県]$/, ''), same = (a, b) => { a = bare(a); b = bare(b); return !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a)))); };
  const cities = (d) => String((d && d.city) || '').split(/[、，,\/・\s]+/).map(bare).filter(Boolean);
  const isFor = (x, t) => (x.forTrip ? x.forTrip === t.id : !x.bought && t.data.stage !== 'review' && cities(t.data).some((c) => same(c, x.city)));
  const of = async (t) => (await TH.docs.list('souvenir')).filter((x) => isFor(x.data, t)).map((x) => x.data);
  const coming = async () => (await TH.docs.list('trip')).filter((t) => t.data.stage !== 'review' && !(t.data.end && t.data.end < TH.dd.today())).sort((a, b) => ((a.data.start || '9') < (b.data.start || '9') ? -1 : 1));
  /** 從名產庫加入。沒指定旅程就放進最近會去那個城市的一趟 */
  async function fromLib(x, trip) {
    const nat = /全國$/.test(x.city), t = trip || (await coming()).find((q) => (nat ? String(q.data.country || '').includes(x.country) : cities(q.data).some((c) => same(c, x.city)))) || null;
    await TH.docs.save('souvenir', { name: x.name, local: x.local || '', price: '', cost: null, qty: '', note: (x.pick ? '挑小件：' + x.pick + '。' : '') + (x.why || ''), shop: x.where || (x.cat === '當地品牌' ? '想逛的當地品牌' : ''), city: nat ? '' : x.city, country: x.country, carry: x.carry || [], spId: x.id, forTrip: t ? t.id : '', shots: [], bought: false, source: 'library', url: (x.src[0] || {}).url || '' }, { trip: null });
    return t;
  }
  let sp = null;
  const lib = () => (TH.special ? Promise.resolve() : (sp = sp || new Promise((ok, no) => { const e = document.createElement('script'); e.src = 'js/modules/special.js'; e.onload = ok; e.onerror = () => { sp = null; no(new Error('名產庫載入失敗，請確認網路')); }; document.head.appendChild(e); })));

  /** 上面的分頁只畫一次，下面的內容自己重畫（以前整頁重畫，勾完之後分頁會按不動） */
  async function render(view, seg, parts) {
    parts = parts || []; const isLib = parts[1] === 'lib', tid = isLib ? parts[2] : parts[1] === 't' ? parts[2] : '', trip = (tid && (await TH.docs.get(tid))) || null, go = (l, t) => '#/explore/gift' + (l ? '/lib' + (t ? '/' + t.id : '') : t ? '/t/' + t.id : '');
    view.innerHTML = seg + '<div class="v2 gseg"><div class="vseg" style="grid-template-columns:1fr 1fr"><button data-gs="0" aria-pressed="' + !isLib + '"><b>要買的</b></button><button data-gs="1" aria-pressed="' + isLib + '"><b>名產庫</b></button></div>' + (trip ? '<div class="btw"><span class="cap">這趟：<b>' + esc(trip.data.name) + '</b></span><button class="lk2" data-all>看全部旅程</button></div>' : '') + '</div><div id="g_body"></div>';
    view.querySelectorAll('[data-gs]').forEach((b) => (b.onclick = () => TH.go(go(b.dataset.gs === '1', trip)))); const a = TH.$('[data-all]', view); if (a) a.onclick = () => TH.go(go(isLib));
    const body = TH.$('#g_body', view); if (!isLib) return list(body, trip);
    try { await lib(); await TH.special.render(body, trip); } catch (e) { body.innerHTML = '<div class="empty"><p>' + esc(e.message) + '</p></div>'; }
  }
  async function list(view, trip) {
    const tn = {}; (await TH.docs.list('trip')).forEach((t) => { tn[t.id] = t.data.name; });
    const all = (await TH.docs.list('souvenir')).filter((x) => !trip || isFor(x.data, trip));
    const towns = [...new Set(all.map((x) => x.data.city).filter(Boolean))];
    if (F.city && !towns.includes(F.city)) F.city = '';
    const L = all.filter((x) => (!F.city || x.data.city === F.city));
    const todo = L.filter((x) => !x.data.bought), done = L.filter((x) => x.data.bought);
    const groups = {};
    (F.showBought ? L : todo).forEach((x) => { const k = x.data.shop || '（還沒指定店家）'; (groups[k] = groups[k] || []).push(x); });
    view.innerHTML =
      (towns.length > 1 ? '<div class="chips"><button data-c="" class="' + (F.city ? '' : 'cur') + '">全部</button>' + towns.map((c) => '<button data-c="' + esc(c) + '" class="' + (F.city === c ? 'cur' : '') + '">' + esc(c) + '</button>').join('') + '</div>' : '') +
      '<div class="row small muted" style="margin:4px 2px 8px"><span class="grow">還沒買 <b>' + todo.length + '</b> 項・已買 ' + done.length + ' 項</span>' +
      (done.length ? '<label><input type="checkbox" id="g_sb"' + (F.showBought ? ' checked' : '') + '> 顯示已買</label>' : '') + '</div>' +
      (Object.keys(groups).length ? Object.keys(groups).map((shop) => {
        const items = groups[shop], pid = items.find((x) => x.data.placeId);
        return '<div class="card"><div class="row" style="margin-bottom:4px"><div class="grow title" style="font-size:15px">🏪 ' + esc(shop) + '</div>' +
          (pid ? '<a class="small" href="' + esc(mapUrl(pid.data, shop)) + '" target="_blank" rel="noopener">📍 地圖</a>' : '') + '</div>' +
          items.map((x) => { const d = x.data; return '<div class="gift' + (d.bought ? ' done' : '') + '"><input type="checkbox" class="chk" data-b="' + x.id + '"' + (d.bought ? ' checked' : '') + ' aria-label="已買">' +
            '<div class="grow" data-e="' + x.id + '"><div class="gname">' + esc(d.name) + (d.qty ? ' ×' + esc(d.qty) : '') + (priceOf(d) ? ' <span class="small muted">' + esc(priceOf(d)) + '</span>' : '') + '</div>' +
            (d.local && d.local !== d.name ? '<div class="small">' + esc(d.local) + '</div>' : '') + (d.note ? '<div class="small muted">' + esc(d.note) + '</div>' : '') +
            ((d.carry || []).length || (!trip && tn[d.forTrip]) ? '<div class="tgs">' + (d.carry || []).map((c) => '<span class="vt ' + (/不能帶/.test(c) ? 'ban' : 'amber') + '">' + esc(c) + '</span>').join('') + (!trip && tn[d.forTrip] ? '<span class="vt">' + esc(tn[d.forTrip]) + '</span>' : '') + '</div>' : '') +
            (d.bought && d.boughtBy ? '<div class="small muted">✓ ' + esc(d.boughtBy) + ' 買了</div>' : '') +
            ((d.shots || []).length ? '<div class="thumbs">' + d.shots.map((s) => '<img src="' + esc(TH.fileUrl(s)) + '" alt="商品照片">').join('') + '</div>' : '') + '</div></div>'; }).join('') + '</div>';
      }).join('') : '<div class="empty"><div class="big">🎁</div><p>' + (all.length ? '都買齊了！' : '還沒有伴手禮清單') + '</p><p class="muted small">到上面的「名產庫」挑，或按「＋ 伴手禮」自己加。在「影片文章」的結果按「加入伴手禮清單」，iPhone 捷徑找到的商品也會自動放進來。</p></div>') +
      '<button class="btn fab" id="g_add">＋ 伴手禮</button>';
    view.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { F.city = b.dataset.c; list(view, trip); }));
    const sb = TH.$('#g_sb', view); if (sb) sb.onchange = () => { F.showBought = sb.checked; list(view, trip); };
    view.querySelectorAll('[data-b]').forEach((b) => (b.onchange = async () => {
      const x = await TH.docs.get(b.dataset.b);
      await TH.docs.save('souvenir', Object.assign({}, x.data, { bought: b.checked, boughtAt: b.checked ? Date.now() : 0, boughtBy: b.checked ? (await TH.settings.get('myName')) || '' : '' }), { id: x.id, trip: null });
      if (b.checked) TH.toast('✓ ' + x.data.name);
      setTimeout(() => list(view, trip), b.checked ? 500 : 0);
    }));
    view.querySelectorAll('[data-e]').forEach((b) => (b.onclick = async () => edit(await TH.docs.get(b.dataset.e), () => list(view, trip))));
    TH.$('#g_add', view).onclick = () => edit(null, () => list(view, trip), trip);
  }
  const mapUrl = (d, shop) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(shop) + (d.placeGid ? '&query_place_id=' + encodeURIComponent(d.placeGid) : '');

  async function edit(doc, done, trip) {
    const d = Object.assign({ name: '', price: '', note: '', shop: '', city: '', shots: [], qty: '', local: '', forTrip: trip ? trip.id : '' }, doc && doc.data), T = await coming(); if (d.forTrip && !T.some((t) => t.id === d.forTrip)) { const t = await TH.docs.get(d.forTrip); if (t && !t.deleted) T.push(t); }
    let shots = (d.shots || []).slice();
    const places = (await TH.docs.list('place')).filter((p) => /購物|百貨|伴手禮|咖啡甜點|餐廳/.test(p.data.type || '') || p.id === d.placeId);
    const c = TH.sheet.open('<h3>' + (doc ? '修改伴手禮' : '新增伴手禮') + '</h3>' +
      '<label class="f"><span>名稱</span><input type="text" id="g_n" value="' + esc(d.name) + '" placeholder="例如 白色戀人 12 入"></label>' +
      '<div class="grid2"><label class="f"><span>價格</span><input type="text" id="g_p" value="' + esc(d.price) + '" placeholder="例如 1,080 円"></label>' +
      '<label class="f"><span>城市</span><input type="text" id="g_c" value="' + esc(d.city) + '"></label></div>' +
      '<div class="grid2"><label class="f"><span>數量</span><input type="text" id="g_y" inputmode="numeric" value="' + esc(d.qty) + '" placeholder="例如 3"></label>' +
      '<label class="f"><span>哪一趟要買</span><select id="g_tr"><option value="">不指定</option>' + T.map((t) => '<option value="' + t.id + '"' + (t.id === d.forTrip ? ' selected' : '') + '>' + esc(t.data.name) + '</option>').join('') + '</select></label></div>' +
      '<label class="f"><span>當地名稱（給店員看）</span><input type="text" id="g_lo" value="' + esc(d.local) + '"></label>' +
      '<label class="f"><span>在哪裡買</span><input type="text" id="g_s" value="' + esc(d.shop) + '" list="g_sl" placeholder="店名，或從口袋名單選"><datalist id="g_sl">' + places.map((p) => '<option value="' + esc(p.data.name) + '">').join('') + '</datalist></label>' +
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
      await TH.docs.save('souvenir', Object.assign({}, d, { name, price, shop, qty: TH.$('#g_y', c).value.trim(), forTrip: TH.$('#g_tr', c).value, local: TH.$('#g_lo', c).value.trim(), note: TH.$('#g_t', c).value.trim(), city: TH.$('#g_c', c).value.trim() || (pl && pl.data.city) || '', shots,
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

  TH.souvenir = { render, edit, addMany, of, isFor, cities, same, fromLib };
})();
