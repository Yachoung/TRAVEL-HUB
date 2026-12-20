# 旅行照片整理程式（photo-sorter）v2

把 Synology Photos 共用空間「收件夾」裡的照片／影片，依拍攝時間自動歸到旅程的每天資料夾：

```
photo/收件夾/粗勇/IMG_5547.jpg
   → photo/2026京都大阪/Day7 12-11 大阪 勝尾寺・心齋橋・道頓堀/12-11_111507_粗勇_IMG_5547.jpg
```

- **預設是試跑**：只寫報告、不動檔案。加 `--execute` 才真的搬。
- 搬法：先複製 → 用雜湊（SHA-256）確認一模一樣 → 才刪收件夾原檔。原檔逐位元複製，不重新壓縮、不修圖。
- 時間：EXIF 拍攝時間（有時區就換算）→ App 檔名裡的時間 → 檔案時間（報告會標「⚠時間待確認」）。
- 富士 X-T5 時鐘是台灣時間：EXIF 寫 +08:00 時自動換算成日本時間（＋1 小時）。
- 同一張照片（雜湊相同）只留一份；不屬於任何旅程的留在收件夾、列在報告。
- **連拍篩選（v2）**：同一人 5 秒內、畫面幾乎一樣的照片分成一組，每組留最好的 2 張、其餘刪除；留下的若閉眼或臉糊、而同組有好的，也刪。單張照片不刪，只列「建議檢查」。
- 不連任何外部服務（只有第一次使用連拍篩選時，從 GitHub 下載一次人臉模型）。

## 檔案

| 檔案 | 用途 |
|---|---|
| `photo_sorter.py` | 主程式 |
| `cull.py` | 連拍篩選（人臉、閉眼、清晰度、相似度） |
| `trips.json` | 旅程設定：資料夾名稱、起訖日期、時區、每天資料夾名稱、相機時鐘 |
| `config.json` | NAS 路徑（只在第一次安裝時下載，之後更新不會覆蓋） |
| `run.sh` | 任務排程呼叫的指令（第一次會自動建立 Python 環境） |
| `update.sh` | 從 GitHub 下載最新版 |
| `Dockerfile`、`docker-compose.yml` | Python 環境（Container Manager 用） |
| `tests/` | 測試（開發用，NAS 不需要） |

NAS 上的位置：`/volume1/docker/photo-sorter/`，報告在裡面的 `logs/最新報告.txt`。

---

# 部署步驟（一步一步）

用 Windows 筆電的瀏覽器登入 DSM 最方便；手機瀏覽器也可以，但畫面小。
以下「任務排程」都在：**控制台 → 任務排程表 → 新增 → 排定的任務 → 使用者定義的指令碼**。

## 步驟 1　建立收件夾

1. 手機打開 **Synology Photos** →「共用空間」→ 右上角「＋」→「建立資料夾」→ 名稱 `收件夾`。
2. 權限：Synology Photos 網頁版 → 共用空間 → 在「收件夾」上按右鍵 →「存取權限」→ 指定家人帳號可「上傳」。
   **不要**勾「允許所有使用者及訪客檢視」。
3. 建議每個人在收件夾裡開一個自己名字的資料夾（例：`收件夾/粗勇/`）。資料夾名稱會變成新檔名裡的「來源」；沒有放子資料夾的，用相機型號（iPhone、X-T5）。

## 步驟 2　安裝程式（建立一個任務，按一次「執行」）

1. 新增任務：
   - 「一般」：任務名稱 `照片整理-安裝更新`，使用者 **root**，**取消勾選「已啟用」**（只在要更新時手動執行）。
   - 「任務設定」→ 使用者定義的指令碼，貼上這一行：
     ```
     mkdir -p /volume1/docker/photo-sorter && cd /volume1/docker/photo-sorter && curl -fsSL https://raw.githubusercontent.com/Yachoung/TRAVEL-HUB/main/nas/photo-sorter/update.sh | bash
     ```
2. 按「確定」→ 選這個任務 → 按上方「執行」。
3. 打開 File Station → `docker/photo-sorter`，應該看得到 `photo_sorter.py`、`trips.json`、`config.json` 等檔案。

