/* 模組：家人加入（邀請碼）
 * 路徑：#/join/<邀請碼>
 * 擁有者在旅程頁的成員按「📨 邀請」產生 6 碼邀請碼（7 天內、最多用 5 次）。
 * 家人點連結或在首頁輸入邀請碼 → 自動設定後端和權杖，不用帳號密碼、不用碰任何金鑰。
 * iPhone 加到主畫面的 App 和 Safari 的資料是分開的，所以主畫面打開後要再輸入一次同一組邀請碼。
 */
(function () {
  'use strict';
  const { esc } = TH;
  // 家人用的後端網址（只是入口；沒有權杖什麼都讀不到）
  TH.HOME_BACKEND = 'https://script.google.com/macros/s/AKfycbwx4hOkAAmWbtPzf06MwTajgOQv19Pkvcz1kbg2_Yl3pnJf6pCwLDUkqfaABNGG45Rn6g/exec';
  const standalone = () => window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

  /* 邀請碼有次數限制：先確定手機存得進去才換；換到了但沒存成功，再按一次不會多扣（使用者 2026-12-26） */
  const done = {};
  async function redeem(code) {
    if (done[code]) return done[code];
    await TH.meta.set('joinAt', Date.now());
    const res = await fetch(TH.HOME_BACKEND, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ api: 'invite.redeem', args: { code } }) });
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || '加入失敗');
    return (done[code] = j.data);
  }

  async function render(view, args) {
    const code = String(args[0] || '').toUpperCase();
    TH.setTitle('加入旅程', null);
    view.innerHTML = '<div class="card"><div class="title">加入中…</div><p class="muted">邀請碼 <b>' + esc(code) + '</b></p></div>';
    try {
      const r = await redeem(code);
      await TH.settings.set({ backendUrl: TH.HOME_BACKEND, token: r.token, myName: r.name || (await TH.settings.get('myName')), role: r.role, scopeTrip: r.trip || '', memberId: r.member || '', personId: /^per_/.test(r.member || '') ? r.member : '' });
      try { await TH.sync.run(); } catch (e) {}
      if (/^per_/.test(r.member || '')) { const pd = await TH.docs.get(r.member); if (pd && !pd.data.joinedAt) { try { await TH.docs.save('person', Object.assign({}, pd.data, { joinedAt: Date.now() }), { id: pd.id, trip: null }); TH.sync.soon && TH.sync.soon(); } catch (e) {} } }
      view.innerHTML = '<div class="card"><div class="big" style="font-size:40px">🎉</div><div class="title">歡迎' + (r.name ? '，' + esc(r.name) : '') + '！</div>' +
        '<p>' + (r.tripName ? '你已經加入「<b>' + esc(r.tripName) + '</b>」。' : '你已經加入旅遊整合。') + (r.role === 'viewer' ? '你可以看行程和照片。' : '你可以一起編輯行程、記帳、上傳照片。') + '</p>' +
        '<button class="btn block" id="j_go">開始使用</button></div>' +
        (standalone() ? '' : '<div class="card"><div class="title">📲 加到主畫面，之後一點就開</div><ol class="small" style="padding-left:18px;margin:6px 0">' +
          '<li>按 Safari 下方的「分享」按鈕。</li><li>選「加入主畫面」。</li><li>從主畫面打開後，<b>再輸入一次邀請碼 ' + esc(code) + '</b>（iPhone 主畫面的 App 和 Safari 是分開的）。</li></ol></div>');
      TH.$('#j_go', view).onclick = () => TH.go(r.trip ? '#/trips/' + r.trip : '#/trips');
    } catch (e) {
      view.innerHTML = '<div class="card"><div class="title">沒辦法加入</div><p>' + esc(e.message) + '</p>' + box('') + '</div>';
      bind(view);
    }
  }

  /** 首頁用的「輸入邀請碼」小卡 */
  const box = (title) => (title ? '<div class="title">' + title + '</div>' : '') +
    '<div class="row" style="gap:6px;margin-top:8px"><input id="j_code" class="grow" maxlength="8" autocapitalize="characters" autocomplete="off" placeholder="6 碼邀請碼" style="text-transform:uppercase;letter-spacing:3px;font-size:18px"><button class="btn" id="j_ok">加入</button></div>';
  function bind(view) {
    const go = () => { const c = TH.$('#j_code', view).value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length !== 6) return TH.toast('邀請碼是 6 個字'); TH.go('#/join/' + c); };
    TH.$('#j_ok', view).onclick = go;
    TH.$('#j_code', view).onkeydown = (e) => { if (e.key === 'Enter') go(); };
  }
  TH.joinCard = async function () {
    const s = await TH.settings.all();
    if (s.token) return '';
    return '<div class="card" id="j_card">' + box('👋 收到家人的邀請碼？') + '<p class="small muted" style="margin:6px 0 0">輸入後就能一起看行程、記帳、上傳照片，不用註冊帳號。</p></div>';
  };
  TH.joinBind = (view) => { if (TH.$('#j_code', view)) bind(view); };

  /* ---------- 擁有者：產生邀請 ---------- */
  /** trip＝null 時是邀請「親友」（看得到所有旅程）；member 可以是 person 或 member 文件 */
  TH.invite = async function (trip, member) {
    const d = member.data, more = !!d.joinedAt; // 已經加入過：再加手機、平板或電腦，還是同一個人（使用者 12/25）
    const c = TH.sheet.open('<h3>' + (more ? '幫 ' + esc(d.name) + ' 加另一台裝置' : '📨 邀請 ' + esc(d.name)) + '</h3>' + (more ? '<p class="small muted">手機、平板、電腦可以同時用，都算同一個人，原本的裝置不會被登出。</p>' : '') +
      '<label class="f"><span>可以做什麼</span><select id="i_role"><option value="editor"' + (d.role !== 'viewer' ? ' selected' : '') + '>一起編輯（行程、記帳、上傳照片）</option><option value="viewer"' + (d.role === 'viewer' ? ' selected' : '') + '>只能看</option></select></label>' +
      (trip ? '<label class="f"><span>看得到哪些旅程</span><select id="i_scope"><option value="trip">只有「' + esc(trip.data.name) + '」</option><option value="all">我所有的旅程</option></select></label>' : '<p class="small muted">加入後看得到所有旅程，哪一趟有參加，再由他自己或你把他加進那趟的成員。</p>') +
      '<button class="btn block" id="i_go">產生邀請碼</button><div id="i_out"></div>' +
      '<p class="small muted">家人不用註冊、不用設定任何金鑰。邀請碼 7 天內有效、最多用 5 次：電腦算 1 次，iPhone 和 iPad 各算 2 次（Safari 和主畫面 App 分開算）。不夠就再產生一組，還是同一個人。要停用時，回到這裡按「停用」。</p>' +
      '<button class="btn sec block" id="i_off" style="color:var(--bad)">停用 ' + esc(d.name) + ' 的所有邀請</button>');
    TH.$('#i_go', c).onclick = async () => {
      const b = TH.$('#i_go', c); b.disabled = true; b.textContent = '產生中…';
      try {
        const r = await TH.api('invite.create', { member: member.id, role: TH.$('#i_role', c).value, trip: trip && TH.$('#i_scope', c).value === 'trip' ? trip.id : '', name: d.name });
        const link = TH.appUrl() + '#/join/' + r.code;
        const msg = more ? d.name + '，在另一台裝置打開旅遊 App：\n1. 打開 ' + link + '（iPhone、iPad 請用 Safari）\n2. iPhone、iPad 加到主畫面後，再輸入一次邀請碼：' + r.code + '\n（7 天內有效）' : d.name + '，邀請你一起用我們的旅遊 App' + (trip && TH.$('#i_scope', c).value === 'trip' ? '（' + trip.data.name + '）' : '') + '：\n1. 用 iPhone 的 Safari 打開 ' + link + '\n2. 加到主畫面後，再輸入一次邀請碼：' + r.code + '\n（7 天內有效）';
        TH.$('#i_out', c).innerHTML = '<div class="card" style="text-align:center;margin-top:10px"><div class="small muted">邀請碼</div><div style="font-size:34px;font-weight:800;letter-spacing:6px">' + r.code + '</div>' +
          '<div class="small muted">' + new Date(r.exp).toLocaleDateString('zh-TW') + ' 前有效</div><button class="btn block" id="i_share" style="margin-top:8px">傳給 ' + esc(d.name) + '（LINE 等）</button></div>';
        TH.$('#i_share', c).onclick = async () => {
          if (navigator.share) { try { await navigator.share({ text: msg }); return; } catch (e) { if (e.name === 'AbortError') return; } }
          try { await navigator.clipboard.writeText(msg); TH.toast('已複製邀請訊息'); } catch (e) { TH.toast('請手動抄下邀請碼'); }
        };
        b.textContent = '再產生一組';
      } catch (e) { TH.toast('失敗：' + e.message); b.textContent = '產生邀請碼'; }
      b.disabled = false;
    };
    TH.$('#i_off', c).onclick = async () => {
      if (!confirm('停用後，' + d.name + ' 的所有手機、平板和電腦會馬上不能同步。確定？')) return;
      try { const r = await TH.api('invite.revokeMember', { member: member.id }); TH.toast('已停用 ' + r.revoked + ' 組'); TH.sheet.close(); } catch (e) { TH.toast('失敗：' + e.message); }
    };
  };

  /* ---------- 自己加另一台裝置（使用者 12/25：已經加入的手機可以自己開放給自己的平板，不用再找管理員） ---------- */
  TH.selfDevice = async function () {
    const s = await TH.settings.all(), own = !s.role, me = own ? await TH.people.me() : null;
    const c = TH.sheet.open('<h3>加我的另一台裝置</h3><p class="muted">平板、電腦或另一支手機，都算同一個人，這支不會被登出。</p>' +
      (own ? '<p class="small muted">新裝置可以看和編輯所有旅程。金鑰這類管理員設定，要輸入管理員密碼才進得去。</p>' : '') +
      '<button class="btn block" id="sd_go">產生加入碼</button><div id="sd_out"></div><p class="small muted">加入碼 1 天內有效，只給自己用，不要傳給別人。</p>' +
      (own ? '<button class="btn sec block" id="sd_off" style="color:var(--bad)">停用我加的其他裝置</button>' : '<p class="small muted">裝置弄丟了，請告訴邀請你的人停用。</p>'));
    TH.$('#sd_go', c).onclick = async () => {
      const b = TH.$('#sd_go', c); b.disabled = true; b.textContent = '產生中…';
      try {
        if (own) await TH.sync.run();
        const r = await TH.api('invite.self', own ? { member: me && me.id } : {}), link = TH.appUrl() + '#/join/' + r.code;
        TH.$('#sd_out', c).innerHTML = '<div class="card" style="margin-top:10px"><div style="text-align:center"><div class="small muted">加入碼</div><div style="font-size:34px;font-weight:800;letter-spacing:6px">' + r.code + '</div></div>' +
          '<ol style="padding-left:20px;margin:8px 0"><li>按下面的按鈕，用 AirDrop 或 LINE 傳到新裝置。</li><li>在新裝置打開連結（iPad、iPhone 用 Safari）。</li><li>加到主畫面，打開後再輸入一次加入碼。</li></ol><button class="btn block" id="sd_share">傳到我的新裝置</button></div>';
        TH.$('#sd_share', c).onclick = () => TH.share({ title: '加我的另一台裝置', text: '加入碼：' + r.code, url: link });
        b.textContent = '再產生一組';
      } catch (e) { TH.toast('失敗：' + e.message, 4000); b.textContent = '產生加入碼'; }
      b.disabled = false;
    };
    const off = TH.$('#sd_off', c);
    if (off) off.onclick = async () => {
      if (!confirm('停用後，你用加入碼加的其他裝置都不能同步，這支手機照常。確定？')) return;
      try { const r = await TH.api('invite.revokeMember', { member: me && me.id }); TH.toast('已停用 ' + r.revoked + ' 組'); TH.sheet.close(); } catch (e) { TH.toast('失敗：' + e.message); }
    };
  };

  TH.register({ id: 'join', title: '加入旅程', tab: null, render });
})();
