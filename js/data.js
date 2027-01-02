// Dữ liệu đã tải trên máy: đọc nhanh theo loại, tra theo ID, quyền phía client (chỉ để ẩn/hiện nút),
// danh sách máy phải kiểm kỳ này, việc chờ Trưởng bộ phận (bất thường, bỏ sót, xác nhận ngày)
import { session, todayVN } from './core.js';
import { getRecords, getMeta, queueItems, KEY } from './sync.js';
import { weekMonday, shiftsFrom, currentPeriod, endedPeriods, periodKey, periodSpan, addDaysIso, shiftAt, tplShifts, tplWeekDay, tplOffDay, offDayKind, isPmItem, pmOff, pmPlan, pmDueAt, effItem, judgeItem } from './judge.js';

export { KEY };

// Bộ nhớ tạm giữ LỜI HỨA (promise) của lần đọc, gắn vào đúng bộ nhớ lúc bắt đầu đọc (d1.31): invalidate() chạy giữa lúc đang đọc
// (vd phiếu trước vừa gửi xong — sự kiện cs:sent — đúng lúc quét máy sau) không làm hỏng lần đọc đó. Trước d1.31 lần đọc dở trả
// undefined / ghi vào null → màn "Lỗi trên máy" ((intermediate value) is not iterable, Cannot read properties of null (reading 'set')).
let memo = {};
let bootMeta = null; // Promise<object>
let usersMemo = null; // Promise<Map>

/** Xóa bộ nhớ tạm sau đồng bộ, đăng xuất (lần đọc đang dở vẫn xong với dữ liệu nó đã đọc; lần đọc sau đọc lại từ máy) */
export function invalidate() { memo = {}; bootMeta = null; usersMemo = null; }

/** Đệm một lần đọc: lỗi thì bỏ khỏi bộ nhớ tạm (lần sau đọc lại), không để lỗi treo */
function keep(p, drop) {
  p.catch(drop);
  return p;
}

export function recs(type) {
  const m = memo;
  if (!m[type]) {
    const p = getRecords(type);
    m[type] = keep(p, () => { if (m[type] === p) delete m[type]; });
  }
  return m[type];
}

export async function byId(type, id) {
  if (!id) return null;
  const list = await recs(type);
  const k = KEY[type];
  return list.find((r) => r[k] === id) || null;
}

/** Bản đồ id → bản ghi */
export async function mapOf(type) {
  const k = KEY[type];
  const m = new Map();
  for (const r of await recs(type)) m.set(r[k], r);
  return m;
}

export function boot() {
  if (!bootMeta) {
    const p = getMeta('bootstrap').then((b) => b || {});
    bootMeta = keep(p, () => { if (bootMeta === p) bootMeta = null; });
  }
  return bootMeta;
}

/** Action được phép theo cấp (khối permissions của bootstrap; máy chủ vẫn kiểm lại) */
export function canSync(boot0, action) {
  const p = boot0 && boot0.permissions;
  return !!(p && Array.isArray(p.actions) && p.actions.indexOf(action) >= 0);
}
export async function can(action) { return canSync(await boot(), action); }

export function roleLevel() { return Number(session.user && session.user.role_level) || 0; }
export function isOwner() { return !!(session.user && session.user.is_system_owner && roleLevel() === 4); }

/** Danh bạ người dùng (mã, tên) để hiện người kiểm, người xử lý */
export function users() {
  if (!usersMemo) {
    const p = getMeta('users').then((list) => {
      const map = new Map();
      for (const u of list || []) map.set(u.user_id, u);
      return map;
    });
    usersMemo = keep(p, () => { if (usersMemo === p) usersMemo = null; });
  }
  return usersMemo;
}
export function userName(map, id) {
  const u = map && map.get(id);
  return u ? u.display_name || u.employee_code : (id === 'SYSTEM' ? 'Hệ thống' : '');
}

/** Khu vực phụ trách của người đang đăng nhập ([] = mọi khu vực) */
export function myAreas() {
  const a = session.user && session.user.area_ids;
  if (Array.isArray(a)) return a.filter(Boolean);
  return String(a || '').split(',').map((x) => x.trim()).filter(Boolean);
}
/**
 * Thứ tự thiết bị theo từng hệ (d1.35): Loại (category từ M&E; trống xếp cuối) → tên (số tự nhiên: #2 trước #10) → mã máy.
 * Máy cùng loại khai báo ở M&E vào lúc khác nhau (mã không liền) vẫn đứng liền nhau.
 */
