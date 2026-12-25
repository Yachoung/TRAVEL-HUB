# App 裡的地圖＋離線地圖：python3 tests-ui/tmap.py 圖磚.pmtiles [截圖資料夾]（圖磚用翡冷翠的範例，不連外面）
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys,threading,http.server
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));PM=sys.argv[1];OUT=sys.argv[2] if len(sys.argv)>2 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);data=open(PM,'rb').read();hits=[]
class H(http.server.BaseHTTPRequestHandler):   # 假的 NAS：支援分段下載
    def log_message(s,*a):pass
    def do_OPTIONS(s):s.send_response(204);s.cors();s.end_headers()
    def cors(s):
        for k,v in (('Access-Control-Allow-Origin','*'),('Access-Control-Allow-Headers','range,if-match'),('Access-Control-Expose-Headers','ETag,Content-Range,Content-Length')):s.send_header(k,v)
    def do_GET(s):
        a,b=s.headers['Range'].split('=')[1].split('-');a=int(a);b=min(int(b),len(data)-1);hits.append(b-a+1);s.send_response(206);s.cors();s.send_header('Content-Range','bytes %d-%d/%d'%(a,b,len(data)));s.send_header('Content-Length',str(b-a+1));s.end_headers();s.wfile.write(data[a:b+1])
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8766),H);threading.Thread(target=srv.serve_forever,daemon=True).start();time.sleep(1);errs=[]
SEED="""async()=>{TH_TILES.SETS.it=['測試國',[11,43,12,44]];const S=TH.docs.save.bind(TH.docs);await TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN'});const b=await S('trip',{name:'地圖測試',country:'日本',start:'2027-04-03',end:'2027-04-05',stage:'plan',plan:{base:{name:'飯店',lat:43.7750,lng:11.2490}}});
const X=(day,order,name,lat,lng)=>S('stop',{day,order,name,cat:'神社・寺',stay:60,lat,lng,geoLevel:'精準'},{trip:b.id});await X(1,1,'大教堂',43.7731,11.2560);await X(1,2,'老橋',43.7680,11.2531);await X(2,1,'廣場',43.7629,11.2650);await X(0,1,'市場',43.7765,11.2535);
const real=TH.api;window.nas=true;TH.api=async(a,x)=>{if(a==='maps.files')return nas?{base:'http://127.0.0.1:8766',until:9999999999,files:{it:'t/it.pmtiles'}}:{};if(/^places/.test(a))return {guides:{},places:[]};return real(a,x)};return b.id}"""
with sync_playwright() as p:
    br=p.chromium.launch(args=['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']);c=br.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW');g=c.new_page();g.set_default_timeout(15000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    pic=lambda n:OUT and g.screenshot(path=OUT+'/'+n+'.png')
    g.goto('http://127.0.0.1:8765/');T=g.evaluate(SEED);go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(900))
    # NAS 還沒開：說清楚，不會壞
    g.evaluate("()=>{nas=false}");go('#/plan/'+T+'/1');g.evaluate("async T=>TH.tmap.sheet(await TH.dd.load(T))",T);g.wait_for_timeout(900);assert '出口還沒打開' in g.inner_text('#ofm'),g.inner_text('#ofm');g.click('.sheet-x')
    g.evaluate("()=>{nas=true}");g.evaluate("async T=>TH.tmap.sheet(await TH.dd.load(T))",T);g.wait_for_function("/MB|KB/.test(document.querySelector('#ofm').innerText)");pic('m1-sheet');before=len(hits)
    g.click('[data-k=s]');g.wait_for_timeout(700);g.click('#of_ok');g.wait_for_function("/下載$|附近（/m.test(document.querySelector('#ofm .vcard').innerText)&&!/取消下載/.test(document.querySelector('#ofm').innerText)");g.wait_for_timeout(300);t=g.inner_text('#ofm');assert '景點附近（測試國）' in t and '擴大範圍' in t,t;pic('m2-saved');n=len(hits)-before;assert n<60,n
    k=g.evaluate("async()=>{const d=await new Promise(o=>{const r=indexedDB.open('thmaps',1);r.onsuccess=()=>o(r.result)});return new Promise(o=>{const q=d.transaction('tiles').objectStore('tiles').count();q.onsuccess=()=>o(q.result)})}");print('圖磚',k,'要求次數',n);assert k>10
    g.click('.sheet-x');srv.shutdown();srv.server_close();c.set_offline(True);g.wait_for_timeout(300)
    # 沒網路：行程頁的小地圖、全螢幕地圖都用下載好的（程式檔用路由模擬「App 已經存在手機」）
    import mimetypes;c.set_offline(False);g.evaluate("()=>Object.defineProperty(navigator,'onLine',{get:()=>false})");ext=[];g.on('request',lambda r:ext.append(r.url) if '127.0.0.1' not in r.url and not r.url.startswith(('blob:','data:')) else None)
    go('#/plan/'+T+'/2');go('#/plan/'+T+'/1');g.wait_for_selector('.rmap.on',timeout=20000);g.wait_for_timeout(1500);pic('m3-day');g.click('.rmo');g.wait_for_selector('.mpg button.mk');g.wait_for_timeout(2500);pic('m4-full')
    R0=g.evaluate("()=>TH.tmap._last.queryRenderedFeatures().filter(f=>f.source==='pm').length");print('畫出的圖資',R0);assert R0>50;assert '離線地圖' in g.inner_text('.dch')
    g.click('.mpg [aria-label=大教堂]');g.wait_for_timeout(600);t=g.inner_text('.mpb');assert '導航' in t and '看行程' in t,t;pic('m5-card');g.click('[data-g="-1"]');g.wait_for_timeout(900);assert g.locator('.mpg button.mk').count()>=4;pic('m6-all');g.click('[data-m=x]');assert g.locator('.mpg').count()==0
    assert not ext,ext[:3]
    # 刪除：圖磚清掉
    g.evaluate("async T=>TH.tmap.sheet(await TH.dd.load(T))",T);g.wait_for_timeout(700);g.locator('[data-rm]').first.click();g.wait_for_timeout(900);assert g.evaluate("async()=>(await TH.tmap.areas()).length")==0
    assert not errs,errs;print('地圖通過')
# 裝置不能畫地圖（沒有 WebGL）：要說人話，不能冒出英文錯誤
with sync_playwright() as p:
    b=p.chromium.launch(args=['--disable-gpu','--disable-3d-apis','--disable-software-rasterizer']);g=b.new_page();g.goto('http://127.0.0.1:8765/');g.wait_for_timeout(500);g.evaluate("()=>TH.tmap.open({groups:[{day:1,name:'Day 1',color:'#000',pts:[{id:'',n:1,name:'甲',sub:'',lat:43,lng:141,x:{}},{id:'',n:2,name:'乙',sub:'',lat:43.01,lng:141.01,x:{}}]}],day:1})");g.wait_for_timeout(1500);t=g.inner_text('body');assert '這台裝置畫不出地圖' in t and 'requestedAttributes' not in t,t[:500];print('沒有 WebGL 有說明')
