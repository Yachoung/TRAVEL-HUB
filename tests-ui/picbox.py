"""舊的照片暫存（Cache Storage）搬到新的：不重抓、一張不少、中途關掉會接著搬。python3 tests-ui/picbox.py"""
import base64, album as A, keep_data as K
from playwright.sync_api import sync_playwright
SEED = """async([n,b64])=>{const b=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));await TH.picBox.clear();localStorage.removeItem('th-picbox-moved');const c=await caches.open('th-photos');
 const l=[...Array(n)].map((_,i)=>'https://photo.local/s/K/Day1/'+i+'.jpg').concat([0,1,2].map(j=>'https://photo.local/s/K/Day1/c'+j+'.jpg'));
 for(let i=0;i<l.length;i+=50)await Promise.all(l.slice(i,i+50).map(k=>c.put(k,new Response(new Blob([b],{type:'image/webp'}),{headers:{'Content-Type':'image/webp','x-at':String(Date.now())}}))))}"""
with sync_playwright() as p:
    b, g = A.start(p, 1200, 900); req = []; g.route('**/nas.test/**', lambda r: (req.append(r.request.url), r.fulfill(body=A.PIC[0], content_type='image/webp', headers={'Access-Control-Allow-Origin': '*'})))
    pic = base64.b64encode(A.PIC[0]).decode(); g.evaluate(SEED, [300, pic]); g.reload(); g.evaluate(K.SET, K.data(1999999999)); req.clear()
    g.evaluate("TH.go('#/album')"); g.wait_for_function(K.OK, arg='.cover img'); g.evaluate("TH.go('#/album/K')"); g.wait_for_selector('.pw-t'); g.wait_for_function(K.OK, arg='.pw-t img')
    assert not req, req[:3]; print('還沒搬也看得到，抓 0 張')
    g.evaluate("TH.go('#/me')"); g.evaluate(SEED, [300, pic]); g.reload()
    g.evaluate("()=>{TH.picBox.move((n)=>{window.N=n})}"); g.wait_for_function("window.N>=40"); g.reload(); n = g.evaluate("async()=>(await TH.picBox.urls()).size"); assert 40 <= n < 303, n
    assert g.evaluate("caches.has('th-photos')"); r = g.evaluate("async()=>[await TH.picBox.move(),(await TH.picBox.urls()).size,await caches.has('th-photos')]"); assert r == [True, 303, False], r; print('搬到 %d 張時關掉，再開接著搬完 303 張，舊的才刪' % n)
    g.reload(); g.evaluate(K.SET, K.data(1999999999)); req.clear(); g.evaluate("TH.go('#/album/K')"); g.wait_for_selector('.pw-t'); g.wait_for_function(K.OK, arg='.pw-t img'); g.wait_for_timeout(2500); assert not req, req[:3]
    g.evaluate("TH.go('#/me')"); g.wait_for_function("(document.querySelector('#s_pics')||{textContent:''}).textContent.includes('303 張')", timeout=3000); print('搬完重開抓 0 張；「我」頁顯示 303 張')
    # 只留最新的
    assert g.evaluate("async()=>{await TH.picBox.trim([['/s/',200,50]]);return (await TH.picBox.urls()).size}") == 150; print('超過上限會丟舊的'); b.close()
