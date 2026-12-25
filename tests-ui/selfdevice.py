# 自己加另一台裝置，接真的假後端走一次：python3 tests-ui/selfdevice.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[];U='http://127.0.0.1:8765/'
with sync_playwright() as p:
    b=p.chromium.launch()
    def page(w=390,h=844):
        g=b.new_context(viewport={'width':w,'height':h},device_scale_factor=2,service_workers='block',locale='zh-TW').new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)));g.goto(U);return g
    g=page();g.evaluate("async()=>{await TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'小明'});await TH.docs.save('trip',{name:'測試旅程',start:'2027-01-01',end:'2027-01-03'},{trip:null});TH.go('#/me')}");g.wait_for_timeout(800)
    if OUT: g.locator('#s_dev').scroll_into_view_if_needed();g.screenshot(path=OUT+'/s1.png')
    g.click('#s_dev');g.click('#sd_go');g.wait_for_selector('#sd_share');g.wait_for_timeout(200);code=g.evaluate("()=>/[A-Z2-9]{6}/.exec(document.querySelector('#sd_out').innerText)[0]")
    if OUT: g.screenshot(path=OUT+'/s2.png')
    t=page(820,1180);t.evaluate("c=>{TH.HOME_BACKEND=location.origin+'/exec';TH.go('#/join/'+c)}",code);t.wait_for_selector('#j_go');x=t.inner_text('#view');assert '歡迎，小明' in x,x
    if OUT: t.screenshot(path=OUT+'/s3.png')
    st=t.evaluate("()=>TH.settings.all()");assert st['role']=='editor' and st['token']!='OWN' and st['personId']==g.evaluate("async()=>(await TH.people.me()).id"),st
    t.click('#j_go');t.wait_for_timeout(600);assert '測試旅程' in t.inner_text('#view')
    t.evaluate("TH.go('#/me')");t.wait_for_selector('#s_dev');assert t.locator('#s_people').count()==0;t.click('#s_dev');assert '管理員密碼' not in t.inner_text('#sheet');t.click('#sd_go');t.wait_for_selector('#sd_share')
    assert not errs,errs;print('自己加裝置通過')
