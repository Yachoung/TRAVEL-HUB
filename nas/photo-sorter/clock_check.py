# -*- coding: utf-8 -*-
"""
相機時鐘檢查（photo-sorter v2.4）

問題：單眼（X-T5）的時鐘有時是台灣時間、有時已改成日本時間，EXIF 的時區標記也不一定對；
App 上傳的檔名有些加了 +1 小時、有些沒加。只看 EXIF 或檔名都會錯。

做法：用「同一個場景、同一段時間」的手機照片當基準（iPhone 的 EXIF 有正確時區）。
  1. 畫面比對：相機照片和前後 2.5 小時內的手機照片，用 SIFT 特徵點＋RANSAC 算「同一個場景的點數」。
     京阪 12/11 實測：同場景 22～190 點、不同場景 7～14 點 → 門檻預設 25。
     兩張同場景照片的時間差，接近 0 分＝時間正確；接近 +60＝相機照片少了 1 小時；接近 −60＝多了 1 小時。
  2. 編號相鄰：沒有 EXIF 的相機照片（App 壓縮過），跟編號相鄰（±5）、有 EXIF 的相機照片比時間。
  3. 分組投票：同一類（有 EXIF／沒有 EXIF）、時間連續（間隔 ≤ 45 分）的相機照片一組，組內多數決。
     沒有任何證據的組：整趟旅程其他組意見一致才套用（報告標「推估」），否則不動、列「無法判斷」。

只處理旅程資料夾（已歸檔的照片），不碰收件夾。預設只產生報告；--execute 才改檔名
（同名 _edit 修圖版一起改；日期跨天時搬到正確的每天資料夾）。改過的紀錄在 state/clock_fixes.json。
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

import numpy as np

DEFAULTS = {
    "min_inliers": 25,        # 同場景門檻（SIFT＋RANSAC 內點數）
    "window_min": 150,        # 找手機照片的時間範圍（前後幾分）
    "max_refs": 40,           # 每張相機照片最多比對幾張手機照片
    "tolerance_min": 20,      # 時間差離 0／±60 多少分以內才算數
    "group_gap_min": 45,      # 相機照片間隔多久算另一組
    "neighbor_num": 2,        # 編號緊鄰的範圍
    "neighbor_tolerance_min": 10,  # 編號緊鄰的兩張應該幾乎同時拍：時間差離 0／±60 超過 10 分就不算數（12/9 實測 +76 分被誤算成 +60）
    "analyze_px": 640,
    "same_photo_inliers": 600,
    "strong_inliers": 40,       # 清楚的同場景：可以直接拿那張手機照片的時間  # 點數太多＝同一張照片的副本（修圖版、下載版），不能當證據
    "camera_aspect": 1.5,     # 沒有 EXIF 時，長寬比 3:2 推測是單眼
}
IMG_EXT = {".jpg", ".jpeg", ".heic", ".heif", ".png"}
NUM_RE = re.compile(r"(?:IMG|DSCF|DSC)_?(\d{3,6})", re.I)


@dataclass
class Photo:
    path: Path
    local: dt.datetime          # 目前檔名代表的當地時間
    kind: str                   # "cam"（要檢查的相機）或 "ref"（基準手機）
    has_exif: bool
    num: Optional[int]
    src: str
    core: str
    guessed_cam: bool = False
    votes: list = field(default_factory=list)   # [(shift 分, 說明)]
    shift: Optional[int] = None
    how: str = ""
    group: int = -1


def _num(core: str) -> Optional[int]:
    m = NUM_RE.search(core)
    return int(m.group(1)) if m else None


DUP_SUFFIX_RE = re.compile(r"\s*\(\d+\)$")


def find_dupes(trip, out_root: Path, ps, cfg, log) -> list[tuple[Path, Path, int]]:
    """同一張照片在旅程資料夾裡有兩份（App 壓縮副本＋Cloud Sync 原檔、檔名多了「(1)」）→ 回傳 [(刪, 留, 差異)]。
    同原名（去掉 (1)、_edit）、同是原檔或同是修圖版、畫面指紋差 ≤ visual_match_max（預設 24）才算。
    留哪一份：有拍攝時間（EXIF）＞像素多＞檔名沒有 (1)。"""
    root = out_root / trip.folder
    groups: dict[tuple, list[Path]] = {}
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if not ps.SKIP_DIR_RE.match(d)]
        for fn in filenames:
            p = Path(dirpath) / fn
            if p.suffix.lower() not in IMG_EXT or not ps.PREFIX_RE.match(p.stem):
                continue
            m = ps.PREFIX_RE.match(p.stem)
            base = DUP_SUFFIX_RE.sub("", m.group(5))
            is_edit = base.endswith("_edit")
            base = re.sub(r"(_edit|_keep)+$", "", base)
            groups.setdefault((base, is_edit), []).append(p)
    out = []
    limit = cfg.get("visual_match_max", 24)
    for (base, _), paths in groups.items():
        if len(paths) < 2:
            continue
        info = {}
        for p in paths:
            try:
                fp, asp = ps.FpIndex.fingerprint(p)
                mi = ps.read_media_info(p)
                from PIL import Image
                with Image.open(p) as im:
                    px = im.size[0] * im.size[1]
                info[p] = (fp, asp, bool(mi.aware or mi.naive), px, bool(DUP_SUFFIX_RE.search(p.stem)))
            except Exception as e:
                log.debug("重複檢查讀不到 %s：%s", p, e)
        rank = sorted(info, key=lambda p: (not info[p][2], -info[p][3], info[p][4], p.name))
        kept: list[Path] = []
        for p in rank:
            fp, asp = info[p][0], info[p][1]
            twin = next((k for k in kept if abs(info[k][1] - asp) / asp <= 0.02
                         and bin(info[k][0] ^ fp).count("1") <= limit), None)
            if twin is None:
                kept.append(p)
            else:
                out.append((p, twin, bin(info[twin][0] ^ fp).count("1")))
    return out


def collect(trip, out_root: Path, cams, ps, cfg, skip: frozenset = frozenset()) -> list[Photo]:
    """讀旅程資料夾裡的照片，分成相機（要檢查）和基準（有時區的手機）。"""
    check_cams = [c for c in cams if getattr(c, "check_clock", False)]
    root = out_root / trip.folder
    photos = []
    if not root.is_dir():
        return photos
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if not ps.SKIP_DIR_RE.match(d)]
        for fn in filenames:
            p = Path(dirpath) / fn
            if p.suffix.lower() not in IMG_EXT or p in skip:
                continue
            m = ps.PREFIX_RE.match(p.stem)
            if not m or "_edit" in p.stem:
                continue   # 修圖版跟著原檔改，不單獨判斷
            local = ps.prefix_time(p.stem, trip)
            if local is None:
                continue
            info = ps.read_media_info(p)
            core = ps.core_name(p.stem)
            has_time = bool(info.aware or info.naive)
            cam = ps.find_camera(check_cams, info.make, info.model) if info.make else None
            if cam:
                kind, guessed = "cam", False
            elif info.aware and info.make:
                kind, guessed = "ref", False          # 手機：EXIF 有時區，時間可信
            elif not has_time and _looks_like_camera(p, cfg):
                kind, guessed = "cam", True           # App 壓縮過、EXIF 被清掉的單眼照片
            else:
                continue
            photos.append(Photo(p, local, kind, has_time and not guessed, _num(core), m.group(4), core, guessed))
    photos.sort(key=lambda x: x.local)
    return photos


def _looks_like_camera(p: Path, cfg) -> bool:
    try:
        from PIL import Image
        with Image.open(p) as im:
            w, h = im.size
    except Exception:
        return False
    r = max(w, h) / max(1, min(w, h))
    return abs(r - cfg["camera_aspect"]) <= 0.03


class Matcher:
    """SIFT 特徵（灰階縮到 640 px），在記憶體裡快取；配對分數存 state/clock_cache.json。"""

    def __init__(self, cache_file: Path, px: int):
        import cv2
        self.cv2 = cv2
        self.sift = cv2.SIFT_create(nfeatures=1000)
        self.bf = cv2.BFMatcher()
        self.px = px
        self.feat: dict[Path, tuple] = {}
        self.cache_file = cache_file
        try:
            self.cache = json.loads(cache_file.read_text(encoding="utf-8"))
        except Exception:
            self.cache = {}

    @staticmethod
    def _key(a: Path, b: Path) -> str:
        sa, sb = a.stat(), b.stat()
        return f"{a.name}|{sa.st_size}|{b.name}|{sb.st_size}"

    def _features(self, p: Path):
        if p not in self.feat:
            from PIL import Image, ImageOps
            with Image.open(p) as im:
                im.draft("RGB", (self.px, self.px))   # JPEG 直接用 1/2～1/8 解碼，4000 萬像素的單眼照片快很多
                im = ImageOps.exif_transpose(im).convert("L")
                im.thumbnail((self.px, self.px))
                arr = np.asarray(im)
            k, d = self.sift.detectAndCompute(arr, None)
            self.feat[p] = (np.float32([x.pt for x in k]) if k else np.zeros((0, 2), np.float32), d)
        return self.feat[p]

    def score(self, a: Path, b: Path) -> int:
        key = self._key(a, b)
        if key in self.cache:
            return self.cache[key]
        (pa, da), (pb, db) = self._features(a), self._features(b)
        s = 0
        if da is not None and db is not None and len(pa) >= 8 and len(pb) >= 8:
            good = [m for m, n in (x for x in self.bf.knnMatch(da, db, k=2) if len(x) == 2) if m.distance < 0.75 * n.distance]
            if len(good) >= 8:
                A = pa[[g.queryIdx for g in good]]
                B = pb[[g.trainIdx for g in good]]
                _, mask = self.cv2.findFundamentalMat(A, B, self.cv2.FM_RANSAC, 2.0, 0.99)
                s = int(mask.sum()) if mask is not None else 0
        self.cache[key] = s
        return s

    def forget_before(self, t_keep: set):
        for p in list(self.feat):
            if p not in t_keep:
                del self.feat[p]

    def save(self):
        self.cache_file.write_text(json.dumps(self.cache, ensure_ascii=False), encoding="utf-8")


def _snap(delta_min: float, tol: int) -> Optional[int]:
    """時間差 → 建議修正（0、+60、−60…），離得太遠回 None。"""
    k = round(delta_min / 60)
    if abs(k) <= 2 and abs(delta_min - k * 60) <= tol:
        return k * 60
    return None


def _estimated(members: list[Photo]) -> bool:
    """這組的時間本來就是推估的（v2.2 依編號內插／12:00）：秒數幾乎都是 5 的倍數。真實拍攝時間只有約 20% 會這樣。"""
    if len(members) < 4:
        return False
    return sum(m.local.second % 5 == 0 for m in members) / len(members) >= 0.6


def analyze(photos: list[Photo], matcher: Matcher, cfg, log) -> None:
    """標準化判斷（12/21 依京阪實跑結果定）：
    A. 有 EXIF 的單眼照片：預設相信（12/11 實證換算正確）；要改必須有 ≥2 張不同的手機照片都說要改。
    B. App 壓縮、沒 EXIF 的：同一批多數決（≥70%），或 ≥60% 且跟整趟同類的結論一致。
    C. 時間本來就是推估的那批（秒數幾乎都是 5 的倍數）：不做整點平移；有清楚的同場景手機照片（≥40 點）才直接用那張的時間。
    D. 證據互相矛盾：同 C，逐張看有沒有清楚的同場景照片，沒有就列「需確認」。
    E. 沒有任何證據的一批：整趟同類（有／沒有 EXIF）已判定的照片 ≥80% 同一個結論才套用，標「推估」。"""
    cams = [p for p in photos if p.kind == "cam"]
    refs = [p for p in photos if p.kind == "ref"]
    win = dt.timedelta(minutes=cfg["window_min"])
    strong = cfg.get("strong_inliers", 40)
    for c in cams:
        c.ref_time = None   # 清楚的同場景手機照片時間（給 C、D 用）
    # 1. 畫面比對
    for i, c in enumerate(cams):
        cand = [r for r in refs if abs(r.local - c.local) <= win]
        cand.sort(key=lambda r: min(abs((r.local - c.local).total_seconds() - s * 60) for s in (-60, 0, 60)))
        found = []
        for r in cand[: cfg["max_refs"]]:
            sc = matcher.score(c.path, r.path)
            if cfg["min_inliers"] <= sc < cfg["same_photo_inliers"]:
                found.append((sc, r))
        found.sort(key=lambda x: -x[0])
        for sc, r in found[:3]:
            delta = (r.local - c.local).total_seconds() / 60
            sh = _snap(delta, cfg["tolerance_min"])
            if sh is not None:
                c.votes.append((sh, f"跟 {r.path.name} 同場景（{sc} 點），時間差 {delta:+.0f} 分", r.path))
        if found and found[0][0] >= strong:
            c.ref_time = (found[0][1], found[0][0])
        if i % 10 == 9 or i == len(cams) - 1:
            log.info("時鐘檢查：已比對 %d/%d 張相機照片", i + 1, len(cams))
        if i % 50 == 49:
            matcher.forget_before({x.path for x in cams[i + 1:i + 60]} | {r.path for r in refs if abs(r.local - c.local) <= win})
            matcher.save()
    # 2. 沒 EXIF 的：只拿編號緊鄰（±2）的那一張跟有 EXIF 的比（應該幾乎同時拍）
    noexif = [c for c in cams if not c.has_exif and c.num is not None]
    for a in (c for c in cams if c.has_exif and c.num is not None):
        for side in (-1, 1):
            near = [c for c in noexif if 0 < (c.num - a.num) * side <= cfg["neighbor_num"]]
            if not near:
                continue
            c = min(near, key=lambda c: abs(c.num - a.num))
            delta = (a.local - c.local).total_seconds() / 60
            sh = _snap(delta, cfg["neighbor_tolerance_min"])
            if sh is not None:
                c.votes.append((sh, f"編號緊鄰的 {a.path.name}（有 EXIF）時間差 {delta:+.0f} 分", a.path))
    # 3. 分組（同類、間隔 ≤45 分）
    gid = 0
    for has_exif in (True, False):
        prev = None
        for c in (c for c in cams if c.has_exif == has_exif):
            if prev is not None and (c.local - prev.local).total_seconds() / 60 > cfg["group_gap_min"]:
                gid += 1
            c.group = gid
            prev = c
        gid += 1
    groups: dict[int, list[Photo]] = {}
    for c in cams:
        groups.setdefault(c.group, []).append(c)

    def tally(members):
        cnt = Counter()
        refs_by_shift: dict[int, set] = {}
        for c in members:
            for sh, _, src in c.votes:
                cnt[sh] += 1
                refs_by_shift.setdefault(sh, set()).add(src)
        if members and members[0].has_exif:
            # A：有 EXIF 的要 ≥2 張不同的手機照片支持才算數
            cnt = Counter({sh: n for sh, n in cnt.items() if sh == 0 or len(refs_by_shift[sh]) >= 2})
        return cnt

    # 整趟同類的結論（照片張數加權）
    first: dict[int, tuple] = {}
    consensus = {}
    for g, members in groups.items():
        cnt = tally(members)
        est = _estimated(members)
        first[g] = (cnt, est)
        if cnt and not est:
            top, n = cnt.most_common(1)[0]
            if n / sum(cnt.values()) >= 0.7:
                consensus.setdefault(members[0].has_exif, Counter())[top] += len(members)
    class_rule = {}
    for cls, cc in consensus.items():
        top, n = cc.most_common(1)[0]
        if n / sum(cc.values()) >= 0.8:
            class_rule[cls] = top

    def per_photo(c, why):
        """矛盾或推估的批：逐張看自己的證據。①自己的投票一致 → 用它；②清楚的同場景手機照片 → 用那張的時間；③都沒有 → 需確認。
        （同一批 App 副本可能有的上傳時勾了「+1 小時」、有的沒勾，所以只能逐張判斷。）"""
        own = Counter(v[0] for v in c.votes)
        if own and len(own) == 1 and not why.startswith("這批時間本來"):
            sh = next(iter(own))
            c.shift = sh
            c.how = f"{why}；這張自己的證據：{c.votes[0][1]}"
        elif c.ref_time:
            r, sc = c.ref_time
            c.shift = round((r.local - c.local).total_seconds() / 60)
            c.how = f"{why}；改用同場景 {r.path.name}（{sc} 點）的時間"
        else:
            c.shift = None
            c.how = f"⚠ {why}，這張沒有自己的證據，請人工確認"

    for g, members in groups.items():
        cnt, est = first[g]
        cls = members[0].has_exif
        if est:
            for c in members:
                per_photo(c, "這批時間本來就是推估的（秒數都是整數）") if c.ref_time else None
                if not c.ref_time:
                    c.shift, c.how = None, "無法判斷：這批時間本來就是推估的，也沒有清楚的同場景手機照片"
            continue
        if cnt:
            (top, n), total = cnt.most_common(1)[0], sum(cnt.values())
            share = n / total
            # ±120 分不是時鐘問題（是原本時間就是推估的），只能用在有自己證據的那張，不能整批套用
            if abs(top) <= 60 and (share >= 0.7 or (share >= 0.6 and class_rule.get(cls) == top)):
                for c in members:
                    c.shift = top
                    mine = [v for v in c.votes if v[0] == top]
                    c.how = mine[0][1] if mine else f"同一批 {len(members)} 張多數決（{dict(cnt)}）"
                continue
            for c in members:
                per_photo(c, f"證據互相矛盾（{dict(cnt)}）")
            continue
        if cls in class_rule:
            for c in members:
                c.shift = class_rule[cls]
                c.how = f"推估：沒有可比對的照片，整趟{'有' if cls else '沒有'} EXIF 的單眼照片都是 {class_rule[cls]:+d} 分"
        else:
            for c in members:
                c.shift, c.how = None, "無法判斷：沒有同場景的手機照片"


def run_clock_check(cfg_all: dict, base: Path, ps, execute: bool, log) -> list[dict]:
    cfg = {**DEFAULTS, **cfg_all.get("clock_check", {})}
    out_root = Path(cfg_all["output_root"])
    cams, trips = ps.load_trips((base / cfg_all.get("trips_file", "trips.json")).resolve())
    state_dir = Path(cfg_all.get("state_dir", base / "state"))
    matcher = Matcher(state_dir / "clock_cache.json", cfg["analyze_px"])
    fixes_file = state_dir / "clock_fixes.json"
    try:
        fixes = json.loads(fixes_file.read_text(encoding="utf-8"))
    except Exception:
        fixes = []
    rows = []
    for trip in trips:
        log.info("時鐘檢查「%s」：先找重複的照片…", trip.name)
        dupes = find_dupes(trip, out_root, ps, cfg, log)
        for gone, keep, diff in dupes:
            row = dict(trip=trip.name, file=gone.name, folder=gone.parent.name, kind="重複",
                       now="", shift=None, how=f"跟 {keep.name} 是同一張（差異 {diff}），留有拍攝資料／畫質較好的那份")
            if execute:
                try:
                    import cull
                    cull.to_trash(gone, state_dir)
                    row["status"] = "已刪除重複"
                    row["how"] += "；移到待刪照片，30 天後刪除"
                except OSError as e:
                    row["status"] = "重複-刪除失敗"
                    row["how"] += f"（{e}）"
            else:
                row["status"] = "重複-會刪除"
            rows.append(row)
        log.info("時鐘檢查「%s」：重複 %d 張；讀取照片資料中…", trip.name, len(dupes))
        photos = collect(trip, out_root, cams, ps, cfg, frozenset(g for g, _, _ in dupes))
        n_cam = sum(p.kind == "cam" for p in photos)
        n_ref = sum(p.kind == "ref" for p in photos)
        log.info("時鐘檢查「%s」：相機 %d 張、手機基準 %d 張", trip.name, n_cam, n_ref)
        if not n_cam or not n_ref:
            continue
        analyze(photos, matcher, cfg, log)
        for c in (p for p in photos if p.kind == "cam"):
            row = dict(trip=trip.name, file=c.path.name, folder=c.path.parent.name,
                       now=f"{c.local:%m-%d %H:%M:%S}", shift=c.shift, how=c.how,
                       kind="相機（推測：3:2 無 EXIF）" if c.guessed_cam else ("相機" if c.has_exif else "相機（無 EXIF）"),
                       status="")
            if not c.shift:
                row["status"] = "正確" if c.shift == 0 else ("無法判斷" if "無法" in c.how else "需確認")
                if c.shift == 0 and c.how.startswith("推估"):
                    row["status"] = "正確（推估）"
                rows.append(row)
                continue
            new_local = c.local + dt.timedelta(minutes=c.shift)
            row["new"] = f"{new_local:%m-%d %H:%M:%S}"
            if execute:
                moved = _apply(c, new_local, trip, out_root, ps)
                fixes.append(dict(at=dt.datetime.now().isoformat(timespec="seconds"), shift=c.shift, how=c.how,
                                  files=[[str(a), str(b)] for a, b in moved]))
                row["status"] = "已修正"
                row["new_file"] = moved[0][1].name if moved else ""
            else:
                row["status"] = "試跑-會修正"
            rows.append(row)
    matcher.save()
    if execute:
        fixes_file.write_text(json.dumps(fixes, ensure_ascii=False, indent=1), encoding="utf-8")
    return rows


def _apply(c: Photo, new_local: dt.datetime, trip, out_root: Path, ps) -> list[tuple[Path, Path]]:
    """改檔名（同名 _edit 一起改）；跨天就搬到那天的資料夾。"""
    # 同一天就留在原資料夾（資料夾可能被改過名）；跨天才搬到那天的資料夾
    dest_dir = c.path.parent if new_local.date() == c.local.date() else out_root / trip.folder / trip.day_folder(new_local.date())
    dest_dir.mkdir(parents=True, exist_ok=True)
    m = ps.PREFIX_RE.match(c.path.stem)
    rest = m.group(5)                     # 原名（可能含 _keep）
    moved = []
    siblings = [c.path] + [q for q in c.path.parent.iterdir()
                           if q != c.path and q.stem.endswith("_edit") and ps.PREFIX_RE.match(q.stem)
                           and ps.core_name(q.stem) == c.core and ps.PREFIX_RE.match(q.stem).group(4) == c.src]
    for q in siblings:
        qm = ps.PREFIX_RE.match(q.stem)
        name = ps.new_name(new_local, c.src, qm.group(5) if q != c.path else rest, q.suffix)
        target = ps.unique_target(dest_dir / name)
        os.replace(q, target)
        moved.append((q, target))
    return moved


def format_report(rows: list[dict]) -> str:
    if not rows:
        return "（沒有需要檢查的相機照片，或旅程裡沒有手機照片可以當基準）\n"
    cnt = Counter(r["status"] for r in rows)
    lines = ["相機時鐘檢查：" + "、".join(f"{k} {v} 張" for k, v in cnt.most_common())]
    byday = {}
    for r in rows:
        byday.setdefault((r["trip"], r["folder"]), []).append(r)
    for (trip, folder), rs in sorted(byday.items()):
        c = Counter((r["status"], r["shift"]) for r in rs)
        summ = "、".join(f"{s}{'' if sh in (None, 0) else f'（{sh:+d} 分）'} {n}" for (s, sh), n in c.most_common())
        lines.append(f"\n▸ {folder}：{summ}")
        for r in rs:
            if r["status"] != "正確":
                tail = f" → {r['new']}" if r.get("new") else ""
                lines.append(f"   {r['status']}｜{r['file']}｜{r['kind']}｜{r['now']}{tail}｜{r['how']}")
    return "\n".join(lines) + "\n"
