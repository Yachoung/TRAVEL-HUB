# 行前頁流程：python3 tests-ui/before.py，截圖在 /tmp/shots/before/
from playwright.sync_api import sync_playwright
import subprocess,time,datetime,os,atexit
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
U='http://127.0.0.1:8765/';O='/tmp/shots/before/';os.makedirs(O,exist_ok=True)
SEED="""async()=>{const S=TH.docs.save.bind(TH.docs),h={name:'難波的飯店',lat:34.6650,lng:135.5010,from:1,to:3},k={name:'京都車站的飯店',lat:34.9858,lng:135.7588,from:4,to:5};
const t=await S('trip',{name:'大阪京都（示範）',city:'大阪、京都',country:'日本',start:'2026-12-20',end:'2026-12-25',stage:'book',plan:{base:h,bases:[h,k]}});
await S('member',{name:'我',role:'owner',stepLimit:18000},{trip:t.id});await S('member',{name:'太太',role:'editor'},{trip:t.id});
const X=(day,order,name,lat,lng,stay,x)=>S('stop',{day,order,name,cat:'景點',lat,lng,stay,...x},{trip:t.id});
await X(1,1,'道頓堀晚餐',34.6687,135.5013,90,{cat:'餐廳',arrive:'18:30',needBook:true});
const usj=await X(2,1,'日本環球影城',34.6654,135.4323,540,{must:true,needBook:true,ja:'ユニバーサル・スタジオ・ジャパン',arrive:'08:30'});
const hm=await X(3,1,'姬路城',34.8394,134.6939,120,{ja:'姫路城'});await X(4,1,'大阪城天守閣',34.6873,135.5262,90,{must:true});await X(5,1,'嵐山',35.0094,135.6668,120,{});await X(5,2,'巷子裡的咖啡店',null,null,60,{});await X(6,1,'錦市場',35.0050,135.7649,75,{});
const cv=()=>{const c=document.createElement('canvas');c.width=c.height=300;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,300,300);return c.toDataURL('image/jpeg',.8)};
await S('booking',{name:'環球影城門票',type:'門票',ref:usj.id,useDate:'2026-12-21',files:[cv()]},{trip:t.id});
const b=await S('booking',{name:'難波的飯店',type:'住宿',useDate:'2026-12-20',cancelBy:'2026-12-09',files:[]},{trip:t.id});await S('booking',{name:'京都車站的飯店',type:'住宿',useDate:'2026-12-23',cancelBy:'2026-12-16',files:[]},{trip:t.id});await S('booking',{name:'去程機票',type:'機票',useDate:'2026-12-20',files:[]},{trip:t.id});
return {t:t.id,hm:hm.id,usj:usj.id,b:b.id}}"""
errs=[]
def clock(g,d): g.clock.set_fixed_time(datetime.datetime(2026,12,d,2,0,tzinfo=datetime.timezone.utc))
with sync_playwright() as p:
    br=p.chromium.launch();c=br.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(5000)
    g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    dd=[f'2026-12-{i}' for i in range(17,32)]
    g.route('**/api.open-meteo.com/**',lambda r:r.fulfill(json={'daily':{'time':dd,'weather_code':[2,61,0,3]*4,'temperature_2m_max':[11,9,13,12]*4,'temperature_2m_min':[3,4,2,5]*4}}))
    clock(g,8);g.goto(U);g.evaluate("()=>TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'我'})");g.reload();g.wait_for_timeout(300)
    I=g.evaluate(SEED);T=I['t'];g.evaluate("()=>TH.sync.run()")
    def go(h,w=500): g.evaluate("h=>TH.go(h)",h);g.wait_for_timeout(w);assert '畫面出錯' not in g.inner_text('#view'),(h,g.inner_text('#view'))
    def txt(): return g.inner_text('#view')
    def shot(n):
        h=g.evaluate("document.documentElement.scrollHeight");g.set_viewport_size({'width':390,'height':max(844,h)});g.wait_for_timeout(200)
        w=g.evaluate("()=>[...document.querySelectorAll('#view *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>391&&!e.closest('.hero')}).length");s=g.evaluate("()=>[...document.querySelectorAll('.v2 button,.v2 a')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height<43}).map(e=>e.className+e.textContent.slice(0,12))")
        assert not w and not s,(n,w,s);g.screenshot(path=O+n+'.png');g.set_viewport_size({'width':390,'height':844})
    B='#/before/'+T
    go('#/trips/'+T);assert '行前準備' in txt()
    go(B);assert '再 12 天出發' in txt() and '免費取消到明天' in txt();shot('1home')
    go(B+'/book');shot('2book');assert '還沒訂 1' in txt()
    g.click('[data-do=got]');g.wait_for_timeout(200);g.fill('#k_x2','2026-12-18');g.click('#k_ok');g.wait_for_timeout(400);assert '還沒訂 0' in txt()
    go(B);g.click('.nx [data-do=keep]');g.wait_for_timeout(400);assert '免費取消到明天' not in txt()
    go(B+'/todo');shot('3todo');t=txt();print(t);assert '查末班車：姬路城' in t and '行李' in t and '咖啡店' in t
    g.click('.ti:has-text("末班車") .tick');g.wait_for_timeout(400);assert g.locator('.ti.dn').count()==1
    g.click('[data-do=add]');g.wait_for_timeout(150);g.fill('#b_title','跟公司請假');g.fill('#b_due','2026-12-12');g.click('#b_ok');g.wait_for_timeout(400);assert '跟公司請假' in txt()
    g.evaluate("async id=>{await TH.docs.remove(id)}",I['hm']);go(B);go(B+'/todo');assert '行程已移除' in txt()
    g.evaluate("async id=>{await TH.docs.remove(id)}",I['usj']);go(B+'/book');assert '要退票嗎' in txt()
    g.evaluate("async id=>{const d=await TH.docs.get(id);d.deleted=false;d.dirty=1;d.v++;await TH.docs.putLocal(d)}",I['usj'])
    go(B+'/list');shot('4list');g.click('.tick');g.wait_for_timeout(300);assert g.locator('.ti.dn').count()==1
    go(B+'/sos');g.click('[data-do=sos]');g.wait_for_timeout(150);g.fill('#b_name','旅平險（示範）');g.fill('#b_tel','+886-2-0000-0000');g.click('#b_ok');g.wait_for_timeout(400);shot('5sos')
    go(B+'/weather');assert '開始更新' in txt();go(B+'/check');assert g.locator('[data-do=ok]').count()==0
    # 出發前 2 天
    clock(g,18);g.reload();g.wait_for_timeout(500);go(B);assert '再 2 天出發' in txt();shot('6home_2days')
    go(B+'/weather',900);shot('7weather')
    go(B+'/check');n=g.locator('[data-do=ok]').count();print('快篩',n);g.locator('[data-do=ok]').first.click();g.wait_for_timeout(400);g.locator('[data-do=ng]').nth(1).click();g.wait_for_timeout(400);shot('8check');assert f'2 / {n}' in txt()
    go(B);assert '有問題' in txt()
    g.click('.pk [data-do=pack]');g.wait_for_timeout(1500);assert '離線準備完成' in txt(),txt();shot('9home_packed')
    c.set_offline(True);go(B+'/sos');go(B);assert '離線準備完成' in txt();c.set_offline(False)
    g.evaluate("()=>TH.settings.set({role:'viewer'})")
    for k in ['','/book','/todo','/list','/sos','/check']: go(B+k);x=g.locator('.tick:not([disabled]),[data-do=add],[data-do=got],[data-do=keep],[data-do=ok],[data-do=sos],[data-do=newtk]').count();assert x==0,(k,x)
    # 沒日期、沒行程、台灣、沒整理的國家
    for q in [{'name':'空的','stage':'plan'},{'name':'台南','country':'台灣','start':'2026-12-19','end':'2026-12-19'},{'name':'維也納','country':'奧地利','start':'2027-05-01','end':'2027-05-08'}]:
        i=g.evaluate("async q=>(await TH.docs.save('trip',q)).id",q)
        for k in ['','/book','/todo','/list','/sos','/check','/weather']: go('#/before/'+i+k,250)
    print('錯誤',errs);assert not errs;br.close()
print('行前頁通過')
