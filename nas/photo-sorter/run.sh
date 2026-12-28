#!/bin/bash
# 任務排程用：
#   bash /volume1/docker/photo-sorter/run.sh             試跑（不動檔案）
#   bash /volume1/docker/photo-sorter/run.sh --execute   實際執行
#   bash /volume1/docker/photo-sorter/run.sh --check     檢查收件夾路徑
export PATH=/usr/local/bin:/usr/bin:/bin:$PATH
cd "$(dirname "$0")" || exit 1
mkdir -p logs state
# 白天 07:00 跑（12/24 使用者改；原本 03:00，硬碟聲影響睡眠）。盤中的股票程式也在這台，CPU 不夠時讓它們先用
# 23:30 後不再開始新的影片、小圖和修圖（使用者 2026-12-27 改，原本 23:00）；23:30 後手動跑的不限
# 更新後會重新執行這個檔案：收工時間照新版重算，不沿用舊版算好的（12/26 就因此還是 18:00 收工）。自己指定 SORTER_STOP 的照指定
[ -n "$SORTER_STOP" ] && [ -z "$SORTER_UPDATED" ] && export SORTER_KEEP_STOP=1
H=$(date +%-H); [ -n "$SORTER_KEEP_STOP" ] || { [ "$H" -ge 6 ] && [ "$(date +%H%M)" -lt 2330 ] && export SORTER_STOP=$(date -d 23:30 +%s); }
# 還有超過 200 張沒修圖：白天晚上都跑，早上 05:30 收工，07:30 再接著（使用者 2026-12-27）。修完就照上面，只在白天跑
if [ -z "$SORTER_KEEP_STOP" ] && [[ " $* " == *" --execute "* && " $* " != *" --clock "* ]] && [ "$(cat state/retouch_left 2>/dev/null || echo 9999)" -gt 200 ]; then
  export SORTER_LONG=1; [ "$H" -ge 5 ] && export SORTER_STOP=$(date -d 'tomorrow 05:30' +%s) || export SORTER_STOP=$(date -d 05:30 +%s)
fi
docker() { if [ "$1" = run ]; then shift; command docker run --cpu-shares 128 -e SORTER_LONG -e SORTER_STOP "$@"; else command docker "$@"; fi; }
# 每天把資料庫和程式存到 backups/（使用者 2026-12-28）。放最前面：照片整理還在跑、或後面出錯都不影響；一天只做一次
db_backup() {
  [ -f backup.py ] && [ -s photo-server/key ] && docker image inspect photo-sorter:1 >/dev/null 2>&1 || return 0
  docker run --rm --name hub-backup --memory 512m -e TZ=Asia/Taipei \
    -v "$PWD":/app -v "$PWD/photo-server/key":/run/photo-key:ro photo-sorter:1 python /app/backup.py run >> logs/資料庫備份.txt 2>&1
  tail -n 1 logs/資料庫備份.txt
}
if [[ " $* " == *" --execute "* && " $* " != *" --clock "* ]]; then db_backup; fi
# 上一次還沒跑完就不要再開一次（不更新、不動檔案）
if [[ " $* " == *" --execute "* ]] && [ -n "$(docker ps -q -f name=photo-sorter- -f name=phone-import)" ]; then
  echo "上一次的照片整理還在跑，這次先不執行。" | tee logs/skip.txt; exit 0
fi
# 正式執行前先抓新版（使用者 12/22 同意）。抓不到或檢查沒過就用原本的版本照常整理；紀錄在 logs/update.txt
if [ -z "$SORTER_UPDATED" ] && [[ " $* " == *" --execute "* ]]; then
  export SORTER_UPDATED=1
  { date '+%F %T'; bash ./update.sh "$PWD" || echo "沒有更新，沿用原本的版本"; } > logs/update.txt 2>&1
  tail -n 1 logs/update.txt
  exec bash ./run.sh "$@"
fi
# 舊版 update.sh 的清單沒有新加的檔案：剛升級的那一次再抓一遍
[ -f retouch_standard.json ] && [ -f display_video.py ] && [ -f people.py ] && [ -f phone_import.py ] && [ -f trip_scan.py ] && [ -f thumbs.py ] && [ -f upload_pull.py ] && [ -f backup.py ] && [ -f photo_server.sh ] && [ -f photo_server.conf ] && [ -f places.json.gz ] || bash ./update.sh "$PWD" >> logs/update.txt 2>&1
if [[ " $* " == *" --execute "* && " $* " != *" --clock "* ]] && [ ! -d backups ]; then db_backup; fi   # 剛裝上的那一次
if ! docker image inspect photo-sorter:1 >/dev/null 2>&1; then
  echo "第一次執行：建立 Python 環境（約 1～3 分鐘）"
  docker build -t photo-sorter:1 . || exit 1
