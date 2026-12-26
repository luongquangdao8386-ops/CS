// Đăng nhập, người dùng (khu vực phụ trách), logo + PDF báo cáo, cấu hình ca, trạng thái hệ thống
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, makeClient, linkMe, uuid, fakePngB64, OWNER_PIN, OWNER_CODE } from '../helpers.mjs';

const NOW = '2026-10-28T08:00:00+07:00';

test('đăng nhập: PIN tạm phải đổi, sai 5 lần khóa, PIN yếu bị từ chối', () => {
  const env = freshServer({ now: NOW });
  const c = makeClient(env);
  assert.equal(c.login(OWNER_CODE, '358024').code, 'MUST_CHANGE_PIN');
  assert.equal(c.call('sync.bootstrap', {}).code, 'MUST_CHANGE_PIN');
  const weak = c.call('pin.change', { current_pin: '358024', new_pin: '123456' });
  assert.equal(weak.errors[0].code, 'PIN_WEAK');
  const ok = c.call('pin.change', { current_pin: '358024', new_pin: OWNER_PIN });
  assert.equal(ok.ok, true);
  const d = makeClient(env);
  for (let i = 0; i < 4; i++) assert.equal(d.login(OWNER_CODE, '111222').code, 'AUTH_FAILED');
  assert.equal(d.login(OWNER_CODE, '111222').code, 'PIN_LOCKED');
});

test('người dùng: tạo với khu vực, PIN tạm trả một lần; đổi cấp thu hồi phiên; không khóa Quản trị cuối cùng', () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  owner.pin(OWNER_PIN);
  const uid = uuid();
  let r = owner.write('user.create', { user_id: uid, employee_code: 'nv0012', display_name: 'Nguyễn Văn A', role_level: 2, area_ids: ['loc-a'] });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.data.temp_pin, /^\d{6}$/);
  r = owner.call('user.view', {});
  const u = r.data.items.find((x) => x.user_id === uid);
  assert.equal(u.employee_code, 'NV0012');
  assert.deepEqual(u.area_ids, ['loc-a']);
  r = owner.write('user.create', { user_id: uuid(), employee_code: 'NV0013', display_name: 'B', role_level: 2, area_ids: ['khong-co'] });
  assert.equal(r.errors[0].code, 'NOT_FOUND');
  r = owner.write('user.setRole', { user_id: uid, role_level: 3, area_ids: [] }, { expected_version: 1 });
  assert.equal(r.ok, true, JSON.stringify(r));
  const ownerRow = env.rows('Users').find((x) => x.is_system_owner);
  r = owner.write('user.lock', { user_id: ownerRow.user_id, reason: 'x' }, { expected_version: ownerRow.record_version });
  assert.equal(r.errors[0].code, 'SELF_ACTION');
  // Bootstrap gửi khu vực của người dùng
  const kt = userClient(env, 'KT9', 2, '583920', 'loc-a,loc-b');
  const b = kt.call('sync.bootstrap', {});
  assert.deepEqual(b.data.user.area_ids, ['loc-a', 'loc-b']);
  assert.ok(b.data.permissions.actions.includes('check.submit'));
  assert.ok(!b.data.permissions.actions.includes('template.edit'));
  assert.ok(Array.isArray(b.data.settings.shifts_json));
});

test('cấu hình ca: kiểm giờ HH:MM, không trùng số ca; đổi xong app nhận settings_rev mới', () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  owner.pin(OWNER_PIN);
  let r = owner.write('settings.edit', { changes: { shifts_json: [{ no: 1, start: '25:00', end: '14:00' }] } });
  assert.equal(r.errors[0].code, 'SHIFTS_INVALID');
  const before = owner.call('sync.changes', { cursor: 0 }).data.settings_rev;
  r = owner.write('settings.edit', { changes: { shifts_json: [{ no: 1, start: '07:00', end: '19:00' }, { no: 2, start: '19:00', end: '07:00' }] } });
  assert.equal(r.ok, true, JSON.stringify(r));
  const after = owner.call('sync.changes', { cursor: 0 }).data;
  assert.ok(after.settings_rev > before);
  env.g.dbReset_();
  const at = env.g.shiftAt_(new env.clock.Date('2026-10-29T03:00:00+07:00'));
  assert.deepEqual({ ...at }, { work_date: '2026-10-28', shift: '2' });
});

