"""離線程式（2026-12-28 審查 B3）：python3 tests-ui/sw.py。平常不重抓、改版整組換、沒網路打得開"""
from playwright.sync_api import sync_playwright
import http.server, threading, os, shutil, tempfile, functools
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = tempfile.mkdtemp()
for x in ['index.html', 'sw.js', 'manifest.webmanifest', 'js', 'css', 'img', 'icons', 'vendor']: (shutil.copytree if os.path.isdir(R + '/' + x) else shutil.copy)(R + '/' + x, D + '/' + x)
hits = []
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): hits.append(self.path)
s = http.server.ThreadingHTTPServer(('127.0.0.1', 8770), functools.partial(H, directory=D)); threading.Thread(target=s.serve_forever, daemon=True).start(); U = 'http://127.0.0.1:8770/'
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(); g = c.new_page(); g.goto(U)
    g.evaluate("async()=>{await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready;await new Promise(r=>navigator.serviceWorker.controller?r():navigator.serviceWorker.addEventListener('controllerchange',r))}")
    g.reload(); g.wait_for_timeout(800); hits.clear(); g.reload(); g.wait_for_timeout(1500); n = [h for h in hits if 'sw.js' not in h]; print('再打開一次，重抓', len(n), '個', n[:3]); assert not n
    # 只換了伺服器上的檔、還沒加版本號：不會新舊混用
    t = open(D + '/js/core.js', encoding='utf8').read(); open(D + '/js/core.js', 'w', encoding='utf8').write(t.replace("TH.VERSION = '", "TH.VERSION = 'NEW-")); g.reload(); g.wait_for_timeout(500); g.reload(); assert not g.evaluate("TH.VERSION").startswith('NEW')
    # 版本號加 1：整組換新
    t = open(D + '/sw.js', encoding='utf8').read(); open(D + '/sw.js', 'w', encoding='utf8').write(t.replace("const CACHE = 'travelhub-v", "const CACHE = 'travelhub-v9"))
    g.evaluate("async()=>{const p=new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r));(await navigator.serviceWorker.getRegistration()).update();await p}"); g.reload(); print('改版後', g.evaluate("TH.VERSION")); assert g.evaluate("TH.VERSION").startswith('NEW') and len(g.evaluate("caches.keys()")) == 1
    s.shutdown(); s.server_close(); g.goto(U + '#/trips'); g.reload(); g.wait_for_selector('#view *'); print('沒網路打得開：', g.inner_text('#title')); g.evaluate("TH.go('#/map/J')"); g.wait_for_timeout(1500); assert '畫面出錯' not in g.inner_text('#view')
print('全部通過')
