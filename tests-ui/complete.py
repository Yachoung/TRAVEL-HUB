# 由程式補滿整趟：python3 tests-ui/complete.py [行程.json 景點庫.json 截圖資料夾]（假後端，不連 Google；沒給檔案就用內建的小行程）
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,json,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
if len(sys.argv)>2: docs=json.load(open(sys.argv[1]));lib=json.load(open(sys.argv[2]));OUT=sys.argv[3]
else:
    N=[('大公園',0,0,'公園・庭園'),('高塔',.002,.003,'景點・設施'),('神宮',-.005,-.04,'寺社'),('遠山',.02,-.16,'自然'),('古館',-.01,.14,'博物館・美術館'),('冬季祭',0,.001,'景點・設施')]
    docs=[dict(id='trp_T',kind='trip',trip=None,v=1,updated=1,deleted=False,schema=1,data=dict(name='測試',country='日本',city='札幌',start='2027-04-03',end='2027-04-06',stage='plan',plan=dict(areas=['札幌'],base=dict(name='暫定',lat=43.06,lng=141.35,guess=True))))]+[dict(id='stp_%d'%i,kind='stop',trip='trp_T',v=1,updated=1,deleted=False,schema=1,data=dict(name=n,cat=c,lat=43.06+a,lng=141.35+b,stay=60,day=i%3+1,order=i,wd='Q%d'%i)) for i,(n,a,b,c) in enumerate(N)]
    lib=[dict(id='Q%d'%i,name=n,cat=c,area='札幌',lat=43.06+a,lng=141.35+b,pop=30-i,status='') for i,(n,a,b,c) in enumerate(N[:3])]+[dict(id='Q99',name='名湖',cat='自然',area='札幌',lat=43.09,lng=141.36,pop=20,status='')];OUT=None
