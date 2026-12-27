# 產生 js/lib/geo_states.js：各國的州、縣名稱（只有名字，沒有輪廓）。python3 tools/maps/states.py ne_10m_admin_1_states_provinces.geojson
# 來源：Natural Earth（公共領域）。英、法、義、西的縣太細，改用大家旅遊常說的大區。
import json,sys,collections,os
from opencc import OpenCC
cc=OpenCC('s2twp');c=collections.defaultdict(list)
FIX={'盧塞恩州':'琉森州','夫里堡':'弗里堡州','薩爾茨堡州':'薩爾斯堡邦','下奧地利州':'下奧地利邦','克恩頓州':'克恩頓邦','布林根蘭州':'布爾根蘭邦','加利福尼亞州':'加州','德克薩斯州':'德州','首爾':'首爾特別市'}   # 台灣常用的說法
BIG={'GBR':'大倫敦 東南英格蘭 西南英格蘭 東英格蘭 東密德蘭 西密德蘭 約克郡 西北英格蘭 東北英格蘭 湖區 蘇格蘭高地 蘇格蘭低地 威爾斯 北愛爾蘭','FRA':'法蘭西島 普羅旺斯-阿爾卑斯-蔚藍海岸 奧弗涅-隆河-阿爾卑斯 大東部（亞爾薩斯） 諾曼第 布列塔尼 羅亞爾河谷 羅亞爾河地區 新亞奎丹 奧克西塔尼 上法蘭西 勃根地-弗朗什-孔泰 科西嘉','ITA':'托斯卡尼 拉齊奧 威尼托 倫巴底 皮埃蒙特 利古里亞 坎帕尼亞 普利亞 西西里 薩丁尼亞 艾米利亞-羅馬涅 翁布里亞 馬爾凱 阿布魯佐 特倫提諾-上阿迪杰 弗留利-威尼斯朱利亞 奧斯塔谷 卡拉布里亞 巴西利卡塔 莫利塞','ESP':'加泰隆尼亞 馬德里自治區 安達魯西亞 瓦倫西亞自治區 巴斯克 加利西亞 卡斯提亞-雷昂 卡斯提亞-拉曼查 阿拉貢 納瓦拉 拉里奧哈 坎塔布里亞 阿斯圖里亞斯 艾斯特雷馬杜拉 莫夕亞 巴利亞利群島 加那利群島'}
for f in json.load(open(sys.argv[1],encoding='utf-8'))['features']:
    p=f['properties'];n=(p.get('name_zht') or p.get('name') or '').strip();k=p['adm0_a3']
    if n and k not in('JPN','TWN') and k not in BIG and '、' not in n:
        n=cc.convert(n).replace('裡','里');n=FIX.get(n,n)
        if n not in c[k]:c[k].append(n)
out={k:'、'.join(sorted(v)) for k,v in sorted(c.items()) if len(v)>1};out.update({k:v.replace(' ','、') for k,v in BIG.items()})
dst=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../js/lib/geo_states.js')
open(dst,'w',encoding='utf-8').write('/* 各國的州、縣名稱。由 tools/maps/states.py 產生，不要手改。來源：Natural Earth（公共領域） */\nwindow.TH_STATES = '+json.dumps(out,ensure_ascii=False,separators=(',',':'))+';\n')
print(len(out),os.path.getsize(dst));print(out['CHE'],'\n',out['AUT'],'\n',out['KOR'],'\n',out['USA'][:200])
