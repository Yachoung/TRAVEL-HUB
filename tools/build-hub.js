#!/usr/bin/env node
/* 把 backend/hub.js 做成要上傳的兩個檔案：node tools/build-hub.js <版本> <輸出資料夾>
 *   hub-body-v<版本>.js  後端本體（先上傳）
 *   hub-v<版本>.js       小外殼（後上傳，外殼 Code.gs 只認這個檔名）
 * 為什麼要兩個：Code.gs 只暫存 9 萬字以內的程式，本體有 22 萬字，所以以前每次呼叫都重新從 Drive 下載，多等約 4 秒。
 * 小外殼把本體切段存進 CacheService（一段最多 100 KB），讀不到或長度不對就照舊從 Drive 拿。Code.gs 不用重新部署。 */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
function build(code, ver) {
  const body = 'hub-body-v' + ver + '.js', id = crypto.createHash('sha256').update(code).digest('hex').slice(0, 12), PART = 30000, n = Math.ceil(code.length / PART);
  const stub = `/* TRAVEL-HUB 後端 v${ver} 的小外殼，由 tools/build-hub.js 產生，不要手改。本體在同一個資料夾的 ${body} */
var HUB_EXPORT = (function () {
  'use strict';
  var LEN = ${code.length}, N = ${n}, PART = ${PART}, KEY = 'hubbody_${id}_', keys = [], code = '', i, got = null;
  for (i = 0; i < N; i++) keys.push(KEY + i);
  var cache = CacheService.getScriptCache();
  try { got = cache.getAll(keys); } catch (e) {}
  if (got) for (i = 0; i < N; i++) { if (got[keys[i]] == null) { code = ''; break; } code += got[keys[i]]; }
  if (code.length !== LEN) {
    var it = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('HUB_FOLDER')).getFilesByName('${body}'); code = '';
    while (it.hasNext() && code.length !== LEN) { var f = it.next(); if (!f.isTrashed()) code = f.getBlob().getDataAsString('UTF-8'); }
    if (code.length !== LEN) throw new Error('後端本體 ${body} 找不到或不完整');
    var put = {}; for (i = 0; i < N; i++) put[keys[i]] = code.slice(i * PART, (i + 1) * PART);
    try { cache.putAll(put, 21600); } catch (e) {}   // 存不進去也照樣能跑，只是慢
  }
  return new Function('SpreadsheetApp', 'DriveApp', 'PropertiesService', 'LockService', 'Utilities', 'UrlFetchApp', 'CacheService',
    code + '\\n;return HUB_EXPORT;')(SpreadsheetApp, DriveApp, PropertiesService, LockService, Utilities, UrlFetchApp, CacheService);
})();
`;
  return { stub, body };
}
if (require.main === module) {
  const [ver, out] = process.argv.slice(2), code = fs.readFileSync(path.join(__dirname, '..', 'backend', 'hub.js'), 'utf8');
  if (!/^\d+$/.test(ver || '') || !out) { console.error('用法：node tools/build-hub.js <版本> <輸出資料夾>'); process.exit(2); }
  if (!code.includes('pong: true, version: ' + ver + ' ')) { console.error('hub.js 裡 ping 的版本不是 ' + ver); process.exit(1); }
  const r = build(code, ver); fs.mkdirSync(out, { recursive: true });
  for (const [n, t] of [[r.body, code], ['hub-v' + ver + '.js', r.stub]]) { fs.writeFileSync(path.join(out, n), t); console.log(n, Buffer.byteLength(t), crypto.createHash('sha256').update(t).digest('hex')); }
}
module.exports = { build };
