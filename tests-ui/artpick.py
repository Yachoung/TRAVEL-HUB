# 行程小卡換插圖。python3 tests-ui/artpick.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)))
    w=lambda t=600:g.wait_for_timeout(t)
    def shot(n):
        w(300);assert g.evaluate("()=>document.documentElement.scrollWidth")<=391,n
        if O:g.screenshot(path=f'{O}/{n}.png')
    g.goto('http://127.0.0.1:8765/')
    T=g.evaluate("""async()=>{TH.sync.run=async()=>{};TH.sync.soon=()=>{};const t=await TH.docs.save('trip',{name:'神戶',city:'神戶',country:'日本',start:'2027-04-03',end:'2027-04-04',stage:'plan',plan:{base:{name:'站前飯店',lat:34.69,lng:135.19}}});let i=0;for(const [n,c,la,ln] of [['湊川神社','神社・寺',34.681,135.175],['生田神社','神社・寺',34.695,135.19],['三宮小店','餐廳',34.693,135.195]])await TH.docs.save('stop',{name:n,cat:c,lat:la,lng:ln,stay:60,day:1,order:++i,geoLevel:'精準'},{trip:t.id});return t.id}""")
    A="n=>TH.docs.list('stop').then(l=>TH.look.art(l.find(x=>x.data.name===n).data))"
    def card(n):
        if g.locator('[data-pic]').count()==0: g.locator('#view [data-open], #view .stop, #view [data-s]',has_text=n).first.click();w()
    g.evaluate("h=>TH.go(h)",f'#/plan/{T}/1');w(1200);assert not g.evaluate("()=>!!TH.artPick"),'按了才載入';card('湊川神社');shot('小卡-換之前');b=g.locator('[data-pic]').first;b.scroll_into_view_if_needed();shot('小卡-按鈕');b.click();g.wait_for_selector('.sheet .artg figure, #sheet .artg figure');shot('換插圖')
    assert g.evaluate(A,'湊川神社')=='gate';g.click('#sheet [data-c="drawn"]');w(200);g.click('#sheet [data-a="umbrella"]');w(900);assert g.evaluate(A,'湊川神社')=='umbrella' and g.evaluate(A,'生田神社')=='gate','只換這一站';card('湊川神社');g.evaluate("()=>scrollTo(0,0)");g.locator('#view .th.art').first.scroll_into_view_if_needed();g.evaluate("()=>scrollBy(0,200)");shot('小卡-換之後')
    g.locator('[data-pic]').first.click();g.wait_for_selector('#ap_auto');g.click('#ap_auto');w(900);assert g.evaluate(A,'湊川神社')=='gate'
    assert not errs,errs;print('換插圖 通過')
