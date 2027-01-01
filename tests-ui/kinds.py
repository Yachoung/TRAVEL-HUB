# 景點庫上方的種類、從 Google 地圖加店家、每段查乘換案內：python3 tests-ui/kinds.py [截圖資料夾] [行程檔.json 旅程編號]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys,json
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None;errs=[]
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
V=[('垂死獅子像','城・史蹟',20),('卡貝爾橋','建築・街景',40),('瑞士交通博物館','美術館・博物館',18),('霍夫教堂','神社・寺',12),('耶穌會教堂','神社・寺',9),('琵拉圖斯山','山岳・展望',35),('瑞吉山','山岳・展望',30),('冰川公園','自然・公園',8),('羅森加特美術館','美術館・博物館',7)]
L={'areas':[{'area':'琉森','total':9},{'area':'金澤','total':1}],'places':[dict(id='Q%d'%i,name=n,ja='',cat=c,adm='琉森',area='琉森',lat=47.05+i*.001,lng=8.31,pop=p,desc='',img='',wiki='',status='未看') for i,(n,c,p) in enumerate(V)]+[dict(id='K1',name='尾山神社',cat='寺社',area='金澤',lat=36.56,lng=136.65,pop=9,status='未看')]}
G=lambda i,n,t,pt,k,r,c,a:dict(gid='G%d'%i,name=n,gname=n,type=t,pt=pt,kind=k,rating=r,count=c,lat=47.051,lng=8.305,status='OPERATIONAL',addr=a,country='瑞士',city='琉森',area='')
E1=[G(1,'（示意）老城餐廳','瑞士餐廳','swiss_restaurant','餐廳',4.5,1843,'Altstadt 1, Luzern'),G(2,'（示意）湖畔義大利餐廳','義大利餐廳','italian_restaurant','餐廳',4.3,902,'Seestrasse 2, Luzern'),G(3,'（示意）博物館','博物館','museum','景點',4.8,99,'x')];S1=[G(5,'（示意）百貨公司','百貨公司','department_store','百貨',4.2,1200,'Bahnhof 3, Luzern')]
MOCK="""async ([L,E1,S1])=>{await TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN'});window.calls=[];const real=TH.api;TH.api=async(a,x)=>{if(!/^places/.test(a))return real(a,x);calls.push([a,x]);await new Promise(r=>setTimeout(r,250));if(a==='places.areas')return {areas:L.areas};if(a==='places.list')return {places:JSON.parse(JSON.stringify(L.places.filter(p=>p.area===x.area)))};if(a==='places.find'){if(window.bad)throw new Error('這個月的次數用完了');return {places:/購物/.test(x.q)?S1:E1}}if(a==='places.link')return /list/.test(x.url)?Promise.reject(new Error('這是一整份清單的連結')):{name:'老城餐廳',places:E1.slice(0,1)};if(a==='places.hot')return {places:[]};return {}}}"""
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');c.route('**/tiles.openfreemap.org/**',lambda r:r.abort());g=c.new_page();g.set_default_timeout(7000);g.on('pageerror',lambda e:errs.append(str(e)));w=g.wait_for_timeout;pic=lambda n,f=False:OUT and g.screenshot(path=OUT+'/'+n+'.png',full_page=f)
    g.goto('http://127.0.0.1:8765/');g.evaluate(MOCK,[L,E1,S1]);go=lambda h:(g.evaluate("h=>TH.go(h)",h),w(700));cnt=lambda:g.evaluate("async()=>(await TH.docs.list('place')).map(x=>x.data)")
    go('#/explore');g.click('[data-mode=lib]');g.wait_for_selector('#x_l .pcd');w(500);t=g.inner_text('#l_kd');assert all(x in t for x in ['全部','教堂・寺廟','景觀','博物館','餐廳','咖啡廳','購物','古蹟・街景']),t;assert '溫泉' not in t;pic('k1-lib')
    g.click('[data-kd=temple]');w(200);assert g.inner_text('#x_n').startswith('2 個') and '霍夫教堂' in g.inner_text('#x_l') and '獅子' not in g.inner_text('#x_l');pic('k2-temple')
    # 餐廳：到 Google 地圖找這一區；不是餐廳的不列；想去會存成餐廳
    g.click('[data-kd=eat]');w(60);assert '到 Google 地圖找' in g.inner_text('#x_n');w(700);t=g.inner_text('#x_l');assert '老城餐廳' in t and '博物館' not in t and '4.5' in t,t;q=g.evaluate("calls.filter(x=>x[0]==='places.find')[0][1]");assert q['q']=='琉森 餐廳' and abs(q['lat']-47.054)<.01,q;pic('k3-eat')
    g.locator('#x_l [data-want]').first.click();w(600);x=[d for d in cnt() if d['gid']=='G1'];assert len(x)==1 and x[0]['type']=='餐廳' and x[0]['country']=='瑞士' and x[0]['city']=='琉森',x
    n=g.evaluate("calls.length");g.click('[data-kd=""]');w(200);assert g.inner_text('#x_n').startswith('9 個');g.click('[data-kd=eat]');w(300);assert g.evaluate("calls.length")==n and g.locator('#x_l [data-want][aria-pressed=true]').count()==1
    g.evaluate("()=>{window.bad=1}");g.click('[data-kd=cafe]');w(600);assert '沒有符合' in g.inner_text('#x_l');g.evaluate("()=>{window.bad=0}");g.click('[data-kd=shop]');w(600);assert '百貨公司' in g.inner_text('#x_l')
    # 換地區：種類清掉；日本叫寺廟
    g.evaluate("scrollTo(0,0)");g.click('[data-ct="1"]');w(700);g.wait_for_selector('#x_l .pcd');t=g.inner_text('#l_kd');assert '教堂' not in t and '寺廟' in t and '尾山神社' in g.inner_text('#x_l');g.click('[data-ct="2"]');w(600)
    w(3600)
    # 從 Google 地圖加：打店名、貼連結、貼清單、貼別的網站
    g.click('#l_add');w(300);pic('k4-add0');g.fill('#ga_q','老城');g.click('#ga_f button');w(600);t=g.inner_text('#ga_l');assert '已收藏' in t and '湖畔義大利餐廳' in t,t;pic('k4-add');g.locator('#ga_l [data-k]').first.click();w(500);assert len(cnt())==2;pic('k5-added')
    g.fill('#ga_q','老城餐廳 https://maps.app.goo.gl/abc');g.click('#ga_f button');w(600);assert g.evaluate("calls[calls.length-1]")==['places.link',{'url':'https://maps.app.goo.gl/abc'}];assert '老城餐廳' in g.inner_text('#ga_l')
    g.fill('#ga_q','https://maps.app.goo.gl/list https://example.com/a');g.click('#ga_f button');w(800);t=g.inner_text('#ga_l');assert '整份清單' in t and '不是 Google 地圖' in t,t;g.keyboard.press('Escape');g.evaluate("TH.sheet.close()");w(600)
    g.click('[data-mode=mine]');w(600);assert g.locator('#x_gad').count()==1;pic('k6-mine')
    # 每一段查乘換案內：帶站名、日期、抵達時間；只搭電車就不列公車
    T=g.evaluate("""async()=>{const t=await TH.docs.save('trip',{name:'四國測試',country:'日本',city:'松山',start:'2027-04-03',end:'2027-04-05',stage:'plan',plan:{base:{name:'甲飯店',ja:'甲ホテル',lat:33.838,lng:132.761}}});for(const [i,n,ja,a,b,h] of [[1,'松山城','松山城',33.846,132.766,'09:00'],[2,'內子老街','内子',33.556,132.653,'13:20']])await TH.docs.save('stop',{day:2,order:i,name:n,ja,cat:'城・史蹟',lat:a,lng:b,stay:60,arrive:h,geoLevel:'精準',go:i===2?'rail':''},{trip:t.id});return t.id}""")
    go('#/plan/'+T+'/2');g.locator('[data-ride]').nth(1).click();w(300);pic('k7-leg');g.click('#rl_y');w(900);h=g.get_attribute('#r_g a','href');pic('k8-yahoo');assert 'to=%E5%86%85%E5%AD%90' in h and 'y=2027&m=04&d=04&hh=13&m1=2&m2=0&type=4' in h and 'lb=0' in h,h
    assert g.evaluate("document.body.scrollWidth<=innerWidth+1")
    assert not errs,errs;print('種類、從 Google 地圖加、查乘換案內通過')
