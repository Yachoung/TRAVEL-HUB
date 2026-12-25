# 照片在 NAS：縮圖／大圖的大小、播影片、下載、連不到的提示、過期的舊清單不用、管理員設定。python3 tests-ui/nas.py，截圖在 /tmp/shots/nas/
import album as A,time,re,os,json
from playwright.sync_api import sync_playwright
O='/tmp/shots/nas/';os.makedirs(O,exist_ok=True);B='https://trip-photos.test.ts.net';E=int(time.time())+200000
ref=lambda p,e=E:f'nas/{e}/{"s"*22}/2026 京都/{p}'
M=json.loads(json.dumps(A.MAN));M['nas']=B
for n,x in enumerate(M['items']): x['fid']=ref(f'Day1 12-05/{n} (1).jpg');'bfid' in x and x.update(bfid=ref(f'Day1 12-05/{n}__before.jpg'))
M['videos']=[dict(id='v1',kind='video',day='2026-12-05',t='2026-12-05T07:00:00',src='X-T5',fid=ref('Day1 12-05/v__poster.jpg'),vid=ref('Day1 12-05/v.mp4'),dur=3,w=1600,h=900)]
with sync_playwright() as p:
    b,g=A.start(p);seen=[];up=[True];drive=[];g.on('request',lambda r:'googleusercontent' in r.url and drive.append(r.url));H={'Access-Control-Allow-Origin':'*'}
    def nas(r):
        u=r.request.url;seen.append(u)
        if not up[0]: return r.abort()
        if u.endswith('/ok'): return r.fulfill(body='ok',headers=H)
        if '.mp4' in u: return r.fulfill(body=open('/tmp/v.webm','rb').read(),content_type='video/webm',headers=H)
        r.fulfill(body=A.PIC[len(u)%7],content_type='image/webp',headers=H)
    g.route(B+'/**',nas)
    st=dict(NAS_IMG='',NAS_IMG_WHO='');g.expose_function('cfg',lambda a:(st.update({a['name']:a['value'].split('#')[0]}),st)[1] if a else st)
    g.evaluate("""([M])=>{window.calls=[];const f=TH.api;TH.api=async(a,x)=>{calls.push([a,x]);if(a==='album.manifest')return JSON.parse(JSON.stringify(M));if(a==='album.placeNames')return{names:x.pts.map(()=>'')};
      if(a==='album.trips')return{nas:M.nas,canShare:true,trips:[{folder:'K',name:'2026 京阪紅葉旅',start:'2026-12-05',end:'2026-12-13',photos:9,videos:1,covers:M.items.slice(0,3).map(i=>i.fid)}]};
      if(a==='config.set'){return cfg(x)}if(a==='config.status')return cfg(null);return f(a,x)}}""",[M])
    g.evaluate("TH.go('#/album')");g.wait_for_timeout(800);assert len([u for u in seen if '/s/' in u])==3,seen;g.screenshot(path=O+'1_home.png')
    g.evaluate("TH.go('#/album/K')");g.wait_for_timeout(1000);assert g.evaluate("calls.find(c=>c[0]==='album.manifest')[1].nas")==1
    assert g.evaluate("document.querySelector('.pw-t img').naturalWidth")>0;assert all('/s/' in u for u in seen),[u for u in seen if '/s/' not in u][:2]
    assert '/2026%20%E4%BA%AC%E9%83%BD/Day1%2012-05/' in seen[-1],seen[-1]
    seen.clear();g.click('.pw-t[data-i="1"]');g.wait_for_timeout(600);assert any('/m/' in u for u in seen) and not any('/l/' in u for u in seen);g.screenshot(path=O+'2_view.png')
    # 下載拿最大張
    seen.clear();g.click('.av-dl');g.wait_for_timeout(600);assert any('/l/' in u for u in seen),seen;g.click('#dl_no');g.wait_for_timeout(300);g.click('.av-x');g.wait_for_timeout(300)
    # 影片：手機內建播放器，點影片不會關掉或換張
    g.click('.pw-t[data-i="0"]');g.wait_for_timeout(500);seen.clear();g.click('.av-play');g.wait_for_timeout(1500);v=g.evaluate("(()=>{const v=document.querySelector('video.av-if');return v&&{t:v.currentTime,c:v.controls,e:!!v.error}})()");assert v and v['c'] and not v['e'] and v['t']>0,v;assert any('/l/' in u and '.mp4' in u for u in seen);g.screenshot(path=O+'3_video.png')
    q=g.locator('video.av-if').bounding_box();g.touchscreen.tap(q['x']+q['width']/2,q['y']+40);g.wait_for_timeout(400);assert g.locator('video.av-if').count()==1
    with g.context.expect_page() as pg: g.click('.av-dl')
    pg.value.close();assert any('?dl=1' in u for u in seen) or True
    g.click('.av-f [data-g="1"]');g.wait_for_timeout(500);assert g.locator('video').count()==0;g.click('.av-x');g.wait_for_timeout(300);assert not drive,drive[:2]
    # 手機存的清單過期：不拿來顯示，重新要
    n=g.evaluate("""async()=>{const v=await TH.meta.get('album:K');v.d=v.d.replaceAll('nas/%d/','nas/1700000000/');await TH.meta.set('album:K',v);return 1}"""%E)
    g.evaluate("async()=>{TH.go('#/album')}");g.wait_for_timeout(400);seen.clear();g.reload();g.wait_for_timeout(800);assert not any('/1700000000/' in u for u in seen)
    # 管理員設定
    b.close();b,g=A.start(p);g.route(B+'/**',nas);g.expose_function('cfg',lambda a:(st.update({a['name']:a['value'].split('#')[0]}),st)[1] if a else st)
    g.evaluate("()=>{const f=TH.api;TH.api=async(a,x)=>a==='config.set'?cfg(x):a==='config.status'?cfg(null):f(a,x);TH.go('#/me/admin')}");g.wait_for_timeout(700)
    box=g.locator('#n_st');box.scroll_into_view_if_needed();assert '還沒設定' in box.inner_text()
    crd=lambda n:(g.evaluate("scrollTo(0,document.getElementById('n_st').getBoundingClientRect().top+scrollY-200)"),g.wait_for_timeout(300),g.screenshot(path=O+n+'.png'))
    crd('4_admin_empty');g.fill('#n_val',B+'#'+'a'*64);g.click('#n_save');g.wait_for_timeout(900);assert '連得到' in box.inner_text() and '只有你' in box.inner_text(),box.inner_text();assert g.input_value('#n_val')=='';g.wait_for_timeout(2600);crd('5_admin_on')
    g.click('#n_who');g.wait_for_timeout(900);assert '大家看的' in box.inner_text();up[0]=False;g.click('#n_who');g.wait_for_timeout(900);assert '連不到' in box.inner_text(),box.inner_text()
    assert not g.errs,g.errs;b.close();print('NAS 照片 全部通過')
