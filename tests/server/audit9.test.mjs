// Rà soát phiên 9 (d1.54): vận hành — sao lưu, khôi phục, phiên bản app tối thiểu, thao tác đứt mà máy gửi không quay lại, lịch M&E qua năm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, makeClient, userClient, linkMe, deptSetup, uuid, APP_VERSION, OWNER_PIN, OWNER_CODE } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); env.g.dbReset_(); };
const triggers = (env) => env.g.ScriptApp.getProjectTriggers();
const oneShots = (env) => triggers(env).filter((t) => t.spec.fn === 'backupData' && t.spec.after);
const breakOnce = (env, fn, when = () => true) => {
  const real = env.g[fn];
  let done = false;
  env.g[fn] = (...a) => { if (!done && when(...a)) { done = true; env.g[fn] = real; throw new Error('Service Spreadsheets failed'); } return real(...a); };
};
const NOW = '2026-12-22T08:00:00+07:00';

function admin(now = NOW) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  ok(owner.pin(OWNER_PIN));
  return { env, owner };
}

/* ---------------- Sao lưu ---------------- */

test('B1 bấm Sao lưu ngay rồi đổi thứ/giờ sao lưu: bản đang chờ vẫn chạy, không kẹt "đang chờ" tới tuần sau', () => {
  const { env, owner } = admin();
  assert.equal(ok(owner.write('backup.run')).data.already, false);
  assert.equal(oneShots(env).length, 1);
  ok(owner.write('settings.edit', { changes: { backup_weekday: 'MONDAY', backup_hour: 3 } }));
  assert.equal(oneShots(env).length, 1, 'lần Sao lưu ngay vẫn còn');
  assert.deepEqual(triggers(env).map((t) => t.spec.fn).sort(), ['backupData', 'backupData', 'runBackgroundJobs', 'syncMachinesHourly']);
  env.g.backupData();
  const v = ok(owner.call('backup.view')).data;
  assert.equal(v.queued, false);
  assert.equal(v.last_backup_status, 'VERIFIED');
  assert.equal(triggers(env).filter((t) => t.spec.weekDay === 'MONDAY').length, 1, 'trigger hằng tuần theo ngày mới');
});

test('B2 trigger chạy một lần bị mất (chạy lại installTriggers, xóa tay): bấm Sao lưu ngay lập lịch lại được', () => {
  const { env, owner } = admin();
  ok(owner.write('backup.run'));
  oneShots(env).forEach((t) => env.g.ScriptApp.deleteTrigger(t));
  assert.equal(ok(owner.call('backup.view')).data.queued, false, 'không báo đang chờ khi không còn gì chờ');
  assert.equal(ok(owner.write('backup.run')).data.already, false);
  assert.equal(oneShots(env).length, 1);
});

test('B3 có người ghi trong lúc chép: báo Không nhất quán, tự chạy lại sau 15 phút và đạt; bản sao không kiểm chứng không tính là sao lưu', () => {
  const s = deptSetup(NOW);
  const t = s.tpl('DAY', ['TB-0007', 'TB-0008']);
  let n = 0;
  s.env.drive._afterCopy = () => { if (n++ === 0) { const kt = makeClient(s.env); ok(kt.login(OWNER_CODE, OWNER_PIN)); ok(s.check(t, 'TB-0007', '2026-12-22', 50, {}, 0, kt)); } };
  const m = s.env.g.backupData();
  assert.equal(m.status, 'INCONSISTENT');
  assert.equal(oneShots(s.env).length, 1, 'hẹn chạy lại');
  assert.equal(oneShots(s.env)[0].spec.after, 15 * 60000);
  assert.equal(ok(s.owner.call('system.status')).data.checks.find((c) => c.key === 'last_backup').status, 'WARN');
  setNow(s.env, '2026-12-22T08:16:00+07:00');
  const m2 = s.env.g.backupData();
  assert.equal(m2.status, 'VERIFIED');
  assert.equal(m2.retry, true);
  assert.equal(oneShots(s.env).length, 0);
  assert.equal(m2.copied_counts.Runs, 1);
});

