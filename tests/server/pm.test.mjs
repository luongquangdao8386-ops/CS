// d1.25 (Checksheet – Bảo dưỡng trong biểu): việc bảo dưỡng định kỳ "Làm ở = Checksheet" nằm trong chính biểu KB của máy,
// lịch theo Kế hoạch năm 2027 (Templates.plan_json), phiếu ngày có lịch hiện thêm phần bảo dưỡng, quá hạn chuyển sang ngày sau,
// báo cáo Kế hoạch – Thực hiện (pm.report), bảng tháng PDF có phần B.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as J from '../../js/judge.js';
import { freshServer, ownerClient, userClient, linkMe, uuid, OWNER_PIN } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - (Date.now()); };
const KEYS = ['KB-01', 'KB-02', 'KB-03', 'KB-04', 'KB-05', 'KB-06', 'KB-07', 'KB-08', 'KB-09', 'KB-10', 'KB-11', 'KB-12'];
const itemsOf = (env, key, rev) => {
  const id = env.g.isoUuid_(key);
  const all = env.rows('TemplateItems').filter((x) => x.template_id === id);
  const r = rev || Math.max(...all.map((x) => Number(x.revision)));
  return all.filter((x) => Number(x.revision) === r).sort((a, b) => a.step_no - b.step_no);
};
const plain = (x) => JSON.parse(JSON.stringify(x));
const tplOf = (env, key) => env.rows('Templates').find((t) => t.template_id === env.g.isoUuid_(key));

function setup({ keys = ['KB-01'], now = '2027-01-04T08:00:00+07:00' } = {}) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  ok(owner.pin(OWNER_PIN));
  ok(owner.write('template.isoSeed', { keys }));
  const tid = env.g.isoUuid_('KB-01');
  const mid = env.rows('Machines').find((m) => m.machine_code === 'TB-0007').machine_id;
  ok(owner.write('assignment.add', { template_id: tid, machine_ids: [mid] }));
  const aid = env.rows('Assignments').find((a) => a.template_id === tid).assignment_id;
  const kt = userClient(env, 'KT1', 2, '583920');
  const bd = userClient(env, 'BD1', 2, '274615');
  return { env, owner, kt, bd, tid, aid, mid };
}

test('dữ liệu bảo dưỡng: 11 biểu, 43 việc làm ở Checksheet, chu kỳ hợp lệ, lịch năm 2027 khớp Word (thứ Sáu hoặc ngày trong năm), không mục nào trùng tên trong biểu', () => {
  const env = freshServer({ now: '2026-12-09T08:00:00+07:00' });
  const g = env.g;
  const pm = g.FORM_PM_;
  assert.equal(g.FORM_PM_YEAR_, 2027);
  assert.deepEqual(Object.keys(pm).sort(), KEYS.filter((k) => k !== 'KB-09'));
  const all = Object.values(pm).flat();
  assert.equal(all.length, 43);
  for (const [k, list] of Object.entries(pm)) {
    const names = new Set();
    for (const d of list) {
      assert.ok(['W', 'M', 'Q', 'H', 'Y'].includes(d.cycle), k + ' #' + d.no);
      assert.ok(d.name_vi && d.name_zh && d.std_vi, k + ' #' + d.no);
      assert.ok(!names.has(d.name_vi), k + ' trùng ' + d.name_vi);
      names.add(d.name_vi);
      const plan = g.formPmPlan_(k)[g.pmItemKey_(k, d.no)];
      assert.ok(plan.length >= 1, k + ' #' + d.no + ' có lịch');
      for (const x of plan) assert.ok(x.startsWith('2027-') && !Number.isNaN(Date.parse(x)), x);
      // Chu kỳ tuần: khoảng 52 lần; tháng 12; quý 4; 6 tháng 2; năm 1
      const n = { W: [44, 53], M: [12, 12], Q: [4, 4], H: [2, 2], Y: [1, 1] }[d.cycle];
      assert.ok(plan.length >= n[0] && plan.length <= n[1], k + ' #' + d.no + ' ' + d.cycle + ' ' + plan.length);
    }
  }
  // Mục bảo dưỡng không trùng item_key với phần hằng ngày (item_key cố định theo số mục)
  assert.notEqual(g.pmItemKey_('KB-01', 1), g.pmItemKey_('KB-02', 1));
});

