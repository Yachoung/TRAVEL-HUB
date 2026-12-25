#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把旅程的照片、影片從「自己的手機備份」帶進旅程資料夾（使用者 2026-12-23 同意）。

  - 手機備份掛成唯讀（/me:ro）：這支程式只決定「哪個檔要複製到哪裡」，寫成 import_plan.bin，
    由 run.sh 在 NAS 本機複製（同一顆硬碟用 reflink，幾乎不多占空間）。備份裡的原檔不搬、不刪、不改。
  - 只收 trips.json 有 "phone": true 的旅程、在日期內拍的。
  - 螢幕截圖、LINE 或下載的圖、原況照片的短片、在住家縣市拍的都不收。
  - 旅程資料夾（和還沒整理的來源資料夾）已經有的不重複收。
  - 複製過的記在 imported.list：之後被連拍篩選刪掉的，不會隔天又跑回來。

家人的照片（--family，使用者 2026-12-24）：要本人同意才讀。本人在自己的 Synology Photos 個人空間建「同意旅行整理」資料夾，
程式才會看，而且只看旅程那幾個月的資料夾；候選照片先複製到那個資料夾給本人挑，本人建「可以了」之後才進相簿（流程在 run.sh）。
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path
from zoneinfo import ZoneInfo

import photo_sorter as ps
import trip_scan as ts


def core_of(stem: str) -> str:
    import re
    return re.sub(r"\s*\(\d+\)$", "", ps.core_name(stem))


def existing(trip, root: Path, cams) -> tuple[dict, set]:
    """旅程資料夾＋來源資料夾已有的檔案：{原名: [(當地時間, 路徑)]}、{(當地時間, 大小)}"""
    by, exact = defaultdict(list), set()
    for p in ps.iter_inbox(root / trip.folder) if (root / trip.folder).is_dir() else ():
        if p.suffix.lower() in ps.MEDIA_EXT and not p.stem.endswith("_edit"):
            t = ps.prefix_time(p.stem, trip)
            if t:
                by[core_of(p.stem)].append((t, p))
                exact.add((t.replace(microsecond=0), p.stat().st_size))
    for s in trip.sources:
        if (root / s).is_dir():
            for p in ps.iter_inbox(root / s):
                if p.suffix.lower() in ps.MEDIA_EXT:
                    plc, _, _ = ps.place(ps.read_media_info(p), p, p.stat().st_mtime, cams, [trip])
                    if plc:
                        by[core_of(p.stem)].append((plc.local, p))
                        exact.add((plc.local.replace(microsecond=0), p.stat().st_size))
    return by, exact


def same_picture(a: Path, b: Path) -> bool:
    if (a.suffix.lower() in ps.VIDEO_EXT) != (b.suffix.lower() in ps.VIDEO_EXT):
        return False
    if a.suffix.lower() in ps.VIDEO_EXT:
        return a.stat().st_size == b.stat().st_size
    try:
        (h1, r1), (h2, r2) = ps.FpIndex.fingerprint(a), ps.FpIndex.fingerprint(b)
    except Exception:
        return False
    return abs(r1 - r2) <= .02 * max(r1, r2) and bin(h1 ^ h2).count("1") <= 24


CONSENT = {"同意旅行整理", "旅行照片直接進相簿"}


def local_day(plc):
    return plc.local.date()


def month_dirs(me: Path, trips, photo: Path) -> list:
    """家人的備份只開旅程那幾個月的資料夾（Synology Photos 照 年/月 放）。看不出年月的資料夾不讀。"""
    want = set()
    for t in trips:
        if t.away:                                                      # 其他小旅行：只看我自己也有出去玩的那幾天
            want |= {(f"{t.start.year}", d.name[:2]) for d in (photo / t.folder).glob("[01][0-9]-[0-3][0-9]") if d.is_dir()}
            continue
        d = t.start - dt.timedelta(1)
        while d <= t.end + dt.timedelta(1):
            want.add((f"{d.year}", f"{d.month:02d}"))
            d += dt.timedelta(1)
    out = []
    for y, m in sorted(want):
        out += [p for p in me.glob(f"**/{y}/{m}") if p.is_dir() and not CONSENT & set(p.parts) and "@eaDir" not in p.parts]
    return out


