// Điện nước Phiên 1 (d1.7, chuyển từ M&E): đồng hồ, giai đoạn, chỉ số lũy kế (offline), sửa/hủy, quyền theo cấp + khu vực,
// đồng bộ (45 ngày + số mới nhất), chốt kỳ B1 (lấy từ M&E d4.44), migrateSchema
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, linkMe, uuid, fakeJpegB64, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-10-20T10:00:00+07:00';
const T = (s) => s + ':00+07:00'; // 'YYYY-MM-DDTHH:mm' → ISO +07:00
const HOUR = 3600000;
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
  return { env, owner, kt, c3 };
}

function addMeter(c, extra = {}) {
  const id = uuid();
  const r = c.write('meter.edit', { meter_id: id, name_vi: 'Điện xưởng A', utility_type: 'ELECTRICITY', area_id: 'loc-a', ...extra });
  return { id, r };
}

function read(c, meterId, at, value, extra = {}) {
  const id = uuid();
  const r = c.write('reading.create', { reading_id: id, meter_id: meterId, measured_at: T(at), cumulative_value: value, ...extra });
  return { id, r };
}

const reading = (env, id) => env.rows('MeterReadings').find((x) => x.reading_id === id);
const meterRow = (env, id) => env.rows('Meters').find((x) => x.meter_id === id);
const summary = (c, p) => ok(c.call('meter.summary', p)).data;
const rowOf = (s, id) => s.rows.find((x) => x.meter_id === id);

function setSetting(env, key, value) {
  const g = env.g;
  g.dbReset_();
  g.withWriteLock_(() => g.writeSetting_(key, value, 'TEST'));
  env.cache.remove('cfg:settings');
  g.dbReset_();
}

test('đồng hồ: DH-0001, kWh, mã tem QR, giai đoạn 1, mặc định đọc mỗi ngày; mã tự đặt, trùng mã; cấp 2 không thêm; khu vực phụ trách; đồng hồ tổng cùng loại, không vòng; không đổi loại; ngừng phải có lý do', () => {
  const { env, owner, kt, c3 } = setup();
  const a = addMeter(owner);
  ok(a.r);
  assert.equal(a.r.data.display_code, 'DH-0001');
  assert.match(a.r.data.qr_key, /^[0-9A-HJKMNP-TV-Z]{20}$/);
  const rec = a.r.data.record;
  assert.deepEqual([rec.unit, rec.read_freq, rec.multiplier, rec.area_id, rec.active], ['kWh', 'DAY', 1, 'loc-a', true]);
  const segs = env.rows('MeterSegments').filter((s) => s.meter_id === a.id);
  assert.equal(segs.length, 1);
  assert.deepEqual([segs[0].seq_no, segs[0].status, segs[0].opening_value, segs[0].multiplier], [1, 'ACTIVE', null, 1]);
  assert.equal(meterRow(env, a.id).current_segment_id, segs[0].segment_id);
  // Mã tự đặt (chữ hoa), đơn vị nước m³; trùng mã, mã có dấu bị chặn
  const w = addMeter(owner, { name_vi: 'Nước tổng', utility_type: 'WATER', meter_code: 'nt-01', read_freq: 'MONTH' });
  ok(w.r);
  assert.deepEqual([w.r.data.display_code, w.r.data.record.unit, w.r.data.record.read_freq], ['NT-01', 'm³', 'MONTH']);
  assert.equal(errCode(addMeter(owner, { utility_type: 'WATER', meter_code: 'NT-01' }).r), 'CODE_DUPLICATE');
  assert.equal(errCode(addMeter(owner, { meter_code: 'ĐH 01' }).r), 'CODE_INVALID');
  assert.equal(errCode(addMeter(owner, { read_freq: 'HOUR' }).r), 'INVALID_VALUE');
  assert.equal(errCode(addMeter(owner, { multiplier: 0 }).r), 'INVALID_VALUE');
  assert.equal(errCode(addMeter(owner, { utility_type: undefined }).r), 'REQUIRED');
  assert.equal(errCode(addMeter(owner, { name_vi: '' }).r), 'REQUIRED_ONE_LANGUAGE');
  assert.equal(errCode(addMeter(owner, { area_id: 'loc-x' }).r), 'NOT_FOUND');
  // Cấp 2 không thêm đồng hồ; trưởng bộ phận khu vực A chỉ thêm/sửa đồng hồ khu vực A
  assert.equal(addMeter(kt).r.code, 'FORBIDDEN');
  assert.equal(errCode(addMeter(c3, { area_id: 'loc-b' }).r), 'AREA_FORBIDDEN');
  assert.equal(errCode(addMeter(c3, { area_id: '' }).r), 'AREA_FORBIDDEN');
  const b = addMeter(owner, { name_vi: 'Điện xưởng B', area_id: 'loc-b' });
  ok(b.r);
  assert.equal(c3.write('meter.edit', { meter_id: b.id, name_vi: 'Đổi' }, { expected_version: 1 }).errors[0].code, 'AREA_FORBIDDEN');
  const c = addMeter(c3, { name_vi: 'Nhánh A1', parent_meter_id: a.id });
  ok(c.r);
  assert.equal(c.r.data.display_code, 'DH-0003');
  // Đồng hồ tổng: cùng loại, không phải chính nó, không vòng A → C → A
  assert.equal(errCode(addMeter(owner, { utility_type: 'WATER', parent_meter_id: a.id }).r), 'METER_PARENT_TYPE');
  assert.equal(errCode(owner.write('meter.edit', { meter_id: a.id, parent_meter_id: a.id }, { expected_version: 1 })), 'METER_LOOP');
  assert.equal(errCode(owner.write('meter.edit', { meter_id: a.id, parent_meter_id: c.id }, { expected_version: 1 })), 'METER_LOOP');
  assert.equal(errCode(owner.write('meter.edit', { meter_id: a.id, parent_meter_id: uuid() }, { expected_version: 1 })), 'NOT_FOUND');
  // Sửa: loại cố định, xung đột phiên bản, đổi tên/tần suất, ngừng phải có lý do
  assert.equal(errCode(owner.write('meter.edit', { meter_id: a.id, utility_type: 'WATER' }, { expected_version: 1 })), 'METER_TYPE_FIXED');
  assert.equal(owner.write('meter.edit', { meter_id: a.id, name_vi: 'X' }, { expected_version: 7 }).code, 'VERSION_CONFLICT');
  const e = ok(owner.write('meter.edit', { meter_id: a.id, name_vi: 'Điện tổng xưởng A', read_freq: 'WEEK', position_vi: 'Tủ điện tổng' }, { expected_version: 1 }));
  assert.deepEqual([e.data.record.name_vi, e.data.record.read_freq, e.data.record.position_vi, e.data.record.record_version], ['Điện tổng xưởng A', 'WEEK', 'Tủ điện tổng', 2]);
  assert.ok(e.data.record.name_zh, 'máy chủ dịch tên sang tiếng Trung');
  assert.equal(errCode(owner.write('meter.edit', { meter_id: a.id, active: false }, { expected_version: 2 })), 'REQUIRED');
  ok(owner.write('meter.edit', { meter_id: a.id, active: false, reason: 'Tháo bỏ' }, { expected_version: 2 }));
  const au = env.rows('AuditLogs').filter((x) => x.action === 'meter.edit' && x.entity_id === a.id);
  assert.equal(au[au.length - 1].reason, 'Tháo bỏ');
});

