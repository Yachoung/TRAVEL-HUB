/* 模組：我（一般設定）＋ 管理員（#/me/admin）
 * 一般使用者只看到：我的設定、同步狀態、分享、加入家人旅程。
 * 管理員頁（後端網址、權杖、AI 金鑰、iPhone 捷徑、機票雷達、管理員密碼、備份）：
 *   擁有者的手機（settings 沒有 role）直接進；家人的手機要輸入管理員密碼（後端 admin.unlock 驗證，
 *   成功後這次開 App 期間用擁有者權杖操作，重開 App 或按「鎖上」就失效）。
 */
(function () {
  'use strict';
  const { esc } = TH;
  const isFamily = (s) => ['editor', 'viewer'].includes(s.role);
  const ago = (t) => { if (!t || t < 1e11) return '還沒同步過'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? '剛剛' : m < 60 ? m + ' 分鐘前' : m < 1440 ? Math.round(m / 60) + ' 小時前' : Math.round(m / 1440) + ' 天前'; };

  /* ---------- 一般「我」頁 ---------- */
  async function home(view) {
    const s = await TH.settings.all();
    const all = await TH.docs.all();
    const dirty = all.filter((d) => d.dirty).length;
    const last = await TH.meta.get('lastPull', 0);
    const fam = isFamily(s);
    view.innerHTML =
      '<h2>我的設定</h2><div class="card">' +
      '<label class="f"><span>我的名字（記帳、伴手禮會顯示）</span><input type="text" id="s_name" value="' + esc(s.myName) + '"></label>' +
      '<div class="grid2"><label class="f"><span>每日步數上限</span><input type="number" id="s_steps" inputmode="numeric" step="500" value="' + esc(s.stepLimit) + '"></label>' +
        '<label class="f"><span>每日步數下限（太少會提醒，0＝不提醒）</span><input type="number" id="s_min" inputmode="numeric" step="500" value="' + esc(s.stepMin) + '"></label>' +
      '<label class="f"><span>住宿開業幾年內</span><input type="number" id="s_years" inputmode="numeric" value="' + esc(s.hotelYears) + '"></label></div>' +
      '<button class="btn" id="s_save">儲存</button></div>' +
      '<h2>同步</h2><div class="card">' +
      (s.backendUrl && s.token
        ? '<div class="row"><div class="grow">✅ 已連線' + (fam ? '（' + (s.role === 'viewer' ? '只能看' : '可以一起編輯') + '）' : '') + '<div class="small muted">上次同步：' + ago(last) + (dirty ? '・' + dirty + ' 筆還沒上傳' : '') + '</div></div>' +
          '<button class="btn sec small" id="s_sync">立即同步</button></div>'
        : '<p style="margin-top:0">還沒連線，資料只存在這支手機。</p>' +
          '<div class="small muted">家人給你邀請碼的話，輸入就能加入：</div>' +
          '<div class="row" style="gap:6px;margin-top:6px"><input id="j_code2" class="grow" maxlength="8" autocapitalize="characters" placeholder="6 碼邀請碼" style="text-transform:uppercase;letter-spacing:3px"><button class="btn" id="j_go2">加入</button></div>') +
      '</div>' +
      (s.backendUrl && s.token ? '<h2>我的裝置</h2><div class="card tap row" id="s_dev"><div class="grow"><b>加我的另一台裝置</b><div class="small muted">平板、電腦或另一支手機，不用再請人邀請</div></div><span>›</span></div>' : '') +
      (fam ? '' : '<h2>家人與親友</h2><div class="card tap row" id="s_people"><div class="grow"><b>👨‍👩‍👧 邀請家人、朋友一起用</b><div class="small muted">邀請一次就好，之後每趟旅程勾選誰有參加</div></div><span>›</span></div>') +
      '<h2>照片暫存</h2><div class="card row"><div class="grow"><b id="s_pics">計算中…</b><div class="small muted">看過的相簿存在這支裝置，再打開不用等。清掉不會刪除照片，下次看會重新下載。</div></div><button class="btn sec small" id="s_picx" style="flex:none" disabled>清除</button></div>' +
      (s.backendUrl && s.token ? '<div class="card"><label class="row"><span class="grow"><b>開著 App 就先存照片</b><span class="small muted" style="display:block">不用打開相簿。全部約 500 MB，用行動網路時可以先關掉。</span></span><input type="checkbox" id="s_auto" style="flex:none;width:26px;height:26px"></label><div class="small" id="s_autot" style="margin-top:8px" hidden></div></div>' : '') +
      '<h2>分享</h2><div class="card"><div class="row" style="flex-wrap:wrap">' +
      '<button class="btn sec" id="s_shareapp">分享旅遊整合 App</button>' +
      (s.radarUrl ? '<button class="btn sec" id="s_shareradar">分享便宜機票雷達</button>' : '') + '</div>' +
      '</div>' +
      '<button class="btn sec block" id="s_art" style="margin-top:12px">手繪素材庫</button><div style="text-align:center;margin:24px 0 8px"><button class="lnk muted" id="s_admin" style="color:var(--sub)">🔧 管理員設定</button></div>' +
      '<p class="muted small" id="s_ver" style="text-align:center">旅遊整合 v' + TH.VERSION + '</p>';

    TH.$('#s_save', view).onclick = async () => {
      await TH.settings.set({ myName: TH.$('#s_name', view).value.trim(), stepLimit: Number(TH.$('#s_steps', view).value) || 18000, stepMin: Math.max(0, Number(TH.$('#s_min', view).value) || 0), hotelYears: Number(TH.$('#s_years', view).value) || 5 });
      TH.toast('已儲存');
    };
    const pn = TH.$('#s_pics', view), px = TH.$('#s_picx', view);
    const pics = () => TH.pic.stored().then((x) => { px.disabled = !x.n; pn.textContent = x.n ? '約 ' + Math.max(1, Math.round(x.bytes / 1e6)) + ' MB・' + x.n.toLocaleString() + ' 張' : '沒有暫存'; }).catch(() => { pn.textContent = '算不出來'; });
    pics();
    const au = TH.$('#s_auto', view), at = TH.$('#s_autot', view);
    if (au) {
      const say = () => { if (!au.isConnected) return clearInterval(tm); const q = TH.picAuto.state; at.hidden = !au.checked || !q.text; at.textContent = (q.run ? '正在存：' : '') + q.text; }, tm = setInterval(say, 1000);
      au.checked = await TH.picAuto.on(); say(); au.onchange = async () => { await TH.picAuto.set(au.checked); say(); };
    }
    px.onclick = async () => { if (!confirm('清除這支裝置的照片暫存？\n\n照片不會被刪除，下次看相簿會重新下載。')) return; px.disabled = true; try { await TH.picAuto.set(false); await TH.pic.forget(); if (au) au.checked = false; TH.toast('已清除照片暫存，「先存照片」也關掉了', 4000); } catch (e) { TH.toast('清除失敗：' + e.message, 4000); } pics(); };
    /* 按版本號：看這次打開花多久（量真的手機用） */
    TH.$('#s_ver', view).onclick = () => { const s = (x) => (x / 1000).toFixed(1) + ' 秒', p = performance.getEntriesByType('paint').pop(), n = performance.getEntriesByType('navigation')[0]; TH.toast('這次打開：拿到網頁 ' + s(n ? n.responseEnd : 0) + '、看到畫面 ' + s(p ? p.startTime : 0) + '、程式開始 ' + s(TH.t0 || 0) + '、可以操作 ' + s(TH.t1 || 0), 9000); };
    const sy = TH.$('#s_sync', view);
    if (sy) sy.onclick = async () => { try { const r = await TH.sync.run(); TH.toast(r.busy ? '正在同步，請稍等' : r.skipped ? '現在沒有網路，連上後會自動同步' : (r.failed ? r.failed + ' 筆沒有上傳。' : '同步完成：') + '上傳 ' + r.pushed + ' 筆、下載 ' + r.pulled + ' 筆'); TH.render(); } catch (e) { TH.toast('同步失敗：' + e.message, 4000); } };
    const jg = TH.$('#j_go2', view);
    if (jg) jg.onclick = () => { const c = TH.$('#j_code2', view).value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length !== 6) return TH.toast('邀請碼是 6 個字'); TH.go('#/join/' + c); };
    TH.$('#s_shareapp', view).onclick = () => TH.share({ title: '旅遊整合', text: '旅遊整合 App：行程、口袋名單、便宜機票', url: TH.appUrl() });
    const sr = TH.$('#s_shareradar', view);
    if (sr) sr.onclick = () => TH.share({ title: '便宜機票雷達', text: '高雄出發的便宜機票，每週自動更新', url: s.radarUrl });
    TH.$('#s_art', view).onclick = () => TH.go('#/art');
    TH.$('#s_admin', view).onclick = () => TH.go('#/me/admin');
    const sd = TH.$('#s_dev', view); if (sd) sd.onclick = () => TH.selfDevice();
    const spp = TH.$('#s_people', view); if (spp) spp.onclick = () => TH.go('#/me/people');
  }

  /* ---------- 管理員密碼門 ---------- */
  async function gate(view) {
    TH.setTitle('管理員設定', '#/me');
    view.innerHTML = '<div class="card" style="text-align:center"><div style="font-size:40px">🔒</div><div class="title">管理員設定</div>' +
      '<p class="small muted">這裡是後端、金鑰這些設定，一般使用不需要進來。管理員請輸入密碼。</p>' +
      '<input type="password" id="a_pin" inputmode="numeric" autocomplete="off" placeholder="管理員密碼" style="text-align:center;font-size:20px;letter-spacing:4px">' +
      '<button class="btn block" id="a_go" style="margin-top:10px">進入</button></div>';
    const go = async () => {
      const pin = TH.$('#a_pin', view).value.trim(); if (!pin) return;
      try {
        const s = await TH.settings.all();
        const res = await fetch(s.backendUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ api: 'admin.unlock', args: { pin } }) });
        const j = await res.json(); if (!j.ok) throw new Error(j.error);
        TH._adminToken = j.data.token; TH.render();
      } catch (e) { TH.toast(e.message || '密碼不對'); }
    };
    TH.$('#a_go', view).onclick = go;
    TH.$('#a_pin', view).onkeydown = (e) => { if (e.key === 'Enter') go(); };
  }

  /* ---------- 管理員頁 ---------- */
  async function admin(view) {
    const s = await TH.settings.all();
    if (isFamily(s) && !TH._adminToken) return gate(view);
    TH.setTitle('管理員設定', '#/me');
    const all = await TH.docs.all();
    const dirty = all.filter((d) => d.dirty).length;
    const owner = !isFamily(s);
    view.innerHTML =
      (TH._adminToken ? '<div class="card fresh row"><span class="grow small">🔓 用管理員身分操作中（這次開 App 有效）</span><button class="btn sec small" id="a_lock">鎖上</button></div>' : '') +
      (owner ? '<h2>雲端同步（後端）</h2><div class="card">' +
        '<label class="f"><span>後端網址</span><input type="url" id="s_url" value="' + esc(s.backendUrl) + '" placeholder="https://script.google.com/macros/s/…/exec"></label>' +
        '<label class="f"><span>通行權杖（像密碼一樣，不要截圖給別人）</span><input type="password" id="s_tok" value="' + esc(s.token) + '" autocomplete="off"></label>' +
        '<div class="row"><button class="btn" id="s_conn">儲存並同步</button><span class="muted small">' + (dirty ? dirty + ' 筆還沒上傳' : '') + '</span></div>' +
        (s.token ? '<div class="row" style="margin-top:10px;gap:6px;flex-wrap:wrap"><button class="btn sec small" id="s_show">顯示權杖</button><button class="btn sec small" id="s_rot">🔄 換一組新的權杖</button></div>' : '') + '</div>' : '') +
      '<h2>管理員密碼</h2><div class="card"><p class="small muted" style="margin-top:0">在家人的手機上進這一頁時要輸入的密碼（至少 6 個字）。你自己的手機不用輸入。</p>' +
      '<div class="row" style="gap:6px"><input type="password" id="p_new" class="grow" autocomplete="new-password" placeholder="新密碼"><button class="btn small" id="p_set">設定</button></div><div id="p_st" class="small muted" style="margin-top:6px"></div></div>' +
      '<h2>AI 金鑰</h2><div class="card"><div class="small muted" id="k_st">讀取中…</div>' +
      '<label class="f"><span>Gemini 金鑰（只存進後端，不會出現在 App 或手機裡）</span><input type="password" id="k_val" autocomplete="off" placeholder="AIza…"></label>' +
      '<div class="row"><button class="btn" id="k_save">儲存</button><button class="btn sec" id="k_test">測試</button></div>' +
      '<p class="small muted" style="margin:8px 0 0">用途：影片重點、截圖辨識店名。到 aistudio.google.com/apikey 建立（選「新專案」才是免費版）。</p></div>' +
      (owner ? '<h2>照片放在 NAS</h2><div class="card"><div class="small" id="n_st">讀取中…</div>' +
        '<label class="f" style="margin-top:10px"><span>設定碼（NAS 上「設定碼.txt」整行，像密碼一樣）</span><input type="password" id="n_val" autocomplete="off" placeholder="https://…"></label>' +
        '<div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" id="n_save">儲存</button><button class="btn sec" id="n_who" hidden></button><button class="btn sec" id="n_off" hidden>改回雲端照片</button></div></div>' : '') +
      (owner ? '<h2>📲 iPhone 捷徑（一鍵收藏）</h2><div class="card" id="sc_box"><p class="small" style="margin-top:0">截圖 → 分享 →「存到口袋名單」：iPhone 辨識文字，AI 找出店名、商品、價格，自動定位存進口袋名單。<br>要給家人用：捷徑 App 長按「存到口袋名單」→ 分享 →「拷貝 iCloud 連結」私訊給他。</p>' +
        '<button class="btn block" id="sc_make">' + (s.shortcutToken ? '看捷徑設定' : '產生捷徑設定') + '</button><div id="sc_out"></div></div>' +
        '<h2>機票雷達</h2><div class="card"><label class="f"><span>機票雷達網址</span><input type="url" id="s_radar" value="' + esc(s.radarUrl) + '" placeholder="https://script.google.com/macros/s/…/exec"></label><button class="btn sec small" id="s_rsave">儲存</button></div>' +
        '<h2>備份</h2><div class="card"><div class="kv"><span>手機裡的資料</span><b>' + all.filter((d) => !d.deleted).length + ' 筆</b></div>' +
        '<div style="margin-top:10px"><button class="btn sec small" id="s_export">匯出備份檔</button></div></div>' : '');

    const $ = (id) => TH.$('#' + id, view);
    if ($('a_lock')) $('a_lock').onclick = () => { TH._adminToken = null; TH.go('#/me'); };
    // 雲端同步
    if ($('s_conn')) $('s_conn').onclick = async () => {
      await TH.settings.set({ backendUrl: $('s_url').value.trim(), token: $('s_tok').value.trim() });
      TH.sync.status();
      try { const r = await TH.sync.run(); TH.toast(r.skipped ? '已儲存（目前離線或沒有網址）' : '同步完成：上傳 ' + r.pushed + ' 筆、下載 ' + r.pulled + ' 筆'); }
      catch (e) { TH.toast('同步失敗：' + e.message, 4000); }
      TH.render();
    };
    const tokIn = $('s_tok');
    if ($('s_show')) $('s_show').onclick = (e) => { tokIn.type = tokIn.type === 'password' ? 'text' : 'password'; e.target.textContent = tokIn.type === 'password' ? '顯示權杖' : '隱藏權杖'; };
    if ($('s_rot')) $('s_rot').onclick = async () => {
      if (!confirm('換新的權杖後，舊的立刻失效。\n這支手機會自動換好；電腦或其他裝置要重新貼上新的權杖。\n確定要換嗎？')) return;
      try { const r = await TH.api('token.rotateOwner'); await TH.settings.set({ token: r.token }); tokIn.value = r.token; tokIn.type = 'text'; TH.toast('已換新權杖。電腦上請貼上新的權杖再按「儲存並同步」', 6000); }
      catch (e) { TH.toast('更換失敗：' + e.message); }
    };
    // 管理員密碼
    const pst = $('p_st');
    const pload = async () => { try { const r = await TH.api('config.status'); pst.textContent = r.ADMIN_PIN ? '✅ 已設定管理員密碼' : '⚠️ 還沒設定：家人的手機目前進不了這一頁'; } catch (e) { pst.textContent = ''; } };
    $('p_set').onclick = async () => {
      const v = $('p_new').value.trim(); if (v.length < 6) return TH.toast('至少 6 個字');
      try { await TH.api('config.set', { name: 'ADMIN_PIN', value: v }); $('p_new').value = ''; TH.toast('已設定'); pload(); } catch (e) { TH.toast('失敗：' + e.message); }
    };
    // AI 金鑰
    const kst = $('k_st');
    const kload = async () => { try { const r = await TH.api('config.status'); kst.innerHTML = 'Gemini：' + (r.GEMINI_KEY ? '✅ ' + esc(r.GEMINI_KEY) : '⚠️ 還沒設定') + '<br>Google 地圖：' + (r.GOOGLE_MAPS_KEY ? '✅' : '⚠️ 還沒設定') + '　SerpApi：' + (r.SERPAPI_KEY ? '✅' : '⚠️ 還沒設定'); } catch (e) { kst.textContent = '要先設定雲端同步（' + e.message + '）'; } };
    if (s.backendUrl) { kload(); pload(); } else kst.textContent = '要先設定上面的雲端同步';
    $('k_save').onclick = async () => {
      const v = $('k_val').value.trim(); if (!v) return TH.toast('先貼上金鑰');
      try { await TH.api('config.set', { name: 'GEMINI_KEY', value: v }); $('k_val').value = ''; TH.toast('已儲存'); kload(); } catch (e) { TH.toast('儲存失敗：' + e.message); }
    };
    $('k_test').onclick = async () => { kst.textContent = '測試中…'; try { const r = await TH.api('ai.ping'); TH.toast('AI 正常：' + r.reply); kload(); } catch (e) { kst.textContent = '測試失敗：' + e.message; } };
    // 照片放在 NAS
    if ($('n_st')) {
      const nst = $('n_st'), nset = async (name, value, say) => { try { await TH.api('config.set', { name, value }); TH.toast(say); nload(); return true; } catch (e) { TH.toast(e.message, 5000); } };
      const nload = async () => {
        let r; try { r = await TH.api('config.status'); } catch (e) { nst.textContent = '要先設定雲端同步（' + e.message + '）'; return; }
        const on = !!r.NAS_IMG, all = r.NAS_IMG_WHO === 'all'; $('n_who').hidden = $('n_off').hidden = !on; $('n_who').textContent = all ? '改成只有我' : '開放給大家'; $('n_who').onclick = () => nset('NAS_IMG_WHO', all ? '' : 'all', all ? '改成只有你用 NAS 照片' : '大家都改看 NAS 照片了');
        if (!on) { nst.textContent = '還沒設定，現在看的是雲端照片。'; return; }
        const who = all ? '大家看的都是 NAS 照片。' : '目前只有你看 NAS 照片，其他人還是看雲端。'; nst.textContent = who + '測試連線中…';
        const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 12000);
        try { const q = await fetch(r.NAS_IMG + '/ok', { signal: ac.signal, cache: 'no-store' }); if (!q.ok) throw 0; nst.textContent = '✅ 連得到 NAS。' + who; } catch (e) { nst.textContent = '⚠️ 現在連不到 NAS。' + who; } clearTimeout(tm);
      };
      if (s.backendUrl) nload(); else nst.textContent = '要先設定上面的雲端同步';
      $('n_save').onclick = async () => { const v = $('n_val').value.trim(); if (!v) return TH.toast('先貼上設定碼'); if (await nset('NAS_IMG', v, '已儲存')) $('n_val').value = ''; };
      $('n_off').onclick = () => { if (confirm('改回雲端照片？\n還沒上傳到雲端的照片會先看不到。')) nset('NAS_IMG', '', '改回雲端照片了'); };
    }
    // 機票雷達、備份
    if ($('s_rsave')) $('s_rsave').onclick = async () => { await TH.settings.set({ radarUrl: $('s_radar').value.trim() }); TH.toast('已儲存'); };
    if ($('s_export')) $('s_export').onclick = () => {
      const blob = new Blob([JSON.stringify({ app: 'TRAVEL-HUB', version: TH.VERSION, exported: new Date().toISOString(), docs: all }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'travel-hub-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
    };
    // iPhone 捷徑
    if ($('sc_make')) $('sc_make').onclick = async () => {
      let tok = (await TH.settings.all()).shortcutToken;
      if (!tok) {
        try { tok = (await TH.api('token.create', { role: 'editor', note: 'iPhone 捷徑' })).token; await TH.settings.set({ shortcutToken: tok }); }
        catch (e) { return TH.toast('失敗：' + e.message); }
      }
      const url = (await TH.settings.all()).backendUrl;
      const copy = (label, v) => '<div class="f"><span>' + label + '</span><div class="row" style="gap:6px"><input class="grow" readonly value="' + esc(v) + '"><button class="btn sec small" data-cp="' + esc(v) + '">複製</button></div></div>';
      $('sc_out').innerHTML = '<div style="margin-top:10px">' + copy('① 網址', url) + copy('② 捷徑專用權杖（只給捷徑用，可以單獨停用）', tok) +
        '<ol class="small sc-steps">' +
        '<li>「<b>捷徑</b>」App → 右上「＋」→ 名稱改成「<b>存到口袋名單</b>」→ ⓘ 打開「<b>在分享表單中顯示</b>」。</li>' +
        '<li>第一張卡片「從分享表單接收」只留「<b>影像</b>」；若沒有輸入選「<b>要求輸入</b>」。</li>' +
        '<li>加入「<b>從影像擷取文字</b>」（捷徑輸入）。</li>' +
        '<li>加入「<b>結合文字</b>」（以新增文字行結合已擷取的文字）。</li>' +
        '<li>加入「<b>URL</b>」，貼上①。</li>' +
        '<li>加入「<b>取得 URL 內容</b>」（URL 要是藍色變數）→ 點 ⌄ → 方式 <b>POST</b>、要求內文 <b>JSON</b>，加入新欄位：<br>　• 文字　<code>api</code>　<code>quick.add</code><br>　• 文字　<code>token</code>　貼上②<br>　• 辭典　<code>args</code> → 裡面加：文字　<code>text</code>　選「已結合的文字」</li>' +
        '<li>加入「<b>取得辭典值</b>」鍵 <code>data</code>，再一個「取得辭典值」鍵 <code>msg</code>。</li>' +
        '<li>加入「<b>顯示通知</b>」。完成！</li></ol>' +
        '<p class="small muted">使用：在「照片」App 選一張或多張截圖 → 分享 →「存到口袋名單」，約 15～20 秒跳通知。</p>' +
        '<button class="btn sec small" id="sc_off" style="color:var(--bad)">停用捷徑權杖（手機遺失時）</button></div>';
      $('sc_out').querySelectorAll('[data-cp]').forEach((b) => (b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.cp); TH.toast('已複製'); } catch (e) { b.previousElementSibling.select(); TH.toast('請長按拷貝'); } }));
      TH.$('#sc_off', view).onclick = async () => {
        if (!confirm('停用後，捷徑就不能用了（要重新產生、重新貼權杖）。確定？')) return;
        try { await TH.api('token.revoke', { token: tok }); await TH.settings.set({ shortcutToken: '' }); TH.toast('已停用'); TH.render(); } catch (e) { TH.toast('失敗：' + e.message); }
      };
    };
  }

  TH.register({
    id: 'me', title: '我・設定', tab: '我', icon: '⚙️',
    render(view, parts) { const k = (parts || [])[0]; return k === 'admin' ? admin(view) : k === 'people' ? TH.people.render(view) : home(view); },
  });
})();
