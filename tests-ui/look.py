# 新風格頁面：空旅程、只能看、長名稱、窄手機。python3 tests-ui/look.py，截圖在 /tmp/shots/look/
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O='/tmp/shots/look/';os.makedirs(O,exist_ok=True)
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
SEED="""async()=>{const S=TH.docs.save.bind(TH.docs);const a=await S('trip',{name:'空的旅程',stage:'idea'});const b=await S('trip',{name:'很長很長的旅程名稱測試一二三四五六七八九十（說明也很長很長很長）',country:'日本',city:'松山、高松、內子、大洲',start:'2027-04-03',end:'2027-04-10',stage:'plan'});
const X=(day,order,name,x)=>S('stop',{day,order,name,cat:'城・史蹟',lat:33.84,lng:132.76+order/50,stay:60,...x},{trip:b.id});
await X(1,1,'<b>怪名字</b>超長景點名稱超長景點名稱超長景點名稱',{must:true,needBook:true,note:'備註很長'.repeat(30),do:[{t:'看',x:'<img src=x onerror=alert(1)>'},{t:'?',x:'沒有這種類型'}],more:[{name:'備案',x:'說明'}],src:[{name:'來源',url:'https://example.com/?a=1&b="'}],srcAt:'2026-12-22'});
await X(1,2,'沒定位的店',{lat:null,lng:null,cat:'餐廳'});await X(1,3,'同一點',{lng:132.78});await X(2,1,'機場',{cat:'交通據點',lat:22.5,lng:120.3});await X(0,1,'待排的',{});
await S('place',{name:'收藏一',type:'餐廳',city:'高松',note:'a'.repeat(200),url:'https://www.instagram.com/p/x',tags:['捷徑']});return [a.id,b.id]}"""
errs=[]
with sync_playwright() as p:
    br=p.chromium.launch();c=br.new_context(viewport={'width':360,'height':740},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(5000)
    g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:(errs.append('dialog '+d.message),d.dismiss()))
    g.goto('http://127.0.0.1:8765/');A,B=g.evaluate(SEED)
    def go(h,n=''):
        g.evaluate("h=>TH.go(h)",h);g.wait_for_timeout(450);t=g.inner_text('#view');assert '畫面出錯' not in t,(h,t[:200])
        w=g.evaluate("()=>[...document.querySelectorAll('#view *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>361&&!e.closest('.dtabs,.days,.chips,svg,.thumbs')}).map(e=>e.className+'|'+e.textContent.slice(0,20)).slice(0,4)");assert not w,(h,w)
        if n: g.screenshot(path=O+n+'.png',full_page=True)
        return t
    def all_():
        go('#/trips','home');go('#/trips/'+A,'empty');go('#/trips/'+B,'trip');go('#/plan/'+A);go('#/plan/'+B+'/0');assert '沒定位的店' in go('#/plan/'+B+'/1','day')
        for i in range(g.locator('[data-open]').count()): g.locator('[data-open]').nth(i).click();g.wait_for_timeout(150)
        go('#/plan/'+B+'/2');go('#/plan/'+B+'/5');go('#/today/'+B);go('#/explore','explore');go('#/me')
    all_();go('#/trips');g.locator('.hero').first.click();g.wait_for_timeout(400);assert '每天去哪裡' in g.inner_text('#view')
    g.evaluate("()=>TH.settings.set({role:'viewer'})");all_();assert g.locator('#newTrip').count()==0
    assert not errs,errs;print('新風格頁面通過')
