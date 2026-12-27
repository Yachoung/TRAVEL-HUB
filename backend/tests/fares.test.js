const test = require('node:test'), A = require('node:assert'), F = require('../../js/lib/fares.js'), P = require('../../js/lib/airports.js');
const o = (pp, via) => ({ pp, segs: via ? [{ from: 'KHH', to: via }, { from: via, to: 'ZRH' }] : [{ from: 'KHH', to: 'ZRH' }], lay: via ? [{ id: via, name: via, dur: 150 }] : [] });
test('先選高雄；桃園扣掉交通費每人省 1 萬才提醒、2 萬才建議；高雄沒有才改桃園', () => {
  A.equal(F.advise([o(45000)], [o(38000)]).pick, 'HOME'); A.equal(F.advise([o(45000)], [o(38000)]).level, 'home');
  A.equal(F.advise([o(45000)], [o(32000)]).level, 'maybe'); A.equal(F.advise([o(45000)], [o(32000)]).pick, 'HOME');
  A.equal(F.advise([o(55000)], [o(32000)]).pick, 'TPE'); A.equal(F.advise([], [o(32000)]).level, 'only'); A.equal(F.advise([], null).pick, ''); A.equal(F.advise([o(30000)], [o(35000)]).level, 'home');
  A.equal(F.advise([o(45000)], [o(32000)], { gapWarn: 15000 }).level, 'home');
});
test('中國、香港、澳門一定避開，關不掉；中東、俄羅斯可以關；目的地本身不算轉機', () => {
  A.ok(!F.clean(o(1, 'HKG'))); A.ok(!F.clean(o(1, 'PVG'), { avoid: [] })); A.ok(!F.clean(o(1, 'DXB'))); A.ok(F.clean(o(1, 'DXB'), { avoid: [] })); A.ok(F.clean(o(1, 'BKK'))); A.ok(F.clean(o(1)));
  A.ok(F.clean({ segs: [{ from: 'KHH', to: 'DXB' }], lay: [] }));
});
test('轉機提醒：太趕、過夜、等很久、換機場', () => {
  const x = { segs: [{ from: 'KHH', to: 'NRT' }, { from: 'HND', to: 'LAX' }], lay: [{ id: 'NRT', name: '東京', dur: 70 }] }; A.equal(F.warn(x).length, 2);
  A.match(F.warn({ segs: [{}, {}], lay: [{ name: '曼谷', dur: 600 }] })[0], /10 小時/); A.match(F.warn({ segs: [{}, {}], lay: [{ name: '曼谷', dur: 600, overnight: true }] })[0], /過夜/);
});
test('機場清單：代碼三碼、不重複、沒有要避開的中港澳', () => { const c = P.all.flatMap((x) => x.code.split(',')), b = new Set(F.AVOID.CN[1].split(' ')); A.ok(c.every((x) => /^[A-Z]{3}$/.test(x))); A.equal(new Set(c).size, c.length); A.ok(!c.some((x) => b.has(x))); A.equal(P.find('河內')[0].code, 'HAN'); A.equal(P.of('HND').name, '東京'); });
const fake = require('./fake.js');
function mk(left) {
  const st = { urls: [], left }, ok = (o) => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(o) }), leg = (via, price) => ({ flights: [{ airline: 'X', departure_airport: { id: 'KHH' }, arrival_airport: { id: via } }, { airline: 'X', departure_airport: { id: via }, arrival_airport: { id: 'ZRH' } }], layovers: [{ id: via, name: via, duration: 120 }], price, total_duration: 900 });
  const f = fake({ now: (x) => (x === 'yyyy-MM' ? '2026-12' : '2026-12-27'), cache: {}, fetch: (u) => { if (/account\.json/.test(u)) return ok({ total_searches_left: st.left }); st.urls.push(u); return ok({ best_flights: [leg('HKG', 50000), leg('BKK', 90000)], other_flights: [] }); } });
  const rows = [['啟用', '城市', '機場代碼', '備註', '來回天數'], [true, '大阪', 'KIX', '', '8'], [true, '沖繩', 'OKA', '', '8'], [false, '岡山', 'OKJ', '', '']], prices = [Array(13).fill('h'), ['2026-12-28 04:00:00', '沖繩', 'OKA', '2027-03-20', '六', '2027-03-28', '日', 8, '是', 2, 20000, 10000, ''], ['2026-12-28 04:00:00', '沖繩', 'OKA', '2027-03-21', '日', '2027-03-28', '日', 7, '是', 2, 14000, 7000, '', 'TNN'], ['2026-12-28 04:00:00', '熊本', 'KMJ', '2027-03-19', '五', '2027-03-26', '五', 7, '否', 2, 22000, 11000, '', 'TNN']];
  const sh = (r) => ({ rows: r, getLastRow: () => r.length, getLastColumn: () => Math.max(...r.map((x) => x.length)), getDataRange: () => ({ getValues: () => r.map((x) => x.slice()) }), appendRow: (x) => r.push(x), getRange: (a, b, n, m) => ({ getValues: () => r.slice(a - 1, a - 1 + n).map((x) => Array.from({ length: m }, (_, i) => x[b - 1 + i] ?? '')), setValues: (v) => v.forEach((q, i) => q.forEach((y, k) => { r[a - 1 + i][b - 1 + k] = y; })) }) });
  Object.assign(f.sheets, { 追蹤城市: sh(rows), 價格紀錄: sh(prices), 設定: sh([['每週掃描', '是']]) }); f.st = st; f.rows = rows; return f;
}
const q = { from: ['KHH', 'TNN'], to: 'ZRH', out: '2027-03-27', ret: '2027-04-10', adults: 2, stops: 2 };
test('自己查：高雄、台南一次查；沒帶避開清單也會排除香港；同樣的不重複扣', () => {
  const f = mk(100), r = f.call('fares.search', q); A.equal(r.outs.length, 1); A.equal(r.outs[0].lay[0].id, 'BKK'); A.match(decodeURIComponent(f.st.urls[0]), /departure_id=KHH,TNN.*exclude_conns=HKG,MFM/); f.call('fares.search', q); A.equal(f.st.urls.length, 1);
  for (const x of [{ to: 'X' }, { ret: '2027-03-01' }, { from: ['PEK'] }, { out: '2026-01-01' }]) A.throws(() => f.call('fares.search', Object.assign({}, q, x)));
});
test('次數：留一週的份量給每週追蹤；關掉就能用；真的用完就停', () => {
  const f = mk(6); A.equal(f.call('fares.quota', {}).keep, 6); A.throws(() => f.call('fares.search', q), /留給每週/); f.call('fares.set', { set: { weekly: false, avoid: [] } }); A.equal(f.sheets.設定.rows[0][1], '否'); A.equal(f.call('fares.search', q).outs.length, 1); A.deepEqual(f.call('fares.set', { set: {} }).avoid, ['CN']);
  A.throws(() => mk(0).call('fares.search', q), /用完/);
});
test('航線：台南、高雄同一個目的地分開算；最多 14 條；熊本看週五', () => {
  const f = mk(100); f.call('fares.route', { from: 'TNN', code: 'OKA', name: '沖繩', days: '7' }); f.call('fares.route', { from: 'TNN', code: 'KMJ', name: '熊本', days: '7', dow: '五' });
  const c = f.call('flights.cities', {}).cities, p = (a, b) => c.find((x) => x.from === a && x.code === b).best.pp; A.equal(p('KHH', 'OKA'), 10000); A.equal(p('TNN', 'OKA'), 7000); A.equal(p('TNN', 'KMJ'), 11000);
  f.call('fares.route', { from: 'KHH', code: 'KIX', on: false }); A.equal(f.rows[1][0], false); for (let i = 0; i < 11; i++) f.call('fares.route', { from: 'TNN', code: 'AA' + 'ABCDEFGHIJK'[i], name: 'x' }); A.throws(() => f.call('fares.route', { from: 'TNN', code: 'ZZZ', name: 'x' }), /最多/); A.throws(() => f.call('fares.route', { from: 'KHH', code: 'x' }));
});
