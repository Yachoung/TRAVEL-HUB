#!/bin/bash
# 離線地圖：①maps.sh 用假的 docker、curl 跑下載流程 ②nginx 設定用本機的 nginx 試簽章、分段、OPTIONS（沒有 nginx 就只做①）
set -e
SRC=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap '[ -f "$T/ng.pid" ] && kill "$(cat "$T/ng.pid")" 2>/dev/null; rm -rf "$T"' EXIT; mkdir -p "$T/bin" "$T/nas/state"; cp "$SRC"/maps.sh "$T/nas/"; cd "$T/nas"
sed -i "s#^export PATH=.*#export PATH=$T/bin:\$PATH#" maps.sh; export MAPS_NEED_GB=0 MAPS_STOP=
cat > "$T/bin/curl" <<D
#!/bin/bash
echo "\$*" >> $T/curl.txt; n=\$(wc -l < $T/curl.txt); [ "\$n" -ge 2 ]
D
cat > "$T/bin/docker" <<D
#!/bin/bash
echo "\$*" >> $T/docker.txt; o=\$(echo "\$*" | grep -o '/data/[a-z]*\.part'); [[ "\$o" == */kr.part ]] && { echo 'network error' >&2; exit 1; }; printf 'PMTilesDATA' > "maps/\${o#/data/}"
D
chmod +x "$T"/bin/*
bash maps.sh check > out.txt; grep -q 還沒開 out.txt; [ -s maps/jp.pmtiles ]; [ ! -e maps/tw.pmtiles ]; [ "$(wc -l < "$T/docker.txt")" = 1 ]; rm -rf maps; : > "$T/curl.txt"; : > "$T/docker.txt"   # 出口沒開：只抓日本
touch state/nas_images; if bash maps.sh check > out.txt; then echo 有失敗卻回傳成功; cat out.txt "$T/docker.txt"; exit 1; fi
[ "$(cat maps/jp.pmtiles)" = PMTilesDATA ]; [ -s maps/tw.pmtiles ]; [ -s maps/vn.pmtiles ]; [ ! -e maps/kr.pmtiles ]; [ ! -e maps/kr.part ]; grep -q 'kr：下載失敗：network error' out.txt
python3 -c 'import json,glob;[json.load(open(f)) for f in glob.glob("maps/*.geojson")]'; [ "$(wc -l < "$T/curl.txt")" = 2 ]
: > "$T/docker.txt"; bash maps.sh check > out.txt || true; [ "$(wc -l < "$T/docker.txt")" = 1 ]                  # 有的不重抓，只補失敗的
touch -d '70 days ago' maps/tw.pmtiles; : > "$T/docker.txt"; bash maps.sh check > /dev/null || true; grep -q tw.part "$T/docker.txt"
MAPS_NEED_GB=99999999 bash maps.sh now > out.txt || true; grep -q '先不抓' out.txt; [ -s maps/jp.pmtiles ]
if command -v nginx > /dev/null; then
  mkdir -p "$T/srv/maps" "$T/srv/display"; head -c 5000 /dev/urandom > "$T/srv/maps/jp.pmtiles"; echo secret > "$T/srv/maps/jp.log"; chmod -R a+rX "$T"
  sed "s#__KEY__#k1#; s#root /srv;#root $T/srv;#; s#pid /tmp/nginx.pid;#pid $T/ng.pid;#; s#listen 8080#listen 18080#; s#^user root;##" "$SRC/photo_server.conf" | sed "s#__KEY__#k1#g" > "$T/ng.conf"; "$(command -v nginx)" -c "$T/ng.conf"; sleep .5
  S() { printf '%s' "$1/maps/$2.pmtiles k1" | openssl md5 -binary | openssl base64 | tr '+/' '-_' | tr -d '='; }; E=$(( $(date +%s) + 600 )); U="http://127.0.0.1:18080/t/$E/$(S $E jp)/jp.pmtiles"
  C() { /usr/bin/curl -s --noproxy '*' -o "$T/b" -D "$T/h" -w '%{http_code}' "$@"; }; is() { [ "$1" = "$2" ] || { echo "第 ${BASH_LINENO[0]} 行：要 $2、得到 $1"; exit 1; }; }
  is "$(C -H 'Range: bytes=10-109' "$U")" 206; is "$(stat -c %s "$T/b")" 100; cmp "$T/b" <(tail -c +11 "$T/srv/maps/jp.pmtiles" | head -c 100); grep -qi 'expose-headers: ETag' "$T/h"; grep -qi 'allow-origin: https://yachoung.github.io' "$T/h"
  is "$(C -X OPTIONS -H 'Access-Control-Request-Headers: range' "$U")" 204; grep -qi 'allow-headers: range' "$T/h"; is "$(C -X POST "$U")" 404
  is "$(C "${U/jp.pmtiles/tw.pmtiles}")" 404; is "$(C "http://127.0.0.1:18080/t/$E/AAAAAAAAAAAAAAAAAAAAAA/jp.pmtiles")" 404; O=$(( E - 1200 )); is "$(C "http://127.0.0.1:18080/t/$O/$(S $O jp)/jp.pmtiles")" 404; is "$(C http://127.0.0.1:18080/maps/jp.log)" 404
fi
echo "離線地圖 全部通過"
