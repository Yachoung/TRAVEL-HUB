/* 相簿分國外、國內（使用者 2027-01-02 10:50）。只分類，不連線、不碰畫面。
 * 先看對得上日期的旅程填的國家，再看照片定位的地點，再看相簿名稱；都看不出來當國內（出國的相簿都有旅程或定位） */
(function (root) {
  'use strict';
  const TW = '(?:[台臺][北中南東]|新北|桃園|高雄|基隆|新竹|嘉義|苗栗|彰化|南投|雲林|屏東|宜蘭|花蓮|澎湖|金門|連江)', AT = new RegExp('(?:^|[・、，])\\s*' + TW + '[縣市]'), NAME = new RegExp(TW + '|[台臺]灣|馬祖|綠島|蘭嶼|小琉球|日月潭|恆春|墾丁|阿里山|杉林溪');
  const OUT = /日本|東京|大阪|京都|京阪|關西|九州|四國|北海道|東北|沖繩|名古屋|福岡|韓國|首爾|釜山|越南|泰國|曼谷|馬來|新加坡|印尼|峇里|菲律賓|香港|澳門|中國|上海|北京|歐洲|奧地利|德國|捷克|瑞士|法國|義大利|西班牙|英國|荷蘭|美國|加拿大|澳洲|紐西蘭/;
  /** t＝相簿 {name, start, end, place, hubTrip}，trips＝旅程文件 → 'out' 國外、'home' 國內 */
  function of(t, trips) {
    const d = (trips || []).find((x) => t.hubTrip === x.id) || (trips || []).find((x) => t.start && x.data.start && x.data.end && t.start <= x.data.end && (t.end || t.start) >= x.data.start && x.data.country);
    if (d && d.data.country) return /^[台臺]灣$/.test(d.data.country.trim()) ? 'home' : 'out';
    if (t.place) return AT.test(t.place) ? 'home' : 'out';
    if (NAME.test(t.name || '')) return 'home';
    return OUT.test(t.name || '') ? 'out' : 'home';
  }
  const api = { of };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_ALBUMSORT = api;
})(this);
