"""自動修圖 v3：python3 tests/test_enhance.py（不用人臉模型）"""
import datetime as dt, hashlib, json, logging, os, sys, tempfile
from pathlib import Path
from zoneinfo import ZoneInfo
import numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import cull, display, enhance as E
import photo_sorter as ps

class NoFace:
    def __init__(self, *_): pass
    def detect(self, *_, **__): return np.zeros((0, 5), np.float32)
cull.ensure_models, cull.FaceModel = lambda *a: None, NoFace
log = logging.getLogger("t")

# 日落（大阪 12/9 約 16:48）
el = lambda h, m: E.sun_elevation(dt.datetime(2026, 12, 9, h, m, tzinfo=ZoneInfo("Asia/Tokyo")), 34.7, 135.5)
assert 30 < el(12, 0) < 34 and 0 < el(16, 30) < 4 and el(17, 26) < -5, (el(12, 0), el(16, 30), el(17, 26))

tmp = Path(tempfile.mkdtemp()); day = tmp / "photo" / "測試" / "Day1 12-11 京都"; day.mkdir(parents=True)
rng = np.random.default_rng(1)
warm = np.clip(rng.normal((200, 140, 70), 12, (600, 800, 3)), 0, 255).astype(np.uint8)       # 黃光 → 會修
flat = np.full((600, 800, 3), 128, np.uint8)                                                   # 灰卡 → 幾乎不用修
neon = np.full((600, 800, 3), (110, 20, 220), np.uint8)                                        # 彩色燈光 → 不動
name = lambda i: f"12-11_1200{i:02d}_粗勇_IMG_{i}"
def put(i, a): Image.fromarray(a).save(day / f"{name(i)}.jpg", quality=95)
for i, a in {1: warm, 2: warm, 3: neon, 4: warm}.items(): put(i, a)
for i in (1, 3): Image.fromarray(flat).save(day / f"{name(i)}_edit.jpg")                       # 舊的修圖版
orig = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in day.iterdir() if "_edit" not in p.name}
old = {i: (day / f"{name(i)}_edit.jpg").read_bytes() for i in (1, 3)}
(tmp / "trips.json").write_text(json.dumps({"trips": [{"id": "t", "name": "測試", "folder": "測試", "start": "2026-12-11", "end": "2026-12-12",
                                                       "timezone": "Asia/Tokyo"}]}), encoding="utf-8")
trips = ps.load_trips(tmp / "trips.json")[1]
st = tmp / "state"; st.mkdir()
run = lambda ex=True, **k: E.run_enhance([day], k, st, tmp, ex, log, ps, trips)
dcfg = {"output_root": str(tmp / "photo"), "trips_file": str(tmp / "trips.json"), "display_root": str(tmp / "display"), "state_dir": str(st)}
show = lambda: display.run_display(dcfg, tmp, ps, True, log)
ed = lambda i: day / f"{name(i)}_edit.jpg"
show()
before = {p.name for p in day.iterdir()}
assert len(run(False)) == 4 and {p.name for p in day.iterdir()} == before and not list(st.glob("retouch*")), "試跑不動檔案"
assert len(run(max_per_run=2)) == 2                                   # 分兩晚做：第二晚舊的仍要重修
r = run(); assert len(r) == 2, r
assert ed(1).read_bytes() != old[1] and ed(2).exists() and ed(4).exists()
assert not ed(3).exists(), "彩色燈光：舊修圖版拿掉、改用原檔"
bk = {p.name: p.read_bytes() for p in (st / "old_edits").rglob("*.jpg")}
assert bk == {ed(1).name: old[1], ed(3).name: old[3]}, "舊的要先備份"
assert orig == {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in day.iterdir() if "_edit" not in p.name}, "原檔不能變"
assert run() == []
show(); m = {Path(e["file"]).stem: e for e in json.loads((tmp / "display/測試/manifest.json").read_text(encoding="utf-8"))["items"]}
assert m[name(1)]["edited"] and not m[name(3)]["edited"]
px = np.asarray(Image.open(tmp / "display/測試" / m[name(3)]["file"]))[300, 400]; assert px[2] > 180 and px[1] < 60, "展示版要改回原檔"
# 家人手動修的：新放的、蓋掉自動版的，都不動；換標準也不動
put(5, warm); Image.fromarray(neon).save(ed(5)); Image.fromarray(neon).save(ed(2)); hand = {i: ed(i).read_bytes() for i in (2, 5)}
assert run() == []
std = E.load_standard(); E.load_standard = lambda: {**std, "style": "next"}
done = {x["file"] for x in run()}; assert done == {f"{name(i)}.jpg" for i in (1, 3, 4)}, done
assert all(ed(i).read_bytes() == b for i, b in hand.items()), "手動修的不能動"
# 30 天後才清舊檔
d = st / "old_edits" / f"{dt.date.today() - dt.timedelta(days=40)}"; d.mkdir(); run(); assert not d.exists() and any((st / "old_edits").iterdir())

