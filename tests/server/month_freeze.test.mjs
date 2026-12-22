// d1.33: tháng đã chốt giữ nguyên như bản đã ký — lúc chốt máy chủ chụp lại lịch nghỉ, gán máy, mẫu của tháng; bản in lại (PDF một máy,
// hồ sơ tháng, Bảng tháng qua check.month) dùng ảnh chụp. Ngày lễ/Tết và ngày lịch bảo dưỡng trong tháng đã chốt thì chặn (MONTH_LOCKED).
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, makeClient, userClient, linkMe, uuid, OWNER_PIN, OWNER_CODE } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errOf = (r) => (r.errors && r.errors[0] ? r.errors[0] : { code: r.code });
const errCode = (r) => errOf(r).code;
const plain = (x) => JSON.parse(JSON.stringify(x));
const ownerAgain = (env) => { const c = makeClient(env); ok(c.login(OWNER_CODE, OWNER_PIN)); ok(c.pin(OWNER_PIN)); return c; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };

/**
 * Mẫu KB-01 theo ngày, nghỉ theo lịch (Chủ nhật), một mục kiểm + một mục bảo dưỡng tháng (KH 30/10, 27/11); gán TB-0007, TB-0031 từ
 * 20/10/2026; TB-0007 kiểm 20 và 21/10, TB-0031 không kiểm. Hôm nay 03/11/2026.
 */
function setup() {
  const env = freshServer({ now: '2026-10-20T08:00:00+07:00' });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  owner.pin(OWNER_PIN);
  const tid = uuid();
  const r = ok(owner.write('template.edit', {
    template_id: tid, name_vi: 'Máy nén khí hằng ngày', frequency: 'DAY', form_code: 'KB-01', off_days: true,
    items: [
      { name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60 },
      { name_vi: 'Vệ sinh lọc gió', input_type: 'PASS_FAIL', required: false, cycle: 'M' }
    ]
  }));
  const [k1, kpm] = r.data.items.map((x) => x.item_key);
  const t1 = env.rows('Templates').find((t) => t.template_id === tid);
  ok(owner.write('template.edit', { template_id: tid, plan_json: { v: 1, items: { [kpm]: ['2026-10-30', '2026-11-27'] } } }, { expected_version: t1.record_version }));
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  const asg = {};
  for (const code of ['TB-0007', 'TB-0031']) {
    asg[code] = uuid();
    ok(owner.write('assignment.edit', { assignment_id: asg[code], machine_id: mac(code).machine_id, template_id: tid }));
  }
  const res = (v) => [{ item_key: k1, value: v }];
  ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg['TB-0007'], template_revision: 1, work_date: '2026-10-20', results: res(50) }));
  setNow(env, '2026-10-21T08:00:00+07:00');
  ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg['TB-0007'], template_revision: 1, work_date: '2026-10-21', results: [{ ...res(72)[0], note: 'nóng' }] }));
  setNow(env, '2026-11-03T08:00:00+07:00');
  env.g.dbReset_();
  return { env, tid, kpm, mac, asg };
}

const tplRow = (env, tid) => env.rows('Templates').find((t) => t.template_id === tid);
const asgRow = (env, id) => env.rows('Assignments').find((a) => a.assignment_id === id);

/** Bảng tháng 10/2026 của một máy như bản in (monthGrid_ qua monthData_) */
function grid(env, macId, tid) {
  env.g.dbReset_();
  const md = env.g.monthData_(macId, '2026-10');
  const tpl = md.templates.find((t) => t.template_id === tid);
  const g = env.g.monthGrid_(md, tpl, '', { list: [], map: {} });
  return plain({ head: g.head, rows: g.rows, colors: g.colors, counts: g.counts, missed: g.missed, pm: g.pm });
}

