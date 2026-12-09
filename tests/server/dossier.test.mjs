// d1.20 (Checksheet – In hồ sơ tháng): một PDF cả tập theo tháng — mục lục + ô ký cả tập, mỗi thiết bị một phiếu theo khung chung,
// dựng theo bước (dossier.start → step… → finish), lưu Drive HoSo/YYYY/MM, danh sách hồ sơ đã in, tải lại; khu vực phụ trách.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, makeClient, userClient, linkMe, uuid, fakePngB64, OWNER_PIN, OWNER_CODE } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
/** Owner đăng nhập lại (PIN đã đổi ở setup) */
const ownerAgain = (env) => { const c = makeClient(env); ok(c.login(OWNER_CODE, OWNER_PIN)); return c; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };

function setup() {
  const env = freshServer({ now: '2026-10-20T08:00:00+07:00' });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  owner.pin(OWNER_PIN);
  ok(owner.write('report.logo.set', { mime_type: 'image/png', content_b64: fakePngB64() }));
  const tid = uuid();
  const r = ok(owner.write('template.edit', {
    template_id: tid, name_vi: 'Máy nén khí hằng ngày', frequency: 'DAY', form_code: 'KB-01',
    items: [
      { name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60 },
      { name_vi: 'Tình trạng chung', input_type: 'CHOICE', choices_json: [{ code: 'OK', sym: '✓', vi: 'Đạt', zh: '正常', result: 'OK' }, { code: 'NG', sym: '✗', vi: 'Không đạt', zh: '异常', result: 'FAIL' }] }
    ]
  }));
  const keys = r.data.items.map((x) => x.item_key);
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  const asg = {};
  for (const code of ['TB-0007', 'TB-0031']) {
    asg[code] = uuid();
    ok(owner.write('assignment.edit', { assignment_id: asg[code], machine_id: mac(code).machine_id, template_id: tid }));
  }
  const res = (v, c) => [{ item_key: keys[0], value: v, note: v > 60 ? 'nóng' : '' }, { item_key: keys[1], choice: c || 'OK', note: c === 'NG' ? 'kêu to' : '' }];
  ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg['TB-0007'], template_revision: 1, work_date: '2026-10-20', results: res(55) }));
  ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg['TB-0031'], template_revision: 1, work_date: '2026-10-20', results: res(50) }));
  setNow(env, '2026-10-21T09:00:00+07:00');
  ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg['TB-0007'], template_revision: 1, work_date: '2026-10-21', results: res(72, 'NG') }));
  ok(owner.write('missed.reason', { missed_id: uuid(), assignment_id: asg['TB-0031'], work_date: '2026-10-21', reason_vi: 'Dừng máy bảo trì' }));
  setNow(env, '2026-11-02T08:00:00+07:00');
  env.g.dbReset_();
  return { env, tid, mac, asg };
}

/** Chạy trọn một lần in (start → step đến hết → finish), trả {start, steps, fin} */
function printAll(c, payload) {
  const start = ok(c.call('dossier.start', payload)).data;
  let next = 0, steps = 0;
  while (next < start.total) {
    const s = ok(c.call('dossier.step', { job_id: start.job_id, next })).data;
    assert.ok(s.next > next, 'mỗi bước dựng ít nhất một mục');
    next = s.next; steps++;
  }
  const fin = ok(c.call('dossier.finish', { job_id: start.job_id })).data;
  return { start, steps, fin };
}

