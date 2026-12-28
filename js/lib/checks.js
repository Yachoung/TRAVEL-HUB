/* 檢查小幫手 第 1 層：規則檢查。跟排程程式分開寫，不共用計算函式（規則書 D2）。還沒接到畫面。
 * 輸入：{ date:'2026-12-10', stepLimit, now, routes:[{name, stops:[…], legs:[…]}], meets:[{name, at, routes:[名稱]}] }
 *  stop：{name, arrive:'10:45', stay:60, geoLevel, lat, open:{closed:[3], from:'09:00', to:'17:00'}|null, needBook, booked, must, meal}
 *  leg ：{min, steps, last:'22:10'|null}，legs[i] 是走到 stops[i] 的那一段
 * 時間一律用 24 小時字串；過半夜寫 24 以上，例如 25:10。 */
(function (root) {
  'use strict';
  const M = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const T = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  const HOLIDAY = (d) => { const s = d.slice(5); return s >= '12-29' || s <= '01-03'; };
  function run(day) {
    let cur = '';
    const out = [], add = (level, route, stop, title, detail) => out.push({ level, route, stop, title, detail, id: cur || '' });
    const wd = new Date(day.date + 'T00:00:00Z').getUTCDay(), endOf = {};
    (day.routes || []).forEach((r) => {
      let prev = null, steps = r.baseSteps || 0;
      (r.stops || []).forEach((s, i) => {
        cur = s.id;
        const l = (r.legs || [])[i] || null, at = M(s.arrive), leave = at == null ? null : at + (s.stay || 0);
        steps += (l && l.steps || 0) + (s.steps || 0);
        if (s.lat == null || s.geoLevel === '未定位') add('錯誤', r.name, s.name, '還沒定位', '交通時間和步數都沒算到這裡');
        else if (s.geoLevel === '區域' || s.geoLevel === '待確認') add('提醒', r.name, s.name, '位置要再確認', '可能不是正確的地點');
        if (at == null) add('提醒', r.name, s.name, '沒有抵達時間', '前後的時間沒辦法檢查');
        else {
          if (prev && l && prev.leave != null && prev.leave + (l.min || 0) > at) add('錯誤', r.name, s.name, '趕不上', prev.name + ' ' + T(prev.leave) + ' 離開，路上 ' + l.min + ' 分，' + T(prev.leave + l.min) + ' 才到');
          if (prev && l && prev.leave != null && at - prev.leave - (l.min || 0) >= 120) add('提醒', r.name, s.name, '前面空了很久', T(prev.leave + (l.min || 0)) + ' 到 ' + s.arrive + ' 沒有安排');
          if (prev && l && l.last && M(l.last) != null && prev.leave != null && prev.leave > M(l.last)) add('錯誤', r.name, s.name, '末班車已經開走', '末班 ' + l.last + '，' + T(prev.leave) + ' 才離開' + prev.name);
          const o = s.open;
          if (o && o.gone) add('錯誤', r.name, s.name, '暫停營業或歇業', 'Google 上顯示' + o.gone);
          else if (o) {
            if ((o.closed || []).indexOf(wd) >= 0) add('錯誤', r.name, s.name, '這天公休', '星期' + '日一二三四五六'[wd] + '公休');
            else {
              let to = M(o.to); const from = M(o.from); if (to != null && from != null && to <= from) to += 1440;   // 開到半夜
              if (from != null && at < from) add('錯誤', r.name, s.name, o.rest ? '中間休息' : '還沒開門', o.from + ' 才開');
              if (to != null && at >= to) add('錯誤', r.name, s.name, '已經關門', o.to + ' 關門');
              else if (to != null && leave > to) add('提醒', r.name, s.name, '待不到預計的時間', o.to + ' 關門，只剩 ' + (to - at) + ' 分');
            }
          } else if (!s.meet && !s.hub && s.needOpen !== false) add('資料不足', r.name, s.name, '沒有營業時間資料', '出發前請看官網');
          if (HOLIDAY(day.date) && !s.meet && !s.hub) add('提醒', r.name, s.name, '年末年始可能休息', '出發前請看官網公告');
        }
        if (s.needBook && !s.booked) add('錯誤', r.name, s.name, '還沒預約或買票', '');
        prev = { name: s.name, leave };
        if (s.meet && at != null) endOf[r.name + '|' + s.meet] = l && i > 0 && M(r.stops[i - 1].arrive) != null ? M(r.stops[i - 1].arrive) + (r.stops[i - 1].stay || 0) + (l.min || 0) : at;
      });
      cur = '';
      const lim = r.limit || day.stepLimit;
      if (lim && steps > lim) add('錯誤', r.name, '', '步數超過上限', '約 ' + steps.toLocaleString('en-US') + ' 步，上限 ' + lim.toLocaleString('en-US'));
      const ts = (r.stops || []).filter((s) => M(s.arrive) != null);
      const off = day.mealOff || [];   // 使用者說不要的那餐不提醒
      if (day.breakfast && ts.length > 1 && M(ts[0].arrive) <= 630 && !off.includes('早餐') && !ts.some((s) => s.meal && M(s.arrive) < 630)) add('提醒', r.name, '', '沒排早餐', '早上沒有留吃早餐的時間');
      if (ts.length > 1) [['午餐', 690, 810], ['晚餐', 1050, 1170]].forEach(([n, a, b]) => {
        const first = M(ts[0].arrive), e = ts[ts.length - 1], last = M(e.arrive) + (e.stay || 0);
        if (first <= a && last >= b && !off.includes(n) && !ts.some((s) => s.meal && M(s.arrive) < b + 60 && M(s.arrive) + (s.stay || 0) > a - 30)) add('提醒', r.name, '', '沒排' + n, T(a) + ' 到 ' + T(b) + ' 沒有吃飯的地方');
      });
    });
    (day.meets || []).forEach((m) => (m.routes || []).forEach((n) => {
      const e = endOf[n + '|' + m.name];
      if (e === undefined) add('錯誤', n, m.name, '路線裡沒有會合點', '');
      else if (e > M(m.at)) add('錯誤', n, m.name, '會合會遲到', T(e) + ' 才到，約好 ' + m.at);
    }));
    const rank = { 錯誤: 0, 提醒: 1, 資料不足: 2 };
    return out.sort((a, b) => rank[a.level] - rank[b.level]);
  }
  /** 給免費版 AI 的去個資文字：只有地點、第幾天、星期、時間、移動方式 */
  function anonymize(day, n) {
    const wd = '日一二三四五六'[new Date(day.date + 'T00:00:00Z').getUTCDay()];
    return ['第 ' + n + ' 天，星期' + wd].concat((day.routes || []).map((r, k) => '路線 ' + (k + 1) + '：' + (r.stops || []).map((s, i) => { const l = (r.legs || [])[i];
      return (l && l.mode ? '→（' + l.mode + ' ' + l.min + ' 分）→ ' : '') + (s.arrive || '?') + ' ' + (s.lodging ? '住宿' : s.name) + (s.stay ? ' 停留 ' + s.stay + ' 分' : ''); }).join(' '))).join('\n');
  }
  const api = { run, anonymize };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_CHECKS = api;
})(this);
