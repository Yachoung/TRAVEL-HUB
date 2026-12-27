# 產生 js/lib/geo_city.js：日本市區町村輪廓（足跡地圖用，打開日本地圖才載入）。
# 來源：國土交通省 國土數值情報（行政區域），github.com/smartnews-smri/japan-topography 的 s0010/N03-21_XX_210101.json 共 47 個，放在同一個資料夾、改名 01.json～47.json
#   python3 tools/maps/cities.py <資料夾>      座標跟 geo.js 的日本地圖一樣，但放大 4 倍
import json, os, re, sys
from collections import defaultdict
import shapely
from shapely.geometry import shape, box
from shapely.ops import unary_union
from opencc import OpenCC
R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); src = open(R + '/js/lib/geo.js', encoding='utf-8').read(); i = src.index('const G = ') + 10
J = json.loads(src[i:src.index(';\n  if (typeof module', i)])['J']; x0, y1, s, k = J['p']; Z = 4; tw = OpenCC('jp2t').convert
main = box(128.4, 30.9, 146.2, 45.7); ins = [(box(*b[:4]), b) for b in J['in']]
geo, key = [], []
for n in range(1, 48):
    by = defaultdict(list)
    for f in json.load(open(f'{sys.argv[1]}/{n:02d}.json', encoding='utf-8'))['features']:
        p = f['properties']; c, w = p['N03_003'] or '', p['N03_004'] or ''
        if not p['N03_007'] or w == '所属未定地': continue
        city = c if c.endswith('市') and w.endswith('区') else w or c          # 政令市的區併成一個市；東京 23 區分開
        by[city if city == c else c + '|' + city].append((p['N03_007'], shape(f['geometry']).buffer(0)))
    for nm, l in by.items():
        g = unary_union([x[1] for x in l]).buffer(.0004).buffer(-.0004); parts = []
        for b, q in ins:
            h = g.intersection(b)
            if not h.is_empty: parts.append(shapely.transform(h, lambda a, q=q: [[(q[4] + (x - q[0]) * k * s * q[6]) * Z, (q[5] + (q[3] - y) * s * q[6]) * Z] for x, y in a]))
            g = g.difference(b)
        g = g.intersection(main)
        if n == 1: g = g.intersection(box(138, 41, 145.85, 46))
        if not g.is_empty: parts.append(shapely.transform(g, lambda a: [[(x - x0) * k * s * Z, (y1 - y) * s * Z] for x, y in a]))
        if parts: geo.append(unary_union(parts)); key.append((f'{n:02d}', min(x[0] for x in l), tw(nm.split('|')[-1]).replace('臺', '台').replace('澁', '澀')))
tree = shapely.STRtree(geo)
for a, g in enumerate(geo):                                          # 去掉一點點重疊，共用邊界才會一致
    for b in tree.query(g):
        if b < a and geo[b].intersects(geo[a]): geo[a] = geo[a].difference(geo[b])
geo = [unary_union([p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']) for g in geo]
key, geo = zip(*[(q, g) for q, g in zip(key, geo) if not g.is_empty])
geo = shapely.set_precision(shapely.coverage_simplify(list(geo), 2.2), 1); out = defaultdict(list)
for (pref, code, nm), g in zip(key, geo):
    ps = sorted([p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon'], key=lambda p: -p.area)
    if not ps: continue
    rs = []
    for t, p in enumerate(ps):
        if t and p.area < 12: continue
        c = [(int(x), int(y)) for x, y in p.exterior.coords[:-1]]; r = [*c[0]]
        for a, b in zip(c, c[1:]): r += [b[0] - a[0], b[1] - a[1]]     # 只記跟前一點的差，檔案小一半
        rs.append(r)
    out['JP-' + pref].append([code, nm, rs])
js = '/* 日本市區町村輪廓。由 tools/maps/cities.py 產生，不要手改。來源：國土交通省 國土數值情報（行政區域）加工 */\n(function (root) {\n  const C = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n  for (const p in C) C[p].forEach((c) => c[2].forEach((r) => { for (let i = 2; i < r.length; i++) r[i] += r[i - 2]; }));\n  if (typeof module !== "undefined") module.exports = C; else root.TH_CITY = C;\n})(typeof window !== "undefined" ? window : globalThis);\n'
open(R + '/js/lib/geo_city.js', 'w', encoding='utf-8').write(js); print(len(js.encode()), sum(map(len, out.values())))
