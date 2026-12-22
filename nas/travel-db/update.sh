#!/bin/bash
# 從 GitHub 下載最新版程式。不會動 data 資料夾。
set -e
export PATH=/usr/local/bin:/usr/bin:/bin:$PATH
BASE=https://raw.githubusercontent.com/Yachoung/TRAVEL-HUB/main/nas/travel-db
mkdir -p /volume1/docker/travel-db && cd /volume1/docker/travel-db
for f in travel_db.py run.sh update.sh README.md; do
  curl -fsSL "$BASE/$f" -o "$f.new" && mv "$f.new" "$f"
done
echo "更新完成：$(grep -m1 '^VERSION' travel_db.py)"
