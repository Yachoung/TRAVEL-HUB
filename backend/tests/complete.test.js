const test = require('node:test'), A = require('node:assert'), C = require('../../js/lib/complete.js'), K = require('../../js/lib/checks.js'), P = require('../../js/lib/dayplan.js');
const leg = (a, b) => { const d = C.dist(a, b) * 1.3; return d <= 1.2 ? { min: Math.round(d * 14) + 3, steps: Math.round(d * 1350) } : { min: Math.round(18 + d * 2.2), steps: 900 }; };
const H = { name: '飯店', lat: 43.06, lng: 141.35 }, S = (id, dy, dx, x) => Object.assign({ id, name: id, lat: 43.06 + dy, lng: 141.35 + dx, stay: 75, steps: 2500, icon: false, kind: 'sight', meal: '', arrive: null, periods: null }, x);
const day = (n, x) => Object.assign({ day: n, start: 510, end: 1230, base: H, endBase: H, off: [], pins: [], weekday: 2 }, x), run = (days, stops, x) => C.run(Object.assign({ days, stops, limit: 18000, leg }, x)), meals = (d) => d.items.filter((i) => i.type === 'meal').map((i) => i.meal);
test('靠近的排同一天，三餐都有', () => { const r = run([day(1), day(2)], [S('a1', 0, .1), S('b1', .1, 0), S('a2', .002, .1), S('b2', .1, .002)]); const d = r.days.find((x) => x.seq.includes('a1')); A.ok(d.seq.includes('a2') && !d.seq.includes('b1')); r.days.forEach((x) => A.deepEqual(meals(x), ['早餐', '午餐', '晚餐'])); A.equal(r.drop.length, 0); });
test('使用者不要的餐不排', () => { const r = run([day(1, { off: ['午餐', '早餐'] })], [S('a', 0, .01), S('b', .01, 0)]); A.deepEqual(meals(r.days[0]), ['晚餐']); });
test('太多：最繞路的先建議拿掉，指標景點不會', () => {
  const near = [1, 2, 3, 4, 5, 6].map((i) => S('n' + i, i * .004, 0)), r = run([day(1)], near.concat([S('遠', .3, 0), S('遠指標', -.2, 0, { icon: true })]));
  A.equal(r.drop[0].id, '遠'); A.ok(!r.drop.some((d) => d.id === '遠指標')); A.ok(r.days[0].seq.includes('遠指標')); A.equal(r.stuck.length, 0);
});
test('全是指標景點又排不下：不拿掉，列出來讓使用者決定', () => { const r = run([day(1)], [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => S('i' + i, i * .02, 0, { icon: true }))); A.equal(r.drop.length, 0); A.equal(r.stuck.length, 1); A.equal(r.stuck[0].ids.length, 9); });
test('公休那天不排', () => { const p = [1, 3, 4, 5, 6].map((d) => ({ d, o: '09:00', c: '17:00' })), r = run([day(1, { weekday: 2 }), day(2, { weekday: 3 })], [S('館', 0, .02, { periods: p }), S('b', .02, 0)]); A.ok(r.days[1].seq.includes('館')); });
test('遠但走路不多：可以早出門晚回來，不用拿掉', () => { const r = run([day(1)], [S('遠', .5, 0, { stay: 150 }), S('遠2', .52, 0, { stay: 80 })]); A.equal(r.drop.length, 0); A.ok(r.days[0].early); A.equal(r.days[0].start, 450); });
test('約好時間的不動，自己設的時間照著用', () => { const r = run([day(1, { start: 600, set: true, pins: [S('訂位', .01, 0, { arrive: 900, pin: true })] })], [S('a', 0, .01)]); A.equal(r.days[0].items.find((i) => i.id === '訂位').at, 900); A.equal(r.days[0].start, 600); });
test('換飯店先放行李，當天不跑遠', () => { const N = { name: '新飯店', lat: 43.06, lng: 141.75 }, r = run([day(1, { endBase: N, bag: N }), day(2, { base: N, endBase: N })], [S('遠', .5, .4), S('近', .01, .4)]); A.equal(r.days[0].items.find((x) => x.type !== 'meal').type, 'bag'); A.ok(r.days[1].seq.includes('遠')); });
test('指標景點：同一區前 15%，活動和其他不算', () => { const L = Array.from({ length: 80 }, (_, i) => ({ name: 'x' + i, cat: '自然', pop: 40 - i })).concat([{ name: '某某祭', cat: '自然', pop: 99 }, { name: '球場', cat: '其他', pop: 98 }]), r = C.iconSet(L, (n) => /祭$/.test(n)); A.equal(r.length, 12); A.equal(r[0].name, 'x0'); A.ok(C.famous({ count: 5000, rating: 4 }) && !C.famous({ count: 4999, rating: 5 })); });
test('改出門時間：推到固定班次為止', () => { const r = C.shift([{ id: 'a', fixed: true, arrive: 540 }, { id: 'b', fixed: false, arrive: 600 }, { id: 'c', fixed: true, arrive: 700, anchor: true }, { id: 'd', fixed: true, arrive: 800 }], 30); A.deepEqual(r.list, [{ id: 'a', arrive: 570 }]); A.equal(r.anchor.id, 'c'); });
test('自訂出門時間會往後推', () => { const s = [{ id: 'a', data: { order: 1, stay: 60, lat: 1, lng: 1 } }], f = { leg: () => ({ min: 20, steps: 0 }), steps: () => 0 }; A.equal(P.day(s, [], H, f, H, 660).routes[0].rows[0].arrive, 680); });
test('早餐提醒，說不要就不提醒', () => { const d = { date: '2027-04-03', breakfast: true, routes: [{ name: 'x', stops: [{ name: 'a', arrive: '09:30', stay: 60 }, { name: 'b', arrive: '11:00', stay: 60 }], legs: [] }] }; A.ok(K.run(d).some((x) => x.title === '沒排早餐')); A.ok(!K.run(Object.assign({ mealOff: ['早餐'] }, d)).some((x) => x.title === '沒排早餐')); });
test('吃完午餐空到晚餐：先逛街再喝咖啡', () => { const r = C.slots([{ id: 'l', kind: 'food', lat: 1, lng: 1, leave: 780 }, { id: 'd', kind: 'food', lat: 1, lng: 1, fixed: true, arrive: 1065, leg: 20 }]); A.equal(r.length, 1); A.equal(r[0].order[0], 'shop'); A.equal(r[0].room, 265); });

