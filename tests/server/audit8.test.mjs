// Rà soát phiên 8 (d1.53): đăng nhập, quyền, bảo mật. Gọi thẳng máy chủ mọi thao tác trong bảng quyền bằng từng cấp, bằng phiên PIN tạm và
// bằng người khu vực khác (không ghi được, không thấy dữ liệu khu vực kia); khóa / hạ cấp / đổi khu vực / cấp PIN mới có hiệu lực ngay;
// tên thao tác lạ của JavaScript; lời báo lỗi nội bộ không lộ link, mã tệp; nhật ký thao tác theo khu vực.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, addUser, userClient, makeClient, linkMe, uuid, OWNER_PIN, fakeJpegB64 } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const NOW = '2026-12-10T08:00:00+07:00';

/** Hai khu vực giống hệt nhau (A: TB-0007, B: TB-0031), mỗi bên đủ mọi loại hồ sơ; chữ đánh dấu riêng từng bên */
function world() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  const me = linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  owner.pin(OWNER_PIN);
  me.pm = (y) => ({ rev: 'pm-' + y, year: Number(y), today: '', plans: Number(y) !== 2026 ? [] : ['A', 'B'].map((s) => ({
    plan_id: 'p' + s, plan_code: 'KH-' + s, equipment_id: s === 'A' ? 'eq-7' : 'eq-31', equipment_code: s === 'A' ? 'TB-0007' : 'TB-0031', equipment_name_vi: '',
    equipment_name_zh: '', location_id: s === 'A' ? 'loc-a' : 'loc-b', title_vi: 'LICH_ME_' + s, title_zh: '', interval_type: 'MONTH', interval_value: 3, active: true,
    checklist: null, occurrences: [{ date: '2026-12-10', status: 'PLANNED' }] })) });
  const w = { env, owner, A: { area: 'loc-a', code: 'TB-0007' }, B: { area: 'loc-b', code: 'TB-0031' }, tid: uuid(), tid2: uuid() };
  const t = ok(owner.write('template.edit', { template_id: w.tid, name_vi: 'Hằng ngày', frequency: 'DAY', items: [
    { name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60 }, { name_vi: 'Thay dầu', input_type: 'PASS_FAIL', cycle: 'M' }] })).data;
  w.key = t.items[0].item_key;
  ok(owner.write('template.edit', { template_id: w.tid, plan_json: { v: 1, items: { [t.items[1].item_key]: ['2026-12-04'] } } }, { expected_version: t.record_version }));
  ok(owner.write('template.edit', { template_id: w.tid2, name_vi: 'Vệ sinh tuần', frequency: 'WEEK', items: [{ name_vi: 'Vệ sinh', input_type: 'PASS_FAIL' }] }));
  const reading = (meter, at, v, extra = {}) => { const id = uuid(); ok(owner.write('reading.create', { reading_id: id, meter_id: meter, measured_at: at, cumulative_value: v, ...extra })); return id; };
  for (const s of ['A', 'B']) {
    const x = w[s];
    x.mac = env.rows('Machines').find((m) => m.machine_code === x.code).machine_id;
    x.asg = uuid();
    ok(owner.write('assignment.edit', { assignment_id: x.asg, machine_id: x.mac, template_id: w.tid }));
    x.run = {};
    for (const d of ['2026-12-05', '2026-12-09', '2026-12-10']) {
      x.run[d] = uuid();
      ok(owner.write('check.submit', { run_id: x.run[d], assignment_id: x.asg, template_revision: 1, work_date: d, results: [{ item_key: w.key, value: 70, note: 'GHICHU_' + s }] }));
    }
    x.doc = uuid();
    ok(owner.write('doc.upload', { document_id: x.doc, entity_type: 'RUN', entity_id: x.run['2026-12-10'], kind: 'PHOTO_CHECK', item_key: w.key, mime_type: 'image/jpeg', content_b64: fakeJpegB64() }));
    ok(owner.write('missed.reason', { missed_id: uuid(), assignment_id: x.asg, work_date: '2026-12-08', reason_vi: 'LYDO_' + s }));
    x.m = uuid(); x.k = uuid();
    ok(owner.write('meter.edit', { meter_id: x.m, meter_code: 'DT-' + s, name_vi: 'DONGHO_' + s, utility_type: 'ELECTRICITY', area_id: x.area }));
    ok(owner.write('meter.edit', { meter_id: x.k, meter_code: 'DN-' + s, name_vi: 'NHANH_' + s, utility_type: 'ELECTRICITY', area_id: x.area, parent_meter_id: x.m }));
    reading(x.m, '2026-11-01T07:00:00+07:00', 0);
    x.rd = reading(x.m, '2026-12-01T07:00:00+07:00', 1000, { note_vi: 'GHICHU_' + s });
    reading(x.k, '2026-11-01T07:00:00+07:00', 0);
    reading(x.k, '2026-12-01T07:00:00+07:00', 500);
    x.photo = uuid();
    ok(owner.write('doc.upload', { document_id: x.photo, entity_type: 'READING', entity_id: x.rd, kind: 'PHOTO_METER', mime_type: 'image/jpeg', content_b64: fakeJpegB64() }));
    x.ev = uuid();
    ok(owner.write('meter.event.create', { event_id: x.ev, meter_id: x.m, event_type: 'RESET', event_at: '2026-12-09T09:00:00+07:00', closing_value: 1200, opening_value: 0, note_vi: 'GHICHU_' + s }));
    ok(owner.write('meter.balanceNote', { ym: '2026-11', meter_id: x.m, resolution_vi: 'THATTHOAT_' + s }));
    ok(owner.write('day.confirm', { work_date: '2026-12-05', area_ids: [x.area] }));
    ok(owner.write('month.lock', { ym: '2026-10', area_ids: [x.area] }));
    const st = ok(owner.call('dossier.start', { ym: '2026-12', area_id: x.area, drive: true })).data;
    for (let n = 0; n < st.total;) n = ok(owner.call('dossier.step', { job_id: st.job_id, next: n })).data.next;
    const fin = ok(owner.call('dossier.finish', { job_id: st.job_id })).data;
    x.file = fin.file_id; x.report = fin.report_code;
    x.job = ok(owner.call('dossier.start', { ym: '2026-12', area_id: x.area })).data.job_id;
  }
  w.target = addUser(env, 'KT-X', 2, '583901');
  return w;
}

