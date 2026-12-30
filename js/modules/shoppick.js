/* 模組：購物目錄 → 行程清單（使用者 2026-12-29）。用到才載入，js/modules/souvenir.js 叫它。
 * 目錄＝souvenir 沒有 forTrip 的；加進行程是另存一筆（forTrip＝那趟、catId＝目錄那一筆），數量、已買、代購都記在行程那一筆，目錄不會變。
 * 只能加進買得到的地方：日本只配日本，歐洲各國算同一區（規則在 js/lib/shopcat.js）。 */
(function () {
  'use strict';
  const { esc } = TH, SC = window.TH_SHOPCAT, T = (TH.shoppick = {});
  const css = document.createElement('style'); css.textContent = `.spk{display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--line);min-height:64px}.spk img{width:52px;height:52px;object-fit:cover;border-radius:10px;border:1px solid var(--line);background:#fff;flex:none}.spk .chk{flex:none}.spk .grow{min-width:0;overflow-wrap:anywhere}.spq{display:flex;align-items:center;flex:none}.spq button{width:44px;height:44px;border:1px solid var(--line);background:#fff;border-radius:12px;font-size:20px;color:var(--ink);cursor:pointer}.spq b{min-width:30px;text-align:center}.spl{max-height:46vh;overflow:auto;margin-bottom:12px}`; document.head.append(css);
  const list = () => TH.docs.list('souvenir'), stepper = (k, n) => '<span class="spq"><button type="button" data-m="' + k + '" aria-label="少一個">−</button><b>' + n + '</b><button type="button" data-p="' + k + '" aria-label="多一個">＋</button></span>';
  /** 目錄的一項放進行程；那趟還沒買的同一項就改數量，不會變兩筆 */
  async function put(doc, trip, q) {
    const had = (await list()).find((x) => x.data.forTrip === trip.id && x.data.catId === doc.id && !x.data.bought);
    if (had) { const d = had.data, other = (d.wants || []).reduce((s, w) => s + (+w.q || 0), 0); return TH.docs.patch(had.id, other ? { own: q, qty: String(q + other) } : { qty: String(q) }); }
    const d = Object.assign({}, doc.data, { forTrip: trip.id, catId: doc.id, qty: String(q), wants: [], own: 0, bought: false, boughtAt: 0, boughtBy: '', source: 'catalog' }); ['buy', 'fromKey'].forEach((k) => delete d[k]);
    return TH.docs.save('souvenir', d, { trip: null });
  }
  T.put = put;

  /** 目錄裡按「加到行程」：選哪一趟、幾個 */
  T.add = async function (doc, trips, done) {
    const d = doc.data, ok = trips.filter((t) => SC.sells(d.country, t.data.country)); let q = 1, id = ok[0] && ok[0].id;
    if (!d.country) return TH.toast('先點這一項，選在哪個國家買', 3000);
    if (!ok.length) return TH.toast('還沒有要去' + d.country + '的行程', 3000);
    const c = TH.sheet.open('<div class="v2"><h1 class="serif">加到行程</h1><p class="cap">' + esc(d.name) + '（' + esc(d.country) + '）</p><div id="sa_b"></div><button class="vbtn main" id="sa_ok" style="margin-top:12px">加進這趟</button></div>');
    const draw = () => { TH.$('#sa_b', c).innerHTML = ok.map((t) => '<label class="spk"><input type="radio" name="sa_t" value="' + t.id + '"' + (t.id === id ? ' checked' : '') + '><span class="grow">' + esc(t.data.name) + '<br><small class="muted">' + esc(t.data.start || '日期未定') + '</small></span></label>').join('') + '<div class="spk"><span class="grow">幾個</span>' + stepper('q', q) + '</div>';
      c.querySelectorAll('[name=sa_t]').forEach((r) => (r.onchange = () => (id = r.value))); TH.$('[data-m]', c).onclick = () => { q = Math.max(1, q - 1); draw(); }; TH.$('[data-p]', c).onclick = () => { q = Math.min(99, q + 1); draw(); }; };
    draw(); TH.$('#sa_ok', c).onclick = async (e) => { e.currentTarget.disabled = true; const t = ok.find((x) => x.id === id); await put(doc, t, q); TH.sheet.close(); TH.toast('已加到「' + t.data.name + '」'); if (done) done(); };
  };

  /** 行程裡按「從目錄挑」：只列這趟買得到的，可以一次選很多項 */
  T.pick = async function (trip, done) {
    const all = await list(), mine = new Set(all.filter((x) => x.data.forTrip === trip.id && x.data.catId && !x.data.bought).map((x) => x.data.catId)), cat = all.filter((x) => !x.data.forTrip), none = cat.filter((x) => !x.data.country).length;
    const own = SC.countries(trip.data.country), here = cat.filter((x) => SC.sells(x.data.country, trip.data.country)).sort((a, b) => own.includes(b.data.country) - own.includes(a.data.country)), Q = {}, area = own.join('、') || '這趟'; let k = '', q = '';
    if (!own.length) return TH.toast('這趟還沒填國家，先到旅程「修改」填好', 3500);
    const c = TH.sheet.open('<div class="v2"><h1 class="serif">從目錄挑</h1><p class="cap">只列' + esc(own.some(SC.inEU) ? '歐洲' : area) + '買得到的' + (none ? '。另外 ' + none + ' 項還沒選國家，到「探索 › 伴手禮」補上就會出現' : '') + '</p><div class="xl" style="margin-bottom:10px"><div class="xbar" style="grid-template-columns:1fr"><input type="search" id="sp_q" enterkeyhint="search" placeholder="搜尋品名、店家、用途"></div></div><div class="chips" id="sp_c"></div><div class="spl" id="sp_l"></div><button class="vbtn main" id="sp_ok">先勾要買的</button></div>'), multi = new Set(here.map((x) => x.data.country)).size > 1;
    const draw = () => {
      TH.$('#sp_c', c).innerHTML = [''].concat(SC.MAIN.filter((m) => here.some((x) => SC.of(x.data)[0] === m))).map((m) => '<button data-k="' + m + '" class="' + (m === k ? 'cur' : '') + '">' + (m || '全部') + '</button>').join(''); c.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { k = b.dataset.k; draw(); }));
      const L = SC.group(here.filter((x) => (!k || SC.of(x.data)[0] === k) && (!q || SC.match(SC.text(x.data), q)))).flatMap((g) => g.items), n = Object.keys(Q).length;
      TH.$('#sp_l', c).innerHTML = L.length ? L.map((x) => { const d = x.data, in_ = mine.has(x.id); return '<div class="spk"><input type="checkbox" class="chk" data-id="' + x.id + '"' + (in_ || Q[x.id] ? ' checked' : '') + (in_ ? ' disabled' : '') + ' aria-label="選 ' + esc(d.name) + '">' + ((d.shots || [])[0] ? '<img src="' + esc(TH.fileUrl(d.shots[0])) + '" alt="" loading="lazy">' : '') + '<span class="grow" data-n="' + x.id + '">' + esc(d.name) + '<br><small class="muted">' + esc([multi && d.country, SC.of(d)[1] || SC.of(d)[0], in_ && '已在這趟清單'].filter(Boolean).join('・')) + '</small></span>' + (Q[x.id] ? stepper(x.id, Q[x.id]) : '') + '</div>'; }).join('') : '<p class="cap mid" style="padding:24px 0">' + (q ? '找不到「' + esc(q) + '」' : '目錄裡還沒有' + esc(area) + '的東西') + '</p>';
      const b = TH.$('#sp_ok', c); b.disabled = !n; b.textContent = n ? '加入 ' + n + ' 項' : '先勾要買的';
      const keep = (f) => { const l = TH.$('#sp_l', c), y = l.scrollTop; f(); draw(); TH.$('#sp_l', c).scrollTop = y; }, flip = (id) => keep(() => { if (Q[id]) delete Q[id]; else Q[id] = 1; });
      c.querySelectorAll('[data-id]').forEach((i) => (i.onchange = () => flip(i.dataset.id))); c.querySelectorAll('[data-n]').forEach((i) => (i.onclick = () => { if (!mine.has(i.dataset.n)) flip(i.dataset.n); }));
      c.querySelectorAll('[data-m]').forEach((i) => (i.onclick = () => keep(() => { const id = i.dataset.m; if (Q[id] > 1) Q[id]--; else delete Q[id]; }))); c.querySelectorAll('[data-p]').forEach((i) => (i.onclick = () => keep(() => { Q[i.dataset.p] = Math.min(99, Q[i.dataset.p] + 1); })));
    };
    TH.$('#sp_q', c).oninput = (e) => { q = e.target.value.trim(); draw(); };
    draw(); TH.$('#sp_ok', c).onclick = async (e) => { e.currentTarget.disabled = true; const ids = Object.keys(Q); for (const id of ids) await put(here.find((x) => x.id === id), trip, Q[id]); TH.sheet.close(); TH.toast('加了 ' + ids.length + ' 項'); if (done) done(); };
  };
})();
