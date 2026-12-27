# -*- coding: utf-8 -*-
"""
連拍篩選（photo-sorter v2）

在旅程每天資料夾裡，把「同一個人、幾秒內連拍、畫面幾乎一樣」的照片分成一組，
每組只留分數最高的 1 張，其餘（連同程式做的修圖版）移到「待刪照片」，30 天後才真的刪；留下的若有閉眼或臉糊、而同組有好的，也一樣。
單張照片（不是連拍）不刪，只在報告列「建議檢查」。

判斷方式（跟《旅行影集做法》同一套）：
  - 人臉：SCRFD 偵測（det_10g.onnx）＋ 106 點特徵（2d106det.onnx），onnxruntime 純 CPU。
  - 閉眼：眼睛高/寬比 < 0.21（左眼點 33–42、右眼 87–96 取較小值）。只看主角臉（寬度 ≥ 最大臉 55% 且 ≥ 畫面 4%）。
  - 失焦：臉部裁切縮到寬 128 的 Laplacian 變異數；沒有臉就看整張中央。
  - 相似：dHash（64 位元）差距 ≤ 設定值，且與前一張相隔 ≤ 設定秒數。
  - 分數：−1000×閉眼人數 ＋ 40×主角臉數 ＋ 25×log(清晰度)。

模型第一次使用時從 insightface 的 GitHub releases 下載（buffalo_l.zip，只取兩個檔，約 22MB）。
"""
from __future__ import annotations

import datetime
import filecmp
import io
import json
import math
import os
import re
import shutil
import urllib.request
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

import numpy as np

MODEL_URL = "https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_l.zip"
MODEL_FILES = ("det_10g.onnx", "2d106det.onnx")
CULL_EXT = {".jpg", ".jpeg", ".heic", ".heif", ".png"}
NAME_RE = re.compile(r"^(\d{1,2})-(\d{1,2})_(\d{2})(\d{2})(\d{2})_([^_]+)_(.+)$")

DEFAULTS = {
    "enabled": True,
    "keep": 1,                 # 每組只留最好的 1 張（使用者 2026-12-27；原本 2 張，相簿裡一對一對的）。NAS 上舊 config.json 的 keep_per_group、burst_gap_sec 不再使用
    "gap_sec": 20,             # 隔幾秒內算同一次拍（原本 5 秒）
    "dhash_max": 20,
    "ear_closed": 0.21,
    "face_blur_min": 60,
    "global_blur_ratio": 0.35,
    "analyze_px": 1600,
}


# ───────────── 待刪照片（使用者 12/24：連拍不要直接刪，30 天後才刪）─────────────
TRASH_NAME = "待刪照片"     # 放在 docker/photo-sorter 底下，不會出現在 Synology Photos
TRASH_DAYS = 30
TRASH_NOTE = """這裡是照片整理篩掉的照片（連拍、同一張的重複副本）。
每個日期資料夾會在 30 天後自動刪除。

想留下某一張：
1. 把它搬回 photo 裡原本的旅程資料夾（這裡的資料夾名稱跟原本一樣）。
2. 檔名最後加上 _keep，例如 12-11_105955_iPhone_IMG_5563_keep.jpg，下次就不會再被篩掉。
"""


def to_trash(path: Path, state_dir: Path, today: Optional[datetime.date] = None) -> Path:
    """移到待刪區。先複製、逐位元比對相同，才刪原本那份；中間出錯就丟例外，原本那份不動。"""
    root = Path(state_dir).parent / TRASH_NAME
    day = (today or datetime.date.today()).isoformat()
    folder = root / day / path.parent.parent.name / path.parent.name
    folder.mkdir(parents=True, exist_ok=True)
    note = root / "說明.txt"
    if not note.exists():
        note.write_text(TRASH_NOTE, encoding="utf-8")
    dst, n = folder / path.name, 2
    while dst.exists():
        dst = folder / f"{path.stem}_{n}{path.suffix}"
        n += 1
    tmp = folder / f".{dst.name}.part"
    try:
        shutil.copy2(path, tmp)
        if not filecmp.cmp(path, tmp, shallow=False):
            raise OSError("複製後內容不同")
        os.replace(tmp, dst)
    finally:
        tmp.unlink(missing_ok=True)
    path.unlink()
    return dst


