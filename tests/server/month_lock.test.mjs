// d1.22 (Checksheet – Chốt tháng): in, ký xong thì khóa tháng — mọi ghi vào tháng đã chốt bị từ chối MONTH_LOCKED (cả bản offline
// gửi muộn); mở khóa Trưởng bộ phận + PIN + lý do, giữ lịch sử; bản in ghi "Bản chốt" / "Đã mở khóa"; khu vực phụ trách; điện nước.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, makeClient, userClient, linkMe, uuid, OWNER_PIN, OWNER_CODE } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errOf = (r) => (r.errors && r.errors[0] ? r.errors[0] : { code: r.code });
const errCode = (r) => errOf(r).code;
const ownerAgain = (env) => { const c = makeClient(env); ok(c.login(OWNER_CODE, OWNER_PIN)); ok(c.pin(OWNER_PIN)); return c; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };

function setup() {
  const env = freshServer({ now: '2026-10-25T08:00:00+07:00' });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  owner.pin(OWNER_PIN);
  const tid = uuid();
  const r = ok(owner.write('template.edit', {
    template_id: tid, name_vi: 'Máy nén khí hằng ngày', frequency: 'DAY', form_code: 'KB-01',
    items: [{ name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60 }]
  }));
  const key = r.data.items[0].item_key;
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  const asg = {};
  for (const code of ['TB-0007', 'TB-0031']) {
    asg[code] = uuid();
    ok(owner.write('assignment.edit', { assignment_id: asg[code], machine_id: mac(code).machine_id, template_id: tid }));
  }
  const res = (v) => [{ item_key: key, value: v, note: v > 60 ? 'nóng' : '' }];
  const runA = uuid();
  ok(owner.write('check.submit', { run_id: runA, assignment_id: asg['TB-0007'], template_revision: 1, work_date: '2026-10-25', results: res(72) }));
  ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg['TB-0031'], template_revision: 1, work_date: '2026-10-25', results: res(50) }));
  setNow(env, '2026-11-03T08:00:00+07:00');
  env.g.dbReset_();
  return { env, tid, mac, asg, res, runA };
}

