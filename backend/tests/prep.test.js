const test = require('node:test'), A = require('node:assert'), P = require('../../js/lib/prep.js'), C = require('../../js/lib/countries.js');
const S = (id, x) => ({ id, data: Object.assign({ name: id, day: 1, lat: 1, lng: 1 }, x) }), B = (id, x) => ({ id, data: Object.assign({ name: id }, x) }), dt = (d) => (d ? P.add('2026-12-08', d - 1) : '');
const at = (s) => s;
test('取消期限：過期和決定保留的不提醒，最近的在前', () => {
  const r = P.cancels([B('a', { cancelBy: '2026-12-10' }), B('b', { cancelBy: '2026-12-05' }), B('c', { cancelBy: '2026-12-01' }), B('d', { cancelBy: '2026-12-04', cancelKeep: true })], '2026-12-04');
  A.deepEqual(r.map((x) => [x.id, x.left]), [['b', 1], ['a', 6]]); A.equal(P.leftTxt(0), '今天是最後一天');
});
test('預約買票：有票券才算完成；行程卡刪掉的票券要提醒退票', () => {
  const s = [S('usj', { needBook: true, day: 3 }), S('din', { needBook: true, day: 2 }), S('x')], b = [B('t', { ref: 'usj' }), B('fly', { useDate: '2026-12-08' }), B('old', { ref: 'gone' })], r = P.books(s, b, dt);
  A.equal(r.filter((x) => !x.done).map((x) => x.stop).join(), 'din'); A.equal(r.length, 4); A.ok(r.find((x) => x.booking === 'old').gone); A.equal(r.find((x) => x.booking === 't').date, '2026-12-10');
});
test('自動待辦：行程卡刪掉，沒做的消失、做完的留著', () => {
  const day = (s) => [{ day: 1, date: '2026-12-08', rows: s.map((x) => ({ s: x })), backs: s.map((x) => ({ s: x, min: 90 })), start: { name: 'H' }, night: { name: 'H' } }], s = [S('far')], t = [B('t1', { group: 'todo', key: 'last:far', from: 'far', title: '查末班車', done: true })];
  let r = P.merge(P.autos(day(s), s, '2026-12-08'), t, 'todo', { far: 1 }); A.equal(r.length, 1); A.ok(r[0].done); A.equal(r[0].due, '2026-12-05');
  r = P.merge(P.autos(day([]), [], '2026-12-08'), t, 'todo', {}); A.ok(r[0].gone); t[0].data.done = false; A.equal(P.merge([], t, 'todo', {}).length, 0);
});
test('換飯店和最後一天才提醒寄行李；沒住宿的晚上會列出來', () => {
  const r = (n) => ({ rows: [{ s: S('a') }], backs: [], start: { name: 'H' }, night: n }), k = (n) => P.autos([{ day: 1, rows: [], start: null, night: { name: 'H' } }, Object.assign({ day: 2, date: '2026-12-09' }, r(n))], [], '2026-12-08').map((x) => x.key).join();
  A.equal(k({ name: 'H' }), ''); A.equal(k({ name: 'K' }), 'lug:2'); A.equal(k(null), 'lug:2'); A.match(k(undefined), /night:2/);
});
test('最後看一眼：3 天內看過才算；行程換天要重看', () => {
  const d = (x) => [{ day: 1, date: '2026-12-08', rows: [{ s: S('m', Object.assign({ must: true }, x)) }, { s: S('n') }, { s: S('f'), leg: { min: 70 } }] }], f = (x, t) => P.finals(d(x), [{ data: { target: 'n' } }], '2026-12-08', t || '2026-12-05');
  A.deepEqual(f({}).items.map((i) => i.why[0]), ['必去', '有人回報過', '搭車比較遠']); A.equal(f({}, '2026-12-04').open, false);
  A.equal(f({ look: { at: at('2026-12-05'), date: '2026-12-08', ok: true } }).done, 1); A.equal(f({ look: { at: at('2026-12-01'), date: '2026-12-08', ok: true } }).done, 0); A.equal(f({ look: { at: at('2026-12-05'), date: '2026-12-09', ok: true } }).done, 0);
  A.equal(f({ look: { at: at('2026-12-05'), date: '2026-12-08', ok: false } }).bad.length, 1);
});
test('先做這件：快到期的取消最急，都做完就說準備好了', () => {
  const e = { today: '2026-12-01', left: 7, packed: true, cancels: [], books: [], todos: [], list: [], finals: { open: false, items: [], done: 0, bad: [] } }, n = (x) => P.next(Object.assign({}, e, x)).t;
  A.equal(n({}), 'ok'); A.equal(n({ cancels: [{ left: 1 }], books: [{ done: false }] }), 'cancel'); A.equal(n({ cancels: [{ left: 10 }], books: [{ done: false }] }), 'book'); A.equal(n({ left: 1, packed: false, books: [{ done: false }] }), 'pack');
  const maps = { miss: [1, 2], total: 3 }; A.equal(n({ left: 7, maps }), 'map'); A.equal(n({ left: 8, maps }), 'ok'); A.equal(n({ left: 7, maps, books: [{ done: false }] }), 'book'); A.equal(n({ left: 1, maps, books: [{ done: false }] }), 'map'); A.equal(n({ left: 3, maps: { miss: [], total: 3 } }), 'ok');
});
test('國家包：每支電話都有來源；台灣用國內清單；沒整理的國家不猜', () => {
  const j = C.of('日本'); A.ok(j.checkedAt && j.tel.every((t) => /^https:/.test(t.src))); A.ok(C.list(j).some((x) => /vjw/.test(x.url || ''))); A.ok(C.of('台灣').home); A.ok(C.of('奧地利').todo); A.equal(C.of('台灣、日本').name, '日本');
});
test('分開走：每條路線查自己的末班車；一日遊不提醒寄行李', () => {
  const h = { name: 'H' }, d = { day: 1, date: '2026-12-08', rows: [{ s: S('himeji') }, { s: S('shop') }], backs: [{ s: S('himeji'), min: 236 }, { s: S('shop'), min: 5, walk: true }], start: h, night: null };
  A.deepEqual(P.autos([d], [], '2026-12-08').map((x) => x.key), ['last:himeji']);
});
