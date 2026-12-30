"""測試同時跑（使用者 2026-12-30 同意）：每支畫面測試各用自己的網路環境，都能用 8765 埠，不會互搶，測試檔不用改。
用法（在儲存庫任何位置都可以）：
  python3 tools/run-tests.py              跑 check-change.js 列出的（跟 origin/main 比）
  python3 tools/run-tests.py ui e2e       只跑指定的
  python3 tools/run-tests.py --all        全部（每月總檢查用；不能單獨跑的會列出來）
  加 -j 1 就是一支一支跑。每支的完整輸出在 /tmp/tests/名稱.log。
沒過的會單獨再跑一次：第二次才過寫「不穩定」，還是沒過才算失敗。有失敗，結束碼 1。
隔離環境連不到外網；要連真的網站的測試不能用這支跑。"""
import glob, os, re, signal, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOG = '/tmp/tests'
SKIP = {'nas': '缺影片素材', 'tmap': '要另外給參數', 'steps': '不能單獨跑', 'faces_art': '是資料', 'keep_data': '是資料'}  # --all 才跳過，指定名稱照跑
SLOW = ['fast', 'hotels', 'ui', 'before']  # 久的先開始，總時間比較短
# 新的網路環境裡沒有網路卡，瀏覽器會以為離線：開 lo，再放一張假的 tap0
NET = r'''
import fcntl, os, socket, struct, sys
f = os.open('/dev/net/tun', os.O_RDWR); os.set_inheritable(f, True)
fcntl.ioctl(f, 0x400454ca, struct.pack('16sH14x', b'tap0', 0x1002))
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
ip = lambda a: struct.pack('16sHH4s8x', b'tap0', socket.AF_INET, 0, socket.inet_aton(a))
fcntl.ioctl(s, 0x8916, ip('10.9.9.2')); fcntl.ioctl(s, 0x891c, ip('255.255.255.0'))
for n in (b'lo', b'tap0'): fcntl.ioctl(s, 0x8914, struct.pack('16sh14x', n, 0x41))
os.execvp(sys.argv[1], sys.argv[1:])
'''


def sh(cmd, timeout):
    """跑一個指令；逾時連同它開的假後端、瀏覽器一起關掉。"""
    p = subprocess.Popen(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)
    try:
        out = p.communicate(timeout=timeout)[0]; return p.returncode, out
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, signal.SIGKILL); return 124, (p.communicate()[0] or '') + '\n逾時 %d 秒' % timeout


def isolated():
    try: return sh(['unshare', '-n', sys.executable, '-c', NET, 'true'], 20)[0] == 0
    except OSError: return False


def one(name, iso):
    t = time.time(); f = 'tests-ui/%s.py' % name
    if not os.path.exists(os.path.join(ROOT, f)): rc, out = 1, '沒有這支測試：' + f
    else: rc, out = sh((['unshare', '-n', sys.executable, '-c', NET] if iso else []) + ['python3', f], 400)
    with open('%s/%s.log' % (LOG, name), 'w') as h: h.write(out)
    return name, rc, time.time() - t, out


def main(a):
    os.makedirs(LOG, exist_ok=True); j = 6; t0 = time.time()
    if '-j' in a: i = a.index('-j'); j = int(a[i + 1]); a = a[:i] + a[i + 2:]
    if '--all' in a:
        names = sorted(os.path.basename(f)[:-3] for f in glob.glob(ROOT + '/tests-ui/*.py'))
        print('沒跑：' + '、'.join('%s（%s）' % (n, SKIP[n]) for n in names if n in SKIP)); names = [n for n in names if n not in SKIP]
    elif a: names = list(dict.fromkeys(a))
    else:
        rc, out = sh(['node', 'tools/check-change.js'], 60); print(out.strip() + '\n')
        if rc not in (0, 1) or 'Error' in out: print('check-change.js 沒跑成功，先處理'); return 1
        names = re.findall(r'^- python3 tests-ui/(\w+)\.py$', out, re.M)
    rc, out = sh(['bash', '-c', 'node --test backend/tests/*.test.js'], 300); bad = rc != 0
    n = re.search(r'^\D*pass (\d+)', out, re.M); print('後端和算法：' + ('沒過\n' + out[-3000:] if bad else '通過 %s 項' % (n[1] if n else '?')))
    iso = j > 1 and isolated()
    if j > 1 and not iso and len(names) > 1: print('這裡不能隔離網路，改成一支一支跑')
    names.sort(key=lambda n: SLOW.index(n) if n in SLOW else 99)
    with ThreadPoolExecutor(j if iso else 1) as ex: R = list(ex.map(lambda n: one(n, iso), names))
    ok, shaky, fail = [], [], []
    for r in R: (ok if r[1] == 0 else fail).append(r)
    for r in list(fail):
        again = one(r[0], iso)
        if again[1] == 0: fail.remove(r); shaky.append(r)
    if names: print('畫面：通過 %d、不穩定 %d、失敗 %d　%s' % (len(ok), len(shaky), len(fail), ' '.join('%s %.0fs' % (r[0], r[2]) for r in R)))
    for t, L in (('不穩定（第二次才過，第一次的訊息）', shaky), ('失敗', fail)):
        for r in L: print('\n== %s：%s\n%s' % (t, r[0], r[3].strip()[-1200:]))
    print('總共 %.0f 秒' % (time.time() - t0)); return 1 if bad or fail else 0


if __name__ == '__main__': sys.exit(main(sys.argv[1:]))