const ver = (w, sheet, k, id) => ({ expected_version: w.env.rows(sheet).find((r) => r[k] === id).record_version });

/** Yêu cầu hợp lệ của mọi thao tác cần phiên, nhắm vào hồ sơ phía s: {action: [payload, extra?]} */
function requests(w, s) {
  const x = w[s];
  const abn = w.env.rows('Abnormals').find((a) => a.machine_id === x.mac && a.status === 'OPEN');
  const run = { run_id: uuid(), assignment_id: x.asg, template_revision: 1, work_date: '2026-12-07', results: [{ item_key: w.key, value: 50 }] };
  const xl = { file_name: 'a.xlsx', meters: [], readings: [{ row: 2, meter_code: 'DN-' + s, measured_at: '2026-12-10T07:00:00+07:00', cumulative_value: 900 }] };
  const user = [{ user_id: w.target, role_level: 2, area_ids: [], display_name: 'KT-X', reason: 'thử' }, ver(w, 'Users', 'user_id', w.target)];
  return {
    'account.view': [{}], 'session.listOwn': [{}], 'session.revokeOwn': [{ session_id: uuid() }], 'auth.logoutAll': [{}], 'auth.reauth': [{ pin: '111222' }],
    'pin.change': [{ current_pin: '111222', new_pin: '837465' }], 'auth.logout': [{}],
    'sync.bootstrap': [{}], 'sync.changes': [{ cursor: 0 }], 'sync.getOperationStatus': [{ operation_id: uuid() }],
    'sync.push': [{ op: { action: 'check.submit', payload: run, operation_id: uuid(), expected_version: 0 } }], 'sync.pushMany': [{ ops: [] }],
    'check.submit': [run], 'check.month': [{ machine_id: x.mac, ym: '2026-12' }],
    'doc.upload': [{ document_id: uuid(), entity_type: 'RUN', entity_id: x.run['2026-12-10'], kind: 'PHOTO_CHECK', mime_type: 'image/jpeg', content_b64: fakeJpegB64() }],
    'abnormal.resolve': [{ abnormal_id: abn.abnormal_id, resolution_vi: 'Xong' }, { expected_version: abn.record_version }],
    'missed.reason': [{ missed_id: uuid(), assignment_id: x.asg, work_date: '2026-12-06', reason_vi: 'Dừng' }],
    'day.confirm': [{ work_date: '2026-12-09', area_ids: [x.area] }], 'day.unconfirm': [{ work_date: '2026-12-05', area_ids: [x.area], reason: 'sai' }],
    'month.lock': [{ ym: '2026-11', area_ids: [x.area] }], 'month.unlock': [{ ym: '2026-10', area_ids: [x.area], reason: 'sửa' }],
    'template.edit': [{ template_id: w.tid2, name_vi: 'Vệ sinh tuần' }, ver(w, 'Templates', 'template_id', w.tid2)],
    'template.archive': [{ template_id: w.tid2, archived: false }, ver(w, 'Templates', 'template_id', w.tid2)],
    'template.formCodes': [{}], 'template.isoList': [{}], 'template.isoSeed': [{ keys: [] }], 'template.isoUpdate': [{ template_ids: [w.tid] }],
    'template.pmApply': [{ template_ids: [w.tid] }], 'template.purgeInfo': [{ template_ids: [w.tid] }], 'template.purge': [{ template_ids: [w.tid], reason: 'x' }],
    'template.formPdf': [{ template_id: w.tid }], 'pm.report': [{ year: '2026' }], 'pm.me': [{ year: '2026' }], 'pm.planPdf': [{ year: '2026', template_id: w.tid }], 'pm.machinePdf': [{ year: '2026', machine_id: x.mac }],
    'library.edit': [{ item_id: uuid(), name_vi: 'Áp suất', input_type: 'NUMBER', unit: 'bar', std_type: 'MAX', std_max: 8 }],
    'assignment.edit': [{ assignment_id: x.asg, active: false }, ver(w, 'Assignments', 'assignment_id', x.asg)],
    'assignment.add': [{ template_id: w.tid2, machine_ids: [x.mac] }], 'machine.sync': [{}], 'i18n.suggest': [{ text: 'máy', from: 'vi' }],
    'meter.edit': [{ meter_id: x.m, note: 'sửa' }, ver(w, 'Meters', 'meter_id', x.m)],
    'reading.create': [{ reading_id: uuid(), meter_id: x.k, measured_at: '2026-12-10T07:00:00+07:00', cumulative_value: 900 }],
    'reading.edit': [{ reading_id: x.rd, cumulative_value: 1001, reason: 'gõ nhầm' }, ver(w, 'MeterReadings', 'reading_id', x.rd)],
    'reading.bulk': [{ meter_id: x.m, reading_ids: [x.rd], op: 'SHIFT', days: 1, reason: 'lệch' }],
    'meter.view': [{ meter_id: x.m }], 'meter.summary': [{ ym: '2026-11' }],
    'meter.event.create': [{ event_id: uuid(), meter_id: x.k, event_type: 'RESET', event_at: '2026-12-09T09:00:00+07:00', closing_value: 1200, opening_value: 0 }],
    'meter.event.approve': [{ event_id: x.ev, decision: 'REJECT', reason: 'sai' }, ver(w, 'MeterEvents', 'event_id', x.ev)],
    'meter.importCheck': [xl], 'meter.import': [xl],
    'meter.report': [{ ym: '2026-11' }], 'meter.reportPdf': [{ ym: '2026-11' }], 'meter.reportYear': [{ year: '2026' }], 'meter.reportYearPdf': [{ year: '2026' }],
    'meter.balanceAlerts': [{}], 'meter.balanceNote': [{ ym: '2026-11', meter_id: x.m, resolution_vi: 'Đã xem' }, ver(w, 'BalanceNotes', 'meter_id', x.m)],
    'report.pdf': [{ machine_id: x.mac, ym: '2026-12' }], 'report.logo.get': [{}], 'report.logo.set': [{ remove: true }], 'settings.bg.set': [{ slot: 'login', remove: true }], 'settings.bg.video': [{}],
    'dossier.start': [{ ym: '2026-12', area_id: x.area }], 'dossier.step': [{ job_id: x.job, next: 0 }], 'dossier.finish': [{ job_id: x.job }],
    'dossier.cancel': [{ job_id: x.job }], 'dossier.list': [{}], 'dossier.get': [{ file_id: x.file }],
    'user.pickList': [{}], 'user.view': [{}], 'user.setRole': user, 'user.lock': user, 'user.unlock': user, 'user.resetPin': user, 'user.revokeSessions': user,
    'user.create': [{ user_id: uuid(), employee_code: 'NV-9' + s, display_name: 'Mới', role_level: 2, area_ids: [] }],
    'audit.own': [{}], 'audit.view': [{ limit: 500 }], 'backup.view': [{}], 'backup.run': [{}], 'archive.view': [{}], 'archive.start': [{ year: 2026 }], 'archive.step': [{}],
    'settings.edit': [{ changes: { runs_sync_days: 41 } }], 'system.status': [{}],
    'me.link.set': [{ exec_url: 'https://script.google.com/macros/s/x/exec', key: 'k'.repeat(30) }], 'sample.seed': [{}]
  };
}

