/* 模組：購物清單（伴手禮・必買）
 * 路徑：#/explore/gift[/t/旅程]（購物清單）、#/explore/gift/lib[/旅程]（名產庫，js/modules/special.js，用到才載入）
 * kind='souvenir'（trip=null，全家共用）：name、price（原文）、cost {amt,cur}、note、shop（店名）、placeId（口袋名單）、city、country、
 *   forTrip（空白＝探索的「購物目錄」，總表；有值＝那一趟的購物清單，數量、已買記在這裡）、catId（從目錄哪一筆來的，js/modules/shoppick.js）、qty、local（原文）、carry（攜帶提醒）、spId（名產庫的哪一項）、
 *   wants／own／buy（代購，規則在 js/lib/proxy.js，畫面在 js/modules/proxy.js，用到才載入）、
 *   cat（藥品／食品／家電／百貨／美妝／其他）、sub（細分類，可以自己取名；分類規則和舊名稱對照在 js/lib/shopcat.js）、shots（商品照、截圖，最多 4 張）、bought、boughtAt、boughtBy、source（manual／video／web／shortcut）、url
 * 來源：貼網址或截圖自動填（後端 gift.read）、影片文章提到的自動列在最上面等你挑（source.souvenirs，處理過的記在 source.giftDone）、手動新增、影片・文章結果頁「加入伴手禮清單」、iPhone 捷徑（後端 quick.add 直接寫入）。
 */