const natColl = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });
export function macCmp(a, b) {
  a = a || {}; b = b || {};
  const ca = String(a.category_vi || a.category_zh || '').trim(), cb = String(b.category_vi || b.category_zh || '').trim();
  if (!ca !== !cb) return ca ? -1 : 1;
  return natColl.compare(ca, cb)
    || natColl.compare(String(a.name_vi || a.name_zh || ''), String(b.name_vi || b.name_zh || ''))
    || natColl.compare(String(a.machine_code || ''), String(b.machine_code || ''));
}

export function inMyAreas(areaId) {
  const mine = myAreas();
  return !mine.length || mine.includes(areaId);
}

export function shifts() { return shiftsFrom(session.settings); }

/** Ngày nghỉ theo lịch của mẫu (mẫu có "Nghỉ theo lịch"): 'WEEKLY' | 'HOLIDAY' | 'TET' | '' */
export function offDay(tpl, iso) { return tplOffDay(tpl, iso, session.settings); }

/* ---------------- Ngày (giờ Việt Nam) ---------------- */

function offsetDays() { return Number(session.settings && session.settings.__today_offset_days) || 0; }
/** Hôm nay theo máy chủ (TEST_TODAY ở THỬ) nếu có, không thì theo đồng hồ máy */
export function today() {
  const off = offsetDays();
  const t = todayVN();
  return off ? addDaysIso(t, off) : t;
}
/** Thời điểm hiện tại (ms) — dời theo ngày của máy chủ ở THỬ */
export function nowMs() { return Date.now() + offsetDays() * 86400000; }
/** Ca đang chạy: {work_date, shift, def: {no,start,end}} */
export function currentShift() {
  const list = shifts();
  const at = shiftAt(new Date(nowMs()), list);
  return { ...at, def: list.find((s) => String(s.no) === at.shift) || null };
}
/** Thứ trong tuần: 1 = Thứ Hai … 7 = Chủ nhật */
export function weekday(iso) {
  const d = new Date(iso + 'T00:00:00Z').getUTCDay();
  return d === 0 ? 7 : d;
}
export function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}
/** Số ngày lượt kiểm giữ trên máy (như syncFromDate_ của máy chủ) */
function syncDays() { return Math.max(7, Number(session.settings && session.settings.runs_sync_days) || 40); }
/** Ngày đầu tiên có lượt kiểm trên máy (cũ hơn thì phải hỏi máy chủ: check.month) */
export function localFrom() {
  return addDaysIso(today(), -syncDays());
}
/** Ghi bù tối đa bao nhiêu ngày (Cấu hình check_backdate_days của máy chủ; máy chủ cũ chưa gửi thì 7) */
export function backdateDays() {
  const n = Number(session.settings && session.settings.check_backdate_days);
  return Number.isFinite(n) && n >= 0 ? Math.min(31, Math.floor(n)) : 7;
}
/** Số ngày xem lại bỏ sót / ngày chưa xác nhận: không quá số ngày lượt kiểm còn trên máy (xa hơn máy không có lượt kiểm → báo bỏ sót sai) */
function lookbackDays() {
  const n = Math.max(1, Math.min(31, Number(session.settings && session.settings.missed_lookback_days) || 7));
  return Math.min(n, syncDays() - 1);
}

/* ---------------- Mẫu, gán máy ---------------- */

/** Hạng mục phiên bản hiện tại của một mẫu, theo thứ tự */
export async function templateItems(templateId) {
  const tpl = await byId('TEMPLATE', templateId);
  return (await recs('TEMPLATE_ITEM')).filter((x) => x.template_id === templateId && (!tpl || Number(x.revision) === Number(tpl.revision)))
    .sort((a, b) => (a.step_no || 0) - (b.step_no || 0));
}

/** Lượt kiểm check.submit còn trong hàng chờ của người này: Map "assignment|period" → mục hàng chờ (mới nhất) */
export async function queuedRuns() {
  const uid = session.user && session.user.user_id;
  const tpls = await mapOf('TEMPLATE');
  const asg = await mapOf('ASSIGNMENT');
  const out = new Map();
  for (const o of await queueItems().catch(() => [])) {
    if (o.action !== 'check.submit' || o.user_id !== uid || o.dataset_epoch !== session.epoch) continue;
    const p = o.payload || {};
    const a = asg.get(p.assignment_id);
    const t = a && tpls.get(a.template_id);
    if (!t) continue;
    out.set(p.assignment_id + '|' + periodKey(t.frequency, p.work_date, t.frequency === 'SHIFT' ? String(p.shift) : ''), o);
  }
  return out;
}

