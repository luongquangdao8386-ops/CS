// Điện nước Phiên 3 (d1.9): sự kiện đồng hồ (thay / đặt lại / đổi hệ số, duyệt có PIN, giai đoạn mới), sửa nhiều chỉ số (dời ngày / hủy),
// nhập Excel đồng hồ + chỉ số (xem trước, ghi một lượt, nhập lại = không đổi), migrateSchema 1.2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, linkMe, uuid, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-10-20T10:00:00+07:00';
const T = (s) => s + ':00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);

function setup(now = NOW) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const kt = userClient(env, 'KT-A', 2, '583920', 'loc-a');
  const c3 = userClient(env, 'TBP-A', 3, '583921', 'loc-a');
  const c3b = userClient(env, 'TBP-B', 3, '583922', 'loc-b');
  owner.pin(OWNER_PIN); c3.pin('583921'); c3b.pin('583922');
  return { env, owner, kt, c3, c3b };
}
function addMeter(c, extra = {}) {
  const id = uuid();
  const r = c.write('meter.edit', { meter_id: id, name_vi: 'Điện xưởng A', utility_type: 'ELECTRICITY', area_id: 'loc-a', ...extra });
  return { id, r };
}
function read(c, meterId, at, value) {
  const id = uuid();
  return { id, r: c.write('reading.create', { reading_id: id, meter_id: meterId, measured_at: T(at), cumulative_value: value }) };
}
function event(c, meterId, extra) {
  const id = uuid();
  return { id, r: c.write('meter.event.create', { event_id: id, meter_id: meterId, ...extra }) };
}
const evRow = (env, id) => env.rows('MeterEvents').find((x) => x.event_id === id);
const segsOf = (env, m) => env.rows('MeterSegments').filter((s) => s.meter_id === m).sort((a, b) => a.seq_no - b.seq_no);
const readsOf = (env, m) => env.rows('MeterReadings').filter((r) => r.meter_id === m).sort((a, b) => Date.parse(a.measured_at) - Date.parse(b.measured_at));
const reading = (env, id) => env.rows('MeterReadings').find((x) => x.reading_id === id);
const dayUse = (c, m, d) => ok(c.call('meter.summary', { from: d, to: d })).data.rows.find((x) => x.meter_id === m);

