"""明顯不要的影片：python3 tests/test_video_hint.py（需要 opencv）"""
import sys, tempfile
from pathlib import Path
import cv2, numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import display_video as dv
r = np.random.RandomState(1); big = cv2.GaussianBlur(cv2.resize(r.randint(0, 255, (45, 80, 3), "uint8"), (2400, 1350), interpolation=cv2.INTER_CUBIC), (0, 0), 3)
def clip(p, pos, sec=8, f=lambda x: x):
    o = cv2.VideoWriter(str(p), cv2.VideoWriter_fourcc(*"mp4v"), 30, (960, 540))
    for i in range(sec * 30):
        x, y = pos(i); x, y = int(720 + x), int(400 + y); o.write(f(big[y:y + 540, x:x + 960]))
    o.release(); return dv.check(p, sec)
w = np.cumsum(r.randn(400, 2) * 1.2, 0); w -= cv2.blur(w, (1, 60)); sh = cv2.GaussianBlur(r.randn(400, 2) * 260, (1, 3), 0)
night = lambda x: cv2.circle((x * .05).astype("uint8"), (500, 200), 90, (120, 220, 255), -1)
with tempfile.TemporaryDirectory() as t:
    p = Path(t) / "a.mp4"
    got = {"短": clip(p, lambda i: (0, 0), 3), "定格": clip(p, lambda i: (0, 0)), "手持": clip(p, lambda i: w[i] * 3), "走路": clip(p, lambda i: (i * 1.5 - 180, 14 * np.sin(i / 5))), "橫移": clip(p, lambda i: (i * 4 - 480, 0)),
           "很晃": clip(p, lambda i: np.clip(sh[i], -380, 380)), "全黑": clip(p, lambda i: (0, 0), 8, lambda x: (x * .06).astype("uint8")), "夜景": clip(p, lambda i: (0, 0), 8, night)}
print(got); assert got == {"短": "太短", "定格": "", "手持": "", "走路": "", "橫移": "", "很晃": "很晃", "全黑": "很暗", "夜景": ""}
print("影片建議 通過")
