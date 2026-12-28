# 機票：小旅行追蹤的開關、篩選、管理航線；找目的地（先高雄、比桃園、避開轉機地）。python3 tests-ui/fares.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
MOCK="""()=>{const real=TH.api;window.C=[];window.tpe=52000;const c=(name,code,from,pp,dow,on=true)=>({name,code,from,dow:dow||'',days:from==='TNN'?'7':'8',enabled:on,level:pp<11000?'good':'norm',best:pp?{out:'2027-03-20',outDow:dow||'六',ret:'2027-03-27',retDow:dow||'六',pp,total:pp*2,adults:2}:null,opts:pp?[{out:'2027-03-20',outDow:'六',ret:'2027-03-27',retDow:'六',pp,total:pp*2,adults:2}]:[],median:pp*1.3,min:pp,max:pp*2,typLo:pp*1.2,typHi:pp*1.6});
const S={weekly:true,gapWarn:10000,gapGo:20000,ground:2400,avoid:['CN','ME','RU']};let CS=[c('大阪','KIX','KHH',9800),c('沖繩','OKA','KHH',8900),c('沖繩','OKA','TNN',7600),c('熊本','KMJ','TNN',10400,'五'),c('河內','HAN','TNN',6900),c('岡山','OKJ','KHH',0,'',false)];
const o=(from,via,pp,d,l,ov)=>({segs:via?[{airline:'航空公司甲',no:'AA1',from,dep:'2027-03-27 09:10',to:via,arr:'2027-03-27 12:00',dur:200},{airline:'航空公司乙',no:'BB2',from:via,dep:'2027-03-27 23:50',to:'ZRH',arr:'2027-03-28 07:10',dur:740}]:[{airline:'航空公司甲',no:'AA9',from,dep:'2027-03-27 23:10',to:'ZRH',arr:'2027-03-28 07:10',dur:900}],pp,price:pp*2,dur:d,dt:'x',bt:'',lay:via?[{id:via,name:via,dur:l,overnight:!!ov}]:[]});
TH.api=async(a,x)=>{C.push([a,x]);if(a==='flights.cities')return JSON.parse(JSON.stringify({updated:'2026-12-28 04:20:00',cities:CS,set:S,max:14}));if(a==='fares.quota')return {left:74,keep:S.weekly?15:0};if(a==='fares.set'){Object.assign(S,x.set);return {...S}}
if(a==='fares.route'){const q=CS.find(z=>z.code===x.code&&z.from===x.from);if(q)q.enabled=x.on!==false;else CS.push(c(x.name,x.code,x.from,0));return {routes:CS.map(z=>({on:z.enabled,name:z.name,code:z.code,from:z.from,days:z.days,dow:z.dow}))}}
if(a==='fares.search'){const t=x.from[0]==='TPE';return {outs:window.none&&!t?[]:t?[o('TPE','',tpe,960)]:[o('KHH','HKG',30000,1200,200),o('KHH','BKK',46000,1400,710),o('TNN','HAN',49000,1500,75)],insights:{},left:73}}if(a==='fares.land'){CS.forEach(z=>{if(x.codes.includes(z.code)&&z.code!=='OKJ')z.enabled=x.on});return {routes:CS.map(z=>({on:z.enabled,name:z.name,code:z.code,from:z.from,days:z.days,dow:z.dow}))}}if(a==='fares.market')return {all:Array(32),set:S,list:[['ZRH',41200,46000,52800,38900],['CDG',38500,43000,49900,35200],['FRA',39800,44500,51000,36700],['SYD',21500,25000,29800,18800]].map((q,i)=>({code:q[0],days:i===3?10:14,at:'2026-12-2'+i,p25:q[1],mid:q[2],p75:q[3],min:q[4],m:{}}))};if(a==='flights.confirmBook')return {rets:[],sellers:[],note:'範例'};return real(a,x)}}"""
with sync_playwright() as p:
    g=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei').new_page();g.set_default_timeout(7000);g.on('pageerror',lambda e:errs.append(str(e)))
    def shot(n,full=False):
        w=g.evaluate("()=>document.documentElement.scrollWidth");assert w<=391,(n,w)
        if OUT: g.screenshot(path=f'{OUT}/{n}.png',full_page=full)
    g.goto('http://127.0.0.1:8765/');g.evaluate("()=>TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'我'})");g.reload();g.wait_for_timeout(500);g.evaluate(MOCK);g.evaluate("TH.go('#/watch')");g.wait_for_selector('[data-c]')
    # 小旅行：出發地、國家篩選；開關
    assert g.locator('[data-c]').count()==5;shot('f1-trip');g.click('[data-f=from][data-v=TNN]');g.wait_for_timeout(200);t=g.inner_text('#view');assert g.locator('[data-c]').count()==3 and '河內' in t and '平日出發' in t;g.click('[data-f=ct][data-v=越南]');g.wait_for_timeout(200);assert g.locator('[data-c]').count()==1;g.click('[data-f=ct][data-v=""]');g.click('[data-f=from][data-v=""]')
    g.click('#w_sw');g.wait_for_timeout(400);assert '暫停中' in g.inner_text('#view') and g.get_attribute('#w_sw','aria-checked')=='false'
    # 管理航線：暫停、加一條；中國、香港找不到
    g.click('#w_mng');g.wait_for_timeout(300);g.click('[data-rt="KHH>KIX"]');g.wait_for_timeout(300);assert '現在 4 條' in g.inner_text('#mng');g.click('[data-ld=日本]');g.wait_for_timeout(400);t=g.inner_text('#mng');assert '已暫停，共 5 條' in t and '現在 1 條' in t,t;shot('f2-land');g.click('[data-ld=日本]');g.wait_for_timeout(400);g.click('#n_add');g.fill('#n_q','香港');assert '不列' in g.inner_text('#n_l');g.fill('#n_q','曼谷');shot('f2-manage');g.click('[data-to=BKK]');g.wait_for_timeout(400);assert '台南 → 曼谷' in g.inner_text('#mng');g.click('.sheet-x');g.wait_for_timeout(400)
    # 找目的地：查之前顯示幾次；香港轉機的不出現；太趕要提醒
    g.click('[data-md=find]');g.wait_for_timeout(3600);assert g.is_disabled('#q_go');g.click('[data-q=land][data-v=瑞士]');g.click('[data-q=to][data-v=ZRH]');g.click('[data-q=from][data-v=TNN]');t=g.inner_text('.fq');assert '用 1 次' in t and '中國、香港、澳門' in t and '還能查 74 次' in t,t;shot('f3-find',True);t=g.inner_text('#q_m');assert '41,200–52,800' in t and '雪梨' not in t,t;g.locator('#q_m').scroll_into_view_if_needed();g.evaluate("document.querySelector('#q_m').scrollIntoView()");g.evaluate('scrollBy(0,-80)');g.wait_for_timeout(300);shot('f7-market');g.evaluate('scrollTo(0,0)')
    g.click('#q_go');g.wait_for_selector('.fo');g.wait_for_timeout(600);t=g.inner_text('#q_r');assert '30,000' not in t and '46,000' in t and '只有 75 分鐘' in t and '選高雄' in t,t
    a=g.evaluate("C.filter(x=>x[0]==='fares.search').pop()[1]");assert a['from']==['KHH','TNN'] and 'HKG' in a['ban'] and 'DOH' in a['ban'] and 'DXB' not in a['ban'],a
    # 桃園：貴 → 選高雄；便宜 2 萬以上 → 建議桃園
    g.click('#q_tpe');g.wait_for_timeout(900);t=g.inner_text('#q_r');assert '選高雄' in t and '每人多 8,400' in t and '這個價格一般' in t,t;shot('f4-result')
    g.evaluate("tpe=20000");g.click('#q_go');g.wait_for_selector('#q_tpe');g.wait_for_timeout(500);g.click('#q_tpe');g.wait_for_timeout(900);t=g.inner_text('.fv');assert '建議看桃園' in t and '23,600' in t,t;shot('f5-tpe')
    g.evaluate("none=1");g.click('#q_go');g.wait_for_selector('#q_tpe');g.wait_for_timeout(500);g.click('#q_tpe');g.wait_for_timeout(900);assert '只有桃園有' in g.inner_text('.fv')
    # 標準：中國那條關不掉；中東可以
    g.click('#q_set');g.wait_for_timeout(300);assert g.is_disabled('[data-av=CN]');g.click('[data-av=ME]');g.fill('#r_g','15000');shot('f6-rules');g.click('#r_ok');g.wait_for_timeout(500);assert '中東' not in g.inner_text('#q_set')
    g.click('#q_go');g.wait_for_selector('.fv');g.wait_for_timeout(500);assert 'DOH' not in g.evaluate("C.filter(x=>x[0]==='fares.search').pop()[1].ban")
    assert not errs,errs;print('機票 通過')
