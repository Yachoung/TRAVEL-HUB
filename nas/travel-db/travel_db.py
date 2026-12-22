#!/usr/bin/env python3
"""景點資料庫：抓公開資料、整理、檢查。只用 Python 內建套件。

試跑（預設）：每個來源只抓一小批，輸出到 trial/，不影響正式資料。
規則（旅行程式規則書）：
- 只留歷史、人文、自然、座標這類不太會變的資料。
- 票價、營業時間、公休、交通時刻一律不進整理版，只留在 raw 原檔。
- 每筆都要有來源、授權、查證日期；找不到就留空，不猜。
"""
import argparse, datetime, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request, zipfile

VERSION = "0.1.1"
UA = f"TravelHubBot/{VERSION} (https://github.com/Yachoung/TRAVEL-HUB; personal family use) python-urllib"
MAX_BYTES = 500 * 1024 * 1024          # 單次最多 500 MB
TW_URL = "https://media.taiwan.net.tw/XMLReleaseAll_public/v2.0/Zh_tw/Attraction-json.zip"
WDQS = "https://query.wikidata.org/sparql"
WIKI = "https://ja.wikipedia.org/w/api.php"
REGION = ("JP-26", "京都府")            # 試跑地區（ISO 3166-2 代碼）；查到後會核對名稱
TW_BOX = (20.5, 118.0, 26.6, 122.3)    # 南、西、北、東（含金門、馬祖、澎湖、蘭嶼）
JP_BOX = (20.0, 122.5, 46.0, 154.5)

# 會變的內容：整句拿掉
VOLATILE = re.compile(
    r"(\d[\d,，]*\s*(元|円|日圓|日幣)|NT\$|￥|¥|票價|門票|入場料|拝観料|入館料|全票|半票|優待票"
    r"|營業時間|開放時間|開館時間|営業時間|拝観時間|公休|休館|休園|定休"
    r"|[0-2]?\d[:：][0-5]\d|(上午|下午|早上|晚上|午前|午後)\s*[0-9０-９]+\s*[點時时]|\d+\s*分鐘一班|班次)")
DROP_FIELDS = ("ServiceTimeInfo", "FeeInfo", "TrafficInfo", "ParkingInfo", "PaymentMethods", "ServiceStatus",
               "Telephones", "ReservationURLs", "Remarks")


def today():
    return datetime.date.today().isoformat()


def fetch(url, params=None, accept="*/*", limit=MAX_BYTES, tries=3, wait=10, opener=urllib.request.urlopen, sleep=time.sleep):
    """下載。被要求放慢（429/503）就照對方說的時間等，最多等 2 分鐘。"""
    if params:
        url += "?" + urllib.parse.urlencode(params)
    for n in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept})
            with opener(req, timeout=90) as r:
                data = r.read(limit + 1)
            if len(data) > limit:
                raise ValueError(f"檔案超過 {limit // 1048576} MB，先不下載")
            return data
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or n == tries - 1:
                raise
            after = e.headers.get("Retry-After", "") if e.headers else ""
            sleep(min(120, int(after) if after.isdigit() else wait * (n + 1)))
        except (urllib.error.URLError, TimeoutError):
            if n == tries - 1:
                raise
            sleep(5 * (n + 1))


def strip_volatile(text):
    """拿掉提到價錢、時間、公休的句子。回傳（留下的文字, 拿掉幾句）。"""
    text = re.sub(r"<[^>]+>", "", text or "").replace("\r", "")
    parts = re.findall(r"[^。！？\n]+[。！？]?|\n", text)
    keep = [p for p in parts if not VOLATILE.search(p)]
    return re.sub(r"\n{2,}", "\n", "".join(keep)).strip(), len(parts) - len(keep)


def in_box(lat, lng, box):
    return box[0] <= lat <= box[2] and box[1] <= lng <= box[3]


