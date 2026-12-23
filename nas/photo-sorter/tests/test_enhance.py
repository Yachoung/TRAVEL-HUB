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
print("自動修圖 全部通過")