/* ---------------- Khôi phục ---------------- */

/** Có dữ liệu → sao lưu → làm tiếp vài việc (phiếu mới, sửa phiếu cũ, người mới, đổi PIN) */
function drill() {
  const s = deptSetup(NOW);
  const t = s.tpl('DAY', ['TB-0007', 'TB-0008']);
  ok(s.check(t, 'TB-0007', '2026-12-21', 50));
  const kt = userClient(s.env, 'KT1', 2, '583920');
  const m = s.env.g.backupData();
  assert.equal(m.status, 'VERIFIED');
  setNow(s.env, '2026-12-22T09:00:00+07:00');
  ok(s.check(t, 'TB-0007', '2026-12-22', 70));
  ok(s.check(t, 'TB-0008', '2026-12-22', 55));
  const late = userClient(s.env, 'KT9', 2, '583929');
  const r = kt.call('pin.change', { current_pin: '583920', new_pin: '472915' });
  ok(r); kt.token = r.data.token;
  ok(kt.call('sync.changes', { cursor: 0 }));
  const old = { biz: s.env.props.getProperty('BUSINESS_SPREADSHEET_ID'), sec: s.env.props.getProperty('SECURITY_SPREADSHEET_ID'), epoch: s.env.props.getProperty('DATASET_EPOCH') };
  return { s, t, kt, late, m, old, env: s.env };
}
const rowsOf = (env, id, name) => env.ssApp.openById(id).getSheetByName(name).getLastRow() - 1;

test('K1 khôi phục: dữ liệu về đúng lúc sao lưu, mọi phiên cũ phải đăng nhập lại (không kẹt), ghi tiếp được, tệp cũ và bản sao lưu còn nguyên', () => {
  const { s, t, kt, late, m, old, env } = drill();
  // Chưa chọn bản: chỉ in danh sách
  assert.equal(env.g.adminRestoreBackup(), null);
  assert.ok(env.logs.some((l) => l.includes(m.folder)), 'in tên bản để chọn');
  assert.equal(env.props.getProperty('BUSINESS_SPREADSHEET_ID'), old.biz);
  const heldEpoch = old.epoch, ktTok = kt.token, ownTok = s.owner.token, lateTok = late.token;
  env.props.setProperty('RESTORE_REF', m.folder);
  env.g.adminRestoreBackup();
  env.g.dbReset_();
  // Đúng dữ liệu lúc sao lưu
  assert.deepEqual(env.rows('Runs').map((r) => r.work_date), ['2026-12-21']);
  assert.equal(env.rows('Abnormals').length, 0);
  assert.equal(env.rows('Users').some((u) => u.employee_code === 'KT9'), false);
  assert.equal(env.props.getProperty('MAINTENANCE_MODE'), 'false');
  assert.equal(env.props.getProperty('RESTORE_REF'), null, 'chỉ dùng một lần');
  assert.notEqual(env.props.getProperty('DATASET_EPOCH'), old.epoch);
  const st = env.g.readState_().map;
  assert.equal(st.restored_from_ref, m.folder);
  assert.ok(st.last_restore_at && st.restored_backup_at);
  // Mọi máy đang đăng nhập (kể cả người tạo sau lần sao lưu): báo dữ liệu đặt lại
  for (const [tok, w] of [[ktTok, 'KT1'], [ownTok, 'owner'], [lateTok, 'KT9']]) {
    assert.equal(kt.call('sync.changes', { cursor: 0 }, { token: tok, dataset_epoch: heldEpoch }).code, 'DATASET_RESET', w);
  }
  // Đăng nhập lại ngay bằng PIN lúc sao lưu, không bị báo phiên cũ
  const k2 = makeClient(env);
  assert.equal(k2.login('KT1', '472915').ok, false, 'PIN đổi sau lần sao lưu không còn dùng');
  ok(k2.login('KT1', '583920'));
  assert.equal(ok(k2.call('sync.bootstrap', {})).data.server_version, env.g.SERVER_VERSION);
  s.at('2026-12-22T09:30:00+07:00');
  ok(s.check(t, 'TB-0008', '2026-12-22', 51));
  assert.equal(env.rows('Runs').length, 2);
  // Tệp trước khi khôi phục + bản sao lưu: không đổi, không vào thùng rác
  assert.equal(rowsOf(env, old.biz, 'Runs'), 3);
  assert.match(env.drive._files.get(old.biz).name, /^CS_NghiepVu.*\(thay 2026-12-22_\d{4}\)$/);
  assert.equal(rowsOf(env, m.files.business, 'Runs'), 1);
  for (const id of [old.biz, old.sec, m.files.business, m.files.security]) assert.equal(env.drive._files.get(id).trashed, false);
  assert.equal(triggers(env).length, 3);
  assert.ok(env.rows('AuditLogs').some((a) => a.action === 'system.restore'));
  // Sao lưu bản vừa khôi phục: đạt; khôi phục lại được lần nữa về chính bản đó
  const again = env.g.backupData();
  assert.equal(again.status, 'VERIFIED');
  assert.equal(again.dataset_epoch, env.props.getProperty('DATASET_EPOCH'));
  assert.equal(ok(s.owner.call('system.status')).data.checks.find((c) => c.key === 'last_backup').status, 'OK');
});

