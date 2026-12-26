// Đánh giá Đạt / Cần chú ý / Không đạt, chữ tiêu chuẩn, ca và kỳ kiểm — cùng quy tắc với máy chủ (server/src/17_judge.js;
// tests/server/judge.test.mjs so hai bản trên cùng bộ ví dụ). App dùng để tô màu ngay khi gõ; máy chủ đánh giá lại khi lưu.

export const STD_FIELDS = ['unit', 'std_type', 'std_min', 'std_max', 'std_nominal', 'std_tol_pct', 'warn_lo', 'warn_hi', 'choices_json', 'extra_json', 'std_text_vi', 'std_text_zh'];
const STD_LIMITS = ['std_min', 'std_max', 'std_nominal', 'std_tol_pct', 'warn_lo', 'warn_hi'];
const ITEM_COPY =['item_key', 'template_item_id', 'step_no', 'group_key', 'name_vi', 'name_zh', 'input_type', 'how_vi', 'how_zh', 'required', 'photo_on_fail', 'i18n_meta', 'cycle'];
export const DEFAULT_SHIFTS = [{ no: 1, start: '06:00', end: '14:00' }, { no: 2, start: '14:00', end: '22:00' }, { no: 3, start: '22:00', end: '06:00' }];

export function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Hạng mục hiệu lực của một máy: hạng mục của mẫu + tiêu chuẩn riêng (overrides theo item_key).
 * off = máy này không có hạng mục (chỉ khi hạng mục không bắt buộc; mẫu đổi sang bắt buộc thì hạng mục hiện lại).
 */
export function effItem(ti, overrides) {
  const o = {};
  ITEM_COPY.concat(STD_FIELDS).forEach((f) => { o[f] = ti[f] === undefined ? null : ti[f]; });
  const ov = overrides && ti.item_key ? overrides[ti.item_key] : null;
  if (ov && typeof ov === 'object') {
    let own = false;
    STD_FIELDS.forEach((f) => { if (ov[f] !== undefined && ov[f] !== null && ov[f] !== '') { o[f] = ov[f]; own = true; } });
    // Tiêu chuẩn riêng là trọn bộ: giới hạn, ngưỡng Cần chú ý để trống ở máy = không có (không lấy ngưỡng của mẫu)
    if (ov.std_type) STD_LIMITS.forEach((f) => { o[f] = ov[f] === undefined || ov[f] === '' ? null : ov[f]; });
    if (own) o.overridden = true;
    if (ov.off === true && ti.required === false) o.off = true;
  }
  return o;
}

/** Hạng mục theo tiêu chuẩn lưu trong kết quả r của lượt kiểm: mục đã chấm giữ tiêu chuẩn lúc kiểm (d1.48; như storedItem_ của máy chủ) */
export function storedItem(ti, r) {
  const o = {}, std = r.std || {};
  ITEM_COPY.forEach((f) => { o[f] = ti[f] === undefined ? null : ti[f]; });
  STD_FIELDS.forEach((f) => { o[f] = std[f] === undefined ? null : std[f]; });
  if (r.overridden) o.overridden = true;
  return o;
}
/** Mục của lượt đã có dùng tiêu chuẩn lưu trong lượt: đã có kết quả, hoặc phiếu theo phiên bản mẫu cũ (oldRev) */
export function keepStd(r, oldRev) { return !!r && !!r.std && (!!oldRev || (!!r.result && r.result !== 'EMPTY')); }

/** Hạng mục bị bỏ ở máy này mà các lượt kiểm không có kết quả cho nó → không hiện (bảng tháng, báo cáo) */
export function offSkip(it, runs) {
  if (!it.off) return false;
  return !(runs || []).some((r) => (r.results_json || []).some((x) => x.item_key === it.item_key && x.result && x.result !== 'EMPTY'));
}

/** Hạng mục số còn Không đặt mà mỗi máy phải đặt số (cờ need_std của mẫu); it = hạng mục hiệu lực của máy hoặc của mẫu */
export function needStd(it) {
  return (it.input_type === 'NUMBER' || it.input_type === 'THREE_PHASE') && (it.std_type || 'NONE') === 'NONE' && !!(it.extra_json && it.extra_json.need_std);
}

