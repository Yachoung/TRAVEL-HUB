"""基本測試：python3 tests/test_basic.py"""
import datetime as dt, sys, tempfile
from pathlib import Path
from unittest import mock
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import photo_sorter as ps
from PIL import Image

HERE = Path(__file__).resolve().parents[1]
cams, trips = ps.load_trips(HERE / "trips.json")

def jpg(tmp, name, make, model, t, off=None, orient=None):
    ex = Image.Exif(); ex[271] = make; ex[272] = model
    if orient: ex[274] = orient
    ex.get_ifd(0x8769)[36867] = t
    if off: ex.get_ifd(0x8769)[36881] = off
    p = Path(tmp) / name; Image.new("RGB", (40, 30)).save(p, exif=ex.tobytes()); return p

def placed(p):
    info = ps.read_media_info(p); plc, src, _ = ps.place(info, p, p.stat().st_mtime, cams, trips); return plc, src

with tempfile.TemporaryDirectory() as tmp:
    # X-T5 EXIF +08:00（台灣時鐘）→ 日本時間 +1 小時
    plc, _ = placed(jpg(tmp, "a.jpg", "FUJIFILM", "X-T5", "2026:12:11 10:15:07", "+08:00"))
    assert plc.local.strftime("%m-%d %H:%M:%S") == "12-11 11:15:07", plc.local
    # X-T5 EXIF 沒時區 → 依 clock_tz（台灣）換算
    plc, src = placed(jpg(tmp, "b.jpg", "FUJIFILM", "X-T5", "2026:12:11 10:15:07"))
    assert plc.local.strftime("%H:%M") == "11:15" and "無時區" in src
    # iPhone 沒時區 → 當旅程當地時間
    plc, _ = placed(jpg(tmp, "c.jpg", "Apple", "iPhone 16 Pro Max", "2026:12:11 10:15:07"))
    assert plc.local.strftime("%H:%M") == "10:15"
    # 23:30 台灣時間＝隔天 00:30 日本 → 換到下一天資料夾
    plc, _ = placed(jpg(tmp, "d.jpg", "FUJIFILM", "X-T5", "2026:12:07 23:30:00", "+08:00"))
    assert plc.day_folder.startswith("Day4 12-08"), plc.day_folder
    # 旅程外
    plc, _ = placed(jpg(tmp, "e.jpg", "Apple", "iPhone", "2026:12:14 12:00:00", "+09:00"))
    assert plc is None
    # 重新編碼時 Orientation 設 1
    p = jpg(tmp, "f.jpg", "Apple", "iPhone", "2026:12:11 10:00:00", "+09:00", orient=6)
    with Image.open(p) as im: assert ps.exif_for_reencode(im)[274] == 1
    # 複製後雜湊不同 → 丟錯、不留暫存、原檔還在
    src = Path(tmp) / "g.jpg"; src.write_bytes(b"abc"); tgt = Path(tmp) / "out.jpg"
    with mock.patch.object(ps, "sha256", return_value="bad"):
        try: ps.copy_verified(src, tgt, "good"); assert False
        except IOError: pass
    assert src.exists() and not tgt.exists() and not (Path(tmp) / ".out.jpg.part").exists()
    # 檔名：已整理過的 App 檔名不會重複加前綴
    s, stem = ps.source_label(Path(tmp) / "12-7_101341_粗勇_IMG_7140.jpg", Path(tmp), ps.MediaInfo(), cams)
    assert (s, stem) == ("粗勇", "IMG_7140")
    assert ps.new_name(dt.datetime(2026, 12, 5, 9, 3, 7), "粗勇", "IMG_1", ".JPEG") == "12-5_090307_粗勇_IMG_1.jpg"
print("全部通過")

# 沒 EXIF 的 App 檔名（雲端下載、檔案時間是上傳時間 12/15）→ 用檔名時間
import os
with tempfile.TemporaryDirectory() as tmp:
    p = Path(tmp) / "12-7_101341_粗勇_IMG_7140.jpg"; Image.new("RGB", (8, 8)).save(p)
    t = dt.datetime(2026, 12, 15, 12, 0).timestamp(); os.utime(p, (t, t))
    plc, src = placed(p)
    assert plc.local.strftime("%m-%d %H:%M:%S") == "12-07 10:13:41" and "App 檔名" in src, (plc, src)
print("App 檔名時間 通過")

# 沒 EXIF、只有日期的檔名或 雲端/DayN 資料夾 → 用那天，時間依 IMG 編號推估
JST = ps.ZoneInfo("Asia/Tokyo")
assert ps.hint_date(Path("/x/收件夾/雲端/Day4 12-08 京都/粗勇/a.jpg"), Path("/x/收件夾"))[:2] == (12, 8)
assert ps.hint_date(Path("/x/收件夾/12-8_粗勇_IMG_4810.jpg"), Path("/x/收件夾"))[:2] == (12, 8)
assert ps.core_name("12-8_粗勇_IMG_4810_edit") == "IMG_4810"
k = {"IMG_4809": dt.datetime(2026, 12, 8, 10, 0, tzinfo=JST), "IMG_4815": dt.datetime(2026, 12, 8, 10, 6, tzinfo=JST)}
t, how = ps.guess_time_of_day("IMG_4812", dt.date(2026, 12, 8), k, JST)
assert t.strftime("%H:%M") == "10:03", t
print("資料夾日期 通過")
