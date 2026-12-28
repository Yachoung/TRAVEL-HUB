# -*- coding: utf-8 -*-
"""
自動修圖 v3（照 retouch_standard.json 的標準；使用者 2026-12-23 同意）。

每張都從原檔修，成品 <原名>_edit.jpg，原檔不動。
  1. 看拍攝時間（算日落）、天空、色偏、臉 → 分成 11 種環境，決定背景怎麼調。
  2. 看臉：太暗補一點、太亮收一點、投在臉上的黑影淡化、減黃、唇／眼下／眉毛很輕的調整。夜景不做臉部精修。
  3. 彩色燈光（teamLab、霓虹）完全不動。改變太小或修完變差 → 不出修圖版，用原檔。
不做：AI 重畫臉、瘦臉、改五官、去痘（小痣會被誤刪，整批跑沒有人檢查）。

舊的 _edit（換標準之前就存在的）會重修；換下來的先移到 state/old_edits/，30 天後才刪。
換標準之後才放進來的 _edit（家人手動修的）不會動。
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import math
import os
import shutil
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

import cv2
import numpy as np

STANDARD_FILE = Path(__file__).with_name("retouch_standard.json")
KEEP_OLD_DAYS = 30
# 一天最多修多久、幾張（12/26 實測每張約 5.7 秒）；收工前留 3 小時給展示版（約 2 小時 20 分）和認臉，剩下的時間轉影片
LONG = bool(os.environ.get("SORTER_LONG"))              # 還有很多張沒修：白天晚上都修（使用者 2026-12-27）；修完 run.sh 自動恢復只在白天跑
MAX_MINUTES, MAX_PER_RUN, LEAVE_SEC = (1200, 20000, 3 * 3600) if LONG else (600, 8000, 3 * 3600)
# 同時修幾張（使用者 2026-12-27：記憶體用到約 80% 可以）；兩張加起來超過 BIG_MP 百萬畫素就一次一張（單眼 4,000 萬、手機 4,800 萬），記憶體才不會爆
# 50：手機 2,400 萬的也能兩張一起（雲端量最高約 1.2 GB，比單獨修一張 4,000 萬的還少）。12/27 用 30 時，首爾那種照片幾乎都變成一次一張
WORKERS, BIG_MP = 2, 50
STUCK_SEC = 1800
# 照片沒有 GPS 時，用旅程時區的大概位置算日落
TZ_PLACE = {"Asia/Tokyo": (35.0, 135.7), "Asia/Taipei": (23.7, 121.0), "Europe/Vienna": (48.2, 16.4), "Asia/Seoul": (37.5, 127.0)}


@dataclass
class Report:
    scene: str = ""
    faces: list = field(default_factory=list)
    verdict: str = ""          # "修" / "不用修" / "放棄（…）"
    note: str = ""


def load_standard(path: Path = STANDARD_FILE) -> dict:
    s = json.loads(Path(path).read_text(encoding="utf-8"))
    assert s["style"] and "白天一般" in s["scenes"] and "cast" in s["face"]
    return s


def G(x, s):
    return cv2.GaussianBlur(x, (0, 0), max(float(s), 0.5))


def to_lab(bgr8):
    return cv2.cvtColor(bgr8.astype(np.float32) / 255, cv2.COLOR_BGR2LAB)


def to_bgr(lab):
    return np.clip(cv2.cvtColor(lab, cv2.COLOR_LAB2BGR) * 255 + 0.5, 0, 255).astype(np.uint8)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def poly(shape, pts):
    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [cv2.convexHull(pts.astype(np.int32))], 255, cv2.LINE_AA)
    return m.astype(np.float32) / 255


# ───────────── 太陽高度 ─────────────

def sun_elevation(t: dt.datetime, lat: float, lon: float) -> float:
    """t 要有時區。誤差約 1 度，拿來分日夜夠用。"""
    u = t.astimezone(dt.timezone.utc)
    n = (u - dt.datetime(2000, 1, 1, 12, tzinfo=dt.timezone.utc)).total_seconds() / 86400
    g = math.radians(357.529 + 0.98560028 * n)
    lam = math.radians(280.459 + 0.98564736 * n + 1.915 * math.sin(g) + 0.02 * math.sin(2 * g))
    e = math.radians(23.439)
    dec = math.asin(math.sin(e) * math.sin(lam))
    ra = math.atan2(math.cos(e) * math.sin(lam), math.cos(lam))
    ha = math.radians((18.697374558 + 24.06570982441908 * n) * 15 + lon) - ra
    la = math.radians(lat)
    return math.degrees(math.asin(math.sin(la) * math.sin(dec) + math.cos(la) * math.cos(dec) * math.cos(ha)))


# ───────────── 量測與分類 ─────────────

def main_faces(img, model) -> list:
    """主角的臉：最大臉的 40% 以上、寬 ≥ 畫面長邊 1.8%、離其他主角不太遠。回傳 [(box, 106 點)]（原圖座標）。"""
    if model is None:
        return []
    s = min(1.0, 1600 / max(img.shape[:2]))
    sm = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else img
    bs = model.detect(sm, 1280, 0.6)
    if len(bs) == 0:
        return []
    area = [(b[2] - b[0]) * (b[3] - b[1]) for b in bs]
    big = [b for b, a in zip(bs, area) if a >= max(area) * 0.4]
    mc = np.median([(b[0] + b[2]) / 2 for b in big])
    out = []
    for b in big:
        w = b[2] - b[0]
        if w < max(28, 0.018 * max(sm.shape[:2])) or abs((b[0] + b[2]) / 2 - mc) > 6 * w:
            continue
        out.append((b[:4] / s, model.landmarks(sm, b) / s))
    return out


def features(img, faces, elev: Optional[float]) -> dict:
    k = 640 / max(img.shape[:2])
    l = to_lab(cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_AREA))
    L, A, B = l[..., 0], l[..., 1], l[..., 2]
    C = np.hypot(A, B)
    tex = G(np.abs(L - G(L, 3)), 4)
    top = np.zeros(L.shape, bool)
    top[: int(L.shape[0] * 0.45)] = True
    mid = (L > 42) & (L < 93)
    ca = cb = 0.0
    if mid.sum() > 200:
        g = mid & (C <= np.percentile(C[mid], 15))
        ca, cb = float(np.median(A[g])), float(np.median(B[g]))
    f = dict(elev=elev, dark=float((L < 25).mean()), med=float(np.median(L)), blow=float((L > 95).mean()),
             blue=float(((B < -12) & (L > 45) & (A < 8) & (tex < 3) & top).sum() / top.sum()),
             grey=float(((L > 72) & (C < 12) & (tex < 2.5) & top).sum() / top.sum()),
             ca=ca, cb=cb, chroma=float(np.median(C)),
             neon=float(((L > 15) & (C > 32) & (B < -8) & ((A > 12) | (L < 45))).mean()))
    F = []
    for _, p in faces:
        x0, y0 = np.maximum(p[:33].min(0).astype(int), 0)
        x1, y1 = p[:33].max(0).astype(int) + 1
        c = img[y0:y1, x0:x1]
        if min(c.shape[:2]) < 12:
            continue
        q = poly(c.shape[:2], p[:33] - [x0, y0]) > 0.5
        if q.sum() < 80:
            continue
        cl = to_lab(c)
        F.append(tuple(float(np.median(cl[..., i][q])) for i in range(3)))
    f["faces"] = F
    return f


def scene_of(f: dict) -> str:
    F = f["faces"]
    sky = f["blue"] + f["grey"]
    e = f["elev"]
    if f["neon"] > 0.22 or any(a - b > 22 or b < -8 for _, a, b in F):
        return "彩色燈光"
    if f["cb"] > 20 or (f["chroma"] > 25 and f["cb"] > 6 and sky < 0.1):
        return "室內黃光"
    # 時間推估錯的防呆：時鐘說晚上，但天空很亮 → 當白天
    if e is not None and e < -1 and not (f["blue"] > 0.25 and f["med"] > 50):
        return "室內白光" if f["med"] > 55 and f["cb"] < 6 else "夜景"
    if e is None and f["dark"] > 0.5 and f["med"] < 25 and sky < 0.02:
        return "夜景"
    if F and np.median([x[1] for x in F]) > 23 and abs(f["cb"]) < 6 and np.median([x[0] for x in F]) < 62 and f["med"] > 50:
        return "窗邊室內"
    if f["blow"] > 0.08 and sky < 0.1:
        return "洗白"
    if e is not None and e < 5:
        return "黃昏"
    if F and sky > 0.25 and np.median([x[0] for x in F]) < 58:
        return "逆光"
    if f["blue"] > 0.15 and f["blue"] > f["grey"]:
        return "晴天"
    if f["grey"] > 0.1 or f["blue"] > 0.15:
        return "陰天"
    if f["dark"] > 0.45:
        return "強光陰影"
    return "白天一般"


# ───────────── 背景 ─────────────

def tone(img, f: dict, p: dict, strip: int = 512, view: bool = False):
    """整張調色，逐條處理（4000 萬像素也只多用一點記憶體）。view＝純景色（沒有主角的臉）：鮮豔一點、加一點對比和層次。"""
    out = np.empty_like(img)
    if view:
        p = {**p, **p.get("view", {})}
    con, cla = p.get("contrast", 0.0), p.get("clarity", 0.0)
    if cla:                                             # 層次：和周圍平均亮度的差距放大一點；底圖用小圖算
        k = 256 / max(img.shape[:2])
        sL = to_lab(cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_AREA))[..., 0]
        sL = cv2.bilateralFilter(sL, 0, 14, 10)         # 保留邊緣，建築和天空交界才不會有光暈
    m = p["wb_max"]
    cast = math.hypot(f["ca"], f["cb"]) >= 2.5 and p["wb"] > 0
    da = float(np.clip(-f["ca"] * p["wb"], -m * 0.4, m * 0.4)) if cast else 0.0
    db = float(np.clip(-f["cb"] * p["wb"], -m, m)) if cast else 0.0
    up = min(p["lift_max"], max(0.0, (p["mid"] - f["med"]) * (0.7 if view else 0.45))) if p["mid"] else 0.0
    # 本來就很鮮豔的（紅葉）少加
    vib = 1 + (p["vib"] - 1) * float(np.clip(((34 if view else 26) - f["chroma"]) / 10, 0, 1))
    for y in range(0, img.shape[0], strip):
        l = to_lab(img[y:y + strip])
        L, A, B = l[..., 0], l[..., 1], l[..., 2]
        if cast:
            w = np.clip(L / 60, 0, 1)
            A += da * w
            B += db * w
        x = L / 100
        L += (up - p["down"]) * 4 * x * (1 - x)
        if con:                                         # 輕微 S 曲線：亮的亮一點、暗的暗一點，兩端不動
            x = np.clip(L / 100, 0, 1)
            L += con * 100 * (x - .5) * 4 * x * (1 - x)
        if cla:
            h, w = L.shape
            mx, my = np.meshgrid((np.arange(w, dtype=np.float32) + .5) * sL.shape[1] / w - .5, (np.arange(y, y + h, dtype=np.float32) + .5) * sL.shape[0] / img.shape[0] - .5)
            L += np.clip((L - cv2.remap(sL, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)) * cla, -6, 6) * np.clip(L / 25, 0, 1) * np.clip((97 - L) / 12, 0, 1)
        L -= np.clip(L - 82, 0, 18) * p["hi"]
        if vib != 1:
            v = 1 + (vib - 1) * np.clip(1.5 - np.hypot(A, B) / 40, 0, 1)
            if not view:                                # 有人的照片：像皮膚的顏色只加三成，臉和手才不會變橘
                v = 1 + (v - 1) * (1 - .7 * np.exp(-((A - 15) ** 2 + (B - 18) ** 2) / 200))
            A *= v
            B *= v
        if p["orange"] != 1:
            v = 1 - (1 - p["orange"]) * np.clip((A - 14) / 12, 0, 1) * np.clip((B - 14) / 12, 0, 1)
            A *= v
            B *= v
        out[y:y + strip] = to_bgr(l)
    return out


# ───────────── 臉 ─────────────

BIG_FACE = 700                                          # 臉寬超過這個（像素）就縮小算


def retouch_face(img, pts, target: float, c: dict, makeup: bool):
    """大頭照：臉很大時整張臉用原尺寸算會吃 1.7～3 GB（12/24 修到一半被停掉的原因）。
    縮小算出「改了多少」，再放大加回原尺寸，原本的細節不變。"""
    w, h = np.ptp(pts[:33, 0]), np.ptp(pts[:33, 1])
    k = BIG_FACE / max(w, 1)
    if k >= 1:
        return _retouch_face(img, pts, target, c, makeup)
    H, W = img.shape[:2]
    x0, x1 = int(max(0, pts[:, 0].min() - w * .55)), int(min(W, pts[:, 0].max() + w * .55))
    y0, y1 = int(max(0, pts[:, 1].min() - h * .75)), int(min(H, pts[:, 1].max() + h * .65))
    src = img[y0:y1, x0:x1]
    small = cv2.resize(src, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    sx, sy = small.shape[1] / src.shape[1], small.shape[0] / src.shape[0]
    new = small.copy()
    r = _retouch_face(new, ((pts - [x0, y0]) * [sx, sy]).astype(np.float32), target, c, makeup)
    if r is None:
        return None
    d = new.astype(np.float32) - small
    h1, w1 = src.shape[:2]
    for a in range(0, h1, 256):                         # 一條一條放大，記憶體不會跟著照片變大
        b = min(a + 256, h1)
        mx, my = np.meshgrid((np.arange(w1, dtype=np.float32) + .5) * sx - .5, (np.arange(a, b, dtype=np.float32) + .5) * sy - .5)
        q = cv2.remap(d, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        src[a:b] = np.clip(src[a:b] + q + .5, 0, 255).astype(np.uint8)
    return r


def _retouch_face(img, pts, target: float, c: dict, makeup: bool):
    """直接改 img。target＝這種環境的臉部亮度目標；makeup＝唇、眼下、眉毛要不要動。"""
    w, h = np.ptp(pts[:33, 0]), np.ptp(pts[:33, 1])
    H, W = img.shape[:2]
    x0, x1 = int(max(0, pts[:, 0].min() - w * .5)), int(min(W, pts[:, 0].max() + w * .5))
    y0, y1 = int(max(0, pts[:, 1].min() - h * .7)), int(min(H, pts[:, 1].max() + h * .6))
    src = img[y0:y1, x0:x1]
    sh, p = src.shape[:2], pts - [x0, y0]
    if min(sh) < 24:
        return None
    lab = to_lab(src)
    L, A, B = (lab[..., i].copy() for i in range(3))
    eyes = [p[33:43], p[87:97]]
    brows = [p[43:52], p[97:106]]
    lips = p[52:72]
    up = p[:33].mean(0) - np.vstack(brows).mean(0)
    up /= np.linalg.norm(up) + 1e-6
    hull = poly(sh, np.vstack([p[:33], np.vstack(brows) - up * h * .42]))
    parts = np.maximum.reduce([poly(sh, q) for q in eyes + brows + [lips]])
    parts = G(cv2.dilate(parts, np.ones((3, 3))), w * .01)
    core = poly(sh, p[:33]) * (1 - parts) > .9
    if core.sum() < 60:
        return None
    a0, b0, l0 = (np.median(v[core]) for v in (A, B, L))
    like = np.exp(-((A - a0) ** 2 + (B - b0) ** 2) / (2 * 18 ** 2)) / (1 + np.exp(-(L - l0 * .5) / 3))
    like = np.clip(like * 1.6, 0, 1)
    skin = hull * like * (1 - parts)
    pix = skin > .6
    if pix.sum() < 60:
        return None
    s = w * .045
    n = G(skin, s) + 1e-3
    base = G(L * skin, s) / n
    lit = float(np.percentile(base[pix], 75))
    mean0 = float(L[pix].mean())
    hot = mean0 > c["hot"]
    soft = G(np.clip(hull * np.maximum(like, parts * .9), 0, 1), w * .015)
    if hot:                                             # 太亮：收亮部、加一點暖色，不再補亮
        d = -np.clip(L - 64, 0, 40) * .22
        L2 = L + d * soft
        A2, B2 = A + 1.5 * soft, B + 1.5 * soft
    else:
        # 黑影：比臉上亮處暗很多的部分才算「投下來的影子」，只處理眼睛以下、輪廓以內
        gap = np.clip(lit - base, 0, 40)
        eye_c = np.vstack(eyes).mean(0)
        yy, xx = np.mgrid[:sh[0], :sh[1]].astype(np.float32)
        below = smooth(((xx - eye_c[0]) * up[0] + (yy - eye_c[1]) * up[1]) / h, -.02, .12)
        inside = smooth(cv2.distanceTransform((poly(sh, p[:33]) > .5).astype(np.uint8), cv2.DIST_L2, 5) / w, .03, .14)
        kcast = smooth(gap, 7, 16) * below * inside
        d = gap * (c["shade"] + (c["cast"] - c["shade"]) * kcast)
        dark = mean0 < c["dark"]
        room = max(0.0, min(target, c["L_max"]) - mean0)
        # 平均提亮：正常的臉一點點，偏暗的多一點；都不超過目標
        add = min(room * .5, c["rise_max_dark"] if dark else 1.5)
        d = np.clip(np.minimum(base + d + add, max(lit + add, 1)) - base, 0, 22)
        rise = float(d[pix].mean())
        cap = c["rise_max_dark"] if dark else c["rise_max"]
        if rise > cap:
            d *= cap / rise
        d = G(d, w * .02)
        L2 = L + np.minimum(L * d / np.maximum(base, 20), d * 1.15) * soft * np.clip(1.6 - np.abs(L - base) / 25, 0, 1)
        # 膚色：偏黃才減，暗處補回一點紅潤；被橘光照到的只動一點點
        orange = a0 > 24
        db = -min(c["db_max"], max(0.0, (b0 - c["b_min"]) * .35))
        warm = 1.2 if (rise > 2 and a0 < 16 and not orange) else 0.0
        warm += c.get("rosy", 0.0) * float(np.clip((15 - a0) / 6, 0, 1)) * (0 if orange else 1)    # 臉色偏白、偏灰才補紅潤
        A2 = A + warm * soft
        B2 = B + db * soft
        if not orange:
            ma, mb = G(A * skin, s) / n, G(B * skin, s) / n
            sm = G(skin, w * .012)
            ev = c.get("even", .35)
            A2 += np.clip((a0 - ma) * ev, -3, 4) * sm   # 色斑、灰影稍微均勻
            B2 += np.clip((b0 - mb) * ev, -4, 4) * sm
    if c.get("smooth") and w >= 60:                     # 膚質：只淡化「中等大小」的明暗不均（泛紅、粗糙、油光的塊），毛孔、痣、皺紋的細節保留
        fine = G(L2 * skin, w * .009) / (G(skin, w * .009) + 1e-3)
        wide = G(L2 * skin, w * .035) / (G(skin, w * .035) + 1e-3)
        d2 = fine - wide
        L2 = L2 - d2 * np.exp(-(d2 / 6) ** 2) * c["smooth"] * G(skin, w * .01)
        for v in (A2, B2):
            fv = G(v * skin, w * .009) / (G(skin, w * .009) + 1e-3)
            d3 = fv - G(v * skin, w * .035) / (G(skin, w * .035) + 1e-3)
            v -= d3 * np.exp(-(d3 / 6) ** 2) * c["smooth"] * G(skin, w * .01)
    if makeup and w >= 70:
        for q in eyes:                                  # 眼下暗沉：只補到跟臉頰差不多
            c0, ew = q.mean(0), np.ptp(q[:, 0])
            cen = c0 + up * ew * .42
            ang = math.degrees(math.atan2(-up[0], up[1]))
            z = np.zeros(sh, np.float32)
            cv2.ellipse(z, (int(cen[0]), int(cen[1])), (int(ew * .55) + 1, int(ew * .2) + 1), ang, 0, 360, 1, -1)
            z = G(z, ew * .08) * (1 - parts) * like
            b2 = G(L2 * skin, s * .5) / (G(skin, s * .5) + 1e-3)
            ref = float(np.median(b2[pix]))
            L2 += np.clip(ref - b2, 0, 9) * c["undereye"] * z
        lip = G(poly(sh, lips), w * .012)
        la = float(np.median(A[lip > .6])) if (lip > .6).any() else c["lip_a"]
        A2 += float(np.clip((c["lip_a"] - la) * .3, -3, 2)) * lip
        for q in brows:                                 # 眉毛：只把原本的毛加深一點
            z = G(poly(sh, q), w * .01)
            L2 -= np.clip(l0 - L, 0, 30) / 30 * c["brow"] * L2 * z
        for q in eyes:
            z = G(poly(sh, q), w * .008)
            if (z > .5).sum() > 20:
                L2 += np.clip((L2 - L2[z > .5].mean()) * .1, -3, 3) * z
    out = to_bgr(np.dstack([np.clip(L2, 0, 100), A2, B2]).astype(np.float32))
    k = np.clip(G(np.maximum(hull, parts), w * .02) * 3, 0, 1)[..., None]
    img[y0:y1, x0:x1] = np.clip(src * (1 - k) + out * k + .5, 0, 255).astype(np.uint8)
    return mean0, float(L2[pix].mean())


# ───────────── 一張 ─────────────

def enhance(img_bgr, model, std: dict, elev: Optional[float] = None, portrait: bool = True):
    rep = Report()
    faces = main_faces(img_bgr, model)
    f = features(img_bgr, faces, elev)
    rep.scene = scene_of(f)
    if rep.scene == "彩色燈光":
        rep.verdict = "不用修"
        return None, rep
    p = std["scenes"][rep.scene]
    out = tone(img_bgr, f, p, view=not faces)
    if len(faces) <= std["face"]["max_faces"]:          # 人太多多半是路人
        for _, pts in faces:
            r = retouch_face(out, pts, p["face"], std["face"], portrait and rep.scene != "夜景")
            if r:
                rep.faces.append((round(r[0]), round(r[1])))
    k = 800 / max(img_bgr.shape[:2])
    a, b = (cv2.resize(x, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) for x in (img_bgr, out))
    diff = float(np.abs(a.astype(np.int16) - b).mean())
    if diff < 0.6 and not any(abs(y - x) >= 1 for x, y in rep.faces):
        rep.verdict = "不用修"
        return None, rep
    if (b.min(2) >= 252).mean() > (a.min(2) >= 252).mean() + .003:
        rep.verdict = "放棄（過曝變多）"
        return None, rep
    if diff > 14 and not faces:                         # 景色改太多：退回一部分，不要整張放棄
        out = cv2.addWeighted(out, 14 / diff, img_bgr, 1 - 14 / diff, 0)
        diff = 14
    if diff > 18:
        rep.verdict = "放棄（變化太大）"
        return None, rep
    rep.verdict = "修"
    return out, rep


# ───────────── 每晚流程（photo_sorter.py 連拍篩選之後呼叫） ─────────────

ENHANCE_EXT = {".jpg", ".jpeg", ".heic", ".heif", ".png"}


def _load(path: Path):
    from PIL import Image, ImageOps
    im = Image.open(path)
    icc = im.info.get("icc_profile")
    rgb = ImageOps.exif_transpose(im).convert("RGB")
    return im, rgb, icc


def _place(im, trip):
    try:
        g = im.getexif().get_ifd(0x8825)
        lat, lon = (sum(float(v) / d for v, d in zip(g[i], (1, 60, 3600))) for i in (2, 4))
        return (-lat if g.get(1) == "S" else lat), (-lon if g.get(3) == "W" else lon)
    except Exception:
        return TZ_PLACE.get(trip.tz.key) if trip else None


def _elev(im, stem, trip, ps):
    t = ps.prefix_time(stem, trip) if trip else None
    pl = _place(im, trip)
    if t is None or pl is None:
        return None
    return sun_elevation(t, *pl)


def _json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _save(path: Path, data):
    tmp = path.with_name(path.name + ".part")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def _edit_of(p: Path) -> Optional[Path]:
    for n in (f"{p.stem}_edit.jpg", f"{p.stem}_edit{p.suffix}"):
        if p.with_name(n).exists():
            return p.with_name(n)
    return None


def _originals(day_folders, ps):
    for d in day_folders:
        if d.is_dir():
            for p in sorted(d.iterdir()):
                if p.suffix.lower() in ENHANCE_EXT and "_edit" not in p.stem and ps.PREFIX_RE.match(p.stem):
                    yield p


def _retire(edit: Path, old_root: Path):
    """換下來的舊修圖版先收到 old_edits（確認複製完整才移走）。"""
    dst = old_root / f"{dt.date.today():%Y-%m-%d}" / edit.parent.name / edit.name
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(edit, dst)
    if dst.stat().st_size != edit.stat().st_size:
        raise OSError("備份大小不符，舊修圖版保留不動")
    edit.unlink()


def _purge(old_root: Path):
    limit = dt.date.today() - dt.timedelta(days=KEEP_OLD_DAYS)
    for d in old_root.iterdir() if old_root.is_dir() else []:
        try:
            if d.is_dir() and dt.date.fromisoformat(d.name) < limit:
                shutil.rmtree(d)
        except ValueError:
            pass


def _megapixels(p: Path) -> float:
    from PIL import Image
    try:
        with Image.open(p) as im:
            return im.width * im.height / 1e6
    except Exception:
        return BIG_MP                                   # 看不出大小就單獨修


def quiet(now=None) -> bool:
    """台股盤中（平日 08:30～13:45）：股票程式也在這台 NAS，一次只修一張"""
    t = now or dt.datetime.now()
    return t.weekday() < 5 and (8, 30) <= (t.hour, t.minute) < (13, 45)


def _fail(p: Path, e: Exception, tmp: Path, log) -> dict:
    log.warning("修圖失敗 %s：%s", p, e)
    tmp.unlink(missing_ok=True)
    return dict(status="錯誤", folder=p.parent.name, file=p.name, actions=str(e), verdict="")


def run_enhance(day_folders, cfg_in: dict, state_dir: Path, model_dir: Path, execute: bool, log, ps, trips=(), on_row=None) -> list[dict]:
    std = load_standard()
    cfg = {"max_per_run": MAX_PER_RUN, "max_minutes": MAX_MINUTES, "quality": 92, "workers": WORKERS, **cfg_in}
    by_folder = {t.folder: t for t in trips}
    state_file, old_root = state_dir / "retouch_state.json", state_dir / "old_edits"
    state = _json(state_file, {})
    photos = list(_originals(day_folders, ps))
    rel = lambda p: f"{p.parent.parent.name}/{p.parent.name}/{p.name}"
    if state.get("style") != std["style"]:
        # 換標準：現在就有的修圖版（自己做的，或第一次換版時全部）列為「要重修」
        mine = state.get("done", {})
        redo = []
        for p in photos:
            e = _edit_of(p)
            if e and (not state or mine.get(rel(p), [None, 0])[1] == e.stat().st_size or rel(p) in state.get("redo", [])):
                redo.append(rel(p))
        state = {"style": std["style"], "redo": redo, "done": {}}
        if execute:
            _save(state_file, state)
    redo, done = set(state["redo"]), state["done"]
    hurt = state.setdefault("hurt", {})                 # 修到這張時整個被停掉（記憶體不夠）：[檔案大小, 次數]，兩次就跳過
    now = state_dir / "retouch_now.txt"
    if execute and now.exists():
        was = set(now.read_text(encoding="utf-8").splitlines())   # 同時修兩張時不知道是哪一張害的：都記一次，之後單獨修
        for r, size in [(rel(p), p.stat().st_size) for p in photos if rel(p) in was]:
            if r not in done:
                hurt[r] = [size, hurt[r][1] + 1 if hurt.get(r, [0])[0] == size else 1]
                log.warning("修圖：上次修到 %s 時中斷（第 %d 次）", r, hurt[r][1])
        _save(state_file, state)
        now.unlink()
    todo = []
    for p in photos:
        r, size, e = rel(p), p.stat().st_size, _edit_of(p)
        if r in done and done[r][0] == size:
            continue
        if e and r not in redo:
            continue                                    # 家人手動修的
        if hurt.get(r, [0, 0])[0] == size and hurt[r][1] >= 2:
            continue                                    # 用原檔展示
        todo.append((p, r, size, e))
    todo.sort(key=lambda t: (t[1] in hurt, bool(t[3])))  # 還沒修過的先；換新標準重修的在後；出過事的排最後，不擋到別張
    if not execute:
        log.info("修圖：%d 張會照新標準修（其中 %d 張換掉舊修圖版；試跑不動檔案）", len(todo), sum(1 for t in todo if t[3]))
        return [dict(status="試跑-會檢查", folder=p.parent.name, file=p.name, actions="", verdict="") for p, *_ in todo]
    _purge(old_root)
    if not todo:
        (state_dir / "retouch_left").write_text("0")
        return []
    import cull
    cull.ensure_models(model_dir, log)
    model = cull.FaceModel(model_dir)
    from PIL import Image
    rows = []
    batch = todo[: cfg["max_per_run"]]
    end = time.time() + cfg["max_minutes"] * 60
    if os.environ.get("SORTER_STOP"):                   # 白天跑的：留時間做展示版和認臉，不拖過收工時間
        end = min(end, float(os.environ["SORTER_STOP"]) - LEAVE_SEC)
    lock, room, busy, load, queue, crash = threading.Lock(), threading.Condition(), set(), [], [], []

    def mark(r, on):                                    # 正在修的記在檔案裡（呼叫時要拿著 lock）
        (busy.add if on else busy.discard)(r)
        now.write_text("\n".join(sorted(busy)), encoding="utf-8")

    def one(p, r, size, old):
        tmp = p.with_name("." + p.stem + "_edit.jpg.part")
        with lock:
            mark(r, True)
        try:
            trip = by_folder.get(p.parent.parent.name)
            im, rgb, icc = _load(p)
            bgr = np.asarray(rgb)[:, :, ::-1].copy()
            out, rep = enhance(bgr, model, std, _elev(im, p.stem, trip, ps), bool(trip and trip.portrait))
            info = rep.scene + ("｜臉 " + "、".join(f"{a}→{b}" for a, b in rep.faces) if rep.faces else "")
            new_size = 0
            if out is not None:
                Image.fromarray(out[:, :, ::-1]).save(tmp, "JPEG", quality=cfg["quality"], exif=ps.exif_for_reencode(im).tobytes(),
                                                      icc_profile=icc, subsampling=0)
            im.close()
            row = dict(status="已修圖" if out is not None else rep.verdict, folder=p.parent.name, file=p.name,
                       actions=info, verdict=rep.verdict)
        except Exception as e:
            row, rep = _fail(p, e, tmp, log), None
        with lock:
            if rep:
                try:
                    if old:                             # 新的先做好，才換掉舊的
                        _retire(old, old_root)
                    if out is not None:
                        dst = p.with_name(f"{p.stem}_edit.jpg")
                        os.replace(tmp, dst)
                        new_size = dst.stat().st_size
                    redo.discard(r)
                    done[r] = [size, new_size, rep.verdict, rep.scene]
                except Exception as e:
                    row = _fail(p, e, tmp, log)
            rows.append(row)
            if on_row:
                on_row(row)
            state["redo"] = sorted(redo)                # 每張都記：中斷時才不會把剛修好的誤認成「家人手動修的」
            _save(state_file, state)
            mark(r, False)
            if len(rows) % 50 == 0:
                log.info("修圖：%d/%d", len(rows), len(batch))

    def work():
        while True:
            with lock:
                if not queue or crash or time.time() > end:   # 新旅程一次進來很多張：做到時間到，其餘下次接著修
                    return
                job = queue.pop(0)
            mp = min(BIG_MP, _megapixels(job[0]))
            with room:
                while not (not load or sum(load) + mp <= BIG_MP and not quiet() or crash):   # 沒有別張在修就一定能修
                    room.wait(60)                           # 盤中結束沒有人會通知，自己每分鐘看一次
                load.append(mp)                         # 記每張的大小，不用加減：小數誤差會讓大檔永遠排不進去（12/27 20:30 卡了一整天）
            try:
                if not crash:
                    one(*job)
            except BaseException as e:
                crash.append(e)
            finally:
                with room:
                    load.remove(mp)
                    room.notify_all()

    # 曾經中斷的最後單獨修，才知道是不是它的問題
    for jobs, n in (([t for t in batch if t[1] not in hurt], max(1, cfg["workers"])), ([t for t in batch if t[1] in hurt], 1)):
        queue[:] = jobs
        ts = [threading.Thread(target=work) for _ in range(min(n, len(jobs)))]
        for t in ts:
            t.start()
        for t in ts:
            t.join()
        if crash:
            raise crash[0]
    state["redo"] = sorted(redo)
    _save(state_file, state)
    now.unlink(missing_ok=True)
    (state_dir / "retouch_left").write_text(str(len(todo) - len(rows)))   # run.sh 看這個決定要不要整天跑
    if len(todo) > len(rows):
        log.info("修圖：還有 %d 張留到下次", len(todo) - len(rows))
    return rows


def run_isolated(day_folders, cfg_in: dict, state_dir: Path, model_dir: Path, log, trips_file: Path, chunk=400) -> list[dict]:
    """正式執行用：修圖放在另一個程式裡，一次最多 chunk 張就換新的。萬一被系統停掉，只停那個程式，
    這邊接著重開，做不完也一定會繼續做展示版和報告（12/24 整個停掉，修好的 2,850 張都沒上傳）。"""
    cfg = {"max_per_run": MAX_PER_RUN, "max_minutes": MAX_MINUTES, **cfg_in}
    end, left, rows, dead = time.time() + cfg["max_minutes"] * 60, cfg["max_per_run"], [], 0
    job, res = state_dir / "retouch_job.json", state_dir / "retouch_rows.jsonl"
    while left > 0 and time.time() < end and dead < 10:
        res.unlink(missing_ok=True)
        n = min(chunk, left)
        _save(job, dict(days=[str(d) for d in day_folders], state=str(state_dir), model=str(model_dir), trips=str(trips_file), rows=str(res),
                        cfg={**cfg_in, "max_per_run": n, "max_minutes": max(0, (end - time.time()) / 60)}))
        stop = min(end, float(os.environ.get("SORTER_STOP") or end))
        try:                                            # 萬一卡住：過了收工時間 30 分鐘就停掉，不擋到隔天早上的整理
            rc = subprocess.run([sys.executable, str(Path(__file__).resolve()), "--worker", str(job)], timeout=max(0, stop - time.time()) + STUCK_SEC).returncode
        except subprocess.TimeoutExpired:
            rc = "卡住"
        got = [json.loads(x) for x in res.read_text(encoding="utf-8").splitlines() if x.endswith("}")] if res.exists() else []
        rows += got
        left -= len(got)
        if rc == 0 and len(got) < n:                    # 都做完了，或時間到了
            break
        if rc != 0:
            dead += 1
            log.warning("修圖程式中斷（代碼 %s），接著做下一批", rc)
    for f in (job, res):
        f.unlink(missing_ok=True)
    for r, (_, k) in _json(state_dir / "retouch_state.json", {}).get("hurt", {}).items():
        if k >= 2:
            rows.append(dict(status="錯誤", folder=r.split("/")[1], file=r.split("/")[-1], actions="修這張會中斷，先用原檔", verdict=""))
    return rows


def _worker(job: Path) -> int:
    import photo_sorter as ps
    try:                                                # 記憶體不夠時，先停這個，不要停到主程式
        Path("/proc/self/oom_score_adj").write_text("1000")
    except OSError:
        pass
    j = json.loads(job.read_text(encoding="utf-8"))
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)
    logs = Path(j["state"]).parent / "logs"
    if logs.is_dir():
        h = logging.FileHandler(logs / "修圖紀錄.log", encoding="utf-8")
        h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
        logging.getLogger().addHandler(h)
    with open(j["rows"], "a", encoding="utf-8") as f:
        def on_row(r):
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
            f.flush()
        run_enhance([Path(d) for d in j["days"]], j["cfg"], Path(j["state"]), Path(j["model"]), True, logging.getLogger("retouch"), ps,
                    trips=ps.load_trips(Path(j["trips"]))[1], on_row=on_row)
    return 0


def format_report(rows: list[dict]) -> str:
    from collections import Counter
    if not rows:
        return "修圖：沒有新照片要修\n"
    c = Counter(r["status"] for r in rows)
    lines = ["修圖：" + "、".join(f"{k} {v} 張" for k, v in c.most_common())]
    sc = Counter(r["actions"].split("｜")[0] for r in rows if r["status"] != "錯誤" and r["actions"])
    if sc:
        lines.append("環境：" + "、".join(f"{k} {v}" for k, v in sc.most_common()))
    for r in rows:
        if r["status"] in ("已修圖", "錯誤") or r["status"].startswith("放棄"):
            lines.append(f"   {r['status']}｜{r['folder']}／{r['file']}｜{r['actions']}")
    return "\n".join(lines) + "\n"


if __name__ == "__main__" and sys.argv[1:2] == ["--worker"]:
    sys.exit(_worker(Path(sys.argv[2])))
