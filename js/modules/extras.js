/* 小功能：換封面、下次想去、出發前自動重查營業時間、兩人改到同一欄位時的選擇畫面 */
(function () {
  'use strict';
  const { esc, icon } = TH, D = window.TH_DAY, DD = TH.dd, A = window.TH_ART, X = (TH.extras = {});

  /* ---------- 換封面：行程裡景點的照片（ph:行程卡編號）或圖庫裡的背景，可以改回自動 ---------- */
  const SC = ['osaka', 'kyoto', 'temple', 'fuji', 'snow', 'castle', 'onsen', 'sea', 'garden', 'town', 'museum', 'sakura', 'flight', 'alps'];
  X.coverUrl = (k) => { const m = /^(art|sc):([\w-]+)$/.exec(k || ''); return !m ? '' : m[1] === 'art' ? A.url(m[2]) : SC.includes(m[2]) ? 'img/scenes/' + m[2] + '.webp' : ''; };
  X.cover = async function (t, done) {
    const sh = TH.look.shots((await TH.docs.list('stop')).filter((s) => s.trip === t.id)), bg = A.LIST.filter((q) => /^bg-/.test(q.id)), ids = (d) => bg.filter((q) => (q.src === 'drawn') === d).map((q) => 'art:' + q.id), L = ids(false), L2 = ids(true).concat(SC.map((k) => 'sc:' + k)), pic = (k) => '<button data-c="' + k + '" aria-pressed="' + (k === cur) + '"><img src="' + X.coverUrl(k) + '" alt="' + esc((A.BY[k.slice(4)] || {}).zh || '封面圖') + '" loading="lazy"></button>', cur = t.data.cover || '', c = TH.sheet.open('<div class="v2"><h1 class="serif">換封面</h1><button class="vbtn soft" data-c="">' + (cur ? '改回自動選' : '現在是自動選') + '</button>' + (sh.length ? '<h2 class="sec">景點照片</h2><div class="cvs">' + sh.map((q) => '<button data-c="ph:' + q.id + '" aria-pressed="' + ('ph:' + q.id === cur) + '">' + TH.look.img(q, TH.look.plain(t.data), 500) + TH.look.credit(q) + '</button>').join('') + '</div><h2 class="sec">手繪</h2>' : '') + '<div class="cvs">' + L.map(pic).join('') + '</div><h2 class="sec">插畫</h2><div class="cvs">' + L2.map(pic).join('') + '</div></div>');
    c.querySelectorAll('[data-c]').forEach((b) => (b.onclick = async () => { await TH.docs.patch(t.id, { cover: b.dataset.c }); TH.sheet.close(); TH.toast('封面換好了'); done(); }));
  };

  /* ---------- 下次想去：這趟沒去成的（待排裡剩下的）存進收藏，加標籤 ---------- */
  const TAG = '下次想去'; X.TAG = TAG; const same = (x, p) => (x.gid && x.gid === p.gid) || (x.wd && x.wd === p.wd) || x.name === p.name;
  X.missed = (o) => { const past = o.d.stage === 'review' || (o.d.end && o.d.end < DD.today()); return past ? o.stops.filter((s) => (!s.data.day || s.data.day > o.n) && !s.data.auto && !/餐廳/.test(s.data.cat || '') && !o.places.some((p) => (p.data.tags || []).includes(TAG) && same(s.data, p.data))) : []; };
  X.keep = async function (o, L) { for (const s of L) { const x = s.data, p = o.places.find((q) => q.id === x.pid || same(x, q.data)); if (p) await TH.docs.patch(p.id, { tags: [...new Set((p.data.tags || []).concat(TAG))] }); else await TH.docs.save('place', { name: x.name, type: x.cat || '景點', country: o.d.country || '', city: x.area || String(o.d.city || '').split(/[、,]/)[0], area: '', note: '上次「' + o.d.name + '」沒去成', tags: [TAG], shots: [], url: '', gid: x.gid || '', wd: x.wd || null, lat: x.lat == null ? null : x.lat, lng: x.lng, geoLevel: x.geoLevel || '', status: '已確認' }, { trip: null }); } };
  X.missedCard = (L) => (L.length ? '<section class="vcard pad" id="miss"><h2>這次沒去成</h2><p class="cap">存進收藏，下次排行程會自動列出來。</p>' + L.slice(0, 12).map((s, i) => '<div class="ckr"><span class="grow"><b>' + esc(s.data.name) + '</b></span><button data-miss="' + i + '">下次想去</button></div>').join('') + (L.length > 1 ? '<button class="vbtn soft" data-miss="all">全部都要</button>' : '') + '</section>' : '');

  /* ---------- 營業時間：出發前 7 天查一次，旅行當天早上再查那天的 ---------- */
  let busy = false; const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
  /** 該查哪幾天：[] 就是不用查。seen：上次查的日期（YYYY-MM-DD） */
  X.due = (start, end, today, seen) => { if (!start || !end || today > end || seen === today) return []; const k = days(today, start), n = days(start, end) + 1; if (k > 7) return []; if (k <= 0) return [1 - k]; return !seen || days(seen, start) > 7 ? Array.from({ length: n }, (_, i) => i + 1) : []; };
  X.hours = async function () {
    const s = await TH.settings.all(); if (busy || !s.backendUrl || s.role === 'viewer' || !navigator.onLine) return; busy = true;
    try {
      const today = DD.today(); for (const t of await TH.docs.list('trip')) {
        if (t.data.stage === 'review' || t.data.stage === 'idea') continue; const k = 'hours:' + t.id, D1 = X.due(t.data.start, t.data.end, today, await TH.meta.get(k)); if (!D1.length) continue; await TH.meta.set(k, today);
        const o = await DD.load(t.id), bad = []; for (const day of D1) { const date = DD.dateIso(o.d, day), rows = []; DD.day(o, day).routes.forEach((r) => r.rows.forEach((q) => { const c = q.s.data.hoursChk; if (D.located(q.s.data) && !/move|hotel/.test(TH.look.kind(q.s.data)) && !(q.s.data.meal && !q.s.data.gid) && !(c && c.date === date && TH.now() - c.at < 20 * 36e5) && !rows.some((z) => z.s.id === q.s.id)) rows.push(q); })); if (rows.length) await DD.checkHours(o, rows, date); }
        X.bad(await DD.load(t.id)).forEach((q) => D1.includes(q.day) && bad.push(q)); if (bad.length) TH.toast(bad.length + ' 個地方那天可能沒開，請看行程', 5000); if (/^#\/?(trips|plan|today)/.test(location.hash) && document.getElementById('sheet').hidden && !document.querySelector('.edp')) TH.render();
      }
    } catch (e) { console.warn('自動查營業時間', e.message); } finally { busy = false; }
  };
  /** 查過、那天可能沒開的 */
  X.bad = (o) => o.stops.filter((s) => { const c = s.data.hoursChk; return s.data.day && !/move|hotel/.test(TH.look.kind(s.data)) && c && c.bad && c.bad !== '沒有資料' && c.date === DD.dateIso(o.d, s.data.day); }).map((s) => ({ day: s.data.day, name: s.data.name, bad: s.data.hoursChk.bad }));
  X.badCard = (o) => { const L = o.d.end && o.d.end < DD.today() ? [] : X.bad(o); return L.length ? '<button class="note amber" data-go="#/plan/' + o.id + '/' + L[0].day + '">' + icon('clock', 22) + '<span><b>' + L.length + ' 個地方那天可能沒開</b><br>' + esc(L.slice(0, 4).map((q) => 'Day ' + q.day + ' ' + q.name + '（' + q.bad + '）').join('、')) + '</span>' + icon('chevron-right', 20) + '</button>' : ''; };

  /* ---------- 兩個人改到同一個地方：選要留哪個 ---------- */
  const NAME = { name: '名稱', arrive: '幾點到', stay: '停留', day: '第幾天', order: '順序', note: '備註', must: '必去', needBook: '要預約', cat: '類型', plan: '住宿和時間設定', start: '出發日', end: '回程日', city: '城市', amount: '金額', payer: '誰付的', split: '分帳的人', members: '參加的人', useTime: '使用時間', useDate: '使用日期', title: '標題', tags: '標籤', lat: '位置', lng: '位置', cover: '封面', done: '完成', costs: '費用', track: '哪條路線', move: '交通', gid: 'Google 地點', cur: '幣別', stage: '階段', _deleted: '刪除' };
  const say = (k, v) => { if (k === '_deleted') return v ? '刪掉' : '留著'; if (v == null || v === '') return '（空白）'; if (k === 'stay') return DD.stayTxt(v); if (k === 'day') return +v ? 'Day ' + v : '待排'; if (v === true) return '是'; if (v === false) return '不是'; if (typeof v === 'object') return Array.isArray(v) && v.every((x) => typeof x !== 'object') ? v.join('、') : k === 'move' ? [v.mode, v.note].filter(Boolean).join('，') : '（內容較長）'; return String(v).slice(0, 120); };
  X.open = async () => (await TH.docs.list('conflict')).filter((c) => c.data.status === 'open');
  X.confCard = async () => { const n = (await TH.settings.get('role')) === 'viewer' ? 0 : (await X.open()).length; return n ? '<button class="note amber" id="cf_go">' + icon('triangle-alert', 22) + '<span><b>' + n + ' 筆兩個人都改過</b><br>選一個要留的</span>' + icon('chevron-right', 20) + '</button>' : ''; };
  async function conf(view) {
    TH.setTitle('選要留哪個', '#/trips'); const L = await X.open(), P = await TH.docs.list('person'), M = await TH.docs.list('member'), who = (id) => { if (id === 'owner') return (P.find((p) => p.data.isOwner) || { data: {} }).data.name || '管理員'; const p = P.concat(M).find((q) => q.id === id); return p ? p.data.name : '另一個人'; }; const cur = {}; for (const c of L) cur[c.id] = await TH.docs.get(c.data.target);
    view.innerHTML = '<div class="v2">' + (L.length ? '<p class="cap">同一個地方被兩個人改成不一樣。現在用的是先存到雲端的那個。</p>' : '<div class="vcard pad mid"><p class="cap">沒有要選的了</p></div>') + L.map((c, i) => { const F = c.data.fields.filter((f) => f.field !== 'lng'); return '<section class="vcard pad cfx"><h2>' + esc(c.data.name || '一筆資料') + '</h2>' + F.map((f, k) => '<div class="cf1"><span class="cap">' + esc(NAME[f.field] || '其他設定') + '</span><div class="two"><button data-i="' + i + '" data-f="' + f.field + '" data-w="theirs"><small>' + esc(who(c.data.theirsBy)) + '，現在用這個</small><b>' + esc(say(f.field, f.theirs)) + '</b></button><button data-i="' + i + '" data-f="' + f.field + '" data-w="mine"' + (f.mine === '（內容太長）' ? ' disabled' : '') + '><small>' + esc(who(c.data.mineBy)) + '</small><b>' + esc(say(f.field, f.mine)) + '</b></button></div></div>').join('') + '</section>'; }).join('') + '</div>';
    view.querySelectorAll('[data-w]').forEach((b) => (b.onclick = async () => {
      const c = L[+b.dataset.i], k = b.dataset.f, f = c.data.fields.find((x) => x.field === k), lng = k === 'lat' && c.data.fields.find((x) => x.field === 'lng'), t = cur[c.id];
      if (b.dataset.w === 'mine') { if (k === '_deleted') { if (f.mine) await TH.docs.remove(c.data.target); else if (t) await TH.docs.save(t.kind, t.data, { id: t.id, trip: t.trip }); } else if (t && !t.deleted) await TH.docs.patch(t.id, Object.assign({ [k]: f.mine }, lng ? { lng: lng.mine } : {})); }
      const rest = c.data.fields.filter((x) => x.field !== k && !(k === 'lat' && x.field === 'lng')); await TH.docs.patch(c.id, rest.length ? { fields: rest } : { fields: [], status: 'done' }); TH.toast('選好了'); conf(view);
    }));
  }
  TH.register({ id: 'conflict', title: '選要留哪個', tab: null, parent: 'trips', render: conf });
})();
