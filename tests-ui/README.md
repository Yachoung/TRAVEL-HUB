# 畫面流程測試（假資料、假後端，不碰正式資料）
需要 node、python3、playwright（chromium）。在儲存庫根目錄執行：
- `python3 tests-ui/ui.py`：主要畫面走一遍，截圖在 /tmp/shots/。
- `python3 tests-ui/before.py`：行前頁走一遍，截圖在 /tmp/shots/before/。
- `python3 tests-ui/e2e.py`：兩支手機同步、同時改同一筆。
- 單元測試：`node --test backend/tests/*.test.js`、`python3 nas/travel-db/tests/test_travel_db.py`。
- `python3 tests-ui/operator/run.py`：AI 模擬操作者。Gemini 只看截圖決定按哪裡，跑 3 個任務，結果由程式對答案。推上 `operator-test` 分支會在 GitHub 執行，報告在 `operator-report` 分支。
