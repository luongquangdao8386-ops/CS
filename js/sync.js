// Đồng bộ: bootstrap, changes, hàng chờ offline (lấy từ M&E)
import { api, session, idb, ls, uuid, isoNowVN, todayVN, applyEnvTitle } from './core.js';
import { syncBg } from './bg.js';
import { unpackRuns, needsReload, needsHead } from './sync-rules.js';

const STOP_CODES = new Set(['AUTH_REQUIRED', 'SESSION_EXPIRED', 'DATASET_RESET', 'SYSTEM_MAINTENANCE', 'MUST_CHANGE_PIN', 'CLIENT_UPDATE_REQUIRED', 'QUOTA_EXCEEDED']);
/** Không biết thao tác đã ghi hay chưa */
const UNSURE_CODES = new Set(['UNKNOWN_RESULT', 'INTERNAL_ERROR', 'RECOVERY_REQUIRED']);

export async function getMeta(k) { return idb.get('cs_data', 'meta', k).catch(() => null); }
export async function setMeta(k, v) { return idb.put('cs_data', 'meta', k, v); }
export async function getRecords(type) { return (await idb.get('cs_data', 'records', type).catch(() => null)) || []; }

/** Trường "đầu" của bootstrap (quyền, cài đặt, phiên bản…) lưu ở meta bootstrap */
function headOf(d) {
  return {
    user: d.user, settings: d.settings, permissions: d.permissions, env: d.env, server_version: d.server_version,
    released_dot: d.released_dot || 0, settings_rev: d.settings_rev || 0, data_rev: d.data_rev, sync_sig: d.sync_sig, me_link: d.me_link || null
  };
}

async function applyHead(first) {
  session.settings = first.settings || {};
  session.settings.__today_offset_days = todayOffset(first.server_today);
  if (first.user) session.user = { ...(session.user || {}), ...first.user };
  await setMeta('bootstrap', headOf(first));
  await setMeta('users', first.users || []);
  ls.set('env', first.env || '');
  applyEnvTitle(first.env);
  syncBg(first.bg);
}

/**
 * Tải dữ liệu ban đầu theo quyền, chia trang (~1,5 MB mỗi trang). onPage(n) trước mỗi trang (màn chờ hiện tiến độ).
 * page1: trang đầu máy chủ đã gửi kèm phản hồi đăng nhập (auth.login with_bootstrap) → không gọi lại trang đầu.
 */
export async function bootstrap({ onPage, page1 = null } = {}) {
  let pageToken = null, cursor = null, first = null;
  const acc = {};
  for (let guard = 0; guard < 80; guard++) {
    if (onPage) { try { onPage(guard + 1); } catch (e) { /* bỏ qua */ } }
    const r = guard === 0 && page1 && page1.records ? { ok: true, data: page1 }
      : await api('sync.bootstrap', pageToken ? { page_token: pageToken, sync_cursor: cursor, pack: 1 } : { pack: 1 }, { retry: true });
    if (!r.ok) return r;
    if (!first) first = r.data;
    cursor = r.data.sync_cursor;
    for (const [t, list] of Object.entries(r.data.records || {})) {
      if (t === 'RUN') unpackRuns(list, r.data.dict);
      (acc[t] = acc[t] || []).push(...list);
    }
    pageToken = r.data.next_page_token;
    if (!pageToken) break;
  }
  await idb.clear('cs_data', 'records');
  for (const [t, list] of Object.entries(acc)) await idb.put('cs_data', 'records', t, list);
  await applyHead(first);
  await setMeta('cursor', cursor);
  await setMeta('epoch', session.epoch);
  await setMeta('last_sync', isoNowVN());
  return { ok: true, data: first };
}

/**
 * Máy chủ lên phiên bản mới hoặc Quản trị đổi cài đặt (d1.24): chỉ tải lại phần đầu (quyền, cài đặt, người dùng…),
 * giữ nguyên hồ sơ trên máy — trước đây tải lại toàn bộ (~vài chục MB) nên đăng nhập/lưu sau mỗi lần phát hành rất chậm.
 */