# 修到一半被系統停掉：別張照樣做完；同一張停兩次就跳過，之後也不再試；修好的都有記到
E.load_standard = lambda: std
day2 = tmp / "photo" / "測試" / "Day2 12-12 大阪"; day2.mkdir(); st2 = tmp / "state2"; st2.mkdir()
for i in range(1, 8): Image.fromarray(warm).save(day2 / f"12-12_1200{i:02d}_粗勇_IMG_{i}.jpg", quality=95)
class Killed(BaseException): pass
real, bad = E.enhance, {"n": 0}
def boom(img, *a):
    if Path(st2 / "retouch_now.txt").read_text(encoding="utf-8").endswith("IMG_3.jpg"): bad["n"] += 1; raise Killed
    return real(img, *a)
E.enhance = boom
class RC:
    def __init__(self, c): self.returncode = c
def fake(cmd, timeout=None):
    try: return RC(E._worker(Path(cmd[-1])))
    except Killed: return RC(-9)
sys.modules["enhance"], E.subprocess = E, type("S", (), {"run": staticmethod(fake), "TimeoutExpired": __import__("subprocess").TimeoutExpired})
iso = lambda: E.run_isolated([day2], {"workers": 1}, st2, tmp, log, tmp / "trips.json", chunk=2)
r = iso(); ok = [x for x in r if x["status"] == "已修圖"]
assert len(ok) == 6 and bad["n"] == 2 and len(list(day2.glob("*_edit.jpg"))) == 6, (r, bad)
assert sum("中斷" in x["actions"] for x in r) == 1 and len(json.loads((st2 / "retouch_state.json").read_text(encoding="utf-8"))["done"]) == 6
assert not [x for x in iso() if x["status"] == "已修圖"] and bad["n"] == 2 and not list(st2.glob("retouch_[jrn]o*"))
E.enhance = real
# 收工時間：剩不到 3 小時就不再修（留給展示版和認臉），也不會卡在重開；還夠就照修
import os, time
day3 = tmp / "photo" / "測試" / "Day3 12-13 大阪"; day3.mkdir(); st3 = tmp / "state3"; st3.mkdir()
for i in (1, 2): Image.fromarray(warm).save(day3 / f"12-13_12000{i}_粗勇_IMG_{i}.jpg", quality=95)
iso3 = lambda: E.run_isolated([day3], {}, st3, tmp, log, tmp / "trips.json")
os.environ["SORTER_STOP"] = str(time.time() + E.LEAVE_SEC - 60); assert iso3() == [] and not list(day3.glob("*_edit.jpg"))
os.environ["SORTER_STOP"] = str(time.time() + E.LEAVE_SEC + 600); assert len(iso3()) == 2
del os.environ["SORTER_STOP"]
# 同時修兩張：真的有同時、大檔一次一張、結果跟一次一張一模一樣；中斷時不會冤枉到旁邊那張
import threading
day4 = tmp / "photo" / "測試" / "Day4 12-14 大阪"; day4.mkdir()
for i in range(1, 9): Image.fromarray(np.roll(warm, i * 40, 1)).save(day4 / f"12-14_12000{i}_粗勇_IMG_{i}.jpg", quality=95)
gate, now_n, top = threading.Lock(), [0], [0]
def slow(img, *a):
    with gate: now_n[0] += 1; top[0] = max(top[0], now_n[0])
    time.sleep(.1)
    try: return real(img, *a)
    finally:
        with gate: now_n[0] -= 1
def go(n, mp=None):
    top[0] = 0; s = tmp / f"state4_{n}_{mp}"; s.mkdir()
    for f in day4.glob("*_edit.jpg"): f.unlink()
    keep = E._megapixels
    if mp: E._megapixels = lambda p: mp
    r = E.run_enhance([day4], {"workers": n}, s, tmp, True, log, ps, trips); E._megapixels = keep
    d = json.loads((s / "retouch_state.json").read_text(encoding="utf-8"))["done"]
    return len(r), len(d), top[0], {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in day4.glob("*_edit.jpg")}
