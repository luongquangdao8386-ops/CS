// Điện nước Phiên 4 (d1.10): báo cáo tháng điện nước — tổng theo loại (không cộng tổng với nhánh), theo ngày (ngày D = đọc đầu ngày D+1 −
// đọc đầu ngày D), tháng trước, cân bằng tổng – nhánh (ngưỡng chung Settings), lọc loại / khu vực / một đồng hồ tổng (cân bằng từng ngày),
// quyền theo khu vực, PDF A4 dọc mỗi loại một trang (logo, mã biểu BM-CĐ-08-01, ảnh biểu đồ app gửi, mã BC)
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, linkMe, uuid, fakePngB64, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-11-05T10:00:00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

function setSetting(env, key, value) {
  const g = env.g;
  g.dbReset_();
  g.withWriteLock_(() => g.writeSetting_(key, value, 'TEST'));
  env.cache.remove('cfg:settings');
  g.dbReset_();
}

/**
 * Đồng hồ điện tổng E-TONG (100 kWh/ngày) có hai nhánh E-N1 (60) và E-N2 (38) → chênh lệch 2 kWh/ngày = 2 %; nước W-01 (5 m³/ngày,
 * thiếu lần đọc 10/10); điện khu vực B E-B1. Đọc lúc 07:00 mỗi ngày từ 01/10 tới 02/11.
 */
function setup() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const mk = (code, extra) => {
    const id = uuid();
    ok(owner.write('meter.edit', { meter_id: id, meter_code: code, name_vi: 'Đồng hồ ' + code, utility_type: 'ELECTRICITY', area_id: 'loc-a', ...extra }));
    return id;
  };
  const ids = {};
  ids['E-TONG'] = mk('E-TONG');
  ids['E-N1'] = mk('E-N1', { parent_meter_id: ids['E-TONG'] });
  ids['E-N2'] = mk('E-N2', { parent_meter_id: ids['E-TONG'] });
  ids['W-01'] = mk('W-01', { utility_type: 'WATER' });
  ids['E-B1'] = mk('E-B1', { area_id: 'loc-b' });
  const rate = { 'E-TONG': [10000, 100], 'E-N1': [5000, 60], 'E-N2': [2000, 38], 'W-01': [300, 5], 'E-B1': [700, 10] };
  for (let i = 0; i <= 32; i++) {
    const day = addDays('2026-10-01', i);
    for (const [code, [base, step]] of Object.entries(rate)) {
      if (code === 'W-01' && day === '2026-10-10') continue;
      ok(owner.write('reading.create', { reading_id: uuid(), meter_id: ids[code], measured_at: day + 'T07:00:00+07:00', cumulative_value: base + step * i }));
    }
  }
  return { env, owner, ids };
}

let S = null;
const shared = () => S || (S = setup());
const report = (c, p) => ok(c.call('meter.report', p)).data;

