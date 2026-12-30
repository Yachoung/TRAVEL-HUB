# 每天自動收集、足跡地圖：假後端走一遍。python3 tests-ui/gather.py，截圖在 /tmp/shots/gather/
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O='/tmp/shots/gather/';os.makedirs(O,exist_ok=True)
JS=r"""
const names={eat:['讚岐手打烏龍麵（範例）','港邊海鮮食堂（範例）','庭園旁甜點屋（範例）','炭火燒肉小店（範例）'],shop:['中央商店街（範例）','老舖和三盆糖（範例）','橄欖雜貨店（範例）'],sight:['城山天守（範例）','湖畔庭園（範例）']};
const http=require('http'),fs=require('fs'),path=require('path');let day='2026-12-25',price=0;const ok=(o)=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(o)});let q=0;const N={};
const f=require('./backend/tests/fake.js')({now:(x)=>x==='H'?'5':x==='yyyy-MM'?day.slice(0,7):day,fetch:(url,o)=>{
 if(/serpapi/.test(url))return ok({properties:[['站前飯店（範例）',3280,4.3,1820],['海景溫泉旅館（範例）',5600,4.6,940]].map((h,i)=>({name:h[0],overall_rating:h[2],reviews:h[3],extracted_hotel_class:4-i,rate_per_night:{extracted_lowest:h[1]-price},gps_coordinates:{latitude:34.351+i/200,longitude:134.047}}))});
 if(/searchText/.test(url)){const Q=JSON.parse(o.payload).textQuery,k=/必去|城區|神社|庭園|公園|美術|展望|觀景|溫泉|老街|歷史/.test(Q)?'sight':/商店|名產|百貨|市場|藥妝|雜貨|購物|伴手|超市|設計/.test(Q)?'shop':'eat';return ok({places:names[k].map((n,i)=>{const id='P'+k+i;N[id]=n;return{id,rating:4.6-i/10,userRatingCount:1500-i*300}})})}
 if(/searchNearby/.test(url))return ok({places:[{displayName:{text:'高松站'},location:{latitude:34.3505,longitude:134.0465}}]});
 const m=/places\/([^?]+)/.exec(url);if(m)return ok({id:m[1],displayName:{text:N[m[1]]},rating:4.6-m[1].slice(-1)/10,userRatingCount:1500-m[1].slice(-1)*300,primaryTypeDisplayName:{text:/eat/.test(m[1])?'餐廳':/shop/.test(m[1])?'商店':'觀光景點'},location:{latitude:34.34,longitude:134.04},formattedAddress:'香川縣高松市（範例地址）',regularOpeningHours:{weekdayDescriptions:['星期一: 10:00–15:00','星期二: 休息']}});
 return ok({})}});
http.createServer((r,s)=>{if(r.method==='POST'){let b='';r.on('data',x=>b+=x);r.on('end',()=>{let o;const j=JSON.parse(b);if(j.api==='_day'){day=j.args.day;price=j.args.price||0;o={ok:true,data:1}}else try{o={ok:true,data:f.call(j.api,j.args,j.token)}}catch(e){o={ok:false,error:e.message}}s.end(JSON.stringify(o))});return}
 const p=path.join(process.cwd(),r.url.split('?')[0]==='/'?'index.html':r.url.split('?')[0]);if(!fs.existsSync(p)){s.statusCode=404;return s.end()}s.setHeader('Content-Type',{'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp'}[path.extname(p)]||'text/plain');s.end(fs.readFileSync(p))}).listen(8766)"""
