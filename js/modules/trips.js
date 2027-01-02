/* 模組：旅程（首頁）。旅程頁依階段顯示不同內容。 */
(function () {
  'use strict';
  const { esc, icon } = TH;
  const STAGES = [
    ['idea', '構想'], ['plan', '規劃中'], ['book', '訂票中'], ['travel', '旅行中'], ['review', '回顧'],
  ];
  const stageName = (k) => (STAGES.find((s) => s[0] === k) || STAGES[0])[1];
  /** 照日期看現在到哪：出發前 7 天換成行前準備、旅行中換成今天頁、回來換成相簿，不用自己改 */
  const nowStage = (d) => { const t = TH.dd.today(), s = d.stage || 'idea'; if (s === 'review' || !d.start) return s; if (d.start <= t) return (d.end || d.start) >= t ? 'travel' : 'review'; return /^(plan|book)$/.test(s) && daysBetween(t, d.start) <= 7 ? 'book' : s; };
  const stageName2 = (d) => { const k = nowStage(d); return k === 'book' && d.stage === 'plan' ? '快出發了' : stageName(k); };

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
      view.innerHTML = jc + '<div class="v2 trip"><section class="vcard pad"><h2>第一次用？先建立一趟旅程</h2><p class="cap">填名稱、城市和日期就好，不知道去哪玩也沒關係，後面會一步一步帶你：</p><div class="rows nxs">' + [['挑景點', '列出熱門的，用勾的就好'], ['排成每天的行程', '自動分天、排順序，算好交通時間'], ['提醒要訂什麼', '機票、住宿、門票，不漏掉'], ['旅行中', '今天去哪、票券、記帳分帳'], ['回來以後', '照片依日期和地點整理好']].map((q, i) => '<div class="stp"><i>' + (i + 1) + '</i><span class="grow"><b>' + q[0] + '</b><small>' + q[1] + '</small></span></div>').join('') + '</div></section></div>';
    } else {
      trips.sort((a, b) => (a.data.start || '9').localeCompare(b.data.start || '9'));
      const today = TH.dd.today();
      const past = (t) => t.data.stage === 'review' || (t.data.end && t.data.end < today);
      const allStops = await TH.docs.list('stop'), of = (t) => allStops.filter((s) => s.trip === t.id), md = (x) => (x ? x.slice(5).split('-').map(Number).join('/') : '');
      const when = (d) => (d.start ? d.start.slice(0, 4) + ' 年 ' + md(d.start) + (d.end ? '–' + md(d.end) : '') : '日期未定');
      const up = trips.filter((t) => !past(t)), old = trips.filter(past).reverse(), n = up[0];
      let h = jc + (await TH.extras.confCard());
      if (n) {
        const o = await TH.dd.load(n.id), d = n.data, cs = TH.look.coverShot(d, o.stops), todo = TH.look.unbooked(o).concat(window.TH_PREP.basics(n.data, o.bookings, today)), sights = o.stops.filter((s) => s.data.day && TH.look.kind(s.data) === 'sight').length;
        h += '<section class="next"><button class="hero big" data-id="' + esc(n.id) + '">' + TH.look.img(cs, TH.look.cover(d, o.stops)) + TH.look.credit(cs) + '<span class="ht"><span class="hp">' + esc(stageName2(d)) + '</span></span><span class="hb"><span class="l">' + esc([countdown(d) || '日期未定', TH.look.name(d.name)[1]].filter(Boolean).join('，')) + '<strong class="serif">' + esc(TH.look.name(d.name)[0]) + '</strong>' + esc([d.city, when(d)].filter(Boolean).join('，')) + '</span></span></button>' +
          (o.stops.length ? '<div class="st3"><div><small>天數</small><b>' + o.n + ' 天</b></div><div><small>景點</small><b>' + sights + ' 個</b></div><div><small>要訂還沒訂</small><b class="' + (todo.length ? 'hot' : '') + '">' + todo.length + ' 個</b></div></div>' : '') + '</section>';
      }
      const cover = (t, k) => { const q = TH.look.coverShot(t.data, of(t)); return '<button class="hero ' + k + '" data-id="' + esc(t.id) + '">' + TH.look.img(q, TH.look.cover(t.data, of(t)), k === 'half' ? 500 : 960) + TH.look.credit(q) + '<span class="hb"><span class="l"><strong class="serif">' + esc(t.data.name) + '</strong>' + esc(k === 'half' ? when(t.data) : [t.data.city, when(t.data), countdown(t.data)].filter(Boolean).join('，')) + '</span></span></button>'; };
      if (up.length > 1) h += '<h2 class="sec">再之後</h2>' + up.slice(1).map((t) => cover(t, 'wide')).join('');
      h += await TH.map.card();
      if (old.length) h += '<h2 class="sec">回憶</h2><div class="two">' + old.map((t) => cover(t, 'half')).join('') + '</div>';
      view.innerHTML = '<div class="v2 home">' + h + '</div>';
      const cg = TH.$('#cf_go', view); if (cg) cg.onclick = () => TH.go('#/conflict');
      view.querySelectorAll('[data-id]').forEach((c) => (c.onclick = () => TH.go('#/trips/' + c.dataset.id)));
      const mp = TH.$('[data-map]', view); if (mp) mp.onclick = () => TH.go('#/map');
    }
    TH.joinBind(view);
    if ((await TH.settings.get('role')) === 'viewer') return;
    const gone = (await TH.docs.all()).filter((x) => x.kind === 'trip' && x.deleted && x.data && x.data.name && TH.now() - x.updated < 30 * 864e5);
    if (gone.length) { view.insertAdjacentHTML('beforeend', '<div class="v2"><button class="vbtn ghost" id="binT">' + icon('undo-2', 18) + '找回最近刪除的旅程（' + gone.length + '）</button></div>');
      TH.$('#binT', view).onclick = () => { const c = TH.sheet.open('<div class="v2"><h1 class="serif">最近刪除的旅程</h1><p class="cap">30 天內可以找回來，行程、票券和帳都還在。</p><div class="vcard rows">' + gone.map((t) => '<div class="ti"><span class="grow"><b>' + esc(t.data.name) + '</b><small>' + esc((t.data.start || '日期未定').replace(/-/g, '/')) + '</small></span><button class="mini" data-x="' + esc(t.id) + '">找回</button></div>').join('') + '</div></div>'); c.querySelectorAll('[data-x]').forEach((b) => (b.onclick = async () => { await TH.docs.restore(b.dataset.x); TH.sheet.close(); TH.go('#/trips/' + b.dataset.x); })); }; }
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
      (d.appUrl ? '<label class="f"><span>這趟另外做的旅行 App 網址</span><input type="url" id="f_app" value="' + esc(d.appUrl) + '"></label>' : '') +
      '<label class="f"' + (doc ? '' : ' style="display:none"') + '><span>現在進行到</span><select id="f_stage">' +
      STAGES.map((s) => '<option value="' + s[0] + '"' + (s[0] === d.stage ? ' selected' : '') + '>' + s[1] + '</option>').join('') +
      '</select></label>' +
      (doc ? '<button class="btn sec block" id="f_cover" style="margin-bottom:8px">換封面</button>' : '') + '<button class="btn block" id="f_save">' + (doc ? '儲存' : '建立，開始規劃') + '</button>',
      (card) => {
        const f1 = TH.$('#f_start', card), f2 = TH.$('#f_end', card), lim = () => { f2.min = f1.value; }; f1.onchange = lim; lim();
        const cv = TH.$('#f_cover', card); if (cv) cv.onclick = () => { TH.sheet.close(); TH.extras.cover(doc, () => TH.render()); };
        TH.$('#f_save', card).onclick = async () => {
          const name = TH.$('#f_name', card).value.trim();
          if (!name) return TH.toast('先幫這趟取個名稱');
          if (f1.value && f2.value && f2.value < f1.value) return TH.toast('回國日比出發日早，請再看一下日期', 3500);
          const data = Object.assign({}, d, {
            name, country: TH.$('#f_country', card).value.trim(), city: TH.$('#f_city', card).value.trim(),
            start: TH.$('#f_start', card).value, end: TH.$('#f_end', card).value, stage: TH.$('#f_stage', card).value,
            appUrl: TH.$('#f_app', card) ? TH.$('#f_app', card).value.trim() : d.appUrl || '',
          });
          document.getElementById('toast').classList.remove('show');
          const saved = await TH.docs.saveForm('trip', doc, data);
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

  /* 依階段：最上面一個主要按鈕，其他放成小方塊 */
  function tools(t) {
    const s = nowStage(t.data), id = t.id, T = { today: ['calendar-days', '今天', '#/today/' + id], before: ['luggage', '行前準備', '#/before/' + id], plan: ['map', '排行程', '#/plan/' + id], money: ['wallet', '記帳', '#/budget/' + id], cost: ['receipt-text', '預估花費', '#/cost/' + id], hotel: ['hotel', '選飯店', '#/hotels/' + id + '/0'], gift: ['gift', '伴手禮', '#/explore/gift/t/' + id], guide: ['compass', '引導規劃', '#/plan/' + id + '/wizard'], watch: ['plane', '便宜機票', '#/watch'], find: ['map-pin', '找景點', '#/explore'], album: ['image', '相簿', '#/album'], book: ['pencil', '手繪手帳', '#/journal/' + id] };
    const FL = { today: 'calendar', before: 'suitcase', plan: 'map', money: 'wallet', cost: 'wallet', hotel: 'suitcase', gift: 'gift', guide: 'compass', watch: 'plane', find: 'pin', album: 'camera', book: 'notebook' };
    const [main, rest] = { idea: ['guide', ['watch', 'find', 'money']], plan: ['plan', ['cost', 'before', 'today', 'book', 'money', 'gift']], book: ['before', ['plan', 'cost', 'today', 'book', 'money', 'gift']], travel: ['today', t.data.start && t.data.start > TH.dd.today() ? ['before', 'plan', 'book', 'money', 'gift', 'album'] : ['plan', 'book', 'money', 'gift', 'album', 'before']], review: ['album', ['book', 'plan', 'money', 'gift']] }[s] || ['plan', ['money']];
    return '<button class="vbtn main" data-go="' + T[main][2] + '">' + icon(T[main][0], 20) + { guide: '開始引導規劃', plan: '繼續排行程', before: '看行前準備', today: '打開今天', album: '看相簿' }[main] + '</button><div class="tiles">' + rest.map((k) => '<button data-go="' + T[k][2] + '">' + window.TH_FLAT.svg(FL[k], 34) + T[k][1] + '</button>').join('') + '</div>';
  }

  /* 規劃到哪了、下一步做什麼。出發後就不顯示 */
  function steps(o) {
    const d = o.d, id = o.id, today = TH.dd.today(); if (['travel', 'review'].includes(d.stage) || (d.start && d.start <= today)) return '';
    const n = o.stops.filter((s) => s.data.day).length, need = o.stops.filter((s) => s.data.day && s.data.needBook), left = TH.look.unbooked(o), lack = window.TH_PREP.basics(d, o.bookings, today).map((b) => b.type);
    const L = [
      { t: '挑景點，排成每天的行程', ok: n > 0, s: n ? '排了 ' + n + ' 個地方，還可以再調整' : '用勾的選景點，程式幫你分天排好', go: n ? '#/plan/' + id : '#/plan/' + id + '/wizard' },
      { t: '訂機票', ok: !lack.includes('機票'), fl: !lack.includes('機票'), s: lack.includes('機票') ? '還沒訂也能先排行程，填了時間會再檢查一次' : TH.flight.txt(d) || '訂好了，還沒填時間。按這裡補', go: '#/before/' + id + '/book', no: TH_PREP.home(d) },
      { t: '訂住宿', ok: !lack.includes('住宿'), s: lack.includes('住宿') ? '看候選清單，比位置和價格' : '有了，還可以比價或更換', go: '#/plan/' + id + '/stays' },
      { t: '訂門票、餐廳', ok: need.length > 0 && !left.length, s: left.length ? '還有 ' + left.length + ' 個沒訂' : need.length ? '都訂好了' : '在行程卡按「要預約或買票」，就會提醒你', go: need.length ? '#/before/' + id + '/book' : '#/plan/' + id, soft: !need.length },
      { t: '出發前準備', ok: false, s: '待辦、行李清單、天氣、存到手機', go: '#/before/' + id, soft: true },
    ].filter((q) => !q.no), i = L.findIndex((q) => !q.ok && !q.soft), cur = i < 0 ? L.findIndex((q) => !q.ok) : i;
    return '<section><h2 class="sec">規劃到哪了</h2><div class="vcard rows nxs">' + L.map((q, k) => '<button class="stp' + (q.ok ? ' ok' : k === cur ? ' cur' : '') + '"' + (q.fl ? ' data-fl="1"' : '') + ' data-go="' + q.go + '"><i>' + (q.ok ? icon('check', 16) : k + 1) + '</i><span class="grow"><b>' + q.t + (k === cur ? '<em>下一步</em>' : '') + '</b><small>' + q.s + '</small></span>' + icon('chevron-right', 20) + '</button>').join('') + '</div></section>';
  }

  async function detail(view, id) {
    const t = await TH.docs.get(id);
    if (!t || t.deleted) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    const d = t.data;
    TH.setTitle(d.name, '#/trips');
    const members = await TH.docs.list('member', { trip: id, asc: true });
    const st = await TH.settings.all();
    const canInvite = !!st.backendUrl && !['editor', 'viewer'].includes(st.role);
    const myP = st.role ? null : await TH.people.me();
    const myPid = st.personId || (myP ? myP.id : '');
    if (myP) { const om = members.find((m) => m.data.role === 'owner' && !m.data.personId); if (om) { om.data = Object.assign({}, om.data, { personId: myP.id }); await TH.docs.save('member', om.data, { id: om.id, trip: id }); } }
    const notIn = st.backendUrl && myPid && !members.some((m) => m.data.personId === myPid) && st.role !== 'viewer';
    const o = await TH.dd.load(id), todo = TH.look.unbooked(o), miss = st.role === 'viewer' ? [] : TH.extras.missed(o);
    const days = !o.stops.some((x) => x.data.day) ? '' : '<section><h2 class="sec">每天去哪裡</h2><div class="vcard rows dl">' + Array.from({ length: o.n }, (_, i) => {
      const k = i + 1, L = TH.look.day(o, k), q = TH.look.dayShot(o, k), rt = L.list.length ? TH.dd.myRoute(o, TH.dd.day(o, k)) : null, nt = TH.dd.nights(o, k), over = rt && rt.steps > TH.dd.limitOf(o, rt), was = k > 1 ? TH.dd.nights(o, k - 1) : null, moved = nt && nt.name && (!was || was.name !== nt.name);
      return '<button data-go="#/plan/' + id + '/' + k + '">' + (q ? TH.look.img(q, L.img, 250) : L.pic || !L.lead ? '<img src="' + L.img + '" alt="" loading="lazy">' : TH.look.thumb(L.lead)) + '<span class="grow"><small>Day ' + k + (d.start ? '　' + TH.plan.dateOf(d, k) : '') + '</small><b>' + esc(L.title) + '</b><small>' + (rt ? '<span class="' + (over ? 'bad' : '') + '">約 ' + rt.steps.toLocaleString() + ' 步</span>' : '還沒安排') + (moved ? '，' + (was ? '換住 ' : '住 ') + esc(nt.name) : '') + '</small></span>' + icon('chevron-right', 20) + '</button>';
    }).join('') + '</div></section>', left = d.start ? window.TH_PREP.diff(TH.dd.today(), d.start) : null, soon = d.stage !== 'review' && left != null && left <= window.TH_PREP.MAP_DAYS && (d.end || d.start) >= TH.dd.today(), mp = !soon ? { any: false } : await TH.tmap.need(o);
    /* 旅程首頁只在出發前 7 天到旅行中顯示；平常在行前準備（使用者 12/27 16:29） */
    const maps = !mp.any || !mp.miss.length ? '' : '<button class="vcard pad lnb" id="tmap" style="background:#fff;padding:14px 16px">' + icon('map', 22) + '<span class="grow"><b>' + (mp.miss.length ? '下載詳細地圖' : '詳細地圖都存好了') + '</b><br><small class="muted">' + (mp.miss.length ? '出發前再下載，已存 ' + (mp.total - mp.miss.length) + ' / ' + mp.total + ' 個地方' : mp.total + ' 個地方，沒網路也看得到') + '</small></span>' + icon(mp.miss.length ? 'download' : 'check', 20) + '</button>';
    view.innerHTML = '<div class="v2 trip"><div class="hero">' + TH.look.img(TH.look.coverShot(d, o.stops), TH.look.cover(d, o.stops)) + TH.look.credit(TH.look.coverShot(d, o.stops), true) + '<div class="ht"><span class="hp">' + esc(stageName2(d)) + '</span><button class="hp" id="edit">' + icon('pencil', 16) + '修改</button></div><div class="hb"><div class="l">' + esc([d.country, d.city].filter(Boolean).join('，')) + '<h1 class="serif">' + esc(TH.look.name(d.name)[0]) + '</h1>' + (TH.look.name(d.name)[1] ? esc(TH.look.name(d.name)[1]) + '，' : '') + esc(d.start ? d.start.replace(/-/g, '/') + (d.end ? ' – ' + d.end.slice(5).replace('-', '/') : '') : '日期未定') + (countdown(d) ? '，' + esc(countdown(d)) : '') + '</div></div></div>' +
      (todo.length && d.stage !== 'review' ? '<button class="note amber" data-go="#/before/' + id + '/book">' + icon('ticket', 22) + '<span><b>' + todo.length + ' 個要先訂</b><br>' + esc(todo.map((x) => x.data.name).join('、')) + '</span>' + icon('chevron-right', 20) + '</button>' : '') +
      (TH.hotels ? TH.hotels.askCard(o) : '') + TH.extras.badCard(o) + '<div class="tl2">' + tools(t) + maps + '</div>' + (st.role === 'viewer' ? '' : steps(o)) + (await TH.gather.card(t)) + days + TH.extras.missedCard(miss) +
      (d.appUrl ? '<a class="vcard pad lnb" href="' + esc(d.appUrl) + '" target="_blank" rel="noopener">' + icon('external-link', 20) + '打開這趟的旅行 App' + icon('chevron-right', 20) + '</a>' : '') +
      (/^https:\/\//.test(d.docUrl || '') ? '<a class="vcard pad lnb" href="' + esc(d.docUrl) + '" target="_blank" rel="noopener">' + icon('file-text', 20) + '<span class="grow">原始行程檔<br><small class="muted">' + esc(d.docName || '') + '</small></span>' + icon('chevron-right', 20) + '</a>' : '') +
      '<section><h2 class="sec">成員</h2><div class="vcard pad">' + (notIn ? '<div class="row fresh" style="padding:8px 10px;border-radius:10px;margin-bottom:8px"><span class="grow small">你還不是這趟的成員</span><button class="btn small" id="joinMe">我也參加</button></div>' : '') + (members.map((m) =>
        '<div class="list-item"><div class="grow"><b>' + esc(m.data.name) + '</b>' + (m.data.virtual ? ' <span class="tag">虛擬成員</span>' : '') +
        '<div class="muted small">每日步數上限 ' + Number(m.data.stepLimit || 18000).toLocaleString() + ' 步</div></div>' +
        (canInvite && m.data.role !== 'owner' && !m.data.virtual && !m.data.personId ? '<button class="btn small" data-inv="' + esc(m.id) + '">📨 邀請</button> ' : '') +
        '<button class="btn sec small" data-m="' + esc(m.id) + '">修改</button></div>').join('') || '<div class="muted">還沒有成員</div>') +
      '<div style="margin-top:10px"><button class="btn sec small" id="addM">＋ 加成員</button></div></div></section>' +
      '<button class="vbtn ghost bad" id="del">刪除這趟旅程</button></div>';
    if (TH.hotels) TH.hotels.askBind(view, () => TH.render());
    view.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { TH.from = /^#\/(explore|watch|album)/.test(b.dataset.go) ? id : ''; if (b.dataset.fl) return TH.flight.open(o, () => TH.render()); TH.go(b.dataset.go); }));
    if (TH.$('#tmap', view)) TH.$('#tmap', view).onclick = () => TH.tmap.sheet(o, null, () => TH.render());
    TH.$('#edit', view).onclick = () => editTrip(t);
    view.querySelectorAll('[data-miss]').forEach((b) => (b.onclick = async () => { b.disabled = true; await TH.extras.keep(o, b.dataset.miss === 'all' ? miss : [miss[+b.dataset.miss]]); TH.toast('已存進收藏'); TH.render(); }));
    TH.gather.bind(view, t);
    TH.$('#addM', view).onclick = () => TH.people.pickForTrip(t, members, () => editMember(id, null, true));
    const jm = TH.$('#joinMe', view); if (jm) jm.onclick = () => TH.people.joinTrip(t);
    view.querySelectorAll('[data-m]').forEach((b) => (b.onclick = async () => editMember(id, await TH.docs.get(b.dataset.m))));
    view.querySelectorAll('[data-inv]').forEach((b) => (b.onclick = async () => TH.invite(t, await TH.docs.get(b.dataset.inv))));
    TH.$('#del', view).onclick = async () => {
      const spent = await TH.docs.list('expense', { trip: id }), n = o.stops.filter((s) => s.data.day).length, has = [n && n + ' 個行程', o.bookings.length && o.bookings.length + ' 張票券', spent.length && spent.length + ' 筆帳'].filter(Boolean).join('、');
      if (!confirm('刪除「' + d.name + '」？' + (has ? '\n裡面的' + has + '會一起看不到' : '') + (members.length > 1 ? '，同行的人也會看不到' : '') + '。\n相簿的照片不會刪。')) return;
      await TH.docs.remove(id); TH.go('#/trips');
      setTimeout(() => TH.undo('已刪除「' + d.name + '」', '之後也可以在這頁最下面找回來', async () => { await TH.docs.restore(id); TH.go('#/trips/' + id); }), 300);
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
          await TH.docs.saveForm('member', doc, Object.assign({}, d, {
            name, stepLimit: Number(TH.$('#m_steps', card).value) || 18000,
            role: d.role === 'owner' ? 'owner' : role === 'virtual' ? 'viewer' : role, virtual: role === 'virtual',
          }), { trip: tripId });
          TH.sheet.close(); TH.render();
        };
        const del = TH.$('#m_del', card);
        if (del) del.onclick = async () => {
          const ex = (await TH.docs.list('expense', { trip: tripId })).filter((e) => e.data.payer === doc.id || e.data.to === doc.id || (e.data.parts || []).includes(doc.id) || doc.id in (e.data.shares || {}) || doc.id in (e.data.self || {}));
          if (ex.length) return alert(d.name + ' 有 ' + ex.length + ' 筆帳（' + ex.slice(0, 3).map((e) => e.data.title).join('、') + (ex.length > 3 ? '…' : '') + '），移除後分帳會算錯。\n請先到「預算記帳」把這些帳改給別人，再移除。');
          if (!confirm('把「' + d.name + '」從這趟移除？')) return;
          await TH.docs.remove(doc.id); TH.sheet.close(); await TH.render(); TH.undo('已移除 ' + d.name, '', async () => { await TH.docs.restore(doc.id); TH.render(); });
        };
      });
  }

  TH.register({
    id: 'trips', title: '我的旅程', tab: '旅程', icon: '🧳',
    render: (view, args) => (args[0] ? detail(view, args[0]) : list(view)),
  });
  TH.events.on('sync.pulled', () => { if (/^#\/?(trips|$)/.test(location.hash || '#/trips')) TH.render(); });
})();
