"""照片很多、家裡 NAS 很慢時離開相簿：沒載完的要取消，下一頁的封面才不會等不到（使用者 2026-12-26）。python3 tests-ui/leave.py"""
import album as A, time, threading
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from playwright.sync_api import sync_playwright
class H(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def do_GET(s):
        time.sleep(1)
        try: s.send_response(200); s.send_header('Content-Length', str(len(A.PIC[0]))); s.send_header('Content-Type', 'image/webp'); s.send_header('Access-Control-Allow-Origin', '*'); s.end_headers(); s.wfile.write(A.PIC[0])
        except Exception: pass
    def log_message(*a): pass
sv = ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=sv.serve_forever, daemon=True).start(); N = f'http://127.0.0.1:{sv.server_port}'
F = lambda n: f'nas/1999999999/x/K/{n}.jpg'
it = [dict(id=f'p{i}', day='2026-12-05', t=f'2026-12-05T{8+i//200:02d}:{i%200*60//200:02d}:00', src='a', kind='photo', file=f'{i}.jpg', fid=F(i), w=4, h=3) for i in range(2000)]
M = dict(trip=dict(id='k', name='K', folder='K', start='2026-12-05', end='2026-12-05'), days=[dict(date='2026-12-05', folder='Day1')], items=it, canDownload=True, canShare=True, pending=0, nas=N)
T = dict(trips=[dict(folder='K2', name='K2', start='2024-01-01', end='', photos=1, videos=0, covers=[F(f'c{j}') for j in range(4)], place='')], nas=N, canShare=True)
with sync_playwright() as p:
    b, g = A.start(p, 1200, 900)
    g.evaluate("([M,T])=>{const f=TH.api;TH.api=async(a,x)=>a==='album.manifest'?JSON.parse(JSON.stringify(M)):a==='album.trips'?JSON.parse(JSON.stringify(T)):f(a,x)}", [M, T])
    g.evaluate("TH.go('#/album/K')"); g.wait_for_selector('.pw-t')
    for i in range(12): g.evaluate(f"scrollTo(0,document.body.scrollHeight*{.08*(i+1)})"); g.wait_for_timeout(150)
    t = time.time(); g.click('#back')
    g.wait_for_function("document.querySelectorAll('.cover img').length===4&&[...document.querySelectorAll('.cover img')].every(i=>i.complete&&i.naturalWidth)", timeout=8000)
    print('離開後封面 %.1f 秒出來' % (time.time() - t))
    # 停在原地的照片還是要載得出來；滑走再滑回來也要
    g.evaluate("TH.go('#/album/K')"); g.wait_for_selector('.pw-t'); g.evaluate("scrollTo(0,9000)"); g.wait_for_timeout(200); g.evaluate("scrollTo(0,0)")
    g.wait_for_function("[...document.querySelectorAll('.pw-t img')].slice(0,6).every(i=>i.complete&&i.naturalWidth)", timeout=15000)
    assert not g.errs, g.errs; print('滑走再回來照樣載入'); b.close()
