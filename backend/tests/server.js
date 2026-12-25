// 本機測試用：網頁＋假後端
const http = require('http'), fs = require('fs'), path = require('path'), f = require('./fake.js')({ fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{}' }) });
const root = path.join(__dirname, '..', '..'), T = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
http.createServer((q, r) => {
  if (q.method === 'POST') { let b = ''; q.on('data', (x) => (b += x)); q.on('end', () => { let o; try { const j = JSON.parse(b); o = { ok: true, data: f.call(j.api, j.args, j.token) }; } catch (e) { o = { ok: false, error: e.message }; } r.end(JSON.stringify(o)); }); return; }
  if (q.url === '/_docs') return r.end(JSON.stringify(f.docs()));
  const p = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]);
  if (!p.startsWith(root) || !fs.existsSync(p)) { r.statusCode = 404; return r.end(); }
  r.setHeader('Content-Type', T[path.extname(p)] || 'text/plain'); r.end(fs.readFileSync(p));
}).listen(8765);
