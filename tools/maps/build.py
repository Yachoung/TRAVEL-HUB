# 產生 js/lib/geo.js（足跡地圖的輪廓）。來源：Natural Earth（公共領域），從 github.com/nvkelso/natural-earth-vector 下載三個 geojson 放在參數指定的資料夾。
#   python3 tools/maps/build.py <資料夾>
import json, math, os, sys
from shapely.geometry import shape, box, Point
from shapely.ops import unary_union
D = sys.argv[1]; R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
load = lambda n: json.load(open(f'{D}/{n}.geojson', encoding='utf-8'))['features']
ZH = {'KOR': '韓國', 'PRK': '北韓', 'TWN': '台灣', 'CHN': '中國', 'CZE': '捷克', 'NZL': '紐西蘭', 'AUS': '澳洲', 'IDN': '印尼', 'MNG': '蒙古', 'MLI': '馬利', 'HRV': '克羅埃西亞', 'TTO': '千里達及托巴哥', 'RWA': '盧安達',
      'PNG': '巴布亞紐幾內亞', 'BFA': '布吉納法索', 'CIV': '象牙海岸', 'USA': '美國', 'GBR': '英國', 'ECU': '厄瓜多', 'CRI': '哥斯大黎加', 'HKG': '香港', 'MAC': '澳門', 'SGP': '新加坡', 'PSX': '巴勒斯坦', 'CYN': '北賽普勒斯', 'ATF': '法屬南部領地', 'MDV': '馬爾地夫', 'MCO': '摩納哥', 'VAT': '梵蒂岡', 'BHR': '巴林', 'MLT': '馬爾他', 'BRN': '汶萊', 'PLW': '帛琉', 'GUM': '關島', 'MNP': '北馬里亞納群島'}
def polys(g): return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']
def path(g, fx, fy, tol, mn, keep=1):
    """投影、簡化成整數座標；太小的島拿掉，但每一塊至少留 keep 個。回傳 [[x,y,x,y…], …]"""
    ps = sorted(polys(g), key=lambda p: -p.area); out = []
    for i, p in enumerate(ps):
        if i >= keep and p.area < mn: continue
        q = p.simplify(tol); q = q if q.geom_type == 'Polygon' and len(q.exterior.coords) > 3 else p
        r = []
        for x, y in q.exterior.coords[:-1]:
            a = [round(fx(x)), round(fy(y))]
            if r[-2:] != a: r += a
        if len(r) < 6: x, y = r[0], r[1]; r = [x - 1, y - 1, x + 2, y - 1, x + 2, y + 2, x - 1, y + 2]
        out.append(r)
    return out
def proj(x0, y1, s, k): return (lambda x: (x - x0) * k * s), (lambda y: (y1 - y) * s)
# 世界：經度 -170～190、緯度 -56～79，寬 1000
w = []; s = 1000 / 360; fx, fy = proj(-170, 79, s, 1); clip = box(-180, -56, 180, 79)
import shapely.affinity as af
for f in load('50m_admin_0_countries'):
    p = f['properties']; c = p['ADM0_A3']
    if c == 'ATA': continue
    g = shape(f['geometry']).buffer(0).intersection(clip)
    west = g.intersection(box(-180, -90, -170, 90)); g = unary_union([g.difference(box(-180, -90, -170, 90)), af.translate(west, 360)]) if not west.is_empty else g   # 俄羅斯東端接到右邊
    if g.is_empty: continue
    big = max(p2.area for p2 in polys(g)); w.append([c, ZH.get(c) or p['NAME_ZHT'] or p['NAME'], path(g, fx, fy, .28, max(.6, big * .004)), {'Asia': 1, 'Europe': 2, 'North America': 3, 'South America': 3, 'Oceania': 4, 'Africa': 5}.get(p['CONTINENT'], 0)])
W = {'w': 1000, 'h': round(fy(-56)), 'p': [-170, 79, round(s, 5), 1], 'r': w}
adm = load('10m_admin_1_states_provinces')
def region(admin, main, height, insets, tol, extra=[]):
    """insets：[經緯度範圍 x0,y0,x1,y1, 放到畫面的 x,y, 縮放倍數]：離本島太遠的地方縮放後放在角落"""
    x0, y0, x1, y1 = main; k = math.cos(math.radians((y0 + y1) / 2)); s = height / (y1 - y0); fx, fy = proj(x0, y1, s, k); out = {}
    ins = [(box(*b), b, ix, iy, m) for b, ix, iy, m in insets]
    for i, n, g in [(f['properties']['iso_3166_2'], f['properties']['name_zht'], shape(f['geometry']).buffer(0)) for f in adm if f['properties']['admin'] == admin] + extra:
        n = n.replace('臺', '台').replace('東京', '東京都') if n in ('東京',) else n.replace('臺', '台'); rs = []
        a = g.intersection(box(*main))
        for b, *_ in ins: a = a.difference(b)
        if not a.is_empty: rs += path(a, fx, fy, tol, max(p.area for p in polys(a)) * .004)
        for b, bb, ix, iy, m in ins:
            q = g.intersection(b)
            if not q.is_empty: gx, gy = proj(bb[0], bb[3], s * m, k); rs += path(q, lambda x: ix + gx(x), lambda y: iy + gy(y), tol / m, max(p.area for p in polys(q)) * .02)
        if rs: out[i] = [i, n, rs]
    return {'w': round((x1 - x0) * k * s), 'h': height, 'p': [x0, y1, round(s, 4), round(k, 5)], 'in': [[*b, ix, iy, m] for b, ix, iy, m in insets], 'r': list(out.values())}
J = region('Japan', (128.4, 30.9, 146.2, 45.7), 1000, [[(126.5, 25.9, 128.6, 27.2), 60, 120, 1.6]], .02)
# Natural Earth 沒有連江縣：用幾個小圓代表南竿、北竿、東引、莒光
matsu = unary_union([Point(x, y).buffer(r) for x, y, r in [(119.93, 26.155, .035), (120.0, 26.225, .035), (120.49, 26.37, .028), (119.94, 25.975, .025)]])
T = region('Taiwan', (119.2, 21.8, 122.1, 25.45), 1000, [[(118.1, 24.3, 118.6, 24.6), 20, 60, 1.4], [(119.85, 25.9, 120.55, 26.45), 255, 40, .85]], .006, [('TW-LIE', '連江縣', matsu)])
js = '/* 足跡地圖輪廓。由 tools/maps/build.py 產生，不要手改。來源：Natural Earth（公共領域） */\n(function (root) {\n  const G = ' + json.dumps({'W': W, 'J': J, 'T': T}, ensure_ascii=False, separators=(',', ':')) + ';\n  if (typeof module !== "undefined") module.exports = G; else root.TH_GEO = G;\n})(typeof window !== "undefined" ? window : globalThis);\n'
open(R + '/js/lib/geo.js', 'w', encoding='utf-8').write(js); print(len(js), len(w), len(J['r']), len(T['r']), J['w'], T['w'], W['h'])
