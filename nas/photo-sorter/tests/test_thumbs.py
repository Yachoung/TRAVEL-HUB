# 小圖：尺寸、沿用、換圖重做、刪掉跟著刪、展示區空的不清。python3 tests/test_thumbs.py
import os, sys, tempfile, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import thumbs
from PIL import Image
T = Path(tempfile.mkdtemp()); D, H = T / "display", T / "thumbs"; day = D / "2026京都大阪" / "Day1 12-05"; day.mkdir(parents=True)
def pic(n, size, c="red"): Image.new("RGB", size, c).save(day / n)
pic("a.jpg", (2560, 1920)); pic("b.jpg", (1920, 2560)); pic("a__before.jpg", (1600, 1200)); pic("v__poster.jpg", (960, 540)); pic("s.jpg", (300, 200))
(D / "2026京都大阪" / "manifest.json").write_text("{}"); go = lambda e=9e9: thumbs.run(D, H, e)
r = go(); assert (r["made"], r["failed"]) == (5, 0), r
sz = lambda z, n: Image.open(H / z / "2026京都大阪" / "Day1 12-05" / f"{n}.webp").size
assert sz("m", "a") == (1600, 1200) and sz("s", "a") == (533, 400) and sz("s", "b") == (400, 533) and sz("s", "s") == (300, 200)
assert not (H / "m" / "2026京都大阪" / "Day1 12-05" / "a__before.webp").exists()
r = go(); assert (r["made"], r["ready"]) == (0, 5), r
pic("a.jpg", (2560, 1920), "blue"); os.utime(day / "a.jpg", (time.time() + 5,) * 2); r = go(); assert r["made"] == 1, r
p = Image.open(H / "s" / "2026京都大阪" / "Day1 12-05" / "a.webp").convert("RGB").getpixel((5, 5)); assert p[2] > 200 and p[0] < 50, p
os.utime(day / "a.jpg"); (day / "b.jpg").unlink(); r = go(); assert r["removed"] == 2, r
(day / "bad.jpg").write_bytes(b"x"); r = go(); assert r["failed"] == 1, r
pic("c.jpg", (800, 600)); r = go(0); assert r["left"] >= 1, r
# 修圖前先補：只做完全沒有的格子圖，不動別的、不清舊的；之後照常補大張的
(day / "bad.jpg").unlink(); go(); pic("n.jpg", (2560, 1920)); os.utime(day / "a.jpg", (time.time() + 9,) * 2); P = H / "s" / "2026京都大阪" / "Day1 12-05"; (P / "old.webp").write_bytes(b"x")
r = thumbs.run(D, H, 9e9, True); assert r["made"] == 1 and sz("s", "n") == (533, 400) and not (H / "m" / "2026京都大阪" / "Day1 12-05" / "n.webp").exists() and (P / "old.webp").exists(), r
r = thumbs.run(D, H, 9e9, True); assert r["made"] == 0, r
r = go(); assert r["made"] == 2 and sz("m", "n") == (1600, 1200) and not (P / "old.webp").exists(), r
for f in day.iterdir(): f.unlink()
r = go(); assert r["removed"] == 0, r
print("小圖 全部通過")
