const test = require('node:test'), A = require('node:assert/strict'), F = require('../../js/lib/fill.js');
const all = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ d, o: '09:00', c: '18:00' })), P = (gid, lat, x) => Object.assign({ gid, name: gid, rating: 4.2, count: 300, lat, lng: 133, periods: all }, x);
const R = (id, kind, arrive, stay, leg, x) => Object.assign({ id, name: id, kind, lat: 34, lng: 133, arrive, leave: arrive + stay, stay, leg, fixed: true }, x);
const day = (rows, x) => Object.assign({ weekday: 2, limit: 18000, steps: 8000, end: 1050, rows }, x), near = { 神社: { eat: [P('咖啡', 34.002)], shop: [P('選物', 34.003)] } };
test('下午只有一個神社：補點心和購物，照順序不撞下一站', () => {
  const r = F.plan(day([R('午餐', 'food', 735, 55, 0), R('神社', 'sight', 810, 80, 10), R('晚餐', 'food', 1080, 75, 20)]), near);
  A.deepEqual(r.map((x) => x.kind), ['eat', 'shop']); A.ok(r[0].start >= 890); A.ok(r[1].start >= r[0].start + r[0].stay); A.ok(r[1].start + r[1].stay + 20 <= 1080);
});
test('公休、快關門、太遠、時間不夠、步數滿了都不排', () => {
  const rows = [R('神社', 'sight', 810, 80, 10), R('晚餐', 'food', 1080, 75, 20)], one = (p, d) => F.plan(day(rows, d), { 神社: { eat: [p], shop: [] } }).length;
  A.equal(one(P('a', 34.002)), 1); A.equal(one(P('a', 34.002, { periods: all.filter((p) => p.d !== 2) })), 0); A.equal(one(P('a', 34.002, { periods: [{ d: 2, o: '09:00', c: '15:10' }] })), 0); A.equal(one(P('a', 34.05)), 0); A.equal(one(P('a', 34.002), { steps: 17900 }), 0);
  A.equal(F.plan(day([R('神社', 'sight', 810, 80, 10), R('晚餐', 'food', 930, 75, 20)]), near).length, 0);
});
test('馬上要吃午餐就不排點心；已經有點心的半天不重複', () => {
  A.deepEqual(F.plan(day([R('神社', 'sight', 540, 100, 10), R('午餐', 'food', 700, 60, 10)]), near).map((x) => x.kind), ['shop'].slice(0, F.plan(day([R('神社', 'sight', 540, 100, 10), R('午餐', 'food', 700, 60, 10)]), near).length));
  A.ok(!F.plan(day([R('神社', 'sight', 810, 60, 10), R('蛋糕', 'snack', 900, 30, 5), R('晚餐', 'food', 1100, 75, 20)]), near).some((x) => x.kind === 'eat'));
});
test('沒有約好時間的草稿：會往後推，但不超過最晚時間', () => {
  const rows = (e) => [R('神社', 'sight', 810, 60, 10, { fixed: false }), R('公園', 'sight', 890, 60, 20, { fixed: false })];
  A.ok(F.plan(day(rows(), { last: 950 }), near).length >= 1); A.equal(F.plan(day(rows(), { last: 1040 }), near).length, 0);
});
test('太空：只有一個景點、空很久會抓到；搭長途車、整天樂園不算', () => {
  A.deepEqual(F.thin(day([R('神社', 'sight', 540, 160, 0), R('午餐', 'food', 725, 55, 10), R('市場', 'shop', 800, 60, 10), R('晚餐', 'food', 1090, 60, 10)])).map((x) => x.half), ['早上', '下午']);
  A.deepEqual(F.thin(day([R('樂園', 'sight', 540, 500, 0)])), []); A.deepEqual(F.thin(day([R('午餐', 'food', 735, 45, 210)])).map((x) => x.half), ['下午']);
  A.deepEqual(F.thin(day([R('神社', 'sight', 540, 70, 0), R('咖啡', 'snack', 620, 40, 8), R('午餐', 'food', 700, 60, 20), R('城', 'sight', 780, 120, 20), R('老街', 'shop', 920, 100, 15)])), []);
});
test('營業時間：過半夜、24 小時、沒資料', () => { A.equal(F.openAt({ periods: [{ d: 1, o: '18:00', c: '02:00' }] }, 2, 60, 30), true); A.equal(F.openAt({ periods: [{ d: 0, o: '00:00', c: '' }] }, 3, 60, 30), true); A.equal(F.openAt({}, 3, 60, 30), null); });
test('下一站是回飯店：可以晚一點回去，但晚餐要趕得上', () => {
  const rows = (dinner) => [R('神社', 'sight', 810, 80, 10), R('飯店', 'hotel', 990, 45, 85), R('晚餐', 'food', dinner, 75, 10)];
  const r = F.plan(day(rows(1080)), near); A.ok(r.length >= 1); const s = r[r.length - 1].shift; A.equal(s.id, '飯店'); A.ok(s.to + 15 + 10 <= 1080, String(s.to)); A.equal(F.plan(day(rows(1046)), near).length, 0);
});
test('空很久：先排待排的景點，再搭點心；太遠的不排', () => {
  const rows = [R('神社', 'sight', 810, 60, 10), R('晚餐', 'food', 1090, 60, 10)], w = (lat) => [{ id: 'w', name: '塔', lat, lng: 133, stay: 60, steps: 2500 }];
  A.deepEqual(F.plan(day(rows, { wait: w(34.004) }), near).map((x) => x.kind).slice(0, 2), ['sight', 'eat']); A.ok(!F.plan(day(rows, { wait: w(34.3) }), near).some((x) => x.kind === 'sight'));
});