/** Mọi mục check.submit của tôi trong hàng chờ cho một phiếu (máy + kỳ), cũ trước */
export async function queuedRunOps(assignmentId, perKey) {
  const uid = session.user && session.user.user_id;
  const a = (await mapOf('ASSIGNMENT')).get(assignmentId);
  const t = a && (await mapOf('TEMPLATE')).get(a.template_id);
  if (!t) return [];
  return (await queueItems().catch(() => [])).filter((o) => {
    if (o.action !== 'check.submit' || o.user_id !== uid || o.dataset_epoch !== session.epoch) return false;
    const p = o.payload || {};
    return p.assignment_id === assignmentId && periodKey(t.frequency, p.work_date, t.frequency === 'SHIFT' ? String(p.shift) : '') === perKey;
  });
}

/* ---------------- Bảo dưỡng định kỳ trong biểu (d1.25) ---------------- */

/**
 * Lần làm việc bảo dưỡng trên máy: "assignment|item_key" → [{d: work_date, run: run_id}] (lượt máy chủ + bản chờ gửi của tôi).
 * Lượt kiểm giữ trên máy runs_sync_days (40) ngày ≥ PM_CARRY_DAYS (30) nên đủ để biết việc quá hạn đã làm chưa.
 */
const hasResult = (x) => (x.value !== undefined && x.value !== null) || (x.values || []).some((v) => v !== null && v !== undefined) || !!x.choice || x.pass === true || x.pass === false || !!String(x.text || '').trim();
export async function pmDoneIndex() {
  const idx = new Map();
  const add = (aid, key, d, run) => { const k = aid + '|' + key; if (!idx.has(k)) idx.set(k, []); idx.get(k).push({ d: String(d), run }); };
  for (const r of await recs('RUN')) {
    if (r.archived_at) continue;
    for (const x of r.results_json || []) if (x.pm && x.result && x.result !== 'EMPTY') add(r.assignment_id, x.item_key, r.work_date, r.run_id);
  }
  for (const q of (await queuedRuns()).values()) {
    if (queuedStuck(q) || q.state === 'COMMITTED') continue;
    const p = q.payload || {};
    // Mới có ghi chú, chưa có kết quả: chưa phải đã làm (d1.48; như lượt kiểm trên máy chủ)
    for (const x of p.results || []) if (hasResult(x)) add(p.assignment_id, x.item_key, p.work_date, p.run_id);
  }
  return idx;
}

/**
 * Việc bảo dưỡng đến hạn của một gán mẫu tại ngày `day`: [{item, plan, late, overdue, done}] — done = đã làm trong chính lượt runId.
 * Đã làm ở lượt khác (cùng đợt) thì không hiện. items: hạng mục phiên bản hiện tại (có cycle).
 */
export function pmDueFor(tpl, asg, day, idx, items, runId = '') {
  const plan = pmPlan(tpl);
  const out = [];
  for (const it of items) {
    if (!isPmItem(it) || !plan[it.item_key] || pmOff(it, asg.overrides_json)) continue;
    const dates = plan[it.item_key].filter((d) => !asg.start_date || d >= asg.start_date);
    const list = idx.get(asg.assignment_id + '|' + it.item_key) || [];
    const other = list.filter((x) => x.run !== runId).map((x) => x.d);
    const s = pmDueAt(dates, other, day);
    if (!s || s.done) continue; // không có việc, hoặc đã làm ở lượt khác
    const mine = list.some((x) => x.run === runId && x.d === day);
    out.push({ item: it, plan: s.plan, late: s.late, overdue: s.overdue, done: mine });
  }
  return out;
}

/** Lượt kiểm theo "assignment|period" (bản máy chủ) */
async function runIndex() {
  const m = new Map();
  for (const r of await recs('RUN')) m.set(r.assignment_id + '|' + r.period_key, r);
  return m;
}

/** Bản trong hàng chờ máy chủ đã từ chối / xung đột: không còn "chờ gửi" (gửi lại cũng không được) */
export function queuedStuck(q) { return !!q && (q.state === 'REJECTED' || q.state === 'CONFLICT'); }

/**
 * Phiếu đã Lưu trên máy còn chờ gửi mà thiếu hạng mục bắt buộc: máy chủ nhận sẽ là "Kiểm dở" (như evaluateRun_).
 * items: hạng mục kiểm hằng ngày của phiên bản mẫu hiện tại; off: ngày nghỉ theo lịch (phần hằng ngày không bắt buộc).
 * Sửa lượt đã có theo phiên bản mẫu cũ: chỉ xét mục có trong lượt đó
 */
