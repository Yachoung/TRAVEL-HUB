/* 模組：家人與親友（App 的使用者，跟旅程分開）
 * 路徑：#/me/people（擁有者）
 * kind='person'（trip=null，全家共用）：name、role（editor/viewer）、isOwner、joinedAt、invitedAt
 * 邀請碼綁 person 編號（invite.create member＝per_…，trip 空白＝所有旅程）。
 * 旅程的成員（kind='member'）用 personId 連到 person；同一個人在每趟旅程各有一筆成員資料（步數上限、分帳用）。
 */
(function () {
  'use strict';
  const { esc } = TH;

  async function list() { return (await TH.docs.list('person')).sort((a, b) => (b.data.isOwner ? 1 : 0) - (a.data.isOwner ? 1 : 0) || a.created - b.created || 0); }

  /** 這支手機的使用者對應的 person（擁有者第一次用時自動建立） */
  async function me() {
    const s = await TH.settings.all();
    if (s.personId) { const d = await TH.docs.get(s.personId); if (d) return d; }
    if (['editor', 'viewer'].includes(s.role)) return null;
    const exist = (await TH.docs.list('person')).find((p) => p.data.isOwner);
    if (exist) { await TH.settings.set({ personId: exist.id }); return exist; }
    const d = await TH.docs.save('person', { name: s.myName || '我', role: 'owner', isOwner: true, joinedAt: Date.now() }, { trip: null });
    await TH.settings.set({ personId: d.id });
    return d;
  }

  async function render(view) {
    TH.setTitle('家人與親友', '#/me');
    await me();
    const ps = await list();
    view.innerHTML = '<p class="small muted" style="margin:4px 2px 10px">這裡是可以使用這個 App 的人。邀請一次就好，之後每趟旅程有參加的人，在旅程頁的「成員」勾選加入即可。</p>' +
      ps.map((p) => { const d = p.data; return '<div class="card row" style="gap:10px"><div class="grow"><b>' + esc(d.name) + '</b>' + (d.isOwner ? ' <span class="tag">管理員（你）</span>' : '') +
        '<div class="small muted">' + (d.isOwner ? '' : (d.role === 'viewer' ? '只能看' : '可以一起編輯') + '・' + (d.joinedAt ? '✅ 已加入' : d.invitedAt ? '📨 已邀請，還沒加入' : '還沒邀請')) + '</div></div>' +
        (d.isOwner ? '' : '<button class="btn small" data-inv="' + p.id + '">' + (d.joinedAt ? '加另一台裝置' : '📨 邀請') + '</button><button class="btn sec small" data-ed="' + p.id + '">修改</button>') + '</div>'; }).join('') +
      '<button class="btn block" id="pp_add">＋ 邀請家人或朋友</button>' +
      '<p class="small muted">不會用 App 的人（例如長輩、小孩）不用邀請：在旅程頁加「虛擬成員」就能一起分帳。</p>';
    view.querySelectorAll('[data-inv]').forEach((b) => (b.onclick = async () => invite(await TH.docs.get(b.dataset.inv))));
    view.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = async () => edit(await TH.docs.get(b.dataset.ed))));
    TH.$('#pp_add', view).onclick = () => edit(null);
  }

  async function invite(p) {
    await TH.docs.save('person', Object.assign({}, p.data, { invitedAt: Date.now() }), { id: p.id, trip: null });
    try { await TH.sync.run(); } catch (e) {}
    TH.invite(null, await TH.docs.get(p.id));
  }

  function edit(doc) {
    const d = Object.assign({ name: '', role: 'editor' }, doc && doc.data);
    const c = TH.sheet.open('<h3>' + (doc ? '修改 ' + esc(d.name) : '邀請家人或朋友') + '</h3>' +
      '<label class="f"><span>名字（例如 太太、媽媽、小明）</span><input id="pp_n" value="' + esc(d.name) + '"></label>' +
      '<label class="f"><span>可以做什麼</span><select id="pp_r"><option value="editor"' + (d.role !== 'viewer' ? ' selected' : '') + '>一起編輯（行程、記帳、收藏、上傳照片）</option><option value="viewer"' + (d.role === 'viewer' ? ' selected' : '') + '>只能看</option></select></label>' +
      '<button class="btn block" id="pp_ok">' + (doc ? '儲存' : '下一步：產生邀請碼') + '</button>' +
      (doc ? '<button class="btn sec block" id="pp_off" style="margin-top:8px;color:var(--bad)">停用並移除 ' + esc(d.name) + '</button>' : ''));
    TH.$('#pp_ok', c).onclick = async () => {
      const name = TH.$('#pp_n', c).value.trim(); if (!name) return TH.toast('請輸入名字');
      const saved = await TH.docs.save('person', Object.assign({}, d, { name, role: TH.$('#pp_r', c).value }), { id: doc && doc.id, trip: null });
      TH.sheet.close();
      if (!doc) invite(saved); else TH.render();
    };
    const off = TH.$('#pp_off', c);
    if (off) off.onclick = async () => {
      if (!confirm('停用後，' + d.name + ' 的手機馬上不能同步，也會從親友名單移除（旅程裡的成員和帳目會保留）。確定？')) return;
      try { await TH.api('invite.revokeMember', { member: doc.id }); } catch (e) { return TH.toast('失敗：' + e.message); }
      await TH.docs.remove(doc.id); TH.sheet.close(); TH.toast('已停用'); TH.render();
    };
  }

  /** 旅程頁「＋ 加成員」：從親友勾選，或加虛擬成員 */
  async function pickForTrip(trip, members, onVirtual) {
    await me();
    const have = new Set(members.map((m) => m.data.personId).filter(Boolean));
    const names = new Set(members.map((m) => m.data.name));
    const ps = (await list()).filter((p) => !have.has(p.id));
    const lim = (await TH.settings.get('stepLimit')) || 18000;
    const c = TH.sheet.open('<h3>加成員到「' + esc(trip.data.name) + '」</h3>' +
      (ps.length ? '<div class="small muted">從家人與親友勾選：</div>' + ps.map((p) => '<label class="row chkline" style="padding:8px 0"><input type="checkbox" class="chk" value="' + p.id + '"' + (names.has(p.data.name) ? '' : ' checked') + '> <span class="grow">' + esc(p.data.name) + (p.data.isOwner ? '（你）' : '') + '</span></label>').join('') +
        '<button class="btn block" id="pk_ok">加入勾選的人</button>' : '<p class="small muted">家人與親友都已經在這趟了。</p>') +
      '<button class="btn sec block" id="pk_v" style="margin-top:8px">＋ 虛擬成員（不用 App，只參與分帳）</button>' +
      ((await TH.settings.get('role')) ? '' : '<button class="btn sec block" id="pk_p" style="margin-top:8px">📨 邀請新的家人或朋友</button>'));
    const ok = TH.$('#pk_ok', c);
    if (ok) ok.onclick = async () => {
      const ids = [...c.querySelectorAll('input.chk:checked')].map((x) => x.value);
      for (const id of ids) {
        const p = ps.find((x) => x.id === id);
        await TH.docs.save('member', { name: p.data.name, personId: p.id, role: p.data.isOwner ? 'owner' : (p.data.role || 'editor'), virtual: false, stepLimit: lim }, { trip: trip.id });
      }
      TH.sheet.close(); TH.toast('已加入 ' + ids.length + ' 人'); TH.render();
    };
    TH.$('#pk_v', c).onclick = () => { TH.sheet.close(); onVirtual(); };
    const pp = TH.$('#pk_p', c); if (pp) pp.onclick = () => { TH.sheet.close(); TH.go('#/me/people'); };
  }

  /** 我也參加（家人自己加入某一趟） */
  async function joinTrip(trip) {
    const p = await me(); const s = await TH.settings.all();
    await TH.docs.save('member', { name: s.myName || (p && p.data.name) || '我', personId: p ? p.id : '', role: s.role || 'owner', virtual: false, stepLimit: s.stepLimit || 18000 }, { trip: trip.id });
    TH.toast('已加入這趟'); TH.render();
  }

  TH.people = { render, me, list, pickForTrip, joinTrip };
})();