/* ---------- 休息站（使用者 12/25 的規則） ---------- */
test('下午 3 點左右到 B：在 B 附近休息；到 B 已經接近晚餐：改在 A', () => {
  const t = (b) => F.tea(day([R('A', 'sight', 810, 60, 10), R('B', 'sight', b, 60, 10)]), '下午');
  A.deepEqual([t(905)[0].id, t(905)[0].when, t(905)[0].best], ['B', 'before', true]); A.deepEqual([t(1020)[0].id, t(1020)[0].when], ['A', 'after']); A.match(t(1020)[0].why, /17:00.*接近晚餐.*A/); A.equal(t(905).length, 2);
});
test('上午 10 點：到 B 太晚或 B 就是午餐，改在 A；A 是餐廳就不選', () => {
  const t = (rows) => F.tea(day(rows), '早上')[0];
  A.equal(t([R('A', 'sight', 540, 50, 0), R('B', 'sight', 610, 60, 10)]).id, 'B'); A.equal(t([R('A', 'sight', 540, 60, 0), R('B', 'sight', 700, 60, 10)]).id, 'A');
  const m = t([R('A', 'sight', 540, 60, 0), R('午餐', 'food', 650, 60, 10)]); A.equal(m.id, 'A'); A.match(m.why, /吃飯/); A.equal(t([R('早餐', 'food', 540, 40, 0), R('B', 'sight', 600, 60, 10)]).id, 'B');
  A.equal(F.tea(day([]), '早上').length, 0); A.equal(F.tea(day([R('A', 'sight', 540, 60, 0, { lat: null })]), '早上').length, 0);
});
test('附近的店：連鎖、已排、公休、評分低不列；當地名產店優先', () => {
  const l = [P('スターバックス', 34.001, { name: 'スターバックス 本店', rating: 4.9 }), P('雜貨', 34.001, { rating: 4.3 }), P('老舗', 34.002, { name: '銘菓 老舗', rating: 4.1 }), P('休', 34.001, { periods: all.filter((p) => p.d !== 2) }), P('低', 34.001, { rating: 3.2 }), P('用過', 34.001)];
  A.deepEqual(F.near(l, { lat: 34, lng: 133 }, 900, 2, 'shop', { 用過: 1 }).map((c) => c.p.gid), ['老舗', '雜貨']);
});
test('壓到下一個約好的時間要算出來', () => {
  const rows = [R('A', 'sight', 810, 60, 10), R('晚餐', 'food', 930, 60, 20)], c = { walk: 5, stay: 40 }; A.equal(F.squeeze(day(rows), { id: 'A', when: 'after' }, c), 10);
  rows[1].fixed = false; A.equal(F.squeeze(day(rows), { id: 'A', when: 'after' }, c), 0);
});
test('步數下限：太少才提醒，整天移動、第一天最後一天搭飛機不算', () => {
  const rows = [R('A', 'sight', 600, 60, 10), R('B', 'sight', 900, 60, 10)]; A.ok(F.low(day(rows, { steps: 5000, min: 8000 }))); A.ok(!F.low(day(rows, { steps: 9000, min: 8000 }))); A.ok(!F.low(day(rows, { steps: 5000, min: 0 })));
  A.ok(!F.low(day(rows.concat(R('飛機', 'move', 1000, 200, 0)), { steps: 3000, min: 8000 }))); A.ok(!F.low(day(rows.concat(R('機場', 'move', 1000, 60, 0)), { steps: 3000, min: 8000, edge: true })));
  const m = F.middle(day([R('A', 'sight', 600, 60, 10), R('B', 'sight', 900, 60, 10, { lat: 34.02 })])); A.equal(m.after, 'A'); A.ok(Math.abs(m.lat - 34.01) < 1e-6);
});
