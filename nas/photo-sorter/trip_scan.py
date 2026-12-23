#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
從手機備份找出旅程（只讀，不搬、不刪、不改任何照片）。用 scan.sh 執行，照片資料夾一律掛成唯讀。

做法（使用者 2026-12-23）：
  1. 讀每張照片、影片的拍攝時間和位置。螢幕截圖、沒有相機資料的圖（LINE、下載的）不算。
  2. 不在住家縣市拍的＝外出。一天外出不到 --min-day 個就忽略。
  3. 日期相連的外出日合成一趟；中間空一兩天、那幾天也沒在家拍照，算同一趟。
  4. 台灣的單日外出，如果同一個鄉鎮一再出現，另外列成「常去的地方」，不當成旅遊。
地名用 places.json.gz 離線查，照片位置不會傳到網路上。
"""
from __future__ import annotations

import argparse
import datetime as dt
import gzip
import json
import math
import os
import re
import struct
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

VERSION = "1.1"
IMG = {".jpg", ".jpeg", ".heic", ".heif", ".png", ".dng", ".raf", ".webp"}
VID = {".mov", ".mp4", ".m4v"}
SKIP_DIR = re.compile(r"^(@eaDir|#recycle|#snapshot|\..*|@.*)$")
SHOT_NAME = re.compile(r"screen\s?shot|螢幕(截圖|快照|錄影)|截圖|^RPReplay|screen[ _]?recording", re.I)
ISO6709 = re.compile(rb"([+-]\d{2}\.\d+)([+-]\d{3}\.\d+)")
APPLE_TIME = re.compile(rb"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)[+-]\d\d:?\d\d")


# ───────── 讀一個檔案 ─────────

def _dms(v):
    return float(v[0]) + float(v[1]) / 60 + float(v[2]) / 3600


def read_image(path: Path) -> dict:
    from PIL import Image
    with Image.open(path) as im:
        w, h = im.size
        ex = im.getexif()
        make = str(ex.get(271) or "").strip("\x00 ")
        sub = ex.get_ifd(0x8769) or {}
        g = ex.get_ifd(0x8825) or {}
    raw = sub.get(36867) or sub.get(36868)
    t = None
    if raw:
        try:
            t = dt.datetime.strptime(str(raw)[:19], "%Y:%m:%d %H:%M:%S")
        except ValueError:
            pass
    gps = None
    try:
        if 2 in g and 4 in g:
            la, lo = _dms(g[2]), _dms(g[4])
            la, lo = (-la if g.get(1) == "S" else la), (-lo if g.get(3) == "W" else lo)
            if math.isfinite(la) and math.isfinite(lo) and (abs(la) > .001 or abs(lo) > .001):
                gps = [round(la, 5), round(lo, 5)]
    except Exception:
        pass
    note = sub.get(37510) or b""
    shot = b"Screenshot" in (note if isinstance(note, bytes) else str(note).encode())
    return {"t": t.isoformat() if t else None, "g": gps, "m": make, "s": max(w, h), "shot": shot}


def read_video(path: Path) -> dict:
    r = {"t": None, "g": None, "m": "", "d": 0.0}
    size = path.stat().st_size
    with open(path, "rb") as f:
        pos = 0
        while pos + 8 <= size:
            f.seek(pos)
            hdr = f.read(8)
            if len(hdr) < 8:
                break
            n, typ = struct.unpack(">I4s", hdr)
            hl = 8
            if n == 1:
                n, hl = struct.unpack(">Q", f.read(8))[0], 16
            elif n == 0:
                n = size - pos
            if n < hl:
                break
            if typ == b"moov":
                b = f.read(min(n - hl, 64 << 20))
                i = b.find(b"mvhd")
                if i >= 0:
                    if b[i + 4] == 1:
                        made, _, scale, dur = struct.unpack(">QQIQ", b[i + 8:i + 36])
                    else:
                        made, _, scale, dur = struct.unpack(">IIII", b[i + 8:i + 24])
                    r["d"] = round(dur / scale, 1) if scale else 0.0
                    if made:   # UTC；沒有當地時間可用時先當台灣時間
                        r["t"] = (dt.datetime(1904, 1, 1) + dt.timedelta(seconds=made, hours=8)).isoformat()
                m = APPLE_TIME.search(b)
                if m:
                    r["t"] = m.group(1).decode()
                if b"com.apple.quicktime.make" in b or b"Apple" in b:
                    r["m"] = "Apple"
                m = ISO6709.search(b)
                if m:
                    r["g"] = [round(float(m.group(1)), 5), round(float(m.group(2)), 5)]
                break
            pos += n
    return r


# ───────── 地名（離線）─────────

class Places:
    def __init__(self, path: Path):
        d = json.loads(gzip.open(path).read())
        self.cc = d["countries"]
        self.grid = defaultdict(list)
        for c in d["cities"]:
            self.grid[(math.floor(c[0]), math.floor(c[1]))].append(c)
        tw = d["tw"]
        (sx, sy), (tx, ty) = tw["transform"]["scale"], tw["transform"]["translate"]
        arcs = []
        for a in tw["arcs"]:
            x = y = 0
            pts = []
            for dx, dy in a:
                x, y = x + dx, y + dy
                pts.append((x * sx + tx, y * sy + ty))
            arcs.append(pts)
        self.towns = []
        for g in tw["geometries"]:
            polys = [g["arcs"]] if g["type"] == "Polygon" else g.get("arcs", [])
            rings = []
            for poly in polys:
                for ring in poly:
                    pts = []
                    for i in ring:
                        s = arcs[i] if i >= 0 else arcs[~i][::-1]
                        pts += s[1:] if pts else s
                    rings.append(pts)
            if rings:
                xs, ys = [p[0] for r in rings for p in r], [p[1] for r in rings for p in r]
                self.towns.append((min(xs), min(ys), max(xs), max(ys), rings, g["properties"]))
        self.memo = {}

    def home_county(self, name: str) -> str:
        key = name.strip().lower().replace("台", "臺")
        for t in self.towns:
            p = t[5]
            if key in (p["c"], p["e"].lower(), p["e"].lower().split(" ")[0]):
                return p["c"]
        raise SystemExit(f"不認得住家縣市：{name}")

    @staticmethod
    def _inside(x, y, rings) -> bool:
        hit = False
        for r in rings:      # 奇偶規則：洞也算在內
            for (x1, y1), (x2, y2) in zip(r, r[1:]):
                if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                    hit = not hit
        return hit

    def find(self, la: float, lo: float) -> dict:
        """{'cc','country','area','town'}；台灣用鄉鎮界線，其他用最近的城鎮。"""
        k = (round(la, 3), round(lo, 3))
        if k not in self.memo:
            self.memo[k] = self._find(la, lo)
        return self.memo[k]

    def _find(self, la, lo):
        if 21.8 < la < 26.5 and 118.1 < lo < 122.2:
            for x0, y0, x1, y1, rings, p in self.towns:
                if x0 <= lo <= x1 and y0 <= la <= y1 and self._inside(lo, la, rings):
                    return {"cc": "TW", "country": "台灣", "area": p["c"], "town": p["t"]}
            best = None     # 海邊、船上：找最近的鄉鎮（約 15 公里內）
            for x0, y0, x1, y1, rings, p in self.towns:
                if not (x0 - .15 <= lo <= x1 + .15 and y0 - .15 <= la <= y1 + .15):
                    continue
                d = min((x - lo) ** 2 + (y - la) ** 2 for r in rings for x, y in r)
                if best is None or d < best[0]:
                    best = (d, p)
            if best and best[0] < .15 ** 2:
                return {"cc": "TW", "country": "台灣", "area": best[1]["c"], "town": best[1]["t"]}
        cs = math.cos(math.radians(la))
        i, j = math.floor(la), math.floor(lo)
        best = None
        for a in (i - 1, i, i + 1):
            for b in (j - 1, j, j + 1):
                for c in self.grid.get((a, b), ()):
                    d = (c[0] - la) ** 2 + ((c[1] - lo) * cs) ** 2
                    if best is None or d < best[0]:
                        best = (d, c)
        if not best:
            return {"cc": "??", "country": "海上或偏遠地區", "area": "", "town": ""}
        c = best[1]
        return {"cc": c[4], "country": self.cc.get(c[4], c[4]), "area": c[3], "town": c[2]}


# ───────── 掃描 ─────────

def scan(roots, cache_file: Path, say) -> tuple[list, Counter]:
    try:
        cache = json.loads(cache_file.read_text(encoding="utf-8"))
    except Exception:
        cache = {}

    def save():
        tmp = cache_file.with_suffix(".part")
        tmp.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, cache_file)

    files, stat = [], Counter()

    def bad_dir(e):
        stat["有資料夾打不開"] += 1
        say(f"打不開資料夾：{e}")

    for root in roots:
        for dp, dn, fn in os.walk(root, onerror=bad_dir):
            dn[:] = sorted(d for d in dn if not SKIP_DIR.match(d))
            files += [Path(dp) / f for f in sorted(fn) if Path(f).suffix.lower() in IMG | VID and not f.startswith(".")]
    say(f"找到 {len(files)} 個照片和影片，開始讀拍攝時間和位置")
    stat["檔案"] = len(files)
    images = {(p.parent, p.stem) for p in files if p.suffix.lower() in IMG}
    seen, items, new = set(), [], 0
    for n, p in enumerate(files, 1):
        if n % 1000 == 0:
            say(f"讀到第 {n}／{len(files)} 個")
        try:
            st = p.stat()
            key = f"{p}|{st.st_size}|{int(st.st_mtime)}"
            r = cache.get(key)
            isv = p.suffix.lower() in VID
            if r is None:
                r = read_video(p) if isv else read_image(p)
                cache[key] = r
                new += 1
                if new % 2000 == 0:
                    save()
        except Exception as e:      # 壞檔、剛好被每晚整理搬走
            stat["讀不到"] += 1
            if stat["讀不到"] <= 20:
                say(f"讀不到：{p.name}（{type(e).__name__}）")
            continue
        if r.get("shot") or SHOT_NAME.search(p.name) or (p.suffix.lower() == ".png" and not r["m"]):
            stat["螢幕截圖"] += 1
            continue
        if isv and (p.parent, p.stem) in images and r["d"] <= 4:
            stat["原況照片的短片"] += 1
            continue
        if not r["m"] and not r["g"]:
            stat["沒有相機資料（LINE、下載的）"] += 1
            continue
        if not r["t"]:
            stat["沒有拍攝時間"] += 1
            continue
        same = (p.name, st.st_size, r["t"])
        if same in seen:
            stat["同一個檔案有兩份"] += 1
            continue
        seen.add(same)
        if not isv and r["m"].lower().startswith("apple"):
            stat["iPhone 照片"] += 1
            stat["iPhone 照片（可能是縮小版）"] += r["s"] < 2000
        items.append({**r, "video": isv, "path": str(p), "size": st.st_size})
    save()
    return items, stat


# ───────── 找旅程 ─────────

def find_trips(items, places: Places, home: str, min_day: int = 10):
    days = defaultdict(lambda: {"n": 0, "v": 0, "sec": 0.0, "home": 0, "away": 0, "nogps": 0, "where": Counter(), "cc": Counter()})
    for it in items:
        d = days[dt.date.fromisoformat(it["t"][:10])]
        d["v" if it["video"] else "n"] += 1
        d["sec"] += it.get("d", 0) if it["video"] else 0
        if not it["g"]:
            d["nogps"] += 1
            continue
        w = places.find(*it["g"])
        if w["cc"] == "TW" and w["area"] == home:
            d["home"] += 1
        else:
            d["away"] += 1
            d["where"][(w["country"], w["area"], w["town"])] += 1
            d["cc"][w["cc"]] += 1

    def abroad(d):
        return any(c != "TW" for c in days[d]["cc"])

    # 相機沒有位置：當天手機照片都在外地，相機的也算外出
    def out(d):
        x = days[d]
        return x["away"] + (x["nogps"] if x["away"] > x["home"] else 0)

    core = sorted(d for d in days if out(d) >= min_day)
    groups = []
    for d in core:
        if groups:
            last = groups[-1][-1]
            between = [last + dt.timedelta(i) for i in range(1, (d - last).days)]
            stayed = not any(x in days and days[x]["home"] for x in between)
            limit = 3 if abroad(d) and abroad(last) else 1
            if len(between) <= limit and stayed:
                groups[-1].append(d)
                continue
        groups.append([d])
    trips = []
    for g in groups:
        a, b = g[0], g[-1]
        one = dt.timedelta(1)
        for _ in range(2):          # 出發、回程那天只有幾張也接上
            if a - one in days and days[a - one]["away"] and not (trips and trips[-1]["end"] >= a - one):
                a -= one
            if b + one in days and days[b + one]["away"] and out(b + one) < min_day:
                b += one
        span = [a + dt.timedelta(i) for i in range((b - a).days + 1)]
        have = [x for x in span if x in days]
        where, cc = Counter(), Counter()
        for x in have:
            where += days[x]["where"]
            cc += days[x]["cc"]
        trips.append({"start": a, "end": b, "days": len(span), "photos": sum(days[x]["n"] for x in have),
                      "videos": sum(days[x]["v"] for x in have), "sec": sum(days[x]["sec"] for x in have),
                      "where": where, "abroad": any(c != "TW" for c in cc), "core": len(g)})
    # 台灣單日、同一個鄉鎮出現 5 次以上 → 常去的地方
    main = lambda t: t["where"].most_common(1)[0][0]
    freq = Counter(main(t) for t in trips if not t["abroad"] and t["days"] == 1)
    for t in trips:
        t["usual"] = not t["abroad"] and t["days"] == 1 and freq[main(t)] >= 5
    inside = {t["start"] + dt.timedelta(i) for t in trips for i in range(t["days"])}
    unknown = [(d, days[d]["n"] + days[d]["v"]) for d in sorted(days)
               if d not in inside and not days[d]["home"] and not days[d]["away"] and days[d]["nogps"] >= 20]
    small = sum(1 for d in days if d not in inside and 0 < out(d) < min_day)
    return trips, unknown, small, days


def where_text(where: Counter, top=4) -> str:
    out = []
    by = defaultdict(Counter)
    for (country, area, town), n in where.items():
        by[country][(area, town)] += n
    for country, c in sorted(by.items(), key=lambda kv: -sum(kv[1].values())):
        if sum(c.values()) < max(2, sum(where.values()) * .01):
            continue
        if country in ("台灣", "日本"):
            areas = Counter()
            for (a, _), n in c.items():
                areas[a] += n
            bits = []
            for a, _ in areas.most_common(top):
                ts = [t for (aa, t), _ in c.most_common() if aa == a][:3]
                bits.append(f"{a}（{'、'.join(ts)}）" if country == "台灣" else a)
            out.append(f"{country} " + "、".join(bits))
        else:
            areas = Counter()
            for (a, t), n in c.items():
                areas[a or t] += n
            bits = []
            for a, _ in areas.most_common(top):
                t = next(t for (aa, t), _ in c.most_common() if (aa or t) == a)
                bits.append(a if t == a else f"{a}（{t}）")
            out.append(f"{country} " + "、".join(bits))
    return "；".join(out)


WEEK = "一二三四五六日"


def fmt(d):
    return f"{d:%Y/%m/%d}（{WEEK[d.weekday()]}）"


def line(i, t):
    span = fmt(t["start"]) + (f"～{t['end']:%m/%d}（{WEEK[t['end'].weekday()]}），{t['days']} 天" if t["days"] > 1 else "，1 天")
    v = f"、影片 {t['videos']} 部（{t['sec'] / 60:.0f} 分）" if t["videos"] else ""
    return f"{i}. {span}\n   {where_text(t['where'])}\n   照片 {t['photos']} 張{v}"


def report(trips, unknown, small, stat, items, home, stamp) -> str:
    real = [t for t in trips if not t["usual"]]
    usual = [t for t in trips if t["usual"]]
    ab, tw = [t for t in real if t["abroad"]], [t for t in real if not t["abroad"]]
    L = [f"旅程清單（只讀，照片都沒有動）{stamp}  v{VERSION}", ""]
    years = Counter(x["t"][:4] for x in items)
    L += [f"找到 國外 {len(ab)} 趟、台灣 {len(tw)} 趟（住家：{home}）",
          "每年照片和影片：" + "、".join(f"{y} 年 {n}" for y, n in sorted(years.items())),
          "　（某一年特別少，可能是那年還沒備份完）"]
    if stat["iPhone 照片"]:
        s = stat["iPhone 照片（可能是縮小版）"]
        L.append(f"原檔檢查：iPhone 照片 {stat['iPhone 照片']} 張，其中 {s} 張尺寸偏小" + ("，像是縮小版，要再查" if s > stat["iPhone 照片"] * .1 else "，大致都是原尺寸"))
    n = 1
    for title, ts in (("國外", ab), ("台灣", tw)):
        L += ["", f"■ {title}（{len(ts)} 趟）"]
        for t in ts:
            L.append(line(n, t))
            t["no"] = n
            n += 1
    if usual:
        L += ["", f"■ 常去的地方，沒有當成旅遊（{len(usual)} 天）"]
        by = defaultdict(list)
        for t in usual:
            by[t["where"].most_common(1)[0][0]].append(t["start"])
        L += [f"  {a}{b}：{len(ds)} 天，{min(ds):%Y/%m/%d}～{max(ds):%Y/%m/%d}" for (_, a, b), ds in sorted(by.items(), key=lambda kv: -len(kv[1]))]
    if unknown:
        L += ["", f"■ 照片很多、但沒有位置，無法判斷（{len(unknown)} 天）"]
        L += [f"  {fmt(d)}：{c} 個" for d, c in unknown]
    sec = sum(t["sec"] for t in real)
    L += ["", f"旅程影片共 {sum(t['videos'] for t in real)} 部、{sec / 60:.0f} 分鐘；轉成 1080p 約 {sec * 6 / 8 / 1000:.1f} GB",
          f"忽略：外出但照片太少 {small} 天" + "".join(f"、{k} {v}" for k, v in stat.items() if k not in ("檔案", "iPhone 照片", "iPhone 照片（可能是縮小版）"))]
    return "\n".join(L) + "\n"


# ───────── 影片清單＋縮圖（讓使用者挑不要的）─────────

def mmss(sec):
    return f"{int(sec) // 60}:{int(sec) % 60:02d}"


def list_videos(trips, items, places):
    """[(旅程, [影片])]，編號＝旅程編號-第幾部。"""
    out = []
    for t in trips:
        if t["usual"]:
            continue
        a, b = t["start"].isoformat(), t["end"].isoformat()
        vs = sorted((x for x in items if x["video"] and a <= x["t"][:10] <= b), key=lambda x: (x["t"], x["path"]))
        first = {}
        for i, x in enumerate(vs, 1):
            x["id"] = f"{t['no']}-{i:03d}"
            k = (x["t"], x["d"])
            x["dup"] = first.get(k, "") if x["d"] else ""
            first.setdefault(k, x["id"])
        if vs:
            out.append((t, vs))
    return out


def video_text(groups, places) -> str:
    every = [x for _, vs in groups for x in vs]
    dup, short = [x for x in every if x["dup"]], [x for x in every if x["d"] <= 4]
    big = sorted(every, key=lambda x: -x["size"])[:10]
    L = ["影片清單（只讀，沒有刪任何影片）", "", f"共 {len(every)} 部、{sum(x['d'] for x in every) / 60:.0f} 分鐘、{sum(x['size'] for x in every) / 1e9:.1f} GB",
         "每部的畫面看「影片縮圖」資料夾，編號一樣。不要的把編號告訴 Claude。", ""]
    for t, vs in groups:
        bins = [sum(1 for x in vs if lo < x["d"] <= hi) for lo, hi in ((-1, 4), (4, 15), (15, 60), (60, 1e9))]
        L.append(f"{t['no']}. {fmt(t['start'])} {where_text(t['where'], 2)}")
        L.append(f"   {len(vs)} 部、{sum(x['d'] for x in vs) / 60:.0f} 分、{sum(x['size'] for x in vs) / 1e9:.1f} GB｜4 秒內 {bins[0]}、15 秒內 {bins[1]}、1 分內 {bins[2]}、超過 1 分 {bins[3]}")
    L += ["", f"■ 建議先看：時間和長度完全一樣，可能重複（{len(dup)} 部）"] + [f"  {x['id']} 跟 {x['dup']} 一樣" for x in dup]
    L += ["", f"■ 建議先看：4 秒以內，可能是誤按或原況照片（{len(short)} 部）", "  " + ("、".join(x["id"] for x in short) or "沒有")]
    L += ["", "■ 最占空間的 10 部"] + [f"  {x['id']}  {mmss(x['d'])}  {x['size'] / 1e6:.0f} MB" for x in big]
    for t, vs in groups:
        L += ["", f"■ {t['no']}. {fmt(t['start'])} {where_text(t['where'], 2)}"]
        for x in vs:
            w = places.find(*x["g"]) if x["g"] else None
            L.append(f"  {x['id']}  {x['t'][5:16].replace('T', ' ')}  {mmss(x['d'])}  {x['size'] / 1e6:.0f} MB  " + ((w["area"] + " " + w["town"]).strip() if w else "沒有位置") + f"  {Path(x['path']).name}")
    return "\n".join(L) + "\n"


def video_sheets(groups, out: Path, say) -> int:
    """每頁 12 部的縮圖。文字只用數字：容器裡沒有中文字型。"""
    import hashlib
    import cv2
    from PIL import Image, ImageDraw, ImageFont
    small, sheets = out / "video_thumbs", out / "影片縮圖"
    small.mkdir(exist_ok=True)
    sheets.mkdir(exist_ok=True)
    W, H, T = 400, 400, 58
    f1, f2 = ImageFont.load_default(30), ImageFont.load_default(20)
    keep, bad, n, total = set(), 0, 0, sum(len(v) for _, v in groups)
    for t, vs in groups:
        for page in range(0, len(vs), 12):
            part = vs[page:page + 12]
            rows = (len(part) + 2) // 3
            sheet = Image.new("RGB", (W * 3, (H + T) * rows), "white")
            dr = ImageDraw.Draw(sheet)
            for i, x in enumerate(part):
                th = small / (hashlib.sha1(f"{Path(x['path']).name}|{x['size']}|{x['t']}".encode()).hexdigest()[:16] + ".jpg")
                if not th.exists():
                    try:
                        cap = cv2.VideoCapture(x["path"])
                        cap.set(cv2.CAP_PROP_POS_MSEC, min(x["d"] * 300, 5000))
                        ok, fr = cap.read()
                        if not ok:
                            cap.release()
                            cap = cv2.VideoCapture(x["path"])
                            ok, fr = cap.read()
                        cap.release()
                        if ok:
                            k = (W - 8) / max(fr.shape[:2])
                            fr = cv2.resize(fr, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
                            th.write_bytes(cv2.imencode(".jpg", fr, [cv2.IMWRITE_JPEG_QUALITY, 85])[1].tobytes())
                    except Exception as e:
                        say(f"縮圖失敗 {Path(x['path']).name}：{type(e).__name__}")
                cx, cy = i % 3 * W, i // 3 * (H + T)
                if th.exists():
                    with Image.open(th) as im:
                        sheet.paste(im, (cx + (W - im.width) // 2, cy + (H - im.height) // 2))
                else:
                    bad += 1
                    dr.rectangle((cx + 4, cy + 4, cx + W - 4, cy + H - 4), fill="#dddddd")
                    dr.text((cx + 130, cy + 180), "no preview", font=f2, fill="#555555")
                dr.text((cx + 8, cy + H + 2), x["id"], font=f1, fill="#C2410C")
                dr.text((cx + 118, cy + H + 10), f"{x['t'][5:16].replace('T', ' ')}  {mmss(x['d'])}  {x['size'] / 1e6:.0f}MB", font=f2, fill="black")
                n += 1
                if n % 50 == 0:
                    say(f"影片縮圖 {n}／{total}")
            name = f"{t['no']:02d}_{t['start']:%Y%m%d}_{page // 12 + 1:02d}.jpg"
            sheet.save(sheets / name, quality=88)
            keep.add(name)
    for p in sheets.glob("*.jpg"):      # 只清自己上次做的縮圖頁
        if p.name not in keep:
            p.unlink()
    return bad


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="從手機備份找出旅程（只讀）")
    ap.add_argument("roots", nargs="+")
    ap.add_argument("--home", required=True, help="住家縣市，例：Taipei")
    ap.add_argument("--out", required=True)
    ap.add_argument("--places", default=str(Path(__file__).with_name("places.json.gz")))
    ap.add_argument("--min-day", type=int, default=10)
    a = ap.parse_args(argv)
    try:
        import pillow_heif
        pillow_heif.register_heif_opener()
    except ImportError:
        print("沒有 pillow-heif，HEIC 會讀不到")
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()

    def say(s):
        print(f"{dt.datetime.now():%H:%M:%S} {s}", flush=True)

    places = Places(Path(a.places))
    home = places.home_county(a.home)
    items, stat = scan([Path(r) for r in a.roots if Path(r).is_dir()], out / "scan_cache.json", say)
    trips, unknown, small, days = find_trips(items, places, home, a.min_day)
    text = report(trips, unknown, small, stat, items, home, f"{dt.datetime.now():%Y/%m/%d %H:%M}")
    (out / "旅程清單.txt").write_text(text, encoding="utf-8")
    det = ["每天明細（只讀）", ""]
    for t in trips:
        if t["usual"]:
            continue
        det.append(f"{t['no']}. {fmt(t['start'])} 起 {t['days']} 天")
        for i in range(t["days"]):
            d = t["start"] + dt.timedelta(i)
            x = days.get(d)
            det.append(f"   {d:%m/%d} " + (f"照片 {x['n']}、影片 {x['v']}｜{where_text(x['where'], 3)}" if x else "沒有照片"))
    (out / "旅程明細.txt").write_text("\n".join(det) + "\n", encoding="utf-8")
    (out / "trips_found.json").write_text(json.dumps([
        {"no": t.get("no"), "start": t["start"].isoformat(), "end": t["end"].isoformat(), "abroad": t["abroad"], "usual": t["usual"],
         "photos": t["photos"], "videos": t["videos"], "where": where_text(t["where"])} for t in trips], ensure_ascii=False, indent=1), encoding="utf-8")
    print(text)
    groups = list_videos(trips, items, places)
    (out / "影片清單.txt").write_text(video_text(groups, places), encoding="utf-8")
    (out / "videos_found.json").write_text(json.dumps([{k: x[k] for k in ("id", "t", "d", "size", "g", "path", "dup")} for _, vs in groups for x in vs],
                                                      ensure_ascii=False, indent=0), encoding="utf-8")
    say("旅程清單、影片清單好了，開始做影片縮圖")
    try:
        bad = video_sheets(groups, out, say)
        say(f"影片縮圖好了" + (f"（{bad} 部讀不到畫面）" if bad else ""))
    except Exception as e:
        say(f"影片縮圖沒做成（清單不受影響）：{type(e).__name__}: {e}")
    say(f"完成，花了 {(time.time() - t0) / 60:.0f} 分鐘")
    return 0


if __name__ == "__main__":
    sys.exit(main())