test('quy tắc đến hạn: đợt = kế hoạch gần nhất ≤ hôm nay; làm trong đợt thì thôi hiện; quá hạn hiện tiếp ≤ 30 ngày; app = máy chủ', () => {
  const env = freshServer({ now: '2026-12-09T08:00:00+07:00' });
  const g = env.g;
  const dates = ['2027-01-08', '2027-02-05', '2027-03-05'];
  const cases = [
    ['2027-01-07', [], null],
    ['2027-01-08', [], { plan: '2027-01-08', overdue: false, late: 0, done: null }],
    ['2027-01-11', [], { plan: '2027-01-08', overdue: true, late: 3, done: null }],
    ['2027-01-11', ['2027-01-09'], null],
    ['2027-01-11', ['2027-01-11'], { plan: '2027-01-08', overdue: true, late: 3, done: '2027-01-11' }],
    ['2027-02-04', [], { plan: '2027-01-08', overdue: true, late: 27, done: null }],
    ['2027-02-05', ['2027-01-09'], { plan: '2027-02-05', overdue: false, late: 0, done: null }],
    ['2027-04-10', [], null], // quá 30 ngày
    ['2027-04-04', [], { plan: '2027-03-05', overdue: true, late: 30, done: null }]
  ];
  for (const [day, done, want] of cases) {
    const s = g.pmDueAt_(dates, done, day);
    assert.deepEqual(plain(s), want, 'máy chủ ' + day);
    assert.deepEqual(J.pmDueAt(dates, done, day), want, 'app ' + day);
  }
  const occ = (today, done) => g.pmOccur_(dates, done.map((d) => ({ d })), today).map((o) => o.status + (o.late ? '+' + o.late : ''));
  assert.deepEqual(occ('2027-02-10', ['2027-01-08']), ['DONE', 'OVERDUE', 'PLANNED']);
  assert.deepEqual(occ('2027-03-05', ['2027-01-10']), ['LATE+2', 'MISSED', 'DUE']);
  assert.deepEqual(J.pmOccur(dates, [{ d: '2027-01-10' }], '2027-03-05').map((o) => o.status), ['LATE', 'MISSED', 'DUE']);
  assert.equal(J.isPmItem({ cycle: 'M' }), true);
  assert.equal(J.isPmItem({ cycle: '' }), false);
  assert.deepEqual(J.pmPlan({ plan_json: '{"v":1,"items":{"a":["2027-02-05","x","2027-01-08","2027-01-08"]}}' }), { a: ['2027-01-08', '2027-02-05'] });
});

test('tạo bộ biểu mới (isoSeed): KB-01 có 10 mục hằng ngày + 3 mục bảo dưỡng không bắt buộc, có lịch KH 2027; isoList báo số việc bảo dưỡng', () => {
  const { env, owner } = setup();
  const items = itemsOf(env, 'KB-01');
  assert.equal(items.length, 13);
  const pm = items.filter((it) => it.cycle);
  assert.deepEqual(pm.map((it) => it.cycle), ['W', 'W', 'M']);
  assert.ok(pm.every((it) => it.required === false && it.input_type === 'CHOICE'));
  assert.ok(pm.every((it) => !it.choices_json.some((c) => c.code === 'STOP')), 'bảo dưỡng không có B (máy dừng)');
  const plan = env.g.pmPlan_(tplOf(env, 'KB-01'));
  assert.deepEqual(Object.keys(plan).sort(), pm.map((it) => it.item_key).sort());
  const fl = ok(owner.call('template.isoList', { set: 'FORMS' })).data.templates;
  const kb1 = fl.find((t) => t.key === 'KB-01');
  assert.equal(kb1.pm, 3);
  assert.equal(kb1.pm_add, 0);
  assert.equal(fl.find((t) => t.key === 'KB-09').pm, 0);
});

