/* 31_meters: Điện nước (d1.7, chuyển từ M&E) — đồng hồ (meter.edit), chỉ số (reading.create chạy được từ hàng chờ offline,
 * reading.edit sửa/hủy). Chép ý từ M&E d4.44 (30_utilities.js), viết lại theo lõi Checksheet: cấp 2/3/4, khu vực phụ trách, executeWrite_.
 * Đồng hồ → giai đoạn (giai đoạn 1 mở khi thêm đồng hồ; thay/đặt lại/đổi hệ số mở giai đoạn mới — 33_meter_events.js) → chỉ số lũy kế ghi giờ
 * đọc thực tế. Chỉ số nhỏ hơn số trước trong cùng giai đoạn → NEEDS_REVIEW "Cần xem lại" (lưu, không chặn, không dùng để tính).
 * Tính bằng số nguyên phần nghìn (không lệch số lẻ). Chốt kỳ B1 ở 32_meter_period.js. */

var METER_VALUE_MAX_ = 1e12;
var MULTIPLIER_MAX_ = 100000;
var READING_KIND_ORDER_ = { SEGMENT_CLOSING: 0, SEGMENT_OPENING: 1, REGULAR: 2 };
var METER_TIME_RE_ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/* ---------------- Sẵn sàng, số, thời điểm ---------------- */

/** Máy chủ đã chạy migrateSchema có sheet điện nước (schema ≥ 1.1.0) */
function meterReady_(st) {
  try {
    var v = st ? stateGet_(st, 'schema_version', '') : sysStateCached_().schema_version;
    return cmpVersion_(v || '0', METER_SCHEMA_) >= 0;
  } catch (e) { return false; }
}

function assertMeterReady_() {
  if (!meterReady_()) throw validationError_([fieldError_('meter_id', 'MIGRATE_REQUIRED')]);
}

/** Số không âm, tối đa 3 chữ số lẻ (giữ đúng số lẻ đã nhập); null nếu sai */
function meterNum_(v, max) {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null;
  var n = Number(v);
  if (!isFinite(n) || n < 0 || n >= (max || METER_VALUE_MAX_)) return null;
  if (Math.abs(Math.round(n * 1000) - n * 1000) > 1e-6 * Math.max(1, Math.abs(n * 1000))) return null;
  return Math.round(n * 1000) / 1000;
}

function milli_(v) { return Math.round(Number(v) * 1000); }

/** (cuối − đầu) × hệ số, tính bằng số nguyên theo phần nghìn; trả số đã đổi lại đơn vị */
function segUse_(startV, endV, mult) {
  var d = milli_(endV) - milli_(startV), m = milli_(mult);
  var p = d * m;
  var outMilli = Math.abs(p) < 9e15 ? Math.round(p / 1000) : Number((BigInt(d) * BigInt(m) + BigInt(500)) / BigInt(1000));
  return outMilli / 1000;
}

function tms_(s) { var t = parseTime_(s); return t ? t.getTime() : null; }

/** Thời điểm chuẩn giờ Việt Nam (+07:00) */
function normTime_(s) { return s ? isoVN_(parseTime_(s)) : ''; }

/** Kiểm một trường thời điểm: phải có múi giờ, không ở tương lai (cho sớm 5 phút vì đồng hồ điện thoại lệch) */
function checkTimeField_(p, f, errs) {
  if (p[f] === undefined || p[f] === null || p[f] === '') return;
  var s = String(p[f]);
  var t = METER_TIME_RE_.test(s) ? tms_(s) : null;
  if (t === null) { errs.push(fieldError_(f, 'INVALID_VALUE')); return; }
  if (t > nowEffMs_() + 5 * 60000) errs.push(fieldError_(f, 'READING_FUTURE'));
}

/* ---------------- Đọc dữ liệu đồng hồ ---------------- */

function meterOrThrow_(id) {
  if (!isUuidV4_(id)) throw validationError_([fieldError_('meter_id', 'ID_INVALID')]);
  var m = findOne_('Meters', 'meter_id', id);
  if (!m || m.archived_at) throw apiError_('NOT_FOUND');
  return m;
}

/** Giai đoạn của đồng hồ, sắp theo thứ tự */
function meterSegments_(meterId, all) {
  return (all || findAll_('MeterSegments', 'meter_id', meterId)).filter(function (s) { return s.meter_id === meterId && !s.archived_at; })
    .sort(function (a, b) { return Number(a.seq_no) - Number(b.seq_no); });
}

/**
 * Giai đoạn đầu bắt đầu đúng lúc của mốc gốc (d1.51). Đồng hồ thêm không kèm số mở có start_at = lúc thêm; lần đọc đầu muộn hơn thì chỉ số,
 * sự kiện nằm giữa hai lúc đó phải coi là trước mốc gốc. Trả danh sách mới khi khác (không đổi dòng đọc từ bảng).
 */
function segsFromBaseline_(segs, all) {
  var ob = baselineReading_(all, segs[0]);
  if (!ob || ob.event_id || tms_(ob.measured_at) === tms_(segs[0].start_at)) return segs;
  return [Object.assign({}, segs[0], { start_at: ob.measured_at })].concat(segs.slice(1));
}

/** Giai đoạn chứa thời điểm ms: [start_at, end_at); null nếu trước giai đoạn đầu */
function segmentAt_(segs, ms) {
  for (var i = segs.length - 1; i >= 0; i--) {
    var s = segs[i];
    var st = tms_(s.start_at);
    if (st === null || ms >= st) {
      var en = tms_(s.end_at);
      if (en !== null && ms >= en) return null;
      return s;
    }
  }
  return null;
}

/** Thứ tự chọn số chốt: lúc đọc → giai đoạn cũ trước → chốt trước mở → lúc ghi */
function readingCmp_(segSeq) {
  return function (a, b) {
    return (tms_(a.measured_at) - tms_(b.measured_at)) || ((segSeq[a.meter_segment_id] || 0) - (segSeq[b.meter_segment_id] || 0)) ||
      ((READING_KIND_ORDER_[a.reading_kind] === undefined ? 2 : READING_KIND_ORDER_[a.reading_kind]) -
       (READING_KIND_ORDER_[b.reading_kind] === undefined ? 2 : READING_KIND_ORDER_[b.reading_kind])) ||
      String(a.created_at).localeCompare(String(b.created_at));
  };
}