test('month.lock: chỉ tháng đã hết, có PIN, cấp 3+; ghi vào tháng đã chốt (lượt kiểm mới/sửa, Không đạt, bỏ sót, xác nhận ngày) → MONTH_LOCKED có tháng; mở khóa có lý do, giữ lịch sử, chốt lại', () => {
  const { env, asg, res, runA } = setup();
  const owner = ownerAgain(env);
  // Chưa PIN → REAUTH; tháng chưa hết / tương lai; cấp 2 không chốt
  const noPin = makeClient(env); ok(noPin.login(OWNER_CODE, OWNER_PIN));
  assert.equal(noPin.write('month.lock', { ym: '2026-10' }).code, 'REAUTH_REQUIRED');
  assert.equal(errCode(owner.write('month.lock', { ym: '2026-11' })), 'MONTH_NOT_ENDED');
  assert.equal(errCode(owner.write('month.lock', { ym: '2026-13' })), 'INVALID_VALUE');
  const kt = userClient(env, 'KT1', 2, '583920');
  assert.equal(kt.write('month.lock', { ym: '2026-10' }).code, 'FORBIDDEN');
  // Trước khi chốt: ghi bù lý do bỏ sót tháng 10 được
  ok(owner.write('missed.reason', { missed_id: uuid(), assignment_id: asg['TB-0031'], work_date: '2026-10-26', reason_vi: 'Dừng máy' }));
  const lk = ok(owner.write('month.lock', { ym: '2026-10', dossier_code: 'BC-2611-001' })).data.locks;
  assert.equal(lk.length, 1);
  assert.equal(lk[0].area_id, '*', 'người không gán khu vực chốt cả nhà máy');
  assert.equal(lk[0].status, 'LOCKED');
  assert.equal(lk[0].dossier_code, 'BC-2611-001');
  assert.deepEqual(lk[0].summary_json, { runs: 2, open_fail: 1, fz: 1 }, 'ảnh chụp lúc chốt (d1.33) ở lại máy chủ, app chỉ thấy dấu fz');
  assert.equal(errCode(owner.write('month.lock', { ym: '2026-10' })), 'ALREADY_LOCKED');
  // Sửa lượt kiểm cũ, lượt mới (ghi bù trong 7 ngày), bản offline gửi muộn (sync.push) đều bị từ chối, lời báo có tháng
  const run = env.rows('Runs').find((r) => r.run_id === runA);
  const e1 = owner.write('check.submit', { run_id: runA, assignment_id: asg['TB-0007'], results: res(50) }, { expected_version: run.record_version });
  assert.equal(errCode(e1), 'MONTH_LOCKED');
  assert.match(errOf(e1).message_vi, /^Tháng 10\/2026 đã chốt/);
  assert.match(errOf(e1).message_zh, /2026年10月已结账/);
  assert.equal(errOf(e1).ym, '2026-10');
  assert.equal(errCode(owner.write('check.submit', { run_id: uuid(), assignment_id: asg['TB-0031'], template_revision: 1, work_date: '2026-10-31', results: res(50) })), 'MONTH_LOCKED');
  const pushed = owner.call('sync.push', { op: { action: 'check.submit', operation_id: uuid(), expected_version: 0, payload: { run_id: uuid(), assignment_id: asg['TB-0031'], template_revision: 1, work_date: '2026-10-30', results: res(50) } } });
  assert.equal(errCode(pushed), 'MONTH_LOCKED');
  // Tháng 11 vẫn ghi bình thường
  ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg['TB-0031'], template_revision: 1, work_date: '2026-11-02', results: res(50) }));
  // Không đạt tháng 10: không xử lý được; lý do bỏ sót; xác nhận / bỏ xác nhận ngày
  const abn = env.rows('Abnormals').find((a) => a.run_id === runA && a.status === 'OPEN');
  assert.equal(errCode(owner.write('abnormal.resolve', { abnormal_id: abn.abnormal_id, resolution_vi: 'Đã vệ sinh' }, { expected_version: abn.record_version })), 'MONTH_LOCKED');
  assert.equal(errCode(owner.write('missed.reason', { missed_id: uuid(), assignment_id: asg['TB-0031'], work_date: '2026-10-27', reason_vi: 'Dừng máy' })), 'MONTH_LOCKED');
  assert.equal(errCode(owner.write('day.confirm', { work_date: '2026-10-25' })), 'MONTH_LOCKED');
  ok(owner.write('day.confirm', { work_date: '2026-11-02' }));
  // Mở khóa: bắt lý do, cấp 3+, PIN; dòng chuyển UNLOCKED (giữ lịch sử), nhật ký có lý do
  assert.equal(errCode(owner.write('month.unlock', { ym: '2026-10', area_ids: ['*'] })), 'REQUIRED');
  assert.equal(errCode(owner.write('month.unlock', { ym: '2026-09', area_ids: ['*'], reason: 'x' })), 'NOT_LOCKED');
  ok(owner.write('month.unlock', { ym: '2026-10', area_ids: ['*'], reason: 'Sửa số nhiệt độ ghi nhầm' }));
  const rows = env.rows('MonthLocks');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'UNLOCKED');
  assert.equal(rows[0].unlock_reason, 'Sửa số nhiệt độ ghi nhầm');
  const au = env.rows('AuditLogs').find((a) => a.action === 'month.unlock');
  assert.equal(au.reason, 'Sửa số nhiệt độ ghi nhầm');
  assert.ok(env.rows('AuditLogs').some((a) => a.action === 'month.lock' && a.entity_id === '2026-10'));
  // Sau mở khóa: sửa được, rồi chốt lại (dòng mới)
  ok(owner.write('abnormal.resolve', { abnormal_id: abn.abnormal_id, resolution_vi: 'Đã vệ sinh' }, { expected_version: abn.record_version }));
  ok(owner.write('month.lock', { ym: '2026-10' }));
  assert.deepEqual(env.rows('MonthLocks').map((l) => l.status).sort(), ['LOCKED', 'UNLOCKED']);
  // Đồng bộ: app nhận dòng chốt (cả dòng đã mở khóa)
  const boot = ok(owner.call('sync.bootstrap', {})).data;
  assert.equal(boot.records.MONTH_LOCK.length, 2);
});

