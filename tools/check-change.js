/* 小更新檢查：這次有沒有動到舊程式、會影響誰、該跑哪些測試（使用者 2026-12-29：平常只做小更新和相關檢查，每月一次總檢查）。
 * 用法：node tools/check-change.js [比對的版本，預設 origin/main]。只看不改。
 * 「擋下」＝不能動的契約被改到，或改版漏了步驟，結束碼 1；「動到舊程式」要寫進工作紀錄。
 * 影響範圍是照名稱找的，只能當提示：找不到不代表沒有影響。 */
'use strict';
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');

/* 改到這些，幾乎每個功能都會受影響 */
const CORE = ['js/core.js', 'js/app.js', 'sw.js', 'index.html', 'backend/hub.js', 'backend/Code.gs', 'manifest.webmanifest'];
const BASIC = ['e2e', 'ui', 'safety', 'sw'];
/* 契約：名稱（或整行）不可以消失 */
const API = /^\s*'([a-zA-Z]+(?:\.[a-zA-Z]+)?)':\s*(?:async\s+)?function/gm;
const words = (src, re) => { const m = src.match(re); return m ? [...m[1].matchAll(/['"]([\w-]+)['"]/g)].map((x) => x[1]) : []; };
const pairs = (src, re) => { const m = src.match(re); return m ? [...m[1].matchAll(/(\w+)\s*:\s*'(\w+)'/g)].map((x) => x[1] + '=' + x[2]) : []; };
const ship = (f) => /^(js|css|img|icons|vendor)\//.test(f) || ['index.html', 'manifest.webmanifest', 'sw.js'].includes(f);

function contract(f, a, b) {
  const lost = (x, y, what) => x.filter((v) => !y.includes(v)).map((v) => f + '：' + what + '「' + v + '」不見了');
  if (f === 'backend/hub.js') {
    const k = /var KINDS = \[([\s\S]*?)\]/, s = /var DB_SHEETS = \[([\s\S]*?)\]/, n = (t) => [...t.matchAll(API)].map((x) => x[1]);
    return lost(n(a), n(b), '接口').concat(lost(words(a, k), words(b, k), '資料類型'), lost(words(a, s), words(b, s), '工作表'));
  }
  if (f === 'js/core.js') { const p = /TH\.PREFIX = \{([\s\S]*?)\}/; return lost(pairs(a, p), pairs(b, p), '編號前綴'); }
  return [];
}
/* 這個檔案給別人用的名稱：TH.xxx、TH_XXX、頁面編號 */
function gives(src) {
  const g = new Set(), page = new Set();
  for (const m of src.matchAll(/\b(TH\.[a-zA-Z]\w*)\s*=(?!=)/g)) g.add(m[1]);
  for (const m of src.matchAll(/\b(?:window|root)\.(TH_\w+)\s*=(?!=)/g)) g.add(m[1]);
  for (const m of src.matchAll(/TH\.register\(\{\s*id:\s*'(\w+)'/g)) page.add(m[1]);
  return { names: [...g], pages: [...page] };
}
const uses = (src, name) => new RegExp(name.replace('.', '\\.') + '(?!\\w|\\s*=(?!=))').test(src);

/* files：[{f, st:'A'|'M'|'D', a:舊內容, b:新內容, add, del}]；all：{檔名: 內容} */
function check(files, all) {
  const R = { neu: [], old: [], stop: [], hit: [], ui: new Set(), unit: false, nas: false }, tests = Object.keys(all).filter((f) => /^tests-ui\/\w+\.py$/.test(f));
  for (const x of files) {
    if (x.st === 'A') R.neu.push(x.f); else if (!/\.md$/.test(x.f)) R.old.push(x);
    if (x.st !== 'A') R.stop.push(...contract(x.f, x.a || '', x.b || ''));
    if (/^(js|backend|tools)\//.test(x.f)) R.unit = true;
    if (/^nas\//.test(x.f)) R.nas = true;
    if (/^tests-ui\/\w+\.py$/.test(x.f) && x.st !== 'D') R.ui.add(path.basename(x.f, '.py'));
    if (!/^(js|css)\//.test(x.f) && !CORE.includes(x.f)) continue;
    if (CORE.includes(x.f) || /^css\//.test(x.f)) BASIC.forEach((t) => R.ui.add(t));
    if (!/^js\//.test(x.f)) continue;
    const base = path.basename(x.f, '.js'), g = gives((x.a || '') + '\n' + (x.b || '')), who = [];
    if (x.st !== 'A' && !CORE.includes(x.f)) for (const [f, s] of Object.entries(all)) if (/^js\//.test(f) && f !== x.f && g.names.some((n) => uses(s, n))) who.push(f);
    if (who.length) R.hit.push({ f: x.f, who });
    const pages = new Set(g.pages.concat(/^js\/modules\//.test(x.f) ? [base] : []));
    for (const t of tests) if (path.basename(t, '.py') === base || [...pages].some((p) => all[t].includes('#/' + p))) R.ui.add(path.basename(t, '.py'));
  }
  const shipped = files.filter((x) => ship(x.f)), sw = files.find((x) => x.f === 'sw.js'), no = (s) => +((s || '').match(/travelhub-v(\d+)/) || [])[1] || 0;
  if (shipped.length && !(sw && no(sw.b) > no(sw.a))) R.stop.push('sw.js：App 的檔案有改，CACHE 號碼沒有加，手機不會更新');
  const shell = all['sw.js'] || '', idx = all['index.html'] || '';
  for (const f of R.neu) if (/^(js|css)\//.test(f) && !shell.includes("'" + f + "'")) R.stop.push('sw.js：清單沒有新檔案 ' + f + '，沒網路時會打不開');
  for (const x of files) if (x.st === 'D' && (shell.includes("'" + x.f + "'") || idx.includes('"' + x.f + '"'))) R.stop.push(x.f + ' 刪掉了，但 sw.js 或 index.html 還在用');
  if (shipped.length && !files.some((x) => x.f === 'CHANGELOG.md')) R.stop.push('CHANGELOG.md：還沒寫這次改了什麼、怎麼退回');
  R.ui = [...R.ui].sort(); return R;
}

function load(base) {
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 }), from = git('merge-base', base, 'HEAD').trim();
  const num = {}; git('diff', '--numstat', '--no-renames', from).split('\n').filter(Boolean).forEach((l) => { const [a, d, f] = l.split('\t'); num[f] = [+a || 0, +d || 0]; });
  const text = (f) => /\.(js|gs|css|html|py|sh|json|md|webmanifest)$/.test(f), read = (f) => (text(f) && fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
  const L = git('-c', 'core.quotepath=off', 'diff', '--name-status', '--no-renames', from).split('\n').filter(Boolean).map((l) => { const [s, f] = l.split('\t'); return { st: s[0] === 'A' || s[0] === 'D' ? s[0] : 'M', f }; });
  git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean).forEach((f) => L.push({ st: 'A', f }));
  const files = L.map((x) => ({ ...x, a: x.st === 'A' || !text(x.f) ? '' : git('show', from + ':' + x.f), b: x.st === 'D' ? '' : read(x.f), add: (num[x.f] || [])[0] || 0, del: (num[x.f] || [])[1] || 0 }));
  const all = {}; git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter((f) => /^(js|tests-ui)\/.*\.(js|py)$|^(sw\.js|index\.html)$/.test(f)).forEach((f) => { all[f] = read(f); });
  return { files, all };
}
function say(R) {
  const o = [], p = (t, L) => { if (L.length) o.push('\n' + t, ...L.map((x) => '- ' + x)); };
  p('擋下（先處理好才能上線）', R.stop);
  p('動到舊程式（寫進工作紀錄：動了什麼、為什麼）', R.old.map((x) => x.f + (x.st === 'D' ? '（刪掉）' : '（加 ' + x.add + ' 行、拿掉 ' + x.del + ' 行）') + (CORE.includes(x.f) ? '　共用檔，影響全部功能' : '')));
  p('可能受影響的其他檔案', R.hit.map((x) => x.f + ' → ' + x.who.join('、')));
  p('新檔案', R.neu);
  p('這次要跑的測試（一次跑完：python3 tools/run-tests.py）', (R.unit ? ['node --test backend/tests/*.test.js'] : []).concat(R.ui.map((t) => 'python3 tests-ui/' + t + '.py'), R.nas ? ['nas 資料夾裡改到的那個程式的測試'] : []));
  return o.length ? o.join('\n').trim() : '沒有改動';
}
module.exports = { check, contract, gives };
if (require.main === module) { process.chdir(path.join(__dirname, '..')); const { files, all } = load(process.argv[2] || 'origin/main'), R = check(files, all); console.log(say(R)); process.exitCode = R.stop.length ? 1 : 0; }
