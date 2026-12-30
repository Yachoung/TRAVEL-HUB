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

const G_TEXT = '金刀比羅宮は香川県琴平町にある神社。' + '参道の石段は本宮まで785段あり、奥社まで登ると1368段になる。桜馬場は春に桜のトンネルとなる名所である。'.repeat(3) + '\n== 脚注 ==\n秘密の脚注';
const guideFetch = (ai, seen) => (u, o) => ({ getResponseCode: () => 200, getContentText: () => { seen.push(u + ' ' + ((o && o.payload) || '')); return JSON.stringify(
  /generativelanguage/.test(u) ? { candidates: [{ content: { parts: [{ text: JSON.stringify(ai) }] } }] }
    : /wbgetentities/.test(u) ? { entities: { Q1: { sitelinks: { jawiki: { title: '金刀比羅宮' } } } } }
      : /gsrsearch/.test(u) ? { query: { pages: [{ index: 1, title: '遠い神社', coordinates: [{ lat: 43, lon: 141 }] }] } }
        : { query: { pages: [{ title: '金刀比羅宮', extract: G_TEXT }] } }); } });
const withSheets = (f) => { f.sheets.guides = { rows: [['key', 'name', 'json', 'at']] }; const s = f.sheets.guides; s.getDataRange = () => ({ getValues: () => s.rows }); s.appendRow = (x) => s.rows.push(x); s.getRange = (r) => ({ setValues: (v) => { s.rows[r - 1] = v[0]; } }); return f; };
test('景點特色：原文找不到的、有價錢的都丟掉；存起來下次不再問 AI', () => {
  const seen = [], f = withSheets(fake({ fetch: guideFetch({ places: [{ i: 0, one: '海神總本宮', do: [
    { t: '走', x: '沿石階走到本宮，共 785 階', min: 62, q: '参道の石段は本宮まで785段あり' }, { t: '看', x: '春天走進櫻馬場的櫻花隧道', min: 20, q: '桜馬場は春に桜のトンネル' },
    { t: '吃', x: '吃參道的名產霜淇淋', min: 10, q: 'ソフトクリームが有名である' }, { t: '看', x: '門票 500 日圓的寶物館', min: 10, q: '参道の石段は本宮まで785段' }] }] }, seen) }));
  const g = f.call('places.guide', { items: [{ id: 'a', name: '金刀比羅宮', wd: 'Q1' }] }).guides.a;
  A.deepEqual(g.do.map((d) => d.x), ['沿石階走到本宮，共 785 階', '春天走進櫻馬場的櫻花隧道']); A.equal(g.do[0].min, 60); A.match(g.src[0].url, /ja\.wikipedia/);
  A.ok(!seen.some((s) => /秘密の脚注/.test(s))); const n = seen.length; f.call('places.guide', { items: [{ id: 'b', name: '別名', wd: 'Q1' }] }); A.equal(seen.length, n);
  A.throws(() => { f.sheets.tokens.rows.push(['VW', 'x', 'viewer', '', '']); f.call('places.guide', { items: [] }, 'VW'); }, /權限/);
});
test('景點特色：同名但離很遠的條目不用', () => {
  const seen = [], f = withSheets(fake({ fetch: guideFetch({ places: [] }, seen) })), g = f.call('places.guide', { items: [{ id: 'a', name: '遠い神社', lat: 34, lng: 133 }] }).guides.a;
  A.deepEqual(g.do, []); A.ok(!seen.some((s) => /generativelanguage/.test(s)));
});
test('附近點心和購物：歇業、評分低、評論少的不要', () => {
  const P = (id, r, c, s) => ({ id, displayName: { text: id }, rating: r, userRatingCount: c, businessStatus: s, location: { latitude: 34, longitude: 133 }, primaryType: 'cafe' });
  const f = fake({ fetch: () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify({ places: [P('好', 4.3, 200, 'OPERATIONAL'), P('歇', 4.8, 900, 'CLOSED_PERMANENTLY'), P('低', 3.1, 900, 'OPERATIONAL'), P('少', 5, 3, 'OPERATIONAL')] }) }) });
  const r = f.call('places.around', { lat: 34, lng: 133 }); A.deepEqual(r.eat.map((p) => p.gid), ['好']); A.equal(r.shop.length, 1); A.throws(() => f.call('places.around', {}), /沒有位置/);
});
test('places.local：找當地店家，去掉餐廳、歇業、評論太少和重複', () => {
  const P = (id, t, r, c, s) => ({ id, displayName: { text: id }, rating: r, userRatingCount: c, businessStatus: s || 'OPERATIONAL', location: { latitude: 34, longitude: 133 }, primaryType: t }), q = [];
  const f = fake({ fetch: (u, o) => { q.push(JSON.parse(o.payload)); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ places: [P('商店街', 'market', 4.1, 900), P('食堂', 'japanese_restaurant', 4.6, 900), P('歇', 'store', 4.6, 900, 'CLOSED_PERMANENTLY'), P('少', 'store', 5, 3)] }) }; } });
  A.deepEqual(f.call('places.local', { lat: 34, lng: 133, words: ['商店街', '名産', '第三個'] }).places.map((p) => p.gid), ['商店街']); A.equal(q.length, 2); A.ok(q[0].locationRestriction.rectangle.low.latitude < 34);
  A.throws(() => f.call('places.local', { words: ['x'] }), /沒有位置/); A.throws(() => f.call('places.local', { lat: 34, lng: 133 }), /沒有要找/);
});
test('AI 太忙（503）會換下一個模型，額度用完（429）就停', () => {
  const run = (code, times = 1) => { const seen = []; const f = withSheets(fake({ fetch: (u, o) => { if (!/generativelanguage/.test(u)) return guideFetch({}, [])(u, o); seen.push(u); return { getResponseCode: () => (seen.length <= times ? code : 200), getContentText: () => JSON.stringify(seen.length <= times ? { error: { message: 'busy' } } : { candidates: [{ content: { parts: [{ text: '{"places":[]}' }] } }] }) }; } })); try { f.call('places.guide', { items: [{ id: 'a', name: 'x', wd: 'Q1' }] }); } catch (e) { /* 429 */ } return seen.length; };
  A.equal(run(503), 2); A.equal(run(429), 1); A.equal(run(503, 3), 4);
});

