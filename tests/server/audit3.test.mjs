// d1.48 (Checksheet – Rà soát phiên 3): phiếu kiểm hằng ngày — mỗi lỗi một nhóm test tái hiện.
// P1 tiêu chuẩn riêng đổi sau khi đã kiểm · P2 bảo dưỡng thêm vào mẫu sau khi phiếu đã lưu · P3 bớt ca khi điện thoại còn phiếu chờ gửi
// · P4 máy ngừng rồi dùng lại · P5 báo cáo Kế hoạch – Thực hiện: việc máy không có, việc đầu năm sau · P6 quy tắc chung với app
import test from 'node:test';
import assert from 'node:assert/strict';
import * as J from '../../js/judge.js';
import { freshServer, ownerClient, makeClient, userClient, linkMe, meFeed, uuid, OWNER_PIN, OWNER_CODE } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };
const plain = (x) => JSON.parse(JSON.stringify(x));

function setup({ now = '2026-12-21T08:00:00+07:00', frequency = 'DAY', shifts, items } = {}) {
  const env = freshServer({ now });
  ownerClient(env);
  const link = linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const owner = makeClient(env);
  ok(owner.login(OWNER_CODE, OWNER_PIN)); ok(owner.pin(OWNER_PIN));
  const mid = env.rows('Machines').find((m) => m.machine_code === 'TB-0007').machine_id;
  const tid = uuid(), asg = uuid();
  const r = ok(owner.write('template.edit', { template_id: tid, name_vi: 'Biểu', frequency, shifts, items: items || [
    { name_vi: 'Nhiệt độ dầu', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 65 },
    { name_vi: 'Áp suất', input_type: 'NUMBER', unit: 'bar', std_type: 'MIN', std_min: 5 },
    { name_vi: 'Rò rỉ', input_type: 'PASS_FAIL' }] }));
  ok(owner.write('assignment.edit', { assignment_id: asg, machine_id: mid, template_id: tid }));
  const keys = r.data.items.map((x) => x.item_key);
  const kt = userClient(env, 'KT1', 2, '583920'), bd = userClient(env, 'BD1', 2, '274615');
  const submit = (c, run_id, results, extra = {}, ver = 0) => c.write('check.submit', { run_id, assignment_id: asg, template_revision: 1, work_date: now.slice(0, 10), results, ...extra }, { expected_version: ver });
  const run = (id) => env.rows('Runs').find((x) => x.run_id === id);
  const res = (id, k) => run(id).results_json.find((x) => x.item_key === k);
  const tpl = () => env.rows('Templates').find((t) => t.template_id === tid);
  const asgRow = () => env.rows('Assignments').find((a) => a.assignment_id === asg);
  return { env, link, owner, kt, bd, mid, tid, asg, keys, submit, run, res, tpl, asgRow, tplItems: r.data.items };
}

/* ---------------- P1 ---------------- */

test('P1a tiêu chuẩn riêng đổi sau khi kiểm: người khác ghi thêm mục khác vẫn lưu được, kết quả đã chấm giữ tiêu chuẩn lúc kiểm', () => {
  const s = setup();
  const [t, p, l] = s.keys, id = uuid();
  ok(s.submit(s.kt, id, [{ item_key: t, value: 62 }, { item_key: p, value: 6 }]));
  assert.equal(s.res(id, t).result, 'OK');
  ok(s.owner.write('assignment.edit', { assignment_id: s.asg, overrides: { [t]: { std_type: 'MAX', std_max: 60, unit: '°C' } } }, { expected_version: s.asgRow().record_version }));
  ok(s.submit(s.bd, id, [{ item_key: t, value: 62, note: '' }, { item_key: p, value: 6, note: '' }, { item_key: l, pass: true }], {}, 1));
  assert.equal(s.res(id, t).result, 'OK');
  assert.equal(s.res(id, t).std_vi, '≤ 65 °C');
  assert.equal(s.run(id).fail_count, 0);
  assert.equal(s.env.rows('Abnormals').length, 0);
  // Sửa số của mục đã chấm: vẫn theo tiêu chuẩn đang hiện trên phiếu (lúc kiểm)
  ok(s.submit(s.kt, id, [{ item_key: t, value: 63 }, { item_key: p, value: 6 }, { item_key: l, pass: true }], {}, 2));
  assert.equal(s.res(id, t).result, 'OK');
});