export function stdBounds(it) {
  const min = numOrNull(it.std_min), max = numOrNull(it.std_max);
  switch (it.std_type) {
    case 'RANGE': return { min, max };
    case 'MAX': return { min: null, max };
    case 'MIN': return { min, max: null };
    case 'TOL': {
      const nom = numOrNull(it.std_nominal), t = numOrNull(it.std_tol_pct);
      if (nom === null || t === null) return { min: null, max: null };
      const d = Math.abs(nom) * t / 100;
      return { min: Math.round((nom - d) * 1e6) / 1e6, max: Math.round((nom + d) * 1e6) / 1e6 };
    }
    default: return { min: null, max: null };
  }
}

function judgeNum(it, v) {
  const n = numOrNull(v);
  if (n === null) return 'EMPTY';
  const b = stdBounds(it);
  if (b.min !== null && n < b.min) return 'FAIL';
  if (b.max !== null && n > b.max) return 'FAIL';
  const wl = numOrNull(it.warn_lo), wh = numOrNull(it.warn_hi);
  if ((wl !== null && n <= wl) || (wh !== null && n >= wh)) return 'WARN';
  return 'OK';
}

export function imbalancePct(vals) {
  const avg = (vals[0] + vals[1] + vals[2]) / 3;
  if (!(avg > 0)) return 0;
  const dev = Math.max(Math.abs(vals[0] - avg), Math.abs(vals[1] - avg), Math.abs(vals[2] - avg));
  return Math.round(dev / avg * 1000) / 10;
}

/** input: {value, values:[R,S,T], choice, pass, text} → {result: OK|WARN|FAIL|EMPTY, imb?} */
export function judgeItem(it, input = {}) {
  switch (it.input_type) {
    case 'NUMBER': return { result: judgeNum(it, input.value) };
    case 'THREE_PHASE': {
      const raw = Array.isArray(input.values) ? input.values : [];
      const vals = [0, 1, 2].map((i) => numOrNull(raw[i]));
      if (vals.some((x) => x === null)) return { result: 'EMPTY' };
      const ex = it.extra_json || {};
      let imbMax = numOrNull(ex.imb_max);
      const imbWarn = numOrNull(ex.imb_warn);
      if (imbMax === null) imbMax = 10;
      const imb = imbalancePct(vals);
      const per = vals.map((x) => judgeNum(it, x));
      if (per.includes('FAIL') || imb > imbMax) return { result: 'FAIL', imb };
      if (per.includes('WARN') || (imbWarn !== null && imb >= imbWarn)) return { result: 'WARN', imb };
      return { result: 'OK', imb };
    }
    case 'CHOICE': {
      const c = (Array.isArray(it.choices_json) ? it.choices_json : []).find((x) => x && x.code === input.choice);
      return { result: c ? (['OK', 'WARN', 'FAIL'].includes(c.result) ? c.result : 'OK') : 'EMPTY' };
    }
    case 'PASS_FAIL':
      if (input.pass === true) return { result: 'OK' };
      if (input.pass === false) return { result: 'FAIL' };
      return { result: 'EMPTY' };
    case 'TEXT':
      return { result: String(input.text || '').trim() ? 'OK' : 'EMPTY' };
    default:
      return { result: 'EMPTY' };
  }
}

/** Số kiểu Việt: phần lẻ dấu phẩy, tối đa 3 chữ số lẻ */
export function fmtNumVi(n) {
  if (n === null || n === undefined || n === '' || !Number.isFinite(Number(n))) return '';
  // Số đã gõ in đủ chữ số lẻ (0,00125 không thành 0,001 — d1.50); số tính ra dài hơn 9 số lẻ (10/3, 380 × 0,93) làm tròn 3 số
  const v = Number(n);
  let t = Number(v.toFixed(9));
  if (Math.abs(v - t) > 1e-12 * Math.max(1, Math.abs(v))) t = Math.round(v * 1000) / 1000;
  let s = String(t);
  if (/e-/.test(s)) s = t.toFixed(9).replace(/0+$/, '');
  return s.replace('.', ',');
}