function isBoundKind_(k) { return k === 'SEGMENT_OPENING' || k === 'SEGMENT_CLOSING'; }

/**
 * Trạng thái VALID/NEEDS_REVIEW của các lần đọc thường trong một giai đoạn (bỏ VOID). Xét theo thứ tự ghi (lần ghi trước được giữ):
 * một lần đọc hợp lệ khi không nhỏ hơn lần hợp lệ liền trước và không lớn hơn lần hợp lệ liền sau (theo lúc đọc).
 * Số mở/chốt của giai đoạn luôn hợp lệ. Số đọc thật xét trước, số ước lượng xét sau (d1.51: số thật trái với số ước lượng đã ghi thì số
 * ước lượng thành "cần xem lại"). untilMs: chỉ số trước mốc này thuộc tháng đã chốt → giữ nguyên trạng thái. Trả {reading_id: status}.
 */
function segmentStatuses_(rows, untilMs) {
  var valid = [];
  var out = {};
  var put = function (r) {
    var t = tms_(r.measured_at);
    var i = 0;
    while (i < valid.length && tms_(valid[i].measured_at) <= t) i++;
    valid.splice(i, 0, r);
  };
  var live = rows.filter(function (r) { return r.status !== 'VOID'; });
  live.filter(function (r) { return isBoundKind_(r.reading_kind); }).forEach(function (r) { out[r.reading_id] = 'VALID'; put(r); });
  var fixed = function (r) { return !!untilMs && tms_(r.measured_at) < untilMs; };
  var rest = live.filter(function (r) { return !isBoundKind_(r.reading_kind); });
  rest.filter(fixed).forEach(function (r) { out[r.reading_id] = r.status; if (r.status === 'VALID') put(r); });
  rest.filter(function (r) { return !fixed(r); })
    .sort(function (a, b) { return (isEstReading_(a) - isEstReading_(b)) || String(a.created_at).localeCompare(String(b.created_at)) || (tms_(a.measured_at) - tms_(b.measured_at)); })
    .forEach(function (r) {
      var t = tms_(r.measured_at), v = milli_(r.cumulative_value);
      var prev = null, next = null;
      valid.forEach(function (x) {
        var tx = tms_(x.measured_at);
        if (tx <= t) prev = x; else if (!next) next = x;
      });
      var ok = (!prev || v >= milli_(prev.cumulative_value)) && (!next || v <= milli_(next.cumulative_value));
      out[r.reading_id] = ok ? 'VALID' : 'NEEDS_REVIEW';
      if (ok) put(r);
    });
  return out;
}

/**
 * Tính lại trạng thái các lần đọc của những giai đoạn bị ảnh hưởng; đẩy dòng đổi trạng thái vào writes.
 * rowsBySeg: {segment_id: [chỉ số sau khi đã áp thay đổi]}; skip: {reading_id: row} đã có trong writes (đặt trạng thái lên chính row đó);
 * untilMs: meterLockedUntil_ của đồng hồ (chỉ số của tháng đã chốt giữ nguyên trạng thái)
 */
function recheckSegments_(ctx, rowsBySeg, writes, skip, untilMs) {
  var changed = [];
  Object.keys(rowsBySeg).forEach(function (sid) {
    var st = segmentStatuses_(rowsBySeg[sid], untilMs);
    rowsBySeg[sid].forEach(function (r) {
      if (r.status === 'VOID' || !st[r.reading_id]) return;
      if (skip && skip[r.reading_id]) { skip[r.reading_id].status = st[r.reading_id]; return; }
      if (r.status === st[r.reading_id]) return;
      var r2 = clone_(r); delete r2.__row;
      r2.status = st[r.reading_id];
      cUpdate_(ctx, r2);
      writes.push({ sheet: 'MeterReadings', mode: 'update', row: r2 });
      changed.push(r2.reading_id);
    });
  });
  return changed;
}

/* ---------------- Đồng hồ (meter.edit) ---------------- */

function checkMeterFields_(p, errs) {
  if (p.utility_type !== undefined && UTILITY_TYPES_.indexOf(p.utility_type) < 0) errs.push(fieldError_('utility_type', p.utility_type ? 'INVALID_VALUE' : 'REQUIRED'));
  if (p.multiplier !== undefined && p.multiplier !== '' && p.multiplier !== null) {
    var mu = meterNum_(p.multiplier, MULTIPLIER_MAX_);
    if (mu === null || mu === 0) errs.push(fieldError_('multiplier', 'INVALID_VALUE'));
  }
  if (p.read_freq !== undefined && METER_READ_FREQS_.indexOf(p.read_freq) < 0) errs.push(fieldError_('read_freq', 'INVALID_VALUE'));
  if (p.parent_meter_id !== undefined && p.parent_meter_id !== '' && p.parent_meter_id !== null && !isUuidV4_(p.parent_meter_id)) errs.push(fieldError_('parent_meter_id', 'ID_INVALID'));
  if (p.area_id !== undefined && String(p.area_id || '').length > 80) errs.push(fieldError_('area_id', 'INVALID_VALUE'));
  if (p.meter_code !== undefined && trimStr_(p.meter_code) && !MANUAL_CODE_RE_.test(trimStr_(p.meter_code).toUpperCase())) errs.push(fieldError_('meter_code', 'CODE_INVALID'));
  if (p.serial !== undefined && String(p.serial).length > 80) errs.push(fieldError_('serial', 'INVALID_VALUE'));
  if (p.note !== undefined && String(p.note).length > 500) errs.push(fieldError_('note', 'INVALID_VALUE'));
  ['name_vi', 'name_zh', 'position_vi', 'position_zh'].forEach(function (f) { if (p[f] !== undefined && String(p[f] || '').length > 200) errs.push(fieldError_(f, 'INVALID_VALUE')); });
  if (p.opening_value !== undefined && p.opening_value !== '' && p.opening_value !== null && meterNum_(p.opening_value) === null) errs.push(fieldError_('opening_value', 'INVALID_VALUE'));
  if (p.active !== undefined && typeof p.active !== 'boolean') errs.push(fieldError_('active', 'INVALID_VALUE'));
  if (p.loss_tol_pct !== undefined && p.loss_tol_pct !== '' && p.loss_tol_pct !== null && lossTolNum_(p.loss_tol_pct) === null) errs.push(fieldError_('loss_tol_pct', 'INVALID_VALUE'));
  checkTimeField_(p, 'opening_at', errs);
}

