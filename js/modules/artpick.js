/* 模組：行程小卡「換插圖」（使用者 2026-12-30）。按了才載入。只改這一站（stop.art＝素材編號），清掉就回到自動挑。
 * 要讓同類的地點都換，去素材庫改「用在哪些地方」（js/modules/artedit.js）。 */
(function () {
  'use strict';
  const { esc } = TH, A = window.TH_ART;
  TH.artPick = function (s, done) {
    const x = s.data, now = TH.look.art(x), kind = TH.look.kind(x), L = (c) => A.LIST.filter((a) => a.cat === c && !a.off && !a.day);
    let cur = (now && A.BY[now].cat) || { food: 'food', move: 'transport' }[kind] || 'sight'; if (cur === 'background' || !L(cur).length) cur = 'sight';
    const box = TH.sheet.open('<div class="v2"><h1 class="serif">換插圖</h1><p class="cap">' + esc(x.name) + '</p><div class="dtabs"></div><div class="artg"></div>' + (x.art ? '<button class="vbtn soft" id="ap_auto" style="margin-top:14px">改回自動挑</button>' : '') + '<p class="cap">只換這一站，行程小卡和手繪手帳都會跟著換。</p></div>');
    const put = async (art, t) => { await TH.docs.patch(s.id, { art }); TH.sheet.close(); TH.toast(t); if (done) done(); };
    const draw = () => {
      box.querySelector('.dtabs').innerHTML = A.CATS.filter((c) => c[0] !== 'background' && L(c[0]).length).map((c) => '<button data-c="' + c[0] + '" aria-pressed="' + (c[0] === cur) + '">' + c[1] + '</button>').join('');
      box.querySelector('.artg').innerHTML = L(cur).map((a) => '<figure data-a="' + a.id + '" role="button" tabindex="0" style="cursor:pointer' + (a.id === now ? ';outline:3px solid var(--accent)' : '') + '"><img loading="lazy" src="' + A.url(a.id) + '" alt=""><figcaption>' + esc(a.zh) + '</figcaption></figure>').join('');
      box.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { cur = b.dataset.c; draw(); }));
      box.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => put(b.dataset.a, '已換成' + A.BY[b.dataset.a].zh)));
    };
    draw(); const r = box.querySelector('#ap_auto'); if (r) r.onclick = () => put('', '改回自動挑');
  };
})();
