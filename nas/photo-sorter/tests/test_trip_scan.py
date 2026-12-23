"""從手機備份找旅程：python3 tests/test_trip_scan.py（需要 Pillow；有 pillow-heif、ffmpeg 會多測 HEIC、影片）"""
import datetime as dt, hashlib, io, json, os, shutil, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image
HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import trip_scan as ts
try:
    import pillow_heif; pillow_heif.register_heif_opener(); HEIC = True
except ImportError:
    HEIC = False
P = ts.Places(HERE / "places.json.gz")
n = 0

def pic(root, t, pos=None, make="Apple", ext=".jpg", name=None, size=(40, 30)):
    global n; n += 1
    im = Image.new("RGB", size, (n % 255, n // 255, 9)); ex = Image.Exif()
    if make: ex[271] = make
    if t: ex.get_ifd(0x8769)[36867] = t.strftime("%Y:%m:%d %H:%M:%S")
    if pos:
        def d(v): v = abs(v); return (float(int(v)), float(int(v * 60) % 60), v * 3600 % 60)
        g = ex.get_ifd(0x8825); g[1], g[2], g[3], g[4] = "NS"[pos[0] < 0], d(pos[0]), "EW"[pos[1] < 0], d(pos[1])
    f = root / f"{t:%Y/%m}" / (name or f"IMG_{n:05d}{ext}"); f.parent.mkdir(parents=True, exist_ok=True)
    im.save(f, exif=ex.tobytes()); return f

def day(root, d, pos, k, **kw):
    for i in range(k): pic(root, dt.datetime.fromisoformat(d) + dt.timedelta(hours=9, minutes=7 * i), pos, **kw)

HOME, TOKYO, KAMA, SALZ, PRG = (24.99, 121.30), (35.71, 139.80), (35.32, 139.55), (47.80, 13.04), (50.087, 14.42)   # 測試用住家：桃園
HUALIEN, KEN, TAIPEI, KHH = (23.98, 121.60), (21.95, 120.80), (25.04, 121.56), (22.62, 120.30)
# 地名
for pos, cc, area in ((HOME, "TW", "桃園市"), (HUALIEN, "TW", "花蓮縣"), (KEN, "TW", "屏東縣"), (KHH, "TW", "高雄市"), (TOKYO, "JP", "東京"), (KAMA, "JP", "神奈川"), (SALZ, "AT", None), (PRG, "CZ", None)):
    w = P.find(*pos); assert w["cc"] == cc and area in (None, w["area"]), (pos, w)
assert P.home_county("Taoyuan") == P.home_county("桃園市") == "桃園市"

with tempfile.TemporaryDirectory() as tmp:
    r = Path(tmp) / "me"; r.mkdir()
    for i in range(1, 29): day(r, f"2024-05-{i:02d}", HOME, 3)
    # 東京：出發日只有 3 張、中間一天沒拍、一天只有單眼（沒位置）＋手機
    day(r, "2024-06-19", TOKYO, 3); day(r, "2024-06-20", TOKYO, 25, ext=".heic" if HEIC else ".jpg"); day(r, "2024-06-21", KAMA, 15); day(r, "2024-06-21", None, 30, make="FUJIFILM")
    day(r, "2024-06-23", TOKYO, 12); day(r, "2024-06-24", HOME, 12)
    day(r, "2026-02-18", SALZ, 20); day(r, "2026-02-19", PRG, 20)
    day(r, "2023-10-07", HUALIEN, 14); day(r, "2023-10-08", HUALIEN, 14)       # 花蓮兩天
    day(r, "2023-03-04", KEN, 16)                                                  # 墾丁一天
    day(r, "2023-04-04", KHH, 4)                                                   # 太少 → 忽略
    for m in range(1, 7): day(r, f"2022-{m:02d}-10", TAIPEI, 12)                   # 常去
    day(r, "2021-07-01", None, 25, make="FUJIFILM")                                # 沒位置
    t = dt.datetime(2023, 5, 1, 9)
    for i in range(30): pic(r, t + dt.timedelta(minutes=i), KHH, make="", ext=".png")   # 截圖
    for i in range(30): pic(r, t, None, make="")                                   # LINE
    (r / "2023/05/壞檔.jpg").write_bytes(b"xx"); (r / "@eaDir").mkdir(); shutil.copy(next(r.rglob("*.jpg")), r / "@eaDir/a.jpg")
    vids = bool(shutil.which("ffmpeg"))
    if vids:
        def vid(name, sec): subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"color=red:s=64x64:d={sec}", "-metadata", "location=+35.7100+139.8000/", "-metadata", "make=Apple",
            "-metadata", "creation_time=2024-06-20T03:00:00Z", str(r / "2024/06" / name)], check=True)
        vid("IMG_9000.mov", 12); vid("IMG_9000_1.mov", 12); vid("IMG_9002.mov", 3); live = next(r.glob("2024/06/*.jpg")); vid(live.stem + ".mov", 2)
    snap = lambda: {str(p): (hashlib.md5(p.read_bytes()).hexdigest(), p.stat().st_mtime_ns) for p in r.rglob("*") if p.is_file()}
    before = snap(); out = Path(tmp) / "out"
    assert ts.main([str(r), "--home", "Taoyuan", "--out", str(out)]) == 0
    assert snap() == before, "動到照片了"
    f = {(x["start"], x["end"]): x for x in json.loads((out / "trips_found.json").read_text())}
    want = {("2024-06-19", "2024-06-23"), ("2026-02-18", "2026-02-19"), ("2023-10-07", "2023-10-08"), ("2023-03-04", "2023-03-04")}
    assert {k for k, x in f.items() if not x["usual"]} == want, f.keys()
    assert sum(x["usual"] for x in f.values()) == 6
    tk = f[("2024-06-19", "2024-06-23")]; assert tk["photos"] == 85 and tk["abroad"] and tk["videos"] == (3 if vids else 0), tk
    text = (out / "旅程清單.txt").read_text(); assert "2021/07/01" in text and "螢幕截圖 30" in text and "讀不到 1" in text
    if vids:
        assert "原況照片的短片 1" in text
        vt = (out / "影片清單.txt").read_text(); print(vt)
        assert "共 3 部" in vt and "1-002 跟 1-001 一樣" in vt and "4 秒以內，可能是誤按或原況照片（1 部）" in vt
        try:
            import cv2; assert (out / "影片縮圖/01_20240619_01.jpg").exists() and len(list((out / "video_thumbs").glob("*.jpg"))) == 3
            if len(sys.argv) > 1: shutil.copy(out / "影片縮圖/01_20240619_01.jpg", sys.argv[1])
        except ImportError: print("（沒測縮圖）")
    a = (out / "trips_found.json").read_text(); ts.main([str(r), "--home", "Taoyuan", "--out", str(out)]); assert a == (out / "trips_found.json").read_text()
print("全部通過", "HEIC" if HEIC else "（沒測 HEIC）", "影片" if vids else "（沒測影片）")
