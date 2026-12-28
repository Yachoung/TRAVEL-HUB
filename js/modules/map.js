/* 模組：我去過哪裡（世界足跡地圖）。#/map、#/map/J（日本）、#/map/T（台灣）。計算在 js/lib/footprint.js，離線也能看。 */
(function () {
  'use strict';
  const { esc, icon } = TH, F = window.TH_FOOT, M = (TH.map = {});
  const TABS = [['W', '世界'], ['J', '日本'], ['T', '台灣']], ST = { been: '去過', plan: '已計畫', want: '想去' };
  /* 世界地圖在手機上很小，讓人選一洲放大：[名稱, 經度西, 緯度南, 東, 北] */
  const VIEW = [['全世界'], ['亞洲', 66, -11, 150, 54], ['歐洲', -13, 34, 42, 66], ['美洲', -168, -56, -32, 74], ['大洋洲', 110, -48, 180, 2], ['非洲', -20, -36, 55, 38]];
  const S = { year: '', who: '', view: 0 };
  async function load() {
    const [trips, stops, places, visits, members] = await Promise.all(['trip', 'stop', 'place', 'visit', 'member'].map((k) => TH.docs.list(k)));
    return { trips, stops, places, visits, members, albums: ((await TH.meta.get('foot:spots')) || {}).a || [], today: TH.dd.today() };
  }
  /** 相簿的照片位置（約 1 公里一格，只有張數）：存在手機，每天在背景更新一次；有變就回 true */
  let busy = null;
  M.spots = () => (busy = busy || (async () => {
    try {
      const old = await TH.meta.get('foot:spots'); if (old && TH.now() - old.at < 6 * 36e5) return false;
      let a = [], from = 0; for (let i = 0; i < 12; i++) { const r = await TH.api('album.spots', { nas: 1, from }); a = a.concat(r.albums); if (r.next == null) break; from = r.next; }
      await TH.meta.set('foot:spots', { at: TH.now(), a }); return JSON.stringify(a) !== JSON.stringify((old || {}).a || []);
    } catch (e) { return false; } finally { busy = null; }
  })());
  function svg(k, r, o) {
    const m = F.G[k]; let vb = [0, 0, m.w, m.h];
    if (k === 'W' && o.view) { const v = VIEW[o.view], a = F.xy(m, v[4], v[1]), b = F.xy(m, v[2], v[3]); vb = [a[0], a[1], b[0] - a[0], b[1] - a[1]]; }
    const sw = vb[2] / 360, box = (m.in || []).map((b) => '<rect x="' + (b[4] - 10) + '" y="' + (b[5] - 10) + '" width="' + ((b[2] - b[0]) * m.p[3] * m.p[2] * b[6] + 20) + '" height="' + ((b[3] - b[1]) * m.p[2] * b[6] + 20) + '" rx="8" class="ins"/>').join('');
    return '<svg class="fmap' + (o.over ? ' soft' : '') + '" viewBox="' + vb.map((x) => x.toFixed(1)).join(' ') + '" role="img" aria-label="' + esc(o.label) + '" style="--sw:' + (sw * (k === 'W' ? .5 : .7)).toFixed(2) + '">' + box +
      m.r.map((x) => '<path' + (o.tap ? ' data-r="' + x[0] + '"' : '') + ' class="' + ((r[x[0]] || {}).st || '') + '" d="' + (((r[x[0]] || {}).parts || []).length ? x[2].filter((p, i) => r[x[0]].parts.includes(i)) : x[2]).map((p) => 'M' + p.join(' ') + 'Z').join('') + '"/>' + (((r[x[0]] || {}).parts || []).length ? '<path' + (o.tap ? ' data-r="' + x[0] + '"' : '') + ' class="" d="' + x[2].filter((p, i) => !r[x[0]].parts.includes(i)).map((p) => 'M' + p.join(' ') + 'Z').join('') + '"/>' : '')).join('') + (o.over || '') + '</svg>';
  }
  const n = (r, st) => F.prefs(r, st);   // 北海道分區，但只算 1 個都道府縣
  /** 首頁的小卡片：還沒有任何紀錄就不顯示 */
  M.card = async function () {
    /* 每次開首頁都重算一遍，旅程多了會很慢（64 趟約 5 秒，2026-12-28 審查 B2）：資料沒變就用上次的 */
    const D = await load(), sp = await TH.meta.get('foot:spots'), sig = [TH.VERSION, D.today, (sp || {}).at || 0].concat(['trips', 'stops', 'places', 'visits', 'members'].map((k) => D[k].length + ':' + hash(D[k].map((d) => d.id + d.v + d.updated).join()))).join('|');
    const hit = await TH.meta.get('foot:card'); if (hit && hit.sig === sig) return hit.h;
    /* 改了一個景點就要重畫，但每個座標在哪一國不用重算 */
    if (hit && hit.at && hit.ver === TH.VERSION && !F.memo.size) hit.at.forEach((x) => F.memo.set(x[0], x[1]));
    const h = cardOf(F.collect(D)); await TH.meta.set('foot:card', { sig, h, ver: TH.VERSION, at: [...F.memo].slice(-20000) }); return h;
  };
  const hash = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; };
  const cardOf = (r) => {
    const c = n(r.W, 'been'); if (!c) return '';
    return '<button class="vcard fcard" data-map>' + svg('W', r.W, { label: '世界地圖，去過 ' + c + ' 個國家' }) + '<span class="btw"><span><b>我去過哪裡</b><small>' + c + ' 個國家' + (n(r.J, 'been') ? '，日本 ' + n(r.J, 'been') + ' 個都道府縣' : '') + '</small></span>' + icon('chevron-right', 20) + '</span></button>';
  };
  /* 市區町村輪廓（壓縮後約 160 KB）：打開日本地圖才載入，之後離線也有 */
  let geo = null;
  const cities = () => (F.C ? Promise.resolve() : (geo = geo || new Promise((ok) => { const s = document.createElement('script'); s.src = 'js/lib/geo_city.js'; s.onload = () => { F.setCity(window.TH_CITY); ok(); }; s.onerror = () => { geo = null; ok(); }; document.head.appendChild(s); })));
  const cpath = (c, st) => '<path class="' + st + '" d="' + c[2].map((r) => 'M' + r.join(' ') + 'Z').join('') + '"/>', inPref = (id) => (F.C || {})['JP-' + id.slice(3, 5)] || [];
  /** 日本全圖疊上去過、計畫要去的市 */
  const over = (C) => (F.C ? '<g transform="scale(.25)" class="cty">' + Object.keys(C).map((i) => cpath(F.C['JP-' + i.slice(0, 2)].find((x) => x[0] === i), C[i].st)).join('') + '</g>' : '');
  /** 一個縣（北海道是一區）裡的市區町村 */
  function inside(id) {
    if (id.length < 6) return inPref(id); const a = F.G.J.r.find((x) => x[0] === id); if (!a) return [];
    return inPref(id).filter((c) => { const r = c[2][0], n = r.length / 2; let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; } return F.inRing(a[2][0], x / n / 4, y / n / 4); });
  }
  function cityBox(id, C) {
    const l = inside(id); if (!l.length) return ''; let a = 1e9, b = 1e9, d = -1e9, e = -1e9; l.forEach((c) => { const r = c[2][0]; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); d = Math.max(d, r[i]); b = Math.min(b, r[i + 1]); e = Math.max(e, r[i + 1]); } });
    const ns = (st) => l.filter((c) => (C[c[0]] || {}).st === st).sort((x, y) => C[y[0]].photos - C[x[0]].photos).map((c) => c[1]).join('、'), be = ns('been'), pl = ns('plan');
    return '<div class="vcard fbox"><svg class="fmap" style="--sw:' + (Math.max(d - a, e - b) / 400).toFixed(2) + ';max-height:280px" viewBox="' + [a - 3, b - 3, d - a + 6, e - b + 6].join(' ') + '" role="img" aria-label="' + esc(F.name('J', id)) + '的市區町村">' + l.map((c) => cpath(c, (C[c[0]] || {}).st || '')).join('') + '</svg>' +
      (be ? '<p class="cap" style="margin:10px 4px 0">去過：' + esc(be) + '</p>' : '') + (pl ? '<p class="cap" style="margin:4px 4px 0">已計畫：' + esc(pl) + '</p>' : '') + '</div>';
  }
  async function albums() { try { const v = await TH.meta.get('album:trips'); return v ? JSON.parse(v.d).trips : []; } catch (e) { return []; } }
  const past = (t, today) => t.data.stage === 'review' || (t.data.start && t.data.start <= today);
  const md = (x) => x.slice(5).split('-').map(Number).join('/');
  async function render(view, args) {
    if (!args.fresh) M.spots().then((ch) => { if (ch && location.hash.startsWith('#/map') && document.getElementById('sheet').hidden) render(view, Object.assign([...args], { fresh: 1 })); });
    const k = args[0] === 'J' || args[0] === 'T' ? args[0] : 'W'; if (k === 'J') await cities();
    const D = await load(), full = F.collect(D, S), C = full.C, r = full[k], cn = Object.values(C).filter((x) => x.st === 'been').length, role = await TH.settings.all(), edit = role.role !== 'viewer' && !role.scopeTrip;
    TH.setTitle('我去過哪裡', '#/trips');
    const years = [...new Set(D.trips.map((t) => (t.data.start || '').slice(0, 4)).concat(D.visits.map((v) => v.data.year)).concat(D.albums.map((x) => String(x.start || '').slice(0, 4))).filter(Boolean))].sort().reverse(), who = [...new Set(D.members.filter((m) => D.trips.some((t) => t.id === m.trip)).map((m) => m.data.name))];
    const been = n(r, 'been'), unit = { W: '個國家', J: '個都道府縣', T: '個縣市' }[k], total = { J: '47 個都道府縣，', T: '22 個縣市，' }[k] || '';
    const order = { been: 0, plan: 1, want: 2 }, rows = Object.keys(r).map((id) => Object.assign({ id }, r[id])).sort((a, b) => order[a.st] - order[b.st] || (b.years.sort().slice(-1)[0] || '').localeCompare(a.years.sort().slice(-1)[0] || '') || b.trips.length - a.trips.length);
    const note = (x) => x.st === 'want' ? '收藏了 ' + x.names.length + ' 個地方' : (x.trips.length ? D.trips.filter((t) => x.trips.includes(t.id) && (x.st !== 'been' || past(t, D.today))).map((t) => t.data.name).concat(D.albums.filter((a) => x.albums.includes(a.folder) && !D.trips.some((t) => x.trips.includes(t.id) && a.start <= t.data.end && a.end >= t.data.start)).map((a) => a.name)).join('、') : x.albums.length ? D.albums.filter((a) => x.albums.includes(a.folder)).map((a) => a.name).join('、') : '自己補上的紀錄');
    const group = (st) => { const l = rows.filter((x) => x.st === st); return l.length ? '<section><h2 class="sec">' + ST[st] + '</h2><div class="vcard rows">' + l.map((x) => '<button class="tk" data-r="' + x.id + '"><i class="dot ' + st + '"></i><span class="grow"><b>' + esc(F.name(k, x.id)) + '</b><small>' + esc(note(x)) + '</small></span><small class="yr">' + (st === 'been' ? esc(x.years.sort().join('、')) : '') + '</small>' + icon('chevron-right', 18) + '</button>').join('') + '</div></section>' : ''; };
    view.innerHTML = '<div class="v2 fpr"><div class="vseg" style="grid-template-columns:repeat(3,1fr)">' + TABS.map((t) => '<button aria-pressed="' + (t[0] === k) + '" data-tab="' + t[0] + '"><b>' + t[1] + '</b></button>').join('') + '</div>' +
      '<p class="fsum">' + total + '去過 <b>' + been + '</b> ' + (total ? '個' : unit) + '</p>' + (k === 'J' && cn ? '<p class="cap mid" style="text-align:center;margin-top:-6px">實際到過 ' + cn + ' 個市區町村（深色），按一個縣可以放大看</p>' : '') +
      '<div class="vcard fbox">' + svg(k, r, { label: TABS.find((t) => t[0] === k)[1] + '地圖，去過 ' + been + ' ' + unit, view: S.view, tap: true, over: k === 'J' ? over(C) : '' }) + '<div class="flg">' + Object.keys(ST).map((s) => '<span><i class="dot ' + s + '"></i>' + ST[s] + '</span>').join('') + '</div></div>' +
      (k === 'W' ? '<div class="vchips" id="fv">' + VIEW.map((v, i) => '<button data-v="' + i + '" aria-pressed="' + (i === S.view) + '">' + v[0] + '</button>').join('') + '</div>' : '') +
      '<div class="fsel"><label><span>年份</span><select id="fy"><option value="">全部</option>' + years.map((y) => '<option' + (y === S.year ? ' selected' : '') + '>' + esc(y) + '</option>').join('') + '</select></label>' + (who.length > 1 ? '<label><span>誰去的</span><select id="fw"><option value="">全部</option>' + who.map((w) => '<option' + (w === S.who ? ' selected' : '') + '>' + esc(w) + '</option>').join('') + '</select></label>' : '') + '</div>' +
      (['been', 'plan', 'want'].map(group).join('') || '<div class="vcard pad mid"><p>' + (S.year || S.who ? '這個條件沒有紀錄' : { W: '還沒有紀錄，旅程結束後會自動上色', J: '還沒去過日本', T: '台灣還沒有紀錄，可以先自己補上' }[k]) + '</p></div>') +
      (edit ? '<button class="vbtn soft" id="fadd">' + icon('plus', 20) + '補上以前去過的地方</button>' : '') + '<p class="cap">飛機過境的國家不算。有照片的地方會自動算進來，只有一兩張的（搭車經過）和機場不算。地圖輪廓：Natural Earth；市區町村：國土數值情報（國土交通省）加工。</p></div>';
    view.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => TH.go('#/map' + (b.dataset.tab === 'W' ? '' : '/' + b.dataset.tab))));
    view.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { S.view = +b.dataset.v; render(view, args); }));
    TH.$('#fy', view).onchange = (e) => { S.year = e.target.value; render(view, args); };
    const fw = TH.$('#fw', view); if (fw) fw.onchange = (e) => { S.who = e.target.value; render(view, args); };
    view.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => detail(k, b.dataset.r, r[b.dataset.r], D, edit, () => render(view, args), C)));
    const ad = TH.$('#fadd', view); if (ad) ad.onclick = () => add(k, '', () => render(view, args));
  }
  async function detail(k, id, x, D, edit, done, C) {
    const nm = F.name(k, id), al = await albums(), ts = x ? D.trips.filter((t) => x.trips.includes(t.id)).sort((a, b) => (b.data.start || '').localeCompare(a.data.start || '')) : [], as = x ? D.albums.filter((a) => x.albums.includes(a.folder) && !ts.some((t) => a.hubTrip === t.id || (a.start <= t.data.end && a.end >= t.data.start))) : [], vs = x ? D.visits.filter((v) => x.visits.includes(v.id)) : [], sub = { JPN: ['J', '看日本各縣'], TWN: ['T', '看台灣各縣市'] }[id];
    const pic = (c) => (TH.photoIsNas(c) ? '<img data-ref="' + esc(c) + '" data-rw="800" alt="">' : '<img src="https://lh3.googleusercontent.com/d/' + encodeURIComponent(c) + '=w800" alt="" loading="lazy">');
    TH.sheet.open('<div class="v2 fpr"><div><h3 class="serif">' + esc(nm) + '</h3><p class="cap">' + (x ? ST[x.st] + (x.st === 'been' ? ' ' + (ts.filter((t) => past(t, D.today)).length + as.length + vs.length) + ' 次' + (x.photos ? '，照片 ' + x.photos.toLocaleString() + ' 張' : '') : '') : '還沒去過') + '</p></div>' + (k === 'J' ? cityBox(id, C || {}) : '') +
      ts.map((t) => { const d = t.data, a = al.find((q) => q.hubTrip === t.id || (q.start && d.start && d.end && q.start <= d.end && q.end >= d.start)), c = a && (a.covers || [])[0]; return '<div class="vcard ftrip">' + (c ? pic(c) : '<img src="' + TH.look.cover(d, D.stops.filter((s) => s.trip === t.id)) + '" alt="">') + '<div class="pad"><b>' + esc(d.name) + '</b><small>' + (past(t, D.today) ? '' : '計畫中，') + (d.start ? esc(d.start.slice(0, 4) + ' 年 ' + md(d.start) + (d.end ? '–' + md(d.end) : '')) : '日期未定') + '</small><div class="tb"><button class="vbtn soft" data-go="#/trips/' + t.id + '">看行程</button>' + (a ? '<button class="vbtn soft" data-go="#/album/' + encodeURIComponent(a.folder) + '">看相簿</button>' : '') + '</div></div></div>'; }).join('') +
      as.map((q) => { const a = al.find((z) => z.folder === q.folder), c = a && (a.covers || [])[0]; return '<div class="vcard ftrip">' + (c ? pic(c) : '') + '<div class="pad"><b>' + esc(q.name) + '</b><small>' + (q.start ? esc(q.start.slice(0, 4) + ' 年 ' + md(q.start) + '–' + md(q.end)) : '') + '，只有相簿</small><div class="tb"><button class="vbtn soft" data-go="#/album/' + encodeURIComponent(q.folder) + '">看相簿</button></div></div></div>'; }).join('') +
      vs.map((v) => '<div class="vcard pad btw"><span><b>' + esc(v.data.year || '年份不記得') + '</b><small class="cap">' + esc(v.data.note || '自己補上的紀錄') + '</small></span>' + (edit ? '<button class="vbtn ghost bad" style="width:auto" data-del="' + v.id + '">刪除</button>' : '') + '</div>').join('') +
      (x && k !== 'W' && x.names.length ? '<div><h2>' + (x.st === 'been' ? '去過的地方' : '地點') + '</h2><p class="cap">' + esc(x.names.slice(0, 30).join('、')) + (x.names.length > 30 ? '…等 ' + x.names.length + ' 個' : '') + '</p></div>' : '') +
      (x && k === 'W' && x.st === 'want' ? '<p class="cap">收藏：' + esc(x.names.slice(0, 12).join('、')) + '</p>' : '') +
      (sub && k === 'W' ? '<button class="vbtn main" data-go="#/map/' + sub[0] + '">' + sub[1] + '</button>' : '') + (edit ? '<button class="vbtn soft" id="fa2">' + icon('plus', 20) + '補一筆去過的紀錄</button>' : '') + '</div>', (card) => {
      TH.pic.lazy(card); card.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { TH.sheet.close(); TH.go(b.dataset.go); }));
      card.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { if (!confirm('刪除這筆紀錄？')) return; await TH.docs.remove(b.dataset.del); TH.sheet.close(); done(); }));
      const a = TH.$('#fa2', card); if (a) a.onclick = () => add(k, id, done);
    });
  }
  /** 補以前去過的：國家必選；日本、台灣可以再勾縣市。沒有照片和行程也可以 */
  function add(k, id, done) {
    const c0 = k === 'W' ? id : F.SUB[k], opts = F.G.W.r.map((x) => [x[0], x[1]]).sort((a, b) => a[1].localeCompare(b[1], 'zh-Hant')), top = ['TWN', 'JPN', 'KOR', 'THA', 'MYS', 'SGP', 'VNM', 'HKG'];
    const sel = (l) => l.map((x) => '<option value="' + x[0] + '"' + (x[0] === c0 ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join(''), T = top.map((i) => opts.find((o) => o[0] === i)).filter(Boolean);
    TH.sheet.open('<h3>補上去過的地方</h3><label class="f"><span>國家</span><select id="ac"><option value="">請選</option><optgroup label="常用">' + sel(T) + '</optgroup><optgroup label="全部">' + sel(opts.filter((o) => !top.includes(o[0]))) + '</optgroup></select></label><div id="ar"></div><div class="grid2"><label class="f"><span>年份（不記得可空白）</span><input id="ay" type="number" inputmode="numeric" placeholder="2019"></label><label class="f"><span>誰去的（可空白）</span><input id="aw" type="text"></label></div><label class="f"><span>備註（可空白）</span><input id="an" type="text" placeholder="例如 畢業旅行"></label><button class="btn block" id="as">儲存</button>', (card) => {
      const q = (s) => TH.$(s, card), regs = () => { const s = { JPN: 'J', TWN: 'T' }[q('#ac').value]; q('#ar').innerHTML = s ? '<span class="small muted">去了哪些' + (s === 'J' ? '縣' : '縣市') + '（可多選）</span><div class="chips fregs">' + F.G[s].r.slice().sort((a, b) => a[0].localeCompare(b[0])).map((x) => '<button type="button" data-g="' + x[0] + '" class="' + (x[0] === id ? 'cur' : '') + '">' + esc(x[1].replace(/[縣府都市]$/, '')) + (s === 'T' ? esc(x[1].slice(-1)) : '') + '</button>').join('') + '</div>' : ''; q('#ar').querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => b.classList.toggle('cur'))); };
      q('#ac').onchange = regs; regs(); TH.settings.get('myName').then((v) => { if (!q('#aw').value) q('#aw').value = v || ''; });
      q('#as').onclick = async () => {
        const country = q('#ac').value, year = q('#ay').value.trim(); if (!country) return TH.toast('請選國家'); if (year && !/^(19|20)\d\d$/.test(year)) return TH.toast('年份請填 4 位數，例如 2019');
        await TH.docs.save('visit', { country, regions: [...card.querySelectorAll('[data-g].cur')].map((b) => b.dataset.g), year, who: q('#aw').value.trim(), note: q('#an').value.trim(), source: 'manual' }, { trip: null });
        TH.sheet.close(); TH.toast('已補上'); done();
      };
    });
  }
  TH.register({ id: 'map', parent: 'trips', title: '我去過哪裡', render });
})();
