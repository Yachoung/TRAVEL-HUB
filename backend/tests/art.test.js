const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const A = require('../../js/lib/art.js'), T = require('../../js/lib/taxonomy.js'), dir = path.join(__dirname, '../../img/art');
const f = (name, cat) => A.find({ name }, T.catOf(cat || '景點', name));
test('每個素材都有檔案，沒有多餘的檔案', () => { assert.deepEqual(fs.readdirSync(dir).sort(), A.LIST.map((a) => a.id + '.webp').sort()); });
test('對照表只指到存在的素材', () => { A.CONCEPTS.forEach((c) => c[2] && assert.ok(A.BY[c[2]], c[0])); });
test('名稱對到素材', () => {
  for (const [n, id, c] of [['伏見稻荷大社', 'torii'], ['上野公園櫻花', 'sakura'], ['長谷寺紫陽花', 'hydrangea'], ['大阪城天守閣', 'castle'], ['清水寺', 'pagoda'], ['一蘭拉麵', 'ramen', '餐廳'], ['關西國際機場', 'plane', '交通據點'], ['函館山纜車', 'ropeway', '交通據點'], ['東京國立博物館', 'museum', '美術館・博物館'], ['京都車站', 'train-red', '交通據點'], ['難波的飯店', '', '住宿'], ['京都車站飯店', '', '住宿'], ['丸龜製麵', '', '餐廳'], ['道後溫泉本館', 'onsen']]) assert.equal(f(n, c), id, n);
});
test('沒有的才列待畫，同一種只列一次', () => {
  const m = A.missing([{ name: '根室花丸壽司' }, { name: '藏壽司' }, { name: '一蘭拉麵' }, { name: '隨便一家店' }]);
  assert.equal(m.length, 1); assert.equal(m[0].zh, '壽司'); assert.equal(m[0].from.length, 2);
});
test('家人改名、改用途：照改過的；沒改用途的對照不變；不用的不出現', () => {
  const d = (base, x) => ({ id: 'art_' + base, data: Object.assign({ base }, x) });
  A.apply([d('gate', { zh: '紅色樓門', kw: '測試神社、大社' }), d('financier', { zh: '原味費南雪' }), d('ramen', { off: true }), d('pagoda', { kw: '測試神社' })]);
  assert.equal(A.BY.gate.zh, '紅色樓門'); assert.equal(A.BY.financier.zh, '原味費南雪'); assert.equal(f('出雲大社'), 'gate'); assert.notEqual(f('湊川神社'), 'gate'); assert.equal(f('大阪城'), 'castle'); assert.equal(f('一蘭拉麵', '餐廳'), '');
  const got = new Set('甲乙丙丁戊己庚辛'.split('').map((c) => f(c + '測試神社'))); assert.deepEqual([...got].sort(), ['gate', 'pagoda']); assert.equal(f('甲測試神社'), f('甲測試神社')); assert.equal(A.uses('gate'), '測試神社、大社');
  A.apply([]); assert.equal(A.BY.gate.zh, '神社樓門'); assert.equal(f('湊川神社'), 'gate'); assert.equal(f('一蘭拉麵', '餐廳'), 'ramen');
});
test('燒賣和炸雞分開', () => { assert.equal(f('551 蓬萊燒賣', '餐廳'), 'karaage'); assert.equal(f('中津唐揚炸雞', '餐廳'), ''); });
test('從頭畫的放「插畫」，不自動用；家人指定了才用（使用者 2027-01-02）', () => {
  assert.ok(A.LIST.filter((a) => a.src === 'drawn').every((a) => a.cat === 'drawn')); assert.ok(A.CATS.some((c) => c[0] === 'drawn'));
  for (const [n, c] of [['高山祭'], ['立山黑部'], ['伴手禮街', '伴手禮']]) { const id = f(n, c); assert.ok(!id || A.BY[id].src !== 'drawn', n); }
  assert.equal(A.missing([{ name: '高山祭' }])[0].zh, '祭典花車'); assert.equal(A.find({ name: 'x', art: 'mikoshi' }, '其他'), 'mikoshi');
  A.apply([{ id: 'a', data: { base: 'festival-float', kw: '高山祭' } }]); assert.equal(f('高山祭'), 'festival-float'); A.apply([]);
});
test('用維基照片畫的一定寫作者和授權', () => { const w = A.LIST.filter((a) => a.src === 'wiki'); assert.ok(w.length >= 6 && w.every((a) => /CC|公有領域/.test(a.from)) && A.LIST.every((a) => a.src === 'wiki' || !a.from)); });
