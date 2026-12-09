// Điện nước Phiên 5 (d1.27): thất thoát — ngưỡng riêng từng đồng hồ tổng (Meters.loss_tol_pct, schema 1.6.0), báo Trưởng bộ phận ở Chờ xử lý
// (meter.balanceAlerts: tháng vừa xong, vượt ngưỡng / nhánh lớn hơn tổng), ghi cách xử lý (meter.balanceNote → BalanceNotes), in trong báo cáo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, linkMe, uuid, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-11-05T10:00:00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/**
 * Điện tổng E-TONG (100 kWh/ngày) hai nhánh E-N1 (60) + E-N2 (38) → chênh 2 % (ngưỡng chung điện 3 %: trong ngưỡng);
 * nước tổng W-TONG (10 m³/ngày) một nhánh W-N1 (11 m³/ngày) → nhánh lớn hơn tổng 10 % (UNDER); E-B khu vực B có nhánh E-B1 (khớp).
 * Đọc 07:00 mỗi ngày từ 01/10 tới 02/11.
 */
function setup() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const ids = {};
  const mk = (code, extra) => {
    const id = uuid();
    ok(owner.write('meter.edit', { meter_id: id, meter_code: code, name_vi: 'Đồng hồ ' + code, utility_type: 'ELECTRICITY', area_id: 'loc-a', ...extra }));
    ids[code] = id;
    return id;
  };
  mk('E-TONG');
  mk('E-N1', { parent_meter_id: ids['E-TONG'] });
  mk('E-N2', { parent_meter_id: ids['E-TONG'] });
  mk('W-TONG', { utility_type: 'WATER' });
  mk('W-N1', { utility_type: 'WATER', parent_meter_id: ids['W-TONG'] });
  mk('E-B', { area_id: 'loc-b' });
  mk('E-B1', { area_id: 'loc-b', parent_meter_id: ids['E-B'] });
  const rate = { 'E-TONG': [10000, 100], 'E-N1': [5000, 60], 'E-N2': [2000, 38], 'W-TONG': [500, 10], 'W-N1': [100, 11], 'E-B': [800, 20], 'E-B1': [300, 20] };
  for (let i = 0; i <= 32; i++) {
    const day = addDays('2026-10-01', i);
    for (const [code, [base, step]] of Object.entries(rate)) {
      ok(owner.write('reading.create', { reading_id: uuid(), meter_id: ids[code], measured_at: day + 'T07:00:00+07:00', cumulative_value: base + step * i }));
    }
  }
  return { env, owner, ids };
}

const meterRow = (env, id) => env.rows('Meters').find((m) => m.meter_id === id);
const balOf = (c, code, p = {}) => ok(c.call('meter.report', { ym: '2026-10', ...p })).data.balance.find((r) => r.meter_code === code);