/** Đồng hồ tổng: cùng loại, không phải chính nó, không tạo vòng (A → B → A). all: {meter_id: row} */
function assertMeterParent_(meterId, parentId, type, all, errs) {
  if (!parentId) return;
  if (parentId === meterId) { errs.push(fieldError_('parent_meter_id', 'METER_LOOP')); return; }
  var p = all[parentId];
  if (!p || p.archived_at) { errs.push(fieldError_('parent_meter_id', 'NOT_FOUND')); return; }
  if (p.utility_type !== type) { errs.push(fieldError_('parent_meter_id', 'METER_PARENT_TYPE')); return; }
  var seen = {}, cur = p;
  for (var i = 0; cur && i < 200; i++) {
    if (cur.meter_id === meterId) { errs.push(fieldError_('parent_meter_id', 'METER_LOOP')); return; }
    if (seen[cur.meter_id]) break;
    seen[cur.meter_id] = true;
    cur = all[cur.parent_meter_id];
  }
}

/** qr_key mới cho tem đồng hồ (không trùng đồng hồ, máy) */
function meterQrKey_() {
  for (var i = 0; i < 20; i++) {
    var k = newQrKey_();
    if (!findRowNums_('Meters', 'qr_key', k).length && !findRowNums_('Machines', 'qr_key', k).length) return k;
  }
  throw apiError_('SERVER_BUSY');
}

/**
 * meter.edit (cấp 3/4): thêm/sửa/ngừng đồng hồ. Thêm: expected_version 0; sửa: expected_version = record_version.
 * {meter_id, meter_code? (trống = máy chủ cấp DH-0001…), name_vi/zh, utility_type (khi thêm; không đổi sau đó), area_id?,
 *  parent_meter_id? (đồng hồ tổng cùng loại), serial?, multiplier? (hệ số nhân/biến dòng, mặc định 1), read_freq? (SHIFT/DAY/WEEK/MONTH,
 *  mặc định DAY), position_vi/zh?, note?, opening_value?, opening_at? (khi thêm: số mở giai đoạn đầu; không có thì lần đọc đầu là mốc gốc),
 *  active?, reason? (khi ngừng), loss_tol_pct? (d1.27: ngưỡng thất thoát riêng 0–50 % khi là đồng hồ tổng; '' = dùng ngưỡng chung)}
 * Khu vực phụ trách: người có khu vực chỉ thêm/sửa đồng hồ thuộc khu vực mình (đồng hồ không khu vực: chỉ người không gán khu vực).
 * Hệ số sửa được khi giai đoạn hiện tại chưa có chỉ số; có rồi thì phải ghi sự kiện đổi hệ số (Phiên 3).
 */
