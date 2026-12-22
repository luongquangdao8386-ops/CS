// d1.39: báo cáo điện nước theo năm — 12 kỳ tháng B1 (tháng N = đọc 01/N → đọc 01/N+1), tổng không cộng nhánh, năm trước + so sánh,
// tháng đang chạy / thiếu số, kỳ cả năm tới hết tháng đã xong, cân bằng cả năm và theo tháng (lọc đồng hồ tổng), PDF, quyền, lỗi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, linkMe, uuid, fakePngB64, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-19T10:00:00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const firstOf = (y, m) => `${y}-${String(m).padStart(2, '0')}-01`;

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
  const read = (code, day, v) => ok(owner.write('reading.create', { reading_id: uuid(), meter_id: ids[code], measured_at: day + 'T07:00:00+07:00', cumulative_value: v }));
  // E-TONG: 3 000 kWh/tháng năm 2025, 3 300 kWh/tháng năm 2026; đọc 01 mỗi tháng từ 01/01/2025 tới 01/12/2026
  let v = 10000;
  for (let i = 0; i < 24; i++) {
    const y = 2025 + Math.floor(i / 12), m = (i % 12) + 1;
    read('E-TONG', firstOf(y, m), v);
    v += y === 2025 ? 3000 : 3300;
  }
  // Nhánh năm 2026: 2 000 + 1 250 = 3 250 → chênh 50 (1,52 %); nước 100 m³/tháng, thiếu lần đọc 01/06
  for (let m = 1; m <= 12; m++) {
    read('E-N1', firstOf(2026, m), 5000 + 2000 * (m - 1));
    read('E-N2', firstOf(2026, m), 1000 + 1250 * (m - 1));
    if (m !== 6) read('W-01', firstOf(2026, m), 300 + 100 * (m - 1));
  }
  return { env, owner, ids };
}

let S = null;
const shared = () => S || (S = setup());
const year = (c, p) => ok(c.call('meter.reportYear', p)).data;

test('năm 2026: 12 tháng theo B1, tổng chỉ đồng hồ tổng, tháng 12 đang chạy, năm trước + so sánh, kỳ cả năm tới 30/11, cân bằng', () => {
  const { owner } = shared();
  const d = year(owner, { year: 2026 });
  assert.equal(d.months.length, 12);
  assert.deepEqual([d.months[0], d.months[11], d.through, d.prev_ok], ['2026-01', '2026-12', '2026-11-30', true]);
  assert.deepEqual(d.types, ['ELECTRICITY', 'WATER']);
  const e = d.mtot.ELECTRICITY;
  assert.deepEqual(e.v.slice(0, 11), Array(11).fill(3300));
  assert.deepEqual([e.v[11], e.st[11], e.st[0]], [null, 'open', 'ok']);
  assert.deepEqual(e.pv, Array(12).fill(3000));
  assert.ok(e.pst.every((s) => s === 'ok'));
  const w = d.mtot.WATER;
  assert.deepEqual([w.v[3], w.v[4], w.v[5], w.v[6], w.st[4], w.st[5]], [100, null, null, 100, 'none', 'none']);
  assert.equal(w.pv, undefined); // năm trước không có số nước → không so sánh
  const row = (c) => d.rows.find((r) => r.meter_code === c);
  assert.deepEqual(d.rows.map((r) => r.meter_code), ['E-TONG', 'E-N1', 'E-N2', 'W-01']);
  assert.deepEqual([row('E-TONG').status, row('E-TONG').consumption, row('E-TONG').period_end, row('E-N1').in_total], ['OK', 36300, '2026-11-30', false]);
  assert.deepEqual(row('E-N1').m.v.slice(0, 2), [2000, 2000]);
  assert.equal(d.totals.ELECTRICITY.consumption, 36300);
  assert.equal(d.balance.length, 1);
  assert.deepEqual([d.balance[0].consumption, d.balance[0].children_sum, d.balance[0].loss, d.balance[0].status], [36300, 35750, 550, 'OK']);
  assert.equal(d.balance_monthly, null);
});

test('thống kê năm (utilYearStats_): cộng tháng đủ số, trung bình, tháng cao nhất, so với cùng kỳ năm trước', () => {
  const { env, owner } = shared();
  const d = year(owner, { year: 2026, utility_type: 'ELECTRICITY' });
  const s = env.g.utilYearStats_(d.mtot.ELECTRICITY);
  assert.deepEqual([s.ok, s.past, s.sum, s.avg, s.max, s.maxI, s.same, s.cur, s.prev, s.change, s.prevOk, s.prevSum],
    [11, 12, 36300, 3300, 3300, 0, 11, 36300, 33000, 10, 12, 36000]);
  // Năm 2025: cả 12 tháng đủ số, năm trước (2024) không có số
  const p = year(owner, { year: 2025 });
  // Nước có lần đọc đầu tiên 01/01/2026 07:00 = số mở của năm 2026 → không thuộc năm 2025, không in trang nước trống (d1.52)
  assert.deepEqual([p.types, p.through, p.mtot.ELECTRICITY.v[11], p.mtot.ELECTRICITY.pv], [['ELECTRICITY'], '2025-12-31', 3000, undefined]);
  assert.equal(p.rows.find((r) => r.meter_code === 'E-TONG').consumption, 36000);
});

