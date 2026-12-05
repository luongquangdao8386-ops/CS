// d1.11 (Biểu kiểm tra & bảo dưỡng – Phiên 1): lịch ngày nghỉ (Chủ nhật, lễ, Tết), ký hiệu ghi biểu ✓ ✗ △ ○ ● B,
// bộ mẫu KB-01…16 dựng từ 12 biểu Excel 2027 của người dùng (phần kiểm tra hằng ngày + biểu chạy thử tuần máy phát),
// mỗi máy một phiếu: biểu giấy gộp nhiều máy tách thành phiếu từng máy + phiếu chung (phòng máy phát, phòng điện)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as J from '../../js/judge.js';
import { freshServer, ownerClient, userClient, linkMe, uuid, OWNER_PIN } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const KEYS = Array.from({ length: 16 }, (_, i) => 'KB-' + String(i + 1).padStart(2, '0'));
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - (Date.now()); };
const itemsOf = (env, key) => {
  const id = env.g.isoUuid_(key);
  return env.rows('TemplateItems').filter((x) => x.template_id === id).sort((a, b) => a.step_no - b.step_no);
};

test('template.isoList {set:FORMS}: 16 mẫu KB-01…16 — 15 mẫu theo ngày nghỉ theo lịch + 1 mẫu chạy thử tuần máy phát; khóa không trùng bộ khác', () => {
  const env = freshServer({ now: '2026-12-05T08:00:00+07:00' });
  const owner = ownerClient(env);
  const d = ok(owner.call('template.isoList', { set: 'FORMS' })).data;
  assert.equal(d.set, 'FORMS');
  assert.equal(d.migrated, true);
  assert.deepEqual(d.templates.map((t) => t.key), KEYS);
  assert.deepEqual(d.templates.map((t) => t.items), [10, 9, 9, 8, 13, 4, 9, 5, 17, 10, 9, 7, 7, 4, 5, 2], 'đủ hạng mục phần hằng ngày của từng biểu');
  for (const t of d.templates) {
    assert.equal(t.frequency, t.key === 'KB-09' ? 'WEEK' : 'DAY', t.key);
    assert.equal(t.off_days, t.key !== 'KB-09', t.key);
    assert.equal(t.exists, false);
  }
  const others = new Set([...ok(owner.call('template.isoList', {})).data.templates, ...ok(owner.call('template.isoList', { set: 'DAILY' })).data.templates].map((t) => t.template_id));
  assert.ok(d.templates.every((t) => !others.has(t.template_id)));
  // Vừa ô sửa mẫu: ghi chú ≤ 300, cách kiểm tra ≤ 600 ký tự; không lộ mật khẩu màn hình máy (biểu chiller có ghi)
  for (const t of env.g.FORM_TEMPLATES_) {
    assert.ok(t.note_vi.length <= 300 && t.note_zh.length <= 300, t.key);
    for (const it of t.items) {
      assert.ok((it.how_vi || '').length <= 600 && (it.how_zh || '').length <= 600, t.key + ' ' + it.name_vi);
      assert.ok(!/mật khẩu|密码/.test(JSON.stringify(it) + t.note_vi), t.key);
    }
  }
});

