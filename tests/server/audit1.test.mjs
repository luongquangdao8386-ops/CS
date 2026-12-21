// d1.46 (Checksheet – Rà soát phiên 1): 6 lỗi tìm thấy khi rà soát — mỗi lỗi một nhóm test tái hiện.
// L1 tuần nối hai tháng · L2 báo lại Không đạt đã xử lý · L3 M&E trả danh sách trống/thiếu · L4 đổi tần suất biểu đã có lượt kiểm
// · L5 hai lý do cho một kỳ · L6 lưu xong mà báo lỗi vì kết quả quá dài
import test from 'node:test';
import assert from 'node:assert/strict';
import * as J from '../../js/judge.js';
import { freshServer, ownerClient, makeClient, linkMe, meFeed, uuid, ME_EXEC, ME_KEY, OWNER_PIN, OWNER_CODE } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };
const errOf = (r) => (r.errors && r.errors[0] ? r.errors[0] : { code: r.code });
const errCode = (r) => errOf(r).code;
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); env.g.dbReset_(); env.g.cache_().remove('sys:state'); };
const ownerAgain = (env) => { const c = makeClient(env); ok(c.login(OWNER_CODE, OWNER_PIN)); ok(c.pin(OWNER_PIN)); return c; };
const fresh = (env, fn) => { env.g.dbReset_(); return fn(); };

function setup(now) {
  const env = freshServer({ now });
  ownerClient(env);
  const me = linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const owner = ownerAgain(env);
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  /** Tạo mẫu + gán cho máy; trả {tid, asg, keys, code} */
  const tpl = (c, code, frequency, items, extra = {}) => {
    const tid = uuid(), asg = uuid();
    const r = ok(c.write('template.edit', { template_id: tid, name_vi: 'Biểu ' + frequency, frequency, items, ...extra }));
    ok(c.write('assignment.edit', { assignment_id: asg, machine_id: mac(code).machine_id, template_id: tid }));
    return { tid, asg, keys: r.data.items.map((x) => x.item_key), version: r.data.record_version };
  };
  const submit = (c, t, work_date, values, extra = {}, opt = {}) => c.write('check.submit', {
    run_id: extra.run_id || uuid(), assignment_id: t.asg, template_revision: 1, work_date, ...extra,
    results: values.map((v, i) => (typeof v === 'object' ? { item_key: t.keys[i], ...v } : { item_key: t.keys[i], value: v }))
  }, opt);
  return { env, me, owner, mac, tpl, submit };
}
const PF = (name_vi) => ({ name_vi, input_type: 'PASS_FAIL' });
const PASS = { pass: true }, FAIL = { pass: false, note: 'rò' };
const grid = (env, machineId, ym, tid) => fresh(env, () => {
  const md = env.g.monthData_(machineId, ym);
  const t = md.templates.find((x) => x.template_id === tid);
  return { md, g: env.g.monthGrid_(md, t, '', { map: {}, list: [] }, null) };
});

/* ---------------- L1 ---------------- */

test('L1 app = máy chủ: bản ghi thuộc tháng — tuần nối hai tháng thuộc cả hai, ngày/ca/tháng theo ngày làm việc', () => {
  const g = freshServer().g;
  const cases = [
    ['2026-12-29', '2026-W53', '2026-12', true], ['2026-12-29', '2026-W53', '2027-01', true], ['2027-01-02', '2026-W53', '2026-12', true],
    ['2027-01-02', '2026-W53', '2027-01', true], ['2026-12-29', '2026-W53', '2026-11', false], ['2026-12-29', '2026-W53', '2027-02', false],
    ['2026-12-23', '2026-W52', '2027-01', false], ['2026-12-23', '2026-W52', '2026-12', true], ['2026-12-31', '2026-12-31', '2027-01', false],
    ['2026-12-31', '2026-12-31#3', '2027-01', false], ['2026-12-31', '2026-12', '2027-01', false], ['2026-10-01', '2026-W40', '2026-09', true],
    ['2027-01-31', '2027-W04', '2027-02', false], ['2028-02-29', '2028-W09', '2028-03', true], ['', '', '2026-12', false]
  ];
  for (const [work_date, period_key, ym, want] of cases) {
    const r = { work_date, period_key };
    assert.equal(g.inMonthPer_(r, ym), want, `máy chủ ${work_date} ${period_key} ${ym}`);
    assert.equal(J.inMonthPer(r, ym), want, `app ${work_date} ${period_key} ${ym}`);
  }
  // Khớp với cột của bảng tháng: mọi ngày quanh năm mới, kỳ của ngày đó là cột của tháng ⇔ bản ghi thuộc tháng
  for (let d = '2026-11-20'; d < '2027-03-10'; d = J.addDaysIso(d, 1)) {
    for (const ym of ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03']) {
      for (const f of ['DAY', 'WEEK', 'MONTH']) {
        const key = J.periodKey(f, d, '');
        assert.equal(J.inMonthPer({ work_date: d, period_key: key }, ym), J.monthPeriods(f, ym, '').some((p) => p.key === key), `${f} ${d} ${ym}`);
      }
    }
  }
});

