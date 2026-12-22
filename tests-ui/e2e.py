from playwright.sync_api import sync_playwright
import subprocess,time,json,urllib.request
sv=subprocess.Popen(['node','backend/tests/server.js'],cwd=__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__))));time.sleep(1)
U='http://127.0.0.1:8765/'
try:
  with sync_playwright() as p:
    b=p.chromium.launch();errs=[]
    def phone(tok):
        c=b.new_context(viewport={'width':390,'height':844},service_workers='block');g=c.new_page();g.on('pageerror',lambda e:errs.append(str(e)));g.goto(U)
        g.evaluate("t=>TH.settings.set({backendUrl:location.origin+'/exec',token:t,myName:t})",tok);g.reload();g.wait_for_timeout(300);return c,g
    c1,a=phone('OWN');c2,w=phone('ED')
    run="()=>TH.sync.run()"
    get="id=>TH.docs.get(id)"
    ids=a.evaluate("""async()=>{const t=await TH.docs.save('trip',{name:'測試',stage:'plan'});const s=await TH.docs.save('stop',{name:'圖書館',stay:60,arrive:'10:45'},{trip:t.id});await TH.docs.save('person',{name:'太太',role:'editor'},{trip:null});return [t.id,s.id]}""")
    a.evaluate(run);w.evaluate(run)
    print('太太看得到親友:',w.evaluate("()=>TH.docs.list('person').then(x=>x.map(y=>y.data.name))"))
    sid=ids[1]
    ed="async([id,p])=>{const d=await TH.docs.get(id);await TH.docs.save('stop',{...d.data,...p},{id})}"
    c2.set_offline(True);c1.set_offline(True)
    w.evaluate(ed,[sid,{'stay':30}]);w.evaluate(ed,[sid,{'note':'電梯'}]);a.evaluate(ed,[sid,{'arrive':'11:15'}])
    c1.set_offline(False);a.evaluate(run);c2.set_offline(False);w.wait_for_timeout(200);w.evaluate(run);w.wait_for_timeout(2500);a.evaluate(run)
    da,dw=a.evaluate(get,sid),w.evaluate(get,sid)
    print('合併後 我:',da['data'],'太太:',dw['data'],'dirty',da['dirty'],dw['dirty']);assert da['data']==dw['data'] and da['data']['stay']==30 and da['data']['arrive']=='11:15'
    a.evaluate(ed,[sid,{'stay':90}]);w.evaluate(ed,[sid,{'stay':45}]);a.evaluate(run);w.evaluate(run);w.wait_for_timeout(400)
    dw=w.evaluate(get,sid);print('同欄位:',dw['data']['stay'],'dirty',dw['dirty'],'toast:',w.inner_text('#toast'))
    docs=json.loads(urllib.request.urlopen(U+'_docs').read());print('conflict:',[d['data']['fields'] for d in docs if d['kind']=='conflict'],'雲端殘留 base:',any('base' in d for d in docs))
    # 送出途中又改
    r=a.evaluate("""async id=>{const d=await TH.docs.get(id);await TH.docs.save('stop',{...d.data,a:1},{id});const o=TH.api;TH.api=async(n,x)=>{const r=await o(n,x);if(n==='sync.push'){TH.api=o;const c=await TH.docs.get(id);await TH.docs.save('stop',{...c.data,b:2},{id})}return r};await TH.sync.run();await TH.sync.run();return TH.docs.get(id)}""",sid)
    print('送出途中又改:',r['data'],r['dirty']);assert r['data']['b']==2 and r['dirty']==0
    for h in['#/trips','#/trips/'+ids[0],'#/plan/'+ids[0],'#/explore','#/me','#/me/people','#/album','#/watch']:
        a.evaluate("h=>{location.hash=h}",h);a.wait_for_timeout(350);t=a.inner_text('#view');assert '畫面出錯' not in t,(h,t)
    print('頁面都正常，錯誤:',errs)
finally: sv.kill()