test('B1 (như M&E): 01/10 07:45 = 12 350, 02/10 08:00 = 12 480 → ngày 01/10 tiêu thụ 130 kWh, khoảng đọc thực tế; hệ số 40 → 5 200; lần đầu là mốc gốc', () => {
  const { owner, kt } = setup();
  const m = addMeter(owner).id;
  const a = read(kt, m, '2026-10-01T07:45', 12350);
  ok(a.r);
  assert.equal(a.r.data.record.reading_kind, 'SEGMENT_OPENING', 'đồng hồ thêm không kèm số mở: lần đầu là mốc gốc');
  assert.equal(a.r.data.previous, null);
  const b = read(kt, m, '2026-10-02T08:00', 12480);
  ok(b.r);
  assert.equal(b.r.data.consumption, 130, 'tiêu thụ từ lần đọc trước (app hiện ngay)');
  assert.equal(b.r.data.previous.cumulative_value, 12350);
  const s = summary(owner, { from: '2026-10-01', to: '2026-10-01' });
  assert.equal(s.window_hours, 24);
  const x = rowOf(s, m);
  assert.deepEqual([x.status, x.consumption, x.opening_value, x.closing_value, x.multiplier], ['OK', 130, 12350, 12480, 1]);
  assert.deepEqual([x.opening_at, x.closing_at, x.opening_reading_id, x.closing_reading_id], [T('2026-10-01T07:45'), T('2026-10-02T08:00'), a.id, b.id]);
  assert.deepEqual([s.totals.ELECTRICITY.consumption, s.totals.ELECTRICITY.unit, s.totals.ELECTRICITY.partial], [130, 'kWh', false]);
  // Một lần đọc vừa đóng ngày 01 vừa mở ngày 02
  const s2 = summary(owner, { from: '2026-10-02', to: '2026-10-02' });
  assert.equal(rowOf(s2, m).opening_reading_id, b.id);
  assert.deepEqual([rowOf(s2, m).status, rowOf(s2, m).missing_side, rowOf(s2, m).consumption], ['MISSING_READING', 'CLOSING', null]);
  // Hệ số nhân 40 (biến dòng)
  const m40 = addMeter(owner, { name_vi: 'Điện cao thế', multiplier: 40 }).id;
  read(kt, m40, '2026-10-01T07:45', 12350.5);
  const r40 = read(kt, m40, '2026-10-02T08:00', 12480.75);
  assert.equal(r40.r.data.consumption, 5210, '(12 480,75 − 12 350,5) × 40, tính theo phần nghìn không lệch số lẻ');
  assert.equal(rowOf(summary(owner, { from: '2026-10-01', to: '2026-10-01' }), m40).consumption, 5210);
});