test('báo cáo tháng 10: tổng chỉ cộng đồng hồ tổng (không cộng nhánh), theo ngày, cân bằng tổng – nhánh trong ngưỡng 3 %, ngưỡng đổi → vượt ngưỡng', () => {
  const { env, owner, ids } = shared();
  const d = report(owner, { ym: '2026-10' });
  assert.deepEqual([d.period_start, d.period_end, d.prev_start, d.prev_end], ['2026-10-01', '2026-10-31', '2026-09-01', '2026-09-30']);
  assert.deepEqual(d.types, ['ELECTRICITY', 'WATER']);
  assert.equal(d.form_code, 'BM-CĐ-08-01');
  assert.deepEqual(d.tol, { ELECTRICITY: 3, WATER: 5 });
  const row = (c) => d.rows.find((r) => r.meter_code === c);
  assert.deepEqual(d.rows.map((r) => r.meter_code), ['E-B1', 'E-TONG', 'E-N1', 'E-N2', 'W-01']);
  assert.deepEqual([row('E-TONG').status, row('E-TONG').consumption, row('E-TONG').opening_value, row('E-TONG').closing_value], ['OK', 3100, 10000, 13100]);
  assert.deepEqual([row('E-N1').in_total, row('E-N1').parent_code, row('E-TONG').in_total, row('E-TONG').area_code], [false, 'E-TONG', true, row('E-TONG').area_code]);
  assert.equal(row('W-01').consumption, 155);
  // Tổng điện = E-TONG + E-B1 (nhánh không cộng), nước = W-01
  assert.deepEqual([d.totals.ELECTRICITY.consumption, d.totals.ELECTRICITY.meters, d.totals.ELECTRICITY.partial], [3100 + 310, 2, false]);
  assert.equal(d.totals.WATER.consumption, 155);
  // Tháng trước (tháng 9): đồng hồ đọc lần đầu 01/10 nên chưa thuộc tháng 9 → không có tổng (d1.52; trước đó là dòng "Mốc gốc" thiếu số)
  assert.deepEqual(d.prev_totals, {});
  // Theo ngày: 31 ngày; điện mỗi ngày 100 + 10; nước thiếu lần đọc 10/10 → ngày 9/10 và 10/10 không có số
  assert.equal(d.daily.days.length, 31);
  assert.deepEqual(d.daily.totals.ELECTRICITY.v.slice(0, 3), [110, 110, 110]);
  assert.ok(d.daily.totals.ELECTRICITY.st.every((s) => s === 'ok'));
  const w = d.daily.totals.WATER;
  assert.deepEqual([w.v[7], w.v[8], w.v[9], w.v[10]], [5, null, null, 5]);
  assert.deepEqual([w.st[8], w.st[9]], ['none', 'none']);
  const wm = d.daily.meters.find((m) => m.meter_code === 'W-01');
  assert.deepEqual([wm.o[0], wm.t[0], wm.s[8], wm.o[9]], [300, '07:00', 'MISSING_READING', null]);
  // Cân bằng: một dòng E-TONG, cộng nhánh 98 × 31, chênh lệch 62 = 2 % → trong ngưỡng
  assert.equal(d.balance.length, 1);
  const b = d.balance[0];
  assert.deepEqual([b.meter_code, b.consumption, b.children_sum, b.loss, b.pct, b.tol, b.status, b.children_n], ['E-TONG', 3100, 3038, 62, 2, 3, 'OK', 2]);
  assert.deepEqual(b.children.map((x) => [x.meter_code, x.consumption]), [['E-N1', 1860], ['E-N2', 1178]]);
  assert.equal(d.balance_daily, null);
  // Ngưỡng chung điện 1 % → vượt ngưỡng
  setSetting(env, 'meter_loss_tol_elec', 1);
  const d2 = report(owner, { ym: '2026-10' });
  assert.deepEqual([d2.tol.ELECTRICITY, d2.balance[0].tol, d2.balance[0].status], [1, 1, 'OVER']);
  setSetting(env, 'meter_loss_tol_elec', 3);
  assert.ok(ids['E-TONG']);
});

