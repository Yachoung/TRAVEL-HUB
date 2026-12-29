const test = require('node:test'), assert = require('node:assert'), C = require('../../js/lib/timecheck.js');
const M = (t) => { const [h, m] = t.split(':'); return +h * 60 + +m; };
const row = (name, a, l, x) => Object.assign({ id: name, name, kind: 'sight', arrive: M(a), leave: M(l), eta: M(a), fixed: true, note: '', more: 0, book: false, walk: false, plane: false, leg: null }, x), leg = (note) => ({ leg: { note, set: true } });
const R = (rows, x) => C.run([Object.assign({ day: 1, back: null, rows }, x)]).map((c) => c.level + c.title);

test('班次文字：開、到、轉車、再走幾分；末班、以前、備案不算', () => {
  assert.deepEqual(C.legTimes('08:12 → 09:02 宮浦，巴士 09:06').seg, [{ dep: 492, arr: 542 }, { dep: 546, arr: null }]);
  assert.deepEqual(C.legTimes('08:02 片原町 → 約 09:05 琴平，再走參道 18 分'), { seg: [{ dep: 482, arr: 545 }], walk: 18 });
  assert.equal(C.legTimes('08:12 → 09:02。沒搭上就 09:45').seg.length, 1); assert.equal(C.legTimes('08:11 → 08:45 大洲，再走 25 分。也可以搭公車 09:07 → 09:13').seg.length, 1); assert.equal(C.legTimes('末班 17:30，17:00 前要到').seg.length, 0); assert.equal(C.legTimes('').seg.length, 0);
});
test('轉車：太緊提醒、接不上是錯誤、寫了備案就不提醒', () => {
  const t = (n) => R([row('早餐', '06:55', '07:35'), row('南瓜', '09:20', '09:55', leg(n))]);
  assert.deepEqual(t('08:12 → 09:02 宮浦，巴士 09:06'), ['提醒轉車很趕']); assert.deepEqual(t('08:12 → 09:02 宮浦，巴士 09:06。沒搭上就 09:45'), []);
  assert.deepEqual(t('08:12 → 09:02 宮浦，巴士 09:00'), ['錯誤轉車接不上']); assert.deepEqual(t('08:12 → 09:02 宮浦，巴士 09:15'), []);
});
test('趕不上車、搭車前很趕、班次比預計晚到', () => {
  const t = (l, n, a) => R([row('前', '09:00', l), row('後', a || '12:00', '13:00', leg(n))]);
  assert.deepEqual(t('11:40', '11:34 → 11:46 內子'), ['錯誤趕不上這班車']); assert.deepEqual(t('11:30', '11:34 → 11:46 內子'), ['提醒搭車前很趕']); assert.deepEqual(t('11:00', '11:34 → 11:46 內子'), []);
  assert.deepEqual(t('11:00', '11:34 → 11:50，再走 14 分'), ['錯誤班次比預計晚到']);
});
test('預約前沒緩衝、走路到的不算', () => {
  const t = (x) => R([row('前', '09:00', '09:55'), row('館', '10:15', '11:45', Object.assign({ book: true, eta: M('10:10'), leg: { note: '', set: false } }, x))]);
  assert.deepEqual(t(), ['提醒預約前沒有緩衝']); assert.deepEqual(t({ walk: true }), []); assert.deepEqual(t({ eta: M('09:50') }), []); assert.deepEqual(t({ leg: { note: '下一班也來得及', set: true } }), []);
});
test('到機場：90 分內提醒、60 分內錯誤；飛機時差不會誤判', () => {
  const t = (a) => R([row('機場', a, '12:10', { kind: 'move' }), row('高雄', '14:15', '15:00', { plane: true, leg: { note: '12:10 → 14:15（台灣時間）', set: true } })]);
  assert.deepEqual(t('10:25'), []); assert.deepEqual(t('10:50'), ['提醒到機場太晚']); assert.deepEqual(t('11:20'), ['錯誤到機場太晚']);
});
test('賣完就收要有備案、潮汐', () => {
  assert.deepEqual(R([row('麵', '12:50', '13:30', { kind: 'food', note: '賣完就收' })]), ['提醒可能賣完，先找備案']); assert.deepEqual(R([row('麵', '12:50', '13:30', { kind: 'food', note: '賣完就收', more: 1 })]), []);
  assert.deepEqual(R([row('天使之路', '15:35', '16:50')]), ['提醒還沒查潮汐']); assert.deepEqual(R([row('天使之路', '15:35', '16:50', { note: '4/7 退潮 14:37～20:37 才走得過去' })]), []);
  assert.deepEqual(R([row('天使之路', '13:35', '14:50', { note: '退潮 14:37～20:37' })]), ['錯誤跟退潮時間對不上']);
});
test('走路 15 分以上提醒查公車；說明已經寫巴士、回顧旅程不提醒；走回住宿也算', () => {
  const w = (min, note, x) => C.run([Object.assign({ day: 1, back: null, rows: [row('前', '09:00', '10:00'), row('老街', '11:00', '12:00', { walk: !note, leg: { note: note || '', set: !!note, min } })] }, x)]).map((c) => c.title + c.bus);
  assert.deepEqual(w(18), ['走到「老街」約 18 分1']); assert.deepEqual(w(14), []); assert.deepEqual(w(95, '10:11 → 10:35 大洲，再走 25 分'), ['走到「老街」約 25 分1']);
  assert.deepEqual(w(95, '10:11 → 10:30 大洲，再走 25 分，或搭公車'), []); assert.deepEqual(w(18, '', { plan: false }), []); assert.deepEqual(w(5, '', { back: { name: '飯店', min: 17 } }), ['走回「飯店」約 17 分2']);
});