function meterEdit_(ctx) {
  assertMeterReady_();
  var p = ctx.req.payload || {};
  var add = Number(ctx.req.expected_version || 0) === 0;
  var errs = [];
  if (!isUuidV4_(p.meter_id)) throw validationError_([fieldError_('meter_id', 'ID_INVALID')]);
  var cur0 = add ? null : meterOrThrow_(p.meter_id);
  if (add) {
    requireOneLang_(errs, p, null, 'name');
    if (!p.utility_type) errs.push(fieldError_('utility_type', 'REQUIRED'));
  } else {
    if (p.name_vi !== undefined || p.name_zh !== undefined) requireOneLang_(errs, p, cur0, 'name');
    if (p.utility_type !== undefined && p.utility_type !== cur0.utility_type) errs.push(fieldError_('utility_type', 'METER_TYPE_FIXED'));
    if (p.opening_value !== undefined || p.opening_at !== undefined) errs.push(fieldError_('opening_value', 'INVALID_VALUE'));
  }
  checkMeterFields_(p, errs);
  // Ngưỡng thất thoát riêng (d1.27): cột Meters.loss_tol_pct chỉ có sau migrateSchema 1.6.0; ô trống = dùng ngưỡng chung
  var tolSet = p.loss_tol_pct !== undefined;
  var tolVal = tolSet ? lossTolNum_(p.loss_tol_pct) : null;
  if (tolSet && !balReady_()) {
    if (tolVal !== null) errs.push(fieldError_('loss_tol_pct', 'MIGRATE_REQUIRED'));
    tolSet = false;
  }
  if (!add && p.active === false && cur0.active !== false && !trimStr_(p.reason)) errs.push(fieldError_('reason', 'REQUIRED'));
  if (errs.length) throw validationError_(errs);
  if (cur0) assertMeterArea_(ctx, cur0);
  var newArea = p.area_id !== undefined ? trimStr_(p.area_id) : (cur0 ? String(cur0.area_id || '') : '');
  if (!areaAllowed_(ctx.user, newArea)) throw validationError_([fieldError_('area_id', 'AREA_FORBIDDEN')]);
  var trF = ['name', 'position'].filter(function (f) { return p[f + '_vi'] !== undefined || p[f + '_zh'] !== undefined; });
  var tr = trF.length ? applyTranslations_('Meters', trF, p, cur0) : null;
  return executeWrite_(ctx, {
    entity_type: 'METER', entity_id: p.meter_id,
    build: function (st) {
      var e2 = [];
      var su = {};
      var nowIso = isoVN_(now_());
      var writes = [];
      var row, before = null;
      if (add) {
        if (findRowNums_('Meters', 'meter_id', p.meter_id).length) throw validationError_([fieldError_('meter_id', 'ID_EXISTS')]);
      } else {
        row = meterOrThrow_(p.meter_id);
        assertVersion_(ctx, row, 'METER', 'Meters');
        before = clone_(row); delete before.__row;
        row = clone_(row); delete row.__row;
      }
      var type = add ? p.utility_type : row.utility_type;
      if (newArea && (add || newArea !== String(row.area_id || ''))) {
        var area = findOne_('Areas', 'area_id', newArea);
        if (!area || area.archived_at) e2.push(fieldError_('area_id', 'NOT_FOUND'));
        else if (area.active === false) e2.push(fieldError_('area_id', 'INVALID_VALUE'));
      }
      if (p.parent_meter_id) {
        var all = {};
        readRows_('Meters').forEach(function (m) { all[m.meter_id] = m; });
        assertMeterParent_(p.meter_id, p.parent_meter_id, type, all, e2);
      }
      var code = trimStr_(p.meter_code).toUpperCase();
      if (code && (add || code !== row.meter_code) && codeExists_('Meters', 'meter_code', code)) e2.push(fieldError_('meter_code', 'CODE_DUPLICATE'));
      if (e2.length) throw validationError_(e2);
      if (add) {
        var segId = uuid_();
        var mult = p.multiplier !== undefined && p.multiplier !== '' && p.multiplier !== null ? meterNum_(p.multiplier, MULTIPLIER_MAX_) : 1;
        var openAt = p.opening_at ? normTime_(p.opening_at) : nowIso;
        var hasOpen = p.opening_value !== undefined && p.opening_value !== '' && p.opening_value !== null;
        if (hasOpen) assertMeterOpen_(openAt, { meter_id: p.meter_id, area_id: newArea }, 'opening_at', meterLocks_());
        row = cNew_(ctx, {
          meter_id: p.meter_id, meter_code: code || allocCode_(st, su, 'METER'), name_vi: tr ? tr.values.name_vi : '', name_zh: tr ? tr.values.name_zh : '',
          utility_type: type, area_id: newArea, parent_meter_id: p.parent_meter_id || '', current_segment_id: segId,
          serial: trimStr_(p.serial), unit: UTILITY_UNIT_[type], multiplier: mult, read_freq: p.read_freq || METER_READ_FREQ_DEFAULT_,
          position_vi: tr && tr.values.position_vi !== undefined ? tr.values.position_vi : '',
          position_zh: tr && tr.values.position_zh !== undefined ? tr.values.position_zh : '',
          qr_key: meterQrKey_(), active: true, note: trimStr_(p.note), i18n_meta: tr ? tr.meta : {}
        });
        if (tolSet) row.loss_tol_pct = tolVal === null ? '' : tolVal;
        var seg = cNew_(ctx, {
          segment_id: segId, meter_id: p.meter_id, serial: row.serial, start_at: openAt, end_at: '', opening_value: hasOpen ? meterNum_(p.opening_value) : '',
          closing_value: '', multiplier: mult, event_id: '', status: 'ACTIVE', seq_no: 1
        });
        writes.push({ sheet: 'Meters', mode: 'insert', row: row });
        writes.push({ sheet: 'MeterSegments', mode: 'insert', row: seg });
        if (hasOpen) {
          writes.push({ sheet: 'MeterReadings', mode: 'insert', row: cNew_(ctx, {
            reading_id: uuid_(), meter_id: p.meter_id, meter_segment_id: segId, measured_at: openAt, cumulative_value: seg.opening_value,
            multiplier_at_reading: mult, reading_user_id: ctx.user.user_id, status: 'VALID', note_vi: '', note_zh: '', i18n_meta: {},
            reading_kind: 'SEGMENT_OPENING', event_id: '', edit_reason: '', void_reason: ''
          }) });
        }
      } else {
        if (code) row.meter_code = code;
        if (tr) {
          trF.forEach(function (f) { row[f + '_vi'] = tr.values[f + '_vi']; row[f + '_zh'] = tr.values[f + '_zh']; });
          row.i18n_meta = Object.assign({}, row.i18n_meta || {});
          trF.forEach(function (f) { if (tr.meta[f]) row.i18n_meta[f] = tr.meta[f]; else delete row.i18n_meta[f]; });
        }
        if (p.area_id !== undefined) {
          // Đổi khu vực (d1.47): mọi máy tải lại toàn bộ như khi máy đổi khu vực — người khu vực mới nhận cả giai đoạn, chỉ số cũ
          if (newArea !== String(row.area_id || '')) {
            su.data_rev = ['INT', Number(stateGet_(st, 'data_rev', 0)) + 1];
            writes = writes.concat(meterMoveWrites_([{ id: row.meter_id, from: String(row.area_id || ''), to: newArea }])); // tháng đã chốt vẫn khóa theo khu vực cũ (d1.51)
          }
          row.area_id = newArea;
        }
        if (p.parent_meter_id !== undefined) row.parent_meter_id = p.parent_meter_id || '';
        if (p.serial !== undefined) row.serial = trimStr_(p.serial);
        if (p.note !== undefined) row.note = trimStr_(p.note);
        if (p.read_freq !== undefined) row.read_freq = p.read_freq;
        if (tolSet) row.loss_tol_pct = tolVal === null ? '' : tolVal;
        var segs = meterSegments_(row.meter_id);
        var curSeg = segs[segs.length - 1];
        var segUpd = null;
        var segRow = function () { if (!segUpd) { segUpd = clone_(curSeg); delete segUpd.__row; } return segUpd; };
        if (p.multiplier !== undefined && p.multiplier !== '' && p.multiplier !== null && meterNum_(p.multiplier, MULTIPLIER_MAX_) !== Number(row.multiplier)) {
          var used = curSeg && findAll_('MeterReadings', 'meter_id', row.meter_id).some(function (r) { return r.meter_segment_id === curSeg.segment_id && r.status !== 'VOID' && !r.archived_at; });
          if (used) throw validationError_([fieldError_('multiplier', 'MULTIPLIER_NEEDS_EVENT')]);
          row.multiplier = meterNum_(p.multiplier, MULTIPLIER_MAX_);
          if (curSeg) segRow().multiplier = row.multiplier;
        }
        // Sửa số serial (nhập nhầm) đổi theo giai đoạn hiện tại; thay đồng hồ thật thì ghi sự kiện thay (Phiên 3)
        if (p.serial !== undefined && curSeg && curSeg.serial !== row.serial) segRow().serial = row.serial;
        if (segUpd) { cUpdate_(ctx, segUpd); writes.push({ sheet: 'MeterSegments', mode: 'update', row: segUpd }); }
        if (p.active !== undefined) row.active = p.active !== false;
        cUpdate_(ctx, row);
        writes.unshift({ sheet: 'Meters', mode: 'update', row: row });
      }
      var after = clone_(row); delete after.__row;
      return {
        writes: writes, state: su,
        result: { entity_type: 'METER', entity_id: row.meter_id, display_code: row.meter_code, qr_key: row.qr_key, record_version: row.record_version, record: projectRow_(ctx, row) },
        record_version: row.record_version,
        audit: { entity_type: 'METER', entity_id: row.meter_id, before_json: before, after_json: after, reason: trimStr_(p.reason).slice(0, 300) }
      };
    }
  });
}

