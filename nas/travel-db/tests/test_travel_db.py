import io, json, os, sys, tempfile, unittest, urllib.error, zipfile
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
        if "sparql" in url and "P300" in params["query"]:
            return json.dumps({"results": {"bindings": [{"r": {"value": "http://www.wikidata.org/entity/Q77"}, "n": {"value": label}}]}}).encode()
        if "sparql" in url:
            assert "wd:Q77 " in params["query"]
            row = {"item": "http://www.wikidata.org/entity/Q1", "ja": "清水寺", "coord": "Point(135.785 34.995)", "links": "50",
                   "page": "https://ja.wikipedia.org/wiki/%E6%B8%85%E6%B0%B4%E5%AF%BA"}
            b = {k: {"value": v} for k, v in row.items()}
            return json.dumps({"results": {"bindings": [b, b]}}).encode()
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


if __name__ == "__main__":
    unittest.main()
