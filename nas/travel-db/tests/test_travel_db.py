import argparse, datetime, io, json, os, sys, tempfile, unittest, urllib.error, zipfile
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import travel_db as t

LONG = "這座古蹟建於清代，屋脊上的剪黏是當地匠師的作品，見證了聚落兩百年的發展。"
TW = {"UpdateTime": "x", "Attractions": [
    {"AttractionID": "A1", "AttractionName": "測試古蹟", "Description": LONG + "門票全票 50 元。開放時間 09:00-17:00。週一休館。",
     "PositionLat": 23.0, "PositionLon": 120.2, "PostalAddress": {"City": "臺南市", "Town": "中西區"}, "FeeInfo": "50元", "ServiceTimeInfo": "09:00"},
    {"AttractionID": "A2", "AttractionName": "座標錯", "Description": LONG, "PositionLat": 0.1, "PositionLon": 120.2},
    {"AttractionID": "A3", "AttractionName": "沒座標", "Description": "短", "PositionLat": None, "PositionLon": None, "PostalAddress": None}]}


def tw_zip():
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        z.writestr("readme.json", '{"v":1}'); z.writestr("AttractionList.json", "\ufeff" + json.dumps(TW, ensure_ascii=False))
    return b.getvalue()


def fake(label="京都府", fail_wiki=False):
    def get(url, params=None, **k):
        if "taiwan" in url: return tw_zip()
        if "sparql" in url and 'P300 "JP-26"' in params["query"]:
            return json.dumps({"results": {"bindings": [{"r": {"value": "http://www.wikidata.org/entity/Q77"}, "n": {"value": label}}]}}).encode()
        if "sparql" in url:
            assert "wd:Q77 " in params["query"] or "VALUES ?item { wd:Q77 wd:Q1 }" in params["query"]
            row = {"item": "http://www.wikidata.org/entity/Q1", "ja": "清水寺", "coord": "Point(135.785 34.995)", "links": "50",
                   "page": "https://ja.wikipedia.org/wiki/%E6%B8%85%E6%B0%B4%E5%AF%BA"}
            b = {k: {"value": v} for k, v in row.items()}
            pref = {"item": {"value": "http://www.wikidata.org/entity/Q77"}, "ja": {"value": "京都府"}, "coord": {"value": "Point(135.75 35.02)"},
                    "links": {"value": "120"}, "page": {"value": "https://ja.wikipedia.org/wiki/%E4%BA%AC%E9%83%BD%E5%BA%9C"}}
            return json.dumps({"results": {"bindings": [pref, b, b]}}).encode()
        if fail_wiki: raise urllib.error.URLError("x")
        assert params["titles"] == "清水寺"
        return json.dumps({"query": {"pages": [{"title": "清水寺", "extract": "京都の寺院である。" * 15 + "拝観料は500円。午前6時に開門する。",
                                                "revisions": [{"revid": 9, "timestamp": "2026-01-01T00:00:00Z"}]}]}}).encode()
    return get