> 之後程式有新版，只要再按一次這個任務的「執行」就會更新（不會蓋掉 `config.json`）。

## 步驟 3　確認收件夾路徑

1. 新增任務 `照片整理-檢查`，使用者 root，取消勾選「已啟用」，指令碼：
   ```
   bash /volume1/docker/photo-sorter/run.sh --check > /volume1/docker/photo-sorter/logs/檢查結果.txt 2>&1
   ```
2. 按「執行」。**第一次會花 1～3 分鐘**建立 Python 環境。
3. File Station 打開 `docker/photo-sorter/logs/檢查結果.txt`，要看到：
   ```
   inbox        /photo/收件夾  ✅ 存在
   output_root  /photo  ✅ 存在
   ```
   - 容器裡的 `/photo` ＝ NAS 的 `/volume1/photo`（Synology Photos 共用空間）。
   - 如果顯示 ❌，下面會列出上一層有哪些資料夾。用 File Station 對 `config.json` 按右鍵 →「以文字編輯器開啟」（需要先在套件中心裝「文字編輯器」），把 `"inbox"` 改成正確名稱，再執行一次檢查。
   - 如果共用空間不是 `/volume1/photo`（例如在 volume2），要改 `run.sh` 裡的 `-v /volume1/photo:/photo`。

## 步驟 4　試跑（不動檔案）

1. 把 5～10 張照片放進收件夾（手機 Synology Photos 上傳，或 File Station 拖進去）。
2. 新增任務 `照片整理-試跑`，使用者 root，取消勾選「已啟用」，指令碼：
   ```
   bash /volume1/docker/photo-sorter/run.sh
   ```
3. 按「執行」→ 打開 `docker/photo-sorter/logs/最新報告.txt`。會列出：
   - 「成功／會歸檔」：原檔 → 新資料夾／新檔名
   - 「略過（重複）」、「不屬於任何旅程」、「不支援的檔案」、「錯誤」
   - 同名的 `.csv` 可以用 Excel 開（Windows 不會亂碼）。
4. 看看日期、天數資料夾、檔名對不對。標「⚠時間待確認」的是沒有 EXIF、用檔案時間判斷的，要特別看。

## 步驟 5　實際執行＋每晚自動跑

1. 新增任務 `照片整理-每晚`，使用者 root，**勾選「已啟用」**：
   - 「排程」：每天、時間 03:00。
   - 指令碼：
     ```
     bash /volume1/docker/photo-sorter/run.sh --execute
     ```
2. 想馬上跑就選它按「執行」。完成後：
   - Synology Photos →「共用空間」→ `2026京都大阪` → 每天的資料夾裡會出現照片。
   - 收件夾裡只剩「不屬於任何旅程」和「不支援」的檔案。
3. 照片在 Synology Photos 裡 10 分鐘後還沒出現：網頁版 Synology Photos → 設定 → 共用空間 → 對該資料夾「重新索引」（只在沒出現時按，大量時很耗資源）。

## 步驟 6　Google Drive 自動下載（給沒有 NAS 帳號的人）

旅途中用旅遊 App 上傳的照片在 Google Drive，用 NAS 內建的 **Cloud Sync** 每天自動抓回收件夾，接著被步驟 5 整理。

1. 套件中心 → 安裝 **Cloud Sync** → 打開 →「＋」→ Google Drive → 用 `yachoung0621@gmail.com` 登入授權。
2. 設定：
   - 本機路徑：`photo/收件夾/雲端`（先在 File Station 建好 `雲端` 資料夾）
   - 遠端路徑：`2026 京阪紅葉旅 照片`
   - 同步方向：**只下載遠端變更**
   - 勾「**當來源資料夾的檔案被刪除時，不要刪除目的地的檔案**」
3. 「選擇性同步／篩選」：只勾 `Day1`～`Day9` 這 9 個資料夾，**不要勾**「收據」「私人區」「影片」「app 圖片」「其他（日期外）」。
4. 完成後 Cloud Sync 會持續下載新照片。

