/* 每晚住哪裡（#/plan/<編號>/stays）：加、刪、改晚數、換順序、找位置；補上缺的那晚；寫清楚兩地之間搭什麼車。算法在 js/lib/bases.js */
(function () {
  'use strict';
  const { esc, icon } = TH, B = window.TH_BASES, D = window.TH_DAY, DD = TH.dd, S = (TH.stays = {});
  const md = (o, d) => { const x = DD.dateIso(o.d, d); return x ? x.slice(5).split('-').map(Number).join('/') : '第 ' + d + ' 天'; };
  /** 目前的住宿清單；整趟同一間也列成一筆 */
  S.list = (o) => { const L = (o.d.plan && o.d.plan.bases) || []; return L.length ? L.slice().sort((a, b) => a.from - b.from) : o.base ? [Object.assign({}, o.base, { from: 1, to: Math.max(1, o.n - 1) })] : []; };
  S.write = (p, L) => { const c = L.map((b) => { const x = Object.assign({}, b); delete x.spots; return x; }); p.bases = c.length > 1 || (c[0] && (c[0].from > 1)) ? c : []; p.base = c[0] ? Object.assign({}, c[0], { from: undefined, to: undefined, why: undefined }) : null; return p; };
  /** 換成真的飯店時，行程裡「○○ 放行李」那一站的名稱和位置跟著換 */
  S.bags = async (id, was, now) => { for (const s of await TH.docs.list('stop', { trip: id })) { const i = s.data.auto ? was.findIndex((b) => s.data.name === b.name + ' 放行李') : -1, b = now[i]; if (b && b.name !== was[i].name) await TH.docs.patch(s.id, { name: b.name + ' 放行李', lat: b.lat, lng: b.lng, rt: null }); } };
  const when = (o, b) => md(o, b.from) + ' 入住，' + md(o, b.to + 1) + ' 退房';
  /** 一處住宿的晚數調整（補滿整趟的預覽也用） */
  S.row = (o, b, i, n) => '<div class="stay"><div class="btw"><span class="grow"><b>' + esc(b.name || '還沒決定') + '</b><small>' + when(o, b) + '</small></span><span class="stp"><button data-less="' + i + '" aria-label="少住一晚"' + (b.to <= b.from ? ' disabled' : '') + '>' + icon('minus', 18) + '</button><em>' + (b.to - b.from + 1) + ' 晚</em><button data-more1="' + i + '" aria-label="多住一晚">' + icon('plus', 18) + '</button></span></div>' + (n > 1 && i ? '<button class="lk" data-up1="' + i + '">先住這裡</button>' : '') + '</div>';
  S.act = (L, b) => { const v = b.dataset; if (v.less != null) return B.nudge(L, +v.less, -1); if (v.more1 != null) return B.nudge(L, +v.more1, 1); if (v.up1 != null) { const q = L.slice(), i = +v.up1; q.splice(i - 1, 0, q.splice(i, 1)[0]); return B.nudge(q, 0, 0); } return null; };
  S.msg = (o, L) => { const g = B.gaps(L, o.n); return g.over ? '晚數多了 ' + g.over + ' 晚' : g.miss.length ? '還有 ' + g.miss.length + ' 晚沒有住宿（' + g.miss.map((d) => md(o, d)).join('、') + '）' : ''; };

  S.page = async function (view, id) {
    const o = await DD.load(id); if (!o) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; } TH.setTitle('每晚住哪裡', '#/plan/' + id); let L = S.list(o).map((b) => Object.assign({}, b)), dirty = false;
    const draw = () => {
      const m = S.msg(o, L), len = L.map((b) => b.to - b.from + 1), uneven = L.length > 1 && Math.max(...len) - Math.min(...len) >= 2, top = len.indexOf(Math.max(...len));
      view.innerHTML = '<div class="v2 plan" id="stays"><p class="cap">一共 ' + Math.max(0, o.n - 1) + ' 晚。換飯店那天會先去放行李，只排附近。</p>' + (m ? '<div class="note amber">' + icon('hotel', 22) + '<span>' + m + '</span></div>' : '') +
        L.map((b, i) => '<section class="vcard pad">' + S.row(o, b, i, L.length) + (b.guess || !D.located(b) ? '<p class="cap">' + (D.located(b) ? '先用這個位置算，還沒訂' : '還沒定位，算不出交通時間') + '</p>' : '') + (uneven && i === top ? '<label class="f"><span>為什麼這裡住比較久</span><input type="text" data-why="' + i + '" value="' + esc(b.why || '') + '" placeholder="例如 這邊想去的地方比較多"></label>' : '') + '<div class="vchips"><button data-hotel="' + i + '">找飯店</button><button data-name="' + i + '">輸入訂好的飯店</button>' + (L.length > 1 ? '<button data-del="' + i + '">拿掉</button>' : '') + '</div></section>').join('') +
        '<button class="vbtn soft" id="st_add">' + icon('plus', 20) + '加一個住的地方</button><button class="vbtn main" id="st_ok"' + (dirty ? '' : ' disabled') + '>儲存</button>' + (o.edit ? '' : '<p class="cap">你的權限只能看</p>') + '</div>';
      view.querySelector('#st_add').onclick = () => ask(-1); view.querySelector('#st_ok').onclick = () => save().then((k) => k && TH.go('#/plan/' + id)); if (!o.edit) view.querySelectorAll('#stays button').forEach((b) => (b.disabled = true));
      view.querySelectorAll('[data-why]').forEach((e) => (e.oninput = () => { L[+e.dataset.why].why = e.value.trim(); dirty = true; view.querySelector('#st_ok').disabled = false; }));
      view.querySelector('#stays').onclick = async (e) => { const b = e.target.closest('button'); if (!b) return; const v = b.dataset, q = S.act(L, b); if (q) { L = q; dirty = true; return draw(); } if (v.del != null) { L = B.nudge(L.filter((_, k) => k !== +v.del), 0, 0); dirty = true; return draw(); } if (v.name != null) return ask(+v.name); if (v.hotel != null) { if (await save()) TH.go('#/hotels/' + id + '/' + v.hotel); } };
    };
    const save = async () => { if (!o.edit) return false; const g = B.gaps(L, o.n); if (g.over) { TH.toast('晚數多了 ' + g.over + ' 晚，先減少'); return false; } if (dirty) { const t = await TH.docs.get(id), was = S.list(o); await TH.docs.patch(id, { plan: S.write(JSON.parse(JSON.stringify(t.data.plan || {})), L) }); await S.bags(id, was, L); dirty = false; const moved = was.length > 1 && was.some((b, i) => !L[i] || b.from !== L[i].from); TH.toast(moved ? '住宿存好了。換飯店的日子變了，建議再按一次「由程式補滿整趟」' : '住宿存好了', moved ? 5000 : 2200); } return true; };
    /** 輸入名稱、找位置。i＝-1 是新加的 */
    const ask = (i) => {
      const c = TH.sheet.open('<div class="v2"><h1 class="serif">' + (i < 0 ? '加一個住的地方' : '訂好的飯店') + '</h1><form class="xbar" id="sf"><input type="search" id="sq" placeholder="飯店名稱或車站" value="' + esc(i < 0 || L[i].guess ? '' : L[i].name) + '"><button class="vbtn main">找</button></form><div id="sr"></div></div>'), R = TH.$('#sr', c);
      TH.$('#sf', c).onsubmit = async (e) => {
        e.preventDefault(); const q = TH.$('#sq', c).value.trim(); if (!q) return; R.innerHTML = '<p class="cap">查詢中…</p>'; let F = [];
        try { F = (await TH.api('places.search', { q, city: String(o.d.city || '').split(/[、,]/)[0] })).cands.map((g) => ({ name: g.gname, sub: g.addr, lat: g.lat, lng: g.lng, gid: g.gid })); } catch (x) { try { F = (await TH.geoSearch(q)).map((g) => ({ name: q, sub: g.label, lat: g.lat, lng: g.lng })); } catch (y) { R.innerHTML = '<p class="cap">查詢失敗：' + esc(x.message) + '</p>'; return; } }
        R.innerHTML = F.length ? '<div class="vcard rows">' + F.map((g, k) => '<button class="tk" data-k="' + k + '"><span class="grow"><b>' + esc(g.name) + '</b><small>' + esc(g.sub || '') + '</small></span>' + icon('plus', 20) + '</button>').join('') + '</div>' : '<p class="cap">找不到，換個寫法，或加上城市名。</p>';
        R.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => {
          const g = F[+b.dataset.k], x = { name: g.name, lat: g.lat, lng: g.lng, gid: g.gid || '', hotel: true }; TH.sheet.close(); dirty = true;
          if (i >= 0) L[i] = Object.assign({}, L[i], x, { guess: false }); else { const miss = B.gaps(L, o.n).miss, last = L[L.length - 1]; if (miss.length) { L.push(Object.assign(x, { from: miss[0], to: miss.reduce((m, d) => (d === m + 1 ? d : m), miss[0]) })); L.sort((p, q) => p.from - q.from); } else if (last && last.to > last.from) { last.to -= 1; L.push(Object.assign(x, { from: last.to + 1, to: last.to + 1 })); } else { dirty = false; return TH.toast('晚數不夠，先把其中一間減少一晚'); } }
          draw();
        }));
      };
    };
    draw();
  };

  /* ---------- 兩地之間搭什麼車 ---------- */
  const MODES = ['特急／新幹線', '電車', '巴士', '開車', '計程車', '渡輪', '飛機'];
  S.leg = function (o, s, from, done) {
    const m = s.data.move || {}, t = /(\d{1,2}:\d{2})\s*→\s*(\d{1,2}:\d{2})\s*(.*)/.exec(m.note || '') || [], c = TH.sheet.open('<div class="v2"><h1 class="serif">怎麼去 ' + esc(s.data.name) + '</h1><p class="cap">' + (from && from.name && !from.meal ? '從 ' + esc(from.name) + ' 出發。' : '') + '先寫搭哪條線、哪站上下車就好，時間可以之後再查。</p>' + (D.located(s.data) ? '<a class="vbtn soft" target="_blank" rel="noopener" href="' + esc(DD.nav(s.data, from)) + '&travelmode=transit">' + icon('map', 20) + '用 Google 地圖查班次</a>' : '') + '<label class="f"><span>搭什麼</span><select id="lg_m">' + MODES.concat(m.mode && !MODES.includes(m.mode) ? [m.mode] : []).map((x) => '<option' + (x === m.mode ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select></label><div class="set"><label><span>幾點開</span><input type="time" id="lg_a" value="' + (t[1] || '').padStart(t[1] ? 5 : 0, '0') + '"></label><label><span>幾點到</span><input type="time" id="lg_b" value="' + (t[2] || '').padStart(t[2] ? 5 : 0, '0') + '"></label></div><label class="f"><span>大約幾分鐘（沒填時間的話）</span><input type="number" inputmode="numeric" id="lg_t" value="' + (t[1] ? '' : m.min || '') + '"></label><label class="f"><span>搭哪條線、哪站上、哪站下</span><input type="text" id="lg_n" placeholder="例如 市電 3 號，大街道 → 道後溫泉" value="' + esc(t[3] || (t[1] ? '' : m.note || '')) + '"></label><button class="vbtn main" id="lg_ok">儲存</button>' + (m.min ? '<button class="vbtn ghost" id="lg_x">改回用距離估</button>' : '') + '</div>'), $ = (q) => TH.$(q, c);
    $('#lg_ok').onclick = async () => { const a = D.M($('#lg_a').value), b = D.M($('#lg_b').value); if (a == null || b == null) { const w = +$('#lg_t').value, n = $('#lg_n').value.trim(); if (!(w > 0) || !n) return TH.toast('填路線和大約幾分鐘，或填幾點開、幾點到'); await TH.docs.patch(s.id, { move: { mode: $('#lg_m').value, min: w, note: n, steps: 900 } }); TH.sheet.close(); TH.toast('路線存好了'); return done(); } const min = b > a ? b - a : b - a + 1440; await TH.docs.patch(s.id, { move: { mode: $('#lg_m').value, min, note: [D.T(a) + ' → ' + D.T(b), $('#lg_n').value.trim()].filter(Boolean).join(' '), steps: 900 }, arrive: D.T(b), autoAt: '' }); TH.sheet.close(); TH.toast('交通存好了'); done(); };
    const x = $('#lg_x'); if (x) x.onclick = async () => { await TH.docs.patch(s.id, { move: null, arrive: '' }); TH.sheet.close(); done(); };
  };
})();
