/* 模組：手繪手帳（#/journal/<旅程>[/第幾天，空白＝整趟]）、素材庫（#/art）、照片變手繪（#/art/photo）
 * 手帳內容全部來自行程資料，圖來自素材庫；不放訂位代號、金額、成員名字。 */
(function () {
  'use strict';
  const { esc, icon } = TH, A = window.TH_ART, D = window.TH_DAY, DD = TH.dd, SERIF = '"Songti TC","Noto Serif TC","Noto Serif CJK TC",serif', SANS = '-apple-system,"PingFang TC","Noto Sans TC","Noto Sans CJK TC",sans-serif';
  const INK = '#3a342e', SUB = '#7b7267', LINE = '#b9ab97', PAPER = '#fbf7ee', RED = '#b5533c';
  const cache = {}, load = (u) => (cache[u] = cache[u] || new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { delete cache[u]; ok(null); }; i.src = u; }));
  const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

  function paper(g, W, H) {
    g.fillStyle = PAPER; g.fillRect(0, 0, W, H); const r = rng(11); g.fillStyle = 'rgba(120,96,60,.05)';
    for (let i = 0; i < (W * H) / 900; i++) g.fillRect(r() * W, r() * H, 1 + r() * 2, 1);
    g.strokeStyle = 'rgba(150,128,96,.35)'; g.lineWidth = 2; g.strokeRect(26, 26, W - 52, H - 52);
  }
  function lines(g, t, w, max) { // 中文逐字換行，超過就用刪節號
    const out = []; let s = ''; for (const c of String(t || '')) { if (g.measureText(s + c).width > w) { out.push(s); s = c; if (out.length === max) { out[max - 1] = out[max - 1].slice(0, -1) + '…'; return out; } } else s += c; } if (s) out.push(s); return out;
  }
  function text(g, t, x, y, o) { g.font = (o.b ? '700 ' : '400 ') + o.s + 'px ' + (o.f || SANS); g.fillStyle = o.c || INK; g.textAlign = o.a || 'left'; const l = o.w ? lines(g, t, o.w, o.max || 2) : [t]; l.forEach((q, i) => g.fillText(q, x, y + i * o.s * 1.35)); return l.length * o.s * 1.35; }
  function fit(g, im, x, y, w, h) { const k = Math.min(w / im.width, h / im.height), a = im.width * k, b = im.height * k; g.drawImage(im, x + (w - a) / 2, y + (h - b) / 2, a, b); }
  function wash(g, im, W, h) { // 水彩底圖，往下淡掉
    const c = document.createElement('canvas'); c.width = W; c.height = h; const q = c.getContext('2d'), k = Math.max(W / im.width, h / im.height); q.drawImage(im, (W - im.width * k) / 2, (h - im.height * k) * 0.4, im.width * k, im.height * k);
    q.globalCompositeOperation = 'destination-in'; const m = q.createLinearGradient(0, 0, 0, h); m.addColorStop(0, 'rgba(0,0,0,.95)'); m.addColorStop(0.5, 'rgba(0,0,0,.8)'); m.addColorStop(1, 'rgba(0,0,0,0)'); q.fillStyle = m; q.fillRect(0, 0, W, h); g.drawImage(c, 0, 0);
  }
  const name = (n) => TH.look.name(n)[0], pic = (x) => { const a = TH.look.art(x); return a ? load(A.url(a)) : Promise.resolve(null); };
  const dateTxt = (d, k) => { const i = DD.dateIso(d, k); if (!i) return ''; const t = new Date(i + 'T00:00:00'); return t.getMonth() + 1 + ' 月 ' + t.getDate() + ' 日（' + '日一二三四五六'[t.getDay()] + '）'; };

  /* 整趟、每天的畫法在 journalpages.js */
  const KIT = { load, paper, wash, date: dateTxt };
  /** 要買的：一家店一組，前面留勾選框，印出來可以用筆打勾 */
  async function shopPage(cv, o) {
    const W = 1080, G = {}, L = await TH.souvenir.of({ id: o.id, data: o.d }), bag = await load(A.url('financier-set')); L.forEach((x) => { const k = x.shop || (x.city ? x.city + '（店家還沒指定）' : '店家還沒指定'); (G[k] = G[k] || []).push(x); });
    const TOP = 330, RH = 118, ks = Object.keys(G), H = TOP + ks.reduce((n, k) => n + 84 + G[k].length * RH, 0) + (L.length ? 60 : 220); cv.width = W; cv.height = H; const g = cv.getContext('2d'); paper(g, W, H);
    if (bag) fit(g, bag, W - 300, 50, 220, 220); text(g, '購物清單', 90, 160, { s: 60, f: SERIF, b: 1 }); text(g, name(o.d.name) + '　' + L.length + ' 項', 92, 220, { s: 30, c: SUB, w: 640, max: 1 }); let y = TOP;
    ks.forEach((k) => {
      text(g, k, 90, y + 14, { s: 34, f: SERIF, b: 1, c: RED, w: W - 180, max: 1 }); y += 84;
      G[k].forEach((x) => {
        const cost = [x.qty ? '×' + x.qty : '', x.price].filter(Boolean).join('　'), sub = [x.local !== x.name ? x.local : '', (x.carry || []).join('、') || x.note].filter(Boolean).join('　');
        g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(92, y - 32, 38, 38); if (x.bought) { g.strokeStyle = RED; g.lineWidth = 6; g.beginPath(); g.moveTo(98, y - 14); g.lineTo(110, y); g.lineTo(134, y - 38); g.stroke(); }
        text(g, x.name, 158, y, { s: 34, b: 1, w: cost ? 560 : 820, max: 1 }); if (cost) text(g, cost, W - 90, y, { s: 28, c: INK, a: 'right' }); if (sub) text(g, sub, 158, y + 44, { s: 25, c: SUB, w: 820, max: 1 });
        g.strokeStyle = 'rgba(185,171,151,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(92, y + 66); g.lineTo(W - 90, y + 66); g.stroke(); y += RH;
      });
    });
    if (!L.length) text(g, '還沒有選要買的。到「伴手禮 › 名產庫」挑幾樣', W / 2, TOP + 80, { s: 32, c: SUB, a: 'center', w: W - 200 });
  }
  /** 拼貼封面：不同地方用曲線分割拼在一起，統一成米、深藍、朱紅三色。背景和景點都從這趟行程挑 */
  async function collage(cv, o) {
    const W = 1600, H = 1000, CR = '#efe0c2', NV = '#22384f', RD = '#b9473a', M = 22; cv.width = W; cv.height = H; const g = cv.getContext('2d'), uniq = (l) => [...new Set(l.filter(Boolean))];
    const st = o.stops.filter((s) => s.data.day).map((s) => s.data).sort((a, b) => (b.must ? 1 : 0) - (a.must ? 1 : 0)), txt = [o.d.name, o.d.city, o.d.country].join(' '), eu = /奧地利|德國|捷克|歐洲/.test(txt), ids = uniq(st.map((x) => TH.look.art(x)));
    const kr = /韓國|首爾/.test(txt), vn = /越南/.test(txt), spare = eu ? ['bg-lake-town', 'bg-red-roofs', 'bg-alps-valley'] : kr ? ['bg-seoul-palace', 'bg-maple-pavilion', 'bg-maple-garden'] : vn ? ['bg-hoi-an', 'bg-river', 'bg-bamboo'] : /-(10|11|12)-/.test(o.d.start || '') ? ['bg-maple-garden', 'bg-gion', 'bg-river', 'bg-bamboo'] : ['bg-river', 'bg-gion', 'bg-bamboo'], bgs = uniq(st.map((x) => TH.look.bg(x.name + ' ' + (x.area || ''))).concat([TH.look.bg(txt)], spare.map(A.url))).slice(0, 3);
    const front = uniq(ids.filter((i) => A.BY[i].cat === 'sight').concat(eu ? ['neuschwanstein', 'church-lake', 'clock-tower'] : kr || vn ? [] : ['pagoda', 'gate', 'castle'])).slice(0, 3), go = ids.find((i) => /boat|tram|train-red/.test(i)) || (vn ? 'boat' : 'train-red');
    const m = +(o.d.start || '').slice(5, 7), deco = m >= 10 && m <= 12 ? 'maple-leaf' : '', im = await Promise.all(bgs.concat(front.map(A.url), [A.url(go), deco ? A.url(deco) : 'img/art/none']).map((u) => (/none$/.test(u) ? null : load(u))));
    g.fillStyle = CR; g.fillRect(0, 0, W, H); const x1 = [W * 0.3, W * 0.4, W * 0.27, W * 0.36], x2 = [W * 0.7, W * 0.62, W * 0.76, W * 0.66];
    const edge = (x) => { g.bezierCurveTo(x[1], H * 0.28, x[2], H * 0.6, x[3], H - M); }, back = (x) => { g.lineTo(x[3], H - M); g.bezierCurveTo(x[2], H * 0.6, x[1], H * 0.28, x[0], M); };
    const panel = [() => { g.moveTo(M, M); g.lineTo(x1[0], M); edge(x1); g.lineTo(M, H - M); }, () => { g.moveTo(x1[0], M); g.lineTo(x2[0], M); edge(x2); back(x1); }, () => { g.moveTo(x2[0], M); g.lineTo(W - M, M); g.lineTo(W - M, H - M); back(x2); }], box = [[0, W * 0.42], [W * 0.24, W * 0.54], [W * 0.58, W * 0.42]], tint = ['rgba(239,205,150,.55)', 'rgba(226,150,110,.42)', 'rgba(70,100,130,.62)'];
    panel.forEach((f, i) => {
      g.save(); g.beginPath(); f(); g.closePath(); g.clip(); const b = im[i], [bx, bw] = box[i]; if (b) { const k = Math.max(bw / b.width, H / b.height); g.drawImage(b, bx + (bw - b.width * k) / 2, 0, b.width * k, b.height * k); }
      g.globalCompositeOperation = 'multiply'; g.fillStyle = tint[i]; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
      if (i === 0) { g.fillStyle = RD; g.globalAlpha = 0.92; g.beginPath(); g.arc(W * 0.2, H * 0.2, 150, 0, 7); g.fill(); g.globalAlpha = 1; g.save(); g.beginPath(); g.arc(W * 0.2, H * 0.2, 150, 0, 7); g.clip(); g.fillStyle = CR; for (let y = 0; y < 26; y++) for (let x = 0; x < 16; x++) { const px = W * 0.2 + 5 + x * 10, r = (x / 16) * 4.6; g.beginPath(); g.arc(px, H * 0.2 - 130 + y * 10, r, 0, 7); g.fill(); } g.restore(); }
      const h = g.createLinearGradient(0, H * 0.5, 0, H); h.addColorStop(0, 'rgba(34,56,79,0)'); h.addColorStop(1, 'rgba(34,56,79,.78)'); g.fillStyle = h; g.fillRect(0, 0, W, H); g.restore();
    });
    g.strokeStyle = CR; g.lineWidth = 7; [x1, x2].forEach((x) => { g.beginPath(); g.moveTo(x[0], M); edge(x); g.stroke(); });
    const stand = (q, cx, by, w, h) => { if (!q) return; const k = Math.min(w / q.width, h / q.height); g.drawImage(q, cx - (q.width * k) / 2, by - q.height * k, q.width * k, q.height * k); };
    stand(im[3], W * 0.17, H * 0.79, 380, 500); stand(im[5], W * 0.84, H * 0.75, 350, 540); stand(im[4], W * 0.5, H * 0.81, 430, 500);
    if (im[7]) { const n = [[60, 420, 80, 0.4], [W * 0.38, 80, 130, 0.9], [W * 0.49, 210, 70, 2.1], [W * 0.61, 70, 100, 3.4], [W * 0.88, 130, 90, 1.4], [W * 0.7, 330, 60, 5]]; n.forEach(([x, y, s, r]) => { g.save(); g.translate(x + s / 2, y + s / 2); g.rotate(r); fit(g, im[7], -s / 2, -s / 2, s, s); g.restore(); }); }
    // 下面的米色雲浪放標題，壓住接縫
    const wave = (dy, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); g.lineTo(0, H * 0.74 + dy); g.bezierCurveTo(W * 0.1, H * 0.7 + dy, W * 0.15, H * 0.84 + dy, W * 0.28, H * 0.8 + dy); g.bezierCurveTo(W * 0.4, H * 0.76 + dy, W * 0.46, H * 0.87 + dy, W * 0.6, H * 0.9 + dy); g.bezierCurveTo(W * 0.72, H * 0.925 + dy, W * 0.8, H * 0.99 + dy, W * 0.86, H + dy); g.lineTo(W * 0.86, H); g.closePath(); g.fill(); };
    wave(-16, NV); wave(4, CR); stand(im[6], W * 0.83, H * 0.965, 420, 190);
    g.fillStyle = NV; g.beginPath(); g.arc(W, H, 105, 0, 7); g.fill(); g.fillStyle = RD; g.beginPath(); g.arc(0, H, 74, 0, 7); g.fill();
    g.fillStyle = CR; g.fillRect(0, 0, W, M); g.fillRect(0, 0, M, H); g.fillRect(W - M, 0, M, H); g.fillRect(0, H - M, W, M);
    const r = rng(5); for (let i = 0; i < 9000; i++) { g.fillStyle = i % 2 ? 'rgba(255,244,220,.10)' : 'rgba(40,30,20,.08)'; g.fillRect(r() * W, r() * H, 2, 2); }
    text(g, name(o.d.name), 104, H * 0.895, { s: 50, f: SERIF, b: 1, c: NV, w: W * 0.42, max: 1 }); text(g, [o.d.start ? o.d.start.slice(0, 7).replace('-', '.') : '', o.n + ' 天', o.d.city].filter(Boolean).join('　'), 104, H * 0.942, { s: 28, c: RD, b: 1, w: W * 0.42, max: 1 });
  }
  async function saveImg(cv, fn, type) {
    const b = await new Promise((ok) => cv.toBlob(ok, type || 'image/jpeg', 0.92)), f = new File([b], fn, { type: b.type });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fn; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  async function journal(view, parts) {
    const id = parts[0], o = await DD.load(id); if (!o) { view.innerHTML = '<div class="empty">找不到這趟旅程</div>'; return; }
    let k = /^(cover|gift)$/.test(parts[1]) ? parts[1] : Math.min(+parts[1] || 0, o.n); TH.setTitle('手繪手帳', '#/trips/' + id);
    view.innerHTML = '<div class="v2 jr"><div class="dtabs"><button data-d="cover">封面</button><button data-d="0">整趟</button>' + Array.from({ length: o.n }, (_, i) => '<button data-d="' + (i + 1) + '">Day ' + (i + 1) + '</button>').join('') + '<button data-d="gift">購物清單</button></div><canvas id="jc" role="img" aria-label="手繪行程手帳"></canvas><div class="acts"><button class="vbtn main" id="jsave">' + icon('download', 20) + '存成圖片</button><button class="vbtn soft" id="jlib">看素材庫</button></div><p class="cap">行程改了，這張會跟著變。沒有圖的地方會列進素材庫的「待畫」。</p></div>';
    const cv = TH.$('#jc', view); let run = 0;
    const draw = async () => { const me = ++run; view.querySelectorAll('[data-d]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.d === String(k))); const t = document.createElement('canvas'); await (k === 'cover' ? collage(t, o) : k === 'gift' ? shopPage(t, o) : k ? TH.journalPages.day(t, o, k, KIT) : TH.journalPages.trip(t, o, KIT)); if (me !== run) return; cv.width = t.width; cv.height = t.height; cv.getContext('2d').drawImage(t, 0, 0); t.width = t.height = 0; cv.dataset.ready = k; };
    view.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { k = /^(cover|gift)$/.test(b.dataset.d) ? b.dataset.d : +b.dataset.d; history.replaceState(null, '', '#/journal/' + id + (k ? '/' + k : '')); draw(); }));
    TH.$('#jsave', view).onclick = () => saveImg(cv, name(o.d.name).replace(/[\\/:*?"<>|]/g, '') + (k === 'cover' ? ' 封面' : k === 'gift' ? ' 伴手禮' : k ? ' Day' + k : '') + '.jpg'); TH.$('#jlib', view).onclick = () => TH.go('#/art'); await draw();
  }

  async function library(view, at) {
    TH.setTitle('手繪素材庫', '#/me'); const docs = (await TH.docs.list('place')).concat(await TH.docs.list('stop')), miss = A.missing(docs.map((d) => d.data));
    const can = (await TH.settings.get('role')) !== 'viewer'; let cur = at || 'food'; const draw = () => {
      const l = A.LIST.filter((a) => a.cat === cur);
      view.innerHTML = '<div class="v2"><button class="vbtn soft" id="ph">' + icon('camera', 20) + '把照片變成手繪</button><div class="dtabs">' + A.CATS.concat([['flat', '扁平圖示']]).map((c) => '<button data-c="' + c[0] + '" aria-pressed="' + (c[0] === cur) + '">' + c[1] + '</button>').join('') + '</div><div class="artg' + (cur === 'background' ? ' wide' : '') + '">' + (cur === 'flat' ? window.TH_FLAT.LIST : l).map((a) => '<figure' + (cur !== 'flat' && can ? ' data-a="' + a.id + '" role="button" tabindex="0" style="cursor:pointer' + (a.off ? ';opacity:.45' : '') + '"' : '') + '>' + (cur === 'flat' ? window.TH_FLAT.svg(a.id, 72) : '<img loading="lazy" src="' + A.url(a.id) + '" alt="">') + '<figcaption>' + esc(a.zh) + (a.off ? '（不用）' : '') + (a.from ? '<small class="afr">照片：' + esc(a.from) + '</small>' : '') + '</figcaption></figure>').join('') + '</div>' + (cur === 'drawn' ? '<p class="cap">這些是從頭畫的，不會自動放進行程和卡片。想用哪張，點圖片填「用在哪些地方」，或在行程小卡按「換插圖」。</p>' : '') + (cur !== 'flat' && can ? '<p class="cap">點圖片可以改名、換分類、設定用在哪些地方</p>' : '') +
        '<section><h2 class="sec">待畫</h2><div class="vcard pad">' + (miss.length ? '<p class="cap">收藏或行程裡有，素材庫還沒有的。畫過一次之後就會一直沿用。</p>' + miss.map((m) => '<div class="list-item"><div class="grow"><b>' + esc(m.zh) + '</b><div class="muted small">' + esc(m.from.slice(0, 3).join('、')) + (m.from.length > 3 ? ' 等 ' + m.from.length + ' 個' : '') + '</div></div></div>').join('') + '<button class="vbtn soft" id="mc" style="margin-top:12px">複製清單給 Claude 畫</button>' : '<p class="cap">目前用到的都有了</p>') + '</div></section><p class="cap">都是用自己拍的照片或原創畫的，沒有用到網路上的圖。</p></div>';
      view.querySelectorAll('[data-a]').forEach((b) => (b.onclick = async () => { try { if (!TH.artEdit) await new Promise((ok, no) => { const e = document.createElement('script'); e.src = 'js/modules/artedit.js'; e.onload = ok; e.onerror = no; document.head.append(e); }); TH.artEdit(b.dataset.a, () => { cur = A.BY[b.dataset.a].cat; library(view, cur); }); } catch (e) { TH.toast('連上網路再試一次'); } }));
      view.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { cur = b.dataset.c; draw(); })); { const b = view.querySelector('.dtabs [aria-pressed=true]'), r = b.parentNode; r.scrollLeft = b.offsetLeft - (r.clientWidth - b.offsetWidth) / 2; } TH.$('#ph', view).onclick = () => TH.go('#/art/photo');
      const mc = TH.$('#mc', view); if (mc) mc.onclick = async () => { const t = '請幫旅遊 App 的素材庫補畫：' + miss.map((m) => m.zh).join('、'); try { await navigator.clipboard.writeText(t); TH.toast('已複製，貼給 Claude 就可以'); } catch (e) { prompt('複製這段', t); } };
    }; draw();
  }

  /** 照片變手繪：可以用手指把想留的東西圈起來，不圈就整張畫 */
  function photo(view) {
    TH.setTitle('照片變手繪', '#/art');
    view.innerHTML = '<div class="v2"><label class="vbtn main filebtn">' + icon('image', 20) + '選一張照片<input type="file" id="pf" accept="image/*" hidden></label><div id="pb" hidden><p class="cap" id="pt">想只留一樣東西，用手指沿著它圈一圈；不圈就整張畫。</p><div class="pntw" style="margin:12px 0"><canvas id="pc"></canvas></div><div class="dtabs" style="margin-bottom:12px"><button data-s="water" aria-pressed="true">水彩</button><button data-s="line" aria-pressed="false">淡彩鋼筆</button><button data-s="soft" aria-pressed="false">柔和</button></div><button class="vbtn main" id="pg">畫成手繪</button><div style="display:flex;gap:10px;margin-top:10px"><button class="vbtn soft" id="pr">重來</button><button class="vbtn soft" id="ps" disabled>存成圖片</button></div></div><p class="cap">在手機裡畫，照片不會傳出去。</p></div>';
    const $ = (i) => TH.$('#' + i, view), cv = $('pc'), g = cv.getContext('2d'); let img = null, pts = [], style = 'water', done = false, down = false;
    const show = () => { g.clearRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height); if (pts.length > 1) { g.strokeStyle = '#c2410c'; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (!down) g.closePath(); g.stroke(); } };
    const at = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) * cv.width) / r.width, ((e.clientY - r.top) * cv.height) / r.height]; };
    const reset = () => { pts = []; done = false; $('ps').disabled = true; $('pg').disabled = false; show(); };
    $('pf').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const u = await TH.shrinkImage(f, 900); img = await load(u); cv.width = img.width; cv.height = img.height; $('pb').hidden = false; reset(); };
    cv.onpointerdown = (e) => { if (!img || done) return; down = true; cv.setPointerCapture(e.pointerId); pts = [at(e)]; }; cv.onpointermove = (e) => { if (!down) return; pts.push(at(e)); show(); }; cv.onpointerup = cv.onpointercancel = () => { if (!down) return; down = false; if (pts.length < 12) pts = []; show(); };
    view.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { style = b.dataset.s; view.querySelectorAll('[data-s]').forEach((x) => x.setAttribute('aria-pressed', x === b)); if (done) go(); }));
    const go = () => {
      $('pg').disabled = true; $('pg').textContent = '畫圖中…'; const t = document.createElement('canvas'); t.width = cv.width; t.height = cv.height; const q = t.getContext('2d'); if (pts.length) { q.beginPath(); pts.forEach((p, i) => (i ? q.lineTo(p[0], p[1]) : q.moveTo(p[0], p[1]))); q.closePath(); q.clip(); } q.drawImage(img, 0, 0, t.width, t.height);
      const d = q.getImageData(0, 0, t.width, t.height), w = new Worker('js/lib/paint.js'), end = () => { w.terminate(); $('pg').textContent = '畫成手繪'; };
      w.onmessage = (e) => { g.clearRect(0, 0, cv.width, cv.height); g.putImageData(new ImageData(e.data.data, cv.width, cv.height), 0, 0); done = true; $('ps').disabled = false; cv.dataset.done = style; end(); }; w.onerror = () => { TH.toast('畫不出來，換一張小一點的照片試試'); $('pg').disabled = false; end(); };
      w.postMessage({ data: d.data, w: t.width, h: t.height, style });
    }; $('pg').onclick = go; $('pr').onclick = reset;
    $('ps').onclick = () => { let c = cv; if (pts.length) { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x = Math.max(0, Math.min(...xs) - 4), y = Math.max(0, Math.min(...ys) - 4), w = Math.min(cv.width - x, Math.max(...xs) - x + 4), h = Math.min(cv.height - y, Math.max(...ys) - y + 4); c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(cv, -x, -y); } saveImg(c, '手繪.png', 'image/png'); };
  }
  TH.register({ id: 'journal', title: '手繪手帳', tab: null, parent: 'trips', render: journal });
  TH.register({ id: 'art', title: '手繪素材庫', tab: null, parent: 'me', render: (v, p) => ((p || [])[0] === 'photo' ? photo(v) : library(v)) });
})();
