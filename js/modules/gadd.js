/* 從 Google 地圖加店家（使用者 2027-01-02）：打店名，或貼上 Google 地圖「分享」的連結 → 挑對的 → 按一下就進收藏，不用填表單。
 * TH.gadd.open({area, country, lat, lng, done})：area＝目前在看的地區，找的時候附近優先。後端 places.find、places.link */
(function () {
  'use strict';
  const { esc, icon } = TH, K = window.TH_KINDS, W = (TH.gadd = {});
  const SHUT = { CLOSED_TEMPORARILY: '暫停營業', CLOSED_PERMANENTLY: '已歇業' };
  const catOf = (p, hint) => K.ofGoogle(p.pt, hint) || window.TH_TAX.catOf({ 餐廳: '餐廳', 咖啡甜點: '咖啡甜點', 百貨: '百貨・商場', 購物: '商店街', 住宿: '住宿' }[p.kind] || '景點', p.name);
  /** 存成收藏；已經有的不重複存。回 true＝這次新加的 */
  W.save = async function (p, more) {
    if ((await TH.docs.list('place')).some((x) => x.data.gid === p.gid)) return false; const cat = p.cat || catOf(p);
    await TH.docs.save('place', Object.assign({ name: p.name, type: K.typeOf(cat), country: p.country || '', city: p.city || '', area: /^[\d０-９\s－-]+$/.test(p.area || '') ? '' : p.area || '', note: '', tags: cat && cat !== '其他' ? [cat] : [], shots: [], url: '', lat: p.lat, lng: p.lng, gid: p.gid, gname: p.gname || p.name, geoAt: Date.now(), geoSrc: 'google', status: '已確認', source: 'google' }, more || {}), { trip: null });
    return true;
  };
  W.catOf = catOf;
  W.open = function (o) {
    o = o || {}; let list = [], added = 0, last = ''; const mine = new Set();
    const c = TH.sheet.open('<div class="v2" id="gad"><h1 class="serif">從 Google 地圖加</h1><form class="xbar" id="ga_f"><input type="search" id="ga_q" enterkeyhint="search" placeholder="店名，或貼上分享連結"><button class="vbtn main">找</button></form><button class="vbtn soft" id="ga_p">' + icon('copy', 20) + '貼上剛複製的</button><p class="cap">在 Google 地圖打開一家店，按「分享」再按「複製」，回來貼上。連結可以一次貼好幾個。' + (o.area ? '打店名時，先找「' + esc(o.area) + '」附近的。' : '') + '</p><div id="ga_l"></div></div>', null, { onClose: () => { if (added && o.done) o.done(last); } });
    const q = TH.$('#ga_q', c), box = TH.$('#ga_l', c);
    const draw = (bad) => {
      box.innerHTML = (bad || []).map((b) => '<div class="note amber sm"><span>' + esc(b) + '</span></div>').join('') + (list.length ? '<div class="vcard rows">' + list.map((p, i) => '<div class="ti"><span class="grow"><b>' + esc(p.name) + '</b><small>' + esc([p.type || p.kind, p.addr].filter(Boolean).join('，')) + '</small>' + TH.explore.rate(p) + (SHUT[p.status] ? '<small class="hot">' + SHUT[p.status] + '</small>' : '') + '</span>' + (mine.has(p.gid) ? '<span class="cap gok">' + icon('check', 18) + '已收藏</span>' : '<button class="mini" data-k="' + i + '">收藏</button>') + '</div>').join('') + '</div>' + (added ? '<button class="vbtn soft" id="ga_go" style="margin-top:12px">' + icon('check', 20) + '已存進「收藏」，去看</button>' : '') + '<p class="cap">資料來自 Google 地圖</p>' : bad && bad.length ? '' : '<p class="cap">找不到，加上城市名，或用當地的文字試試。</p>');
      const gb = TH.$('#ga_go', box); if (gb) gb.onclick = () => { TH.sheet.close(); TH.explore.mine(); };
      box.querySelectorAll('[data-k]').forEach((b) => (b.onclick = async () => { const p = list[+b.dataset.k]; b.disabled = true; try { if (await W.save(p)) { added++; last = p.cat || catOf(p); } mine.add(p.gid); TH.toast('已加進收藏'); draw(bad); } catch (e) { b.disabled = false; TH.toast('儲存失敗：' + e.message); } }));
    };
    let no = 0;
    const run = async () => {
      const jobs = K.split(q.value), n = ++no; if (!jobs.length) return TH.toast('先打店名，或貼上連結'); if (!navigator.onLine) return TH.toast('現在沒有網路'); q.blur();
      box.innerHTML = '<p class="cap">到 Google 地圖找…</p>'; (await TH.docs.list('place')).forEach((x) => x.data.gid && mine.add(x.data.gid)); const got = [], bad = [];
      const find = (w) => TH.api('places.find', { q: w, lat: o.lat, lng: o.lng, n: 8 });
      for (const j of jobs) {
        try {
          if (j.url && !K.isMap(j.url)) { bad.push('這不是 Google 地圖的連結：' + j.url.slice(0, 40)); continue; }
          let r; if (j.url) { try { r = await TH.api('places.link', { url: j.url }); } catch (e) { if (!j.name || /清單/.test(e.message)) throw e; r = await find(j.name); } } else r = await find(j.q);
          got.push(...(j.url && jobs.length > 1 ? r.places.slice(0, 1) : r.places)); if (!r.places.length && j.url) bad.push('找不到「' + (r.name || j.name) + '」');
        } catch (e) { bad.push(e.message); }
      }
      if (n !== no || !box.isConnected) return; list = got.filter((p, i) => got.findIndex((y) => y.gid === p.gid) === i); draw(bad);
    };
    TH.$('#ga_f', c).onsubmit = (e) => { e.preventDefault(); run(); };
    TH.$('#ga_p', c).onclick = async () => { let t = ''; try { t = (await navigator.clipboard.readText()).trim(); } catch (e) { /* 沒有給權限 */ } if (!t) { q.focus(); return TH.toast('在上面的欄位長按，再按「貼上」'); } q.value = t; run(); };
    if (o.q) { q.value = o.q; run(); }
  };
})();
