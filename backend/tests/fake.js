// 假的 Apps Script 服務，測試用
const fs = require('fs'), path = require('path');
module.exports = function (opt) {
  opt = opt || {};
  const mk = (rows) => ({ rows, getLastRow: () => rows.length,
    getRange: (r, c, n, m) => ({ getValues: () => rows.slice(r - 1, r - 1 + n).map((x) => Array.from({ length: m }, (_, i) => (x[c - 1 + i] === undefined ? '' : x[c - 1 + i]))),
      setValues: (v) => v.forEach((row, i) => { const q = (rows[r - 1 + i] = rows[r - 1 + i] || []); row.forEach((y, k) => { q[c - 1 + k] = y; }); }), setValue: (y) => { rows[r - 1][c - 1] = y; }, clearContent: () => rows.splice(r - 1, n) }),
    getDataRange: () => ({ getValues: () => rows }), appendRow: (x) => rows.push(x), getMaxRows: () => Math.max(rows.length, opt.maxRows || 1000), insertRowsAfter() {} });
  const sheets = { docs: mk([['id', 'kind', 'trip', 'json', 'updated', 'deleted']]), tokens: mk([['t'], ['ED', 'per_wife', 'editor', '', '']]) };
  const props = { OWNER_TOKEN: 'OWN', GOOGLE_MAPS_KEY: 'k', SERPAPI_KEY: 'k', GEMINI_KEY: 'k' };
  if (opt.hubFolder) props.HUB_FOLDER = opt.hubFolder;
  let files = 0, shared = 0, flushes = 0; const store = {}, trash = [];
  const g = {
    SpreadsheetApp: { flush() { flushes++; }, openById: () => ({ getSheetByName: (n) => sheets[n] }), getActive: () => ({ getSheetByName: (n) => sheets[n], insertSheet: (n) => (sheets[n] = mk([])) }) },
    DriveApp: opt.drive || { Access: {}, Permission: {}, getFolderById: () => ({ getFilesByName: (n) => { let c = (opt.files || {})[n]; return { hasNext: () => c !== undefined, next: () => ({ getBlob: () => ({ getDataAsString: () => c }) }) }; }, createFile: (b) => { const n = 'F' + ++files; store[n] = b; return { setSharing() { shared++; }, getId: () => n }; } }), getFileById: (x) => ({ setTrashed: () => { trash.push(x); }, getBlob: () => ({ getContentType: () => store[x].t, getBytes: () => store[x].b }) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { sleep() {}, DigestAlgorithm: {}, computeDigest: (q, x) => x, computeHmacSha256Signature: (m, k) => [...require('crypto').createHmac('sha256', k).update(m).digest()].map((b) => (b > 127 ? b - 256 : b)), formatDate: (d, z, f) => (opt.now ? opt.now(f) : '2026-12'), newBlob: (b, t) => ({ b, t }), base64Decode: (x) => x, base64Encode: (x) => x, base64EncodeWebSafe: (x) => x, getUuid: () => 'u-u' + (g._u = (g._u || 0) + 1) },
    LanguageApp: { translate: (t, a, b) => { if (opt.noTr) throw new Error('x'); return b + '：' + t; } },
    UrlFetchApp: { fetch: opt.fetch, fetchAll: (l) => l.map((x) => opt.fetch(x.url, x)) },
    CacheService: { getScriptCache: () => opt.cache ? { get: (k) => opt.cache[k] ?? null, put: (k, v) => { opt.cache[k] = v; }, putAll: (o) => Object.assign(opt.cache, o), getAll: (ks) => Object.fromEntries(ks.filter((k) => k in opt.cache).map((k) => [k, opt.cache[k]])), remove: (k) => { delete opt.cache[k]; } } : ({ get: () => null, put() {}, putAll(o, t) { if (opt.ttl) opt.ttl.push(t); }, getAll: () => ({}) }) } };
  const src = fs.readFileSync(path.join(__dirname, '..', 'hub.js'), 'utf8');
  const hub = new Function(...Object.keys(g), src + '\nreturn HUB_EXPORT;')(...Object.values(g));
  const call = (api, args, token) => JSON.parse(JSON.stringify(hub.handle({ api, args: JSON.parse(JSON.stringify(args || {})), token: token || 'OWN' })));
  const docs = (kind) => sheets.docs.rows.slice(1).map((r) => JSON.parse(r[3])).filter((d) => !kind || d.kind === kind);
  return { hub, call, docs, sheets, props, shared: () => shared, trashed: () => trash, flushes: () => flushes };
};
