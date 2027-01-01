/* 每天的交通方式：大眾運輸、只搭電車地鐵、只搭公車、自駕（使用者 2026-12-31）。只算，不連線、不碰畫面。
 * 存在哪裡：
 *   trip.plan.go      {第幾天: 'rail'|'bus'|'car'}，沒寫＝大眾運輸
 *   trip.plan.goBack  {第幾天: 方式}：回住宿那一段自己另外選的
 *   stop.data.go      到這一站的那一段自己另外選的：transit、rail、bus、car、taxi、walk
 *   stop.data.rent    'out'＝在這裡租車、'in'＝在這裡還車。租車後到還車前自動全部開車，跨天也延續
 *   trip.plan.goWas   {第幾天: {id: {arrive, autoAt, order}}}：第一次改方式之前的時間，改回來時照原本的放回去
 * 查好的班次（stop.data.move）不刪，只是開車時不用它；改回大眾運輸就回來了。 */
(function (root) {
  'use strict';
  const MODES = { transit: '大眾運輸', rail: '只搭電車', bus: '只搭公車', car: '自駕' }, ONE = Object.assign({}, MODES, { taxi: '計程車', walk: '走路' });
  const PARK = 5, NEAR = 0.8, r0 = Math.round;   // 找車位和走過去 5 分；800 公尺內車停著走路去
  const ok = (p) => !!p && p.lat != null && p.lat !== '' && isFinite(p.lat);
  const hm = (n) => (n >= 60 ? Math.floor(n / 60) + ' 小時' + (n % 60 ? ' ' + (n % 60) + ' 分' : '') : n + ' 分');
  /** 查好的那一段是搭什麼 */
  const kinds = (m) => { const s = String((m && m.mode) || ''); return { plane: /航|飛機|CI\d|BR\d/.test(s), ship: /渡輪|船|フェリー/.test(s), bus: /巴士|公車|接駁/.test(s), rail: /特急|新幹線|電車|電鐵|琴電|地鐵|捷運|高鐵|火車|JR/.test(s), taxi: /計程車/.test(s), car: /開車|自駕/.test(s), walk: /^走路/.test(s) }; };
  const set = (x) => !!(x.move && +x.move.min);

  /** 沒有 Google 路線時估開車幾分：市區慢、郊外快、長途走高速公路。d＝實際路程公里。用四國 7 段 Google 實際時間校正過（2027-01-02） */
  const driveMin = (d) => r0(d <= 5 ? 3 + d * 2.6 : d <= 30 ? 16 + (d - 5) * 1.05 : 42.25 + (d - 30) * 0.72);

  /**
   * 整趟每一段怎麼去。stops：[{id, data}]；n 天數；plan＝trip.plan
   * 回傳 {leg:{站 id:{mode, keep, off, own}}, back:{天:{mode, own}}, held:{天: 這天有沒有在租車}, warn:[{day, id, text}], rent}
   *  keep＝沿用查好的班次；off＝想搭的跟查好的不一樣，先沿用；own＝這一段自己另外選的
   */
  function resolve(stops, n, plan) {
    const go = (plan && plan.go) || {}, goBack = (plan && plan.goBack) || {}, out = { leg: {}, back: {}, held: {}, warn: [], rent: stops.some((s) => s.data.rent && s.data.day > 0) };
    let car = false, port = false, pick = null;   // port＝車沒上船，人搭船過去了
    for (let d = 1; d <= n; d++) {
      const L = stops.filter((s) => s.data.day === d).sort((a, b) => (a.data.order || 0) - (b.data.order || 0)), day = MODES[go[d]] ? go[d] : 'transit';
      /* 有租車點的旅程，車在手上才能開；沒有租車點就當成整天都有車（開自己的車，或租還車點還沒放） */
      const drive = () => !port && (car || (day === 'car' && !out.rent)), base = () => (day === 'car' ? 'transit' : day);
      out.held[d] = car;
      L.forEach((s) => {
        const x = s.data, k = kinds(set(x) ? x.move : null), own = ONE[x.go] ? x.go : '', r = { mode: own || (x.rent !== 'out' && drive() ? 'car' : base()), keep: false, off: '', own: !!own };
        if (x.rent === 'out' && r.mode === 'car') r.mode = 'transit';
        if (own === 'car') port = false;
        if (set(x)) {
          if (k.plane || (k.walk && !own) || (k.ship && own !== 'walk' && own !== 'taxi')) r.keep = true;
          else if (r.mode === 'car') r.keep = k.car; else if (r.mode === 'taxi') r.keep = k.taxi; else if (r.mode === 'walk') r.keep = false;
          else { r.keep = !k.car; if (r.mode === 'rail' && k.bus) r.off = '巴士'; if (r.mode === 'bus' && k.rail) r.off = '電車'; }
          if (k.ship && own !== 'car' && (car || (day === 'car' && !out.rent))) { port = !port; if (port) { r.sea = true; out.warn.push({ day: d, id: s.id, text: '這段搭船，先當成車沒有上船，島上照大眾運輸算。要把車開上船，就把島上那幾段改成開車，再另外訂車位' }); } }
        }
        out.leg[s.id] = r;
        if (x.rent === 'out') { car = true; pick = s; port = false; } if (x.rent === 'in') { if (!car) out.warn.push({ day: d, id: s.id, text: '還沒租車就先還車，檢查租車點和還車點的順序' }); car = false; pick = null; }
      });
      if (L.some((s) => s.data.rent === 'out')) out.held[d] = true;
      if (!out.held[d] && day === 'car' && out.rent) out.warn.push({ day: d, id: '', text: '這天選了自駕，但沒有在租車期間，先照大眾運輸算' });
      const b = ONE[goBack[d]] ? goBack[d] : ''; out.back[d] = { mode: b || (drive() ? 'car' : base()), keep: false, off: '', own: !!b };
    }
    if (pick) out.warn.push({ day: pick.data.day, id: pick.id, text: '還沒有放還車點' });
    return out;
  }
  /** 這一天跟「什麼都沒選」比，有沒有不一樣 */
  const plain = (R, day, stops) => R.back[day].mode === 'transit' && stops.filter((s) => s.data.day === day).every((s) => { const r = R.leg[s.id]; return !r || (r.mode === 'transit' && (r.keep || !set(s.data) || kinds(s.data.move).car)); });
  const sign = (R, day, stops) => stops.filter((s) => s.data.day === day).map((s) => { const r = R.leg[s.id] || {}; return s.id + (r.mode === 'rail' || r.mode === 'bus' ? 'transit' : r.mode) + (r.keep ? 1 : 0); }).join() + '|' + R.back[day].mode;

  /**
   * 給 dayplan 用的算法。P＝{km(a,b), est(a,b), real(a,b,rt)}；R＝resolve 的結果；start＝早上車停的地方（住宿）
   * 開車時記得車停在哪：附近走路去的話，下一段要先走回停車的地方
   */
  function maker(P, R, day, start, steps) {
    let at = null;
    const here = (a, b) => ok(a) && ok(b) && P.km(a, b) < 0.15, foot = (d) => r0(d * 14) + 3, walk = (d) => ({ mode: '走路', min: foot(d), steps: r0(d * 1350), km: d, walk: true });
    const drive = (a, b, rt, hub) => {
      const d = P.km(a, b) * 1.3, near = ok(at) ? P.km(at, a) * 1.3 : 0, far = near > 3, w = near > 0.15 && !far ? foot(near) : 0, g = rt && rt.mode === 'DRIVE' && rt.min && P.same(a, b, rt) ? rt : null, m = g ? g.min : driveMin(d), pk = hub ? 0 : PARK, km = g ? g.km : d; at = b;
      return { mode: '開車', min: m + w + pk, steps: (hub ? 100 : 400) + r0((w ? near : 0) * 1350), km, car: true, park: !!pk, real: !!g, est: !g, warn: far ? '車停在別的地方，要先回去開' : '',
        note: '約 ' + hm(m + w + pk) + (g ? '' : '（估算）') + '，' + (km < 1 ? '不到 1' : r0(km)) + ' 公里' + (w ? '，先走回停車處 ' + w + ' 分' : '') + (pk ? '，含停車 ' + pk + ' 分' : '') };
    };
    function leg(a, b, rt, r, end) {
      const d = P.km(a, b) * 1.3;
      if (r.mode === 'car') { if (here(a, b) && (!ok(at) || here(at, a))) return Object.assign(walk(d), { min: 2 }); const hub = end || !!b.rent, bed = (end || /住宿|飯店/.test(b.cat || '')) && ok(at) && !here(at, b), back = ok(at) ? P.km(at, a) * 1.3 : 0, lim = back > 0.15 && foot(d) <= foot(back) + driveMin(d) + PARK ? 1.5 : NEAR; return !r.own && d <= lim && !b.rent && !bed ? (d < 0.08 ? Object.assign(walk(d), { min: Math.max(1, r0(d * 14)) }) : walk(d)) : drive(a, b, rt, hub); }
      if (r.mode === 'walk') return Object.assign(walk(d), { real: true });
      if (r.mode === 'taxi') { const g = rt && rt.mode === 'DRIVE' && rt.min && P.same(a, b, rt) ? rt : null, m = (g ? g.min : driveMin(d)) + 5; return { mode: '計程車', min: m, steps: 200, km: g ? g.km : d, real: !!g, note: '約 ' + hm(m) + (g ? '' : '（估算）') + '，含叫車 5 分' }; }
      const on = r.own && /rail|bus/.test(r.mode); if (d <= 1.2 && !on) return P.real(a, b, rt) || P.est(a, b);
      const fit = rt && (rt.pref || 'transit') === r.mode && !rt.noTransit ? P.real(a, b, rt) : null;
      if (fit) return rt.way && rt.way.length ? Object.assign(fit, { mode: '電車／巴士', note: rt.way.map((w) => [w.line, w.from && w.to ? w.from + ' → ' + w.to : ''].filter(Boolean).join(' ')).join('，轉') + '，約 ' + hm(fit.min) }) : fit;
      const e = d <= 1.2 ? { mode: '', min: r0(15 + d * 2.2), steps: 900, km: d } : P.est(a, b); if (/飛機/.test(e.mode)) return e;
      return Object.assign({}, e, { mode: r.mode === 'rail' ? '電車' : r.mode === 'bus' ? '巴士' : e.mode, min: r.mode === 'bus' ? r0(15 + Math.min(d, 20) * 3 + Math.max(0, d - 20) * 1.6) : e.min, pend: true });
    }
    return {
      begin: () => { at = start && ok(start) ? start : null; }, steps,
      /* 查好的班次：不用的時候回 null，就會照方式另外算 */
      move: (s) => { const r = R.leg[s.id]; if (!r || r.keep) return s.data.move; return null; },
      leg: (a, b, rt, s) => { const r = s ? R.leg[s.id] : R.back[day], l = leg(a, b, rt, r || { mode: 'transit' }, !s); if (s && s.data.rent === 'out') at = s.data; return l; },
      done: (s) => { if (s.data.rent === 'out') at = s.data; if (s.data.rent === 'in') at = null; }
    };
  }

  const M = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; }, T = (n) => String(Math.floor(n / 60) % 24).padStart(2, '0') + ':' + String(r0(n) % 60).padStart(2, '0');
  /**
   * 換了交通方式，這一天的時間往前或往後移。list：[{id, data}] 照順序；eta(list)＝每站最快幾點到；book(id, data)＝有訂位不能動；R＝resolve 結果
   * from＝從第幾站開始才有變，前面的不動；有訂位、沿用的班次不動；三餐還來得及就留原本的時間；景點不排在早上 9 點以前
   */
  function retime(list, R, eta, book, kind, from) {
    if (from < 0) return list;
    const keep = {}, L = list.map((s, i) => {
      const x = Object.assign({}, s.data), r = R.leg[s.id] || {}, timed = r.keep && /\d{1,2}:\d{2}/.test((x.move || {}).note || '');
      if (i < Math.max(1, from) || !x.arrive || timed || book(s.id, x)) return { id: s.id, data: x };
      if (kind(x) === 'food') keep[s.id] = x.arrive; x.arrive = ''; if (x.autoAt) x.autoAt = ''; return { id: s.id, data: x };
    });
    for (let i = Math.max(1, from); i < L.length; i++) { const x = L[i].data; if (x.arrive) continue; const e = eta(L)[i], m = M(keep[L[i].id]); if (e == null) continue; if (m != null && e <= m && m - e <= 150) x.arrive = keep[L[i].id]; else if (x.rent && e < 480) x.arrive = '08:00'; else if (e < 540 && /sight|shop/.test(kind(x))) x.arrive = '09:00'; if (x.arrive) x.autoAt = x.arrive; }
    return L;
  }
  /** 這天從哪一站開始跟大眾運輸不一樣；都一樣是 -1 */
  const firstNew = (list, R) => list.findIndex((s, i) => { const r = R.leg[s.id] || {}; return i > 0 && (s.data.rent || (r.mode !== 'transit' && !r.keep)); });
  /** 哪幾站可以換順序：景點和購物、沒訂位、前後都不是沿用的班次、沒分開走 */
  function free(list, R, book, kind) { return list.map((s, i) => { const r = R.leg[s.id] || {}, n = list[i + 1], q = n && R.leg[n.id]; return i > 0 && /sight|shop/.test(kind(s.data)) && !s.data.rent && !s.data.track && !book(s.id, s.data) && !r.keep && !r.own && !(q && (q.keep || q.own)) && ok(s.data) ? i : -1; }).filter((i) => i >= 0); }
  /** 只換可以換的那幾站，找路上最短的排法。min(a, b)＝一段幾分。最多 7 站，超過就不試 */
  function shorten(list, idx, min, start, end) {
    if (idx.length < 2 || idx.length > 7) return list; const cost = (L) => { let p = start, m = 0; L.forEach((s) => { if (ok(s.data)) { if (ok(p)) m += min(p, s.data); p = s.data; } }); return m + (ok(end) && ok(p) ? min(p, end) : 0); };
    const pool = idx.map((i) => list[i]); let best = list, low = cost(list) - 0.01;
    const go = (k, used, L) => { if (k === idx.length) { const c = cost(L); if (c < low) { low = c; best = L.slice(); } return; } pool.forEach((s, j) => { if (used & (1 << j)) return; const Q = L.slice(); Q[idx[k]] = s; go(k + 1, used | (1 << j), Q); }); };
    go(0, 0, list.slice()); return best;
  }
  /** 導航要用哪一種方式打開 Google 地圖。大眾運輸不能指定公車或電車（官方網址參數沒有這一項，2027-01-02 查） */
  const how = (l) => (!l ? 'transit' : l.walk || /^走路/.test(l.mode || '') ? 'walking' : l.car || /^(開車|自駕|計程車)/.test(l.mode || '') ? 'driving' : 'transit');
  /** 租車要另外算的錢。K＝{km, parks, rent 有沒有租車, days}；saved＝trip.plan.car */
  const GAS = { 日本: { amt: 175, cur: 'JPY', src: '用距離估：1 公升 175 日圓（2026-12-21 全國平均）、跑 15 公里' } };
  function bills(K, saved, country) {
    if (!K.km) return []; const s = saved || {}, g = GAS[Object.keys(GAS).find((c) => String(country || '').includes(c))], L = [];
    if (K.rent) L.push(['rent', '租車費' + (K.days ? '（' + K.days + ' 天）' : ''), {}]);
    L.push(['gas', '油錢（約 ' + r0(K.km) + ' 公里）', g ? { amt: r0(K.km / 15 * g.amt / 100) * 100, cur: g.cur, est: true, src: g.src } : {}], ['toll', '過路費', {}], ['park', '停車費（' + K.parks + ' 次）', {}]);
    return L.map(([id, name, x]) => Object.assign({ id, name, per: 'group' }, s[id] || x));
  }
  const api = { MODES, ONE, resolve, maker, retime, firstNew, free, shorten, how, kinds, plain, sign, driveMin, bills, M, T };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_RIDE = api;
})(this);
