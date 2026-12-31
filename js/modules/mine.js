/* 模組：我的票券（只有自己看得到）、優惠券（同行的人都看得到）。用到才載入（DD.mineKit）。
 * 資料 kind='mine'：type、name、useDate、useTime、text、url、files[]。後端照身分過濾（文件的 priv＝誰的），別人的手機根本收不到。
 * 資料 kind='coupon'：name、store、off、until、text、url、ref（行程卡）、files[]、used。只能看的人也打得開。 */
(function () {
  'use strict';
  const { esc, icon } = TH, DD = TH.dd, T = (TH.mine = {}), KIND = ['入境 QR', 'eSIM', '門票', '保險', '證件', '其他'];
  const css = document.createElement('style'); css.textContent = '.mnx .tkf img{cursor:zoom-in}.mnx .cp{display:flex;gap:10px;align-items:flex-start}.mnx .cp p{flex:1;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:16px;line-height:1.6}.mnx .off b{color:#a8a29a}.pzoom{position:fixed;inset:0;z-index:999;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:env(safe-area-inset-top) 12px env(safe-area-inset-bottom)}.pzoom img{max-width:100%;max-height:86vh;object-fit:contain}.pzoom p{color:#6b7280;font-size:14px;margin:12px 0 0}'; document.head.append(css);
  const open = (h, f) => TH.sheet.open('<div class="v2 mnx">' + h + '</div>', f), web = (u) => (/^https?:\/\//i.test(u || '') ? u : ''), md = (s) => (s ? +s.slice(5, 7) + '/' + +s.slice(8, 10) : '');
  const again = () => { const y = scrollY; return Promise.resolve(TH.render()).then(() => scrollTo(0, y)); }, late = (x) => !!x.until && x.until < DD.today();
  const field = (id, n, v, ty, ph, max) => '<label class="f"><span>' + n + '</span><input type="' + (ty || 'text') + '" id="mn_' + id + '" value="' + esc(v || '') + '" maxlength="' + (max || 80) + '" placeholder="' + (ph || '') + '"></label>';

  /** 圖：點一下全螢幕，給機器掃 */
  async function pics(box, b) {
    if (!(b.data.files || []).length) { box.innerHTML = ''; return; } let h = '';
    for (const r of b.data.files) { try { h += '<img src="' + esc(await DD.file(b, r)) + '" alt="' + esc(b.data.name) + '">'; } catch (e) { h += '<div class="note amber">' + icon('wifi-off', 22) + '<span>這張還沒存到手機，要有網路才看得到。</span></div>'; } }
    box.innerHTML = h + (/<img/.test(h) ? '<p class="cap mid">點圖片放大。掃不到就把螢幕調到最亮</p>' : '');
    box.onclick = (e) => { if (e.target.tagName !== 'IMG') return; const z = document.createElement('div'); z.className = 'pzoom'; z.append(e.target.cloneNode()); z.insertAdjacentHTML('beforeend', '<p>點一下關閉</p>'); z.onclick = () => z.remove(); document.body.append(z); };
  }
  /** 圖片欄位：選、移除，最多 6 張 */
  function picker(c, b, files) {
    const box = TH.$('#mn_f', c), draw = async () => { const h = []; for (let i = 0; i < files.length; i++) { let u = ''; try { u = b ? await DD.file(b, files[i]) : files[i]; } catch (e) { /* 沒網路 */ } h.push('<button type="button" class="thumb" data-i="' + i + '" aria-label="移除這張">' + (u ? '<img src="' + esc(u) + '" alt="">' : '圖') + '<i>✕</i></button>'); } box.innerHTML = h.join(''); };
    draw(); box.onclick = (e) => { const q = e.target.closest('[data-i]'); if (q) { files.splice(+q.dataset.i, 1); draw(); } };
    TH.$('#mn_u', c).onchange = async (e) => { for (const f of [...e.target.files]) { if (files.length >= 6) { TH.toast('最多 6 張圖'); break; } try { files.push(await TH.shrinkImage(f, 1600)); } catch (x) { TH.toast('這張圖讀不到'); } } e.target.value = ''; draw(); };
  }
  const pick = '<div id="mn_f" class="thumbs"></div><label class="vbtn soft filebtn">' + icon('camera', 20) + '加截圖或照片<input type="file" id="mn_u" accept="image/*" multiple hidden></label>';
  const store = async (kind, o, b, nx) => { if (!b) { await TH.docs.save(kind, nx, { trip: o.id }); return true; } const was = {}; Object.keys(nx).forEach((k) => (was[k] = k === 'files' ? [] : '')); if (!(await TH.docs.patch(b.id, TH.docs.diff(Object.assign(was, b.data), nx)))) { TH.toast('這一項已經被刪掉了'); return false; } return true; };
  const wipe = async (b) => { for (const r of b.data.files || []) await TH.meta.set('pf:' + r, ''); };

  /* ---------- 我的票券 ---------- */
  const row = (b, k, sub, ic, off) => '<button class="tk' + (off ? ' off' : '') + '" data-' + k + '="' + b.id + '"><span class="bx">' + icon(ic, 22) + '</span><span class="grow"><b>' + esc(b.data.name) + '</b><small>' + esc(sub) + '</small></span>' + icon('chevron-right', 20) + '</button>';
  T.all = async function (o0) {
    const o = await DD.load(o0.id), L = o.mine.slice().sort((a, b) => ((a.data.useDate || '9') + (a.data.useTime || '')).localeCompare((b.data.useDate || '9') + (b.data.useTime || '')));
    const c = open('<h1 class="serif">我的票券</h1><p class="cap">入境 QR、eSIM、自己的門票。只有你的手機看得到，沒網路也打得開。</p><button class="vbtn main" id="mn_n">' + icon('plus', 20) + '加一項</button>' + (L.length ? '<div class="vcard rows">' + L.map((b) => row(b, 'm', [b.data.type, b.data.useDate ? md(b.data.useDate) + ' ' + (b.data.useTime || '') + '用' : '哪天都能用'].filter(Boolean).join('，'), 'lock')).join('') + '</div>' : '<p class="cap mid">還沒有東西</p>'));
    TH.$('#mn_n', c).onclick = () => T.edit(o, null, null, () => T.all(o)); c.querySelectorAll('[data-m]').forEach((q) => (q.onclick = () => T.view(o, L.find((b) => b.id === q.dataset.m), () => T.all(o))));
    let miss = 0; for (const b of L) for (const r of b.data.files || []) try { await DD.file(b, r); } catch (e) { miss++; }
    if (miss && c.contains(TH.$('#mn_n', c))) TH.toast(miss + ' 張圖還沒存到手機，連上網路再打開一次', 3000);
  };
  T.view = function (o, b, back) {
    const x = b.data, u = web(x.url), c = open('<span class="cap">' + icon('lock', 15) + ' 只有你看得到</span><h1 class="serif">' + esc(x.name) + '</h1><p class="cap">' + esc([x.type, x.useDate && md(x.useDate) + ' ' + (x.useTime || '')].filter(Boolean).join('，')) + '</p><div id="mn_p" class="tkf">' + ((x.files || []).length ? '<p class="cap">讀取中…</p>' : '') + '</div>' +
      (x.text ? '<div class="vcard pad cp"><p>' + esc(x.text) + '</p><button class="icb s" id="mn_c" aria-label="複製">' + icon('copy', 18) + '</button></div>' : '') + (u ? '<a class="vbtn soft" target="_blank" rel="noopener" href="' + esc(u) + '">' + icon('external-link', 20) + '打開網頁</a>' : '') + '<button class="vbtn soft" id="mn_e">' + icon('pencil', 20) + '修改</button>');
    pics(TH.$('#mn_p', c), b); TH.$('#mn_e', c).onclick = () => T.edit(o, b, null, back); const k = TH.$('#mn_c', c); if (k) k.onclick = async () => { try { await navigator.clipboard.writeText(x.text); TH.toast('已複製'); } catch (e) { TH.toast('按住文字就能複製'); } };
  };
  T.edit = function (o, b, preset, back) {
    const x = Object.assign({ type: KIND[0], files: [] }, preset, b && b.data), files = (x.files || []).slice(); let type = x.type;
    const c = open('<h1 class="serif">' + (b ? '修改' : '加到我的票券') + '</h1><p class="cap">' + icon('lock', 15) + ' 同行的人看不到</p><div class="vchips" id="mn_k">' + KIND.map((k) => '<button type="button" data-v="' + k + '" aria-pressed="' + (k === type) + '">' + k + '</button>').join('') + '</div>' + field('n', '名稱', x.name, 'text', '例如 日本入境 QR') + pick +
      '<div class="grid2">' + field('d', '哪天用（可空白）', x.useDate, 'date') + field('h', '時間', x.useTime, 'time') + '</div><label class="f"><span>文字（安裝碼、訂單編號）</span><textarea id="mn_t" rows="3" maxlength="2000">' + esc(x.text || '') + '</textarea></label>' + field('u', '網址（可空白）', x.url, 'url', 'https://', 500) +
      '<button class="vbtn main" id="mn_ok">儲存</button>' + (b ? '<button class="vbtn ghost bad" id="mn_x">刪除</button>' : '') + '<p class="cap">資料存在這個 App 的雲端資料庫，管理的人從後台看得到。不要放密碼和信用卡。</p>'), $ = (q) => TH.$('#mn_' + q, c), done = async () => { TH.sheet.close(); await again(); if (back) back(); };
    picker(c, b, files); $('k').onclick = (e) => { const q = e.target.closest('[data-v]'); if (!q) return; type = q.dataset.v; $('k').querySelectorAll('button').forEach((w) => w.setAttribute('aria-pressed', w === q)); };
    $('ok').onclick = async () => {
      const nx = { type, name: $('n').value.trim() || type, useDate: $('d').value, useTime: $('h').value, text: $('t').value.trim(), url: $('u').value.trim(), files }; if (!files.length && !nx.text && !nx.url) return TH.toast('放一張截圖，或寫一點文字'); if (nx.url && !web(nx.url)) return TH.toast('網址要用 https:// 開頭');
      $('ok').disabled = true; if (await store('mine', o, b, nx)) { TH.toast('已儲存'); done(); } else $('ok').disabled = false;
    };
    if (b) $('x').onclick = async () => { if (!confirm('刪除「' + x.name + '」？圖片會一起刪掉。')) return; await wipe(b); await TH.docs.patch(b.id, { text: '', url: '', files: [] }); await TH.docs.remove(b.id); done(); };
  };

  /* ---------- 優惠券 ---------- */
  const cpSub = (x) => [x.off, x.used ? '用過了' : late(x) ? '過期了' : x.until ? '到 ' + md(x.until) : ''].filter(Boolean).join('，');
  T.coupons = async function (o0) {
    const o = await DD.load(o0.id), dead = (b) => !!b.data.used || late(b.data), L = o.coupons.slice().sort((a, b) => dead(a) - dead(b) || (a.data.until || '9').localeCompare(b.data.until || '9'));
    const c = open('<h1 class="serif">優惠券</h1><p class="cap">結帳前打開給店員掃。沒網路也打得開。</p>' + (o.edit ? '<button class="vbtn main" id="mn_n">' + icon('plus', 20) + '加優惠券</button>' : '') + (L.length ? '<div class="vcard rows">' + L.map((b) => row(b, 'c', cpSub(b.data), 'tag', dead(b))).join('') + '</div>' : '<p class="cap mid">還沒有優惠券</p>'));
    const n = TH.$('#mn_n', c); if (n) n.onclick = () => T.couponEdit(o, null, null, () => T.coupons(o)); c.querySelectorAll('[data-c]').forEach((q) => (q.onclick = () => T.coupon(o, L.find((b) => b.id === q.dataset.c), () => T.coupons(o))));
  };
  T.coupon = function (o, b, back) {
    const x = b.data, u = web(x.url), c = open('<h1 class="serif">' + esc(x.name) + '</h1><p class="cap">' + esc([x.store, x.off].filter(Boolean).join('，')) + '</p>' + (x.used || late(x) ? '<div class="note amber">' + icon('triangle-alert', 22) + '<span>' + (x.used ? '這張標成用過了' : '這張 ' + md(x.until) + ' 過期了') + '</span></div>' : '') + '<div id="mn_p" class="tkf">' + ((x.files || []).length ? '<p class="cap">讀取中…</p>' : '') + '</div>' +
      (x.until || x.text ? '<div class="vcard pad cp"><p>' + (x.until ? '<b>用到 ' + md(x.until) + '</b>' + (x.text ? '\n' : '') : '') + esc(x.text || '') + '</p></div>' : '') + (u ? '<a class="vbtn soft" target="_blank" rel="noopener" href="' + esc(u) + '">' + icon('external-link', 20) + '打開優惠網頁</a>' : '') + (o.edit ? '<button class="vbtn soft" id="mn_z">' + icon('check', 20) + (x.used ? '還沒用' : '用過了') + '</button><button class="vbtn ghost" id="mn_e">' + icon('pencil', 20) + '修改</button>' : ''));
    pics(TH.$('#mn_p', c), b); if (!o.edit) return; TH.$('#mn_e', c).onclick = () => T.couponEdit(o, b, null, back); TH.$('#mn_z', c).onclick = async () => { await TH.docs.patch(b.id, { used: !x.used }); TH.sheet.close(); await again(); if (back) back(); };
  };
  T.couponEdit = function (o, b, preset, back) {
    const x = Object.assign({ files: [] }, preset, b && b.data), files = (x.files || []).slice(), S = o.stops.slice().sort((p, q) => (p.data.day || 99) - (q.data.day || 99) || p.data.order - q.data.order);
    const c = open('<h1 class="serif">' + (b ? '修改優惠券' : '加優惠券') + '</h1>' + field('n', '名稱', x.name, 'text', '例如 松本清 10%＋7%') + pick + field('s', '哪家店（行程有這家就會自動出現）', x.store, 'text', '例如 松本清') + '<div class="grid2">' + field('o', '優惠', x.off, 'text', '例如 9 折', 40) + field('d', '用到哪天', x.until, 'date') + '</div>' +
      '<label class="f"><span>放在哪張行程卡（可空白）</span><select id="mn_r"><option value="">只看店名</option>' + S.map((s) => '<option value="' + s.id + '"' + (s.id === x.ref ? ' selected' : '') + '>' + esc((s.data.day ? 'Day ' + s.data.day + ' ' : '待排 ') + s.data.name) + '</option>').join('') + '</select></label><label class="f"><span>使用條件</span><textarea id="mn_t" rows="3" maxlength="1000" placeholder="例如 滿 5,000 日圓，要出示護照">' + esc(x.text || '') + '</textarea></label>' + field('u', '網址（可空白）', x.url, 'url', 'https://', 500) +
      '<button class="vbtn main" id="mn_ok">儲存</button>' + (b ? '<button class="vbtn ghost bad" id="mn_x">刪除</button>' : '')), $ = (q) => TH.$('#mn_' + q, c), done = async () => { TH.sheet.close(); await again(); if (back) back(); };
    picker(c, b, files);
    $('ok').onclick = async () => {
      const nx = { name: $('n').value.trim() || $('s').value.trim(), store: $('s').value.trim(), off: $('o').value.trim(), until: $('d').value, ref: $('r').value, text: $('t').value.trim(), url: $('u').value.trim(), files }; if (!nx.name) return TH.toast('請填名稱或哪家店'); if (nx.url && !web(nx.url)) return TH.toast('網址要用 https:// 開頭');
      $('ok').disabled = true; if (await store('coupon', o, b, nx)) { TH.toast('已儲存'); done(); } else $('ok').disabled = false;
    };
    if (b) $('x').onclick = async () => { if (!confirm('刪除「' + x.name + '」？')) return; await TH.docs.remove(b.id); done(); };
  };
})();