def find_records(obj, key):
    """不管外面包幾層，找出第一個「每筆都有 key」的清單。"""
    stack = [obj]
    while stack:
        x = stack.pop(0)
        if isinstance(x, list):
            if x and isinstance(x[0], dict) and key in x[0]:
                return x
            stack.extend(i for i in x[:3] if isinstance(i, (dict, list)))
        elif isinstance(x, dict):
            stack.extend(v for v in x.values() if isinstance(v, (dict, list)))
    return []


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


# ---------- 台灣觀光署 ----------
def parse_tw(zip_bytes):
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as z:
        for info in sorted(z.infolist(), key=lambda i: -i.file_size):
            if not info.filename.lower().endswith(".json"):
                continue
            if info.file_size > MAX_BYTES:
                raise ValueError("解壓後太大")
            rec = find_records(json.loads(z.read(info).decode("utf-8-sig")), "AttractionID")
            if rec:
                return rec
    raise ValueError("壓縮檔裡找不到景點清單，格式可能改了")


def clean_tw(r):
    """回傳（整理後的資料, 問題清單）。"""
    bad = []
    lat, lng = num(r.get("PositionLat")), num(r.get("PositionLon"))
    if not lat or not lng:
        bad.append("沒有座標"); lat = lng = None
    elif not in_box(lat, lng, TW_BOX):
        bad.append("座標不在台灣"); lat = lng = None
    name = (r.get("AttractionName") or "").strip()
    if not name:
        bad.append("沒有名稱")
    text, cut = strip_volatile(r.get("Description"))
    if len(text) < 20:
        bad.append("介紹太短")
    addr = r.get("PostalAddress") if isinstance(r.get("PostalAddress"), dict) else {}
    return {
        "name": name, "country": "TW", "region": addr.get("City") or "", "town": addr.get("Town") or "",
        "lat": lat, "lng": lng, "geoSrc": "觀光署" if lat else "", "ids": {"tw": r.get("AttractionID")},
        "intro": text, "removedSentences": cut, "website": r.get("WebsiteURL") or "",
        "sources": [{"name": "交通部觀光署 觀光資訊資料庫", "url": "https://data.gov.tw/dataset/7777", "license": "政府資料開放授權條款-第1版"}],
        "checkedAt": today(), "sourceUpdated": r.get("UpdateTime") or ""}, bad


# ---------- 日本：Wikidata＋日文維基百科 ----------
def find_region(iso, expect, get=fetch):
    """用官方地區代碼查維基編號，名稱不一樣就停。"""
    q = f'SELECT ?r ?n WHERE {{ ?r wdt:P300 "{iso}" ; rdfs:label ?n . FILTER(LANG(?n) = "ja") }}'
    b = json.loads(ask_wikidata(q, "查地區", get))["results"]["bindings"]
    names = {x["n"]["value"]: x["r"]["value"].rsplit("/", 1)[-1] for x in b}
    if expect not in names:
        raise ValueError(f"地區對不上：{iso} 查到 {list(names) or '沒有資料'}，不是「{expect}」")
    return names[expect]


def ask_wikidata(q, step, get=fetch):
    """Wikidata 查詢常會暫時忙線（502/504），多等幾次；還是失敗就寫清楚卡在哪一步、花了多久。"""
    t = time.time()
    try:
        return get(WDQS, {"query": q}, accept="application/sparql-results+json", tries=5, wait=30)
    except (urllib.error.URLError, TimeoutError) as e:
        raise RuntimeError(f"Wikidata「{step}」試了 5 次都沒成功，共 {time.time() - t:.0f} 秒，最後是 {type(e).__name__}: {e}") from e


