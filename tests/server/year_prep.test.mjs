// d1.33: nhắc chuẩn bị năm mới — tháng 1–10 xét năm nay, từ tháng 11 xét năm sau: chưa có ngày lễ/Tết, chưa đánh dấu Tết, biểu có
// bảo dưỡng (đang dùng, đang gán máy) chưa có ngày kế hoạch nào trong năm → dòng Trạng thái hệ thống "Chuẩn bị năm" cảnh báo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, linkMe, uuid, OWNER_PIN } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };
const row = (owner) => ok(owner.call('system.status', {})).data.checks.find((c) => c.key === 'year_prep');

test('Chuẩn bị năm: tháng 1–10 xét năm nay, từ tháng 11 năm sau; thiếu ngày lễ/Tết, Tết, lịch bảo dưỡng → WARN có tên biểu; đủ → OK', () => {
  const env = freshServer({ now: '2027-10-20T08:00:00+07:00' });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  ok(owner.pin(OWNER_PIN));
  const tid = uuid();
  const r = ok(owner.write('template.edit', {
    template_id: tid, name_vi: 'Máy nén khí', frequency: 'DAY', form_code: 'KB-01',
    items: [{ name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60 }, { name_vi: 'Vệ sinh lọc', input_type: 'PASS_FAIL', required: false, cycle: 'M' }]
  }));
  const kpm = r.data.items[1].item_key;
  const tpl = () => env.rows('Templates').find((t) => t.template_id === tid);
  ok(owner.write('template.edit', { template_id: tid, plan_json: { v: 1, items: { [kpm]: ['2027-10-29', '2027-11-26'] } } }, { expected_version: tpl().record_version }));
  // Mẫu chưa gán máy: chưa tính; tháng 10/2027 xét năm 2027 (mặc định có 21 ngày lễ/Tết 2027)
  let h = row(owner);
  assert.equal(h.status, 'OK', JSON.stringify(h));
  assert.match(h.value, /^2027: 21 ngày lễ\/Tết · lịch bảo dưỡng 0\/0 biểu/);
  const mac = env.rows('Machines').find((m) => m.machine_code === 'TB-0007');
  ok(owner.write('assignment.edit', { assignment_id: uuid(), machine_id: mac.machine_id, template_id: tid }));
  assert.equal(row(owner).status, 'OK');
  // Từ 01/11/2027: xét năm 2028 — chưa có ngày lễ/Tết, KB-01 chưa có lịch 2028
  setNow(env, '2027-11-01T08:00:00+07:00');
  h = row(owner);
  assert.equal(h.status, 'WARN');
  assert.match(h.value, /Chưa có ngày lễ\/Tết năm 2028/);
  assert.match(h.value, /1 biểu có bảo dưỡng chưa có lịch năm 2028: KB-01/);
  assert.ok(!/2027/.test(h.value), 'tháng 11 không xét năm nay nữa');
  assert.match(h.note, /Lịch ngày nghỉ/);
  // Có ngày lễ 2028 nhưng chưa có Tết → còn nhắc Tết
  ok(owner.pin(OWNER_PIN));
  const off = env.g.setting_('off_dates_json');
  ok(owner.write('settings.edit', { changes: { off_dates_json: [...off, { d: '2028-01-01', t: 'HOLIDAY' }] }, reason: 'x' }));
  h = row(owner);
  assert.match(h.value, /Năm 2028 chưa đánh dấu nghỉ Tết/);
  ok(owner.write('settings.edit', { changes: { off_dates_json: [...off, { d: '2028-01-01', t: 'HOLIDAY' }, { d: '2028-01-26', t: 'TET' }] }, reason: 'x' }));
  ok(owner.write('template.edit', { template_id: tid, plan_json: { v: 1, items: { [kpm]: ['2027-10-29', '2027-11-26', '2028-01-28'] } } }, { expected_version: tpl().record_version }));
  h = row(owner);
  assert.equal(h.status, 'OK', JSON.stringify(h));
  assert.match(h.value, /^2028: 2 ngày lễ\/Tết · lịch bảo dưỡng 1\/1 biểu/);
  // Mẫu ngừng dùng: không tính
  ok(owner.write('template.edit', { template_id: tid, plan_json: { v: 1, items: { [kpm]: ['2027-10-29'] } } }, { expected_version: tpl().record_version }));
  assert.equal(row(owner).status, 'WARN');
  ok(owner.write('template.archive', { template_id: tid, active: false }, { expected_version: tpl().record_version }));
  assert.equal(row(owner).status, 'OK');
});
