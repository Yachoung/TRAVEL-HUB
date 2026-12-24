const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const A = require('../../js/lib/art.js'), T = require('../../js/lib/taxonomy.js'), dir = path.join(__dirname, '../../img/art');
const f = (name, cat) => A.find({ name }, T.catOf(cat || '景點', name));
test('每個素材都有檔案，沒有多餘的檔案', () => { assert.deepEqual(fs.readdirSync(dir).sort(), A.LIST.map((a) => a.id + '.webp').sort()); });
test('對照表只指到存在的素材', () => { A.CONCEPTS.forEach((c) => c[2] && assert.ok(A.BY[c[2]], c[0])); });
test('名稱對到素材', () => {
  for (const [n, id, c] of [['伏見稻荷大社', 'torii'], ['大阪城天守閣', 'castle'], ['清水寺', 'pagoda'], ['一蘭拉麵', 'ramen', '餐廳'], ['關西國際機場', 'plane', '交通據點'], ['京都車站', 'train-red', '交通據點'], ['難波的飯店', 'hotel', '住宿'], ['京都車站飯店', 'hotel', '住宿'], ['丸龜製麵', '', '餐廳'], ['道後溫泉本館', 'onsen']]) assert.equal(f(n, c), id, n);
});
test('沒有的才列待畫，同一種只列一次', () => {
  const m = A.missing([{ name: '根室花丸壽司' }, { name: '藏壽司' }, { name: '一蘭拉麵' }, { name: '隨便一家店' }]);
  assert.equal(m.length, 1); assert.equal(m[0].zh, '壽司'); assert.equal(m[0].from.length, 2);
});
