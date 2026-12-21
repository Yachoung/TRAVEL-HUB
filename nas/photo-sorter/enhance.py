# -*- coding: utf-8 -*-
"""
自動輕量修圖（photo-sorter v2.5，試點）：先診斷、再對症，本來就好的不動。

使用者要求（2026-12-21）：
  - 只調亮暗差（類 HDR）、拍攝時就過曝或太暗的、色調、避免人臉蠟黃（偏白皙粉嫩）。
  - 不做 AI 修臉（怕修糊）、不改內容、原檔保留，成品叫 _edit。
  - 怕把本來好看的修壞 → 每項都先量，超出範圍才修、依程度決定強弱；修完再量一次，變差就放棄。

量什麼（縮到 1024 px 量）：
  亮度 L（Lab，0–255）：過曝比例（≥250）、死黑比例（≤8）、中位數、2%／98% 位置。
  人臉（SCRFD＋106 點，跟 cull.py 同一組模型）：主角臉的亮度 L*（0–100）、膚色色相角 h=atan2(b*, a*)。
  夜景／彩色燈光：中位數很暗、或高彩度像素很多 → 色調一律不動，只做很輕的亮度。
修什麼：
  1. 臉太暗（L* < 56）：整體中間調提亮（gamma）＋臉部局部提亮，目標 L* 約 64。
  2. 沒有臉、整張偏暗（中位數 < 85，不是夜景）：中間調提亮。
  3. 高光壓回（≥250 的比例 > 0.5%，或 98% 位置 > 247）：高光肩部曲線。
  4. 亮暗差大（逆光、臉比背景暗很多、死黑 > 3%）：CLAHE 局部對比，跟原圖混合（類 HDR，強度上限 45%）。
  5. 膚色：色相角 > 62°（偏黃、蠟黃）往 52° 拉；< 35°（偏紅，雨天常見）往 45° 拉；只動臉部區域、只動接近膚色的像素。
  6. 整體色偏：只看低彩度的中間調像素（灰白牆、雲），平均 a*/b* 偏離 > 4 才修一半；夜景、紅葉滿版、彩色燈光不修。
"""
from __future__ import annotations

import math
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

import cv2
import numpy as np

DEFAULTS = {
    "face_target": 62.0,      # 臉部 L*（0–100）目標
    "face_dark": 55.0,        # 低於這個才提亮
    "dark_median": 85,        # 沒有臉時，中位數（0–255）低於這個才提亮
    "hi_frac": 0.005,         # 過曝比例門檻
    "skin_yellow": 62.0,      # 膚色色相角上限（度）
    "skin_red": 35.0,         # 膚色色相角下限
    "cast": 4.0,              # 灰色像素平均 a*/b* 偏離門檻
    "hdr_max": 1.0,
    "quality": 92,
    "vivid_chroma": 22.0,     # 中間調平均彩度低於這個（陰天、雨天常見）才加鮮豔度
    "face_chroma": 20.0,      # 膚色彩度低於這個＝氣色差、慘白，補一點紅潤
}


@dataclass
class Report:
    actions: list = field(default_factory=list)   # [(名稱, 強度 0–1, 原因)]
    before: dict = field(default_factory=dict)
    after: dict = field(default_factory=dict)
    verdict: str = ""                              # "修" / "不用修" / "放棄（…）"


# ───────────── 量測 ─────────────

def _small(img, px=1024):
    h, w = img.shape[:2]
    s = px / max(h, w)
    return cv2.resize(img, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA) if s < 1 else img, min(1.0, s)


def faces_in(img_small, model) -> list:
    """主角臉：寬 ≥ 畫面 4% 且 ≥ 最大臉 55%。回傳 [(box, 106 點)]。"""
    if model is None:
        return []
    boxes = model.detect(img_small)
    if len(boxes) == 0:
        return []
    W = img_small.shape[1]
    wmax = max(b[2] - b[0] for b in boxes)
    out = []
    for b in boxes:
        bw = b[2] - b[0]
        if bw >= 0.04 * W and bw >= 0.55 * wmax:
            out.append((b[:4].copy(), model.landmarks(img_small, b)))
    return out