test('đọc muộn/sớm: số kế tiếp ngoài [00:00, +24 giờ) → Thiếu số đo (không chia đều, không 0); số 23:30 cùng ngày không dùng làm số chốt; W = 6 giờ thì số 07:00 cũng thiếu', () => {
  const { env, owner, kt } = setup();
  const m1 = addMeter(owner).id;
  read(kt, m1, '2026-10-01T07:00', 100);
  read(kt, m1, '2026-10-03T09:00', 300);
  const s = summary(owner, { from: '2026-10-01', to: '2026-10-03' });
  const x1 = rowOf(s, m1);
  assert.deepEqual([x1.status, x1.missing_side, x1.consumption], ['MISSING_READING', 'CLOSING', null]);
  const d1 = s.daily.meters.find((o) => o.meter_id === m1);
  assert.deepEqual(d1.v, [null, null, null], 'không nội suy, không chia đều 200 cho 2 ngày');
  assert.deepEqual(d1.s, ['MISSING_READING', 'MISSING_READING', 'MISSING_READING']);
  const day2 = summary(owner, { from: '2026-10-02', to: '2026-10-02' });
  assert.equal(rowOf(day2, m1).missing_side, 'OPENING');
  const m2 = addMeter(owner, { name_vi: 'Điện 2' }).id;
  read(kt, m2, '2026-10-01T05:30', 100);
  read(kt, m2, '2026-10-01T23:30', 150);
  read(kt, m2, '2026-10-02T07:00', 180);
  assert.equal(rowOf(summary(owner, { from: '2026-10-01', to: '2026-10-01' }), m2).consumption, 80, 'số chốt = lần đầu ngày 02 (07:00), không phải 23:30 ngày 01');
  const tot = summary(owner, { from: '2026-10-01', to: '2026-10-01' }).totals.ELECTRICITY;
  assert.deepEqual([tot.consumption, tot.ok, tot.missing, tot.partial], [80, 1, 1, true]);
  setSetting(env, 'meter_boundary_window_hours', 6);
  const s6 = summary(owner, { from: '2026-10-01', to: '2026-10-01' });
  assert.equal(s6.window_hours, 6);
  assert.deepEqual([rowOf(s6, m2).status, rowOf(s6, m2).missing_side, rowOf(s6, m2).opening_value], ['MISSING_READING', 'CLOSING', 100], 'số mở 05:30 trong 6 giờ, số 07:00 ngày 02 thì không');
});

test('xem đồng hồ (meter.view): 7 ngày gần nhất — chưa có số / mốc gốc / OK / kỳ chưa kết thúc / còn trong W giờ đầu kỳ chưa đọc thì chưa báo thiếu; lịch sử mới nhất trước, có trang', () => {
  const { owner, kt } = setup();
  const m = addMeter(owner).id;
  read(kt, m, '2026-10-18T08:00', 500);
  read(kt, m, '2026-10-19T08:30', 520);
  const v = ok(kt.call('meter.view', { meter_id: m })).data;
  assert.equal(v.period_type, 'DAY');
  assert.deepEqual(v.periods.map((p) => p.period_start), ['2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18', '2026-10-19', '2026-10-20']);
  assert.deepEqual(v.periods.map((p) => p.status), ['NO_READING', 'NO_READING', 'NO_READING', 'BASELINE', 'OK', 'OPEN_PERIOD', 'OPEN_PERIOD']);
  assert.equal(v.periods[4].consumption, 20);
  assert.equal(v.periods[6].await_opening, true);
  assert.equal(v.periods[6].opening_due_at, '2026-10-21T00:00:00+07:00');
  assert.equal(v.periods[5].await_opening, undefined);
  assert.deepEqual(v.readings.map((r) => r.cumulative_value), [520, 500]);
  assert.equal(v.readings[0].reading_user_name, 'KT-A');
  assert.equal(v.segments.length, 1);
  const pg = ok(kt.call('meter.view', { meter_id: m, limit: 1 })).data;
  assert.deepEqual([pg.readings.length, pg.more], [1, true]);
  const pg2 = ok(kt.call('meter.view', { meter_id: m, limit: 1, before: pg.readings[0].measured_at })).data;
  assert.deepEqual([pg2.readings[0].cumulative_value, pg2.more], [500, false]);
  // Đọc tuần (Thứ Hai–Chủ nhật), đọc tháng
  const wk = addMeter(owner, { name_vi: 'Nước tuần', utility_type: 'WATER', read_freq: 'WEEK' }).id;
  read(kt, wk, '2026-10-05T09:00', 10);
  read(kt, wk, '2026-10-12T09:00', 25.5);
  const vw = ok(kt.call('meter.view', { meter_id: wk })).data;
  assert.equal(vw.period_type, 'WEEK');
  const w1 = vw.periods.find((p) => p.period_start === '2026-10-05');
  assert.deepEqual([w1.period_end, w1.status, w1.consumption, w1.unit], ['2026-10-11', 'OK', 15.5, 'm³']);
  const mo = addMeter(owner, { name_vi: 'Điện tháng', read_freq: 'MONTH' }).id;
  read(kt, mo, '2026-09-01T08:00', 100);
  read(kt, mo, '2026-10-01T09:00', 400);
  const vm = ok(kt.call('meter.view', { meter_id: mo })).data;
  const sep = vm.periods.find((p) => p.period_start === '2026-09-01');
  assert.deepEqual([sep.period_end, sep.status, sep.consumption], ['2026-09-30', 'OK', 300]);
  assert.equal(vm.periods[vm.periods.length - 1].status, 'OPEN_PERIOD');
});

