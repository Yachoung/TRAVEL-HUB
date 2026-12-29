// 代購：誰要幾個、合併、買到後要收多少
const test = require('node:test'), A = require('node:assert/strict'), X = require('../../js/lib/proxy.js');
const D = (id, x) => ({ id, data: Object.assign({ name: id }, x) }), FX = { TWD: 1, JPY: 0.21, KRW: 0.023 };
test('數量：沒代購照舊；有代購自動加總；同一人合併；空的拿掉', () => {
  A.deepEqual(X.fields([], ' 3 '), { wants: [], own: 0, qty: '3' }); A.deepEqual(X.fields([], ''), { wants: [], own: 0, qty: '' }); A.deepEqual(X.fields([], '2 盒').qty, '2 盒');
  A.deepEqual(X.fields([{ n: '阿姨', q: '2' }, { n: ' 阿姨 ', q: 1 }, { n: '', q: 5 }, { n: '小美', q: 0 }], '1'), { wants: [{ n: '阿姨', q: 3 }], own: 1, qty: '4' }); A.equal(X.fields([{ n: '阿姨', q: 2 }], '').own, 0);
});
test('合併：清單原本沒寫數量當 1 個；舊資料沒有新欄位也不會壞', () => {
  A.deepEqual(X.merge({ qty: '' }, [{ n: '阿姨', q: 2 }], 0), { wants: [{ n: '阿姨', q: 2 }], own: 1, qty: '3' }); A.deepEqual(X.merge({ wants: [{ n: '阿姨', q: 2 }], own: 0, qty: '2' }, [{ n: '阿姨', q: 1 }, { n: '小美', q: 1 }], 1), { wants: [{ n: '阿姨', q: 3 }, { n: '小美', q: 1 }], own: 1, qty: '5' });
  A.equal(X.merge({ qty: '2' }, [], 1).qty, '3'); A.deepEqual(X.settle([D('舊的', { qty: '2', bought: true })], FX), []);
});
test('結算：外幣換台幣、零頭進位；只買到一部分；沒買到不收錢；沒填價格要說', () => {
  const L = [D('餅乾', { wants: [{ n: '阿姨', q: 3 }], bought: true, buy: { unit: 333, cur: 'JPY', rate: 0.21, payer: '我', got: { 阿姨: 2 } } }), D('藥', { wants: [{ n: '阿姨', q: 1 }], bought: true, buy: { unit: 500, cur: 'JPY', rate: 0.21, got: { 阿姨: 0 } } }), D('糖', { wants: [{ n: '阿姨', q: 1 }], bought: true }), D('茶', { wants: [{ n: '阿姨', q: 2 }], cost: { amt: 1000, cur: 'JPY' } })], p = X.settle(L, FX)[0];
  A.deepEqual(p.rows.map((r) => [r.st, r.twd]), [['short', 140], ['none', null], ['miss', null], ['todo', 420]]); A.deepEqual([p.sum, p.est, p.miss, p.todo], [140, 420, 1, 1]); A.deepEqual(p.to, { 我: 140 });
});
test('刷卡實際台幣：照買到的數量分，包含自己的；匯率用買的那天', () => {
  const d = (x) => D('A', Object.assign({ wants: [{ n: '甲', q: 2 }, { n: '乙', q: 1 }], own: 1, bought: true }, x));
  A.deepEqual(X.settle([d({ buy: { unit: 100, cur: 'JPY', rate: 0.21, twd: 1000, own: 1, got: { 甲: 2, 乙: 1 } } })], FX).map((p) => [p.n, p.sum]).sort(), [['乙', 250], ['甲', 500]].sort());
  A.equal(X.settle([d({ buy: { unit: 100, cur: 'JPY', rate: 0.3, got: { 甲: 2 } } })], { JPY: 0.21 }).find((p) => p.n === '甲').sum, 60); A.equal(X.settle([d({ buy: { unit: 100, cur: 'JPY', rate: 0, got: {} } })], {}).find((p) => p.n === '甲').miss, 1);
});
test('手續費：預設加在匯率上；填了實際台幣就不再加；傳給對方的字', () => {
  const b = (x) => ({ wants: [{ n: '阿姨', q: 2 }], bought: true, buy: Object.assign({ unit: 1000, cur: 'JPY', rate: 0.2, fee: 1.5 }, x) }), p = X.settle([D('A', b())], FX)[0]; A.equal(p.sum, 406); A.equal(X.settle([D('A', b({ fee: 0 }))], FX)[0].sum, 400); A.equal(X.settle([D('A', b({ twd: 410 }))], FX)[0].sum, 410);
  const t = X.text(p, '四國'); A.match(t, /A ×2　NT\$406/); A.match(t, /合計 NT\$406$/); A.match(X.text(X.settle([D('C', { wants: [{ n: '阿姨', q: 2 }], cost: { amt: 50, cur: 'TWD' } })], FX)[0], ''), /代購清單確認[\s\S]*C ×2　約 NT\$100[\s\S]*數量對嗎/);
});
