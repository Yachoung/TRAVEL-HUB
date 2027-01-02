/* 模組：名產庫（#/explore/gift/lib）。用到才載入（TH.souvenir 叫它）。
 * 後端每天查 2 個城市（sp.*）；這裡照 國家 → 城市 → 類別 看，按「要買」就加進購物清單。
 * 名產庫只記「有哪些」，要買、已買、數量都記在伴手禮（souvenir，spId 對回來），更新名產不會動到。 */
(function () {
  'use strict';
  const { esc } = TH, ic = (n, z) => TH.icon(n, z), S = { country: '', city: '', cat: '', easy: false, no: false, q: '', sub: '', cities: null, items: {} }, CATS = ['食品', '特色產品', '手工藝品', '當地品牌'], SC = window.TH_SHOPCAT, BR = '當地品牌', OLD = 6 * 36e5;
  const css = document.createElement('style'); css.textContent = '.spc.spg{position:relative}.spc.spg>.spp{position:absolute;top:16px;right:16px;width:104px;height:104px;margin:0;object-fit:cover;border-radius:14px;background:#f1efea}.spc.spg>small,.spc.spg>b,.spc.spg>.nt{padding-right:118px}.fsub{margin-top:8px}.fsub[hidden]{display:none}.nsec{display:flex;justify-content:space-between;align-items:baseline;margin:22px 0 2px}.nsec small{font-size:14px;font-weight:400;color:var(--sub)}'; document.head.append(css);
  const nat = (c) => /全國$/.test(c), short = (c) => (nat(c) ? '全國' : c), ban = (x) => x.carry.some((c) => /不能帶/.test(c)), md = (d) => (d ? d.slice(0, 4) + '/' + d.slice(5).split('-').map(Number).join('/') : '');
  /* 後端只分 零食、特色產品、手工藝品、當地品牌；吃的在這裡再細分，規則和購物目錄同一套（js/lib/shopcat.js，使用者 2027-01-02） */
  const kind = (x) => { if (x._k) return x._k; const f = x.cat === '零食' ? SC.food(x) || '雜項' : x.cat === '特色產品' ? SC.food(x) : ''; return (x._k = f ? ['食品', f] : [x.cat, '']); };
  const pass = (x) => base(x) && (!S.cat || kind(x)[0] === S.cat) && (!S.sub || kind(x)[1] === S.sub);
  const base = (x) => (S.no || !x.hide) && (!S.city || x.city === S.city || nat(x.city)) && (!S.easy || !x.carry.length) && (!S.q || [x.name, x.local, x.why, x.where, x.made, x.city, x.cat].concat(kind(x)).join(' ').toLowerCase().includes(S.q.toLowerCase()));
  /** 先顯示手機裡存的，背景再更新；沒網路就用存的 */
  async function get(key, api, args, pick, fresh) {
    const c = await TH.meta.get(key), load = async () => { const v = pick(await TH.api(api, args)); await TH.meta.set(key, { at: TH.now(), v }); return v; };
    if (!c) return load(); if (TH.now() - c.at > OLD && navigator.onLine) load().then(fresh).catch(() => {}); return c.v;
  }
  function card(x, mine) {
    const m = mine[x.id], q = encodeURIComponent((x.local || x.name) + ' ' + x.city.replace(/全國$/, '')), at = [x.pick && '挑小件：' + x.pick, x.where && (x.cat === BR ? '哪裡有：' : '哪裡買：') + x.where, x.made && x.made !== x.city && '產地：' + x.made].filter(Boolean).join('　');
    return '<div class="vcard pcd spc' + (x.hide ? ' off' : '') + (x.img ? ' spg' : '') + '" data-id="' + x.id + '">' + (x.img ? '<img class="spp" loading="lazy" src="' + esc(TH.fileUrl(x.img.u).replace(/=w1200$/, '=w400')) + '" alt="' + esc(x.name) + '">' : '') + '<small>' + esc(x.city + '｜' + (kind(x)[1] || x.cat)) + '</small><b>' + esc(x.name) + '</b>' + (x.local && x.local !== x.name ? '<small lang="ja">' + esc(x.local) + '</small>' : '') + '<p class="nt">' + esc(x.why) + '</p>' + (at ? '<p class="cap">' + esc(at) + '</p>' : '') +
      '<div class="tgs">' + (x.carry.length ? x.carry.map((c) => '<span class="vt ' + (/不能帶/.test(c) ? 'ban' : 'amber') + '">' + esc(c) + '</span>').join('') : x.cat === '手工藝品' || x.cat === BR ? '' : '<span class="vt">保存期限看包裝</span>') + (x.src.length > 1 ? '<span class="vt">' + x.src.length + ' 個來源提到</span>' : '') + '</div>' +
      '<div class="pa"><button data-want aria-pressed="' + !!m + '">' + ic(m ? 'check' : 'plus', 18) + (x.cat === BR ? (m && m.bought ? '逛過了' : '想逛') : m && m.bought ? '已買' : m && !m.forTrip ? '在目錄' : '要買') + '</button><button data-no aria-pressed="' + !!x.hide + '">' + ic('x', 18) + '不要</button><details><summary>' + ic('ellipsis', 18) + '更多</summary><div class="qs"><a target="_blank" rel="noopener" href="https://www.google.com/search?udm=2&q=' + q + '">看圖片</a><a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + q + '">地圖找店</a>' + x.src.map((s) => '<a target="_blank" rel="noopener" href="' + esc(s.url) + '">來源：' + esc(s.name) + '</a>').join('') + (x.img ? '<a target="_blank" rel="noopener" href="https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(x.img.f) + '">照片：' + esc([x.img.by, x.img.lic].filter(Boolean).join('，') || '維基共享資源') + '</a>' : '') + '</div></details></div></div>';
  }
  async function render(view, trip) {
    const here = () => view.isConnected && /^#\/explore\/gift\/lib/.test(location.hash), again = () => here() && render(view, trip), set = await TH.settings.all(), ed = set.role !== 'viewer';
    if (!set.backendUrl) { view.innerHTML = '<div class="empty"><p>要先設定雲端同步</p><p class="muted">到「我 › 雲端同步」設定後就看得到。</p></div>'; return; }
    try { S.cities = await get('sp:cities', 'sp.cities', {}, (r) => r.cities, (v) => { if (JSON.stringify(v) !== JSON.stringify(S.cities)) again(); }); } catch (e) { view.innerHTML = '<div class="empty"><p>讀不到名產庫</p><p class="muted small">' + esc(e.message) + '</p></div>'; return; }
    const tc = trip ? TH.souvenir.cities(trip.data) : [];
    if (trip && S.trip !== trip.id) { S.trip = trip.id; const c = S.cities.find((x) => tc.some((t) => TH.souvenir.same(t, x.city))); if (c) { S.country = c.country; S.city = c.city; } else if (trip.data.country) { S.country = trip.data.country.split(/[、,]/)[0]; S.city = ''; } }
    const cs = [...new Set(S.cities.map((c) => c.country).filter(Boolean))].sort((a, b) => (b === '日本') - (a === '日本')); if (!cs.includes(S.country)) { S.country = cs[0] || ''; S.city = ''; }
    const list = S.cities.filter((c) => c.country === S.country).sort((a, b) => nat(b.city) - nat(a.city) || b.n - a.n), lack = tc.filter((t) => !S.cities.some((x) => TH.souvenir.same(t, x.city))), chip = (k, v, t, on) => '<button data-' + k + '="' + esc(v) + '" aria-pressed="' + on + '">' + t + '</button>';
    view.innerHTML = '<div class="v2 xl">' + (cs.length ? '<div class="vchips">' + cs.map((c) => chip('co', c, esc(c), c === S.country)).join('') + '</div><div class="vchips sub">' + chip('ci', '', '全部城市', !S.city) + list.map((c) => chip('ci', c.city, esc(short(c.city)) + ' <small>' + c.n + '</small>', c.city === S.city)).join('') + '</div>' : '') +
      (ed ? (lack.length ? '<button class="vcard pad lnb gcard" data-find="' + esc(lack[0]) + '">' + ic('sparkles', 22) + '<span class="grow"><b>現在就找「' + esc(lack[0]) + '」的名產</b><small>這趟會去，還沒有資料。不按也會在這幾天自動找</small></span></button>' : '') : '') +
      (cs.length ? '<div class="xbar"><input type="search" id="s_q" placeholder="搜尋品名、特色" value="' + esc(S.q) + '">' + (ed ? '<button class="vbtn soft" id="s_new">' + ic('plus', 20) + '城市</button>' : '<span></span>') + '</div><div class="vchips spf">' + chip('ez', '1', '好帶回台灣', S.easy) + CATS.map((c) => chip('ca', c, c, c === S.cat)).join('') + '</div><div class="vchips spf fsub" id="s_sub" hidden></div><div class="btw xn"><span class="cap" id="s_n"></span><label class="cap"><input type="checkbox" id="s_no"' + (S.no ? ' checked' : '') + '> 顯示「不要」</label></div><div id="s_l" class="plist"><p class="cap mid">讀取中…</p></div><p class="cap">每天自動找 2 個地方，要去的優先，其他各國輪流。內容整理自維基百科、維基導遊（CC BY-SA）和你們收藏的影片，沒有價錢。照片來自維基共享資源，作者和授權在「更多」；圖是參考，包裝和口味可能不同。手工藝品只收平價小件，是照種類挑的，價錢以店裡為準。能不能帶回台灣是照防檢署規定估的，規定會改，不確定就問檢疫櫃台。</p>' : '<div class="vcard pad mid"><p><b>還沒有資料</b></p><p class="cap">每天會自動找 2 個地方，也可以現在找一個</p>' + (ed ? '<button class="vbtn main" id="s_new" style="margin-top:12px">找一個城市</button>' : '') + '</div>') + '</div>';
    view.querySelectorAll('[data-co]').forEach((b) => (b.onclick = () => { S.country = b.dataset.co; S.city = ''; again(); }));
    view.querySelectorAll('[data-ci]').forEach((b) => (b.onclick = () => { S.city = b.dataset.ci; again(); }));
    const find = async (city, country, b) => { const t = b.innerHTML; b.disabled = true; b.textContent = '正在找「' + city + '」，約半分鐘…'; try { const r = await TH.api('sp.run', { city, country }); await TH.meta.set('sp:cities', null); await TH.meta.set('sp:' + country, null); S.items = {}; S.country = country; S.city = r.city; S.q = S.cat = S.sub = ''; TH.toast(r.found ? '找到 ' + r.found + ' 項' : '「' + city + '」目前查不到名產，可以自己加', 3500); TH.sheet.close(); again(); } catch (e) { b.disabled = false; b.innerHTML = t; TH.toast(e.message, 4000); } };
    const fb = TH.$('[data-find]', view); if (fb) fb.onclick = () => find(fb.dataset.find, String(trip.data.country || '').split(/[、,]/)[0], fb);
    const nw = TH.$('#s_new', view); if (nw) nw.onclick = () => { const c = TH.sheet.open('<div class="v2"><h1 class="serif">找一個城市</h1><label class="f"><span>城市</span><input type="text" id="n_c" placeholder="例如 金澤"></label><label class="f"><span>國家</span><input type="text" id="n_n" value="' + esc(S.country || '日本') + '"></label><button class="vbtn main" id="n_ok">開始找</button></div>'); TH.$('#n_ok', c).onclick = (e) => { const a = TH.$('#n_c', c).value.trim(), n = TH.$('#n_n', c).value.trim(); if (!a || !n) return TH.toast('填城市和國家'); find(a, n, e.currentTarget); }; };
    if (!cs.length) return;
    const co = S.country, box = TH.$('#s_l', view);
    /* 選了「食品」才出現第二排細分類，只列這裡有的 */
    const subs = () => {
      const el = TH.$('#s_sub', view), n = {}; if (S.cat === '食品') (S.items[co] || []).filter(base).forEach((x) => { const k = kind(x); if (k[0] === '食品') n[k[1]] = (n[k[1]] || 0) + 1; }); el.hidden = S.cat !== '食品'; const x0 = el.scrollLeft;
      el.innerHTML = el.hidden ? '' : chip('fs', '', '全部', !S.sub) + SC.SUB.食品.filter((k) => n[k] || k === S.sub).map((k) => chip('fs', k, esc(k) + ' <small>' + (n[k] || 0) + '</small>', k === S.sub)).join(''); el.scrollLeft = x0;
    };
    TH.$('#s_sub', view).onclick = (e) => { const b = e.target.closest('[data-fs]'); if (b) { S.sub = b.dataset.fs; draw(); } };
    const draw = async () => {
      const mine = {}; (await TH.docs.list('souvenir')).forEach((d) => { if (d.data.spId && (d.data.forTrip || '') === (trip ? trip.id : '')) mine[d.data.spId] = Object.assign({ doc: d.id }, d.data); }); if (!box.isConnected) return;
      const L = (S.items[co] || []).filter(pass).sort((a, b) => nat(a.city) - nat(b.city) || ban(a) - ban(b) || b.src.length - a.src.length || CATS.indexOf(kind(a)[0]) - CATS.indexOf(kind(b)[0])), c = list.find((x) => x.city === S.city);
      TH.$('#s_n', view).textContent = L.length + ' 項' + (c ? '，' + md(c.at) + ' 更新' : ''); const k0 = L.findIndex((x) => nat(x.city)), far = k0 > 0 ? '<h2 class="sec nsec">' + esc(co) + '各地都買得到<small>' + (L.length - k0) + ' 項</small></h2>' : '';   // 當地的在前面，全國的接在後面（使用者 2027-01-02）
      subs(); box.innerHTML = L.length ? L.map((x, i) => (i === k0 ? far : '') + card(x, mine)).join('') : '<div class="vcard pad mid"><p class="cap">沒有符合的，換個條件看看</p></div>'; box._mine = mine;
    };
    const err = (e) => { box.innerHTML = '<div class="vcard pad mid"><p class="cap">讀取失敗：' + esc(e.message) + '</p></div>'; };
    try { S.items[co] = S.items[co] || (await get('sp:' + co, 'sp.list', { country: co }, (r) => r.items, (v) => { S.items[co] = v; if (here() && S.country === co) draw(); })); await draw(); } catch (e) { return err(e); }
    let tm; TH.$('#s_q', view).oninput = (e) => { clearTimeout(tm); tm = setTimeout(() => { S.q = e.target.value.trim(); draw(); }, 200); };
    TH.$('#s_no', view).onchange = (e) => { S.no = e.target.checked; draw(); };
    view.querySelectorAll('[data-ca],[data-ez]').forEach((b) => (b.onclick = () => { if (b.dataset.ez) S.easy = !S.easy; else { S.cat = S.cat === b.dataset.ca ? '' : b.dataset.ca; S.sub = ''; } view.querySelectorAll('[data-ca]').forEach((q) => q.setAttribute('aria-pressed', q.dataset.ca === S.cat)); TH.$('[data-ez]', view).setAttribute('aria-pressed', S.easy); draw(); }));
    box.onclick = async (e) => {
      const b = e.target.closest('[data-want],[data-no]'); if (!b) return; const x = S.items[co].find((q) => q.id === b.closest('[data-id]').dataset.id), m = box._mine[x.id]; if (!ed) return TH.toast('你的權限只能看');
      if (b.hasAttribute('data-want')) {
        if (m && m.bought) return TH.toast('已經買了，要改到這趟的購物清單改');
        if (m) { await TH.docs.remove(m.doc); TH.undo ? TH.undo('已拿掉', '', async () => { await TH.docs.restore(m.doc); draw(); }) : TH.toast('已拿掉'); }
        else { if (ban(x) && !confirm(x.carry.join('、') + '。\n\n在當地吃沒問題，還是要加進清單嗎？')) return; const t = await TH.souvenir.fromLib(x, trip); TH.toast(t ? '已加到「' + t.data.name + '」的購物清單' : '已加到購物目錄'); }
        return draw();
      }
      const was = x.hide; x.hide = !was; draw(); try { await TH.api('sp.hide', { id: x.id, off: was }); TH.meta.set('sp:' + co, { at: TH.now(), v: S.items[co].map((q) => Object.assign({}, q, { _k: undefined })) }); } catch (er) { x.hide = was; draw(); TH.toast('沒有存到：' + er.message, 3000); }
    };
  }
  TH.special = { render };
})();