test('L1: kiểm tuần 29/12/2026 (W53) hiện ở cả tháng 12 và tháng 01 — Bảng tháng, PDF, mục lục Hồ sơ tháng không báo bỏ sót', () => {
  const { env, owner, mac, tpl, submit } = setup('2026-12-29T09:00:00+07:00');
  const w = tpl(owner, 'TB-0007', 'WEEK', [PF('Vệ sinh')], { form_code: 'KB-T' });
  ok(submit(owner, w, '2026-12-29', [FAIL]));
  setNow(env, '2027-01-08T09:00:00+07:00');
  const c = ownerAgain(env);
  const id = mac('TB-0007').machine_id;
  for (const ym of ['2026-12', '2027-01']) {
    const d = ok(c.call('check.month', { machine_id: id, ym })).data;
    assert.deepEqual(d.runs.map((r) => r.period_key), ['2026-W53'], ym);
    assert.equal(d.abnormals.length, 1, 'ô ✗ có dòng bất thường đi kèm ở ' + ym);
  }
  const jan = grid(env, id, '2027-01', w.tid).g;
  assert.deepEqual([...jan.missed], [], 'W53 đã kiểm, không phải bỏ sót');
  assert.equal(jan.counts.done, 1);
  assert.equal(jan.rows[0][3], '✕', 'cột W53 tháng 01');
  // Hồ sơ tháng 01: mục lục không có kỳ thiếu
  const start = ok(c.call('dossier.start', { ym: '2027-01', drive: false })).data;
  let next = 0;
  while (next < start.total) next = ok(c.call('dossier.step', { job_id: start.job_id, next })).data.next;
  const fin = ok(c.call('dossier.finish', { job_id: start.job_id })).data;
  assert.equal(fin.totals.miss, 0);
  assert.equal(fin.totals.done, 1);
  // Tháng 02 không lẫn
  assert.equal(ok(c.call('check.month', { machine_id: id, ym: '2027-02' })).data.runs.length, 0);
});

test('L1: kiểm sang 02/01/2027 (vẫn W53) hiện ở tháng 12; lý do bỏ sót của W53 hiện ở cả hai tháng', () => {
  const { env, mac, owner, tpl, submit } = setup('2026-12-28T09:00:00+07:00');
  const a = tpl(owner, 'TB-0007', 'WEEK', [PF('Vệ sinh')]);
  const b = tpl(owner, 'TB-0031', 'WEEK', [PF('Vệ sinh')]);
  setNow(env, '2027-01-02T09:00:00+07:00');
  let c = ownerAgain(env);
  ok(submit(c, a, '2027-01-02', [PASS]));
  setNow(env, '2027-01-05T09:00:00+07:00');
  c = ownerAgain(env);
  ok(c.write('missed.reason', { missed_id: uuid(), assignment_id: b.asg, work_date: '2026-12-28', reason_vi: 'Dừng máy' }));
  for (const ym of ['2026-12', '2027-01']) {
    const x = grid(env, mac('TB-0007').machine_id, ym, a.tid).g;
    assert.equal(x.counts.done, 1, ym);
    assert.equal(x.missed.includes('W53'), false, ym);
    const y = grid(env, mac('TB-0031').machine_id, ym, b.tid).g;
    assert.deepEqual([...y.excused], ['W53'], ym);
    assert.equal(y.missed.includes('W53'), false, ym);
  }
});