注意：
- App 檔名裡的上傳者（例如 `粗勇`）會被讀出來當「來源」，不會重複加前綴。
- App 壓縮過的單眼照片沒有 EXIF，程式改用 App 檔名裡的時間（App 已經處理過 +1 小時）。
- 程式整理完會刪掉收件夾的那份；如果 Cloud Sync 又抓下同一張，程式用雜湊認出是重複，直接刪掉，不會整理兩次。
- Drive 上的原本檔案不會被動到；回國確認 NAS 都有了，再自己決定要不要清 Drive。

## 連拍篩選

每次執行歸檔完，會檢查旅程每天資料夾：

| 判斷 | 方法 |
|---|---|
| 同一組連拍 | 同一個來源（檔名中間那段）、跟前一張相隔 ≤ 5 秒、畫面相似度（dHash 差距 ≤ 20） |
| 閉眼 | 人臉 106 點特徵，眼睛高/寬比 < 0.21；只看主角臉，不看背景路人 |
| 沒對焦 | 臉部清晰度 < 60；沒有臉的照片跟同組最清楚的比，低於 35% 算糊 |
| 誰留下 | 分數＝ −1000×閉眼人數 ＋ 40×主角臉數 ＋ 清晰度，每組留最高 2 張 |

- **試跑時**只列出「會刪除」，不會刪。實際執行會**直接刪除**。
- 有修圖版（`_edit`）的照片不會被刪；想保護某張，把檔名最後加 `_keep`（例：`…_IMG_5547_keep.jpg`）。
- 報告「━━ 連拍篩選 ━━」段落列出刪了哪些、為什麼；`連拍_日期.csv` 有每張的分數細節。
- 想關掉：`config.json` 裡 `"cull"` 的 `"enabled"` 改成 `false`。想每組只留 1 張：`"keep_per_group": 1`。
- 每張約 1 秒（NAS CPU），分析過的會記住，之後每晚只分析新照片。
- **建議開快照當保險**：套件中心裝「Snapshot Replication」→ 快照 → 選共用資料夾 `photo` →「設定」→ 啟用排程快照（每天、保留 14 天）。萬一刪錯，可以從快照救回。

## 新增一趟旅程

在 `trips.json` 的 `trips` 裡加一段（或請 Claude 改好推上 GitHub，再按「照片整理-安裝更新」的執行）：

```json
{
  "id": "2027-tokyo",
  "name": "東京行",
  "folder": "2027東京",
  "start": "2027-04-01",
  "end": "2027-04-06",
  "timezone": "Asia/Tokyo",
  "days": [{"date": "2027-04-01", "folder": "Day1 04-01 高雄→東京"}]
}
```

`days` 沒列到的日期會自動叫 `DayN MM-DD`。相機時鐘改成當地時間後，把 `cameras` 裡 X-T5 的 `clock_tz` 刪掉。

> 注意：`update.sh` 會用 GitHub 上的 `trips.json` 蓋掉 NAS 上的。旅程設定請一律改 GitHub 那份（這個儲存庫是公開的，只放旅程名稱和日期，不放個人資料）。

## 疑難

| 狀況 | 處理 |
|---|---|
| 報告說「上一次的整理還在跑」 | 前一次還沒結束，等它跑完 |
| 某張照片「錯誤」 | 原檔留在收件夾，報告有錯誤原因，截圖給 Claude |
| 日期錯一天 | 看報告的「時間來源」；標 ⚠ 的是檔案時間，告訴 Claude 是哪台相機 |
| 想看詳細紀錄 | `logs/紀錄_日期_執行.log` |

## 開發／測試

```
python3 tests/test_basic.py                         # 時區、X-T5、Orientation、複製驗證
python3 tests/test_cull.py                          # 連拍分組與取捨
python3 tests/make_sandbox.py <照片資料夾> <沙盒>     # 建一個模擬 NAS 結構
```

v1 已用京阪紅葉旅的真實照片（iPhone 16 Pro Max ×3、X-T5 ×3，含一張 EXIF 被清掉的）加上 HEIC、MOV、重複檔、旅程外照片測試過。v2 用勝尾寺的 X-T5 連拍（IMG_5565–5568）和模糊版本測過連拍篩選；人臉偵測結果跟 insightface 官方程式一致。