test('ngưỡng riêng của đồng hồ tổng: meter.edit loss_tol_pct (0–50 %, trống = ngưỡng chung) → cân bằng dùng ngưỡng riêng, báo cáo ghi "riêng"', () => {
  const { env, owner, ids } = setup();
  let b = balOf(owner, 'E-TONG');
  assert.deepEqual([b.pct, b.tol, b.tol_own, b.status], [2, 3, false, 'OK']);
  const edit = (p) => owner.write('meter.edit', { meter_id: ids['E-TONG'], ...p }, { expected_version: meterRow(env, ids['E-TONG']).record_version });
  assert.equal(errCode(edit({ loss_tol_pct: 60 })), 'INVALID_VALUE');
  assert.equal(errCode(edit({ loss_tol_pct: 'abc' })), 'INVALID_VALUE');
  ok(edit({ loss_tol_pct: '1,54' }));
  assert.equal(meterRow(env, ids['E-TONG']).loss_tol_pct, 1.5);
  b = balOf(owner, 'E-TONG');
  assert.deepEqual([b.pct, b.tol, b.tol_own, b.status], [2, 1.5, true, 'OVER']);
  // Lọc một đồng hồ tổng: cân bằng từng ngày cũng theo ngưỡng riêng (2 % > 1,5 % → over)
  const d1 = ok(owner.call('meter.report', { ym: '2026-10', meter_id: ids['E-TONG'] })).data;
  assert.equal(d1.balance_daily.st[0], 'over');
  // Ngưỡng riêng lớn hơn: nhánh lớn hơn tổng 10 % vẫn trong ngưỡng 12 %
  ok(owner.write('meter.edit', { meter_id: ids['W-TONG'], loss_tol_pct: 12 }, { expected_version: meterRow(env, ids['W-TONG']).record_version }));
  assert.deepEqual([balOf(owner, 'W-TONG').status, balOf(owner, 'W-TONG').tol], ['OK', 12]);
  ok(owner.write('meter.edit', { meter_id: ids['W-TONG'], loss_tol_pct: '' }, { expected_version: meterRow(env, ids['W-TONG']).record_version }));
  assert.deepEqual([balOf(owner, 'W-TONG').status, balOf(owner, 'W-TONG').tol, balOf(owner, 'W-TONG').tol_own], ['UNDER', 5, false]);
  assert.equal(meterRow(env, ids['W-TONG']).loss_tol_pct, null);
  // Thêm đồng hồ kèm ngưỡng riêng
  const nid = uuid();
  ok(owner.write('meter.edit', { meter_id: nid, name_vi: 'Tổng mới', utility_type: 'WATER', area_id: 'loc-a', loss_tol_pct: 8 }));
  assert.equal(meterRow(env, nid).loss_tol_pct, 8);
  // Nhật ký giữ ngưỡng cũ/mới
  const au = env.rows('AuditLogs').filter((a) => a.action === 'meter.edit' && a.entity_id === ids['E-TONG']).pop();
  assert.equal(au.after_json.loss_tol_pct, 1.5);
  // PDF: cột ngưỡng ghi "riêng"
  ok(owner.call('meter.reportPdf', { ym: '2026-10', utility_type: 'ELECTRICITY' }));
  const text = [...env.drive._docs.values()].pop().text();
  assert.match(text, /3 100 \| 3 038 \| 62 \(2 %\) \| 1\.5 %\nriêng · 专用 \| Vượt ngưỡng/);
});

test('meter.balanceAlerts: tháng vừa xong, chỉ vượt ngưỡng / nhánh lớn hơn tổng, theo khu vực phụ trách; chỉ Trưởng bộ phận trở lên; sang tháng mới tự hết', () => {
  const { env, owner, ids } = setup();
  const a = ok(owner.call('meter.balanceAlerts', {})).data;
  assert.deepEqual([a.ym, a.period_start, a.period_end, a.migrated], ['2026-10', '2026-10-01', '2026-10-31', true]);
  assert.deepEqual(a.items.map((x) => [x.meter_code, x.status, x.pct, x.tol, x.note]), [['W-TONG', 'UNDER', -10, 5, null]]);
  const w = a.items[0];
  assert.deepEqual([w.consumption, w.children_sum, w.loss, w.unit, w.area_id, w.utility_type], [310, 341, -31, 'm³', 'loc-a', 'WATER']);
  // Ngưỡng riêng E-TONG 1,5 % → thêm vào báo (đệm theo phiên bản bảng: đổi đồng hồ là tính lại)
  ok(owner.write('meter.edit', { meter_id: ids['E-TONG'], loss_tol_pct: 1.5 }, { expected_version: meterRow(env, ids['E-TONG']).record_version }));
  assert.deepEqual(ok(owner.call('meter.balanceAlerts', {})).data.items.map((x) => [x.meter_code, x.status, x.tol_own]), [['E-TONG', 'OVER', true], ['W-TONG', 'UNDER', false]]);
  // Khu vực: Trưởng bộ phận khu vực B không thấy đồng hồ khu vực A
  const tbpB = userClient(env, 'TBP-B', 3, '582931', 'loc-b');
  assert.deepEqual(ok(tbpB.call('meter.balanceAlerts', {})).data.items, []);
  const tbpA = userClient(env, 'TBP-A', 3, '582932', 'loc-a');
  assert.equal(ok(tbpA.call('meter.balanceAlerts', {})).data.items.length, 2);
  // Người kiểm, Tra cứu: không có quyền
  const kt = userClient(env, 'KT-A', 2, '582933', 'loc-a');
  assert.equal(kt.call('meter.balanceAlerts', {}).code, 'FORBIDDEN');
  // Sang tháng 12: báo của tháng 11 (chưa có số cuối tháng 11 → thiếu số, không báo)
  env.clock.offset = Date.parse('2026-12-03T09:00:00+07:00') - Date.now();
  const dec = ok(owner.call('meter.balanceAlerts', {})).data;
  assert.deepEqual([dec.ym, dec.items.length], ['2026-11', 0]);
});

