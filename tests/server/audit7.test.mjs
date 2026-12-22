// d1.52 (Checksheet – Rà soát phiên 7): điện nước – báo cáo (chốt kỳ, tháng, năm, thất thoát) — mỗi lỗi một nhóm test tái hiện + tính tay đối chiếu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, linkMe, uuid, OWNER_PIN } from '../helpers.mjs';

const T = (s) => s + ':00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

function setup(now) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  owner.pin(OWNER_PIN);
  const ids = {};
  const add = (code, extra = {}) => {
    ids[code] = uuid();
    const x = { ...extra };
    if (x.parent) { x.parent_meter_id = ids[x.parent]; delete x.parent; }
    ok(owner.write('meter.edit', { meter_id: ids[code], meter_code: code, name_vi: 'Đồng hồ ' + code, utility_type: 'ELECTRICITY', area_id: 'loc-a', ...x }));
    return ids[code];
  };
  const read = (code, at, v, extra = {}) => ok(owner.write('reading.create', { reading_id: uuid(), meter_id: ids[code], measured_at: T(at), cumulative_value: v, ...extra }));
  /** Đọc 07:00 ngày 01 mỗi tháng: từ tháng `from`, các số lũy kế vals */
  const monthly = (code, from, vals) => vals.forEach((v, i) => {
    const [y, m] = from.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 10);
    if (v !== null) read(code, d + 'T07:00', v);
  });
  const daily = (code, from, n, base, step) => { for (let i = 0; i < n; i++) read(code, addDays(from, i) + 'T07:00', base + step * i); };
  const edit = (code, p) => {
    const m = env.rows('Meters').find((x) => x.meter_id === ids[code]);
    return owner.write('meter.edit', { meter_id: ids[code], ...p }, { expected_version: m.record_version });
  };
  const retire = (code) => ok(edit(code, { active: false, reason: 'tháo đồng hồ' }));
  const month = (ym, p = {}, c = owner) => ok(c.call('meter.report', { ym, ...p })).data;
  const year = (y, p = {}, c = owner) => ok(c.call('meter.reportYear', { year: y, ...p })).data;
  const bal = (d, code) => d.balance.find((r) => r.meter_code === code);
  const row = (d, code) => d.rows.find((r) => r.meter_code === code);
  return { env, owner, ids, add, read, monthly, daily, edit, retire, month, year, bal, row };
}

/* ---------------- P1–P2: đồng hồ đã ngừng dùng ---------------- */

test('P1. Nhánh ngừng dùng từ lâu không làm cân bằng của đồng hồ tổng "Thiếu số đo" mãi (báo cáo tháng, từng ngày, năm, báo thất thoát)', () => {
  const s = setup('2026-12-05T10:00:00+07:00');
  s.add('TONG'); s.add('N1', { parent: 'TONG' }); s.add('CU', { parent: 'TONG' });
  s.monthly('TONG', '2026-08', [0, 1000, 2000, 3000, 4000]);
  s.monthly('N1', '2026-08', [0, 700, 1500, 2400, 3300]);
  s.monthly('CU', '2026-08', [0, 200]); // đọc lần cuối 01/09, rồi tháo
  s.retire('CU');
  // Tháng 8 còn đủ cả hai nhánh: 1000 − (700 + 200) = 100
  const aug = s.bal(s.month('2026-08'), 'TONG');
  assert.deepEqual([aug.children_n, aug.children_sum, aug.loss, aug.status], [2, 900, 100, 'OVER']);
  const nov = s.month('2026-11');
  const b = s.bal(nov, 'TONG');
  assert.deepEqual([b.children_n, b.children_sum, b.loss, b.pct, b.status, b.missing], [1, 900, 100, 10, 'OVER', []]);
  assert.equal(s.row(nov, 'CU'), undefined);
  const one = s.month('2026-11', { meter_id: s.ids.TONG });
  assert.notEqual(one.balance_daily, null);
  const al = ok(s.owner.call('meter.balanceAlerts', {})).data;
  assert.deepEqual(al.items.map((x) => [x.meter_code, x.pct]), [['TONG', 10]]);
  const y = s.year(2026, { meter_id: s.ids.TONG });
  assert.deepEqual(y.balance_monthly.st.slice(7, 12), ['over', 'over', 'over', 'over', 'open']);
  assert.deepEqual(y.balance_monthly.c.slice(7, 11), [900, 800, 900, 900]);
});

