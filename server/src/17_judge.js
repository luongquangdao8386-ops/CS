/* 17_judge: tiêu chuẩn hiệu lực (mẫu + tiêu chuẩn riêng theo máy), đánh giá Đạt / Cần chú ý / Không đạt, ca và kỳ kiểm.
 * App có bản cùng quy tắc ở js/judge.js (tests/server/judge.test.mjs so hai bản trên cùng bộ ví dụ). */

/** Trường tiêu chuẩn được ghi đè theo từng máy (Assignments.overrides_json, khóa theo item_key) */
var STD_FIELDS_ = ['unit', 'std_type', 'std_min', 'std_max', 'std_nominal', 'std_tol_pct', 'warn_lo', 'warn_hi', 'choices_json', 'extra_json', 'std_text_vi', 'std_text_zh'];
var STD_LIMIT_FIELDS_ = ['std_min', 'std_max', 'std_nominal', 'std_tol_pct', 'warn_lo', 'warn_hi'];
var ITEM_COPY_FIELDS_ =['item_key', 'template_item_id', 'step_no', 'group_key', 'name_vi', 'name_zh', 'input_type', 'how_vi', 'how_zh', 'required', 'photo_on_fail', 'cycle'];

function numOrNull_(v) {
  if (v === null || v === undefined || v === '') return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}

/**
 * Hạng mục hiệu lực của một máy: hạng mục của mẫu + tiêu chuẩn riêng (nếu có).
 * off = máy này không có hạng mục (chỉ khi hạng mục không bắt buộc; mẫu đổi sang bắt buộc thì hạng mục hiện lại).
 */
function effItem_(ti, overrides) {
  var o = {};
  ITEM_COPY_FIELDS_.concat(STD_FIELDS_).forEach(function (f) { o[f] = ti[f] === undefined ? null : ti[f]; });
  var ov = overrides && ti.item_key ? overrides[ti.item_key] : null;
  if (ov && typeof ov === 'object') {
    var own = false;
    STD_FIELDS_.forEach(function (f) { if (ov[f] !== undefined && ov[f] !== null && ov[f] !== '') { o[f] = ov[f]; own = true; } });
    // Tiêu chuẩn riêng là trọn bộ: giới hạn, ngưỡng Cần chú ý để trống ở máy = không có (không lấy ngưỡng của mẫu)
    if (ov.std_type) STD_LIMIT_FIELDS_.forEach(function (f) { o[f] = ov[f] === undefined || ov[f] === '' ? null : ov[f]; });
    if (own) o.overridden = true;
    if (ov.off === true && ti.required === false) o.off = true;
  }
  return o;
}

/**
 * Hạng mục theo tiêu chuẩn lưu trong kết quả r của lượt kiểm (d1.48): mục đã chấm giữ tiêu chuẩn lúc kiểm, đổi tiêu chuẩn riêng / mẫu sau đó
 * rồi có người ghi thêm vào phiếu thì không chấm lại. Cùng quy tắc với js/judge.js storedItem.
 */
function storedItem_(ti, r) {
  var o = {}, std = (r && r.std) || {};
  ITEM_COPY_FIELDS_.forEach(function (f) { o[f] = ti[f] === undefined ? null : ti[f]; });
  STD_FIELDS_.forEach(function (f) { o[f] = std[f] === undefined ? null : std[f]; });
  if (r && r.overridden) o.overridden = true;
  return o;
}
/** Mục của lượt đã có dùng tiêu chuẩn lưu trong lượt: đã có kết quả, hoặc phiếu theo phiên bản mẫu cũ (oldRev) */
function keepStd_(r, oldRev) { return !!r && !!r.std && (!!oldRev || (!!r.result && r.result !== 'EMPTY')); }

/** Hạng mục bị bỏ ở máy này mà lượt kiểm không có kết quả cho nó → không hiện (bảng tháng, báo cáo) */
function offSkip_(it, runs) {
  if (!it.off) return false;
  return !(runs || []).some(function (r) {
    return (r.results_json || []).some(function (x) { return x.item_key === it.item_key && x.result && x.result !== 'EMPTY'; });
  });
}

