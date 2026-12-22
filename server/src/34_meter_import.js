/* 34_meter_import: Điện nước Phiên 3 (d1.9) — nhập Excel đồng hồ + chỉ số (chép sổ giấy cũ). App đọc tệp (sheet meters, readings),
 * chuẩn hóa ô (ngày giờ → ISO +07:00, số, đúng/sai) rồi gửi:
 *  - meter.importCheck (cấp 3, xem trước, không ghi): từng dòng Thêm / Sửa (các cột đổi) / Không đổi / Lỗi; chỉ số: Thêm (mốc gốc,
 *    cần xem lại) / Đã có / Lỗi;
 *  - meter.import (cấp 3, PIN): kiểm lại dưới khóa ghi, còn lỗi thì không ghi gì; hết lỗi thì ghi một lượt, một dòng nhật ký.
 * Đồng hồ: có meter_id hoặc mã đã có → sửa (chỉ cột có trong tệp; ô trống = xóa trừ tên/loại/tần suất/hệ số/đang dùng giữ nguyên), không có →
 * thêm (mã trống = máy chủ cấp DH-0001…). Xuất ra rồi nhập lại nguyên tệp = không đổi.
 * Chỉ số: chỉ thêm; ghi theo thứ tự lúc đọc dù tệp đảo thứ tự (cùng quy tắc reading.create: mốc gốc, sớm hơn mốc gốc thành mốc gốc mới,
 * nhỏ hơn số trước → Cần xem lại); trùng đúng lúc đọc và cùng số → Đã có (bỏ qua), khác số → lỗi trùng. Người đọc = người nhập. */

var METER_IMPORT_MAX_METERS_ = 300;
var METER_IMPORT_MAX_READINGS_ = 3000;
var METER_IMPORT_MAX_ERRORS_ = 300;
var METER_IMPORT_FIELDS_ = ['meter_id', 'meter_code', 'name_vi', 'name_zh', 'utility_type', 'area_code', 'parent_meter_code', 'read_freq',
  'multiplier', 'serial', 'position_vi', 'position_zh', 'note', 'opening_value', 'opening_at', 'active', 'loss_tol_pct', 'record_version'];

function impBlank_(v) { return v === undefined || v === null || (typeof v === 'string' && v.trim() === ''); }
function impStr_(v) { return impBlank_(v) ? '' : String(v).trim(); }
/** Ô số của tệp nhập: chữ "12.345" không rõ 12 345 hay 12,345 → null (báo sai, d1.51); ô số thật và chữ rõ ràng như meterNum_ */
function impNum_(v, max) { return typeof v === 'string' && /^[1-9]\d{0,2}[.,]\d{3}$/.test(v.trim()) ? null : meterNum_(v, max); }

/** Kiểm khung payload (cỡ, kiểu dòng) */
function meterImportPayload_(ctx) {
  var p = ctx.req.payload || {};
  var meters = Array.isArray(p.meters) ? p.meters : [];
  var readings = Array.isArray(p.readings) ? p.readings : [];
  var errs = [];
  if (!meters.length && !readings.length) errs.push(fieldError_('file', 'IMPORT_EMPTY'));
  if (meters.length > METER_IMPORT_MAX_METERS_) errs.push(fieldError_('meters', 'IMPORT_TOO_MANY'));
  if (readings.length > METER_IMPORT_MAX_READINGS_) errs.push(fieldError_('readings', 'IMPORT_TOO_MANY'));
  if (meters.concat(readings).some(function (r) { return !r || typeof r !== 'object' || Array.isArray(r); })) errs.push(fieldError_('file', 'INVALID_VALUE'));
  if (errs.length) throw validationError_(errs);
  return { file_name: String(p.file_name || '').slice(0, 120), meters: meters, readings: readings };
}

/** qr_key đang dùng (đồng hồ, máy) — cấp tem mới không trùng mà không tìm từng cái trên bảng */
function qrKeysInUse_() {
  var used = {};
  ['Meters', 'Machines'].forEach(function (s) { readCols_(s, ['qr_key']).forEach(function (r) { if (r.qr_key) used[r.qr_key] = true; }); });
  return used;
}

/**
 * Lập kế hoạch nhập (dùng cho xem trước và khi ghi). opts: {commit, st, su (bộ đếm mã), tr: {i: kết quả dịch tên/vị trí dòng đồng hồ i}}.
 * Trả {meters: [kết quả dòng], readings: [kết quả dòng], counts, errors (phẳng, có sheet + row), writes (commit), tr_needs}.
 */
