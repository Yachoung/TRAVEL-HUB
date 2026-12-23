#!/bin/bash
# 只讀檢查：某趟旅程的照片為什麼沒進 App。最上面是結論，下面是證據。
export PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:/usr/syno/bin:$PATH
VOL=${SORTER_VOL:-/volume1}
T=${1:-2026奧德捷}
A=$VOL/docker/photo-sorter
cnt() { [ -d "$1" ] && find "$1" -type f ! -path '*/@eaDir/*' "${@:2}" | wc -l | tr -d ' ' || echo 沒有這個資料夾; }
LOG=$(ls -t "$A"/logs/紀錄_*_執行.log 2>/dev/null | head -1)
RUN=$(docker ps --format '{{.Names}} {{.Status}}' 2>/dev/null | grep photo-sorter-run)
LIB=$(cnt "$VOL/photo/$T"); DIS=$(cnt "$A/display/$T" -name '*.jpg')
echo "檢查時間 $(date '+%F %T')　旅程：$T"
echo "== 結論 =="
if [ -n "$RUN" ]; then echo "A. 整理程式現在還在跑（$RUN）。不要停它，跑完再看一次。"
elif [ -z "$LOG" ]; then echo "B. 找不到正式執行的紀錄：每晚的排程沒有跑過。"
elif [ -z "$(find "$LOG" -mmin -1560)" ]; then echo "B. 最近一次正式執行是 $(date -r "$LOG" '+%F %T')，超過 26 小時：昨晚排程沒跑，去看任務排程有沒有啟用。"
elif ! grep -q '完成。報告' "$LOG"; then echo "C. 昨晚有開始、但中途停了（最後紀錄 $(date -r "$LOG" '+%F %T')）。原因看下面「紀錄最後」和「記憶體不足」。"
elif [ "$LIB" = 沒有這個資料夾 ]; then echo "D. 整理有跑完，但照片沒有歸到「$T」：來源資料夾沒讀到，或這趟沒執行。"
elif [ "$DIS" = 沒有這個資料夾 ] || [ "$DIS" = 0 ]; then echo "E. 照片已歸檔，但展示版沒做出來。"
else echo "F. NAS 這邊都做好了（展示版 $DIS 張）：問題在 Cloud Sync 沒有上傳到 Drive。"; fi
echo; echo "== 數量 =="
echo "共用區 $T：$LIB 個檔案"
for m in 02 03; do echo "PhotoLibrary/2026/$m：$(cnt "$VOL/photo/PhotoLibrary/2026/$m") 個檔案"; done
echo "展示版 $T：$DIS 張；清單檔：$(ls -l --time-style=long-iso "$A/display/$T/manifest.json" 2>/dev/null | awk '{print $6,$7}')"
echo "總表 index.json：$(date -r "$A/display/index.json" '+%F %T' 2>/dev/null)"
cat "$A/display/index.json" 2>/dev/null
echo; echo "== 最近的紀錄檔 =="; ls -lt --time-style=long-iso "$A/logs" 2>/dev/null | awk 'NR>1&&NR<14{print $6,$7,$5,$8}'
echo; echo "== 自動更新 =="; cat "$A/logs/update.txt" 2>/dev/null
grep -m1 '^VERSION' "$A/photo_sorter.py" 2>/dev/null
echo; echo "== 紀錄最後 15 行（${LOG##*/}）=="; [ -n "$LOG" ] && tail -n 15 "$LOG" | cut -c1-200
echo; echo "== 紀錄裡的錯誤（最多 10 行）=="; [ -n "$LOG" ] && grep -E 'ERROR|Traceback|Error:|失敗 /' "$LOG" | head -10 | cut -c1-200
echo; echo "== 記憶體不足 =="; dmesg 2>/dev/null | grep -iE 'out of memory|killed process' | tail -5
echo; echo "== 空間 =="; df -h "$VOL" 2>/dev/null
echo; echo "== Cloud Sync =="; synopkg status CloudSync 2>&1 | head -3