/** Chạy trọn một lần in hồ sơ tháng, trả kết quả finish */
function printAll(c, payload) {
  const start = ok(c.call('dossier.start', payload)).data;
  let next = 0;
  while (next < start.total) next = ok(c.call('dossier.step', { job_id: start.job_id, next })).data.next;
  return { start, fin: ok(c.call('dossier.finish', { job_id: start.job_id })).data };
}

test('Tháng đã chốt giữ nguyên: sửa mẫu (phiên bản, tiêu chuẩn, nghỉ theo lịch), đổi ngày nghỉ tuần, ngừng gán sau khi chốt — bản in lại tháng đó như lúc chốt; tháng sau theo dữ liệu mới', () => {
  const { env, tid, mac } = setup();
  const owner = ownerAgain(env);
  const A = mac('TB-0007').machine_id, B = mac('TB-0031').machine_id;
  const before = { a: grid(env, A, tid), b: grid(env, B, tid) };
  // Kiểm tra bảng gốc: 20–31/10 trừ Chủ nhật 25/10 = 11 ngày phải kiểm; TB-0031 bỏ sót 11 ngày; ô 25/10 xám (nghỉ)
  assert.equal(before.b.counts.due, 11);
  assert.equal(before.b.missed.length, 11);
  assert.equal(before.a.rows[0][2], '≤ 60 °C');
  const p1 = printAll(owner, { ym: '2026-10', drive: false }).fin;
  ok(owner.write('month.lock', { ym: '2026-10', dossier_code: p1.code }));
  const lockRow = env.rows('MonthLocks')[0];
  assert.ok(lockRow.summary_json.frz, 'dòng chốt có ảnh chụp');
  assert.deepEqual(Object.keys(lockRow.summary_json.frz).sort(), ['asg', 'cal', 'sh', 'tpl', 'v']);
  assert.deepEqual(plain(lockRow.summary_json.frz.cal), { off_weekdays: '7', off_dates_json: [] }, 'lịch nghỉ tháng 10: chỉ Chủ nhật');
  // Sau khi chốt: sửa mẫu (tiêu chuẩn 60 → 70, thêm hạng mục, đổi tên, bỏ "Nghỉ theo lịch"), nghỉ cả Thứ Bảy, ngừng gán TB-0031
  const items = env.rows('TemplateItems').filter((x) => x.template_id === tid && Number(x.revision) === 1).sort((a, b) => a.step_no - b.step_no);
  ok(owner.write('template.edit', {
    template_id: tid, name_vi: 'Máy nén khí (mới)', off_days: false,
    items: [{ ...plain(items[0]), std_max: 70 }, plain(items[1]), { name_vi: 'Áp suất', input_type: 'NUMBER', unit: 'bar', std_type: 'MAX', std_max: 8 }]
  }, { expected_version: tplRow(env, tid).record_version }));
  assert.equal(Number(tplRow(env, tid).revision), 2);
  ok(owner.write('settings.edit', { changes: { off_weekdays: '6,7' }, reason: 'nghỉ cả Thứ Bảy' }));
  const asgB = env.rows('Assignments').find((a) => a.machine_id === B);
  ok(owner.write('assignment.edit', { assignment_id: asgB.assignment_id, active: false }, { expected_version: asgB.record_version }));
  assert.deepEqual(grid(env, A, tid), before.a, 'TB-0007: bảng tháng 10 như lúc chốt');
  assert.deepEqual(grid(env, B, tid), before.b, 'TB-0031: vẫn 11 kỳ bỏ sót dù đã ngừng gán');
  // Hồ sơ tháng in lại: cùng máy, cùng tổng
  const p2 = printAll(owner, { ym: '2026-10', drive: false });
  assert.deepEqual(p2.start.sections.map((s) => s.code), ['TB-0007', 'TB-0031'], 'máy đã ngừng gán vẫn vào tập của tháng đã chốt');
  assert.deepEqual(plain(p2.fin.totals), plain(p1.totals));
  const pdf = Buffer.from(p2.fin.content_b64, 'base64').toString('utf8');
  assert.ok(pdf.includes('Máy nén khí hằng ngày') || pdf.includes('MÁY NÉN KHÍ'), 'tên mẫu như lúc chốt');
  assert.ok(!pdf.includes('Áp suất'), 'hạng mục thêm sau khi chốt không vào bản in tháng đã chốt');
  // check.month (Bảng tháng trên app): mẫu, gán, lịch nghỉ lúc chốt + hạng mục phiên bản 1
  const cm = ok(owner.call('check.month', { machine_id: B, ym: '2026-10' })).data;
  assert.deepEqual(plain(cm.frz.cal), { off_weekdays: '7', off_dates_json: [] });
  assert.equal(cm.templates[0].revision, 1);
  assert.equal(cm.templates[0].off_days, true);
  assert.equal(cm.templates[0].name_vi, 'Máy nén khí hằng ngày');
  assert.equal(cm.assignments[0].active, true);
  assert.equal(cm.machine.active, true);
  assert.deepEqual(cm.items.map((x) => [x.revision, x.std_max]), [[1, 60], [1, null]]);
  // Tháng chưa chốt (11/2026) theo dữ liệu mới: không có frz, phiên bản 2
  const cn = ok(owner.call('check.month', { machine_id: A, ym: '2026-11' })).data;
  assert.equal(cn.frz, undefined);
  assert.equal(cn.templates[0].revision, 2);
  // Đồng bộ: dòng chốt không mang ảnh chụp xuống app, chỉ dấu fz
  const lk = ok(owner.call('sync.bootstrap', {})).data.records.MONTH_LOCK[0];
  assert.deepEqual(plain(lk.summary_json), { runs: 2, open_fail: 1, fz: 1 });
  const ch = ok(owner.call('sync.changes', { cursor: 0 })).data.changes.filter((c) => c.entity_type === 'MONTH_LOCK');
  assert.ok(ch.length && ch.every((c) => !c.data.summary_json.frz && c.data.summary_json.fz === 1), 'sync.changes cũng bỏ ảnh chụp');
  // Mở khóa → bản in theo dữ liệu hiện tại (TB-0031 ngừng gán: không còn bỏ sót); chốt lại → ảnh chụp mới
  ok(owner.write('month.unlock', { ym: '2026-10', area_ids: ['*'], reason: 'sửa mẫu' }));
  const open = grid(env, B, tid);
  assert.equal(open.counts.due, 0, 'đã mở khóa: gán ngừng → không phải kiểm');
  ok(owner.write('month.lock', { ym: '2026-10' }));
  assert.deepEqual(grid(env, B, tid), open, 'chốt lại: giữ như lúc chốt lại');
  const rows = env.rows('MonthLocks').filter((l) => l.status === 'LOCKED');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].summary_json.frz.tpl[tid].r, 2);
});

