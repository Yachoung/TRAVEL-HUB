/**
 * 旅遊整合 TRAVEL-HUB 後端「固定外殼」（使用者貼一次，之後不用改）
 *
 * 放法：建立 Google 試算表「旅遊整合 資料庫」→ 擴充功能 → Apps Script → 貼上這整份 → 執行 setup → 部署成網頁應用程式
 *       （執行身分：我；存取權：所有人）。
 *
 * 真正的邏輯放在 Google Drive 私人資料夾裡的 hub-vN.js（版本號最大的那份），由 Claude 用 Drive 上傳新版本，
 * 這份外殼會自動載入，不用重新部署。
 */
var HUB = null, HUB_VER = 0;

function loadHub_() {
  if (HUB) return HUB;
  var props = PropertiesService.getScriptProperties();
  var cache = CacheService.getScriptCache();
  var code = cache.get('hubcode');
  if (!code) {
    var folder = DriveApp.getFolderById(props.getProperty('HUB_FOLDER'));
    var it = folder.getFiles(), best = null, bestV = -1;
    while (it.hasNext()) {
      var f = it.next(), m = /^hub-v(\d+)\.js$/.exec(f.getName());
      if (m && !f.isTrashed() && +m[1] > bestV) { best = f; bestV = +m[1]; }
    }
    if (!best) throw new Error('找不到 hub-vN.js');
    code = best.getBlob().getDataAsString('UTF-8');
    if (code.length < 90000) cache.put('hubcode', code, 120);
  }
  HUB = new Function('SpreadsheetApp', 'DriveApp', 'PropertiesService', 'LockService', 'Utilities', 'UrlFetchApp', 'CacheService',
    code + '\n;return HUB_EXPORT;')(SpreadsheetApp, DriveApp, PropertiesService, LockService, Utilities, UrlFetchApp, CacheService);
  return HUB;
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    return out_({ ok: true, data: loadHub_().handle(req), error: null, serverTime: Date.now() });
  } catch (err) {
    return out_({ ok: false, data: null, error: String(err && err.message || err), serverTime: Date.now() });
  }
}

function doGet() {
  return out_({ ok: true, data: { app: 'TRAVEL-HUB backend', alive: true }, serverTime: Date.now() });
}

/** 第一次執行：建立工作表、私人資料夾、擁有者權杖。執行紀錄會顯示權杖，貼到 App 的「我 › 雲端同步」。 */
function setup() {
  var ss = SpreadsheetApp.getActive();
  var props = PropertiesService.getScriptProperties();
  function sheet(name, head) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.appendRow(head);
    return sh;
  }
  sheet('docs', ['id', 'kind', 'trip', 'json', 'updated', 'deleted']);
  sheet('tokens', ['token', 'member', 'role', 'trip', 'revoked', 'note']);
  sheet('commands', ['api', 'args', 'status', 'result', 'time']);
  if (!props.getProperty('HUB_FOLDER')) {
    var f = DriveApp.createFolder('旅遊整合 後台（勿分享、勿刪）');
    props.setProperty('HUB_FOLDER', f.getId());
    var files = DriveApp.createFolder('旅遊整合 檔案');
    props.setProperty('FILES_FOLDER', files.getId());
  }
  if (!props.getProperty('OWNER_TOKEN')) props.setProperty('OWNER_TOKEN', Utilities.getUuid().replace(/-/g, ''));
  Logger.log('後台資料夾：' + props.getProperty('HUB_FOLDER'));
  Logger.log('擁有者權杖（貼到 App）：' + props.getProperty('OWNER_TOKEN'));
  // 每 10 分鐘執行「commands」工作表裡的指令（讓 Claude 不用電腦也能執行後台函式）
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'runCommands') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('runCommands').timeBased().everyMinutes(10).create();
  // 預先要求之後會用到的權限
  UrlFetchApp.getRequest('https://www.google.com');
}

/** 執行「commands」工作表裡還沒執行的指令（以擁有者身分） */
function runCommands() {
  var sh = SpreadsheetApp.getActive().getSheetByName('commands');
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] && !rows[i][2]) {
      var res;
      try {
        var data = loadHub_().handle({ api: rows[i][0], args: rows[i][1] ? JSON.parse(rows[i][1]) : {}, token: PropertiesService.getScriptProperties().getProperty('OWNER_TOKEN') });
        res = ['完成', JSON.stringify(data).slice(0, 45000)];
      } catch (err) { res = ['失敗', String(err && err.message || err)]; }
      sh.getRange(i + 1, 3, 1, 3).setValues([[res[0], res[1], new Date()]]);
    }
  }
}
