# 手繪素材、手帳、照片變手繪。python3 tests-ui/art.py [測試照片.jpg]，截圖在 /tmp/shots/art/
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O='/tmp/shots/art/';os.makedirs(O,exist_ok=True)
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
SEED="""async()=>{const S=TH.docs.save.bind(TH.docs);const mk=async(n,city,country,start,end,L)=>{const t=await S('trip',{name:n,city,country,start,end,stage:'plan',plan:{base:{name:'車站旁的飯店',lat:34.985,lng:135.758}}});let d=0;for(const day of L){d++;let i=0;for(const [name,cat,note,x] of day)await S('stop',{day:d,order:++i,name,cat,note,lat:34.98+i/90,lng:135.76+d/90,stay:60,...x},{trip:t.id})}return t.id};
const a=await mk('京阪紅葉旅（示範）','京都、大阪','日本','2027-11-20','2027-11-23',[[['關西國際機場','交通據點','入境後領行李'],['新幹線・新大阪到京都','交通據點',''],['伏見稻荷大社','神社・寺','走到四辻就可以折返',{must:true}],['拉麵 豬一','餐廳','柴魚湯頭，晚餐早點去']],[['清水寺','神社・寺','早上人少，先看舞台',{must:true,do:[{t:'看',x:'從舞台看紅葉山谷'},{t:'吃',x:'抹茶冰淇淋'}]}],['抹茶甜點店','咖啡甜點','費南雪買一盒帶走'],['八坂神社','神社・寺','傍晚燈籠亮起來'],['壽司 小店','餐廳','']],[['大阪城','城・史蹟','石牆很壯觀',{must:true}],['大阪燒','餐廳','鐵板直接上桌'],['達摩寺 勝尾寺','神社・寺','到處都是達摩']],[['伴手禮店','伴手禮','免稅記得帶護照'],['關西國際機場','交通據點','']]]);
const b=await mk('奧德捷雪景（示範）','哈修塔特、布拉格','奧地利、捷克','2027-02-16','2027-02-18',[[['哈修塔特湖畔','海岸・湖泊','',{must:true}],['咖啡館','咖啡甜點','']],[['新天鵝堡','城・史蹟','',{must:true}],['啤酒餐廳','酒吧・居酒屋','']],[['布拉格老城廣場','建築・街景','',{must:true}],['路面電車','交通據點','']]]);
await S('place',{name:'藏壽司',type:'餐廳',city:'大阪'},{trip:null});await S('place',{name:'一蘭拉麵',type:'餐廳',city:'大阪',note:'深夜也有開'},{trip:null});await S('place',{name:'晴空塔',type:'景點',city:'東京'},{trip:null});return [a,b]}"""
errs=[]
with sync_playwright() as p:
    ex='/usr/bin/google-chrome';br=p.chromium.launch(**({'executable_path':ex,'args':['--no-sandbox']} if os.path.exists(ex) else {}))
    c=br.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(20000)
    g.on('pageerror',lambda e:errs.append(str(e)));g.on('response',lambda r:errs.append(r.url) if '127.0.0.1' in r.url and r.status>=400 else None)
    g.goto('http://127.0.0.1:8765/');A,B=g.evaluate(SEED)
    def go(h,n,w=900):
        g.evaluate("h=>TH.go(h)",h);g.wait_for_timeout(w);assert '畫面出錯' not in g.inner_text('#view'),(h,g.inner_text('#view')[:200]);g.screenshot(path=O+n+'.png',full_page=True)
        o=g.evaluate("()=>[...document.querySelectorAll('#view *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>391&&!e.closest('.dtabs,.days,.chips,svg,.thumbs')}).map(e=>e.className).slice(0,4)");assert not o,(h,o)
    def cv(n): open(O+n+'.jpg','wb').write(__import__('base64').b64decode(g.evaluate("()=>document.getElementById('jc').toDataURL('image/jpeg',.9)").split(',')[1]))
    go('#/trips','home');go('#/trips/'+A,'trip');go('#/plan/'+A+'/2','plan');go('#/today/'+A,'today');go('#/explore','explore')
    for t,k in ((A,'jp'),(B,'eu')):
        for d in ('cover','0','2'): go('#/journal/'+t+'/'+d,'j_%s_%s'%(k,d),1500);cv('c_%s_%s'%(k,d))
    go('#/art','lib');t=g.inner_text('#view');assert '壽司' in t and '晴空塔' in t and '拉麵' in t;g.click('[data-c=background]');g.wait_for_timeout(500);g.screenshot(path=O+'lib_bg.png',full_page=True);g.click('[data-c=flat]');g.wait_for_timeout(300);g.screenshot(path=O+'lib_flat.png',full_page=True)
    go('#/art/photo','photo0')
    if len(sys.argv)>1:
        g.set_input_files('#pf',sys.argv[1]);g.wait_for_timeout(800);b=g.locator('#pc').bounding_box();import math
        g.mouse.move(b['x']+b['width']*.95,b['y']+b['height']*.5);g.mouse.down()
        for i in range(1,40): g.mouse.move(b['x']+b['width']*(.5+.45*math.cos(i/40*6.283)),b['y']+b['height']*(.5+.45*math.sin(i/40*6.283)))
        g.mouse.up();t0=time.time();g.click('#pg');g.wait_for_selector('#pc[data-done=water]',timeout=60000);print('手機版轉畫',round(time.time()-t0,1),'秒');g.screenshot(path=O+'photo1.png',full_page=True)
    assert not errs,errs;print('手繪素材與手帳通過')
