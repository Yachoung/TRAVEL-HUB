const test = require('node:test'), A = require('node:assert'), S = require('../../js/lib/albumsort.js');
test('相簿分國外、國內：旅程國家 → 地點 → 名稱', () => {
  for (const [n, p, k] of [['2026 京阪紅葉旅', '京都・大阪', 'out'], ['2019 馬來西亞', 'Kuala Lumpur・Penang', 'out'], ['2024 東京', '東京・埼玉', 'out'], ['2023 東北・函館', '北海道・岩手・青森', 'out'], ['2026 澎湖', '澎湖縣馬公市', 'home'], ['2022 台中彰化', '彰化縣永靖鄉', 'home'], ['2019 南投 3月', '', 'home'], ['2016 杉林溪', '', 'home'], ['2018 日本九州', '', 'out'], ['其他', '', 'home']]) A.equal(S.of({ name: n, place: p }), k, n);
  const T = [{ id: 'a', data: { start: '2027-04-03', end: '2027-04-10', country: '日本' } }, { id: 'b', data: { start: '2027-05-01', end: '2027-05-02', country: '台灣' } }];
  A.equal(S.of({ name: 'x', start: '2027-04-03', end: '2027-04-10', place: '高雄市小港區' }, T), 'out'); A.equal(S.of({ name: 'y', start: '2027-05-01' }, T), 'home'); A.equal(S.of({ name: 'z', hubTrip: 'a' }, T), 'out');
});
