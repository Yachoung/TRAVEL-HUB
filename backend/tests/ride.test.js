const test = require('node:test'), A = require('node:assert'), R = require('../../js/lib/ride.js'), P = require('../../js/lib/dayplan.js'), C = require('../../js/lib/costs.js');
const S = (id, day, order, x) => ({ id, data: Object.assign({ name: id, day, order, stay: 60, lat: 33 + order / 10, lng: 133 }, x) }), mode = (Q, L) => L.map((s) => Q.leg[s.id].mode).join();
const km = (a, b) => Math.hypot(a.lat - b.lat, a.lng - b.lng) * 111, PP = { km, est: (a, b) => (km(a, b) * 1.3 <= 1.2 ? { mode: '走路', min: 5, steps: 500 } : { mode: '電車／巴士', min: 40, steps: 900 }), real: () => null, same: () => true };
test('沒選過：全部照舊，查好的班次沿用', () => { const L = [S('a', 1, 1), S('b', 1, 2, { move: { mode: '特急', min: 50, note: '08:00 → 08:50' } })], Q = R.resolve(L, 1, {}); A.equal(mode(Q, L), 'transit,transit'); A.ok(Q.leg.b.keep); A.ok(R.plain(Q, 1, L)); });
test('租車後到還車前全部開車，跨天延續；前後照當天', () => {
  const L = [S('a', 1, 1), S('out', 1, 2, { rent: 'out' }), S('b', 1, 3), S('c', 2, 1), S('d', 3, 1), S('in', 3, 2, { rent: 'in' }), S('e', 3, 3)], Q = R.resolve(L, 4, { go: { 3: 'bus' } });
  A.equal(mode(Q, L), 'transit,transit,car,car,car,car,bus'); A.deepEqual([Q.back[1].mode, Q.back[2].mode, Q.back[3].mode, Q.back[4].mode], ['car', 'car', 'bus', 'transit']); A.equal(Q.warn.length, 0);
});
test('有租車點的旅程，租車前選自駕先照大眾運輸；沒還車要提醒', () => { const L = [S('a', 1, 1), S('out', 2, 1, { rent: 'out' })], Q = R.resolve(L, 2, { go: { 1: 'car' } }); A.equal(Q.leg.a.mode, 'transit'); A.ok(Q.warn.some((w) => /還沒有放還車點/.test(w.text)) && Q.warn.some((w) => /沒有在租車期間/.test(w.text))); });
test('搭船：車不上船，島上大眾運輸，搭船回來再開車', () => { const sh = { move: { mode: '渡輪', min: 60, note: '' } }, L = [S('a', 1, 1), S('i', 1, 2, sh), S('j', 1, 3), S('k', 1, 4, sh), S('m', 1, 5)], Q = R.resolve(L, 1, { go: { 1: 'car' } }); A.equal(mode(Q, [L[0], L[2], L[4]]), 'car,transit,car'); A.ok(Q.leg.i.keep && Q.leg.k.keep); });
test('只搭公車，但查好的是電車：沿用並標出來', () => { const L = [S('a', 1, 1), S('b', 1, 2, { move: { mode: '特急 1 號', min: 50 } })], Q = R.resolve(L, 1, { go: { 1: 'bus' } }); A.ok(Q.leg.b.keep); A.equal(Q.leg.b.off, '電車'); });
test('單獨改一段優先', () => { const L = [S('a', 1, 1), S('b', 1, 2, { go: 'taxi', move: { mode: '特急', min: 50 } })], Q = R.resolve(L, 1, {}); A.equal(Q.leg.b.mode, 'taxi'); A.ok(!Q.leg.b.keep); });
test('開車不用班次時間；停車 5 分；走去附近後要先走回停車處', () => {
  const H = { name: '住宿', lat: 33, lng: 133 }, L = [S('a', 1, 1, { lat: 33.2 }), S('b', 1, 2, { lat: 33.204, move: { mode: '電車', min: 99, note: '' } }), S('c', 1, 3, { lat: 33.4 })], Q = R.resolve(L, 1, { go: { 1: 'car' } }), r = P.day(L, [], H, R.maker(PP, Q, 1, H, () => 0), H).routes[0];
  A.ok(r.rows[0].leg.car && /含停車 5 分/.test(r.rows[0].leg.note)); A.ok(r.rows[1].leg.walk); A.ok(/先走回停車處/.test(r.rows[2].leg.note)); A.ok(r.back.car);
  A.deepEqual(r.rows.map((x) => R.how(x.leg)), ['driving', 'walking', 'driving']);
});
test('Google 有開車時間就用，沒有才估', () => { const H = { lat: 33, lng: 133 }, L = [S('a', 1, 1, { lat: 33.5, rt: { mode: 'DRIVE', min: 57, km: 58, noTransit: true } })], r = P.day(L, [], H, R.maker(PP, R.resolve(L, 1, { go: { 1: 'car' } }), 1, H, () => 0), null).routes[0]; A.equal(r.rows[0].leg.min, 62); A.ok(!/估算/.test(r.rows[0].leg.note)); });
test('重排時間：訂位不動、三餐來得及就留、景點不早於 9 點、前面的不動', () => {
  const L = [S('a', 1, 1, { arrive: '07:00' }), S('b', 1, 2, { arrive: '10:00' }), S('m', 1, 3, { arrive: '12:00', k: 'food' }), S('t', 1, 4, { arrive: '15:00', needBook: true }), S('z', 1, 5, { arrive: '17:00' })], Q = R.resolve(L, 1, { go: { 1: 'car' } }), eta = () => [420, 480, 660, 800, 960], kind = (x) => x.k || 'sight', book = (i, x) => !!x.needBook;
  A.deepEqual(R.retime(L, Q, eta, book, kind, 1).map((s) => s.data.arrive), ['07:00', '09:00', '12:00', '15:00', '']); A.equal(R.retime(L, Q, eta, book, kind, 4)[1].data.arrive, '10:00'); A.equal(L[1].data.arrive, '10:00');
});
test('換順序：只換可以動的，找到比較短的', () => { const L = [S('h', 1, 1, { lat: 33 }), S('x', 1, 2, { lat: 33.9 }), S('y', 1, 3, { lat: 33.1 }), S('e', 1, 4, { lat: 34, needBook: true })], Q = R.resolve(L, 1, { go: { 1: 'car' } }), idx = R.free(L, Q, (i, x) => !!x.needBook, () => 'sight'); A.deepEqual(idx, [1, 2]); A.deepEqual(R.shorten(L, idx, km, null, null).map((s) => s.id), ['h', 'y', 'x', 'e']); });
test('租車費用：日本估油錢，其他列成還沒有價格；填了就用填的', () => { const b = R.bills({ km: 300, parks: 4, rent: true, days: 2 }, { rent: { amt: 9000, cur: 'JPY' } }, '日本'); A.deepEqual(b.map((x) => x.amt), [9000, 3500, undefined, undefined]); const r = C.build({ n: 2, fx: { TWD: 1, JPY: 0.2 }, stays: [], legs: [], stops: [], plans: [], paid: [], passes: [], est: () => null, days: 2, cars: b }); A.equal(r.by.car.sum, 2500); A.equal(r.by.car.miss, 2); A.deepEqual(R.bills({ km: 0 }, null, '日本'), []); });
