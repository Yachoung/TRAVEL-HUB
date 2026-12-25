# 同一個人加另一台裝置：python3 tests-ui/device.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
with sync_playwright() as p:
    g=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW').new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)));g.goto('http://127.0.0.1:8765/')
    g.evaluate("""async()=>{await TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN'});const real=TH.api;TH.api=async(a,x)=>{if(a==='invite.create'){window._inv=x;return {code:'ABC234',exp:Date.now()+6048e5,role:x.role}}return real(a,x)};Object.defineProperty(navigator,'share',{value:async(o)=>{window._msg=o.text}});window._a=(await TH.docs.save('person',{name:'小安',role:'editor',joinedAt:1},{trip:null})).id;await TH.docs.save('person',{name:'小新',role:'editor'},{trip:null});TH.go('#/me/people')}""");g.wait_for_timeout(700)
    assert g.locator('[data-inv]').all_inner_texts().count('加另一台裝置')==1
    if OUT: g.screenshot(path=OUT+'/d1.png')
    g.get_by_text('加另一台裝置').click();g.wait_for_timeout(300);t=g.inner_text('#sheet');assert '幫 小安 加另一台裝置' in t and '不會被登出' in t,t;g.click('#i_go');g.wait_for_selector('#i_share');g.wait_for_timeout(200)
    if OUT: g.screenshot(path=OUT+'/d2.png')
    assert g.evaluate("()=>_inv.member===_a&&_inv.role==='editor'");g.click('#i_share');m=g.evaluate('()=>_msg');assert '另一台裝置' in m and 'ABC234' in m,m
    g.click('.sheet-x');g.locator('[data-inv]',has_text='邀請').click();g.wait_for_timeout(300);t=g.inner_text('#sheet');assert '邀請 小新' in t and '不會被登出' not in t;assert not errs,errs;print('加裝置通過')
