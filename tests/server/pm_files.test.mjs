// d1.58 Hai tệp bảo dưỡng năm để lưu hồ sơ: pm.planPdf (một tờ kế hoạch chung cho cả hệ máy) và pm.machinePdf (hồ sơ thực hiện từng máy).
// Người dùng 24/12/2026: PDF bên M&E không có ngày 8/1 (mục 1, 2 làm ở Checksheet) → tệp phải đủ mục 1–6 như tờ Kế hoạch bảo trì năm
// (Word): 08/01 mục 1, 2 · 19/03 mục 1–4 · 18/06 mục 1–6.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, linkMe, meFeed, uuid, fakePngB64, OWNER_PIN } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 900)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };
const lastDoc = (env) => [...env.drive._docs.values()].pop();
const tablesOf = (doc) => doc.body.children.filter((x) => x.kind === 'table');
const rowTexts = (t) => JSON.parse(JSON.stringify(t.rows.map((r) => r.cells.map((c) => c.getText()))));
const pdfText = (r) => Buffer.from(r.data.content_b64, 'base64').toString('utf8');
/** Bảng mục × 12 tháng, bảng lịch theo ngày, bảng chi tiết */
const gridOf = (doc) => rowTexts(tablesOf(doc).find((t) => t.rows[0].cells[0].getText() === '#'));
const byDayOf = (doc) => rowTexts(tablesOf(doc).find((t) => t.rows[0].cells.length === 12))[1];
const detailOf = (doc) => rowTexts(tablesOf(doc).find((t) => /^Ngày KH/.test(t.rows[0].cells[0].getText())));

const step = (vi, zh) => ({ label_vi: vi, label_zh: zh });
const S4 = [step('Lọc khí, lọc nước (Thay mỗi 1000 h)', '空滤芯、水滤芯')];
const S56 = [step('Lưới lọc hút, lõi lọc nước', '吸气滤网'), step('Ghi số đo: Dòng điện', '记录测量值：电流'), step('Bơm mỡ ổ bi (Mỗi 2000 h)', '轴承加注润滑脂')];
const Q = ['2027-03-19', '2027-06-18', '2027-09-17', '2027-12-17'], H = ['2027-06-18', '2027-12-17'];

/** Biểu KB-01 gán cho TB-0007, TB-0008; M&E có việc quý (mục 4) và 6 tháng (mục 5, 6) cho cả hai máy. occ: {'q0|2027-03-19': {...}} */
function setup({ now = '2027-01-04T08:00:00+07:00', occ = {}, days = {}, extra = [] } = {}) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  const me = linkMe(env, meFeed());
  const eqs = meFeed().equipment;
  const pl = (id, code, e, title, steps, ds, o = {}) => ({
    plan_id: id, plan_code: code, equipment_id: e.equipment_id, equipment_code: e.equipment_code, equipment_name_vi: e.name_vi, equipment_name_zh: e.name_zh,
    location_id: e.location_id, title_vi: title, title_zh: title + ' 保养', interval_type: 'DATES', interval_value: '', active: true,
    checklist: steps ? { template_id: 'cl-' + id, revision: 1, name_vi: 'C', name_zh: '单', form_code: '', steps: steps.map((s, i) => ({ no: i + 1, ...s })) } : null,
    occurrences: ds.map((d) => ({ date: d, status: 'PLANNED', ...(occ[id + '|' + d] || {}) })).concat(o.more || []), ...(o.over || {})
  });
  me.pm = (y) => ({ rev: 'r1', year: Number(y), today: '', plans: Number(y) !== 2027 ? [] : [0, 1].flatMap((i) => [
    pl('q' + i, 'KH-010' + i, eqs[i], 'KB-01 · Bảo dưỡng quý – Máy nén khí', S4, days['q' + i] || Q),
    pl('h' + i, 'KH-020' + i, eqs[i], 'KB-01 · Bảo dưỡng 6 tháng – Máy nén khí', S56, days['h' + i] || H)]).concat(extra.map((f) => f(pl, eqs))) });
  env.g.dbReset_();
  env.g.syncMachines_(true);
  ok(owner.pin(OWNER_PIN));
  ok(owner.write('report.logo.set', { mime_type: 'image/png', content_b64: fakePngB64() }));
  ok(owner.write('template.isoSeed', { keys: ['KB-01'] }));
  const tid = env.g.isoUuid_('KB-01');
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  ok(owner.write('assignment.add', { template_id: tid, machine_ids: ['TB-0007', 'TB-0008'].map((c) => mac(c).machine_id) }));
  const asg = (code) => env.rows('Assignments').find((a) => a.machine_id === mac(code).machine_id && a.template_id === tid);
  const pm = env.rows('TemplateItems').filter((x) => x.template_id === tid && x.cycle).sort((a, b) => a.step_no - b.step_no);
  return { env, owner, me, tid, mac, asg, pm };
}

