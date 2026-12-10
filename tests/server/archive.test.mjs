// d1.29 (Checksheet – Lưu trữ năm): chuyển lượt kiểm, bất thường đã xử lý, lý do bỏ sót, xác nhận ngày, ảnh, chỉ số điện nước, nhật ký,
// thao tác đã xong của năm cũ sang tệp lưu trữ CS_LuuTru_<năm> (Drive LuuTru); app giữ năm nay + năm trước; sao lưu trước; theo bước;
// chỉ Quản trị, PIN; năm đã lưu trữ không ghi / xem trong app được nữa (YEAR_ARCHIVED).
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, makeClient, userClient, linkMe, uuid, OWNER_PIN, OWNER_CODE } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errOf = (r) => (r.errors && r.errors[0] ? r.errors[0] : { code: r.code });
const errCode = (r) => errOf(r).code;
const ownerAgain = (env) => { const c = makeClient(env); ok(c.login(OWNER_CODE, OWNER_PIN)); ok(c.pin(OWNER_PIN)); return c; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); env.g.dbReset_(); env.g.cache_().remove('sys:state'); };
const shift = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/**
 * 28/12/2026: biểu ngày (Không đạt đã xử lý 28/12, Không đạt chưa xử lý 29/12), biểu tuần (kiểm 29/12, tuần 2026-W53 kéo tới 03/01/2027),
 * đồng hồ đọc mỗi ngày 01/12/2026 – 03/01/2027; 02/01/2027 thêm lượt kiểm năm 2027; dữ liệu kỹ thuật cũ (nhật ký, thao tác) chèn thẳng.
 */
