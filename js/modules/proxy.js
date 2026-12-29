/* 模組：代購（伴手禮用到才載入，TH.souvenir 叫它）。規則在 js/lib/proxy.js，資料都記在 souvenir 那一筆。 */
(function () {
  'use strict';
  const { esc, icon } = TH, X = window.TH_PROXY, T = (TH.proxy = {}), nt = (n) => 'NT$' + Math.round(n).toLocaleString('en-US');
  const css = document.createElement('style'); css.textContent = `.pxf{border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:4px 0;margin:4px 0 12px}.pxr{display:flex;align-items:center;gap:8px;min-height:52px}.pxr .grow{font-size:16px;overflow-wrap:anywhere}.pxr input{width:64px;text-align:center;min-height:44px}.pxr button.pxd{border:0;background:none;color:var(--sub);width:44px;height:44px;cursor:pointer}
.pxa{display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 8px}.pxa button{border:1px solid var(--line);background:#fff;border-radius:99px;min-height:44px;padding:0 14px;font-size:15px;color:var(--ink);cursor:pointer}.pxn{display:flex;gap:8px;margin-bottom:8px}.pxn input{flex:1;min-width:0}
.pxs .txr2{display:flex;gap:10px;justify-content:space-between;padding:8px 0;border-top:1px solid #f0ede6;font-size:15px}.pxs .txr2 small{display:block}.pxs h2{display:flex;justify-content:space-between;gap:8px}.pxs .two{margin-top:12px}`; document.head.append(css);

  /** 叫得出名字的人：以前請過代購的排前面，再來是家人 */
  async function names() { const c = {}; (await TH.docs.list('souvenir')).forEach((x) => X.others(x.data).forEach((w) => (c[w.n] = (c[w.n] || 0) + 1))); const me = await TH.settings.get('myName'), L = Object.keys(c).sort((a, b) => c[b] - c[a]); (await TH.docs.list('person')).forEach((p) => { const n = X.nm(p.data.name); if (n && n !== me && !L.includes(n)) L.push(n); }); return L.slice(0, 8); }

  /** 表單裡「誰要、幾個」那一塊。回傳 { read() → {wants, own, qty} } */
  T.form = async function (box, d, onAdd) {
    let W = X.others(d).map((w) => Object.assign({}, w)), mine = X.isProxy(d) ? (X.own(d) || '') : d.qty || ''; const N = await names();
    const pull = () => { box.querySelectorAll('[data-pq]').forEach((i) => { const k = i.dataset.pq; if (k === 'me') mine = i.value; else W[+k].q = i.value; }); };
    const add = (n) => { pull(); n = X.nm(n); if (!n) return TH.toast('先打名字'); if (W.some((w) => w.n === n)) return TH.toast(n + ' 已經在上面了'); if (!W.length && d.name && String(mine).trim() === '') mine = '1'; W.push({ n, q: 1 }); draw(); if (onAdd) onAdd(); };
    const draw = () => {
      const left = N.filter((n) => !W.some((w) => w.n === n));
      box.innerHTML = '<div class="f"><span>誰要、幾個</span></div><div class="pxf"><label class="pxr"><span class="grow">自己</span><input type="number" inputmode="numeric" min="0" data-pq="me" value="' + esc(mine) + '" placeholder="' + (W.length ? '0' : '1') + '"><span style="width:44px"></span></label>' + W.map((w, i) => '<div class="pxr"><span class="grow">' + esc(w.n) + '<br><small class="muted">代購</small></span><input type="number" inputmode="numeric" min="1" data-pq="' + i + '" value="' + esc(w.q) + '" aria-label="' + esc(w.n) + ' 要幾個"><button type="button" class="pxd" data-pd="' + i + '" aria-label="拿掉 ' + esc(w.n) + '">✕</button></div>').join('') + '</div>' +
        '<div class="small muted" style="margin-bottom:6px">幫別人買</div>' + (left.length ? '<div class="pxa">' + left.map((n) => '<button type="button" data-pa="' + esc(n) + '">＋ ' + esc(n) + '</button>').join('') + '</div>' : '') + '<div class="pxn"><input type="text" id="px_n" maxlength="20" placeholder="其他人的名字" enterkeyhint="done"><button type="button" class="btn sec small" id="px_a">加入</button></div>';
      box.querySelectorAll('[data-pa]').forEach((b) => (b.onclick = () => add(b.dataset.pa))); box.querySelectorAll('[data-pd]').forEach((b) => (b.onclick = () => { pull(); W.splice(+b.dataset.pd, 1); draw(); })); const n = TH.$('#px_n', box); TH.$('#px_a', box).onclick = () => add(n.value); n.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(n.value); } };
    };
    draw(); return { read: () => { pull(); const n = X.nm(TH.$('#px_n', box).value); if (n && !W.some((w) => w.n === n)) W.push({ n, q: 1 }); return X.fields(W, mine); } };   // 名字打了忘記按加入，也算進去
  };

  const CUR = { JPY: '日圓', TWD: '台幣', KRW: '韓元', THB: '泰銖', EUR: '歐元', USD: '美元', GBP: '英鎊', CHF: '瑞士法郎', CZK: '捷克克朗' };
  /** 勾了「已買」：填實際價格、每個人買到幾個。關掉不填也可以，結算時會提醒 */
  T.bought = async function (id, done) {
    const x = await TH.docs.get(id); if (!x || x.deleted) return; const d = x.data, b = d.buy || {}, fx = await TH.budget.rates(), O = X.others(d), my = (await TH.settings.get('myName')) || '', t = d.forTrip && (await TH.docs.list('member', { trip: d.forTrip, asc: true })), P = [...new Set([b.payer, my].concat((t || []).map((m) => m.data.name)).filter(Boolean))], me = X.own(d);
    const c = TH.sheet.open('<div class="v2 pxs"><h1 class="serif">買到了</h1><p class="cap">' + esc(d.name) + '</p><div class="grid2"><label class="f"><span>一個多少錢</span><input type="number" inputmode="decimal" id="pb_u" value="' + esc(b.unit || (d.cost && d.cost.amt) || '') + '"></label><label class="f"><span>幣別</span><select id="pb_c">' + Object.keys(CUR).map((k) => '<option value="' + k + '"' + (k === (b.cur || (d.cost && d.cost.cur) || 'JPY') ? ' selected' : '') + '>' + CUR[k] + '</option>').join('') + '</select></label></div>' +
      '<div class="f"><span>買到幾個</span></div><div class="pxf">' + (me ? '<label class="pxr"><span class="grow">自己<br><small class="muted">要 ' + me + ' 個</small></span><input type="number" inputmode="numeric" min="0" id="pb_me" value="' + (b.own != null ? b.own : me) + '"></label>' : '') + O.map((w, i) => '<label class="pxr"><span class="grow">' + esc(w.n) + '<br><small class="muted">要 ' + w.q + ' 個</small></span><input type="number" inputmode="numeric" min="0" data-g="' + i + '" value="' + X.gotOf(d, w.n, w.q) + '"></label>').join('') + '</div>' +
      (P.length ? '<label class="f"><span>誰先付的</span><select id="pb_p">' + P.map((n) => '<option' + (n === (b.payer || my) ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></label>' : '') + '<label class="f"><span>刷卡實際台幣，全部幾個加起來（可不填）</span><input type="number" inputmode="decimal" id="pb_t" value="' + esc(b.twd || '') + '"></label><p class="cap" id="pb_h"></p><button class="vbtn main" id="pb_ok">儲存</button></div>'), $ = (q) => TH.$('#pb_' + q, c);
    const make = () => { const got = {}; c.querySelectorAll('[data-g]').forEach((i) => (got[O[+i.dataset.g].n] = X.int(i.value))); const cur = $('c').value; return { unit: +$('u').value || 0, cur, rate: b.cur === cur && b.rate ? b.rate : cur === 'TWD' ? 1 : fx[cur] || 0, twd: +$('t').value || 0, payer: $('p') ? $('p').value : '', got, own: me ? X.int($('me').value) : 0 }; };
    const hint = () => { const n = Object.assign({}, d, { bought: true, buy: make() }), L = X.settle([{ id, data: n }], fx); $('h').textContent = L.map((p) => p.n + ' ' + (p.rows[0].st === 'none' ? '沒買到' : p.rows[0].twd == null ? '還不知道多少錢' : nt(p.rows[0].twd))).join('，'); };
    TH.$('.pxs', c).addEventListener('input', hint); hint();
    $('ok').onclick = async () => { await TH.docs.patch(id, { buy: make() }); TH.sheet.close(); TH.toast('已儲存'); if (done) done(); };
  };

  /** 代購結算：每個人一張卡 */
  T.settle = async function (docs, trip, edit, done) {
    const fx = await TH.budget.rates(), again = async () => { const L = []; for (const x of docs) { const n = await TH.docs.get(x.id); if (n && !n.deleted) L.push(n); } T.settle(L, trip, edit, done); }, P = X.settle(docs, fx), title = trip ? trip.data.name : '';
    const ST = { todo: '還沒買', none: '沒買到', miss: '還沒填價格', short: '', ok: '' };
    const c = TH.sheet.open('<div class="v2 pxs"><h1 class="serif">代購</h1><p class="cap">' + (title ? esc(title) + '。' : '') + '這些錢不會算進旅程的分帳。不要用公款買。</p>' + (P.length ? P.map((p, i) => '<section class="vcard pad"><h2><span>' + esc(p.n) + '</span><span>' + (p.due ? '要收 ' + nt(p.due) : p.sum ? '收齊了' : p.est ? '約 ' + nt(p.est) : '') + '</span></h2>' + p.rows.map((r) => '<div class="txr2"><span>' + esc(r.name) + ' ×' + (r.st === 'todo' || r.st === 'none' ? r.want : r.got) + '<small class="cap">' + esc([ST[r.st], r.st === 'short' && '要 ' + r.want + ' 個，只買到 ' + r.got, r.payer && r.st !== 'none' && r.payer + ' 先付', r.recv && '已收'].filter(Boolean).join('，')) + '</small></span><span>' + (r.st === 'miss' && edit ? '<button class="btn sec small" data-fix="' + r.id + '">填價格</button>' : r.twd != null ? (r.st === 'todo' ? '約 ' : '') + nt(r.twd) : '') + '</span></div>').join('') +
      (Object.keys(p.to).length > 1 ? '<p class="cap">' + Object.keys(p.to).map((k) => esc(k || '沒寫誰付') + ' 收 ' + nt(p.to[k])).join('，') + '</p>' : '') + '<div class="two"><button class="vbtn soft" data-send="' + i + '">傳給 ' + esc(p.n) + '</button>' + (edit && p.due ? '<button class="vbtn main" data-rv="' + i + '">收到錢了</button>' : edit && p.rows.some((r) => r.recv) ? '<button class="vbtn ghost" data-un="' + i + '">改回還沒收</button>' : '') + '</div></section>').join('') : '<p class="cap mid">還沒有代購。新增伴手禮時，在「幫別人買」加名字。</p>') + '</div>');
    c.querySelectorAll('[data-send]').forEach((b) => (b.onclick = () => { const t = X.text(P[+b.dataset.send], title); TH.share({ title: '代購', text: t }); }));
    c.querySelectorAll('[data-fix]').forEach((b) => (b.onclick = () => T.bought(b.dataset.fix, again)));
    const mark = async (p, on) => { for (const r of p.rows) { if (on ? r.recv || r.twd == null || r.st === 'todo' : !r.recv) continue; const x = await TH.docs.get(r.id), v = Object.assign({}, x.data.recv); if (on) v[p.n] = TH.now(); else delete v[p.n]; await TH.docs.patch(r.id, { recv: v }); } if (done) done(); again(); };
    c.querySelectorAll('[data-rv]').forEach((b) => (b.onclick = () => { b.disabled = true; mark(P[+b.dataset.rv], true); })); c.querySelectorAll('[data-un]').forEach((b) => (b.onclick = () => { b.disabled = true; mark(P[+b.dataset.un], false); }));
  };
})();
