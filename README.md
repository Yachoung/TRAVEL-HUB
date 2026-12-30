# TRAVEL-HUB 旅遊整合

從訂票、規劃、旅途中到回國回顧的旅遊整合系統。iPhone 加到主畫面使用，沒網路也打得開。

- 網址：https://yachoung.github.io/TRAVEL-HUB/
- 架構與規格：見 Claude 專案「旅遊程式專案」的「系統架構規劃」「地基規格」。

## 檔案
| 路徑 | 用途 |
|---|---|
| `index.html`、`css/app.css` | App 外殼 |
| `js/core.js` | 所有模組共用：資料文件、手機資料庫、同步、事件、接口、檔案位址 |
| `js/modules/*.js` | 各模組（旅程、探索、追蹤、相簿、我），每個模組一個檔案 |
| `sw.js` | 離線功能。**每次改版要把 CACHE 版本號加 1** |
| `tools/check-change.js` | 每次改完先跑：有沒有動到舊程式、影響誰、該跑哪些測試。有「擋下」就不能上線 |
| `tools/run-tests.py` | 把上面列出的測試同時跑完，只印沒過的；`--all` 跑全部 |
| `backend/Code.gs` | Apps Script 固定外殼（貼一次就好） |
| `backend/hub.js` | 後端邏輯，上傳到 Drive 私人資料夾時改名 `hub-vN.js` |
| `nas/photo-sorter/` | NAS 夜間照片整理程式（Python，收件夾 → 旅程每天資料夾），部署說明在裡面的 README |

## 安全
- 這個儲存庫是公開的：**不放任何金鑰、權杖、個人資料**。
- 金鑰放 Apps Script 指令碼屬性；權杖只存在各自的手機裡。
