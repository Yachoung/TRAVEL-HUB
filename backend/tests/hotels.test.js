const test = require('node:test'), A = require('node:assert'), fake = require('./fake.js');
const T = 'trp_' + '0'.repeat(26);
function mk(o) {
  o = o || {}; const st = { serp: [], left: o.left === undefined ? 100 : o.left, day: '2026-12-28' }, ok = (x) => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(x) });
  const H = (name, lat, lng, price, x) => Object.assign({ type: 'hotel', name, gps_coordinates: { latitude: lat, longitude: lng }, rate_per_night: { extracted_lowest: price }, total_rate: { extracted_lowest: price * 3 }, extracted_hotel_class: 3, overall_rating: 4.26, reviews: 100, amenities: ['Free Wi-Fi'], property_token: 'T' + name, link: 'https://h.example/' + name, images: [{ thumbnail: 'https://i/x' }] }, x);
  const f = fake({ now: (x) => (x === 'H' ? '9' : x === 'yyyy-MM' ? st.day.slice(0, 7) : /HH/.test(x) ? st.day + ' 09:00' : st.day), cache: {}, fetch: (u, q) => {
    if (/wikipedia|wikivoyage|generativelanguage/.test(u)) return ok({});   // 名產庫每天會查，跟飯店查價次數無關
    if (/account\.json/.test(u)) return ok({ total_searches_left: st.left });
    if (/searchNearby/.test(u)) { const b = JSON.parse(q.payload), big = b.rankPreference === 'POPULARITY'; if (o.noStation) return { getResponseCode: () => 500, getContentText: () => '{}' }; return ok({ places: big ? [{ displayName: { text: '高松站' }, location: { latitude: 34.3506, longitude: 134.0467 }, primaryType: 'train_station' }] : [{ displayName: { text: '片原町' }, location: { latitude: 34.3445, longitude: 134.0535 }, primaryType: 'train_station' }, { displayName: { text: '兵庫町バス停' }, location: { latitude: 34.3455, longitude: 134.048 }, primaryType: 'transit_station' }] }); }
    if (/searchText/.test(u)) return ok({ places: o.city === undefined ? [] : [{ displayName: { text: o.city.split(',')[0] }, formattedAddress: o.city, location: { latitude: 48.2, longitude: 16.37 }, types: ['locality'] }] });
    const p = Object.fromEntries(u.split('?')[1].split('&').map((x) => x.split('=').map(decodeURIComponent))); st.serp.push(p); st.left--;
    if (p.property_token) return ok({ name: '甲', address: '路 1', typical_price_range: { extracted_lowest: 1800, extracted_highest: 3200 }, featured_prices: [{ source: 'Booking.com', link: 'https://b.example/x?ci=1', rate_per_night: { extracted_lowest: 2100 }, total_rate: { extracted_lowest: 8400, extracted_before_taxes_fees: 7600 }, free_cancellation: true, free_cancellation_until_date: 'Apr 3', rooms: [{ name: 'Twin', num_guests: 2, total_rate: { extracted_lowest: 8400 }, rates: [{ beds: '2 single beds' }] }] }], prices: [{ source: 'Booking.com', link: 'https://b.example/y', total_rate: { extracted_lowest: 8400 } }, { source: '官網', official: true, link: 'http://insecure', total_rate: { extracted_lowest: 8000 } }], amenities_detailed: { groups: [{ title: '房間', list: [{ title: '洗衣機', available: true }, { title: '廚房', available: false }] }] }, reviews_breakdown: [{ name: 'Noise', description: '隔音', total_mentioned: 10, positive: 2, negative: 7 }] });
    return ok(o.serp(p, H, st));
  } });
  f.sheets.docs.rows.push([T, 'trip', '', JSON.stringify({ id: T, kind: 'trip', v: 1, trip: null, updated: 1, data: { name: '四國', start: '2027-04-03', end: '2027-04-10', hotelOn: true, plan: { bases: [{ name: '甲', from: 4, to: 7 }] } } }), 1, '']); f.st = st; return f;
}
const q = { lat: 34.3505, lng: 134.0469, city: '高松', country: '日本', ci: '2027-04-06', co: '2027-04-10', adults: 2 }, KEY = '2027-04-06|2027-04-10|高松';
test('查不到就換一種問法；抓到同名的別的城市也算沒查到；同樣的不重複扣', () => {
  const f = mk({ serp: (p, H) => (/日本/.test(p.q) ? { properties: [H('甲', 34.349, 134.047, 2000)] } : /高松/.test(p.q) ? { properties: [H('台北松山', 25.05, 121.57, 900)] } : { error: "Google Hotels hasn't returned any results for this query." }) });
  const r = f.call('hotels.search', q); A.equal(r.hotels.length, 1); A.equal(r.hotels[0].name, '甲'); A.equal(r.hotels[0].rating, 4.3); A.equal(r.used, 2); A.equal(f.st.serp[0].hl, 'zh-TW'); A.equal(r.hub, '高松站'); A.equal(r.hotels[0].big.name, '高松站'); A.ok(!r.stations.some((s) => /バス/.test(s.name))); const n = f.st.serp.length; A.ok(f.call('hotels.search', q).cached); A.equal(f.st.serp.length, n);
});
test('車站查不到還是找得到飯店；日期不對要說清楚；條件會送到 Google', () => {
  const f = mk({ noStation: 1, city: 'Vienna, Austria', serp: (p, H) => ({ properties: [H('Hotel Wien', 48.2, 16.37, 4000)] }) }), w = { lat: 48.2, lng: 16.37, city: '維也納', country: '奧地利', ci: '2027-05-01', co: '2027-05-04', pmax: 5000, rating: 4, cls: 3, cancel: true };
  A.equal(f.call('hotels.search', w).hotels[0].station, null); const p = f.st.serp[0]; A.equal(p.q, 'Vienna hotels'); A.equal(p.max_price, '5000'); A.equal(p.rating, '8'); A.equal(p.hotel_class, '3,4,5'); A.equal(p.free_cancellation, 'true');
  A.throws(() => f.call('hotels.search', Object.assign({}, w, { co: '2027-05-01' })), /日期/); A.throws(() => f.call('hotels.search', Object.assign({}, w, { ci: '2026-01-01' })), /過了/); A.throws(() => f.call('hotels.search', Object.assign({}, w, { lat: null })), /位置/);
});
test('存起來、記價格、沒結果不蓋掉上次的、正在用的會留著、詳情存回候選', () => {
  let price = 2000, empty = false; const f = mk({ serp: (p, H) => (empty ? { error: "hasn't returned any results" } : { properties: price === 1700 ? [H('乙', 34.35, 134.05, 1500)] : [H('甲', 34.349, 134.047, price), H('乙', 34.35, 134.05, 1600)] }) }), run = () => f.call('hotels.run', { trip: T, key: KEY, q: Object.assign({ keep: ['甲'] }, q) }, 'ED');
  A.equal(run().hotels.length, 2); const c = () => Object.keys(f.st) && f.call('hotels.view', { trip: T }).stays[KEY];
  const d = f.call('hotels.offers', { trip: T, key: KEY, q: Object.assign({ token: 'T甲', name: '甲' }, q) }, 'ED'); A.equal(d.offers[0].s, '官網'); A.equal(d.offers[0].url, ''); A.equal(d.offers[1].free, 'Apr 3'); A.equal(d.offers[1].rooms[0].b, '2 single beds'); A.deepEqual(d.amen, ['洗衣機']); A.equal(d.bad[0].n, '隔音'); A.equal(c().r.hotels[0].d.offers.length, 2);
  f.st.day = '2026-12-31'; price = 1700; const r = f.call('hotels.run', { trip: T, key: KEY, q: Object.assign({ keep: ['甲'], sort: 3 }, q) }, 'ED'); A.ok(r.hotels.find((h) => h.name === '甲').gone); A.deepEqual(c().hist['乙'].map((x) => x[1]), [1600, 1500]);
  empty = true; f.call('hotels.run', { trip: T, key: KEY, q: Object.assign({}, q, { sort: 8 }) }, 'ED'); A.equal(c().r.hotels.length, 2);
});
test('自動追蹤：開關沒開、還沒三天、日期改了、已付清、次數太少都不查', () => {
  const f = mk({ serp: (p, H) => ({ properties: [H('甲', 34.349, 134.047, 2000)] }) }); f.call('hotels.run', { trip: T, key: KEY, q }, 'ED'); f.sheets['設定'] = undefined; f.props.FARE_SET = JSON.stringify({ hotel: false, weekly: false, market: false });
  f.sheets.commands = { rows: [], getDataRange: () => ({ getValues: () => [['h'], ['tick', '', '', '', '']] }), getRange: () => ({ setValues() {} }) }; f.sheets.gather = undefined; const go = () => { f.props.ga_all = f.st.day; return f.call('tick'); }, n = () => f.st.serp.length;
  f.st.day = '2026-12-31'; go(); A.equal(n(), 1); f.props.FARE_SET = JSON.stringify({ hotel: true, weekly: false, market: false }); const one = f.call; f.st.left = 5; go(); A.equal(n(), 1); f.st.left = 90;
  const r = go(); A.equal(r.hotelWhy, undefined); A.equal(r.hotel.hotel, KEY); go(); A.equal(f.call('hotels.view', { trip: T }).stays[KEY].at.slice(0, 10), '2026-12-31');
  const row = f.sheets.docs.rows[1], d = JSON.parse(row[3]); d.data.start = '2027-04-10'; row[3] = JSON.stringify(d); f.st.day = '2027-01-10'; A.equal(go().hotel, undefined);
  d.data.start = '2027-04-03'; d.data.plan.bases[0].h = { paid: 1 }; row[3] = JSON.stringify(d); A.equal(go().hotel, undefined);
});

require('node:test')('4 個人住雙人房要 2 間，3 個人也是 2 間；整套公寓看睡幾個人', () => { const H = require('../../js/lib/hotels.js'), A = require('node:assert'); A.equal(H.rooms(4, 2, { type: 'hotel' }), 2); A.equal(H.rooms(3, 2, { type: 'hotel' }), 2); A.equal(H.rooms(2, 2, {}), 1); A.equal(H.rooms(4, 2, { type: 'home', sleeps: 6 }), 1); });

test('預設條件：亞洲和歐美分開、可以改、只存看得懂的', () => {
  const R = require('../../js/lib/hotels.js');
  A.deepEqual(['日本', '台灣', '韓國', '', '瑞士', '法國', '美國', '澳洲'].map(R.region), ['near', 'near', 'near', 'near', 'far', 'far', 'far', 'far']);
  A.deepEqual([R.defOf('near').pmax, R.defOf('far').pmax, R.defOf('far', { far: { pmax: 8000 } }).pmax, R.defOf('near', { far: { pmax: 8000 } }).pmax], [3000, 6000, 8000, 3000]);
});