test('維基百科擋太快：不可以存成沒資料，下次要再試', () => {
  let bad = true; const seen = [], ok = guideFetch({ places: [] }, seen);
  const f = withSheets(fake({ fetch: (u, o) => (bad && /wikipedia|wikidata/.test(u) ? { getResponseCode: () => 429, getContentText: () => 'slow down' } : ok(u, o)) }));
  const g = f.call('places.guide', { items: [{ id: 'a', name: '城', lat: 34, lng: 133 }] }).guides.a;
  A.equal(g.retry, true); A.equal(f.sheets.guides.rows.length, 1); bad = false;
  A.ok(!f.call('places.guide', { items: [{ id: 'a', name: '城', lat: 34, lng: 133 }] }).guides.a.retry); A.equal(f.sheets.guides.rows.length, 2);
});

test('景點特色：AI 回簡體會轉成繁體，簡體的「免费」也擋得到', () => {
  const f = withSheets(fake({ fetch: guideFetch({ places: [{ i: 0, one: '四国最大城郭', do: [{ t: '走', x: '看连立式天守和城门', min: 30, q: '参道の石段は本宮まで785段あり' }, { t: '玩', x: '免费体验试穿铠甲', min: 20, q: '桜馬場は春に桜のトンネル' }] }] }, []) }));
  const g = f.call('places.guide', { items: [{ id: 'a', name: '城', wd: 'Q1' }] }).guides.a;
  A.deepEqual(g.do.map((d) => d.x), ['看連立式天守和城門']); A.equal(g.one, '四國最大城郭');
});

