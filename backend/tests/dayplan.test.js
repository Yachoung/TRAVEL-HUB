const test = require('node:test'), A = require('node:assert'), P = require('../../js/lib/dayplan.js'), K = require('../../js/lib/checks.js');
const S = (id, order, x) => ({ id, data: Object.assign({ name: id, order, stay: 60, lat: 1, lng: 1 }, x) }), base = { lat: 1, lng: 1 }, fn = { leg: () => ({ min: 20, steps: 500 }), steps: () => 1000 };
const TR = [{ id: 'A', data: { name: 'A' } }, { id: 'B', data: { name: 'B' } }];
test('自動算時間', () => { const r = P.day([S('a', 1), S('b', 2)], [], base, fn).routes[0]; A.deepEqual(r.rows.map((x) => P.T(x.arrive)), ['09:50', '11:10']); A.equal(P.T(r.end), '12:30'); A.equal(r.steps, 1500 + 1500 * 2 + 500); });
test('第一站約好時間，往前推出門時間', () => A.equal(P.T(P.day([S('a', 1, { arrive: '08:30' })], [], base, fn).routes[0].start), '08:10'));
test('趕不上約好的時間會標出來', () => { const r = P.day([S('a', 1), S('b', 2, { arrive: '11:00' })], [], base, fn).routes[0].rows[1]; A.ok(r.late); A.equal(r.arrive, 660); });
test('分開走：各走各的，會合點等最晚的那條', () => {
  const d = P.day([S('a', 1, { track: 'A', stay: 300 }), S('b', 2, { track: 'B' }), S('m', 3)], TR, base, fn);
  A.deepEqual(d.routes.map((r) => r.rows.map((x) => x.s.id)), [['a', 'm'], ['b', 'm']]); A.deepEqual(d.meets, ['m']);
  A.equal(d.routes[1].rows[1].arrive, d.routes[0].rows[1].arrive); A.equal(P.T(d.routes[0].rows[1].arrive), '15:10');
});
test('沒定位的站不猜距離', () => { const r = P.day([S('a', 1), S('x', 2, { lat: null }), S('b', 3)], [], base, fn).routes[0].rows; A.equal(r[1].leg, null); A.ok(r[1].unknown); A.equal(r[2].leg.min, 20); });
test('接到檢查小幫手：會合遲到抓得到，步數不重複算', () => {
  const d = P.day([S('a', 1, { track: 'A', stay: 600 }), S('b', 2, { track: 'B' }), S('m', 3, { arrive: '18:30' })], TR, base, fn);
  const r = K.run(P.forChecks(d, { date: '2026-12-10', limits: { A: 3000, B: 99999 }, booked: () => false, open: () => false }));
  A.ok(r.some((x) => x.title === '會合會遲到' && x.route === 'A')); A.ok(!r.some((x) => x.title === '會合會遲到' && x.route === 'B')); A.ok(r.some((x) => x.title === '步數超過上限' && /5,000/.test(x.detail) && x.route === 'A')); A.equal(r.find((x) => x.title === '趕不上').id, 'm');
});
