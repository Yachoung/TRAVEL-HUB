# 購物目錄 → 行程清單：加到行程、從目錄挑、分國家。python3 tests-ui/shoppick.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
SEED="""async()=>{TH.sync.run=async()=>{};TH.sync.soon=()=>{};const S=TH.docs.save.bind(TH.docs),t=(n,c,k,a,b)=>S('trip',{name:n,country:k,city:c,start:a,end:b,stage:'plan',plan:{}});
const j=await t('日本小旅行','高松','日本','2027-04-03','2027-04-10'),e=await t('歐洲三國','維也納','奧地利、捷克','2027-06-03','2027-06-10');const g=(name,country,cat,sub,x)=>S('souvenir',{name,country,cat,sub,qty:'',shop:'店',city:'',shots:[],bought:false,...x},{trip:null});
await g('胃散','日本','藥品','腸胃');await g('餅乾','日本','食品','零食',{city:'高松'});await g('巧克力球','奧地利','食品','零食');await g('百靈油','德國','藥品','');await g('不知道哪國','','其他','');return [j.id,e.id]}"""
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(600));V=lambda:g.inner_text('#view');Z=lambda:g.inner_text('#sheet');w=lambda t=400:g.wait_for_timeout(t);L=lambda:g.evaluate("async()=>(await TH.docs.list('souvenir')).map(x=>x.data)")
    def shot(n):
        w(300);assert g.evaluate("()=>document.documentElement.scrollWidth")<=391,n
        if O:g.screenshot(path=f'{O}/{n}.png')
    g.goto('http://127.0.0.1:8765/');J,E=g.evaluate(SEED)
    # 目錄：沒有已買，可以照國家看
    go('#/explore/gift');t=V();assert '購物目錄' in t and '目錄 5 項' in t and g.locator('[data-b]').count()==0 and '還沒買' not in t,t
    g.click('[data-co="日本"]');w();t=g.inner_text('#g_body');assert '胃散' in t and '巧克力球' not in t;shot('1')
    # 搜尋：不重畫、和國家一起用、按加到行程後還在
    g.click('[data-co=""]');w();see=lambda:[x.inner_text() for x in g.locator('.gift').all() if x.is_visible()];g.fill('#g_q','胃');w(200);assert len(see())==1 and '目錄 1 項' in V() and len([1 for x in g.locator('#g_body .card').all() if x.is_visible()])==1 and g.evaluate("document.activeElement.id")=='g_q',see();shot('0');g.fill('#g_q','日本 零食');w(200);assert len(see())==1 and '餅乾' in see()[0]
    g.fill('#g_q','沒這個');w(200);assert not see() and '找不到「沒這個」' in V();g.fill('#g_q','');w(200);assert len(see())==5;g.click('[data-co="日本"]');w()
    # 加到行程：日本的只能選日本那趟；再加一次是改數量
    at=lambda n:g.locator('.gift',has_text=n).locator('[data-at]').click()
    at('胃散');g.wait_for_selector('#sa_ok');assert '日本小旅行' in Z() and '歐洲三國' not in Z();g.click('[data-p]');g.click('[data-p]');shot('2');g.click('#sa_ok');w(600);x=[q for q in L() if q.get('forTrip')==J];assert len(x)==1 and x[0]['qty']=='3' and x[0]['name']=='胃散' and len(L())==6,x
    assert '日本小旅行 ×3' in V();at('胃散');g.wait_for_selector('#sa_ok');g.click('#sa_ok');w(600);x=[q for q in L() if q.get('forTrip')==J];assert len(x)==1 and x[0]['qty']=='1'
    g.click('[data-co="?"]');w();at('不知道');w(200);assert g.locator('#sa_ok').count()==0 or not g.locator('#sa_ok').is_visible()
    # 行程：從目錄挑，歐洲只看得到歐洲的，可一次多項；已買只影響這趟
    go('#/explore/gift/t/'+E);assert '巧克力球' not in V();g.click('[data-pick]');g.wait_for_selector('#sp_l');t=Z();assert '巧克力球' in t and '百靈油' in t and '胃散' not in t and '餅乾' not in t and '1 項還沒選國家' in t,t
    g.fill('#sp_q','百靈');w(200);assert g.locator('#sp_l .spk').count()==1;g.fill('#sp_q','');w(200);g.locator('[data-n]',has_text='巧克力球').click();g.locator('[data-n]',has_text='百靈油').click();g.locator('.spk',has_text='巧克力球').locator('[data-p]').click();shot('3');g.click('#sp_ok');w(600);t=V();assert '巧克力球 ×2' in t and '百靈油' in t
    g.locator('.gift',has_text='百靈油').locator('[data-b]').check();w(900);assert '已買 1' in V();x=[q for q in L() if q['name']=='百靈油'];assert sorted(bool(q['bought']) for q in x)==[False,True];shot('4')
    go('#/explore/gift/t/'+J);g.click('[data-pick]');g.wait_for_selector('#sp_l');assert '已在這趟清單' in Z() and '百靈油' not in Z() and g.locator('.spk',has_text='胃散').locator('input').is_disabled();g.evaluate('()=>TH.sheet.close()');w()
    # 在行程直接新增：國家先帶好，也存進目錄；目錄新增一定要選國家
    g.click('#g_add');g.wait_for_selector('#g_ok');w();assert g.input_value('#g_co')=='日本';g.fill('#g_n','新的糖');g.click('#g_ok');w(600);x=[q for q in L() if q['name']=='新的糖'];assert sorted(q['forTrip'] or '' for q in x)==['',J] and [q for q in x if q['forTrip']][0]['catId']
    go('#/explore/gift');g.click('[data-co=""]');w();g.click('#g_add');g.wait_for_selector('#g_ok');w();assert g.locator('[data-pq]').count()==0 and not g.locator('#g_tr').is_visible();g.fill('#g_n','沒國家');g.click('#g_ok');w(300);assert not [q for q in L() if q['name']=='沒國家'];g.select_option('#g_co','韓國');g.click('#g_ok');w(600);assert [q for q in L() if q['name']=='沒國家'][0]['country']=='韓國'
    g.evaluate("()=>TH.settings.set({role:'viewer'})");go('#/explore/gift/t/'+E);assert g.locator('[data-pick]').count()==0;go('#/explore/gift');assert g.locator('[data-at]').count()==0
    assert not errs,errs;print('購物目錄 通過')
