"""舊頁面畫得慢，不可以蓋掉剛點進去的新頁面"""
from playwright.sync_api import sync_playwright
import subprocess,time,atexit,os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..');sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=-3,stderr=-3,cwd=R);atexit.register(sv.kill);time.sleep(1)
with sync_playwright() as p:
    b=p.chromium.launch();g=b.new_context(service_workers='block').new_page();g.goto('http://127.0.0.1:8765/');g.wait_for_timeout(500)
    g.evaluate("()=>{const w=t=>new Promise(r=>setTimeout(r,t));TH.modules.push({id:'slow',title:'慢',render:async v=>{await w(600);v.innerHTML='慢頁'}},{id:'fast',title:'快',render:async v=>{await w(50);v.innerHTML='快頁'}})}")
    g.evaluate("()=>{location.hash='#/slow'}");g.wait_for_timeout(100);g.evaluate("()=>{location.hash='#/fast'}");g.wait_for_timeout(1200)
    assert g.inner_text('#view')=='快頁' and g.inner_text('#title')=='快',g.inner_text('#view');print('換頁不會被舊頁面蓋掉');b.close()