fi
# 記憶體上限 1.5 GB（平常約 1 GB）：萬一失控只會停掉這次整理，不拖垮 NAS；原檔不受影響，隔天會再跑
VOL=${SORTER_VOL:-/volume1}
# 從自己的手機備份把旅程照片、影片複製進旅程資料夾（備份唯讀、不連網路；失敗不影響後面的整理）
phone_import() {
  local u home s d k n=0 bad=0 t
  [ -f scan/account.txt ] || { echo "還沒執行過 Trip scan，跳過手機備份匯入"; return 0; }
  { read -r u; read -r home; } < scan/account.txt
  case "$u" in ""|*/*|.*) return 0 ;; esac
  [ -d "$VOL/homes/$u/Photos" ] || { echo "找不到手機備份，跳過"; return 0; }
  rm -f scan/import_plan.bin
  docker run --rm --name phone-import --network none --memory 1g -e TZ=Asia/Taipei \
    -v "$PWD":/app:ro -v "$PWD/scan":/scan -v "$VOL/homes/$u/Photos":/me:ro -v "$VOL/photo":/photo:ro \
    photo-sorter:1 nice -n 10 python /app/phone_import.py --home "$home" || return 0
  [ -f scan/import_plan.bin ] || return 0
  while IFS= read -r -d '' s && IFS= read -r -d '' d && IFS= read -r -d '' k; do
    case "/$s/$d/" in *"/../"*) continue ;; esac
    if [ ! -e "$VOL/photo/$d" ]; then
      t="$VOL/photo/${d%/*}/.${d##*/}.part"
      mkdir -p "$VOL/photo/${d%/*}"
      if cp --reflink=auto --preserve=timestamps -- "$VOL/homes/$u/Photos/$s" "$t" && mv -n -- "$t" "$VOL/photo/$d"; then n=$((n+1)); else rm -f -- "$t"; bad=$((bad+1)); continue; fi
    fi
    printf '%s\0' "$k" >> scan/imported.list
  done < scan/import_plan.bin
  echo "手機備份匯入：複製 $n 個、失敗 $bad 個"
}
# 家人的旅行照片（使用者 12/24）：本人在自己的個人空間建了「同意旅行整理」資料夾才會讀，刪掉資料夾就停。
#   ① 候選照片先複製到那個資料夾，本人把不要的移到「不要」資料夾（不要用刪除：Synology Photos App 刪除時可能連手機裡那張一起刪）
#   想省事：本人改建「旅行照片直接進相簿」資料夾（裡面不用放東西），就不用挑，直接進相簿，不要的之後在 App 按移除
#   ② 本人在裡面建「可以了」資料夾，下一次執行才把留下來的放進旅程相簿；沒按「可以了」就不會進相簿
family_copy() { # 來源 目的
  local t="${2%/*}/.${2##*/}.part"
  [ -e "$2" ] && return 0
  mkdir -p "${2%/*}" && cp --reflink=auto --preserve=timestamps -- "$1" "$t" && mv -n -- "$t" "$2" && return 0
  rm -f -- "$t"; return 1
}
family_import() {
  local direct me home c who slot s d k n bad skip
  [ -f scan/account.txt ] || return 0
  { read -r me; read -r home; } < scan/account.txt
  # 展示區快滿時先不加新的（滿了連原本的都傳不上去）。免費 15 GB，留一點給那個帳號的其他東西
  if [ ! -f state/nas_images ] && [ "$(du -sm display 2>/dev/null | cut -f1)" -gt "${SORTER_DISPLAY_MB:-13500}" ] 2>/dev/null; then echo "雲端空間快滿了，家人的照片先不加"; return 0; fi
  for c in "$VOL"/homes/*/Photos/{同意旅行整理,旅行照片直接進相簿}; do
    [ -d "$c" ] && [ ! -L "$c" ] || continue
    who=${c#"$VOL"/homes/}; who=${who%%/*}; direct=
    if [ "${c##*/}" = 旅行照片直接進相簿 ]; then direct=1; elif [ -d "${c%/*}/旅行照片直接進相簿" ]; then continue; fi
    [ "$who" = "$me" ] && continue
    slot="scan/family/$who"; mkdir -p "$slot"; chmod 700 scan/family "$slot"
    # 先處理本人已經看過、說可以的；這次新找到的要等下次，不會沒看過就進相簿
    if [ -z "$direct" ] && [ -d "$c/可以了" ]; then
      n=0; bad=0; skip=0
      while IFS= read -r -d '' d; do
        case "/$d/" in *"/../"*) continue ;; esac
        [ -f "$c/$d" ] || { skip=$((skip+1)); continue; }
        if family_copy "$c/$d" "$VOL/photo/$d"; then n=$((n+1)); else bad=$((bad+1)); printf '%s\0' "$d" >> "$slot/offered.retry"; fi
      done < <(cat "$slot/offered.list" 2>/dev/null)
      rm -f "$slot/offered.list"; [ -f "$slot/offered.retry" ] && mv "$slot/offered.retry" "$slot/offered.list"
      find "$c/可以了" -mindepth 1 -maxdepth 1 -name '@eaDir' -exec rm -rf {} + 2>/dev/null; [ "$bad" = 0 ] && rmdir "$c/可以了" 2>/dev/null
      echo "$who：放進相簿 $n 個、本人不要的 $skip 個、失敗 $bad 個"
    fi
    rm -f "$slot/import_plan.bin"
    docker run --rm --name phone-import --network none --memory 1g -e TZ=Asia/Taipei \
      -v "$PWD":/app:ro -v "$PWD/$slot":/scan -v "$VOL/homes/$who/Photos":/me:ro -v "$VOL/photo":/photo:ro \
      photo-sorter:1 nice -n 10 python /app/phone_import.py --family "$who" --home "$home" || continue
    [ -f "$slot/import_plan.bin" ] || continue
    n=0; bad=0
    while IFS= read -r -d '' s && IFS= read -r -d '' d && IFS= read -r -d '' k; do
      case "/$s/$d/" in *"/../"*) continue ;; esac
      if [ -n "$direct" ]; then
        family_copy "$VOL/homes/$who/Photos/$s" "$VOL/photo/$d" || { bad=$((bad+1)); continue; }
        n=$((n+1)); printf '%s\0' "$k" >> "$slot/imported.list"; continue
      fi
      if family_copy "$VOL/homes/$who/Photos/$s" "$c/$d"; then n=$((n+1)); else bad=$((bad+1)); continue; fi
      printf '%s\0' "$d" >> "$slot/offered.list"; printf '%s\0' "$k" >> "$slot/imported.list"
    done < "$slot/import_plan.bin"
    [ -n "$direct" ] && { echo "$who：直接放進相簿 $n 個、失敗 $bad 個"; continue; }
    [ "$n" -gt 0 ] && mkdir -p "$c/不要" && chown -R --reference="$c" "$c" 2>/dev/null
    echo "$who：這次新放 $n 個給本人挑、失敗 $bad 個"
  done
}
# 沒有 NAS 的家人從 App 上傳的：先存在雲端，這裡搬回收件夾，整理完才清掉雲端那份（使用者 2026-12-26）
app_upload() {
  [ -s photo-server/key ] || { echo "照片出口還沒設定，跳過"; return 0; }
  docker run --rm --name photo-sorter-upload --memory 512m -e TZ=Asia/Taipei \
    -v "$PWD":/app -v "$PWD/photo-server/key":/run/photo-key:ro -v "$VOL/photo":/photo \
    photo-sorter:1 python /app/upload_pull.py "$1"
}
if [[ " $* " == *" --execute "* && " $* " != *" --clock "* ]]; then
  phone_import > logs/手機匯入.txt 2>&1; tail -n 1 logs/手機匯入.txt
  family_import > logs/家人匯入.txt 2>&1
  app_upload pull > logs/家人上傳.txt 2>&1; tail -n 1 logs/家人上傳.txt
fi

# 展示版先做在 display_work，做完由 NAS 本機複製到 display。
# 容器直接寫的檔案，Cloud Sync 收不到通知、不會上傳（12/23 歐洲照片沒進 App 的原因）
EXEC=; [[ " $* " == *" --execute "* ]] && EXEC=1
MOUNT=()
if [ -n "$EXEC" ] && command -v rsync >/dev/null 2>&1; then
  mkdir -p display
  if [ ! -d display_work ]; then
    rm -rf display_work.new
    cp -a display display_work.new && mv display_work.new display_work
  fi
  [ -d display_work ] && MOUNT=(-v "$PWD/display_work":/app/display)
fi
# 人物：認出每張有誰（只看展示版，跟修圖沒有先後關係）
people() { # 最多幾分鐘 [--no-display]
  docker run --rm --name photo-sorter-people --memory 1536m -e TZ=Asia/Taipei \
    -v "$PWD":/app "${MOUNT[@]}" -v "$VOL/photo":/photo:ro \
    photo-sorter:1 nice -n 10 python /app/people.py --config /app/config.json --minutes "$@"
}
# 要修很久時：先整理、去掉重複和太像的、更新相簿（不修圖），再補小圖、修圖。不用等全部修完才看得到，要拿掉的也不會白修（使用者 2026-12-27）
if [ -n "$EXEC" ] && [ -n "$SORTER_LONG" ] && [ ${#MOUNT[@]} -gt 0 ]; then
  docker run --rm --name photo-sorter-run --memory 1536m -e TZ=Asia/Taipei -v "$PWD":/app "${MOUNT[@]}" -v "$VOL/photo":/photo \
    photo-sorter:1 python /app/photo_sorter.py --config /app/config.json --no-enhance "$@" > logs/先去重複.txt 2>&1
  tail -n 1 logs/先去重複.txt
fi
# 還沒有小圖的先補（一張不到一秒），不用等修圖做完：沒有小圖，手機滑到哪都要抓好幾 MB 的大圖，看起來像空白（使用者 2026-12-27 東北）
if [ -n "$EXEC" ] && [ -f state/nas_images ] && [ -s display_work/index.json ] && [[ " $* " != *" --clock "* ]]; then { date '+%F %T'; bash ./photo_server.sh small --first; } > logs/小圖先補.txt 2>&1; tail -n 1 logs/小圖先補.txt; fi
# 前一天已經在相簿、還沒認臉的先認，不用等今天的修圖（使用者 2026-12-27）；沒有就幾秒鐘結束
if [ ${#MOUNT[@]} -gt 0 ] && [ -s display_work/index.json ] && [[ " $* " != *" --clock "* ]]; then people 120 --no-display; fi
docker run --rm --name photo-sorter-run --memory 1536m \
  -e TZ=Asia/Taipei \
  -v "$PWD":/app "${MOUNT[@]}" \
  -v "$VOL/photo":/photo \
  photo-sorter:1 python /app/photo_sorter.py --config /app/config.json "$@"
RC=$?
if [ -n "$EXEC" ] && [ $RC -ne 2 ] && [[ " $* " != *" --clock "* ]]; then app_upload settle >> logs/家人上傳.txt 2>&1; fi
# 有總表才複製：萬一展示版沒做出來，不會把已經上傳的清掉
publish() {
  [ ${#MOUNT[@]} -gt 0 ] && [ -s display_work/index.json ] || return 0
  # 照片改由 NAS 直接給（photo_server.sh 直接讀 display_work）：不再交給雲端。雲端原本的照片先留著當退路，不動
  [ -f state/nas_images ] && return 0
  # 第一次全部重新複製一遍：之前由容器寫進 display 的檔案，Cloud Sync 不知道有這些（12/23 歐洲 627 張）
  local all=(); [ -f state/published_all ] || all=(--ignore-times)
  rsync -a "${all[@]}" --delete --delete-after --exclude '@eaDir' --exclude '.*' display_work/ display/ \
    && touch state/published_all && echo "展示版已交給 Cloud Sync（$(find display -name '*.jpg' ! -path '*/@eaDir/*' | wc -l) 張圖、$(find display -name '*.mp4' ! -path '*/@eaDir/*' | wc -l) 部影片）" || echo "展示版複製失敗，下次再試"
}
# 照片由 NAS 直接給：先做小圖再交出清單；出口沒開或舊了就順便處理
small() { [ -f state/nas_images ] && [ ${#MOUNT[@]} -gt 0 ] || return 0; bash ./photo_server.sh small >> logs/照片出口.txt 2>&1; }
if [ -n "$EXEC" ] && [ -f state/nas_images ]; then { date '+%F %T'; bash ./photo_server.sh check; } > logs/照片出口.txt 2>&1; tail -n 1 logs/照片出口.txt; fi
# 離線地圖：在背景抓，不讓照片整理等
if [ -n "$EXEC" ] && [ -f maps.sh ]; then ( bash ./maps.sh check > logs/離線地圖.txt 2>&1 & ); fi
small
publish
# 照片先上傳，影片再慢慢轉（做到 23:30，沒做完隔天接著做）
if [ ${#MOUNT[@]} -gt 0 ] && [ $RC -ne 2 ] && [[ " $* " != *" --clock "* ]]; then
  # 今天新做好的再認一次（最多 4 小時）
  people 240
  publish
  docker run --rm --name photo-sorter-video --memory 1536m -e TZ=Asia/Taipei \
    -v "$PWD":/app "${MOUNT[@]}" -v "$VOL/photo":/photo:ro \
    photo-sorter:1 nice -n 10 python /app/display_video.py --config /app/config.json
  small
  publish
fi
exit $RC
