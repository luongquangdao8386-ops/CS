// d1.51 (Checksheet – Rà soát phiên 6): điện nước – nhập số (đồng hồ, chỉ số, ước lượng, thay đồng hồ, Excel) — mỗi lỗi một nhóm test tái hiện.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keepLocal } from '../../js/sync-rules.js';
import { freshServer, ownerClient, userClient, linkMe, uuid, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-10-20T10:00:00+07:00';
const T = (s) => s + ':00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);

function setup(now = NOW) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const kt = userClient(env, 'KT-A', 2, '583920', 'loc-a');
  const c3 = userClient(env, 'TBP-A', 3, '583921', 'loc-a');
  owner.pin(OWNER_PIN); c3.pin('583921');
  return { env, owner, kt, c3 };
}
function addMeter(c, extra = {}) {
  const id = uuid();
  ok(c.write('meter.edit', { meter_id: id, name_vi: 'Điện xưởng A', utility_type: 'ELECTRICITY', area_id: 'loc-a', ...extra }));
  return id;
}
function read(c, meterId, at, value, extra = {}) {
  const id = uuid();
  return { id, r: c.write('reading.create', { reading_id: id, meter_id: meterId, measured_at: T(at), cumulative_value: value, ...extra }) };
}
const reading = (env, id) => env.rows('MeterReadings').find((x) => x.reading_id === id);
const meterRow = (env, id) => env.rows('Meters').find((x) => x.meter_id === id);
const segsOf = (env, m) => env.rows('MeterSegments').filter((s) => s.meter_id === m).sort((a, b) => a.seq_no - b.seq_no);
const editMeter = (env, c, id, p) => c.write('meter.edit', { meter_id: id, ...p }, { expected_version: meterRow(env, id).record_version });
const editRead = (env, c, id, p) => c.write('reading.edit', { reading_id: id, reason: 'sửa', ...p }, { expected_version: reading(env, id).record_version });

test('M1 đồng hồ thêm không kèm số mở, lần đọc đầu muộn hơn lúc thêm: nhập bù giữa lúc thêm và lần đầu vẫn thành mốc gốc mới', () => {
  const { env, owner, kt } = setup();
  env.clock.offset = Date.parse('2026-10-15T08:00:00+07:00') - Date.now();
  const m = addMeter(owner);
  env.clock.offset = Date.parse(NOW) - Date.now();
  const b = read(kt, m, '2026-10-20T07:00', 1000); ok(b.r);
  assert.equal(errCode(read(kt, m, '2026-10-16T07:00', 1200).r), 'READING_ABOVE_BASELINE');
  assert.equal(errCode(read(kt, m, '2026-10-18T07:00', 950, { estimated: true }).r), 'READING_EST_BASELINE');
  const x = read(kt, m, '2026-10-17T07:00', 900); ok(x.r);
  assert.equal(reading(env, x.id).reading_kind, 'SEGMENT_OPENING');
  assert.equal(reading(env, b.id).reading_kind, 'REGULAR');
  assert.equal(Date.parse(segsOf(env, m)[0].start_at), Date.parse(T('2026-10-17T07:00')));
  assert.equal(segsOf(env, m)[0].opening_value, 900);
});

test('M2 dời nhiều chỉ số gồm cả mốc gốc về trước: các số khác được xét theo mốc gốc mới', () => {
  const { env, owner, kt } = setup();
  const m = addMeter(owner, { opening_value: 100, opening_at: T('2026-10-12T07:00') });
  const a = read(kt, m, '2026-10-13T07:00', 110), b = read(kt, m, '2026-10-14T07:00', 120);
  ok(a.r); ok(b.r);
  const base = env.rows('MeterReadings').find((r) => r.meter_id === m && r.reading_kind === 'SEGMENT_OPENING').reading_id;
  ok(owner.write('reading.bulk', { meter_id: m, reading_ids: [a.id, b.id, base], op: 'SHIFT', days: -2, reason: 'sổ ghi lệch' }));
  assert.deepEqual([base, a.id, b.id].map((id) => reading(env, id).measured_at.slice(0, 10)), ['2026-10-10', '2026-10-11', '2026-10-12']);
  assert.equal(segsOf(env, m)[0].start_at.slice(0, 10), '2026-10-10');
});

