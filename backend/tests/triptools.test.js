// 旅途中工具：算法、規定、翻譯接口、截圖私人存放
const test = require('node:test'), A = require('node:assert/strict'), X = require('../../js/lib/triptools.js'), fake = require('./fake.js');
const S = (name, lat, lng, arrive, leave, x) => ({ s: { id: name, data: Object.assign({ name, lat, lng }, x) }, arrive, leave });
const URLq = (u) => Object.fromEntries(new URL(u).searchParams);

test('查班次：出發、抵達、末班車；半夜查末班車算前一天', () => {
  let q = URLq(X.yahoo('高松', '松山', '2027-04-03', '09:05', 'dep')); A.deepEqual([q.from, q.to, q.y, q.m, q.d, q.hh, q.m1, q.m2, q.type], ['高松', '松山', '2027', '04', '03', '09', '0', '5', '1']);
  A.equal(URLq(X.yahoo('a', 'b', '2027-04-03', '18:30', 'arr')).type, '4');
  q = URLq(X.yahoo('a', 'b', '2027-04-01', '00:20', 'last')); A.deepEqual([q.y, q.m, q.d, q.type], ['2027', '03', '31', '2']);
  A.equal(X.clean('栗林公園（東門）'), '栗林公園'); A.equal(URLq(X.gtransit(null, { lat: 34.1, lng: 134 })).origin, undefined); A.equal(URLq(X.gtransit('A&B', 'C')).origin, 'A&B');
});
test('叫車：有座標用座標，沒有就用名稱', () => {
  A.equal(URLq(X.uber({ name: '飯店', lat: 34.1, lng: 134 }))['dropoff[latitude]'], '34.1'); A.equal(URLq(X.uber({ name: '飯店', ja: 'ホテル' }))['dropoff[formatted_address]'], 'ホテル');
});
test('常用句：三種語言都有、填人數、沒有重複', () => {
  const L = X.phrases(4), all = L.flatMap((x) => x[1]); all.forEach((p) => { A.equal(p.length, 3); p.forEach((t) => A.ok(t && !/\{n\}/.test(t), JSON.stringify(p))); });
  A.equal(new Set(all.map((p) => p[0])).size, all.length); A.match(L[0][1][0][1], /^4人/); A.match(X.phrases(0)[0][1][0][0], /2 個人/);
  A.deepEqual(X.langs('日本'), [['ja', '日文'], ['en', '英文']]); A.deepEqual(X.langs('奧地利、捷克').map((x) => x[0]), ['de', 'cs', 'en']); A.deepEqual(X.langs('冰島'), [['en', '英文']]);
});
test('規定：都有來源和查證日；台灣不列、日本才有退稅、沒整理的不猜', () => {
  X.RULES.forEach((r) => { A.ok(r.src.length && r.src.every((s) => /^https:/.test(s[1])) && /^\d{4}-\d\d-\d\d$/.test(r.checkedAt)); });
  A.deepEqual(X.rules('台灣'), []); A.deepEqual(X.rules('日本').map((r) => r.key), ['tax', 'bag', 'home']); A.deepEqual(X.rules('法國').map((r) => r.key), ['bag', 'home']); A.equal(X.rules('台灣、日本').length, 3); A.equal(X.rules('').length, 2);
  A.equal(X.stale(X.RULES[0], '2027-04-03'), false); A.equal(X.stale(X.RULES[0], '2027-08-01'), true);
});
test('逐時天氣：照行程換城市、跨過半夜、帶傘時段', () => {
  const rows = [S('高松', 34.34, 134.05, 540, 660), S('琴平', 34.18, 133.81, 780, 960)], base = { name: '出門', lat: 34.34, lng: 134.05 }, end = { name: '松山飯店', lat: 33.84, lng: 132.76 };
  const L = X.where(rows, base, end, 8, 14); A.deepEqual(L.map((x) => x.p.name), ['出門', '高松', '高松', '高松', '高松', '琴平', '琴平', '琴平', '琴平', '松山飯店', '松山飯店', '松山飯店', '松山飯店', '松山飯店']);
  const h = (r) => ({ time: ['2027-04-03', '2027-04-04'].flatMap((d) => Array.from({ length: 24 }, (_, i) => d + 'T' + String(i).padStart(2, '0') + ':00')), temperature_2m: Array.from({ length: 48 }, (_, i) => i), precipitation_probability: Array.from({ length: 48 }, (_, i) => (r.includes(i) ? 70 : 10)), precipitation: Array(48).fill(0), weather_code: Array(48).fill(1) });
  const data = { '34.3,134.1': h([]), '34.2,133.8': h([14, 15]), '33.8,132.8': h([24]) }; const H = X.hours(L, '2027-04-03', data);
  A.equal(H.length, 14); A.deepEqual(X.rain(H), { from: 14, to: 16, n: 2, max: 70 }); A.equal(X.rain(H.slice(0, 3)), null);
  const N = X.hours(X.where(rows, base, end, 23, 3), '2027-04-03', data); A.deepEqual(N.map((x) => [x.h, x.t]), [[23, 23], [0, 24], [1, 25]]); A.deepEqual(X.rain(N), { from: 0, to: 1, n: 1, max: 70 });
  A.deepEqual(X.where([], null, end, 8, 3), []); A.equal(X.where([], base, end, 8, 3).length, 3);
});
test('雨天備案：只挑會淋雨的站，配 8 公里內沒排過的室內收藏', () => {
  const rows = [S('栗林公園', 34.33, 134.045, 540, 660, { cat: '自然・公園' }), S('午餐', 34.34, 134.05, 700, 760, { cat: '餐廳' })], cat = (d) => d.cat, P = (name, lat, c, x) => ({ data: Object.assign({ name, lat, lng: 134.05, cat: c }, x) });
  const w = X.wetPlan(rows, [P('遠的館', 35, '美術館・博物館'), P('美術館', 34.35, '美術館・博物館'), P('商店街', 34.34, '商店街'), P('公園', 34.34, '自然・公園'), P('排過的', 34.34, '商店街'), P('沒定位', null, '商店街')], [{ name: '排過的' }], cat);
  A.equal(w.length, 1); A.deepEqual(w[0].alt.map((a) => a.q.data.name), ['商店街', '美術館']);
});
test('末班車提醒：5 點後、離住宿遠才提醒；半夜也提醒', () => {
  const far = { lat: 34.2, lng: 133.8 }, hotel = { lat: 34.34, lng: 134.05 };
  A.deepEqual([600, 1019, 1020, 1199, 1200, 30, 239, 240].map((m) => X.lastCall(m, far, hotel)), ['', '', 'soon', 'soon', 'now', 'now', 'now', '']); A.equal(X.lastCall(1300, hotel, hotel), ''); A.equal(X.lastCall(1300, null, hotel), 'now'); A.equal(X.lastCall(1300, far, null), '');
});
test('換算：手續費只加在外幣換台幣；快捷金額照幣值', () => {
  A.equal(X.toTwd(1000, 0.2, false), 200); A.ok(Math.abs(X.toTwd(1000, 0.2, true) - 203) < 1e-9); A.equal(X.fromTwd(200, 0.2), 1000); A.deepEqual(X.quick(0.2), [100, 500, 1000, 5000]); A.deepEqual(X.quick(35), [1, 5, 10, 50]); A.equal(X.quick(0.0013)[0], 50000);
});
test('後端翻譯：只看的人也能用、長度和語言有限制、失敗會說', () => {
  const f = fake({}); A.equal(f.call('tools.tr', { text: ' 你好 ', sl: 'zh-TW', tl: 'ja' }).text, 'ja：你好'); A.equal(f.call('tools.tr', { text: 'あ'.repeat(3000), sl: 'ja', tl: 'zh-TW' }).text.length, 2006);
  f.sheets.tokens.rows.push(['VW', 'p', 'viewer', '', '']); A.equal(f.call('tools.tr', { text: 'a', sl: 'en', tl: 'ja' }, 'VW').text, 'ja：a');
  A.throws(() => f.call('tools.tr', { text: '', sl: 'zh-TW', tl: 'ja' })); A.throws(() => f.call('tools.tr', { text: 'a', sl: 'zh-TW', tl: 'xx' })); A.throws(() => f.call('tools.tr', { text: 'a', sl: 'ja', tl: 'ja' })); A.throws(() => fake({ noTr: 1 }).call('tools.tr', { text: 'a', sl: 'en', tl: 'ja' }));
});
test('旅途中的截圖存成私人檔案，不開連結分享；只能看的人拿不到圖', () => {
  const f = fake({}), id = 'sho_' + '1'.padStart(26, '0'); const r = f.call('sync.push', { docs: [{ id, kind: 'shot', trip: null, v: 1, data: { cat: '交通', files: ['data:image/jpeg;base64,AAAA'] } }], priv: 1 });
  A.deepEqual(r.docs[0].data.files, ['priv:F1']); A.equal(f.shared(), 0); f.sheets.tokens.rows.push(['VW', 'p', 'viewer', '', '']);
  A.match(f.call('files.get', { id, ref: 'priv:F1' }).url, /^data:image/); A.throws(() => f.call('files.get', { id, ref: 'priv:F1' }, 'VW'), /權限/);
});
