// d1.36: số ước lượng cho ngày nghỉ không đọc đồng hồ (MeterReadings.estimated, schema 1.7.0) — người dùng đọc sáng Thứ Hai rồi tự nhập
// số ước lượng cho Chủ nhật: tính kỳ như số đọc (ngày Thứ Bảy, Chủ nhật có số; đầu tháng rơi vào ngày nghỉ vẫn chốt được tháng), số đọc thật
// cùng cửa sổ được ưu tiên, không làm mốc gốc, sửa bật/tắt được, báo cáo đánh dấu ≈, Excel có cột ước lượng, không gửi app ISO,
// máy chủ chưa migrate thì báo MIGRATE_REQUIRED.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, linkMe, uuid, OWNER_PIN } from '../helpers.mjs';

const NOW = '2027-02-03T10:00:00+07:00';
const ISO_KEY = 'iso-feed-key-TESTONLY-0123456789abcdef';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const wd = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay(); // 0 = Chủ nhật

/**
 * Đồng hồ điện E-01 (100 kWh/ngày, chỉ số = 1000 + 100 × số ngày từ 01/01/2027), đọc 07:00 mọi ngày trừ Chủ nhật, từ 01/01 tới 02/02/2027.
 * 31/01/2027 là Chủ nhật, 01/02 Thứ Hai.
 */
function setup() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const id = uuid();
  ok(owner.write('meter.edit', { meter_id: id, meter_code: 'E-01', name_vi: 'Điện tổng', utility_type: 'ELECTRICITY', area_id: 'loc-a' }));
  for (let i = 0; i <= 32; i++) {
    const day = addDays('2027-01-01', i);
    if (wd(day) === 0) continue;
    ok(owner.write('reading.create', { reading_id: uuid(), meter_id: id, measured_at: day + 'T07:00:00+07:00', cumulative_value: 1000 + 100 * i }));
  }
  return { env, owner, id };
}

const est = (owner, id, day, v, extra = {}) => owner.write('reading.create', { reading_id: uuid(), meter_id: id, measured_at: day + 'T07:00:00+07:00', cumulative_value: v, estimated: true, ...extra });
const summary = (owner, p) => ok(owner.call('meter.summary', p)).data;

test('Chủ nhật không đọc: Thứ Bảy + Chủ nhật thiếu số; nhập số ước lượng → hai ngày có số (đánh dấu ước lượng), kỳ kết thúc trước ngày nghỉ chốt được', () => {
  const { env, owner, id } = setup();
  // 02/01 (T7), 03/01 (CN) thiếu số trước khi nhập ước lượng
  let d = summary(owner, { from: '2027-01-01', to: '2027-01-05' });
  assert.deepEqual(d.daily.meters[0].s, ['OK', 'MISSING_READING', 'MISSING_READING', 'OK', 'OK']);
  // Kỳ 01–02/01 có số chốt ở mốc Chủ nhật 03/01 (như tháng có ngày đầu tháng sau là ngày nghỉ) → thiếu số cuối kỳ
  let p2 = summary(owner, { from: '2027-01-01', to: '2027-01-02' }).rows[0];
  assert.deepEqual([p2.status, p2.missing_side], ['MISSING_READING', 'CLOSING']);
  // Ước lượng Chủ nhật 03/01 (số thật T7 = 1100, T2 = 1300): người dùng ước Chủ nhật dùng ít → 1180
  const r = ok(est(owner, id, '2027-01-03', 1180, { note_vi: 'Chủ nhật nghỉ, ước lượng' })).data;
  assert.equal(r.record.estimated, true);
  assert.equal(r.consumption, 80);
  d = summary(owner, { from: '2027-01-01', to: '2027-01-05' });
  const m = d.daily.meters[0];
  assert.deepEqual(m.s, ['OK', 'OK', 'OK', 'OK', 'OK']);
  assert.deepEqual(m.v, [100, 80, 120, 100, 100]);
  assert.deepEqual(m.e, [0, 1, 1, 0, 0]);
  assert.deepEqual(m.oe, [0, 0, 1, 0, 0]);
  assert.deepEqual(d.daily.totals.ELECTRICITY.e, [0, 1, 1, 0, 0]);
  p2 = summary(owner, { from: '2027-01-01', to: '2027-01-02' }).rows[0];
  assert.deepEqual([p2.status, p2.consumption, p2.estimated, p2.closing_est], ['OK', 180, true, true]);
  // Kỳ chứa ngày có số ước lượng ở biên → estimated; tổng có est
  const k = summary(owner, { from: '2027-01-03', to: '2027-01-03' });
  assert.deepEqual([k.rows[0].status, k.rows[0].consumption, k.rows[0].estimated, k.rows[0].opening_est, k.totals.ELECTRICITY.est], ['OK', 120, true, true, 1]);
  // Tháng 1: số mở 01/01 và số chốt 01/02 là số thật → không đánh dấu
  const mo = summary(owner, { ym: '2027-01' });
  assert.deepEqual([mo.rows[0].status, mo.rows[0].consumption, mo.rows[0].estimated], ['OK', 3100, false]);
  // Lịch sử đồng hồ có cờ ước lượng
  const v = ok(owner.call('meter.view', { meter_id: id })).data;
  assert.equal(v.readings.find((x) => x.measured_at.startsWith('2027-01-03')).estimated, true);
  // Nhật ký ghi cờ
  const au = env.rows('AuditLogs').filter((a) => a.action === 'reading.create').pop();
  assert.equal(JSON.parse(typeof au.after_json === 'string' ? au.after_json : JSON.stringify(au.after_json)).estimated, true);
});

