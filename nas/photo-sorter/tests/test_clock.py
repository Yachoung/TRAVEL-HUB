"""相機時鐘檢查（不需要真照片，用隨機紋理當「場景」）：python3 tests/test_clock.py

模擬三天：
  12/11 相機時間正確（EXIF +08:00 換算後跟手機同步）           → 正確
  12/12 相機已改日本時間但 EXIF 還寫 +08:00（多算 1 小時）     → −60 分
  12/13 App 壓縮過、沒有 EXIF 的相機照片，檔名少加 1 小時      → +60 分（靠編號相鄰的有 EXIF 照片）
"""
import datetime as dt
import json
import logging
import shutil
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import clock_check
import photo_sorter as ps

rng = np.random.default_rng(1)
tmp = Path(tempfile.mkdtemp())
root = tmp / "photo" / "測試旅程"


def scene(seed):
    """一個場景：隨機方塊＋圓，夠多角點讓 SIFT 抓得到。"""
    r = np.random.default_rng(seed)
    img = np.full((800, 1200, 3), 128, np.uint8)
    import cv2
    for _ in range(120):
        x, y = r.integers(0, 1150), r.integers(0, 750)
        c = tuple(int(v) for v in r.integers(0, 255, 3))
        if r.random() < .5:
            cv2.rectangle(img, (x, y), (x + r.integers(10, 90), y + r.integers(10, 90)), c, -1)
        else:
            cv2.circle(img, (x, y), int(r.integers(5, 40)), c, -1)
    return img


