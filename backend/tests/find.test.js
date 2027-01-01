// 從 Google 地圖加店家：places.find、places.link；截圖先用快速模型
const test = require('node:test'), A = require('node:assert'), fake = require('./fake.js');
const ok = (j) => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(j), getHeaders: () => ({}) }), go = (to) => ({ getResponseCode: () => 302, getContentText: () => '', getHeaders: () => ({ Location: to }) });
const P = { id: 'G1', displayName: { text: 'Wirtshaus Galliker' }, rating: 4.5, userRatingCount: 1200, primaryType: 'swiss_restaurant', primaryTypeDisplayName: { text: '瑞士餐廳' }, location: { latitude: 47.0488, longitude: 8.2988 }, shortFormattedAddress: 'Schützenstrasse 1, Luzern', addressComponents: [{ longText: '瑞士', types: ['country'] }, { longText: '琉森', types: ['locality'] }] };
test('places.find：帶類型、評分、城市；同樣的不重查', () => {
  let n = 0, b; const f = fake({ cache: {}, fetch: (u, o) => { n++; b = JSON.parse(o.payload); return ok({ places: [P] }); } }), r = f.call('places.find', { q: '琉森 餐廳', lat: 47.05, lng: 8.3, n: 20 }).places[0];
  A.deepEqual([r.gid, r.kind, r.rating, r.city, r.country], ['G1', '餐廳', 4.5, '琉森', '瑞士']); A.equal(b.maxResultCount, 20); A.equal(b.locationBias.circle.center.latitude, 47.05);
  f.call('places.find', { q: '琉森 餐廳', lat: 47.05, lng: 8.3, n: 20 }); A.equal(n, 1); A.throws(() => f.call('places.find', { q: ' ' }), /店名/);
});
const link = (hops, url) => { const seen = []; const f = fake({ fetch: (u, o) => { seen.push(u); if (/places:searchText/.test(u)) { seen.q = JSON.parse(o.payload); return ok({ places: [P] }); } return hops[u] ? go(hops[u]) : ok({}); } }); return { r: () => f.call('places.link', { url }), seen }; };
test('places.link：短網址跟著轉，讀店名和位置', () => {
  const x = link({ 'https://maps.app.goo.gl/abc?g_st=ic': 'https://www.google.com/maps/place/Wirtshaus+Galliker/@47.04,8.29,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d47.0488!4d8.2988' }, 'https://maps.app.goo.gl/abc?g_st=ic'), r = x.r();
  A.equal(r.name, 'Wirtshaus Galliker'); A.equal(r.lat, 47.0488); A.equal(r.places[0].gid, 'G1'); A.equal(x.seen.q.textQuery, 'Wirtshaus Galliker');
  const y = link({ 'https://maps.app.goo.gl/i': 'https://maps.google.com/?q=%E5%B1%B1%E5%85%83%E9%BA%B5%E8%94%B5,+%E9%A6%99%E5%B7%9D&ftid=0x1:0x2' }, 'https://maps.app.goo.gl/i'); A.equal(y.r().name, '山元麵蔵, 香川');
});
test('places.link：清單、別的網站、轉去外面都不跟', () => {
  A.throws(link({ 'https://maps.app.goo.gl/l': 'https://www.google.com/maps/@/data=!3m1!4b1!4m3!11m2!2sAAA!3e3' }, 'https://maps.app.goo.gl/l').r, /清單/);
  A.throws(link({}, 'https://evil.example/maps/place/x').r, /不是 Google/); A.throws(link({}, 'https://google.com.evil.example/maps/place/x').r, /不是 Google/);
  const z = link({ 'https://maps.app.goo.gl/o': 'https://evil.example/' }, 'https://maps.app.goo.gl/o'); A.throws(z.r, /讀不出/); A.equal(z.seen.length, 1);
});
test('gift.read：截圖先用快速模型，看不出來才換慢的', () => {
  const run = (empty) => { const m = []; const f = fake({ fetch: (u) => { const k = (u.match(/models\/([^:]+)/) || [])[1]; if (k) m.push(k); return ok({ candidates: [{ content: { parts: [{ text: JSON.stringify({ items: empty && m.length < 2 ? [] : [{ name: '野菜湯麵', local: '野菜タンメン' }] }) }] } }] }); } }); const r = f.call('gift.read', { images: ['data:image/jpeg;base64,AAAA'] }); return [m, r.items[0].name]; };
  A.deepEqual(run(false), [['gemini-flash-lite-latest'], '野菜湯麵']); A.equal(run(true)[0][1], 'gemini-flash-latest');
});