test('M3 số ước lượng ghi trước, số đọc thật ghi sau trái nhau: số thật được dùng, số ước lượng thành cần xem lại', () => {
  const { env, owner, kt } = setup();
  const m = addMeter(owner, { opening_value: 1000, opening_at: T('2026-10-16T07:00') });
  const e = read(kt, m, '2026-10-18T07:00', 1300, { estimated: true }); ok(e.r);
  env.clock.offset += 60000;
  const r = read(kt, m, '2026-10-19T07:00', 1200); ok(r.r);
  assert.equal(reading(env, r.id).status, 'VALID');
  assert.equal(reading(env, e.id).status, 'NEEDS_REVIEW');
});

test('M4 nhập Excel chữ "12.345" (không rõ 12 345 hay 12,345) bị báo sai, không ghi lặng lẽ', () => {
  const { env, owner } = setup();
  const m = addMeter(owner, { opening_value: 0, opening_at: T('2026-10-16T07:00') });
  const code = meterRow(env, m).meter_code;
  for (const v of ['12.345', '12,345']) {
    const d = ok(owner.call('meter.importCheck', { file_name: 'a.xlsx', meters: [], readings: [{ row: 3, meter_code: code, measured_at: T('2026-10-18T07:00'), cumulative_value: v }] })).data;
    assert.equal(d.counts.errors, 1, v + ' được nhận là ' + JSON.stringify(d.readings[0]));
  }
  const d2 = ok(owner.call('meter.importCheck', { file_name: 'a.xlsx', meters: [{ row: 3, name_vi: 'X', utility_type: 'WATER', area_code: '', opening_value: '1.234', opening_at: T('2026-10-01T07:00'), multiplier: '1.200' }], readings: [] })).data;
  assert.deepEqual(d2.errors.map((x) => x.field).sort(), ['multiplier', 'opening_value']);
});

test('M5 trưởng bộ phận xuất Excel rồi nhập lại: đồng hồ tổng ở khu vực khác (không thấy trên máy) không bị xóa', () => {
  const { env, owner, c3 } = setup();
  const total = addMeter(owner, { name_vi: 'Tổng', area_id: 'loc-b' });
  const m = addMeter(owner, { parent_meter_id: total });
  const r = meterRow(env, m);
  const row = { row: 3, meter_id: m, meter_code: r.meter_code, name_vi: r.name_vi, parent_meter_code: '', record_version: r.record_version };
  const d = ok(c3.call('meter.importCheck', { file_name: 'a.xlsx', meters: [row], readings: [] })).data;
  assert.equal(d.meters[0].action, 'SAME', JSON.stringify(d.meters[0]));
  // Người thấy được đồng hồ tổng (Quản trị) để trống ô thì vẫn là bỏ đồng hồ tổng
  assert.deepEqual(ok(owner.call('meter.importCheck', { file_name: 'a.xlsx', meters: [row], readings: [] })).data.meters[0].changes, ['parent_meter_id']);
});

test('M6 tháng đã chốt: chuyển đồng hồ sang khu vực chưa chốt không mở được số của tháng đó', () => {
  const { env, owner, kt } = setup('2026-11-20T10:00:00+07:00');
  const m = addMeter(owner, { opening_value: 1000, opening_at: T('2026-10-01T07:00') });
  const a = read(kt, m, '2026-10-20T07:00', 1200); ok(a.r);
  ok(owner.write('month.lock', { ym: '2026-10', area_ids: ['loc-a'] }));
  assert.equal(errCode(editRead(env, owner, a.id, { cumulative_value: 1100 })), 'MONTH_LOCKED');
  ok(editMeter(env, owner, m, { area_id: 'loc-b' }));
  assert.equal(errCode(editRead(env, owner, a.id, { cumulative_value: 1100 })), 'MONTH_LOCKED');
});

