const test = require('node:test'), A = require('node:assert'), F = require('../../js/lib/footprint.js');
const T = (id, d) => ({ id, data: d }), S = (trip, name, lat, lng, x) => ({ trip, data: Object.assign({ name, lat, lng, day: 1, cat: '城・史蹟' }, x) });
const base = { places: [], visits: [], members: [], today: '2026-12-25' }, nm = (k, o, st) => Object.keys(o).filter((i) => !st || o[i].st === st).map((i) => F.name(k, i)).sort();
test('世界、47 個都道府縣、22 個縣市都在', () => { A.equal(F.G.J.r.length, 47); A.equal(F.G.T.r.length, 22); A.ok(F.G.W.r.length > 200); });
test('位置對到正確的縣市，小島和被包住的市也要對', () => {
  for (const [k, la, ln, n] of [['J', 34.69, 135.5, '大阪府'], ['J', 26.21, 127.68, '沖繩縣'], ['J', 34.46, 133.99, '香川縣'], ['T', 22.99, 120.2, '台南市'], ['T', 24.8, 120.97, '新竹市'], ['T', 24.44, 118.35, '金門縣'], ['T', 26.16, 119.95, '連江縣'], ['W', 1.29, 103.85, '新加坡'], ['W', 21.28, -157.8, '美國'], ['W', 25.04, 121.5, '台灣']]) A.equal(F.name(k, F.at(k, la, ln)), n);
  A.equal(F.at('J', 0, 0), ''); A.equal(F.at('J', null, null), '');
});
test('過境、機場、沒去成的不算；沒有座標用城市名稱', () => {
  const r = F.collect(Object.assign({}, base, { trips: [T('a', { country: '日本', city: '京都大阪', start: '2026-12-05', end: '2026-12-13', stage: 'review' }), T('b', { country: '日本', city: '松山', start: '2027-04-03', end: '2027-04-10', stage: 'plan' }), T('c', { country: '奧地利、德國、捷克', city: '維也納', start: '2026-02-16', stage: 'review' })],
    stops: [S('b', '高雄小港機場', 22.57, 120.35, { cat: '交通據點' }), S('b', '松山城', 33.845, 132.765), S('b', '東寺', 34.98, 135.747, { day: 0 }), S('c', '曼谷轉機', 13.7, 100.75)] }));
  A.deepEqual(nm('W', r.W), ['奧地利', '德國', '捷克', '日本'].sort()); A.deepEqual(nm('J', r.J, 'been'), ['京都府', '大阪府'].sort()); A.deepEqual(nm('J', r.J, 'plan'), ['愛媛縣']); A.deepEqual(nm('T', r.T), []);
});
test('自己補的紀錄、年份和成員篩選', () => {
  const D = Object.assign({}, base, { trips: [T('a', { country: '韓國', start: '2024-11-10', stage: 'review' })], stops: [], members: [{ trip: 'a', data: { name: '甲' } }], visits: [{ id: 'v', data: { country: 'TWN', regions: ['TW-NAN'], year: '2019', who: '乙' } }] });
  A.deepEqual(nm('T', F.collect(D).T), ['南投縣']); A.deepEqual(nm('W', F.collect(D, { year: '2024' }).W), ['韓國']); A.deepEqual(nm('W', F.collect(D, { who: '乙' }).W), ['台灣']);
});