test('P1b mục còn trống lúc đổi tiêu chuẩn: điền sau thì chấm theo tiêu chuẩn mới; lượt mới cũng vậy', () => {
  const s = setup();
  const [t, p] = s.keys, id = uuid();
  ok(s.submit(s.kt, id, [{ item_key: p, value: 6 }]));
  ok(s.owner.write('assignment.edit', { assignment_id: s.asg, overrides: { [t]: { std_type: 'MAX', std_max: 60, unit: '°C' } } }, { expected_version: s.asgRow().record_version }));
  assert.equal(errCode(s.submit(s.kt, id, [{ item_key: t, value: 62 }, { item_key: p, value: 6 }], {}, 1)), 'FAIL_NOTE_REQUIRED');
  ok(s.submit(s.kt, id, [{ item_key: t, value: 62, note: 'nóng' }, { item_key: p, value: 6 }], {}, 1));
  assert.equal(s.res(id, t).result, 'FAIL');
  assert.equal(s.res(id, t).overridden, true);
});

test('P1c mẫu đã lên phiên bản: phiếu cũ giữ tiêu chuẩn lúc kiểm cả khi máy có tiêu chuẩn riêng mới', () => {
  const s = setup();
  const [t, p, l] = s.keys, id = uuid();
  ok(s.submit(s.kt, id, [{ item_key: t, value: 62 }, { item_key: p, value: 6 }]));
  const items = s.tplItems.map((x) => ({ ...x })); items[1].std_min = 7;
  ok(s.owner.write('template.edit', { template_id: s.tid, items }, { expected_version: s.tpl().record_version }));
  ok(s.owner.write('assignment.edit', { assignment_id: s.asg, overrides: { [t]: { std_type: 'MAX', std_max: 60, unit: '°C' } } }, { expected_version: s.asgRow().record_version }));
  ok(s.submit(s.kt, id, [{ item_key: t, value: 62 }, { item_key: p, value: 6 }, { item_key: l, pass: true }], {}, 1));
  assert.equal(s.run(id).fail_count, 0);
  assert.equal(s.run(id).status, 'DONE');
  assert.equal(Number(s.run(id).template_revision), 1);
});

/* ---------------- P2 ---------------- */

const PM = { name_vi: 'Vệ sinh lọc', input_type: 'PASS_FAIL', required: false, cycle: 'M' };
function addPm(s, dates = ['2026-12-21']) {
  const r = ok(s.owner.write('template.edit', { template_id: s.tid, items: s.tplItems.concat([PM]) }, { expected_version: s.tpl().record_version }));
  const k = r.data.items.find((x) => x.cycle === 'M').item_key;
  ok(s.owner.write('template.edit', { template_id: s.tid, plan_json: { v: 1, items: { [k]: dates } } }, { expected_version: s.tpl().record_version }));
  return k;
}

