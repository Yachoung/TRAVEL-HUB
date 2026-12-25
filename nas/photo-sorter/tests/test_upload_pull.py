# 家人從 App 上傳：假後端 → 收件夾 → 結案。python3 tests/test_upload_pull.py
import sys, json, base64, hashlib, hmac, tempfile, threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
A = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(A)); import upload_pull as up
KEY = "k" * 64; sha = lambda b: hashlib.sha256(b).hexdigest(); log = []
F = {"a": ("媽媽", "IMG_1.JPG", [b"x" * 10, b"y" * 5]), "b": ("../壞", "../../evil.jpg", [b"zz"]), "c": ("媽媽", "bad.jpg", [b"q"]), "d": ("媽媽", "x.exe", [b"q"])}
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        a = json.loads(self.rfile.read(int(self.headers["Content-Length"])))["args"]
        assert a["sig"] == hmac.new(KEY.encode(), f"{a['op']}|{a['ts']}|{a['body']}".encode(), hashlib.sha256).hexdigest()
        b = json.loads(a["body"]); r = {}
        if a["op"] == "list": r = {"files": [{"id": i, "by": w, "name": n, "size": sum(map(len, p)), "sha": [sha(x) if i != "c" else "0" * 64 for x in p], "mtime": 1500000000000} for i, (w, n, p) in F.items()]}
        elif a["op"] == "get": r = {"data": base64.b64encode(F[b["id"]][2][b["i"]]).decode()}
        else: log.append((a["op"], b)); [F.pop(i) for i in b.get("ids", [])]
        o = json.dumps({"ok": True, "data": r}).encode(); self.send_response(200); self.send_header("Content-Length", str(len(o))); self.end_headers(); self.wfile.write(o)
s = HTTPServer(("127.0.0.1", 0), H); threading.Thread(target=s.serve_forever, daemon=True).start(); U = f"http://127.0.0.1:{s.server_port}/"
T = Path(tempfile.mkdtemp()); box = T / "收件夾"; box.mkdir(); led = T / "l.json"; say = lambda x: None
assert up.pull(U, KEY, box, led, say) == 2
got = {str(p.relative_to(box)): p for p in box.rglob("*") if p.is_file()}
assert set(got) == {"媽媽/IMG_1.JPG", "壞/evil.jpg"} or len(got) == 2 and all(box in p.resolve().parents for p in got.values()), got
f = got["媽媽/IMG_1.JPG"]; assert f.read_bytes() == b"x" * 10 + b"y" * 5 and int(f.stat().st_mtime) == 1500000000
assert up.pull(U, KEY, box, led, say) == 0          # 不重複下載
f.unlink(); up.settle(U, KEY, box, led, say)         # 已歸檔（離開收件夾）→ 清雲端；還在的只記原因
assert ("done", {"ids": ["a"]}) in log and "a" not in F and "b" in F and any(o == "wait" and b["id"] == "b" for o, b in log), log
n = len(log); up.settle(U, KEY, box, led, say); assert len(log) == n
print("家人上傳 全部通過")
