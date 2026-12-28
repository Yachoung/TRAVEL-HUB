#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
每天把 TRAVEL-HUB 的資料庫和程式存到 NAS（使用者 2026-12-28）。只讀雲端、只寫 backups/，不碰照片。

  python backup.py run              備份（今天備份過就跳過）
  python backup.py export 日期 資料夾   把某天的備份轉成 CSV，可以匯入新的 Google 試算表還原

backups/db/2026-12-28.json.gz    資料庫。最近 30 天每天一份，更早的每月留第一份
backups/files/<編號>.jpg         行程截圖、票券、收據（只抓新的，不會刪）
backups/code/0.49.0_abc1234.zip  每次上線的整套程式，留最近 30 版
權杖和邀請碼不在備份裡：整個資料庫重建時，要重新邀請家人。
"""
from __future__ import annotations

import base64
import csv
import datetime as dt
import gzip
import io
import json
import os
import re
import sys
import urllib.request
import zipfile
from pathlib import Path

import upload_pull as up

HERE = Path(__file__).resolve().parent
REPO = "https://api.github.com/repos/Yachoung/TRAVEL-HUB"
DAYS, VERSIONS = 30, 30
NEED = {"docs"}                                                  # 沒有這張表就不算備份成功


def put(p: Path, b: bytes) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name("." + p.name + ".part")
    tmp.write_bytes(b)
    os.replace(tmp, p)


def read(p: Path) -> dict:
    return json.loads(gzip.decompress(p.read_bytes()))


def database(call, root: Path, today: str, say) -> dict:
    head = call("list")
    d = {"at": today, "version": head["version"], "sheets": {n: call("sheet", name=n)["rows"] for n in head["sheets"]}}
    miss = NEED - set(d["sheets"])
    if miss:
        raise RuntimeError(f"少了 {'、'.join(miss)}")
    docs = d["sheets"]["docs"][1:]
    for r in docs:                                               # 每一筆都要讀得懂、編號對得上，才算數
        if json.loads(r[3])["id"] != r[0]:
            raise RuntimeError(f"資料對不上：{r[0]}")
    old = sorted((root / "db").glob("*.json.gz"))
    out = root / "db" / f"{today}.json.gz"
    put(out, gzip.compress(json.dumps(d, ensure_ascii=False).encode(), 9, mtime=0))
    if read(out) != d:
        out.unlink()
        raise RuntimeError("寫進去的跟讀到的不一樣")
    shrink = bool(old) and len(docs) < .8 * (len(read(old[-1])["sheets"]["docs"]) - 1)
    if shrink:
        say("注意：筆數比上次少兩成以上，舊備份先全部留著，請 Claude 檢查")
    else:
        prune(root)
    return {"docs": len(docs), "files": files(call, head["files"], root, say), "shrink": shrink}


def prune(root: Path) -> None:
    l = sorted((root / "db").glob("*.json.gz"))
    first = {}
    for p in l:
        first.setdefault(p.name[:7], p)                          # 每月第一份一直留著
    for p in l[:-DAYS]:
        if first[p.name[:7]] != p:
            p.unlink()


def files(call, ids, root: Path, say) -> int:
    have = {p.stem for p in (root / "files").glob("*")} if (root / "files").exists() else set()
    n = 0
    for i in ids:
        if i in have or not re.fullmatch(r"[\w-]{10,}", i):
            continue
        try:
            f = call("file", id=i)
            put(root / "files" / (i + {"image/png": ".png", "image/webp": ".webp"}.get(f["type"], ".jpg")), base64.b64decode(f["data"]))
            n += 1
        except Exception as e:                                   # 一張抓不到不影響其他的，明天再試
            say(f"圖片 {i[:6]}… 抓不到，明天再試（{type(e).__name__}）")
    return n


def code(root: Path, repo: str, say) -> str:
    def get(u):
        with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "travel-hub-backup"}), timeout=300) as r:
            return r.read()
    sha = json.loads(get(repo + "/commits/main"))["sha"][:7]
    d = root / "code"
    done = list(d.glob(f"*_{sha}.zip")) if d.exists() else []
    if done:
        return done[0].stem
    b = get(f"{repo}/zipball/{sha}")
    z = zipfile.ZipFile(io.BytesIO(b))
    if z.testzip():
        raise RuntimeError("程式壓縮檔壞了")
    core = next(n for n in z.namelist() if n.endswith("/js/core.js"))
    ver = re.search(r"VERSION = '([\d.]+)'", z.read(core).decode()).group(1)
    put(d / f"{ver}_{sha}.zip", b)
    for p in sorted(d.glob("*.zip"), key=lambda p: p.stat().st_mtime)[:-VERSIONS]:
        p.unlink()
    return f"{ver}_{sha}"


def run(root: Path, call, repo: str, today: str, say) -> int:
    root.mkdir(parents=True, exist_ok=True)
    os.chmod(root, 0o700)                                        # 有行程、記帳和收據，只有管理者看得到
    bad, c, r = 0, "", None
    try:
        c = code(root, repo, say)
        say(f"程式：{c}")
    except Exception as e:
        bad = 1
        say(f"程式沒有備份成功，明天再試（{type(e).__name__}: {e}）")
    if (root / "db" / f"{today}.json.gz").exists():
        say("資料庫今天已經備份過")
        return bad
    try:
        r = database(call, root, today, say)
        call("done", docs=r["docs"], files=r["files"], code=c)
        say(f"資料庫備份完成：{r['docs']} 筆、新的圖片 {r['files']} 張；共保留 {len(list((root / 'db').glob('*.json.gz')))} 天")
    except Exception as e:
        bad = 1
        say(f"資料庫沒有備份成功，明天再試（{type(e).__name__}: {e}）")
    return bad


def export(root: Path, day: str, to: Path) -> int:
    d = read(root / "db" / f"{day}.json.gz")
    to.mkdir(parents=True, exist_ok=True)
    for n, rows in d["sheets"].items():
        with open(to / f"{n}.csv", "w", encoding="utf-8-sig", newline="") as f:
            csv.writer(f).writerows([[v["$d"] if isinstance(v, dict) else v for v in r] for r in rows])
    print(f"轉好了：{to}（{len(d['sheets'])} 張表）")
    return 0


def main(argv) -> int:
    root = HERE / "backups"
    if argv[:1] == ["export"] and len(argv) == 3:
        return export(root, argv[1], Path(argv[2]))
    if argv[:1] != ["run"]:
        print(__doc__)
        return 2
    key = Path("/run/photo-key").read_text().strip()

    def say(s):
        print(f"{dt.datetime.now():%F %T} {s}", flush=True)
    return run(root, lambda op, **a: up.call(up.BACKEND, key, op, api="db.nas", **a), REPO, f"{dt.date.today():%F}", say)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