test('K2 khôi phục khi bảng tính đang dùng đã mất; tên sai, bản lỗi, bản chép thiếu dòng: dừng, app chạy tiếp với dữ liệu cũ', () => {
  const { s, m, old, env } = drill();
  const go = (ref) => { env.props.setProperty('RESTORE_REF', ref); env.g.adminRestoreBackup(); };
  assert.throws(() => go('2026-01-01_0000'), /Không có bản sao lưu/);
  let n = 0;
  env.drive._afterCopy = (src, id) => { if (n++ === 0) { const sh = env.ssApp.openById(id).getSheetByName('Runs'); sh.deleteRow(2); } };
  assert.throws(() => go(m.folder), /lệch số dòng.*Runs/);
  env.drive._afterCopy = null;
  assert.equal(env.props.getProperty('BUSINESS_SPREADSHEET_ID'), old.biz);
  assert.equal(env.props.getProperty('DATASET_EPOCH'), old.epoch);
  assert.equal(env.props.getProperty('MAINTENANCE_MODE'), 'false');
  ok(s.owner.call('sync.changes', { cursor: 0 }));
  // Bảng tính nghiệp vụ bị xóa hẳn khỏi Drive
  env.ssApp._books.delete(old.biz); env.drive._files.delete(old.biz);
  go(m.folder);
  assert.equal(env.rows('Runs').length, 1);
  s.at('2026-12-22T10:00:00+07:00');
  ok(s.owner.call('sync.changes', { cursor: 0 }));
});

test('K3 trong lúc khôi phục không ai ghi được vào bảng cũ; đang bật bảo trì sẵn thì khôi phục xong vẫn bảo trì', () => {
  const { s, t, m, env } = drill();
  const codes = [];
  env.drive._afterCopy = () => { codes.push(s.check(t, 'TB-0008', '2026-12-20', 50).code); };
  env.g.adminMaintenanceOn();
  env.props.setProperty('RESTORE_REF', m.folder);
  env.g.adminRestoreBackup();
  assert.deepEqual(codes, ['SYSTEM_MAINTENANCE', 'SYSTEM_MAINTENANCE']);
  assert.equal(env.props.getProperty('MAINTENANCE_MODE'), 'true');
  env.g.adminMaintenanceOff();
  s.at('2026-12-22T10:00:00+07:00');
  ok(s.check(t, 'TB-0008', '2026-12-20', 50));
});

test('K4 dọn bản sao lưu cũ: không bao giờ bỏ vào thùng rác tệp mà máy chủ đang dùng làm dữ liệu', () => {
  const { env, owner } = admin();
  ok(owner.write('settings.edit', { changes: { backup_keep_count: 2 } }));
  const first = env.g.backupData();
  // Ai đó khôi phục bằng tay: trỏ thẳng ID vào tệp trong thư mục sao lưu
  env.props.setProperty('BUSINESS_SPREADSHEET_ID', first.files.business);
  env.props.setProperty('SECURITY_SPREADSHEET_ID', first.files.security);
  for (let d = 23; d < 28; d++) { setNow(env, `2026-12-${d}T02:00:00+07:00`); assert.equal(env.g.backupData().status, 'VERIFIED'); }
  assert.equal(env.drive._files.get(first.files.business).trashed, false);
  assert.equal(env.g.listBackups_().length, 3, 'bản đang dùng + 2 bản mới nhất');
});

