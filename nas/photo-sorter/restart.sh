#!/bin/bash
# 停掉正在跑的照片整理，馬上用新版重跑（任務排程，使用者一定要選 root）：
#   cd /volume1/docker/photo-sorter && curl -fsSL https://raw.githubusercontent.com/Yachoung/TRAVEL-HUB/main/nas/photo-sorter/restart.sh -o restart.sh && bash restart.sh > logs/restart.txt 2>&1
# 修圖每張都有記錄，停掉不會壞，會從停的地方接著修。
export PATH=/usr/local/bin:/usr/bin:/bin:$PATH
cd "$(dirname "$0")" || exit 1
date '+%F %T'
docker ps >/dev/null 2>&1 || { echo "不能用 Docker。請把這個任務的使用者改成 root 再執行。"; exit 1; }
# 先停主程式，不然停掉一步它會接著跑下一步
for p in /proc/[0-9]*; do
  n=${p#/proc/}; c=$(tr '\0' ' ' < "$p/cmdline" 2>/dev/null)
  [ "$n" != "$$" ] && [[ "$c" == bash\ *run.sh\ *--execute* ]] && kill "$n" 2>/dev/null && echo "停掉上一次的整理（$n）"
done
ids=$(docker ps -q -f name=photo-sorter- -f name=phone-import -f name=photo-thumbs-first)
[ -n "$ids" ] && docker stop -t 30 $ids >/dev/null && echo "停掉進行中的步驟"
sleep 3
exec bash ./run.sh --execute
