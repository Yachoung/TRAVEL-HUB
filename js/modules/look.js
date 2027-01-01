/* 新風格共用：插畫、每天的主題、路線示意圖、分類圖示。只用行程裡已經有的資料，不編內容 */
(function () {
  'use strict';
  const { esc, icon } = TH, DD = TH.dd, D = window.TH_DAY, X = window.TH_TAX, A = window.TH_ART, L = (TH.look = {});
  const src = (k) => 'img/scenes/' + k + '.webp';
  const SC = [['城・史蹟', 'castle'], ['溫泉', 'onsen'], ['海岸・湖泊', 'sea'], ['花・紅葉', 'sakura'], ['美術館・博物館', 'museum'], ['神社・寺', 'temple'], ['建築・街景', 'town'], ['商店街', 'town'], ['市場', 'town'], ['自然・公園', 'garden'], ['山岳・展望', 'garden'], ['見學・展望設施', 'town'], ['樂園・動物園・水族館', 'garden']];
  const EU = /奧地利|德國|捷克|瑞士|法國|義大利|西班牙|荷蘭|英國|匈牙利|波蘭|比利時|葡萄牙|丹麥|挪威|瑞典|芬蘭/;
  const eu = (t) => EU.test(t.country || '');
  const cat = (x) => X.catOf(x.cat || x.type, x.name);
  L.kind = (x) => { const c = cat(x); return /交通/.test(c) ? 'move' : c === '住宿' ? 'hotel' : X.CATS[c][0] === '吃喝' && c !== '市場' ? 'food' : c === '伴手禮' || c === '藥妝' || c === '超市・超商' || c === '百貨・商場' ? 'shop' : 'sight'; };
  /** 類別插畫都是日本樣子，只給日本用；其他國家沒有自己的圖就用小圖示，不拿日本的城和庭園充數 */
  const jp = (x, t) => (t && t.country ? /日本/.test(t.country) : x.lng == null || (+x.lng > 129 && +x.lat > 30));
  L.sceneOf = (x, t) => { if (x.art && !A.BY[x.art]) return src(x.art); const f = SC.find((q) => q[0] === cat(x)); return f && jp(x, t) ? src(f[1]) : ''; };
  /** 手繪素材（素材庫有才用）。回傳編號，沒有就空字串 */
  L.art = (x) => { if (x.rent && !x.art) return ''; const a = A.find(x, cat(x)); return x.art || !/^(pagoda|tahoto|stone-pagoda|torii|gate|castle|shrine)$/.test(a) || x.lng == null || x.lng > 129 ? a : ''; };   // 日本樣子的塔、鳥居、城不拿去畫韓國、越南的寺廟
  /** 小縮圖：手繪素材放在同一個米色底上，顏色才不會亂；沒有素材就用原本的圖示 */
  L.thumb = (x, size) => { const a = L.art(x); return a && A.BY[a].cat !== 'background' ? '<span class="th art"><img src="' + A.url(a) + '" alt="" loading="lazy"></span>' : a ? '<img class="th" src="' + A.url(a) + '" alt="">' : '<span class="th ic">' + icon(L.icon(x), size || 22) + '</span>'; };
  /** 水彩背景：有對得上的地方才用 */
  const BG = [[/札幌市?(鐘樓|時計台)/, 'snow-town'], [/四國(?!村)|四国(?!村)|松山城|道後|瀨戶內|瀬戸内/, 'seto-castle'], [/內藏山|晨靜樹木園|南怡島/, 'maple-pavilion'], [/首爾|青瓦台|北村韓屋|景福宮|昌德宮|德壽宮|韓國/, 'seoul-palace'], [/越南|會安|來遠橋/, 'hoi-an'], [/川越/, 'old-town-clock'], [/淺草|浅草/, 'asakusa'], [/東北|松島/, 'pine-isles'], [/哈修塔特|哈爾施塔特/, 'lake-town'], [/國王湖/, 'lake-chapel'], [/新天鵝堡|福森/, 'alps-valley'], [/庫倫洛夫|布拉格|捷克/, 'red-roofs'], [/奧地利|薩爾斯堡/, 'lake-town'], [/德國|慕尼黑/, 'alps-valley'], [/嵐山|竹林/, 'bamboo'], [/祇園|清水寺|高台寺/, 'gion'], [/紅葉|永觀堂|真如堂|東福寺/, 'maple-garden'], [/鴨川/, 'river'], [/大阪城/, 'osaka-castle']];
  L.bg = (txt) => { const f = BG.find((q) => q[0].test(txt || '')); return f ? A.url('bg-' + f[1]) : ''; };
  const rank = (x) => { const i = SC.findIndex((q) => q[0] === cat(x)); return i < 0 ? 99 : i; };
  const sights = (list) => list.filter((s) => L.kind(s.data) === 'sight');
  /** 旅程封面：地名有專屬插畫就用；沒有就看必去是什麼 */
  L.cover = (t, stops) => { const own = TH.extras && TH.extras.coverUrl(t.cover); if (own) return own; const w = L.bg([t.name, t.city, t.country].join(' ')) || (/京都/.test(t.city || '') ? A.url('bg-gion') : /大阪/.test(t.city || '') ? A.url('bg-osaka-castle') : ''); if (w) return w; const j = [t.name, t.city].join(' '); if (/北海道|札幌|小樽|函館|旭川|富良野/.test(j)) return A.url('bg-snow-town'); if (/東京/.test(j)) return A.url('bg-asakusa'); if (eu(t)) return src('alps'); if (t.country && !/日本/.test(t.country)) return src('flight'); const s = [t.city, t.name].join(' '); if (/京都|大阪|北海道|札幌|小樽|函館|旭川|富良野|青森|長野|奈良|金澤|鎌倉/.test(s)) return DD.scene(t, t.city); const m = sights(stops || []).filter((q) => q.data.must).sort((a, b) => rank(a.data) - rank(b.data))[0]; return (m && L.sceneOf(m.data, t)) || DD.scene(t, t.city); };
  /** 每天一張、整趟不重複：先用那天照片畫的（trip.dayArt），再用景點對得到的背景，最後才是類別插畫。都用過了就留空，改放小圖 */
  function pics(o) {
    const own = o.d.dayArt || {}, used = {}, out = {}, take = (k, u) => (u && !used[u] ? ((used[u] = 1), (out[k] = u)) : '');
    for (let k = 1; k <= o.n; k++) if (A.BY[own[k]]) take(k, A.url(own[k]));
    for (let k = 1; k <= o.n; k++) {
      if (out[k]) continue; const all = sights(o.stops.filter((s) => s.data.day === k).sort((a, b) => a.data.order - b.data.order)), l = all.filter((s) => s.data.must).sort((a, b) => rank(a.data) - rank(b.data)).concat(all.filter((s) => !s.data.must));
      l.some((s) => take(k, L.bg(s.data.name))) || l.some((s) => take(k, L.sceneOf(s.data, o.d))) || (!l.length && o.stops.some((s) => s.data.day === k && /機場|空港|airport/i.test(s.data.name)) && take(k, src('flight')));
    }
    return out;
  }
  /** 這天的主題和插畫：先看必去，再看景點，都沒有就寫經過哪裡 */
  L.day = (o, day) => {
    const list = o.stops.filter((s) => s.data.day === day).sort((a, b) => a.data.order - b.data.order), all = sights(list), must = all.filter((s) => s.data.must), pick = must.concat(all.filter((s) => !s.data.must)).slice(0, 2);
    const lead = (must.length ? must : all).slice().sort((a, b) => rank(a.data) - rank(b.data))[0], areas = list.map((s) => String(s.data.area || '').split('・')[0]).filter((a, i, l) => a && a !== l[i - 1]);
    const fly = list.some((s) => /機場|空港|airport/i.test(s.data.name));
    const pic = pics(o)[day] || '';
    return { list, title: pick.length ? pick.map((s) => s.data.name.split(/[＋（(]/)[0].trim()).join('、') : areas.length ? areas.join(' → ') : list.length ? list[0].data.name : '還沒安排', lead: (lead || list[0] || {}).data, img: pic || (fly && jp({}, o.d) ? src('flight') : L.cover(o.d, o.stops)), pic: !!pic, fly };
  };
  L.icon = (x, at) => { const k = L.kind(x); return k === 'food' ? (/咖啡/.test(cat(x)) ? 'coffee' : 'utensils') : k === 'hotel' ? 'hotel' : k === 'move' ? (x.rent ? 'car' : /機場|空港/.test(x.name) ? 'plane' : 'train-front') : k === 'shop' ? 'gift' : /花|公園/.test(cat(x)) ? 'sparkles' : 'landmark'; };
  L.what = (x, at) => { const k = L.kind(x); return k === 'food' ? (/咖啡|酒/.test(cat(x)) ? cat(x) : at < 630 ? '早餐' : at < 900 ? '午餐' : at < 1020 ? '點心' : '晚餐') : k === 'hotel' ? '住宿' : k === 'move' ? '交通' : cat(x); };
  L.legIcon = (l) => (DD.isWalk(l) ? 'footprints' : /航|飛|CI\d|BR\d/.test(l.mode) ? 'plane' : /渡輪|船/.test(l.mode) ? 'ship' : /計程車|開車|自駕/.test(l.mode) ? 'car' : /巴士|接駁|公車/.test(l.mode) && !/電車/.test(l.mode) ? 'bus' : 'train-front');
  /** 路線示意：照真實座標的相對位置畫，太遠的點（例如台灣的機場）不畫 */
  L.map = (rows, ends) => {
    const E = ends || {}, bed = (b) => (D.located(b) ? [{ n: '住', bed: 1, x: b }] : []);
    let p = bed(E.start).concat(rows.map((r, i) => ({ n: i + 1, x: r.s.data })), bed(E.end)).filter((q) => D.located(q.x));
    p = p.filter((q) => p.some((w) => w !== q && TH.plan.km(q.x, w.x) < 200)); if (p.length < 2) return '';
    const W = 326, H = 168, PD = 28, k = Math.cos((p[0].x.lat * Math.PI) / 180), xs = p.map((q) => q.x.lng * k), ys = p.map((q) => -q.x.lat), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys), z = Math.min((W - PD * 2) / Math.max(b - a, 1e-4), (H - PD * 2) / Math.max(d - c, 1e-4));
    p.forEach((q, i) => { q.px = W / 2 + (xs[i] - (a + b) / 2) * z; q.py = H / 2 + (ys[i] - (c + d) / 2) * z; });
    const g = []; p.forEach((q) => { const f = g.find((w) => Math.hypot(w.px - q.px, w.py - q.py) < 25); if (f) { if (!f.ns.includes(q.n)) f.ns.push(q.n); } else g.push({ px: q.px, py: q.py, ns: [q.n], x: q.x }); });
    let line = ''; p.forEach((q, i) => { if (!i) { line = 'M' + q.px.toFixed(1) + ' ' + q.py.toFixed(1); return; } const o = p[i - 1], mx = (o.px + q.px) / 2 + (q.py - o.py) * 0.14, my = (o.py + q.py) / 2 - (q.px - o.px) * 0.14; line += 'Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + q.px.toFixed(1) + ' ' + q.py.toFixed(1); });
    let grid = ''; for (let i = 1; i < 9; i++) grid += 'M' + i * 37 + ' 0V' + H; for (let i = 1; i < 5; i++) grid += 'M0 ' + i * 35 + 'H' + W;
    const pt = (x) => x.lat + ',' + x.lng, mid = p.slice(1, -1).slice(0, 9).map((q) => pt(q.x)).join('|'), url = 'https://www.google.com/maps/dir/?api=1&origin=' + pt(p[0].x) + '&destination=' + pt(p[p.length - 1].x) + (mid ? '&waypoints=' + encodeURIComponent(mid) : '') + (rows.some((r) => r.leg && r.leg.car) ? '&travelmode=driving' : '');
    return '<div class="rmap"><button class="rmo" aria-label="打開這天的地圖"></button><svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><path d="' + grid + '" stroke="#e4e6df" stroke-width="1"/><path d="' + line + '" fill="none" stroke="#1f2937" stroke-width="2" stroke-dasharray="1 6" stroke-linecap="round"/>' +
      g.map((q) => { const nn = q.ns.filter((n) => n !== '住'), t = (nn.length < q.ns.length ? '住' + (nn.length ? '·' : '') : '') + (nn.length > 2 ? nn[0] + '–' + nn[nn.length - 1] : nn.join('·')), w = t.length > 1 ? 12 + t.length * 7.5 + (t[0] === '住' ? 6 : 0) : 24; return '<rect x="' + (q.px - w / 2).toFixed(1) + '" y="' + (q.py - 12).toFixed(1) + '" width="' + w + '" height="24" rx="12" fill="' + (nn.some((n) => rows[n - 1].s.data.must) ? '#c2410c' : '#1f2937') + '" stroke="#fff" stroke-width="2"/><text x="' + q.px.toFixed(1) + '" y="' + (q.py + 4.5).toFixed(1) + '" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">' + t + '</text>'; }).join('') + '</svg><span class="rmt">' + icon('map', 16) + '看地圖</span></div><a class="rgo" target="_blank" rel="noopener" href="' + esc(url) + '">用 Google 地圖看交通路線</a>';
  };
  /** 名稱後面括號的說明另外放小字 */
  L.name = (n) => { const m = /^(.+?)\s*[（(]([^（）()]+)[）)]$/.exec(n || ''); return m ? [m[1], m[2]] : [n || '', '']; };
  /** 這裡要做什麼：stop.do＝[{t: 看|吃|買|走|玩, x, min}]、stop.more＝[{name, x}] 時間多或想換的選擇、stop.src＝[{name, url}]、stop.srcAt＝查證日期 */
  const DOI = { 看: 'eye', 吃: 'utensils', 買: 'gift', 走: 'footprints', 玩: 'sparkles' };
  L.todo = (x, all) => { const l = x.do || []; if (!l.length) return ''; const s = all ? l : l.slice(0, 3); return '<ul class="dos">' + s.map((q) => '<li>' + icon(DOI[q.t] || 'eye', 16) + '<span>' + esc(q.x) + (q.min ? ' <small>約 ' + q.min + ' 分</small>' : '') + '</span></li>').join('') + '</ul>' + (!all && l.length > 3 ? '<span class="nt">還有 ' + (l.length - 3) + ' 項</span>' : ''); };
  L.more = (x, id) => ((x.more || []).length ? '<div class="alt"><b>想換或時間多的話</b>' + x.more.map((q, i) => (q.gid ? '<div class="btw bk"><p><strong>' + esc(q.name) + '</strong>' + esc(q.x) + '</p>' + (id ? '<button data-more="' + id + '" data-q="' + i + '">加入</button>' : '') + '</div>' : '<p><strong>' + esc(q.name) + '</strong>' + esc(q.x) + '</p>')).join('') + '</div>' : '') + ((x.src || []).length ? '<p class="cap srcs">資料來源：' + x.src.map((q) => '<a target="_blank" rel="noopener" href="' + esc(q.url) + '">' + esc(q.name) + '</a>').join('、') + (x.srcAt ? '（' + esc(x.srcAt.slice(5).replace('-', '/')) + ' 查）' : '') + '</p>' : '');
  L.unbooked = (o) => o.stops.filter((s) => s.data.day && s.data.needBook && !DD.booked(o, s.id));
})();
