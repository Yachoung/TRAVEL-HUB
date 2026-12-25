const test = require('node:test'), A = require('node:assert'), K = require('../../js/lib/maptiles.js');
const TK = { lat: 34.343, lng: 134.046 }, MY = { lat: 33.845, lng: 132.765 };
test('圖磚編號跟標準一樣', () => { A.equal(K.x(139.7671, 15), 29105); A.equal(K.y(35.6812, 15), 12903); A.equal(K.x(0, 0), 0); });
test('國家：台灣、韓國、日本、越南分得開', () => { A.equal(K.setOf({ lat: 22.58, lng: 120.35 }), 'tw'); A.equal(K.setOf({ lat: 37.55, lng: 126.98 }), 'kr'); A.equal(K.setOf({ lat: 35.16, lng: 129.16 }), 'kr'); A.equal(K.setOf(TK), 'jp'); A.equal(K.setOf({ lat: 33.59, lng: 130.4 }), 'jp'); A.equal(K.setOf({ lat: 26.21, lng: 127.68 }), 'jp'); A.equal(K.setOf({ lat: 16.05, lng: 108.2 }), 'vn'); A.equal(K.setOf({ lat: 48.2, lng: 16.37 }), ''); });
test('範圍越大圖磚越多，不重複', () => { const n = ['s', 'm', 'l'].map((k) => K.tiles(K.trip([TK, MY], k))); A.ok(n[0].length < n[1].length && n[1].length < n[2].length, n.map((x) => x.length)); A.equal(new Set(n[2]).size, n[2].length); A.ok(n[2].length < 30000); });
test('點在下載範圍裡才算有', () => { const p = K.trip([TK], 's'); A.ok(K.covers(p, [TK])); A.ok(!K.covers(p, [TK, MY])); A.ok(!K.covers(p, [])); });
test('離很遠的兩區不會連成一大片', () => A.equal(K.groups([TK, MY, { lat: 34.35, lng: 134.05 }], 60).length, 2));
test('相鄰的合併下載，太遠或太大就分開', () => { const c = K.chunks([{ o: 100, n: 10 }, { o: 0, n: 90 }, { o: 5000, n: 10 }], 50, 1000); A.deepEqual(c.map((q) => [q.o, q.n, q.items.length]), [[0, 110, 2], [5000, 10, 1]]); });
