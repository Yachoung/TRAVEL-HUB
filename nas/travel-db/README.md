# 景點資料庫（travel-db）

抓公開資料、整理、檢查。目前只有**試跑**：台灣觀光署全部景點，加京都府 30 個景點。

## 安裝加試跑（DSM 任務排程 › 使用者定義的指令碼，使用者 root）
```
mkdir -p /volume1/docker/travel-db/data/logs && cd /volume1/docker/travel-db && curl -fsSL https://raw.githubusercontent.com/Yachoung/TRAVEL-HUB/main/nas/travel-db/update.sh -o update.sh && bash update.sh > data/logs/install.txt 2>&1 && bash run.sh > data/logs/run.txt 2>&1
```
看結果：File Station › docker › travel-db › data › logs ›「試跑_最新.txt」（沒有這個檔就看 install.txt 和 run.txt）。

## 檔案
- `data/trial/raw/`：原檔，不改。
- `data/trial/clean/`：整理版（一行一筆）。沒有票價、營業時間、交通時刻。
- `data/logs/`：報告。

## 授權
觀光署：政府資料開放授權條款第 1 版。Wikidata：CC0。維基百科：CC BY-SA 4.0，要標來源。