function meterImportPlan_(ctx, p, opts) {
  opts = opts || {};
  var nowIso = isoVN_(now_());
  var nowMs = nowEffMs_();
  var reg = { w: {}, order: [] };
  var allMeters = readRows_('Meters').filter(function (m) { return !m.archived_at; });
  var byId = {}, byCode = {};
  allMeters.forEach(function (m) { byId[m.meter_id] = m; byCode[String(m.meter_code).toUpperCase()] = m; });
  var areas = readRows_('Areas').filter(function (a) { return !a.archived_at; });
  var areaByKey = {};
  areas.forEach(function (a) { areaByKey[String(a.area_code || '').toUpperCase()] = a; areaByKey['#' + a.area_id] = a; });
  var segsBy = {};
  readRows_('MeterSegments').forEach(function (s) { if (!s.archived_at) (segsBy[s.meter_id] = segsBy[s.meter_id] || []).push(s); });
  Object.keys(segsBy).forEach(function (k) { segsBy[k].sort(function (a, b) { return Number(a.seq_no) - Number(b.seq_no); }); });
  // Tháng đã chốt (d1.22): chỉ số (cả chỉ số ban đầu của đồng hồ mới) thuộc / trước tháng đã chốt của khu vực → lỗi dòng MONTH_LOCKED
  // m: đồng hồ {meter_id, area_id} theo khu vực trước khi nhập (tệp đổi khu vực không mở được tháng đã chốt, d1.51)
  var lc = meterLocks_();
  var moves = []; // đồng hồ đổi khu vực trong tệp
  var lockErr = function (at, m, field, row) {
    var lk = (lc.act.length || archiveUntil_()) && at ? meterLockAt_(at, m, lc) : null;
    return lk ? monthLockedErr_(field, lk.ym, row) : null;
  };
  var errors = [];
  var counts = { meters_add: 0, meters_update: 0, meters_same: 0, readings_add: 0, readings_same: 0, readings_review: 0, baseline_moved: 0, flipped: 0, errors: 0 };
  var trNeeds = [];
  var tolReady = balReady_();
  var estReadyImp = estReady_();

  /* ---- Sheet meters ---- */
  var mres = [];
  var target = {};        // meter_id → chỉ số dòng (một đồng hồ hai dòng)
  var finalBy = {};       // meter_id → trạng thái sau nhập {meter_id, meter_code, utility_type, area_id, parent_meter_id, active, isNew}
  allMeters.forEach(function (m) { finalBy[m.meter_id] = { meter_id: m.meter_id, meter_code: m.meter_code, utility_type: m.utility_type, area_id: m.area_id, parent_meter_id: m.parent_meter_id, active: m.active !== false, cur: m }; });
  var fileCodes = {};
  p.meters.forEach(function (rr, i) {
    var res = { i: i, row: Number(rr.row) || i + 3, action: 'SAME', meter_code: '', name: impStr_(rr.name_vi) || impStr_(rr.name_zh), changes: [], errors: [] };
    mres.push(res);
    var err = function (f, code) { res.errors.push(fieldError_(f, code, res.row)); };
    var has = function (f) { return Object.prototype.hasOwnProperty.call(rr, f) && rr[f] !== undefined; };
    var code = impStr_(rr.meter_code).toUpperCase();
    var cur = null;
    if (!impBlank_(rr.meter_id)) {
      cur = byId[impStr_(rr.meter_id)] || null;
      if (!cur) { err('meter_id', 'NOT_FOUND'); return; }
    } else if (code && byCode[code]) cur = byCode[code];
    if (cur) {
      if (target[cur.meter_id] !== undefined) { err('meter_code', 'IMPORT_ROW_DUPLICATE'); return; }
      target[cur.meter_id] = i;
      if (!areaAllowed_(ctx.user, cur.area_id)) { err('meter_code', 'AREA_FORBIDDEN'); return; }
      if (has('record_version') && !impBlank_(rr.record_version) && Number(rr.record_version) !== Number(cur.record_version || 0)) err('record_version', 'ROW_CHANGED');
    }
    var add = !cur;
    res.action = add ? 'ADD' : 'SAME';
    res.meter_code = cur ? cur.meter_code : code;
    var q = {};       // giống payload meter.edit (chỉ trường đổi)
    var ch = function (f, v) { q[f] = v; res.changes.push(f); };
    // Mã
    if (code) {
      if (!MANUAL_CODE_RE_.test(code)) err('meter_code', 'CODE_INVALID');
      else if ((add || code !== cur.meter_code) && (byCode[code] && (!cur || byCode[code].meter_id !== cur.meter_id) || fileCodes[code])) err('meter_code', 'CODE_DUPLICATE');
      else if (!add && code !== cur.meter_code) ch('meter_code', code);
      if (add) q.meter_code = code;
      fileCodes[code] = true;
    }
    // Tên (ít nhất một thứ tiếng)
    var nv = has('name_vi') ? impStr_(rr.name_vi) : (cur ? String(cur.name_vi || '') : '');
    var nz = has('name_zh') ? impStr_(rr.name_zh) : (cur ? String(cur.name_zh || '') : '');
    if (!nv && !nz) err('name_vi', 'REQUIRED_ONE_LANGUAGE');
    else if (add) { q.name_vi = nv; q.name_zh = nz; }
    else if (nv !== String(cur.name_vi || '') || nz !== String(cur.name_zh || '')) { q.name_vi = nv; q.name_zh = nz; res.changes.push('name'); }
    ['name_vi', 'name_zh'].forEach(function (f) { if (q[f] !== undefined && q[f].length > 200) err(f, 'INVALID_VALUE'); });
    // Loại
    var ut = impStr_(rr.utility_type).toUpperCase();
    if (add) { if (!ut) err('utility_type', 'REQUIRED'); else if (UTILITY_TYPES_.indexOf(ut) < 0) err('utility_type', 'INVALID_VALUE'); else q.utility_type = ut; }
    else if (ut && ut !== cur.utility_type) err('utility_type', UTILITY_TYPES_.indexOf(ut) < 0 ? 'INVALID_VALUE' : 'METER_TYPE_FIXED');
    // Khu vực (mã khu vực lấy từ M&E)
    var areaId = cur ? String(cur.area_id || '') : '';
    if (has('area_code') || add) {
      var ac = impStr_(rr.area_code);
      var a = ac ? (areaByKey[ac.toUpperCase()] || areaByKey['#' + ac]) : null;
      if (ac && !a) err('area_code', 'NOT_FOUND');
      else if (a && a.active === false && a.area_id !== areaId) err('area_code', 'INVALID_VALUE');
      else {
        var na = a ? a.area_id : '';
        if (!areaAllowed_(ctx.user, na)) err('area_code', 'AREA_FORBIDDEN');
        else if (add) q.area_id = na;
        else if (na !== areaId) { ch('area_id', na); areaId = na; }
      }
    }
    // Tần suất đọc, hệ số
    var rf = impStr_(rr.read_freq).toUpperCase();
    if (rf && METER_READ_FREQS_.indexOf(rf) < 0) err('read_freq', 'INVALID_VALUE');
    else if (rf && (add || rf !== (cur.read_freq || METER_READ_FREQ_DEFAULT_))) { if (add) q.read_freq = rf; else ch('read_freq', rf); }
    if (!impBlank_(rr.multiplier)) {
      var mu = impNum_(rr.multiplier, MULTIPLIER_MAX_);
      if (mu === null || mu === 0) err('multiplier', 'INVALID_VALUE');
      else if (add) q.multiplier = mu;
      else {
        var segs0 = segsBy[cur.meter_id] || [];
        var curMult = segs0.length ? Number(segs0[segs0.length - 1].multiplier) : Number(cur.multiplier);
        if (milli_(mu) !== milli_(curMult)) {
          res.multiplierUsed = true; // kiểm có chỉ số ở dưới (cần đọc chỉ số)
          ch('multiplier', mu);
        }
      }
    }
    // Ngưỡng thất thoát riêng (d1.27, schema 1.6.0): ô trống = dùng ngưỡng chung; máy chủ chưa migrate thì bỏ qua cột (ô có số → lỗi)
    if (has('loss_tol_pct')) {
      var tolBlank = impBlank_(rr.loss_tol_pct), tolN = tolBlank ? null : lossTolNum_(rr.loss_tol_pct);
      var curTol = cur ? lossTolNum_(cur.loss_tol_pct) : null;
      if (!tolBlank && tolN === null) err('loss_tol_pct', 'INVALID_VALUE');
      else if (!tolBlank && !tolReady) err('loss_tol_pct', 'MIGRATE_REQUIRED');
      else if (tolReady && tolN !== curTol) { if (add) q.loss_tol_pct = tolN; else ch('loss_tol_pct', tolN); }
    }
    // Chữ tùy chọn (ô trống = xóa)
    [['serial', 80], ['note', 500]].forEach(function (x) {
      if (!has(x[0])) return;
      var v = impStr_(rr[x[0]]);
      if (v.length > x[1]) { err(x[0], 'INVALID_VALUE'); return; }
      if (add) q[x[0]] = v; else if (v !== String(cur[x[0]] || '')) ch(x[0], v);
    });
    if (has('position_vi') || has('position_zh')) {
      var pv = has('position_vi') ? impStr_(rr.position_vi) : (cur ? String(cur.position_vi || '') : '');
      var pz = has('position_zh') ? impStr_(rr.position_zh) : (cur ? String(cur.position_zh || '') : '');
      if (pv.length > 200) err('position_vi', 'INVALID_VALUE');
      if (pz.length > 200) err('position_zh', 'INVALID_VALUE');
      if (add) { q.position_vi = pv; q.position_zh = pz; }
      else if (pv !== String(cur.position_vi || '') || pz !== String(cur.position_zh || '')) { q.position_vi = pv; q.position_zh = pz; res.changes.push('position'); }
    }
    // Chỉ số ban đầu: chỉ khi thêm
    var hasOpen = !impBlank_(rr.opening_value), hasOpenAt = !impBlank_(rr.opening_at);
    if (!add && (hasOpen || hasOpenAt)) err('opening_value', 'OPENING_ADD_ONLY');
    else if (add && (hasOpen || hasOpenAt)) {
      if (!hasOpen) err('opening_value', 'REQUIRED');
      else if (impNum_(rr.opening_value) === null) err('opening_value', 'INVALID_VALUE');
      if (!hasOpenAt) err('opening_at', 'REQUIRED');
      else impTimeErr_(String(rr.opening_at), nowMs, function (c) { err('opening_at', c); });
      if (hasOpen && hasOpenAt) { q.opening_value = impNum_(rr.opening_value); q.opening_at = normTime_(String(rr.opening_at)); }
      if (q.opening_at && !res.errors.length) { var le = lockErr(q.opening_at, { meter_id: '', area_id: q.area_id || '' }, 'opening_at', res.row); if (le) res.errors.push(le); }
    }
    // Đang dùng
    if (has('active') && !impBlank_(rr.active)) {
      if (typeof rr.active !== 'boolean') err('active', 'INVALID_VALUE');
      else if (add) q.active = rr.active;
      else if (rr.active !== (cur.active !== false)) ch('active', rr.active);
    }
    // Đồng hồ tổng: xét ở lượt 2 (có thể là đồng hồ mới trong tệp)
    res.parentCode = has('parent_meter_code') ? impStr_(rr.parent_meter_code).toUpperCase() : null;
    res.q = q; res.cur = cur;
    res.meter_id = cur ? cur.meter_id : uuid_();
    if (add) res.meter_code = code;
    finalBy[res.meter_id] = {
      meter_id: res.meter_id, meter_code: q.meter_code || (cur ? cur.meter_code : ''), utility_type: add ? q.utility_type : cur.utility_type,
      area_id: add ? (q.area_id || '') : areaId, parent_meter_id: cur ? cur.parent_meter_id : '',
      active: q.active !== undefined ? q.active : (cur ? cur.active !== false : true), cur: cur, isNew: add, res: res
    };
  });
  // Mã → đồng hồ sau nhập (mã mới trong tệp, mã đổi)
  var codeTo = {};
  Object.keys(finalBy).forEach(function (id) { var f = finalBy[id]; if (f.meter_code) codeTo[String(f.meter_code).toUpperCase()] = f; });
  // Lượt 2: đồng hồ tổng (cùng loại, không vòng)
  mres.forEach(function (res) {
    if (res.parentCode === null || res.parentCode === undefined || !res.q) return;
    var f = finalBy[res.meter_id];
    var pid = '';
    if (res.parentCode) {
      var pf = codeTo[res.parentCode];
      if (!pf) { res.errors.push(fieldError_('parent_meter_code', 'NOT_FOUND', res.row)); return; }
      pid = pf.meter_id;
    } else if (res.cur && res.cur.parent_meter_id) {
      // Đồng hồ tổng ở khu vực người nhập không phụ trách: máy của họ không có nên xuất ra ô trống → giữ nguyên, không coi là bỏ (d1.51)
      var op = byId[res.cur.parent_meter_id];
      if (op && !areaAllowed_(ctx.user, op.area_id)) return;
    }
    if (res.cur ? pid !== String(res.cur.parent_meter_id || '') : !!pid) {
      if (res.cur) { res.q.parent_meter_id = pid; res.changes.push('parent_meter_id'); } else res.q.parent_meter_id = pid;
    }
    f.parent_meter_id = pid;
  });
  mres.forEach(function (res) {
    if (!res.q || res.q.parent_meter_id === undefined || !res.q.parent_meter_id) return;
    var e2 = [];
    assertMeterParent_(res.meter_id, res.q.parent_meter_id, finalBy[res.meter_id].utility_type, finalBy, e2);
    e2.forEach(function (e) { e.field = 'parent_meter_code'; e.row = res.row; res.errors.push(e); });
  });

  /* ---- Sheet readings: đọc chỉ số hiện có của các đồng hồ liên quan ---- */
  var rres = [];
  var touched = {};
  p.readings.forEach(function (rr) { var f = codeTo[impStr_(rr.meter_code).toUpperCase()]; if (f) touched[f.meter_id] = true; });
  mres.forEach(function (res) { if (res.multiplierUsed && res.cur) touched[res.cur.meter_id] = true; });
  var readsBy = {};
  if (Object.keys(touched).length) {
    readRowsWhere_('MeterReadings', ['meter_id'], function (r) { return touched[r.meter_id]; }).forEach(function (r) {
      if (!r.archived_at) (readsBy[r.meter_id] = readsBy[r.meter_id] || []).push(r);
    });
  }
  // Hệ số đổi được khi giai đoạn hiện tại chưa có chỉ số (như meter.edit)
  mres.forEach(function (res) {
    if (!res.multiplierUsed || !res.cur) return;
    var segs = segsBy[res.cur.meter_id] || [];
    var cs = segs[segs.length - 1];
    if (cs && (readsBy[res.cur.meter_id] || []).some(function (r) { return r.meter_segment_id === cs.segment_id && r.status !== 'VOID'; })) {
      res.errors.push(fieldError_('multiplier', 'MULTIPLIER_NEEDS_EVENT', res.row));
    }
  });

  /* ---- Ghi đồng hồ vào bản trong bộ nhớ (thêm: giai đoạn 1 + số mở; sửa: dòng đồng hồ + giai đoạn hiện tại) ---- */
  var su = opts.su || {};
  var seq = null, codesUsed = null, qrUsed = null;
  var mems = {};
  var memOf = function (id) {
    if (!mems[id]) {
      mems[id] = meterMem_(segsBy[id] || [], readsBy[id] || [], byId[id] ? meterLockedUntil_(byId[id], lc) : null);
      mems[id].w = reg.w; mems[id].order = reg.order;
    }
    return mems[id];
  };
  mres.forEach(function (res) {
    if (res.errors.length) { res.action = 'ERROR'; return; }
    if (res.cur && !res.changes.length) { res.action = 'SAME'; counts.meters_same++; return; }
    if (res.cur) { res.action = 'UPDATE'; counts.meters_update++; } else counts.meters_add++;
    var q = res.q, cur = res.cur;
    var trF = ['name', 'position'].filter(function (f) { return q[f + '_vi'] !== undefined; });
    if (trF.length) trNeeds.push({ i: res.i, fields: trF, input: q, cur: cur });
    // Xem trước cũng dựng bản trong bộ nhớ (chỉ số của đồng hồ mới trong tệp mới kiểm được); mã tự cấp, tem QR chỉ khi ghi
    var tr = opts.tr && opts.tr[res.i];
    var setText = function (row) {
      trF.forEach(function (f) {
        row[f + '_vi'] = tr ? tr.values[f + '_vi'] : q[f + '_vi'];
        row[f + '_zh'] = tr ? tr.values[f + '_zh'] : q[f + '_zh'];
      });
      row.i18n_meta = Object.assign({}, row.i18n_meta || {});
      trF.forEach(function (f) {
        var mt = tr ? tr.meta[f] : null;
        if (!mt && (row[f + '_vi'] || row[f + '_zh']) && !(row[f + '_vi'] && row[f + '_zh'])) mt = { src: row[f + '_vi'] ? 'vi' : 'zh', state: 'PENDING', at: nowIso };
        if (!mt && row[f + '_vi'] && row[f + '_zh']) mt = { src: 'vi', state: 'HUMAN', at: nowIso };
        if (mt) row.i18n_meta[f] = mt; else delete row.i18n_meta[f];
      });
    };
    if (!cur) {
      if (!q.meter_code && opts.commit) {
        // Cấp mã DH-0001… trong bộ nhớ (như allocCode_, không tìm từng mã trên bảng)
        if (seq === null) { seq = Number(stateGet_(opts.st, 'code_seq.DH', 0)); codesUsed = {}; Object.keys(byCode).forEach(function (c) { codesUsed[c] = true; }); Object.keys(fileCodes).forEach(function (c) { codesUsed[c] = true; }); }
        var c;
        do { seq++; var n = String(seq); while (n.length < CODE_PATTERNS.METER.digits) n = '0' + n; c = CODE_PATTERNS.METER.prefix + '-' + n; } while (codesUsed[c]);
        codesUsed[c] = true;
        q.meter_code = c; res.meter_code = c;
        su['code_seq.DH'] = ['INT', seq];
      }
      var qk = '';
      if (opts.commit) {
        if (qrUsed === null) qrUsed = qrKeysInUse_();
        do { qk = newQrKey_(); } while (qrUsed[qk]);
        qrUsed[qk] = true;
      }
      var segId = uuid_();
      var mult = q.multiplier !== undefined ? q.multiplier : 1;
      var row = cNew_(ctx, {
        meter_id: res.meter_id, meter_code: q.meter_code || '', name_vi: '', name_zh: '', utility_type: q.utility_type, area_id: q.area_id || '',
        parent_meter_id: q.parent_meter_id || '', current_segment_id: segId, serial: q.serial || '', unit: UTILITY_UNIT_[q.utility_type],
        multiplier: mult, read_freq: q.read_freq || METER_READ_FREQ_DEFAULT_, position_vi: '', position_zh: '', qr_key: qk,
        active: q.active !== false, note: q.note || '', i18n_meta: {}
      });
      if (q.loss_tol_pct !== undefined) row.loss_tol_pct = q.loss_tol_pct === null ? '' : q.loss_tol_pct;
      setText(row);
      memTouch_(ctx, reg, 'Meters', row, 'insert');
      var mem = memOf(res.meter_id);
      var hasOpen = q.opening_value !== undefined;
      var seg = cNew_(ctx, {
        segment_id: segId, meter_id: res.meter_id, serial: row.serial, start_at: hasOpen ? q.opening_at : nowIso, end_at: '',
        opening_value: hasOpen ? q.opening_value : '', closing_value: '', multiplier: mult, event_id: '', status: 'ACTIVE', seq_no: 1
      });
      mem.segs.push(seg);
      memTouch_(ctx, mem, 'MeterSegments', seg, 'insert');
      if (hasOpen) {
        var or = cNew_(ctx, {
          reading_id: uuid_(), meter_id: res.meter_id, meter_segment_id: segId, measured_at: q.opening_at, cumulative_value: q.opening_value,
          multiplier_at_reading: mult, reading_user_id: ctx.user.user_id, status: 'VALID', note_vi: '', note_zh: '', i18n_meta: {},
          reading_kind: 'SEGMENT_OPENING', event_id: '', edit_reason: '', void_reason: ''
        });
        mem.all.push(or);
        memTouch_(ctx, mem, 'MeterReadings', or, 'insert');
      }
      finalBy[res.meter_id].row = row;
    } else {
      var mrow = clone_(cur); delete mrow.__row;
      memTouch_(ctx, reg, 'Meters', mrow);
      // Đổi khu vực: mọi máy tải lại toàn bộ (như meter.edit, d1.47)
      if (opts.commit && q.area_id !== undefined && q.area_id !== String(cur.area_id || '')) {
        su.data_rev = ['INT', Number(stateGet_(opts.st, 'data_rev', 0)) + 1];
        moves.push({ id: cur.meter_id, from: String(cur.area_id || ''), to: q.area_id });
      }
      ['meter_code', 'area_id', 'parent_meter_id', 'read_freq', 'serial', 'note'].forEach(function (f) { if (q[f] !== undefined) mrow[f] = q[f]; });
      if (q.active !== undefined) mrow.active = q.active;
      if (q.loss_tol_pct !== undefined) mrow.loss_tol_pct = q.loss_tol_pct === null ? '' : q.loss_tol_pct;
      if (trF.length) setText(mrow);
      if (q.multiplier !== undefined || q.serial !== undefined) {
        var m2 = memOf(cur.meter_id);
        var cs = m2.segs[m2.segs.length - 1];
        if (q.multiplier !== undefined) { mrow.multiplier = q.multiplier; if (cs) cs.multiplier = q.multiplier; }
        if (cs && q.serial !== undefined && String(cs.serial || '') !== q.serial) cs.serial = q.serial;
        if (cs) memTouch_(ctx, m2, 'MeterSegments', cs);
      }
      finalBy[res.meter_id].row = mrow;
    }
  });

  /* ---- Chỉ số: nhóm theo đồng hồ, ghi theo thứ tự lúc đọc ---- */
  var groups = {};
  p.readings.forEach(function (rr, j) {
    var res = { j: j, row: Number(rr.row) || j + 3, action: 'ADD', meter_code: impStr_(rr.meter_code).toUpperCase(), measured_at: '', value: null, status: '', kind: '', errors: [] };
    rres.push(res);
    var err = function (f, code) { res.errors.push(fieldError_(f, code, res.row)); };
    var f = res.meter_code ? codeTo[res.meter_code] : null;
    if (!res.meter_code) err('meter_code', 'REQUIRED');
    else if (!f) err('meter_code', 'NOT_FOUND');
    else if (f.res && f.res.errors.length) err('meter_code', 'IMPORT_METER_ROW_ERROR');
    else if (!areaAllowed_(ctx.user, f.area_id)) err('meter_code', 'AREA_FORBIDDEN');
    else if (!f.active) err('meter_code', 'METER_INACTIVE');
    var t = impStr_(rr.measured_at);
    if (!t) err('measured_at', 'REQUIRED');
    else impTimeErr_(t, nowMs, function (c) { err('measured_at', c); });
    if (!res.errors.some(function (e) { return e.field === 'measured_at'; }) && t) res.measured_at = normTime_(t);
    var v = impNum_(rr.cumulative_value);
    if (v === null) err('cumulative_value', impBlank_(rr.cumulative_value) ? 'REQUIRED' : 'INVALID_VALUE'); else res.value = v;
    var nv = impStr_(rr.note_vi), nz = impStr_(rr.note_zh);
    if (nv.length > 200) err('note_vi', 'INVALID_VALUE');
    if (nz.length > 200) err('note_zh', 'INVALID_VALUE');
    res.note_vi = nv; res.note_zh = nz;
    // Cột "Ước lượng" (d1.36): Có = số ước lượng cho ngày nghỉ không đọc đồng hồ (app đổi Có/Không thành true/false)
    var ev = rr.estimated;
    if (ev === true || ev === false || impBlank_(ev)) res.estimated = ev === true;
    else err('estimated', 'INVALID_VALUE');
    if (res.estimated && !estReadyImp) err('estimated', 'MIGRATE_REQUIRED');
    if (res.errors.length) { res.action = 'ERROR'; return; }
    (groups[f.meter_id] = groups[f.meter_id] || []).push(res);
  });
  Object.keys(groups).forEach(function (mid) {
    var list = groups[mid].sort(function (a, b) { return (tms_(a.measured_at) - tms_(b.measured_at)) || (a.row - b.row); });
    var mem = memOf(mid);
    var m = finalBy[mid].row || finalBy[mid].cur;
    if (!m) { m = { meter_id: mid }; }
    var inFile = {};
    list.forEach(function (res) {
      var ms = tms_(res.measured_at);
      var mv = milli_(res.value);
      // Trùng trong tệp hoặc đã có trên máy chủ: cùng số → Đã có (bỏ qua), khác số → lỗi trùng
      if (inFile[ms] !== undefined) {
        if (inFile[ms] === mv) { res.action = 'SAME'; counts.readings_same++; return; }
        res.errors.push(fieldError_('measured_at', 'READING_DUPLICATE', res.row)); res.action = 'ERROR'; return;
      }
      inFile[ms] = mv;
      var same = mem.all.filter(function (r) { return r.status !== 'VOID' && tms_(r.measured_at) === ms; });
      if (same.length) {
        if (same.some(function (r) { return milli_(r.cumulative_value) === mv; })) { res.action = 'SAME'; res.status = same[0].status; counts.readings_same++; return; }
        res.errors.push(fieldError_('measured_at', 'READING_DUPLICATE', res.row)); res.action = 'ERROR'; return;
      }
      var le = lockErr(res.measured_at, byId[mid] || m, 'measured_at', res.row);
      if (le) { res.errors.push(le); res.action = 'ERROR'; return; }
      var meta = {};
      if (res.note_vi && res.note_zh) meta.note = { src: 'vi', state: 'HUMAN', at: nowIso };
      else if (res.note_vi || res.note_zh) meta.note = { src: res.note_vi ? 'vi' : 'zh', state: 'PENDING', at: nowIso };
      try {
        var pl = planReading_(ctx, m, mem, { reading_id: uuid_(), at: res.measured_at, val: res.value, est: res.estimated, note_vi: res.note_vi, note_zh: res.note_zh, i18n_meta: meta });
        res.rowRef = pl.row;
        res.kind = pl.kind;
        if (pl.baseline_moved) { res.baseline_moved = true; counts.baseline_moved++; }
        counts.flipped += pl.flipped.length;
      } catch (e) {
        (e.apiErrors && e.apiErrors.length ? e.apiErrors : [fieldError_('measured_at', e.apiCode || 'INVALID_VALUE')]).forEach(function (x) {
          res.errors.push(fieldError_(x.field, x.code, res.row));
        });
        res.action = 'ERROR';
      }
    });
  });
  rres.forEach(function (res) {
    if (res.action === 'ADD' && res.rowRef) {
      res.status = res.rowRef.status;
      counts.readings_add++;
      if (res.status === 'NEEDS_REVIEW') counts.readings_review++;
    }
  });

  mres.forEach(function (r) { r.errors.forEach(function (e) { e.sheet = 'meters'; errors.push(e); }); if (r.errors.length) r.action = 'ERROR'; });
  rres.forEach(function (r) { r.errors.forEach(function (e) { e.sheet = 'readings'; errors.push(e); }); });
  counts.errors = mres.filter(function (r) { return r.errors.length; }).length + rres.filter(function (r) { return r.errors.length; }).length;
  return {
    counts: counts, errors: errors.slice(0, METER_IMPORT_MAX_ERRORS_), errors_total: errors.length, tr_needs: trNeeds,
    writes: opts.commit && !counts.errors ? reg.order.map(function (k) { return reg.w[k]; }).concat(meterMoveWrites_(moves)) : null, su: su,
    meters: mres.map(function (r) {
      return { row: r.row, action: r.action, meter_id: r.action === 'ADD' || r.action === 'UPDATE' || r.action === 'SAME' ? r.meter_id : '', meter_code: r.meter_code, name: r.name, changes: r.changes };
    }),
    readings: rres.map(function (r) {
      return { row: r.row, action: r.action, meter_code: r.meter_code, measured_at: r.measured_at, value: r.value, status: r.status || '', kind: r.kind || '', baseline_moved: !!r.baseline_moved, estimated: !!r.estimated };
    })
  };
}