/* ---------------- Chỉ số (reading.create, reading.edit) ---------------- */

function readingOrThrow_(id) {
  if (!isUuidV4_(id)) throw validationError_([fieldError_('reading_id', 'ID_INVALID')]);
  var r = findOne_('MeterReadings', 'reading_id', id);
  if (!r || r.archived_at) throw apiError_('NOT_FOUND');
  return r;
}

/** Hai lần đọc cùng đồng hồ, cùng giai đoạn, cùng lúc đọc */
function readingDuplicate_(rows, segId, ms, exceptId) {
  return rows.some(function (r) { return r.reading_id !== exceptId && r.status !== 'VOID' && !r.archived_at && r.meter_segment_id === segId && tms_(r.measured_at) === ms; });
}

/** Lần hợp lệ liền trước cùng giai đoạn (app hiện tiêu thụ từ lần đọc trước) */
function prevValidReading_(rows, segId, ms, exceptId) {
  var prev = null;
  rows.forEach(function (r) {
    if (r.reading_id === exceptId || r.meter_segment_id !== segId || r.status !== 'VALID' || r.archived_at || tms_(r.measured_at) >= ms) return;
    if (!prev || tms_(r.measured_at) > tms_(prev.measured_at)) prev = r;
  });
  return prev;
}

/* ---------------- Ghi chỉ số trên bản trong bộ nhớ (reading.create, nhập Excel — d1.9) ---------------- */

/**
 * Bản trong bộ nhớ của một đồng hồ để lập kế hoạch ghi nhiều chỉ số liên tiếp (nhập Excel): giai đoạn và chỉ số (đã bỏ __row),
 * dòng đã đổi (w: khóa → {sheet, mode, row}, order: thứ tự ghi). Dòng đã có chỉ tăng record_version một lần dù đổi nhiều lần.
 * untilMs: meterLockedUntil_ của đồng hồ (chỉ số của tháng đã chốt giữ nguyên trạng thái).
 */
function meterMem_(segs, all, untilMs) {
  var strip = function (r) { var x = clone_(r); delete x.__row; return x; };
  return { segs: segsFromBaseline_(segs, all).map(strip), all: all.map(strip), w: {}, order: [], untilMs: untilMs || null };
}

/** Ghi nhận dòng đổi (row là chính đối tượng trong mem). mode insert: dòng mới (đã cNew_) */
function memTouch_(ctx, mem, sheet, row, mode) {
  var k = sheet + ':' + row[sheetSchema_(sheet).key];
  if (mem.w[k]) return row;
  if (mode !== 'insert') cUpdate_(ctx, row);
  mem.w[k] = { sheet: sheet, mode: mode || 'update', row: row };
  mem.order.push(k);
  return row;
}

function memWrites_(mem) {
  return mem.order.map(function (k) { return mem.w[k]; });
}

/** Tính lại trạng thái VALID/NEEDS_REVIEW các chỉ số của những giai đoạn segIds; fresh: {reading_id: true} dòng mới (đặt thẳng). Trả id đã đổi */
function memRecheck_(ctx, mem, segIds, fresh) {
  var flipped = [];
  Object.keys(segIds).forEach(function (sid) {
    var rows = mem.all.filter(function (r) { return r.meter_segment_id === sid; });
    var st = segmentStatuses_(rows, mem.untilMs);
    rows.forEach(function (r) {
      if (r.status === 'VOID' || !st[r.reading_id] || r.status === st[r.reading_id]) return;
      r.status = st[r.reading_id];
      if (fresh && fresh[r.reading_id]) return;
      memTouch_(ctx, mem, 'MeterReadings', r);
      flipped.push(r.reading_id);
    });
  });
  return flipped;
}

/** Máy chủ đã chạy migrateSchema 1.7.0: cột MeterReadings.estimated (số ước lượng, d1.36) */
function estReady_(st) {
  try {
    var v = st ? stateGet_(st, 'schema_version', '') : sysStateCached_().schema_version;
    return cmpVersion_(v || '0', METER_EST_SCHEMA_) >= 0;
  } catch (e) { return false; }
}

/** Kiểm trường estimated của reading.create / reading.edit: phải true/false; true mà chưa migrate 1.7.0 → MIGRATE_REQUIRED */
function estFieldCheck_(p, errs) {
  if (p.estimated === undefined || p.estimated === null) return;
  if (typeof p.estimated !== 'boolean') { errs.push(fieldError_('estimated', 'INVALID_VALUE')); return; }
  if (p.estimated && !estReady_()) errs.push(fieldError_('estimated', 'MIGRATE_REQUIRED'));
}

/** Số ước lượng (d1.36) — ô BOOL hoặc chữ "true" */
function isEstReading_(r) { return !!r && (r.estimated === true || r.estimated === 'TRUE' || r.estimated === 'true'); }

