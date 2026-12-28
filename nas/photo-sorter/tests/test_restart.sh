#!/bin/bash
# 停掉重跑：先停主程式、再停步驟；非 root 不動；很多張沒修時先去重複、再補小圖、再修圖，整天跑；修完恢復白天
set -e
SRC=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; mkdir -p "$T/bin" "$T/nas/state" "$T/nas/logs" "$T/nas/display_work"
cat > "$T/bin/docker" <<'D'
#!/bin/bash
[ "$1" = ps ] && { [ -f nodocker ] && exit 1; [ -f busy ] && echo abc; exit 0; }
[ "$1" = stop ] && { rm -f busy; echo STOP >> calls.txt; exit 0; }
[ "$1" = image ] && exit 0
echo "L=$SORTER_LONG S=$(date -d @${SORTER_STOP:-0} +%H%M) $*" >> calls.txt
[ -f slow ] && [[ "$*" == *photo_sorter.py* ]] && { rm slow; touch busy; for i in $(seq 100); do [ -f busy ] || exit 137; sleep .1; done; }
exit 0
D
chmod +x "$T/bin/docker"; cp "$SRC"/{run,restart}.sh "$SRC"/{retouch_standard.json,display_video.py,people.py,phone_import.py,trip_scan.py,thumbs.py,upload_pull.py,backup.py,photo_server.conf,places.json.gz} "$T/nas/"; cd "$T/nas"
sed "s#^export PATH=.*#export PATH=$T/bin:\$PATH#" -i run.sh restart.sh; export SORTER_UPDATED=1
printf '#!/bin/bash\necho "SERVER $*" >> calls.txt\n' > photo_server.sh; echo 1 > display_work/index.json; touch state/nas_images
touch nodocker; if bash restart.sh > o.txt; then exit 1; fi; grep -q root o.txt; [ ! -f calls.txt ]; rm nodocker
touch slow; bash ./run.sh --execute > /dev/null 2>&1 & sleep 2; [ -f busy ]
bash restart.sh > o.txt 2>&1; wait || true; grep -q 停掉上一次 o.txt; grep -qx STOP calls.txt
sed -n '/^STOP$/,$p' calls.txt > after.txt; n() { grep -n -m1 -- "$1" after.txt | cut -d: -f1; }
[ "$(n --no-enhance)" -lt "$(n 'small --first')" ]; [ "$(n 'small --first')" -lt "$(grep -n 'photo_sorter.py' after.txt | grep -v no-enhance | head -1 | cut -d: -f1)" ]
grep -q 'L=1 S=0530' after.txt; [ "$(grep -c 'photo_sorter.py' after.txt)" = 2 ]
echo 12 > state/retouch_left; rm calls.txt; bash run.sh --execute > /dev/null 2>&1; [ "$(grep -c 'photo_sorter.py' calls.txt)" = 1 ]; ! grep -q 'L=1' calls.txt
echo "停掉重跑 全部通過"