test('相簿：修圖前的版本給成員，分享網址拿不到；還在上傳時快取只留 10 分鐘', () => {
  const it = (l) => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const file = (n, body) => ({ getName: () => n, getId: () => 'ID_' + n, getLastUpdated: () => new Date(1), getBlob: () => ({ getDataAsString: () => JSON.stringify(body) }) });
  const dir = (n, files, dirs) => ({ getName: () => n, getId: () => 'D' + n, setSharing() {}, getFiles: () => it(files), getFolders: () => it(dirs || []), getFilesByName: (x) => it(files.filter((f) => f.getName() === x)), getFoldersByName: (x) => it((dirs || []).filter((d) => d.getName() === x)) });
  const run = (up) => { const ttl = [], root = dir('展示區', [file('index.json', { trips: [{ trip: 't', name: '測試', folder: 'K' }] })], [dir('K', [file('manifest.json', { trip: {}, days: [], items: [
    { id: 'a', kind: 'photo', file: 'D1/a.jpg', before: 'D1/a__before.jpg', edited: true }, { id: 'b', kind: 'photo', file: 'D1/b.jpg' }] })], [dir('D1', up.map((n) => file(n)))])]);
    const f = fake({ ttl, drive: { Access: {}, Permission: {}, getFolderById: () => root, getFoldersByName: () => it([root]) } }); f.sheets.shares = { rows: [] }; return { m: f.call('album.manifest', { folder: 'K' }), ttl }; };
  let r = run(['a.jpg', 'a__before.jpg', 'b.jpg']); A.deepEqual(r.m.items.map((x) => [x.fid, x.bfid]), [['ID_a.jpg', 'ID_a__before.jpg'], ['ID_b.jpg', undefined]]); A.equal(r.ttl.pop(), 21600);
  r = run(['a.jpg', 'b.jpg']); A.equal(r.m.items[0].bfid, undefined); A.equal(r.m.pending, 0); A.equal(r.ttl.pop(), 600);
});

test('人物：命名、篩選名單、單張修改；看的人不能改，分享網址拿不到', () => {
  const it = (l) => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const file = (n, body) => ({ getName: () => n, getId: () => 'ID_' + n, getLastUpdated: () => new Date(1), getBlob: () => ({ getDataAsString: () => JSON.stringify(body) }) });
  const dir = (n, files, dirs) => ({ getName: () => n, getId: () => 'D' + n, setSharing() {}, getFiles: () => it(files), getFolders: () => it(dirs || []), getFilesByName: (x) => it(files.filter((f) => f.getName() === x)), getFoldersByName: (x) => it((dirs || []).filter((d) => d.getName() === x)) });
  const man = { trip: { folder: 'K' }, days: [], items: [{ id: 'a', kind: 'photo', file: 'D1/a.jpg', nf: 2, pp: ['g1', 'g2'] }, { id: 'b', kind: 'photo', file: 'D1/b.jpg', nf: 1, pp: ['g3'] }, { id: 'c', kind: 'photo', file: 'D1/c.jpg', nf: 0 }] };
  const ppl = { groups: [{ id: 'g1', n: 9, samples: [{ folder: 'K', id: 'a', box: [0, 0, .1, .1] }, { folder: '別趟', id: 'z', box: [0, 0, .1, .1] }] }, { id: 'g2', n: 9, samples: [{ folder: 'K', id: 'a', box: [.5, 0, .1, .1] }] }, { id: 'g3', n: 9, samples: [{ folder: 'K', id: 'b', box: [0, 0, .1, .1] }] }, { id: 'g9', n: 9, samples: [{ folder: '別趟', id: 'z', box: [0, 0, .1, .1] }] }] };
  const root = dir('展示區', [file('index.json', { trips: [{ trip: 't', name: '測試', folder: 'K' }] }), file('people.json', ppl)], [dir('K', [file('manifest.json', man)], [dir('D1', ['a.jpg', 'b.jpg', 'c.jpg'].map((n) => file(n)))])]);
  const f = fake({ drive: { Access: {}, Permission: {}, getFolderById: () => root, getFoldersByName: () => it([root]) } });
  const rows = [['key', 'value', 'by', 'time']]; f.sheets.shares = { rows: [] };
  f.sheets.faces = { rows, getLastRow: () => rows.length, appendRow: (x) => rows.push(x), getRange: (r, c, n) => ({ getValues: () => rows.slice(r - 1, r - 1 + n).map((x) => x.slice(c - 1)), setValues: (v) => { rows[r - 1].splice(c - 1, v[0].length, ...v[0]); } }) };
  f.sheets.tokens.rows.push(['VW', 'per_x', 'viewer', '', '']);
  const who = () => f.call('album.manifest', { folder: 'K' }).items.map((x) => [x.who, x.ask]);
  A.deepEqual(who(), [[undefined, 2], [undefined, 1], [undefined, undefined]]); A.equal(f.call('album.manifest', { folder: 'K' }).items[2].nf, 0);
  const g = f.call('album.people', { folder: 'K' }); A.deepEqual(g.groups.map((x) => [x.id, x.n, x.faces.length, x.name]), [['g1', 1, 1, ''], ['g2', 1, 1, ''], ['g3', 1, 1, '']]);   // 別趟的不給
  f.call('album.faceName', { folder: 'K', gid: 'g1', name: '媽媽' }); f.call('album.faceName', { folder: 'K', gid: 'g2', name: '×' }); f.call('album.faceName', { folder: 'K', gid: 'g3', name: '=媽媽' });
  A.deepEqual(who(), [[['媽媽'], undefined], [['媽媽'], undefined], [undefined, undefined]]);
  A.deepEqual(f.call('album.faceFix', { folder: 'K', id: 'b', names: ['爸爸', '爸爸', ''] }), { who: ['爸爸'], ask: 0 }); A.deepEqual(who()[1][0], ['爸爸']);
  A.deepEqual(f.call('album.faceFix', { folder: 'K', id: 'b', names: [] }).who, []); A.deepEqual(f.call('album.faceFix', { folder: 'K', id: 'b', names: null }).who, ['媽媽']);
  f.call('album.faceName', { folder: 'K', gid: 'g1', name: '' }); A.equal(who()[0][1], 1); A.equal(rows.length, 7);
  // 收起來：編輯的人看得到標記，其他人完全拿不到；程式建議的可以放回去
  man.items.push({ id: 'v', kind: 'video', file: 'D1/a.jpg', poster: 'D1/b.jpg', dur: 2, hint: '太短' });
  const M = (tk) => { const m = f.call('album.manifest', { folder: 'K' }, tk); return [m.items.map((x) => x.id + (x.hide ? '!' : '')).join(), m.videos.map((x) => x.id + (x.hide ? '!' + (x.hint || '') : '')).join()]; };
  A.deepEqual(M(), ['a,b,c', 'v!太短']); A.deepEqual(M('VW'), ['a,b,c', '']);
  f.call('album.hide', { folder: 'K', id: 'b', hide: true }); f.call('album.hide', { folder: 'K', id: 'v', hide: false }); A.deepEqual(M(), ['a,b!,c', 'v']); A.deepEqual(M('VW'), ['a,c', 'v']);
  A.deepEqual(f.call('album.people', { folder: 'K' }).groups.map((x) => x.id), ['g1', 'g2']);
  f.call('album.hide', { folder: 'K', id: 'b', hide: false }); A.deepEqual(M('VW'), ['a,b,c', 'v']); A.throws(() => f.call('album.hide', { folder: 'K', id: 'b', hide: true }, 'VW'), /權限/); A.throws(() => f.call('album.hide', { folder: 'K', id: 'zz', hide: true }), /找不到/);
  A.throws(() => f.call('album.faceName', { folder: 'K', gid: 'g9', name: 'x' }), /沒有這個人/);
  A.throws(() => f.call('album.faceName', { folder: 'K', gid: 'g1', name: 'x' }, 'VW'), /權限/); A.equal(f.call('album.people', { folder: 'K' }, 'VW').canEdit, false);
});