/**
 * Tên ngắn trong ô bảng tháng: chữ cuối của tên (≤ 6 ký tự). Hai người trùng chữ cuối → thêm chữ đầu của chữ liền trước ("V.Nam", "H.Nam"),
 * vẫn trùng → thêm số. list = [[mã, tên đầy đủ]]; trả {mã: tên ngắn} — như shortNames_ của máy chủ (d1.50)
 */
export function shortNames(list) {
  const name = {}, group = {}, out = {}, used = {};
  list.forEach((x) => { name[x[0]] = String(x[1] || '').trim().split(/\s+/); });
  const ids = Object.keys(name).sort();
  const last = (id) => name[id][name[id].length - 1].slice(0, 6);
  ids.forEach((id) => { group[last(id)] = (group[last(id)] || 0) + 1; });
  ids.forEach((id) => {
    const w = name[id];
    let s = last(id);
    if (s && group[s] > 1 && w.length > 1) s = (w[w.length - 2][0].toUpperCase() + '.' + s).slice(0, 6);
    let t = s;
    for (let k = 2; t && used[t]; k++) t = s.slice(0, 5) + k;
    out[id] = t;
    if (t) used[t] = true;
  });
  return out;
}

/** Số điền lại vào ô nhập: đủ chữ số lẻ như đã gõ (d1.48: trước đây làm tròn 3 số lẻ, mở phiếu/mẫu ra lưu lại là số bị đổi) */
export function numInput(n) {
  if (n === null || n === undefined || n === '' || !Number.isFinite(Number(n))) return '';
  let s = String(Number(n));
  if (/e-/.test(s)) s = Number(n).toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
  return s.replace('.', ',');
}

/** Chữ tiêu chuẩn. lang: 'vi' | 'zh' */
export function stdText(it, lang = 'vi') {
  const u = it.unit ? ' ' + it.unit : '';
  const b = stdBounds(it);
  let t = '';
  switch (it.std_type) {
    case 'RANGE': t = `${fmtNumVi(b.min)} – ${fmtNumVi(b.max)}${u}`; break;
    case 'MAX': t = `≤ ${fmtNumVi(b.max)}${u}`; break;
    case 'MIN': t = `≥ ${fmtNumVi(b.min)}${u}`; break;
    case 'TOL': t = `${fmtNumVi(it.std_nominal)}${u} ± ${fmtNumVi(it.std_tol_pct)} % (${fmtNumVi(b.min)} – ${fmtNumVi(b.max)}${u})`; break;
    default: t = '';
  }
  const custom = String((lang === 'zh' ? (it.std_text_zh || it.std_text_vi) : (it.std_text_vi || it.std_text_zh)) || '').trim();
  if (it.input_type === 'THREE_PHASE') {
    // Không đặt giới hạn mỗi pha: dùng chữ tiêu chuẩn (vd. "Theo định mức tủ") trước ngưỡng lệch pha
    const ex = it.extra_json || {};
    const imbMax = numOrNull(ex.imb_max);
    const imb = fmtNumVi(imbMax === null ? 10 : imbMax) + ' %';
    const head = t ? t + (lang === 'zh' ? '（每相）' : ' mỗi pha') : custom;
    t = head ? head + (lang === 'zh' ? '，不平衡 ≤ ' : ', lệch ≤ ') + imb : (lang === 'zh' ? '不平衡 ≤ ' : 'Lệch ≤ ') + imb;
  } else if (it.input_type === 'CHOICE') {
    const cs = Array.isArray(it.choices_json) ? it.choices_json : [];
    // Ghi ký hiệu như biểu (✓ ✗ △ ○ ● B): tiêu chuẩn là chữ của biểu, không phải danh sách lựa chọn Đạt
    if (custom && cs.some((c) => c && c.sym)) return custom;
    t = cs.filter((c) => c && c.result === 'OK').map((c) => (lang === 'zh' ? (c.zh || c.vi) : (c.vi || c.zh))).join(' / ');
  }
  if (it.input_type === 'PASS_FAIL' || it.input_type === 'TEXT' || !t) return custom || t;
  return t;
}

