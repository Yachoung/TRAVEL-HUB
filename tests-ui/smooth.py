# 新手試用後的修正（12/27）：提示看得到、刪除可復原、重排不會默默蓋掉、成員有帳不能移除、篩選馬上開、篩選後直接下載。python3 tests-ui/smooth.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
errs=[];said=[]
ALB="""()=>{const N=['甲','乙','丙'],IT=[];for(let n=0;n<130;n++){const who=n%4==0?[]:n%4==1?['甲','乙']:n%4==2?['甲']:['丙','乙'],day=n<70?'2026-12-05':'2026-12-06';IT.push({id:'p'+n,day,t:day+'T10:'+String(n%60).padStart(2,'0')+':00',src:'iPhone',kind:'photo',file:'x',fid:'F'+n,w:1600,h:1200,who,nf:who.length,nm:who.length})}
const M={trip:{id:'k',name:'示範旅',folder:'K',start:'2026-12-05',end:'2026-12-06'},days:[{date:'2026-12-05',folder:'Day1'},{date:'2026-12-06',folder:'Day2'}],items:IT,canDownload:true,pending:0},real=TH.api;
TH.api=async(a,x)=>{if(a==='album.manifest')return JSON.parse(JSON.stringify(M));if(a==='album.placeNames')return {names:[]};if(a==='album.people'){await new Promise(r=>setTimeout(r,3000));window.asked=(window.asked||0)+1;return {canEdit:true,names:N,members:[],groups:N.map((n,i)=>({id:'g'+i,name:n,n:9,faces:[{fid:'F'+(i+1),w:1600,h:1200,box:[.4,.3,.2,.3]}]}))}}return real(a,x)};
window.shared=[];navigator.canShare=()=>true;navigator.share=async d=>{if(window.lim&&d.files.length>window.lim)throw new DOMException('too many','NotAllowedError');shared.push(d.files.length)}}"""
with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:(said.append(d.message),d.accept()))
    pic=open(R+'/img/scenes/castle.webp','rb').read();g.route('**/lh3.googleusercontent.com/**',lambda r:r.fulfill(body=pic,content_type='image/webp',headers={'Access-Control-Allow-Origin':'*'}))
    shot=lambda n:OUT and g.screenshot(path=f'{OUT}/{n}.png');go=lambda h,w=700:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(w))
    top="()=>{const t=document.getElementById('toast'),r=t.getBoundingClientRect();t.style.pointerEvents='auto';const ok=t.classList.contains('show')&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===t;t.style.pointerEvents='';return ok}"
    g.goto('http://127.0.0.1:8765/');g.evaluate("()=>TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'我'})");g.reload();g.wait_for_timeout(500)
    # 表單的提示不可以被表單蓋住；回國不能早於出發
    g.click('#newTrip');g.click('#f_save');g.wait_for_timeout(350);assert g.evaluate(top),'提示被表單蓋住'
    g.fill('#f_name','測試旅');g.fill('#f_country','日本');g.fill('#f_city','大阪');g.fill('#f_start','2027-04-10');g.fill('#f_end','2027-04-06');g.click('#f_save');g.wait_for_timeout(300);assert '早' in g.inner_text('#toast') and g.is_visible('#f_save')
    # 打過字再點外面：先問
    said.clear();g.mouse.click(195,20);g.wait_for_timeout(300);assert said and '還沒儲存' in said[0]
    T=g.evaluate("""async()=>{const S=TH.docs.save.bind(TH.docs),t=await S('trip',{name:'測試旅',country:'日本',city:'大阪',start:'2027-04-10',end:'2027-04-13',stage:'plan',plan:{base:{name:'暫定',lat:34.67,lng:135.5,guess:true}}});const m=await S('member',{name:'我',role:'owner'},{trip:t.id}),a=await S('member',{name:'阿明',role:'viewer',virtual:true},{trip:t.id}),z=await S('member',{name:'小華',role:'viewer',virtual:true},{trip:t.id});
await S('stop',{day:1,order:1,name:'甲地',cat:'景點',lat:34.67,lng:135.5,stay:60,note:'我的備註'},{trip:t.id});await S('expense',{title:'晚餐',amt:900,cur:'TWD',twd:900,payer:a.id,parts:[a.id,m.id],status:'paid'},{trip:t.id});return t.id}""")
    # 還沒訂機票、住宿要講；說不用訂就不再提醒
    go('#/before/'+T);assert '沒有要訂的' not in g.inner_text('#view') and '來回機票' in g.inner_text('#view')
    go('#/before/'+T+'/book');shot('book');g.locator('[data-do=nob]').first.click();g.wait_for_timeout(500);assert '來回機票' not in g.inner_text('#view');g.click('#undo [data-b=undo]');g.wait_for_timeout(500);assert '來回機票' in g.inner_text('#view')
    g.locator('[data-do=gotb]').first.click();g.wait_for_timeout(200);g.click('#fl_ok');g.wait_for_timeout(200);assert '至少填' in g.inner_text('#toast');g.fill('#fl_in','14:30');g.fill('#fl_out','18:00');g.click('#fl_ok');g.wait_for_timeout(700);g.click('#fr_ok');g.wait_for_timeout(500);assert '還沒訂 1' in g.inner_text('#view')
    go('#/trips/'+T);t=g.inner_text('#view');assert '規劃到哪了' in t and '下一步' in t;shot('steps')
    # 成員：有帳不能移除；沒有帳可以，能復原
    said.clear();g.locator('.list-item:has-text("阿明") [data-m]').click();g.click('#m_del');g.wait_for_timeout(400);assert '1 筆帳' in said[0];g.click('.sheet-x');g.wait_for_timeout(200);assert '阿明' in g.inner_text('#view')
    g.locator('.list-item:has-text("小華") [data-m]').click();g.click('#m_del');g.wait_for_timeout(600);assert '小華' not in g.inner_text('#view');g.click('#undo [data-b=undo]');g.wait_for_timeout(600);assert '小華' in g.inner_text('#view')
    # 刪整趟：說清楚會少什麼、可以復原、之後找得回來，還要能同步
    said.clear();g.click('#del');g.wait_for_timeout(900);assert '1 個行程' in said[0] and '1 筆帳' in said[0],said;g.click('#undo [data-b=undo]');g.wait_for_timeout(700);assert g.inner_text('#title')=='測試旅'
    g.click('#del');g.wait_for_timeout(900);g.evaluate("()=>TH.sync.run()");g.click('#undo [data-b=x]');g.click('#binT');g.click('.sheet-card .mini');g.wait_for_timeout(700);g.evaluate("()=>TH.sync.run()");g.wait_for_function("document.querySelector('#title').textContent==='測試旅'",timeout=5000)
    assert not g.evaluate("async id=>{const r=await (await fetch('/_docs')).json();return !!r.find(d=>d.id===id).deleted}",T),'雲端沒有放回來'
    # 重排：先問、可以回來
    g.evaluate("""()=>{const real=TH.api,P=[1,2,3,4].map(i=>({id:'Q'+i,name:'景點'+i,cat:'景點',area:'大阪',lat:34.67+i*.003,lng:135.5,pop:30-i,status:''}));TH.api=async(a,x)=>a==='places.areas'?{areas:[{area:'大阪',total:4}]}:a==='places.list'?{places:P}:/^places/.test(a)?{places:[],eat:[],shop:[],guides:{}}:real(a,x)}""")
    go('#/plan/'+T+'/wizard',900);g.click('#w_next');g.wait_for_timeout(500);g.click('#w_none');g.click('#undo [data-b=undo]');g.wait_for_timeout(200);assert g.inner_text('.row b')=='4'
    g.locator('[data-k]').nth(3).click();g.wait_for_timeout(200);assert g.evaluate("async T=>Object.values((await TH.meta.get('wiz:'+T)).picked).filter(Boolean).length",T)==3
    g.evaluate("async id=>{const p=(await TH.docs.get(id)).data.plan;await TH.docs.patch(id,{plan:{...p,bases:[{...p.base,from:1,to:1},{name:'京都宿',lat:35.0,lng:135.76,from:2,to:3}],times:{2:{start:'08:10',end:'20:30'}},mealOff:{2:['午餐']}}})}",T)
    g.click('#w_next');g.wait_for_timeout(300);said.clear();g.click('#w_next');g.wait_for_selector('#auto_undo',timeout=20000);assert '重排' in said[0]
    pl=g.evaluate("id=>TH.docs.get(id).then(x=>x.data.plan)",T);print('重排後留著：',[x['name'] for x in pl['bases']],pl['times'].get('2'),pl['mealOff']);assert len(pl['bases'])==2 and pl['times']['2']=={'start':'08:10','end':'20:30'} and pl['mealOff']=={'2':['午餐']}   # 使用者 12/28：重新引導要保留
    note="async T=>(await TH.docs.list('stop',{trip:T})).map(s=>s.data.note||'').filter(Boolean).join()+(await TH.docs.list('stop',{trip:T})).length"
    assert '我的備註' not in g.evaluate(note,T);assert '重排之前' in g.inner_text('#auto_undo');g.click('#auto_undo');g.wait_for_timeout(1200);assert g.evaluate(note,T)=='我的備註1',g.evaluate(note,T)
    # 相簿：篩選馬上開（後端要 3 秒）、第二次大頭照也馬上有
    g.evaluate(ALB);go('#/album/K',1200);t0=time.time();g.click('#ph_who');g.wait_for_selector('.fp-r');dt=time.time()-t0;assert dt<.8,dt;print('篩選打開 %.2f 秒'%dt);shot('filter')
    g.click('[data-k="甲"]');g.wait_for_timeout(3300);assert g.get_attribute('[data-k="甲"]','aria-checked')=='true','背景更新後勾選不見了';assert g.locator('.fp-r .fc img').count()==3
    g.click('[data-k="乙"]');g.click('[data-all="1"]');g.click('[data-a=ok]');g.wait_for_timeout(500);n=g.locator('.pw-t').count();assert f'下載這 {n} 張' in g.inner_text('#ph_dl');shot('dl')
    g.click('#ph_who');g.wait_for_timeout(300);assert g.locator('.fp-r .fc img').count()==3;g.click('.sheet-x')
    g.click('#ph_dl')
    while g.is_visible('#sheet'): g.wait_for_selector('#dl_ok:not([hidden]):not([disabled])');shot('dl2');g.click('#dl_ok');g.wait_for_timeout(500)
    s=g.evaluate('shared');assert sum(s)==n and max(s)==30,s
    # 手機一次收不了 30 張：自動改成 10 張，不會漏、不會重複
    g.evaluate("()=>{shared.length=0;lim=10}");g.click('#ph_dl')
    while g.is_visible('#sheet'): g.wait_for_selector('#dl_ok:not([hidden]):not([disabled])');g.click('#dl_ok');g.wait_for_timeout(400)
    s=g.evaluate('shared');assert sum(s)==n and max(s)<=10,(n,s)
    assert not errs,errs;b.close();print('新手試用修正通過')
