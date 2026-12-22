/* 國家包（整合版架構規格 第 2、10 節）：純資料。每筆都要有來源網址和查證日期；超過半年畫面會提醒重查。
 * 會變的規定（簽證、費用）不寫內容，只放官方網址。沒整理的國家不猜，只給外交部連結。 */
(function (root) {
  'use strict';
  const MOFA = { name: '外交部旅外急難救助', tel: '+886-800-085-095', note: '從國外打回台灣要付國際電話費', src: 'https://www.boca.gov.tw/np-87-1.html' };
  const LIST = [
    { re: /日本/, name: '日本', checkedAt: '2026-12-22',
      entry: { note: '用 Visit Japan Web 先填入境和海關資料，每個人都要', url: 'https://www.vjw.digital.go.jp/', label: '官方網站' },
      plug: '日本插座是兩孔扁腳，三孔插頭要帶轉接頭',
      tel: [
        { name: '警察', tel: '110', src: 'https://www.japan.travel/en/plan/hotline/' },
        { name: '救護車、火警', tel: '119', src: 'https://www.japan.travel/en/plan/hotline/' },
        { name: '日本旅客熱線', tel: '050-3816-2787', dial: '+81-50-3816-2787', note: '24 小時，可以講中文', src: 'https://www.japan.travel/en/plan/hotline/' },
        { name: '駐大阪辦事處', tel: '+81-90-8794-4568', note: '關西、四國、中國地方（不含山口）、北陸、愛知、岐阜、三重。急難才打', src: 'https://www.boca.gov.tw/sp-foof-countrycp-03-32-cb309-03-1.html' },
        { name: '駐日代表處（東京）', tel: '+81-80-1009-7179', note: '東京、東北、北關東、千葉、埼玉、甲信越。急難才打', src: 'https://www.boca.gov.tw/sp-foof-countrycp-03-29-77969-03-1.html' },
        MOFA],
      more: { label: '北海道、九州、沖繩等其他辦事處', url: 'https://www.roc-taiwan.org/jp' } },
    { re: /台灣|臺灣/, name: '台灣', home: true, checkedAt: '2026-12-22', tel: [{ name: '警察', tel: '110' }, { name: '救護車、火警', tel: '119' }] },
  ];
  const ABROAD = { re: /./, name: '', tel: [MOFA], more: { label: '查當地的緊急電話和辦事處', url: 'https://www.boca.gov.tw/' }, todo: true };
  const of = (country) => { const s = String(country || ''), hit = LIST.filter((c) => c.re.test(s)); const ab = hit.filter((c) => !c.home); return ab[0] || hit[0] || ABROAD; };
  /** 出發前清單 */
  function list(c) {
    if (c.home) return [['id', '身分證、健保卡'], ['med', '常用藥'], ['power', '充電器、行動電源'], ['rain', '雨具']].map(([k, t]) => ({ key: 'l:' + k, title: t, sub: '' }));
    const e = c.entry;
    return [['pass', '護照', '每個人的效期都看一次'], ['entry', '入境資料', e ? e.note : '看目的地官網要不要先申請', e && e.url, e && e.label], ['money', '換錢、信用卡', '信用卡先確認國外能刷'], ['net', '上網', 'eSIM 先裝好，到當地再打開'], ['ins', '旅平險、不便險', '保單電話加到緊急聯絡'],
      ['med', '常用藥', '放隨身行李'], ['power', '行動電源', '只能放隨身行李，規定看航空公司'], ['plug', '插頭', c.plug || '查當地插座的樣子'], ['trans', '手機翻譯', '先下載當地語言，沒網路也能用']]
      .map(([k, title, sub, url, label]) => ({ key: 'l:' + k, title, sub, url, label }));
  }
  const api = { of, list, LIST };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_CTRY = api;
})(this);
