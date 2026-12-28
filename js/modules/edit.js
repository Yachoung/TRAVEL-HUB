/* 調整一天的行程（使用者 12/25）：拖曳換順序、中間插入、刪除、改停留，邊改邊重算；存好後列出前後差別，可以復原。
 * 算法在 js/lib/edit.js。選景點：待排、收藏、景點庫、Google 搜尋，依「順不順路」排。 */
(function () {
  'use strict';
  const { esc, icon } = TH, D = window.TH_DAY, E = window.TH_EDIT, X = window.TH_TAX, DD = TH.dd, W = (TH.edit = {});
  const hm = (n) => DD.stayTxt(Math.round(n));
  const book = (o) => (id, x) => DD.booked(o, id) || !!x.needBook || !!x.locked;
  /** 換成改過的內容再算一次。list 只有看得到的那條路線 */
  const swap = (o, day, list, start) => { const ids = new Set(list.map((s) => s.id)), p = Object.assign({}, o.d.plan); if (start) p.times = Object.assign({}, p.times, { [day]: Object.assign({}, (p.times || {})[day], { start }) }); return Object.assign({}, o, { d: Object.assign({}, o.d, { plan: p }), stops: o.stops.filter((s) => s.data.day !== day && !ids.has(s.id)).concat(list.map((s, i) => ({ id: s.id, data: Object.assign({}, s.data, { day, order: i + 1 }) }))) }); };
  W.swap = swap;
  /** 一天的數字：交通、費用、全天、結束、玩、步數 */
  W.sum = function (o, day, rtId) {
    const rt = DD.myRoute(o, DD.day(o, day), rtId); let at = DD.ends(o, day).start; const legs = rt.rows.map((r) => { const x = r.s.data, k = D.located(at) && D.located(x) ? TH.plan.km(at, x) * 1.3 : 0; if (D.located(x)) at = x; return r.leg && Object.assign({}, r.leg, { km: r.leg.km || k }); }); if (rt.back) legs.push(rt.back);
    const cur = { 日本: 'JPY', 韓國: 'KRW', 台灣: 'TWD' }[['日本', '韓國', '台灣'].find((c) => String(o.d.country || '').includes(c))], cost = rt.rows.reduce((m, r) => { const pl = r.s.data.pid && o.places.find((p) => p.id === r.s.data.pid), L = r.s.data.costs || (pl && pl.data.costs) || []; return m + L.filter((c) => c.cur === cur && c.per !== 'group').reduce((n, c) => n + (+c.amt || 0), 0); }, 0);
    return { rt, go: legs.reduce((m, l) => m + (l ? l.min : 0), 0), start: rt.start || 0, end: rt.end || 0, steps: rt.steps, see: rt.rows.reduce((m, r) => m + (/sight|shop/.test(TH.look.kind(r.s.data)) ? r.leave - r.arrive : 0), 0), fare: E.fare(o.d.country, legs), cost: cur ? { cur: { JPY: '円', KRW: '韓元', TWD: '元' }[cur], sum: cost } : null };
  };
  const table = (R) => '<div class="vcard rows cmp3">' + R.map((r) => '<div><span class="cap">' + r.name + '</span><span><s>' + r.was + '</s><b>' + r.now + '</b></span><em class="' + (r.good > 0 ? 'ok' : r.good < 0 ? 'no' : '') + '">' + r.diff + '</em></div>').join('') + '</div>';

  /* ---------- 改完之後：下方小條，按了看全部；可以復原 ---------- */
  const snap = (o, days) => ({ plan: o.d.plan || null, stops: o.stops.filter((s) => days.includes(s.data.day)).map((s) => ({ id: s.id, data: s.data })), ids: o.stops.map((s) => s.id) });
  async function undo(id, days, S) {
    for (const s of await TH.docs.list('stop', { trip: id })) if (!S.ids.includes(s.id)) await TH.docs.remove(s.id);
    for (const s of S.stops) { const c = await TH.docs.get(s.id); if (!c || c.deleted || JSON.stringify(c.data) !== JSON.stringify(s.data)) await TH.docs.save('stop', s.data, { id: s.id, trip: id }); }
    const t = await TH.docs.get(id); if (JSON.stringify(t.data.plan || null) !== JSON.stringify(S.plan)) await TH.docs.patch(id, { plan: S.plan });
  }
  let bar = null; const gone = () => { if (bar) bar.remove(); bar = null; }; addEventListener('hashchange', gone);
  /** 在動手改之前呼叫，回傳「改完後呼叫」的函式。任何一種修改都可以用 */
  W.watch = function (o, day, rtId, again) {
    const a = W.sum(o, day, rtId), S = snap(o, [day]);
    return async (title) => {
      const o2 = await DD.load(o.id), L = o2.stops.filter((s) => s.data.day === day), touched = o2.stops.filter((s) => { const w = o.stops.find((q) => q.id === s.id); return w && JSON.stringify(w.data) !== JSON.stringify(s.data) && !S.stops.some((q) => q.id === s.id); }); touched.forEach((s) => S.stops.push({ id: s.id, data: o.stops.find((q) => q.id === s.id).data }));
      gone(); if (!a.rt.rows.length || !L.length) return; const R = E.compare(a, W.sum(o2, day, rtId)), g = (k) => R.find((r) => r.k === k), el = (bar = document.createElement('div')); el.className = 'dfb v2';
      el.innerHTML = '<button class="grow" data-b="all"><b>' + esc(title || '時間重算好了') + '</b><small>交通 ' + g('go').diff + '，' + g('end').now + ' 結束' + (g('end').diff === '不變' ? '' : '（' + g('end').diff + '）') + '</small></button><button class="vbtn soft" data-b="undo">' + icon('undo-2', 18) + '復原</button><button class="icb s" data-b="x" aria-label="關閉">' + icon('x', 18) + '</button>'; document.body.appendChild(el);
      const back = async () => { gone(); TH.sheet.close(); await undo(o.id, [day], S); TH.toast('已經復原'); again(); };
      el.onclick = (e) => { const b = e.target.closest('[data-b]'); if (!b) return; if (b.dataset.b === 'x') return gone(); if (b.dataset.b === 'undo') return back(); const c = TH.sheet.open('<div class="v2"><h1 class="serif">Day ' + day + ' 前後差別</h1>' + table(R) + '<button class="vbtn soft" id="df_u">' + icon('undo-2', 20) + '復原這次修改</button><p class="cap">交通時間和費用是用距離估的，一個人的大眾運輸。日本查得到的實際車資請看導航。</p></div>'); TH.$('#df_u', c).onclick = back; };
    };
  };

  /* ---------- 調整畫面 ---------- */
  W.open = async function (o, day, rtId, again, opt) {
    const a = W.sum(o, day, rtId), was = a.rt.rows.map((r) => ({ id: r.s.id, data: r.s.data })), start0 = a.rt.rows.length ? D.T(a.start) : '', el = document.createElement('div'), pastDay = o.stops.filter((s) => s.data.day === day).sort((p, q) => p.data.order - q.data.order).map((s) => s.id); let cur = was.map((s) => ({ id: s.id, data: Object.assign({}, s.data) })), out = {}, ask = '', V = null, n = 0;
    el.className = 'edp v2'; document.body.appendChild(el); document.body.classList.add('mapon'); const shut = () => { el.remove(); document.body.classList.remove('mapon'); removeEventListener('hashchange', shut); }; addEventListener('hashchange', shut);
    /* 上一步、下一步：只記這次修改，離開就清掉（使用者 12/25） */
    const copy = () => ({ cur: cur.map((s) => Object.assign({}, s, { data: Object.assign({}, s.data) })), out: Object.assign({}, out) }), hist = [copy()]; let at = 0;
    const did = () => { hist.length = at + 1; hist.push(copy()); at++; draw(); }, step = (d) => { if (!hist[at + d]) return; at += d; const h = hist[at]; cur = h.cur.map((s) => Object.assign({}, s, { data: Object.assign({}, s.data) })); out = Object.assign({}, h.out); ask = ''; draw(); };
    const changed = () => cur.length !== was.length || E.firstDiff(was, cur) < was.length;
    const calc = () => { const eta = (l) => DD.myRoute(swap(o, day, l, start0), DD.day(swap(o, day, l, start0), day), rtId).rows.map((r) => r.eta), r = changed() ? E.relay(was, cur, book(o), eta) : { list: cur, dropped: [] }, o2 = swap(o, day, r.list, changed() ? start0 : ''); V = Object.assign(r, { o2, b: W.sum(o2, day, rtId) }); };
    const draw = () => {
      calc(); const ch = changed(), R = E.compare(a, V.b), g = (k) => R.find((r) => r.k === k), cell = (r) => '<div><small>' + r.name.replace(/（.*/, '') + (r.k === 'fare' ? '（估）' : '') + '</small><b>' + r.now.replace(/ /g, '') + '</b><em class="' + (r.good > 0 ? 'ok' : r.good < 0 ? 'no' : '') + '">' + r.diff + '</em></div>', rows = V.b.rt.rows, y = (el.querySelector('.edl') || {}).scrollTop || 0, lim = DD.limitOf(o, V.b.rt);
      const ML = (L) => L.map((r) => ({ id: r.s.id, name: r.s.data.name, at: r.arrive, food: TH.look.kind(r.s.data) === 'food' })), meals = ch ? E.lateMeals(ML(a.rt.rows), ML(rows)) : [], add = (i) => '<button class="ein" data-in="' + i + '">' + icon('plus', 18) + '加在這裡</button>';
      el.innerHTML = '<div class="edh"><button class="vbtn ghost" data-e="no">取消</button><b>調整 Day ' + day + '</b><button class="vbtn main" data-e="ok"' + (ch ? '' : ' disabled') + '>儲存</button></div><div class="ehs"><button data-e="back"' + (at ? '' : ' disabled') + '>' + icon('undo-2', 18) + '上一步</button><span>' + (hist.length > 1 ? '第 ' + at + ' 步，共 ' + (hist.length - 1) + ' 步' : '還沒有修改') + '</span><button data-e="fwd"' + (hist[at + 1] ? '' : ' disabled') + '>下一步' + icon('redo-2', 18) + '</button></div><div class="edl"><p class="cap">按住右邊的 <span class="gi">' + icon('grip-vertical', 16) + '</span> 上下拖，時間會跟著重算。</p>' +
        rows.map((r, i) => { const s = r.s, x = s.data, nw = !was.some((q) => q.id === s.id), l = r.leg; return '<div class="eg" data-leg="' + i + '"><span>' + (l ? esc(l.mode.replace(/（.*/, '')) + ' ' + hm(l.min) : '') + '</span>' + add(i) + '</div><div class="er' + (nw ? ' nw' : '') + (r.late ? ' lt' : '') + '" data-i="' + i + '"><time>' + D.T(r.arrive) + '</time><span class="grow"><b>' + esc(x.name) + '</b><small>' + (book(o)(s.id, x) ? icon('ticket', 14) + '已訂　' : '') + (r.late ? '<i>趕不上，最快 ' + D.T(r.eta) + ' 到</i>' : '停留 <select data-st="' + i + '" aria-label="停留時間">' + (DD.STAYS.some((q) => q[0] === +x.stay) ? DD.STAYS : [[+x.stay || 0, hm(x.stay)]].concat(DD.STAYS)).map((q) => '<option value="' + q[0] + '"' + (q[0] === +x.stay ? ' selected' : '') + '>' + q[1] + '</option>').join('') + '</select>') + '</small></span><button class="icb s" data-rm="' + i + '" aria-label="拿掉 ' + esc(x.name) + '">' + icon('trash-2', 19) + '</button><button class="grip" data-gr="' + i + '" aria-label="拖曳 ' + esc(x.name) + '">' + icon('grip-vertical', 22) + '</button>' + (ask === s.id ? '<div class="eask">' + (nw ? '' : '<button data-q="wait">放回待排</button>') + '<button data-q="del" class="bad">' + (nw ? '拿掉' : '刪除') + '</button><button data-q="no">取消</button></div>' : '') + '</div>'; }).join('') +
        '<div class="eg"><span></span>' + add(rows.length) + '</div>' + (V.dropped.length ? '<div class="note amber sm"><span><b>這幾段的班次要重查</b><br>' + V.dropped.map((q) => esc(q.name) + '：原本 ' + esc(q.note)).join('<br>') + '</span></div>' : '') + (meals.length ? '<div class="note amber sm"><span>' + meals.map(esc).join('<br>') + '。可以往前拖，或縮短前面的停留。</span></div>' : '') + (V.b.steps > lim ? '<div class="note amber sm"><span>約 ' + V.b.steps.toLocaleString() + ' 步，超過上限 ' + lim.toLocaleString() + '</span></div>' : '') +
        Object.values(out).map((q) => '<div class="egone"><span class="grow">' + esc(q.name) + '，' + (q.how === 'wait' ? '放回待排' : '刪除') + '</span><button data-un="' + esc(q.id) + '">放回來</button></div>').join('') + '</div><button class="edf" data-e="cmp" aria-label="看完整的前後差別"><span class="edt">' + (meals.length ? '<i>' + esc(meals[0]) + '</i>' : ch ? '跟原本比' : '現在') + icon('chevron-up', 16) + '</span>' + cell(g('go')) + (g('fare') ? cell(g('fare')) : cell(g('see'))) + cell(g('all')) + cell(g('end')) + '</button>'; el._R = R;
      el.querySelector('.edl').scrollTop = y; bind();
    };
    /** 選好的地點放進第 i 個位置 */
    const put = (i, x) => { cur.splice(i, 0, x.id ? { id: x.id, data: Object.assign({}, x.data, { track: (was[0] && was[0].data.track) || '' }), from: x.from } : { id: 'new' + ++n, data: Object.assign({}, x.data, rtId ? { track: rtId } : {}) }); did(); const r = el.querySelector('[data-i="' + i + '"]'); if (r) r.scrollIntoView({ block: 'center' }); };
    const pick = (i) => { const pt = (k) => { for (let j = k; j >= 0 && j < cur.length; j += k < i ? -1 : 1) if (D.located(cur[j].data)) return cur[j].data; return null; }, en = DD.ends(o, day); W.pick(V.o2, day, { a: pt(i - 1) || (D.located(en.start) ? en.start : null), b: pt(i) || (D.located(en.end) ? en.end : null), an: i ? cur[i - 1].data.name : '出發', bn: i < cur.length ? cur[i].data.name : '結束' }, new Set(cur.map((s) => s.id)), (x) => put(i, x)); };
    const bind = () => {
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return; const v = b.dataset;
        if (v.e === 'no') return !changed() || confirm('不儲存，回到原本的行程？') ? shut() : null; if (v.e === 'ok') { b.disabled = true; return save(); } if (v.e === 'back') return step(-1); if (v.e === 'fwd') return step(1); if (v.e === 'cmp') return cmp();
        if (v.in != null) return pick(+v.in); if (v.rm != null) { ask = cur[+v.rm].id; return draw(); }
        if (v.q) { const i = cur.findIndex((s) => s.id === ask), s = cur[i]; ask = ''; if (v.q !== 'no') { cur.splice(i, 1); if (was.some((q) => q.id === s.id)) out[s.id] = { id: s.id, name: s.data.name, how: v.q, s, i }; return did(); } return draw(); }
        if (v.un) { const q = out[v.un]; delete out[v.un]; cur.splice(Math.min(q.i, cur.length), 0, q.s); did(); }
      };
      el.querySelectorAll('[data-st]').forEach((b) => (b.onchange = () => { Object.assign(cur[+b.dataset.st].data, { stay: +b.value, stayLocked: true }); did(); }));
      el.querySelectorAll('.grip').forEach((b) => { b.onpointerdown = (e) => drag(e, +b.dataset.gr); b.onkeydown = (e) => { const i = +b.dataset.gr, j = i + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0); if (j === i || j < 0 || j >= cur.length) return; e.preventDefault(); cur.splice(j, 0, cur.splice(i, 1)[0]); did(); el.querySelector('[data-gr="' + j + '"]').focus(); }; });
    };
    /** 拖曳：拖的時候先把中間的交通收起來，其他站讓出位置；靠近上下邊會自動捲 */
    function drag(e, i) {
      e.preventDefault(); const box = el.querySelector('.edl'), rows = [...box.querySelectorAll('.er')], me = rows[i], y0 = e.clientY, t0 = me.getBoundingClientRect().top; box.classList.add('dg'); box.scrollTop += me.getBoundingClientRect().top - t0;
      const gap = t0 - me.getBoundingClientRect().top; if (gap > 1) box.style.paddingTop = gap + 'px'; /* 清單太短捲不動時，用留白讓卡片留在手指下 */
      const h = me.offsetHeight + 8, mid = rows.map((r) => r.offsetTop + r.offsetHeight / 2), s0 = box.scrollTop, base = me.getBoundingClientRect().top - t0; let to = i, last = e.clientY, alive = true; me.classList.add('up'); if (navigator.vibrate) navigator.vibrate(8);
      const move = () => { const dy = last - y0 - base + box.scrollTop - s0, c = mid[i] + dy; me.style.transform = 'translateY(' + dy + 'px)'; to = i; rows.forEach((r, k) => { if (k === i) return; const down = k > i && c > mid[k] - h / 2, up = k < i && c < mid[k] + h / 2; r.style.transform = down ? 'translateY(' + -h + 'px)' : up ? 'translateY(' + h + 'px)' : ''; if (down) to = Math.max(to, k); if (up) to = Math.min(to, k); }); };
      const roll = () => { if (!alive) return; const b = box.getBoundingClientRect(), v = last < b.top + 60 ? -8 : last > b.bottom - 60 ? 8 : 0; if (v) { box.scrollTop += v; move(); } requestAnimationFrame(roll); };
      const mv = (q) => { if (q.pointerId !== e.pointerId) return; q.preventDefault(); last = q.clientY; move(); }, end = (q) => { if (q.pointerId !== e.pointerId) return; alive = false; removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); box.classList.remove('dg'); box.style.paddingTop = ''; if (q.type === 'pointerup' && to !== i) { cur.splice(to, 0, cur.splice(i, 1)[0]); did(); } else draw(); };
      addEventListener('pointermove', mv, { passive: false }); addEventListener('pointerup', end); addEventListener('pointercancel', end); requestAnimationFrame(roll);
    }
    /** 完整比較：採用新的，或全部退回原本 */
    function cmp() {
      const ch = changed(), names = (L) => L.map((s) => s.data.name).join(' → '), c = TH.sheet.open('<div class="v2"><h1 class="serif">原本和現在</h1>' + table(el._R) + (ch ? '<div class="vcard pad cmo"><span class="cap">原本</span><p>' + esc(names(was)) + '</p><span class="cap">現在</span><p>' + esc(names(cur)) + '</p></div><button class="vbtn main" id="cm_ok">採用新的</button><button class="vbtn soft" id="cm_no">退回原本</button>' : '') + '<p class="cap">交通時間和費用是用距離估的，一個人的大眾運輸。</p></div>'), ok = TH.$('#cm_ok', c), no = TH.$('#cm_no', c);
      if (ok) ok.onclick = () => { TH.sheet.close(); save(); }; if (no) no.onclick = () => { TH.sheet.close(); cur = was.map((s) => ({ id: s.id, data: Object.assign({}, s.data) })); out = {}; did(); TH.toast('退回原本了，按「上一步」可以再拿回來'); };
    }
    async function save() {
      const done = W.watch(o, day, rtId, again), real = {}; calc();
      try {
        for (const s of V.list) { const c = cur.find((q) => q.id === s.id); if (/^new/.test(s.id)) { real[s.id] = (await TH.docs.save('stop', Object.assign({}, s.data, { day, order: 0 }), { trip: o.id })).id; } else { const w = o.stops.find((q) => q.id === s.id), p = TH.docs.diff(w.data, Object.assign({}, s.data, { day })); if (c && c.from === 'wait') p.day = day; ['move'].forEach((k) => { if (w.data[k] && !s.data[k]) p[k] = null; }); delete p.order; if (Object.keys(p).length) await TH.docs.patch(s.id, p); } }
        for (const q of Object.values(out)) { const r = a.rt.rows.find((w) => w.s.id === q.id), meal = r ? TH.auto.mealOf(r.s.data, r.arrive) : ''; if (q.how === 'wait') await TH.docs.patch(q.id, { day: 0, order: 0, track: '', arrive: '' }); else await TH.docs.remove(q.id); await TH.auto.skipMeal(o, day, meal); }
        const ids = E.weave(pastDay, was.map((s) => s.id), V.list.map((s) => real[s.id] || s.id)).filter((id) => !out[id]); for (let i = 0; i < ids.length; i++) { const s = await TH.docs.get(ids[i]); if (s && !s.deleted && s.data.order !== i + 1) await TH.docs.patch(ids[i], { order: i + 1 }); }
        if (start0) { const t = await TH.docs.get(o.id), p = JSON.parse(JSON.stringify(t.data.plan || {})); p.times = p.times || {}; if ((p.times[day] || {}).start !== start0) { p.times[day] = Object.assign({}, p.times[day], { start: start0 }); await TH.docs.patch(o.id, { plan: p }); } }
        shut(); await again(); done('Day ' + day + ' 改好了');
      } catch (e) { console.error(e); TH.toast('儲存失敗：' + e.message, 4000); draw(); }
    }
    draw(); if (opt && opt.insert != null) pick(opt.insert);
  };

  /* ---------- 選景點 ---------- */
  const P = { tab: '', f: null, q: '', keep: true };
  /** gap：{a, b, an, bn}＝要插在哪兩站中間；has：已經在這天的 */
  W.pick = async function (o, day, gap, has, done, stay) {
    const Q = TH.explore, names = new Set(o.stops.filter((s) => s.data.day).map((s) => s.data.name)); P.f = P.f || Q.F0(); P.q = ''; let lib = null, eats = null, found = null, busy = '';
    const wait = o.stops.filter((s) => (!s.data.day || s.data.day > o.n) && !has.has(s.id)), leg = (p, q) => (p && q ? TH.plan.leg(p, q).min : 0), base = leg(gap.a, gap.b);
    /** 插進來會多花幾分鐘在路上 */
    const extra = (x) => (D.located(x) && (gap.a || gap.b) ? Math.max(0, leg(gap.a, x) + leg(x, gap.b) - (gap.a && gap.b ? base : 0)) : null), near = (x) => { const k = [gap.a, gap.b].filter(Boolean).map((p) => TH.plan.km(p, x)); return k.length ? Math.min(...k) : Infinity; };
    if (!stay) P.tab = gap.a || gap.b ? 'near' : 'fav'; if (P.tab === 'wait' && !wait.length) P.tab = 'fav';
    const from = (t) => (t === 'wait' ? wait.map((s) => ({ d: s.data, id: s.id })) : t === 'fav' ? o.places.filter((p) => !names.has(p.data.name)).map((p) => ({ d: p.data, pid: p.id })) : t === 'lib' ? (lib || []).filter((p) => p.status !== '不去' && !names.has(p.name)).map((p) => ({ d: Object.assign({}, p, { lat: +p.lat, lng: +p.lng }), lib: 1 })) : t === 'eat' ? (eats || []).map((p) => ({ d: p, eat: 1 })) : []);
    /** 附近（使用者 12/25 20:36）：待排、收藏、景點庫合在一起，照「插在這兩站中間要多繞多久」排；同名只留一個 */
    const src = () => { if (P.tab !== 'near') return from(P.tab); const seen = new Set(); return [['wait', '待排'], ['fav', '收藏'], ['lib', '景點庫']].flatMap(([t, n], r) => from(t).map((q) => Object.assign(q, { from: n, r }))).filter((q) => D.located(q.d) && !seen.has(q.d.name) && seen.add(q.d.name)); };
    const far = (p, x) => { const k = TH.plan.km(p, x); return k < 1 ? Math.max(50, Math.round(k * 20) * 50) + ' 公尺' : k.toFixed(1) + ' 公里'; }, band = (e) => (e <= 15 ? 0 : e <= 40 ? 1 : 2), BAND = [['順路', '多 15 分以內'], ['要繞一點', '多 16～40 分'], ['比較遠', '多 40 分以上']];
    const card = TH.sheet.open('<div class="v2" id="pk"></div>'), box = TH.$('#pk', card), alive = () => box.isConnected;
    const head = () => '<h1 class="serif">加行程</h1><p class="cap">放在「' + esc(gap.an) + '」和「' + esc(gap.bn) + '」中間</p><div class="vchips">' + [['near', '附近'], ['wait', '待排 ' + wait.length], ['fav', '收藏'], ['lib', '景點庫'], ['eat', '順路餐廳'], ['g', 'Google 搜尋']].filter((t) => (t[0] !== 'wait' || wait.length) && (!/^(near|eat)$/.test(t[0]) || gap.a || gap.b)).map((t) => '<button data-t="' + t[0] + '" aria-pressed="' + (P.tab === t[0]) + '">' + t[1] + '</button>').join('') + '</div>';
    const row = (q, i) => { const k = Q.facts(q.d), e = extra(q.d); return '<button class="tk" data-p="' + i + '"><span class="grow"><b>' + esc(q.d.name) + '</b><small>' + esc([k.cat, k.min ? '建議 ' + hm(k.min) : '', q.eat ? '★ ' + (q.d.rating || '沒有評分') + '（' + Number(q.d.count || 0).toLocaleString() + '）' : q.d.adm || q.d.city || q.d.area].filter(Boolean).join('，')) + '</small><small class="' + (e != null && e <= 15 ? 'ok' : '') + '">' + (e == null ? '還沒定位' : e <= 5 ? '幾乎不用繞' : '路上多 ' + hm(e)) + (q.from ? '，' + q.from : '') + '</small>' + (P.tab === 'near' || q.eat ? '<small>' + esc([gap.a && '離' + gap.an + ' ' + far(gap.a, q.d), gap.b && '離' + gap.bn + ' ' + far(gap.b, q.d)].filter(Boolean).join('，')) + '</small>' : '') + '</span>' + icon('plus', 20) + '</button>'; };
    const list = () => { const L = src().filter((q) => Q.pass(Object.assign({}, P.f, { q: P.q }), q.d, Q.facts(q.d))).map((q) => Object.assign(q, { e: extra(q.d), k: D.located(q.d) ? near(q.d) : 1e9 })).filter((q) => (P.tab === 'near' ? q.k <= 30 && q.e <= 90 : P.tab !== 'lib' || q.k <= 40)).sort((p, q) => (P.tab === 'eat' ? band(p.e) - band(q.e) || score(q.d) - score(p.d) : P.tab === 'near' ? band(p.e) - band(q.e) || Math.floor(p.e / 5) - Math.floor(q.e / 5) || p.r - q.r || (+q.d.pop || 0) - (+p.d.pop || 0) : 0) || (p.e == null) - (q.e == null) || p.e - q.e || p.k - q.k); return L.slice(0, 40); };
    const score = (p) => (p.rating || 0) * Math.log(1 + (p.count || 0)); let shown = [];
    const fill = () => { const w = TH.$('#pk_l', box); if (!w) return; shown = list(); w.innerHTML = shown.length ? (P.tab === 'near' || P.tab === 'eat' ? BAND.map((n, b) => { const L = shown.map((q, i) => [q, i]).filter(([q]) => band(q.e) === b); return L.length ? '<h2 class="sec">' + n[0] + '<small>' + n[1] + '</small></h2><div class="vcard rows">' + L.map(([q, i]) => row(q, i)).join('') + '</div>' : ''; }).join('') : '<div class="vcard rows">' + shown.map(row).join('') + '</div>') + (busy ? '<p class="cap mid">' + esc(busy) + '</p>' : '') : '<div class="vcard pad mid"><p class="cap">' + (busy || (P.tab === 'near' ? '附近沒有還沒排的地點' : P.tab === 'eat' ? '兩站附近 800 公尺內沒有找到餐廳' : P.tab === 'fav' ? '收藏裡沒有符合的' : '沒有符合的')) + '</p></div><button class="vbtn soft" data-t="g">' + icon('search', 20) + '改用 Google 搜尋</button>'; };
    const draw = () => {
      if (P.tab === 'g') {
        box.innerHTML = head() + '<form class="xbar" id="pk_f"><input type="search" id="pk_q" placeholder="店名或景點" enterkeyhint="search" value="' + esc(P.q) + '"><button class="vbtn main">搜尋</button></form><label class="cap"><input type="checkbox" id="pk_k"' + (P.keep ? ' checked' : '') + '> 順便存到收藏</label><div id="pk_g">' + (busy ? '<p class="cap">' + esc(busy) + '</p>' : found ? (found.length ? '<div class="vcard rows">' + found.map((g, i) => { const e = extra(g); return '<button class="tk" data-g="' + i + '"><span class="grow"><b>' + esc(g.gname) + '</b><small>' + esc([g.gtype, g.addr].filter(Boolean).join('，')) + '</small><small>' + (/CLOSED/.test(g.status || '') ? '<i>已歇業或暫停</i>　' : '') + (e == null ? '' : e <= 5 ? '順路' : '路上多 ' + hm(e)) + '</small></span>' + icon('plus', 20) + '</button>'; }).join('') + '</div>' : '<p class="cap">Google 上找不到，換個寫法，或加上城市名。</p>') : '') + '</div><a class="vbtn ghost" target="_blank" rel="noopener" id="pk_m" href="https://www.google.com/maps/search/' + encodeURIComponent(P.q || o.d.city || '') + (gap.a ? '/@' + gap.a.lat + ',' + gap.a.lng + ',15z' : '') + '">' + icon('map-pinned', 20) + '到 Google 地圖慢慢找</a><p class="cap mid">在 Google 地圖找到後，按「分享」選捷徑「存到口袋名單」，回來就會在「收藏」裡。</p>';
        TH.$('#pk_f', box).onsubmit = async (e) => { e.preventDefault(); P.q = TH.$('#pk_q', box).value.trim(); P.keep = TH.$('#pk_k', box).checked; if (!P.q) return; busy = '搜尋中…'; draw(); try { found = (await TH.api('places.search', { q: P.q, city: String(o.d.city || '').split(/[、,]/)[0] })).cands; busy = ''; } catch (x) { found = null; busy = '搜尋失敗：' + x.message; } if (alive()) draw(); busy = ''; };
        TH.$('#pk_k', box).onchange = (e) => (P.keep = e.target.checked);
      } else {
        const c = Q.count(P.f); box.innerHTML = head() + '<div class="xbar"><input type="search" id="pk_q" placeholder="搜尋名稱、地區" value="' + esc(P.q) + '"><button class="vbtn soft" id="pk_fl">' + icon('sliders-horizontal', 20) + '篩選' + (c ? '<b>' + c + '</b>' : '') + '</button></div><div id="pk_l"></div><p class="cap">' + (P.tab === 'eat' ? '來自 Google 地圖。越順路、評價越好的排越前面，那天有沒有開要再確認。' : '越順路的排越前面。') + '</p>'; fill();
        const q = TH.$('#pk_q', box); q.oninput = () => { P.q = q.value.trim(); fill(); }; TH.$('#pk_fl', box).onclick = () => { const it = src().map((w) => w.d); let once = false; Q.filterSheet(P.f, it, /^(near|lib)$/.test(P.tab), () => { if (once) return; once = true; const t = P.q; W.pick(o, day, gap, has, done, true).then(() => (P.q = t)); }); };
      }
    };
    box.onclick = async (e) => {
      const b = e.target.closest('[data-t],[data-p],[data-g]'); if (!b) return; const v = b.dataset;
      if (v.t) { P.tab = v.t; draw(); return more(); }
      if (v.p) { const q = shown[+v.p], x = q.d, k = Q.facts(x); TH.sheet.close(); if (q.id) return done({ id: q.id, data: x, from: 'wait' }); return done({ data: { name: x.name, ja: x.ja || '', cat: x.type || x.cat || '景點', stay: k.min || 60, lat: x.lat == null ? null : +x.lat, lng: +x.lng, area: x.city || x.area || '', gid: x.gid || '', wd: x.wd || (q.lib ? x.id : null), pid: q.pid || '', geoLevel: q.lib ? '精準' : x.geoLevel || (x.lat == null ? '未定位' : ''), geoWhy: x.geoWhy || '' } }); }
      const g = found[+v.g], ty = g.kind || '景點', c = X.catOf(ty, g.gname); let pid = '';
      if (P.keep) { const same = o.places.find((p) => p.data.gid === g.gid); pid = same ? same.id : (await TH.docs.save('place', { name: g.gname, type: ty, country: g.country || '', city: g.city || '', area: g.area || '', note: '', tags: [], shots: [], url: '', gid: g.gid, gname: g.gname, lat: g.lat, lng: g.lng, geoSrc: 'google', geoAt: TH.now(), geoLevel: '精準', status: '已確認' }, { trip: null })).id; }
      TH.sheet.close(); done({ data: { name: g.gname, cat: ty, stay: X.stay(c) || 60, lat: g.lat, lng: g.lng, area: g.city || '', gid: g.gid, pid, geoLevel: '精準', geoSrc: 'google', source: 'google' } });
    };
    /** 景點庫另外讀，先顯示待排和收藏，不用等 */
    const eat = async () => { if (eats) return; busy = '找兩站附近的餐廳…'; fill(); try { const L = []; for (const p of [gap.a, gap.b].filter((x, i, l) => x && (!i || !l[0] || TH.plan.km(l[0], x) > 0.4))) L.push(...(await TH.api('places.nearby', { lat: +p.lat, lng: +p.lng, radius: 800, max: 20, types: ['restaurant', 'ramen_restaurant', 'sushi_restaurant', 'japanese_restaurant'] })).places); eats = L.filter((p, i) => p.lat != null && !names.has(p.name) && L.findIndex((q) => q.gid === p.gid) === i).map((p) => Object.assign({ cat: '餐廳' }, p, { type: '餐廳' })); busy = ''; } catch (x) { eats = []; busy = '查詢失敗：' + x.message; } if (alive() && P.tab === 'eat') fill(); busy = ''; };
    const more = async () => { if (P.tab === 'eat') return eat(); if (!/^(near|lib)$/.test(P.tab) || lib) return; busy = '讀取景點庫…'; fill(); try { lib = await Q.library(o); busy = lib.length ? '' : '這個地區還沒有景點庫'; } catch (x) { lib = []; busy = '景點庫讀取失敗：' + x.message; } if (alive() && P.tab !== 'g') fill(); busy = ''; };
    draw(); await more();
  };
})();