function queuedPartial(q, run, tpl, asg, items, off) {
  if (!q || off) return false;
  const had = run && Number(run.template_revision) !== Number(tpl.revision) ? new Set((run.results_json || []).map((r) => r.item_key)) : null;
  const byKey = new Map((q.payload && q.payload.results || []).map((r) => [r.item_key, r]));
  return items.some((ti) => {
    const x = byKey.get(ti.item_key) || {};
    return ti.required !== false && (!had || had.has(ti.item_key)) && !x.stop && judgeItem(effItem(ti, asg.overrides_json), x).result === 'EMPTY';
  });
}

/**
 * Phiếu còn phải kiểm (ngăn "Chưa kiểm")? Bấm Lưu đủ mục là xong, kể cả đang chờ gửi (d1.61: trước đây phiếu vừa lưu nằm lại
 * trong Chưa kiểm tới khi máy chủ nhận). Còn lại: chưa kiểm, kiểm dở, máy chủ không nhận.
 */
export function stillTodo(st) {
  return st.key === 'LOCAL' ? !!st.partial : ['TODO', 'PARTIAL', 'SENDFAIL'].includes(st.key);
}

/**
 * Trạng thái của một lượt: TODO · OFFDAY (ngày nghỉ theo lịch, chưa kiểm — không phải kiểm) · LOCAL · SENDFAIL · PARTIAL · FAIL · WARN · DONE.
 * Bản trên máy bị máy chủ từ chối (vd phiếu kỳ này đã được kiểm từ máy khác — RUN_EXISTS): có lượt máy chủ thì theo lượt máy chủ
 * (kèm `draft` để nhắc xem Nháp chờ gửi), chưa có thì SENDFAIL (vẫn là chưa kiểm). d1.21: trước đây hiện mãi "Đã lưu trên máy, chờ gửi".
 * partial: bản chờ gửi còn thiếu hạng mục bắt buộc (queuedPartial).
 */
export function runState(run, queued, off = '', partial = false) {
  const stuck = queuedStuck(queued);
  if (queued && queued.state !== 'COMMITTED' && !stuck) {
    const p = queued.payload || {};
    return { key: 'LOCAL', filled: (p.results || []).length, partial };
  }
  if (!run) return stuck ? { key: 'SENDFAIL' } : (off ? { key: 'OFFDAY', kind: off } : { key: 'TODO' });
  const draft = stuck ? queued.state : '';
  if (run.status === 'PARTIAL') return { key: 'PARTIAL', filled: run.filled_count, total: run.total_count, draft };
  if (run.fail_count) return { key: 'FAIL', n: run.fail_count, draft };
  if (run.warn_count) return { key: 'WARN', n: run.warn_count, draft };
  return { key: 'DONE', draft };
}

/**
 * Máy phải kiểm trong kỳ đang chạy (trang chủ): mỗi gán mẫu còn hiệu lực của máy đang dùng, thuộc khu vực phụ trách.
 * Trả [{asg, tpl, mac, area, items, period, run, queued, state, last, hide, sched}]; mẫu theo ca không có ca này → period null.
 * hide (d1.62): phiếu tuần/tháng hôm nay không có việc — 'DONE' đã kiểm xong từ hôm trước, 'LATER' chưa tới ngày hẹn trong tuần.
 * sched: ngày hẹn của phiếu tuần trong tuần này.
 */
