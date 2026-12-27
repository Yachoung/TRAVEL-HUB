#!/bin/bash
# 每晚先更新再整理：成功、下載失敗、新版壞掉三種情況（用假的 docker）
set -e
SRC=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir "$T/bin" "$T/web" "$T/nas"
cat > "$T/bin/docker" <<'D'
#!/bin/bash
[ "$1" = ps ] && { echo "$BUSY"; exit 0; }
[ "$1" = image ] && exit 0
[[ "$*" == *display_video.py* || "$*" == *phone_import.py* || "$*" == *people.py* ]] && exit 0
if [[ "$*" == *":/new:ro"* ]]; then
  d=${4%:/new:ro}; exec python3 -c "$(printf '%s' "${@: -1}" | sed "s#/new#$d#g")"
fi
echo "RUN $(grep -m1 '^VERSION' photo_sorter.py) ${*: -1}" >> ran.txt
D
chmod +x "$T/bin/docker"
cp "$SRC"/{*.py,*.gz,*.json,*.txt,*.sh,*.yml,*.md,*.conf,Dockerfile} "$T/web/"; cp "$T"/web/* "$T/nas/"
sed "s#^export PATH=.*#export PATH=$T/bin:\$PATH#" -i "$T"/{web,nas}/{run,update}.sh
export SORTER_BASE="file://$T/web"; cd "$T/nas"
ver() { sed -i "s/^VERSION = .*/VERSION = \"$2\"/" "$1/photo_sorter.py"; }
last() { tail -n1 ran.txt; }
mkdir -p state; echo 0 > state/retouch_left; ver . 1.0; ver ../web 2.0; echo '{"mine":1}' > config.json
bash run.sh > /dev/null;            [[ $(last) == *'"1.0"'* ]]                       # 試跑不更新
bash run.sh --execute > /dev/null;  [[ $(last) == *'"2.0"'*--execute ]]              # 先更新再執行
[ "$(wc -l < ran.txt)" = 2 ]; grep -q mine config.json; [ ! -e .new ]
ver ../web 3.0; mv ../web/cull.py ../web/x
bash run.sh --execute > /dev/null;  [[ $(last) == *'"2.0"'* ]]; grep -q 沿用 logs/update.txt   # 少一個檔：整批不換
mv ../web/x ../web/cull.py; echo 'def (' >> ../web/cull.py
bash run.sh --execute > /dev/null;  [[ $(last) == *'"2.0"'* ]]; ! grep -q 'def ($' cull.py     # 壞掉：不換
echo "自動更新 全部通過"