/** Mốc gốc hiện tại: số mở của giai đoạn đầu (không do sự kiện) */
function baselineReading_(all, firstSeg) {
  if (!firstSeg) return null;
  return all.filter(function (r) { return r.meter_segment_id === firstSeg.segment_id && r.reading_kind === 'SEGMENT_OPENING' && r.status !== 'VOID'; })[0] || null;
}

/**
 * Lập kế hoạch ghi một chỉ số lên bản trong bộ nhớ (kiểm hết rồi mới đổi mem). q: {reading_id, at (đã chuẩn +07:00), val, note_vi,
 * note_zh, i18n_meta}. Quy tắc (như M&E d4.44, thêm d1.9):
 *  - đồng hồ chưa có số mở và chưa có chỉ số nào: lần đọc đầu là mốc gốc (SEGMENT_OPENING) của giai đoạn đầu;
 *  - d1.9: lúc đọc sớm hơn mốc gốc của giai đoạn đầu (chép sổ giấy cũ sau khi đã đọc trên app) → thành mốc gốc mới, mốc gốc cũ
 *    thành chỉ số thường; số phải không lớn hơn mốc gốc cũ (READING_ABOVE_BASELINE);
 *  - còn lại thuộc giai đoạn chứa lúc đọc; nhỏ hơn số trước → NEEDS_REVIEW (lần ghi trước được giữ).
 * Trả {row, seg, kind, prev, flipped, baseline_moved}.
 */
function planReading_(ctx, m, mem, q) {
  var ms = tms_(q.at);
  var segs = mem.segs, all = mem.all;
  var seg = segmentAt_(segs, ms);
  var first = segs[0] || null;
  var kind = 'REGULAR', mode = '';
  var ob = null;
  var firstEmpty = first && segs.length === 1 && (first.opening_value === null || first.opening_value === '') &&
    !all.some(function (r) { return r.status !== 'VOID'; });
  if (firstEmpty) { seg = first; kind = 'SEGMENT_OPENING'; mode = 'FIRST'; }
  else if (!seg && first && ms < tms_(first.start_at)) {
    ob = baselineReading_(all, first);
    if (ob && !ob.event_id) {
      if (milli_(q.val) > milli_(ob.cumulative_value)) throw validationError_([fieldError_('cumulative_value', 'READING_ABOVE_BASELINE')]);
      seg = first; kind = 'SEGMENT_OPENING'; mode = 'EXTEND';
    }
  }
  if (!seg) throw validationError_([fieldError_('measured_at', 'READING_BEFORE_START')]);
  // Số ước lượng (d1.36) không làm mốc gốc: mốc gốc phải là số đọc thật
  if (q.est && mode) throw validationError_([fieldError_('estimated', 'READING_EST_BASELINE')]);
  if (readingDuplicate_(all, seg.segment_id, ms, null)) throw validationError_([fieldError_('measured_at', 'READING_DUPLICATE')]);
  var prev = mode ? null : prevValidReading_(all, seg.segment_id, ms, null);
  // Đủ điều kiện: đổi bản trong bộ nhớ
  if (mode) {
    seg.opening_value = q.val;
    seg.start_at = q.at;
    memTouch_(ctx, mem, 'MeterSegments', seg);
    if (ob) { ob.reading_kind = 'REGULAR'; memTouch_(ctx, mem, 'MeterReadings', ob); }
  }
  var row = cNew_(ctx, {
    reading_id: q.reading_id, meter_id: m.meter_id, meter_segment_id: seg.segment_id, measured_at: q.at, cumulative_value: q.val,
    multiplier_at_reading: seg.multiplier, reading_user_id: ctx.user.user_id, status: 'VALID',
    note_vi: q.note_vi || '', note_zh: q.note_zh || '', i18n_meta: q.i18n_meta || {},
    reading_kind: kind, event_id: '', edit_reason: '', void_reason: '', estimated: !!q.est
  });
  all.push(row);
  memTouch_(ctx, mem, 'MeterReadings', row, 'insert');
  var segIds = {}; segIds[seg.segment_id] = true;
  var fresh = {}; fresh[row.reading_id] = true;
  var flipped = memRecheck_(ctx, mem, segIds, fresh);
  return { row: row, seg: seg, kind: kind, prev: prev, flipped: flipped, baseline_moved: mode === 'EXTEND' };
}

/**
 * reading.create (cấp 2+, khu vực mình; offline được): {reading_id, meter_id, cumulative_value, measured_at, note_vi/zh?}.
 * Ảnh đồng hồ (tùy chọn) gửi sau bằng doc.upload {entity_type: READING, entity_id: reading_id, kind: PHOTO_METER}.
 * Lần đọc đầu tiên của đồng hồ chưa có số mở là mốc gốc (SEGMENT_OPENING). Chỉ số nhỏ hơn lần trước → NEEDS_REVIEW (lưu, không chặn).
 * Lúc đọc sớm hơn mốc gốc (giai đoạn đầu): thành mốc gốc mới (d1.9, nhập bù sổ giấy cũ).
 * Ghi đúng lúc đọc thực tế (chép sổ giấy: số đọc sáng ngày X+1 thì ghi ngày X+1 — bài học M&E d4.39).
 * estimated: true (d1.36, cần schema 1.7.0) = số ước lượng tự nhập cho ngày nghỉ không đọc đồng hồ (ghi lúc của ngày nghỉ đó); không
 * làm mốc gốc (READING_EST_BASELINE); tính kỳ như số đọc nhưng số đọc thật cùng cửa sổ được ưu tiên; báo cáo đánh dấu ≈.
 */
