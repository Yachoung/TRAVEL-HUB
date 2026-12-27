# 把 js/lib/geo.js 裡的北海道換成 14 個振興局（使用者 2026-12-27：只去過函館，整個北海道都塗滿太誇張）。
# 來源：國土交通省 國土數值情報（行政區域），由 github.com/smartnews-smri/japan-topography 加工的 N03-21_01_210101.json
#   python3 tools/maps/hokkaido.py <N03-21_01_210101.json>    （重跑 build.py 之後要再跑一次）
import json, os, re, sys
from collections import defaultdict
import shapely
from shapely.geometry import shape, box
from shapely.ops import unary_union, transform
R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); P = R + '/js/lib/geo.js'
NAME = {'石狩': ('01', '札幌・石狩'), '空知': ('02', '岩見澤・空知'), '後志': ('03', '小樽・二世谷・後志'), '胆振': ('04', '登別・洞爺・膽振'), '日高': ('05', '日高'), '渡島': ('06', '函館・渡島'), '檜山': ('07', '江差・檜山'), '上川': ('08', '旭川・富良野・上川'),
        '留萌': ('09', '留萌'), '宗谷': ('10', '稚內・宗谷'), 'オホーツク': ('11', '網走・知床西・鄂霍次克'), '十勝': ('12', '帶廣・十勝'), '釧路': ('13', '釧路'), '根室': ('14', '根室・知床東')}
src = open(P, encoding='utf-8').read(); i = src.index('const G = ') + 10; j = src.index(';\n  if (typeof module', i); G = json.loads(src[i:j]); J = G['J']; x0, y1, s, k = J['p']
by = defaultdict(list)
for f in json.load(open(sys.argv[1], encoding='utf-8'))['features']:
    n = re.sub('(総合)?振興局$', '', f['properties']['N03_002']); g = shape(f['geometry']).buffer(0)
    if n in NAME: by[n].append(g.intersection(box(138, 41, 145.85, 46)))   # 北方四島不畫
keys = list(by); geo = [unary_union(by[n]).buffer(.0015).buffer(-.0015) for n in keys]
geo = [transform(lambda x, y: ((x - x0) * k * s, (y1 - y) * s), g) for g in geo]
for a in range(len(geo)):                                             # 去掉合併時的重疊，共用的邊界才會一致
    for b in range(a): geo[a] = geo[a].difference(geo[b])
geo = shapely.set_precision(shapely.coverage_simplify(geo, 1.6), 1); out = []
for n, g in zip(keys, geo):
    ps = sorted([p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon'], key=lambda p: -p.area)
    rs = [[int(v) for c in p.exterior.coords[:-1] for v in c] for t, p in enumerate(ps) if t == 0 or p.area > 25]
    out.append(['JP-01-' + NAME[n][0], NAME[n][1], rs])
J['r'] = [r for r in J['r'] if not r[0].startswith('JP-01')] + sorted(out)
src = src[:i] + json.dumps(G, ensure_ascii=False, separators=(',', ':')) + src[j:]
src = src.replace('來源：Natural Earth（公共領域） */', '來源：Natural Earth（公共領域）；北海道分區：國土交通省 國土數值情報（行政區域）加工 */', 1)
open(P, 'w', encoding='utf-8').write(src); print(len(src), [(o[0], o[1], len(o[2]), sum(map(len, o[2])) // 2) for o in out])
