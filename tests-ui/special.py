# 名產庫 → 要買的 → 手繪手帳。python3 tests-ui/special.py [起始資料.json]，截圖在 /tmp/shots/special/
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys,json
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O='/tmp/shots/special/';os.makedirs(O,exist_ok=True)
JS=r"""
const http=require('http'),fs=require('fs'),path=require('path'),ok=(o)=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(o)});
const f=require('./backend/tests/fake.js')({now:(x)=>x==='H'?'6':x==='yyyy-MM'?'2026-12':'2026-12-29',fetch:(url)=>{const u=decodeURIComponent(url);if(/generativelanguage/.test(u))return ok({candidates:[{content:{parts:[{text:JSON.stringify({a:[{s:0,n:'測試羊羹',l:'テスト羊羹',c:0,t:'測試用的羊羹點心',k:[],q:'テスト羊羹は石川県の銘菓'}]})}]}}]});if(/石川県の土産菓子/.test(u))return ok({query:{pages:[{title:'テスト羊羹',extract:'テスト羊羹は石川県の銘菓である。'}]}});return ok({})}});
http.createServer((r,s)=>{if(r.method==='POST'){let b='';r.on('data',x=>b+=x);r.on('end',()=>{let o;const j=JSON.parse(b);try{o={ok:true,data:f.call(j.api,j.args,j.token)}}catch(e){o={ok:false,error:e.message}}s.end(JSON.stringify(o))});return}
 const p=path.join(process.cwd(),r.url.split('?')[0]==='/'?'index.html':decodeURIComponent(r.url.split('?')[0]));if(!fs.existsSync(p)){s.statusCode=404;return s.end()}s.setHeader('Content-Type',{'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp'}[path.extname(p)]||'text/plain');s.end(fs.readFileSync(p))}).listen(8765)"""
