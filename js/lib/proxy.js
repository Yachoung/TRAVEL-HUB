/* 代購規則（使用者 2026-12-29）：沒去的人請我們買，記誰要、幾個，買到後算要跟他收多少。純計算，node 可測。
 * souvenir.data：wants [{n 誰, q 幾個}]（只放別人）、own 自己要幾個、qty 全部幾個（給手帳、手冊用，文字）、
 *   buy {unit 實際單價, cur, rate 當時匯率, twd 這項實際刷了多少台幣（可不填）, payer 誰先付, got {誰: 買到幾個}, own 自己買到幾個}、recv {誰: 收到錢的時間}
 * 代購的錢不進旅程分帳：那是別人的東西，不能讓同行的人一起分攤。零頭由請人代買的人進位。 */
(function (root) {
  'use strict';
  const int = (x) => Math.max(0, Math.min(999, Math.floor(+String(x == null ? '' : x).replace(/[^\d.]/g, '')) || 0)), nm = (s) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 20);
  /** 同一個人合成一筆、拿掉空的 */
  function clean(L) { const o = []; (L || []).forEach((w) => { const n = nm(w && w.n), q = int(w && w.q); if (!n || !q) return; const h = o.find((x) => x.n === n); if (h) h.q = Math.min(999, h.q + q); else o.push({ n, q }); }); return o; }
  const others = (d) => clean(d.wants), isProxy = (d) => others(d).length > 0;
  /** 自己要幾個：有代購才看 own；沒代購的照舊看 qty */
  const own = (d) => (isProxy(d) ? int(d.own) : int(d.qty));
  /** 表單 → 要存的欄位。沒有代購時 qty 照使用者打的字 */
  function fields(wants, mine) { const w = clean(wants), m = int(mine); return w.length ? { wants: w, own: m, qty: String(w.reduce((s, x) => s + x.q, m)) } : { wants: [], own: 0, qty: String(mine == null ? '' : mine).trim() }; }
  /** 清單裡已經有同一項：把新的人和數量加進去。原本沒寫數量的當作自己要 1 個 */
  function merge(d, wants, mine) { const base = isProxy(d) ? int(d.own) : int(d.qty) || 1; return fields((d.wants || []).concat(wants || []), base + int(mine)); }
  /** 一項裡某個人買到幾個；還沒填就當全部買到 */
  const gotOf = (d, n, q) => { const g = d.buy && d.buy.got; return g && g[n] != null ? int(g[n]) : q; };
  /** 這一項一個多少台幣。est＝還沒買，用標價估。回傳 null＝還不知道 */
  function each(d, fx, est) {
    const b = d.buy || {}; if (!est && +b.twd > 0) { const n = others(d).reduce((s, w) => s + gotOf(d, w.n, w.q), b.own != null ? int(b.own) : own(d)); return n ? +b.twd / n : null; }
    const u = est ? d.cost && d.cost.amt : b.unit, c = est ? d.cost && d.cost.cur : b.cur, r = (!est && +b.rate) || (c === 'TWD' ? 1 : fx && fx[c]) || 0; return +u > 0 && r ? +u * r : null;
  }
  /** docs＝[{id, data}]。回傳每個人：rows、sum 買到的、due 還沒收的、est 還沒買的估計、todo 還沒買幾項、miss 沒填價格幾項、to {先付的人: 還沒收的錢} */
  function settle(docs, fx) {
    const by = {};
    docs.forEach((x) => others(x.data).forEach((w) => {
      const d = x.data, p = (by[w.n] = by[w.n] || { n: w.n, rows: [], sum: 0, due: 0, est: 0, todo: 0, miss: 0, to: {} }), r = { id: x.id, name: d.name, want: w.q, got: 0, twd: null, recv: 0 };
      if (!d.bought) { r.st = 'todo'; p.todo++; const e = each(d, fx, true); if (e) { r.twd = Math.ceil(e * w.q - 1e-6); p.est += r.twd; } }
      else {
        r.got = gotOf(d, w.n, w.q); r.payer = (d.buy && d.buy.payer) || ''; r.recv = (d.recv && d.recv[w.n]) || 0; const e = each(d, fx);
        if (!r.got) r.st = 'none'; else if (e == null) { r.st = 'miss'; p.miss++; } else { r.st = r.got < w.q ? 'short' : 'ok'; r.twd = Math.ceil(e * r.got - 1e-6); p.sum += r.twd; if (!r.recv) { p.due += r.twd; p.to[r.payer] = (p.to[r.payer] || 0) + r.twd; } }
      }
      p.rows.push(r);
    }));
    return Object.values(by).sort((a, b) => b.due - a.due || a.n.localeCompare(b.n));
  }
  const nt = (n) => 'NT$' + Math.round(n).toLocaleString('en-US');
  /** 傳給對方的字。還沒買＝請他確認；買好＝告訴他多少錢 */
  function text(p, trip) {
    const L = p.rows.filter((r) => r.st !== 'todo'), T = p.rows.filter((r) => r.st === 'todo'), o = [];
    if (L.length) { o.push('【代購買好了】' + (trip || '')); L.forEach((r) => o.push('・' + r.name + (r.st === 'none' ? '　沒買到' : ' ×' + r.got + (r.st === 'short' ? '（只買到 ' + r.got + ' 個）' : '') + (r.twd != null ? '　' + nt(r.twd) : '　價格還沒算') + (r.recv ? '（已收）' : '')))); if (p.due) o.push('請給我 ' + nt(p.due)); else if (p.sum) o.push('都收到了，謝謝'); }
    if (T.length) { if (L.length) o.push(''); o.push((L.length ? '還沒買的：' : '【代購清單確認】' + (trip || ''))); T.forEach((r) => o.push('・' + r.name + ' ×' + r.want + (r.twd != null ? '　約 ' + nt(r.twd) : ''))); if (p.est) o.push('估計約 ' + nt(p.est) + '，實際以買到的價格為準'); if (!L.length) o.push('數量對嗎？還要加什麼跟我說'); }
    return o.join('\n');
  }
  const api = { int, nm, clean, others, isProxy, own, fields, merge, gotOf, each, settle, text };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_PROXY = api;
})(typeof window !== 'undefined' ? window : globalThis);
