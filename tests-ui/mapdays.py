# 出發前的詳細地圖：只算排進行程的、可以選哪幾天、存過的不用再選、行前頁看得到還差幾個。python3 tests-ui/mapdays.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
SEED="""async()=>{await TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'我'});const S=TH.docs.save.bind(TH.docs),b=await S('trip',{name:'京都三天',country:'日本',city:'京都',start:'2027-04-03',end:'2027-04-05',stage:'plan'});
const X=(day,order,name,lat,lng)=>S('stop',{day,order,name,cat:'神社・寺',stay:60,lat,lng,geoLevel:'精準'},{trip:b.id});await X(1,1,'清水寺',34.9949,135.785);await X(1,2,'八坂神社',35.0037,135.7786);await X(2,1,'金閣寺',35.0394,135.7292);await X(3,1,'宇治平等院',34.8893,135.8077);await X(0,1,'待排的奈良',34.6851,135.8398);return b.id}"""
STUB="""()=>{const M=TH.tmap;window.A=[];M.areas=async()=>A;M.plan=async(q,s)=>{const have=new Set(A.flatMap(a=>TH_TILES.tiles(a.parts))),n=TH_TILES.tiles(q).filter(t=>!have.has(t)).length;return {bytes:n*30000}};M.download=async(a,pl)=>{A.push(Object.assign({at:Date.now(),bytes:pl.bytes},a));return true}}"""
with sync_playwright() as p:
    b=p.chromium.launch();g=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei').new_page();g.set_default_timeout(7000);g.on('pageerror',lambda e:errs.append(str(e)))
    shot=lambda n:OUT and g.screenshot(path=f'{OUT}/{n}.png');g.goto('http://127.0.0.1:8765/');T=g.evaluate(SEED);g.reload();g.wait_for_timeout(400);g.evaluate(STUB)
    g.evaluate("h=>TH.go(h)",'#/before/'+T);g.wait_for_timeout(800);r=g.locator('.tk:has-text("詳細地圖")');assert '0 / 4' in r.inner_text(),r.inner_text();r.scroll_into_view_if_needed();shot('before')
    r.click();g.wait_for_function("/約 .*MB/.test(document.querySelector('#ofm').innerText)");t=g.inner_text('#ofm');assert '還有 4 個沒有詳細地圖' in t and 'Day 3' in t,t
    # 只要 Day 1、2：大小會變小，存完 Day 3 還是「沒有」
    a=g.inner_text('[data-k=m] .sz');g.click('[data-day="3"]');g.wait_for_timeout(300);c=g.inner_text('[data-k=m] .sz');assert a!=c,(a,c);shot('sheet');g.click('#of_ok');g.wait_for_timeout(500)
    t=g.inner_text('#ofm');assert 'Day 1、2' in t and '還有 1 個沒有詳細地圖' in t and 'Day 1 ✓' in t and 'Day 3 ✓' not in t and g.get_attribute('[data-day="3"]','aria-pressed')=='true' and g.get_attribute('[data-day="1"]','aria-pressed')=='false',t;shot('saved')
    g.click('.sheet-x');g.wait_for_timeout(600);assert '3 / 4' in g.locator('.tk:has-text("詳細地圖")').inner_text()
    # 再打開：自動只選還沒有的那天；不會把前面存的蓋掉
    g.locator('.tk:has-text("詳細地圖")').click();g.wait_for_timeout(500);assert [g.get_attribute(f'[data-day="{d}"]','aria-pressed') for d in (1,2,3)]==['false','false','true'];g.click('#of_ok');g.wait_for_timeout(500);assert '都有詳細地圖了' in g.inner_text('#ofm') and g.evaluate('A.length')==2
    g.click('.sheet-x');g.wait_for_timeout(500);assert '4 / 4' in g.locator('.tk:has-text("詳細地圖")').inner_text()
    # 還早：旅程首頁不吵、行前準備不把地圖當成先做的事。出發前 7 天：兩邊都提醒；都存好就不提醒
    g.evaluate("A.length=0");g.wait_for_timeout(2500);home=lambda:(g.evaluate("h=>TH.go(h)",'#/trips/'+T),g.wait_for_selector('.trip h1'),g.wait_for_timeout(500),g.locator('#tmap').count())[-1]
    assert home()==0
    g.evaluate("async T=>{const f=n=>{const d=new Date(Date.now()+n*864e5);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};await TH.docs.patch(T,{start:f(5),end:f(7),noBook:['機票','住宿']})}",T)
    assert home()==1;shot('trip');g.evaluate("h=>TH.go(h)",'#/before/'+T);g.wait_for_timeout(800);g.evaluate("scrollTo(0,0)");g.wait_for_timeout(300);t=g.inner_text('.nx');assert '下載詳細地圖' in t and '還有 4 個' in t,t;shot('remind')
    g.click('.nx [data-do=map]');g.wait_for_selector('#of_ok');g.wait_for_timeout(400);g.click('#of_ok');g.wait_for_timeout(500);g.click('.sheet-x');g.wait_for_timeout(700);assert '下載詳細地圖' not in g.inner_text('.nx') and home()==0
    g.evaluate("h=>TH.go(h)",'#/before/'+T);g.wait_for_timeout(700)
    # 出發前又加一站：會提醒少一個
    g.evaluate("T=>TH.docs.save('stop',{day:2,order:2,name:'嵐山',cat:'神社・寺',stay:60,lat:35.0094,lng:135.6668,geoLevel:'精準'},{trip:T})",T);g.evaluate("TH.render()");g.wait_for_timeout(700);assert '4 / 5' in g.locator('.tk:has-text("詳細地圖")').inner_text()
    assert not errs,errs;print('出發前地圖通過')
