// d1.50 (Checksheet – Rà soát phiên 5): báo cáo và bản in — mỗi lỗi một nhóm test tái hiện.
// X1 chữ đậm/nghiêng lan sang phần sau (thấy ở PDF thật) · X2 bước dựng hồ sơ hỏng để lại nửa phiếu · X3 gán cũ đã ngừng đứng trước gán mới
// · X4 số nhỏ bị làm tròn khi in · X5 việc bảo dưỡng trong biểu tuần/tháng không in · X6 hai người trùng tên ngắn · X7 mục lục lệch dòng
// · X8 đợt bảo dưỡng trước ngày gán / máy đã ngừng gán · X9 lý do bỏ sót: thứ tự ngày, kỳ của máy đã ngừng gán · X10 in một ca
import test from 'node:test';
import assert from 'node:assert/strict';
import * as J from '../../js/judge.js';
import { userClient, uuid, deptSetup as setup } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };
const lastDoc = (s) => [...s.env.drive._docs.values()].pop();
const tablesOf = (doc) => doc.body.children.filter((x) => x.kind === 'table');
const rowTexts = (t) => t.rows.map((r) => r.cells.map((c) => c.getText()));
const parasOf = (el) => (el.kind === 'p' ? [el] : el.kind === 'table' ? el.rows.flatMap((r) => r.cells.flatMap(parasOf)) : (el.children || []).flatMap(parasOf));
/** Đoạn có chữ đang nghiêng / đậm trong thân tài liệu */
const italics = (doc) => parasOf(doc.body).filter((p) => p.text.trim() && p.st.ITALIC === true).map((p) => p.text);
const label = (s, k) => s.env.g.lab_(k);
const pmItem = (name, cycle = 'W') => ({ name_vi: name, input_type: 'CHOICE', required: false, cycle, choices_json: [{ code: 'OK', sym: '✓', vi: 'Đạt', zh: '正常', result: 'OK' }, { code: 'NG', sym: '✗', vi: 'Không đạt', zh: '异常', result: 'FAIL' }] });
/** Biểu có 1 mục hằng ngày + 1 việc bảo dưỡng, lịch dates */
function pmTpl(s, frequency, codes, dates, extra = {}) {
  const t = s.tpl(frequency, codes, { items: [{ name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60 }, pmItem('Vệ sinh lọc gió')], ...extra });
  const its = s.env.rows('TemplateItems').filter((x) => x.template_id === t.tid).sort((a, b) => a.step_no - b.step_no);
  t.pmKey = its[1].item_key;
  const tp = s.env.rows('Templates').find((x) => x.template_id === t.tid);
  ok(s.owner.write('template.edit', { template_id: t.tid, name_vi: tp.name_vi, plan_json: { v: 1, items: { [t.pmKey]: dates } } }, { expected_version: tp.record_version }));
  return t;
}
/** In trọn hồ sơ tháng, trả tài liệu (giả) */
function dossier(s, payload) {
  const st = ok(s.owner.call('dossier.start', payload)).data;
  let next = 0;
  while (next < st.total) next = ok(s.owner.call('dossier.step', { job_id: st.job_id, next })).data.next;
  const doc = lastDoc(s);
  ok(s.owner.call('dossier.finish', { job_id: st.job_id }));
  return doc;
}

test('X1 chữ nghiêng/đậm của dòng chú thích không lan sang bảng, tiêu đề, khối ký phía sau (phiếu, hồ sơ tháng, biểu trống)', () => {
  const s = setup('2026-12-21T08:00:00+07:00');
  const t = s.tpl('DAY', ['TB-0007', 'TB-0031'], { form_code: 'KB-01', items: [{ name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60, how_vi: 'Xem đồng hồ' }] });
  ok(s.check(t, 'TB-0007', '2026-12-21', 75));
  const notes = ['rpt.legend', 'rpt.sign_hint', 'rpt.no_abnormals', 'ds.note', 'bf.legend', 'bf.applies'].map((k) => label(s, k).slice(0, 12));
  const check = (what, doc) => assert.deepEqual(italics(doc).filter((x) => !notes.some((n) => x.startsWith(n))), [], what);
  s.pdf('TB-0007', '2026-12');
  check('phiếu một máy', lastDoc(s));
  check('hồ sơ tháng', dossier(s, { ym: '2026-12', drive: false }));
  ok(s.owner.call('template.formPdf', { template_id: t.tid }));
  const bf = lastDoc(s);
  check('biểu mẫu trống', bf);
  const guide = tablesOf(bf).pop();
  assert.ok(rowTexts(guide)[1].join().includes('Xem đồng hồ'));
  assert.ok(guide.rows[1].cells.every((c) => parasOf(c).every((p) => p.st.BOLD !== true)), 'bảng hướng dẫn đậm cả bảng');
});