MOCK="""async([docs,lib])=>{await TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN'});for(const d of docs)await TH.docs.putLocal(d);const real=TH.api;window.calls=[];const all=[0,1,2,3,4,5,6].map(d=>({d,o:'07:00',c:'22:00'}));const g={};
const P=(n,x,dy,pt,r,c)=>{const p={gid:n+(+x.lat).toFixed(3)+(+x.lng).toFixed(3),name:n,rating:r,count:c,type:pt,pt,lat:+x.lat+dy,lng:+x.lng+.001,periods:all,status:'OPERATIONAL'};g[p.gid]=p;return p};
TH.api=async(a,x)=>{calls.push(a);if(a==='places.list')return {places:lib};if(a==='places.matchGoogle')return {gid:'G'+x.q};if(a==='places.google')return g[x.gid]||{name:x.gid,rating:4.1,count:300,periods:all,lat:null};
if(a==='places.nearby'){if(x.types.includes('tourist_attraction'))return {places:[P('（示意）人氣展望台',{lat:x.lat+.02,lng:x.lng},0,'景點',4.4,9000)]};return x.types.includes('bakery')?{places:[P('（示意）麵包店',x,.001,'bakery',4,200),P('（示意）連鎖咖啡',x,.002,'cafe',3.6,500)]}:{places:[...'甲乙丙丁戊己庚辛'.split('').map((n,i)=>P('（示意）餐廳'+n,x,.001*(i%4+1),'restaurant',4.6-i*.05,800))]}}
if(a==='places.around')return {eat:[...[1,2,3,4,5,6].map(i=>P('（示意）咖啡店'+i,x,.001*i,'cafe',4.4-i*.05,200))],shop:[...[1,2,3,4,5,6,7,8,9].map(i=>P('（示意）選物店'+i,x,.001*i,'gift_shop',4.4-i*.05,200))]};if(a==='places.local')return {places:[]};if(a==='places.guide')return {guides:{}};return real(a,x)}}"""
T=[d for d in docs if d['kind']=='trip'][0]['id']
with sync_playwright() as p:
    br=p.chromium.launch();c=br.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(8000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    g.goto('http://127.0.0.1:8765/');g.evaluate(MOCK,[docs,lib]);go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(900))
    ST="async T=>(await TH.docs.list('stop',{trip:T})).map(s=>[s.id,s.data.day,s.data.order,s.data.name,s.data.meal||'',s.data.arrive||'',!!s.data.auto]).sort((a,b)=>a[1]-b[1]||a[2]-b[2])"
    pic=lambda n,full=False:OUT and g.screenshot(path=OUT+'/'+n+'.png',full_page=full)
    before=g.evaluate(ST,T);go('#/plan/'+T+'/1');pic('0-board');g.click('#auto_go');g.wait_for_timeout(2500);g.wait_for_selector('#au_ok:not([disabled])');pic('1-preview',True);t=g.inner_text('#auto')
    assert g.evaluate(ST,T)==before,'預覽不能改資料'
    assert '還沒訂住宿' in t and '沒有排進去' in t and '這裡的熱門景點，你還沒選' in t and '早餐' in t,t[:600]
    assert g.evaluate("document.documentElement.scrollWidth<=innerWidth"),'畫面太寬'
    g.locator('[data-rec]').first.click();g.wait_for_timeout(300);assert '已加入' in g.inner_text('#auto')
    # 改回來時間會倒推出門時間；關掉午餐
    s0=g.input_value('[data-ts="2"]');e0=g.input_value('[data-te="2"]');h=lambda x:int(x[:2])*60+int(x[3:]);v='%02d:%02d'%divmod(h(e0)+60,60);g.fill('[data-te="2"]',v);g.locator('h1.serif').first.click();g.wait_for_timeout(300);s1=g.input_value('[data-ts="2"]');assert h(s1)>h(s0),(s0,s1)
    g.click('[data-meal="午餐"][data-d="2"]');g.wait_for_timeout(300);assert g.get_attribute('[data-meal="午餐"][data-d="2"]','aria-pressed')=='false'
    g.click('#au_ok');g.wait_for_selector('.dtabs',timeout=60000);g.wait_for_timeout(800);go('#/plan/'+T+'/2');a=g.evaluate(ST,T);pic('2-after',True)
    if OUT: print('\n'.join(' '.join(map(str,x[1:])) for x in a))
    d2=[x for x in a if x[1]==2];assert not any(x[4]=='午餐' for x in d2) and any(x[4]=='早餐' for x in d2) and any(x[4]=='晚餐' for x in d2),d2
    assert any('餐廳甲' in x[3] or '餐廳乙' in x[3] for x in a),a;assert '沒排午餐' not in g.inner_text('#view')
    assert any('咖啡店' in x[3] for x in a) and any('選物店' in x[3] for x in a),a
    # 刪掉晚餐：不再提醒，再補一次也不會回來
    k=[x for x in d2 if x[4]=='晚餐'][0][0];g.locator('[data-open="'+k+'"]').click();g.wait_for_timeout(300);g.select_option('[data-mv="'+k+'"]','0');g.wait_for_timeout(600);assert '沒排晚餐' not in g.inner_text('#view')
    go('#/plan/'+T+'/auto');g.wait_for_selector('#au_ok:not([disabled])');assert g.get_attribute('[data-meal="晚餐"][data-d="2"]','aria-pressed')=='false'
    # 改出門時間，後面跟著推
    go('#/plan/'+T+'/2');s=g.inner_text('#tms');g.click('#tms');g.wait_for_timeout(300);g.click('[data-q="60"]');g.wait_for_timeout(200);pic('3-times');g.click('#t_ok');g.wait_for_timeout(700);assert g.inner_text('#tms')!=s
    g.click('#auto_undo');g.wait_for_timeout(900);b=g.evaluate(ST,T);assert sorted(b)==sorted(before),[x for x in b if x not in before]
    assert not errs,errs;print('補滿整趟通過')