test('thay đồng hồ: người đọc lập, chờ duyệt; không tự duyệt (Quản trị tự duyệt phải ghi lý do); trưởng bộ phận khác khu vực không duyệt; duyệt có PIN → giai đoạn mới, số chốt/mở, chỉ số sau lúc thay chuyển sang giai đoạn mới; tiêu thụ cộng hai giai đoạn', () => {
  const { env, owner, kt, c3, c3b } = setup();
  const m = addMeter(owner, { multiplier: 1, serial: 'OLD-1' }).id;
  read(kt, m, '2026-10-10T07:00', 1000);
  read(kt, m, '2026-10-10T12:00', 1030);
  const after = read(kt, m, '2026-10-11T07:00', 25); // đồng hồ mới đã lắp, người đọc ghi trước khi sự kiện được duyệt → tạm "cần xem lại"
  assert.equal(reading(env, after.id).status, 'NEEDS_REVIEW');
  const same = read(kt, m, '2026-10-10T15:00', 1050);
  // Kiểm dữ liệu
  assert.equal(errCode(event(kt, m, { event_type: 'REPLACE', event_at: T('2026-10-10T15:00'), closing_value: 1020, opening_value: 0 }).r), 'EVENT_CLOSING_TOO_LOW');
  assert.equal(errCode(event(kt, m, { event_type: 'REPLACE', event_at: T('2026-10-01T15:00'), closing_value: 1100, opening_value: 0 }).r), 'EVENT_TIME_INVALID');
  assert.equal(errCode(event(kt, m, { event_type: 'REPLACE', event_at: T('2026-10-10T15:00'), closing_value: 1050 }).r), 'REQUIRED');
  assert.equal(errCode(event(kt, m, { event_type: 'MOVE', event_at: T('2026-10-10T15:00'), closing_value: 1050 }).r), 'INVALID_VALUE');
  assert.equal(errCode(event(c3b, m, { event_type: 'REPLACE', event_at: T('2026-10-10T15:00'), closing_value: 1050, opening_value: 0 }).r), 'AREA_FORBIDDEN');
  const e = event(kt, m, { event_type: 'REPLACE', event_at: T('2026-10-10T15:00'), closing_value: 1050, opening_value: 0, new_serial: 'NEW-2', new_multiplier: 2, note_vi: 'Đồng hồ cũ hỏng' });
  ok(e.r);
  assert.deepEqual([e.r.data.status, evRow(env, e.id).old_serial, evRow(env, e.id).new_serial, evRow(env, e.id).old_multiplier, evRow(env, e.id).new_multiplier], ['PENDING_APPROVAL', 'OLD-1', 'NEW-2', 1, 2]);
  assert.ok(evRow(env, e.id).note_zh, 'máy chủ dịch ghi chú');
  assert.equal(errCode(event(kt, m, { event_type: 'RESET', event_at: T('2026-10-11T08:00'), closing_value: 30, opening_value: 0 }).r), 'EVENT_PENDING');
  // Duyệt: người đọc không có quyền; cần PIN; khác khu vực; từ chối phải có lý do
  assert.equal(kt.write('meter.event.approve', { event_id: e.id, decision: 'APPROVE' }, { expected_version: 1 }).code, 'FORBIDDEN');
  const noPin = userClient(env, 'TBP-A2', 3, '583923', 'loc-a');
  assert.equal(noPin.write('meter.event.approve', { event_id: e.id, decision: 'APPROVE' }, { expected_version: 1 }).code, 'REAUTH_REQUIRED');
  assert.equal(errCode(c3b.write('meter.event.approve', { event_id: e.id, decision: 'APPROVE' }, { expected_version: 1 })), 'AREA_FORBIDDEN');
  assert.equal(errCode(c3.write('meter.event.approve', { event_id: e.id, decision: 'REJECT' }, { expected_version: 1 })), 'REQUIRED');
  const ap = ok(c3.write('meter.event.approve', { event_id: e.id, decision: 'APPROVE' }, { expected_version: 1 }));
  assert.equal(ap.data.status, 'APPROVED');
  const ev = evRow(env, e.id);
  const segs = segsOf(env, m);
  assert.equal(segs.length, 2);
  assert.deepEqual([segs[0].status, segs[0].end_at, segs[0].closing_value], ['CLOSED', T('2026-10-10T15:00'), 1050]);
  assert.deepEqual([segs[1].seq_no, segs[1].status, segs[1].opening_value, segs[1].multiplier, segs[1].serial, segs[1].event_id], [2, 'ACTIVE', 0, 2, 'NEW-2', e.id]);
  assert.equal(ev.new_segment_id, segs[1].segment_id);
  const mm = env.rows('Meters').find((x) => x.meter_id === m);
  assert.deepEqual([mm.current_segment_id, mm.serial, mm.multiplier], [segs[1].segment_id, 'NEW-2', 2]);
  const bound = readsOf(env, m).filter((r) => r.event_id === e.id).map((r) => [r.reading_kind, r.cumulative_value, r.meter_segment_id === segs[0].segment_id ? 1 : 2]);
  assert.deepEqual(bound, [['SEGMENT_CLOSING', 1050, 1], ['SEGMENT_OPENING', 0, 2]]);
  assert.deepEqual([reading(env, after.id).meter_segment_id, reading(env, after.id).status, reading(env, after.id).multiplier_at_reading], [segs[1].segment_id, 'VALID', 2], 'chỉ số sau lúc thay: sang giai đoạn mới, hợp lệ lại');
  assert.deepEqual([reading(env, same.id).status, reading(env, same.id).void_reason.startsWith('Trùng lúc sự kiện')], ['VOID', true], 'trùng đúng lúc sự kiện: số chốt thay thế');
  // Ngày 10/10: (1050 − 1000) × 1 + (25 − 0) × 2 = 100
  const u = dayUse(owner, m, '2026-10-10');
  assert.deepEqual([u.status, u.consumption, u.multiplier], ['OK', 100, 2], 'hệ số: đang dùng');
  // Ghi tiếp trên đồng hồ mới; trang đồng hồ có sự kiện; nhật ký
  const nx = read(kt, m, '2026-10-12T07:00', 40);
  assert.equal(nx.r.data.consumption, 30, '(40 − 25) × 2');
  const view = ok(kt.call('meter.view', { meter_id: m })).data;
  assert.deepEqual(view.events.map((x) => [x.event_type, x.status, x.approved_by_name]), [['REPLACE', 'APPROVED', 'TBP-A']]);
  assert.equal(view.segments.length, 2);
  const au = env.rows('AuditLogs').filter((x) => x.action === 'meter.event.approve');
  assert.equal(au.length, 1);
  // Duyệt lại sự kiện đã duyệt → STATUS_INVALID
  assert.equal(errCode(c3.write('meter.event.approve', { event_id: e.id, decision: 'APPROVE' }, { expected_version: ev.record_version })), 'STATUS_INVALID');

  // Người lập là trưởng bộ phận: không tự duyệt; Quản trị tự duyệt phải ghi lý do
  const e2 = event(c3, m, { event_type: 'RESET', event_at: T('2026-10-12T08:00'), closing_value: 41, opening_value: 0 });
  ok(e2.r);
  assert.equal(errCode(c3.write('meter.event.approve', { event_id: e2.id, decision: 'APPROVE' }, { expected_version: 1 })), 'EVENT_SELF');
  ok(owner.write('meter.event.approve', { event_id: e2.id, decision: 'REJECT', reason: 'Không có đặt lại' }, { expected_version: 1 }));
  assert.deepEqual([evRow(env, e2.id).status, evRow(env, e2.id).reject_reason], ['REJECTED', 'Không có đặt lại']);
  assert.equal(segsOf(env, m).length, 2, 'từ chối: không mở giai đoạn');
  const e3 = event(owner, m, { event_type: 'RESET', event_at: T('2026-10-12T08:00'), closing_value: 41, opening_value: 0 });
  ok(e3.r);
  assert.equal(errCode(owner.write('meter.event.approve', { event_id: e3.id, decision: 'APPROVE' }, { expected_version: 1 })), 'REQUIRED');
  ok(owner.write('meter.event.approve', { event_id: e3.id, decision: 'APPROVE', reason: 'Một mình trực ca' }, { expected_version: 1 }));
  const au2 = env.rows('AuditLogs').filter((x) => x.action === 'meter.event.approve' && x.auth_basis === 'SELF_APPROVAL_ADMIN');
  assert.equal(au2.length, 1);
  assert.equal(au2[0].reason, 'Một mình trực ca');
  const s3 = segsOf(env, m);
  assert.deepEqual([s3.length, s3[2].opening_value, s3[2].multiplier, s3[2].serial], [3, 0, 2, 'NEW-2'], 'đặt lại: giữ hệ số, serial');
});