function readingCreate_(ctx) {
  assertMeterReady_();
  var p = ctx.req.payload || {};
  var errs = [];
  if (!isUuidV4_(p.reading_id)) errs.push(fieldError_('reading_id', 'ID_INVALID'));
  if (!isUuidV4_(p.meter_id)) errs.push(fieldError_('meter_id', p.meter_id ? 'ID_INVALID' : 'REQUIRED'));
  var val = meterNum_(p.cumulative_value);
  if (val === null) errs.push(fieldError_('cumulative_value', p.cumulative_value === '' || p.cumulative_value === undefined || p.cumulative_value === null ? 'REQUIRED' : 'INVALID_VALUE'));
  if (!p.measured_at) errs.push(fieldError_('measured_at', 'REQUIRED')); else checkTimeField_(p, 'measured_at', errs);
  ['note_vi', 'note_zh'].forEach(function (f) { if (p[f] !== undefined && String(p[f] || '').length > 200) errs.push(fieldError_(f, 'INVALID_VALUE')); });
  if (Number(ctx.req.expected_version || 0) !== 0) errs.push(fieldError_('expected_version', 'INVALID_VALUE'));
  estFieldCheck_(p, errs);
  if (errs.length) throw validationError_(errs);
  var m0 = meterOrThrow_(p.meter_id);
  assertMeterArea_(ctx, m0);
  var tr = (trimStr_(p.note_vi) || trimStr_(p.note_zh)) ? applyTranslations_('MeterReadings', ['note'], p, null) : null;
  return executeWrite_(ctx, {
    entity_type: 'METER_READING', entity_id: p.reading_id,
    build: function () {
      if (findRowNums_('MeterReadings', 'reading_id', p.reading_id).length) throw validationError_([fieldError_('reading_id', 'ID_EXISTS')]);
      var m = meterOrThrow_(p.meter_id);
      if (m.active === false) throw validationError_([fieldError_('meter_id', 'METER_INACTIVE')]);
      var at = normTime_(p.measured_at);
      var lc = meterLocks_();
      assertMeterOpen_(at, m, 'measured_at', lc);
      var mem = meterMem_(meterSegments_(m.meter_id), findAll_('MeterReadings', 'meter_id', m.meter_id).filter(function (r) { return !r.archived_at; }), meterLockedUntil_(m, lc));
      var pl = planReading_(ctx, m, mem, {
        reading_id: p.reading_id, at: at, val: val, est: p.estimated === true,
        note_vi: tr ? tr.values.note_vi : '', note_zh: tr ? tr.values.note_zh : '', i18n_meta: tr ? tr.meta : {}
      });
      var row = pl.row, prev = pl.prev;
      return {
        writes: memWrites_(mem),
        result: {
          entity_type: 'METER_READING', entity_id: row.reading_id, record_version: 1, status: row.status, record: projectRow_(ctx, row),
          previous: prev ? { reading_id: prev.reading_id, cumulative_value: prev.cumulative_value, measured_at: prev.measured_at } : null,
          consumption: prev && row.status === 'VALID' ? segUse_(prev.cumulative_value, row.cumulative_value, pl.seg.multiplier) : null,
          flipped: pl.flipped, baseline_moved: pl.baseline_moved
        },
        record_version: 1,
        audit: { entity_type: 'METER', entity_id: m.meter_id, before_json: null, after_json: { reading_id: row.reading_id, cumulative_value: val, measured_at: at, status: row.status, reading_kind: pl.kind, estimated: row.estimated === true } }
      };
    }
  });
}

/**
 * reading.edit: {reading_id, cumulative_value?, measured_at?, note_vi/zh?, status?: VOID | VALID, estimated? (d1.36), reason (bắt buộc)}.
 * Người đọc (cấp 2) sửa/hủy chỉ số của mình trong reading_self_edit_hours (mặc định 24 giờ) kể từ lúc ghi; cấp 3/4 sửa/hủy chỉ số
 * của mình bất cứ lúc nào và của người khác thuộc khu vực mình. Chỉ số đã hủy giữ nguyên (gạch), đặt lại VALID khi status = VALID.
 * Số mở/chốt của giai đoạn chỉ sửa giá trị, không hủy; riêng mốc gốc (giai đoạn 1, không do sự kiện) dời được lúc đọc sớm hơn mọi chỉ số khác.
 */
