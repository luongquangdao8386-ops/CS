// d1.47 (Checksheet – Rà soát phiên 2): lưu và đồng bộ — mỗi lỗi một nhóm test tái hiện.
// S1 thao tác đứt giữa chừng · S2 ảnh mất tệp khi gửi lại · S3 tải ban đầu chia trang sót bản ghi · S4 đồng hồ đổi khu vực
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, makeClient, userClient, linkMe, uuid, fakeJpegB64, OWNER_PIN, OWNER_CODE } from '../helpers.mjs';
import { unpackRuns, dayOffset, keepLocal } from '../../js/sync-rules.js';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };
const PASS = { pass: true };
const TODAY = '2026-12-21';

function setup({ items = 3 } = {}) {
  const env = freshServer({ now: TODAY + 'T08:00:00+07:00' });
  ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const owner = makeClient(env);
  ok(owner.login(OWNER_CODE, OWNER_PIN)); ok(owner.pin(OWNER_PIN));
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  const tpl = (code, list, name = 'Biểu') => {
    const tid = uuid(), asg = uuid();
    const r = ok(owner.write('template.edit', { template_id: tid, name_vi: name, frequency: 'DAY', items: list }));
    ok(owner.write('assignment.edit', { assignment_id: asg, machine_id: mac(code).machine_id, template_id: tid }));
    return { tid, asg, keys: r.data.items.map((x) => x.item_key) };
  };
  const t = tpl('TB-0007', Array.from({ length: items }, (_, i) => ({ name_vi: 'Mục ' + i + ' ' + 'x'.repeat(items > 10 ? 60 : 0), std_text_vi: items > 10 ? 'Tiêu chuẩn "dài" '.repeat(5) : '', input_type: 'PASS_FAIL' })));
  const body = (run_id, vals = null, extra = {}) => ({ run_id, assignment_id: t.asg, template_revision: 1, work_date: TODAY, results: (vals || t.keys.map(() => PASS)).map((v, i) => ({ item_key: t.keys[i], ...v })), ...extra });
  /** Hàm toàn cục fn ném lỗi đúng một lần (máy chủ Google đứt giữa lượt ghi) */
  const breakOnce = (fn, when = () => true) => {
    const real = env.g[fn];
    let done = false;
    env.g[fn] = (...a) => { if (!done && when(...a)) { done = true; env.g[fn] = real; throw new Error('Service Spreadsheets failed'); } return real(...a); };
  };
  return { env, owner, mac, tpl, t, body, breakOnce };
}
const op = (action, payload, extra = {}) => ({ action, operation_id: uuid(), expected_version: 0, payload, ...extra });
const push = (c, o) => c.call('sync.push', { op: o });
const cursorOf = (c) => ok(c.call('sync.changes', { cursor: 0 })).data.next_cursor;
const got = (c, cursor, type, id) => ok(c.call('sync.changes', { cursor })).data.changes.find((x) => x.entity_type === type && x.entity_id === id);

/* ---------------- S1 ---------------- */

test('S1a phiếu dài đứt trước khi ghi dòng: gửi lại cùng mã thao tác thì lưu được (không kẹt mãi)', () => {
  const { env, owner, t, body, breakOnce } = setup({ items: 40 });
  const o = op('check.submit', body(uuid()));
  breakOnce('applyWrites_');
  assert.equal(push(owner, o).code, 'INTERNAL_ERROR');
  const r = ok(push(owner, o));
  assert.equal(r.state, 'COMMITTED');
  assert.equal(env.rows('Runs').length, 1);
  assert.equal(env.rows('Operations').filter((x) => x.operation_id === o.operation_id).length, 1);
  assert.equal(t.keys.length, 40);
});

