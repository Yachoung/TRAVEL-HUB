"""照片還沒下載完先看到模糊預覽；畫面上的先載；卡住會一直重試；開著 App 不用打開相簿就先存（使用者 2026-12-28）。python3 tests-ui/blur.py，截圖在 /tmp/shots/blur/"""
import album as A, time, threading, sys, os, io
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(Path(A.R) / 'nas/photo-sorter')); import display
O = '/tmp/shots/blur/'; os.makedirs(O, exist_ok=True); from PIL import Image
Z, WH = [], []
for k, b in enumerate(A.PIC): Path(f'/tmp/b{k}.webp').write_bytes(b); Z.append(display.tiny(Path(f'/tmp/b{k}.webp'))); WH.append(Image.open(io.BytesIO(b)).size)
assert all(len(z) == 54 for z in Z); LAT = [.05]; req = []; dead = set(); hang = threading.Event()
class H(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def do_GET(s):
        i = int(s.path.split('/')[-1].split('.')[0]); req.append((s.path[1], i)); P = A.PIC[i % len(A.PIC)]
        if i in dead: hang.wait(60)
        time.sleep(LAT[0])
        try: s.send_response(200); s.send_header('Content-Length', str(len(P))); s.send_header('Content-Type', 'image/webp'); s.send_header('Access-Control-Allow-Origin', '*'); s.end_headers(); s.wfile.write(P)
        except Exception: pass
    def log_message(*a): pass
sv = ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=sv.serve_forever, daemon=True).start(); N = f'http://127.0.0.1:{sv.server_port}'
def data(f, n, base):
    it = [dict(id=f'{f}{i}', day=f'2026-02-{16+i*13//n:02d}', t=f'2026-02-{16+i*13//n:02d}T{8+i*13%n*12//n:02d}:{i%60:02d}:00', src='a', kind='photo', fid=f'nas/1999999999/{"x"*22}/{f}/Day1/{base+i}.jpg', z=Z[(base+i) % len(Z)], w=WH[(base+i) % len(Z)][0], h=WH[(base+i) % len(Z)][1]) for i in range(n)]
    return dict(trip=dict(id=f, name=f, folder=f, start='2026-02-16', end='2026-03-02'), days=[dict(date=d, folder='Day') for d in sorted({x['day'] for x in it})], items=it, canDownload=True, canShare=True, pending=0, nas=N)