/** Kiểm một ô thời điểm của tệp nhập: chỉ có ngày → thiếu giờ; sai dạng; tương lai */
function impTimeErr_(s, nowMs, push) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { push('TIME_MISSING'); return; }
  var t = METER_TIME_RE_.test(s) ? tms_(s) : null;
  if (t === null) { push('INVALID_VALUE'); return; }
  if (t > nowMs + 5 * 60000) push('READING_FUTURE');
}

/** meter.importCheck (cấp 3): xem trước, không ghi */
function meterImportCheck_(ctx) {
  assertMeterReady_();
  var p = meterImportPayload_(ctx);
  var out = meterImportPlan_(ctx, p, {});
  delete out.tr_needs; delete out.writes; delete out.su;
  out.file_name = p.file_name;
  return out;
}

/**
 * meter.import (cấp 3, PIN): như xem trước; còn dòng lỗi → VALIDATION_ERROR (errors có sheet, row), không ghi gì. Dịch tên/vị trí đồng
 * hồ ngoài khóa ghi (tối đa ~20 giây, quá thì để dịch nền), ghi chú chỉ số để dịch nền.
 */
function meterImport_(ctx) {
  assertMeterReady_();
  var p = meterImportPayload_(ctx);
  var pre = meterImportPlan_(ctx, p, {});
  if (pre.counts.errors) throw validationError_(pre.errors);
  var tr = {};
  var t0 = Date.now();
  try {
    pre.tr_needs.forEach(function (n) {
      if (Date.now() - t0 > 20000) MT_DEFER_ = true;
      tr[n.i] = applyTranslations_('Meters', n.fields, n.input, n.cur);
    });
  } finally { MT_DEFER_ = false; }
  return executeWrite_(ctx, {
    entity_type: 'METER', entity_id: '',
    build: function (st) {
      var su = {};
      var pl = meterImportPlan_(ctx, p, { commit: true, st: st, su: su, tr: tr });
      if (pl.counts.errors) throw validationError_(pl.errors);
      return {
        writes: pl.writes, state: su,
        result: { entity_type: 'METER', counts: pl.counts, meters: pl.meters.filter(function (m) { return m.action !== 'SAME'; }), file_name: p.file_name },
        record_version: null,
        audit: {
          entity_type: 'METER', entity_id: '', before_json: null, reason: ('Excel: ' + p.file_name).slice(0, 300),
          after_json: { file_name: p.file_name, counts: pl.counts, meters: pl.meters.filter(function (m) { return m.action === 'ADD' || m.action === 'UPDATE'; }).map(function (m) { return m.meter_code; }).slice(0, 100) }
        }
      };
    }
  });
}
