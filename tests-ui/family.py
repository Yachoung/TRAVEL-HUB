# 每個人自己的稱呼、誰看得到相簿、上傳照片、相簿依年份：真的後端程式＋假 NAS。python3 tests-ui/family.py，截圖在 /tmp/shots/family/
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,json,re,sys,urllib.parse
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O='/tmp/shots/family/';os.makedirs(O,exist_ok=True)
import faces_art as FA
TR=[('2026京都大阪','2026 京阪紅葉旅','2026-12-05','2026-12-13','京都・大阪',[0,1,2,3]),('2024首爾','2024 韓國首爾','2024-11-10','2024-11-17','首爾・加平',[0,1]),('2019 馬來西亞','2019 馬來西亞','2019-09-20','2019-09-23','吉隆坡・麻六甲',[0,1]),('2019 東京','2019 東京','2019-09-13','2019-09-19','東京・神奈川',[0,1]),('2018 日本九州','2018 日本九州','2018-03-18','2018-03-25','福岡・熊本・大分',[0,1,2])]
J={'index.json':dict(trips=[])};cnt={}
for f,n,s,e,pl,who in TR:
    it=[]
    for k in range(36):
        d=s[:8]+f'{int(s[8:])+k//12:02d}';pp=[who[k%len(who)]] if k%4 else who[:3]
        it.append(dict(id=f'{f}{k}',kind='photo',day=d,t=f'{d}T{9+k%12:02d}:00:00',src=['粗勇','alyzh716'][k%2],file=f'{d}/{"_".join(map(str,pp))}-{k}.jpg',w=1600,h=1200,edited=True,nf=len(pp),nm=len(pp),pp=[f'g{i+1}' for i in pp]))
        for i in pp: cnt.setdefault(i,{}).setdefault(f,[]).append(it[-1])
    days=sorted({x['day'] for x in it});J[f+'/manifest.json']=dict(rt=1,trip=dict(name=n,folder=f,start=s,end=e),days=[dict(date=d,folder=f'Day{i+1} {d[5:]}',place=pl.split('・')[min(i,len(pl.split('・'))-1)]) for i,d in enumerate(days)],items=it)
    J['index.json']['trips'].append(dict(trip=f,name=n,folder=f,start=s,end=e,photos=len(it),videos=0,place=pl,covers=[dict(id=x['id'],file=x['file']) for x in it[:8]]))