test('P2a thêm phần bảo dưỡng vào mẫu sau khi phiếu hôm nay đã lưu: người bảo dưỡng ghi được vào phiếu đó', () => {
  const s = setup();
  const [t, p, l] = s.keys, id = uuid();
  const daily = [{ item_key: t, value: 60, note: '' }, { item_key: p, value: 6, note: '' }, { item_key: l, pass: true, note: '' }];
  ok(s.submit(s.kt, id, daily));
  const k = addPm(s);
  ok(s.submit(s.bd, id, daily.concat([{ item_key: k, pass: true }]), {}, 1));
  const x = s.res(id, k);
  assert.ok(x, 'việc bảo dưỡng bị bỏ im lặng');
  assert.equal(x.pm, true); assert.equal(x.result, 'OK'); assert.ok(x.by);
  assert.equal(s.run(id).status, 'DONE'); assert.equal(s.run(id).total_count, 3);
  assert.deepEqual(plain(s.run(id).pm_json).map((y) => y.k), [k]);
  // Chủ phiếu lưu lại (gửi đủ mục): việc bảo dưỡng còn nguyên
  ok(s.submit(s.kt, id, daily.concat([{ item_key: k, pass: true, note: '' }]), { note: 'x' }, 2));
  assert.equal(s.res(id, k).result, 'OK');
  // Mẫu bỏ việc đó đi: phiếu cũ vẫn giữ
  ok(s.owner.write('template.edit', { template_id: s.tid, items: s.tplItems }, { expected_version: s.tpl().record_version }));
  ok(s.submit(s.kt, id, daily.concat([{ item_key: k, pass: true, note: '' }]), { note: 'y' }, 3));
  assert.equal(s.res(id, k) && s.res(id, k).result, 'OK');
  // Người kiểm khác bỏ mục đó → chặn như mọi mục của người khác
  assert.equal(errCode(s.submit(userClient(s.env, 'KT9', 2, '583929'), id, daily, {}, 4)), 'RESULT_NOT_YOURS');
});

test('P2b điện thoại gửi muộn phiếu của phiên bản cũ có kèm việc bảo dưỡng của phiên bản mới: không mất việc bảo dưỡng', () => {
  const s = setup();
  const k = addPm(s), id = uuid();
  ok(s.submit(s.kt, id, [{ item_key: s.keys[2], pass: true }, { item_key: k, pass: true }]));
  assert.ok(s.res(id, k));
});

test('P2c chủ phiếu gửi tiếp bản sửa theo phiên bản mẫu mới (bản đầu nằm trong hàng chờ): nhận hạng mục mới, mục cũ giữ tiêu chuẩn; người khác thì phiếu giữ phiên bản cũ', () => {
  const s = setup(), [t, p] = s.keys, id = uuid();
  ok(s.submit(s.kt, id, [{ item_key: t, value: 62 }, { item_key: p, value: 6 }]));
  const items = s.tplItems.map((x) => ({ ...x })); items[0].std_max = 60;
  const neu = ok(s.owner.write('template.edit', { template_id: s.tid, items: items.concat([{ name_vi: 'Mức dầu', input_type: 'PASS_FAIL' }]) }, { expected_version: s.tpl().record_version })).data.items[3].item_key;
  const all = [{ item_key: t, value: 62, note: '' }, { item_key: p, value: 6, note: '' }];
  ok(s.submit(s.bd, id, all.concat([{ item_key: s.keys[2], pass: true }]), { template_revision: 2 }, 1));
  assert.equal(Number(s.run(id).template_revision), 1);
  ok(s.submit(s.kt, id, all.concat([{ item_key: s.keys[2], pass: true }, { item_key: neu, pass: true }]), { template_revision: 2 }, 2));
  assert.equal(Number(s.run(id).template_revision), 2);
  assert.equal(s.res(id, neu).result, 'OK');
  assert.equal(s.res(id, t).result, 'OK');
});

/* ---------------- P3 ---------------- */

const SH = [{ no: 1, start: '06:00', end: '14:00' }, { no: 2, start: '14:00', end: '22:00' }, { no: 3, start: '22:00', end: '06:00' }];
const cut = (s) => ok(s.owner.write('settings.edit', { changes: { shifts_json: SH.slice(0, 2) }, reason: 'bớt ca' }));

