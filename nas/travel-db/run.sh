#!/bin/bash
# 試跑：bash /volume1/docker/travel-db/run.sh　　全日本：後面加 --full
# 只讀寫自己的資料夾，碰不到照片。共用 photo-sorter 的 Python 環境，不另外佔空間。
export PATH=/usr/local/bin:/usr/bin:/bin:$PATH
cd "$(dirname "$0")" || exit 1
mkdir -p data
if [ -n "$(docker ps -q -f name=photo-sorter-run)" ]; then
  echo "照片整理正在跑，為了不搶記憶體，這次先不執行。請晚點再按一次。"; exit 1
fi
if ! docker image inspect photo-sorter:1 >/dev/null 2>&1; then
  echo "找不到 photo-sorter:1，請先跑過照片整理。"; exit 1
fi
# 上一次還在跑就先停掉舊的（做完的縣有記錄，會接著做），不然同名的容器會啟動失敗
if [ -n "$(docker ps -q -f name=travel-db-run)" ]; then echo "停掉上一次還在跑的"; docker stop -t 5 travel-db-run >/dev/null; sleep 2; fi
# NAS 的容器預設網路查不到網址（name resolution 失敗），所以直接用 NAS 的網路
docker run --rm --network host --name travel-db-run --memory 1g -e TZ=Asia/Taipei \
  -v "$PWD":/app:ro -v "$PWD/data":/data \
  photo-sorter:1 python /app/travel_db.py "$@"
