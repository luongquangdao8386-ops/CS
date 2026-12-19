// d1.41 (Biểu theo hệ + việc bảo dưỡng M&E): người dùng 19/12/2026 — "mỗi hệ thống 1 biểu đầy đủ từ checksheet và lần bảo dưỡng,
// như máy nén khí thì chỉ cần 1 biểu". report.pdf {system: true} gộp các máy cùng biểu vào một bảng (cột Máy), phần B có thêm việc
// làm ở M&E (feed.maintenance); hồ sơ tháng {group: true} mỗi hệ một mục; phiếu một máy cũng có việc M&E.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, makeClient, linkMe, uuid, fakePngB64, OWNER_PIN, OWNER_CODE } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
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

test('sysLabels_: tên ngắn = phần khác nhau sau chữ chung; trùng/trống/dài → mã máy; một máy → mã máy', () => {
  const env = freshServer({ now: '2027-03-01T08:00:00+07:00' });
  const L = (names) => [...env.g.sysLabels_(names.map((n, i) => ({ name_vi: n, machine_code: 'TB-' + (i + 1) })))];
  assert.deepEqual(L(['Máy nén khí 01', 'Máy nén khí 02']), ['01', '02']);
  assert.deepEqual(L(['Bình tích khí #1', 'Bình tích khí #2', 'Bình tích khí #3']), ['#1', '#2', '#3']);
  assert.deepEqual(L(['Máy nén khí', 'Máy nén khí']), ['TB-1', 'TB-2']);
  assert.deepEqual(L(['Máy nén khí trục vít số một rất dài', 'Máy nén khí số hai']), ['TB-1', 'TB-2']);
  assert.deepEqual(L(['Máy nén khí 01']), ['TB-1']);
});

test('report.pdf system: các máy cùng biểu gộp một bảng (cột Máy), phần B có lịch biểu + việc M&E (✓ ngày làm, – quá hạn), người làm M&E trong hàng Người bảo dưỡng', () => {
  const { env, tid } = setup();
  const owner = ownerAgain(env);
  const r = ok(owner.call('report.pdf', { system: true, template_id: tid, ym: '2027-03' })).data;
  assert.equal(r.machines, 2);
  assert.match(r.file_name, /^BC-2703-\d{3}_KB-01_2027-03\.pdf$/);
  const pdf = Buffer.from(r.content_b64, 'base64').toString('utf8');
  assert.match(pdf, /BIỂU KIỂM TRA MÁY NÉN KHÍ/);
  assert.match(pdf, /Hệ thống · 系统: 2 thiết bị · 2台设备/);
  assert.match(pdf, /01 = TB-0007 Máy nén khí 01 · 02 = TB-0008 Máy nén khí 02/);
  assert.match(pdf, /Mã biểu mẫu · 表单编号: KB-01/);
  const doc = lastDoc(env);
  const grid = tablesOf(doc).find((t) => t.rows[0].cells.length === 4 + 31);
  assert.ok(grid, 'một bảng 4 cột + 31 ngày');
  const rows = rowTexts(grid);
  assert.match(rows[0][2], /^Máy/);
  // Phần A: mỗi hạng mục một nhóm, mỗi máy một hàng; tên hạng mục chỉ ở hàng đầu
  assert.deepEqual(rows.slice(1, 5).map((x) => x.slice(0, 3)), [['1', rows[1][1], '01'], ['', '', '02'], ['2', rows[3][1], '01'], ['', '', '02']]);
  assert.match(rows[1][1], /^Áp suất xả/);
  assert.equal(rows[1][3 + 1], '7,1');
  assert.equal(rows[2][3 + 1], '7,4');
  assert.equal(rows[2][3 + 5], '8,6');
  assert.equal(grid.rows[2].cells[3 + 5].st.BACKGROUND_COLOR, '#FDECEA', 'Không đạt nền đỏ');
  // Người kiểm gộp; Phần B: B1 lịch biểu (mỗi máy một hàng), B2/B3 việc M&E từng máy
  const who = rows.find((x) => /^Người kiểm/.test(x[1]));
  assert.ok(who && who[3 + 1]);
  const b1 = rows.findIndex((x) => x[0] === 'B1');
  assert.match(rows[b1][1], /^Vệ sinh lọc gió/);
  assert.equal(rows[b1][2], '01');
  assert.equal(rows[b1][3 + 5], '○');
  assert.equal(rows[b1 + 1][2], '02');
  assert.equal(rows[b1 + 1][3 + 5], '', 'ngày KH chưa làm: ô trắng');
  assert.equal(grid.rows[b1 + 2].cells[3 + 6].st.BACKGROUND_COLOR, '#D9D9D9', 'ngày không có lịch: ô xám');
  const b2 = rows.findIndex((x) => x[0] === 'B2'), b3 = rows.findIndex((x) => x[0] === 'B3');
  assert.match(rows[b2][1], /^Thay lọc dầu máy nén/);
  assert.equal(rows[b2][2], '01');
  assert.match(rows[b2][3], /M&E KH-0007/);
  assert.equal(rows[b2][3 + 16], '–', 'đợt 16/03 quá hạn');
  assert.equal(rows[b3][2], '02');
  assert.equal(rows[b3][3 + 10], '✓', 'làm muộn ngày 10/03: ✓ ngày làm');
  assert.equal(rows[b3][3 + 9], '', 'ngày KH 09/03 ô trắng');
  assert.ok(!rows.some((x) => /chiller/i.test(x[1])), 'việc M&E của máy khác biểu không vào');
  const maint = rows.find((x) => /^Người bảo dưỡng/.test(x[1]));
  assert.equal(maint[3 + 10], 'Hùng');
  assert.match(pdf, /Hùng = Trần Văn Hùng \(M&E\)/);
  assert.match(pdf, /hàng ghi M&E = việc bảo dưỡng làm ở app M&E/);
  // Bất thường có cột Máy
  const abn = tablesOf(doc).find((t) => /^Máy/.test(t.rows[0].cells[2] ? t.rows[0].cells[2].getText() : '') && t !== grid);
  assert.ok(abn, 'bảng bất thường có cột Máy');
  assert.ok(env.rows('AuditLogs').some((a) => a.action === 'report.pdf' && a.entity_type === 'TEMPLATE' && a.entity_id === tid));
  // Lọc khu vực khác: không có máy → NOT_ASSIGNED
  const locB = env.rows('Areas').find((a) => a.name_vi === 'Xưởng B');
  assert.equal(errCode(owner.call('report.pdf', { system: true, template_id: tid, ym: '2027-03', area_id: locB.area_id })), 'NOT_ASSIGNED');
  assert.equal(errCode(owner.call('report.pdf', { system: true, template_id: uuid(), ym: '2027-03' })), 'NOT_FOUND');
});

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

