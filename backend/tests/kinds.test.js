const test = require('node:test'), A = require('node:assert'), K = require('../../js/lib/kinds.js'), X = require('../../js/lib/taxonomy.js');
test('種類：每個小類都有歸屬，購物包含商店街、百貨、市場', () => {
  Object.keys(X.CATS).filter((c) => !['住宿', '交通據點', '其他'].includes(c)).forEach((c) => A.ok(K.of(c), c)); ['商店街', '百貨・商場', '市場', '伴手禮'].forEach((c) => A.equal(K.of(c), 'shop'));
  A.equal(K.of(X.catOf('寺社', '')), 'temple'); A.deepEqual(K.chips({ temple: 2 }, false).map((c) => c.t), ['教堂・寺廟', '餐廳', '咖啡廳', '購物']);
});
test('Google 類型對到小類；不是店家的不硬塞', () => { A.equal(K.ofGoogle('swiss_restaurant', 'eat'), '餐廳'); A.equal(K.ofGoogle('coffee_shop', 'eat'), '咖啡甜點'); A.equal(K.ofGoogle('department_store'), '百貨・商場'); A.equal(K.ofGoogle('museum', 'eat'), ''); A.equal(K.typeOf('商店街'), '購物'); });
test('貼上的文字：店名＋連結、好幾個連結、只有店名', () => {
  A.deepEqual(K.split('老城餐廳\nhttps://maps.app.goo.gl/a'), [{ url: 'https://maps.app.goo.gl/a', name: '老城餐廳' }]); A.equal(K.split('https://a.b/1 https://a.b/2 https://a.b/1').length, 2); A.deepEqual(K.split(' 一蘭  本店 '), [{ q: '一蘭 本店' }]); A.deepEqual(K.split(''), []);
  A.ok(K.isMap('https://maps.app.goo.gl/x') && K.isMap('https://www.google.co.jp/maps/place/x') && !K.isMap('https://example.com/maps'));
});