test('L1: biểu tuần đã ngừng gán trước tháng 01 không sinh bảng ở tháng 01 chỉ vì tuần chung', () => {
  const { env, mac, owner, tpl, submit } = setup('2026-12-29T09:00:00+07:00');
  const w = tpl(owner, 'TB-0007', 'WEEK', [PF('Vệ sinh')]);
  tpl(owner, 'TB-0007', 'DAY', [PF('Tiếng ồn')]);
  ok(submit(owner, w, '2026-12-29', [PASS]));
  const cur = env.rows('Assignments').find((x) => x.assignment_id === w.asg);
  ok(owner.write('assignment.edit', { assignment_id: w.asg, active: false }, { expected_version: cur.record_version }));
  setNow(env, '2027-01-08T09:00:00+07:00');
  const md = fresh(env, () => env.g.monthData_(mac('TB-0007').machine_id, '2027-01'));
  assert.equal(md.runs.length, 0);
  assert.equal(fresh(env, () => env.g.monthData_(mac('TB-0007').machine_id, '2026-12')).runs.length, 1);
});

test('L1: tháng 01 đã chốt vẫn thấy lượt W53; năm 2026 đã lưu trữ thì tháng 01/2027 vẫn đủ W53 (lượt giữ lại trong app)', () => {
  const { env, mac, owner, tpl, submit } = setup('2026-12-20T09:00:00+07:00');
  const w = tpl(owner, 'TB-0007', 'WEEK', [PF('Vệ sinh')]);
  setNow(env, '2026-12-22T09:00:00+07:00');
  let c = ownerAgain(env);
  ok(submit(c, w, '2026-12-22', [PASS]));
  setNow(env, '2026-12-29T09:00:00+07:00');
  c = ownerAgain(env);
  ok(submit(c, w, '2026-12-29', [PASS]));
  setNow(env, '2027-02-02T09:00:00+07:00');
  c = ownerAgain(env);
  ok(c.write('month.lock', { ym: '2027-01' }));
  const id = mac('TB-0007').machine_id;
  let x = grid(env, id, '2027-01', w.tid);
  assert.ok(x.md.frz, 'tháng đã chốt có ảnh chụp');
  assert.equal(x.g.counts.done, 1);
  assert.equal(x.g.missed.includes('W53'), false);
  setNow(env, '2028-01-05T09:00:00+07:00');
  c = ownerAgain(env);
  ok(c.write('archive.start', { year: 2026 }));
  let r;
  for (let i = 0; i < 40; i++) { r = ok(c.call('archive.step', {})).data.run; if (r.phase === 'DONE' || r.phase === 'FAILED') break; }
  assert.equal(r.phase, 'DONE', JSON.stringify(r));
  assert.deepEqual(env.rows('Runs').map((z) => z.period_key), ['2026-W53'], 'W52 đã chuyển, W53 còn trong app');
  x = grid(env, id, '2027-01', w.tid);
  assert.equal(x.g.counts.done, 1);
  assert.equal(x.g.missed.includes('W53'), false);
});

/* ---------------- L2 ---------------- */

