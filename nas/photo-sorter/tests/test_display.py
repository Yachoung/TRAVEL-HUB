"""展示版＋清單檔：python3 tests/test_display.py"""
import json, logging, shutil, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import display
import photo_sorter as ps

tmp = Path(tempfile.mkdtemp())
day = tmp / "photo" / "測試" / "Day1 12-11 京都"
day.mkdir(parents=True)
big = (np.random.default_rng(0).integers(0, 255, (3000, 4500, 3))).astype(np.uint8)
ex = Image.Exif(); ex.get_ifd(0x8769)[36867] = "2026:12:11 10:00:17"
ex.get_ifd(0x8825).update({1: "N", 2: (34.0, 59.0, 0.0), 3: "E", 4: (135.0, 46.0, 0.0)})
Image.fromarray(big).save(day / "12-11_100017_粗勇_IMG_1.jpg", exif=ex.tobytes())
Image.fromarray(big[:, :, ::-1]).save(day / "12-11_100017_粗勇_IMG_1_edit.jpg")
Image.fromarray(big[:800, :600]).save(day / "12-11_100500_媽媽_IMG_2.jpg")
sx = Image.Exif(); sx.get_ifd(0x8769)[37510] = b"ASCII\0\0\0Screenshot"
Image.fromarray(big[:900, :700]).save(day / "12-11_100600_iPhone_IMG_9.jpg", exif=sx.tobytes())      # 截圖：不展示
for n in ("Day10 12-20 x", "Day2 12-12 y"):
    (day.parent / n).mkdir()
(tmp / "trips.json").write_text(json.dumps({"trips": [{"id": "t", "name": "測試", "folder": "測試", "start": "2026-12-11",
                                                       "end": "2026-12-20", "timezone": "Asia/Tokyo"}]}), encoding="utf-8")
cfg = {"output_root": str(tmp / "photo"), "trips_file": str(tmp / "trips.json"), "display_root": str(tmp / "display")}
log = logging.getLogger("t")
(tmp / "state").mkdir()
(tmp / "state" / "retouch_state.json").write_text(json.dumps({"done": {"測試/Day1 12-11 京都/12-11_100500_媽媽_IMG_2.jpg": [1, 0, "不用修", ""]}}), encoding="utf-8")
r = display.run_display(cfg, tmp, ps, True, log)[0]
assert r["photos"] == 2 and r["made"] == 2, r
m = json.loads((tmp / "display" / "測試" / "manifest.json").read_text(encoding="utf-8"))
assert all(len(x["z"]) == 54 for x in m["items"] if x["kind"] == "photo" and x.get("file")), "少了模糊預覽"
assert [d["date"] for d in m["days"]] == ["2026-12-11", "2026-12-12", "2026-12-20"], m["days"]
assert (day / "12-11_100600_iPhone_IMG_9.jpg").exists(), "截圖的原檔不可以刪"
a, b = m["items"]
assert m["rt"] == 1 and "chk" not in a and b["chk"] == 1, (a, b)
assert a["edited"] and a["file"] == "Day1 12-11 京都/12-11_100017_粗勇_IMG_1.jpg" and max(a["w"], a["h"]) == 2560, a
bf = tmp / "display" / "測試" / a["before"]
with Image.open(bf) as im, Image.open(tmp / "display" / "測試" / a["file"]) as ed:
    assert max(im.size) == 1600 and not im.getexif().get_ifd(0x8825), "修圖前：小一點、沒有 GPS"
assert "before" not in b
stamp = bf.stat().st_mtime_ns; display.run_display(cfg, tmp, ps, True, log); assert bf.stat().st_mtime_ns == stamp, "第二晚要沿用"
assert a["gps"] == [34.983333, 135.766667] and a["day"] == "2026-12-11", a
assert not b["edited"] and (b["w"], b["h"]) == (600, 800), b            # 小圖不放大
with Image.open(tmp / "display" / "測試" / a["file"]) as im:
    assert not im.getexif().get_ifd(0x8825), "展示版不能有 GPS"
# 改名（時鐘修正）→ id 不變、舊展示版刪掉
(day / "12-11_100017_粗勇_IMG_1.jpg").rename(day / "12-11_110017_粗勇_IMG_1.jpg")
(day / "12-11_100017_粗勇_IMG_1_edit.jpg").rename(day / "12-11_110017_粗勇_IMG_1_edit.jpg")
r = display.run_display(cfg, tmp, ps, True, log)[0]
m2 = json.loads((tmp / "display" / "測試" / "manifest.json").read_text(encoding="utf-8"))
assert r["removed"] == 2 and r["skipped"] == 1, r
assert m2["items"][1]["id"] == a["id"] and m2["items"][1]["t"].startswith("2026-12-11T11:00:17"), m2["items"]
assert not (tmp / "display" / "測試" / a["file"]).exists()
shutil.rmtree(tmp)
print("展示版 通過")