function setup() {
  const env = freshServer({ now: '2026-12-01T09:00:00+07:00' });
  ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  let owner = ownerAgain(env);
  const tid = uuid(), wid = uuid();
  const r = ok(owner.write('template.edit', { template_id: tid, name_vi: 'Máy nén khí hằng ngày', frequency: 'DAY', form_code: 'KB-01',
    items: [{ name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60 }] }));
  const key = r.data.items[0].item_key;
  const wk = ok(owner.write('template.edit', { template_id: wid, name_vi: 'Hằng tuần', frequency: 'WEEK', items: [{ name_vi: 'Vệ sinh', input_type: 'PASS_FAIL' }] })).data.items[0].item_key;
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  const asg = uuid(), asgW = uuid();
  ok(owner.write('assignment.edit', { assignment_id: asg, machine_id: mac('TB-0007').machine_id, template_id: tid, start_date: '2026-12-01' }));
  ok(owner.write('assignment.edit', { assignment_id: asgW, machine_id: mac('TB-0007').machine_id, template_id: wid, start_date: '2026-12-01' }));
  const res = (v) => [{ item_key: key, value: v, note: v > 60 ? 'nóng' : '' }];
  // Đồng hồ: chỉ số ban đầu 01/12/2026 (mốc gốc), rồi mỗi ngày +10
  const mid = uuid();
  ok(owner.write('meter.edit', { meter_id: mid, meter_code: 'DH-01', name_vi: 'Điện tổng', utility_type: 'ELECTRICITY', area_id: 'loc-a',
    opening_value: 1000, opening_at: '2026-12-01T07:00:00+07:00' }));
  const readIds = {};
  setNow(env, '2026-12-28T09:00:00+07:00');
  owner = ownerAgain(env);
  let v = 1010;
  for (let d = '2026-12-02'; d <= '2026-12-28'; d = shift(d, 1)) {
    readIds[d] = uuid();
    ok(owner.write('reading.create', { reading_id: readIds[d], meter_id: mid, measured_at: d + 'T07:00:00+07:00', cumulative_value: v }));
    v += 10;
  }
  const runOk = uuid(), runFixed = uuid();
  ok(owner.write('check.submit', { run_id: runOk, assignment_id: asg, template_revision: 1, work_date: '2026-12-27', results: res(50) }));
  ok(owner.write('check.submit', { run_id: runFixed, assignment_id: asg, template_revision: 1, work_date: '2026-12-28', results: res(70) }));
  const abn = env.rows('Abnormals').find((a) => a.run_id === runFixed && a.status === 'OPEN');
  ok(owner.write('abnormal.resolve', { abnormal_id: abn.abnormal_id, resolution_vi: 'Đã vệ sinh két' }, { expected_version: abn.record_version }));
  ok(owner.write('missed.reason', { missed_id: uuid(), assignment_id: asg, work_date: '2026-12-26', reason_vi: 'Dừng máy' }));
  ok(owner.write('day.confirm', { work_date: '2026-12-27' }));
  setNow(env, '2026-12-29T09:00:00+07:00');
  owner = ownerAgain(env);
  const runOpen = uuid(), runWeek = uuid();
  ok(owner.write('check.submit', { run_id: runOpen, assignment_id: asg, template_revision: 1, work_date: '2026-12-29', results: res(75) }));
  ok(owner.write('check.submit', { run_id: runWeek, assignment_id: asgW, template_revision: 1, work_date: '2026-12-29', results: [{ item_key: wk, value: 'PASS' }] }));
  for (let d = '2026-12-29'; d <= '2027-01-03'; d = shift(d, 1)) {
    setNow(env, d + 'T09:00:00+07:00');
    owner = ownerAgain(env);
    readIds[d] = uuid();
    ok(owner.write('reading.create', { reading_id: readIds[d], meter_id: mid, measured_at: d + 'T07:00:00+07:00', cumulative_value: v }));
    v += 10;
  }
  const run27 = uuid();
  ok(owner.write('check.submit', { run_id: run27, assignment_id: asg, template_revision: 1, work_date: '2027-01-02', results: res(50) }));
  const g = env.g;
  // Ảnh lượt kiểm đã xử lý (chuyển) và ảnh chỉ số 10/12 (chuyển); dữ liệu kỹ thuật năm 2026
  g.insertRows_('Documents', [
    { document_id: uuid(), entity_type: 'RUN', entity_id: runFixed, parent_run_id: runFixed, kind: 'PHOTO', drive_file_id: 'f_x', active: true, created_at: '2026-12-28T10:00:00+07:00' },
    { document_id: uuid(), entity_type: 'READING', entity_id: readIds['2026-12-10'], parent_run_id: '', kind: 'PHOTO_METER', drive_file_id: 'f_y', active: true, created_at: '2026-12-10T08:00:00+07:00' },
    { document_id: uuid(), entity_type: 'RUN', entity_id: run27, parent_run_id: run27, kind: 'PHOTO', drive_file_id: 'f_z', active: true, created_at: '2027-01-02T10:00:00+07:00' }
  ]);
  g.insertRows_('AuditLogs', [1, 2, 3].map((i) => ({ audit_id: uuid(), occurred_at: `2026-06-0${i}T09:00:00+07:00`, user_id: 'x', action: 'template.edit' })));
  g.insertRows_('Operations', [
    { operation_id: uuid(), received_at: '2026-05-01T09:00:00+07:00', state: 'COMMITTED', action: 'template.edit' },
    { operation_id: uuid(), received_at: '2026-05-02T09:00:00+07:00', state: 'PREPARED', action: 'template.edit' }
  ]);
  g.dbReset_();
  return { env, mid, asg, res, runOk, runFixed, runOpen, runWeek, run27, readIds };
}

const runAll = (c) => {
  let r;
  for (let i = 0; i < 40; i++) {
    r = ok(c.call('archive.step', {})).data.run;
    if (r.phase === 'DONE' || r.phase === 'FAILED') return r;
  }
  return r;
};