test('L2: mục Không đạt đã xử lý — thêm mục khác vào phiếu không báo lại; giá trị/ghi chú của mục đổi thì mới báo mới', () => {
  const { env, owner, tpl, submit } = setup('2026-10-20T08:00:00+07:00');
  const t = tpl(owner, 'TB-0007', 'DAY', [PF('Rò dầu'), PF('Tiếng ồn')]);
  const run_id = uuid();
  const st = () => env.rows('Abnormals').filter((a) => a.run_id === run_id && a.item_key === t.keys[0]).map((a) => a.status).sort();
  let v = ok(submit(owner, t, '2026-10-20', [FAIL], { run_id })).data.record_version;
  const a0 = env.rows('Abnormals')[0];
  ok(owner.write('abnormal.resolve', { abnormal_id: a0.abnormal_id, resolution_vi: 'Đã siết ốc' }, { expected_version: a0.record_version }));
  // Người kiểm ghi thêm mục 2 vào phiếu
  const r2 = ok(submit(owner, t, '2026-10-20', [FAIL, PASS], { run_id }, { expected_version: v }));
  assert.deepEqual(st(), ['RESOLVED'], 'không sinh dòng Chờ xử lý lần hai');
  assert.deepEqual(r2.data.abnormals.filter((a) => a.status === 'OPEN'), []);
  // Lưu lại lần nữa cũng vậy
  v = ok(submit(owner, t, '2026-10-20', [FAIL, FAIL], { run_id }, { expected_version: r2.data.record_version })).data.record_version;
  assert.deepEqual(st(), ['RESOLVED']);
  assert.equal(env.rows('Abnormals').filter((a) => a.status === 'OPEN').length, 1, 'mục 2 mới hỏng: báo như thường');
  // Ghi chú đổi (lỗi khác / hỏng lại): báo mới
  v = ok(submit(owner, t, '2026-10-20', [{ pass: false, note: 'rò lại' }, FAIL], { run_id }, { expected_version: v })).data.record_version;
  assert.deepEqual(st(), ['OPEN', 'RESOLVED']);
  // Sửa thành Đạt rồi lại Không đạt: hỏng lại, báo mới
  v = ok(submit(owner, t, '2026-10-20', [PASS, FAIL], { run_id }, { expected_version: v })).data.record_version;
  assert.deepEqual(st(), ['CANCELLED', 'RESOLVED']);
  ok(submit(owner, t, '2026-10-20', [FAIL, FAIL], { run_id }, { expected_version: v }));
  assert.deepEqual(st(), ['CANCELLED', 'OPEN', 'RESOLVED']);
});

/* ---------------- L3 ---------------- */

const bigFeed = (n, rev = 'r1') => meFeed({ rev, equipment: Array.from({ length: n }, (_, i) => ({ equipment_id: 'eq-' + i, equipment_code: 'TB-' + String(i).padStart(4, '0'),
  name_vi: 'Máy ' + i, name_zh: '', location_id: i % 2 ? 'loc-a' : 'loc-b', status: 'RUNNING', category_vi: 'Máy', category_zh: '', model: '', qr_key: 'QRKEY' + String(i).padStart(15, '0'), archived: false })) });

test('L3: M&E trả danh sách trống / thiếu quá nửa → không ngừng máy nào, ghi lỗi Trạng thái hệ thống; giờ sau vẫn báo; Quản trị xác nhận thì mới ngừng', () => {
  const { env, me, owner } = setup('2026-10-20T08:00:00+07:00');
  me.feed = bigFeed(10, 'r2');
  fresh(env, () => env.g.syncMachines_(false));
  const act = () => env.rows('Machines').filter((m) => m.active === true).length;
  const actA = () => env.rows('Areas').filter((m) => m.active === true).length;
  // Từ 3 máy cũ: máy eq-7, eq-8 còn; danh sách mới 10 máy
  assert.equal(act(), 10);
  const reason = /thiếu 10\/10 máy, 2\/2 khu vực/;
  const tryAuto = () => { try { fresh(env, () => env.g.syncMachines_(false)); return null; } catch (e) { return e; } };
  // Trống
  me.feed = { rev: 'r9', locations: [], equipment: [] };
  let e = tryAuto();
  assert.ok(e, 'phải báo lỗi');
  assert.equal(act(), 10, 'không ngừng máy nào');
  assert.equal(actA(), 2, 'không ngừng khu vực nào');
  const info = ok(owner.call('system.status', {})).data;
  assert.match(JSON.stringify(info), reason);
  // Giờ sau M&E trả cùng rev: vẫn là lỗi (không coi là "không đổi")
  assert.ok(tryAuto());
  // Trigger mỗi giờ không ném lỗi ra ngoài
  env.g.syncMachinesHourly();
  assert.equal(act(), 10);
  // Chỉ còn 4/10 máy: thiếu quá nửa
  me.feed = { ...bigFeed(4, 'r10') };
  assert.ok(tryAuto());
  assert.equal(act(), 10);
  // Nút Cập nhật từ M&E: báo số máy, chưa ghi; xác nhận thì ghi
  let r = owner.write('machine.sync', {});
  assert.equal(r.ok, false);
  assert.equal(errCode(r), 'ME_MASS_DEACTIVATE');
  assert.equal(r.data.machines, 6);
  assert.equal(r.data.machines_total, 10);
  assert.match(errOf(r).message_vi, /6/);
  assert.equal(act(), 10);
  ok(owner.write('machine.sync', { confirm: true }));
  assert.equal(act(), 4);
  // Sau đó chạy bình thường: thiếu một máy (≤ nửa) vẫn ngừng như trước
  me.feed = bigFeed(3, 'r11');
  fresh(env, () => env.g.syncMachines_(false));
  assert.equal(act(), 3);
});