test('số đọc thật cùng ngày được ưu tiên hơn số ước lượng (kể cả đọc muộn hơn); số ước lượng không làm mốc gốc; số giảm vẫn "cần xem lại"', () => {
  const { owner, id } = setup();
  ok(est(owner, id, '2027-01-10', 1880));
  // Bảo vệ đọc thật Chủ nhật 10/01 lúc 15:00 = 1890 → ngày 09/01 = 1890 − 1800, ngày 10/01 = 2000 − 1890, không đánh dấu
  ok(owner.write('reading.create', { reading_id: uuid(), meter_id: id, measured_at: '2027-01-10T15:00:00+07:00', cumulative_value: 1890 }));
  const d = summary(owner, { from: '2027-01-09', to: '2027-01-10' });
  assert.deepEqual(d.daily.meters[0].v, [90, 110]);
  assert.deepEqual(d.daily.meters[0].e, [0, 0]);
  // Đồng hồ mới chưa có số: lần đầu là ước lượng → từ chối
  const id2 = uuid();
  ok(owner.write('meter.edit', { meter_id: id2, meter_code: 'E-02', name_vi: 'Điện nhánh', utility_type: 'ELECTRICITY', area_id: 'loc-a' }));
  assert.equal(errCode(est(owner, id2, '2027-01-10', 5)), 'READING_EST_BASELINE');
  ok(owner.write('reading.create', { reading_id: uuid(), meter_id: id2, measured_at: '2027-01-11T07:00:00+07:00', cumulative_value: 50 }));
  // Sớm hơn mốc gốc (sẽ thành mốc gốc mới) mà là ước lượng → từ chối
  assert.equal(errCode(est(owner, id2, '2027-01-10', 40)), 'READING_EST_BASELINE');
  // Ước lượng lớn hơn số đọc sau → chính số ước lượng "cần xem lại", số đọc thật vẫn được dùng (d1.51)
  const bad = ok(est(owner, id, '2027-01-17', 99999)).data;
  assert.deepEqual([bad.status, bad.flipped], ['NEEDS_REVIEW', []]);
  // Kiểu sai
  assert.equal(errCode(owner.write('reading.create', { reading_id: uuid(), meter_id: id, measured_at: '2027-01-24T07:00:00+07:00', cumulative_value: 3300, estimated: 'có' })), 'INVALID_VALUE');
});

test('sửa chỉ số: bật / tắt ước lượng có lý do; mốc gốc không thành ước lượng', () => {
  const { env, owner, id } = setup();
  const r = ok(est(owner, id, '2027-01-03', 1180)).data;
  const ver = () => env.rows('MeterReadings').find((x) => x.reading_id === r.entity_id).record_version;
  ok(owner.write('reading.edit', { reading_id: r.entity_id, estimated: false, reason: 'thật ra bảo vệ có đọc' }, { expected_version: ver() }));
  let d = summary(owner, { from: '2027-01-03', to: '2027-01-03' });
  assert.equal(d.rows[0].estimated, false);
  ok(owner.write('reading.edit', { reading_id: r.entity_id, estimated: true, cumulative_value: 1150, reason: 'ước lượng lại' }, { expected_version: ver() }));
  d = summary(owner, { from: '2027-01-03', to: '2027-01-03' });
  assert.deepEqual([d.rows[0].estimated, d.rows[0].consumption], [true, 150]);
  const base = env.rows('MeterReadings').find((x) => x.meter_id === id && x.reading_kind === 'SEGMENT_OPENING');
  assert.equal(errCode(owner.write('reading.edit', { reading_id: base.reading_id, estimated: true, reason: 'x' }, { expected_version: base.record_version })), 'READING_EST_BASELINE');
});