def purge_trash(state_dir: Path, log, today: Optional[datetime.date] = None) -> int:
    """刪掉滿 30 天的日期資料夾。只認 YYYY-MM-DD 這種名字，其他東西一律不碰。"""
    root = Path(state_dir).parent / TRASH_NAME
    limit = (today or datetime.date.today()) - datetime.timedelta(days=TRASH_DAYS)
    n = 0
    for d in sorted(root.iterdir()) if root.is_dir() else []:
        if d.is_symlink() or not d.is_dir() or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d.name):
            continue
        try:
            if datetime.date.fromisoformat(d.name) <= limit:
                shutil.rmtree(d)
                n += 1
        except (ValueError, OSError) as e:
            log.warning("待刪照片：%s 沒清掉（%s）", d.name, e)
    if n:
        log.info("待刪照片：清掉 %d 個滿 %d 天的資料夾", n, TRASH_DAYS)
    return n


# ───────────── 模型 ─────────────

def ensure_models(model_dir: Path, log) -> None:
    if all((model_dir / f).exists() for f in MODEL_FILES):
        return
    model_dir.mkdir(parents=True, exist_ok=True)
    log.info("第一次使用連拍篩選：下載人臉模型（約 280MB 壓縮檔，只留 22MB）…")
    tmp = model_dir / "buffalo_l.zip.part"
    urllib.request.urlretrieve(MODEL_URL, tmp)
    with zipfile.ZipFile(tmp) as z:
        for name in z.namelist():
            base = os.path.basename(name)
            if base in MODEL_FILES:
                (model_dir / base).write_bytes(z.read(name))
    tmp.unlink()
    missing = [f for f in MODEL_FILES if not (model_dir / f).exists()]
    if missing:
        raise RuntimeError(f"模型下載不完整：{missing}")


class FaceModel:
    def __init__(self, model_dir: Path):
        import onnxruntime as ort
        so = ort.SessionOptions()
        so.intra_op_num_threads = max(1, (os.cpu_count() or 2) - 1)  # 留一顆核心給 NAS
        so.enable_cpu_mem_arena = False                 # 不預留大塊記憶體：修一張從約 850 MB 降到 550 MB，速度一樣（12/27 雲端量的）
        prov = ["CPUExecutionProvider"]
        self.det = ort.InferenceSession(str(model_dir / "det_10g.onnx"), so, providers=prov)
        self.lmk = ort.InferenceSession(str(model_dir / "2d106det.onnx"), so, providers=prov)
        self.det_in = self.det.get_inputs()[0].name
        self.lmk_in = self.lmk.get_inputs()[0].name

    def detect(self, img_bgr: np.ndarray, size=640, thresh=0.5):
        import cv2
        h, w = img_bgr.shape[:2]
        scale = size / max(h, w)
        nh, nw = int(round(h * scale)), int(round(w * scale))
        canvas = np.zeros((size, size, 3), np.uint8)
        canvas[:nh, :nw] = cv2.resize(img_bgr, (nw, nh))
        blob = cv2.dnn.blobFromImage(canvas, 1 / 128.0, (size, size), (127.5, 127.5, 127.5), swapRB=True)
        outs = self.det.run(None, {self.det_in: blob})
        boxes, scores = [], []
        for i, stride in enumerate((8, 16, 32)):
            sc = outs[i].reshape(-1)
            bb = outs[i + 3].reshape(-1, 4) * stride
            fh = fw = size // stride
            centers = np.stack(np.mgrid[:fh, :fw][::-1], axis=-1).astype(np.float32).reshape(-1, 2) * stride
            centers = np.repeat(centers, 2, axis=0)
            keep = np.where(sc >= thresh)[0]
            if len(keep):
                c = centers[keep]
                d = bb[keep]
                boxes.append(np.stack([c[:, 0] - d[:, 0], c[:, 1] - d[:, 1], c[:, 0] + d[:, 2], c[:, 1] + d[:, 3]], 1))
                scores.append(sc[keep])
        if not boxes:
            return np.zeros((0, 5), np.float32)
        b = np.concatenate(boxes) / scale
        s = np.concatenate(scores)
        idx = cv2.dnn.NMSBoxes([[float(x1), float(y1), float(x2 - x1), float(y2 - y1)] for x1, y1, x2, y2 in b],
                               s.tolist(), thresh, 0.4)
        idx = np.array(idx).reshape(-1)
        return np.hstack([b[idx], s[idx, None]]).astype(np.float32)

    def landmarks(self, img_bgr: np.ndarray, box) -> np.ndarray:
        import cv2
        x1, y1, x2, y2 = box[:4]
        cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
        s = 192 / (max(x2 - x1, y2 - y1) * 1.5)
        M = np.array([[s, 0, 96 - cx * s], [0, s, 96 - cy * s]], np.float32)
        crop = cv2.warpAffine(img_bgr, M, (192, 192), borderValue=0)
        blob = cv2.dnn.blobFromImage(crop, 1.0, (192, 192), (0, 0, 0), swapRB=True)
        pred = self.lmk.run(None, {self.lmk_in: blob})[0].reshape(-1, 2)[-106:]
        pred = (pred + 1) * 96
        IM = cv2.invertAffineTransform(M)
        return pred @ IM[:, :2].T + IM[:, 2]


