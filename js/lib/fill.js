/* 補滿一天：大景點為主，周邊搭小吃、點心或咖啡，再順便購物（使用者 12/22 定的排法）。只算、不碰畫面、不連線。
 * day：{ weekday, limit, steps, end:'最晚幾點排到'(分鐘), rows:[{id, kind, name, lat, lng, arrive, leave, leg(到這站的分鐘), fixed}] }
 * near：{ 站的 id: {eat:[…], shop:[…]} }（places.around 的結果）；day.wait：待排的景點 [{id, name, lat, lng, stay, steps}]，空很久時優先排
 * 下一站是「回飯店放行李」時可以晚一點回去（晚餐趕得上就好），會多回傳 shift＝那一站要延後幾分鐘。
 * 回傳 [{after: 站的 id, kind:'eat'|'shop', half:'早上'|'下午', p, start, stay, walk, km}]，start 是預計幾點到 */
(function (root) {
  'use strict';
  const NOON = 750, STAY = { eat: 40, shop: 40 }, STEPS = { eat: 400, shop: 900 }, SLACK = 10;   // 12:30 前算早上；前後多留 10 分
  const M = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const km = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  const move = (d) => (d * 1.3 <= 1.2 ? walkMin(d) : Math.round(18 + d * 1.3 * 2.2));
  const walkMin = (d) => Math.round(d * 1.3 * 14) + 2;
  /** 那個時間有沒有開：沒有營業時間資料回 null（不當作有開） */
  function openAt(p, wd, at, stay) {
    const q = p.periods; if (!q || !q.length || wd == null) return null; if (q.length === 1 && !q[0].c) return true;
    return q.some((v) => { const o = M(v.o), c = M(v.c), e = c <= o ? c + 1440 : c; return (v.d === wd && at >= o && at + stay <= e) || (v.d === (wd + 6) % 7 && c <= o && at + stay <= c); });
  }
  const half = (t) => (t < NOON ? '早上' : '下午');
  /** 分數：評分、評論數、離多近。評論太少的不會衝到前面 */
  const score = (p, d) => (p.rating || 0) + Math.min(1, Math.log10(1 + (p.count || 0)) / 4) - d * 0.9;
  function pick(list, from, to, at, room, wd, used, kind) {
    const c = [];
    (list || []).forEach((p) => {
      if (used[p.gid] || used[p.name]) return; const d = km(from, p); if (d > 1) return;
      const w = walkMin(d), back = to ? Math.max(0, walkMin(km(p, to)) - walkMin(km(from, to))) : 0, stay = STAY[kind]; if (to && km(from, to) < 2 && w + stay + back + SLACK > room) return; if (w + stay + SLACK > room) return;
      const op = openAt(p, wd, at + w, stay); if (op === false) return;
      c.push({ p, km: d, walk: w, stay, start: at + w, sure: op === true, s: score(p, d) - (op ? 0 : 0.6) });
    });
    return c.sort((a, b) => b.s - a.s)[0] || null;
  }
  function plan(day, near) {
    const out = [], used = {}, rows = day.rows || [], has = { 早上: {}, 下午: {} }; let steps = day.steps || 0;
    rows.forEach((r) => { used[r.name] = 1; if (r.gid) used[r.gid] = 1; const h = has[half(r.arrive)]; if (r.kind === 'shop' || r.shop) h.shop = 1; if (r.kind === 'snack') h.eat = 1; });
    rows.forEach((r, i) => {
      if (r.lat == null || r.kind === 'move' || r.kind === 'hotel') return;
      const nx = rows[i + 1], src = near[r.id]; if (!src) return;
      if (r.kind === 'food' && nx && nx.kind !== 'food' && nx.arrive - r.leave < 45) return;
      let at = r.leave, from = r, h = half(at); if (h === '下午' && at < 780) h = '下午';
      const nn = rows[i + 2], soft = nx && nx.kind === 'hotel' && nx.fixed && nn ? Math.max(0, (nn.fixed ? nn.arrive - (nn.leg || 0) : (day.end || 1050) + 60) - nx.leave + Math.max(0, nx.stay - 15)) : 0;
      const lim = nx ? (nx.fixed ? nx.arrive - (nx.leg || 0) : null) : day.end || 1050;
      /* 後面的站沒有約好時間：可以往後推，但整天不能超過 end */
      const push = nx && lim == null; let room = push ? Math.max(0, (day.end || 1050) - (day.last || nx.leave)) : lim + soft - at; if (push) room = Math.min(room, 110);
      /* 空很久：先把待排裡 5 公里內、裝得下的景點排進來，剩下的時間再搭點心和購物 */
      if (room >= 100 && !(r.kind === 'food' && nx && nx.kind === 'food')) {
        const w = (day.wait || []).filter((x) => !used[x.id] && x.lat != null).map((x) => { const d = km(from, x), go = move(d), back = nx && nx.lat != null ? Math.max(0, move(km(x, nx)) - (nx.leg || move(km(from, nx)))) : 0; return { x, d, go, need: go + x.stay + back + SLACK }; })
          .filter((q) => q.d <= (q.x.ext ? 3 : 5) && q.need <= room && steps + (q.x.steps || 2500) + 600 <= (day.limit || 18000)).sort((a, b) => a.d + (a.x.ext ? 6 - (a.x.rating || 0) : 0) - b.d - (b.x.ext ? 6 - (b.x.rating || 0) : 0))[0];
        if (w) { out.push({ after: r.id, kind: 'sight', half: h, p: w.x, start: at + w.go, stay: w.x.stay, walk: w.go, km: w.d, sure: true }); used[w.x.id] = 1; steps += (w.x.steps || 2500) + 600; at += w.need - SLACK; room -= w.need - SLACK; if (push) day.last = (day.last || nx.leave) + w.need - SLACK; if (w.d > 0.6) return; }
      }
      ['eat', 'shop'].forEach((k) => {
        if (has[h][k] || (r.kind === 'food' && k === 'eat')) return; if (k === 'eat' && h === '早上' && nx && nx.kind === 'food' && nx.arrive - at < 75) return;   // 馬上要吃午餐就不排點心
        if (steps + STEPS[k] > (day.limit || 18000)) return; const c = pick(src[k], from, nx && nx.lat != null ? nx : null, at, room, day.weekday, used, k); if (!c) return;
        out.push({ after: r.id, kind: k, half: h, p: c.p, start: c.start, stay: c.stay, walk: c.walk, km: c.km, sure: c.sure }); used[c.p.gid] = used[c.p.name] = 1; has[h][k] = 1; steps += STEPS[k] + Math.round(c.km * 1350 * 1.3);
        const spent = c.walk + c.stay; at += spent; room -= spent; from = c.p; if (soft && at + SLACK > lim) out[out.length - 1].shift = { id: nx.id, to: nx.arrive + at + SLACK - lim }; if (push) day.last = (day.last || nx.leave) + spent;
      });
    });
    return out;
  }
  /** 哪個半天太空。rows 同上 */
  function thin(day) {
    const rows = day.rows || [], out = []; if (!rows.length) return out;
    [['早上', 540, 720], ['下午', 780, 1050]].forEach(([n, a, b]) => {
      const inn = rows.filter((r) => r.arrive < b && r.leave > a), move = rows.reduce((m, r) => m + Math.max(0, Math.min(b, r.arrive) - Math.max(a, r.arrive - (r.leg || 0))), 0), stay = inn.reduce((m, r) => m + Math.min(b, r.leave) - Math.max(a, r.arrive), 0);
      const free = b - a - move - stay, main = inn.filter((r) => r.kind === 'sight' || r.kind === 'shop' || r.kind === 'snack'), big = inn.some((r) => r.stay >= 240);
      if (big || move > (b - a) * 0.6 || inn.some((r) => r.kind === 'move')) return;
      if (free >= 75) out.push({ half: n, why: '約 ' + Math.round(free / 15) * 15 + ' 分沒有安排' }); else if (main.length === 1) out.push({ half: n, why: '只排了' + main[0].name });
    });
    return out;
  }
  /** 哪些站附近值得查（一個半天最多查 1 個，省 Google 次數）：優先時間最空的大景點 */
  function anchors(day) {
    const rows = day.rows || [], best = {};
    rows.forEach((r, i) => { if (r.lat == null || (r.kind !== 'sight' && r.kind !== 'shop')) return; const nx = rows[i + 1], gap = nx ? (nx.fixed && nx.kind === 'hotel' ? 90 : nx.fixed ? nx.arrive - (nx.leg || 0) - r.leave : 60) : (day.end || 1050) - r.leave, h = half(r.leave); if (gap < 55) return; if (!best[h] || gap > best[h].gap) best[h] = { id: r.id, gap, lat: r.lat, lng: r.lng }; });
    return Object.values(best);
  }
  /* ---------- 休息站（使用者 12/25）：上午 10 點、下午 3 點各一次 ----------
   * A→B 之間剛好是休息時間：到 B 還不晚就在 B 附近休息再逛；到 B 已經接近午餐、晚餐（或 B 就是吃飯的地方）就改在 A 附近。 */
  const TEA = { 早上: { at: 600, from: 540, to: 660, meal: '午餐' }, 下午: { at: 900, from: 810, to: 990, meal: '晚餐' } };
  const HM = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(Math.round(n) % 60).padStart(2, '0');
  const spot = (r) => !!r && r.lat != null && ['move', 'hotel', 'food'].indexOf(r.kind) < 0;
  /** 回傳 [{id, name, lat, lng, when:'before'|'after', at, why, best}]，best＝建議的那一個，排第一 */
  function tea(day, half) {
    const rows = day.rows || [], w = TEA[half], out = []; let best = null;
    const mk = (r, when, why) => ({ id: r.id, name: r.name, lat: r.lat, lng: r.lng, when, at: when === 'before' ? r.arrive : r.leave, why });
    const gaps = rows.map((a, i) => ({ a, b: rows[i + 1], i })).filter((g) => g.b).map((g) => Object.assign(g, { d: w.at < g.a.leave ? g.a.leave - w.at : w.at > g.b.arrive ? w.at - g.b.arrive : 0 })).filter((g) => spot(g.a) || spot(g.b)).sort((x, y) => x.d - y.d);
    const g = gaps[0];
    if (g) {
      const { a, b } = g, meal = b.kind === 'food', late = b.arrive > w.to;
      if (spot(b) && !late && b.arrive >= w.from) best = mk(b, 'before', HM(b.arrive) + ' 到 ' + b.name + '，先在附近休息再逛');
      else if (spot(a) && a.leave >= w.from - 30) best = mk(a, 'after', meal ? '下一站就是吃飯，改在 ' + a.name + ' 附近休息' : late ? '到 ' + b.name + ' 已經 ' + HM(b.arrive) + '，接近' + w.meal + '，改在 ' + a.name + ' 附近休息' : '逛完 ' + a.name + ' 剛好可以休息');
    } else if (rows.length === 1 && spot(rows[0])) best = mk(rows[0], 'after', '這天只有這一站');
    rows.forEach((r) => {
      if (!spot(r) || (best && r.id === best.id)) return; const inside = (t) => t >= w.from - 30 && t <= w.to + 30;
      if (inside(r.arrive)) out.push(mk(r, 'before', HM(r.arrive) + ' 到，先休息再逛')); else if (inside(r.leave)) out.push(mk(r, 'after', HM(r.leave) + ' 逛完再休息')); else if (r.arrive < w.at && r.leave > w.at) out.push(mk(r, 'after', '這段時間都在這裡，逛完再休息'));
    });
    if (!best && out.length) best = out.shift();
    return best ? [Object.assign(best, { best: true })].concat(out) : [];
  }
  const CHAIN = /7-?eleven|セブン|family ?mart|ファミリーマート|lawson|ローソン|ダイソー|daiso|セリア|uniqlo|ユニクロ|^gu\b|ジーユー|無印|muji|ドン・?キホーテ|don quijote|唐吉訶德|イオン|aeon|ニトリ|nitori|starbucks|星巴克|スターバックス|ドトール|doutor|mcdonald|麥當勞|マクドナルド|ミスタードーナツ|mister donut|ヤマダ|ビックカメラ|ヨドバシ|マツモト|ウエルシア|ツルハ|can ?do|3coins|zara|h&m|olive young|다이소|스타벅스|vinmart|winmart|circle k|gs25/i;
  const LOCAL = /本店|本舗|本家|総本|老舗|名産|銘菓|物産|特産|土産|みやげ|商店街|市場|酒蔵|酒造|工房|焼|伝統|名店|시장|특산|기념|전통|chợ|đặc sản|làng nghề|market|local|handmade|craft/i;
  /** 附近的店照評分、評論數、距離排。購物優先當地的店，連鎖店不列。at：預計到的時間 */
  function near(list, from, at, wd, kind, used, max) {
    const seen = {};
    return (list || []).filter((p) => p.lat != null && !(used || {})[p.gid] && !(used || {})[p.name] && !seen[p.gid] && (seen[p.gid] = 1) && !CHAIN.test(p.name)).map((p) => {
      const d = km(from, p), w = walkMin(d), op = openAt(p, wd, at + w, 30);
      return { p, km: d, walk: w, start: at + w, stay: STAY[kind], sure: op === true, open: op, local: LOCAL.test(p.name + ' ' + (p.type || '')), s: score(p, d) + (kind === 'shop' && LOCAL.test(p.name + ' ' + (p.type || '')) ? 0.7 : 0) - (op ? 0 : 0.5) };
    }).filter((c) => c.km <= 1.2 && c.open !== false && (c.p.rating || 0) >= 3.7).sort((a, b) => b.s - a.s).slice(0, max || 5);
  }
  /** 加了休息站之後，下一個約好時間的站會晚幾分鐘（0＝來得及） */
  function squeeze(day, a, c) {
    const rows = day.rows || [], i = rows.findIndex((r) => r.id === a.id); if (i < 0) return 0; let extra = c.walk * 2 + c.stay;
    for (let k = a.when === 'before' ? i : i + 1; k < rows.length; k++) { const r = rows[k], pv = rows[k - 1]; if (r.fixed) return Math.max(0, extra - Math.max(0, r.arrive - (pv ? pv.leave + (r.leg || 0) : r.arrive))); }
    return 0;
  }
  /** 步數太少＝這天可能很空。整天在移動、或第一天最後一天有長途交通的不算 */
  function low(day) { const rows = day.rows || [], mv = rows.reduce((m, r) => m + (r.kind === 'move' ? r.leave - r.arrive + (r.leg || 0) : (r.leg || 0) >= 60 ? r.leg : 0), 0); return !!rows.length && !!day.min && day.steps < day.min && mv < 180 && !(day.edge && rows.some((r) => r.kind === 'move')); }
  /** 兩站中間最適合加景點的位置：空檔最大、而且相距不遠的取中點，太遠就取前一站 */
  function middle(day) {
    const rows = (day.rows || []).filter((r) => r.lat != null && r.kind !== 'hotel'); let b = null;
    rows.forEach((r, i) => { const n = rows[i + 1], gap = n ? n.arrive - r.leave - (n.leg || 0) + (n.fixed ? 0 : 45) : Math.max(0, (day.end || 1050) - r.leave); if (gap >= 45 && (!b || gap > b.gap)) { const d = n ? km(r, n) : 0; b = { gap, after: r.id, name: r.name, next: n && n.name, lat: n && d <= 5 ? (r.lat + n.lat) / 2 : r.lat, lng: n && d <= 5 ? (r.lng + n.lng) / 2 : r.lng, km: d }; } });
    return b;
  }
  const api = { score, plan, thin, anchors, openAt, km, walkMin, tea, near, squeeze, low, middle };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_FILL = api;
})(this);