test('meter.balanceNote: ghi cách xử lý (một dòng mỗi đồng hồ mỗi tháng, giữ số lúc ghi), sửa theo phiên bản, báo vẫn trả kèm ghi chú; tháng chưa hết / đồng hồ không có nhánh / tháng đã chốt / khu vực khác bị chặn; báo cáo và PDF in "Cách xử lý"', () => {
  const { env, owner, ids } = setup();
  const tbpA = userClient(env, 'TBP-A', 3, '582932', 'loc-a');
  const note = (c, p, ev = 0) => c.write('meter.balanceNote', { ym: '2026-10', meter_id: ids['W-TONG'], ...p }, { expected_version: ev });
  assert.equal(errCode(note(tbpA, {})), 'REQUIRED_ONE_LANGUAGE');
  assert.equal(errCode(note(tbpA, { ym: '2026-11', resolution_vi: 'x' })), 'MONTH_NOT_ENDED');
  assert.equal(errCode(note(tbpA, { meter_id: ids['E-N1'], resolution_vi: 'x' })), 'BAL_NO_CHILDREN');
  assert.equal(errCode(note(tbpA, { resolution_vi: 'x'.repeat(501) })), 'INVALID_VALUE');
  const kt = userClient(env, 'KT-A', 2, '582933', 'loc-a');
  assert.equal(note(kt, { resolution_vi: 'x' }).code, 'FORBIDDEN');
  const tbpB = userClient(env, 'TBP-B', 3, '582931', 'loc-b');
  assert.equal(errCode(note(tbpB, { resolution_vi: 'x' })), 'AREA_FORBIDDEN');
  const r = ok(note(tbpA, { resolution_vi: 'Đồng hồ tổng nước chạy chậm, đã báo thay đồng hồ' })).data;
  assert.equal(r.note.resolved_by_name, 'TBP-A');
  const rows = env.rows('BalanceNotes');
  assert.equal(rows.length, 1);
  const n = rows[0];
  assert.deepEqual([n.ym, n.meter_id, n.utility_type, n.status, n.consumption, n.children_sum, n.loss, n.pct, n.tol], ['2026-10', ids['W-TONG'], 'WATER', 'UNDER', 310, 341, -31, -10, 5]);
  assert.ok(n.resolution_zh, 'máy chủ dịch sang tiếng Trung');
  // Ghi lần hai như ghi mới → xung đột phiên bản; sửa theo record_version
  assert.equal(note(tbpA, { resolution_vi: 'khác' }).code, 'VERSION_CONFLICT');
  ok(note(owner, { resolution_vi: 'Đã thay đồng hồ tổng nước ngày 04/11' }, n.record_version));
  assert.equal(env.rows('BalanceNotes').length, 1);
  assert.equal(env.rows('BalanceNotes')[0].resolution_vi, 'Đã thay đồng hồ tổng nước ngày 04/11');
  // Báo vẫn trả mục (kèm ghi chú) để app bỏ khỏi Chờ xử lý
  const it = ok(owner.call('meter.balanceAlerts', {})).data.items.find((x) => x.meter_code === 'W-TONG');
  assert.equal(it.note.resolution_vi, 'Đã thay đồng hồ tổng nước ngày 04/11');
  assert.equal(it.note.resolved_by_name, 'Chủ hệ thống');
  // Nhật ký
  const au = env.rows('AuditLogs').filter((x) => x.action === 'meter.balanceNote');
  assert.equal(au.length, 2);
  assert.equal(au[1].before_json.resolution_vi, 'Đồng hồ tổng nước chạy chậm, đã báo thay đồng hồ');
  // Báo cáo tháng + PDF
  const b = balOf(owner, 'W-TONG');
  assert.equal(b.note.resolution_vi, 'Đã thay đồng hồ tổng nước ngày 04/11');
  ok(owner.call('meter.reportPdf', { ym: '2026-10', utility_type: 'WATER' }));
  const text = [...env.drive._docs.values()].pop().text();
  assert.match(text, /Cách xử lý thất thoát/);
  assert.match(text, /W-TONG · Đồng hồ W-TONG \| Nhánh lớn hơn tổng -10 % \| Đã thay đồng hồ tổng nước ngày 04\/11/);
  assert.doesNotMatch(text, /\bbal\.[a-z_]+/);
  // Tháng đã chốt → không ghi được
  ok(owner.pin(OWNER_PIN));
  ok(owner.write('month.lock', { ym: '2026-10' }));
  const cur = env.rows('BalanceNotes')[0];
  assert.equal(errCode(note(owner, { resolution_vi: 'sửa sau chốt' }, cur.record_version)), 'MONTH_LOCKED');
});