def view(img, k, aspect):
    """另一台相機看同一個場景：小角度透視變形＋不同長寬比。"""
    import cv2
    h, w = img.shape[:2]
    d = 30 + 10 * k
    src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    dst = np.float32([[d, d / 2], [w - d / 3, 0], [w, h - d], [d / 2, h]])
    out = cv2.warpPerspective(img, cv2.getPerspectiveTransform(src, dst), (w, h))
    nh = int(w / aspect)
    y0 = max(0, (h - nh) // 2)
    return out[y0:y0 + nh] if nh <= h else cv2.resize(out, (w, nh))


def save(day_dir, t, src, core, arr, make=None, model=None, off=None, raw=None):
    day_dir.mkdir(parents=True, exist_ok=True)
    p = day_dir / f"{t.month}-{t.day}_{t:%H%M%S}_{src}_{core}.jpg"
    ex = Image.Exif()
    if make:
        ex[271], ex[272] = make, model
        sub = ex.get_ifd(0x8769)
        sub[36867], sub[36881] = raw.strftime("%Y:%m:%d %H:%M:%S"), off
    Image.fromarray(arr[:, :, ::-1]).save(p, exif=ex.tobytes() if make else b"", quality=90)
    return p


H = dt.timedelta(hours=1)
for day, mode in ((11, "ok"), (12, "jst"), (13, "noexif")):
    dd = root / f"Day{day - 10} 12-{day}"
    for i in range(6):
        truth = dt.datetime(2026, 12, day, 10, 0, 17) + dt.timedelta(minutes=8 * i, seconds=13 * i)   # 秒數不能都是整數，否則會被當成推估時間
        sc = scene(day * 100 + i)
        # 手機（EXIF 有正確時區）：同場景晚 2 分鐘拍
        tp = truth + dt.timedelta(minutes=2)
        save(dd, tp, "媽媽", f"IMG_{day}{i:02d}", view(sc, 0, 4 / 3), "Apple", "iPhone 15", "+09:00", tp)
        num = f"DSCF{day}{i:02d}"
        if mode == "ok":
            save(dd, truth, "粗勇", num, view(sc, 2, 1.5), "FUJIFILM", "X-T5", "+08:00", truth - H)
        elif mode == "jst":
            save(dd, truth + H, "粗勇", num, view(sc, 2, 1.5), "FUJIFILM", "X-T5", "+08:00", truth)
        else:
            # 只有第一張有 EXIF（且時間正確），其他是 App 壓縮版：沒 EXIF、檔名少 1 小時；只有它跟場景 0 有手機照片可比
            if i == 0:
                save(dd, truth, "粗勇", num, view(sc, 2, 1.5), "FUJIFILM", "X-T5", "+08:00", truth - H)
            else:
                save(dd, truth - H, "粗勇", num, view(scene(999 + i), 2, 1.5))

# 重複：12/11 第一張單眼照片另有 App 壓縮副本（沒 EXIF、時間少 1 小時、較小）和一份「(1)」
import cv2 as _cv2
src = sorted((root / "Day1 12-11").glob("*_粗勇_DSCF1100.jpg"))[0]
small = _cv2.resize(_cv2.imread(str(src)), None, fx=0.6, fy=0.6)
_cv2.imwrite(str(root / "Day1 12-11" / "12-11_090017_App_DSCF1100.jpg"), small)
shutil.copy(src, src.with_name(src.stem + " (1).jpg"))

# 12/14：時間本來就是推估的（v2.2 內插，秒數都是 0），真實時間比檔名晚 37 分 → 用同場景手機照片的時間
dd = root / "Day5 12-14"
for i in range(5):
    truth = dt.datetime(2026, 12, 14, 14, 5, 41) + dt.timedelta(minutes=9 * i, seconds=7 * i)
    sc = scene(1400 + i)
    save(dd, truth, "媽媽", f"IMG_14{i:02d}", view(sc, 0, 4 / 3), "Apple", "iPhone 15", "+09:00", truth)
    save(dd, dt.datetime(2026, 12, 14, 13, 30 + i, 0), "粗勇", f"DSCF14{i:02d}", view(sc, 2, 1.5))

trips = {"cameras": [{"match": {"make": "FUJIFILM", "model": "X-T5"}, "label": "X-T5", "clock_tz": "Asia/Taipei", "check_clock": True},
                     {"match": {"make": "Apple"}, "label": "iPhone"}],
         "trips": [{"id": "t", "name": "測試旅程", "folder": "測試旅程", "start": "2026-12-10", "end": "2026-12-14",
                    "timezone": "Asia/Tokyo"}]}
(tmp / "trips.json").write_text(json.dumps(trips, ensure_ascii=False), encoding="utf-8")
cfg = {"inbox": str(tmp / "photo" / "收件夾"), "output_root": str(tmp / "photo"), "trips_file": str(tmp / "trips.json"),
       "state_dir": str(tmp / "state")}
(tmp / "state").mkdir()
log = logging.getLogger("t")

rows = clock_check.run_clock_check(cfg, tmp, ps, False, log)
dup = [r for r in rows if r["status"] == "重複-會刪除"]
assert sorted(r["file"] for r in dup) == ["12-11_090017_App_DSCF1100.jpg", "12-11_100017_粗勇_DSCF1100 (1).jpg"], dup
rows = [r for r in rows if r["kind"] != "重複"]
res = {}
for r in rows:
    res.setdefault(r["folder"][:4], set()).add((r["status"], r["shift"]))
assert res["Day1"] == {("正確", 0)}, res
assert res["Day2"] == {("試跑-會修正", -60)}, res
assert res["Day3"] == {("正確", 0), ("試跑-會修正", 60)}, res
assert res["Day5"] == {("試跑-會修正", m) for m in (36, 44, 52, 60, 68)}, res   # 每張各自用同場景手機照片的時間

clock_check.run_clock_check(cfg, tmp, ps, True, log)
again = clock_check.run_clock_check(cfg, tmp, ps, False, log)
assert not (root / "Day1 12-11" / "12-11_090017_App_DSCF1100.jpg").exists()
assert {r["status"] for r in again} == {"正確"}, [r for r in again if r["status"] != "正確"]
assert (root / "Day2 12-12" / "12-12_100017_粗勇_DSCF1200.jpg").exists()
assert (root / "Day3 12-13" / "12-13_100830_粗勇_DSCF1301.jpg").exists()
shutil.rmtree(tmp)
print("時鐘檢查 通過")
