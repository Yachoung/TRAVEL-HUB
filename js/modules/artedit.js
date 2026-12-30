/* 模組：手繪素材改名、換分類、設定用在哪裡（使用者 2026-12-30）。素材庫點圖片才載入。
 * 存成 art 文件（base＝素材編號），圖檔不動；全家共用，改完行程小卡、手帳跟著換。規則在 js/lib/art.js 的 apply、find。 */
(function () {
  'use strict';
  const { esc } = TH, A = window.TH_ART;
  TH.artEdit = async function (id, done) {
    const a = A.BY[id], doc = a.by ? await TH.docs.get(a.by) : null, was = A.uses(id), places = (await TH.docs.list('stop')).concat(await TH.docs.list('place')).map((d) => d.data);
    const c = TH.sheet.open('<div class="v2"><h1 class="serif">改素材</h1><img src="' + A.url(id) + '" alt="" style="display:block;height:130px;max-width:100%;object-fit:contain;margin:0 auto 12px"><label class="f"><span>名稱</span><input type="text" id="ae_n" maxlength="20" value="' + esc(a.zh) + '"></label>' +
      '<label class="f"><span>分類</span><select id="ae_c">' + A.CATS.map((k) => '<option value="' + k[0] + '"' + (k[0] === a.cat ? ' selected' : '') + '>' + k[1] + '</option>').join('') + '</select></label>' +
      '<label class="f"><span>用在哪些地方（名稱裡有這些字就用這張，用、分開）</span><textarea id="ae_k" rows="2" placeholder="例如 神社、神宮、大社">' + esc(was) + '</textarea></label><p class="cap" id="ae_h"></p>' +
      '<label class="row" style="gap:10px;min-height:44px"><input type="checkbox" class="chk" id="ae_o"' + (a.off ? ' checked' : '') + '><span>不要用這張</span></label><button class="vbtn main" id="ae_ok">儲存</button>' + (doc ? '<button class="vbtn soft" id="ae_r" style="margin-top:8px">改回原本的</button>' : '') + '</div>'), $ = (k) => TH.$('#ae_' + k, c);
    const hint = () => { const w = A.words($('k').value), n = [...new Set(places.map((p) => p.name).filter((s) => s && w.some((q) => s.toLowerCase().includes(q))))]; $('h').textContent = !w.length ? '沒有填就不會自動用到' : n.length ? '目前會用在：' + n.slice(0, 4).join('、') + (n.length > 4 ? ' 等 ' + n.length + ' 個' : '') : '目前的收藏和行程還沒有符合的'; };
    $('k').oninput = hint; hint();
    const end = async (t) => { A.apply(await TH.docs.list('art')); TH.sheet.close(); TH.toast(t); if (done) done(); };
    $('ok').onclick = async () => {
      const zh = $('n').value.trim(); if (!zh) return TH.toast('請填名稱');
      /* 「用在哪裡」沒改就不存：原本的對照比較細（日文、英文都認得），不要被簡化掉 */
      const kw = A.words($('k').value), same = kw.join() === A.words(was).join();
      await TH.docs.saveForm('art', doc, { base: id, zh, cat: $('c').value, kw: same ? (doc && doc.data.kw) || '' : kw.join('、') || '（不自動用）', off: $('o').checked }, { trip: null }); end('已儲存');
    };
    const r = $('r'); if (r) r.onclick = async () => { await TH.docs.remove(doc.id); end('已改回原本的'); };
  };
})();