# ───────────── 分析一張照片 ─────────────

def load_for_analysis(path: Path, max_px: int):
    """讀成 BGR、依 EXIF 轉正、縮到長邊 max_px。JPEG 用 draft 直接低解析度解碼（4000 萬畫素也快）。"""
    from PIL import Image, ImageOps
    with Image.open(path) as im:
        if im.format == "JPEG":
            im.draft("RGB", (max_px, max_px))
        im = ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((max_px, max_px))
        arr = np.asarray(im)[:, :, ::-1].copy()
    return arr


def dhash(gray: np.ndarray) -> int:
    import cv2
    s = cv2.resize(gray, (9, 8), interpolation=cv2.INTER_AREA)
    bits = (s[:, 1:] > s[:, :-1]).flatten()
    return int("".join("1" if b else "0" for b in bits), 2)


def sharpness(gray: np.ndarray, width=128) -> float:
    import cv2
    if gray.size == 0:
        return 0.0
    h, w = gray.shape[:2]
    g = cv2.resize(gray, (width, max(1, int(h * width / max(w, 1)))), interpolation=cv2.INTER_AREA)
    return float(cv2.Laplacian(g, cv2.CV_64F).var())


def eye_ratio(pts: np.ndarray) -> float:
    def r(p):
        w = p[:, 0].max() - p[:, 0].min()
        return (p[:, 1].max() - p[:, 1].min()) / w if w > 0 else 1.0
    return min(r(pts[33:43]), r(pts[87:97]))