test('đổi hệ số: bắt buộc hệ số mới khác hệ số đang dùng; số mở = số chốt; tiêu thụ trước/sau tính theo hệ số từng giai đoạn; meter.edit vẫn chặn đổi hệ số khi đã có chỉ số', () => {
  const { env, owner, kt, c3 } = setup();
  const m = addMeter(owner, { multiplier: 40 }).id;
  read(kt, m, '2026-10-10T07:00', 100);
  read(kt, m, '2026-10-10T13:00', 110);
  assert.equal(errCode(owner.write('meter.edit', { meter_id: m, multiplier: 80 }, { expected_version: 1 })), 'MULTIPLIER_NEEDS_EVENT');
  assert.equal(errCode(event(kt, m, { event_type: 'MULTIPLIER_CHANGE', event_at: T('2026-10-10T13:00'), closing_value: 110 }).r), 'REQUIRED');
  assert.equal(errCode(event(kt, m, { event_type: 'MULTIPLIER_CHANGE', event_at: T('2026-10-10T13:00'), closing_value: 110, new_multiplier: 40 }).r), 'MULTIPLIER_SAME');
  const e = event(kt, m, { event_type: 'MULTIPLIER_CHANGE', event_at: T('2026-10-10T13:00'), closing_value: 110, new_multiplier: 80, opening_value: 999 });
  ok(e.r);
  assert.equal(evRow(env, e.id).opening_value, 110, 'đổi hệ số: số mở = số chốt');
  ok(c3.write('meter.event.approve', { event_id: e.id, decision: 'APPROVE' }, { expected_version: 1 }));
  read(kt, m, '2026-10-11T07:00', 115);
  // (110 − 100) × 40 + (115 − 110) × 80 = 800
  assert.equal(dayUse(owner, m, '2026-10-10').consumption, 800);
  assert.equal(env.rows('Meters').find((x) => x.meter_id === m).multiplier, 80);
});