/* 假的 Drive：可以數讀了幾個檔、模擬每讀一個檔花多久 */
function bigDrive(days, ms, body) {
  const clock = { t: 1.8e12, reads: 0, folders: 0 }, store = {}, props = {};
  const it = (l, from = 0) => { let i = from; return { hasNext: () => i < l.length, next: () => { const x = l[i++]; if (x.photo) { clock.reads++; clock.t += ms; } return x; }, getContinuationToken: () => JSON.stringify([l.day, i]) }; };
  const file = (n, id) => ({ photo: true, getName: () => n, getId: () => id });
  const lists = {}; Object.keys(days).forEach((d) => { lists[d] = days[d].map((n) => file(n, 'ID_' + n)); lists[d].day = d; });
  const mf = { getName: () => 'manifest.json', getLastUpdated: () => new Date(clock.mf || 1), getBlob: () => ({ getDataAsString: () => JSON.stringify(body()) }) };
  const trip = { getName: () => 'K', getFilesByName: () => it([mf]), getFolders: () => { clock.folders++; return it(Object.keys(lists).map((d) => ({ getName: () => d, getFiles: () => it(lists[d]) }))); } };
  const idx = { getBlob: () => ({ getDataAsString: () => JSON.stringify({ trips: [{ trip: 't', name: '測試', folder: 'K', photos: 9 }] }) }) };
  const root = { getId: () => 'R', setSharing() {}, getFilesByName: (n) => it(n === 'index.json' ? [idx] : []), getFoldersByName: () => it([trip]) };
  const wrap = (n) => ({ setContent: (t) => { store[n] = t; }, getBlob: () => ({ getDataAsString: () => store[n] }) });
  const hubF = { getFilesByName: (n) => it(store[n] ? [wrap(n)] : []), createFile: (n, t) => { store[n] = t; return wrap(n); } };
  const drive = { Access: {}, Permission: {}, getFolderById: (id) => (id === 'HUB' ? hubF : root), getFoldersByName: () => it([root]), continueFileIterator: (tok) => { const [d, i] = JSON.parse(tok); return it(lists[d], i); } };
  return { clock, store, drive, lists, file };
}
const withClock = (clock, fn) => { const real = Date.now; Date.now = () => clock.t; try { return fn(); } finally { Date.now = real; } };