test('X2 bước dựng hồ sơ hỏng giữa chừng: phần dở được bỏ hết dù đoạn cuối tài liệu không xóa được', () => {
  const s = setup('2026-12-21T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007']);
  ok(s.check(t, 'TB-0007', '2026-12-21'));
  const st = ok(s.owner.call('dossier.start', { ym: '2026-12', drive: false })).data;
  const real = s.env.g.machineSheet_;
  s.env.g.machineSheet_ = (pd, ...a) => { real(pd, ...a); pd.body.appendParagraph('NỬA PHIẾU HỎNG'); throw new Error('boom'); };
  assert.equal(s.owner.call('dossier.step', { job_id: st.job_id, next: 0 }).code, 'INTERNAL_ERROR');
  s.env.g.machineSheet_ = real;
  ok(s.owner.call('dossier.step', { job_id: st.job_id, next: 0 }));
  const text = Buffer.from(ok(s.owner.call('dossier.finish', { job_id: st.job_id })).data.content_b64, 'base64').toString('utf8');
  assert.ok(!text.includes('NỬA PHIẾU HỎNG'));
  assert.equal(text.split('[PAGE]').length - 1, 1, 'phiếu in hai lần');
});

test('X3 máy có gán cũ đã ngừng đứng trước gán đang dùng của cùng biểu: bản in vẫn đếm bỏ sót như app', () => {
  const s = setup('2026-12-01T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007']);
  const a = s.env.rows('Assignments')[0];
  ok(s.owner.write('assignment.edit', { assignment_id: a.assignment_id, machine_id: a.machine_id, template_id: t.tid, active: false }, { expected_version: a.record_version }));
  ok(s.owner.write('assignment.edit', { assignment_id: uuid(), machine_id: a.machine_id, template_id: t.tid }));
  s.at('2026-12-06T09:00:00+07:00');
  assert.deepEqual(s.grid('TB-0007', '2026-12', t.tid).missed, ['1', '2', '3', '4', '5']);
});

test('X4 số đo, giới hạn nhỏ in đủ chữ số như đã gõ; số tính ra vẫn gọn 3 số lẻ (app = máy chủ)', () => {
  const s = setup('2026-12-21T08:00:00+07:00');
  const t = s.tpl('DAY', ['TB-0007'], { items: [{ name_vi: 'Dòng rò', input_type: 'NUMBER', unit: 'A', std_type: 'MAX', std_max: 0.00125 }] });
  ok(s.check(t, 'TB-0007', '2026-12-21', 0.0004));
  const g = s.grid('TB-0007', '2026-12', t.tid);
  assert.equal(g.rows[0][2], '≤ 0,00125 A');
  assert.equal(g.rows[0][3 + 20], '0,0004');
  for (const f of [J.fmtNumVi, s.env.g.fmtNumVi_]) {
    assert.deepEqual([0.00125, 1.0004, 12.5, 380, -0.05, 0.1 + 0.2, 380 * 0.93, 10 / 3, 0.0000004, 1e-9, '', null].map(f),
      ['0,00125', '1,0004', '12,5', '380', '-0,05', '0,3', '353,4', '3,333', '0,0000004', '0,000000001', '', '']);
  }
});

test('X5 biểu theo tuần / tháng có việc bảo dưỡng: bản in có phần B với kết quả đã ghi và hàng Người bảo dưỡng', () => {
  for (const f of ['WEEK', 'MONTH']) {
    const s = setup('2026-12-07T08:00:00+07:00'), t = pmTpl(s, f, ['TB-0007'], ['2026-12-11', '2026-12-25']);
    s.at('2026-12-11T08:00:00+07:00');
    ok(s.owner.write('check.submit', { run_id: uuid(), assignment_id: t.asg['TB-0007'], template_revision: 1, work_date: '2026-12-11',
      results: [{ item_key: t.key, value: 50 }, { item_key: t.pmKey, choice: 'OK' }] }));
    const md = s.md('TB-0007', '2026-12'), g = s.env.g.monthGrid_(md, md.templates[0], '', { list: [], map: {} });
    const b = g.rows.findIndex((r) => r[0] === 'B1');
    assert.ok(b > 0, f + ': không in việc bảo dưỡng');
    const col = f === 'WEEK' ? 3 + 1 : 3; // W50 = 07–13/12
    assert.equal(g.rows[b][col], '✓');
    assert.ok(g.rows.some((r) => r[1] === label(s, 'rpt.row_maint') && r[col]));
    assert.equal(g.pm.plan, 2); assert.equal(g.pm.done, 1);
    if (f === 'WEEK') {
      assert.equal(g.colors[b][3 + 3], null, 'W52 có ngày kế hoạch 25/12: ô trắng');
      assert.equal(g.colors[b][3 + 2].bg, '#D9D9D9', 'W51 không có kế hoạch: ô xám');
    }
  }
});