test('month.lock: khu vực phụ trách — Trưởng BP khu vực A chỉ chốt/mở khu vực mình, không mở được bản chốt cả nhà máy; chốt khu vực cha khóa cả khu vực con', () => {
  const { env, asg, res } = setup();
  const c3a = userClient(env, 'TBP-A', 3, '583921', 'loc-a');
  ok(c3a.pin('583921'));
  assert.equal(c3a.write('month.lock', { ym: '2026-10', area_ids: ['loc-b'] }).code, 'FORBIDDEN');
  assert.equal(c3a.write('month.lock', { ym: '2026-10', area_ids: ['*'] }).code, 'FORBIDDEN');
  const lk = ok(c3a.write('month.lock', { ym: '2026-10' })).data.locks;
  assert.deepEqual(lk.map((l) => l.area_id), ['loc-a']);
  assert.deepEqual(lk[0].summary_json, { runs: 1, open_fail: 1, fz: 1 });
  const owner = ownerAgain(env);
  // Máy khu vực A khóa, khu vực B vẫn ghi được
  assert.equal(errCode(owner.write('check.submit', { run_id: uuid(), assignment_id: asg['TB-0007'], template_revision: 1, work_date: '2026-10-31', results: res(50) })), 'MONTH_LOCKED');
  ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg['TB-0031'], template_revision: 1, work_date: '2026-10-31', results: res(50) }));
  // Xác nhận cả ngày khi có khu vực đã chốt (d1.49): chỉ xác nhận khu vực còn mở (B); đòi đúng '*' thì vẫn chặn
  assert.equal(errCode(owner.write('day.confirm', { work_date: '2026-10-31', area_ids: ['*'] })), 'MONTH_LOCKED');
  assert.deepEqual(ok(owner.write('day.confirm', { work_date: '2026-10-31' })).data.confirms.map((c) => c.area_id), ['loc-b']);
  // Owner chốt cả nhà máy; Trưởng BP A không mở được '*'
  ok(owner.write('month.lock', { ym: '2026-10' }));
  assert.equal(errCode(owner.write('month.lock', { ym: '2026-10', area_ids: ['loc-b'] })), 'ALREADY_LOCKED');
  assert.equal(c3a.write('month.unlock', { ym: '2026-10', area_ids: ['*'], reason: 'x' }).code, 'FORBIDDEN');
  // Khu vực cha / con: chốt cha khóa máy ở khu vực con
  const g = env.g;
  assert.equal(g.areaChain_('c', { c: { parent_area_id: 'p' }, p: { parent_area_id: '' } }).join(','), 'c,p');
  const locks = [{ ym: '2026-10', area_id: 'p', status: 'LOCKED' }];
  assert.ok(g.lockCovering_(locks, 'c', { c: { parent_area_id: 'p' }, p: {} }));
  assert.equal(g.lockCovering_(locks, 'x', { x: {} }), null);
});

test('month.lock điện nước: chỉ số / sửa / dời / hủy / sự kiện / Excel thuộc hoặc trước tháng đã chốt → MONTH_LOCKED; tháng sau vẫn ghi', () => {
  const { env } = setup();
  const owner = ownerAgain(env);
  const m = uuid();
  ok(owner.write('meter.edit', { meter_id: m, meter_code: 'E-01', name_vi: 'Điện tổng', utility_type: 'ELECTRICITY', area_id: 'loc-a' }));
  const rd = (at, v) => owner.write('reading.create', { reading_id: uuid(), meter_id: m, measured_at: at, cumulative_value: v });
  ok(rd('2026-10-30T07:00:00+07:00', 1000));
  const r31 = uuid();
  ok(owner.write('reading.create', { reading_id: r31, meter_id: m, measured_at: '2026-10-31T07:00:00+07:00', cumulative_value: 1100 }));
  ok(rd('2026-11-01T07:00:00+07:00', 1200));
  ok(owner.write('month.lock', { ym: '2026-10' }));
  assert.equal(errCode(rd('2026-10-31T19:00:00+07:00', 1150)), 'MONTH_LOCKED');
  ok(rd('2026-11-02T07:00:00+07:00', 1300));
  const row = env.rows('MeterReadings').find((x) => x.reading_id === r31);
  assert.equal(errCode(owner.write('reading.edit', { reading_id: r31, cumulative_value: 1101, reason: 'nhầm' }, { expected_version: row.record_version })), 'MONTH_LOCKED');
  // Dời chỉ số tháng 11 về tháng 10 → lỗi dòng
  const r1 = env.rows('MeterReadings').find((x) => x.measured_at.startsWith('2026-11-02'));
  const b = owner.write('reading.bulk', { meter_id: m, reading_ids: [r1.reading_id], op: 'SHIFT', days: -3, reason: 'dời' });
  assert.equal(errCode(b), 'MONTH_LOCKED');
  assert.equal(errOf(b).row, 0);
  assert.equal(errCode(owner.write('reading.bulk', { meter_id: m, reading_ids: [r31], op: 'VOID', reason: 'hủy' })), 'MONTH_LOCKED');
  // Sự kiện đồng hồ lúc tháng 10
  assert.equal(errCode(owner.write('meter.event.create', { event_id: uuid(), meter_id: m, event_type: 'RESET', event_at: '2026-10-31T12:00:00+07:00', closing_value: 1100, opening_value: 0 })), 'MONTH_LOCKED');
  // Excel: chỉ số tháng 10 → lỗi dòng, tháng 11 được
  const chk = ok(owner.call('meter.importCheck', { file_name: 't.xlsx', meters: [], readings: [
    { row: 3, meter_code: 'E-01', measured_at: '2026-10-29T07:00:00+07:00', cumulative_value: 900 },
    { row: 4, meter_code: 'E-01', measured_at: '2026-11-03T07:00:00+07:00', cumulative_value: 1400 }
  ] })).data;
  assert.deepEqual(chk.errors.map((e) => [e.code, e.row]), [['MONTH_LOCKED', 3]]);
  // Đồng hồ mới với chỉ số ban đầu trong tháng đã chốt
  assert.equal(errCode(owner.write('meter.edit', { meter_id: uuid(), name_vi: 'Nước', utility_type: 'WATER', area_id: 'loc-a', opening_value: 5, opening_at: '2026-10-15T07:00:00+07:00' })), 'MONTH_LOCKED');
  // Khu vực khác (B) không bị khóa khi chỉ chốt khu vực A
  ok(owner.write('month.unlock', { ym: '2026-10', area_ids: ['*'], reason: 'thử khu vực' }));
  ok(owner.write('month.lock', { ym: '2026-10', area_ids: ['loc-b'] }));
  ok(rd('2026-10-31T19:00:00+07:00', 1150));
});

