# 代購模擬：四國 4 人出發，3 個沒去的人請代買，從行前加清單到回來收錢，跟另外算的答案對帳。python3 tests-ui/proxy.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys,math,base64
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[];dlg=[];ans=[True]
SEED="""async()=>{TH.sync.run=async()=>{};TH.sync.soon=()=>{};const S=TH.docs.save.bind(TH.docs);await TH.settings.set({myName:'我'});const t=await S('trip',{name:'四國（示範）',country:'日本',city:'高松、松山',start:'2027-04-03',end:'2027-04-10',stage:'plan',plan:{}},{});
for(const n of ['我','太太','朋友A','朋友B'])await S('member',{name:n},{trip:t.id});await S('person',{name:'阿姨'},{trip:null});await S('souvenir',{name:'舊資料橄欖油',shop:'Shop 88',city:'高松',price:'1,190 円',cost:{amt:1190,cur:'JPY'},bought:false,forTrip:t.id},{trip:null});
const d=new Date();await TH.meta.set('fx',{day:new Date(Date.now()+8*36e5).toISOString().slice(0,10),r:{TWD:1,JPY:0.21,USD:32}});TH.api=async(a,q)=>{if(a==='gift.read')return {img:'',items:[{name:'休足時間',price:'600円',cost:{amt:600,cur:'JPY'},cat:'藥品保健',where:'松本清',carry:[]},{name:'檸檬餅乾',price:'500円',cost:{amt:500,cur:'JPY'},cat:'零食',where:'7-ELEVEN',carry:[]}]};return {}};window.shared=[];TH.share=async o=>shared.push(o.text);return t.id}"""
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:(dlg.append(d.message),d.accept() if ans[0] else d.dismiss()))
    go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(600));V=lambda:g.inner_text('#view');Z=lambda:g.inner_text('#sheet');G=lambda n:next(q for q in g.evaluate("async()=>(await TH.docs.list('souvenir')).map(x=>x.data)") if q['name']==n);w=lambda t=500:g.wait_for_timeout(t)
    def shot(n):
        w(300);assert g.evaluate("()=>document.documentElement.scrollWidth")<=391,n
        if O:g.screenshot(path=f'{O}/{n}.png')
    g.goto('http://127.0.0.1:8765/');T=g.evaluate(SEED);assert not g.evaluate("()=>!!window.TH_PROXY");go('#/explore/gift/t/'+T);assert '代購' not in V()
    new=lambda n:(g.click('#g_add'),g.wait_for_selector('[data-pq=me]'),g.fill('#g_n',n));add=lambda n:(g.fill('#px_n',n),g.click('#px_a'));q=lambda n,k:g.fill(f'[aria-label="{n} 要幾個"]',str(k))
    # 行前：自己 1、阿姨 2、同事小美 3（家人名單直接點，其他人打名字）
    new('蜜柑果凍');g.fill('#g_p','350円');g.fill('[data-pq=me]','1');g.click('[data-pa="阿姨"]');q('阿姨',2);add('同事小美');q('同事小美',3);add('阿姨');assert g.locator('.pxf .pxd').count()==2;g.evaluate("()=>document.querySelector('#g_pf').scrollIntoView({block:'center'})");shot('p1');g.click('#g_ok');w();x=G('蜜柑果凍');assert x['wants']==[{'n':'阿姨','q':2},{'n':'同事小美','q':3}] and x['own']==1 and x['qty']=='6',x
    # 只有代購、自己不要；名字打了沒按加入也算；第二次小美變成可以直接點
    new('一六塔');g.fill('#g_p','1,200円');g.click('[data-pa="同事小美"]');g.fill('#px_n','鄰居');g.click('#g_ok');w();x=G('一六塔');assert x['own']==0 and x['wants']==[{'n':'同事小美','q':1},{'n':'鄰居','q':1}],x
    # 別人也要一樣的：合在一起；選不要就分開
    new('蜜柑果凍');add('鄰居');g.click('#g_ok');w();assert '加在一起' in dlg[-1];x=G('蜜柑果凍');assert x['wants'][-1]=={'n':'鄰居','q':1} and x['own']==1 and x['qty']=='7',x
    # 本來自己要買的舊資料，加上代購：自己那 1 個還在
    g.locator('[data-e]',has_text='舊資料橄欖油').click();g.wait_for_selector('[data-pa="阿姨"]');g.click('[data-pa="阿姨"]');assert g.input_value('[data-pq=me]')=='1';g.click('#g_ok');w();x=G('舊資料橄欖油');assert x['own']==1 and x['qty']=='2',x
    # 截圖一次兩項，都是阿姨要的
    png=base64.b64decode(g.evaluate("()=>{const c=document.createElement('canvas');c.width=c.height=80;return c.toDataURL('image/jpeg')}").split(',')[1]);g.click('#g_add');g.click('[data-pa="阿姨"]');g.set_input_files('#g_sh',{'name':'a.jpg','mimeType':'image/jpeg','buffer':png});g.wait_for_selector('#g_all');g.click('#g_all');w();assert G('休足時間')['wants']==[{'n':'阿姨','q':1}] and G('檸檬餅乾')['forTrip']==T
    go('#/explore/gift/t/'+T);shot('p2');g.click('[data-wo="鄰居"]');w(300);t=g.inner_text('#g_body');assert '一六塔' in t and '休足時間' not in t;g.click('[data-wo="*"]');w(300);t=g.inner_text('#g_body');assert '舊資料橄欖油' in t and '一六塔' not in t;g.click('[data-wo=""]');w(300)
    # 出發前傳清單給對方確認
    g.click('#g_px');g.wait_for_selector('[data-send]');assert '約 NT$' in Z() and '收到錢了' not in Z();sec=g.locator('.pxs section',has_text='阿姨').first;sec.locator('[data-send]').click();w(200);t=g.evaluate('()=>shared.at(-1)');assert '代購清單確認' in t and '蜜柑果凍 ×2　約 NT$147' in t and '小美' not in t and '鄰居' not in t,t;g.evaluate('()=>TH.sheet.close()')
    # 旅途中：離線勾已買，填實際價格
    c.set_offline(True)
    def buy(n,unit=None,twd=None,payer=None,got={}):
        g.locator('.gift',has_text=n).locator('[data-b]').check();g.wait_for_selector('#pb_ok');w(200)
        if unit is not None:g.fill('#pb_u',str(unit))
        if twd:g.fill('#pb_t',str(twd))
        if payer:g.select_option('#pb_p',payer)
        for k,v in got.items():g.locator('.pxr',has_text=k).locator('input').fill(str(v))
        if n=='蜜柑果凍':shot('p3')
        g.click('#pb_ok');w(800)
    buy('蜜柑果凍',333,got={'同事小美':2});buy('一六塔',1200,payer='太太');buy('舊資料橄欖油',1190,twd=505);buy('休足時間',got={'阿姨':0})
    g.locator('.gift',has_text='檸檬餅乾').locator('[data-b]').check();g.wait_for_selector('#pb_ok');g.evaluate('()=>TH.sheet.close()');w(700)
    # 結算：跟這裡另外算的對帳
    up=lambda v:math.ceil(v-1e-6);J=0.21;want={'阿姨':up(333*2*J)+up(505/2),'同事小美':up(333*2*J)+up(1200*J),'鄰居':up(333*J)+up(1200*J)}
    g.click('#g_px');g.wait_for_selector('[data-rv]');s=Z();shot('p4')
    for n,v in want.items():assert f'要收 NT${v}' in g.locator('.pxs section',has=g.locator('h2',has_text=n)).inner_text(),(n,v,s)
    a=g.locator('.pxs section',has=g.locator('h2',has_text='阿姨')).inner_text();assert '沒買到' in a and '還沒填價格' in a,a;m=g.locator('.pxs section',has=g.locator('h2',has_text='同事小美')).inner_text();assert '要 3 個，只買到 2' in m and '太太 收 NT$252' in m and '我 收 NT$140' in m,m
    # 補填價格、收錢、反悔
    g.click('[data-fix]');g.wait_for_selector('#pb_ok');g.fill('#pb_u','500');g.click('#pb_ok');g.wait_for_selector('[data-rv]');assert f'要收 NT${want["阿姨"]+105}' in Z();c.set_offline(False)
    sec=lambda n:g.locator('.pxs section',has=g.locator('h2',has_text=n));sec('鄰居').locator('[data-rv]').click();w(900);assert '收齊了' in sec('鄰居').inner_text();sec('同事小美').locator('[data-send]').click();w(200);t=g.evaluate('()=>shared.at(-1)');assert f'請給我 NT${want["同事小美"]}' in t and '只買到 2 個' in t and '阿姨' not in t,t
    sec('鄰居').locator('[data-un]').click();w(900);assert f'要收 NT${want["鄰居"]}' in sec('鄰居').inner_text();g.evaluate('()=>TH.sheet.close()')
    # 不進旅程分帳
    assert g.evaluate("async t=>(await TH.docs.list('expense',{trip:t})).length",T)==0
    # 只能看的人：看得到，不能改
    g.evaluate("()=>TH.settings.set({role:'viewer'})");go('#/explore');go('#/explore/gift/t/'+T);g.click('#g_px');g.wait_for_selector('[data-send]');assert g.locator('[data-rv],[data-fix],[data-un]').count()==0
    assert not errs,errs;print('代購模擬 通過，要收：',want)
