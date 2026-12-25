# 市區半日遊（near_home）、其他小旅行（away）、每天地名、旅程設定。python3 tests/test_trips50.py
import sys, tempfile, json, datetime as dt
from pathlib import Path
A = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(A))
import photo_sorter as ps, phone_import as pi, trip_scan as ts, display
from PIL import Image
cams, trips = ps.load_trips(A / "trips.json")
assert len({t.id for t in trips}) == len({t.folder for t in trips}) == len(trips)
for i, a in enumerate(trips):                       # 日期不重疊（其他小旅行除外，它一定排最後）
    for b in trips[i + 1:]:
        assert b.away or a.end < b.start or b.end < a.start, (a.id, b.id)
        assert not (a.away and not b.away)
P = ts.Places(A / "places.json.gz"); T = Path(tempfile.mkdtemp()); me = T / "me"; me.mkdir(); (T / "photo").mkdir(); n = 0
TN, CY, KL = (22.99, 120.20), (23.48, 120.44), (3.147, 101.69)
def pic(t, pos):
    global n; n += 1
    im = Image.effect_noise((200, 150), 30 + n * 5).convert("RGB"); e = Image.Exif(); e[271], e[272] = "Apple", "iPhone 7"
    e.get_ifd(0x8769)[0x9003] = t
    if pos:
        g = e.get_ifd(0x8825); d = lambda v: (float(int(v)), float(int(v * 60) % 60), v * 3600 % 60); g[1], g[2], g[3], g[4] = "N", d(pos[0]), "E", d(pos[1])
    im.save(me / f"IMG_{n:04d}.jpg", exif=e)
pic("2023:10:07 10:00:00", TN)                      # 台南一日遊：在家附近拍的也收
pic("2020:03:21 10:00:00", TN); pic("2020:03:21 12:00:00", CY)   # 嘉義：在台南拍的不收
for k in range(5): pic(f"2015:05:03 1{k}:00:00", CY)            # 其他：外地 5 張
for k in range(3): pic(f"2015:06:01 1{k}:00:00", CY)            # 只有 3 張：不算
for k in range(6): pic(f"2015:07:01 1{k}:00:00", TN)            # 在台南：不算
pic("2015:05:03 16:00:00", None)                    # 沒有位置：不收
pic("2016:10:30 10:00:00", CY)                      # 有名字的旅程優先，不進其他
pic("2019:09:21 10:00:00", KL)
assert all(t.hold == (t.wave == 2) for t in trips)
import shutil; (T / "x/state").mkdir(parents=True); shutil.copy(A / "trips.json", T / "x"); (T / "x/state" / ps.WAVE2).write_text("ok")
assert not any(t.hold for t in ps.load_trips(T / "x/trips.json")[1])      # 國外做完 → 國內自動打開
for t in trips: t.hold = False
def go(fam=""):
    out, stat, _ = pi.plan(me, T / "photo", trips, cams, P, P.home_county("Tainan"), set(), T / "c.json", lambda s: 0, 0, fam)
    r = {}
    for a, b, _ in out: r.setdefault(str(Path(b).parent), []).append(a)
    return r, stat
r, stat = go()
assert {k: len(v) for k, v in r.items()} == {"2023 台南 10月/Day1 10-07": 1, "2020 嘉義 3月/Day1 03-21": 1, "2015 其他/05-03": 5, "2016 嘉義/Day1 10-30": 1, "2019 馬來西亞/Day2 09-21": 1}, r
assert stat["2015-other"]["照片"] == 5 and stat["2015-other"]["當天只有幾張"] == 3, stat["2015-other"]
W = T / "wife"; me2 = me; (T / "photo/2015 其他/05-03").mkdir(parents=True)
for f in list(me.glob("*.jpg")):
    y, m = Image.open(f).getexif().get_ifd(0x8769)[0x9003][:7].split(":"); d = W / "PhotoLibrary" / y / m; d.mkdir(parents=True, exist_ok=True); shutil.copy2(f, d)
me = W; r, stat = go("wife"); me = me2
assert len(r["2015 其他/05-03"]) == 5 and "2015 其他/06-01" not in r and r["2016 嘉義/Day1 10-30"], r      # 太太：有名字的旅程都收，其他小旅行只收同一天
tr = {t.id: t for t in trips}
assert display._day_date("05-03", tr["2015-other"]) == "2015-05-03" and ps.prefix_time("5-3_100000_iPhone_IMG_1", tr["2015-other"]).year == 2015
w = display.day_places([{"day": "a", "gps": list(KL)}] * 9 + [{"day": "a", "gps": list(CY)}] + [{"day": "b", "gps": [23.86, 120.91]}, {"day": "b"}])
assert w == {"a": ["Kuala Lumpur"], "b": ["南投縣魚池鄉"]}, w
raw = json.loads((A / "trips.json").read_text(encoding="utf-8"))["trips"]
assert [t["id"] for t in raw if t.get("wave") != 2] == ["2026-kyoto-osaka", "2026-austria-czech", "2025-vietnam", "2024-seoul", "2024-tokyo", "2023-tohoku", "2019-malaysia", "2019-tokyo", "2018-kyushu"]
print("新旅程 全部通過")
# 第一批 98% 檢查過才放行第二批
import logging; base = T / "b"; (base / "state").mkdir(parents=True); lib = T / "lib"; d = lib / "2019 東京/Day1 09-13"; d.mkdir(parents=True)
shutil.copy(A / "trips.json", base); C = {"output_root": str(lib), "display_root": str(base / "out")}
for k in range(3): shutil.copy(next(me.glob("*.jpg")), d / f"9-13_10000{k}_iPhone_IMG_{k}.jpg")
flag = base / "state" / ps.WAVE2; run = lambda: display.run_display(C, base, ps, True, logging.getLogger("x")); done = {f"2019 東京/Day1 09-13/9-13_10000{k}_iPhone_IMG_{k}.jpg": [1] for k in range(3)}
run(); assert not flag.exists(); (base / "state/retouch_state.json").write_text(json.dumps({"done": dict(list(done.items())[:2])})); run(); assert not flag.exists()
(base / "state/retouch_state.json").write_text(json.dumps({"done": done})); run(); assert flag.exists()
i = json.loads((base / "out/index.json").read_text())["trips"][0]; assert len(i["covers"]) == 3 and "place" in i
print("第二批自動開始 通過")
