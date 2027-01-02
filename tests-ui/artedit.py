# 素材改名、換用途；名產庫照片。python3 tests-ui/artedit.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)))
    w=lambda t=500:g.wait_for_timeout(t);go=lambda h:(g.evaluate("h=>TH.go(h)",h),w(600));V=lambda:g.inner_text('#view')
    def shot(n):
        w(300);assert g.evaluate("()=>document.documentElement.scrollWidth")<=391,n
        if O:g.screenshot(path=f'{O}/{n}.png')
    g.goto('http://127.0.0.1:8765/');g.evaluate("async()=>{TH.sync.run=async()=>{};TH.sync.soon=()=>{};for(const n of ['湊川神社','生田神社','三宮餐廳'])await TH.docs.save('place',{name:n,cat:'景點'},{trip:null})}")
    go('#/art');t=V();assert '費南雪' in t and '抹茶費南雪' not in t and '燒賣' in t and '炸雞塊' not in t;shot('素材庫')
    # 改名：用途沒動就不存用途
    g.click('[data-a="karaage"]');g.wait_for_selector('#ae_ok');g.fill('#ae_n','豬肉燒賣');g.click('#ae_ok');w();assert '豬肉燒賣' in V();D=g.evaluate("async()=>(await TH.docs.list('art')).map(x=>x.data)");assert D==[{'base':'karaage','zh':'豬肉燒賣','cat':'food','kw':'','off':False}],D
    # 換用途：看得到會用在哪裡，小卡馬上換
    g.click('[data-c="drawn"]');w(200);g.click('[data-a="umbrella"]');g.wait_for_selector('#ae_ok');g.fill('#ae_k','鳥居、神社');w(200);assert '湊川神社' in g.inner_text('#ae_h') and '三宮' not in g.inner_text('#ae_h');shot('改素材');g.click('#ae_ok');w();assert g.evaluate("TH.look.art({name:'湊川神社',cat:'景點'})")=='umbrella' and '祭典花車' in V()
    # 重開還在；不要用；改回原本的
    g.reload();w(900);go('#/art');assert '豬肉燒賣' in V() and g.evaluate("TH.look.art({name:'湊川神社',cat:'景點'})")=='umbrella'
    g.click('[data-c="drawn"]');w(200);g.click('[data-a="umbrella"]');g.wait_for_selector('#ae_r');g.click('#ae_r');w();assert g.evaluate("TH.look.art({name:'湊川神社',cat:'景點'})")=='gate'
    g.click('[data-c="drawn"]');w(200);g.click('[data-a="onsen"]');g.wait_for_selector('#ae_ok');g.check('#ae_o');g.click('#ae_ok');w();assert '溫泉（不用）' in V() and g.evaluate("TH.look.art({name:'草津溫泉',cat:'景點'})")==''
    g.evaluate("()=>TH.settings.set({role:'viewer'})");go('#/me');go('#/art');assert g.locator('[data-a]').count()==0
    assert not errs,errs;print('素材改名 通過')
