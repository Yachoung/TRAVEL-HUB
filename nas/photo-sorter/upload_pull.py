#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
沒有 NAS 的家人從 App 上傳的照片：App → 雲端暫存 → 這支程式搬回 NAS 收件夾 → 照片整理照常歸檔、修圖 → 刪掉雲端暫存（使用者 2026-12-26）。

  python upload_pull.py pull      把雲端等著的檔案下載到 收件夾/<上傳的人>/（每一段都核對 SHA-256，不對就不收）
  python upload_pull.py settle    整理完之後：已經離開收件夾的（歸檔時核對過雜湊）→ 請後端把雲端那份丟垃圾桶；還在收件夾的 → 記下原因

不用再設 Cloud Sync：跟後端用照片出口的密鑰（photo-server/key）認證，密鑰不會送出去，只送簽章。
"""
from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

import photo_sorter as ps

BACKEND = "https://script.google.com/macros/s/AKfycbwx4hOkAAmWbtPzf06MwTajgOQv19Pkvcz1kbg2_Yl3pnJf6pCwLDUkqfaABNGG45Rn6g/exec"


def call(url: str, key: str, op: str, api: str = "up.nas", **args):
    ts = int(time.time())
    msg = f"{op}|{ts}|{json.dumps(args, sort_keys=True, separators=(',', ':'), ensure_ascii=True)}"
    body = {"api": api, "args": {"op": op, "ts": ts, "body": msg.split("|", 2)[2], "sig": hmac.new(key.encode(), msg.encode(), hashlib.sha256).hexdigest()}}
    req = urllib.request.Request(url, json.dumps(body).encode(), {"Content-Type": "text/plain;charset=utf-8"})
    for wait in (5, 20, None):                                   # Google 偶爾忙線
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                j = json.loads(r.read())
            break
        except (OSError, ValueError):
            if wait is None:
                raise
            time.sleep(wait)
    if not j.get("ok"):
        raise RuntimeError(j.get("error") or "後端沒有回應")
    return j["data"]


def load(p: Path) -> dict:
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return {}


def save(p: Path, d) -> None:
    tmp = p.with_suffix(".part")
    tmp.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, p)


def pull(url, key, inbox: Path, led_file: Path, say) -> int:
    led, n, bad = load(led_file), 0, 0
    for f in call(url, key, "list")["files"]:
        old = led.get(f["id"])
        if old:                                                  # 之前就搬回來了，只是還沒結案
            continue
        who, name = ps.clean(str(f["by"]))[:30].strip(". ") or "家人", ps.BAD_CHARS.sub("", Path(str(f["name"])).name).strip(". ")
        if Path(name).suffix.lower() not in ps.MEDIA_EXT:
            call(url, key, "wait", id=f["id"], note="不是照片或影片")
            continue
        d = inbox / who
        d.mkdir(parents=True, exist_ok=True)
        tmp = d / f".{f['id']}.part"
        try:
            size = 0
            with open(tmp, "wb") as o:
                for i, want in enumerate(f["sha"]):
                    b = base64.b64decode(call(url, key, "get", id=f["id"], i=i)["data"])
                    if hashlib.sha256(b).hexdigest() != want:
                        raise ValueError("檔案內容不完整")
                    o.write(b)
                    size += len(b)
            if size != int(f["size"]):
                raise ValueError("檔案大小不對")
            if f.get("mtime"):
                os.utime(tmp, (f["mtime"] / 1000,) * 2)
            to = ps.unique_target(d / name)
            led[f["id"]] = {"path": str(to.relative_to(inbox)), "name": name, "at": int(time.time())}
            save(led_file, led)                                  # 先記再放：中斷時最多是「記了但沒放」，結案前會再看檔案在不在
            os.replace(tmp, to)
            led[f["id"]]["ok"] = 1
            save(led_file, led)
            n += 1
        except Exception as e:
            bad += 1
            led.pop(f["id"], None)
            save(led_file, led)
            say(f"下載失敗，下次再試：{name}（{type(e).__name__}: {e}）")
        finally:
            tmp.unlink(missing_ok=True)
    say(f"家人從 App 上傳：搬回 {n} 個、失敗 {bad} 個")
    return n


def settle(url, key, inbox: Path, led_file: Path, say) -> None:
    led, done, wait = load(led_file), [], 0
    for i, x in list(led.items()):
        if not x.get("ok"):
            led.pop(i)                                           # 上次中斷，沒有真的放進收件夾：下次重新下載
        elif (inbox / x["path"]).exists():
            wait += 1
            if not x.get("told"):
                call(url, key, "wait", id=i, note="拍攝日期不在已建立的旅程裡，先放在 NAS 收件夾")
                x["told"] = 1
        else:
            done.append(i)
    for k in range(0, len(done), 100):
        call(url, key, "done", ids=done[k:k + 100])
        for i in done[k:k + 100]:
            led.pop(i)
        save(led_file, led)
    save(led_file, led)
    say(f"已整理進相簿、雲端暫存已清掉 {len(done)} 個；還在收件夾 {wait} 個")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["pull", "settle"])
    ap.add_argument("--config", default=str(Path(__file__).with_name("config.json")))
    ap.add_argument("--key", default="/run/photo-key")
    ap.add_argument("--url", default=BACKEND)
    a = ap.parse_args(argv)
    cfg = json.loads(Path(a.config).read_text(encoding="utf-8"))
    base = Path(a.config).resolve().parent
    led = Path(cfg.get("state_dir", base / "state")) / "app_uploads.json"

    def say(s):
        print(f"{dt.datetime.now():%F %T} {s}", flush=True)
    try:
        {"pull": pull, "settle": settle}[a.what](a.url, Path(a.key).read_text().strip(), Path(cfg["inbox"]), led, say)
    except Exception as e:                                       # 連不到後端：不影響整理，下次再做
        say(f"這次沒有處理家人上傳的檔案（{type(e).__name__}: {e}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
