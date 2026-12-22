// Điện nước trên máy (d1.8, Phiên 2): đồng hồ, chỉ số (bản máy chủ + bản chờ gửi của tôi), giai đoạn; đến hạn đọc theo tần suất
// của từng đồng hồ; số trước và tiêu thụ tạm khi nhập. Khớp máy chủ 31_meters.js / 32_meter_period.js (chốt kỳ B1 lấy từ M&E):
// mốc = 00:00 giờ Việt Nam của ngày đầu kỳ (ngày / Thứ Hai / ngày 1), số chốt = lần đọc hợp lệ đầu tiên trong W giờ sau mốc
// (meter_boundary_window_hours, mặc định 24). Đọc theo ca: mỗi ca của Cấu hình giờ ca một lần. Tính tiêu thụ theo số nguyên phần nghìn.
import { session } from './core.js';
import { recs, inMyAreas, nowMs, today, shifts } from './data.js';
import { queueItems } from './sync.js';
import { addDaysIso, shiftAt, periodSpan } from './judge.js';

export const UTILITY_TYPES = ['ELECTRICITY', 'WATER'];
export const UNIT = { ELECTRICITY: 'kWh', WATER: 'm³' };
export const READ_FREQS = ['SHIFT', 'DAY', 'WEEK', 'MONTH'];
/** Ảnh đồng hồ tối đa mỗi lần đọc (tùy chọn) */
export const MAX_READ_PHOTOS = 3;

const ms = (iso) => { const t = Date.parse(iso || ''); return Number.isNaN(t) ? null : t; };
const pad2 = (n) => String(n).padStart(2, '0');

/** Cửa sổ chốt kỳ W (giờ, 1–24) */
export function windowHours() {
  const w = Number(session.settings && session.settings.meter_boundary_window_hours);
  return w >= 1 && w <= 24 ? Math.floor(w) : 24;
}
/** Giờ người đọc tự sửa/hủy chỉ số của mình */
export function selfEditHours() {
  const h = Number(session.settings && session.settings.reading_self_edit_hours);
  return h >= 1 ? h : 24;
}

/** 00:00 giờ Việt Nam của ngày iso (ms) */
export const boundaryMs = (iso) => Date.parse(iso + 'T00:00:00+07:00');

/** Thời điểm ms → "YYYY-MM-DDTHH:MM" giờ Việt Nam (ô datetime-local) */
export function vnLocal(t) {
  const d = new Date(t + 7 * 3600000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}
/** "YYYY-MM-DDTHH:MM" (giờ Việt Nam) → ISO có múi giờ +07:00; sai → '' */
export function fromVnLocal(v) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(v || '')) ? `${v}:00+07:00` : '';
}

/** Kiểu kỳ chốt theo tần suất đọc: theo ca/ngày → ngày; tuần → Thứ Hai–Chủ nhật; tháng → tháng (như meterPeriodType_) */
export function periodType(m) {
  const f = m && m.read_freq;
  return f === 'WEEK' ? 'WEEK' : (f === 'MONTH' ? 'MONTH' : 'DAY');
}

/** Kỳ chứa ngày d: [đầu, cuối] */
export function periodOf(type, d) {
  if (type === 'WEEK') {
    const wd = new Date(d + 'T00:00:00Z').getUTCDay() || 7;
    const mon = addDaysIso(d, 1 - wd);
    return [mon, addDaysIso(mon, 6)];
  }
  if (type === 'MONTH') {
    const y = Number(d.slice(0, 4)), mo = Number(d.slice(5, 7));
    return [d.slice(0, 8) + '01', d.slice(0, 8) + pad2(new Date(Date.UTC(y, mo, 0)).getUTCDate())];
  }
  return [d, d];
}

/** (mới − trước) × hệ số theo phần nghìn (không lệch số lẻ) */
export function useOf(prev, next, mult) {
  const d = Math.round(Number(next) * 1000) - Math.round(Number(prev) * 1000);
  return Math.round((d * Math.round(Number(mult) * 1000)) / 1000) / 1000;
}

/** Giai đoạn chứa thời điểm t: [start_at, end_at); null nếu trước giai đoạn đầu (như segmentAt_) */
export function segmentAt(segs, t) {
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i];
    const st = ms(s.start_at);
    if (st === null || t >= st) {
      const en = ms(s.end_at);
      if (en !== null && t >= en) return null;
      return s;
    }
  }
  return null;
}

/** Hệ số đang dùng: giai đoạn hiện tại, không có thì hệ số của đồng hồ */
export function curMultiplier(m, segs) {
  const s = segs && segs.length ? segs[segs.length - 1] : null;
  return s && s.multiplier !== '' && s.multiplier !== null && s.multiplier !== undefined ? Number(s.multiplier) : Number(m.multiplier || 1);
}

/** Hệ số của giai đoạn chứa thời điểm t (nhập bù trước lần đổi hệ số, d1.51); ngoài mọi giai đoạn: hệ số giai đoạn đầu / đang dùng */
export function multiplierAt(m, segs, t) {
  const s = segs.length ? segmentAt(segs, t) || (t < ms(segs[0].start_at) ? segs[0] : null) : null;
  return curMultiplier(m, s ? [s] : segs);
}

