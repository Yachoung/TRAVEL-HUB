# 沒網路按導航：先問，取消就留在 App；有網路不問。python3 tests-ui/navoff.py
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':390,'height':844},service_workers='block',locale='zh-TW');c.route('**/www.google.com/**',lambda r:r.fulfill(body='ok'));g=c.new_page();g.goto('http://127.0.0.1:8765/');msgs=[];yes=[False]
    g.on('dialog',lambda d:(msgs.append(d.message),d.accept() if yes[0] else d.dismiss()))
    T=g.evaluate("async()=>{const b=await TH.docs.save('trip',{name:'測試',country:'日本',start:'2027-04-03',end:'2027-04-04',stage:'plan'});await TH.docs.save('stop',{day:1,order:1,name:'清水寺',lat:34.9949,lng:135.785},{trip:b.id});return b.id}")
    g.evaluate("T=>TH.go('#/plan/'+T+'/1')",T);g.wait_for_timeout(1200);g.evaluate("()=>{const x=document.createElement('a');x.target='_blank';x.id='tnav';x.href=TH.dd.nav({lat:34.9949,lng:135.785});x.textContent='導航';document.getElementById('view').appendChild(x)}");a=g.locator('a[href*="google.com/maps/dir"]').first;assert a.count(),'行程頁沒有導航'
    vis=lambda:a.evaluate("e=>e.click()");vis();g.wait_for_timeout(500);assert not msgs and len(c.pages)==2
    g.evaluate("()=>Object.defineProperty(navigator,'onLine',{get:()=>false})");vis();g.wait_for_timeout(500);assert len(msgs)==1 and '沒有網路' in msgs[0] and len(c.pages)==2
    yes[0]=True;vis();g.wait_for_timeout(500);assert len(msgs)==2 and len(c.pages)==3;print('離線導航提醒通過')
