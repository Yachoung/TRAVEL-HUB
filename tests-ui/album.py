# 相簿：格子排版、換大小、看大圖、修圖前後、選取。python3 tests-ui/album.py，截圖在 /tmp/shots/album/
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,json,re
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O='/tmp/shots/album/';os.makedirs(O,exist_ok=True)
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
PIC=[open(f'{R}/img/scenes/{n}.svg','rb').read() for n in ('castle','garden','town','sakura','museum','onsen','sea')]
DAYS=[('2026-12-05','Day1 12-05'),('2026-12-06','Day2 12-06'),('2026-12-07','Day3 12-07'),('2026-12-08','Day4 12-08')]
IT=[]
for d,(day,f) in enumerate(DAYS):
    for i in range(62 if d==0 else 45):
        m=8*60+i*11+(90 if i>20 else 0);P=i%4==1;n=len(IT)
        IT.append(dict(id=f'p{n}',day=day,t=f'{day}T{m//60:02d}:{m%60:02d}:00',src=['粗勇','iPhone','X-T5'][i%3],kind='photo',file=f'{f}/{n}.jpg',fid=f'F{n}',edited=i%3!=2,w=1200 if P else 1600,h=1600 if P else 1200,**({'bfid':f'B{n}'} if i%3!=2 else {})))
