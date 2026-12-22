# 行前頁：兩支手機同時改、同步失敗、過半夜。python3 tests-ui/before_two.py（獨立檢查 12/22 找到的情境）
import subprocess,time,datetime,atexit,re,os
from playwright.sync_api import sync_playwright
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED=re.search(r'SEED="""(.*?)"""',open(R+'/tests-ui/before.py').read(),re.S).group(1)
sv=subprocess.Popen(['node','backend/tests/server.js'],cwd=R,stdout=-3,stderr=-3);atexit.register(sv.kill);time.sleep(1)
U='http://127.0.0.1:8765/';errs=[]
def T0(g,d,h=2,m=0): g.clock.set_fixed_time(datetime.datetime(2026,12,d,h,m,tzinfo=datetime.timezone.utc))
with sync_playwright() as p:
    br=p.chromium.launch()
    def phone(name,d=8):
        c=br.new_context(viewport={'width':390,'height':844},service_workers='block',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(6000);T0(g,d)
        g.route('**/api.open-meteo.com/**',lambda r:r.abort());g.on('dialog',lambda x:x.accept());g.on('pageerror',lambda e:errs.append(str(e)))
        g.goto(U);g.evaluate("n=>TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:n})",name);g.reload();g.wait_for_timeout(300);return g
    def sync(*gs):
        for g in gs:
            for _ in range(20):
                r=g.evaluate("()=>TH.sync.run()")
                if not r.get('busy'): break
                g.wait_for_timeout(200)
    go=lambda g,h,w=500:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(w));get=lambda g,i:g.evaluate("i=>TH.docs.get(i)",i)['data']
    a=phone('A');I=a.evaluate(SEED);t=I['t'];sync(a);b=phone('B');sync(b)
    # 1 開著「加電話」時，別人改了旅程
    go(a,f'#/before/{t}/sos');a.click('[data-do=sos]');a.fill('#b_name','旅平險');a.fill('#b_tel','0212345')
    b.evaluate("async t=>{await TH.docs.patch(t,{end:'2026-12-27',name:'B改名'})}",t);sync(b,a);a.click('#b_ok');a.wait_for_timeout(300);sync(a,b)
    d=get(b,t);assert d['end']=='2026-12-27' and d['name']=='B改名',d
    # 2 開著票券表單時，別人填了訂位代號；自己改的欄位也要存到
    go(a,f'#/before/{t}/book');a.locator('[data-do=tk]').first.click();a.click('#tk_e');a.fill('#k_h','15:00')
    b.evaluate("i=>TH.docs.patch(i,{confirmCode:'BCODE'})",I['b']);sync(b,a);a.click('#k_ok');a.wait_for_timeout(300);sync(a,b)
    d=get(b,I['b']);assert d['confirmCode']=='BCODE' and d['useTime']=='15:00',d
    # 3 兩人各加一支電話，都要在
    for g,n in ((a,'X'),(b,'Y')): go(g,f'#/before/{t}/sos');g.click('[data-do=sos]');g.fill('#b_name',n);g.fill('#b_tel','12345');g.click('#b_ok');g.wait_for_timeout(200)
    sync(a,b,a)
    for g in (a,b): go(g,f'#/before/{t}/sos');s=g.inner_text('#view');assert '旅平險' in s and 'X\n' in s and 'Y\n' in s,s
    go(a,f'#/before/{t}/todo');assert '旅平險' not in a.inner_text('#view')
    # 4 兩人都按「有開」不會跳衝突
    for g in (a,b): T0(g,18);g.reload();g.wait_for_timeout(500);go(g,f'#/before/{t}/check')
    for g in (a,b): g.locator('[data-do=ok]').first.click();g.wait_for_timeout(300)
    b.evaluate("()=>{document.getElementById('toast').textContent=''}");sync(a,b);assert '別人改過' not in b.inner_text('#toast')
    # 5 背景同步失敗，不能說準備完成
    g=phone('C',18);sync(g);go(g,f'#/before/{t}');g.wait_for_timeout(1800)
    g.route('**/exec',lambda r:(time.sleep(.8),r.abort()) if 'sync.pull' in (r.request.post_data or '') else r.continue_())
    g.evaluate("()=>{TH.sync.run().catch(()=>{})}");g.click('.pk [data-do=pack]');g.wait_for_timeout(5000);s=g.inner_text('.pk .ckh');assert '完成' not in s,s
    g.unroute('**/exec');g.click('.pk [data-do=pack]');g.wait_for_timeout(2500);s=g.inner_text('.pk .ckh');assert '離線準備完成' in s,(s,g.inner_text('#toast'))
    # 6 過半夜回到 App
    g=phone('D',15);T0(g,15,15,50);sync(g);go(g,f'#/before/{t}');assert '免費取消到明天' in g.inner_text('#view'),g.inner_text('#view')
    T0(g,15,16,10);g.evaluate("()=>document.dispatchEvent(new Event('visibilitychange'))");g.wait_for_timeout(500);assert '免費取消到今天' in g.inner_text('#view')
    # 7 保留可以反悔
    g.click('.nx [data-do=keep]');g.wait_for_timeout(300);assert '免費取消到今天' not in g.inner_text('#view');go(g,f'#/before/{t}/book');g.click('.tk:has-text("京都車站")');g.wait_for_timeout(200);g.click('#tk_r');g.wait_for_timeout(300);assert '今天是最後一天' in g.inner_text('#view')
    # 8 分開走
    r=g.evaluate("""async()=>{const S=TH.docs.save.bind(TH.docs),h={name:'H',lat:34.665,lng:135.501};const t=await S('trip',{name:'分開',country:'日本',start:'2027-01-02',end:'2027-01-03',plan:{base:h}});const m1=await S('member',{name:'甲'},{trip:t.id}),m2=await S('member',{name:'乙'},{trip:t.id});
    const x=await S('track',{day:1,name:'甲線',order:1,members:[m1.id]},{trip:t.id}),y=await S('track',{day:1,name:'乙線',order:2,members:[m2.id]},{trip:t.id});
    await S('stop',{day:1,order:1,name:'姬路城',lat:34.8394,lng:134.6939,stay:60,track:x.id,cat:'景點'},{trip:t.id});await S('stop',{day:1,order:2,name:'樓下超商',lat:34.6655,lng:135.5012,stay:30,track:y.id,cat:'景點'},{trip:t.id});return t.id}""")
    go(g,f'#/before/{r}/todo');s=g.inner_text('#view');assert '查末班車：姬路城' in s and '末班車：樓下' not in s,s
    assert not errs,errs;br.close()
print('兩支手機情境通過')