/** Giới hạn đạt {min, max} theo kiểu tiêu chuẩn; null = không giới hạn phía đó */
function stdBounds_(it) {
  var min = numOrNull_(it.std_min), max = numOrNull_(it.std_max);
  switch (it.std_type) {
    case 'RANGE': return { min: min, max: max };
    case 'MAX': return { min: null, max: max };
    case 'MIN': return { min: min, max: null };
    case 'TOL': {
      var nom = numOrNull_(it.std_nominal), t = numOrNull_(it.std_tol_pct);
      if (nom === null || t === null) return { min: null, max: null };
      var d = Math.abs(nom) * t / 100;
      return { min: Math.round((nom - d) * 1e6) / 1e6, max: Math.round((nom + d) * 1e6) / 1e6 };
    }
    default: return { min: null, max: null };
  }
}

function judgeNum_(it, v) {
  var n = numOrNull_(v);
  if (n === null) return 'EMPTY';
  var b = stdBounds_(it);
  if (b.min !== null && n < b.min) return 'FAIL';
  if (b.max !== null && n > b.max) return 'FAIL';
  var wl = numOrNull_(it.warn_lo), wh = numOrNull_(it.warn_hi);
  if ((wl !== null && n <= wl) || (wh !== null && n >= wh)) return 'WARN';
  return 'OK';
}

/** Lệch pha (%) = độ lệch lớn nhất so với trung bình / trung bình */
function imbalancePct_(vals) {
  var avg = (vals[0] + vals[1] + vals[2]) / 3;
  if (!(avg > 0)) return 0;
  var dev = Math.max(Math.abs(vals[0] - avg), Math.abs(vals[1] - avg), Math.abs(vals[2] - avg));
  return Math.round(dev / avg * 1000) / 10;
}

/**
 * Đánh giá một hạng mục. input: {value, values:[R,S,T], choice, pass, text}
 * Trả {result: OK|WARN|FAIL|EMPTY, imb?}
 */
function judgeItem_(it, input) {
  input = input || {};
  switch (it.input_type) {
    case 'NUMBER': return { result: judgeNum_(it, input.value) };
    case 'THREE_PHASE': {
      var raw = Array.isArray(input.values) ? input.values : [];
      var vals = [0, 1, 2].map(function (i) { return numOrNull_(raw[i]); });
      if (vals.some(function (x) { return x === null; })) return { result: 'EMPTY' };
      var ex = it.extra_json || {};
      var imbMax = numOrNull_(ex.imb_max), imbWarn = numOrNull_(ex.imb_warn);
      if (imbMax === null) imbMax = 10;
      var imb = imbalancePct_(vals);
      var per = vals.map(function (x) { return judgeNum_(it, x); });
      if (per.indexOf('FAIL') >= 0 || imb > imbMax) return { result: 'FAIL', imb: imb };
      if (per.indexOf('WARN') >= 0 || (imbWarn !== null && imb >= imbWarn)) return { result: 'WARN', imb: imb };
      return { result: 'OK', imb: imb };
    }
    case 'CHOICE': {
      var cs = Array.isArray(it.choices_json) ? it.choices_json : [];
      for (var i = 0; i < cs.length; i++) if (cs[i] && cs[i].code === input.choice) return { result: CHOICE_RESULTS_.indexOf(cs[i].result) >= 0 ? cs[i].result : 'OK' };
      return { result: 'EMPTY' };
    }
    case 'PASS_FAIL':
      if (input.pass === true) return { result: 'OK' };
      if (input.pass === false) return { result: 'FAIL' };
      return { result: 'EMPTY' };
    case 'TEXT':
      return { result: trimStr_(input.text) ? 'OK' : 'EMPTY' };
    default:
      return { result: 'EMPTY' };
  }
}

