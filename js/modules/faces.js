/* 相簿的「人物」：勾選要看誰、幫臉命名、改一張照片的名單。
 * 誰是誰由大家在這裡命名（存在後端），NAS 只負責把相似的臉分成一組。同樣的名字＝同一個人。
 */
(function () {
  'use strict';
  const esc = (s) => TH.esc(s), F = (TH.faces = {});
  const url = TH.photoUrl;

  /* 大頭照：從展示版裁出來（不另外存臉的照片） */
  /* 不可以用 loading=lazy：載入前圖片高度是 0、位置又在圓圈外面，iPhone 會當成看不到，永遠不載入（12/26 使用者回報七組只有兩組有頭像） */
  function face(f, px) {
    if (!f) return '<span class="fc fc0" style="--p:' + px + 'px">' + TH.icon('user', Math.round(px / 2)) + '</span>';
    const W = f.w || 4, H = f.h || 3, b = f.box, s = Math.min(1.55 * Math.max(b[2] * W, b[3] * H), W, H), k = px / s;
    const l = Math.max(0, Math.min(W - s, (b[0] + b[2] / 2) * W - s / 2)), t = Math.max(0, Math.min(H - s, (b[1] + b[3] / 2) * H - s / 2));
    const need = W * k * 2; // 手機螢幕兩倍解析度
    return '<span class="fc" style="--p:' + px + 'px"><img alt="" decoding="async" src="' + url(f.fid, need > 1400 ? 2000 : need > 700 ? 1200 : 700) + '" style="width:' + (W * k).toFixed(1) + 'px;height:' + (H * k).toFixed(1) + 'px;left:' + (-l * k).toFixed(1) + 'px;top:' + (-t * k).toFixed(1) + 'px"></span>';
  }

  /* NAS 忙的時候偶爾會讀失敗：隔一下自己再試，最多兩次 */
  document.addEventListener('error', (e) => { const i = e.target; if (!i || i.tagName !== 'IMG' || !i.closest('.fc')) return; const n = +(i.dataset.r || 0); if (n < 2) { i.dataset.r = n + 1; setTimeout(() => { const u = i.src; i.src = ''; i.src = u; }, 2000 * (n + 1)); } }, true);

  F.has = (items) => items.some((x) => x.nf != null);
  /* 照片裡有幾個主要的人（nm：背景路人不算；舊清單沒有就用全部的臉） */
  const KIND = { group: '合照', solo: '一個人', view: '風景' };
  const kindOf = (x) => (x.kind === 'video' || x.nf == null ? '' : x.nf === 0 ? 'view' : (x.nm == null ? x.nf : x.nm) > 1 ? 'group' : 'solo');
  /* st：{ names:[], all:false }。影片還不會認人，選了人就先不顯示影片 */
  const NO = '（不知道在哪裡）', dn = (d) => (d ? +d.slice(5, 7) + '/' + +d.slice(8, 10) : '');
  const whereOf = (x) => x._place || NO, own = (st) => ({ names: [], all: false, kind: '', place: '', day: '', src: '' });
  F.on = (st) => !!(st && (st.names.length || st.kind || st.place || st.day || st.src));
  F.match = function (st, x) {
    if (!F.on(st)) return true;
    if ((st.place && whereOf(x) !== st.place) || (st.day && x.day !== st.day) || (st.src && x.src !== st.src)) return false;
    if (!st.kind && !st.names.length) return true; if (x.kind === 'video') return false;   // 影片還不會認人
    if (st.kind && kindOf(x) !== st.kind) return false; if (!st.names.length) return true;
    const w = x.who || []; return st.all ? st.names.every((n) => w.includes(n)) : st.names.some((n) => w.includes(n));
  };
  F.label = (st) => (!F.on(st) ? '' : [KIND[st.kind], st.names.join(st.all ? '＋' : '、') + (st.all && st.names.length > 1 ? ' 一起' : ''), st.place, dn(st.day), st.src && st.src + ' 拍的'].filter(Boolean).join('・'));

  /* 每個名字：張數、大頭照 */
  function roster(items, groups) {
    const m = new Map(); items.forEach((x) => (x.who || []).forEach((n) => { if (!m.has(n)) m.set(n, { name: n, n: 0 }); m.get(n).n++; }));
    groups.forEach((g) => { const r = m.get(g.name); if (r && !r.face) r.face = g.faces[0]; });
    return [...m.values()].sort((a, b) => b.n - a.n);
  }

  /* ---------- 勾選要看誰 ---------- */
  F.pick = async function (o) { // o：{ folder, items, st, onApply(st), onChanged() }
    let r = { groups: [], canEdit: false }, sel = { names: [...o.st.names], all: o.st.all, kind: o.st.kind || '', place: o.st.place || '', day: o.st.day || '', src: o.st.src || '' }, wide = false;
    /* 先用手機裡的資料馬上打開，人物名單（大頭照、命名）在背景更新；以前每次都等後端 4～5 秒（使用者 12/27） */
    TH.sheet.open('<div class="title">篩選照片</div><div id="fp"></div>');
    const box = document.getElementById('fp'); let ready = false;
    /* 手機存的照片清單可能還是改名前的（人物名單是新的）：名字對不起來就先更新，不然改過的人會不見 */
    const fresh = async () => {
      const now = new Set(o.items.flatMap((x) => x.who || [])), want = new Set(r.groups.map((g) => g.name).filter((n) => n && n !== '×'));
      if (!o.refresh || !([...want].some((n) => !now.has(n)) || sel.names.some((n) => !want.has(n)))) return;
      await o.refresh(); const all = new Set(o.items.flatMap((x) => x.who || [])); sel.names = sel.names.filter((n) => all.has(n));
    };
    const draw = () => {
      const list = roster(o.items, r.groups), ask = r.groups.filter((g) => !g.name).length, vis = o.items.filter((x) => !x.hide);
      const n = vis.filter((x) => F.match(sel, x)).length, named = list.length > 0;
      const row = (k, name, pic, c) => '<button class="fp-r" role="checkbox" aria-checked="' + sel.names.includes(k) + '" data-k="' + esc(k) + '">' + pic + '<span class="grow">' + esc(name) + '</span><span class="muted small">' + c + ' 張</span><i></i></button>';
      const kinds = '<div class="muted small" style="margin:12px 0 8px">哪一種照片</div><div class="vchips">' + ['', 'group', 'solo', 'view'].map((k) => '<button data-kind="' + k + '" aria-pressed="' + (sel.kind === k) + '">' + (k ? KIND[k] + ' ' + vis.filter((x) => kindOf(x) === k).length : '全部') + '</button>').join('') + '</div>';
      /* 地點、日期、誰拍的：數字跟著其他條件變 */
      const cnt = (k, f) => { const m = new Map(); vis.filter((x) => F.match(Object.assign({}, sel, { [k]: '' }), x)).forEach((x) => { const v = f(x); m.set(v, (m.get(v) || 0) + 1); }); if (sel[k] && !m.has(sel[k])) m.set(sel[k], 0); return [...m]; };
      const chips = (k, t, l, lab) => (l.length < 2 && !sel[k] ? '' : '<div class="muted small" style="margin:18px 0 8px">' + t + '</div><div class="vchips">' + l.map(([v, c]) => '<button data-f="' + k + '" data-v="' + esc(v) + '" aria-pressed="' + (sel[k] === v) + '">' + esc(lab ? lab(v) : v) + ' ' + c + '</button>').join(''));
      const pl = cnt('place', whereOf).sort((a, b) => (a[0] === NO) - (b[0] === NO) || b[1] - a[1]), few = pl.length > 9 && !wide ? pl.slice(0, 8).concat(pl.filter((p, i) => i >= 8 && (p[0] === sel.place || p[0] === NO))) : pl, near = vis.filter((x) => x._loc === 'near').length;
      const where = chips('place', '在哪裡', few) + (pl.length < 2 && !sel.place ? '' : (few.length < pl.length ? '<button data-wide="1">全部 ' + pl.length + ' 個地點</button>' : '') + '</div>' + (near ? '<div class="muted small" style="margin-top:8px">相機沒有定位，其中 ' + near + ' 張是照前後手機照片的位置推估。</div>' : '')) +
        [['day', '哪一天', cnt('day', (x) => x.day || '').sort((a, b) => (a[0] < b[0] ? -1 : 1)), dn], ['src', '誰拍的', cnt('src', (x) => x.src || '').sort((a, b) => b[1] - a[1])]].map((q) => { const h = chips(...q); return h ? h + '</div>' : ''; }).join('');
      const see = vis.filter((x) => x.kind !== 'video'), read = see.filter((x) => x.nf != null).length;
      const more = see.length > read ? '<div class="muted small" style="margin:10px 0 0">家裡 NAS 已經認了 ' + read.toLocaleString() + ' 張，還有 ' + (see.length - read).toLocaleString() + ' 張在排隊。少了誰，可能是還沒認到，或還沒命名。</div>' : '';
      const nameB = (ready || r.groups.length) && ((r.canEdit && r.groups.length) || named) ? '<button class="btn ' + (named && !ask ? 'sec ' : '') + 'block" data-a="name" style="margin-top:12px">' + (!r.canEdit ? '改我的叫法' : ask ? '還有 ' + ask + ' 組臉沒命名，按這裡命名' : '修改命名') + '</button>' : '';
      box.innerHTML = kinds + (sel.kind === 'view' ? '' : '<div class="muted small" style="margin:18px 0 0">照片裡有誰</div>' + (named ? list.map((p) => row(p.name, p.name, face(p.face, 48), p.n)).join('') : '<div class="muted small" style="margin:12px 0">' + (!ready ? '讀取中…' : r.canEdit ? '還沒有人命名。先幫下面的臉取名字，之後大家就能勾選。' : '還沒有人幫照片裡的臉命名。') + '</div>') + more + nameB) +
        (sel.names.length > 1 ? '<div class="pick2 fp-m"><button data-all="0" aria-pressed="' + !sel.all + '">有任何一位就顯示</button><button data-all="1" aria-pressed="' + sel.all + '">要一起入鏡</button></div>' : '') +
        where + ('<div class="fp-b"><button class="btn sec" data-a="clear">看全部</button><button class="btn" data-a="ok"' + (F.on(sel) && !n ? ' disabled' : '') + '>' + (F.on(sel) ? '顯示 ' + n + ' 張' : '顯示全部') + '</button></div>') +
        '<div class="muted small" style="margin-top:12px">背景的路人不算。側臉、背影可能認不出來，會被當成風景。影片還不會認人，選了人或合照、風景時先不顯示。</div>';
    };
    box.onclick = (e) => {
      const k = e.target.closest('[data-k]'), q = e.target.closest('[data-kind]'), m = e.target.closest('[data-all]'), a = e.target.closest('[data-a]'), f = e.target.closest('[data-f]');
      if (e.target.closest('[data-wide]')) { wide = true; return draw(); }
      if (f) { sel[f.dataset.f] = sel[f.dataset.f] === f.dataset.v ? '' : f.dataset.v; return draw(); }
      if (q) { sel.kind = q.dataset.kind; if (sel.kind === 'view') { sel.names = []; sel.all = false; } draw(); }
      else if (k) { const v = k.dataset.k; sel.names = sel.names.includes(v) ? sel.names.filter((n) => n !== v) : [...sel.names, v]; if (sel.names.length < 2) sel.all = false; draw(); }
      else if (m) { sel.all = m.dataset.all === '1'; draw(); }
      else if (a && a.dataset.a === 'name') F.name({ ...o, r });
      else if (a) { TH.sheet.close(); o.onApply(a.dataset.a === 'clear' ? own() : sel); }
    };
    const kept = o.people && (await o.people.get()); if (kept && !kept.groups.some((g) => g.faces[0] && TH.photoStale(g.faces[0].fid))) r = kept;
    draw();
    try { const n = await TH.api('album.people', { folder: o.folder, nas: 1 }); if (JSON.stringify(n) !== JSON.stringify(r)) { r = n; if (o.people) o.people.set(n); } ready = true; } catch (e) { if (kept || roster(o.items, []).length) return; if (box.isConnected) box.innerHTML = '<div class="muted small" style="margin-top:10px">' + esc(e.message) + '</div>'; return; }
    await fresh(); if (box.isConnected) draw();
  };

  /* 可以選的名字：自己取過的叫法＋親友名單 */
  const people = async (r) => { let l = (r.members || []).map((p) => p.name); try { l = l.concat((await TH.people.list()).map((p) => p.data.name)); } catch (e) { /* 沒有親友名單就只列用過的 */ } const self = await TH.people.me().catch(() => null), all = [...new Set([...(r.names || []), ...r.groups.map((g) => g.name), ...l])].filter((n) => n && n !== '×');
    return self && all.includes('我') ? all.filter((n) => n !== self.data.name) : all; };   // 已經認出我了：不要「我」和自己的名字各一個

  /* ---------- 命名：每個人用自己的叫法 ---------- */
  F.name = async function (o) { // o：{ folder, r（album.people 的回應）, onChanged }
    const r = o.r, names = await people(r), own = r.isOwner, mem = r.members || [], mine = own ? await TH.settings.get('personId') : ''; let changed = false, open = null, mode = '';
    TH.sheet.open('<div class="title">這是誰？</div><div class="muted small fn-d" style="margin:4px 0 12px">用你自己的叫法就好，只有你看到這個稱呼。例如你的「媽媽」，太太可以叫「婆婆」。同一個人分成好幾組很正常，選同樣的名字就會合在一起。</div><div id="fn"></div>', null, { onClose() { if (changed) o.onChanged(); } });
    const box = document.getElementById('fn'), gs = [...r.groups].filter((g) => r.canEdit || (g.name && g.name !== '×')).sort((a, b) => (a.name ? 1 : 0) - (b.name ? 1 : 0) || b.n - a.n);
    const chips = (g, other) => '<div class="vchips">' + names.filter((n) => !other || n !== g.name).map((n) => '<button data-n="' + esc(n) + '" aria-pressed="' + (g.name === n) + '">' + esc(n) + '</button>').join('') + '<button data-new="1">＋ 其他名字</button><button data-n="×" aria-pressed="' + (g.name === '×') + '">不用顯示</button></div>';
    const link = (g) => (own && g.name && g.name !== '×' ? '<label class="fn-l"><span>他用 App 的帳號</span><select data-link><option value="">沒有用 App</option>' + mem.map((p) => '<option value="' + esc(p.id) + '"' + (g.person === p.id ? ' selected' : '') + '>' + esc(p.name) + (p.owner || p.id === mine ? '（你）' : '') + '</option>').join('') + '</select></label>' : '');
    const body = (g) => {
      if (!g.name) return chips(g);
      if (g.name === '×') return open === g.id ? chips(g) : '<button class="fn-n" data-open="1"><b>不用顯示</b><span>改</span></button>';
      if (open !== g.id) return '<button class="fn-n" data-open="1"><b>' + esc(g.name) + '</b><span>改</span></button>' + link(g);
      if (mode === 'other') return '<div class="muted small" style="margin-bottom:8px">其實是誰？</div>' + chips(g, true);
      return '<form class="fn-f" data-call="1"><input type="text" maxlength="20" value="' + esc(g.name) + '" aria-label="我怎麼叫他" required><button class="btn small">好</button></form><div class="muted small" style="margin:6px 0 10px">只改你看到的稱呼，其他人看到的不變。</div>' + (r.canEdit ? '<button class="btn sec small" data-other="1">認錯人了，不是「' + esc(g.name) + '」</button>' : '');
    };
    const one = (g) => '<div class="fn-g" data-g="' + esc(g.id) + '"><div class="fn-t">' + g.faces.slice(0, 4).map((f) => face(f, 64)).join('') + '<span class="muted small">' + g.n + ' 張</span></div>' + body(g) + '</div>';
    const draw = () => { box.innerHTML = gs.map(one).join('') || '<div class="muted small">還沒有人幫照片裡的臉命名。</div>'; };
    const at = (e) => { const c = e.target.closest('.fn-g'); return c && [gs.find((x) => x.id === c.dataset.g), c]; };
    box.onclick = (e) => {
      const q = at(e), b = e.target.closest('button'); if (!q || !b) return; const [g, c] = q;
      if (b.dataset.open) { open = g.id; mode = ''; return draw(); }
      if (b.dataset.other) { mode = 'other'; return draw(); }
      if (b.dataset.new) { c.querySelector('.vchips').outerHTML = '<form class="fn-f"><input type="text" maxlength="20" placeholder="你怎麼叫他，例如：媽媽" aria-label="名字" required><button class="btn small">好</button></form>'; c.querySelector('input').focus(); return; }
      if (b.dataset.n) save(g, g.name === b.dataset.n ? '' : b.dataset.n);
    };
    box.onsubmit = (e) => { e.preventDefault(); const q = at(e), v = e.target.querySelector('input').value.trim(); if (!v) return; if (e.target.dataset.call) call(q[0], v); else save(q[0], v); };
    box.onchange = async (e) => {
      if (e.target.dataset.link === undefined) return; const g = at(e)[0], v = e.target.value;
      try { await TH.api('album.facePerson', { nas: 1, gid: g.id, person: v, self: v && v === mine ? 1 : 0 }); await reload(); changed = true; TH.toast(v ? '連好了，照片裡有他的相簿他就看得到' : '已取消'); } catch (err) { TH.toast(err.message); draw(); }
    };
    async function reload() { const n = await TH.api('album.people', { folder: o.folder, nas: 1 }); n.groups.forEach((x) => { const g = gs.find((y) => y.id === x.id); if (g) { g.name = x.name; g.person = x.person; } }); (n.names || []).forEach((x) => { if (!names.includes(x)) names.push(x); }); if (box.isConnected) draw(); }
    async function call(g, v) { try { await TH.api('album.faceCall', { nas: 1, folder: o.folder, gid: g.id, name: v }); open = null; changed = true; await reload(); } catch (e) { TH.toast(e.message); } }
    async function save(g, v) {
      const old = g.name, other = mode === 'other' ? 1 : undefined, m = own && mem.find((p) => p.name === v); g.name = v; if (v && v !== '×' && !names.includes(v)) names.push(v); open = null; mode = ''; draw();
      try { await TH.api('album.faceName', { nas: 1, folder: o.folder, gid: g.id, name: v, other, person: m ? m.id : undefined, self: m && m.id === mine ? 1 : undefined }); changed = true; await reload(); } catch (e) { g.name = old; TH.toast(e.message); if (box.isConnected) draw(); }
    }
    draw();
  };

  /* ---------- 誰看得到這本相簿（只有管理員） ---------- */
  F.access = async function (folder, name) {
    TH.sheet.open('<div class="title">誰看得到這本相簿</div><div class="muted small fn-d" style="margin:4px 0 8px">' + esc(name) + '。照片裡有他，他就看得到；沒入鏡的人（例如都在拍照）可以手動開放。你自己一定看得到。</div><div id="fa" class="muted small">讀取中…</div>');
    const box = document.getElementById('fa');
    const load = async (set) => {
      let r; try { r = await TH.api('album.access', { nas: 1, folder, set }); } catch (e) { if (box.isConnected && !set) box.textContent = e.message; else TH.toast(e.message); return; }
      if (!box.isConnected) return; box.className = '';
      box.innerHTML = (r.on ? '' : '<div class="fa-n">還沒開始限制：現在有加入的人都看得到所有相簿。到「篩選 › 命名」幫臉取名字，並選好「他用 App 的帳號」，就會開始只給照片裡有的人看。</div>') + r.list.map((p) => '<div class="fa-r"><div class="grow"><b>' + esc(p.name || '沒有名字') + '</b><span class="' + (p.see ? 'yes' : '') + '">' + (p.see ? '看得到' : '看不到') + (p.n ? '・有他的照片 ' + p.n + ' 張' : r.on && !p.linked ? '・還沒連到臉' : r.on ? '・這本沒有他' : '') + '</span></div><select data-p="' + esc(p.person) + '" aria-label="' + esc(p.name) + '">' + [['', '自動'], ['on', '開放'], ['off', '不給看']].map(([v, t]) => '<option value="' + v + '"' + (p.set === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></div>').join('') + (r.list.length ? '' : '<div class="muted small">還沒有人加入。</div>');
    };
    box.onchange = (e) => { if (e.target.dataset.p) load({ person: e.target.dataset.p, v: e.target.value }); };
    load();
  };

  /* ---------- 改一張照片的名單 ---------- */
  F.fix = async function (folder, x, done) {
    let r; try { r = await TH.api('album.people', { folder, nas: 1 }); } catch (e) { return TH.toast(e.message); }
    if (!r.canEdit) return;
    const names = await people(r); (x.who || []).forEach((n) => { if (!names.includes(n)) names.push(n); }); let sel = [...(x.who || [])];
    const card = TH.sheet.open('<div class="title">這張照片裡有誰</div><div class="muted small fn-d" style="margin:4px 0 12px">只改這一張，其他照片不受影響。</div><div class="vchips" id="fx"></div><div class="fp-b"><button class="btn sec" id="fx_a">改回自動</button><button class="btn" id="fx_ok">儲存</button></div>');
    const box = document.getElementById('fx'), draw = () => { box.innerHTML = names.map((n) => '<button data-n="' + esc(n) + '" aria-pressed="' + sel.includes(n) + '">' + esc(n) + '</button>').join(''); }; draw();
    box.onclick = (e) => { const b = e.target.closest('[data-n]'); if (!b) return; const n = b.dataset.n; sel = sel.includes(n) ? sel.filter((q) => q !== n) : [...sel, n]; draw(); };
    const go = async (v) => { try { const q = await TH.api('album.faceFix', { nas: 1, folder, id: x.id, names: v }); x.who = q.who; x.ask = q.ask; TH.sheet.close(); done(); } catch (e) { TH.toast(e.message); } };
    document.getElementById('fx_ok').onclick = () => go(sel); document.getElementById('fx_a').onclick = () => go(null);
  };
})();
