# 記帳：出發前代訂和自己付、先結清、收公款、各點各的、最後結算、一家人、匯出。python3 tests-ui/money.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
SEED="""async()=>{TH.sync.run=async()=>{};TH.sync.soon=()=>{};await TH.settings.set({myName:'我'});await TH.meta.set('fx',{day:TH.dd.today(),r:{TWD:1,JPY:0.21}});const me=await TH.people.me();
const S=TH.docs.save.bind(TH.docs),t=await S('trip',{name:'四國（示範）',country:'日本',city:'高松',start:'2027-04-03',end:'2027-04-06',stage:'plan',plan:{base:{name:'示範飯店',lat:34.35,lng:134.04,h:{total:15600,price:5200,by:'Booking.com',at:'2026-12-28 10:00'}},bases:[]}});
for(const n of ['我','太太','媽媽','小美'])await S('member',{name:n,personId:n==='我'?me.id:'',virtual:n!=='我'},{trip:t.id});
await S('expense',{title:'高雄高松來回機票',cat:'flight',amt:9800,cur:'TWD',per:'person',status:'planned'},{trip:t.id});await S('expense',{title:'去高雄機場包車',cat:'home',amt:1600,cur:'TWD',per:'group',status:'planned'},{trip:t.id});
await S('stop',{name:'栗林公園',cat:'景點',day:1,order:1,stay:90,lat:34.33,lng:134.044,costs:[{label:'門票',amt:500,cur:'JPY',per:'person'}]},{trip:t.id});return t.id}"""
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei',accept_downloads=True);g=c.new_page();g.set_default_timeout(7000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    def shot(n):
        w=g.evaluate("()=>document.documentElement.scrollWidth");assert w<=391,(n,w)
        if OUT:g.screenshot(path=f'{OUT}/{n}.png')
    go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(500));T=lambda s='#view':g.inner_text(s);chip=lambda n:g.click(f'#e_p button:text-is("{n}")');st=lambda n,v:g.locator('.pm',has_text=n).locator(f'button:text-is("{v}")').click()
    def save():g.click('#e_s');g.wait_for_timeout(500);assert not g.is_visible('#sheet'),T('#toast')
    g.goto('http://127.0.0.1:8765/');A=g.evaluate(SEED);tx=lambda:g.evaluate("async t=>{const S=await TH.budget.load(t);return {pre:S.R.tx.pre.map(x=>[S.name(x[0]),S.name(x[1]),x[2]]),all:S.R.tx.all.map(x=>[S.name(x[0]),S.name(x[1]),x[2]]),left:S.R.fund.amt.left}}",A)
    go('#/budget/'+A);t=T();assert '還沒付的' in t and '高雄高松來回機票' in t and '示範飯店' in t and '39,200' in t,t;shot('m0')
    # 機票：太太代訂 3 張，小美自己買
    g.locator('.cl',has_text='來回機票').locator('.pd').click();g.wait_for_timeout(300);g.fill('#e_a','29400');chip('太太');st('小美','自己付');g.fill('[data-k=self]','9900');t=T('#e_h');assert '9,800' in t,t;shot('m1');save()
    assert sorted(tx()['pre'])==sorted([['我','太太',9800],['媽媽','太太',9800]]);assert '高雄高松來回機票' not in g.evaluate("()=>[...document.querySelectorAll('.pd')].map(b=>b.parentNode.innerText).join()")
    assert g.evaluate("async t=>(await TH.cost.calc(await TH.dd.load(t))).by.flight.sum",A)==39300
    # 飯店、包車：全部一起分
    g.locator('.cl',has_text='示範飯店').locator('.pd').click();g.wait_for_timeout(300);assert g.input_value('#e_a')=='31200';chip('太太');save()
    g.locator('.cl',has_text='包車').locator('.pd').click();g.wait_for_timeout(300);chip('我');save();t=T();assert '示範飯店' in t and '小美 自己付' in t,t;shot('m2')
    x=dict((a,v) for a,b,v in tx()['pre']);assert x=={'我':9800+7800-1200,'媽媽':9800+7800+400,'小美':7800+400},x
    # 全部轉好 → 出發前結清；之後改價只算差額
    while g.locator('[data-rp]').count():g.locator('[data-rp]').first.click();g.wait_for_timeout(250);g.click('#r_s');g.wait_for_timeout(500)
    assert '都結清了' in T() and tx()['pre']==[] and tx()['all']==[]
    # 公款
    go('#/budget/'+A+'/trip');assert '大家先交一樣多' in T();g.click('#b_dep');g.wait_for_timeout(300);g.fill('#d_a','15000');g.fill('#d_w','3150');assert '4 人共 60,000 日圓' in T('#d_h');g.click('#d_s');g.wait_for_timeout(700);assert '60,000' in T()
    # 公款付晚餐、各點各的；沒去的人不扣
    g.click('#b_new');g.wait_for_timeout(300);assert g.locator('#e_p [aria-pressed=true]').inner_text()=='公款' and g.input_value('#e_d')=='2027-04-03' and g.locator('.pm button:text-is("自己付")').count()==0
    g.fill('#e_a','12000');g.fill('#e_t','居酒屋晚餐');save()
    g.click('#b_new');g.wait_for_timeout(300);g.fill('#e_a','6000');g.fill('#e_t','咖啡和甜點');chip('我');st('太太','沒有');g.click('#e_i');g.locator('.pm',has_text='媽媽').locator('input').fill('2400');assert '還有 3,600' in T('#e_h');shot('m3')
    g.locator('.pm',has_text='小美').locator('input').fill('9000');g.click('#e_s');assert '超過總額' in T('#toast');g.locator('.pm',has_text='小美').locator('input').fill('');save()
    assert abs(tx()['left']-48000)<1,(tx(),g.evaluate("async t=>(await TH.docs.list('expense',{trip:t})).map(e=>JSON.stringify(e.data).slice(0,260))",A));t=T();assert '48,000 日圓' in t and '居酒屋晚餐' in t,t;shot('m4')
    g.click('#b_pot');g.wait_for_timeout(300);g.fill('#d_l','50000');g.click('#d_s');g.wait_for_timeout(500);assert '該再收一次' in T()
    # 結算
    go('#/budget/'+A+'/sum');t=T();x=tx()['all'];assert x and '最後這樣轉' in t and '公款剩的 48,000 日圓' in t,t;shot('m5');bal=g.evaluate("async t=>Object.values((await TH.budget.load(t)).R.all).reduce((a,b)=>a+b,0)",A);assert bal==0
    with g.expect_download() as dl:g.click('#b_csv')
    s=open(dl.value.path(),encoding='utf-8-sig').read();assert '高雄高松來回機票' in s and '小美 9900' in s and '公款剩下' in s and '轉帳給' in s,s
    g.click('#b_unit');g.wait_for_timeout(300);g.locator('label',has_text='我').locator('select').first.select_option(label='跟 太太 一起');g.click('#u_s');g.wait_for_timeout(500);assert not any({'我','太太'}=={a,b} for a,b,v in tx()['all']) and '跟 太太 一起算' in T()
    # 刪除可以復原；手機寬度小字不會爆版
    n=g.evaluate("async t=>(await TH.docs.list('expense',{trip:t})).length",A);go('#/budget/'+A+'/trip');g.locator('[data-ope]',has_text='居酒屋').click();g.wait_for_timeout(300);g.click('#e_x');g.wait_for_timeout(500);assert g.evaluate("async t=>(await TH.docs.list('expense',{trip:t})).length",A)==n-1;g.click('#undo [data-b=undo]');g.wait_for_timeout(500);assert g.evaluate("async t=>(await TH.docs.list('expense',{trip:t})).length",A)==n
    # 今天頁直接記；記過價的飯店打開是同一筆
    g.evaluate("t=>TH.budget.quick(t)",A);g.wait_for_timeout(400);assert g.is_visible('#e_s') and g.evaluate("document.querySelector('#e_c').value")=='JPY'
    assert not errs,errs;print('money ok')