sv=subprocess.Popen(['node','-e',JS],cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(8000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    g.route('**/googleusercontent.com/**',lambda r:r.abort());g.goto('http://127.0.0.1:8766/')
    g.evaluate("()=>TH.settings.set({backendUrl:location.origin+'/api',token:'OWN',myName:'測試'})");day=lambda d,x=0:g.evaluate("a=>TH.api('_day',a)",{'day':d,'price':x})
    T=g.evaluate("""async()=>{const t=await TH.docs.save('trip',{name:'四國 8 天',country:'日本',city:'松山、高松',start:'2027-04-03',end:'2027-04-10',stage:'plan',plan:{bases:[{name:'A',lat:33.84,lng:132.76,from:1,to:3},{name:'B',lat:34.35,lng:134.05,from:4,to:7}]}});await TH.docs.save('stop',{day:1,order:1,name:'松山城',cat:'城・史蹟',lat:33.845,lng:132.765,stay:90},{trip:t.id});return t.id}""")
    def shot(n,full=False):
        w=g.evaluate("()=>[...document.querySelectorAll('#view *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>391&&!e.closest('svg,.chips')}).map(e=>e.className+'|'+e.textContent.slice(0,20)).slice(0,4)");assert not w,(n,w)
        g.screenshot(path=O+n+'.png',full_page=full)
    go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(700))
    go('#/trips/'+T);shot('1trip',True);g.click('[data-gather]');g.wait_for_selector('.gi');g.wait_for_timeout(500);shot('2sight',True);assert '城山天守' in g.inner_text('#gl') and '必去' in g.inner_text('#gl');g.evaluate("id=>TH.api('gather.run',{id})",g.evaluate('location.hash').split('/')[2]);g.click('[data-k=eat]');g.wait_for_selector('.gi');g.wait_for_timeout(500);shot('2eat',True);assert '讚岐' in g.inner_text('#gl')
    g.click('.gi [data-want]');g.wait_for_timeout(400);assert g.evaluate("async()=>(await TH.docs.list('place')).length")==1
    n=g.locator('.gi').count();g.click('.gi >> nth=1 >> [data-no]');g.wait_for_timeout(500);assert g.locator('.gi').count()==n-1
    H=g.evaluate("location.hash");ID=H.split('/')[2]
    day('2026-12-28',400);g.evaluate("id=>TH.api('gather.run',{id})",ID);day('2026-12-31',0);g.evaluate("id=>TH.api('gather.run',{id})",ID);day('2027-01-03',500);g.evaluate("id=>TH.api('gather.run',{id})",ID)
    go('#/gather/'+ID+'/hotel');g.wait_for_selector('.gh');shot('3hotel',True);assert '便宜' in g.inner_text('#gl') or '最低' in g.inner_text('#gl'),g.inner_text('#view')
    go('#/gather');shot('4home',True);g.click('#gnew');g.wait_for_timeout(300);g.click('[data-rg="北陸"]');g.click('[data-pf="石川"]');g.wait_for_timeout(200);g.screenshot(path=O+'5pick.png');g.click('#gok');g.wait_for_selector('.gi');assert '石川' in g.inner_text('#top')
    g.click('#gt1');g.wait_for_timeout(900);assert '已停止' in g.inner_text('#gs')
    # 換國家：原本的留著、另外開一份；再選回來接著用，找到的都在（2026-12-30 瑞士改成北海道後看不到）
    L="async()=>(await TH.docs.list('gather')).map(x=>[x.id,x.data.name,x.data.country,x.data.on!==false])";go('#/gather');g.click('#gnew');g.wait_for_timeout(300);g.click('[data-ct="2"]');g.select_option('#gc','CHE');g.wait_for_timeout(500);g.click('#gok');g.wait_for_selector('.gi');SW=g.evaluate('location.hash').split('/')[2];n0=len(g.evaluate(L));g.wait_for_selector('#gedit');g.wait_for_timeout(500)
    g.click('#gedit');g.wait_for_timeout(300);g.click('[data-ct="1"]');g.select_option('#gc','KOR');g.wait_for_timeout(500);g.click('#gok');g.wait_for_timeout(2500);q=g.evaluate(L);assert len(q)==n0+1 and [x for x in q if x[0]==SW][0][2]=='瑞士' and not [x for x in q if x[0]==SW][0][3],q
    go('#/gather');g.click('#gnew');g.wait_for_timeout(300);g.click('[data-ct="2"]');g.select_option('#gc','CHE');g.wait_for_timeout(500);g.click('#gok');g.wait_for_timeout(2500);assert g.evaluate('location.hash').split('/')[2]==SW and len(g.evaluate(L))==n0+1;assert g.locator('.gi').count()>0
    go('#/explore');shot('6explore');assert '每天自動收集' in g.inner_text('#view')
    go('#/map');assert '還沒有紀錄' not in g.inner_text('.fsum');go('#/map/J');assert '愛媛縣' in g.inner_text('#view')
    g.evaluate("()=>TH.settings.set({role:'viewer'})");go('#/gather/'+ID);g.wait_for_selector('.gi');assert g.locator('[data-no]').count()==0;go('#/map');assert g.locator('#fadd').count()==0
    assert not errs,errs;print('每天收集、足跡地圖 通過')
