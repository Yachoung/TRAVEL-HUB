# 每天收集到的景點：有照片就顯示、沒有就不留空位、照片壞了會拿掉、想去會帶照片。python3 tests-ui/gatherpic.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys,glob
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
MOCK="""()=>{const real=TH.api,I=(n,p,c)=>({key:n,gid:n,name:n,rating:4.7,count:c,type:'觀光景點',area:'琉森',addr:'Luzern, 瑞士',must:true,first:'2026-12-27',lat:47,lng:8,intro:p===null?{i:''}:{i:'斜跨羅伊斯河的有頂木橋，旁邊是八角水塔，是琉森的代表畫面。',u:'https://zh.wikipedia.org/wiki/x',p}});
TH.api=async(a,x)=>{if(a==='gather.status'){const o={};for(const g of await TH.docs.list('gather'))o[g.id]={n:{eat:0,shop:0,sight:3,hotel:0},fresh:0,week:3,active:true,last:{at:'2026-12-30',added:{},errors:[]}};return {targets:o}}
if(a==='gather.view')return {total:3,next:null,items:[I('卡貝爾橋（範例）','A b\\'s (1).jpg',37791),I('沒有照片的景點（範例）',null,900),I('照片壞掉的（範例）','bad.jpg',800)]};return real(a,x)}}"""
with sync_playwright() as p:
    g=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei').new_page();g.set_default_timeout(7000);g.on('pageerror',lambda e:errs.append(str(e)));seen=[]
    pic=(glob.glob(R+'/**/bg-alps-valley*',recursive=True)+glob.glob(R+'/**/bg-*.webp',recursive=True))[0]
    def img(r): seen.append(r.request.url);r.abort() if 'bad.jpg' in r.request.url else r.fulfill(path=pic)
    g.route('**/commons.wikimedia.org/**',img)
    g.goto('http://127.0.0.1:8765/');g.evaluate("()=>TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'我'})");g.reload();g.wait_for_timeout(500);g.evaluate(MOCK)
    g.evaluate("async()=>{const d=await TH.docs.save('gather',{on:true,name:'瑞士',country:'瑞士',areas:['琉森','伯恩']},{trip:null});TH.go('#/gather/'+d.id)}");g.wait_for_selector('.gi');g.wait_for_timeout(500)
    g.locator('.gi').nth(2).scroll_into_view_if_needed();g.wait_for_timeout(500);assert [g.locator('.gi').nth(i).locator('.gip').count() for i in range(3)]==[1,0,0]
    assert any('A%20b' in u and 'width=500' in u for u in seen),seen;assert g.evaluate("()=>document.documentElement.scrollWidth")<=391
    g.locator('.gi').first.locator('[data-want]').click();g.wait_for_timeout(500);assert 'FilePath/A%20b' in g.evaluate("async()=>(await TH.docs.list('place'))[0].data.img")
    g.wait_for_timeout(2600)
    if OUT: g.locator('.gi').first.scroll_into_view_if_needed();g.evaluate("()=>{const e=document.querySelector('.gi');scrollBy(0,e.getBoundingClientRect().top-110)}");g.wait_for_timeout(300);g.screenshot(path=OUT+'/gatherpic.png')
    assert not errs,errs;print('收集的景點照片 通過')
