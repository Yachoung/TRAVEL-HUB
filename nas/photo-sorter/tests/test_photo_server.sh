#!/bin/bash
# 照片出口：用真的 nginx 容器＋假的 Tailscale 跑完整設定，再從外面的角度試各種網址。要有 docker 和 nginx:stable-alpine
set -e
SRC=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); REAL=$(command -v docker)
trap '"$REAL" rm -f photo-web photo-gate >/dev/null 2>&1; "$REAL" network rm photo-in photo-out >/dev/null 2>&1; rm -rf "$T"' EXIT
mkdir -p "$T/bin" "$T/nas/display_work/2026京都 大阪/Day1 12-05" "$T/nas/logs"; cp "$SRC"/photo_server.{sh,conf} "$T/nas/"; cd "$T/nas"
printf 'JPGDATA' > "display_work/2026京都 大阪/Day1 12-05/12-05_101500_X-T5_IMG_1 (1).jpg"; head -c 100000 /dev/urandom > "display_work/2026京都 大阪/Day1 12-05/v.mp4"
echo '{"trips":[]}' > display_work/index.json; echo '{"items":[]}' > "display_work/2026京都 大阪/manifest.json"; echo secret > display_work/note.txt; ln -s /etc/passwd "display_work/2026京都 大阪/Day1 12-05/x.jpg"
# 假的 Tailscale：登入要等使用者按網址（用檔案 go1、go2 當作按了）
cat > "$T/bin/docker" <<D
#!/bin/bash
R="$REAL"; cd "$T"
case "\$1" in
  pull) exit 0 ;;
  run) if [[ "\$*" == *tailscaled* ]]; then echo "\$*" > gate.txt; exec "\$R" run -d --name photo-gate --network photo-out nginx:stable-alpine sleep 9999; fi
       if [[ "\$*" == *thumbs.py* ]]; then echo small >> small.txt; exit 0; fi ;;
  exec) if [ "\$2 \$3" = "photo-gate tailscale" ]; then shift 3
    case "\$1" in
      status) if [ -f go1 ]; then s=Running; else s=NeedsLogin; fi; printf '{\n  "Version": "1",\n  "BackendState": "%s",\n  "Self": {\n    "ID": "a",\n    "DNSName": "trip-photos.tail1.ts.net."\n  },\n  "Peer": {\n    "x": {\n      "DNSName": "ds925neo.tail1.ts.net."\n    }\n  }\n}\n' \$s ;;
      up) printf '\nTo authenticate, visit:\n\n\thttps://login.tailscale.com/a/abc\n\n'; until [ -f go1 ]; do sleep .2; done ;;
      funnel) echo "\$*" >> funnel.txt; [ -f go2 ] || printf '\nFunnel is not enabled.\n\n         https://login.tailscale.com/f/funnel?node=n1\n\n'; until [ -f go2 ]; do sleep .2; done ;;
    esac; exit 0; fi ;;
