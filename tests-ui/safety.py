"""資料安全（2026-12-28 審查 A1、A4～A8、A12、B2）：python3 tests-ui/safety.py。假後端、假資料"""
from playwright.sync_api import sync_playwright
import subprocess, time, os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); O = '/tmp/shots/safety/'; os.makedirs(O, exist_ok=True)
sv = subprocess.Popen(['node', R + '/backend/tests/server.js']); time.sleep(1); U = 'http://127.0.0.1:8765/'
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); errs = []
    def phone(tok):
        c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, service_workers='block'); g = c.new_page(); g.on('pageerror', lambda e: errs.append(str(e))); g.goto(U)
        g.evaluate("t=>TH.settings.set({backendUrl:location.origin+'/exec',token:t,myName:t})", tok); g.goto(U + '?' + tok); g.wait_for_timeout(2500); return g
    g = phone('OWN')
    # A1 表單只送改過的欄位
    T, E = g.evaluate("""async()=>{const t=await TH.docs.save('trip',{name:'四國',stage:'plan',start:'2027-03-01',end:'2027-03-04',city:'高松'});const m=await TH.docs.save('member',{name:'我'},{trip:t.id});const w=await TH.docs.save('member',{name:'她'},{trip:t.id});const e=await TH.docs.save('expense',{title:'晚餐',cat:'food',amt:1000,cur:'TWD',twd:1000,payer:m.id,parts:[m.id,w.id],date:'2027-03-02',status:'paid',note:''},{trip:t.id});await TH.sync.run();return [t.id,e.id]}""")
    g.evaluate("t=>TH.go('#/budget/'+t+'/trip')", T); g.wait_for_selector('[data-ope]'); g.click('[data-ope]'); g.wait_for_timeout(400)
    g.evaluate("async id=>{const d=await TH.docs.get(id);d.v+=1;d.updated+=1;d.data.amt=1500;d.data.twd=1500;d.data.note='加點飲料';await TH.docs.putRemote(d)}", E)
    g.fill('#e_t', '海鮮晚餐'); g.click('#e_s'); g.wait_for_timeout(500); d = g.evaluate("id=>TH.docs.get(id)", E)['data']; print('A1 記帳', d['title'], d['amt'], d['note']); assert d['amt'] == 1500 and d['note'] == '加點飲料' and d['title'] == '海鮮晚餐'
    g.evaluate("t=>TH.go('#/trips/'+t)", T); g.wait_for_timeout(500); ed = g.locator('text=修改').first; ed.click(); g.wait_for_selector('#f_name')
    g.evaluate("async id=>{await TH.docs.patch(id,{plan:{generated:1}})}", T); g.fill('#f_name', '四國行'); g.click('#f_save'); g.wait_for_timeout(500); d = g.evaluate("id=>TH.docs.get(id)", T)['data']; assert d['name'] == '四國行' and d['plan'] == {'generated': 1}, d; print('A1 旅程 ok')
    # 表單開著時那筆被刪：填的內容不能不見
    r = g.evaluate("""async()=>{const s=await TH.docs.save('place',{name:'店',note:''});const doc=await TH.docs.get(s.id);await TH.docs.remove(s.id);const x=await TH.docs.saveForm('place',doc,{...doc.data,note:'要排隊'});return [x.deleted,x.data]}"""); assert r == [False, {'name': '店', 'note': '要排隊'}], r
    # A4 後端不收
    r = g.evaluate("""async()=>{const d=await TH.docs.save('stop',{name:'big',note:'x'.repeat(46000)});const r=await TH.sync.run();return [r,(await TH.docs.get(d.id)).dirty,d.id]}"""); g.wait_for_timeout(200)
    print('A4', r[:2], g.inner_text('#net'), '｜', g.inner_text('#toast')); assert r[0]['failed'] == 1 and r[1] == 1 and '1 筆沒上傳' in g.inner_text('#net') and '資料太大' in g.inner_text('#toast')
    g.evaluate("TH.go('#/trips')"); g.wait_for_timeout(500); g.evaluate("()=>{const t=document.getElementById('toast');t.classList.add('show')}"); g.screenshot(path=O + '1_沒上傳.png')
    g.evaluate("id=>TH.docs.patch(id,{note:''})", r[2]); g.evaluate("()=>TH.sync.run()"); g.wait_for_timeout(200); assert g.inner_text('#net') == '已同步', g.inner_text('#net')
    # A5 同步到一半又改
    r = g.evaluate("""async()=>{await TH.docs.save('stop',{name:'a'});await new Promise(r=>setTimeout(r,100));const o=TH.api;TH.api=async(n,x,y)=>{if(n==='sync.pull')await new Promise(r=>setTimeout(r,3500));return o(n,x,y)};const pr=TH.sync.run();await new Promise(r=>setTimeout(r,500));const e=await TH.docs.save('stop',{name:'同步途中'});await pr;TH.api=o;await new Promise(r=>setTimeout(r,3000));return (await TH.docs.get(e.id)).dirty}"""); print('A5 dirty', r); assert r == 0
    # A6 有衝突、同步途中又打字
    r = g.evaluate("""async()=>{const s=await TH.docs.save('stop',{name:'a',stay:60});await TH.sync.run();const c=await TH.docs.get(s.id),o=TH.api;
      await o('sync.push',{docs:[{...c,dirty:undefined,v:c.v+1,data:{...c.data,stay:30},base:{v:c.v,data:c.data}}]});await TH.docs.patch(s.id,{stay:90});
      TH.api=async(n,x,y)=>{const r=await o(n,x,y);if(n==='sync.push'){TH.api=o;await TH.docs.patch(s.id,{note:'途中打的字'})}return r};await TH.sync.run();const mid=(await TH.docs.get(s.id)).data;await TH.sync.run();const n=await TH.docs.get(s.id);return [mid,n.data,n.dirty,(await TH.docs.list('conflict')).length]}"""); print('A6', r); assert r[0] == r[1] == {'name': 'a', 'stay': 30, 'note': '途中打的字'} and r[2] == 0 and r[3] == 1
    # A7 連線卡住會放棄，下一次照常
    r = g.evaluate("""async()=>{const f=fetch;window.fetch=(u,o)=>new Promise((_,no)=>o.signal&&o.signal.addEventListener('abort',()=>no(new DOMException('','AbortError'))));const a=TH.api,t=Date.now();TH.api=(n,x,y)=>a(n,x,y&&{ms:800});let e='';try{await TH.sync.run()}catch(x){e=x.message}window.fetch=f;TH.api=a;return [e,Date.now()-t,await TH.sync.run()]}"""); print('A7', r); assert '太久' in r[0] and r[1] < 3000 and not r[2].get('busy')
    # A8 同時改同一筆
    r = g.evaluate("""async()=>{const t=await TH.docs.save('stop',{name:'a'});await Promise.all([1,2,3,4,5].map(k=>TH.docs.patch(t.id,{['k'+k]:k})));const d=await TH.docs.get(t.id);return [Object.keys(d.data).length,d.v]}"""); print('A8', r); assert r == [6, 6]
    # A12
    g.evaluate("TH.go('#/me')"); g.wait_for_selector('#s_sync'); g.wait_for_timeout(2500); g.evaluate("()=>{const o=TH.api;TH.api=async(n,x,y)=>{await new Promise(r=>setTimeout(r,1500));return o(n,x,y)};TH.sync.run().then(()=>{TH.api=o})}"); g.wait_for_timeout(300); g.click('#s_sync'); g.wait_for_timeout(300); assert g.inner_text('#toast') == '正在同步，請稍等', g.inner_text('#toast'); g.screenshot(path=O + '2_正在同步.png')
    # A9 收據
    g.wait_for_timeout(2500); r = g.evaluate("""async([t,e])=>{const c=document.createElement('canvas');c.width=c.height=60;c.getContext('2d').fillRect(9,9,30,30);await TH.docs.patch(e,{shots:[c.toDataURL('image/jpeg')]});await TH.sync.run();return (await TH.docs.get(e)).data.shots[0].slice(0,5)}""", [T, E]); assert r == 'priv:', r
    g.evaluate("t=>TH.go('#/budget/'+t+'/trip')", T); g.wait_for_selector('[data-ope]'); g.click('[data-ope]'); g.wait_for_timeout(700); assert g.evaluate("()=>document.querySelector('#e_th img').src.startsWith('data:')"); print('A9 收據看得到'); g.evaluate("TH.sheet.close()")
    # B2 首頁地圖：資料變了就重算、沒變用存的，內容一樣
    r = g.evaluate("""async()=>{await TH.docs.save('trip',{name:'京都',stage:'review',country:'日本',city:'京都',start:'2025-01-01',end:'2025-01-03'});const a=await TH.map.card();let n=0;const c=TH_FOOT.collect;TH_FOOT.collect=(...x)=>{n++;return c(...x)};const b=await TH.map.card();const n1=n;await TH.docs.save('trip',{name:'首爾',stage:'review',country:'韓國',city:'首爾',start:'2024-01-01',end:'2024-01-03'});const d=await TH.map.card();TH_FOOT.collect=c;return [a===b,n1,n,a!==d,/1 個國家/.test(a),/2 個國家/.test(d)]}"""); print('B2', r); assert r == [True, 0, 1, True, True, True]
    assert not errs, errs; print('全部通過')
finally: sv.kill()
