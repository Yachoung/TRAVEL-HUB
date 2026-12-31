# 我的票券（只有自己看得到、離線能開）和優惠券。python3 tests-ui/mine.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys,urllib.request
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);U='http://127.0.0.1:8765/';errs=[]
SEED="""async()=>{const S=TH.docs.save.bind(TH.docs),iso=n=>new Date(Date.now()+n*864e5+8*36e5).toISOString().slice(0,10),t=await S('trip',{name:'四國（示範）',country:'日本',city:'高松',start:iso(0),end:iso(2),stage:'plan',plan:{}});const X=(o,n,la,x)=>S('stop',{name:n,cat:'購物',day:1,order:o,stay:60,lat:la,lng:134.05,geoLevel:'精準',...x},{trip:t.id});
const a=await X(1,'栗林公園',34.33,{cat:'自然・公園'}),b=await X(2,'マツモトキヨシ 高松丸亀町店',34.34,{ja:'マツモトキヨシ',name:'松本清 高松丸龜町店'});return [t.id,a.id,b.id]}"""
PNG="""([t,c])=>{const k=document.createElement('canvas');k.width=600;k.height=t==='qr'?600:260;const x=k.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,600,600);x.fillStyle='#111';if(t==='qr'){let s=7;for(let i=0;i<25;i++)for(let j=0;j<25;j++){s=(s*1103515245+12345)%2147483648;const f=(a,b)=>i>=a&&i<a+7&&j>=b&&j<b+7,q=f(0,0)||f(18,0)||f(0,18);if(q){const a=i>=18?i-18:i,b=j>=18?j-18:j;if(a%6===0||b%6===0||(a>1&&a<5&&b>1&&b<5))x.fillRect(50+i*20,50+j*20,20,20)}else if(s%7<3)x.fillRect(50+i*20,50+j*20,20,20)}}else{let p=60,s=5;while(p<540){s=(s*1103515245+12345)%2147483648;const w=3+s%4*3;x.fillRect(p,40,w,150);p+=w+3+(s>>5)%3*3}x.font='28px sans-serif';x.fillText('4 901234 567890',190,230)}return k.toDataURL('image/png')}"""
import base64
with sync_playwright() as p:
    br=p.chromium.launch()
    def phone(tok,name,**k):
        c=br.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept());g.goto(U);g.evaluate("s=>TH.settings.set(s)",dict(backendUrl=U+'exec',token=tok,myName=name,**k));return c,g
    c,g=phone('OWN','我');w=lambda t=500:g.wait_for_timeout(t);Z=lambda q=None:(q or g).inner_text('#sheet');V=lambda q=None:(q or g).inner_text('#view');sync=lambda q:(q.evaluate('()=>TH.sync.run()'),q.wait_for_timeout(500))
    def shot(n,q=None):
        q=q or g;q.wait_for_timeout(2600);assert q.evaluate("()=>document.documentElement.scrollWidth")<=391,n
        if O:q.screenshot(path=f'{O}/{n}.png')
    f=lambda k:{'name':k+'.png','mimeType':'image/png','buffer':base64.b64decode(g.evaluate(PNG,[k,0]).split(',')[1])}
    T,A,B=g.evaluate(SEED);sync(g);go=lambda h,q=None:((q or g).evaluate("h=>TH.go(h)",h),(q or g).wait_for_timeout(900));go('#/today/'+T);assert not g.evaluate('()=>!!TH.mine');g.wait_for_selector('#kb [data-k=mine]')
    # 我的票券：什麼都沒放不能存；加入境 QR
    g.click('#kb [data-k=mine]');g.wait_for_selector('#mn_n');assert '還沒有東西' in Z();g.click('#mn_n');g.fill('#mn_n','');g.click('#mn_ok');w(200);assert g.locator('#mn_ok').count()==1
    g.fill('#mn_n','日本入境 QR');g.set_input_files('#mn_u',f('qr'));g.wait_for_selector('#mn_f img');g.fill('#mn_d',g.evaluate("()=>TH.dd.today()"));g.fill('#mn_h','07:30');shot('m1');g.click('#mn_ok');g.wait_for_selector('[data-m]');sync(g)
    g.click('#mn_n');g.click('#mn_k [data-v=eSIM]');g.fill('#mn_n','日本 eSIM 7 天');g.fill('#mn_t','LPA:1$example.com$DEMO-1234');g.click('#mn_ok');w(900);sync(g);assert '哪天都能用' in Z();shot('m2')
    # 今天頁出現；離線打得開；點圖放大
    g.evaluate('()=>TH.sheet.close()');go('#/today/'+T);w(700);t=V();assert '日本入境 QR' in t and '只有你看得到' in t and '這天沒有票券' not in t;ref=g.evaluate("async t=>(await TH.docs.list('mine',{trip:t})).find(x=>x.data.files.length).data.files[0]",T);assert ref.startswith('priv:')
    c.set_offline(True);g.click('[data-mn]');g.wait_for_selector('#mn_p img');shot('m3');g.click('#mn_p img');w(200);assert g.locator('.pzoom img').count()==1;g.click('.pzoom');assert g.locator('.pzoom').count()==0;g.evaluate('()=>TH.sheet.close()');c.set_offline(False)
    # 優惠券：店名對得上的行程卡自動出現；過期的不出現
    go('#/today/'+T);g.click('#kb [data-k=coupon]');g.wait_for_selector('#mn_n');g.click('#mn_n');g.fill('#mn_n','松本清 免稅＋7%');g.fill('#mn_s','松本清');g.fill('#mn_o','最多 7% 折扣');g.fill('#mn_d','2099-03-31');g.fill('#mn_t','滿 3 萬日圓打 7%，結帳時和護照一起出示');g.set_input_files('#mn_u',f('bar'));g.wait_for_selector('#mn_f img');g.click('#mn_ok');g.wait_for_selector('[data-c]')
    g.evaluate("t=>TH.docs.save('coupon',{name:'舊券',store:'松本清',until:'2020-01-01',files:[]},{trip:t})",T);sync(g);g.evaluate('()=>TH.sheet.close()');go(f'#/plan/{T}/1');g.click(f'[data-open="{B}"]');w();t=V();assert '松本清 免稅＋7%' in t and '舊券' not in t;g.evaluate("()=>document.querySelector('[data-cp]').scrollIntoView({block:'center'})");shot('m4');g.click('[data-cp]');g.wait_for_selector('#mn_p img');shot('m5')
    g.click('#mn_z');w(900);assert '松本清 免稅＋7%' not in [x for x in V().split('\n')];sync(g)
    # 行前頁
    go('#/before/'+T);t=V();assert '我的票券' in t and '優惠券' in t and '票券和優惠券圖片 2 / 2' in t,t;g.locator('[data-do=coupon]').click();g.wait_for_selector('[data-c]');assert '用過了' in Z() and '過期了' in Z();g.evaluate('()=>TH.sheet.close()');go('#/before/'+T);shot('m6')
    # 太太的手機：看不到我的票券，優惠券看得到；手機裡也沒有存
    c2,h=phone('ED','太太',role='editor',personId='per_wife',memberId='per_wife');sync(h);n=h.evaluate("async()=>[(await TH.docs.list('mine',{})).length,(await TH.docs.list('coupon',{})).length]");assert n==[0,2],n
    go('#/today/'+T,h);h.wait_for_selector('#kb [data-k=mine]');assert '入境' not in V(h);h.click('#kb [data-k=mine]');h.wait_for_selector('#mn_n');assert '還沒有東西' in Z(h)
    # 只能看的人（同一支）：能放自己的、不能加優惠券
    h.evaluate("()=>{TH.sheet.close();return TH.settings.set({role:'viewer'})}");go('#/trips',h);go('#/today/'+T,h);h.wait_for_selector('#kb [data-k=coupon]');h.click('#kb [data-k=coupon]');h.wait_for_selector('[data-c]');assert h.locator('#mn_n').count()==0;h.locator('[data-c]').first.click();h.wait_for_selector('#sheet h1');assert h.locator('#mn_e,#mn_z').count()==0
    # 刪除：手機和雲端都清掉
    go('#/today/'+T);g.click('#kb [data-k=mine]');g.wait_for_selector('[data-m]');g.locator('[data-m]',has_text='入境').click();g.click('#mn_e');g.click('#mn_x');w(1200);assert '日本入境 QR' not in Z();sync(g);import json;D=json.loads(urllib.request.urlopen(U+'_docs').read());d=[x for x in D if x['kind']=='mine' and x.get('deleted')];assert len(d)==1 and d[0]['data']=={'files':[]},d;assert not g.evaluate("r=>TH.meta.get('pf:'+r)",ref)
    assert not errs,errs;print('我的票券、優惠券 通過')