test('theo ngày (tháng 10): tiêu thụ ngày D = lần đọc đầu ngày D+1 − lần đọc đầu ngày D; ngày sau hôm nay để trống; tổng không cộng đồng hồ tổng với nhánh; lọc khu vực, loại', () => {
  const { owner, kt } = setup();
  const P = addMeter(owner, { name_vi: 'Điện tổng' }).id;
  const C1 = addMeter(owner, { name_vi: 'Nhánh 1', parent_meter_id: P }).id;
  const C2 = addMeter(owner, { name_vi: 'Nhánh 2', parent_meter_id: P }).id;
  const W1 = addMeter(owner, { name_vi: 'Nước', utility_type: 'WATER', area_id: 'loc-b' }).id;
  const vals = { [P]: [1000, 1100, 1250], [C1]: [500, 540, 600], [C2]: [200, 250, 280], [W1]: [10, 12, 15] };
  ['2026-10-01', '2026-10-02', '2026-10-03'].forEach((d, i) => {
    for (const id of [P, C1, C2]) ok(read(kt, id, d + 'T07:00', vals[id][i]).r);
    ok(read(owner, W1, d + 'T07:30', vals[W1][i]).r);
  });
  const s = summary(owner, { ym: '2026-10' });
  assert.deepEqual([s.period_start, s.period_end], ['2026-10-01', '2026-10-31']);
  assert.equal(rowOf(s, P).status, 'OPEN_PERIOD', 'tháng chưa kết thúc');
  assert.deepEqual([rowOf(s, P).in_total, rowOf(s, C1).in_total], [true, false]);
  assert.equal(s.totals.ELECTRICITY.meters, 1);
  assert.equal(s.daily.days.length, 31);
  const dP = s.daily.meters.find((o) => o.meter_id === P);
  assert.deepEqual(dP.v.slice(0, 3), [100, 150, null]);
  assert.deepEqual(dP.o.slice(0, 3), [1000, 1100, 1250]);
  assert.deepEqual(dP.t.slice(0, 3), ['07:00', '07:00', '07:00']);
  assert.deepEqual([dP.s[2], dP.s[10], dP.s[19], dP.s[20]], ['MISSING_READING', 'MISSING_READING', 'OPEN_PERIOD', 'FUTURE']);
  const tE = s.daily.totals.ELECTRICITY;
  assert.deepEqual(tE.v.slice(0, 3), [100, 150, null], 'chỉ cộng đồng hồ tổng, không cộng thêm nhánh');
  assert.deepEqual([tE.st[0], tE.st[2], tE.st[19], tE.st[20], tE.st[30]], ['ok', 'none', 'open', 'future', 'future']);
  assert.deepEqual(s.daily.totals.WATER.v.slice(0, 2), [2, 3]);
  // Chỉ xem hai nhánh: nhánh thành "tổng" của tập đang xem
  const sc = summary(owner, { ym: '2026-10', meter_ids: [C1, C2] });
  assert.deepEqual(sc.daily.totals.ELECTRICITY.v.slice(0, 2), [90, 90]);
  // Lọc khu vực, loại
  assert.deepEqual(summary(owner, { ym: '2026-10', area_id: 'loc-b' }).rows.map((r) => r.meter_id), [W1]);
  assert.deepEqual(summary(owner, { ym: '2026-10', utility_type: 'WATER' }).rows.map((r) => r.meter_id), [W1]);
  // Người khu vực A không thấy đồng hồ khu vực B
  const sk = summary(kt, { ym: '2026-10' });
  assert.ok(!sk.rows.some((r) => r.meter_id === W1));
  assert.equal(sk.daily.totals.WATER, undefined);
  assert.equal(errCode(owner.call('meter.summary', { ym: '2026-13' })), 'INVALID_VALUE');
  assert.equal(errCode(owner.call('meter.summary', { from: '2025-01-01', to: '2026-10-01' })), 'INVALID_VALUE');
  // Khoảng 1 ngày không kèm theo ngày
  assert.equal(summary(owner, { from: '2026-10-01', to: '2026-10-01' }).daily, undefined);
});