test('S1b phiếu dài đứt sau khi đã ghi dòng: gửi lại ghi nốt, không ghi trùng', () => {
  const { env, owner, body, breakOnce } = setup({ items: 40 });
  const o = op('check.submit', body(uuid()));
  breakOnce('stateWrite_', (st, su) => !!su['table_rev.Runs']);
  assert.equal(push(owner, o).code, 'INTERNAL_ERROR');
  const r = ok(push(owner, o));
  assert.equal(r.state, 'COMMITTED');
  assert.equal(env.rows('Runs').length, 1);
  assert.ok(r.data && r.data.run && r.data.run.run_id, 'app cần bản ghi trả về');
});

test('S1c đứt sau khi ghi dòng, máy khác đã đồng bộ qua mốc: gửi lại xong máy khác vẫn nhận được phiếu', () => {
  const { env, owner, body, breakOnce } = setup();
  const kt = userClient(env, 'KT1', 2, '583920');
  const other = userClient(env, 'KT2', 2, '583921');
  const rid = uuid();
  const o = op('check.submit', body(rid));
  breakOnce('stateWrite_', (st, su) => !!su['table_rev.Runs']);
  assert.equal(push(kt, o).code, 'INTERNAL_ERROR');
  // Người khác ghi việc khác → mốc chung vượt qua mốc của thao tác dở
  const t2 = setupSecond(env, owner);
  const cur = cursorOf(other);
  ok(push(kt, o));
  assert.ok(t2);
  const ch = got(other, cur, 'RUN', rid);
  assert.ok(ch && ch.op === 'UPSERT', 'máy khác không nhận được phiếu');
});
function setupSecond(env, owner) {
  const m = env.rows('Machines').find((x) => x.machine_code === 'TB-0008');
  const tid = uuid();
  ok(owner.write('template.edit', { template_id: tid, name_vi: 'Biểu 2', frequency: 'DAY', items: [{ name_vi: 'a', input_type: 'PASS_FAIL' }] }));
  return ok(owner.write('assignment.edit', { assignment_id: uuid(), machine_id: m.machine_id, template_id: tid }));
}

test('S1d đứt trước khi ghi, người khác đã kiểm cùng kỳ: gửi lại báo đã có phiếu, không thành hai phiếu một kỳ', () => {
  const { env, body, breakOnce } = setup();
  const a = userClient(env, 'KT1', 2, '583920'), b = userClient(env, 'KT2', 2, '583921');
  const o = op('check.submit', body(uuid()));
  breakOnce('applyWrites_');
  assert.equal(push(a, o).code, 'INTERNAL_ERROR');
  ok(push(b, op('check.submit', body(uuid()))));
  const r = push(a, o);
  assert.equal(env.rows('Runs').filter((x) => !x.archived_at).length, 1, 'hai phiếu cùng kỳ');
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'RUN_EXISTS');
});

test('S1e sửa phiếu đứt trước khi ghi, người khác đã sửa: gửi lại báo xung đột, không báo "đã lưu" mà mất bản sửa', () => {
  const { env, owner, body, breakOnce } = setup();
  const a = userClient(env, 'KT1', 2, '583920');
  const rid = uuid();
  ok(push(a, op('check.submit', body(rid))));
  const o = op('check.submit', body(rid, null, { note: 'của A' }), { expected_version: 1 });
  breakOnce('applyWrites_');
  assert.equal(push(a, o).code, 'INTERNAL_ERROR');
  ok(push(owner, op('check.submit', body(rid, null, { note: 'của trưởng' }), { expected_version: 1 })));
  const r = push(a, o);
  assert.equal(r.code, 'VERSION_CONFLICT', JSON.stringify(r).slice(0, 300));
  assert.equal(env.rows('Runs')[0].note, 'của trưởng');
});

