/* 模組：旅程（首頁）。旅程頁依階段顯示不同內容。 */
(function () {
  'use strict';
  const { esc } = TH;
  const STAGES = [
    ['idea', '構想'], ['plan', '規劃中'], ['book', '訂票中'], ['travel', '旅行中'], ['review', '回顧'],
  ];
  const stageName = (k) => (STAGES.find((s) => s[0] === k) || STAGES[0])[1];
  const stageIdx = (k) => Math.max(0, STAGES.findIndex((s) => s[0] === k));

  function daysBetween(a, b) { return Math.round((new Date(b) - new Date(a)) / 86400000); }
  function countdown(t) {
    if (!t.start) return '';
    const today = TH.dd.today();
    const d = daysBetween(today, t.start);
    if (d > 0) return '還有 ' + d + ' 天出發';
    if (t.end && daysBetween(today, t.end) >= 0) return '旅行第 ' + (1 - d) + ' 天';
    return '';
  }

  async function list(view) {
    const trips = await TH.docs.list('trip');
    const jc = await TH.joinCard();
    if (!trips.length) {
      view.innerHTML = jc + '<div class="empty"><div class="big">🧳</div><p>還沒有旅程</p><p class="muted">先建立一趟，之後機票、住宿、行程、照片都會放在這裡。</p></div>';
    } else {
      trips.sort((a, b) => (a.data.start || '9').localeCompare(b.data.start || '9'));
      const today = TH.dd.today();
      const past = (t) => t.data.stage === 'review' || (t.data.end && t.data.end < today);
      const cardOf = (t) => {
        const d = t.data;
        return '<div class="card tap" data-id="' + esc(t.id) + '"><div class="row"><div class="grow">' +
          '<div class="title">' + esc(d.name) + '</div>' +
          '<div class="muted">' + esc([d.country, d.city].filter(Boolean).join('・')) +
          (d.start ? '　' + esc(d.start) + (d.end ? ' – ' + esc(d.end.slice(5)) : '') : '') + '</div>' +
          '<div class="small" style="margin-top:4px;color:var(--accent)">' + esc(countdown(d)) + '</div>' +
          (d.appUrl ? '<span class="tag">📱 有旅行 App</span>' : '') +
          '</div><span class="stage">' + esc(stageName(d.stage)) + '</span></div></div>';
      };
      const up = trips.filter((t) => !past(t)), old = trips.filter(past).reverse();
      view.innerHTML = jc + (up.length ? '<h2>接下來的旅程</h2>' + up.map(cardOf).join('') : '') +
        (old.length ? '<h2>過往旅程・回憶</h2>' + old.map(cardOf).join('') : '');
      view.querySelectorAll('[data-id]').forEach((c) => (c.onclick = () => TH.go('#/trips/' + c.dataset.id)));
    }
    TH.joinBind(view);
    if ((await TH.settings.get('role')) === 'viewer') return;
    view.insertAdjacentHTML('beforeend', '<button class="btn fab" id="newTrip">＋ 新旅程</button>');
    TH.$('#newTrip', view).onclick = () => editTrip();
  }

  function editTrip(doc) {
    const d = (doc && doc.data) || { stage: 'idea' };
    TH.sheet.open(
      '<h3>' + (doc ? '修改旅程' : '新旅程') + '</h3>' +
      '<label class="f"><span>名稱</span><input type="text" id="f_name" value="' + esc(d.name || '') + '" placeholder="例如 2027 北海道雪祭"></label>' +
      '<div class="grid2"><label class="f"><span>國家</span><input type="text" id="f_country" value="' + esc(d.country || '') + '" placeholder="日本"></label>' +
      '<label class="f"><span>城市（可多個，用頓號）</span><input type="text" id="f_city" value="' + esc(d.city || '') + '" placeholder="札幌、小樽"></label></div>' +
      '<div class="grid2"><label class="f"><span>出發</span><input type="date" id="f_start" value="' + esc(d.start || '') + '"></label>' +
      '<label class="f"><span>回國</span><input type="date" id="f_end" value="' + esc(d.end || '') + '"></label></div>' +
      '<label class="f"><span>這趟的旅行 App 網址（行程、相簿，可空白）</span><input type="url" id="f_app" value="' + esc(d.appUrl || '') + '" placeholder="https://script.google.com/macros/s/…/exec"></label>' +
      '<label class="f"><span>階段</span><select id="f_stage">' +
      STAGES.map((s) => '<option value="' + s[0] + '"' + (s[0] === d.stage ? ' selected' : '') + '>' + s[1] + '</option>').join('') +
      '</select></label>' +
      '<button class="btn block" id="f_save">儲存</button>',
      (card) => {
        TH.$('#f_save', card).onclick = async () => {
          const name = TH.$('#f_name', card).value.trim();
          if (!name) return TH.toast('請輸入名稱');
          const data = Object.assign({}, d, {
            name, country: TH.$('#f_country', card).value.trim(), city: TH.$('#f_city', card).value.trim(),
            start: TH.$('#f_start', card).value, end: TH.$('#f_end', card).value, stage: TH.$('#f_stage', card).value,
            appUrl: TH.$('#f_app', card).value.trim(),
          });
          const saved = await TH.docs.save('trip', data, { id: doc && doc.id });
          if (!doc) {
            const me = (await TH.settings.get('myName')) || '我';
            const limit = await TH.settings.get('stepLimit');
            const mp = await TH.people.me(), role = await TH.settings.get('role');
            await TH.docs.save('member', { name: me, personId: mp ? mp.id : '', role: role || 'owner', virtual: false, stepLimit: limit }, { trip: saved.id });
          }
          TH.sheet.close(); TH.go('#/trips/' + saved.id);
        };
      });
  }

  /* 依階段顯示的內容。各模組完成後會接進來。 */
  function stageCards(t) {
    const s = t.data.stage || 'idea';
    const id = t.id;
    const soon = (title, desc) => '<div class="card"><div class="title">' + title + '</div><div class="muted">' + desc + '</div><div class="small" style="margin-top:6px;color:var(--sub)">開發中</div></div>';
    const go = (title, desc, hash, main) => '<div class="card tap' + (main ? ' main' : '') + '" onclick="TH.go(\'' + hash + '\')"><div class="title">' + title + '</div><div class="muted">' + desc + '</div></div>';
    const guide = go('🧭 引導規劃', '選區域 → 挑景點 → 住宿 → 自動產生每天的草稿行程（含時間、步數）。', '#/plan/' + id + '/wizard', true);
    const gift = go('🎁 伴手禮清單', '要買的伴手禮、在哪裡買；買了打勾，全家同步。', '#/explore/gift');
    const money = go('💰 預算・記帳', '預估門票、機票、住宿的花費；買了按「已下單・記帳」，自動分帳。', '#/budget/' + id);
    const today = go('今天', '下一站、當天的票券、怎麼走。沒網路也打得開。', '#/today/' + id, s === 'travel');
    const prep = go('行前準備', '還沒訂的票、取消期限、待辦、離線準備。', '#/before/' + id, s === 'book');
    const board = (s === 'review' ? '' : today) + go('排行程', '每天的站點、時間、步數，還有檢查小幫手。', '#/plan/' + id);
    if (s === 'idea') return guide + money + go('✈️ 便宜機票', '看機票雷達找到的特價，決定出發日期。', '#/watch') + go('📌 探索目的地', '城市景點庫和你的口袋名單。', '#/explore');
    if (s === 'plan') return board + prep + money + gift + guide + soon('伴手禮清單', '順路可以買的店會自動列出。');
    if (s === 'book') return prep + board + money + gift + soon('住宿追蹤', '機票訂好後自動切換成住宿價格追蹤。');
    if (s === 'travel') return board + (t.data.start && t.data.start > TH.dd.today() ? prep : '') + money + gift;
    return board + money + soon('回顧', '封存、照片整理、計畫和實際比對。');
  }

  async function detail(view, id) {
    const t = await TH.docs.get(id);
    if (!t || t.deleted) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    const d = t.data, idx = stageIdx(d.stage);
    TH.setTitle(d.name, '#/trips');
    const members = await TH.docs.list('member', { trip: id, asc: true });
    const st = await TH.settings.all();
    const canInvite = !!st.backendUrl && !['editor', 'viewer'].includes(st.role);
    const myP = st.role ? null : await TH.people.me();
    const myPid = st.personId || (myP ? myP.id : '');
    if (myP) { const om = members.find((m) => m.data.role === 'owner' && !m.data.personId); if (om) { om.data = Object.assign({}, om.data, { personId: myP.id }); await TH.docs.save('member', om.data, { id: om.id, trip: id }); } }
    const notIn = st.backendUrl && myPid && !members.some((m) => m.data.personId === myPid) && st.role !== 'viewer';
    view.innerHTML =
      '<div class="card"><div class="row"><div class="grow"><div class="muted">' + esc([d.country, d.city].filter(Boolean).join('・')) + '</div>' +
      '<div>' + esc(d.start || '日期未定') + (d.end ? ' – ' + esc(d.end) : '') + '</div>' +
      '<div class="small" style="color:var(--accent)">' + esc(countdown(d)) + '</div></div>' +
      '<button class="btn sec small" id="edit">修改</button></div>' +
      '<div class="steps">' + STAGES.map((s, i) => '<i class="' + (i <= idx ? 'on' : '') + '"></i>').join('') + '</div>' +
      '<div class="row small muted" style="justify-content:space-between">' + STAGES.map((s, i) => '<span style="' + (i === idx ? 'color:var(--accent);font-weight:700' : '') + '">' + s[1] + '</span>').join('') + '</div></div>' +
      (d.appUrl ? '<div class="card"><div class="title">📱 這趟的旅行 App</div><div class="muted">行程、票券、記帳、相簿都在裡面。</div>' +
        '<div style="margin-top:10px"><a class="btn small" href="' + esc(d.appUrl) + '" target="_blank" rel="noopener">打開旅行 App</a></div></div>' : '') +
      '<h2>' + esc(stageName(d.stage)) + '：現在要做的事</h2>' + stageCards(t) +
      '<h2>成員</h2><div class="card">' + (notIn ? '<div class="row fresh" style="padding:8px 10px;border-radius:10px;margin-bottom:8px"><span class="grow small">你還不是這趟的成員</span><button class="btn small" id="joinMe">我也參加</button></div>' : '') + (members.map((m) =>
        '<div class="list-item"><div class="grow"><b>' + esc(m.data.name) + '</b>' + (m.data.virtual ? ' <span class="tag">虛擬成員</span>' : '') +
        '<div class="muted small">每日步數上限 ' + Number(m.data.stepLimit || 18000).toLocaleString() + ' 步</div></div>' +
        (canInvite && m.data.role !== 'owner' && !m.data.virtual && !m.data.personId ? '<button class="btn small" data-inv="' + esc(m.id) + '">📨 邀請</button> ' : '') +
        '<button class="btn sec small" data-m="' + esc(m.id) + '">修改</button></div>').join('') || '<div class="muted">還沒有成員</div>') +
      '<div style="margin-top:10px"><button class="btn sec small" id="addM">＋ 加成員</button></div></div>' +
      '<div style="margin-top:20px"><button class="btn sec small" id="del" style="color:var(--bad)">刪除這趟旅程</button></div>';
    TH.$('#edit', view).onclick = () => editTrip(t);
    TH.$('#addM', view).onclick = () => TH.people.pickForTrip(t, members, () => editMember(id, null, true));
    const jm = TH.$('#joinMe', view); if (jm) jm.onclick = () => TH.people.joinTrip(t);
    view.querySelectorAll('[data-m]').forEach((b) => (b.onclick = async () => editMember(id, await TH.docs.get(b.dataset.m))));
    view.querySelectorAll('[data-inv]').forEach((b) => (b.onclick = async () => TH.invite(t, await TH.docs.get(b.dataset.inv))));
    TH.$('#del', view).onclick = async () => {
      if (!confirm('確定刪除「' + d.name + '」？')) return;
      await TH.docs.remove(id); TH.go('#/trips');
    };
  }

  async function editMember(tripId, doc, virtual) {
    const d = (doc && doc.data) || { role: virtual ? 'viewer' : 'editor', virtual: !!virtual, stepLimit: await TH.settings.get('stepLimit') };
    TH.sheet.open(
      '<h3>' + (doc ? '修改成員' : virtual ? '加虛擬成員' : '加成員') + '</h3>' + (virtual ? '<p class="small muted">虛擬成員不用 App，只參與分帳（例如長輩、小孩）。</p>' : '') +
      '<label class="f"><span>名字</span><input type="text" id="m_name" value="' + esc(d.name || '') + '"></label>' +
      '<label class="f"><span>每日步數上限（排行程時會檢查）</span><input type="number" id="m_steps" inputmode="numeric" step="500" value="' + esc(d.stepLimit) + '"></label>' +
      '<label class="f"><span>身分</span><select id="m_role">' +
      [['editor', '可編輯'], ['viewer', '只能看'], ['virtual', '虛擬成員（只參與分帳）']].map((r) =>
        '<option value="' + r[0] + '"' + ((d.virtual ? 'virtual' : d.role) === r[0] ? ' selected' : '') + '>' + r[1] + '</option>').join('') +
      '</select></label><button class="btn block" id="m_save">儲存</button>' +
      (doc && d.role !== 'owner' ? '<button class="btn sec block" id="m_del" style="margin-top:8px;color:var(--bad)">移除成員</button>' : ''),
      (card) => {
        TH.$('#m_save', card).onclick = async () => {
          const name = TH.$('#m_name', card).value.trim(); if (!name) return TH.toast('請輸入名字');
          const role = TH.$('#m_role', card).value;
          await TH.docs.save('member', Object.assign({}, d, {
            name, stepLimit: Number(TH.$('#m_steps', card).value) || 18000,
            role: d.role === 'owner' ? 'owner' : role === 'virtual' ? 'viewer' : role, virtual: role === 'virtual',
          }), { id: doc && doc.id, trip: tripId });
          TH.sheet.close(); TH.render();
        };
        const del = TH.$('#m_del', card);
        if (del) del.onclick = async () => { await TH.docs.remove(doc.id); TH.sheet.close(); TH.render(); };
      });
  }

  TH.register({
    id: 'trips', title: '我的旅程', tab: '旅程', icon: '🧳',
    render: (view, args) => (args[0] ? detail(view, args[0]) : list(view)),
  });
  TH.events.on('sync.pulled', () => { if (/^#\/?(trips)?/.test(location.hash || '#/trips')) TH.render(); });
})();