test('lọc: một loại; khu vực; một đồng hồ tổng → đồng hồ đó + nhánh, cân bằng từng ngày; tháng đang chạy: kỳ chưa kết thúc, thiếu số, chưa tới', () => {
  const { owner, ids } = shared();
  const w = report(owner, { ym: '2026-10', utility_type: 'WATER' });
  assert.deepEqual([w.types, w.rows.map((r) => r.meter_code), w.balance.length], [['WATER'], ['W-01'], 0]);
  const a = report(owner, { ym: '2026-10', area_id: 'loc-b' });
  assert.deepEqual([a.types, a.rows.map((r) => r.meter_code), a.filters.area.name_vi.length > 0], [['ELECTRICITY'], ['E-B1'], true]);
  const m = report(owner, { ym: '2026-10', meter_id: ids['E-TONG'] });
  assert.deepEqual(m.rows.map((r) => r.meter_code), ['E-TONG', 'E-N1', 'E-N2']);
  assert.deepEqual([m.totals.ELECTRICITY.consumption, m.filters.meter.meter_code], [3100, 'E-TONG']);
  assert.ok(m.balance_daily);
  assert.equal(m.balance_daily.days.length, 31);
  assert.deepEqual([m.balance_daily.v[0], m.balance_daily.c[0], m.balance_daily.loss[0], m.balance_daily.pct[0], m.balance_daily.st[0]], [100, 98, 2, 2, 'ok']);
  // Một nhánh lọc riêng: không có cân bằng
  const n = report(owner, { ym: '2026-10', meter_id: ids['E-N1'] });
  assert.deepEqual([n.rows.map((r) => r.meter_code), n.balance.length, n.balance_daily, n.totals.ELECTRICITY.consumption], [['E-N1'], 0, null, 1860]);
  // Tháng 11 (hôm nay 05/11, chỉ số tới 02/11): kỳ chưa kết thúc; ngày 01/11 đủ số, 02–04/11 thiếu, 05/11 đang mở, từ 06/11 chưa tới
  const cur = report(owner, { ym: '2026-11' });
  const t = cur.rows.find((r) => r.meter_code === 'E-TONG');
  assert.equal(t.status, 'OPEN_PERIOD');
  assert.equal(cur.balance[0].status, 'OPEN');
  const st = cur.daily.totals.ELECTRICITY.st;
  assert.deepEqual([st[0], st[1], st[3], st[4], st[5], st[29]], ['ok', 'none', 'none', 'open', 'future', 'future']);
  // Tháng trước (tháng 10) đủ số
  assert.deepEqual([cur.prev_totals.ELECTRICITY.consumption, cur.prev_totals.ELECTRICITY.partial], [3410, false]);
  // Sai tháng / loại
  assert.equal(errCode(owner.call('meter.report', { ym: '2026-13' })), 'INVALID_VALUE');
  assert.equal(errCode(owner.call('meter.report', { ym: '2026-10', utility_type: 'GAS' })), 'INVALID_VALUE');
  assert.equal(owner.call('meter.report', { ym: '2026-10', meter_id: uuid() }).code, 'NOT_FOUND');
});

test('quyền: Tra cứu (cấp 1) xem được; người khu vực B chỉ thấy đồng hồ khu vực B, đồng hồ khu vực A → FORBIDDEN; không có đồng hồ → PDF NO_DATA', () => {
  const { env, owner, ids } = shared();
  const c1 = userClient(env, 'TC-B', 1, '583931', 'loc-b');
  const d = report(c1, { ym: '2026-10' });
  assert.deepEqual([d.types, d.rows.map((r) => r.meter_code), d.balance.length], [['ELECTRICITY'], ['E-B1'], 0]);
  assert.equal(c1.call('meter.report', { ym: '2026-10', meter_id: ids['E-TONG'] }).code, 'FORBIDDEN');
  assert.equal(errCode(c1.call('meter.reportPdf', { ym: '2026-10', utility_type: 'WATER' })), 'NO_DATA');
  ok(c1.call('meter.reportPdf', { ym: '2026-10' }));
  assert.equal(errCode(owner.call('meter.reportPdf', { ym: '2025-01' })), 'NO_DATA');
});

