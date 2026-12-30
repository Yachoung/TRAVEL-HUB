# 景點庫有外國地區（瑞士）：在歐洲看得到、筆記和官網、想去會帶國家、每天收集的入口還在。python3 tests-ui/abroad.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
MOCK="""()=>{const real=TH.api,P=(id,name,ja,area,note,web)=>({id,name,ja,cat:'自然',area,adm:area.split('・')[0],lat:46.5,lng:8,pop:40,desc:'看冰河的雪山',intro:'搭登山火車到海拔約 3,460 公尺的山坳，看冰河和雪山。高海拔，走慢一點、多喝水。',season:'全年，6～9 月較穩定',img:'',wiki:'https://zh.wikipedia.org/wiki/x',web,note,dwell:note?{min:240,max:240}:null,status:'未看'});
TH.api=async(a,x)=>{if(a==='places.areas')return {areas:['京都','琉森','因特拉肯・少女峰','策馬特','蘇黎世','伯恩','日內瓦・蒙特勒'].map(q=>({area:q,total:2}))};if(a==='places.list')return {places:x.area==='京都'?[P('Q0','京都景點','','京都','','')]:[P('Q1','少女峰車站','Jungfraujoch',x.area,'2027/5/1～10/31 一定要另外訂位，CHF 10。（12/30 查，出發前再看官網）','https://www.jungfrau.ch'),P('Q2','壞網址','',x.area,'','javascript:alert(1)')]};if(a==='places.hot')return {places:[]};if(a==='places.mark')return {ok:true};return real(a,x)}}"""
with sync_playwright() as p:
    g=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei').new_page();g.set_default_timeout(7000);g.on('pageerror',lambda e:errs.append(str(e)))
    g.goto('http://127.0.0.1:8765/');g.evaluate("()=>TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'我'})");g.reload();g.wait_for_timeout(500);g.evaluate(MOCK)
    g.evaluate("()=>TH.docs.save('gather',{on:true,name:'瑞士',country:'瑞士',areas:['琉森']},{trip:null})")
    g.evaluate("()=>TH.go('#/explore')");g.wait_for_timeout(700)
    if not g.locator('[data-ct]').count(): g.click('text=景點庫');g.wait_for_timeout(700)
    assert g.locator('[data-la]').all_inner_texts()[0].startswith('京都') and g.locator('[data-la]').count()==1,g.locator('[data-la]').all_inner_texts()
    g.click('[data-ct="2"]');g.wait_for_timeout(600);L=g.locator('[data-la]').all_inner_texts();assert len(L)==6,L
    g.click('[data-la="因特拉肯・少女峰"]');g.wait_for_timeout(600);c=g.locator('.pcd').first;t=c.inner_text();assert '一定要另外訂位' in t and '12/30 查' in t and '停留 4 小時' in t,t
    assert g.locator('[data-gg]').count()==1 and '每天收集到的瑞士' in g.locator('[data-gg]').inner_text()
    assert g.evaluate("()=>document.documentElement.scrollWidth")<=391
    if OUT: g.screenshot(path=OUT+'/abroad.png')
    c.locator('summary').click();assert c.locator('a:has-text("官網")').get_attribute('href')=='https://www.jungfrau.ch';assert g.locator('.pcd').nth(1).locator('a:has-text("官網")').count()==0
    c.locator('[data-want]').click();g.wait_for_timeout(600);d=g.evaluate("async()=>(await TH.docs.list('place'))[0].data");assert d['country']=='瑞士' and '訂位' in d['note'] and d['city']=='因特拉肯' and d['dwell']['min']==240,d
    g.click('[data-gg]');g.wait_for_timeout(500);assert g.evaluate("()=>location.hash").startswith('#/gather/')
    assert not errs,errs;print('外國景點庫 通過')
