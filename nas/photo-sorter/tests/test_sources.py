"""旅程自己的來源資料夾（PhotoLibrary/2026/02…）與「只能試跑」：python3 tests/test_sources.py"""
import json, os, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import photo_sorter as ps
from PIL import Image
HERE = Path(__file__).resolve().parents[1]

def jpg(p, t, off="+01:00", model="iPhone 16", make="Apple", c=0):
    p.parent.mkdir(parents=True, exist_ok=True); ex = Image.Exif(); ex[271] = make; ex[272] = model
    if t: ex.get_ifd(0x8769)[36867] = t
    if t and off: ex.get_ifd(0x8769)[36881] = off
    Image.new("RGB", (40, 30), (c, 0, 0)).save(p, exif=ex.tobytes()); return p

def setup(tmp, hold):
    root = Path(tmp) / "photo"; base = Path(tmp) / "app"; base.mkdir(); (root / "收件夾").mkdir(parents=True)
    j = json.loads((HERE / "trips.json").read_text(encoding="utf-8")); j["trips"][1]["hold"] = hold
    (base / "trips.json").write_text(json.dumps(j), encoding="utf-8")
    L = root / "PhotoLibrary/2026"
    f = {"in": jpg(L / "02/IMG_1.jpg", "2026:02:21 10:00:00", c=1), "jan": jpg(L / "02/IMG_2.jpg", "2026:02:03 10:00:00", c=2),
         "home": jpg(L / "03/IMG_3.jpg", "2026:03:20 10:00:00", c=3), "bkk": jpg(L / "02/IMG_4.jpg", "2026:02:17 01:00:00", "+07:00", c=4),
         "xt5": jpg(L / "02/DSCF1.jpg", "2026:02:22 18:00:00", "+08:00", "X-T5", "FUJIFILM", c=5), "noexif": jpg(L / "02/IMG_5.jpg", None, c=6),
         "other": jpg(L / "04/IMG_6.jpg", "2026:02:21 11:00:00", c=7), "inbox": jpg(root / "收件夾/IMG_7.jpg", "2026:12:06 10:00:00", "+09:00", c=8)}
    (L / "02/note.txt").write_text("x")
    return root, base, {"inbox": str(root / "收件夾"), "output_root": str(root), "state_dir": str(base / "state"), "min_age_sec": 0}, f

with tempfile.TemporaryDirectory() as tmp:       # 試跑：列得出來、檔案都沒動
    root, base, cfg, f = setup(tmp, True); rows, plan, _ = ps.run(cfg, base, False)
    ok = {Path(r.src).name: r for r in rows if r.status == "試跑-會歸檔"}
    assert set(ok) == {"IMG_1.jpg", "IMG_4.jpg", "DSCF1.jpg", "IMG_7.jpg"}, ok
    assert "Day6 02-21" in ok["IMG_1.jpg"].dest_dir and "Day1 02-16" in ok["IMG_4.jpg"].dest_dir      # 曼谷凌晨＝維也納前一天 19:00
    assert ok["DSCF1.jpg"].local.endswith("11:00:00")                                                # X-T5 台灣時鐘 18:00＝維也納 11:00
    assert any(r.status == "不在這趟日期內" and r.note.startswith("3 個") for r in rows), rows
    assert all(p.exists() for p in f.values())
    txt, _ = ps.write_reports(rows, base / "logs", "t", False); t = txt.read_text(encoding="utf-8"); assert "每天張數" in t and "IMG_2" not in t
with tempfile.TemporaryDirectory() as tmp:       # 只能試跑：--execute 也不動這趟，京阪照常
    root, base, cfg, f = setup(tmp, True); rows, _, folders = ps.run(cfg, base, True)
    assert f["in"].exists() and not (root / "2026奧德捷").exists() and any(r.status == "等確認" for r in rows)
    assert not f["inbox"].exists() and all("奧德捷" not in str(d) for d in folders)
with tempfile.TemporaryDirectory() as tmp:       # 確認後：搬走這趟的，其他原地不動
    root, base, cfg, f = setup(tmp, False); ps.run(cfg, base, True)
    assert not f["in"].exists() and len(list((root / "2026奧德捷").rglob("*.jpg"))) == 3
    assert all(f[k].exists() for k in ("jan", "home", "noexif", "other"))
    rows, _, _ = ps.run(cfg, base, True); assert not [r for r in rows if r.status in ("成功", "錯誤")]
with tempfile.TemporaryDirectory() as tmp:       # RICOH 時鐘是台灣時間；影片和沒 EXIF 的 IMG_ 標成 iPhone
    root, base, cfg, f = setup(tmp, True); L = root / "PhotoLibrary/2026/02"
    jpg(L / "IMG_0468.JPG", "2026:02:24 23:35:51", None, "RICOH GR IIIx", "RICOH", c=9); p = jpg(L / "IMG_3504.JPG", None, c=10)
    import datetime as dt; ts = dt.datetime(2026, 2, 25, 10, 0, 46, tzinfo=dt.timezone.utc).timestamp(); os.utime(p, (ts, ts))
    r = {Path(x.src).name: x for x in ps.run(cfg, base, False)[0]}
    assert r["IMG_0468.JPG"].local == "2026-02-24 16:35:51", r["IMG_0468.JPG"]; assert r["IMG_3504.JPG"].dest_name == "2-25_110046_iPhone_IMG_3504.jpg", r["IMG_3504.JPG"]
with tempfile.TemporaryDirectory() as tmp:       # 剛傳上來的（可能還沒傳完）先不動；收件夾照舊
    root, base, cfg, f = setup(tmp, False); cfg.pop("min_age_sec"); rows, _, _ = ps.run(cfg, base, True)
    assert f["in"].exists() and not f["inbox"].exists() and any(r.status == "剛上傳" for r in rows)
print("來源資料夾 全部通過")
