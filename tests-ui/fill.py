# 補滿一天＋自動特色：python3 tests-ui/fill.py（假後端，不連 Google）
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
SEED="""async()=>{const S=TH.docs.save.bind(TH.docs);await TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN'});const b=await S('trip',{name:'測試',country:'日本',start:'2027-04-03',end:'2027-04-05',stage:'plan',plan:{base:{name:'飯店',lat:34,lng:133}}});
const X=(day,order,name,cat,arrive,stay,lat)=>S('stop',{day,order,name,cat,arrive,stay,lat,lng:133,geoLevel:'精準'},{trip:b.id});await X(1,1,'午餐','餐廳','12:00',60,34.001);await X(1,2,'大神社','神社・寺','13:30',60,34.002);await X(1,3,'晚餐','餐廳','18:00',60,34.003);
await X(0,1,'待排的塔','見學・展望設施','',60,34.006);await X(2,1,'城','城・史蹟','',60,34.002);await X(2,2,'公園','自然・公園','',60,34.004);
const real=TH.api;window.calls=[];TH.api=async(a,x)=>{calls.push([a,x]);if(a==='places.around'){const P=(g,d,pt)=>({gid:g+x.lat,name:g+x.lat,rating:4.3,count:200,type:'店',pt,lat:x.lat+d,lng:x.lng,periods:[0,1,2,3,4,5,6].map(d=>({d,o:'08:00',c:'20:00'}))});return {eat:[P('咖啡',.001,'cafe')],shop:[P('選物',.002,'gift_shop')]}}
if(a==='places.guide')return {guides:Object.fromEntries(x.items.map(i=>[i.id,{do:i.name==='城'?[]:[{t:'看',x:'看'+i.name+'的特色',min:20}],src:[{name:'維基百科',url:'https://ja.wikipedia.org'}]}]))};return real(a,x)};return b.id}"""
with sync_playwright() as p:
    br=p.chromium.launch();c=br.new_context(viewport={'width':375,'height':800},service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(5000);g.on('pageerror',lambda e:errs.append(str(e)))
    g.goto('http://127.0.0.1:8765/');T=g.evaluate(SEED);go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(800))
    names=lambda d:g.evaluate("async([T,d])=>(await TH.docs.list('stop',{trip:T})).filter(s=>s.data.day===d).sort((a,b)=>a.data.order-b.data.order).map(s=>s.data.name)",[T,d])
    go('#/plan/'+T+'/1');t=g.inner_text('#view');assert '看大神社的特色' in t and '下午有點空' in t,t
    assert '還沒寫要做什麼' not in t; g.click('#fill');g.wait_for_timeout(300);assert g.locator('.tick').count()==3;assert '待排的景點' in g.inner_text('#fl');g.locator('.tick').nth(2).click();g.click('#fl_ok');g.wait_for_timeout(600)
    assert [x[:2] for x in names(1)]==['午餐','大神','待排','咖啡','晚餐'],names(1)
    n=g.evaluate("T=>TH.fill.auto(T)",T);print('自動補',n,names(1),names(2));assert n>=2 and len(names(2))>2
    k=g.evaluate("calls.filter(c=>c[0]==='places.guide').length");go('#/plan/'+T+'/2');go('#/plan/'+T+'/2');assert g.evaluate("calls.filter(c=>c[0]==='places.guide').length")==k,'同一個景點不要一直問'
    g.evaluate("()=>TH.settings.set({role:'viewer'})");go('#/plan/'+T+'/1');assert g.locator('#fill').count()==0
    assert not errs,errs;print('補滿一天通過')
