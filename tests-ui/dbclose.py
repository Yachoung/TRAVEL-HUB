"""Safari 自己關掉資料庫連線：要自動重連；加入時不可以白白用掉邀請碼（使用者 2026-12-26）。python3 tests-ui/dbclose.py"""
from playwright.sync_api import sync_playwright
import subprocess, time, atexit, os, json
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); sv = subprocess.Popen(['node', 'backend/tests/server.js'], stdout=-3, stderr=-3, cwd=R); atexit.register(sv.kill); time.sleep(1)
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(service_workers='block'); used = []
    c.add_init_script("{const o=IDBDatabase.prototype.transaction;window.DBS=new Set();window.BLOCK=0;IDBDatabase.prototype.transaction=function(...a){DBS.add(this);if(window.BLOCK)throw new DOMException('closing','InvalidStateError');return o.apply(this,a)}}")
    g = c.new_page(); errs = []; g.on('pageerror', lambda e: errs.append(str(e)))
    g.route('**/script.google.com/**', lambda r: (used.append(json.loads(r.request.post_data)['api']), r.fulfill(json=dict(ok=True, data=dict(token='T', role='editor', trip='', member='', name='我', tripName='')), headers={'Access-Control-Allow-Origin': '*'})))
    g.goto('http://127.0.0.1:8765/'); g.wait_for_timeout(800)
    g.evaluate("DBS.forEach(d=>d.close())"); assert g.evaluate("TH.meta.set('x',5).then(()=>TH.meta.get('x'))") == 5; print('連線被關掉會自己重連')
    g.evaluate("DBS.forEach(d=>d.close());TH.go('#/join/ABC234')"); g.wait_for_selector('#j_go'); assert used.count('invite.redeem') == 1; print('加入時被關掉照樣成功')
    # 真的一直存不進去：不可以先用掉邀請碼
    used.clear(); g.evaluate("BLOCK=1;TH.go('#/join/XYZ234')"); g.wait_for_selector('text=沒辦法加入'); assert 'invite.redeem' not in used, used
    g.evaluate("BLOCK=0"); g.fill('#j_code', 'XYZ234'); g.click('#j_ok'); g.wait_for_selector('#j_go'); assert used.count('invite.redeem') == 1; print('存不進去時不扣次數，再按一次就好')
    assert not errs, errs; b.close()