test('X6 hai người kiểm cùng chữ cuối tên: tên ngắn trong bảng phân biệt được và khớp chú giải; không trùng thì giữ như cũ', () => {
  const s = setup('2026-12-21T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007']);
  const mk = (code, name) => {
    const c = userClient(s.env, code, 2, '583920');
    const u = s.env.rows('Users').find((x) => x.employee_code === code);
s.env.g.withWriteLock_(() => s.env.g.writeCells_('Users', s.env.g.findOne_('Users', 'user_id', u.user_id).__row, { display_name: name }));
    s.env.g.cache_().remove('users:dir'); s.env.g.dbReset_();
    return c;
  };
  const a = mk('KT1', 'Nguyễn Văn Nam'), b = mk('KT2', 'Trần Hoài Nam');
  ok(s.check(t, 'TB-0007', '2026-12-21', 50, {}, 0, a));
  assert.ok(s.pdf('TB-0007', '2026-12').includes(' Nam = KT1 Nguyễn Văn Nam'));
  s.at('2026-12-22T09:00:00+07:00');
  b.login('KT2', '583920');
  ok(s.check(t, 'TB-0007', '2026-12-22', 50, {}, 0, b));
  const text = s.pdf('TB-0007', '2026-12');
  const who = rowTexts(tablesOf(lastDoc(s)).find((x) => x.rows[0].cells.length === 34)).find((r) => r[1] === label(s, 'rpt.row_checker'));
  assert.deepEqual([who[3 + 20], who[3 + 21]], ['V.Nam', 'H.Nam']);
  assert.ok(text.includes('V.Nam = KT1 Nguyễn Văn Nam') && text.includes('H.Nam = KT2 Trần Hoài Nam'), text.match(/Người kiểm[^\n]*/g));
  for (const f of [J.shortNames, s.env.g.shortNames_]) {
    assert.deepEqual({ ...f([['1', 'Nguyễn Văn Nam'], ['2', 'Lê Vũ Nam'], ['3', 'Trần Thương Thương'], ['4', 'Nam'], ['5', ''], ['1', 'Nguyễn Văn Nam']]) },
      { 1: 'V.Nam', 2: 'V.Nam2', 3: 'Thương', 4: 'Nam', 5: '' });
  }
});

test('X7 mục lục hồ sơ tháng: máy có hai biểu, biểu có dòng bảo dưỡng — bốn cột vẫn thẳng dòng từng biểu', () => {
  const s = setup('2026-12-07T08:00:00+07:00');
  const t1 = pmTpl(s, 'DAY', ['TB-0007'], ['2026-12-07', '2026-12-08'], { form_code: 'KB-01' });
  const t2 = s.tpl('WEEK', ['TB-0007'], { form_code: 'KB-09' });
  ok(s.check(t1, 'TB-0007', '2026-12-07'));
  ok(s.check(t2, 'TB-0007', '2026-12-07', 75));
  s.at('2026-12-10T09:00:00+07:00');
  const doc = dossier(s, { ym: '2026-12', drive: false });
  const row = rowTexts(tablesOf(doc).find((t) => t.rows[0].cells.length === 6 && t.rows[0].cells[0].getText() === '#'))[1];
  const lines = row.slice(2).map((x) => x.split('\n'));
  const at = lines[0].indexOf('KB-09');
  assert.ok(at > 0, JSON.stringify(lines));
  assert.equal(lines[1][at], '1/1', JSON.stringify(lines));
  assert.equal(lines[3][at], '1', JSON.stringify(lines));
});