test('template.pmApply: thêm phần bảo dưỡng vào mẫu đã tạo ở bản cũ — giữ hạng mục/chữ người dùng đã sửa, lên phiên bản, lịch KH; làm lại báo không có gì; cần PIN', () => {
  const { env, owner, tid } = setup();
  const g = env.g;
  // Giả lập mẫu tạo ở d1.24: bỏ mục bảo dưỡng và lịch (một phiên bản mới chỉ có phần hằng ngày, người dùng sửa tên mục 1)
  const daily = itemsOf(env, 'KB-01').filter((it) => !it.cycle);
  const t0 = tplOf(env, 'KB-01');
  const items = daily.map((it, i) => ({ ...it, name_vi: i === 0 ? 'Tên anh tự sửa' : it.name_vi }));
  ok(owner.write('template.edit', { template_id: tid, items, plan_json: { v: 1, items: {} } }, { expected_version: t0.record_version }));
  const t1 = tplOf(env, 'KB-01');
  assert.equal(itemsOf(env, 'KB-01').length, 10);
  assert.deepEqual(plain(g.pmPlan_(t1)), {});
  assert.equal(ok(owner.call('template.isoList', { set: 'FORMS' })).data.templates.find((t) => t.key === 'KB-01').pm_add, 3);
  // Cấp 2 không được
  const kt = userClient(env, 'KT9', 2, '583921');
  assert.equal(errCode(kt.write('template.pmApply', { keys: ['KB-01'] })), 'FORBIDDEN');
  const r = ok(owner.write('template.pmApply', { keys: ['KB-01', 'KB-09', 'KB-05'] })).data;
  assert.deepEqual(r.updated.map((u) => [u.key, u.items, u.plans]), [['KB-01', 3, 3]]);
  assert.deepEqual(r.skipped, ['KB-05'], 'KB-09 không có phần bảo dưỡng (bỏ qua), KB-05 chưa tạo mẫu');
  const t2 = tplOf(env, 'KB-01');
  assert.equal(Number(t2.revision), Number(t1.revision) + 1);
  const now = itemsOf(env, 'KB-01');
  assert.equal(now.length, 13);
  assert.equal(now[0].name_vi, 'Tên anh tự sửa');
  assert.deepEqual(now.slice(10).map((it) => it.step_no), [11, 12, 13]);
  assert.deepEqual(now.slice(10).map((it) => it.item_key), [1, 2, 3].map((n) => g.pmItemKey_('KB-01', n)));
  assert.equal(Object.keys(g.pmPlan_(t2)).length, 3);
  assert.equal(errCode(owner.write('template.pmApply', { keys: ['KB-01'] })), 'ISO_NOTHING_TO_UPDATE');
  // Người dùng sửa lịch một mục → áp lại không đè lịch đã sửa
  const k1 = g.pmItemKey_('KB-01', 1);
  const plan = g.pmPlan_(t2);
  plan[k1] = ['2027-01-15'];
  const e = ok(owner.write('template.edit', { template_id: tid, plan_json: { v: 1, items: plan } }, { expected_version: t2.record_version })).data;
  assert.equal(e.new_revision, false, 'sửa lịch không lên phiên bản');
  assert.deepEqual(plain(g.pmPlan_(tplOf(env, 'KB-01'))[k1]), ['2027-01-15']);
  assert.equal(errCode(owner.write('template.pmApply', { keys: ['KB-01'] })), 'ISO_NOTHING_TO_UPDATE');
  assert.ok(env.rows('AuditLogs').some((a) => a.action === 'template.pmApply'));
});

test('template.edit plan_json: chỉ giữ hạng mục bảo dưỡng của mẫu, ngày sai → INVALID_VALUE, > 400 ngày → PLAN_TOO_MANY; bỏ hạng mục thì bỏ lịch của nó', () => {
  const { env, owner, tid } = setup();
  const g = env.g;
  const items = itemsOf(env, 'KB-01');
  const k1 = items[10].item_key;
  const edit = (payload) => owner.write('template.edit', { template_id: tid, ...payload }, { expected_version: tplOf(env, 'KB-01').record_version });
  ok(edit({ plan_json: { v: 1, items: { [k1]: ['2027-03-01', '2027-01-01'], [items[0].item_key]: ['2027-01-02'], lạ: ['2027-01-03'] } } }));
  assert.deepEqual(plain(g.pmPlan_(tplOf(env, 'KB-01'))), { [k1]: ['2027-01-01', '2027-03-01'] });
  assert.equal(errCode(edit({ plan_json: { v: 1, items: { [k1]: ['2027-02-30'] } } })), 'INVALID_VALUE');
  const many = Array.from({ length: 401 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10));
  assert.equal(errCode(edit({ plan_json: { v: 1, items: { [k1]: many } } })), 'PLAN_TOO_MANY');
  // Đổi chu kỳ mục 11 thành không chu kỳ (thành mục hằng ngày) → lịch của nó bỏ
  const ch = itemsOf(env, 'KB-01').map((it) => (it.item_key === k1 ? { ...it, cycle: '' } : it));
  ok(edit({ items: ch }));
  assert.deepEqual(plain(g.pmPlan_(tplOf(env, 'KB-01'))), {});
  // Chu kỳ lạ → ''
  const ch2 = itemsOf(env, 'KB-01').map((it) => (it.item_key === k1 ? { ...it, cycle: 'X' } : it));
  ok(edit({ items: ch2 }));
  assert.equal(itemsOf(env, 'KB-01').find((it) => it.item_key === k1).cycle, '');
});

