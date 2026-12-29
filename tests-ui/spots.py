# 景點庫（Google 評分、熱門、季節）、挑景點、航班檢查、合併的按鈕、回到旅程、下載照片的拍攝時間。python3 tests-ui/spots.py [截圖資料夾]
from playwright.sync_api import sync_playwright
from PIL import Image
import subprocess,time,os,atexit,sys,io,base64
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
MOCK="""()=>{const real=TH.api,P=[['大阪城','城跡・歷史',34.6873,135.5262,30,'櫻花 3 月下旬～4 月上旬'],['四天王寺','寺社',34.6536,135.5165,12,''],['小公園','公園・庭園',34.70,135.49,2,'紅葉 11 月中旬～12 月上旬']].map((x,i)=>({id:'Q'+i,name:x[0],ja:'',cat:x[1],area:'大阪',adm:'大阪市',lat:x[2],lng:x[3],pop:x[4],desc:'大阪府にある',intro:x[0]+'的介紹',season:x[5],img:'',wiki:'',status:'未看'}));
const H=[{gid:'g1',name:'大阪城天守閣',rating:4.4,count:98000,lat:34.6874,lng:135.5259,pt:'castle'},{gid:'g2',name:'環球影城',rating:4.5,count:152000,lat:34.6654,lng:135.4323,pt:'amusement_park'}];
TH.api=async(a,x)=>{if(a==='places.areas')return {areas:[{area:'大阪',total:3}]};if(a==='places.list')return {places:JSON.parse(JSON.stringify(window.more?P.concat([...Array(8)].map((_,i)=>({...P[1],id:'M'+i,name:'名所'+i,lat:34.66+i*.004,lng:135.50+i*.003,pop:11,intro:''}))):P))};if(a==='places.hot'){if(window.noHot)throw new Error('額度用完');return {places:JSON.parse(JSON.stringify(H))}};if(/^places/.test(a))return {places:[],eat:[],shop:[],guides:{}};return real(a,x)}}"""
with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(7000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    shot=lambda n:OUT and g.screenshot(path=f'{OUT}/{n}.png');go=lambda h,w=700:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(w))
    def boot(): g.goto('http://127.0.0.1:8765/');g.reload();g.wait_for_timeout(500);g.evaluate(MOCK)
    g.goto('http://127.0.0.1:8765/');g.evaluate("()=>TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'我'})");boot()
    T=g.evaluate("async()=>(await TH.docs.save('trip',{name:'測試旅',country:'日本',city:'大阪',start:'2027-04-02',end:'2027-04-05',stage:'plan'},{})).id")
    g.evaluate("async T=>{await TH.docs.save('member',{name:'我',role:'owner'},{trip:T})}",T)
    # Google 查不到也能挑：照原本的排
    g.evaluate("()=>{window.noHot=1}");go('#/plan/'+T+'/wizard',900);g.click('#w_next');g.wait_for_timeout(700);assert g.locator('[data-k]').count()==3
    # 景點庫：真的 Google 評分、熱門在前、庫裡沒有的補進來、日文簡介不出現
    boot();go('#/explore');g.click('[data-mode=lib]');g.wait_for_selector('.pcd .gr');t=g.inner_text('#x_l');shot('lib')
    assert '★ 4.4' in t and '98,000' in t and '熱門' in t and '★★' not in t and 'にある' not in t and '大阪城的介紹' in t and '櫻花 3 月下旬' in t,t
    N=g.evaluate("()=>[...document.querySelectorAll('.pcd .grow>b')].map(x=>x.textContent)");assert N==['大阪城','環球影城','四天王寺','小公園'],N
    assert not g.evaluate("async()=>JSON.stringify(await TH.meta.get('lib2:大阪')).includes('rating')"),'Google 評分不可以存在手機'
    g.locator('.pcd:has-text("環球影城") [data-want]').click();g.wait_for_timeout(500);S=g.evaluate("async()=>(await TH.docs.list('place')).map(x=>[x.data.name,x.data.gid,JSON.stringify(x.data).includes('rating')])");assert S==[['環球影城','g2',False]],S
    g.click('#x_f');g.wait_for_timeout(300);t=g.inner_text('.sheet-card');assert '季節' in t and 'Google 熱門高分' in t;g.click('[data-k=sea][data-v="紅葉"]');g.click('#f_ok');g.wait_for_timeout(400);assert g.locator('.pcd').count()==1
    # 挑景點：有評分、花季對得上、能搜尋；選好的不會因為篩選不見
    boot();g.evaluate("async()=>{window.more=1;await TH.meta.set('lib2:大阪',null)}");go('#/plan/'+T+'/wizard',1200);g.wait_for_selector('.pk2');t=g.inner_text('#view');shot('pick');assert t.count('環球影城')==1 and '★ 4.5' in t and '★ 4.4' in t and '可能遇到櫻花' in t and '可能遇到紅葉' not in t,t
    n=int(g.inner_text('.row b'));assert n>=3;g.fill('#x_q','四天王');g.wait_for_timeout(500);assert g.locator('#w_l [data-k]').count()==1 and int(g.inner_text('.row b'))==n;g.fill('#x_q','');g.wait_for_timeout(500);assert g.locator('#w_l [data-k]').count()==12;[g.locator('#w_l [data-k]:not(:checked)').first.check() for _ in range(12-n)]
    # 沒有航班照樣排得出來，只提醒
    g.click('#w_next');g.wait_for_timeout(400);assert g.is_visible('#fl_in');g.click('#w_next');g.wait_for_selector('#more1',timeout=20000);t=g.inner_text('#view');assert '還沒填航班時間' in t;shot('board')
    # 填了航班再檢查一次：來不及的可以放回待排，也能復原
    g.locator('.ckr:has-text("還沒填航班時間") button').click();g.wait_for_timeout(300);g.fill('#fl_in','20:30');g.fill('#fl_out','09:00');g.click('#fl_ok');g.wait_for_selector('#fr_ok');t=g.inner_text('.sheet-card');shot('check');assert '要調整' in t and 'Day ' in t,t
    d0=g.evaluate("async T=>(await TH.docs.list('stop',{trip:T})).map(x=>x.data.day).sort().join()",T);g.click('#fr_w');g.wait_for_timeout(900);d1=g.evaluate("async T=>(await TH.docs.list('stop',{trip:T})).map(x=>x.data.day).sort().join()",T);assert d1!=d0;g.click('#undo [data-b=undo]');g.wait_for_timeout(700);assert g.evaluate("async T=>(await TH.docs.list('stop',{trip:T})).map(x=>x.data.day).sort().join()",T)==d0
    F=g.evaluate("async T=>(await TH.docs.get(T)).data.flight",T);assert F['in']=='20:30' and F['out']=='09:00'
    # 四個按鈕合成一個；行程頁的「訂機票」打開就是航班
    go('#/plan/'+T+'/1');g.click('#more1');g.wait_for_timeout(300);assert all(g.locator('#'+k).count()==1 for k in ['add','tea','buy','fill']);shot('more');g.click('.sheet-x')
    go('#/trips/'+T);g.locator('.stp:has-text("訂機票")').click();g.wait_for_timeout(400);assert g.input_value('#fl_in')=='20:30';g.click('.sheet-x')
    # 從旅程進探索：返回鍵回到那趟旅程；從下面的分頁進去就沒有返回鍵
    g.locator('.vt3 a,.tile,[data-go],a').filter(has_text='伴手禮').first.click();g.wait_for_timeout(600);assert '#/explore' in g.url and g.is_visible('#back');g.click('#back');g.wait_for_timeout(500);assert g.url.endswith('#/trips/'+T)
    g.click('nav >> text=探索');g.wait_for_timeout(500);assert not g.is_visible('#back')
    # 記帳：按鈕在最上面；今天頁直接開表單
    go('#/budget/'+T);assert g.locator('#b_new').bounding_box()['y']<500
    # 下載的照片：寫進拍攝時間，轉向留著，照片內容不變
    for way in (1,6):
        im=Image.effect_noise((60,40),40).convert('RGB');ex=Image.Exif();ex[0x0112]=way;ex[0x010f]='Cam';f=io.BytesIO();im.save(f,'JPEG',exif=ex);src=f.getvalue()
        o=base64.b64decode(g.evaluate("([s,t])=>{const u=Uint8Array.from(atob(s),c=>c.charCodeAt(0));return btoa(String.fromCharCode(...new Uint8Array(TH.photos.stamp(u.buffer,t))))}",[base64.b64encode(src).decode(),'2026-12-06T09:08:07']))
        q=Image.open(io.BytesIO(o));e=q.getexif();assert e[0x0112]==way and e.get_ifd(0x8769)[0x9003]=='2026:12:06 09:08:07',(way,dict(e),e.get_ifd(0x8769));assert q.tobytes()==Image.open(io.BytesIO(src)).tobytes()
    # 相簿：地點篩選。相機照片借手機的位置；前後手機都在同一處也算；真的猜不到的另外列一類
    pic=open(R+'/img/scenes/castle.webp','rb').read();g.route('**/lh3.googleusercontent.com/**',lambda r:r.fulfill(body=pic,content_type='image/webp',headers={'Access-Control-Allow-Origin':'*'}))
    g.evaluate("""()=>{const K=[35.0116,135.7681],O=[34.6873,135.5262],I=[];const a=(t,src,gps)=>I.push({id:'p'+I.length,day:t.slice(0,10),t:t+':00',src,kind:'photo',file:'x',fid:'F'+I.length,w:1600,h:1200,who:[],nf:0,nm:0,...(gps?{gps}:{})});
a('2026-12-05T09:00','iPhone',K);a('2026-12-05T09:10','iPhone',K);a('2026-12-05T09:20','相機');a('2026-12-05T10:20','相機');a('2026-12-05T11:30','iPhone',K);a('2026-12-05T15:00','iPhone',O);a('2026-12-05T15:05','iPhone',O);a('2026-12-05T15:10','相機');a('2026-12-06T09:00','相機');a('2026-12-06T09:05','相機');
const real=TH.api;TH.api=async(q,x)=>q==='album.manifest'?{trip:{id:'k',name:'示範旅',folder:'K2',start:'2026-12-05',end:'2026-12-06'},days:[{date:'2026-12-05',folder:'Day1'},{date:'2026-12-06',folder:'Day2'}],items:JSON.parse(JSON.stringify(I)),canDownload:true,pending:0}:q==='album.placeNames'?{names:x.pts.map(z=>(Array.isArray(z)?z[0]:z.lat)>34.9?'京都':'大阪城')}:q==='album.people'?{canEdit:true,names:[],members:[],groups:[]}:real(q,x)}""")
    go('#/album/K2',1500);g.click('#ph_who');g.wait_for_timeout(700);L=g.evaluate("()=>[...document.querySelectorAll('[data-f=place]')].map(x=>x.innerText)");shot('where');assert '大阪城附近 3' in L and '京都附近 5' in L and any('不知道' in x and x.endswith(' 2') for x in L),L
    assert '3 張是照前後手機照片' in g.inner_text('.sheet-card') and '哪一天' in g.inner_text('.sheet-card') and '誰拍的' in g.inner_text('.sheet-card')
    g.locator('[data-f=place]:has-text("大阪城")').click();g.click('[data-a=ok]');g.wait_for_timeout(500);assert g.locator('.pw-t').count()==3 and '下載這 3 張' in g.inner_text('#ph_dl')
    assert not errs,errs;print('景點庫、挑景點、航班、下載時間通過')