test('chỉ số nhỏ hơn lần trước → Cần xem lại (lưu, không dùng tính); trưởng bộ phận hủy kèm lý do; đặt lại hợp lệ khi vẫn nhỏ → READING_DECREASED; sửa số đúng → hợp lệ lại; nhật ký ghi lý do', () => {
  const { env, owner, kt, c3 } = setup();
  const m = addMeter(owner).id;
  read(kt, m, '2026-10-01T07:00', 1000);
  const bad = read(kt, m, '2026-10-02T07:00', 900);
  ok(bad.r);
  assert.equal(bad.r.data.status, 'NEEDS_REVIEW');
  assert.equal(bad.r.data.consumption, null);
  read(kt, m, '2026-10-03T07:00', 1100);
  assert.equal(rowOf(summary(owner, { from: '2026-10-01', to: '2026-10-02' }), m).consumption, 100, 'bỏ số cần xem lại, số chốt ngày 03 = 1 100');
  assert.equal(rowOf(summary(owner, { from: '2026-10-01', to: '2026-10-01' }), m).missing_side, 'CLOSING');
  const cur = () => reading(env, bad.id);
  assert.equal(errCode(c3.write('reading.edit', { reading_id: bad.id, status: 'VOID' }, { expected_version: cur().record_version })), 'REQUIRED');
  const v = ok(c3.write('reading.edit', { reading_id: bad.id, status: 'VOID', reason: 'Đọc nhầm đồng hồ' }, { expected_version: cur().record_version }));
  assert.equal(v.data.status, 'VOID');
  assert.deepEqual([cur().status, cur().void_reason], ['VOID', 'Đọc nhầm đồng hồ']);
  assert.equal(errCode(c3.write('reading.edit', { reading_id: bad.id, status: 'VALID', reason: 'thử' }, { expected_version: cur().record_version })), 'READING_DECREASED');
  const fix = ok(c3.write('reading.edit', { reading_id: bad.id, cumulative_value: 1050, status: 'VALID', reason: 'Gõ thiếu số' }, { expected_version: cur().record_version }));
  assert.equal(fix.data.status, 'VALID');
  assert.deepEqual([cur().status, cur().edit_reason, cur().void_reason], ['VALID', 'Gõ thiếu số', '']);
  assert.equal(rowOf(summary(owner, { from: '2026-10-01', to: '2026-10-01' }), m).consumption, 50);
  const audit = env.rows('AuditLogs').filter((a) => a.action === 'reading.edit');
  assert.equal(audit.length, 2);
  assert.equal(audit[1].reason, 'Gõ thiếu số');
  assert.equal(audit[1].before_json.status, 'VOID');
  // Sửa số 03/10 lớn hơn số 04/10: số ghi trước (03/10) được giữ, số ghi sau (04/10) tự thành "cần xem lại"; sửa lại thì hợp lệ lại
  const c = read(kt, m, '2026-10-04T07:00', 1200);
  const later = env.rows('MeterReadings').find((x) => x.measured_at === T('2026-10-03T07:00'));
  const e = ok(c3.write('reading.edit', { reading_id: later.reading_id, cumulative_value: 1300, reason: 'Gõ nhầm' }, { expected_version: later.record_version }));
  assert.equal(e.data.status, 'VALID');
  assert.deepEqual(e.data.flipped, [c.id]);
  assert.equal(reading(env, c.id).status, 'NEEDS_REVIEW');
  ok(c3.write('reading.edit', { reading_id: later.reading_id, cumulative_value: 1100, reason: 'Sửa lại' }, { expected_version: reading(env, later.reading_id).record_version }));
  assert.equal(reading(env, c.id).status, 'VALID');
});

