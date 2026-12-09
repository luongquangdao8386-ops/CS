// d1.24 Tăng tốc: lượt kiểm gửi gọn (phần tĩnh + giá trị lặp vào dict, app ghép lại y như cũ), trang bootstrap theo dung lượng,
// head_only (máy chủ lên bản mới / đổi cài đặt chỉ tải lại quyền + cài đặt), data_rev (khi nào hồ sơ trên máy phải tải lại toàn bộ)
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, linkMe, meFeed, uuid, OWNER_PIN } from '../helpers.mjs';
import { unpackRuns, needsReload, needsHead } from '../../js/sync-rules.js';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const KEYS = ['KB-01', 'KB-05', 'KB-12'];

/** Số đo trong tiêu chuẩn */
const numOk = (it) => {
  const lo = Number(it.std_min), hi = Number(it.std_max), nom = Number(it.std_nominal);
  if (it.std_min !== '' && it.std_min !== null && it.std_max !== '' && it.std_max !== null) return (lo + hi) / 2;
  if (it.std_nominal !== '' && it.std_nominal !== null && it.std_nominal !== undefined) return nom;
  if (it.std_max !== '' && it.std_max !== null && it.std_max !== undefined) return hi - 1;
  if (it.std_min !== '' && it.std_min !== null && it.std_min !== undefined) return lo + 1;
  return 5;
};

/** n máy × days ngày lượt kiểm theo biểu KB (một mục Không đạt có ghi chú, một số đo) */
function setup({ n = 6, days = 5 } = {}) {
  const env = freshServer({ now: '2027-01-20T08:00:00+07:00' });
  const owner = ownerClient(env);
  const equipment = [];
  for (let i = 0; i < n; i++) {
    equipment.push({ equipment_id: 'eq-' + i, equipment_code: 'TB-' + String(i).padStart(4, '0'), name_vi: 'Máy ' + i, name_zh: '机' + i, location_id: i % 2 ? 'loc-b' : 'loc-a', status: 'RUNNING', category_vi: 'X', category_zh: 'X', model: '', qr_key: 'ABCDEFGHJKMNPQRS' + String(i).padStart(4, '0'), archived: false });
  }
  linkMe(env, meFeed({ equipment }));
  env.g.dbReset_();
  env.g.syncMachines_(true);
  ok(owner.pin(OWNER_PIN));
  ok(owner.write('template.isoSeed', { keys: KEYS }));
  env.rows('Machines').forEach((m, i) => ok(owner.write('assignment.add', { template_id: env.g.isoUuid_(KEYS[i % KEYS.length]), machine_ids: [m.machine_id] })));
  const kt = userClient(env, 'KT1', 2, '583920');
  // Phần kiểm hằng ngày (việc bảo dưỡng định kỳ chỉ ghi ngày có lịch — d1.25)
  const items = (tid) => env.rows('TemplateItems').filter((x) => x.template_id === tid && !x.cycle).sort((a, b) => a.step_no - b.step_no);
  for (let d = days; d >= 1; d--) {
    const t = Date.parse('2027-01-20T09:00:00+07:00') - d * 864e5;
    env.clock.offset = t - Date.now();
    const wd = new Date(t + 7 * 3600e3).toISOString().slice(0, 10);
    for (const a of env.rows('Assignments')) {
      const res = items(a.template_id).map((it, k) => {
        if (it.input_type === 'CHOICE') return k === 1 && d === 2 ? { item_key: it.item_key, choice: 'NG', note: 'Rò rỉ ' + d } : { item_key: it.item_key, choice: 'OK' };
        if (it.input_type === 'NUMBER') return { item_key: it.item_key, value: numOk(it) + d / 100 };
        return { item_key: it.item_key, text: 'ghi ' + d };
      });
      const r = kt.write('check.submit', { run_id: uuid(), assignment_id: a.assignment_id, template_revision: 1, work_date: wd, results: res });
      ok(r);
    }
  }
  env.clock.offset = Date.parse('2027-01-20T09:00:00+07:00') - Date.now();
  return { env, owner, kt };
}

/** Tải toàn bộ (mọi trang) */
function bootAll(c, payload = {}) {
  const pages = [];
  let tok = null;
  do {
    const r = ok(c.call('sync.bootstrap', tok ? { ...payload, page_token: tok, sync_cursor: pages[0].sync_cursor } : payload)).data;
    r.raw_size = JSON.stringify(r).length;
    r.raw_body = JSON.stringify(r.records).length + JSON.stringify(r.dict || {}).length;
    r.raw_run = JSON.stringify(r.records.RUN || []).length + JSON.stringify(r.dict || {}).length;
    pages.push(r);
    tok = r.next_page_token;
  } while (tok);
  const recs = {};
  for (const p of pages) {
    for (const [t, list] of Object.entries(p.records)) {
      if (t === 'RUN') unpackRuns(list, p.dict);
      (recs[t] = recs[t] || []).push(...list);
    }
  }
  return { pages, recs };
}

