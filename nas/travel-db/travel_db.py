#!/usr/bin/env python3
"""景點資料庫：抓公開資料、整理、檢查。只用 Python 內建套件。

試跑（預設）：每個來源只抓一小批，輸出到 trial/，不影響正式資料。
全日本（--full）：47 都道府縣一個一個做，輸出到 full/。中斷或時間到都可以再跑一次，會從沒做完的接著做。
規則（旅行程式規則書）：
- 只留歷史、人文、自然、座標這類不太會變的資料。
- 票價、營業時間、公休、交通時刻一律不進整理版，只留在 raw 原檔。
- 每筆都要有來源、授權、查證日期；找不到就留空，不猜。
"""
import argparse, datetime, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request, zipfile

VERSION = "0.2.2"
UA = f"TravelHubBot/{VERSION} (https://github.com/Yachoung/TRAVEL-HUB; personal family use) python-urllib"
MAX_BYTES = 500 * 1024 * 1024          # 單次最多 500 MB
TW_URL = "https://media.taiwan.net.tw/XMLReleaseAll_public/v2.0/Zh_tw/Attraction-json.zip"
WDQS = "https://query.wikidata.org/sparql"
WIKI = "https://ja.wikipedia.org/w/api.php"
REGION = ("JP-26", "京都府")            # 試跑地區（ISO 3166-2 代碼）；查到後會核對名稱
PREFS = ("北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 "
         "山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 "
         "徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県").split()
REGIONS = [(f"JP-{i:02d}", n) for i, n in enumerate(PREFS, 1)]     # ISO 3166-2:JP 的順序就是 01～47
# 類型「整個名稱」是這些才算行政區；「村落」「博物館」「重要伝統的建造物群保存地区」不算
ADMIN_TYPE = re.compile(r"(日本の)?(都道府県|都|道|府|県|市|町|村|郡|区|特別区|行政区|市町村|市区町村|基礎自治体|地方公共団体|普通地方公共団体"
                        r"|政令指定都市|中核市|施行時特例市|特例市|都道府県庁所在地|支庁|振興局|総合振興局|廃止市町村|かつての市町村|町丁|大字|字|行政区画)")
LANDFORM = re.compile(r"(山|岳|峰|峠|崎|岬|島|浜|海岸|滝|湖|沼|渓|峡|谷|高原|温泉)$")
ADMIN_NAME = re.compile(r".{1,5}[都道府県市区町村郡]")            # 只用來提醒，不自動排除（例：博物館明治村）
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


def find_regions(regions, get=fetch):
    """一次查完所有地區代碼。回傳 {代碼: 維基編號}；名稱對不上的不放進去。"""
    q = 'SELECT ?iso ?r ?n WHERE { ?r wdt:P300 ?iso ; rdfs:label ?n . FILTER(STRSTARTS(?iso, "JP-")) FILTER(LANG(?n) = "ja") }'
    b = json.loads(ask_wikidata(q, "查全部地區", get))["results"]["bindings"]
    got = {(x["iso"]["value"], x["n"]["value"]): x["r"]["value"].rsplit("/", 1)[-1] for x in b}
    return {iso: got[(iso, name)] for iso, name in regions if (iso, name) in got}


def admin_reason(w, region_qid=""):
    """是行政區（不是景點）就回傳原因，不是就回傳空字串。"""
    if w["qid"] == region_qid:
        return "查詢的地區自己"
    if w["ja"] in PREFS or w["title"] in PREFS:
        return "都道府縣"
    if w.get("code"):
        return "有行政區代碼"
    t = [x for x in w.get("types", []) if ADMIN_TYPE.fullmatch(x)]
    if LANDFORM.search(w["ja"]):          # 高野山、吉野山、稲村ヶ崎：同時是地名和景點，只有「大字／町丁」不排除
        t = [x for x in t if x not in ("町丁", "大字", "字")]
    return f"類型是「{t[0]}」" if t else ""


def drop_admin(items, region_qid, say):
    keep, out = [], []
    for w in items:
        why = admin_reason(w, region_qid)
        (out if why else keep).append((w, why))
    if out:
        say("    排除行政區：" + "、".join(f"{w['ja'] or w['title']}（{why}）" for w, why in out))
    odd = [w["ja"] for w, _ in keep if ADMIN_NAME.fullmatch(w["ja"])]
    if odd:
        say("    名稱像行政區但有保留，請看一下：" + "、".join(odd))
    return [w for w, _ in keep]


