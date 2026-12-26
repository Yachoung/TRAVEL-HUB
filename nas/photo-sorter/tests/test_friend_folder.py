# 朋友群組下載的資料夾丟進收件夾：已經有的（重新壓縮過、雜湊不同）不重複收，朋友獨有的收進來。python3 tests/test_friend_folder.py
import sys, tempfile, json
from pathlib import Path
A = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(A))
import photo_sorter as ps
from PIL import Image
T = Path(tempfile.mkdtemp()); box = T / "photo/收件夾/奧德捷朋友/20260221薩爾茲堡"; box.mkdir(parents=True); lib = T / "photo/2026奧德捷/Day6 02-21 薩爾斯堡"; lib.mkdir(parents=True)
def pic(f, seed, t, q=90, size=(640, 480)):
    import numpy as np
    im = Image.fromarray(np.random.RandomState(seed).randint(0, 255, (9, 12, 3), "uint8")).resize((640, 480), Image.BICUBIC).resize(size); e = Image.Exif(); e[271], e[272] = "Apple", "iPhone 15"; s = e.get_ifd(0x8769); s[0x9003] = t; s[0x9011] = "+01:00"; im.save(f, quality=q, exif=e)
pic(lib / "2-21_100000_iPhone_IMG_1.jpg", 1, "2026:02:21 10:00:00"); pic(box / "IMG_1.JPG", 1, "2026:02:21 10:00:00", 60, (320, 240))   # 同一張，壓縮過
pic(box / "IMG_2.JPG", 2, "2026:02:21 11:00:00")                                                                                    # 朋友獨有
pic(lib / "2-21_120000_iPhone_IMG_3.jpg", 3, "2026:02:21 12:00:00"); pic(box / "IMG_3.JPG", 33, "2026:02:21 12:00:00")              # 剛好同名同秒、不同照片：要收
cfg = {"inbox": str(T / "photo/收件夾"), "output_root": str(T / "photo"), "trips_file": str(A / "trips.json"), "state_dir": str(T / "state")}
ps.run(cfg, T, False); assert len(list(box.glob("*"))) == 3
rows, _, _ = ps.run(cfg, T, True)
got = sorted(p.name for p in lib.glob("*.jpg"))
assert got == ["2-21_100000_iPhone_IMG_1.jpg", "2-21_110000_奧德捷朋友_IMG_2.jpg", "2-21_120000_iPhone_IMG_3.jpg", "2-21_120000_奧德捷朋友_IMG_3.jpg"], got
assert not [p for p in box.glob("*") if p.is_file()] and len([p for p in T.rglob("IMG_1.JPG")]) == 1, "重複的要留在待刪照片"
# 雲端分包下載的資料夾整包放進來：外層名稱不當成拍攝者；(1) 的複本也認得出來
z = T / "photo/收件夾/奧德捷朋友/2026奧德捷-20261225T231016Z-1-001/2026奧德捷/20260221薩爾茲堡"; z.mkdir(parents=True)
pic(z / "IMG_1(1).JPG", 1, "2026:02:21 10:00:00", 60, (320, 240)); pic(z / "IMG_9.JPG", 9, "2026:02:21 13:00:00")
ps.run(cfg, T, True); got = sorted(p.name for p in lib.glob("*.jpg"))
assert len(got) == 5 and got[-1] == "2-21_130000_奧德捷朋友_IMG_9.jpg", got
print("朋友資料夾 通過")