test('xem trước: năm 2026 chỉ lưu trữ được từ 01/01/2028 (giữ năm nay + năm trước); đếm dòng sẽ chuyển; chỉ Quản trị; cần PIN; lần lượt từ năm cũ nhất', () => {
  const { env } = setup();
  setNow(env, '2027-06-01T09:00:00+07:00');
  let c = ownerAgain(env);
  let v = ok(c.call('archive.view', {})).data;
  assert.equal(v.years.length, 1);
  assert.equal(v.years[0].year, 2026);
  assert.equal(v.years[0].allowed, false);
  assert.equal(v.years[0].allowed_from, '2028-01-01');
  assert.equal(errCode(c.write('archive.start', { year: 2026 })), 'ARCHIVE_TOO_EARLY');
  setNow(env, '2028-01-05T09:00:00+07:00');
  c = ownerAgain(env);
  v = ok(c.call('archive.view', {})).data;
  assert.equal(v.years.length, 2);
  const y = v.years[0];
  assert.equal(y.year, 2026);
  assert.equal(y.allowed, true);
  assert.equal(v.years[1].allowed, false, '2027 chưa tới lúc');
  // 4 lượt kiểm 2026: giữ lượt còn Không đạt chưa xử lý và lượt tuần 2026-W53 (kéo sang 2027)
  assert.equal(y.counts.Runs, 2);
  assert.equal(y.counts.kept.Runs, 1);
  assert.equal(y.counts.Abnormals, 1, 'bất thường đã xử lý');
  assert.equal(y.counts.MissedReasons, 1);
  assert.equal(y.counts.DayConfirms, 1);
  // 31 chỉ số năm 2026 (01/12 mốc gốc … 31/12): giữ mốc gốc + lần đọc cuối năm → chuyển 29
  assert.equal(y.counts.MeterReadings, 29);
  assert.equal(y.counts.kept.MeterReadings, 2);
  assert.equal(y.counts.Documents, 2, 'ảnh lượt kiểm đã chuyển + ảnh chỉ số đã chuyển');
  assert.ok(y.counts.Operations >= 1);
  assert.equal(y.counts.kept.Operations, 1, 'thao tác PREPARED giữ lại');
  assert.ok(y.counts.AuditLogs >= 3);
  assert.deepEqual(y.months_without_dossier.length, 12, 'chưa in hồ sơ tháng nào');
  const c3 = userClient(env, 'TBP1', 3, '583920');
  assert.equal(c3.call('archive.view', {}).code, 'FORBIDDEN');
  const noPin = makeClient(env); ok(noPin.login(OWNER_CODE, OWNER_PIN));
  assert.equal(noPin.write('archive.start', { year: 2026 }).code, 'REAUTH_REQUIRED');
  assert.equal(errCode(c.write('archive.start', { year: 2028 })), 'INVALID_VALUE');
  assert.equal(errCode(c.write('archive.start', { year: 2027 })), 'ARCHIVE_TOO_EARLY');
});

