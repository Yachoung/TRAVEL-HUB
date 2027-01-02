/* 手繪素材庫。圖在 img/art/。
 * 原則（使用者 12/25）：素材庫有就沿用，不重畫；第一次遇到、還沒有的才列進「待畫」。
 * src：photo＝用自己拍的照片畫的，wiki＝用維基共享資源允許改作的照片畫的（第 7 欄寫作者和授權，素材庫頁要顯示），drawn＝原創。不可以放照著網路貼文或別人照片畫的圖。 */
(function (root) {
  'use strict';
  const CATS = [['food', '食物'], ['transport', '交通工具'], ['sight', '景點'], ['thing', '景物・小物'], ['background', '背景'], ['drawn', '插畫']];   // 插畫＝從頭畫的，使用者 2027-01-02 說太假：另外放一類，不自動用
  // [編號, 名稱, 分類, 寬, 高, 來源]
  const LIST = [
    ['ramen', '拉麵', 'food', 440, 402, 'photo'],
    ['matcha-ice', '抹茶冰淇淋', 'food', 318, 440, 'photo'],
    ['financier', '費南雪', 'food', 440, 215, 'photo'],
    ['financier-set', '費南雪拼盤', 'food', 440, 179, 'photo'],
    ['tomato', '整顆番茄', 'food', 440, 288, 'photo'],
    ['curry', '豬排咖哩', 'food', 440, 250, 'photo'],
    ['latte', '拿鐵', 'food', 416, 440, 'photo'],
    ['toast', '厚片吐司', 'food', 378, 347, 'photo'],
    ['tiramisu', '提拉米蘇', 'food', 440, 287, 'photo'],
    ['gyoza', '煎餃', 'food', 440, 278, 'photo'],
    ['okonomiyaki', '大阪燒', 'food', 440, 363, 'photo'],
    ['fried-fish', '炸竹莢魚', 'food', 440, 247, 'photo'],
    ['donburi', '滑蛋牛丼', 'food', 426, 440, 'photo'],
    ['dango', '糰子', 'food', 440, 207, 'photo'],
    ['croquette', '可樂餅', 'food', 440, 419, 'photo'],
    ['karaage', '燒賣', 'food', 440, 368, 'photo'],
    ['sandwich', '起司熱三明治', 'food', 440, 242, 'photo'],
    ['pretzel', '德國扭結麵包', 'food', 324, 440, 'photo'],
    ['beer', '啤酒', 'food', 377, 440, 'photo'],
    ['strawberry', '草莓', 'food', 384, 440, 'photo'],
    ['train-red', '紅色火車', 'transport', 427, 440, 'photo'],
    ['tram', '路面電車', 'transport', 440, 172, 'photo'],
    ['bus', '京都公車', 'transport', 440, 151, 'photo'],
    ['boat', '遊船', 'transport', 440, 402, 'photo'],
    ['carriage', '馬車', 'transport', 440, 264, 'photo'],
    ['gate', '神社樓門', 'sight', 440, 266, 'photo'],
    ['pagoda', '五重塔', 'sight', 373, 440, 'photo'],
    ['tahoto', '多寶塔', 'sight', 440, 375, 'photo'],
    ['castle', '大阪城', 'sight', 440, 388, 'photo'],
    ['kyoto-tower', '京都塔', 'sight', 138, 440, 'photo'],
    ['church-twin', '雙塔教堂', 'sight', 228, 440, 'photo'],
    ['clock-tower', '布拉格鐘樓', 'sight', 197, 440, 'photo'],
    ['neuschwanstein', '新天鵝堡', 'sight', 282, 440, 'photo'],
    ['castle-tower', '庫倫洛夫塔', 'sight', 162, 440, 'photo'],
    ['church-white', '拉姆紹教堂', 'sight', 208, 440, 'photo'],
    ['church-lake', '哈修塔特教堂', 'sight', 122, 440, 'photo'],
    ['shrine-stage', '神社舞殿', 'sight', 440, 303, 'photo'],
    ['hall', '大阪中央公會堂', 'sight', 440, 294, 'photo'],
    ['daruma', '達摩', 'thing', 390, 440, 'photo'],
    ['maple-leaf', '楓葉', 'thing', 440, 373, 'photo'],
    ['stone-lantern', '石燈籠', 'thing', 290, 440, 'photo'],
    ['gold-lantern', '金色吊燈', 'thing', 440, 416, 'photo'],
    ['street-lamp', '街燈', 'thing', 232, 440, 'photo'],
    ['stone-pagoda', '石塔', 'thing', 126, 440, 'photo'],
    ['ginkgo', '銀杏樹', 'thing', 421, 440, 'photo'],
    ['horse', '馬', 'thing', 440, 303, 'photo'],
    ['duck', '綠頭鴨', 'thing', 440, 228, 'photo'],
    ['duck-brown', '褐色鴨子', 'thing', 440, 182, 'photo'],
    ['torii', '鳥居', 'sight', 440, 342, 'photo'],
    ['plane', '飛機', 'transport', 440, 116, 'wiki', 'Cassiopeia_sweet，公有領域'],
    ['shinkansen', '新幹線', 'transport', 440, 254, 'wiki', 'MaedaAkihiko，CC0'],
    ['cruise', '郵輪', 'transport', 440, 304, 'drawn'],
    ['suitcase', '行李箱', 'thing', 440, 254, 'wiki', 'Appraiser，公有領域'],
    ['onsen', '溫泉', 'sight', 440, 262, 'wiki', 'Arnaud Malon，CC BY 2.0，改畫自〈Dōgo Onsen〉'],
    ['hotel', '住宿', 'sight', 440, 423, 'drawn'],
    ['gift-bag', '伴手禮', 'thing', 404, 440, 'drawn'],
    ['sakura', '櫻花', 'thing', 338, 319, 'photo'],
    ['festival-float', '祭典花車', 'thing', 337, 440, 'drawn'],
    ['mikoshi', '神轎', 'thing', 440, 389, 'drawn'],
    ['oxcart', '御所車', 'thing', 440, 382, 'drawn'],
    ['koinobori', '鯉魚旗', 'thing', 373, 440, 'drawn'],
    ['tulip', '鬱金香', 'thing', 360, 440, 'drawn'],
    ['snow-wall', '雪牆巴士', 'sight', 440, 402, 'drawn'],
    ['snowman', '雪人', 'thing', 383, 440, 'drawn'],
    ['hydrangea', '繡球花', 'thing', 377, 440, 'photo'],
    ['kadomatsu', '門松', 'thing', 296, 440, 'drawn'],
    ['kimono', '和服', 'thing', 440, 403, 'drawn'],
    ['lanterns', '祭典燈籠', 'thing', 440, 285, 'drawn'],
    ['umbrella', '雨傘', 'thing', 415, 440, 'drawn'],
    ['taiko', '太鼓', 'thing', 440, 419, 'drawn'],
    ['bunting', '掛旗', 'thing', 440, 227, 'drawn'],
    ['ropeway', '空中纜車', 'transport', 289, 440, 'wiki', 'MaedaAkihiko，CC0'],
    ['museum', '博物館', 'sight', 440, 384, 'wiki', 'Daderot，CC0'],
    ['bg-lake-town', '湖畔小鎮', 'background', 1080, 591, 'photo'],
    ['bg-lake-chapel', '湖上教堂', 'background', 1080, 735, 'photo'],
    ['bg-bamboo', '竹林', 'background', 1080, 577, 'photo'],
    ['bg-gion', '祇園老街', 'background', 1080, 607, 'photo'],
    ['bg-river', '鴨川', 'background', 1080, 577, 'photo'],
    ['bg-alps-valley', '高山湖谷', 'background', 1080, 720, 'photo'],
    ['bg-maple-garden', '紅葉庭園', 'background', 1080, 720, 'photo'],
    ['bg-osaka-castle', '大阪城石牆', 'background', 620, 1080, 'photo'],
    ['bg-red-roofs', '紅屋頂老城', 'background', 1080, 577, 'photo'],
    ['bg-seto-castle', '瀨戶內海與城', 'background', 1080, 615, 'drawn'],
    ['bg-snow-town', '雪國鐘樓', 'background', 1080, 615, 'drawn'],
    ['bg-pine-isles', '松島海灣', 'background', 1080, 615, 'drawn'],
    ['bg-seoul-palace', '首爾宮殿', 'background', 1080, 541, 'photo'],
    ['bg-maple-pavilion', '楓湖亭子', 'background', 1080, 720, 'photo'],
    ['bg-asakusa', '淺草寺塔', 'background', 1080, 548, 'photo'],
    ['bg-hoi-an', '會安橋', 'background', 1080, 686, 'photo'],
    ['bg-old-town-clock', '老街鐘樓', 'background', 1080, 612, 'photo'],
  ].map((a) => ({ id: a[0], zh: a[1], cat: a[5] === 'drawn' ? 'drawn' : a[2], w: a[3], h: a[4], src: a[5], from: a[6] || '' }));
  const BY = {}; LIST.forEach((a) => (BY[a.id] = a));
  /* 每天一張：用那天自己拍的照片畫的，只給那趟用，不放進素材庫頁。檔案在 img/day */
  'eu-2 eu-3 eu-5 eu-6 eu-8 eu-9 eu-10 eu-11 eu-12 eu-13 eu-14 kix-1 kix-2 kix-3 kix-4 kix-5 kix-7 kix-8 kix-9 sel-2 sel-3 sel-6 sel-7 tyo-1 tyo-2 tyo-3 tyo-4 tyo-5 vn-1 vn-2 vn-3 vn-4 vn-5 vn-7 vn-8'.split(' ').forEach((id) => (BY[id] = { id, zh: '', cat: 'background', day: true }));

  /* [要畫的東西, 名稱裡有這些字, 素材編號（空白＝還沒畫）, 分類]。由上往下，先對到先用；越專有的放越上面。
   * 畫好新素材：LIST 加一行，這裡把編號填上，「待畫」就會自己消失。 */
  const CONCEPTS = [
    ['京都塔', /京都塔|京都タワー|kyoto tower/i, 'kyoto-tower', 'sight'],
    ['大阪城', /大阪城(?!市)/, 'castle', 'sight'],
    ['清水寺三重塔', /清水寺|五重塔|三重塔|東寺|法隆寺/, 'pagoda', 'sight'],
    ['八坂神社舞殿', /八坂神社/, 'shrine-stage', 'sight'],
    ['勝尾寺達摩', /勝尾寺|達摩|達磨|だるま/, 'daruma', 'thing'],
    ['大阪中央公會堂', /公會堂|公会堂/, 'hall', 'sight'],
    ['新天鵝堡', /新天鵝堡|neuschwanstein/i, 'neuschwanstein', 'sight'],
    ['布拉格鐘樓', /天文鐘|舊市政廳|老城廣場/, 'clock-tower', 'sight'],
    ['庫倫洛夫塔', /庫倫洛夫|克魯姆洛夫|krumlov/i, 'castle-tower', 'sight'],
    ['哈修塔特教堂', /哈修塔特|哈爾施塔特|hallstatt/i, 'church-lake', 'sight'],
    ['拉姆紹教堂', /拉姆紹|ramsau/i, 'church-white', 'sight'],
    ['感恩教堂', /感恩教堂|沃蒂夫|votivkirche/i, 'church-twin', 'sight'],
    /* 祭典、季節（2027-01-02，題材參考使用者給的連假整理圖，構圖自己畫）。雨傘、掛旗是裝飾，不對地名 */
    ['祭典花車', /高山祭|祇園祭|山車|山鉾|花車/, 'festival-float', 'thing'], ['神轎', /神轎|神輿|三社祭|神田祭/, 'mikoshi', 'thing'], ['御所車', /葵祭|牛車/, 'oxcart', 'thing'], ['鯉魚旗', /鯉魚旗|鯉のぼり/, 'koinobori', 'thing'], ['鬱金香', /鬱金香|チューリップ|tulip/i, 'tulip', 'thing'],
    ['雪牆', /立山黑部|立山黒部|雪之大谷|雪の大谷|雪牆/, 'snow-wall', 'sight'], ['雪人', /雪祭|雪まつり|冰雪節/, 'snowman', 'thing'], ['繡球花', /繡球花|紫陽花|あじさい/, 'hydrangea', 'thing'], ['門松', /門松|初詣/, 'kadomatsu', 'thing'], ['和服', /和服|着物|浴衣/, 'kimono', 'thing'], ['祭典燈籠', /燈會|燈籠祭|提灯|提燈/, 'lanterns', 'thing'], ['太鼓', /太鼓/, 'taiko', 'thing'],
    ['晴空塔', /晴空塔|スカイツリー/, '', 'sight'], ['東京鐵塔', /東京鐵塔|東京タワー/, '', 'sight'], ['通天閣', /通天閣/, '', 'sight'], ['金閣寺', /金閣/, '', 'sight'], ['合掌村', /合掌/, '', 'sight'], ['大佛', /大佛|大仏/, '', 'sight'],
    ['拉麵', /拉麵|ラーメン|中華そば|ramen/i, 'ramen', 'food'], ['烏龍麵', /烏龍麵|うどん|udon/i, '', 'food'], ['蕎麥麵', /蕎麥|そば(?!かす)|soba/i, '', 'food'],
    ['壽司', /壽司|寿司|鮨|sushi/i, '', 'food'], ['燒肉', /燒肉|焼肉|烤肉/, '', 'food'], ['螃蟹', /螃蟹|かに|蟹/, '', 'food'], ['鰻魚飯', /鰻|うなぎ/, '', 'food'], ['天婦羅', /天婦羅|天ぷら/, '', 'food'], ['章魚燒', /章魚燒|たこ焼/, '', 'food'], ['壽喜燒', /壽喜燒|すき焼|涮涮鍋|火鍋/, '', 'food'], ['漢堡排', /漢堡排|ハンバーグ|挽肉/, '', 'food'], ['披薩', /披薩|pizza/i, '', 'food'],
    ['大阪燒', /大阪燒|お好み焼|廣島燒/, 'okonomiyaki', 'food'], ['咖哩', /咖哩|カレー|curry|豬排|とんかつ/i, 'curry', 'food'], ['煎餃', /餃子|煎餃/, 'gyoza', 'food'], ['丼飯', /丼|親子/, 'donburi', 'food'], ['炸物', /炸魚|アジフライ|海鮮/, 'fried-fish', 'food'], ['可樂餅', /可樂餅|コロッケ/, 'croquette', 'food'], ['炸雞', /炸雞|唐揚/, '', 'food'], ['燒賣', /燒賣|焼売|シュウマイ|港式|點心樓/, 'karaage', 'food'], ['三明治', /三明治|サンド/, 'sandwich', 'food'],
    ['費南雪', /費南雪|フィナンシェ|financier/i, 'financier-set', 'food'], ['抹茶冰淇淋', /抹茶|冰淇淋|ソフトクリーム|gelato/i, 'matcha-ice', 'food'], ['糰子', /糰子|団子|だんご|和菓子|甘味/, 'dango', 'food'], ['提拉米蘇', /提拉米蘇|蛋糕|甜點|ケーキ|洋菓子|パティスリー/, 'tiramisu', 'food'], ['草莓', /草莓|いちご|水果/, 'strawberry', 'food'], ['扭結麵包', /扭結|pretzel|麵包|ベーカリー|パン屋/i, 'pretzel', 'food'], ['吐司', /吐司|早餐|トースト/, 'toast', 'food'], ['啤酒', /啤酒|居酒屋|酒吧|ビール|beer/i, 'beer', 'food'], ['咖啡', /咖啡|珈琲|カフェ|cafe|coffee|喫茶/i, 'latte', 'food'],
    ['飛機', /機場|空港|airport|飛機|航班/i, 'plane', 'transport'], ['新幹線', /新幹線|のぞみ|特急/, 'shinkansen', 'transport'], ['郵輪', /郵輪|クルーズ|cruise/i, 'cruise', 'transport'], ['遊船', /遊船|渡輪|搭船|水上巴士|フェリー/, 'boat', 'transport'], ['纜車', /纜車|ロープウェイ|ケーブルカー/, 'ropeway', 'transport'], ['路面電車', /路面電車|電車道|tram/i, 'tram', 'transport'], ['馬車', /馬車/, 'carriage', 'transport'], ['巴士', /巴士|バス|公車/, 'bus', 'transport'], ['火車', /車站|駅|火車|鐵道|鉄道/, 'train-red', 'transport'],
    ['鳥居', /稻荷|稲荷|鳥居/, 'torii', 'sight'], ['溫泉', /溫泉|温泉|銭湯|の湯$/, 'onsen', 'thing'], ['楓葉', /紅葉|楓|もみじ/, 'maple-leaf', 'thing'], ['銀杏', /銀杏/, 'ginkgo', 'thing'], ['櫻花', /櫻|桜/, 'sakura', 'thing'], ['竹林', /竹林/, 'bg-bamboo', 'background'],
    ['水族館', /水族館|海遊館/, '', 'sight'], ['動物園', /動物園/, '', 'sight'], ['摩天輪', /摩天輪|観覧車/, '', 'sight'], ['主題樂園', /環球影城|樂園|ランド/, '', 'sight'], ['海灘', /海灘|海岸|ビーチ/, '', 'background'],
    ['教堂', /教堂|church|dom$/i, 'church-white', 'sight'], ['神社', /神社|神宮|大社|天滿宮|天満宮/, 'gate', 'sight'], ['寺', /寺|院$|塔$/, 'tahoto', 'sight'],
  ];
  /* 名稱對不到時，照分類給一張通用的。食物不亂猜是哪一道菜，所以沒有通用圖 */
  const KIND = { '咖啡甜點': 'latte', '酒吧・居酒屋': 'beer', '伴手禮': 'gift-bag', '百貨・商場': 'gift-bag', '商店街': 'gift-bag', '住宿': 'hotel', '交通據點': 'train-red', '溫泉': 'onsen', '花・紅葉': 'maple-leaf', '神社・寺': 'gate', '美術館・博物館': 'museum' };
  /* 家人改過的（art 文件：base 素材編號、zh 名稱、cat 分類、kw 用在哪些名稱、off 不用）。kw 有填就只照 kw，原本的對照不用 */
  const ORIG = {}; LIST.forEach((a) => (ORIG[a.id] = { zh: a.zh, cat: a.cat })); let RULE = [], OFF = new Set(), OWN = new Set();
  const words = (t) => [...new Set(String(t || '').split(/[、，,\n]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))];
  function apply(docs) {
    LIST.forEach((a) => Object.assign(a, ORIG[a.id], { kw: '', off: false, by: '' })); RULE = []; OFF = new Set(); OWN = new Set();
    (docs || []).forEach((q) => { const d = q.data, a = BY[d.base]; if (!a || !ORIG[d.base]) return; a.by = q.id; if (d.zh) a.zh = d.zh; if (CATS.some((c) => c[0] === d.cat)) a.cat = d.cat; if (d.off) { a.off = true; OFF.add(a.id); } const w = words(d.kw); if (w.length) { a.kw = w.join('、'); OWN.add(a.id); if (!d.off) RULE.push([a.id, w]); } });
  }
  /** 現在用在哪些名稱：改過的照改過的，沒改過的列對照表的名字 */
  const uses = (id) => (BY[id] && BY[id].kw) || CONCEPTS.filter((c) => c[2] === id).map((c) => c[0]).join('、');
  /* 好幾張都符合時照名稱固定挑一張：同一個地方每次都一樣，不同的地方會輪流用到不同張 */
  const ruled = (x) => { const s = [x.name, x.ja].filter(Boolean).join(' ').toLowerCase(), hit = RULE.map((r) => [r[0], Math.max(0, ...r[1].filter((w) => s.includes(w)).map((w) => w.length))]).filter((r) => r[1]); if (!hit.length) return ''; const m = Math.max(...hit.map((r) => r[1])), L = hit.filter((r) => r[1] === m); let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return L[h % L.length][0]; };
  const DR = (id) => !!BY[id] && BY[id].src === 'drawn';
  const concept = (x) => { const s = [x.name, x.ja].filter(Boolean).join(' '); return CONCEPTS.find((c) => c[1].test(s)) || null; };
  const usable = (x) => { const s = [x.name, x.ja].filter(Boolean).join(' '); return CONCEPTS.find((c) => !DR(c[2]) && c[1].test(s)) || null; };   // 只有插畫的先跳過，看有沒有照片畫的
  /** 找素材；沒有就回空字串，畫面沿用原本的圖示。cat＝TH_TAX.catOf 的小類 */
  function find(x, cat) {
    if (!x) return ''; if (x.art && BY[x.art]) return x.art; const mine = ruled(x); if (mine) return mine;
    const free = (id) => (OFF.has(id) || DR(id) ? '' : id || ''); if (cat === '住宿') return free(KIND[cat]);
    const c = usable(x); if (c) return OWN.has(c[2]) ? '' : free(c[2]); if (concept(x)) return ''; return free(KIND[cat] || '');
  }
  /** 待畫清單：收藏和行程裡出現、素材庫還沒有的。同一種只列一次 */
  function missing(list) {
    const m = {}; (list || []).forEach((x) => { const c = concept(x); if (c && (!c[2] || OWN.has(c[2]) || (DR(c[2]) && !find(x))) && !ruled(x)) (m[c[0]] = m[c[0]] || { zh: c[0], cat: c[3], from: [] }).from.push(x.name); });
    return Object.values(m).map((q) => Object.assign(q, { from: [...new Set(q.from)] })).sort((a, b) => b.from.length - a.from.length);
  }
  const api = { apply, uses, words, CATS, LIST, BY, CONCEPTS, find, missing, url: (id) => (BY[id] ? (BY[id].day ? 'img/day/' : 'img/art/') + id + '.webp' : '') };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_ART = api;
})(this);