test('相簿很大：一次最多數 15 秒、沒數完接著數、數過的不重數', () => {
  const names = (d) => Array.from({ length: 400 }, (_, i) => d + '_' + i + '.jpg');
  const days = { D1: names('a'), D2: names('b'), D3: names('c') };
  const items = () => Object.keys(days).flatMap((d) => days[d].map((n) => ({ id: n, kind: 'photo', file: d + '/' + n })));
  const b = bigDrive(days, 30, () => ({ trip: {}, days: [], items: items() }));   // 1200 張、每張 30 毫秒＝36 秒
  const f = fake({ drive: b.drive, hubFolder: 'HUB' });
  withClock(b.clock, () => {
    let t0 = b.clock.t; f.call('album.trips'); A.ok(b.clock.t - t0 < 1000, '首頁不可以數整趟'); b.clock.reads = 0;
    let n = 0, r; do { t0 = b.clock.t; r = f.call('album.manifest', { folder: 'K' }); A.ok(b.clock.t - t0 < 17000, '單次太久 ' + (b.clock.t - t0)); n++; } while (r.more && n < 9);
    A.equal(n, 3); A.equal(r.items.length, 1200); A.equal(r.pending, 0); A.equal(b.clock.reads, 1200);
    A.equal(r.items[777].fid, 'ID_' + r.items[777].id);
    f.call('album.manifest', { folder: 'K' }); A.equal(b.clock.reads, 1200, '數過的不重數');
    const c = f.call('album.trips').trips[0].covers; A.equal(c.length, 3); A.equal(b.clock.reads, 1200);
  });
});
test('相簿還在上傳：缺的那天 10 分鐘後才再數，其他天不動', () => {
  const days = { D1: ['a1.jpg', 'a2.jpg'], D2: ['b1.jpg'] };
  const b = bigDrive(days, 1, () => ({ trip: {}, days: [], items: [['D1', 'a1'], ['D1', 'a2'], ['D2', 'b1'], ['D2', 'b2']].map(([d, n]) => ({ id: n, kind: 'photo', file: d + '/' + n + '.jpg' })) }));
  const f = fake({ drive: b.drive, hubFolder: 'HUB' });
  withClock(b.clock, () => {
    let r = f.call('album.manifest', { folder: 'K' }); A.equal(r.more, false); A.equal(r.pending, 1); A.equal(b.clock.reads, 3);
    b.lists.D2.push(b.file('b2.jpg', 'ID_b2.jpg'));
    f.call('album.manifest', { folder: 'K' }); A.equal(b.clock.reads, 3);
    b.clock.t += 11 * 60000; r = f.call('album.manifest', { folder: 'K' }); A.equal(r.pending, 0); A.equal(b.clock.reads, 5);
    b.lists.D1[0] = b.file('a1.jpg', 'NEW'); b.clock.t += 25 * 3600000; r = f.call('album.manifest', { folder: 'K' }); A.equal(r.items[0].fid, 'NEW', '一天重看一次，換過的檔案會更新');
    A.throws(() => f.call('album.scan', {}, 'ED'), /權限/); A.equal(f.call('album.scan').trips[0].ready, 4);
  });
});
test('照片到齊、只差影片：打開不用等，影片傳好了會自己出現', () => {
  const days = { D1: Array.from({ length: 900 }, (_, i) => 'a' + i + '.jpg') };
  const items = days.D1.map((n) => ({ id: n, kind: 'photo', file: 'D1/' + n })).concat({ id: 'v', kind: 'video', file: 'D1/v.mp4', poster: 'D1/a0.jpg' });
  const b = bigDrive(days, 30, () => ({ trip: {}, days: [], items: items.map((x) => ({ ...x })) })), f = fake({ drive: b.drive, hubFolder: 'HUB' });
  withClock(b.clock, () => {
    f.call('album.scan'); b.lists.D1.push(b.file('v.mp4', 'ID_v')); let n = b.clock.reads;
    b.clock.t += 11 * 60000; let r = f.call('album.manifest', { folder: 'K' }); A.equal(b.clock.reads, n); A.equal(r.more, false); A.equal(r.pendingVideos, 1);
    b.clock.t += 3 * 3600000;
    for (let i = 0; i < 6; i++) { const t0 = b.clock.t; r = f.call('album.manifest', { folder: 'K' }); A.equal(r.more, false); A.ok(b.clock.t - t0 < 7000); }
    A.equal(r.videos[0].vid, 'ID_v'); A.equal(r.pendingVideos, 0);
  });
});
test('照片附近的地名：問過就永久記住，額度滿了不要存成空白', () => {
  let n = 0, full = false; const b = bigDrive({}, 0, () => ({}));
  const f = fake({ drive: b.drive, hubFolder: 'HUB', fetch: () => { n++; if (full) throw new Error('連不上'); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ places: n % 2 ? [] : [{ displayName: { text: '聖彼得教堂' } }] }) }; } });
  A.deepEqual(f.call('album.placeNames', { pts: [[48.1351, 11.5762]] }).names, ['聖彼得教堂']); A.equal(n, 2);
  A.deepEqual(f.call('album.placeNames', { pts: [[48.13512, 11.57618]] }).names, ['聖彼得教堂']); A.equal(n, 2); A.ok(b.store['album-places.json']);
  full = true; A.deepEqual(f.call('album.placeNames', { pts: [[1, 1]] }).names, ['']); full = false; A.equal(JSON.parse(b.store['album-places.json'])['1.000,1.000'], undefined);
});
test('相簿名稱帶年份；只被邀請進某一趟的人看得到那一趟、看不到別趟', () => {
  const it = (l) => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const J = (n, o) => ({ getName: () => n, getLastUpdated: () => new Date(1), getBlob: () => ({ getDataAsString: () => JSON.stringify(o) }) });
  const T = [['K', '京阪紅葉旅', '2026-12-05'], ['E', '2026 奧地利', '2026-02-16']];
  const dir = (t) => ({ getName: () => t[0], getFilesByName: () => it([J('manifest.json', { trip: { folder: t[0], name: t[1], start: t[2] }, days: [], items: [] })]), getFolders: () => it([]) });
  const root = { getId: () => 'R', setSharing() {}, getFilesByName: (n) => it(n === 'index.json' ? [J(n, { trips: T.map((t) => ({ trip: t[0], folder: t[0], name: t[1], start: t[2] })) })] : []), getFoldersByName: (n) => it(T.filter((t) => t[0] === n).map(dir)) };
  const f = fake({ drive: { Access: {}, Permission: {}, getFolderById: () => root, getFoldersByName: () => it([root]) } });
  A.deepEqual(f.call('album.trips').trips.map((t) => t.name), ['2026 京阪紅葉旅', '2026 奧地利']); A.equal(f.call('album.manifest', { folder: 'K' }).trip.name, '2026 京阪紅葉旅');
  f.sheets.docs.rows.push(['trp_a', 'trip', '', JSON.stringify({ id: 'trp_a', kind: 'trip', data: { name: '2026 京阪紅葉旅', start: '2026-12-05' } }), '1', '']);
  f.sheets.tokens.rows.push(['FR', 'per_y', 'viewer', 'trp_a', '']);
  A.deepEqual(f.call('album.trips', {}, 'FR').trips.map((t) => t.folder), ['K']); A.throws(() => f.call('album.manifest', { folder: 'E' }, 'FR'));
});