function readingEdit_(ctx) {
  assertMeterReady_();
  var p = ctx.req.payload || {};
  var errs = [];
  if (!trimStr_(p.reason)) errs.push(fieldError_('reason', 'REQUIRED'));
  if (String(p.reason || '').length > 300) errs.push(fieldError_('reason', 'INVALID_VALUE'));
  if (p.cumulative_value !== undefined && meterNum_(p.cumulative_value) === null) errs.push(fieldError_('cumulative_value', 'INVALID_VALUE'));
  if (p.measured_at !== undefined && !p.measured_at) errs.push(fieldError_('measured_at', 'REQUIRED'));
  checkTimeField_(p, 'measured_at', errs);
  if (p.status !== undefined && ['VOID', 'VALID'].indexOf(p.status) < 0) errs.push(fieldError_('status', 'INVALID_VALUE'));
  ['note_vi', 'note_zh'].forEach(function (f) { if (p[f] !== undefined && String(p[f] || '').length > 200) errs.push(fieldError_(f, 'INVALID_VALUE')); });
  estFieldCheck_(p, errs);
  if (errs.length) throw validationError_(errs);
  var r0 = readingOrThrow_(p.reading_id);
  var tr = (p.note_vi !== undefined || p.note_zh !== undefined) ? applyTranslations_('MeterReadings', ['note'], p, r0) : null;
  return executeWrite_(ctx, {
    entity_type: 'METER_READING', entity_id: p.reading_id,
    build: function () {
      var r = readingOrThrow_(p.reading_id);
      var lvl = Number(ctx.user.role_level);
      var own = r.reading_user_id === ctx.user.user_id;
      var m = meterOrThrow_(r.meter_id);
      if (!own) {
        if (lvl < 3) throw apiError_('FORBIDDEN');
        assertMeterArea_(ctx, m);
      } else if (lvl < 3) {
        var hrs = Number(setting_('reading_self_edit_hours') || 24);
        if (now_().getTime() - tms_(r.created_at) > hrs * 3600000) throw validationError_([fieldError_('reading_id', 'EDIT_WINDOW_PASSED')]);
        // Người đọc sửa được mốc gốc do chính mình ghi (lần đọc đầu), không sửa số chốt/mở do sự kiện sinh ra
        if (r.event_id) throw apiError_('FORBIDDEN');
      }
      assertVersion_(ctx, r, 'METER_READING', 'MeterReadings');
      var all = findAll_('MeterReadings', 'meter_id', m.meter_id).filter(function (x) { return !x.archived_at; });
      var segs = segsFromBaseline_(meterSegments_(m.meter_id), all);
      var before = { cumulative_value: r.cumulative_value, measured_at: r.measured_at, status: r.status, note_vi: r.note_vi, note_zh: r.note_zh, estimated: r.estimated === true };
      var row = clone_(r); delete row.__row;
      var bound = isBoundKind_(r.reading_kind);
      var curSeg = segs.filter(function (s) { return s.segment_id === r.meter_segment_id; })[0] || null;
      var newAt = p.measured_at !== undefined ? normTime_(p.measured_at) : r.measured_at;
      var timeChanged = newAt !== r.measured_at;
      // Tháng đã chốt (d1.22): chỉ số cũ hoặc lúc đọc mới thuộc / trước tháng đã chốt → không sửa được
      var lc = meterLocks_();
      assertMeterOpen_(r.measured_at, m, 'measured_at', lc);
      if (timeChanged) assertMeterOpen_(newAt, m, 'measured_at', lc);
      // Mốc gốc (giai đoạn 1, không do sự kiện): dời lúc đọc được nếu vẫn sớm hơn mọi chỉ số khác của giai đoạn
      var baseline = bound && r.reading_kind === 'SEGMENT_OPENING' && !r.event_id && curSeg && Number(curSeg.seq_no) === 1;
      if (bound && p.status === 'VOID') throw validationError_([fieldError_('reading_id', 'SEGMENT_BOUND_FIXED')]);
      if (bound && timeChanged) {
        var others = all.filter(function (x) { return x.reading_id !== r.reading_id && x.meter_segment_id === r.meter_segment_id && x.status !== 'VOID'; });
        if (!baseline || others.some(function (x) { return tms_(x.measured_at) <= tms_(newAt); })) throw validationError_([fieldError_('measured_at', 'SEGMENT_BOUND_FIXED')]);
      }
      if (p.cumulative_value !== undefined) row.cumulative_value = meterNum_(p.cumulative_value);
      // Số ước lượng (d1.36): mốc gốc, số mở/chốt do sự kiện luôn là số đọc thật
      if (typeof p.estimated === 'boolean') {
        if (p.estimated && bound) throw validationError_([fieldError_('estimated', 'READING_EST_BASELINE')]);
        row.estimated = p.estimated;
      }
      if (tr) { row.note_vi = tr.values.note_vi; row.note_zh = tr.values.note_zh; row.i18n_meta = Object.assign({}, row.i18n_meta || {}, tr.meta); }
      var oldSeg = r.meter_segment_id;
      var writes = [];
      if (timeChanged) {
        row.measured_at = newAt;
        if (!bound) {
          var seg = segmentAt_(segs, tms_(newAt));
          if (!seg) throw validationError_([fieldError_('measured_at', 'READING_BEFORE_START')]);
          row.meter_segment_id = seg.segment_id;
          row.multiplier_at_reading = seg.multiplier;
        }
      }
      if (p.status === 'VOID') { row.status = 'VOID'; row.void_reason = trimStr_(p.reason).slice(0, 300); }
      else if (p.status === 'VALID' && r.status === 'VOID') { row.status = 'VALID'; row.void_reason = ''; }
      if (row.status !== 'VOID' && readingDuplicate_(all, row.meter_segment_id, tms_(row.measured_at), row.reading_id)) throw validationError_([fieldError_('measured_at', 'READING_DUPLICATE')]);
      row.edit_reason = trimStr_(p.reason).slice(0, 300);
      cUpdate_(ctx, row);
      // Số mở/chốt sửa giá trị (hoặc dời mốc gốc): giai đoạn đổi theo
      if (bound && curSeg && (p.cumulative_value !== undefined || timeChanged)) {
        var s2 = clone_(curSeg); delete s2.__row;
        if (r.reading_kind === 'SEGMENT_OPENING') s2.opening_value = row.cumulative_value; else s2.closing_value = row.cumulative_value;
        if (timeChanged && baseline) s2.start_at = newAt;
        cUpdate_(ctx, s2);
        writes.push({ sheet: 'MeterSegments', mode: 'update', row: s2 });
      }
      var replaced = all.map(function (x) { return x.reading_id === row.reading_id ? row : x; });
      var bySeg = {};
      [oldSeg, row.meter_segment_id].forEach(function (sid) { bySeg[sid] = replaced.filter(function (x) { return x.meter_segment_id === sid; }); });
      var skip = {}; skip[row.reading_id] = row;
      var flipped = recheckSegments_(ctx, bySeg, writes, skip, meterLockedUntil_(m, lc));
      if (p.status === 'VALID' && row.status !== 'VALID') throw validationError_([fieldError_('cumulative_value', 'READING_DECREASED')]);
      // Sửa số mở/chốt làm lần đọc hợp lệ khác thành "cần xem lại" → từ chối (số mở/chốt phải bao các lần đọc của giai đoạn)
      if (bound && writes.some(function (w) { return w.sheet === 'MeterReadings' && flipped.indexOf(w.row.reading_id) >= 0 && w.row.status === 'NEEDS_REVIEW'; })) {
        throw validationError_([fieldError_('cumulative_value', 'READING_DECREASED')]);
      }
      writes.unshift({ sheet: 'MeterReadings', mode: 'update', row: row });
      return {
        writes: writes,
        result: { entity_type: 'METER_READING', entity_id: row.reading_id, record_version: row.record_version, status: row.status, record: projectRow_(ctx, row), flipped: flipped },
        record_version: row.record_version,
        audit: {
          entity_type: 'METER', entity_id: m.meter_id, before_json: before,
          after_json: { reading_id: row.reading_id, cumulative_value: row.cumulative_value, measured_at: row.measured_at, status: row.status, note_vi: row.note_vi, estimated: row.estimated === true },
          reason: trimStr_(p.reason).slice(0, 300)
        }
      };
    }
  });
}
