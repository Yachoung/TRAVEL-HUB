/* 模組：筆記（使用者 2026-12-29）。寫在行程卡上，同行的人都看得到；也可以寫不屬於哪一站的（這趟的筆記）。用到才載入（DD.noteKit）。
 * 資料 kind='note'：target 行程卡編號（空白＝整趟的）、name 當時的站名（卡片刪掉後還看得懂）、text、by、at。
 * 行程卡原本那行說明是 stop.note，在同一個畫面改。 */
(function () {
  'use strict';
  const { esc, icon } = TH, DD = TH.dd, T = (TH.notes = {}), MAX = 1000;
  const open = (h, f) => TH.sheet.open('<div class="v2 ntx">' + h + '</div>', f), again = (o) => { const y = scrollY; return Promise.resolve(TH.render()).then(() => scrollTo(0, y)); };
  /** 新增或修改一則。s＝哪一張卡（沒給就是整趟的） */
  T.edit = function (o, s, n, back) {
    const name = s ? s.data.name : (n && n.data.name) || '這趟的筆記', was = n ? n.data.text : '';
    const c = open('<h1 class="serif">' + (n ? '改筆記' : '寫筆記') + '</h1><p class="cap">' + esc(name) + '。同行的人都看得到</p><label class="f"><span>筆記</span><textarea id="nt_t" rows="5" maxlength="' + MAX + '" placeholder="例如 靠窗的位子要早點去，烏龍麵加蔥免費">' + esc(was) + '</textarea></label><button class="vbtn main" id="nt_ok">儲存</button>' + (n ? '<button class="vbtn ghost bad" id="nt_x">刪除</button>' : '') +
      (s && !n ? '<details><summary>改卡片原本的說明</summary><label class="f"><span>說明</span><textarea id="nt_d" rows="3" maxlength="500">' + esc(s.data.note || '') + '</textarea></label><button class="vbtn soft" id="nt_dk">儲存說明</button></details>' : '')), $ = (q) => TH.$('#nt_' + q, c), done = async (m) => { TH.sheet.close(); if (m) TH.toast(m); await again(); if (back) back(); };
    if (!n) setTimeout(() => $('t') && $('t').focus(), 200);
    $('ok').onclick = async () => {
      const text = $('t').value.trim(); if (!text) return TH.toast(n ? '要清空的話，按下面的刪除' : '先寫一點內容'); $('ok').disabled = true;
      if (n) { if (!(await TH.docs.patch(n.id, { text }))) { $('ok').disabled = false; return TH.toast('這則筆記已經被別人刪掉了'); } }
      else await TH.docs.save('note', { target: s ? s.id : '', name: s ? s.data.name : '', text, by: (o.me && o.me.data.name) || (await TH.settings.get('myName')) || '', at: TH.now() }, { trip: o.id });
      done('已儲存');
    };
    if (n) $('x').onclick = async () => { await TH.docs.remove(n.id); await done(); TH.undo('刪掉一則筆記', '', async () => { await TH.docs.restore(n.id); again(); }); };
    const dk = $('dk'); if (dk) dk.onclick = async () => { await TH.docs.patch(s.id, { note: $('d').value.trim() }); done('說明改好了'); };
  };
  /** 這趟全部的筆記：整趟的在最前面，再照天數、順序 */
  T.all = async function (o0) {
    const o = await DD.load(o0.id), stop = (id) => o.stops.find((s) => s.id === id), G = [{ t: '整趟', L: o.notes.filter((n) => !n.data.target) }], seen = new Set();
    o.stops.slice().sort((a, b) => (a.data.day || 99) - (b.data.day || 99) || (a.data.order || 0) - (b.data.order || 0)).forEach((s) => { const L = DD.notesOf(o, s); if (L.length) { G.push({ t: (s.data.day ? 'Day ' + s.data.day + '　' : '待排　') + s.data.name, L }); L.forEach((n) => seen.add(n.id)); } });
    const lost = o.notes.filter((n) => n.data.target && !seen.has(n.id)); if (lost.length) G.push({ t: '已經移除的地方', L: lost, lost: 1 });
    const c = open('<h1 class="serif">這趟的筆記</h1>' + (o.edit ? '<button class="vbtn main" id="nt_n">' + icon('pencil', 20) + '寫一則整趟的</button>' : '') + (o.notes.length ? G.filter((g) => g.L.length).map((g) => '<section><h2 class="sec">' + esc(g.t) + '</h2>' + g.L.map((n) => DD.noteRow(o, n, g.lost)).join('') + '</section>').join('') : '<p class="cap mid">還沒有筆記。打開行程卡，按「寫筆記」。</p>'));
    const nb = TH.$('#nt_n', c), back = () => T.all(o); if (nb) nb.onclick = () => T.edit(o, null, null, back); c.querySelectorAll('[data-nt]').forEach((b) => (b.onclick = () => { const n = o.notes.find((x) => x.id === b.dataset.nt); T.edit(o, stop(n.data.target), n, back); }));
  };
})();
