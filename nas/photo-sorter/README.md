# 旅行照片整理程式（photo-sorter）v2

把 Synology Photos 共用空間「收件夾」裡的照片／影片，依拍攝時間自動歸到旅程的每天資料夾：

```
photo/收件夾/粗勇/IMG_5547.jpg
   → photo/2026京都大阪/Day7 12-11 大阪 勝尾寺・心齋橋・道頓堀/12-11_111507_粗勇_IMG_5547.jpg
```

- **預設是試跑**：只寫報告、不動檔案。加 `--execute` 才真的搬。
- 搬法：先複製 → 用雜湊（SHA-256）確認一模一樣 → 才刪收件夾原檔。原檔逐位元複製，不重新壓縮、不修圖。
- 時間：EXIF 拍攝時間（有時區就換算）→ App 檔名裡的時間 → 檔名（`12-8_粗勇_…`）或來源資料夾（`雲端/Day4 12-08 …`）的日期，時分秒用同名原檔或前後 IMG 編號推估 → 最後才用檔案時間。後兩種報告會標「⚠時間待確認」。
- 富士 X-T5 時鐘是台灣時間：EXIF 寫 +08:00 時自動換算成日本時間（＋1 小時）。
- 同一張照片（雜湊相同）只留一份；不屬於任何旅程的留在收件夾、列在報告。
- 沒有拍攝時間的照片（例如從 App 下載的修圖版、要上傳 IG 的副本）會先跟已整理的照片比對畫面：畫面相同就當重複，刪掉收件夾這份、保留已整理的那張。裁切過比例的（例如裁成 IG 4:5）比對不到，會留在收件夾。
- **連拍篩選（v2）**：同一人 20 秒內、畫面幾乎一樣的照片分成一組，每組只留最好的 1 張、其餘移到待刪照片 30 天；留下的若閉眼或臉糊、而同組有好的，也刪。單張照片不刪，只列「建議檢查」。
- 不連任何外部服務（只有第一次使用連拍篩選時，從 GitHub 下載一次人臉模型）。

## 檔案

| 檔案 | 用途 |
|---|---|
| `photo_sorter.py` | 主程式 |
| `cull.py` | 連拍篩選（人臉、閉眼、清晰度、相似度） |
| `clock_check.py` | 相機時鐘檢查（用同場景的手機照片校正單眼時間）＋刪除同一張照片的重複副本 |
| `enhance.py` | 自動修圖（成品 `_edit.jpg`，原檔不動） |
| `retouch_standard.json` | 修圖標準（環境、臉部的數值） |
| `display.py` | 展示版（長邊 2560、品質 88）＋清單檔 `manifest.json`，給 TRAVEL-HUB 讀 |
| `backup.py` | 每天把 TRAVEL-HUB 的資料庫、用到的圖片、整套程式存到 `backups/`；`python backup.py export 日期 資料夾` 轉成 CSV 還原 |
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
   - 「排程」：每天、時間 07:00（白天不在家時跑；23:30 後不再開始新的影片）。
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

1. 套件中心 → 安裝 **Cloud Sync** → 打開 →「＋」→ Google Drive → 用 `yachoung7340@gmail.com` 登入授權。
2. 設定：
   - 本機路徑：`photo/收件夾/雲端`（先在 File Station 建好 `雲端` 資料夾）
   - 遠端路徑：`旅遊資訊/2026 京阪紅葉旅 照片`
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

- **試跑時**只列出「會刪除」，不會刪。實際執行會移到 `docker/photo-sorter/待刪照片/<日期>/`，**30 天後才刪除**（12/24 起）。要救回：搬回原本的旅程資料夾，檔名最後加 `_keep`。
- 有修圖版（`_edit`）的照片不會被刪；想保護某張，把檔名最後加 `_keep`（例：`…_IMG_5547_keep.jpg`）。
- 報告「━━ 連拍篩選 ━━」段落列出刪了哪些、為什麼；`連拍_日期.csv` 有每張的分數細節。
- 想關掉：`config.json` 裡 `"cull"` 的 `"enabled"` 改成 `false`。想每組留 2 張：`"keep": 2`。
- 每張約 1 秒（NAS CPU），分析過的會記住，之後每晚只分析新照片。
- **建議開快照當保險**：套件中心裝「Snapshot Replication」→ 快照 → 選共用資料夾 `photo` →「設定」→ 啟用排程快照（每天、保留 14 天）。萬一刪錯，可以從快照救回。

