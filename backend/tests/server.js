// 本機測試用：網頁＋假後端
const http = require('http'), fs = require('fs'), path = require('path'),
  fam = process.env.FAMILY && JSON.parse(fs.readFileSync(process.env.FAMILY)), FD = { getId: () => 'FD', getName: () => 'x', createFolder: () => FD, getFilesByName: () => ({ hasNext: () => false }), createFile: () => ({ getId: () => 'x', setTrashed() {} }) },
  f = require('./fake.js')(fam ? { hubFolder: 'H', drive: { Access: {}, Permission: {}, getFolderById: () => FD }, fetch: (u) => { const j = fam[decodeURIComponent(u.split('/').slice(6).join('/'))]; return { getResponseCode: () => (j ? 200 : 404), getContentText: () => JSON.stringify(j) }; } } : { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{}' }) });
if (fam) {   // tests-ui/family.py：三個人、照片在假 NAS
  f.props.NAS_IMG = 'https://x.ts.net#' + 'a'.repeat(64); f.props.NAS_IMG_WHO = 'all'; f.sheets.tokens.rows[1][5] = '依庭'; f.sheets.tokens.rows.push(['MOM', 'per_mom', 'viewer', '', '', '佳樺']);
  [['per_me', '粗勇', true], ['per_wife', '依庭'], ['per_mom', '佳樺']].forEach(([id, name, isOwner]) => f.sheets.docs.rows.push([id, 'person', '', JSON.stringify({ id, kind: 'person', v: 1, trip: null, updated: 1, data: { name, isOwner } }), 1, '']));
}
const root = path.join(__dirname, '..', '..'), T = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
http.createServer((q, r) => {
  if (q.method === 'POST') { let b = ''; q.on('data', (x) => (b += x)); q.on('end', () => { let o; try { const j = JSON.parse(b); o = { ok: true, data: f.call(j.api, j.args, j.token) }; } catch (e) { o = { ok: false, error: e.message }; } r.end(JSON.stringify(o)); }); return; }
  if (q.url === '/_docs') return r.end(JSON.stringify(f.docs()));
  const p = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]);
  if (!p.startsWith(root) || !fs.existsSync(p)) { r.statusCode = 404; return r.end(); }
  r.setHeader('Content-Type', T[path.extname(p)] || 'text/plain'); r.end(fs.readFileSync(p));
}).listen(8765);
