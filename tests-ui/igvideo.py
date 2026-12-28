"""IG 連結＋螢幕錄影＋截圖：影片在手機裡拆成畫面和聲音；斷線後照樣拿到結果（使用者 2026-12-28）。python3 tests-ui/igvideo.py，要有 ffmpeg，截圖在 /tmp/shots/ig/"""
import album as A, os, subprocess, json, base64
from playwright.sync_api import sync_playwright
O = '/tmp/shots/ig/'; os.makedirs(O, exist_ok=True); V = '/tmp/reel.webm'; F = '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc'
T = lambda s, w: f"drawtext=fontfile={F}:text='{s}':fontsize=44:fontcolor=white:box=1:boxcolor=black@.6:x=60:y=1000:enable='{w}'"
if not os.path.exists(V): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=590x1280:d=12:r=30', '-f', 'lavfi', '-i', 'sine=440:d=12', '-vf', T('門票只要200元日幣', 'lt(t,4)') + ',' + T('搭船遊護城河', 'gte(t,4)'), '-c:v', 'libvpx', '-b:v', '2M', '-c:a', 'libvorbis', V], check=True)
S = '/tmp/shot.png'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x1a1d21:s=1186x2576', '-frames:v', '1', S], check=True)
C = lambda n: [dict(gid='g' + n, gname=n, addr='香川縣高松市', lat=34.35, lng=134.05, status='OPERATIONAL')]
R = dict(**{'from': ['影片畫面', '影片聲音', '截圖']}, meta=dict(title='高松 5 個必去景點', url='https://www.instagram.com/reel/DU6-KZ-k_Mh/', vid='', channel='', thumb=''), model='gemini', summary='介紹高松市區和屋島的景點。', city='高松', country='日本',
    points=[dict(t='0:02', text='玉藻公園門票 200 日圓'), dict(t='0:06', text='可以搭船遊護城河')], places=[dict(name='玉藻公園', local='玉藻公園', city='高松', type='景點', why='海邊的城跡，可以搭船遊護城河', items='', tips='門票 200 日圓', t='0:02', src='都有', cands=C('史跡高松城跡 玉藻公園')), dict(name='Cafe Terrace Greco', local='カフェテラス グレコ', city='高松', type='咖啡甜點', why='', items='', tips='', t='', src='截圖', cands=C('カフェテラス グレコ'))], souvenirs=[], transport=[])
MOCK = """R=>{window.__c=[];TH._jobNap=300;const f=TH.api;TH.api=async(a,x)=>{if(a==='video.analyze'||a==='web.analyze'){__c.push([a,x]);if(window.__mode==='drop')throw new TypeError('Load failed');if(window.__mode==='bad')throw new Error('這則貼文讀不到文字');return R}
 if(a==='job.get'){__c.push([a,x]);window.__n=(window.__n||0)+1;return __n<3?{state:'run'}:{state:'done',data:R}}return f(a,x)}}"""
with sync_playwright() as p:
    b, g = A.start(p, 393, 852); g.set_default_timeout(60000); g.evaluate(MOCK, R); g.evaluate("TH.go('#/explore/video')"); g.wait_for_selector('#v_url')
    assert g.is_hidden('#v_ig'); g.fill('#v_url', 'https://www.instagram.com/reel/DU6-KZ-k_Mh/'); assert g.is_visible('#v_ig'); g.fill('#v_hint', '高松'); g.screenshot(path=O + '1_貼連結.png')
    # 只有連結讀不到：直接說要加什麼
    g.evaluate("window.__mode='bad'"); g.click('#v_go'); g.wait_for_function("/螢幕錄影和貼文截圖/.test(document.querySelector('#v_msg').textContent)")
    # 影片＋截圖，中途斷線
    g.evaluate("window.__mode='drop'"); g.set_input_files('#v_file', V); g.set_input_files('#v_shots', [S, S]); assert g.is_hidden('#v_ig'); g.screenshot(path=O + '2_選好.png')
    g.click('#v_go'); g.wait_for_function("location.hash.startsWith('#/explore/video/src')||location.hash.split('/').length>3"); g.wait_for_timeout(500)
    a = g.evaluate("(()=>{const x=__c.filter(c=>c[0]==='video.analyze').pop()[1];return {n:x.frames.length,t:x.frames.map(f=>f.t),shots:x.shots.length,kb:JSON.stringify(x).length/1e3|0,audio:(x.audio||'').length,job:x._job,f0:x.frames[0].u,file:!!x.file}})()")
    print('畫面 %d 張、聲音 %d KB、截圖 %d 張，共送出 %d KB' % (a['n'], a['audio'] / 1e3, a['shots'], a['kb'])); assert 10 <= a['n'] <= 13 and a['shots'] == 2 and a['audio'] > 3e5 and len(a['job']) == 32 and not a['file'] and a['kb'] < 8000, a['t']
    open(O + 'frame.jpg', 'wb').write(base64.b64decode(a['f0'].split(',')[1])); j = g.evaluate("__c.filter(c=>c[0]==='job.get').map(c=>c[1].id)"); assert len(j) == 3 and set(j) == {a['job']}; assert g.evaluate("__c.filter(c=>c[0]==='video.analyze').length") == 1
    t = g.inner_text('#view'); assert '這次看了：影片畫面、影片聲音、截圖' in t and '只有截圖提到' in t and '門票 200 日圓' in t; g.screenshot(path=O + '3_結果.png', full_page=True)
    # 只有截圖：結果頁要說沒有影片內容
    g.evaluate("R=>{window.__mode='';TH._r=1;const f=TH.api;TH.api=async(a,x)=>a==='video.analyze'?{...R,from:['截圖']}:f(a,x)}", R); g.evaluate("TH.go('#/explore/video')"); g.wait_for_selector('#v_url'); g.set_input_files('#v_shots', S); g.click('#v_go'); g.wait_for_function("/沒有影片內容/.test(document.querySelector('#view').textContent)")
    assert not g.errs, g.errs; b.close(); print('全部通過')
