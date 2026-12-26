#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
旅行照片整理程式 v1（photo-sorter）

把 Synology Photos 共用空間「收件夾」裡的照片／影片，依拍攝時間歸進對應旅程的每天資料夾。

  預設＝試跑：只列出會做什麼，不動任何檔案。
  加 --execute（或環境變數 SORTER_MODE=execute）才真的複製、驗證、刪除收件夾原檔。

規則（照「旅行照片處理規格」）：
  1. 時間：EXIF 拍攝時間 → 影片內建時間 → 檔案修改時間（報告會標示來源）。
     EXIF 有 OffsetTime（例：+08:00）就依它換算成旅程當地時間。
     沒有時區的 EXIF：依 trips.json 的 cameras.clock_tz（例：X-T5 時鐘是台灣時間），否則當旅程當地時間。
  2. 依當地日期找旅程與第幾天；不屬於任何旅程的留在收件夾、列在報告。
  3. 新檔名 M-D_HHMMSS_來源_原名.副檔名；雜湊（SHA-256）去重。
  4. 先複製到暫存檔 → 比對雜湊相同 → 改成正式檔名 → 才刪收件夾原檔。
  5. 原檔逐位元複製、不重新編碼，所以 EXIF Orientation 保持原值（正確）。
     之後若要輸出重新編碼的 JPEG，用 exif_for_reencode() 把 Orientation 設成 1。
  6. 不呼叫任何外部服務。

