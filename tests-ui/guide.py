# 景點照片和導遊介紹：只收維基共享資源、壞圖不留空框、怪文字不執行、沒介紹就沒按鈕。python3 tests-ui/guide.py
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
SEED="""async()=>{const S=TH.docs.save.bind(TH.docs),t=await S('trip',{name:'介紹',start:'2027-04-03',end:'2027-04-03',stage:'plan'}),W='https://thumb.wikimedia.org/a/',X=(order,name,x)=>S('stop',{day:1,order,name,cat:'城・史蹟',lat:33.84,lng:132.76+order/50,stay:60,...x},{trip:t.id});
const a=await X(1,'有介紹',{photos:[{url:W+'ok.png',by:'<img src=x onerror=alert(1)>',lic:'CC0',page:'javascript:alert(2)'}],guide:{hook:'一句話',open:'<b>開場</b>',stops:[{h:'先看',x:'內容'}],tip:'提醒',src:[{name:'來源',url:'javascript:alert(3)'}],at:'2026-12-25'}});
await X(2,'壞圖',{photos:[{url:W+'bad.png',by:'a',lic:'CC0'}]});await X(3,'別的網站',{photos:[{url:'https://example.com/x.jpg'}]});return [t.id,a.id]}"""
PNG=bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082')
errs=[]
with sync_playwright() as p:
    g=p.chromium.launch().new_context(viewport={'width':360,'height':740},service_workers='block',locale='zh-TW').new_page()
    g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:(errs.append(d.message),d.dismiss()))
    g.route('**/thumb.wikimedia.org/**',lambda r:r.fulfill(body=PNG,content_type='image/png') if 'ok' in r.request.url else r.fulfill(status=404))
    g.goto('http://127.0.0.1:8765/');T,A=g.evaluate(SEED);g.evaluate("h=>TH.go(h)",f'#/plan/{T}/1');g.wait_for_timeout(900)
    assert g.locator('.pic.ph').count()==1,g.locator('.pic.ph').count()
    g.locator(f'[data-open="{A}"]').click();g.wait_for_timeout(300);assert g.locator('[data-guide]').count()==1
    g.locator('[data-guide]').click();g.wait_for_timeout(300);t=g.inner_text('.gd');assert '<b>開場</b>' in t and '先看' in t and '提醒' in t
    assert not g.locator('.gd a[href^="javascript"]').count();g.locator('.say').click();assert '停止' in g.inner_text('.say');g.locator('.sheet-x').click();assert not g.locator('.gd').is_visible()
assert not errs,errs;print('導遊介紹通過')