test('pm.planPdf: một tờ cho cả hệ máy — logo, áp dụng cho máy nào, đủ mục 1–6 (Checksheet + M&E), lịch theo ngày như tờ Word, chỗ ký', () => {
  const { env, tid } = setup();
  const look = userClient(env, 'TC1', 1, '391746');
  const stateBefore = JSON.stringify(env.rows('SystemState'));
  const r = ok(look.call('pm.planPdf', { year: 2027, template_id: tid }));
  assert.equal(r.data.file_name, 'KeHoachBaoDuong_KB-01_2027.pdf');
  assert.equal(r.data.machines, 2);
  assert.equal(r.data.items, 6);
  assert.equal(r.data.me_missing, false);
  assert.equal(JSON.stringify(env.rows('SystemState')), stateBefore, 'tờ kế hoạch không cấp số BC');
  const txt = pdfText(r), doc = lastDoc(env);
  assert.match(txt, /KẾ HOẠCH BẢO DƯỠNG ĐỊNH KỲ NĂM 2027\nMÁY NÉN KHÍ/);
  assert.match(txt, /2027年定期保养计划 – 空压机/);
  assert.match(txt, /Mã biểu mẫu · 表单编号: KB-01/);
  assert.match(txt, /Áp dụng cho · 适用设备: TB-0007 Máy nén khí 01 · TB-0008 Máy nén khí 02/);
  assert.match(txt, /Mục 1–3: làm và ghi trên biểu kiểm tra \(Checksheet\)/);
  assert.match(txt, /Mục 4–6: làm và ghi trên phiếu bảo trì M&E/);
  assert.match(txt, /Người lập/);
  assert.match(txt, /Trưởng bộ phận/);
  const g = gridOf(doc);
  assert.equal(g.length, 1 + 6);
  assert.deepEqual(g.slice(1).map((x) => x[0]), ['1', '2', '3', '4', '5', '6']);
  assert.deepEqual(g.slice(1).map((x) => x[3]), ['Checksheet', 'Checksheet', 'Checksheet', 'M&E', 'M&E', 'M&E']);
  assert.match(g[1][2], /^Tuần/); assert.match(g[3][2], /^Tháng/); assert.match(g[4][2], /^Quý/); assert.match(g[5][2], /^6 tháng/);
  assert.match(g[1][4], /^08 15 22/, 'T1 có ngày 08');
  assert.equal(g[4][4 + 2], '19'); assert.equal(g[4][16], '4');
  assert.match(g[4][1], /Lọc khí, lọc nước/); assert.match(g[6][1], /Bơm mỡ ổ bi/);
  assert.ok(!txt.includes('Ghi số đo'), 'bước ghi số đo không phải một mục');
  assert.ok(!/Chỉ máy/.test(txt), 'hai máy cùng ngày: không tách hàng');
  const d = byDayOf(doc).map((x) => x.split('\n'));
  assert.equal(d[0][0], '08: 1, 2');
  assert.equal(d[0][1], '15: 1, 2, 3');
  assert.ok(d[2].includes('19: 1, 2, 3, 4'), d[2].join('|'));
  assert.ok(d[5].includes('18: 1, 2, 3, 4, 5, 6'), d[5].join('|'));
  assert.ok(d[11].includes('17: 1, 2, 3, 4, 5, 6'), d[11].join('|'));
});

test('pm.planPdf: máy khác ngày thì tách hàng, ghi rõ máy, đánh dấu *; máy bỏ mục ở gán; kế hoạch M&E đã ngừng không vào tờ kế hoạch', () => {
  const s = setup({ days: { q1: ['2027-03-26', '2027-06-25'] },
    extra: [(pl, eqs) => pl('x1', 'KH-0300', eqs[0], 'KB-01 · Việc cũ', null, ['2027-05-05'], { over: { active: false } })] });
  const a8 = s.asg('TB-0008');
  ok(s.owner.write('assignment.edit', { assignment_id: a8.assignment_id, overrides: { [s.pm[2].item_key]: { off: true } } }, { expected_version: a8.record_version }));
  const r = ok(s.owner.call('pm.planPdf', { year: 2027, template_id: s.tid }));
  const doc = lastDoc(s.env), g = gridOf(doc).slice(1);
  assert.deepEqual(g.map((x) => x[0]), ['1', '2', '3', '4', '4', '5', '6']);
  assert.match(g[2][1], /Chỉ máy: TB-0007 · 仅限设备：TB-0007$/, 'mục 3 tắt ở TB-0008');
  assert.match(g[3][1], /Chỉ máy: TB-0007 /);
  assert.match(g[4][1], /Chỉ máy: TB-0008 /);
  assert.equal(g[3][4 + 2], '19'); assert.equal(g[4][4 + 2], '26');
  const d = byDayOf(doc);
  assert.ok(d[2].split('\n').includes('19: 1, 2, 3*, 4*'), d[2]);
  assert.ok(d[2].split('\n').includes('26: 1, 2, 4*'), d[2]);
  assert.match(pdfText(r), /\* = chỉ một phần số máy/);
  assert.ok(!pdfText(r).includes('Việc cũ'));
  assert.ok(!d[4].includes('05:'));
});