test('P3a Quản trị bớt ca 3 khi điện thoại còn phiếu ca 3 kiểm trước đó chưa gửi: phiếu vẫn vào; kiểm ca 3 sau khi bớt thì không', () => {
  const s = setup({ now: '2026-12-22T07:00:00+07:00', frequency: 'SHIFT', shifts: ['1', '2', '3'] });
  cut(s);
  const r3 = [{ item_key: s.keys[2], pass: true }];
  ok(s.submit(s.kt, uuid(), r3, { work_date: '2026-12-21', shift: '3', checked_at: '2026-12-21T23:10:00+07:00' }));
  setNow(s.env, '2026-12-22T23:30:00+07:00');
  assert.equal(errCode(s.submit(s.kt, uuid(), r3, { work_date: '2026-12-22', shift: '3', checked_at: '2026-12-22T23:10:00+07:00' })), 'PERIOD_INVALID');
  assert.equal(errCode(s.submit(s.kt, uuid(), r3, { work_date: '2026-12-21', shift: '9', checked_at: '2026-12-21T23:10:00+07:00' })), 'PERIOD_INVALID');
});

test('P3b mẫu bỏ ca 3 khi điện thoại còn phiếu ca 3 kiểm trước đó: phiếu vẫn vào', () => {
  const s = setup({ now: '2026-12-22T07:00:00+07:00', frequency: 'SHIFT', shifts: ['1', '2', '3'] });
  ok(s.owner.write('template.edit', { template_id: s.tid, shifts: ['1', '2'] }, { expected_version: s.tpl().record_version }));
  ok(s.submit(s.kt, uuid(), [{ item_key: s.keys[2], pass: true }], { work_date: '2026-12-21', shift: '3', checked_at: '2026-12-21T23:10:00+07:00' }));
});

test('P3c bớt ca 3 từ giữa tháng: bảng ca 3 của tháng không ghi các ngày sau đó là bỏ sót', () => {
  const s = setup({ now: '2026-12-01T07:00:00+07:00', frequency: 'SHIFT', shifts: ['1', '2', '3'] });
  for (const d of ['02', '04']) {
    setNow(s.env, `2026-12-${d}T23:10:00+07:00`);
    ok(s.submit(s.kt, uuid(), [{ item_key: s.keys[2], pass: true }], { work_date: `2026-12-${d}`, shift: '3' }));
  }
  setNow(s.env, '2026-12-05T08:00:00+07:00');
  ok(s.owner.login(OWNER_CODE, OWNER_PIN)); ok(s.owner.pin(OWNER_PIN));
  cut(s);
  setNow(s.env, '2026-12-20T08:00:00+07:00');
  s.env.g.dbReset_();
  const md = s.env.g.monthData_(s.mid, '2026-12');
  const g = s.env.g.monthGrid_(md, md.templates.find((t) => t.template_id === s.tid), '3', { list: [], map: {} });
  assert.deepEqual(plain(g.missed), ['1', '3']); // tới lần kiểm cuối của ca đó
  assert.equal(g.counts.due, 4);
});

/* ---------------- P4 ---------------- */

test('P4 máy ngừng bên M&E rồi dùng lại: tính kỳ từ ngày dùng lại, những ngày ngừng không thành bỏ sót / bảo dưỡng quá hạn', () => {
  const s = setup({ now: '2026-12-01T08:00:00+07:00' });
  const feed = (st, rev) => { const f = meFeed({ rev }); f.equipment[0].status = st; s.link.feed = f; };
  const other = s.asgRow().start_date;
  feed('RETIRED', 'r2'); s.env.g.dbReset_(); s.env.g.syncMachines_(false);
  setNow(s.env, '2026-12-15T08:00:00+07:00');
  feed('RUNNING', 'r3'); s.env.g.dbReset_(); s.env.g.syncMachines_(false);
  assert.equal(other, '2026-12-01');
  assert.equal(s.env.rows('Machines').find((m) => m.machine_id === s.mid).active, true);
  assert.equal(s.asgRow().start_date, '2026-12-15');
  assert.equal(s.asgRow().record_version, 2);
  // Lần lấy sau không đổi gì
  setNow(s.env, '2026-12-16T08:00:00+07:00');
  feed('RUNNING', 'r4'); s.env.g.dbReset_(); s.env.g.syncMachines_(false);
  assert.equal(s.asgRow().start_date, '2026-12-15');
});