export async function refreshHead() {
  const r = await api('sync.bootstrap', { head_only: 1, pack: 1 }, { retry: true });
  if (!r.ok) return r;
  await applyHead(r.data);
  return r;
}

/** Khóa chính theo loại hồ sơ (khớp SYNC_ENTITIES_ của máy chủ) */
export const KEY = {
  AREA: 'area_id', MACHINE: 'machine_id', LIBRARY_ITEM: 'item_id', TEMPLATE: 'template_id', TEMPLATE_ITEM: 'template_item_id',
  ASSIGNMENT: 'assignment_id', RUN: 'run_id', ABNORMAL: 'abnormal_id', MISSED: 'missed_id', DAY_CONFIRM: 'confirm_id', DOCUMENT: 'document_id',
  // Điện nước (d1.7): máy chủ gửi từ Phiên 1, màn điện nước có từ Phiên 2
  METER: 'meter_id', METER_SEGMENT: 'segment_id', METER_READING: 'reading_id', METER_EVENT: 'event_id',
  // Chốt tháng (d1.22)
  MONTH_LOCK: 'lock_id'
};

function keyOf(type, rec) {
  return rec[KEY[type]];
}

/** Độ lệch ngày "hôm nay" của máy chủ (TEST_TODAY ở THỬ, hoặc đồng hồ máy sai) so với máy này */
function todayOffset(serverToday) {
  const re = /^(\d{4})-(\d{2})-(\d{2})/;
  const a = re.exec(todayVN()), b = re.exec(String(serverToday || ''));
  if (!a || !b) return 0;
  return Math.round((Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 86400000);
}

/* Ghi danh sách hồ sơ trên máy lần lượt (đọc–sửa–ghi cả danh sách; hai lượt chồng nhau thì lượt sau xóa mất bản ghi của lượt trước) */
let recChain = Promise.resolve();
function recLock(fn) {
  const r = recChain.then(fn, fn);
  recChain = r.catch(() => {});
  return r;
}

/** Áp một bản ghi máy chủ trả về (sau COMMITTED) vào cache cục bộ */
export async function upsertLocal(type, rec) {
  return recLock(async () => {
    const list = await getRecords(type);
    const id = keyOf(type, rec);
    const i = list.findIndex((x) => keyOf(type, x) === id);
    if (i >= 0) list[i] = rec; else list.push(rec);
    await idb.put('cs_data', 'records', type, list);
  });
}

/**
 * d1.28: thao tác hàng chờ vừa COMMITTED → ghi ngay bản ghi máy chủ trả về vào hồ sơ trên máy (phiếu, bất thường, ảnh, chỉ số).
 * Trước đây phiếu rời hàng chờ mà phải đợi cả lượt đồng bộ xong (gửi hết các phiếu sau + lấy thay đổi) mới có lượt kiểm trên máy
 * → trong lúc đó Hôm nay hiện lại "Chưa kiểm", lấy thay đổi lỗi/chậm thì "Chưa kiểm" tới lần đồng bộ sau.
 * Không đè bản mới hơn (record_version lớn hơn) đã có trên máy.
 */
async function applyCommitted(op, data) {
  if (!data || typeof data !== 'object') return 0;
  const put = [];
  const drop = []; // [type, pred]
  if (op.action === 'check.submit' && data.run && data.run.run_id) {
    put.push(['RUN', data.run]);
    const keep = new Set();
    for (const a of data.abnormals || []) if (a && a.abnormal_id) { put.push(['ABNORMAL', a]); keep.add(a.abnormal_id); }
    // Máy chủ chuyển các bất thường đang mở khác của phiếu này sang Đã hủy (mục hết Không đạt)
    drop.push(['ABNORMAL', (x) => x.run_id === data.run.run_id && x.status === 'OPEN' && !keep.has(x.abnormal_id)]);
  } else if (op.action === 'doc.upload' && data.record && data.record.document_id) put.push(['DOCUMENT', data.record]);
  else if (op.action === 'reading.create' && data.record && data.record.reading_id) put.push(['METER_READING', data.record]);
  if (!put.length) return 0;
  return recLock(async () => {
    let n = 0;
    const types = new Set([...put.map((x) => x[0]), ...drop.map((x) => x[0])]);
    for (const type of types) {
      let list = await getRecords(type);
      let changed = false;
      for (const [, pred] of drop.filter((x) => x[0] === type)) {
        const before = list.length;
        list = list.filter((x) => !pred(x));
        if (list.length !== before) changed = true;
      }
      for (const [, rec] of put.filter((x) => x[0] === type)) {
        if (rec.archived_at) continue;
        const id = keyOf(type, rec);
        const i = list.findIndex((x) => keyOf(type, x) === id);
        if (i >= 0 && Number(list[i].record_version || 0) > Number(rec.record_version || 0)) continue;
        if (i >= 0) list[i] = rec; else list.push(rec);
        changed = true; n++;
      }
      if (changed) await idb.put('cs_data', 'records', type, list);
    }
    return n;
  });
}

/* Báo màn đang mở: có thao tác vừa lưu máy chủ (app.js vẽ lại Hôm nay…) */
function notifySent(n) {
  if (n && typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent('cs:sent', { detail: { n } }));
}

/* Thay đổi máy chủ gửi kèm phản hồi ghi (changes_since): afterCommit dùng thay cho một lượt sync.changes nếu cùng cursor */
let writeChanges = null;
export function noteWriteChanges(since, data) { if (data && Array.isArray(data.changes)) writeChanges = { since: String(since), data }; }
export function takeWriteChanges(cursor) {
  const w = writeChanges;
  writeChanges = null;
  return w && cursor !== null && cursor !== undefined && w.since === String(cursor) ? { ok: true, data: w.data } : null;
}

/* Tải lại toàn bộ dùng chung một lượt (đồng bộ nền + lưu cùng lúc không tải hai lần); hỏng thì 2 phút sau mới thử lại
   (trước đây hỏng giữa chừng → lần đồng bộ nào cũng tải lại từ đầu, chiếm hết đường mạng) */
let reloading = null;
let reloadFail = null;
const RELOAD_RETRY_MS = 120000;

/**
 * Lấy thay đổi theo cursor.
 * first: kết quả sync.changes đã gọi sẵn từ đúng cursor đang lưu (lần hỏi máy chủ khi mở app) → không gọi lại trang đầu.
 */
export async function pullChanges({ first = null, onPage } = {}) {
  let cursor = await getMeta('cursor');
  // Tải lại toàn bộ: báo `applied` để màn xem đang mở vẽ lại (vd mẫu vừa bị xóa hẳn biến mất khỏi Hôm nay)
  const reload = async () => {
    if (reloadFail && Date.now() - reloadFail.at < RELOAD_RETRY_MS) return reloadFail.res;
    if (!reloading) {
      reloading = bootstrap({ onPage }).then((b) => {
        reloadFail = b.ok ? null : { at: Date.now(), res: b };
        return b.ok ? { ...b, applied: 1, reloaded: true } : b;
      }).finally(() => { reloading = null; });
    }
    return reloading;
  };
  if (cursor === null || cursor === undefined) return reload();
  let boot = await getMeta('bootstrap');
  let applied = 0;
  for (let guard = 0; guard < 20; guard++) {
    const r = guard === 0 && first && first.ok ? first : await api('sync.changes', { cursor, limit: 500, pack: 1 }, { retry: true });
    if (!r.ok) return r;
    if (needsReload(boot, r.data)) return reload();
    if (needsHead(boot, r.data)) {
      const h = await refreshHead();
      if (!h.ok) return h;
      boot = await getMeta('bootstrap');
      if (needsReload(boot, h.data)) return reload();
    }
    if (r.data.users) await setMeta('users', r.data.users);
    if (guard === 0) syncBg(r.data.bg);
    const byType = {};
    for (const ch of r.data.changes) (byType[ch.entity_type] = byType[ch.entity_type] || []).push(ch);
    if (byType.RUN && r.data.dict) unpackRuns(byType.RUN.map((ch) => ch.data).filter(Boolean), r.data.dict);
    await recLock(async () => {
      for (const [type, chs] of Object.entries(byType)) {
        const list = await getRecords(type);
        const map = new Map(list.map((x) => [keyOf(type, x), x]));
        for (const ch of chs) {
          if (ch.op === 'TOMBSTONE') map.delete(ch.entity_id); else map.set(ch.entity_id, ch.data);
          applied++;
        }
        await idb.put('cs_data', 'records', type, [...map.values()]);
      }
    });
    cursor = r.data.next_cursor;
    await setMeta('cursor', cursor);
    if (r.data.server_today && session.settings) {
      const off = todayOffset(r.data.server_today);
      if (off !== (session.settings.__today_offset_days || 0)) {
        session.settings.__today_offset_days = off;
        if (boot) { boot.settings = { ...(boot.settings || {}), __today_offset_days: off }; await setMeta('bootstrap', boot); }
      }
    }
    if (!r.data.has_more) break;
  }
  await setMeta('last_sync', isoNowVN());
  return { ok: true, applied };
}

/* ---------------- Hàng chờ offline ---------------- */

/**
 * Thêm một thao tác vào hàng chờ (chỉ action loại offline: check.submit, doc.upload).
 * parent_id: hồ sơ cha (vd phiếu của ảnh) — thao tác của một phiếu đi tuần tự; mục trước bị từ chối/xung đột thì mục sau chờ.
 * chain: thao tác sửa nối tiếp trên cùng hồ sơ — expected_version tính tiếp từ mục trước trong hàng chờ (mỗi lần ghi +1)
 *   và được chỉnh lại theo record_version máy chủ trả về khi gửi.
 * merge(oldPayload, newPayload): gộp vào mục cùng action, cùng hồ sơ còn Chờ gửi chưa gửi lần nào (một lần lưu = một mục).
 */
export async function enqueue(action, payload, { entity_type = '', entity_id = '', expected_version = 0, parent_id = '', chain = false, merge = null } = {}) {
  const uid = session.user ? session.user.user_id : null;
  const mine = (await queueItems()).filter((o) => o.user_id === uid && o.dataset_epoch === session.epoch);
  if (merge && entity_id) {
    const same = mine.filter((o) => o.action === action && o.entity_id === entity_id);
    const last = same[same.length - 1];
    const later = last && mine.some((o) => o.seq > last.seq && (o.entity_id === entity_id || o.parent_id === entity_id));
    if (last && last.state === 'QUEUED' && !last.attempts && !later) {
      last.payload = merge(last.payload, payload);
      last.local_updated_at = isoNowVN();
      await idb.put('cs_data', 'queue', last.operation_id, last);
      return last;
    }
  }
  if (chain && entity_id) {
    const prev = mine.filter((o) => o.entity_id === entity_id && o.chain && o.state !== 'REJECTED' && o.state !== 'CONFLICT');
    if (prev.length) expected_version = Number(prev[prev.length - 1].expected_version || 0) + 1;
  }
  const op = {
    operation_id: uuid(), action, entity_type, entity_id, expected_version, payload, local_created_at: isoNowVN(),
    user_id: uid, dataset_epoch: session.epoch, state: 'QUEUED', attempts: 0, last_code: null,
    seq: Date.now() + (mine.length ? 0.001 * mine.length : 0), parent_id, chain: !!chain
  };
  await idb.put('cs_data', 'queue', op.operation_id, op);
  return op;
}

/** Thao tác của tôi đang chờ gửi cho một hồ sơ (theo entity_id hoặc parent_id) */
export async function queuedFor(id) {
  const uid = session.user ? session.user.user_id : null;
  return (await queueItems()).filter((o) => o.user_id === uid && o.dataset_epoch === session.epoch && (o.entity_id === id || o.parent_id === id));
}

export async function queueItems() {
  return (await idb.all('cs_data', 'queue')).map((x) => x.value).sort((a, b) => a.seq - b.seq);
}

export async function doneItems() {
  return (await idb.all('cs_data', 'done')).map((x) => x.value).sort((a, b) => a.seq - b.seq);
}

const DONE_KEEP_DAYS = 7;
const DONE_KEEP_MAX = 50;

/** Mục đã lưu máy chủ của người đang đăng nhập (mới nhất trước), để CM-04 hiện nhãn "Đã lưu máy chủ" */
export async function recentDone() {
  const uid = session.user && session.user.user_id;
  return (await doneItems().catch(() => [])).filter((o) => o.user_id === uid && o.dataset_epoch === session.epoch)
    .sort((a, b) => String(b.committed_at).localeCompare(String(a.committed_at)));
}

async function markDone(op, res) {
  const p = op.payload || {};
  // Bản ghi máy chủ vào hồ sơ trên máy trước khi rời hàng chờ: không có lúc nào phiếu vừa gửi thành "Chưa kiểm"
  await applyCommitted(op, res && res.data).catch((e) => console.warn('applyCommitted', e));
  op.state = 'COMMITTED';
  op.last_code = res.code;
  op.result = res.data || null;
  op.committed_at = isoNowVN();
  // Máy chủ đã giữ nội dung: bỏ ảnh/tệp (base64) khỏi bản lưu trên máy, chỉ giữ cỡ và số ảnh để hiển thị
  op.size_kb = Math.ceil(JSON.stringify(p).length / 1024);
  op.photo_n = (p.mime_type && /^image\//.test(p.mime_type) ? 1 : 0) + (Array.isArray(p.photos) ? p.photos.length : 0);
  op.payload = Object.fromEntries(Object.entries(p).filter(([k]) => !/_b64$/.test(k)));
  await idb.put('cs_data', 'done', op.operation_id, op);
  await idb.del('cs_data', 'queue', op.operation_id);
  await pruneDone();
  notifySent(1);
}

/** Giữ tối đa DONE_KEEP_MAX mục trong DONE_KEEP_DAYS ngày gần nhất */
async function pruneDone() {
  const all = await doneItems().catch(() => []);
  const cutoff = new Date(Date.now() - DONE_KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  const keep = new Set(all.filter((o) => String(o.committed_at || '').slice(0, 10) >= cutoff)
    .sort((a, b) => String(b.committed_at).localeCompare(String(a.committed_at))).slice(0, DONE_KEEP_MAX).map((o) => o.operation_id));
  for (const o of all) {
    if (!keep.has(o.operation_id)) { await idb.del('cs_data', 'done', o.operation_id).catch(() => {}); continue; }
    // Mục gửi từ bản cũ còn giữ ảnh: bỏ ảnh
    const p = o.payload || {};
    if (Object.keys(p).some((k) => /_b64$/.test(k))) {
      await idb.put('cs_data', 'done', o.operation_id, { ...o, payload: Object.fromEntries(Object.entries(p).filter(([k]) => !/_b64$/.test(k))) }).catch(() => {});
    }
  }
}

/* Gửi gộp (d1.26): nhiều thao tác một lượt gọi sync.pushMany — mỗi lượt gọi Apps Script mất 2–8 giây dù gửi ít hay nhiều */
const PUSH_MANY_MAX = 20;
const PUSH_MANY_BYTES = 1500000;
const PUSH_SMALL_BYTES = 60000; // thao tác "chưa rõ" nhỏ (phiếu, chỉ số) gửi lại thẳng trong gói; ảnh thì hỏi trạng thái trước
let pushManyOff = false; // máy chủ cũ chưa có sync.pushMany → gửi từng thao tác như trước

function opBody(op) {
  return { action: op.action, operation_id: op.operation_id, entity_type: op.entity_type, entity_id: op.entity_id, expected_version: op.expected_version, payload: op.payload, local_created_at: op.local_created_at };
}
function isUnknown(op) { return op.state === 'UNKNOWN' || op.last_code === 'UNKNOWN_RESULT'; }

/**
 * Gửi hàng chờ theo thứ tự, gộp nhiều thao tác một lượt gọi (sync.pushMany). Dừng khi gặp lỗi phiên/epoch/bảo trì/mạng.
 * Trả {sent, committed, stopped_code}
 */
export async function flushQueue(onProgress) {
  const uid = session.user && session.user.user_id;
  let sent = 0, committed = 0;
  const lastVer = new Map();
  const tried = new Set(); // mỗi thao tác gửi tối đa một lần trong một lượt
  // Kết quả một thao tác: null = đi tiếp; object = dừng cả lượt
  const settle = async (op, res, wasUnknown, stuck) => {
    sent++;
    if (res.ok && res.state === 'COMMITTED') {
      if (op.chain && typeof res.record_version === 'number') lastVer.set(op.entity_id, res.record_version);
      await markDone(op, res); committed++; return null;
    }
    op.last_code = res.code;
    if (UNSURE_CODES.has(res.code) || res.code === 'NETWORK_ERROR' || res.code === 'SERVER_BUSY') {
      // Lỗi máy chủ giữa chừng cũng có thể đã ghi: giữ UNKNOWN, lần sau hỏi trạng thái/gửi lại cùng mã thao tác (3.3)
      op.state = res.code === 'NETWORK_ERROR' || res.code === 'SERVER_BUSY' ? (wasUnknown ? 'UNKNOWN' : 'QUEUED') : 'UNKNOWN';
      await idb.put('cs_data', 'queue', op.operation_id, op);
      return { stopped_code: res.code };
    }
    if (STOP_CODES.has(res.code) || res.code === 'REAUTH_REQUIRED') {
      op.state = 'QUEUED';
      await idb.put('cs_data', 'queue', op.operation_id, op);
      return { stopped_code: res.code, response: res };
    }
    op.state = res.code === 'VERSION_CONFLICT' ? 'CONFLICT' : 'REJECTED';
    if (op.entity_id) stuck.add(op.entity_id);
    if (op.parent_id) stuck.add(op.parent_id);
    op.errors = res.errors || [];
    if (res.code === 'VERSION_CONFLICT') op.conflict = res.data || null; // bản máy chủ để màn Xử lý xung đột so sánh
    op.rejected_at = isoNowVN();
    await idb.put('cs_data', 'queue', op.operation_id, op);
    return null;
  };
  const begin = async (op) => {
    // Sửa nối tiếp: chưa gửi lần nào thì lấy phiên bản máy chủ vừa trả về cho hồ sơ này
    if (op.chain && !op.attempts && lastVer.has(op.entity_id)) op.expected_version = lastVer.get(op.entity_id);
    op.prev_state = op.state;
    op.state = 'SENDING'; op.attempts++;
    tried.add(op.operation_id);
    await idb.put('cs_data', 'queue', op.operation_id, op);
    if (onProgress) onProgress(op);
  };
  // Thao tác trong gói mà máy chủ chưa chạy tới: trả về như trước khi gửi, lượt sau gửi lại
  const undo = async (op) => {
    op.state = op.prev_state || 'QUEUED'; op.attempts = Math.max(0, op.attempts - 1);
    tried.delete(op.operation_id);
    await idb.put('cs_data', 'queue', op.operation_id, op);
  };
  const done = (stop) => ({ sent, committed, stopped_code: stop ? stop.stopped_code : null, ...(stop && stop.response ? { response: stop.response } : {}) });

  for (let pass = 0; pass < 500; pass++) {
    const all = (await queueItems()).filter((o) => o.user_id === uid && o.dataset_epoch === session.epoch);
    // Hồ sơ có mục bị từ chối/xung đột: các mục sau của cùng hồ sơ chờ người dùng xử lý (5.1.1 mục 2)
    const stuck = new Set();
    for (const o of all) if (o.state === 'REJECTED' || o.state === 'CONFLICT') { if (o.entity_id) stuck.add(o.entity_id); if (o.parent_id) stuck.add(o.parent_id); }
    const batch = [];
    const ents = new Set();
    let bytes = 0, single = null;
    for (const op of all) {
      if (op.state === 'REJECTED' || op.state === 'CONFLICT' || tried.has(op.operation_id)) continue;
      const keys = [op.entity_id, op.parent_id].filter(Boolean);
      if (keys.some((k) => stuck.has(k))) {
        if (!op.blocked) { op.blocked = true; await idb.put('cs_data', 'queue', op.operation_id, op); }
        continue;
      }
      if (op.blocked) op.blocked = false;
      const size = JSON.stringify(op.payload || {}).length;
      if (pushManyOff || (isUnknown(op) && size > PUSH_SMALL_BYTES)) { if (!batch.length) single = op; break; }
      // Hai thao tác cùng hồ sơ không chung một gói (phiên bản của mục sau tính theo kết quả mục trước)
      if (op.entity_id && ents.has(op.entity_id)) break;
      if (batch.length && (batch.length >= PUSH_MANY_MAX || bytes + size > PUSH_MANY_BYTES)) break;
      batch.push(op); bytes += size;
      if (op.entity_id) ents.add(op.entity_id);
    }
    if (!single && !batch.length) break;

    if (single) {
      const op = single;
      const wasUnknown = isUnknown(op);
      await begin(op);
      if (wasUnknown) {
        // Chưa rõ lần trước đã ghi chưa: hỏi máy chủ trước, gửi lại cùng mã thao tác nếu chưa COMMITTED
        const st = await api('sync.getOperationStatus', { operation_id: op.operation_id }, { retry: true });
        if (st.ok && st.data.state === 'COMMITTED') {
          if (op.chain && typeof st.data.record_version === 'number') lastVer.set(op.entity_id, st.data.record_version);
          await markDone(op, { code: 'DUPLICATE_OPERATION', data: st.data.result }); committed++; continue;
        }
        if (!st.ok && (st.code === 'NETWORK_ERROR' || st.code === 'SERVER_BUSY')) {
          op.state = 'UNKNOWN';
          await idb.put('cs_data', 'queue', op.operation_id, op);
          return done({ stopped_code: st.code });
        }
      }
      const res = await api('sync.push', { op: opBody(op) }, { timeoutMs: 55000, write: true, operation_id: op.operation_id, expected_version: op.expected_version });
      const stop = await settle(op, res, wasUnknown, stuck);
      if (stop) return done(stop);
      continue;
    }

    const unknownIds = new Set(batch.filter(isUnknown).map((o) => o.operation_id));
    for (const op of batch) await begin(op);
    const since = await getMeta('cursor');
    const payload = { ops: batch.map(opBody), pack: 1 };
    if (since !== null && since !== undefined) payload.changes_since = Number(since);
    const res = await api('sync.pushMany', payload, { timeoutMs: 90000 });
    if (!res.ok && (res.code === 'FORBIDDEN' || res.code === 'FEATURE_NOT_ENABLED')) {
      // Máy chủ chưa cập nhật Code.gs: gửi từng thao tác như bản cũ
      pushManyOff = true;
      for (const op of batch) await undo(op);
      continue;
    }
    if (!res.ok) {
      if (STOP_CODES.has(res.code) || res.code === 'REAUTH_REQUIRED') {
        // Bị chặn trước khi chạy (phiên, bảo trì…): chưa ghi gì
        for (const op of batch) await undo(op);
        return done({ stopped_code: res.code, response: res });
      }
      // Mất mạng/hết giờ/lỗi máy chủ giữa chừng: có thể đã ghi một phần → mọi mục thành "chưa rõ", lần sau gửi lại cùng mã thao tác
      for (const op of batch) {
        op.state = 'UNKNOWN'; op.last_code = 'UNKNOWN_RESULT';
        await idb.put('cs_data', 'queue', op.operation_id, op);
      }
      return done({ stopped_code: res.code === 'NETWORK_ERROR' ? 'NETWORK_ERROR' : 'UNKNOWN_RESULT' });
    }
    if (res.data && res.data.changes && since !== null && since !== undefined) noteWriteChanges(since, res.data.changes);
    const results = (res.data && Array.isArray(res.data.results)) ? res.data.results : [];
    if (!results.length) { for (const op of batch) await undo(op); return done({ stopped_code: 'UNKNOWN_RESULT' }); }
    let stop = null;
    for (let i = 0; i < batch.length; i++) {
      const op = batch[i];
      if (i >= results.length || stop) { await undo(op); continue; }
      stop = await settle(op, results[i], unknownIds.has(op.operation_id), stuck);
    }
    if (stop) return done(stop);
  }
  return done(null);
}

/**
 * Nháp thế hệ dữ liệu cũ (máy chủ đã Xóa sạch/khôi phục, hoặc trang đổi máy chủ): không gửi được nữa, màn Nháp chờ gửi
 * báo "Tự xóa sau N ngày" → xóa thật khi quá `days` ngày (tính từ lúc tạo). Trả số mục đã xóa.
 */
export async function pruneOldEpochDrafts(days = 30) {
  if (!session.epoch) return 0;
  const cutoff = Date.now() - days * 864e5;
  let n = 0;
  for (const o of await queueItems().catch(() => [])) {
    if (o.dataset_epoch === session.epoch) continue;
    const t = Date.parse(o.rejected_at || o.local_created_at || '') || 0;
    if (t && t < cutoff) { await idb.del('cs_data', 'queue', o.operation_id).catch(() => {}); n++; }
  }
  return n;
}

/** Xuất dự phòng: nháp + hàng chờ ra file JSON */
/** Xóa một nháp khỏi hàng chờ (người dùng xác nhận hai lần ở CM-04) */
export async function deleteQueued(operationId) {
  await idb.del('cs_data', 'queue', operationId);
}

/**
 * Lưu lại một phiếu có bản cũ bị từ chối/xung đột (d1.21): bỏ các bản cũ đó (bản mới thay thế),
 * ảnh đang chờ theo bản cũ chuyển sang phiếu mới (newId) và gửi lại từ đầu.
 */
export async function supersedeStuck(ops, newId) {
  const ids = new Set(ops.map((o) => o.entity_id).filter(Boolean));
  for (const o of ops) await idb.del('cs_data', 'queue', o.operation_id);
  for (const o of await queueItems()) {
    if (o.action !== 'doc.upload' || !ids.has(o.parent_id)) continue;
    o.parent_id = newId;
    o.payload = { ...(o.payload || {}), entity_id: newId };
    o.blocked = false;
    if (o.state === 'REJECTED' || o.state === 'CONFLICT') Object.assign(o, { state: 'QUEUED', attempts: 0, last_code: null, errors: [] });
    await idb.put('cs_data', 'queue', o.operation_id, o);
  }
}

/** Đặt lại một mục Lỗi gửi để gửi lại ở lần đồng bộ tới */
export async function requeue(operationId) {
  const op = await idb.get('cs_data', 'queue', operationId);
  if (!op) return;
  op.state = op.last_code === 'UNKNOWN_RESULT' ? 'UNKNOWN' : 'QUEUED';
  await idb.put('cs_data', 'queue', operationId, op);
}

/**
 * Xung đột của thao tác sửa nối tiếp → "Sửa tiếp trên bản máy chủ":
 * gửi lại đúng thay đổi của tôi trên phiên bản máy chủ hiện tại; các mục sau của phiếu nối tiếp theo phiên bản mới.
 */
export async function rebaseQueued(operationId, serverVersion) {
  const op = await idb.get('cs_data', 'queue', operationId);
  if (!op) return null;
  Object.assign(op, { expected_version: Number(serverVersion) || 0, state: 'QUEUED', last_code: null, errors: [], conflict: null, blocked: false, attempts: 0 });
  await idb.put('cs_data', 'queue', operationId, op);
  return op;
}

export async function exportBackup() {
  const data = { app: 'Checksheet', exported_at: isoNowVN(), queue: await queueItems(), done: await doneItems() };
  return new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
}