test('S1f tạo mẫu / phiếu rất dài đứt ở từng bước: gửi lại luôn xong, không trùng, mẫu dùng được', () => {
  for (const where of ['applyWrites_', 'stateWrite_', 'writeAudit_']) {
    const { env, owner, breakOnce } = setup();
    const tid = uuid();
    const payload = { template_id: tid, name_vi: 'Mẫu dài', frequency: 'DAY', items: Array.from({ length: 60 }, (_, i) => ({ name_vi: 'Mục ' + i, input_type: 'PASS_FAIL', how_vi: 'Nhìn kỹ '.repeat(40) })) };
    const id = uuid();
    breakOnce(where, where === 'stateWrite_' ? (st, su) => !!su['table_rev.Templates'] : undefined);
    assert.equal(owner.write('template.edit', payload, { operation_id: id }).code, 'INTERNAL_ERROR', where);
    const cur = cursorOf(owner);
    ok(owner.write('template.edit', payload, { operation_id: id }));
    assert.equal(env.rows('Templates').filter((x) => x.template_id === tid).length, 1, where);
    assert.equal(env.rows('TemplateItems').filter((x) => x.template_id === tid).length, 60, where);
    const o = env.rows('Operations').filter((x) => x.operation_id === id);
    assert.equal(o.length, 1); assert.equal(o[0].state, 'COMMITTED');
    assert.ok(got(owner, cur, 'TEMPLATE', tid), where + ': lấy thay đổi không thấy mẫu');
    assert.equal(ok(owner.write('template.edit', payload, { operation_id: id })).code, 'DUPLICATE_OPERATION');
  }
});

test('S1g lần trước ghi được một nửa (lượt kiểm rồi, bất thường chưa): gửi lại ghi nốt bất thường', () => {
  const { env, owner, body, t } = setup();
  const o = op('check.submit', body(uuid(), [{ pass: false, note: 'rò dầu' }, PASS, PASS]));
  const real = env.g.insertRows_;
  env.g.insertRows_ = (name, rows) => { if (name === 'Abnormals') { env.g.insertRows_ = real; throw new Error('Service Spreadsheets failed'); } return real(name, rows); };
  assert.equal(push(owner, o).code, 'INTERNAL_ERROR');
  assert.equal(env.rows('Runs').length, 1);
  ok(push(owner, o));
  assert.equal(env.rows('Runs').length, 1);
  assert.equal(env.rows('Abnormals').length, 1);
  assert.equal(env.rows('Abnormals')[0].item_key, t.keys[0]);
});

/* ---------------- S2 ---------------- */

test('S2 ảnh: đứt giữa lúc lưu rồi gửi lại — ảnh còn nguyên trên Drive, đúng một ảnh', () => {
  for (const where of ['applyWrites_', 'stateWrite_']) {
    const { env, body, breakOnce } = setup();
    const kt = userClient(env, 'KT1', 2, '583920');
    const rid = uuid(), did = uuid();
    ok(push(kt, op('check.submit', body(rid))));
    const o = op('doc.upload', { document_id: did, entity_type: 'RUN', entity_id: rid, item_key: 'x', kind: 'PHOTO_CHECK', mime_type: 'image/jpeg', content_b64: fakeJpegB64(), thumb_b64: fakeJpegB64(500) });
    if (where === 'applyWrites_') breakOnce('applyWrites_'); else breakOnce('stateWrite_', (st, su) => !!su['table_rev.Documents']);
    assert.equal(push(kt, o).code, 'INTERNAL_ERROR');
    ok(push(kt, o));
    const docs = env.rows('Documents');
    assert.equal(docs.length, 1);
    const f = env.drive._files.get(docs[0].drive_file_id), th = env.drive._files.get(docs[0].thumb_drive_file_id);
    assert.equal(f.trashed, false, where + ': ảnh nằm trong thùng rác');
    assert.equal(th.trashed, false, where + ': ảnh nhỏ nằm trong thùng rác');
    assert.equal([...env.drive._files.values()].filter((x) => x.name.startsWith(did) && !x.trashed).length, 2, where + ': còn tệp thừa');
  }
});

/* ---------------- S3 ---------------- */

