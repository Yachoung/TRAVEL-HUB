const test = require('node:test'), A = require('node:assert'), F = require('../../js/lib/flight.js');
const R = (id, a, l, hub) => ({ id, name: id, arrive: a * 60, leave: l * 60, hub }), jp = (f) => ({ country: '日本', flight: f });
test('沒填航班：只提醒，不當成錯誤（不會鎖住）', () => {
  const r = F.check({ d: jp(), n: 5, first: { rows: [R('a', 14, 15)] }, last: { rows: [R('b', 9, 10)] } });
  A.deepEqual(r.map((x) => [x.day, x.level]), [[1, '提醒'], [5, '提醒']]); const e = F.edges(jp()); A.equal(F.T(e.start), '14:00'); A.equal(F.T(e.end), '13:00');
});
test('填了航班：第一天太早、玩到太晚、最後一天來不及，都要講', () => {
  const r = F.check({ d: jp({ in: '17:30', out: '11:00' }), n: 5, first: { rows: [R('早', 14, 15), R('晚', 21, 23)] }, last: { rows: [R('b', 7, 7.5), R('c', 8, 10)] } });
  A.deepEqual(r.map((x) => [x.day, x.title, x.ids || null]), [[1, '第一天飛機還沒到', null], [1, '第一天排太滿', ['晚']], [5, '會趕不上飛機', ['c']]]);
});
test('有自己排機場那一站，就照他的；國內和已結束的不提醒', () => {
  A.equal(F.check({ d: jp({ in: '17:30' }), n: 2, first: { rows: [R('機場', 14, 15, true)] }, last: { rows: [R('機場', 14, 15, true)] } }).length, 0);
  A.equal(F.check({ d: { country: '台灣' }, n: 2, first: { rows: [R('a', 8, 9)] }, last: { rows: [R('a', 8, 23)] } }).length, 0);
  A.equal(F.check({ d: jp(), n: 2, past: true, first: { rows: [R('a', 8, 9)] }, last: null }).length, 0);
});