test('dossier group: mỗi hệ (khu vực + biểu) một mục — mục lục ghi tên biểu và các máy, tổng cộng đủ; không group thì mỗi máy một mục như cũ', () => {
  const { env } = setup();
  const owner = ownerAgain(env);
  const start = ok(owner.call('dossier.start', { ym: '2027-03', group: true, drive: false })).data;
  assert.equal(start.total, 1);
  assert.deepEqual(start.sections.map((s) => [s.k, s.code, s.n]), [['S', 'KB-01', 2]]);
  let next = 0;
  while (next < start.total) next = ok(owner.call('dossier.step', { job_id: start.job_id, next })).data.next;
  const fin = ok(owner.call('dossier.finish', { job_id: start.job_id })).data;
  // 19 ngày phải kiểm mỗi máy (01–19/03, hôm nay 20/03 chưa hết), mỗi máy kiểm 2 ngày
  assert.equal(fin.totals.done, 4);
  assert.equal(fin.totals.due, 38);
  const doc = lastDoc(env);
  const toc = tablesOf(doc).find((t) => t.rows[0].cells[0].getText() === '#');
  const c1 = toc.rows[1].cells.map((c) => c.getText());
  assert.match(c1[1], /^Biểu kiểm tra máy nén khí/);
  assert.match(c1[1], /2 thiết bị · 2台设备: TB-0007, TB-0008/);
  assert.equal(c1[2], 'KB-01');
  assert.match(c1[3], /^4\/38\n.*2\/4/, 'bảo dưỡng 2/4: lịch biểu (1/2) + M&E (1/2)');
  const pdf = Buffer.from(fin.content_b64, 'base64').toString('utf8');
  assert.match(pdf, /BIỂU KIỂM TRA MÁY NÉN KHÍ/);
  assert.equal((pdf.match(/\[PAGE\]/g) || []).length, 1);
  // Không group: mỗi máy một mục (như trước), phiếu máy có việc M&E
  const s2 = ok(owner.call('dossier.start', { ym: '2027-03', drive: false })).data;
  assert.deepEqual(s2.sections.map((s) => s.code), ['TB-0007', 'TB-0008']);
  ok(owner.call('dossier.cancel', { job_id: s2.job_id }));
});
