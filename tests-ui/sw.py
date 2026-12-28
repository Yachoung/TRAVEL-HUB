"""離線程式（2026-12-28 審查 B3）：python3 tests-ui/sw.py。平常不重抓、改版整組換、沒網路打得開"""
from playwright.sync_api import sync_playwright
import http.server, threading, os, shutil, tempfile, functools
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); D = tempfile.mkdtemp()
for x in ['index.html', 'sw.js', 'manifest.webmanifest', 'js', 'css', 'img', 'icons', 'vendor']: (shutil.copytree if os.path.isdir(R + '/' + x) else shutil.copy)(R + '/' + x, D + '/' + x)
hits = []
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): hits.append(self.path)
s = http.server.ThreadingHTTPServer(('127.0.0.1', 8770), functools.partial(H, directory=D)); threading.Thread(target=s.serve_forever, daemon=True).start(); U = 'http://127.0.0.1:8770/'
def RL(g): g.reload(); g.wait_for_function('window.TH&&TH.t1')   # 網頁先出來，程式晚一點才跑
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(); g = c.new_page(); g.goto(U)
    g.evaluate("async()=>{await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready;await new Promise(r=>navigator.serviceWorker.controller?r():navigator.serviceWorker.addEventListener('controllerchange',r))}")
    RL(g); g.wait_for_timeout(800); hits.clear(); RL(g); g.wait_for_timeout(1500); n = [h for h in hits if 'sw.js' not in h]; print('再打開一次，重抓', len(n), '個', n[:3]); assert not n
    # 只換了伺服器上的檔、還沒加版本號：不會新舊混用
    t = open(D + '/js/core.js', encoding='utf8').read(); open(D + '/js/core.js', 'w', encoding='utf8').write(t.replace("TH.VERSION = '", "TH.VERSION = 'NEW-")); RL(g); g.wait_for_timeout(500); RL(g); assert not g.evaluate("TH.VERSION").startswith('NEW')
    # 版本號加 1：整組換新
    t = open(D + '/sw.js', encoding='utf8').read(); open(D + '/sw.js', 'w', encoding='utf8').write(t.replace("const CACHE = 'travelhub-v", "const CACHE = 'travelhub-v9"))
    g.evaluate("async()=>{const p=new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r));(await navigator.serviceWorker.getRegistration()).update();await p}"); RL(g); print('改版後', g.evaluate("TH.VERSION")); assert g.evaluate("TH.VERSION").startswith('NEW') and len(g.evaluate("caches.keys()")) == 2
    # 開 App：只要兩個檔；程式還沒跑就先看到上次的首頁，先按了也有用
    g.evaluate("async()=>{const T=await TH.docs.save('trip',{name:'測試旅程',city:'札幌',start:'2099-01-01',end:'2099-01-03',stage:'plan'});await TH.docs.save('stop',{name:'甲',day:1,sort:1},{trip:T.id});TH.go('#/trips');TH.render()}"); g.wait_for_selector('.home'); g.wait_for_timeout(1200)
    RL(g); g.wait_for_selector('.home'); assert g.evaluate("performance.getEntriesByType('resource').filter(x=>/\\.(js|css)$/.test(x.name)).length") == 1
    q = c.new_page(); q.add_init_script("window.requestAnimationFrame=()=>0"); q.goto(U + '#/trips'); assert q.evaluate("typeof TH") == 'undefined' and '測試旅程' in q.inner_text('#view') and '相簿' in q.inner_text('#tabs')
    q.click('.home [data-id]'); q.wait_for_function("window.TH&&TH.t1&&document.querySelector('#title').textContent==='測試旅程'", polling=100); assert not q.evaluate("document.querySelector('#view').dataset.snap")
    q.goto(U + '#/me'); q.reload(); assert '測試旅程' not in q.inner_text('#view'); q.wait_for_selector('#s_ver'); q.click('#s_ver'); print(q.inner_text('#toast')); q.close(); print('先看到上次的首頁')
    g.evaluate("async()=>{const k=(await caches.keys()).find(x=>/boot/.test(x));await (await caches.open(k)).delete('js/boot.js')}"); RL(g); g.wait_for_selector('.home'); print('合併檔不見會自己重併')
    s.shutdown(); s.server_close(); g.goto(U + '#/trips'); RL(g); g.wait_for_selector('#view *'); print('沒網路打得開：', g.inner_text('#title')); g.evaluate("TH.go('#/map/J')"); g.wait_for_timeout(1500); assert '畫面出錯' not in g.inner_text('#view')
print('全部通過')
