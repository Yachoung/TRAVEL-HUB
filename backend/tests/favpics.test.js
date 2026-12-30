const test = require('node:test'), A = require('node:assert'), fake = require('./fake.js');
const D = '2026-12-30', G = 'gat_01MA0Z5SP815D69CF6Q7Z0AX5D', ok = (o, c) => ({ getResponseCode: () => c || 200, getContentText: () => JSON.stringify(o) }), pid = (n) => 'plc_01MA0Z5SP815D69CF6Q7Z0AX5' + n;
function mk() {
  const st = { q: [], busy: false }, f = fake({ now: (x) => (x === 'H' ? '1' : x === 'yyyy-MM' ? '2026-12' : D), fetch: (u) => {
    if (/commons/.test(u)) { const q = decodeURIComponent(/srsearch=(.+)$/.exec(u)[1]); st.q.push(q); if (st.busy) return ok({}, 429); if (/^"沒座標神社" 大阪 /.test(q)) return ok({ query: { search: [{ title: 'File:Jinja.jpg' }] } }); return ok({ query: { search: /展望台/.test(q) ? [{ title: 'File:展望台 map.png' }, { title: 'File:other.jpg' }, { title: 'File:羊ヶ丘展望台 - p.jpg' }] : [] } }); }
    if (/places\//.test(u)) return ok({ displayName: { text: /K1/.test(u) ? '羊ヶ丘展望台' : '沒有的' }, location: { latitude: 43, longitude: 141 } }); return ok({ query: { pages: [] } });
  } });
  f.sheets.commands = { rows: [['api'], ['tick', '{}', '', '', '']] }; f.sheets.commands.getDataRange = () => ({ getValues: () => f.sheets.commands.rows }); f.sheets.commands.getRange = () => ({ setValues() {} });
  const L = { rows: [Array(24).fill('h'), Object.assign(Array(24).fill(''), { 0: 'Q9', 1: '圓山公園', 7: 43, 8: 141, 11: 'http://commons.wikimedia.org/wiki/Special:FilePath/Maru.jpg' })] }; L.getLastRow = () => 2; L.getRange = (r, c, n, m) => ({ getValues: () => L.rows.slice(r - 1, r - 1 + n).map((x) => x.slice(c - 1, c - 1 + m)) }); f.sheets['景點'] = L;
  const P = (n, x) => ({ id: pid(n), kind: 'place', trip: null, v: 1, updated: 1, data: Object.assign({ type: '景點', country: '日本', lat: 43, lng: 141 }, x) });
  f.call('sync.push', { docs: [{ id: G, kind: 'gather', trip: null, v: 1, data: { name: '北海道', country: '日本', areas: ['札幌'], on: false } }, P('A', { name: '電視塔', gid: 'KT' }), P('B', { name: '圓山公園' }), P('C', { name: '羊之丘展望台', gid: 'K1' }), P('D', { name: '有圖的', img: 'x' }), P('E', { name: '烤肉展望台', type: '餐廳' }), P('F', { name: '沒座標神社', city: '大阪市' }), P('G', { name: '遠方的圓山公園展望台', shots: ['drive:1'] })] });
  f.call('gather.tidy', {}); const row = (k, j) => f.sheets.gather.rows.push([G, 'sight', k, '必去景點', '札幌', 1, D, D, '', JSON.stringify(j)]); row('KT', { i: '塔', u: 'https://zh.wikipedia.org/wiki/T', p: 'Tower.jpg' }); row('K1', { i: '', at: D }); row('K2', { i: '', at: D });
  const img = (n) => JSON.parse(f.sheets.docs.rows.find((r) => r[0] === pid(n))[3]).data.img; return { f, st, img };
}
test('收藏補照片：收集的、景點庫的、圖庫找的；有圖、有截圖、餐廳不動；找不到不重找', () => {
  const { f, st, img } = mk(), r = f.call('tick', {}); A.equal(r.pfWhy, undefined); A.equal(r.gfWhy, undefined);
  A.match(img('A'), /Tower\.jpg\?width=330/); A.match(img('B'), /^https:.*Maru\.jpg/); A.match(decodeURIComponent(img('C')), /羊ヶ丘展望台 - p\.jpg/); A.equal(img('D'), 'x'); A.equal(img('E'), undefined); A.match(img('F'), /Jinja\.jpg/); A.equal(img('G'), undefined);
  const g = f.sheets.gather.rows.slice(2).map((x) => JSON.parse(x[9])); A.equal(g[0].p, '羊ヶ丘展望台 - p.jpg'); A.equal(g[1].p, ''); A.ok(st.q.every((q) => /nearcoord:1km,43\.00000,141\.00000|^"/.test(q))); const n = st.q.length; f.call('tick', {}); A.equal(st.q.length, n);
});
test('圖庫忙線就下次再找；可以指定或拿掉照片', () => {
  const { f, st, img } = mk(); st.busy = true; f.call('tick', {}); A.equal(img('C'), undefined); A.equal(JSON.parse(f.sheets.gather.rows[2][9]).q, undefined); st.busy = false; f.call('tick', {}); A.ok(img('C'));
  A.deepEqual(f.call('pics.set', { items: [{ id: pid('C'), f: 'A b.jpg' }, { key: 'K1', f: 'c.jpg' }] }), { places: 1, gather: 1 }); A.match(img('C'), /A%20b\.jpg/); A.equal(JSON.parse(f.sheets.gather.rows[2][9]).p, 'c.jpg'); A.throws(() => f.call('pics.set', { items: [] }, 'ED'));
});
test('文字搜尋太忙：改列出附近的照片，檔名對得上才用', () => {
  const D2 = '2026-12-30', f = fake({ now: (x) => (x === 'H' ? '1' : x === 'yyyy-MM' ? '2026-12' : D2), fetch: (u) => { if (/list=geosearch/.test(u)) return ok({ query: { geosearch: [{ title: 'File:別的.jpg' }, { title: 'File:Hitsujigaoka Hill 2.jpg' }] } }); if (/commons/.test(u)) return ok({ error: { code: 'cirrussearch-too-busy-error' } }); return ok({ displayName: { text: /K1/.test(u) ? 'Hitsujigaoka Hill' : 'Other place' }, location: { latitude: 43, longitude: 141 } }); } });
  f.sheets.commands = { rows: [['api'], ['tick', '{}', '', '', '']] }; f.sheets.commands.getDataRange = () => ({ getValues: () => f.sheets.commands.rows }); f.sheets.commands.getRange = () => ({ setValues() {} });
  f.call('sync.push', { docs: [{ id: G, kind: 'gather', trip: null, v: 1, data: { name: 'x', country: '紐西蘭', areas: ['a'], on: false } }] }); f.call('gather.tidy', {}); ['K1', 'K2'].forEach((k) => f.sheets.gather.rows.push([G, 'sight', k, '必去景點', 'a', 1, D2, D2, '', '{"i":""}']));
  const r = f.call('tick', {}); A.match(r.wmWhy, /too-busy/); const g = f.sheets.gather.rows.slice(1).map((x) => JSON.parse(x[9])); A.equal(g[0].p, 'Hitsujigaoka Hill 2.jpg'); A.equal(g[1].q, undefined);
});
test('挑照片：對不上名稱的不用，寧可留白', () => {
  const pick = (name, files) => { const f = fake({ now: (x) => (x === 'H' ? '1' : x === 'yyyy-MM' ? '2026-12' : D), fetch: (u) => (/list=search/.test(u) ? ok({ query: { search: files.map((t) => ({ title: 'File:' + t })) } }) : ok({ displayName: { text: name }, location: { latitude: 43, longitude: 141 } })) });
    f.sheets.commands = { rows: [['api'], ['tick', '{}', '', '', '']] }; f.sheets.commands.getDataRange = () => ({ getValues: () => f.sheets.commands.rows }); f.sheets.commands.getRange = () => ({ setValues() {} });
    f.call('sync.push', { docs: [{ id: G, kind: 'gather', trip: null, v: 1, data: { name: 'x', country: '瑞士', areas: ['a'], on: false } }] }); f.call('gather.tidy', {}); f.sheets.gather.rows.push([G, 'sight', 'K1', '必去景點', 'a', 1, D, D, '', '{"i":""}']); const r = f.call('tick', {}); A.equal(r.gfWhy, undefined); return JSON.parse(f.sheets.gather.rows[1][9]).p; };
  A.equal(pick('Chiesa di Santa Maria degli Angioli', ['Hotel International au Lac, Lugano - panoramio.jpg']), ''); A.equal(pick('Chiesa di Santa Maria degli Angioli', ['Hotel.jpg', 'Lugano Angioli facade.jpg']), 'Lugano Angioli facade.jpg');
  A.equal(pick('Parco Ciani', ['Barometro Parco Ciani (Lugano).jpg', 'Parco Ciani 3.jpg']), 'Parco Ciani 3.jpg'); A.equal(pick('今宮戎神社', ['Imamiya-Ebisu-jinja Torii.jpg']), 'Imamiya-Ebisu-jinja Torii.jpg'); A.equal(pick('屋島神社', ['新世界通天閣.jpg']), '');
});
