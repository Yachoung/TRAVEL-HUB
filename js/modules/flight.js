/* 填航班時間的表單，和填完之後的檢查。規則在 js/lib/flight.js */
(function () {
  'use strict';
  const { esc, icon } = TH, DD = TH.dd, F = window.TH_FLIGHT, D = window.TH_DAY, A = (TH.flight = {});
  A.txt = (d) => { const f = d.flight || {}; return [f.in && '第一天 ' + f.in + ' 到', f.out && '最後一天 ' + f.out + ' 飛'].filter(Boolean).join('，'); };
  A.fields = (f) => '<div class="grid2"><label class="f"><span>第一天幾點到當地</span><input type="time" id="fl_in" value="' + esc((f || {}).in || '') + '"></label><label class="f"><span>最後一天幾點起飛</span><input type="time" id="fl_out" value="' + esc((f || {}).out || '') + '"></label></div>';
  /** 存航班，順便更新第一天開始和最後一天結束的時間 */
  A.save = async function (id, f) {
    const t = await TH.docs.get(id), n = TH.plan.dayCount(t.data), d = Object.assign({}, t.data, { flight: f }), e = F.edges(d), p = Object.assign({}, t.data.plan), tm = Object.assign({}, p.times);
    if (e.setIn) tm[1] = Object.assign({}, tm[1], { start: F.T(Math.ceil(e.start / 5) * 5) }); if (e.setOut && n > 1) tm[n] = Object.assign({}, tm[n], { end: F.T(e.end) });
    p.times = tm; await TH.docs.patch(id, { flight: f, plan: p });
  };
  /** 給檢查小幫手：這趟的第一天、最後一天 */
  A.check = function (o) {
    const day = (k) => ({ rows: DD.myRoute(o, DD.day(o, k)).rows.map((r) => ({ id: r.s.id, name: r.s.data.name, arrive: r.arrive, leave: r.leave, hub: TH.look.kind(r.s.data) === 'move' })) });
    return F.check({ d: o.d, n: o.n, first: day(1), last: o.n > 1 ? day(o.n) : null, past: o.d.stage === 'review' || (o.d.start && o.d.start < DD.today()) });
  };
  A.open = function (o, done) {
    const f = o.d.flight || {}, c = TH.sheet.open('<div class="v2"><h1 class="serif">航班時間</h1><p class="cap">填當地時間。還沒訂可以先空著，行程照樣能排。</p>' + A.fields(f) +
      '<div class="grid2"><label class="f"><span>去程航班（可空白）</span><input type="text" id="fl_a" value="' + esc(f.inNo || '') + '" placeholder="例如 CI152"></label><label class="f"><span>回程航班（可空白）</span><input type="text" id="fl_b" value="' + esc(f.outNo || '') + '" placeholder="例如 CI153"></label></div><button class="vbtn main" id="fl_ok">儲存並檢查行程</button></div>'), $ = (q) => TH.$('#' + q, c);
    $('fl_ok').onclick = async () => {
      const v = { in: $('fl_in').value, out: $('fl_out').value, inNo: $('fl_a').value.trim(), outNo: $('fl_b').value.trim() }; if (!v.in && !v.out) return TH.toast('至少填一個時間');
      await A.save(o.id, v);
      for (const [k, nm, no, day] of [['in', '去程機票', v.inNo, 1], ['out', '回程機票', v.outNo, o.n]]) if (v[k] && !o.bookings.some((b) => b.data.type === '機票' && b.data.name.startsWith(nm.slice(0, 2)))) await TH.docs.save('booking', { name: nm + (no ? ' ' + no : ''), type: '機票', ref: '', useDate: DD.dateIso(o.d, day), useTime: k === 'out' ? v.out : '', entry: '', entryNote: k === 'in' ? v.in + ' 抵達當地' : '', confirmCode: '', members: [], files: [] }, { trip: o.id });
      A.result(o.id, done);
    };
  };
  /** 填完馬上檢查一次，直接說哪裡要改 */
  A.result = async function (id, done) {
    const o = await DD.load(id), bad = A.check(o).filter((x) => x.level === '錯誤'), ids = [...new Set(bad.flatMap((x) => x.ids || []))], e = F.edges(o.d);
    const c = TH.sheet.open('<div class="v2"><h1 class="serif">' + (bad.length ? '有 ' + bad.length + ' 個地方要調整' : '檢查過了，沒問題') + '</h1><p class="cap">' + [e.setIn && '第一天從 ' + F.T(e.start) + ' 開始排（抵達後留 90 分出關、進市區）', e.setOut && '最後一天 ' + F.T(e.end) + ' 前離開市區（起飛前 3 小時）'].filter(Boolean).join('；') + '。</p>' +
      (bad.length ? '<div class="vcard rows">' + bad.map((x) => '<div class="ti"><span class="grow"><b>Day ' + x.day + '，' + esc(x.title) + '</b><small>' + esc(x.stop + '：' + x.detail) + '</small></span><button class="mini" data-d="' + x.day + '">去看</button></div>').join('') + '</div>' : '') + (ids.length ? '<button class="vbtn main" id="fr_w">把來不及的 ' + ids.length + ' 個放回待排</button>' : '') + '<button class="vbtn ' + (ids.length ? 'ghost' : 'main') + '" id="fr_ok">' + (bad.length ? '我自己調整' : '好') + '</button></div>', null, { onClose() { done(); } });
    c.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { TH.sheet.close(); TH.go('#/plan/' + id + '/' + b.dataset.d); }));
    TH.$('#fr_ok', c).onclick = () => { TH.sheet.close(); done(); };
    const w = TH.$('#fr_w', c); if (w) w.onclick = async () => { const was = ids.map((i) => ({ id: i, data: o.stops.find((s) => s.id === i).data })); for (const s of was) await TH.docs.patch(s.id, { day: 0, order: 0, arrive: '' }); TH.sheet.close(); await done(); TH.undo('已放回待排 ' + was.length + ' 個', '', async () => { for (const s of was) await TH.docs.patch(s.id, { day: s.data.day, order: s.data.order, arrive: s.data.arrive || '' }); done(); }); };
  };
})();
