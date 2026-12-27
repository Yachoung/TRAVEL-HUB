#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
人物：認出每張照片裡有誰，給 App 相簿的「人物」篩選用（使用者 2026-12-23 同意）。

  - 看展示版（不碰原檔）。人臉特徵只存在 NAS 的 state/faces.npz，不上傳。
  - 相似的臉分成一組，組別編號（g1、g2…）固定不變；誰是誰由使用者在 App 命名，NAS 不知道名字。
  - 給 App 的只有：每張照片有哪些組（清單檔 pp、nf）、每組幾張代表照片的臉部位置（people.json）。
  - 出現不到 min_photos 張的（路人）不給 App。
  - 寧可把同一個人分成兩組（App 上取同樣的名字就合併），也不要把兩個人混在一起。
每天最多跑 --minutes 分鐘（12/26 從 90 改成 240），沒做完隔天接著做。
"""
from __future__ import annotations

import argparse
import datetime as dt
import fcntl
import json
import logging
import os
import sys
import time
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

import cull
import display
import photo_sorter as ps

log = logging.getLogger("people")
REC = "w600k_r50.onnx"
DEFAULTS = {"enabled": True, "same": .48, "merge": .60, "min_photos": 5, "min_face": .025, "det": .6, "px": 1600, "exemplars": 24}
REF = np.array([[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]], np.float32)


class Model:
    def __init__(self, d: Path):
        import onnxruntime as ort
        cull.ensure_models(d, log)
        if not (d / REC).exists():
            log.info("第一次使用人物辨識：下載模型（約 280MB 壓縮檔，留 170MB）")
            tmp = d / "rec.zip.part"
            urllib.request.urlretrieve(cull.MODEL_URL, tmp)
            with zipfile.ZipFile(tmp) as z:
                n = next(n for n in z.namelist() if os.path.basename(n) == REC)
                (d / (REC + ".part")).write_bytes(z.read(n))
            os.replace(d / (REC + ".part"), d / REC)
            tmp.unlink()
        so = ort.SessionOptions()
        so.intra_op_num_threads = max(1, (os.cpu_count() or 2) - 1)
        self.det = ort.InferenceSession(str(d / "det_10g.onnx"), so, providers=["CPUExecutionProvider"])
        self.rec = ort.InferenceSession(str(d / REC), so, providers=["CPUExecutionProvider"])

    def faces(self, img, thresh, size=640):
        """[(x1,y1,x2,y2,score, 5 點)]"""
        import cv2
        h, w = img.shape[:2]
        k = size / max(h, w)
        nh, nw = int(round(h * k)), int(round(w * k))
        c = np.zeros((size, size, 3), np.uint8)
        c[:nh, :nw] = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_AREA)
        out = self.det.run(None, {self.det.get_inputs()[0].name: cv2.dnn.blobFromImage(c, 1 / 128., (size, size), (127.5,) * 3, swapRB=True)})
        B, S, K = [], [], []
        for i, st in enumerate((8, 16, 32)):
            sc, bb, kp = out[i].reshape(-1), out[i + 3].reshape(-1, 4) * st, out[i + 6].reshape(-1, 5, 2) * st
            n = size // st
            ce = np.repeat(np.stack(np.mgrid[:n, :n][::-1], -1).astype(np.float32).reshape(-1, 2) * st, 2, 0)
            q = np.where(sc >= thresh)[0]
            B.append(np.hstack([ce[q] - bb[q, :2], ce[q] + bb[q, 2:]]))
            S.append(sc[q])
            K.append(ce[q, None] + kp[q])
        B, S, K = np.concatenate(B) / k, np.concatenate(S), np.concatenate(K) / k
        if not len(B):
            return []
        idx = cv2.dnn.NMSBoxes([[float(a), float(b), float(c - a), float(d - b)] for a, b, c, d in B], S.tolist(), thresh, .4)
        return [(*B[i], S[i], K[i]) for i in np.array(idx).reshape(-1)]

    def embed(self, img, kps):
        import cv2
        M, _ = cv2.estimateAffinePartial2D(kps.astype(np.float32), REF, method=cv2.LMEDS)
        if M is None:
            return None
        f = cv2.warpAffine(img, M, (112, 112), borderValue=0)
        v = self.rec.run(None, {self.rec.get_inputs()[0].name: cv2.dnn.blobFromImage(f, 1 / 127.5, (112, 112), (127.5,) * 3, swapRB=True)})[0][0]
        return (v / max(np.linalg.norm(v), 1e-6)).astype(np.float32)


def analyze(model, path: Path, cfg) -> tuple[int, list]:
    """(臉數, [(框 0～1, 品質, 特徵)])；太小的臉（背景路人）不算。"""
    img = cull.load_for_analysis(path, cfg["px"])
    H, W = img.shape[:2]
    out = []
    for x1, y1, x2, y2, s, kp in model.faces(img, cfg["det"]):
        w = float(x2 - x1)
        if w < cfg["min_face"] * max(W, H):
            continue
        v = model.embed(img, kp)
        if v is None:
            continue
        # 正臉、清楚、大的品質高：兩眼距離跟臉寬的比例，側臉會變小
        front = min(1., float(np.linalg.norm(kp[0] - kp[1]) / max(w, 1) / .42))
        q = float(s) * front * min(1., w / 160)
        out.append(([round(float(a), 4) for a in (x1 / W, y1 / H, w / W, (y2 - y1) / H)], round(q, 3), v))
    return len(out), out


class Groups:
    """固定編號的分組。faces：[{k 照片, box, q, g}]，V：特徵。"""

    def __init__(self, faces, V, nxt, cfg):
        self.f, self.V, self.nxt, self.cfg = faces, V, nxt, cfg

    def _exemplars(self):
        by = defaultdict(list)
        for i, f in enumerate(self.f):
            if f["g"]:
                by[f["g"]].append(i)
        ids, rows, owner = sorted(by, key=lambda g: int(g[1:])), [], []
        for n, g in enumerate(ids):
            for i in sorted(by[g], key=lambda i: -self.f[i]["q"])[:self.cfg["exemplars"]]:
                rows.append(i)
                owner.append(n)
        return ids, by, rows, np.array(owner, int)

    def assign(self):
        """還沒分組的臉：品質好的先放。跟某組最像的 3 張平均夠像就加入，否則自成一組。"""
        todo = sorted((i for i, f in enumerate(self.f) if not f["g"]), key=lambda i: -self.f[i]["q"])
        if not todo:
            return
        ids, _, rows, owner = self._exemplars()
        E = [list(self.V[[r for r, o in zip(rows, owner) if o == n]]) for n in range(len(ids))]
        used = defaultdict(set)
        for f in self.f:
            if f["g"]:
                used[f["k"]].add(f["g"])
        cap = max(1024, 2 * len(todo) + 4 * len(ids))
        C = np.zeros((cap, self.V.shape[1]), np.float32)          # 各組中心：先用中心挑出幾個候選，再仔細比
        for n, e in enumerate(E):
            m = np.mean(e, 0)
            C[n] = m / np.linalg.norm(m)
        for i in todo:
            v, k, best = self.V[i], self.f[i]["k"], None
            n = len(ids)
            if n:
                cs = C[:n] @ v
                for g in np.argsort(-cs)[:8]:
                    if cs[g] < self.cfg["same"] - .15:
                        break
                    if ids[g] in used[k]:                          # 同一張照片裡不會有兩個同樣的人
                        continue
                    s = np.sort(np.array(E[g]) @ v)[-3:].mean()
                    if s >= self.cfg["same"] and (best is None or s > best[0]):
                        best = (s, g)
            if best is None:
                if self.f[i]["q"] < .25:                           # 太糊或側臉：不要自己開一組
                    continue
                self.nxt += 1
                ids.append(f"g{self.nxt}")
                E.append([])
                best = (1, len(ids) - 1)
            g = best[1]
            if len(E[g]) < self.cfg["exemplars"]:
                E[g].append(v)
                m = np.mean(E[g], 0)
                C[g] = m / np.linalg.norm(m)
            self.f[i]["g"] = ids[g]
            used[k].add(ids[g])

    def merge(self, fixed: set):
        """中心非常像的兩組合併；App 已經看得到的組別編號不會消失。"""
        ids, by, rows, owner = self._exemplars()
        if len(ids) < 2:
            return
        C = np.stack([self.V[[r for r, o in zip(rows, owner) if o == n]].mean(0) for n in range(len(ids))])
        C /= np.linalg.norm(C, axis=1, keepdims=True)
        into = {}
        S = np.triu(C @ C.T, 1)
        for a, b in sorted(np.argwhere(S >= self.cfg["merge"]), key=lambda p: -S[p[0], p[1]]):
            ga, gb = ids[a], ids[b]
            while ga in into:
                ga = into[ga]
            while gb in into:
                gb = into[gb]
            if ga == gb or (ga in fixed and gb in fixed):
                continue
            keep, gone = (ga, gb) if ga in fixed or (gb not in fixed and len(by[ga]) >= len(by[gb])) else (gb, ga)
            if {self.f[i]["k"] for i in by[keep]} & {self.f[i]["k"] for i in by[gone]}:   # 曾經一起入鏡：不是同一人
                continue
            into[gone] = keep
            by[keep] += by.pop(gone)
        for f in self.f:
            while f["g"] in into:
                f["g"] = into[f["g"]]


def run(cfg_all: dict, base: Path, minutes: float, model=None) -> dict:
    cfg = {**DEFAULTS, **cfg_all.get("people", {})}
    state, shown = Path(cfg_all.get("state_dir", base / "state")), Path(cfg_all.get("display_root", base / "display"))
    db_file, vec_file = state / "faces.json", state / "faces.npz"
    db = display.load_json(db_file)
    V = np.zeros((0, 512), np.float32)
    try:
        V = np.load(vec_file)["v"]
    except Exception:
        db = {}
    if len(V) != len(db.get("faces", [])):
        log.warning("人臉資料對不起來，重新分析（已經給 App 的組別編號會變，要重新命名）")
        db, V = {}, np.zeros((0, 512), np.float32)
    faces, done, fixed, nxt = db.get("faces", []), db.get("done", {}), set(db.get("shown", [])), db.get("next", 0)

    want, days = {}, {}
    for mf in sorted(shown.glob("*/manifest.json"), key=lambda p: p.parent.name[:4], reverse=True):   # 資料夾名稱開頭是年份：新的旅程先認，舊旅程一次進來很多時才不會一直排在後面
        m = display.load_json(mf)
        for x in m.get("items", []):
            if x["kind"] == "photo" and x.get("file"):
                want[f"{mf.parent.name}|{x['id']}"] = mf.parent / x["file"]
                days[f"{mf.parent.name}|{x['id']}"] = x.get("day")
    keep = [i for i, f in enumerate(faces) if f["k"] in want]     # 照片刪掉了，臉也刪掉
    faces, V, done = [faces[i] for i in keep], V[keep], {k: v for k, v in done.items() if k in want}
    todo = [k for k in want if k not in done]
    res = {"new": 0, "left": len(todo), "photos": len(want)}
    new, end = [], time.time() + minutes * 60

    def save():
        nonlocal V, new
        if new:
            V = np.vstack([V, np.stack(new)])
            new = []
        tmp = state / "faces.part.npz"
        np.savez(tmp, v=V)
        os.replace(tmp, vec_file)
        display.save_json(db_file, {"faces": faces, "done": done, "shown": sorted(fixed), "next": nxt})

    if todo:
        model = model or Model(Path(cfg_all.get("model_dir", base / "models")))
        log.info("人物辨識：要看 %d 張", len(todo))
        for k in todo:
            if time.time() > end:
                log.info("今晚時間到，剩 %d 張下次接著看", res["left"])
                break
            res["left"] -= 1
            try:
                n, fs = analyze(model, want[k], cfg)
            except Exception as e:
                log.warning("讀不到 %s：%s", want[k].name, e)
                continue
            for box, q, v in fs:
                faces.append({"k": k, "box": box, "q": q, "g": ""})
                new.append(v)
            done[k] = n
            res["new"] += 1
            if res["new"] % 200 == 0:
                log.info("人物辨識 %d/%d", res["new"], len(todo))
                save()
        save()
    G = Groups(faces, V, nxt, cfg)
    G.assign()
    G.merge(fixed)
    nxt = G.nxt
    photos = defaultdict(set)
    for f in faces:
        if f["g"]:
            photos[f["g"]].add(f["k"])
    fixed = {g for g, p in photos.items() if len(p) >= cfg["min_photos"] or (g in fixed and p)}
    save()
    out = {k: {"nf": n} for k, n in done.items()}
    size = defaultdict(list)
    for f in faces:
        size[f["k"]].append(f["box"][2])
    for k, w in size.items():                                  # 主要的人：臉至少有最大那張的一半大，背景路人不算（App 分合照／一個人）
        out[k]["nm"] = sum(1 for x in w if x >= .5 * max(w))
    by = defaultdict(list)
    for f in faces:
        if f["g"] in fixed:
            out[f["k"]].setdefault("pp", []).append(f["g"])
            by[f["g"]].append(f)
    display.save_json(state / "people_out.json", out)
    groups = []
    for g in sorted(by, key=lambda g: (-len(photos[g]), int(g[1:]))):
        smp, seen = [], Counter()
        for f in sorted(by[g], key=lambda f: -f["q"]):             # 代表照片：清楚、來自不同天
            d = (f["k"].split("|")[0], days.get(f["k"]))
            if seen[d] < (1 if len(smp) < 4 else 0):
                seen[d] += 1
                folder, pid = f["k"].split("|", 1)
                smp.append({"folder": folder, "id": pid, "box": f["box"]})
        folder_best = {}
        for f in sorted(by[g], key=lambda f: -f["q"]):             # 每趟至少一張：只能看那趟的成員也看得到大頭照
            folder, pid = f["k"].split("|", 1)
            folder_best.setdefault(folder, {"folder": folder, "id": pid, "box": f["box"]})
        smp += [s for s in folder_best.values() if s not in smp]
        groups.append({"id": g, "n": len(photos[g]), "f": dict(Counter(k.split("|")[0] for k in photos[g])), "samples": smp})
    tmp = shown / ".people.json.part"
    tmp.write_text(json.dumps({"version": 1, "groups": groups}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, shown / "people.json")
    res.update(groups=len(groups), faces=len(faces))
    return res


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default=str(Path(__file__).with_name("config.json")))
    ap.add_argument("--minutes", type=float, default=240)
    ap.add_argument("--no-display", action="store_true", help="只認臉，清單檔留給後面的展示版更新（早上修圖前先跑的那次）")
    a = ap.parse_args(argv)
    base = Path(a.config).resolve().parent
    cfg = json.loads(Path(a.config).read_text(encoding="utf-8"))
    if not {**DEFAULTS, **cfg.get("people", {})}["enabled"]:
        return 0
    logs, state = Path(cfg.get("log_dir", base / "logs")), Path(cfg.get("state_dir", base / "state"))
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                        handlers=[logging.FileHandler(logs / "人物紀錄.log", mode="w", encoding="utf-8"), logging.StreamHandler(sys.stdout)])
    lock = open(state / "run.lock", "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        log.error("照片整理還在跑，這次不做人物辨識")
        return 2
    left = (float(os.environ["SORTER_STOP"]) - time.time()) / 60 if os.environ.get("SORTER_STOP") else a.minutes   # 白天跑的不拖過收工時間
    r = run(cfg, base, max(0, min(a.minutes, left)))
    if not a.no_display:
        display.run_display(cfg, base, ps, True, log)              # 清單檔補上人物
    text = f"人物 {dt.datetime.now():%Y/%m/%d %H:%M}：這次看 {r['new']} 張、還剩 {r['left']} 張；{r['faces']} 張臉、給 App {r['groups']} 組\n"
    (logs / "人物_最新.txt").write_text(text, encoding="utf-8")
    log.info(text.strip())
    return 0


if __name__ == "__main__":
    sys.exit(main())
