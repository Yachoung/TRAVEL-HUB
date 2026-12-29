/* 飯店的規則（使用者 2026-12-28）：篩選、分類、推薦分數、住宿稅提醒。純規則，不碰畫面、不連網路，各國共用。
 * 資料缺的（年份、房型、設備）一律當「不明」，不會因此被刪掉，也不當 0 分。 */
(function (root) {
  'use strict';
  /** 預設條件：使用者 2026-12-28 同意，每一項都可以改 */
  const DEF = { city: '', kind: 'hotel', near: 'big', dist: 0.8, pmin: 0, pmax: 3000, rating: 4, cls: 3, cancel: true, need: [], sort: 'score' };
  /** 亞洲和其他地區分開預設（使用者 2026-12-29 要能自己調；歐美一晚 3,000 幾乎找不到）。家人改過的存在後端 FARE_SET.hdef */
  const REG = { near: ['台灣、亞洲', { pmax: 3000 }], far: ['歐美、紐澳', { pmax: 6000 }] }, DKEYS = ['kind', 'near', 'dist', 'pmin', 'pmax', 'rating', 'cls', 'cancel', 'need'];
  const ASIA = /台灣|臺灣|日本|韓|中國|香港|澳門|泰|越南|新加坡|馬來|印尼|菲律賓|柬埔寨|寮國|老撾|緬甸|汶萊|印度|斯里蘭卡|尼泊爾|不丹|孟加拉|蒙古|馬爾地夫|亞洲/;
  const region = (country) => (!country || ASIA.test(country) ? 'near' : 'far');
  const defOf = (reg, saved) => Object.assign({}, DEF, REG[reg][1], (saved || {})[reg]);
  const KIND = { hotel: ['一般飯店', '商務旅館、觀光飯店，睡覺為主'], apart: ['公寓・民宿', '像 Airbnb，多半有廚房、洗衣機'], both: ['兩種都看', '一次用 2 次查價'] };
  const NEAR = { big: '大車站附近', any: '任何車站附近', mid: '景點中間' }, DIST = [[0.4, '400 公尺'], [0.8, '800 公尺'], [1.5, '1.5 公里'], [3, '3 公里'], [0, '不限']];
  const RE = { kitchen: /kitchen|廚房/i, washer: /washer|washing machine|coin laundry|self.?(service )?laundry|laundromat|洗衣機|自助洗衣/i, breakfast: /breakfast|早餐/i, bath: /onsen|hot spring|hot tub|public bath|open.?air bath|溫泉|大浴場/i, parking: /parking|停車/i, wifi: /wi-?fi|無線/i };
  const NEED = { washer: '洗衣機', kitchen: '廚房', breakfast: '早餐', bath: '大浴場、溫泉', parking: '停車場', wifi: 'Wi-Fi' };
  const all = (h) => [].concat(h.amen || [], h.ess || [], (h.d && h.d.amen) || []).join('|');
  const has = (h, k) => RE[k].test(all(h));
  /** 三種：home＝整套公寓、民宿；apart＝公寓式飯店（飯店管理，房間有廚房）；hotel＝一般飯店 */
  const type = (h) => (/rental/i.test(h.type || '') || /entire|sleeps/i.test((h.ess || []).join('|')) ? 'home' : /apart|residence|condo|mimaru|kitchen|suites? with|公寓|アパート|コンドミニアム|レジデンス/i.test(h.name || '') || has(h, 'kitchen') ? 'apart' : 'hotel');
  const TYPE = { home: '整套公寓、民宿', apart: '公寓式飯店', hotel: '一般飯店' };
  const dist = (h, near) => (near === 'mid' ? h.km : near === 'any' ? (h.station ? h.station.km : null) : h.big ? h.big.km : h.station ? h.station.km : null);
  const free = (h) => (h.d && h.d.offers && h.d.offers.length ? h.d.offers.some((o) => o.free) : h.cancel ? true : null);
  /** 不符合哪些條件。查不到的資料不算不符合 */
  function fails(h, f) {
    const out = [], q = dist(h, f.near);
    if (f.kind === 'hotel' && type(h) === 'home') out.push('類型'); if (f.kind === 'apart' && type(h) === 'hotel') out.push('類型');
    if (f.dist && q != null && q > f.dist) out.push('距離'); if (f.pmin && h.price && h.price < f.pmin) out.push('價格'); if (f.pmax && h.price && h.price > f.pmax) out.push('價格');
    if (f.rating && h.rating && h.rating < f.rating) out.push('評分'); if (f.cls && h.cls && h.cls < f.cls) out.push('星級'); if (f.cancel && free(h) === false) out.push('免費取消');
    (f.need || []).forEach((k) => { if (!has(h, k)) out.push(NEED[k]); }); return out;
  }
  /** 條件跟上次查的比：放寬到 Google 沒給過的範圍，才需要重查 */
  const stale = (f, q) => !q || (f.city || '') !== (q.city || '') || (f.kind !== q.kind && q.kind !== 'both') || (!f.pmax && !!q.pmax) || (q.pmax && f.pmax > q.pmax) || (q.pmin || 0) > (f.pmin || 0) || (q.rating || 0) > (f.rating || 0) || (q.cls || 0) > (f.cls || 0) || (!!f.per && !!q.adults && f.per !== q.adults) || (!!q.cancel && !f.cancel);
  const med = (L) => { const s = L.filter((x) => x > 0).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
  const clamp = (x) => Math.max(0, Math.min(1, x)), say = (km) => (km < 1 ? Math.max(50, Math.round(km * 20) * 50) + ' 公尺' : Math.round(km * 10) / 10 + ' 公里');
  /** 推薦分數 0～100：交通 35、價格 25、評價 20、設備和條件 20。缺資料的那一項不算，用其他項的比例。回 {n, why:[優點], but:[要注意]} */
  function score(h, f, mid) {
    const P = [], why = [], but = [], q = dist(h, f.near), big = h.big && h.big.km;
    if (q != null) { const near = clamp(1 - (q - 0.2) / 1.8), go = h.km == null ? near : clamp(1 - (h.km - 0.5) / 6); P.push([35, near * 0.65 + go * 0.35]); if (q <= 0.5) why.push('離' + (f.near === 'mid' ? '景點中間' : (f.near === 'big' && h.big ? h.big : h.station).name) + '很近，' + say(q)); else if (q > 1.5) but.push('離車站 ' + say(q) + '，拖行李比較累'); if (f.near !== 'big' && big != null && big <= 0.6) why.push('大車站就在旁邊，好轉車'); }
    if (h.price && mid) { const r = h.price / mid; P.push([25, clamp(1.35 - r * 0.7)]); if (r <= 0.85) why.push('比這一帶的一般價便宜 ' + Math.round((1 - r) * 100) + '%'); else if (r >= 1.3) but.push('比這一帶的一般價貴 ' + Math.round((r - 1) * 100) + '%'); } else if (!h.price) but.push('這幾天沒有價格，可能客滿');
    if (h.rating) { const few = h.reviews < 50; P.push([20, clamp((h.rating - 3) / 1.6) * (few ? 0.75 : 1)]); if (h.rating >= 4.3 && !few) why.push('評分 ' + h.rating + '，' + Number(h.reviews).toLocaleString('en-US') + ' 則'); if (few) but.push('評論只有 ' + h.reviews + ' 則'); else if (h.rating < 3.7) but.push('評分偏低'); }
    const ex = [has(h, 'washer') && '洗衣機', has(h, 'kitchen') && '廚房', has(h, 'bath') && '大浴場', has(h, 'breakfast') && '早餐'].filter(Boolean); P.push([20, clamp(0.4 + ex.length * 0.2 + ((h.cls || 3) - 3) * 0.15)]); if (ex.length) why.push('有' + ex.join('、'));
    const d = h.d; if (d && d.bad && d.bad[0] && d.bad[0].bad / d.bad[0].all >= 0.4) but.push('「' + d.bad[0].n + '」負評多（' + d.bad[0].bad + ' / ' + d.bad[0].all + '）'); if (free(h) === true) why.push('可免費取消'); if (free(h) === false) but.push('不能免費取消');
    const w = P.reduce((m, p) => m + p[0], 0); return { n: Math.round(P.reduce((m, p) => m + p[0] * p[1], 0) / (w || 1) * 100), why: why.slice(0, 3), but: but.slice(0, 2) };
  }
  /** 篩選＋排序。now＝目前住的（永遠留著、不參加排名）→ {list, out（被擋掉的家數）, why:{原因:家數}} */
  function pick(L, f, now) {
    const mid = med(L.map((h) => h.price)), W = {}, keep = []; let out = 0;
    L.forEach((h) => { const x = h.name === now ? [] : fails(h, f); if (x.length) { out++; x.forEach((k) => (W[k] = (W[k] || 0) + 1)); return; } keep.push(Object.assign({ s: score(h, f, mid) }, h)); });
    const S = { score: (a, b) => b.s.n - a.s.n, price: (a, b) => (a.price || 9e9) - (b.price || 9e9), rating: (a, b) => (b.rating || 0) - (a.rating || 0), dist: (a, b) => (dist(a, f.near) ?? 99) - (dist(b, f.near) ?? 99) };
    keep.sort((a, b) => !a.price - !b.price || (S[f.sort] || S.score)(a, b)); return { list: keep, out, why: W, mid };
  }
  /** 價格走勢：[[日期, 每晚, 總價]] → {n, low, diff（跟上一次比）, first（跟第一次比）} */
  const trend = (h) => { const p = (h || []).map((x) => x[1]).filter(Boolean), z = p[p.length - 1]; return p.length < 2 ? { n: p.length, low: z || 0, diff: 0, first: 0 } : { n: p.length, low: Math.min(...p), diff: z - p[p.length - 2], first: z - p[0] }; };
  /* 住宿稅：只提醒「可能要另外付」，不寫金額（會變，而且每家收法不同）。資料 2026-12-28 查：日本 livejapan.com/ja/article-a0005857，歐洲 kayak.co.uk/news/tourist-tax、etoa.org/tourist-tax-rates。
   * 四國：香川縣還在討論制度，愛媛不在名單上 */
  const TAX = ['東京 大阪 京都 金澤 福岡 北九州 長崎 常滑 熱海 高山 下呂 弘前 松江 宮城 仙台 廣島 岐阜 湯河原 鳥羽 北海道 札幌 函館 小樽 旭川 長野 松本 輕井澤 白馬 熊本 宮崎 盛岡 那須 沖繩 那霸 石垣 宮古島 白濱 富士吉田 河口湖',
    '阿姆斯特丹 巴塞隆納 馬約卡 柏林 科隆 法蘭克福 杜塞道夫 羅馬 威尼斯 米蘭 佛羅倫斯 杜林 布拉格 薩爾茲堡 維也納 巴黎 土魯斯 布魯塞爾 愛丁堡 希臘 雅典 聖托里尼'];
  const tax = (city) => TAX.join(' ').split(' ').some((t) => String(city || '').includes(t));
  /** 各訂房網的搜尋頁，都帶日期和人數 */
  function links(h, q) {
    const n = encodeURIComponent(h.name + (q.city && !h.name.includes(q.city) ? ' ' + q.city : '')), ad = q.adults || 2, ch = q.children || 0, nt = Math.max(1, Math.round((new Date(q.co) - new Date(q.ci)) / 864e5));
    return [['Google 比價', 'https://www.google.com/travel/search?hl=zh-TW&gl=tw&curr=TWD&q=' + n + '&checkin=' + q.ci + '&checkout=' + q.co + '&adults=' + ad], ['Booking', 'https://www.booking.com/searchresults.zh-tw.html?ss=' + n + '&checkin=' + q.ci + '&checkout=' + q.co + '&group_adults=' + ad + '&group_children=' + ch + '&no_rooms=1'],
      ['Agoda', 'https://www.agoda.com/zh-tw/search?textToSearch=' + n + '&checkIn=' + q.ci + '&checkOut=' + q.co + '&los=' + nt + '&adults=' + ad + '&children=' + ch + '&rooms=1']].concat(type(h) === 'home' ? [['Airbnb', 'https://www.airbnb.com.tw/s/' + encodeURIComponent(q.city || '') + '/homes?checkin=' + q.ci + '&checkout=' + q.co + '&adults=' + ad]] : []);
  }
  /** 存進行程的精簡資料 */
  /** 一共要幾間：整套公寓看它睡幾個人，其他照「一間住幾位」 */
  const rooms = (n, per, h) => Math.max(1, Math.ceil(n / Math.max(1, (h && (h.type === 'home' || type(h) === 'home') && +h.sleeps) || per || 2)));
  const snap = (h, q, at) => { const f = ((h.d && h.d.offers) || []).filter((o) => o.tot), o = f[0]; return { price: h.price || null, total: (o && o.tot) || h.total || null, cls: h.cls || null, rating: h.rating || null, reviews: h.reviews || 0, img: h.img || '', type: type(h), token: h.token || '', big: h.big || null, station: h.station || null, amen: Object.keys(NEED).filter((k) => has(h, k)), by: o ? o.s : '', url: o ? o.url : '', free: o ? o.free : '', at: at || '', en: h.name, sleeps: h.sleeps || 0, ci: q.ci, co: q.co }; };
  const api = { DEF, REG, DKEYS, region, defOf, KIND, NEAR, DIST, NEED, TYPE, type, has, dist, free, fails, stale, score, pick, trend, tax, links, snap, rooms, say, med };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_HOTEL = api;
})(typeof window !== 'undefined' ? window : globalThis);
