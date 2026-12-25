/* 整趟檢查：每天接不接得起來（規則書 P13～P16，使用者 12/25）。不碰畫面，也不用排程程式的計算結果判斷對錯。
 * 輸入 {n, bases:[{name,from,to,why}], days:[{day, start, end, swap, last, home, out, back:{min,set}|null, rows:[…]}]}
 *  row：{id, name, kind:'sight|food|shop|hotel|move', lat, lng, arrive, leave, eta, plane, bagOk, leg:{min, set}|null}，時間是分鐘
 * 輸出 [{day, level, title, stop, detail, id}] */
(function (root) {
  'use strict';
  const FAR_KM = 60, NEAR_KM = 20, GAP = 60, SEE_MIN = 210, EARLY = 16 * 60;
  const ok = (p) => !!p && p.lat != null && p.lat !== '' && isFinite(p.lat);
  const km = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  const hm = (n) => { n = Math.round(n); return n >= 60 ? Math.floor(n / 60) + ' 小時' + (n % 60 ? ' ' + (n % 60) + ' 分' : '') : n + ' 分'; };
  const T = (n) => String(Math.floor(n / 60) % 24).padStart(2, '0') + ':' + String(Math.round(n) % 60).padStart(2, '0');
  const play = (r) => /sight|food|shop/.test(r.kind);

  function run(trip) {
    const out = [], n = trip.n, bases = trip.bases || [], none = trip.days.every((d) => !d.start && !d.end);
    const add = (day, level, title, stop, detail, id) => out.push({ day, level, title, stop: stop || '', detail, id: id || '' });
    let before = null;
    trip.days.forEach((d) => {
      const R = d.rows, L = R[R.length - 1];
      /* P13 頭尾接得起來 */
      const night = L && (L.kind === 'move' || L.plane);   // 過夜班機、夜車
      if (d.day < n && !d.end && !night && (!none || d.day === 1)) add(d.day, '錯誤', '沒有設定住宿', '', none ? '整趟都還沒有住宿，每天的出發點和步數都不準' : '第 ' + d.day + ' 天晚上不知道住哪，隔天的出發點也會不對');
      if (before && before.end && d.start && before.end.name !== d.start.name) add(d.day, '錯誤', '跟前一天接不起來', '', '前一晚住 ' + before.end.name + '，今天卻從 ' + d.start.name + ' 出發');
      if (bases.filter((b) => d.day >= b.from && d.day <= b.to).length > 1) add(d.day, '錯誤', '同一晚有兩間住宿', '', bases.filter((b) => d.day >= b.from && d.day <= b.to).map((b) => b.name).join('、'));
      let at = d.start;
      R.forEach((r) => { if (ok(at) && ok(r) && !(r.leg && r.leg.set) && km(at, r) > FAR_KM) add(d.day, '錯誤', '沒寫怎麼過去', r.name, '離上一個地方約 ' + Math.round(km(at, r)) + ' 公里，要寫搭什麼車、幾點', r.id); if (ok(r)) at = r; });
      if (d.end && ok(at) && ok(d.end) && L && !(d.back && d.back.set) && km(at, d.end) > FAR_KM) add(d.day, '錯誤', '沒寫怎麼回住宿', L.name, '離 ' + d.end.name + ' 約 ' + Math.round(km(at, d.end)) + ' 公里', L.id);
      /* P14 換飯店那天 */
      if (d.swap) {
        const k = R.findIndex((r) => r.kind === 'hotel'), drag = (k < 0 ? R : R.slice(0, k)).filter((r) => play(r) && !r.bagOk);
        if (drag.length) add(d.day, '提醒', '還沒放行李就去玩', drag[0].name, '先問能不能把行李寄到下一間；不能就先到新飯店放行李', drag[0].id);
        const far = k < 0 ? [] : R.slice(k + 1).filter((r) => play(r) && ok(r) && ok(d.end) && km(r, d.end) > NEAR_KM);
        if (far.length) add(d.day, '提醒', '換飯店當天跑太遠', far[0].name, '離新飯店約 ' + Math.round(km(far[0], d.end)) + ' 公里，當天排附近就好，隔天再去', far[0].id);
      }
      if (d.last && n > 1 && d.start) { const k = R.findIndex((r) => r.kind === 'move'), b = (k < 0 ? R : R.slice(0, k)).filter((r) => play(r) && !r.bagOk); if (b.length) add(d.day, '提醒', '退房後行李要寄放', b[0].name, '最後一天才可以寄放行李再玩，先確認寄在哪裡', b[0].id); }
      /* P15 時間不能憑空消失（120 分以上由每天的檢查提醒） */
      R.forEach((r, i) => { const g = i && !r.plane ? r.arrive - r.eta : 0; if (g >= GAP && g < 120) add(d.day, '提醒', '有一段空檔', r.name, '前面空了 ' + hm(g), r.id); });
      const full = d.day > 1 && !d.last && !d.swap && R.length > 0;
      if (full) {
        const see = R.filter((r) => /sight|shop/.test(r.kind)).reduce((m, r) => m + r.leave - r.arrive, 0), road = R.reduce((m, r) => m + (r.leg ? r.leg.min : 0), 0) + (d.back ? d.back.min : 0);
        if (d.home < EARLY) add(d.day, '提醒', '太早結束', '', T(d.home) + ' 就回到住宿，後面沒有安排');
        else if (see < SEE_MIN && d.home - d.out >= 8 * 60) add(d.day, '提醒', '玩的時間偏少', '', '出門 ' + hm(d.home - d.out) + '，逛景點和購物只有 ' + hm(see) + '，路上 ' + hm(road));
      }
      before = d;
    });
    /* P16 住宿平均分配 */
    const len = bases.map((b) => b.to - b.from + 1);
    if (len.length > 1 && Math.max(...len) - Math.min(...len) >= 2 && !bases[len.indexOf(Math.max(...len))].why) add(1, '提醒', '住宿天數不平均', '', bases.map((b, i) => b.name + ' ' + len[i] + ' 晚').join('、') + '。住比較久的要有原因');
    return out;
  }
  const api = { run, km };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_TRIPCHECK = api;
})(this);
