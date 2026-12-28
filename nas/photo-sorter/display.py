# -*- coding: utf-8 -*-
"""
展示版＋清單檔（photo-sorter v2.6）

旅程資料夾（NAS 原檔／_edit 修圖版）→ display/<旅程>/<每天資料夾>/<原名>.jpg（長邊 2560、品質 88）＋ manifest.json。
display 資料夾由 Synology Cloud Sync「僅上傳」到 Google Drive「TRAVEL-HUB 展示區」，TRAVEL-HUB 只讀清單檔。

規則（旅行程式規則書 8-1、8-2）：
  - 每張照片只出一個展示版：有 _edit 用修圖版，沒有用原檔。
  - 展示版只留拍攝時間、時區、色彩描述檔；GPS 和相機資料不放進圖檔（位置寫在清單檔，App 依權限決定給誰看）。
  - 程式輸出只寫在 display 資料夾，絕不寫回收件夾或 Drive 上傳區（避免無限迴圈）。
  - 檔案被改名（時鐘修正）或刪掉（連拍、重複）→ 清單檔重新產生，舊的展示版自動刪除。
  - 照片編號 id＝來源＋原名的雜湊：時鐘修正改了時間也不會變，App 上的收藏、留言不會掉。
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import re
from pathlib import Path

DEFAULTS = {"enabled": True, "long_side": 2560, "quality": 88, "trip_ids": [],
            "before": True, "before_side": 1600, "before_quality": 82}   # trip_ids 空＝全部旅程
IMG_EXT = {".jpg", ".jpeg", ".heic", ".heif", ".png"}
VID_EXT = {".mov", ".mp4", ".m4v"}
DAY_DATE_RE = re.compile(r"^(?:Day\d+\s+)?(\d{1,2})-(\d{1,2})")
DUP_SUFFIX_RE = re.compile(r"\s*\(\d+\)$")


SHOT_NAME_RE = re.compile(r"screen\s?shot|螢幕(截圖|快照)|截圖", re.I)
VIDEO_CACHE = "video_cache.json"     # display_video.py 做好的影片展示版


def load_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {}


def save_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".part")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def core_id(ps, stem: str) -> str:
    return DUP_SUFFIX_RE.sub("", ps.core_name(stem))


def _gps(exif) -> list | None:
    try:
        g = exif.get_ifd(0x8825)
        if not g or 2 not in g or 4 not in g:
            return None
        def deg(v):
            return float(v[0]) + float(v[1]) / 60 + float(v[2]) / 3600
        lat, lon = deg(g[2]), deg(g[4])
        if g.get(1) == "S":
            lat = -lat
        if g.get(3) == "W":
            lon = -lon
        return [round(lat, 6), round(lon, 6)] if abs(lat) > 0.001 or abs(lon) > 0.001 else None
    except Exception:
        return None


def photo_id(src: str, core: str) -> str:
    return hashlib.sha1(f"{src}|{DUP_SUFFIX_RE.sub('', core)}".encode("utf-8")).hexdigest()[:12]


def _make(src: Path, dst: Path, cfg) -> tuple[int, int, list | None]:
    from PIL import Image, ImageOps
    with Image.open(src) as im:
        exif = im.getexif()
        gps = _gps(exif)
        sub = exif.get_ifd(0x8769)
        icc = im.info.get("icc_profile")
        if im.format == "JPEG":
            im.draft("RGB", (cfg["long_side"], cfg["long_side"]))
        img = ImageOps.exif_transpose(im).convert("RGB")
    img.thumbnail((cfg["long_side"], cfg["long_side"]), Image.LANCZOS)   # 不放大
    keep = Image.Exif()
    for tag in (36867, 36881, 36868, 36880):       # 拍攝時間、時區
        if sub.get(tag):
            keep.get_ifd(0x8769)[tag] = sub[tag]
    if exif.get(306):
        keep[306] = exif[306]
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name("." + dst.name + ".part")
    img.save(tmp, "JPEG", quality=cfg["quality"], progressive=True, optimize=True, exif=keep.tobytes(),
             icc_profile=icc, subsampling=0)
    os.replace(tmp, dst)
    return img.size[0], img.size[1], gps


B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"


def tiny(path: Path) -> str:
    """模糊預覽（使用者 2026-12-28：照片沒載完時整片空白）：亮度 6×6、顏色 3×3 兩組，一格一個字，共 54 個字。跟清單檔一起給，App 不用另外下載"""
    from PIL import Image
    with Image.open(path) as im:
        im.draft("RGB", (320, 320))
        y, cb, cr = im.convert("RGB").convert("YCbCr").split()
    px = lambda b, n: b.resize((n, n), Image.BOX).tobytes()
    return "".join(B64[v >> 2] for v in px(y, 6) + px(cb, 3) + px(cr, 3))


def _is_shot(path: Path) -> bool:
    """iPhone 截圖會在照片說明寫 Screenshot；檔名寫截圖的也算"""
    from PIL import Image
    if SHOT_NAME_RE.search(path.name):
        return True
    try:
        with Image.open(path) as im:
            note = (im.getexif().get_ifd(0x8769) or {}).get(37510) or b""
    except Exception:
        return False
    return b"Screenshot" in (note if isinstance(note, bytes) else str(note).encode())


def _day_date(folder: str, trip) -> str | None:
    for d, name in trip.days.items():
        if name == folder:
            return d.isoformat()
    m = DAY_DATE_RE.match(folder)
    if not m:
        return None
    for year in sorted({trip.start.year, trip.end.year}):
        try:
            d = dt.date(year, int(m.group(1)), int(m.group(2)))
        except ValueError:
            continue
        if trip.start <= d <= trip.end:
            return d.isoformat()
    return None


def _alike(a: Path, b: Path) -> list | None:
    """兩張是不是拍同一幅畫、同一個東西而且角度差不多：[清楚度 a, 清楚度 b]；不是就 None"""
    import cv2
    import numpy as np

    def load(p):
        g = cv2.imdecode(np.frombuffer(p.read_bytes(), np.uint8), cv2.IMREAD_GRAYSCALE)
        k = 800 / max(g.shape)
        return cv2.resize(g, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 1 else g
    A, B = load(a), load(b)
    sift = cv2.SIFT_create(nfeatures=1200)
    (ka, da), (kb, db) = sift.detectAndCompute(A, None), sift.detectAndCompute(B, None)
    if da is None or db is None or len(ka) < 40 or len(kb) < 40:
        return None
    good = [m[0] for m in cv2.BFMatcher().knnMatch(da, db, k=2) if len(m) == 2 and m[0].distance < .75 * m[1].distance]
    if len(good) < 40:
        return None
    H, mask = cv2.findHomography(np.float32([ka[m.queryIdx].pt for m in good]), np.float32([kb[m.trainIdx].pt for m in good]), cv2.RANSAC, 4.0)
    if H is None or int(mask.sum()) < 40:
        return None
    (ha, wa), (hb, wb) = A.shape, B.shape
    q = cv2.perspectiveTransform(np.float32([[[0, 0], [wa, 0], [wa, ha], [0, ha]]]), H)[0]
    if not cv2.isContourConvex(q):
        return None
    inter, _ = cv2.intersectConvexConvex(q, np.float32([[0, 0], [wb, 0], [wb, hb], [0, hb]]))
    if inter < .5 * (cv2.contourArea(q) + wb * hb - inter):      # 取景差太多（一張拍整面牆、一張拍局部）：兩張都留
        return None
    sharp = lambda g: round(float(cv2.Laplacian(g, cv2.CV_64F).var()), 1)
    return [sharp(A), sharp(B)]


def hide_alike(photos: list, out_trip: Path, family: set, cache: dict, log) -> int:
    """家人和自己拍到同一幅畫、同一道菜：只留最清楚的一張，其他先收起來（使用者 2026-12-24）。有人的照片都留；檔案不刪。"""
    if not family:
        return 0
    T = lambda e: dt.datetime.fromisoformat(e["t"])
    c = [e for e in photos if e["kind"] == "photo" and e.get("file") and e.get("nf") == 0 and e["t"] and not e.get("hint")]
    like, score = {}, {}
    for i, a in enumerate(c):
        for b in c[i + 1:]:
            if (T(b) - T(a)).total_seconds() > 600:
                break
            if a["src"] == b["src"] or not ({a["src"], b["src"]} & family):
                continue
            if a.get("gps") and b.get("gps") and abs(a["gps"][0] - b["gps"][0]) + abs(a["gps"][1] - b["gps"][1]) > .002:
                continue
            k = f"alike|{a['id']}|{b['id']}"
            if k not in cache:
                try:
                    cache[k] = _alike(out_trip / a["file"], out_trip / b["file"])
                except Exception as e:
                    log.warning("比不了 %s／%s：%s", a["file"], b["file"], e)
                    continue
            if cache[k]:
                like.setdefault(a["id"], set()).add(b["id"])
                like.setdefault(b["id"], set()).add(a["id"])
                score[a["id"]], score[b["id"]] = cache[k]
    kept, n = set(), 0
    for e in sorted((e for e in c if e["id"] in like), key=lambda e: (-score[e["id"]], e["id"])):
        if like[e["id"]] & kept:
            e["hint"] = "跟另一張很像"
            n += 1
        else:
            kept.add(e["id"])
    return n


_PLACES = None


def day_places(photos: list) -> dict:
    """每天在哪些地方（最多 3 個），用照片位置離線查；照片位置不會傳到網路上。台灣到鄉鎮，國外到縣市。"""
    global _PLACES
    from collections import Counter, defaultdict
    if not any(e.get("gps") for e in photos):
        return {}
    if _PLACES is None:
        import trip_scan
        _PLACES = trip_scan.Places(Path(__file__).with_name("places.json.gz"))
    by = defaultdict(Counter)
    for e in photos:
        if e.get("gps") and e.get("day"):
            w = _PLACES.find(*e["gps"])
            name = (w["area"] + w["town"] if w["cc"] == "TW" else w["area"] or w["town"]).replace("臺", "台")
            if name:
                by[e["day"]][name] += 1
    out = {}
    for d, c in by.items():
        total = sum(c.values())
        out[d] = [n for n, k in c.most_common(3) if k >= max(2, total * .08)] or [c.most_common(1)[0][0]]
    return out


def build_trip(trip, out_root: Path, display_root: Path, ps, cfg, execute: bool, log, state_dir: Path = None) -> dict:
    lib = out_root / trip.folder
    out_trip = display_root / trip.folder
    # 快取放 state，不放 display（display 整個會被 Cloud Sync 上傳到 Drive）
    cache_file = (state_dir or display_root) / "display_cache.json"
    try:
        meta_cache = json.loads(cache_file.read_text(encoding="utf-8"))
    except Exception:
        meta_cache = {}
    videos = load_json((state_dir or display_root) / VIDEO_CACHE)
    people = load_json((state_dir or display_root) / "people_out.json")      # people.py：每張有幾張臉、哪些組
    # 修圖檢查過的（不管有沒有修）：App 才分得出「檢查過不用修」和「還沒輪到」
    checked = load_json((state_dir or display_root) / "retouch_state.json").get("done", {})
    photos, keep_files = [], set()
    small = (state_dir or display_root).parent / "thumbs" / "s" / trip.folder      # 有小圖就從小圖做，比讀大圖快很多

    def blur(rel: str, key: str) -> str:
        k = f"tiny|{trip.folder}/{rel}|{key}"
        if k not in meta_cache and execute:
            s = (small / rel).with_suffix(".webp")
            try:
                meta_cache[k] = tiny(s if s.exists() else out_trip / rel)
            except Exception as e:                       # 做不出來不影響相簿
                log.warning("模糊預覽失敗 %s：%s", rel, e)
        return meta_cache.get(k, "")
    made = skipped = errors = befores = shots = 0
    days = []
    # 照日期排，不是照名字（名字會排成 Day1、Day10、Day2…）
    for day_dir in sorted((d for d in lib.iterdir() if d.is_dir() and not ps.SKIP_DIR_RE.match(d.name)),
                          key=lambda d: (_day_date(d.name, trip) or "9999", d.name)):
        date = _day_date(day_dir.name, trip)
        days.append({"folder": day_dir.name, "date": date})
        files = {p.name: p for p in day_dir.iterdir() if p.is_file() and ps.PREFIX_RE.match(p.stem)}
        for name, p in sorted(files.items()):
            ext = p.suffix.lower()
            if "_edit" in p.stem:
                continue
            m = ps.PREFIX_RE.match(p.stem)
            local = ps.prefix_time(p.stem, trip)
            src, core = m.group(4), ps.core_name(p.stem)
            if core_id(ps, p.stem) in trip.exclude:      # 使用者說不要放進 App 的：檔案留著，只是不展示
                continue
            entry = {"id": photo_id(src, core), "day": date, "t": local.isoformat() if local else None,
                     "src": src, "orig": f"{trip.folder}/{day_dir.name}/{name}"}
            if ext in VID_EXT:
                entry.update(kind="video", file=None)       # 還沒轉好的先沒有檔案（display_video.py 每晚接著做）
                v = videos.get(f"{trip.folder}/{day_dir.name}/{p.stem}.mp4", {})
                mp4, pst = f"{day_dir.name}/{p.stem}.mp4", f"{day_dir.name}/{p.stem}__poster.jpg"
                if v.get("src") == f"{name}|{p.stat().st_size}" and "w" in v and (out_trip / mp4).exists():
                    entry.update(file=mp4, w=v["w"], h=v["h"], dur=v["dur"])
                    if v.get("hint"):
                        entry["hint"] = v["hint"]       # 太短、很暗、很晃：App 先收起來，使用者可以放回去
                    keep_files.add(out_trip / mp4)
                    if (out_trip / pst).exists():
                        entry["poster"] = pst
                        z = blur(pst, v["src"])
                        if z:
                            entry["z"] = z
                        keep_files.add(out_trip / pst)
                photos.append(entry)
                continue
            if ext not in IMG_EXT:
                continue
            sk = f"shot|{trip.folder}/{day_dir.name}/{name}|{p.stat().st_size}"
            if sk not in meta_cache:
                meta_cache[sk] = _is_shot(p)
            if meta_cache[sk]:                           # 螢幕截圖（裁過的也算）：檔案留著，只是不展示
                shots += 1
                continue
            edit = next((files[n] for n in (f"{p.stem}_edit.jpg", f"{p.stem}_edit{p.suffix}") if n in files), None)
            use = edit or p
            rel = f"{day_dir.name}/{p.stem}.jpg"
            dst = out_trip / rel
            keep_files.add(dst)
            key = f"{use.name}|{use.stat().st_size}"
            # 記住展示版是用哪個檔做的：修圖版被換掉、改回用原檔時才會重做
            src_key = f"src|{trip.folder}/{rel}"
            same_src = meta_cache.get(src_key) == key or (src_key not in meta_cache and edit is not None)
            fresh = dst.exists() and dst.stat().st_mtime >= use.stat().st_mtime and key in meta_cache and same_src
            if fresh:
                w, h, gps = meta_cache[key]
                skipped += 1
            elif execute:
                try:
                    w, h, gps = _make(use, dst, cfg)
                    if gps is None and edit is not None:      # 修圖版沒有 GPS 就讀原檔的
                        from PIL import Image
                        with Image.open(p) as o:
                            gps = _gps(o.getexif())
                    meta_cache[key] = [w, h, gps]
                    meta_cache[src_key] = key
                    made += 1
                except Exception as e:
                    log.warning("展示版失敗 %s：%s", use, e)
                    errors += 1
                    keep_files.discard(dst)
                    continue
            else:
                made += 1
                continue
            entry.update(kind="photo", file=rel, edited=edit is not None, w=w, h=h)
            z = blur(rel, key)
            if z:
                entry["z"] = z
            if entry["orig"] in checked:
                entry["chk"] = 1
            if edit is not None and cfg.get("before", True):      # 修圖前的對照版（小一點），App 可以切換比較
                brel = f"{day_dir.name}/{p.stem}__before.jpg"
                bdst = out_trip / brel
                keep_files.add(bdst)
                if execute and not (bdst.exists() and bdst.stat().st_mtime >= p.stat().st_mtime):
                    try:
                        _make(p, bdst, {**cfg, "long_side": cfg["before_side"], "quality": cfg["before_quality"]})
                        befores += 1
                    except Exception as e:
                        log.warning("修圖前對照版失敗 %s：%s", p, e)
                if bdst.exists():
                    entry["before"] = brel
            if gps:
                entry["gps"] = gps
            who = people.get(f"{trip.folder}|{entry['id']}")
            if who:
                entry["nf"] = who["nf"]
                if "nm" in who:
                    entry["nm"] = who["nm"]          # 主要的人有幾個（背景路人不算）：合照／一個人／風景
                if who.get("pp"):
                    entry["pp"] = who["pp"]
            photos.append(entry)
    photos.sort(key=lambda e: (e["t"] or "", e["src"], e["orig"]))
    seen = set()
    for e in photos:                                    # 同一秒開始、一樣長的影片＝同一部有兩份
        if e["kind"] == "video" and e.get("dur") and e["t"]:
            if (e["t"], e["dur"]) in seen:
                e["hint"] = "重複"
            seen.add((e["t"], e["dur"]))
    if execute:
        fam = (state_dir or display_root).parent / "scan" / "family"
        n = hide_alike(photos, out_trip, {ps.clean(p.name) for p in fam.iterdir() if p.is_dir()} if fam.is_dir() else set(), meta_cache, log)
        if n:
            log.info("「%s」跟別人很像的照片先收起來 %d 張（沒有刪）", trip.name, n)
    removed = 0
    if execute:
        # 清掉沒有對應原檔的舊展示版（被改名、刪除的）
        if out_trip.exists():
            for dirpath, _, filenames in os.walk(out_trip):
                for fn in filenames:
                    f = Path(dirpath) / fn
                    if fn.endswith((".jpg", ".mp4")) and f not in keep_files:
                        f.unlink()
                        removed += 1
            for dirpath, dirnames, filenames in sorted(os.walk(out_trip), reverse=True):
                if Path(dirpath) != out_trip and not os.listdir(dirpath):
                    os.rmdir(dirpath)
        try:
            where = day_places(photos)
        except Exception as e:                           # 地名查不到不影響相簿
            log.warning("查地名失敗：%s", e)
            where = {}
        for d in days:
            if where.get(d["date"]):
                d["place"] = "・".join(where[d["date"]])
        manifest = {
            "version": 1,
            "rt": 1,
            "generated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
            "trip": {"id": trip.id, "name": trip.name, "folder": trip.folder, "start": trip.start.isoformat(),
                     "end": trip.end.isoformat(), "timezone": trip.tz.key},
            "display": {"long_side": cfg["long_side"], "quality": cfg["quality"]},
            "days": days,
            "items": photos,
        }
        out_trip.mkdir(parents=True, exist_ok=True)
        tmp = out_trip / ".manifest.json.part"
        tmp.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        os.replace(tmp, out_trip / "manifest.json")
        cache_file.parent.mkdir(parents=True, exist_ok=True)
        cache_file.write_text(json.dumps(meta_cache, ensure_ascii=False), encoding="utf-8")
    n_photo = sum(1 for e in photos if e["kind"] == "photo")
    # 相簿首頁用的封面候選（App 會跳過使用者收起來的）和地點：放在總表，首頁就不用打開每一趟的清單
    show = [e for e in photos if e["kind"] == "photo" and e.get("file") and not e.get("hint")]
    k = min(8, len(show))
    covers = [{"id": e["id"], "file": e["file"]} for e in (show[len(show) * i // k] for i in (0, 4, 2, 6, 1, 3, 5, 7) if i < k)]
    try:
        spots = day_places([{**e, "day": "all"} for e in photos]).get("all", [])
    except Exception:
        spots = []
    return {"trip": trip.id, "name": trip.name, "folder": trip.folder, "start": trip.start.isoformat(),
            "end": trip.end.isoformat(), "photos": n_photo, "videos": sum(1 for e in photos if e["kind"] == "video"),
            "checked": sum(1 for e in photos if e.get("chk")), "covers": covers, "place": "・".join(spots), "made": made, "befores": befores, "skipped": skipped, "removed": removed, "errors": errors}


def run_display(cfg_all: dict, base: Path, ps, execute: bool, log) -> list[dict]:
    cfg = {**DEFAULTS, **cfg_all.get("display", {})}
    out_root = Path(cfg_all["output_root"])
    display_root = Path(cfg_all.get("display_root", base / "display"))
    display_root.mkdir(parents=True, exist_ok=True)
    _, trips = ps.load_trips((base / cfg_all.get("trips_file", "trips.json")).resolve())
    results = []
    for trip in trips:
        if cfg["trip_ids"] and trip.id not in cfg["trip_ids"]:
            continue
        if not (out_root / trip.folder).is_dir():
            continue
        r = build_trip(trip, out_root, display_root, ps, cfg, execute, log,
                       Path(cfg_all.get("state_dir", base / "state")))
        log.info("展示版「%s」：照片 %d 張（新做 %d、沿用 %d、刪除舊的 %d、失敗 %d），影片 %d 個",
                 trip.name, r["photos"], r["made"], r["skipped"], r["removed"], r["errors"], r["videos"])
        results.append(r)
    if execute:
        # 第一批（國外）照片都檢查過修圖了 → 第二批（國內）明天開始。少數修不了、用原檔的不算，所以是 98%
        first = {t.id for t in trips if t.wave == 1 and not t.hold}
        n, ok = sum(r["photos"] for r in results if r["trip"] in first), sum(r["checked"] for r in results if r["trip"] in first)
        flag = Path(cfg_all.get("state_dir", base / "state")) / ps.WAVE2
        if n and ok >= n * .98 and not flag.exists():
            flag.write_text(f"{dt.datetime.now():%F %T} 國外 {ok}/{n} 張整理好，開始整理國內\n", encoding="utf-8")
            log.info("國外都整理好了，下次開始整理國內的旅程")
        index = {"version": 1, "generated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                 "trips": [{k: r[k] for k in ("trip", "name", "folder", "start", "end", "photos", "videos", "covers", "place")} for r in results if r["photos"] or r["videos"]]}
        (display_root / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    return results


def format_report(results: list[dict], execute: bool) -> str:
    if not results:
        return "展示版：沒有旅程資料夾\n"
    lines = [f"展示版（{'執行' if execute else '試跑'}）"]
    for r in results:
        lines.append(f"  {r['name']}：照片 {r['photos'] if execute else r['made'] + r['skipped']} 張"
                     + (f"（新做 {r['made']}、沿用 {r['skipped']}、刪除舊的 {r['removed']}、失敗 {r['errors']}、修圖前對照 {r['befores']}）" if execute
                        else f"（會新做 {r['made']}）") + f"，影片 {r['videos']} 個")
    return "\n".join(lines) + "\n"
