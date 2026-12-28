/* 模組：預算・記帳
 * 路徑：#/budget/<旅程編號>
 * - 預估：行程站點的費用（來自口袋名單的 costs，或在這裡補）＋手動大項（機票、住宿、交通票）。
 * - 每一項都有「✅ 已下單・記帳」：確認買了才變成真正的帳（kind='expense'，status='paid'）。
 * - 記帳：金額＋幣別、實際台幣（含手續費）、付款人（成員或公款）、參與的人、截圖存證。
 * - 結算規則（使用者要求）：零頭和手續費不能讓付錢的人吃虧 → 其他人的份額無條件進位到整數台幣，付款人自己負擔剩下的。
 * 註：訂單截圖只當存證，不送免費版 AI（隱私規則：票券、收據不送免費版）。
 */
(function () {
  'use strict';
  const { esc } = TH;
  const CURS = ['TWD', 'JPY', 'KRW', 'THB', 'USD', 'EUR', 'SGD', 'MYR', 'VND', 'PHP', 'HKD', 'CNY', 'GBP', 'CHF', 'CZK', 'HUF', 'DKK', 'SEK', 'NOK', 'PLN', 'ISK', 'TRY'];
  const CUR_NAME = { TWD: '台幣', JPY: '日圓', KRW: '韓元', THB: '泰銖', USD: '美元', EUR: '歐元', SGD: '新幣', MYR: '馬幣', VND: '越南盾', PHP: '披索', HKD: '港幣', CNY: '人民幣', GBP: '英鎊', CHF: '瑞士法郎', CZK: '捷克克朗', HUF: '匈牙利福林', DKK: '丹麥克朗', SEK: '瑞典克朗', NOK: '挪威克朗', PLN: '波蘭茲羅提', ISK: '冰島克朗', TRY: '土耳其里拉' };
  const CATS = [['flight', '✈️ 機票'], ['hotel', '🏨 住宿'], ['home', '🚕 台灣機場來回'], ['port', '🚌 當地機場來回'], ['transit', '🚃 交通'], ['ticket', '🎫 門票・體驗'], ['food', '🍜 餐飲'], ['shop', '🛍️ 購物'], ['other', '📌 其他']];
  const CATN = Object.fromEntries(CATS);
  const FUND = 'fund';
  const ntd = (n) => 'NT$' + Math.round(n || 0).toLocaleString();
  const fmt = (amt, cur) => (cur === 'TWD' ? ntd(amt) : Number(amt || 0).toLocaleString() + ' ' + (CUR_NAME[cur] || cur));
  const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

  /* ---------- 匯率（1 外幣 = ? 台幣），一天抓一次 ---------- */
  async function rates() {
    const c = await TH.meta.get('fx', null);
    if (c && c.day === today()) return c.r;
    try {
      const j = await (await fetch('https://open.er-api.com/v6/latest/TWD')).json();
      const r = {}; Object.keys(j.rates || {}).forEach((k) => (r[k] = 1 / j.rates[k])); r.TWD = 1;
      await TH.meta.set('fx', { day: today(), r }); return r;
    } catch (e) { return (c && c.r) || { TWD: 1, JPY: 0.21, KRW: 0.023, THB: 0.9, USD: 32, EUR: 35 }; }
  }
  const catOfStop = (s) => (/餐|咖啡|甜點|食/.test(s.cat || '') ? 'food' : /購物|百貨|伴手禮/.test(s.cat || '') ? 'shop' : 'ticket');

  async function load(tripId) {
    const [trip, members, stops, exps, fx] = await Promise.all([TH.docs.get(tripId), TH.docs.list('member', { trip: tripId, asc: true }), TH.docs.list('stop', { trip: tripId }), TH.docs.list('expense', { trip: tripId }), rates()]);
    const n = Math.max(1, members.length);
    const paidByRef = {};
    exps.forEach((e) => { if (e.data.status === 'paid' && e.data.ref) paidByRef[e.data.ref] = e; });
    // 行程站點的預估（每一個費用項目一列）
    const lines = [];
    stops.filter((s) => s.data.day > 0).sort((a, b) => a.data.day - b.data.day || a.data.order - b.data.order).forEach((s) => {
      (s.data.costs || []).forEach((c, i) => {
        const total = c.amt * (c.per === 'group' ? 1 : n);
        lines.push({ ref: 'stop:' + s.id + ':' + i, stop: s, i, label: c.label || '費用', amt: c.amt, cur: c.cur, per: c.per, total, twd: total * (fx[c.cur] || 0), cat: catOfStop(s.data), paid: paidByRef['stop:' + s.id + ':' + i] });
      });
    });
    const planned = exps.filter((e) => e.data.status === 'planned');
    const paid = exps.filter((e) => e.data.status === 'paid').sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)) || b.updated - a.updated);
    const estOf = (e) => e.data.amt * (e.data.per === 'group' ? 1 : n) * (fx[e.data.cur] || 0);
    return { trip, members, stops, exps, fx, n, lines, planned, paid, estOf };
  }

  /* ---------- 結算：誰該給誰 ---------- */
  function settle(paid, members, keeper) {
    const bal = {}; members.forEach((m) => (bal[m.id] = 0));
    let fundIn = 0, fundSpent = 0; const fundShare = {}; members.forEach((m) => (fundShare[m.id] = 0));
    paid.forEach((e) => {
      const d = e.data, twd = Math.round(d.twd || 0);
      if (!twd) return;
      if (d.cat === 'deposit') { if (d.payer in bal) { bal[d.payer] += twd; fundIn += twd; } return; }
      const parts = (d.parts || []).filter((p) => p in bal);
      if (!parts.length) return;
      if (d.payer === FUND) { fundSpent += twd; parts.forEach((p) => { fundShare[p] += twd / parts.length; bal[p] -= twd / parts.length; }); return; }
      const others = parts.filter((p) => p !== d.payer);
      const each = Math.ceil(twd / parts.length);            // 零頭進位，由被代墊的人負擔
      if (d.payer in bal) bal[d.payer] += each * others.length;
      others.forEach((p) => (bal[p] -= each));
    });
    const left = fundIn - fundSpent;                         // 公款剩下的錢在保管人手上（負數＝保管人先墊了）
    if ((fundIn || fundSpent) && keeper in bal) bal[keeper] -= left;
    Object.keys(bal).forEach((k) => (bal[k] = Math.round(bal[k])));
    const pos = [], neg = [];
    Object.keys(bal).forEach((k) => { if (bal[k] > 0) pos.push([k, bal[k]]); else if (bal[k] < 0) neg.push([k, -bal[k]]); });
    pos.sort((a, b) => b[1] - a[1]); neg.sort((a, b) => b[1] - a[1]);
    const tx = [];
    let i = 0, j = 0;
    while (i < neg.length && j < pos.length) {
      const v = Math.min(neg[i][1], pos[j][1]);
      if (v > 0) tx.push([neg[i][0], pos[j][0], v]);
      neg[i][1] -= v; pos[j][1] -= v;
      if (!neg[i][1]) i++; if (!pos[j][1]) j++;
    }
    return { bal, tx, fundIn, fundSpent, fundLeft: left, fundShare };
  }

  /* ---------- 畫面 ---------- */
  async function render(view, args) {
    const tripId = args[0];
    const S = await load(tripId);
    if (!S.trip) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    TH.setTitle('預算・記帳', '#/trips/' + tripId);
    const name = (id) => (id === FUND ? '公款' : ((S.members.find((m) => m.id === id) || {}).data || {}).name || '？');
    const estLines = S.lines.reduce((a, l) => a + l.twd, 0), estPlanned = S.planned.reduce((a, e) => a + S.estOf(e), 0);
    const paidTotal = S.paid.filter((e) => e.data.cat !== 'deposit').reduce((a, e) => a + (e.data.twd || 0), 0);
    const keeper = (S.trip.data.fundKeeper && S.members.some((m) => m.id === S.trip.data.fundKeeper)) ? S.trip.data.fundKeeper : (S.members[0] || {}).id;
    const todo = S.lines.filter((l) => !l.paid).reduce((a, l) => a + l.twd, 0) + estPlanned;

    let h = '<div class="card"><div class="row" style="justify-content:space-between;text-align:center">' +
      '<div><div class="small muted">預估總花費</div><div class="big2">' + ntd(paidTotal + todo) + '</div></div>' +
      '<div><div class="small muted">已記帳</div><div class="big2" style="color:var(--ok,#15803d)">' + ntd(paidTotal) + '</div></div>' +
      '<div><div class="small muted">還沒買</div><div class="big2" style="color:var(--accent)">' + ntd(todo) + '</div></div></div>' +
      (S.members.length < 2 ? '<div class="small" style="margin-top:6px;text-align:center;color:var(--accent)">👥 這趟只有你一個人。先回旅程頁「＋ 加成員」（家人或虛擬成員），分帳才算得出來。</div>' : '') +
      '<div class="small muted" style="margin-top:6px;text-align:center">' + S.n + ' 人・每人約 ' + ntd((paidTotal + todo) / S.n) + '・外幣用今天的匯率估算</div></div><button class="btn block" id="b_new" style="margin-top:12px">＋ 記一筆</button>';

    // 大項
    h += '<h2>大項（機票、住宿、交通票…）</h2>';
    h += S.planned.map((e) => '<div class="card bline"><div class="grow"><b>' + esc(CATN[e.data.cat] || '') + ' ' + esc(e.data.title) + '</b><div class="small muted">預估 ' + fmt(e.data.amt, e.data.cur) + (e.data.per === 'group' ? '（全部）' : ' × ' + S.n + ' 人') + ' ≈ ' + ntd(S.estOf(e)) + '</div></div>' +
      '<div class="bbtns"><button class="btn small" data-paye="' + e.id + '">✅ 已下單・記帳</button><button class="btn sec small" data-edite="' + e.id + '">改</button></div></div>').join('');
    h += '<div class="chips">' + CATS.filter((c) => /^(flight|hotel|transit)$/.test(c[0])).map((c) => '<button data-newp="' + c[0] + '">＋ ' + c[1] + '</button>').join('') + '<button data-newp="other">＋ 其他</button></div>';

    // 行程裡的費用
    h += '<h2>行程裡的門票・餐費</h2>';
    const days = [...new Set(S.stops.filter((s) => s.data.day > 0).map((s) => s.data.day))].sort((a, b) => a - b);
    if (!days.length) h += '<div class="card muted small">還沒有行程草稿。先用「🧭 引導規劃」排行程，口袋名單填過的預估費用會自動帶過來。</div>';
    days.forEach((day) => {
      const ss = S.stops.filter((s) => s.data.day === day).sort((a, b) => a.data.order - b.data.order);
      h += '<div class="card"><div class="small muted" style="font-weight:700">第 ' + day + ' 天</div>' + ss.map((s) => {
        const ls = S.lines.filter((l) => l.stop.id === s.id);
        return '<div class="sline"><div class="row"><div class="grow">' + esc(s.data.name) + '</div><button class="lnk" data-addc="' + s.id + '">＋ 費用</button></div>' +
          ls.map((l) => '<div class="row small cline"><span class="grow">' + esc(l.label) + ' ' + fmt(l.amt, l.cur) + (l.per === 'group' ? '（全部）' : ' × ' + S.n) + ' ≈ ' + ntd(l.twd) + '</span>' +
            (l.paid ? '<span class="paid">✅ 已記 ' + ntd(l.paid.data.twd) + '</span>' : '<button class="btn small" data-payl="' + l.ref + '">✅ 已下單・記帳</button><button class="cx" data-delc="' + l.ref + '" aria-label="刪除這項">✕</button>') + '</div>').join('') + '</div>';
      }).join('') + '</div>';
    });

    // 已記帳
    h += '<h2>已記帳（' + S.paid.length + ' 筆）</h2>';
    h += S.paid.map((e) => { const d = e.data; return '<div class="card tap bline" data-ope="' + e.id + '"><div class="grow"><b>' + esc(d.title) + '</b><div class="small muted">' + esc(d.date || '') + '・' + (d.cat === 'deposit' ? name(d.payer) + ' 存入公款' : esc(CATN[d.cat] || '') + '・' + name(d.payer) + ' 付・' + (d.parts || []).length + ' 人分') + ((d.shots || []).length ? '・📎' : '') + '</div></div>' +
      '<div style="text-align:right"><b>' + ntd(d.twd) + '</b>' + (d.cur !== 'TWD' ? '<div class="small muted">' + fmt(d.amt, d.cur) + '</div>' : '') + '</div></div>'; }).join('');

    // 結算
    h += '<h2>公款與結算</h2><div class="card">';
    const st = settle(S.paid, S.members, keeper);
    h += '<div class="row small" style="gap:6px;flex-wrap:wrap"><span class="grow">💰 公款：存入 ' + ntd(st.fundIn) + '・花掉 ' + ntd(st.fundSpent) + '・<b>剩 ' + ntd(st.fundLeft) + '</b></span>' +
      '<label>保管人 <select id="b_keeper">' + S.members.map((m) => '<option value="' + m.id + '"' + (m.id === keeper ? ' selected' : '') + '>' + esc(m.data.name) + '</option>').join('') + '</select></label></div>' +
      '<div class="row" style="gap:6px;margin:8px 0"><button class="btn sec small" id="b_dep">＋ 存入公款</button><button class="btn sec small" id="b_csv">📤 匯出帳目</button></div>';
    if (st.fundSpent) h += '<div class="small muted">公款每人花了：' + S.members.map((m) => esc(m.data.name) + ' ' + ntd(st.fundShare[m.id])).join('、') + '</div>';
    if (S.paid.length) {
      h += '<div style="margin-top:8px;font-weight:700">要怎麼轉帳</div>' + (st.tx.length ? st.tx.map((t) => '<div class="row" style="margin:4px 0"><span class="grow"><b>' + esc(name(t[0])) + '</b> → <b>' + esc(name(t[1])) + '</b></span><b>' + ntd(t[2]) + '</b></div>').join('') : '<div class="muted">目前不用互相轉帳。</div>') +
        '<p class="small muted" style="margin:8px 0 0">規則：分不完的零頭由被代墊的人進位負擔，付錢的人不會吃虧；公款剩下的錢算在保管人手上，結算時退給大家。</p>';
    }
    h += '</div>';
    view.innerHTML = h;

    view.querySelectorAll('[data-newp]').forEach((b) => (b.onclick = () => planForm(tripId, S, null, b.dataset.newp)));
    view.querySelectorAll('[data-edite]').forEach((b) => (b.onclick = () => planForm(tripId, S, S.exps.find((e) => e.id === b.dataset.edite))));
    view.querySelectorAll('[data-paye]').forEach((b) => (b.onclick = () => { const e = S.exps.find((x) => x.id === b.dataset.paye); payForm(tripId, S, { doc: e, title: e.data.title, amt: e.data.per === 'group' ? e.data.amt : e.data.amt * S.n, cur: e.data.cur, cat: e.data.cat }); }));
    view.querySelectorAll('[data-payl]').forEach((b) => (b.onclick = () => { const l = S.lines.find((x) => x.ref === b.dataset.payl); payForm(tripId, S, { ref: l.ref, title: l.stop.data.name + ' ' + l.label, amt: l.total, cur: l.cur, cat: l.cat }); }));
    view.querySelectorAll('[data-addc]').forEach((b) => (b.onclick = () => costForm(tripId, S.stops.find((s) => s.id === b.dataset.addc))));
    view.querySelectorAll('[data-delc]').forEach((b) => (b.onclick = async () => {
      const [, sid, i] = b.dataset.delc.split(':'); const s = S.stops.find((x) => x.id === sid);
      const costs = (s.data.costs || []).slice(); costs.splice(+i, 1);
      await TH.docs.save('stop', Object.assign({}, s.data, { costs }), { id: s.id, trip: tripId }); render(view, args);
    }));
    view.querySelectorAll('[data-ope]').forEach((b) => (b.onclick = () => { const e = S.exps.find((x) => x.id === b.dataset.ope); if (e.data.cat === 'deposit') depositForm(tripId, S, e); else payForm(tripId, S, { doc: e }); }));
    TH.$('#b_keeper', view).onchange = async (e) => { await TH.docs.save('trip', Object.assign({}, S.trip.data, { fundKeeper: e.target.value }), { id: S.trip.id }); render(view, args); };
    TH.$('#b_dep', view).onclick = () => depositForm(tripId, S);
    TH.$('#b_csv', view).onclick = () => exportCsv(S, name, settle(S.paid, S.members, keeper));
    TH.$('#b_new', view).onclick = () => payForm(tripId, S, { title: '', cur: S.trip.data.country === '日本' ? 'JPY' : 'TWD', cat: 'food' });
  }

  const curSel = (id, cur) => '<select id="' + id + '">' + CURS.map((k) => '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + CUR_NAME[k] + '</option>').join('') + '</select>';
  const catSel = (id, cat) => '<select id="' + id + '">' + CATS.map((c) => '<option value="' + c[0] + '"' + (c[0] === cat ? ' selected' : '') + '>' + c[1] + '</option>').join('') + '</select>';

  /* 預估大項（還沒買） */
  function planForm(tripId, S, doc, cat) {
    const d = Object.assign({ title: { flight: '機票', hotel: '住宿', transit: '交通票' }[cat] || '', amt: '', cur: cat === 'flight' || cat === 'hotel' ? 'TWD' : (S.trip.data.country === '日本' ? 'JPY' : 'TWD'), per: cat === 'hotel' ? 'group' : 'person', cat: cat || 'other' }, doc && doc.data);
    const c = TH.sheet.open('<h3>' + (doc ? '修改預估' : '新增預估項目') + '</h3>' +
      '<label class="f"><span>項目</span><input id="q_t" value="' + esc(d.title) + '" placeholder="例如 去程機票、難波飯店 7 晚、JR Pass"></label>' +
      '<div class="grid2"><label class="f"><span>預估金額</span><input id="q_a" type="number" inputmode="decimal" value="' + esc(d.amt) + '"></label><label class="f"><span>幣別</span>' + curSel('q_c', d.cur) + '</label></div>' +
      '<div class="grid2"><label class="f"><span>算法</span><select id="q_p"><option value="person"' + (d.per !== 'group' ? ' selected' : '') + '>每人</option><option value="group"' + (d.per === 'group' ? ' selected' : '') + '>全部人總價</option></select></label><label class="f"><span>分類</span>' + catSel('q_k', d.cat) + '</label></div>' +
      '<div class="row"><button class="btn sec" id="q_x" style="flex:1">' + (doc ? '刪除' : '取消') + '</button><button class="btn" id="q_s" style="flex:2">儲存</button></div>');
    TH.$('#q_x', c).onclick = async () => { if (doc) { if (!confirm('刪除這個預估？')) return; await TH.docs.remove(doc.id); } TH.sheet.close(); TH.render(); };
    TH.$('#q_s', c).onclick = async () => {
      const amt = parseFloat(TH.$('#q_a', c).value), title = TH.$('#q_t', c).value.trim();
      if (!title || !(amt > 0)) return TH.toast('填項目和金額');
      await TH.docs.save('expense', Object.assign({}, d, { title, amt, cur: TH.$('#q_c', c).value, per: TH.$('#q_p', c).value, cat: TH.$('#q_k', c).value, status: 'planned' }), { id: doc && doc.id, trip: tripId });
      TH.sheet.close(); TH.render();
    };
  }

  /* 站點補費用 */
  function costForm(tripId, s) {
    const cur = (s.data.costs || [])[0] ? s.data.costs[0].cur : 'JPY';
    const c = TH.sheet.open('<h3>' + esc(s.data.name) + '：加預估費用</h3>' +
      '<div class="grid2"><label class="f"><span>項目</span><input id="c_l" value="' + (/餐|咖啡|甜點/.test(s.data.cat || '') ? '餐費' : '門票') + '" list="c_list"><datalist id="c_list"><option>門票</option><option>特展</option><option>套票</option><option>餐費</option><option>體驗</option><option>交通</option></datalist></label>' +
      '<label class="f"><span>金額</span><input id="c_a" type="number" inputmode="decimal"></label></div>' +
      '<div class="grid2"><label class="f"><span>幣別</span>' + curSel('c_c', cur) + '</label><label class="f"><span>算法</span><select id="c_p"><option value="person">每人</option><option value="group">全部人總價</option></select></label></div>' +
      '<button class="btn block" id="c_s">加入</button>');
    setTimeout(() => TH.$('#c_a', c).focus(), 200);
    TH.$('#c_s', c).onclick = async () => {
      const amt = parseFloat(TH.$('#c_a', c).value); if (!(amt > 0)) return TH.toast('填金額');
      const costs = (s.data.costs || []).concat([{ label: TH.$('#c_l', c).value.trim() || '費用', amt, cur: TH.$('#c_c', c).value, per: TH.$('#c_p', c).value }]);
      await TH.docs.save('stop', Object.assign({}, s.data, { costs }), { id: s.id, trip: tripId });
      if (s.data.pid) { const p = await TH.docs.get(s.data.pid); if (p && !(p.data.costs || []).length) await TH.docs.save('place', Object.assign({}, p.data, { costs }), { id: p.id, trip: null }); }
      TH.sheet.close(); TH.render();
    };
  }

  /* 記帳（真的付了） */
  function payForm(tripId, S, o) {
    const base = o.doc ? o.doc.data : {};
    const def = { title: '', amt: '', cur: 'TWD', cat: 'other', payer: (S.members[0] || {}).id || FUND, parts: S.members.map((m) => m.id), date: today(), shots: [], note: '' };
    const d = base.status === 'paid' ? Object.assign(def, base) : Object.assign(def, { title: o.title || '', amt: o.amt || '', cur: o.cur || 'TWD', cat: o.cat || 'other' });
    let shots = (d.shots || []).slice();
    const rate = (cur) => S.fx[cur] || 0;
    const c = TH.sheet.open('<h3>' + (base.status === 'paid' ? '修改這筆帳' : '✅ 記帳') + '</h3>' +
      '<label class="f"><span>項目</span><input id="e_t" value="' + esc(d.title) + '" placeholder="例如 去程機票（虎航）"></label>' +
      '<div class="grid2"><label class="f"><span>金額（全部人）</span><input id="e_a" type="number" inputmode="decimal" value="' + esc(d.amt) + '"></label><label class="f"><span>幣別</span>' + curSel('e_c', d.cur) + '</label></div>' +
      '<label class="f"><span>實際台幣（刷卡含手續費；不知道就用估算）</span><input id="e_w" type="number" inputmode="decimal" value="' + esc(d.twdManual ? d.twd : '') + '" placeholder=""></label>' +
      '<div class="grid2"><label class="f"><span>誰付的</span><select id="e_p">' + S.members.map((m) => '<option value="' + m.id + '"' + (m.id === d.payer ? ' selected' : '') + '>' + esc(m.data.name) + '</option>').join('') + '<option value="fund"' + (d.payer === FUND ? ' selected' : '') + '>公款</option></select></label>' +
      '<label class="f"><span>日期</span><input id="e_d" type="date" value="' + esc(d.date) + '"></label></div>' +
      '<div class="f"><span>誰要分（沒參加的取消勾選）</span><div class="chips">' + S.members.map((m) => '<label class="chip"><input type="checkbox" data-pt="' + m.id + '"' + (d.parts.includes(m.id) ? ' checked' : '') + '> ' + esc(m.data.name) + (m.data.virtual ? '（虛擬）' : '') + '</label>').join('') + '</div></div>' +
      '<label class="f"><span>分類</span>' + catSel('e_k', d.cat) + '</label>' +
      '<label class="f"><span>訂單或收據截圖（存證，只存在你的雲端）</span><input type="file" id="e_f" accept="image/*" multiple></label><div class="thumbs" id="e_th"></div>' +
      '<label class="f"><span>備註</span><input id="e_n" value="' + esc(d.note || '') + '" placeholder="訂位代號、刷哪張卡…"></label>' +
      '<div class="row"><button class="btn sec" id="e_x" style="flex:1">' + (base.status === 'paid' ? '刪除' : '取消') + '</button><button class="btn" id="e_s" style="flex:2">記帳</button></div>');
    const $ = (id) => TH.$('#e_' + id, c);
    const hint = () => { const a = parseFloat($('a').value), r = rate($('c').value); $('w').placeholder = a > 0 && r ? '估算 ' + ntd(a * r) : ''; };
    $('a').oninput = hint; $('c').onchange = hint; hint();
    const draw = () => { $('th').innerHTML = shots.map((s, i) => '<img src="' + esc(TH.fileUrl(s)) + '" data-i="' + i + '" alt="截圖，點一下移除">').join(''); c.querySelectorAll('#e_th img').forEach((im) => (im.onclick = () => { shots.splice(+im.dataset.i, 1); draw(); })); };
    draw();
    $('f').onchange = async (ev) => { for (const f of [...ev.target.files]) { if (shots.length >= 3) break; shots.push(await TH.shrinkImage(f, 1400)); } draw(); };
    $('x').onclick = async () => { if (base.status === 'paid') { if (!confirm('刪除這筆帳？')) return; await TH.docs.remove(o.doc.id); } TH.sheet.close(); TH.render(); };
    $('s').onclick = async () => {
      const amt = parseFloat($('a').value), title = $('t').value.trim(), cur = $('c').value, w = parseFloat($('w').value);
      const parts = [...c.querySelectorAll('[data-pt]')].filter((x) => x.checked).map((x) => x.dataset.pt);
      if (!title || !(amt > 0)) return TH.toast('填項目和金額');
      if (!parts.length) return TH.toast('至少勾一個人');
      const twd = w > 0 ? w : Math.round(amt * rate(cur));
      await TH.docs.save('expense', Object.assign({}, base, {
        title, amt, cur, twd, twdManual: w > 0, rate: rate(cur), payer: $('p').value, parts, date: $('d').value, cat: $('k').value, shots, note: $('n').value.trim(),
        status: 'paid', ref: base.ref || o.ref || '', per: 'group',
      }), { id: o.doc && o.doc.id, trip: tripId });
      TH.sheet.close(); TH.toast('已記帳 ' + ntd(twd)); TH.render();
    };
  }


  /* 存入公款 */
  function depositForm(tripId, S, doc) {
    const d = Object.assign({ payer: (S.members[0] || {}).id, amt: '', cur: 'TWD', date: today(), note: '' }, doc && doc.data);
    const c = TH.sheet.open('<h3>💰 ' + (doc ? '修改存入' : '存入公款') + '</h3>' +
      '<div class="grid2"><label class="f"><span>誰存的</span><select id="d_p">' + S.members.map((m) => '<option value="' + m.id + '"' + (m.id === d.payer ? ' selected' : '') + '>' + esc(m.data.name) + '</option>').join('') + '</select></label>' +
      '<label class="f"><span>日期</span><input id="d_d" type="date" value="' + esc(d.date) + '"></label></div>' +
      '<div class="grid2"><label class="f"><span>金額</span><input id="d_a" type="number" inputmode="decimal" value="' + esc(d.amt) + '"></label><label class="f"><span>幣別</span>' + curSel('d_c', d.cur) + '</label></div>' +
      '<label class="f"><span>換成台幣多少（外幣才要填，照實際換匯）</span><input id="d_w" type="number" inputmode="decimal" value="' + esc(d.twdManual ? d.twd : '') + '"></label>' +
      '<label class="f"><span>備註</span><input id="d_n" value="' + esc(d.note) + '" placeholder="例如 出發前每人先放 1 萬"></label>' +
      '<div class="row"><button class="btn sec" id="d_x" style="flex:1">' + (doc ? '刪除' : '取消') + '</button><button class="btn" id="d_s" style="flex:2">存入</button></div>');
    TH.$('#d_x', c).onclick = async () => { if (doc) { if (!confirm('刪除這筆存入？')) return; await TH.docs.remove(doc.id); } TH.sheet.close(); TH.render(); };
    TH.$('#d_s', c).onclick = async () => {
      const amt = parseFloat(TH.$('#d_a', c).value), cur = TH.$('#d_c', c).value, w = parseFloat(TH.$('#d_w', c).value);
      if (!(amt > 0)) return TH.toast('填金額');
      const twd = w > 0 ? w : Math.round(amt * (S.fx[cur] || 0));
      const payer = TH.$('#d_p', c).value;
      await TH.docs.save('expense', Object.assign({}, d, { title: '存入公款', cat: 'deposit', amt, cur, twd, twdManual: w > 0, payer, parts: [], date: TH.$('#d_d', c).value, note: TH.$('#d_n', c).value.trim(), status: 'paid', per: 'group' }), { id: doc && doc.id, trip: tripId });
      TH.sheet.close(); TH.toast('已存入 ' + ntd(twd)); TH.render();
    };
  }

  /* 匯出帳目（CSV，Excel、Google 試算表、Numbers 都能開） */
  async function exportCsv(S, name, st) {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['日期', '項目', '分類', '幣別', '金額', '台幣', '付款人', '分攤的人', '備註']];
    S.paid.slice().sort((a, b) => String(a.data.date).localeCompare(String(b.data.date))).forEach((e) => {
      const d = e.data;
      rows.push([d.date, d.title, d.cat === 'deposit' ? '存入公款' : (CATN[d.cat] || '').replace(/^\S+ /, ''), d.cur, d.amt, Math.round(d.twd || 0), name(d.payer), (d.parts || []).map(name).join('、'), d.note || '']);
    });
    rows.push([]); rows.push(['結算']);
    st.tx.forEach((t) => rows.push(['', name(t[0]) + ' → ' + name(t[1]), '', 'TWD', '', t[2]]));
    if (st.fundIn || st.fundSpent) rows.push(['', '公款：存入 ' + st.fundIn + '、花掉 ' + st.fundSpent + '、剩 ' + Math.round(st.fundLeft)]);
    const csv = '\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n');
    const fname = (S.trip.data.name || '旅程').replace(/[\\/:*?"<>|#&']/g, ' ').trim() + ' 帳目.csv';
    const file = new File([csv], fname, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: fname }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = fname; document.body.appendChild(a); a.click(); a.remove();
  }

  TH.register({ id: 'budget', title: '預算・記帳', tab: null, render });
  /** 今天頁直接記一筆：分類先選餐飲，幣別用這趟的 */
  const CUR = { 日本: 'JPY', 韓國: 'KRW', 泰國: 'THB', 越南: 'VND', 新加坡: 'SGD', 馬來西亞: 'MYR', 菲律賓: 'PHP', 香港: 'HKD', 奧地利: 'EUR', 德國: 'EUR', 法國: 'EUR', 義大利: 'EUR', 捷克: 'CZK' };
  async function quick(tripId) { const S = await load(tripId); if (!S.trip) return; const last = S.paid[0], c = Object.keys(CUR).find((k) => String(S.trip.data.country || '').includes(k)); payForm(tripId, S, { cur: last ? last.data.cur : CUR[c] || 'TWD', cat: 'food' }); }
  TH.budget = { settle, exportCsv, quick, rates }; // 測試用
})();