test('quyền và khu vực: cấp 2 ghi chỉ số khu vực mình (kể cả offline qua sync.push, kèm ảnh tùy chọn), tự sửa trong 24 giờ; không sửa của người khác; trưởng bộ phận sửa trong khu vực; cấp 1 chỉ xem; trùng lúc đọc, tương lai, đồng hồ ngừng bị chặn', () => {
  const { env, owner, kt, c3 } = setup();
  const A = addMeter(owner).id;
  const B = addMeter(owner, { name_vi: 'Điện B', area_id: 'loc-b' }).id;
  // Offline: chỉ số + ảnh đồng hồ qua hàng chờ; gửi lại cùng mã thao tác không ghi trùng
  const rid = uuid();
  const op = { action: 'reading.create', operation_id: uuid(), expected_version: 0, local_created_at: T('2026-10-20T07:00'), payload: { reading_id: rid, meter_id: A, measured_at: T('2026-10-20T07:00'), cumulative_value: 5000, note_vi: 'Đọc sáng' } };
  let r = ok(kt.call('sync.push', { op }, { operation_id: op.operation_id, expected_version: 0 }));
  assert.equal(r.state, 'COMMITTED');
  r = ok(kt.call('sync.push', { op }, { operation_id: op.operation_id, expected_version: 0 }));
  assert.equal(r.code, 'DUPLICATE_OPERATION');
  assert.equal(env.rows('MeterReadings').filter((x) => x.reading_id === rid).length, 1);
  assert.ok(reading(env, rid).note_zh, 'ghi chú được dịch');
  const photo = { action: 'doc.upload', operation_id: uuid(), expected_version: 0, payload: { document_id: uuid(), entity_type: 'READING', entity_id: rid, kind: 'PHOTO_METER', mime_type: 'image/jpeg', content_b64: fakeJpegB64(), thumb_b64: fakeJpegB64(400) } };
  ok(kt.call('sync.push', { op: photo }, { operation_id: photo.operation_id, expected_version: 0 }));
  const doc = env.rows('Documents').find((d) => d.document_id === photo.payload.document_id);
  assert.deepEqual([doc.entity_type, doc.entity_id, doc.kind, doc.parent_run_id, doc.drive_sharing_state], ['READING', rid, 'PHOTO_METER', '', 'LINK_SHARED']);
  assert.equal(errCode(kt.write('doc.upload', { document_id: uuid(), entity_type: 'READING', entity_id: rid, kind: 'PHOTO_CHECK', mime_type: 'image/jpeg', content_b64: fakeJpegB64() })), 'INVALID_VALUE');
  // Khu vực khác, trùng lúc đọc, tương lai, giờ không có múi giờ
  assert.equal(errCode(read(kt, B, '2026-10-20T07:00', 10).r), 'AREA_FORBIDDEN');
  assert.equal(errCode(read(kt, A, '2026-10-20T07:00', 5001).r), 'READING_DUPLICATE');
  assert.equal(errCode(read(kt, A, '2026-10-20T11:00', 5001).r), 'READING_FUTURE');
  assert.equal(errCode(kt.write('reading.create', { reading_id: uuid(), meter_id: A, measured_at: '2026-10-20 08:00', cumulative_value: 5001 })), 'INVALID_VALUE');
  assert.equal(errCode(kt.write('reading.create', { reading_id: uuid(), meter_id: A, measured_at: T('2026-10-20T08:00'), cumulative_value: -1 })), 'INVALID_VALUE');
  assert.equal(errCode(kt.write('reading.create', { reading_id: uuid(), meter_id: A, measured_at: T('2026-10-20T08:00'), cumulative_value: 1.2345 })), 'INVALID_VALUE');
  // Ảnh: người khác (cấp 2) không gửi ảnh cho chỉ số của kt
  const kt2 = userClient(env, 'KT-A2', 2, '583922', 'loc-a');
  assert.equal(kt2.write('doc.upload', { document_id: uuid(), entity_type: 'READING', entity_id: rid, kind: 'PHOTO_METER', mime_type: 'image/jpeg', content_b64: fakeJpegB64() }).code, 'FORBIDDEN');
  // Tự sửa trong 24 giờ (bắt buộc lý do); người khác cấp 2 không sửa được
  const cur = () => reading(env, rid);
  assert.equal(errCode(kt.write('reading.edit', { reading_id: rid, cumulative_value: 5005 }, { expected_version: 1 })), 'REQUIRED');
  ok(kt.write('reading.edit', { reading_id: rid, cumulative_value: 5005, reason: 'Gõ nhầm' }, { expected_version: 1 }));
  assert.equal(kt2.write('reading.edit', { reading_id: rid, cumulative_value: 5006, reason: 'x' }, { expected_version: cur().record_version }).code, 'FORBIDDEN');
  // Trưởng bộ phận khu vực A sửa được; khu vực B thì không
  ok(c3.write('reading.edit', { reading_id: rid, note_vi: 'Đã kiểm lại', reason: 'Bổ sung ghi chú' }, { expected_version: cur().record_version }));
  const rb = read(owner, B, '2026-10-20T07:00', 70);
  ok(rb.r);
  assert.equal(errCode(c3.write('reading.edit', { reading_id: rb.id, cumulative_value: 71, reason: 'x' }, { expected_version: 1 })), 'AREA_FORBIDDEN');
  // Quá 24 giờ: người đọc không tự sửa nữa
  env.clock.advance(25 * HOUR);
  assert.equal(errCode(kt.write('reading.edit', { reading_id: rid, cumulative_value: 5004, reason: 'muộn' }, { expected_version: cur().record_version })), 'EDIT_WINDOW_PASSED');
  ok(c3.write('reading.edit', { reading_id: rid, cumulative_value: 5004, reason: 'Trưởng bộ phận sửa' }, { expected_version: cur().record_version }));
  // Cấp 1: xem được, không ghi; người khu vực A không xem đồng hồ khu vực B
  const c1 = userClient(env, 'TC-A', 1, '583923', 'loc-a');
  assert.equal(read(c1, A, '2026-10-21T07:00', 5100).r.code, 'FORBIDDEN');
  ok(c1.call('meter.view', { meter_id: A }));
  assert.equal(c1.call('meter.view', { meter_id: B }).code, 'FORBIDDEN');
  // Đồng hồ ngừng: không ghi chỉ số, lịch sử giữ nguyên
  ok(owner.write('meter.edit', { meter_id: A, active: false, reason: 'Thay tủ' }, { expected_version: 1 }));
  assert.equal(errCode(read(kt, A, '2026-10-21T07:00', 5100).r), 'METER_INACTIVE');
  assert.equal(env.rows('MeterReadings').filter((x) => x.meter_id === A).length, 1);
});