test('P2. Đồng hồ ngừng dùng: các kỳ sau lần đọc cuối không tính là thiếu số — tổng tháng đủ, tổng năm không mất các tháng sau khi tháo', () => {
  const s = setup('2026-12-05T10:00:00+07:00');
  s.add('E1'); s.add('E2');
  s.monthly('E1', '2026-08', [0, 100, 200, 300, 400]);
  s.monthly('E2', '2026-08', [0, 50, 100]); // số cuối 01/10, tháo
  s.retire('E2');
  const y = s.year(2026).mtot.ELECTRICITY;
  assert.deepEqual([y.v.slice(7), y.st.slice(7)], [[150, 150, 100, 100, null], ['ok', 'ok', 'ok', 'ok', 'open']]);
  // Từng tháng: đúng bằng ô của năm
  ['2026-08', '2026-09', '2026-10', '2026-11'].forEach((ym, i) => {
    const t = s.month(ym).totals.ELECTRICITY;
    assert.deepEqual([ym, t.consumption, t.partial, t.missing], [ym, y.v[7 + i], false, 0]);
  });
  assert.deepEqual(s.month('2026-10').rows.map((r) => r.meter_code), ['E1']);
  // Tháng trước (tháng 9) trên báo cáo tháng 10 = số của chính báo cáo tháng 9, dù E2 không còn trong tháng 10
  assert.equal(s.month('2026-10').prev_totals.ELECTRICITY.consumption, 150);
  // Tổng hợp khoảng ngày (meter.summary) cùng quy tắc
  const sum = ok(s.owner.call('meter.summary', { ym: '2026-10' })).data;
  assert.deepEqual([sum.totals.ELECTRICITY.consumption, sum.totals.ELECTRICITY.partial], [100, false]);
});

test('P2b. Tháo giữa tháng: tháng tháo vẫn báo thiếu số cuối kỳ (không đoán), theo ngày chỉ thiếu ngày đọc cuối trở về trước; đồng hồ còn dùng mà quên đọc vẫn là thiếu số', () => {
  const s = setup('2026-12-05T10:00:00+07:00');
  s.add('E1'); s.add('E2'); s.add('E3');
  s.daily('E1', '2026-11-01', 34, 1000, 100);
  s.daily('E2', '2026-11-01', 10, 500, 10); // đọc tới 10/11 rồi tháo
  s.retire('E2');
  s.daily('E3', '2026-11-01', 20, 300, 5); // còn dùng, quên đọc từ 21/11
  const d = s.month('2026-11');
  assert.deepEqual([s.row(d, 'E2').status, s.row(d, 'E2').missing_side], ['MISSING_READING', 'CLOSING']);
  assert.deepEqual([s.row(d, 'E3').status, d.totals.ELECTRICITY.missing], ['MISSING_READING', 2]);
  const t = d.daily.totals.ELECTRICITY;
  assert.deepEqual([t.v[8], t.st[8]], [115, 'ok']);            // 09/11: đủ ba đồng hồ
  assert.deepEqual([t.v[9], t.st[9]], [105, 'ok']);            // 10/11: E2 đọc lần cuối lúc 07:00 rồi tháo
  assert.deepEqual([t.v[15], t.st[15]], [105, 'ok']);          // 16/11: E2 đã tháo → không phải thiếu số
  assert.deepEqual([t.v[24], t.st[24]], [100, 'partial']);     // 25/11: E3 quên đọc → vẫn báo thiếu
  // Xem đồng hồ còn dùng: vẫn "Thiếu số đo"
  const v = ok(s.owner.call('meter.view', { meter_id: s.ids.E3, date: '2026-11-25' })).data;
  assert.equal(v.periods[v.periods.length - 1].status, 'MISSING_READING');
});

/* ---------------- P3–P4: đồng hồ mới ---------------- */

