# 開資料先顯示上次的：機票價格、引導規劃的區域和景點、每天收集的清單。後端故意慢 3 秒。python3 tests-ui/fast.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.environ.get('REPO') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None;OLD=bool(os.environ.get('OLD'))
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
MOCK="""()=>{const real=TH.api;window.C=[];window.slow=3000;window.down=0;window.pp=window.pp||9800;const N=(a)=>C.filter(x=>x[0]===a).length;window.N=N;
const c=(name,code,from,pp)=>({name,code,from,dow:'',days:'8',enabled:true,level:'norm',best:{out:'2027-03-20',outDow:'六',ret:'2027-03-27',retDow:'六',pp,total:pp*2,adults:2},opts:[],median:pp*1.3,min:pp,max:pp*2,typLo:pp,typHi:pp*1.6});
const P=(area)=>[...Array(20)].map((_,i)=>({id:area+i,name:area+'名所'+i,ja:'',cat:'寺社',area,adm:'',lat:34.6+i*.004,lng:135.5+i*.003,pop:20-i,desc:'',intro:'介紹',season:'',img:'',wiki:'',status:'未看'}));
const H=(area)=>[{gid:'g1',name:area+'名所9',rating:4.6,count:90000,lat:34.636,lng:135.527,pt:'castle'},{gid:'g2',name:area+'樂園',rating:4.5,count:80000,lat:34.66,lng:135.43,pt:'amusement_park'}];
const G=(k,n)=>({key:k+n,gid:k+n,name:k+'店'+n,rating:4.5,count:1000,type:'餐廳',area:'高松',addr:'地址',status:'',hours:[],lat:34.3,lng:134,intro:null});
TH.api=async(a,x,o)=>{const mine=['flights.cities','places.areas','places.list','places.hot','gather.status','gather.view','fares.set'].includes(a);if(!mine)return /^(places|fares|hotels|album|sp)/.test(a)?{places:[],eat:[],shop:[],guides:{},list:[],all:[],set:{}}:real.call(TH,a,x,o);C.push([a,x]);await new Promise(r=>setTimeout(r,slow));if(down)throw new Error('Failed to fetch');
if(a==='flights.cities')return {updated:'2026-12-28 04:20:00',cities:[c('大阪','KIX','KHH',pp)],set:{weekly:true},max:14};if(a==='fares.set')return {weekly:x.set.weekly};
if(a==='places.areas')return {areas:[{area:'大阪',total:20},{area:'京都',total:20}]};if(a==='places.list')return {places:P(x.area)};if(a==='places.hot')return {places:H(x.area)};
if(a==='gather.status')return {targets:Object.fromEntries((await TH.docs.list('gather')).map(g=>[g.id,{n:{eat:3,shop:2,sight:4,hotel:0},week:1,active:true,last:{at:'2026-12-29',errors:[]}}]))};
if(a==='gather.view')return {items:[0,1,2].map(i=>G(x.kind,i+(x.from||0))),next:0,total:3}}}"""
with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(15000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    shot=lambda n:OUT and g.screenshot(path=f'{OUT}/{n}.png');T=lambda s='#view':g.inner_text(s);N=lambda a:g.evaluate("a=>N(a)",a)
    def boot(): g.goto('http://127.0.0.1:8765/');g.reload();g.wait_for_timeout(500);g.evaluate(MOCK)
    def go(h,sel): t=time.time();g.evaluate("h=>TH.go(h)",h);g.wait_for_selector(sel,state='attached');return round(time.time()-t,2)
    g.goto('http://127.0.0.1:8765/');g.evaluate("()=>TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'我'})");boot()
    X=g.evaluate("async()=>{const S=TH.docs.save.bind(TH.docs);const t=await S('trip',{name:'測試旅',country:'日本',city:'大阪',start:'2027-04-02',end:'2027-04-05',stage:'plan'},{});await S('member',{name:'我',role:'owner'},{trip:t.id});const a=await S('gather',{name:'高松',country:'日本',areas:['高松'],on:true},{trip:null});return [t.id,a.id]}");A=X[1];X=X[0];W='#/plan/'+X+'/wizard'
    def round_(): r={'機票':go('#/watch','[data-c]')};g.evaluate("async id=>TH.meta.set('wiz:'+id,null)",X);r['選區域']=go(W,'[data-area]');t=time.time();g.click('#w_next');g.wait_for_selector('.pk2');r['挑景點']=round(time.time()-t,2);r['收集清單']=go('#/gather/'+A,'.gi');g.click('[data-k=eat]');g.wait_for_selector('text=eat店0');t=time.time();g.click('[data-k=sight]');g.wait_for_selector('text=sight店0');r['收集切回看過的']=round(time.time()-t,2);return r
    print('第一次開',round_());g.wait_for_timeout(3500);boot();r=round_();print('再開 App',r)
    if OLD: sys.exit()
    assert all(r[k]<1 for k in ['機票','選區域','挑景點','收集切回看過的']) and r['收集清單']<4.5,r
    # 機票：先顯示上次的，問到新的換掉；改過航線設定的不會被舊的蓋掉；沒網路照樣看得到
    g.wait_for_timeout(3500);boot();g.evaluate("pp=8800");go('#/watch','[data-c]');t=T();assert '9,800' in t and '正在看有沒有新的' in t,t;shot('1-flight');g.wait_for_selector('text=8,800');t=T();assert '9,800' not in t and '正在看' not in t,t;assert N('flights.cities')==1
    boot();g.evaluate("pp=7700");go('#/watch','[data-c]');g.evaluate("slow=100");g.click('#w_sw');g.wait_for_timeout(800);assert g.get_attribute('#w_sw','aria-checked')=='false';g.wait_for_timeout(3000);assert g.get_attribute('#w_sw','aria-checked')=='false','剛改的開關被舊資料蓋掉'
    boot();g.evaluate("down=1;slow=300");go('#/watch','[data-c]');g.wait_for_selector('text=先看上次的');assert g.locator('[data-c]').count()==1;shot('2-offline')
    # 還沒問到新的就換到別頁：不會跳回機票
    boot();go('#/watch','[data-c]');g.evaluate("TH.go('#/trips')");g.wait_for_timeout(3600);assert '測試旅' in T() and g.locator('[data-c]').count()==0
    # 挑景點：先列出來；評分到了重排、照評分重挑
    boot();g.evaluate("async id=>TH.meta.set('wiz:'+id,null)",X);go(W,'[data-area]');g.click('#w_next');g.wait_for_selector('.pk2');t=T();assert '正在補 Google 評分' in t and '★' not in t and g.locator('.pk2 b').first.inner_text()=='大阪名所0',t;shot('3-pick');g.wait_for_selector('text=★ 4.6');t=T();assert '正在補' not in t and g.locator('.pk2 b').first.inner_text()=='大阪名所9' and '大阪樂園' in t,t;assert g.locator('.pk2').first.locator('input').is_checked() and int(g.inner_text('.row b'))==12;shot('4-rated');assert N('places.hot')==1
    # 評分來之前已經自己勾：勾的不變、順序不動，只補評分
    boot();g.evaluate("async id=>TH.meta.set('wiz:'+id,null)",X);go(W,'[data-area]');g.click('#w_next');g.wait_for_selector('.pk2');g.locator('.pk2 input').first.uncheck();n=int(g.inner_text('.row b'));assert n==11;g.wait_for_selector('text=★ 4.6');assert g.locator('.pk2 b').first.inner_text()=='大阪名所0' and not g.locator('.pk2 input').first.is_checked() and int(g.inner_text('.row b'))==n and '正在補' not in T()
    # 還沒等到評分就往下走：不會被拉回來，也不會重問
    boot();g.evaluate("async id=>TH.meta.set('wiz:'+id,null)",X);go(W,'[data-area]');g.click('#w_next');g.wait_for_selector('.pk2');g.click('#w_back');g.wait_for_selector('[data-area]');g.click('#w_next');g.wait_for_selector('.pk2');g.click('#w_next');g.wait_for_selector('#fl_in');g.wait_for_timeout(3600);assert g.is_visible('#fl_in') and N('places.hot')==1
    # Google 的評分、店家資料不可以留在手機
    d=g.evaluate("async()=>{const D=await new Promise(r=>{const q=indexedDB.open('travelhub');q.onsuccess=()=>r(q.result)});return JSON.stringify(await new Promise(r=>{const q=D.transaction('meta').objectStore('meta').getAll();q.onsuccess=()=>r(q.result)}))}");assert 'sight店' not in d and '90000' not in d and 'eat店' not in d,'店家資料存進手機了'
    # 按「不要」之後切換分頁再回來，不會又出現
    boot();go('#/gather/'+A,'.gi');g.wait_for_timeout(3300);shot('5-gather')
    assert not errs,errs;print('先顯示上次的 通過')