/* ---------------- Phiên bản app tối thiểu ---------------- */

test('V1 Phiên bản app tối thiểu: nhận đủ số bản (1.0.0-d1.54), chặn đúng máy đang chạy bản cũ hơn', () => {
  const { env, owner } = admin();
  const cur = env.g.SERVER_VERSION;
  const as = (v) => ({ app_version: v });
  ok(owner.write('settings.edit', { changes: { min_client_version: '1.0.0-d1.40' } }, as(cur)));
  assert.equal(owner.call('sync.changes', { cursor: 0 }, as('1.0.0-d1.8')).code, 'CLIENT_UPDATE_REQUIRED');
  assert.equal(owner.call('sync.changes', { cursor: 0 }, as('1.0.0-d1.39')).code, 'CLIENT_UPDATE_REQUIRED');
  ok(owner.call('sync.changes', { cursor: 0 }, as('1.0.0-d1.40')));
  ok(owner.call('sync.changes', { cursor: 0 }, as(cur)));
  // Mặc định 1.0.0: không chặn bản nào đang dùng
  ok(owner.write('settings.edit', { changes: { min_client_version: '1.0.0' } }, as(cur)));
  ok(owner.call('sync.changes', { cursor: 0 }, as('1.0.0-d1.8')));
  assert.equal(APP_VERSION, '1.0.0-d1.8');
});

test('V2 Phiên bản app tối thiểu cao hơn bản đang chạy: không lưu (nếu lưu thì mọi máy, kể cả Quản trị, không vào được để sửa lại)', () => {
  const { env, owner } = admin();
  const as = { app_version: env.g.SERVER_VERSION };
  for (const v of ['2.0.0', '1.0.1', '1.0.0-d9.9', 'abc', '1.0', '1.0.0-']) {
    const r = owner.write('settings.edit', { changes: { min_client_version: v } }, as);
    assert.equal(errCode(r), 'INVALID_VALUE', v + ' → ' + JSON.stringify(r).slice(0, 200));
  }
  ok(owner.write('settings.edit', { changes: { min_client_version: env.g.SERVER_VERSION } }, as));
  ok(owner.call('sync.changes', { cursor: 0 }, as));
});

/* ---------------- Thao tác đứt mà máy gửi không quay lại ---------------- */

test('P1 phiếu đứt sau khi ghi dòng, điện thoại gửi không mở lại: trigger ghi nốt, máy khác nhận được phiếu và bất thường', () => {
  const s = deptSetup(NOW);
  const t = s.tpl('DAY', ['TB-0007', 'TB-0008']);
  const kt = userClient(s.env, 'KT1', 2, '583920'), other = userClient(s.env, 'KT2', 2, '583921');
  breakOnce(s.env, 'stateWrite_', (st, su) => !!su['table_rev.Runs']);
  assert.equal(s.check(t, 'TB-0007', '2026-12-22', 70, {}, 0, kt).code, 'INTERNAL_ERROR');
  // Người khác ghi mẫu (bảng khác) → mốc chung vượt qua mốc của phiếu dở, các máy đồng bộ xong
  s.tpl('WEEK', ['TB-0008']);
  const cur = ok(other.call('sync.changes', { cursor: 0 })).data.next_cursor;
  // Chưa quá 1 giờ: để điện thoại tự gửi lại
  setNow(s.env, '2026-12-22T08:20:00+07:00');
  s.env.g.runBackgroundJobs();
  assert.equal(s.env.rows('Operations').filter((o) => o.state === 'PREPARED').length, 1);
  setNow(s.env, '2026-12-22T11:00:00+07:00');
  s.env.g.runBackgroundJobs();
  assert.equal(s.env.rows('Operations').filter((o) => o.state === 'PREPARED').length, 0);
  const ch = ok(other.call('sync.changes', { cursor: cur })).data.changes;
  assert.ok(ch.some((x) => x.entity_type === 'RUN'), 'máy khác nhận phiếu');
  assert.ok(ch.some((x) => x.entity_type === 'ABNORMAL'), 'máy khác nhận bất thường');
  assert.equal(s.env.rows('Runs').length, 1);
  assert.equal(s.env.rows('Abnormals').length, 1);
});

