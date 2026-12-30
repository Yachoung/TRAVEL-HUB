// 2026-12-28 架構審查：資料不能掉、不能漏
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const mk = require('./fake.js'), B = require('../../js/lib/bases.js'), { build } = require('../../tools/build-hub.js');
const id = (k, n) => k + '_' + String(n).padStart(26, '0'), doc = (n, d, k) => ({ id: id(k || 'stp', n), kind: k === 'exp' ? 'expense' : 'stop', trip: null, v: 1, updated: 0, deleted: false, data: d || { name: 'x' + n } });

test('A2：讀試算表時別人剛好在寫，下次同步一定拿得到', () => {
  const f = mk({}); f.call('sync.push', { docs: [doc(1)] });
  const sh = f.sheets.docs, gr = sh.getRange; let once = true;
  sh.getRange = (r, c, n, m) => { const o = gr(r, c, n, m), g = o.getValues; o.getValues = () => { const v = g(); if (once) { once = false; f.call('sync.push', { docs: [doc(2)] }); } return v; }; return o; };
  const a = f.call('sync.pull', { since: 0 }), b = f.call('sync.pull', { since: a.serverTime });
  assert.ok(b.docs.some((d) => d.id === id('stp', 2)));
});
test('A3：放開鎖之前有把資料寫進去', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'hub.js'), 'utf8');
  assert.equal(src.split('lock.releaseLock()').length - 1, 1);   // 只能經過 unlock_
  const f = mk({}); f.call('sync.push', { docs: [doc(1)] }); assert.equal(f.flushes(), 1);
});
test('B4：一次寫多筆，新增、修改、壞的混在一起，結果跟一筆一筆寫一樣', () => {
  const f = mk({}); f.call('sync.push', { docs: [doc(1), doc(2), doc(3)] }); let sets = 0;
  const gr = f.sheets.docs.getRange; f.sheets.docs.getRange = (...a) => { const o = gr(...a), s = o.setValues; o.setValues = (v) => { sets++; return s(v); }; return o; };
  const old = f.docs()[1], ch = Object.assign({}, old, { v: 2, base: { v: 1, data: old.data }, data: { name: '改' } });
  const r = f.call('sync.push', { docs: [ch, doc(4), { id: '壞', kind: 'stop' }, doc(5), doc(6)] });
  assert.deepEqual(r.saved, [2, 4, 5, 6].map((n) => id('stp', n))); assert.equal(r.errors.length, 1);
  assert.deepEqual(f.docs().map((d) => d.data.name), ['x1', '改', 'x3', 'x4', 'x5', 'x6']); assert.equal(sets, 2);
  f.sheets.docs.rows.slice(1).forEach((x) => { const d = JSON.parse(x[3]); assert.equal(x[0], d.id); assert.equal(x[4], d.updated); assert.ok(d.updated > 0); assert.ok(!d.base); });
});
test('B4：同一批裡同一筆送兩次', () => {
  const f = mk({}), a = doc(1), b = Object.assign(doc(1), { v: 2, base: { v: 1, data: a.data }, data: { name: 'x1', note: 'n' } });
  f.call('sync.push', { docs: [a, b] }); assert.equal(f.docs().length, 1); assert.deepEqual(f.docs()[0].data, { name: 'x1', note: 'n' });
});
test('A9：新版 App 的收據是私人的，舊版照舊；只有可以編輯的人拿得到', () => {
  const pic = 'data:image/jpeg;base64,AAAA', f = mk({});
  const r = f.call('sync.push', { docs: [doc(1, { shots: [pic] }, 'exp')], priv: 1 }); assert.equal(f.shared(), 0); assert.match(r.docs[0].data.shots[0], /^priv:/);
  assert.match(f.call('files.get', { id: id('exp', 1), ref: r.docs[0].data.shots[0] }).url, /^data:image/);
  assert.throws(() => f.call('files.get', { id: id('exp', 1), ref: 'priv:別的' }), /找不到/);
  f.sheets.tokens.rows.push(['VW', 'per_x', 'viewer', '', '']); assert.throws(() => f.call('files.get', { id: id('exp', 1), ref: r.docs[0].data.shots[0] }, 'VW'), /權限不足/);
  const o = f.call('sync.push', { docs: [doc(2, { shots: [pic] }, 'exp')] }); assert.equal(f.shared(), 1); assert.match(o.docs[0].data.shots[0], /^drive:/);
  f.call('sync.push', { docs: [Object.assign(doc(3, { shots: [pic] }), {})], priv: 1 }); assert.equal(f.shared(), 2);   // 收藏的截圖不變
});
test('A10：重新引導留著分段住宿、自訂時間、不要的餐', () => {
  const b = { name: 'A', lat: 1, lng: 2 }, was = { base: b, bases: [{ name: 'A', from: 1, to: 2 }, { name: 'B', from: 3, to: 5 }], times: { 1: { start: '15:00' }, 2: { start: '08:00', end: '21:00' }, 6: { start: '09:30', end: '20:00' }, 9: { start: '09:00' } }, mealOff: { 2: ['午餐'], 9: ['早餐'] } };
  const r = B.carry(was, Object.assign({}, b), 6, { 1: { start: '16:00' }, 6: { start: '09:00', end: '15:00' } });
  assert.equal(r.bases.length, 2); assert.deepEqual(r.mealOff, { 2: ['午餐'] }); assert.deepEqual(r.times, { 1: { start: '16:00' }, 2: { start: '08:00', end: '21:00' }, 6: { start: '09:30', end: '15:00' } });
  assert.equal(B.carry(was, { name: '新飯店', lat: 3, lng: 4 }, 6, {}).bases, undefined);   // 這次另外選了飯店：照新的
  assert.deepEqual(B.carry(was, b, 4, {}).bases.map((x) => x.to), [2, 3]);                 // 天數變少
  assert.deepEqual(B.carry(null, b, 3, { 1: { start: '15:30' } }), { times: { 1: { start: '15:30' } } });
});
test('B1：小外殼：第一次從 Drive 拿、之後用暫存；暫存缺一段或壞掉會重拿', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'hub.js'), 'utf8'), { stub, body } = build(code, 75); assert.ok(stub.length < 90000);
  const cache = {}; let reads = 0, file = code;
  const G = { SpreadsheetApp: {}, DriveApp: { getFolderById: () => ({ getFilesByName: (n) => { let c = n === body ? 1 : 0; return { hasNext: () => c-- > 0, next: () => ({ isTrashed: () => false, getBlob: () => ({ getDataAsString: () => { reads++; return file; } }) }) }; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'H' }) }, LockService: {}, Utilities: {}, UrlFetchApp: {}, CacheService: { getScriptCache: () => ({ getAll: (k) => Object.fromEntries(k.filter((x) => x in cache).map((x) => [x, cache[x]])), putAll: (o) => { Object.values(o).forEach((v) => assert.ok(Buffer.byteLength(v) < 100000)); Object.assign(cache, o); } }) } };
  const run = () => new Function(...Object.keys(G), stub + '\n;return HUB_EXPORT;')(...Object.values(G)); const ping = () => run()._api.ping();
  assert.equal(ping().pong, true); assert.equal(reads, 1); ping(); assert.equal(reads, 1);
  const k = Object.keys(cache); delete cache[k[2]]; ping(); assert.equal(reads, 2); cache[k[0]] = 'x'; ping(); assert.equal(reads, 3);
  Object.keys(cache).forEach((x) => delete cache[x]); file = code.slice(0, 100); assert.throws(run, /不完整/);
});
test('備份：NAS 簽章才拿得到，權杖和邀請碼不給，只能拿用到的圖', () => {
  const key = 'a'.repeat(64), sign = (op, b, k) => { const ts = Math.floor(Date.now() / 1000), body = JSON.stringify(b || {}); return { op, ts, body, sig: require('crypto').createHmac('sha256', k || key).update(op + '|' + ts + '|' + body).digest('hex') }; };
  const f = mk({}); f.props.NAS_IMG = 'https://x.ts.net#' + key; f.sheets.tokens.rows.push(['SECRET', 'per_x', 'viewer', '', '', '名字', 'ABC234', 1, 0]);
  const pic = 'data:image/jpeg;base64,AAAA'; f.call('sync.push', { docs: [doc(1, { shots: [pic] }, 'exp')], priv: 1 });
  f.sheets.docs.rows[1][3] = f.sheets.docs.rows[1][3].replace('priv:F1', 'priv:F1234567890'); const go = (op, b, k) => f.call('db.nas', sign(op, b, k), '');
  assert.throws(() => go('list', {}, 'b'.repeat(64)), /簽章/); assert.throws(() => f.call('db.nas', Object.assign(sign('list'), { ts: 1 }), ''), /簽章/);
  const l = go('list'); assert.deepEqual(l.sheets, ['docs', 'tokens']); assert.deepEqual(l.files, ['F1234567890']);
  assert.deepEqual(go('sheet', { name: 'docs' }).rows, f.sheets.docs.rows);
  const t = JSON.stringify(go('sheet', { name: 'tokens' })); assert.ok(!/SECRET|ABC234|"ED"/.test(t) && /名字/.test(t));
  assert.throws(() => go('sheet', { name: 'commands' }), /沒有這張表/); assert.throws(() => go('file', { id: '別的' }), /沒有這個檔案/); assert.throws(() => go('刪除'), /沒有這個動作/);
  // 景點庫在另一份試算表，也要備份（2026-12-31）
  f.sheets['景點'] = { getDataRange: () => ({ getValues: () => [['編號', '我的評分'], ['Q1', 5]] }) }; assert.ok(go('list').sheets.includes('景點')); assert.deepEqual(go('sheet', { name: '景點' }).rows[1], ['Q1', 5]);
  go('done', { docs: 1, files: 0, code: 'x' }); assert.equal(f.call('stats').backup.docs, 1);
});