IT=lambda c,ca,n,l,**x:dict(dict(country='日本',city=c,cat=ca,name=n,local=l,why='說明文字',src=[dict(name='來源',url='https://x.example/'+n)]),**x)
seed=json.load(open(sys.argv[1]))['items'] if len(sys.argv)>1 else [IT('松山','零食','少爺糰子','坊っちゃん団子'),IT('松山','特色產品','伊予柑','イヨカン',k=['fruit']),IT('松山','手工藝品','砥部燒','砥部焼',pick='小碟'),IT('高松','零食','灸饅頭','灸まん'),IT('日本全國','當地品牌','Evisu','エヴィス'),IT('奧地利全國','零食','莫札特巧克力球','Mozartkugel',country='奧地利')]
sv=subprocess.Popen(['node','-e',JS],cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[];dlg=[]
with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(8000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:(dlg.append(d.message),d.accept()))
    g.goto('http://127.0.0.1:8765/');assert not g.evaluate("()=>!!TH.special"),'名產庫用到才載入'
    g.evaluate("()=>TH.settings.set({backendUrl:location.origin+'/api',token:'OWN',myName:'測試'})");r=g.evaluate("i=>TH.api('sp.import',{items:i})",seed);assert not r['bad'],r
    g.evaluate("()=>{const o=TH.api;TH.api=async(a,x)=>{const r=await o(a,x);if(a==='sp.list')r.items.forEach(i=>{i.img={u:'drive:X',by:'作者',lic:'CC0',f:'a.jpg'}});return r}}")
    T=g.evaluate("""async()=>{const S=(n,c,k,a,b,st)=>TH.docs.save('trip',{name:n,city:c,country:k,start:a,end:b,stage:st||'plan',plan:{}});const t=await S('四國 8 天','松山、高松','日本','2027-04-03','2027-04-10');const u=await S('金澤小旅行','金澤','日本','2027-06-05','2027-06-07');await S('2024 東京','東京','日本','2024-06-19','2024-06-23','review');await TH.docs.save('souvenir',{name:'橄欖油',shop:'四國 Shop 88',city:'高松',price:'1,190 日圓',bought:false,forTrip:t.id},{trip:null});await TH.docs.save('souvenir',{name:'去年買的',city:'松山',bought:true},{trip:null});return [t.id,u.id]}""")
    def shot(n,full=True):
        w=g.evaluate("()=>[...document.querySelectorAll('#view *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>391&&!e.closest('svg,.chips,.dtabs,.spf')}).map(e=>e.className+'|'+e.textContent.slice(0,20)).slice(0,4)");assert not w,(n,w);g.screenshot(path=O+n+'.png',full_page=full)
    go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(700));tx=lambda s='#view':g.inner_text(s);want=lambda n:g.locator('.spc',has=g.locator('b',has_text=n)).first
    go('#/trips/'+T[0]);g.locator('[data-go*="gift/t/"]').first.click();g.wait_for_timeout(500);assert '四國 8 天' in tx() and '橄欖油' in tx() and '去年買的' not in tx()
    g.click('[data-gs="1"]');g.wait_for_selector('.spc');g.wait_for_timeout(400);shot('1lib');t=tx();assert '坊っちゃん団子' in t and '莫札特' not in t and '挑小件：小碟' in t and '不能帶回台灣' in t
    if len(sys.argv)<2: assert '灸饅頭' not in t.split('項')[1]
    # 當地的在前、全國的在後；食品可以再細分（使用者 2027-01-02）
    C=g.evaluate("()=>[...document.querySelectorAll('.spc>small')].filter(e=>e.textContent.includes('｜')).map(e=>/全國/.test(e.textContent))");assert C==sorted(C) and True in C,C;assert '各地都買得到' in t
    g.click('[data-ca="食品"]');g.wait_for_timeout(200);t2=g.inner_text('#s_sub');assert '糕點・和菓子' in t2 and '特色產品' not in tx('#s_l');shot('1food',False);g.click('[data-fs="糕點・和菓子"]');g.wait_for_timeout(200);assert '少爺糰子' in tx('#s_l') and '伊予柑' not in tx('#s_l');shot('1sub',False);g.click('[data-ca="食品"]');g.wait_for_timeout(200);assert not g.is_visible('#s_sub') and '砥部燒' in tx('#s_l')
    # 有照片的卡片：照片在右邊、按鈕在卡片裡面、卡片不重疊
    B=g.evaluate("()=>[...document.querySelectorAll('.spc')].map(c=>{const q=(s)=>c.querySelector(s).getBoundingClientRect(),r=c.getBoundingClientRect();return [r.top,r.bottom,q('.pa').bottom,q('.spp').left>r.left+r.width/2]})");assert B and all(b[2]<=b[1] and b[3] for b in B) and all(B[i][1]<=B[i+1][0] for i in range(len(B)-1)),B[:3]
    want('少爺糰子').locator('[data-want]').click();g.wait_for_timeout(300);want('砥部燒').locator('[data-want]').click();g.wait_for_timeout(300);want('伊予柑').locator('[data-want]').click();g.wait_for_timeout(300);assert any('生鮮蔬果' in d for d in dlg)
    want('伊予柑').locator('[data-want]').click();g.wait_for_timeout(300);want('Evisu').locator('[data-want]').click();g.wait_for_timeout(300);assert '想逛' in want('Evisu').inner_text()
    g.click('[data-ez]');g.wait_for_timeout(200);assert '伊予柑' not in tx('#s_l') and '砥部燒' not in tx('#s_l');g.click('[data-ez]');g.click('[data-ca="當地品牌"]');g.wait_for_timeout(200);assert 'Evisu' in tx('#s_l') and '少爺' not in tx('#s_l');shot('2brand',False);g.click('[data-ca="當地品牌"]')
    g.fill('#s_q','砥部');g.wait_for_timeout(400);assert g.locator('.spc').count()==1;g.fill('#s_q','');g.wait_for_timeout(400);n=g.locator('.spc').count();want('伊予柑').locator('[data-no]').click();g.wait_for_timeout(300);assert g.locator('.spc').count()==n-1
    g.click('[data-co="奧地利"]');g.wait_for_selector('.spc');g.wait_for_timeout(300);assert '莫札特巧克力球' in tx('#s_l') and '少爺' not in tx('#s_l');shot('3austria')
    go('#/explore/gift/t/'+T[0]);t=tx();assert '少爺糰子' in t and '砥部燒' in t and '伊予柑' not in t;shot('4buy')
    g.locator('[data-e]',has_text='少爺糰子').click();g.wait_for_selector('[data-pq=me]');g.fill('[data-pq=me]','3');g.fill('#g_p','756 日圓');g.wait_for_timeout(200);g.screenshot(path=O+'5edit.png');g.click('#g_ok');g.wait_for_timeout(500);assert '×3' in tx()
    g.locator('.gift',has_text='砥部燒').locator('[data-b]').check();g.wait_for_timeout(900);g.click('[data-mode=mine]');g.wait_for_timeout(400);assert g.evaluate("location.hash")=='#/explore','勾選之後，上面的分頁還要按得動'
    go('#/journal/'+T[0]+'/gift');g.wait_for_timeout(900);open(O+'6journal.jpg','wb').write(__import__('base64').b64decode(g.evaluate("()=>document.getElementById('jc').toDataURL('image/jpeg',.9)").split(',')[1]));shot('6page',False)
    go('#/explore/gift/lib/'+T[1]);assert '現在就找「金澤」' in tx();shot('7find',False);g.click('[data-find]');g.wait_for_timeout(1500);assert '測試羊羹' in tx(),tx()[:300]
    c.set_offline(True);go('#/explore');go('#/explore/gift/lib');assert '測試羊羹' in tx() or '日本' in tx();c.set_offline(False)
    json.dump(g.evaluate("async()=>[...(await TH.docs.list('trip')),...(await TH.docs.list('souvenir'))]"),open(O+'docs.json','w'),ensure_ascii=False)
    b.close()
assert not errs,errs;print('名產庫 通過')