test('L3: máy chuyển Ngừng sử dụng / lưu trữ bên M&E (vẫn có trong danh sách) không bị coi là thiếu; đổi link M&E cũng qua bước xác nhận', () => {
  const { env, me, owner } = setup('2026-10-20T08:00:00+07:00');
  const act = () => env.rows('Machines').filter((m) => m.active === true).length;
  const f = meFeed({ rev: 'r3' });
  f.equipment.forEach((q) => { q.status = 'RETIRED'; });
  me.feed = f;
  fresh(env, () => env.g.syncMachines_(false));
  assert.equal(act(), 0, 'cả 3 máy ngừng thật bên M&E');
  me.feed = meFeed({ rev: 'r4' });
  fresh(env, () => env.g.syncMachines_(false));
  assert.equal(act(), 3);
  me.feed = { rev: 'r5', locations: [], equipment: [] };
  const r = owner.write('me.link.set', { exec_url: ME_EXEC, key: ME_KEY });
  assert.equal(errCode(r), 'ME_MASS_DEACTIVATE');
  assert.equal(act(), 3);
  ok(owner.write('me.link.set', { exec_url: ME_EXEC, key: ME_KEY, confirm: true }));
  assert.equal(act(), 0);
});

/* ---------------- L4 ---------------- */

test('L4: biểu đã có lượt kiểm / lý do bỏ sót không đổi được tần suất (số liệu cũ sẽ mất khỏi báo cáo); biểu chưa kiểm vẫn đổi được', () => {
  const { env, owner, mac, tpl, submit } = setup('2026-10-20T08:00:00+07:00');
  const ver = (tid) => env.rows('Templates').find((x) => x.template_id === tid).record_version;
  const t = tpl(owner, 'TB-0007', 'DAY', [PF('Rò dầu')]);
  // Chưa kiểm lần nào: đổi qua lại được
  ok(owner.write('template.edit', { template_id: t.tid, frequency: 'WEEK' }, { expected_version: ver(t.tid) }));
  ok(owner.write('template.edit', { template_id: t.tid, frequency: 'DAY' }, { expected_version: ver(t.tid) }));
  ok(submit(owner, t, '2026-10-20', [PASS]));
  const r = owner.write('template.edit', { template_id: t.tid, frequency: 'WEEK' }, { expected_version: ver(t.tid) });
  assert.equal(r.ok, false);
  assert.equal(errOf(r).field, 'frequency');
  assert.equal(errCode(r), 'FREQ_HAS_RUNS');
  assert.equal(grid(env, mac('TB-0007').machine_id, '2026-10', t.tid).g.counts.done, 1);
  // Sửa thứ khác, gửi kèm tần suất cũ: vẫn lưu
  ok(owner.write('template.edit', { template_id: t.tid, frequency: 'DAY', name_vi: 'Tên mới' }, { expected_version: ver(t.tid) }));
  // Chỉ mới có lý do bỏ sót
  const u = tpl(owner, 'TB-0031', 'DAY', [PF('Rò dầu')]);
  ok(owner.write('missed.reason', { missed_id: uuid(), assignment_id: u.asg, work_date: '2026-10-20', reason_vi: 'Dừng máy' }));
  assert.equal(errCode(owner.write('template.edit', { template_id: u.tid, frequency: 'MONTH' }, { expected_version: ver(u.tid) })), 'FREQ_HAS_RUNS');
});

