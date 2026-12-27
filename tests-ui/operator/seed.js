// 假旅程：只有公開景點和代稱，沒有真人資料
async () => {
  const S = TH.docs.save.bind(TH.docs);
  const me = await S('person', { name: '我', isOwner: true }, { trip: null });
  const t = await S('trip', { name: '大阪冬天小旅行（示範）', city: '大阪', country: '日本', start: '2026-12-08', end: '2026-12-12', stage: 'travel', plan: { base: { name: '難波的飯店', lat: 34.6650, lng: 135.5010 } } });
  const P = {};
  for (const [n, l] of [['我', 18000], ['太太', 18000], ['媽媽', 12000], ['小明', 18000]]) P[n] = (await S('member', { name: n, personId: n === '我' ? me.id : '', stepLimit: l, role: n === '我' ? 'owner' : 'editor' }, { trip: t.id })).id;
  const X = (day, order, name, cat, lat, lng, stay, x) => S('stop', { day, order, name, cat, lat, lng, stay, ...x }, { trip: t.id });
  await X(1, 1, '道頓堀散步', '建築・街景', 34.6687, 135.5013, 90, { arrive: '17:00' });
  await X(2, 1, '黑門市場', '市場・購物', 34.6655, 135.5065, 75, { arrive: '10:00' });
  await X(2, 2, '通天閣', '景點・設施', 34.6525, 135.5063, 60, {});
  await X(2, 3, '新世界串炸晚餐', '餐廳', 34.6520, 135.5060, 90, { arrive: '18:00' });
  const usj = await X(3, 1, '日本環球影城', '景點', 34.6654, 135.4323, 540, { must: true, arrive: '08:30', needBook: true, ja: 'ユニバーサル・スタジオ・ジャパン' });
  await X(3, 2, '道頓堀晚餐', '餐廳', 34.6687, 135.5013, 90, { arrive: '19:00' });
  await X(4, 1, '大阪城天守閣', '城跡・歷史', 34.6873, 135.5262, 90, { arrive: '10:00' });
  await X(5, 1, '心齋橋', '購物', 34.6722, 135.5010, 120, { arrive: '10:00' });
  const c = document.createElement('canvas'); c.width = 600; c.height = 700;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 600, 700); g.fillStyle = '#222';
  for (let i = 0; i < 18; i++) for (let j = 0; j < 18; j++) if ((i * 7 + j * 13 + i * j) % 3) g.fillRect(120 + i * 20, 60 + j * 20, 20, 20);
  g.font = '34px sans-serif'; g.textAlign = 'center'; g.fillText('環球影城 1 日券（示範）', 300, 520);
  await S('booking', { name: '環球影城門票', type: '門票', ref: usj.id, useDate: '2026-12-10', useTime: '08:30', entry: 'qr', entryNote: '', members: Object.values(P), files: [c.toDataURL('image/jpeg', .85)] }, { trip: t.id });
  return { t: t.id, P };
}