def list_query(qid, limit, min_links=5):
    """第 1 步：只找出有哪些景點（編號、幾種語言）。"""
    return f"""SELECT DISTINCT ?item ?links WHERE {{
  ?item wdt:P131* wd:{qid} ; wdt:P1435 [] ; wdt:P625 [] ; wikibase:sitelinks ?links .
  FILTER(?links >= {int(min_links)} && ?item != wd:{qid})
}} ORDER BY DESC(?links) LIMIT {int(limit)}"""


def detail_query(qids):
    """第 2 步：用編號查名稱、座標、日文頁面、類型。分開查才不會逾時（12/22 合在一起查，北海道、岩手一直回 500）。"""
    return f"""SELECT ?item ?ja ?zh ?coord ?links ?page ?type ?code WHERE {{
  VALUES ?item {{ {' '.join('wd:' + q for q in qids)} }}
  ?item wdt:P625 ?coord ; wikibase:sitelinks ?links .
  ?page schema:about ?item ; schema:isPartOf <https://ja.wikipedia.org/> .
  OPTIONAL {{ ?item rdfs:label ?ja . FILTER(LANG(?ja) = "ja") }}
  OPTIONAL {{ ?item rdfs:label ?zh . FILTER(LANG(?zh) = "zh-tw") }}
  OPTIONAL {{ ?item wdt:P31 ?t . ?t rdfs:label ?type . FILTER(LANG(?type) = "ja") }}
  OPTIONAL {{ ?item wdt:P300|wdt:P429 ?code }}
}}"""


BATCH = 50                             # 第 2 步一次查幾個


def find_items(qid, limit, min_links, step, get=fetch, sleep=time.sleep):
    """兩步查完，回傳跟單次查詢一樣格式的 JSON（bytes），依語言數由多到少。"""
    b = json.loads(ask_wikidata(list_query(qid, limit, min_links), step, get))["results"]["bindings"]
    ids = list(dict.fromkeys(x["item"]["value"].rsplit("/", 1)[-1] for x in b))
    rows = []
    for i in range(0, len(ids), BATCH):
        sleep(2)
        d = ask_wikidata(detail_query(ids[i:i + BATCH]), f"{step}的名稱 {i + 1}～{min(i + BATCH, len(ids))}", get)
        rows += json.loads(d)["results"]["bindings"]
    order = {q: n for n, q in enumerate(ids)}
    rows.sort(key=lambda r: order.get(r["item"]["value"].rsplit("/", 1)[-1], 9999))
    return json.dumps({"listed": len(ids), "results": {"bindings": rows}}, ensure_ascii=False).encode("utf-8")


def parse_wikidata(data):
    out = {}
    for b in json.loads(data)["results"]["bindings"]:
        v = {k: x["value"] for k, x in b.items()}
        qid = v["item"].rsplit("/", 1)[-1]
        m = re.match(r"Point\(([-\d.]+) ([-\d.]+)\)", v.get("coord", ""))
        if not m:
            continue
        if qid in out:                                # 同一個景點有好幾種類型，會分成好幾列
            if v.get("type") and v["type"] not in out[qid]["types"]:
                out[qid]["types"].append(v["type"])
            out[qid]["code"] = out[qid]["code"] or v.get("code", "")
            continue
        out[qid] = {"qid": qid, "ja": v.get("ja", ""), "zh": v.get("zh", ""), "lng": float(m[1]), "lat": float(m[2]),
                    "links": int(v.get("links", 0)), "types": [v["type"]] if v.get("type") else [], "code": v.get("code", ""),
                    "title": urllib.parse.unquote(v["page"].rsplit("/wiki/", 1)[-1]).replace("_", " ")}
    return list(out.values())


def parse_wiki(data):
    p = json.loads(data)["query"]["pages"][0]
    if p.get("missing"):
        return None
    rev = (p.get("revisions") or [{}])[0]
    return {"title": p["title"], "text": p.get("extract", ""), "rev": rev.get("revid"), "revAt": rev.get("timestamp", "")}