test('照片在 NAS：只有設定好才用、每個檔案各自簽章、清單直接跟 NAS 要、斷線先用舊的、別人先看雲端', () => {
  const C = require('crypto'), key = 'a'.repeat(64), it = (l) => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const man = { trip: { folder: '2026 京都', name: '京都', start: '2026-12-05' }, days: [], items: [{ id: 'a', kind: 'photo', file: 'Day1 12-05/IMG_1 (1).jpg', before: 'Day1 12-05/IMG_1 (1)__before.jpg', edited: true, gps: [1, 2] }, { id: 'b', kind: 'photo', file: 'Day1 12-05/IMG_2.jpg' }, { id: 'v', kind: 'video', file: 'Day1 12-05/v.mp4', poster: 'Day1 12-05/v__poster.jpg', dur: 9 }, { id: 'w', kind: 'video', file: null }] };
  let down = false, hits = 0; const sigOk = (u) => { const m = /^https:\/\/trip-photos\.t1\.ts\.net\/j\/(\d+)\/([\w-]{22})\/(.+)$/.exec(u), p = decodeURIComponent(m[3]); A.equal(m[2], C.createHash('md5').update(m[1] + '/' + p + ' ' + key).digest('base64url')); A.ok(m[1] * 1000 - Date.now() <= 300000); return p; };
  const fetch = (u) => { hits++; if (down) throw new Error('timeout'); const p = sigOk(u); const b = p === 'index.json' ? { generated: 'g1', trips: [{ folder: '2026 京都', name: '京都', start: '2026-12-05', photos: 2 }] } : p === 'people.json' ? { groups: [] } : man; return { getResponseCode: () => 200, getContentText: () => JSON.stringify(b) }; };
  const drv = { getName: () => 'x', getId: () => 'R', setSharing() {}, getFilesByName: (n) => it(n === 'index.json' ? [{ getBlob: () => ({ getDataAsString: () => JSON.stringify({ trips: [{ folder: 'OLD', name: '雲端', start: '2024-01-01' }] }) }) }] : []), getFoldersByName: () => it([]), getFolders: () => it([]) };
  const mem = {}, f = fake({ fetch, cache: mem, drive: { Access: {}, Permission: {}, getFolderById: () => drv, getFoldersByName: () => it([drv]) } }); f.sheets.shares = { rows: [], getLastRow: () => 0 };
  A.deepEqual(f.call('album.trips', { nas: 1 }).trips.map((t) => t.folder), ['OLD']); A.equal(hits, 0);
  A.throws(() => f.call('config.set', { name: 'NAS_IMG', value: 'https://evil.com#' + key }), /設定碼/); A.throws(() => f.call('config.set', { name: 'NAS_IMG', value: 'x' }, 'ED'), /權限/);
  f.call('config.set', { name: 'NAS_IMG', value: ' https://trip-photos.t1.ts.net#' + key + '\n' }); A.equal(f.call('config.status').NAS_IMG, 'https://trip-photos.t1.ts.net'); A.ok(!JSON.stringify(f.call('config.status')).includes('aaaa'));
  let r = f.call('album.manifest', { folder: '2026 京都', nas: 1 }); A.equal(r.nas, 'https://trip-photos.t1.ts.net'); A.equal(r.items.length, 2); A.equal(r.videos.length, 1); A.equal(r.pending, 0); A.equal(r.more, false);
  const chk = (ref, p) => { const m = /^nas\/(\d{10})\/([\w-]{22})\/(.+)$/.exec(ref); A.equal(m[3], p); A.equal(m[2], C.createHash('md5').update(m[1] + '/' + p + ' ' + key).digest('base64url')); const d = m[1] - Date.now() / 1000; A.ok(d > 172800 - 5 && d <= 345600, d); };
  chk(r.items[0].fid, '2026 京都/Day1 12-05/IMG_1 (1).jpg'); chk(r.items[0].bfid, '2026 京都/Day1 12-05/IMG_1 (1)__before.jpg'); chk(r.videos[0].vid, '2026 京都/Day1 12-05/v.mp4'); chk(r.videos[0].fid, '2026 京都/Day1 12-05/v__poster.jpg');
  A.ok(!JSON.stringify(r).includes(key));
  const t = f.call('album.trips', { nas: 1 }); A.equal(t.trips[0].covers.length, 2); chk(t.trips[0].covers[0], '2026 京都/Day1 12-05/IMG_1 (1).jpg');
  // 沒開放給大家之前：別人、舊版 App 都還是雲端
  A.deepEqual(f.call('album.trips', { nas: 1 }, 'ED').trips.map((x) => x.folder), ['OLD']); A.deepEqual(f.call('album.trips').trips.map((x) => x.folder), ['OLD']);
  f.call('config.set', { name: 'NAS_IMG_WHO', value: 'all' }); A.equal(f.call('album.manifest', { folder: '2026 京都', nas: 1 }, 'ED').items.length, 2);
  // 分享網址：沒有位置、沒有修圖前
  const sr = [['id'], ['s1', '2026 京都', Date.now() + 1e6, '']]; f.sheets.shares = { getLastRow: () => 2, getRange: () => ({ getValues: () => sr.slice(1) }) };
  const s = f.call('album.shared', { id: 's1', nas: 1 }); A.equal(s.items.length, 2); A.equal(s.items[0].bfid, undefined); A.equal(s.items[0].gps, undefined); A.equal(s.canDownload, false);
  // 快取、斷線
  hits = 0; f.call('album.manifest', { folder: '2026 京都', nas: 1 }); A.equal(hits, 0);
  const real = Date.now; Date.now = () => real() + 400000; try { down = true; A.equal(f.call('album.manifest', { folder: '2026 京都', nas: 1 }).items.length, 2); Object.keys(mem).forEach((k) => delete mem[k]); A.throws(() => f.call('album.manifest', { folder: '2026 京都', nas: 1 }), /連不到家裡的 NAS/); } finally { Date.now = real; }
  f.call('config.set', { name: 'NAS_IMG', value: '' }); A.deepEqual(f.call('album.trips', { nas: 1 }).trips.map((x) => x.folder), ['OLD']);
});
test('離線地圖：沒開照片出口就沒有；有開給簽章網址，別人要等開放', () => {
  const C = require('crypto'), key = 'b'.repeat(64), f = require('./fake.js')({ fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{}' }) });
  A.deepEqual(f.call('maps.files'), {}); f.call('config.set', { name: 'NAS_IMG', value: 'https://trip-photos.t1.ts.net#' + key }); const r = f.call('maps.files'); A.equal(r.base, 'https://trip-photos.t1.ts.net');
  const m = /^t\/(\d{10})\/([\w-]{22})\/jp\.pmtiles$/.exec(r.files.jp); A.equal(m[2], C.createHash('md5').update(m[1] + '/maps/jp.pmtiles ' + key).digest('base64url')); A.ok(!JSON.stringify(r).includes(key)); A.deepEqual(f.call('maps.files', {}, 'ED'), {});
});
test('自己加另一台裝置：同一個人、同權限、只能用兩次；沒有名字的權杖不行', () => {
  const f = fake(), me = id('per', 1), wife = id('per', 2);
  f.call('sync.push', { docs: [{ id: me, kind: 'person', trip: null, v: 1, data: { name: '我', isOwner: true } }, { id: wife, kind: 'person', trip: null, v: 1, data: { name: '太太' } }] });
  const a = f.call('invite.self', { member: me }); A.equal(a.role, 'editor'); A.ok(a.exp < Date.now() + 9e7);
  const t = f.call('invite.redeem', { code: a.code }); A.deepEqual([t.member, t.role, t.trip, t.name], [me, 'editor', '', '我']);
  A.throws(() => f.call('stats', {}, t.token), /權限不足/);                                   // 平板不會拿到管理權限
  f.call('invite.redeem', { code: a.code }); A.throws(() => f.call('invite.redeem', { code: a.code }), /太多次/);
  const v = f.call('invite.redeem', { code: f.call('invite.create', { member: wife, role: 'viewer', trip: 'trp_x', name: '太太' }).code });
  const w = f.call('invite.redeem', { code: f.call('invite.self', { member: me, role: 'editor' }, v.token).code }); A.deepEqual([w.member, w.role, w.trip, w.name], [wife, 'viewer', 'trp_x', '太太']); // 不能冒充別人或升權限
  A.throws(() => f.call('invite.self', { member: wife }), /找不到你的名字/); f.sheets.tokens.rows.push(['NONAME', '', 'editor', '', '']); A.throws(() => f.call('invite.self', {}, 'NONAME'), /沒有連到你的名字/);
  A.ok(f.call('invite.revokeMember', { member: wife }).revoked >= 2); A.throws(() => f.call('sync.pull', { since: 0 }, w.token), /作廢/);
});

test('行程卡筆記：存得進後端，只能看的人看得到、不能寫', () => {
  const f = fake(), n = { id: 'not_' + '1'.padStart(26, '0'), kind: 'note', trip: null, v: 1, updated: 1, data: { target: 'x', text: '加蔥免費' } }; f.sheets.tokens.rows.push(['VW', 'per_x', 'viewer', '', '']);
  const r = f.call('sync.push', { docs: [n] }); A.deepEqual(r.errors || [], []); A.equal(f.docs('note')[0].data.text, '加蔥免費'); A.ok(f.call('sync.pull', { since: 0 }, 'VW').docs.some((d) => d.kind === 'note')); { const r = f.call('sync.push', { docs: [n] }, 'VW'); A.equal(r.saved.length + r.merged.length, 0); A.match(r.errors[0].error, /只能看/); }
});
