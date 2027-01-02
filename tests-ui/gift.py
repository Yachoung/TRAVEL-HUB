# 伴手禮：貼網址、截圖自動填，影片提到的自動列出。python3 tests-ui/gift.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys,base64
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
SEED="""async()=>{TH.sync.run=async()=>{};TH.sync.soon=()=>{};const S=TH.docs.save.bind(TH.docs),t=await S('trip',{name:'四國（示範）',country:'日本',city:'高松、松山',start:'2027-04-03',end:'2027-04-10',stage:'plan',plan:{}});
const cv=document.createElement('canvas');cv.width=600;cv.height=600;const x=cv.getContext('2d');x.fillStyle='#e9dcc3';x.fillRect(0,0,600,600);x.fillStyle='#6b4a2b';x.beginPath();x.arc(300,300,180,0,7);x.fill();const pic=cv.toDataURL('image/jpeg');
const s=await S('source',{platform:'Threads',title:'四國超商必買',url:'https://www.threads.net/x',city:'高松',country:'日本',souvenirs:[{name:'瀨戶內檸檬餅乾',where:'7-ELEVEN',price:'238円',note:'期間限定'},{name:'橄欖巧克力',where:'機場',price:'',note:''},{name:'小豆島醬油米果',where:'',price:'540円',note:''},{name:'烏龍麵餅乾',where:'高松站',price:'',note:''}]},{trip:null});
await S('source',{platform:'YouTube',title:'東京',city:'東京',souvenirs:[{name:'東京香蕉'}]},{trip:null});
window.asked=[];const IT=(n,l,p,k,w,x)=>({name:n,local:l,price:p,cat:k,where:w,city:'',country:'日本',note:'',cost:p?{amt:+p.replace(/\\D/g,''),cur:'JPY'}:null,carry:[],...x});window.R1={items:[IT('香菇山巧克力 74g','きのこの山','238円','零食','7-ELEVEN',{note:'期間限定口味'})],img:pic};window.R2={items:[IT('香菇山巧克力 74g','きのこの山','238円','零食','7-ELEVEN'),IT('休足時間 18 片','休足時間','598円','藥品保健','松本清',{carry:['每種最多 12 瓶（盒），全部最多 36']}),IT('牛肉洋芋片','','','零食','',{carry:['含肉，不能帶回台灣']})],img:''};
TH.api=async(a,q)=>{asked.push([a,q]);if(a==='gift.read'){if(/bad/.test(q.url||''))throw new Error('這個網站不讓程式讀取。改用截圖就可以');return q.images?window.R2:window.R1}return {}};return [t.id,s.id]}"""
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(600));V=lambda:g.inner_text('#view');Z=lambda:g.inner_text('#sheet');L=lambda:g.evaluate("async()=>(await TH.docs.list('souvenir')).map(x=>x.data)")
    def shot(n):
        if O:g.wait_for_timeout(300);g.screenshot(path=f'{O}/{n}.png')
    g.goto('http://127.0.0.1:8765/');T,Sx=g.evaluate(SEED)
    # 影片提到的：自動列出，加入、不要、復原，處理過不再出現
    go('#/explore/gift');assert '提到的 5 項' in V() and V().count('不要')==3,V();g.click('[data-mm]');g.wait_for_timeout(300);assert '東京香蕉' in V();go('#/explore/gift/t/'+T);assert '提到的 4 項' in V() and '東京香蕉' not in V();shot('g1');g.click('[data-my="0"]');g.wait_for_timeout(500);x=L();assert len(x)==1 and x[0]['cost']=={'amt':238,'cur':'JPY'} and x[0]['forTrip']==T,x
    assert '提到的 3 項' in V();g.click('[data-mn="0"]');g.wait_for_timeout(500);assert '提到的 2 項' in V();g.click('#undo [data-b=undo]');g.wait_for_timeout(500);assert '提到的 3 項' in V();g.click('#undo [data-b=x]') if g.locator('#undo').count() else None
    go('#/explore/video/'+Sx);g.click('#v_gift');g.wait_for_timeout(500);go('#/explore/gift/t/'+T);assert '提到的' not in V();n0=len(L())
    # 貼網址：填好、存圖；自己打過的字不蓋掉
    g.click('#g_add');g.click('#g_go');g.fill('#g_u','看這個 https://shop.example/p?id=1');g.fill('#g_n','我取的名字');g.click('#g_go');g.wait_for_timeout(700);assert g.input_value('#g_n')=='我取的名字' and g.input_value('#g_p')=='238円' and g.input_value('#g_s')=='7-ELEVEN' and g.input_value('#g_k')=='食品' and g.input_value('#g_kb')=='餅乾・仙貝' and g.input_value('#g_lo')=='きのこの山' and g.locator('#g_th img').count()==1,Z()
    g.evaluate("()=>document.querySelector('#sheet').firstElementChild.scrollTop=0");shot('g2');g.click('#g_ok');g.wait_for_timeout(500);x=[q for q in L() if q['name']=='我取的名字'][0];assert x['url']=='https://shop.example/p?id=1' and x['cat']=='食品' and x['sub']=='餅乾・仙貝' and len(x['shots'])==1 and x['cost']=={'amt':238,'cur':'JPY'},x
    # 讀不到：說清楚，還是可以自己填
    g.click('#g_add');g.fill('#g_u','https://bad.example/');g.click('#g_go');g.wait_for_timeout(400);assert '改用截圖' in Z() and g.is_enabled('#g_go');c.set_offline(True);g.click('#g_go');g.wait_for_timeout(200);assert '沒有網路' in Z();c.set_offline(False)
    # 截圖：多項勾選，一次加
    png=base64.b64decode(g.evaluate("()=>R1.img").split(',')[1]);F=lambda n:{'name':n,'mimeType':'image/jpeg','buffer':png};g.set_input_files('#g_sh',[F('a.jpg')]);g.wait_for_timeout(700);assert '找到 3 項' in Z() and '含肉' in Z() and g.locator('#g_th img').count()==1;shot('g3');g.locator('[data-gp="2"]').uncheck();g.click('#g_all');g.wait_for_timeout(600)
    x=L();assert len(x)==n0+4 and [q for q in x if q['name'].startswith('休足')][0]['carry'] and all(len(q['shots'])==1 for q in x if q.get('source')=='shot'),x
    # 種類篩選；照片最多 4 張
    shot('g4');g.click('[data-kt="藥品"]');g.wait_for_timeout(300);t=g.inner_text('#g_body');assert '休足時間' in t and '香菇山' not in t and '每種最多 12' in t;g.click('[data-kt=""]');g.wait_for_timeout(300);g.click('#g_add');g.wait_for_timeout(400);g.set_input_files('#g_f',[F(str(i)+'.jpg') for i in range(5)]);g.wait_for_timeout(700);assert g.locator('#g_th img').count()==4;g.locator('#g_th img').first.click();assert g.locator('#g_th img').count()==3;g.click('#g_x');g.wait_for_timeout(300)
    # 只能看的人：沒有新增和加入
    g.evaluate("()=>TH.settings.set({role:'viewer'})");go('#/explore/gift');assert g.locator('#g_add').count()==0 and '提到的' not in V()
    assert g.evaluate("()=>document.documentElement.scrollWidth")<=391 and not errs,errs;print('伴手禮 通過')