test('bắt buộc quét QR (d1.63): mặc định tắt, gửi xuống app; chỉ Quản trị đổi được, chỉ nhận bật/tắt; máy chủ vẫn nhận phiếu gửi muộn', () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  owner.pin(OWNER_PIN);
  const val = (c) => { env.g.dbReset_(); return c.call('sync.bootstrap', {}).data.settings.check_require_scan; };
  const kt = userClient(env, 'KT9', 2, '583920', '');
  const tbp = userClient(env, 'TBP9', 3, '583921', '');
  assert.equal(val(kt), false);
  tbp.pin('583921');
  assert.equal(tbp.write('settings.edit', { changes: { check_require_scan: true } }).ok, false);
  assert.equal(owner.write('settings.edit', { changes: { check_require_scan: 'yes' } }).errors[0].code, 'INVALID_VALUE');
  assert.equal(val(kt), false);
  assert.equal(owner.write('settings.edit', { changes: { check_require_scan: true } }).ok, true);
  assert.equal(val(kt), true);
  const tpl = env.rows('Templates').find((t) => t.frequency === 'DAY');
  const asg = env.rows('Assignments').find((x) => x.template_id === tpl.template_id);
  const it = env.rows('TemplateItems').find((x) => x.template_id === tpl.template_id && x.input_type === 'NUMBER');
  const r = kt.write('check.submit', { run_id: uuid(), assignment_id: asg.assignment_id, template_revision: 1, work_date: '2026-10-28', results: [{ item_key: it.item_key, value: 20, note: 'x' }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(owner.write('settings.edit', { changes: { check_require_scan: false } }).ok, true);
  assert.equal(val(kt), false);
});

test('vừa lên bản mới, đệm cài đặt còn do bản cũ ghi: app vẫn nhận đủ cài đặt mới, giá trị đã đặt giữ nguyên (d1.64)', () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  owner.pin(OWNER_PIN);
  assert.equal(owner.write('settings.edit', { changes: { runs_sync_days: 33 } }).ok, true);
  env.g.dbReset_();
  env.g.settings_();
  const old = JSON.parse(env.cache.get('cfg:settings'));
  delete old.check_require_scan;
  env.cache.put('cfg:settings', JSON.stringify(old), 60);
  env.g.dbReset_();
  // Qua JSON như khi gửi xuống app: khóa undefined sẽ biến mất
  const head = JSON.parse(JSON.stringify(owner.call('sync.bootstrap', { head_only: 1, pack: 1 }).data));
  assert.equal(head.settings.check_require_scan, false);
  assert.equal(head.settings.runs_sync_days, 33);
});

test('logo báo cáo + PDF bảng tháng của máy (logo đầu trang, bảng ca, bất thường, khối ký)', () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  owner.pin(OWNER_PIN);
  let r = owner.write('report.logo.set', { mime_type: 'image/png', content_b64: fakePngB64() });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(r.data.rev);
  const kt = userClient(env, 'KT1', 2, '583920');
  assert.equal(kt.write('report.logo.set', { mime_type: 'image/png', content_b64: fakePngB64() }).code, 'FORBIDDEN');
  assert.equal(kt.call('report.logo.get', {}).data.rev, r.data.rev);
  // Một lượt kiểm có mục Không đạt
  const asg = env.rows('Assignments'), tpls = env.rows('Templates'), macs = env.rows('Machines');
  const tpl = tpls.find((t) => t.frequency === 'SHIFT');
  const a = asg.find((x) => x.template_id === tpl.template_id);
  const items = env.rows('TemplateItems').filter((x) => x.template_id === tpl.template_id);
  const press = items.find((x) => x.name_vi === 'Áp suất khí nén');
  r = kt.write('check.submit', { run_id: uuid(), assignment_id: a.assignment_id, template_revision: 1, work_date: '2026-10-28', shift: '1', results: [{ item_key: press.item_key, value: 5.4, note: 'Áp thấp' }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  r = kt.call('report.pdf', { machine_id: a.machine_id, ym: '2026-10', shift: '1' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.data.report_code, /^BC-2610-001$/);
  assert.ok(r.data.content_b64.length > 10);
  const doc = [...env.drive._docs.values()].pop();
  const text = doc.text();
  assert.doesNotMatch(text, /PHIẾU KIỂM TRA THIẾT BỊ/);
  assert.ok(text.includes(String(macs.find((m) => m.machine_id === a.machine_id).name_vi).toUpperCase()), 'tiêu đề = tên thiết bị');
  assert.match(text, /5,4/);
  assert.match(text, /\b4\nCN\b/, 'dưới số ngày có thứ (04/10/2026 là Chủ nhật)');
  assert.match(text, /\b1\nT5\b/);
  assert.match(text, /Ký, ghi rõ họ tên/);
  // Logo to nằm cạnh tiêu đề trong thân phiếu (không ở đầu trang); hàng Người kiểm ghi tên ngắn như bản xem trước
  assert.equal(doc.header, null);
  const firstTbl = doc.body.children.find((x) => x.kind === 'table');
  assert.ok(firstTbl.rows[0].cells[0].children.some((ch) => (ch.images || []).length), 'có logo cạnh tiêu đề');
  const whoRow = text.split('\n').find((l) => l.startsWith(' | Người kiểm'));
  assert.deepEqual(whoRow.split(' | ').slice(3).filter(Boolean), ['KT1'], whoRow);
  assert.match(text, /Người kiểm · 点检人: KT1 = KT1/);
  // Bước trang trí hỏng không làm hỏng cả phiếu; lỗi máy chủ trả chi tiết ngắn cho app hiện
  assert.equal(env.g.pdfTry_('x', () => { throw new Error('boom'); }), false);
  const ie = env.g.internalError_({ action: 'report.pdf' }, new Error('Bad   thing\nhappened'));
  assert.equal((ie.data || {}).detail, 'Bad thing happened');
  const mac = macs.find((m) => m.machine_id === a.machine_id);
  assert.match(r.data.file_name, new RegExp(mac.machine_code));
});

test('system.status: kết nối M&E, trigger, thiết bị', () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  let r = owner.call('system.status', {});
  assert.equal(r.ok, true);
  assert.equal(r.data.checks.find((x) => x.key === 'me_link').status, 'WARN');
  assert.equal(r.data.checks.find((x) => x.key === 'triggers').status, 'OK');
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  r = owner.call('system.status', {});
  assert.equal(r.data.checks.find((x) => x.key === 'me_link').status, 'OK');
  assert.equal(r.data.me_link.linked, true);
});

test('PDF báo cáo máy tự giãn cỡ bảng: biểu ít hạng mục chữ to hơn, biểu dài cỡ nhỏ, nhiều bảng không giãn; ước lượng không vượt phần dành cho bảng', () => {
  const env = freshServer();
  const g = env.g;
  const budget = 595 - 56 - 268 - 24;
  const rowsOf = (key) => g.FORM_TEMPLATES_.find((t) => t.key === key).items
    .map((it, i) => [String(i + 1), it.name_vi + '\n' + it.name_zh, it.std_text_vi || '']).concat([['', '', ''], ['', '', '']]);
  const kb01 = g.pdfGridScale_({ rows: rowsOf('KB-01') }, true, 221, budget); // máy nén khí 10 mục
  const kb05 = g.pdfGridScale_({ rows: rowsOf('KB-05') }, true, 221, budget); // chiller 13 mục
  assert.ok(kb01.fs > kb05.fs && kb01.mark > kb05.mark, JSON.stringify([kb01, kb05]));
  assert.equal(kb05.fs, 7);
  assert.ok(kb01.minH > 0 && kb01.wItem + kb01.wStd === 221);
  assert.equal(kb01.markLong, 8, 'số đo dài trong cột ngày giữ 8 pt');
  const multi = g.pdfGridScale_({ rows: rowsOf('KB-01') }, true, 221, 0);
  assert.deepEqual([multi.fs, multi.minH], [7, 0]);
  // Ký tự Hán tính rộng gấp đôi
  assert.equal(g.pdfEstLines_('一二三四五六七八九十', 60, 10), 2);
  assert.equal(g.pdfEstLines_('abcdefghij', 60, 10), 1);
  assert.equal(g.pdfEstLines_('a\nb', 50, 10), 2);
});