test('template.isoSeed bộ FORMS: ký hiệu như biểu (✓ Đạt, ✗ Không đạt, △ Cần chú ý, ○ ● B Đạt), cách kiểm tra + xử lý, nghỉ theo lịch; biểu chạy thử máy phát có số đo', () => {
  const env = freshServer({ now: '2026-12-05T08:00:00+07:00' });
  const owner = ownerClient(env);
  assert.equal(owner.write('template.isoSeed', { keys: KEYS }).code, 'REAUTH_REQUIRED');
  ok(owner.pin(OWNER_PIN));
  const r = ok(owner.write('template.isoSeed', { keys: KEYS }));
  assert.equal(r.data.created.length, 16);
  const tpls = env.rows('Templates');
  for (const k of KEYS) {
    const t = tpls.find((x) => x.template_id === env.g.isoUuid_(k));
    assert.equal(t.off_days, k !== 'KB-09', k);
    assert.equal(t.frequency, k === 'KB-09' ? 'WEEK' : 'DAY');
  }
  const nk = itemsOf(env, 'KB-01');
  assert.equal(nk.length, 10);
  assert.equal(nk[2].name_vi, 'Áp suất cấp khí');
  assert.equal(nk[2].std_text_vi, '0,60 ~ 0,80 MPa');
  assert.match(nk[2].how_vi, /^Màn hình: .*Không đạt: Áp thấp/);
  // Tiêu chuẩn in trên màn kiểm, bảng tháng: chữ của biểu (app và máy chủ cùng quy tắc)
  assert.equal(env.g.stdText_(nk[2], 'vi'), '0,60 ~ 0,80 MPa');
  assert.equal(J.stdText(nk[2], 'vi'), '0,60 ~ 0,80 MPa');
  assert.equal(J.stdText({ ...nk[2], std_text_vi: '', std_text_zh: '' }, 'vi'), 'Đạt / Đã vệ sinh / Đã thay linh kiện / Máy dừng, dự phòng');
  assert.deepEqual(nk[2].choices_json.map((c) => [c.sym, c.code, c.result]),
    [['✓', 'OK', 'OK'], ['✗', 'NG', 'FAIL'], ['△', 'ADJ', 'WARN'], ['○', 'CLEAN', 'OK'], ['●', 'REPL', 'OK'], ['B', 'STOP', 'OK']]);
  const gen = itemsOf(env, 'KB-09');
  const num = gen.filter((x) => x.input_type === 'NUMBER').map((x) => [x.name_vi, x.unit, x.std_type, x.std_min, x.std_max]);
  assert.deepEqual(num, [
    ['Dầu bồn chính 3000 L', 'L', 'MIN', 2000, null], ['Điện áp ắc quy khi dừng', 'V', 'RANGE', 26, 28],
    ['Điện áp phát dây – dây', 'V', 'RANGE', 380, 420], ['Tần số', 'Hz', 'RANGE', 49, 51], ['Áp suất nhớt', 'bar', 'MIN', 2, null],
    ['Nhiệt độ nước làm mát', '°C', 'MAX', null, 95], ['Điện áp sạc khi chạy', 'V', 'RANGE', 27, 29], ['Giờ chạy tích lũy', 'h', 'NONE', null, null]
  ]);
  assert.equal(gen.find((x) => x.input_type === 'TEXT').name_vi, 'Giờ chạy – giờ dừng');
  assert.deepEqual(gen[0].choices_json.map((c) => c.sym), ['✓', '✗', '△', '○', '●', 'MĐ'], 'biểu chạy thử: MĐ thay cho B');
  // Tạo lại: không trùng
  assert.equal(errCode(owner.write('template.isoSeed', { keys: KEYS })), 'ISO_ALL_EXIST');
});