import datetime as dt2
assert [E.quiet(dt2.datetime(2026, 12, 28, h, m)) for h, m in ((8, 29), (8, 30), (13, 44), (13, 45))] == [False, True, True, False] and not E.quiet(dt2.datetime(2026, 12, 27, 10))
rq = E.quiet; E.enhance = slow; E.quiet = lambda now=None: True; assert go(2, 1)[:3] == (8, 8, 1); E.quiet = lambda now=None: False   # 盤中一次一張
one, two, big = go(1), go(2), go(2, 40)
assert one[:3] == (8, 8, 1) and two[:3] == (8, 8, 2) and big[:3] == (8, 8, 1) and one[3] == two[3] == big[3] and len(one[3]) == 8, (one[:3], two[:3], big[:3])
# 大小不一的照片修完，剩下的大檔要排得進去（12/27 小數誤差卡了一整天）；卡住也會在收工後停掉
import signal
def late(*a): raise SystemExit("排隊卡住")
signal.signal(signal.SIGALRM, late); keep = E._megapixels
for q in (False, True):                                 # 盤中也不能卡
    signal.alarm(40); st6 = tmp / f"state6_{q}"; st6.mkdir(); E.BIG_MP = 30; E.quiet = lambda now=None: q and len(list(day4.glob("*_edit.jpg"))) >= 6
    for f in day4.glob("*_edit.jpg"): f.unlink()
    E._megapixels = lambda p: 40 if p.stem[-1] in "78" else (24.385536, 3.145728)[int(p.stem[-1]) % 2]
    assert len(E.run_enhance([day4], {}, st6, tmp, True, log, ps, trips)) == 8; signal.alarm(0)
E._megapixels, E.BIG_MP = keep, 50; E.quiet = lambda now=None: False
rs_, runs = E.subprocess.run, []
def hang(*a, timeout, **k): runs.append(timeout); raise E.subprocess.TimeoutExpired("x", timeout)
E.subprocess.run = hang; os.environ["SORTER_STOP"] = str(time.time() + 60)
assert E.run_isolated([day4], {}, tmp / "state6_True", tmp, log, tmp / "trips.json") == [] and len(runs) == 10 and all(1800 < t < 1861 for t in runs), runs
E.subprocess.run = rs_; del os.environ["SORTER_STOP"]
st5 = tmp / "state5"; st5.mkdir(); target = np.asarray(Image.open(day4 / "12-14_120003_粗勇_IMG_3.jpg"))[:, :, ::-1]; hit = [0]
def boom2(img, *a):
    if np.array_equal(img, target): hit[0] += 1; raise Killed
    return slow(img, *a)
E.enhance = boom2
for f in day4.glob("*_edit.jpg"): f.unlink()
r = E.run_isolated([day4], {}, st5, tmp, log, tmp / "trips.json")
assert hit[0] == 2 and len(list(day4.glob("*_edit.jpg"))) == 7 and sum("中斷" in x["actions"] for x in r) == 1, (hit, r)
E.enhance = real; E.quiet = rq
assert (st5 / 'retouch_left').read_text() == '1' or (st5 / 'retouch_left').read_text() == '0'
# 大頭照：記憶體不跟著臉變大，亮度結果跟小圖一致
import resource
p = np.zeros((106, 2), np.float32)
def el2(x, y, a, b, n, e=2 * np.pi): t = np.linspace(0, e, n); return np.stack([.5 + x * .4 + a * .4 * np.cos(t), .5 + (y + b * np.sin(t)) * .54], 1)
p[:33] = el2(0, 0, .5, .5, 33, np.pi)
for s, q in ((slice(33, 43), el2(-.2, -.1, .09, .03, 10)), (slice(87, 97), el2(.2, -.1, .09, .03, 10)), (slice(43, 52), el2(-.2, -.2, .12, .02, 9)),
             (slice(97, 106), el2(.2, -.2, .12, .02, 9)), (slice(52, 72), el2(0, .28, .15, .05, 20)), (slice(72, 87), el2(0, .08, .08, .08, 15))): p[s] = q
face = np.full((1500, 1500, 3), (110, 150, 205), np.uint8); face[:, :750] = (face[:, :750] * .6).astype(np.uint8)
import cv2
rs = []
for n in (1500, 5000):
    im = cv2.resize(face, (n, n)); m0 = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    r = E.retouch_face(im, p * n, 65, std["face"], True); rs.append((r, cv2.resize(im, (500, 500), interpolation=cv2.INTER_AREA).astype(int)))
    used = (resource.getrusage(resource.RUSAGE_SELF).ru_maxrss - m0) / 1024
assert used < 450, used
assert abs(rs[0][0][1] - rs[1][0][1]) < 1 and np.abs(rs[0][1] - rs[1][1]).mean() < 1, (rs[0][0], rs[1][0], np.abs(rs[0][1] - rs[1][1]).mean())
print("自動修圖 全部通過")
