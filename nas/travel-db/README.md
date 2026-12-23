# 景點資料庫（travel-db）

抓公開資料、整理、檢查。兩種跑法：

- **試跑**（`run.sh`）：台灣觀光署全部景點，加京都府 30 個景點。
- **全日本**（`run.sh --full`）：47 都道府縣有文化財、史蹟等指定，而且至少有 5 種語言維基條目的景點，每縣最多 400 個。

## 安裝加試跑（DSM 任務排程 › 使用者定義的指令碼，使用者 root）
```
mkdir -p /volume1/docker/travel-db/data/logs && cd /volume1/docker/travel-db && curl -fsSL https://raw.githubusercontent.com/Yachoung/TRAVEL-HUB/main/nas/travel-db/update.sh -o update.sh && bash update.sh > data/logs/install.txt 2>&1 && bash run.sh > data/logs/run.txt 2>&1
```
看結果：File Station › docker › travel-db › data › logs ›「試跑_最新.txt」（沒有這個檔就看 install.txt 和 run.txt）。

## 全日本版（使用者 root）
```
cd /volume1/docker/travel-db && bash update.sh > data/logs/install.txt 2>&1 && bash run.sh --full > data/logs/full.txt 2>&1
```
- 看進度和結果：`data/logs/全日本_最新.txt`，每做完一個縣就更新。
- 最多跑 6 小時，而且 02:50、06:50 前會停（07:00 是照片整理）。沒做完就再執行一次，會接著做；抓過的不重抓。
- 只做幾個縣：`--full --regions JP-37,JP-38`。
- 排除行政區（都道府縣、市町村），報告會列出排除了哪些。

## 檔案
- `data/full/`：全日本版的原檔（raw）、整理版（clean/jp_places.jsonl）、進度（state.json）。
- `data/trial/raw/`：原檔，不改。
- `data/trial/clean/`：整理版（一行一筆）。沒有票價、營業時間、交通時刻。
- `data/logs/`：報告。

## 授權
觀光署：政府資料開放授權條款第 1 版。Wikidata：CC0。維基百科：CC BY-SA 4.0，要標來源。