/** Tải trang đầu, làm việc gì đó, tải các trang sau, rồi lấy thay đổi — như app */
function bootWith(env, c, between, { pageSize = 5 } = {}) {
  env.g.SYNC_PACK_PAGE_ROWS_ = pageSize;
  const recs = new Map();
  let tok = null, cursor = null, n = 0;
  for (let i = 0; i < 400; i++) {
    const r = ok(c.call('sync.bootstrap', tok ? { page_token: tok, sync_cursor: cursor, pack: 1 } : { pack: 1 })).data;
    cursor = r.sync_cursor;
    for (const [t, list] of Object.entries(r.records)) { if (t === 'RUN') unpackRuns(list, r.dict); if (!recs.has(t)) recs.set(t, []); recs.get(t).push(...list); }
    tok = r.next_page_token;
    if (!tok) break;
    if (between(r, n++, tok) === 'stop') break;
  }
  return { recs, cursor, tok };
}

function manyRuns(env, asg, mac, tid, n) {
  const g = env.g;
  g.dbReset_();
  const rows = [];
  for (let i = 0; i < n; i++) {
    const d = g.addDaysIso_(TODAY, -(n - i));
    rows.push({ run_id: uuid(), assignment_id: asg, machine_id: mac, template_id: tid, template_revision: 1, work_date: d, shift: '', period_key: d, status: 'DONE', results_json: [], checked_at: d + 'T08:00:00+07:00', checked_by: 'X', dataset_epoch: '', record_version: 1, created_at: d + 'T08:00:00+07:00', archived_at: '', sync_revision: 1 });
  }
  g.withWriteLock_(() => g.insertRows_('Runs', rows));
  g.cache_()._map.clear();
  return rows;
}

test('S3a tải ban đầu nhiều trang vắt qua nửa đêm (bảng lớn): không sót lượt kiểm nào', () => {
  const { env, owner, t, mac } = setup();
  env.g.SYNC_BIG_ROWS_ = 10;
  const rows = manyRuns(env, t.asg, mac('TB-0007').machine_id, t.tid, 60);
  env.clock.offset = Date.parse(TODAY + 'T23:50:00+07:00') - Date.now();
  let jumped = false;
  const { recs } = bootWith(env, owner, (r) => {
    if (!jumped && (r.records.RUN || []).length) { jumped = true; env.clock.offset += 20 * 60000; env.g.cache_()._map.clear(); }
  });
  assert.ok(jumped);
  const from = env.g.syncFromDate_();
  const want = rows.filter((r) => r.work_date >= from).map((r) => r.work_date);
  const have = new Set(recs.get('RUN').map((r) => r.work_date));
  assert.deepEqual(want.filter((d) => !have.has(d)), []);
});

test('S3b máy chủ đọc bảng lâu hơn hạn mỗi trang: vẫn tiến, không trả mãi trang rỗng', () => {
  const { env, owner, t, mac } = setup();
  manyRuns(env, t.asg, mac('TB-0007').machine_id, t.tid, 30);
  const real = env.g.syncRows_;
  env.g.syncRows_ = (ent, ...a) => { const x = real(ent, ...a); if (ent.type === 'RUN') env.clock.advance(20000); return x; };
  let empty = 0;
  const { recs, tok } = bootWith(env, owner, (r) => { if (!Object.values(r.records).some((l) => l.length)) empty++; return empty > 5 ? 'stop' : ''; }, { pageSize: 5000 });
  assert.equal(tok, null, 'trang rỗng lặp mãi');
  assert.equal(recs.get('RUN').length, 30);
});

/* ---------------- S4 ---------------- */

