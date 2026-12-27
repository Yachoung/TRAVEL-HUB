# 探索：洲、國家按鈕；選瑞士每天收集、額度全給它；收藏近 7 天新增。python3 tests-ui/country.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[];msg=[]
MOCK="""()=>{const real=TH.api;window.calls=[];const S=(a,n)=>[...Array(n)].map((_,i)=>({id:a+i,name:a+'景點'+(i+1),ja:'',cat:'寺社',area:a,adm:a,lat:34+i/100,lng:135,pop:20-i,desc:'',intro:a+'的景點（範例）',season:'',img:'',wiki:'',status:'未看'}));
const E=['卡貝爾橋（範例）','少女峰車站（範例）','馬特洪峰（範例）'];TH.api=async(a,x)=>{calls.push(a);if(a==='places.areas')return {areas:[['京都',119],['大阪',34],['札幌',39],['首爾',59],['釜山',51],['曼谷',113],['新加坡',136]].map(q=>({area:q[0],total:q[1]}))};if(a==='places.list')return {places:S(x.area,5)};if(a==='places.hot')return {places:[]};
if(a==='gather.status'){const o={};for(const g of await TH.docs.list('gather'))o[g.id]={n:{eat:38,shop:21,sight:30,hotel:0},fresh:12,week:35,active:g.data.on!==false,last:{at:'2026-12-27',added:{},errors:[]}};return {targets:o}}
if(a==='gather.view')return {total:3,next:null,items:E.slice(0,x.week?1:3).map((n,i)=>({key:'K'+i,gid:'K'+i,name:n,rating:[4.7,4.6,4.8][i],count:2100-i*500,type:'觀光景點',must:i<2,intro:[{i:'琉森老城區的木造廊橋，建於 14 世紀，橋內掛著描繪城市歷史的三角畫，旁邊是八角形的水塔。（範例）',u:'https://zh.wikipedia.org/wiki/x'},{i:'歐洲海拔最高的火車站，可以看到冰河和周圍的雪山。（範例）',u:'https://zh.wikipedia.org/wiki/y'},null][i],area:['琉森','蘇黎世','策馬特'][i],addr:'瑞士（範例地址）',status:'',hours:[],first:TH.dd.today(),fresh:i===0}))};if(/^(places|gather)/.test(a))return {places:[]};return real(a,x)}}"""
with sync_playwright() as p:
    g=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei').new_page();g.set_default_timeout(7000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:(msg.append(d.message),d.accept()))
    def shot(n):
        w=g.evaluate("()=>document.documentElement.scrollWidth");assert w<=391,(n,w)
        if OUT: g.screenshot(path=f'{OUT}/{n}.png')
    g.goto('http://127.0.0.1:8765/');g.evaluate("()=>TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'我'})");g.reload();g.wait_for_timeout(500);g.evaluate(MOCK)
    g.evaluate("()=>TH.docs.save('place',{name:'新收藏',type:'景點',city:'京都',country:'日本',tags:[]},{trip:null})");g.evaluate("async()=>{const d=await TH.docs.save('place',{name:'舊收藏',type:'景點',city:'京都',country:'日本',tags:[]},{trip:null,id:'plc_01HZZZZZZZABCDEFGHJKMNPQRS'})}")
    g.evaluate("()=>TH.docs.save('gather',{on:true,name:'日本四國',country:'日本',areas:['高松']},{trip:null})")
    # 景點庫：洲、國家、地區
    go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(700));go('#/explore')
    if not g.locator('[data-ct]').count(): g.click('text=景點庫');g.wait_for_timeout(700)
    t=g.inner_text('.geo');assert all(x in t for x in ('亞洲','歐洲','日本','韓國','泰國','新加坡','其他國家')),t;assert g.locator('[data-la]').count()==3;shot('c1-japan')
    g.click('[data-cn=KOR]');g.wait_for_timeout(500);assert [x.split()[0] for x in g.locator('[data-la]').all_inner_texts()]==['首爾','釜山'];assert '首爾景點1' in g.inner_text('#x_l');shot('c2-korea')
    g.click('[data-ct="2"]');g.wait_for_timeout(500);assert '還沒有資料' in g.inner_text('#view');shot('c3-europe')
    # 選瑞士 → 問要不要把額度全給它 → 原本的暫停
    g.locator('.vbtn[data-cn="+"]').click();g.wait_for_timeout(400);g.select_option('#gc','CHE');g.wait_for_timeout(300);t=g.inner_text('#gp');assert '琉森' in t and '策馬特' in t,t;shot('c4-pick')
    # 州、縣：自動載入、搜尋、可以跟城市混著選
    g.click('[data-tb=s]');g.wait_for_timeout(300);assert '伯恩州' in g.inner_text('#gl2') and '夫裡' not in g.inner_text('#gl2');g.fill('#gq','日內');assert g.locator('#gl2 button:visible').count()==1;g.fill('#gq','');g.click('#gl2 [data-pf=伯恩州]');g.click('#gl2 [data-pf=瓦萊州]');g.wait_for_timeout(200);assert '已選 2 個' in g.inner_text('#gp');shot('c4-canton');g.click('[data-pf=伯恩州]');g.click('[data-pf=瓦萊州]');g.click('#gok');g.wait_for_selector('.gi');g.wait_for_timeout(400)
    assert msg and '日本四國' in msg[-1] and '瑞士' in msg[-1],msg;L=g.evaluate("async()=>(await TH.docs.list('gather')).map(x=>[x.data.name,x.data.on!==false,x.data.areas.length])");assert ['瑞士',True,10] in L and ['日本四國',False,1] in L,L
    assert '近 7 天新增 35' in g.inner_text('#gs');assert '必去' in g.inner_text('.gi') and '維基百科' in g.inner_text('.gi') and '介紹整理中' in g.inner_text('#gl');shot('c5-swiss');g.click('#gw');g.wait_for_timeout(400);assert g.locator('.gi').count()==1
    # 改範圍：改成兩個州
    g.click('#gedit');g.wait_for_timeout(400);g.click('[data-tb=s]');g.click('#gl2 [data-pf=伯恩州]');g.fill('#gt','格林德瓦');g.click('#gok');g.wait_for_timeout(700);L=g.evaluate("async()=>(await TH.docs.list('gather')).find(x=>x.data.country==='瑞士').data");assert L['areas']==['伯恩州','格林德瓦'] and L['name']=='瑞士：伯恩州、格林德瓦',L;shot('c5b-edit')
    # 兩個一起收集時，可以改成只給這裡
    g.evaluate("async()=>{const x=(await TH.docs.list('gather')).find(q=>q.data.name==='日本四國');await TH.docs.patch(x.id,{on:true});TH.render()}");g.wait_for_selector('#gonly');g.click('#gonly');g.wait_for_timeout(900);assert g.locator('#gonly').count()==0
    # 回景點庫：歐洲有瑞士
    go('#/explore');g.click('[data-ct="2"]');g.wait_for_timeout(500);assert '瑞士' in g.inner_text('.geo') and g.locator('[data-gg]').count()==1;shot('c6-europe')
    # 收藏：近 7 天新增
    g.click('text=收藏 >> nth=0');g.wait_for_timeout(700);b=g.locator('[data-new]');assert '近 7 天新增 1' in b.inner_text(),b.inner_text();shot('c7-fav');b.click();g.wait_for_timeout(400);t=g.inner_text('#x_l');assert '新收藏' in t and '舊收藏' not in t,t
    assert not errs,errs;print('國家按鈕、每天收集 通過')