test('bootstrap gọn (pack): lượt kiểm nhỏ hơn nhiều lần, app ghép lại đúng y bản đầy đủ (tên, tiêu chuẩn, ký hiệu, ghi chú, số đo)', () => {
  const { env, owner } = setup();
  const full = bootAll(owner, {});
  const packed = bootAll(owner, { pack: 1 });
  assert.equal(full.pages[0].dict, undefined, 'app cũ (không gửi pack) nhận như trước');
  const sz = (b) => b.pages.reduce((s, p) => s + p.raw_run, 0);
  const runs = env.rows('Runs').length;
  assert.equal(full.recs.RUN.length, runs);
  assert.equal(packed.recs.RUN.length, runs);
  assert.ok(sz(full) / sz(packed) > 3, `gọn ${sz(full)} → ${sz(packed)}`);
  const rawRun = ok(owner.call('sync.bootstrap', { pack: 1 })).data.records.RUN[0];
  assert.ok(rawRun.results_json.every((x) => x.$s && x.$v && Object.keys(x).length === 2), 'mỗi kết quả chỉ còn hai mã');
  // Ghép lại y bản đầy đủ
  const byId = new Map(full.recs.RUN.map((r) => [r.run_id, r]));
  for (const r of packed.recs.RUN) assert.deepEqual(r, byId.get(r.run_id));
  const fail = packed.recs.RUN.flatMap((r) => r.results_json).find((x) => x.result === 'FAIL');
  assert.equal(fail.sym, '✗');
  assert.match(fail.note, /^Rò rỉ/);
  assert.ok(fail.std && fail.std.choices_json && fail.name_vi);
  // Loại hồ sơ khác không đổi
  for (const t of ['TEMPLATE', 'TEMPLATE_ITEM', 'ASSIGNMENT', 'MACHINE', 'ABNORMAL']) assert.deepEqual(packed.recs[t], full.recs[t], t);
});

test('sync.changes gọn + thay đổi gửi kèm phản hồi ghi (changes_pack): ghép lại đúng', () => {
  const { env, owner, kt } = setup({ n: 3, days: 2 });
  const cur = ok(owner.call('sync.bootstrap', { pack: 1, head_only: 1 })).data.sync_cursor;
  const a = env.rows('Assignments')[0];
  const its = env.rows('TemplateItems').filter((x) => x.template_id === a.template_id).sort((x, y) => x.step_no - y.step_no);
  const res = its.map((it) => (it.input_type === 'CHOICE' ? { item_key: it.item_key, choice: 'ADJ' } : it.input_type === 'NUMBER' ? { item_key: it.item_key, value: numOk(it) } : { item_key: it.item_key, text: 'x' }));
  const w = ok(kt.write('check.submit', { run_id: uuid(), assignment_id: a.assignment_id, template_revision: 1, work_date: '2027-01-20', results: res }, { changes_since: Number(cur), changes_pack: 1 }));
  const run = env.rows('Runs').find((r) => r.work_date === '2027-01-20');
  for (const ch of [w.changes, ok(owner.call('sync.changes', { cursor: cur, pack: 1 })).data]) {
    assert.ok(ch.dict, 'có dict');
    const got = ch.changes.filter((x) => x.entity_type === 'RUN').map((x) => x.data);
    unpackRuns(got, ch.dict);
    assert.equal(got.length, 1);
    assert.deepEqual(got[0].results_json, run.results_json);
    assert.equal(got[0].results_json[0].sym, '△');
  }
  const plain = ok(owner.call('sync.changes', { cursor: cur })).data;
  assert.equal(plain.dict, undefined);
  assert.ok(plain.changes.find((x) => x.entity_type === 'RUN').data.results_json[0].name_vi, 'app cũ nhận bản đầy đủ');
});

test('trang bootstrap gọn chia theo dung lượng (~1,5 MB); head_only chỉ có quyền, cài đặt, mốc — không có hồ sơ', () => {
  const { env, owner } = setup({ n: 6, days: 4 });
  const g = env.g;
  g.SYNC_PAGE_BYTES_ = 20000; // thu nhỏ để có nhiều trang
  const b = bootAll(owner, { pack: 1 });
  assert.ok(b.pages.length >= 3, 'nhiều trang: ' + b.pages.length);
  for (const p of b.pages.slice(0, -1)) assert.ok(p.raw_body < 20000 * 1.6, 'mỗi trang gần giới hạn (vượt tối đa một lượt kiểm + phần tĩnh của nó): ' + p.raw_body);
  assert.equal(b.recs.RUN.length, env.rows('Runs').length, 'đủ lượt kiểm qua các trang');
  assert.equal(new Set(b.recs.RUN.map((r) => r.run_id)).size, b.recs.RUN.length, 'không trùng');
  assert.ok(b.recs.RUN.every((r) => r.results_json.every((x) => x.name_vi && x.result)), 'mỗi trang có dict riêng, ghép được');
  const h = ok(owner.call('sync.bootstrap', { head_only: 1, pack: 1 })).data;
  assert.deepEqual(h.records, {});
  assert.equal(h.next_page_token, null);
  assert.equal(h.server_version, g.SERVER_VERSION);
  assert.ok(h.permissions.actions.includes('sync.bootstrap'));
  assert.ok(h.settings.shifts_json);
  assert.equal(h.data_rev, 0);
  assert.match(h.sync_sig, /^\d+:AREA,MACHINE,.*RUN.*MONTH_LOCK$/);
  assert.ok(JSON.stringify(h).length < 20000, 'head_only nhỏ');
});

