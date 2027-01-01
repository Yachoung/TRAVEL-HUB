/* 景點庫上方的種類（使用者 2027-01-02）：把 taxonomy 的小類併成一看就懂的幾種。只分類，不連線、不碰畫面。
 * live＝景點庫本來就很少的（店家），選了就到 Google 地圖找這一區的，word 是搜尋用的字 */
(function (root) {
  'use strict';
  const KINDS = [
    { k: 'temple', t: '寺廟', eu: '教堂・寺廟', cats: ['神社・寺'] },
    { k: 'view', t: '景觀', cats: ['自然・公園', '山岳・展望', '海岸・湖泊', '花・紅葉'] },
    { k: 'museum', t: '博物館', cats: ['美術館・博物館'] },
    { k: 'eat', t: '餐廳', cats: ['餐廳', '酒吧・居酒屋'], live: true, word: '餐廳' },
    { k: 'cafe', t: '咖啡廳', cats: ['咖啡甜點'], live: true, word: '咖啡廳 甜點' },
    { k: 'shop', t: '購物', cats: ['百貨・商場', '商店街', '伴手禮', '藥妝', '超市・超商', '市場'], live: true, word: '商店街 百貨公司 購物' },
    { k: 'old', t: '古蹟・街景', cats: ['城・史蹟', '建築・街景'] },
    { k: 'play', t: '樂園・設施', cats: ['樂園・動物園・水族館', '見學・展望設施', '手作・體驗'] },
    { k: 'spa', t: '溫泉', cats: ['溫泉'] },
  ], BY = {};
  KINDS.forEach((x) => x.cats.forEach((c) => (BY[c] = x.k)));
  /** 小類 → 種類；其他、住宿、交通回空字串 */
  const of = (cat) => BY[cat] || '', get = (k) => KINDS.find((x) => x.k === k) || null;
  /** 要顯示哪幾顆：餐廳、咖啡廳、購物固定有（會去 Google 找），其他這一區有才出現。n＝{種類: 幾個} */
  const chips = (n, asia) => KINDS.filter((x) => x.live || n[x.k]).map((x) => ({ k: x.k, t: asia ? x.t : x.eu || x.t, n: n[x.k] || 0, live: !!x.live }));
  /** Google 的類型（英文）→ 小類。收藏和卡片都用這個 */
  const G = [[/cafe|coffee|bakery|dessert|confectionery|ice_cream|tea_house|donut|chocolate/, '咖啡甜點'], [/^bar$|pub|izakaya|wine_bar|night_club|brewery/, '酒吧・居酒屋'], [/restaurant|food_court|meal|diner|steak|ramen|sushi|bistro|deli/, '餐廳'],
    [/department_store|shopping_mall|outlet/, '百貨・商場'], [/pharmacy|drugstore|cosmetics/, '藥妝'], [/supermarket|grocery|convenience/, '超市・超商'], [/^market$|farmers_market|flea_market/, '市場'], [/gift_shop|souvenir/, '伴手禮'], [/store|shop/, '商店街']];
  const ofGoogle = (pt, word) => { const f = G.find((g) => g[0].test(pt || '')); return f ? f[1] : pt ? '' : word === 'shop' ? '商店街' : word === 'cafe' ? '咖啡甜點' : word === 'eat' ? '餐廳' : ''; };
  /** 小類 → 收藏的類型（收藏表單的那幾個） */
  const TYPE = { 餐廳: '餐廳', '酒吧・居酒屋': '餐廳', 咖啡甜點: '咖啡甜點', '百貨・商場': '百貨', 商店街: '購物', 藥妝: '購物', '超市・超商': '購物', 市場: '購物', 伴手禮: '伴手禮', 住宿: '住宿' };
  const typeOf = (cat) => TYPE[cat] || '景點';
  /** 貼上的文字拆成一件一件：Google 地圖分享會是「店名＋網址」，也可以一次貼好幾個網址 */
  const split = (text) => {
    const s = String(text || '').trim(), urls = [...new Set(s.match(/https?:\/\/[^\s，、]+/g) || [])]; if (!urls.length) return s ? [{ q: s.replace(/\s+/g, ' ').slice(0, 80) }] : [];
    const name = s.replace(/https?:\/\/[^\s，、]+/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean)[0] || ''; return urls.slice(0, 10).map((url) => ({ url, name: urls.length === 1 ? name.slice(0, 80) : '' }));
  };
  const isMap = (u) => /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|share\.google|g\.co\/kgs|maps\.google\.|(www\.)?google\.[a-z.]+\/maps)/i.test(u || '');
  const api = { KINDS, of, get, chips, ofGoogle, typeOf, split, isMap };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_KINDS = api;
})(this);
