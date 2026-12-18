/* 模組：我（設定、同步、備份） */
(function () {
  'use strict';
  const { esc } = TH;
  TH.register({
    id: 'me', title: '我・設定', tab: '我', icon: '⚙️',
    async render(view) {
      const s = await TH.settings.all();
      const all = await TH.docs.all();
      const dirty = all.filter((d) => d.dirty).length;
      view.innerHTML =
        '<h2>我的設定</h2><div class="card">' +
        '<label class="f"><span>我的名字</span><input type="text" id="s_name" value="' + esc(s.myName) + '"></label>' +
        '<div class="grid2"><label class="f"><span>每日步數上限（預設）</span><input type="number" id="s_steps" inputmode="numeric" step="500" value="' + esc(s.stepLimit) + '"></label>' +
        '<label class="f"><span>住宿開業或翻新（幾年內）</span><input type="number" id="s_years" inputmode="numeric" value="' + esc(s.hotelYears) + '"></label></div>' +
        '<label class="f"><span>機票雷達網址</span><input type="url" id="s_radar" value="' + esc(s.radarUrl) + '" placeholder="https://script.google.com/macros/s/…/exec"></label>' +
        '<button class="btn" id="s_save">儲存</button></div>' +
        '<h2>分享給朋友</h2><div class="card"><div class="row" style="flex-wrap:wrap">' +
        '<button class="btn sec" id="s_shareapp">分享旅遊整合 App</button>' +
        (s.radarUrl ? '<button class="btn sec" id="s_shareradar">分享便宜機票雷達</button>' : '') +
        '</div><p class="muted small" style="margin-bottom:0">朋友打開後可以加到主畫面。現在資料只存在你的手機，朋友看不到你的收藏和行程；設定雲端同步後才能一起看。</p></div>' +
        '<h2>雲端同步</h2><div class="card">' +
        '<p class="muted small" style="margin-top:0">沒設定時，資料只存在這支手機。設定後端後，資料會同步到你的 Google 試算表，其他成員也看得到。</p>' +
        '<label class="f"><span>後端網址</span><input type="url" id="s_url" value="' + esc(s.backendUrl) + '" placeholder="https://script.google.com/macros/s/…/exec"></label>' +
        '<label class="f"><span>通行權杖（像密碼一樣，不要截圖給別人）</span><input type="password" id="s_tok" value="' + esc(s.token) + '" autocomplete="off"></label>' +
        '<div class="row"><button class="btn" id="s_conn">儲存並同步</button><span class="muted small">' + (dirty ? dirty + ' 筆還沒上傳' : '') + '</span></div>' +
        (s.token ? '<div class="row" style="margin-top:10px;gap:6px;flex-wrap:wrap"><button class="btn sec small" id="s_show">顯示權杖</button>' + (['editor', 'viewer'].includes(s.role) ? '' : '<button class="btn sec small" id="s_rot">🔄 換一組新的權杖</button>') + '</div>' : '') + '</div>' +
        (['editor', 'viewer'].includes(s.role) ? '' : '<h2>AI 金鑰</h2><div class="card"><div class="small muted" id="k_st">讀取中…</div>' +
        '<label class="f"><span>Gemini 金鑰（貼上後按儲存；只會存進你自己的後端，不會出現在 App 或手機裡）</span><input type="password" id="k_val" autocomplete="off" placeholder="AIza…"></label>' +
        '<div class="row"><button class="btn" id="k_save">儲存</button><button class="btn sec" id="k_test">測試</button></div>' +
        '<p class="small muted" style="margin:8px 0 0">用途：影片重點、截圖辨識店名。到 aistudio.google.com/apikey 建立（選「新專案」才是免費版）。</p></div>') +
        (['editor', 'viewer'].includes(s.role) ? '' : '<h2>📲 iPhone 捷徑（一鍵收藏）</h2><div class="card" id="sc_box"><p class="small" style="margin-top:0">看到 IG、脆、影片畫面、網頁截圖 → 按「分享」→「存到口袋名單」：iPhone 自己辨識文字，AI 找出店名、商品、價格，自動定位後存進口袋名單，跳通知告訴你加了哪些。</p>' +
        '<button class="btn block" id="sc_make">' + (s.shortcutToken ? '看捷徑設定' : '產生捷徑設定') + '</button><div id="sc_out"></div></div>') +
        '<h2>備份</h2><div class="card"><div class="kv"><span>手機裡的資料</span><b>' + all.filter((d) => !d.deleted).length + ' 筆</b></div>' +
        '<div style="margin-top:10px"><button class="btn sec small" id="s_export">匯出備份檔</button></div></div>' +
        '<p class="muted small" style="text-align:center">旅遊整合 v' + TH.VERSION + '</p>';
      TH.$('#s_shareapp', view).onclick = () => TH.share({ title: '旅遊整合', text: '旅遊整合 App：行程、口袋名單、便宜機票', url: TH.appUrl() });
      const sr = TH.$('#s_shareradar', view);
      if (sr) sr.onclick = () => TH.share({ title: '便宜機票雷達', text: '高雄出發的便宜機票，每週自動更新', url: s.radarUrl });
      TH.$('#s_save', view).onclick = async () => {
        await TH.settings.set({ myName: TH.$('#s_name', view).value.trim(), stepLimit: Number(TH.$('#s_steps', view).value) || 18000, hotelYears: Number(TH.$('#s_years', view).value) || 5, radarUrl: TH.$('#s_radar', view).value.trim() });
        TH.toast('已儲存');
      };
      const tokIn = TH.$('#s_tok', view);
      if (TH.$('#s_show', view)) TH.$('#s_show', view).onclick = (e) => { tokIn.type = tokIn.type === 'password' ? 'text' : 'password'; e.target.textContent = tokIn.type === 'password' ? '顯示權杖' : '隱藏權杖'; };
      if (TH.$('#s_rot', view)) TH.$('#s_rot', view).onclick = async () => {
        if (!confirm('換新的權杖後，舊的立刻失效。\n這支手機會自動換好；電腦或其他裝置要重新貼上新的權杖。\n確定要換嗎？')) return;
        try {
          const r = await TH.api('token.rotateOwner');
          await TH.settings.set({ token: r.token });
          tokIn.value = r.token; tokIn.type = 'text';
          TH.toast('已換新權杖。電腦上請貼上新的權杖再按「儲存並同步」', 6000);
        } catch (e) { TH.toast('更換失敗：' + e.message); }
      };
      if (TH.$('#sc_make', view)) TH.$('#sc_make', view).onclick = async () => {
        let tok = (await TH.settings.all()).shortcutToken;
        if (!tok) {
          try { tok = (await TH.api('token.create', { role: 'editor', note: 'iPhone 捷徑' })).token; await TH.settings.set({ shortcutToken: tok }); }
          catch (e) { return TH.toast('失敗：' + e.message); }
        }
        const url = (await TH.settings.all()).backendUrl;
        const copy = (label, v) => '<div class="f"><span>' + label + '</span><div class="row" style="gap:6px"><input class="grow" readonly value="' + TH.esc(v) + '"><button class="btn sec small" data-cp="' + TH.esc(v) + '">複製</button></div></div>';
        TH.$('#sc_out', view).innerHTML = '<div style="margin-top:10px">' + copy('① 網址', url) + copy('② 捷徑專用權杖（只給捷徑用，可以單獨停用）', tok) +
          '<ol class="small sc-steps">' +
          '<li>打開「<b>捷徑</b>」App → 右上「＋」→ 上方名稱改成「<b>存到口袋名單</b>」。</li>' +
          '<li>按下方「ⓘ」或「設定」→ 打開「<b>在分享表單中顯示</b>」，接收類型只留「<b>影像</b>」。</li>' +
          '<li>加入動作「<b>從影像擷取文字</b>」（輸入選「捷徑輸入」）。</li>' +
          '<li>加入動作「<b>合併文字</b>」（用「新行」合併上一步的文字）。</li>' +
          '<li>加入動作「<b>取得 URL 內容</b>」：網址貼上①；展開「顯示更多」→ 方法選「<b>POST</b>」→ 要求本文選「<b>JSON</b>」，新增 3 個欄位：<br>　• 文字　鍵 <code>api</code>　值 <code>quick.add</code><br>　• 文字　鍵 <code>token</code>　值 貼上②<br>　• 字典　鍵 <code>args</code>，裡面新增：文字　鍵 <code>text</code>　值 選變數「合併後的文字」</li>' +
          '<li>加入動作「<b>取得字典值</b>」：鍵 <code>data</code>。再加一個「<b>取得字典值</b>」：鍵 <code>msg</code>。</li>' +
          '<li>加入動作「<b>顯示通知</b>」（內容選上一步的「字典值」）。完成！</li></ol>' +
          '<p class="small muted">使用：截圖後點左下角縮圖 → 分享 →「存到口袋名單」。一次可以選好幾張截圖（影片可以多截幾個畫面）。加入的地點會標「📲 捷徑自動加入」，回 App 按「✓ 沒問題」確認。<br>網頁文章：Safari 閱讀器全選拷貝，到「探索 › 影片・文章」貼上分析。</p>' +
          '<button class="btn sec small" id="sc_off" style="color:var(--bad)">停用捷徑權杖（手機遺失時）</button></div>';
        TH.$('#sc_out', view).querySelectorAll('[data-cp]').forEach((b) => (b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.cp); TH.toast('已複製'); } catch (e) { b.previousElementSibling.select(); TH.toast('請長按拷貝'); } }));
        TH.$('#sc_off', view).onclick = async () => {
          if (!confirm('停用後，捷徑就不能用了（要重新產生、重新貼權杖）。確定？')) return;
          try { await TH.api('token.revoke', { token: tok }); await TH.settings.set({ shortcutToken: '' }); TH.toast('已停用'); TH.render(); } catch (e) { TH.toast('失敗：' + e.message); }
        };
      };
      const kst = TH.$('#k_st', view) || document.createElement('div');
      const kload = async () => { try { const r = await TH.api('config.status'); kst.innerHTML = 'Gemini：' + (r.GEMINI_KEY ? '✅ ' + TH.esc(r.GEMINI_KEY) : '⚠️ 還沒設定') + '<br>Google 地圖：' + (r.GOOGLE_MAPS_KEY ? '✅' : '⚠️ 還沒設定') + '　SerpApi：' + (r.SERPAPI_KEY ? '✅' : '⚠️ 還沒設定'); } catch (e) { kst.textContent = /權限|owner|擁有者/.test(e.message) ? '只有擁有者可以設定金鑰' : '要先設定雲端同步（' + e.message + '）'; } };
      if (!TH.$('#k_st', view)) {} else if (s.backendUrl) kload(); else kst.textContent = '要先設定下面的雲端同步';
      if (TH.$('#k_save', view)) TH.$('#k_save', view).onclick = async () => {
        const v = TH.$('#k_val', view).value.trim(); if (!v) return TH.toast('先貼上金鑰');
        try { await TH.api('config.set', { name: 'GEMINI_KEY', value: v }); TH.$('#k_val', view).value = ''; TH.toast('已儲存'); kload(); } catch (e) { TH.toast('儲存失敗：' + e.message); }
      };
      if (TH.$('#k_test', view)) TH.$('#k_test', view).onclick = async () => {
        kst.textContent = '測試中…';
        try { const r = await TH.api('ai.ping'); TH.toast('AI 正常：' + r.reply); kload(); } catch (e) { kst.textContent = '測試失敗：' + e.message; }
      };
      TH.$('#s_conn', view).onclick = async () => {
        await TH.settings.set({ backendUrl: TH.$('#s_url', view).value.trim(), token: TH.$('#s_tok', view).value.trim() });
        TH.sync.status();
        try { const r = await TH.sync.run(); TH.toast(r.skipped ? '已儲存（目前離線或沒有網址）' : '同步完成：上傳 ' + r.pushed + ' 筆、下載 ' + r.pulled + ' 筆'); }
        catch (e) { TH.toast('同步失敗：' + e.message, 4000); }
        TH.render();
      };
      TH.$('#s_export', view).onclick = () => {
        const blob = new Blob([JSON.stringify({ app: 'TRAVEL-HUB', version: TH.VERSION, exported: new Date().toISOString(), docs: all }, null, 1)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'travel-hub-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
      };
    },
  });
})();