test('sửa nhiều chỉ số: dời ngày (+1, đặt giờ) có PIN, xem lỗi theo dòng, không ghi gì khi có lỗi; trùng ngày, đảo thứ tự, số do sự kiện bị chặn; hủy nhiều; người đọc không có quyền; mốc gốc dời theo giai đoạn', () => {
  const { env, owner, kt, c3, c3b } = setup();
  const m = addMeter(owner).id;
  // Chép sổ giấy lệch một ngày: số đọc sáng ngày X+1 bị ghi ngày X
  const r1 = read(kt, m, '2026-10-01T07:30', 100).id;
  const r2 = read(kt, m, '2026-10-02T07:30', 110).id;
  const r3 = read(kt, m, '2026-10-03T07:30', 125).id;
  const r4 = read(kt, m, '2026-10-05T07:30', 140).id;
  const bulk = (c, p, v = {}) => c.write('reading.bulk', { meter_id: m, reason: 'Chép sổ lệch ngày', ...p }, v);
  assert.equal(bulk(kt, { reading_ids: [r1], op: 'SHIFT', days: 1 }).code, 'FORBIDDEN');
  const noPin = userClient(env, 'TBP-A3', 3, '583924', 'loc-a');
  assert.equal(bulk(noPin, { reading_ids: [r1], op: 'SHIFT', days: 1 }).code, 'REAUTH_REQUIRED');
  assert.equal(errCode(bulk(c3b, { reading_ids: [r1], op: 'SHIFT', days: 1 })), 'AREA_FORBIDDEN');
  assert.equal(errCode(bulk(c3, { reading_ids: [r1], op: 'SHIFT', days: 0 })), 'INVALID_VALUE');
  assert.equal(errCode(bulk(c3, { reading_ids: [r1], op: 'SHIFT', days: 1, reason: '' })), 'REQUIRED');
  // Dời riêng 01/10 sang 02/10 → trùng lúc / trùng ngày với số 02/10 (chưa chọn số đó)
  assert.deepEqual(bulk(c3, { reading_ids: [r1], op: 'SHIFT', days: 1 }).errors.map((x) => [x.field, x.code, x.row]), [['reading_ids', 'READING_DUPLICATE', 0]]);
  const bad = bulk(c3, { reading_ids: [r1], op: 'SHIFT', days: 1, time: '07:00' });
  assert.deepEqual(bad.errors.map((x) => [x.field, x.code, x.row]), [['reading_ids', 'READING_SAME_DAY', 0]]);
  assert.equal(reading(env, r1).measured_at, T('2026-10-01T07:30'), 'lỗi: không ghi gì');
  // Dời ba số đầu +1 ngày, đặt giờ 07:00
  const res = ok(bulk(c3, { reading_ids: [r1, r2, r3], op: 'SHIFT', days: 1, time: '07:00', versions: { [r1]: 1 } }));
  assert.equal(res.data.count, 3);
  assert.deepEqual([r1, r2, r3].map((id) => reading(env, id).measured_at), [T('2026-10-02T07:00'), T('2026-10-03T07:00'), T('2026-10-04T07:00')]);
  assert.equal(reading(env, r1).edit_reason, 'Chép sổ lệch ngày');
  assert.equal(segsOf(env, m)[0].start_at, T('2026-10-02T07:00'), 'mốc gốc dời: giai đoạn đầu bắt đầu theo');
  assert.equal(env.rows('AuditLogs').filter((x) => x.action === 'reading.bulk').length, 1, 'một dòng nhật ký');
  // Phiên bản cũ → xung đột
  assert.equal(bulk(c3, { reading_ids: [r1], op: 'SHIFT', days: -1, versions: { [r1]: 1 } }).code, 'VERSION_CONFLICT');
  // Đảo thứ tự: dời 05/10 (140) về 03/10 trước số 125 của 04/10
  assert.deepEqual(bulk(c3, { reading_ids: [r4], op: 'SHIFT', days: -2 }).errors.map((x) => x.code), ['READING_SAME_DAY']);
  const rr = read(kt, m, '2026-10-06T07:00', 150).id;
  const r5 = read(kt, m, '2026-10-07T07:00', 170).id;
  assert.deepEqual(bulk(c3, { reading_ids: [rr], op: 'SHIFT', days: 2 }).errors.map((x) => x.code), ['READING_ORDER'], '150 dời ra sau 170 → cần xem lại: chặn');
  assert.equal(reading(env, rr).measured_at, T('2026-10-06T07:00'));
  // Hủy nhiều; chỉ số đã hủy không chọn lại được
  ok(bulk(c3, { reading_ids: [r4, rr, r5], op: 'VOID', reason: 'Nhập thử' }));
  assert.deepEqual([reading(env, r4).status, reading(env, rr).status, reading(env, rr).void_reason], ['VOID', 'VOID', 'Nhập thử']);
  assert.equal(errCode(bulk(c3, { reading_ids: [r4], op: 'VOID' })), 'READING_VOID');
  // Mốc gốc không hủy được; số do sự kiện không dời được
  assert.equal(errCode(bulk(c3, { reading_ids: [r1], op: 'VOID' })), 'SEGMENT_BOUND_FIXED');
  const e = event(kt, m, { event_type: 'RESET', event_at: T('2026-10-10T08:00'), closing_value: 130, opening_value: 0 });
  ok(c3.write('meter.event.approve', { event_id: e.id, decision: 'APPROVE' }, { expected_version: 1 }));
  const closing = readsOf(env, m).find((r) => r.reading_kind === 'SEGMENT_CLOSING').reading_id;
  assert.equal(errCode(bulk(c3, { reading_ids: [closing], op: 'SHIFT', days: 1 })), 'SEGMENT_BOUND_FIXED');
});

