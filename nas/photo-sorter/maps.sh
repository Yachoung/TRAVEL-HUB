#!/bin/bash
# 離線地圖的圖磚（使用者 2026-12-25）：從 Protomaps 每天的版本切出要去的國家，放在 maps/，手機從照片出口分段下載。
#   bash maps.sh check   每天整理照片時自動跑：沒有的下載，超過 60 天的更新。照片出口還沒開時先只抓日本
#   bash maps.sh now     馬上全部更新
# 只抓公開資料，不碰照片。要加國家：這裡的 REGIONS、js/lib/maptiles.js 的 SETS、backend/hub.js 的 maps.files 三個地方一起改。
export PATH=/usr/local/bin:/usr/bin:/bin:$PATH
cd "$(dirname "$0")" || exit 1
IMG=protomaps/go-pmtiles:v1.30.1; SRC=${MAPS_SRC:-https://build.protomaps.com}; NEED_GB=${MAPS_NEED_GB:-30}; STOP=${MAPS_STOP-1750}
# 日本用多邊形，避開韓國和俄羅斯；其他用方框
REGIONS='jp [[122.6,23.8],[143,23.8],[143,33],[146.3,42],[146.3,45.8],[139,45.8],[137,38.8],[131,36.6],[129,34.9],[128,33.5],[122.6,26],[122.6,23.8]]
tw [[118.1,21.8],[122.1,21.8],[122.1,26.4],[118.1,26.4],[118.1,21.8]]
kr [[125.8,33],[129.65,33],[129.65,38.65],[125.8,38.65],[125.8,33]]
vn [[102.1,8.3],[109.6,8.3],[109.6,23.4],[102.1,23.4],[102.1,8.3]]'
newest() { local i d; for i in 1 2 3 4 5 6; do d=$(date -u -d "@$(( $(date +%s) - i * 86400 ))" +%Y%m%d); curl -sfI --max-time 30 "$SRC/$d.pmtiles" >/dev/null && { echo "$d"; return 0; }; done; return 1; }
get() { # 名稱 範圍
  local k=$1 free
  if [ "$MODE" = check ] && [ -s "maps/$k.pmtiles" ] && [ -z "$(find "maps/$k.pmtiles" -mtime +60)" ]; then echo "$k：已經有了（$(du -h "maps/$k.pmtiles" | cut -f1)）"; return 0; fi
  [ -n "$STOP" ] && [ "$(date +%H%M)" -ge "$STOP" ] && { echo "$k：快到收工時間，明天再抓"; return 0; }
  free=$(df -Pk maps | awk 'NR==2{print int($4/1048576)}'); [ "$free" -ge "$NEED_GB" ] || { echo "$k：NAS 剩不到 ${NEED_GB} GB，先不抓"; return 1; }
  DAY=${DAY:-$(newest)}; [ -n "$DAY" ] || { echo "找不到地圖來源，明天再試"; return 1; }
  printf '{"type":"Feature","properties":{},"geometry":{"type":"Polygon","coordinates":[%s]}}' "$2" > "maps/$k.geojson"
  rm -f "maps/$k.part"
  if timeout 14400 docker run --rm --name photo-sorter-maps --memory 512m --cpu-shares 128 --cap-drop ALL --security-opt no-new-privileges -v "$PWD/maps":/data "$IMG" extract "$SRC/$DAY.pmtiles" "/data/$k.part" --region="/data/$k.geojson" --download-threads=4 > "maps/$k.log" 2>&1 && [ "$(head -c 7 "maps/$k.part" 2>/dev/null)" = PMTiles ]; then
    chmod 644 "maps/$k.part"; mv -f "maps/$k.part" "maps/$k.pmtiles"; echo "$k：下載好了（$DAY，$(du -h "maps/$k.pmtiles" | cut -f1)）"
  else rm -f "maps/$k.part"; echo "$k：下載失敗：$(tail -n 1 "maps/$k.log" | cut -c1-200)"; return 1; fi
}
MODE=$1; case "$MODE" in check|now) ;; *) echo "用法：maps.sh check｜now"; exit 2 ;; esac
[ -f state/nas_images ] || { echo "照片出口還沒開，先只抓日本（約 2.6 GB，使用者 2026-12-25 同意）"; REGIONS=$(head -n 1 <<< "$REGIONS"); }
mkdir -p maps; exec 9> maps/.lock; flock -n 9 || { echo "上一次還在下載"; exit 0; }
bad=0; while read -r k area; do get "$k" "$area" < /dev/null || bad=1; done <<< "$REGIONS"; exit "$bad"