export async function dueList({ all = false } = {}) {
  const now = new Date(nowMs());
  const sh = shifts();
  const [tpls, macs, areas, runIdx, queued] = [await mapOf('TEMPLATE'), await mapOf('MACHINE'), await mapOf('AREA'), await runIndex(), await queuedRuns()];
  const dayItems = new Map(); // mẫu → hạng mục kiểm hằng ngày
  const optKeys = new Map(); // mẫu → item_key các hạng mục không bắt buộc (bỏ được theo máy)
  const pmItems = new Map(); // mẫu → hạng mục bảo dưỡng định kỳ (d1.25: không tính vào số hạng mục kiểm)
  for (const ti of await recs('TEMPLATE_ITEM')) {
    const t = tpls.get(ti.template_id);
    if (!t || Number(ti.revision) !== Number(t.revision)) continue;
    if (isPmItem(ti)) { if (!pmItems.has(ti.template_id)) pmItems.set(ti.template_id, []); pmItems.get(ti.template_id).push(ti); continue; }
    if (!dayItems.has(ti.template_id)) dayItems.set(ti.template_id, []);
    dayItems.get(ti.template_id).push(ti);
    if (ti.required === false) { if (!optKeys.has(ti.template_id)) optKeys.set(ti.template_id, new Set()); optKeys.get(ti.template_id).add(ti.item_key); }
  }
  // Số hạng mục của một máy: trừ hạng mục máy này không có (Tiêu chuẩn riêng: off)
  const nItems = (a) => {
    const opt = optKeys.get(a.template_id), ov = a.overrides_json || {};
    return (dayItems.get(a.template_id) || []).length - (opt ? [...opt].filter((k) => ov[k] && ov[k].off === true).length : 0);
  };
  const lastBy = new Map();
  for (const r of await recs('RUN')) {
    const cur = lastBy.get(r.assignment_id);
    if (!cur || String(r.checked_at) > String(cur.checked_at)) lastBy.set(r.assignment_id, r);
  }
  const pmIdx = pmItems.size ? await pmDoneIndex() : null;
  const out = [];
  for (const a of await recs('ASSIGNMENT')) {
    if (!a.active) continue;
    const tpl = tpls.get(a.template_id), mac = macs.get(a.machine_id);
    if (!tpl || !mac || !tpl.active || !mac.active) continue;
    if (!all && !inMyAreas(mac.area_id)) continue;
    const period = currentPeriod(tpl, now, sh);
    const k = period ? a.assignment_id + '|' + period.period_key : '';
    const run = period ? runIdx.get(k) || null : null;
    const q = period ? queued.get(k) || null : null;
    const last = lastBy.get(a.assignment_id) || null;
    const off = period ? offDay(tpl, period.work_date) : '';
    // Bảo dưỡng hôm nay (d1.25): việc đến hạn / quá hạn chưa làm, đã làm trong phiếu kỳ này
    let pm = null;
    if (period && pmItems.has(a.template_id) && (tpl.frequency === 'DAY' || tpl.frequency === 'SHIFT')) {
      const rid = q && !queuedStuck(q) ? q.payload.run_id : run ? run.run_id : '';
      const due = pmDueFor(tpl, a, period.work_date, pmIdx, pmItems.get(a.template_id), rid);
      if (due.length) pm = { n: due.length, done: due.filter((x) => x.done).length, overdue: due.filter((x) => x.overdue && !x.done).length };
    }
    const state = runState(run, q, off, queuedPartial(q, run, tpl, a, dayItems.get(a.template_id) || [], off));
    const sched = period && tpl.frequency === 'WEEK' ? addDaysIso(weekMonday(period.work_date), (tplWeekDay(tpl) || 1) - 1) : '';
    let hide = '';
    if (period && (tpl.frequency === 'WEEK' || tpl.frequency === 'MONTH')) {
      if (state.key === 'TODO' && sched > period.work_date) hide = 'LATER';
      else if (['DONE', 'WARN', 'FAIL'].includes(state.key) && !state.draft && String(run.work_date || '').slice(0, 10) < period.work_date) hide = 'DONE';
    }
    out.push({
      asg: a, tpl, mac, area: areas.get(mac.area_id) || null, items: nItems(a), period, run, queued: q, off, pm, hide, sched,
      state, last: last && (!run || last.run_id !== run.run_id) ? last : null
    });
  }
  out.sort((x, y) => macCmp(x.mac, y.mac) || String(x.tpl.template_code).localeCompare(String(y.tpl.template_code)));
  return out;
}

/**
 * Tóm tắt từng ngày cho lịch tuần của trang chủ (mẫu theo ca và theo ngày, khu vực phụ trách):
 * [{date, due, ok, warn, fail, partial, missed, excused, pending, off}] — pending: kỳ chưa hết, chưa kiểm;
 * off: số kỳ rơi vào ngày nghỉ theo lịch mà không kiểm (không tính phải kiểm, không bỏ sót); offKind: loại ngày nghỉ của ngày
 */
export async function weekSummary(from, days = 7) {
  const sh = shifts();
  const now = nowMs();
  const [tpls, macs, runIdx] = [await mapOf('TEMPLATE'), await mapOf('MACHINE'), await runIndex()];
  const reasons = new Set((await recs('MISSED')).map((m) => m.assignment_id + '|' + m.period_key));
  const queued = await queuedRuns(); // đã Lưu trên máy, chờ gửi: không còn là chưa kiểm / bỏ sót (d1.61)
  const asgs = (await recs('ASSIGNMENT')).filter((a) => {
    const t = tpls.get(a.template_id), m = macs.get(a.machine_id);
    return a.active && t && m && t.active && m.active && inMyAreas(m.area_id) && (t.frequency === 'SHIFT' || t.frequency === 'DAY');
  });
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = addDaysIso(from, i);
    const x = { date: d, due: 0, ok: 0, warn: 0, fail: 0, partial: 0, missed: 0, excused: 0, pending: 0, off: 0, offKind: offDayKind(d, session.settings) };
    for (const a of asgs) {
      if (a.start_date && d < a.start_date) continue;
      const t = tpls.get(a.template_id);
      const off = !!offDay(t, d);
      for (const s of t.frequency === 'SHIFT' ? tplShifts(t, sh) : ['']) {
        const k = a.assignment_id + '|' + periodKey(t.frequency, d, s);
        const r = runIdx.get(k);
        if (off && !r) { x.off++; continue; } // ngày nghỉ: kiểm thì tính, không kiểm thì thôi
        x.due++;
        if (r) {
          if (r.status === 'PARTIAL') x.partial++;
          else if (r.fail_count) x.fail++;
          else if (r.warn_count) x.warn++;
          else x.ok++;
        } else if (queued.has(k) && !queuedStuck(queued.get(k))) continue;
        else if (reasons.has(k)) x.excused++;
        else if (periodSpan(t.frequency, { date: d, last: d }, s, sh).end <= now) x.missed++;
        else x.pending++;
      }
    }
    out.push(x);
  }
  return out;
}

