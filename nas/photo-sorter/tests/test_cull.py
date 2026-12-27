"""連拍篩選的分組與取捨（不需要模型）：python3 tests/test_cull.py"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import cull

C = dict(cull.DEFAULTS)
def ph(name, faces=1, closed=0, fs=500.0, gs=800.0, h=0):
    t, src = cull.parse_name(Path(name))
    return cull.Photo(Path(name), t, src, {"dhash": h, "faces": faces, "closed": closed, "face_sharp": fs, "global_sharp": gs}, name)

# 5 張連拍：1 張閉眼、1 張糊 → 只留最好的 1 張，其他移到待刪
g = [ph("12-11_100000_粗勇_A.jpg"), ph("12-11_100001_粗勇_B.jpg", closed=1),
     ph("12-11_100002_粗勇_C.jpg", fs=700), ph("12-11_100003_粗勇_D.jpg", fs=30),
     ph("12-11_100004_粗勇_E.jpg", fs=450)]
groups = cull.groups_for(g, C)
assert len(groups) == 1 and len(groups[0]) == 5
d = {p.name[16]: act for p, act, _ in cull.decide(groups[0], C)}
assert d == {"C": "keep", "A": "delete", "B": "delete", "D": "delete", "E": "delete"}, d
# 第 2 好的閉眼、最好的正常 → 閉眼那張也刪（只留 1）
g2 = cull.groups_for([ph("12-11_110000_粗勇_A.jpg"), ph("12-11_110001_粗勇_B.jpg", closed=1)], C)[0]
assert [a for _, a, _ in sorted(cull.decide(g2, C), key=lambda x: x[0].name)] == ["keep", "delete"]
# 不同人拍的、相隔太久、畫面差很多 → 不同組
assert len(cull.groups_for([ph("12-11_120000_粗勇_A.jpg"), ph("12-11_120001_勇媽_B.jpg")], C)) == 2
assert len(cull.groups_for([ph("12-11_120000_粗勇_A.jpg"), ph("12-11_120025_粗勇_B.jpg")], C)) == 2
# 20 秒內也算；但隔超過 5 秒、入鏡人數不同就分開；慢慢移動鏡頭不會串成一組
assert len(cull.groups_for([ph("12-11_120000_粗勇_A.jpg"), ph("12-11_120010_粗勇_B.jpg")], C)) == 1
assert len(cull.groups_for([ph("12-11_120000_粗勇_A.jpg"), ph("12-11_120010_粗勇_B.jpg", faces=2)], C)) == 2
assert len(cull.groups_for([ph("12-11_120000_粗勇_A.jpg"), ph("12-11_120002_粗勇_B.jpg", h=(1 << 15) - 1), ph("12-11_120004_粗勇_C.jpg", h=(1 << 30) - 1)], C)) == 2
assert len(cull.groups_for([ph("12-11_120000_粗勇_A.jpg"), ph("12-11_120001_粗勇_B.jpg", h=(1 << 30) - 1)], C)) == 2
# 單張閉眼 → 只建議檢查、不刪
assert cull.decide([ph("12-11_130000_粗勇_A.jpg", closed=1)], C)[0][1] == "check"
# 修圖版與 _keep 不參加
assert cull.parse_name(Path("12-11_100000_粗勇_A_edit.jpg")) is None
assert cull.parse_name(Path("12-11_100000_粗勇_A_keep.jpg")) is None
# 同一張存了兩次（IMG_5465、IMG_5465_1 縮小版）：一定留大張的，就算縮小的分數比較高
a, b = ph("08-12_192911_alyzh716_IMG_5465.jpg", fs=200), ph("08-12_192911_alyzh716_IMG_5465_1.jpg", fs=900); a.px, b.px = 12_000_000, 3_100_000
for pair in ([a, b], [b, a]):
    assert {p.name[-10:]: x for p, x, _ in cull.decide(pair, C)} == {"G_5465.jpg": "keep", "5465_1.jpg": "delete"}
# 兩種來源、同一秒、畫面一模一樣 → 同一張；畫面不同的兩個人各拍各的 → 都留
assert len(cull.groups_for([ph("12-07_101313_X-T5_IMG_4790.jpg"), ph("12-07_101313_粗勇_IMG_7141.jpg", h=3)], C)) == 1
assert len(cull.groups_for([ph("12-07_101313_X-T5_IMG_4790.jpg"), ph("12-07_101313_粗勇_IMG_7141.jpg", h=1023)], C)) == 2
print("連拍篩選 通過")
