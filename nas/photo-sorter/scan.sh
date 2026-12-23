#!/bin/bash
# 從自己的手機備份找旅程＋檢查歐洲照片為什麼沒進 App。全部只讀：照片資料夾掛成唯讀、不連網路。
# DSM 任務排程（root，手動執行）：
#   mkdir -p /volume1/docker/photo-sorter/scan && cd /volume1/docker/photo-sorter/scan && curl -fsSL https://raw.githubusercontent.com/Yachoung/TRAVEL-HUB/main/nas/photo-sorter/scan.sh -o scan.sh && bash scan.sh NAS帳號 住家縣市英文
# 只會讀你指定的那一個帳號，不碰家人的個人空間。
export PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH
BASE=${SORTER_BASE:-https://raw.githubusercontent.com/Yachoung/TRAVEL-HUB/main/nas/photo-sorter}
VOL=${SORTER_VOL:-/volume1}
OUT=$VOL/docker/photo-sorter/scan
mkdir -p "$OUT" && cd "$OUT" || exit 1
exec > "$OUT/scan_log.txt" 2>&1
echo "開始 $(date '+%F %T')"
U=$1; HOME_COUNTY=$2
for f in trip_scan.py places.json.gz diag.sh; do
  curl -fsSL --retry 2 --max-time 180 "$BASE/$f" -o "$f.part" && mv -f "$f.part" "$f" || { echo "下載 $f 失敗"; [ -f "$f" ] || exit 1; }
done
bash diag.sh > "歐洲照片檢查.txt" 2>&1
echo "歐洲照片檢查完成"
fail() { echo "$1" | tee "旅程清單.txt"; exit 1; }
case "$U" in ""|*/*|.*) U="" ;; esac
if [ -z "$U" ] || [ ! -d "$VOL/homes/$U/Photos" ]; then
  fail "找不到「$1」的個人照片空間。帳號要跟登入 NAS 的一樣（大小寫也是）。有照片空間的帳號：$(cd "$VOL/homes" && for d in */; do [ -d "$d/Photos" ] && printf '%s ' "${d%/}"; done)"
fi
[ -n "$HOME_COUNTY" ] || fail "指令最後要加住家縣市，例：Taipei"
# 每晚整理用這個知道要讀誰的手機備份（只放在 NAS 上，不進公開儲存庫）
printf '%s\n%s\n' "$U" "$HOME_COUNTY" > account.txt
docker image inspect photo-sorter:1 >/dev/null 2>&1 || fail "NAS 上沒有照片整理的執行環境（photo-sorter:1），把這段傳給 Claude"
docker ps --format '{{.Names}}' | grep -qx trip-scan && { echo "上一次還在跑，這次不重複執行"; exit 1; }
MORE=(); ROOTS=(/me)
if [ -d "$VOL/photo/PhotoLibrary" ]; then MORE=(-v "$VOL/photo/PhotoLibrary":/shared:ro); ROOTS+=(/shared); fi
echo "正在讀，還沒跑完。進度看 scan_log.txt" > "旅程清單.txt"
docker run --rm --name trip-scan --network none --memory 1g -e TZ=Asia/Taipei \
  -v "$OUT":/scan -v "$VOL/homes/$U/Photos":/me:ro "${MORE[@]}" \
  photo-sorter:1 nice -n 10 python /scan/trip_scan.py "${ROOTS[@]}" --home "$HOME_COUNTY" --out /scan \
  || { echo "掃描中斷。已讀的有記住，再按一次執行會接著跑。scan_log.txt 傳給 Claude" > "旅程清單.txt"; exit 1; }
echo "結束 $(date '+%F %T')"