def wikidata_query(qid, limit):
    return f"""SELECT ?item ?ja ?zh ?coord ?links ?page WHERE {{
  {{ SELECT DISTINCT ?item ?links WHERE {{
      ?item wdt:P131* wd:{qid} ; wdt:P1435 [] ; wdt:P625 [] ; wikibase:sitelinks ?links .
      FILTER(?links >= 5) }} ORDER BY DESC(?links) LIMIT {int(limit)} }}
  ?item wdt:P625 ?coord .
  ?page schema:about ?item ; schema:isPartOf <https://ja.wikipedia.org/> .
  OPTIONAL {{ ?item rdfs:label ?ja . FILTER(LANG(?ja) = "ja") }}
  OPTIONAL {{ ?item rdfs:label ?zh . FILTER(LANG(?zh) = "zh-tw") }}
}}"""


def parse_wikidata(data):
    out = {}
    for b in json.loads(data)["results"]["bindings"]:
        v = {k: x["value"] for k, x in b.items()}
        qid = v["item"].rsplit("/", 1)[-1]
        m = re.match(r"Point\(([-\d.]+) ([-\d.]+)\)", v.get("coord", ""))
        if qid in out or not m:
            continue
        out[qid] = {"qid": qid, "ja": v.get("ja", ""), "zh": v.get("zh", ""), "lng": float(m[1]), "lat": float(m[2]),
                    "links": int(v.get("links", 0)),
                    "title": urllib.parse.unquote(v["page"].rsplit("/wiki/", 1)[-1]).replace("_", " ")}
    return list(out.values())


def parse_wiki(data):
    p = json.loads(data)["query"]["pages"][0]
    if p.get("missing"):
        return None
    rev = (p.get("revisions") or [{}])[0]
    return {"title": p["title"], "text": p.get("extract", ""), "rev": rev.get("revid"), "revAt": rev.get("timestamp", "")}


def clean_jp(w, wiki, region):
    bad = []
    if not in_box(w["lat"], w["lng"], JP_BOX):
        bad.append("座標不在日本")
    text, cut = strip_volatile((wiki or {}).get("text", ""))
    if len(text) < 80:
        bad.append("介紹太短")
    url = "https://ja.wikipedia.org/wiki/" + urllib.parse.quote(w["title"].replace(" ", "_"))
    return {
        "name": w["zh"] or w["ja"] or w["title"], "nameLocal": w["ja"] or w["title"], "country": "JP", "region": region,
        "lat": w["lat"], "lng": w["lng"], "geoSrc": "wikidata", "ids": {"wikidata": w["qid"]}, "fame": w["links"],
        "introLocal": text[:6000], "removedSentences": cut, "story": None,
        "sources": [{"name": "Wikidata", "url": f"https://www.wikidata.org/wiki/{w['qid']}", "license": "CC0"},
                    {"name": "日文維基百科", "url": url, "license": "CC BY-SA 4.0", "rev": (wiki or {}).get("rev")}],
        "checkedAt": today()}, bad


# ---------- 執行 ----------
class Report:
    def __init__(self):
        self.lines = []

    def __call__(self, s=""):
        print(s, flush=True); self.lines.append(s)


def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".part"
    with open(tmp, "wb") as f:
        f.write(data if isinstance(data, bytes) else data.encode("utf-8"))
    os.replace(tmp, path)


def jsonl(rows):
    return "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows)


def summarize(say, rows, problems):
    say(f"  整理好 {len(rows)} 筆，其中 {sum(1 for p in problems if p)} 筆有問題")
    cnt = {}
    for p in problems:
        for x in p:
            cnt[x] = cnt.get(x, 0) + 1
    for k, v in sorted(cnt.items(), key=lambda x: -x[1]):
        say(f"    {k}：{v} 筆")
    say(f"  拿掉提到價錢或時間的句子：{sum(r['removedSentences'] for r in rows)} 句")


