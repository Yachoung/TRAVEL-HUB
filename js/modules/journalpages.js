/* 手繪手帳的「整趟」和「每天」兩種頁面（使用者 2026-12-29：整趟要是每天的彙整，每天要詳細一點）。
 * 只用行程卡已經有的資料：備註、這裡做什麼（do）、導遊介紹（guide）、備案（more）、交通（move）。
 * 不放訂位代號、成員名字、大家寫的筆記。先量一次高度再畫，所以內容多長都不會被切掉。 */
(function () {
  'use strict';
  const D = window.TH_DAY, A = window.TH_ART, DD = TH.dd, P = (TH.journalPages = {}), W = 1080, MAX = 12e6;
  const SERIF = '"Songti TC","Noto Serif TC","Noto Serif CJK TC",serif', SANS = '-apple-system,"PingFang TC","Noto Sans TC","Noto Sans CJK TC",sans-serif';
  const INK = '#3a342e', SUB = '#6f665b', LINE = '#b9ab97', PAPER = '#fbf7ee', RED = '#b5533c', SOFT = '#f3ecdd';

  /** 換行：英文和數字不從中間斷開，標點不放在行首 */
  const HEAD = /[，。、；：！？）」』〉》・…～%)\].,!?:;]/, TAIL = /[（「『〈《([]$/;
  P.wrap = (width, t, w) => {
    const tk = String(t || '').match(/\n|[A-Za-z0-9À-ɏ][A-Za-z0-9À-ɏ:.,'’&\-]*|[\s\S]/g) || [], out = []; let s = '';
    const cut = (next) => { let m = ''; while (s && (HEAD.test((m || next)[0]) || TAIL.test(s)) && s.length > 1 && m.length < 3) { m = s.slice(-1) + m; s = s.slice(0, -1); } out.push(s.trimEnd()); s = m; };
    for (let c of tk) {
      if (c === '\n') { out.push(s); s = ''; continue; }
      if (c === ' ' && !s) continue;
      if (width(s + c) > w && s) cut(c);
      while (c.length > 1 && width(s + c) > w) { let n = c.length; while (n > 1 && width(s + c.slice(0, n)) > w) n--; out.push(s + c.slice(0, n)); s = ''; c = c.slice(n); }
      s += c;
    }
    if (s.trim()) out.push(s.trimEnd());
    const n = out.length, a = out[n - 2], z = out[n - 1]; if (n > 1 && z.length === 1 && /^[^\x00-\u02ff]{3}$/.test(a.slice(-3)) && !HEAD.test(a.slice(-2)[0])) { out[n - 2] = a.slice(0, -2); out[n - 1] = a.slice(-2) + z; }   // 最後一行不要只剩一個字
    return out;
  };
  /** 畫字，回傳用掉的高度。y 是這段字的上緣 */
  function text(g, t, x, y, o) {
    g.font = (o.b ? '700 ' : '400 ') + o.s + 'px ' + (o.f || SANS); g.fillStyle = o.c || INK; g.textAlign = o.a || 'left';
    let l = o.w ? P.wrap((q) => g.measureText(q).width, t, o.w) : [t]; const lh = Math.round(o.s * (o.lh || 1.45));
    if (o.max && l.length > o.max) { l = l.slice(0, o.max); let e = l[o.max - 1]; while (e.length > 1 && g.measureText(e + '…').width > o.w) e = e.slice(0, -1); l[o.max - 1] = e + '…'; }
    l.forEach((q, i) => g.fillText(q, x, y + i * lh + o.s * 1.05)); return l.length * lh;
  }
  const fit = (g, im, x, y, w, h) => { const k = Math.min(w / im.width, h / im.height), a = im.width * k, b = im.height * k; g.drawImage(im, x + (w - a) / 2, y + (h - b) / 2, a, b); };
  const dash = (g, x1, y1, x2, y2) => { g.save(); g.strokeStyle = LINE; g.lineWidth = 4; g.lineCap = 'round'; g.setLineDash([1, 13]); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.restore(); };
  const box = (g, x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  /** 量一次、再畫一次。太長（十幾天的旅程）就整張等比縮小，iPhone 的畫布有上限 */
  function paint(cv, H0, fn) {
    const m = document.createElement('canvas'); m.width = m.height = 1; const H = Math.ceil(fn(m.getContext('2d'), 0)), k = Math.min(1, Math.sqrt(MAX / (W * H)), 16000 / H);
    cv.width = Math.round(W * k); cv.height = Math.round(H * k); const g = cv.getContext('2d'); g.scale(k, k); H0(g, H); fn(g, H);
  }
  const clean = (n) => TH.look.name(n)[0], dur = (m) => (m >= 60 ? Math.floor(m / 60) + ' 小時' + (m % 60 ? ' ' + (m % 60) + ' 分' : '') : m + ' 分');
  /** 這張卡的圖：先用手繪素材，沒有才用同類的插畫 */
  P.art = (x, t) => { const a = TH.look.art(x); return a ? { u: A.url(a), own: 1 } : TH.look.kind(x) === 'sight' ? { u: TH.look.sceneOf(x, t) } : { u: '' }; };
  const pic = (g, p, x, y, w, h) => { if (p.own) return fit(g, p.im, x, y, w, h); const k = Math.max(w / p.im.width, h / p.im.height); g.save(); g.beginPath(); g.roundRect(x, y, w, h, 28); g.clip(); g.drawImage(p.im, x + (w - p.im.width * k) / 2, y + (h - p.im.height * k) / 2, p.im.width * k, p.im.height * k); g.restore(); };
  /** 沒有圖的：餐廳畫一個碗和筷子（不猜是哪道菜），其他寫第一個字 */
  function blank(g, x, cx, cy) {
    g.fillStyle = SOFT; g.beginPath(); g.arc(cx, cy, 84, 0, 7); g.fill(); if (TH.look.kind(x) !== 'food') return text(g, clean(x.name).slice(0, 1), cx, cy - 42, { s: 68, f: SERIF, b: 1, c: LINE, a: 'center' });
    g.save(); g.lineCap = g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = '#8a6a4a'; [[-4, -8, 46, -52], [12, -8, 58, -40]].forEach((p) => { g.beginPath(); g.moveTo(cx + p[0], cy + p[1]); g.lineTo(cx + p[2], cy + p[3]); g.stroke(); });
    g.lineWidth = 3; g.strokeStyle = INK; g.fillStyle = '#fffdf6'; g.beginPath(); g.ellipse(cx - 4, cy - 2, 40, 22, 0, Math.PI, 0); g.fill(); g.stroke();
    g.fillStyle = '#c9785f'; g.beginPath(); g.moveTo(cx - 54, cy - 2); g.lineTo(cx + 46, cy - 2); g.bezierCurveTo(cx + 44, cy + 34, cx + 20, cy + 48, cx - 4, cy + 48); g.bezierCurveTo(cx - 28, cy + 48, cx - 52, cy + 34, cx - 54, cy - 2); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.moveTo(cx - 20, cy + 52); g.lineTo(cx + 12, cy + 52); g.stroke(); g.restore();
  }
  /** 一句話特色 */
  P.gist = (x) => { const k = TH.look.kind(x), d = (x.do || []).map((q) => q.x); return x.meal === '早餐' ? '' : (x.guide && x.guide.hook) || (k === 'sight' && d.length ? d.slice(0, 2).join('；') : '') || x.note || d[0] || ''; };
  const legTxt = (l) => (l.set && l.note ? l.mode + '　' + l.note : l.mode + '　約 ' + dur(l.min)), far = (l) => l && !DD.isWalk(l) && (l.set || l.min >= 30);
  const book = (o, s) => (DD.booked(o, s.id) ? '已經訂好' : s.data.needBook && o.d.stage !== 'review' ? '要先訂' : '');
  const title = (g, bg, H, K) => { K.paper(g, W, H); if (bg) K.wash(g, bg, W, 440); };
  const split = (o, k, rt) => (DD.day(o, k).routes.length > 1 ? '這天有分開走，這裡畫的是「' + rt.name + '」這條' : '');

  /** 整趟：每天一段，當天所有的點、時間、長途交通、一句特色都列出來 */
  P.trip = async function (cv, o, K) {
    const bg = await K.load(TH.look.cover(o.d, o.stops)), days = [], used = {};
    for (let k = 1; k <= o.n; k++) {
      const rt = DD.myRoute(o, DD.day(o, k), ''), seen = {}, c = [];
      rt.rows.map((r, i) => ({ x: r.s.data, i })).sort((a, b) => (a.x.meal ? 1 : 0) - (b.x.meal ? 1 : 0) || (b.x.must ? 1 : 0) - (a.x.must ? 1 : 0)).forEach(({ x, i }) => { const p = P.art(x, o.d); if (p.u && !seen[p.u]) { seen[p.u] = 1; c.push(Object.assign(p, { i, m: x.meal ? 1 : 0, n: used[p.u] || 0 })); } });
      const pk = c.filter((p) => !p.m || c.length === 1).sort((a, b) => (a.n ? 1 : 0) - (b.n ? 1 : 0)).slice(0, 3); for (const p of pk) { p.im = await K.load(p.u); used[p.u] = 1; }
      days.push({ k, rt, pk: pk.filter((p) => p.im), LK: TH.look.day(o, k), bed: DD.nights(o, k) });
    }
    paint(cv, (g, H) => {
      title(g, bg, H, K); box(g, 130, 220, W - 260, 210, 26, 'rgba(251,247,238,.92)'); g.strokeStyle = LINE; g.lineWidth = 2; g.stroke();
    }, (g) => {
      text(g, clean(o.d.name), W / 2, 252, { s: 56, f: SERIF, b: 1, a: 'center', w: W - 320, max: 1 }); text(g, [o.n + ' 天', o.d.city].filter(Boolean).join('　'), W / 2, 344, { s: 32, c: SUB, a: 'center', w: W - 320, max: 1 });
      let y = 480;
      days.forEach((d, di) => {
        const rows = d.rt.rows, tw = d.pk.length ? 590 : 800; if (di) { dash(g, 80, y, W - 80, y); y += 44; }
        const h = text(g, 'DAY ' + d.k, 80, y, { s: 40, b: 1, c: RED }); text(g, K.date(o.d, d.k), 240, y + 6, { s: 32, c: SUB }); if (rows.length && d.rt.steps) text(g, '約 ' + d.rt.steps.toLocaleString() + ' 步', W - 80, y + 6, { s: 30, c: SUB, a: 'right' });
        y += h + 4; y += text(g, d.LK.title, 80, y, { s: 46, f: SERIF, b: 1, w: W - 160 }) + 14; const top = y, sp = split(o, d.k, d.rt); if (sp) y += text(g, sp, 80, y, { s: 28, c: SUB, w: tw + 110 }) + 8;
        rows.forEach((r) => {
          const x = r.s.data, b = book(o, r.s), s = P.gist(x);
          if (far(r.leg)) y += text(g, '↓ ' + legTxt(r.leg), 190, y, { s: 28, c: SUB, w: tw, max: 2 }) + 10;
          text(g, D.T(r.arrive), 80, y + 2, { s: 32, b: 1, c: x.must ? RED : SUB }); y += text(g, clean(x.name) + (b ? '（' + b + '）' : ''), 190, y, { s: 35, b: 1, w: tw });
          if (s) y += text(g, s, 190, y, { s: 29, c: SUB, w: tw, max: 2 }); y += 16;
        });
        if (!rows.length) y += text(g, '這天還沒有安排', 80, y, { s: 34, c: SUB }) + 16;
        if (d.bed && d.bed.name) y += text(g, '今晚住　' + clean(d.bed.name), 80, y + 4, { s: 31, b: 1, c: INK, w: tw + 110, max: 2 }) + 10;
        const n = Math.max(1, Math.min(d.pk.length, Math.floor((y - top + 30) / 230))), im = d.pk.slice(0, n).sort((a, b) => a.i - b.i);
        if (im.length) { y = Math.max(y, top + n * 210); const st = (y - top) / n; im.forEach((p, i) => pic(g, p, 805, top + st * i + (st - 180) / 2, 200, 180)); } y += 34;
      });
      return y + 50;
    });
  };

  /** 每天：左邊圖、右邊字。時間、停留、介紹、這裡做什麼、看點、小提醒、備案、怎麼去下一站 */
  P.day = async function (cv, o, k, K) {
    const rt = DD.myRoute(o, DD.day(o, k), ''), rows = rt.rows, LK = TH.look.day(o, k), E = DD.ends(o, k), bg = await K.load(LK.img), ps = await Promise.all(rows.map(async (r) => { const p = P.art(r.s.data, o.d); p.im = p.u ? await K.load(p.u) : null; return p; }));
    const X = 370, TW = 640, src = [...new Set(rows.flatMap((r) => ((r.s.data.guide || {}).src || []).concat(r.s.data.src || []).map((q) => q.name)).filter(Boolean))];
    paint(cv, (g, H) => {
      title(g, bg, H, K); box(g, 130, 200, W - 260, 230, 26, 'rgba(251,247,238,.92)'); g.strokeStyle = LINE; g.lineWidth = 2; g.stroke();
    }, (g, H) => {
      text(g, 'DAY ' + k + (K.date(o.d, k) ? '　' + K.date(o.d, k) : ''), W / 2, 226, { s: 32, c: RED, b: 1, a: 'center' });
      g.font = '700 50px ' + SERIF; const one = P.wrap((q) => g.measureText(q).width, LK.title, W - 340).length < 2; text(g, LK.title, W / 2, one ? 298 : 282, { s: one ? 50 : 42, f: SERIF, b: 1, a: 'center', w: W - 340, max: 2 });
      let y = 470; const S = [rows.length && E.start ? D.T(rt.start) + ' 從住宿出發' : '', rows.length ? rows.length + ' 個點' : '', rt.steps && rows.length ? '約 ' + rt.steps.toLocaleString() + ' 步' : ''].filter(Boolean).join('　・　');
      if (S) y += text(g, S, W / 2, y, { s: 30, c: SUB, a: 'center', w: W - 160 }); const sp = split(o, k, rt); if (sp) y += text(g, sp, W / 2, y + 4, { s: 28, c: SUB, a: 'center', w: W - 160 }); y += 30;
      const leg = (l) => { dash(g, 205, y + 4, 205, y + 44 + 10); y += Math.max(58, text(g, legTxt(l), X, y + 8, { s: 30, c: SUB, w: TW }) + 20) + 14; };
      rows.forEach((r, i) => {
        const x = r.s.data, G = x.guide || {}, p = ps[i], b = book(o, r.s), par = (t, q) => { if (t) y += text(g, t, X, y, Object.assign({ s: 31, w: TW }, q)) + 8; }; if (r.leg) leg(r.leg);
        const top = y; if (p.im) pic(g, p, 85, y + 6, 240, 200); else blank(g, x, 205, y + 100);
        const st = Number(x.stay) || 0, tm = D.T(r.arrive) + (st ? ' – ' + D.T(r.leave) : ''); text(g, tm, X, y, { s: 34, b: 1, c: x.must ? RED : SUB }); const tx = g.measureText(tm).width; text(g, [r.fixed ? '' : '左右', st ? '停留 ' + dur(st) : '', x.must ? '必去' : '', b].filter(Boolean).join('・'), X + tx + 22, y + 4, { s: 28, c: x.must ? RED : SUB }); y += 54;
        y += text(g, clean(x.name), X, y, { s: 45, f: SERIF, b: 1, w: TW }); if (x.ja && [...x.ja].filter((c) => c !== ' ' && !x.name.includes(c)).length > 1) y += text(g, x.ja, X, y, { s: 27, c: SUB, w: TW, max: 2 }); y += 6;
        par(G.hook, { s: 33, f: SERIF, b: 1, c: RED }); par(x.note); par(G.open, { c: SUB });
        (x.do || []).forEach((q) => { box(g, X, y + 3, 42, 42, 21, '#e9dcc4'); text(g, q.t || '看', X + 21, y + 6, { s: 25, b: 1, a: 'center' }); y += text(g, q.x + (q.min ? '（約 ' + q.min + ' 分）' : ''), X + 58, y, { s: 31, w: TW - 58 }) + 8; });
        (G.stops || []).forEach((q, n) => { y += 4; y += text(g, n + 1 + '. ' + q.h, X, y, { s: 32, b: 1, w: TW }); y += text(g, q.x, X, y, { s: 30, c: SUB, w: TW }) + 8; });
        const card = (h, t) => { const m = document.createElement('canvas').getContext('2d'), hh = text(m, t, 0, 0, { s: 29, w: TW - 48 }) + 74; y += 6; box(g, X, y, TW, hh, 18, SOFT); text(g, h, X + 24, y + 14, { s: 28, b: 1, c: RED }); text(g, t, X + 24, y + 56, { s: 29, w: TW - 48 }); y += hh + 10; };
        if (G.tip) card('小提醒', G.tip); if ((x.more || []).length) card('想換或時間多的話', x.more.map((q) => q.name + (q.x ? '：' + q.x : '')).join('\n'));
        y = Math.max(y, top + 216); if (i < rows.length - 1 || rt.back) dash(g, 205, top + 226, 205, y + 8); y += 18;
      });
      if (!rows.length) y += text(g, '這天還沒有安排', W / 2, y + 60, { s: 34, c: SUB, a: 'center' }) + 160;
      if (rt.back) leg(rt.back);
      const end = rows.length && E.end && E.end.name; if (end) { box(g, 80, y + 6, W - 160, 84, 20, SOFT); text(g, D.T(rt.end) + '　' + (E.start && !E.swap ? '回到 ' : '今晚住 ') + clean(end), W / 2, y + 24, { s: 32, b: 1, a: 'center', w: W - 220, max: 1 }); y += 110; }
      if (src.length) y += text(g, '介紹整理自：' + src.join('、') + '。時間和票價出發前再確認一次。', 90, y + 10, { s: 25, c: SUB, w: W - 180 }) + 10;
      return y + 60;
    });
  };
})();
