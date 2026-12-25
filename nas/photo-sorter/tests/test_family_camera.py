# 家人的相機出國不調時間：台灣時間換成當地時間；手機、自己有寫時區的、列在 cameras 的不受影響。python3 tests/test_family_camera.py
import sys, tempfile, json
from pathlib import Path
from zoneinfo import ZoneInfo
A = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(A))
import photo_sorter as ps, phone_import as pi, trip_scan as ts
from PIL import Image
T = Path(tempfile.mkdtemp()); n = 0
def pic(rel, t, make, model, off=None):
    global n; n += 1; p = T / "me" / rel; p.parent.mkdir(parents=True, exist_ok=True)
    im = Image.effect_noise((400, 300), 40 + n * 9).convert("RGB"); e = Image.Exif(); e[271], e[272] = make, model
    x = e.get_ifd(0x8769); x[0x9003] = t
    if off: x[0x9011] = off
    im.save(p, exif=e)
pic("PhotoLibrary/2024/06/DSC1.JPG", "2024:06:20 10:00:00", "SONY", "ILCE-7C")
pic("PhotoLibrary/2024/06/DSC2.JPG", "2024:06:20 23:30:00", "SONY", "ILCE-7C")                  # 換算後跨到隔天
pic("PhotoLibrary/2026/02/DSC3.JPG", "2026:02:20 20:00:00", "SONY", "ILCE-7C")
pic("PhotoLibrary/2024/06/DSC4.JPG", "2024:06:20 12:00:00", "SONY", "ILCE-7C", "+09:00")        # 自己有寫時區
pic("MobileBackup/iPhone/2024/06/IMG_5.JPG", "2024:06:20 13:00:00", "Apple", "iPhone 15")
pic("隨便放/DSC6.JPG", "2024:06:20 14:00:00", "SONY", "ILCE-7C")                                # 不是年月資料夾：不讀
(T / "photo").mkdir(); cams, trips = ps.load_trips(A / "trips.json"); P = ts.Places(A / "places.json.gz")
def go(clock):
    out, _, _ = pi.plan(T / "me", T / "photo", trips, cams, P, P.home_county("Tainan"), set(), T / "c.json", lambda s: 0, 0, "wife", clock)
    return {Path(a).name: b for a, b, _ in out}
r = go(ZoneInfo(json.loads((A / "trips.json").read_text(encoding="utf-8"))["family_camera_clock"]))
assert set(r) == {"DSC1.JPG", "DSC2.JPG", "DSC3.JPG", "DSC4.JPG", "IMG_5.JPG"}, r
assert "/6-20_110000_" in r["DSC1.JPG"] and "/6-21_003000_" in r["DSC2.JPG"] and "/2-20_130000_" in r["DSC3.JPG"], r
assert "/6-20_120000_" in r["DSC4.JPG"] and "/6-20_130000_" in r["IMG_5.JPG"], r
assert "/6-20_100000_" in go(None)["DSC1.JPG"]
print("家人的相機時間 全部通過")