test('dossier: một PDF cả tập — mục lục (đã kiểm/phải kiểm, kỳ thiếu, Không đạt chưa xử lý) + ô ký cả tập, mỗi máy một phiếu khung chung; lưu Drive, danh sách, tải lại', () => {
  const { env, mac } = setup();
  const owner = ownerAgain(env);
  const { start, fin } = printAll(owner, { ym: '2026-10' });
  assert.deepEqual(start.sections.map((s) => s.code), ['TB-0007', 'TB-0031'], 'chỉ máy có biểu, theo khu vực rồi mã');
  assert.match(start.code, /^BC-2611-\d{3}$/);
  assert.equal(fin.file_name, 'HoSo_Checksheet_2026-10.pdf');
  assert.ok(fin.file_id, 'mặc định lưu Drive');
  // Tổng: 12 ngày phải kiểm mỗi máy (20–31/10), TB-0007 kiểm 2, TB-0031 kiểm 1
  assert.deepEqual(fin.totals, { done: 3, due: 24, miss: 10 + 10, open: 2, fail: 2 });
  const pdf = Buffer.from(fin.content_b64, 'base64').toString('utf8');
  assert.match(pdf, /^%PDF/);
  assert.match(pdf, /HỒ SƠ KIỂM TRA THIẾT BỊ — 10\/2026/);
  assert.match(pdf, /设备点检记录 2026年10月/);
  assert.match(pdf, /Mục lục · 目录/);
  assert.match(pdf, /Xác nhận cả tập hồ sơ/);
  const doc = [...env.drive._docs.values()].pop();
  const toc = doc.body.children.find((x) => x.kind === 'table' && x.rows[0].cells[0].getText() === '#');
  const cellsOf = (i) => toc.rows[i].cells.map((c) => c.getText());
  const c1 = cellsOf(1);
  assert.match(c1[1], /^TB-0007 · /);
  assert.equal(c1[2], 'KB-01');
  assert.equal(c1[3], '2/12');
  assert.equal(c1[4], '22–31');
  assert.equal(c1[5], '2', 'hai mục Không đạt chưa xử lý (nhiệt độ, tình trạng)');
  assert.equal(toc.rows[1].cells[5].st.FOREGROUND_COLOR, '#B42318', 'chưa xử lý: chữ đỏ');
  const row2 = cellsOf(2);
  assert.match(row2[1], /^TB-0031 · /);
  assert.equal(row2[3], '1/12');
  assert.match(row2[4], /^22–31 \(1 kỳ có lý do · 1个周期有原因\)$/);
  // Mỗi máy một trang mới, khung chung: tên máy làm tiêu đề, mã biểu, Mục n/N, ký hiệu ✓ ✗ có chú giải
  assert.equal((pdf.match(/\[PAGE\]/g) || []).length, 2);
  assert.match(pdf, /Mục 1\/2 · 第1\/2项/);
  assert.match(pdf, /Mục 2\/2 · 第2\/2项/);
  assert.ok(pdf.includes(String(mac('TB-0007').name_vi).toUpperCase()));
  assert.match(pdf, /Ký hiệu · 符号: ✓ Đạt\/正常 · ✗ Không đạt\/异常/);
  assert.match(pdf, /Dừng máy bảo trì/);
  // Tài liệu tạm vào thùng rác, việc đã xóa khỏi ScriptProperties
  assert.equal(Object.keys(env.props.getProperties()).filter((k) => k.startsWith('DSJ_')).length, 0);
  assert.equal(env.drive._files.get(doc.id).trashed, true);
  // Đoạn chứa dấu ngắt trang thu nhỏ (không đẩy phiếu sang trang sau)
  assert.ok(doc.body.children.filter((x) => x.kind === 'pb').every((x) => x.st.FONT_SIZE === 1));
  // Drive HoSo/2026/10, danh sách, tải lại
  const f = env.drive._files.get(fin.file_id);
  const folder = env.drive._folders.get(f.parent);
  assert.equal(folder.name, '10');
  assert.equal(env.drive._folders.get(folder.parent).name, '2026');
  assert.equal(env.drive._folders.get(env.drive._folders.get(folder.parent).parent).name, 'HoSo');
  const list = ok(owner.call('dossier.list', { year: '2026' })).data;
  assert.deepEqual(list.years, ['2026']);
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].ym, '2026-10');
  assert.equal(list.items[0].code, start.code);
  const got = ok(owner.call('dossier.get', { file_id: fin.file_id })).data;
  assert.equal(got.content_b64, fin.content_b64);
  // Tệp khác của app (logo) không tải được qua dossier.get
  const logoId = env.g.setting_('report_logo_file_id');
  assert.equal(owner.call('dossier.get', { file_id: logoId }).code, 'NOT_FOUND');
  // Nhật ký
  assert.ok(env.rows('AuditLogs').some((a) => a.action === 'dossier.print' && a.entity_id === '2026-10'));
});

