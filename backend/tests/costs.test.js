const test = require('node:test'), A = require('node:assert'), H = require('../../js/lib/hotels.js'), C = require('../../js/lib/costs.js');
const h = (x) => Object.assign({ name: 'A', type: 'hotel', amen: [], price: 2000, rating: 4.2, reviews: 200, cls: 3, km: 1, big: { name: '站', km: 0.4 }, station: { name: '小站', km: 0.2 } }, x), F = (x) => Object.assign({}, H.DEF, x);
test('三種類型：一般飯店、公寓式飯店、整套公寓', () => { A.equal(H.type(h()), 'hotel'); A.equal(H.type(h({ amen: ['Kitchen in some rooms'] })), 'apart'); A.equal(H.type(h({ name: 'Citadines Aparthotel' })), 'apart'); A.equal(H.type(h({ type: 'vacation rental' })), 'home'); });
test('篩選：每個條件都擋得到；沒有星級、評分、車站的不會被刪', () => {
  A.deepEqual(H.fails(h(), F()), []); A.deepEqual(H.fails(h({ price: 3500 }), F()), ['價格']); A.deepEqual(H.fails(h({ rating: 3.2, cls: 2 }), F()), ['評分', '星級']); A.deepEqual(H.fails(h({ big: { name: 'x', km: 2 } }), F()), ['距離']); A.deepEqual(H.fails(h({ big: { name: 'x', km: 2 } }), F({ near: 'any' })), []);
  A.deepEqual(H.fails(h({ cls: null, rating: null, big: null, station: null, price: null }), F()), []); A.deepEqual(H.fails(h(), F({ need: ['washer'] })), ['洗衣機']); A.deepEqual(H.fails(h({ d: { offers: [{ s: 'x', free: '' }] } }), F()), ['免費取消']); A.deepEqual(H.fails(h({ type: 'vacation rental' }), F({ kind: 'both' })), []);
});
test('什麼時候要重查：放寬才要，收緊不用', () => { const q = { kind: 'hotel', pmax: 3000, rating: 4, cls: 3, cancel: true }; A.ok(!H.stale(F({ pmax: 2000, rating: 4.5 }), q)); for (const x of [{ pmax: 5000 }, { pmax: 0 }, { rating: 3.5 }, { cls: 0 }, { cancel: false }, { kind: 'both' }, { city: '別的' }]) A.ok(H.stale(F(x), q), JSON.stringify(x)); A.ok(!H.stale(F({ kind: 'hotel', cancel: false, pmax: 0, rating: 0, cls: 0 }), { kind: 'both' })); });
test('推薦：近、便宜、評分好的在前；目前住的一定留著；客滿的排最後；缺資料不會變 0 分', () => { const P = H.pick([h({ name: '遠', big: { name: '站', km: 0.79 }, km: 5, price: 2900 }), h({ name: '好', price: 1700, rating: 4.6, big: { name: '站', km: 0.1 } }), h({ name: '貴', price: 9000 }), h({ name: '滿', price: null })], F(), '貴'); A.equal(P.list[0].name, '好'); A.ok(P.list.some((x) => x.name === '貴')); A.equal(P.list[3].name, '滿'); A.ok(H.score(h({ rating: null, price: null, big: null, station: null }), F(), 2000).n > 30); });
test('住宿稅提醒、連結都帶日期', () => { A.ok(H.tax('維也納')); A.ok(H.tax('京都')); A.ok(!H.tax('高松')); A.ok(!H.tax('松山')); H.links(h(), { ci: '2027-04-03', co: '2027-04-06', adults: 2, city: '松山' }).forEach((l) => A.match(l[1], /2027-04-03/)); });
const base = () => ({ n: 2, fx: { TWD: 1, JPY: 0.2 }, country: '日本', abroad: true, days: 3, stays: [{ name: '甲', from: 1, to: 2, h: { total: 4000, by: 'Booking' }, tax: { amt: 100, cur: 'JPY' } }], legs: [], stops: [], plans: [], paid: [], passes: [], foodDay: null, est: (g) => (g.walk ? { amt: 0, cur: 'JPY' } : { amt: 300, cur: 'JPY' }) });
test('花費：房價全部人、門票乘人數、沒價格不當 0、免費的不算漏、付過的不重複', () => {
  const o = base(); o.stops = [{ id: 's1', day: 1, name: '城', costs: [{ label: '門票', amt: 500, cur: 'JPY' }] }, { id: 's2', day: 1, name: '公園', costs: [{ amt: 0, cur: 'JPY' }] }, { id: 's3', day: 2, name: '塔', costs: [] }, { id: 's4', day: 2, name: '麵', food: true, costs: [] }];
  o.plans = [{ id: 'e1', title: '機票', cat: 'flight', amt: 10000, cur: 'TWD', per: 'person' }]; o.legs = [{ id: 'a', day: 1, name: 'x', mode: '特急', min: 90, km: 100, set: true }, { id: 'b', day: 1, name: 'y', mode: '電車', min: 10, km: 5 }, { id: 'c', day: 1, name: 'z', walk: true }, { id: 'back:1', day: 1, name: 'w', mode: '渡輪', set: true, km: 20, fare: { amt: 700, cur: 'JPY', per: 'person' } }];
  const R = C.build(o); A.deepEqual(R.miss.map((x) => x.key).sort(), ['food', 'home', 'leg:a', 'stop:s3'].sort()); A.equal(R.by.flight.sum, 20000); A.equal(R.by.hotel.sum, 4000 + 100 * 2 * 2 * 0.2); A.equal(R.by.long.sum, 280); A.equal(R.by.ticket.sum, 200); A.equal(R.by.city.sum, 120); A.equal(Math.round(R.all), Math.round(R.sum * 1.08));
  o.paid = [{ id: 'p', title: '機票', cat: 'flight', twd: 19000, ref: 'plan:e1' }]; A.equal(C.build(o).by.flight.sum, 19000);
});
test('一日券：取代包含的車、比得出划不划算', () => { const o = base(); o.legs = [1, 2, 3].map((i) => ({ id: 'l' + i, day: 1, name: 'n' + i, mode: '巴士', min: 9, km: 5 })); o.passes = [{ id: 'p', name: '券', amt: 700, cur: 'JPY', per: 'person', legs: ['l1', 'l2', 'l3'] }]; A.equal(C.passes(o)[0].save, 200); A.equal(C.build(o).by.city.sum, 280); });
test('價格變動：改行程、價格變、匯率分開', () => { const a = { h: ['甲', 4000, 'TWD', 4000], t: ['城', 500, 'JPY', 100], x: ['塔', 100, 'JPY', 20] }, b = { h: ['乙', 5000, 'TWD', 5000], t: ['城', 600, 'JPY', 120], n: ['新', 300, 'TWD', 300] }, d = C.diff(a, b); A.equal(d.trip.length, 3); A.equal(d.trip.find((x) => x.how === 'swap').d, 1000); A.equal(d.price[0].d, 20); A.equal(d.now - d.was, 1300); A.deepEqual(C.diff({ t: ['城', 500, 'JPY', 100] }, { t: ['城', 500, 'JPY', 105] }), { was: 100, now: 105, trip: [], price: [], fx: 5 }); });
test('太久沒查的要提醒', () => { A.ok(C.old({ at: '2026-01-01', st: 'ok' }, '2026-12-28')); A.ok(!C.old({ at: '2026-12-01', st: 'ok' }, '2026-12-28', '2027-04-03')); A.ok(C.old({ at: '2026-12-01', st: 'ok' }, '2027-03-20', '2027-04-03')); });