/** Một dòng chỉ số trong tệp (đồng hồ theo mã) */
const rd = (row, code, at, v, note) => ({ row, meter_code: code, measured_at: at ? T(at) : '', cumulative_value: v, ...(note ? { note_vi: note } : {}) });

test('nhập Excel: xem trước (thêm đồng hồ, mã tự cấp, đồng hồ tổng theo mã trong tệp, chỉ số đảo thứ tự, mốc gốc, cần xem lại, lỗi theo dòng); còn lỗi thì không ghi; ghi một lượt có PIN; nhập lại nguyên tệp = không đổi', () => {
  const { env, owner, kt, c3, c3b } = setup();
  const file = {
    file_name: 'so-dien-thang-9.xlsx',
    meters: [
      { row: 3, meter_id: '', meter_code: 'DT-01', name_vi: 'Điện tổng', name_zh: '', utility_type: 'ELECTRICITY', area_code: 'KV-A', parent_meter_code: '', read_freq: 'DAY', multiplier: 40, serial: 'S1' },
      { row: 4, meter_id: '', meter_code: 'DN-01', name_vi: 'Điện nhánh 1', utility_type: 'ELECTRICITY', area_code: 'kv-a', parent_meter_code: 'DT-01', read_freq: '', multiplier: '' },
      { row: 5, meter_id: '', meter_code: '', name_vi: 'Nước sinh hoạt', utility_type: 'WATER', area_code: 'KV-A', opening_value: 50, opening_at: T('2026-09-01T08:00') }
    ],
    readings: [
      rd(3, 'DT-01', '2026-09-03T07:00', 1300), // tệp đảo thứ tự: máy chủ ghi theo lúc đọc
      rd(4, 'DT-01', '2026-09-01T07:00', 1000, 'Sổ giấy'),
      rd(5, 'DT-01', '2026-09-02T07:00', 1150),
      rd(6, 'dn-01', '2026-09-01T07:00', 300),
      rd(7, 'DN-01', '2026-09-02T07:00', 290), // nhỏ hơn số trước → cần xem lại (không chặn)
      rd(8, 'DN-01', '2026-09-02T07:00', 290) // trùng dòng cùng số → bỏ qua
    ]
  };
  assert.equal(kt.call('meter.importCheck', file).code, 'FORBIDDEN');
  const pv = ok(c3.call('meter.importCheck', file)).data;
  assert.deepEqual(pv.counts, { meters_add: 3, meters_update: 0, meters_same: 0, readings_add: 5, readings_same: 1, readings_review: 1, baseline_moved: 0, flipped: 0, errors: 0 });
  assert.deepEqual(pv.meters.map((x) => [x.row, x.action, x.meter_code]), [[3, 'ADD', 'DT-01'], [4, 'ADD', 'DN-01'], [5, 'ADD', '']]);
  assert.deepEqual(pv.readings.map((x) => [x.row, x.action, x.status, x.kind]), [[3, 'ADD', 'VALID', 'REGULAR'], [4, 'ADD', 'VALID', 'SEGMENT_OPENING'], [5, 'ADD', 'VALID', 'REGULAR'],
    [6, 'ADD', 'VALID', 'SEGMENT_OPENING'], [7, 'ADD', 'NEEDS_REVIEW', 'REGULAR'], [8, 'SAME', '', '']]);
  assert.equal(env.rows('Meters').length, 0, 'xem trước không ghi');
  // Lỗi theo dòng: khu vực lạ, thiếu giờ, mã đồng hồ lạ, đồng hồ tổng lạ
  const bad = JSON.parse(JSON.stringify(file));
  bad.meters[1].area_code = 'KV-Z';
  bad.meters[2].parent_meter_code = 'XX-9';
  bad.readings.push({ row: 9, meter_code: 'DT-01', measured_at: '2026-09-04', cumulative_value: 1400 }, rd(10, 'ZZ-1', '2026-09-04T07:00', 1), rd(11, 'DT-01', '2026-11-04T07:00', 1));
  const pb = ok(c3.call('meter.importCheck', bad)).data;
  assert.deepEqual(pb.errors.map((x) => [x.sheet, x.row, x.field, x.code]), [
    ['meters', 4, 'area_code', 'NOT_FOUND'], ['meters', 5, 'parent_meter_code', 'NOT_FOUND'],
    ['readings', 6, 'meter_code', 'IMPORT_METER_ROW_ERROR'], ['readings', 7, 'meter_code', 'IMPORT_METER_ROW_ERROR'], ['readings', 8, 'meter_code', 'IMPORT_METER_ROW_ERROR'],
    ['readings', 9, 'measured_at', 'TIME_MISSING'], ['readings', 10, 'meter_code', 'NOT_FOUND'], ['readings', 11, 'measured_at', 'READING_FUTURE']]);
  assert.equal(pb.counts.errors, 8);
  assert.equal(c3.write('meter.import', bad).code, 'VALIDATION_ERROR');
  assert.equal(env.rows('Meters').length, 0, 'còn lỗi: không ghi gì');
  // Trưởng bộ phận khu vực B không nhập đồng hồ khu vực A
  assert.ok(ok(c3b.call('meter.importCheck', file)).data.errors.some((x) => x.code === 'AREA_FORBIDDEN'));
  // Ghi (PIN)
  const noPin = userClient(env, 'TBP-A4', 3, '583925', 'loc-a');
  assert.equal(noPin.write('meter.import', file).code, 'REAUTH_REQUIRED');
  const res = ok(c3.write('meter.import', file));
  assert.deepEqual([res.data.counts.meters_add, res.data.counts.readings_add], [3, 5]);
  const ms = env.rows('Meters');
  const byCode = Object.fromEntries(ms.map((x) => [x.meter_code, x]));
  assert.deepEqual(Object.keys(byCode).sort(), ['DH-0001', 'DN-01', 'DT-01']);
  assert.equal(byCode['DN-01'].parent_meter_id, byCode['DT-01'].meter_id);
  assert.deepEqual([byCode['DT-01'].multiplier, byCode['DT-01'].unit, byCode['DT-01'].read_freq, byCode['DT-01'].serial, byCode['DH-0001'].unit], [40, 'kWh', 'DAY', 'S1', 'm³']);
  assert.ok(byCode['DT-01'].name_zh, 'tên được dịch');
  assert.match(byCode['DH-0001'].qr_key, /^[0-9A-HJKMNP-TV-Z]{20}$/);
  assert.notEqual(byCode['DH-0001'].qr_key, byCode['DT-01'].qr_key);
  const dt = readsOf(env, byCode['DT-01'].meter_id);
  assert.deepEqual(dt.map((r) => [r.measured_at.slice(0, 10), r.cumulative_value, r.reading_kind]), [['2026-09-01', 1000, 'SEGMENT_OPENING'], ['2026-09-02', 1150, 'REGULAR'], ['2026-09-03', 1300, 'REGULAR']]);
  assert.equal(dt[0].note_vi, 'Sổ giấy');
  assert.equal(dt[0].reading_user_id, env.rows('Users').find((u) => u.employee_code === 'TBP-A').user_id, 'người nhập là người đọc');
  assert.equal(segsOf(env, byCode['DT-01'].meter_id)[0].start_at, T('2026-09-01T07:00'));
  assert.deepEqual(readsOf(env, byCode['DH-0001'].meter_id).map((r) => [r.cumulative_value, r.reading_kind]), [[50, 'SEGMENT_OPENING']]);
  // 01/09: (1150 − 1000) × 40 = 6 000
  assert.equal(dayUse(owner, byCode['DT-01'].meter_id, '2026-09-01').consumption, 6000);
  assert.equal(env.rows('AuditLogs').filter((x) => x.action === 'meter.import').length, 1);
  assert.equal(env.rows('AuditLogs').find((x) => x.action === 'meter.import').reason, 'Excel: so-dien-thang-9.xlsx');
  // Đồng bộ: người đọc khu vực A nhận đồng hồ mới
  const boot = ok(kt.call('sync.bootstrap', {})).data;
  assert.equal(boot.records.METER.length, 3);

  // Xuất ra (đồng hồ như app ghi tệp) rồi nhập lại nguyên tệp = không đổi; chỉ số cũ nhập lại = đã có
  const exp = { file_name: 'xuat.xlsx', meters: ms.map((x, i) => ({
    row: i + 3, meter_id: x.meter_id, meter_code: x.meter_code, name_vi: x.name_vi, name_zh: x.name_zh, utility_type: x.utility_type, area_code: 'KV-A',
    parent_meter_code: x.parent_meter_id ? ms.find((y) => y.meter_id === x.parent_meter_id).meter_code : '', read_freq: x.read_freq, multiplier: x.multiplier,
    serial: x.serial, position_vi: x.position_vi, position_zh: x.position_zh, note: x.note, opening_value: '', opening_at: '', active: x.active, record_version: x.record_version
  })), readings: file.readings };
  const same = ok(c3.call('meter.importCheck', exp)).data;
  assert.deepEqual([same.counts.meters_same, same.counts.meters_add, same.counts.meters_update, same.counts.readings_add, same.counts.readings_same, same.counts.errors], [3, 0, 0, 0, 6, 0]);
  const rev0 = env.rows('Meters').map((x) => x.record_version).join();
  ok(c3.write('meter.import', exp));
  assert.equal(env.rows('Meters').map((x) => x.record_version).join(), rev0, 'không đổi gì');
  assert.equal(env.rows('MeterReadings').length, 6);
});

