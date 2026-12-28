// 收藏排進已經排好的行程（使用者 12/28）
const test = require('node:test'), assert = require('node:assert'), F = require('../../js/lib/fit.js');
// 一條直線上的地點，走 1 單位＝1 分鐘；每天 0 點開始、end 分鐘內要結束
const st = (id, at, stay, x) => ({ id, at, food: false, meal: '', free: true, trim: 0, data: { name: id, stay }, ...x }), leg = (a, b) => Math.abs(a - b);
const world = (days, items, end) => ({ days: days.map((list, i) => ({ day: i + 1, list })), items, ev: (day, L) => { let p = 0, go = 0, t = 0; const at = {}; L.forEach((s) => { go += leg(p, s.at); t += leg(p, s.at); at[s.id] = t; t += s.data.stay; p = s.at; }); go += p; t += p; const over = t - end; return { go, end: t, steps: 0, at, bad: over > 0 ? [{ k: 'end', t: '太晚' }] : [] }; } });
test('自動放到最順路的那天、那個位置', () => {
  const I = world([[st('a', 10, 60), st('b', 30, 60)], [st('c', 200, 60)]], [st('x', 20, 30), st('y', 190, 30)], 700), p = new Map(), r = F.run(I, p, true);
  assert.deepEqual(r.placed.map((q) => [q.x.id, q.day, q.ex]), [['x', 1, 0], ['y', 2, 0]]); assert.deepEqual(r.S[1].map((s) => s.id), ['a', 'x', 'b']); assert.equal(r.rest.length, 0); assert.deepEqual(I.days[0].list.map((s) => s.id), ['a', 'b']);
});
test('要繞一點的不會自動勾；太遠的列不順路', () => {
  const r = F.run(world([[st('a', 10, 60)]], [st('m', 25, 10), st('z', 90, 10)], 700), new Map(), true);
  assert.equal(r.placed.length, 0); assert.deepEqual(r.rest.map((q) => q.b.kind), ['bend', 'far']); assert.equal(r.rest[1].b.ex, 160);
});
test('順路但塞不下：給改法，不能動的不會被縮短或拿掉；選了才改', () => {
  const D = [[st('必去', 10, 200, { free: false }), st('逛街', 20, 120, { trim: 75 })]], I = world(D, [st('x', 15, 60)], 380), r = F.run(I, new Map(), true), b = r.rest[0].b;
  assert.equal(b.kind, 'fix'); assert.ok(b.fixes.length >= 1 && b.fixes.every((f) => f.fix.id !== '必去')); const f = b.fixes.find((q) => q.fix.k === 'self' || q.fix.k === 'trim');
  const r2 = F.run(I, new Map([['x', { k: f.fix.k, id: f.fix.id }]]), false); assert.equal(r2.placed.length, 1); assert.equal(r2.placed[0].fix.k, f.fix.k); assert.equal(I.ev(1, r2.S[1]).bad.length, 0); assert.equal(D[0][1].data.stay, 120);
});
test('餐廳塞不下：建議換掉同一天的那餐；早餐和訂位的不換', () => {
  const m = { food: true }, I = world([[st('早餐', 0, 40, { ...m, meal: '早餐' }), st('訂位晚餐', 40, 60, { ...m, meal: '晚餐', free: false }), st('午餐', 20, 60, { ...m, meal: '午餐' })]], [st('麵', 21, 60, m)], 250), b = F.run(I, new Map(), true).rest[0].b;
  assert.deepEqual([b.kind, b.fixes[0].fix.k, b.fixes[0].fix.id], ['fix', 'swap', '午餐']);
});
test('只是步數多一點點：讓使用者決定要不要照樣加', () => {
  const I = world([[st('a', 10, 60, { free: false })]], [st('x', 10, 30)], 700), ev = I.ev; I.ev = (d, L) => { const r = ev(d, L); if (L.length > 1) r.bad.push({ k: 'steps', soft: true, t: '步數' }); return r; };
  const b = F.run(I, new Map(), true).rest[0].b; assert.equal(b.kind, 'fix'); assert.equal(b.fixes[0].fix.k, 'over');
});
test('重複的認得出來，附近不同的店不會誤認', () => {
  const p = { name: '高松城跡 玉藻公園', lat: 34.3503, lng: 134.0516 }; assert.ok(F.same(p, { name: '玉藻公園 高松城跡', lat: 34.3503, lng: 134.051 })); assert.ok(F.same({ name: 'A', gid: 'g' }, { name: 'B', gid: 'g' }));
  assert.ok(!F.same({ name: '屋島神社', lat: 34.3457, lng: 134.1078 }, { name: '四國村', lat: 34.3441, lng: 134.1084 })); assert.ok(!F.same(p, { name: '玉藻公園', lat: 35, lng: 135 }));
});