test('PDF: A4 dọc, mỗi loại một trang (Điện rồi Nước), mã biểu mẫu + số BC + chân trang, ảnh biểu đồ app gửi, bảng theo ngày hai nửa, cân bằng, không lộ khóa nhãn', () => {
  const { env, owner, ids } = shared();
  const png = fakePngB64();
  const r = ok(owner.call('meter.reportPdf', { ym: '2026-10', charts: { ELECTRICITY: png, WATER: 'không phải ảnh' } })).data;
  assert.match(r.report_code, /^BC-\d{4}-\d{3}$/);
  assert.equal(r.file_name, `${r.report_code}_dien-nuoc_2026-10.pdf`);
  assert.ok(r.content_b64.length > 0);
  const doc = [...env.drive._docs.values()].pop();
  assert.deepEqual([doc.page.w, doc.page.h], [595, 842]);
  const text = doc.text();
  const pages = text.split('[PAGE]');
  assert.equal(pages.length, 2);
  assert.match(pages[0], /BÁO CÁO ĐIỆN NƯỚC THÁNG — ĐIỆN/);
  assert.match(pages[1], /BÁO CÁO ĐIỆN NƯỚC THÁNG — NƯỚC/);
  assert.match(pages[0], /Mã biểu mẫu[^:\n]*: BM-CĐ-08-01/);
  assert.match(pages[0], new RegExp(r.report_code));
  // Ảnh biểu đồ: chỉ trang Điện (ảnh nước sai → bỏ qua, PDF vẫn dựng)
  assert.equal((pages[0].match(/\[IMAGE\]/g) || []).length, 1);
  assert.equal((pages[1].match(/\[IMAGE\]/g) || []).length, 0);
  // Ô tóm tắt, cân bằng, bảng theo ngày (01/10 … | 17/10 …), chi tiết đồng hồ
  assert.match(pages[0], /Tiêu thụ tháng[^\n]*\n?[^\n]*3 410 kWh/);
  assert.match(pages[0], /E-TONG · Đồng hồ E-TONG/);
  assert.match(pages[0], /3 100 \| 3 038 \| 62 \(2 %\) \| 3 % \| Trong ngưỡng/);
  assert.match(pages[0], /E-B1 \| E-TONG \| E-N1 ↳ \| E-N2 ↳ \| Tổng\n合计 \(kWh\)/);
  assert.match(pages[0], /01\/10 T5 周四 \| 10 \| 100 \| 60 \| 38 \| 110/);
  // Nước một đồng hồ: Ngày | Chỉ số đầu ngày (giờ đọc) | Tiêu thụ, hai nửa 1–16 | 17–31
  assert.match(pages[1], /01\/10 T5 周四 \| 300  07:00 \| 5 \| 17\/10 T7 周六 \| 380  07:00 \| 5/);
  assert.match(pages[1], /09\/10 T6 周五 \| 340  07:00 \| — \| 25\/10 CN 周日/);
  assert.match(pages[1], /10\/10 T7 周六 \| — \| — \|/);
  assert.match(pages[1], /W-01 · Đồng hồ W-01/);
  assert.doesNotMatch(text, /\b(mr|bal|balance_status|utility_status|rpt|ut)\.[a-z_]+/);
  assert.match(doc.footer.getText(), new RegExp('^BM-CĐ-08-01 · Báo cáo điện nước tháng · ' + r.report_code));
  // Mã biểu mẫu đổi trong Cấu hình; lọc một đồng hồ tổng: phân bổ theo nhánh + cân bằng theo ngày, tên tệp theo mã đồng hồ
  setSetting(env, 'utility_form_code', 'BM-CĐ-08-02');
  const r2 = ok(owner.call('meter.reportPdf', { ym: '2026-10', meter_id: ids['E-TONG'] })).data;
  assert.equal(r2.file_name, `${r2.report_code}_E-TONG_2026-10.pdf`);
  const t2 = [...env.drive._docs.values()].pop().text();
  assert.doesNotMatch(t2, /\[PAGE\]/);
  assert.match(t2, /BM-CĐ-08-02/);
  assert.match(t2, /Phân bổ theo nhánh · 按分表分配 · E-TONG/);
  assert.match(t2, /Cân bằng theo ngày/);
  assert.match(t2, /01\/10 T5 周四 \| 100 \| 98 \| 2 \(2 %\)/);
  setSetting(env, 'utility_form_code', 'BM-CĐ-08-01');
  // Nhật ký
  const au = env.rows('AuditLogs').filter((a) => a.action === 'meter.reportPdf');
  assert.ok(au.length >= 2);
});

test('Cấu hình: mã biểu mẫu ≤ 40 ký tự, ngưỡng 0–50 %', () => {
  const { owner } = shared();
  ok(owner.pin(OWNER_PIN));
  const set = (changes) => owner.write('settings.edit', { changes, reason: 'test' });
  assert.equal(errCode(set({ meter_loss_tol_water: 60 })), 'INVALID_VALUE');
  assert.equal(errCode(set({ utility_form_code: 'X'.repeat(41) })), 'INVALID_VALUE');
  ok(set({ meter_loss_tol_water: 4.5, utility_form_code: 'BM-CĐ-08-01/B' }));
  const d = report(owner, { ym: '2026-10' });
  assert.deepEqual([d.tol.WATER, d.form_code], [4.5, 'BM-CĐ-08-01/B']);
  ok(set({ meter_loss_tol_water: 5, utility_form_code: 'BM-CĐ-08-01' }));
});
