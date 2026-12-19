// d1.41: phần B của phiếu máy có thêm việc bảo dưỡng làm ở M&E (feed.maintenance) — report.pdf một máy và hồ sơ tháng.
// d1.42: bỏ kiểu gộp nhiều máy một biểu (người dùng 19/12/2026 "Bỏ kiểu gộp"): report.pdf {system} / dossier {group} không còn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, makeClient, linkMe, uuid, fakePngB64, OWNER_PIN, OWNER_CODE } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const ownerAgain = (env) => { const c = makeClient(env); ok(c.login(OWNER_CODE, OWNER_PIN)); return c; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };

const CHOICES = [{ code: 'OK', sym: '✓', vi: 'Đạt', zh: '正常', result: 'OK' }, { code: 'NG', sym: '✗', vi: 'Không đạt', zh: '异常', result: 'FAIL' }, { code: 'CLEAN', sym: '○', vi: 'Vệ sinh', zh: '清洁', result: 'OK' }];

/** Lịch M&E 2027: TB-0007 tháng (quá hạn 16/03), TB-0008 tháng (làm 10/03), TB-0031 (chiller, không có biểu này) */
function mePlans() {
  const plan = (id, code, eq, eqc, title, occ) => ({
    plan_id: id, plan_code: code, equipment_id: eq, equipment_code: eqc, equipment_name_vi: '', equipment_name_zh: '', location_id: 'loc-a',
    title_vi: title, title_zh: title + ' 中', interval_type: 'MONTH', interval_value: 1, active: true, checklist: null, occurrences: occ
  });
  return {
    rev: 'pm-r1', year: 2027, today: '', plans: [
      plan('p7', 'KH-0007', 'eq-7', 'TB-0007', 'Thay lọc dầu máy nén', [{ date: '2027-02-16', status: 'DONE', done_date: '2027-02-16', done_by_name: 'Trần Văn Hùng' }, { date: '2027-03-16', status: 'OPEN', work_order_code: 'BT-2703-002' }]),
      plan('p8', 'KH-0008', 'eq-8', 'TB-0008', 'Thay lọc dầu máy nén', [{ date: '2027-03-09', status: 'LATE', done_date: '2027-03-10', done_by_name: 'Trần Văn Hùng', work_order_code: 'BT-2703-001' }]),
      plan('p31', 'KH-0031', 'eq-31', 'TB-0031', 'Bảo dưỡng chiller', [{ date: '2027-03-12', status: 'DONE', done_date: '2027-03-12', done_by_name: 'Lê An' }])
    ]
  };
}

function setup() {
  const env = freshServer({ now: '2027-03-01T08:00:00+07:00' });
  const owner = ownerClient(env);
  const me = linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  me.pm = (y) => (Number(y) === 2027 ? mePlans() : { rev: 'x' + y, year: Number(y), today: '', plans: [] });
  owner.pin(OWNER_PIN);
  ok(owner.write('report.logo.set', { mime_type: 'image/png', content_b64: fakePngB64() }));
  const tid = uuid();
  const r = ok(owner.write('template.edit', {
    template_id: tid, name_vi: 'Biểu kiểm tra máy nén khí', name_zh: '空压机点检表', frequency: 'DAY', form_code: 'KB-01',
    items: [
      { name_vi: 'Áp suất xả', input_type: 'NUMBER', unit: 'bar', std_type: 'MAX', std_max: 8 },
      { name_vi: 'Tình trạng chung', input_type: 'CHOICE', choices_json: CHOICES },
      { name_vi: 'Vệ sinh lọc gió', input_type: 'CHOICE', choices_json: CHOICES, cycle: 'M' }
    ]
  }));
  const keys = r.data.items.map((x) => x.item_key);
  const t0 = env.rows('Templates').find((t) => t.template_id === tid);
  ok(owner.write('template.edit', { template_id: tid, plan_json: { v: 1, items: { [keys[2]]: ['2027-03-05'] } } }, { expected_version: t0.record_version }));
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  const asg = {};
  for (const code of ['TB-0007', 'TB-0008']) {
    asg[code] = uuid();
    ok(owner.write('assignment.edit', { assignment_id: asg[code], machine_id: mac(code).machine_id, template_id: tid }));
  }
  const submit = (code, date, v, extra = []) => {
    setNow(env, date + 'T09:00:00+07:00');
    ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg[code], template_revision: 1, work_date: date,
      results: [{ item_key: keys[0], value: v, note: v > 8 ? 'cao' : '' }, { item_key: keys[1], choice: 'OK' }, ...extra] }));
  };
  submit('TB-0007', '2027-03-01', 7.1);
  submit('TB-0008', '2027-03-01', 7.4);
  submit('TB-0007', '2027-03-05', 7.2, [{ item_key: keys[2], choice: 'CLEAN' }]);
  submit('TB-0008', '2027-03-05', 8.6);
  setNow(env, '2027-03-20T08:00:00+07:00');
  env.g.dbReset_();
  return { env, owner, me, tid, keys, mac };
}