/** Ngưỡng Cần chú ý dạng chữ: "≥ 55", "≤ 6,2 / ≥ 7,8", "lệch ≥ 8 %" ('' khi không có) */
export function warnText(it) {
  const wl = numOrNull(it.warn_lo), wh = numOrNull(it.warn_hi);
  const parts = [];
  if (wl !== null) parts.push('≤ ' + fmtNumVi(wl));
  if (wh !== null) parts.push('≥ ' + fmtNumVi(wh));
  if (it.input_type === 'THREE_PHASE') {
    const iw = numOrNull((it.extra_json || {}).imb_warn);
    if (iw !== null) parts.push('lệch ≥ ' + fmtNumVi(iw) + ' %');
  }
  return parts.join(' / ');
}

/* ---------------- Ca và kỳ kiểm ---------------- */

export function hhmmMin(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h > 23 || mi > 59 ? null : h * 60 + mi;
}

export function shiftsOk(list) {
  if (!Array.isArray(list) || !list.length || list.length > 4) return false;
  const seen = {};
  return list.every((s) => {
    if (!s || seen[s.no] || ![1, 2, 3, 4].includes(Number(s.no))) return false;
    seen[s.no] = true;
    const a = hhmmMin(s.start), b = hhmmMin(s.end);
    return a !== null && b !== null && a !== b;
  });
}

export function shiftsFrom(settings) {
  const s = settings && settings.shifts_json;
  return (shiftsOk(s) ? s : DEFAULT_SHIFTS).slice().sort((a, b) => Number(a.no) - Number(b.no));
}

/** Ca của mẫu theo ca còn trong giờ ca đang cài — như tplShifts_ của máy chủ */
export function tplShifts(tpl, shifts) {
  const have = new Set((shifts || []).map((s) => String(s.no)));
  return String((tpl && tpl.shifts) || '').split(',').map((x) => x.trim()).filter((x, i, a) => x && have.has(x) && a.indexOf(x) === i);
}

