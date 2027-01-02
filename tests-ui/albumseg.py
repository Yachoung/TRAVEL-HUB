# 相簿分國外、國內：切換、記住上次選的、只有一種就不分。python3 tests-ui/albumseg.py
from playwright.sync_api import sync_playwright
import subprocess,os,atexit,time
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O='/tmp/shots/albumseg/';os.makedirs(O,exist_ok=True)
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
L=[('2026 京阪紅葉旅','2026-12-05','2026-12-13','京都・大阪'),('2026 澎湖','2026-10-02','2026-10-04','澎湖縣馬公市・澎湖縣西嶼鄉'),('2026 奧地利・德國・捷克','2026-02-16','2026-03-01','Salzburg・Vienna・Praha'),('2026 日月潭','2026-05-01','2026-05-02','南投縣魚池鄉'),('2024 東京','2024-06-19','2024-06-23','東京・埼玉'),('2016 杉林溪','2016-08-01','2016-08-02','')]
errs=[]
with sync_playwright() as p:
    g=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW').new_page();g.on('pageerror',lambda e:errs.append(str(e)));g.goto('http://127.0.0.1:8765/')
    mock="""async L=>{await TH.settings.set({backendUrl:'http://127.0.0.1:8765/x'});const f=TH.api;window._L=L;TH.api=async(a,x)=>a==='album.trips'?{trips:window._L.map((t,i)=>({folder:'F'+i,name:t[0],start:t[1],end:t[2],photos:99,covers:[],place:t[3]}))}:a==='up.mine'?{}:f(a,x)}"""
    g.evaluate(mock,L);go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(700));N=lambda:g.eval_on_selector_all('.cover b','e=>e.map(x=>x.textContent)')
    go('#/album');assert N()==['2026 京阪紅葉旅','2026 奧地利・德國・捷克','2024 東京'],N();assert '3 本' in g.inner_text('.al-seg');g.screenshot(path=O+'out.png')
    g.click('[data-seg=home]');g.wait_for_timeout(300);assert N()==['2026 澎湖','2026 日月潭','2016 杉林溪'],N();g.screenshot(path=O+'home.png')
    go('#/trips');go('#/album');assert N()[0]=='2026 澎湖';g.reload();g.wait_for_timeout(700);g.evaluate(mock,L);go('#/trips');go('#/album');assert N()[0]=='2026 澎湖'
    g.evaluate("()=>{window._L=window._L.filter(t=>/京阪|東京/.test(t[0]))}");go('#/trips');go('#/album');g.wait_for_timeout(300);assert not g.locator('.al-seg').count() and len(N())==2
assert not errs,errs;print('相簿分區通過')