test('check.submit: bảo dưỡng không bắt buộc; phiếu đủ hằng ngày là Xong; ngày nghỉ chỉ ghi bảo dưỡng vẫn Xong; pm_json ghi gọn', () => {
  const { env, kt, aid } = setup({ now: '2027-01-08T09:00:00+07:00' });
  const items = itemsOf(env, 'KB-01');
  const daily = items.filter((it) => !it.cycle), pm = items.filter((it) => it.cycle);
  const r1 = ok(kt.write('check.submit', { run_id: uuid(), assignment_id: aid, template_revision: 1, work_date: '2027-01-08', results: daily.map((it) => ({ item_key: it.item_key, choice: 'OK' })) })).data.run;
  assert.equal(r1.status, 'DONE');
  assert.equal(r1.total_count, 10, 'tổng không tính mục bảo dưỡng');
  assert.ok(!env.rows('Runs').find((r) => r.run_id === r1.run_id).pm_json, 'không có việc bảo dưỡng → pm_json trống');
  // Chủ nhật 10/01 (ngày nghỉ): chỉ ghi bảo dưỡng → Xong; pm_json có ký hiệu
  setNow(env, '2027-01-10T09:00:00+07:00');
  const rid = uuid();
  const r2 = ok(kt.write('check.submit', { run_id: rid, assignment_id: aid, template_revision: 1, work_date: '2027-01-10', results: [{ item_key: pm[0].item_key, choice: 'CLEAN' }] })).data.run;
  assert.equal(r2.status, 'DONE');
  const row = env.rows('Runs').find((r) => r.run_id === rid);
  const pj = typeof row.pm_json === 'string' ? JSON.parse(row.pm_json) : row.pm_json;
  assert.deepEqual(pj, [{ k: pm[0].item_key, r: 'OK', s: '○' }]);
  assert.equal(r2.results_json.find((x) => x.item_key === pm[0].item_key).pm, true);
  // Ngày làm việc chỉ ghi bảo dưỡng → Chưa xong (phần hằng ngày còn thiếu)
  setNow(env, '2027-01-11T09:00:00+07:00');
  const r3 = ok(kt.write('check.submit', { run_id: uuid(), assignment_id: aid, template_revision: 1, work_date: '2027-01-11', results: [{ item_key: pm[1].item_key, choice: 'OK' }] })).data.run;
  assert.equal(r3.status, 'PARTIAL');
});