/** Lần đọc dùng được để tính: hợp lệ trên máy chủ, hoặc đang chờ gửi của tôi */
export const usable = (r) => r.status === 'VALID' || r._local;
/** Số ước lượng cho ngày nghỉ không đọc đồng hồ (d1.36) */
export const isEst = (r) => !!r && (r.estimated === true || r.estimated === 'TRUE' || r.estimated === 'true');

/**
 * Lần đọc dùng được gần nhất trước (hoặc đúng) thời điểm t, cùng giai đoạn với t (đồng hồ thay/đặt lại giữa chừng không trừ chéo).
 * except: reading_id bỏ qua (đang sửa chính nó).
 */
export function lastValidBefore(reads, segs, t = Infinity, except = '') {
  const seg = Number.isFinite(t) && segs && segs.length ? segmentAt(segs, t) : null;
  let best = null;
  for (const r of reads) {
    if (!usable(r) || r.reading_id === except) continue;
    const x = ms(r.measured_at);
    if (x === null || x > t) continue;
    if (seg && r.meter_segment_id && r.meter_segment_id !== seg.segment_id) continue;
    // Cùng lúc sự kiện: số mở của đồng hồ mới (giai đoạn sau) là số mới nhất, không phải số chốt đồng hồ cũ
    if (!best || x > ms(best.measured_at) || (x === ms(best.measured_at) && r.reading_kind === 'SEGMENT_OPENING')) best = r;
  }
  return best;
}
/** Lần đọc dùng được kế tiếp sau thời điểm t (nhập bù xen giữa: số mới không được lớn hơn số sau) */
export function firstValidAfter(reads, segs, t, except = '') {
  const seg = segs && segs.length ? segmentAt(segs, t) : null;
  let best = null;
  for (const r of reads) {
    if (!usable(r) || r.reading_id === except) continue;
    const x = ms(r.measured_at);
    if (x === null || x <= t) continue;
    if (seg && r.meter_segment_id && r.meter_segment_id !== seg.segment_id) continue;
    if (!best || x < ms(best.measured_at)) best = r;
  }
  return best;
}

/**
 * Trạng thái đọc ở mốc hiện tại của đồng hồ:
 *  - FIRST: chưa có lần đọc nào (lần đầu là mốc gốc) → cần đọc
 *  - DUE: còn trong cửa sổ đọc, chưa đọc → cần đọc;  DONE: đã có số trong cửa sổ
 *  - MISSED: quá cửa sổ mà chưa đọc (kỳ này sẽ thiếu số; mốc kế tiếp `next`)
 *  - IDLE: đọc theo ca mà giờ này không thuộc ca nào
 * Trả {state, from, to, next?, shift?}. Đọc theo ca: cửa sổ = giờ ca đang chạy; ngày/tuần/tháng: [mốc, mốc + W giờ).
 */
export function readingDue(m, reads, now = nowMs()) {
  const ok = reads.filter(usable);
  // Số ước lượng (d1.36) không phải lần đọc đồng hồ → không tính là đã đọc trong cửa sổ
  const real = ok.filter((r) => !isEst(r));
  if (m.read_freq === 'SHIFT') {
    const sh = shifts();
    const at = shiftAt(new Date(now), sh);
    if (!at.shift) return { state: ok.length ? 'IDLE' : 'FIRST' };
    const span = periodSpan('SHIFT', { date: at.work_date }, at.shift, sh);
    const hit = real.some((r) => { const t = ms(r.measured_at); return t !== null && t >= span.start && t < span.end; });
    return { state: hit ? 'DONE' : (ok.length ? 'DUE' : 'FIRST'), from: span.start, to: span.end, shift: at.shift, work_date: at.work_date };
  }
  const type = periodType(m);
  const [a, b] = periodOf(type, today());
  const from = boundaryMs(a), to = from + windowHours() * 3600000;
  const next = addDaysIso(b, 1);
  if (!ok.length) return { state: 'FIRST', from, to, next };
  const hit = real.some((r) => { const t = ms(r.measured_at); return t !== null && t >= from && t < to; });
  if (hit) return { state: 'DONE', from, to, next };
  return { state: now < to ? 'DUE' : 'MISSED', from, to, next };
}
/** Cần đọc ngay (đếm ở trang chủ, Kiểm tra hôm nay) */
export const needsRead = (d) => !!d && (d.state === 'DUE' || d.state === 'FIRST');

/** Chỉ số reading.create của tôi còn trong hàng chờ (chưa bị từ chối/xung đột) */
async function queuedReadings() {
  const uid = session.user && session.user.user_id;
  return (await queueItems().catch(() => [])).filter((o) => o.action === 'reading.create' && o.user_id === uid && o.dataset_epoch === session.epoch &&
    o.state !== 'REJECTED' && o.state !== 'CONFLICT');
}

