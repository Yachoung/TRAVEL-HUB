// 伴手禮：貼網址、截圖自動填；捷徑收到只講商品的貼文
const test = require('node:test'), A = require('node:assert/strict'), fake = require('./fake.js');
function mk(ai, page, o) {
  o = o || {}; const st = { sent: [] }, f = fake({ fetch: (u, q) => {
    if (/generativelanguage/.test(u)) { st.sent.push(JSON.parse(q.payload)); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(ai) }] } }] }) }; }
    if (/\.jpg$/.test(u)) return { getResponseCode: () => o.imgCode || 200, getBlob: () => ({ getContentType: () => o.imgType || 'image/jpeg', getBytes: () => Buffer.alloc(900, 1) }) };
    return { getResponseCode: () => o.code || 200, getContentText: (cs) => (cs ? (o.enc || page) : page) };
  } }); f.st = st; return f;
}
const PG = '<html><head><title>站名</title><script type="application/ld+json">{"@graph":[{"@type":["Product"],"name":"きのこの山","image":["/a.jpg"],"offers":{"@type":"Offer","price":"1238.00","priceCurrency":"JPY"}}]}</script></head><body><main>きのこの山 1,238円（税込）人気</main></body></html>';
const IT = (x) => Object.assign({ name: '香菇山巧克力', local: 'きのこの山', price: '1,238円', cat: '零食', where: '7-ELEVEN', country: '日本', note: '' }, x), U = 'https://a.example/p?id=1&utm_source=x';
const read = (it, page, o) => { const f = mk({ items: [].concat(it) }, page || PG, o); return Object.assign(f.call('gift.read', { url: U }), { f }); };

test('商品網頁：讀到名稱、價格和商品圖，網址去掉追蹤碼', () => {
  const r = read(IT()); A.equal(r.items[0].name, '香菇山巧克力'); A.deepEqual([r.items[0].cost.amt, r.items[0].cost.cur], [1238, 'JPY']); A.match(r.img, /^data:image\/jpeg;base64,/); A.equal(r.url, 'https://a.example/p?id=1');
  A.match(r.f.st.sent[0].contents[0].parts[0].text, /網站標示的售價：1238\.00 JPY/); A.equal(r.f.docs('souvenir').length, 0);
});
test('價格在網頁上找不到就不填；只對到一部分數字也不算', () => {
  A.equal(read(IT({ price: '999円' })).items[0].price, ''); A.equal(read(IT({ price: '238円' })).items[0].price, ''); A.equal(read(IT({ price: '１，２３８円' })).items[0].cost.amt, 1238); A.equal(read(IT({ price: '約略' })).items[0].cost, null);
});
test('種類亂寫歸其他；含肉零食和藥品會提醒；同名只留一個', () => {
  A.equal(read(IT({ cat: '怪' })).items[0].cat, '其他'); A.deepEqual(read(IT({ name: '黑毛和牛肉乾', cat: '食品' })).items[0].carry, ['含肉，不能帶回台灣']); A.match(read(IT({ name: '眼藥水', cat: '藥品保健' })).items[0].carry[0], /12 瓶/); A.deepEqual(read(IT({ name: '牛乳石鹼香皂', cat: '用品' })).items[0].carry, []); A.equal(read([IT(), IT()]).items.length, 1);
});
test('讀不到的網站說清楚；圖抓不到照樣給資料；日文舊編碼會重讀', () => {
  A.throws(() => read(IT(), PG, { code: 403 }), /改用截圖/); A.throws(() => read(IT(), '<html><head><title>Robot Check</title></head><body>x</body></html>'), /改用截圖/); A.throws(() => read(IT(), '<html></html>'), /改用截圖/); A.throws(() => read([]), /改用截圖/);
  A.equal(read(IT(), PG, { imgCode: 404 }).img, ''); A.equal(read(IT(), PG, { imgType: 'text/html' }).img, '');
  const r = read(IT({ price: '500円' }), '<meta charset="Shift_JIS"><title>???</title>', { enc: '<meta charset="Shift_JIS"><title>お菓子</title><body>500円</body>' }); A.equal(r.items[0].cost.amt, 500); A.match(r.f.st.sent[0].contents[0].parts[0].text, /お菓子/);
});
test('截圖：一次多項；價格沒有原文可對，照 AI 讀到的；YouTube 請去影片文章；只能看的人不能用', () => {
  const f = mk({ items: [IT(), IT({ name: 'B 餅乾', price: '￥300' })] }); const r = f.call('gift.read', { images: ['data:image/jpeg;base64,AAAA'] }); A.equal(r.items.length, 2); A.equal(r.img, ''); A.equal(f.st.sent[0].contents[0].parts.length, 2);
  A.throws(() => f.call('gift.read', {}), /請貼網址/); A.throws(() => f.call('gift.read', { url: 'https://youtu.be/abc' }), /影片文章/); f.sheets.tokens.rows.push(['VW', 'p', 'viewer', '', '']); A.throws(() => f.call('gift.read', { url: U }, 'VW'), /權限/);
});
test('捷徑：只講商品沒講店名，也會進伴手禮；同名不重複', () => {
  const f = mk({ country: '日本', places: [], goods: [{ name: '香菇山巧克力', price: '238円', where: '7-ELEVEN' }] }), a = f.call('quick.add', { text: '超商必買 きのこの山', url: 'https://www.threads.net/x' }); A.match(a.msg, /伴手禮 1 項/); const d = f.docs('souvenir')[0].data; A.deepEqual([d.shop, d.cost.amt, d.cost.cur, d.source], ['7-ELEVEN', 238, 'JPY', 'shortcut']);
  f.call('quick.add', { text: '超商必買 きのこの山' }); A.equal(f.docs('souvenir').length, 1); A.match(mk({ places: [] }).call('quick.add', { text: '沒有東西' }).msg, /沒有找到/);
});

test('日文名稱會再翻一次；原文留在當地名稱；翻不成就留原文', () => {
  const go = (a) => { let n = 0; const f = fake({ fetch: (u, q) => (/generativelanguage/.test(u) ? { getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(n++ ? { a } : { items: [IT({ name: '宇治抹茶クッキー', local: '宇治抹茶クッキー', note: '上品な香り' }), IT()] }) }] } }] }) } : { getResponseCode: () => 200, getContentText: () => PG }) }); return { r: f.call('gift.read', { url: U, noImg: 1 }).items, n: () => n }; };
  const a = go([{ i: 0, name: '宇治抹茶餅乾', note: '香氣高雅' }, { i: 9, name: 'x' }]); A.deepEqual([a.r[0].name, a.r[0].local, a.r[0].note, a.r[1].name], ['宇治抹茶餅乾', '宇治抹茶クッキー', '香氣高雅', '香菇山巧克力']); A.equal(a.n(), 2);
  A.equal(go([{ i: 0, name: '抹茶クッキー' }]).r[0].name, '宇治抹茶クッキー');
});
