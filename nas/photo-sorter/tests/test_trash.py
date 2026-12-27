"""待刪照片：python3 tests/test_trash.py"""
import datetime as D
import logging
import sys
import tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import cull

log = logging.getLogger("t")
with tempfile.TemporaryDirectory() as t:
    t = Path(t)
    app, day = t / "app", t / "photo" / "2026京都大阪" / "Day7 12-11"
    (app / "state").mkdir(parents=True); day.mkdir(parents=True)
    st = app / "state"
    # 移過去：內容、時間、資料夾名稱都保留，原本的不見
    p = day / "12-11_100000_粗勇_A.jpg"; p.write_bytes(b"abc" * 1000); mt = p.stat().st_mtime_ns
    got = cull.to_trash(p, st, D.date(2026, 12, 24))
    assert got == app / "待刪照片/2026-12-24/2026京都大阪/Day7 12-11/12-11_100000_粗勇_A.jpg"
    assert got.read_bytes() == b"abc" * 1000 and got.stat().st_mtime_ns == mt and not p.exists()
    assert (app / "待刪照片/說明.txt").exists()
    # 同名不覆蓋
    p.write_bytes(b"other"); g2 = cull.to_trash(p, st, D.date(2026, 12, 24))
    assert g2 != got and g2.read_bytes() == b"other" and got.read_bytes() == b"abc" * 1000
    # 比對失敗：原本的不動、不留半成品
    p.write_bytes(b"keepme"); real = cull.filecmp.cmp
    cull.filecmp.cmp = lambda *a, **k: False
    try:
        cull.to_trash(p, st, D.date(2026, 12, 24)); raise SystemExit("應該要失敗")
    except OSError:
        pass
    finally:
        cull.filecmp.cmp = real
    assert p.read_bytes() == b"keepme" and not list((app / "待刪照片").rglob("*.part"))
    # 29 天還在、30 天才清；不是日期的資料夾不碰
    (app / "待刪照片/我自己放的").mkdir()
    assert cull.purge_trash(st, log, D.date(2027, 1, 22)) == 0 and got.exists()
    assert cull.purge_trash(st, log, D.date(2027, 1, 23)) == 1 and not got.exists()
    assert (app / "待刪照片/我自己放的").exists() and (app / "待刪照片/說明.txt").exists() and p.exists()
    # 整段連拍流程（用假的分析結果）：5 張留 1 張，4 張在待刪區；第二次執行不再動
    for i, c in enumerate("BCDEF"):
        (day / f"12-11_11000{i}_粗勇_{c}.jpg").write_bytes(c.encode() * 99)
    p.unlink()
    cull.ensure_models = lambda *a: None
    cull.FaceModel = lambda *a: object()
    cull.analyze = lambda q, m, c: {"dhash": 0, "faces": 1, "closed": int(q.stem[-1] == "D"), "face_sharp": 500.0 + ord(q.stem[-1]), "global_sharp": 800.0}
    rows = cull.run_cull([day], {}, st, t / "m", False, log)
    assert len(list(day.iterdir())) == 5 and sum(r["status"] == "連拍-會刪除" for r in rows) == 4
    rows = cull.run_cull([day], {}, st, t / "m", True, log)
    left = sorted(q.stem[-1] for q in day.iterdir())
    assert left == ["F"], left
    assert sorted(q.stem[-1] for q in (app / "待刪照片").rglob("*.jpg")) == ["B", "C", "D", "E"]
    assert all("30 天" in r["why"] for r in rows if r["status"] == "連拍-已刪除")
    # 救回來加 _keep → 不再被篩
    b = next((app / "待刪照片").rglob("*_B.jpg")); b.rename(day / "12-11_110000_粗勇_B_keep.jpg")
    cull.run_cull([day], {}, st, t / "m", True, log)
    assert (day / "12-11_110000_粗勇_B_keep.jpg").exists() and len(list(day.iterdir())) == 2
    # 已經修好的：程式修的整組一起移走（原檔＋修圖版），手動修的不動
    import json
    d2 = t / "photo" / "2023東北函館" / "Day1 08-12"; d2.mkdir(parents=True); done = {}
    for c in "GHI":
        a, e = d2 / f"08-12_19450{ord(c) - 71}_粗勇_{c}.jpg", d2 / f"08-12_19450{ord(c) - 71}_粗勇_{c}_edit.jpg"
        a.write_bytes(c.encode() * 50); e.write_bytes(c.encode() * 70)
        if c != "I": done[f"2023東北函館/Day1 08-12/{a.name}"] = [50, 70, "", ""]
    (st / "retouch_state.json").write_text(json.dumps({"done": done}), encoding="utf-8")
    cull.run_cull([d2], {"keep_per_group": 2, "burst_gap_sec": 5}, st, t / "m", True, log)      # NAS 上的舊設定檔：照樣只留 1 張
    assert sorted(q.name[16:] for q in d2.iterdir()) == ["H.jpg", "H_edit.jpg", "I.jpg", "I_edit.jpg"], sorted(q.name for q in d2.iterdir())
    assert len(list((app / "待刪照片").rglob("*_G*.jpg"))) == 2
print("待刪照片 通過")