test('L4: biểu lỡ đổi tần suất trước bản này (lượt cũ theo ngày, biểu đang để tuần) vẫn đổi lại được theo ngày', () => {
  const { env, owner, mac, tpl, submit } = setup('2026-10-20T08:00:00+07:00');
  const t = tpl(owner, 'TB-0007', 'DAY', [PF('Rò dầu')]);
  ok(submit(owner, t, '2026-10-20', [PASS]));
  const row = env.rows('Templates').find((x) => x.template_id === t.tid);
  fresh(env, () => { const x = env.g.findOne_('Templates', 'template_id', t.tid); env.g.writeCells_('Templates', x.__row, { frequency: 'WEEK' }); });
  env.g.dbReset_();
  ok(owner.write('template.edit', { template_id: t.tid, frequency: 'DAY' }, { expected_version: row.record_version }));
  assert.equal(grid(env, mac('TB-0007').machine_id, '2026-10', t.tid).g.counts.done, 1);
});

/* ---------------- L5 ---------------- */

test('L5: hai người ghi lý do cho cùng một kỳ → người sau được báo đã có lý do (kèm lý do đó), không sinh hai dòng', () => {
  const { env, owner, tpl } = setup('2026-10-20T08:00:00+07:00');
  const t = tpl(owner, 'TB-0007', 'DAY', [PF('Rò dầu')]);
  const m1 = uuid();
  const r1 = ok(owner.write('missed.reason', { missed_id: m1, assignment_id: t.asg, work_date: '2026-10-19', reason_vi: 'Dừng máy' }));
  const r2 = owner.write('missed.reason', { missed_id: uuid(), assignment_id: t.asg, work_date: '2026-10-19', reason_vi: 'Quên' });
  assert.equal(r2.ok, false);
  assert.equal(errCode(r2), 'MISSED_EXISTS');
  assert.equal(r2.data.existing.missed_id, m1);
  assert.equal(r2.data.existing.reason_vi, 'Dừng máy');
  assert.equal(env.rows('MissedReasons').length, 1);
  // Sửa lý do cũ, kỳ khác: vẫn được
  ok(owner.write('missed.reason', { missed_id: m1, reason_vi: 'Dừng máy bảo trì' }, { expected_version: r1.data.record_version }));
  ok(owner.write('missed.reason', { missed_id: uuid(), assignment_id: t.asg, work_date: '2026-10-18', reason_vi: 'Nghỉ' }));
  assert.equal(env.rows('MissedReasons').length, 2);
});

/* ---------------- L6 ---------------- */

test('L6: mẫu dài (60 hạng mục, cách kiểm dài hai thứ tiếng) lưu xong trả OK, gửi lại cùng thao tác vẫn OK và không ghi hai lần', () => {
  const { env, owner } = setup('2026-10-20T08:00:00+07:00');
  const tid = uuid(), op = uuid();
  const payload = {
    template_id: tid, name_vi: 'Biểu dài', frequency: 'DAY',
    items: Array.from({ length: 60 }, (_, i) => ({ name_vi: 'Hạng mục ' + i, name_zh: '项目' + i, input_type: 'PASS_FAIL', how_vi: 'a'.repeat(300), how_zh: '检'.repeat(300) }))
  };
  const r = ok(owner.write('template.edit', payload, { operation_id: op }));
  assert.equal(r.data.items.length, 60, 'trả lời ngay vẫn đủ hạng mục');
  const o = env.rows('Operations').find((x) => x.operation_id === op);
  assert.equal(o.state, 'COMMITTED');
  const again = ok(owner.write('template.edit', payload, { operation_id: op }));
  assert.equal(again.data.record_version, r.data.record_version);
  assert.equal(again.data.template.template_id, tid);
  assert.equal(env.rows('Templates').length, 1);
  assert.equal(env.rows('TemplateItems').length, 60);
});
