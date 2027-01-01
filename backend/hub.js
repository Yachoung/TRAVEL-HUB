/**
 * 旅遊整合 TRAVEL-HUB 後端邏輯（上傳到 Drive 私人資料夾時改名為 hub-vN.js）
 * 由 Code.gs 外殼載入。接口規格見專案文件「地基規格」。
 * 這份只用標準 JavaScript＋Apps Script 服務，之後搬到 NAS 時改寫「存取層」（sheet_* 函式）即可。
 */
var HUB_EXPORT = (function () {
  'use strict';
  var RANK = { viewer: 1, editor: 2, owner: 3 };
  var KINDS = ['trip', 'member', 'place', 'source', 'souvenir', 'stop', 'booking', 'watch', 'expense', 'photo', 'event',
    'person', 'track', 'meet', 'leg', 'todo', 'fest', 'vote', 'change', 'check', 'visit', 'rating', 'phrase', 'pack', 'art', 'report', 'conflict', 'gather', 'shot', 'note', 'mine', 'coupon'];
  var SENSITIVE = ['confirmCode', 'privateNote', 'files']; // 只能看的人收不到這些欄位
  var MAX_JSON = 45000; // 試算表一格最多 5 萬字
  var RADAR_SHEET = '1Yoe2-8CTtU0AMxvrW73zQKfGJktvl8UiL8H8nF-kqAE';   // 機票雷達（價格紀錄、追蹤城市）
  var PLACES_SHEET = '1yoMZhluk4hpnpFZrPqjEappdONpF1W-iJTugIIyBIgM';  // 景點庫（Wikidata，CC0）
  var PLACE_STATUS = ['未看', '想去', '不去', '去過'];

  /* ---------- 存取層（之後換成 NAS 資料庫只改這裡） ---------- */
  function ss_() { return SpreadsheetApp.getActive(); }
  function sheet_(n) { return ss_().getSheetByName(n); }
  function readDocs_() {
    var sh = sheet_('docs'), n = sh.getLastRow();
    if (n < 2) return { rows: [], index: {} };
    var vals = sh.getRange(2, 1, n - 1, 6).getValues(), index = {};
    vals.forEach(function (r, i) { index[r[0]] = i; });
    return { rows: vals, index: index };
  }
  /** 放開鎖之前先把改動寫進試算表，下一個人才不會讀到舊的（Google 文件要求；2026-12-28 審查 A3） */
  function unlock_(lock) { try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); } }
  function docRow_(doc) { return [doc.id, doc.kind, doc.trip || '', JSON.stringify(doc), doc.updated, doc.deleted ? 1 : '']; }
  /** table.later 有設：先記著，最後由 writeAll_ 一次寫（同步一次很多筆時快很多） */
  function writeDoc_(table, doc) {
    var row = docRow_(doc), i = table.index[doc.id];
    if (table.later) {
      if (i === undefined) { i = table.index[doc.id] = table.rows.length; table.rows.push(row); } else table.rows[i] = row;
      table.later[i] = doc; return;
    }
    var sh = sheet_('docs');
    if (i === undefined) { sh.appendRow(row); table.index[doc.id] = table.rows.length; table.rows.push(row); }
    else { sh.getRange(i + 2, 1, 1, 6).setValues([row]); table.rows[i] = row; }
  }
  /** 相鄰的列合成一塊寫。時間在寫的當下才蓋：下載的人用時間判斷有沒有新的，太早蓋會漏收 */
  function writeAll_(table) {
    var at = Object.keys(table.later).map(Number).sort(function (a, b) { return a - b; }); if (!at.length) return;
    var sh = sheet_('docs'), now = Date.now(), last = at[at.length - 1] + 2, max = sh.getMaxRows();
    if (last > max) sh.insertRowsAfter(max, last - max + 50);
    for (var i = 0; i < at.length;) {
      var from = at[i], block = [];
      while (i < at.length && at[i] === from + block.length) { var doc = table.later[at[i]]; doc.updated = now; block.push(table.rows[at[i]] = docRow_(doc)); i++; }
      sh.getRange(from + 2, 1, block.length, 6).setValues(block);
    }
    table.later = null;
  }

  /* ---------- 身分 ---------- */
  function auth_(token) {
    if (!token) throw new Error('沒有權杖');
    var props = PropertiesService.getScriptProperties();
    if (token === props.getProperty('OWNER_TOKEN')) return { role: 'owner', member: null, trip: null };
    var sh = sheet_('tokens'), n = sh.getLastRow();
    if (n >= 2) {
      var vals = sh.getRange(2, 1, n - 1, 5).getValues();
      for (var i = 0; i < vals.length; i++) {
        if (vals[i][0] === token && !vals[i][4]) return { role: vals[i][2] || 'viewer', member: vals[i][1] || null, trip: vals[i][3] || null };
      }
    }
    throw new Error('權杖無效或已作廢');
  }
  function need_(who, role) { if (RANK[who.role] < RANK[role]) throw new Error('權限不足'); }
  var SHARED = ['place', 'souvenir', 'source', 'person', 'gather', 'art'];   // 口袋名單、伴手禮、影片文章分析：全家共用（不屬於任何旅程）
  function inScope_(who, doc) { return !who.trip || doc.trip === who.trip || doc.id === who.trip || (!doc.trip && SHARED.indexOf(doc.kind) >= 0); }

  /* ---------- 檔案：把截圖（data URL）存到 Drive，換成 drive:<編號> ---------- */
  function storeImages_(doc) {
    var d = doc.data || {};
    if (!Array.isArray(d.shots)) return false;
    var folder = null;
    d.shots = d.shots.map(function (s, i) {
      var m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(s || '');
      if (!m) return s;
      folder = folder || DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FILES_FOLDER'));
      var f = folder.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], doc.id + '-' + i + '.jpg'));
      f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); // 只有知道連結的人看得到（公開貼文的截圖）
      return 'drive:' + f.getId();
    });
    return !!folder;
  }
  /** 票券圖、記帳的收據：存成私人檔案（不開連結分享），換成 priv:<編號>。只能透過 files.get 拿。
   *  receipts：App 看得懂私人收據才這樣存（0.49.0 起會送 priv）；舊版 App 照舊，不然收據會變成破圖 */
  function storePrivate_(doc, receipts) {
    var d = doc.data || {}, k = privKey_(doc);
    if (!k || (k === 'shots' && !receipts) || !Array.isArray(d[k])) return false;
    var folder = null;
    d[k] = (k === 'files' ? d[k].slice(0, 6) : d[k]).map(function (s, i) {
      var m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(s || '');
      if (!m) return s;
      folder = folder || DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FILES_FOLDER'));
      return 'priv:' + folder.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], doc.id + '-' + i + '.jpg')).getId();
    });
    return !!folder;
  }
  function privKey_(doc) { return { booking: 'files', expense: 'shots', shot: 'files', mine: 'files', coupon: 'files' }[doc.kind] || ''; }

  /* ---------- 離線修改合併：base＝手機改之前看到的版本 ----------
   * 兩邊改不同欄位 → 自動合併；改同一欄位成不同值 → 先留雲端版，另存一筆 conflict 讓使用者選。 */
  var AUTO_FIELDS = ['dwell', 'dwellTry', 'dwellTry2'];   // 背景自動補的欄位，不算衝突
  function same_(a, b) { return stable_(a) === stable_(b); }
  function stable_(x) {
    if (x === undefined || x === null) return 'null';
    if (Array.isArray(x)) return '[' + x.map(stable_).join(',') + ']';
    if (typeof x === 'object') return '{' + Object.keys(x).filter(function (k) { return x[k] !== undefined && x[k] !== null; }).sort().map(function (k) { return JSON.stringify(k) + ':' + stable_(x[k]); }).join(',') + '}';
    return JSON.stringify(x);
  }
  function merge3_(base, mine, theirs) {
    var out = {}, clash = [], keys = {};
    [base, mine, theirs].forEach(function (o) { Object.keys(o || {}).forEach(function (k) { keys[k] = 1; }); });
    Object.keys(keys).forEach(function (k) {
      var b = (base || {})[k], m = (mine || {})[k], t = (theirs || {})[k], v = t;
      if (!same_(m, b) && !same_(m, t)) {
        if (same_(t, b)) v = m;
        else if (AUTO_FIELDS.indexOf(k) >= 0) v = t == null ? m : t;
        else clash.push({ field: k, mine: m === undefined ? null : m, theirs: t === undefined ? null : t });
      }
      if (v !== undefined) out[k] = v;
    });
    return { data: out, clash: clash };
  }
  function mergeDoc_(old, doc) {
    var r = merge3_(doc.base.data, doc.data, old.data), out = JSON.parse(JSON.stringify(old));
    if (!!doc.deleted !== !!old.deleted) {
      var real = function (d) { var c = {}; Object.keys(d || {}).forEach(function (k) { if (AUTO_FIELDS.indexOf(k) < 0) c[k] = d[k]; }); return c; };
      var editedOther = !same_(real(doc.deleted ? old.data : doc.data), real(doc.base.data));
      if (editedOther) return { doc: out, clash: [{ field: '_deleted', mine: !!doc.deleted, theirs: !!old.deleted }].concat(r.clash) };
      out.deleted = true; return { doc: out, clash: [] };      // 只有一邊刪除、另一邊沒改 → 照刪
    }
    out.data = r.data;
    return { doc: out, clash: r.clash };
  }
  function conflictDoc_(old, doc, clash, by) {
    return { id: newId_('cfl'), kind: 'conflict', trip: old.trip || null, owner: by, v: 1, updated: Date.now(), updatedBy: by, deleted: false, schema: 1,
      data: { target: old.id, targetKind: old.kind, name: (old.data || {}).name || '', status: 'open', mineBy: by, theirsBy: old.updatedBy || old.owner || '', theirsAt: old.updated,
        fields: clash.map(function (c) { return JSON.stringify(c).length > 6000 ? { field: c.field, mine: '（內容太長）', theirs: '（內容太長）' } : c; }) } };
  }

  /* ---------- 我的票券（kind='mine'）：文件的 priv＝誰的，只送給本人 ----------
   * 擁有者的主手機沒有成員編號，用親友名單裡的「我」；還沒填名字時先記成 owner，之後照樣認得 */
  function mineKeys_(t, who) {
    if (who.role !== 'owner' && !who.member) return [];
    var own = ''; for (var i = 0; i < t.rows.length && !own; i++) if (t.rows[i][1] === 'person' && !t.rows[i][5] && (JSON.parse(t.rows[i][3]).data || {}).isOwner) own = t.rows[i][0];
    if (who.role === 'owner') return own ? [own, 'owner'] : ['owner'];
    return who.member === own ? [own, 'owner'] : [who.member];
  }
  function isMine_(keys, doc) { return !!doc.priv && keys.indexOf(doc.priv) >= 0; }

  function clean_(doc, who) {
    if (who.role !== 'viewer' || !doc.data || doc.kind === 'mine' || doc.kind === 'coupon') return doc;   // 自己的票券、大家的優惠券：只能看的人也打得開
    var c = JSON.parse(JSON.stringify(doc));
    SENSITIVE.forEach(function (k) { delete c.data[k]; });
    return c;
  }



  /* ---------- 相簿（展示區）讀取 ---------- */
  function displayFolder_() {
    var props = PropertiesService.getScriptProperties(), id = props.getProperty('DISPLAY_FOLDER');
    if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
    var it = DriveApp.getFoldersByName('TRAVEL-HUB 展示區');
    if (!it.hasNext()) throw new Error('Drive 上還沒有「TRAVEL-HUB 展示區」（NAS 第一次整理完、Cloud Sync 上傳後才會有）');
    var f = it.next();
    // 照片要讓 App 直接顯示（lh3 網址），資料夾設成「知道連結的人可以檢視」；資料夾編號不公開，只由後端給成員或有效的分享網址
    try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
    props.setProperty('DISPLAY_FOLDER', f.getId());
    return f;
  }
  function childFolder_(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : null; }
  function readJsonFile_(folder, name) {
    var it = folder.getFilesByName(name);
    return it.hasNext() ? JSON.parse(it.next().getBlob().getDataAsString('UTF-8')) : null;
  }
  /* 相簿名稱一律帶年份（使用者 12/24）：「京阪紅葉旅」→「2026 京阪紅葉旅」。已經有年份的不動 */
  function yearName_(name, start) { name = String(name || ''); var y = String(start || '').slice(0, 4); return /^\d{4}$/.test(y) && !/^(19|20)\d\d/.test(name) ? y + ' ' + name : name; }
  function albumIndex_(n) {
    if (n) { var ni = nasJson_(n, 'index.json'); ni.trips.forEach(function (t) { t.name = yearName_(t.name, t.start); }); return ni; }
    var cache = CacheService.getScriptCache(), c = cache.get('album_index');
    if (c) return JSON.parse(c);
    var idx = readJsonFile_(displayFolder_(), 'index.json') || { trips: [] };
    idx.trips.forEach(function (t) { t.name = yearName_(t.name, t.start); });
    cache.put('album_index', JSON.stringify(idx), 600);
    return idx;
  }
  /* ---------- 照片的 Drive 編號（fid）----------
   * 一趟有上千張，每次重新數一遍要一兩分鐘，手機等不到（12/24 使用者「Load failed」）。
   * 所以：數過的存成私人資料夾的檔案，只數還缺的那幾天；一次最多數 budget 毫秒，沒數完記住位置，下次接著數。 */
  function jsonStore_(name) {
    var id = PropertiesService.getScriptProperties().getProperty('HUB_FOLDER'), hub = null, f = null, d = null;
    if (id) { try { hub = DriveApp.getFolderById(id); var it = hub.getFilesByName(name); if (it.hasNext()) { f = it.next(); d = JSON.parse(f.getBlob().getDataAsString('UTF-8')); } } catch (e) {} }
    d = d || {};
    return { d: d, save: function () { if (!hub) return; try { var t = JSON.stringify(d); if (f) f.setContent(t); else f = hub.createFile(name, t, 'application/json'); } catch (e) {} } };
  }
  function albumStoreName_(folderName) { return 'album-ids ' + folderName + '.json'; }
  function albumStore_(folderName) {
    var f = null, hub = null, id = PropertiesService.getScriptProperties().getProperty('HUB_FOLDER'), d = null;
    if (id) {
      try { hub = DriveApp.getFolderById(id); var it = hub.getFilesByName(albumStoreName_(folderName)); if (it.hasNext()) { f = it.next(); d = JSON.parse(f.getBlob().getDataAsString('UTF-8')); } } catch (e) { d = null; }
    }
    if (!d || !d.ids) d = { v: 1, ids: {}, days: {} };
    return { d: d, save: function () {
      if (!hub) return;
      try { var t = JSON.stringify(d); if (f) f.setContent(t); else f = hub.createFile(albumStoreName_(folderName), t, 'application/json'); } catch (e) {}
    } };
  }
  var ALBUM_BUDGET = 15000, ALBUM_AGAIN = 600000, ALBUM_LATER = 10800000, ALBUM_FULL = 86400000;   // 一次最多數 15 秒；缺照片的每 10 分鐘再看；只缺影片或封面的 3 小時；全部到齊的一天重看一次
  /** 補上還沒有編號的。回 true＝還沒數完，要再呼叫一次 */
  function albumScan_(root, m, st, budget) {
    var t0 = Date.now(), d = st.d, need = {}, pic = {}, days = {}, changed = false, left = function () { return Date.now() - t0 < budget; };
    m.items.forEach(function (x) { [x.file, x.before, x.poster].forEach(function (p) {
      if (!p) return; var k = p.split('/')[0]; days[k] = 1; if (!d.ids[p]) { need[k] = (need[k] || 0) + 1; if (x.kind === 'photo' && p === x.file) pic[k] = 1; }
    }); });
    var due = Object.keys(days).filter(function (k) {
      var s = d.days[k]; if (!s || s.tok) return true;
      return t0 - s.at > (pic[k] ? ALBUM_AGAIN : need[k] ? ALBUM_LATER : ALBUM_FULL);
    }).sort(function (a, b) { return (need[b] || 0) - (need[a] || 0); });
    if (!due.length) return false;
    var miss = due.some(function (k) { return need[k]; }), dirs = null, more = false;
    for (var i = 0; i < due.length; i++) {
      var k = due[i], s = d.days[k] || (d.days[k] = { at: 0 });
      if (!left() || (miss && !need[k] && s.at)) { if (need[k] || s.tok) more = true; continue; }   // 有缺的先補，到齊的下次再重看
      var fs = null, n = 0;
      if (s.tok) { try { fs = DriveApp.continueFileIterator(s.tok); } catch (e) { fs = null; } }
      if (!fs) {
        if (!dirs) { dirs = {}; var it = root.getFolders(); while (it.hasNext()) { var q = it.next(); dirs[q.getName()] = q; } }
        if (!dirs[k]) { s.at = Date.now(); changed = true; continue; }   // 這天的資料夾還沒上傳
        fs = dirs[k].getFiles();
      }
      delete s.tok; changed = true;
      while (fs.hasNext()) {
        var f = fs.next(); d.ids[k + '/' + f.getName()] = f.getId();
        if (++n % 25 === 0 && !left() && fs.getContinuationToken) { s.tok = fs.getContinuationToken(); break; }
      }
      if (s.tok) more = true; else s.at = Date.now();
    }
    if (changed) st.save();
    return more;
  }
  /* ---------- 照片由家裡 NAS 直接給（使用者 12/25 同意；NAS 端：nas/photo-sorter/photo_server.sh）----------
   * 清單檔由後端直接跟 NAS 要；照片網址＝基底＋/大小/到期時間/簽章/路徑。每個檔案各自簽，猜得到檔名也打不開。
   * NAS_IMG＝設定碼（網址#密鑰，只有擁有者能寫、不能讀回）；NAS_IMG_WHO＝all 才給大家，其他時候只有擁有者走 NAS。
   * 新版 App 會帶 nas:1；舊版 App 不認得 NAS 網址，照舊給 Drive。 */
  var NAS_STEP = 172800;   // 網址每 2 天換一次，有效 2～4 天
  function nasImg_(who, a) {
    if (!a || !a.nas) return null;
    var p = PropertiesService.getScriptProperties(), m = /^(https:\/\/[a-z0-9.-]+)#([0-9a-f]{64})$/.exec(p.getProperty('NAS_IMG') || '');
    if (!m || !(p.getProperty('NAS_IMG_WHO') === 'all' || (who && who.role === 'owner'))) return null;
    /* 同一段時間內網址不變，手機存過的不用再抓；外流的網址最多 4 天就失效 */
    return { base: m[1], key: m[2], until: (Math.floor(Date.now() / 1000 / NAS_STEP) + 2) * NAS_STEP };
  }
  function nasRef_(n, folder, file) {
    if (!file) return '';
    var path = folder + '/' + file;
    return 'nas/' + n.until + '/' + md5_(n.until + '/' + path + ' ' + n.key) + '/' + path;
  }
  /** MD5 → base64url。自己算：一趟兩千個檔案，用 Utilities 一個一個算太慢 */
  var MD5_K = null, MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  function md5_(text) {
    var i, u = unescape(encodeURIComponent(text)), n = u.length, w = new Array(((n + 8 >> 6) + 1) * 16);
    if (!MD5_K) { MD5_K = []; for (i = 0; i < 64; i++) MD5_K.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0); }
    for (i = 0; i < w.length; i++) w[i] = 0;
    for (i = 0; i < n; i++) w[i >> 2] |= u.charCodeAt(i) << (i % 4 * 8);
    w[n >> 2] |= 128 << (n % 4 * 8); w[w.length - 2] = n * 8;
    var h = [1732584193, -271733879, -1732584194, 271733878];
    for (var k = 0; k < w.length; k += 16) {
      var a = h[0], b = h[1], c = h[2], d = h[3];
      for (i = 0; i < 64; i++) {
        var q = i >> 4, f = q === 0 ? (b & c) | (~b & d) : q === 1 ? (d & b) | (~d & c) : q === 2 ? b ^ c ^ d : c ^ (b | ~d);
        var g = q === 0 ? i : q === 1 ? (5 * i + 1) % 16 : q === 2 ? (3 * i + 5) % 16 : 7 * i % 16;
        f = (f + a + MD5_K[i] + w[k + g]) | 0; a = d; d = c; c = b; var s = MD5_S[q * 4 + i % 4]; b = (b + (f << s | f >>> (32 - s))) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    }
    var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', y = function (j) { return j < 16 ? h[j >> 2] >>> (j % 4 * 8) & 255 : 0; }, out = '';
    for (i = 0; i < 16; i += 3) { var v = y(i) << 16 | y(i + 1) << 8 | y(i + 2); out += B[v >> 18] + B[v >> 12 & 63] + B[v >> 6 & 63] + B[v & 63]; }
    return out.slice(0, 22);
  }
  /** NAS 上的清單檔（index.json、people.json、旅程/manifest.json）：直接跟 NAS 要，不經過 Drive。
   *  5 分鐘內用快取；NAS 一時連不上就先用 6 小時內的舊清單 */
  function nasJson_(n, path) {
    var cache = CacheService.getScriptCache(), key = 'nasj_' + md5_(n.base + path), head = null, i;
    try { head = JSON.parse(cache.get(key) || 'null'); } catch (e) {}
    var old = function () {
      if (!head) return null;
      var keys = []; for (i = 0; i < head.n; i++) keys.push(key + '_' + head.at + '_' + i);
      var got = cache.getAll(keys), t = '';
      for (i = 0; i < keys.length; i++) { if (got[keys[i]] == null) return null; t += got[keys[i]]; }
      return JSON.parse(t);
    };
    if (head && Date.now() - head.at < 300000) { var o = old(); if (o) return o; }
    var until = Math.floor(Date.now() / 1000) + 300, res = null, txt = '', m = null;
    try {
      res = UrlFetchApp.fetch(n.base + '/j/' + until + '/' + md5_(until + '/' + path + ' ' + n.key) + '/' + path.split('/').map(encodeURIComponent).join('/'), { muteHttpExceptions: true, followRedirects: false });
      if (res.getResponseCode() === 200) { txt = res.getContentText('UTF-8'); m = JSON.parse(txt); }
    } catch (e) {}
    if (!m) { m = old(); if (m) return m; throw new Error('連不到家裡的 NAS，相簿暫時看不到，晚點再試'); }
    var at = Date.now(), chunk = 30000, put = {}, c = Math.ceil(txt.length / chunk);
    for (i = 0; i < c; i++) put[key + '_' + at + '_' + i] = txt.slice(i * chunk, (i + 1) * chunk);
    try { cache.putAll(put, 21600); cache.put(key, JSON.stringify({ at: at, n: c }), 21600); } catch (e) {}
    return m;
  }
  function nasManifest_(folderName, n) {
    var m = nasJson_(n, folderName + '/manifest.json'), fd = folderName;
    m.nas = n.base;
    m.items.forEach(function (x) { x.fid = nasRef_(n, fd, x.file); if (x.before) x.bfid = nasRef_(n, fd, x.before); if (x.poster) x.pfid = nasRef_(n, fd, x.poster); });
    return m;
  }
  /** 封面：每趟挑 3 張，記檔名（簽章每次重簽）。清單檔更新過就重挑 */
  function nasCovers_(t, gen, n, fm) {
    if (t.covers) return t.covers.filter(function (c) { return fm['h:' + t.folder + '|' + c.id] !== 'hide' && !ALBUM_SKIP[c.id]; }).slice(0, 3).map(function (c) { return nasRef_(n, t.folder, c.file); });   // 新版 NAS 直接給候選，不用打開每一趟的清單
    var props = PropertiesService.getScriptProperties(), all = {}, id = t.folder;
    try { all = JSON.parse(props.getProperty('ALBUM_COVERS_NAS') || '{}'); } catch (e) {}
    if (!all[id] || all[id].g !== gen) {
      var m = nasManifest_(id, n), hm = hideMap_(id);
      if (!m) return [];
      var ph = m.items.filter(function (x) { return x.kind === 'photo' && x.file && hm[x.id] !== 'hide' && !(x.hint && hm[x.id] !== 'keep') && !ALBUM_SKIP[x.id]; });
      var pick = ph.length ? [0, 1, 2].map(function (k) { return ph[Math.floor(ph.length * k / 3)]; }) : [];
      all[id] = { g: gen, f: pick.map(function (x) { return x.file; }).filter(function (x, i, l) { return l.indexOf(x) === i; }) };
      props.setProperty('ALBUM_COVERS_NAS', JSON.stringify(all));
    }
    return all[id].f.map(function (f) { return nasRef_(n, id, f); });
  }
  function nasPeople_(n) { try { return (n ? nasJson_(n, 'people.json') : readJsonFile_(displayFolder_(), 'people.json')) || { groups: [] }; } catch (e) { return { groups: [] }; } }
  /** 這次要用哪一種照片來源 */
  function albumRead_(folderName, who, a) { var n = nasImg_(who, a); return n ? nasManifest_(folderName, n) : albumManifest_(folderName); }
  /** 清單檔＋每張照片的 Drive 編號。依清單檔時間快取；m.more＝還沒數完，請再要一次 */
  function albumManifest_(folderName, budget) {
    var cache = CacheService.getScriptCache(), key = 'album_n_' + Utilities.base64EncodeWebSafe(folderName).slice(0, 200);
    var root = childFolder_(displayFolder_(), folderName);
    if (!root) return null;
    var files = root.getFilesByName('manifest.json');
    if (!files.hasNext()) return null;
    var mf = files.next(), stamp = String(mf.getLastUpdated().getTime());
    var parts = Number(cache.get(key + '_n') || 0);
    if (parts && cache.get(key + '_s') === stamp) {
      var got = cache.getAll(Array.apply(null, Array(parts)).map(function (_, i) { return key + '_' + i; })), txt = '';
      for (var i = 0; i < parts; i++) { if (!got[key + '_' + i]) { txt = ''; break; } txt += got[key + '_' + i]; }
      if (txt) return JSON.parse(txt);
    }
    var m = JSON.parse(mf.getBlob().getDataAsString('UTF-8')), st = albumStore_(folderName), busy = 'album_scan_' + key, more = m.items.some(function (x) { return x.kind === 'photo' && x.file && !st.d.ids[x.file]; });
    if (!cache.get(busy)) {   // 兩支手機同時打開時，只讓一支去數
      cache.put(busy, '1', 60);
      /* 照片都到齊、只差影片（要傳好幾天）：不讓人等，每次順便數 6 秒，沒數完下次接著 */
      var lack = m.items.some(function (x) { return x.kind === 'photo' && x.file && !st.d.ids[x.file]; });
      try { more = albumScan_(root, m, st, budget || (lack ? ALBUM_BUDGET : 6000)) && lack; } finally { if (cache.remove) cache.remove(busy); }
    }
    var ids = st.d.ids;
    m.items.forEach(function (x) { if (x.file) x.fid = ids[x.file] || ''; if (x.before && ids[x.before]) x.bfid = ids[x.before]; if (x.poster && ids[x.poster]) x.pfid = ids[x.poster]; });
    var ph = m.items.filter(function (x) { return x.kind === 'photo' && x.fid; });
    if (ph.length) albumCovers_(folderName, [0, 1, 2].map(function (k) { return ph[Math.floor(ph.length * k / 3)].fid; }));
    if (more) { m.more = true; return m; }
    var wait = m.items.some(function (x) { return (x.file && !x.fid) || (x.before && !x.bfid) || (x.poster && !x.pfid); });   // 還在上傳：只記 10 分鐘，傳完很快就看得到
    /* 快取一格上限 100 KB，中文一個字 3 bytes，所以一段 30000 字 */
    var s = JSON.stringify(m), chunk = 30000, put = {}, n = Math.ceil(s.length / chunk);
    for (var j = 0; j < n; j++) put[key + '_' + j] = s.slice(j * chunk, (j + 1) * chunk);
    put[key + '_n'] = String(n); put[key + '_s'] = stamp;
    try { cache.putAll(put, wait ? 600 : 21600); } catch (e) {}
    return m;
  }
  /** 相簿首頁的封面：存在指令碼屬性，不用打開整趟的清單。給 fids＝更新；沒有存過就從每天的資料夾各拿一張 */
  function albumCovers_(folderName, fids) {
    var props = PropertiesService.getScriptProperties(), all = {};
    try { all = JSON.parse(props.getProperty('ALBUM_COVERS') || '{}'); } catch (e) {}
    if (!fids) {
      if (all[folderName]) return all[folderName];
      fids = [];
      try {
        var root = childFolder_(displayFolder_(), folderName), it = root ? root.getFolders() : null;
        while (it && it.hasNext() && fids.length < 3) {
          var fs = it.next().getFiles();
          for (var i = 0; i < 6 && fs.hasNext(); i++) { var f = fs.next(); if (/\.jpg$/i.test(f.getName()) && !/__(before|poster)\.jpg$/i.test(f.getName())) { fids.push(f.getId()); break; } }
        }
      } catch (e) {}
      if (!fids.length) return [];
    }
    fids = fids.filter(function (x, i, l) { return l.indexOf(x) === i; });
    if (JSON.stringify(all[folderName]) !== JSON.stringify(fids)) { all[folderName] = fids; props.setProperty('ALBUM_COVERS', JSON.stringify(all)); }
    return fids;
  }
  function albumAllowed_(who, t) {
    if (who.role === 'owner') return true;
    var ac = access_();
    if (ac.on && me_(ac.fm, who) === 'owner') return true;   // 擁有者自己的其他裝置
    if (ac.on && who.member && ac.fm['a:' + t.folder + '|' + who.member] === 'off') return false;
    if (!who.trip) return !ac.on || (!!who.member && inAlbum_(t.folder, who.member));
    if (t.hubTrip && t.hubTrip === who.trip) return true;
    var tr = readDocs_().rows.filter(function (r) { return r[0] === who.trip; })[0];
    try { var d = JSON.parse(tr[3]).data; return yearName_(d.name, d.start) === yearName_(t.name, t.start); } catch (e) { return false; }
  }
  /** 給前端的清單：還沒上傳到 Drive 的（沒有 fid）先不給；分享網址不給位置 */
  /* 使用者 12/24 說是截圖、不要放相簿的：NAS 隔天整理時會從清單拿掉（trips.json exclude），在那之前先不給 */
  var ALBUM_SKIP = { '3aa7ebed75f7': 1, '88208a01bc9e': 1, 'a6cea986e608': 1 };
  function albumOut_(m, withGps, canShare, who) {
    if (!m) throw new Error('這趟旅程的照片還在整理或上傳中');
    m.items = m.items.filter(function (x) { return !ALBUM_SKIP[x.id]; });
    if (m.trip) m.trip.name = yearName_(m.trip.name, m.trip.start);
    var fm = withGps && m.items.some(function (x) { return x.nf != null; }) ? faceMap_() : null, me = fm ? me_(fm, who) : '';   // 人物只給成員，分享網址沒有
    /* 收起來的：使用者按的優先，其次是程式建議（太短、重複…的影片）。只有可以編輯的成員拿得到（標 hide），其他人和分享網址完全看不到 */
    var hm = hideMap_(m.trip.folder), hid = function (x) { var v = hm[x.id]; return v ? v === 'hide' : !!x.hint; }, see = function (x) { return canShare || !hid(x); };
    var mark = function (o, x) { if (hid(x)) { o.hide = true; if (x.hint && hm[x.id] !== 'hide') o.hint = x.hint; } return o; };
    var items = m.items.filter(function (x) { return x.kind === 'photo' && x.fid && see(x); }).map(function (x) {
      var o = { id: x.id, day: x.day, t: x.t, src: x.src, fid: x.fid, w: x.w, h: x.h, edited: !!x.edited };
      if (x.z) o.z = x.z;                        // 模糊預覽：照片還沒下載完先畫這個
      if (withGps && x.gps) o.gps = x.gps;
      if (m.rt) o.chk = x.chk ? 1 : 0;           // 修圖檢查過沒有
      if (withGps && x.bfid) o.bfid = x.bfid;   // 修圖前：只給成員，分享網址沒有
      if (fm && x.nf != null) { var w = faceWho_(fm, m.trip.folder, x, me); o.nf = x.nf; if (x.nm != null) o.nm = x.nm; if (w.who.length) o.who = w.who; if (w.ask) o.ask = w.ask; }
      return mark(o, x);
    });
    // 影片分開給：舊版 App 只認得 items，不會把影片當照片畫壞。封面和影片都傳好才給
    var videos = m.items.filter(function (x) { return x.kind === 'video' && x.fid && x.pfid && see(x); }).map(function (x) {
      var o = { id: x.id, kind: 'video', day: x.day, t: x.t, src: x.src, fid: x.pfid, vid: x.fid, dur: x.dur, w: x.w, h: x.h };
      if (x.z) o.z = x.z;
      if (withGps && x.gps) o.gps = x.gps;
      return mark(o, x);
    });
    return { nas: m.nas || '', trip: m.trip, days: m.days, items: items, videos: videos, generated: m.generated, more: !!m.more, canDownload: withGps, canShare: !!canShare,
             pending: m.items.filter(function (x) { return x.kind === 'photo' && !x.fid; }).length,
             pendingVideos: m.items.filter(function (x) { return x.kind === 'video' && !(x.fid && x.pfid); }).length };
  }
  /* ---------- 人物：NAS 只知道「第幾組臉」，名字存在這裡的 faces 工作表 ----------
   * key：g12 → 名字（'×'＝不用顯示）；p:資料夾|照片編號 → 改過的名單（JSON） */
  function faceSheet_() {
    var sh = sheet_('faces');
    if (!sh) { sh = ss_().insertSheet('faces'); sh.appendRow(['key', 'value', 'by', 'time']); }
    return sh;
  }
  function faceMap_() {
    var sh = sheet_('faces'), n = sh ? sh.getLastRow() : 0, o = {};
    if (n >= 2) sh.getRange(2, 1, n - 1, 2).getValues().forEach(function (r) { if (r[1] !== '') o[r[0]] = String(r[1]); });
    return o;
  }
  /** 收起來的照片、影片：key h:資料夾|編號 → hide／keep（跟人物放同一張工作表） */
  function hideMap_(folder) {
    var sh = sheet_('faces'), n = sh ? sh.getLastRow() : 0, o = {}, pre = 'h:' + folder + '|';
    if (n >= 2) sh.getRange(2, 1, n - 1, 2).getValues().forEach(function (r) { if (r[1] && String(r[0]).indexOf(pre) === 0) o[String(r[0]).slice(pre.length)] = r[1]; });
    return o;
  }
  function faceSet_(key, value, who) {
    ACC = null; var by = who.role === 'owner' ? 'owner' : who.member && who.member === faceMap_()['me:owner'] ? 'own2' : who.member || who.role;   // 誰改的：相簿權限只認擁有者改的
    var lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      var sh = faceSheet_(), n = sh.getLastRow(), keys = n >= 2 ? sh.getRange(2, 1, n - 1, 1).getValues() : [], row = 0;
      for (var i = 0; i < keys.length; i++) if (keys[i][0] === key) row = i + 2;
      if (row) sh.getRange(row, 2, 1, 3).setValues([[value, by, Date.now()]]);
      else sh.appendRow([key, value, by, Date.now()]);
    } finally { unlock_(lock); }
  }
  function faceName_(s) { return String(s || '').replace(/^[=+\-@'\s]+/, '').trim().slice(0, 20); }   // 開頭的 = 會被試算表當公式
  /* 同一個人，每個人叫的不一樣：我的「媽媽」是太太的「婆婆」（使用者 2026-12-26）。faces 工作表：
   *   g12 → @編號（這組臉是哪個人；舊資料直接寫名字也認得）、×＝不用顯示
   *   i:編號 → {n 第一個人取的名字, by 誰取的, bn 那個人的名字, kin 是不是稱謂}
   *   k:看的人|編號 → 他自己的叫法。沒有就用預設：名字照用；稱謂變成「○○的媽媽」
   *   m:編號 → 親友編號（只有擁有者能設；相簿權限用）、me:owner → 擁有者自己的親友編號
   *   a:資料夾|親友編號 → on／off（擁有者手動開放或不給看） */
  var KIN = /^(我的?)?(大|二|三|小|阿)?(爸爸?|媽媽?|父親|母親|老爸|老媽|公|嬤|媽|祖|爺爺|奶奶|外公|外婆|岳父|岳母|丈人|公公|婆婆|哥哥?|[姊姐][姊姐]?|弟弟?|妹妹?|老公|老婆|先生|太太|兒子|女兒|舅舅?|舅媽|姨媽?|阿姨|叔叔?|嬸嬸?|伯伯?|伯母|姑姑?|姑媽|姑丈|姨丈|嫂嫂?|嫂子|弟妹|弟媳|妹夫|[姊姐]夫|[表堂](哥|姊|姐|弟|妹|嫂)|孫子|孫女|外孫女?|姪子|姪女|外甥女?|乾[爸媽]|寶寶|寶貝)$/;
  function me_(fm, who) { return !who || who.role === 'owner' || (who.member && who.member === fm['me:owner']) ? 'owner' : who.member || 'none'; }
  function ref_(v) { return v.charAt(0) === '@' ? v.slice(1) : 'old:' + v; }
  function label_(fm, me, id) {
    var k = fm['k:' + me + '|' + id]; if (k) return k;
    if (id.indexOf('old:') === 0) return id.slice(4);
    if (me !== 'none' && fm['m:' + id] && fm['m:' + id] === (me === 'owner' ? fm['me:owner'] : me)) return '我';
    var o = {}; try { o = JSON.parse(fm['i:' + id] || '{}'); } catch (e) {}
    return o.kin && o.by !== me ? (o.bn || '別人') + '的' + o.n : o.n || '';
  }
  function people_(fm) { var o = {}; Object.keys(fm).forEach(function (k) { if (k.indexOf('i:') === 0) o[k.slice(2)] = 1; else if (/^g\d+$/.test(k) && fm[k] !== '×') o[ref_(fm[k])] = 1; }); return Object.keys(o); }
  function myName_(who) {
    var d = members_().filter(function (p) { return who.member ? p.id === who.member : p.owner; })[0];
    return d ? faceName_(d.name) : '';
  }
  /** 存我的叫法。這個人是我取的名字 → 家人看到的預設名稱也跟著換（不然改掉取錯的名字後，家人還是看到舊的） */
  function call_(fm, me, id, v, who) {
    faceSet_('k:' + me + '|' + id, v, who);
    var o = null; try { o = JSON.parse(fm['i:' + id] || 'null'); } catch (e) {}
    if (o && v && o.by === me) { var mine = myName_(who), self = v === '我'; faceSet_('i:' + id, JSON.stringify({ n: self ? mine || '我' : v, by: me, bn: mine || o.bn || '', kin: !self && KIN.test(v) ? 1 : 0 }), who); }
  }
  /** 這個人叫「v」的是誰；沒有就新增一個 */
  function person_(fm, me, v, who, fresh) {
    var hit = fresh ? '' : people_(fm).filter(function (id) { return label_(fm, me, id) === v; })[0];
    if (hit) return hit;
    var id = Utilities.getUuid().replace(/-/g, '').slice(0, 12), nm = myName_(who), self = v === '我', o = JSON.stringify({ n: self ? nm || '我' : v, by: me, bn: nm, kin: !self && KIN.test(v) ? 1 : 0 });
    faceSet_('i:' + id, o, who); fm['i:' + id] = o;
    if (self) { faceSet_('k:' + me + '|' + id, v, who); fm['k:' + me + '|' + id] = v; }
    return id;
  }
  /** 一張照片裡有誰（用看的人自己的叫法）：改過的名單優先；沒命名的組只回數量 */
  function faceWho_(fm, folder, x, me) {
    var fix = fm['p:' + folder + '|' + x.id], who = [], ask = 0, add = function (id) { var n = label_(fm, me, id); if (n && who.indexOf(n) < 0) who.push(n); };
    if (fix) { try { JSON.parse(fix).forEach(function (v) { add(ref_(v)); }); return { who: who, ask: 0 }; } catch (e) { who = []; } }
    (x.pp || []).forEach(function (g) { var v = fm[g]; if (!v) ask++; else if (v !== '×') add(ref_(v)); });
    return { who: who, ask: ask };
  }
  /* ---------- 誰看得到哪一本相簿：照片裡有他的才看得到（使用者 2026-12-26），擁有者可以手動開放或不給看 ----------
   * 只認擁有者自己確認過的臉：可以編輯的家人改名字，不會因此看到別本相簿。
   * 擁有者還沒把任何人連到臉之前，照舊規則，免得大家突然都看不到。 */
  var ACC = null;
  function access_() {
    if (ACC) return ACC;
    var sh = sheet_('faces'), n = sh ? sh.getLastRow() : 0, fm = {}, mine = {}, per = {}, on = false;
    if (n >= 2) sh.getRange(2, 1, n - 1, 3).getValues().forEach(function (r) { if (r[1] !== '') { fm[r[0]] = String(r[1]); mine[r[0]] = r[2] === 'owner' || r[2] === 'own2'; } });
    Object.keys(fm).forEach(function (k) { if (k.indexOf('m:') === 0) { on = true; per[k.slice(2)] = fm[k]; } });
    ACC = { fm: fm, on: on, seen: {} };
    if (on) {
      var ni = nasImg_({ role: 'owner' }, { nas: 1 }), pj = ni ? nasJson_(ni, 'people.json') : nasPeople_(null);   // 連不到 NAS 就直接說連不到，不要說成沒有權限
      pj.groups.forEach(function (g) {
        var v = fm[g.id], p = v && v !== '×' && mine[g.id] ? per[ref_(v)] : ''; if (!p) return;
        var f = g.f || {}; if (!g.f) g.samples.forEach(function (s) { f[s.folder] = 2; });
        Object.keys(f).forEach(function (k) { var key = k + '|' + p; ACC.seen[key] = (ACC.seen[key] || 0) + f[k]; });
      });
    }
    return ACC;
  }
  /** 邀請「媽媽」時，擁有者在照片裡剛好有一個人叫「媽媽」→ 直接連起來，她一加入就看得到有她的相簿（使用者 2026-12-30）。
   *  名字要完全一樣而且只有一個；那張臉已經是別人的、或這個人已經連過，就不動。回傳有沒有連 */
  function linkByName_(per, name, who) {
    name = faceName_(name); if (!per || !name) return false;
    var fm = faceMap_(), ids = people_(fm).filter(function (id) { return id.indexOf('old:') !== 0 && label_(fm, 'owner', id) === name; });
    if (ids.length !== 1 || Object.keys(fm).some(function (k) { return k.indexOf('m:') === 0 && fm[k] === per; })) return false;
    var now = fm['m:' + ids[0]]; if (now && members_().some(function (p) { return p.id === now; })) return false;
    faceSet_('m:' + ids[0], per, who); return true;
  }
  /** 用 App 的人：親友名單＋拿過邀請碼的（親友名單還沒同步上來時，也認得邀請碼上的名字） */
  function members_() {
    var o = {}, off = {}, sh = sheet_('tokens'), n = sh.getLastRow();
    if (n >= 2) sh.getRange(2, 1, n - 1, 6).getValues().forEach(function (r) { if (r[1] && !r[4]) o[r[1]] = { id: r[1], name: String(r[5] || ''), owner: false }; });
    readDocs_().rows.forEach(function (r) { if (r[1] !== 'person') return; if (r[5]) { off[r[0]] = 1; return; } var d = JSON.parse(r[3]).data || {}; o[r[0]] = { id: r[0], name: d.name || (o[r[0]] || {}).name || '', owner: !!d.isOwner }; });
    return Object.keys(o).filter(function (k) { return !off[k]; }).map(function (k) { return o[k]; });
  }
  function inAlbum_(folder, per) { var a = access_(), v = a.fm['a:' + folder + '|' + per]; return v ? v === 'on' : (a.seen[folder + '|' + per] || 0) >= 2; }   // 只有一張的可能是認錯
  function shareSheet_() {
    var sh = sheet_('shares');
    if (!sh) { sh = ss_().insertSheet('shares'); sh.appendRow(['id', 'folder', 'exp', 'off', 'note', 'by', 'made']); }
    return sh;
  }

  var UP_COLS = 12, UP_PART = 11200000;   // 一段最多 8 MB（base64 約 1.33 倍）
  function upSheet_() {   // id, by, 名字, 檔名, 大小, 檔案時間, 相簿, 段數, 各段, 狀態, 說明, 時間
    var sh = sheet_('uploads');
    if (!sh) { sh = ss_().insertSheet('uploads'); sh.appendRow(['id', 'by', 'byName', 'name', 'size', 'mtime', 'album', 'n', 'parts', 'status', 'note', 'time']); }
    return sh;
  }
  function upRow_(sh, id) { var n = sh.getLastRow(), v = n >= 2 ? sh.getRange(2, 1, n - 1, 1).getValues() : []; for (var i = 0; i < v.length; i++) if (v[i][0] === id) return i + 2; return 0; }
  function upFolder_() {
    var p = PropertiesService.getScriptProperties(), id = p.getProperty('UP_FOLDER');
    if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed || !f.isTrashed()) return f; } catch (e) {} }
    var n = DriveApp.getFolderById(p.getProperty('HUB_FOLDER')).createFolder('家人上傳暫存（NAS 會自動搬走）'); p.setProperty('UP_FOLDER', n.getId()); return n;
  }
  function hmac_(msg, key) { return Utilities.computeHmacSha256Signature(msg, key).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }

  /* ---------- 外部服務的用量保險：每月（或每天）計數，超過就停 ---------- */
  /** NAS 來的要求：不用權杖，要有照片出口密鑰的簽章，10 分鐘內有效 */
  function nasSigned_(a) {
    var m = /#([0-9a-f]{64})$/.exec(PropertiesService.getScriptProperties().getProperty('NAS_IMG') || '');
    if (!m || Math.abs(Date.now() / 1000 - Number(a.ts)) > 600 || hmac_(a.op + '|' + a.ts + '|' + a.body, m[1]) !== a.sig) throw new Error('簽章不對');
  }
  /** 資料庫備份：哪些工作表要備份。commands 只是執行紀錄，不備份 */
  var DB_SHEETS = ['docs', 'faces', 'shares', 'gather', 'hotels', 'special', 'guides', 'uploads', 'tokens'];
  /** 景點庫在另一份試算表，也一起備份：評分、筆記、狀態只有那裡有 */
  function dbSheet_(n) { return n === '景點' ? SpreadsheetApp.openById(PLACES_SHEET).getSheetByName(n) : DB_SHEETS.indexOf(n) >= 0 ? sheet_(n) : null; }
  /** 行程、票券、記帳用到的圖（drive:、priv:） */
  function dbFiles_() {
    var o = {}; readDocs_().rows.forEach(function (r) { (String(r[3]).match(/"(?:drive|priv):[\w-]{10,}"/g) || []).forEach(function (x) { o[x.slice(1, -1).split(':')[1]] = 1; }); });
    return Object.keys(o);
  }

  var LIMITS = {   // 都低於 Google／SerpApi 的免費額度
    'g.text': { per: 'month', max: 4000 },      // Text Search（Pro 每月免費 5,000）
    'g.details': { per: 'month', max: 800 },    // Place Details 含評論（Enterprise+Atmosphere 每月免費 1,000）
    'g.nearby': { per: 'month', max: 800 },     // Nearby Search 含評分（Enterprise 每月免費 1,000）
    'g.local': { per: 'month', max: 800 },      // Text Search 含評分（Enterprise 每月免費 1,000）：找商店街、名產店
    'g.placename': { per: 'month', max: 2500 }, // Nearby Search 只要名字（Pro 每月免費 5,000）
    'g.photo': { per: 'month', max: 800 },      // 照片（每月免費 1,000）
    'g.route': { per: 'month', max: 4000 },     // Routes（每月免費 5,000 以上）
    'serp': { per: 'day', max: 20 },            // SerpApi 查價（每月 250 次，另有 1,000 次額外的；真的剩幾次看 serpLeft_）
    'ai': { per: 'day', max: 30 },
    'ai.bulk': { per: 'day', max: 150 },        // 景點介紹日翻中（快速模型，一次 8 個，只送維基百科原文）
    'tr': { per: 'day', max: 400 },             // 翻譯（Google 翻譯，免費，只送使用者打的字）
    'dwell': { per: 'day', max: 8 },            // 停留時間（用 SerpApi，從 serp 每天 20 次裡最多撥 8 次）
    'g.basic': { per: 'month', max: 8000 }      // 地點基本資料（日文地址）（Essentials 每月免費 10,000）               // Gemini 免費版影片分析（免費版每天可看 8 小時影片）
  };
  function use_(kind, n) {
    var L = LIMITS[kind], p = PropertiesService.getScriptProperties();
    var d = Utilities.formatDate(new Date(), 'Asia/Taipei', L.per === 'day' ? 'yyyy-MM-dd' : 'yyyy-MM');
    var key = 'use_' + kind + '_' + d, used = Number(p.getProperty(key) || 0);
    if (used + (n || 1) > L.max) throw new Error('本' + (L.per === 'day' ? '日' : '月') + '「' + kind + '」已達安全上限 ' + L.max + ' 次（避免超過免費額度）');
    p.setProperty(key, String(used + (n || 1)));
    return L.max - used - (n || 1);
  }
  function usage_() {
    var p = PropertiesService.getScriptProperties(), out = {};
    Object.keys(LIMITS).forEach(function (k) {
      var L = LIMITS[k], d = Utilities.formatDate(new Date(), 'Asia/Taipei', L.per === 'day' ? 'yyyy-MM-dd' : 'yyyy-MM');
      out[k] = { used: Number(p.getProperty('use_' + k + '_' + d) || 0), max: L.max, per: L.per };
    });
    return out;
  }
  function key_(name) {
    var k = PropertiesService.getScriptProperties().getProperty(name);
    if (!k) throw new Error('後端還沒設定 ' + name);
    return k.trim();
  }

  /* ---------- Google Places (New) / Routes ---------- */
  function gplaces_(path, body, fieldMask, method) {
    var opt = {
      method: method || 'post', muteHttpExceptions: true, contentType: 'application/json',
      headers: { 'X-Goog-Api-Key': key_('GOOGLE_MAPS_KEY'), 'X-Goog-FieldMask': fieldMask }
    };
    if (body) opt.payload = JSON.stringify(body);
    var res = UrlFetchApp.fetch('https://places.googleapis.com/v1/' + path, opt);
    var j = JSON.parse(res.getContentText() || '{}');
    if (res.getResponseCode() !== 200) throw new Error('Google 地點服務錯誤：' + ((j.error && j.error.message) || res.getResponseCode()));
    return j;
  }
  /** Google 地圖網址裡的店名、座標；list＝整份清單 */
  function mapLink_(u) {
    var o = { name: '', lat: null, lng: null, list: false }, dec = function (x) { try { return decodeURIComponent(String(x).replace(/\+/g, ' ')).trim(); } catch (e) { return ''; } }, m, c;
    if ((m = /[?&](?:continue|link)=([^&#]+)/.exec(u)) && /google|goo\.gl/.test(dec(m[1]))) return mapLink_(dec(m[1]));
    if (/\/maps\/(placelists|@\/data=)|\/local\/userlists/.test(u)) { o.list = true; return o; }
    if ((m = /\/maps\/place\/([^\/?#]+)/.exec(u)) || (m = /\/maps\/search\/([^\/?#]+)/.exec(u))) o.name = dec(m[1]);
    else if ((m = /[?&](?:q|query)=([^&#]+)/.exec(u))) o.name = dec(m[1]);
    if ((c = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(u) || /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(u))) { o.lat = Number(c[1]); o.lng = Number(c[2]); }
    if ((c = /^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/.exec(o.name))) { o.name = ''; o.lat = Number(c[1]); o.lng = Number(c[2]); }
    return o;
  }
  function hm_(t) { return t ? ('0' + (t.hour || 0)).slice(-2) + ':' + ('0' + (t.minute || 0)).slice(-2) : ''; }
  function slimPlace_(x) {
    return {
      gid: x.id, name: (x.displayName || {}).text || '', rating: x.rating || null, count: x.userRatingCount || 0,
      type: (x.primaryTypeDisplayName || {}).text || '', price: x.priceLevel || '', status: x.businessStatus || '',
      lat: x.location ? x.location.latitude : null, lng: x.location ? x.location.longitude : null,
      openNow: x.currentOpeningHours ? x.currentOpeningHours.openNow : null,
      hours: x.regularOpeningHours ? x.regularOpeningHours.weekdayDescriptions || [] : [],
      periods: x.regularOpeningHours ? (x.regularOpeningHours.periods || []).map(function (p) { return { d: (p.open || {}).day, o: hm_(p.open), c: hm_(p.close) }; }) : null,
      maps: x.googleMapsUri || '', web: x.websiteUri || '',
      summary: x.editorialSummary ? x.editorialSummary.text : '',
      reviews: (x.reviews || []).slice(0, 5).map(function (r) {
        return { rating: r.rating, text: (r.text || r.originalText || {}).text || '', when: r.relativePublishTimeDescription || '',
          author: (r.authorAttribution || {}).displayName || '', authorUri: (r.authorAttribution || {}).uri || '' };
      })
    };
  }

  /* ---------- SerpApi（確認機票價格） ---------- */
  /** SerpApi 這個月還剩幾次（查額度本身免費）。跟機票雷達共用，只看 App 自己的次數不準 */
  function serpLeft_(fresh) {
    var c = CacheService.getScriptCache(), h = fresh ? null : c.get('serp_left'); if (h !== null && h !== undefined) return Number(h);
    var r = UrlFetchApp.fetch('https://serpapi.com/account.json?api_key=' + encodeURIComponent(key_('SERPAPI_KEY')), { muteHttpExceptions: true }), j = {};
    try { j = JSON.parse(r.getContentText() || '{}'); } catch (e) {}
    if (r.getResponseCode() !== 200 || j.error) return null;
    var n = typeof j.total_searches_left === 'number' ? j.total_searches_left : typeof j.plan_searches_left === 'number' ? j.plan_searches_left : null; if (n === null) return null; c.put('serp_left', String(n), 600); return n;
  }
  /** 每週自動掃描要先保留的次數：開著就留下一次的份量 */
  function serpKeep_() { try { var f = fareSet_(); return f.weekly ? fareRoutes_().filter(function (x) { return x.on; }).length : 0; } catch (e) { return 0; } }
  function serp_(params) {
    var left = serpLeft_(), keep = left === null ? 0 : serpKeep_();
    if (left !== null && left <= keep) throw new Error(left <= 0 ? '這個月的查價次數用完了' : '這個月只剩 ' + left + ' 次，先留給每週自動掃描（關掉小旅行追蹤就可以用）');
    use_('serp'); if (left !== null) CacheService.getScriptCache().put('serp_left', String(left - 1), 600);
    params.api_key = key_('SERPAPI_KEY');
    var q = Object.keys(params).filter(function (k) { return params[k] !== undefined && params[k] !== ''; }).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    var res = UrlFetchApp.fetch('https://serpapi.com/search.json?' + q, { muteHttpExceptions: true });
    var j = JSON.parse(res.getContentText() || '{}');
    if (res.getResponseCode() !== 200 || j.error) throw new Error(j.error || ('HTTP ' + res.getResponseCode()));
    return j;
  }
  function flightOpt_(o, adults) {
    return {
      segs: (o.flights || []).map(function (f) {
        return { airline: f.airline || '', no: f.flight_number || '', from: (f.departure_airport || {}).id || '', dep: (f.departure_airport || {}).time || '',
          to: (f.arrival_airport || {}).id || '', arr: (f.arrival_airport || {}).time || '', dur: f.duration || 0 };
      }),
      price: o.price || null, pp: o.price ? Math.round(o.price / adults) : null, dur: o.total_duration || 0,
      dt: o.departure_token || '', bt: o.booking_token || '',
      lay: (o.layovers || []).map(function (l) { return { id: l.id || '', name: l.name || '', dur: l.duration || 0, overnight: !!l.overnight }; })
    };
  }
  /* ---------- 飯店（使用者 2026-12-28）：各國都能查、候選清單、房價紀錄 ----------
   * 價格來自 SerpApi 的 Google 飯店。hotels 工作表：trip | key（入住|退房|城市）| at | 查到的候選 JSON | 價格紀錄 JSON {名稱:[[日期,每晚,總價]]} | 自動追蹤的條件 JSON */
  function km_(a1, b1, a2, b2) { var R = 6371, d1 = (a2 - a1) * Math.PI / 180, d2 = (b2 - b1) * Math.PI / 180;
    var x = Math.sin(d1 / 2) * Math.sin(d1 / 2) + Math.cos(a1 * Math.PI / 180) * Math.cos(a2 * Math.PI / 180) * Math.sin(d2 / 2) * Math.sin(d2 / 2); return 2 * R * Math.asin(Math.sqrt(x)); }
  function gaAt_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Taipei', 'yyyy-MM-dd HH:mm') : String(v || '').replace(/^'/, ''); }
  /** 中心附近的車站。big＝大車站（長途車、好轉車），其他是地鐵、路面電車 */
  function hoStations_(lat, lng) {
    var cache = CacheService.getScriptCache(), sk = 'st2_' + lat.toFixed(3) + '_' + lng.toFixed(3), hit = cache.get(sk); if (hit) return JSON.parse(hit);
    var ask = function (types, rank, r) { use_('g.nearby'); return (gplaces_('places:searchNearby', { includedTypes: types, maxResultCount: 20, rankPreference: rank, languageCode: 'zh-TW',
      locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: r } } }, 'places.displayName,places.location,places.primaryType,places.types').places || []).filter(function (x) { return x.location; }); };
    var all = ask(['subway_station', 'train_station', 'light_rail_station', 'transit_station'], 'DISTANCE', 3000), top = []; try { top = ask(['train_station'], 'POPULARITY', 6000); } catch (e) {}
    var o = function (x, big) { return { name: (x.displayName || {}).text || '', lat: x.location.latitude, lng: x.location.longitude, big: big }; }, out = [], seen = {};
    top.slice(0, 3).map(function (x) { return o(x, 1); }).concat(all.filter(function (x) { return !/bus/.test(x.primaryType || '') && !/バス|巴士|Bus /i.test((x.displayName || {}).text || ''); }).map(function (x) { return o(x, 0); }))
      .forEach(function (x) { if (x.name && !seen[x.name]) { seen[x.name] = 1; out.push(x); } });
    cache.put(sk, JSON.stringify(out), 21600); return out;
  }
  function hoNear_(L, lat, lng, big) { var b = null; L.forEach(function (s) { if (big && !s.big) return; var d = km_(lat, lng, s.lat, s.lng); if (!b || d < b.km) b = { name: s.name, km: Math.round(d * 100) / 100 }; }); return b; }
  /** 依序試幾種問法，有合理的結果就停。查無結果、或抓到別的同名城市（離中心太遠）才試下一種 */
  function hoAsk_(params, words, ok) {
    var cache = CacheService.getScriptCache(), last = null, n = 0, log = [];
    for (var i = 0; i < words.length; i++) {
      var p = Object.assign({}, params, { q: words[i][0], hl: words[i][1] }), hk = 'ho5_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(p))), hit = cache.get(hk), r;
      if (hit) r = JSON.parse(hit);
      else { var why = ''; try { n++; r = serp_(p); } catch (e) { if (!/any results/i.test(e.message)) throw e; r = {}; why = '（Google 沒結果）'; }
        if (!why && !r.properties) why = '（' + Object.keys(r).join() + '）';
        r = { properties: (r.properties || (r.name && r.gps_coordinates ? [r] : [])).map(hoSlim_), next: (r.serpapi_pagination || {}).next_page_token || '', why: why };
        try { cache.put(hk, JSON.stringify(r), r.properties.length ? 21600 : 900); } catch (e) {} }
      log.push(words[i][0] + '：' + r.properties.length + (r.why || '')); if (r.properties.some(ok)) return { r: r, q: words[i][0], cached: n === 0, used: n, log: log }; last = r;
    }
    return { r: last || { properties: [] }, q: '', cached: n === 0, used: n, log: log };
  }
  function hoSlim_(h) { return { name: h.name, type: h.type, gps_coordinates: h.gps_coordinates, rate_per_night: h.rate_per_night, total_rate: h.total_rate, extracted_hotel_class: h.extracted_hotel_class, overall_rating: h.overall_rating, reviews: h.reviews, location_rating: h.location_rating,
    amenities: h.amenities, essential_info: h.essential_info, images: (h.images || []).slice(0, 1), link: h.link, property_token: h.property_token, check_in_time: h.check_in_time, check_out_time: h.check_out_time, prices: (h.prices || []).slice(0, 4).map(function (p) { return { source: p.source }; }), free_cancellation: h.free_cancellation, description: String(h.description || '').slice(0, 160) }; }
  /** 城市的英文名稱 [Takamatsu, Takamatsu Kagawa Japan]。問的字和語言要一致：12/28 實測，英文介面配中文城市名，高松、維也納、紐約都查不到 */
  function hoCity_(city, country, lat, lng) {
    var c = CacheService.getScriptCache(), k = 'hc2_' + Utilities.base64EncodeWebSafe(city + '|' + country + '|' + lat.toFixed(1) + lng.toFixed(1)).slice(0, 200), hit = c.get(k); if (hit !== null && hit !== undefined) return hit;
    var out = ''; try { use_('g.text'); var j = gplaces_('places:searchText', { textQuery: [country, city].filter(Boolean).join(' '), languageCode: 'en', maxResultCount: 5, locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 40000 } } }, 'places.formattedAddress,places.displayName,places.location,places.types');
      var x = (j.places || []).filter(function (p) { return p.location && km_(lat, lng, p.location.latitude, p.location.longitude) < 60 && /locality|administrative_area|sublocality/.test((p.types || []).join(' ')); })[0];
if (x) { var nm = String((x.displayName || {}).text || '').trim(), ad = String(x.formattedAddress || '').replace(/\d{3,}(-\d+)?/g, '').split(',').map(function (y) { return y.trim(); }).filter(function (y) { return y && y !== nm; }); out = /[a-z]/i.test(nm) ? JSON.stringify([nm, [nm].concat(ad.slice(0, 2)).join(' ')]) : ''; } } catch (e) {}
    c.put(k, out, 21600); return out;
  }
  function hoSearch_(a) {
    var lat = Number(a.lat), lng = Number(a.lng);
    if (a.lat == null || !isFinite(lat) || !isFinite(lng)) throw new Error('沒有中心位置');
    if (!/^\d{4}-\d\d-\d\d$/.test(a.ci || '') || !/^\d{4}-\d\d-\d\d$/.test(a.co || '') || a.co <= a.ci) throw new Error('旅程還沒有日期（要入住、退房日期才查得到價格）');
    if (a.ci < today_()) throw new Error('入住日已經過了，查不到價格');
    var stations = []; try { stations = hoStations_(lat, lng); } catch (e) {}   // 車站查不到也照樣找飯店
    var big = hoNear_(stations, lat, lng, true), city = String(a.city || '').split(/[、,・]/)[0].trim(), label = a.label || (stations[0] ? stations[0].name : '');
    var adults = Math.max(1, Math.min(20, Number(a.adults) || 2)), kids = Math.max(0, Math.min(10, Number(a.children) || 0));
    var params = { engine: 'google_hotels', check_in_date: a.ci, check_out_date: a.co, adults: adults, children: kids || undefined, currency: 'TWD', gl: 'tw', hl: 'en' };
    if (kids) params.children_ages = Array(kids).fill(8).join(',');
    if (a.rentals) params.vacation_rentals = 'true';
    if (a.sort) params.sort_by = a.sort;
    if (Number(a.pmax) > 0) params.max_price = Math.round(Number(a.pmax)); if (Number(a.pmin) > 0) params.min_price = Math.round(Number(a.pmin));
    if (Number(a.rating) >= 3.5) params.rating = Number(a.rating) >= 4.5 ? 9 : Number(a.rating) >= 4 ? 8 : 7;
    if (!a.rentals && Number(a.cls) >= 2) params.hotel_class = [2, 3, 4, 5].filter(function (n) { return n >= Number(a.cls); }).join(',');
    if (!a.rentals && a.cancel) params.free_cancellation = 'true';
    if (a.page) params.next_page_token = a.page;
    var ec = city ? hoCity_(city, String(a.country || ''), lat, lng) : '', words = [];
    var E2 = ec ? JSON.parse(ec) : [], en = a.rentals ? ' vacation rentals' : ' hotels', zh = a.rentals ? ' 民宿' : ' 飯店'; if (a.q) words.push([String(a.q), 'en']);
    E2.forEach(function (x) { words.push([x + en, 'en']); }); if (city) words.push([city + zh, 'zh-TW'], [[a.country, city].filter(function (x, i, l) { return x && l.indexOf(x) === i; }).join(' ') + zh, 'zh-TW']); else if (label) words.push([label + zh, 'zh-TW']);
    words = words.filter(function (x, i) { return x[0].trim() && words.findIndex(function (y) { return y[0] === x[0]; }) === i; }).slice(0, 4); if (!words.length) throw new Error('沒有城市名稱');
    var near = function (h) { var g = h.gps_coordinates || {}; return g.latitude != null && km_(lat, lng, g.latitude, g.longitude) < 40; }, A = hoAsk_(params, words, near), r = A.r;
    var list = (r.properties || []).filter(near).map(function (h) {
      var g = h.gps_coordinates, hl = g.latitude, hg = g.longitude, ess = h.essential_info || [], sl = 0; ess.forEach(function (e) { var m = String(e).match(/(?:Sleeps|可住|可容納)\s*(\d+)/i); if (m) sl = Number(m[1]); });
      var st = hoNear_(stations, hl, hg), bg = hoNear_(stations, hl, hg, true), wk = function (d) { return Math.max(1, Math.round(d * 1300 / 75)); };
      return { name: h.name || '', type: a.rentals ? 'vacation rental' : h.type || '', lat: hl, lng: hg, km: Math.round(km_(lat, lng, hl, hg) * 100) / 100,
        price: ((h.rate_per_night || {}).extracted_lowest) || null, total: ((h.total_rate || {}).extracted_lowest) || null, net: ((h.total_rate || {}).extracted_before_taxes_fees) || null,
        cls: h.extracted_hotel_class || null, rating: h.overall_rating ? Math.round(h.overall_rating * 10) / 10 : null, reviews: h.reviews || 0, locRating: h.location_rating || null,
        amen: h.amenities || [], ess: ess, sleeps: sl, img: ((h.images || [])[0] || {}).thumbnail || '', link: h.link || '', token: h.property_token || '',
        checkin: h.check_in_time || '', checkout: h.check_out_time || '', cancel: !!h.free_cancellation || !!a.cancel, sources: (h.prices || []).map(function (p) { return p.source; }),
        station: st ? { name: st.name, km: st.km, min: wk(st.km), src: 'est' } : null, big: bg ? { name: bg.name, km: bg.km, min: wk(bg.km) } : null, desc: h.description || '' };
    });
    return { label: label, hub: big ? big.name : '', stations: stations.slice(0, 8), hotels: list, next: r.next || '', cached: A.cached, used: A.used, word: A.q, tried: A.log, usage: usage_().serp };
  }
  function hoDetail_(a) {
    if (!a.token) throw new Error('這家沒有編號，查不到詳情'); if (!a.ci || !a.co) throw new Error('沒有入住日期');
    var adults = Math.max(1, Number(a.adults) || 2), kids = Math.max(0, Number(a.children) || 0), p = { engine: 'google_hotels', q: a.name || 'hotel', property_token: a.token, check_in_date: a.ci, check_out_date: a.co, adults: adults, children: kids || undefined, currency: 'TWD', gl: 'tw', hl: 'zh-TW' };
    if (kids) p.children_ages = Array(kids).fill(8).join(',');
    var cache = CacheService.getScriptCache(), k = 'hd_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(p))), hit = cache.get(k); if (hit) return Object.assign(JSON.parse(hit), { cached: true });
    var j = serp_(p), seen = {}, offers = [];
    (j.featured_prices || []).concat(j.prices || []).forEach(function (x) {
      var tot = ((x.total_rate || {}).extracted_lowest) || null, one = ((x.rate_per_night || {}).extracted_lowest) || null; if (!x.source || (!tot && !one)) return;
      var rooms = (x.rooms || []).slice(0, 6).map(function (r) { return { n: String(r.name || '').slice(0, 60), g: r.num_guests || null, t: ((r.total_rate || {}).extracted_lowest) || null, p: ((r.rate_per_night || {}).extracted_lowest) || null, b: String(((r.rates || [])[0] || {}).beds || '').slice(0, 40) }; });
      if (seen[x.source]) { if (rooms.length && !seen[x.source].rooms.length) seen[x.source].rooms = rooms; return; }
      seen[x.source] = { s: x.source, url: /^https:\/\//.test(x.link || '') ? x.link : '', off: !!x.official, one: one, tot: tot, net: ((x.total_rate || {}).extracted_before_taxes_fees) || null, free: x.free_cancellation ? String(x.free_cancellation_until_date || '可免費取消') : '', rooms: rooms }; offers.push(seen[x.source]);
    });
    offers.sort(function (x, y) { return (x.tot || x.one * 99) - (y.tot || y.one * 99); });
    var T = j.typical_price_range || {}, am = []; (((j.amenities_detailed || {}).groups) || []).forEach(function (g) { (g.list || []).forEach(function (x) { if (x.available !== false && x.title) am.push(x.title); }); });
    var out = { at: today_(), offers: offers.slice(0, 8), typ: T.extracted_lowest ? [T.extracted_lowest, T.extracted_highest] : null, amen: am.slice(0, 40), addr: j.address || '', phone: j.phone || '', checkin: j.check_in_time || '', checkout: j.check_out_time || '',
      stars: (j.ratings || []).map(function (x) { return [x.stars, x.count]; }), bad: (j.reviews_breakdown || []).filter(function (x) { return x.negative >= 3; }).sort(function (x, y) { return y.negative / y.total_mentioned - x.negative / x.total_mentioned; }).slice(0, 4).map(function (x) { return { n: x.description || x.name, bad: x.negative, all: x.total_mentioned }; }) };
    out.offers.forEach(function (x) { if (x.url.length > 1800) x.url = ''; }); try { cache.put(k, JSON.stringify(out), 21600); } catch (e) {} return out;
  }
  function hoSheet_() { var sh = sheet_('hotels'); if (!sh) { sh = ss_().insertSheet('hotels'); sh.appendRow(['trip', 'key', 'at', 'json', 'hist', 'auto']); } return sh; }
  function hoRows_(sh) { var n = sh.getLastRow(); return n < 2 ? [] : sh.getRange(2, 1, n - 1, 6).getValues(); }
  function hoTrip_(who, id) { var t = readDocs_(), i = t.index[id]; if (i === undefined) throw new Error('旅程還沒同步到雲端，請先按「立即同步」'); var d = JSON.parse(t.rows[i][3]); if (d.kind !== 'trip' || d.deleted || !inScope_(who, d)) throw new Error('找不到這趟旅程'); return d; }
  /** 查一段住宿、跟上次的價格合併、存起來。兩種都要（飯店＋公寓）時各查 1 次 */
  function hoRun_(trip, key, q) {
    var kinds = q.kind === 'both' ? [false, true] : [q.kind === 'apart'], got = null, err = '';
    kinds.forEach(function (rent) { try { var r = hoSearch_(Object.assign({}, q, { rentals: rent })); if (!got) got = r; else { got.hotels = got.hotels.concat(r.hotels.filter(function (h) { return !got.hotels.some(function (x) { return x.name === h.name; }); })); got.used += r.used; got.tried = got.tried.concat(r.tried); got.cached = got.cached && r.cached; } } catch (e) { err = String(e.message || e); } });
    if (!got) throw new Error(err || '查詢失敗'); var sh = hoSheet_(), rows = hoRows_(sh), i = -1; rows.forEach(function (r, k) { if (r[0] === trip && r[1] === key) i = k; });
    var hist = i >= 0 ? JSON.parse(rows[i][4] || '{}') : {}, old = i >= 0 ? (JSON.parse(rows[i][3] || '{}').hotels || []) : [], t = today_();
    if (!got.hotels.length) return Object.assign(got, { hist: hist, at: '' });   // 這次沒結果就不蓋掉上次的
    got.hotels.forEach(function (h) { var o = old.filter(function (x) { return x.name === h.name; })[0]; if (o && o.d) h.d = o.d; if (h.price) hist[h.name] = (hist[h.name] || []).filter(function (x) { return x[0] !== t; }).concat([[t, h.price, h.total]]).slice(-30); });
    (q.keep || []).forEach(function (n) { if (!got.hotels.some(function (h) { return h.name === n; })) { var o = old.filter(function (x) { return x.name === n; })[0]; if (o) got.hotels.push(Object.assign({}, o, { gone: 1 })); } });   // 正在用的、收藏的，這次沒出現也留著
    var names = Object.keys(hist); if (names.length > 60) names.sort(function (a, b) { return hist[b].slice(-1)[0][0] < hist[a].slice(-1)[0][0] ? -1 : 1; }).slice(60).forEach(function (n) { delete hist[n]; });
    var L = got.hotels.slice(0, 45), js = JSON.stringify({ hub: got.hub, label: got.label, word: got.word, stations: got.stations, hotels: L, q: q }); while (js.length > 48000 && L.length > 5) { L = L.slice(0, L.length - 5); js = JSON.stringify({ hub: got.hub, label: got.label, word: got.word, stations: got.stations, hotels: L, q: q }); }
    var at = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'), row = [trip, key, "'" + at, js, JSON.stringify(hist), JSON.stringify(q)]; if (i >= 0) sh.getRange(i + 2, 1, 1, 6).setValues([row]); else sh.appendRow(row);
    return Object.assign(got, { hist: hist, at: at });
  }
  /** 自動追蹤：開關打開、旅程有開追蹤、還沒入住的，每 3 天查一次；一次只查一段。剩太少次數就停 */
  var HO_EVERY = 3, HO_KEEP = 10;
  function hoDaily_() {
    var s = fareSet_(); if (!s.hotel) return null; var t = today_(), sh = hoSheet_(), rows = hoRows_(sh), D = readDocs_();
    var next = rows.filter(function (r) {
      var i = D.index[r[0]]; if (i === undefined) return false; var d = JSON.parse(D.rows[i][3]), k = String(r[1]).split('|'); if (d.deleted || !d.data.hotelOn || k[0] <= t) return false;
      var L = (d.data.plan && d.data.plan.bases && d.data.plan.bases.length ? d.data.plan.bases : [Object.assign({ from: 1, to: days_(d.data.start, d.data.end) }, (d.data.plan || {}).base || {})]);
      if (!L.some(function (b) { return hoDay_(d.data.start, b.from) === k[0] && hoDay_(d.data.start, b.to + 1) === k[1] && !(b.h && b.h.paid); })) return false;   // 日期改了、已經付清的不再查
      return days_(gaAt_(r[2]).slice(0, 10), t) >= HO_EVERY;
    })[0]; if (!next) return null;
    var left = serpLeft_(true); if (left === null || left < HO_KEEP) return { hotelSkip: '次數先留著，剩 ' + left };
    var r = hoRun_(next[0], next[1], JSON.parse(next[5] || '{}')); return { hotel: next[1], n: r.hotels.length };
  }
  function hoDay_(start, n) { var d = new Date(start + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n - 1); return d.toISOString().slice(0, 10); }
  /* ---------- 機票：航線清單和開關（跟機票雷達共用「追蹤城市」「設定」兩張工作表） ---------- */
  var FARE_KEYS = { weekly: true, market: true, hotel: false, asked: '', mkOff: [], gapWarn: 10000, gapGo: 20000, ground: 2400, avoid: ['CN', 'ME', 'RU'] }, HOMES = ['KHH', 'TNN', 'TPE'], FARE_MAX = 14;
  function radar_(name) { return SpreadsheetApp.openById(RADAR_SHEET).getSheetByName(name); }
  function fareSet_() { var o = {}, p = PropertiesService.getScriptProperties().getProperty('FARE_SET'); try { o = JSON.parse(p || '{}'); } catch (e) {} Object.keys(FARE_KEYS).forEach(function (k) { if (o[k] === undefined) o[k] = FARE_KEYS[k]; }); return o; }
  /* ---------- 市場行情：每天查一個遠一點的目的地，一次拿到半年的價格，約一個月輪一遍（使用者 2026-12-27：頻率不用高、分佈要廣，好知道什麼價位算便宜） ----------
   * 高雄出發、最多轉 1 次、玩 14 天（澳紐 10 天）。價格日曆不能指定不要在哪裡轉機，只能排除航空公司 → 排除中國、香港、中東（阿聯酋除外，杜拜可以轉）的航空公司 */
  var MK = 'ZRH LAX SYD FRA SFO MEL CDG SEA AKL LHR YVR BNE FCO JFK CHC VIE YYZ AMS HNL PRG MUC BCN MAD MXP LIS BUD ATH CPH ARN HEL KEF EDI'.split(' ');
  var MK_NO = 'CA,MU,CZ,HU,MF,ZH,3U,FM,SC,HO,9C,CX,HX,UO,NX,QR,EY,GF,SV,KU,WY,RJ,SU';
  function mkSheet_() { var s = radar_('市場行情'); if (!s) { s = SpreadsheetApp.openById(RADAR_SHEET).insertSheet('市場行情'); s.appendRow(['日期', '出發', '到達', '玩幾天', '最早出發', '最晚出發', '筆數', '最低', '便宜（25%）', '中間', '偏貴（75%）', '最高', '各月中間價']); } return s; }
  function mkRows_() { var s = radar_('市場行情'), n = s ? s.getLastRow() : 0; return n < 2 ? [] : s.getRange(2, 1, n - 1, 13).getValues().map(function (r) { return { at: gaDate_(r[0]), from: r[1], code: r[2], days: Number(r[3]), a: gaDate_(r[4]), b: gaDate_(r[5]), n: Number(r[6]), min: Number(r[7]), p25: Number(r[8]), mid: Number(r[9]), p75: Number(r[10]), max: Number(r[11]), m: JSON.parse(r[12] || '{}') }; }); }
  /** 今天該查哪一個：開著的國家裡最久沒查的。次數不夠（要先留兩次每週掃描＋30 次給自己查）就不查 */
  function mkDaily_(force) {
    var p = PropertiesService.getScriptProperties(), t = today_(), s = fareSet_(); if (!s.market || (!force && p.getProperty('mk_d') === t)) return null;
    var left = serpLeft_(true); if (left === null || left < serpKeep_() * 2 + 30) { p.setProperty('mk_d', t); return { skip: '次數先留著，剩 ' + left }; }
    var L = mkRows_(), off = s.mkOff || [], last = function (c) { return L.filter(function (x) { return x.code === c; }).reduce(function (m, x) { return x.at > m ? x.at : m; }, ''); };
    var code = MK.filter(function (c) { return off.indexOf(c) < 0; }).map(function (c, i) { return { c: c, i: i, t: last(c) }; }).sort(function (x, y) { return x.t < y.t ? -1 : x.t > y.t ? 1 : x.i - y.i; })[0]; if (!code) return null; code = code.c;
    p.setProperty('mk_d', t); var days = /SYD|MEL|BNE|AKL|CHC|HNL/.test(code) ? 10 : 14, day = function (n) { return Utilities.formatDate(new Date(Date.now() + n * 86400000), 'Asia/Taipei', 'yyyy-MM-dd'); }, late = L.filter(function (x) { return x.code === code; }).length % 2, a = day(late ? 130 : 30), b = day(late ? 315 : 215);   // 輪流看近的半年、遠的半年
    var j; try { j = serp_({ engine: 'google_flights_calendar', departure_id: 'KHH', arrival_id: code, type: 1, date_range_start: a, date_range_end: b, round_trip_days: days, adults: 2, stops: 2, exclude_airlines: MK_NO, currency: 'TWD', hl: 'zh-TW', gl: 'tw' }); } catch (e) { if (!/any results/i.test(e.message)) throw e; j = {}; }
    var l = (j.prices || []).filter(function (x) { return x.price && x.outbound_date; }).map(function (x) { return { d: x.outbound_date, p: Math.round(x.price / 2) }; }), v = l.map(function (x) { return x.p; }).sort(function (x, y) { return x - y; }), q = function (k) { return v.length ? v[Math.floor((v.length - 1) * k)] : 0; }, by = {}, m = {};
    l.forEach(function (x) { (by[x.d.slice(0, 7)] = by[x.d.slice(0, 7)] || []).push(x.p); }); Object.keys(by).forEach(function (k) { var w = by[k].sort(function (x, y) { return x - y; }); m[k] = w[Math.floor(w.length / 2)]; });
    mkSheet_().appendRow(["'" + t, 'KHH', code, days, "'" + a, "'" + b, v.length, q(0), q(0.25), q(0.5), q(0.75), q(1), JSON.stringify(m)]); return { code: code, n: v.length, mid: q(0.5) };
  }
  /** 查詢條件檢查好、轉成 SerpApi 的參數 */
  function fareArgs_(a) {
    var from = [].concat(a.from || 'KHH').filter(function (x) { return HOMES.indexOf(x) >= 0; }), to = String(a.to || '').toUpperCase(), day = /^20\d\d-\d\d-\d\d$/;
    if (!from.length || !/^[A-Z]{3}(,[A-Z]{3}){0,3}$/.test(to)) throw new Error('請選出發地和目的地'); if (!day.test(a.out) || !day.test(a.ret) || a.ret <= a.out || a.out < today_()) throw new Error('日期不對');
    var ban = String(a.ban || '').toUpperCase().split(',').filter(function (x) { return /^[A-Z]{3}$/.test(x); }); if (ban.indexOf('HKG') < 0) ban.unshift('HKG', 'MFM', 'PVG', 'PEK', 'PKX', 'CAN', 'SZX', 'XMN', 'CTU', 'TFU');
    return { engine: 'google_flights', departure_id: from.join(','), arrival_id: to, outbound_date: a.out, return_date: a.ret, type: 1, adults: Math.max(1, Math.min(9, Number(a.adults) || 2)), stops: [1, 2, 3].indexOf(Number(a.stops)) >= 0 ? Number(a.stops) : 2, exclude_conns: ban.filter(function (x) { return to.indexOf(x) < 0; }).join(','), currency: 'TWD', hl: 'zh-TW', gl: 'tw' };
  }
  function fareRoutes_() {
    return radar_('追蹤城市').getDataRange().getValues().slice(1).map(function (r, i) { return { row: i + 2, on: r[0] === true || r[0] === 'TRUE', name: String(r[1] || ''), code: String(r[2] || '').trim().toUpperCase(), note: String(r[3] || ''), days: String(r[4] || '8'), from: String(r[5] || 'KHH').trim().toUpperCase(), dow: String(r[6] || '') }; }).filter(function (x) { return x.code; });
  }


  /* ---------- AI（Gemini 免費版）：YouTube 影片重點 ---------- */
  var VIDEO_PROMPT = [
    '你是旅遊規劃助理。請看這支旅遊影片（或下面的逐字稿），用繁體中文（台灣用語）整理成 JSON，不要輸出其他文字。',
    '格式：{"summary":"3～5 句重點摘要","city":"影片主要城市","country":"國家",',
    '"points":[{"t":"影片時間 mm:ss（逐字稿沒有就空白）","text":"一句重點"}],',
    '"places":[{"name":"店名或景點的中文名稱","local":"當地語言原文名稱（日本就用日文，越精確越好，含分店名）","city":"所在城市或區域",',
    '"type":"餐廳｜咖啡甜點｜景點｜購物｜百貨｜伴手禮｜住宿｜其他 選一","why":"影片推薦的理由，一句話","items":"推薦品項或必點（沒有就空白）",',
    '"tips":"注意事項：排隊、預約、只收現金、公休、季節限定、價格等（沒有就空白）","t":"出現的影片時間 mm:ss"}],',
    '"souvenirs":[{"name":"伴手禮或必買商品","where":"在哪裡買","price":"價格（有提到才寫）","note":"補充"}],',
    '"transport":[{"text":"交通資訊：票券、班次、轉乘、搭車買票方式、交通卡","t":"影片時間"}]}',
    '規則：只列影片裡真的有出現或介紹的地點，不要自己補充；同一家店只列一次；地點名稱要能在 Google 地圖搜尋到。points 最多 12 條，places 最多 25 個。'
  ].join('\n');

  /* 手機把影片拆成畫面＋聲音，再加貼文截圖一起給（使用者 2026-12-28：不要只抓截圖上的，還要影片裡的重點） */
  var MIX_PROMPT = ['','這次給你的不是影片檔，是下面這些材料，請合起來看：',
    '1. [畫面 分:秒]：影片每隔一兩秒的畫面，照時間排。畫面上的字幕、招牌、價目表都要讀。',
    '2. [聲音]：影片的旁白（可能只有音樂，沒有旁白就不要管）。',
    '3. [貼文截圖]：貼文的說明文字，用來確認店名、地名的正確寫法。',
    '重點以影片為主：points、why、items、tips 要寫影片字幕、旁白、畫面裡的具體內容（票價、時間、怎麼玩、必點、交通），附上影片時間；不可以只照抄截圖的清單。',
    '截圖有列、影片也有出現的，合成同一個地點。影片沒有介紹、只有截圖列出的地點也要列，t 留空白，why 只寫截圖寫到的，沒寫就留空白。',
    '手機的狀態列、按鈕、留言、帳號名稱、廣告不要當成內容。每個地點加一欄 "src"：影片、截圖、都有 三選一。'].join('\n');
  function media_(u, kind) { var m = String(u || '').match(/^data:([\w.+-]+\/[\w.+-]+)(?:;[^,;]*)*;base64,([A-Za-z0-9+\/=]+)$/); return m && m[1].indexOf(kind + '/') === 0 ? { inlineData: { mimeType: m[1], data: m[2] } } : null; }
  function mmss_(t) { t = Math.max(0, Math.round(Number(t) || 0)); return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); }

  /* 分析要一兩分鐘，iPhone 約 1 分鐘沒收到回應就會斷線（Load failed），但後端其實會做完。
   * App 帶 _job 編號來：做完的結果先存 30 分鐘，斷線的話用 job.get 拿，不用重新分析（使用者 2026-12-28 高松那支 IG）。 */
  var JOBS = ['video.analyze', 'web.analyze', 'gift.read'];
  function jobKey_(id) { return 'job_' + id; }
  function jobSet_(id, o) {
    var c = CacheService.getScriptCache(), t = JSON.stringify(o), n = Math.ceil(t.length / 30000), put = {};
    for (var i = 0; i < n; i++) put[jobKey_(id) + '_' + i] = t.slice(i * 30000, (i + 1) * 30000);
    c.putAll(put, 1800); c.put(jobKey_(id), String(n), 1800);
  }
  function jobGet_(id) {
    var c = CacheService.getScriptCache(), n = Number(c.get(jobKey_(id)) || 0), t = ''; if (!n) return { state: 'none' };
    for (var i = 0; i < n; i++) { var x = c.get(jobKey_(id) + '_' + i); if (x == null) return { state: 'none' }; t += x; }
    return JSON.parse(t);
  }

  /** opt.fast：捷徑用，iPhone 捷徑大約等 60 秒就放棄 → 先用不「思考」的模型（快很多），失敗再用預設 */
  function gemini_(parts, opt) {
    var key = key_('GEMINI_KEY'), p = PropertiesService.getScriptProperties();
    var models = (p.getProperty('GEMINI_MODEL') || 'gemini-flash-latest,gemini-flash-lite-latest').split(',');
    /* 12/19 實測：flash-lite-latest（3.5 flash lite）約 1 秒；flash-latest（3.8 flash）7～44 秒不穩；2.5 系列已停用 */
    if (opt && opt.fast) models = ['fast:gemini-flash-lite-latest'].concat(models);
    if (opt && opt.only) models = models.slice(0, 1);   // 大量補資料用：快速模型額度用完就停，不要換成很慢的、也不要吃掉大家平常要用的額度
    var last = '', busy = false, tried = [];
    if (!(opt && opt.fast)) models = models.concat(['wait', models[0], 'gemini-flash-lite-latest']);   // 忙線（5xx）才會走到這裡：等一下再試
    if (opt && opt.patient) models = models.concat(['wait:12', models[0], 'gemini-flash-lite-latest', 'wait:25', models[0], 'gemini-flash-lite-latest', 'wait:40', 'gemini-flash-lite-latest', models[0]]);   // 影片、文章分析：App 斷線也拿得到結果，忙線就多等幾次（2026-12-28 高松 IG 就是忙線）
    var began = Date.now();
    for (var i = 0; i < models.length; i++) {
      var wt = /^wait(?::(\d+))?$/.exec(models[i]); if (wt) { if (!busy || Date.now() - began > 200000) break; Utilities.sleep(Number(wt[1] || 6) * 1000); continue; }
      var m = models[i].trim(), fast = /^fast:/.test(m); m = m.replace(/^fast:/, '');
      var gc = { responseMimeType: 'application/json', temperature: 0.2, mediaResolution: 'MEDIA_RESOLUTION_' + ((opt && opt.res) || 'LOW') };
      var res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent', {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key },
        payload: JSON.stringify({ contents: [{ role: 'user', parts: parts }], generationConfig: gc })
      });
      var code = res.getResponseCode(), j = JSON.parse(res.getContentText() || '{}');
      if (code === 200) {
        var txt = (((j.candidates || [])[0] || {}).content || {}).parts || [];
        txt = txt.map(function (x) { return x.text || ''; }).join('');
        try { return { model: m, tried: tried, data: JSON.parse(txt.replace(/^```(json)?|```$/g, '').trim()) }; }
        catch (e) { last = 'AI 回傳的格式不對'; tried.push(m + '：' + last); continue; }
      }
      last = (j.error && j.error.message) || ('HTTP ' + code); if (code >= 500) busy = true; tried.push(m + '：' + code + ' ' + String(last).slice(0, 120));
      if (code !== 404 && code !== 400 && code < 500 && !(fast && code === 429)) break;   // 額度、權限問題不用換模型（快速模型額度用完就換回預設）
    }
    if (busy && /high demand|overloaded|unavailable/i.test(last)) throw new Error('Google 的 AI 現在太忙，試了幾次都沒有回應。請過幾分鐘再按一次');
    throw new Error('AI 分析失敗：' + last);
  }
  function ytId_(url) {
    var m = String(url || '').match(/(?:youtu\.be\/|v=|shorts\/|live\/|embed\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  }
  /** 一次對很多地點做 Google 文字搜尋（同時送出），每個回最多 3 個候選 */
  function matchMany_(list, hint) {
    if (!list.length) return [];
    use_('g.text', list.length);
    var key = key_('GOOGLE_MAPS_KEY');
    var reqs = list.map(function (pl) {
      return { url: 'https://places.googleapis.com/v1/places:searchText', method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.shortFormattedAddress,places.addressComponents,places.location,places.types,places.primaryType,places.primaryTypeDisplayName,places.businessStatus,places.googleMapsUri' },
        payload: JSON.stringify({ textQuery: [pl.local || pl.name, pl.addr || pl.city || hint || ''].join(' ').trim(), languageCode: 'zh-TW', maxResultCount: 3 }) };
    });
    var out = UrlFetchApp.fetchAll(reqs).map(function (r) {
      var j = {}; try { j = JSON.parse(r.getContentText() || '{}'); } catch (e) {}
      return (j.places || []).map(function (x) {
        var ad = addr_(x.addressComponents || []);
        return { gid: x.id, gname: (x.displayName || {}).text || '', addr: x.shortFormattedAddress || x.formattedAddress || '', lat: x.location ? x.location.latitude : null,
          lng: x.location ? x.location.longitude : null, gtype: (x.primaryTypeDisplayName || {}).text || '', kind: kind_(x.primaryType || ''), types: x.types || [],
          country: ad.country, city: ad.city, area: ad.area, status: x.businessStatus || '', maps: x.googleMapsUri || '' };
      });
    });
    return localizeJa_(out, key);
  }

  /* ---------- 景點特色（這裡要做什麼） ---------- */
  var GUIDE_PROMPT = ['下面是幾個景點的維基百科原文。請幫要去玩的台灣旅客，整理每個景點「到現場可以做什麼、看什麼」。只回 JSON：',
    '{"places":[{"i":0,"one":"一句話特色，20 字內","do":[{"t":"看｜玩｜走｜買｜吃","x":"到現場可以做的一件具體的事，繁體中文台灣用語，12～24 字","min":建議分鐘數,"q":"原文裡支持這件事的一小段，一字不改照抄，10～40 字"}]}]}',
    '規則：1. 每個景點 2～5 條，挑最有特色、現在到現場還看得到或做得到的。已經拆除、搬走、停辦、只有特定日期才有的不要。',
    '2. 只用原文寫到的內容，不要用自己知道的補充。原文不夠就少寫，寧可空白。',
    '3. q 一定要跟原文一模一樣，會用程式比對，對不上就會被丟掉。',
    '4. 不要寫票價、營業時間、交通、電話、建築結構數字。x 要具體，例如「看天守三重櫓和石垣」，不要寫「感受歷史氣氛」這種空話。',
    '5. one 和 x 一律用繁體中文，不可以用簡體字。日文的一般名詞要翻成中文（例如「透かし彫り」寫「鏤空雕刻」），只有店名、房間名這種專有名稱可以留日文。',
    '6. 看得到的代表景色、代表小吃優先，冷門細節排後面；景點有名的石階、展望、櫻花、庭園、門前老街，原文有寫就要列。'].join('\n');
  /** 維基百科擋太快（429）或忙線（5xx）：等一下再試；還是不行就記下來，不可以當成「查無資料」存起來 */
  var netFail = false;
  function getJson_(url) {
    for (var i = 0; i < 3; i++) {
      if (i) Utilities.sleep(i * 4000);
      try {
        var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'User-Agent': 'TravelHub/1.0 (personal family use; https://github.com/Yachoung/TRAVEL-HUB)' } }), c = r.getResponseCode();
        if (c === 200) return JSON.parse(r.getContentText());
        if (c !== 429 && c < 500) return {};
      } catch (e) { /* 再試 */ }
    }
    netFail = true; return {};
  }
  /** 每個景點找維基百科條目：有 Wikidata 編號直接對；沒有就用名稱找，名稱要很像、而且離座標 3 公里內才算同一個 */
  function wikiTexts_(list) {
    var ids = list.map(function (x) { return x.wd; }).filter(Boolean), link = {}, idFail = false; netFail = false;
    if (ids.length) { var e = getJson_('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=sitelinks&sitefilter=jawiki%7Czhwiki&ids=' + ids.join('%7C')).entities || {}; ids.forEach(function (q) { link[q] = (e[q] || {}).sitelinks || {}; }); idFail = netFail; }
    list.forEach(function (x) {
      var L = link[x.wd] || {}, t = []; netFail = false;
      ['ja', 'zh'].forEach(function (lg) {
        var api = 'https://' + lg + '.wikipedia.org/w/api.php?format=json&formatversion=2&action=query&', title = (L[lg + 'wiki'] || {}).title;
        if (!title && !x.wd) {
          var nm = lg === 'ja' ? (x.ja || x.name) : x.name;
          var near = function (p) { var c = (p && p.coordinates || [])[0]; return c && x.lat != null && km2_(c.lat, c.lon, Number(x.lat), Number(x.lng)) < 3; };
          var d0 = (((getJson_(api + 'prop=coordinates&redirects=1&titles=' + encodeURIComponent(nm)).query || {}).pages) || [])[0];   // 名稱剛好就是條目（或轉址）
          if (near(d0)) title = d0.title;
          var ps = title ? [] : ((getJson_(api + 'prop=coordinates&generator=search&gsrlimit=5&gsrsearch=' + encodeURIComponent(nm)).query || {}).pages) || [];
          var hit = ps.sort(function (p, q) { return p.index - q.index; }).filter(function (p) { return sim_(p.title, nm) >= 0.9 && near(p); })[0];
          title = title || (hit && hit.title);
        }
        if (!title) return;
        var p = (((getJson_(api + 'prop=extracts&explaintext=1&redirects=1&titles=' + encodeURIComponent(title)).query || {}).pages) || [])[0];
        if (!p || !p.extract) return;
        var tx = p.extract.replace(/\n==+ *(脚注|注釈|出典|参考文献|関連項目|外部リンク|關聯條目|參考文獻|參考資料|外部連結|参见|參見|注释)[\s\S]*$/, '');
        t.push(tx.slice(0, lg === 'ja' ? 10000 : 3500));
        (x.src = x.src || []).push({ name: '維基百科' + (lg === 'ja' ? '（日文）' : ''), url: 'https://' + lg + '.wikipedia.org/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_')) });
      });
      x.text = t.join('\n'); x.busy = netFail || (idFail && !!x.wd);
    });
  }
  function km2_(a, b, c, d) { var r = Math.PI / 180, y = Math.pow(Math.sin((c - a) * r / 2), 2) + Math.cos(a * r) * Math.cos(c * r) * Math.pow(Math.sin((d - b) * r / 2), 2); return 12742 * Math.asin(Math.sqrt(y)); }
  var sq_ = function (x) { return String(x || '').replace(/[\s\u3000「」『』、。，,.()（）]/g, ''); };
  /** AI 偶爾會回簡體 → 轉成繁體（只收一對一、不會轉錯的常用字） */
  var S2T = ['连结构费体验铠门见参观览乐内国纪馆边东车长书园风兰亚产业丽农从众优传会伤伦伟华单卖卢卫历厅压县双变号叶听员响团围图圆圣场坏块坚坛坟壮声处备复头夹奖妇娱学宁宝实审宽宾对寻导寿将尔层岁岛岭岗币师带帮广庄庆库应庙废开异张弹强归录彻忆态怀战户护报拥择挂换据损摄摆摇数断无旧时显晓术机杂权条来杨极枪树样桥梦检楼欢残毁气汇沟泽洁浅测济浓涛润涨渐渔湾湿温满滨滩灯灵点炼热烟焕爱牵状独狮猪环现电画畅疗盐监盖盘矿码础确礼祸离种积称稳窝竞笔签简类紧红约级线组细织终绍经绘给络绝统继绩绿续维综缘缩网罗罚习职联脑脸舰艺节苏荐荣药莲获萤营萧蓝虾虽补装规视觉触计订认让训议记讲许论设访证评识诉词译试诗诚话询该详语误说请诸读课谁调谈谢谱贝贡财责败货质购贯贴贵贺资赏赐赖赛赞赵跃践踪轨转轮软轻载较辅辆辉输辞达迁过运还这进远违迟适选递逻遗邮邻郑酱释针钟钢钱铁铜银铺链销锁锅锋锦键镇镜闭问闲间闻阁阅队阳阴阵阶际陆陈险随隐难雾静韩页顶项顺须顾预领频颗题颜额飞饭饮饰饱饼驾驶骑鱼鲜鲤鲷鸟鸡鸣鸭鸽鹤鹰麦黄齐齿龙龟', '連結構費體驗鎧門見參觀覽樂內國紀館邊東車長書園風蘭亞產業麗農從眾優傳會傷倫偉華單賣盧衛歷廳壓縣雙變號葉聽員響團圍圖圓聖場壞塊堅壇墳壯聲處備復頭夾獎婦娛學寧寶實審寬賓對尋導壽將爾層歲島嶺崗幣師帶幫廣莊慶庫應廟廢開異張彈強歸錄徹憶態懷戰戶護報擁擇掛換據損攝擺搖數斷無舊時顯曉術機雜權條來楊極槍樹樣橋夢檢樓歡殘毀氣匯溝澤潔淺測濟濃濤潤漲漸漁灣濕溫滿濱灘燈靈點煉熱煙煥愛牽狀獨獅豬環現電畫暢療鹽監蓋盤礦碼礎確禮禍離種積稱穩窩競筆簽簡類緊紅約級線組細織終紹經繪給絡絕統繼績綠續維綜緣縮網羅罰習職聯腦臉艦藝節蘇薦榮藥蓮獲螢營蕭藍蝦雖補裝規視覺觸計訂認讓訓議記講許論設訪證評識訴詞譯試詩誠話詢該詳語誤說請諸讀課誰調談謝譜貝貢財責敗貨質購貫貼貴賀資賞賜賴賽贊趙躍踐蹤軌轉輪軟輕載較輔輛輝輸辭達遷過運還這進遠違遲適選遞邏遺郵鄰鄭醬釋針鐘鋼錢鐵銅銀鋪鏈銷鎖鍋鋒錦鍵鎮鏡閉問閒間聞閣閱隊陽陰陣階際陸陳險隨隱難霧靜韓頁頂項順須顧預領頻顆題顏額飛飯飲飾飽餅駕駛騎魚鮮鯉鯛鳥雞鳴鴨鴿鶴鷹麥黃齊齒龍龜'];
  function trad_(x) { return String(x || '').split('').map(function (c) { var i = S2T[0].indexOf(c); return i < 0 ? c : S2T[1].charAt(i); }).join(''); }
  /** AI 的答案逐條檢查：原文要真的有、不能有會變的資料、不重複 */
  function guideOf_(x) {
    var body = sq_(x.text), p = x.ans || {}, seen = {};
    var list = (p.do || []).filter(function (d) {
      var q = sq_(d.q), t = d.x = trad_(d.x).trim();
      if (q.length < 6 || body.indexOf(q) < 0 || t.length < 4 || t.length > 40 || seen[t]) return false;
      if (/[0-9０-９,]+ *(日圓|円|元)|\d{1,2}:\d{2}|營業|票價|門票|公休|免費/.test(t)) return false;
      return (seen[t] = true);
    }).slice(0, 5).map(function (d) { var m = Math.round(Number(d.min) / 5) * 5; return { t: ['看', '玩', '走', '買', '吃'].indexOf(d.t) >= 0 ? d.t : '看', x: String(d.x).trim(), min: m >= 5 && m <= 120 ? m : 15 }; });
    return { do: list, one: list.length ? trad_(p.one).slice(0, 30) : '', src: list.length ? x.src || [] : [], at: Date.now(), v: 2 };
  }

  /* ---------- 景點庫：不是景點的不要出現（車站、基地、公司、行政區、事故…）。只擋顯示，試算表不刪 ---------- */
  var SPOT_YES = /寺|神社|神宮|宗座|教堂|廟|庙|清真|修道院|大教堂|祠|靈場|式內社|城堡|御城|平山城|山城|堡$|堡、|宮殿|宮$|皇宮|遺跡|遗址|遺址|古墳|貝塚|古民家|異人館|武家|歷史建築|历史|歷史街|街區|老街|歷史保護|世界遺產|文化財|紀念碑|紀念建築|紀念館|巨像|雕像|博物館|博物馆|美術館|畫廊|科學館|科学|展覽館|水族館|動物園|動物园|植物園|药材园|樂園|乐园|主題公園|公園|公园|庭園|庭园|花園|廣場|步道|瀑布|湖|溫泉|海灘|海滩|沙灘|海岬|岬|海灣|島|山、|山$|火山|峽谷|峡谷|溪谷|洞穴|鐘乳|森林|濕地|沙丘|運河|灯塔|燈塔|觀景|觀光|观光|展望|市場|市集|夜市|商場|mall|Mall|購物|商店街|百貨|時裝大樓|纜車|摩天輪|滑雪|梯田|酒廠|酒造|釀酒|啤酒|陶|劇場|剧场|歌劇|懸索橋|悬索桥|吊橋|石橋|拱橋|門$|城門|鐘樓|塔$|塔、|街$|溶洞|自然保護|國家公園|水壩|大壩|天然紀念物|渓谷|高原|草原/;
  var SPOT_NO = /超級電腦|語言|方言|殖民地|聯邦制|一院制|兩院制|內閣|外交部|國防部|司法部|司法機關|財政部|內政部|勞動部|勞工部|教育部|环境部|環境部|資訊部|通訊部|公共安全部|外局|委員|行政機關|执行部门|新加坡部門|稅關|影展|电影节|即賣會|貿易展|贸易展|半島|半岛|地理區劃|geography|mukim|的郡|^郡|繪卷|畫作|鐵劍|加农炮|火砲|王冠|珠寶|典禮|慶典|例大祭|遊行|抗議|危機|歷史、|品牌|連鎖|報紙|工會|商會|宗教團體|奉獻生活|時區|傳統|建築風格|後宮|田徑場|曲棍球|橄榄球|高爾夫球場$|高爾夫球場、高爾夫球場$|游泳館|街頭賽道|室內運動場地|體育中心|造币厂|試驗塔|总部|總部|燃料|車輛所|车辆段|機廠|醫療|舰|潛艦|^船、|公墓|cemetery|proposed|residential|屋苑|建築施工|會議室|未分类公共机构|組織、组织|电视节目|州、州|社、社|樑式橋|電車站|车站|車站|鐵路站|地鐵站|捷運站|停車場|公車總站|巴士總站|轉運站|休息區|休息区|機場|机场|空軍|海軍|基地|駐屯|軍營|暴力团|暴力團|黑道|犯罪|火災|火灾|事故|事件|災難|地震|戰役|戰鬥|戰爭|屠殺|空難|沉船|馬拉松|馬拉松|競賽|錦標賽|賽事|體育賽|節日|祭典|音樂節|藝術節|活動|展覽會|博覽會|公司|企業|開發商|銀行|出版社|報社|電視台|電台|廣播|唱片|樂團|樂隊|球隊|俱樂部|足球會|政黨|組織|協會|基金會|理事會|政府|市役所|議會|法院|警察|大使館|領事館|監獄|拘留|看守|學校|小學|中學|高中|高等學校|大學、|大學$|大学$|學院|研究機構|研究机构|研究所|幼稚園|醫院|医院|診所|療養院|圖書館|图书馆|library|教區|教区|行政洞|行政區|町名|^町|、町|大字|丁目|市$|市、|^村|、村|鎮|镇|县|縣$|縣、|^區|區、|區$|地區$|的地區|郊區|近郊|聚落|人口普查|選區|驅逐艦|驱逐舰|潛艇|軍艦|巡洋艦|飯店|旅館|酒店|住宅|公寓|辦公|高速公路|公路橋|公路桥|鐵路橋|铁路|鐵路線|隧道|道路|大道、|國道|高架|交流道|發電|變電|污水|水廠|工廠|港口|貨櫃|平原|山脈|山脉|山口|海峽|海峡|群島$|河流|河川|火葬|墳場|墓園|人物$|家族|電影|遊戲|小說|漫畫|列車|車輛|建設、|建設$|體育館|体育馆|競技場|棒球場|足球場|賽馬場|馬場|摩天大樓|高層建築|高层|廢寺/;
  /* 類型看不出來時才用名稱擋 */
  var SPOT_NAME = /停留場|停車場|(?:^|[^A-Za-z])(?:基地|駐屯地|飛行場)$|火災|火灾|事故|事件$|地震$|空襲|戰役|之戰|の戦い|マラソン|馬拉松|選手權|大學$|大学$|高校$|高等学校|研究所$|市役所|縣廳|県庁|區役所|警察署|刑務所|拘置所|病院$|醫院$|株式会社|有限公司|銀行$|放送|テレビ|(?:系統|線)$|ターミナル$/;
  /* 名氣大到類型再怪也留下 */
  var SPOT_KEEP = /Harukas|六本木|赤坂$|空中庭園|梅田藍天|梅田スカイ|^明洞|道頓堀|中之島|日本橋|五箇山|任天堂世界|仁寺洞|三清洞|北村|南大門市場|東大門|廣藏|甘川文化村|渡月橋|北野町|下北澤|惠比壽|汐留|西大門刑務所|瀨戶大橋|吉隆坡塔|默迪卡118|樂天世界塔|63大廈|釜山塔|聖淘沙|萊佛士酒店|明石海峽大橋|狸小路$|弘大|梨泰院|江南區|益善洞|聖水洞|新世界|難波$|築地|銀座|原宿|淺草|秋葉原|晴空塔|東京鐵塔|台場|濱海灣|雙子|石油|武道館|國技館|甲子園|築地|展望|太陽之塔|時計台|鐘樓|紅磚|赤レンガ/;
  /** 標籤欄寫「停留 180 分」的，給 App 當這個景點的停留時間 */
  function placeStay_(t) { var m = /停留 ?(\d+) ?分/.exec(String(t || '')); return m ? { min: Number(m[1]), max: Number(m[1]) } : null; }
  /** 回空字串＝是景點；不然回原因 */
  function notSpot_(name, ja, raw, desc, cat, pop) {
    var n = String(name || '') + '|' + String(ja || ''), t = String(raw || ''), d = String(desc || '');
    if (SPOT_KEEP.test(n)) return '';
    if (/停留場|停車場|火災|火灾|事故|(?:半島|半岛|諸島|群島|消防局|2洞|三成洞)(?:\||$)/.test(n)) return '名稱';
    if (/電車站|軍用機場|暴力团|火災|監獄|馬拉松/.test(t)) return '類型';
    if (/^(?:東海地方|九州地方|日本民家|Minka|京|富岳|妈妈|御城|石川縣西部緑地公園陸上競技場|越南国会|法屬印度支那|新加坡|大勝利冠|五種の神器)$/.test(String(name || ''))) return '名稱';
    if (/で発生した|に起きた|に起こった|発生的|發生的/.test(d) && !SPOT_YES.test(t)) return '事件';
    if (SPOT_YES.test(t)) return '';
    if (SPOT_NO.test(t)) return '類型';
    if (SPOT_NAME.test(String(name || '')) || SPOT_NAME.test(String(ja || ''))) return '名稱';
    return '';
  }

  /* ---------- 景點介紹和建議季節：維基百科開頭那段（中文優先，只有日文的再翻成中文），附來源 ---------- */
  var SEASON = [['櫻花', /桜の名所|桜名所|さくら名所|お花見|花見の名所|桜まつり|さくらまつり|櫻花名所|賞櫻|樱花/], ['紅葉', /紅葉の名所|紅葉名所|もみじの名所|紅葉狩り|もみじまつり|紅葉まつり|紅葉が美し|賞楓|賞紅葉|紅葉名勝/],
    ['梅花', /梅の名所|梅まつり|梅園|梅林/], ['繡球花', /(?:あじさい|アジサイ|紫陽花)(?:の名所|寺|まつり|園)/], ['薰衣草', /ラベンダー|薰衣草/], ['紫藤', /藤の名所|藤まつり/], ['螢火蟲', /ホタルの名所|蛍の名所|ホタル観賞/], ['玩水', /海水浴場|海水浴/], ['滑雪', /スキー場|滑雪場/], ['樹冰', /樹氷/]];
  /** 一般的時間，每年會差一兩週。只有日本、韓國，其他地方不寫 */
  function seasonMonth_(k, area) {
    var north = /札幌|小樽|北海道|函館|旭川/.test(area), tohoku = /仙台|松島|青森|岩手|秋田|山形|福島/.test(area), okinawa = /沖繩|石垣/.test(area), hill = /白川|高山|阿蘇/.test(area), kr = /首爾|釜山/.test(area);
    if (k === '櫻花') return okinawa ? '1 月中旬～2 月上旬' : north ? '4 月下旬～5 月上旬' : tohoku || hill ? '4 月上旬～中旬' : kr ? '4 月上旬' : '3 月下旬～4 月上旬';
    if (k === '紅葉') return okinawa ? '' : north ? '10 月中旬～下旬' : tohoku || hill || kr ? '10 月下旬～11 月上旬' : '11 月中旬～12 月上旬';
    return { 梅花: '2 月～3 月上旬', 繡球花: '6 月', 薰衣草: north ? '7 月' : '6 月～7 月', 紫藤: '4 月下旬～5 月上旬', 螢火蟲: '5 月下旬～6 月', 玩水: okinawa ? '4 月～10 月' : '7 月～8 月', 滑雪: '12 月～3 月', 樹冰: '1 月～2 月' }[k] || '';
  }
  /** 內文提到附近有滑雪場不算，名稱或類型是滑雪場才寫滑雪 */
  function seasons_(text, area, self) {
    if (/新加坡|曼谷|吉隆坡|河內|馬尼拉/.test(area)) return [];
    return SEASON.filter(function (x) { return x[1].test(text) && (x[0] !== '滑雪' || self === undefined || /スキー|滑雪|ski/i.test(self)); }).map(function (x) { return [x[0], seasonMonth_(x[0], area)]; }).filter(function (x) { return x[1]; }).slice(0, 3).map(function (x) { return x[0] + ' ' + x[1]; });
  }
  /** 介紹還是日文嗎：扣掉景點自己的名字，還有 3 個以上平假名就算 */
  function stillJa_(t, name) { return (String(t || '').split(String(name || '\n')).join('').match(/[\u3041-\u3096]/g) || []).length >= 3; }
  /** 日文介紹翻成中文。翻完還是日文的再翻一次，仍然不行就空白，不存日文 */
  function toZh_(list) {
    var out = {}, ask = function (ks) {
      use_('ai.bulk');
      var g = gemini_([{ text: '你是翻譯。把每段日文景點介紹翻成一到兩句繁體中文（台灣用語，40～80 字），說明這是什麼地方、特色是什麼。只用原文有的內容，不要補充。\n輸出一定要是中文句子，不可以照抄日文，不可以出現平假名；店名、地名裡的假名改成漢字或中文意思。\n例：「甲寺は京都市にある寺院で、紅葉の名所として知られる。」→「甲寺是位於京都市的寺院，以紅葉聞名。」\n只回 JSON：{"a":[{"i":0,"t":"中文介紹"}]}\n\n' + ks.map(function (k) { return '### ' + k + '：' + list[k].n + '\n' + list[k].t.slice(0, 500); }).join('\n\n') }], { fast: true, only: true }).data;
      (g.a || []).forEach(function (o) { var k = Number(o.i), t = trad_(String(o.t || '')).slice(0, 130); if (list[k] && t && !stillJa_(t, list[k].n)) out[k] = t; });
    }, all = list.map(function (x, k) { return k; });
    ask(all); var again = all.filter(function (k) { return !out[k]; }); if (again.length) ask(again);
    return out;
  }
  /** 取前兩三句，約 90 字，不切在句子中間 */
  function lead_(x) {
    var t = String(x || '').replace(/[（(][^（）()]*[）)]/g, '').replace(/\s+/g, ' ').trim(), out = '';
    t.split(/(?<=。)/).some(function (q) { if (out && (out + q).length > 95) return true; out += q; return out.length > 60; });
    return out.length > 130 ? out.slice(0, 128) + '…' : out;
  }

  /* ---------- 地點正確性（規則書 R-A1、R-A2） ---------- */
  var REGION_TYPES = ['locality', 'sublocality', 'neighborhood', 'administrative_area_level_1', 'administrative_area_level_2', 'administrative_area_level_3', 'country', 'postal_code', 'route', 'political', 'colloquial_area', 'intersection'];
  var VARIANT = { '與': 'と', '和': 'と', '寶': '宝', '國': '国', '圓': '円', '澤': '沢', '滿': '満', '灣': '湾', '壽': '寿', '鹽': '塩', '廣': '広', '關': '関', '驛': '駅', '櫻': '桜', '藏': '蔵', '龍': '竜', '瀧': '滝', '館': '舘', '緣': '縁', '佛': '仏', '傳': '伝', '樂': '楽', '點': '店', '當': '当', '學': '学', '會': '会', '縣': '県', '區': '区', '條': '条', '齋': '斎', '濱': '浜', '邊': '辺', '嶽': '岳', '德': '徳', '黑': '黒', '靜': '静', '鐵': '鉄', '燒': '焼', '壹': '一', '榮': '栄', '豐': '豊', '巖': '巌', '號': '号', '芳': '芳' };
  var CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
  function norm_(x) {
    var t = String(x || '').normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
    t = t.replace(/[（(\[【〈「『].*?[)）\]】〉」』]/g, ' ').replace(/株式会社|有限会社|\(株\)/g, '');
    return t.split('').map(function (c) { return VARIANT[c] || c; }).join('').replace(/[^0-9a-z\u00c0-\u024f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, '');
  }
  /** 名稱像不像：0～1。一個包含另一個算 0.9 以上 */
  function sim_(a, b) {
    a = norm_(a); b = norm_(b); if (!a || !b) return 0; if (a === b) return 1;
    var s = a.length < b.length ? a : b, l = s === a ? b : a;
    if (s.length >= 2 && l.indexOf(s) >= 0) return 0.9 + 0.09 * s.length / l.length;
    if (s.length < 2) return 0;
    var m = {}, hit = 0; for (var i = 0; i < a.length - 1; i++) { var g = a.substr(i, 2); m[g] = (m[g] || 0) + 1; }
    for (var j = 0; j < b.length - 1; j++) { var h = b.substr(j, 2); if (m[h] > 0) { m[h]--; hit++; } }
    return 2 * hit / (a.length + b.length - 2);
  }
  function simBest_(pl, c) { return Math.max(sim_(pl.local, c.gname), sim_(pl.name, c.gname)); }
  function dist_(a, b) {
    var r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2), y = Math.sin((b.lng - a.lng) * r / 2);
    return 2 * 6371 * Math.asin(Math.sqrt(x * x + Math.cos(a.lat * r) * Math.cos(b.lat * r) * y * y));
  }
  /** pl＝AI 或使用者說的地點；cands＝Google 候選。回 {c, level, why}；level：精準｜待確認｜區域｜未定位 */
  function geoCheck_(pl, cands) {
    cands = (cands || []).filter(function (c) { return c && c.lat != null; });
    if (!cands.length) return { c: null, level: '未定位', why: ['Google 地圖找不到'] };
    var score = cands.map(function (c) { return simBest_(pl, c); }), k = 0;
    score.forEach(function (x, i) { if (x > score[k] + 0.2) k = i; });          // 後面的明顯更像才換
    var c = cands[k], why = [], t = c.types || [];
    var region = t.length > 0 && t.some(function (x) { return REGION_TYPES.indexOf(x) >= 0; }) && !t.some(function (x) { return x === 'establishment' || x === 'point_of_interest' || x === 'premise'; });
    if (region) return { c: c, level: '區域', why: ['只找到「' + c.gname + '」這個區域，不是店或景點'] };
    var comparable = CJK.test(c.gname || '') === (CJK.test(pl.local || '') || CJK.test(pl.name || '')) || !CJK.test((pl.local || '') + (pl.name || ''));
    if (score[k] < 0.35) why.push(comparable ? '名稱對不上：Google 上叫「' + c.gname + '」' : '名稱沒辦法比對：Google 上叫「' + c.gname + '」');
    var city = norm_(pl.city).replace(/^(.{2,})(市|府|県|都|区|町|村)$/, '$1');
    if (city.length >= 2 && CJK.test(city) && CJK.test((c.city || '') + (c.addr || '')) && norm_([c.addr, c.city, c.area].join('')).indexOf(city) < 0) why.push('城市不一樣：貼文說' + pl.city + '，Google 在' + (c.city || c.addr));
    var twin = cands.filter(function (o, i) { return i !== k && o.gid !== c.gid && score[k] < 0.98 && score[i] >= 0.6 && Math.abs(score[i] - score[k]) <= 0.05 && dist_(o, c) > 0.2; })[0];
    if (twin) why.push('可能是別家分店：還有「' + twin.gname + '」');
    if (c.status === 'CLOSED_PERMANENTLY') why.push('Google 顯示已經歇業');
    return { c: c, level: why.length ? '待確認' : '精準', why: why };
  }
  /** 日本的地點常沒有中文資料、回英文（Osaka、Chuo Ward）→ 改抓日文（大阪市、中央区），台灣人看得懂 */
  function localizeJa_(out, key) {
    var ascii = { test: function (x) { return /[A-Za-z]/.test(x) && !CJK.test(x); } }, todo = [];   // Sankō 這種帶長音符號的也算英文
    out.forEach(function (list) { list.forEach(function (c) { if ((c.country === '日本' || c.country === 'Japan') && (ascii.test(c.city || '') || ascii.test(c.gname || ''))) todo.push(c); }); });
    if (!todo.length) return out;
    try {
      use_('g.basic', todo.length);
      var res = UrlFetchApp.fetchAll(todo.map(function (c) {
        return { url: 'https://places.googleapis.com/v1/places/' + encodeURIComponent(c.gid) + '?languageCode=ja', muteHttpExceptions: true,
          headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'displayName,shortFormattedAddress,addressComponents' } };
      }));
      res.forEach(function (r, i) {
        var x = {}; try { x = JSON.parse(r.getContentText() || '{}'); } catch (e) { return; }
        var c = todo[i], ad = addr_(x.addressComponents || []);
        if (ad.city) { c.city = ad.city; c.area = ad.area; }
        if (x.shortFormattedAddress) c.addr = x.shortFormattedAddress;
        if (x.displayName && x.displayName.text && ascii.test(c.gname || '')) c.gname = x.displayName.text;
        c.country = '日本';
      });
    } catch (e) {}
    return out;
  }


  /** Google 地址元件 → 國家、縣市、地區（給口袋名單分類用） */
  function addr_(comps) {
    var g = function (t) { for (var i = 0; i < comps.length; i++) if ((comps[i].types || []).indexOf(t) >= 0) return comps[i].longText || ''; return ''; };
    var country = g('country'), a1 = g('administrative_area_level_1'), loc = g('locality'), sub = g('sublocality_level_1') || g('sublocality') || g('administrative_area_level_2');
    var city = loc || a1, area = sub && sub !== city ? sub : '';
    return { country: country, city: city, area: area };
  }
  /** Google 地點類型 → 口袋名單類型 */
  function kind_(t) {
    if (!t) return '';
    if (/cafe|coffee|bakery|dessert|confectionery|ice_cream|tea_house|donut|chocolate|juice/.test(t)) return '咖啡甜點';
    if (/restaurant|food|bar$|pub|izakaya|meal|diner|steak|ramen|sushi|bistro|brunch|deli/.test(t)) return '餐廳';
    if (/department_store|shopping_mall/.test(t)) return '百貨';
    if (/store|shop|market|supermarket|outlet|pharmacy|drugstore/.test(t)) return '購物';
    if (/hotel|lodging|inn|hostel|resort|guest_house|ryokan|motel/.test(t)) return '住宿';
    if (/museum|park|temple|shrine|church|tourist|attraction|garden|zoo|aquarium|castle|landmark|gallery|amusement|historical|beach|hiking|national_park|observation|monument|plaza|spa|onsen|theme_park|cultural/.test(t)) return '景點';
    return '其他';
  }
  var SHOT_PROMPT = '這是社群貼文或網頁的截圖（IG、Threads、FB、部落格等），內容是介紹店家或景點。請用繁體中文整理成 JSON，不要輸出其他文字：' +
    '{"places":[{"name":"店名或景點中文名稱","local":"當地語言原文名稱（含分店名，越精確越好）","city":"城市","type":"餐廳｜咖啡甜點｜景點｜購物｜百貨｜伴手禮｜住宿｜其他 選一",' +
    '"items":"推薦品項","tips":"注意事項：排隊、預約、公休、只收現金、營業時間、季節限定","price":"價格或門票（原文幣別，例如 1,200 円）"}]}。只列截圖裡真的有寫或拍到的地點，最多 10 個；看不出地點就回 {"places":[]}。';


  /* ---------- 網頁文章（部落格、旅遊網站）→ 純文字＋圖片清單 ---------- */
  var TRACK = /^(utm_\w+|cid|ud\d|gad_source|gclid|fbclid|ccy|is_trans_source|igshid|si|ref|ref_src|mc_\w+|_ga|yclid|msclkid)$/i;
  function cleanUrl_(u) {
    var m = String(u || '').trim().match(/^(https?:\/\/[^?#]+)(\?[^#]*)?/i);
    if (!m) return '';
    var q = (m[2] || '').slice(1).split('&').filter(function (kv) { return kv && !TRACK.test(kv.split('=')[0]); });
    return m[1] + (q.length ? '?' + q.join('&') : '');
  }
  function absUrl_(src, base) {
    if (!src) return '';
    if (/^https?:\/\//i.test(src)) return src;
    if (/^\/\//.test(src)) return 'https:' + src;
    var o = base.match(/^(https?:\/\/[^\/]+)/i)[1];
    return src.charAt(0) === '/' ? o + src : base.replace(/[^\/]*$/, '') + src;
  }
  function decode_(t) {
    return t.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
      .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); }).replace(/&#x([0-9a-f]+);/gi, function (m, n) { return String.fromCharCode(parseInt(n, 16)); });
  }
  function socialText_(url) {
    // Threads／IG／FB 會擋一般程式，但會給「分享預覽」用的資料（貼文文字＋封面）
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'Accept-Language': 'zh-TW,zh;q=0.9' } });
    var html = res.getContentText() || '';
    var meta = function (p) { var m = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + p + '["\'][^>]*content=["\']([^"\']*)', 'i')) || html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' + p + '["\']', 'i')); return m ? decode_(m[1]) : ''; };
    var desc = meta('og:description') || meta('description'), title = meta('og:title');
    if (!desc || desc.length < 15) throw new Error('這則貼文讀不到文字（可能是私人帳號，或平台擋住了）。可以改用「上傳影片」（螢幕錄影也行）或截圖');
    return { title: title, site: /threads/i.test(url) ? 'Threads' : /instagram/i.test(url) ? 'Instagram' : 'Facebook', cover: meta('og:image'), imgs: meta('og:image') ? [{ src: meta('og:image'), alt: '封面' }] : [], text: (title + '\n' + desc).slice(0, 20000), social: true };
  }
  function pageText_(url) {
    if (/^https?:\/\/([\w-]+\.)?(threads\.(net|com)|instagram\.com|facebook\.com|fb\.watch)\//i.test(url)) return socialText_(url);
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true,
      headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', 'Accept-Language': 'zh-TW,zh;q=0.9,ja;q=0.8' } });
    var code = res.getResponseCode();
    if (code >= 400) throw new Error('網站不讓程式讀取（HTTP ' + code + '）。可以改貼文章文字');
    var html = res.getContentText();
    var meta = function (p) { var m = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + p + '["\'][^>]*content=["\']([^"\']*)', 'i')) || html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' + p + '["\']', 'i')); return m ? decode_(m[1]) : ''; };
    var title = meta('og:title') || decode_(((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim());
    var site = meta('og:site_name'), cover = absUrl_(meta('og:image'), url);
    var body = (html.match(/<article[\s\S]*<\/article>/i) || html.match(/<main[\s\S]*<\/main>/i) || html.match(/<body[\s\S]*<\/body>/i) || [html])[0];
    body = body.replace(/<(script|style|noscript|svg|iframe|form|nav|footer|header|aside)[\s\S]*?<\/\1>/gi, ' ');
    var imgs = [];
    body = body.replace(/<img\b[^>]*>/gi, function (tag) {
      var src = (tag.match(/\b(?:data-src|data-lazy-src|data-original|src)=["']([^"']+)["']/i) || [])[1] || '';
      var alt = decode_((tag.match(/\balt=["']([^"']*)["']/i) || [])[1] || '');
      src = absUrl_(src, url);
      if (!src || /^data:|\.svg(\?|$)|logo|icon|avatar|banner|sprite|pixel|tracking/i.test(src) || imgs.length >= 60) return ' ';
      imgs.push({ src: src, alt: alt.slice(0, 80) });
      return '\n[圖' + imgs.length + (alt ? '：' + alt.slice(0, 40) : '') + ']\n';
    });
    var text = decode_(body.replace(/<\/(p|div|h\d|li|tr|section|br)>|<br\s*\/?>/gi, '\n').replace(/<h(\d)[^>]*>/gi, '\n## ').replace(/<[^>]+>/g, ' '))
      .replace(/[ \t\u00a0]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
    if (text.length < 200) throw new Error('讀不到文章內容（可能要登入或是用程式產生的頁面）。可以改貼文章文字');
    return { title: title, site: site, cover: cover, imgs: imgs, text: text.slice(0, 60000) };
  }
  var WEB_PROMPT = VIDEO_PROMPT.replace('請看這支旅遊影片（或下面的逐字稿）', '請讀下面這篇旅遊文章')
    .replace('"t":"影片時間 mm:ss（逐字稿沒有就空白）"', '"t":""').replace('"t":"出現的影片時間 mm:ss"}]', '"t":"","img":"這個地點最具代表性的圖片編號（文章裡的 [圖N] 的 N，沒有就 0）","addr":"文章寫的地址（沒有就空白）","hours":"文章寫的營業時間或公休（沒有就空白）"}]')
    .replace('只列影片裡真的有出現或介紹的地點', '只列文章裡真的有介紹的地點，廣告和其他文章連結不要列');


  /* ---------- 伴手禮：貼網址或截圖 → 名稱、價格、哪裡買、商品圖（使用者 2026-12-29） ---------- */
  var GIFT_CAT = ['零食', '食品', '藥品保健', '美妝', '用品', '其他'];
  var GIFT_PROMPT = '使用者旅行時想買東西，給你一個商品網頁、社群貼文或截圖。請用繁體中文整理成 JSON，不要輸出其他文字：' +
    '{"items":[{"name":"商品中文名稱（含品牌、口味、入數或容量）","local":"包裝或網頁上的原文名稱，照抄","price":"售價照抄原文含幣別，例如 1,080円；沒寫就空白","cat":"零食｜食品｜藥品保健｜美妝｜用品｜其他 選一","where":"在哪裡買：店名或通路，例如 7-ELEVEN；沒寫就空白","city":"限定哪個城市才有，沒寫就空白","country":"在哪個國家買","note":"口味、期間限定、保存期限，一句話；沒寫就空白"}]}' +
    '規則：只寫看得到的，不要自己補充、不要猜價格、不要寫療效。含稅和未稅都有就寫含稅。商品網頁只列主要賣的那一個，不要列推薦商品。貼文或截圖介紹好幾樣就全部列出，最多 12 個。找不到商品就回 {"items":[]}。';
  var digits_ = function (t) { return String(t || '').replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 65248); }).replace(/(\d)[,，](?=\d{3})/g, '$1'); };
  /** 商品網頁：先看網站自己給的商品資料（JSON-LD、og），再給 AI 整理。文字太少也沒關係，有標題就行 */
  function goodsPage_(url) {
    if (/^https?:\/\/([\w-]+\.)?(threads\.(net|com)|instagram\.com|facebook\.com|fb\.watch)\//i.test(url)) return socialText_(url);
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', 'Accept-Language': 'ja,zh-TW;q=0.9,zh;q=0.8,en;q=0.5' } });
    if (res.getResponseCode() >= 400) throw new Error('這個網站不讓程式讀取。改用截圖就可以');
    var html = res.getContentText(), cs = (html.slice(0, 3000).match(/charset=["']?\s*(shift_jis|x-sjis|euc-jp|euc-kr|big5|gb2312|gbk)/i) || [])[1];
    if (cs) try { html = res.getContentText(cs); } catch (e) {}
    var meta = function (p) { var m = html.match(new RegExp('<meta[^>]+(?:property|name|itemprop)=["\']' + p + '["\'][^>]*?content=(["\'])([\\s\\S]*?)\\1', 'i')); if (m) return decode_(m[2]).trim(); m = html.match(new RegExp('<meta[^>]+content=(["\'])([^>]*?)\\1[^>]*(?:property|name|itemprop)=["\']' + p + '["\']', 'i')); return m ? decode_(m[2]).trim() : ''; };
    var P = null, walk = function (o, d) { if (!o || P || d > 6 || typeof o !== 'object') return; if (/(^|,)Product(Group)?(,|$)/.test(String(o['@type'] || ''))) { P = o; return; } Object.keys(o).forEach(function (k) { walk(o[k], d + 1); }); };
    (html.match(/<script[^>]+application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) || []).forEach(function (t) { try { walk(JSON.parse(t.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '')), 0); } catch (e) {} });
    var of = P && P.offers ? [].concat(P.offers)[0] : null, im = P && P.image ? [].concat(P.image)[0] : null, price = '';
    if (of && (of.price || of.lowPrice)) price = String(of.price || of.lowPrice) + ' ' + (of.priceCurrency || ''); else if (meta('(?:product|og):price:amount')) price = meta('(?:product|og):price:amount') + ' ' + meta('(?:product|og):price:currency');
    var title = String((P && P.name) || '') || meta('og:title') || decode_(((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '')).trim();
    var body = (html.match(/<main[\s\S]*<\/main>/i) || html.match(/<body[\s\S]*<\/body>/i) || [html])[0].replace(/<(script|style|noscript|svg|iframe|nav|footer|header|aside)[\s\S]*?<\/\1>/gi, ' ');
    var text = decode_(body.replace(/<\/(p|div|h\d|li|tr|dd|dt)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\u00a0]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
    if (!title && text.length < 40) throw new Error('這個網頁讀不到商品資料。改用截圖就可以');
    if (/captcha|robot check|access denied|are you a human/i.test(title + ' ' + (text.length < 600 ? text : ''))) throw new Error('這個網站擋住程式讀取。改用截圖就可以');
    return { title: title, site: meta('og:site_name'), price: price.trim(), cover: absUrl_((im && (im.url || im.contentUrl)) || (typeof im === 'string' ? im : '') || meta('og:image'), url), text: (String((P && P.description) || '') || meta('og:description')).slice(0, 1500) + '\n' + text.slice(0, 9000) };
  }
  /** 商品圖抓回來給 App 存（不直接連過去：很多網站擋外連，網頁下架也會消失） */
  function grabImg_(src) {
    if (!/^https?:\/\//i.test(src || '')) return '';
    try { var r = UrlFetchApp.fetch(src, { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' } }), b = r.getBlob(), by = b.getBytes(), t = String(b.getContentType() || '').split(';')[0]; return r.getResponseCode() < 400 && /^image\/(jpe?g|png|webp|gif|avif)$/.test(t) && by.length > 500 && by.length < 3e6 ? 'data:' + t + ';base64,' + Utilities.base64Encode(by) : ''; } catch (e) { return ''; }
  }
  /** AI 給的商品整理乾淨。src＝網頁文字：價格的數字在原文找不到就丟掉，不存猜的 */
  function goods_(L, src) {
    var seen = {}, raw = src == null ? null : digits_(src);
    return (L || []).map(function (x) {
      var g = function (k, n) { return String((x || {})[k] || '').trim().slice(0, n); }, o = { name: g('name', 80) || g('local', 80), local: g('local', 120), price: g('price', 40), cat: GIFT_CAT.indexOf(x && x.cat) < 0 ? '其他' : x.cat, where: g('where', 60), city: g('city', 20), country: g('country', 20), note: g('note', 160) };
      var n = (digits_(o.price).match(/\d+(?:\.\d+)?/) || [])[0]; if (!n || (raw != null && !new RegExp('(^|[^\\d.])' + n.replace('.', '\\.') + '(?!\\d)').test(raw))) o.price = '';
      o.cost = priceToCost_(digits_(o.price), o.country, '購物')[0] || null;
      o.carry = spCarry_('零食', o.name, o.local, []); if (!/零食|食品/.test(o.cat)) o.carry = o.cat === '藥品保健' ? ['每種最多 12 瓶（盒），全部最多 36'] : []; return o;
    }).filter(function (o) { var k = o.name; if (o.name.length < 2 || seen[k]) return false; seen[k] = 1; return true; }).slice(0, 12);
  }

  /** 快速模型常把日文原樣留著：名稱或說明還有假名、韓文的，再單獨翻一次。翻不成就留原文，不擋使用者 */
  var KANA = /[\u3041-\u30fa\uac00-\ud7a3]/;
  function giftZh_(items) {
    var L = items.map(function (x, i) { return { i: i, name: x.name, note: x.note }; }).filter(function (x) { return KANA.test(x.name + x.note); }); if (!L.length) return items;
    try {
      var ai = gemini_([{ text: '把下面商品的 name 和 note 翻成台灣人看得懂的繁體中文，只回 JSON {"a":[{"i":編號,"name":"","note":""}]}。日文、韓文都要翻完，不可以留假名；品牌用台灣常見的譯名或英文；口味、入數、容量要保留；不要加原文沒有的東西。\n' + JSON.stringify(L) }], { fast: true });
      ((ai.data || {}).a || []).forEach(function (t) { var x = items[Number(t.i)]; if (!x) return; var n = String(t.name || '').trim(), o = String(t.note || '').trim();
        if (n.length > 1 && !KANA.test(n)) { if (!x.local) x.local = x.name; x.name = n.slice(0, 80); } if (o && !KANA.test(o)) x.note = o.slice(0, 160); });
    } catch (e) {}
    return items;
  }

  /* ---------- iPhone 捷徑一鍵收藏：手機辨識出的文字 → AI 找地點、商品、價格 → 直接存進口袋名單 ---------- */
  var QUICK_PROMPT = '下面是使用者用 iPhone 從社群貼文、影片畫面、網頁辨識出來的文字（可能有錯字、順序亂、夾雜按鈕文字）。' +
    '請找出裡面介紹的店家、景點、商場，用繁體中文整理成 JSON，不要輸出其他文字：' +
    '{"city":"主要城市","country":"國家","places":[{"name":"中文名稱","local":"當地語言原文名稱（含分店名）","city":"城市","type":"餐廳｜咖啡甜點｜景點｜購物｜百貨｜伴手禮｜住宿｜其他 選一",' +
    '"items":"推薦品項（含價格）","goods":[{"name":"可以買回家的商品或伴手禮名稱","price":"價格原文","note":"口味、限定、保存期限等"}],"tips":"注意事項：排隊、預約、公休、只收現金、季節限定","price":"代表價格或門票（原文幣別）","hours":"營業時間（有寫才填）","addr":"地址（有寫才填）"}],"goods":[{"name":"沒寫在哪家店買的商品（超商零食、藥妝、伴手禮）","price":"價格原文","note":"口味、限定等","where":"通路，例如 7-ELEVEN"}]}' +
    '規則：只列文字裡真的有提到的地點，不要自己補充；同一家只列一次；最多 10 個；找不到地點就回 {"places":[]}，但有商品還是要列在最外層的 goods。';
  var B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  function newId_(prefix) {
    var t = Date.now(), ts = '', r = '';
    for (var i = 0; i < 10; i++) { ts = B32.charAt(t % 32) + ts; t = Math.floor(t / 32); }
    for (var j = 0; j < 16; j++) r += B32.charAt(Math.floor(Math.random() * 32));
    return prefix + '_' + ts + r;
  }
  var CUR_BY_COUNTRY = { '日本': 'JPY', '韓國': 'KRW', '南韓': 'KRW', '泰國': 'THB', '台灣': 'TWD', '新加坡': 'SGD', '馬來西亞': 'MYR', '越南': 'VND', '菲律賓': 'PHP', '香港': 'HKD', '中國': 'CNY', '美國': 'USD',
    '法國': 'EUR', '德國': 'EUR', '義大利': 'EUR', '西班牙': 'EUR', '葡萄牙': 'EUR', '荷蘭': 'EUR', '比利時': 'EUR', '奧地利': 'EUR', '希臘': 'EUR', '芬蘭': 'EUR', '愛爾蘭': 'EUR', '盧森堡': 'EUR', '克羅埃西亞': 'EUR', '斯洛維尼亞': 'EUR', '斯洛伐克': 'EUR', '馬爾他': 'EUR', '愛沙尼亞': 'EUR', '拉脫維亞': 'EUR', '立陶宛': 'EUR', '摩納哥': 'EUR',
    '英國': 'GBP', '瑞士': 'CHF', '列支敦斯登': 'CHF', '捷克': 'CZK', '匈牙利': 'HUF', '丹麥': 'DKK', '瑞典': 'SEK', '挪威': 'NOK', '波蘭': 'PLN', '冰島': 'ISK', '土耳其': 'TRY' };
  function priceToCost_(price, country, type) {
    var m = String(price || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/); if (!m) return [];
    var p = String(price), cur = /円|¥|yen/i.test(p) ? 'JPY' : /NT|台幣/.test(p) ? 'TWD' : /₩|원|韓元/.test(p) ? 'KRW' : /฿|泰銖/.test(p) ? 'THB' : /US\$|美元/.test(p) ? 'USD' : /€|EUR|歐元/i.test(p) ? 'EUR' : /£|GBP|英鎊/i.test(p) ? 'GBP' : /CHF|瑞士法郎/i.test(p) ? 'CHF' : /Kč|CZK/i.test(p) ? 'CZK' : (CUR_BY_COUNTRY[country] || (country ? 'USD' : 'JPY'));
    return [{ label: /餐|咖啡|甜點/.test(type || '') ? '餐費' : /購物|伴手禮|百貨/.test(type || '') ? '購物' : '門票', amt: +m[1], cur: cur, per: 'person' }];
  }

  function pinHash_(pin) {
    var salt = PropertiesService.getScriptProperties().getProperty('HUB_FOLDER') || 'travel-hub';
    return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pin, Utilities.Charset.UTF_8));
  }

  /* ---------- 每天自動收集：選定地區後，每天找幾家餐廳、購物、景點，飯店記價格 ----------
   * Google 的店名、評分不能長期存 → 工作表只留地點編號、排序分數和日期，要看的時候才即時查。
   * 飯店價格來自 SerpApi，存名稱和每次查到的價格，看得出有沒有變便宜。 */
  var GA_COLS = 10;   // target, kind, key, word, area, score, first, last, hide, json
  var GA_WORDS = {
    jp: { eat: ['名物 鄉土料理', '拉麵 烏龍麵', '咖啡 甜點', '壽司 海鮮', '居酒屋', '早餐', '燒肉', '老店 洋食'], shop: ['商店街', '名產 お土産', '百貨公司', '市場', '藥妝', '在地品牌 雜貨'], sight: ['必去景點', '神社 寺廟', '庭園 公園', '美術館 博物館', '展望台 夜景', '溫泉', '老街'] },
    all: { eat: ['當地特色餐廳', '人氣餐廳', '咖啡 甜點', '小吃', '海鮮', '早餐', '老店'], shop: ['購物街', '伴手禮', '百貨公司', '市場', '超市', '在地品牌 設計小物'], sight: ['必去景點', '歷史建築', '公園 花園', '美術館 博物館', '觀景台 夜景', '老城區'] }
  };
  function today_() { return Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd'); }
  function days_(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
  function gaSheet_() {
    var sh = sheet_('gather');
    if (!sh) { sh = ss_().insertSheet('gather'); sh.appendRow(['target', 'kind', 'key', 'word', 'area', 'score', 'first', 'last', 'hide', 'json']); }
    return sh;
  }
  function gaRows_(sh) { var n = sh.getLastRow(); return n < 2 ? [] : sh.getRange(2, 1, n - 1, GA_COLS).getValues(); }
  function gaDate_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Taipei', 'yyyy-MM-dd') : String(v || '').slice(0, 10); }
  function gaDoc_(who, id) {
    var t = readDocs_(), i = t.index[id]; if (i === undefined) throw new Error('找不到這個收集地區');
    var d = JSON.parse(t.rows[i][3]); if (d.kind !== 'gather' || d.deleted || !inScope_(who, d)) throw new Error('找不到這個收集地區'); return d;
  }
  /** 出發當天起、或關掉就不再收集 */
  function gaActive_(d) { return !d.deleted && d.data.on !== false && (!d.data.start || d.data.start > today_()) && (!d.data.until || d.data.until >= today_()); }
  function gaPut_(sh, rows, target, kind, key, word, area, score, json, top) {
    var t = today_();
    for (var i = 0; i < rows.length; i++) if (rows[i][0] === target && rows[i][1] === kind && rows[i][2] === key) {
      rows[i][5] = score; rows[i][7] = t; if (top) rows[i][3] = word; if (json) rows[i][9] = json; sh.getRange(i + 2, 1, 1, GA_COLS).setValues([rows[i]]); return 0;
    }
    var r = [target, kind, key, word, area, score, t, t, '', json || '']; sh.appendRow(r); rows.push(r); return 1;
  }
  /** 排隊寫工作表：拿到鎖之後重讀最新的再改。以前一邊搬地區、一邊收集，用到舊的列號，瑞士 27 個景點存成兩筆（2026-12-30） */
  function gaWrite_(sh, fn) { var lock = LockService.getScriptLock(); lock.waitLock(20000); try { return fn(gaRows_(sh)); } finally { unlock_(lock); } }
  /** 同一個地區、同一類、同一個編號只留一筆：日期留最早的，有介紹的留著，按過「不要」的也留著 */
  function gaTidy_(sh) {
    return gaWrite_(sh, function (rows) {
      var at = {}, out = [];
      rows.forEach(function (r) {
        var k = r[0] + '|' + r[1] + '|' + r[2], q = at[k]; if (!q) { at[k] = r; return out.push(r); }
        if (gaDate_(r[6]) < gaDate_(q[6])) q[6] = r[6]; if (gaDate_(r[7]) > gaDate_(q[7])) q[7] = r[7]; if (r[8]) q[8] = r[8]; if (/^必去/.test(r[3])) q[3] = r[3];
        var a = q[9] ? JSON.parse(q[9]) : {}, b = r[9] ? JSON.parse(r[9]) : {}; if (!q[9] || (!a.i && b.i)) q[9] = r[9];
      });
      var n = rows.length - out.length; if (n) { sh.getRange(2, 1, out.length, GA_COLS).setValues(out); sh.getRange(out.length + 2, 1, n, GA_COLS).clearContent(); }
      return { removed: n, left: out.length };
    });
  }
  /** 景點照片：介紹已經對到維基百科的，拿那一頁的主圖檔名（只要可以自由使用的授權）。一次兩種語言各 50 頁；沒有圖的記空白，不再重找 */
  function gaPics_() {
    var sh = gaSheet_(), by = {}, res = {}, UA = { 'User-Agent': 'TravelHub/1.0 (https://github.com/Yachoung/TRAVEL-HUB; personal family use)' };
    gaRows_(sh).forEach(function (r) { if (r[1] !== 'sight' || !r[9]) return; var j = JSON.parse(r[9]), m = /^https:\/\/(zh|en|ja)\.wikipedia\.org\/wiki\/(.+)$/.exec(j.u || ''); if (!m || j.p !== undefined) return; var t = decodeURIComponent(m[2]).replace(/_/g, ' '), l = by[m[1]] = by[m[1]] || []; if (l.length < 50 && l.indexOf(t) < 0) l.push(t); });
    var ls = Object.keys(by); if (!ls.length) return null;
    UrlFetchApp.fetchAll(ls.map(function (l) { return { url: 'https://' + l + '.wikipedia.org/w/api.php', method: 'post', payload: { format: 'json', formatversion: '2', action: 'query', redirects: '1', converttitles: '1', prop: 'pageimages', piprop: 'name', pilicense: 'free', pilimit: '50', titles: by[l].join('|') }, muteHttpExceptions: true, headers: UA }; })).forEach(function (x, i) {
      if (x.getResponseCode() !== 200) return; var q = JSON.parse(x.getContentText()).query, to = {}, img = {}; if (!q) return;
      ['normalized', 'converted', 'redirects'].forEach(function (k) { (q[k] || []).forEach(function (y) { to[y.from] = y.to; }); }); (q.pages || []).forEach(function (g) { img[g.title] = g.pageimage || ''; });
      by[ls[i]].forEach(function (t) { var e = t, k = 0; while (to[e] && to[e] !== e && k++ < 5) e = to[e]; res[ls[i] + '|' + t] = /\.(?:jpe?g|png|webp)$/i.test(img[e] || '') ? img[e] : ''; });
    });
    return gaWrite_(sh, function (rows) {
      var n = 0, got = 0;
      rows.forEach(function (r, i) { if (r[1] !== 'sight' || !r[9]) return; var j = JSON.parse(r[9]), m = /^https:\/\/(zh|en|ja)\.wikipedia\.org\/wiki\/(.+)$/.exec(j.u || ''); if (!m || j.p !== undefined) return; var v = res[m[1] + '|' + decodeURIComponent(m[2]).replace(/_/g, ' ')]; if (v === undefined) return; j.p = v; r[9] = JSON.stringify(j); n++; if (v) got++; });
      if (n) sh.getRange(2, 10, rows.length, 1).setValues(rows.map(function (r) { return [r[9]]; })); return { looked: n, got: got };
    });
  }
  var WMWHY = '', WM = 'https://commons.wikimedia.org/wiki/Special:FilePath/', wmUrl_ = function (f) { return WM + encodeURIComponent(f) + '?width=330'; };
  /** 維基共享資源找照片：名稱要對得上，拍攝地點也要在 1 公里內，才不會拿到別的地方。list：[{ n: 名稱, lat, lng }]，回檔名；沒有回空白；忙線回 null */
  /** 從候選檔名挑一張：檔名有完整名稱的先，多出來的字越少越好；名稱是英文等拼音的，至少要有一個夠長的字一樣；
   *  名稱是中日文、檔名是拼音的（例如 Imamiya-Ebisu-jinja）無法比對，信任搜尋結果；都對不上就不用（盧加諾的教堂曾經配到旁邊的飯店，2026-12-30） */
  function wmPick_(name, files) {
    var n = sq_(name).toLowerCase(), cjk = /[\u3040-\u30ff\u4e00-\u9fff]/, low = function (t) { return sq_(t.replace(/\.[a-z]+$/i, '').replace(/[-_]?\s*panoramio.*$/i, '')).toLowerCase(); };
    var full = files.filter(function (t) { return n.length > 1 && low(t).indexOf(n) >= 0; }).sort(function (a, b) { return low(a).length - low(b).length; }); if (full.length) return full[0];
    if (cjk.test(name)) return files.filter(function (t) { return !cjk.test(t) || sim_(name, t.replace(/\.[a-z]+$/i, '')) >= 0.4; })[0] || '';
    var GEN = /^(?:hotel|church|museum|chiesa|santa|saint|sankt|place|plaza|piazza|bridge|station|garden|gardens|tower|castle|lookout|walkway|point|beach|harbour|market|centre|center|cathedral|mount|street|lugano|geneva|geneve|zurich|luzern|lucerne|lausanne|moritz|zermatt|interlaken|grindelwald|auckland|christchurch|queenstown|switzerland|zealand)$/;
    var w = function (t) { return t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter(function (x) { return x.length >= 5 && !GEN.test(x); }); }, ws = w(name);
    return files.filter(function (t) { return w(t).some(function (x) { return ws.indexOf(x) >= 0; }); })[0] || '';
  }
  function wmFind_(list) {
    var clean = function (n) { return String(n || '').replace(/[（(].*?[)）]/g, ' ').replace(/[":|~\\]/g, ' ').replace(/\s+/g, ' ').trim(); };
    var BAD = /\bmap\b|地図|地圖|logo|丼|料理|menu|sign\b|案内|路線|swisstopo|ETH-BIB|\bair\b|nawabari|碑/i;
    /* 一個一個問、中間停一下：一次問 6 個會被擋（2026-12-30）。被擋就停，剩下的回 null，下次再問 */
    var stop = !!WMWHY, ask = function (l, q) {
      return l.map(function (x) {
        if (stop) return null; Utilities.sleep(1500);
        var r = UrlFetchApp.fetch('https://commons.wikimedia.org/w/api.php?format=json&formatversion=2&action=query&list=search&srnamespace=6&srlimit=20&srprop=&srsearch=' + encodeURIComponent(q(x) + ' filetype:bitmap'), { muteHttpExceptions: true, headers: { 'User-Agent': 'TravelHub/1.0 (https://github.com/Yachoung/TRAVEL-HUB; personal family use)' } });
        if (r.getResponseCode() !== 200) { stop = true; WMWHY = r.getResponseCode() + ' ' + String(r.getContentText()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 160); return null; } var j = JSON.parse(r.getContentText()); if (!j.query) { stop = true; WMWHY = r.getContentText().slice(0, 160); return null; }
        var n = sq_(clean(x.n)), t = (j.query.search || []).map(function (y) { return y.title.replace(/^File:/, ''); }).filter(function (y) { return /\.(?:jpe?g|png|webp)$/i.test(y) && !BAD.test(y); });
        return wmPick_(clean(x.n), t);
      });
    };
    var out = ask(list, function (x) { return clean(x.n) + ' nearcoord:1km,' + Number(x.lat).toFixed(5) + ',' + Number(x.lng).toFixed(5); });
    /* 很多照片沒寫拍攝座標：再用「完整名稱＋城市」找一次，說明裡兩個都要有 */
    var at = []; list.forEach(function (x, i) { if (out[i] === '' && x.c && clean(x.n).length > 2) at.push(i); });
    if (at.length) ask(at.map(function (i) { return list[i]; }), function (x) { return '"' + clean(x.n) + '" ' + clean(x.c).replace(/[市區区町]$/, ''); }).forEach(function (f, k) { out[at[k]] = f; });
    /* 文字搜尋太忙（常有）：改列出 500 公尺內的照片，檔名有這個名稱的才用。這條也不通就留到下次 */
    if (stop) { var no = false; out = out.map(function (f, i) {
      if (f !== null || no || list[i].lat == null) return f; Utilities.sleep(1500);
      var r = UrlFetchApp.fetch('https://commons.wikimedia.org/w/api.php?format=json&formatversion=2&action=query&list=geosearch&gsnamespace=6&gsradius=500&gslimit=300&gscoord=' + Number(list[i].lat).toFixed(5) + '%7C' + Number(list[i].lng).toFixed(5), { muteHttpExceptions: true, headers: { 'User-Agent': 'TravelHub/1.0 (https://github.com/Yachoung/TRAVEL-HUB; personal family use)' } });
      var j = r.getResponseCode() === 200 ? JSON.parse(r.getContentText()) : {}; if (!j.query) { no = true; WMWHY += '｜' + r.getResponseCode() + String(r.getContentText()).slice(0, 60); return null; }
      var n = sq_(clean(list[i].n)).toLowerCase(), hit = n.length < 3 ? [] : (j.query.geosearch || []).map(function (y) { return y.title.replace(/^File:/, ''); }).filter(function (t) { return /\.(?:jpe?g|png|webp)$/i.test(t) && !BAD.test(t) && sq_(t).toLowerCase().indexOf(n) >= 0; });
      return hit[0] || null;
    }); }
    return out;
  }
  /** 收集到的景點，維基百科那一頁沒有圖或對不到的，改到圖庫找。一次 6 個，找過記日期（q），90 天後再找 */
  function gaFind_() {
    var sh = gaSheet_(), t = today_(), jp = {}; readDocs_().rows.forEach(function (r) { if (r[1] === 'gather' && !r[5]) jp[r[0]] = /日本/.test(JSON.parse(r[3]).data.country || '') ? 'ja' : 'en'; });
    var todo = gaRows_(sh).filter(function (r) { if (r[1] !== 'sight' || r[8] || !r[9] || !jp[r[0]]) return false; var j = JSON.parse(r[9]); return !j.p && (!j.u || j.p === '') && (!j.q || days_(j.q, t) >= 90); }); if (todo.length > 6) { var at = Math.floor(Date.now() / 6e5) * 6 % todo.length; todo = todo.concat(todo).slice(at, at + 6); } if (!todo.length || WMWHY) return null;
    var list = todo.map(function (r) { use_('g.basic'); var j = gplaces_('places/' + encodeURIComponent(r[2]) + '?languageCode=' + jp[r[0]], null, 'displayName,location', 'get'); return { n: (j.displayName || {}).text || '', lat: (j.location || {}).latitude, lng: (j.location || {}).longitude, c: r[4] }; });
    var got = wmFind_(list), out = [];
    gaWrite_(sh, function (rows) {
      todo.forEach(function (x, k) { out.push(list[k].n + ' → ' + got[k]); if (got[k] === null) return;
        rows.forEach(function (r, i) { if (r[0] !== x[0] || r[1] !== x[1] || r[2] !== x[2]) return; var j = JSON.parse(r[9] || '{}'); j.p = got[k]; j.q = t; sh.getRange(i + 2, 10, 1, 1).setValues([[JSON.stringify(j)]]); }); });
    });
    return out;
  }
  /** 收藏裡沒有照片也沒有截圖的景點補照片：先用收集到的、景點庫的，再到圖庫找。一次 6 個；餐廳、住宿不找（容易拿錯） */
  function plPics_() {
    var t = today_(), P = PropertiesService.getScriptProperties(), tried = JSON.parse(P.getProperty('pl_pics') || '{}'), keep = {}, todo = [];
    readDocs_().rows.forEach(function (r) {
      if (r[1] !== 'place' || r[5]) return; var d = JSON.parse(r[3]), x = d.data || {}; if (x.img || (x.shots || []).length || !x.name || /餐廳|咖啡|甜點|住宿|飯店/.test(x.type || '')) return;
      if (tried[d.id] && days_(tried[d.id], t) < 90) { keep[d.id] = tried[d.id]; return; } todo.push(d);
    });
    if (!todo.length) return null; todo = todo.slice(0, 6);
    var ga = {}; gaRows_(gaSheet_()).forEach(function (r) { if (r[1] === 'sight' && r[9]) { var j = JSON.parse(r[9]); if (j.p) ga[r[2]] = j.p; } });
    var sh = SpreadsheetApp.openById(PLACES_SHEET).getSheetByName('景點'), n = sh.getLastRow(), lib = n > 1 ? sh.getRange(2, 1, n - 1, 15).getValues() : [], got = {}, ask = [];
    todo.forEach(function (d) {
      var x = d.data; if (x.gid && ga[x.gid]) { got[d.id] = wmUrl_(ga[x.gid]); return; }
      var h = lib.filter(function (r) { return r[11] && ((x.wd && r[0] === x.wd) || (x.gid && r[14] === x.gid) || (x.lat != null && r[7] && km2_(x.lat, x.lng, r[7], r[8]) < 1 && [r[1], r[2]].some(function (y) { return y && (sq_(y) === sq_(x.name) || sq_(y) === sq_(x.gname || x.name)); }))); })[0];
      if (h) got[d.id] = String(h[11]).replace(/^http:/, 'https:') + '?width=330'; else if (x.lat != null && x.lng != null) ask.push(d); else keep[d.id] = t;
    });
    if (ask.length) {
      var list = ask.map(function (d) { var x = d.data, n = x.ja || x.name; if (x.gid && /日本/.test(x.country || '')) try { use_('g.basic'); n = (gplaces_('places/' + encodeURIComponent(x.gid) + '?languageCode=ja', null, 'displayName', 'get').displayName || {}).text || n; } catch (e) {} return { n: n, lat: x.lat, lng: x.lng, c: x.city || '' }; });
      wmFind_(list).forEach(function (f, i) { if (f) got[ask[i].id] = wmUrl_(f); else if (f === '') keep[ask[i].id] = t; });
    }
    var ids = Object.keys(got); if (ids.length) plSet_(got); P.setProperty('pl_pics', JSON.stringify(Object.keys(keep).sort(function (a, b) { return keep[b] < keep[a] ? -1 : 1; }).slice(0, 150).reduce(function (o, k) { o[k] = keep[k]; return o; }, {})));
    return todo.map(function (d) { return d.data.name + ' → ' + (got[d.id] || ''); });
  }
  /** 只改收藏的照片欄位，走一般的同步合併，不會蓋掉正在改的內容 */
  function plSet_(got) {
    var T = readDocs_(), docs = [];
    Object.keys(got).forEach(function (id) { var i = T.index[id]; if (i === undefined || T.rows[i][5]) return; var o = JSON.parse(T.rows[i][3]); docs.push(Object.assign({}, o, { v: o.v + 1, updated: Date.now(), data: Object.assign({}, o.data, { img: got[id] }), base: { v: o.v, data: o.data } })); });
    return docs.length ? API['sync.push']({ docs: docs }, { role: 'owner' }) : null;
  }
  /** 一個地區收集一輪：餐廳、購物、景點各查一次（字詞和城市每天輪流），飯店看日期決定要不要查 */
  function gaRound_(doc) {
    var d = doc.data, p = PropertiesService.getScriptProperties(), nk = 'ga_n_' + doc.id, n = Number(p.getProperty(nk) || 0), sh = gaSheet_(), rows = gaRows_(sh), out = { added: {}, errors: [] };
    var areas = (d.areas || []).filter(Boolean); if (!areas.length) areas = [d.name];
    var W = GA_WORDS[/日本/.test(d.country || '') ? 'jp' : 'all'], u = usage_()['g.local'], area = areas[n % areas.length];
    /* 先把每個地方的「必去景點」抓完，再往下找其他景點，餐廳和購物穿插著找（使用者 2026-12-27） */
    var tk = 'ga_top_' + doc.id, mk = 'ga_j_' + doc.id, top = JSON.parse(p.getProperty(tk) || '[]'), m = Number(p.getProperty(mk) || 0), jobs = areas.filter(function (x) { return top.indexOf(x) < 0; }).slice(0, 3).map(function (x) { return { k: 'sight', area: x, w: W.sight[0], top: true }; });
    while (jobs.length < 3) {
      var q = m % 4, turn = Math.floor(m / (4 * areas.length)), k0 = ['sight', 'eat', 'sight', 'shop'][q], rest = W.sight.length - 1;
      jobs.push({ k: k0, area: areas[Math.floor(m / 4) % areas.length], w: k0 === 'sight' ? W.sight[1 + (turn * 2 + q / 2) % rest] : W[k0][turn % W[k0].length] }); m++;
    }
    var names = {};
    jobs.forEach(function (o) {
      try {
        if (u.used + 3 > 600) throw new Error('這個月 Google 免費次數快用完，先停到下個月');   // 留 200 次給排行程用
        use_('g.local');
        var j = gplaces_('places:searchText', { textQuery: [d.country, o.area, o.w].filter(function (x, i, l) { return x && l.indexOf(x) === i; }).join(' '), languageCode: 'zh-TW', maxResultCount: 20 }, 'places.id,places.displayName,places.location,places.rating,places.userRatingCount,places.businessStatus,places.primaryType');
        var l = (j.places || []).filter(function (x) { return !/^CLOSED/.test(x.businessStatus || '') && (x.rating || 0) >= 3.8 && (x.userRatingCount || 0) >= 50 && !/lodging|hotel|parking|travel_agency|tour_operator|tour_agency/.test(x.primaryType || ''); })
          .map(function (x) { return { id: x.id, s: Math.round(x.rating * Math.log(1 + x.userRatingCount) * 10) / 10, n: (x.displayName || {}).text || '', at: x.location || {} }; }).sort(function (a, b) { return b.s - a.s; }).slice(0, o.top ? 20 : 12);
        if (o.k === 'sight') l.forEach(function (x) { if (x.n) names['gn_' + x.id] = JSON.stringify({ n: x.n, lat: x.at.latitude, lng: x.at.longitude }); });
        out.added[o.k] = (out.added[o.k] || 0) + gaWrite_(sh, function (now) { rows = now; return l.reduce(function (c, x) { return c + gaPut_(sh, rows, doc.id, o.k, x.id, o.w, o.area, x.s, '', o.top); }, 0); });
        if (o.top) top.push(o.area);
      } catch (e) { out.errors.push(String(e.message || e)); }
    });
    if (Object.keys(names).length) try { CacheService.getScriptCache().putAll(names, 21600); } catch (e) {}   // 店名只放 6 小時的暫存，給找維基百科用
    p.setProperty(tk, JSON.stringify(top)); p.setProperty(mk, String(m));
    var left = d.start ? days_(today_(), d.start) : -1, hk = 'ga_h_' + doc.id, last = p.getProperty(hk) || '';
    if (d.start && d.end && left > 0 && left <= 330 && d.lat != null && (!last || days_(last, today_()) >= (left <= 60 ? 1 : 3))) {
      try {
        var bs = (d.bases || []).filter(function (b) { return b.lat != null && b.ci && b.co; }), hn = Number(p.getProperty('ga_hn_' + doc.id) || 0), b = bs.length ? bs[hn % bs.length] : { lat: d.lat, lng: d.lng, ci: d.start, co: d.end, city: areas[0] };
        var r = API['hotels.search']({ lat: b.lat, lng: b.lng, city: b.city || area, country: d.country, ci: b.ci, co: b.co, adults: d.adults || 2 }, { role: 'owner' });
        out.added.hotel = gaWrite_(sh, function (now) { rows = now; return r.hotels.filter(function (h) { return h.name && h.price && (h.rating || 0) >= 3.8 && (h.km == null || h.km < 8); }).slice(0, 12).reduce(function (c, h) {
          var old = rows.filter(function (x) { return x[0] === doc.id && x[1] === 'hotel' && x[2] === h.name; })[0], hist = old ? (JSON.parse(old[9] || '{}').hist || []) : [];
          hist = hist.filter(function (x) { return x[0] !== today_(); }).concat([[today_(), h.price]]).slice(-40);
          return c + gaPut_(sh, rows, doc.id, 'hotel', h.name, '', b.city || area, Math.round((h.rating || 0) * Math.log(1 + (h.reviews || 0)) * 10) / 10,
            JSON.stringify({ name: h.name, price: h.price, rating: h.rating, reviews: h.reviews, cls: h.cls, station: h.station, img: h.img, link: h.link, lat: h.lat, lng: h.lng, ci: b.ci, co: b.co, hist: hist }));
        }, 0); });
        p.setProperty(hk, today_()); p.setProperty('ga_hn_' + doc.id, String(hn + 1));   // 住宿輪流有自己的次數，不跟每天幾輪綁在一起
      } catch (e) { out.errors.push('飯店：' + String(e.message || e)); }
    }
    p.setProperty(nk, String(n + 1)); p.setProperty('ga_d_' + doc.id, today_() + '|' + (gaTimes_(p, doc.id) + 1)); p.setProperty('ga_r_' + doc.id, JSON.stringify({ at: today_(), added: out.added, errors: out.errors.slice(0, 3) }));
    return out;
  }
  /** 這個地區今天做了幾輪 */
  function gaTimes_(p, id) { var c = String(p.getProperty('ga_d_' + id) || '').split('|'); return c[0] === today_() ? Number(c[1]) || 1 : 0; }
  /* 每天總共 4 輪（一輪 3 次 Google 搜尋，一個月約 370 次，在免費額度內），收集中的地區平分：只選一個就全部給它（使用者 2026-12-27：想改抓瑞士） */
  var GA_DAY = 4;
  /** 每天凌晨 4 點後，每 10 分鐘做一輪，做完就等明天 */
  function gaDaily_() {
    var p = PropertiesService.getScriptProperties(), t = today_(); if (p.getProperty('ga_all') === t || Number(Utilities.formatDate(new Date(), 'Asia/Taipei', 'H')) < 4) return { idle: true };
    var list = readDocs_().rows.filter(function (r) { return r[1] === 'gather' && !r[5]; }).map(function (r) { return JSON.parse(r[3]); }).filter(gaActive_).slice(0, 3);   // 最多 3 個地區，免費次數才夠
    var each = Math.max(1, Math.floor(GA_DAY / Math.max(1, list.length))), next = list.filter(function (d) { return gaTimes_(p, d.id) < each; })[0];
    if (!next) { p.setProperty('ga_all', t); return { done: list.length }; }
    return { target: next.id, r: gaRound_(next) };
  }
  /** 收集到的景點補介紹：只用維基百科原文（附連結），由 AI 判斷是不是同一個地方、濃縮成中文。一次 6 個；找不到就空著，30 天後再找 */
  var GA_INTRO = ['下面是幾個景點，和各自附近的維基百科條目。請判斷哪一個條目講的就是這個景點，並用那個條目的內容寫介紹。只回 JSON：{"a":[{"i":0,"k":1,"t":"介紹"}]}',
    '規則：1. k 是條目編號；沒有一個是同一個地方就寫 -1，t 留空。條目講的是整個城市、行政區、車站或旁邊的別的景點，都算不是。',
    '2. t 用繁體中文（台灣用語）40～90 字：這是什麼地方、有什麼特色、到現場看什麼。只用條目原文有的內容，不要補充，不要寫票價、時間、交通。'].join('\n');
  function gaIntro_(only) {
    var sh = gaSheet_(), rows = gaRows_(sh), live = {}, cache = CacheService.getScriptCache(), t = today_();
    readDocs_().rows.forEach(function (r) { if (r[1] === 'gather' && !r[5]) { var g = JSON.parse(r[3]); if (gaActive_(g)) live[g.id] = g; } });
    var todo = rows.map(function (r, i) { return { r: r, i: i, d: live[r[0]] }; }).filter(function (x) {
      if (!x.d || x.r[1] !== 'sight' || x.r[8] || (only && x.r[0] !== only)) return false; if (!x.r[9]) return true;
      var j = JSON.parse(x.r[9]); return !j.i && days_(j.at, t) >= 30;
    }).sort(function (a, b) { return (/^必去/.test(b.r[3]) - /^必去/.test(a.r[3])) || b.r[5] - a.r[5]; }), total = todo.length; todo = todo.slice(0, 6); if (!todo.length) return null;
    todo.forEach(function (x) {
      var c = cache.get('gn_' + x.r[2]); if (c) { x.p = JSON.parse(c); return; }
      use_('g.basic'); var j = gplaces_('places/' + encodeURIComponent(x.r[2]) + '?languageCode=zh-TW', null, 'displayName,location', 'get'); x.p = { n: (j.displayName || {}).text || '', lat: (j.location || {}).latitude, lng: (j.location || {}).longitude };
    });
    var req = [], UA = { 'User-Agent': 'TravelHub/1.0 (personal family use; https://github.com/Yachoung/TRAVEL-HUB)' };
    todo.forEach(function (x) {
      x.c = []; if (!x.p.n || x.p.lat == null) return;
      ['zh', /日本/.test(x.d.data.country || '') ? 'ja' : 'en'].forEach(function (lg) {
        var b = 'https://' + lg + '.wikipedia.org/w/api.php?format=json&formatversion=2&action=query&prop=extracts%7Ccoordinates&exintro=1&explaintext=1&exlimit=max&colimit=max';
        req.push({ x: x, lg: lg, url: b + '&generator=geosearch&ggsradius=700&ggslimit=8&ggscoord=' + x.p.lat + '%7C' + x.p.lng });
        req.push({ x: x, lg: lg, far: 15, url: b + '&generator=search&gsrlimit=3&gsrsearch=' + encodeURIComponent(x.p.n) });
      });
    });
    if (req.length) UrlFetchApp.fetchAll(req.map(function (q) { return { url: q.url, muteHttpExceptions: true, headers: UA }; })).forEach(function (r, i) {
      var q = req[i]; if (r.getResponseCode() !== 200) { q.x.busy = true; return; }
      ((JSON.parse(r.getContentText()).query || {}).pages || []).forEach(function (g) {
        var c = (g.coordinates || [])[0]; if (!g.extract || g.extract.length < 40 || (q.far && (!c || km2_(c.lat, c.lon, q.x.p.lat, q.x.p.lng) > q.far))) return;
        if (!q.x.c.some(function (y) { return y.lg === q.lg && y.t === g.title; })) q.x.c.push({ lg: q.lg, t: g.title, e: g.extract.slice(0, 500), s: sim_(g.title, q.x.p.n) });
      });
    });
    todo.forEach(function (x) { x.c.sort(function (a, b) { return b.s - a.s; }); x.c = x.c.slice(0, 7); });
    var ask = todo.filter(function (x) { return x.c.length && !x.busy; }), a = {};
    if (ask.length) {
      use_('ai.bulk');
      (gemini_([{ text: GA_INTRO + '\n\n' + ask.map(function (x, k) { return '### 景點 ' + k + '：' + x.p.n + '（' + [x.d.data.country, x.r[4]].join(' ') + '）\n' + x.c.map(function (c, n) { return '[' + n + '] ' + c.t + '：' + c.e; }).join('\n'); }).join('\n\n') }], { fast: true, only: true }).data.a || []).forEach(function (o) { a[Number(o.i)] = o; });
    }
    var n = 0;
    todo.forEach(function (x) {
      if (x.busy) return; var k = ask.indexOf(x), o = k < 0 ? null : a[k], c = o && x.c[Number(o.k)], tx = c ? trad_(String(o.t || '')).trim().slice(0, 140) : ''; if (k >= 0 && !o) return;
      x.r[9] = JSON.stringify(tx.length >= 15 ? { i: tx, u: 'https://' + c.lg + '.wikipedia.org/wiki/' + encodeURIComponent(c.t.replace(/ /g, '_')), at: t } : { i: '', at: t }); if (tx.length >= 15) n++; x.ok = true;
    });
    gaWrite_(sh, function (rows) { todo.forEach(function (x) { if (x.ok) rows.forEach(function (r, i) { if (r[0] === x.r[0] && r[1] === x.r[1] && r[2] === x.r[2]) sh.getRange(i + 2, 10, 1, 1).setValues([[x.r[9]]]); }); }); });
    return { wrote: n, looked: todo.length, left: total - todo.length };
  }
  /* ---------- 名產庫：每天 2 個城市，記各地可以買回家的名產（使用者 2026-12-28） ----------
   * 來源只用可以自由使用的：維基百科（日本各縣的土產點心和國家指定工藝品、各國的點心分類）、維基導遊的 Buy／Eat，加上全家收藏的影片裡提到的商品。
   * 不用 Reddit（2025-11 起要審核，2026-10-31 起不收新申請）、不抓部落格。AI 只負責翻譯和分類，每一項都要在原文找得到。
   * 工作表 special 只記「有哪些名產」；要買、已買記在各自的伴手禮清單（souvenir），更新名產不會動到。 */
  var SP_COLS = 16;   // id, country, city, cat, name, local, why, where, made, carry, src, first, last, hide, pick, img（照片 {f 維基檔名, id Drive 編號, by 作者, lic 授權, x 失敗次數}）
  var SP_CAT = ['零食', '特色產品', '手工藝品', '當地品牌'], SP_DAY = 2, SP_TRY = 4;
  /* 手工藝品只收平價、小件的（使用者 2026-12-28）。一定要選得出下面其中一種小東西才收；大件、貴重的直接不要。來源沒有價錢，所以是照種類判斷 */
  var SP_SMALL = '小碟、杯子、小碗、筷子、筷架、湯匙、扇子、手帕、頭巾、襪子、零錢包、小布包、書籤、明信片、便條紙、磁鐵、吊飾、鑰匙圈、胸針、耳環、髮飾、手環、杯墊、桌巾、小盒子、香皂、蠟燭、線香、小玩偶、小擺飾、木頭玩具、餅乾模、鈴鐺、口簧琴、童玩'.split('、');
  var SP_BIG = /家具|箪笥|衣櫃|櫃子|桌子|椅子|佛壇|仏壇|神轎|屏風|地毯|絨毯|掛毯|和服|着物|韓服|訂製|西裝|長袍|石灯籠|石燈籠|石材|石工|瓦$|障子|欄間|榻榻米|畳|大鼓|太鼓|和傘|珠寶|鑽石|寶石|黃金|古董|手錶|名錶|皮草|盔甲|刀劍|日本刀|\b(?:furniture|carpets?|rugs?|kilims?|tapestr\w+|kimonos?|hanbok|suits?|jewel\w*|diamonds?|gold|antiques?|watch(?:es)?|furs?|swords?|chandeliers?|paintings?)\b/i;
  /* 城市 → [國家, 維基導遊英文名, 日本的縣]。行程裡有、這裡沒有的城市會自己去維基百科查 */
  var SP_CITY = (function () {
    var o = {};
    ('日本:東京 Tokyo 東京都,京都 Kyoto 京都府,大阪 Osaka 大阪府,札幌 Sapporo 北海道,小樽 Otaru 北海道,函館 Hakodate 北海道,高松 Takamatsu 香川県,松山 Matsuyama 愛媛県,福岡 Fukuoka 福岡県,沖繩 Naha 沖縄県,名古屋 Nagoya 愛知県,金澤 Kanazawa 石川県,廣島 Hiroshima 広島県,神戶 Kobe 兵庫県,奈良 Nara 奈良県,仙台 Sendai 宮城県,青森 Aomori 青森県,盛岡 Morioka 岩手県,橫濱 Yokohama 神奈川県,熊本 Kumamoto 熊本県,長崎 Nagasaki 長崎県,鹿兒島 Kagoshima 鹿児島県,別府 Beppu 大分県,岡山 Okayama 岡山県,高知 Kochi 高知県,德島 Tokushima 徳島県,高山 Takayama 岐阜県,富山 Toyama 富山県,靜岡 Shizuoka 静岡県,伊勢 Ise 三重県' +
      ';韓國:首爾 Seoul,釜山 Busan,慶州 Gyeongju,全州 Jeonju;越南:河內 Hanoi,峴港 Da_Nang,會安 Hoi_An,胡志明市 Ho_Chi_Minh_City;泰國:曼谷 Bangkok,清邁 Chiang_Mai,普吉 Phuket;新加坡:新加坡 Singapore;馬來西亞:吉隆坡 Kuala_Lumpur,檳城 George_Town_(Malaysia),馬六甲 Malacca;印尼:峇里島 Bali' +
      ';奧地利:維也納 Vienna,薩爾斯堡 Salzburg;德國:慕尼黑 Munich,柏林 Berlin;捷克:布拉格 Prague;瑞士:蘇黎世 Zurich,琉森 Lucerne;法國:巴黎 Paris,里昂 Lyon;義大利:羅馬 Rome,佛羅倫斯 Florence,威尼斯 Venice,米蘭 Milan;英國:倫敦 London,愛丁堡 Edinburgh;西班牙:巴塞隆納 Barcelona,馬德里 Madrid;葡萄牙:里斯本 Lisbon,波多 Porto;荷蘭:阿姆斯特丹 Amsterdam;比利時:布魯塞爾 Brussels;匈牙利:布達佩斯 Budapest;土耳其:伊斯坦堡 Istanbul' +
      ';美國:紐約 New_York_City,舊金山 San_Francisco,洛杉磯 Los_Angeles;加拿大:溫哥華 Vancouver,多倫多 Toronto;澳洲:雪梨 Sydney,墨爾本 Melbourne;紐西蘭:奧克蘭 Auckland,皇后鎮 Queenstown_(New_Zealand);菲律賓:馬尼拉 Manila,宿霧 Cebu_City;柬埔寨:暹粒 Siem_Reap;希臘:雅典 Athens;波蘭:克拉科夫 Kraków;克羅埃西亞:杜布羅夫尼克 Dubrovnik;丹麥:哥本哈根 Copenhagen;瑞典:斯德哥爾摩 Stockholm;挪威:奧斯陸 Oslo;芬蘭:赫爾辛基 Helsinki;冰島:雷克雅維克 Reykjavík;摩洛哥:馬拉喀什 Marrakech;台灣:台北 Taipei,花蓮 Hualien,澎湖 Penghu').split(';').forEach(function (g) {
      var c = g.split(':'); c[1].split(',').forEach(function (x) { var p = x.split(' '); o[p[0]] = [c[0], p[1], p[2] || '']; });
    });
    return o;
  })();
  /* 國家 → [維基導遊的國家頁, 維基百科的點心、當地品牌分類]。每個國家記成「奧地利全國」一份，各城市共用。日本的點心用縣，這裡只抓品牌 */
  var SP_NAT = { 日本: ['', 'Clothing brands of Japan'], 韓國: ['South Korea', 'Korean confectionery|South Korean snack foods|Korean handicrafts|Clothing brands of South Korea|Cosmetics brands of South Korea'], 越南: ['Vietnam', 'Vietnamese snack foods'], 泰國: ['Thailand', 'Thai desserts and snacks|Clothing companies of Thailand'], 新加坡: ['Singapore', ''], 馬來西亞: ['Malaysia', 'Malaysian snack foods'], 印尼: ['Indonesia', 'Indonesian snack foods'], 奧地利: ['Austria', 'Austrian confectionery'], 德國: ['Germany', 'German confectionery|Clothing brands of Germany'], 捷克: ['Czech Republic', ''], 瑞士: ['Switzerland', 'Swiss confectionery|Clothing companies of Switzerland'], 法國: ['France', 'French confectionery|Clothing brands of France'], 義大利: ['Italy', 'Italian confectionery|Clothing brands of Italy'], 英國: ['United Kingdom', 'British confectionery|Clothing brands of the United Kingdom'], 西班牙: ['Spain', 'Spanish confectionery|Clothing brands of Spain'], 葡萄牙: ['Portugal', 'Portuguese confectionery|Clothing brands of Portugal'], 荷蘭: ['Netherlands', 'Dutch confectionery|Clothing brands of the Netherlands'], 比利時: ['Belgium', 'Belgian confectionery|Clothing brands of Belgium'], 匈牙利: ['Hungary', 'Hungarian confectionery'], 土耳其: ['Turkey', 'Turkish confectionery|Clothing brands of Turkey'], 美國: ['United States of America', 'American confectionery|Clothing brands of the United States'], 加拿大: ['Canada', 'Canadian confectionery|Clothing brands of Canada'], 澳洲: ['Australia', 'Australian confectionery|Clothing brands of Australia'], 紐西蘭: ['New Zealand', 'New Zealand confectionery|Clothing companies of New Zealand'], 菲律賓: ['Philippines', 'Clothing brands of the Philippines'], 柬埔寨: ['Cambodia', ''], 希臘: ['Greece', ''], 波蘭: ['Poland', ''], 克羅埃西亞: ['Croatia', 'Clothing brands of Croatia'], 丹麥: ['Denmark', 'Clothing brands of Denmark'], 瑞典: ['Sweden', 'Clothing brands of Sweden'], 挪威: ['Norway', 'Clothing companies of Norway'], 芬蘭: ['Finland', ''], 冰島: ['Iceland', ''], 摩洛哥: ['Morocco', ''], 台灣: ['Taiwan', 'Taiwanese confectionery|Clothing brands of Taiwan'] };
  /** 排隊順序：各國輪流，不會先抓完日本才輪到別國（使用者 2026-12-28：不要只有日本） */
  function spOrder_() {
    var g = {}, out = []; Object.keys(SP_CITY).forEach(function (c) { var n = SP_CITY[c][0]; (g[n] = g[n] || (SP_NAT[n] ? [n + '全國'] : [])).push(c); });
    for (var i = 0, more = true; more; i++) { more = false; Object.keys(g).forEach(function (n) { if (g[n][i]) { out.push(g[n][i]); more = true; } }); } return out;
  }
  function spSheet_() { var sh = sheet_('special'); if (!sh) { sh = ss_().insertSheet('special'); sh.appendRow(['id', 'country', 'city', 'cat', 'name', 'local', 'why', 'where', 'made', 'carry', 'src', 'first', 'last', 'hide', 'pick', 'img']); } return sh; }
  function spRows_(sh) { var n = sh.getLastRow(); return n < 2 ? [] : sh.getRange(2, 1, n - 1, SP_COLS).getValues(); }
  function spJson_(k) { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(k) || '{}'); } catch (e) { return {}; } }
  function spSave_(k, o) { PropertiesService.getScriptProperties().setProperty(k, JSON.stringify(o)); }
  function spName_(c) { c = String(c || '').trim(); if (SP_CITY[c]) return c; var s = c.replace(/[市縣县府]$/, ''); return s.length >= 2 ? s : c; }
  /** 攜帶提醒。用程式判斷，不讓 AI 決定能不能帶：寧可多提醒。規定來源：防檢署（2026-03 說明，2026-12-28 查） */
  function spCarry_(cat, name, local, kinds) {
    var t = name + ' ' + local, k = kinds || [], has = function (x) { return k.indexOf(x) >= 0; }, out = [];
    if (cat === '當地品牌') return []; var food = cat !== '手工藝品', clean = t.replace(/牛[奶乳軋]|鶏卵|雞蛋|雞卵|蝸牛|牛皮/g, '');
    if (food && (has('meat') || /肉|牛|豚|豬|猪|鶏|雞|鴨|鵝|ハム|ソーセージ|ベーコン|火腿|香腸|\b(?:ham|sausage|salami|bacon|beef|pork|chicken|duck|jerky|speck|jam[oó]n|prosciutto)\b/i.test(clean))) out.push('含肉，不能帶回台灣');
    if (food && has('egg')) out.push('蛋沒全熟，不能帶回台灣');
    if (food && has('fruit') && !/醬|凍|乾|糖|汁|酒|油|醋|茶|餅|糕|ジャム|ゼリー|ジュース|ドライ|\b(?:jam|jelly|dried|juice|candied|tea|syrup)\b|marmelade/i.test(t)) out.push('生鮮蔬果，不能帶回台灣');
    if (has('cold')) out.push('要冷藏');
    if ((has('liquid') && !/麵|うどん|そうめん|udon|noodle/i.test(t)) || (cat === '特色產品' && /酒|醬油|醤油(?: |$)|油(?: |$)|オイル|ソース|ワイン|ビール|\b(?:wine|beer|oil|sauce|vinegar|liqueur|whisky|brandy|sake|syrup)\b/i.test(t))) out.push('液體，要托運');
    if ((has('fragile') && !/皂|蠟燭|soap|candle/i.test(t)) || (!food && /焼$|燒$|陶|磁|瓷|ガラス|玻璃|水晶|\b(?:pottery|ceramics?|porcelain|glass|crystal)\b/i.test(t))) out.push('易碎');
    return out;
  }
  /** 放進名產庫。同一個城市、名稱很像的算同一項：只補空白、加來源、更新日期；你們按過的「不要」不會被改掉 */
  function spPut_(sh, rows, x) {
    var t = today_(), nl = norm_(x.local), nn = norm_(x.name), hit = -1;
    for (var i = 0; i < rows.length && hit < 0; i++) {
      var r = rows[i]; if (r[2] !== x.city) continue; var a = norm_(r[5]), b = norm_(r[4]);
      if ((nl && a && (a === nl || spNear_(a, nl))) || (nn && b && b === nn) || (nl && b === nl) || (nn && a === nn)) hit = i;
    }
    if (hit >= 0) {
      var o = rows[hit], src = JSON.parse(o[10] || '[]');
      (x.src || []).forEach(function (s) { if (!src.some(function (q) { return q.url === s.url; })) src.push(s); });
      [[5, 'local'], [6, 'why'], [7, 'where'], [8, 'made'], [14, 'pick'], [15, 'img']].forEach(function (m) { if (!o[m[0]] && x[m[1]]) o[m[0]] = x[m[1]]; });
      var c = o[9] ? String(o[9]).split('、') : []; (x.carry || []).forEach(function (q) { if (c.indexOf(q) < 0) c.push(q); });
      o[9] = c.join('、'); o[10] = JSON.stringify(src.slice(0, 8)); o[12] = t; sh.getRange(hit + 2, 1, 1, SP_COLS).setValues([o]); return 0;
    }
    var n = [newId_('spc'), x.country, x.city, x.cat, x.name, x.local, x.why || '', x.where || '', x.made || '', (x.carry || []).join('、'), JSON.stringify((x.src || []).slice(0, 8)), t, t, '', x.pick || '', x.img || ''];
    sh.appendRow(n); rows.push(n); return 1;
  }
  /** 只差一兩個字的寫法（坊っちゃん団子／坊ちゃん団子）。「羊羹」和「薄墨羊羹」這種包含關係不算同一項 */
  function spNear_(a, b) {
    var s = a.length < b.length ? a : b, l = s === a ? b : a; if (s.length >= 8 && /^[a-z\u00c0-\u024f]+$/.test(l) && l.indexOf(s) >= 0) return true;   // Mozartkugel／Salzburger Mozartkugeln
    return a.length >= 4 && b.length >= 4 && Math.abs(a.length - b.length) <= 1 && a.charAt(0) === b.charAt(0) && a.slice(-1) === b.slice(-1) && sim_(a, b) >= 0.7; }
  /** 沒有列在表裡的城市：到維基百科查英文名和（日本的）縣 */
  function spCity_(city, country) {
    var nat = /^(.+)全國$/.exec(city); if (nat) return { country: nat[1], nat: SP_NAT[nat[1]] || null, en: '', pref: '' };
    if (SP_CITY[city]) return { country: SP_CITY[city][0], en: SP_CITY[city][1], pref: SP_CITY[city][2] };
    var out = { country: country || '', en: '', pref: '' };
    var p = ((getJson_('https://zh.wikipedia.org/w/api.php?format=json&formatversion=2&action=query&prop=langlinks&lllang=en&redirects=1&titles=' + encodeURIComponent(city)).query || {}).pages || [])[0];
    out.en = String((((p || {}).langlinks || [])[0] || {}).title || '').replace(/,.*$/, '').replace(/ /g, '_');
    if (/日本/.test(out.country)) {
      ((getJson_('https://ja.wikipedia.org/w/api.php?format=json&formatversion=2&action=query&prop=extracts&exintro=1&explaintext=1&exlimit=max&exchars=200&redirects=1&titles=' + [city + '市', city + '町', city].map(encodeURIComponent).join('%7C')).query || {}).pages || []).some(function (q) {
        var m = String(q.extract || '').match(/(北海道|東京都|(?:京都|大阪)府|(?:神奈川|和歌山|鹿児島)県|[\u4e00-\u9fff]{2}県)/); if (m) out.pref = m[1]; return !!m;
      });
    }
    return out;
  }
  /** 一個城市的原文，每段都有名稱和網址 */
  function spTexts_(info) {
    var out = [], ja = 'https://ja.wikipedia.org/w/api.php?format=json&formatversion=2&action=', ex = 'query&prop=extracts&exintro=1&explaintext=1&exlimit=max&exchars=300&redirects=1', page = function (p) { return { name: '維基百科（日文）', url: 'https://ja.wikipedia.org/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_')), title: p.title, text: p.title + '：' + String(p.extract || '').trim() }; };
    netFail = false;
    if (info.pref) {
      ((getJson_(ja + ex + '&generator=categorymembers&gcmlimit=20&gcmnamespace=0&gcmtitle=' + encodeURIComponent('Category:' + info.pref + 'の土産菓子')).query || {}).pages || []).forEach(function (p) { if (String(p.extract || '').trim().length >= 12) out.push(page(p)); });
      var wt = String((getJson_(ja + 'parse&prop=wikitext&redirects=1&page=' + encodeURIComponent('日本の伝統工芸品の一覧')).parse || {}).wikitext || '');
      var sec = wt.split(/\n(?==+ *[^=\n]+ *=+)/).filter(function (s) { var h = (s.match(/^=+ *([^=\n]+?) *=+/) || [])[1]; return h && (h === info.pref || h === info.pref.replace(/[都府県]$/, '') || (info.pref === '北海道' && h === '北海道地方')); })[0] || '';
      var L = []; sec.replace(/'''\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]'''/g, function (m, a) { L.push(a); return m; });   // 粗體＝國家指定
      if (L.length) ((getJson_(ja + ex + '&titles=' + L.slice(0, 15).map(encodeURIComponent).join('%7C')).query || {}).pages || []).forEach(function (p) { if (String(p.extract || '').trim().length >= 12) out.push(page(p)); });
    }
    var voy = function (title, parts) {
      var v = ((getJson_('https://en.wikivoyage.org/w/api.php?format=json&formatversion=2&action=query&prop=extracts&explaintext=1&redirects=1&titles=' + encodeURIComponent(title.replace(/_/g, ' '))).query || {}).pages || [])[0];
      var body = String((v || {}).extract || '').split(/\n(?=== [^=])/);
      parts.forEach(function (s) {
        var x = body.filter(function (q) { return q.indexOf('== ' + s[0] + ' ==') === 0; })[0]; if (x) x = x.split(/\n(?====)/).filter(function (q) { return !/^=+ *(?:Money|ATMs?|Currency|Costs?|Tipping|Tax|Credit|Banks?|Banking|Bargaining|Cashless|Price|Acceptance|Opening|Exchange|Dietary|Restaurants|Etiquette)/i.test(q); }).join('\n');
        if (x && x.length > 80) out.push({ name: '維基導遊（英文）', url: 'https://en.wikivoyage.org/wiki/' + encodeURIComponent(v.title.replace(/ /g, '_')) + '#' + s[0], title: '', text: x.slice(0, s[1]) });
      });
    };
    if (info.en) voy(info.en, [['Buy', 6500], ['Eat', 3500]]);
    if (info.nat) {
      if (info.nat[0]) voy(info.nat[0], [['Buy', 8000]]);
      var en = 'https://en.wikipedia.org/', seen = {};
      info.nat[1].split('|').filter(Boolean).forEach(function (c) {
        ((getJson_(en + 'w/api.php?format=json&formatversion=2&action=query&prop=extracts&exintro=1&explaintext=1&exlimit=max&exchars=260&generator=search&gsrlimit=20&gsrsort=incoming_links_desc&gsrsearch=' + encodeURIComponent('incategory:"' + c + '"')).query || {}).pages || []).forEach(function (p) {   // 知名的先
          if (seen[p.title] || String(p.extract || '').length < 30 || /^List of/.test(p.title)) return; seen[p.title] = 1; out.push({ name: '維基百科（英文）', url: en + 'wiki/' + encodeURIComponent(p.title.replace(/ /g, '_')), title: p.title, text: p.title + '：' + p.extract });
        });
      });
    }
    return out;
  }
  var SP_ASK = ['下面是介紹「{city}」和附近地區的原文，每段前面有編號。請挑出旅客可以買回家的當地名產，只回 JSON：{"a":[{"s":0,"n":"中文品名","l":"原文品名","c":0,"t":"特色","w":"哪裡買","p":"產地","k":[],"m":"","q":"原文"}]}',
    '1. 只收有名字的商品：零食點心 c=0；茶、麵、調味料、酒、水果等食材或其他特產 c=1；陶器、織品、漆器等手工藝品 c=2；當地特有、可以去逛的品牌或商店（服飾、生活雜貨、文具、保養品、食品）c=3。',
    '2. 不收：製造公司本身、餐廳和路邊攤現吃的東西、冰淇淋、市場和百貨公司、動漫和電器、到處都有的一般商品、只寫得出「蠟燭」「香皂」「聖誕餅乾」這種沒有當地特色的泛稱。c=3 只收這個國家或城市自己的品牌，不收外國品牌、國際精品、台灣很常見的連鎖店、已經停業的。原文說同名的東西在各地都有、不是這裡的特產，也不收。',
    '3. s 是編號；l 照抄原文裡的當地語言或英文名稱；q 從那一段照抄 8～40 個字，證明有這項商品。不要用原文沒有的內容，找不到就空白。',
    '4. 原文是日文或英文，n、t、w、p 一定要翻成繁體中文（台灣用語），不可以照抄日文。t 用 15～45 字說是什麼、怎麼做、有什麼特色，只寫原文有的事實，不要加「深受歡迎」「甜美可口」「造型精美」這類原文沒有的形容。w、p 的外國地名寫中文。w 只寫原文提到的地點，沒寫就空白。p 是做這個東西的市或町，沒寫就空白。不要寫價錢、營業時間。',
    '5. k 只能放：meat（含肉）、egg（蛋沒全熟）、fruit（新鮮蔬果）、cold（要冷藏）、liquid（液體）、fragile（易碎）。原文看得出來才放。最多 30 項。',
    '6. 手工藝品（c=2）只收一般人會順手買、平價、可以放進手提包的小東西，m 從這些選最符合的一種：' + SP_SMALL.join('、') + '。選不出來、或本來就貴、體積大的（家具、和服、地毯、珠寶、古董、大型陶瓷），整項不要列。其他類的 m 空白。c=3 的 n 用大家常叫的名字（沒有中文名就寫原文），t 說賣什麼、是什麼風格。'].join('\n');
  function spAsk_(city, T) {
    if (!T.length) return [];
    use_('ai.bulk');
    var ask = [{ text: SP_ASK.replace('{city}', city) + '\n\n' + T.map(function (x, i) { return '### ' + i + '\n' + x.text; }).join('\n\n') }], seen = {}, ja, a, poor = function () { ja = a.filter(function (x) { return /[\u3040-\u30ff]{2}/.test(String(x.t || '')); }).length; return ja > a.length / 3 || (!a.length && T.length >= 3); };
    try { a = gemini_(ask, { fast: true, only: true }).data.a || []; } catch (e) { a = null; }
    if (!a || poor()) { a = gemini_(ask).data.a || []; poor(); }   // 快速模型忙線、回空的、沒翻譯：用一般模型再問一次
    if (ja > a.length / 3) throw new Error('AI 這次沒有翻成中文（' + a.length + ' 項），之後會再試');
    return a.map(function (x) {
      if (/[\u3040-\u30ff]{2}/.test(String(x.t || ''))) return null;   // 說明沒翻譯的不要
      var s = T[Number(x.s)], q = sq_(x.q), body = s && sq_(s.text), l = String(x.l || '').trim().slice(0, 60), n = trad_(String(x.n || '')).trim().slice(0, 40), t = trad_(String(x.t || '')).trim().slice(0, 80);
      if (!s || q.length < 6 || body.indexOf(q) < 0 || !n || t.length < 4) return null;            // 原文找不到就不要
      if (!l || body.toLowerCase().indexOf(sq_(l).toLowerCase()) < 0) l = s.title.replace(/ *\(.*\)$/, ''); if (!l) return null;
      if (/[0-9０-９,]+ *(?:日圓|円|元|歐元|美元|韓元)|\d{1,2}:\d{2}/.test(t)) return null;
      if (Number(x.c) === 2 && (SP_SMALL.indexOf(String(x.m || '').trim()) < 0 || SP_BIG.test(n + ' ' + l))) return null;   // 手工藝品：平價小件才收
      var k = norm_(l); if (seen[k]) return null; seen[k] = 1; var cat = SP_CAT[Number(x.c)] || SP_CAT[1];
      return { cat: cat, name: n, local: l, why: t, where: cat === SP_CAT[3] && /維基百科/.test(s.name) ? '' : trad_(String(x.w || '')).trim().slice(0, 40), made: trad_(String(x.p || '')).trim().slice(0, 20), carry: spCarry_(cat, n, l, x.k), pick: cat === SP_CAT[2] ? String(x.m).trim() : '', src: [{ name: s.name, url: s.url }] };
    }).filter(Boolean);
  }
  /** 全家收藏的影片、文章裡提到的商品：分析時就整理好了，直接用，不再問 AI */
  function spVideos_(city) {
    var out = [];
    readDocs_().rows.forEach(function (r) {
      if (r[1] !== 'source' || r[5]) return; var d = JSON.parse(r[3]).data || {}; if (String(d.city || '').indexOf(city) < 0 || !/^https?:/.test(d.url || '')) return;
      (d.souvenirs || []).forEach(function (x) {
        var n = String(x.name || '').trim().slice(0, 40); if (n.length < 2) return; var t = n + (x.note || '');
        var cat = /餅|糖|菓|巧克力|チョコ|仙貝|煎餅|蛋糕|羊羹|饅頭|团子|團子|軟糖|洋芋片|薯條/.test(t) ? '零食' : /燒$|焼$|陶|瓷|漆|織|染|和紙|木雕|扇|傘|手作|刺繡/.test(n) ? '手工藝品' : '特色產品'; if (cat === SP_CAT[2] && SP_BIG.test(n)) return;
        out.push({ cat: cat, name: n, local: '', why: String(x.note || '').slice(0, 80), where: String(x.where || '').slice(0, 40), made: '', carry: spCarry_(cat, n, '', []), src: [{ name: '收藏的' + (d.platform || '影片'), url: d.url }] });
      });
    });
    return out;
  }
  function spRound_(city, country) {
    city = spName_(city); var info = spCity_(city, country), T = spTexts_(info), busy = netFail, L = spAsk_(city, T).concat(spVideos_(city));
    if (!L.length && busy) throw new Error('維基百科現在沒有回應，之後會再試');
    if (!L.length && T.length >= 3) throw new Error('這次沒有整理出東西，之後會再試');   // 原文很多卻一項都沒有：不要記成找過了
    var sh = spSheet_(), rows = spRows_(sh), add = 0;
    L.forEach(function (x) { x.city = city; x.country = info.country || country || ''; add += spPut_(sh, rows, x); });
    if (!busy) { var c = spJson_('sp_city'); c[city] = today_(); spSave_('sp_city', c); }
    return { city: city, found: L.length, added: add, texts: T.length };
  }
  /** 輪到誰：還沒出發的旅程先（每 30 天更新），再來是沒抓過的熱門城市，最後是超過 180 天的 */
  function spNext_() {
    var done = spJson_('sp_city'), fail = spJson_('sp_fail'), t = today_(), old = function (c, n) { return !done[c] || days_(done[c], t) >= n; }, ok = function (c) { return !fail[c] || days_(fail[c], t) >= 3; }, trips = [];
    readDocs_().rows.forEach(function (r) {
      if ((r[1] !== 'trip' && r[1] !== 'gather') || r[5]) return; var d = JSON.parse(r[3]).data || {}; if (d.stage === 'review' || d.on === false || (d.start && d.start <= t)) return;
      var ns = String(d.country || '').split(/[、，,\/\s]+/).filter(Boolean), cs = (r[1] === 'trip' ? String(d.city || '').split(/[、，,\/・\s]+/) : d.areas || []).filter(Boolean).map(spName_);
      cs.forEach(function (c) { trips.push({ c: c, n: (SP_CITY[c] || [ns[0] || ''])[0], s: d.start || '9999' }); }); ns.forEach(function (n) { if (SP_NAT[n]) trips.push({ c: n + '全國', n: n, s: d.start || '9999' }); });
    });
    trips.sort(function (a, b) { return a.s < b.s ? -1 : a.s > b.s ? 1 : 0; });
    var hit = trips.filter(function (x) { return x.c.length >= 2 && x.c.length <= 12 && old(x.c, 30) && ok(x.c); })[0]; if (hit) return { city: hit.c, country: hit.n };
    var all = spOrder_().filter(ok), c = all.filter(function (x) { return !done[x]; })[0] || all.filter(function (x) { return old(x, 180); }).sort(function (a, b) { return done[a] < done[b] ? -1 : 1; })[0];
    return c ? { city: c, country: (SP_CITY[c] || [c.replace(/全國$/, '')])[0] } : null;
  }
  /** 手動找一個城市：這個國家還沒有「全國」那份，就一起找 */
  function spBoth_(city, country) {
    var r = spRound_(city, country), n = (SP_CITY[r.city] || [country])[0], k = n + '全國';
    if (SP_NAT[n] && r.city !== k && !spJson_('sp_city')[k]) try { var q = spRound_(k, n); r.found += q.found; r.added += q.added; } catch (e) { r.why = String(e.message || e).slice(0, 160); }
    return r;
  }
  function spImg_(v) { var m = null; try { m = JSON.parse(v || 'null'); } catch (e) {} return m && m.id ? { u: 'drive:' + m.id, by: m.by, lic: m.lic, f: m.f } : null; }
  /** 名產照片：從維基共享資源慢慢存到自己的 Drive（一次 8 張，中間停一下；對方說太快就下次再來）。只收可以自由使用的授權，作者和授權一起記 */
  function spPics_() {
    var sh = spSheet_(), todo = []; spRows_(sh).forEach(function (r, i) { var m = null; try { m = JSON.parse(r[15] || 'null'); } catch (e) {} if (m && m.f && !m.id && !(m.x >= 3)) todo.push({ i: i, id: r[0], m: m }); });
    if (!todo.length) return null; var L = todo.slice(0, 8), H = { muteHttpExceptions: true, headers: { 'User-Agent': 'TravelHub/1.0 (https://github.com/Yachoung/TRAVEL-HUB; personal family use) GoogleAppsScript/1.0' } }, ok = 0, folder = null, stop = '';
    var q = UrlFetchApp.fetch('https://commons.wikimedia.org/w/api.php?action=query&redirects=1&prop=imageinfo&iiprop=url%7Cextmetadata&iiextmetadatafilter=LicenseShortName%7CArtist&iiurlwidth=500&format=json&formatversion=2&titles=' + encodeURIComponent(L.map(function (x) { return 'File:' + x.m.f; }).join('|')), H);
    if (q.getResponseCode() !== 200) return { left: todo.length, why: '維基回應 ' + q.getResponseCode() };
    var j = JSON.parse(q.getContentText()).query || {}, key = function (s) { return String(s).replace(/_/g, ' ').normalize('NFC'); }, to = {}, info = {};
    (j.normalized || []).concat(j.redirects || []).forEach(function (n) { to[key(n.from)] = key(n.to); }); (j.pages || []).forEach(function (p) { if (p.imageinfo) info[key(p.title)] = p.imageinfo[0]; });
    L.forEach(function (x) {
      if (stop) return; var t = key('File:' + x.m.f), n = info[t] || info[to[t]] || info[to[to[t]]], e = (n && n.extmetadata) || {}, val = function (k) { return String((e[k] && e[k].value) || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 80); }, lic = val('LicenseShortName'), bad = function () { x.m.x = (x.m.x || 0) + 1; };
      if (!n || !/^(CC|Public domain|PD|No restrictions|Attribution|GFDL|FAL|KOGL)/i.test(lic)) bad();
      else {
        Utilities.sleep(1500); var r = UrlFetchApp.fetch(String(n.thumburl || n.url).replace(/\?.*$/, ''), H), c = r.getResponseCode();
        if (c === 429 || c >= 500) { stop = '維基回應 ' + c; return; }
        if (c !== 200) bad();
        else { folder = folder || DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FILES_FOLDER')); var f = folder.createFile(r.getBlob().setName(x.id + '.jpg')); f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); x.m = { f: x.m.f, id: f.getId(), by: val('Artist'), lic: lic }; ok++; }
      }
      sh.getRange(x.i + 2, 16).setValue(JSON.stringify(x.m));
    });
    var o = { saved: ok, left: todo.length - ok }; if (stop) o.why = stop; return o;
  }
  function spDaily_() {
    if (Number(Utilities.formatDate(new Date(), 'Asia/Taipei', 'H')) < 5) return null;
    var t = today_(), s = spJson_('sp_day'); if (s.at !== t) s = { at: t, ok: 0, n: 0 }; if (s.ok >= SP_DAY || s.n >= SP_TRY) return null;
    var x = spNext_(); s.n++; if (!x) { s.ok = SP_DAY; spSave_('sp_day', s); return null; } spSave_('sp_day', s);   // 先記次數：中途斷掉也不會一直重跑
    var f = spJson_('sp_fail');
    try { var r = spRound_(x.city, x.country); s.ok++; spSave_('sp_day', s); if (f[x.city]) { delete f[x.city]; spSave_('sp_fail', f); } return r; }
    catch (e) { f[x.city] = t; spSave_('sp_fail', f); return { city: x.city, why: String(e.message || e).slice(0, 160) }; }
  }
  /* ---------- 接口 ---------- */
  var API = {
    'ping': function () { return { pong: true, version: 99 }; },
    /* ---------- 名產庫 ---------- */
    /** 有哪些城市、各幾項、最後更新 */
    'sp.cities': function (a, who) {
      need_(who, 'viewer'); var o = {}, done = spJson_('sp_city');
      spRows_(spSheet_()).forEach(function (r) { if (r[13]) return; var k = r[2], x = o[k] = o[k] || { city: k, country: r[1], n: 0, at: done[k] || gaDate_(r[12]) }; x.n++; });
      Object.keys(done).forEach(function (k) { if (!o[k]) o[k] = { city: k, country: (SP_CITY[k] || [/全國$/.test(k) ? k.replace(/全國$/, '') : ''])[0], n: 0, at: done[k] }; });
      return { cities: Object.keys(o).map(function (k) { return o[k]; }) };
    },
    'sp.list': function (a, who) {
      need_(who, 'viewer');
      return { items: spRows_(spSheet_()).filter(function (r) { return (!a.country || r[1] === a.country) && (!a.city || r[2] === spName_(a.city)); }).map(function (r) {
        return { id: r[0], country: r[1], city: r[2], cat: r[3], name: String(r[4]), local: String(r[5]), why: r[6], where: r[7], made: r[8], carry: r[9] ? String(r[9]).split('、') : [], src: JSON.parse(r[10] || '[]'), first: gaDate_(r[11]), last: gaDate_(r[12]), hide: !!r[13], pick: r[14] || '', img: spImg_(r[15]) };
      }) };
    },
    /** 馬上找一個城市（全家一天最多 6 次） */
    'sp.run': function (a, who) {
      need_(who, 'editor'); var c = spName_(a.city), s = spJson_('sp_man'), t = today_(); if (!c || c.length > 20) throw new Error('請填城市');
      if (s.at !== t) s = { at: t, n: 0 }; if (s.n >= 6) throw new Error('今天已經找過 6 個城市，明天再試'); s.n++; spSave_('sp_man', s);
      return spBoth_(c, String(a.country || '').slice(0, 20));
    },
    /** 不要、放回來 */
    'sp.hide': function (a, who) {
      need_(who, 'editor'); var sh = spSheet_(), rows = spRows_(sh);
      for (var i = 0; i < rows.length; i++) if (rows[i][0] === a.id) { sh.getRange(i + 2, 14).setValue(a.off ? '' : '不要'); return { id: a.id, hide: !a.off }; }
      throw new Error('找不到這一項');
    },
    /** 匯入查好的（只有管理員） */
    'sp.import': function (a, who) {
      need_(who, 'owner'); if (a.name) { var ff = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('HUB_FOLDER')).getFilesByName(String(a.name)); if (!ff.hasNext()) throw new Error('私人資料夾裡找不到這個檔案'); a = { items: JSON.parse(ff.next().getBlob().getDataAsString()) }; }
      var sh = spSheet_(), rows = spRows_(sh), n = 0, bad = [];
      (a.items || []).slice(0, 300).forEach(function (x) { if (!x.city || !x.name || SP_CAT.indexOf(x.cat) < 0 || !(x.src || []).some(function (s) { return /^https?:/.test(s.url || ''); })) { bad.push(x.name || '?'); return; } if (x.cat === SP_CAT[2] && (!x.pick || SP_BIG.test(x.name + ' ' + (x.local || '')))) { bad.push(x.name); return; } x.carry = spCarry_(x.cat, x.name, x.local || '', x.k); x.img = x.img ? JSON.stringify({ f: String(x.img).slice(0, 200) }) : ''; n += spPut_(sh, rows, x); });
      return { added: n, merged: (a.items || []).length - n - bad.length, bad: bad };
    },
    /** 心跳：commands 工作表放兩列 tick，輪流把對方改回「還沒執行」，外殼就會每 10 分鐘叫一次。列數不會增加 */
    'tick': function (a, who) {
      need_(who, 'owner');
      var sh = sheet_('commands'), rows = sh.getDataRange().getValues(), me = -1, other = [];
      for (var i = 1; i < rows.length; i++) if (rows[i][0] === 'tick') { if (!rows[i][2] && me < 0) me = i; else other.push(i); }
      other.forEach(function (k) { sh.getRange(k + 1, 3, 1, 3).setValues([['', '', '']]); });
      var r = gaDaily_(); if (!r.target) try { var sp = spDaily_(); if (sp) r.special = sp; } catch (e) { r.spWhy = String(e.message || e).slice(0, 200); }   // 名產庫：每天 2 個城市
      if (!r.target && !r.special) try { r.intro = gaIntro_(); } catch (e) { r.why = String(e.message || e).slice(0, 200); }   // 沒有要抓的時候，補景點介紹
      if (Number(Utilities.formatDate(new Date(), 'Asia/Taipei', 'H')) >= 6) try { var mk = mkDaily_(); if (mk) r.market = mk; } catch (e) { r.mkWhy = String(e.message || e).slice(0, 200); }   // 每天一個目的地的行情
      try { var hd = hoDaily_(); if (hd) r.hotel = hd; } catch (e) { r.hotelWhy = String(e.message || e).slice(0, 200); }
      try { var gp = gaPics_(); if (gp) r.gpics = gp; } catch (e) { r.gpWhy = String(e.message || e).slice(0, 200); }   // 收集到的景點照片
      try { var gf = gaFind_(); if (gf) r.gfind = gf; } catch (e) { r.gfWhy = String(e.message || e).slice(0, 200); }
      try { var pf = plPics_(); if (pf) r.favpics = pf; } catch (e) { r.pfWhy = String(e.message || e).slice(0, 200); }   // 收藏的照片
      if (!WMWHY) try { var pc = spPics_(); if (pc) r.pics = pc; } catch (e) { r.picsWhy = String(e.message || e).slice(0, 200); }   // 名產照片
      if (WMWHY) { r.wmWhy = WMWHY; WMWHY = ''; }   // 被維基限制次數：這一輪都不再問，下一輪再試
      return r;
    },
    /** 補一次景點介紹（測試、剛選好地區時用） */
    'gather.intro': function (a, who) { need_(who, 'editor'); return gaIntro_(a.id) || { left: 0 }; },
    /** 馬上收集一輪（剛選好地區時）。每個地區一天最多 3 次 */
    'gather.run': function (a, who) {
      need_(who, 'editor');
      var d = gaDoc_(who, a.id), p = PropertiesService.getScriptProperties(), k = 'ga_m_' + d.id, c = String(p.getProperty(k) || '').split('|'), n = c[0] === today_() ? Number(c[1]) : 0;
      if (!gaActive_(d)) throw new Error('這個地區已經停止收集'); if (n >= 3) throw new Error('今天已經手動找過 3 次，明天會自動再找');
      p.setProperty(k, today_() + '|' + (n + 1)); return gaRound_(d);
    },
    /** 把一個收集地區找到的搬到另一個（只搬 to 有選的地方；兩邊都有的合成一筆，留介紹、最早日期、「不要」）。找到哪裡的進度也接過去 */
    /** 擁有者：同一個地方存成兩筆的合成一筆 */
    /** 擁有者：指定照片。items：[{ id: 收藏編號 或 key: 收集的 Google 編號, f: 圖庫檔名（空白＝拿掉） }] */
    'pics.set': function (a, who) {
      need_(who, 'owner'); var got = {}, by = {}, t = today_(), sh = gaSheet_(), n = 0; (a.items || []).slice(0, 100).forEach(function (x) { if (x.id) got[x.id] = x.f ? wmUrl_(x.f) : ''; if (x.key) by[x.key] = String(x.f || ''); });
      if (Object.keys(got).length) plSet_(got);
      if (Object.keys(by).length) gaWrite_(sh, function (rows) { rows.forEach(function (r, i) { if (r[1] !== 'sight' || by[r[2]] === undefined) return; var j = JSON.parse(r[9] || '{}'); j.p = by[r[2]]; j.q = t; sh.getRange(i + 2, 10, 1, 1).setValues([[JSON.stringify(j)]]); n++; }); });
      return { places: Object.keys(got).length, gather: n };
    },
    'gather.tidy': function (a, who) { need_(who, 'owner'); return gaTidy_(gaSheet_()); },
    'gather.move': function (a, who) {
      need_(who, 'owner'); if (a.from === a.to) throw new Error('要搬到另一個地區'); gaDoc_(who, a.from);
      var to = gaDoc_(who, a.to), has = {}; (to.data.areas || []).forEach(function (x) { has[x] = 1; });
      var lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        var sh = gaSheet_(), rows = gaRows_(sh), at = {}, out = [], n = 0, dup = 0;
        rows.forEach(function (r) { if (r[0] === a.to) at[r[1] + '|' + r[2]] = r; });
        rows.forEach(function (r) {
          if (r[0] !== a.from || !has[r[4]]) return out.push(r); n++; var q = at[r[1] + '|' + r[2]];
          if (!q) { r[0] = a.to; at[r[1] + '|' + r[2]] = r; return out.push(r); }
          dup++; if (gaDate_(r[6]) < gaDate_(q[6])) q[6] = r[6]; if (!q[9]) q[9] = r[9]; if (r[8]) q[8] = r[8]; if (/^必去/.test(r[3])) { q[3] = r[3]; q[4] = r[4]; }
        });
        if (n) { sh.getRange(2, 1, out.length, GA_COLS).setValues(out); if (rows.length > out.length) sh.getRange(out.length + 2, 1, rows.length - out.length, GA_COLS).clearContent(); }
        var p = PropertiesService.getScriptProperties(), T = function (id) { return JSON.parse(p.getProperty('ga_top_' + id) || '[]'); }, t0 = T(a.to);
        T(a.from).forEach(function (x) { if (has[x] && t0.indexOf(x) < 0) t0.push(x); }); p.setProperty('ga_top_' + a.to, JSON.stringify(t0)); p.setProperty('ga_j_' + a.to, String(Math.max(Number(p.getProperty('ga_j_' + a.to) || 0), Number(p.getProperty('ga_j_' + a.from) || 0))));
        return { moved: n - dup, merged: dup };
      } finally { unlock_(lock); }
    },
    /** 各地區目前的數量、今天新增、上次結果 */
    'gather.status': function (a, who) {
      need_(who, 'viewer');
      var t = readDocs_(), rows = gaRows_(gaSheet_()), p = PropertiesService.getScriptProperties(), out = {};
      t.rows.forEach(function (r) { if (r[1] !== 'gather' || r[5]) return; var d = JSON.parse(r[3]); if (inScope_(who, d)) out[d.id] = { n: { eat: 0, shop: 0, sight: 0, hotel: 0 }, fresh: 0, week: 0, active: gaActive_(d), last: JSON.parse(p.getProperty('ga_r_' + d.id) || 'null') }; });
      rows.forEach(function (r) { var o = out[r[0]]; if (!o || r[8]) return; o.n[r[1]]++; var f = gaDate_(r[6]); if (f === today_()) o.fresh++; if (f && days_(f, today_()) < 7) o.week++; });
      return { targets: out, usage: usage_()['g.local'], today: today_() };
    },
    /** 看收集到的：依評分排序，一次 8 個。店家資料當場向 Google 查，不存 */
    'gather.view': function (a, who) {
      need_(who, 'viewer');
      var d = gaDoc_(who, a.id), kind = String(a.kind || 'eat'), from = Math.max(0, Number(a.from) || 0), rows = gaRows_(gaSheet_()).filter(function (r) { return r[0] === d.id && r[1] === kind && !r[8]; });
      if (a.area) rows = rows.filter(function (r) { return r[4] === a.area; });
      if (a.week) rows = rows.filter(function (r) { return days_(gaDate_(r[6]), today_()) < 7; });
      rows.sort(kind === 'hotel' && a.sort !== 'score' ? function (x, y) { return JSON.parse(x[9]).price - JSON.parse(y[9]).price; } : function (x, y) { return (/^必去/.test(y[3]) - /^必去/.test(x[3])) || y[5] - x[5]; });
      var page = rows.slice(from, from + 8), out = { total: rows.length, next: from + 8 < rows.length ? from + 8 : null, items: [] }, cache = CacheService.getScriptCache(), need = [];
      if (kind === 'hotel') { out.items = page.map(function (r) { var h = JSON.parse(r[9]); h.key = r[2]; h.area = r[4]; h.last = gaDate_(r[7]); return h; }); return out; }
      var got = {}; page.forEach(function (r) { var c = cache.get('gb_' + r[2]); if (c) got[r[2]] = JSON.parse(c); else need.push(r[2]); });
      if (need.length) {
        use_('g.details', need.length);
        var res = UrlFetchApp.fetchAll(need.map(function (id) { return { url: 'https://places.googleapis.com/v1/places/' + encodeURIComponent(id) + '?languageCode=zh-TW', method: 'get', muteHttpExceptions: true,
          headers: { 'X-Goog-Api-Key': key_('GOOGLE_MAPS_KEY'), 'X-Goog-FieldMask': 'id,displayName,rating,userRatingCount,primaryTypeDisplayName,businessStatus,regularOpeningHours,googleMapsUri,location,priceLevel,formattedAddress' } }; }));
        res.forEach(function (x, i) { if (x.getResponseCode() !== 200) return; var j = JSON.parse(x.getContentText()), q = slimPlace_(j); q.addr = j.formattedAddress || ''; got[need[i]] = q; try { cache.put('gb_' + need[i], JSON.stringify(q), 21600); } catch (e) {} });
      }
      page.forEach(function (r) { var q = got[r[2]]; if (q && !/^CLOSED_PERM/.test(q.status)) out.items.push(Object.assign({}, q, { key: r[2], word: r[3], area: r[4], must: kind === 'sight' && /^必去/.test(r[3]), intro: kind === 'sight' && r[9] ? JSON.parse(r[9]) : null, first: gaDate_(r[6]), fresh: gaDate_(r[6]) === today_() })); });
      return out;
    },
    'gather.hide': function (a, who) {
      need_(who, 'editor');
      var d = gaDoc_(who, a.id), sh = gaSheet_(), n = 0;
      gaWrite_(sh, function (rows) { rows.forEach(function (r, i) { if (r[0] === d.id && r[2] === a.key) { r[8] = a.off ? '' : 1; sh.getRange(i + 2, 1, 1, GA_COLS).setValues([r]); n++; } }); });
      return { n: n };
    },
    /* ---------- 機票：讀機票雷達的價格紀錄（雷達本身照常每週掃描） ---------- */
    'flights.cities': function (a, who) {
      need_(who, 'viewer');
      var ss = SpreadsheetApp.openById(RADAR_SHEET);
      var cityRows = ss.getSheetByName('追蹤城市').getDataRange().getValues().slice(1);
      var sh = ss.getSheetByName('價格紀錄'), n = sh.getLastRow();
      var rows = n > 1 ? sh.getRange(2, 1, n - 1, Math.min(14, sh.getLastColumn())).getValues() : [];
      var today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd'), dowOf = {};
      cityRows.forEach(function (r) { if (r[6]) dowOf[String(r[5] || 'KHH') + '>' + String(r[2]).trim().toUpperCase()] = String(r[6]); });
      var byCity = {}, updated = '';
      rows.forEach(function (r) {
        var t = String(r[0]); if (t > updated) updated = t;
        var rk = String(r[13] || 'KHH') + '>' + String(r[2]); // 舊資料沒有出發地，都是高雄
        if (dowOf[rk] ? dowOf[rk].indexOf(String(r[4])) < 0 : r[8] !== '是') return; // 只要來回都在週末；沒有週末航班的航線看它自己設定的星期
        (byCity[rk] = byCity[rk] || []).push({
          t: t, scan: t.slice(0, 10), out: String(r[3]), outDow: r[4], ret: String(r[5]), retDow: r[6],
          adults: Number(r[9]), total: Number(r[10]), pp: Number(r[11]), low: r[12] === '是'
        });
      });
      var cities = cityRows.filter(function (r) { return r[2]; }).map(function (r) {
        var code = String(r[2]).trim().toUpperCase();
        var from = String(r[5] || 'KHH').trim().toUpperCase(), all = byCity[from + '>' + code] || [];
        var c = { name: String(r[1]), code: code, from: from, dow: String(r[6] || ''), days: String(r[4] || '8'), enabled: r[0] === true || r[0] === 'TRUE', note: String(r[3] || ''), opts: [], scans: 0 };
        var list = all.filter(function (x) { return x.out > today; });
        if (!list.length) return c;
        var last = list.reduce(function (m, x) { return x.scan > m ? x.scan : m; }, '');
        var latest = {};
        list.filter(function (x) { return x.scan === last; }).forEach(function (x) { if (!latest[x.out] || x.t > latest[x.out].t) latest[x.out] = x; });
        var opts = Object.keys(latest).map(function (k) { return latest[k]; }).sort(function (x, y) { return x.pp - y.pp; });
        var prev = all.filter(function (x) { return x.scan < last; });
        var scans = {}; all.forEach(function (x) { scans[x.scan] = 1; });
        var prevMin = prev.length ? Math.min.apply(null, prev.map(function (x) { return x.pp; })) : null;
        var pps = opts.map(function (x) { return x.pp; }).sort(function (x, y) { return x - y; });
        var q = function (p) { return pps[Math.min(pps.length - 1, Math.floor(p * (pps.length - 1)))]; };
        c.scans = Object.keys(scans).length; c.lastScan = last; c.opts = opts.slice(0, 10); c.best = opts[0];
        c.typLo = q(0.25); c.typHi = q(0.75); c.median = q(0.5); c.min = pps[0]; c.max = pps[pps.length - 1]; c.prevMin = prevMin;
        c.level = (c.scans >= 4 && prevMin !== null && c.best.pp <= prevMin) ? 'rare'
          : (pps.length >= 4 && c.best.pp <= c.median * 0.85) ? 'good' : 'norm';
        return c;
      });
      return { updated: updated, origin: 'KHH', cities: cities, set: fareSet_(), max: FARE_MAX };
    },
    /** 這個月還剩幾次、每週掃描保留幾次 */
    'fares.quota': function (a, who) { need_(who, 'viewer'); return { left: serpLeft_(a.fresh), keep: serpKeep_(), day: usage_().serp }; },
    /** 改設定：weekly（每週追蹤開關）、價差、交通費、避開的地方。中國、香港、澳門不能關 */
    'fares.set': function (a, who) {
      need_(who, 'editor'); var s = fareSet_(), p = a.set || {};
      if (typeof p.weekly === 'boolean') s.weekly = p.weekly; if (typeof p.market === 'boolean') s.market = p.market; if (typeof p.hotel === 'boolean') s.hotel = p.hotel; if (typeof p.asked === 'string') s.asked = p.asked.slice(0, 40);
      if (p.hdef) { s.hdef = s.hdef || {}; ['near', 'far'].forEach(function (g) { var d = p.hdef[g], n = function (x, m) { return Math.max(0, Math.min(m, Number(x) || 0)); }; if (!d) return;   // 飯店預設條件：亞洲、歐美分開
        s.hdef[g] = { kind: ['hotel', 'apart', 'both'].indexOf(d.kind) < 0 ? 'hotel' : d.kind, near: ['big', 'any', 'mid'].indexOf(d.near) < 0 ? 'big' : d.near, dist: n(d.dist, 20), pmin: n(d.pmin, 200000), pmax: n(d.pmax, 200000), rating: n(d.rating, 5), cls: n(d.cls, 5), cancel: !!d.cancel, need: (Array.isArray(d.need) ? d.need : []).filter(function (x) { return /^(washer|kitchen|breakfast|bath|parking|wifi)$/.test(x); }) }; }); }
      if (Array.isArray(p.mkOff)) s.mkOff = p.mkOff.filter(function (x) { return MK.indexOf(x) >= 0; });
      ['gapWarn', 'gapGo', 'ground'].forEach(function (k) { if (p[k] !== undefined && isFinite(Number(p[k]))) s[k] = Math.max(0, Math.min(200000, Math.round(Number(p[k])))); });
      if (Array.isArray(p.avoid)) s.avoid = ['CN'].concat(p.avoid.filter(function (x) { return x === 'ME' || x === 'RU'; }));
      PropertiesService.getScriptProperties().setProperty('FARE_SET', JSON.stringify(s));
      var sh = radar_('設定'); if (!sh) { sh = SpreadsheetApp.openById(RADAR_SHEET).insertSheet('設定'); sh.appendRow(['每週掃描', '是']); }   // 雷達看這一格決定星期一要不要掃
      sh.getRange(1, 1, 1, 2).setValues([['每週掃描', s.weekly ? '是' : '否']]); return s;
    },
    /** 市場行情：每個目的地最近兩次（近的半年、遠的半年）合起來看 */
    'fares.market': function (a, who) {
      need_(who, 'viewer'); var by = {}; mkRows_().filter(function (x) { return x.n > 0; }).forEach(function (x) { (by[x.code] = by[x.code] || []).push(x); });
      return { all: MK, set: fareSet_(), list: Object.keys(by).map(function (c) { var l = by[c].slice(-2), avg = function (k) { return Math.round(l.reduce(function (s, x) { return s + x[k]; }, 0) / l.length); }, m = {}; l.forEach(function (x) { Object.keys(x.m).forEach(function (k) { m[k] = x.m[k]; }); }); return { code: c, days: l[0].days, at: l[l.length - 1].at, min: Math.min.apply(null, l.map(function (x) { return x.min; })), p25: avg('p25'), mid: avg('mid'), p75: avg('p75'), m: m }; }) };
    },
    /** 一次開關一整個國家的航線（例：暫時不去日本） */
    'fares.land': function (a, who) {
      need_(who, 'editor'); var c = [].concat(a.codes || []), on = a.on !== false, L = fareRoutes_(), n = L.filter(function (x) { return x.on; }).length, sh = radar_('追蹤城市'), last = JSON.parse(PropertiesService.getScriptProperties().getProperty('FARE_LAND') || '{}'), k = String(a.land || '');
      var hit = L.filter(function (x) { return c.indexOf(x.code) >= 0; });
      if (!on) { last[k] = hit.filter(function (x) { return x.on; }).map(function (x) { return x.from + '>' + x.code; }); PropertiesService.getScriptProperties().setProperty('FARE_LAND', JSON.stringify(last)); hit.forEach(function (x) { if (x.on) sh.getRange(x.row, 1, 1, 1).setValues([[false]]); }); }
      else hit.filter(function (x) { return !x.on && (!(last[k] || []).length || last[k].indexOf(x.from + '>' + x.code) >= 0); }).forEach(function (x) { if (n < FARE_MAX) { n++; sh.getRange(x.row, 1, 1, 1).setValues([[true]]); } });   // 打開時回到關掉前的那幾條
      return { routes: fareRoutes_() };
    },
    /** 新增航線、暫停或打開。開著的最多 14 條 */
    'fares.route': function (a, who) {
      need_(who, 'editor'); var lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        var L = fareRoutes_(), code = String(a.code || '').trim().toUpperCase(), from = String(a.from || 'KHH').toUpperCase(), x = L.filter(function (q) { return q.code === code && q.from === from; })[0], sh = radar_('追蹤城市');
        if (!/^[A-Z]{3}$/.test(code) || HOMES.indexOf(from) < 0) throw new Error('航線不對');
        if (a.on !== false && !(x && x.on) && L.filter(function (q) { return q.on; }).length >= FARE_MAX) throw new Error('最多追蹤 ' + FARE_MAX + ' 條，先暫停一條');
        var days = String(a.days || (x && x.days) || '7').replace(/[^0-9,]/g, '').slice(0, 5), dow = String(a.dow !== undefined ? a.dow : (x && x.dow) || '').replace(/[^日一二三四五六]/g, '').slice(0, 3), name = String(a.name || (x && x.name) || code).slice(0, 12);
        var v = [a.on !== false, name, code, (x && x.note) || '', days, from, dow]; if (x) sh.getRange(x.row, 1, 1, 7).setValues([v]); else sh.appendRow(v);
        return { routes: fareRoutes_() };
      } finally { unlock_(lock); }
    },
    /** 自己查：一個行程查一次（用 1 次）。避開的轉機點先請 Google 排除，回來再檢查一遍 */
    'fares.search': function (a, who) {
      need_(who, 'viewer'); var q = fareArgs_(a), adults = q.adults, cache = CacheService.getScriptCache(), ck = 'fs_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(q))), hit = cache.get(ck);
      if (hit) return Object.assign(JSON.parse(hit), { cached: true, left: serpLeft_() });
      var j; try { j = serp_(q); } catch (e) { if (!/any results/i.test(e.message)) throw e; j = {}; }
      var B = {}; q.exclude_conns.split(',').forEach(function (x) { B[x] = 1; });
      var l = (j.best_flights || []).concat(j.other_flights || []).map(function (o) { return flightOpt_(o, adults); }).filter(function (o) { return o.price && !o.lay.some(function (y) { return B[y.id]; }); }).sort(function (x, y) { return x.price - y.price; }).slice(0, 12);
      var pi = j.price_insights || {}, out = { outs: l, insights: { level: pi.price_level || '', typical: pi.typical_price_range || null }, gfUrl: (j.search_metadata || {}).google_flights_url || '' };
      try { cache.put(ck, JSON.stringify(out), 3000); } catch (e) {} out.left = serpLeft_(); return out;
    },

    /* ---------- 離線地圖：圖磚檔在家裡 NAS（nas/photo-sorter/maps.sh），給簽過章的網址，手機自己分段下載 ----------
     * 只是公開的 OpenStreetMap 資料，但一樣要簽章，免得家裡網路被陌生人用光 */
    /** 離線地圖檔在 NAS 上有沒有、多大（擁有者，只讀）：每個只要 128 個位元組 */
    'maps.check': function (a, who) {
      need_(who, 'owner');
      var n = nasImg_(who, { nas: 1 }), f = API['maps.files']({}, who).files, out = {};
      Object.keys(f).forEach(function (k) {
        try {
          var r = UrlFetchApp.fetch(n.base + '/' + f[k], { headers: { Range: 'bytes=0-127' }, muteHttpExceptions: true, followRedirects: false }), h = r.getHeaders(), m = /\/(\d+)$/.exec(h['Content-Range'] || h['content-range'] || '');
          out[k] = { code: r.getResponseCode(), gb: m ? Math.round(+m[1] / 1e7) / 100 : 0, ok: /^PMTiles/.test(r.getContentText('ISO-8859-1')), changed: h['Last-Modified'] || h['last-modified'] || '' };
        } catch (e) { out[k] = { error: '連不到' }; }
      });
      return out;
    },
    'maps.files': function (a, who) {
      need_(who, 'viewer');
      var n = nasImg_(who, { nas: 1 }); if (!n) return {};
      var out = {}; ['jp', 'tw', 'kr', 'vn'].forEach(function (k) { var f = 'maps/' + k + '.pmtiles'; out[k] = 't/' + n.until + '/' + md5_(n.until + '/' + f + ' ' + n.key) + '/' + k + '.pmtiles'; });
      return { base: n.base, until: n.until, files: out };
    },

    /* ---------- 景點庫 ---------- */
    /** 擁有者：把整理好的景點（私人資料夾裡的 JSON，一列 24 欄）放進景點庫。編號一樣的更新內容，但評分、狀態、Google 編號照原本的 */
    'places.import': function (a, who) {
      need_(who, 'owner'); if (a.name) { var ff = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('HUB_FOLDER')).getFilesByName(String(a.name)); if (!ff.hasNext()) throw new Error('私人資料夾裡找不到這個檔案'); a = { items: JSON.parse(ff.next().getBlob().getDataAsString()) }; }
      var lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        var sh = SpreadsheetApp.openById(PLACES_SHEET).getSheetByName('景點'), n = sh.getLastRow(), old = n > 1 ? sh.getRange(2, 1, n - 1, 24).getValues() : [], at = {}, bad = [], add = [], up = 0;
        old.forEach(function (r, i) { at[r[0]] = i; });
        (a.items || []).slice(0, 300).forEach(function (r) {
          if (!r || r.length !== 24 || !/^Q\d+$/.test(r[0]) || !r[1] || !r[6] || !isFinite(r[7]) || !isFinite(r[8]) || !r[7] || !r[8] || notSpot_(r[1], r[2], r[4], r[10])) { bad.push((r && r[1]) || '?'); return; }
          var i = at[r[0]]; if (i === undefined) { at[r[0]] = -1; add.push(r); return; } if (i < 0) { bad.push(r[1]); return; }
          r = r.slice(); [14, 15, 17].forEach(function (c) { if (old[i][c] !== '') r[c] = old[i][c]; }); sh.getRange(i + 2, 1, 1, 24).setValues([r]); up++;
        });
        if (add.length) sh.getRange(n + 1, 1, add.length, 24).setValues(add);
        return { added: add.length, updated: up, bad: bad, from: n + 1 };
      } finally { unlock_(lock); }
    },
    'places.areas': function (a, who) {
      need_(who, 'viewer');
      var sh = SpreadsheetApp.openById(PLACES_SHEET).getSheetByName('景點'), n = sh.getLastRow();
      var rows = n > 1 ? sh.getRange(2, 1, n - 1, 18).getValues().filter(function (r) { return r[17] === '想去' || !notSpot_(r[1], r[2], r[4], r[10]); }).map(function (r) { return r.slice(3); }) : []; // D(類別)…R(狀態)
      var areas = {};
      rows.forEach(function (r) {
        var area = r[3]; if (!area) return;
        var x = areas[area] = areas[area] || { area: area, total: 0, want: 0, cats: {} };
        x.total++; x.cats[r[0]] = (x.cats[r[0]] || 0) + 1;
        if (r[14] === '想去') x.want++;
      });
      return { areas: Object.keys(areas).map(function (k) { return areas[k]; }) };
    },
    'places.list': function (a, who) {
      need_(who, 'viewer');
      var sh = SpreadsheetApp.openById(PLACES_SHEET).getSheetByName('景點'), n = sh.getLastRow();
      var rows = n > 1 ? sh.getRange(2, 1, n - 1, 24).getValues() : [];
      var out = [];
      rows.forEach(function (r) {
        if (a.area && r[6] !== a.area) return;
        if (a.status && r[17] !== a.status) return;
        if (r[17] !== '想去' && notSpot_(r[1], r[2], r[4], r[10])) return;
        out.push({ id: r[0], name: r[1], ja: r[2], cat: r[3], adm: r[5], area: r[6], lat: r[7], lng: r[8], pop: r[9],
          desc: r[10], img: r[11], web: r[12], wiki: r[13], gid: r[14], rating: r[15], tags: r[16], status: r[17] || '未看', note: r[18], intro: r[21] || '', season: r[22] || '', dwell: placeStay_(r[16]) });
      });
      out.sort(function (x, y) { return (Number(y.pop) || 0) - (Number(x.pop) || 0); });
      return { places: out };
    },

    /* ---------- Google 地點：評分、評論、營業時間（看的時候才查，不存） ---------- */
    'maps.ping': function (a, who) {
      need_(who, 'owner');
      use_('g.text');
      var j = gplaces_('places:searchText', { textQuery: a.q || '兼六園', languageCode: 'zh-TW', maxResultCount: 1 }, 'places.id,places.displayName');
      return { ok: true, first: (j.places || [])[0] || null, usage: usage_() };
    },
    'usage': function (a, who) { need_(who, 'viewer'); return usage_(); },
    /** 找到 Google 地點編號（只要編號：免費、不限次），可以順便寫回景點庫 */
    'places.matchGoogle': function (a, who) {
      need_(who, 'viewer');
      var body = { textQuery: a.q, languageCode: 'zh-TW', maxResultCount: 1 };
      if (a.lat != null && a.lat !== '') body.locationBias = { circle: { center: { latitude: Number(a.lat), longitude: Number(a.lng) }, radius: 3000 } };
      var j = gplaces_('places:searchText', body, 'places.id');
      var gid = ((j.places || [])[0] || {}).id || '';
      if (gid && a.wd && RANK[who.role] >= RANK.editor) {
        var sh = SpreadsheetApp.openById(PLACES_SHEET).getSheetByName('景點');
        var ids = sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 1).getValues();
        for (var i = 0; i < ids.length; i++) if (ids[i][0] === a.wd) { sh.getRange(i + 2, 15).setValue(gid); break; }
      }
      return { gid: gid };
    },
    /** 一個地點的詳細資料：評分、評論、營業時間、營業狀態 */
    'places.google': function (a, who) {
      need_(who, 'viewer');
      if (!a.gid) throw new Error('沒有 Google 地點編號');
      var cache = CacheService.getScriptCache(), ck = 'gp_' + a.gid, hit = cache.get(ck);
      if (hit) return JSON.parse(hit);
      use_('g.details');
      var j = gplaces_('places/' + encodeURIComponent(a.gid) + '?languageCode=zh-TW', null,
        'id,displayName,rating,userRatingCount,primaryTypeDisplayName,businessStatus,regularOpeningHours,currentOpeningHours,googleMapsUri,websiteUri,editorialSummary,reviews,location,priceLevel', 'get');
      var out = slimPlace_(j);
      try { cache.put(ck, JSON.stringify(out), 21600); } catch (e) {}
      return out;
    },
    /** 找飯店：以中心點找最近車站當地名 → Google Hotels（SerpApi）→ 每家算離中心、離車站幾分鐘 */
    'hotels.search': function (a, who) { need_(who, 'viewer'); return hoSearch_(a); },
    /** 一家飯店的詳情：各訂房網的價格和連結、房型、免費取消、含稅價、設施、評論重點。用 1 次查價 */
    'hotels.detail': function (a, who) { need_(who, 'viewer'); return hoDetail_(a); },
    /** 這趟每段住宿目前存著的候選和價格紀錄（不用查價次數） */
    'hotels.view': function (a, who) {
      need_(who, 'viewer'); hoTrip_(who, a.trip); var rows = hoRows_(hoSheet_()), out = {};
      rows.forEach(function (r) { if (r[0] === a.trip) out[r[1]] = { at: gaAt_(r[2]), r: JSON.parse(r[3] || '{}'), hist: JSON.parse(r[4] || '{}') }; });
      return { stays: out, left: serpLeft_(), set: fareSet_() };
    },
    /** 查一段住宿並存起來。a：{trip, key, q}，q 是搜尋條件 */
    'hotels.run': function (a, who) { need_(who, 'editor'); hoTrip_(who, a.trip); var r = hoRun_(a.trip, a.key, a.q || {}); r.left = serpLeft_(); return r; },
    /** 查不到飯店時看原因用（只有管理員）：回傳 Google 飯店的原始狀態，不含金鑰 */
    'hotels.raw': function (a, who) { need_(who, 'owner'); var p = Object.assign({ engine: 'google_hotels', currency: 'TWD', gl: 'tw', hl: 'en', adults: 2 }, a); try { var j = serp_(p); return { keys: Object.keys(j), n: (j.properties || []).length, info: j.search_information, names: (j.properties || []).slice(0, 5).map(function (h) { return [h.name, h.gps_coordinates, (h.rate_per_night || {}).extracted_lowest]; }), one: j.name || '', url: String((j.search_metadata || {}).google_hotels_url || '').slice(0, 300) }; } catch (e) { return { error: e.message }; } },
    /** 把查到的詳情（可訂的價格）存回候選清單，家人也看得到 */
    'hotels.offers': function (a, who) {
      need_(who, 'editor'); hoTrip_(who, a.trip); var d = hoDetail_(a.q || {}), sh = hoSheet_(), rows = hoRows_(sh);
      rows.forEach(function (r, i) {
        if (r[0] !== a.trip || r[1] !== a.key) return; var j = JSON.parse(r[3] || '{}');
        (j.hotels || []).forEach(function (h) { if (h.token === a.q.token) h.d = d; });
        var t = JSON.stringify(j); if (t.length < 49000) sh.getRange(i + 2, 4).setValue(t);
      });
      return Object.assign({}, d, { left: serpLeft_() });
    },
    /** 查飯店開業／翻新年份（Gemini 免費版＋Google 搜尋；只送飯店名稱這種公開資料） */
    /* 待確認：App 沒有在用（使用者 12/19 說先跳過開業年份）。先保留，要刪再問 */
    'hotels.year': function (a, who) {
      need_(who, 'viewer');
      var name = String(a.name || '').slice(0, 120); if (!name) throw new Error('沒有飯店名稱');
      var cache = CacheService.getScriptCache(), ck = 'hy_' + Utilities.base64EncodeWebSafe(name + '|' + (a.city || '')).slice(0, 200), hit = cache.get(ck);
      if (hit) return JSON.parse(hit);
      use_('ai');
      var key = key_('GEMINI_KEY'), j = null, last = '';
      /* 用 Google 搜尋的功能，免費版只有部分模型有額度，依序試 */
      var models = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-flash-latest'];
      var prompt = '用 Google 搜尋查這家住宿的開業年份和最近一次全面翻新（renovation／リニューアル）的年份：「' + name + '」' + (a.city ? '（' + a.city + '）' : '') +
        '。只回一行，格式：開業=YYYY;翻新=YYYY;依據=一句話說明來源。查不到的寫 ?。';
      for (var mi = 0; mi < models.length; mi++) {
        var res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + models[mi] + ':generateContent', {
          method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key },
          payload: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0 } })
        });
        var jj = JSON.parse(res.getContentText() || '{}');
        if (res.getResponseCode() === 200) { j = jj; break; }
        last = (jj.error && jj.error.message) || ('HTTP ' + res.getResponseCode());
      }
      if (!j) throw new Error('AI 查詢失敗（免費版 Google 搜尋額度可能用完）：' + String(last).slice(0, 80));
      var txt = ((((j.candidates || [])[0] || {}).content || {}).parts || []).map(function (x) { return x.text || ''; }).join(' ');
      var o = (txt.match(/開業\s*=\s*(\d{4})/) || [])[1] || '', rn = (txt.match(/翻新\s*=\s*(\d{4})/) || [])[1] || '', why = ((txt.match(/依據\s*=\s*([^\n]+)/) || [])[1] || '').slice(0, 120);
      var out = { opened: o ? Number(o) : null, renovated: rn ? Number(rn) : null, why: why };
      /* 每小時人潮：popular_times.graph_results {monday:[{time:'6 AM', busyness_score}]} → busy[0..6]（週日=0）[0..23] */
      var pt = null;
      (function find(o, depth) { if (pt || !o || typeof o !== 'object' || depth > 8) return; if (o.popular_times && o.popular_times.graph_results) { pt = o.popular_times.graph_results; return; } Object.keys(o).forEach(function (k) { find(o[k], depth + 1); }); })(j, 0);
      if (pt) {
        var DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], busy = [];
        DAYS.forEach(function (dn, di) {
          var row = []; for (var h = 0; h < 24; h++) row.push(0);
          (pt[dn] || []).forEach(function (e) {
            var mm = String(e.time || '').match(/(\d+)\s*(AM|PM)/i); if (!mm) return;
            var hh = Number(mm[1]) % 12 + (/pm/i.test(mm[2]) ? 12 : 0); row[hh] = Number(e.busyness_score) || 0;
          });
          busy[di] = row;
        });
        out.busy = busy;
      }
      out.v = 2;
      cache.put(ck, JSON.stringify(out), 21600);
      return out;
    },
    /** Google 地圖「大家通常在這裡停留多久」（Places API 沒有這個欄位，用 SerpApi Google Maps 地點頁） */
    'places.dwell': function (a, who) {
      need_(who, 'editor');
      if (!a.gid) throw new Error('沒有 Google 地點編號');
      var cache = CacheService.getScriptCache(), ck = 'dw_' + a.gid + (a.mode || ''), hit = a.debug ? null : cache.get(ck);
      if (hit) return JSON.parse(hit);
      use_('dwell');
      var out0 = '';
      /* mode：maps＝地點頁（預設）、search＝Google 搜尋（知識面板）、mapsq＝地圖用名稱搜尋 */
      var mode = a.mode || 'search', j;
      if (mode === 'maps') j = serp_({ engine: 'google_maps', place_id: a.gid, hl: 'en' });
      else if (mode === 'mapsq') j = serp_({ engine: 'google_maps', type: 'search', q: a.name || '', hl: 'en', ll: a.lat ? '@' + a.lat + ',' + a.lng + ',15z' : undefined });
      else j = serp_({ engine: 'google', q: a.name || '', hl: 'en', gl: a.gl || undefined });
      var txt = JSON.stringify(j), m = txt.match(/[Pp]eople (?:typically )?spend ([^"\\]{2,40}?) here/) || txt.match(/"typical_time_spent"\s*:\s*"([^"]+)"/) || txt.match(/"time_spent"\s*:\s*"([^"]+)"/);
      /* 用名稱搜尋可能抓到同名的別的地方：知識面板有座標、而且離收藏超過 1 公里 → 不採用（R-A3） */
      var kg = j.knowledge_graph || {}, gps = (kg.local_map && kg.local_map.gps_coordinates) || kg.gps_coordinates || null, glat = gps && Number(gps.latitude), glng = gps && Number(gps.longitude);
      if (a.lat != null && a.lat !== '' && glat && glng && dist_({ lat: Number(a.lat), lng: Number(a.lng) }, { lat: glat, lng: glng }) > 1) {
        var no = { text: '', min: null, max: null, mismatch: true, v: 2 }; cache.put(ck, JSON.stringify(no), 21600); return no;
      }
      if (a.debug) { var at = txt.search(/spend|time_spent|popular_times/i); out0 = at >= 0 ? txt.slice(Math.max(0, at - 100), at + 300) : ''; }
      var out = { text: '', min: null, max: null, raw: a.debug ? out0 : undefined };
      if (m) {
        var t = m[1], nums = [], re = /(\d+(?:\.\d+)?)\s*(min|hr|hour)/g, x;
        /* 「15 min to 1 hr」「1.5 hr」「up to 2 hours」 */
        var unitLast = /hr|hour/.test(t) && !/min/.test(t) ? 60 : 1;
        while ((x = re.exec(t))) nums.push(Number(x[1]) * (/h/.test(x[2]) ? 60 : 1));
        if (!nums.length) { var only = t.match(/(\d+(?:\.\d+)?)/g) || []; nums = only.map(function (n) { return Number(n) * unitLast; }); }
        /* 「1-2 hr」這種只有最後一個單位 */
        var r2 = t.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*(min|hr|hour)/);
        if (r2) { var u = /h/.test(r2[3]) ? 60 : 1; nums = [Number(r2[1]) * u, Number(r2[2]) * u]; }
        if (/up to/i.test(t)) nums = [0].concat(nums);
        out = { text: t, min: nums.length ? Math.round(Math.min.apply(null, nums)) : null, max: nums.length ? Math.round(Math.max.apply(null, nums)) : null, raw: out.raw };
      }
      /* 每小時人潮：popular_times.graph_results {monday:[{time:'6 AM', busyness_score}]} → busy[0..6]（週日=0）[0..23] */
      var pt = null;
      (function find(o, depth) { if (pt || !o || typeof o !== 'object' || depth > 8) return; if (o.popular_times && o.popular_times.graph_results) { pt = o.popular_times.graph_results; return; } Object.keys(o).forEach(function (k) { find(o[k], depth + 1); }); })(j, 0);
      if (pt) {
        var DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], busy = [];
        DAYS.forEach(function (dn, di) {
          var row = []; for (var h = 0; h < 24; h++) row.push(0);
          (pt[dn] || []).forEach(function (e) {
            var mm = String(e.time || '').match(/(\d+)\s*(AM|PM)/i); if (!mm) return;
            var hh = Number(mm[1]) % 12 + (/pm/i.test(mm[2]) ? 12 : 0); row[hh] = Number(e.busyness_score) || 0;
          });
          busy[di] = row;
        });
        out.busy = busy;
      }
      out.v = 2;
      cache.put(ck, JSON.stringify(out), 21600);
      return out;
    },
    /** 附近的餐廳、咖啡（排行程時找午餐） */
    'places.nearby': function (a, who) {
      need_(who, 'viewer');
      use_('g.nearby');
      var types = a.types || ['restaurant'];
      var j = gplaces_('places:searchNearby', {
        includedPrimaryTypes: types, maxResultCount: Math.min(20, a.max || 15), rankPreference: a.near ? 'DISTANCE' : 'POPULARITY', languageCode: 'zh-TW',
        locationRestriction: { circle: { center: { latitude: Number(a.lat), longitude: Number(a.lng) }, radius: Math.min(3000, a.radius || 800) } }
      }, 'places.id,places.displayName,places.rating,places.userRatingCount,places.primaryTypeDisplayName,places.priceLevel,places.location,places.businessStatus,places.currentOpeningHours.openNow,places.googleMapsUri');
      var list = (j.places || []).map(slimPlace_).filter(function (p) { return p.status !== 'CLOSED_PERMANENTLY'; });
      list.sort(function (x, y) { return (y.rating || 0) * Math.log(1 + y.count) - (x.rating || 0) * Math.log(1 + x.count); });
      return { places: list };
    },

    /** 附近的點心、咖啡、小吃、購物（補滿一天用）。只回當下查到的，評分不長期存 */
    'places.around': function (a, who) {
      need_(who, 'viewer');
      var lat = Number(a.lat), lng = Number(a.lng), rad = Math.min(2000, Number(a.radius) || 700);
      if (!isFinite(lat) || !isFinite(lng)) throw new Error('沒有位置');
      var cache = CacheService.getScriptCache(), ck = 'ar2_' + [lat.toFixed(3), lng.toFixed(3), rad].join('_'), hit = cache.get(ck);
      if (hit) return JSON.parse(hit);
      var G = { eat: ['cafe', 'coffee_shop', 'tea_house', 'bakery', 'dessert_shop', 'ice_cream_shop', 'confectionery', 'candy_store'], shop: ['gift_shop', 'market', 'shopping_mall', 'department_store', 'home_goods_store', 'farmers_market'] }, out = { eat: [], shop: [] };
      Object.keys(G).forEach(function (k) {
        use_('g.nearby');
        var j = gplaces_('places:searchNearby', { includedPrimaryTypes: G[k], maxResultCount: 20, rankPreference: 'POPULARITY', languageCode: 'zh-TW',
          locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: rad } } },
          'places.id,places.displayName,places.rating,places.userRatingCount,places.primaryType,places.primaryTypeDisplayName,places.location,places.businessStatus,places.regularOpeningHours,places.googleMapsUri');
        out[k] = (j.places || []).map(function (x) { var p = slimPlace_(x); return { gid: p.gid, name: p.name, rating: p.rating, count: p.count, type: p.type, pt: x.primaryType || '', lat: p.lat, lng: p.lng, periods: p.periods, status: p.status, maps: p.maps }; })
          .filter(function (p) { return !/^CLOSED/.test(p.status) && p.lat != null && (p.rating || 0) >= 3.6 && p.count >= 20; });
      });
      try { cache.put(ck, JSON.stringify(out), 21600); } catch (e) {}
      return out;
    },

    /** 一個城市的熱門景點：Google 文字搜尋「必去景點」，帶即時評分。只快取 6 小時，評分不存進資料庫（Google 規定） */
    'places.hot': function (a, who) {
      need_(who, 'viewer');
      var area = String(a.area || '').replace(/[・]/g, ' ').slice(0, 30).trim(); if (!area) throw new Error('沒有地區');
      var cache = CacheService.getScriptCache(), ck = 'hot1_' + area, hit = cache.get(ck); if (hit) return JSON.parse(hit);
      use_('g.local');
      var body = { textQuery: area + ' 必去景點', languageCode: 'zh-TW', maxResultCount: 20 };
      if (isFinite(Number(a.lat)) && a.lat) body.locationBias = { circle: { center: { latitude: Number(a.lat), longitude: Number(a.lng) }, radius: 40000 } };
      var j = gplaces_('places:searchText', body, 'places.id,places.displayName,places.rating,places.userRatingCount,places.primaryType,places.primaryTypeDisplayName,places.location,places.businessStatus');
      var out = { places: (j.places || []).map(function (x) { var p = slimPlace_(x); return { gid: p.gid, name: p.name, rating: p.rating, count: p.count, type: p.type, pt: x.primaryType || '', lat: p.lat, lng: p.lng, status: p.status }; })
        .filter(function (p) { return p.lat != null && !/^CLOSED/.test(p.status) && p.count >= 100 && !/restaurant|cafe|lodging|hotel|travel_agency|tour_operator|tour_agency/.test(p.pt); }) };
      try { cache.put(ck, JSON.stringify(out), 21600); } catch (e) {}
      return out;
    },
    /** 找店家（使用者 2027-01-02：從 Google 地圖加餐廳、商家）：q＝店名或「琉森 餐廳」，lat、lng＝附近優先。一次最多 20 家，帶評分；6 小時內同樣的不重查 */
    'places.find': function (a, who) {
      need_(who, 'viewer');
      var q = String(a.q || '').trim().slice(0, 80); if (!q) throw new Error('請輸入店名');
      var ll = a.lat != null && a.lat !== '' && isFinite(Number(a.lat)) && isFinite(Number(a.lng)) ? [Number(a.lat), Number(a.lng)] : null, n = Math.min(20, Math.max(1, Number(a.n) || 8)), far = Math.min(50000, Number(a.r) || 30000);
      var cache = CacheService.getScriptCache(), ck = 'find2_' + md5_([q, ll ? ll.map(function (x) { return x.toFixed(2); }).join() : '', n, far].join('|')), hit = cache.get(ck); if (hit) return JSON.parse(hit);
      use_('g.local');
      var body = { textQuery: q, languageCode: 'zh-TW', maxResultCount: n }; if (ll) body.locationBias = { circle: { center: { latitude: ll[0], longitude: ll[1] }, radius: far } };
      var j = gplaces_('places:searchText', body, 'places.id,places.displayName,places.rating,places.userRatingCount,places.primaryType,places.primaryTypeDisplayName,places.location,places.businessStatus,places.shortFormattedAddress,places.formattedAddress,places.addressComponents');
      var out = { places: (j.places || []).map(function (x) { var p = slimPlace_(x), ad = addr_(x.addressComponents || []); return { gid: p.gid, name: p.name, gname: p.name, rating: p.rating, count: p.count, type: p.type, pt: x.primaryType || '', kind: kind_(x.primaryType || ''), lat: p.lat, lng: p.lng, status: p.status, addr: x.shortFormattedAddress || x.formattedAddress || '', country: ad.country, city: ad.city, area: /^[\d０-９]+$/.test(ad.area) ? '' : ad.area }; }).filter(function (p) { return p.lat != null; }) };
      localizeJa_([out.places], key_('GOOGLE_MAPS_KEY')); out.places.forEach(function (p) { p.name = p.gname; });
      try { cache.put(ck, JSON.stringify(out), 21600); } catch (e) {}
      return out;
    },
    /** Google 地圖「分享」的連結 → 是哪一家。短網址只跟著 Google 自己的網址走，讀出店名和位置，再用店名找 */
    'places.link': function (a, who) {
      need_(who, 'viewer');
      var u = String(a.url || '').trim(), ok = /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|share\.google|g\.co\/kgs|(www\.|maps\.)?google\.(com|co\.jp|com\.tw|co\.kr|ch|de|fr|it|at|cz|co\.uk|co\.th|com\.sg|com\.my|com\.vn|com\.au|co\.nz|ca|es|nl))([\/?#]|$)/i;
      if (!ok.test(u)) throw new Error('這不是 Google 地圖的連結');
      for (var i = 0, m = mapLink_(u); i < 5 && !m.name && !m.list; i++) {
        var r = UrlFetchApp.fetch(u, { muteHttpExceptions: true, followRedirects: false, headers: { 'Accept-Language': 'zh-TW,zh;q=0.9' } }), h = (r.getHeaders ? r.getHeaders() : {}) || {}, to = h.Location || h.location || '';
        if (Array.isArray(to)) to = to[0]; if (/^\//.test(to)) to = u.match(/^https:\/\/[^\/]+/)[0] + to; if (!ok.test(to)) break; u = to; m = mapLink_(u);
      }
      if (m.list) throw new Error('這是一整份清單的連結，Google 不讓程式讀清單。請打開清單，一家一家分享，或直接打店名');
      if (!m.name) throw new Error('這個連結讀不出店名，請直接打店名');
      return { name: m.name, lat: m.lat, lng: m.lng, places: API['places.find']({ q: m.name, lat: m.lat, lng: m.lng, r: 2000, n: 5 }, who).places };
    },
    /** 擁有者：補景點介紹和季節，寫進景點庫 V（介紹）、W（季節）、X（日期）欄。一次最多跑 4 分鐘，再叫一次就接著補 */
    'places.enrich': function (a, who) {
      need_(who, 'owner');
      var t0 = Date.now(), sh = SpreadsheetApp.openById(PLACES_SHEET).getSheetByName('景點'), n = sh.getLastRow(), rows = sh.getRange(2, 1, n - 1, 24).getValues(), left = [], done = 0, ai = 0, bad = 0;
      if (!sh.getRange(1, 22, 1, 1).getValues()[0][0]) sh.getRange(1, 22, 1, 3).setValues([['介紹', '建議季節', '介紹日期']]);
      rows.forEach(function (r, i) { if (!r[23] && !notSpot_(r[1], r[2], r[4], r[10])) left.push({ i: i, r: r }); });
      left.sort(function (x, y) { return (Number(y.r[9]) || 0) - (Number(x.r[9]) || 0); });
      var UA = { 'User-Agent': 'TravelHub/1.0 (personal family use; https://github.com/Yachoung/TRAVEL-HUB)', 'Accept-Language': 'zh-TW' }, total = left.length, size = 8, why = '', miss = 0;
      while (left.length && Date.now() - t0 < (a.ms || 230000)) {
        var part = left.splice(0, size), q = [];
        part.forEach(function (x) {
          var m = String(x.r[13] || '').match(/^https?:\/\/(zh|ja)\.wikipedia\.org\/wiki\/(.+)$/), jp = !/新加坡|曼谷|吉隆坡|河內|馬尼拉|首爾|釜山/.test(x.r[6]);
          if (m && m[1] === 'zh') q.push({ x: x, k: 'zh', url: 'https://zh.wikipedia.org/api/rest_v1/page/summary/' + m[2] });
          var jt = m && m[1] === 'ja' ? m[2] : jp && x.r[2] ? encodeURIComponent(x.r[2]) : ''; if (jt) q.push({ x: x, k: 'ja', url: 'https://ja.wikipedia.org/w/api.php?format=json&formatversion=2&action=query&prop=extracts%7Cpageprops&ppprop=disambiguation&explaintext=1&redirects=1&titles=' + jt });
        });
        var res = q.length ? UrlFetchApp.fetchAll(q.map(function (y) { return { url: y.url, muteHttpExceptions: true, headers: UA }; })) : [], busy = false;
        res.forEach(function (r, k) {
          var c = r.getResponseCode(), y = q[k]; if (c === 429 || c >= 500) { busy = true; y.x.busy = true; return; } if (c !== 200) return;
          try { var j = JSON.parse(r.getContentText()); if (y.k === 'zh') y.x.zh = j.type === 'disambiguation' ? '' : j.extract || ''; else { var pg = ((j.query || {}).pages || [])[0] || {}; y.x.ja = (pg.pageprops || {}).disambiguation !== undefined ? '' : pg.extract || ''; } } catch (e) {}
        });
        var ask = part.filter(function (x) { return !x.busy && !(x.zh && x.zh.length > 25) && x.ja && x.ja.length > 25; }), tr = {};
        if (ask.length) try {
          ai++; tr = toZh_(ask.map(function (x) { return { n: String(x.r[2] || x.r[1]), t: x.ja }; }));
        } catch (e) { ask.forEach(function (x) { x.busy = true; }); why = String(e.message).slice(0, 220); if (/上限|per ?day|limit: 0/i.test(e.message) || ++miss > 4) { left = []; } else Utilities.sleep(/quota|rate|exhausted/i.test(e.message) ? 30000 : 8000); }   // 只有當天額度用完才停；每分鐘上限、忙線就等一下再試
        ask.forEach(function (x, k) { x.tr = tr[k] || ''; });
        part.forEach(function (x) {
          if (x.busy) { bad++; return; }
          sh.getRange(x.i + 2, 22, 1, 3).setValues([[x.zh && x.zh.length > 25 ? trad_(lead_(x.zh)) : x.tr || '', seasons_((x.ja || '') + (x.zh || ''), String(x.r[6]), [x.r[1], x.r[2], x.r[4]].join(' ')).join('；'), Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd')]]); done++;
        });
        Utilities.sleep(busy ? 15000 : 900); if (busy) size = 4;
      }
      return { total: total, done: done, left: total - done, ai: ai, busy: bad, why: why, sec: Math.round((Date.now() - t0) / 1000) };
    },

    /** 附近的商店街、名產店、當地品牌：附近搜尋沒有這種分類，改用文字找（words 最多 2 個）。只回當下查到的，評分不長期存 */
    'places.local': function (a, who) {
      need_(who, 'viewer');
      var lat = Number(a.lat), lng = Number(a.lng), rad = Math.min(2000, Number(a.radius) || 1200), words = (a.words || []).slice(0, 2).map(function (w) { return String(w).slice(0, 40); }).filter(Boolean);
      if (!isFinite(lat) || !isFinite(lng) || a.lat == null) throw new Error('沒有位置'); if (!words.length) throw new Error('沒有要找的東西');
      var cache = CacheService.getScriptCache(), ck = 'lo1_' + [lat.toFixed(3), lng.toFixed(3), rad].concat(words).join('_'), hit = cache.get(ck); if (hit) return JSON.parse(hit);
      var seen = {}, out = [], dy = rad / 111320, dx = dy / Math.max(0.2, Math.cos(lat * Math.PI / 180));
      words.forEach(function (w) {
        use_('g.local');
        var j = gplaces_('places:searchText', { textQuery: w, languageCode: 'zh-TW', maxResultCount: 15, locationRestriction: { rectangle: { low: { latitude: lat - dy, longitude: lng - dx }, high: { latitude: lat + dy, longitude: lng + dx } } } },
          'places.id,places.displayName,places.rating,places.userRatingCount,places.primaryType,places.primaryTypeDisplayName,places.location,places.businessStatus,places.regularOpeningHours');
        (j.places || []).forEach(function (x) { var p = slimPlace_(x); if (seen[p.gid] || p.lat == null || /^CLOSED/.test(p.status) || (p.rating || 0) < 3.6 || p.count < 20 || /restaurant|cafe|lodging|hotel|parking|station/.test(x.primaryType || '')) return;
          seen[p.gid] = 1; out.push({ gid: p.gid, name: p.name, rating: p.rating, count: p.count, type: p.type, pt: x.primaryType || '', lat: p.lat, lng: p.lng, periods: p.periods }); });
      });
      var r = { places: out }; try { cache.put(ck, JSON.stringify(r), 21600); } catch (e) {}
      return r;
    },

    /** 景點特色：維基百科原文 → AI 整理成「這裡要做什麼」。每一條都要附原文，原文裡找不到就丟掉；不寫票價、時間。
     *  items: [{id, name, ja, wd}]，一次最多 6 個。整理過的存在 guides 工作表，下次直接用 */
    'places.guide': function (a, who) {
      need_(who, 'editor');
      var items = (a.items || []).slice(0, 6), out = {}, need = [];
      var sh = sheet_('guides'); if (!sh) { sh = ss_().insertSheet('guides'); sh.appendRow(['key', 'name', 'json', 'at']); }
      var rows = sh.getDataRange().getValues(), at = {}; for (var i = 1; i < rows.length; i++) at[rows[i][0]] = i;
      items.forEach(function (x) {
        x.key = x.wd || 'n:' + norm_(x.ja || x.name); var r = at[x.key];
        if (r && !a.fresh) { var g = JSON.parse(rows[r][2]); if (g.do.length || (g.v === 2 && Date.now() - g.at < 30 * 864e5)) { out[x.id] = g; return; } }
        need.push(x);
      });
      if (need.length) wikiTexts_(need);
      var ask = need.filter(function (x) { return x.text && x.text.length > 150; });
      if (ask.length) {
        use_('ai');
        var ans = gemini_([{ text: GUIDE_PROMPT + '\n\n' + ask.map(function (x, k) { return '### ' + k + '：' + (x.ja || x.name) + '\n' + x.text; }).join('\n\n') }], { fast: false }).data;
        ask.forEach(function (x, k) { x.ans = ((ans.places || []).filter(function (p) { return Number(p.i) === k; })[0]) || {}; });
      }
      need.forEach(function (x) {
        var g = guideOf_(x); out[x.id] = g; if (!g.do.length && x.busy) { g.retry = true; return; }   // 沒連上，不存，下次再試
        var row = [x.key, x.ja || x.name, JSON.stringify(g), g.at], r = at[x.key];
        if (r) sh.getRange(r + 1, 1, 1, 4).setValues([row]); else sh.appendRow(row);
      });
      return { guides: out };
    },

    /* ---------- 機票：確認價格、找賣家（SerpApi，每天最多 20 次） ---------- */
    'flights.confirmOut': function (a, who) {
      need_(who, 'viewer');
      var adults = Number(a.adults) || 2;
      var cache = CacheService.getScriptCache(), ck = 'fo_' + [a.from || 'KHH', a.code, a.out, a.ret, adults].join('_'), hit = cache.get(ck);
      var j = hit ? JSON.parse(hit) : serp_({ engine: 'google_flights', departure_id: HOMES.indexOf(a.from) < 0 ? 'KHH' : a.from, arrival_id: a.code, outbound_date: a.out, return_date: a.ret,
        type: 1, adults: adults, stops: 1, currency: 'TWD', hl: 'zh-TW', gl: 'tw' });
      if (!hit) { try { cache.put(ck, JSON.stringify({ best_flights: j.best_flights, other_flights: j.other_flights, price_insights: j.price_insights, search_metadata: { google_flights_url: (j.search_metadata || {}).google_flights_url } }), 3000); } catch (e) {} }
      var outs = (j.best_flights || []).concat(j.other_flights || []).map(function (o) { return flightOpt_(o, adults); })
        .filter(function (o) { return o.price; }).sort(function (x, y) { return x.price - y.price; }).slice(0, 8);
      var pi = j.price_insights || {};
      return { outs: outs, insights: { level: pi.price_level || '', typical: pi.typical_price_range || null }, gfUrl: (j.search_metadata || {}).google_flights_url || '', usage: usage_().serp };
    },
    'flights.confirmBook': function (a, who) {
      need_(who, 'viewer');
      var adults = Number(a.adults) || 2;
      var base = a.q ? fareArgs_(a.q) : { engine: 'google_flights', departure_id: HOMES.indexOf(a.from) < 0 ? 'KHH' : a.from, arrival_id: a.code, outbound_date: a.out, return_date: a.ret, type: 1, adults: adults, stops: 1, currency: 'TWD', hl: 'zh-TW', gl: 'tw' }; if (a.q) adults = base.adults;
      var rets = [], bt = a.bt;
      if (!bt) {
        var p2 = JSON.parse(JSON.stringify(base)); p2.departure_token = a.dt;
        var j2 = serp_(p2);
        rets = (j2.best_flights || []).concat(j2.other_flights || []).map(function (o) { return flightOpt_(o, adults); }).filter(function (o) { return o.price; }).sort(function (x, y) { return x.price - y.price; });
        bt = (rets.filter(function (o) { return o.bt; })[0] || {}).bt;
        if (!bt) return { rets: rets.slice(0, 6), sellers: [], note: '找不到可以訂票的回程', usage: usage_().serp };
      }
      var p3 = JSON.parse(JSON.stringify(base)); p3.booking_token = bt;
      var j3 = serp_(p3), sellers = [];
      (j3.booking_options || []).forEach(function (b) {
        [[b.together, ''], [b.departing, '去程'], [b.returning, '回程']].forEach(function (x) {
          var t = x[0]; if (!t) return;
          var req = t.booking_request || {};
          sellers.push({ part: x[1], seller: t.book_with || '', price: t.price || null, pp: t.price ? Math.round(t.price / adults) : null, title: t.option_title || '',
            bags: t.baggage_prices || [], ext: t.extensions || [], url: req.url || '', post: req.post_data || '', phone: t.booking_phone || '' });
        });
      });
      sellers.sort(function (x, y) { return (x.price || 9e9) - (y.price || 9e9); });
      return { rets: rets.slice(0, 6), chosen: bt, sellers: sellers, gfUrl: (j3.search_metadata || {}).google_flights_url || '', usage: usage_().serp };
    },

    /* ---------- YouTube 影片重點 → 口袋名單 ---------- */
    'video.analyze': function (a, who) {
      need_(who, 'editor');
      var vid = ytId_(a.url), transcript = String(a.transcript || '').trim();
      var fm = String(a.file || '').match(/^data:(video\/[\w.+-]+);base64,(.+)$/);
      var frames = (a.frames || []).slice(0, 80).map(function (f) { return { t: f && f.t, p: media_(f && f.u, 'image') }; }).filter(function (f) { return f.p; });
      var shots = (a.shots || []).slice(0, 6).map(function (u) { return media_(u, 'image'); }).filter(Boolean), audio = media_(a.audio, 'audio'), mix = frames.length || shots.length;
      if (!vid && !transcript && !fm && !mix) throw new Error('看不懂這個網址，請貼 YouTube 影片網址');
      if (fm && fm[2].length > 26e6) throw new Error('影片太大（上限約 18MB）。請剪短一點，或只錄重點那段');
      var meta = { vid: vid, url: vid ? 'https://www.youtube.com/watch?v=' + vid : String(a.url || ''), title: '', channel: '', thumb: vid ? 'https://i.ytimg.com/vi/' + vid + '/hqdefault.jpg' : '' };
      if (vid) {
        try {
          var o = JSON.parse(UrlFetchApp.fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(meta.url), { muteHttpExceptions: true }).getContentText());
          meta.title = o.title || ''; meta.channel = o.author_name || '';
        } catch (e) {}
      }
      use_('ai');
      var hint = String(a.hint || '').trim();
      var prompt = VIDEO_PROMPT + (hint ? '\n提示：影片地點在「' + hint + '」附近。' : '') + (meta.title ? '\n影片標題：' + meta.title : '');
      var parts = mix ? [{ text: prompt + '\n' + MIX_PROMPT + (a.url ? '\n來源：' + a.url : '') + (transcript ? '\n\n貼文文字：\n' + transcript.slice(0, 20000) : '') }] : transcript ? [{ text: prompt + '\n\n逐字稿：\n' + transcript.slice(0, 60000) }]
        : fm ? [{ inlineData: { mimeType: fm[1], data: fm[2] } }, { text: prompt + (a.url ? '\n影片來源：' + a.url : '') + (a.caption ? '\n貼文文字：' + String(a.caption).slice(0, 4000) : '') }]
        : [{ fileData: { fileUri: meta.url, mimeType: 'video/*' } }, { text: prompt }];
      if (fm) { meta.title = meta.title || String(a.title || '上傳的影片'); meta.url = a.url ? cleanUrl_(a.url) : ''; meta.thumb = ''; }
      if (mix) {
        frames.forEach(function (f) { parts.push({ text: '[畫面 ' + mmss_(f.t) + ']' }, f.p); });
        if (fm) parts.push({ text: '[影片]' }, { inlineData: { mimeType: fm[1], data: fm[2] } });
        if (audio) parts.push({ text: '[聲音]' }, audio);
        shots.forEach(function (p) { parts.push({ text: '[貼文截圖]' }, p); });
        if (!vid) meta.url = a.url ? cleanUrl_(a.url) : ''; if (!meta.title) meta.title = String(a.title || '');
      }
      var ai = gemini_(parts, { res: mix ? 'MEDIUM' : 'LOW', patient: true }), d = ai.data || {};
      if (mix && !meta.title) meta.title = String(d.title || (d.city ? d.city + ' 貼文重點' : '貼文重點'));
      var places = (d.places || []).slice(0, 25);
      var cands = [];
      try { cands = matchMany_(places, hint || d.city); } catch (e) { d.matchError = e.message; }
      places.forEach(function (pl, i) { pl.cands = cands[i] || []; });
      var from = [frames.length || fm || vid ? '影片畫面' : '', audio || fm || vid ? '影片聲音' : '', shots.length ? '截圖' : '', transcript ? '文字' : ''].filter(String);
      return { from: from, meta: meta, model: ai.model, summary: d.summary || '', city: d.city || '', country: d.country || '', points: d.points || [],
        places: places, souvenirs: d.souvenirs || [], transport: d.transport || [], matchError: d.matchError || '', usage: usage_() };
    },
    /** 自己換關鍵字重新找 Google 地點 */
    /** 擁有者：把所有收藏重新跟 Google 對一次，只列可疑的，不改資料 */
    'places.audit': function (a, who) {
      need_(who, 'owner');
      var ps = []; readDocs_().rows.forEach(function (r) { if (r[1] === 'place' && !r[5]) ps.push(JSON.parse(r[3])); });
      ps = ps.slice(Number(a.from) || 0, (Number(a.from) || 0) + 40);
      var cands = matchMany_(ps.map(function (p) { return { name: p.data.name, local: p.data.local, city: p.data.city }; }), ''), out = [];
      ps.forEach(function (p, i) {
        var d = p.data, chk = geoCheck_({ name: d.name, local: d.local, city: d.city }, cands[i]), why = chk.why.slice();
        if (d.lat == null) why.unshift('還沒定位');
        else if (chk.c && d.gid && chk.c.gid !== d.gid && dist_(d, chk.c) > 0.2) why.push('重新找到的是另一個地方：「' + chk.c.gname + '」，距離 ' + dist_(d, chk.c).toFixed(1) + ' 公里');
        if (why.length) out.push({ id: p.id, name: d.name, city: d.city, saved: d.gname || '', found: chk.c ? chk.c.gname : '', level: chk.level, why: why });
      });
      return { checked: ps.length, suspicious: out };
    },
    'places.search': function (a, who) {
      need_(who, 'viewer');
      return { cands: matchMany_([{ name: a.q, city: a.city || '' }], '')[0] || [] };
    },

    /** 讀截圖：AI 找出店名，再到 Google 地圖定位。images: data URL 陣列（最多 3 張） */
    'ai.shot': function (a, who) {
      need_(who, 'editor');
      var imgs = (a.images || []).slice(0, 3).map(function (u) { var m = String(u).match(/^data:(image\/[a-z+]+);base64,(.+)$/); return m ? { inlineData: { mimeType: m[1], data: m[2] } } : null; }).filter(Boolean);
      if (!imgs.length) throw new Error('沒有收到截圖');
      use_('ai');
      var hint = String(a.hint || '').trim();
      var ai = gemini_(imgs.concat([{ text: SHOT_PROMPT + (a.text ? '\n貼文文字：' + String(a.text).slice(0, 4000) : '') + (hint ? '\n提示：地點在「' + hint + '」。' : '') }]));
      var places = ((ai.data || {}).places || []).slice(0, 10), cands = [];
      try { cands = matchMany_(places, hint); } catch (e) {}
      places.forEach(function (pl, i) { pl.cands = cands[i] || []; });
      return { places: places, model: ai.model };
    },

    /** 伴手禮：{url} 或 {images:[data URL]}。回 {items, img, title}；不存東西，使用者確認後 App 才存 */
    'gift.read': function (a, who) {
      need_(who, 'editor');
      var url = cleanUrl_(a.url), imgs = (a.images || []).slice(0, 4).map(function (u) { var m = String(u).match(/^data:(image\/[a-z+]+);base64,(.+)$/); return m ? { inlineData: { mimeType: m[1], data: m[2] } } : null; }).filter(Boolean);
      if (!url && !imgs.length) throw new Error('請貼網址或選截圖');
      if (url && !imgs.length && /youtu\.?be/i.test(url)) throw new Error('影片請到「影片文章」分析，提到的商品會自動出現在伴手禮');
      var pg = url && !imgs.length ? goodsPage_(url) : null, src = pg ? [pg.title, pg.price, pg.text].join('\n') : null;
      use_('ai');
      var say = imgs.concat([{ text: GIFT_PROMPT + (pg ? '\n\n網站：' + (pg.site || (url.match(/^https?:\/\/([^\/]+)/) || [])[1]) + '\n標題：' + pg.title + (pg.price ? '\n網站標示的售價：' + pg.price : '') + '\n內容：\n' + pg.text : '') }]), res = imgs.length ? 'HIGH' : 'LOW', ai = gemini_(say, { fast: true, res: res });
      var pick = function (d) { return Array.isArray(d) ? d : (d || {}).items; }, items = goods_(pick(ai.data), src), tried = ai.tried || [];
      if (!items.length && imgs.length) { tried = tried.concat(ai.model + '：看不出商品'); ai = gemini_(say, { res: res }); items = goods_(pick(ai.data), src); }   // 快速模型看不出來，才換慢的（2026-12-31：截圖停在讀取中）
      items = giftZh_(items);
      if (!items.length) throw new Error(imgs.length ? '截圖裡看不出商品，直接打名稱就好' : '這個網頁看不出是什麼商品，改用截圖或直接打名稱');
      var im = pg ? grabImg_(pg.cover) : ''; return { items: items, img: a.noImg ? 'size:' + im.length : im, title: pg ? pg.title.slice(0, 120) : '', url: url, model: ai.model, tried: tried };
    },

    /* ---------- 設定金鑰（擁有者用手機設定，不用開 Apps Script） ---------- */
    /** 家人的手機進「管理員設定」：輸入管理員密碼 → 回擁有者權杖（只存在那次開 App 的記憶體） */
    'admin.unlock': function (a) {
      var cache = CacheService.getScriptCache(), bad = Number(cache.get('pin_bad') || 0);
      if (bad >= 10) throw new Error('密碼錯太多次，請 1 小時後再試');
      var p = PropertiesService.getScriptProperties(), h = p.getProperty('ADMIN_PIN');
      if (!h) throw new Error('管理員還沒設定密碼（請在管理員自己的手機設定）');
      if (pinHash_(String(a.pin || '').trim()) !== h) { cache.put('pin_bad', String(bad + 1), 3600); throw new Error('密碼不對'); }
      return { token: p.getProperty('OWNER_TOKEN') };
    },
    /** 擁有者權杖外流時換一組新的（舊的立刻失效） */
    'token.rotateOwner': function (a, who) {
      need_(who, 'owner');
      var t = Utilities.getUuid().replace(/-/g, '');
      PropertiesService.getScriptProperties().setProperty('OWNER_TOKEN', t);
      return { token: t };
    },
    'config.status': function (a, who) {
      need_(who, 'owner');
      var p = PropertiesService.getScriptProperties(), out = {};
      ['GEMINI_KEY', 'GOOGLE_MAPS_KEY', 'SERPAPI_KEY'].forEach(function (k) { var v = p.getProperty(k) || ''; out[k] = v ? '已設定（結尾 ' + v.slice(-4) + '）' : ''; });
      out.GEMINI_MODEL = p.getProperty('GEMINI_MODEL') || '';
      out.ADMIN_PIN = !!p.getProperty('ADMIN_PIN');
      out.NAS_IMG = (p.getProperty('NAS_IMG') || '').split('#')[0];   // 只回網址，不回密鑰
      out.NAS_IMG_WHO = p.getProperty('NAS_IMG_WHO') || '';
      return out;
    },
    'config.set': function (a, who) {
      need_(who, 'owner');
      if (['GEMINI_KEY', 'GEMINI_MODEL', 'ADMIN_PIN', 'NAS_IMG', 'NAS_IMG_WHO'].indexOf(a.name) < 0) throw new Error('這個設定不能從 App 改');
      if (a.name === 'ADMIN_PIN') {
        var pin = String(a.value || '').trim();
        if (pin.length < 6) throw new Error('管理員密碼至少 6 個字');
        PropertiesService.getScriptProperties().setProperty('ADMIN_PIN', pinHash_(pin));
        return { ok: true };
      }
      var v = String(a.value || '').replace(/[\s\u200b\u00a0"'「」]+/g, ''), p = PropertiesService.getScriptProperties();
      if (a.name === 'GEMINI_KEY' && v && !/^[A-Za-z0-9_\-.:~]{20,300}$/.test(v)) throw new Error('金鑰裡有不認得的字（長度 ' + v.length + '）。請只複製金鑰本身再貼一次');
      if (a.name === 'NAS_IMG' && v && !/^https:\/\/[a-z0-9.-]+\.ts\.net#[0-9a-f]{64}$/.test(v)) throw new Error('設定碼不完整。請打開「設定碼.txt」，從 https 開始整行複製再貼一次');
      if (a.name === 'NAS_IMG_WHO' && v && v !== 'all') throw new Error('只能是 all 或空白');
      if (v) p.setProperty(a.name, v); else p.deleteProperty(a.name);
      return { ok: true };
    },
    /** 比較各模型＋思考設定的速度（只給擁有者，測試用） */
    'ai.bench': function (a, who) {
      need_(who, 'owner');
      var key = key_('GEMINI_KEY'), out = [], prompt = String(a.text || '把這段整理成 JSON {"name":"店名"}：挽肉と米 京都 京都市東山区清本町363');
      (a.tries || [['gemini-flash-latest', null], ['gemini-flash-latest', { thinkingLevel: 'minimal' }], ['gemini-flash-latest', { thinkingLevel: 'low' }], ['gemini-flash-latest', { thinkingBudget: 0 }],
        ['gemini-flash-lite-latest', null], ['gemini-flash-lite-latest', { thinkingBudget: 0 }], ['gemini-2.5-flash', { thinkingBudget: 0 }], ['gemini-2.5-flash-lite', null]]).forEach(function (t) {
        var gc = { responseMimeType: 'application/json', temperature: 0.2 }; if (t[1]) gc.thinkingConfig = t[1];
        var t0 = Date.now();
        var res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + t[0] + ':generateContent', {
          method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key },
          payload: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: gc }) });
        var j = {}; try { j = JSON.parse(res.getContentText() || '{}'); } catch (e) {}
        out.push({ m: t[0], cfg: t[1], code: res.getResponseCode(), ms: Date.now() - t0, ver: j.modelVersion || '', err: j.error ? String(j.error.message).slice(0, 90) : '',
          think: ((j.usageMetadata || {}).thoughtsTokenCount) || 0 });
      });
      return out;
    },
    'ai.ping': function (a, who) {
      need_(who, 'owner');
      var r = gemini_([{ text: '只回傳 JSON：{"ok":true,"msg":"用一句繁體中文打招呼"}' }]);
      return { model: r.model, reply: (r.data || {}).msg || '' };
    },

    /* ---------- 網頁文章重點 → 口袋名單 ---------- */
    /** 分析到一半斷線：用編號拿結果。state＝none（沒收到）、run（還在做）、done、fail */
    'job.get': function (a, who) { need_(who, 'editor'); if (!/^[0-9a-f]{32}$/.test(a.id || '')) throw new Error('編號不對'); return jobGet_(a.id); },
    'web.analyze': function (a, who) {
      need_(who, 'editor');
      var url = cleanUrl_(a.url), pasted = String(a.text || '').trim();
      if (!url && !pasted) throw new Error('請貼網址');
      var pg = pasted ? { title: '', site: '', cover: '', imgs: [], text: pasted.slice(0, 60000) } : pageText_(url);
      use_('ai');
      var hint = String(a.hint || '').trim();
      var ai = gemini_([{ text: WEB_PROMPT + (pg.social ? '\n這是社群貼文（影片的說明文字），只有文字沒有影片內容，盡量從文字找出店名和地點。' : '') + (hint ? '\n提示：文章地點在「' + hint + '」附近。' : '') + '\n\n文章標題：' + pg.title + '\n\n文章內容：\n' + pg.text }], { patient: true }), d = ai.data || {};
      var places = (d.places || []).slice(0, 25);
      places.forEach(function (pl) { var n = parseInt(pl.img, 10); pl.img = n > 0 && pg.imgs[n - 1] ? pg.imgs[n - 1].src : ''; });
      var cands = [];
      try { cands = matchMany_(places, hint || d.city); } catch (e) { d.matchError = e.message; }
      places.forEach(function (pl, i) { pl.cands = cands[i] || []; });
      return { platform: pg.site && pg.social ? pg.site : 'Web', meta: { url: url, title: pg.title, channel: pg.site || (url.match(/^https?:\/\/([^\/]+)/) || [])[1] || '', thumb: pg.cover || (pg.imgs[0] || {}).src || '', vid: '' },
        model: ai.model, summary: d.summary || '', city: d.city || '', country: d.country || '', points: d.points || [], places: places,
        souvenirs: d.souvenirs || [], transport: d.transport || [], images: pg.imgs.slice(0, 40), matchError: d.matchError || '' };
    },

    /** iPhone 捷徑用：{text, url, hint, dryRun}。永遠回 {msg}，捷徑直接顯示成通知 */
    'quick.add': function (a, who) {
      need_(who, 'editor');
      var text = String(a.text || '').trim(), url = cleanUrl_(a.url || '') || String(a.url || '').slice(0, 500), hint = String(a.hint || '').trim();
      if (text.length < 4 && !url) return { msg: '沒有收到文字。請分享截圖、網頁，或先複製文字再執行捷徑', added: [] };
      try {
        use_('ai');
        var t0 = Date.now();
        var ai = gemini_([{ text: QUICK_PROMPT + (hint ? '\n提示：地點在「' + hint + '」。' : '') + (url ? '\n來源網址：' + url : '') + '\n\n辨識出的文字：\n' + text.slice(0, 12000) }], { fast: true });
        var d = ai.data || {}, places = (d.places || []).slice(0, 10);
        var loose = giftZh_(goods_(d.goods, null));   // 只講商品、沒講是哪家店的
        if (!places.length && !loose.length) return { msg: '沒有找到店名或地點。可以改用 App 裡的「＋ 收藏」自己搜尋', added: [] };
        var cands = places.length ? matchMany_(places, hint || d.city) : [];
        var lock = LockService.getScriptLock(); lock.waitLock(20000);
        var added = [], dup = [], miss = [], doubt = [], goodsN = 0;
        try {
          var t = readDocs_(), have = {};
          t.rows.forEach(function (r) { if (r[1] === 'place' && !r[5]) { try { var g = JSON.parse(r[3]).data.gid; if (g) have[g] = 1; } catch (e) {} } });
          places.forEach(function (pl, i) {
            var chk = geoCheck_({ name: pl.name, local: pl.local, city: pl.city || hint || d.city }, cands[i]), c = chk.c;
            if (!c) { miss.push(pl.name); return; }
            if (have[c.gid]) { dup.push(pl.name); return; }
            if (chk.level !== '精準') doubt.push(pl.name + '（' + chk.why[0] + '）');
            have[c.gid] = 1;
            var type = ['餐廳', '咖啡甜點', '景點', '購物', '百貨', '伴手禮', '住宿', '其他'].indexOf(pl.type) >= 0 ? pl.type : (c.kind || '其他');
            var note = [pl.items ? '推薦：' + pl.items : '', pl.tips ? '注意：' + pl.tips : '', pl.hours ? '營業：' + pl.hours : ''].filter(String).join('\n');
            var doc = { id: newId_('plc'), kind: 'place', trip: null, owner: who.name || '捷徑', v: 1, updated: Date.now(), deleted: false, schema: 1,
              data: { name: pl.name || c.gname, local: pl.local || '', type: type, country: c.country || d.country || '', city: c.city || pl.city || '', area: c.area || '',
                note: note, tags: ['捷徑'], shots: [], url: url, platform: /threads/i.test(url) ? 'Threads' : /instagram/i.test(url) ? 'Instagram' : /youtu/i.test(url) ? 'YouTube' : url ? 'Web' : '',
                costs: priceToCost_(pl.price, c.country || d.country, type), gid: c.gid, gname: c.gname, lat: c.lat, lng: c.lng, geoAt: Date.now(), geoSrc: 'google', geoLevel: chk.level, geoWhy: chk.why,
                status: '待確認', source: 'shortcut', srcText: text.slice(0, 1500) } };
            if (!a.dryRun) writeDoc_(t, doc);
            (pl.goods || []).slice(0, 8).forEach(function (g) {
              if (!g || !g.name) return;
              var sv = { id: newId_('svn'), kind: 'souvenir', trip: null, owner: who.name || '捷徑', v: 1, updated: Date.now(), deleted: false, schema: 1,
                data: { name: g.name, price: g.price || '', cost: priceToCost_(g.price, doc.data.country, '購物')[0] || null, note: g.note || '', shop: pl.name, placeId: doc.id, placeGid: c.gid,
                  city: doc.data.city, country: doc.data.country, bought: false, source: 'shortcut', url: url } };
              if (!a.dryRun) writeDoc_(t, sv);
              goodsN++;
            });
            added.push(pl.name + (c.gname && c.gname !== pl.name ? '（' + c.gname + '）' : ''));
          });
          var hv = {}; t.rows.forEach(function (r) { if (r[1] === 'souvenir' && !r[5]) { try { hv[JSON.parse(r[3]).data.name] = 1; } catch (e) {} } });
          loose.forEach(function (g) {
            if (hv[g.name]) return; hv[g.name] = 1;
            var sv = { id: newId_('svn'), kind: 'souvenir', trip: null, owner: who.name || '捷徑', v: 1, updated: Date.now(), deleted: false, schema: 1, data: { name: g.name, price: g.price, cost: g.cost || priceToCost_(g.price, d.country, '購物')[0] || null, note: g.note, shop: g.where, city: hint || '', country: d.country || '', bought: false, source: 'shortcut', url: url } };
            if (!a.dryRun) writeDoc_(t, sv); goodsN++;
          });
        } finally { unlock_(lock); }
        var msg = (added.length ? '已加入口袋名單：' + added.join('、') : goodsN ? '已加入伴手禮清單' : '沒有新增') + (goodsN ? '；伴手禮 ' + goodsN + ' 項' : '') + (dup.length ? '。已經收藏過：' + dup.join('、') : '') + (doubt.length ? '。位置要再看一下：' + doubt.join('、') : '') + (miss.length ? '。地圖找不到：' + miss.join('、') : '');
        return { msg: (a.dryRun ? '（測試，沒有存）' : '') + msg, added: added, dup: dup, miss: miss, doubt: doubt, ms: Date.now() - t0, model: ai.model };
      } catch (e) {
        return { msg: '失敗：' + (e.message || e), added: [] };
      }
    },
    /** 真實交通時間：legs=[{from:{lat,lng},to:{lat,lng},mode,allow}]。mode 可以指定 WALK、DRIVE、TRANSIT，allow 是 TRANSIT 只搭哪幾種（BUS、RAIL…）；
     *  沒指定就 1.2 公里內走路，其他大眾運輸。大眾運輸找不到改開車並標 noTransit。回 [{min, km, mode, lines, way}]，way＝搭哪條線、哪站上下 */
    'routes.legs': function (a, who) {
      need_(who, 'viewer');
      var legs = (a.legs || []).slice(0, 25);
      if (!legs.length) return { legs: [] };
      use_('g.route', legs.length);
      var key = key_('GOOGLE_MAPS_KEY');
      var hav = function (p, q) { var R = 6371, dLa = (q.lat - p.lat) * Math.PI / 180, dLo = (q.lng - p.lng) * Math.PI / 180;
        var h = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(p.lat * Math.PI / 180) * Math.cos(q.lat * Math.PI / 180) * Math.sin(dLo / 2) * Math.sin(dLo / 2); return 2 * R * Math.asin(Math.sqrt(h)); };
      var req = function (l, mode) {
        var body = { origin: { location: { latLng: { latitude: l.from.lat, longitude: l.from.lng } } }, destination: { location: { latLng: { latitude: l.to.lat, longitude: l.to.lng } } }, travelMode: mode, languageCode: 'zh-TW' };
        var al = mode === 'TRANSIT' && Array.isArray(l.allow) ? l.allow.filter(function (x) { return ['BUS', 'SUBWAY', 'TRAIN', 'LIGHT_RAIL', 'RAIL'].indexOf(x) >= 0; }) : []; if (al.length) body.transitPreferences = { allowedTravelModes: al };
        return { url: 'https://routes.googleapis.com/directions/v2:computeRoutes', method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(body),
          headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.legs.steps.travelMode,routes.legs.steps.transitDetails.transitLine.nameShort,routes.legs.steps.transitDetails.transitLine.name,routes.legs.steps.transitDetails.stopDetails.departureStop.name,routes.legs.steps.transitDetails.stopDetails.arrivalStop.name' } };
      };
      var modes = legs.map(function (l) { return ['WALK', 'DRIVE', 'TRANSIT'].indexOf(l.mode) >= 0 ? l.mode : hav(l.from, l.to) * 1.3 <= 1.2 ? 'WALK' : 'TRANSIT'; }), errs = [];
      var parse = function (r, mode) {
        var j = {}; try { j = JSON.parse(r.getContentText() || '{}'); } catch (e) {}
        var rt = (j.routes || [])[0]; if (!rt) { if (j.error) errs.push(mode + '：' + (j.error.message || j.error.status)); return null; }
        var lines = [], way = [];
        (((rt.legs || [])[0] || {}).steps || []).forEach(function (st) { var tl = st.transitDetails && st.transitDetails.transitLine; if (tl) { var n = tl.nameShort || tl.name; if (n && lines.indexOf(n) < 0) lines.push(n); var sd = st.transitDetails.stopDetails || {}; way.push({ line: n || '', from: (sd.departureStop || {}).name || '', to: (sd.arrivalStop || {}).name || '' }); } });
        return { min: Math.max(1, Math.round(parseInt(String(rt.duration || '0'), 10) / 60)), km: Math.round((rt.distanceMeters || 0) / 100) / 10, mode: mode, lines: lines, way: way.slice(0, 6) };
      };
      var res = UrlFetchApp.fetchAll(legs.map(function (l, i) { return req(l, modes[i]); })).map(function (r, i) { return parse(r, modes[i]); });
      var retry = []; res.forEach(function (x, i) { if (!x && modes[i] === 'TRANSIT') retry.push(i); });
      if (retry.length) {
        var r2 = UrlFetchApp.fetchAll(retry.map(function (i) { return req(legs[i], 'DRIVE'); }));
        retry.forEach(function (i, k) { res[i] = parse(r2[k], 'DRIVE'); if (res[i]) res[i].noTransit = true; });   // Google 不提供日本的大眾運輸路線給 API
      }
      return { legs: res, errs: errs.slice(0, 3) };
    },
    'places.mark': function (a, who) {
      need_(who, 'editor');
      if (a.status && PLACE_STATUS.indexOf(a.status) < 0) throw new Error('狀態只能是：' + PLACE_STATUS.join('、'));
      var sh = SpreadsheetApp.openById(PLACES_SHEET).getSheetByName('景點');
      var ids = sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        if (ids[i][0] !== a.id) continue;
        if (a.status) sh.getRange(i + 2, 18).setValue(a.status);
        if (a.rating !== undefined) sh.getRange(i + 2, 16).setValue(a.rating);
        if (a.note !== undefined) sh.getRange(i + 2, 19).setValue(a.note);
        return { ok: true };
      }
      throw new Error('找不到這個景點：' + a.id);
    },

    'whoami': function (a, who) { return who; },

    'sync.pull': function (a, who) {
      need_(who, 'viewer');
      /* 時間在讀之前記，查的時候再往回多看 1 分鐘：讀的當下別人剛好在寫，下次才拿得到（審查 A2）。重複拿到的 App 會略過 */
      var since = Number(a.since) || 0, from = since - 60000, at = Date.now(), t = readDocs_(), out = [], keys = mineKeys_(t, who);
      t.rows.forEach(function (r) {
        if (Number(r[4]) > from) {
          var doc = JSON.parse(r[3]);
          if (inScope_(who, doc) && (doc.kind !== 'mine' || isMine_(keys, doc))) out.push(clean_(doc, who));
        }
      });
      return { docs: out, serverTime: at };
    },

    /** 匯入行程檔（擁有者）：私人後台資料夾裡的 JSON 檔，內容是文件陣列；走跟同步一樣的檢查，已經有的不覆蓋 */
    'trip.import': function (a, who) {
      need_(who, 'owner');
      var it = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('HUB_FOLDER')).getFilesByName(String(a.name || ''));
      if (!it.hasNext()) throw new Error('私人資料夾裡找不到這個檔案');
      var t = readDocs_(), docs = JSON.parse(it.next().getBlob().getDataAsString()).filter(function (d) { return a.update || t.index[d.id] === undefined; });   // update：檔案裡有帶 base 的既有資料也送，走一般的合併規則
      var r = API['sync.push']({ docs: docs }, who);
      return { saved: r.saved.length, merged: r.merged.length, conflicts: r.conflicts, errors: r.errors };
    },

    /** 拿票券圖（只給可編輯的成員；檔案編號一定要在那張票券裡） */
    /** 旅途中翻譯：Google 翻譯（Apps Script 內建，不用金鑰）。失敗時 App 會改開 Google 翻譯 */
    'tools.tr': function (a, who) {
      need_(who, 'viewer');
      var LG = ['zh-TW', 'ja', 'en', 'ko', 'th', 'vi', 'fr', 'de', 'it', 'es', 'nl', 'cs', 'hu'], t = String(a.text || '').trim().slice(0, 2000);
      if (!t) throw new Error('沒有要翻譯的字'); if (LG.indexOf(a.sl) < 0 || LG.indexOf(a.tl) < 0 || a.sl === a.tl) throw new Error('不支援這個語言');
      use_('tr'); return { text: LanguageApp.translate(t, a.sl, a.tl) };
    },
    'files.get': function (a, who) {
      need_(who, 'viewer');
      var t = readDocs_(), i = t.index[a.id], doc = i === undefined ? null : JSON.parse(t.rows[i][3]);
      if (!doc || doc.kind !== 'mine' && doc.kind !== 'coupon') need_(who, 'editor');
      if (doc && doc.kind === 'mine' && !isMine_(mineKeys_(t, who), doc)) throw new Error('找不到這張票券');
      if (!doc || !privKey_(doc) || doc.deleted || !inScope_(who, doc)) throw new Error('找不到這張票券');
      if (((doc.data || {})[privKey_(doc)] || []).indexOf(a.ref) < 0 || !/^priv:/.test(a.ref)) throw new Error('找不到這個檔案');
      var b = DriveApp.getFileById(a.ref.slice(5)).getBlob();
      return { url: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) };
    },

    /** 回 saved、merged（自動合併）、conflicts（以雲端為準）、docs（手機要換成的雲端版本）。
     *  手機有送 base（改之前的版本）才能逐欄合併；沒送的舊版 App 照舊比版本號 */
    'sync.push': function (a, who) {
      need_(who, 'viewer');   // 只能看的人也會送「我加入了」；整批擋掉的話，手機連下載都不會做（2026-12-30 媽媽的手機）
      var docs = a.docs || [], conflicts = [], saved = [], errors = [], merged = [], back = [], by = who.member || who.role;
      var lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        var t = readDocs_(), keys = mineKeys_(t, who); t.later = {};
        docs.forEach(function (doc) {
          try {
            if (!doc || !/^[a-z]{3}_[0-9A-Z]{26}$/.test(doc.id) || KINDS.indexOf(doc.kind) < 0) throw new Error('格式不對');
            if (!inScope_(who, doc)) throw new Error('不在可編輯的旅程內');
            var had = t.index[doc.id] === undefined ? null : JSON.parse(t.rows[t.index[doc.id]][3]), mine = doc.kind === 'mine', drop = [];
            if (mine || (had && had.kind === 'mine')) {   // 我的票券：別人的不能改，也不回傳內容；優先於下面的權限判斷，只能看的人也能放自己的
              if (!keys.length) throw new Error('這支手機還沒連到你的名字，請先加入');
              if (!mine || (had && (had.kind !== 'mine' || !isMine_(keys, had)))) throw new Error('不能修改這一項');
              if (!doc.trip) throw new Error('格式不對');
            }
            if (who.role === 'viewer' && !mine) {   // 只收自己的加入時間，其他欄位和其他資料一律不收
              var pi = t.index[doc.id], pd = doc.id === who.member && pi !== undefined ? JSON.parse(t.rows[pi][3]) : null;
              if (!pd || pd.kind !== 'person' || pd.deleted) throw new Error('只能看，不能修改');
              if (!pd.data.joinedAt && (doc.data || {}).joinedAt) { pd.data.joinedAt = pd.updated = Date.now(); pd.v = Number(pd.v) + 1; pd.updatedBy = by; writeDoc_(t, pd); }
              merged.push(doc.id); back.push(clean_(pd, who)); return;
            }
            var i = t.index[doc.id], base = doc.base && doc.base.data ? doc.base : null, out = doc, clash = [], isMerge = false;
            if (i !== undefined) {
              var old = JSON.parse(t.rows[i][3]);
              if (!inScope_(who, old)) throw new Error('不在可編輯的旅程內');
              if (!base && Number(doc.v) <= Number(old.v)) { conflicts.push(doc.id); back.push(old); return; } // 別人先改過
              if (base && Number(base.v) !== Number(old.v)) {
                var r = mergeDoc_(old, doc); clash = r.clash; isMerge = true; out = r.doc;
                if (mine) {   // 同一個人兩支手機：以剛送來的為準，不開衝突（衝突那一筆大家都看得到）
                  clash.forEach(function (c) { if (c.field === '_deleted') { if (!doc.deleted) out = JSON.parse(JSON.stringify(doc)); } else out.data[c.field] = c.mine === null ? '' : c.mine; }); clash = [];
                }
                if (same_(out.data, old.data) && !!out.deleted === !!old.deleted) {   // 沒有新東西要寫（例如重送、或全部衝突）
                  if (clash.length) writeDoc_(t, conflictDoc_(old, doc, clash, by));
                  (clash.length ? conflicts : merged).push(doc.id); back.push(old); return;
                }
                out.v = Math.max(Number(old.v), Number(doc.v)) + 1;
              }
            }
            delete out.base; delete out.dirty;
            if (mine) {
              out.priv = had ? had.priv : keys[0]; if (out.deleted) out.data = { files: [] };
              drop = ((had && had.data && had.data.files) || []).filter(function (x) { return /^priv:/.test(x) && (out.data.files || []).indexOf(x) < 0; });
            } else delete out.priv;
            if (out.kind === 'person' && who.role !== 'owner' && out.data) { if (had && (had.data || {}).isOwner) out.data.isOwner = true; else delete out.data.isOwner; }   // 誰是擁有者只有擁有者能標，不然能看到他的私人票券
            var img = storePrivate_(out, a.priv); img = storeImages_(out) || img;
            out.updated = Date.now(); // 用後端時間，手機時間不準也不會漏同步
            out.updatedBy = by;
            if (JSON.stringify(out).length > MAX_JSON) throw new Error('資料太大');
            writeDoc_(t, out);
            drop.forEach(function (x) { try { DriveApp.getFileById(x.slice(5)).setTrashed(true); } catch (e) {} });   // 刪掉的入境 QR、證件不留檔
            if (clash.length) { writeDoc_(t, conflictDoc_(old, doc, clash, by)); conflicts.push(doc.id); } else if (isMerge) merged.push(doc.id); else saved.push(doc.id);
            if (isMerge || img) back.push(out);
          } catch (e) { errors.push({ id: doc && doc.id, error: String(e.message || e) }); conflicts.push(doc && doc.id); }
        });
        writeAll_(t);
      } finally { unlock_(lock); }
      return { saved: saved, merged: merged, conflicts: conflicts, errors: errors, docs: back };
    },

    /** 擁有者發權杖給成員：role = editor / viewer；trip 空白＝全部旅程 */
    'token.create': function (a, who) {
      need_(who, 'owner');
      if (!RANK[a.role] || a.role === 'owner') throw new Error('role 只能是 editor 或 viewer');
      var tok = Utilities.getUuid().replace(/-/g, '');
      sheet_('tokens').appendRow([tok, a.member || '', a.role, a.trip || '', '', a.note || '']);
      return { token: tok };
    },

    /* ---------- 邀請家人：擁有者產生 6 碼邀請碼，家人輸入就能用（不用帳號密碼） ---------- */
    'invite.create': function (a, who) {
      need_(who, 'owner');
      var role = a.role === 'viewer' ? 'viewer' : 'editor';
      var abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = '';
      for (var i = 0; i < 6; i++) code += abc.charAt(Math.floor(Math.random() * abc.length));
      var tok = Utilities.getUuid().replace(/-/g, ''), exp = Date.now() + 7 * 864e5;
      sheet_('tokens').appendRow([tok, a.member || '', role, a.trip || '', '', String(a.name || '').slice(0, 40), code, exp, 0]);
      var linked = false; if (!a.trip) try { linked = linkByName_(a.member, a.name, who); } catch (e) {}   // 連不成也照樣給邀請碼
      return { code: code, exp: exp, role: role, linked: linked };
    },
    /** 已經加入的人，自己加另一台手機、平板、電腦：同一個人、同樣權限、同樣範圍。1 天內有效、最多用 2 次（Safari 和主畫面 App 各一次） */
    'invite.self': function (a, who) {
      var own = who.role === 'owner', member = own ? String(a.member || '') : who.member;
      if (!member) throw new Error('這台裝置沒有連到你的名字，請跟邀請你的人拿新的邀請碼');
      var cache = CacheService.getScriptCache(), ck = 'self_' + member, k = Number(cache.get(ck) || 0);
      if (k >= 5) throw new Error('今天產生太多次了，請晚點再試');
      cache.put(ck, String(k + 1), 21600);
      var role = own ? 'editor' : who.role, name = '', d = readDocs_().rows.filter(function (x) { return x[0] === member && !x[5]; })[0];
      if (own && (!d || d[1] !== 'person' || !JSON.parse(d[3]).data.isOwner)) throw new Error('找不到你的名字，請先在「我」填好名字再試');
      try { name = JSON.parse(d[3]).data.name || ''; } catch (e) {}
      var abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = '';
      for (var i = 0; i < 6; i++) code += abc.charAt(Math.floor(Math.random() * abc.length));
      var exp = Date.now() + 864e5;
      sheet_('tokens').appendRow([Utilities.getUuid().replace(/-/g, ''), member, role, own ? '' : who.trip || '', '', String(name).slice(0, 40), code, exp, 3]);
      return { code: code, exp: exp, role: role };
    },
    'invite.redeem': function (a) {
      var code = String(a.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      var cache = CacheService.getScriptCache(), bad = Number(cache.get('inv_bad') || 0);
      if (bad > 30) throw new Error('嘗試太多次，請 1 小時後再試');
      var sh = sheet_('tokens'), n = sh.getLastRow();
      if (code.length === 6 && n >= 2) {
        var vals = sh.getRange(2, 1, n - 1, 9).getValues();
        for (var i = 0; i < vals.length; i++) {
          var r = vals[i];
          if (r[6] !== code) continue;
          if (r[4]) throw new Error('這個邀請已經停用，請跟邀請你的人拿新的');
          if (Number(r[7]) < Date.now()) throw new Error('邀請碼過期了，請跟邀請你的人拿新的');
          if (Number(r[8]) >= 5) throw new Error('這個邀請碼用太多次了，請跟邀請你的人拿新的');
          sh.getRange(i + 2, 9).setValue(Number(r[8]) + 1);
          var trip = r[3] ? (readDocs_().rows.filter(function (x) { return x[0] === r[3]; })[0] || null) : null;
          var tname = ''; try { tname = trip ? JSON.parse(trip[3]).data.name || '' : ''; } catch (e) {}
          return { token: r[0], role: r[2], trip: r[3] || '', tripName: tname, member: r[1] || '', name: r[5] || '' };
        }
      }
      cache.put('inv_bad', String(bad + 1), 3600);
      throw new Error('邀請碼不對，請再確認一次');
    },
    'invite.list': function (a, who) {
      need_(who, 'owner');
      var sh = sheet_('tokens'), n = sh.getLastRow(); if (n < 2) return { list: [] };
      return { list: sh.getRange(2, 1, n - 1, 9).getValues().filter(function (r) { return r[6] && (!a.trip || r[3] === a.trip); })
        .map(function (r) { return { member: r[1], role: r[2], trip: r[3], name: r[5], code: r[6], exp: Number(r[7]), uses: Number(r[8]), off: !!r[4] }; }) };
    },
    /** 停用某位成員的所有邀請和權杖 */
    'invite.revokeMember': function (a, who) {
      need_(who, 'owner');
      var sh = sheet_('tokens'), vals = sh.getDataRange().getValues(), k = 0;
      for (var i = 1; i < vals.length; i++) if (a.member && vals[i][1] === a.member && !vals[i][4]) { sh.getRange(i + 1, 5).setValue(1); k++; }
      return { revoked: k };
    },
    'token.revoke': function (a, who) {
      need_(who, 'owner');
      var sh = sheet_('tokens'), vals = sh.getDataRange().getValues();
      for (var i = 1; i < vals.length; i++) if (vals[i][0] === a.token) { sh.getRange(i + 1, 5).setValue(1); return { revoked: true }; }
      return { revoked: false };
    },
    /* ---------- 相簿：讀 NAS 產生、Cloud Sync 上傳到 Drive「TRAVEL-HUB 展示區」的展示版＋清單檔 ---------- */
    'album.trips': function (a, who) {
      var nas = nasImg_(who, a), idx = albumIndex_(nas);
      var trips = idx.trips.filter(function (t) { return albumAllowed_(who, t); }), fm = nas ? faceMap_() : null;
      return { trips: trips.map(function (t) {
        return { folder: t.folder, name: t.name, start: t.start, end: t.end, photos: t.photos, videos: t.videos, covers: nas ? nasCovers_(t, idx.generated, nas, fm) : albumCovers_(t.folder), hubTrip: t.hubTrip || '', place: t.place || '' };
      }), nas: nas ? nas.base : '', generated: idx.generated, canShare: who.role !== 'viewer' };
    },
    /** 相似照片統計（擁有者，只讀）：每趟相鄰兩張隔幾秒、同來源還是不同來源、原檔名一樣的有幾對 */
    'album.dups': function (a, who) {
      need_(who, 'owner');
      var n = nasImg_(who, { nas: 1 });
      return { trips: albumIndex_(n).trips.filter(function (t) { return !a.folder || t.folder.indexOf(a.folder) >= 0; }).map(function (t) {
        var it = nasManifest_(t.folder, n).items.filter(function (x) { return x.kind === 'photo' && x.t; }).sort(function (x, y) { return x.t < y.t ? -1 : 1; }), r = { folder: t.folder, photos: it.length, same: { s0: 0, s1: 0, s5: 0, s15: 0, s60: 0 }, other: { s0: 0, s1: 0, s5: 0, s15: 0, s60: 0 }, sameName: 0, src: {}, run: {}, hint: 0, edited: 0, eg: [] }, run = 1;
        var core = function (x) { return String(x.file).split('/').pop().replace(/^\d+-\d+_\d+_[^_]+_/, '').replace(/\.\w+$/, ''); };
        it.forEach(function (x, i) {
          r.src[x.src] = (r.src[x.src] || 0) + 1; if (x.hint) r.hint++; if (x.edited) r.edited++; if (!i) return;
          var p = it[i - 1], g = (new Date(x.t.slice(0, 19) + 'Z') - new Date(p.t.slice(0, 19) + 'Z')) / 1000, k = g < 1 ? 's0' : g <= 1 ? 's1' : g <= 5 ? 's5' : g <= 15 ? 's15' : g <= 60 ? 's60' : '';
          if (k) r[x.src === p.src ? 'same' : 'other'][k]++; if (g <= 5 && core(x) === core(p)) r.sameName++;
          if (g <= 5) { run++; if (r.eg.length < 12 && i % 7 === 0) r.eg.push([p.t.slice(5, 19), g, p.src, core(p), x.src, core(x), p.w + 'x' + p.h, x.w + 'x' + x.h].join(' ')); } else { r.run[run] = (r.run[run] || 0) + 1; run = 1; }
        });
        return r;
      }) };
    },
    /** 足跡地圖用：每本相簿在哪些地方有照片（約 1 公里一格＋張數）。看不到的相簿不給；一次最多算 20 秒，沒算完回 next */
    'album.spots': function (a, who) {
      var n = nasImg_(who, a), idx = albumIndex_(n), l = idx.trips.filter(function (t) { return albumAllowed_(who, t); }), out = [], t0 = Date.now(), cache = CacheService.getScriptCache(), i = Number(a.from) || 0;
      for (; i < l.length && (Date.now() - t0 < 20000 || !out.length); i++) {
        var t = l[i], key = 'spot_' + md5_(t.folder + '|' + t.photos + '|' + (n ? 1 : 0)), hit = cache.get(key), pts = hit ? JSON.parse(hit) : null;
        if (!pts) {
          var g = {}, m = albumRead_(t.folder, who, a), hm = hideMap_(t.folder);
          (m ? m.items : []).forEach(function (x) { if (x.gps && x.kind === 'photo' && hm[x.id] !== 'hide') { var k = x.gps.map(function (v) { return Number(v).toFixed(2); }).join(','); g[k] = (g[k] || 0) + 1; } });
          pts = Object.keys(g).map(function (k) { var q = k.split(','); return [+q[0], +q[1], g[k]]; }); try { cache.put(key, JSON.stringify(pts), 21600); } catch (e) {}
        }
        out.push({ folder: t.folder, name: t.name, start: t.start, end: t.end, hubTrip: t.hubTrip || '', pts: pts });
      }
      return { albums: out, next: i < l.length ? i : null };
    },
    /** 先把一趟（或全部）的編號數好。排在 commands 工作表用，一次最多數 4 分鐘 */
    'album.scan': function (a, who) {
      need_(who, 'owner');
      var t0 = Date.now(), max = Math.min(Number(a.ms) || 240000, 240000);
      return { trips: albumIndex_().trips.filter(function (t) { return !a.folder || t.folder === a.folder; }).map(function (t) {
        var left = max - (Date.now() - t0); if (left < 5000) return { folder: t.folder, skipped: true };
        var m = albumManifest_(t.folder, left); if (!m) return { folder: t.folder, none: true };
        return { folder: t.folder, items: m.items.length, ready: m.items.filter(function (x) { return x.fid; }).length, more: !!m.more, ms: Date.now() - t0 };
      }) };
    },
    'album.manifest': function (a, who) {
      var t = albumIndex_(nasImg_(who, a)).trips.filter(function (x) { return x.folder === a.folder; })[0];
      if (!t || !albumAllowed_(who, t)) throw new Error('找不到這趟旅程的相簿，或沒有權限');
      return albumOut_(albumRead_(t.folder, who, a), true, who.role !== 'viewer', who);
    },
    /** 這趟出現過的臉（分組），給命名和篩選的大頭照用。張數只算這趟的。 */
    'album.people': function (a, who) {
      var t = albumIndex_(nasImg_(who, a)).trips.filter(function (x) { return x.folder === a.folder; })[0];
      if (!t || !albumAllowed_(who, t)) throw new Error('找不到這趟旅程的相簿，或沒有權限');
      var m = albumRead_(t.folder, who, a), hm = hideMap_(t.folder), pj = nasPeople_(nasImg_(who, a)), fm = faceMap_(), me = me_(fm, who), by = {}, n = {};
      (m ? m.items : []).forEach(function (x) { if (x.kind !== 'photo' || !x.fid || hm[x.id] === 'hide') return; by[x.id] = x; (x.pp || []).forEach(function (g) { n[g] = (n[g] || 0) + 1; }); });
      return { canEdit: who.role !== 'viewer', isOwner: who.role === 'owner', members: who.role === 'owner' ? members_() : undefined, names: people_(fm).map(function (id) { return label_(fm, me, id); }).filter(function (v, i, l) { return v && l.indexOf(v) === i; }), groups: pj.groups.filter(function (g) { return n[g.id]; }).map(function (g) {
        var v = fm[g.id] || '', id = v && v !== '×' ? ref_(v) : '';
        return { id: g.id, n: n[g.id], name: id ? label_(fm, me, id) : v, person: who.role === 'owner' && id ? fm['m:' + id] || '' : undefined, faces: g.samples.filter(function (s) { return s.folder === t.folder && by[s.id]; })
          .map(function (s) { var x = by[s.id]; return { fid: x.fid, w: x.w, h: x.h, box: s.box }; }) };
      }).filter(function (g) { return g.faces.length; }).sort(function (x, y) { return y.n - x.n; }) };
    },
    /** 這組臉是誰。name：名字、'×'＝不用顯示、空白＝取消命名。同樣的名字＝同一個人 */
    'album.faceName': function (a, who) {
      need_(who, 'editor');
      var t = albumIndex_(nasImg_(who, a)).trips.filter(function (x) { return x.folder === a.folder; })[0], m = t && albumAllowed_(who, t) ? albumRead_(t.folder, who, a) : null, g = String(a.gid || '');
      if (!m || !m.items.some(function (x) { return (x.pp || []).indexOf(g) >= 0; })) throw new Error('這趟相簿裡沒有這個人');
      var fm = faceMap_(), me = me_(fm, who), v = a.name === '×' ? '×' : faceName_(a.name), old = fm[g] && fm[g] !== '×' ? ref_(fm[g]) : '';
      if (!v || v === '×') { faceSet_(g, v, who); return { gid: g, name: v }; }
      /* 已經有人認過、我用新的叫法：只改我自己看到的稱呼。a.other＝認錯了，其實是另一個人 */
      var hit = people_(fm).filter(function (id) { return label_(fm, me, id) === v; })[0], id = hit;
      if (!hit && old && !a.other) { call_(fm, me, old, v, who); id = old; if (old.indexOf('old:') === 0 && who.role === 'owner') faceSet_(g, fm[g], who); }
      else {
        id = hit || person_(fm, me, v, who, true);
        faceSet_(g, id.indexOf('old:') === 0 ? id.slice(4) : '@' + id, who);
        /* 兩個人各自先取了名字、後來合成同一個人：那個人原本的其他叫法一起帶過來 */
        if (old && old !== id && !a.other && !Object.keys(fm).some(function (k) { return /^g\d+$/.test(k) && k !== g && fm[k] !== '×' && ref_(fm[k]) === old; })) {
          Object.keys(fm).forEach(function (k) { if (/^k:/.test(k) && k.split('|')[1] === old && k !== 'k:' + me + '|' + old) { var to = k.split('|')[0] + '|' + id; if (!fm[to]) faceSet_(to, fm[k], who); } });
          var o = {}; try { o = JSON.parse(fm['i:' + old] || '{}'); } catch (e) {}
          if (o.by && o.by !== me && !fm['k:' + o.by + '|' + id]) faceSet_('k:' + o.by + '|' + id, o.n, who);
        }
      }
      if (a.person && who.role === 'owner') API['album.facePerson']({ gid: g, person: a.person, self: a.self }, who);
      return { gid: g, name: label_(faceMap_(), me, id) };
    },
    /** 我怎麼叫這個人（只改自己看到的；只能看的家人也可以） */
    'album.faceCall': function (a, who) {
      need_(who, 'viewer');
      var t = albumIndex_(nasImg_(who, a)).trips.filter(function (x) { return x.folder === a.folder; })[0], fm = faceMap_(), me = me_(fm, who), g = String(a.gid || ''), v = faceName_(a.name);
      if (!t || !albumAllowed_(who, t) || !/^g\d+$/.test(g) || !fm[g] || fm[g] === '×' || me === 'none') throw new Error('這組臉還沒有命名');
      var id = ref_(fm[g]);
      if (v && people_(fm).some(function (q) { return q !== id && label_(fm, me, q) === v; })) throw new Error('你已經有另一個人叫「' + v + '」');
      call_(fm, me, id, v, who);
      return { gid: g, name: label_(faceMap_(), me, id) };
    },
    /** 這個人是親友名單的誰（只有擁有者）：連好之後，照片裡有他的相簿他才看得到 */
    'album.facePerson': function (a, who) {
      need_(who, 'owner');
      var fm = faceMap_(), g = String(a.gid || ''), p = String(a.person || '');
      if (!fm[g] || fm[g] === '×') throw new Error('先幫這組臉取名字');
      if (p && !members_().some(function (q) { return q.id === p; })) throw new Error('親友名單裡找不到這個人');
      faceSet_('m:' + ref_(fm[g]), p, who);
      if (p && a.self) faceSet_('me:owner', p, who);
      faceSet_(g, fm[g], who);   // 擁有者確認過這組臉
      return { gid: g, person: p };
    },
    /** 誰看得到這本相簿（只有擁有者）。set：{ person, v: on／off／空白＝照片裡有他就看得到 } */
    'album.access': function (a, who) {
      need_(who, 'owner');
      var t = albumIndex_(nasImg_(who, a)).trips.filter(function (x) { return x.folder === a.folder; })[0]; if (!t) throw new Error('找不到這趟旅程的相簿');
      var ps = members_();
      if (a.set) {
        if (!ps.some(function (p) { return p.id === a.set.person; }) || ['on', 'off', ''].indexOf(a.set.v) < 0) throw new Error('資料不對');
        faceSet_('a:' + t.folder + '|' + a.set.person, a.set.v, who);
      }
      var ac = access_();
      return { on: ac.on, list: ps.filter(function (p) { return !p.owner && p.id !== ac.fm['me:owner']; }).map(function (p) {
        return { person: p.id, name: p.name, n: ac.seen[t.folder + '|' + p.id] || 0, set: ac.fm['a:' + t.folder + '|' + p.id] || '', see: !ac.on || inAlbum_(t.folder, p.id),
          linked: Object.keys(ac.fm).some(function (k) { return k.indexOf('m:') === 0 && ac.fm[k] === p.id; }) };
      }) };
    },
    /** 從相簿收起來／放回去（照片、影片都可以；檔案不刪） */
    'album.hide': function (a, who) {
      need_(who, 'editor');
      var t = albumIndex_(nasImg_(who, a)).trips.filter(function (x) { return x.folder === a.folder; })[0], m = t && albumAllowed_(who, t) ? albumRead_(t.folder, who, a) : null, id = String(a.id || '');
      if (!m || !m.items.some(function (q) { return q.id === id; })) throw new Error('找不到這張照片');
      faceSet_('h:' + t.folder + '|' + id, a.hide ? 'hide' : 'keep', who);
      return { id: id, hide: !!a.hide };
    },
    /** 只改一張照片的名單（認錯的時候）。names：陣列；null＝改回自動 */
    'album.faceFix': function (a, who) {
      need_(who, 'editor');
      var t = albumIndex_(nasImg_(who, a)).trips.filter(function (x) { return x.folder === a.folder; })[0], m = t && albumAllowed_(who, t) ? albumRead_(t.folder, who, a) : null, id = String(a.id || '');
      var x = m && m.items.filter(function (q) { return q.id === id; })[0];
      if (!x) throw new Error('找不到這張照片');
      var key = 'p:' + t.folder + '|' + id, v = '';
      var fm = faceMap_(), me = me_(fm, who);
      if (Array.isArray(a.names)) v = JSON.stringify(a.names.map(faceName_).filter(function (q, i, l) { return q && l.indexOf(q) === i; }).slice(0, 30).map(function (q) { var id = person_(fm, me, q, who); return id.indexOf('old:') === 0 ? id.slice(4) : '@' + id; }));
      faceSet_(key, v, who);
      return faceWho_(faceMap_(), t.folder, x, me);
    },
    /** 照片分段的地名：對不到行程景點時，用拍照位置找最近的景點名稱（Google 附近搜尋，依距離，200 公尺內）。
     *  只快取 6 小時（Google 規定地點資料不能長期存）；每次最多 20 段。 */
    'album.placeNames': function (a, who) {
      need_(who, 'viewer');
      /* 問過的永久存在私人資料夾 album-places.json（之前只記 6 小時，照片一多就把每月額度用完，後面的都沒有地名） */
      var st = jsonStore_('album-places.json'), d = st.d, changed = false;
      var out = (a.pts || []).slice(0, 20).map(function (p) {
        var la = Number(p[0]), lo = Number(p[1]), k = la.toFixed(3) + ',' + lo.toFixed(3);
        if (!isFinite(la) || !isFinite(lo)) return '';
        if (d[k] != null) return d[k];
        var name = null;
        [250, 800].some(function (r) {   // 先找旁邊有名的；沒有再放大，至少知道在哪一帶。不找餐廳（會跳出沒去過的店名）
          try {
            use_('g.placename');
            var j = gplaces_('places:searchNearby', {
              includedTypes: ['tourist_attraction', 'historical_landmark', 'church', 'park', 'museum', 'shopping_mall', 'train_station', 'airport', 'amusement_park', 'market', 'zoo', 'aquarium'],
              maxResultCount: 1, rankPreference: 'POPULARITY', languageCode: 'zh-TW',
              locationRestriction: { circle: { center: { latitude: la, longitude: lo }, radius: r } }
            }, 'places.displayName');
            name = (((j.places || [])[0] || {}).displayName || {}).text || '';
          } catch (e) { return true; }   // 額度用完或連不上：不存，下次再問
          return !!name;
        });
        if (name === null) return '';
        d[k] = name; changed = true; return name;
      });
      if (changed) st.save();
      return { names: out };
    },
    /** 切換到 NAS 之前的比對（擁有者，只讀）：雲端每一張在 NAS 都有沒有；再實際打開幾張確認 */
    'album.compare': function (a, who) {
      need_(who, 'owner');
      var n = nasImg_(who, { nas: 1 }); if (!n) throw new Error('還沒設定 NAS 照片');
      var ni = {}; albumIndex_(n).trips.forEach(function (t) { ni[t.folder] = t; });
      var out = { trips: albumIndex_(null).trips.filter(function (t) { return !a.folder || t.folder === a.folder; }).map(function (t) {
        var root = childFolder_(displayFolder_(), t.folder), m = root ? readJsonFile_(root, 'manifest.json') : null, q = ni[t.folder] ? nasManifest_(t.folder, n) : null, have = {};
        if (!m || !q) return { folder: t.folder, error: m ? 'NAS 沒有這趟' : '雲端沒有清單' };
        q.items.forEach(function (x) { if (x.file) have[x.id] = x; });
        var want = m.items.filter(function (x) { return x.file; }), miss = want.filter(function (x) { return !have[x.id]; }), hit = want.filter(function (x) { return have[x.id]; }), k = Math.min(20, hit.length);
        var pick = []; for (var i = 0; i < k; i++) pick.push(have[hit[Math.floor(hit.length * i / k)].id]);
        var ok = UrlFetchApp.fetchAll(pick.map(function (x) { return { url: n.base + '/' + (x.kind === 'video' ? 'l' : 's') + '/' + (x.kind === 'video' ? x.pfid || x.fid : x.fid).slice(4).split('/').map(encodeURIComponent).join('/'), muteHttpExceptions: true, followRedirects: false }; })).filter(function (r) { return r.getResponseCode() === 200; }).length;
        return { folder: t.folder, cloud: want.length, nas: Object.keys(have).length, missing: miss.length, names: miss.slice(0, 10).map(function (x) { return x.file; }), opened: ok + '/' + k };
      }) };
      try { out.usedGB = Math.round(DriveApp.getStorageUsed() / 1e7) / 100; } catch (e) {}
      return out;
    },

    /** 小圖做好了沒（擁有者，只讀）：每趟平均抽幾張，只要前 1 KB，看給的是小圖（webp）還是原本的大圖、多久有回應 */
    'album.thumbs': function (a, who) {
      need_(who, 'owner');
      var n = nasImg_(who, { nas: 1 }); if (!n) throw new Error('還沒設定 NAS 照片');
      var k = Math.min(60, a.n || 30), pg = nasPeople_(n).groups, fm = faceMap_();
      return { trips: albumIndex_(n).trips.filter(function (t) { return !a.folder || t.folder.indexOf(a.folder) >= 0; }).map(function (t) {
        var it = nasManifest_(t.folder, n).items.filter(function (x) { return x.fid && x.kind !== 'video'; }), pick = [], r = { name: t.name, photos: it.length, small: 0, big: 0, bad: 0 }, kb = { small: 0, big: 0 };
        for (var i = 0; i < k && i < it.length; i++) pick.push(it[Math.floor(it.length * i / Math.min(k, it.length))]);
        /* 認臉進度：看過幾張、每組幾張、有沒有命名（不給名字） */
        r.read = it.filter(function (x) { return x.nf != null; }).length; var cn = {}; it.forEach(function (x) { (x.pp || []).forEach(function (g) { cn[g] = (cn[g] || 0) + 1; }); });
        r.groups = pg.filter(function (g) { return cn[g.id]; }).map(function (g) { return cn[g.id] + (fm[g.id] === '×' ? ' 不顯示' : fm[g.id] ? '' : ' 沒命名') + (g.samples.some(function (s) { return s.folder === t.folder; }) ? '' : ' 沒大頭照'); });
        /* 一次 5 張（跟手機差不多）：有一張連不上整批都會丟錯誤，就一張一張再試，記下連不上幾次 */
        var ms = [], one = function (l) {
          var t0 = Date.now(), res = UrlFetchApp.fetchAll(l.map(function (x) { return { url: n.base + '/s/' + x.fid.slice(4).split('/').map(encodeURIComponent).join('/'), headers: { Range: 'bytes=0-1023' }, muteHttpExceptions: true, followRedirects: false }; })); ms.push(Date.now() - t0);
          res.forEach(function (q) {
            var h = q.getHeaders(), c = q.getResponseCode(), z = c === 206 || c === 200 ? (/webp/.test(h['Content-Type'] || h['content-type'] || '') ? 'small' : 'big') : 'bad'; r[z]++;
            var m = /\/(\d+)$/.exec(h['Content-Range'] || h['content-range'] || ''); if (m && kb[z] !== undefined) kb[z] += +m[1] / 1024;
          });
        };
        r.down = 0;
        for (i = 0; i < pick.length; i += 5) { var part = pick.slice(i, i + 5); try { one(part); } catch (e) { part.forEach(function (x) { try { one([x]); } catch (e2) { r.down++; } }); } }
        r.msAvg = ms.length ? Math.round(ms.reduce(function (p, q) { return p + q; }, 0) / ms.length) : 0; r.msMax = Math.max.apply(null, ms.concat(0));
        r.kbSmall = r.small ? Math.round(kb.small / r.small) : 0; r.kbBig = r.big ? Math.round(kb.big / r.big) : 0; return r;
      }) };
    },

    /* ---------- 沒有 NAS 的家人從 App 上傳 ----------
     * App 切成小段傳到私人資料夾 → NAS 每天來拿（用照片出口的密鑰簽章）→ 進相簿後 NAS 回報，這裡才把雲端那份丟垃圾桶。 */
    'up.part': function (a, who) {
      need_(who, 'viewer');
      if (who.role !== 'owner' && !who.member) throw new Error('這台裝置沒有連到你的名字，請用邀請碼重新加入');
      var id = String(a.id || ''), n = Number(a.n), i = Number(a.i), by = who.member || 'owner', data = String(a.data || ''), name = String(a.name || '').replace(/[\\\/:*?"<>|\u0000-\u001f]/g, '').replace(/^[=+\-@'\s]+/, '').slice(-80);
      if (!/^[0-9a-f]{32}$/.test(id) || !(n >= 1 && n <= 60 && n % 1 === 0) || !(i >= 0 && i < n && i % 1 === 0) || !/^[0-9a-f]{64}$/.test(a.sha || '') || !data || data.length > UP_PART) throw new Error('上傳的內容不對');
      if (!/\.(jpe?g|heic|heif|png|mov|mp4|m4v)$/i.test(name)) throw new Error('只能上傳照片和影片');
      var f = upFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(data), 'application/octet-stream', id + '.' + i)), lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        var sh = upSheet_(), row = upRow_(sh, id), r = row ? sh.getRange(row, 1, 1, UP_COLS).getValues()[0] : [id, by, myName_(who) || '家人', name, Number(a.size) || 0, Number(a.mtime) || 0, String(a.folder || '').slice(0, 60), n, '{}', 'part', '', Date.now()];
        if (r[1] !== by || Number(r[7]) !== n || (r[9] !== 'part')) { f.setTrashed(true); if (r[1] === by && r[9] !== 'part') return { id: id, status: r[9] }; throw new Error('上傳的內容不對'); }
        var ps = JSON.parse(r[8]); if (ps[i]) { try { DriveApp.getFileById(ps[i][0]).setTrashed(true); } catch (e) {} }   // 重傳同一段
        ps[i] = [f.getId(), a.sha]; r[8] = JSON.stringify(ps); r[11] = Date.now();
        if (Object.keys(ps).length === n) r[9] = 'ready';
        if (row) sh.getRange(row, 1, 1, UP_COLS).setValues([r]); else sh.appendRow(r);
        return { id: id, status: r[9] };
      } finally { unlock_(lock); }
    },
    /** 我上傳的進度（擁有者看得到全部） */
    'up.mine': function (a, who) {
      need_(who, 'viewer');
      var sh = upSheet_(), n = sh.getLastRow(), o = { ready: 0, wait: 0, done: 0, notes: [] };
      if (n >= 2) sh.getRange(2, 1, n - 1, UP_COLS).getValues().forEach(function (r) {
        if (who.role !== 'owner' && r[1] !== who.member) return;
        if (o[r[9]] !== undefined) o[r[9]]++; if (r[9] === 'wait' && o.notes.indexOf(r[10]) < 0) o.notes.push(r[10]);
      });
      return o;
    },
    /** NAS 專用：list／get／wait／done。不用權杖，要有照片出口密鑰的簽章，10 分鐘內有效 */
    'up.nas': function (a) {
      nasSigned_(a);
      var b = JSON.parse(a.body), sh = upSheet_(), n = sh.getLastRow(), rows = n >= 2 ? sh.getRange(2, 1, n - 1, UP_COLS).getValues() : [], at = function (id) { for (var i = 0; i < rows.length; i++) if (rows[i][0] === id) return i; throw new Error('找不到這個檔案'); };
      if (a.op === 'list') return { files: rows.filter(function (r) { return r[9] === 'ready' || r[9] === 'wait' && r[10].indexOf('NAS 收件夾') < 0; }).slice(0, 2000).map(function (r) {
        var ps = JSON.parse(r[8]), sha = []; for (var i = 0; i < Number(r[7]); i++) sha.push(ps[i][1]);
        return { id: r[0], by: r[2], name: r[3], size: Number(r[4]), mtime: Number(r[5]), sha: sha };
      }) };
      if (a.op === 'get') return { data: Utilities.base64Encode(DriveApp.getFileById(JSON.parse(rows[at(b.id)][8])[b.i][0]).getBlob().getBytes()) };
      if (a.op === 'wait') { sh.getRange(at(b.id) + 2, 10, 1, 2).setValues([['wait', String(b.note || '').slice(0, 80)]]); return { ok: 1 }; }
      if (a.op === 'done') {
        b.ids.forEach(function (id) {
          var i; try { i = at(id); } catch (e) { return; } var ps = JSON.parse(rows[i][8]);
          Object.keys(ps).forEach(function (k) { try { DriveApp.getFileById(ps[k][0]).setTrashed(true); } catch (e) {} });
          sh.getRange(i + 2, 9, 1, 3).setValues([['{}', 'done', '']]);
        });
        return { ok: 1 };
      }
      throw new Error('沒有這個動作');
    },

    /** NAS 專用：每天把資料庫抓回家存（使用者 2026-12-28）。list／sheet／file／done，簽章跟 up.nas 一樣。只能讀，不能改資料。
     *  權杖和邀請碼不給：備份外流也進不了 App */
    'db.nas': function (a) {
      nasSigned_(a); var b = JSON.parse(a.body), p = PropertiesService.getScriptProperties();
      if (a.op === 'list') return { version: API.ping().version, sheets: DB_SHEETS.concat('景點').filter(dbSheet_), files: dbFiles_() };
      if (a.op === 'sheet') {
        var bs = dbSheet_(b.name); if (!bs) throw new Error('沒有這張表');
        return { name: b.name, rows: bs.getDataRange().getValues().map(function (r, i) {
          r = r.map(function (v) { return v instanceof Date ? { $d: v.toISOString() } : v; });
          if (b.name === 'tokens' && i) { r[0] = ''; if (r.length > 6) r[6] = ''; } return r;
        }) };
      }
      if (a.op === 'file') {
        if (dbFiles_().indexOf(b.id) < 0) throw new Error('沒有這個檔案');
        var f = DriveApp.getFileById(b.id).getBlob(); return { type: f.getContentType(), data: Utilities.base64Encode(f.getBytes()) };
      }
      if (a.op === 'done') { p.setProperty('DB_BACKUP', JSON.stringify({ at: Date.now(), docs: Number(b.docs) || 0, files: Number(b.files) || 0, code: String(b.code || '').slice(0, 40) })); return { ok: 1 }; }
      throw new Error('沒有這個動作');
    },

    /** 分享網址：只能看、不能下載，可設到期日、可作廢（規則書 8-2） */
    'album.shareCreate': function (a, who) {
      need_(who, 'editor');
      var t = albumIndex_(nasImg_(who, a)).trips.filter(function (x) { return x.folder === a.folder; })[0];
      if (!t || !albumAllowed_(who, t)) throw new Error('找不到這趟旅程的相簿');
      var id = Utilities.getUuid().replace(/-/g, '').slice(0, 16), days = Math.max(1, Math.min(365, Number(a.days) || 30));
      var exp = Date.now() + days * 864e5;
      shareSheet_().appendRow([id, t.folder, exp, '', String(a.note || '').slice(0, 40), who.member || 'owner', Date.now()]);
      return { id: id, exp: exp };
    },
    'album.shareList': function (a, who) {
      need_(who, 'editor');
      var sh = shareSheet_(), n = sh.getLastRow(); if (n < 2) return { list: [] };
      return { list: sh.getRange(2, 1, n - 1, 7).getValues().filter(function (r) { return !a.folder || r[1] === a.folder; })
        .map(function (r) { return { id: r[0], folder: r[1], exp: Number(r[2]), off: !!r[3], note: r[4], made: Number(r[6]) }; }) };
    },
    'album.shareRevoke': function (a, who) {
      need_(who, 'editor');
      var sh = shareSheet_(), vals = sh.getDataRange().getValues();
      for (var i = 1; i < vals.length; i++) if (vals[i][0] === a.id) { sh.getRange(i + 1, 4).setValue(1); return { revoked: true }; }
      return { revoked: false };
    },
    /** 不用權杖：拿分享網址的人看相簿（沒有下載、沒有位置） */
    'album.shared': function (a) {
      var cache = CacheService.getScriptCache(), bad = Number(cache.get('share_bad') || 0);
      if (bad > 60) throw new Error('嘗試太多次，請稍後再試');
      var sh = shareSheet_(), n = sh.getLastRow(), id = String(a.id || '');
      var vals = n >= 2 ? sh.getRange(2, 1, n - 1, 4).getValues() : [];
      for (var i = 0; i < vals.length; i++) {
        if (vals[i][0] !== id || !id) continue;
        if (vals[i][3]) throw new Error('這個分享網址已經停用');
        if (Number(vals[i][2]) < Date.now()) throw new Error('這個分享網址已經過期');
        var t = albumIndex_(nasImg_(null, a)).trips.filter(function (x) { return x.folder === vals[i][1]; })[0];
        if (!t) throw new Error('相簿已經不存在');
        var out = albumOut_(albumRead_(t.folder, null, a), false, false);
        out.exp = Number(vals[i][2]);
        return out;
      }
      cache.put('share_bad', String(bad + 1), 3600);
      throw new Error('分享網址不對');
    },

    'stats': function (a, who) {
      need_(who, 'owner');
      var t = readDocs_(), byKind = {};
      t.rows.forEach(function (r) { if (!r[5]) byKind[r[1]] = (byKind[r[1]] || 0) + 1; });
      return { total: t.rows.length, byKind: byKind, backup: JSON.parse(PropertiesService.getScriptProperties().getProperty('DB_BACKUP') || 'null') };   // backup：NAS 上次備份資料庫
    },
  };

  return {
    handle: function (req) {
      ACC = null; var fn = API[req.api];
      if (!fn) throw new Error('沒有這個接口：' + req.api);
      if (req.api === 'invite.redeem' || req.api === 'admin.unlock' || req.api === 'album.shared' || req.api === 'up.nas' || req.api === 'db.nas') return fn(req.args || {});   // 不用權杖的接口（都有錯誤次數限制）
      var args = req.args || {}, who = auth_(req.token), job = /^[0-9a-f]{32}$/.test(args._job || '') && JOBS.indexOf(req.api) >= 0 ? args._job : '';
      if (!job) return fn(args, who);
      jobSet_(job, { state: 'run' });
      try { var r = fn(args, who); try { jobSet_(job, { state: 'done', data: r }); } catch (x) {} return r; }
      catch (e) { jobSet_(job, { state: 'fail', error: String(e && e.message || e) }); throw e; }
    },
    _api: API, _t: { merge3: merge3_, mergeDoc: mergeDoc_, geoCheck: geoCheck_, sim: sim_, norm: norm_, dist: dist_ }, // 測試用
  };
})();
