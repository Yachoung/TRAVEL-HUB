"""兩人拍到同一幅畫：python3 tests/test_alike.py"""
import logging, sys, tempfile
from pathlib import Path
import cv2, numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent.parent)); import display
r = np.random.RandomState(1)
def paint(seed):
    q = np.random.RandomState(seed); im = np.full((900, 1200, 3), 235, np.uint8)
    for _ in range(260):
        c = tuple(int(v) for v in q.randint(0, 255, 3)); p = (int(q.randint(0, 1200)), int(q.randint(0, 900)))
        cv2.circle(im, p, int(q.randint(6, 60)), c, -1) if q.rand() < .5 else cv2.rectangle(im, p, (p[0] + int(q.randint(10, 120)), p[1] + int(q.randint(10, 90))), c, -1)
    return im
def shot(im, dx, blur=0, zoom=1.):
    h, w = im.shape[:2]; a = np.float32([[0, 0], [w, 0], [w, h], [0, h]]); b = a * zoom + np.float32([[dx, 10], [-dx / 2, 0], [0, -dx], [dx / 3, 0]])
    o = cv2.warpPerspective(im, cv2.getPerspectiveTransform(a, b), (w, h), borderValue=(200, 200, 200)); return cv2.GaussianBlur(o, (0, 0), blur) if blur else o
with tempfile.TemporaryDirectory() as t:
    t = Path(t); E = []
    def add(n, im, src, t0, nf=0, gps=(48.2, 16.36)):
        cv2.imwrite(str(t / f"{n}.jpg"), im); E.append(dict(id=n, kind="photo", file=f"{n}.jpg", src=src, t=f"2026-02-18T{t0}", nf=nf, gps=list(gps)))
    P, Q = paint(1), paint(2)
    add("me", shot(P, 20, 2.5), "iPhone", "10:00:00"); add("wife", shot(P, 40), "wife", "10:02:00")            # 同一幅畫：留清楚的
    add("other", shot(Q, 20), "wife", "10:03:00"); add("part", shot(P, 0, 0, 2.2), "wife", "10:04:00")           # 不同畫、只拍局部：留
    add("late", shot(P, 30, 3), "wife", "11:00:00"); add("q_me", shot(Q, 30), "iPhone", "10:03:30", nf=1)         # 隔太久、有人：留
    add("self", shot(P, 25, 3), "X-T5", "10:01:00")                                                              # 自己的兩台相機互相不比，但跟太太那張一樣 → 收
    E.sort(key=lambda e: e["t"]); c = {}
    assert display.hide_alike(E, t, set(), c, logging.getLogger()) == 0 and not c
    n = display.hide_alike(E, t, {"wife"}, c, logging.getLogger()); h = {e["id"] for e in E if e.get("hint")}
    assert h == {"me", "self"} and n == 2, h
print("相似照片 通過")
