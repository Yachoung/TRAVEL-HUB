# 補滿一天＋自動特色：python3 tests-ui/fill.py（假後端，不連 Google）
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
SEED="""async()=>{const S=TH.docs.save.bind(TH.docs);await TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN'});const b=await S('trip',{name:'測試',country:'日本',start:'2027-04-03',end:'2027-04-05',stage:'plan',plan:{base:{name:'飯店',lat:34,lng:133}}});
const X=(day,order,name,cat,arrive,stay,lat)=>S('stop',{day,order,name,cat,arrive,stay,lat,lng:133,geoLevel:'精準'},{trip:b.id});await X(1,1,'午餐','餐廳','12:00',60,34.001);await X(1,2,'大神社','神社・寺','13:30',60,34.002);await X(1,3,'晚餐','餐廳','18:00',60,34.003);
await X(0,1,'待排的塔','見學・展望設施','',60,34.006);await X(2,1,'城','城・史蹟','',60,34.002);await X(2,2,'公園','自然・公園','',60,34.004);
const real=TH.api;window.calls=[];TH.api=async(a,x)=>{calls.push([a,x]);if(a==='places.around'){const P=(g,d,pt)=>({gid:g+x.lat,name:g+x.lat,rating:4.3,count:200,type:'店',pt,lat:x.lat+d,lng:x.lng,periods:[0,1,2,3,4,5,6].map(d=>({d,o:'08:00',c:'20:00'}))});return {eat:[P('咖啡',.001,'cafe')],shop:[P('選物',.002,'gift_shop')]}}
if(a==='places.local')return {places:[{gid:'名產',name:'銘菓 老舗本店',rating:4.2,count:300,type:'伴手禮店',pt:'gift_shop',lat:x.lat+.001,lng:x.lng,periods:null}]};if(a==='places.nearby')return {places:[{gid:'展望',name:'展望台',rating:4.4,count:900,type:'景點',lat:x.lat+.003,lng:x.lng}]};
if(a==='places.guide')return {guides:Object.fromEntries(x.items.map(i=>[i.id,{do:i.name==='城'?[]:[{t:'看',x:'看'+i.name+'的特色',min:20}],src:[{name:'維基百科',url:'https://ja.wikipedia.org'}]}]))};return real(a,x)};return b.id}"""
with sync_playwright() as p:
    br=p.chromium.launch();c=br.new_context(viewport={'width':375,'height':800},service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(5000);g.on('pageerror',lambda e:errs.append(str(e)))
    g.goto('http://127.0.0.1:8765/');T=g.evaluate(SEED);go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(800))
    names=lambda d:g.evaluate("async([T,d])=>(await TH.docs.list('stop',{trip:T})).filter(s=>s.data.day===d).sort((a,b)=>a.data.order-b.data.order).map(s=>s.data.name)",[T,d])
    go('#/plan/'+T+'/1');t=g.inner_text('#view');assert '下午有點空' in t and '步數偏少' in t,t
    g.click('#more1');g.click('#fill');g.wait_for_timeout(500);t=g.inner_text('#fl');assert '待排的景點' in t,t;g.click('.sheet-x')
    # 休息站：建議、換地點、備案、加入
    g.click('#more1');g.click('#tea');g.wait_for_timeout(500);t=g.inner_text('#teab');assert '建議' in t and '大神社' in t and '咖啡' in t,t
    g.locator('[data-bk]').first.click();g.wait_for_timeout(300);g.click('.sheet-x');g.wait_for_timeout(500);g.locator('[data-open]').nth(1).click();g.wait_for_timeout(300);assert '想換或時間多的話' in g.inner_text('#view')
    g.locator('[data-more]').first.click();g.wait_for_timeout(700);assert [x[:2] for x in names(1)] in (['午餐','大神','咖啡','晚餐'],['午餐','咖啡','大神','晚餐']),names(1);assert not g.evaluate("async T=>(await TH.docs.list('stop',{trip:T})).some(s=>(s.data.more||[]).length)",T)
    g.click('#more1');g.click('#buy');g.wait_for_timeout(600);t=g.inner_text('#teab');assert '銘菓 老舗本店' in t and '查不到那個時間有沒有開' in t,t;g.locator('[data-kind=eat]').click();g.locator('[data-kind=shop]').click();g.wait_for_timeout(500);g.locator('[data-in]').first.click();g.wait_for_timeout(700);assert any('老舗' in x for x in names(1)),names(1)
    n=g.evaluate("T=>TH.fill.auto(T)",T);print('自動',n,names(1),names(2));assert n['backups']>=1
    assert g.evaluate("calls.filter(c=>c[0]==='places.guide').length")==0
    g.evaluate("async T=>{const t=await TH.docs.get(T);await TH.docs.save('trip',{...t.data,stage:'review'},{id:T})}",T);go('#/plan/'+T+'/2');t=g.inner_text('#view');assert g.locator('#tea').count()==0 and '步數偏少' not in t
    g.evaluate("async T=>{const t=await TH.docs.get(T);await TH.docs.save('trip',{...t.data,stage:'plan'},{id:T})}",T);go('#/me');assert '每日步數下限' in g.inner_text('#view') or g.locator('#s_min').count()
    g.evaluate("()=>TH.settings.set({role:'viewer'})");go('#/plan/'+T+'/1');assert g.locator('#more1').count()==0 and g.locator('#tea').count()==0
    assert not errs,errs;print('補滿一天通過')
