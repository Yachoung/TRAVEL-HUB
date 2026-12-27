const test = require('node:test'), A = require('node:assert'), F = require('../../js/lib/footprint.js');
const T = (id, d) => ({ id, data: d }), S = (trip, name, lat, lng, x) => ({ trip, data: Object.assign({ name, lat, lng, day: 1, cat: '城・史蹟' }, x) });
const base = { places: [], visits: [], members: [], today: '2026-12-25' }, nm = (k, o, st) => Object.keys(o).filter((i) => !st || o[i].st === st).map((i) => F.name(k, i)).sort();
test('世界、47 個都道府縣（北海道分 14 區）、22 個縣市都在', () => { A.equal(F.G.J.r.length, 60); A.equal(new Set(F.G.J.r.map((x) => x[0].slice(0, 5))).size, 47); A.equal(F.G.T.r.length, 22); A.ok(F.G.W.r.length > 200); });
test('位置對到正確的縣市，小島和被包住的市也要對', () => {
  for (const [k, la, ln, n] of [['J', 34.69, 135.5, '大阪府'], ['J', 26.21, 127.68, '沖繩縣'], ['J', 41.763, 140.704, '函館・渡島'], ['J', 41.97, 140.67, '函館・渡島'], ['J', 43.06, 141.35, '札幌・石狩'], ['J', 43.19, 141.0, '小樽・二世谷・後志'], ['J', 43.34, 142.38, '旭川・富良野・上川'], ['J', 42.98, 144.38, '釧路'], ['J', 40.82, 140.74, '青森縣'], ['J', 34.46, 133.99, '香川縣'], ['T', 22.99, 120.2, '台南市'], ['T', 24.8, 120.97, '新竹市'], ['T', 24.44, 118.35, '金門縣'], ['T', 26.16, 119.95, '連江縣'], ['W', 1.29, 103.85, '新加坡'], ['W', 21.28, -157.8, '美國'], ['W', 25.04, 121.5, '台灣']]) A.equal(F.name(k, F.at(k, la, ln)), n);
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
test('相簿：只有照片的旅程也算去過；經過、機場、出國那天在台灣拍的不算', () => {
  const al = (o) => Object.assign({ folder: o.name, start: '2018-03-18', end: '2018-03-25' }, o), D = Object.assign({}, base, { stops: [], trips: [T('eu', { name: '歐洲', country: '奧地利、德國、捷克', start: '2026-02-16', end: '2026-03-01', stage: 'review' })], albums: [
    al({ name: '九州', pts: [[33.59, 130.4, 40], [32.8, 130.7, 30], [33.2, 130.3, 1], [33.59, 130.45, 20], [22.63, 120.3, 12]] }), al({ name: '馬來西亞', start: '2019-09-20', end: '2019-09-23', pts: [[3.15, 101.71, 47]] }),
    al({ name: '奧德捷', start: '2026-02-16', end: '2026-03-01', pts: [[48.2, 16.37, 99], [13.75, 100.5, 30]] }), al({ name: '函館', start: '2023-08-12', end: '2023-08-19', pts: [[41.76, 140.7, 90], [41.77, 140.82, 9], [38.26, 140.88, 4]] })] }), r = F.collect(D);
  A.deepEqual(nm('W', r.W, 'been'), ['奧地利', '德國', '捷克', '日本', '馬來西亞'].sort()); A.deepEqual(nm('J', r.J), ['函館・渡島', '熊本縣', '福岡縣'].sort()); A.equal(F.prefs(r.J, 'been'), 3); A.deepEqual(nm('T', r.T), []);
  A.deepEqual(nm('W', F.collect(D, { year: '2019' }).W), ['馬來西亞']); A.deepEqual(r.W.AUT.trips, ['eu']);
});
test('舊紀錄只寫北海道：列得出來、算 1 個，不會整塊塗滿', () => {
  const r = F.collect(Object.assign({}, base, { stops: [], trips: [T('a', { country: '日本', city: '北海道', start: '2020-01-01', stage: 'review' }), T('b', { country: '日本', city: '函館', start: '2023-08-12', stage: 'review' })] })); A.deepEqual(Object.keys(r.J).sort(), ['JP-01', 'JP-01-06']); A.equal(F.prefs(r.J, 'been'), 1);
});
test('市區町村：座標對到市，照片和行程都算；沒載入輪廓也不會壞', () => {
  A.equal(F.city(33.59, 130.4), ''); F.setCity(require('../../js/lib/geo_city.js'));
  for (const [la, ln, n] of [[33.59, 130.4, '福岡市'], [41.77, 140.72, '函館市'], [41.98, 140.67, '七飯町'], [36.35, 138.63, '輕井澤町'], [35.71, 139.8, '台東區'], [26.21, 127.68, '那霸市'], [34.99, 135.78, '京都市']]) A.equal(F.cityName(F.city(la, ln)), n);
  const r = F.collect(Object.assign({}, base, { trips: [T('a', { name: 'x', country: '日本', city: '京都', start: '2026-12-05', end: '2026-12-13', stage: 'review' })], stops: [S('a', '清水寺', 34.995, 135.785)], albums: [{ folder: 'k', name: 'k', start: '2018-03-18', end: '2018-03-25', pts: [[32.79, 130.74, 9], [33.27, 131.37, 1]] }] }));
  A.deepEqual(Object.keys(r.C).map(F.cityName).sort(), ['京都市', '熊本市'].sort()); F.C = null; A.ok(true);
});

test('馬來西亞只去西馬：東馬不塗；兩邊都去才全塗；手動補的沒有位置就整個塗', () => {
  const run = (pts) => F.collect({ trips: [], stops: [], places: [], visits: [], today: '2026-12-27', albums: [{ folder: 'm', name: 'm', start: '2019-09-20', end: '2019-09-23', pts }] }).W.MYS.parts;
  const w = run([[3.15, 101.71, 40], [2.2, 102.25, 7]]), b = run([[5.98, 116.07, 40]]); A.equal(w.length, 1); A.equal(b.length, 1); A.notDeepEqual(w, b); A.equal(run([[3.15, 101.71, 40], [5.98, 116.07, 40]]).length, 2);
  const v = F.collect({ trips: [], stops: [], places: [], albums: [], visits: [{ id: 'v', data: { country: 'MYS', year: '2019' } }], today: '2026-12-27' }).W.MYS; A.deepEqual(v.parts, []);
});
