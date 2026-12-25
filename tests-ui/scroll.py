# 每一頁都要能用手指往下滑（使用者 12/25 錄影：相簿捲不動）。用瀏覽器模擬真的手指，會照 touch-action 判斷
import sys;sys.path.insert(0,__file__.rsplit('/',1)[0])
from album import start
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b,g=start(p);cd=g.context.new_cdp_session(g)
    g.evaluate("async()=>{const S=TH.docs.save.bind(TH.docs),t=await S('trip',{name:'甲',country:'日本',city:'札幌',start:'2028-01-04',end:'2028-01-06',stage:'plan'});for(let i=0;i<14;i++){await S('stop',{day:1,order:i,name:'點'+i,cat:'寺社',stay:30,lat:43+i*.002,lng:141.3},{trip:t.id});await S('place',{name:'收'+i,type:'景點',tags:[],lat:43,lng:141})}window.T=t.id}");T=g.evaluate('()=>T')
    t=lambda k,pts:cd.send('Input.dispatchTouchEvent',dict(type=k,touchPoints=pts))
    def swipe(h,y=600,sel=None):
        g.evaluate("h=>TH.go(h)",h);g.wait_for_timeout(1500)
        if sel: g.wait_for_selector(sel)
        a=g.evaluate("()=>{scrollTo(0,0);return scrollY}");t('touchStart',[dict(x=190,y=y)]);[(t('touchMove',[dict(x=190,y=y-i*18)]),g.wait_for_timeout(16)) for i in range(1,20)];t('touchEnd',[]);g.wait_for_timeout(500);e=g.evaluate("()=>scrollY");assert e-a>150,(h,'手指滑不動',a,e)
    swipe('#/album/K',sel='.pw-t');g.locator('.pw-t').nth(8).click();g.wait_for_selector('#album-viewer');g.go_back();g.wait_for_timeout(500);swipe('#/album/K',sel='.pw-t')
    for h in ('#/plan/'+T+'/1','#/trips/'+T,'#/explore','#/me'): swipe(h)
    # 開過地圖、調整行程再離開，也不能鎖住
    g.evaluate("h=>TH.go(h)",'#/plan/'+T+'/1');g.wait_for_timeout(900);g.locator('#edit').click();g.wait_for_timeout(300);g.click('[data-e=no]');swipe('#/plan/'+T+'/1');g.evaluate("scrollTo(0,0)");g.locator('.rmo').click();g.wait_for_timeout(400);g.evaluate("()=>TH.tmap.close()");swipe('#/trips/'+T)
    assert not g.errs,g.errs;print('每頁都滑得動')