esac
exec "\$R" "\$@"
D
chmod +x "$T/bin/docker"; sed "s#^export PATH=.*#export PATH=$T/bin:\$PATH#" -i photo_server.sh; export PHOTO_NAP=0.3
bash photo_server.sh check; [ ! -e photo-server ]                          # 沒設定過：什麼都不做
N=photo-server/下一步.txt; bash photo_server.sh setup > out.txt 2>&1 & W=$!
wait_for() { for _ in $(seq 100); do grep -q "$1" "$N" 2>/dev/null && return 0; sleep .2; done; echo "沒有等到 $1"; cat out.txt; exit 1; }
wait_for 'tailscale.com/a/abc'; [ ! -f state/nas_images ]; touch "$T/go1"; wait_for 'funnel?node=n1'; touch "$T/go2"; wait $W; grep -q 'Disable key expiry' $N
K=$(cat photo-server/key); [ "$(cat photo-server/設定碼.txt)" = "https://trip-photos.tail1.ts.net#$K" ]; [ "$(stat -c %a photo-server/key)" = 600 ]; [ -f state/nas_images ]; [ -s "$T/small.txt" ]
grep -q 'https=443 http://photo-web:8080' "$T/funnel.txt"; if grep -q "display" "$T/gate.txt"; then echo 照片掛到對外的容器; exit 1; fi
# 從 Tailscale 容器的位置（同一個內部網路）連
cat > "$T/u.js" <<'J'
const c=require('crypto'),[,,k,kind,p,off='600']=process.argv,e=Math.floor(Date.now()/1000)+ +off;
console.log('/'+kind+'/'+e+'/'+c.createHash('md5').update(e+'/'+p+' '+k).digest('base64url')+'/'+p.split('/').map(encodeURIComponent).join('/'));
J
IP=$("$REAL" inspect -f '{{(index .NetworkSettings.Networks "photo-in").IPAddress}}' photo-web); C() { curl -s --noproxy '*' -o "$T/b" -D "$T/h" -w '%{http_code}' "$@"; }
P="2026京都 大阪/Day1 12-05/12-05_101500_X-T5_IMG_1 (1).jpg"; V="2026京都 大阪/Day1 12-05/v.mp4"; U() { echo "http://$IP:8080$(node "$T/u.js" "$K" "$@")"; }
is() { [ "$1" = "$2" ] || { echo "第 ${BASH_LINENO[0]} 行：要 $2、得到 $1"; exit 1; }; }
for z in s m l; do is "$(C "$(U $z "$P")")" 200; is "$(cat "$T/b")" JPGDATA; done; grep -qi 'allow-origin: https://yachoung.github.io' "$T/h"
mkdir -p "thumbs/s/2026京都 大阪/Day1 12-05"; printf TH > "thumbs/s/${P%.jpg}.webp"; is "$(C "$(U s "$P")")" 200; is "$(cat "$T/b")" TH; grep -qi 'image/webp' "$T/h"; is "$(C "$(U l "$P")"; cat "$T/b")" 200JPGDATA
is "$(C -H 'Range: bytes=100-199' "$(U l "$V")")" 206; is "$(stat -c %s "$T/b")" 100; is "$(C "$(U l "$V")?dl=1")" 200; grep -qi 'disposition: attachment' "$T/h"
is "$(C "$(U j index.json)")" 200; is "$(C "$(U j '2026京都 大阪/manifest.json')")" 200
is "$(C "$(U l "$P" -5)")" 404                                              # 過期（nginx 過期也是 404）
is "$(C "$(U l "$P" | sed 's/IMG_1/IMG_2/')")" 404                          # 拿這張的簽章換別張檔名
is "$(C "$(U l "$P" | sed -E 's#/l/[0-9]+#/l/9999999999#')")" 404           # 自己把時間改久一點
is "$(C "$(U j note.txt)")" 404; is "$(C "$(U l '2026京都 大阪/Day1 12-05/x.jpg')")" 404   # 其他檔案、連結檔
is "$(C "$(U l '2026京都 大阪/manifest.json')")" 404; is "$(C "$(U l "$P" | sed 's#/l/#/j/#')")" 404
for x in / /display/ /display/index.json /index.json /thumbs/ /etc/nginx/nginx.conf '/l/../display/index.json'; do is "$(C --path-as-is "http://$IP:8080$x")" 404; done
is "$(C -X POST "$(U l "$P")")" 403; is "$(C "http://$IP:8080/ok")" 200
X=$(U s "$P"); for _ in $(seq 1500); do printf 'url = "%s"\noutput = "/dev/null"\n' "$X"; done > "$T/k"; curl -s --noproxy '*' -Z --parallel-max 20 -K "$T/k" -w '%{http_code}\n' | sort | uniq -c > "$T/r"; grep -q 429 "$T/r" || { cat "$T/r"; echo 沒有限速; exit 1; }
if "$REAL" exec photo-web sh -c 'echo x > /srv/display/index.json' 2>/dev/null; then echo 可以寫入; exit 1; fi
if "$REAL" exec photo-web wget -T 3 -qO /dev/null http://1.1.1.1 2>/dev/null; then echo 連得到外面; exit 1; fi
sleep 1; bash photo_server.sh check | grep -q 正常; "$REAL" rm -f photo-web > /dev/null; bash photo_server.sh check | grep -q 正常; "$REAL" inspect photo-web > /dev/null
O=$(U l "$P"); bash photo_server.sh newkey > /dev/null; IP=$("$REAL" inspect -f '{{(index .NetworkSettings.Networks "photo-in").IPAddress}}' photo-web); is "$(C "http://$IP:8080/${O#*8080/}")" 404; K=$(cat photo-server/key); is "$(C "$(U l "$P")")" 200
bash photo_server.sh off > /dev/null; [ ! -f state/nas_images ]; if "$REAL" inspect photo-web > /dev/null 2>&1; then exit 1; fi
echo "照片出口 全部通過"
