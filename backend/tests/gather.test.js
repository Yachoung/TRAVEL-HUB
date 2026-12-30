const test = require('node:test'), A = require('node:assert'), fake = require('./fake.js');
const ID = 'gat_01MA0Z5SP815D69CF6Q7Z0AX5D', doc = (x) => ({ id: ID, kind: 'gather', trip: null, v: 1, data: Object.assign({ name: '四國', country: '日本', areas: ['松山', '高松'], lat: 34.3, lng: 134, start: '2027-04-03', end: '2027-04-10', on: true }, x) });
function mk(over) {
  const st = { day: '2026-12-25', hour: '5', q: [], price: 3000 }, ok = (o) => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(o) });
  const f = fake({ now: (x) => (x === 'H' ? st.hour : x === 'yyyy-MM' ? st.day.slice(0, 7) : st.day), fetch: (url, o) => {
    if (/serpapi/.test(url)) return ok({ properties: [{ name: '好飯店', overall_rating: 4.4, reviews: 900, rate_per_night: { extracted_lowest: st.price }, gps_coordinates: { latitude: 34.31, longitude: 134.01 } }, { name: '沒價格', overall_rating: 4.4 }] });
    if (/searchText/.test(url)) { const b = JSON.parse(o.payload); if (/formattedAddress/.test(o.headers['X-Goog-FieldMask'])) return ok({ places: [] }); st.q.push(b.textQuery); const k = st.q.length; return ok({ places: [{ id: 'P' + k, rating: 4.5, userRatingCount: 500 }, { id: 'P_same', rating: 4.1, userRatingCount: 200 }, { id: 'bad', rating: 3.1, userRatingCount: 900 }, { id: 'closed', rating: 4.9, userRatingCount: 900, businessStatus: 'CLOSED_TEMPORARILY' }] }); }
    if (/searchNearby/.test(url)) return ok({ places: [] });
    if (/wikipedia/.test(url)) return ok({ query: { pages: /zh\.wiki.*geosearch/.test(url) ? [{ title: '某座城', coordinates: [{ lat: 34, lon: 134 }], extract: '某座城是建於十七世紀的城堡，天守保存完整，登上去可以看到整個城下町和海景，是當地的代表景點。' }] : [] } });
    if (/generativelanguage/.test(url)) { st.ai = JSON.parse(o.payload).contents[0].parts[0].text; const n = (st.ai.match(/### 景點/g) || []).length; return ok({ candidates: [{ content: { parts: [{ text: JSON.stringify({ a: [...Array(n)].map((_, i) => ({ i, k: i ? -1 : 0, t: i ? '' : '十七世紀的城堡，天守保存完整，登上去可以看到城下町和海景。' })) }) }] } }] }); }
    const id = /places\/([^?]+)/.exec(url)[1]; return ok({ id, displayName: { text: '店 ' + id }, rating: 4.5, userRatingCount: 500, location: { latitude: 34, longitude: 134 } });
  } });
  f.sheets.commands = { rows: [['api', 'args', 'status', 'result', 'time'], ['tick', '{}', '', '', ''], ['ping', '{}', '完成', '', ''], ['tick', '{}', '完成', '', '']] };
  const c = f.sheets.commands; c.getDataRange = () => ({ getValues: () => c.rows.map((r) => r.slice()) }); c.getRange = (r, k, n, m) => ({ setValues: (v) => v[0].forEach((y, i) => { c.rows[r - 1][k - 1 + i] = y; }) });
  /* 跟 Code.gs 的 runCommands 一樣的做法 */
  f.shell = () => { let n = 0; const rows = c.getDataRange().getValues(); for (let i = 1; i < rows.length; i++) if (rows[i][0] && !rows[i][2]) { const r = f.call(rows[i][0], {}); c.rows[i][2] = '完成'; c.rows[i][3] = r; n++; } return n; };
  f.call('sync.push', { docs: [doc(over)] }); f.st = st; return f;
}
test('兩列 tick 輪流，每 10 分鐘剛好執行一次、列數不變', () => { const f = mk(); for (let i = 0; i < 7; i++) A.equal(f.shell(), 1); A.equal(f.sheets.commands.rows.length, 4); });
test('只有一個地區：一天 4 輪都給它；兩個就平分；三個各一輪', () => {
  const run = (n) => { const f = mk(); for (let k = 1; k < n; k++) f.call('sync.push', { docs: [Object.assign(doc({ name: 'x' + k, country: '瑞士', areas: ['C' + k] }), { id: ID.slice(0, -1) + k })] }); for (let i = 0; i < 12; i++) f.shell(); return f.st.q; };
  A.equal(run(1).length, 12); const b = run(2); A.equal(b.length, 12); A.equal(b.filter((q) => /瑞士/.test(q)).length, 6); A.equal(run(3).length, 9);
});
test('近 7 天新增：算得出來、可以只看這些', () => {
  const f = mk(); f.call('gather.run', { id: ID }); f.st.day = '2027-01-05'; f.call('gather.run', { id: ID }); const s = f.call('gather.status', {}).targets[ID]; A.equal(s.week, s.fresh); A.ok(s.n.sight > f.call('gather.view', { id: ID, kind: 'sight', week: true }).total);
});
test('每輪換城市；工作表不留 Google 的店名和評分', () => {
  const f = mk(); for (let i = 0; i < 7; i++) f.shell();
  A.equal(f.st.q.length, 12); A.deepEqual(f.st.q.slice(0, 6), ['日本 松山 必去景點', '日本 高松 必去景點', '日本 松山 神社 寺廟', '日本 松山 名物 鄉土料理', '日本 松山 庭園 公園', '日本 松山 商店街']); A.match(f.st.q[6], /高松/); A.equal(f.st.q.filter((q) => /必去/.test(q)).length, 2);
  const g = f.sheets.gather.rows.filter((r) => r[1] !== 'hotel').slice(1); A.ok(g.length); A.ok(g.every((r) => (r[9] === '' || r[1] === 'sight') && !/店/.test(r.join('|').replace(/商店街/g, '')))); A.ok(!g.some((r) => r[2] === 'bad' || r[2] === 'closed'));
  const s = f.call('gather.status', {}).targets[ID]; A.equal(s.n.eat, 4);
});
test('凌晨 4 點前不跑；出發日到了、關掉就停', () => {
  const f = mk(); f.st.hour = '3'; f.shell(); A.equal(f.st.q.length, 0);
  for (const x of [{ start: '2026-12-25' }, { on: false }]) { const g = mk(x); for (let i = 0; i < 3; i++) g.shell(); A.equal(g.st.q.length, 0); A.throws(() => g.call('gather.run', { id: ID }), /停止收集/); }
});
test('飯店記每次的價格，離出發還久就每 3 天查一次', () => {
  const f = mk(); f.shell(); f.shell(); let h = f.call('gather.view', { id: ID, kind: 'hotel' }); A.equal(h.items.length, 1); A.deepEqual(h.items[0].hist, [['2026-12-25', 3000]]);
  f.st.price = 2500; f.st.day = '2026-12-26'; f.shell(); f.shell(); A.equal(f.call('gather.view', { id: ID, kind: 'hotel' }).items[0].hist.length, 1);
  f.st.day = '2026-12-28'; f.shell(); f.shell(); h = f.call('gather.view', { id: ID, kind: 'hotel' }); A.equal(h.items[0].price, 2500); A.equal(h.items[0].hist.length, 2);
});
test('看的時候即時查店名；不要的不再出現；手動一天最多 3 次；只能看的人不能改', () => {
  const f = mk(); f.call('gather.run', { id: ID }); let v = f.call('gather.view', { id: ID, kind: 'sight' }); A.equal(v.items[0].name, '店 P1'); A.equal(v.total, 4);
  f.call('gather.hide', { id: ID, key: 'P1' }); v = f.call('gather.view', { id: ID, kind: 'sight' }); A.equal(v.total, 3);
  f.call('gather.run', { id: ID }); f.call('gather.run', { id: ID }); A.throws(() => f.call('gather.run', { id: ID }), /3 次/);
  f.sheets.tokens.rows.push(['VW', 'per_x', 'viewer', '', '']); A.throws(() => f.call('gather.hide', { id: ID, key: 'P1' }, 'VW'), /權限/);
});

test('景點附介紹：來自維基百科、附連結；不是同一個地方就空著，不會一直重找', () => {
  const f = mk(); f.call('gather.run', { id: ID }); const r = f.call('gather.intro', { id: ID }); A.equal(r.wrote, 1); A.ok(r.looked > 1); A.match(f.st.ai, /某座城/);
  const v = f.call('gather.view', { id: ID, kind: 'sight' }).items; A.ok(v[0].must); const w = v.find((x) => x.intro && x.intro.i); A.match(w.intro.u, /^https:\/\/zh\.wikipedia\.org\/wiki\//); A.ok(v.some((x) => x.intro && !x.intro.i)); A.equal(f.call('gather.intro', { id: ID }).left, 0);
});

test('搬到另一個地區：只搬有選的地方，兩邊都有的合成一筆，進度接過去', () => {
  const f = mk(), S = f.sheets, B = 'gat_01MA0Z5SP815D69CF6Q7Z0AX5E'; f.call('gather.run', { id: ID });
  const d = JSON.parse(S.docs.rows.find((r) => r[0] === ID)[3]), n = Object.assign({}, d, { id: B, data: Object.assign({}, d.data, { name: '新的' }) }); S.docs.rows.push([B, 'gather', '', JSON.stringify(n), 1, '']);
  const G = () => S.gather.rows.slice(1).filter((r) => r[0]), old = G().filter((r) => r[0] === ID), one = old.find((r) => r[1] === 'sight'); S.gather.rows.push([B, 'sight', one[2], '必去景點', one[4], 1, '2027-02-01', '2027-02-01', '', '']); S.gather.rows.push([ID, 'eat', 'X9', '餐廳', '沒選的地方', 1, '2026-12-25', '2026-12-25', '', '']);
  const r = f.call('gather.move', { from: ID, to: B }); A.equal(r.merged, 1); A.equal(r.moved, old.length - 1);
  A.equal(G().filter((x) => x[0] === B).length, old.length); A.deepEqual(G().filter((x) => x[0] === ID).map((x) => x[2]), ['X9']); A.equal(String(G().find((x) => x[0] === B && x[2] === one[2])[6]).slice(0, 10), String(one[6]).slice(0, 10));
  A.throws(() => f.call('gather.move', { from: ID, to: ID }));
});
test('存成兩筆的合成一筆：日期留早的、介紹留著、不要的留著；再收集不會重複', () => {
  const f = mk(), S = f.sheets; f.call('gather.run', { id: ID }); const G = () => S.gather.rows.slice(1).filter((r) => r[0]), n = G().length, one = G()[0];
  S.gather.rows.push([one[0], one[1], one[2], one[3], one[4], one[5], '2026-12-20', '2026-12-26', 1, '{"i":"介紹"}']); const r = f.call('gather.tidy', {}); A.equal(r.removed, 1); A.equal(G().length, n);
  const q = G().find((x) => x[1] === one[1] && x[2] === one[2]); A.equal(String(q[6]).slice(0, 10), '2026-12-20'); A.equal(q[8], 1); A.match(q[9], /介紹/); f.call('gather.run', { id: ID });
  const K = G().map((x) => x.slice(0, 3).join('|')); A.equal(new Set(K).size, K.length); A.throws(() => f.call('gather.tidy', {}, 'ED'));
});
test('景點照片：跟著維基百科那一頁拿，轉址、簡繁都對得到；沒有圖的記空白不重找', () => {
  const post = []; const ok = (o) => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(o) }), D = '2026-12-30';
  const f = fake({ now: (x) => (x === 'H' ? '1' : x === 'yyyy-MM' ? '2026-12' : D), fetch: (u, o) => { if (/wikipedia/.test(u)) { post.push(o.payload.titles); return ok({ query: { converted: [{ from: '教堂橋', to: '教堂桥' }], redirects: [{ from: '教堂桥', to: '卡貝爾橋' }], pages: [{ title: '卡貝爾橋', pageimage: 'A b.jpg' }, { title: '沒圖' }, { title: '標誌', pageimage: 'x.svg' }] } }); } return ok({}); } });
  f.sheets.commands = { rows: [['api'], ['tick', '{}', '', '', '']] }; f.sheets.commands.getDataRange = () => ({ getValues: () => f.sheets.commands.rows }); f.sheets.commands.getRange = () => ({ setValues() {} });
  f.call('sync.push', { docs: [doc()] }); const j = (t) => JSON.stringify({ i: '介紹', u: 'https://zh.wikipedia.org/wiki/' + encodeURIComponent(t), at: D }); A.equal(f.call('gather.tidy', {}).removed, 0);
  ['教堂橋', '沒圖', '標誌'].forEach((t, i) => f.sheets.gather.rows.push([ID, 'sight', 'K' + i, '必去景點', '琉森', 1, D, D, '', j(t)])); const r = f.call('tick', {}); A.deepEqual(r.gpics, { looked: 3, got: 1 });
  A.deepEqual(f.sheets.gather.rows.slice(1).map((x) => JSON.parse(x[9]).p), ['A b.jpg', '', '']); f.call('tick', {}); A.equal(post.length, 1);
});