/** Số kiểu Việt: phần lẻ dấu phẩy, tối đa 3 chữ số lẻ */
function fmtNumVi_(n) {
  if (n === null || n === undefined || n === '' || !isFinite(Number(n))) return '';
  // Số đã gõ in đủ chữ số lẻ (0,00125 không thành 0,001 — d1.50); số tính ra dài hơn 9 số lẻ (10/3, 380 × 0,93) làm tròn 3 số
  var v = Number(n), t = Number(v.toFixed(9));
  if (Math.abs(v - t) > 1e-12 * Math.max(1, Math.abs(v))) t = Math.round(v * 1000) / 1000;
  var s = String(t);
  if (/e-/.test(s)) s = t.toFixed(9).replace(/0+$/, '');
  return s.replace('.', ',');
}

/**
 * Tên ngắn in trong ô bảng tháng: chữ cuối của tên (≤ 6 ký tự). Hai người trùng chữ cuối → thêm chữ đầu của chữ liền trước ("V.Nam", "H.Nam"),
 * vẫn trùng → thêm số. list = [[mã, tên đầy đủ]]; trả {mã: tên ngắn} (d1.50)
 */
function shortNames_(list) {
  var name = {}, group = {}, out = {}, used = {};
  list.forEach(function (x) { name[x[0]] = String(x[1] || '').trim().split(/\s+/); });
  var ids = Object.keys(name).sort();
  var last = function (id) { return name[id][name[id].length - 1].slice(0, 6); };
  ids.forEach(function (id) { group[last(id)] = (group[last(id)] || 0) + 1; });
  ids.forEach(function (id) {
    var w = name[id], s = last(id);
    if (s && group[s] > 1 && w.length > 1) s = (w[w.length - 2][0].toUpperCase() + '.' + s).slice(0, 6);
    var t = s;
    for (var k = 2; t && used[t]; k++) t = s.slice(0, 5) + k;
    out[id] = t;
    if (t) used[t] = true;
  });
  return out;
}

/** Chữ tiêu chuẩn hiện cho người kiểm và trên báo cáo. lang: 'vi' | 'zh' */
function stdText_(it, lang) {
  var u = it.unit ? ' ' + it.unit : '';
  var b = stdBounds_(it);
  var t = '';
  switch (it.std_type) {
    case 'RANGE': t = fmtNumVi_(b.min) + ' – ' + fmtNumVi_(b.max) + u; break;
    case 'MAX': t = '≤ ' + fmtNumVi_(b.max) + u; break;
    case 'MIN': t = '≥ ' + fmtNumVi_(b.min) + u; break;
    case 'TOL': t = fmtNumVi_(it.std_nominal) + u + ' ± ' + fmtNumVi_(it.std_tol_pct) + ' % (' + fmtNumVi_(b.min) + ' – ' + fmtNumVi_(b.max) + u + ')'; break;
    default: t = '';
  }
  var custom = trimStr_(lang === 'zh' ? (it.std_text_zh || it.std_text_vi) : (it.std_text_vi || it.std_text_zh));
  if (it.input_type === 'THREE_PHASE') {
    // Không đặt giới hạn mỗi pha: dùng chữ tiêu chuẩn (vd. "Theo định mức tủ") trước ngưỡng lệch pha
    var ex = it.extra_json || {};
    var imbMax = numOrNull_(ex.imb_max);
    var imb = fmtNumVi_(imbMax === null ? 10 : imbMax) + ' %';
    var head = t ? t + (lang === 'zh' ? '（每相）' : ' mỗi pha') : custom;
    t = head ? head + (lang === 'zh' ? '，不平衡 ≤ ' : ', lệch ≤ ') + imb : (lang === 'zh' ? '不平衡 ≤ ' : 'Lệch ≤ ') + imb;
  } else if (it.input_type === 'CHOICE') {
    var cs = Array.isArray(it.choices_json) ? it.choices_json : [];
    // Ghi ký hiệu như biểu (✓ ✗ △ ○ ● B): tiêu chuẩn là chữ của biểu, không phải danh sách lựa chọn Đạt
    if (custom && cs.some(function (c) { return c && c.sym; })) return custom;
    t = cs.filter(function (c) { return c && c.result === 'OK'; }).map(function (c) { return lang === 'zh' ? (c.zh || c.vi) : (c.vi || c.zh); }).join(' / ');
  }
  if (it.input_type === 'PASS_FAIL' || it.input_type === 'TEXT' || !t) return custom || t;
  return t;
}