test('Lịch ngày nghỉ: thêm / bỏ / đổi loại ngày lễ, Tết thuộc tháng đã chốt → MONTH_LOCKED có tháng; tháng chưa chốt sửa được; đổi ngày nghỉ tuần áp cho tháng sau', () => {
  const { env, tid, mac } = setup();
  const owner = ownerAgain(env);
  ok(owner.write('settings.edit', { changes: { off_dates_json: [{ d: '2026-10-26', t: 'HOLIDAY' }, { d: '2027-01-01', t: 'HOLIDAY' }] }, reason: 'x' }));
  ok(owner.write('month.lock', { ym: '2026-10' }));
  const set = (list) => owner.write('settings.edit', { changes: { off_dates_json: list }, reason: 'x' });
  const keep = [{ d: '2026-10-26', t: 'HOLIDAY' }, { d: '2027-01-01', t: 'HOLIDAY' }];
  const e1 = set([...keep, { d: '2026-10-27', t: 'HOLIDAY' }]);
  assert.equal(errCode(e1), 'MONTH_LOCKED');
  assert.equal(errOf(e1).field, 'off_dates_json');
  assert.match(errOf(e1).message_vi, /^Tháng 10\/2026 đã chốt/);
  assert.equal(errCode(set([keep[1]])), 'MONTH_LOCKED', 'bỏ ngày lễ của tháng đã chốt');
  assert.equal(errCode(set([{ d: '2026-10-26', t: 'TET' }, keep[1]])), 'MONTH_LOCKED', 'đổi loại');
  ok(set([...keep, { d: '2026-11-20', t: 'HOLIDAY' }, { d: '2027-02-10', t: 'TET' }]));
  assert.equal(env.g.offDayKind_('2026-11-20'), 'HOLIDAY');
  // Đổi ngày nghỉ hằng tuần: tháng 10 (đã chốt) giữ lịch lúc chốt, tháng 11 theo lịch mới
  ok(owner.write('settings.edit', { changes: { off_weekdays: '6,7' }, reason: 'x' }));
  env.g.dbReset_();
  const md10 = env.g.monthData_(mac('TB-0031').machine_id, '2026-10');
  const t10 = md10.templates.find((t) => t.template_id === tid);
  assert.equal(env.g.tplOffDay_(t10, '2026-10-24', md10.frz.cal), '', 'Thứ Bảy 24/10 vẫn là ngày làm việc trong tháng đã chốt');
  assert.equal(env.g.tplOffDay_(t10, '2026-10-26', md10.frz.cal), 'HOLIDAY');
  const md11 = env.g.monthData_(mac('TB-0031').machine_id, '2026-11');
  assert.equal(md11.frz, undefined);
  assert.equal(env.g.tplOffDay_(md11.templates[0], '2026-11-07', null), 'WEEKLY', 'Thứ Bảy tháng 11 nghỉ theo lịch mới');
});

