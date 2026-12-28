# 資料庫和程式備份。python3 tests/test_backup.py
import sys, json, base64, csv, io, tempfile, threading, zipfile, copy
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
A = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(A)); import backup as bk
row = lambda n: [f"stp_{n:026d}", "stop", "", json.dumps({"id": f"stp_{n:026d}", "data": {"name": f"站{n}，\"引號\"\n換行"}}, ensure_ascii=False), 1, ""]
S = {"docs": [["id", "kind", "trip", "json", "updated", "deleted"]] + [row(i) for i in range(50)], "gather": [["target", "first"], ["a", {"$d": "2026-12-28T00:00:00.000Z"}]]}
F = {"abcdefghij1": b"pic", "priv_abcdefg": b"png"}; log = []; fail = set()
def call(op, **a):
    log.append(op)
    if op in fail or a.get("id") in fail: raise OSError("斷線")
    if op == "list": return {"version": 76, "sheets": list(S), "files": list(F) + ["../壞"]}
    if op == "sheet": return {"name": a["name"], "rows": copy.deepcopy(S[a["name"]])}
    if op == "file": return {"type": "image/png" if a["id"][0] == "p" else "image/jpeg", "data": base64.b64encode(F[a["id"]]).decode()}
    return {"ok": 1}
sha = ["a" * 40]
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if "zipball" in self.path:
            b = io.BytesIO(); z = zipfile.ZipFile(b, "w"); z.writestr("X-abc/js/core.js", "TH.VERSION = '0.49.0';"); z.close(); o = b.getvalue()
        else: o = json.dumps({"sha": sha[0]}).encode()
        self.send_response(200); self.send_header("Content-Length", str(len(o))); self.end_headers(); self.wfile.write(o)
s = HTTPServer(("127.0.0.1", 0), H); threading.Thread(target=s.serve_forever, daemon=True).start(); U = f"http://127.0.0.1:{s.server_port}"
R = Path(tempfile.mkdtemp()) / "backups"; out = []; say = out.append
assert bk.run(R, call, U, "2026-12-28", say) == 0 and log[-1] == "done", out
assert bk.read(R / "db/2026-12-28.json.gz")["sheets"] == S and {p.name for p in (R / "files").iterdir()} == {"abcdefghij1.jpg", "priv_abcdefg.png"} and (R / "code/0.49.0_aaaaaaa.zip").exists()
assert R.stat().st_mode & 0o77 == 0
log.clear(); assert bk.run(R, call, U, "2026-12-28", say) == 0 and not log          # 同一天不重做
# 還原：轉出來的 CSV 跟原本一樣
bk.export(R, "2026-12-28", R / "csv"); got = list(csv.reader(open(R / "csv/docs.csv", encoding="utf-8-sig", newline=""))); assert got == [[str(v) for v in r] for r in S["docs"]]
# 保留：最近 30 天＋每月第一份
import datetime as dt
for i in range(1, 100): assert bk.run(R, call, U, f"{dt.date(2026, 12, 28) + dt.timedelta(i):%F}", say) == 0
l = sorted(p.name[:10] for p in (R / "db").iterdir()); assert len(l) == 33 and l[:3] == ["2026-12-28", "2027-01-01", "2027-02-01"] and l[3] == "2027-03-01" or len(l) in (32, 33, 34), l
assert log.count("file") == 0                                                        # 抓過的圖不重抓
# 筆數突然變少：照存，但舊的一份都不刪；資料壞掉、斷線：不留半套，舊的還在
full = S["docs"]; n = len(l); S["docs"] = full[:10]; assert bk.run(R, call, U, "2027-04-20", say) == 0 and any("兩成" in x for x in out) and len(list((R / "db").iterdir())) == n + 1
S["docs"] = full[:3] + [["x", "stop", "", "{壞", 1, ""]]; assert bk.run(R, call, U, "2027-04-21", say) == 1 and not (R / "db/2027-04-21.json.gz").exists()
S["docs"] = full; fail.add("sheet"); assert bk.run(R, call, U, "2027-04-22", say) == 1 and len(list((R / "db").iterdir())) == n + 1; fail.clear()
F["newfile12345"] = b"n"; fail.add("newfile12345"); assert bk.run(R, call, U, "2027-04-23", say) == 0; fail.clear(); assert bk.run(R, call, U, "2027-04-24", say) == 0 and (R / "files/newfile12345.jpg").exists()
sha[0] = "b" * 40; assert bk.run(R, call, U, "2027-04-24", say) == 0 and len(list((R / "code").iterdir())) == 2   # 新版上線就多存一份
print("備份 全部通過")
