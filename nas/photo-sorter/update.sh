#!/bin/bash
# 從 GitHub 下載最新版程式到這個資料夾。config.json 已經存在就不覆蓋（那是你 NAS 的路徑設定）。
# 第一次安裝（任務排程 → 使用者定義的指令碼，使用者 root，執行一次）：
#   mkdir -p /volume1/docker/photo-sorter && cd /volume1/docker/photo-sorter && curl -fsSL https://raw.githubusercontent.com/Yachoung/TRAVEL-HUB/main/nas/photo-sorter/update.sh | bash
set -e
export PATH=/usr/local/bin:/usr/bin:/bin:$PATH
BASE=${SORTER_BASE:-https://raw.githubusercontent.com/Yachoung/TRAVEL-HUB/main/nas/photo-sorter}
cd "${1:-/volume1/docker/photo-sorter}"
FILES="photo_sorter.py cull.py clock_check.py enhance.py display.py display_video.py people.py phone_import.py trip_scan.py thumbs.py upload_pull.py backup.py photo_server.sh photo_server.conf maps.sh restart.sh places.json.gz trips.json retouch_standard.json requirements.txt Dockerfile docker-compose.yml run.sh update.sh README.md"
# 全部下載好、檢查過才一起換，不會新舊混在一起
rm -rf .new && mkdir .new
trap 'rm -rf .new' EXIT
for f in $FILES; do curl -fsSL --retry 2 --max-time 120 "$BASE/$f" -o ".new/$f"; done
bash -n .new/run.sh && bash -n .new/update.sh && bash -n .new/photo_server.sh && bash -n .new/maps.sh && bash -n .new/restart.sh || { echo "新版檢查沒過，不更新"; exit 1; }
if docker image inspect photo-sorter:1 >/dev/null 2>&1; then
  docker run --rm -v "$PWD/.new":/new:ro photo-sorter:1 python -c 'import ast, glob, json
for f in glob.glob("/new/*.py"): ast.parse(open(f, encoding="utf-8").read(), f)
json.load(open("/new/trips.json", encoding="utf-8"))
json.load(open("/new/retouch_standard.json", encoding="utf-8"))' || { echo "新版檢查沒過，不更新"; exit 1; }
fi
for f in $FILES; do mv -f ".new/$f" "$f"; done
[ -f config.json ] || curl -fsSL "$BASE/config.json" -o config.json
chmod +x run.sh update.sh
# Python 套件有變才需要重建
if [ -f state/requirements.txt ] && ! cmp -s requirements.txt state/requirements.txt; then
  docker rmi photo-sorter:1 >/dev/null 2>&1 || true
fi
mkdir -p state logs display && cp requirements.txt state/requirements.txt
echo "更新完成：$(grep -m1 '^VERSION' photo_sorter.py)"