test('mỗi máy một phiếu: biểu gộp nhiều máy tách ra (bơm/tháp, máy phát/phòng máy phát, tủ điện/tụ bù/phòng điện); đồng hồ, quạt tủ điện bỏ được theo từng tủ', () => {
  const env = freshServer({ now: '2026-12-05T08:00:00+07:00' });
  const owner = ownerClient(env);
  const byKey = Object.fromEntries(env.g.FORM_TEMPLATES_.map((t) => [t.key, t]));
  // Phiếu từng máy không còn hạng mục của máy khác / của cả phòng
  const names = (k) => byKey[k].items.map((it) => it.name_vi).join(' | ');
  assert.doesNotMatch(names('KB-06'), /tháp/i);
  assert.doesNotMatch(names('KB-13'), /bơm/i);
  assert.doesNotMatch(names('KB-08'), /2 máy|bồn|tủ hòa|ATS|phòng máy/i);
  assert.match(names('KB-14'), /Dầu bồn chính 3000 L.*Tủ hòa đồng bộ, ATS.*Phòng máy/);
  assert.doesNotMatch(names('KB-12'), /tụ bù|Phòng điện/i);
  assert.match(names('KB-15'), /Bộ điều khiển tụ bù/);
  assert.match(names('KB-16'), /^Phòng điện/);
  assert.equal(byKey['KB-13'].items.find((it) => /Nước bể tháp/.test(it.name_vi)).group_key, 'QUALITY');
  // Chỉ đồng hồ và quạt là không bắt buộc (tủ không có thì bỏ ở phép gán)
  const opt = [...env.g.FORM_TEMPLATES_.flatMap((t) => t.items.filter((it) => it.required === false).map((it) => t.key + ' ' + it.name_vi))];
  assert.deepEqual(opt, ['KB-12 Điện áp dây 3 pha (U12, U23, U31)', 'KB-12 Dòng điện 3 pha (I1, I2, I3)', 'KB-12 Hệ số công suất cosφ',
    'KB-12 Quạt thông gió tủ', 'KB-15 Quạt thông gió tủ tụ bù']);
  // Gán KB-12 cho một tủ phân phối không có đồng hồ: bỏ V, A, cosφ được; bỏ mục bắt buộc thì không
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  ok(owner.pin(OWNER_PIN));
  ok(owner.write('template.isoSeed', { keys: ['KB-12', 'KB-15', 'KB-16'] }));
  const tid = env.g.isoUuid_('KB-12');
  const items = itemsOf(env, 'KB-12');
  const key = (re) => items.find((x) => re.test(x.name_vi)).item_key;
  const mac = env.rows('Machines').find((m) => m.active);
  const aid = uuid();
  const r = owner.write('assignment.edit', { assignment_id: aid, machine_id: mac.machine_id, template_id: tid, overrides: { [key(/^ACB/)]: { off: true } } });
  assert.equal(r.errors[0].code, 'OFF_REQUIRED');
  const ov = { [key(/^Điện áp/)]: { off: true }, [key(/^Dòng điện/)]: { off: true }, [key(/cosφ/)]: { off: true } };
  ok(owner.write('assignment.edit', { assignment_id: aid, machine_id: mac.machine_id, template_id: tid, overrides: ov }));
  const asg = env.rows('Assignments').find((a) => a.assignment_id === aid);
  assert.equal(items.filter((ti) => J.effItem(ti, asg.overrides_json).off).length, 3);
  assert.equal(items.filter((ti) => env.g.effItem_(ti, asg.overrides_json).off).length, 3);
});

/** Máy chủ có máy (M&E), mẫu KB-01 gán máy nén khí từ 28/12/2026 */
function setupForms() {
  const env = freshServer({ now: '2026-12-28T08:00:00+07:00' });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  ok(owner.pin(OWNER_PIN));
  ok(owner.write('template.isoSeed', { keys: ['KB-01', 'KB-09'] }));
  const tid = env.g.isoUuid_('KB-01');
  const mid = env.rows('Machines').find((m) => m.machine_code === 'TB-0007').machine_id;
  ok(owner.write('assignment.add', { template_id: tid, machine_ids: [mid] }));
  const aid = env.rows('Assignments').find((a) => a.template_id === tid).assignment_id;
  const kt = userClient(env, 'KT1', 2, '583920');
  return { env, owner, kt, tid, aid, mid, items: itemsOf(env, 'KB-01') };
}

test('lịch ngày nghỉ mặc định 2027: Chủ nhật, 7 ngày lễ, Tết 01–14/02; app và máy chủ cùng quy tắc; chỉ mẫu theo ca/ngày có "Nghỉ theo lịch"', () => {
  const env = freshServer({ now: '2026-12-05T08:00:00+07:00' });
  const g = env.g;
  assert.equal(g.setting_('off_weekdays'), '7');
  const dates = g.setting_('off_dates_json');
  assert.equal(dates.length, 21);
  assert.equal(dates.filter((x) => x.t === 'TET').length, 14);
  const settings = { off_weekdays: g.setting_('off_weekdays'), off_dates_json: dates };
  const cases = { '2027-01-01': 'HOLIDAY', '2027-01-02': '', '2027-01-03': 'WEEKLY', '2027-02-06': 'TET', '2027-02-07': 'TET', '2027-02-15': '',
    '2027-04-30': 'HOLIDAY', '2027-09-03': 'HOLIDAY', '2027-11-24': 'HOLIDAY', '2027-11-28': 'WEEKLY', '2026-12-27': 'WEEKLY' };
  for (const [d, k] of Object.entries(cases)) {
    assert.equal(g.offDayKind_(d), k, 'máy chủ ' + d);
    assert.equal(J.offDayKind(d, settings), k, 'app ' + d);
  }
  const tpl = (frequency, off_days) => ({ frequency, off_days });
  assert.equal(g.tplOffDay_(tpl('DAY', true), '2027-01-03'), 'WEEKLY');
  assert.equal(g.tplOffDay_(tpl('SHIFT', true), '2027-01-01'), 'HOLIDAY');
  assert.equal(g.tplOffDay_(tpl('DAY', false), '2027-01-03'), '', 'mẫu cũ không có cờ: Chủ nhật vẫn phải kiểm');
  assert.equal(g.tplOffDay_(tpl('WEEK', true), '2027-01-03'), '', 'mẫu theo tuần/tháng không theo ngày nghỉ');
  for (const t of [tpl('DAY', true), tpl('DAY', false), tpl('WEEK', true)]) {
    for (const d of Object.keys(cases)) assert.equal(J.tplOffDay(t, d, settings), g.tplOffDay_(t, d), JSON.stringify(t) + d);
  }
});

