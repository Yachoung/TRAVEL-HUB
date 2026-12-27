/* 航班時間：還沒填也能排，先用一般的時間；填了再檢查第一天和最後一天（使用者 2026-12-27）。純規則，不碰畫面。
 * trip.flight = { in: '14:30' 第一天抵達, out: '18:00' 最後一天起飛, inNo, outNo } */
(function (root) {
  'use strict';
  const NIGHT = 1320, OUT = 90, BACK = 180, FREE = [840, 780];   // 出關到市區 90 分；起飛前 180 分離開市區；沒填時第一天 14:00 開始、最後一天 13:00 結束
  const M = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const T = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  const abroad = (d) => !!(d.country && !/台灣|臺灣/.test(d.country));
  /** 第一天幾點可以開始、最後一天幾點要離開市區。國內沒填就回 null */
  function edges(d) {
    const f = d.flight || {}, a = M(f.in), b = M(f.out), far = abroad(d);
    return { start: a != null ? Math.min(a + OUT, 1410) : far ? FREE[0] : null, end: b != null ? Math.max(b - BACK, 0) : far ? FREE[1] : null, setIn: a != null, setOut: b != null };
  }
  /** x：{ d, n, first:{rows:[{id,name,arrive,leave,hub}]}, last:{rows, }, past } → 要提醒的 */
  function check(x) {
    const out = [], d = x.d, f = d.flight || {}, e = edges(d); if (x.past) return out;
    const hub = (r) => r && r.rows.some((q) => q.hub), rows = (r) => (r ? r.rows.filter((q) => !q.hub) : []);
    if (e.setIn && !hub(x.first)) rows(x.first).filter((q) => q.arrive < e.start - 5).slice(0, 1).forEach((q) => out.push({ day: 1, level: '錯誤', title: '第一天飛機還沒到', stop: q.name, id: q.id, detail: '排 ' + T(q.arrive) + '，飛機 ' + f.in + ' 才到，出關進市區大約 ' + T(e.start) }));
    if (e.setIn && !hub(x.first)) { const late = rows(x.first).filter((q) => q.leave > NIGHT); if (late.length) out.push({ day: 1, level: '錯誤', title: '第一天排太滿', stop: late.map((q) => q.name).join('、'), id: late[0].id, ids: late.map((q) => q.id), detail: '進市區大約 ' + T(e.start) + '，會玩到超過晚上 10 點' }); }
    if (e.setOut && !hub(x.last)) { const late = rows(x.last).filter((q) => q.leave > e.end + 5); if (late.length) out.push({ day: x.n, level: '錯誤', title: '會趕不上飛機', stop: late.map((q) => q.name).join('、'), id: late[0].id, ids: late.map((q) => q.id), detail: '飛機 ' + f.out + ' 起飛，最晚 ' + T(e.end) + ' 要離開市區' }); }
    if (abroad(d) && ((!e.setIn && !hub(x.first) && rows(x.first).length) || (!e.setOut && !hub(x.last) && rows(x.last).length))) {
      if (!e.setIn && !hub(x.first)) out.push({ day: 1, level: '提醒', title: '還沒填航班時間', detail: '先當成下午 2 點開始玩。填了會再檢查一次' });
      if (!e.setOut && !hub(x.last)) out.push({ day: x.n, level: '提醒', title: '還沒填航班時間', detail: '先當成下午 1 點前要離開。填了會再檢查一次' });
    }
    return out;
  }
  const api = { edges, check, abroad, OUT, BACK, M, T };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_FLIGHT = api;
})(this);
