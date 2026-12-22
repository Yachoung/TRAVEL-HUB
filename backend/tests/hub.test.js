const test = require('node:test'), A = require('node:assert'), fake = require('./fake.js');
const id = (p, n) => p + '_' + String(n).padStart(26, '0');
const D = (n, data, x) => Object.assign({ id: id('stp', n), kind: 'stop', trip: null, owner: '我', v: 1, updated: 1, deleted: false, schema: 1, data }, x);
const base = { name: '圖書館', stay: 60, arrive: '10:45' };
const start = () => { const f = fake(); A.deepEqual(f.call('sync.push', { docs: [D(1, base)] }).saved, [id('stp', 1)]); return f; };
const edit = (data, x) => D(1, Object.assign({}, base, data), Object.assign({ v: 2, base: { v: 1, data: base } }, x));

test('親友可以存到雲端', () => {
  const f = fake(), r = f.call('sync.push', { docs: [{ id: id('per', 1), kind: 'person', trip: null, v: 1, data: { name: '太太' } }] });
  A.equal(r.errors.length, 0); A.equal(f.call('sync.pull', { since: 0 }, 'ED').docs[0].data.name, '太太');
});
test('兩個人改不同欄位會合併', () => {
  const f = start(); f.call('sync.push', { docs: [edit({ stay: 30 })] }, 'ED');
  const r = f.call('sync.push', { docs: [edit({ arrive: '11:15' })] });
  A.deepEqual(r.merged, [id('stp', 1)]); A.equal(r.conflicts.length, 0);
  A.deepEqual([r.docs[0].data.stay, r.docs[0].data.arrive, r.docs[0].v], [30, '11:15', 3]); A.equal(f.docs('conflict').length, 0); A.equal(r.docs[0].base, undefined);
});
test('離線改了好幾次（版本號比雲端大）也不會蓋掉別人', () => {
  const f = start(); f.call('sync.push', { docs: [edit({ stay: 30 })] }, 'ED');
  const r = f.call('sync.push', { docs: [edit({ arrive: '11:15' }, { v: 9 })] });
  A.equal(r.docs[0].data.stay, 30); A.equal(r.docs[0].v, 10);
});
test('改同一欄位：雲端版先留著，兩版都存進 conflict', () => {
  const f = start(); f.call('sync.push', { docs: [edit({ stay: 30 })] }, 'ED');
  const r = f.call('sync.push', { docs: [edit({ stay: 90, arrive: '12:00' })] });
  A.deepEqual(r.conflicts, [id('stp', 1)]); const s = f.docs('stop')[0], c = f.docs('conflict')[0];
  A.deepEqual([s.data.stay, s.data.arrive], [30, '12:00']);
  A.deepEqual(c.data.fields, [{ field: 'stay', mine: 90, theirs: 30 }]); A.equal(c.data.theirsBy, 'per_wife'); A.match(c.id, /^cfl_[0-9A-Z]{26}$/);
});
test('一個刪除、一個修改：不自動刪', () => {
  const f = start(); f.call('sync.push', { docs: [edit({ stay: 30 })] }, 'ED');
  const r = f.call('sync.push', { docs: [edit({}, { deleted: true })] });
  A.equal(r.conflicts.length, 1); A.equal(f.docs('stop')[0].deleted, false); A.equal(f.docs('conflict')[0].data.fields[0].field, '_deleted');
});
test('沒人改過就照刪；對方只有背景補資料也照刪', () => {
  const f = start(); const r = f.call('sync.push', { docs: [edit({}, { deleted: true })] }); A.equal(r.saved.length, 1); A.equal(f.docs('stop')[0].deleted, true);
  const g = start(); g.call('sync.push', { docs: [edit({ dwellTry2: 5 })] }, 'ED');
  A.equal(g.call('sync.push', { docs: [edit({}, { deleted: true })] }).conflicts.length, 0); A.equal(g.docs('stop')[0].deleted, true);
});
test('同一份重送兩次不會變成衝突', () => {
  const f = start(), d = edit({ stay: 30 }); f.call('sync.push', { docs: [d] });
  const r = f.call('sync.push', { docs: [d] }); A.equal(r.conflicts.length, 0); A.equal(f.docs('stop')[0].v, 2); A.equal(f.docs('conflict').length, 0);
});
test('背景補的停留時間不算衝突', () => {
  const f = start(); f.call('sync.push', { docs: [edit({ dwellTry2: 5 })] }, 'ED');
  A.equal(f.call('sync.push', { docs: [edit({ dwellTry2: 6 })] }).conflicts.length, 0);
});
test('舊版 App（沒送 base）照舊', () => {
  const f = start(); f.call('sync.push', { docs: [D(1, { name: 'x' }, { v: 2 })] }, 'ED');
  A.equal(f.call('sync.push', { docs: [D(1, { name: 'y' }, { v: 2 })] }).conflicts.length, 1); A.equal(f.docs('stop')[0].data.name, 'x');
});
test('截圖換成雲端編號後會通知手機', () => {
  const f = fake(), r = f.call('sync.push', { docs: [D(2, { name: 'a', shots: ['data:image/jpeg;base64,AAAA'] })] });
  A.deepEqual(r.docs[0].data.shots, ['drive:F1']);
});

