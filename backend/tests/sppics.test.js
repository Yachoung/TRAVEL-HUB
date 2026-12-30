// 名產照片：從維基共享資源存到 Drive（假的維基、假的 Drive）
const test = require('node:test'), A = require('node:assert'), fake = require('./fake.js');
const it = (n, img, x) => Object.assign({ country: '波蘭', city: '波蘭全國', cat: '零食', name: n, local: n, img, src: [{ name: 'w', url: 'https://x.y/' + n }] }, x);
function mk(o) {
  const st = Object.assign({ made: [], got: [], code: 200 }, o), items = st.items || [];
  const folder = { getFilesByName: (n) => { let c = n === 'b.json' ? JSON.stringify(items) : undefined; return { hasNext: () => c !== undefined, next: () => ({ getBlob: () => ({ getDataAsString: () => c }) }) }; }, createFile: (b) => { st.made.push(b.name); return { getId: () => 'D' + st.made.length, setSharing() {} }; } };
  const f = fake({ now: (x) => (x === 'H' ? '5' : '2026-12-30'), drive: { Access: {}, Permission: {}, getFolderById: () => folder }, fetch: (url) => {
    const u = decodeURIComponent(url); st.got.push(u);
    if (/commons\.wikimedia\.org\/w\/api/.test(u)) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ query: { normalized: [{ from: 'File:a_b.jpg', to: 'File:a b.jpg' }], pages: [
      { title: 'File:a b.jpg', imageinfo: [{ thumburl: 'https://thumb.x/a.jpg?utm=1', extmetadata: { Artist: { value: '<a href="x">小明 &amp; 小華</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] },
      { title: 'File:fair.jpg', imageinfo: [{ thumburl: 'https://thumb.x/f.jpg', extmetadata: { LicenseShortName: { value: 'Fair use' } } }] }, { title: 'File:no.jpg', missing: true }] } }) };
    return { getResponseCode: () => (/thumb\.x/.test(u) ? st.code : 200), getContentText: () => '{}', getBlob: () => ({ setName: (n) => ({ name: n }) }) };
  } });
  f.sheets.commands = { getDataRange: () => ({ getValues: () => [['api'], ['tick', '{}', '', '', ''], ['tick', '{}', '完成', '', '']] }), getRange: () => ({ setValues() {} }) }; f.st = st; return f;
}
test('匯入檔名、每次心跳存照片，記下作者和授權；不能用的授權和找不到的不存', () => {
  const f = mk({ items: [it('糖', 'a_b.jpg'), it('餅', 'fair.jpg'), it('派', 'no.jpg'), it('沒圖')] }); A.equal(f.call('sp.import', { name: 'b.json' }).added, 4);
  A.equal(f.call('sp.list', {}).items[0].img, null, '還沒存好就不給'); const r = f.call('tick', {}); A.equal(r.pics.saved, 1);
  const L = f.call('sp.list', {}).items; A.deepEqual(L[0].img, { u: 'drive:D1', by: '小明 & 小華', lic: 'CC BY-SA 4.0', f: 'a_b.jpg' }); A.equal(L[1].img, null); A.equal(L[2].img, null); A.ok(f.st.got.includes('https://thumb.x/a.jpg'));
  f.call('tick', {}); f.call('tick', {}); A.equal(f.call('tick', {}).pics, undefined, '試三次就不再試'); A.equal(f.st.made.length, 1);
});
test('維基說太快：停下來，下次再存，不算失敗', () => {
  const f = mk({ items: [it('糖', 'a_b.jpg')], code: 429 }); f.call('sp.import', { name: 'b.json' }); for (let i = 0; i < 5; i++) A.match(f.call('tick', {}).pics.why, /429/); A.equal(f.st.made.length, 0);
  f.st.code = 200; A.equal(f.call('tick', {}).pics.saved, 1);
});
test('已經有的只補照片，「不要」和說明不動；有照片的不會被換掉', () => {
  const f = mk(); f.call('sp.import', { items: [it('糖', '', { why: '原本的說明' })] }); const id = f.call('sp.list', {}).items[0].id; f.call('sp.hide', { id });
  A.equal(f.call('sp.import', { items: [it('糖', 'a_b.jpg', { why: '新的' })] }).merged, 1); f.call('tick', {}); f.call('sp.import', { items: [it('糖', 'no.jpg')] });
  const x = f.call('sp.list', {}).items[0]; A.equal(x.why, '原本的說明'); A.equal(x.hide, true); A.equal(x.img.u, 'drive:D1');
});