test('Lịch bảo dưỡng: đổi ngày kế hoạch trong tháng đã chốt của khu vực có máy gán mẫu → MONTH_LOCKED; tháng sau, khu vực chưa chốt sửa được; bản in giữ lịch lúc chốt', () => {
  const { env, tid, kpm, mac } = setup();
  const owner = ownerAgain(env);
  const A = mac('TB-0007');
  const before = grid(env, A.machine_id, tid);
  // Chốt riêng khu vực của TB-0007 (TB-0031 khác khu vực) — người có khu vực chốt khu vực mình
  const areaA = A.area_id, areaB = mac('TB-0031').area_id;
  assert.notEqual(areaA, areaB);
  const tt = userClient(env, 'TT1', 3, '583922', areaA);
  ok(tt.pin('583922'));
  ok(tt.write('month.lock', { ym: '2026-10' }));
  const plan = (dates) => owner.write('template.edit', { template_id: tid, plan_json: { v: 1, items: { [kpm]: dates } } }, { expected_version: tplRow(env, tid).record_version });
  const e = plan(['2026-10-29', '2026-11-27']);
  assert.equal(errCode(e), 'MONTH_LOCKED');
  assert.equal(errOf(e).field, 'plan_json');
  ok(plan(['2026-10-30', '2026-11-26']));
  // Mẫu chỉ gán máy khu vực chưa chốt: sửa được
  ok(owner.write('assignment.edit', { assignment_id: env.rows('Assignments').find((a) => a.machine_id === A.machine_id).assignment_id, active: false },
    { expected_version: env.rows('Assignments').find((a) => a.machine_id === A.machine_id).record_version }));
  assert.equal(errCode(plan(['2026-10-29', '2026-11-26'])), 'MONTH_LOCKED', 'gán đã ngừng vẫn tính (máy đã in trong tháng đã chốt)');
  // Bản in tháng 10 của TB-0007 giữ lịch lúc chốt (KH 30/10) dù đã đổi tháng 11 và ngừng gán
  assert.deepEqual(grid(env, A.machine_id, tid), before);
});
