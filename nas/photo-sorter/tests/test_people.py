"""人物分組：python3 tests/test_people.py <公開測試照片資料夾> <模型資料夾>
照片：insightface 的 t1.jpg（六個人）、face_recognition 的 obama*.jpg、biden.jpg（儲存庫不放照片）。沒給就只測分組規則。"""
import json, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
HERE = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(HERE))
import people as pp

# ── 規則：假特徵。40 個人各 25 張，家人長得像（相似度約 0.35）
r = np.random.RandomState(3); fam = r.randn(512); base = [r.randn(512) + .75 * fam for _ in range(40)]
nz = lambda v: v / np.linalg.norm(v)
F, V, who = [], [], []
for p in range(40):
    for j in range(25):
        F.append({"k": f"T|{(j * 40 + p * 7) % 500}", "box": [0, 0, .1, .1], "q": float(r.uniform(.3, 1)), "g": ""}); V.append(nz(nz(base[p]) + r.randn(512) * .036)); who.append(p)
V = np.array(V, np.float32); w = np.array(who); S = V @ V.T
print("同一人平均 %.2f、不同人平均 %.2f" % (S[w[:, None] == w].mean(), S[w[:, None] != w].mean()))
G = pp.Groups(F, V, 0, pp.DEFAULTS); G.assign(); G.merge(set())
of = {}
for f, p in zip(F, who):
    if f["g"]: of.setdefault(f["g"], set()).add(p)
assert all(len(x) == 1 for x in of.values()), "把不同人混在一起"
assert len(of) <= 44, len(of)
for k in {f["k"] for f in F}:
    g = [f["g"] for f in F if f["k"] == k and f["g"]]; assert len(g) == len(set(g))
old = [f["g"] for f in F]                                    # 隔天再加照片：舊編號不變
F2 = F + [{"k": "T|new", "box": [0, 0, .1, .1], "q": .9, "g": ""}]; V2 = np.vstack([V, nz(nz(base[5]) + r.randn(512) * .036)[None].astype(np.float32)])
G2 = pp.Groups(F2, V2, G.nxt, pp.DEFAULTS); G2.assign(); assert [f["g"] for f in F2[:-1]] == old and F2[-1]["g"] == F[5 * 25]["g"]
print("分組規則 通過")

if len(sys.argv) > 2:
    pub, models = Path(sys.argv[1]), Path(sys.argv[2])
    with tempfile.TemporaryDirectory() as t:
        t = Path(t); (t / "state").mkdir(); d = t / "display/旅程/Day1"; d.mkdir(parents=True); items = []
        def add(im, n):
            im.convert("RGB").save(d / f"{n}.jpg", quality=88); items.append({"id": n, "kind": "photo", "file": f"Day1/{n}.jpg", "day": "2026-01-01"})
        def var(name, n):
            im = Image.open(pub / name).convert("RGB")
            for i in range(n):
                j = im.rotate((i - n / 2) * 4, expand=True); j = ImageEnhance.Brightness(j).enhance(.7 + .12 * i); add(j.filter(ImageFilter.GaussianBlur(i % 3 * .6)), f"{Path(name).stem}_{i}")
        var("t1.jpg", 6)
        for n in ("obama", "obama2", "obama3"): var(n + ".jpg", 2)
        var("biden.jpg", 6)
        add(Image.new("RGB", (800, 600), (90, 140, 200)), "sky")
        man = lambda: (t / "display/旅程/manifest.json").write_text(json.dumps({"items": items}))
        man(); cfg = {"state_dir": str(t / "state"), "display_root": str(t / "display"), "model_dir": str(models)}
        import time; s = time.time(); res = pp.run(cfg, t, 10); print(res, "%.2f 秒／張" % ((time.time() - s) / len(items)))
        out = json.loads((t / "state/people_out.json").read_text()); g = json.loads((t / "display/people.json").read_text())["groups"]
        ob = {tuple(out[f"旅程|{n}_{i}"].get("pp", [])) for n in ("obama", "obama2", "obama3") for i in (0, 1)}; bi = {tuple(out[f"旅程|biden_{i}"]["pp"]) for i in range(6)}
        print("組數", len(g), "obama", ob, "biden", bi, "t1", [len(out[f"旅程|t1_{i}"].get("pp", [])) for i in range(6)])
        assert len(g) == 8 and len(ob) == 1 and len(bi) == 1 and not ob & bi and out["旅程|sky"] == {"nf": 0}
        assert "v" not in json.dumps(g[0]["samples"][0].keys().__repr__()) and not list((t / "display").rglob("*.npz"))   # 特徵不上傳
        ids = [x["id"] for x in g]; res = pp.run(cfg, t, 10); assert res["new"] == 0 and ids == [x["id"] for x in json.loads((t / "display/people.json").read_text())["groups"]]
        items[:] = [x for x in items if not x["id"].startswith("biden")]; man(); pp.run(cfg, t, 10); assert len(json.loads((t / "display/people.json").read_text())["groups"]) == 7
        print("真的照片 通過")