test('P2 trigger ghi nốt rồi điện thoại mới gửi lại: báo đã lưu, không trùng; thao tác chưa ghi dòng nào thì gửi lại vẫn lưu được', () => {
  const s = deptSetup(NOW);
  const t = s.tpl('DAY', ['TB-0007', 'TB-0008']);
  const body = (code) => ({ run_id: uuid(), assignment_id: t.asg[code], template_revision: 1, work_date: '2026-12-22', results: [{ item_key: t.key, value: 70, note: 'nóng' }] });
  const a = [body('TB-0007'), { operation_id: uuid() }], b = [body('TB-0008'), { operation_id: uuid() }];
  breakOnce(s.env, 'stateWrite_', (st, su) => !!su['table_rev.Runs']);
  assert.equal(s.owner.write('check.submit', ...a).code, 'INTERNAL_ERROR');
  breakOnce(s.env, 'applyWrites_');
  assert.equal(s.owner.write('check.submit', ...b).code, 'INTERNAL_ERROR');
  setNow(s.env, '2026-12-22T11:00:00+07:00');
  s.env.g.runBackgroundJobs();
  assert.equal(s.env.rows('Operations').filter((o) => o.state === 'PREPARED').length, 0);
  assert.equal(s.env.rows('Runs').length, 1, 'thao tác chưa ghi dòng nào: không tự ghi thay người dùng');
  s.at('2026-12-22T11:01:00+07:00');
  assert.equal(ok(s.owner.write('check.submit', ...a)).state, 'COMMITTED');
  assert.equal(ok(s.owner.write('check.submit', ...b)).state, 'COMMITTED');
  assert.equal(s.env.rows('Runs').length, 2);
  assert.equal(s.env.rows('Abnormals').length, 2);
});

test('P3 phiếu đứt trước khi ghi bất thường, người khác sửa phiếu rồi trigger mới ghi nốt: giữ bản sửa sau, không thành hai bất thường một mục', () => {
  const s = deptSetup(NOW);
  const t = s.tpl('DAY', ['TB-0007']);
  const p = { run_id: uuid(), assignment_id: t.asg['TB-0007'], template_revision: 1, work_date: '2026-12-22', results: [{ item_key: t.key, value: 70, note: 'nóng' }] };
  breakOnce(s.env, 'insertRows_', (name) => name === 'Abnormals');
  assert.equal(s.owner.write('check.submit', p).code, 'INTERNAL_ERROR');
  assert.deepEqual([s.env.rows('Runs').length, s.env.rows('Abnormals').length], [1, 0]);
  // Máy khác sửa chính phiếu đó: 70 → 75, tạo bất thường của bản mới
  s.at('2026-12-22T08:30:00+07:00');
  ok(s.owner.write('check.submit', { ...p, results: [{ item_key: t.key, value: 75, note: 'rất nóng' }] }, { expected_version: 1 }));
  assert.equal(s.env.rows('Abnormals').length, 1);
  setNow(s.env, '2026-12-22T11:00:00+07:00');
  s.env.g.runBackgroundJobs();
  assert.equal(s.env.rows('Operations').filter((o) => o.state === 'PREPARED').length, 0);
  assert.equal(s.env.rows('Runs')[0].results_json[0].value, 75);
  assert.equal(s.env.rows('Abnormals').length, 1, 'một mục Không đạt chỉ có một bất thường');
});

/* ---------------- Lịch M&E qua năm ---------------- */

