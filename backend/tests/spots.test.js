const test = require('node:test'), A = require('node:assert'), fake = require('./fake.js');
const H = Array(24).fill('h'), row = (id, name, ja, raw, area, desc, st, wiki) => { const r = Array(24).fill(''); Object.assign(r, { 0: id, 1: name, 2: ja, 3: '其他', 4: raw, 6: area, 7: 32.8, 8: 130.7, 9: 7, 10: desc || '', 13: wiki || '', 17: st || '' }); return r; };
function mk(rows, fetch, cache) {
  const f = fake({ fetch, cache }), sh = { rows: [H.slice()].concat(rows) }; sh.rows[0][21] = '';
  sh.getLastRow = () => sh.rows.length; sh.getRange = (r, c, n = 1, m = 1) => ({ getValues: () => sh.rows.slice(r - 1, r - 1 + n).map((x) => x.slice(c - 1, c - 1 + m)), setValues: (v) => v.forEach((q, i) => q.forEach((y, k) => { sh.rows[r - 1 + i][c - 1 + k] = y; })) });
  f.sheets['景點'] = sh; return { f, sh };
}
const ok = (o) => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(o) });
test('景點庫：火災、車站、基地、公司不出現，標過想去的留著，數量一致', () => {
  const { f } = mk([row('1', '熊本大洋百貨火災', '大洋デパート火災', '火災、火災', '熊本'), row('2', '花畑町停留場', '花畑町停留場', '電車站', '熊本'), row('3', '熊本城', '熊本城', '日式城堡', '熊本'), row('4', '山口組', '山口組', '暴力团', '熊本'), row('5', '那霸基地', '那覇基地', '軍用機場', '熊本'), row('6', '熊本站', '熊本駅', '車站', '熊本', '', '想去'), row('7', '梅田藍天大廈', '', '摩天大樓', '熊本'), row('8', '某大廈', '', '摩天大樓', '熊本'), row('9', '水前寺成趣園', '', '庭園', '熊本')]);
  A.deepEqual(f.call('places.list', { area: '熊本' }).places.map((p) => p.name).sort(), ['梅田藍天大廈', '水前寺成趣園', '熊本城', '熊本站'].sort()); A.equal(f.call('places.areas').areas[0].total, 4);
});
test('places.hot：帶評分，去掉飯店、歇業，6 小時內不重查', () => {
  let n = 0; const P = (id, x) => Object.assign({ id, displayName: { text: id }, rating: 4.4, userRatingCount: 9000, primaryType: 'tourist_attraction', location: { latitude: 32, longitude: 130 } }, x);
  const f = fake({ cache: {}, fetch: () => { n++; return ok({ places: [P('城'), P('店', { primaryType: 'hotel' }), P('關', { businessStatus: 'CLOSED_PERMANENTLY' }), P('少', { userRatingCount: 5 })] }); } });
  A.deepEqual(f.call('places.hot', { area: '小松・金澤' }).places.map((p) => p.gid), ['城']); f.call('places.hot', { area: '小松・金澤' }); A.equal(n, 1);
});
test('places.enrich：中文直接用、日文請 AI 翻、忙線的不記成做過', () => {
  let down = true; const zh = 'https://zh.wikipedia.org/wiki/A', ja = 'https://ja.wikipedia.org/wiki/B';
  const { f, sh } = mk([row('1', '甲園', '甲園', '庭園', '熊本', '', '', zh), row('2', '乙寺', '乙寺', '佛寺', '札幌', '', '', ja), row('3', '丙', '', '公園', '熊本', '', '', 'https://zh.wikipedia.org/wiki/C'), row('4', '丁火災', '', '火災', '熊本', '', '', zh)], (u) => {
    if (/summary\/A/.test(u)) return ok({ extract: '甲園（こうえん）是位於熊本市的日本庭園，以池塘和茶屋聞名，園內可以散步。這裡在江戶時代建造完成。' });
    if (/summary\/C/.test(u)) return down ? { getResponseCode: () => 429, getContentText: () => '' } : ok({ extract: '丙公園是一座很大的公園，裡面有湖泊、步道和展望台，可以看到整個市區。' });
    if (/generativelanguage/.test(u)) return ok({ candidates: [{ content: { parts: [{ text: JSON.stringify({ a: [{ i: 0, t: '乙寺是札幌的寺院，境內的紅葉很有名。' }] }) }] } }] });
    if (/ja\.wikipedia/.test(u)) return ok({ query: { pages: [{ extract: '乙寺は札幌市にある寺院。境内は紅葉の名所として知られ、多くの人が訪れる場所である。桜の名所でもある。' }] } }); return ok({});
  });
  const r = f.call('places.enrich', { ms: 60 }); A.ok(r.busy >= 1); A.equal(sh.rows[3][23], ''); A.equal(sh.rows[4][23], '');
  A.match(sh.rows[1][21], /^甲園是位於/); A.match(sh.rows[2][21], /札幌的寺院/); A.match(sh.rows[2][22], /紅葉 10 月/); A.match(sh.rows[2][22], /櫻花 4 月下旬/);
  down = false; f.call('places.enrich', { ms: 60 }); A.match(sh.rows[3][21], /丙公園/); A.match(f.call('places.list', { area: '札幌' }).places[0].intro, /寺院/); A.throws(() => f.call('places.enrich', {}, 'ED'));
});
test('places.enrich：AI 照抄日文就再翻一次，還是日文就空白；同名頁不用；寺廟不寫滑雪', () => {
  let n = 0; const ai = (a) => ok({ candidates: [{ content: { parts: [{ text: JSON.stringify({ a }) }] } }] });
  const { f, sh } = mk([row('1', '甲寺', '甲寺', '佛寺', '札幌'), row('2', '乙岳', '乙岳', '山', '札幌'), row('3', '丙のもり', '丙のもり', '公園', '札幌'), row('4', '丁山', '丁山', '山', '札幌')], (u) => {
    if (/generativelanguage/.test(u)) { n++; return ai(n === 1 ? [{ i: 0, t: '甲寺は札幌市にある寺院です。' }, { i: 1, t: '丙のもり是札幌的大公園。' }, { i: 2, t: '丁山は札幌市にある山です。' }] : [{ i: 0, t: '甲寺是位於札幌市的寺院。' }, { i: 2, t: '丁山は札幌にあります。' }]); }
    if (/%E4%B9%99/.test(u)) return ok({ query: { pages: [{ pageprops: { disambiguation: '' }, extract: '乙岳は日本各地にある山の総称である。以下の山などがある。一覧。' }] } });
    return ok({ query: { pages: [{ extract: 'これは札幌市にある場所である。近くにスキー場があり、多くの人が訪れる。' }] } });
  });
  const r = f.call('places.enrich', { ms: 60 }); A.equal(r.left, 0); A.equal(n, 2);
  A.equal(sh.rows[1][21], '甲寺是位於札幌市的寺院。'); A.equal(sh.rows[2][21], ''); A.match(sh.rows[3][21], /丙のもり是/); A.equal(sh.rows[4][21], ''); A.equal(sh.rows[1][22], '');
});