test('P3. Đồng hồ mới đọc lần đầu sáng 01/11 không làm tháng 10 thành thiếu số; đọc lần đầu 15/11 thì ngày 14/11 vẫn đủ số', () => {
  const s = setup('2026-12-05T10:00:00+07:00');
  s.add('E1');
  s.monthly('E1', '2026-08', [0, 100, 200, 300, 400]);
  const before = s.month('2026-10');
  assert.deepEqual([before.totals.ELECTRICITY.consumption, before.totals.ELECTRICITY.partial, before.rows.length], [100, false, 1]);
  s.add('MOI');
  s.monthly('MOI', '2026-11', [5000, 5040]);
  const after = s.month('2026-10');
  assert.deepEqual([after.totals.ELECTRICITY.consumption, after.totals.ELECTRICITY.partial, after.rows.map((r) => r.meter_code)], [100, false, ['E1']]);
  const y = s.year(2026).mtot.ELECTRICITY;
  assert.deepEqual([y.v.slice(7), y.st.slice(7)], [[100, 100, 100, 140, null], ['ok', 'ok', 'ok', 'ok', 'open']]);
  assert.equal(s.month('2026-11').totals.ELECTRICITY.consumption, 140);
  // Theo ngày
  const q = setup('2026-12-05T10:00:00+07:00');
  q.add('E1'); q.add('MOI');
  q.daily('E1', '2026-11-01', 34, 0, 100);
  q.daily('MOI', '2026-11-15', 20, 700, 7);
  const t = q.month('2026-11').daily.totals.ELECTRICITY;
  assert.deepEqual([t.v[12], t.v[13], t.v[14]], [100, 100, 107]);
  assert.deepEqual([t.st[12], t.st[13], t.st[14]], ['ok', 'ok', 'ok']);
  // Trang đồng hồ vẫn chỉ ra ngày mốc gốc
  const v = ok(q.owner.call('meter.view', { meter_id: q.ids.MOI, date: '2026-11-16' })).data;
  assert.deepEqual(v.periods.slice(-3).map((p) => p.status), ['BASELINE', 'OK', 'OK']);
});

test('P4. Thêm nhánh mới không làm cân bằng các tháng trước thành "Thiếu số đo"; nhánh chưa đọc lần nào thì vẫn báo thiếu', () => {
  const s = setup('2026-12-05T10:00:00+07:00');
  s.add('TONG'); s.add('N1', { parent: 'TONG' });
  s.monthly('TONG', '2026-08', [0, 1000, 2000, 3000, 4000]);
  s.monthly('N1', '2026-08', [0, 990, 1980, 2970, 3700]);
  s.add('N2', { parent: 'TONG' });
  assert.deepEqual([s.bal(s.month('2026-10'), 'TONG').status, s.bal(s.month('2026-10'), 'TONG').missing], ['MISSING', ['N2']]);
  s.monthly('N2', '2026-11', [0, 250]);
  const o = s.bal(s.month('2026-10'), 'TONG');
  assert.deepEqual([o.children_n, o.children_sum, o.loss, o.status, o.missing], [1, 990, 10, 'OK', []]);
  const n = s.bal(s.month('2026-11'), 'TONG');
  assert.deepEqual([n.children_n, n.children_sum, n.loss, n.status], [2, 980, 20, 'OK']);
  const y = s.year(2026, { meter_id: s.ids.TONG });
  assert.deepEqual(y.balance_monthly.c.slice(7, 11), [990, 990, 990, 980]);
  assert.deepEqual(y.balance_monthly.st.slice(7, 11), ['ok', 'ok', 'ok', 'ok']);
});

/* ---------------- P5: đồng hồ tổng lắp sau, cấp trung gian ngoài báo cáo ---------------- */

