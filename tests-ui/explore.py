# 探索：類型、停留、篩選、分批顯示、存在手機：python3 tests-ui/explore.py [景點庫.json 截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys,json
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
OUT=sys.argv[2] if len(sys.argv)>2 else None
C=['寺社','城跡・歷史','博物館・美術館','公園・庭園','自然','市場・購物']
L=json.load(open(sys.argv[1])) if len(sys.argv)>1 else {'areas':[{'area':'金澤','total':120},{'area':'札幌','total':1}],'places':[dict(id='Q%d'%i,name='景點%d'%i,ja='',cat=C[i%6],adm='金澤市',area='金澤',lat=36.5,lng=136.6,pop=40-i//4,desc='說明',img='',wiki='',status='未看') for i in range(120)]+[dict(id='S1',name='鐘樓',cat='寺社',area='札幌',pop=9,status='未看')]}
MOCK="""async L=>{await TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN'});window.calls=[];const real=TH.api;TH.api=async(a,x)=>{calls.push(a);if(!/^places/.test(a))return real(a,x);await new Promise(r=>setTimeout(r,1500));if(a==='places.areas')return {areas:L.areas};if(a==='places.list')return {places:JSON.parse(JSON.stringify(L.places.filter(p=>p.area===x.area)))};if(a==='places.mark'){if(window.bad)throw new Error('測試失敗');return {}}return {}};
await TH.docs.save('place',{name:'拉麵一番',type:'餐廳',city:'金澤市',tags:['拉麵','要排隊'],status:'已確認'});await TH.docs.save('place',{name:'21世紀美術館',type:'景點',city:'金澤市',tags:[],status:'已確認',dwell:{min:90,max:150,text:'1.5-2.5 hr',v:2}})}"""
A0=L['areas'][0]['area'];N=len([p for p in L['places'] if p['area']==A0])
with sync_playwright() as p:
    br=p.chromium.launch();c=br.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW');g=c.new_page();g.set_default_timeout(8000);g.on('pageerror',lambda e:errs.append(str(e)))
    c.route('**/commons.wikimedia.org/**',lambda r:r.abort());pic=lambda n:OUT and g.screenshot(path=OUT+'/'+n+'.png')
    g.goto('http://127.0.0.1:8765/');g.evaluate(MOCK,L);go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(500))
    go('#/explore');t=g.inner_text('#view');assert '停留 2 小時' in t and '室內' in t and '2 個收藏' in t,t;pic('x1-mine');g.fill('#x_q','拉麵');g.wait_for_timeout(500);assert '1 個收藏' in g.inner_text('#x_n') and g.evaluate("document.activeElement.id")=='x_q';g.fill('#x_q','')
    g.click('[data-mode=lib]');g.wait_for_selector('#l_no',state='attached',timeout=9000);g.wait_for_selector('#x_l .pcd',timeout=9000);assert f'{N} 個' in g.inner_text('#x_n'),g.inner_text('#x_n');n=g.locator('#x_l .pcd').count();assert n<=60,n;pic('x2-lib');assert '建議' in g.inner_text('#x_l .pcd >> nth=0')
    for _ in range(30): g.mouse.wheel(0,6000);g.wait_for_timeout(60)
    assert g.locator('#x_l .pcd').count()==N;g.evaluate("scrollTo(0,0)")
    g.click('#x_f');g.wait_for_timeout(300);pic('x3-filter');g.click('[data-k=big][data-v="文化建築"]');g.click('[data-k=stay][data-v=m]');pic('x4-filter');k=int(g.inner_text('#f_ok').split()[1]);g.click('#f_ok');g.wait_for_timeout(400);assert g.inner_text('#x_n').startswith(f'{k} 個') and 0<k<N;assert g.inner_text('#x_f b')=='2';pic('x5-result')
    # 想去：馬上變，只重畫這張；失敗會變回來
    f=g.locator('#x_l .pcd').first;g.evaluate("document.querySelectorAll('#x_l .pcd')[1]._same=1");f.locator('[data-want]').click();assert g.locator('#x_l .pcd').first.locator('[data-want]').get_attribute('aria-pressed')=='true';assert g.evaluate("document.querySelectorAll('#x_l .pcd')[1]._same")==1;g.wait_for_timeout(2200)
    assert g.evaluate("async()=>(await TH.docs.list('place')).length")==3;g.evaluate("()=>{window.bad=1}");g.locator('#x_l [data-no]').nth(1).click();g.wait_for_timeout(1900);assert g.locator('#x_l [data-no]').nth(1).get_attribute('aria-pressed')=='false'
    # 重新打開 App：不用等網路
    g.reload();g.evaluate(MOCK,L);t0=time.time();go('#/explore');g.click('[data-mode=lib]');g.wait_for_selector('#x_l .pcd');dt=time.time()-t0;print('再次打開 %.1f 秒'%dt);assert dt<1.4 and not g.evaluate("calls.filter(a=>/^places.(areas|list)/.test(a)).length");assert g.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not errs,errs;print('探索通過')