test('PDF báo cáo tháng: số ước lượng có dấu ≈, ô "Ngày có số ước lượng", chú thích; không lộ khóa nhãn', () => {
  const { env, owner, id } = setup();
  for (const day of ['2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31']) {
    const i = (Date.parse(day) - Date.parse('2027-01-01')) / 86400000;
    ok(est(owner, id, day, 1000 + 100 * i - 20));
  }
  const rep = ok(owner.call('meter.report', { ym: '2027-01' })).data;
  assert.deepEqual(rep.daily.totals.ELECTRICITY.e.filter(Boolean).length, 10);
  assert.ok(rep.daily.totals.ELECTRICITY.st.every((s) => s === 'ok'));
  ok(owner.call('meter.reportPdf', { ym: '2027-01' }));
  const text = [...env.drive._docs.values()].pop().text();
  assert.match(text, /02\/01 T7 周六 \| 1 100  07:00 \| ≈80/);
  assert.match(text, /03\/01 CN 周日 \| ≈1 180  07:00 \| ≈120/);
  assert.match(text, /Ngày có số ước lượng[^\n]*\n?[^\n]*10/);
  assert.match(text, /≈ = có số ước lượng/);
  assert.doesNotMatch(text, /\b(mr|bal|ut)\.[a-z_]+/);
});

test('Excel: cột ước lượng (Có → true) nhập được; giá trị lạ báo lỗi dòng', () => {
  const { env, owner } = setup();
  ok(owner.pin(OWNER_PIN));
  const file = (estimated) => ({ file_name: 'so-giay.xlsx', meters: [], readings: [{ row: 3, meter_code: 'E-01', measured_at: '2027-01-03T07:00:00+07:00', cumulative_value: 1170, estimated }] });
  const bad = ok(owner.call('meter.importCheck', file('có'))).data;
  assert.deepEqual(bad.readings.map((x) => x.action), ['ERROR']);
  assert.deepEqual(bad.errors.map((e) => [e.sheet, e.field, e.code]), [['readings', 'estimated', 'INVALID_VALUE']]);
  const pv = ok(owner.call('meter.importCheck', file(true))).data;
  assert.deepEqual(pv.readings.map((x) => [x.action, x.estimated]), [['ADD', true]]);
  ok(owner.write('meter.import', file(true)));
  const row = env.rows('MeterReadings').find((x) => String(x.measured_at).startsWith('2027-01-03'));
  assert.equal(row.estimated, true);
});

test('app ISO: ngày chỉ có số ước lượng không tính là ngày có hồ sơ đọc đồng hồ', () => {
  const { env, owner, id } = setup();
  ok(est(owner, id, '2027-01-03', 1180));
  env.props.setProperty('FEED_KEY_ISO', ISO_KEY);
  env.g.dbReset_();
  const res = env.post({ api_contract_version: '1.0', action: 'feed.isoEvidence', payload: { client: 'ISO', key: ISO_KEY, since: '2027-01-01' }, device_id: uuid(), app_version: '1.0.0-d2.1' });
  assert.equal(res.ok, true, JSON.stringify(res));
  const dates = res.data.items.filter((x) => x.form_code === 'BM-CĐ-08-01').map((x) => x.date);
  assert.ok(dates.includes('2027-01-02') && dates.includes('2027-01-04'));
  assert.ok(!dates.includes('2027-01-03'));
});

test('máy chủ chưa chạy migrateSchema 1.7.0: số ước lượng báo MIGRATE_REQUIRED, số thường vẫn ghi được; migrate xong dùng được', () => {
  const { env, owner, id } = setup();
  const g = env.g;
  g.dbReset_();
  const sheet = g.book_('B').getSheetByName('MeterReadings');
  const hdr = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  sheet.getRange(1, hdr.indexOf('estimated') + 1).setValue('');
  g.stateWrite_(g.readState_(), { schema_version: ['STRING', '1.6.0'] }, 'SYSTEM');
  g.clearSysCaches_();
  g.dbReset_();
  assert.equal(errCode(est(owner, id, '2027-01-03', 1180)), 'MIGRATE_REQUIRED');
  ok(owner.write('reading.create', { reading_id: uuid(), meter_id: id, measured_at: '2027-01-10T07:00:00+07:00', cumulative_value: 1890, estimated: false }));
  // Tính kỳ vẫn chạy khi chưa có cột
  assert.equal(summary(owner, { from: '2027-01-09', to: '2027-01-09' }).rows[0].consumption, 90);
  g.migrateSchema();
  g.dbReset_();
  ok(est(owner, id, '2027-01-03', 1180));
  assert.equal(summary(owner, { from: '2027-01-03', to: '2027-01-03' }).rows[0].estimated, true);
});
