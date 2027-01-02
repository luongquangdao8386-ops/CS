// d1.67 Máy dừng: phiếu có mục chọn Máy dừng (STOP) thì ô số để trống (app gửi stop: true) tính là đã ghi "B", không thành Kiểm dở
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, uuid, OWNER_PIN } from '../helpers.mjs';

const NOW = '2027-01-04T09:00:00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const SYM = [{ code: 'OK', sym: '✓', vi: 'Đạt', zh: '正常', result: 'OK' }, { code: 'NG', sym: '✗', vi: 'Không đạt', zh: '异常', result: 'FAIL' }, { code: 'STOP', sym: 'B', vi: 'Máy dừng, dự phòng', zh: '停机备用', result: 'OK' }];

function setup(choices = SYM) {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  ok(owner.pin(OWNER_PIN));
  const tid = uuid(), asg = uuid();
  ok(owner.write('template.edit', { template_id: tid, name_vi: 'Quạt khí thải', frequency: 'DAY', items: [
    { name_vi: 'Quạt hút', group_key: 'MECH', input_type: 'CHOICE', choices_json: choices },
    { name_vi: 'Dòng điện quạt', group_key: 'ELEC', input_type: 'NUMBER', unit: 'A', std_type: 'RANGE', std_min: 10, std_max: 50 },
    { name_vi: 'Dòng 3 pha', group_key: 'ELEC', input_type: 'THREE_PHASE', unit: 'A', std_type: 'NONE' },
    { name_vi: 'Giờ chạy', group_key: 'OTHER', input_type: 'NUMBER', unit: 'h', std_type: 'NONE', required: false }] }));
  const mac = env.rows('Machines').filter((m) => m.active)[0];
  ok(owner.write('assignment.edit', { assignment_id: asg, machine_id: mac.machine_id, template_id: tid }));
  const items = env.rows('TemplateItems').filter((x) => x.template_id === tid).sort((a, b) => a.step_no - b.step_no);
  const [fan, amp, tri, hrs] = items.map((x) => x.item_key);
  const run = uuid();
  const submit = (c, results, ver = 0) => c.write('check.submit', { run_id: run, assignment_id: asg, template_revision: 1, work_date: '2027-01-04', shift: '', checked_at: NOW, results, note: '' }, { expected_version: ver });
  return { env, owner, mac, tid, k: { fan, amp, tri, hrs }, submit, row: () => env.rows('Runs').find((r) => r.run_id === run) };
}
const idle = (k) => [k.amp, k.tri, k.hrs].map((item_key) => ({ item_key, note: '', stop: true }));

test('Máy dừng: ô số trống ghi B, phiếu Xong đủ mục; bỏ Máy dừng thì ô số lại là thiếu', () => {
  const { owner, k, submit, row } = setup();
  ok(submit(owner, [{ item_key: k.fan, choice: 'STOP' }, ...idle(k)]));
  let r = row();
  assert.deepEqual([r.status, r.filled_count, r.total_count, r.fail_count], ['DONE', 4, 4, 0]);
  for (const x of r.results_json.slice(1)) assert.deepEqual([x.result, x.stop, x.sym, x.value_text], ['OK', true, 'B', 'B Máy dừng, dự phòng · 停机备用'], x.name_vi);
  assert.equal(r.results_json[1].value, null);
  // Máy chạy lại: có số thì theo số; stop: true gửi kèm số hoặc khi không còn mục Máy dừng thì không tính
  ok(submit(owner, [{ item_key: k.fan, choice: 'OK' }, { item_key: k.amp, value: 35, stop: true }, { item_key: k.tri, stop: true }], 1));
  r = row();
  assert.deepEqual([r.status, r.filled_count], ['PARTIAL', 2]);
  assert.deepEqual(r.results_json.map((x) => [x.result, !!x.stop]), [['OK', false], ['OK', false], ['EMPTY', false], ['EMPTY', false]]);
  assert.equal(r.results_json[1].value, 35);
});

test('Máy dừng nhưng app không gửi stop (bơm dự phòng dừng, máy vẫn chạy): ô số trống vẫn là thiếu; số đã ghi vẫn được chấm', () => {
  const { owner, k, submit, row } = setup();
  ok(submit(owner, [{ item_key: k.fan, choice: 'STOP' }, { item_key: k.amp, value: 35 }, { item_key: k.tri, values: [30, null, 30], stop: true }]));
  const r = row();
  assert.equal(r.status, 'PARTIAL');
  assert.deepEqual(r.results_json.map((x) => [x.result, !!x.stop]), [['OK', false], ['OK', false], ['EMPTY', false], ['EMPTY', false]]);
  const bad = submit(owner, [{ item_key: k.fan, choice: 'STOP' }, { item_key: k.amp, value: 5 }], 1);
  assert.equal(bad.ok, false, 'ngoài tiêu chuẩn vẫn bắt ghi chú');
});

test('Người khác ghi thêm vào phiếu máy dừng: app mới và app bản cũ (không gửi stop) đều lưu được; đổi ô người khác thì bị chặn', () => {
  const { env, k, submit, row } = setup();
  const a = userClient(env, 'KT1', 2, '583921'), b = userClient(env, 'KT2', 2, '583922');
  ok(submit(a, [{ item_key: k.fan, choice: 'STOP' }, { item_key: k.amp, stop: true }]));
  assert.equal(row().status, 'PARTIAL');
  ok(submit(b, [{ item_key: k.fan, choice: 'STOP' }, { item_key: k.amp, stop: true }, { item_key: k.tri, stop: true }], 1)); // app mới
  assert.equal(row().status, 'DONE');
  ok(submit(b, [{ item_key: k.fan, choice: 'STOP' }, { item_key: k.hrs, value: 120 }], 2)); // app bản cũ bỏ qua ô không có số
  const r = row();
  assert.deepEqual(r.results_json.map((x) => [!!x.stop, x.by === undefined]), [[false, true], [true, true], [true, false], [false, false]]);
  assert.equal(submit(b, [{ item_key: k.fan, choice: 'STOP' }, { item_key: k.amp, value: 35 }], 3).ok, false);
  assert.equal(submit(b, [{ item_key: k.fan, choice: 'STOP' }, { item_key: k.amp, stop: false }], 3).ok, false);
});

test('Bảng tháng PDF: ô số máy dừng in B; mẫu có lựa chọn Máy dừng không ký hiệu vẫn có chú giải B', () => {
  const plain = SYM.map(({ sym, ...c }) => c); // eslint-disable-line no-unused-vars
  for (const ch of [SYM, plain]) {
    const { env, owner, mac, tid, k, submit } = setup(ch);
    ok(submit(owner, [{ item_key: k.fan, choice: 'STOP' }, ...idle(k)]));
    ok(owner.call('report.pdf', { machine_id: mac.machine_id, ym: '2027-01', template_id: tid }));
    const md = env.g.monthData_(mac.machine_id, '2027-01');
    const g = env.g.monthGrid_(md, md.templates.find((t) => t.template_id === tid), '', { list: [], map: {} });
    assert.deepEqual([...g.rows.slice(1, 4).map((r) => r[6])], ['B', 'B', 'B']);
    assert.equal(g.syms.filter((s) => s.sym === 'B').length, 1);
  }
});