test('pm.machinePdf: hồ sơ một máy — kết quả trong ô tháng, chi tiết từng lần (ngày làm, người làm, phiếu M&E), bất thường, số BC + nhật ký', () => {
  const s = setup({ now: '2027-01-08T09:00:00+07:00', occ: {
    'q0|2027-03-19': { status: 'LATE', work_order_code: 'BT-2703-001', done_date: '2027-03-22', done_by_name: 'Thợ B' } },
  extra: [(pl, eqs) => pl('x2', 'KH-0301', eqs[0], 'KB-01 · Bảo dưỡng 6 tháng – Máy nén khí', S56.slice(0, 1), [], { more: [
    { date: '2027-02-03', status: 'DONE', extra: true, work_order_code: 'BT-2702-009', done_date: '2027-02-03', done_by_name: 'Thợ C' }] })] });
  const { env, pm } = s;
  const bd = userClient(env, 'BD1', 2, '274615');
  const send = (iso, res) => { setNow(env, iso + 'T09:00:00+07:00'); return ok(bd.write('check.submit', { run_id: uuid(), assignment_id: s.asg('TB-0007').assignment_id, template_revision: 1, work_date: iso, results: res })); };
  send('2027-01-08', [{ item_key: pm[0].item_key, choice: 'CLEAN' }, { item_key: pm[1].item_key, choice: 'NG', note: 'Lưới rách' }]);
  setNow(env, '2027-03-24T09:00:00+07:00');
  const look = userClient(env, 'TC1', 1, '391746');
  const r = ok(look.call('pm.machinePdf', { year: 2027, machine_id: s.mac('TB-0007').machine_id }));
  assert.equal(r.data.file_name, 'HoSoBaoDuong_TB-0007_2027.pdf');
  assert.match(r.data.report_code, /^BC-2703-\d{3}$/);
  const doc = lastDoc(env), txt = pdfText(r);
  assert.match(txt, /HỒ SƠ BẢO DƯỠNG ĐỊNH KỲ NĂM 2027\nMÁY NÉN KHÍ 01/);
  assert.match(txt, new RegExp('Số · 编号: ' + r.data.report_code));
  assert.match(txt, /Thiết bị · 设备: TB-0007/);
  const g = gridOf(doc).slice(1);
  assert.deepEqual(g.map((x) => x[0]), ['1', '2', '3', '4', '5', '6']);
  assert.equal(g[0][3].split('\n')[0], '08 ○');
  assert.equal(g[1][3].split('\n')[0], '08 ✗');
  assert.equal(g[3][3 + 2], '19→22 ✓', 'M&E làm muộn');
  assert.equal(g[4][3 + 1], '03 ✓+', 'phiếu M&E ngoài lịch');
  assert.equal(g[4][3 + 5], '18', 'chưa tới');
  const d = detailOf(doc).slice(1);
  const at = (day, src) => d.find((x) => x[0] === day && x[2] === src);
  assert.deepEqual(at('08/01/2027', 'Checksheet').slice(1, 7), ['1 ○, 2 ✗', 'Checksheet', 'Làm đúng ngày · 按期完成', '08/01/2027', '', 'BD1']);
  assert.match(at('15/01/2027', 'Checksheet')[3], /^Bỏ \(không làm\)/);
  assert.equal(at('15/01/2027', 'Checksheet')[1], '1, 2, 3');
  const m = at('19/03/2027', 'M&E');
  assert.deepEqual([m[1], m[4], m[5], m[6], m[7]], ['4 ✓', '22/03/2027', '3', 'Thợ B', 'BT-2703-001']);
  assert.match(at('03/02/2027', 'M&E')[3], /\(ngoài lịch\)$/);
  assert.ok(!d.some((x) => x[0] === '18/06/2027'), 'chưa tới thì chưa vào bảng chi tiết');
  // Tổng đếm theo từng mục, khớp cột "Đúng ngày" của bảng (không tính phiếu ngoài lịch)
  assert.equal(r.data.totals.plan, g.reduce((n, x) => n + Number(x[15].split('/')[1]), 0));
  assert.equal(r.data.totals.done, g.reduce((n, x) => n + Number(x[15].split('/')[0]), 0));
  const rep = ok(look.call('pm.report', { year: 2027 })).data.rows.find((x) => x.machine_code === 'TB-0007');
  const csPlan = rep.items.reduce((n, it) => n + it.occ.length, 0);
  assert.equal(r.data.totals.plan, csPlan + 4 + 2 * 2, 'việc quý 4 đợt, hai mục 6 tháng × 2 đợt');
  const abn = tablesOf(doc).map(rowTexts).find((t) => /^Ngày · /.test(t[0][0]) && t[0].length === 5);
  assert.match(abn[1][1], /^2\. /); assert.equal(abn[1][2], 'Lưới rách'); assert.match(abn[1][4], /^Chưa xử lý/);
  const au = env.rows('AuditLogs').filter((x) => x.action === 'pm.machinePdf');
  assert.equal(au.length, 1);
  assert.equal(au[0].entity_id, s.mac('TB-0007').machine_id);
  // Lần sau số khác
  assert.notEqual(ok(look.call('pm.machinePdf', { year: 2027, machine_id: s.mac('TB-0007').machine_id })).data.report_code, r.data.report_code);
});

