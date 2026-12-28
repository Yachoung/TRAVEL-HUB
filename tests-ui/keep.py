"""看過的照片存在裝置裡：再打開（連網址都換了）不用重抓；重修過的會換新。python3 tests-ui/keep.py"""
import album as A, re
from playwright.sync_api import sync_playwright
from keep_data import F, data, SET, OK
with sync_playwright() as p:
    b, g = A.start(p, 1200, 900); req = []; bad = []
    def nas(r):
        req.append(r.request.url)
        if bad and bad[0] in r.request.url: bad.pop(0); return r.fulfill(status=503, headers={'Access-Control-Allow-Origin': '*'})
        r.fulfill(body=A.PIC[0], content_type='image/webp', headers={'Access-Control-Allow-Origin': '*'})
    g.route('**/nas.test/**', nas)
    g.evaluate(SET, data(1999999999)); g.evaluate("TH.go('#/album')"); g.wait_for_function(OK, arg='.cover img')
    bad.append('/5.jpg'); g.evaluate("TH.go('#/album/K')"); g.wait_for_selector('.pw-t'); g.wait_for_function(OK, arg='.pw-t img', timeout=9000); assert not bad and len(req) > 10, (bad, len(req))
    n = len(req); print('第一次抓', n, '張，失敗的自己重試成功')
    g.reload(); g.evaluate(SET, data(1999999999 + 172800)); req.clear()   # 重開 App，兩天後網址換了
    g.evaluate("TH.go('#/album')"); g.wait_for_function(OK, arg='.cover img'); g.evaluate("TH.go('#/album/K')"); g.wait_for_selector('.pw-t'); g.wait_for_function(OK, arg='.pw-t img')
    assert not req, req[:3]; print('重開後（網址也換了）抓 0 張')
    # 存超過 7 天：先顯示，背景換新
    g.evaluate("async()=>{const n=Date.now;Date.now=()=>1;for(const k of await TH.picBox.urls()){const r=await TH.picBox.get(k);await TH.picBox.put(k,r.b)}Date.now=n}")
    g.evaluate("TH.go('#/me')"); g.reload(); g.evaluate(SET, data(1999999999 + 172800)); req.clear(); g.evaluate("TH.go('#/album')"); g.wait_for_timeout(1500); assert len(req) == 3, req; print('存太久的在背景換新')
    # 大圖也會存；關掉再開不用重抓
    g.evaluate("TH.go('#/album/K')"); g.wait_for_selector('.pw-t'); g.wait_for_timeout(1500); g.click('.pw-t[data-i="0"]'); g.wait_for_timeout(800); assert any('/m/' in u for u in req); assert g.evaluate("document.querySelector('.av-w img').naturalWidth>0")
    g.keyboard.press('Escape'); g.wait_for_timeout(400); req.clear(); g.click('.pw-t[data-i="0"]'); g.wait_for_timeout(800); assert not [u for u in req if '/m/' in u], req; g.keyboard.press('Escape')
    print('大圖也留著')
    # 切出去：連線全斷，回來自己補；不可以出現「？」，補好的也要存起來（使用者 2026-12-26）
    g.evaluate("TH.go('#/me')"); g.wait_for_timeout(300); g.evaluate("TH.picBox.clear()"); g.reload(); g.evaluate(SET, data(1999999999)); cut = [1]
    g.unroute('**/nas.test/**'); g.route('**/nas.test/**', lambda r: r.abort() if cut else nas(r))
    g.evaluate("TH.go('#/album/K')"); g.wait_for_selector('.pw-t'); g.wait_for_timeout(500)
    HID = "h=>{Object.defineProperty(document,'hidden',{value:h,configurable:true});document.dispatchEvent(new Event('visibilitychange'))}"
    g.evaluate(HID, True); g.wait_for_timeout(1500); assert not g.evaluate("[...document.querySelectorAll('.pw-t img')].some(i=>i.hasAttribute('src')&&!i.naturalWidth)"), '出現破圖'
    cut.clear(); g.evaluate(HID, False); g.wait_for_function(OK, arg='.pw-t img', timeout=9000); g.wait_for_timeout(500); print('切出去斷線，回來自己補好')
    req.clear(); g.reload(); g.evaluate(SET, data(1999999999)); g.evaluate("TH.go('#/album/K')"); g.wait_for_selector('.pw-t'); g.wait_for_function(OK, arg='.pw-t img'); early = [u for u in req if int(re.search(r'(\d+)\.jpg', u).group(1)) < 60]; assert not early, early[:2]; print('斷線後補的照片也有存')   # 後面的會在背景繼續存，不算
    # 斷很久（重試用完）也會在回來時補
    g.evaluate("TH.go('#/me')"); g.wait_for_timeout(300); g.evaluate("TH.picBox.clear()"); g.reload(); g.evaluate(SET, data(1999999999)); cut.append(1); g.evaluate("TH.go('#/album/K')"); g.wait_for_selector('.pw-t'); g.wait_for_timeout(9500); cut.clear()
    g.evaluate(HID, True); g.evaluate(HID, False); g.wait_for_function(OK, arg='.pw-t img', timeout=5000); print('斷很久，回來也會補')
    assert not g.errs, g.errs; b.close()
