# 行程卡筆記：寫、改、刪、復原、別人的、離線、卡片移除後還在、只能看的人。python3 tests-ui/notes.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
SEED="""async()=>{await TH.settings.set({myName:'我',backendUrl:location.origin+'/exec',token:'OWN'});const S=TH.docs.save.bind(TH.docs),iso=n=>new Date(Date.now()+n*864e5+8*36e5).toISOString().slice(0,10),t=await S('trip',{name:'四國（示範）',country:'日本',city:'高松',start:iso(0),end:iso(2),stage:'plan',plan:{}});const X=(o,n,la,x)=>S('stop',{name:n,cat:'餐廳',day:1,order:o,stay:60,lat:la,lng:134.05,geoLevel:'精準',...x},{trip:t.id});
const a=await X(1,'めりけんや 烏龍麵',34.35,{arrive:'12:45',note:'高松站旁，吃完直接搭車'}),b=await X(2,'栗林公園',34.33,{cat:'自然・公園'});return [t.id,a.id,b.id]}"""
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    w=lambda t=500:g.wait_for_timeout(t);go=lambda h:(g.evaluate("h=>TH.go(h)",h),w(800));V=lambda:g.inner_text('#view');Z=lambda:g.inner_text('#sheet');L=lambda:g.evaluate("async t=>(await TH.docs.list('note',{trip:t,asc:true})).map(x=>x.data)",T)
    def shot(n):
        w(300);assert g.evaluate("()=>document.documentElement.scrollWidth")<=391,n
        if O:g.screenshot(path=f'{O}/{n}.png')
    g.goto('http://127.0.0.1:8765/');T,A,B=g.evaluate(SEED);assert not g.evaluate('()=>!!TH.notes')
    go(f'#/plan/{T}/1');g.click(f'[data-open="{A}"]');w();g.click(f'[data-nn="{A}"]');g.wait_for_selector('#nt_t');g.click('#nt_ok');assert L()==[]
    g.fill('#nt_t','加蔥免費，先拿托盤排隊\n<b>靠窗</b>的位子要早點去');shot('n1');g.click('#nt_ok');w(900);t=V();assert '先拿托盤排隊' in t and '<b>靠窗</b>' in t and '我，' in t and '1 則筆記' in t,t[:600];x=L()[0];assert x['target']==A and x['by']=='我' and x['name'].startswith('めりけんや')
    # 家人的另一則、真的有同步到後端
    g.evaluate("([t,a])=>TH.docs.save('note',{target:a,name:'めりけんや 烏龍麵',text:'我想吃生蛋烏龍麵',by:'太太',at:Date.now()},{trip:t})",[T,A]);g.evaluate('()=>TH.sync.run()');w(800);assert g.evaluate("async()=>(await TH.docs.dirty()).length")==0,g.inner_text('#net');g.evaluate('()=>TH.render()');w(700);assert '2 則筆記' in V() and '太太' in V();g.evaluate(f"()=>document.getElementById('c_{A}').scrollIntoView()");g.evaluate('()=>scrollBy(0,-90)');shot('n2')
    # 改、刪、復原（離線也可以）
    c.set_offline(True);g.locator('.ntr',has_text='托盤').click();g.wait_for_selector('#nt_x');g.fill('#nt_t','加蔥免費');g.click('#nt_ok');w(900);assert '加蔥免費' in V() and '托盤' not in V();g.locator('.ntr',has_text='生蛋').click();g.click('#nt_x');w(900);assert '生蛋' not in V();g.click('#undo [data-b=undo]');w(900);assert '生蛋' in V();c.set_offline(False)
    # 改原本的說明
    g.click(f'[data-nn="{A}"]');g.wait_for_selector('#nt_t');g.click('.ntx summary');g.fill('#nt_d','高松站旁，走路 1 分鐘');g.click('#nt_dk');w(900);assert '走路 1 分鐘' in V()
    # 今天頁也有；整趟的筆記；全部列表
    go('#/today/'+T);assert '2 則筆記' in V();g.click(f'[data-open="{A}"]');w();assert '生蛋' in V() and g.locator(f'[data-nn="{A}"]').count()==1;g.wait_for_selector('#kb [data-k="notes"]');g.click('#kb [data-k="notes"]');g.wait_for_selector('#nt_n');assert 'Day 1' in Z() and '生蛋' in Z();g.click('#nt_n');g.fill('#nt_t','媽媽負責帶藥');g.click('#nt_ok');w(1200);assert '整趟' in Z() and '媽媽負責帶藥' in Z();shot('n3');g.evaluate('()=>TH.sheet.close()')
    # 卡片移除：筆記還在
    g.evaluate("a=>TH.docs.remove(a)",A);go(f'#/plan/{T}/1');assert '這趟的筆記 3' in V();g.click('[data-allnt]');g.wait_for_selector('.ntr');assert '已經移除的地方' in Z() and 'めりけんや' in Z();g.evaluate('()=>TH.sheet.close()')
    # 重排後同名的新卡：筆記接回去，不重複
    N=g.evaluate("async t=>(await TH.docs.save('stop',{name:'めりけんや 烏龍麵',cat:'餐廳',day:1,order:5,stay:60,lat:34.35,lng:134.05},{trip:t})).id",T);go(f'#/plan/{T}/1');assert '2 則筆記' in V();g.click('[data-allnt]');g.wait_for_selector('.ntr');assert '已經移除的地方' not in Z() and Z().count('加蔥免費')==1;g.evaluate('()=>TH.sheet.close()')
    # 只能看的人
    g.evaluate("([t,b])=>TH.docs.save('note',{target:b,name:'栗林公園',text:'東門進去',by:'我',at:Date.now()},{trip:t})",[T,B]);g.evaluate("()=>TH.settings.set({role:'viewer'})");go('#/trips');go(f'#/plan/{T}/1');g.click(f'[data-open="{B}"]');w();assert '東門進去' in V() and g.locator('#view [data-nn],#view button.ntr').count()==0,V()[:300]
    assert not errs,errs;print('筆記 通過')