test('hệ số sửa được khi chưa có chỉ số, có rồi → MULTIPLIER_NEEDS_EVENT; số mở khi thêm đồng hồ; đọc sớm hơn mốc gốc thành mốc gốc mới (d1.9); mốc gốc chỉ sửa giá trị hoặc dời sớm hơn mọi số khác, không hủy', () => {
  const { env, owner, kt } = setup();
  const m = addMeter(owner).id;
  ok(owner.write('meter.edit', { meter_id: m, multiplier: 80, serial: 'SN-01' }, { expected_version: 1 }));
  const seg = () => env.rows('MeterSegments').find((s) => s.meter_id === m);
  assert.deepEqual([seg().multiplier, seg().serial], [80, 'SN-01']);
  const base = read(kt, m, '2026-10-10T07:00', 100);
  ok(base.r);
  assert.equal(errCode(owner.write('meter.edit', { meter_id: m, multiplier: 40 }, { expected_version: 2 })), 'MULTIPLIER_NEEDS_EVENT');
  read(kt, m, '2026-10-11T07:00', 110);
  // Mốc gốc: dời sớm hơn được (giai đoạn bắt đầu theo), muộn hơn số khác thì không; không hủy
  ok(kt.write('reading.edit', { reading_id: base.id, measured_at: T('2026-10-09T07:00'), reason: 'Ghi nhầm ngày' }, { expected_version: 1 }));
  assert.equal(seg().start_at, T('2026-10-09T07:00'));
  assert.equal(errCode(kt.write('reading.edit', { reading_id: base.id, measured_at: T('2026-10-12T07:00'), reason: 'x' }, { expected_version: 2 })), 'SEGMENT_BOUND_FIXED');
  assert.equal(errCode(kt.write('reading.edit', { reading_id: base.id, status: 'VOID', reason: 'x' }, { expected_version: 2 })), 'SEGMENT_BOUND_FIXED');
  assert.equal(errCode(kt.write('reading.edit', { reading_id: base.id, cumulative_value: 120, reason: 'x' }, { expected_version: 2 })), 'READING_DECREASED', 'mốc gốc lớn hơn số sau');
  ok(kt.write('reading.edit', { reading_id: base.id, cumulative_value: 99.5, reason: 'Gõ nhầm' }, { expected_version: 2 }));
  assert.equal(seg().opening_value, 99.5);
  // d1.9: lúc đọc sớm hơn mốc gốc (chép sổ giấy cũ) → thành mốc gốc mới, mốc gốc cũ thành số thường; số lớn hơn mốc gốc bị chặn
  assert.equal(errCode(read(kt, m, '2026-10-08T07:00', 100).r), 'READING_ABOVE_BASELINE');
  const older = read(kt, m, '2026-10-08T07:00', 90);
  assert.equal(ok(older.r).data.record.reading_kind, 'SEGMENT_OPENING');
  assert.equal(older.r.data.baseline_moved, true);
  assert.deepEqual([seg().start_at, seg().opening_value], [T('2026-10-08T07:00'), 90]);
  assert.deepEqual([reading(env, base.id).reading_kind, reading(env, base.id).status], ['REGULAR', 'VALID']);
  // Thêm đồng hồ kèm số mở và lúc bắt đầu
  const n = addMeter(owner, { name_vi: 'Đồng hồ mới', opening_value: 0, opening_at: T('2026-10-15T09:00') });
  ok(n.r);
  const nr = env.rows('MeterReadings').filter((x) => x.meter_id === n.id);
  assert.deepEqual(nr.map((x) => [x.reading_kind, x.cumulative_value, x.measured_at]), [['SEGMENT_OPENING', 0, T('2026-10-15T09:00')]]);
  assert.equal(errCode(read(kt, n.id, '2026-10-15T08:00', 1).r), 'READING_ABOVE_BASELINE');
  assert.equal(read(kt, n.id, '2026-10-16T08:00', 12).r.data.consumption, 12);
  assert.equal(errCode(owner.write('meter.edit', { meter_id: n.id, opening_value: 5 }, { expected_version: 1 })), 'INVALID_VALUE');
  assert.equal(errCode(addMeter(owner, { opening_value: 1, opening_at: T('2026-10-21T09:00') }).r), 'READING_FUTURE');
});