/* ---------------- Việc chờ Trưởng bộ phận ---------------- */

/* ---------------- Chốt tháng (d1.22) ---------------- */

/** Khu vực và các khu vực cha (chốt khu vực cha thì khu vực con cũng chốt — như máy chủ areaChain_) */
export function areaChain(areas, areaId) {
  const out = [];
  let x = String(areaId || '');
  while (x && !out.includes(x)) {
    out.push(x);
    const a = areas.get(x);
    x = a ? String(a.parent_area_id || '') : '';
  }
  return out;
}

/** Dòng chốt đang hiệu lực (status LOCKED) */
export async function activeLocks() {
  return (await recs('MONTH_LOCK')).filter((l) => l.status === 'LOCKED');
}

/** Khu vực của máy trong tháng ym: máy chuyển khu vực sau khi tháng đó chốt thì là khu vực cũ (d1.49; macAreaYm_ của máy chủ). locks: mọi dòng MONTH_LOCK */
function areaOfMonth(locks, ym, areaId, macId) {
  for (const l of macId ? locks : []) {
    const mv = l.ym === ym && l.summary_json ? l.summary_json.mv : null;
    if (mv && mv[macId] !== undefined) return String(mv[macId]);
  }
  return areaId;
}

/** Hàm tra khu vực của máy trong tháng ym (đọc một lần, d1.50): m → area_id */
export async function areaInMonth(ym) {
  const locks = await recs('MONTH_LOCK');
  return (m) => areaOfMonth(locks, ym, m.area_id, m.machine_id);
}

/** Tháng ym đã chốt cho khu vực areaId (macId: của máy này) → dòng chốt (ưu tiên cả nhà máy), không thì null */
export async function monthLock(ym, areaId, macId = '') { return (await lockChecker())(ym, areaId, macId); }

/** Hàm tra nhanh (đọc một lần): (ngày hoặc tháng, khu vực, máy) → dòng chốt | null — dùng khi lọc nhiều dòng (Chờ xử lý) */
export async function lockChecker() {
  const rows = await recs('MONTH_LOCK');
  const ls = rows.filter((l) => l.status === 'LOCKED');
  if (!ls.length) return () => null;
  const areas = await mapOf('AREA');
  return (dateOrYm, areaId, macId = '') => {
    const ym = String(dateOrYm || '').slice(0, 7);
    const m = ls.filter((l) => l.ym === ym);
    if (!m.length) return null;
    const chain = areaChain(areas, areaOfMonth(rows, ym, areaId, macId));
    return m.find((l) => l.area_id === '*') || m.find((l) => chain.includes(String(l.area_id))) || null;
  };
}

/**
 * Lượt kiểm tuần nối hai tháng đã in trong tháng kia rồi tháng đó chốt → dòng chốt: phiếu chỉ xem (d1.49; assertSpillOpen_ của máy chủ).
 * Lượt ghi sau lúc chốt không nằm trong bản đã ký nên vẫn sửa được.
 */
export async function spillLock(run, mac) {
  if (!run || !/^\d{4}-W\d{2}$/.test(String(run.period_key || ''))) return null;
  const mon = weekMonday(run.work_date), own = String(run.work_date).slice(0, 7);
  const ym = [mon.slice(0, 7), addDaysIso(mon, 6).slice(0, 7)].find((x) => x !== own);
  const l = ym ? await monthLock(ym, mac.area_id, mac.machine_id) : null;
  return l && String(run.created_at || '') <= String(l.locked_at || '') ? l : null;
}

/**
 * Chỉ số điện nước ở thời điểm iso (giờ VN) bị khóa khi có tháng đã chốt từ tháng đó trở về sau (cùng khu vực đồng hồ) — tiêu thụ
 * tính theo cả các số sau nó (như máy chủ meterLockAt_). Đồng hồ đổi khu vực sau khi tháng chốt: xét khu vực cũ (d1.51).
 * Trả dòng chốt sớm nhất | null.
 */