test('nhập Excel sửa đồng hồ đã có (theo mã hoặc meter_id): chỉ cột có trong tệp, đổi hệ số khi đã có chỉ số bị chặn, phiên bản cũ, chỉ số ban đầu chỉ khi thêm; chép sổ giấy cũ sớm hơn mốc gốc → mốc gốc mới; trùng lúc khác số bị chặn', () => {
  const { env, owner, kt, c3 } = setup();
  const a = addMeter(owner, { meter_code: 'DH-A1', serial: 'S-1' }).id;
  const b = addMeter(owner, { meter_code: 'DH-B1', name_vi: 'Nước', utility_type: 'WATER' }).id;
  const base = read(kt, a, '2026-10-15T07:00', 5000).id;
  read(kt, a, '2026-10-16T07:00', 5100);
  const ck = (f) => ok(c3.call('meter.importCheck', { file_name: 'x.xlsx', ...f })).data;
  // Sửa theo mã: chỉ cột có trong tệp; đổi hệ số đồng hồ đã có chỉ số → chặn; đồng hồ chưa có chỉ số đổi được
  let r = ck({ meters: [{ row: 3, meter_code: 'DH-A1', serial: 'S-2', position_vi: 'Tủ tổng' }, { row: 4, meter_code: 'dh-b1', multiplier: 5, read_freq: 'WEEK' }] });
  assert.deepEqual(r.meters.map((x) => [x.action, x.changes]), [['UPDATE', ['serial', 'position']], ['UPDATE', ['read_freq', 'multiplier']]]);
  r = ck({ meters: [{ row: 3, meter_id: a, multiplier: 3 }, { row: 4, meter_id: b, opening_value: 1, opening_at: T('2026-10-01T07:00') }, { row: 5, meter_id: uuid() }, { row: 6, meter_code: 'DH-A1' }] });
  assert.deepEqual(r.errors.map((x) => [x.row, x.code]), [[3, 'MULTIPLIER_NEEDS_EVENT'], [4, 'OPENING_ADD_ONLY'], [5, 'NOT_FOUND'], [6, 'IMPORT_ROW_DUPLICATE']]);
  r = ck({ meters: [{ row: 3, meter_id: a, record_version: 99, utility_type: 'WATER' }] });
  assert.deepEqual(r.errors.map((x) => x.code), ['ROW_CHANGED', 'METER_TYPE_FIXED']);
  ok(c3.write('meter.import', { file_name: 'x.xlsx', meters: [{ row: 3, meter_code: 'DH-A1', serial: 'S-2', position_vi: 'Tủ tổng' }, { row: 4, meter_code: 'DH-B1', multiplier: 5, read_freq: 'WEEK' }] }));
  const ma = env.rows('Meters').find((x) => x.meter_id === a), mb = env.rows('Meters').find((x) => x.meter_id === b);
  assert.deepEqual([ma.serial, ma.position_vi, ma.name_vi, ma.record_version], ['S-2', 'Tủ tổng', 'Điện xưởng A', 2]);
  assert.ok(ma.position_zh, 'vị trí được dịch');
  assert.equal(segsOf(env, a)[0].serial, 'S-2');
  assert.deepEqual([mb.multiplier, mb.read_freq, segsOf(env, b)[0].multiplier], [5, 'WEEK', 5]);
  // Sổ giấy cũ (tháng 10, trước mốc gốc 15/10) nhập sau khi đã đọc trên app: số sớm nhất thành mốc gốc mới
  r = ck({ readings: [rd(3, 'DH-A1', '2026-10-13T07:00', 4800), rd(4, 'DH-A1', '2026-10-14T07:00', 4900), rd(5, 'DH-A1', '2026-10-16T07:00', 5100), rd(6, 'DH-A1', '2026-10-17T07:00', 5200)] });
  assert.deepEqual(r.readings.map((x) => [x.action, x.kind, x.baseline_moved]), [['ADD', 'SEGMENT_OPENING', true], ['ADD', 'REGULAR', false], ['SAME', '', false], ['ADD', 'REGULAR', false]]);
  assert.equal(r.counts.baseline_moved, 1);
  assert.deepEqual(ck({ readings: [rd(3, 'DH-A1', '2026-10-16T07:00', 5101), rd(4, 'DH-A1', '2026-10-12T07:00', 5001)] }).errors.map((x) => x.code), ['READING_DUPLICATE', 'READING_ABOVE_BASELINE']);
  ok(c3.write('meter.import', { file_name: 'so-cu.xlsx', readings: [rd(3, 'DH-A1', '2026-10-13T07:00', 4800), rd(4, 'DH-A1', '2026-10-14T07:00', 4900)] }));
  assert.deepEqual(readsOf(env, a).map((x) => [x.cumulative_value, x.reading_kind, x.status]), [[4800, 'SEGMENT_OPENING', 'VALID'], [4900, 'REGULAR', 'VALID'], [5000, 'REGULAR', 'VALID'], [5100, 'REGULAR', 'VALID']]);
  assert.equal(reading(env, base).reading_kind, 'REGULAR');
  assert.equal(segsOf(env, a)[0].start_at, T('2026-10-13T07:00'));
  assert.equal(dayUse(owner, a, '2026-10-13').consumption, 100);
  // Đồng hồ ngừng dùng: chỉ số trong tệp bị chặn
  ok(owner.write('meter.edit', { meter_id: b, active: false, reason: 'Tháo' }, { expected_version: mb.record_version }));
  assert.deepEqual(ck({ readings: [rd(3, 'DH-B1', '2026-10-13T07:00', 1)] }).errors.map((x) => x.code), ['METER_INACTIVE']);
});