test('換飯店那天：早餐在搬之前吃', () => { const C2 = require('../../js/lib/complete.js'), a = { name: 'a', lat: 43, lng: 141 }, b = { name: 'b', lat: 42, lng: 140.7 }, r = C2.sim({ day: 2, start: 510, end: 1230, base: a, endBase: b, bag: b, off: [], pins: [] }, [], { limit: 18000, leg: () => ({ min: 240, steps: 900 }) }); require('node:assert').deepEqual(r.items.slice(0, 2).map((x) => x.meal || x.type), ['早餐', 'bag']); });

test('查好的航班、特急照填的時間算，不用直線距離；整天都約好時間的不會害別天被拿掉（使用者 2026-12-28 截圖：晚 1523 分）', () => {
  const C = require('../../js/lib/complete.js'), leg = (a, b) => ({ min: Math.round(C.dist(a, b) * 0.8) + 3, steps: 500 }), base = { name: '飯店', lat: 33.838, lng: 132.761 }, off = ['早餐', '午餐', '晚餐'];
  const S = (id, lat, lng, x) => Object.assign({ id, name: id, lat, lng, stay: 60, steps: 1000, icon: false, periods: null, arrive: null, meal: '', kind: 'sight' }, x), pin = (id, lat, lng, x) => S(id, lat, lng, Object.assign({ pin: true, kind: 'move' }, x));
  const fly = [pin('小港', 22.577, 120.35, { arrive: 305, stay: 120 }), pin('高松機場', 34.215, 134.015, { arrive: 660, stay: 45, mv: { min: 175, steps: 500, prev: '小港', hard: true, fly: true, dep: 425 } }), pin('松山飯店', 33.838, 132.761, { arrive: 1065, stay: 30, kind: 'hotel', mv: { min: 170, steps: 900, prev: '高松機場', hard: true, dep: 890 } })];
  const mk = (pins) => ({ days: [{ day: 1, start: 305, end: 1230, edge: true, base: null, endBase: base, off, pins, weekday: 6 }, { day: 2, start: 510, end: 1230, base, endBase: base, off, pins: [], weekday: 0 }], stops: [S('松山城', 33.8456, 132.7656)], limit: 18000, leg });
  let R = C.run(mk(fly)); A.equal(R.stuck.length, 0); A.equal(R.drop.length, 0); A.equal(R.days[0].items.find((x) => x.id === '高松機場').at, 660); A.equal(R.days[0].idle, 1065 - 170 - 705, '飛機的時差不算空檔');
  R = C.run(mk(fly.map((s) => Object.assign({}, s, { mv: null })))); A.equal(R.stuck.length, 1); A.match(R.stuck[0].why, /小時/); A.equal(R.drop.length, 0, '別天的景點不受影響');
  /* 開車前 15 分要到：前面插一站會趕不上就要算遲到 */
  const d = mk(fly).days[0], r = C.sim(d, [fly[0], fly[1], S('路上的公園', 34.3, 134.04, { stay: 170 }), fly[2]], { leg, limit: 18000 }); A.ok(r.late > 0);
});
test('機場、車站、飯店不提醒營業時間，也不列進最後看一眼', () => {
  const K = require('../../js/lib/checks.js'), D = require('../../js/lib/dayplan.js'), s = [{ id: 'a', data: { name: '高松機場', cat: '交通據點', day: 1, order: 1, arrive: '10:20', stay: 60, lat: 34.2, lng: 134 } }], dy = D.day(s, [], null, { leg: () => ({ min: 5, steps: 0 }), steps: () => 0 });
  const run = (hub) => K.run(D.forChecks(dy, { date: '2026-12-30', limits: {}, booked: () => false, open: () => null, hub: () => hub })); A.equal(run(true).length, 0); A.equal(run(false).length, 2);
  const P = require('../../js/lib/prep.js'), day = (cat) => [{ day: 1, date: '2027-04-03', rows: [{ s: { id: 'x', data: { name: 'x', cat } }, leg: { min: 90 } }] }]; A.equal(P.finals(day('交通據點'), [], '2027-04-03', '2027-04-01').items.length, 0); A.equal(P.finals(day('餐廳'), [], '2027-04-03', '2027-04-01').items.length, 1);
});