def skin_mask(shape, faces, feather=True) -> np.ndarray:
    """臉部區域（106 點的外框，往上補額頭），羽化邊緣。0–1 float32。"""
    m = np.zeros(shape[:2], np.uint8)
    for box, pts in faces:
        hull = cv2.convexHull(pts.astype(np.float32)).astype(np.int32)
        cv2.fillConvexPoly(m, hull, 255)
        x1, y1, x2, y2 = box.astype(int)
        cv2.ellipse(m, ((x1 + x2) // 2, y1 + (y2 - y1) // 3), ((x2 - x1) // 2, (y2 - y1) // 3), 0, 180, 360, 255, -1)
    if feather and m.any():
        k = max(3, int(0.02 * max(shape[:2])) | 1)
        m = cv2.GaussianBlur(m, (k * 4 + 1, k * 4 + 1), 0)
    return m.astype(np.float32) / 255


def measure(img_bgr, model, faces=None, skin=None) -> dict:
    sm, s = _small(img_bgr)
    lab = cv2.cvtColor(sm, cv2.COLOR_BGR2LAB)
    L = lab[..., 0]
    a = lab[..., 1].astype(np.float32) - 128
    b = lab[..., 2].astype(np.float32) - 128
    chroma = np.hypot(a, b)
    m = {
        "hi": float((L >= 250).mean()), "lo": float((L <= 8).mean()),
        "p2": float(np.percentile(L, 2)), "p50": float(np.median(L)), "p98": float(np.percentile(L, 98)),
        "colorful": float((chroma > 35).mean()),
    }
    mid = (L > 30) & (L < 230)
    m["chroma_mean"] = float(chroma[mid].mean()) if mid.any() else 0.0
    m["night"] = m["p50"] < 70 or (m["colorful"] > 0.35 and m["p50"] < 110)
    m["colored_light"] = m["colorful"] > 0.35
    gray = (chroma < 12) & (L > 60) & (L < 220)
    m["gray_frac"] = float(gray.mean())
    m["cast_a"] = float(a[gray].mean()) if gray.sum() > 500 else 0.0
    m["cast_b"] = float(b[gray].mean()) if gray.sum() > 500 else 0.0
    if faces is None:
        faces = faces_in(sm, model)
    m["faces"] = len(faces)
    m["_faces_small"] = faces
    m["_scale"] = s
    if faces:
        fm = skin_mask(sm.shape, faces, feather=False) > 0.5
        # 只取像膚色的像素（排除眼鏡、頭髮、嘴巴）
        sk = fm & (L > 40) & (chroma > 5) & (chroma < 45) if skin is None else skin   # 修完再量時用同一批像素
        m["_skin"] = sk
        if sk.sum() > 50:
            Lf = L[sk].astype(np.float32) * 100 / 255
            m["face_L"] = float(np.median(Lf))
            m["face_a"] = float(np.median(a[sk]))
            m["face_b"] = float(np.median(b[sk]))
            m["face_h"] = math.degrees(math.atan2(m["face_b"], m["face_a"]))
            m["face_c"] = math.hypot(m["face_a"], m["face_b"])
            m["bg_p90"] = float(np.percentile(L[~fm], 90)) * 100 / 255
            # 膚色色相離正常範圍太遠（< 15° 或 > 85°）＝彩色燈光（teamLab、霓虹），不是膚色問題
            if not 15 <= m["face_h"] <= 85:
                m["colored_light"] = True
    return m


# ───────────── 診斷 ─────────────

def plan(m: dict, cfg: dict) -> list:
    acts = []
    clamp = lambda x: max(0.0, min(1.0, x))
    has_face = "face_L" in m and not m.get("colored_light")
    if has_face and m["face_L"] < cfg["face_dark"]:
        s = clamp((cfg["face_target"] - m["face_L"]) / 22)
        acts.append(("臉部提亮", s, f"臉部亮度 {m['face_L']:.0f}（目標約 {cfg['face_target']:.0f}）"))
    elif not has_face and m["p50"] < cfg["dark_median"] and not m["night"]:
        acts.append(("中間調提亮", clamp((cfg["dark_median"] + 15 - m["p50"]) / 60), f"整張偏暗（中位數 {m['p50']:.0f}）"))
    if m["hi"] > cfg["hi_frac"] or m["p98"] > 247:
        acts.append(("高光壓回", clamp(m["hi"] / 0.04 + 0.3), f"過曝 {m['hi'] * 100:.1f}%"))
    backlit = has_face and m.get("bg_p90", 0) - m["face_L"] > 35 and m["face_L"] < 62
    if (m["lo"] > 0.03 or backlit) and m["p98"] - m["p2"] > 200 and not m["night"] and not m.get("colored_light"):
        why = "逆光：臉比背景暗很多" if backlit else f"死黑 {m['lo'] * 100:.1f}%"
        acts.append(("亮暗差（HDR）", clamp(0.5 + m["lo"] * 5), why))
    if has_face and m["faces"] and not m["night"]:
        h = m["face_h"]
        if h > cfg["skin_yellow"]:
            acts.append(("膚色去黃", clamp((h - 55) / 20), f"膚色色相 {h:.0f}°（偏黃）"))
        elif h < cfg["skin_red"]:
            acts.append(("膚色去紅", clamp((45 - h) / 20), f"膚色色相 {h:.0f}°（偏紅）"))
    if has_face and m["faces"] and not m["night"] and m["face_c"] < cfg["face_chroma"]:
        acts.append(("氣色", clamp((cfg["face_chroma"] + 4 - m["face_c"]) / 10), f"膚色彩度 {m['face_c']:.0f}（偏白、氣色差）"))
    if not m["night"] and not m.get("colored_light") and m["chroma_mean"] < cfg["vivid_chroma"]:
        acts.append(("鮮豔度", clamp((cfg["vivid_chroma"] + 6 - m["chroma_mean"]) / 14), f"整體彩度 {m['chroma_mean']:.0f}（偏灰）"))
    if not m["night"] and not m.get("colored_light") and m["gray_frac"] > 0.04 and m["colorful"] < 0.3:
        dev = math.hypot(m["cast_a"], m["cast_b"])
        if dev > cfg["cast"]:
            acts.append(("色偏", clamp((dev - cfg["cast"]) / 8 + 0.3), f"灰色區域偏 a{m['cast_a']:+.0f} b{m['cast_b']:+.0f}"))
    return acts


# ───────────── 修正 ─────────────

def _lut(fn) -> np.ndarray:
    x = np.arange(256, dtype=np.float32) / 255
    return np.clip(fn(x) * 255 + 0.5, 0, 255).astype(np.uint8)


def _skin_like(A, B, m) -> np.ndarray:
    """跟這張照片量到的膚色越接近，權重越高（0–1）；衣服、頭髮、背景幾乎是 0。"""
    a = A.astype(np.float32) - 128 - m["face_a"]
    b = B.astype(np.float32) - 128 - m["face_b"]
    return np.exp(-(a * a + b * b) / (2 * 10.0 ** 2))


def apply(img_bgr, m: dict, acts: list, model, cfg: dict, strip: int = 512) -> np.ndarray:
    """遮罩和亮度底圖在小圖上算好再放大成 uint8；逐條（每 512 列）做浮點運算 → 4000 萬像素約 1 GB 以內記憶體。"""
    lab = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2LAB)
    L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]       # 直接改 lab 裡的資料
    H, W = L.shape
    names = {n: s for n, s, _ in acts}
    fmask8 = None
    if m.get("_faces_small"):
        sm_shape = (int(round(H * m["_scale"])), int(round(W * m["_scale"])))
        fm = skin_mask(sm_shape, m["_faces_small"])
        fmask8 = cv2.resize((fm * 255).astype(np.uint8), (W, H), interpolation=cv2.INTER_LINEAR)
    base8 = None
    if "亮暗差（HDR）" in names:
        sh_, sw_ = (256, max(1, int(256 * W / H))) if H >= W else (max(1, int(256 * H / W)), 256)
        base = cv2.resize(L, (sw_, sh_), interpolation=cv2.INTER_AREA)
        # 保留邊緣的模糊（雙邊濾波）：暗的人像和亮的天空不會互相「滲色」，避免光暈
        for _ in range(3):
            base = cv2.bilateralFilter(base, 9, 25, 7)
        base8 = cv2.resize(base, (W, H), interpolation=cv2.INTER_LINEAR)

    # 1/2. 中間調提亮（gamma，整張）
    lift = names.get("臉部提亮", names.get("中間調提亮"))
    if lift is not None:
        L[:] = cv2.LUT(L, _lut(lambda x: x ** (1 - 0.32 * lift)))
        if "臉部提亮" in names:
            boost_lut = _lut(lambda x: np.minimum(1, x + 0.14 * lift * (1 - x)))
    hdr = names.get("亮暗差（HDR）")
    for y0 in range(0, H, strip):
        y1 = min(H, y0 + strip)
        Ls, As, Bs = L[y0:y1], A[y0:y1], B[y0:y1]
        skin = None
        if fmask8 is not None:
            skin = fmask8[y0:y1].astype(np.float32) / 255 * _skin_like(As, Bs, m)
        if lift is not None and "臉部提亮" in names and skin is not None:
            boost = cv2.LUT(Ls, boost_lut)
            Ls[:] = (Ls * (1 - skin) + boost * skin + 0.5).astype(np.uint8)
        # 4. 局部亮暗（像修圖軟體的「陰影／亮部」）
        if hdr is not None:
            k = hdr * cfg["hdr_max"]
            base = base8[y0:y1].astype(np.float32) / 255
            Lf = Ls.astype(np.float32) / 255
            # 黑衣服、黑頭髮要維持黑：真正的深黑幾乎不動，只提亮「看得到細節的暗部」
            shadow = np.clip(1 - base / 0.45, 0, 1) ** 1.5 * np.clip((Lf - 0.04) / 0.14, 0, 1)
            high = np.clip((base - 0.75) / 0.25, 0, 1)
            Lf += k * 0.40 * shadow * (1 - Lf) - k * 0.18 * high * Lf
            Ls[:] = np.clip(Lf * 255 + 0.5, 0, 255).astype(np.uint8)
        # 色彩（逐條）
        Af, Bf = As.astype(np.float32), Bs.astype(np.float32)
        if skin is not None and ("膚色去黃" in names or "膚色去紅" in names):
            a0, b0 = m["face_a"], m["face_b"]
            target = 52.0 if "膚色去黃" in names else 45.0
            s = names.get("膚色去黃", names.get("膚色去紅"))
            r = math.hypot(a0, b0)
            h1 = math.radians(m["face_h"] + (target - m["face_h"]) * 0.7 * s)
            da = max(-4, min(4, r * math.cos(h1) - a0))
            db = max(-7, min(7, r * math.sin(h1) - b0))
            Af += da * skin
            Bf += db * skin
        if "氣色" in names and skin is not None:
            # 7. 氣色：膚色像素往「紅潤」補一點
            Af += 3.5 * names["氣色"] * skin
            Bf += 1.5 * names["氣色"] * skin
        if "鮮豔度" in names:
            # 8. 鮮豔度：原本越不鮮豔加越多，已經很鮮豔的（紅葉、燈籠）幾乎不動；膚色只加一半
            a, b = Af - 128, Bf - 128
            gain = 1 + 0.35 * names["鮮豔度"] * np.clip(1 - np.hypot(a, b) / 50, 0, 1)
            if skin is not None:
                gain = 1 + (gain - 1) * (1 - 0.5 * skin)
            Af, Bf = 128 + a * gain, 128 + b * gain
        if "色偏" in names:
            # 6. 整體色偏修一半；不動膚色（不然臉會變淡）
            keep = 1 - skin if skin is not None else 1
            Af -= m["cast_a"] * 0.5 * names["色偏"] * keep
            Bf -= m["cast_b"] * 0.5 * names["色偏"] * keep
        As[:] = np.clip(Af + 0.5, 0, 255).astype(np.uint8)
        Bs[:] = np.clip(Bf + 0.5, 0, 255).astype(np.uint8)
    if hdr is not None:
        # 暗部提亮後畫面會變平，補一點中間調對比（暗部不加，避免變死黑）
        k = 0.22 * hdr
        L[:] = cv2.LUT(L, _lut(lambda x: x + k * (x - 0.5) * (1 - np.abs(2 * x - 1)) * np.clip((x - 0.15) / 0.2, 0, 1)))
    if "高光壓回" in names:
        s, k = names["高光壓回"], 0.82

        def shoulder(x):
            t = np.clip((x - k) / (1 - k), 0, 1)       # 白色維持白色，只把接近過曝的高光往下壓
            return np.where(x > k, k + (1 - k) * (t - 0.6 * s * t * (1 - t)), x)
        L[:] = cv2.LUT(L, _lut(shoulder))
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)


