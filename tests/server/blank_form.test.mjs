// d1.42 Biểu mẫu trống: người dùng 19/12/2026 — "hệ máy nén khí có 1 biểu mẫu chung và có mã … tải biểu mẫu đấy đầy đủ để lưu hồ sơ",
// "biểu mẫu trống chưa ghi số liệu các ngày thôi, còn lại phải đầy đủ". template.formPdf {template_id, ym?}: logo, tên biểu, mã biểu,
// phiên bản, tần suất, đủ hạng mục A + B (chu kỳ), cột kỳ trống, hàng Người kiểm / Người bảo dưỡng / Trưởng BP, ký hiệu, bất thường trống, ký.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, linkMe, uuid, fakePngB64, OWNER_PIN } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const lastDoc = (env) => [...env.drive._docs.values()].pop();
const tablesOf = (doc) => doc.body.children.filter((x) => x.kind === 'table');
const rowTexts = (t) => JSON.parse(JSON.stringify(t.rows.map((r) => r.cells.map((c) => c.getText()))));
const pdfText = (r) => Buffer.from(r.data.content_b64, 'base64').toString('utf8');

function setup(keys = ['KB-01', 'KB-09']) {
  const env = freshServer({ now: '2026-12-19T08:00:00+07:00' });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  owner.pin(OWNER_PIN);
  ok(owner.write('report.logo.set', { mime_type: 'image/png', content_b64: fakePngB64() }));
  ok(owner.write('template.isoSeed', { keys }));
  const tpls = env.rows('Templates');
  const kb01 = tpls.find((t) => t.frequency === 'DAY');
  const kb09 = tpls.find((t) => t.frequency === 'WEEK');
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  for (const code of ['TB-0007', 'TB-0008']) ok(owner.write('assignment.edit', { assignment_id: uuid(), machine_id: mac(code).machine_id, template_id: kb01.template_id }));
  return { env, owner, kb01, kb09 };
}

test('biểu mẫu trống KB-01 (theo ngày): tiêu đề, mã biểu, phiên bản, ô ghi tay, đủ hạng mục A + B, 31 cột trống, không cấp số báo cáo', () => {
  const { env, owner, kb01 } = setup();
  ok(owner.write('template.edit', { template_id: kb01.template_id, form_code: 'KB-01' }, { expected_version: kb01.record_version }));
  const tpl = env.rows('Templates').find((t) => t.template_id === kb01.template_id);
  const stateBefore = JSON.stringify(env.rows('SystemState'));
  const r = ok(owner.call('template.formPdf', { template_id: tpl.template_id }));
  assert.equal(r.data.file_name, 'BieuMau_KB-01.pdf');
  assert.equal(r.data.form_code, 'KB-01');
  assert.equal(r.data.revision, Number(tpl.revision));
  assert.equal(r.data.pages, 1);
  assert.equal(r.data.machines, 2);
  const pdf = pdfText(r);
  assert.match(pdf, /MÁY NÉN KHÍ – KIỂM TRA HẰNG NGÀY/);
  assert.match(pdf, /Mã biểu mẫu · 表单编号: KB-01/);
  assert.match(pdf, new RegExp('Phiên bản · 版本: ' + tpl.revision));
  assert.match(pdf, /Tần suất · 频率: Mỗi ngày/);
  assert.match(pdf, /Tháng · 月份: _____\/________/);
  assert.match(pdf, /Áp dụng cho · 适用设备: TB-0007 .* · TB-0008 /);
  assert.match(pdf, /Cách ghi: số đo ghi giá trị/);
  assert.match(pdf, /Ký hiệu · 符号: ✓ Đạt/);
  assert.match(pdf, /Người kiểm tra · 点检人/);
  assert.match(pdf, /Hướng dẫn kiểm tra từng hạng mục/);
  assert.equal(r.data.guide, true);
  const doc = lastDoc(env);
  const grid = tablesOf(doc).find((t) => t.rows[0].cells.length === 3 + 31);
  assert.ok(grid, 'bảng 3 cột + 31 ngày');
  const rows = rowTexts(grid);
  assert.deepEqual(rows[0].slice(3, 6), ['1', '2', '3'], 'không chọn tháng: số ngày, không ghi thứ');
  const items = env.rows('TemplateItems').filter((x) => x.template_id === tpl.template_id && Number(x.revision) === Number(tpl.revision));
  const nB = items.filter((x) => x.cycle).length, nA = items.length - nB;
  assert.ok(nA > 0 && nB > 0);
  assert.equal(rows.filter((x) => /^\d+$/.test(x[0])).length, nA, 'đủ hạng mục phần A');
  assert.equal(rows.filter((x) => /^B\d+$/.test(x[0])).length, nB, 'đủ hạng mục phần B');
  const labels = rows.map((x) => x[1]);
  assert.ok(labels.some((x) => /^Người kiểm/.test(x)) && labels.some((x) => /^Người bảo dưỡng/.test(x)) && labels.some((x) => /^Trưởng BP xác nhận/.test(x)));
  const b1 = rows.find((x) => x[0] === 'B1');
  assert.match(b1[2], /^(Tuần|Tháng|Quý|6 tháng|Năm)/, 'phần B ghi chu kỳ');
  assert.ok(rows.slice(1).every((x) => x.slice(3).every((c) => c === '')), 'mọi ô kỳ trống');
  assert.ok(grid.rows.slice(1).every((row) => row.cells.slice(3).every((c) => !c.st.BACKGROUND_COLOR)), 'không chọn tháng: không tô xám');
  // Bảng bất thường trống 2 dòng (d1.43: gọn một trang)
  const abn = tablesOf(doc).find((t) => /^Ngày/.test(t.rows[0].cells[0].getText()) && t.rows[0].cells.length === 5);
  assert.equal(abn.rows.length, 3);
  // Chỉ đọc: không cấp số báo cáo
  assert.equal(JSON.stringify(env.rows('SystemState')), stateBefore);
});