test('người bảo dưỡng ghi thêm vào phiếu người kiểm: giữ người ghi từng mục; cấp 2 không sửa mục người khác (RESULT_NOT_YOURS); Trưởng BP sửa được, ghi tên; Không đạt báo theo người ghi', () => {
  const { env, owner, kt, bd, aid } = setup({ now: '2027-01-08T09:00:00+07:00' });
  const items = itemsOf(env, 'KB-01');
  const daily = items.filter((it) => !it.cycle), pm = items.filter((it) => it.cycle);
  const rid = uuid();
  const base = daily.map((it) => ({ item_key: it.item_key, choice: 'OK' }));
  const v1 = ok(kt.write('check.submit', { run_id: rid, assignment_id: aid, template_revision: 1, work_date: '2027-01-08', results: base, note: 'Người kiểm' })).data;
  // Người bảo dưỡng (cấp 2, khác người) ghi thêm mục bảo dưỡng, mục 2 Không đạt
  const add = [...base, { item_key: pm[0].item_key, choice: 'OK' }, { item_key: pm[1].item_key, choice: 'NG', note: 'Lọc rách' }];
  const v2 = ok(bd.write('check.submit', { run_id: rid, assignment_id: aid, template_revision: 1, work_date: '2027-01-08', results: add, note: 'đổi ghi chú' }, { expected_version: v1.record_version })).data;
  const bdId = env.rows('Users').find((u) => u.employee_code === 'BD1').user_id;
  const ktId = env.rows('Users').find((u) => u.employee_code === 'KT1').user_id;
  const run = env.rows('Runs').find((r) => r.run_id === rid);
  assert.equal(run.checked_by, ktId, 'chủ phiếu vẫn là người kiểm');
  assert.equal(run.note, 'Người kiểm', 'cấp 2 không sửa ghi chú chung của phiếu người khác');
  const res = run.results_json;
  assert.equal(res.find((x) => x.item_key === daily[0].item_key).by, undefined);
  assert.equal(res.find((x) => x.item_key === pm[0].item_key).by, bdId);
  const pj = typeof run.pm_json === 'string' ? JSON.parse(run.pm_json) : run.pm_json;
  assert.deepEqual(pj.map((x) => x.b), [bdId, bdId]);
  const abn = env.rows('Abnormals').find((a) => a.run_id === rid);
  assert.equal(abn.reported_by, bdId);
  // Người bảo dưỡng sửa mục người kiểm → RESULT_NOT_YOURS; bỏ mục người kiểm → RESULT_NOT_YOURS
  const bad = add.map((x, i) => (i === 0 ? { ...x, choice: 'ADJ' } : x));
  assert.equal(errCode(bd.write('check.submit', { run_id: rid, assignment_id: aid, template_revision: 1, work_date: '2027-01-08', results: bad }, { expected_version: v2.record_version })), 'RESULT_NOT_YOURS');
  assert.equal(errCode(bd.write('check.submit', { run_id: rid, assignment_id: aid, template_revision: 1, work_date: '2027-01-08', results: add.slice(1) }, { expected_version: v2.record_version })), 'RESULT_NOT_YOURS');
  // Trưởng bộ phận (owner) sửa được; mục sửa ghi tên Trưởng BP
  const bad2 = add.map((x) => (x.item_key === pm[0].item_key ? { ...x, choice: 'CLEAN' } : x));
  ok(owner.pin(OWNER_PIN));
  const v3 = ok(owner.write('check.submit', { run_id: rid, assignment_id: aid, template_revision: 1, work_date: '2027-01-08', results: bad2 }, { expected_version: v2.record_version })).data;
  const ownId = env.rows('Users').find((u) => u.employee_code === 'NV-001').user_id;
  const run2 = env.rows('Runs').find((r) => r.run_id === rid);
  assert.equal(run2.results_json.find((x) => x.item_key === pm[0].item_key).by, ownId);
  assert.equal(run2.results_json.find((x) => x.item_key === pm[1].item_key).by, bdId, 'mục không đổi giữ người ghi');
  // Chủ phiếu (người kiểm) sửa được cả phiếu (như trước d1.25, kể cả sau khi Trưởng BP sửa); mục sửa thành của chủ phiếu
  const bad3 = bad2.map((x) => (x.item_key === pm[0].item_key ? { ...x, choice: 'OK' } : x));
  ok(kt.write('check.submit', { run_id: rid, assignment_id: aid, template_revision: 1, work_date: '2027-01-08', results: bad3 }, { expected_version: v3.record_version }));
  const run3 = env.rows('Runs').find((r) => r.run_id === rid);
  assert.equal(run3.results_json.find((x) => x.item_key === pm[0].item_key).by, undefined);
  assert.equal(run3.results_json.find((x) => x.item_key === pm[1].item_key).by, bdId);
});

test('pm.report: kế hoạch – thực hiện cả năm (đúng ngày, muộn, bỏ, quá hạn, hôm nay, chưa tới), tên người làm; lọc khu vực; cấp 1 xem được', () => {
  const { env, kt, bd, aid, mid } = setup({ now: '2027-01-08T09:00:00+07:00' });
  const g = env.g;
  const pm = itemsOf(env, 'KB-01').filter((it) => it.cycle);
  const wk = pm[0]; // tuần: 08/01, 15/01, 22/01…
  const plan = g.pmPlan_(tplOf(env, 'KB-01'))[wk.item_key];
  assert.ok(plan.includes('2027-01-08') && plan.includes('2027-01-15'));
  ok(bd.write('check.submit', { run_id: uuid(), assignment_id: aid, template_revision: 1, work_date: '2027-01-08', results: [{ item_key: wk.item_key, choice: 'OK' }] }));
  setNow(env, '2027-01-18T09:00:00+07:00');
  ok(kt.write('check.submit', { run_id: uuid(), assignment_id: aid, template_revision: 1, work_date: '2027-01-18', results: [{ item_key: wk.item_key, choice: 'REPL' }] }));
  setNow(env, '2027-01-29T09:00:00+07:00');
  const look = userClient(env, 'TC1', 1, '391746');
  const d = ok(look.call('pm.report', { year: 2027 })).data;
  assert.equal(d.year, '2027');
  assert.equal(d.rows.length, 1);
  const row = d.rows[0];
  assert.equal(row.machine_id, mid);
  assert.equal(row.items.length, 3);
  const occ = row.items[0].occ;
  const st = (p) => occ.find((o) => o.plan === p);
  assert.equal(st('2027-01-08').status, 'DONE');
  const bdName = env.rows('Users').find((u) => u.employee_code === 'BD1');
  assert.equal(st('2027-01-08').by, bdName.display_name || 'BD1', 'tên người làm');
  assert.deepEqual([st('2027-01-15').status, st('2027-01-15').late, st('2027-01-15').sym], ['LATE', 3, '●']);
  assert.equal(st('2027-01-22').status, 'MISSED');
  assert.equal(st('2027-01-29').status, 'DUE');
  assert.equal(st('2027-02-19').status, 'PLANNED', 'tuần Tết không có lịch');
  const sum = Object.values(d.totals).reduce((a, b) => a + b, 0) - d.totals.plan;
  assert.equal(sum, d.totals.plan, 'tổng các trạng thái = số đợt kế hoạch');
  // Lọc khu vực khác → rỗng
  const other = env.rows('Areas').find((a) => a.area_id !== env.rows('Machines').find((m) => m.machine_id === mid).area_id);
  if (other) assert.equal(ok(look.call('pm.report', { year: 2027, area_id: other.area_id })).data.rows.length, 0);
  assert.equal(errCode(look.call('pm.report', { year: 'abc' })), 'INVALID_VALUE');
});

