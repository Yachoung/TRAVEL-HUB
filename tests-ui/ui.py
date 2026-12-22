from playwright.sync_api import sync_playwright
import subprocess,time,json,datetime
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__))));time.sleep(1)
U='http://127.0.0.1:8765/';O='/tmp/shots/';import os;os.makedirs(O,exist_ok=True)
SEED="""async()=>{const S=TH.docs.save.bind(TH.docs);
const t=await S('trip',{name:'大阪冬天小旅行（示範）',city:'大阪、京都',country:'日本',start:'2026-12-08',end:'2026-12-13',stage:'travel',plan:{base:{name:'難波的飯店',lat:34.6650,lng:135.5010}}});
const P={};for(const [n,p,l] of [['我','per_me',18000],['太太','per_wife',18000],['媽媽','per_mom',12000],['小明','',18000],['小華','',18000]]){const m=await S('member',{name:n,personId:p,stepLimit:l,role:n==='我'?'owner':'editor'},{trip:t.id});P[n]=m.id}
await S('person',{name:'我',isOwner:true},{trip:null});
const me=(await TH.docs.list('person'))[0];const mm=await TH.docs.get(P['我']);await S('member',{...mm.data,personId:me.id},{id:mm.id,trip:t.id});
const A=await S('track',{day:3,order:1,name:'A 環球影城',members:[P['我'],P['小明'],P['小華']]},{trip:t.id}),B=await S('track',{day:3,order:2,name:'B 中之島',members:[P['太太'],P['媽媽']]},{trip:t.id});
const X=(d,o,name,cat,lat,lng,stay,x)=>S('stop',{day:d,order:o,name,cat,lat,lng,stay,gid:lat?'g_'+name:'',...x},{trip:t.id});
const usj=await X(3,1,'日本環球影城','景點',34.6654,135.4323,540,{track:A.id,must:true,arrive:'08:30',needBook:true,ja:'ユニバーサル・スタジオ・ジャパン'});
await X(3,2,'中之島圖書館','景點・設施',34.6937,135.5045,60,{track:B.id});
const ko=await X(3,3,'こども本の森 中之島','景點・設施',34.6920,135.5085,90,{track:B.id,must:true,needBook:true,arrive:'13:30'});
const dn=await X(3,4,'道頓堀晚餐','餐廳',34.6687,135.5013,90,{arrive:'18:30',needBook:true});
await X(2,1,'大阪城天守閣','城跡・歷史',34.6873,135.5262,90,{});await X(2,2,'黑門市場','市場・購物',34.6655,135.5065,75,{geoLevel:'待確認',geoWhy:['名稱對不上']});await X(2,3,'神社的馬拉松','景點',null,null,60,{});
await X(4,1,'心齋橋','購物',34.6722,135.5010,180,{});await X(0,1,'通天閣','景點・設施',34.6525,135.5063,60,{area:'大阪'});await X(0,2,'海遊館','景點・設施',34.6545,135.4289,120,{area:'大阪',geoLevel:'待確認'});
const cv=(txt)=>{const c=document.createElement('canvas');c.width=600;c.height=600;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,600,600);g.fillStyle='#222';for(let i=0;i<18;i++)for(let j=0;j<18;j++)if((i*7+j*13+i*j)%3)g.fillRect(120+i*20,60+j*20,20,20);g.font='32px sans-serif';g.textAlign='center';g.fillText(txt,300,520);return c.toDataURL('image/jpeg',.8)};
await S('booking',{name:'環球影城門票',type:'門票',ref:usj.id,useDate:'2026-12-10',useTime:'08:30',entry:'qr',entryNote:'',members:[P['我'],P['小明'],P['小華']],files:[cv('示範票面')]},{trip:t.id});
await S('booking',{name:'道頓堀晚餐訂位',type:'餐廳訂位',ref:dn.id,useDate:'2026-12-10',useTime:'18:30',entry:'show',confirmCode:'DEMO123',files:[]},{trip:t.id});
await S('place',{name:'天王寺動物園',type:'景點',city:'大阪市',lat:34.651,lng:135.508},{trip:null});
await S('report',{target:dn.id,name:'道頓堀晚餐',kinds:['要排很久'],note:'門口已經很多人',by:'太太',at:Date.now()},{trip:t.id});
return {t:t.id,usj:usj.id,ko:ko.id,dn:dn.id}}"""
errs=[]
import atexit;atexit.register(sv.kill)
with sync_playwright() as p:
    b=p.chromium.launch()
    c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(5000)
    g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    g.route('**/api.open-meteo.com/**',lambda r:r.fulfill(json={'daily':{'time':['2026-12-10','2026-12-11'],'weather_code':[2,61],'temperature_2m_max':[13.2,11],'temperature_2m_min':[6.1,5]}}))
    g.clock.set_fixed_time(datetime.datetime(2026,12,9,23,50,tzinfo=datetime.timezone.utc))
    g.goto(U);g.evaluate("()=>TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'我'})");g.reload();g.wait_for_timeout(300)
    # Google 地點：假資料
    g.evaluate("""()=>{const o=TH.api;TH.api=async(n,a)=>{if(n!=='places.google')return o(n,a);const all=(q,w)=>[0,1,2,3,4,5,6].map(d=>({d,o:q,c:w}));const P={'g_日本環球影城':all('08:30','21:00'),'g_道頓堀晚餐':all('17:00','02:00'),'g_中之島圖書館':all('09:00','20:00'),'g_こども本の森 中之島':all('09:30','17:00').filter(x=>x.d!==4)};return {name:a.gid,hours:[],reviews:[],periods:P[a.gid]||null}}}""")
    I=g.evaluate(SEED);T=I['t'];g.evaluate("()=>TH.sync.run()")
    def go(h,w=600): g.evaluate("h=>{location.hash=h}",h);g.wait_for_timeout(w);assert '畫面出錯' not in g.inner_text('#view'),(h,g.inner_text('#view'))
    def shot(n,full=True):
        g.wait_for_timeout(250)
        if full:
            h=g.evaluate("document.documentElement.scrollHeight");g.set_viewport_size({'width':390,'height':max(844,h)});g.wait_for_timeout(150);g.screenshot(path=O+n+'.png');g.set_viewport_size({'width':390,'height':844})
        else: g.screenshot(path=O+n+'.png')
    def over(n):
        w=g.evaluate("()=>[...document.querySelectorAll('#view *,.sheet-card *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>391&&!e.closest('.days,.dtabs,.hero,.thumbs')}).length");s=g.evaluate("()=>[...document.querySelectorAll('.v2 button,.v2 a')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height<43}).map(e=>e.className+e.textContent.slice(0,12))")
        print(n,'超出畫面',w,'太小的按鈕',s)
    exec(open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'steps.py')).read())
    print('錯誤',errs);b.close()
sv.kill()
