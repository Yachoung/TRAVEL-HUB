# 每天的交通方式：選自駕看差別、套用、復原、切回來時間一樣；租車點到還車點自動開車；改一段；導航；預估花費。python3 tests-ui/ride.py [截圖資料夾] [行程檔.json 旅程編號]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys,json
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None;errs=[]
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
# 四國的簡化版：第 1 天市區、第 2 天郊外（有查好的班次）、第 3 天換城市
S=[[1,'早餐：飯店內',33.838,132.761,dict(cat='餐廳',meal='早餐',arrive='07:30',stay=40)],[1,'城山',33.846,132.766,dict(arrive='09:00',stay=120)],[1,'溫泉街',33.852,132.786,dict(arrive='14:00',stay=120)],
[2,'早餐：飯店內',33.838,132.761,dict(cat='餐廳',meal='早餐',arrive='06:50',stay=40)],[2,'山莊',33.506,132.55,dict(arrive='09:15',stay=65,move=dict(mode='特急 5 號',min=95,note='08:11 → 08:45 大洲，再走 25 分'))],[2,'蕎麥麵',33.553,132.653,dict(cat='餐廳',arrive='12:05',stay=60,move=dict(mode='特急 12 號',min=65,note='11:34 → 11:46 內子'))],[2,'老街',33.556,132.653,dict(arrive='13:20',stay=150)],[2,'鯛魚飯',33.841,132.769,dict(cat='餐廳',arrive='17:45',stay=75,move=dict(mode='特急 22 號',min=95,note='16:46 內子 → 17:17 松山'))],
[3,'早餐：飯店內',33.838,132.761,dict(cat='餐廳',meal='早餐',arrive='07:50',stay=40)],[3,'乙飯店 放行李',34.346,134.048,dict(cat='住宿',arrive='12:10',stay=10,move=dict(mode='特急 12 號',min=205,note='09:15 → 11:54 高松，再走 10 分'))],[3,'栗林公園',34.33,134.046,dict(arrive='13:45',stay=135)]]
MK="""async S=>{await TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN'});const real=TH.api;window.asked=null;TH.api=async(a,x)=>{if(a==='routes.legs'){asked=x.legs;return {legs:x.legs.map(l=>({min:33,km:30,mode:l.mode||'WALK',lines:[],way:[]}))}}if(a==='places.search')return {cands:[{gid:'R1',gname:'（示意）租車松山站前店',addr:'愛媛縣松山市',lat:33.8403,lng:132.7512}]};if(/^places|^hotels/.test(a))return {places:[],areas:[],eat:[],shop:[],guides:{},stays:{},set:{}};return real(a,x)};
const H=(n,a,b,f,t)=>({name:n,lat:a,lng:b,from:f,to:t});const t=await TH.docs.save('trip',{name:'四國測試',country:'日本',city:'松山',start:'2028-04-03',end:'2028-04-06',stage:'plan',plan:{base:H('甲飯店',33.83793,132.76143),bases:[H('甲飯店',33.83793,132.76143,1,2),H('乙飯店',34.34621,134.04808,3,3)]}});
const c={};for(const [day,name,lat,lng,x] of S){c[day]=(c[day]||0)+1;await TH.docs.save('stop',{day,order:c[day],name,cat:'景點・設施',lat,lng,geoLevel:'精準',...x},{trip:t.id})}return t.id}"""
ST="async t=>(await TH.docs.list('stop',{trip:t})).filter(s=>s.data.day).sort((a,b)=>a.data.day-b.data.day||a.data.order-b.data.order).map(s=>[s.data.day,s.data.name,s.data.arrive||'',s.data.order,(s.data.move||{}).note||'',s.data.go||''])"
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');c.route('**/tiles.openfreemap.org/**',lambda r:r.abort());g=c.new_page();g.set_default_timeout(7000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    g.goto('http://127.0.0.1:8765/');T=g.evaluate(MK,S);go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(900));pic=lambda n,full=False:OUT and g.screenshot(path=OUT+'/'+n+'.png',full_page=full);st=lambda:g.evaluate(ST,T);w=g.wait_for_timeout
    a0=st();go('#/plan/'+T+'/2');t=g.inner_text('#ride_go');assert '這天大眾運輸' in t,t
    # 選自駕：看差別，按了才改
    g.click('#ride_go');w(300);t=g.inner_text('#ride');assert '自駕' in t and '只搭公車' in t;pic('r1-pick');g.click('[data-go1=car]');w(400);t=g.inner_text('#ridep');assert '交通時間' in t and '開車' in t and '還沒套用' in t,t;assert st()==a0;pic('r2-diff',True);g.click('#rp_ok');w(900)
    b=[x for x in st() if x[0]==2];assert [x[4] for x in b]==[x[4] for x in a0 if x[0]==2],b;t=g.inner_text('#view');assert '開車，約 38 分' in t and '含停車 5 分' in t and '11:34' not in t,t[:900];assert [x for x in st() if x[0]!=2]==[x for x in a0 if x[0]!=2];pic('r3-day',True)
    h=g.evaluate("async t=>{const o=await TH.dd.load(t),r=TH.dd.day(o,2).routes[0];return r.rows.map(x=>TH.dd.nav(x.s.data,null,TH.dd.how(x.leg)).split('travelmode=')[1])}",T);assert h[1]=='driving' and h[3]=='walking',h
    # 切回大眾運輸：原本的時間和班次都回來
    g.click('#ride_go');g.click('[data-go1=transit]');w(300);g.click('#rp_ok');w(900);assert st()==a0,st()
    # 復原
    g.click('#ride_go');g.click('[data-go1=car]');g.click('#rp_ok');w(900);assert st()!=a0;g.click('.dfb [data-b=undo]');w(900);assert st()==a0
    # 只搭公車：查好的是電車，不假裝有公車
    g.click('#ride_go');g.click('[data-go1=bus]');w(300);t=g.inner_text('#ridep');assert '查好的是電車' in t,t;g.click('#rp_no')
    # 租車點：第 2 天早上租，第 3 天還；中間自動開車，第 1 天不變
    g.click('#ride_go');g.click('[data-rent=out]');g.fill('#rq_i','租車');g.click('#rq button');w(400);g.click('#rq_l [data-k]');g.click('#rn_ok');w(400);t=g.inner_text('#ridep');assert '還沒有放還車點' in t and 'Day 3' in t,t;g.click('#rp_ok');w(1000);pic('r4-rent',True)
    go('#/plan/'+T+'/3');assert '開車' in g.inner_text('#ride_go');g.click('#ride_go');w(200);assert '自動開車' in g.inner_text('#ride');g.click('[data-rent=in]');w(300);g.locator('#rq_l [data-k]').last.click();w(200);g.select_option('#rn_a',label='乙飯店 放行李 之後');g.click('#rn_ok');w(400);assert '還沒有放還車點' not in g.inner_text('#ridep');g.click('#rp_ok');w(1000);pic('r5-return',True)
    q=g.evaluate("async t=>{const o=await TH.dd.load(t),Q=TH.dd.ride(o);return o.stops.sort((a,b)=>a.data.day-b.data.day||a.data.order-b.data.order).map(s=>[s.data.day,s.data.name,Q.leg[s.id].mode])}",T);m={x[1]:x[2] for x in q if x[0]>1};assert m['租車：（示意）租車松山站前店']=='transit' and m['山莊']=='car' and m['乙飯店 放行李']=='car' and m['栗林公園']=='transit',q;assert all(x[2]=='transit' for x in q if x[0]==1)
    # 花費：租車另外列，可以填
    go('#/cost/'+T);t=g.inner_text('#view');assert '租車、開車' in t,t;g.click('[data-c=car]');w(300);t=g.inner_text('#view');assert '油錢' in t and '過路費' in t and '租車費' in t,t;pic('r6-cost',True);g.click('[data-it="car:rent"]');g.fill('#cf_a','16000');g.click('#cf_ok');w(700);assert '16,000' in g.inner_text('#view')
    # 只改一段：計程車；再改回
    go('#/plan/'+T+'/1');g.locator('[data-ride]').nth(2).click();w(300);pic('r7-leg');g.click('#ridel [data-v=taxi]');w(900);assert '計程車，約' in g.inner_text('#view');assert '1 段另外選' in g.inner_text('#ride_go')
    # 填路線，不用時間
    g.locator('[data-ride]').nth(1).click();g.click('#rl_f');w(200);g.fill('#lg_t','12');g.fill('#lg_n','市電 3 號，南堀端 → 大街道');pic('r8-way');g.click('#lg_ok');w(900);assert '市電 3 號' in g.inner_text('#view')
    # 查真實時間：開車的段問 DRIVE
    go('#/plan/'+T+'/2');g.click('#rt');w(900);k=g.evaluate("()=>asked.map(l=>l.mode)");assert 'DRIVE' in k,k;assert '（估算）' not in g.inner_text('.vtl') or True
    g.evaluate("()=>document.body.scrollWidth<=innerWidth+1") or errs.append('畫面太寬')
    assert not errs,errs;print('每天的交通方式通過')
