/* 模組：YouTube 影片重點 → 口袋名單
 * 路徑：#/explore/video（列表＋分析）、#/explore/video/<來源編號>（結果）
 * 後端 video.analyze：Gemini 看影片（或貼上的逐字稿）整理重點、地點、伴手禮、交通，
 * 再用 Google 地點搜尋把每個地點先定位好（地點編號＋座標）。
 * 資料存成 kind='source' 的文件，選好的地點存成口袋名單 place（source＝youtube）。
 */
(function () {
  'use strict';
  const { esc } = TH;
  const TYPES = ['餐廳', '咖啡甜點', '景點', '購物', '百貨', '伴手禮', '住宿', '其他'];
  const ICON = { 餐廳: '🍜', 咖啡甜點: '🍰', 景點: '📍', 購物: '🛍️', 百貨: '🏬', 伴手禮: '🎁', 住宿: '🏨', 其他: '📌' };
  const STATUS = { CLOSED_TEMPORARILY: '⚠️ 暫停營業', CLOSED_PERMANENTLY: '❌ 已歇業' };
  let busy = false;

  const secs = (t) => { const m = String(t || '').match(/(?:(\d+):)?(\d+):(\d{2})/); return m ? (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) : 0; };
  const at = (src, t) => (src.vid && secs(t) ? 'https://youtu.be/' + src.vid + '?t=' + secs(t) : '');
  const tlink = (src, t) => { const u = at(src, t); return u ? '<a class="tl" href="' + esc(u) + '" target="_blank" rel="noopener">▶ ' + esc(t) + '</a> ' : ''; };
  const gmaps = (p) => (p.gid ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.gname || p.name) + '&query_place_id=' + encodeURIComponent(p.gid)
    : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([p.local || p.name, p.city].join(' ')));

  /* ---------- 列表＋分析 ---------- */
  async function home(view, seg) {
    const all = (await TH.docs.list('source')).filter((s) => Array.isArray(s.data.places)).sort((a, b) => b.updated - a.updated);
    const s = await TH.settings.all();
    view.innerHTML = seg +
      '<div class="card"><div class="title">▶️ 從影片、文章整理重點</div>' +
      '<p class="small muted" style="margin:4px 0 8px">貼上 YouTube、Threads、IG、部落格或旅遊網站的網址，AI 會整理：重點摘要、介紹的店和景點（先在 Google 地圖找好位置）、必買伴手禮、交通資訊。勾選後一鍵加進口袋名單。</p>' +
      '<input type="url" id="v_url" placeholder="貼上網址" inputmode="url">' +
      '<div id="v_ig" class="small" style="margin-top:8px;padding:10px 12px;background:var(--bg2,#f3f1ec);border-radius:10px" hidden><b>IG、Threads、FB 只給連結，讀不到影片內容。</b>請加上：<br>1. 螢幕錄影：把影片從頭播一次（開聲音）<br>2. 貼文說明的截圖（店名會更準）</div>' +
      '<label class="btn sec block" style="margin-top:8px;text-align:center">加影片（螢幕錄影也可以）<input type="file" id="v_file" accept="video/*" hidden></label><div id="v_fname" class="small muted"></div>' +
      '<label class="btn sec block" style="margin-top:8px;text-align:center">加貼文截圖（最多 6 張）<input type="file" id="v_shots" accept="image/*" multiple hidden></label><div id="v_sname" class="small muted"></div>' +
      '<input type="text" id="v_hint" placeholder="城市（選填，例如：金澤）" style="margin-top:8px">' +
      '<details style="margin-top:8px"><summary class="small">讀不到或分析失敗？改貼文字</summary>' +
      '<p class="small muted">YouTube：影片下方「…更多」›「顯示轉錄稿」全選複製。文章或貼文：直接複製內文。</p>' +
      '<textarea id="v_tr" rows="5" placeholder="貼上逐字稿或文章文字（選填）"></textarea><button type="button" class="btn sec small" id="v_paste">📋 貼上剪貼簿的文字</button></details>' +
      '<button class="btn" id="v_go" style="width:100%;margin-top:10px"' + (s.backendUrl ? '' : ' disabled') + '>開始分析</button>' +
      '<div id="v_msg" class="small muted" style="margin-top:6px">' + (s.backendUrl ? '影片約 30～60 秒，文章約 15 秒。' : '要先到「我 › 雲端同步」設定後端。') + '</div></div>' +
      (all.length ? '<h2>分析過的影片和文章</h2>' + all.map((x) => {
        const d = x.data, n = (d.places || []).length, added = (d.places || []).filter((p) => p.placeId).length;
        return '<div class="card tap row" data-src="' + esc(x.id) + '" style="gap:10px">' + (d.thumb ? '<img src="' + esc(d.thumb) + '" alt="" style="width:96px;height:54px;object-fit:cover;border-radius:8px">' : '') +
          '<div class="grow"><div class="title" style="font-size:15px">' + esc(d.title || '（沒有標題）') + '</div><div class="small muted">' + esc([d.platform, d.channel, d.city].filter(Boolean).join('・')) + '・' + n + ' 個地點' + (added ? '・已收藏 ' + added : '') + '</div></div></div>';
      }).join('') : '');
    view.querySelectorAll('[data-src]').forEach((el) => (el.onclick = () => TH.go('#/explore/video/' + el.dataset.src)));
    const go = TH.$('#v_go', view); const msg = TH.$('#v_msg', view);
    let vfile = null, shots = [];
    const social = (u) => /^https?:\/\/([\w-]+\.)?(instagram\.com|threads\.(net|com)|facebook\.com|fb\.watch)\//i.test(u), ig = TH.$('#v_ig', view), tip = () => { ig.hidden = !social(TH.$('#v_url', view).value.trim()) || !!vfile; };
    TH.$('#v_url', view).oninput = tip;
    TH.$('#v_file', view).onchange = (e) => {
      vfile = e.target.files[0] || null;
      TH.$('#v_fname', view).textContent = vfile ? '已選影片：' + vfile.name + '（' + (vfile.size / 1e6).toFixed(1) + ' MB，只會送出畫面和聲音，不會整支上傳）' : ''; tip();
    };
    TH.$('#v_shots', view).onchange = (e) => { shots = [...e.target.files].slice(0, 6); TH.$('#v_sname', view).textContent = shots.length ? '已選截圖 ' + shots.length + ' 張' : ''; };
    TH.$('#v_paste', view).onclick = async () => {
      try { const t = await navigator.clipboard.readText(); if (!t.trim()) throw 0; TH.$('#v_tr', view).value = t; TH.toast('已貼上 ' + t.length + ' 個字'); }
      catch (e) { TH.$('#v_tr', view).focus(); TH.toast('請在框框裡長按 →「貼上」'); }
    };
    const toData = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
    go.onclick = async () => {
      if (busy) return;
      const url = TH.$('#v_url', view).value.trim(), tr = TH.$('#v_tr', view).value.trim();
      if (!url && !tr && !vfile && !shots.length) return TH.toast('請貼上網址，或加影片、截圖');
      const vid = (url.match(/(?:youtu\.be\/|v=|shorts\/|live\/|embed\/)([A-Za-z0-9_-]{11})/) || [])[1] || '';
      const base = url.split('?')[0];
      const old = (vid ? all.find((x) => x.data.vid === vid) : url && all.find((x) => x.data.url && x.data.url.split('?')[0] === base));
      if (old && !tr && !vfile && !shots.length && !confirm('這支影片分析過了，要重新分析嗎？（按取消直接打開舊的結果）')) return TH.go('#/explore/video/' + old.id);
      busy = true; go.disabled = true; msg.textContent = 'AI 正在' + (vfile || vid ? '看影片' : '讀文章') + '、整理重點，再到 Google 地圖找位置…（請不要切出 App）';
      try {
        const hint = TH.$('#v_hint', view).value.trim();
        let r;
        const wait = () => { msg.textContent = '還在分析，好了會自動出現…'; };
        if (vfile || (shots.length && !vid)) {
          const a = { url, hint, transcript: tr, shots: [] };
          for (const s of shots) a.shots.push(await TH.shrinkImage(s, 1600));
          if (vfile) {
            try { const g = await TH.grabVideo(vfile, (p) => { msg.textContent = '正在讀影片畫面 ' + Math.round(p * 100) + '%…（請不要切出 App）'; }); a.frames = g.frames; a.audio = g.audio; }
            catch (e) { if (vfile.size > 18e6) throw new Error(e.message + '，影片又超過 18 MB。請把影片剪短，或重新錄一次'); a.file = await toData(vfile); }
          }
          msg.textContent = 'AI 正在整理重點，再到 Google 地圖找位置，約 1～2 分鐘…'; r = await TH.apiJob('video.analyze', a, wait);
          r.platform = /threads/i.test(url) ? 'Threads' : /instagram/i.test(url) ? 'Instagram' : /facebook|fb\.watch/i.test(url) ? 'Facebook' : vfile ? '影片檔' : '截圖';
        }
        else if (vid || (tr && !url)) { r = await TH.apiJob('video.analyze', { url, hint, transcript: tr }, wait); r.platform = vid ? 'YouTube' : '貼上文字'; }
        else r = await TH.apiJob('web.analyze', { url, hint, text: tr }, wait);
        const places = r.places.map((p) => Object.assign({}, p, { pick: p.cands.length ? 0 : -1, on: !!p.cands.length && (!p.cands[0] || p.cands[0].status !== 'CLOSED_PERMANENTLY') }));
        const data = Object.assign({}, r.meta, { platform: r.platform || 'YouTube', summary: r.summary, city: r.city, country: r.country, points: r.points, souvenirs: r.souvenirs, transport: r.transport, giftDone: (old && old.data.giftDone) || [], from: r.from || (social(url) ? ['文字'] : []), model: r.model, analyzedAt: Date.now(),
          places: places.map(slim) });
        const doc = await TH.docs.save('source', data, { id: old ? old.id : undefined, trip: null });
        CAND[doc.id] = places.map((p) => p.cands);
        busy = false; TH.go('#/explore/video/' + doc.id);
      } catch (e) {
        busy = false; go.disabled = false;
        const soc = social(url) && !vfile, blocked = !soc && /不讓程式讀取|讀不到/.test(e.message);
        msg.innerHTML = '分析失敗：' + esc(e.message) + (/GEMINI_KEY/.test(e.message) ? '<br>要先設定 AI 金鑰。'
          : soc ? '<br>請加上這支影片的螢幕錄影和貼文截圖，再按一次「開始分析」。'
          : blocked ? '<br><b>這個網站擋住程式讀取。</b>請用 Safari 打開文章 → 網址列左邊「⋯」或「大小」按鈕 →「顯示閱讀器」→ 長按文字「全選」→「拷貝」，再按下面「📋 貼上剪貼簿的文字」，按「開始分析」。網址留著，之後可以點回原文。'
          : vfile || shots.length ? '' : '<br>可以改用「貼文字」再試一次。');
        if (!soc && !vfile && !shots.length && !/GEMINI_KEY/.test(e.message)) { const dt = view.querySelector('details'); if (dt) dt.open = true; }
      }
    };
  }

  /* Google 的地點資料只保存地點編號；座標暫存 30 天供排行程用（geoAt），名稱和地址只在畫面上看 */
  const CAND = {};
  function slim(p) {
    const c = p.pick >= 0 ? p.cands[p.pick] : null;
    return { name: p.name, local: p.local, city: p.city, type: TYPES.includes(p.type) ? p.type : '其他', why: p.why, items: p.items, tips: p.tips, t: p.t,
      img: p.img || '', addr: p.addr || '', hours: p.hours || '',
      src: p.src || '', gid: c ? c.gid : '', gname: c ? c.gname : '', lat: c ? c.lat : null, lng: c ? c.lng : null, geoAt: c ? Date.now() : 0, on: !!p.on, placeId: p.placeId || '' };
  }

  /* ---------- 結果 ---------- */
  async function result(view, id) {
    const doc = await TH.docs.get(id);
    if (!doc) { view.innerHTML = '<div class="empty">找不到這筆分析</div>'; return; }
    TH.setTitle('影片・文章重點', '#/explore/video');
    const d = doc.data, P = d.places || [], cands = CAND[id] || [];
    const save = () => TH.docs.save('source', d, { id, trip: null });
    let h = '<div class="card">' + (d.thumb ? '<a href="' + esc(TH.href(d.url)) + '" target="_blank" rel="noopener"><img src="' + esc(d.thumb) + '" alt="影片縮圖" style="width:100%;border-radius:10px"></a>' : '') +
      '<div class="title" style="margin-top:8px">' + esc(d.title || '影片') + '</div><div class="small muted">' + esc([d.channel, d.country, d.city].filter(Boolean).join('・')) + '</div>' +
      (d.summary ? '<p style="margin:8px 0 0">' + esc(d.summary) + '</p>' : '') + '</div>';
    const F = d.from || [], noVideo = F.length && !F.some((x) => /影片/.test(x));
    if (F.length) h += '<div class="card small"' + (noVideo ? ' style="color:var(--warn,#b45309)"' : '') + '>' + (noVideo ? '這次只看了' + esc(F.join('、')) + '，沒有影片內容。要影片裡的重點，請回上一頁加螢幕錄影再分析一次。' : '這次看了：' + esc(F.join('、'))) + '</div>';
    if ((d.points || []).length) h += '<h2>重點</h2><div class="card">' + d.points.map((x) => '<div class="small" style="margin:4px 0">' + tlink(d, x.t) + esc(x.text) + '</div>').join('') + '</div>';

    const on = P.filter((p) => p.on && !p.placeId).length;
    h += '<h2>介紹的地點（' + P.length + '）</h2>';
    h += P.length ? P.map((p, i) => {
      const c = cands[i] || [], ok = !!p.gid;
      return '<div class="card" style="padding:12px">' +
        '<div class="row" style="align-items:flex-start;gap:10px">' +
        (p.placeId ? '<span class="pill ok" title="已在口袋名單">✓</span>' : '<input type="checkbox" class="chk" data-on="' + i + '"' + (p.on ? ' checked' : '') + (ok ? '' : ' disabled') + ' aria-label="加入口袋名單">') +
        '<div class="grow">' + (p.img ? '<img src="' + esc(p.img) + '" referrerpolicy="no-referrer" loading="lazy" alt="" style="width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-bottom:6px" onerror="this.remove()">' : '') +
        '<div class="title" style="font-size:16px">' + (ICON[p.type] || '📌') + ' ' + esc(p.name) + '</div>' +
        (p.local && p.local !== p.name ? '<div class="small muted">' + esc(p.local) + '</div>' : '') +
        (p.why ? '<div class="small" style="margin-top:4px">' + tlink(d, p.t) + esc(p.why) + '</div>' : '') +
        (p.src === '截圖' && F.some((x) => /影片/.test(x)) ? '<div class="small muted">只有截圖提到，影片沒有介紹</div>' : '') +
        (p.items ? '<div class="small">🍴 ' + esc(p.items) + '</div>' : '') +
        (p.hours ? '<div class="small">🕘 ' + esc(p.hours) + '</div>' : '') +
        (p.tips ? '<div class="small" style="color:var(--warn,#b45309)">⚠️ ' + esc(p.tips) + '</div>' : '') +
        '<div class="small" style="margin-top:6px;padding:6px 8px;background:var(--bg2,#f3f1ec);border-radius:8px">' +
        (ok ? '📍 <b>' + esc(p.gname) + '</b>' + (c[0] && c.find((x) => x.gid === p.gid) ? '<br><span class="muted">' + esc(c.find((x) => x.gid === p.gid).addr) + '</span>' + (STATUS[c.find((x) => x.gid === p.gid).status] ? ' ' + STATUS[c.find((x) => x.gid === p.gid).status] : '') : '')
          : '❓ Google 地圖上沒有找到，請按「換一個」自己搜尋') + '</div>' +
        '<div class="qs" style="margin-top:6px"><a href="' + esc(gmaps(p)) + '" target="_blank" rel="noopener">Google 地圖</a>' +
        '<button class="btn sec small" data-alt="' + i + '">換一個</button>' + (ok ? '<button class="btn sec small" data-gp="' + i + '">⭐ 評分</button>' : '') + '</div>' +
        '</div></div></div>';
    }).join('') : '<div class="card muted">影片裡沒有整理出具體地點。</div>';

    if ((d.souvenirs || []).length) h += '<h2>🎁 必買</h2><div class="card">' + d.souvenirs.map((x, i) => '<div style="margin:6px 0"><label class="row" style="gap:8px;align-items:flex-start"><input type="checkbox" class="chk" data-sv="' + i + '" checked><span class="grow"><b>' + esc(x.name) + '</b>' + (x.price ? ' <span class="small muted">' + esc(x.price) + '</span>' : '') +
      '<div class="small muted">' + esc([x.where, x.note].filter(Boolean).join('・')) + '</div></span></label></div>').join('') + '<button class="btn sec block" id="v_gift" style="margin-top:6px">🎁 勾選的加入伴手禮清單</button></div>';
    if ((d.transport || []).length) h += '<h2>🚃 交通資訊</h2><div class="card">' + d.transport.map((x) => '<div class="small" style="margin:6px 0">' + tlink(d, x.t) + esc(x.text) + '</div>').join('') + '</div>';
    h += '<p class="small muted">整理：AI（' + esc(d.model || 'Gemini') + '），可能有錯，店家資訊請以 Google 地圖為準。地點位置：Google 地圖。</p>';

    const withGeo = P.filter((p) => p.lat != null);
    h += '<div class="sticky-bar"><button class="btn" id="v_add"' + (on ? '' : ' disabled') + '>加入口袋名單（' + on + '）</button>' +
      '<button class="btn sec" id="v_kml"' + (withGeo.length ? '' : ' disabled') + '>🗺️ 存到 Google 我的地圖</button></div>';
    view.innerHTML = h;

    view.querySelectorAll('[data-on]').forEach((b) => (b.onchange = async () => { P[+b.dataset.on].on = b.checked; await save(); result(view, id); }));
    view.querySelectorAll('[data-gp]').forEach((b) => (b.onclick = () => { const p = P[+b.dataset.gp]; TH.gplace({ name: p.gname || p.name, gid: p.gid }); }));
    view.querySelectorAll('[data-alt]').forEach((b) => (b.onclick = () => alt(view, id, d, +b.dataset.alt, save)));
    TH.$('#v_add', view).onclick = async () => {
      const mine = await TH.docs.list('place');
      let n = 0;
      for (const p of P) {
        if (!p.on || p.placeId || !p.gid) continue;
        const dup = mine.find((x) => x.data.gid === p.gid);
        if (dup) { p.placeId = dup.id; continue; }
        const note = [p.why, p.items ? '推薦：' + p.items : '', p.tips ? '注意：' + p.tips : ''].filter(Boolean).join('\n');
        const pd = await TH.docs.save('place', {
          name: p.name, local: p.local || '', type: p.type, country: d.country || '', city: p.city || d.city || '', area: '',
          note: [note, p.hours ? '營業：' + p.hours : ''].filter(Boolean).join('\n'), tags: [d.platform || 'YouTube'], shots: [], img: p.img || '', url: at(d, p.t) || d.url, platform: d.platform || 'YouTube', srcId: id,
          gid: p.gid, lat: p.lat, lng: p.lng, geoAt: p.geoAt, status: '已確認', source: String(d.platform || 'youtube').toLowerCase(),
        }, { trip: null });
        p.placeId = pd.id; n++;
      }
      await save(); TH.toast(n ? '已加進口袋名單 ' + n + ' 個' : '都已經在口袋名單了'); result(view, id);
    };
    TH.$('#v_kml', view).onclick = () => kml(d, withGeo);
    const vg = TH.$('#v_gift', view);
    if (vg) vg.onclick = async () => {
      const pick = [...view.querySelectorAll('[data-sv]')].filter((x) => x.checked).map((x) => d.souvenirs[+x.dataset.sv]);
      const n = await TH.souvenir.addMany(pick, { city: d.city, country: d.country, url: d.url, srcId: id, source: String(d.platform || 'video').toLowerCase() });
      await TH.souvenir.handled(id, pick.map((x) => String(x.name).trim()));
      TH.toast(n ? '已加入伴手禮清單 ' + n + ' 項' : '都已經在清單裡了');
    };
  }

  /* 換一個：顯示其他候選，或自己輸入關鍵字重找 */
  function alt(view, id, d, i, save) {
    const p = d.places[i];
    const card = TH.sheet.open('<h3>' + esc(p.name) + '：選正確的地點</h3><div class="row" style="gap:6px"><input type="text" id="a_q" class="grow" value="' + esc([p.local || p.name, p.city || d.city].filter(Boolean).join(' ')) + '"><button class="btn small" id="a_go">搜尋</button></div><div id="a_list" style="margin-top:8px"></div>');
    const draw = (list) => {
      TH.$('#a_list', card).innerHTML = list.length ? list.map((c, k) => '<button class="opt" data-k="' + k + '" style="width:100%;text-align:left"><span><b>' + esc(c.gname) + '</b><br><span class="small muted">' + esc(c.addr) + '</span>' +
        (STATUS[c.status] ? '<br><span class="small">' + STATUS[c.status] + '</span>' : '') + '</span><span class="small">' + (c.gid === p.gid ? '✓ 目前' : '選這個') + '</span></button>').join('') + '<p class="small muted">資料來源：Google 地圖</p>' : '<p class="muted">沒有找到，換個關鍵字試試（例如加上分店名、日文名稱）。</p>';
      TH.$('#a_list', card).querySelectorAll('[data-k]').forEach((b) => (b.onclick = async () => {
        const c = list[+b.dataset.k];
        Object.assign(p, { gid: c.gid, gname: c.gname, lat: c.lat, lng: c.lng, geoAt: Date.now(), on: true });
        (CAND[id] = CAND[id] || [])[i] = list;
        await save(); TH.sheet.close(); result(view, id);
      }));
    };
    const run = async () => {
      TH.$('#a_list', card).innerHTML = '<p class="muted">搜尋中…</p>';
      try { draw((await TH.api('places.search', { q: TH.$('#a_q', card).value.trim() })).cands); } catch (e) { TH.$('#a_list', card).innerHTML = '<p>搜尋失敗：' + esc(e.message) + '</p>'; }
    };
    TH.$('#a_go', card).onclick = run;
    if ((CAND[id] || [])[i] && CAND[id][i].length) draw(CAND[id][i]); else run();
  }

  /* KML：匯入 Google「我的地圖」後，手機 Google 地圖 App 的「已儲存 › 地圖」就看得到 */
  function kml(d, list) {
    const x = (s) => String(s == null ? '' : s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
    const body = list.map((p) => '<Placemark><name>' + x((ICON[p.type] || '') + ' ' + p.name) + '</name><description>' +
      x([p.local, p.why, p.items ? '推薦：' + p.items : '', p.tips ? '注意：' + p.tips : '', at(d, p.t) || d.url].filter(Boolean).join('\n')) +
      '</description><Point><coordinates>' + p.lng + ',' + p.lat + ',0</coordinates></Point></Placemark>').join('');
    const name = (d.title || 'YouTube 影片').replace(/[\\/:*?"<>|#&']/g, ' ').slice(0, 60).trim();
    const doc = '<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>' + x(name) + '</name>' + body + '</Document></kml>';
    const file = new File([doc], name + '.kml', { type: 'application/vnd.google-earth.kml+xml' });
    const tip = '<h3>存到 Google 我的地圖</h3><ol class="small" style="padding-left:18px">' +
      '<li>先按下面「下載 KML 檔」。</li><li>用電腦打開 <b>google.com/mymaps</b> →「建立新地圖」→ 圖層下方「匯入」→ 選這個檔案。</li>' +
      '<li>完成後，手機 Google 地圖 App 的「已儲存 › 地圖」就會出現這張地圖，每個地點都有影片的推薦理由。</li></ol>' +
      '<p class="small muted">Google 沒有開放讓 App 直接把地點加進你的「已儲存清單」。只想存一兩個地點的話，在每個地點按「Google 地圖」打開後，按「儲存」就可以。</p>' +
      '<button class="btn" id="k_dl" style="width:100%">下載 KML 檔</button>';
    const card = TH.sheet.open(tip);
    TH.$('#k_dl', card).onclick = async () => {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    };
  }

  TH.video = { home, result };
})();
