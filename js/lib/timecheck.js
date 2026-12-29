/* 時間夠不夠的檢查（規則書 P32～P38，使用者 2026-12-29 請別的 AI 檢查行程後，挑有道理的做成規則）。不碰畫面。
 * 班次從移動說明的文字讀，例如「08:12 → 09:02 宮浦，巴士 09:06。沒搭上就 09:45」。寫了「沒搭上、沒趕上、下一班」就算有備案，不再提醒轉車。
 * 輸入 [{day, plan, back:{name, min}|null（走路回住宿才給）, rows:[…]}]
 *  row：{id, name, kind, arrive, leave, eta, plane, walk, fixed, note, more, book, leg:{note, set, min}|null}，時間是分鐘
 * 輸出 [{day, level, title, stop, detail, id, bus}]，bus：1＝走去這站、2＝從這站走回住宿 */
(function (root) {
  'use strict';
  const TIGHT = 10, FLY = [60, 90], WALK = 15;
  const T = (n) => String(Math.floor(n / 60) % 24).padStart(2, '0') + ':' + String(Math.round(n) % 60).padStart(2, '0');
  const BACK = /沒(搭|趕|坐)上|錯過|下一班/, ALSO = /也可以|或者|或搭/, SOLD = /賣完|售完|完売|なくなり次第/, TIDE = /天使之路|エンジェルロード|父母(濱|浜|ヶ浜|之濱|之浜)/, LOW = /退潮|乾潮|潮汐|干潮/;
  /** 移動說明 → {pairs:[[開, 到]], next:[轉車的開車時間], walk:下車後再走幾分} */
  function legTimes(note) {
    const s = String(note || '').split(BACK)[0].split(ALSO)[0], m = [...s.matchAll(/(\d{1,2}):(\d{2})/g)].map((q) => ({ t: +q[1] * 60 + +q[2], a: q.index, b: q.index + q[0].length })).filter((q) => q.t < 1440 && !/^\s*(前|以前|之前|為止|[～~])/.test(s.slice(q.b)) && !/(末班|最晚|[～~])[^\d]{0,4}$/.test(s.slice(0, q.a)));
    const seg = []; let i = 0;
    while (i < m.length) { const n = m[i + 1]; if (n && /→/.test(s.slice(m[i].b, n.a)) && n.t >= m[i].t) { seg.push({ dep: m[i].t, arr: n.t }); i += 2; } else { seg.push({ dep: m[i].t, arr: null }); i++; } }
    const w = /再走[^\d，。]*(\d+)\s*分/.exec(s); return { seg, walk: w ? +w[1] : 0 };
  }
  function run(days) {
    const out = [];
    days.forEach((d) => {
      const add = (level, title, r, detail) => out.push({ day: d.day, level, title, stop: r ? r.name : '', detail, id: r ? r.id : '' }), R = d.rows;
      R.forEach((r, i) => {
        const p = R[i - 1], nx = R[i + 1], note = String((r.leg && r.leg.note) || ''), back = BACK.test(note);
        if (r.leg && r.leg.set && !r.plane) {
          const L = legTimes(note), S = L.seg;
          /* P32 轉車時間 */
          for (let k = 1; k < S.length; k++) { const a = S[k - 1].arr, g = a == null ? null : S[k].dep - a; if (g != null && g < 0) add('錯誤', '轉車接不上', r, T(a) + ' 才到，' + T(S[k].dep) + ' 的車已經開走'); else if (g != null && g < TIGHT && !back) add('提醒', '轉車很趕', r, T(a) + ' 到，' + T(S[k].dep) + ' 開，只有 ' + g + ' 分。先查好下一班，寫進交通說明'); }
          /* P33 從前一站趕不趕得上車、到站後來不來得及 */
          if (p && S.length) { const g = S[0].dep - p.leave; if (g < 0) add('錯誤', '趕不上這班車', r, T(p.leave) + ' 才離開' + p.name + '，' + T(S[0].dep) + ' 就開了'); else if (g < TIGHT && !back) add('提醒', '搭車前很趕', r, '離開' + p.name + '到開車只有 ' + g + ' 分，還要走到車站'); }
          const e = S.length && S[S.length - 1].arr; if (e && r.fixed && e + L.walk > r.arrive) add('錯誤', '班次比預計晚到', r, T(e + L.walk) + ' 才到，行程寫 ' + T(r.arrive));
        }
        /* P34 有預約的，前面要留時間 */
        if (r.book && i && r.leg && !r.walk && !r.plane && !back && r.arrive - r.eta >= 0 && r.arrive - r.eta < TIGHT) add('提醒', '預約前沒有緩衝', r, T(r.arrive) + ' 的預約，只提早 ' + (r.arrive - r.eta) + ' 分到。先問清楚遲到還能不能進去');
        /* P35 搭飛機 */
        if (nx && nx.plane) { const f = legTimes(nx.leg && nx.leg.note).seg[0], w = (f ? f.dep : r.leave) - r.arrive; if (w >= 0 && w < FLY[1]) add(w < FLY[0] ? '錯誤' : '提醒', '到機場太晚', r, '起飛前 ' + w + ' 分才到，國際線至少提早 90 分，2 小時比較穩'); }
        /* P36 賣完就收的店 */
        if (r.kind === 'food' && SOLD.test(r.note || '') && !r.more) add('提醒', '可能賣完，先找備案', r, T(r.arrive) + ' 才到，先挑一家附近的當備案');
        /* P37 看潮汐的地方 */
        if (TIDE.test(r.name) || LOW.test(r.note || '')) {
          const m = LOW.test(r.note || '') && /(\d{1,2}):(\d{2})\s*[～~\-–]\s*(\d{1,2}):(\d{2})/.exec(r.note), a = m && +m[1] * 60 + +m[2], b = m && +m[3] * 60 + +m[4];
          if (!m) add('提醒', '還沒查潮汐', r, '查當天退潮的時間，寫進備註，例如「退潮 14:37～20:37」'); else if (r.arrive < a || r.leave > b) add('錯誤', '跟退潮時間對不上', r, '退潮 ' + T(a) + '～' + T(b) + '，行程排 ' + T(r.arrive) + '～' + T(r.leave));
        }
      });
      /* P38 走路比較久的，提醒查公車（使用者 12/29：步數有上限就好，走路沒關係，但要看有沒有公車，不限電車）。說明裡已經寫公車、巴士的不提醒 */
      const bus = (n, m, id, back) => out.push({ day: d.day, level: '提醒', title: (back ? '走回「' : '走到「') + n + '」約 ' + m + ' 分', stop: '', detail: '看看有沒有公車可以搭', id, bus: back ? 2 : 1 });
      if (d.plan !== false) { R.forEach((r) => { if (!r.leg) return; const n = r.leg.note || '', m = r.walk ? r.leg.min : legTimes(n).walk; if (m >= WALK && !/公車|巴士|バス/.test(n)) bus(r.name, m, r.id); }); const L = R[R.length - 1]; if (d.back && L && d.back.min >= WALK) bus(d.back.name, d.back.min, L.id, 1); }
    });
    return out;
  }
  const api = { run, legTimes };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_TIMECHECK = api;
})(this);