/* ---------------- Ca và kỳ kiểm ---------------- */

function hhmmMin_(s) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  var h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

/** Ca hợp lệ từ Settings (1–4 ca, giờ HH:MM, số ca không trùng) */
function shiftsOk_(list) {
  if (!Array.isArray(list) || !list.length || list.length > 4) return false;
  var seen = {};
  return list.every(function (s) {
    if (!s || seen[s.no] || [1, 2, 3, 4].indexOf(Number(s.no)) < 0) return false;
    seen[s.no] = true;
    var a = hhmmMin_(s.start), b = hhmmMin_(s.end);
    return a !== null && b !== null && a !== b;
  });
}

/** Ca của mẫu theo ca còn trong giờ ca đang cài (Quản trị bớt ca 3 thì mẫu "1,2,3" chỉ còn ca 1, 2). cfg: giờ ca lúc chốt tháng (d1.49) */
function tplShifts_(tpl, cfg) {
  var have = (cfg || shiftsCfg_()).map(function (s) { return String(s.no); });
  return String((tpl && tpl.shifts) || '').split(',').map(function (x) { return x.trim(); })
    .filter(function (x, i, a) { return x && have.indexOf(x) >= 0 && a.indexOf(x) === i; });
}

function shiftsCfg_() {
  var s = setting_('shifts_json');
  if (!shiftsOk_(s)) s = DEFAULT_SHIFTS_;
  return s.slice().sort(function (a, b) { return Number(a.no) - Number(b.no); });
}

/**
 * Phút bắt đầu ngày làm việc: lúc vào ca đầu tiên; chỉ làm một ca, không qua nửa đêm (Ca ngày, d1.62) thì từ 0 giờ — đến sớm kiểm trước
 * giờ vào ca không bị tính sang hôm trước. Cùng quy tắc với dayStartMin (js/judge.js).
 */
function dayStart_(shifts) {
  var a = hhmmMin_(shifts[0].start);
  return shifts.length === 1 && a < hhmmMin_(shifts[0].end) ? 0 : a;
}