test('chạy: sao lưu trước, tệp lưu trữ có tổng kết + từng bảng, bảng chính bớt dòng cũ; giữ lượt Không đạt chưa xử lý, tuần vắt năm, mốc tính điện nước; năm đã lưu trữ không ghi / xem được', () => {
  const { env, mid, asg, res, runOk, runFixed, runOpen, runWeek, run27, readIds } = setup();
  setNow(env, '2028-01-05T09:00:00+07:00');
  const c = ownerAgain(env);
  const before = env.rows('MeterReadings').length;
  ok(c.write('archive.start', { year: 2026 }));
  assert.equal(c.call('archive.start', {}).code !== 'OK', true);
  const run = runAll(c);
  assert.equal(run.phase, 'DONE', JSON.stringify(run));
  assert.ok(run.backup_ref, 'đã sao lưu trước');
  assert.equal(env.g.readState_().map.last_backup_status, 'VERIFIED');
  assert.equal(run.moved.Runs, 2);
  assert.equal(run.moved.MeterReadings, 29);
  // Bảng chính
  const runs = env.rows('Runs').map((r) => r.run_id);
  assert.ok(!runs.includes(runOk) && !runs.includes(runFixed), 'lượt 2026 đã chuyển');
  assert.ok(runs.includes(runOpen), 'lượt còn Không đạt chưa xử lý giữ lại');
  assert.ok(runs.includes(runWeek), 'lượt tuần 2026-W53 giữ lại');
  assert.ok(runs.includes(run27));
  assert.equal(env.rows('Abnormals').filter((a) => a.run_id === runOpen && a.status === 'OPEN').length, 1);
  assert.equal(env.rows('Abnormals').filter((a) => a.run_id === runFixed).length, 0);
  assert.equal(env.rows('MissedReasons').length, 0);
  assert.equal(env.rows('DayConfirms').length, 0);
  const reads = env.rows('MeterReadings');
  assert.equal(reads.length, before - 29);
  const old = reads.filter((r) => String(r.measured_at) < '2027').map((r) => String(r.measured_at).slice(0, 10)).sort();
  assert.deepEqual(old, ['2026-12-01', '2026-12-31'], 'mốc gốc + lần đọc cuối năm');
  assert.ok(!reads.some((r) => r.reading_id === readIds['2026-12-10']));
  const docs = env.rows('Documents').map((d) => d.drive_file_id);
  assert.deepEqual(docs, ['f_z'], 'chỉ ảnh lượt kiểm 2027 còn');
  assert.equal(env.rows('Operations').filter((o) => String(o.received_at) < '2027').length, 1, 'PREPARED giữ lại');
  assert.equal(env.rows('AuditLogs').filter((x) => String(x.occurred_at) < '2027').length, 0);
  // Tệp lưu trữ trong thư mục LuuTru
  const id = run.file_url.split('/d/')[1].split('/')[0];
  const book = env.g.SpreadsheetApp.openById(id);
  const names = book.getSheets().map((s) => s.getName());
  for (const n of ['Thông tin · 信息', 'Hồ sơ tháng · 月度档案', 'Tổng kết kiểm tra · 点检汇总', 'Tổng kết điện nước · 水电汇总', 'Runs', 'Abnormals',
    'MissedReasons', 'DayConfirms', 'MeterReadings', 'Documents', 'AuditLogs', 'Operations']) assert.ok(names.includes(n), n + ' trong ' + names.join(','));
  assert.equal(book.getSheetByName('Runs').getLastRow(), 3, 'tiêu đề + 2 lượt');
  assert.equal(book.getSheetByName('MeterReadings').getLastRow(), 30);
  const sum = book.getSheetByName('Tổng kết kiểm tra · 点检汇总').getDataRange().getValues();
  const row = sum.find((r) => r[0] === 'TB-0007' && /hằng ngày/.test(String(r[4])));
  assert.equal(row[5 + 11], 3, 'tháng 12: 3 lượt (27, 28, 29/12)');
  assert.equal(row[5 + 13], 2, 'lượt có Không đạt');
  const ut = book.getSheetByName('Tổng kết điện nước · 水电汇总').getDataRange().getValues();
  const m = ut.find((r) => r[0] === 'DH-01');
  assert.equal(m[5 + 11], 310, 'tháng 12/2026: 01/12 → 01/01/2027 = 31 ngày × 10');
  const f = [...env.g.DriveApp._files.values()].find((x) => x.id === id);
  assert.equal(env.g.DriveApp._folders.get(f.parent).name, 'LuuTru');
  // Năm 2026 trong app: xem tháng, báo cáo, hồ sơ, kế hoạch – thực hiện, điện nước → YEAR_ARCHIVED (lời có năm)
  const mac = env.rows('Machines').find((x) => x.machine_code === 'TB-0007').machine_id;
  const e1 = c.call('check.month', { machine_id: mac, ym: '2026-12' });
  assert.equal(errCode(e1), 'YEAR_ARCHIVED');
  assert.match(errOf(e1).message_vi, /^Dữ liệu năm 2026 đã chuyển sang tệp lưu trữ/);
  assert.equal(errCode(c.call('report.pdf', { machine_id: mac, ym: '2026-12' })), 'YEAR_ARCHIVED');
  assert.equal(errCode(c.call('dossier.start', { ym: '2026-12' })), 'YEAR_ARCHIVED');
  assert.equal(errCode(c.call('pm.report', { year: 2026 })), 'YEAR_ARCHIVED');
  assert.equal(errCode(c.call('meter.report', { ym: '2026-12' })), 'YEAR_ARCHIVED');
  assert.equal(errCode(c.call('meter.summary', { from: '2026-12-20', to: '2027-01-10' })), 'YEAR_ARCHIVED');
  // Ghi vào năm 2026: chỉ số, lý do bỏ sót → YEAR_ARCHIVED; năm 2027 vẫn xem / ghi được
  assert.equal(errCode(c.write('reading.create', { reading_id: uuid(), meter_id: mid, measured_at: '2026-12-15T09:00:00+07:00', cumulative_value: 1145 })), 'YEAR_ARCHIVED');
  assert.equal(errCode(c.write('missed.reason', { missed_id: uuid(), assignment_id: asg, work_date: '2026-12-30', reason_vi: 'x' })), 'YEAR_ARCHIVED');
  const mo = ok(c.call('check.month', { machine_id: mac, ym: '2027-01' })).data;
  assert.ok(mo.runs.some((r) => r.run_id === run27));
  const sm = ok(c.call('meter.summary', { from: '2027-01-01', to: '2027-01-02', meter_ids: [mid] })).data;
  assert.equal(sm.rows[0].status, 'OK', JSON.stringify(sm.rows[0]));
  assert.equal(sm.rows[0].consumption, 20);
  ok(c.write('reading.create', { reading_id: uuid(), meter_id: mid, measured_at: '2028-01-05T08:00:00+07:00', cumulative_value: 99999 }));
  // Danh sách năm, không chạy lại, nhật ký; đồng bộ vẫn chạy
  const v = ok(c.call('archive.view', {})).data;
  assert.equal(v.archives[0].year, 2026);
  assert.equal(v.archive_until, '2027-01-01');
  assert.deepEqual(v.years.map((y) => y.year), [2027]);
  assert.equal(v.years[0].allowed_from, '2029-01-01');
  assert.equal(errCode(c.write('archive.start', { year: 2026 })), 'ARCHIVE_DONE');
  assert.ok(env.rows('AuditLogs').some((x) => x.action === 'archive.done'));
  ok(c.call('sync.bootstrap', {}));
  void res;
});