/* 12/28 四國 4 人模擬抓到的 */
const TC = require('../../js/lib/costs.js'), AS = require('node:assert'), O4 = (x) => Object.assign({ n: 4, fx: { TWD: 1, JPY: 0.21 }, abroad: false, days: 2, stays: [], legs: [], stops: [], plans: [], paid: [], passes: [], foodDay: null, est: () => null }, x);
require('node:test')('訂了又換飯店：新的要算進來，舊的要提醒退款', () => {
  const st = [{ name: '乙飯店', from: 1, to: 2, h: { total: 9000 } }], paid = [{ id: 'a', title: '甲飯店，2 晚', cat: 'hotel', twd: 8000, ref: 'hotel:1', est: { key: 'hotel:1', name: '甲飯店，2 晚', hotel: '甲飯店', twd: 7800, cat: 'hotel' } }];
  let R = TC.build(O4({ stays: st, paid })); AS.equal(R.sum, 17000); AS.deepEqual(R.moved.map((m) => [m.was, m.now, m.twd]), [['甲飯店', '乙飯店', 8000]]);
  R = TC.build(O4({ stays: [{ name: '甲飯店', from: 1, to: 2, h: { total: 7800 } }], paid })); AS.equal(R.sum, 8000); AS.equal(R.moved.length, 0);
});
require('node:test')('旅途中付的餐費從每天餐飲扣，不重複加；花超過才會增加', () => {
  const f = (t) => TC.build(O4({ foodDay: { amt: 1000, cur: 'TWD' }, paid: t.map((v, i) => ({ id: 'f' + i, title: '餐', cat: 'food', twd: v })) }));
  AS.equal(f([]).sum, 8000); AS.equal(f([3000]).sum, 8000); AS.equal(f([3000, 6000]).sum, 9000); const P = TC.report(f([3000])); AS.deepEqual([P.est, P.act], [8000, 3000]);
});
require('node:test')('報表：一次買兩段車票只扣一次；沒預估到的另外標', () => {
  const g = (id, a) => ({ id, day: 1, name: id, mode: '特急', km: 60, set: true, fare: { amt: a, cur: 'JPY' } }), R = TC.build(O4({ legs: [g('去', 1000), g('回', 1000)], paid: [{ id: 'x', title: '來回車票', cat: 'transit', twd: 1600, est: { key: 'leg:去', keys: ['leg:去', 'leg:回'], name: '去、回', twd: 1680, cat: 'long' } }, { id: 'y', title: '伴手禮', cat: 'shop', twd: 500 }] })), P = TC.report(R);
  AS.equal(R.sum, 2100); AS.equal(P.open, 0); AS.deepEqual([P.est, P.act], [1680, 2100]); AS.equal(P.cats.find((c) => c.cat === 'other').rows[0].est, null);
});