export async function meterLockAt(iso, areaId, meterId = '') {
  const ym = String(iso || '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) return null;
  const rows = await recs('MONTH_LOCK');
  const ls = rows.filter((l) => l.status === 'LOCKED' && String(l.ym) >= ym);
  if (!ls.length) return null;
  const areas = await mapOf('AREA');
  return ls.filter((l) => l.area_id === '*' || areaChain(areas, areaOfMonth(rows, l.ym, areaId, meterId)).includes(String(l.area_id))).sort((a, b) => String(a.ym).localeCompare(String(b.ym)))[0] || null;
}

/** Bất thường còn mở thuộc khu vực phụ trách, mới trước (tháng đã chốt: không còn xử lý được, đã in trong hồ sơ → không hiện) */
export async function openAbnormals() {
  const macs = await mapOf('MACHINE');
  const locked = await lockChecker();
  return (await recs('ABNORMAL')).filter((x) => {
    const area = (macs.get(x.machine_id) || {}).area_id;
    return x.status === 'OPEN' && inMyAreas(area) && !locked(x.work_date, area, x.machine_id);
  })
    .sort((a, b) => String(b.reported_at).localeCompare(String(a.reported_at)));
}

/**
 * Kỳ đã qua mà máy chưa kiểm và chưa có lý do (missed_lookback_days ngày gần nhất).
 * Trả [{asg, tpl, mac, period_key, work_date, shift}]
 */
export async function missedPeriods() {
  const days = lookbackDays();
  const sh = shifts();
  const now = nowMs();
  const [tpls, macs, runIdx] = [await mapOf('TEMPLATE'), await mapOf('MACHINE'), await runIndex()];
  const queued = await queuedRuns();
  const reasons = new Set((await recs('MISSED')).map((m) => m.assignment_id + '|' + m.period_key));
  const locked = await lockChecker();
  const out = [];
  for (const a of await recs('ASSIGNMENT')) {
    if (!a.active) continue;
    const tpl = tpls.get(a.template_id), mac = macs.get(a.machine_id);
    if (!tpl || !mac || !tpl.active || !mac.active || !inMyAreas(mac.area_id)) continue;
    for (const p of endedPeriods(tpl, now, days, sh, a.start_date || '')) {
      const k = a.assignment_id + '|' + p.period_key;
      // Phiếu máy chủ đã từ chối không gửi lại được: kỳ đó vẫn là bỏ sót (d1.49)
      if (runIdx.has(k) || reasons.has(k) || (queued.has(k) && !queuedStuck(queued.get(k))) || offDay(tpl, p.work_date)) continue;
      // Tuần nối hai tháng mà tháng trước đã chốt (d1.49): ghi lý do theo ngày cuối tuần, thuộc tháng còn mở
      const wd = [p.work_date, tpl.frequency === 'WEEK' ? p.last : p.work_date].find((d) => !locked(d, mac.area_id, mac.machine_id));
      if (!wd) continue;
      out.push({ asg: a, tpl, mac, ...p, work_date: wd });
    }
  }
  out.sort((x, y) => y.end - x.end || macCmp(x.mac, y.mac));
  return out;
}

/** Ngày có lượt kiểm trong khu vực phụ trách mà chưa xác nhận (missed_lookback_days ngày gần nhất, cả hôm nay) */
export async function unconfirmedDays() {
  const days = lookbackDays();
  const from = addDaysIso(today(), -days);
  const macs = await mapOf('MACHINE');
  const confirms = await recs('DAY_CONFIRM');
  const mine = myAreas();
  // Người phụ trách mọi khu vực xác nhận cả ngày ('*'), hoặc các khu vực còn lại khi một phần đã chốt tháng (d1.49); người có khu vực xác
  // nhận từng khu vực của mình
  const locked = await lockChecker();
  const partYm = new Set((await activeLocks()).map((l) => String(l.ym)));
  const covered = (wd, area, macId) => confirms.some((c) => c.work_date === wd && (c.area_id === '*' || ((mine.length || partYm.has(wd.slice(0, 7))) && confirmCovers(c, area, macId))));
  const by = new Map();
  for (const r of await recs('RUN')) {
    if (r.work_date < from || r.work_date > today()) continue;
    const area = (macs.get(r.machine_id) || {}).area_id || '';
    if (!inMyAreas(area) || covered(r.work_date, area, r.machine_id) || locked(r.work_date, area, r.machine_id)) continue;
    const d = by.get(r.work_date) || { work_date: r.work_date, runs: 0, fail: 0, warn: 0, partial: 0 };
    d.runs++;
    d.fail += r.fail_count || 0;
    d.warn += r.warn_count || 0;
    if (r.status === 'PARTIAL') d.partial++;
    by.set(r.work_date, d);
  }
  return [...by.values()].sort((a, b) => b.work_date.localeCompare(a.work_date));
}

/** Dòng xác nhận ngày c phủ máy macId ở khu vực areaId (máy chuyển khu vực sau khi xác nhận vẫn được phủ, d1.49; confirmCovers_ của máy chủ) */
export function confirmCovers(c, areaId, macId = '') {
  if (c.area_id === '*' || c.area_id === areaId) return true;
  const mv = c.summary_json && c.summary_json.mv;
  return !!macId && Array.isArray(mv) && mv.includes(macId);
}

/** Các dòng xác nhận ngày của máy → lượt kiểm ngày đó khóa sửa (rỗng: chưa xác nhận) */
export async function dayConfirms(workDate, mac) {
  const area = areaOfMonth(await recs('MONTH_LOCK'), String(workDate).slice(0, 7), mac.area_id, mac.machine_id);
  return (await recs('DAY_CONFIRM')).filter((c) => c.work_date === workDate && confirmCovers(c, area, mac.machine_id));
}

/* ---------------- Chuẩn bị năm mới (d1.33) — như yearPrep_ của máy chủ (46_year_prep.js) ---------------- */

export const YEAR_PREP_FROM_MONTH = 11;

/**
 * Năm cần chuẩn bị — năm nay (tháng 1–10), năm sau (từ tháng 11): [{year, off (số ngày lễ/Tết), tet, pm_total (biểu có bảo dưỡng đang dùng, đang gán máy trong khu
 * vực của tôi), pm_missing ([mã biểu chưa có ngày kế hoạch nào trong năm])}]
 */
export async function yearPrep() {
  const t = today();
  const y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7));
  const years = m >= YEAR_PREP_FROM_MONTH ? [y + 1] : [y];
  const st = session.settings || {};
  const off = Array.isArray(st.off_dates_json) ? st.off_dates_json : [];
  const macs = await mapOf('MACHINE');
  const used = new Set((await recs('ASSIGNMENT')).filter((a) => a.active && (macs.get(a.machine_id) || {}).active).map((a) => a.template_id));
  const tpls = (await recs('TEMPLATE')).filter((x) => x.active && used.has(x.template_id));
  const rev = new Map(tpls.map((x) => [x.template_id, Number(x.revision)]));
  const hasPm = new Set((await recs('TEMPLATE_ITEM')).filter((it) => rev.get(it.template_id) === Number(it.revision) && isPmItem(it)).map((it) => it.template_id));
  const pmTpls = tpls.filter((x) => hasPm.has(x.template_id))
    .sort((a, b) => String(a.form_code || a.template_code).localeCompare(String(b.form_code || b.template_code)));
  return years.map((yy) => {
    const ys = String(yy);
    const mine = off.filter((o) => o && String(o.d).slice(0, 4) === ys);
    return {
      year: yy, off: mine.length, tet: mine.some((o) => o.t === 'TET'), pm_total: pmTpls.length,
      pm_missing: pmTpls.filter((x) => { const p = pmPlan(x); return !Object.keys(p).some((k) => p[k].some((d) => d.slice(0, 4) === ys)); })
        .map((x) => String(x.form_code || x.template_code || x.name_vi || ''))
    };
  });
}

/** Việc còn thiếu để chuẩn bị năm: [{year, kind: 'OFF' | 'TET' | 'PM', codes}] — Trưởng bộ phận trở lên (Chờ xử lý) */
export async function yearPrepGaps() {
  if (roleLevel() < 3) return [];
  const out = [];
  for (const x of await yearPrep()) {
    if (!x.off) out.push({ year: x.year, kind: 'OFF', codes: [] });
    else if (!x.tet) out.push({ year: x.year, kind: 'TET', codes: [] });
    if (x.pm_missing.length) out.push({ year: x.year, kind: 'PM', codes: x.pm_missing });
  }
  return out;
}

/** Số việc chờ của Trưởng bộ phận (nút Chờ xử lý) */
export async function pendingCount() {
  if (roleLevel() < 3) return 0;
  const [a, m, d] = [await openAbnormals(), await missedPeriods(), await unconfirmedDays()];
  const { pendingMeterEvents } = await import('./meters.js');
  const { lossPending } = await import('./meter-balance.js');
  return a.length + m.length + d.length + (await pendingMeterEvents()).length + (await lossPending()).length + (await yearPrepGaps()).length;
}