class T(unittest.TestCase):
    def run_main(self, *a, **k):
        d = tempfile.mkdtemp()
        rc = t.main(["--base", d, *a], get=fake(**k), sleep=lambda s: None)
        rows = lambda n: [json.loads(x) for x in open(f"{d}/trial/clean/{n}", encoding="utf-8")]
        return rc, rows, open(f"{d}/logs/試跑_最新.txt", encoding="utf-8").read()

    def test_full(self):
        rc, rows, rep = self.run_main()
        self.assertEqual(rc, 0, rep)
        a, b, c = rows("tw_places.jsonl")
        self.assertEqual(a["intro"], LONG); self.assertEqual(a["removedSentences"], 3)
        self.assertNotIn("50", json.dumps(a, ensure_ascii=False).replace("2026", ""))
        self.assertIsNone(b["lat"]); self.assertIsNone(c["lat"])
        j = rows("jp_places.jsonl"); self.assertEqual(len(j), 1)
        self.assertNotIn("円", j[0]["introLocal"]); self.assertNotIn("午前", j[0]["introLocal"])
        self.assertEqual((j[0]["lat"], j[0]["lng"]), (34.995, 135.785))
        self.assertIn("座標不在台灣：1 筆", rep)
        self.assertIn("排除行政區：京都府（查詢的地區自己）", rep)

    def test_wrong_region_stops_only_jp(self):
        rc, rows, rep = self.run_main(label="京都市")
        self.assertEqual(rc, 1); self.assertIn("地區對不上", rep); self.assertEqual(len(rows("tw_places.jsonl")), 3)

    def test_wiki_down(self):
        rc, rows, rep = self.run_main("--only", "jp", fail_wiki=True)
        self.assertEqual(rc, 1); self.assertIn("只抓到 0/1", rep); self.assertIn("介紹太短", rep)

    def test_keep_history_numbers(self):
        for s in ("永観2年（984年）に開かれた。", "高 57 公尺，建於 1717 年。", "三井家在元祿年間捐了大筆金錢。"):
            self.assertEqual(t.strip_volatile(s), (s, 0))

    def test_retry_after(self):
        waits, n = [], [0]
        class R(io.BytesIO):
            def __enter__(s): return s
            def __exit__(s, *a): pass
        def op(req, timeout):
            n[0] += 1
            self.assertIn("TravelHubBot", req.get_header("User-agent"))
            if n[0] == 1: raise urllib.error.HTTPError(req.full_url, 429, "", {"Retry-After": "7"}, None)
            return R(b"ok")
        self.assertEqual(t.fetch("https://x.test", opener=op, sleep=waits.append), b"ok"); self.assertEqual(waits, [7])

    def test_wikidata_busy_waits_longer(self):
        waits = []
        def op(req, timeout): raise urllib.error.HTTPError(req.full_url, 502, "Bad Gateway", {}, None)
        get = lambda *a, **k: t.fetch(*a, opener=op, sleep=waits.append, **k)
        with self.assertRaisesRegex(RuntimeError, "查地區.*502"):
            t.find_region("JP-26", "京都府", get=get)
        self.assertEqual(waits, [30, 60, 90, 120])

    def test_size_limit(self):
        class R(io.BytesIO):
            def __enter__(s): return s
            def __exit__(s, *a): pass
        with self.assertRaises(ValueError):
            t.fetch("https://x.test", limit=3, opener=lambda r, timeout: R(b"12345"))


def row(qid, ja, types=(), code="", lng=135.0, lat=35.0, links=50):
    page = "https://ja.wikipedia.org/wiki/" + t.urllib.parse.quote(ja)
    return [{k: {"value": str(v)} for k, v in {"item": "http://www.wikidata.org/entity/" + qid, "ja": ja, "coord": f"Point({lng} {lat})",
             "links": links, "page": page, "type": x, "code": code}.items() if v != ""} for x in (types or [""])]


def item(ja, types=(), code="", qid="Q5"):
    return t.parse_wikidata(json.dumps({"results": {"bindings": row(qid, ja, types, code)}}))[0]