test('đồng bộ: đồng hồ, giai đoạn theo khu vực; chỉ số 45 ngày gần nhất + lần hợp lệ mới nhất mỗi đồng hồ; ảnh đồng hồ theo khu vực; thay đổi mới qua sync.changes (cả khi bảng lớn)', () => {
  const { env, owner, kt } = setup();
  const A = addMeter(owner).id;
  const B = addMeter(owner, { name_vi: 'Điện B', area_id: 'loc-b' }).id;
  const old1 = read(owner, A, '2026-08-01T07:00', 100);
  const old2 = read(owner, A, '2026-08-10T07:00', 150);
  const rb = read(owner, B, '2026-10-15T07:00', 70);
  ok(owner.write('doc.upload', { document_id: uuid(), entity_type: 'READING', entity_id: rb.id, kind: 'PHOTO_METER', mime_type: 'image/jpeg', content_b64: fakeJpegB64() }));
  const boot = (c) => ok(c.call('sync.bootstrap', {})).data;
  const bk = boot(kt);
  assert.deepEqual(bk.records.METER.map((m) => m.meter_id), [A]);
  assert.deepEqual(bk.records.METER_SEGMENT.map((s) => s.meter_id), [A]);
  assert.deepEqual(bk.records.METER_READING.map((r) => r.reading_id), [old2.id], '01/08 quá 45 ngày; 10/08 là số mới nhất của A nên vẫn gửi');
  assert.equal((bk.records.DOCUMENT || []).length, 0, 'ảnh chỉ số đồng hồ khu vực B không gửi cho người khu vực A');
  assert.equal(bk.settings.meter_boundary_window_hours, 24);
  assert.equal(bk.settings.meter_sync_days, 45);
  const bo = boot(owner);
  assert.deepEqual(bo.records.METER_READING.map((r) => r.reading_id).sort(), [old2.id, rb.id].sort());
  assert.equal(bo.records.DOCUMENT.length, 1);
  assert.ok(!bo.records.METER_READING.some((r) => r.reading_id === old1.id));
  // Thay đổi mới: kt nhận chỉ số mới của A, không nhận của B
  const cursor = Number(bk.sync_cursor);
  const ra = read(kt, A, '2026-10-19T07:00', 300);
  read(owner, B, '2026-10-19T07:00', 80);
  const ch = ok(kt.call('sync.changes', { cursor })).data.changes;
  // Dòng ngoài khu vực chỉ đến dạng xóa (không có dữ liệu) — như lượt kiểm: máy chuyển khu vực thì máy người cũ tự bỏ
  assert.deepEqual(ch.filter((c) => c.op === 'UPSERT').map((c) => [c.entity_type, c.entity_id]), [['METER_READING', ra.id]]);
  assert.ok(ch.every((c) => c.op === 'UPSERT' || c.data === null));
  // Bảng lớn (đọc vài cột trước rồi mới đọc dòng cần): cùng kết quả
  env.g.SYNC_BIG_ROWS_ = 0;
  const bk2 = boot(kt);
  assert.deepEqual(bk2.records.METER_READING.map((r) => r.reading_id).sort(), [ra.id].sort(), 'số 19/10 trong 45 ngày; 10/08 không còn là số mới nhất');
  const cursor2 = Number(bk2.sync_cursor);
  ok(owner.write('reading.edit', { reading_id: old1.id, cumulative_value: 101, reason: 'Sửa số cũ' }, { expected_version: 1 }));
  const ra2 = read(kt, A, '2026-10-20T07:00', 310);
  const ch2 = ok(kt.call('sync.changes', { cursor: cursor2 })).data.changes;
  assert.deepEqual(ch2.filter((c) => c.entity_type === 'METER_READING').map((c) => [c.entity_id, c.op]), [[old1.id, 'TOMBSTONE'], [ra2.id, 'UPSERT']], 'số cũ hơn 45 ngày đã sửa: máy không giữ');
  assert.deepEqual(ch2.filter((c) => c.entity_type === 'METER_SEGMENT').map((c) => c.data.opening_value), [101], 'sửa mốc gốc: giai đoạn đổi số mở');
  env.g.SYNC_BIG_ROWS_ = 200;
});

test('máy chủ chưa chạy migrateSchema (dán Code.gs d1.7 lên máy chủ d1.6): app cũ vẫn đồng bộ, thao tác điện nước báo MIGRATE_REQUIRED, kiểm tra hệ thống cảnh báo schema; chạy migrateSchema xong dùng được; cài đặt điện nước hiện và sửa được ở màn Cấu hình (d1.8)', () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  const g = env.g;
  g.dbReset_();
  const biz = g.book_('B');
  for (const n of ['Meters', 'MeterSegments', 'MeterReadings']) biz.deleteSheet(biz.getSheetByName(n));
  g.withWriteLock_(() => { const st = g.readState_(); g.stateWrite_(st, { schema_version: ['STRING', '1.0.0'] }); });
  env.cache.remove('sys:state');
  g.dbReset_();
  const b = ok(owner.call('sync.bootstrap', {})).data;
  assert.equal(b.records.METER, undefined);
  ok(owner.call('sync.changes', { cursor: 0 }));
  assert.equal(errCode(addMeter(owner, { area_id: '' }).r), 'MIGRATE_REQUIRED');
  assert.equal(errCode(owner.call('meter.summary', { ym: '2026-10' })), 'MIGRATE_REQUIRED');
  g.dbReset_();
  assert.equal(g.healthRows_().find((x) => x.key === 'schema_version').status, 'WARN');
  g.migrateSchema();
  env.cache.remove('sys:state');
  g.dbReset_();
  assert.equal(g.healthRows_().find((x) => x.key === 'schema_version').status, 'OK');
  const m = addMeter(owner, { area_id: '' });
  ok(m.r);
  ok(read(owner, m.id, '2026-10-20T07:00', 1).r);
  assert.equal(ok(owner.call('sync.bootstrap', {})).data.records.METER.length, 1);
  // Cài đặt điện nước: từ d1.8 (app có màn đồng hồ) hiện ở màn Cấu hình, sửa được trong giới hạn
  owner.pin(OWNER_PIN);
  const st = ok(owner.call('system.status', {})).data;
  for (const k of ['meter_boundary_window_hours', 'reading_self_edit_hours', 'meter_sync_days']) assert.ok(st.settings.some((s) => s.key === k), k);
  assert.equal(errCode(owner.write('settings.edit', { changes: { meter_sync_days: 3 } })), 'INVALID_VALUE');
  ok(owner.write('settings.edit', { changes: { meter_sync_days: 30 } }));
  g.dbReset_();
  assert.equal(g.setting_('meter_sync_days'), 30);
});
