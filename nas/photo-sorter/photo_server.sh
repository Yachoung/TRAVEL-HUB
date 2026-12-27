#!/bin/bash
# 旅行照片出口：讓 App 直接看 NAS 上的照片（使用者 2026-12-25 同意開放，只有照片、唯讀）。
#   bash photo_server.sh setup   第一次設定（任務排程，使用者 root，執行一次）。要你做的事寫在 photo-server/下一步.txt
#   bash photo_server.sh check   每天整理照片時自動檢查、每兩週更新一次；沒設定過就什麼都不做
#   bash photo_server.sh newkey  換新密鑰：所有已經發出去的照片網址馬上失效，要把新的設定碼再貼一次
#   bash photo_server.sh off     馬上關掉，外面就看不到（照片不受影響）；setup 可以再開
# 兩個容器：photo-web（nginx，沒有對外網路，只掛展示版和小圖、唯讀）、photo-gate（Tailscale，自己的身分，碰不到 DSM 和照片檔）
export PATH=/usr/local/bin:/usr/bin:/bin:$PATH
cd "$(dirname "$0")" || exit 1
S=photo-server; NOTE="$S/下一步.txt"; NAME=${PHOTO_NAME:-trip-photos}
WEB_IMG=nginx:stable-alpine; GATE_IMG=tailscale/tailscale:stable
WAIT=${PHOTO_WAIT:-1200}; NAP=${PHOTO_NAP:-5}
ts() { docker exec photo-gate tailscale "$@"; }
say() { printf '%s\n' "$*" | tee "$NOTE"; }
up() { [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" = true ]; }

shown() { [ -d display_work ] && echo display_work || echo display; }
start_web() {
  mkdir -p thumbs/s thumbs/m maps
  ( umask 077; k=$(cat "$S/key"); while IFS= read -r l; do printf '%s\n' "${l//__KEY__/$k}"; done < photo_server.conf > "$S/nginx.conf" )
  docker rm -f photo-web >/dev/null 2>&1
  docker run -d --name photo-web --restart unless-stopped --network photo-in --memory 128m --pids-limit 64 \
    --read-only --tmpfs /tmp --cap-drop ALL --cap-add SETUID --cap-add SETGID --security-opt no-new-privileges \
    -v "$PWD/$S/nginx.conf":/etc/nginx/nginx.conf:ro -v "$PWD/$(shown)":/srv/display:ro -v "$PWD/thumbs":/srv/thumbs:ro -v "$PWD/maps":/srv/maps:ro \
    "$WEB_IMG" nginx -g 'daemon off;' >/dev/null
}
start_gate() {
  mkdir -p "$S/tailscale"; chmod 700 "$S/tailscale"
  docker rm -f photo-gate >/dev/null 2>&1
  docker run -d --name photo-gate --restart unless-stopped --network photo-out --memory 256m --pids-limit 256 \
    --cap-drop ALL --security-opt no-new-privileges -v "$PWD/$S/tailscale":/var/lib/tailscale \
    "$GATE_IMG" tailscaled --tun=userspace-networking --statedir=/var/lib/tailscale --socket=/var/run/tailscale/tailscaled.sock >/dev/null \
    && docker network connect photo-in photo-gate
}
nets() {
  docker network inspect photo-in >/dev/null 2>&1 || docker network create --internal photo-in >/dev/null || return 1
  docker network inspect photo-out >/dev/null 2>&1 || docker network create photo-out >/dev/null
}
web_ok() { local i; for i in 1 2 3 4 5 6; do [ "$(docker exec photo-web wget -qO- http://127.0.0.1:8080/ok 2>/dev/null)" = ok ] && return 0; sleep "$NAP"; done; return 1; }
# 真的拿一張照片試：有簽章看得到、沒簽章看不到
try_photo() {
  local f e s u i
  f=$(cd "$(shown)" && find . -type f -name '*.jpg' ! -path '*/@eaDir/*' ! -name '.*' | head -n 1); f=${f#./}
  [ -n "$f" ] || { echo "展示版裡還沒有照片"; return 1; }
  e=$(( $(date +%s) + 600 ))
  s=$(printf '%s' "$e/$f $(cat "$S/key")" | openssl md5 -binary | openssl base64 | tr '+/' '-_' | tr -d '=')
  u=$(printf '%s' "$f" | od -An -v -tx1 | tr -d '\n' | sed 's/ /%/g; s/%2f/\//g')
  docker exec photo-web wget -qO /dev/null "http://127.0.0.1:8080/l/$e/$s/$u" || { echo "照片讀不到"; return 1; }
  for i in "$f" display/"$f" index.json j/"$e"/AAAAAAAAAAAAAAAAAAAAAA/index.json; do
    docker exec photo-web wget -qO /dev/null "http://127.0.0.1:8080/$i" 2>/dev/null && { echo "沒有簽章也看得到，不可以開放"; return 1; }
  done
  ! docker exec photo-web wget -qO /dev/null "http://127.0.0.1:8080/l/$e/AAAAAAAAAAAAAAAAAAAAAA/$u" 2>/dev/null || { echo "沒有簽章也看得到，不可以開放"; return 1; }
}
state() { ts status --json 2>/dev/null | sed -n 's/^  "BackendState": "\([^"]*\)".*/\1/p' | head -n 1; }
domain() { ts status --json 2>/dev/null | sed -n '/^  "Self": {/,/^  }/s/^    "DNSName": "\([^"]*\)\.",*$/\1/p' | head -n 1; }
# 執行指令，過程中 Tailscale 給的網址寫到「下一步」，等使用者按完
ask_link() { # 說明 指令…
  local msg=$1 out="$S/.out" pid t0 link old=; shift
  : > "$out"; t0=$(date +%s); "$@" > "$out" 2>&1 & pid=$!
  while kill -0 "$pid" 2>/dev/null; do
    link=$(grep -o 'https://login\.tailscale\.com/[^ ]*' "$out" | head -n 1)
    [ -n "$link" ] && [ "$link" != "$old" ] && { old=$link; say "$msg"$'\n\n'"$link"$'\n\n'"按完等一分鐘，再打開這個檔案看下一步。"; }
    [ $(( $(date +%s) - t0 )) -gt "$WAIT" ] && { kill "$pid" 2>/dev/null; say "等太久了（$((WAIT / 60)) 分鐘），請再執行一次 Photo server。"; return 1; }
    sleep "$NAP"
  done
  wait "$pid"
}
setup() {
  local d i
  mkdir -p "$S" state; chmod 700 "$S/tailscale" 2>/dev/null
  say "準備中，約 1～3 分鐘後再打開這個檔案。"
  [ -s "$S/key" ] || ( umask 077; openssl rand -hex 32 > "$S/key" )
  nets && docker pull -q "$WEB_IMG" >/dev/null && docker pull -q "$GATE_IMG" >/dev/null || { say "下載程式失敗，請確認網路後再執行一次。"; return 1; }
  start_web && web_ok || { say "照片程式開不起來，請把 photo-server/錯誤.txt 給 Claude 看。"; docker logs photo-web > "$S/錯誤.txt" 2>&1; return 1; }
  i=$(try_photo) || { say "自我檢查沒過：$i。還沒有對外開放。"; return 1; }
  up photo-gate || start_gate || { say "Tailscale 開不起來。還沒有對外開放。"; return 1; }
  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do [ -n "$(state)" ] && break; sleep "$NAP"; done
  if [ "$(state)" != Running ]; then
    ask_link "第 1 步：打開下面的網址，用你原本的 Tailscale 帳號登入，按 Connect。" ts up --hostname="$NAME" --accept-dns=false --accept-routes=false || return 1
  fi
  ask_link "第 2 步：打開下面的網址，按同意開啟 Funnel（只開放照片這一個）。" ts funnel --bg --yes --https=443 http://photo-web:8080 || { say "Funnel 沒有開成功：$(tail -n 3 "$S/.out")"; return 1; }
  d=$(domain); [ -n "$d" ] || { say "找不到照片網址，請再執行一次。"; return 1; }
  date +%s > state/nas_images
  code "$d"
  say "NAS 這邊完成了。

第 3 步：打開 Tailscale 後台 https://login.tailscale.com/admin/machines ，找到 $NAME，按右邊的「…」→ Disable key expiry。沒按的話大約半年後照片會突然看不到。

第 4 步：打開同一個資料夾的「設定碼.txt」，整行複製，貼到 App「我」→ 管理員設定 →「照片放在 NAS」。設定碼跟密碼一樣，不要貼到對話裡。兩天後會自動刪掉。

外面能不能連，貼好後在 App 裡看得到照片就是成功。"
  rm -f "$S/.out"
  [ -n "$(docker ps -q -f name=photo-sorter-)" ] || small
}
small() {
  docker run --rm --name photo-sorter-thumbs --memory 512m --cpu-shares 128 --network none -e TZ=Asia/Taipei -e SORTER_STOP \
    -v "$PWD":/app -v "$PWD/$(shown)":/app/display:ro photo-sorter:1 nice -n 10 python /app/thumbs.py "$@"
}
check() {
  [ -f state/nas_images ] || return 0
  find "$S" -maxdepth 1 -name '設定碼.txt' -mmin +2880 -delete
  nets
  local a b
  # 對外的程式要保持新版：每兩週更新一次，抓不到就沿用
  if [ -z "$(find "$S/pulled" -mtime -14 2>/dev/null)" ] && docker pull -q "$WEB_IMG" >/dev/null && docker pull -q "$GATE_IMG" >/dev/null; then
    touch "$S/pulled"
    a=$(docker inspect -f '{{.Image}}' photo-gate 2>/dev/null); b=$(docker image inspect -f '{{.Id}}' "$GATE_IMG")
    [ "$a" = "$b" ] || start_gate
    start_web
  fi
  up photo-gate || start_gate; up photo-web && web_ok || start_web
  # 展示版資料夾換過（第一次建立 display_work）就要重掛
  docker inspect -f '{{range .Mounts}}{{.Source}} {{end}}' photo-web | grep -qF "$PWD/$(shown) " || start_web
  # 舊的設定沒有地圖資料夾，或設定檔更新過：重開一次
  { docker inspect -f '{{range .Mounts}}{{.Source}} {{end}}' photo-web | grep -qF "$PWD/maps " && [ ! photo_server.conf -nt "$S/nginx.conf" ]; } || start_web
  a=$(web_ok && try_photo) && echo "照片出口正常（$(state)）" || { echo "照片出口有問題：$a"; return 1; }
}
code() { ( umask 027; printf 'https://%s#%s\n' "$1" "$(cat "$S/key")" > "$S/設定碼.txt" ); }
newkey() {
  local d; d=$(domain); [ -f state/nas_images ] && [ -n "$d" ] || { say "照片出口還沒開，不用換。"; return 1; }
  ( umask 077; openssl rand -hex 32 > "$S/key.new" ) && mv "$S/key.new" "$S/key" && start_web && web_ok && code "$d" && say "換好了，舊的照片網址都失效了。請把新的「設定碼.txt」整行貼到 App「我」→ 管理員設定 →「照片放在 NAS」。"
}
off() { rm -f state/nas_images; docker rm -f photo-web photo-gate >/dev/null 2>&1; echo "照片出口關掉了。App 要改回雲端照片，請跟 Claude 說。"; }
case "$1" in small) small "${@:2}" ;; setup|check|off|newkey) "$1" ;; *) echo "用法：photo_server.sh setup｜check｜small｜newkey｜off"; exit 2 ;; esac