test('P5. Đồng hồ tổng lắp sau các nhánh: tháng (ngày) chưa có đồng hồ tổng thì tổng = cộng nhánh, bằng đúng báo cáo của tháng đó; ô Tháng trước cũng vậy', () => {
  const s = setup('2026-12-05T10:00:00+07:00');
  s.add('N1'); s.add('N2');
  s.monthly('N1', '2026-08', [0, 60, 120, 180, 240]);
  s.monthly('N2', '2026-08', [0, 30, 60, 90, 120]);
  s.add('TONG');
  s.monthly('TONG', '2026-10', [0, 95, 190]); // lắp 01/10
  ok(s.edit('N1', { parent_meter_id: s.ids.TONG })); ok(s.edit('N2', { parent_meter_id: s.ids.TONG }));
  assert.equal(s.month('2026-09').totals.ELECTRICITY.consumption, 90);
  const y = s.year(2026).mtot.ELECTRICITY;
  assert.deepEqual([y.v.slice(7), y.st.slice(7)], [[90, 90, 95, 95, null], ['ok', 'ok', 'ok', 'ok', 'open']]);
  assert.equal(s.month('2026-10').prev_totals.ELECTRICITY.consumption, 90);
  // Trong tháng: tổng lắp 15/11
  const q = setup('2026-12-05T10:00:00+07:00');
  q.add('TONG'); q.add('N1', { parent: 'TONG' });
  q.daily('N1', '2026-11-01', 34, 0, 9);
  q.daily('TONG', '2026-11-15', 20, 0, 10);
  const t = q.month('2026-11').daily.totals.ELECTRICITY;
  assert.deepEqual([t.v[0], t.v[13], t.v[14], t.v[29]], [9, 9, 10, 10]);
  assert.ok(t.st.every((x) => x === 'ok'));
});

test('P5b. Đồng hồ cấp giữa không nằm trong báo cáo (khu vực khác): cấp dưới của nó không bị cộng hai lần với đồng hồ tổng', () => {
  const s = setup('2026-12-05T10:00:00+07:00');
  s.add('TONG'); s.add('GIUA', { parent: 'TONG', area_id: 'loc-b' }); s.add('CUOI', { parent: 'GIUA' });
  s.monthly('TONG', '2026-10', [0, 1000, 2000]);
  s.monthly('GIUA', '2026-10', [0, 400, 800]);
  s.monthly('CUOI', '2026-10', [0, 100, 200]);
  assert.equal(s.month('2026-11').totals.ELECTRICITY.consumption, 1000);
  const a = s.month('2026-11', { area_id: 'loc-a' });
  assert.deepEqual(a.rows.map((r) => [r.meter_code, r.in_total]), [['CUOI', false], ['TONG', true]].sort((x, y) => (a.rows.findIndex((r) => r.meter_code === x[0]) - a.rows.findIndex((r) => r.meter_code === y[0]))));
  assert.equal(a.totals.ELECTRICITY.consumption, 1000);
  assert.equal(s.year(2026, { area_id: 'loc-a' }).mtot.ELECTRICITY.v[10], 1000);
  const sum = ok(s.owner.call('meter.summary', { ym: '2026-11', area_id: 'loc-a' })).data;
  assert.equal(sum.totals.ELECTRICITY.consumption, 1000);
});

/* ---------------- P6–P7: tháng đã chốt ---------------- */

function lockedSetup(lockArea) {
  const s = setup('2026-12-05T10:00:00+07:00');
  s.add('TONG'); s.add('N1', { parent: 'TONG' }); s.add('N2', { parent: 'TONG' });
  s.monthly('TONG', '2026-10', [0, 1000, 2000]);
  s.monthly('N1', '2026-10', [0, 600, 1200]);
  s.monthly('N2', '2026-10', [0, 390, 780]);
  ok(s.owner.write('month.lock', { ym: '2026-11', ...(lockArea ? { area_ids: [lockArea] } : {}) }));
  return s;
}

