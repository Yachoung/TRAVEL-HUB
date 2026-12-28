/* 拆帳規則（使用者 2026-12-28）：出發前代墊、公款、旅途中代墊分三本帳，各自算得出來，最後合起來結一次。純計算。
 * expense.data（status='paid'）：
 *   cat 'deposit' 存入公款：payer、amt、cur、twd
 *   cat 'repay'   已經轉帳：payer → to、twd、book:'pre'|'all'
 *   其他          payer（成員或 'fund'）、amt、cur、twd、parts 要分的人、shares {人: 原幣金額} 各點各的（剩下的由 parts 均分）、self {人: 台幣} 自己付自己的，不進分帳
 *   book 'pre'|'trip'：沒寫就看日期，出發日以前是 pre
 * 零頭進位由被代墊的人負擔，付錢的人不吃虧。 */
(function (root) {
  'use strict';
  const FUND = 'fund', num = (x) => +x || 0, add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
  const book = (d, start) => (d.cat === 'deposit' || d.payer === FUND ? 'fund' : d.cat === 'repay' ? (d.book === 'pre' ? 'pre' : 'trip') : d.book || (!start || !d.date || d.date < start ? 'pre' : 'trip'));
  /** 公款用當初換錢的匯率算，不用每天的匯率，剩多少才會跟皮夾裡的一樣 */
  function pot(paid) {
    const by = {}; let twd = 0; paid.forEach((e) => { const d = e.data; if (d.cat !== 'deposit' || !num(d.twd)) return; const b = (by[d.cur] = by[d.cur] || { amt: 0, twd: 0 }); b.amt += num(d.amt); b.twd += num(d.twd); twd += num(d.twd); });
    const main = Object.keys(by).sort((a, b) => by[b].twd - by[a].twd)[0] || ''; return { by, main, twd, rate: (c) => (by[c] && by[c].amt ? by[c].twd / by[c].amt : 0) };
  }
  /** 一筆帳每個人該出多少（台幣，還沒進位） */
  function shares(d, ids, twd) {
    const out = {}, r = num(d.amt) ? twd / num(d.amt) : 0, sh = d.shares || {}; let rest = twd;
    Object.keys(sh).forEach((p) => { if (ids.includes(p) && num(sh[p]) > 0) { add(out, p, num(sh[p]) * r); rest -= num(sh[p]) * r; } });
    let parts = (d.parts || []).filter((p) => ids.includes(p)); if (!parts.length) parts = Object.keys(out); if (rest > 0.5 && parts.length) parts.forEach((p) => add(out, p, rest / parts.length)); return out;
  }
  function pay(bal) {   // 最少次轉帳
    const pos = [], neg = [], tx = []; Object.keys(bal).forEach((k) => { if (bal[k] > 0) pos.push([k, bal[k]]); else if (bal[k] < 0) neg.push([k, -bal[k]]); }); pos.sort((a, b) => b[1] - a[1]); neg.sort((a, b) => b[1] - a[1]);
    let i = 0, j = 0; while (i < neg.length && j < pos.length) { const v = Math.min(neg[i][1], pos[j][1]); if (v > 0) tx.push([neg[i][0], pos[j][0], v]); neg[i][1] -= v; pos[j][1] -= v; if (!neg[i][1]) i++; if (!pos[j][1]) j++; } return tx;
  }
  /** units：{人: 跟誰一起算}，一家人之間不用轉帳 */
  const group = (bal, units) => { const out = {}; Object.keys(bal).forEach((k) => { const h = units && units[k]; add(out, h && h in bal ? h : k, bal[k]); }); return out; };
  /** o：{ paid, ids, keeper 公款保管人, start 出發日, units } */
  function calc(o) {
    const ids = o.ids, zero = () => Object.fromEntries(ids.map((i) => [i, 0])), P = pot(o.paid), bal = { pre: zero(), trip: zero(), fund: zero() }, who = {}, sum = { pre: 0, trip: 0, fund: 0, self: 0 }, bad = [];
    ids.forEach((i) => (who[i] = { fund: 0, paid: 0, self: 0, share: 0, sent: 0, got: 0 }));
    o.paid.forEach((e) => {
      const d = e.data; let t = Math.round(num(d.twd)); const b = book(d, o.start);
      if (d.cat === 'deposit') { if (d.payer in who && t) { bal.fund[d.payer] += t; who[d.payer].fund += t; } return; }
      if (d.cat === 'repay') { if (d.payer in who && d.to in who) { bal[b][d.payer] += t; bal[b][d.to] -= t; who[d.payer].sent += t; who[d.to].got += t; } return; }
      Object.keys(d.self || {}).forEach((p) => { if (p in who) { const v = num(d.self[p]); who[p].self += v; sum.self += v; } });
      if (d.payer === FUND && P.rate(d.cur)) t = num(d.amt) * P.rate(d.cur);
      if (!t) { if (num(d.amt)) bad.push(e); return; }
      const S = shares(d, ids, t), L = Object.keys(S); if (!L.length || (d.payer !== FUND && !(d.payer in who))) { bad.push(e); return; } sum[b] += t;
      if (d.payer === FUND) { L.forEach((p) => { bal.fund[p] -= S[p]; who[p].share += S[p]; }); return; }
      let up = 0; L.forEach((p) => { if (p === d.payer) return; const v = Math.ceil(S[p] - 1e-6); up += v; bal[b][p] -= v; who[p].share += v; }); bal[b][d.payer] += up; who[d.payer].paid += t; who[d.payer].share += t - up;
    });
    const left = P.twd - sum.fund, k = ids.includes(o.keeper) ? o.keeper : ids[0], all = zero();
    if (k) bal.fund[k] -= left;                                   // 剩下的錢在保管人手上；負數＝保管人先墊了
    ids.forEach((i) => (all[i] = Math.round(bal.pre[i] + bal.trip[i] + bal.fund[i]))); const off = ids.reduce((m, i) => m + all[i], 0); if (k) all[k] -= off;   // 小數的零頭不會讓總數對不起來
    const r = P.rate(P.main);
    return { bal, all, who, sum, bad, fund: { in: P.twd, spent: sum.fund, left, cur: P.main || 'TWD', rate: r || 1, amt: { in: r ? P.twd / r : 0, spent: r ? sum.fund / r : sum.fund, left: r ? left / r : left } }, tx: { pre: pay(group(bal.pre, o.units)), all: pay(group(all, o.units)) }, keeper: k };
  }
  const api = { FUND, book, shares, pot, calc };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_SPLIT = api;
})(typeof window !== 'undefined' ? window : globalThis);