test('biểu mẫu trống có tháng: ghi sẵn tháng, thứ dưới số ngày (CN chữ đỏ), ô xám ngày nghỉ và ngày không có lịch bảo dưỡng', () => {
  const { env, owner, kb01 } = setup();
  const r = ok(owner.call('template.formPdf', { template_id: kb01.template_id, ym: '2027-01' }));
  assert.match(r.data.file_name, /_2027-01\.pdf$/);
  assert.match(pdfText(r), /Tháng · 月份: 01\/2027/);
  assert.match(pdfText(r), /ô xám = ngày nghỉ/);
  const grid = tablesOf(lastDoc(env)).find((t) => t.rows[0].cells.length === 3 + 31);
  const rows = rowTexts(grid);
  assert.equal(rows[0][3 + 2], '3\nCN', '03/01/2027 Chủ nhật');
  assert.ok(grid.rows[0].cells[3 + 2].getText());
  const bg = (r, d) => grid.rows[r].cells[3 + d - 1].st.BACKGROUND_COLOR || '';
  assert.equal(bg(1, 3), '#D9D9D9', 'Chủ nhật nghỉ: cả cột xám');
  assert.equal(bg(1, 4), '', 'ngày làm: ô trắng');
  const b1 = rows.findIndex((x) => x[0] === 'B1');
  const work = [4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 18, 19, 20, 21, 22, 25, 26, 27, 28, 29];
  const b1bg = work.map((d) => bg(b1, d));
  assert.ok(b1bg.includes('') && b1bg.includes('#D9D9D9'), 'B1: ô trắng ngày kế hoạch, xám ngày không có lịch ' + b1bg.join(','));
});

test('biểu mẫu trống theo tuần (KB-09): cột W1–W5; người Tra cứu tải được; lỗi: mẫu không có / tháng sai', () => {
  const { env, owner, kb09 } = setup();
  const viewer = userClient(env, 'TC-01', 1, '482915');
  const r = ok(viewer.call('template.formPdf', { template_id: kb09.template_id }));
  assert.match(pdfText(r), /Tần suất · 频率: Mỗi tuần/);
  assert.match(pdfText(r), /Mã biểu mẫu · 表单编号: KB-09/, 'd1.43: bộ biểu tạo ra đã có mã = khóa');
  const grid = tablesOf(lastDoc(env)).find((t) => t.rows[0].cells.length === 3 + 5);
  assert.deepEqual(rowTexts(grid)[0].slice(3), ['W1', 'W2', 'W3', 'W4', 'W5']);
  assert.equal(r.data.machines, 0);
  assert.equal(errCode(owner.call('template.formPdf', { template_id: uuid() })), 'NOT_FOUND');
  assert.equal(errCode(owner.call('template.formPdf', { template_id: kb09.template_id, ym: '2027-13' })), 'INVALID_VALUE');
  // Xóa mã: ô mã để trống ghi tay
  ok(owner.write('template.edit', { template_id: kb09.template_id, form_code: '' }, { expected_version: env.rows('Templates').find((t) => t.template_id === kb09.template_id).record_version }));
  assert.match(pdfText(ok(owner.call('template.formPdf', { template_id: kb09.template_id }))), /Mã biểu mẫu · 表单编号: _{10}/, 'chưa có mã biểu: để trống ghi tay');
});

