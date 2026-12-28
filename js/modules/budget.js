/* 模組：記帳、分帳。#/budget/<旅程編號>[/pre|trip|sum]
 * 三本帳（規則在 js/lib/split.js）：出發前（機票、飯店、機場接送，台幣，可以先結）→ 旅途中（公款、個人代墊）→ 結算（合起來轉一次）。
 * 還沒付的項目跟「預估花費」頁是同一份（TH.cost.calc），付了就變成帳，不用填兩次。
 * 訂單、收據照片只當存證，不送免費版 AI。
 */
(function () {
  'use strict';
  const { esc, icon } = TH, X = window.TH_SPLIT, FUND = X.FUND;
  const CURS = ['TWD', 'JPY', 'KRW', 'THB', 'USD', 'EUR', 'SGD', 'MYR', 'VND', 'PHP', 'HKD', 'CNY', 'GBP', 'CHF', 'CZK', 'HUF', 'DKK', 'SEK', 'NOK', 'PLN', 'ISK', 'TRY'];
  const CUR_NAME = { TWD: '台幣', JPY: '日圓', KRW: '韓元', THB: '泰銖', USD: '美元', EUR: '歐元', SGD: '新幣', MYR: '馬幣', VND: '越南盾', PHP: '披索', HKD: '港幣', CNY: '人民幣', GBP: '英鎊', CHF: '瑞士法郎', CZK: '捷克克朗', HUF: '匈牙利福林', DKK: '丹麥克朗', SEK: '瑞典克朗', NOK: '挪威克朗', PLN: '波蘭茲羅提', ISK: '冰島克朗', TRY: '土耳其里拉' };
  const CATS = [['flight', '機票', 'plane'], ['hotel', '住宿', 'hotel'], ['home', '台灣機場來回', 'car'], ['port', '當地機場來回', 'bus'], ['transit', '交通', 'train-front'], ['ticket', '門票、體驗', 'ticket'], ['food', '餐飲', 'utensils'], ['shop', '購物', 'gift'], ['other', '其他', 'receipt-text']];
  const CATN = Object.fromEntries(CATS.map((c) => [c[0], c[1]])), CATI = Object.fromEntries(CATS.map((c) => [c[0], c[2]])), FROM = { long: 'transit', city: 'transit' };
  const nn = (n) => Math.round(n || 0).toLocaleString(), ntd = (n) => 'NT$ ' + nn(n), money = (a, c) => (c === 'TWD' ? ntd(a) : nn(a) + ' ' + (CUR_NAME[c] || c)), sg = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + nn(Math.abs(n));
  const today = () => TH.dd.today(), md = (d) => (d ? +d.slice(5, 7) + '/' + +d.slice(8, 10) : '沒寫日期');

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

  const LOCAL = { 日本: 'JPY', 韓國: 'KRW', 泰國: 'THB', 越南: 'VND', 新加坡: 'SGD', 馬來西亞: 'MYR', 菲律賓: 'PHP', 香港: 'HKD', 奧地利: 'EUR', 德國: 'EUR', 法國: 'EUR', 義大利: 'EUR', 西班牙: 'EUR', 荷蘭: 'EUR', 捷克: 'CZK', 匈牙利: 'HUF', 瑞士: 'CHF', 英國: 'GBP', 美國: 'USD' };
  async function load(id) {
    const [trip, members, exps, fx, st, me] = await Promise.all([TH.docs.get(id), TH.docs.list('member', { trip: id, asc: true }), TH.docs.list('expense', { trip: id }), rates(), TH.settings.all(), TH.people ? TH.people.me().catch(() => null) : null]);
    if (!trip || trip.deleted) return { trip: null };
    const paid = exps.filter((e) => e.data.status === 'paid').sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)) || b.updated - a.updated), pid = me ? me.id : st.personId, mine = members.find((m) => pid && m.data.personId === pid) || members[0], d = trip.data;
    const keeper = members.some((m) => m.id === d.fundKeeper) ? d.fundKeeper : (mine || {}).id, c = Object.keys(LOCAL).find((k) => String(d.country || '').includes(k));
    const S = { id, trip, members, exps, fx, paid, mine, keeper, edit: st.role !== 'viewer', local: LOCAL[c] || 'TWD', name: (i) => (i === FUND ? '公款' : ((members.find((m) => m.id === i) || {}).data || {}).name || '？') };
    S.R = X.calc({ paid, ids: members.map((m) => m.id), keeper, start: d.start, units: d.units }); S.live = !!d.start && today() >= d.start; S.over = !!d.end && today() > d.end; return S;
  }

  /** 還沒付的預估項目；餐飲和零散車資不列，付了會從每天的預算扣 */
  async function due(id) { const o = TH.cost && (await TH.dd.load(id)); if (!o) return { L: [], R: null }; const R = await TH.cost.calc(o); return { R, L: R.items.filter((x) => x.st !== 'paid' && !/^(food|citybus)$/.test(x.key) && x.cat !== 'food' && (/^(flight|hotel|home|long|port)$/.test(x.cat) || (x.st !== 'none' && x.cat !== 'city'))) }; }
  const estOf = (x) => ({ key: x.key, name: x.name, hotel: x.hotel || '', twd: Math.round(x.est == null ? x.twd : x.est), one: x.one, amt: x.amt, cur: x.cur, per: x.per, cat: x.cat, none: x.st === 'none' || undefined });

  /* ---------- 畫面 ---------- */
  const U = {};
  async function render(view, args) {
    const id = args[0], S = await load(id); if (!S.trip) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    const u = (U[id] = U[id] || { more: {} }); u.over = S.over; const t = args[1] || (S.over ? 'sum' : S.live ? 'trip' : 'pre'), R = S.R, again = () => render(view, args); TH.setTitle('記帳', '#/trips/' + id);
    const all = R.sum.pre + R.sum.trip + R.sum.fund + R.sum.self;
    let h = '<div class="v2 cost mny"><div class="vseg" style="grid-template-columns:repeat(3,1fr)">' + [['pre', '出發前', nn(R.sum.pre + R.sum.self)], ['trip', '旅途中', nn(R.sum.trip + R.sum.fund)], ['sum', '結算', '共 ' + nn(all)]].map((x) => '<button data-t="' + x[0] + '" aria-pressed="' + (t === x[0]) + '"><b>' + x[1] + '</b><small>' + x[2] + '</small></button>').join('') + '</div>';
    if (S.edit) h += '<button class="vbtn main" id="b_new">' + icon('plus', 20) + (t === 'pre' ? '記一筆出發前的錢' : '記一筆') + '</button>';
    if (S.members.length < 2) h += '<button class="note amber" data-go="#/trips/' + id + '"><span>這趟只有你一個人。先到旅程頁加成員，才算得出分帳。沒有帳號的人也可以加。</span></button>';
    if (R.bad.length) h += '<div class="note amber sm"><span>' + R.bad.length + ' 筆沒算進去：' + esc(R.bad.map((e) => e.data.title).join('、')) + '。點開補上台幣金額或要分的人。</span></div>';
    const Q = await due(id); if (Q.R) Q.R.moved.forEach((m) => { h += '<button class="note amber" data-mv="' + m.id + '"><span><b>' + esc(m.was) + ' 已經付了，行程換成 ' + esc(m.now) + '</b><br>舊的取消了嗎？按這裡處理退款</span></button>'; }); h += t === 'pre' ? pre(S, u, Q.L) : t === 'trip' ? trip(S) : sum(S, all, Q.R, u);
    view.innerHTML = h + '</div>'; const q = (s, f) => view.querySelectorAll(s).forEach((b) => (b.onclick = () => f(b)));
    q('[data-t]', (b) => TH.go('#/budget/' + id + '/' + b.dataset.t)); q('[data-go]', (b) => TH.go(b.dataset.go)); q('[data-ope]', (b) => { const e = S.exps.find((x) => x.id === b.dataset.ope); (e.data.cat === 'deposit' ? depositForm : e.data.cat === 'repay' ? repayForm : payForm)(id, S, { doc: e, link: Q.L }); });
    q('[data-mv]', (b) => refund(id, S, Q.R.moved.find((m) => m.id === b.dataset.mv))); q('[data-rc]', (b) => { u.rc = u.rc === b.dataset.rc ? '' : b.dataset.rc; again(); }); q('#b_new', () => payForm(id, S, t === 'pre' ? { cat: 'other', cur: 'TWD', book: 'pre', link: Q.L } : { cat: 'food', cur: S.local, book: 'trip', link: Q.L }));
    q('[data-due]', (b) => { const x = u.due.find((y) => y.key === b.dataset.due); payForm(id, S, { due: x, title: x.name, amt: x.amt, cur: x.cur, cat: CATN[x.cat] ? x.cat : FROM[x.cat] || 'other', book: 'pre' }); });
    q('[data-rp]', (b) => { const [a, c, v, k] = b.dataset.rp.split('|'); repayForm(id, S, { from: a, to: c, twd: +v, book: k }); }); q('#b_dep', () => collect(id, S)); q('#b_pot', () => potForm(id, S)); q('#b_unit', () => units(id, S)); q('#b_csv', () => exportCsv(S, Q.R)); q('#b_more', () => { u.more.due = true; again(); });
  }
  const row = (S, e) => { const d = e.data, dep = d.cat === 'deposit', rp = d.cat === 'repay', n = Object.keys(X.shares(d, S.members.map((m) => m.id), 1)).length, sf = Object.keys(d.self || {}); return '<button class="cl" data-ope="' + e.id + '"' + (S.edit ? '' : ' disabled') + '><span class="bx">' + icon(dep ? 'wallet' : rp ? 'check' : CATI[d.cat] || 'receipt-text', 20) + '</span><span class="grow">' + esc(d.title) + '<small>' + esc(rp ? S.name(d.payer) + ' 給 ' + S.name(d.to) : dep ? S.name(d.payer) + ' 交' : S.name(d.payer) + (d.payer === FUND ? '付' : ' 先付') + '，' + n + ' 人分' + (sf.length ? '，' + sf.map(S.name).join('、') + ' 自己付' : '') + (Object.keys(d.shares || {}).length ? '，各付各的金額' : '')) + ((d.shots || []).length ? '，有收據' : '') + '</small></span><b>' + (d.cur && d.cur !== 'TWD' ? money(d.amt, d.cur) + '<small>' + ntd(d.twd) + '</small>' : nn(d.twd)) + '</b></button>'; };
  const list = (S, L) => { const by = {}; L.forEach((e) => (by[e.data.date || ''] = by[e.data.date || ''] || []).push(e)); return Object.keys(by).sort().reverse().map((k) => '<section><h2 class="sec">' + md(k) + '</h2><div class="vcard rows">' + by[k].map((e) => row(S, e)).join('') + '</div></section>').join(''); };
  const txs = (S, L, book) => L.map((t) => '<div class="txr"><span class="grow"><b>' + esc(S.name(t[0])) + '</b> 給 <b>' + esc(S.name(t[1])) + '</b></span><b class="v">' + nn(t[2]) + '</b>' + (S.edit ? '<button data-rp="' + [t[0], t[1], t[2], book].join('|') + '">轉好了</button>' : '') + '</div>').join('');

  function pre(S, u, dueL) {
    const R = S.R, mine = S.paid.filter((e) => X.book(e.data, S.trip.data.start) === 'pre'), spent = mine.some((e) => e.data.cat !== 'repay'); let h = '';
    h += '<div class="vcard pad"><h2>先把台幣結清</h2>' + (R.tx.pre.length ? '<p class="cap">機票、住宿、機場接送這些先付的錢。出發前轉好，旅途中就不用再算。</p>' + txs(S, R.tx.pre, 'pre') : '<p class="cap">' + (spent ? '出發前的錢都結清了。之後再加或改價格，這裡只會算差額。' : '還沒有帳。誰先付了機票或住宿，記下來就會算出要給誰多少。') + '</p>') + '</div>';
    u.due = dueL;
    if (u.due.length) { const all = u.more.due || u.due.length < 7; h += '<section><div class="btw"><h2 class="sec">還沒付的</h2><button class="lk" data-go="#/cost/' + S.id + '">看預估花費</button></div><div class="vcard rows">' + u.due.slice(0, all ? 99 : 5).map((x) => '<div class="cl"><span class="grow">' + esc(x.name) + '<small>' + (x.day ? 'Day ' + x.day + '，' : '') + (x.note ? esc(x.note) + '，' : '') + (x.st === 'none' ? '還沒有價格' : '約 ' + ntd(x.twd) + (x.cur !== 'TWD' ? '（' + money(x.amt, x.cur) + '）' : '')) + '</small></span>' + (S.edit ? '<button class="pd" data-due="' + esc(x.key) + '">付了</button>' : '') + '</div>').join('') + (all ? '' : '<button class="lk" id="b_more">再看 ' + (u.due.length - 5) + ' 項</button>') + '</div></section>'; }
    return h + list(S, mine);
  }
  function trip(S) {
    const R = S.R, f = R.fund, low = +S.trip.data.fundLow || 0, has = f.in > 0 || f.spent > 0, L = S.paid.filter((e) => X.book(e.data, S.trip.data.start) !== 'pre' && !(e.data.cat === 'repay')), warn = has && (f.amt.left < 0 || (low && f.amt.left < low)); let h = '<div class="vcard pad sumc">';
    if (has) h += '<div class="btw"><span class="cap">公款還剩</span>' + (S.edit ? '<button class="lk" id="b_pot">設定</button>' : '') + '</div><h1 class="serif' + (warn ? ' hot' : '') + '">' + (f.amt.left < 0 ? '−' : '') + money(Math.abs(f.amt.left), f.cur) + '</h1><div class="bgb"><i' + (warn ? ' class="over"' : '') + ' style="width:' + Math.max(0, Math.min(100, Math.round(f.amt.left / (f.amt.in || 1) * 100))) + '%"></i></div><p class="cap">收了 ' + nn(f.amt.in) + '，花掉 ' + nn(f.amt.spent) + '。錢在 ' + esc(S.name(R.keeper)) + ' 那裡</p>' + (warn ? '<p class="hot">' + (f.amt.left < 0 ? '公款不夠了，' + esc(S.name(R.keeper)) + ' 先墊。' : '剩不到 ' + nn(low) + '，') + '該再收一次</p>' : '');
    else h += '<h2>公款</h2><p class="cap">到當地大家先交一樣多，吃飯、門票從公款付。記帳時選「公款」就會自己扣。</p>';
    h += (S.edit ? '<button class="vbtn soft" id="b_dep" style="margin-top:12px">' + icon('wallet', 20) + (has ? '再收一次公款' : '收公款') + '</button>' : '') + '</div>';
    return h + (L.length ? list(S, L) : '<p class="cap mid">旅途中還沒有帳</p>');
  }
  function sum(S, all, Rc, u) {
    const R = S.R, f = R.fund, rp = S.paid.filter((e) => e.data.cat === 'repay'), un = S.trip.data.units || {}, any = S.paid.length; let h = '<div class="vcard pad"><h2>最後這樣轉</h2>';
    h += R.tx.all.length ? '<p class="cap">出發前、公款、旅途中代墊的全部合起來，次數最少。' + (f.left > 1 ? '公款剩的 ' + money(f.amt.left, f.cur) + ' 也算進去了，由 ' + esc(S.name(R.keeper)) + ' 退給大家。' : '') + '</p>' + txs(S, R.tx.all, 'all') : '<p class="cap">' + (any ? '大家都結清了，不用轉帳。' : '還沒有帳。') + '</p>';
    h += (S.edit && S.members.length > 2 ? '<button class="lk" id="b_unit">' + (Object.keys(un).length ? '改哪些人算在一起' : '夫妻、一家人算在一起') + '</button>' : '') + '</div>';
    h += '<section><h2 class="sec">每個人</h2><div class="vcard rows">' + S.members.map((m) => { const w = R.who[m.id], v = R.all[m.id]; return '<div class="cl"><span class="grow">' + esc(m.data.name) + (un[m.id] ? '<small>跟 ' + esc(S.name(un[m.id])) + ' 一起算</small>' : '') + '<small>' + ['這趟花了 ' + nn(w.share + w.self), w.paid && '先付 ' + nn(w.paid), w.self && '自己的 ' + nn(w.self), w.fund && '交公款 ' + nn(w.fund), w.sent && '轉出 ' + nn(w.sent), w.got && '收到 ' + nn(w.got)].filter(Boolean).join('，') + '</small></span><b class="' + (v > 0 ? 'good' : v < 0 ? 'hot' : '') + '">' + (v > 0 ? '收 ' + nn(v) : v < 0 ? '付 ' + nn(-v) : '結清') + '</b></div>'; }).join('') + '</div></section>';
    if (Rc && any) h += report(Rc, u);
    const C = {}; S.paid.forEach((e) => { const d = e.data; if (d.cat === 'deposit' || d.cat === 'repay') return; C[CATN[d.cat] ? d.cat : 'other'] = (C[CATN[d.cat] ? d.cat : 'other'] || 0) + (+d.twd || 0) + Object.values(d.self || {}).reduce((m, x) => m + (+x || 0), 0); });
    if (all && !Rc) h += '<section><h2 class="sec">錢花在哪裡</h2><div class="vcard rows">' + CATS.filter((c) => C[c[0]]).sort((a, b) => C[b[0]] - C[a[0]]).map((c) => '<div class="cl"><span class="bx">' + icon(c[2], 20) + '</span><span class="grow">' + c[1] + '</span><b>' + nn(C[c[0]]) + '</b></div>').join('') + '</div></section>';
    if (rp.length) h += '<section><h2 class="sec">已經轉的</h2><div class="vcard rows">' + rp.map((e) => row(S, e)).join('') + '</div></section>';
    return h + (any ? '<button class="vbtn soft" id="b_csv">' + icon('download', 20) + '匯出帳目</button>' : '') + '<p class="cap">分不完的零頭由被代墊的人進位。公款用收錢時換的匯率算。</p>';
  }

  /** 預估和實際：一類一列，點開看每一項 */
  function report(Rc, u) {
    const K = window.TH_COST, P = K.report(Rc), IC = { flight: 'plane', hotel: 'hotel', home: 'car', port: 'bus', long: 'train-front', city: 'navigation', ticket: 'ticket', food: 'utensils', other: 'wallet' }, dv = (e, a, st) => (st === 'none' ? '<em>' + (u.over ? '沒花' : '還沒付') + '</em>' : e == null ? '<em>沒預估到</em>' : Math.round(a - e) ? '<em class="' + (a > e ? 'hot' : 'good') + '">' + sg(Math.round(a - e)) + '</em>' : '<em>一樣</em>');
    return '<section><h2 class="sec">預估和實際</h2><div class="vcard rows rpt"><div class="rh"><span class="grow">全部 ' + Rc.n + ' 人，台幣</span><span>預估</span><span>實際</span></div>' + P.cats.map((c) => { const op = u.rc === c.cat, n = c.rows.filter((r) => r.st !== 'none').length; return '<div class="cg"><button class="rr" data-rc="' + c.cat + '" aria-expanded="' + op + '"><span class="grow"><b>' + icon(IC[c.cat], 18) + K.CATS[c.cat] + '</b><small>' + (n ? '' : '還沒付') + (n && c.open ? c.open + ' 項還沒付' : '') + '</small></span><span>' + nn(c.est) + '</span><span><b>' + (n ? nn(c.act) : '—') + '</b>' + (n && !c.open ? '<small>' + dv(c.est, c.act, c.rows[0].pool ? 'part' : 'paid') + '</small>' : '') + '</span></button>' + (op ? '<div class="ci">' + c.rows.map((r) => '<div class="rr"><span class="grow">' + esc(r.name) + '</span><span>' + (r.est == null ? '—' : nn(r.est)) + '</span><span><b>' + (r.st === 'none' ? '—' : nn(r.act)) + '</b><small>' + dv(r.est, r.act, r.st) + '</small></span></div>').join('') + '</div>' : '') + '</div>'; }).join('') + '<div class="rr tot"><span class="grow"><b>合計</b><small>' + (P.open ? P.open + ' 項還沒付' : '') + '</small></span><span>' + nn(P.est) + '</span><span><b>' + nn(P.act) + '</b></span></div></div>' + (Rc.noAmt.length ? '<p class="cap hot">' + Rc.noAmt.map((x) => esc(x.who + ' 自己付的「' + x.title + '」沒填金額')).join('；') + '，總額會偏低。</p>' : '') + '</section>';
  }

  /* ---------- 表單 ---------- */
  /** 訂了又換飯店：舊的那筆怎麼辦 */
  function refund(id, S, m) {
    const doc = S.paid.find((e) => e.id === m.id), d = doc.data, c = TH.sheet.open('<div class="v2 cost bkf"><h1 class="serif">' + esc(m.was) + '</h1><p class="cap">付了 ' + ntd(d.twd) + '，' + esc(S.name(d.payer)) + ' 付的。行程現在排的是 ' + esc(m.now) + '。</p><button class="vbtn main" id="m_all">全額退款了</button><label class="f"><span>有扣取消費，扣了多少台幣</span><input id="m_f" type="number" inputmode="decimal"></label><button class="vbtn soft" id="m_fee">只留取消費</button><button class="vbtn ghost" id="m_keep">沒取消，兩間都算</button></div>'), $ = (k) => c.querySelector('#m_' + k);
    const put = async (p, msg) => { await TH.docs.saveForm('expense', doc, Object.assign({}, d, p), { trip: id }); done(msg); }; $('all').onclick = () => drop(doc, '拿掉 ' + m.was + ' 的帳', true); $('keep').onclick = () => put({ ref: '', est: null, title: d.title + '（沒取消）' }, '兩間都會算');
    $('fee').onclick = () => { const a = parseFloat($('f').value); if (!(a > 0)) return TH.toast('填扣了多少'); if (a > d.twd) return TH.toast('比付的還多'); put({ title: '取消費：' + m.was, amt: a, cur: 'TWD', twd: a, twdManual: false, shares: {}, self: {}, ref: '', est: null }, '留下取消費 ' + ntd(a)); };
  }
  const curSel = (id, cur, L) => '<select id="' + id + '">' + [...new Set([L, 'TWD'].concat(CURS).filter(Boolean))].map((k) => '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + CUR_NAME[k] + '</option>').join('') + '</select>';
  const done = (msg) => { TH.sheet.close(); if (msg) TH.toast(msg); TH.render(); };
  const drop = async (doc, msg) => { const e = doc.data.est; if (e && /^plan:/.test(e.key) && e.key.slice(5) === doc.id) { const old = Object.assign({}, doc.data); await TH.docs.save('expense', Object.assign({}, old, { status: 'planned', title: e.name, amt: e.one, cur: e.cur, per: e.per, cat: e.cat, est: !!e.guess, shares: {}, self: {}, ref: '' }), { id: doc.id, trip: doc.trip }); done(); return TH.undo('刪掉這筆帳，回到還沒付', '', async () => { await TH.docs.save('expense', old, { id: doc.id, trip: doc.trip }); TH.render(); }); } await TH.docs.remove(doc.id); done(); TH.undo(msg || '已刪除', '', async () => { await TH.docs.restore(doc.id); TH.render(); }); };

  /** 記一筆。每個人選：要分／自己付／沒有 */
  function payForm(id, S, o) {
    const base = o.doc ? o.doc.data : {}, had = base.status === 'paid', hasPot = S.R.fund.in > 0, d = Object.assign({ title: o.title || '', amt: o.amt == null ? '' : Math.round(o.amt * 100) / 100, cur: o.cur || 'TWD', cat: o.cat || 'other', payer: hasPot && o.book === 'trip' ? FUND : (S.mine || {}).id || FUND, parts: S.members.map((m) => m.id), date: today(), shots: [], note: '', self: {}, shares: {} }, had ? base : {});
    if (!had && o.book === 'trip' && S.trip.data.start && today() < S.trip.data.start) d.date = S.trip.data.start;
    const links = !o.due && !d.ref && !(d.est && d.est.key) ? o.link || [] : []; const pickL = new Set(); let picked = false;
    let shots = (d.shots || []).slice(), item = Object.keys(d.shares || {}).length > 0, cat = d.cat, payer = d.payer; const st = {}; S.members.forEach((m) => (st[m.id] = (d.self || {})[m.id] != null ? 'self' : d.parts.includes(m.id) || (d.shares || {})[m.id] ? 'in' : 'out'));
    const chips = (k, L, v) => '<div class="vchips" id="' + k + '">' + L.map((x) => '<button type="button" data-v="' + x[0] + '" aria-pressed="' + (x[0] === v) + '">' + esc(x[1]) + '</button>').join('') + '</div>';
    const c = TH.sheet.open('<div class="v2 cost bkf"><h1 class="serif">' + (had ? '改這筆帳' : '記一筆') + '</h1><div class="grid2"><label class="f"><span>金額（這個人付的總共）</span><input id="e_a" type="number" inputmode="decimal" value="' + esc(d.amt) + '"></label><label class="f"><span>幣別</span>' + curSel('e_c', d.cur, S.local) + '</label></div>' +
      '<label class="f"><span>項目</span><input id="e_t" type="text" value="' + esc(d.title) + '" placeholder="例如 午餐、來回機票"></label>' + (links.length ? '<details class="lkp" id="e_l"><summary><span class="grow">對應預估的哪一項</span><b id="e_lh"></b></summary><div id="e_ls"></div></details>' : '') + '<div class="f"><span>誰付的</span>' + chips('e_p', S.members.map((m) => [m.id, m.data.name]).concat([[FUND, '公款']]), payer) + '</div>' +
      '<div class="f"><div class="btw"><span>誰要分</span><button type="button" class="lk" id="e_i"></button></div><div class="vcard rows" id="e_m"></div><p class="cap" id="e_h"></p></div><div class="f"><span>分類</span>' + chips('e_k', CATS.map((x) => [x[0], x[1]]), cat) + '</div>' +
      '<details' + (d.twdManual || shots.length || d.note ? ' open' : '') + '><summary>日期、實際台幣、收據、備註</summary><div class="grid2"><label class="f"><span>日期</span><input id="e_d" type="date" value="' + esc(d.date) + '"></label><label class="f"><span>實際台幣（刷卡金額）</span><input id="e_w" type="number" inputmode="decimal" value="' + esc(d.twdManual ? d.twd : '') + '"></label></div>' +
      '<label class="f"><span>算在哪一本</span><select id="e_b"><option value="">看日期（出發日以前算出發前）</option><option value="pre"' + (d.book === 'pre' ? ' selected' : '') + '>出發前</option><option value="trip"' + (d.book === 'trip' ? ' selected' : '') + '>旅途中</option></select></label><label class="f"><span>收據或訂單照片（最多 3 張）</span><input type="file" id="e_f" accept="image/*" multiple></label><div class="thumbs" id="e_th"></div><label class="f"><span>備註</span><input id="e_n" type="text" value="' + esc(d.note || '') + '" placeholder="訂位代號、哪張卡"></label></details>' +
      '<button class="vbtn main" id="e_s">' + (had ? '儲存' : '記帳') + '</button>' + (had ? '<button class="vbtn bad" id="e_x">刪除這筆</button>' : '') + '</div>'), $ = (k) => c.querySelector('#e_' + k), val = Object.assign({}, d.shares), own = Object.assign({}, d.self);
    const rate = (k) => (payer === FUND && S.R.fund.cur === k && S.R.fund.in ? S.R.fund.rate : S.fx[k] || 0), twd = () => { const w = parseFloat($('w').value); return w > 0 && !(payer === FUND && S.R.fund.in && S.R.fund.cur === $('c').value) ? w : Math.round((parseFloat($('a').value) || 0) * rate($('c').value)); };
    const read = () => c.querySelectorAll('[data-n]').forEach((i) => { const p = i.dataset.n; (i.dataset.k === 'self' ? own : val)[p] = i.value === '' ? '' : parseFloat(i.value) || 0; });
    const hint = () => {
      read(); const a = parseFloat($('a').value) || 0, L = S.members.filter((m) => st[m.id] === 'in').map((m) => m.id), cu = $('c').value, t = twd(), used = item ? L.reduce((m, p) => m + (+val[p] || 0), 0) : 0, open = item ? L.filter((p) => !(+val[p])) : L, rest = a - used; $('w').placeholder = a && rate(cu) ? '估 ' + nn(a * rate(cu)) : '';
      $('h').className = 'cap' + (rest < -0.5 ? ' hot' : ''); $('h').textContent = !a ? '' : rest < -0.5 ? '每個人加起來多了 ' + nn(-rest) : item ? (rest > 0.5 ? '還有 ' + nn(rest) + (open.length ? '，由沒填金額的 ' + open.length + ' 人均分' : '，由要分的人均分') : '剛好分完') : L.length ? '每人 ' + (cu === 'TWD' ? '' : money(a / L.length, cu) + '，約 ') + ntd(Math.ceil(t / L.length)) : '至少要有一個人分';
    };
    const draw = () => {
      $('i').textContent = item ? '改成平均分' : '每個人金額不一樣'; $('i').hidden = false;
      $('m').innerHTML = S.members.map((m) => { const s = st[m.id]; return '<div class="pm"><span class="grow">' + esc(m.data.name) + '</span><span class="sg3" role="group">' + [['in', '要分']].concat(payer === FUND ? [] : [['self', '自己付']], [['out', '沒有']]).map((x) => '<button type="button" data-m="' + m.id + '" data-s="' + x[0] + '" aria-pressed="' + (s === x[0]) + '">' + x[1] + '</button>').join('') + '</span>' + (s === 'self' ? '<label class="pa2">他自己付了多少台幣<input type="number" inputmode="decimal" data-k="self" data-n="' + m.id + '" value="' + esc(own[m.id] || '') + '" placeholder="可以不填"></label>' : item && s === 'in' ? '<label class="pa2">他的份（' + CUR_NAME[$('c').value] + '）<input type="number" inputmode="decimal" data-k="sh" data-n="' + m.id + '" value="' + esc(val[m.id] || '') + '" placeholder="不填就均分"></label>' : '') + '</div>'; }).join('');
      c.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { read(); st[b.dataset.m] = b.dataset.s; draw(); })); c.querySelectorAll('[data-n]').forEach((i) => (i.oninput = hint)); hint();
    };
    const pic = () => { $('th').innerHTML = shots.map((s, i) => '<img src="' + esc(/^priv:/.test(s) ? '' : TH.fileUrl(s)) + '" data-i="' + i + '" alt="收據，點一下移除">').join(''); /* 收據存成私人檔案，跟票券一樣要登入才拿得到（審查 A9） */ shots.forEach((s, i) => { if (/^priv:/.test(s)) TH.dd.file(o.doc, s).then((u) => { const im = c.querySelector('#e_th img[data-i="' + i + '"]'); if (im && shots[i] === s) im.src = u; }).catch(() => {}); }); c.querySelectorAll('#e_th img').forEach((im) => (im.onclick = () => { shots.splice(+im.dataset.i, 1); pic(); })); };
    const pick = (k, f) => $(k).querySelectorAll('button').forEach((b) => (b.onclick = () => { $(k).querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); f(b.dataset.v); }));
    pick('p', (v) => { read(); payer = v; if (v === FUND) S.members.forEach((m) => { if (st[m.id] === 'self') st[m.id] = 'out'; }); draw(); }); pick('k', (v) => { cat = v; }); $('i').onclick = () => { read(); item = !item; draw(); }; $('a').oninput = $('w').oninput = hint; $('c').onchange = () => { read(); draw(); }; draw(); pic(); if (links.length) {
      /* 只列同一類的，當天的排前面；名稱對得上就先勾好，可以勾好幾項（一次買兩段車票） */
      const kind = { transit: /^(long|port|city)$/, ticket: /^ticket$/, flight: /^flight$/, hotel: /^hotel$/, home: /^home$/, port: /^port$/, other: /^(other|ticket)$/, shop: /^other$/, food: /^$/ }, nrm = (x) => String(x || '').replace(/門票|體驗|車票|來回|回程|去程|[\s（）()＋、，]/g, ''), day = () => (S.trip.data.start && $('d').value ? Math.round((Date.parse($('d').value) - Date.parse(S.trip.data.start)) / 864e5) + 1 : 0);
      /* 同一天的，名稱或車種有兩個字一樣就算；別天的要整段名稱對得上。好幾項都像時，挑加起來最接近這次金額的 */
      const two = (a, b) => { for (let i = 0; i + 1 < a.length; i++) if (b.includes(a.slice(i, i + 2))) return true; return false; };
      const match = (t, L, dn) => {
        const H = L.filter((x) => { const n = nrm(x.name.split(' → ').pop()), m = nrm(x.note).replace(/\d.*$/, ''); return x.day === dn && dn ? two(t, n) || two(t, m) : n.length > 1 && (n.includes(t) || t.includes(n)); }), now = H.filter((x) => x.day === dn), C = now.length ? now.slice(0, 5) : H.slice(0, 1); if (C.length < 2) return C;
        const a = twd(); if (!a) return C.slice(0, 1); let best = null; for (let b = 1; b < 1 << C.length; b++) { const P = C.filter((_, i) => b & (1 << i)), d = Math.abs(P.reduce((m, x) => m + x.twd, 0) - a) + P.length; if (!best || d < best[0]) best = [d, P]; } return best[1];
      };
      const say = () => { const L = links.filter((x) => pickL.has(x.key)); $('lh').textContent = L.length ? (L.length > 1 ? L.length + ' 項，' : '') + '預估 ' + nn(L.reduce((m, x) => m + x.twd, 0)) : cat === 'food' ? '從每天餐飲扣' : cat === 'transit' ? '從市內交通扣' : '沒有對應'; };
      const drawL = () => { const re = kind[cat] || /./, dn = day(), L = links.filter((x) => re.test(x.cat)).sort((x, y) => (y.day === dn) - (x.day === dn) || x.day - y.day); if (!picked) { pickL.clear(); const t = nrm($('t').value); if (t.length > 1) { match(t, L, dn).forEach((x) => pickL.add(x.key)); } } else [...pickL].forEach((k) => { if (!L.some((x) => x.key === k)) pickL.delete(k); });
        $('ls').innerHTML = L.length ? '<div class="vcard rows">' + L.map((x) => '<button type="button" class="cl" role="checkbox" data-lk="' + esc(x.key) + '" aria-checked="' + pickL.has(x.key) + '"><span class="ck">' + icon('check', 16) + '</span><span class="grow">' + esc(x.name) + '<small>' + [x.day ? 'Day ' + x.day : '', x.note && esc(x.note), x.st === 'none' ? '沒有價格' : '約 ' + nn(x.twd)].filter(Boolean).join('，') + '</small></span></button>').join('') + '</div>' : '<p class="cap">這一類沒有還沒付的預估。</p>'; say(); $('ls').querySelectorAll('[data-lk]').forEach((b) => (b.onclick = () => { picked = true; const k = b.dataset.lk; if (pickL.has(k)) pickL.delete(k); else pickL.add(k); b.setAttribute('aria-checked', pickL.has(k)); say(); })); };
      ['t', 'a', 'w'].forEach((k) => $(k).addEventListener('input', drawL)); $('d').addEventListener('change', drawL); $('k').addEventListener('click', drawL); drawL();
    } if (!had && !d.amt) setTimeout(() => $('a') && $('a').focus(), 250);
    $('f').onchange = async (ev) => { for (const f of [...ev.target.files]) { if (shots.length >= 3) { TH.toast('最多 3 張'); break; } shots.push(await TH.shrinkImage(f, 1400)); } ev.target.value = ''; pic(); };
    if ($('x')) $('x').onclick = () => drop(o.doc, '已刪除 ' + d.title);
    $('s').onclick = async () => {
      read(); const amt = parseFloat($('a').value), title = $('t').value.trim() || CATN[cat], cur = $('c').value, L = S.members.filter((m) => st[m.id] === 'in').map((m) => m.id), t = twd(), shares = {}, self = {};
      if (!(amt > 0)) return TH.toast('填金額'); if (!L.length) return TH.toast('至少要有一個人分'); if (!t) return TH.toast('查不到匯率，請在下面填實際台幣');
      if (item) { let u = 0; L.forEach((p) => { if (+val[p] > 0) { shares[p] = +val[p]; u += +val[p]; } }); if (u - amt > 0.5) return TH.toast('每個人加起來超過總額'); }
      S.members.forEach((m) => { if (st[m.id] === 'self') self[m.id] = +own[m.id] || 0; }); const open = item ? L.filter((p) => !shares[p]) : L; const LK = links.filter((x) => pickL.has(x.key)); if (LK.length === 1) o.due = LK[0]; const many = LK.length > 1; const plan = o.due && /^plan:/.test(o.due.key) ? o.due.key.slice(5) : '', to = plan ? await TH.docs.get(plan) : o.doc, keep = plan ? (to || {}).data : base;
      await TH.docs.saveForm('expense', to, Object.assign({}, keep, { title, amt, cur, twd: t, twdManual: parseFloat($('w').value) > 0, rate: rate(cur), payer, parts: open.length ? open : L, shares, self, date: $('d').value, cat, book: $('b').value, shots, note: $('n').value.trim(), status: 'paid', est: many ? { key: LK[0].key, keys: LK.map((x) => x.key), name: LK.map((x) => x.name).join('、'), twd: Math.round(LK.reduce((m, x) => m + x.twd, 0)), cat: LK[0].cat, cur: 'TWD', per: 'group' } : o.due ? Object.assign(estOf(o.due), plan && keep && keep.est === true ? { guess: true } : {}) : base.est && base.est.key ? base.est : null, ref: base.ref || (many ? LK[0].key : o.due && !plan ? o.due.key : ''), per: 'group' }), plan ? { id: plan, trip: id } : { trip: id });
      done('記好了，' + ntd(t));
    };
  }

  /** 收公款：一次記全部人，金額一樣；有人不一樣再點那筆改 */
  function collect(id, S) {
    const n = new Set(S.paid.filter((e) => e.data.cat === 'deposit').map((e) => e.data.title)).size + 1, on = {}, cur = S.R.fund.in ? S.R.fund.cur : S.local; S.members.forEach((m) => (on[m.id] = true));
    const c = TH.sheet.open('<div class="v2 cost bkf"><h1 class="serif">收公款</h1><div class="grid2"><label class="f"><span>每人交多少</span><input id="d_a" type="number" inputmode="decimal"></label><label class="f"><span>幣別</span>' + curSel('d_c', cur, S.local) + '</label></div><div class="f"><span>誰交了</span><div class="vchips">' + S.members.map((m) => '<button type="button" data-w="' + m.id + '" aria-pressed="true">' + esc(m.data.name) + '</button>').join('') + '</div></div><label class="f"><span>錢放在誰那裡</span><select id="d_k">' + S.members.map((m) => '<option value="' + m.id + '"' + (m.id === S.keeper ? ' selected' : '') + '>' + esc(m.data.name) + '</option>').join('') + '</select></label><label class="f"><span>每人換了多少台幣（照換錢的收據，不知道就空著）</span><input id="d_w" type="number" inputmode="decimal"></label><p class="cap" id="d_h"></p><button class="vbtn main" id="d_s">收好了</button></div>'), $ = (k) => c.querySelector('#d_' + k);
    const h = () => { const a = parseFloat($('a').value) || 0, cu = $('c').value, k = Object.values(on).filter(Boolean).length; $('w').placeholder = a && S.fx[cu] ? '估 ' + nn(a * S.fx[cu]) : ''; $('h').textContent = a ? k + ' 人共 ' + money(a * k, cu) : ''; }; $('a').oninput = h; $('c').onchange = h; c.querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => { on[b.dataset.w] = !on[b.dataset.w]; b.setAttribute('aria-pressed', on[b.dataset.w]); h(); }));
    $('s').onclick = async () => { const a = parseFloat($('a').value), cu = $('c').value, w = parseFloat($('w').value), L = S.members.filter((m) => on[m.id]), t = w > 0 ? w : Math.round(a * (S.fx[cu] || 0)); if (!(a > 0)) return TH.toast('填金額'); if (!L.length) return TH.toast('選誰交了'); if (!t) return TH.toast('查不到匯率，請填換了多少台幣'); $('s').disabled = true; if ($('k').value !== S.trip.data.fundKeeper) await TH.docs.patch(id, { fundKeeper: $('k').value }); for (const m of L) await TH.docs.save('expense', { title: '第 ' + n + ' 次公款', cat: 'deposit', amt: a, cur: cu, twd: t, twdManual: w > 0, payer: m.id, parts: [], date: today(), note: '', status: 'paid', per: 'group' }, { trip: id }); done('收了 ' + L.length + ' 人，共 ' + money(a * L.length, cu)); };
  }
  function depositForm(id, S, o) {
    const d = o.doc.data, c = TH.sheet.open('<div class="v2 cost bkf"><h1 class="serif">' + esc(S.name(d.payer)) + ' 交的公款</h1><div class="grid2"><label class="f"><span>金額</span><input id="d_a" type="number" inputmode="decimal" value="' + esc(d.amt) + '"></label><label class="f"><span>幣別</span>' + curSel('d_c', d.cur, S.local) + '</label></div><label class="f"><span>換了多少台幣</span><input id="d_w" type="number" inputmode="decimal" value="' + esc(d.twd) + '"></label><button class="vbtn main" id="d_s">儲存</button><button class="vbtn bad" id="d_x">刪除這筆</button></div>'), $ = (k) => c.querySelector('#d_' + k);
    $('a').oninput = () => { const a = parseFloat($('a').value); if (a > 0 && d.amt) $('w').value = Math.round(a * d.twd / d.amt); }; $('x').onclick = () => drop(o.doc); $('s').onclick = async () => { const a = parseFloat($('a').value), w = parseFloat($('w').value); if (!(a > 0) || !(w > 0)) return TH.toast('填金額'); await TH.docs.patch(o.doc.id, { amt: a, cur: $('c').value, twd: w, twdManual: true }); done('已儲存'); };
  }
  function potForm(id, S) {
    const c = TH.sheet.open('<div class="v2 cost bkf"><h1 class="serif">公款設定</h1><label class="f"><span>錢放在誰那裡</span><select id="d_k">' + S.members.map((m) => '<option value="' + m.id + '"' + (m.id === S.keeper ? ' selected' : '') + '>' + esc(m.data.name) + '</option>').join('') + '</select></label><label class="f"><span>剩多少要提醒（' + CUR_NAME[S.R.fund.cur] + '）</span><input id="d_l" type="number" inputmode="decimal" value="' + (+S.trip.data.fundLow || '') + '"></label><button class="vbtn main" id="d_s">儲存</button></div>');
    c.querySelector('#d_s').onclick = async () => { await TH.docs.patch(id, { fundKeeper: c.querySelector('#d_k').value, fundLow: parseFloat(c.querySelector('#d_l').value) || 0 }); done('已儲存'); };
  }
  /** 記「已經轉了」，這樣之後改價格只會算差額 */
  function repayForm(id, S, o) {
    const d = o.doc ? o.doc.data : { payer: o.from, to: o.to, twd: o.twd, book: o.book, date: today() }, c = TH.sheet.open('<div class="v2 cost bkf"><h1 class="serif">' + esc(S.name(d.payer)) + ' 給 ' + esc(S.name(d.to)) + '</h1><label class="f"><span>轉了多少台幣</span><input id="r_a" type="number" inputmode="decimal" value="' + esc(d.twd) + '"></label><button class="vbtn main" id="r_s">' + (o.doc ? '儲存' : '轉好了') + '</button>' + (o.doc ? '<button class="vbtn bad" id="r_x">刪除這筆</button>' : '<p class="cap">只是記錄，App 不會真的轉錢。</p>') + '</div>');
    if (o.doc) c.querySelector('#r_x').onclick = () => drop(o.doc); c.querySelector('#r_s').onclick = async () => { const a = parseFloat(c.querySelector('#r_a').value); if (!(a > 0)) return TH.toast('填金額'); await TH.docs.saveForm('expense', o.doc, Object.assign({}, d, { title: '轉帳', cat: 'repay', twd: a, amt: a, cur: 'TWD', parts: [], status: 'paid', per: 'group' }), { trip: id }); done('記好了'); };
  }
  function units(id, S) {
    const un = S.trip.data.units || {}, c = TH.sheet.open('<div class="v2 cost bkf"><h1 class="serif">誰算在一起</h1><p class="cap">算在一起的人之間不用轉帳，只跟其他人結一次。每個人花了多少還是分開看得到。</p>' + S.members.map((m) => '<label class="f"><span>' + esc(m.data.name) + '</span><select data-u="' + m.id + '"><option value="">自己算</option>' + S.members.filter((x) => x.id !== m.id).map((x) => '<option value="' + x.id + '"' + (un[m.id] === x.id ? ' selected' : '') + '>跟 ' + esc(x.data.name) + ' 一起</option>').join('') + '</select></label>').join('') + '<button class="vbtn main" id="u_s">儲存</button></div>');
    c.querySelector('#u_s').onclick = async () => { const o = {}; c.querySelectorAll('[data-u]').forEach((s) => { if (s.value) o[s.dataset.u] = s.value; }); const bad = Object.keys(o).find((k) => o[o[k]]); if (bad) return TH.toast('「' + S.name(o[bad]) + '」要選自己算，其他人再跟他一起'); await TH.docs.patch(id, { units: o }); done('已儲存'); };
  }

  /* 匯出帳目（CSV，Excel、Google 試算表、Numbers 都能開） */
  async function exportCsv(S, Rc) {
    const R = S.R, M = S.members, name = S.name, q = (v) => { let s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s) && isNaN(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }, B = { pre: '出發前', trip: '旅途中', fund: '公款' }, rows = [['日期', '哪一本', '項目', '分類', '幣別', '金額', '台幣', '誰付的'].concat(M.map((m) => m.data.name + ' 的份'), ['自己付自己的', '備註'])];
    S.paid.slice().reverse().forEach((e) => { const d = e.data, x = d.cat === 'deposit' || d.cat === 'repay', sh = x ? {} : X.shares(d, M.map((m) => m.id), +d.twd || 0); rows.push([d.date, B[X.book(d, S.trip.data.start)], d.title, d.cat === 'deposit' ? '交公款' : d.cat === 'repay' ? '轉帳給 ' + name(d.to) : CATN[d.cat] || '其他', d.cur, d.amt, Math.round(d.twd || 0), name(d.payer)].concat(M.map((m) => (sh[m.id] ? Math.round(sh[m.id]) : '')), [Object.keys(d.self || {}).map((p) => name(p) + ' ' + d.self[p]).join('、'), d.note || ''])); });
    rows.push([], ['每個人', '這趟花了', '先付', '自己的', '交公款', '轉出', '收到', '要收（負數是要付）']); M.forEach((m) => { const w = R.who[m.id]; rows.push([m.data.name, Math.round(w.share + w.self), Math.round(w.paid), w.self, w.fund, w.sent, w.got, R.all[m.id]]); });
    if (Rc) { const K = window.TH_COST, P = K.report(Rc); rows.push([], ['預估和實際', '分類', '預估', '實際', '差', '狀況']); P.cats.forEach((c) => c.rows.forEach((r) => rows.push([r.name, K.CATS[c.cat], r.est == null ? '' : Math.round(r.est), r.st === 'none' ? '' : Math.round(r.act), r.st === 'none' || r.est == null ? '' : Math.round(r.act - r.est), r.st === 'none' ? '還沒付' : r.est == null ? '沒預估到' : r.pool ? '陸續付' : '已付']))); rows.push(['合計', '', Math.round(P.est), Math.round(P.act), '', P.open ? P.open + ' 項還沒付' : '']); }
    rows.push([], ['要怎麼轉']); R.tx.all.forEach((t) => rows.push([name(t[0]) + ' 給 ' + name(t[1]), t[2]])); if (R.fund.in) rows.push(['公款剩下', Math.round(R.fund.amt.left), CUR_NAME[R.fund.cur]]);
    const csv = '\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n'), fname = (S.trip.data.name || '旅程').replace(/[\\/:*?"<>|#&']/g, ' ').trim() + ' 帳目.csv', file = new File([csv], fname, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: fname }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = fname; document.body.appendChild(a); a.click(); a.remove();
  }

  TH.register({ id: 'budget', title: '記帳', tab: null, render });
  /** 今天頁直接記一筆 */
  async function quick(id) { const S = await load(id); if (S.trip) payForm(id, S, { cur: S.local, cat: 'food', book: 'trip', link: (await due(id)).L }); }
  TH.budget = { load, exportCsv, quick, rates };
})();
