'use strict';
const test = require('node:test'), A = require('node:assert'), S = require('../../js/lib/shopcat.js');
test('舊分類對到新分類', () => {
  A.deepEqual(S.of({ cat: '零食', name: '餅乾' }), ['食品', '餅乾・仙貝']);
  A.deepEqual(S.of({ cat: '藥品保健', name: '休足時間 18 片' }), ['藥品', '關節・痠痛']);
  A.deepEqual(S.of({ cat: '用品', name: '不鏽鋼削皮器' }), ['百貨', '']);
  A.deepEqual(S.of({ cat: '用品', name: '負離子吹風機' }), ['家電', '']);
  A.deepEqual(S.of({ cat: '藥品', sub: '自己取的', name: '胃散' }), ['藥品', '自己取的']);
  A.deepEqual(S.of({ name: '沒分的' }), ['', '']); A.deepEqual(S.of({ cat: '亂寫' }), ['', '']);
});
test('藥品才有攜帶上限，其他提醒留著', () => {
  A.deepEqual(S.carry(['要託運'], '藥品', '腸胃'), ['要託運', S.LIMIT]); A.deepEqual(S.carry(['要託運', S.LIMIT], '食品', ''), ['要託運']);
  A.deepEqual(S.carry([], '藥品', '牙齒・口腔'), []);
});
test('買得到的國家：日本只配日本，歐洲各國算同一區', () => {
  A.ok(S.sells('日本', '日本')); A.ok(!S.sells('日本', '奧地利、德國、捷克')); A.ok(!S.sells('德國', '日本')); A.ok(!S.sells('韓國', '日本'));
  A.ok(S.sells('法國', '奧地利、德國、捷克')); A.ok(S.sells('歐洲', '捷克')); A.ok(S.sells('臺灣', '台灣')); A.ok(!S.sells('', '日本')); A.ok(!S.sells('日本', ''));
});
test('搜尋：名稱、日文、店、國家、分類都找，多個詞要全部有', () => {
  const t = S.text({ name: 'DHC 葉黃素', local: 'ルテイン', shop: '藥妝店', note: '看螢幕', country: '日本', cat: '藥品', sub: '護眼・葉黃素' });
  ['dhc', 'ＤＨＣ', 'ルテイン', '藥妝', '日本 葉黃', '護眼'].forEach((q) => A.ok(S.match(t, q), q)); A.ok(!S.match(t, 'dhc 韓國')); A.ok(S.match(t, ''));
});
test('分組照順序，自己取的細分類排後面、選單裡也有', () => {
  const x = (cat, sub) => ({ data: { cat, sub, name: 'x' } }), L = [x('食品', '糖果'), x('藥品', '自訂'), x('', ''), x('藥品', '腸胃')];
  A.deepEqual(S.group(L).map((g) => g.cat + g.sub), ['藥品腸胃', '藥品自訂', '食品糖果', '']);
  A.ok(S.subs('藥品', L.map((q) => q.data)).includes('自訂')); A.ok(!S.subs('食品', L.map((q) => q.data)).includes('自訂'));
});
test('食品細分：品名看得出來的分好，以前的名稱換成新的，自己取的不動', () => {
  for (const [n, l, k] of [['少爺糰子', '坊っちゃん団子', '糕點・和菓子'], ['七味粉', '', '調味料・抹醬'], ['鹹甘草糖', '', '糖果'], ['Tim Tam 巧克力餅乾', '', '餅乾・仙貝'], ['阿波羅巧克力', 'アポロ', '巧克力'], ['讚岐烏龍麵', '', '麵・湯'], ['獻上加賀棒茶茶包', '', '飲料・茶'], ['海苔', '', '雜項'], ['鳳梨巧克力軟糖', '', '糖果'], ['巧克力米', '', '調味料・抹醬']]) A.equal(S.food({ name: n, local: l }), k, n);
  ['瑞士刀', '尤加利精油', '韓紙', '羊皮雪靴', '地熱泥香皂'].forEach((n) => A.equal(S.food({ name: n }), '', n));
  A.deepEqual(S.of({ cat: '食品', sub: '泡麵・湯', name: '全家野菜湯麵' }), ['食品', '麵・湯']); A.deepEqual(S.of({ cat: '食品', sub: '零食', name: '看不出來' }), ['食品', '雜項']); A.deepEqual(S.of({ cat: '食品', sub: '甜點・禮盒', name: '某某禮盒' }), ['食品', '糕點・和菓子']); A.deepEqual(S.of({ cat: '食品', sub: '給同事的', name: '餅乾' }), ['食品', '給同事的']);
});
