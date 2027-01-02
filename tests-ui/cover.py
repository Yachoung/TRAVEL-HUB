# 封面放景點照片：自動挑、自己選、標作者、載不到換手繪、手帳不用外站照片。python3 tests-ui/cover.py
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,json,glob,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O='/tmp/shots/cover/';os.makedirs(O,exist_ok=True)
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
REAL=json.load(open(sys.argv[1])) if len(sys.argv)>1 else None;PICS={os.path.basename(f)[:-4]:f for f in glob.glob(sys.argv[2]+'/*.jpg')} if REAL else {}   # 有給真實行程和照片就拿來截圖
SEED="""async()=>{const S=TH.docs.save.bind(TH.docs),W='https://thumb.wikimedia.org/a/960px-',t=await S('trip',{name:'封面',country:'日本',city:'高松',start:'2027-04-03',end:'2027-04-05',stage:'plan'}),n=await S('trip',{name:'沒照片',country:'日本',city:'札幌',start:'2028-01-01',end:'2028-01-02',stage:'plan'}),X=(day,order,name,x)=>S('stop',{day,order,name,cat:'城・史蹟',lat:34.3,lng:134+order/50,stay:60,...x},{trip:t.id}),P=(k,by)=>[{url:W+k+'.png',by:by||'作者',lic:'CC0',page:'https://commons.wikimedia.org/x'}];
const a=await X(1,1,'甲城',{must:true,photos:P('okA','<img src=x onerror=alert(1)>')}),b=await X(2,1,'乙神社',{cat:'神社・寺',must:true,photos:P('okB')}),c=await X(2,2,'丙公園',{cat:'自然・公園',photos:P('badC')});await X(3,1,'某車站',{cat:'交通據點'});return [t.id,n.id,a.id,b.id,c.id]}"""
PNG=bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082')
def pic(r):
    from urllib.parse import unquote
    u=unquote(r.request.url)
    if 'ok' in u: return r.fulfill(body=PNG,content_type='image/png')
    k=next((k for k in PICS if k in u),None)
    return r.fulfill(path=PICS[k],content_type='image/jpeg') if k else r.fulfill(status=404)
errs=[]
with sync_playwright() as p:
    g=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei').new_page();g.set_default_timeout(6000)
    g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:(errs.append(d.message),d.dismiss()));g.route('**/thumb.wikimedia.org/**',pic);g.goto('http://127.0.0.1:8765/')
    go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(700));src=lambda q:g.locator(q).first.get_attribute('src')
    if REAL:
        T=g.evaluate("""async D=>{let id='';const S=TH.docs.save.bind(TH.docs),m={};for(const d of D.filter(x=>x.kind==='trip')){id=(await S('trip',d.data)).id}for(const d of D.filter(x=>x.kind==='stop'))m[d.id]=(await S('stop',d.data,{trip:id})).id;const k=D.find(x=>x.kind==='stop'&&/^金刀比羅宮/.test(x.data.name));await TH.docs.patch(id,{cover:'ph:'+m[k.id]});return id}""",REAL)
        for h,n,f in (('#/trips','home',0),('#/trips/'+T,'trip',1),('#/plan/'+T+'/2','d2',0),('#/plan/'+T+'/6','d6',0),('#/plan/'+T+'/1','d1',0),('#/art','art',0)):
            go(h);g.wait_for_timeout(500);g.screenshot(path=O+n+'.png',full_page=bool(f))
        go('#/trips/'+T);g.locator('#edit').click();g.wait_for_timeout(300);g.locator('#f_cover').click();g.wait_for_timeout(700);g.screenshot(path=O+'pick.png');print(errs);sys.exit()
    T,N,A,B,C=g.evaluate(SEED)
    go('#/trips/'+T);assert 'okA' in src('.trip .hero img');assert '甲城' in g.inner_text('.trip .hero .cr') and '<img' in g.inner_text('.trip .hero .cr')
    l=g.eval_on_selector_all('.dl img','e=>e.map(x=>x.src)');assert 'okA' in l[0] and '250px-' in l[0] and 'okB' in l[1] and 'img/art' in l[2],l   # 第三天借丙公園，載不到換手繪
    go('#/plan/'+T+'/3');assert 'img/art' in src('.dayh img') and not g.locator('.dayh .cr').count()
    go('#/plan/'+T+'/2');assert 'okB' in src('.dayh img')
    go('#/trips/'+T);g.locator('#edit').click();g.locator('#f_cover').click();g.wait_for_timeout(400);g.locator(f'[data-c="ph:{B}"]').click();g.wait_for_timeout(600);go('#/trips');go('#/trips/'+T);assert 'okB' in src('.trip .hero img')
    g.evaluate("([t,c])=>TH.docs.patch(t,{cover:c})",[T,'ph:gone']);go('#/trips');go('#/trips/'+T);assert 'okA' in src('.trip .hero img')   # 選的景點刪掉了，回到自動
    g.evaluate("([t,c])=>TH.docs.patch(t,{cover:c})",[T,'art:bg-gion']);go('#/trips');go('#/trips/'+T);assert 'bg-gion' in src('.trip .hero img') and not g.locator('.trip .hero .cr').count()
    u=g.evaluate("async([t,c])=>{await TH.docs.patch(t,{cover:c});const o=await TH.dd.load(t);return [TH.look.cover(o.d,o.stops),TH.look.day(o,1).img]}",[T,'ph:'+A]);assert all(x.startswith('img/') for x in u),u   # 手帳用的維持手繪
    go('#/trips/'+N);assert 'img/art' in src('.trip .hero img');go('#/trips');go('#/before/'+T);go('#/today/'+T)
assert not errs,errs;print('封面照片通過')
