// 只能看的人加入：同步不能整個失敗，也不能因此改到別的東西（2026-12-30）
const { test } = require('node:test'), A = require('node:assert'), fake = require('./fake.js');
const id = (p, n) => p + '_' + String(n).padStart(26, '0');
test('只能看的人：回報已加入收得下，其他修改不收，下載照常', () => {
  const f = fake(), mom = id('per', 1), dad = id('per', 2), P = (i, name) => ({ id: i, kind: 'person', trip: null, v: 2, updated: 1, data: { name, role: 'viewer' } });
  f.call('sync.push', { docs: [P(mom, '媽媽'), P(dad, '爸爸')] });
  f.sheets.tokens.rows.push(['MOMV', mom, 'viewer', '', '']);
  const get = (i) => f.call('sync.pull', { since: 0 }).docs.find((d) => d.id === i), old = get(mom);
  const send = (d, base) => Object.assign({}, d, { v: 3, base: { v: 2, data: base } });
  const r = f.call('sync.push', { priv: 1, docs: [send(Object.assign({}, old, { data: { name: '改名', role: 'editor', isOwner: true, joinedAt: 5 } }), old.data), send(Object.assign({}, get(dad), { data: { name: '壞', joinedAt: 5 } }), {}),
    { id: id('plc', 3), kind: 'place', trip: null, v: 1, updated: 1, data: { name: 'x' } }] }, 'MOMV');
  A.deepEqual(r.merged, [mom]); A.equal(r.errors.length, 2); A.match(r.errors[0].error, /只能看/);
  const now = get(mom); A.ok(now.data.joinedAt > 1e12); A.equal(now.data.name, '媽媽'); A.equal(now.data.role, 'viewer'); A.ok(!now.data.isOwner); A.equal(r.docs[0].data.joinedAt, now.data.joinedAt);
  A.equal(get(dad).data.name, '爸爸'); A.ok(!get(dad).data.joinedAt); A.ok(!get(id('plc', 3)));
  const v = now.v; f.call('sync.push', { docs: [send(now, old.data)] }, 'MOMV'); A.equal(get(mom).v, v);   // 重送不會一直變
  A.ok(f.call('sync.pull', { since: 0 }, 'MOMV').docs.length >= 2);
});