test('lỗi giữa chừng: chạy lại dùng tiếp tệp lưu trữ, không chép trùng dòng', () => {
  const { env } = setup();
  setNow(env, '2028-01-05T09:00:00+07:00');
  const c = ownerAgain(env);
  ok(c.write('archive.start', { year: 2026 }));
  // Chạy tới khi bắt đầu chuyển Runs, rồi làm hỏng bước xóa một lần (đã chép, chưa xóa)
  const g = env.g;
  const realDelete = g.deleteWhere_;
  let broke = false;
  g.deleteWhere_ = function (name, col, vals) {
    if (name === 'MeterReadings' && !broke) { broke = true; throw new Error('Mô phỏng lỗi Sheets'); }
    return realDelete(name, col, vals);
  };
  let r = runAll(c);
  assert.equal(r.phase, 'FAILED');
  assert.match(r.error, /Mô phỏng lỗi/);
  g.deleteWhere_ = realDelete;
  const firstUrl = r.file_url;
  ok(c.write('archive.start', { year: 2026 }));
  r = runAll(c);
  assert.equal(r.phase, 'DONE', JSON.stringify(r));
  assert.equal(r.file_url, firstUrl, 'dùng tiếp tệp cũ');
  const book = g.SpreadsheetApp.openById(r.file_url.split('/d/')[1].split('/')[0]);
  assert.equal(book.getSheetByName('MeterReadings').getLastRow(), 30, 'không chép trùng chỉ số');
  assert.equal(book.getSheetByName('Runs').getLastRow(), 3);
});
