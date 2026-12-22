const test = require('node:test'), A = require('node:assert'), X = require('../../js/lib/taxonomy.js'), K = require('../../js/lib/checks.js');
test('47 個都道府縣都有地區，日文縣名也可以，查不到不猜', () => {
  A.equal(Object.values(X.REGIONS).join(' ').split(' ').length, 47);
  for (const [p, r] of [['京都府', '關西'], ['大阪府', '關西'], ['東京都', '關東'], ['北海道', '北海道'], ['静岡県', '東海'], ['三重県', '東海'], ['広島県', '中國'], ['鹿児島県', '九州'], ['沖縄県', '沖繩'], ['京都', '關西'], ['徳島県', '四國'], ['巴黎', '']]) A.equal(X.regionOf(p), r, p);
});
test('舊分類轉新分類', () => {
  for (const [o, n, c] of [['寺社', '真如堂', '神社・寺'], ['景點', '三光神社', '神社・寺'], ['景點', '近江町市場', '市場'], ['景點・設施', '札幌電視塔', '見學・展望設施'], ['餐廳', 'x', '餐廳'], ['百貨', 'x', '百貨・商場'], ['其他', 'なにか', '其他'], ['景點', '長久寺', '神社・寺'], ['景點', '大阪城', '城・史蹟']]) A.equal(X.catOf(o, n), c, n);
  for (const o of ['寺社', '城跡・歷史', '博物館・美術館', '公園・庭園', '溫泉', '自然', '市場・購物', '景點・設施', '住宿', '其他', '餐廳', '咖啡甜點', '購物', '百貨', '伴手禮', '景點']) A.ok(X.CATS[X.catOf(o, '')], o);
});
test('祭典活動分得出來', () => { A.ok(X.isFest('北海道馬拉松')); A.ok(X.isFest('札幌冰雪節')); A.ok(!X.isFest('北海道神宮')); A.ok(!X.isFest('祭典博物館')); });

const S = (name, arrive, stay, x) => Object.assign({ name, arrive, stay, lat: 1, geoLevel: '精準', open: { from: '09:00', to: '17:00', closed: [] } }, x);
const day = (stops, legs, x) => Object.assign({ date: '2026-12-10', stepLimit: 18000, routes: [{ name: 'A', stops, legs }] }, x);
const has = (d, t) => K.run(d).some((r) => r.title === t);
test('故意排錯，每一種都要抓到', () => {
  const leg = { min: 20, steps: 900 };
  A.ok(has(day([S('a', '10:00', 60, { open: { closed: [4] } })], []), '這天公休'));
  A.ok(has(day([S('a', '08:00', 30)], []), '還沒開門')); A.ok(has(day([S('a', '17:00', 30)], []), '已經關門')); A.ok(has(day([S('a', '16:30', 60)], []), '待不到預計的時間'));
  A.ok(has(day([S('a', '10:00', 60), S('b', '11:10', 30)], [null, leg]), '趕不上')); A.ok(has(day([S('a', '10:00', 60), S('b', '15:00', 30)], [null, leg]), '前面空了很久'));
  A.ok(has(day([S('a', '16:00', 60), S('b', '22:00', 0)], [null, { min: 10, last: '16:30' }]), '末班車已經開走'));
  A.ok(has(day([S('a', '10:00', 60, { steps: 19000 })], []), '步數超過上限')); A.ok(has(day([S('a', '10:00', 60, { needBook: true })], []), '還沒預約或買票'));
  A.ok(has(day([S('a', '10:00', 60, { lat: null })], []), '還沒定位')); A.ok(has(day([S('a', '10:00', 60)], [], { date: '2026-12-31' }), '年末年始可能休息'));
  A.ok(has(day([S('a', '10:00', 60), S('b', '13:40', 60)], [null, leg]), '沒排午餐')); A.ok(has(day([S('a', '10:00', 60, { open: null })], []), '沒有營業時間資料'));
});
test('排得好的行程不會亂叫', () => A.deepEqual(K.run(day([S('a', '10:00', 60), S('午餐', '11:30', 60, { meal: true }), S('b', '13:00', 60)], [null, { min: 20 }, { min: 20 }])), []));
test('開到半夜的店不會誤報', () => A.ok(!has(day([S('居酒屋', '22:00', 90, { open: { from: '17:00', to: '02:00' } })], []), '已經關門')));
test('分開走：會合遲到抓得到', () => {
  const m = { name: '晚餐', at: '18:30', routes: ['A', 'B'] }, meet = (t) => S('晚餐', t, 60, { meet: '晚餐', open: { from: '17:00', to: '23:00' } });
  const d = { date: '2026-12-10', meets: [m], routes: [{ name: 'A', stops: [S('x', '17:00', 90, { open: { from: '09:00', to: '21:00' } }), meet('18:30')], legs: [null, { min: 25 }] }, { name: 'B', stops: [S('y', '13:00', 60)], legs: [] }] };
  const r = K.run(d); A.ok(r.some((x) => x.route === 'A' && x.title === '會合會遲到' && /18:55/.test(x.detail))); A.ok(r.some((x) => x.route === 'B' && x.title === '路線裡沒有會合點'));
});
test('送給免費 AI 的文字沒有日期和住宿名稱', () => {
  const t = K.anonymize({ date: '2026-12-10', routes: [{ name: '勇媽', stops: [S('某某大飯店', '08:00', 0, { lodging: true }), S('環球影城', '08:30', 540)], legs: [null, { min: 25, mode: '電車' }] }] }, 6);
  A.ok(!/2026|12-10|某某|勇媽/.test(t), t); A.match(t, /第 6 天，星期四/); A.match(t, /環球影城/);
});
test('暫停營業、中午休息都抓得到', () => {
  A.ok(has(day([S('a', '12:00', 60, { open: { gone: '暫停營業' } })], []), '暫停營業或歇業'));
  A.ok(has(day([S('a', '15:30', 60, { open: { closed: [], from: '17:00', to: '22:00', rest: true } })], []), '中間休息'));
});