test('d1.43 mã biểu tự động: bộ soạn sẵn = khóa; mẫu tự tạo KB-nn tiếp theo; template.formCodes điền mẫu đang dùng còn trống mã', () => {
  const { env, owner, kb01, kb09 } = setup();
  const T = (id) => env.rows('Templates').find((t) => t.template_id === id);
  assert.equal(T(kb01.template_id).form_code, 'KB-01');
  assert.equal(T(kb09.template_id).form_code, 'KB-09');
  // Mẫu tự tạo: số KB lớn nhất + 1
  const a = uuid();
  ok(owner.write('template.edit', { template_id: a, name_vi: 'Máy bơm', frequency: 'DAY', form_code: '', items: [{ name_vi: 'Áp suất', input_type: 'PASS_FAIL' }] }));
  assert.equal(T(a).form_code, 'KB-10');
  // Mô phỏng dữ liệu cũ (trước d1.43): xóa mã của KB-01, mẫu tự tạo, và một mẫu đã ngừng
  const clear = (id) => ok(owner.write('template.edit', { template_id: id, form_code: '' }, { expected_version: T(id).record_version }));
  clear(kb01.template_id);
  clear(a);
  const b = uuid();
  ok(owner.write('template.edit', { template_id: b, name_vi: 'Mẫu cũ', frequency: 'DAY', items: [{ name_vi: 'X', input_type: 'PASS_FAIL' }] }));
  assert.equal(T(b).form_code, 'KB-10', 'số tiếp theo tính theo mã đang có');
  clear(b);
  ok(owner.write('template.archive', { template_id: b, active: false }, { expected_version: T(b).record_version }));
  const viewer = userClient(env, 'TC-02', 2, '482916');
  assert.equal(errCode(viewer.write('template.formCodes', {})), 'FORBIDDEN');
  const r = ok(owner.write('template.formCodes', {}));
  assert.deepEqual(r.data.filled.map((f) => f.form_code).sort(), ['KB-01', 'KB-10']);
  assert.equal(T(kb01.template_id).form_code, 'KB-01', 'mẫu bộ soạn sẵn lấy lại khóa');
  assert.equal(T(a).form_code, 'KB-10', 'mẫu tự tạo: số KB tiếp theo sau KB-09');
  assert.equal(T(b).form_code, '', 'mẫu đã ngừng không điền');
  assert.ok(env.rows('AuditLogs').some((x) => x.action === 'template.formCodes'));
  assert.equal(errCode(owner.write('template.formCodes', {})), 'FORM_CODES_NONE');
});

// d1.45: người dùng 19/12/2026 — "ưu tiên phần bảng cần to ra, chữ ký sát mép dưới, lề trên lề dưới sát mép nhất"
test('d1.45 biểu mẫu trống: lề trên/dưới 12 pt, bảng giãn kín trang (hàng cao hơn d1.44), đoạn cuối thu nhỏ để không sang trang trắng', () => {
  const { env, owner, kb01, kb09 } = setup();
  for (const tpl of [kb01, kb09]) {
    ok(owner.call('template.formPdf', { template_id: tpl.template_id, ym: '2027-01' }));
    const doc = lastDoc(env);
    assert.equal(doc.body.st.MARGIN_TOP, 12);
    assert.equal(doc.body.st.MARGIN_BOTTOM, 12);
    const grid = tablesOf(doc).find((t) => t.rows[0].cells.length > 6 && /^#$/.test(t.rows[0].cells[0].getText()));
    const mins = grid.rows.map((r) => r.st.MINIMUM_HEIGHT || 0).filter(Boolean);
    assert.ok(mins.length > 0 && Math.min(...mins) >= 14, 'hàng hạng mục giãn: ' + mins.join(','));
    // Ước lượng cả bảng theo cách máy chủ tính = đúng phần dành cho bảng (bảng kín trang, khối ký xuống cuối)
    const items = env.g.blankFormItems_(tpl);
    const budget = env.g.blankFormBudget_({ width: 762 }, ['x']);
    assert.ok(budget > 595 - 56 - 305, 'phần cho bảng lớn hơn d1.44');
    assert.ok(items.a.length > 0);
    const kids = doc.body.children;
    const si = kids.findIndex((x) => x.kind === 'table' && /^Người kiểm tra/.test(x.rows[0].cells[0].getText()));
    assert.ok(si > 0, 'có khối ký');
    const tail = kids[si + 1];
    assert.equal(tail.kind, 'p');
    assert.equal(tail.st.FONT_SIZE, 1, 'đoạn sau khối ký 1 pt');
    if (kids[si + 2]) assert.equal(kids[si + 2].kind, 'pb', 'sau đó là ngắt trang (trang hướng dẫn)');
  }
});
