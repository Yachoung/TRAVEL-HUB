/* 找機票的規則（使用者 2026-12-27）。純規則，不碰畫面、不連網路。
 * 1. 先看高雄（和台南），高雄可以轉機也選高雄。
 * 2. 只有高雄找不到，或桃園加上來回桃園的交通費後，每人還便宜 1 萬以上才提醒、2 萬以上才建議桃園。
 * 3. 不在中國、香港、澳門和其他避開的地方轉機；杜拜可以。 */
(function (root) {
  'use strict';
  const AVOID = {
    CN: ['中國、香港、澳門', 'HKG MFM PEK PKX PVG SHA CAN SZX CTU TFU CKG XIY KMG HGH NKG XMN FOC TAO WUH CSX TSN DLC SHE HRB TNA CGO HAK SYX NNG KWE NGB WNZ HFE KHN CGQ URC LHW INC HET SJW TYN ZUH WUX YNT JJN LJG KWL YTY'],
    // 杜拜可以（使用者 2026-12-27 19:23）
    ME: ['中東其他地方（杜哈、阿布達比等，杜拜可以）', 'AUH SHJ DOH KWI BAH RUH JED DMM MED MCT AMM BEY TLV IKA THR BGW EBL'],
    RU: ['俄羅斯、白俄羅斯、烏克蘭', 'SVO DME VKO ZIA LED VVO KHV SVX OVB AER KZN MSQ KBP IEV ODS LWO'],
  };
  const SET = { gapWarn: 10000, gapGo: 20000, ground: 2400, avoid: ['CN', 'ME', 'RU'] };
  /** 避開的機場清單。中國、香港、澳門一定在裡面，關不掉 */
  const banned = (s) => [...new Set(['CN'].concat((s && s.avoid) || SET.avoid))].filter((k) => AVOID[k]).flatMap((k) => AVOID[k][1].split(' '));
  /** 這一段路有沒有經過要避開的機場（去程、轉機點、任何一段的起降） */
  const clean = (o, s) => { const B = new Set(banned(s)); return !o.segs.some((g, i) => (i && B.has(g.from)) || (i < o.segs.length - 1 && B.has(g.to))) && !(o.lay || []).some((l) => B.has(l.id)); };
  /** 轉機要注意的事 */
  const warn = (o) => (o.lay || []).flatMap((l, i) => { const w = [], nm = l.name || l.id, a = o.segs[i], b = o.segs[i + 1]; if (l.dur && l.dur < 90) w.push('在' + nm + '只有 ' + l.dur + ' 分鐘轉機，很趕'); if (l.overnight) w.push('要在' + nm + '過夜'); else if (l.dur >= 480) w.push('在' + nm + '要等 ' + Math.round(l.dur / 60) + ' 小時'); if (a && b && a.to !== b.from) w.push('要自己從 ' + a.to + ' 換到 ' + b.from + ' 機場'); return w; });
  const cheap = (l) => l.slice().sort((a, b) => a.pp - b.pp)[0] || null;
  /** home：高雄（台南）出發；tpe：桃園出發，沒查就給 null。金額都是每人 → { pick, level, text, diff } */
  function advise(home, tpe, set) {
    const s = Object.assign({}, SET, set), h = cheap(home || []), t = cheap(tpe || []), n = (x) => Math.round(Math.abs(x)).toLocaleString('en-US');
    if (!h && !t) return { pick: '', level: 'none', text: tpe ? '高雄、桃園都沒有符合的航班。換日期或放寬轉機次數再試' : '高雄沒有符合的航班，可以改看桃園' };
    if (!h) return { pick: 'TPE', level: 'only', text: '高雄沒有符合的航班，只有桃園有。另外加到桃園的交通費，每人來回約 ' + n(s.ground) };
    if (!tpe) return { pick: 'HOME', level: 'home', text: '高雄出發就有，不用先跑桃園' };
    if (!t) return { pick: 'HOME', level: 'home', text: '桃園沒有符合的航班，選高雄' };
    const diff = h.pp - t.pp - s.ground;
    if (diff >= s.gapGo) return { pick: 'TPE', level: 'go', diff, text: '桃園便宜很多：加上去桃園的交通費，每人還省 ' + n(diff) };
    if (diff >= s.gapWarn) return { pick: 'HOME', level: 'maybe', diff, text: '桃園每人可以省 ' + n(diff) + '（已扣交通費），可以考慮' };
    return { pick: 'HOME', level: 'home', diff, text: diff > 0 ? '桃園扣掉交通費只省 ' + n(diff) + '，選高雄比較划算' : '高雄比較便宜，加上交通費桃園每人多 ' + n(diff) };
  }
  /** 每週追蹤一個月用幾次：價格日曆一次查得到半年，每條航線一週 1 次，一個月約 4.35 週 */
  const month = (n) => Math.round(n * 4.35);
  /** 跟市場行情比（每人價）：同一個月有資料就看那個月，沒有就看整體 → { level: 'low'|'mid'|'high', text } */
  function versus(pp, mk, out) {
    if (!mk || !mk.mid || !pp) return null; const n = (x) => Math.round(x).toLocaleString('en-US'), mm = mk.m && mk.m[String(out || '').slice(0, 7)], k = mm ? mm / mk.mid : 1, lo = mk.p25 * k, hi = mk.p75 * k, lv = pp <= lo ? 'low' : pp <= hi ? 'mid' : 'high';
    return { level: lv, text: (mm ? +String(out).slice(5, 7) + ' 月的行情' : '平常行情') + '大約 ' + n(lo) + '–' + n(hi) + '，這個價格' + { low: '算便宜', mid: '一般', high: '偏貴' }[lv] };
  }
  const api = { AVOID, SET, MAX: 14, banned, clean, warn, advise, cheap, month, versus };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_FARE = api;
})(typeof window !== 'undefined' ? window : globalThis);