def analyze(path: Path, model: FaceModel, cfg: dict) -> dict:
    import cv2
    img = load_for_analysis(path, cfg["analyze_px"])
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    H, W = gray.shape
    faces = model.detect(img)
    res = {"dhash": dhash(gray), "faces": 0, "closed": 0, "face_sharp": None,
           "global_sharp": sharpness(gray[H // 6: H * 5 // 6, W // 6: W * 5 // 6], 512)}
    if len(faces):
        widths = faces[:, 2] - faces[:, 0]
        main = faces[(widths >= widths.max() * 0.55) & (widths >= W * 0.04)]
        sh, ears = [], []
        for f in main:
            x1, y1, x2, y2 = [int(max(0, v)) for v in f[:4]]
            sh.append(sharpness(gray[y1:y2, x1:x2]))
            e = eye_ratio(model.landmarks(img, f))
            ears.append(round(float(e), 3))
        res["faces"] = len(main)
        res["closed"] = sum(1 for e in ears if e < cfg["ear_closed"])
        res["ears"] = ears
        res["face_sharp"] = round(float(np.mean(sh)), 1) if sh else None
    return res


def score(a: dict) -> float:
    sharp = a["face_sharp"] if a.get("face_sharp") is not None else a["global_sharp"]
    return -1000 * a["closed"] + 40 * a["faces"] + 25 * math.log(1 + max(0.0, sharp))


def bad_reason(a: dict, cfg: dict, group_best_global: float) -> str:
    rs = []
    if a["closed"]:
        rs.append(f"閉眼 {a['closed']} 人")
    if a.get("face_sharp") is not None and a["face_sharp"] < cfg["face_blur_min"]:
        rs.append("臉部模糊")
    elif a.get("face_sharp") is None and group_best_global and a["global_sharp"] < group_best_global * cfg["global_blur_ratio"]:
        rs.append("畫面模糊")
    return "、".join(rs)


# ───────────── 分組與決定 ─────────────

@dataclass
class Photo:
    path: Path
    t: int            # 當天秒數（用來排序與算間隔）
    source: str
    a: dict = field(default_factory=dict)
    name: str = ""
    edit: Optional[Path] = None   # 程式做的修圖版
    px: int = 0                   # 像素多少（同一張存了兩次時留大的）


def parse_name(path: Path):
    m = NAME_RE.match(path.stem)
    if not m:
        return None
    mo, d, H, M, S, src, rest = m.groups()
    if rest.endswith("_edit") or "_keep" in rest:
        return None
    return (int(mo) * 31 + int(d)) * 86400 + int(H) * 3600 + int(M) * 60 + int(S), src


def pixels(path: Path) -> int:
    from PIL import Image
    try:
        with Image.open(path) as im:
            return im.width * im.height
    except Exception:
        return 0


def hamming(a: int, b: int) -> int:
    return bin(a ^ b).count("1")


def groups_for(photos: list[Photo], cfg: dict) -> list[list[Photo]]:
    out = []
    by_src: dict[str, list[Photo]] = {}
    for p in photos:
        by_src.setdefault(p.source, []).append(p)
    for lst in by_src.values():
        lst.sort(key=lambda p: (p.t, p.name))
        cur = [lst[0]]
        for prev, p in zip(lst, lst[1:]):
            # 跟這組第一張也要像：鏡頭慢慢移動時不會一路串成一大組；隔超過 5 秒的，入鏡人數也要一樣
            if p.t - prev.t <= cfg["gap_sec"] and all(hamming(p.a["dhash"], q.a["dhash"]) <= cfg["dhash_max"] for q in (prev, cur[0])) \
                    and (p.t - prev.t <= 5 or p.a["faces"] == prev.a["faces"]):
                cur.append(p)
            else:
                out.append(cur)
                cur = [p]
        out.append(cur)
    # 不同來源但同一秒、畫面幾乎一模一樣：同一張被匯入兩次（手機備份標「iPhone」、家人匯入標帳號），併成一組
    heads = sorted((p.t, i) for i, g in enumerate(out) for p in g)
    root = list(range(len(out)))
    def find(i):
        while root[i] != i:
            i = root[i]
        return i
    at: dict[int, list] = {}
    for i, g in enumerate(out):
        for p in g:
            at.setdefault(p.t, []).append((p, i))
    for t, i in heads:
        for p, a in at.get(t, []):
            for q, b in at.get(t, []):
                if a != b and p.source != q.source and hamming(p.a["dhash"], q.a["dhash"]) <= 6 and find(a) != find(b):
                    root[find(a)] = find(b)
    merged: dict[int, list[Photo]] = {}
    for i, g in enumerate(out):
        merged.setdefault(find(i), []).extend(g)
    return list(merged.values())


COPY_RE = re.compile(r"(?:_\d| ?\(\d\))$")


def copies(group: list[Photo]) -> set:
    """同一秒、原檔名只差「_1」「(1)」＝同一張存了兩次（東北 1,160 對，一份是縮小過的）：回傳比較小的那些"""
    by: dict[tuple, list[Photo]] = {}
    for p in group:
        by.setdefault((p.t, p.source, COPY_RE.sub("", Path(p.name or p.path.name).stem)), []).append(p)
    return {id(p) for l in by.values() if len(l) > 1 for p in sorted(l, key=lambda p: (-p.px, len(p.name)))[1:]}


def decide(group: list[Photo], cfg: dict):
    """回傳 [(Photo, 動作 'keep'/'delete'/'check', 說明)]。"""
    if len(group) == 1:
        p = group[0]
        r = bad_reason(p.a, cfg, p.a["global_sharp"])
        return [(p, "check" if r else "keep", r)]
    dup = copies(group)
    if dup:                      # 縮小的副本先拿掉，剩下的再比誰最好
        rest = [p for p in group if id(p) not in dup]
        return decide(rest, cfg) + [(p, "delete", "同一張存了兩次，留大張的") for p in group if id(p) in dup]
    best_g = max(p.a["global_sharp"] for p in group)
    ranked = sorted(group, key=lambda p: score(p.a), reverse=True)
    best_ok = not bad_reason(ranked[0].a, cfg, best_g)
    res = []
    for i, p in enumerate(ranked):
        r = bad_reason(p.a, cfg, best_g)
        if i == 0:
            res.append((p, "keep", "這組最好" + (f"（但{r}）" if r else "")))
        elif i < cfg["keep"] and not (r and best_ok):
            res.append((p, "keep", "這組第 2 好" if i == 1 else f"這組第 {i + 1} 好"))
        else:
            res.append((p, "delete", r or f"跟同組幾乎一樣、分數較低（第 {i + 1}）"))
    return res


# ───────────── 主程式 ─────────────

def run_cull(day_folders: list[Path], cfg_in: dict, state_dir: Path, model_dir: Path, execute: bool, log,
             planned: Optional[dict] = None):
    """planned：試跑時「預計會歸進來」的檔案 {資料夾: [(新檔名, 收件夾裡的路徑)]}，一起分組判斷但不會刪。"""
    cfg = {**DEFAULTS, **(cfg_in or {})}
    if execute:
        purge_trash(state_dir, log)
    if not cfg["enabled"]:
        return []
    cache_file = state_dir / "cull_cache.json"
    try:
        cache = json.loads(cache_file.read_text(encoding="utf-8"))
    except Exception:
        cache = {}
    try:                       # 程式自己做的修圖版：{旅程/每天/檔名: [原檔大小, 修圖版大小, …]}；對不上的是家人手動修的，不動
        auto = json.loads((state_dir / "retouch_state.json").read_text(encoding="utf-8")).get("done", {})
    except Exception:
        auto = {}
    model = None
    rows = []
    fresh: set[str] = set()   # 這次新分析的照片（報告只列有變化的組）
    planned = planned or {}
    for folder in sorted(set(day_folders) | set(planned)):
        entries = [(p.name, p) for p in sorted(folder.iterdir())] if folder.is_dir() else []
        entries += list(planned.get(folder, []))
        if not entries:
            continue
        names = {n for n, _ in entries}
        photos = []
        for name, p in entries:
            if Path(name).suffix.lower() not in CULL_EXT or name.startswith("."):
                continue
            parsed = parse_name(Path(name))
            if not parsed:
                continue
            stem, suf = Path(name).stem, Path(name).suffix
            st, edit = p.stat(), next((folder / n for n in (f"{stem}_edit.jpg", f"{stem}_edit{suf}") if n in names), None)
            if edit:
                d = auto.get(f"{folder.parent.name}/{folder.name}/{name}")
                if not (d and d[0] == st.st_size and edit.is_file() and d[1] == edit.stat().st_size):
                    continue  # 家人手動修的＝有人喜歡這張，不動
            key = str(p)
            if key not in cache and not execute and folder in planned:
                fresh.add(key)
            c = cache.get(key)
            if c and c[0] == st.st_size and c[1] == st.st_mtime_ns:
                a = c[2]
            else:
                if model is None:
                    ensure_models(model_dir, log)
                    model = FaceModel(model_dir)
                try:
                    a = analyze(p, model, cfg)
                except Exception as e:
                    log.warning("連拍篩選：無法分析 %s（%s），略過", p.name, e)
                    continue
                cache[key] = [st.st_size, st.st_mtime_ns, a]
                fresh.add(key)
                if len(fresh) % 50 == 0:
                    log.info("連拍篩選：已分析 %d 張（目前在 %s）", len(fresh), folder.name)
            photos.append(Photo(p, parsed[0], parsed[1], a, name, edit, pixels(p) if COPY_RE.search(stem) or f"{stem}_1{suf}" in names or f"{stem} (1){suf}" in names else 0))
        if not photos:
            continue
        for g in groups_for(photos, cfg):
            gid = Path(g[0].name).stem if len(g) > 1 else ""
            decisions = decide(g, cfg)
            changed = any(act == "delete" for _, act, _ in decisions) or any(str(p.path) in fresh for p in g)
            if not changed:
                continue  # 之前已經處理過、這次沒變化的組不再列
            for p, act, why in decisions:
                if act == "keep" and len(g) == 1:
                    continue  # 單張好照片不列
                if act == "delete" and execute:
                    try:
                        to_trash(p.path, state_dir)
                        if p.edit:
                            to_trash(p.edit, state_dir)
                        cache.pop(str(p.path), None)
                        status = "連拍-已刪除"
                        why += "；移到待刪照片，30 天後刪除"
                    except Exception as e:
                        status, why = "錯誤", f"移到待刪照片失敗，照片沒動：{e}"
                else:
                    status = {"delete": "連拍-會刪除" if not execute else "連拍-已刪除",
                              "keep": "連拍-保留", "check": "單張-建議檢查"}[act]
                rows.append({"status": status, "folder": folder.name, "file": p.name,
                             "group": gid, "size": len(g), "why": why,
                             "detail": f"臉 {p.a['faces']}、閉眼 {p.a['closed']}、臉清晰 {p.a.get('face_sharp')}、整體清晰 {round(p.a['global_sharp'])}、分數 {round(score(p.a))}"})
    alive = {k: v for k, v in cache.items() if Path(k).exists()}
    tmp = cache_file.with_suffix(".tmp")
    tmp.write_text(json.dumps(alive, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, cache_file)
    return rows