test('pm.report: máy chủ chưa migrateSchema 1.5.0 (thiếu Runs.pm_json) → MIGRATE_REQUIRED; lưu phiếu vẫn được; migrate xong báo cáo chạy', () => {
  const { env, kt, owner, aid } = setup({ now: '2027-01-08T09:00:00+07:00' });
  const g = env.g;
  g.dbReset_();
  const sheet = g.book_('B').getSheetByName('Runs');
  const hdr = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  sheet.getRange(1, hdr.indexOf('pm_json') + 1).setValue('');
  g.dbReset_();
  assert.equal(errCode(owner.call('pm.report', { year: 2027 })), 'MIGRATE_REQUIRED');
  const pm = itemsOf(env, 'KB-01').filter((it) => it.cycle);
  ok(kt.write('check.submit', { run_id: uuid(), assignment_id: aid, template_revision: 1, work_date: '2027-01-08', results: [{ item_key: pm[0].item_key, choice: 'OK' }] }));
  g.migrateSchema();
  g.dbReset_();
  assert.equal(ok(owner.call('pm.report', { year: 2027 })).data.rows.length, 1);
});

test('bảng tháng PDF: phần B bảo dưỡng sau phần hằng ngày — ô trắng ngày kế hoạch, xám ngày khác, ký hiệu khi làm, hàng Người bảo dưỡng; thống kê việc chưa làm', () => {
  const { env, bd, aid, mid, tid } = setup({ now: '2027-01-08T09:00:00+07:00' });
  const g = env.g;
  const pm = itemsOf(env, 'KB-01').filter((it) => it.cycle);
  ok(bd.write('check.submit', { run_id: uuid(), assignment_id: aid, template_revision: 1, work_date: '2027-01-08', results: [{ item_key: pm[0].item_key, choice: 'CLEAN' }] }));
  setNow(env, '2027-02-03T09:00:00+07:00');
  g.dbReset_();
  const md = g.monthData_(mid, '2027-01');
  const tpl = md.templates.find((t) => t.template_id === tid);
  const grid = g.monthGrid_(md, tpl, '', { list: [], map: {} });
  const col = (day) => 2 + day;
  const bRows = grid.rows.filter((r) => /^B\d/.test(String(r[0])));
  assert.equal(bRows.length, 3);
  const first = grid.rows.indexOf(bRows[0]);
  assert.equal(bRows[0][col(8)], '○');
  assert.equal(grid.colors[first][col(7)].bg, '#D9D9D9', 'không phải ngày kế hoạch: xám');
  assert.notEqual((grid.colors[first][col(8)] || {}).bg, '#D9D9D9', 'ngày kế hoạch: ô trắng');
  assert.ok(grid.extra && grid.extra.length >= 1);
  assert.ok(grid.pm.plan >= 4 + 4 + 1);
  assert.equal(grid.pm.done, 1);
  assert.ok(grid.pm.open >= 1);
  const maint = grid.rows.find((r) => /bảo dưỡng|保养/i.test(String(r[1] || r[0])));
  assert.ok(maint, 'có hàng Người bảo dưỡng');
  assert.ok(String(maint[col(8)]).length > 0);
});
