// 名產庫：用 2026-12-28 真的查到的維基百科、維基導遊原文測（AI 的回答是假的）
const test = require('node:test'), A = require('node:assert'), fake = require('./fake.js');
const EH = [['坊っちゃん団子', '坊っちゃん団子（ぼっちゃんだんご）とは、愛媛県松山市の銘菓の一つ。'], ['薄墨羊羹', '薄墨羊羹（うすずみようかん）とは、愛媛県松山市の株式会社薄墨羊羹が製造している羊羹。松山銘菓の一つに数えられる。'], ['タルト (郷土菓子)', 'タルトは、愛媛県松山市の伝統菓子であり、カステラ生地で餡を巻いたロールケーキ状のお菓子。']];
const WT = "== 四国地方 ==\n=== 香川県 ===\n* '''[[香川漆器]]'''\n* [[讃岐桶樽]]\n=== 愛媛県 ===\n経済産業大臣指定伝統的工芸品\n* '''[[砥部焼]]'''\n* '''[[大洲和紙]]'''\n* [[伊予絣]]\n=== 高知県 ===\n* '''[[土佐和紙]]'''";
const VOY = "Intro\n\n\n== See ==\nCastle\n\n\n== Buy ==\n\nLook for Iyo Kasuri cloth, which was traditionally woven with thread-dyed indigo. Another item of note is Tobe pottery, which boasts a history of over 220 years.\n\n=== Shops ===\nTakashimaya\n\n\n== Eat ==\nMatsuyama is a great place to indulge a sweet tooth. Botchan dango (坊ちゃん団子) headline every sweet shop in town. They're skewered rice dumplings covered in bean paste.\n\n\n== Drink ==\nDogo Brewery";
const ANS = [{ s: 0, n: '少爺糰子', l: '坊っちゃん団子', c: 0, t: '松山代表點心，三色小糰子串成一串', w: '', p: '松山市', k: [], q: '愛媛県松山市の銘菓の一つ' }, { s: 1, n: '薄墨羊羹', l: '薄墨羊羹', c: 0, t: '加了抹茶的紅豆羊羹，松山老牌點心', p: '松山市', k: [], q: '松山銘菓の一つに数えられる' },
  { s: 3, n: '砥部燒', l: '砥部焼', c: 2, t: '厚實的白瓷配藍色手繪圖案，耐用不易缺角', p: '砥部町', k: [], m: '小碟', q: '砥部町を中心に作られる陶磁器' }, { s: 4, n: '伊予絣', l: 'Iyo Kasuri', c: 2, t: '用藍染線織出圖案的棉布', w: '道後商店街', k: [], m: '零錢包', q: 'Look for Iyo Kasuri cloth' }, { s: 5, n: '少爺糰子', l: '坊ちゃん団子', c: 0, t: '串起來的米糰子，外面包豆沙', k: [], q: 'headline every sweet shop in town' },
  { s: 0, n: '編出來的點心', l: '幻の菓子', c: 0, t: '原文裡根本沒有的東西', k: [], q: '幻の菓子として有名である' }, { s: 3, n: '砥部燒大花瓶', l: '砥部町', c: 2, t: '一公尺高的大花瓶', k: [], m: '', q: '愛媛県伊予郡砥部町を中心に' }, { s: 4, n: '手工地毯', l: 'cloth', c: 2, t: '鋪滿客廳的大地毯', k: [], m: '小擺飾', q: 'traditionally woven with thread-dyed' }, { s: 1, n: '有價錢的', l: '薄墨羊羹', c: 0, t: '一條只要 1,200 日圓', k: [], q: '株式会社薄墨羊羹が製造している羊羹' }];