test('data_rev: đổi giờ ca/lịch nghỉ chỉ tăng settings_rev; đổi số ngày giữ trên máy, xóa hẳn mẫu, máy đổi khu vực tăng data_rev', () => {
  const { env, owner } = setup({ n: 3, days: 1 });
  ok(owner.pin(OWNER_PIN));
  const head = () => ok(owner.call('sync.bootstrap', { head_only: 1 })).data;
  const h0 = head();
  ok(owner.write('settings.edit', { changes: { shifts_json: [{ no: 1, start: '07:00', end: '19:00' }, { no: 2, start: '19:00', end: '07:00' }] } }));
  const h1 = head();
  assert.ok(h1.settings_rev > h0.settings_rev);
  assert.equal(h1.data_rev, h0.data_rev, 'đổi giờ ca không tải lại hồ sơ');
  ok(owner.write('settings.edit', { changes: { runs_sync_days: 30 } }));
  const h2 = head();
  assert.equal(h2.data_rev, h1.data_rev + 1, 'đổi số ngày giữ trên máy → tải lại hồ sơ');
  const ch = ok(owner.call('sync.changes', { cursor: 0, limit: 1 })).data;
  assert.equal(ch.data_rev, h2.data_rev);
  assert.equal(ch.sync_sig, h2.sync_sig);
  // Xóa hẳn mẫu chưa có lượt kiểm → data_rev
  const tid = uuid();
  const li = env.rows('LibraryItems')[0];
  ok(owner.write('template.edit', { template_id: tid, name_vi: 'Mẫu tạm', frequency: 'DAY', items: [{ library_item_id: li.item_id, name_vi: li.name_vi, input_type: li.input_type, std_type: 'NONE' }] }));
  ok(owner.write('template.purge', { template_ids: [tid] }));
  assert.equal(head().data_rev, h2.data_rev + 1);
  // Máy đổi khu vực (M&E) → data_rev
  const feed = meFeed({ rev: 'r2', equipment: env.rows('Machines').map((m, i) => ({ equipment_id: m.machine_id, equipment_code: m.machine_code, name_vi: m.name_vi, name_zh: m.name_zh, location_id: i === 0 ? 'loc-b' : m.area_id, status: 'RUNNING', category_vi: 'X', category_zh: 'X', model: '', qr_key: m.qr_key, archived: false })) });
  linkMe(env, feed);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  assert.equal(head().data_rev, h2.data_rev + 2);
});

test('app: khi nào tải lại toàn bộ, khi nào chỉ tải lại phần đầu', () => {
  const boot = { server_version: '1.0.0-d1.24', settings_rev: 5, data_rev: 2, sync_sig: '1:A,B', permissions: { perm_version: 1 } };
  const d = (x) => ({ perm_version: 1, server_version: '1.0.0-d1.24', settings_rev: 5, data_rev: 2, sync_sig: '1:A,B', ...x });
  assert.equal(needsReload(boot, d({})), false);
  assert.equal(needsHead(boot, d({})), false);
  // Phát hành bản mới: chỉ phần đầu (trước đây tải lại vài chục MB)
  assert.equal(needsReload(boot, d({ server_version: '1.0.0-d1.25' })), false);
  assert.equal(needsHead(boot, d({ server_version: '1.0.0-d1.25' })), true);
  // Đổi giờ ca, lịch nghỉ: chỉ phần đầu
  assert.equal(needsReload(boot, d({ settings_rev: 9 })), false);
  assert.equal(needsHead(boot, d({ settings_rev: 9 })), true);
  // Xóa hẳn mẫu / máy đổi khu vực / migrate thêm loại hồ sơ: tải lại toàn bộ
  assert.equal(needsReload(boot, d({ data_rev: 3, settings_rev: 9 })), true);
  assert.equal(needsReload(boot, d({ sync_sig: '1:A,B,C' })), true);
  assert.equal(needsReload(boot, d({ perm_version: 2 })), true);
  // Lần đầu lên d1.24 (meta cũ chưa có data_rev, sync_sig): chỉ ghi lại mốc, không tải lại hồ sơ
  const old = { server_version: '1.0.0-d1.23', settings_rev: 5, permissions: { perm_version: 1 } };
  assert.equal(needsReload(old, d({})), false);
  assert.equal(needsHead(old, d({})), true);
  // Máy chủ cũ (chưa có data_rev): đổi cài đặt vẫn tải lại toàn bộ như trước
  assert.equal(needsReload(old, { perm_version: 1, server_version: '1.0.0-d1.23', settings_rev: 6 }), true);
});
