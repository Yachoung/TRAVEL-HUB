const test = require('node:test'), assert = require('node:assert'), C = require('../../js/lib/tripcheck.js'), check = require('../../tools/check-trip.js');
const A = { name: '甲', lat: 33.838, lng: 132.761 }, B = { name: '乙', lat: 34.346, lng: 134.048 };
const row = (id, kind, lat, lng, a, l, x) => Object.assign({ id, name: id, kind, lat, lng, arrive: a, leave: l, eta: a, leg: { min: 20, set: false } }, x);
const day = (d, start, end, rows, x) => Object.assign({ day: d, start, end, swap: !!(start && end && start !== end), last: false, out: 540, home: 1140, back: null, rows }, x);
const T = (days, bases, n) => C.run({ n: n || days.length + 1, bases: bases || [], days }).map((c) => c.day + c.title);
const near = (x) => row('景點', 'sight', 33.84, 132.77, 560, 860, x);

test('正常的一天沒有問題', () => assert.deepEqual(T([day(1, A, A, [near()]), day(2, A, A, [near()])]), []));
test('晚上沒有住宿；整趟都沒有只說一次；過夜車不算', () => {
  assert.ok(T([day(1, A, A, [near()]), day(2, A, null, [near()])]).includes('2沒有設定住宿'));
  assert.deepEqual(T([day(1, null, null, [near()]), day(2, null, null, [near()])]), ['1沒有設定住宿']);
  assert.ok(!T([day(1, A, null, [near(), row('夜車', 'move', 33.84, 132.77, 1300, 1400)])]).includes('1沒有設定住宿'));
});
test('前一晚和今天出發點不同', () => assert.ok(T([day(1, A, A, [near()]), day(2, B, B, [row('b', 'sight', 34.34, 134.04, 560, 860)])]).includes('2跟前一天接不起來')));
test('遠距離沒寫交通方式＝瞬移', () => {
  const far = (set) => T([day(1, A, B, [row('高松', 'hotel', 34.346, 134.048, 700, 710, { leg: { min: 200, set } })])]);
  assert.ok(far(false).includes('1沒寫怎麼過去')); assert.ok(!far(true).includes('1沒寫怎麼過去'));
});
test('換飯店：先玩再放行李、放完跑太遠', () => {
  const set = { leg: { min: 200, set: true } }, h = row('新飯店', 'hotel', 34.346, 134.048, 800, 810, set), ko = row('琴平', 'sight', 34.187, 133.81, 600, 700, set);
  assert.ok(T([day(1, A, B, [ko, h])]).includes('1還沒放行李就去玩')); assert.ok(T([day(1, A, B, [h, ko])]).includes('1換飯店當天跑太遠'));
  assert.deepEqual(T([day(1, A, B, [h, row('栗林', 'sight', 34.33, 134.045, 830, 900)])]), []);
  assert.ok(!T([day(1, A, B, [Object.assign({}, ko, { bagOk: true }), h])]).includes('1還沒放行李就去玩'));
});
test('空檔、玩太少、太早結束、最後一天行李、住宿天數', () => {
  const two = (r, x) => T([day(1, A, A, [near()]), day(2, A, A, r, x)]);
  assert.ok(two([near(), row('晚', 'food', 33.84, 132.77, 940, 1000, { eta: 870 })]).includes('2有一段空檔'));
  assert.ok(!two([near(), row('機', 'move', 33.84, 132.77, 940, 1000, { eta: 870, plane: true })]).includes('2有一段空檔'));
  assert.ok(two([near({ leave: 700 })]).includes('2玩的時間偏少')); assert.ok(two([near()], { home: 900 }).includes('2太早結束'));
  assert.ok(T([day(1, A, A, [near()]), day(2, A, null, [near(), row('機場', 'move', 33.84, 132.77, 900, 1000)], { last: true })], [], 2).includes('2退房後行李要寄放'));
  const b = (why) => [{ name: '甲', from: 1, to: 1 }, { name: '乙', from: 2, to: 5, why }];
  assert.ok(T([day(1, A, A, [near()])], b()).includes('1住宿天數不平均')); assert.ok(!T([day(1, A, A, [near()])], b('跳島')).includes('1住宿天數不平均'));
});
test('檢查行程檔的工具跟 App 用同一套程式', () => {
  const s = (d, o, name, cat, lat, lng, x) => ({ id: 's' + d + o, kind: 'stop', data: Object.assign({ day: d, order: o, name, cat, lat, lng, stay: 60 }, x) });
  const r = check([{ id: 't', kind: 'trip', data: { name: 'x', start: '2027-04-03', end: '2027-04-05', plan: { bases: [Object.assign({ from: 1, to: 1 }, A), Object.assign({ from: 2, to: 2 }, B)] } } }, s(1, 1, '城', '城・史蹟', 33.845, 132.765), s(2, 1, '琴平', '神社・寺', 34.187, 133.81), s(3, 1, '高松機場', '交通據點', 34.21, 134.01)]);
  assert.equal(r.length, 3); assert.ok(r[1].list.some((c) => c.title === '還沒放行李就去玩')); assert.ok(r[1].list.some((c) => c.title === '沒寫怎麼過去'));
});