test('dossier: dựng theo bước — gọi trùng/chậm không dựng lại, bước hỏng giữa chừng bỏ phần dở; không lưu Drive; lọc biểu; hủy; tháng tương lai/trống báo lỗi', () => {
  const { env, tid } = setup();
  const owner = ownerAgain(env);
  const s = ok(owner.call('dossier.start', { ym: '2026-10', drive: false })).data;
  // Một bước dài: chỉ dựng được một máy mỗi bước khi đặt thời gian bước = 0
  env.g.DOSSIER_STEP_MS_ = 0;
  let st = ok(owner.call('dossier.step', { job_id: s.job_id, next: 0 })).data;
  assert.equal(st.next, 1);
  // App gửi lại next cũ (mạng chậm, thử lại): trả trạng thái máy chủ, không dựng lại
  st = ok(owner.call('dossier.step', { job_id: s.job_id, next: 0 })).data;
  assert.equal(st.next, 1);
  assert.equal(errCode(owner.call('dossier.finish', { job_id: s.job_id })), 'JOB_NOT_DONE');
  // Bước hỏng giữa chừng (lỗi sau khi đã thêm phần tử): bước sau bỏ phần dở rồi dựng lại từ mốc cũ
  const real = env.g.machineSheet_;
  env.g.machineSheet_ = (pd) => { pd.body.appendParagraph('NỬA PHIẾU HỎNG'); throw new Error('boom'); };
  assert.equal(owner.call('dossier.step', { job_id: s.job_id, next: 1 }).code, 'INTERNAL_ERROR');
  env.g.machineSheet_ = real;
  st = ok(owner.call('dossier.step', { job_id: s.job_id, next: 1 })).data;
  assert.equal(st.done, true);
  // Người khác không bước/hủy được việc của mình
  const c3 = userClient(env, 'TBP1', 3, '583921');
  assert.equal(c3.call('dossier.finish', { job_id: s.job_id }).code, 'FORBIDDEN');
  const fin = ok(owner.call('dossier.finish', { job_id: s.job_id })).data;
  const pdf = Buffer.from(fin.content_b64, 'base64').toString('utf8');
  assert.doesNotMatch(pdf, /NỬA PHIẾU HỎNG/);
  assert.equal((pdf.match(/\[PAGE\]/g) || []).length, 2);
  assert.equal(fin.file_id, '', 'tắt lưu Drive');
  assert.equal(ok(owner.call('dossier.list', {})).data.items.length, 0);
  assert.equal(errCode(owner.call('dossier.step', { job_id: s.job_id, next: 2 })), 'JOB_GONE');
  // Lọc theo biểu: tên tệp có mã biểu; hủy việc bỏ tài liệu tạm
  const s2 = ok(owner.call('dossier.start', { ym: '2026-10', template_id: tid })).data;
  const doc2 = [...env.drive._docs.values()].pop();
  assert.equal(ok(owner.call('dossier.cancel', { job_id: s2.job_id })).data.cancelled, true);
  assert.equal(env.drive._files.get(doc2.id).trashed, true);
  assert.equal(env.g.dossierFileName_({ ym: '2026-10', area_code: 'KV A', template_code: 'KB-01' }), 'HoSo_Checksheet_2026-10_KV-A_KB-01.pdf');
  assert.equal(errCode(owner.call('dossier.start', { ym: '2026-12' })), 'FUTURE_DATE');
  assert.equal(errCode(owner.call('dossier.start', { ym: '2026-08' })), 'DOSSIER_EMPTY');
  assert.equal(errCode(owner.call('dossier.start', { ym: '2026-13' })), 'INVALID_VALUE');
  // Người kiểm (cấp 2) không in cả tập
  const kt = userClient(env, 'KT1', 2, '583920');
  assert.equal(kt.call('dossier.start', { ym: '2026-10' }).code, 'FORBIDDEN');
});

