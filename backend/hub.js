/**
 * 旅遊整合 TRAVEL-HUB 後端邏輯（上傳到 Drive 私人資料夾時改名為 hub-vN.js）
 * 由 Code.gs 外殼載入。接口規格見專案文件「地基規格」。
 * 這份只用標準 JavaScript＋Apps Script 服務，之後搬到 NAS 時改寫「存取層」（sheet_* 函式）即可。
 */
var HUB_EXPORT = (function () {
  'use strict';
  var RANK = { viewer: 1, editor: 2, owner: 3 };
  var KINDS = ['trip', 'member', 'place', 'source', 'souvenir', 'stop', 'booking', 'watch', 'expense', 'photo', 'event'];
  var SENSITIVE = ['confirmCode', 'privateNote']; // 只能看的人收不到這些欄位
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
  function writeDoc_(table, doc) {
    var sh = sheet_('docs');
    var row = [doc.id, doc.kind, doc.trip || '', JSON.stringify(doc), doc.updated, doc.deleted ? 1 : ''];
    var i = table.index[doc.id];
    if (i === undefined) { sh.appendRow(row); table.index[doc.id] = table.rows.length; table.rows.push(row); }
    else { sh.getRange(i + 2, 1, 1, 6).setValues([row]); table.rows[i] = row; }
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
  function inScope_(who, doc) { return !who.trip || doc.trip === who.trip || doc.id === who.trip; }

  /* ---------- 檔案：把截圖（data URL）存到 Drive，換成 drive:<編號> ---------- */
  function storeImages_(doc) {
    var d = doc.data || {};
    if (!Array.isArray(d.shots)) return;
    var folder = null;
    d.shots = d.shots.map(function (s, i) {
      var m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(s || '');
      if (!m) return s;
      folder = folder || DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FILES_FOLDER'));
      var f = folder.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], doc.id + '-' + i + '.jpg'));
      f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); // 只有知道連結的人看得到（公開貼文的截圖）
      return 'drive:' + f.getId();
    });
  }

  function clean_(doc, who) {
    if (who.role !== 'viewer' || !doc.data) return doc;
    var c = JSON.parse(JSON.stringify(doc));
    SENSITIVE.forEach(function (k) { delete c.data[k]; });
    return c;
  }

  /* ---------- 接口 ---------- */
  var API = {
    'ping': function () { return { pong: true, version: 2 }; },
    /* ---------- 機票：讀機票雷達的價格紀錄（雷達本身照常每週掃描） ---------- */
    'flights.cities': function (a, who) {
      need_(who, 'viewer');
      var ss = SpreadsheetApp.openById(RADAR_SHEET);
      var cityRows = ss.getSheetByName('追蹤城市').getDataRange().getValues().slice(1);
      var sh = ss.getSheetByName('價格紀錄'), n = sh.getLastRow();
      var rows = n > 1 ? sh.getRange(2, 1, n - 1, 13).getValues() : [];
      var today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
      var byCity = {}, updated = '';
      rows.forEach(function (r) {
        var t = String(r[0]); if (t > updated) updated = t;
        if (r[8] !== '是') return; // 只要來回都在週末
        (byCity[String(r[2])] = byCity[String(r[2])] || []).push({
          t: t, scan: t.slice(0, 10), out: String(r[3]), outDow: r[4], ret: String(r[5]), retDow: r[6],
          adults: Number(r[9]), total: Number(r[10]), pp: Number(r[11]), low: r[12] === '是'
        });
      });
      var cities = cityRows.filter(function (r) { return r[2]; }).map(function (r) {
        var code = String(r[2]).trim().toUpperCase();
        var all = byCity[code] || [];
        var c = { name: String(r[1]), code: code, enabled: r[0] === true, note: String(r[3] || ''), opts: [], scans: 0 };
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
      return { updated: updated, origin: 'KHH', cities: cities };
    },

    /* ---------- 景點庫 ---------- */
    'places.areas': function (a, who) {
      need_(who, 'viewer');
      var sh = SpreadsheetApp.openById(PLACES_SHEET).getSheetByName('景點'), n = sh.getLastRow();
      var rows = n > 1 ? sh.getRange(2, 4, n - 1, 15).getValues() : []; // D(類別)…R(狀態)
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
      var rows = n > 1 ? sh.getRange(2, 1, n - 1, 21).getValues() : [];
      var out = [];
      rows.forEach(function (r) {
        if (a.area && r[6] !== a.area) return;
        if (a.status && r[17] !== a.status) return;
        out.push({ id: r[0], name: r[1], ja: r[2], cat: r[3], adm: r[5], area: r[6], lat: r[7], lng: r[8], pop: r[9],
          desc: r[10], img: r[11], web: r[12], wiki: r[13], gid: r[14], rating: r[15], tags: r[16], status: r[17] || '未看', note: r[18] });
      });
      out.sort(function (x, y) { return (Number(y.pop) || 0) - (Number(x.pop) || 0); });
      return { places: out };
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
      var since = Number(a.since) || 0, t = readDocs_(), out = [];
      t.rows.forEach(function (r) {
        if (Number(r[4]) > since) {
          var doc = JSON.parse(r[3]);
          if (inScope_(who, doc)) out.push(clean_(doc, who));
        }
      });
      return { docs: out, serverTime: Date.now() };
    },

    'sync.push': function (a, who) {
      need_(who, 'editor');
      var docs = a.docs || [], conflicts = [], saved = [], errors = [];
      var lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        var t = readDocs_();
        docs.forEach(function (doc) {
          try {
            if (!doc || !/^[a-z]{3}_[0-9A-Z]{26}$/.test(doc.id) || KINDS.indexOf(doc.kind) < 0) throw new Error('格式不對');
            if (!inScope_(who, doc)) throw new Error('不在可編輯的旅程內');
            var i = t.index[doc.id];
            if (i !== undefined) {
              var old = JSON.parse(t.rows[i][3]);
              if (Number(doc.v) <= Number(old.v)) { conflicts.push(doc.id); return; } // 別人先改過
            }
            storeImages_(doc);
            doc.updated = Date.now(); // 用後端時間，手機時間不準也不會漏同步
            if (JSON.stringify(doc).length > MAX_JSON) throw new Error('資料太大');
            writeDoc_(t, doc); saved.push(doc.id);
          } catch (e) { errors.push({ id: doc && doc.id, error: String(e.message || e) }); conflicts.push(doc && doc.id); }
        });
      } finally { lock.releaseLock(); }
      return { saved: saved, conflicts: conflicts, errors: errors };
    },

    /** 擁有者發權杖給成員：role = editor / viewer；trip 空白＝全部旅程 */
    'token.create': function (a, who) {
      need_(who, 'owner');
      if (!RANK[a.role] || a.role === 'owner') throw new Error('role 只能是 editor 或 viewer');
      var tok = Utilities.getUuid().replace(/-/g, '');
      sheet_('tokens').appendRow([tok, a.member || '', a.role, a.trip || '', '', a.note || '']);
      return { token: tok };
    },
    'token.revoke': function (a, who) {
      need_(who, 'owner');
      var sh = sheet_('tokens'), vals = sh.getDataRange().getValues();
      for (var i = 1; i < vals.length; i++) if (vals[i][0] === a.token) { sh.getRange(i + 1, 5).setValue(1); return { revoked: true }; }
      return { revoked: false };
    },
    'stats': function (a, who) {
      need_(who, 'owner');
      var t = readDocs_(), byKind = {};
      t.rows.forEach(function (r) { if (!r[5]) byKind[r[1]] = (byKind[r[1]] || 0) + 1; });
      return { total: t.rows.length, byKind: byKind };
    },
  };

  return {
    handle: function (req) {
      var fn = API[req.api];
      if (!fn) throw new Error('沒有這個接口：' + req.api);
      return fn(req.args || {}, auth_(req.token));
    },
    _api: API, // 測試用
  };
})();