M = {'歐洲': data('歐洲', 5054, 0), '東京': data('東京', 120, 6000)}
TR = dict(nas=N, canShare=True, trips=[dict(folder='東京', name='2024 東京', start='2024-06-19', covers=[], photos=120, videos=0), dict(folder='歐洲', name='2026 奧德捷', start='2026-02-16', covers=[], photos=5054, videos=0)])
SET = "([M,T])=>{TH._f=TH._f||TH.api;const f=TH._f;TH.api=async(a,x)=>a==='album.manifest'?JSON.parse(JSON.stringify(M[x.folder])):a==='album.trips'?T:a==='album.placeNames'?{names:x.pts.map(()=>'')}:f(a,x)}"
VIS = "()=>[...document.querySelectorAll('.pw-t')].filter(i=>{const r=i.getBoundingClientRect();return r.bottom>60&&r.top<innerHeight-70})"
FULL = f"()=>{{const l=({VIS})();return l.length>5&&l.every(t=>t.firstChild.naturalWidth)}}"; BL = f"()=>{{const l=({VIS})();return l.length>5&&l.every(t=>t.style.backgroundImage)}}"
CNT = "async()=>(await TH.picBox.urls()).size"
with sync_playwright() as p:
    b, g = A.start(p, 393, 852); g.set_default_timeout(90000); g.evaluate("TH.picAuto.set(false)"); g.evaluate(SET, [M, TR])
    LAT[0] = 3; g.evaluate("TH.go('#/album/%E6%AD%90%E6%B4%B2')"); g.wait_for_function(BL); g.wait_for_timeout(300); assert not g.evaluate(FULL); g.screenshot(path=O + '1_先看到模糊.png')
    g.wait_for_function(FULL); g.screenshot(path=O + '2_清楚了.png')
    t = time.time(); req.clear(); g.evaluate("scrollTo(0,document.body.scrollHeight*.6)"); g.wait_for_function(BL); a = time.time() - t; g.wait_for_function(FULL); print('每張 3 秒，跳到中間：模糊 %.1f 秒、全部清楚 %.1f 秒' % (a, time.time() - t)); assert a < 2
    # 看大圖：手機裡有小圖先放小圖，沒有就放模糊
    i = g.evaluate(f"()=>({VIS})()[4].dataset.i"); g.click(f'.pw-t[data-i="{i}"]'); g.wait_for_timeout(500); assert g.evaluate("()=>[...document.querySelectorAll('.av-w img')].every(i=>i.style.backgroundImage)"); g.screenshot(path=O + '3_大圖載入中.png'); g.click('.av-x')
    # 一欄、九欄都不能變形或出錯
    LAT[0] = .05; g.click('[data-z="-1"]'); g.wait_for_function(FULL.replace('>5', '>0')); g.screenshot(path=O + '5_一欄.png'); g.click('[data-z="1"]')
    # 有幾張一直沒回應：9 秒放掉重來，超過 4 次也不停（模擬 4 次後才恢復）
    g.evaluate("scrollTo(0,0)"); g.wait_for_timeout(800); g.evaluate("TH.go('#/me')"); g.wait_for_timeout(500); g.evaluate("TH.pic.forget()"); dead.update([3, 4]); g.evaluate("TH.go('#/album/%E6%AD%90%E6%B4%B2')"); g.wait_for_selector('.pw-t'); t = time.time()
    while sum(1 for r in req if r == ('s', 3)) < 7 and time.time() - t < 110: g.wait_for_timeout(500)
    n = sum(1 for r in req if r == ('s', 3)); dead.clear(); hang.set(); g.wait_for_function(FULL); print('卡住的那張要了 %d 次，恢復後有出來（%.0f 秒）' % (n, time.time() - t)); assert n >= 6
    # 開著 App、沒打開相簿：全部存好，最近的旅程先
    g.evaluate("TH.go('#/me')"); g.wait_for_timeout(500); g.evaluate("TH.pic.forget()"); g.evaluate("TH.go('#/trips')"); g.wait_for_timeout(500); req.clear(); LAT[0] = .01; assert not req
    g.evaluate("TH.picAuto.set(true)"); g.wait_for_timeout(3500); g.evaluate("TH.go('#/me')"); g.wait_for_timeout(1500); s = g.inner_text('#s_autot'); print(s); assert '正在存' in s and '2026 奧德捷' in s; g.locator('#s_auto').scroll_into_view_if_needed(); g.screenshot(path=O + '4_我頁.png')
    t = time.time()
    while not req and time.time() - t < 45: g.wait_for_timeout(500)   # 上面剛模擬過斷線，程式會先停最多 30 秒
    print('等了 %.0f 秒開始抓' % (time.time() - t))
    assert max(i for _, i in req) < 6000, '最近的旅程沒有先存'
    t = time.time()
    while g.evaluate(CNT) < 5174 and time.time() - t < 200: g.wait_for_timeout(1000)
    n = g.evaluate(CNT); g.wait_for_timeout(1500); print('沒打開相簿，存好 %d／5174 張；%s' % (n, g.inner_text('#s_autot'))); assert n == 5174 and '都存好了' in g.inner_text('#s_autot')
    req.clear(); g.evaluate("TH.go('#/album/%E6%AD%90%E6%B4%B2')"); g.wait_for_selector('.pw-t'); t = time.time(); g.evaluate("scrollTo(0,document.body.scrollHeight*.8)"); g.wait_for_function(FULL); print('再打開相簿跳到後面 %.1f 秒，跟 NAS 要了 %d 張' % (time.time() - t, len(req))); assert not req
    # 家人預設不開；清除暫存會一起關掉
    assert g.evaluate("async()=>{const o=await TH.settings.all();await TH.meta.set('settings',{...o,picAuto:undefined,role:'viewer'});const a=await TH.picAuto.on();await TH.meta.set('settings',{...o,picAuto:undefined});return a===false&&await TH.picAuto.on()}")
    g.on('dialog', lambda d: d.accept()); g.evaluate("TH.go('#/me')"); g.wait_for_selector('#s_picx:not([disabled])'); g.click('#s_picx'); g.wait_for_function("document.querySelector('#s_pics').textContent==='沒有暫存'"); assert not g.is_checked('#s_auto')
    assert not g.errs, g.errs; b.close()
print('全部通過')