test('P6. Tháng đã chốt: đổi đồng hồ tổng, ngưỡng riêng, ngưỡng chung, ngừng dùng sau khi chốt không đổi báo cáo và cân bằng của tháng đó; mở khóa thì theo hiện tại', () => {
  const s = lockedSetup();
  const pick = (d) => ({ rows: d.rows.map((r) => [r.meter_code, r.parent_code, r.in_total, r.active, r.consumption]), tot: d.totals.ELECTRICITY.consumption, bal: d.balance.map((b) => [b.meter_code, b.children_sum, b.loss, b.pct, b.tol, b.tol_own, b.status]) });
  const signed = pick(s.month('2026-11'));
  assert.deepEqual(signed.bal, [['TONG', 990, 10, 1, 3, false, 'OK']]);
  s.add('TONG2');
  ok(s.edit('N2', { parent_meter_id: s.ids.TONG2 }));
  assert.deepEqual(pick(s.month('2026-11')), signed, 'đổi đồng hồ tổng');
  ok(s.edit('TONG', { loss_tol_pct: 0.5 }));
  assert.deepEqual(pick(s.month('2026-11')), signed, 'ngưỡng riêng');
  ok(s.owner.write('settings.edit', { changes: { meter_loss_tol_elec: 0.5 }, reason: 'thử' }));
  assert.deepEqual(pick(s.month('2026-11')), signed, 'ngưỡng chung');
  s.retire('N2');
  assert.deepEqual(pick(s.month('2026-11')), signed, 'ngừng dùng');
  ok(s.owner.write('settings.edit', { changes: { meter_boundary_window_hours: 6, utility_form_code: 'BM-MOI' }, reason: 'thử' }));
  const nov = s.month('2026-11');
  assert.deepEqual([pick(nov), nov.window_hours, nov.form_code], [signed, 24, 'BM-CĐ-08-01'], 'cửa sổ chốt kỳ, mã biểu');
  assert.equal(s.month('2026-12').prev_totals.ELECTRICITY.consumption, 1000, 'ô Tháng trước = báo cáo đã chốt');
  assert.deepEqual([s.month('2026-10').window_hours, s.month('2026-10').totals.ELECTRICITY.ok], [6, 0]);
  ok(s.owner.write('settings.edit', { changes: { meter_boundary_window_hours: 24, utility_form_code: 'BM-CĐ-08-01' }, reason: 'thử' }));
  // Chưa chốt (tháng 10): theo quan hệ hiện tại
  assert.equal(s.bal(s.month('2026-10'), 'TONG').children_n, 1);
  // PDF, hồ sơ tháng dùng cùng số
  ok(s.owner.call('meter.reportPdf', { ym: '2026-11' }));
  assert.match([...s.env.drive._docs.values()].pop().text(), /1 000 \| 990 \| 10 \(1 %\) \| 3 %/);
  ok(s.owner.write('month.unlock', { ym: '2026-11', area_ids: ['*'], reason: 'sửa' }));
  assert.equal(s.bal(s.month('2026-11'), 'TONG').children_n, 1);
});

test('P6b. Đồng hồ chuyển khu vực sau khi tháng đã chốt: báo cáo tháng đó của khu vực cũ vẫn có đồng hồ, khu vực mới không có; tháng sau theo khu vực mới', () => {
  const s = lockedSetup('loc-a');
  const cOf = (d) => d.rows.map((r) => r.meter_code);
  const was = cOf(s.month('2026-11', { area_id: 'loc-a' }));
  assert.equal(was.length, 3);
  ok(s.edit('N2', { area_id: 'loc-b' }));
  assert.deepEqual(cOf(s.month('2026-11', { area_id: 'loc-a' })), was);
  assert.deepEqual(cOf(s.month('2026-11', { area_id: 'loc-b' })), []);
  assert.deepEqual(cOf(s.month('2026-12', { area_id: 'loc-b' })), ['N2']);
  const a = userClient(s.env, 'TBP-A', 3, '583921', 'loc-a');
  const b = userClient(s.env, 'TBP-B', 3, '583922', 'loc-b');
  assert.deepEqual(cOf(s.month('2026-11', {}, a)), was);
  assert.deepEqual(cOf(s.month('2026-12', {}, b)), ['N2']);
  // Người khu vực mới mở báo cáo riêng của đồng hồ đó cho tháng cũ: xem được, không lỗi
  assert.deepEqual(cOf(s.month('2026-11', { meter_id: s.ids.N2 }, b)), ['N2']);
});

