# 附近找店（餐廳、超商、超市）、出發前 7 天和旅行中首頁自動換階段。python3 tests-ui/near.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys,datetime
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
SEED="""async()=>{TH.sync.run=async()=>{};TH.sync.soon=()=>{};const S=TH.docs.save.bind(TH.docs),t=await S('trip',{name:'四國（示範）',country:'日本',city:'高松',start:'2027-04-03',end:'2027-04-06',stage:'plan',plan:{base:{name:'示範飯店',lat:34.3462,lng:134.05}}});await S('member',{name:'我',role:'owner'},{trip:t.id});
const X=(o,n,la,ln,x)=>S('stop',{name:n,cat:'景點',day:1,order:o,stay:60,lat:la,lng:ln,...x},{trip:t.id});await X(1,'高松機場',34.2149,134.0147,{cat:'交通據點',arrive:'11:00',hoursChk:{at:TH.now(),date:'2027-04-03',bad:'沒開'}});await X(2,'栗林公園',34.3299,134.0458,{});await X(3,'丸龜町商店街',34.3448,134.05,{cat:'商店街'});
window.asked=[];const P=(name,d,rating,type,openNow)=>({gid:'g'+name,name,rating,count:rating?200:0,type,lat:34.3299+d/111000,lng:134.0458,openNow});TH.api=async(a,x)=>{asked.push([a,x]);if(a==='places.nearby'){const k=x.types[0];return {places:k==='convenience_store'?[P('（示範）超商 遠',650,3.6,'便利商店',true),P('（示範）超商 近',120,3.4,'便利商店',true)]:k==='supermarket'?[P('（示範）超市',480,3.9,'超市',false)]:[P('（示範）烏龍麵',210,4.4,'烏龍麵餐廳',true)]}}throw new Error('沒有網路')};return t.id}"""
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Tokyo');g=c.new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)))
    clk=lambda m,d,h=9:g.clock.set_fixed_time(datetime.datetime(2027,m,d,h,0,tzinfo=datetime.timezone(datetime.timedelta(hours=9))));go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(600));V=lambda:g.inner_text('#view');shot=lambda n:O and g.screenshot(path=f'{O}/{n}.png')
    clk(3,1);g.goto('http://127.0.0.1:8765/');T=g.evaluate(SEED)
    go('#/trips/'+T);assert '繼續排行程' in V() and '沒開' not in V(),V()
    clk(3,27);g.evaluate('()=>TH.render()');g.wait_for_timeout(600);assert '看行前準備' in V() and '快出發了' in V()
    clk(4,3);g.evaluate('()=>TH.render()');g.wait_for_timeout(600);assert '打開今天' in V() and '旅行中' in V();shot('home')
    clk(4,8);g.evaluate('()=>TH.render()');g.wait_for_timeout(600);assert '看相簿' in V()
    clk(4,3,13);go(f'#/plan/{T}/1');assert '高松機場' not in V().split('檢查小幫手')[1],V();g.click('button[data-open] >> nth=0');g.wait_for_timeout(300);assert '營業時間' not in g.inner_text('.st.on')
    g.click('button[data-open] >> nth=1');g.wait_for_timeout(300);g.click('[data-food]');g.wait_for_timeout(500);assert '栗林公園 附近' in g.inner_text('#sheet');g.click('#ff_t button:text-is("超商")');g.wait_for_timeout(400);s=g.inner_text('#ff');assert s.index('近')<s.index('遠') and '導航' in s and '現在有開' in s,s;shot('near_store')
    assert g.evaluate("()=>asked.at(-1)[1].near")is True;g.click('#ff_t button:text-is("超市")');g.wait_for_timeout(400);assert '現在沒開' in g.inner_text('#ff');g.click('[data-add="0"]');g.wait_for_timeout(700)
    L=g.evaluate("async t=>(await TH.docs.list('stop',{trip:t})).sort((a,b)=>a.data.order-b.data.order).map(s=>[s.data.name,s.data.cat,s.data.stay])",T);assert [x[0] for x in L]==['高松機場','栗林公園','（示範）超市','丸龜町商店街'] and L[2][1:]==['超市・超商',30],L
    go(f'#/today/{T}');g.click('button[data-open] >> nth=1');g.wait_for_timeout(300);g.click('[data-near]');g.wait_for_timeout(400);assert g.locator('#ff [data-add]').count()==0 and '導航' in g.inner_text('#ff')
    assert g.evaluate("()=>document.documentElement.scrollWidth")<=391 and not errs,errs;print('附近找店 通過')