test('P4b máy ngừng nhầm rồi dùng lại trong ngày: không dời ngày tính kỳ; việc bảo dưỡng đã làm trước lúc ngừng còn trong báo cáo năm', () => {
  const s = setup({ now: '2026-12-01T08:00:00+07:00' });
  const k = addPm(s, ['2026-12-01', '2026-12-08']);
  ok(s.submit(s.kt, uuid(), [{ item_key: k, pass: true }], { template_revision: 2 }));
  const feed = (st, rev) => { const f = meFeed({ rev }); f.equipment[0].status = st; s.link.feed = f; s.env.g.dbReset_(); s.env.g.syncMachines_(false); };
  setNow(s.env, '2026-12-03T08:00:00+07:00'); feed('RETIRED', 'r2');
  setNow(s.env, '2026-12-03T10:00:00+07:00'); feed('RUNNING', 'r3');
  assert.equal(s.asgRow().start_date, '2026-12-01');
  setNow(s.env, '2026-12-04T08:00:00+07:00'); feed('RETIRED', 'r4');
  setNow(s.env, '2026-12-15T08:00:00+07:00'); feed('RUNNING', 'r5');
  assert.equal(s.asgRow().start_date, '2026-12-15');
  const kt = makeClient(s.env); ok(kt.login('KT1', '583920'));
  assert.deepEqual(plain(ok(kt.call('pm.report', { year: '2026' })).data.rows[0].items[0].occ.map((o) => [o.plan, o.status])), [['2026-12-01', 'DONE']]);
});

/* ---------------- P5 ---------------- */

test('P5a việc bảo dưỡng máy này không có (bỏ ở Tiêu chuẩn riêng): báo cáo Kế hoạch – Thực hiện không đếm; đã từng làm thì vẫn hiện', () => {
  const s = setup();
  const k = addPm(s);
  const rep = () => ok(s.owner.call('pm.report', { year: '2026' })).data;
  assert.equal(rep().totals.plan, 1);
  const off = (on) => ok(s.owner.write('assignment.edit', { assignment_id: s.asg, overrides: on ? { [k]: { off: true } } : {} }, { expected_version: s.asgRow().record_version }));
  off(true);
  assert.equal(rep().totals.plan, 0);
  assert.equal(rep().rows.length, 0);
  off(false);
  ok(s.submit(s.kt, uuid(), [{ item_key: k, pass: true }], { template_revision: 2 }));
  off(true);
  assert.equal(rep().totals.done, 1);
});

test('P5b việc tháng 12 chưa làm, việc tháng 01 năm sau đã làm: báo cáo năm cũ vẫn là chưa làm', () => {
  const s = setup({ now: '2026-12-01T08:00:00+07:00' });
  const k = addPm(s);
  ok(s.owner.write('template.edit', { template_id: s.tid, plan_json: { v: 1, items: { [k]: ['2026-12-21', '2027-01-04'] } } }, { expected_version: s.tpl().record_version }));
  setNow(s.env, '2027-01-04T09:00:00+07:00');
  const kt = makeClient(s.env); ok(kt.login('KT1', '583920'));
  ok(s.submit(kt, uuid(), [{ item_key: k, pass: true }], { template_revision: 2, work_date: '2027-01-04' }));
  const occ = (y) => ok(kt.call('pm.report', { year: y })).data.rows[0].items[0].occ.map((o) => [o.plan, o.status]);
  assert.deepEqual(plain(occ('2026')), [['2026-12-21', 'MISSED']]);
  assert.deepEqual(plain(occ('2027')), [['2027-01-04', 'DONE']]);
});
