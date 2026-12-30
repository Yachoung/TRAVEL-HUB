# 畫面流程測試（假資料、假後端，不碰正式資料）
需要 node、python3、playwright（chromium）。在儲存庫根目錄執行：
- `python3 tests-ui/ui.py`：主要畫面走一遍，截圖在 /tmp/shots/。
- `python3 tests-ui/before.py`：行前頁走一遍，截圖在 /tmp/shots/before/。
- `python3 tests-ui/e2e.py`：兩支手機同步、同時改同一筆。
- 單元測試：`node --test backend/tests/*.test.js`、`python3 nas/travel-db/tests/test_travel_db.py`。
- `python3 tests-ui/smooth.py`：新手試用後的修正（提示、復原、重排、成員有帳、篩選、篩選後下載）。
- 一次跑很多支：`python3 tools/run-tests.py`（跑這次改動相關的）、加名稱跑指定的、`--all` 跑全部。直接用 python3 跑單支時會共用 8765 埠，不能同時開兩支。
