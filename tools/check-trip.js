/* 檢查一份行程檔（不用開 App）：node tools/check-trip.js 檔案.json
 * 檔案是文件陣列：trip 一筆＋stop 很多筆（跟 trip.import 用的格式一樣）。每天的檢查和整趟檢查跟 App 用同一套程式。
 * 有「錯誤」時結束代碼是 1。營業時間不在這裡查，要另外看官網。 */
const fs = require('fs'), path = require('path'), vm = require('vm'), R = path.join(__dirname, '..');
const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : any()), apply: () => any() });
const TH = { esc: String, icon: () => '', register() {}, events: { on() {}, local() {} }, settings: { get: async () => null, all: async () => ({}) }, docs: any(), $: () => null, uid: String };
const box = { TH, console, document: any(), location: { hash: '' }, navigator: {}, localStorage: any(), setTimeout, clearTimeout, URL, Date, Math, JSON }; box.window = box; box.self = box; box.globalThis = box; vm.createContext(box);
['js/lib/icons.js', 'js/lib/taxonomy.js', 'js/lib/art.js', 'js/lib/dayplan.js', 'js/lib/ride.js', 'js/lib/checks.js', 'js/lib/tripcheck.js', 'js/lib/timecheck.js', 'js/modules/plan.js', 'js/modules/daydata.js', 'js/modules/look.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(R, f), 'utf8'), box, { filename: f }));

function check(docs) {
  const get = (k) => docs.filter((d) => d.kind === k && !d.deleted), t = get('trip')[0]; if (!t) throw new Error('檔案裡沒有 trip');
  const DD = box.TH.dd, D = box.TH_DAY, o = { t, d: t.data, id: t.id, n: box.TH.plan.dayCount(t.data), stops: get('stop'), tracks: get('track'), members: get('member'), bookings: get('booking'), reports: [], todos: [], places: [], base: (t.data.plan && t.data.plan.base) || null, dw: {}, stepLimit: 18000 };
  const whole = DD.tripCheck(o);
  return Array.from({ length: o.n }, (_, i) => {
    const day = i + 1, dy = DD.day(o, day), limits = {}, date = DD.dateIso(o.d, day) || '2027-06-01'; dy.routes.forEach((r) => (limits[r.id] = DD.limitOf(o, r)));
    const daily = dy.routes.some((r) => r.rows.length) ? box.TH_CHECKS.run(D.forChecks(dy, { date, limits, breakfast: day > 1 || !!DD.ends(o, 1).start, mealOff: ((o.d.plan && o.d.plan.mealOff) || {})[day] || [], booked: (id) => DD.booked(o, id), open: () => false })) : [];
    const r = dy.routes[0], e = DD.ends(o, day);
    return { day, out: r.start, home: r.end, steps: r.steps, from: e.start && e.start.name, to: e.end && e.end.name, list: whole.filter((c) => c.day === day).concat(daily) };
  });
}
module.exports = check;
if (require.main === module) {
  const T = box.TH_DAY.T, res = check(JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))); let bad = 0;
  res.forEach((d) => { console.log('Day ' + d.day + '　' + (d.out == null ? '沒有安排' : T(d.out) + ' ' + (d.from || '') + ' → ' + T(d.home) + ' ' + (d.to || '') + '，約 ' + d.steps.toLocaleString() + ' 步')); d.list.forEach((c) => { if (c.level === '錯誤') bad++; console.log('  [' + c.level + '] ' + c.title + (c.stop ? '：' + c.stop : '') + (c.detail ? '，' + c.detail : '')); }); });
  process.exitCode = bad ? 1 : 0;
}