export function addDaysIso(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function isoWeekKey(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const y = d.getUTCFullYear();
  const w = Math.ceil(((d - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return y + '-W' + (w < 10 ? '0' : '') + w;
}

/** Bản ghi thuộc bảng tháng ym? — như inMonthPer_ của máy chủ: theo ngày làm việc; tuần nối hai tháng thuộc cả hai tháng (d1.46) */
export function inMonthPer(r, ym) {
  const wd = String(r.work_date || '').slice(0, 10);
  if (wd.slice(0, 7) === ym) return true;
  if (!wd || !/^\d{4}-W\d{2}$/.test(String(r.period_key || ''))) return false;
  const mon = weekMonday(wd);
  return mon.slice(0, 7) === ym || addDaysIso(mon, 6).slice(0, 7) === ym;
}
/** Thứ Hai của tuần có ngày iso */
export function weekMonday(iso) { return addDaysIso(iso, 1 - (new Date(iso + 'T00:00:00Z').getUTCDay() || 7)); }

/* Lịch ngày nghỉ (d1.11) — như offCal_/offDayKind_/tplOffDay_ của máy chủ. settings: off_weekdays "7" (1 = Thứ Hai … 7 = Chủ nhật),
 * off_dates_json [{d:'2027-01-01', t:'HOLIDAY'|'TET'}]. Thiếu cài đặt (máy chủ cũ) = không có ngày nghỉ. */
export const OFF_DATE_KINDS = ['HOLIDAY', 'TET'];
let offMemo = null;

export function offCal(settings) {
  const wdRaw = settings ? settings.off_weekdays : '', dRaw = settings ? settings.off_dates_json : [];
  const sig = String(wdRaw === null || wdRaw === undefined ? '' : wdRaw) + '|' + JSON.stringify(dRaw || []);
  if (offMemo && offMemo.sig === sig) return offMemo.cal;
  const cal = { wd: {}, dates: {} };
  String(wdRaw === null || wdRaw === undefined ? '' : wdRaw).split(',').forEach((x) => {
    const n = Number(String(x).trim());
    if (n >= 1 && n <= 7 && Math.floor(n) === n) cal.wd[n] = true;
  });
  (Array.isArray(dRaw) ? dRaw : []).forEach((o) => {
    if (o && /^\d{4}-\d{2}-\d{2}$/.test(String(o.d)) && OFF_DATE_KINDS.includes(o.t)) cal.dates[String(o.d)] = o.t;
  });
  offMemo = { sig, cal };
  return cal;
}

/** Loại ngày nghỉ: 'TET' | 'HOLIDAY' | 'WEEKLY' | '' (ngày làm việc); lễ/Tết ưu tiên hơn nghỉ hằng tuần */
export function offDayKind(iso, settings) {
  const cal = offCal(settings);
  if (cal.dates[iso]) return cal.dates[iso];
  const d = new Date(iso + 'T00:00:00Z').getUTCDay() || 7;
  return cal.wd[d] ? 'WEEKLY' : '';
}

/** Ngày nghỉ của mẫu: chỉ mẫu theo ca / theo ngày có "Nghỉ theo lịch" (off_days) */
export function tplOffDay(tpl, iso, settings) {
  if (!tpl || tpl.off_days !== true || (tpl.frequency !== 'DAY' && tpl.frequency !== 'SHIFT')) return '';
  return offDayKind(iso, settings);
}

/* Bảo dưỡng định kỳ trong biểu (d1.25) — như isPmItem_/pmPlan_/pmDueAt_/pmOccur_ của máy chủ (17_judge.js) */
export const PM_CYCLES = ['W', 'M', 'Q', 'H', 'Y'];
export const PM_CARRY_DAYS = 30;
export function isPmItem(it) { return !!it && PM_CYCLES.includes(String(it.cycle || '')); }
/** Việc bảo dưỡng máy này không có (bỏ ở Tiêu chuẩn riêng, d1.48): không đến hạn, không vào kế hoạch */
export function pmOff(ti, overrides) { const ov = overrides && overrides[ti.item_key]; return !!(ov && ov.off === true && ti.required === false); }
function pmDays(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }

/** Lịch bảo dưỡng của mẫu: {item_key: [ngày tăng dần]} */
export function pmPlan(tpl) {
  let p = tpl ? tpl.plan_json : null;
  if (typeof p === 'string') { try { p = p ? JSON.parse(p) : null; } catch (e) { p = null; } }
  const items = p && typeof p === 'object' && p.items && typeof p.items === 'object' ? p.items : {};
  const out = {};
  for (const k of Object.keys(items)) {
    const a = (Array.isArray(items[k]) ? items[k] : []).map(String).filter((d, i, arr) => /^\d{4}-\d{2}-\d{2}$/.test(d) && arr.indexOf(d) === i);
    a.sort();
    if (a.length) out[k] = a;
  }
  return out;
}

/** Việc bảo dưỡng của một hạng mục tại ngày day → {plan, overdue, late, done} | null */
export function pmDueAt(dates, doneDates, day, carry = PM_CARRY_DAYS) {
  let p = null;
  for (let i = 0; i < (dates || []).length && dates[i] <= day; i++) p = dates[i];
  if (!p) return null;
  let done = null;
  for (const d of doneDates || []) if (d >= p && d <= day && (!done || d < done)) done = d;
  if (done && done < day) return null;
  const late = pmDays(p, day);
  if (!done && late > carry) return null;
  return { plan: p, overdue: p < day, late, done };
}

/** Kế hoạch – thực hiện của một hạng mục → [{plan, done, status DONE|LATE|MISSED|OVERDUE|DUE|PLANNED, late}] */
export function pmOccur(dates, done, today) {
  return (dates || []).map((p, i) => {
    const next = dates[i + 1] || null;
    const hit = (done || []).find((x) => x.d >= p && (!next || x.d < next)) || null;
    let st;
    if (hit) st = hit.d === p ? 'DONE' : 'LATE';
    else if (p > today) st = 'PLANNED';
    else if (p === today) st = 'DUE';
    else st = next && next <= today ? 'MISSED' : 'OVERDUE';
    return { plan: p, done: hit, status: st, late: hit ? pmDays(p, hit.d) : 0 };
  });
}

export function periodKey(freq, workDate, shift) {
  if (freq === 'SHIFT') return workDate + '#' + shift;
  if (freq === 'DAY') return workDate;
  if (freq === 'WEEK') return isoWeekKey(workDate);
  if (freq === 'MONTH') return workDate.slice(0, 7);
  return '';
}

const p2 = (n) => String(n).padStart(2, '0');

/** Chỉ làm một ca, không qua nửa đêm ("Ca ngày", d1.62) */
export function dayOnly(shifts) {
  return shifts.length === 1 && hhmmMin(shifts[0].start) < hhmmMin(shifts[0].end);
}

/**
 * Phút bắt đầu ngày làm việc: lúc vào ca đầu tiên; chỉ làm một ca ngày thì từ 0 giờ (d1.62: đến sớm kiểm trước giờ vào ca không bị tính
 * sang hôm trước) — như dayStart_ của máy chủ
 */
function dayStartMin(shifts) { return dayOnly(shifts) ? 0 : hhmmMin(shifts[0].start); }

/** Ngày hẹn của mẫu theo tuần (1 = Thứ Hai … 7 = Chủ nhật; 0 = chưa đặt, coi như Thứ Hai) — như tplWeekDay_ của máy chủ */
export function tplWeekDay(tpl) {
  let p = tpl ? tpl.plan_json : null;
  if (typeof p === 'string') { try { p = p ? JSON.parse(p) : null; } catch (e) { p = null; } }
  const n = p && typeof p === 'object' ? Number(p.week_day) : 0;
  return Number.isInteger(n) && n >= 1 && n <= 7 ? n : 0;
}

/** Ngày làm việc và ca của một thời điểm (ngày làm việc bắt đầu theo dayStartMin) */
export function shiftAt(date, shifts) {
  const t = new Date((date instanceof Date ? date.getTime() : Date.parse(date)) + 7 * 3600 * 1000);
  const iso = `${t.getUTCFullYear()}-${p2(t.getUTCMonth() + 1)}-${p2(t.getUTCDate())}`;
  const min = t.getUTCHours() * 60 + t.getUTCMinutes();
  const dayStart = dayStartMin(shifts);
  const workDate = min >= dayStart ? iso : addDaysIso(iso, -1);
  let no = '';
  for (const s of shifts) {
    const a = hhmmMin(s.start), b = hhmmMin(s.end);
    const inS = a < b ? (min >= a && min < b) : (min >= a || min < b);
    if (inS) { no = String(s.no); break; }
  }
  return { work_date: workDate, shift: no };
}

/** Các kỳ (cột) của bảng tháng — như monthPeriods_ của máy chủ */
export function monthPeriods(freq, ym, shift) {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = [];
  for (let d = 1; d <= n; d++) days.push(`${ym}-${p2(d)}`);
  if (freq === 'SHIFT' || freq === 'DAY') return days.map((iso, i) => ({ key: periodKey(freq, iso, shift), label: String(i + 1), date: iso, last: iso }));
  if (freq === 'WEEK') {
    const out = [], seen = {};
    days.forEach((iso) => {
      const k = isoWeekKey(iso);
      if (seen[k]) { seen[k].last = iso; return; }
      seen[k] = { key: k, label: 'W' + k.slice(-2), date: iso, last: iso };
      out.push(seen[k]);
    });
    return out;
  }
  return [{ key: ym, label: `${ym.slice(5, 7)}/${ym.slice(0, 4)}`, date: days[0], last: days[n - 1] }];
}

const vnMs = (iso, min) => Date.parse(iso + 'T00:00:00+07:00') + min * 60000;

/** Mốc bắt đầu/kết thúc (ms) của một kỳ — như periodSpan_ của máy chủ */
export function periodSpan(freq, per, shift, shifts) {
  const dayStart = dayStartMin(shifts);
  if (freq === 'SHIFT') {
    const s = shifts.find((x) => String(x.no) === String(shift)) || shifts[0];
    const a = hhmmMin(s.start), b = hhmmMin(s.end);
    const startDate = a < dayStart ? addDaysIso(per.date, 1) : per.date;
    const endDate = b <= a ? addDaysIso(startDate, 1) : startDate;
    return { start: vnMs(startDate, a), end: vnMs(endDate, b) };
  }
  if (freq === 'DAY') return { start: vnMs(per.date, dayStart), end: vnMs(addDaysIso(per.date, 1), dayStart) };
  if (freq === 'WEEK') {
    const wd = new Date(per.date + 'T00:00:00Z').getUTCDay() || 7;
    const mon = addDaysIso(per.date, 1 - wd);
    return { start: vnMs(mon, dayStart), end: vnMs(addDaysIso(mon, 7), dayStart) };
  }
  return { start: vnMs(per.date, dayStart), end: vnMs(addDaysIso(per.last, 1), dayStart) };
}

/**
 * Kỳ hiện tại của một mẫu tại thời điểm `now`: {period_key, work_date, shift} hoặc null khi mẫu theo ca mà giờ này
 * không thuộc ca nào của mẫu (vd mẫu chỉ ca 1, đang ca 2).
 */
export function currentPeriod(tpl, now, shifts) {
  const at = shiftAt(now, shifts);
  if (tpl.frequency === 'SHIFT') {
    const allowed = tplShifts(tpl, shifts);
    if (!at.shift || !allowed.includes(at.shift)) return null;
    return { period_key: periodKey('SHIFT', at.work_date, at.shift), work_date: at.work_date, shift: at.shift };
  }
  return { period_key: periodKey(tpl.frequency, at.work_date, ''), work_date: at.work_date, shift: '' };
}

/** Kỳ ngay trước kỳ đang chạy và các kỳ đã kết thúc trong `days` ngày gần nhất (để tính máy bỏ sót) */
export function endedPeriods(tpl, nowMs, days, shifts, startDate = '') {
  const out = [];
  const today = shiftAt(new Date(nowMs), shifts).work_date;
  const seen = new Set();
  for (let i = days; i >= 0; i--) {
    const d = addDaysIso(today, -i);
    if (startDate && d < startDate) continue;
    const list = tpl.frequency === 'SHIFT' ? tplShifts(tpl, shifts) : [''];
    for (const sh of list) {
      const key = periodKey(tpl.frequency, d, sh);
      if (seen.has(key)) continue;
      seen.add(key);
      const per = tpl.frequency === 'WEEK' ? { date: d, last: d } : tpl.frequency === 'MONTH' ? { date: d.slice(0, 8) + '01', last: lastOfMonth(d) } : { date: d, last: d };
      const sp = periodSpan(tpl.frequency, per, sh, shifts);
      if (sp.end <= nowMs && sp.end > nowMs - (days + 1) * 86400000) out.push({ period_key: key, work_date: tpl.frequency === 'SHIFT' || tpl.frequency === 'DAY' ? d : per.date, last: lastDay(tpl.frequency, d), shift: sh, end: sp.end });
    }
  }
  return out;
}

/** Ngày cuối của kỳ chứa ngày d (tuần: Chủ nhật, tháng: ngày cuối tháng) — ghi bù biểu tuần/tháng tính hạn theo ngày này (d1.48) */
function lastDay(freq, d) {
  if (freq === 'WEEK') return addDaysIso(d, 7 - (new Date(d + 'T00:00:00Z').getUTCDay() || 7));
  return freq === 'MONTH' ? lastOfMonth(d) : d;
}
function lastOfMonth(iso) {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7));
  return `${iso.slice(0, 7)}-${p2(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
}
