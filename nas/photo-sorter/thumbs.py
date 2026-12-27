#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
NAS 直接給照片用的小圖：display/<旅程>/<每天>/<原名>.jpg → thumbs/s（短邊 400）、thumbs/m（長邊 1600），WebP。
只讀展示版；沒有小圖時 nginx 會改給原本的展示版，所以做到一半也看得到照片。
修圖前對照（__before）和影片封面（__poster）本來就小，只做 s。展示版刪掉或改名 → 小圖跟著刪。
"""
from __future__ import annotations

import argparse
import logging
import os
import time
from pathlib import Path

log = logging.getLogger("thumbs")
QUALITY = {"s": 72, "m": 80}


def fit(w: int, h: int, size: str) -> tuple[int, int]:
    k = min(1.0, 400 / min(w, h) if size == "s" else 1600 / max(w, h))
    return max(1, round(w * k)), max(1, round(h * k))


def make(src: Path, outs: list[tuple[str, Path]]) -> None:
    from PIL import Image
    with Image.open(src) as im:
        icc = im.info.get("icc_profile")
        big = 1600 if any(z == "m" for z, _ in outs) else 800
        im.draft("RGB", (big, big))
        img = im.convert("RGB")
    for size, dst in sorted(outs):          # m 排在 s 前面：s 從 m 縮，比較快
        img = img.resize(fit(*img.size, size), Image.LANCZOS) if fit(*img.size, size) != img.size else img
        dst.parent.mkdir(parents=True, exist_ok=True)
        tmp = dst.with_name("." + dst.name + ".part")
        img.save(tmp, "WEBP", quality=QUALITY[size], method=4, icc_profile=icc)
        os.replace(tmp, dst)


def run(display: Path, thumbs: Path, end: float, first: bool = False) -> dict:
    """first：只補「連一張小圖都沒有」的相簿格子圖（s），給修圖前先跑；其他的照舊等修圖後再做"""
    res, want = {"made": 0, "ready": 0, "failed": 0, "left": 0, "removed": 0}, set()
    files = sorted((p for p in display.glob("*/*/*.jpg") if not p.name.startswith(".") and "@eaDir" not in p.parts),
                   key=lambda p: p.stat().st_mtime, reverse=True)
    for p in files:
        rel = p.relative_to(display).with_suffix("")
        sizes = ["s"] if p.stem.endswith(("__before", "__poster")) else ["m", "s"]
        outs = [(z, thumbs / z / rel.parent / (rel.name + ".webp")) for z in sizes]
        want.update(o for _, o in outs)
        m = p.stat().st_mtime
        if first:
            outs = [(z, o) for z, o in outs if z == "s" and not o.exists()]
        if all(o.exists() and o.stat().st_mtime >= m for _, o in outs):
            res["ready"] += 1
            continue
        if time.time() > end:
            res["left"] += 1
            continue
        try:
            make(p, outs)
            res["made"] += 1
        except Exception as e:
            log.warning("小圖失敗 %s：%s", p, e)
            res["failed"] += 1
            for _, o in outs:               # 舊的不能留著：會一直顯示修圖前的樣子
                o.unlink(missing_ok=True)
    if files and not first:                 # 展示區是空的（沒掛好）就不清
        for o in thumbs.glob("*/*/*/*"):
            if o not in want and o.is_file():
                o.unlink()
                res["removed"] += 1
        for d in sorted(thumbs.glob("*/**/"), reverse=True):
            if d.parent != thumbs and d.is_dir() and not any(d.iterdir()):
                d.rmdir()
    return res


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--display", default="/app/display")
    ap.add_argument("--thumbs", default="/app/thumbs")
    ap.add_argument("--minutes", type=float, default=240)
    ap.add_argument("--first", action="store_true", help="只補完全沒有小圖的")
    a = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    end, stop = time.time() + a.minutes * 60, os.environ.get("SORTER_STOP")
    r = run(Path(a.display), Path(a.thumbs), min(end, float(stop)) if stop else end, a.first)
    print(f"小圖：新做 {r['made']}、沿用 {r['ready']}、失敗 {r['failed']}、還沒做 {r['left']}、清掉舊的 {r['removed']}")
