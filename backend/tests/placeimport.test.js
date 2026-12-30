const test = require('node:test'), A = require('node:assert'), fake = require('./fake.js');
const mk = () => { const f = fake({}), sh = { rows: [Array(24).fill('h')] }; sh.getLastRow = () => sh.rows.length;
  sh.getRange = (r, c, n = 1, m = 1) => ({ getValues: () => sh.rows.slice(r - 1, r - 1 + n).map((x) => x.slice(c - 1, c - 1 + m)), setValues: (v) => v.forEach((q, i) => { const y = sh.rows[r - 1 + i] = sh.rows[r - 1 + i] || Array(24).fill(''); q.forEach((z, k) => { y[c - 1 + k] = z; }); }) }); f.sheets['景點'] = sh; return { f, sh }; };
const row = (id, name, x) => Object.assign(Array(24).fill(''), { 0: id, 1: name, 3: '自然', 4: '山、觀景台', 6: '策馬特', 7: 46, 8: 7.7, 9: 30, 17: '未看', 18: '票價 100' }, x);
test('places.import：新增、更新不蓋掉想去和評分、不合格的退回', () => {
  const { f, sh } = mk(); A.deepEqual(f.call('places.import', { items: [row('Q1', '高納葛拉特', { 16: '停留 180 分' }), row('Q1', '重複'), row('X', '編號錯'), row('Q2', '沒座標', { 7: '' }), row('Q3', '某某火災')] }), { added: 1, updated: 0, bad: ['重複', '編號錯', '沒座標', '某某火災'], from: 2 });
  sh.rows[1][15] = 5; sh.rows[1][17] = '想去'; const r = f.call('places.import', { items: [row('Q1', '高納葛拉特', { 18: '票價 120' })] }); A.equal(r.updated, 1); A.equal(sh.rows.length, 2);
  A.equal(sh.rows[1][15], 5); A.equal(sh.rows[1][17], '想去'); A.equal(sh.rows[1][18], '票價 120'); A.throws(() => f.call('places.import', { items: [] }, 'ED'));
});
test('places.list：標籤寫的停留時間', () => { const { f } = mk(); f.call('places.import', { items: [row('Q1', '高納葛拉特', { 16: '停留 180 分' }), row('Q4', '瑞吉山')] }); const L = f.call('places.list', { area: '策馬特' }).places; A.deepEqual(L.find((p) => p.id === 'Q1').dwell, { min: 180, max: 180 }); A.equal(L.find((p) => p.id === 'Q4').dwell, null); });