test('month.lock: bản in ghi "Bản chốt" (phiếu một máy, hồ sơ tháng: trang mục lục + từng phiếu), đã mở khóa ghi "Đã mở khóa"; hồ sơ đã in đánh dấu bản chốt', () => {
  const { env, mac } = setup();
  const owner = ownerAgain(env);
  const pdfOf = (r) => Buffer.from(r.content_b64, 'base64').toString('utf8');
  let pdf = pdfOf(ok(owner.call('report.pdf', { machine_id: mac('TB-0007').machine_id, ym: '2026-10' })).data);
  assert.doesNotMatch(pdf, /Bản chốt/);
  ok(owner.write('month.lock', { ym: '2026-10' }));
  pdf = pdfOf(ok(owner.call('report.pdf', { machine_id: mac('TB-0007').machine_id, ym: '2026-10' })).data);
  assert.match(pdf, /Bản chốt 03\/11\/2026 · 结账版 03\/11\/2026/);
  // Hồ sơ tháng
  const print = () => {
    const s = ok(owner.call('dossier.start', { ym: '2026-10' })).data;
    let next = 0;
    while (next < s.total) next = ok(owner.call('dossier.step', { job_id: s.job_id, next })).data.next;
    return ok(owner.call('dossier.finish', { job_id: s.job_id })).data;
  };
  let fin = print();
  pdf = pdfOf(fin);
  assert.equal(fin.locked, true);
  assert.match(pdf, /Bản chốt — chốt ngày 03\/11\/2026 \(/);
  assert.equal((pdf.match(/Bản chốt 03\/11\/2026/g) || []).length, 2, 'ô phải của từng phiếu');
  assert.equal(ok(owner.call('dossier.list', {})).data.items[0].locked, true);
  // Mở khóa → in lại ghi "Đã mở khóa"; chốt lại → "chốt lại …; đã mở khóa 1 lần"
  setNow(env, '2026-11-05T08:00:00+07:00');
  const o2 = ownerAgain(env);
  ok(o2.write('month.unlock', { ym: '2026-10', area_ids: ['*'], reason: 'Sửa' }));
  fin = (() => { const s = ok(o2.call('dossier.start', { ym: '2026-10' })).data; let n = 0; while (n < s.total) n = ok(o2.call('dossier.step', { job_id: s.job_id, next: n })).data.next; return ok(o2.call('dossier.finish', { job_id: s.job_id })).data; })();
  assert.equal(fin.locked, false);
  assert.match(pdfOf(fin), /Đã mở khóa ngày 05\/11\/2026 .* — số liệu có thể khác bản đã ký \(chốt ngày 03\/11\/2026\)/);
  ok(o2.write('month.lock', { ym: '2026-10' }));
  pdf = pdfOf(ok(o2.call('report.pdf', { machine_id: mac('TB-0031').machine_id, ym: '2026-10' })).data);
  assert.match(pdf, /Bản chốt 05\/11\/2026/);
  const line = env.g.lockLine_(env.g.lockHistory_('2026-10', 'loc-a'), env.g.userDirectory_());
  assert.match(line.full, /^Bản chốt — chốt lại ngày 05\/11\/2026 \(.+\); đã mở khóa 1 lần, gần nhất ngày 05\/11\/2026/);
});

test('month.lock: máy chủ chưa chạy migrateSchema 1.4.0 — chốt báo MIGRATE_REQUIRED, ghi khác chạy bình thường, đồng bộ bỏ qua', () => {
  const { env, asg, res } = setup();
  const owner = ownerAgain(env);
  // Giả lập máy chủ cũ: schema 1.3.0
  env.g.stateWrite_(env.g.readState_(), { schema_version: ['STRING', '1.3.0'] }, 'SYSTEM');
  env.g.clearSysCaches_();
  assert.equal(errCode(owner.write('month.lock', { ym: '2026-10' })), 'MIGRATE_REQUIRED');
  ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg['TB-0031'], template_revision: 1, work_date: '2026-10-31', results: res(50) }));
  const boot = ok(owner.call('sync.bootstrap', {})).data;
  assert.equal(boot.records.MONTH_LOCK, undefined);
});