function mk(over) {
  const st = { day: '2026-12-29', hour: '6', url: [], ai: 0, ans: ANS }, ok = (o, c) => ({ getResponseCode: () => c || 200, getContentText: () => JSON.stringify(o) }), P = (l) => ok({ query: { pages: l.map(([title, extract]) => ({ title, extract })) } });
  const f = fake({ now: (x) => (x === 'H' ? st.hour : x === 'yyyy-MM' ? st.day.slice(0, 7) : st.day), fetch: (url, o) => {
    const u = decodeURIComponent(url); st.url.push(u); if (st.down && /wiki/.test(u)) return ok({}, 503);
    if (/generativelanguage/.test(u)) { st.ai++; st.ask = JSON.parse(o.payload).contents[0].parts[0].text; if (st.aiDown) return ok({ error: { message: 'quota' } }, 429); return ok({ candidates: [{ content: { parts: [{ text: JSON.stringify({ a: st.ans }) }] } }] }); }
    if (st.nat && /wikivoyage/.test(u) && /titles=Austria$/.test(u)) return ok({ query: { pages: [{ title: 'Austria', extract: 'x\n\n\n== Buy ==\n\n=== Money ===\nVisa cards and ATM everywhere.\n\n=== Shopping ===\nLook for wooden nutcrackers and hand-made carpets in the old town markets of every larger city.\n\n\n== Eat ==\nSchnitzel' }] } });
    if (st.nat && /incategory:"Austrian confectionery"/.test(u)) return P([['Mozartkugel', 'A Mozartkugel is a small, round sugar confection made of pistachio, marzipan, and nougat. Manner is a line of confectionery from the Austrian conglomerate.']]);
    if (/categorymembers/.test(u)) return P(/愛媛県/.test(u) ? EH : []);
    if (/prop=wikitext/.test(u)) return ok({ parse: { wikitext: WT } });
    if (/titles=砥部焼\|大洲和紙/.test(u)) return ok({ query: { pages: [{ title: '大洲和紙', missing: true }, { title: '砥部焼', extract: '砥部焼（とべやき）は、愛媛県伊予郡砥部町を中心に作られる陶磁器である。' }] } });
    if (/wikivoyage/.test(u)) return ok({ query: { pages: [{ title: 'Matsuyama', extract: /Matsuyama/.test(u) ? VOY : '' }] } });
    if (/langlinks/.test(u)) return ok({ query: { pages: [{ langlinks: [{ title: 'Uwajima, Ehime' }] }] } });
    if (/宇和島市/.test(u)) return P([['宇和島市', '宇和島市（うわじまし）は、愛媛県の南予地方に位置する市。']]);
    return ok({});
  } });
  f.sheets.commands = { getDataRange: () => ({ getValues: () => [['api'], ['tick', '{}', '', '', ''], ['tick', '{}', '完成', '', '']] }), getRange: () => ({ setValues() {} }) };
  if (over) f.call('sync.push', { docs: over }); f.st = st; return f;
}
const trip = (id, d) => ({ id: 'trp_01MA0Z5SP815D69CF6Q7Z0AX5' + id.toUpperCase(), kind: 'trip', trip: null, v: 1, data: Object.assign({ name: id, country: '日本', stage: 'plan' }, d) });
const list = (f) => f.call('sp.list', {}).items;

