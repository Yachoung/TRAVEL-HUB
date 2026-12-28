// 影片畫面＋聲音＋截圖一起分析、斷線後拿結果、AI 忙線會多等（使用者 2026-12-28）
const test = require('node:test'), assert = require('node:assert'), make = require('./fake.js');
const IMG = 'data:image/jpeg;base64,QUJD', WAV = 'data:audio/wav;base64,QUJD', ID = 'a'.repeat(32);
function setup(busyTimes) {
  const seen = []; let busy = busyTimes || 0;
  const f = make({ cache: {}, fetch: (u, o) => {
    if (/generativelanguage/.test(u)) { seen.push(JSON.parse(o.payload)); if (busy-- > 0) return { getResponseCode: () => 503, getContentText: () => '{"error":{"message":"This model is currently experiencing high demand."}}' };
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ city: '高松', points: [{ t: '0:03', text: '門票 200 円' }], places: [{ name: '玉藻公園', src: '都有' }] }) }] } }] }) }; }
    return { getResponseCode: () => 200, getContentText: () => '{}' }; } });
  return { f, seen };
}
test('畫面、聲音、截圖都交給 AI，並說明影片為主', () => {
  const { f, seen } = setup(), r = f.call('video.analyze', { url: 'https://www.instagram.com/reel/X/?igshid=1', frames: [{ t: 3, u: IMG }, { t: 65, u: IMG }], audio: WAV, shots: [IMG, 'data:text/html;base64,QUJD'], hint: '高松' });
  const p = seen[0].contents[0].parts, t = p.filter((x) => x.text).map((x) => x.text);
  assert.deepEqual(t.slice(1), ['[畫面 0:03]', '[畫面 1:05]', '[聲音]', '[貼文截圖]']); assert.equal(p.filter((x) => x.inlineData).length, 4); assert.match(t[0], /不可以只照抄截圖/);
  assert.equal(seen[0].generationConfig.mediaResolution, 'MEDIA_RESOLUTION_MEDIUM'); assert.deepEqual(r.from, ['影片畫面', '影片聲音', '截圖']); assert.equal(r.meta.title, '高松 貼文重點'); assert.equal(r.meta.url, 'https://www.instagram.com/reel/X/');
});
test('只有截圖：說明沒有看影片；什麼都沒有就擋', () => {
  const { f } = setup(); assert.deepEqual(f.call('video.analyze', { shots: [IMG] }).from, ['截圖']); assert.throws(() => f.call('video.analyze', { shots: ['壞的'] }), /看不懂/);
});
test('斷線後用編號拿結果，失敗的原因也拿得到；其他接口不能用', () => {
  const { f, seen } = setup(); assert.equal(f.call('job.get', { id: ID }).state, 'none');
  const r = f.call('video.analyze', { shots: [IMG], _job: ID }), j = f.call('job.get', { id: ID }); assert.equal(j.state, 'done'); assert.deepEqual(j.data, r); assert.equal(seen.length, 1);
  assert.throws(() => f.call('video.analyze', { _job: 'b'.repeat(32) })); const k = f.call('job.get', { id: 'b'.repeat(32) }); assert.equal(k.state, 'fail'); assert.match(k.error, /看不懂/);
  assert.throws(() => f.call('job.get', { id: '../x' }), /編號/); assert.throws(() => f.call('job.get', { id: ID }, 'BAD'));
});
test('AI 忙線：多試幾次會成功；一直忙就說得出原因', () => {
  const a = setup(5); assert.equal(a.f.call('video.analyze', { transcript: '玉藻公園' }).city, '高松'); assert.equal(a.seen.length, 6);
  const b = setup(99); assert.throws(() => b.f.call('video.analyze', { transcript: 'x' }), /太忙/);
});