const BIZ = ['Runs', 'Abnormals', 'Documents', 'MissedReasons', 'DayConfirms', 'MonthLocks', 'Assignments', 'Meters', 'MeterReadings', 'MeterEvents', 'MeterSegments', 'BalanceNotes',
  'Templates', 'TemplateItems', 'LibraryItems', 'Settings', 'Users'];
const snap = (env) => BIZ.map((n) => [n, JSON.stringify(env.rows(n))]);
const changedIn = (env, before) => before.filter(([n, j]) => JSON.stringify(env.rows(n)) !== j).map(([n]) => n);
const actionsOf = (env) => Object.values(env.g.ACTION_REGISTRY).map((d) => ({ code: d.code, level: d.level, net: d.net }));
const PUBLIC = ['auth.login', 'system.health', 'system.getPublicState', 'settings.bg.get', 'feed.isoEvidence'];
/** Chữ trong phản hồi, kể cả chữ trong PDF gửi kèm */
const textOf = (r) => JSON.stringify(r) + (r.data && r.data.content_b64 ? Buffer.from(r.data.content_b64, 'base64').toString('utf8') : '');

test('mọi thao tác × cấp: dưới cấp → FORBIDDEN, thao tác PIN mà chưa nhập lại PIN → REAUTH_REQUIRED, không phiên → AUTH_REQUIRED; không dòng nào đổi', () => {
  const w = world();
  const R = requests(w, 'B');
  const acts = actionsOf(w.env);
  assert.deepEqual(acts.filter((d) => !R[d.code] && !PUBLIC.includes(d.code)).map((d) => d.code), [], 'thao tác mới phải thêm vào requests()');
  const byLevel = [1, 2, 3, 4].map((l) => [l, userClient(w.env, 'CAP' + l, l, '58391' + l)]);
  const nobody = makeClient(w.env);
  const before = snap(w.env);
  const wrong = [];
  for (const d of acts.filter((x) => !PUBLIC.includes(x.code))) {
    const [p, extra = {}] = R[d.code];
    const r0 = nobody.write(d.code, p, extra);
    if (r0.code !== 'AUTH_REQUIRED') wrong.push(`${d.code} không phiên: ${r0.code}`);
    const min = d.level === 'O' ? 5 : d.level === 'S' ? 1 : Number(d.level);
    for (const [l, c] of byLevel) {
      const want = l < min ? 'FORBIDDEN' : d.net === 'pin' ? 'REAUTH_REQUIRED' : null;
      if (!want) continue;
      const r = c.write(d.code, p, extra);
      if (r.code !== want) wrong.push(`${d.code} cấp ${l}: ${r.code} (phải ${want})`);
    }
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual(changedIn(w.env, before), []);
});

test('phiên PIN tạm (chưa đổi PIN) chỉ đổi PIN và đăng xuất được; mọi thao tác khác → MUST_CHANGE_PIN', () => {
  const w = world();
  const made = ok(w.owner.write('user.create', { user_id: uuid(), employee_code: 'MOI-1', display_name: 'Mới', role_level: 4, area_ids: [] })).data;
  const c = makeClient(w.env);
  assert.equal(c.login('MOI-1', made.temp_pin).code, 'MUST_CHANGE_PIN');
  const before = snap(w.env);
  const R = requests(w, 'A');
  const wrong = [];
  for (const d of actionsOf(w.env)) {
    if (PUBLIC.includes(d.code) || ['pin.change', 'auth.logout'].includes(d.code)) continue;
    const r = c.write(d.code, R[d.code][0], R[d.code][1] || {});
    if (r.code !== 'MUST_CHANGE_PIN') wrong.push(d.code + ': ' + r.code);
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual(changedIn(w.env, before), []);
});

test('mọi thao tác × người khu vực A nhắm vào khu vực B: hồ sơ khu vực B không đổi, phản hồi không có dữ liệu khu vực B', () => {
  const w = world();
  const c4 = userClient(w.env, 'QT-ALL', 4, '583930');
  const mine = [[1, '583921'], [2, '583922'], [3, '583923'], [4, '583924']].map(([l, pin]) => { const c = userClient(w.env, 'A' + l, l, pin, 'loc-a'); ok(c.pin(pin)); return [l, c]; });
  ok(c4.pin('583930'));
  const B = w.B;
  const marks = ['TB-0031', 'Chiller', 'GHICHU_B', 'LYDO_B', 'DONGHO_B', 'NHANH_B', 'DT-B', 'THATTHOAT_B', 'LICH_ME_B', B.file, B.report];
  const seen = (r) => marks.filter((m) => textOf(r).includes(m));
  // Đối chứng: người mọi khu vực thấy dữ liệu khu vực B ở các cửa đọc này → cách dò là đúng
  const R0 = requests(w, 'B');
  const blind = ['sync.bootstrap', 'sync.changes', 'check.month', 'report.pdf', 'template.formPdf', 'pm.report', 'pm.me', 'pm.planPdf', 'pm.machinePdf', 'meter.view', 'meter.summary', 'meter.report', 'meter.reportPdf',
    'meter.reportYear', 'meter.reportYearPdf', 'meter.balanceAlerts', 'dossier.list', 'audit.view'].filter((a) => !seen(c4.call(a, R0[a][0])).length);
  assert.deepEqual(blind, []);
  const ofB = () => JSON.stringify(BIZ.map((n) => w.env.rows(n).filter((r) => [r.machine_id, r.area_id, r.meter_id].some((v) => v && [B.mac, B.area, B.m, B.k].includes(v)) || r.document_id === B.doc)));
  const before = ofB();
  const wrong = [];
  const skip = [...PUBLIC, 'auth.logout', 'auth.logoutAll', 'pin.change', 'machine.sync', 'backup.run', 'me.link.set'];
  for (const d of actionsOf(w.env)) {
    if (skip.includes(d.code)) continue;
    for (const [l, c] of mine) {
      const [p, extra = {}] = requests(w, 'B')[d.code];
      const r = c.write(d.code, p, extra);
      if (r.code === 'INTERNAL_ERROR') wrong.push(`${d.code} cấp ${l}: lỗi nội bộ ${JSON.stringify(r.data)}`);
      const leak = seen(r);
      if (leak.length) wrong.push(`${d.code} cấp ${l} thấy ${leak.join(', ')}`);
      if (ofB() !== before) { wrong.push(`${d.code} cấp ${l} sửa được hồ sơ khu vực B`); break; }
    }
  }
  assert.deepEqual(wrong, []);
  // Đối chứng: cũng các yêu cầu đó, người không giới hạn khu vực ghi được → bị chặn ở trên đúng là vì khu vực
  ['check.submit', 'doc.upload', 'abnormal.resolve', 'missed.reason', 'day.confirm', 'day.unconfirm', 'reading.create', 'reading.edit', 'meter.event.create', 'meter.event.approve',
    'reading.bulk', 'meter.edit', 'meter.balanceNote', 'assignment.edit', 'month.lock', 'month.unlock', 'dossier.start', 'dossier.step', 'dossier.finish', 'dossier.get'].forEach((a) => {
    const [p, extra = {}] = requests(w, 'B')[a];
    const r = w.owner.write(a, p, extra);
    assert.equal(r.ok, true, a + ' ' + JSON.stringify(r).slice(0, 300));
  });
});

test('nhật ký thao tác: Trưởng bộ phận có khu vực chỉ thấy việc khu vực mình + việc mình làm; thao tác lưu trữ chỉ Quản trị thấy', () => {
  const w = world();
  w.env.g.dbReset_();
  w.env.g.withWriteLock_(() => w.env.g.writeAudit_({ user_id: w.target, action: 'archive.start', entity_type: 'ARCHIVE', entity_id: '2025', before_json: null, after_json: { x: 1 } }));
  const a3 = userClient(w.env, 'A3', 3, '583923', 'loc-a');
  const all3 = userClient(w.env, 'C3', 3, '583933');
  const items = (c, p = {}) => ok(c.call('audit.view', { limit: 500, ...p })).data.items;
  const mineA = items(a3), full = items(all3), adm = items(w.owner);
  const has = (list, s) => list.some((i) => JSON.stringify(i).includes(s));
  ['LYDO_A', 'DONGHO_A', w.A.mac, w.A.report].forEach((s) => assert.ok(has(mineA, s), 'khu vực mình phải còn: ' + s));
  ['LYDO_B', 'DONGHO_B', w.B.mac, w.B.report, w.B.m].forEach((s) => assert.equal(has(mineA, s), false, 'khu vực khác: ' + s));
  ['LYDO_B', 'DONGHO_B', w.B.mac].forEach((s) => assert.ok(has(full, s), 'người không gán khu vực thấy hết: ' + s));
  // Cùng số việc mỗi loại cho hai khu vực: người khu vực A thấy đúng một nửa số việc gắn khu vực, đủ việc dùng chung (mẫu)
  const count = (list, a) => list.filter((i) => i.action === a).length;
  ['check.submit', 'missed.reason', 'assignment.edit', 'meter.edit', 'reading.create', 'meter.event.create', 'meter.balanceNote', 'doc.upload', 'day.confirm', 'month.lock', 'dossier.print']
    .forEach((a) => { assert.ok(count(full, a) >= 2, a); assert.equal(count(mineA, a) * 2, count(full, a), a); });
  assert.equal(count(mineA, 'template.edit'), count(full, 'template.edit'));
  // Lọc theo hồ sơ khu vực khác → rỗng
  assert.equal(items(a3, { entity_id: w.B.m }).length, 0);
  assert.equal(count(full, 'archive.start'), 0);
  assert.equal(count(adm, 'archive.start'), 1);
});

test('khóa, hạ cấp, đổi khu vực, cấp PIN mới, thu hồi phiên: có hiệu lực ngay ở lượt gọi kế tiếp, kể cả hàng chờ offline và mã nhập lại PIN đã có', () => {
  const w = world();
  const users = () => w.env.rows('Users');
  const act = (code, action, p = {}) => { const u = users().find((x) => x.employee_code === code); return ok(w.owner.write(action, { user_id: u.user_id, reason: 'thử', ...p }, { expected_version: u.record_version })); };
  const fresh = (code, l, area = '') => { const c = userClient(w.env, code, l, '583977', area); ok(c.pin('583977')); ok(c.call('sync.changes', { cursor: 0 })); return c; };
  const gone = (c, what) => {
    const n = w.env.rows('Runs').length;
    const run = { run_id: uuid(), assignment_id: w.A.asg, template_revision: 1, work_date: '2026-12-07', results: [{ item_key: w.key, value: 50 }] };
    assert.equal(c.call('sync.changes', { cursor: 0 }).code, 'AUTH_REQUIRED', what);
    assert.equal(c.write('check.submit', run).code, 'AUTH_REQUIRED', what);
    assert.notEqual(c.call('sync.pushMany', { ops: [{ action: 'check.submit', payload: run, operation_id: uuid(), expected_version: 0 }] }).ok, true, what);
    assert.equal(c.write('month.lock', { ym: '2026-11', area_ids: ['loc-a'] }).code, 'AUTH_REQUIRED', what);
    assert.equal(w.env.rows('Runs').length, n, what);
  };
  const lock = fresh('K1', 3); act('K1', 'user.lock'); gone(lock, 'khóa');
  assert.equal(makeClient(w.env).login('K1', '583977').ok, false);
  const down = fresh('K2', 3); act('K2', 'user.setRole', { display_name: 'K2', role_level: 1, area_ids: [] }); gone(down, 'hạ cấp');
  const c1 = makeClient(w.env); ok(c1.login('K2', '583977'));
  assert.equal(c1.write('missed.reason', { missed_id: uuid(), assignment_id: w.A.asg, work_date: '2026-12-06', reason_vi: 'x' }).code, 'FORBIDDEN');
  const area = fresh('K3', 3); act('K3', 'user.setRole', { display_name: 'K3', role_level: 3, area_ids: ['loc-b'] }); gone(area, 'đổi khu vực');
  const c3 = makeClient(w.env); ok(c3.login('K3', '583977'));
  assert.equal(c3.call('check.month', { machine_id: w.A.mac, ym: '2026-12' }).code, 'FORBIDDEN');
  const pin = fresh('K4', 2); act('K4', 'user.resetPin'); gone(pin, 'cấp PIN mới');
  assert.equal(makeClient(w.env).login('K4', '583977').ok, false, 'PIN cũ hết dùng');
  const rev = fresh('K5', 2); act('K5', 'user.revokeSessions'); gone(rev, 'thu hồi phiên');
});

test('tên thao tác trùng thuộc tính có sẵn của JavaScript (constructor, toString, __proto__…) → FORBIDDEN, kể cả khi bảo trì và trong hàng chờ', () => {
  const env = freshServer();
  const c = makeClient(env);
  const NAMES = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__', 'isPrototypeOf', '__defineGetter__'];
  NAMES.forEach((a) => assert.equal(c.call(a).code, 'FORBIDDEN', a));
  const o = ownerClient(env);
  NAMES.forEach((a) => assert.equal(o.write(a).code, 'FORBIDDEN', a));
  NAMES.forEach((a) => {
    const r = o.call('sync.push', { op: { action: a, payload: {}, operation_id: uuid(), expected_version: 0 } });
    assert.equal(r.ok, false, a);
    assert.notEqual(r.code, 'INTERNAL_ERROR', a);
  });
  env.props.setProperty('MAINTENANCE_MODE', 'true');
  env.g.cache_().remove('sys:state');
  NAMES.forEach((a) => assert.equal(c.call(a).ok, false, a));
});

test('mã khu vực, ô ảnh nền, loại ảnh trùng thuộc tính JavaScript → báo sai, không ghi', () => {
  const env = freshServer();
  const o = ownerClient(env);
  o.pin(OWNER_PIN);
  const r = o.write('user.create', { user_id: uuid(), employee_code: 'NV-7', display_name: 'A', role_level: 2, area_ids: ['constructor'] });
  assert.equal(errCode(r), 'NOT_FOUND');
  assert.equal(env.rows('Users').length, 1);
  assert.equal(errCode(o.call('settings.bg.get', { slot: 'constructor' })), 'INVALID_VALUE');
  assert.equal(errCode(o.write('settings.bg.set', { slot: 'toString', remove: true })), 'INVALID_VALUE');
  const d = o.write('doc.upload', { document_id: uuid(), entity_type: 'constructor', entity_id: uuid(), kind: undefined, mime_type: 'toString', content_b64: fakeJpegB64() });
  assert.deepEqual([d.code, d.errors.map((e) => e.field)], ['VALIDATION_ERROR', ['entity_type', 'kind', 'mime_type']]);
});

test('xác nhận ngày, chốt tháng gửi thẳng khu vực không có thật → NOT_FOUND, không ghi; khu vực đã ngừng dùng vẫn xác nhận được', () => {
  const w = world();
  const n = (sheet) => w.env.rows(sheet).length;
  const before = [n('DayConfirms'), n('MonthLocks')];
  for (const area of ['khong-co', 'constructor']) {
    assert.equal(errCode(w.owner.write('day.confirm', { work_date: '2026-12-09', area_ids: ['loc-a', area] })), 'NOT_FOUND', area);
    assert.equal(errCode(w.owner.write('month.lock', { ym: '2026-11', area_ids: ['loc-a', area] })), 'NOT_FOUND', area);
  }
  assert.deepEqual([n('DayConfirms'), n('MonthLocks')], before);
  w.env.g.dbReset_();
  w.env.g.withWriteLock_(() => w.env.g.writeCells_('Areas', w.env.g.findRowNums_('Areas', 'area_id', 'loc-b')[0], { active: false }));
  ok(w.owner.write('day.confirm', { work_date: '2026-12-09', area_ids: ['loc-b'] }));
  ok(w.owner.write('day.confirm', { work_date: '2026-12-10', area_ids: ['*'] }));
});

test('lỗi nội bộ: lời chi tiết không có link, mã bảng tính / tệp (Google hay chèn vào lời lỗi), vẫn đọc được lỗi gì', () => {
  const env = freshServer();
  const c = makeClient(env);
  const id = env.props.getProperty('BUSINESS_SPREADSHEET_ID');
  const fake = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdEFGH';
  const link = 'https://script.google.com/macros/s/TESTONLY_abcdefghijklmnopqrstuvwxyz0123/exec?key=bimat';
  for (const msg of [`Document ${fake} is missing (perhaps it was deleted, or you don't have read access?)`, `Request failed for ${link} returned code 500`, `Không mở được bảng ${id}`]) {
    const old = env.g.HANDLERS_['system.getPublicState'];
    env.g.HANDLERS_['system.getPublicState'] = () => { throw new Error(msg); };
    const orig = console.error; console.error = () => {};
    let r;
    try { r = c.call('system.getPublicState'); } finally { console.error = orig; env.g.HANDLERS_['system.getPublicState'] = old; }
    assert.equal(r.code, 'INTERNAL_ERROR');
    assert.ok(r.data.error_id);
    [fake, 'script.google.com', 'bimat', 'TESTONLY'].concat(id && id.length > 20 ? [id] : []).forEach((s) => assert.equal(r.data.detail.includes(s), false, r.data.detail));
    assert.match(r.data.detail, /is missing|returned code 500|Không mở được bảng/);
  }
});

test('PIN và phiên: sai 5 lần khóa 15 phút (đúng PIN cũng chờ), cửa sổ đếm, PIN tạm hết hạn, mã nhập lại PIN hết hạn và chỉ dùng cho đúng phiên, token sửa hỏng, phiên hết hạn', () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  owner.pin(OWNER_PIN);
  const pass = (min) => { env.clock.offset += min * 60000; };
  addUser(env, 'KT-1', 3, '583920');
  const c = makeClient(env);
  const bad = () => c.login('KT-1', '111333').code;
  // 4 lần sai, đúng ở lần 5 → vào được và đếm lại từ đầu
  for (let i = 0; i < 4; i++) assert.equal(bad(), 'AUTH_FAILED');
  ok(c.login('KT-1', '583920'));
  for (let i = 0; i < 4; i++) assert.equal(bad(), 'AUTH_FAILED');
  assert.equal(bad(), 'PIN_LOCKED');
  assert.equal(c.login('KT-1', '583920').code, 'PIN_LOCKED');
  pass(14);
  assert.equal(c.login('KT-1', '583920').code, 'PIN_LOCKED');
  pass(2);
  ok(c.login('KT-1', '583920'));
  // Nhập lại PIN sai cũng tính chung bộ đếm
  for (let i = 0; i < 4; i++) assert.equal(c.pin('111333').code, 'AUTH_FAILED');
  assert.equal(c.pin('111333').code, 'PIN_LOCKED');
  assert.equal(c.pin('583920').code, 'PIN_LOCKED');
  pass(16);
  // Quá cửa sổ 15 phút thì đếm lại
  for (let i = 0; i < 4; i++) assert.equal(bad(), 'AUTH_FAILED');
  pass(16);
  assert.equal(bad(), 'AUTH_FAILED');
  // Mã nhập lại PIN: chỉ cho đúng phiên, hết hạn sau 5 phút
  ok(c.pin('583920'));
  const c2 = makeClient(env); ok(c2.login('KT-1', '583920'));
  const lock = { ym: '2026-11', area_ids: ['*'] };
  c2.reauth = c.reauth;
  assert.equal(c2.write('month.lock', lock).code, 'REAUTH_REQUIRED');
  pass(6);
  assert.equal(c.write('month.lock', lock).code, 'REAUTH_REQUIRED');
  ok(c.pin('583920'));
  ok(c.write('month.lock', lock));
  // Token bị sửa: đổi hạn, đổi chữ ký, dùng mã phiên người khác
  const good = c.token, parts = good.split('.');
  [[parts[0], parts[1], String(Number(parts[2]) + 999999), parts[3]], [parts[0], parts[1], parts[2], parts[3].slice(0, -2) + 'AA'], [parts[0], owner.token.split('.')[1], parts[2], parts[3]]]
    .forEach((p) => { c.token = p.join('.'); assert.equal(c.call('account.view').code, 'AUTH_REQUIRED'); });
  c.token = good;
  ok(c.call('account.view'));
  // PIN tạm hết hạn 72 giờ; phiên hết hạn 30 ngày
  ok(owner.pin(OWNER_PIN));
  const made = ok(owner.write('user.create', { user_id: uuid(), employee_code: 'MOI-2', display_name: 'Mới', role_level: 2, area_ids: [] })).data;
  pass(73 * 60);
  assert.equal(makeClient(env).login('MOI-2', made.temp_pin).code, 'TEMP_PIN_EXPIRED');
  ok(c.call('account.view'));
  pass(28 * 1440);
  assert.equal(c.call('account.view').code, 'SESSION_EXPIRED');
});

test('thử PIN dồn dập nhiều mã nhân viên: đủ 30 lần sai trong 10 phút thì tạm dừng đăng nhập 10 phút, người đang có phiên vẫn dùng được', () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  addUser(env, 'KT-1', 2, '583920');
  const c = makeClient(env);
  for (let i = 0; i < 30; i++) assert.equal(c.login('LA-' + i, '111333').code, 'AUTH_FAILED');
  assert.equal(c.login('KT-1', '583920').code, 'LOGIN_PAUSED');
  ok(owner.call('account.view'));
  env.clock.offset += 11 * 60000;
  ok(c.login('KT-1', '583920'));
});