function addDaysIso_(iso, n) {
  var d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Tuần ISO (Thứ Hai đầu tuần): 2026-W44 */
function isoWeekKey_(iso) {
  var d = new Date(iso + 'T00:00:00Z');
  var dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum); // Thứ Năm của tuần quyết định năm
  var y = d.getUTCFullYear();
  var w = Math.ceil(((d - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return y + '-W' + (w < 10 ? '0' : '') + w;
}

/**
 * Bản ghi (lượt kiểm, bất thường, lý do bỏ sót) thuộc bảng tháng ym? Theo ngày làm việc; riêng kỳ tuần nối hai tháng thuộc cả hai tháng
 * (kiểm 29/12 = tuần 2026-W53 cũng là cột W53 của tháng 01) — như cột của monthPeriods_. Cùng quy tắc với inMonthPer (js/judge.js).
 */
function inMonthPer_(r, ym) {
  var wd = String(r.work_date || '').slice(0, 10);
  if (wd.slice(0, 7) === ym) return true;
  if (!wd || !/^\d{4}-W\d{2}$/.test(String(r.period_key || ''))) return false;
  var mon = addDaysIso_(wd, 1 - (new Date(wd + 'T00:00:00Z').getUTCDay() || 7));
  return mon.slice(0, 7) === ym || addDaysIso_(mon, 6).slice(0, 7) === ym;
}

/* ---------------- Lịch ngày nghỉ (d1.11) ---------------- */

/**
 * Lịch nghỉ từ Settings: {wd: {1..7: true}, dates: {'YYYY-MM-DD': 'HOLIDAY'|'TET'}}. off_weekdays "7" = Chủ nhật (1 = Thứ Hai).
 * Cùng quy tắc với offCal()/offDayKind() của app (js/judge.js); tests/server/judge.test.mjs so hai bản.
 */
/**
 * Lịch nghỉ: theo Settings, hoặc theo lịch chụp lúc chốt tháng (d1.33) src = {off_weekdays, off_dates_json} — tháng đã chốt giữ ngày
 * nghỉ như lúc chốt dù sau đó đổi ngày nghỉ hằng tuần. Cùng quy tắc với js/judge.js offCal(settings).
 */
function offCal_(src) {
  var wdRaw = src ? src.off_weekdays : setting_('off_weekdays'), dRaw = src ? src.off_dates_json : setting_('off_dates_json');
  var sig = String(wdRaw) + '|' + JSON.stringify(dRaw || []);
  if (offCal_.memo && offCal_.memo.sig === sig) return offCal_.memo.cal;
  var cal = { wd: {}, dates: {} };
  String(wdRaw === null || wdRaw === undefined ? '' : wdRaw).split(',').forEach(function (x) {
    var n = Number(String(x).trim());
    if (n >= 1 && n <= 7 && Math.floor(n) === n) cal.wd[n] = true;
  });
  (Array.isArray(dRaw) ? dRaw : []).forEach(function (o) {
    if (o && isDateStr_(String(o.d)) && OFF_DATE_KINDS_.indexOf(o.t) >= 0) cal.dates[String(o.d)] = o.t;
  });
  offCal_.memo = { sig: sig, cal: cal };
  return cal;
}

/** Loại ngày nghỉ của một ngày: 'TET' | 'HOLIDAY' | 'WEEKLY' | '' (ngày làm việc). Lễ/Tết ưu tiên hơn nghỉ hằng tuần. src: như offCal_ */
function offDayKind_(iso, src) {
  var cal = offCal_(src);
  if (cal.dates[iso]) return cal.dates[iso];
  var d = new Date(iso + 'T00:00:00Z').getUTCDay() || 7;
  return cal.wd[d] ? 'WEEKLY' : '';
}

/** Ngày nghỉ của mẫu: chỉ mẫu theo ca / theo ngày có "Nghỉ theo lịch" (off_days); trả loại ngày nghỉ hoặc '' */
function tplOffDay_(tpl, iso, src) {
  if (!tpl || tpl.off_days !== true || (tpl.frequency !== 'DAY' && tpl.frequency !== 'SHIFT')) return '';
  return offDayKind_(iso, src);
}

/* ---------------- Bảo dưỡng định kỳ trong biểu (d1.25) ----------------
 * Hạng mục có chu kỳ (TemplateItems.cycle W Tuần · M Tháng · Q Quý · H 6 tháng · Y Năm) là việc BẢO DƯỠNG của chính biểu đó (như phần
 * "Bảo dưỡng định kỳ" của biểu giấy): chỉ hiện trên phiếu ngày có lịch trong Templates.plan_json {v:1, items:{item_key:[ngày…]}} (dựng
 * từ Kế hoạch năm). Chưa làm thì hiện tiếp các ngày sau ("quá hạn", tối đa PM_CARRY_DAYS_ ngày) tới khi làm hoặc tới đợt kế hoạch sau.
 * Không bắt buộc cho trạng thái phiếu (phiếu Xong theo phần kiểm hằng ngày), không theo ngày nghỉ (tủ điện làm Chủ nhật/lễ).
 * Cùng quy tắc với js/judge.js (isPmItem, pmPlan, pmDueAt, pmOccur). */
var PM_CYCLES_ = ['W', 'M', 'Q', 'H', 'Y'];
var PM_CARRY_DAYS_ = 30;
var PM_PLAN_MAX_DATES_ = 400;

function isPmItem_(it) { return !!it && PM_CYCLES_.indexOf(String(it.cycle || '')) >= 0; }

function pmDays_(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }

/** Lịch bảo dưỡng của mẫu: {item_key: [ngày tăng dần, không trùng]} (plan_json hỏng/rỗng = {}) */
function pmPlan_(tpl) {
  var p = tpl ? tpl.plan_json : null;
  if (typeof p === 'string') { try { p = p ? JSON.parse(p) : null; } catch (e) { p = null; } }
  var items = p && typeof p === 'object' && p.items && typeof p.items === 'object' ? p.items : {};
  var out = {};
  Object.keys(items).forEach(function (k) {
    var a = (Array.isArray(items[k]) ? items[k] : []).map(String).filter(function (d, i, arr) { return /^\d{4}-\d{2}-\d{2}$/.test(d) && arr.indexOf(d) === i; });
    a.sort();
    if (a.length) out[k] = a;
  });
  return out;
}

/**
 * Việc bảo dưỡng của một hạng mục tại ngày `day`: đợt = lần kế hoạch gần nhất ≤ day. Đã làm trong đợt trước ngày này → không hiện;
 * làm đúng ngày này → {done: day}; chưa làm → đến hạn (overdue khi kế hoạch < day, quá carry ngày thì thôi hiện). Trả null khi không có việc.
 * doneDates: các ngày (work_date) có kết quả cho hạng mục.
 */
function pmDueAt_(dates, doneDates, day, carry) {
  var p = null;
  for (var i = 0; i < (dates || []).length && dates[i] <= day; i++) p = dates[i];
  if (!p) return null;
  var done = null;
  (doneDates || []).forEach(function (d) { if (d >= p && d <= day && (!done || d < done)) done = d; });
  if (done && done < day) return null;
  var late = pmDays_(p, day);
  if (!done && late > (carry === undefined ? PM_CARRY_DAYS_ : carry)) return null;
  return { plan: p, overdue: p < day, late: late, done: done };
}

/**
 * Kế hoạch – thực hiện của một hạng mục: mỗi ngày kế hoạch một đợt (tới ngày kế hoạch sau). done: [{d, ...}] (lần làm, ngày tăng dần).
 * status DONE (làm đúng ngày) · LATE (làm muộn trong đợt) · MISSED (tới đợt sau vẫn chưa làm) · OVERDUE (quá ngày, đợt chưa hết)
 * · DUE (hôm nay) · PLANNED (chưa tới). Trả [{plan, done (bản ghi lần làm | null), status, late}].
 */
function pmOccur_(dates, done, today) {
  return (dates || []).map(function (p, i) {
    var next = dates[i + 1] || null;
    var hit = null;
    (done || []).forEach(function (x) { if (!hit && x.d >= p && (!next || x.d < next)) hit = x; });
    var st;
    if (hit) st = hit.d === p ? 'DONE' : 'LATE';
    else if (p > today) st = 'PLANNED';
    else if (p === today) st = 'DUE';
    else st = next && next <= today ? 'MISSED' : 'OVERDUE';
    return { plan: p, done: hit, status: st, late: hit ? pmDays_(p, hit.d) : 0 };
  });
}

/** Việc bảo dưỡng máy này không có (bỏ ở Tiêu chuẩn riêng, d1.48): không đến hạn, không vào kế hoạch */
function pmOff_(ti, overrides) {
  var ov = overrides && overrides[ti.item_key];
  return !!(ov && ov.off === true && ti.required === false);
}

/** Khóa kỳ từ tần suất, ngày làm việc và ca */
function periodKey_(freq, workDate, shift) {
  if (freq === 'SHIFT') return workDate + '#' + shift;
  if (freq === 'DAY') return workDate;
  if (freq === 'WEEK') return isoWeekKey_(workDate);
  if (freq === 'MONTH') return workDate.slice(0, 7);
  return '';
}

/**
 * Ngày làm việc và ca của một thời điểm. Ngày làm việc bắt đầu lúc vào ca đầu tiên (mặc định 06:00):
 * 02:00 ngày 29 thuộc ca 3 của ngày 28.
 */
function shiftAt_(d) {
  var p = vnParts_(d);
  var date = p.y + '-' + pad2_(p.m) + '-' + pad2_(p.d);
  var min = p.hh * 60 + p.mi;
  var shifts = shiftsCfg_();
  var dayStart = dayStart_(shifts);
  var workDate = min >= dayStart ? date : addDaysIso_(date, -1);
  var no = '';
  shifts.forEach(function (s) {
    var a = hhmmMin_(s.start), b = hhmmMin_(s.end);
    var inS = a < b ? (min >= a && min < b) : (min >= a || min < b);
    if (inS && !no) no = String(s.no);
  });
  return { work_date: workDate, shift: no };
}

/** Hôm nay theo giờ Việt Nam (THỬ: TEST_TODAY nếu đặt) */
function todayVN_() {
  if (isTestEnv_()) {
    var t = prop_('TEST_TODAY');
    if (t && isDateStr_(t)) return t;
  }
  return dateVN_(now_());
}

/** Thời điểm hiện tại (ms) dời theo TEST_TODAY ở THỬ — như nowMs() của app (dời cùng số ngày) */
function nowEffMs_() {
  var real = dateVN_(now_());
  var off = Math.round((Date.parse(todayVN_() + 'T00:00:00Z') - Date.parse(real + 'T00:00:00Z')) / 86400000);
  return now_().getTime() + off * 86400000;
}

/**
 * Các kỳ (cột) của bảng tháng theo tần suất: ngày (theo ca hoặc cả ngày), tuần ISO có ngày trong tháng, hoặc cả tháng.
 * Trả [{key, label, date, last}] — date: ngày đầu của kỳ trong tháng, last: ngày cuối của kỳ trong tháng.
 */
function monthPeriods_(freq, ym, shift) {
  var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  var n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  var days = [];
  for (var d = 1; d <= n; d++) days.push(ym + '-' + pad2_(d));
  if (freq === 'SHIFT' || freq === 'DAY') {
    return days.map(function (iso, i) { return { key: periodKey_(freq, iso, shift), label: String(i + 1), date: iso, last: iso }; });
  }
  if (freq === 'WEEK') {
    var out = [], seen = {};
    days.forEach(function (iso) {
      var k = isoWeekKey_(iso);
      if (seen[k]) { seen[k].last = iso; return; }
      seen[k] = { key: k, label: 'W' + k.slice(-2), date: iso, last: iso };
      out.push(seen[k]);
    });
    return out;
  }
  return [{ key: ym, label: ym.slice(5, 7) + '/' + ym.slice(0, 4), date: days[0], last: days[n - 1] }];
}

function vnMs_(iso, min) { return Date.parse(iso + 'T00:00:00+07:00') + min * 60000; }

/**
 * Mốc bắt đầu và kết thúc (ms) của một kỳ: ca theo giờ ca (ca qua nửa đêm kết thúc ngày hôm sau; ca bắt đầu trước giờ vào ca đầu
 * tiên thuộc ngày hôm sau), ngày từ giờ vào ca đầu tiên tới hôm sau, tuần Thứ Hai–Chủ nhật, tháng trọn tháng.
 * Kỳ chưa kết thúc thì chưa tính là bỏ sót; kỳ chưa bắt đầu để trống. cfg: giờ ca lúc chốt tháng (d1.49), không có thì giờ ca đang cài.
 */
function periodSpan_(freq, per, shift, cfg) {
  var shifts = cfg || shiftsCfg_();
  var dayStart = dayStart_(shifts);
  if (freq === 'SHIFT') {
    var s = shifts.filter(function (x) { return String(x.no) === String(shift); })[0] || shifts[0];
    var a = hhmmMin_(s.start), b = hhmmMin_(s.end);
    var startDate = a < dayStart ? addDaysIso_(per.date, 1) : per.date;
    var endDate = b <= a ? addDaysIso_(startDate, 1) : startDate;
    return { start: vnMs_(startDate, a), end: vnMs_(endDate, b) };
  }
  if (freq === 'DAY') return { start: vnMs_(per.date, dayStart), end: vnMs_(addDaysIso_(per.date, 1), dayStart) };
  if (freq === 'WEEK') {
    var d = new Date(per.date + 'T00:00:00Z');
    var wd = d.getUTCDay() || 7;
    var mon = addDaysIso_(per.date, 1 - wd);
    return { start: vnMs_(mon, dayStart), end: vnMs_(addDaysIso_(mon, 7), dayStart) };
  }
  return { start: vnMs_(per.date, dayStart), end: vnMs_(addDaysIso_(per.last, 1), dayStart) };
}
