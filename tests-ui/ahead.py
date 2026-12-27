"""開著相簿放著：從正在看的那天開始把整本小圖存好；慢但有在收的不放棄；沒小圖的不預先抓大圖（使用者 2026-12-27）。python3 tests-ui/ahead.py"""
import album as A, time, threading
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from playwright.sync_api import sync_playwright
req = []; slow = []; big = []; off = []; half = []; cut = set()
class H(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def do_GET(s):
        i = int(s.path.split('/')[-1].split('.')[0]); req.append(i); P = A.PIC[0]; time.sleep(.06)
        if off: s.close_connection = True; s.connection.close(); return
        if half and i % 3 == 0 and i not in cut: cut.add(i); P = P[:len(P) // 2]
        try:
            s.send_response(200); s.send_header('Content-Length', str(len(P))); s.send_header('Content-Type', 'image/jpeg' if big else 'image/webp'); s.send_header('Access-Control-Allow-Origin', '*'); s.end_headers()
            if slow:
                k = len(P) // 4 + 1
                for i in range(0, len(P), k): s.wfile.write(P[i:i+k]); s.wfile.flush(); time.sleep(6)
            else: s.wfile.write(P)
        except Exception: pass
    def log_message(*a): pass
sv = ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=sv.serve_forever, daemon=True).start(); N = f'http://127.0.0.1:{sv.server_port}'
def data(n):
    it = [dict(id=f'p{i}', day='2026-12-05', t=f'2026-12-05T{8+i//200:02d}:{i%200*60//200:02d}:00', src='a', kind='photo', file=f'{i}.jpg', fid=f'nas/1999999999/{"x"*22}/K/Day1/{i}.jpg', w=4, h=3) for i in range(n)]
    return dict(trip=dict(id='k', name='K', folder='K', start='2026-12-05', end='2026-12-05'), days=[dict(date='2026-12-05', folder='Day1')], items=it, canDownload=True, canShare=True, pending=0, nas=N)
SET = "M=>{TH._f=TH._f||TH.api;const f=TH._f;TH.api=async(a,x)=>a==='album.manifest'?JSON.parse(JSON.stringify(M)):f(a,x)}"
ALL = "()=>{const l=[...document.querySelectorAll('.pw-t img')].filter(i=>{const r=i.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight});return l.length>5&&l.every(i=>i.complete&&i.naturalWidth)}"
CNT = "async()=>(await (await caches.open('th-photos')).keys()).length"
def fresh(g, n): g.evaluate("TH.go('#/me')"); g.wait_for_timeout(300); g.evaluate("caches.delete('th-photos')"); g.reload(); req.clear(); g.evaluate(SET, data(n)); g.evaluate("TH.go('#/album/K')"); g.wait_for_selector('.pw-t')
with sync_playwright() as p:
    b, g = A.start(p, 393, 852)
    fresh(g, 1200); t = time.time()
    # 一開始就跳到最下面：先存附近的，不是從第 0 張開始
    g.evaluate("scrollTo(0,document.body.scrollHeight)"); g.wait_for_timeout(3500); m = [i for i in req if i > 200]; print('跳到最下面 3.5 秒內要的：前段 %d 張、後段 %d 張' % (len(req) - len(m), len(m))); assert len(m) > 2 * (len(req) - len(m))
    while g.evaluate(CNT) < 1200 and time.time() - t < 90: g.wait_for_timeout(500)
    print('放著 %.0f 秒，存好 %d/1200 張' % (time.time() - t, g.evaluate(CNT))); assert g.evaluate(CNT) == 1200; assert len(req) < 1320, len(req)
    req.clear()
    for y in (.8, .6, .4, .2): g.evaluate(f"scrollTo(0,document.body.scrollHeight*{y})"); g.wait_for_function(ALL, timeout=1500)
    assert not req, req[:3]; print('往回滑四個地方都馬上有，沒有再跟 NAS 要')
    # 「我」頁：看得到用了多少，清掉後相簿照樣能看
    g.evaluate("TH.go('#/me')"); g.wait_for_function("/張/.test(document.querySelector('#s_pics')?.textContent||'')"); t = g.inner_text('#s_pics'); print('我頁：' + t); assert '1,200' in t
    g.locator('#s_pics').scroll_into_view_if_needed(); g.screenshot(path='/tmp/shots/pics.png'); ans = []
    g.on('dialog', lambda d: d.accept() if ans else d.dismiss())
    g.click('#s_picx'); g.wait_for_timeout(300); assert g.evaluate(CNT) == 1200; ans.append(1); g.click('#s_picx'); g.wait_for_function("document.querySelector('#s_pics').textContent==='沒有暫存'"); assert g.evaluate(CNT) == 0
    g.evaluate("TH.go('#/album/K')"); g.wait_for_selector('.pw-t'); g.wait_for_function(ALL, timeout=9000); g.wait_for_timeout(3000); assert g.evaluate(CNT) > 30; print('按取消不清；清除後相簿重新下載、重新存')
    # 一張要 24 秒，但一直有在收：不可以 15 秒就放棄重來
    slow.append(1); fresh(g, 6); g.wait_for_function("[...document.querySelectorAll('.pw-t img')].every(i=>i.naturalWidth)", timeout=40000); assert len(req) <= 12 and max(req.count(i) for i in req) <= 2, req; print('一張收 24 秒也收得完，要了 %d 次' % len(req)); slow.clear()
    # NAS 斷線 25 秒：回來後自己接著存完，不用重開（以前斷一次就整天不再存）
    fresh(g, 400); g.wait_for_timeout(3000); off.append(1); g.wait_for_timeout(25000); a = g.evaluate(CNT); off.clear(); t = time.time()
    while g.evaluate(CNT) < 400 and time.time() - t < 150: g.wait_for_timeout(1000)
    print('斷線 25 秒：斷線時 %d 張，恢復後 %.0f 秒存完 %d/400 張' % (a, time.time() - t, g.evaluate(CNT))); assert a < 400 and g.evaluate(CNT) == 400
    # 只收到一半（下半截會是灰的）：不存，重抓一次就好
    half.append(1); fresh(g, 60); t = time.time()
    while g.evaluate(CNT) < 60 and time.time() - t < 60: g.wait_for_timeout(500)
    sz = g.evaluate("async()=>{const c=await caches.open('th-photos'),o=[];for(const k of await c.keys())o.push((await (await c.match(k)).blob()).size);return o}"); assert len(sz) == 60 and set(sz) == {len(A.PIC[0])}, (len(sz), set(sz)); half.clear(); print('只收到一半的 %d 張都有重抓，沒有存到壞的' % len(cut))
    # NAS 還沒做小圖：看得到的照樣顯示，預先存的不留大圖
    big.append(1); fresh(g, 300); g.wait_for_function(ALL, timeout=9000); g.wait_for_timeout(12000); n = g.evaluate(CNT); print('沒有小圖時只存看得到的 %d 張' % n); assert n < 60
    assert not g.errs, g.errs; b.close()
