#!/bin/bash
# 任務排程用：
#   bash /volume1/docker/photo-sorter/run.sh             試跑（不動檔案）
#   bash /volume1/docker/photo-sorter/run.sh --execute   實際執行
#   bash /volume1/docker/photo-sorter/run.sh --check     檢查收件夾路徑
export PATH=/usr/local/bin:/usr/bin:/bin:$PATH
cd "$(dirname "$0")" || exit 1
mkdir -p logs state
if ! docker image inspect photo-sorter:1 >/dev/null 2>&1; then
  echo "第一次執行：建立 Python 環境（約 1～3 分鐘）"
  docker build -t photo-sorter:1 . || exit 1
fi
# 記憶體上限 1.5 GB（平常約 1 GB）：萬一失控只會停掉這次整理，不拖垮 NAS；原檔不受影響，隔天會再跑
docker run --rm --name photo-sorter-run --memory 1536m \
  -e TZ=Asia/Taipei \
  -v "$PWD":/app \
  -v /volume1/photo:/photo \
  photo-sorter:1 python /app/photo_sorter.py --config /app/config.json "$@"
