#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
影片展示版：旅程資料夾的原始影片 → display/<旅程>/<每天>/<原名>.mp4（1080p、最多 30fps、H.264）＋封面 <原名>__poster.jpg。
照片都做完、交給 Cloud Sync 之後才跑；每晚最多跑 --minutes 分鐘，沒做完隔天接著做。原始影片只讀。
HDR 影片（iPhone）轉成一般色彩，位置資料不寫進展示版。
"""
from __future__ import annotations

import argparse
import datetime as dt
import fcntl
import json
import logging
import os
import re
import subprocess
import sys
import time
from pathlib import Path

import display
import photo_sorter as ps

log = logging.getLogger("display-video")
PKG = "imageio-ffmpeg==0.8.2"


def find_ffmpeg(state: Path) -> str:
    """NAS 映像檔裡沒有 ffmpeg：第一次用 pip 裝到 state/pylib（不用重建映像）。"""
    if os.environ.get("SORTER_FFMPEG"):
        return os.environ["SORTER_FFMPEG"]
    lib = state / "pylib"
    for again in (False, True):
        hit = sorted(lib.glob("imageio_ffmpeg/binaries/ffmpeg-linux*"))
        if hit:
            os.chmod(hit[0], 0o755)
            return str(hit[0])
        if not again:
            log.info("第一次使用：安裝影片轉檔程式")
            subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--no-deps", "--target", str(lib), PKG], check=True, timeout=900)
    raise RuntimeError("裝不起來影片轉檔程式")


def probe(ff: str, src: Path) -> dict:
    t = subprocess.run([ff, "-hide_banner", "-i", str(src)], capture_output=True, text=True, errors="replace", timeout=120).stderr
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", t)
    v = next((x for x in t.splitlines() if " Video: " in x), "")
    if not v:
        raise RuntimeError("讀不到畫面")
    fps = re.search(r"([\d.]+) fps", v)
    size = re.search(r"\b(\d{2,5})x(\d{2,5})\b", v)
    w, h = (int(size.group(1)), int(size.group(2))) if size else (0, 0)
    r = re.search(r"rotation of (-?[\d.]+)", t)
    if r and round(abs(float(r.group(1)))) % 180 == 90:
        w, h = h, w
    return {"dur": int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else 0.0,
            "hdr": "hlg" if "arib-std-b67" in v else "pq" if "smpte2084" in v else "", "fps": float(fps.group(1)) if fps else 30.0, "w": w, "h": h}


def hlg_lut(path: Path, n: int = 33) -> Path:
    """iPhone HDR（HLG、BT.2020）→ 一般色彩（BT.709）的對照表。查表比逐格算快好幾倍，NAS 才跑得動。
    一般亮度照原樣（203 nit＝白紙），更亮的部分慢慢壓進來，不會一片死白。"""
    if path.exists():
        return path
    import numpy as np
    e = np.linspace(0, 1, n)
    b, g, r = np.meshgrid(e, e, e, indexing="ij")           # .cube 的順序：紅色變最快
    x = np.stack([r, g, b], -1).reshape(-1, 3)
    A, B, C = .17883277, .28466892, .55991073
    lin = np.where(x <= .5, x * x / 3, (np.exp((x - C) / A) + B) / 12)
    y = (lin @ [.2627, .6780, .0593])[:, None]
    nit = 1000 * lin * np.maximum(y, 1e-6) ** .2 / 203
    rgb = nit @ np.array([[1.6605, -.5876, -.0728], [-.1246, 1.1329, -.0083], [-.0182, -.1006, 1.1187]]).T
    luma = np.maximum(rgb @ [.2126, .7152, .0722], 0)[:, None]
    low = np.minimum(rgb.min(1, keepdims=True), 0)          # 超出範圍的顏色往灰色靠，保留色相
    rgb = luma + (rgb - luma) * np.where(low < 0, luma / np.maximum(luma - low, 1e-6), 1)
    m, k, peak = np.maximum(rgb.max(1, keepdims=True), 1e-6), .6, 1000 / 203
    t = np.clip((m - k) / (peak - k), 0, 1)
    s = (peak - k) / (1 - k)                                # 起點斜率 1、到峰值剛好是 1
    out = np.where(m <= k, m, k + (1 - k) * (s * t) / (1 + (s - 1) * t))
    v = np.clip(rgb * out / m, 0, 1) ** (1 / 2.4)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"LUT_3D_SIZE {n}\n" + "\n".join("%.5f %.5f %.5f" % tuple(q) for q in v) + "\n")
    return path


def convert(ff: str, src: Path, dst: Path, limit: float, lut: Path) -> dict:
    a = probe(ff, src)
    vf = ["scale=w='if(gt(iw,ih),min(1920,iw),-2)':h='if(gt(iw,ih),-2,min(1920,ih))':flags=bicubic"]
    if a["fps"] > 31:
        vf.insert(0, "fps=30")
    if a["hdr"] == "hlg":
        vf.append(f"scale=in_color_matrix=bt2020:in_range=tv,format=gbrp10le,lut3d=file='{hlg_lut(lut)}',scale=out_color_matrix=bt709:out_range=tv")
    elif a["hdr"]:
        vf.append("zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:param=0.5:desat=0,zscale=t=bt709:m=bt709:r=tv")
    vf.append("scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p")
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp, pst = dst.with_name(f".{dst.stem}.part.mp4"), dst.with_name(f"{dst.stem}__poster.jpg")
    ptmp = dst.with_name(f".{dst.stem}.part.jpg")
    base = [ff, "-nostdin", "-v", "error", "-y"]
    try:
        subprocess.run([*base, "-threads", "4", "-i", str(src), "-map", "0:v:0", "-map", "0:a:0?", "-dn", "-sn", "-map_metadata", "-1", "-vf", ",".join(vf),
                        "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-maxrate", "6M", "-bufsize", "12M", "-threads", "4",
                        "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-movflags", "+faststart", str(tmp)],
                       check=True, capture_output=True, timeout=max(60, limit))
        b = probe(ff, tmp)
        if abs(b["dur"] - a["dur"]) > max(1.0, a["dur"] * .03):
            raise RuntimeError(f"長度不對（{a['dur']:.0f} 秒變成 {b['dur']:.0f} 秒）")
        subprocess.run([*base, "-ss", f"{min(1.0, b['dur'] * .3):.2f}", "-i", str(tmp), "-frames:v", "1", "-vf", "scale=w='min(960,iw)':h=-2", "-q:v", "4", str(ptmp)],
                       check=True, capture_output=True, timeout=120)
        os.replace(tmp, dst)
        os.replace(ptmp, pst)
        return {"w": b["w"], "h": b["h"], "dur": round(b["dur"], 1), "mb": round(dst.stat().st_size / 1e6, 1)}
    finally:
        tmp.unlink(missing_ok=True)
        ptmp.unlink(missing_ok=True)


def check(mp4: Path, dur: float) -> str:
    """明顯不要的影片：太短、很暗、很晃。只給 App 當「先收起來」的建議，不刪檔案；門檻寧可放過。"""
    import cv2
    import numpy as np
    if dur <= 4:
        return "太短"
    cap = cv2.VideoCapture(str(mp4))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    step, prev, last, dark, jerk, n, i = max(1, round(fps / 10)), None, None, 0, [], 0, 0
    while n < 300:                      # 每秒看 10 格，最多看 30 秒
        if not cap.grab():
            break
        i += 1
        if (i - 1) % step:
            continue
        ok, f = cap.retrieve()
        if not ok:
            break
        g = cv2.cvtColor(cv2.resize(f, (192, round(192 * f.shape[0] / f.shape[1])), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32)
        n += 1
        dark += float(np.percentile(g, 95)) < 40        # 連最亮的地方都是黑的（夜景有燈光，不會算進來）
        if prev is not None and g.std() > 8:
            (dx, dy), conf = cv2.phaseCorrelate(prev, g, cv2.createHanningWindow(g.shape[::-1], cv2.CV_32F))
            if conf > .05:
                if last is not None:
                    jerk.append(float(np.hypot(dx - last[0], dy - last[1])) / 192)   # 忽左忽右才算晃；平穩移動不算
                last = (dx, dy)
            else:
                last = None
        prev = g
    cap.release()
    if n and dark / n > .85:
        return "很暗"
    if len(jerk) >= 20 and float(np.median(jerk)) > .045:
        return "很晃"
    return ""


def run(cfg: dict, base: Path, minutes: float) -> dict:
    root, state = Path(cfg["output_root"]), Path(cfg.get("state_dir", base / "state"))
    shown = Path(cfg.get("display_root", base / "display"))
    _, trips = ps.load_trips((base / cfg.get("trips_file", "trips.json")).resolve())
    cache_file = state / display.VIDEO_CACHE
    cache = display.load_json(cache_file)
    todo, ready, old = [], 0, []
    for t in sorted(trips, key=lambda t: t.start, reverse=True):
        if t.hold or not (root / t.folder).is_dir():
            continue
        for p in ps.iter_inbox(root / t.folder):
            if p.suffix.lower() not in ps.VIDEO_EXT or not ps.PREFIX_RE.match(p.stem) or display.core_id(ps, p.stem) in t.exclude:
                continue
            rel = f"{t.folder}/{p.parent.name}/{p.stem}.mp4"
            key, dst = f"{p.name}|{p.stat().st_size}", shown / rel
            c = cache.get(rel, {})
            if c.get("src") == key and (c.get("fail", 0) >= 3 or (dst.exists() and "w" in c)):
                ready += 1
                if "w" in c and "hint" not in c:
                    old.append((rel, dst))
            else:
                todo.append((p, dst, rel, key))
    res = {"ready": ready, "made": 0, "failed": 0, "left": len(todo), "mb": 0.0}
    end = time.time() + minutes * 60
    for rel, dst in old:                # 之前做好、還沒檢查過的
        if time.time() > end:
            break
        try:
            cache[rel]["hint"] = check(dst, cache[rel]["dur"])
            res["checked"] = res.get("checked", 0) + 1
        except Exception as e:
            log.warning("影片檢查失敗 %s：%s", dst.name, e)
            cache[rel]["hint"] = ""
    if old:
        display.save_json(cache_file, cache)
    if not todo:
        return res
    ff = find_ffmpeg(state)
    log.info("影片展示版：要做 %d 部", len(todo))
    for i, (p, dst, rel, key) in enumerate(todo, 1):
        if time.time() > end:
            log.info("時間到，剩 %d 部下次接著做", len(todo) - i + 1)
            break
        res["left"] -= 1
        try:
            m = convert(ff, p, dst, 3 * 3600, state / "hlg709_v1.cube")
            cache[rel] = {"src": key, **m}
            try:
                cache[rel]["hint"] = check(dst, m["dur"])
            except Exception as e:
                log.warning("影片檢查失敗 %s：%s", dst.name, e)
            res["made"] += 1
            res["mb"] += m["mb"]
        except Exception as e:
            err = (getattr(e, "stderr", b"") or b"").decode(errors="replace").strip()[-300:]
            log.warning("影片失敗 %s：%s %s", p.name, e if not err else type(e).__name__, err)
            old = cache.get(rel, {})
            cache[rel] = {"src": key, "fail": (old.get("fail", 0) if old.get("src") == key else 0) + 1}
            res["failed"] += 1
        display.save_json(cache_file, cache)
        if i % 10 == 0:
            log.info("影片展示版 %d/%d", i, len(todo))
    return res


def minutes_left(now: float, minutes: float) -> float:
    """白天跑的不限時數，做到 run.sh 給的停止時間（18:00）；沒給（晚上手動跑）就照原本上限。"""
    stop = os.environ.get("SORTER_STOP")
    return (float(stop) - now) / 60 if stop else minutes


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default=str(Path(__file__).with_name("config.json")))
    ap.add_argument("--minutes", type=float, default=240)
    a = ap.parse_args(argv)
    base = Path(a.config).resolve().parent
    cfg = json.loads(Path(a.config).read_text(encoding="utf-8"))
    logs, state = Path(cfg.get("log_dir", base / "logs")), Path(cfg.get("state_dir", base / "state"))
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                        handlers=[logging.FileHandler(logs / "影片紀錄.log", mode="w", encoding="utf-8"), logging.StreamHandler(sys.stdout)])
    lock = open(state / "run.lock", "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        log.error("照片整理還在跑，這次不做影片")
        return 2
    r = run(cfg, base, minutes_left(time.time(), a.minutes))
    text = f"影片展示版 {dt.datetime.now():%Y/%m/%d %H:%M}：這次做好 {r['made']} 部（{r['mb']:.0f} MB）、之前做好 {r['ready']} 部、失敗 {r['failed']} 部、還剩 {r['left']} 部\n"
    if r["made"] or r["failed"] or r.get("checked"):
        display.run_display(cfg, base, ps, True, log)     # 清單檔補上影片
    (logs / "影片_最新.txt").write_text(text, encoding="utf-8")
    log.info(text.strip())
    return 0


if __name__ == "__main__":
    sys.exit(main())