const lastDoc = (env) => [...env.drive._docs.values()].pop();
const tablesOf = (doc) => doc.body.children.filter((x) => x.kind === 'table');
const rowTexts = (t) => JSON.parse(JSON.stringify(t.rows.map((r) => r.cells.map((c) => c.getText()))));

test('report.pdf một máy: việc M&E vào phần B của biểu chính; M&E mất mạng (chưa có bản đệm) → ghi chú trên phiếu, vẫn in', () => {
  const { env, me, mac } = setup();
  const owner = ownerAgain(env);
  const r = ok(owner.call('report.pdf', { machine_id: mac('TB-0008').machine_id, ym: '2027-03' })).data;
  const rows = rowTexts(tablesOf(lastDoc(env)).find((t) => t.rows[0].cells.length === 3 + 31));
  const b2 = rows.findIndex((x) => x[0] === 'B2');
  assert.match(rows[b2][1], /^Thay lọc dầu máy nén/);
  assert.equal(rows[b2][3 + 9], '✓');
  assert.ok(r.content_b64);
  env.g.cache_().removeAll(['mepm:2027']);
  me.pmDown = true;
  const r2 = ok(owner.call('report.pdf', { machine_id: mac('TB-0008').machine_id, ym: '2027-03' })).data;
  const pdf = Buffer.from(r2.content_b64, 'base64').toString('utf8');
  assert.match(pdf, /Chưa đọc được lịch bảo dưỡng M&E/);
  assert.ok(!rowTexts(tablesOf(lastDoc(env)).find((t) => t.rows[0].cells.length === 3 + 31)).some((x) => /^Thay lọc dầu/.test(x[1])));
  // M&E cũ chưa có cửa đọc (FORBIDDEN): không ghi chú
  me.pmDown = false;
  me.pm = null;
  const r3 = ok(owner.call('report.pdf', { machine_id: mac('TB-0008').machine_id, ym: '2027-03' })).data;
  assert.doesNotMatch(Buffer.from(r3.content_b64, 'base64').toString('utf8'), /lịch bảo dưỡng M&E/);
});

test('hồ sơ tháng: mỗi máy một mục (kể cả khi app cũ gửi group: true), phiếu máy có việc M&E ở phần B; report.pdf system: true không còn gộp', () => {
  const { env, mac } = setup();
  const owner = ownerAgain(env);
  assert.equal(env.g.systemSheet_, undefined);
  assert.equal(env.g.reportSystemPdf_, undefined);
  const start = ok(owner.call('dossier.start', { ym: '2027-03', group: true, drive: false })).data;
  assert.deepEqual(start.sections.map((s) => [s.k, s.code]), [['M', 'TB-0007'], ['M', 'TB-0008']]);
  let next = 0;
  while (next < start.total) next = ok(owner.call('dossier.step', { job_id: start.job_id, next })).data.next;
  const fin = ok(owner.call('dossier.finish', { job_id: start.job_id })).data;
  // 19 ngày phải kiểm mỗi máy (01–19/03, hôm nay 20/03 chưa hết), mỗi máy kiểm 2 ngày
  assert.equal(fin.totals.done, 4);
  assert.equal(fin.totals.due, 38);
  const doc = lastDoc(env);
  const toc = tablesOf(doc).find((t) => t.rows[0].cells[0].getText() === '#');
  assert.match(toc.rows[1].cells[1].getText(), /^TB-0007/);
  assert.match(toc.rows[2].cells[1].getText(), /^TB-0008/);
  const grids = tablesOf(doc).filter((t) => t.rows[0].cells.length === 3 + 31).map(rowTexts);
  assert.equal(grids.length, 2, 'mỗi máy một bảng');
  assert.ok(grids.every((rows) => rows.some((x) => /^B2$/.test(x[0]) && /^Thay lọc dầu máy nén/.test(x[1]))), 'việc M&E ở phần B từng máy');
  assert.equal(fin.content_b64 ? (Buffer.from(fin.content_b64, 'base64').toString('utf8').match(/\[PAGE\]/g) || []).length : 0, 2);
  // report.pdf {system: true} không có machine_id: như mọi report.pdf thiếu máy → lỗi, không gộp
  assert.equal(owner.call('report.pdf', { system: true, template_id: env.rows('Templates')[0].template_id, ym: '2027-03' }).ok, false);
  assert.ok(mac('TB-0007'));
});