test('抓一個城市：縣的土產點心＋國家指定工藝品＋維基導遊的買和吃；原文沒有的、寫價錢的不收', () => {
  const f = mk(), r = f.call('sp.run', { city: '松山' }), L = list(f); A.equal(r.texts, 6); A.equal(r.added, 4); A.deepEqual(L.map((x) => x.name), ['少爺糰子', '薄墨羊羹', '砥部燒', '伊予絣']);
  A.ok(!/讃岐桶樽|土佐和紙|Takashimaya, |Castle|Dogo Brewery/.test(f.st.ask), '只送這個縣的工藝品、只送買和吃兩段'); A.ok(/砥部焼：砥部焼/.test(f.st.ask));
  A.equal(L[0].src.length, 2, '寫法差一個字的併成同一項，來源變兩個'); A.match(L[0].src[1].url, /wikivoyage.*#Eat/); A.deepEqual(L[2].carry, ['易碎']); A.equal(L[2].pick, '小碟'); A.equal(L[0].pick, ''); A.equal(L[0].country, '日本');
});
test('再抓一次：不會重複、不會蓋掉「不要」、要買清單不受影響', () => {
  const f = mk(); f.call('sp.run', { city: '松山' }); const L = list(f); f.call('sp.hide', { id: L[1].id }); f.call('sync.push', { docs: [{ id: 'svn_01MA0Z5SP815D69CF6Q7Z0AX51', kind: 'souvenir', trip: null, v: 1, data: { name: '少爺糰子', spId: L[0].id, bought: true, note: '幫媽媽買' } }] });
  f.st.day = '2027-02-10'; const r = f.call('sp.run', { city: '松山市' }), M = list(f); A.equal(r.added, 0); A.equal(M.length, 4); A.equal(M[1].hide, true); A.equal(M[0].first, '2026-12-29'); A.equal(M[0].last, '2027-02-10'); A.equal(M[0].src.length, 2);
  const s = f.docs('souvenir')[0].data; A.equal(s.bought, true); A.equal(s.note, '幫媽媽買'); f.call('sp.hide', { id: L[1].id, off: true }); A.equal(list(f)[1].hide, false);
});
test('每天 2 個城市：先抓要去的旅程（近的先），再抓熱門城市；去過的、出發的不抓', () => {
  const f = mk([trip('a', { city: '高松', start: '2027-06-01' }), trip('b', { city: '松山', start: '2027-04-03' }), trip('c', { city: '函館', start: '2023-08-12', stage: 'review' })]);
  for (let i = 0; i < 6; i++) f.call('tick', {}); A.deepEqual(f.call('sp.cities').cities.map((x) => x.city), ['松山', '日本全國'], '近的旅程先：城市，再來是那個國家'); A.equal(f.st.ai, 1, '沒有原文就不問 AI');
  f.st.day = '2026-12-30'; for (let i = 0; i < 6; i++) f.call('tick', {}); A.deepEqual(f.call('sp.cities').cities.map((x) => x.city).slice(2), ['高松', '韓國全國']);
  f.st.day = '2027-01-29'; f.call('tick', {}); A.equal(JSON.parse(f.props.sp_city)['松山'], '2027-01-29', '旅程的城市 30 天更新一次');
  const g = mk([trip('b', { city: '松山', start: '2027-04-03' })]); g.st.hour = '4'; g.call('tick', {}); A.equal(g.st.url.filter((u) => /土産菓子/.test(u)).length, 0, '5 點前不跑');
});
test('維基百科沒回應或 AI 額度用完：不當成抓過，3 天後再試，一天最多試 4 次，其他工作照跑', () => {
  const f = mk([trip('b', { city: '松山', start: '2027-04-03' })]); f.st.aiDown = true; for (let i = 0; i < 9; i++) A.ok(f.call('tick', {})); A.ok(!JSON.parse(f.props.sp_city || '{}')['松山']); A.ok(JSON.parse(f.props.sp_day).n <= 4);
  f.st.aiDown = false; f.st.day = '2027-01-01'; f.call('tick', {}); A.equal(JSON.parse(f.props.sp_city)['松山'], '2027-01-01');
  const g = mk(); g.st.down = true; A.throws(() => g.call('sp.run', { city: '松山' }), /沒有回應/);
});
test('攜帶提醒由程式判斷：肉、半熟蛋、生鮮蔬果不能帶；牛奶糖、雞蛋糕不會誤判', () => {
  const f = mk(), it = (name, local, cat, k) => ({ city: 'X', country: 'Y', cat: cat || '零食', name, local, k, src: [{ name: 't', url: 'https://x.y/' + encodeURIComponent(name) }] });
  f.call('sp.import', { items: [it('骨付鳥肉', '骨付鳥'), it('牛奶糖', 'ミルクキャラメル'), it('雞蛋饅頭', '鶏卵饅頭'), it('橄欖油', 'オリーブオイル', '特色產品'), it('伊予柑', 'イヨカン', '特色產品', ['fruit']), it('義式火腿', 'Prosciutto', '特色產品'), Object.assign(it('水晶杯', 'Bohemian crystal', '手工藝品'), { pick: '杯子' }), Object.assign(it('牛皮錢包', 'leather', '手工藝品'), { pick: '零錢包' })] });
  const C = Object.fromEntries(list(f).map((x) => [x.name, x.carry.join()])); A.match(C['骨付鳥肉'], /含肉/); A.equal(C['牛奶糖'], ''); A.equal(C['雞蛋饅頭'], ''); A.match(C['橄欖油'], /托運/); A.match(C['伊予柑'], /生鮮/); A.match(C['義式火腿'], /含肉/); A.equal(C['水晶杯'], '易碎'); A.equal(C['牛皮錢包'], '');
  A.deepEqual(f.call('sp.import', { items: [{ city: 'X', name: '沒來源', cat: '零食' }] }).bad, ['沒來源']);
});
test('真的 AI 12/28 第一次跑出來的錯：醬油餅不是液體、果醬可以帶、蠟燭不算易碎、同一種巧克力球只留一筆', () => {
  const f = mk(), it = (name, local, cat, k, pick) => ({ city: '奧地利全國', country: '奧地利', cat, name, local, k, pick, src: [{ name: 't', url: 'https://x.y/' + encodeURIComponent(local) }] });
  f.call('sp.import', { items: [it('醬油餅', '醤油餅', '零食'), it('杏桃果醬', 'Marillenmarmelade', '特色產品', ['fruit', 'liquid']), it('蜂蠟蠟燭', 'candles', '手工藝品', ['fragile'], '蠟燭'), it('莫札特球', 'Mozartkugel', '零食'), it('薩爾斯堡莫札特球', 'Salzburger Mozartkugeln', '零食'), it('醬油', '醤油', '特色產品'), it('鮮草莓', 'Strawberry', '特色產品', ['fruit'])] });
  const L = list(f), C = Object.fromEntries(L.map((x) => [x.name, x.carry.join()])); A.deepEqual(C, { 醬油餅: '', 杏桃果醬: '液體，要托運', 蜂蠟蠟燭: '', 莫札特球: '', 醬油: '液體，要托運', 鮮草莓: '生鮮蔬果，不能帶回台灣' }); A.equal(L.find((x) => x.name === '莫札特球').src.length, 2);
});
test('收藏的影片提到的商品也放進來；表裡沒有的城市自己查縣和英文名；權限', () => {
  const f = mk([{ id: 'src_01MA0Z5SP815D69CF6Q7Z0AX51', kind: 'source', trip: null, v: 1, data: { city: '松山', url: 'https://youtu.be/x', platform: 'YouTube', souvenirs: [{ name: '橘子果凍', where: '道後商店街', note: '一口大小' }, { name: '薄墨羊羹' }] } }]); f.call('sp.run', { city: '松山' });
  const L = list(f), j = L.find((x) => x.name === '橘子果凍'); A.equal(j.src[0].name, '收藏的YouTube'); A.equal(L.find((x) => x.name === '薄墨羊羹').src.length, 2);
  f.call('sp.run', { city: '宇和島', country: '日本' }); A.ok(f.st.url.some((u) => /Uwajima$/.test(u))); A.equal(f.st.url.filter((u) => /愛媛県の土産菓子/.test(u)).length, 2);
  for (let i = 0; i < 4; i++) f.call('sp.run', { city: '松山' }); A.throws(() => f.call('sp.run', { city: '松山' }), /6 個/);
  f.sheets.tokens.rows.push(['VW', 'per_x', 'viewer', '', '']); A.ok(f.call('sp.cities', {}, 'VW').cities.length); A.throws(() => f.call('sp.hide', { id: j.id }, 'VW'), /權限/); A.throws(() => f.call('sp.import', { items: [] }, 'ED'), /權限/);
});

test('不只日本：各國輪流；國家有自己的一份（跳過換錢那些段落），旅程的國家優先', () => {
  const f = mk([trip('v', { city: '維也納', country: '奧地利、捷克', start: '2027-05-01' })]); f.st.nat = true;
  f.st.ans = [{ s: 1, n: '莫札特巧克力球', l: 'Mozartkugel', c: 0, t: '開心果杏仁膏外面裹巧克力', k: [], q: 'small, round sugar confection' }, { s: 0, n: '木製胡桃鉗', l: 'nutcrackers', c: 2, t: '彩繪的木頭小人', k: [], m: '小擺飾', q: 'wooden nutcrackers' }, { s: 0, n: '波斯地毯', l: 'carpets', c: 2, t: '手工編織', k: [], m: '小擺飾', q: 'hand-made carpets' }, { s: 1, n: '曼納', l: 'Manner', c: 3, t: '維也納老牌威化餅品牌，粉紅色包裝', k: ['meat'], q: 'line of confectionery from the Austrian' }];
  for (let i = 0; i < 6; i++) f.call('tick', {}); A.deepEqual(Object.keys(JSON.parse(f.props.sp_city)), ['維也納', '奧地利全國']);
  const L = f.call('sp.list', { country: '奧地利' }).items; A.deepEqual(L.map((x) => [x.city, x.name]), [['奧地利全國', '莫札特巧克力球'], ['奧地利全國', '木製胡桃鉗'], ['奧地利全國', '曼納']]); A.equal(L[2].cat, '當地品牌'); A.deepEqual(L[2].carry, []); A.ok(!/Visa cards|ATM/.test(f.st.ask)); A.match(L[0].src[0].url, /en\.wikipedia\.org\/wiki\/Mozartkugel/);
  f.st.day = '2026-12-30'; for (let i = 0; i < 6; i++) f.call('tick', {}); A.ok(JSON.parse(f.props.sp_city)['捷克全國']);
  const g = mk(), seen = []; for (let d = 1; d <= 9; d++) { g.st.day = '2027-01-0' + d; for (let i = 0; i < 4; i++) g.call('tick', {}); } const c = g.call('sp.cities').cities.map((x) => x.country); A.equal(c.length, 18); A.equal(c.filter((x) => x === '日本').length, 1, '前 18 個是 18 個不同國家'); A.equal(new Set(c).size, 18);
});
test('手動找城市時，國家那份還沒有就一起找', () => { const f = mk(); f.st.nat = true; f.st.ans = []; f.call('sp.run', { city: '薩爾斯堡', country: '奧地利' }); A.deepEqual(Object.keys(JSON.parse(f.props.sp_city)), ['薩爾斯堡', '奧地利全國']); });
test('有原文、AI 卻回空的：不記成找過，之後再試（12/28 高松）', () => {
  const f = mk(); f.st.ans = []; A.throws(() => f.call('sp.run', { city: '松山', country: '日本' }), /沒有整理出東西/); A.ok(!JSON.parse(f.props.sp_city || '{}')['松山']);
  f.st.ans = ANS; f.call('sp.run', { city: '松山', country: '日本' }); A.equal(JSON.parse(f.props.sp_city)['松山'], '2026-12-29');
});
test('說明沒翻成中文的不收，太多就整次重來；烏龍麵不是液體（12/28 高松）', () => {
  const f = mk(), J = (x) => Object.assign({}, x, { t: '愛媛県松山市の銘菓である' }); f.st.ans = ANS.slice(0, 4).map(J); A.throws(() => f.call('sp.run', { city: '松山', country: '日本' }), /沒有翻成中文/); A.equal(list(f).length, 0);
  f.st.ans = [J(ANS[0])].concat(ANS.slice(1, 4)); f.call('sp.run', { city: '松山', country: '日本' }); A.deepEqual(list(f).map((x) => x.name), ['薄墨羊羹', '砥部燒', '伊予絣']);
  f.call('sp.import', { items: [{ city: '高松', country: '日本', cat: '特色產品', name: '讚岐烏龍麵', local: 'Sanuki udon', k: ['liquid'], src: [{ name: 't', url: 'https://x.y/u' }] }] }); A.deepEqual(list(f)[3].carry, []);
});