test('lọc một đồng hồ tổng → cân bằng từng tháng; lỗi năm; PDF có ảnh biểu đồ, mã BC, nhật ký', () => {
  const { env, owner, ids } = shared();
  const m = year(owner, { year: 2026, meter_id: ids['E-TONG'] });
  assert.deepEqual(m.rows.map((r) => r.meter_code), ['E-TONG', 'E-N1', 'E-N2']);
  const bm = m.balance_monthly;
  assert.ok(bm);
  assert.deepEqual([bm.months.length, bm.v[0], bm.c[0], bm.loss[0], bm.st[0], bm.st[11]], [12, 3300, 3250, 50, 'ok', 'open']);
  assert.equal(errCode(owner.call('meter.reportYear', { year: 2027 })), 'INVALID_VALUE');
  assert.equal(errCode(owner.call('meter.reportYear', { year: 'abc' })), 'INVALID_VALUE');
  assert.equal(errCode(owner.call('meter.reportYear', { year: 2026, utility_type: 'GAS' })), 'INVALID_VALUE');
  assert.equal(owner.call('meter.reportYear', { year: 2026, meter_id: uuid() }).code, 'NOT_FOUND');
  assert.equal(errCode(owner.call('meter.reportYearPdf', { year: 2020 })), 'NO_DATA');
  const png = fakePngB64();
  owner.pin(OWNER_PIN);
  ok(owner.write('report.logo.set', { mime_type: 'image/png', content_b64: fakePngB64() }));
  const r = ok(owner.call('meter.reportYearPdf', { year: 2026, charts: { ELECTRICITY: png, WATER: 'không phải ảnh' } })).data;
  assert.match(r.file_name, /^BC-\d{4}-\d{3}_dien-nuoc_nam-2026\.pdf$/);
  assert.equal(r.mime_type, 'application/pdf');
  // d1.40: một tờ mỗi loại — logo cạnh tiêu đề (không ở đầu trang), bảng theo tháng chia hai nửa 1–6 | 7–12, Cả năm cuối nửa phải
  const doc = [...env.drive._docs.values()].pop();
  assert.equal(doc.header, null);
  assert.equal(doc.body.children.filter((x) => x.kind === 'pb').length, 1); // 2 loại → đúng 1 ngắt trang
  const tbls = doc.body.children.filter((x) => x.kind === 'table');
  assert.ok(tbls[0].rows[0].cells[0].children[0].images.length === 1, 'logo ở ô đầu hàng tiêu đề');
  // Điện 3 đồng hồ (E-TONG, E-N1, E-N2): Tháng | 3 đồng hồ | Tổng = 5 cột mỗi nửa (bỏ cột năm trước để chia đôi được)
  const grid = tbls.find((t) => t.rows[0].cells.length === 10 && /Tháng/.test(t.rows[0].cells[5].getText()));
  assert.ok(grid, 'bảng tháng chia đôi (5 cột × 2)');
  assert.equal(grid.rows.length, 8);
  const cell = (r, c) => grid.rows[r].cells[c].getText();
  assert.deepEqual([cell(1, 0), cell(1, 5), cell(6, 0), cell(6, 5), cell(1, 4), cell(1, 9)], ['01/2026', '07/2026', '06/2026', '12/2026', '3 300', '3 300']);
  assert.match(cell(7, 5), /^Cả năm/);
  assert.deepEqual([cell(7, 9), cell(7, 0)], ['36 300', '']);
  // Nước một đồng hồ: Tháng | Tổng mỗi nửa
  assert.ok(tbls.some((t) => t.rows[0].cells.length === 4 && t.rows.length === 8 && /^Cả năm/.test(t.rows[7].cells[2].getText())));
  const r2 = ok(owner.call('meter.reportYearPdf', { year: 2026, meter_id: ids['E-TONG'] })).data;
  assert.match(r2.file_name, /_E-TONG_nam-2026\.pdf$/);
  const au = env.rows('AuditLogs').filter((a) => a.action === 'meter.reportYearPdf');
  assert.equal(au.length, 2);
});