test('dossier: khu vực phụ trách — Trưởng BP khu vực A chỉ in máy khu vực mình, chỉ thấy/tải hồ sơ trong phạm vi; việc dở quá 6 giờ tự dọn', () => {
  const { env } = setup();
  const c3a = userClient(env, 'TBP-A', 3, '583921', 'loc-a');
  const { start, fin } = printAll(c3a, { ym: '2026-10' });
  assert.deepEqual(start.sections.map((s) => s.code), ['TB-0007']);
  assert.equal(errCode(c3a.call('dossier.start', { ym: '2026-10', area_id: 'loc-b' })), 'AREA_FORBIDDEN');
  const owner = ownerAgain(env);
  const all = printAll(owner, { ym: '2026-10' }).fin;
  const c3b = userClient(env, 'TBP-B', 3, '583922', 'loc-b');
  // B không thấy hồ sơ của A và hồ sơ cả công ty; owner thấy cả hai
  assert.equal(ok(c3b.call('dossier.list', {})).data.items.length, 0);
  assert.equal(c3b.call('dossier.get', { file_id: fin.file_id }).code, 'FORBIDDEN');
  assert.equal(c3b.call('dossier.get', { file_id: all.file_id }).code, 'FORBIDDEN');
  assert.equal(ok(c3a.call('dossier.list', {})).data.items.length, 1);
  assert.equal(ok(owner.call('dossier.list', {})).data.items.length, 2);
  // Việc dở bỏ quên: lần in sau (quá 6 giờ) dọn trạng thái + tài liệu tạm
  const s = ok(owner.call('dossier.start', { ym: '2026-10' })).data;
  const doc = [...env.drive._docs.values()].pop();
  setNow(env, '2026-11-02T15:00:00+07:00');
  const owner2 = ownerAgain(env);
  const s2 = ok(owner2.call('dossier.start', { ym: '2026-10' })).data;
  assert.equal(env.drive._files.get(doc.id).trashed, true);
  assert.equal(errCode(owner2.call('dossier.step', { job_id: s.job_id, next: 0 })), 'JOB_GONE');
  ok(owner2.call('dossier.cancel', { job_id: s2.job_id }));
});

test('dossier: kèm báo cáo điện nước tháng (mỗi loại một trang, cuối tập) khi chọn và có đồng hồ; mục lục ghi số đồng hồ, chênh lệch vượt ngưỡng', () => {
  const { env } = setup();
  const owner = ownerAgain(env);
  const tong = uuid(), nhanh = uuid();
  ok(owner.write('meter.edit', { meter_id: tong, meter_code: 'E-TONG', name_vi: 'Điện tổng', utility_type: 'ELECTRICITY', area_id: 'loc-a' }));
  ok(owner.write('meter.edit', { meter_id: nhanh, meter_code: 'E-N1', name_vi: 'Điện nhánh', utility_type: 'ELECTRICITY', area_id: 'loc-a', parent_meter_id: tong }));
  for (let i = 0; i <= 32; i++) {
    const d = new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10);
    ok(owner.write('reading.create', { reading_id: uuid(), meter_id: tong, measured_at: d + 'T07:00:00+07:00', cumulative_value: 1000 + 100 * i }));
    ok(owner.write('reading.create', { reading_id: uuid(), meter_id: nhanh, measured_at: d + 'T07:00:00+07:00', cumulative_value: 500 + 80 * i }));
  }
  // Không chọn điện nước: không có mục điện nước
  let s = ok(owner.call('dossier.start', { ym: '2026-10' })).data;
  assert.equal(s.sections.some((x) => x.k === 'U'), false);
  ok(owner.call('dossier.cancel', { job_id: s.job_id }));
  const { start, fin } = printAll(owner, { ym: '2026-10', utilities: true });
  assert.deepEqual(start.sections.map((x) => x.k), ['M', 'M', 'U']);
  const pdf = Buffer.from(fin.content_b64, 'base64').toString('utf8');
  assert.match(pdf, /BÁO CÁO .*ĐIỆN/);
  assert.match(pdf, /BM-CĐ-08-01/);
  assert.equal((pdf.match(/\[PAGE\]/g) || []).length, 3);
  const doc = [...env.drive._docs.values()].pop();
  const toc = doc.body.children.find((x) => x.kind === 'table' && x.rows[0].cells[0].getText() === '#');
  const u = toc.rows[3].cells.map((c) => c.getText());
  assert.match(u[1], /^Báo cáo điện nước tháng/);
  assert.equal(u[2], 'BM-CĐ-08-01');
  assert.match(u[3], /^2 đồng hồ/);
  assert.match(u[5], /^1 chênh lệch vượt ngưỡng/, 'nhánh 80/tổng 100 → chênh 20 % > 3 %');
  // Lọc theo biểu thì không kèm điện nước
  s = ok(owner.call('dossier.start', { ym: '2026-10', utilities: true, template_id: env.rows('Templates')[0].template_id })).data;
  assert.equal(s.sections.some((x) => x.k === 'U'), false);
});
