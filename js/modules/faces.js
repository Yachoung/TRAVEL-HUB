/* 相簿的「人物」：勾選要看誰、幫臉命名、改一張照片的名單。
 * 誰是誰由大家在這裡命名（存在後端），NAS 只負責把相似的臉分成一組。同樣的名字＝同一個人。
 */
(function () {
  'use strict';
  const esc = (s) => TH.esc(s), F = (TH.faces = {});
  const url = (fid, w) => 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(fid) + '=w' + w;

  /* 大頭照：從展示版裁出來（不另外存臉的照片） */
  function face(f, px) {
    if (!f) return '<span class="fc fc0" style="--p:' + px + 'px">' + TH.icon('user', Math.round(px / 2)) + '</span>';
    const W = f.w || 4, H = f.h || 3, b = f.box, s = Math.min(1.55 * Math.max(b[2] * W, b[3] * H), W, H), k = px / s;
    const l = Math.max(0, Math.min(W - s, (b[0] + b[2] / 2) * W - s / 2)), t = Math.max(0, Math.min(H - s, (b[1] + b[3] / 2) * H - s / 2));
    const need = W * k * 2; // 手機螢幕兩倍解析度
    return '<span class="fc" style="--p:' + px + 'px"><img alt="" loading="lazy" src="' + url(f.fid, need > 1400 ? 2000 : need > 700 ? 1200 : 700) + '" style="width:' + (W * k).toFixed(1) + 'px;left:' + (-l * k).toFixed(1) + 'px;top:' + (-t * k).toFixed(1) + 'px"></span>';
  }

  F.has = (items) => items.some((x) => x.nf != null);
  /* 照片裡有幾個主要的人（nm：背景路人不算；舊清單沒有就用全部的臉） */
  const KIND = { group: '合照', solo: '一個人', view: '風景' };
  const kindOf = (x) => (x.kind === 'video' || x.nf == null ? '' : x.nf === 0 ? 'view' : (x.nm == null ? x.nf : x.nm) > 1 ? 'group' : 'solo');
  /* st：{ names:[], all:false }。影片還不會認人，選了人就先不顯示影片 */
  F.on = (st) => !!(st && (st.names.length || st.kind));
  F.match = function (st, x) {
    if (!F.on(st)) return true; if (x.kind === 'video') return false;
    if (st.kind && kindOf(x) !== st.kind) return false; if (!st.names.length) return true;
    const w = x.who || []; return st.all ? st.names.every((n) => w.includes(n)) : st.names.some((n) => w.includes(n));
  };
  F.label = (st) => (!F.on(st) ? '' : [KIND[st.kind], st.names.join(st.all ? '＋' : '、') + (st.all && st.names.length > 1 ? ' 一起' : '')].filter(Boolean).join('・'));

  /* 每個名字：張數、大頭照 */
  function roster(items, groups) {
    const m = new Map(); items.forEach((x) => (x.who || []).forEach((n) => { if (!m.has(n)) m.set(n, { name: n, n: 0 }); m.get(n).n++; }));
    groups.forEach((g) => { const r = m.get(g.name); if (r && !r.face) r.face = g.faces[0]; });
    return [...m.values()].sort((a, b) => b.n - a.n);
  }

  /* ---------- 勾選要看誰 ---------- */
  F.pick = async function (o) { // o：{ folder, items, st, onApply(st), onChanged() }
    let r = { groups: [], canEdit: false }, sel = { names: [...o.st.names], all: o.st.all, kind: o.st.kind || '' };
    TH.sheet.open('<div class="title">篩選照片</div><div id="fp" class="muted small" style="margin-top:10px">讀取中…</div>');
    const box = document.getElementById('fp');
    try { r = await TH.api('album.people', { folder: o.folder }); } catch (e) { if (box.isConnected) box.textContent = e.message; return; }
    if (!box.isConnected) return; box.className = '';
    const draw = () => {
      const list = roster(o.items, r.groups), ask = r.groups.filter((g) => !g.name).length, vis = o.items.filter((x) => !x.hide);
      const n = vis.filter((x) => F.match(sel, x)).length, named = list.length > 0;
      const row = (k, name, pic, c) => '<button class="fp-r" role="checkbox" aria-checked="' + sel.names.includes(k) + '" data-k="' + esc(k) + '">' + pic + '<span class="grow">' + esc(name) + '</span><span class="muted small">' + c + ' 張</span><i></i></button>';
      const kinds = '<div class="muted small" style="margin:12px 0 8px">哪一種照片</div><div class="vchips">' + ['', 'group', 'solo', 'view'].map((k) => '<button data-kind="' + k + '" aria-pressed="' + (sel.kind === k) + '">' + (k ? KIND[k] + ' ' + vis.filter((x) => kindOf(x) === k).length : '全部') + '</button>').join('') + '</div>';
      box.innerHTML = kinds + (sel.kind === 'view' ? '' : '<div class="muted small" style="margin:18px 0 0">照片裡有誰</div>' + (named ? list.map((p) => row(p.name, p.name, face(p.face, 48), p.n)).join('') : '<div class="muted small" style="margin:12px 0">' + (r.canEdit ? '還沒有人命名。先幫下面的臉取名字，之後大家就能勾選。' : '還沒有人幫照片裡的臉命名。') + '</div>')) +
        (sel.names.length > 1 ? '<div class="pick2 fp-m"><button data-all="0" aria-pressed="' + !sel.all + '">有任何一位就顯示</button><button data-all="1" aria-pressed="' + sel.all + '">要一起入鏡</button></div>' : '') +
        ('<div class="fp-b"><button class="btn sec" data-a="clear">看全部</button><button class="btn" data-a="ok"' + (F.on(sel) && !n ? ' disabled' : '') + '>' + (F.on(sel) ? '顯示 ' + n + ' 張' : '顯示全部') + '</button></div>') +
        (r.canEdit && r.groups.length ? '<button class="btn ' + (named ? 'sec ' : '') + 'block" data-a="name" style="margin-top:12px">' + (ask ? '還有 ' + ask + ' 組臉沒命名' : '修改命名') + '</button>' : '') +
        '<div class="muted small" style="margin-top:12px">背景的路人不算。側臉、背影可能認不出來，會被當成風景。影片還不會認人，篩選時先不顯示。</div>';
    };
    box.onclick = (e) => {
      const k = e.target.closest('[data-k]'), q = e.target.closest('[data-kind]'), m = e.target.closest('[data-all]'), a = e.target.closest('[data-a]');
      if (q) { sel.kind = q.dataset.kind; if (sel.kind === 'view') { sel.names = []; sel.all = false; } draw(); }
      else if (k) { const v = k.dataset.k; sel.names = sel.names.includes(v) ? sel.names.filter((n) => n !== v) : [...sel.names, v]; if (sel.names.length < 2) sel.all = false; draw(); }
      else if (m) { sel.all = m.dataset.all === '1'; draw(); }
      else if (a && a.dataset.a === 'name') F.name({ ...o, groups: r.groups });
      else if (a) { TH.sheet.close(); o.onApply(a.dataset.a === 'clear' ? { names: [], all: false, kind: '' } : sel); }
    };
    draw();
  };

  const people = async (groups) => { let l = []; try { l = (await TH.people.list()).map((p) => p.data.name); } catch (e) { /* 沒有親友名單就只列用過的 */ } return [...new Set([...groups.map((g) => g.name).filter((n) => n && n !== '×'), ...l])].filter(Boolean); };

  /* ---------- 命名 ---------- */
  F.name = async function (o) {
    const names = await people(o.groups); let changed = false, open = null;
    const card = TH.sheet.open('<div class="title">這是誰？</div><div class="muted small fn-d" style="margin:4px 0 12px">同一個人分成好幾組很正常，選同樣的名字就會合在一起。改了，這趟和其他趟都會一起更新。</div><div id="fn"></div>', null, { onClose() { if (changed) o.onChanged(); } });
    const box = document.getElementById('fn'), gs = [...o.groups].sort((a, b) => (a.name ? 1 : 0) - (b.name ? 1 : 0) || b.n - a.n);
    const one = (g) => '<div class="fn-g" data-g="' + esc(g.id) + '"><div class="fn-t">' + g.faces.slice(0, 4).map((f) => face(f, 64)).join('') + '<span class="muted small">' + g.n + ' 張</span></div>' +
      (open === g.id || !g.name ? '<div class="vchips">' + names.map((n) => '<button data-n="' + esc(n) + '" aria-pressed="' + (g.name === n) + '">' + esc(n) + '</button>').join('') + '<button data-new="1">＋ 其他名字</button><button data-n="×" aria-pressed="' + (g.name === '×') + '">不用顯示</button></div>'
        : '<button class="fn-n" data-open="1"><b>' + esc(g.name === '×' ? '不用顯示' : g.name) + '</b><span>改</span></button>') + '</div>';
    const draw = () => { box.innerHTML = gs.map(one).join(''); };
    box.onclick = async (e) => {
      const c = e.target.closest('.fn-g'), b = e.target.closest('button'); if (!c || !b) return; const g = gs.find((x) => x.id === c.dataset.g);
      if (b.dataset.open) { open = g.id; return draw(); }
      if (b.dataset.new) { c.querySelector('.vchips').outerHTML = '<form class="fn-f"><input type="text" maxlength="20" placeholder="名字，例如：媽媽" aria-label="名字" required><button class="btn small">好</button></form>'; const f = c.querySelector('form'); f.onsubmit = (ev) => { ev.preventDefault(); const v = f.querySelector('input').value.trim(); if (v) save(g, v); }; f.querySelector('input').focus(); return; }
      if (b.dataset.n) save(g, g.name === b.dataset.n ? '' : b.dataset.n);
    };
    async function save(g, v) {
      const old = g.name; g.name = v; if (v && v !== '×' && !names.includes(v)) names.push(v); open = null; draw();
      try { const r = await TH.api('album.faceName', { folder: o.folder, gid: g.id, name: v }); g.name = r.name; changed = true; } catch (e) { g.name = old; TH.toast(e.message); }
      if (box.isConnected) draw();
    }
    draw();
  };

  /* ---------- 改一張照片的名單 ---------- */
  F.fix = async function (folder, x, done) {
    let r; try { r = await TH.api('album.people', { folder }); } catch (e) { return TH.toast(e.message); }
    if (!r.canEdit) return;
    const names = await people(r.groups); (x.who || []).forEach((n) => { if (!names.includes(n)) names.push(n); }); let sel = [...(x.who || [])];
    const card = TH.sheet.open('<div class="title">這張照片裡有誰</div><div class="muted small fn-d" style="margin:4px 0 12px">只改這一張，其他照片不受影響。</div><div class="vchips" id="fx"></div><div class="fp-b"><button class="btn sec" id="fx_a">改回自動</button><button class="btn" id="fx_ok">儲存</button></div>');
    const box = document.getElementById('fx'), draw = () => { box.innerHTML = names.map((n) => '<button data-n="' + esc(n) + '" aria-pressed="' + sel.includes(n) + '">' + esc(n) + '</button>').join(''); }; draw();
    box.onclick = (e) => { const b = e.target.closest('[data-n]'); if (!b) return; const n = b.dataset.n; sel = sel.includes(n) ? sel.filter((q) => q !== n) : [...sel, n]; draw(); };
    const go = async (v) => { try { const q = await TH.api('album.faceFix', { folder, id: x.id, names: v }); x.who = q.who; x.ask = q.ask; TH.sheet.close(); done(); } catch (e) { TH.toast(e.message); } };
    document.getElementById('fx_ok').onclick = () => go(sel); document.getElementById('fx_a').onclick = () => go(null);
  };
})();
