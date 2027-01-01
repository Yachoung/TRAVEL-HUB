/* 模組：旅途中工具。今天頁打開後才載入（js/modules/today.js 的 kit()），不併進 boot；離線可用（在 sw.js 清單裡）。
 * 算法、句子和規定在 js/lib/triptools.js。資料：meet（集合點，一天一筆）、shot（截圖，圖檔私人存放） */
(function () {
  'use strict';
  const css = document.createElement('style'); css.textContent = `.kit .big{font-size:34px;line-height:1.45;font-weight:700;text-align:center;overflow-wrap:anywhere;padding:12px 0}.kit .big.sm{font-size:30px;padding:0}.kit .tr{font-size:22px;line-height:1.6;font-weight:700;overflow-wrap:anywhere;white-space:pre-wrap}.kit .col{display:flex;flex-direction:column;gap:12px}
.kit .ul{margin:0;padding-left:22px;display:flex;flex-direction:column;gap:10px;font-size:16px;line-height:1.6}.kit #u_b,.kit #t_o{display:flex;flex-direction:column;gap:14px}.kit #t_r:empty,.kit #t_o:empty{display:none}.kit textarea{min-height:92px}.kit [hidden]{display:none!important}
.kit .sg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.kit .sg button{border:0;background:none;padding:0;color:var(--ink);text-align:left;cursor:pointer}.kit .sg .im{display:flex;align-items:center;justify-content:center;aspect-ratio:3/4;border-radius:12px;overflow:hidden;background:#f3f1ec;font-size:12px;color:var(--sub);text-align:center;padding:0}.kit .sg img{width:100%;height:100%;object-fit:cover;display:block}.kit .sg small{display:block;margin-top:4px;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kit .fullshot{width:100%;border-radius:12px;display:block}
.kit .alt1{padding:10px 0;border-top:1px solid #f0ede6}.kit .alt1 small{display:block}.kit .vcard .vbtn{margin-top:12px}.kit .vcard .cap{margin-top:6px}
#kt{display:flex;flex-direction:column;gap:16px}#kt:empty,#kb:empty{display:none}#kw{min-height:236px}#kw[hidden]{display:none}#kw h2,.lc h2{margin:0;font-size:18px!important;display:flex;gap:8px;align-items:center}.wr{display:flex;gap:8px;align-items:flex-start;font-weight:700;margin:8px 0 0!important}.wr .lu{margin-top:3px}
.wx{display:flex;overflow-x:auto;scrollbar-width:none;margin:12px -20px 10px;padding:0 14px}.wx div{flex:0 0 54px;display:flex;flex-direction:column;align-items:center;gap:5px;padding:6px 0;border-radius:12px}.wx i{font-style:normal;font-size:12px;height:18px;line-height:18px;white-space:nowrap;color:var(--sub);align-self:flex-start;padding-left:6px;overflow:visible;width:0}.wx small{font-size:12px;color:var(--sub);min-height:16px}.wx b{font-size:16px}.wx .wet{background:#e8eef4}#kw .vbtn{margin-bottom:10px}
.act3.k4{grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.act3.k4>button{background:#fff;box-shadow:0 1px 2px rgba(31,41,55,.04),0 8px 24px rgba(31,41,55,.06)}.lc .two{margin-top:14px}.lc p{margin-top:8px!important}.mt small{display:block}.mt>.lu:last-child{margin-left:auto}`; document.head.append(css);
  const { esc } = TH, X = window.TH_TOOLS, D = window.TH_DAY, DD = TH.dd, T = (TH.tools = {});
  const I = {"moon":"<path d=\"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401\" />","languages":"<path d=\"m5 8 6 6\" /> <path d=\"m4 14 6-6 2-3\" /> <path d=\"M2 5h12\" /> <path d=\"M7 2h1\" /> <path d=\"m22 22-5-10-5 10\" /> <path d=\"M14 18h6\" />","message-circle":"<path d=\"M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719\" />","umbrella":"<path d=\"M12 13v7a2 2 0 0 0 4 0\" /> <path d=\"M12 2v2\" /> <path d=\"M20.992 13a1 1 0 0 0 .97-1.274 10.284 10.284 0 0 0-19.923 0A1 1 0 0 0 3 13z\" />","banknote":"<rect width=\"20\" height=\"12\" x=\"2\" y=\"6\" rx=\"2\" /> <circle cx=\"12\" cy=\"12\" r=\"2\" /> <path d=\"M6 12h.01M18 12h.01\" />","send":"<path d=\"M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z\" /> <path d=\"M20.7 3.3 9.34 14.66\" />","volume-2":"<path d=\"M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z\" /> <path d=\"M16 9a5 5 0 0 1 0 6\" /> <path d=\"M19.364 18.364a9 9 0 0 0 0-12.728\" />","images":"<path d=\"m22 11-1.296-1.296a2.4 2.4 0 0 0-3.408 0L11 16\" /> <path d=\"M4 8a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2\" /> <circle cx=\"13\" cy=\"7\" r=\"1\" fill=\"currentColor\" /> <rect x=\"8\" y=\"2\" width=\"14\" height=\"14\" rx=\"2\" />","cloud-rain":"<path d=\"M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242\" /> <path d=\"M16 14v6\" /> <path d=\"M8 14v6\" /> <path d=\"M12 16v6\" />","sun":"<circle cx=\"12\" cy=\"12\" r=\"4\" /> <path d=\"M12 2v2\" /> <path d=\"M12 20v2\" /> <path d=\"m4.93 4.93 1.41 1.41\" /> <path d=\"m17.66 17.66 1.41 1.41\" /> <path d=\"M2 12h2\" /> <path d=\"M20 12h2\" /> <path d=\"m6.34 17.66-1.41 1.41\" /> <path d=\"m19.07 4.93-1.41 1.41\" />","snowflake":"<path d=\"m10 20-1.25-2.5L6 18\" /> <path d=\"M10 4 8.75 6.5 6 6\" /> <path d=\"m14 20 1.25-2.5L18 18\" /> <path d=\"m14 4 1.25 2.5L18 6\" /> <path d=\"m17 21-3-6h-4\" /> <path d=\"m17 3-3 6 1.5 3\" /> <path d=\"M2 12h6.5L10 9\" /> <path d=\"m20 10-1.5 2 1.5 2\" /> <path d=\"M22 12h-6.5L14 15\" /> <path d=\"m4 10 1.5 2L4 14\" /> <path d=\"m7 21 3-6-1.5-3\" /> <path d=\"m7 3 3 6h4\" />","cloud":"<path d=\"M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9\" />","users-round":"<path d=\"M18 21a8 8 0 0 0-16 0\" /> <circle cx=\"10\" cy=\"8\" r=\"5\" /> <path d=\"M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3\" />","locate":"<line x1=\"2\" x2=\"5\" y1=\"12\" y2=\"12\" /> <line x1=\"19\" x2=\"22\" y1=\"12\" y2=\"12\" /> <line x1=\"12\" x2=\"12\" y1=\"2\" y2=\"5\" /> <line x1=\"12\" x2=\"12\" y1=\"19\" y2=\"22\" /> <circle cx=\"12\" cy=\"12\" r=\"7\" />","car-taxi-front":"<path d=\"M10 2h4\" /> <path d=\"m21 8-2 2-1.5-3.7A2 2 0 0 0 15.646 5H8.4a2 2 0 0 0-1.903 1.257L5 10 3 8\" /> <path d=\"M7 14h.01\" /> <path d=\"M17 14h.01\" /> <rect width=\"18\" height=\"8\" x=\"3\" y=\"10\" rx=\"2\" /> <path d=\"M5 18v2\" /> <path d=\"M19 18v2\" />","clock-arrow-down":"<path d=\"M12 6v6l2.422 1.211\" /> <path d=\"m18 21-3-3\" /> <path d=\"m21 18-3 3v-6\" /> <path d=\"M21.83 13.849a10 10 0 1 0-8.565 8.073\" />","arrow-left-right":"<path d=\"M8 3 4 7l4 4\" /> <path d=\"M4 7h16\" /> <path d=\"m16 21 4-4-4-4\" /> <path d=\"M20 17H4\" />","maximize-2":"<path d=\"M15 3h6v6\" /> <path d=\"m21 3-7 7\" /> <path d=\"m3 21 7-7\" /> <path d=\"M9 21H3v-6\" />"};   // Lucide（ISC）
  const icon = (n, s) => (I[n] ? TH.icon('x', s).replace(/(<svg[^>]*>)[\s\S]*(<\/svg>)/, '$1' + I[n] + '$2') : TH.icon(n, s));
  const $ = (q, el) => TH.$(q, el), ext = (url, txt, ic, k) => '<a class="vbtn ' + (k || 'soft') + '" target="_blank" rel="noopener" href="' + esc(url) + '">' + (ic ? icon(ic, 20) : '') + esc(txt) + '</a>';
  const open = (h, f, o) => TH.sheet.open('<div class="v2 kit">' + h + '</div>', f, o), top = (t, sub) => '<h1 class="serif">' + t + '</h1>' + (sub ? '<p class="cap">' + sub + '</p>' : '');
  const hm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'), jp = (o) => /日本/.test(o.d.country || ''), nm = (x) => (x ? x.ja || x.name || '' : '');
  const where = () => new Promise((ok, no) => (navigator.geolocation ? navigator.geolocation.getCurrentPosition((g) => ok({ lat: +g.coords.latitude.toFixed(6), lng: +g.coords.longitude.toFixed(6) }), no, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }) : no()));
  const mapUrl = (p) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.lat != null && p.lat !== '' ? p.lat + ',' + p.lng : p.name);
  const seg = (id, L, cur) => '<div class="vseg" id="' + id + '" style="grid-template-columns:repeat(' + L.length + ',minmax(0,1fr))">' + L.map((x) => '<button type="button" data-v="' + x[0] + '" aria-pressed="' + (x[0] === cur) + '"><b>' + esc(x[1]) + '</b></button>').join('') + '</div>';
  const pick = (el, f) => (el.onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; el.querySelectorAll('[data-v]').forEach((q) => q.setAttribute('aria-pressed', q === b)); f(b.dataset.v); });

  /* ---------- 給對方看：大字，可以唸出來 ---------- */
  const say = (text, lang) => { if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return TH.toast('這支手機不能唸'); speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = lang === 'ja' ? 'ja-JP' : lang === 'en' ? 'en-US' : lang; u.rate = 0.9; speechSynthesis.speak(u); };
  function big(text, zh, lang, back) {
    open('<p class="cap mid">給對方看</p><p class="big" lang="' + esc(lang) + '">' + esc(text) + '</p><p class="cap mid">' + esc(zh) + '</p><div class="two"><button class="vbtn soft" id="b_s">' + icon('volume-2', 20) + '唸出來</button><button class="vbtn soft" id="b_b">' + icon('arrow-left', 20) + '回上一頁</button></div>', (c) => { $('#b_s', c).onclick = () => say(text, lang); $('#b_b', c).onclick = back; });
  }

  /* ---------- 常用句（離線） ---------- */
  const st = {};
  T.phrases = function (o) {
    const s = (st.ph = st.ph || { k: 0 }), L = X.phrases(o.members.length), ja = jp(o); if (!s.l || !ja) s.l = ja ? 'ja' : 'en';
    const c = open(top('常用句', '沒網路也能用。點一句，放大給對方看') + (ja ? seg('h_l', [['ja', '日文'], ['en', '英文']], s.l) : '') + '<div class="vchips" id="h_k">' + L.map((x, i) => '<button data-i="' + i + '" aria-pressed="' + (i === s.k) + '">' + x[0] + '</button>').join('') + '</div><div class="vcard rows" id="h_b"></div>' + (ja ? '' : '<p class="cap">這裡只有英文。要當地語言用翻譯。</p>') + '<button class="vbtn soft" id="h_t">' + icon('languages', 20) + '自己打字翻譯</button>');
    const draw = () => { $('#h_b', c).innerHTML = L[s.k][1].map((p, i) => '<button class="tk" data-p="' + i + '"><span class="grow"><b>' + esc(p[0]) + '</b><small>' + esc(p[s.l === 'ja' ? 1 : 2]) + '</small></span>' + icon('chevron-right', 20) + '</button>').join(''); };
    draw(); if (ja) pick($('#h_l', c), (v) => { s.l = v; draw(); });
    $('#h_k', c).onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; s.k = +b.dataset.i; $('#h_k', c).querySelectorAll('button').forEach((q) => q.setAttribute('aria-pressed', q === b)); draw(); };
    $('#h_b', c).onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { const p = L[s.k][1][+b.dataset.p]; big(p[s.l === 'ja' ? 1 : 2], p[0], s.l, () => T.phrases(o)); } };
    $('#h_t', c).onclick = () => T.translate(o);
  };

  /* ---------- 翻譯：後端用 Google 翻譯；失敗或沒設定後端就改開 Google 翻譯 ---------- */
  T.translate = async function (o) {
    const ls = X.langs(o.d.country), s = (st.tr = st.tr || { q: '', r: '' }), zh = 'zh-TW', dirs = ls.flatMap(([k, n]) => [[zh + '>' + k, '中文 → ' + n], [k + '>' + zh, n + ' → 中文']]); if (!dirs.some((d) => d[0] === s.d)) { s.d = dirs[0][0]; s.r = ''; }
    const old = (await TH.meta.get('trlog', [])) || [];
    const c = open(top('翻譯') + '<div class="vchips" id="t_d">' + dirs.map((d) => '<button data-v="' + d[0] + '" aria-pressed="' + (d[0] === s.d) + '">' + d[1] + '</button>').join('') + '</div><label class="f"><span>要翻譯的字</span><textarea id="t_q" maxlength="2000" placeholder="例如 請問這個有減糖的嗎？">' + esc(s.q) + '</textarea></label><button class="vbtn main" id="t_go">翻譯</button><div id="t_r"></div>' +
      ext('https://translate.google.com/?sl=auto&tl=zh-TW&op=images', '拍菜單、招牌翻譯', 'camera') + '<button class="vbtn soft" id="t_p">' + icon('message-circle', 20) + '常用句，沒網路也能用</button><div id="t_o"></div><p class="cap">字會送到 Google 翻譯，不要貼訂單編號或密碼。</p>');
    const q = $('#t_q', c), R = $('#t_r', c), sl = () => s.d.split('>')[0], tl = () => s.d.split('>')[1];
    const show = () => { R.innerHTML = s.r ? '<div class="vcard pad"><p class="tr">' + esc(s.r) + '</p></div><div class="two" style="margin-top:12px"><button class="vbtn soft" id="t_b">' + icon('maximize-2', 20) + '放大給對方看</button><button class="vbtn soft" id="t_s">' + icon('volume-2', 20) + '唸出來</button></div>' : ''; if (s.r) { $('#t_b', c).onclick = () => big(s.r, s.q, tl(), () => T.translate(o)); $('#t_s', c).onclick = () => say(s.r, tl()); } };
    const hist = () => { $('#t_o', c).innerHTML = old.length ? '<h2 class="sec">翻過的</h2><div class="vcard rows">' + old.slice(0, 6).map((x, i) => '<button class="tk" data-h="' + i + '"><span class="grow"><b>' + esc(x.q) + '</b><small>' + esc(x.r) + '</small></span></button>').join('') + '</div>' : ''; };
    show(); hist(); q.oninput = () => { s.q = q.value; if (s.r) { s.r = ''; show(); } }; pick($('#t_d', c), (v) => { s.d = v; s.r = ''; show(); });
    $('#t_o', c).onclick = (e) => { const b = e.target.closest('[data-h]'); if (b) { const x = old[+b.dataset.h]; big(x.r, x.q, x.l, () => T.translate(o)); } };
    $('#t_p', c).onclick = () => T.phrases(o);
    $('#t_go', c).onclick = async (e) => {
      const text = q.value.trim(), b = e.currentTarget, d = s.d; if (!text) return TH.toast('先打要翻譯的字'); s.q = text; b.disabled = true; b.textContent = '翻譯中…';
      try { if (!navigator.onLine) throw new Error('off'); const r = (await TH.api('tools.tr', { text, sl: sl(), tl: tl() }, { ms: 15000 })).text; if (s.d !== d || q.value.trim() !== text) return; s.r = r; show(); old.unshift({ q: text, r, l: tl() }); old.splice(20); TH.meta.set('trlog', old); }
      catch (err) { R.innerHTML = '<p class="note amber">' + (navigator.onLine ? '這裡翻不出來，可以改用 Google 翻譯。' : '現在沒有網路。可以用常用句，或已經下載好的翻譯 App。') + '</p>' + (navigator.onLine ? ext(X.gtrans(sl(), tl(), text), '開 Google 翻譯', 'external-link') : ''); }
      finally { b.disabled = false; b.textContent = '翻譯'; }
    };
  };

  /* ---------- 匯率 ---------- */
  const CUR = { JPY: '日圓', KRW: '韓元', THB: '泰銖', VND: '越南盾', SGD: '新加坡幣', MYR: '馬幣', PHP: '披索', HKD: '港幣', EUR: '歐元', CZK: '捷克克朗', HUF: '匈牙利福林', CHF: '瑞士法郎', GBP: '英鎊', USD: '美元' };
  T.fx = async function (o) {
    const S = await TH.budget.load(o.id), fx = await TH.budget.rates(), m = await TH.meta.get('fx', null), s = (st.fx = st.fx || { n: '', fee: false, back: false }); if (!CUR[s.c]) s.c = CUR[S.local] ? S.local : 'JPY';
    const c = open(top('換算') + '<label class="f"><span>幣別</span><select id="x_c">' + Object.keys(CUR).filter((k) => fx[k]).map((k) => '<option value="' + k + '"' + (k === s.c ? ' selected' : '') + '>' + CUR[k] + '</option>').join('') + '</select></label><div id="x_w"></div><label class="f"><span id="x_l"></span><input id="x_n" type="number" inputmode="decimal" min="0" value="' + esc(s.n) + '"></label><p class="big sm" id="x_r"></p><div class="vchips" id="x_q"></div><label class="ln"><input type="checkbox" id="x_f"' + (s.fee ? ' checked' : '') + '><span>刷卡，加 1.5% 海外手續費</span></label><p class="cap" id="x_d"></p>');
    const f = (n, d) => Number(n).toLocaleString('zh-TW', { maximumFractionDigits: d });
    const draw = () => {
      const r = fx[s.c], n = +s.n || 0, un = CUR[s.c]; $('#x_l', c).textContent = s.back ? '台幣' : un;
      $('#x_r', c).textContent = n ? (s.back ? '約 ' + f(X.fromTwd(n, r), r < 1 ? 0 : 2) + ' ' + un : '約 NT$' + f(X.toTwd(n, r, s.fee), 0)) : '　';
      $('#x_q', c).innerHTML = (s.back ? [100, 500, 1000, 5000] : X.quick(r)).map((q) => '<button data-q="' + q + '">' + f(q, 0) + '</button>').join(''); $('#x_f', c).parentNode.hidden = s.back;
      $('#x_d', c).textContent = '1 ' + un + ' 約 ' + f(r, r < 1 ? 4 : 2) + ' 台幣。' + (m && m.day ? m.day.slice(5).replace('-', '/') + ' 的匯率' : '還沒連過網路，先用大概的匯率') + '，實際以銀行為準。';
    };
    const dir = () => { $('#x_w', c).innerHTML = seg('x_b', [['0', CUR[s.c] + '換台幣'], ['1', '台幣換' + CUR[s.c]]], s.back ? '1' : '0'); pick($('#x_b', c), (v) => { s.back = v === '1'; draw(); }); };
    dir(); draw(); $('#x_c', c).onchange = (e) => { s.c = e.target.value; dir(); draw(); }; $('#x_n', c).oninput = (e) => { s.n = e.target.value; draw(); }; $('#x_f', c).onchange = (e) => { s.fee = e.target.checked; draw(); };
    $('#x_q', c).onclick = (e) => { const b = e.target.closest('[data-q]'); if (b) { s.n = b.dataset.q; $('#x_n', c).value = s.n; draw(); } };
  };

  /* ---------- 查班次：日本開 Yahoo!路線情報（有月台和末班車），其他國家開 Google 地圖 ---------- */
  T.trains = function (o, pre) {
    pre = pre || {}; const ja = jp(o), now = new Date(), c0 = ctx(o), L = c0.rt.rows.map((r) => r.s.data), hotel = c0.hotel, i = c0.next ? L.indexOf(c0.next) : 0;
    const from = pre.from || (c0.live && c0.here) || (i > 0 ? L[i - 1] : c0.start) || L[0], to = pre.to || (i >= 0 && L[i]) || hotel || {}, at = Object.assign({ kind: 'dep' }, pre), date = pre.date || c0.date || DD.today();
    const names = [...new Set([c0.start, hotel].concat(L).filter(Boolean).map((x) => X.clean(nm(x))))];
    const c = open(top('查班次', ja ? '打開就有班次、月台和車資' : '用 Google 地圖查') + '<label class="f"><span>從哪裡</span><input type="text" id="r_f" list="r_l" value="' + esc(X.clean(nm(from))) + '"></label><button class="vbtn ghost" id="r_x">' + icon('arrow-up-down', 18) + '對調</button><label class="f"><span>到哪裡</span><input type="text" id="r_t" list="r_l" value="' + esc(X.clean(nm(to))) + '"></label><datalist id="r_l">' + names.map((n) => '<option value="' + esc(n) + '">').join('') + '</datalist>' +
      (ja ? seg('r_k', [['dep', '出發'], ['arr', '抵達'], ['last', '末班車']], at.kind) + '<div class="two" id="r_w"><label class="f"><span>日期</span><input type="date" id="r_d" value="' + esc(date) + '"></label><label class="f"><span>時間</span><input type="time" id="r_h" value="' + (pre.time || (c0.live ? hm(now) : c0.next && c0.nextOut ? c0.nextOut : '09:00')) + '"></label></div>' : '') + '<div id="r_g"></div>' + (ja ? '<p class="cap">用車站的日文名稱最準。找不到時會列出相近的站讓你選。</p>' : ''));
    const draw = () => { const f = $('#r_f', c).value.trim(), t = $('#r_t', c).value.trim(), g = X.gtransit(f, t), k = at.kind; if (ja) $('#r_h', c).parentNode.style.visibility = k === 'last' ? 'hidden' : ''; $('#r_g', c).innerHTML = !f || !t ? '<p class="cap">填好從哪裡、到哪裡</p>' : f === t ? '<p class="note amber">兩個地方一樣，改一下</p>' : (ja ? ext(X.yahoo(f, t, $('#r_d', c).value || date, k === 'last' ? hm(now) : $('#r_h', c).value, k, pre.noBus), k === 'last' ? '查末班車' : '查班次和月台', 'train-front', 'main') + '<div style="height:10px"></div>' : '') + ext(g, '用 Google 地圖看路線', 'map', ja ? 'soft' : 'main'); };
    $('.kit', c).addEventListener('input', draw); if (ja) pick($('#r_k', c), (v) => { at.kind = v; draw(); });
    $('#r_x', c).onclick = () => { const a = $('#r_f', c), b = $('#r_t', c), v = a.value; a.value = b.value; b.value = v; draw(); }; draw();
  };

  /* ---------- 集合點（一天一筆，大家都看得到） ---------- */
  const meetOf = async (o, day) => (await TH.docs.list('meet', { trip: o.id })).find((x) => x.data.day === day);
  const meetTxt = (x) => '集合：' + (x.time ? x.time + ' ' : '') + x.name + (x.note ? '（' + x.note + '）' : '') + '\n' + mapUrl(x);
  T.meet = async function (o, day) {
    const m = await meetOf(o, day), x = (m && m.data) || {}, L = o.stops.filter((s) => s.data.day === day).sort((a, b) => a.data.order - b.data.order).map((s) => s.data); let at = x.lat != null ? { lat: x.lat, lng: x.lng } : null;
    if (!o.edit) return m ? T.meetCard(o, m) : TH.toast('這天還沒設定集合點');
    const c = open(top('集合點', 'Day ' + day + '，同行的人今天頁都會看到') + '<label class="f"><span>在哪裡集合</span><input type="text" id="m_n" value="' + esc(x.name || '') + '" placeholder="例如 高松站中央口"></label><div class="vchips" id="m_s">' + L.map((s, i) => '<button data-i="' + i + '">' + esc(s.name) + '</button>').join('') + '<button data-i="me">我現在的位置</button></div><p class="cap" id="m_p"></p><label class="f"><span>幾點</span><input type="time" id="m_t" value="' + esc(x.time || '') + '"></label><label class="f"><span>補充</span><input type="text" id="m_o" maxlength="60" value="' + esc(x.note || '') + '" placeholder="例如 在大時鐘下面"></label><button class="vbtn main" id="m_ok">儲存</button>' + (m ? '<button class="vbtn ghost bad" id="m_x">取消這次集合</button>' : ''));
    const n = $('#m_n', c), p = () => ($('#m_p', c).textContent = at ? '導航會帶到這個位置' : '導航會用名稱找'); p(); n.oninput = () => { at = null; p(); };
    $('#m_s', c).onclick = async (e) => { const b = e.target.closest('[data-i]'); if (!b) return; if (b.dataset.i !== 'me') { const s = L[+b.dataset.i]; n.value = s.name; at = D.located(s) ? { lat: s.lat, lng: s.lng } : null; return p(); } $('#m_p', c).textContent = '定位中…'; try { at = await where(); if (!n.value.trim()) n.value = '我現在的位置'; } catch (err) { TH.toast('拿不到位置，請打開定位權限'); } p(); };
    $('#m_ok', c).onclick = async () => { const d = { day, name: n.value.trim(), time: $('#m_t', c).value, note: $('#m_o', c).value.trim(), lat: at ? at.lat : null, lng: at ? at.lng : null }; if (!d.name) return TH.toast('先填在哪裡集合'); if (m) await TH.docs.patch(m.id, d); else await TH.docs.save('meet', d, { trip: o.id }); TH.render(); T.meetCard(o, { data: d }); };
    if (m) $('#m_x', c).onclick = async () => { await TH.docs.remove(m.id); TH.sheet.close(); TH.render(); };
  };
  T.meetCard = (o, m) => open(top(esc(m.data.name), esc([m.data.time && m.data.time + ' 集合', m.data.note].filter(Boolean).join('，'))) + ext(mapUrl(m.data), '帶我去', 'navigation', 'main') + ext(X.line(meetTxt(m.data)), '傳到 LINE', 'send'));

  /* ---------- 傳位置 ---------- */
  T.share = async function () {
    const c = open(top('傳我的位置') + '<div id="w_b"><p class="cap">定位中…</p></div>'), b = $('#w_b', c), fail = () => { b.innerHTML = '<p class="note amber">拿不到位置。到手機設定打開定位，或在 Google 地圖長按自己的位置再分享。</p>' + ext('https://www.google.com/maps', '打開 Google 地圖', 'map'); };
    try { const p = await where(), url = mapUrl(p), txt = '我在這裡：' + url; if (!b.isConnected) return; b.innerHTML = '<div class="col">' + ext(X.line(txt), '傳到 LINE', 'send', 'main') + (navigator.share ? '<button class="vbtn soft" id="w_s">用其他 App 傳</button>' : '') + ext(url, '先看地圖上對不對', 'map') + '</div><p class="cap">只傳現在這一刻的位置，不會一直追蹤。</p>'; const s = $('#w_s', b); if (s) s.onclick = () => navigator.share({ text: txt }).catch(() => {}); } catch (e) { if (b.isConnected) fail(); }
  };

  /* ---------- 退稅、行李、帶回台灣 ---------- */
  T.rules = function (o, key) {
    const L = X.rules(o.d.country), tax = L.some((r) => r.key === 'tax'); if (!L.length) return TH.toast('台灣旅行用不到');
    const c = open(top('退稅和行李') + seg('u_k', L.map((r) => [r.key, r.title]), key || L[0].key) + '<div id="u_b"></div>' + (tax ? '' : '<p class="cap">' + esc(o.d.country || '這個國家') + '的退稅規定還沒整理，不先猜。結帳時問店家，退稅單要在機場蓋章。</p>'));
    const draw = (k) => { const r = L.find((x) => x.key === k); $('#u_b', c).innerHTML = '<ul class="ul">' + r.L.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul><p class="cap srcs">資料來源：' + r.src.map((s) => '<a target="_blank" rel="noopener" href="' + esc(s[1]) + '">' + esc(s[0]) + '</a>').join('、') + '（' + r.checkedAt.replace(/-/g, '/') + ' 查）</p>' + (X.stale(r, DD.today()) ? '<p class="note amber">超過半年沒重查了，出發前到官網再看一次。</p>' : ''); };
    pick($('#u_k', c), draw); draw(key || L[0].key);
  };

  /* ---------- 截圖收納：圖檔跟票面一樣存成私人檔案，看過就留在手機 ---------- */
  T.shots = async function (o) {
    const s = (st.sh = st.sh || { k: '' }), all = (await TH.docs.list('shot', { trip: o.id })).sort((a, b) => (b.data.at || 0) - (a.data.at || 0)), ks = X.SHOT.filter((k) => all.some((x) => x.data.cat === k)); if (s.k && !ks.includes(s.k)) s.k = '';
    const L = all.filter((x) => !s.k || x.data.cat === s.k);
    const c = open(top('截圖', '限動、菜單、交通資訊，收在同一個地方') + (o.edit ? '<label class="vbtn main filebtn">' + icon('images', 20) + '加截圖<input type="file" id="s_u" accept="image/*" multiple hidden></label>' : '') + (ks.length > 1 ? '<div class="vchips" id="s_k">' + [''].concat(ks).map((k) => '<button data-v="' + k + '" aria-pressed="' + (k === s.k) + '">' + (k || '全部') + '</button>').join('') + '</div>' : '') + (L.length ? '<div class="sg">' + L.map((x) => '<button data-s="' + x.id + '" aria-label="' + esc(x.data.note || x.data.cat) + '"><span class="im"></span><small>' + esc(x.data.note || x.data.cat) + '</small></button>').join('') + '</div>' : '<p class="cap mid none">還沒有截圖</p>'));
    if (ks.length > 1) pick($('#s_k', c), (v) => { s.k = v; T.shots(o); });
    c.querySelectorAll('[data-s]').forEach(async (b) => { const x = L.find((q) => q.id === b.dataset.s); b.onclick = () => T.shot(o, x.id); try { const u = await DD.file(x, x.data.files[0]); b.querySelector('.im').innerHTML = '<img alt="" src="' + esc(u) + '">'; } catch (e) { b.querySelector('.im').textContent = o.edit ? '連上網路再看' : '只有能編輯的人看得到'; } });
    const u = $('#s_u', c); if (u) u.onchange = async (e) => {
      const fs = [...e.target.files]; if (!fs.length) return; let last = null, bad = 0;
      for (const f of fs) { try { const url = await TH.shrinkImage(f, 1600); last = await TH.docs.save('shot', { cat: s.k || '其他', note: '', files: [url], at: TH.now(), by: (o.me && o.me.data.name) || '' }, { trip: o.id }); } catch (err) { bad++; } }
      if (bad) TH.toast(bad + ' 張讀不到，其他的已經加好'); if (fs.length === 1 && last) T.shot(o, last.id); else T.shots(o);
    };
  };
  T.shot = async function (o, id) {
    const x = await TH.docs.get(id); if (!x || x.deleted) return T.shots(o); let u = ''; try { u = await DD.file(x, x.data.files[0]); } catch (e) { /* 沒網路 */ }
    const c = open((u ? '<img class="fullshot" alt="截圖" src="' + esc(u) + '">' : '<p class="note amber">連上網路再看</p>') + (o.edit ? '<div class="vchips" id="q_k">' + X.SHOT.map((k) => '<button data-v="' + k + '" aria-pressed="' + (k === x.data.cat) + '">' + k + '</button>').join('') + '</div><label class="f"><span>備註</span><input type="text" id="q_n" maxlength="80" value="' + esc(x.data.note || '') + '" placeholder="例如 機場巴士時刻"></label><button class="vbtn main" id="q_ok">儲存</button><button class="vbtn ghost bad" id="q_x">刪除</button>' : '<p class="mid">' + esc(x.data.note || x.data.cat) + '</p>') + '<button class="vbtn ghost" id="q_b">' + icon('arrow-left', 18) + '回截圖</button>');
    $('#q_b', c).onclick = () => T.shots(o); if (!o.edit) return; let cat = x.data.cat; pick($('#q_k', c), (v) => (cat = v));
    $('#q_ok', c).onclick = async () => { await TH.docs.patch(id, { cat, note: $('#q_n', c).value.trim() }); T.shots(o); };
    $('#q_x', c).onclick = async () => { if (!confirm('刪除這張截圖？')) return; await TH.docs.remove(id); T.shots(o); };
  };

  /* ---------- 天氣和雨天備案 ---------- */
  /** 一個位置格一天的逐時預報，1 小時內不重查，沒網路用上次的 */
  async function hourly(cell) {
    const k = 'wh:' + cell, c = await TH.meta.get(k), [lat, lng] = cell.split(',');
    if (navigator.onLine && (!c || TH.now() - c.at > 36e5)) try {
      const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lng + '&hourly=temperature_2m,precipitation_probability,precipitation,weather_code&timezone=auto&forecast_days=7'), j = await r.json();
      if (j.hourly) { const n = { at: TH.now(), h: j.hourly }; await TH.meta.set(k, n); return n; }
    } catch (e) { /* 用上次的 */ }
    return c || null;
  }
  const sky = (c) => (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snowflake' : c >= 51 ? 'cloud-rain' : c >= 3 ? 'cloud' : c === 2 ? 'cloud-sun' : 'sun';
  const H2 = (h) => (h === 0 ? '半夜 12' : h) + ' 點';
  async function weather(o, x, el, me) {
    const ahead = Math.round((Date.parse(x.date) - Date.parse(DD.today())) / 864e5); if (!(ahead >= 0 && ahead <= 5)) return (el.hidden = true);
    const from = x.live ? new Date().getHours() : 8, n = x.live ? 12 : 14, L = me ? Array.from({ length: n }, (_, i) => ({ h: from + i, p: me })) : X.where(x.rt.rows, x.start, x.hotel, from, n), data = {}; let at = 0;
    for (const c of [...new Set(L.map((q) => X.cell(q.p)))].slice(0, 4)) { const r = await hourly(c); if (r) { data[c] = r.h; at = at ? Math.min(at, r.at) : r.at; } }
    const H = X.hours(L, x.date, data); if (!el.isConnected) return; if (!H.length) return (el.hidden = true); 
    const R = X.rain(H), near = (p) => (p === me ? '你現在的位置' : p === x.hotel || p === x.start ? '住宿' : (p.area || '').split('・')[0] || p.name); let pv = '';
    el.innerHTML = '<div class="btw"><h2>' + (x.live ? '接下來的天氣' : '這天的天氣') + '</h2>' + (x.live && !me ? '<button class="icb s" data-here aria-label="用我現在的位置">' + icon('locate', 20) + '</button>' : '') + '</div>' + (R ? '<p class="wr">' + icon('umbrella', 18) + (R.n > 1 ? H2(R.from) + '到 ' + H2(R.to) : H2(R.from)) + '可能下雨' + (R.max ? '，機率最高 ' + R.max + '%' : '') + '，帶傘</p>' : '<p class="cap">應該不會下雨</p>') +
      '<div class="wx">' + H.map((q) => { const c = X.cell(q.p), w = c !== pv ? near(q.p) : ''; pv = c; return '<div class="' + (q.wet ? 'wet' : '') + '"><i>' + esc(w) + '</i><small>' + q.h + ' 點</small>' + icon(sky(q.code), 22) + '<b>' + q.t + '°</b><small>' + (q.pr == null ? '' : q.pr + '%') + '</small></div>'; }).join('') + '</div>' + (R && !me ? '<button class="vbtn soft" data-wet>' + icon('umbrella', 20) + '看雨天備案</button>' : '') + '<p class="cap">Open-Meteo，' + hm(new Date(at)) + ' 更新</p>';
    const h = $('[data-here]', el), w = $('[data-wet]', el); if (w) w.onclick = () => T.wet(o, x);
    if (h) h.onclick = async () => { h.disabled = true; try { await weather(o, x, el, await where()); } catch (e) { TH.toast('拿不到位置，請打開定位權限'); h.disabled = false; } };
  }
  T.wet = async function (o, x) {
    const tax = window.TH_TAX, cat = (d) => tax.catOf(d.cat, d.name), mins = new Date().getHours() * 60 + new Date().getMinutes(), rows = x.rt.rows.filter((r) => !x.live || r.leave > mins), P = X.wetPlan(rows, o.places, o.stops.map((s) => s.data), cat);
    open(top('雨天備案', P.length ? '這些地方會淋到雨，附近可以換成室內的' : '') + (P.length ? P.map((r, i) => { const d = r.s.data, m = (d.more || []).filter((q) => q.x).slice(0, 2); return '<section class="vcard pad"><h2>' + esc(d.name) + '</h2>' + r.alt.map((a) => '<div class="btw alt1"><span><b>' + esc(a.q.data.name) + '</b><small class="cap">收藏裡的，直線 ' + a.km.toFixed(1) + ' 公里</small></span><a class="icb s" target="_blank" rel="noopener" aria-label="導航" href="' + esc(DD.nav(a.q.data, null, a.km < 1.2)) + '">' + icon('navigation', 20) + '</a></div>').join('') + m.map((q) => '<p class="cap"><b>' + esc(q.name) + '</b>　' + esc(q.x) + '</p>').join('') + ext('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('室內景點 博物館 商場 ' + nm(d)), '找附近室內的地方', 'search') + '</section>'; }).join('') : '<p class="mid none">剩下的行程都在室內</p>') + (P.length ? '<button class="vbtn main" id="v_p">' + icon('shuffle', 20) + '去改行程</button>' : ''), (c) => { const b = $('#v_p', c); if (b) b.onclick = () => { TH.sheet.close(); TH.go('#/plan/' + o.id + '/' + x.day); }; });
  };

  /* ---------- 今天頁的位置 ---------- */
  let cur = null;
  /** 今天頁現在的狀態。不是從今天頁打開時（行前準備），自己算第一天 */
  function ctx(o) {
    if (cur && cur.id === o.id) return cur.x;
    const day = Math.min(o.n, Math.max(1, DD.dayOfDate(o.d, DD.today()) || 1)), dy = DD.day(o, day); return { day, date: DD.dateIso(o.d, day), rt: DD.myRoute(o, dy), start: DD.startBase(o, day), hotel: DD.nights(o, day), live: false };
  }
  /** x＝{day, date, live, rt, next, here, nextOut, start, hotel} */
  T.today = async function (view, o, x) {
    cur = { id: o.id, x }; const A = $('#kt', view), B = $('#kb', view); if (!A || !B) return;
    const d = new Date(), mins = d.getHours() * 60 + d.getMinutes(), m = await meetOf(o, x.day), home = mins < 240 ? x.start : x.hotel, call = x.live ? X.lastCall(mins, x.here, home) : ''; if (!A.isConnected) return;
    A.innerHTML = (m && !(x.live && m.data.time && D.M(m.data.time) + 60 < mins) ? '<button class="vcard pad lnb mt" data-k="meet1">' + icon('users-round', 24) + '<span class="grow"><b>' + esc((m.data.time ? m.data.time + ' ' : '') + '集合') + '</b><small class="cap">' + esc([m.data.name, m.data.note].filter(Boolean).join('，')) + '</small></span>' + icon('chevron-right', 20) + '</button>' : '') +
      '<div class="act3 k4"><button data-k="translate">' + icon('languages', 20) + '翻譯</button><button data-k="trains">' + icon('train-front', 20) + '查班次</button><button data-k="meet">' + icon('users-round', 20) + '集合點</button><button data-k="all">' + icon('chevron-down', 20) + '更多工具</button></div>' + (call ? '<section class="vcard pad lc"><h2>' + icon('moon', 20) + '回' + esc(home.name) + '</h2><p class="' + (call === 'now' ? 'note amber' : 'cap') + '">' + (call === 'now' ? '很晚了，先確認末班車' : '晚上班次會變少，先看一下末班車') + '</p><div class="two"><a class="vbtn ' + (jp(o) ? 'soft' : 'main') + '" target="_blank" rel="noopener" href="' + esc(X.gtransit(null, home)) + '">' + icon('navigation', 20) + '從這裡回去</a>' + (jp(o) ? '<button class="vbtn main" data-k="last">' + icon('train-front', 20) + '查末班車</button>' : '') + '</div></section>' : '') + '<section class="vcard pad" id="kw"><p class="cap">讀天氣中…</p></section>';
    const K = [['translate', 'languages', '翻譯'], ['phrases', 'message-circle', '常用句'], ['trains', 'train-front', '查班次'], ['meet', 'users-round', '集合點'], ['share', 'send', '傳位置'], ['fx', 'arrow-left-right', '換算'], ['mine', 'lock', '我的票券'], ['coupon', 'tag', '優惠券'], ['shots', 'images', '截圖'], ['gift', 'gift', '給店員看'], ['notes', 'pencil', '筆記'], ['rules', 'luggage', '退稅行李']].filter((k) => k[0] !== 'rules' || X.rules(o.d.country).length);
    B.innerHTML = '<h2 class="sec">工具</h2><div class="tiles">' + K.map((k) => '<button data-k="' + k[0] + '">' + icon(k[1], 24) + k[2] + '</button>').join('') + '</div>';
    const prev = () => { const L = o.stops.filter((s) => s.data.day === x.day - 1).sort((a, b) => a.data.order - b.data.order); return L.length ? L[L.length - 1].data : { name: ' ' }; };   // 過了半夜：從昨天最後一站回去
    const go = { mine: () => TH.dd.mineKit((N) => N.all(o)), coupon: () => TH.dd.mineKit((N) => N.coupons(o)), notes: () => TH.dd.noteKit((N) => N.all(o)), meet: () => T.meet(o, x.day), meet1: () => (o.edit ? T.meetMenu(o, m, x.day) : T.meetCard(o, m)), share: () => T.share(), all: () => B.scrollIntoView({ behavior: 'smooth', block: 'center' }), last: () => T.trains(o, { kind: 'last', from: x.here || prev(), to: home }), gift: () => TH.go('#/explore/gift/t/' + o.id) };
    [A, B].forEach((q) => (q.onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) (go[b.dataset.k] || (() => T[b.dataset.k](o)))(); }));
    const w = $('#kw', A); if (x.date) weather(o, x, w).catch(() => (w.hidden = true)); else w.hidden = true;
  };
  T.meetMenu = (o, m, day) => { const c = T.meetCard(o, m), b = document.createElement('button'); b.className = 'vbtn ghost'; b.textContent = '改時間或地點'; b.onclick = () => T.meet(o, day); c.querySelector('.kit').append(b); };
  T.uber = X.uber;
})();