test('M&E không trả lời / chưa có cửa: vẫn ra tệp phần Checksheet, in dòng báo thiếu phần M&E và trả me_missing; có bản đọc trước thì dùng và ghi giờ', () => {
  const s = setup();
  s.me.pmDown = true;
  let r = ok(s.owner.call('pm.planPdf', { year: 2027, template_id: s.tid }));
  assert.equal(r.data.me_missing, true);
  assert.equal(r.data.items, 3);
  assert.match(pdfText(r), /CHƯA CÓ PHẦN VIỆC M&E/);
  r = ok(s.owner.call('pm.machinePdf', { year: 2027, machine_id: s.mac('TB-0007').machine_id }));
  assert.equal(r.data.me_missing, true);
  assert.match(pdfText(r), /CHƯA CÓ PHẦN VIỆC M&E/);
  s.me.pmDown = false;
  r = ok(s.owner.call('pm.planPdf', { year: 2027, template_id: s.tid }));
  assert.equal(r.data.me_missing, false);
  assert.equal(r.data.items, 6);
  s.me.pmDown = true;
  setNow(s.env, '2027-01-04T12:00:00+07:00');
  s.env.g.dbReset_();
  r = ok(s.owner.call('pm.planPdf', { year: 2027, template_id: s.tid }));
  assert.equal(r.data.items, 6);
  assert.equal(r.data.me_missing, false);
  assert.match(pdfText(r), /Phần M&E theo bản đọc lúc 04\/01\/2027 08:/);
});

test('quyền và lỗi: khác khu vực không tải được hồ sơ máy, tờ kế hoạch chỉ có máy khu vực mình; năm sai, biểu lạ, không có việc bảo dưỡng', () => {
  const s = setup();
  const kvB = userClient(s.env, 'KB9', 2, '482913', 'loc-b');
  const mid = s.mac('TB-0007').machine_id;
  assert.equal(errCode(kvB.call('pm.machinePdf', { year: 2027, machine_id: mid })), errCode(kvB.call('report.pdf', { machine_id: mid, ym: '2027-01' })), 'như báo cáo tháng của máy');
  assert.equal(kvB.call('pm.machinePdf', { year: 2027, machine_id: mid }).ok, false);
  assert.equal(errCode(kvB.call('pm.planPdf', { year: 2027, template_id: s.tid })), 'PMF_EMPTY');
  assert.equal(errCode(s.owner.call('pm.planPdf', { year: 1999, template_id: s.tid })), 'INVALID_VALUE');
  assert.equal(errCode(s.owner.call('pm.planPdf', { year: 2027, template_id: uuid() })), 'NOT_FOUND');
  assert.equal(errCode(s.owner.call('pm.machinePdf', { year: 2027, machine_id: 'khong-co' })), 'NOT_FOUND');
  const n = s.env.rows('AuditLogs').length;
  assert.equal(errCode(s.owner.call('pm.machinePdf', { year: 2027, machine_id: s.mac('TB-0031').machine_id })), 'PMF_EMPTY');
  assert.equal(s.env.rows('AuditLogs').filter((x) => x.action === 'pm.machinePdf').length, 0, 'không có gì để in thì không cấp số');
  assert.ok(s.env.rows('AuditLogs').length >= n);
});

test('dãy số gọn và tên hệ máy', () => {
  const { g } = freshServer({ now: '2027-01-04T08:00:00+07:00' });
  assert.equal(g.pmfRange_([3, 1, 2, 5]), '1–3, 5');
  assert.equal(g.pmfRange_([1, 2]), '1, 2');
  assert.equal(g.pmfRange_([4]), '4');
  assert.equal(g.pmfSystem_('Máy nén khí – kiểm tra hằng ngày'), 'Máy nén khí');
  assert.equal(g.pmfSystem_('Chiller'), 'Chiller');
});
