const test = require('node:test'), A = require('node:assert'), S = require('../../js/lib/split.js');
const e = (d) => ({ id: 'x', data: Object.assign({ status: 'paid', cur: 'TWD', amt: d.twd }, d) }), I = ['我', '太太', '媽', '友'], run = (L, x) => S.calc(Object.assign({ paid: L.map(e), ids: I, keeper: '太太', start: '2027-04-03' }, x));
const zero = (R) => A.equal(I.reduce((m, i) => m + R.all[i], 0), 0);
test('機票：太太代訂三張、朋友自己買 → 朋友不用扣，花費總額有算到朋友那張', () => {
  const R = run([{ cat: 'flight', twd: 30000, payer: '太太', parts: ['我', '太太', '媽'], self: { 友: 9500 }, date: '2027-01-05' }]);
  A.deepEqual(R.tx.pre.sort(), [['媽', '太太', 10000], ['我', '太太', 10000]].sort()); A.equal(R.bal.pre['友'], 0); A.equal(R.who['友'].self, 9500); A.equal(R.sum.self, 9500); zero(R);
});
test('出發前的台幣先結掉，之後改價只剩差額；旅途中的不混進來', () => {
  const L = [{ cat: 'hotel', twd: 16000, payer: '太太', parts: I, date: '2027-02-01' }, { cat: 'home', twd: 1200, payer: '我', parts: I, date: '2027-04-02' }]; let R = run(L);
  A.equal(R.bal.pre['媽'], -4300); const pays = R.tx.pre.map((t) => ({ cat: 'repay', payer: t[0], to: t[1], twd: t[2], book: 'pre' })); R = run(L.concat(pays)); A.deepEqual(R.tx.pre, []); A.deepEqual(R.tx.all, []);
  R = run([Object.assign({}, L[0], { twd: 16400 }), L[1]].concat(pays)); A.equal(R.tx.pre.reduce((m, t) => m + t[2], 0), 300);
  R = run(L.concat(pays, [{ cat: 'food', twd: 400, payer: '友', parts: I, date: '2027-04-04' }])); A.deepEqual(R.tx.pre, []); A.equal(R.bal.trip['友'], 300); A.equal(R.tx.all.length, 3); zero(R);
});
test('公款：用當初換錢的匯率，剩多少日圓要跟皮夾一樣；沒參加的不扣', () => {
  const dep = I.map((p) => ({ cat: 'deposit', payer: p, amt: 15000, cur: 'JPY', twd: 3150 })), R = run(dep.concat([{ cat: 'food', payer: 'fund', amt: 12000, cur: 'JPY', twd: 2999, parts: I, date: '2027-04-04' }, { cat: 'ticket', payer: 'fund', amt: 3000, cur: 'JPY', twd: 1, parts: ['我', '太太', '媽'], date: '2027-04-05' }]));
  A.equal(Math.round(R.fund.amt.left), 45000); A.equal(R.fund.cur, 'JPY'); A.equal(Math.round(R.fund.left), 9450); A.equal(R.all['友'], 3150 - 630); A.equal(R.all['媽'], 3150 - 630 - 210); A.ok(R.tx.all.every((t) => t[0] === '太太')); zero(R);
});
test('公款不夠，保管人先墊的要還他；沒收過公款也能用公款付', () => { const R = run([{ cat: 'deposit', payer: '我', twd: 1000 }, { cat: 'food', payer: 'fund', twd: 4000, parts: I }]); A.equal(R.fund.left, -3000); A.equal(R.all['太太'], 2000); zero(R); });
test('各點各的：先扣自己點的，剩下的均分；零頭由被代墊的人進位', () => {
  let R = run([{ cat: 'food', amt: 5000, cur: 'JPY', twd: 1000, payer: '我', parts: I, shares: { 媽: 2000, 友: 1000 }, date: '2027-04-04' }]); A.equal(R.bal.trip['媽'], -500); A.equal(R.bal.trip['友'], -300); A.equal(R.bal.trip['太太'], -100); A.equal(R.bal.trip['我'], 900);
  R = run([{ cat: 'food', twd: 100, payer: '我', parts: ['我', '媽', '友'], date: '2027-04-04' }]); A.equal(R.bal.trip['媽'], -34); A.equal(R.bal.trip['我'], 68); zero(R);
});
test('一家人算在一起，夫妻之間不用轉帳', () => { const R = run([{ cat: 'hotel', twd: 8000, payer: '太太', parts: I, date: '2027-01-01' }], { units: { 我: '太太' } }); A.deepEqual(R.tx.pre.map((t) => t[2]), [2000, 2000]); A.ok(!R.tx.pre.some((t) => t[0] === '我')); });
test('當地才付的飯店算旅途中；可以手動改本；沒有匯率的列出來不當 0', () => { const d = { cat: 'hotel', twd: 4000, payer: '太太', parts: I, date: '2027-04-05' }; A.equal(S.book(d, '2027-04-03'), 'trip'); A.equal(S.book(Object.assign({ book: 'pre' }, d), '2027-04-03'), 'pre'); A.equal(run([{ cat: 'food', amt: 50, cur: 'XXX', twd: 0, payer: '我', parts: I }]).bad.length, 1); });