def judge(before: dict, after: dict, acts: list, cfg: dict) -> Optional[str]:
    """修完變差 → 回傳原因（放棄修圖版）。"""
    if after["hi"] > before["hi"] + 0.003:
        return "過曝變多"
    if "face_L" in before and "face_L" in after:
        if abs(after["face_L"] - cfg["face_target"]) > abs(before["face_L"] - cfg["face_target"]) + 2:
            return "臉部亮度離目標更遠"
        if after["face_L"] > 80:
            return "臉太白"
        if after.get("face_c", 99) < before.get("face_c", 0) - 2:
            return "臉色變淡"
    if after["lo"] > before["lo"] + 0.01:
        return "死黑變多"
    if abs(after["p50"] - before["p50"]) > 45:
        return "整體亮度變化太大"
    return None


def enhance(img_bgr, model, cfg: Optional[dict] = None) -> tuple[Optional[np.ndarray], Report]:
    cfg = {**DEFAULTS, **(cfg or {})}
    rep = Report()
    m = measure(img_bgr, model)
    rep.before = {k: v for k, v in m.items() if not k.startswith("_")}
    acts = plan(m, cfg)
    rep.actions = acts
    if not acts:
        rep.verdict = "不用修"
        return None, rep
    out = apply(img_bgr, m, acts, model, cfg)
    m2 = measure(out, model, faces=m["_faces_small"], skin=m.get("_skin"))
    rep.after = {k: v for k, v in m2.items() if not k.startswith("_")}
    bad = judge(m, m2, acts, cfg)
    if bad:
        rep.verdict = f"放棄（{bad}）"
        return None, rep
    rep.verdict = "修"
    return out, rep