def get_wiki(title, get=fetch, sleep=time.sleep, tries=4):
    """抓一篇介紹。維基忙線時會回「成功但內容是錯誤」，要等一下再抓，不能當成抓到了。"""
    for n in range(tries):
        d = get(WIKI, {"action": "query", "format": "json", "formatversion": 2, "prop": "extracts|revisions", "explaintext": 1,
                       "rvprop": "ids|timestamp", "redirects": 1, "titles": title, "maxlag": 5})
        err = json.loads(d).get("error")
        if not err:
            return d
        if n < tries - 1:
            sleep(15 * (n + 1))
    raise ValueError(f"維基百科回覆 {err.get('code')}")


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
        "lat": w["lat"], "lng": w["lng"], "geoSrc": "wikidata", "ids": {"wikidata": w["qid"]}, "fame": w["links"], "types": w.get("types", []),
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
    raw = find_items(qid, limit, 5, "找景點", get, sleep)
    save(f"{base}/raw/wikidata/{REGION[0]}.json", raw)
    items = drop_admin(parse_wikidata(raw), qid, say)
    say(f"  {REGION[1]}找到 {len(items)} 個景點，{time.time() - t:.0f} 秒")
    rows, probs, t = [], [], time.time()
    for w in items:
        wiki = None
        try:
            d = get_wiki(w["title"], get, sleep)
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


# ---------- 全日本 ----------
def stop_time(now, hours):
    """最多跑幾小時；03:00 是照片整理，02:50 前要停。清晨開始的，07:00 前停。"""
    end = now + datetime.timedelta(hours=hours)
    cut = now.replace(hour=2, minute=50, second=0, microsecond=0)
    if now >= cut:
        cut = now.replace(hour=7, minute=0, second=0, microsecond=0) if now.hour < 7 else cut + datetime.timedelta(days=1)
    return min(end, cut)


def fresh(path, days):
    return os.path.exists(path) and time.time() - os.path.getmtime(path) < days * 86400


def load(path):
    with open(path, "rb") as f:
        return f.read()


def read_jsonl(path):
    return [json.loads(x) for x in load(path).decode("utf-8").split("\n") if x]


def merge_regions(base, regions):
    """各縣合成一份。跨縣的景點（例如富士山）只留一筆，縣市都記下來。"""
    out, dup = {}, 0
    for iso, name in regions:
        p = f"{base}/clean/jp/{iso}.jsonl"
        for r in read_jsonl(p) if os.path.exists(p) else []:
            k = r["ids"]["wikidata"]
            if k in out:
                dup += 1; out[k]["regions"].append(name)
            else:
                out[k] = dict(r, regions=[name])
    rows = sorted(out.values(), key=lambda r: -r["fame"])
    save(f"{base}/clean/jp_places.jsonl", jsonl(rows))
    return rows, dup


def do_region(base, say, iso, name, qid, a, get, sleep, late):
    """做一個縣。回傳 "done"＝做完、"part"＝少幾個或時間到（下次補）、"bad"＝幾乎都抓不到。"""
    raw_path = f"{base}/raw/wikidata/{iso}_{a.min_links}_{a.max}.json"
    if fresh(raw_path, 30):
        raw = load(raw_path)
    else:
        raw = find_items(qid, a.max, a.min_links, f"找{name}的景點", get, sleep)
        parse_wikidata(raw); save(raw_path, raw); sleep(5)
    found = parse_wikidata(raw)
    items = drop_admin(found, qid, say)
    rows, probs, miss = [], [], []
    for w in items:
        if late():
            say(f"  {name}：做到 {len(rows)}/{len(items)}，時間到，下次接著做"); return "part"
        p, wiki = f"{base}/raw/wiki/ja/{w['qid']}.json", None
        try:
            if fresh(p, 90):
                wiki = parse_wiki(load(p))
            else:
                d = get_wiki(w["title"], get, sleep); wiki = parse_wiki(d); save(p, d); sleep(1)
        except (urllib.error.URLError, KeyError, IndexError, ValueError, TimeoutError) as e:
            miss.append(f"{w['title']}（{type(e).__name__}）"); sleep(5)
            if len(miss) >= 10 and len(miss) > len(rows) / 2:
                break
            continue
        r, bad = clean_jp(w, wiki, name)
        rows.append(r); probs.append(bad)
    if rows or not items:
        save(f"{base}/clean/jp/{iso}.jsonl", jsonl(rows))
    if miss:
        say(f"  {name}：{len(rows)} 個，另外 {len(miss)} 個抓不到（{'、'.join(miss[:3])}），下次再補")
        return "bad" if len(miss) > len(rows) else "part"
    say(f"  {name}：{len(rows)} 個" + (f"，{sum(1 for x in probs if x)} 個有問題" if any(probs) else "")
        + (f"　⚠ 到達上限 {a.max}，後面的沒收" if json.loads(raw).get("listed", len(found)) >= a.max else ""))
    return "done"