test('settings.edit lịch nghỉ: chuẩn hóa ngày nghỉ hằng tuần, kiểm ngày lễ/Tết (ngày sai, loại lạ, trùng → INVALID_VALUE)', () => {
  const env = freshServer({ now: '2026-12-05T08:00:00+07:00' });
  const owner = ownerClient(env);
  ok(owner.pin(OWNER_PIN));
  const set = (changes) => owner.write('settings.edit', { changes, reason: 'test' });
  ok(set({ off_weekdays: '7, 6,7' }));
  assert.equal(env.g.setting_('off_weekdays'), '6,7');
  ok(set({ off_weekdays: '' }));
  assert.equal(env.g.offDayKind_('2027-01-03'), '', 'không nghỉ hằng tuần');
  assert.equal(errCode(set({ off_weekdays: '8' })), 'INVALID_VALUE');
  assert.equal(errCode(set({ off_weekdays: 'CN' })), 'INVALID_VALUE');
  ok(set({ off_dates_json: [{ d: '2027-05-01', t: 'HOLIDAY' }, { d: '2027-01-01', t: 'HOLIDAY' }] }));
  assert.deepEqual(env.g.setting_('off_dates_json').map((x) => x.d), ['2027-01-01', '2027-05-01'], 'sắp theo ngày');
  assert.equal(env.g.offDayKind_('2027-02-05'), '', 'đã bỏ Tết');
  assert.equal(errCode(set({ off_dates_json: [{ d: '2027-02-30', t: 'TET' }] })), 'INVALID_VALUE');
  assert.equal(errCode(set({ off_dates_json: [{ d: '2027-02-03', t: 'PICNIC' }] })), 'INVALID_VALUE');
  assert.equal(errCode(set({ off_dates_json: [{ d: '2027-02-03', t: 'TET' }, { d: '2027-02-03', t: 'HOLIDAY' }] })), 'INVALID_VALUE');
  // Cài đặt gửi xuống app (bootstrap)
  const b = ok(owner.call('sync.bootstrap', {})).data;
  assert.equal(b.settings.off_weekdays, '');
  assert.equal(b.settings.off_dates_json.length, 2);
});

test('ghi ký hiệu: lượt kiểm lưu ký hiệu (✓ ✗ △ B), ✗ bắt ghi chú và báo Trưởng bộ phận, △ = Cần chú ý; kiểm ngày nghỉ vẫn được (không bắt buộc)', () => {
  const { env, kt, aid, items } = setupForms();
  setNow(env, '2027-01-03T09:00:00+07:00'); // Chủ nhật
  const res = items.map((it, i) => ({ item_key: it.item_key, choice: i === 0 ? 'NG' : i === 1 ? 'ADJ' : i === 2 ? 'STOP' : 'OK' }));
  let r = kt.write('check.submit', { run_id: uuid(), assignment_id: aid, template_revision: 1, work_date: '2027-01-03', results: res });
  assert.equal(errCode(r), 'FAIL_NOTE_REQUIRED');
  res[0].note = 'Màn hình báo E05';
  r = ok(kt.write('check.submit', { run_id: uuid(), assignment_id: aid, template_revision: 1, work_date: '2027-01-03', results: res }));
  const run = r.data.run;
  assert.equal(run.status, 'DONE');
  assert.equal(run.fail_count, 1);
  assert.equal(run.warn_count, 1);
  assert.deepEqual(run.results_json.slice(0, 4).map((x) => [x.sym, x.result, x.value_text]),
    [['✗', 'FAIL', '✗ Không đạt · 异常'], ['△', 'WARN', '△ Đã điều chỉnh, sửa · 已调整维修'], ['B', 'OK', 'B Máy dừng, dự phòng · 停机备用'], ['✓', 'OK', '✓ Đạt · 正常']]);
  assert.equal(env.g.gridCellText_(run.results_json[1]), '△');
  const abn = env.rows('Abnormals');
  assert.equal(abn.length, 1);
  assert.equal(abn[0].value_text, '✗ Không đạt · 异常');
});