# ───────────── 每晚流程（photo_sorter.py 連拍篩選之後呼叫） ─────────────

ENHANCE_EXT = {".jpg", ".jpeg", ".heic", ".heif", ".png"}


def _candidates(day_folders, ps) -> list[Path]:
    out = []
    for d in day_folders:
        if not d.is_dir():
            continue
        names = {p.name for p in d.iterdir()}
        for p in sorted(d.iterdir()):
            if p.suffix.lower() not in ENHANCE_EXT or "_edit" in p.stem or not ps.PREFIX_RE.match(p.stem):
                continue
            if f"{p.stem}_edit.jpg" in names or f"{p.stem}_edit{p.suffix}" in names:
                continue      # 已經有修圖版（App、Claude 以前修的，或前幾晚修的）
            out.append(p)
    return out


def _load(path: Path):
    from PIL import Image, ImageOps
    im = Image.open(path)
    icc = im.info.get("icc_profile")
    rgb = ImageOps.exif_transpose(im).convert("RGB")
    return im, rgb, icc


def run_enhance(day_folders, cfg_in: dict, state_dir: Path, model_dir: Path, execute: bool, log, ps) -> list[dict]:
    """每天資料夾裡還沒有修圖版的照片：先量再修，修了就存 <原名>_edit.jpg（原檔不動）。
    不用修／放棄的記在 state/enhance_cache.json，之後不再重算。每次最多 max_per_run 張（第一次大量時分幾晚做）。"""
    import json
    cfg = {**DEFAULTS, "max_per_run": 400, **cfg_in}
    cache_file = state_dir / "enhance_cache.json"
    try:
        cache = json.loads(cache_file.read_text(encoding="utf-8"))
    except Exception:
        cache = {}
    todo = []
    for p in _candidates(day_folders, ps):
        key = f"{p.name}|{p.stat().st_size}"
        if key not in cache:
            todo.append((p, key))
    rows = []
    if not execute:
        log.info("修圖：%d 張還沒有修圖版（試跑不修）", len(todo))
        return [dict(status="試跑-會檢查", folder=p.parent.name, file=p.name, actions="", verdict="") for p, _ in todo]
    if not todo:
        return rows
    import cull
    cull.ensure_models(model_dir, log)
    model = cull.FaceModel(model_dir)
    for i, (p, key) in enumerate(todo[: cfg["max_per_run"]]):
        try:
            im, rgb, icc = _load(p)
            bgr = np.asarray(rgb)[:, :, ::-1].copy()
            out, rep = enhance(bgr, model, cfg)
            acts = "、".join(f"{n}{int(s * 100)}%" for n, s, _ in rep.actions)
            if out is None:
                cache[key] = rep.verdict
                rows.append(dict(status=rep.verdict, folder=p.parent.name, file=p.name, actions=acts, verdict=rep.verdict))
            else:
                from PIL import Image
                dst = p.with_name(f"{p.stem}_edit.jpg")
                tmp = dst.with_name("." + dst.name + ".part")
                exif = ps.exif_for_reencode(im)
                Image.fromarray(out[:, :, ::-1]).save(tmp, "JPEG", quality=cfg["quality"], exif=exif.tobytes(),
                                                      icc_profile=icc, subsampling=0)
                os.replace(tmp, dst)
                cache[key] = "修"
                rows.append(dict(status="已修圖", folder=p.parent.name, file=dst.name, actions=acts, verdict="修"))
            im.close()
        except Exception as e:
            log.warning("修圖失敗 %s：%s", p, e)
            rows.append(dict(status="錯誤", folder=p.parent.name, file=p.name, actions=str(e), verdict=""))
        if i % 20 == 19:
            log.info("修圖：%d/%d", i + 1, min(len(todo), cfg["max_per_run"]))
            cache_file.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    cache_file.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    left = len(todo) - cfg["max_per_run"]
    if left > 0:
        log.info("修圖：還有 %d 張留到下次", left)
    return rows


def format_report(rows: list[dict]) -> str:
    from collections import Counter
    if not rows:
        return "修圖：沒有新照片要修\n"
    c = Counter(r["status"] for r in rows)
    lines = ["修圖：" + "、".join(f"{k} {v} 張" for k, v in c.most_common())]
    for r in rows:
        if r["status"] in ("已修圖", "錯誤") or r["status"].startswith("放棄"):
            lines.append(f"   {r['status']}｜{r['folder']}／{r['file']}｜{r['actions']}")
    return "\n".join(lines) + "\n"
