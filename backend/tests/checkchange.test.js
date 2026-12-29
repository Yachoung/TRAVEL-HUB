/* tools/check-change.js：小更新檢查 */
const test = require('node:test'), A = require('node:assert'), { check, contract } = require('../../tools/check-change.js');
const HUB = "var KINDS = ['trip', 'stop'];\nvar DB_SHEETS = ['docs', 'faces'];\n    'ping': function () {},\n    'sync.pull': function (a) {},\n";
const M = (f, a, b) => ({ f, st: 'M', a, b, add: 1, del: 1 });
test('契約：接口、資料類型、工作表、前綴不見要擋', () => {
  A.deepEqual(contract('backend/hub.js', HUB, HUB + "    'new.api': function () {},\n"), []);
  A.match(contract('backend/hub.js', HUB, HUB.replace("'sync.pull'", "'sync.get'")).join(), /接口「sync\.pull」/);
  A.match(contract('backend/hub.js', HUB, HUB.replace(", 'stop'", '')).join(), /資料類型「stop」/);
  A.match(contract('backend/hub.js', HUB, HUB.replace(", 'faces'", '')).join(), /工作表「faces」/);
  A.match(contract('js/core.js', "TH.PREFIX = { trip: 'trp', stop: 'stp' };", "TH.PREFIX = { trip: 'trx', stop: 'stp' };").join(), /trip=trp/);
});
test('App 有改但 sw 沒加號、新檔沒進清單、沒寫修改紀錄要擋；都做好就放行', () => {
  const add = { f: 'js/lib/neu.js', st: 'A', a: '', b: 'x' }, bad = check([add], { 'sw.js': "'travelhub-v5'", 'index.html': '' }).stop.join();
  A.match(bad, /號碼沒有加/); A.match(bad, /清單沒有新檔案/); A.match(bad, /CHANGELOG/);
  const sw = "'travelhub-v6' 'js/lib/neu.js'";
  A.deepEqual(check([add, M('sw.js', "'travelhub-v5'", sw), M('CHANGELOG.md', '', 'x')], { 'sw.js': sw, 'index.html': '' }).stop, []);
});
test('列出動到的舊檔、誰在用它、要跑哪些測試', () => {
  const all = { 'js/lib/split.js': '', 'js/modules/budget.js': 'const S = window.TH_SPLIT;', 'js/modules/map.js': '', 'tests-ui/money.py': "go('#/budget/')", 'tests-ui/fares.py': '#/watch', 'sw.js': '', 'index.html': '' };
  const R = check([M('js/lib/split.js', 'root.TH_SPLIT = {}', 'root.TH_SPLIT = {a:1}'), M('js/modules/budget.js', '', '')], all);
  A.deepEqual(R.old.map((x) => x.f), ['js/lib/split.js', 'js/modules/budget.js']); A.deepEqual(R.hit, [{ f: 'js/lib/split.js', who: ['js/modules/budget.js'] }]); A.deepEqual(R.ui, ['money']); A.equal(R.unit, true);
});
test('只改文件和 NAS：不用跑畫面測試', () => { const R = check([M('README.md', '', ''), M('nas/photo-sorter/cull.py', '', '')], { 'sw.js': '', 'index.html': '' }); A.deepEqual([R.ui, R.stop, R.nas], [[], [], true]); });