只需要 Python 3.9+ 和 Pillow（HEIC 需要 pillow-heif，可選）。
"""
from __future__ import annotations

import time
import argparse
import csv
import datetime as dt
import fcntl
import hashlib
import json
import logging
import os
import re
import shutil
import struct
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional
from zoneinfo import ZoneInfo

try:
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None  # 單眼 4000 萬畫素，不要被當成炸彈圖
except ImportError:  # 沒裝 Pillow 也能跑（只是讀不到 EXIF）
    Image = None

try:
    import pillow_heif  # type: ignore
    pillow_heif.register_heif_opener()
    HEIF_OK = True
except Exception:
    HEIF_OK = False

VERSION = "3.4.0"

IMAGE_EXT = {".jpg", ".jpeg", ".heic", ".heif", ".png", ".dng", ".raf", ".webp"}
VIDEO_EXT = {".mov", ".mp4", ".m4v"}
MEDIA_EXT = IMAGE_EXT | VIDEO_EXT
# Synology 系統資料夾與本程式自己的資料夾（底線開頭）一律跳過
SKIP_DIR_RE = re.compile(r"^(@eaDir|#recycle|#snapshot|\..*|_.*)$")
# 已經整理過的檔名前綴：12-7_101341_粗勇_IMG_7140.jpg → 來源「粗勇」、原名 IMG_7140
PREFIX_RE = re.compile(r"^(\d{1,2})-(\d{1,2})_(\d{6})_([^_]+)_(.+)$")
DAY_FOLDER_RE = re.compile(r"^(?:Day\d+\b|20\d{6})")      # DayN、20260221薩爾茲堡：是日期，不是誰拍的
TRIP_FOLDER_RE = re.compile(r"^20\d{2}(?!\d)")               # 2026奧德捷、2026奧德捷-20261225T231016Z-1-001（雲端下載的外層）：是旅程，不是誰拍的
# 只有日期的舊檔名：12-8_粗勇_IMG_4810.jpg（12/8 Claude 修圖上傳的）
SHORT_PREFIX_RE = re.compile(r"^(\d{1,2})-(\d{1,2})_([^_\d][^_]*)_(.+)$")
# 雲端每天資料夾：Day4 12-08 京都 清水寺… → 12/8
DAY_DATE_RE = re.compile(r"^Day\d+\s+(\d{1,2})-(\d{1,2})\b")
IMG_NUM_RE = re.compile(r"^(?:IMG|DSCF|DSC|PXL)_?(\d{3,6})", re.I)
BAD_CHARS = re.compile(r'[\\/:*?"<>|\x00-\x1f]')

TAG_ORIENTATION = 274
TAG_MAKE, TAG_MODEL, TAG_DATETIME = 271, 272, 306
TAG_EXIF_IFD = 0x8769
TAG_DT_ORIGINAL, TAG_DT_DIGITIZED = 36867, 36868
TAG_OFFSET, TAG_OFFSET_ORIGINAL, TAG_OFFSET_DIGITIZED = 36880, 36881, 36882

log = logging.getLogger("photo-sorter")


# ───────────────────────── 設定 ─────────────────────────

@dataclass
class Camera:
    make: str = ""
    model: str = ""
    label: str = ""
    clock_tz: str = ""
    shift_minutes: int = 0
    check_clock: bool = False     # 時鐘檢查（clock_check.py）要不要檢查這台相機
    note: str = ""

    def matches(self, make: str, model: str) -> bool:
        if self.make and self.make.lower() not in (make or "").lower():
            return False
        if self.model and self.model.lower() not in (model or "").lower():
            return False
        return bool(self.make or self.model)


@dataclass
class Trip:
    id: str
    name: str
    folder: str
    start: dt.date
    end: dt.date
    tz: ZoneInfo
    days: dict = field(default_factory=dict)          # date -> 資料夾名稱
    file_time_rules: list = field(default_factory=list)
    sources: list = field(default_factory=list)       # 收件夾以外、也要收照片的資料夾（相對於 output_root），只收這趟日期內的
    default_source: str = ""                          # 讀不到相機時（影片、沒有 EXIF 的 IMG_ 照片）標成誰拍的
    camera_clock: dict = field(default_factory=dict)  # 只在這趟有效：相機型號（部分文字）→ 時鐘是哪個時區
    portrait: bool = False                            # True＝臉部精修（唇、眼下、眉毛）；同行都是大人的旅程才開
    phone: bool = False                               # True＝從自己的手機備份帶照片、影片進來（phone_import.py，只複製）
    exclude: set = field(default_factory=set)         # 不要放進 App 的原名，例：IMG_1234（不刪檔案）
    hold: bool = False                                # True＝只能試跑，--execute 會跳過這趟（等使用者看過報告）

    wave: int = 1                                     # 2＝第二批：第一批都整理好才開始
    near_home: bool = False                           # True＝在住家縣市玩的（婚紗、市區半日遊）：在家附近拍的也收
    away: bool = False                                # True＝「其他小旅行」：只收手機備份裡有位置、不在住家縣市、當天至少 5 個的

    def day_folder(self, d: dt.date) -> str:
        if d in self.days:
            return self.days[d]
        if self.away:
            return f"{d:%m-%d}"
        n = (d - self.start).days + 1
        return f"Day{n} {d:%m-%d}"


WAVE2 = "wave2_start.txt"


def load_trips(path: Path):
    data = json.loads(path.read_text(encoding="utf-8"))
    cams = []
    for c in data.get("cameras", []):
        m = c.get("match", {})
        cams.append(Camera(make=m.get("make", ""), model=m.get("model", ""), label=c.get("label", ""),
                           clock_tz=c.get("clock_tz", ""), shift_minutes=int(c.get("shift_minutes", 0)),
                           check_clock=bool(c.get("check_clock", False)), note=c.get("note", "")))
    trips = []
    second = (path.parent / "state" / WAVE2).exists()      # 國外都整理好了（display.py 寫的），第二批才開始
    for t in data.get("trips", []):
        trip = Trip(id=t["id"], name=t.get("name", t["id"]), folder=t["folder"],
                    start=dt.date.fromisoformat(t["start"]), end=dt.date.fromisoformat(t["end"]),
                    tz=ZoneInfo(t.get("timezone", "Asia/Taipei")),
                    file_time_rules=t.get("file_time_rules", []), sources=list(t.get("sources", [])), default_source=t.get("default_source", ""),
                    camera_clock=dict(t.get("camera_clock", {})), hold=bool(t.get("hold", False)) or (t.get("wave") == 2 and not second), wave=int(t.get("wave", 1)), portrait=bool(t.get("portrait", False)),
                    phone=bool(t.get("phone", False)), near_home=bool(t.get("near_home", False)), away=bool(t.get("away", False)), exclude=set(t.get("exclude", [])))
        for d in t.get("days", []):
            trip.days[dt.date.fromisoformat(d["date"])] = d["folder"]
        trips.append(trip)
    return cams, trips


# ───────────────────────── 讀時間 ─────────────────────────

@dataclass
class MediaInfo:
    make: str = ""
    model: str = ""
    naive: Optional[dt.datetime] = None     # 沒時區的拍攝時間
    aware: Optional[dt.datetime] = None     # 有時區的拍攝時間
    source: str = ""                        # 時間來源說明
    orientation: Optional[int] = None


def _parse_exif_dt(s) -> Optional[dt.datetime]:
    if not s:
        return None
    s = str(s).strip().rstrip("\x00")
    for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y:%m:%d %H:%M"):
        try:
            return dt.datetime.strptime(s[:19] if fmt.endswith("%S") else s[:16], fmt)
        except ValueError:
            pass
    return None


def _parse_offset(s) -> Optional[dt.timezone]:
    if not s:
        return None
    m = re.match(r"^\s*([+-])(\d{2}):?(\d{2})", str(s))
    if not m:
        return None
    mins = int(m.group(2)) * 60 + int(m.group(3))
    return dt.timezone(dt.timedelta(minutes=mins if m.group(1) == "+" else -mins))


def _exif_from_image(img) -> MediaInfo:
    info = MediaInfo()
    exif = img.getexif()
    if not exif:
        return info
    info.make = str(exif.get(TAG_MAKE, "") or "").strip("\x00 ")
    info.model = str(exif.get(TAG_MODEL, "") or "").strip("\x00 ")
    info.orientation = exif.get(TAG_ORIENTATION)
    sub = exif.get_ifd(TAG_EXIF_IFD) or {}
    for dt_tag, off_tags, label in (
        (TAG_DT_ORIGINAL, (TAG_OFFSET_ORIGINAL, TAG_OFFSET), "EXIF 拍攝時間"),
        (TAG_DT_DIGITIZED, (TAG_OFFSET_DIGITIZED, TAG_OFFSET), "EXIF 數位化時間"),
    ):
        t = _parse_exif_dt(sub.get(dt_tag))
        if t:
            tz = next((z for z in (_parse_offset(sub.get(o)) for o in off_tags) if z), None)
            if tz:
                info.aware, info.source = t.replace(tzinfo=tz), f"{label}（含時區 {sub.get(off_tags[0]) or sub.get(off_tags[1])}）"
            else:
                info.naive, info.source = t, f"{label}（無時區）"
            return info
    t = _parse_exif_dt(exif.get(TAG_DATETIME))
    if t:
        tz = _parse_offset(sub.get(TAG_OFFSET))
        if tz:
            info.aware, info.source = t.replace(tzinfo=tz), "EXIF 修改時間（含時區）"
        else:
            info.naive, info.source = t, "EXIF 修改時間（無時區）"
    return info


def _raf_embedded_jpeg(path: Path) -> Optional[bytes]:
    """富士 RAF：檔頭第 84 位元組起記錄內嵌 JPEG（含 EXIF）的位置。"""
    with open(path, "rb") as f:
        head = f.read(100)
        if not head.startswith(b"FUJIFILMCCD-RAW"):
            return None
        off, length = struct.unpack(">II", head[84:92])
        f.seek(off)
        return f.read(length)


def _mp4_time(path: Path) -> MediaInfo:
    """MOV/MP4：優先讀 Apple 的 creationdate（有時區），否則 mvhd（UTC）。"""
    info = MediaInfo()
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
                n = struct.unpack(">Q", f.read(8))[0]
                hl = 16
            elif n == 0:
                n = size - pos
            if n < hl:
                break
            if typ == b"moov":
                body = f.read(min(n - hl, 64 * 1024 * 1024))
                m = re.search(rb"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)([+-]\d\d:?\d\d)", body)
                if m:
                    t = dt.datetime.strptime(m.group(1).decode(), "%Y-%m-%dT%H:%M:%S")
                    info.aware = t.replace(tzinfo=_parse_offset(m.group(2).decode()))
                    info.source = "影片建立時間（Apple，含時區）"
                    return info
                i = body.find(b"mvhd")
                if i >= 4:
                    ver = body[i + 4]
                    secs = struct.unpack(">Q", body[i + 8:i + 16])[0] if ver == 1 else struct.unpack(">I", body[i + 8:i + 12])[0]
                    if secs > 0:
                        epoch = dt.datetime(1904, 1, 1, tzinfo=dt.timezone.utc)
                        info.aware = epoch + dt.timedelta(seconds=secs)
                        info.source = "影片 mvhd 時間（視為 UTC，請確認）"
                return info
            pos += n
    return info


def read_media_info(path: Path) -> MediaInfo:
    ext = path.suffix.lower()
    try:
        if ext in VIDEO_EXT:
            return _mp4_time(path)
        if Image is None:
            return MediaInfo()
        if ext == ".raf":
            data = _raf_embedded_jpeg(path)
            if not data:
                return MediaInfo()
            import io
            with Image.open(io.BytesIO(data)) as im:
                return _exif_from_image(im)
        if ext in (".heic", ".heif") and not HEIF_OK:
            return MediaInfo()
        with Image.open(path) as im:
            return _exif_from_image(im)
    except Exception as e:  # 壞檔、不支援的格式
        log.debug("讀取 EXIF 失敗 %s：%s", path, e)
        return MediaInfo()


def exif_for_reencode(img):
    """之後若要把照片重新編碼輸出（縮圖、修圖），用這個取得 EXIF：Orientation 一律設 1，
    因為像素已經依 Orientation 轉正，不重設的話 App／相簿會再轉一次。"""
    exif = img.getexif()
    if TAG_ORIENTATION in exif:
        exif[TAG_ORIENTATION] = 1
    return exif


# ───────────────────────── 判斷旅程 ─────────────────────────

@dataclass
class Placement:
    trip: Trip
    local: dt.datetime
    day_folder: str
    notes: list


def find_camera(cams, make, model) -> Optional[Camera]:
    return next((c for c in cams if c.matches(make, model)), None)


def _date_in_trip(mo: int, d: int, trip: Trip) -> Optional[dt.date]:
    for year in sorted({trip.start.year, trip.end.year}):
        try:
            x = dt.date(year, mo, d)
        except ValueError:
            continue
        if trip.start <= x <= trip.end:
            return x
    return None


def prefix_time(stem: str, trip: Trip) -> Optional[dt.datetime]:
    """App 檔名 12-7_101341_粗勇_IMG_7140 → 旅程當地 12/7 10:13:41（年份取旅程的年份）。"""
    m = PREFIX_RE.match(stem)
    if not m:
        return None
    mo, d, hms = int(m.group(1)), int(m.group(2)), m.group(3)
    for year in sorted({trip.start.year, trip.end.year}):
        try:
            t = dt.datetime(year, mo, d, int(hms[:2]), int(hms[2:4]), int(hms[4:]), tzinfo=trip.tz)
        except ValueError:
            continue
        if trip.start <= t.date() <= trip.end:
            return t
    return None


def hint_date(path: Path, inbox: Optional[Path]) -> Optional[tuple[int, int, str]]:
    """沒有拍攝時間時，從檔名（12-8_粗勇_…）或來源資料夾（雲端/Day4 12-08 …）取日期。回傳（月, 日, 說明）。"""
    m = SHORT_PREFIX_RE.match(path.stem)
    if m:
        return int(m.group(1)), int(m.group(2)), f"檔名 {m.group(1)}-{m.group(2)} "
    parts = path.parent.relative_to(inbox).parts if inbox and path.parent != inbox and inbox in path.parents else path.parent.parts
    for part in reversed(parts):
        m = DAY_DATE_RE.match(part)
        if m:
            return int(m.group(1)), int(m.group(2)), f"來源資料夾「{part}」"
    return None


def core_name(stem: str) -> str:
    """去掉前綴與 _edit：12-8_粗勇_IMG_4810_edit → IMG_4810"""
    m = PREFIX_RE.match(stem) or SHORT_PREFIX_RE.match(stem)
    if m:
        stem = m.group(m.lastindex)
    return re.sub(r"(_edit|_keep)+$", "", stem)


def guess_time_of_day(core: str, day: dt.date, known: dict, tz) -> tuple[Optional[dt.datetime], str]:
    """同一天已知時間的照片：同名原檔 → 直接用；否則依 IMG 編號前後兩張內插。"""
    if core in known and known[core].date() == day:
        return known[core], f"用同名原檔 {core} 的時間"
    m = IMG_NUM_RE.match(core)
    if not m:
        return None, ""
    n = int(m.group(1))
    same = []
    for k, t in known.items():
        mk = IMG_NUM_RE.match(k)
        if mk and t.date() == day and k[:3].upper() == core[:3].upper():
            same.append((int(mk.group(1)), t))
    if not same:
        return None, ""
    lo = max((x for x in same if x[0] < n), default=None, key=lambda x: x[0])
    hi = min((x for x in same if x[0] > n), default=None, key=lambda x: x[0])
    if lo and hi and hi[0] != lo[0] and lo[1] <= hi[1]:
        t = lo[1] + (hi[1] - lo[1]) * ((n - lo[0]) / (hi[0] - lo[0]))
        return t.replace(microsecond=0), f"依 IMG 編號推估（介於 {lo[0]} 和 {hi[0]} 之間）"
    near = lo or hi
    return near[1], f"依最接近的 IMG_{near[0]} 推估"


def place(info: MediaInfo, path: Path, mtime: float, cams, trips, inbox: Optional[Path] = None,
          known: Optional[dict] = None) -> tuple[Optional[Placement], str, list]:
    """回傳（落點或 None, 時間來源, 說明）。
    沒有 EXIF 時的順序：App 檔名時間 → 檔名／來源資料夾的日期（時間用同名原檔或 IMG 編號推估）→ 檔案時間。"""
    known = known if known is not None else {}
    hd = hint_date(path, inbox) if not (info.aware or info.naive) else None
    cam = find_camera(cams, info.make, info.model)
    for trip in trips:
        notes = []
        if info.aware:
            local = info.aware.astimezone(trip.tz)
            source = info.source
        elif info.naive:
            own = next((z for m, z in trip.camera_clock.items() if m.lower() in (info.model or "").lower()), "")
            clock = ZoneInfo(own) if own else ZoneInfo(cam.clock_tz) if cam and cam.clock_tz else trip.tz
            if own:
                notes.append(f"{info.model} 時鐘＝{own}，已換算")
            local = info.naive.replace(tzinfo=clock).astimezone(trip.tz)
            source = info.source
            if cam and cam.clock_tz and not own:
                notes.append(f"{cam.label or cam.model} 時鐘＝{cam.clock_tz}，已換算")
        elif (pt := prefix_time(path.stem, trip)) is not None:
            # App 上傳的檔名已含當地拍攝時間（App 已處理過單眼 +1 小時），比雲端下載後的檔案時間可靠
            local, source = pt, "App 檔名裡的時間（沒有 EXIF）"
        elif hd and (d := _date_in_trip(hd[0], hd[1], trip)) is not None:
            t, how = guess_time_of_day(core_name(path.stem), d, known.get(trip.id, {}), trip.tz)
            if t is None:
                t, how = dt.datetime(d.year, d.month, d.day, 12, 0, 0, tzinfo=trip.tz), "時間不明，暫用 12:00"
            local = t
            source = f"⚠ 依{hd[2]}的日期（沒有 EXIF，請確認）"
            notes.append(how)
        else:
            local = dt.datetime.fromtimestamp(mtime, tz=dt.timezone.utc).astimezone(trip.tz)
            source = "⚠ 檔案時間（沒有 EXIF，請確認）"
            for r in trip.file_time_rules:
                if re.search(r.get("filename_regex", "(?!)"), path.name):
                    local += dt.timedelta(minutes=int(r.get("shift_minutes", 0)))
                    notes.append(f"套用規則：{r.get('note', r['filename_regex'])}（{int(r.get('shift_minutes', 0)):+d} 分）")
                    break
        if cam and cam.shift_minutes:
            local += dt.timedelta(minutes=cam.shift_minutes)
            notes.append(f"{cam.label} 時間修正 {cam.shift_minutes:+d} 分")
        if trip.start <= local.date() <= trip.end:
            return Placement(trip, local, trip.day_folder(local.date()), notes), source, notes
    # 沒有旅程：用台灣時間顯示在報告
    if info.aware:
        shown, source = info.aware, info.source
    elif info.naive:
        shown, source = info.naive, info.source
    else:
        shown, source = dt.datetime.fromtimestamp(mtime), "⚠ 檔案時間（沒有 EXIF，請確認）"
    return None, f"{source}；時間 {shown:%Y-%m-%d %H:%M:%S}", []


# ───────────────────────── 檔名、雜湊 ─────────────────────────

def sha256(path: Path, bufsize=1024 * 1024) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            b = f.read(bufsize)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def clean(s: str) -> str:
    s = BAD_CHARS.sub("", s).strip()
    return s.replace("_", "-") if s else s


def source_label(path: Path, inbox: Path, info: MediaInfo, cams) -> tuple[str, str]:
    """回傳（來源, 原名不含副檔名）。
    來源優先順序：檔名裡已有的上傳者 → 收件夾裡的子資料夾名稱（略過 DayN 資料夾）→ 相機型號。"""
    stem = path.stem
    m = PREFIX_RE.match(stem)
    if m:
        return clean(m.group(4)), m.group(5)
    m = SHORT_PREFIX_RE.match(stem)
    if m:
        return clean(m.group(3)), m.group(4)
    rel = path.parent.relative_to(inbox).parts if path.parent != inbox else ()
    for part in reversed(rel):
        if not DAY_FOLDER_RE.match(part) and not TRIP_FOLDER_RE.match(part) and not SKIP_DIR_RE.match(part):
            return clean(part) or "未知", stem
    cam = find_camera(cams, info.make, info.model)
    if cam and cam.label:
        return clean(cam.label), stem
    if info.model:
        return clean(info.model.split()[0] if info.make.lower().startswith("apple") else info.model), stem
    return "未知", stem


def new_name(local: dt.datetime, src: str, stem: str, ext: str) -> str:
    ext = ".jpg" if ext.lower() == ".jpeg" else ext.lower()
    return f"{local.month}-{local.day}_{local:%H%M%S}_{src}_{BAD_CHARS.sub('', stem)}{ext}"


class DestIndex:
    """目的資料夾的檔案索引：先比大小，大小相同才算雜湊（有快取，夜間排程不用每次全部重算）。"""

    def __init__(self, cache_file: Path):
        self.cache_file = cache_file
        self.by_size: dict[int, list[Path]] = {}
        self.hash_cache: dict[str, list] = {}
        if cache_file.exists():
            try:
                self.hash_cache = json.loads(cache_file.read_text(encoding="utf-8"))
            except Exception:
                self.hash_cache = {}

    def scan(self, folders):
        for root in folders:
            if not root.exists():
                continue
            for dirpath, dirnames, filenames in os.walk(root):
                dirnames[:] = [d for d in dirnames if not SKIP_DIR_RE.match(d)]
                for fn in filenames:
                    p = Path(dirpath) / fn
                    if p.suffix.lower() in MEDIA_EXT and not fn.startswith("."):
                        self.add(p)

    def add(self, p: Path):
        try:
            self.by_size.setdefault(p.stat().st_size, []).append(p)
        except FileNotFoundError:
            pass

    def hash_of(self, p: Path) -> str:
        st = p.stat()
        key = str(p)
        c = self.hash_cache.get(key)
        if c and c[0] == st.st_size and c[1] == st.st_mtime_ns:
            return c[2]
        h = sha256(p)
        self.hash_cache[key] = [st.st_size, st.st_mtime_ns, h]
        return h

    def find_same(self, size: int, h: str) -> Optional[Path]:
        for p in self.by_size.get(size, []):
            try:
                if self.hash_of(p) == h:
                    return p
            except FileNotFoundError:
                continue
        return None

    def save(self):
        alive = {k: v for k, v in self.hash_cache.items() if Path(k).exists()}
        tmp = self.cache_file.with_suffix(".tmp")
        tmp.write_text(json.dumps(alive, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.cache_file)


class FpIndex:
    """畫面指紋（16×16 dHash，256 位元）＋長寬比。用來認出「沒有拍攝時間、但其實是已整理照片的副本」：
    從 App 下載的修圖版、縮小版、重新存檔過的。實測同一張（含修圖、縮到 3000px）差 0～1，
    連拍裡幾乎一樣的兩張也差 68，所以門檻 24 很安全。"""

    def __init__(self, cache_file: Path):
        self.cache_file = cache_file
        self.entries: list[tuple[str, int, float]] = []
        self.last = None
        try:
            self.cache = json.loads(cache_file.read_text(encoding="utf-8"))
        except Exception:
            self.cache = {}

    @staticmethod
    def fingerprint(path: Path) -> tuple[int, float]:
        from PIL import ImageOps
        with Image.open(path) as im:
            if im.format == "JPEG":
                im.draft("L", (256, 256))
            im = ImageOps.exif_transpose(im).convert("L")
            asp = im.size[0] / im.size[1]
            px = list(im.resize((17, 16), Image.BILINEAR).tobytes())
        bits = 0
        for r in range(16):
            row = px[r * 17:(r + 1) * 17]
            for c in range(16):
                bits = (bits << 1) | (1 if row[c + 1] > row[c] else 0)
        return bits, asp

    def scan(self, folders):
        for root in folders:
            if not root.exists():
                continue
            for dirpath, dirnames, filenames in os.walk(root):
                dirnames[:] = [d for d in dirnames if not SKIP_DIR_RE.match(d)]
                for fn in filenames:
                    p = Path(dirpath) / fn
                    if p.suffix.lower() in IMAGE_EXT and not fn.startswith("."):
                        try:
                            st = p.stat()
                            c = self.cache.get(str(p))
                            if c and c[0] == st.st_size and c[1] == st.st_mtime_ns:
                                h, a = int(c[2], 16), c[3]
                            else:
                                h, a = self.fingerprint(p)
                                self.cache[str(p)] = [st.st_size, st.st_mtime_ns, format(h, "x"), a]
                            self.entries.append((fn, h, a))
                        except Exception as e:
                            log.debug("指紋失敗 %s：%s", p, e)

    def add(self, path: Path, label: str):
        h, a = self.fingerprint(path)
        self.entries.append((label, h, a))

    def match(self, path: Path, max_dist: int = 24):
        h, a = self.fingerprint(path)
        self.last = (h, a)
        best = None
        for label, h2, a2 in self.entries:
            if abs(a - a2) > 0.02 * max(a, a2):
                continue
            d = bin(h ^ h2).count("1")
            if d <= max_dist and (best is None or d < best[1]):
                best = (label, d)
        return best

    def add_last(self, label: str):
        if self.last:
            self.entries.append((label, *self.last))

    def save(self):
        alive = {k: v for k, v in self.cache.items() if Path(k).exists()}
        tmp = self.cache_file.with_suffix(".tmp")
        tmp.write_text(json.dumps(alive, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.cache_file)


# ───────────────────────── 主流程 ─────────────────────────

@dataclass
class Row:
    status: str
    src: str
    dest_name: str = ""
    dest_dir: str = ""
    local: str = ""
    time_source: str = ""
    trip: str = ""
    note: str = ""


def iter_inbox(inbox: Path):
    for dirpath, dirnames, filenames in os.walk(inbox):
        dirnames[:] = sorted(d for d in dirnames if not SKIP_DIR_RE.match(d))
        for fn in sorted(filenames):
            if fn.startswith(".") or fn.startswith("SYNO"):
                continue
            yield Path(dirpath) / fn


def copy_verified(src: Path, target: Path, src_hash: str) -> None:
    """先複製成暫存檔，雜湊相同才改成正式檔名。失敗就丟例外，收件夾原檔不動。"""
    tmp = target.with_name("." + target.name + ".part")
    try:
        shutil.copyfile(src, tmp)
        shutil.copystat(src, tmp)  # 保留修改時間
        got = sha256(tmp)
        if got != src_hash:
            raise IOError(f"複製後雜湊不同（{got[:12]} ≠ {src_hash[:12]}）")
        os.replace(tmp, target)
    finally:
        if tmp.exists():
            tmp.unlink()


def unique_target(target: Path) -> Path:
    n = 2
    t = target
    while t.exists():
        t = target.with_name(f"{target.stem}_{n}{target.suffix}")
        n += 1
    return t


def run(cfg: dict, base: Path, execute: bool, limit: int = 0):
    """回傳（每個檔案的處理結果, 試跑時預計歸檔的清單 {資料夾: [(新檔名, 原路徑)]}, 所有旅程每天資料夾）。"""
    inbox = Path(cfg["inbox"])
    out_root = Path(cfg["output_root"])
    cams, trips = load_trips((base / cfg.get("trips_file", "trips.json")).resolve())
    state_dir = Path(cfg.get("state_dir", base / "state"))
    state_dir.mkdir(parents=True, exist_ok=True)
    delete_dups = bool(cfg.get("delete_duplicates_from_inbox", True))
    held = [t for t in trips if t.hold] if execute else []
    if held:
        trips = [t for t in trips if not t.hold]

    if not inbox.is_dir():
        raise SystemExit(f"找不到收件夾：{inbox}（請檢查 config.json 的 inbox）")

    index = DestIndex(state_dir / "hash_cache.json")
    index.scan([out_root / t.folder for t in trips])
    seen: dict[str, Path] = {}   # 這次執行內的雜湊 → 第一張
    planned: set[Path] = set()   # 試跑時預計會用掉的檔名
    rows: list[Row] = []
    planned_map: dict[Path, list] = {}
    known: dict[str, dict] = {}   # 旅程 id → {原名: 當地拍攝時間}，給沒有時間的照片推估用
    for t in trips:
        root = out_root / t.folder
        if root.is_dir():
            for dirpath, dirnames, filenames in os.walk(root):
                dirnames[:] = [d for d in dirnames if not SKIP_DIR_RE.match(d)]
                for fn in filenames:
                    pt = prefix_time(Path(fn).stem, t)
                    if pt and not Path(fn).stem.endswith("_edit"):
                        known.setdefault(t.id, {})[core_name(Path(fn).stem)] = pt
    # 旅程資料夾已有的：同原名、同一秒 → 同一張（手機備份帶進來一份、朋友群組下載又一份，位元組不同所以雜湊比不出來）
    twin: dict[tuple, list] = {}
    for t in trips:
        if (out_root / t.folder).is_dir():
            for q in iter_inbox(out_root / t.folder):
                pt = prefix_time(q.stem, t)
                if pt and q.suffix.lower() in MEDIA_EXT and not q.stem.endswith("_edit"):
                    twin.setdefault((t.id, core_name(q.stem), pt.replace(microsecond=0), q.suffix.lower() in VIDEO_EXT), []).append(q)

    def same_shot(a: Path, b: Path) -> bool:
        if a.suffix.lower() in VIDEO_EXT:
            return True                                  # 同原名、同一秒開始的影片
        try:
            (h1, r1), (h2, r2) = FpIndex.fingerprint(a), FpIndex.fingerprint(b)
        except Exception:
            return False
        return abs(r1 - r2) <= .02 * max(r1, r2) and bin(h1 ^ h2).count("1") <= 24
    count = 0
    outside: dict[str, int] = {}
    fresh: dict[str, int] = {}
    for t in held:
        rows.append(Row("等確認", "、".join(t.sources) or t.folder, trip=t.name, note="這趟設定成只能試跑，照片沒有動。看過試跑報告、確認後才會執行"))

    def handle(path: Path, rel: str, st, info: MediaInfo, root: Path = inbox, only: Optional[Trip] = None) -> None:
        plc, tsrc, notes = place(info, path, st.st_mtime, cams, [only] if only else [t for t in trips if not t.away], root, known)
        if plc is None and only:      # 這趟以外的照片：留在原地，不列進報告（可能很多）
            outside[only.id] = outside.get(only.id, 0) + 1
            return
        if plc is None:
            rows.append(Row("未歸檔-不屬於任何旅程", rel, time_source=tsrc, note="留在收件夾"))
            return
        h = sha256(path)
        src, stem = source_label(path, root, info, cams)
        if src == "未知" and only and only.default_source and IMG_NUM_RE.match(stem):
            src = clean(only.default_source)
        core = core_name(stem)
        if not tsrc.startswith("⚠"):
            known.setdefault(plc.trip.id, {})[core] = plc.local
        elif any(n.startswith("用同名原檔") for n in notes) and not stem.endswith("_edit"):
            stem += "_edit"   # 沒有 EXIF、但有同名原檔＝修圖／下載過的版本
            notes.append("命名為修圖版 _edit")
        dest_dir = out_root / plc.trip.folder / plc.day_folder
        name = new_name(plc.local, src, stem, path.suffix)
        base_row = dict(src=rel, local=f"{plc.local:%Y-%m-%d %H:%M:%S}", time_source=tsrc,
                        trip=plc.trip.name, dest_dir=str(dest_dir.relative_to(out_root)))

        dup = index.find_same(st.st_size, h)
        if dup is None and h in seen:
            dup = seen[h]
        if dup is not None:
            note = f"跟 {dup.name} 完全相同"
            if execute and delete_dups and dup.exists() and sha256(dup) == h:
                path.unlink()
                note += "，已刪除收件夾這份"
            elif not execute:
                note += ("，執行時會刪除收件夾這份" if delete_dups else "，執行時保留")
            rows.append(Row("略過-重複", dest_name=dup.name, note=note, **base_row))
            return

        if root == inbox and not tsrc.startswith("⚠") and not stem.endswith("_edit"):
            old = next((q for q in twin.get((plc.trip.id, re.sub(r"\(\d+\)$", "", core), plc.local.replace(microsecond=0), path.suffix.lower() in VIDEO_EXT), ()) if q.exists() and same_shot(path, q)), None)
            if old is not None:
                note = f"跟 {old.name} 是同一張（同原名、同一秒）"
                if execute and delete_dups:
                    import cull
                    cull.to_trash(path, state_dir)
                    note += "，收件夾這份移到待刪照片，30 天後刪除"
                rows.append(Row("略過-重複", dest_name=old.name, note=note, **base_row))
                return

        target = dest_dir / name
        if target.exists() or target in planned:
            if target.exists() and index.hash_of(target) == h:
                pass  # 不會發生（上面已用雜湊找到），保險
            target = unique_target(target)
            while target in planned:
                target = target.with_name(target.stem + "_b" + target.suffix)
            notes.append("檔名已存在且內容不同，加編號")

        if execute:
            dest_dir.mkdir(parents=True, exist_ok=True)
            copy_verified(path, target, h)
            path.unlink()
            index.add(target)
            index.hash_cache[str(target)] = [target.stat().st_size, target.stat().st_mtime_ns, h]
            status = "成功"
        else:
            planned.add(target)
            planned_map.setdefault(dest_dir, []).append((target.name, path))
            status = "試跑-會歸檔"
        seen[h] = target
        rows.append(Row(status, dest_name=target.name, note="；".join(notes), **base_row))

    deferred = []   # 沒有任何拍攝時間的照片：先跟已有的照片比對畫面
    work = [(p, inbox, None) for p in iter_inbox(inbox)]
    for t in trips:
        for s in t.sources:
            root = out_root / s
            if not root.is_dir():
                rows.append(Row("錯誤", s, trip=t.name, note="找不到這個來源資料夾，請檢查 trips.json 的 sources"))
                continue
            work += [(p, root, t) for p in iter_inbox(root)]
    for path, root, only in work:
        rel = str(path.relative_to(inbox)) if only is None else str(path.relative_to(out_root))
        ext = path.suffix.lower()
        if ext not in MEDIA_EXT:
            if only:
                continue
            rows.append(Row("略過-不支援", rel, note=f"不是照片／影片（{ext or '無副檔名'}），留在收件夾"))
            continue
        if limit and count >= limit:
            rows.append(Row("略過-本次上限", rel, note=f"--limit {limit}"))
            continue
        count += 1
        try:
            st = path.stat()
            if only and time.time() - st.st_ctime < int(cfg.get("min_age_sec", 600)):   # 可能還在上傳，下次再收
                fresh[only.id] = fresh.get(only.id, 0) + 1
                continue
            info = read_media_info(path)
            if not (info.aware or info.naive) and ext in IMAGE_EXT and not PREFIX_RE.match(path.stem) and not only:
                deferred.append((path, rel, st, info, root, only))
                continue
            handle(path, rel, st, info, root, only)
        except Exception as e:
            log.exception("處理失敗：%s", rel)
            rows.append(Row("錯誤", rel, note=f"{type(e).__name__}: {e}（原檔保留在收件夾）"))

    if deferred:
        fpi = FpIndex(state_dir / "fp_cache.json")
        fpi.scan([out_root / t.folder for t in trips])
        for d, items in planned_map.items():
            for name, src_path in items:
                fpi.add(src_path, label=name)
        for path, rel, st, info, root, only in deferred:
            try:
                hit = fpi.match(path, max_dist=int(cfg.get("visual_match_max", 24)))
                if hit:
                    other, dist = hit
                    note = f"畫面跟 {other} 相同（差異 {dist}/256），是下載或修圖過的副本，保留已整理的那張"
                    if execute and delete_dups:
                        import cull
                        cull.to_trash(path, state_dir)
                        note += "，收件夾這份移到待刪照片，30 天後刪除"
                    elif not execute:
                        note += "，執行時會刪除收件夾這份" if delete_dups else "，執行時保留"
                    rows.append(Row("略過-重複", rel, dest_name=other, time_source="沒有拍攝時間，用畫面比對", note=note))
                    continue
                fpi.add_last(path.name)   # 收件夾裡互相重複的也只留第一張
                handle(path, rel, st, info, root, only)
            except Exception as e:
                log.exception("處理失敗：%s", rel)
                rows.append(Row("錯誤", rel, note=f"{type(e).__name__}: {e}（原檔保留在收件夾）"))
        if execute:
            fpi.save()

    for t in trips:
        if fresh.get(t.id):
            rows.append(Row("剛上傳", "、".join(t.sources), trip=t.name, note=f"{fresh[t.id]} 個檔案才剛傳上來，可能還沒傳完，下次再整理"))
        if outside.get(t.id):
            rows.append(Row("不在這趟日期內", "、".join(t.sources), trip=t.name, note=f"{outside[t.id]} 個檔案不是 {t.start:%m/%d}～{t.end:%m/%d} 拍的，留在原地沒有動"))
    if execute:
        index.save()
    day_folders = []
    for t in trips:
        root = out_root / t.folder
        if root.is_dir():
            day_folders += [d for d in root.iterdir() if d.is_dir() and not SKIP_DIR_RE.match(d.name)]
    return rows, planned_map, day_folders


def write_reports(rows: list[Row], log_dir: Path, stamp: str, execute: bool, cull_rows=None) -> tuple[Path, Path]:
    cull_rows = cull_rows or []
    log_dir.mkdir(parents=True, exist_ok=True)
    mode = "執行" if execute else "試跑"
    csv_path = log_dir / f"報告_{stamp}_{mode}.csv"
    with open(csv_path, "w", newline="", encoding="utf-8-sig") as f:  # utf-8-sig：Excel 開中文不亂碼
        w = csv.writer(f)
        w.writerow(["狀態", "收件夾原檔", "新檔名", "目的資料夾", "拍攝時間（當地）", "時間來源", "旅程", "說明"])
        for r in rows:
            w.writerow([r.status, r.src, r.dest_name, r.dest_dir, r.local, r.time_source, r.trip, r.note])

    from collections import Counter
    c = Counter(r.status for r in rows)
    lines = [f"旅行照片整理報告（{mode}）  {stamp}  程式 v{VERSION}", ""]
    if not execute:
        lines += ["※ 這是試跑，檔案都沒有動。確認沒問題後，用「執行」模式再跑一次。", ""]
    lines.append("統計：" + "、".join(f"{k} {v}" for k, v in sorted(c.items())) if c else "收件夾是空的。")
    for r in rows:
        if r.status in ("等確認", "不在這趟日期內", "剛上傳"):
            lines.append(f"・{r.trip}（{r.src}）：{r.note}")
    per: dict[str, list] = {}
    for r in rows:
        if r.status in ("成功", "試跑-會歸檔"):
            per.setdefault(r.dest_dir, []).append(r.local)
    if per:
        lines += ["", "■ 每天張數（拍攝時間是旅程當地時間）"]
        lines += [f"  {d}：{len(x)} 個，{min(x)[5:16]}～{max(x)[5:16]}" for d, x in sorted(per.items(), key=lambda q: min(q[1]))]
    warn = [r for r in rows if r.status in ("成功", "試跑-會歸檔") and r.time_source.startswith("⚠")]
    if warn:
        lines += ["", f"■ ⚠ 時間待確認清單：{len(warn)} 張（沒有 EXIF，日期或時間是推估的，請看一下有沒有放錯天）"]
        by_day: dict[str, list] = {}
        for r in warn:
            by_day.setdefault(r.dest_dir, []).append(r)
        for day in sorted(by_day):
            lines.append(f"  【{day}】{len(by_day[day])} 張")
            for r in sorted(by_day[day], key=lambda r: r.dest_name):
                how = r.time_source.replace("⚠ ", "").replace("（沒有 EXIF，請確認）", "")
                lines.append(f"    {r.dest_name}  ← {Path(r.src).name}；{how}" + (f"；{r.note}" if r.note else ""))
    groups = [
        ("成功／會歸檔", ("成功", "試跑-會歸檔")),
        ("略過（重複）", ("略過-重複",)),
        ("不屬於任何旅程（留在收件夾）", ("未歸檔-不屬於任何旅程",)),
        ("略過（不支援的檔案）", ("略過-不支援", "略過-本次上限")),
        ("錯誤（原檔保留）", ("錯誤",)),
    ]
    for title, sts in groups:
        rs = [r for r in rows if r.status in sts]
        if not rs:
            continue
        lines += ["", f"■ {title}：{len(rs)}"]
        for r in rs:
            if r.status in ("成功", "試跑-會歸檔"):
                warn = " ⚠時間待確認" if r.time_source.startswith("⚠") else ""
                lines.append(f"  {r.src}  →  {r.dest_dir}/{r.dest_name}{warn}" + (f"  （{r.note}）" if r.note else ""))
            else:
                extra = r.time_source if r.status.startswith("未歸檔") else r.note
                lines.append(f"  {r.src}  {extra}")
    if cull_rows:
        cc = Counter(r["status"] for r in cull_rows)
        lines += ["", "━━ 連拍篩選 ━━", "統計：" + "、".join(f"{k} {v}" for k, v in sorted(cc.items()))]
        if not execute:
            lines.append("（試跑：還沒刪任何照片）")
        for title, sts in (("刪除", ("連拍-會刪除", "連拍-已刪除")), ("保留", ("連拍-保留",)),
                           ("單張建議檢查（不會刪）", ("單張-建議檢查",))):
            rs = [r for r in cull_rows if r["status"] in sts]
            if not rs:
                continue
            lines += ["", f"■ {title}：{len(rs)}"]
            for r in sorted(rs, key=lambda r: (r["folder"], r["group"], r["file"])):
                grp = f"［{r['size']} 張一組］" if r["size"] > 1 else ""
                lines.append(f"  {r['folder']}/{r['file']} {grp} {r['why']}")
        cpath = log_dir / f"連拍_{stamp}_{mode}.csv"
        with open(cpath, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f)
            w.writerow(["狀態", "資料夾", "檔名", "同組第一張", "組內張數", "原因", "細節"])
            for r in cull_rows:
                w.writerow([r["status"], r["folder"], r["file"], r["group"], r["size"], r["why"], r["detail"]])
    lines += ["", f"詳細表格：{csv_path.name}"]
    txt = "\n".join(lines) + "\n"
    txt_path = log_dir / f"報告_{stamp}_{mode}.txt"
    txt_path.write_text(txt, encoding="utf-8")
    (log_dir / "最新報告.txt").write_text(txt, encoding="utf-8")
    return txt_path, csv_path


def check(cfg: dict, base: Path) -> int:
    """檢查路徑：部署時用來確認收件夾在哪。"""
    ok = True
    print(f"photo-sorter v{VERSION}  HEIC 支援：{'有' if HEIF_OK else '沒有（裝 pillow-heif）'}")
    try:
        import onnxruntime, cv2  # noqa
        print(f"連拍篩選：{'開啟' if cfg.get('cull', {'enabled': True}).get('enabled') else '關閉'}（onnxruntime {onnxruntime.__version__}）")
    except ImportError:
        print("連拍篩選：缺少 onnxruntime／opencv")
    for key in ("inbox", "output_root"):
        p = Path(cfg[key])
        exists = p.is_dir()
        ok &= exists
        print(f"{key:12s} {p}  {'✅ 存在' if exists else '❌ 找不到'}")
        if not exists and p.parent.is_dir():
            print("   上一層有這些資料夾：", "、".join(sorted(x.name for x in p.parent.iterdir() if x.is_dir() and not SKIP_DIR_RE.match(x.name))))
    try:
        cams, trips = load_trips((base / cfg.get("trips_file", "trips.json")).resolve())
        for t in trips:
            print(f"旅程 {t.name}：{t.start}～{t.end}（{t.tz.key}）→ {Path(cfg['output_root']) / t.folder}，{len(t.days)} 天" + ("（只能試跑）" if t.hold else ""))
            for s in t.sources:
                d = Path(cfg["output_root"]) / s
                print(f"  來源 {d}  {'✅ ' + str(len(list(iter_inbox(d)))) + ' 個檔案' if d.is_dir() else '❌ 找不到'}")
    except Exception as e:
        ok = False
        print("❌ trips.json 讀取失敗：", e)
    inbox = Path(cfg["inbox"])
    if inbox.is_dir():
        files = list(iter_inbox(inbox))
        print(f"收件夾裡目前有 {len(files)} 個檔案")
    return 0 if ok else 1


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="旅行照片整理（預設試跑，不動檔案）")
    ap.add_argument("--config", default=str(Path(__file__).with_name("config.json")))
    ap.add_argument("--execute", action="store_true", help="真的複製、驗證、刪除收件夾原檔")
    ap.add_argument("--check", action="store_true", help="只檢查路徑與設定")
    ap.add_argument("--limit", type=int, default=0, help="這次最多處理幾個檔案（0＝不限）")
    ap.add_argument("--no-cull", action="store_true", help="這次不做連拍篩選")
    ap.add_argument("--no-enhance", action="store_true", help="這次不修圖")
    ap.add_argument("--no-display", action="store_true", help="這次不做展示版")
    ap.add_argument("--clock", action="store_true",
                    help="只做相機時鐘檢查（用同場景的手機照片比對已歸檔的單眼照片）；加 --execute 才改檔名")
    args = ap.parse_args(argv)
    execute = args.execute or os.environ.get("SORTER_MODE", "").lower() == "execute"

    cfg_path = Path(args.config).resolve()
    base = cfg_path.parent
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    if args.check:
        return check(cfg, base)

    log_dir = Path(cfg.get("log_dir", base / "logs"))
    log_dir.mkdir(parents=True, exist_ok=True)
    stamp = dt.datetime.now().strftime("%Y%m%d_%H%M%S")
    mode = "執行" if execute else "試跑"
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                        handlers=[logging.FileHandler(log_dir / f"紀錄_{stamp}_{mode}.log", encoding="utf-8"),
                                  logging.StreamHandler(sys.stdout)])

    state_dir = Path(cfg.get("state_dir", base / "state"))
    state_dir.mkdir(parents=True, exist_ok=True)
    lock = open(state_dir / "run.lock", "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        log.error("上一次的整理還在跑，這次跳過。")
        return 2

    if args.clock:
        import clock_check
        log.info("相機時鐘檢查（%s）v%s", mode, VERSION)
        crow = clock_check.run_clock_check(cfg, base, sys.modules[__name__], execute, log)
        text = f"相機時鐘檢查（{mode}）{stamp}\n" + ("" if execute else "這是試跑，沒有改任何檔名。確認沒問題後執行「Photo clock fix」。\n") \
            + clock_check.format_report(crow)
        out = log_dir / f"時鐘檢查_{stamp}_{mode}.txt"
        out.write_text(text, encoding="utf-8")
        (log_dir / "時鐘檢查_最新.txt").write_text(text, encoding="utf-8")
        with open(log_dir / f"時鐘檢查_{stamp}_{mode}.csv", "w", newline="", encoding="utf-8-sig") as f:
            w = csv.DictWriter(f, fieldnames=["status", "trip", "folder", "file", "kind", "now", "shift", "new", "new_file", "how"],
                               extrasaction="ignore")
            w.writeheader()
            w.writerows(crow)
        print(text)
        return 0

    log.info("開始（%s）v%s  收件夾=%s", mode, VERSION, cfg["inbox"])
    rows, planned_map, day_folders = run(cfg, base, execute, args.limit)
    cull_rows = []
    cull_cfg = cfg.get("cull", {"enabled": True})  # 舊的 config.json 沒有這段＝預設開啟
    if cull_cfg.get("enabled") and not args.no_cull:
        try:
            import cull
            log.info("連拍篩選：%d 個每天資料夾", len(day_folders))
            cull_rows = cull.run_cull(day_folders, cull_cfg, state_dir, Path(cfg.get("model_dir", base / "models")),
                                      execute, log, planned=None if execute else planned_map)
            for r in cull_rows:
                log.info("%s | %s/%s | %s | %s", r["status"], r["folder"], r["file"], r["why"], r["detail"])
        except Exception:
            log.exception("連拍篩選失敗（照片歸檔不受影響）")
    enh_cfg = cfg.get("enhance", {"enabled": True})   # 舊的 config.json 沒有這段＝預設開啟（使用者 12/21 確認修圖方向）
    if enh_cfg.get("enabled") and not args.no_enhance:
        try:
            import enhance
            tfile, mdir = (base / cfg.get("trips_file", "trips.json")).resolve(), Path(cfg.get("model_dir", base / "models"))
            if execute:
                erows = enhance.run_isolated(day_folders, enh_cfg, state_dir, mdir, log, tfile)
            else:
                erows = enhance.run_enhance(day_folders, enh_cfg, state_dir, mdir, False, log, sys.modules[__name__], trips=load_trips(tfile)[1])
            etext = enhance.format_report(erows)
            (log_dir / "修圖_最新.txt").write_text(f"修圖（{mode}）{stamp}\n" + etext, encoding="utf-8")
            log.info(etext.splitlines()[0])
        except Exception:
            log.exception("修圖失敗（照片歸檔不受影響）")
    if cfg.get("display", {"enabled": True}).get("enabled", True) and not args.no_display:
        try:
            import display
            dres = display.run_display(cfg, base, sys.modules[__name__], execute, log)
            (log_dir / "展示版_最新.txt").write_text(f"{stamp}\n" + display.format_report(dres, execute), encoding="utf-8")
        except Exception:
            log.exception("展示版失敗（照片歸檔不受影響）")
    for r in rows:
        log.info("%s | %s → %s/%s | %s | %s | %s", r.status, r.src, r.dest_dir, r.dest_name, r.local, r.time_source, r.note)
    txt, csvp = write_reports(rows, log_dir, stamp, execute, cull_rows)
    print(txt.read_text(encoding="utf-8"))
    log.info("完成。報告：%s", txt)
    return 1 if any(r.status == "錯誤" for r in rows) else 0


if __name__ == "__main__":
    sys.exit(main())