## 相機時鐘檢查（v2.4）

單眼（X-T5）的時鐘有時是台灣時間、有時已改日本時間；App 上傳的檔名有的加了 +1 小時、有的沒加。
這個檢查拿**同一個場景、前後 2.5 小時內的手機照片**（iPhone 的 EXIF 有正確時區）跟單眼照片比對畫面，
算出時間差：接近 0 分＝對、接近 +60＝少 1 小時、接近 −60＝多 1 小時。沒 EXIF 的單眼照片（App 壓縮版）用編號緊鄰、
有 EXIF 的那張判斷。時間連續的一批照片一起投票決定。

只檢查**已歸檔**的旅程資料夾，不碰收件夾。建兩個任務（使用者 root，**都取消勾選「已啟用」**，要用時按「執行」）：

| 任務名稱 | 指令碼 | 做什麼 |
|---|---|---|
| `Photo clock check` | `bash /volume1/docker/photo-sorter/run.sh --clock` | 試跑：只產生報告 `logs/時鐘檢查_最新.txt` |
| `Photo clock fix` | `bash /volume1/docker/photo-sorter/run.sh --clock --execute` | 照報告改檔名（`_edit` 一起改、跨天會搬資料夾） |

- 先跑 check、看報告，沒問題才跑 fix。改過的紀錄在 `state/clock_fixes.json`。
- 報告裡「無法判斷」＝那批照片附近沒有同場景的手機照片，不會動它；「需確認」＝證據互相矛盾，請截圖給 Claude。
- 修好之後再跑一次 check，應該全部「正確」。
- 只檢查 `trips.json` 裡標 `"check_clock": true` 的相機。每張約 0.2 秒，比對結果記在 `state/clock_cache.json`。

### 判斷標準（12/21 定案）
1. **先刪重複**：同原名（去掉「(1)」）、畫面相同的兩份，只留有拍攝資料（EXIF）、畫質較好的那份。
2. **有 EXIF 的單眼照片**：預設相信；要改必須有 ≥2 張不同的手機照片都說要改。
3. **App 壓縮、沒 EXIF 的**：同一批多數決（≥70%），或 ≥60% 且跟整趟同類結論一致。
4. **時間本來就是推估的那批**（秒數幾乎都是 5 的倍數）：不做整點平移；有清楚的同場景手機照片（≥40 點）才直接用那張的時間。
5. **證據矛盾**：同 4，逐張看；沒有就列「需確認」。
6. **沒有證據的一批**：整趟同類 ≥80% 同一結論才套用，標「推估」。

## 自動修圖（v3，每晚整理後自動跑）

標準寫在 `retouch_standard.json`（使用者 2026-12-23 同意）。改數字就改修法；要讓舊照片照新標準重修，把 `style` 改成新名字。

- 每張都從原檔修，成品 `<原名>_edit.jpg`，原檔不動。先分 11 種環境調背景，再看臉。
- 臉：太暗補一點、太亮收一點、淡化投在臉上的黑影（只在眼睛以下）、減黃。唇、眼下、眉毛的輕微調整只在 `trips.json` 有 `"portrait": true` 的旅程做（同行都是大人才開），夜景不做。
- 不做：AI 重畫臉、瘦臉、改五官、去痘（小痣會被誤刪，整批跑沒人檢查）。teamLab 等彩色燈光完全不動。
- 換標準時，已存在的 `_edit` 會重修；換下來的先放 `state/old_edits/<日期>/`，30 天後刪。之後家人放進來的 `_edit` 不會動。
- 日夜用拍攝時間＋日落判斷（照片有 GPS 用 GPS，沒有用旅程時區）。
- 一天最多 10 小時、8,000 張，而且最晚 20:30 停（留 3 小時做展示版和認臉），沒修到的隔天接著修。紀錄在 `state/retouch_state.json`，報告 `logs/修圖_最新.txt`。
- 關掉：`config.json` 加 `"enhance": {"enabled": false}`；單次不修：`run.sh --execute --no-enhance`。