test('P6c. Đồng hồ thêm sau khi chốt không vào tháng đã chốt; ảnh chụp quá lớn thì bỏ phần đồng hồ, giữ phần biểu kiểm; ảnh chụp không gửi xuống app', () => {
  const s = lockedSetup();
  s.add('N3', { parent: 'TONG' }); // chưa đọc lần nào
  const b = s.bal(s.month('2026-11'), 'TONG');
  assert.deepEqual([b.status, b.children_n, b.missing], ['OK', 2, []]);
  const l = s.env.rows('MonthLocks')[0];
  assert.deepEqual(l.summary_json.frz.ut.mt[s.ids.N1], [s.ids.TONG, null, 1]);
  assert.equal(s.env.g.lockSlim_(l).summary_json.frz, undefined);
  const g = s.env.g;
  g.dbReset_();
  const mk = () => g.lockFreeze_('2026-11', '*', g.areasById_(), g.readRows_('Machines'), g.readRows_('Assignments'), g.readRows_('Templates'), [], []);
  const max = g.LOCK_FRZ_MAX_, full = JSON.stringify(mk()).length;
  g.LOCK_FRZ_MAX_ = full - 1;
  const cut = mk();
  g.LOCK_FRZ_MAX_ = max;
  assert.ok(cut && cut.ut === undefined && cut.tpl && cut.nov === undefined);
});

test('P7. Ghi cách xử lý thất thoát: tháng đã chốt ở khu vực cũ vẫn khóa khi đồng hồ tổng chuyển khu vực; chuyển vào khu vực đã chốt thì tháng chưa chốt của nó vẫn ghi được', () => {
  const note = (s, c, code) => c.write('meter.balanceNote', { ym: '2026-11', meter_id: s.ids[code], resolution_vi: 'Đã kiểm rò rỉ' });
  const s = lockedSetup('loc-a');
  ok(s.edit('TONG', { area_id: 'loc-b' }));
  assert.equal(errCode(note(s, s.owner, 'TONG')), 'MONTH_LOCKED');
  const q = setup('2026-12-05T10:00:00+07:00');
  q.add('TB', { area_id: 'loc-b' }); q.add('NB', { area_id: 'loc-b', parent: 'TB' });
  q.monthly('TB', '2026-11', [0, 1000]); q.monthly('NB', '2026-11', [0, 800]);
  ok(q.owner.write('month.lock', { ym: '2026-11', area_ids: ['loc-a'] }));
  ok(q.edit('TB', { area_id: 'loc-a' }));
  const b = userClient(q.env, 'TBP-B', 3, '583922', 'loc-b');
  const it = ok(b.call('meter.balanceAlerts', {})).data.items;
  assert.deepEqual(it.map((x) => [x.meter_code, x.area_id, x.status]), [['TB', 'loc-b', 'OVER']]);
  ok(note(q, b, 'TB'));
});

/* ---------------- P8–P9: chữ trên PDF ---------------- */

test('P8. Đồng hồ tổng không chạy (tiêu thụ 0) mà nhánh có số: PDF không in dấu % trống', () => {
  const s = setup('2026-12-05T10:00:00+07:00');
  s.add('TONG'); s.add('N1', { parent: 'TONG' });
  s.monthly('TONG', '2026-11', [500, 500]); s.monthly('N1', '2026-11', [0, 60]);
  ok(s.owner.call('meter.reportPdf', { ym: '2026-11' }));
  const text = [...s.env.drive._docs.values()].pop().text();
  assert.match(text, /-60 kWh/);
  assert.doesNotMatch(text, /-60 kWh · +%/);
});

/* ---------------- Tính tay ---------------- */