test('bảng tháng PDF: ngày nghỉ (lễ, Chủ nhật) ô xám, không tính bỏ sót; ngày làm việc không kiểm vẫn là bỏ sót', () => {
  const { env, owner, kt, tid, aid, mid, items } = setupForms();
  setNow(env, '2027-01-06T08:00:00+07:00');
  const res = items.map((it) => ({ item_key: it.item_key, choice: 'OK' }));
  ok(kt.write('check.submit', { run_id: uuid(), assignment_id: aid, template_revision: 1, work_date: '2027-01-04', results: res }));
  const g = env.g;
  g.dbReset_();
  const md = g.monthData_(mid, '2027-01');
  const tpl = md.templates.find((t) => t.template_id === tid);
  const grid = g.monthGrid_(md, tpl, '', { list: [], map: {} });
  // 01 lễ, 02 (Thứ Bảy) bỏ sót, 03 Chủ nhật, 04 đã kiểm, 05 bỏ sót, 06 hôm nay chưa hết
  assert.deepEqual({ ...grid.counts }, { due: 3, done: 1, fail: 0, warn: 0 });
  const col = (day) => 2 + day;
  const first = grid.rows[0], firstC = grid.colors[0];
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((d) => first[col(d)]), ['', '–', '', '✓', '–', '']);
  assert.equal(firstC[col(1)].bg, '#D9D9D9');
  assert.equal(firstC[col(3)].bg, '#D9D9D9');
  assert.equal(firstC[col(6)], null);
  // Bỏ cờ nghỉ theo lịch (template.edit off_days false): Chủ nhật lại là bỏ sót; không tạo phiên bản mới
  const t0 = env.rows('Templates').find((t) => t.template_id === tid);
  const e = ok(owner.write('template.edit', { template_id: tid, off_days: false }, { expected_version: t0.record_version }));
  assert.equal(e.data.new_revision, false);
  g.dbReset_();
  const md2 = g.monthData_(mid, '2027-01');
  const grid2 = g.monthGrid_(md2, md2.templates.find((t) => t.template_id === tid), '', { list: [], map: {} });
  assert.deepEqual({ ...grid2.counts }, { due: 5, done: 1, fail: 0, warn: 0 });
});

test('máy chủ chưa chạy migrateSchema 1.3.0: bộ FORMS và cờ nghỉ theo lịch báo MIGRATE_REQUIRED (không mất cờ); mẫu thường vẫn sửa được; migrate xong dùng được', () => {
  const env = freshServer({ now: '2026-12-05T08:00:00+07:00' });
  const owner = ownerClient(env);
  ok(owner.pin(OWNER_PIN));
  const g = env.g;
  g.dbReset_();
  // Bỏ tên cột off_days (giống sheet tạo từ bản cũ) — hdr_ không còn thấy cột
  const sheet = g.book_('B').getSheetByName('Templates');
  const hdr = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  sheet.getRange(1, hdr.indexOf('off_days') + 1).setValue('');
  g.dbReset_();
  assert.equal(ok(owner.call('template.isoList', { set: 'FORMS' })).data.migrated, false);
  assert.equal(errCode(owner.write('template.isoSeed', { keys: ['KB-01'] })), 'MIGRATE_REQUIRED');
  const id = uuid();
  const base = { template_id: id, name_vi: 'Mẫu thử', frequency: 'DAY', items: [{ name_vi: 'Sạch', input_type: 'PASS_FAIL' }] };
  assert.equal(errCode(owner.write('template.edit', { ...base, off_days: true })), 'MIGRATE_REQUIRED');
  ok(owner.write('template.edit', base));
  g.migrateSchema();
  env.cache.remove('sys:state');
  g.dbReset_();
  assert.ok(g.formMigrated_());
  ok(owner.write('template.isoSeed', { keys: ['KB-01'] }));
  assert.equal(env.rows('Templates').find((t) => t.template_id === g.isoUuid_('KB-01')).off_days, true);
});