test('M7 sửa số serial khi sự kiện đang chờ duyệt: duyệt xong (đổi hệ số) không trả về serial cũ', () => {
  const { env, owner, kt } = setup();
  const m = addMeter(owner, { opening_value: 1000, opening_at: T('2026-10-01T07:00'), serial: 'SAI-1' });
  const ev = uuid();
  ok(kt.write('meter.event.create', { event_id: ev, meter_id: m, event_type: 'MULTIPLIER_CHANGE', event_at: T('2026-10-10T07:00'), closing_value: 1100, new_multiplier: 40 }));
  ok(editMeter(env, owner, m, { serial: 'DUNG-1' }));
  ok(owner.write('meter.event.approve', { event_id: ev, decision: 'APPROVE' }, { expected_version: 1 }));
  assert.equal(meterRow(env, m).serial, 'DUNG-1');
});

test('M8 xem thêm lịch sử: cặp số chốt – mở cùng lúc nằm ở ranh giới trang không mất dòng', () => {
  const { env, owner, kt } = setup();
  const m = addMeter(owner, { opening_value: 1000, opening_at: T('2026-10-01T07:00') });
  ok(read(kt, m, '2026-10-05T07:00', 1050).r);
  const ev = uuid();
  ok(kt.write('meter.event.create', { event_id: ev, meter_id: m, event_type: 'REPLACE', event_at: T('2026-10-10T07:00'), closing_value: 1100, opening_value: 0 }));
  ok(owner.write('meter.event.approve', { event_id: ev, decision: 'APPROVE' }, { expected_version: 1 }));
  ok(read(kt, m, '2026-10-12T07:00', 10).r);
  const all = env.rows('MeterReadings').filter((r) => r.meter_id === m).length;
  const seen = new Set();
  let before;
  for (let i = 0; i < 9; i++) {
    const d = ok(owner.call('meter.view', { meter_id: m, limit: 2, ...(before ? { before } : {}) })).data;
    d.readings.forEach((r) => seen.add(r.reading_id));
    if (!d.more) break;
    before = d.readings[d.readings.length - 1].measured_at;
  }
  assert.equal(seen.size, all);
});

test('M9 hủy / dời chỉ số mới nhất của đồng hồ lâu không đọc: máy khác nhận lại số hợp lệ liền trước', () => {
  const { env, owner, kt } = setup('2026-12-20T10:00:00+07:00');
  const m = addMeter(owner, { opening_value: 1000, opening_at: T('2026-08-01T07:00'), read_freq: 'MONTH' });
  const a = read(kt, m, '2026-09-01T07:00', 1100), b = read(kt, m, '2026-12-01T07:00', 1200);
  ok(a.r); ok(b.r);
  // Máy khác: chỉ có số ngày 01/12 (trong 45 ngày)
  const boot = ok(owner.call('sync.bootstrap', {})).data;
  const mine = boot.records.METER_READING.filter((r) => r.meter_id === m).map((r) => r.reading_id);
  assert.deepEqual(mine, [b.id]);
  ok(editRead(env, owner, b.id, { status: 'VOID' }));
  const ch = ok(owner.call('sync.changes', { cursor: boot.sync_cursor })).data.changes.filter((x) => x.entity_type === 'METER_READING' && x.op === 'UPSERT');
  assert.ok(ch.some((x) => x.entity_id === a.id), 'không gửi số hợp lệ liền trước: ' + JSON.stringify(ch.map((x) => [x.op, x.data && x.data.measured_at])));
});

test('M10 sự kiện trước mốc gốc (đồng hồ thêm trước, đọc lần đầu sau) bị từ chối', () => {
  const { env, owner, kt } = setup();
  env.clock.offset = Date.parse('2026-10-10T08:00:00+07:00') - Date.now();
  const m = addMeter(owner);
  env.clock.offset = Date.parse(NOW) - Date.now();
  ok(read(kt, m, '2026-10-18T07:00', 1000).r);
  const r = kt.write('meter.event.create', { event_id: uuid(), meter_id: m, event_type: 'REPLACE', event_at: T('2026-10-15T07:00'), closing_value: 900, opening_value: 0 });
  assert.equal(errCode(r), 'EVENT_TIME_INVALID');
});