def run_tw(base, say, get=fetch):
    t = time.time()
    raw = get(TW_URL)
    say(f"  下載 {len(raw) / 1048576:.1f} MB，{time.time() - t:.0f} 秒")
    save(f"{base}/raw/tw/{today()}/Attraction-json.zip", raw)
    rec = parse_tw(raw)
    rows, probs = map(list, zip(*(clean_tw(r) for r in rec)))
    save(f"{base}/clean/tw_places.jsonl", jsonl(rows))
    summarize(say, rows, probs)
    region = {}
    for r in rows:
        region[r["region"] or "（沒寫）"] = region.get(r["region"] or "（沒寫）", 0) + 1
    say("  縣市：" + "、".join(f"{k} {v}" for k, v in sorted(region.items(), key=lambda x: -x[1])[:8]))
    return rows


def run_jp(base, say, limit, get=fetch, sleep=time.sleep):
    t = time.time()
    qid = find_region(*REGION, get=get)
    say(f"  地區確認：{REGION[1]}（{qid}），{time.time() - t:.0f} 秒")
    raw = ask_wikidata(wikidata_query(qid, limit), "找景點", get)
    save(f"{base}/raw/wikidata/{REGION[0]}.json", raw)
    items = parse_wikidata(raw)
    say(f"  {REGION[1]}找到 {len(items)} 個景點，{time.time() - t:.0f} 秒")
    rows, probs, t = [], [], time.time()
    for w in items:
        wiki = None
        try:
            d = get(WIKI, {"action": "query", "format": "json", "formatversion": 2, "prop": "extracts|revisions", "explaintext": 1,
                           "rvprop": "ids|timestamp", "redirects": 1, "titles": w["title"], "maxlag": 5})
            save(f"{base}/raw/wiki/ja/{w['qid']}.json", d)
            wiki = parse_wiki(d)
        except (urllib.error.URLError, KeyError, ValueError, TimeoutError) as e:
            say(f"    {w['title']} 抓不到：{type(e).__name__}")
        r, p = clean_jp(w, wiki, REGION[1])
        rows.append(r); probs.append(p); sleep(1)
    save(f"{base}/clean/jp_places.jsonl", jsonl(rows))
    if rows:
        per = (time.time() - t) / len(rows)
        say(f"  抓介紹平均每個 {per:.1f} 秒，2,300 個約 {per * 2300 / 60:.0f} 分鐘")
        summarize(say, rows, probs)
        got = sum(1 for r in rows if r["introLocal"])
        if got < len(rows) / 2:
            raise RuntimeError(f"維基百科介紹只抓到 {got}/{len(rows)} 個")
    return rows


def main(argv=None, get=fetch, sleep=time.sleep):
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="/data")
    ap.add_argument("--limit", type=int, default=30, help="日本試跑幾個景點")
    ap.add_argument("--only", choices=["tw", "jp"])
    a = ap.parse_args(argv)
    base, say, ok = f"{a.base}/trial", Report(), True
    say(f"景點資料庫 試跑 v{VERSION}　{datetime.datetime.now():%Y-%m-%d %H:%M}")
    for key, title, fn in (("tw", "【台灣】觀光署", lambda: run_tw(base, say, get)),
                           ("jp", "【日本】Wikidata＋維基百科", lambda: run_jp(base, say, a.limit, get, sleep))):
        if a.only and a.only != key:
            continue
        say(); say(title)
        try:
            rows = fn()
            good = [r for r in rows if r["lat"] and len(r.get("intro") or r.get("introLocal") or "") >= 80][:3]
            for r in good:
                say(f"  例：{r['name']}（{r['region']}）{(r.get('intro') or r.get('introLocal'))[:40].strip()}…")
            say("  結果：完成" if rows else "  結果：沒有資料"); ok = ok and bool(rows)
        except Exception as e:                      # 一個來源失敗，另一個照跑
            ok = False
            say(f"  結果：失敗　{type(e).__name__}: {str(e)[:200]}")
    say(); say("全部完成" if ok else "有來源沒成功，請把這份報告傳給 Claude")
    save(f"{a.base}/logs/試跑_最新.txt", "\n".join(say.lines) + "\n")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
