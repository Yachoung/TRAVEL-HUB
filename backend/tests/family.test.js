// 每個人自己的稱呼、誰看得到哪一本相簿、家人上傳
const { test } = require('node:test'), A = require('node:assert'), crypto = require('crypto'), fake = require('./fake.js');
const KEY = 'a'.repeat(64), sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
function setup(nog) {
  const pics = (n) => Array.from({ length: 5 }, (_, i) => ({ id: n + i, kind: 'photo', file: 'D/' + n + i + '.jpg', nf: 1, pp: [n === 'k' ? 'g1' : 'g2'] })).concat(n === 'k' ? [{ id: 'kx', kind: 'photo', file: 'D/x.jpg', nf: 2, pp: ['g1', 'g3'] }, { id: 'ky', kind: 'photo', file: 'D/y.jpg', nf: 1, pp: ['g3'] }] : []);
  const T = [{ folder: 'K', name: '2026 京都' }, { folder: 'S', name: '2024 首爾' }], smp = (f, id) => [{ folder: f, id, box: [0, 0, .1, .1] }];
  const J = { 'index.json': { trips: T }, 'people.json': { groups: [{ id: 'g1', n: 6, f: { K: 6 }, samples: smp('K', 'k0') }, { id: 'g2', n: 5, f: { S: 5 }, samples: smp('S', 's0') }, { id: 'g3', n: 2, f: { K: 2 }, samples: smp('K', 'ky') }] },
    'K/manifest.json': { trip: { folder: 'K' }, days: [], items: pics('k') }, 'S/manifest.json': { trip: { folder: 'S' }, days: [], items: pics('s') } };
  if (nog) J['people.json'].groups.forEach((g) => delete g.f);
  const st = { down: false }, f = fake({ fetch: (u) => { const p = decodeURIComponent(u.split('/').slice(6).join('/')); return { getResponseCode: () => (J[p] && !st.down ? 200 : 404), getContentText: () => JSON.stringify(J[p]) }; } });
  f.props.NAS_IMG = 'https://x.ts.net#' + KEY; f.props.NAS_IMG_WHO = 'all';
  f.sheets.tokens.rows.push(['MOM', 'per_mom', 'viewer', '', '', '樺樺'], ['IPAD', 'per_me', 'editor', '', '', '粗勇'], ['KEY', '', 'editor', '', '', '捷徑']);
  f.sheets.tokens.rows[1][5] = '庭庭';
  f.sheets.docs.rows.push(['per_me', 'person', '', JSON.stringify({ id: 'per_me', kind: 'person', data: { name: '粗勇', isOwner: true } }), 1, '']);
  const c = (api, a, tk) => f.call(api, { nas: 1, folder: 'K', ...a }, tk), names = (tk, F = 'K') => c('album.people', { folder: F }, tk).groups.map((g) => g.name).join(), trips = (tk) => c('album.trips', {}, tk).trips.map((t) => t.folder).join('');
  return { f, c, names, trips, st };
}
test('稱呼：我的媽媽是太太的婆婆，太太的媽媽另外算；各自改不影響別人', () => {
  const { c, names } = setup();
  A.equal(c('album.faceName', { gid: 'g1', name: '媽媽' }).name, '媽媽');
  A.equal(names(), '媽媽,'); A.equal(names('ED'), '粗勇的媽媽,');                               // 別人看到的不是「媽媽」
  A.equal(c('album.faceName', { gid: 'g3', name: '媽媽' }, 'ED').name, '媽媽');                  // 太太的媽媽：另一個人
  A.equal(names(), '媽媽,庭庭的媽媽'); A.equal(names('ED'), '粗勇的媽媽,媽媽');
  A.equal(c('album.faceName', { gid: 'g1', name: '婆婆' }, 'ED').name, '婆婆');                  // 換叫法，不是換人
  A.equal(names(), '媽媽,庭庭的媽媽'); A.equal(names('ED'), '婆婆,媽媽');
  A.deepEqual(c('album.manifest', {}, 'ED').items.find((x) => x.id === 'kx').who, ['婆婆', '媽媽']);
  A.deepEqual(c('album.manifest', {}).items.find((x) => x.id === 'kx').who, ['媽媽', '庭庭的媽媽']);
  A.equal(c('album.faceCall', { gid: 'g3', name: '岳母' }).name, '岳母'); A.equal(names('ED'), '婆婆,媽媽');
  A.throws(() => c('album.faceCall', { gid: 'g3', name: '媽媽' }), /已經有/); A.equal(c('album.faceCall', { gid: 'g3', name: '' }).name, '庭庭的媽媽');
  A.deepEqual(c('album.faceFix', { id: 'k0', names: ['婆婆', '小明'] }, 'ED').who, ['婆婆', '小明']);
  A.deepEqual(c('album.manifest', {}).items.find((x) => x.id === 'k0').who, ['媽媽', '小明']);      // 名字不是稱謂就照用
});
test('稱呼：認錯人可以改成另一個人；兩組合成同一個人時，太太的叫法跟著走', () => {
  const { c, names } = setup();
  c('album.faceName', { gid: 'g1', name: '婆婆' }, 'ED'); c('album.faceName', { gid: 'g3', name: '媽媽' }); c('album.faceName', { gid: 'g1', name: '媽媽' });
  A.equal(names(), '媽媽,媽媽'); A.equal(names('ED'), '婆婆,婆婆');
  c('album.faceName', { gid: 'g3', name: '阿姨', other: 1 }); A.equal(names(), '媽媽,阿姨'); A.equal(names('ED'), '婆婆,粗勇的阿姨');
  c('album.faceName', { gid: 'g3', name: '×' }); A.equal(names('ED'), '婆婆,×');
});
for (const nog of [false, true]) test('權限：照片裡有他才看得到那本相簿' + (nog ? '（舊的人物檔）' : ''), () => {
  const { c, f, trips, st } = setup(nog);
  A.equal(trips('MOM'), 'KS');                                                                  // 還沒連任何人：照舊
  c('album.faceName', { gid: 'g1', name: '媽媽', person: 'per_mom' });
  A.equal(trips('MOM'), 'K'); A.equal(trips('ED'), ''); A.equal(trips(), 'KS'); A.equal(trips('KEY'), '');
  A.throws(() => c('album.manifest', { folder: 'S' }, 'MOM'), /權限/); A.throws(() => c('album.people', { folder: 'S' }, 'MOM'), /權限/); A.equal(c('album.people', {}, 'MOM').groups[0].name, '我');
  c('album.access', { folder: 'S', set: { person: 'per_wife', v: 'on' } }); A.equal(trips('ED'), 'S');   // 掌鏡的人沒入鏡：手動開放
  c('album.access', { set: { person: 'per_mom', v: 'off' } }); A.equal(trips('MOM'), ''); c('album.access', { set: { person: 'per_mom', v: '' } }); A.equal(trips('MOM'), 'K');
  // 可以編輯的家人把自己掛到別組臉：不會因此看到別本
  c('album.access', { folder: 'K', set: { person: 'per_wife', v: 'on' } }); c('album.faceName', { gid: 'g3', name: '太太', person: 'per_wife' });
  c('album.access', { folder: 'S', set: { person: 'per_wife', v: '' } }); A.equal(trips('ED'), 'K');
  c('album.faceName', { gid: 'g1', name: '我' }, 'ED'); c('album.access', { folder: 'K', set: { person: 'per_wife', v: '' } }); A.ok(!trips('ED').includes('S'));
  A.throws(() => c('album.facePerson', { gid: 'g1', person: 'per_wife' }, 'ED'), /權限/); A.throws(() => c('album.access', {}, 'ED'), /權限/);
  // 擁有者自己的平板
  A.equal(trips('IPAD'), ''); c('album.faceName', { folder: 'S', gid: 'g2', name: '我', person: 'per_me', self: 1 }); A.equal(trips('IPAD'), 'KS');
  A.deepEqual(c('album.access', {}).list.map((x) => x.name).sort(), ['庭庭', '樺樺']);
  st.down = true; A.throws(() => trips('MOM'), /連不到/);                                        // NAS 斷線：不能說成沒有權限
});
test('家人上傳：分段、NAS 簽章拿檔、進相簿後清掉雲端；別人的看不到也不能蓋掉', () => {
  const files = {}, trash = []; let n = 0; const it = () => ({ hasNext: () => false });
  const folder = { getName: () => 'x', getId: () => 'FD', createFolder: () => folder, getFilesByName: it, createFile: (b) => { const id = 'f' + ++n; files[id] = b; return { getId: () => id, setTrashed() { trash.push(id); } }; } };
  const f = fake({ hubFolder: 'H', drive: { Access: {}, Permission: {}, getFolderById: () => folder, getFileById: (i) => ({ setTrashed() { trash.push(i); }, getBlob: () => ({ getBytes: () => files[i].b }) }) } });
  f.props.NAS_IMG = 'https://x.ts.net#' + KEY; f.sheets.tokens.rows.push(['MOM', 'per_mom', 'viewer', '', '', '樺樺']);
  const id = 'b'.repeat(32), up = (i, tk, o) => f.call('up.part', { id, name: 'IMG_1.HEIC', size: 6, mtime: 5, folder: 'K', n: 2, i, sha: sha('p' + i), data: 'p' + i, ...o }, tk || 'MOM');
  A.equal(up(0).status, 'part'); A.equal(up(0).status, 'part'); A.deepEqual(trash, ['f1']);
  A.throws(() => up(1, 'ED'), /不對/); A.throws(() => up(5), /不對/); A.throws(() => up(1, 'MOM', { name: 'a.exe' }), /只能/); A.throws(() => up(1, 'XX'), /權杖/);
  const nas = (op, b, bad, ts) => { ts = ts || Math.floor(Date.now() / 1000); b = JSON.stringify(b || {}); return f.hub.handle({ api: 'up.nas', args: { op, ts, body: b, sig: bad || crypto.createHmac('sha256', KEY).update(op + '|' + ts + '|' + b).digest('hex') } }); };
  A.equal(nas('list').files.length, 0); A.equal(up(1).status, 'ready'); A.equal(up(1).status, 'ready');
  A.throws(() => nas('list', {}, 'bad'), /簽章/); A.throws(() => nas('list', {}, 0, 1000), /簽章/);
  const l = nas('list').files; A.deepEqual([l[0].by, l[0].name, l[0].sha], ['樺樺', 'IMG_1.HEIC', [sha('p0'), sha('p1')]]); A.equal(nas('get', { id, i: 1 }).data, 'p1');
  A.equal(f.call('up.mine', {}, 'MOM').ready, 1); A.equal(f.call('up.mine', {}, 'ED').ready, 0);
  const t0 = trash.length; nas('done', { ids: [id] }); A.equal(trash.length, t0 + 2); A.equal(f.call('up.mine', {}, 'MOM').done, 1); A.equal(nas('list').files.length, 0);
});
test('稱呼：取錯的名字改掉後，家人看到的也跟著對；「我」在別人那裡是我的名字', () => {
  const { c, names } = setup();
  c('album.faceName', { gid: 'g1', name: '粗勇' }); c('album.faceCall', { gid: 'g1', name: '媽媽' });
  A.equal(names(), '媽媽,'); A.equal(names('ED'), '粗勇的媽媽,');
  c('album.faceName', { gid: 'g3', name: '我' }); A.equal(names(), '媽媽,我'); A.equal(names('ED'), '粗勇的媽媽,粗勇');
  c('album.faceCall', { gid: 'g1', name: '婆婆' }, 'ED'); c('album.faceCall', { gid: 'g1', name: '阿母' }); A.equal(names('ED'), '婆婆,粗勇');
});
test('邀請時名字跟照片裡的人一樣，自動連起來；同名不只一個、已經是別人的不動', () => {
  const { f, c, trips } = setup(), inv = (m, n, x) => { const r = f.call('invite.create', Object.assign({ member: m, name: n, role: 'viewer' }, x)); return [r.linked, f.call('invite.redeem', { code: r.code }).token]; };
  c('album.faceName', { gid: 'g1', name: '媽媽' }); c('album.faceName', { gid: 'g3', name: '小明' });
  A.equal(inv('per_z', '路人')[0], false); A.equal(inv('per_t', '媽媽', { trip: 'trp_x' })[0], false);
  const [ok, tk] = inv('per_mama', '媽媽'); A.equal(ok, true); A.equal(trips(tk), 'K');            // 只看得到有她的那本
  const [no, t2] = inv('per_mama2', '媽媽'); A.equal(no, false); A.equal(trips(t2), '');           // 已經是別人的，不搶
  A.equal(inv('per_mama', '小明')[0], false);                                                      // 一個人只連一張臉
  f.call('invite.revokeMember', { member: 'per_mama' }); A.equal(inv('per_mama2', '媽媽')[0], true); // 原本那位停用了才換
  A.throws(() => f.call('invite.create', { member: 'per_q', name: '小明' }, 'ED'), /權限/);
});
