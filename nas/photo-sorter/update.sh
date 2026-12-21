#!/bin/bash
# 從 GitHub 下載最新版程式到這個資料夾。config.json 已經存在就不覆蓋（那是你 NAS 的路徑設定）。
# 第一次安裝（任務排程 → 使用者定義的指令碼，使用者 root，執行一次）：
#   mkdir -p /volume1/docker/photo-sorter && cd /volume1/docker/photo-sorter && curl -fsSL https://raw.githubusercontent.com/Yachoung/TRAVEL-HUB/main/nas/photo-sorter/update.sh | bash
set -e
export PATH=/usr/local/bin:/usr/bin:/bin:$PATH
BASE=https://raw.githubusercontent.com/Yachoung/TRAVEL-HUB/main/nas/photo-sorter
cd "${1:-/volume1/docker/photo-sorter}"
for f in photo_sorter.py cull.py clock_check.py enhance.py display.py trips.json requirements.txt Dockerfile docker-compose.yml run.sh update.sh README.md; do
  curl -fsSL "$BASE/$f" -o "$f.new" && mv "$f.new" "$f"
done
[ -f config.json ] || curl -fsSL "$BASE/config.json" -o config.json
chmod +x run.sh update.sh
# Python 套件有變才需要重建
if [ -f state/requirements.txt ] && ! cmp -s requirements.txt state/requirements.txt; then
  docker rmi photo-sorter:1 >/dev/null 2>&1 || true
fi
mkdir -p state logs display && cp requirements.txt state/requirements.txt
echo "更新完成：$(grep -m1 '^VERSION' photo_sorter.py)"