test('X8 đợt bảo dưỡng trước ngày gán máy, hoặc của máy đã ngừng gán: không tính "chưa làm" ở bản in và Kế hoạch – Thực hiện', () => {
  const s = setup('2026-12-10T08:00:00+07:00'), t = pmTpl(s, 'DAY', ['TB-0007', 'TB-0008'], ['2026-12-04', '2026-12-11', '2026-12-18']);
  s.at('2026-12-11T08:00:00+07:00');
  ok(s.owner.write('check.submit', { run_id: uuid(), assignment_id: t.asg['TB-0008'], template_revision: 1, work_date: '2026-12-11', results: [{ item_key: t.key, value: 50 }, { item_key: t.pmKey, choice: 'OK' }] }));
  s.at('2026-12-21T09:00:00+07:00');
  const grid = (code) => { const md = s.md(code, '2026-12'); return s.env.g.monthGrid_(md, md.templates[0], '', { list: [], map: {} }); };
  const g = grid('TB-0007'), b = g.rows.findIndex((r) => r[0] === 'B1');
  assert.deepEqual({ ...g.pm }, { plan: 2, done: 0, open: 2 }, 'gán ngày 10/12: đợt 04/12 không phải của máy này');
  assert.equal(g.colors[b][3 + 3].bg, '#D9D9D9');
  assert.equal(g.colors[b][3 + 10], null);
  // Ngừng gán cả hai máy: đợt chưa làm thôi tính, đợt đã làm vẫn còn
  for (const code of ['TB-0007', 'TB-0008']) {
    const a = s.env.rows('Assignments').find((x) => x.assignment_id === t.asg[code]);
    ok(s.owner.write('assignment.edit', { assignment_id: a.assignment_id, machine_id: a.machine_id, template_id: t.tid, active: false }, { expected_version: a.record_version }));
  }
  assert.deepEqual({ ...grid('TB-0008').pm }, { plan: 1, done: 1, open: 0 });
  const r = ok(s.owner.call('pm.report', { year: 2026 })).data;
  assert.deepEqual(r.rows.map((x) => [x.machine_code, x.items[0].occ.map((o) => o.plan + ' ' + o.status)]), [['TB-0008', ['2026-12-11 DONE']]]);
  assert.equal(r.totals.plan, 1);
});

test('X9 lý do bỏ sót in theo thứ tự ngày; kỳ đã có lý do vẫn là bỏ sót (–) sau khi ngừng gán, như app', () => {
  const s = setup('2026-12-01T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007']);
  ok(s.check(t, 'TB-0007', '2026-12-01'));
  s.at('2026-12-06T09:00:00+07:00');
  for (const d of ['04', '02', '03']) ok(s.owner.write('missed.reason', { missed_id: uuid(), assignment_id: t.asg['TB-0007'], work_date: '2026-12-' + d, reason_vi: 'Dừng máy ngày ' + d }));
  const text = s.pdf('TB-0007', '2026-12');
  assert.deepEqual(text.match(/Dừng máy ngày \d+/g), ['Dừng máy ngày 02', 'Dừng máy ngày 03', 'Dừng máy ngày 04']);
  const a = s.env.rows('Assignments')[0];
  ok(s.owner.write('assignment.edit', { assignment_id: a.assignment_id, machine_id: a.machine_id, template_id: t.tid, active: false }, { expected_version: a.record_version }));
  const g = s.grid('TB-0007', '2026-12', t.tid);
  assert.deepEqual(g.rows[0].slice(3, 9), ['50', '–', '–', '–', '', '']);
  assert.deepEqual([g.counts.done, g.counts.due, g.missed, g.excused], [1, 4, [], ['2', '3', '4']]);
});

test('X10 report.pdf chọn một ca: bảng bất thường và lý do bỏ sót chỉ của ca đó', () => {
  const s = setup('2026-12-20T23:00:00+07:00'), t = s.tpl('SHIFT', ['TB-0007'], { shifts: '1,2,3' });
  ok(s.check(t, 'TB-0007', '2026-12-20', 71, { shift: '1' }));
  ok(s.check(t, 'TB-0007', '2026-12-20', 82, { shift: '2' }));
  const pdf = (shift) => Buffer.from(ok(s.owner.call('report.pdf', { machine_id: s.mac('TB-0007'), ym: '2026-12', shift })).data.content_b64, 'base64').toString('utf8');
  assert.ok(pdf('1').includes('71 °C') && !pdf('1').includes('82 °C'));
  assert.ok(pdf('').includes('71 °C') && pdf('').includes('82 °C'));
});
