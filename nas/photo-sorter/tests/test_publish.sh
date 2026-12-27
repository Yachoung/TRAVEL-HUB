#!/bin/bash
# 展示版由本機複製給 Cloud Sync：第一次沿用、新增、刪除、失敗不清空、試跑不動（用假的 docker）
set -e
SRC=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir "$T/bin" "$T/nas"
cat > "$T/bin/docker" <<'D'
#!/bin/bash
[ "$1" = ps ] && { echo "$BUSY"; exit 0; }
[ "$1" = image ] && exit 0
[[ "$*" == *display_video.py* || "$*" == *phone_import.py* || "$*" == *people.py* ]] && exit 0
echo "$*" >> calls.txt
[[ "$*" == *display_work:/app/display* ]] && source ./act.sh
exit ${CODE:-0}
D
chmod +x "$T/bin/docker"; cp "$SRC"/run.sh "$SRC"/retouch_standard.json "$T/nas/"; cd "$T/nas"
sed "s#^export PATH=.*#export PATH=$T/bin:\$PATH#" -i run.sh; export SORTER_UPDATED=1
D1="display/2026奧德捷/Day1 02-16 高雄→曼谷"; mkdir -p "$D1/@eaDir"; echo a > "$D1/a.jpg"; echo 1 > display/index.json; touch "$D1/@eaDir/x"
ino=$(stat -c %i "$D1/a.jpg")
echo : > act.sh; bash run.sh > /dev/null; [ ! -e display_work ]; if grep -q display_work calls.txt; then exit 1; fi            # 試跑
echo 'mkdir -p "display_work/新旅程/Day1"; echo b > "display_work/新旅程/Day1/b.jpg"; echo 22 > display_work/index.json' > act.sh
bash run.sh --execute > /dev/null; [ "$(cat display/index.json)" = 22 ]; [ -f "display/新旅程/Day1/b.jpg" ]
[ "$(stat -c %i "$D1/a.jpg")" != "$ino" ]                                                                      # 第一次：舊的也重新複製，讓 Cloud Sync 知道
ino=$(stat -c %i "$D1/a.jpg"); bash run.sh --execute > /dev/null; [ "$(stat -c %i "$D1/a.jpg")" = "$ino" ]     # 之後：沒變的不重傳
echo 'rm -r "display_work/新旅程"; CODE=1' > act.sh; if bash run.sh --execute > /dev/null; then exit 1; fi; [ ! -e "display/新旅程" ]   # 刪除跟著刪、錯誤碼保留
echo 'rm -rf display_work/*' > act.sh; bash run.sh --execute > /dev/null; [ -f "$D1/a.jpg" ]                  # 沒做出來就不清空
n=$(wc -l < calls.txt); BUSY=abc bash run.sh --execute | grep -q 還在跑; [ "$(wc -l < calls.txt)" = "$n" ]          # 上一次還在跑：不重複開
grep -q -- '--cpu-shares 128' calls.txt
# 照片改由 NAS 直接給：雲端那份完全不動；會做小圖、檢查出口
printf '#!/bin/bash\necho "$*" >> server.txt; echo 照片出口正常\n' > photo_server.sh; mkdir -p state; touch state/nas_images
echo 'mkdir -p "display_work/又一趟"; echo c > "display_work/又一趟/c.jpg"; echo 33 > display_work/index.json' > act.sh
bash run.sh --execute > /dev/null; [ ! -e "display/又一趟" ]; [ "$(cat display/index.json)" != 33 ]; [ -f "$D1/a.jpg" ]; grep -qx small server.txt; rm server.txt; bash run.sh --execute > /dev/null; [ "$(grep small server.txt | head -1)" = 'small --first' ]; grep -qx small server.txt; grep -q check server.txt
echo "展示版複製 全部通過"