/**
 * Dữ liệu điện nước trên máy: {meters (đồng hồ chưa xóa, theo loại rồi mã), byId, segsBy (giai đoạn theo thứ tự), readsBy (chỉ số
 * máy chủ + chờ gửi, cũ → mới), ops (thao tác chờ gửi)}. Chỉ số chờ gửi: status VALID tạm, _local = true.
 */
export async function meterData() {
  const meters = (await recs('METER')).filter((m) => !m.archived_at)
    .sort((a, b) => String(a.utility_type).localeCompare(String(b.utility_type)) || String(a.meter_code).localeCompare(String(b.meter_code)));
  const byId = new Map(meters.map((m) => [m.meter_id, m]));
  const segsBy = new Map();
  for (const s of await recs('METER_SEGMENT')) {
    if (s.archived_at) continue;
    if (!segsBy.has(s.meter_id)) segsBy.set(s.meter_id, []);
    segsBy.get(s.meter_id).push(s);
  }
  for (const l of segsBy.values()) l.sort((a, b) => Number(a.seq_no) - Number(b.seq_no));
  const readsBy = new Map();
  const seen = new Set();
  const add = (r) => { if (!readsBy.has(r.meter_id)) readsBy.set(r.meter_id, []); readsBy.get(r.meter_id).push(r); seen.add(r.reading_id); };
  for (const r of await recs('METER_READING')) if (!r.archived_at) add(r);
  const ops = await queuedReadings();
  for (const o of ops) {
    const p = o.payload || {};
    if (seen.has(p.reading_id)) continue;
    add({ ...p, status: 'VALID', reading_kind: 'REGULAR', _local: true, _op: o.operation_id, _state: o.state, reading_user_id: o.user_id, created_at: o.local_created_at });
  }
  for (const l of readsBy.values()) l.sort((a, b) => (ms(a.measured_at) - ms(b.measured_at)) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
  // d1.51: giai đoạn đầu bắt đầu đúng lúc của mốc gốc (segsFromBaseline_ của máy chủ); chỉ số chờ gửi thuộc giai đoạn chứa lúc đọc
  for (const [mid, segs] of segsBy) {
    const reads = readsBy.get(mid) || [];
    const b = baselineOf(reads, segs);
    if (b && ms(b.measured_at) !== ms(segs[0].start_at)) segs[0] = { ...segs[0], start_at: b.measured_at };
    for (const r of reads) if (r._local) r.meter_segment_id = (segmentAt(segs, ms(r.measured_at)) || {}).segment_id || '';
  }
  const eventsBy = new Map();
  for (const e of await recs('METER_EVENT')) {
    if (e.archived_at) continue;
    if (!eventsBy.has(e.meter_id)) eventsBy.set(e.meter_id, []);
    eventsBy.get(e.meter_id).push(e);
  }
  for (const l of eventsBy.values()) l.sort((a, b) => (ms(b.event_at) - ms(a.event_at)) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return { meters, byId, segsBy, readsBy, eventsBy, ops };
}

/** Sự kiện đồng hồ (thay / đặt lại / đổi hệ số) chờ duyệt của đồng hồ thuộc khu vực phụ trách: [{e, m}] cũ trước */
export async function pendingMeterEvents(data = null) {
  const d = data || await meterData();
  const out = [];
  for (const [mid, list] of d.eventsBy) {
    const m = d.byId.get(mid);
    if (!m || !inMyAreas(m.area_id)) continue;
    for (const e of list) if (e.status === 'PENDING_APPROVAL') out.push({ e, m });
  }
  return out.sort((a, b) => String(a.e.created_at || '').localeCompare(String(b.e.created_at || '')));
}

/** Mốc gốc của giai đoạn đầu (số mở không do sự kiện): chỉ số sớm hơn nó thành mốc gốc mới, số không lớn hơn nó (như planReading_) */
export function baselineOf(reads, segs) {
  const s = segs && segs.length ? segs[0] : null;
  if (!s) return null;
  const b = reads.find((r) => !r._local && r.meter_segment_id === s.segment_id && r.reading_kind === 'SEGMENT_OPENING' && r.status !== 'VOID');
  return b && !b.event_id ? b : null;
}

/**
 * Đồng hồ đang dùng thuộc khu vực phụ trách kèm trạng thái đọc (trang chủ, Kiểm tra hôm nay):
 * [{m, due, last}] theo khu vực rồi mã.
 */
export async function meterDueList(data = null) {
  const d = data || await meterData();
  const now = nowMs();
  return d.meters.filter((m) => m.active !== false && inMyAreas(m.area_id)).map((m) => {
    const reads = d.readsBy.get(m.meter_id) || [];
    return { m, due: readingDue(m, reads, now), last: lastValidBefore(reads, null) };
  });
}

/** Thời điểm ms → chữ "dd/mm HH:MM" giờ Việt Nam */
export function shortVn(t) {
  const s = vnLocal(t);
  return `${s.slice(8, 10)}/${s.slice(5, 7)} ${s.slice(11, 16)}`;
}

export { ms as timeMs };