test('M11 thay đồng hồ rồi lâu không đọc: máy tải mới có số mở của đồng hồ mới (không phải số chốt của đồng hồ cũ)', () => {
  const { env, owner, kt } = setup('2026-12-20T10:00:00+07:00');
  const m = addMeter(owner, { opening_value: 1000, opening_at: T('2026-08-01T07:00'), read_freq: 'MONTH' });
  const ev = uuid();
  ok(kt.write('meter.event.create', { event_id: ev, meter_id: m, event_type: 'REPLACE', event_at: T('2026-09-10T07:00'), closing_value: 1100, opening_value: 5 }));
  ok(owner.write('meter.event.approve', { event_id: ev, decision: 'APPROVE' }, { expected_version: 1 }));
  const list = ok(owner.call('sync.bootstrap', {})).data.records.METER_READING.filter((r) => r.meter_id === m);
  assert.deepEqual(list.map((r) => [r.reading_kind, r.cumulative_value]), [['SEGMENT_OPENING', 5]]);
  // Quy tắc giữ trên máy của app giống máy chủ
  const all = env.rows('MeterReadings').filter((r) => r.meter_id === m);
  for (const l of [all, [...all].reverse()]) assert.deepEqual(keepLocal('METER_READING', l, '2026-11-10', '2026-11-05').map((r) => r.cumulative_value), [5]);
});

test('M12 tháng đã chốt: số thật ghi sau không đổi trạng thái số ước lượng của tháng đã chốt', () => {
  const { env, owner, kt } = setup('2026-11-20T10:00:00+07:00');
  const m = addMeter(owner, { opening_value: 1000, opening_at: T('2026-10-01T07:00') });
  const e = read(kt, m, '2026-10-30T07:00', 1300, { estimated: true }); ok(e.r);
  ok(owner.write('month.lock', { ym: '2026-10', area_ids: ['loc-a'] }));
  env.clock.offset += 60000;
  const r = read(kt, m, '2026-11-03T07:00', 1200); ok(r.r);
  assert.deepEqual([reading(env, e.id).status, reading(env, e.id).record_version, reading(env, r.id).status], ['VALID', 1, 'NEEDS_REVIEW']);
});

test('M13 nhập Excel đổi khu vực đồng hồ: tháng đã chốt ở khu vực cũ vẫn khóa, kể cả chỉ số trong cùng tệp', () => {
  const { env, owner, kt } = setup('2026-11-20T10:00:00+07:00');
  const m = addMeter(owner, { opening_value: 1000, opening_at: T('2026-10-01T07:00') });
  const a = read(kt, m, '2026-10-20T07:00', 1200); ok(a.r);
  ok(owner.write('month.lock', { ym: '2026-10', area_ids: ['loc-a'] }));
  const r = meterRow(env, m), area = env.rows('Areas').find((x) => x.area_id === 'loc-b').area_code;
  const rows = [{ row: 3, meter_id: m, meter_code: r.meter_code, name_vi: r.name_vi, area_code: area }];
  const d = ok(owner.call('meter.importCheck', { file_name: 'a.xlsx', meters: rows, readings: [{ row: 3, meter_code: r.meter_code, measured_at: T('2026-10-25T07:00'), cumulative_value: 1250 }] })).data;
  assert.deepEqual(d.errors.map((x) => x.code), ['MONTH_LOCKED']);
  ok(owner.write('meter.import', { file_name: 'a.xlsx', meters: rows, readings: [] }));
  assert.equal(meterRow(env, m).area_id, 'loc-b');
  assert.equal(errCode(editRead(env, owner, a.id, { cumulative_value: 1100 })), 'MONTH_LOCKED');
  // Tháng chưa chốt thì vẫn ghi được
  ok(read(owner, m, '2026-11-05T07:00', 1300).r);
});
