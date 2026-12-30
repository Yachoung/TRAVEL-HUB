# 只能看的媽媽用邀請碼加入：不會「同步失敗」，管理員名單馬上看得到她。python3 tests-ui/viewerjoin.py
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);U='http://127.0.0.1:8765/'
with sync_playwright() as p:
    b=p.chromium.launch()
    def phone():
        c=b.new_context(viewport={'width':390,'height':844},service_workers='block',locale='zh-TW');g=c.new_page();g.set_default_timeout(8000);g.errs=[];g.on('pageerror',lambda e:g.errs.append(str(e)));g.goto(U);g.evaluate("TH.HOME_BACKEND='"+U+"exec'");return g
    me=phone();me.evaluate("TH.settings.set({backendUrl:'"+U+"exec',token:'OWN',myName:'粗勇'})");me.evaluate("TH.sync.run()")
    me.evaluate("TH.go('#/me/people')");me.click('#pp_add');me.fill('#pp_n','媽媽');me.select_option('#pp_r','viewer');me.click('#pp_ok');me.wait_for_selector('#i_go')
    assert '媽媽' in me.inner_text('#view'),me.inner_text('#view')
    me.click('#i_go');me.wait_for_function("/join\\/[A-Z0-9]{6}|[A-Z0-9]{6}/.test(document.querySelector('#i_out').textContent)");code=me.evaluate("TH.api('invite.list',{}).then(r=>r.list.pop().code)")
    mom=phone();mom.evaluate("c=>TH.go('#/join/'+c)",code);mom.wait_for_selector('#j_go');mom.wait_for_timeout(3500)
    r=mom.evaluate("TH.sync.run()");t=mom.inner_text('#net');assert t=='已同步' and not r.get('failed'),(t,r)
    me.click('.sheet-x');me.evaluate("TH.sync.run()");me.evaluate("TH.go('#/me')");me.wait_for_timeout(300);me.evaluate("TH.go('#/me/people')");me.wait_for_timeout(600);t=me.inner_text('#view');assert '只能看・✅ 已加入' in t,t
    # 照片裡已經取名「庭庭媽」：邀請同名的人，她加入後馬上看得到有她的相簿，沒有她的看不到
    if os.environ.get('FAMILY'):
        me.evaluate("TH.api('album.faceName',{nas:1,folder:'2019 東京',gid:'g2',name:'庭庭媽'})");me.wait_for_timeout(300)
        me.click('#pp_add');me.fill('#pp_n','庭庭媽');me.select_option('#pp_r','viewer');me.click('#pp_ok');me.wait_for_selector('#i_go');me.click('#i_go');me.wait_for_timeout(1200)
        c2=me.evaluate("TH.api('invite.list',{}).then(r=>r.list.find(x=>x.name==='庭庭媽').code)");tm=phone();tm.evaluate("c=>TH.go('#/join/'+c)",c2);tm.wait_for_selector('#j_go');tm.wait_for_timeout(3000)
        tm.evaluate("TH.go('#/album')");tm.wait_for_timeout(1200);n=tm.locator('[data-f]').count();al=me.evaluate("TH.api('album.trips',{nas:1}).then(r=>r.trips.length)");assert n>0,(n,al);assert tm.inner_text('#net')=='已同步';print('庭庭媽看得到',n,'本，全部',al,'本');assert not tm.errs,tm.errs
    for g in (me,mom): assert not g.errs,g.errs
    print('只能看的人加入 通過')