J['people.json']=dict(groups=[dict(id=f'g{i+1}',n=sum(map(len,v.values())),f={k:len(l) for k,l in v.items()},samples=[dict(folder=k,id=x['id'],box=FA.box(i)) for k,l in v.items() for x in l[:4]]) for i,v in sorted(cnt.items())])
json.dump(J,open('/tmp/family.json','w'))
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,cwd=R,env={**os.environ,'FAMILY':'/tmp/family.json'});atexit.register(sv.kill);time.sleep(1)
with sync_playwright() as p:
    b=p.chromium.launch()
    def phone(tok,name,pid,role=''):
        c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei',has_touch=True,is_mobile=True);g=c.new_page();g.set_default_timeout(5000);g.errs=[];g.on('pageerror',lambda e:g.errs.append(str(e)))
        g.route('**/x.ts.net/**',lambda r:r.fulfill(body=FA.scene([int(i) for i in re.search(r'/([\d_]+)-(\d+)\.',urllib.parse.unquote(r.request.url))[1].split('_')],int(re.search(r'-(\d+)\.',r.request.url)[1])),content_type='image/svg+xml',headers={'Access-Control-Allow-Origin':'*'}))
        g.goto('http://127.0.0.1:8765/');g.evaluate("async a=>TH.settings.set(a)",dict(backendUrl='http://127.0.0.1:8765/exec',token=tok,myName=name,personId=pid,role=role));return g
    me=phone('OWN','粗勇','per_me');wife=phone('ED','依庭','per_wife','editor');mom=phone('MOM','媽媽','per_mom','viewer')
    shot=lambda g,n:(g.wait_for_timeout(450),g.screenshot(path=O+n+'.png'))
    def home(g): g.evaluate("TH.go('#/')");g.wait_for_timeout(150);g.evaluate("TH.go('#/album')");g.wait_for_timeout(900);return g.locator('[data-f]').count()
    def naming(g,f='2026京都大阪'):
        g.evaluate("f=>TH.go('#/album/'+encodeURIComponent(f))",f);g.wait_for_timeout(900);g.click('#ph_who');g.wait_for_timeout(400);g.click('[data-a=name]');g.wait_for_timeout(300)
    assert home(mom)==5                                     # 還沒開始連：照舊
    assert home(me)==5;assert me.locator('.al-y').all_inner_texts()==['2026','2024','2019','2018'];shot(me,'1_albums')
    naming(me);shot(me,'2_naming');
    pics=me.evaluate("[...document.querySelectorAll('.fc img')].map(i=>[i.loading,parseFloat(i.style.height)>0,i.complete&&i.naturalWidth>0])");assert pics and all(x[0]!='lazy' and x[1] and x[2] for x in pics),pics   # iPhone：lazy＋高度 0 永遠不載入
    me.click('[data-g=g1] [data-n="粗勇"]');me.wait_for_timeout(400)
    me.click('[data-g=g2] [data-n="依庭"]');me.wait_for_timeout(400);me.click('[data-g=g3] [data-new]');me.fill('[data-g=g3] input','媽媽');me.click('[data-g=g3] form button');me.wait_for_timeout(500)
    me.select_option('[data-g=g3] [data-link]','per_mom');me.wait_for_timeout(500);me.click('[data-g=g4] [data-new]');me.fill('[data-g=g4] input','岳母');me.click('[data-g=g4] form button');me.wait_for_timeout(500);me.evaluate("document.querySelector('.fn-g').scrollIntoView()");shot(me,'3_named')
    me.click('.sheet-x');me.wait_for_timeout(600)
    # 媽媽只看得到有她的兩本；太太全都有
    assert home(mom)==2,home(mom);shot(mom,'4_mom_albums');assert home(wife)==5
    # 太太：同一個人叫法不同
    naming(wife);t=wife.inner_text('#fn');assert '粗勇的媽媽' in t and '粗勇的岳母' in t,t
    wife.click('[data-g=g3] [data-open]');wife.wait_for_timeout(200);wife.fill('[data-g=g3] input','婆婆');shot(wife,'5_wife_rename');wife.click('[data-g=g3] form button');wife.wait_for_timeout(500)
    wife.click('[data-g=g4] [data-open]');wife.fill('[data-g=g4] input','媽媽');wife.click('[data-g=g4] form button');wife.wait_for_timeout(500);t=wife.inner_text('#fn');assert '婆婆' in t and '媽媽' in t and '粗勇的' not in t,t;shot(wife,'6_wife_named')
    wife.click('.sheet-x');wife.wait_for_timeout(700);wife.click('#ph_who');wife.wait_for_timeout(500);shot(wife,'7_wife_filter');wife.click('.sheet-x')
    me.evaluate("TH.go('#/album')");me.wait_for_timeout(400);me.evaluate("TH.go('#/album/'+encodeURIComponent('2026京都大阪'))");me.wait_for_timeout(900);me.click('#ph_who');me.wait_for_timeout(500);t=me.inner_text('#sheet');assert '媽媽' in t and '岳母' in t and '婆婆' not in t,t;shot(me,'8_my_filter');me.click('.sheet-x')
    # 名單改了、手機還是舊清單：打開篩選要先更新，改過的人不能不見
    me.evaluate("TH.go('#/album/'+encodeURIComponent('2026京都大阪'))");me.wait_for_timeout(900);me.evaluate("TH.api('album.faceCall',{nas:1,folder:'2026京都大阪',gid:'g3',name:'阿母'})");me.wait_for_timeout(300);me.click('#ph_who');me.wait_for_timeout(900);t=me.inner_text('#sheet');assert '阿母' in t and '媽媽' not in t,t
    me.evaluate("TH.api('album.faceCall',{nas:1,folder:'2026京都大阪',gid:'g3',name:'媽媽'})");me.wait_for_timeout(300);me.click('.sheet-x');me.click('#ph_who');me.wait_for_timeout(900);assert '媽媽' in me.inner_text('#sheet');me.click('.sheet-x')
    # 認錯人
    naming(me);me.click('[data-g=g4] [data-open]');me.click('[data-other]');me.wait_for_timeout(200);shot(me,'9_wrong');me.click('.sheet-x');me.wait_for_timeout(300)
    # 誰看得到
    me.evaluate("TH.go('#/album/'+encodeURIComponent('2024首爾'))");me.wait_for_timeout(900);shot(me,'10_seoul');me.click('#ph_more');me.wait_for_timeout(300);shot(me,'11_menu');me.click('text=誰看得到這本相簿');me.wait_for_timeout(500);t=me.inner_text('#fa');assert '看不到' in t;shot(me,'12_access')
    me.select_option('#fa [data-p=per_mom]','on');me.wait_for_timeout(400);assert '看不到' not in me.inner_text('#fa');assert home(mom)==3
    # 媽媽上傳
    fs=[dict(name=f'IMG_{i}.JPG',mimeType='image/jpeg',buffer=bytes([i])*n) for i,n in ((1,900000),(2,9*1024*1024),(3,1200000))]
    mom.click('#al_up');mom.wait_for_timeout(300);shot(mom,'13_upload');mom.set_input_files('#up_f',fs+[dict(name='a.pdf',mimeType='application/pdf',buffer=b'x')]);mom.wait_for_function("document.querySelector('#up_t').textContent.includes('傳好')",timeout=20000);mom.wait_for_timeout(300);t=mom.inner_text('#sheet');assert '傳好 3 個' in t and '1 個不能上傳' in t and '3 個等家裡的 NAS' in t,t;shot(mom,'14_uploaded')
    mom.set_input_files('#up_f',fs[:2]);mom.wait_for_function("document.querySelector('#up_t').textContent.includes('之前傳過')",timeout=20000);assert '3 個等' in mom.inner_text('#up_s')
    for g in (me,wife,mom): assert not g.errs,g.errs
    print('家人功能 通過')