MAN=dict(trip=dict(id='2026-kyoto-osaka',name='京阪紅葉旅',folder='K',start='2026-12-05',end='2026-12-13'),days=[dict(date=a,folder=b) for a,b in DAYS],items=IT,canDownload=True,canShare=True,pending=0)
def start(p,vw=390,vh=844,**k):
    b=p.chromium.launch();c=b.new_context(viewport={'width':vw,'height':vh},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei',has_touch=True,is_mobile=True,**k);g=c.new_page();g.set_default_timeout(5000)
    g.errs=[];g.on('pageerror',lambda e:g.errs.append(str(e)))
    def pic(r):
        m=re.search(r'/d/([FB])(\d+)',r.request.url);s=PIC[int(m[2])%len(PIC)]
        if m[1]=='B': s=s.replace(b'<svg ',b'<svg style="filter:brightness(.72) saturate(.6)" ',1)
        r.fulfill(body=s,content_type='image/svg+xml',headers={'Access-Control-Allow-Origin':'*'})
    g.route('**/lh3.googleusercontent.com/**',pic);g.goto('http://127.0.0.1:8765/')
    g.evaluate("""async M=>{await TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'我'});const f=TH.api;TH.api=async(a,x)=>a==='album.manifest'?JSON.parse(JSON.stringify(M)):a==='album.placeNames'?{names:x.pts.map(()=>'')}:f(a,x)}""",MAN)
    return b,g

if __name__=='__main__':
  with sync_playwright() as p:
    b,g=start(p);shot=lambda n:g.screenshot(path=O+n+'.png');cd=g.context.new_cdp_session(g)
    def touch(t,pts): cd.send('Input.dispatchTouchEvent',dict(type=t,touchPoints=[dict(x=x,y=y,id=i) for i,(x,y) in enumerate(pts)]))
    def pinch(a,b_,cx=195,cy=450,n=12):
        touch('touchStart',[(cx-a,cy),(cx+a,cy)])
        for i in range(1,n+1): d=a+(b_-a)*i/n;touch('touchMove',[(cx-d,cy),(cx+d,cy)]);g.wait_for_timeout(16)
        touch('touchEnd',[]);g.wait_for_timeout(450)
    def drag(x0,y0,x1,y1,n=10):
        touch('touchStart',[(x0,y0)])
        for i in range(1,n+1): touch('touchMove',[(x0+(x1-x0)*i/n,y0+(y1-y0)*i/n)]);g.wait_for_timeout(16)
        touch('touchEnd',[]);g.wait_for_timeout(600)
    cols=lambda:g.get_attribute('.pw-g','data-c');open_=lambda:g.locator('#album-viewer').count()
    g.evaluate("TH.go('#/album/K')");g.wait_for_timeout(1000);assert g.locator('.pw-t').count()==len(IT);assert '下載' not in g.inner_text('#view');shot('1_wall')
    # 兩指縮小／放大，手指下的那張留在原位
    g.evaluate("scrollTo(0,2600)");g.wait_for_timeout(400);shot('2_scroll')
    at="()=>document.elementFromPoint(195,450).closest('.pw-t').dataset.i"
    pinch(150,40);assert cols() in '59',cols();c1=cols();shot('3_small');a=g.evaluate(at)
    pinch(40,68);assert int(cols())<int(c1),cols();assert abs(int(g.evaluate(at))-int(a))<=3,(a,g.evaluate(at));assert not open_()
    g.evaluate("localStorage.setItem('th.photoCols',3)")
    while cols()!='1': g.click('[data-z="-1"]');g.wait_for_timeout(200)
    g.wait_for_timeout(500);shot('4_big');assert g.locator('[data-z="-1"]').is_disabled()
    while cols()!='9': g.click('[data-z="1"]');g.wait_for_timeout(200)
    g.wait_for_timeout(600);shot('5_tiny')
    for _ in '12': g.click('[data-z="-1"]');g.wait_for_timeout(200)
    assert cols()=='3'
    g.click('.ph-days [data-day="2026-12-07"]');g.wait_for_timeout(500);assert '12/07' in g.inner_text('.ph-ds .cur'),g.inner_text('.ph-ds .cur');assert not g.locator('.pw-lab.on').count(),'標籤蓋到標題';shot('6_day3')
    # 看大圖
    i=IT.index(next(x for x in IT if x['day']=='2026-12-07' and x['edited']));g.click(f'.pw-t[data-i="{i}"]');g.wait_for_timeout(600);assert open_()==1;shot('7_view')
    n0=g.inner_text('.av-n');g.add_style_tag(content='.av-w .av-b{object-fit:cover!important}');g.click('.av-ba [data-v="1"]');g.wait_for_timeout(400);assert g.locator('.av-b.on.ok').count()==1;shot('8_before');g.click('.av-ba [data-v="0"]');assert g.locator('.av-b.on').count()==0
    drag(330,400,40,400);g.wait_for_timeout(500);assert g.inner_text('.av-n')!=n0,'左右滑沒換張'
    # 並排：橫的上下、直的左右，換張記住
    kh=next(k for k in range(i,len(IT)) if 'bfid' in IT[k] and IT[k]['w']>IT[k]['h']);kv=next(k for k in range(i,len(IT)) if 'bfid' in IT[k] and IT[k]['w']<IT[k]['h'])
    box=lambda:g.evaluate("[...document.querySelectorAll('.av-w.cmp img')].map(e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]})")
    g.click(f'.av-f [data-g="{kh}"]');g.wait_for_timeout(300);g.click('.av-ba [data-v="2"]');g.wait_for_timeout(500);q=box();assert len(q)==2 and q[1][3]<=q[0][1] and q[0][3]<g.locator('.av-ba').bounding_box()['y'] and q[1][1]>50,q;shot('8b_cmp_h')
    g.click(f'.av-f [data-g="{kv}"]');g.wait_for_timeout(600);q=box();assert len(q)==2 and q[1][2]<=q[0][0] and q[0][3]<g.locator('.av-ba').bounding_box()['y'],q;shot('8c_cmp_v');g.click('.av-ba [data-v="0"]');assert not box()
    pinch(40,110);t=g.evaluate("document.querySelectorAll('.av-w')[0]&&[...document.querySelectorAll('.av-w')].map(e=>e.style.transform).join('')");assert 'scale(2' in t,t;n1=g.inner_text('.av-n');drag(300,400,120,380);assert g.inner_text('.av-n')==n1,'放大時拖曳不該換張'
    pinch(120,30);assert not g.evaluate("[...document.querySelectorAll('.av-w')].map(e=>e.style.transform).join('')")
    g.touchscreen.tap(195,400);g.wait_for_timeout(450);assert 'bare' in g.get_attribute('#album-viewer','class');g.touchscreen.tap(195,400);g.wait_for_timeout(450)
    g.touchscreen.tap(195,400);g.touchscreen.tap(195,400);g.wait_for_timeout(400);assert g.locator('.av-s.lock').count();shot('9_zoom');g.touchscreen.tap(195,400);g.touchscreen.tap(195,400);g.wait_for_timeout(500)
    drag(195,300,200,560);assert not open_(),'往下滑沒關';assert g.evaluate('location.hash')=='#/album/K'
    g.click(f'.pw-t[data-i="{i}"]');g.wait_for_timeout(400);g.go_back();g.wait_for_timeout(300);assert not open_() and g.locator('.pw').count()
    g.click(f'.pw-t[data-i="{i}"]');g.wait_for_timeout(300);g.click('.av-f [data-g="%d"]'%(i+4));g.wait_for_timeout(400);assert g.inner_text('.av-n').startswith(str(i+5));g.click('.av-x');g.wait_for_timeout(300);assert not open_()
    # 看大圖按下載：視窗要在最上面，可以取消，取消後還在看大圖
    g.click(f'.pw-t[data-i="{i}"]');g.wait_for_timeout(400);g.unroute('**/lh3.googleusercontent.com/**');hold=[];g.route('**/lh3.googleusercontent.com/**',lambda r:hold.append(r));g.click('.av-dl');g.wait_for_timeout(300);q=g.locator('#dl_no').bounding_box()
    assert g.evaluate("([x,y])=>document.elementFromPoint(x,y).id",[q['x']+40,q['y']+20])=='dl_no','下載視窗被大圖蓋住';shot('9b_view_dl');g.click('#dl_no');[r.abort() for r in hold];g.wait_for_timeout(200);assert open_()==1 and g.locator('#sheet').is_hidden();g.click('.av-x');g.wait_for_timeout(300)
    # 選取、下載、取消
    g.click('#ph_sel');vis=[i,i+1,i+2]
    for k in vis: g.click(f'.pw-t[data-i="{k}"]')
    assert '已選 3 張' in g.inner_text('.pw-bar');shot('10_select')
    g.unroute('**/lh3.googleusercontent.com/**');hold=[];g.route('**/lh3.googleusercontent.com/**',lambda r:hold.append(r));g.click('.pw-bar [data-b=ok]');g.wait_for_timeout(300);assert '準備中 1／3' in g.inner_text('#dl_t');shot('11_download');g.click('#dl_no');[r.abort() for r in hold];g.wait_for_timeout(200);assert g.locator('#sheet').is_hidden();assert g.locator('.pw-bar').is_hidden()
    g.click('#ph_more');g.wait_for_timeout(300);shot('12_more');g.click('[data-who="iPhone"]');g.wait_for_timeout(400);g.unroute('**/lh3.googleusercontent.com/**');assert g.locator('.pw-t').count()==sum(x['src']=='iPhone' for x in IT)
    # 分享網址：沒有選取、下載、修圖前
    M=dict(MAN,canDownload=False,exp=1900000000000,items=[{k:v for k,v in x.items() if k!='bfid'} for x in IT]);g.route('**/lh3.googleusercontent.com/**',lambda r:r.fulfill(body=PIC[0],content_type='image/svg+xml'))
    g.evaluate("M=>{window.fetch=async()=>({json:async()=>({ok:true,data:M})});TH.go('#/s/x')}",M);g.wait_for_timeout(700);assert g.locator('#ph_sel').count()==0;g.click('.pw-t[data-i="0"]');g.wait_for_timeout(400);assert g.locator('.av-dl,.av-ba button').count()==0;assert '還沒上傳' not in g.inner_text('#album-viewer');g.click('.av-x')
    # 照片很多：後端分幾次數，畫面有進度；連不上時講人話、可以重試
    b.close();b,g=start(p);shot=lambda n:g.screenshot(path=O+n+'.png')
    g.evaluate("""M=>{let n=0;const f=TH.api;window._bad=true;TH.api=async(a,x)=>{if(a!=='album.manifest')return f(a,x);if(window._bad)throw new TypeError('Load failed');n++;await new Promise(r=>setTimeout(r,700));const k=Math.min(M.items.length,n*80);return {...JSON.parse(JSON.stringify(M)),items:M.items.slice(0,k),pending:M.items.length-k,more:k<M.items.length}}}""",MAN)
    g.evaluate("TH.go('#/album/K')");g.wait_for_selector('#al_re');assert 'Load failed' not in g.inner_text('#view');shot('13_failed')
    g.evaluate("window._bad=false");g.click('#al_re');g.wait_for_function("/正在整理照片/.test(document.querySelector('#view').innerText)");shot('14_counting');g.wait_for_selector('.pw-t');assert g.locator('.pw-t').count()==len(IT)
    # 手機存上次的清單：重新打開先顯示舊的，背景再更新；正在看照片不打斷；沒網路也看得到；沒權限就刪掉
    mock="""([M,mode,ms])=>{window._n=0;const f=TH.api;TH.api=async(a,x)=>{if(a==='album.placeNames')return{names:x.pts.map(()=>'')};if(a!=='album.manifest'&&a!=='album.trips')return f(a,x);window._n++;await new Promise(r=>setTimeout(r,ms));if(mode==='net')throw new TypeError('Load failed');if(mode==='no')throw new Error('沒有權限');return a==='album.trips'?{trips:[{folder:'K',name:'京阪紅葉旅',start:'2026-12-05',end:'2026-12-13',photos:M.items.length,covers:['F1']}]}:JSON.parse(JSON.stringify(M))}}"""
    n=len(IT);MORE=dict(MAN,items=IT+[dict(IT[-1],id='new',fid='F999')])
    def again(h,m,mode,ms): g.goto('about:blank');g.goto('http://127.0.0.1:8765/');g.evaluate(mock,[m,mode,ms]);g.evaluate("h=>{TH.go(h)}",h)
    tiles=lambda:g.locator('.pw-t').count()
    again('#/album/K',MAN,'ok',1500);g.wait_for_timeout(700);assert tiles()==n,'沒有先顯示存的';g.evaluate("document.querySelector('.pw-t')._same=1");g.wait_for_timeout(1500);assert g.evaluate("document.querySelector('.pw-t')._same")==1,'沒變卻重畫'
    g.evaluate("TH.go('#/album')");g.wait_for_timeout(1800);assert g.locator('.cover').count()==1;g.evaluate("window._n=0;TH.go('#/album/K')");g.wait_for_timeout(400);assert tiles()==n and g.evaluate("window._n")==0,'10 分鐘內不該再問'
    again('#/album',MAN,'net',300);g.wait_for_timeout(800);assert g.locator('.cover').count()==1,'沒網路首頁也要在'
    again('#/album/K',MORE,'ok',1500);g.wait_for_timeout(600);g.click('.pw-t[data-i="3"]');g.wait_for_timeout(1600);assert g.locator('#album-viewer').count()==1 and tiles()==n;shot('15_updated');g.click('.av-x')
    g.wait_for_timeout(1200);assert tiles()==n+1,'關掉大圖後要自動更新'
    HID=dict(MAN,items=[dict(IT[0],hide=True)]+IT[1:]);again('#/album/K',HID,'ok',1500);g.wait_for_timeout(600);g.evaluate('scrollTo(0,900)');g.wait_for_timeout(1700);assert tiles()==n-1 and g.evaluate('scrollY')>500,'捲到下面也要拿掉移除的照片，位置不跳'
    again('#/album/K',MORE,'ok',50);g.wait_for_timeout(700)
    g.evaluate("TH.go('#/album')");g.wait_for_timeout(300);g.evaluate("TH.go('#/album/K')");g.wait_for_timeout(500);assert tiles()==n+1
    again('#/album/K',MAN,'ok',600);g.wait_for_timeout(300);assert tiles()==n+1;g.wait_for_timeout(1000);assert tiles()==n,'在最上面要自動更新'
    again('#/album/K',MAN,'net',300);g.wait_for_timeout(900);assert tiles()==n,'沒網路要留著'
    again('#/album/K',MAN,'no',300);g.wait_for_timeout(900);assert '沒有權限' in g.inner_text('#view') and tiles()==0
    again('#/album/K',MAN,'net',300);g.wait_for_timeout(900);assert g.locator('#al_re').count()==1,'沒權限之後不可以再看到舊的'
    again('#/album/K',MAN,'ok',50);g.wait_for_timeout(600);g.evaluate("TH.settings.set({token:'ED'})");again('#/album/K',MAN,'net',300);g.wait_for_timeout(900);assert tiles()==0,'換了權杖不可以用舊的'
    # 12/24 使用者回報：10 天以上的旅程，清單檔的天數順序是 Day1、Day10、Day2…，日期、地點標籤都標到別張
    D3=[('2026-12-05','Day1 12-05'),('2026-12-14','Day10 12-14'),('2026-12-06','Day2 12-06')];LL={'2026-12-05':[35.0,135.7],'2026-12-06':[34.7,135.5],'2026-12-14':[34.4,133.2]}
    BAD=dict(MAN,trip=dict(MAN['trip'],start='2026-12-05'),days=[dict(date=a,folder=b_) for a,b_ in D3],items=sorted([dict(IT[0],id=f'{a}{k}',day=a,t=f'{a}T{9+k//30:02d}:{k%30*2:02d}:00',src='X-T5' if k%2 else 'iPhone',**({} if k%2 else {'gps':LL[a]})) for a,_ in D3 for k in range(40)],key=lambda x:x['t']))
    again('#/album',MAN,'ok',50);g.evaluate("async L=>{const t=await TH.docs.save('trip',{name:'別的名字',start:'2026-12-05'});let i=0;for(const d of [1,2,10])await TH.docs.save('stop',{name:'景點'+d,day:d,order:1,lat:L[i][0],lng:L[i++][1]},{trip:t.id})}",[LL['2026-12-05'],LL['2026-12-06'],LL['2026-12-14']])
    again('#/album/K',BAD,'ok',50);g.wait_for_timeout(900)
    assert [x.split('（')[0] for x in g.locator('.pw-d b').all_inner_texts()]==['Day1・12/5','Day2・12/6','Day10・12/14'],g.locator('.pw-d b').all_inner_texts()
    for d,n_ in (('2026-12-06',2),('2026-12-14',10)):
        g.click(f'.ph-days [data-day="{d}"]');g.wait_for_timeout(200);g.evaluate("scrollBy(0,500)");g.wait_for_timeout(400);w=g.inner_text('.pw-lab');assert f'景點{n_}' in w and d[5:].lstrip('0').replace('-0','/').replace('-','/') in w,w
    shot('16_order');assert g.evaluate("[...document.querySelectorAll('.pw-t em')].length")==3
    assert not g.errs,g.errs;b.close()
    # 影片：照時間排進照片裡、有長度、按了才播放、換張就停、一起選時不當照片下載
    V=[dict(id='v0',kind='video',day='2026-12-05',t='2026-12-05T08:05:00',src='iPhone',fid='F2',vid='VID0',dur=12.4,w=1920,h=1080),dict(id='v1',kind='video',day='2026-12-05',t='2026-12-05T08:28:00',src='iPhone',fid='F5',vid='VID1',dur=95,w=1080,h=1920)]
    n=len(IT);MAN['videos']=V;MAN['pendingVideos']=3;b,g=start(p);shot=lambda k:g.screenshot(path=O+k+'.png')
    g.route('**/drive.google.com/file/**',lambda r:r.fulfill(body='<body style="margin:0;background:#111;color:#fff;font:20px sans-serif;display:grid;place-items:center;height:100vh">（Google 播放器）</body>',content_type='text/html; charset=utf-8'))
    g.evaluate("TH.go('#/album/K')");g.wait_for_timeout(1000);assert g.locator('.pw-t').count()==n+2;assert g.locator('.pw-t u').all_inner_texts()==['0:12','1:35'];assert '2 部影片' in g.inner_text('.ph-h') and '3 部影片正在準備' in g.inner_text('#view');shot('13_video_wall')
    k=[t.get_attribute('data-i') for t in g.locator('.pw-t:has(u)').all()];g.click(f'.pw-t[data-i="{k[0]}"]');g.wait_for_timeout(600);assert g.locator('.av-play').count()>=1 and not g.locator('.av-if').count() and '下載影片' in g.inner_text('.av-dl');shot('14_video_view')
    q=g.locator('.av-p').nth(int(k[0])).locator('.av-play').bounding_box();g.touchscreen.tap(q['x']+38,q['y']+38);g.wait_for_timeout(700);assert 'VID0/preview' in g.get_attribute('.av-if','src');f=g.locator('.av-if').bounding_box();assert f['y']+f['height']<=g.locator('.av-ba').bounding_box()['y']+2,f;shot('15_video_play')
    g.click(f'.av-f [data-g="{k[1]}"]');g.wait_for_timeout(500);assert not g.locator('.av-if').count(),'換張沒停';shot('16_video_tall')
    g.locator('.av-p').nth(int(k[1])).locator('.av-play').tap();g.wait_for_timeout(500);f=g.locator('.av-if').bounding_box();assert f['y']>=60 and f['y']+f['height']<=g.locator('.av-ba').bounding_box()['y']+2,f
    g.click('.av-x');g.wait_for_timeout(300);g.click('#ph_sel');g.click(f'.pw-t[data-i="{k[0]}"]');assert '已選 1 部影片' in g.inner_text('.pw-bar');shot('17_video_sel');g.click('.pw-bar [data-b=ok]');g.wait_for_timeout(200);assert g.locator('#sheet').is_hidden()
    # 收起來／放回去：程式先收的影片不在牆上，只有可以編輯的人看得到
    g.click('.sheet-x') if g.locator('#sheet').is_visible() else None;assert not g.errs,g.errs;b.close()
    MAN['videos']=V+[dict(V[0],id='v2',t='2026-12-05T08:12:00',vid='VID2',dur=2.4,hide=True,hint='太短')];b,g=start(p);shot=lambda k:g.screenshot(path=O+k+'.png');calls=[];g.expose_function('noteHide',lambda x:calls.append(x))
    g.evaluate("()=>{const f=TH.api;TH.api=async(a,x)=>a==='album.hide'?(await window.noteHide(x),x):f(a,x)}");g.evaluate("TH.go('#/album/K')");g.wait_for_timeout(900);assert g.locator('.pw-t').count()==n+2
    g.click('.pw-t[data-i="0"]');g.wait_for_timeout(400);shot('18_hide_btn');q=[g.locator(x).bounding_box() for x in ('.av-src','.av-hd','.av-dl')];assert q[1]['x']+q[1]['width']<=q[2]['x']+1 and q[2]['x']+q[2]['width']<=390,q
    g.click('.av-hd');g.wait_for_timeout(300);assert '放回' in g.inner_text('.av-hd') and calls[-1]['hide'] is True;g.click('.av-hd');g.wait_for_timeout(300);assert calls[-1]['hide'] is False;g.click('.av-hd');g.wait_for_timeout(300);g.click('.av-x');g.wait_for_timeout(500);assert g.locator('.pw-t').count()==n+1
    g.click('#ph_more');g.wait_for_timeout(300);assert '移除的照片（2）' in g.inner_text('#sheet');shot('19_more');g.click('#ph_hid');g.wait_for_timeout(500);assert g.locator('.pw-t').count()==2;shot('20_hidden');g.click('.pw-t:has(u)');g.wait_for_timeout(400);assert '太短' in g.inner_text('.av-ba');shot('21_hidden_view');g.click('.av-hd');g.wait_for_timeout(300);g.click('.av-x');g.wait_for_timeout(400);assert g.locator('.pw-t').count()==1;g.click('#ph_back');g.wait_for_timeout(400);assert g.locator('.pw-t').count()==n+2
    assert not g.errs,g.errs;print('相簿 通過')