test('máy chủ chưa chạy migrateSchema 1.6.0: ngưỡng riêng báo MIGRATE_REQUIRED (ô trống bỏ qua), báo thất thoát vẫn chạy với ngưỡng chung, ghi cách xử lý báo MIGRATE_REQUIRED; migrate xong dùng được', () => {
  const { env, owner, ids } = setup();
  const g = env.g;
  g.dbReset_();
  // Giả lập máy chủ cũ: bỏ cột loss_tol_pct, sheet BalanceNotes, schema 1.5.0
  const sheet = g.book_('B').getSheetByName('Meters');
  const hdr = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  sheet.getRange(1, hdr.indexOf('loss_tol_pct') + 1).setValue('');
  g.book_('B').deleteSheet(g.book_('B').getSheetByName('BalanceNotes'));
  g.stateWrite_(g.readState_(), { schema_version: ['STRING', '1.5.0'] }, 'SYSTEM');
  g.clearSysCaches_();
  g.dbReset_();
  const ver = () => meterRow(env, ids['E-TONG']).record_version;
  assert.equal(errCode(owner.write('meter.edit', { meter_id: ids['E-TONG'], loss_tol_pct: 2 }, { expected_version: ver() })), 'MIGRATE_REQUIRED');
  ok(owner.write('meter.edit', { meter_id: ids['E-TONG'], loss_tol_pct: '', note: 'ghi chú' }, { expected_version: ver() }));
  const a = ok(owner.call('meter.balanceAlerts', {})).data;
  assert.deepEqual([a.migrated, a.items.map((x) => x.meter_code)], [false, ['W-TONG']]);
  assert.equal(errCode(owner.write('meter.balanceNote', { ym: '2026-10', meter_id: ids['W-TONG'], resolution_vi: 'x' })), 'MIGRATE_REQUIRED');
  g.migrateSchema();
  g.dbReset_();
  ok(owner.write('meter.edit', { meter_id: ids['E-TONG'], loss_tol_pct: 1 }, { expected_version: ver() }));
  ok(owner.write('meter.balanceNote', { ym: '2026-10', meter_id: ids['W-TONG'], resolution_vi: 'x' }));
  assert.deepEqual(ok(owner.call('meter.balanceAlerts', {})).data.items.map((x) => [x.meter_code, !!x.note]), [['E-TONG', false], ['W-TONG', true]]);
});

test('Excel đồng hồ: cột loss_tol_pct — đặt, xóa (ô trống = ngưỡng chung), sai số; không có cột = giữ nguyên', () => {
  const { env, owner, ids } = setup();
  ok(owner.pin(OWNER_PIN));
  const row = (extra) => ({ row: 3, meter_code: 'E-TONG', ...extra });
  const ck = (meters) => ok(owner.call('meter.importCheck', { file_name: 'x.xlsx', meters, readings: [] })).data;
  let pv = ck([row({ loss_tol_pct: 2.5 })]);
  assert.deepEqual(pv.meters.map((x) => [x.action, x.changes]), [['UPDATE', ['loss_tol_pct']]]);
  assert.deepEqual(ck([row({ loss_tol_pct: 'ba' })]).errors.map((x) => [x.field, x.code]), [['loss_tol_pct', 'INVALID_VALUE']]);
  ok(owner.write('meter.import', { file_name: 'x.xlsx', meters: [row({ loss_tol_pct: 2.5 })], readings: [] }));
  assert.equal(meterRow(env, ids['E-TONG']).loss_tol_pct, 2.5);
  // Không có cột: giữ; cùng số: không đổi
  assert.deepEqual(ck([row({ name_vi: 'Đồng hồ E-TONG' })]).meters[0].action, 'SAME');
  assert.deepEqual(ck([row({ loss_tol_pct: 2.5 })]).meters[0].action, 'SAME');
  ok(owner.write('meter.import', { file_name: 'x.xlsx', meters: [row({ loss_tol_pct: '' })], readings: [] }));
  assert.equal(meterRow(env, ids['E-TONG']).loss_tol_pct, null);
  // Thêm đồng hồ mới kèm ngưỡng
  ok(owner.write('meter.import', { file_name: 'x.xlsx', meters: [{ row: 3, meter_code: 'N-TONG', name_vi: 'Nước tổng 2', utility_type: 'WATER', area_code: 'KV-A', loss_tol_pct: 7 }], readings: [] }));
  assert.equal(env.rows('Meters').find((m) => m.meter_code === 'N-TONG').loss_tol_pct, 7);
});