## 展示版＋清單檔（v2.6，每晚修圖後自動跑）

- 輸出到 `/volume1/docker/photo-sorter/display/<旅程資料夾>/<每天資料夾>/<原名>.jpg`，每趟一份 `manifest.json`，總表 `display/index.json`。
- 每張照片一個展示版：有 `_edit` 用修圖版，沒有用原檔。長邊 2560（小圖不放大）、品質 88、漸進式 JPEG；圖檔裡只留拍攝時間，**GPS 只寫在清單檔**。
- 清單檔每張：`id`（來源＋原名的雜湊，時鐘修正改時間也不變）、`day`、`t`（當地時間）、`src`（誰拍的）、`orig`（NAS 原檔路徑）、`file`、`edited`、`w`、`h`、`gps`。影片先列 `kind: video`、`file: null`。
- 原檔改名、刪除後，下次執行會刪掉舊展示版、重做清單。報告：`logs/展示版_最新.txt`。
- **上傳到 Drive**：Cloud Sync 另建一個任務，本地 `docker/photo-sorter/display` → Google Drive「TRAVEL-HUB 展示區」，方向「僅上傳本地變更」，**不要勾**「來源刪除時不刪除目的地檔案」（舊展示版要跟著刪）。跟下載收件夾的那個任務分開，互不監看。
- **為什麼有 display_work**：容器直接寫進 `display` 的檔案，Cloud Sync 收不到通知、不會上傳。`run.sh --execute` 讓程式寫在 `display_work`，再由 NAS 本機 rsync 到 `display`。Cloud Sync 仍然只看 `display`。
- **展示區的共用**：資料夾在 `yachoung7340`，App 後端用 `yachoung0621`。要把「TRAVEL-HUB 展示區」共用給 `yachoung0621@gmail.com`（檢視者），並把一般存取權設成「知道連結的任何人：檢視者」，否則 App 讀不到照片。
- 只同步部分旅程：`config.json` 加 `"display": {"trip_ids": ["2026-kyoto-osaka"]}`。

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
python3 tests/test_clock.py                         # 相機時鐘檢查（模擬：正確／多 1 小時／少 1 小時）
python3 tests/test_display.py                       # 展示版：2560、不放大、不含 GPS、改名後 id 不變
python3 tests/make_sandbox.py <照片資料夾> <沙盒>     # 建一個模擬 NAS 結構
```

v1 已用京阪紅葉旅的真實照片（iPhone 16 Pro Max ×3、X-T5 ×3，含一張 EXIF 被清掉的）加上 HEIC、MOV、重複檔、旅程外照片測試過。v2 用勝尾寺的 X-T5 連拍（IMG_5565–5568）和模糊版本測過連拍篩選；人臉偵測結果跟 insightface 官方程式一致。

## 從手機備份找旅程（scan.sh，只讀）
- `scan.sh NAS帳號 住家縣市英文`：讀指定帳號的 Synology Photos 個人空間和共用區 PhotoLibrary，找出外出旅遊的日期。照片資料夾掛成唯讀、容器不連網路，不影響每晚的整理。
- 結果在 `scan/`：`旅程清單.txt`、`旅程明細.txt`、`歐洲照片檢查.txt`（diag.sh）、`scan_log.txt`（進度）。中斷後再執行會接著跑。
- 測試：`python3 tests/test_trip_scan.py`。地名資料 `places.json.gz`：GeoNames（CC BY 4.0）、taiwan-atlas（MIT）。

## 從手機備份匯入旅程（v3.1，每晚自動）
- `trips.json` 有 `"phone": true` 的旅程：`run.sh --execute` 先跑 `phone_import.py`（備份掛唯讀、不連網路）決定要複製哪些，再由 NAS 本機複製到旅程資料夾（`cp --reflink=auto`）。備份的原檔不搬、不刪、不改。帳號和住家縣市讀 `scan/account.txt`（執行 `scan.sh` 時寫入，不進儲存庫）。
- 不收：螢幕截圖、LINE／下載的圖、原況照片短片、在住家縣市拍的、旅程已經有的。複製過的記在 `scan/imported.list`，之後被連拍篩選刪掉也不會再回來。
- `"exclude": ["IMG_1234"]`：不放進 App，檔案留著。
- 影片：照片上傳後跑 `display_video.py`，轉 1080p H.264＋封面，每晚最多 4 小時，沒做完隔天接著做。第一次會用 pip 把 ffmpeg 裝到 `state/pylib`。報告 `logs/影片_最新.txt`、`logs/手機匯入.txt`、`scan/匯入報告.txt`。
- 沒修到的照片先展示原圖。
- 測試：`bash tests/test_phone.sh`（python 要有 Pillow、numpy、opencv、imageio-ffmpeg）。

## 家人的旅行照片（要本人同意）
- 本人在自己的 Synology Photos 個人空間最上層建資料夾「同意旅行整理」，隔天的整理才會讀；刪掉資料夾就停。
- 只開旅程那幾個月的 `年/月` 資料夾，只收旅程日期內、不在住家縣市拍的；國外旅程期間在台灣拍的不收（出發和回國當天除外，沒去的人不會被混進來）；截圖、LINE 圖不收；跟旅程資料夾裡已有的比時間和畫面，重複的不收。
- 候選照片複製到「同意旅行整理／<旅程>」給本人挑：不要的移到「不要」資料夾（**不要按刪除**：Synology Photos App 刪除時可能連手機裡那張一起刪）。挑好在「同意旅行整理」裡建資料夾「可以了」，下一次整理才放進旅程相簿，放完會自動拿掉「可以了」。
- 不想挑的：改建「旅行照片直接進相簿」資料夾（裡面不用放東西），候選照片直接進旅程相簿，不要的之後在 App 按「移除」。兩個都建時以這個為準。
- 展示區超過 13.5 GB 時先不加家人的照片（免費 15 GB）。
- 跟別人拍到同一幅畫、同一道菜（沒有人、10 分鐘內、同地點、取景差不多）：App 只顯示最清楚的一張，其他先收起來，不刪檔（display.py hide_alike）。
- 紀錄：`logs/家人匯入.txt`（只有張數）、`scan/family/<帳號>/`（只有 root 能看）。

## 照片由 NAS 直接給 App（photo_server.sh，2026-12-25）
- 使用者同意只開放一個唯讀的照片出口。DSM、原檔、個人空間都不開放。沒執行過 `setup` 之前，每天的整理跟原本完全一樣。
- 兩個容器：`photo-web`（nginx，沒有對外網路，只掛 display_work 和 thumbs、唯讀）；`photo-gate`（Tailscale，自己的身分，Funnel 只接 photo-web，看不到照片檔）。
- 每個檔案的網址各自簽章，2～4 天失效；清單檔（有拍照位置）只有後端拿得到，5 分鐘失效。沒有簽章、過期、改檔名都是 404。
- 設定：DSM 任務排程（root，手動執行一次）`cd /volume1/docker/photo-sorter && bash photo_server.sh setup`，照 `photo-server/下一步.txt` 做，最後把 `設定碼.txt` 貼進 App 管理員設定。密鑰不進 GitHub。
- `newkey`：所有發出去的網址馬上失效。`off`：馬上關掉。`check`：每天整理時自動跑，每兩週更新 nginx 和 Tailscale。紀錄 `logs/照片出口.txt`。
- 開了以後不再更新 display（雲端那份停在原地當退路），Cloud Sync 不用再開。
- 測試：`python3 tests/test_thumbs.py`、`bash tests/test_photo_server.sh`（要有 docker；真的 nginx＋假的 Tailscale，Funnel 本身沒辦法在這裡測）。