def run_full(a, say, get=fetch, sleep=time.sleep, now=datetime.datetime.now):
    base, start = f"{a.base}/full", now()
    end = stop_time(start, a.hours)
    log = lambda: save(f"{a.base}/logs/全日本_最新.txt", "\n".join(say.lines) + "\n")
    want = [r for r in REGIONS if not a.regions or r[0] in a.regions.split(",")]
    if not want:
        raise ValueError(f"看不懂地區 {a.regions}，要寫成 JP-37,JP-38")
    say(f"景點資料庫 全日本 v{VERSION}　{start:%Y-%m-%d %H:%M} 開始，最晚跑到 {end:%m-%d %H:%M}"); log()
    state_path = f"{base}/state.json"
    state = json.loads(load(state_path)) if os.path.exists(state_path) else {}
    rule = f"{VERSION}/{a.min_links}/{a.max}"         # 規則或上限改了就重新整理（原檔還在，不用重抓）
    done = lambda iso: state.get(iso) == rule and os.path.exists(f"{base}/clean/jp/{iso}.jsonl")
    todo = [r for r in want if not done(r[0])]
    if len(todo) < len(want):
        say(f"  之前已經做完 {len(want) - len(todo)} 個縣，這次做剩下的 {len(todo)} 個")
    bad_row = 0
    try:
        qids = find_regions(todo, get) if todo else {}
        for iso, name in todo:
            if now() >= end:
                say("  時間到，先停"); break
            if iso not in qids:
                say(f"  {name}：地區對不上（{iso}），跳過"); log(); continue
            try:
                ok = do_region(base, say, iso, name, qids[iso], a, get, sleep, lambda: now() >= end)
                bad_row = bad_row + 1 if ok == "bad" else 0
                if ok == "done":
                    state[iso] = rule; save(state_path, json.dumps(state))
            except Exception as e:                  # 一個縣失敗，其他縣照做
                bad_row += 1; say(f"  {name}：失敗　{type(e).__name__}: {str(e)[:200]}")
            log()
            if bad_row >= 3:
                say("  連續 3 個縣沒成功，對方可能在忙，先停，不一直打擾"); break
    except Exception as e:
        say(f"  失敗　{type(e).__name__}: {str(e)[:200]}")
    rows, dup = merge_regions(base, REGIONS)
    left = [n for iso, n in want if not done(iso)]
    say(); say(f"目前合計 {len(rows)} 個景點（跨縣重複合併 {dup} 個），用了 {(now() - start).total_seconds() / 60:.0f} 分鐘")
    if rows:
        short = sum(1 for r in rows if len(r["introLocal"]) < 80)
        say(f"  介紹太短：{short} 個；座標不在日本：{sum(1 for r in rows if not in_box(r['lat'], r['lng'], JP_BOX))} 個")
        say("  例：" + "、".join(f"{r['name']}（{'・'.join(r['regions'])}）" for r in rows[:5]))
    say("全部完成" if not left else f"還有 {len(left)} 個縣沒做完：{'、'.join(left)}。再執行一次會接著做")
    log()
    return 0 if not left else 1


def main(argv=None, get=fetch, sleep=time.sleep, now=datetime.datetime.now):
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="/data")
    ap.add_argument("--limit", type=int, default=30, help="日本試跑幾個景點")
    ap.add_argument("--only", choices=["tw", "jp"])
    ap.add_argument("--full", action="store_true", help="全日本 47 都道府縣")
    ap.add_argument("--regions", default="", help="只做這些縣，例如 JP-37,JP-38")
    ap.add_argument("--hours", type=float, default=6, help="最多跑幾小時")
    ap.add_argument("--min-links", type=int, default=5, help="至少有幾種語言的維基條目")
    ap.add_argument("--max", type=int, default=400, help="每個縣最多幾個")
    a = ap.parse_args(argv)
    if a.full:
        return run_full(a, Report(), get, sleep, now)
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