(function () {
  'use strict';
  const { esc } = TH;
  const F = { q: '', co: '', city: '', cat: '', sub: '', who: '', showBought: false, more: false }, SC = window.TH_SHOPCAT, CAT = SC.MAIN;
  const curOf = (p, d) => (/円|¥|yen|JPY/i.test(p) ? 'JPY' : /NT|TWD|台幣/i.test(p) ? 'TWD' : /₩|원|韓元|KRW/i.test(p) ? 'KRW' : /฿|泰銖|THB/i.test(p) ? 'THB' : /€|EUR|歐元/i.test(p) ? 'EUR' : /£|GBP|英鎊/i.test(p) ? 'GBP' : /CHF|瑞士/i.test(p) ? 'CHF' : /Kč|CZK/i.test(p) ? 'CZK' : /US\$|USD|美元/i.test(p) ? 'USD' : /日圓/.test(p) ? 'JPY' : (d.cost && d.cost.cur) || (/台灣|臺灣/.test(d.country || '') || /元$/.test(p) ? 'TWD' : 'JPY'));
  const amtOf = (p) => { const m = String(p || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/); return m ? +m[1] : 0; };

  /* ---------- 影片、貼文提到的商品：分析完自動列在這裡，加入或不要都只處理一次 ---------- */
  async function mentioned(trip) {
    const have = new Set((await TH.docs.list('souvenir')).map((x) => x.data.name)), out = [], seen = new Set();
    (await TH.docs.list('source')).forEach((s) => (s.data.souvenirs || []).forEach((x) => {
      const n = String((x && x.name) || '').trim(); if (!n || have.has(n) || seen.has(n) || (s.data.giftDone || []).includes(n)) return;
      if (trip && !cities(trip.data).some((c) => same(c, s.data.city))) return; seen.add(n); out.push({ s, x });
    }));
    return out;
  }
  const handled = async (id, names) => { const s = await TH.docs.get(id); if (s && !s.deleted) await TH.docs.patch(id, { giftDone: [...new Set((s.data.giftDone || []).concat(names))] }); };

  const priceOf = (d) => (d.cost && d.cost.amt ? TH.costText(Object.assign({ per: 'person' }, d.cost)).replace('／人', '') : d.price || '');

  /* ---------- 哪些是這趟要買的：加進這趟的才算（以前城市對得到就自動算，使用者 2026-12-29 改成自己從目錄挑）。手繪手帳用同一套規則 ---------- */
  const bare = (c) => String(c || '').trim().replace(/[市縣県]$/, ''), same = (a, b) => { a = bare(a); b = bare(b); return !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a)))); };
  const cities = (d) => String((d && d.city) || '').split(/[、，,\/・\s]+/).map(bare).filter(Boolean);
  const isFor = (x, t) => x.forTrip === t.id;
  const of = async (t) => (await TH.docs.list('souvenir')).filter((x) => isFor(x.data, t)).map((x) => x.data);
  const coming = async () => (await TH.docs.list('trip')).filter((t) => t.data.stage !== 'review' && !(t.data.end && t.data.end < TH.dd.today())).sort((a, b) => ((a.data.start || '9') < (b.data.start || '9') ? -1 : 1));
  /** 從名產庫加入：從旅程進來就放那趟，不然放目錄 */
  async function fromLib(x, trip) {
    const nat = /全國$/.test(x.city), t = trip || null;
    const fd = /零食|特色產品/.test(x.cat) ? SC.food(x) || (x.cat === '零食' ? '雜項' : '') : '', kind = fd ? ['食品', fd] : x.cat === '手工藝品' ? ['百貨', ''] : ['', ''];   // 特色產品看不出是吃的就不猜
    await TH.docs.save('souvenir', { name: x.name, local: x.local || '', cat: kind[0], sub: kind[1], price: '', cost: null, qty: '', note: (x.pick ? '挑小件：' + x.pick + '。' : '') + (x.why || ''), shop: x.where || (x.cat === '當地品牌' ? '想逛的當地品牌' : ''), city: nat ? '' : x.city, country: x.country, carry: x.carry || [], spId: x.id, forTrip: t ? t.id : '', shots: x.img ? [x.img.u] : [], credit: x.img ? [x.img.by, x.img.lic].filter(Boolean).join('，') : '', bought: false, source: 'library', url: (x.src[0] || {}).url || '' }, { trip: null });
    return t;
  }
  let sp = null;
  const lib = () => (TH.special ? Promise.resolve() : (sp = sp || new Promise((ok, no) => { const e = document.createElement('script'); e.src = 'js/modules/special.js'; e.onload = ok; e.onerror = () => { sp = null; no(new Error('名產庫載入失敗，請確認網路')); }; document.head.appendChild(e); })));

  let px = null; const js = (f) => new Promise((ok, no) => { const e = document.createElement('script'); e.src = f; e.onload = ok; e.onerror = () => { px = null; no(new Error('代購功能還沒存到手機，連上網路再試一次')); }; document.head.append(e); });
  /** 代購：用到才載入 */
  const proxy = () => (px = px || js('js/lib/proxy.js').then(() => js('js/modules/proxy.js')));
  let pp = null; const picker = () => (TH.shoppick ? Promise.resolve() : (pp = pp || js('js/modules/shoppick.js').catch(() => { pp = null; throw new Error('這個功能還沒存到手機，連上網路再試一次'); })));
  const forWho = (d) => (d.wants || []).filter((w) => w && w.n && w.q);

  /** 上面的分頁只畫一次，下面的內容自己重畫（以前整頁重畫，勾完之後分頁會按不動） */
  async function render(view, seg, parts) {
    parts = parts || []; const isLib = parts[1] === 'lib', tid = isLib ? parts[2] : parts[1] === 't' ? parts[2] : '', trip = (tid && (await TH.docs.get(tid))) || null, go = (l, t) => '#/explore/gift' + (l ? '/lib' + (t ? '/' + t.id : '') : t ? '/t/' + t.id : '');
    view.innerHTML = seg + '<div class="v2 gseg"><div class="vseg" style="grid-template-columns:1fr 1fr"><button data-gs="0" aria-pressed="' + !isLib + '"><b>' + (trip ? '購物清單' : '購物目錄') + '</b></button><button data-gs="1" aria-pressed="' + isLib + '"><b>名產庫</b></button></div>' + (trip ? '<div class="btw"><span class="cap">這趟：<b>' + esc(trip.data.name) + '</b></span><button class="lk2" data-all>' + (isLib ? '看全部' : '看購物目錄') + '</button></div>' : '') + '</div><div id="g_body"></div>';
    view.querySelectorAll('[data-gs]').forEach((b) => (b.onclick = () => TH.go(go(b.dataset.gs === '1', trip)))); const a = TH.$('[data-all]', view); if (a) a.onclick = () => TH.go(go(isLib));
    const body = TH.$('#g_body', view); if (!isLib) return list(body, trip);
    try { await lib(); await TH.special.render(body, trip); } catch (e) { body.innerHTML = '<div class="empty"><p>' + esc(e.message) + '</p></div>'; }
  }
  async function list(view, trip) {
    const tn = {}, canEdit = (await TH.settings.get('role')) !== 'viewer'; (await TH.docs.list('trip')).forEach((t) => { tn[t.id] = t.data.name; });
    const all = (await TH.docs.list('souvenir')).filter((x) => (trip ? isFor(x.data, trip) : !x.data.forTrip));
    const soon = trip ? [] : await coming(), inTrip = {}; if (!trip) (await TH.docs.list('souvenir')).forEach((x) => { if (x.data.forTrip && x.data.catId && tn[x.data.forTrip]) (inTrip[x.data.catId] = inTrip[x.data.catId] || []).push(x.data); });
    const cos = trip ? [] : [...new Set(all.map((x) => x.data.country || '?'))].sort((a, b) => (a === '?') - (b === '?') || (b === '日本') - (a === '日本')); if (F.co && !cos.includes(F.co)) F.co = '';
    const towns = trip ? [...new Set(all.map((x) => x.data.city).filter(Boolean))] : [];
    if (F.city && !towns.includes(F.city)) F.city = '';
    const by = (await TH.settings.get('shopBy')) === 'shop' ? 'shop' : 'cat', inCo = (x) => trip || !F.co || (x.data.country || '?') === F.co, cnt = (c, s) => all.filter((x) => { const k = SC.of(x.data); return (!trip || !x.data.bought) && inCo(x) && k[0] === c && (s == null || k[1] === s); }).length;
    const subs = F.cat ? SC.subs(F.cat, all.map((x) => x.data)).filter((s) => all.some((x) => { const k = SC.of(x.data); return k[0] === F.cat && k[1] === s; })) : []; if (F.sub && !subs.includes(F.sub)) F.sub = '';
    const whos = [...new Set(all.flatMap((x) => forWho(x.data).map((w) => w.n)))]; if (F.who && F.who !== '*' && !whos.includes(F.who)) F.who = ''; if (!whos.length) F.who = '';
    const L = all.filter((x) => inCo(x) && (!F.city || x.data.city === F.city) && (!F.cat || SC.of(x.data)[0] === F.cat) && (!F.sub || SC.of(x.data)[1] === F.sub) && (!F.who || (F.who === '*' ? !forWho(x.data).length || +x.data.own > 0 : forWho(x.data).some((w) => w.n === F.who)))), M = canEdit ? await mentioned(trip) : [];
    const todo = L.filter((x) => !x.data.bought), done = L.filter((x) => x.data.bought);
    const show = !trip || F.showBought ? L : todo, groups = {};
    if (by === 'shop') show.forEach((x) => { const k = x.data.shop || '（還沒指定店家）'; (groups[k] = groups[k] || []).push(x); });
    else SC.group(show).forEach((g) => { groups[F.cat && g.sub ? g.sub : (g.cat || '還沒分類') + (g.sub ? '｜' + g.sub : '')] = g.items; });
    const msec = M.length ? '<section class="card gm"><b>影片和貼文提到的 ' + M.length + ' 項</b><p class="small muted">自動整理好的，要買的按加入</p>' + M.slice(0, F.more ? 99 : 3).map((m, i) => '<div class="gift"><div class="grow"><div class="gname">' + esc(m.x.name) + (m.x.price ? ' <span class="small muted">' + esc(m.x.price) + '</span>' : '') + '</div><div class="small muted">' + esc([m.x.where, m.x.note].filter(Boolean).join('，')) + '</div><a class="small muted" href="#/explore/video/' + m.s.id + '">' + esc((m.s.data.platform || '影片') + '：' + String(m.s.data.title || '').slice(0, 24)) + '</a></div><div class="gmb"><button class="btn small" data-my="' + i + '">加入</button><button class="btn sec small" data-mn="' + i + '">不要</button></div></div>').join('') + (M.length > 3 && !F.more ? '<button class="btn sec small" data-mm>看全部 ' + M.length + ' 項</button>' : '') + '</section>' : '';
    const act = (x) => { const d = x.data, L = inTrip[x.id] || []; return '<button class="btn sec small block" data-at="' + x.id + '" style="margin-top:8px">＋ 加到行程</button>' + (L.length ? '<div class="tgs" style="margin-top:6px">' + L.map((q) => '<span class="vt">' + esc(tn[q.forTrip]) + ' ×' + esc(q.qty || 1) + (q.bought ? ' 已買' : '') + '</span>').join('') + '</div>' : ''); };
    view.innerHTML = msec +
      (trip && canEdit ? '<button class="btn sec block" data-pick style="margin-bottom:12px">＋ 從購物目錄挑</button>' : '') +
      (all.length ? '<div class="v2 xl" style="margin-bottom:12px"><div class="xbar" style="grid-template-columns:1fr"><input type="search" id="g_q" enterkeyhint="search" placeholder="搜尋品名、店家、用途" value="' + esc(F.q) + '"></div></div>' : '') +
      (soon.length ? '<div class="small muted" style="margin:0 2px 6px">打勾已買、改數量，到行程的清單</div><div class="chips">' + soon.map((t) => '<button data-tl="' + t.id + '">' + esc(t.data.name) + ' ›</button>').join('') + '</div>' : '') +
      (cos.length > 1 ? '<div class="chips"><button data-co="" class="' + (F.co ? '' : 'cur') + '">全部國家</button>' + cos.map((c) => '<button data-co="' + esc(c) + '" class="' + (F.co === c ? 'cur' : '') + '">' + (c === '?' ? '還沒選國家' : esc(c)) + ' ' + all.filter((x) => (x.data.country || '?') === c).length + '</button>').join('') + '</div>' : '') +
      (towns.length > 1 ? '<div class="chips"><button data-c="" class="' + (F.city ? '' : 'cur') + '">全部</button>' + towns.map((c) => '<button data-c="' + esc(c) + '" class="' + (F.city === c ? 'cur' : '') + '">' + esc(c) + '</button>').join('') + '</div>' : '') +
      '<div class="chips"><button data-kt="" class="' + (F.cat ? '' : 'cur') + '">全部種類</button>' + CAT.map((c) => '<button data-kt="' + c + '" class="' + (F.cat === c ? 'cur' : '') + '">' + c + (cnt(c) ? ' ' + cnt(c) : '') + '</button>').join('') + '</div>' +
      (subs.length > 1 ? '<div class="chips"><button data-ks="" class="' + (F.sub ? '' : 'cur') + '">全部' + F.cat + '</button>' + subs.map((s) => '<button data-ks="' + esc(s) + '" class="' + (F.sub === s ? 'cur' : '') + '">' + esc(s) + (cnt(F.cat, s) ? ' ' + cnt(F.cat, s) : '') + '</button>').join('') + '</div>' : '') +
      (whos.length ? '<div class="chips"><button data-wo="" class="' + (F.who ? '' : 'cur') + '">全部的人</button><button data-wo="*" class="' + (F.who === '*' ? 'cur' : '') + '">自己</button>' + whos.map((n) => '<button data-wo="' + esc(n) + '" class="' + (F.who === n ? 'cur' : '') + '">代購 ' + esc(n) + '</button>').join('') + '</div><div id="g_px" style="margin-bottom:12px"></div>' : '') +
      '<div class="row small muted" style="margin:4px 2px 8px"><span class="grow">' + (trip ? '還沒買 <b>' + todo.length + '</b> 項・已買 ' + done.length + ' 項' : '目錄 <b id="g_cn">' + L.length + '</b> 項') + '</span>' +
      (trip && done.length ? '<label><input type="checkbox" id="g_sb"' + (F.showBought ? ' checked' : '') + '> 顯示已買</label>' : '') + '<button class="lk2" data-by>' + (by === 'shop' ? '改照分類排' : '改照店家排') + '</button></div>' +
      (Object.keys(groups).length ? Object.keys(groups).map((shop) => {
        const items = groups[shop], lim = by === 'cat' && items.some((x) => (x.data.carry || []).includes(SC.LIMIT)), pid = by === 'shop' && items.find((x) => x.data.placeId);
        return '<div class="card"><div class="row" style="margin-bottom:4px"><div class="grow title" style="font-size:15px">' + (by === 'shop' ? '🏪 ' : '') + esc(shop) + ' <span class="small muted" data-gn>' + items.length + '</span></div>' +
          (pid ? '<a class="small" href="' + esc(mapUrl(pid.data, shop)) + '" target="_blank" rel="noopener">📍 地圖</a>' : '') + '</div>' + (lim ? '<div class="tgs" style="margin:0 0 6px"><span class="vt amber">' + SC.LIMIT + '</span></div>' : '') +
          items.map((x) => { const d = lim ? Object.assign({}, x.data, { carry: x.data.carry && x.data.carry.filter((c) => c !== SC.LIMIT) }) : x.data; return '<div class="gift' + (trip && d.bought ? ' done' : '') + '" data-q="' + esc(SC.text(d)) + '">' + (trip ? '<input type="checkbox" class="chk" data-b="' + x.id + '"' + (d.bought ? ' checked' : '') + ' aria-label="已買">' : '') +
            '<div class="grow"><div data-e="' + x.id + '"><div class="gname">' + esc(d.name) + (trip && d.qty ? ' ×' + esc(d.qty) : '') + (priceOf(d) ? ' <span class="small muted">' + esc(priceOf(d)) + '</span>' : '') + '</div>' +
            (d.local && d.local !== d.name ? '<div class="small">' + esc(d.local) + '</div>' : '') + (by === 'cat' && d.shop ? '<div class="small muted">🏪 ' + esc(d.shop) + '</div>' : '') + (d.note ? '<div class="small muted">' + esc(d.note) + '</div>' : '') +
            ((d.carry || []).length || forWho(d).length || (!trip && F.co !== d.country) ? '<div class="tgs">' + forWho(d).map((w) => '<span class="vt">代購 ' + esc(w.n) + ' ×' + w.q + '</span>').join('') + (forWho(d).length && +d.own ? '<span class="vt">自己 ×' + d.own + '</span>' : '') + (d.carry || []).map((c) => '<span class="vt ' + (/不能帶/.test(c) ? 'ban' : 'amber') + '">' + esc(c) + '</span>').join('') + (!trip && F.co !== d.country ? '<span class="vt' + (d.country ? '' : ' amber') + '">' + esc(d.country || '還沒選國家') + '</span>' : '') + '</div>' : '') +
            (trip && d.bought && d.boughtBy ? '<div class="small muted">✓ ' + esc(d.boughtBy) + ' 買了</div>' : '') +
            ((d.shots || []).length ? '<div class="thumbs">' + d.shots.map((s) => '<img src="' + esc(TH.fileUrl(s)) + '" alt="商品照片" loading="lazy">').join('') + '</div>' : '') + '</div>' + (!trip && canEdit ? act(x) : '') + '</div></div>'; }).join('') + '</div>';
      }).join('') : '<div class="empty"><div class="big">🎁</div><p>' + (F.cat && !L.length ? '還沒有' + (trip ? '要買的' : '') + F.cat : all.length ? '都買齊了！' : trip ? '這趟的購物清單還是空的' : '購物目錄還是空的') + '</p><p class="muted small">' + (trip ? '按「從購物目錄挑」，' : '') + '到上面的「名產庫」挑，或按右下角的「＋」貼網址、選截圖。「影片文章」和 iPhone 捷徑找到的商品也會自動列在這裡。</p></div>') +
      (canEdit ? '<button class="btn fab" id="g_add">＋ ' + (F.cat && F.cat !== '其他' ? '加' + F.cat : '加一項') + '</button>' : '');
    /* 搜尋只把不符合的藏起來，不重畫，打注音時字才不會斷掉 */
    const qi = TH.$('#g_q', view), hunt = () => {
      let n = 0; view.querySelectorAll('.gift[data-q]').forEach((g) => { const on = SC.match(g.dataset.q, F.q); g.hidden = !on; g.style.display = on ? '' : 'none'; if (on) n++; });
      view.querySelectorAll('.card').forEach((s) => { const G = [...s.querySelectorAll('.gift[data-q]')], k = G.filter((g) => !g.hidden).length, h = TH.$('[data-gn]', s); if (G.length) s.style.display = k ? '' : 'none'; if (h) h.textContent = k; });
      const c = TH.$('#g_cn', view); if (c) c.textContent = n; let e = TH.$('#g_qe', view); if (!e) { e = document.createElement('p'); e.id = 'g_qe'; e.className = 'small muted'; e.style.cssText = 'text-align:center;padding:24px 0'; view.append(e); } e.textContent = F.q && !n && show.length ? '找不到「' + F.q + '」' + (F.cat || F.co ? '，上面的國家或種類改成「全部」再試' : '') : '';
    };
    if (qi) { qi.oninput = () => { F.q = qi.value.trim(); hunt(); }; if (F.q) hunt(); } else F.q = '';
    view.querySelectorAll('[data-co]').forEach((b) => (b.onclick = () => { F.co = b.dataset.co; list(view, trip); })); view.querySelectorAll('[data-tl]').forEach((b) => (b.onclick = () => TH.go('#/explore/gift/t/' + b.dataset.tl)));
    view.querySelectorAll('[data-at]').forEach((b) => (b.onclick = async () => { try { await picker(); } catch (e) { return TH.toast(e.message); } TH.shoppick.add(await TH.docs.get(b.dataset.at), soon, () => list(view, trip)); }));
    const pk = TH.$('[data-pick]', view); if (pk) pk.onclick = async () => { try { await picker(); } catch (e) { return TH.toast(e.message); } TH.shoppick.pick(trip, () => list(view, trip)); };
    view.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { F.city = b.dataset.c; list(view, trip); }));
    view.querySelectorAll('[data-kt]').forEach((b) => (b.onclick = () => { F.cat = b.dataset.kt; F.sub = ''; list(view, trip); }));
    view.querySelectorAll('[data-ks]').forEach((b) => (b.onclick = () => { F.sub = b.dataset.ks; list(view, trip); })); TH.$('[data-by]', view).onclick = async () => { await TH.settings.set({ shopBy: by === 'shop' ? 'cat' : 'shop' }); list(view, trip); }; const mm = TH.$('[data-mm]', view); if (mm) mm.onclick = () => { F.more = true; list(view, trip); };
    view.querySelectorAll('[data-my],[data-mn]').forEach((b) => (b.onclick = async () => {
      const yes = b.dataset.my != null, m = M[+(yes ? b.dataset.my : b.dataset.mn)], d = m.s.data; b.disabled = true;
      if (yes) await addMany([m.x], { city: d.city, country: d.country, url: d.url, srcId: m.s.id, source: String(d.platform || 'video').toLowerCase(), forTrip: trip ? trip.id : '' }); await handled(m.s.id, [String(m.x.name).trim()]);
      if (yes) TH.toast('已加入 ' + m.x.name); else TH.undo('不買 ' + m.x.name, '', async () => { const s = await TH.docs.get(m.s.id); await TH.docs.patch(m.s.id, { giftDone: (s.data.giftDone || []).filter((n) => n !== String(m.x.name).trim()) }); list(view, trip); });
      list(view, trip);
    }));
    view.querySelectorAll('[data-wo]').forEach((b) => (b.onclick = () => { F.who = b.dataset.wo; list(view, trip); })); const pb = TH.$('#g_px', view); if (pb && F.who && F.who !== '*') { const n = F.who; proxy().then(() => TH.proxy.sum(pb, n, all.filter((x) => forWho(x.data).some((w) => w.n === n)), trip, canEdit, () => list(view, trip))).catch((e) => TH.toast(e.message)); }
    const sb = TH.$('#g_sb', view); if (sb) sb.onchange = () => { F.showBought = sb.checked; list(view, trip); };
    view.querySelectorAll('[data-b]').forEach((b) => (b.onchange = async () => {
      const x = await TH.docs.get(b.dataset.b);
      await TH.docs.patch(x.id, { bought: b.checked, boughtAt: b.checked ? Date.now() : 0, boughtBy: b.checked ? (await TH.settings.get('myName')) || '' : '' });
      if (b.checked && forWho(x.data).length) proxy().then(() => TH.proxy.bought(x.id, () => list(view, trip))).catch((e) => TH.toast(e.message)); else if (b.checked) TH.toast('✓ ' + x.data.name);
      setTimeout(() => list(view, trip), b.checked ? 500 : 0);
    }));
    view.querySelectorAll('[data-e]').forEach((b) => (b.onclick = async () => edit(await TH.docs.get(b.dataset.e), () => list(view, trip))));
    if (canEdit) TH.$('#g_add', view).onclick = () => edit(null, () => list(view, trip), trip, Object.assign({ cat: F.cat, sub: F.sub }, F.co && F.co !== '?' ? { country: F.co } : {}));
  }
  const mapUrl = (d, shop) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(shop) + (d.placeGid ? '&query_place_id=' + encodeURIComponent(d.placeGid) : '');

  async function edit(doc, done, trip, pre) {
    try { await proxy(); } catch (e) { return TH.toast(e.message); }
    const d = Object.assign({ name: '', price: '', note: '', shop: '', city: '', shots: [], qty: '', local: '', cat: '', url: '', carry: [], forTrip: trip ? trip.id : '' }, doc ? doc.data : pre), T = await coming(), allD = (await TH.docs.list('souvenir')).map((x) => x.data); [d.cat, d.sub] = SC.of(d); const cata = !d.forTrip;   // 目錄的一項：沒有數量、已買、哪一趟
    if (!d.country && d.forTrip) d.country = SC.countries((T.find((t) => t.id === d.forTrip) || { data: {} }).data.country)[0] || '';
    const NC = [...new Set([d.country].concat(T.flatMap((t) => SC.countries(t.data.country)), allD.map((x) => x.country), SC.NEAR, SC.EU).filter(Boolean))]; if (d.forTrip && !T.some((t) => t.id === d.forTrip)) { const t = await TH.docs.get(d.forTrip); if (t && !t.deleted) T.push(t); }
    let shots = (d.shots || []).slice();
    const places = (await TH.docs.list('place')).filter((p) => /購物|百貨|伴手禮|咖啡甜點|餐廳/.test(p.data.type || '') || p.id === d.placeId);
    const c = TH.sheet.open('<h3>' + (doc ? '修改' : cata ? '加到購物目錄' : '加到這趟的清單') + '</h3>' +
      '<div class="findbox gread"><b class="small">貼網址或選截圖，自動填好</b><div class="row" style="gap:6px;margin-top:6px"><input type="url" id="g_u" class="grow" value="' + esc(d.url) + '" placeholder="商品網頁、IG、Threads" enterkeyhint="go"><button type="button" class="btn small" id="g_go">讀取</button></div><label class="btn sec small block" style="margin-top:8px;text-align:center">從截圖讀取<input type="file" id="g_sh" accept="image/*" multiple hidden></label><div id="g_m" class="small" aria-live="polite"></div></div>' +
      '<label class="f"><span>名稱</span><input type="text" id="g_n" value="' + esc(d.name) + '" placeholder="例如 白色戀人 12 入"></label>' +
      '<div class="grid2"><label class="f"><span>售價</span><input type="text" id="g_p" value="' + esc(d.price) + '" placeholder="例如 1,080 円"></label>' +
      '<label class="f"><span>在哪個國家買</span><select id="g_co"><option value="">請選</option>' + NC.map((n) => '<option value="' + esc(n) + '"' + (n === d.country ? ' selected' : '') + '>' + esc(n === '歐洲' ? '歐洲（很多國都有）' : n) + '</option>').join('') + '</select></label></div>' +
      '<div id="g_pf"></div><label class="f"' + (cata ? ' style="display:none"' : '') + '><span>哪一趟要買</span><select id="g_tr"><option value="">不指定</option>' + T.map((t) => '<option value="' + t.id + '"' + (t.id === d.forTrip ? ' selected' : '') + '>' + esc(t.data.name) + '</option>').join('') + '</select></label>' +
      '<div class="grid2"><label class="f"><span>種類</span><select id="g_k"><option value="">還沒分</option>' + CAT.map((k) => '<option' + (k === d.cat ? ' selected' : '') + '>' + k + '</option>').join('') + '</select></label><label class="f"><span>細分類</span><select id="g_kb"></select></label></div><div id="g_w"></div>' +
      '<label class="f"><span>城市（哪裡都有就空白）</span><input type="text" id="g_c" value="' + esc(d.city) + '"></label><label class="f"><span>當地名稱（給店員看）</span><input type="text" id="g_lo" value="' + esc(d.local) + '"></label>' +
      '<label class="f"><span>在哪裡買</span><input type="text" id="g_s" value="' + esc(d.shop) + '" list="g_sl" placeholder="店名，或從口袋名單選"><datalist id="g_sl">' + places.map((p) => '<option value="' + esc(p.data.name) + '">').join('') + '</datalist></label>' +
      '<label class="f"><span>筆記（口味、限定、保存期限）</span><textarea id="g_t" rows="2">' + esc(d.note) + '</textarea></label>' +
      '<div class="f"><span>照片和截圖（最多 4 張，可以拿給店員看）</span></div><label class="btn sec small block" style="text-align:center">加照片<input type="file" id="g_f" accept="image/*" multiple hidden></label><div class="thumbs" id="g_th"></div>' +
      (!cata && !doc ? '<label class="row" style="gap:10px;min-height:44px"><input type="checkbox" class="chk" id="g_ca" checked><span>也存進購物目錄，下次去還能挑</span></label>' : '') + '<div class="row"><button class="btn sec" id="g_x" style="flex:1">' + (doc ? '刪除' : '取消') + '</button><button class="btn" id="g_ok" style="flex:2">儲存</button></div>');
    const draw = () => { TH.$('#g_th', c).innerHTML = shots.map((s, i) => '<img src="' + esc(TH.fileUrl(s)) + '" data-i="' + i + '" alt="照片，點一下移除">').join('') + (shots.length ? '<small class="muted">點照片可移除</small>' : ''); c.querySelectorAll('#g_th img').forEach((im) => (im.onclick = () => { shots.splice(+im.dataset.i, 1); draw(); })); };
    draw();
    const $ = (q) => TH.$('#g_' + q, c), msg = (h) => ($('m').innerHTML = h), warn = () => { $('w').innerHTML = (d.carry || []).length ? '<div class="tgs" style="margin:0 0 10px">' + d.carry.map((x) => '<span class="vt ' + (/不能帶/.test(x) ? 'ban' : 'amber') + '">' + esc(x) + '</span>').join('') + '</div>' : ''; }; let sub = d.sub;
    /* 細分類跟著種類換；最後一個可以自己取名 */
    const kb = () => { const k = $('k').value, L = k ? SC.subs(k, allD) : []; if (sub && !L.includes(sub)) L.push(sub); $('kb').disabled = !k; $('kb').innerHTML = '<option value="">' + (k ? '不細分' : '先選種類') + '</option>' + L.map((s) => '<option' + (s === sub ? ' selected' : '') + '>' + esc(s) + '</option>').join('') + (k ? '<option value="+">＋ 自己取名…</option>' : ''); d.carry = SC.carry(d.carry, k, sub); warn(); };
    $('k').onchange = () => { sub = ''; kb(); }; $('kb').onchange = () => { const v = $('kb').value; if (v === '+') { const n = (prompt('細分類的名稱') || '').trim().slice(0, 12); if (n) sub = n; } else sub = v; kb(); }; kb(); if (doc) { d.carry = doc.data.carry || []; warn(); }   // 打開舊的：先照原本存的提醒，改了種類才重算
    const put = async (list) => { for (const f of list) { if (shots.length >= 4) { TH.toast('最多 4 張，其他的沒加'); break; } try { shots.push(await TH.shrinkImage(f, 1200)); } catch (e) { TH.toast('有一張照片讀不到'); } } draw(); };
    $('f').onchange = async (e) => { const L = [...e.target.files]; e.target.value = ''; await put(L); };
    const pf = cata && !forWho(d).length ? { read: () => ({ wants: [], own: 0, qty: d.qty || '' }) } : await TH.proxy.form(TH.$('#g_pf', c), d, () => { const q = TH.$('#g_tr', c); if (!q.value && T.length === 1) q.value = T[0].id; });   // 只有一趟要出發：代購直接放進那趟
    /** 自動填：只填空的，已經打的字不蓋掉 */
    const fill = (x) => {
      const set = (q, v) => { if (v && !$(q).value.trim()) $(q).value = v; }; set('n', x.name); set('lo', x.local !== x.name ? x.local : ''); set('p', x.price); set('c', x.city); set('s', x.where); set('t', x.note); const kc = SC.of(x);
      if (!$('co').value && x.country) { const n = SC.countries(x.country)[0]; if (![...$('co').options].some((o) => o.value === n)) $('co').add(new Option(n, n)); $('co').value = n; } if (!d.cost && x.cost) d.cost = x.cost; d.carry = [...new Set((d.carry || []).concat(x.carry || []))]; if (!$('k').value) { $('k').value = kc[0]; sub = kc[1]; } if ($('k').value === kc[0] && !sub) sub = kc[1]; kb();
      msg('<p>填好了，看一下對不對。' + (x.price ? '' : '沒寫價格，可以自己補。') + '</p>'); $('n').scrollIntoView({ block: 'center', behavior: 'smooth' });
    };
    const read = async (args, pics) => {
      if (!navigator.onLine) return msg('<p>現在沒有網路，可以先自己填。</p>'); const bs = [$('go'), $('sh')]; bs.forEach((b) => (b.disabled = true)); msg('<p>讀取中，約 10 到 20 秒…</p>');
      try {
        const r = await TH.apiJob('gift.read', args); if (!c.contains($('m'))) return;
        if (r.img && shots.length < 4) try { await put([await (await fetch(r.img)).blob()]); } catch (e) { /* 沒有圖也可以存 */ }
        if (r.items.length === 1) fill(r.items[0]);
        else {
          msg('<p><b>找到 ' + r.items.length + ' 項</b></p>' + r.items.map((x, i) => '<label class="row gpk"><input type="checkbox" class="chk" data-gp="' + i + '" checked><span class="grow"><b>' + esc(x.name) + '</b>' + (x.price ? '　' + esc(x.price) : '') + '<br><span class="muted">' + esc([SC.of(x).filter(Boolean).join('・'), x.where].filter(Boolean).join('，')) + '</span>' + ((x.carry || []).length ? '<span class="tgs" style="margin-top:4px">' + x.carry.map((q) => '<span class="vt ' + (/不能帶/.test(q) ? 'ban' : 'amber') + '">' + esc(q) + '</span>').join('') + '</span>' : '') + '</span></label>').join('') + '<button type="button" class="btn block" id="g_all">把勾選的加進清單</button>');
          $('all').onclick = async () => {
            const L = [...c.querySelectorAll('[data-gp]')].filter((b) => b.checked).map((b) => r.items[+b.dataset.gp]); if (!L.length) return TH.toast('先勾要買的'); $('all').disabled = true;
            const n = await addMany(L, { city: $('c').value.trim(), country: $('co').value, url: args.url || '', source: args.url ? 'web' : 'shot', forTrip: $('tr').value, shots: shots.slice(0, 1), want: pf.read() }); TH.sheet.close(); TH.toast(n ? '加了 ' + n + ' 項' + (n < L.length ? '，其他的本來就有' : '') : '清單裡都有了'); done && done();
          };
        }
      } catch (e) { msg('<p>' + esc(/不認得|unknown|沒有這個/i.test(e.message) ? '後端還沒更新，等 10 分鐘再試' : e.message) + '</p>'); } finally { bs.forEach((b) => b && (b.disabled = false)); }
    };
    const goUrl = () => { const u = ($('u').value.match(/https?:\/\/\S+/) || [])[0]; if (!u) return TH.toast('先貼網址'); $('u').value = u; read({ url: u }); };
    $('go').onclick = goUrl; $('u').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); goUrl(); } };
    $('sh').onchange = async (e) => { const L = [...e.target.files].slice(0, 4); e.target.value = ''; if (!L.length) return; const big = []; for (const f of L) try { big.push(await TH.shrinkImage(f, 1600)); } catch (x) { /* 讀不到的跳過 */ } if (!big.length) return TH.toast('照片讀不到'); await put(L); read({ images: big }); };
    TH.$('#g_x', c).onclick = async () => { if (doc) { if (!confirm('刪除？')) return; await TH.docs.remove(doc.id); } TH.sheet.close(); done && done(); };
    TH.$('#g_ok', c).onclick = async () => {
      const name = TH.$('#g_n', c).value.trim(); if (!name) return TH.toast('填名稱');
      const shop = TH.$('#g_s', c).value.trim(), pl = places.find((p) => p.data.name === shop);
      const price = TH.$('#g_p', c).value.trim(), am = amtOf(price), W = pf.read(), tr = TH.$('#g_tr', c).value; if (!$('co').value) { $('co').focus(); return TH.toast('選在哪個國家買'); } d.country = $('co').value;
      const twin = !doc && (await TH.docs.list('souvenir')).find((x) => !x.data.bought && x.data.name === name && (x.data.forTrip || '') === tr);   // 別人也要一樣的：合在同一項，在店裡一次買
      if (twin && confirm('清單裡已經有「' + name + '」。' + (cata ? '不用再加一次，按「取消」還是可以另外加。' : '要把數量加在一起嗎？'))) { if (cata) return TH.sheet.close(); await TH.docs.patch(twin.id, window.TH_PROXY.merge(twin.data, W.wants, W.wants.length ? W.own : W.qty || 1)); TH.sheet.close(); TH.toast('已合在一起'); return done && done(); }
      const out = Object.assign({}, d, { name, price, shop, forTrip: TH.$('#g_tr', c).value, local: TH.$('#g_lo', c).value.trim(), note: TH.$('#g_t', c).value.trim(), city: TH.$('#g_c', c).value.trim() || (pl && pl.data.city) || '', shots, wants: W.wants, own: W.own, qty: W.qty,
        placeId: pl ? pl.id : (shop === d.shop ? d.placeId || '' : ''), placeGid: pl ? pl.data.gid || '' : (d.placeGid || ''),
        cost: am ? { amt: am, cur: curOf(price, d) } : null, cat: $('k').value, sub: $('k').value ? sub : '', url: ($('u').value.match(/https?:\/\/\S+/) || [''])[0], carry: d.carry || [],
        bought: !!d.bought, source: d.source || 'manual' }), ca = $('ca');
      if (ca && ca.checked && tr && !W.wants.length) { const ex = (await TH.docs.list('souvenir')).find((x) => !x.data.forTrip && x.data.name === name); out.catId = (ex || (await TH.docs.save('souvenir', Object.assign({}, out, { forTrip: '', qty: '' }), { trip: null }))).id; }
      await TH.docs.saveForm('souvenir', doc, out, { trip: null });
      TH.sheet.close(); TH.toast('已儲存'); done && done();
    };
  }

  /** 從影片・文章結果批次加入：items=[{name, where, price, note}] */
  async function addMany(items, ctx) {
    const old = await TH.docs.list('souvenir'), have = old.map((x) => x.data.name + '|' + (x.data.shop || '')), Wn = ctx.want && ctx.want.wants.length ? ctx.want : null;
    let n = 0;
    for (const it of items) {
      const same = Wn && old.find((x) => !x.data.bought && x.data.name === it.name && (x.data.forTrip || '') === (ctx.forTrip || '')); if (same) { await TH.docs.patch(same.id, window.TH_PROXY.merge(same.data, Wn.wants, Wn.own)); n++; continue; }
      if (!it.name || (!Wn && have.includes(it.name + '|' + (it.where || '')))) continue;
      await TH.docs.save('souvenir', { name: it.name, price: it.price || '', cost: it.cost || (amtOf(it.price) ? { amt: amtOf(it.price), cur: curOf(it.price, { country: ctx.country }) } : null),
        note: it.note || '', shop: it.where || '', city: ctx.city || it.city || '', country: ctx.country || it.country || '', local: it.local && it.local !== it.name ? it.local : '', cat: SC.of(it)[0], sub: SC.of(it)[1], carry: it.carry || [], shots: ctx.shots || [], forTrip: ctx.forTrip || '', wants: Wn ? Wn.wants : [], own: Wn ? Wn.own : 0, qty: ctx.want ? ctx.want.qty : '', bought: false, source: ctx.source || 'video', url: ctx.url || '', srcId: ctx.srcId || '' }, { trip: null });
      n++;
    }
    return n;
  }

  TH.souvenir = { render, edit, addMany, handled, of, isFor, cities, same, fromLib };
})();