class Admin(unittest.TestCase):
    def test_admin_is_dropped(self):
        self.assertTrue(t.admin_reason(item("京都府", qid="Q120730")))                       # 12/22 試跑誤收的那一筆
        self.assertTrue(t.admin_reason(item("どこか", qid="Q9"), "Q9"))
        self.assertTrue(t.admin_reason(item("京都市", ["政令指定都市", "都道府県庁所在地"])))
        self.assertTrue(t.admin_reason(item("白川村", ["日本の村"])))
        self.assertTrue(t.admin_reason(item("左京区", ["観光地"], code="26103")))

    def test_sights_are_kept(self):
        for ja, types in (("博物館明治村", ["野外博物館"]), ("白川郷・五箇山の合掌造り集落", ["集落", "世界遺産"]), ("中山道", ["街道"]),
                          ("京都府庁旧本館", ["庁舎"]), ("祇園新橋", ["重要伝統的建造物群保存地区"]), ("首里城", ["城", "日本の城"]), ("無題", [])):
            self.assertEqual(t.admin_reason(item(ja, types)), "", ja)

    def test_landform_that_is_also_an_oaza(self):
        for ja, k in (("高野山", "大字"), ("吉野山", "大字"), ("稲村ヶ崎", "町丁")):
            self.assertEqual(t.admin_reason(item(ja, [k, "山"])), "", ja)
        self.assertTrue(t.admin_reason(item("祇園町", ["町丁"])))
        self.assertTrue(t.admin_reason(item("福山", ["市"])))

    def test_many_types_one_place(self):
        w = t.parse_wikidata(json.dumps({"results": {"bindings": row("Q1", "清水寺", ["寺院", "観光地"]) * 2}}))
        self.assertEqual(len(w), 1); self.assertEqual(w[0]["types"], ["寺院", "観光地"])

    def test_query_skips_region_itself(self):
        q = t.list_query("Q120730", 30)
        self.assertIn("?item != wd:Q120730", q); self.assertIn("LIMIT 30", q); self.assertEqual(q.count("{"), q.count("}"))
        self.assertNotIn("rdfs:label", q)                                 # 合在一起查會逾時（12/22 北海道、岩手）
        q = t.detail_query(["Q1", "Q2"]); self.assertIn("VALUES ?item { wd:Q1 wd:Q2 }", q); self.assertNotIn("P131", q); self.assertEqual(q.count("{"), q.count("}"))

    def test_two_steps_batched_and_ordered(self):
        ids = [f"Q{i}" for i in range(1, 121)]; asked = []
        def get(url, params, **k):
            q = params["query"]; asked.append(q)
            if "VALUES" not in q: return json.dumps({"results": {"bindings": [{"item": {"value": "http://www.wikidata.org/entity/" + i}} for i in ids]}}).encode()
            b = [r for i in reversed(t.re.findall(r"wd:(Q\d+)", q)) for r in row(i, i)]
            return json.dumps({"results": {"bindings": b}}).encode()
        raw = t.find_items("Q99", 400, 5, "x", get, sleep=lambda s: None)
        self.assertEqual(len(asked), 4); self.assertEqual([w["qid"] for w in t.parse_wikidata(raw)], ids); self.assertEqual(json.loads(raw)["listed"], 120)

    def test_47_regions(self):
        self.assertEqual(len(t.REGIONS), 47)
        for iso, n in (("JP-01", "北海道"), ("JP-13", "東京都"), ("JP-26", "京都府"), ("JP-37", "香川県"), ("JP-47", "沖縄県")):
            self.assertIn((iso, n), t.REGIONS)