test('Tính tay: tháng 11 có hệ số 40, thay đồng hồ, số ước lượng, đọc muộn; cộng ngày = tháng; 12 tháng = cả năm', () => {
  const s = setup('2027-01-05T10:00:00+07:00');
  s.add('CT', { multiplier: 40 });
  // 01/2026 → 01/2027: tăng 12,25 mỗi tháng → 490 kWh/tháng, cả năm 5 880
  s.monthly('CT', '2026-01', Array.from({ length: 13 }, (_, i) => 100 + 12.25 * i));
  const y = s.year(2026);
  assert.deepEqual(y.mtot.ELECTRICITY.v, Array(12).fill(490));
  assert.equal(y.totals.ELECTRICITY.consumption, 5880);
  assert.equal(y.mtot.ELECTRICITY.v.reduce((a, b) => a + b, 0), s.row(y, 'CT').consumption);
  for (const ym of y.months) assert.equal(s.month(ym).totals.ELECTRICITY.consumption, 490);
  // Nước đọc mỗi ngày tháng 12: 0,7 m³/ngày, ngày 10 đọc lúc 13:00; thay đồng hồ 15/12 12:00 (chốt 9,95 → mở 3), 24/12 là số ước lượng
  s.add('NUOC', { utility_type: 'WATER' });
  const r1 = (x) => Math.round(x * 1000) / 1000;
  for (let i = 0; i <= 14; i++) s.read('NUOC', `${addDays('2026-12-01', i)}T${i === 9 ? '13:00' : '07:00'}`, r1(0.7 * i));
  const ev = uuid();
  ok(s.owner.write('meter.event.create', { event_id: ev, meter_id: s.ids.NUOC, event_type: 'REPLACE', event_at: T('2026-12-15T12:00'), closing_value: 9.95, opening_value: 3, new_serial: 'M2', note_vi: 'thay' }));
  ok(s.owner.write('meter.event.approve', { event_id: ev, decision: 'APPROVE', reason: 'tự duyệt' }, { expected_version: s.env.rows('MeterEvents').find((e) => e.event_id === ev).record_version }));
  for (let i = 15; i <= 31; i++) s.read('NUOC', `${addDays('2026-12-01', i)}T07:00`, r1(3 + 0.55 + 0.7 * (i - 15)), i === 23 ? { estimated: true } : {});
  const d = s.month('2026-12', { utility_type: 'WATER' });
  // Tay: (9,95 − 0) + (3 + 0,55 + 0,7 × 16 − 3) = 9,95 + 11,75 = 21,7
  assert.equal(s.row(d, 'NUOC').consumption, 21.7);
  const dv = d.daily.totals.WATER.v;
  assert.equal(r1(dv.reduce((a, b) => a + b, 0)), 21.7);
  assert.equal(dv[14], 0.7); // 15/12: (9,95 − 9,8) + (3,55 − 3)
  assert.deepEqual(d.daily.totals.WATER.e.map((e, i) => (e ? i + 1 : 0)).filter(Boolean), [23, 24]);
  const yw = s.year(2026, { utility_type: 'WATER' });
  assert.deepEqual([yw.mtot.WATER.v[11], yw.mtot.WATER.st[11], yw.mtot.WATER.st[10]], [21.7, 'ok', 'none']);
});

test('P9. PDF năm: dòng Cả năm có ± % so cùng kỳ như app; năm trước cộng cả đồng hồ đã tháo — bằng đúng báo cáo của năm trước', () => {
  const s = setup('2027-03-05T10:00:00+07:00');
  s.add('E1'); s.add('CU');
  s.monthly('E1', '2026-01', Array.from({ length: 15 }, (_, i) => 100 * i)); // 100/tháng
  s.monthly('CU', '2026-01', [0, 50, 100]); // tháng 1, 2 mỗi tháng 50, rồi tháo
  s.retire('CU');
  const y26 = s.year(2026), y27 = s.year(2027);
  assert.deepEqual(y26.mtot.ELECTRICITY.v, [150, 150, ...Array(10).fill(100)]);
  assert.deepEqual(y27.mtot.ELECTRICITY.pv, y26.mtot.ELECTRICITY.v);
  assert.deepEqual(y27.rows.map((r) => r.meter_code), ['E1']);
  ok(s.owner.call('meter.reportYearPdf', { year: 2027 }));
  const text = [...s.env.drive._docs.values()].pop().text();
  // Tay: tháng 1–2: (200 − 300) ÷ 300 = −33,3 %; năm 2026 = 150 × 2 + 100 × 10 = 1 300
  assert.match(text.replace(/\u00a0/g, ' '), /Cả năm · 全年 \| 200 \| 1 300 \| -33\.3/);
});