test('Y1 việc M&E kế hoạch tháng 12 làm sang tháng 1, và kế hoạch tháng 1 làm sớm từ tháng 12: có ở phiếu của tháng đã làm', () => {
  const env = freshServer({ now: '2027-01-20T08:00:00+07:00' });
  ownerClient(env);
  const me = linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const pl = (occ) => [{ plan_id: 'p1', plan_code: 'KH-1', equipment_id: 'eq-7', equipment_code: 'TB-0007', title_vi: 'Bảo dưỡng tháng', title_zh: '', interval_type: 'MONTH', interval_value: 1, active: true, checklist: null, occurrences: occ }];
  me.pm = (y) => ({ rev: 'pm-' + y, year: Number(y), today: '', plans: Number(y) === 2026
    ? pl([{ date: '2026-11-15', status: 'DONE', done_date: '2026-11-15', work_order_code: 'BT-1' }, { date: '2026-12-28', status: 'LATE', done_date: '2027-01-05', work_order_code: 'BT-2' }])
    : Number(y) === 2027 ? pl([{ date: '2027-01-04', status: 'DONE', done_date: '2026-12-30', work_order_code: 'BT-3' }, { date: '2027-02-15', status: 'PLANNED' }]) : [] });
  const wo = (ym) => { env.g.dbReset_(); const r = env.g.mePmMonth_(ym); assert.equal(r.ok, true); return JSON.parse(JSON.stringify(r.by))['eq-7']?.flatMap((p) => p.occ.map((o) => o.wo)) || []; };
  assert.deepEqual(wo('2027-01'), ['BT-2', 'BT-3']);
  assert.deepEqual(wo('2026-12'), ['BT-2', 'BT-3']);
  assert.deepEqual(wo('2026-11'), ['BT-1']);
  const one = env.g.mePmMonth_('2027-01').by['eq-7'];
  assert.equal(one.length, 1, 'cùng một kế hoạch hai năm: một dòng');
  const n = me.pmCalls;
  env.cache._map.clear();
  wo('2026-08');
  assert.equal(me.pmCalls, n + 1, 'tháng giữa năm chỉ đọc một năm');
});

/* ---------------- Lấy thiết bị từ M&E ---------------- */

test('M1 trigger mỗi giờ và nút Cập nhật từ M&E chạy cùng lúc: máy mới chỉ thêm một dòng', () => {
  const env = freshServer({ now: NOW });
  ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  // Lượt thứ hai chạy trọn ngay lúc lượt đầu nhả khóa mà chưa ghi
  const lock = env.g.LockService.getScriptLock;
  let raced = false;
  env.g.LockService.getScriptLock = () => {
    const l = lock();
    return { ...l, releaseLock: () => { l.releaseLock(); if (!raced && env.g.readRows_('Machines').length === 0) { raced = true; env.g.syncMachines_(true); } } };
  };
  env.g.syncMachines_(true);
  env.g.LockService.getScriptLock = lock;
  const codes = env.rows('Machines').map((m) => m.machine_code).sort();
  assert.deepEqual(codes, ['TB-0007', 'TB-0008', 'TB-0031']);
  assert.equal(env.rows('Areas').length, 2);
});

test('M2 Google lỗi ngay sau khi ghi danh sách máy: các điện thoại vẫn nhận được máy đổi tên ở lần đồng bộ sau', () => {
  const s = deptSetup(NOW);
  const cur = ok(s.owner.call('sync.changes', { cursor: 0 })).data.next_cursor;
  const f = s.link.feed;
  s.link.feed = { ...f, rev: 'r2', equipment: f.equipment.map((q) => (q.equipment_code === 'TB-0007' ? { ...q, name_vi: 'Máy nén khí A' } : q)) };
  breakOnce(s.env, 'stateWrite_', (st, su) => !!su['table_rev.Machines']);
  assert.throws(() => s.env.g.syncMachines_(false));
  s.env.g.dbReset_();
  s.env.g.syncMachines_(false);
  const got = ok(s.owner.call('sync.changes', { cursor: cur })).data.changes.find((x) => x.entity_type === 'MACHINE');
  assert.equal(got && got.data.name_vi, 'Máy nén khí A');
});