test('máy chủ chưa chạy migrateSchema 1.2.0 (dán Code.gs d1.9 lên máy chủ d1.8): đồng hồ, chỉ số, sửa nhiều, nhập Excel vẫn chạy; sự kiện báo MIGRATE_REQUIRED, đồng bộ bỏ qua sự kiện; chạy migrateSchema xong dùng được', () => {
  const { env, owner, kt, c3 } = setup();
  const g = env.g;
  g.dbReset_();
  g.book_('B').deleteSheet(g.book_('B').getSheetByName('MeterEvents'));
  g.withWriteLock_(() => { const st = g.readState_(); g.stateWrite_(st, { schema_version: ['STRING', '1.1.0'] }); });
  env.cache.remove('sys:state');
  g.dbReset_();
  const m = addMeter(owner).id;
  read(kt, m, '2026-10-10T07:00', 1);
  const b = ok(kt.call('sync.bootstrap', {})).data;
  assert.equal(b.records.METER_EVENT, undefined);
  assert.equal(b.records.METER.length, 1);
  assert.deepEqual(ok(kt.call('meter.view', { meter_id: m })).data.events, []);
  assert.equal(errCode(event(kt, m, { event_type: 'RESET', event_at: T('2026-10-11T07:00'), closing_value: 2, opening_value: 0 }).r), 'MIGRATE_REQUIRED');
  ok(c3.call('meter.importCheck', { file_name: 'x', readings: [rd(3, 'DH-0001', '2026-10-11T07:00', 2)] }));
  g.dbReset_();
  assert.equal(g.healthRows_().find((x) => x.key === 'schema_version').status, 'WARN');
  g.runBackgroundJobs();
  g.migrateSchema();
  env.cache.remove('sys:state');
  g.dbReset_();
  assert.equal(g.healthRows_().find((x) => x.key === 'schema_version').status, 'OK');
  const e = event(kt, m, { event_type: 'RESET', event_at: T('2026-10-11T07:00'), closing_value: 2, opening_value: 0 });
  ok(e.r);
  const b2 = ok(kt.call('sync.bootstrap', {})).data;
  assert.deepEqual(b2.records.METER_EVENT.map((x) => [x.event_id, x.status]), [[e.id, 'PENDING_APPROVAL']]);
  // Người khu vực khác không nhận sự kiện
  const other = userClient(env, 'KT-B', 2, '583929', 'loc-b');
  assert.equal((ok(other.call('sync.bootstrap', {})).data.records.METER_EVENT || []).length, 0);
});