test('S4 đồng hồ đổi khu vực: người khu vực mới có đủ giai đoạn + chỉ số cũ, người khu vực cũ hết thấy', () => {
  const { env, owner } = setup();
  const area = (code) => env.rows('Areas').find((a) => a.area_code === code).area_id;
  const A = area('KV-A'), B = area('KV-B');
  const mid = uuid();
  ok(owner.write('meter.edit', { meter_id: mid, name_vi: 'Điện tổng', utility_type: 'ELECTRICITY', area_id: A }));
  const rd = uuid();
  ok(owner.write('reading.create', { reading_id: rd, meter_id: mid, measured_at: TODAY + 'T07:00:00+07:00', cumulative_value: 100 }));
  const b = userClient(env, 'KTB', 2, '583922', B);
  const first = ok(b.call('sync.bootstrap', { pack: 1 })).data;
  assert.equal((first.records.METER || []).length, 0);
  ok(owner.write('meter.edit', { meter_id: mid, area_id: B }, { expected_version: env.rows('Meters')[0].record_version }));
  const ch = ok(b.call('sync.changes', { cursor: first.sync_cursor })).data;
  const reload = Number(ch.data_rev) !== Number(first.data_rev);
  const types = new Set(ch.changes.filter((x) => x.op === 'UPSERT').map((x) => x.entity_type));
  assert.ok(reload || (types.has('METER_SEGMENT') && types.has('METER_READING')), 'máy người đọc khu vực mới không có số trước');
});

test('S4b nhập Excel đổi khu vực đồng hồ cũng báo mọi máy tải lại', () => {
  const { env, owner } = setup();
  const area = (code) => env.rows('Areas').find((a) => a.area_code === code);
  const mid = uuid();
  ok(owner.write('meter.edit', { meter_id: mid, name_vi: 'Nước', utility_type: 'WATER', area_id: area('KV-A').area_id }));
  const rev = () => ok(owner.call('sync.changes', { cursor: 0 })).data.data_rev;
  const r0 = rev(), m = env.rows('Meters')[0];
  ok(owner.pin(OWNER_PIN));
  const send = (q) => ok(owner.write('meter.import', { file_name: 'a.xlsx', meters: [{ row: 3, meter_id: mid, meter_code: m.meter_code, record_version: env.rows('Meters')[0].record_version, ...q }], readings: [] }));
  send({ note: 'ghi chú' });
  assert.equal(rev(), r0, 'sửa ghi chú không bắt tải lại');
  send({ area_code: 'KV-B' });
  assert.equal(env.rows('Meters')[0].area_id, area('KV-B').area_id);
  assert.equal(rev(), r0 + 1);
});

/* ---------------- Quy tắc trên máy ---------------- */

test('lệch ngày: phản hồi vắt qua nửa đêm hoặc hai đồng hồ lệch vài phút không thành "hôm qua"/"ngày mai"', () => {
  assert.equal(dayOffset('2026-12-21', '2026-12-22', 1), 0);       // máy chủ trả 23:59, máy nhận 00:01
  assert.equal(dayOffset('2026-12-22', '2026-12-21', 1438), 0);    // máy chạy chậm 2 phút
  assert.equal(dayOffset('2026-12-21', '2026-12-22', 480), -1);    // máy sai ngày thật
  assert.equal(dayOffset('2027-01-05', '2026-12-22', 1), 14);      // lệch nhiều ngày: luôn theo máy chủ
  assert.equal(dayOffset('2027-01-05', '2026-12-23', 3, 14), 14);  // đang lệch 14 ngày, vắt nửa đêm: giữ
  assert.equal(dayOffset('', '2026-12-22', 480), 0);
});

test('dọn hồ sơ trên máy khớp đúng những gì máy chủ gửi khi tải mới', () => {
  const { env, owner, t, mac } = setup();
  const rows = manyRuns(env, t.asg, mac('TB-0007').machine_id, t.tid, 60);
  const from = env.g.syncFromDate_();
  const { recs } = bootWith(env, owner, () => '', { pageSize: 5000 });
  assert.deepEqual(keepLocal('RUN', rows, from, '').map((r) => r.run_id).sort(), recs.get('RUN').map((r) => r.run_id).sort());
});