const C = (gname, x) => Object.assign({ gid: gname, gname, lat: 34.66, lng: 135.5, types: ['restaurant', 'point_of_interest', 'establishment'], city: '大阪市', area: '中央区', addr: '', status: 'OPERATIONAL' }, x);
const chk = (name, local, city, ...c) => fake().hub._t.geoCheck({ name, local, city }, c);
test('地點檢查：正確的不會誤報', () => {
  for (const [n, l, g, city] of [['挽肉與米 京都店', '挽肉と米 京都店', '挽肉與米 (京都)', '大阪'], ['金澤關東煮 いっぷくや', '金沢おでんいっぷくや', '近江町市場 金沢おでん いっぷくや', '大阪市'], ['A-PRICE 難波千日前店', 'A-プライス 難波千日前店', 'Ａ－プライス 難波千日前店', '大阪'],
    ['北形青果 近江町本店', '北形青果 近江町本店', '北形青果（株） 本店', ''], ['四天王寺（布袋堂）', '四天王寺', '四天王寺', '大阪']]) A.equal(chk(n, l, city, C(g)).level, '精準', n + JSON.stringify(chk(n, l, city, C(g)).why));
});
test('地點檢查：抓得到錯的', () => {
  A.equal(chk('某咖啡', 'なにわ珈琲', '大阪', C('大阪市', { types: ['locality', 'political'] })).level, '區域');
  A.match(chk('某咖啡', 'なにわ珈琲', '大阪', C('ローソン 難波店')).why[0], /名稱對不上/);
  A.match(chk('一蘭 京都店', '一蘭 京都店', '京都', C('一蘭 京都店')).why[0], /城市不一樣/);
  A.match(chk('一蘭', '一蘭', '大阪', C('一蘭 梅田店', { lat: 34.70 }), C('一蘭 難波店')).why[0], /別家分店/);
  A.match(chk('老店', '老店舗', '大阪', C('老店舗', { status: 'CLOSED_PERMANENTLY' })).why[0], /歇業/);
  A.equal(chk('x', 'x', '').level, '未定位');
});
test('地點檢查：第二筆明顯比較像就換', () => A.equal(chk('いっぷくや', 'いっぷくや', '', C('近江町市場'), C('いっぷくや')).c.gname, 'いっぷくや'));

test('捷徑存地點：可疑的會標出來', () => {
  const f = fake({ fetch: (u) => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(/generativelanguage/.test(u)
    ? { candidates: [{ content: { parts: [{ text: JSON.stringify({ city: '大阪', country: '日本', places: [{ name: 'なにわ珈琲', local: 'なにわ珈琲', city: '大阪', type: '咖啡甜點' }] }) }] } }] }
    : { places: [{ id: 'G1', displayName: { text: '大阪市' }, location: { latitude: 34.6, longitude: 135.5 }, types: ['locality', 'political'], addressComponents: [] }] }) }) });
  const r = f.call('quick.add', { text: 'なにわ珈琲 おすすめ' });
  A.match(r.msg, /位置要再看一下：なにわ珈琲/); A.equal(f.docs('place')[0].data.geoLevel, '區域');
});

test('票券圖存成私人檔案，不開連結分享，只有可編輯的成員拿得到', () => {
  const f = fake(), b = { id: id('bkg', 1), kind: 'booking', trip: null, v: 1, data: { name: '門票', files: ['data:image/jpeg;base64,AAAA'] } };
  const r = f.call('sync.push', { docs: [b] }); A.deepEqual(r.docs[0].data.files, ['priv:F1']); A.equal(f.shared(), 0);
  f.sheets.tokens.rows.push(['VW', 'per_x', 'viewer', '', '']);
  A.match(f.call('files.get', { id: b.id, ref: 'priv:F1' }).url, /^data:image/);
  A.throws(() => f.call('files.get', { id: b.id, ref: 'priv:OTHER' }), /找不到/); A.throws(() => f.call('files.get', { id: b.id, ref: 'priv:F1' }, 'VW'), /權限/);
  A.equal(f.call('sync.pull', { since: 0 }, 'VW').docs.find((d) => d.kind === 'booking').data.files, undefined);
});
test('別趟旅程的成員拿不到票券圖', () => {
  const f = fake(); f.call('sync.push', { docs: [{ id: id('bkg', 1), kind: 'booking', trip: id('trp', 1), v: 1, data: { files: ['data:image/jpeg;base64,AAAA'] } }] });
  f.sheets.tokens.rows.push(['T2', 'per_y', 'editor', id('trp', 2), '']);
  A.throws(() => f.call('files.get', { id: id('bkg', 1), ref: 'priv:F1' }, 'T2'), /找不到/);
});
test('匯入行程檔：只有擁有者可以，已經有的不覆蓋', () => {
  const f = fake({ files: { 'a.json': JSON.stringify([D(1, { name: '新的' }), D(2, { name: '第二個' })]) } }); f.call('sync.push', { docs: [D(1, base)] });
  A.throws(() => f.call('trip.import', { name: 'a.json' }, 'ED'), /權限/); A.equal(f.call('trip.import', { name: 'a.json' }).saved, 1); A.equal(f.docs('stop').find((d) => d.id === id('stp', 1)).data.name, '圖書館');
  A.equal(f.call('trip.import', { name: 'a.json' }).saved, 0); A.throws(() => f.call('trip.import', { name: 'x' }), /找不到/);
});