class Full(unittest.TestCase):
    """假的日本：山梨、靜岡都有富士山；每次呼叫都記下來。"""
    def setUp(self):
        self.d, self.calls, self.down, self.lag, self.clock = tempfile.mkdtemp(), [], set(), 0, [datetime.datetime(2026, 12, 22, 22, 0)]
        self.data = {"JP-19": row("Q39231", "富士山", ["火山"], links=200) + row("Q1", "武田神社", ["神社"]) + row("Q2", "甲府市", ["日本の市"]),
                     "JP-22": row("Q39231", "富士山", ["火山"], links=200) + row("Q3", "久能山東照宮", ["神社"])}

    def get(self, url, params=None, **k):
        q = (params or {}).get("query", ""); self.clock[0] += datetime.timedelta(seconds=1)
        ok = lambda b: json.dumps({"results": {"bindings": b}}).encode()
        if "P300 ?iso" in q:
            return ok([{"iso": {"value": i}, "n": {"value": n}, "r": {"value": "http://www.wikidata.org/entity/Q9" + i[3:]}} for i, n in t.REGIONS])
        if "VALUES" in q:
            want = set(t.re.findall(r"wd:(Q\d+)", q)); seen = {}
            for b in self.data.values():
                for r in b: seen[json.dumps(r, sort_keys=True)] = r
            return ok([r for r in seen.values() if r["item"]["value"].rsplit("/", 1)[-1] in want])
        if q:
            iso = "JP-" + t.re.search(r"wd:Q9(\d\d) ", q)[1]; self.calls.append(iso)
            if iso in self.down: raise RuntimeError("502")
            return ok(self.data.get(iso, []))
        self.calls.append(params["titles"])
        if self.lag: self.lag -= 1; return b'{"error": {"code": "maxlag"}}'
        if params["titles"] in self.down: raise urllib.error.URLError("x")
        return json.dumps({"query": {"pages": [{"title": params["titles"], "extract": "由緒ある場所である。" * 15, "revisions": [{"revid": 1}]}]}}).encode()

    def go(self, *a):
        self.calls.clear()
        rc = t.main(["--full", "--base", self.d, *a], get=self.get, sleep=lambda s: None, now=lambda: self.clock[0])
        p = f"{self.d}/full/clean/jp_places.jsonl"
        return rc, t.read_jsonl(p), open(f"{self.d}/logs/全日本_最新.txt", encoding="utf-8").read()

    def test_merge_and_drop(self):
        rc, rows, rep = self.go("--regions", "JP-19,JP-22")
        self.assertEqual(rc, 0, rep); self.assertEqual([r["name"] for r in rows], ["富士山", "武田神社", "久能山東照宮"])
        self.assertEqual(rows[0]["regions"], ["山梨県", "静岡県"]); self.assertIn("甲府市（類型是「日本の市」）", rep)
        self.assertEqual(self.calls.count("富士山"), 1)

    def test_second_run_does_nothing(self):
        self.go("--regions", "JP-19"); rc, rows, _ = self.go("--regions", "JP-19")
        self.assertEqual((rc, self.calls, len(rows)), (0, [], 2))

    def test_all_47(self):
        rc, rows, rep = self.go(); self.assertEqual(rc, 0, rep); self.assertEqual(len([c for c in self.calls if c[:3] == "JP-"]), 47)

    def test_one_region_down_then_resume(self):
        self.down = {"JP-19"}; rc, rows, rep = self.go("--regions", "JP-19,JP-22")
        self.assertEqual((rc, len(rows)), (1, 2)); self.assertIn("沒做完：山梨県", rep)
        self.down = set(); rc, rows, _ = self.go("--regions", "JP-19,JP-22")
        self.assertEqual((rc, len(rows)), (0, 3)); self.assertNotIn("JP-22", self.calls)

    def test_missing_page_is_retried_next_time(self):
        self.down = {"武田神社"}; rc, _, rep = self.go("--regions", "JP-19"); self.assertIn("1 個抓不到", rep)
        self.assertEqual((rc, [r["name"] for r in _]), (1, ["富士山"]))          # 抓到的先留著
        self.down = set(); rc, _, _ = self.go("--regions", "JP-19"); self.assertEqual((rc, self.calls), (0, ["武田神社"]))

    def test_single_bad_pages_do_not_stop_everything(self):
        for i in (1, 2, 3, 4): self.data[f"JP-0{i}"] = row(f"Q5{i}", f"壞{i}", ["城"]) + row(f"Q6{i}", f"好{i}", ["城"])
        self.down = {"壞1", "壞2", "壞3", "壞4"}
        rc, rows, rep = self.go(); self.assertEqual(rc, 1); self.assertEqual(len(rows), 7); self.assertNotIn("先停", rep)

    def test_busy_reply_is_not_saved_as_page(self):
        self.lag = 2; rc, rows, _ = self.go("--regions", "JP-22"); self.assertEqual(rc, 0); self.assertTrue(all(r["introLocal"] for r in rows))

    def test_stops_when_service_is_down(self):
        self.down = {i for i, _ in t.REGIONS}; rc, _, rep = self.go(); self.assertEqual((rc, len(self.calls)), (1, 3)); self.assertIn("先停", rep)

    def test_time_up(self):
        rc, _, rep = self.go("--hours", "0.0008"); self.assertEqual(rc, 1); self.assertIn("時間到", rep)
        rc, rows, _ = self.go(); self.assertEqual((rc, len(rows)), (0, 3))

    def test_limit_warning(self):
        _, _, rep = self.go("--regions", "JP-22", "--max", "2"); self.assertIn("到達上限 2", rep)

    def test_stop_time(self):
        f = lambda h, m=0: t.stop_time(datetime.datetime(2026, 12, 22, h, m), 6)
        self.assertEqual(f(10), datetime.datetime(2026, 12, 22, 16)); self.assertEqual(f(23), datetime.datetime(2026, 12, 23, 2, 50))
        self.assertEqual(f(1), datetime.datetime(2026, 12, 22, 2, 50)); self.assertEqual(f(4), datetime.datetime(2026, 12, 22, 8, 50)); self.assertEqual(f(7), datetime.datetime(2026, 12, 22, 8, 50))


if __name__ == "__main__":
    unittest.main()