def plan(me: Path, photo: Path, trips, cams, places, home: str, done: set, cache: Path, say, min_age=600, family: str = "", clock=None):
    trips = [t for t in trips if t.phone and not t.hold]
    items, _ = ts.scan(month_dirs(me, trips, photo) if family else [me], cache, say)
    out, rows, stat = [], [], {t.id: Counter() for t in trips}
    have = {t.id: existing(t, photo, cams) for t in trips}
    when = {t.id: defaultdict(list) for t in trips}                     # 家人：同一秒拍的再比畫面（互傳的、相機傳到手機的，檔名會不一樣）
    if family:
        for t in trips:
            for v in have[t.id][0].values():
                for t2, p2 in v:
                    when[t.id][t2.replace(microsecond=0)].append(p2)
    now = time.time()
    for it in items:
        d = dt.date.fromisoformat(it["t"][:10])
        near = [t for t in trips if t.start - dt.timedelta(1) <= d <= t.end + dt.timedelta(1)]
        if not near:
            continue
        p = Path(it["path"])
        key = f"{p.relative_to(me)}|{it['size']}"
        try:
            st = p.stat()
            info = ps.read_media_info(p)
            if family and clock and info.naive and not info.aware and info.model and not info.make.lower().startswith("apple") and not ps.find_camera(cams, info.make, info.model):
                info.aware = info.naive.replace(tzinfo=clock)               # 家人的相機出國不調時間：照片沒寫時區時當台灣時間
            plc, _, _ = ps.place(info, p, st.st_mtime, cams, near)
        except OSError:
            continue
        if plc is None:
            continue
        t, c = plc.trip, stat[plc.trip.id]
        if key in done:
            c["之前已匯入"] += 1
            continue
        if now - st.st_ctime < min_age:
            c["剛備份上來，下次再收"] += 1
            continue
        core = core_of(p.stem)
        if core in t.exclude:
            c["你說不要的"] += 1
            continue
        if it["g"]:
            w = places.find(*it["g"])
            if w["cc"] == "TW" and w["area"] == home and not t.near_home:
                c["在家附近拍的"] += 1
                continue
            if family and w["cc"] == "TW" and str(t.tz) != "Asia/Taipei" and local_day(plc) not in (t.start, t.end):
                c["國外旅程但人在台灣"] += 1                              # 家人沒去這趟
                continue
        elif t.away:
            c["沒有位置"] += 1
            continue
        if family and t.away and not (photo / t.folder / plc.day_folder).is_dir():
            c["那天我沒有出去玩"] += 1
            continue
        by, exact = have[t.id]
        local = plc.local.replace(microsecond=0)
        dup = (local, st.st_size) in exact
        for t2, p2 in by.get(core, ()):
            if dup:
                break
            kind = (p2.suffix.lower() in ps.VIDEO_EXT) == it["video"]
            dup = kind and (abs((t2 - local).total_seconds()) <= 2 or same_picture(p, p2))
        if family and not dup:
            dup = any(same_picture(p, p2) for s in (-1, 0, 1) for p2 in when[t.id].get(local + dt.timedelta(seconds=s), ()))
        if dup:
            c["已經有了"] += 1
            continue
        src, stem = ps.source_label(p, p.parent, info, cams)
        if src == "未知":
            src = ps.clean(t.default_source) or "iPhone"
        if family and (src == "iPhone" or info.make.lower().startswith("apple")):
            src = ps.clean(family)                                      # 誰拍的：用本人的帳號名稱，連拍篩選才不會跟別人的混在一起
        dst = Path(t.folder) / plc.day_folder / ps.new_name(plc.local, src, stem, p.suffix)
        by[core].append((plc.local, p))
        exact.add((local, st.st_size))
        out.append((str(p.relative_to(me)), str(dst), key))
        c["影片" if it["video"] else "照片"] += 1
        rows.append((t, dst.parent, it["video"]))
    # 其他小旅行：當天只有幾張的不算出去玩（使用者 2026-12-23 定的規則）
    n = Counter(d for t, d, _ in rows if t.away)
    drop = {i for i, (t, d, _) in enumerate(rows) if t.away and n[d] < 5 and not (photo / d).is_dir()}
    for i in drop:
        t, _, v = rows[i]
        stat[t.id]["影片" if v else "照片"] -= 1
        stat[t.id]["當天只有幾張"] += 1
    return [r for i, r in enumerate(out) if i not in drop], stat, trips


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--me", default="/me")
    ap.add_argument("--photo", default="/photo")
    ap.add_argument("--out", default="/scan")
    ap.add_argument("--home", required=True)
    ap.add_argument("--trips", default=str(Path(__file__).with_name("trips.json")))
    ap.add_argument("--min-age", type=int, default=600)
    ap.add_argument("--family", default="", help="家人的帳號名稱（本人同意過的）")
    a = ap.parse_args(argv)
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    out = Path(a.out)

    def say(s):
        print(f"{dt.datetime.now():%H:%M:%S} {s}", flush=True)

    clock = json.loads(Path(a.trips).read_text(encoding="utf-8")).get("family_camera_clock")
    places = ts.Places(Path(__file__).with_name("places.json.gz"))
    cams, trips = ps.load_trips(Path(a.trips))
    led = out / "imported.list"
    done = set(led.read_text(encoding="utf-8").split("\0")) if led.exists() else set()
    rows, stat, trips = plan(Path(a.me), Path(a.photo), trips, cams, places, places.home_county(a.home), done,
                             out / "scan_cache.json", say, a.min_age, a.family, ZoneInfo(clock) if clock else None)
    with open(out / "import_plan.part", "wb") as f:
        for r in rows:
            f.write(b"".join(x.encode("utf-8") + b"\0" for x in r))
    (out / "import_plan.part").replace(out / "import_plan.bin")
    L = [f"{a.family + '：' if a.family else ''}從手機備份匯入（只複製，備份裡的原檔沒有動）{dt.datetime.now():%Y/%m/%d %H:%M}", ""]
    for t in trips:
        c = stat[t.id]
        L.append(f"{t.name}：這次照片 {c.pop('照片', 0)} 張、影片 {c.pop('影片', 0)} 部" + ("（" + "、".join(f"{k} {v}" for k, v in c.items()) + "）" if c else ""))
    (out / "匯入報告.txt").write_text("\n".join(L) + "\n", encoding="utf-8")
    print("\n".join(L))
    return 0


if __name__ == "__main__":
    sys.exit(main())
