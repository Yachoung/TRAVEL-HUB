/* 景點照片和導遊介紹。資料在行程卡：
 *  stop.photos＝[{url, by, lic, page, cap}]：只放可以自由使用的照片（維基共享資源），一定附作者和授權
 *  stop.guide＝{hook, open, stops:[{h, x}], tip, src:[{name, url}], at}：文字是重寫的，每段都要有來源 */
(function () {
  'use strict';
  const { esc } = TH, icon = TH.icon, G = (TH.guide = {}), ok = (u) => /^https:\/\/(thumb|upload)\.wikimedia\.org\//.test(u || ''), web = (u) => (/^https?:\/\//.test(u || '') ? u : '#');
  G.photos = (x) => (x.photos || []).filter((p) => ok(p.url));
  G.credit = (p) => '照片：' + esc(p.by || '作者不詳') + '，' + esc(p.lic || '');
  G.btn = (x, id) => (x.guide && x.guide.open ? '<button class="gbtn" data-guide="' + id + '">' + icon('eye', 18) + '<span class="grow"><b>聽導遊介紹</b><small>' + esc(x.guide.hook || '') + '</small></span></button>' : '');
  const speech = () => window.speechSynthesis && window.SpeechSynthesisUtterance;
  G.stop = () => { if (speech()) speechSynthesis.cancel(); };
  G.open = (s) => {
    const x = s.data, g = x.guide, ps = G.photos(x), parts = [g.open].concat((g.stops || []).map((q) => q.h + '。' + q.x), g.tip ? ['小提醒。' + g.tip] : []);
    TH.sheet.open('<article class="gd">' + (ps.length ? '<div class="gph">' + ps.map((p) => '<figure><img src="' + esc(p.url) + '" alt="' + esc(p.cap || x.name) + '"><figcaption>' + (p.cap ? '<b>' + esc(p.cap) + '</b>' : '') + '<a target="_blank" rel="noopener" href="' + esc(web(p.page)) + '">' + G.credit(p) + '</a></figcaption></figure>').join('') + '</div>' : '') +
      '<div class="gtx"><h2 class="serif">' + esc(x.name) + '</h2>' + (g.hook ? '<p class="hook">' + esc(g.hook) + '</p>' : '') + (speech() ? '<button class="say" aria-pressed="false">' + icon('play', 18) + '<span>唸給我聽</span></button>' : '') +
      '<p>' + esc(g.open) + '</p>' + ((g.stops || []).length ? '<h3>跟著這樣看</h3><ol>' + g.stops.map((q) => '<li><b>' + esc(q.h) + '</b><p>' + esc(q.x) + '</p></li>').join('') + '</ol>' : '') +
      (g.tip ? '<div class="note sm">' + icon('info', 18) + '<span>' + esc(g.tip) + '</span></div>' : '') +
      '<p class="cap srcs">整理自：' + (g.src || []).map((q) => '<a target="_blank" rel="noopener" href="' + esc(web(q.url)) + '">' + esc(q.name) + '</a>').join('、') + (g.at ? '（' + esc(g.at.slice(5).replace('-', '/')) + ' 查）' : '') + '</p></div></article>', (card) => {
      const b = card.querySelector('.say'); if (!b) return;
      const set = (on) => { b.setAttribute('aria-pressed', on); b.querySelector('span').textContent = on ? '停止' : '唸給我聽'; };
      b.onclick = () => {
        if (b.getAttribute('aria-pressed') === 'true') { G.stop(); set(false); return; }
        G.stop(); parts.forEach((t, i) => { const u = new SpeechSynthesisUtterance(t); u.lang = 'zh-TW'; u.rate = 0.95; if (i === parts.length - 1) u.onend = () => set(false); u.onerror = () => set(false); speechSynthesis.speak(u); }); set(true);
      };
    }, { onClose: () => { G.stop(); } });
  };
  window.addEventListener('hashchange', G.stop);
})();
