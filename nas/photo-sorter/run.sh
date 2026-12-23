#!/bin/bash
# 任務排程用：
#   bash /volume1/docker/photo-sorter/run.sh             試跑（不動檔案）
#   bash /volume1/docker/photo-sorter/run.sh --execute   實際執行
#   bash /volume1/docker/photo-sorter/run.sh --check     檢查收件夾路徑
export PATH=/usr/local/bin:/usr/bin:/bin:$PATH
cd "$(dirname "$0")" || exit 1
mkdir -p logs state
# 正式執行前先抓新版（使用者 12/22 同意）。抓不到或檢查沒過就用原本的版本照常整理；紀錄在 logs/update.txt
if [ -z "$SORTER_UPDATED" ] && [[ " $* " == *" --execute "* ]]; then
  export SORTER_UPDATED=1
  { date '+%F %T'; bash ./update.sh "$PWD" || echo "沒有更新，沿用原本的版本"; } > logs/update.txt 2>&1
  tail -n 1 logs/update.txt
  exec bash ./run.sh "$@"
fi
# 舊版 update.sh 的清單沒有修圖標準檔：剛升級的那一次再抓一遍
[ -f retouch_standard.json ] || bash ./update.sh "$PWD" >> logs/update.txt 2>&1
if ! docker image inspect photo-sorter:1 >/dev/null 2>&1; then
  echo "第一次執行：建立 Python 環境（約 1～3 分鐘）"
  docker build -t photo-sorter:1 . || exit 1
fi
# 記憶體上限 1.5 GB（平常約 1 GB）：萬一失控只會停掉這次整理，不拖垮 NAS；原檔不受影響，隔天會再跑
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
docker run --rm --name photo-sorter-run --memory 1536m \
  -e TZ=Asia/Taipei \
  -v "$PWD":/app "${MOUNT[@]}" \
  -v /volume1/photo:/photo \
  photo-sorter:1 python /app/photo_sorter.py --config /app/config.json "$@"
RC=$?
# 有總表才複製：萬一展示版沒做出來，不會把已經上傳的清掉
if [ ${#MOUNT[@]} -gt 0 ] && [ -s display_work/index.json ]; then
  rsync -a --delete --delete-after --exclude '@eaDir' --exclude '.*' display_work/ display/ \
    && echo "展示版已交給 Cloud Sync（$(find display -name '*.jpg' ! -path '*/@eaDir/*' | wc -l) 張）" || echo "展示版複製失敗，下次再試"
fi
exit $RC
