// 我的票券只有自己看得到；優惠券大家都打得開（2026-12-31）
const test = require('node:test'), A = require('node:assert/strict'), fake = require('./fake.js');
const id = (p, n) => p + '_' + String(n).padStart(26, '0'), D = (kind, p, n, data, x) => Object.assign({ id: id(p, n), kind, trip: 'trp_' + '1'.padStart(26, '0'), v: 1, updated: 1, data }, x);
const person = (f, pid, data) => f.sheets.docs.rows.push([pid, 'person', '', JSON.stringify({ id: pid, kind: 'person', trip: null, v: 1, updated: 1, data }), 1, '']);
const setup = () => { const f = fake(); f.sheets.tokens.rows.push(['VW', 'per_mom', 'viewer', '', ''], ['ME2', 'per_me', 'editor', '', ''], ['NOBODY', '', 'editor', '', '']); person(f, 'per_wife', { name: '太太' }); person(f, 'per_me', { name: '我', isOwner: true }); return f; };
const push = (f, d, t) => f.call('sync.push', { docs: [].concat(d) }, t), mine = (f, t) => f.call('sync.pull', { since: 0 }, t).docs.filter((d) => d.kind === 'mine').map((d) => d.data.name);
const IMG = 'data:image/jpeg;base64,AAA';

test('我的票券：自己的兩支手機看得到，別人下載不到、改不了、拿不到圖', () => {
  const f = setup(), a = D('mine', 'min', 1, { name: '我的入境 QR', files: [IMG] }), w = D('mine', 'min', 2, { name: '太太的 eSIM', files: [IMG] });
  A.deepEqual(push(f, a).errors, []); A.deepEqual(push(f, w, 'ED').errors, []);
  A.deepEqual(mine(f), ['我的入境 QR']); A.deepEqual(mine(f, 'ME2'), ['我的入境 QR']); A.deepEqual(mine(f, 'ED'), ['太太的 eSIM']); A.deepEqual(mine(f, 'VW'), []); A.deepEqual(mine(f, 'NOBODY'), []);
  const ref = f.docs('mine')[0].data.files[0]; A.match(ref, /^priv:/); A.equal(f.shared(), 0);
  A.match(f.call('files.get', { id: a.id, ref }, 'ME2').url, /^data:/); for (const t of ['ED', 'VW', 'NOBODY']) A.throws(() => f.call('files.get', { id: a.id, ref }, t), /找不到/);
  // 硬改、換種類、偽造 priv：都不收，回傳裡也沒有內容
  for (const x of [Object.assign({}, a, { v: 9 }), Object.assign({}, a, { v: 9, kind: 'note' }), Object.assign({}, a, { v: 9, priv: 'per_wife' }), Object.assign({}, a, { v: 9, deleted: true, base: { v: 1, data: {} } })]) { const r = push(f, x, 'ED'); A.equal(r.errors.length, 1); A.equal(JSON.stringify(r).includes('入境'), false); }
  A.equal(f.docs('mine')[0].priv, 'per_me'); A.deepEqual(mine(f), ['我的入境 QR']);
  A.equal(push(f, D('mine', 'min', 3, { name: 'x' }), 'NOBODY').errors.length, 1);
  push(f, D('mine', 'min', 4, { name: '偽造' }, { priv: 'per_me' }), 'ED'); A.equal(f.docs('mine').find((d) => d.data.name === '偽造').priv, 'per_wife');
});
test('把自己標成擁有者沒有用', () => {
  const f = setup(); push(f, D('mine', 'min', 1, { name: '我的' }));
  const p = JSON.parse(f.sheets.docs.rows.find((r) => r[0] === 'per_wife')[3]), pid = id('per', 7); f.sheets.docs.rows.find((r) => r[0] === 'per_wife')[0] = pid; f.sheets.docs.rows.find((r) => r[0] === pid)[3] = JSON.stringify(Object.assign(p, { id: pid })); f.sheets.tokens.rows[1][1] = pid;
  A.deepEqual(push(f, Object.assign({}, p, { v: 5, data: { name: '太太', isOwner: true } }), 'ED').errors, []); A.equal(!!f.docs('person').find((d) => d.id === pid).data.isOwner, false); A.deepEqual(mine(f, 'ED'), []);
});
test('只能看的人：放得進自己的票券，其他還是不能改', () => {
  const f = setup(), a = D('mine', 'min', 1, { name: '媽媽的 QR', files: [IMG] }); A.deepEqual(push(f, a, 'VW').errors, []); A.deepEqual(mine(f, 'VW'), ['媽媽的 QR']); A.deepEqual(mine(f), []);
  const got = f.call('sync.pull', { since: 0 }, 'VW').docs.find((d) => d.kind === 'mine'); A.match(got.data.files[0], /^priv:/); A.match(f.call('files.get', { id: a.id, ref: got.data.files[0] }, 'VW').url, /^data:/);
  A.match(push(f, D('note', 'not', 1, { text: 'x' }), 'VW').errors[0].error, /只能看/); A.match(push(f, D('coupon', 'cou', 1, { name: 'x' }), 'VW').errors[0].error, /只能看/);
});
test('還沒填名字時存的，填了名字之後照樣看得到', () => {
  const f = fake(); push(f, D('mine', 'min', 1, { name: '早先的' })); A.equal(f.docs('mine')[0].priv, 'owner'); person(f, 'per_me', { name: '我', isOwner: true }); A.deepEqual(mine(f), ['早先的']);
});
test('同一個人兩支手機改到同一欄：用後送的，不產生大家看得到的衝突', () => {
  const f = setup(), a = D('mine', 'min', 1, { name: 'A', text: '1' }); push(f, a); const b = { v: 1, data: { name: 'A', text: '1' } };
  push(f, Object.assign({}, a, { v: 2, data: { name: 'A', text: '2' }, base: b })); const r = push(f, Object.assign({}, a, { v: 2, data: { name: 'A2', text: '3' }, base: b }), 'ME2');
  A.equal(f.docs('conflict').length, 0); A.deepEqual(r.conflicts, []); A.equal(f.docs('mine')[0].data.text, '3'); A.equal(f.docs('mine')[0].data.name, 'A2');
});
test('刪除：雲端的內容和圖片一起清掉', () => {
  const f = setup(), a = D('mine', 'min', 1, { name: '護照', text: 'X', files: [IMG] }); push(f, a); const d = f.docs('mine')[0];
  A.deepEqual(push(f, Object.assign({}, d, { v: 2, deleted: true, base: { v: 1, data: d.data } })).errors, []); A.equal(f.docs('mine')[0].deleted, true); A.deepEqual(f.docs('mine')[0].data, { files: [] }); A.deepEqual(f.trashed(), ['F1']);
});
test('優惠券：只能看的人拿得到圖，票券照舊拿不到', () => {
  const f = setup(), c = D('coupon', 'cou', 1, { name: '松本清', files: [IMG] }), b = D('booking', 'bkg', 1, { name: '門票', files: [IMG] }); A.deepEqual(push(f, [c, b]).errors, []);
  const L = f.call('sync.pull', { since: 0 }, 'VW').docs, x = L.find((d) => d.kind === 'coupon'), y = L.find((d) => d.kind === 'booking'); A.match(f.call('files.get', { id: c.id, ref: x.data.files[0] }, 'VW').url, /^data:/); A.equal(y.data.files, undefined);
  A.throws(() => f.call('files.get', { id: b.id, ref: f.docs('booking')[0].data.files[0] }, 'VW'), /權限/);
});
