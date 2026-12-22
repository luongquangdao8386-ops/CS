/* 35_meter_report: Điện nước Phiên 4 (d1.10) — báo cáo tháng điện nước, cân bằng đồng hồ tổng – nhánh (lấy ý từ M&E d4.22–d4.26).
 *
 * meter.report {ym, utility_type?, area_id? (gồm khu vực con), meter_id?} → dữ liệu cho bản xem trước và Excel trên máy:
 *   kỳ tháng theo chốt kỳ B1 của từng đồng hồ, tổng theo loại (không cộng tổng với nhánh), tháng trước, theo ngày (tiêu thụ ngày D =
 *   lần đọc đầu tiên ngày D+1 − lần đọc đầu tiên ngày D), cân bằng tổng – nhánh; lọc một đồng hồ có nhánh → cân bằng từng ngày.
 * meter.reportPdf {…như trên, charts?: {ELECTRICITY|WATER: PNG base64 biểu đồ app vẽ}} → PDF A4 dọc, mỗi loại (Điện, Nước) một trang:
 *   logo công ty, tiêu đề hai thứ tiếng, mã biểu mẫu ISO (Settings utility_form_code, mặc định BM-CĐ-08-01), ô tóm tắt, biểu đồ theo ngày,
 *   cân bằng tổng – nhánh, bảng theo ngày (hai nửa 1–16 | 17–31, kẻ khung từng ô), chi tiết đồng hồ, chú thích, khối ký. Mã BC-YYMM-nnn.
 *
 * Cân bằng: mỗi đồng hồ có nhánh trực tiếp (Meters.parent_meter_id trỏ tới nó): Thất thoát = Tổng − cộng nhánh trực tiếp; % = Thất thoát ÷ Tổng.
 * |%| ≤ ngưỡng → OK; % > ngưỡng → OVER (vượt ngưỡng); % < −ngưỡng → UNDER (nhánh lớn hơn tổng); tổng hoặc một nhánh thiếu số → MISSING
 * (không tính, không đoán); kỳ chưa kết thúc → OPEN. Ngưỡng chung theo loại: Settings meter_loss_tol_elec (3 %) / meter_loss_tol_water (5 %);
 * ngưỡng riêng của từng đồng hồ tổng: Meters.loss_tol_pct (Phiên 5, d1.27, schema 1.6.0). Báo ở Chờ xử lý + cách xử lý: 42_meter_loss.js.
 */

var LOSS_TOL_DEFAULT_ = { ELECTRICITY: 3, WATER: 5 };
var LOSS_TOL_KEY_ = { ELECTRICITY: 'meter_loss_tol_elec', WATER: 'meter_loss_tol_water' };
var PDF_CHART_MAX_B64_ = 800000;
var UTILITY_FORM_CODE_DEFAULT_ = 'BM-CĐ-08-01';

/* ---------------- Định dạng ---------------- */

/** Số kiểu app (fmtNumber): nhóm nghìn bằng khoảng trắng hẹp từ 4 chữ số, dấu chấm thập phân, bỏ số 0 cuối */
function fmtQty_(n, maxFrac) {
  if (n === null || n === undefined || n === '' || isNaN(Number(n))) return '';
  var v = Number(n), neg = v < 0;
  var s = Math.abs(v).toFixed(maxFrac === undefined ? 3 : maxFrac);
  if (s.indexOf('.') >= 0) s = s.replace(/\.?0+$/, '');
  var parts = s.split('.');
  var i = parts[0].length >= 4 ? parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : parts[0];
  return (neg ? '-' : '') + i + (parts[1] ? '.' + parts[1] : '');
}

/** "dd/mm HH:MM" của một thời điểm ISO (+07:00) */
function fmtShortVN_(iso) {
  var s = String(iso || '');
  return s.length >= 16 ? s.slice(8, 10) + '/' + s.slice(5, 7) + ' ' + s.slice(11, 16) : '';
}

/* ---------------- Ngưỡng, cân bằng ---------------- */

/** Ngưỡng chung theo loại (%): {ELECTRICITY, WATER} — thiếu/sai → mặc định */
function lossTolCfg_() {
  var out = {};
  UTILITY_TYPES_.forEach(function (t) {
    var v = setting_(LOSS_TOL_KEY_[t]);
    var n = Number(v);
    out[t] = v !== null && v !== '' && v !== undefined && isFinite(n) && n >= 0 && n <= 50 ? n : LOSS_TOL_DEFAULT_[t];
  });
  return out;
}

/** Ngưỡng (%) nhập vào: 0–50, làm tròn 0,1; trống/sai → null */
function lossTolNum_(v) {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null;
  var n = Number(String(v).replace(',', '.'));
  if (!isFinite(n) || n < 0 || n > 50) return null;
  return Math.round(n * 10) / 10;
}

/** Máy chủ đã chạy migrateSchema 1.6.0: Meters.loss_tol_pct, sheet BalanceNotes */
function balReady_(st) {
  try {
    var v = st ? stateGet_(st, 'schema_version', '') : sysStateCached_().schema_version;
    return cmpVersion_(v || '0', METER_BAL_SCHEMA_) >= 0;
  } catch (e) { return false; }
}

/** Ngưỡng của một đồng hồ tổng: riêng (Meters.loss_tol_pct) nếu có, không thì ngưỡng chung của loại (tháng đã chốt: lúc chốt) → {pct, own} */
function lossTolOf_(m, tolCfg) {
  var own = lossTolNum_(m.loss_tol_pct);
  return own !== null ? { pct: own, own: true } : { pct: ((m.__fz && m.__fz.tol) || tolCfg)[m.utility_type], own: false };
}

/** Nhánh trực tiếp của mỗi đồng hồ trong danh sách */
function meterKids_(meters) {
  var kids = {};
  meters.forEach(function (m) {
    if (!m.parent_meter_id || m.parent_meter_id === m.meter_id) return;
    (kids[m.parent_meter_id] = kids[m.parent_meter_id] || []).push(m);
  });
  Object.keys(kids).forEach(function (k) { kids[k].sort(function (a, b) { return String(a.meter_code).localeCompare(String(b.meter_code)); }); });
  return kids;
}

/**
 * Nhánh c (kết quả kỳ r) có mặt trong cân bằng của kỳ không: nhánh lắp sau kỳ hoặc đã ngừng trước kỳ thì không (không phải thiếu số, d1.52);
 * nhánh đang dùng mà chưa đọc lần nào thì vẫn tính (thiếu số — chưa biết nó dùng bao nhiêu).
 */
function kidIn_(d, c, r) { return !meterOut_(r) || (c.active !== false && d.firstMs[c.meter_id] === undefined); }

function r3_(x) { return Math.round(x * 1000) / 1000; }

/** Kết luận từ số tổng P, cộng nhánh S và ngưỡng tol: {loss, pct, status} */
function balanceVerdict_(P, S, tol) {
  var loss = r3_(P - S);
  if (!(P > 0)) return { loss: loss, pct: null, status: S > 0 ? 'UNDER' : 'OK' };
  var pct = Math.round(loss / P * 10000) / 100;
  return { loss: loss, pct: pct, status: pct > tol ? 'OVER' : (pct < -tol ? 'UNDER' : 'OK') };
}

/**
 * Cân bằng kỳ [a, b] cho các đồng hồ có nhánh trong `scope`. `calc` = scope + nhánh trực tiếp (để có số của nhánh ngoài phạm vi đang xem).
 * Dòng theo thứ tự cây: {meter_id, meter_code, name_vi, name_zh, utility_type, unit, level, consumption, children_n, children_sum, loss, pct,
 * tol, tol_own (ngưỡng riêng của đồng hồ), area_id, status: OK|OVER|UNDER|MISSING|OPEN, missing: [mã thiếu số],
 * children: [{meter_id, meter_code, name_vi, name_zh, consumption, status}]}
 */
function meterBalance_(d, calc, scope, a, b, W, nowMs, tolCfg) {
  var kids = meterKids_(calc);
  var byId = {};
  calc.forEach(function (m) { byId[m.meter_id] = m; });
  var memo = {};
  var per = function (m) { return memo[m.meter_id] || (memo[m.meter_id] = meterPeriod_(d, m, a, b, W, nowMs)); };
  var inScope = {};
  scope.forEach(function (m) { inScope[m.meter_id] = true; });
  var level = function (m) {
    var n = 0, x = m, seen = {};
    while (x && x.parent_meter_id && inScope[x.parent_meter_id] && byId[x.parent_meter_id] && !seen[x.meter_id] && n < 10) { seen[x.meter_id] = true; x = byId[x.parent_meter_id]; n++; }
    return n;
  };
  var rows = {};
  scope.forEach(function (m) {
    if (!kids[m.meter_id] || rows[m.meter_id]) return;
    var p = per(m);
    var ch = kids[m.meter_id].map(function (c) { return { m: c, r: per(c) }; }).filter(function (x) { return kidIn_(d, x.m, x.r); });
    if (!ch.length || meterOut_(p)) return;
    var tol = lossTolOf_(m, tolCfg);
    var row = {
      meter_id: m.meter_id, meter_code: m.meter_code, name_vi: m.name_vi || '', name_zh: m.name_zh || '', utility_type: m.utility_type,
      unit: m.unit || UTILITY_UNIT_[m.utility_type], level: level(m), consumption: p.status === 'OK' ? p.consumption : null,
      area_id: m.area_id || '', children_n: ch.length, children_sum: null, loss: null, pct: null, tol: tol.pct, tol_own: tol.own, status: 'OK', missing: [],
      children: ch.map(function (x) {
        return { meter_id: x.m.meter_id, meter_code: x.m.meter_code, name_vi: x.m.name_vi || '', name_zh: x.m.name_zh || '',
          consumption: x.r.status === 'OK' ? x.r.consumption : null, status: x.r.status };
      })
    };
    var all = [{ m: m, r: p }].concat(ch);
    if (all.some(function (x) { return x.r.status === 'OPEN_PERIOD'; })) row.status = 'OPEN';
    else {
      row.missing = all.filter(function (x) { return x.r.status !== 'OK'; }).map(function (x) { return x.m.meter_code; });
      if (row.missing.length) row.status = 'MISSING';
      else {
        var S = 0;
        ch.forEach(function (x) { S += x.r.consumption; });
        row.children_sum = r3_(S);
        var v = balanceVerdict_(p.consumption, S, row.tol);
        row.loss = v.loss; row.pct = v.pct; row.status = v.status;
      }
    }
    rows[m.meter_id] = row;
  });
  // Thứ tự cây: gốc (cha không là dòng khác) theo loại rồi mã, mỗi gốc kéo theo các dòng con của nó
  var out = [], done = {};
  var walk = function (id) {
    if (done[id] || !rows[id]) return;
    done[id] = true; out.push(rows[id]);
    (kids[id] || []).forEach(function (c) { walk(c.meter_id); });
  };
  Object.keys(rows).map(function (k) { return rows[k]; })
    .filter(function (r) { var m = byId[r.meter_id]; return !m.parent_meter_id || !rows[m.parent_meter_id]; })
    .sort(function (x, y) { return UTILITY_TYPES_.indexOf(x.utility_type) - UTILITY_TYPES_.indexOf(y.utility_type) || String(x.meter_code).localeCompare(String(y.meter_code)); })
    .forEach(function (r) { walk(r.meter_id); });
  Object.keys(rows).forEach(function (k) { if (!done[k]) { done[k] = true; out.push(rows[k]); } }); // vòng cha–con do sửa sheet tay
  return out;
}

/** Cân bằng một kỳ [a, b] của đồng hồ tổng m với các nhánh ch: {v (tổng), c (cộng nhánh), loss, pct, st: ok|over|under|none|open} */
function balancePoint_(d, m, ch, a, b, W, nowMs, tol) {
  var p = meterPeriod_(d, m, a, b, W, nowMs);
  var rs = ch.map(function (c) { return { m: c, r: meterPeriod_(d, c, a, b, W, nowMs) }; }).filter(function (x) { return kidIn_(d, x.m, x.r); });
  var out = { v: p.status === 'OK' ? p.consumption : null, c: null, loss: null, pct: null, st: 'none' };
  if (!rs.length) return out;
  if (p.status === 'OPEN_PERIOD' || rs.some(function (x) { return x.r.status === 'OPEN_PERIOD'; })) { out.st = 'open'; return out; }
  if (p.status !== 'OK' || rs.some(function (x) { return x.r.status !== 'OK'; })) return out;
  var S = 0;
  rs.forEach(function (x) { S += x.r.consumption; });
  var v = balanceVerdict_(p.consumption, S, tol);
  out.c = r3_(S); out.loss = v.loss; out.pct = v.pct; out.st = v.status === 'OK' ? 'ok' : v.status.toLowerCase();
  return out;
}

/** Cân bằng của m qua các kỳ [{k (nhãn: ngày | tháng), a, b}]: {<key>: [k], v, c, loss, pct, st}; kỳ sau hôm nay → future; không có nhánh → null */
function balanceSeries_(d, calc, m, key, periods, W, nowMs, tol, today) {
  var ch = meterKids_(calc)[m.meter_id] || [];
  if (!ch.length) return null;
  var out = { meter_id: m.meter_id, v: [], c: [], loss: [], pct: [], st: [] };
  out[key] = [];
  periods.forEach(function (x) {
    var o = x.a > today ? { v: null, c: null, loss: null, pct: null, st: 'future' } : balancePoint_(d, m, ch, x.a, x.b, W, nowMs, tol);
    out[key].push(x.k);
    ['v', 'c', 'loss', 'pct', 'st'].forEach(function (f) { out[f].push(o[f]); });
  });
  return out;
}

/**
 * Cân bằng từng ngày của một đồng hồ tổng (báo cáo lọc một đồng hồ có nhánh): mỗi ngày = kỳ [d, d] theo B1. Chỉ tham khảo (tổng và nhánh
 * thường đọc lệch giờ nhau) — kết luận dựa trên số cả tháng. {meter_id, days, v: [tổng], c: [cộng nhánh], loss, pct, st: ok|over|under|none|open|future}
 */
function meterBalanceDaily_(d, calc, m, a, b, W, nowMs, tol) {
  var days = [];
  for (var day = a; day <= b && days.length < METER_DAILY_MAX_DAYS_; day = addDaysIso_(day, 1)) days.push({ k: day, a: day, b: day });
  return balanceSeries_(d, calc, m, 'days', days, W, nowMs, tol, todayVN_());
}

/* ---------------- Dữ liệu báo cáo tháng ---------------- */

/** Tổng theo loại của các dòng kỳ (chỉ đồng hồ in_total): {consumption, unit, meters, ok, missing, open, partial, est (d1.36: số đồng hồ có số ước lượng)} */
function meterTotals_(rows) {
  var totals = {};
  UTILITY_TYPES_.forEach(function (ut) {
    var list = rows.filter(function (r) { return r.utility_type === ut && r.in_total; });
    if (!list.length) return;
    var sum = 0, missing = 0, open = 0, ok = 0, est = 0;
    list.forEach(function (r) {
      if (r.status === 'OK') { sum += r.consumption; ok++; if (r.estimated) est++; }
      else if (r.status === 'OPEN_PERIOD') open++;
      else if (!meterOut_(r)) missing++;
    });
    totals[ut] = { consumption: r3_(sum), unit: UTILITY_UNIT_[ut], meters: list.length, ok: ok, missing: missing, open: open, partial: missing > 0, est: est };
  });
  return totals;
}

/** Bộ lọc báo cáo: {ym, a, b, utility_type, area_id, meter_id} — ném VALIDATION_ERROR khi sai */
function meterReportFilters_(p) {
  var ym = String(p.ym || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw validationError_([fieldError_('ym', 'INVALID_VALUE')]);
  assertNotArchived_(ym, 'ym');
  if (p.utility_type !== undefined && p.utility_type !== '' && p.utility_type !== null && UTILITY_TYPES_.indexOf(p.utility_type) < 0) {
    throw validationError_([fieldError_('utility_type', 'INVALID_VALUE')]);
  }
  var pr = meterPeriodOf_('MONTH', ym + '-01');
  return { ym: ym, a: pr[0], b: pr[1], utility_type: p.utility_type || '', area_id: trimStr_(p.area_id), meter_id: trimStr_(p.meter_id) };
}

/** Mọi đồng hồ (chưa lưu trữ) */
function metersAll_() { return readRows_('Meters').filter(function (m) { return !m.archived_at; }); }

/**
 * Đồng hồ như trong tháng ym (d1.52): tháng đã chốt thì theo ảnh chụp lúc chốt (MonthLocks.summary_json.frz.ut, lockMeters_): đồng hồ tổng,
 * ngưỡng, đang dùng, cửa sổ W (m.__fz) — sửa đồng hồ sau khi chốt không đổi báo cáo đã ký; đồng hồ thêm sau khi chốt không có trong tháng đó.
 * Đồng hồ chuyển khu vực sau khi chốt: khu vực cũ (mv, d1.51), khu vực hiện tại ở m.__now. Dòng chốt trước d1.52 không có ảnh chụp đồng hồ.
 */
function metersInYm_(all, ym) {
  var rows = lockReady_() ? readRows_('MonthLocks').filter(function (l) { return l.ym === ym && !l.archived_at; }) : [];
  if (!rows.length) return all;
  var areasBy = areasById_();
  var locks = rows.filter(function (l) { return l.status === 'LOCKED' && l.summary_json && l.summary_json.frz && l.summary_json.frz.ut; });
  var out = [];
  all.forEach(function (m) {
    var a = mvAreaYm_(m.meter_id, ym, rows);
    var x = a === null || a === String(m.area_id || '') ? m : Object.assign({}, m, { area_id: a, __now: String(m.area_id || '') });
    var l = lockFrozenFor_(ym, x.area_id, locks, areasBy);
    if (l) {
      var ut = l.summary_json.frz.ut, z = ut.mt[m.meter_id];
      if (!z) return;
      x = Object.assign({}, x, { parent_meter_id: z[0], loss_tol_pct: z[1], active: z[2] === 1, __fz: ut });
    }
    out.push(x);
  });
  return out;
}

/**
 * Phạm vi báo cáo (tháng d1.10, năm d1.39): đồng hồ khu vực phụ trách theo loại / khu vực (gồm khu vực con) / một đồng hồ (đồng hồ đó + nhánh
 * trực tiếp). all: metersAll_ | metersInYm_. calc = phạm vi + nhánh trực tiếp ngoài phạm vi (cần số để cân bằng). → {byId, focus, scope, calc}
 */
function meterScope_(ctx, f, all) {
  var byId = {};
  all.forEach(function (m) { byId[m.meter_id] = m; });
  // Xem riêng một đồng hồ đã chuyển khu vực: người khu vực cũ và mới đều xem được tháng cũ
  var see = function (m) { return areaAllowed_(ctx.user, m.area_id) || (!!f.meter_id && m.__now !== undefined && areaAllowed_(ctx.user, m.__now)); };
  var focus = null;
  if (f.meter_id) {
    focus = byId[f.meter_id];
    if (!focus && !findOne_('Meters', 'meter_id', f.meter_id)) throw apiError_('NOT_FOUND');
    if (focus && !see(focus)) throw apiError_('FORBIDDEN');
  }
  var inArea = f.area_id ? areaDescendants_(f.area_id) : null;
  var scope = all.filter(function (m) {
    if (!see(m)) return false;
    if (f.utility_type && m.utility_type !== f.utility_type) return false;
    if (f.meter_id && !focus) return false;
    if (focus) return m.meter_id === focus.meter_id || m.parent_meter_id === focus.meter_id;
    return !inArea || inArea[m.area_id];
  });
  var inScope = {};
  scope.forEach(function (m) { inScope[m.meter_id] = true; });
  var calc = scope.concat(all.filter(function (m) { return !inScope[m.meter_id] && m.parent_meter_id && inScope[m.parent_meter_id]; }));
  return { byId: byId, focus: focus, scope: scope, calc: calc };
}

/** Thứ tự cây: đồng hồ tổng rồi các nhánh của nó (theo mã), trong từng loại; ids = đồng hồ có trong báo cáo (cấp giữa vắng mặt thì bỏ qua) */
function meterTreeOrder_(byId, ids) {
  var pathKey = function (m) {
    return meterUps_(m, byId, ids).reverse().map(function (id) { return String(byId[id].meter_code); }).concat([String(m.meter_code)]).join('\u0001');
  };
  return function (x, y) {
    var kx = pathKey(x), ky = pathKey(y);  // so sánh từng ký tự (localeCompare bỏ qua ký tự ngăn \u0001)
    return UTILITY_TYPES_.indexOf(x.utility_type) - UTILITY_TYPES_.indexOf(y.utility_type) || (kx < ky ? -1 : (kx > ky ? 1 : 0));
  };
}

/**
 * Các dòng của một kỳ [a, b] trong phạm vi sc (meterScope_): bỏ đồng hồ không thuộc kỳ (meterOut_: chưa bắt đầu, đã ngừng trước kỳ), xếp theo
 * cây. → {rows: [kết quả kỳ + mã, tên, loại, khu vực, in_total], scope (đồng hồ của các dòng), ids, ups (cấp trên có trong báo cáo)}
 */
function meterRowsOf_(d, sc, areas, a, b, W, nowMs) {
  var byId = sc.byId, ids = {}, ups = {}, rowBy = {};
  var scope = sc.scope.filter(function (m) {
    var r = meterPeriod_(d, m, a, b, W, nowMs);
    if (meterOut_(r)) return false;
    ids[m.meter_id] = true;
    rowBy[m.meter_id] = meterRowInfo_(d, r, m, byId, areas);
    return true;
  });
  scope.sort(meterTreeOrder_(byId, ids));
  scope.forEach(function (m) { ups[m.meter_id] = meterUps_(m, byId, ids); rowBy[m.meter_id].in_total = !ups[m.meter_id].length; });
  return { rows: scope.map(function (m) { return rowBy[m.meter_id]; }), scope: scope, ids: ids, ups: ups };
}

/** Thêm mã, tên, loại, khu vực, đồng hồ tổng, hệ số vào kết quả kỳ r của đồng hồ m */
function meterRowInfo_(d, r, m, byId, areas) {
  var segs = d.segsBy[m.meter_id] || [], ar = areas[m.area_id];
  r.meter_code = m.meter_code; r.name_vi = m.name_vi || ''; r.name_zh = m.name_zh || ''; r.utility_type = m.utility_type;
  r.area_id = m.area_id || ''; r.parent_meter_id = m.parent_meter_id || ''; r.active = m.active !== false;
  if (r.multiplier === null) r.multiplier = segs.length ? Number(segs[segs.length - 1].multiplier) : Number(m.multiplier);
  r.area_code = ar ? ar.area_code || '' : ''; r.area_vi = ar ? ar.name_vi || '' : ''; r.area_zh = ar ? ar.name_zh || '' : '';
  r.parent_code = m.parent_meter_id && byId[m.parent_meter_id] ? byId[m.parent_meter_id].meter_code : '';
  return r;
}

/**
 * Dữ liệu báo cáo tháng điện nước (dùng chung cho meter.report và meter.reportPdf). Chỉ đồng hồ khu vực phụ trách; đồng hồ đã ngừng có trong
 * các tháng nó còn được đọc. Lọc một đồng hồ: đồng hồ đó + các nhánh trực tiếp của nó. Tháng trước tính như báo cáo của chính tháng đó.
 */
function meterReportData_(ctx, p) {
  assertMeterReady_();
  var f = meterReportFilters_(p);
  var a = f.a, b = f.b;
  var W = windowHours_();
  var nowMs = nowEffMs_();
  var pa = meterPeriodOf_('MONTH', addDaysIso_(a, -1));
  var all = metersAll_();
  var sc = meterScope_(ctx, f, metersInYm_(all, f.ym)), sp = meterScope_(ctx, f, metersInYm_(all, pa[0].slice(0, 7)));
  var focus = sc.focus, calc = sc.calc;
  var d = meterDataRange_(calc.concat(sp.scope), boundaryMs_(pa[0]), boundaryMs_(addDaysIso_(b, 1)) + 86400000);
  var areas = {};
  readRows_('Areas').forEach(function (x) { areas[x.area_id] = x; });
  var cur = meterRowsOf_(d, sc, areas, a, b, W, nowMs);
  var rows = cur.rows, scope = cur.scope, ids = cur.ids;
  var prevRows = meterRowsOf_(d, sp, areas, pa[0], pa[1], W, nowMs).rows;
  // Mọi đồng hồ theo ảnh chụp lúc chốt: cửa sổ chốt kỳ, mã biểu mẫu của tháng đó
  var fz = scope.length && scope.every(function (m) { return m.__fz; }) ? scope[0].__fz : null;
  var tolCfg = fz ? fz.tol : lossTolCfg_();
  var balance = meterBalance_(d, calc, scope, a, b, W, nowMs, tolCfg);
  var bd = null;
  if (focus && ids[focus.meter_id]) bd = meterBalanceDaily_(d, calc, focus, a, b, W, nowMs, lossTolOf_(focus, tolCfg).pct);
  balanceNotesAttach_(balance, f.ym);
  var types = UTILITY_TYPES_.filter(function (t) {
    return (!f.utility_type || f.utility_type === t) && rows.some(function (r) { return r.utility_type === t; });
  });
  var area = f.area_id ? areas[f.area_id] : null;
  return {
    ym: f.ym, period_start: a, period_end: b, prev_start: pa[0], prev_end: pa[1], window_hours: fz ? fz.w : W, today: todayVN_(),
    generated_at: isoVN_(now_()), generated_by_name: ctx.user.display_name || '',
    form_code: fz ? fz.c : trimStr_(setting_('utility_form_code')), logo_rev: reportLogoRev_(),
    filters: {
      utility_type: f.utility_type, area_id: f.area_id, meter_id: f.meter_id,
      area: area ? { area_code: area.area_code || '', name_vi: area.name_vi || '', name_zh: area.name_zh || '' } : null,
      meter: focus ? { meter_code: focus.meter_code, name_vi: focus.name_vi || '', name_zh: focus.name_zh || '', utility_type: focus.utility_type } : null
    },
    types: types, tol: tolCfg, rows: rows, totals: meterTotals_(rows), prev_totals: meterTotals_(prevRows),
    daily: meterDaily_(d, scope, cur.ups, a, b, W, nowMs), balance: balance, balance_daily: bd
  };
}

/** meter.report — dữ liệu báo cáo tháng (xem trước, Excel trên máy) */
function meterReport_(ctx) {
  return meterReportData_(ctx, ctx.req.payload || {});
}

/* ---------------- PDF ---------------- */

/** Thống kê theo ngày của một loại: số ngày đủ số, trung bình ngày đủ số, ngày cao nhất */
function utilDailyStats_(daily, ut) {
  var t = daily && daily.totals && daily.totals[ut];
  if (!t) return null;
  var n = 0, sum = 0, max = null, maxDay = '', est = 0;
  t.v.forEach(function (v, i) {
    if (v !== null && t.e && t.e[i]) est++;
    if (v === null || t.st[i] !== 'ok') return;
    n++; sum += v;
    // Ngày cao nhất chỉ xét ngày có số đọc thật (số ước lượng do người dùng tự chia, d1.36)
    if (!(t.e && t.e[i]) && (max === null || v > max)) { max = v; maxDay = daily.days[i]; }
  });
  var past = daily.days.filter(function (x, i) { return t.st[i] !== 'future'; }).length;
  return { ok: n, days: past, avg: n ? r3_(sum / n) : null, max: max, maxDay: maxDay, est: est };
}

/** Nhãn hai dòng (Việt / Trung) cho tiêu đề cột */
function pdfHl_(key, vars) { var x = lab_(key, vars).split(' · '); return x[0] + '\n' + (x[1] || ''); }

/** Ngày + thứ: "05/10 CN 周日" */
function utilDayLabel_(iso) {
  var wd = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))).getUTCDay() || 7;
  var w = LABELS['wd_short.' + wd] || ['', ''];
  return iso.slice(8, 10) + '/' + iso.slice(5, 7) + ' ' + w[0] + ' 周' + w[1];
}

/** Ô số của một ngày: số (≈ = có số ước lượng, d1.36; * = thiếu một phần); ngày chưa tới → trống; chưa chốt → …; thiếu số đo → — */
function utilDayCell_(v, st, est) {
  if (v !== null && v !== undefined) return (est ? '≈' : '') + fmtQty_(v) + (st === 'partial' ? '*' : '');
  if (st === 'FUTURE' || st === 'future') return '';
  if (st === 'OPEN_PERIOD' || st === 'open') return '…';
  return '—';
}

/** Ảnh biểu đồ app gửi kèm (PNG base64) → Blob; sai/thiếu → null (PDF vẫn dựng, không ảnh) */
function reportChartBlob_(b64) {
  if (typeof b64 !== 'string' || !b64 || b64.length > PDF_CHART_MAX_B64_) return null;
  try {
    var bytes = b64d_(b64);
    if (!bytes.length || !magicOk_(bytes, 'image/png')) return null;
    return Utilities.newBlob(bytes, 'image/png', 'chart.png');
  } catch (e) { return null; }
}

/** Chèn ảnh biểu đồ vừa bề ngang trang (giữ tỷ lệ); maxPt = chiều cao tối đa (pt) — cao hơn thì thu nhỏ cả ảnh, căn giữa */
function pdfChartImage_(pd, blob, maxPt) {
  var p = pd.body.appendParagraph('');
  pdfPara_(p, { align: 'CENTER', before: maxPt ? 3 : 6, after: 2 });
  var img = p.appendInlineImage(blob);
  var w0 = img.getWidth(), h0 = img.getHeight();
  var w = Math.floor(pd.width / 0.75) - 4;
  var h = w0 && h0 ? Math.max(1, Math.round(w * h0 / w0)) : Math.round(w / 3.6);
  var maxPx = maxPt ? Math.round(maxPt / 0.75) : 0;
  if (maxPx && h > maxPx) { w = Math.max(1, Math.round(w * maxPx / h)); h = maxPx; }
  img.setWidth(w).setHeight(h);
  return img;
}

/**
 * Lưới theo ngày dùng chung (bảng theo ngày, cân bằng theo ngày): kẻ khung mọi ô, cột Ngày nền nhạt, hàng chẵn xen kẽ, Chủ nhật chữ ngày nhạt,
 * giờ đọc sau số chữ nhạt nhỏ; bảng ≤ 4 cột chia hai nửa cạnh nhau (1–16 | 17–31). mark(i) → [[cột, màu, đậm]] tô riêng ô của ngày i.
 */
function pdfDayGrid_(pd, days, head, types, rowOf, mark, o) {
  o = o || {};
  var nc = head.length;
  var split = o.split !== undefined ? !!o.split : nc <= 4 && days.length > 10;
  var half = split ? Math.ceil(days.length / 2) : days.length;
  var blank = head.map(function () { return ''; });
  var cells = [split ? head.concat(head) : head];
  var dayAt = [];
  for (var i = 0; i < half; i++) {
    var left = rowOf(i);
    if (split) {
      var j = i + half;
      cells.push(left.concat(j < days.length ? rowOf(j) : blank));
      dayAt.push([i, j < days.length ? j : -1]);
    } else { cells.push(left); dayAt.push([i, -1]); }
  }
  var t = pdfAppendTable_(pd, cells);
  t.setBorderWidth(1).setBorderColor(PDF_C_.grid);
  var wHalf = split ? Math.floor(pd.width / 2) : pd.width;
  var wDay = Math.round(wHalf * (o.wFirst || (nc <= 2 ? 0.5 : (nc >= 4 ? 0.3 : 0.36))));
  var wNum = Math.floor((wHalf - wDay) / (nc - 1));
  var widths = [wDay];
  for (var k = 1; k < nc; k++) widths.push(wNum);
  if (split) widths = widths.concat(widths.slice());
  widths.forEach(function (w, x) { t.setColumnWidth(x, w); });
  var fs = 8;
  pdfText_(t, fs, PDF_C_.ink);
  var ncol = widths.length;
  var colOf = function (c) { return split && c >= nc ? c - nc : c; };
  var hr = t.getRow(0);
  pdfText_(hr, 7, PDF_C_.navy, true);
  for (var c = 0; c < ncol; c++) {
    var hc = hr.getCell(c);
    pdfCellPad_(hc, 2, 4);
    hc.setBackgroundColor(PDF_C_.head);
    hc.setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
    if (types[colOf(c)] === 'num') pdfCellAlign_(hc, 'RIGHT');
  }
  var timeRe = /  (\d\d:\d\d)$/;
  for (var r = 1; r < cells.length; r++) {
    if (!pdfTimeLeft_(pd)) break;
    var row = t.getRow(r);
    for (var c2 = 0; c2 < ncol; c2++) {
      var cell = row.getCell(c2);
      var cc = colOf(c2);
      pdfCellPad_(cell, 1.5, 4);
      if (cc === 0) cell.setBackgroundColor(PDF_C_.tile);
      else if (r % 2 === 0) cell.setBackgroundColor(PDF_C_.zebra);
      if (types[cc] !== 'num') continue;
      pdfCellAlign_(cell, 'RIGHT');
      // Giờ đọc sau chỉ số ("1 993 818  07:36"): chữ nhạt, nhỏ hơn
      var tm = timeRe.exec(cells[r][c2]);
      if (tm) {
        var txt = cell.getChild(0).asParagraph().editAsText();
        var s0 = cells[r][c2].length - tm[1].length, s1 = cells[r][c2].length - 1;
        txt.setForegroundColor(s0, s1, PDF_C_.muted);
        txt.setFontSize(s0, s1, 7);
      }
    }
    [[dayAt[r - 1][0], 0], [dayAt[r - 1][1], split ? nc : -1]].forEach(function (x) {
      if (x[0] < 0 || x[1] < 0) return;
      if (/ CN /.test(cells[r][x[1]])) pdfText_(row.getCell(x[1]), fs, PDF_C_.muted);
      (mark ? mark(x[0]) || [] : []).forEach(function (mk) { pdfText_(row.getCell(x[1] + mk[0]), fs, mk[1], !!mk[2]); });
    });
  }
  return t;
}

/**
 * Bảng theo ngày của một loại: một đồng hồ → [Ngày | Chỉ số đầu ngày (giờ đọc) | Tiêu thụ]; 2–4 đồng hồ → [Ngày | từng đồng hồ | Tổng];
 * nhiều hơn → [Ngày | Tổng]. Ngày cao nhất in đậm.
 */
function utilDailyTable_(pd, daily, ut) {
  var tot = daily.totals[ut];
  if (!tot) return null;
  var days = daily.days, unit = tot.unit;
  var ms = daily.meters.filter(function (m) { return m.utility_type === ut; });
  var head, types, rowOf;
  if (ms.length === 1) {
    var m = ms[0];
    head = [pdfHl_('rpt.col_date'), pdfHl_('mr.day_open'), pdfHl_('mr.day_use') + ' (' + unit + ')'];
    types = ['text', 'num', 'num'];
    rowOf = function (i) {
      return [utilDayLabel_(days[i]), m.o[i] === null ? utilDayCell_(null, m.s[i] === 'FUTURE' ? 'FUTURE' : 'x') : (m.oe && m.oe[i] ? '≈' : '') + fmtQty_(m.o[i]) + (m.t[i] ? '  ' + m.t[i] : ''), utilDayCell_(m.v[i], m.s[i], m.e && m.e[i])];
    };
  } else if (ms.length <= 4) {
    head = [pdfHl_('rpt.col_date')].concat(ms.map(function (x) { return x.meter_code + (x.in_total ? '' : ' ↳'); })).concat([pdfHl_('mr.day_total') + ' (' + unit + ')']);
    types = ['text'].concat(ms.map(function () { return 'num'; })).concat(['num']);
    rowOf = function (i) { return [utilDayLabel_(days[i])].concat(ms.map(function (x) { return utilDayCell_(x.v[i], x.s[i], x.e && x.e[i]); })).concat([utilDayCell_(tot.v[i], tot.st[i], tot.e && tot.e[i])]); };
  } else {
    head = [pdfHl_('rpt.col_date'), pdfHl_('mr.day_total') + ' (' + unit + ')'];
    types = ['text', 'num'];
    rowOf = function (i) { return [utilDayLabel_(days[i]), utilDayCell_(tot.v[i], tot.st[i], tot.e && tot.e[i])]; };
  }
  var st = utilDailyStats_(daily, ut);
  var nc = head.length;
  return pdfDayGrid_(pd, days, head, types, rowOf, function (i) {
    return st && st.maxDay && days[i] === st.maxDay ? [[nc - 1, PDF_C_.navy, true]] : [];
  });
}

/** "200 (2 %)" — chênh lệch kèm tỷ lệ */
function balLossText_(loss, pct) {
  if (loss === null || loss === undefined) return '—';
  return fmtQty_(loss) + (pct === null || pct === undefined ? '' : ' (' + fmtQty_(pct, 2) + ' %)');
}

function balColor_(st) {
  return st === 'OK' ? PDF_C_.good : (st === 'OVER' || st === 'UNDER' ? PDF_C_.bad : PDF_C_.muted);
}

/** Bảng Cân bằng tổng – nhánh của một loại (một dòng mỗi đồng hồ có nhánh, thụt theo cấp) */
function utilBalanceTable_(pd, rows, unit, o) {
  var head = [lab_('bal.col.main'), lab_('bal.col.total') + ' (' + unit + ')', lab_('bal.col.children'), lab_('bal.col.loss'), lab_('bal.col.tol'), lab_('bal.col.result')];
  var data = rows.map(function (r) {
    var name = new Array(r.level * 2 + 1).join(' ') + (r.level ? '↳ ' : '') + r.meter_code + (r.name_vi ? ' · ' + r.name_vi : '') + '\n' + lab_('bal.n_children', { N: r.children_n });
    var res = lab_('balance_status.' + r.status) + (r.status === 'MISSING' && r.missing.length ? '\n' + lab_('bal.missing', { C: r.missing.slice(0, 4).join(', ') + (r.missing.length > 4 ? '…' : '') }) : '');
    return [name, r.consumption === null ? '—' : fmtQty_(r.consumption), r.children_sum === null ? '—' : fmtQty_(r.children_sum),
      balLossText_(r.loss, r.pct), fmtQty_(r.tol, 1) + ' %' + (r.tol_own ? '\n' + lab_('bal.tol_own') : ''), res];
  });
  return pdfTable_(pd, head, data, ['text', 'num', 'num', 'num', 'num', 'text'], {
    fontSize: 7, pad: !!(o && o.pad),
    cellColor: function (i, c) { return c === 5 ? balColor_(rows[i].status) : (c === 3 && (rows[i].status === 'OVER' || rows[i].status === 'UNDER') ? PDF_C_.bad : null); }
  });
}

/** Cách xử lý thất thoát Trưởng bộ phận đã ghi (d1.27): Đồng hồ tổng | Kết quả lúc ghi | Cách xử lý | Người ghi, ngày */
function utilBalanceNotes_(pd, rows) {
  var list = rows.filter(function (r) { return r.note; });
  if (!list.length) return;
  pdfHeading_(pd, lab_('bal.notes_title'), 6);
  var head = [lab_('bal.col.main'), lab_('bal.col.result'), lab_('bal.col.resolution'), lab_('bal.col.noted_by')];
  var data = list.map(function (r) {
    var n = r.note;
    var res = lab_('balance_status.' + n.status).split(' · ')[0] + (n.pct === null || n.pct === undefined || n.pct === '' ? '' : ' ' + fmtQty_(n.pct, 2) + ' %');
    return [r.meter_code + (r.name_vi ? ' · ' + r.name_vi : ''), res, [n.resolution_vi, n.resolution_zh].filter(String).join('\n'),
      (n.resolved_by_name || '') + '\n' + fmtDateVN_(n.resolved_at)];
  });
  pdfTable_(pd, head, data, ['text', 'text', 'text', 'text'], { fontSize: 7 });
}

/** Phân bổ theo nhánh (lọc một đồng hồ tổng): 10 nhánh dùng nhiều nhất, còn lại gộp, cộng phần thất thoát */
function utilBalanceShare_(pd, row, ut) {
  if (!row || !(row.consumption > 0) || row.status === 'MISSING' || row.status === 'OPEN') return;
  var unit = row.unit;
  var list = row.children.filter(function (x) { return x.consumption !== null; }).sort(function (a, b) { return b.consumption - a.consumption; });
  var pct = function (v) { return fmtQty_(Math.round(v / row.consumption * 1000) / 10, 1) + ' %'; };
  var items = list.slice(0, 10).map(function (x) { return { label: x.meter_code + (x.name_vi ? ' · ' + x.name_vi : ''), value: x.consumption, text: fmtQty_(x.consumption) + ' ' + unit + ' · ' + pct(x.consumption) }; });
  if (list.length > 10) {
    var rest = 0;
    list.slice(10).forEach(function (x) { rest += x.consumption; });
    items.push({ label: lab_('bal.others', { N: list.length - 10 }), value: rest, text: fmtQty_(rest) + ' ' + unit + ' · ' + pct(rest) });
  }
  if (row.loss > 0) items.push({ label: lab_('bal.loss'), value: row.loss, light: true, text: fmtQty_(row.loss) + ' ' + unit + ' · ' + pct(row.loss) });
  pdfBars_(pd, lab_('bal.share') + ' · ' + row.meter_code, items, ut === 'WATER' ? PDF_C_.water : PDF_C_.elec, PDF_C_.bad);
}

/** Cân bằng theo ngày của đồng hồ tổng đang lọc: Ngày | Tổng | Cộng nhánh | Chênh lệch (%) — ngày vượt ngưỡng chữ đỏ (tham khảo) */
function utilBalanceDaily_(pd, bd, unit) {
  var cell = function (v, st) { return v !== null && v !== undefined ? fmtQty_(v) : (st === 'future' ? '' : (st === 'open' ? '…' : '—')); };
  var head = [pdfHl_('rpt.col_date'), pdfHl_('bal.col.total') + ' (' + unit + ')', pdfHl_('bal.col.children'), pdfHl_('bal.col.loss')];
  return pdfDayGrid_(pd, bd.days, head, ['text', 'num', 'num', 'num'], function (i) {
    return [utilDayLabel_(bd.days[i]), cell(bd.v[i], bd.st[i]), cell(bd.c[i], bd.st[i]), bd.loss[i] === null ? cell(null, bd.st[i]) : balLossText_(bd.loss[i], bd.pct[i])];
  }, function (i) { return bd.st[i] === 'over' || bd.st[i] === 'under' ? [[3, PDF_C_.bad, true]] : []; });
}

/** Bảng chi tiết đồng hồ của một loại: mã, tên (khu vực), số đầu/cuối kỳ (giờ đọc), hệ số, tiêu thụ, trạng thái */
function utilMeterTable_(pd, rows, o) {
  var head = [lab_('ut.col.meter'), lab_('mr.col.opening'), lab_('mr.col.closing'), lab_('ut.multiplier'), lab_('ut.col.use'), lab_('col.status')];
  var val = function (v, at, est) { return v === null || v === undefined || v === '' ? '' : (est ? '≈' : '') + fmtQty_(v) + (at ? '\n' + fmtShortVN_(at) : ''); };
  var data = rows.map(function (r) {
    var name = (r.in_total ? '' : '↳ ') + r.meter_code + (r.name_vi || r.name_zh ? ' · ' + (r.name_vi || r.name_zh) : '') +
      (r.area_vi || r.area_code ? '\n' + (r.area_code ? r.area_code + ' ' : '') + (r.area_vi || '') : '');
    var st = lab_('utility_status.' + r.status).split(' · ')[0] + (r.missing_side ? ' (' + lab_('missing_side.' + r.missing_side).split(' · ')[0] + ')' : '') +
      (r.active ? '' : '\n' + lab_('ut.inactive').split(' · ')[0]);
    return [name, val(r.opening_value, r.opening_at, r.opening_est), val(r.closing_value, r.closing_at, r.closing_est), fmtQty_(r.multiplier),
      r.consumption === null || r.consumption === undefined ? '—' : (r.estimated ? '≈' : '') + fmtQty_(r.consumption) + ' ' + (r.unit || ''), st];
  });
  return pdfTable_(pd, head, data, ['text', 'num', 'num', 'num', 'num', 'text'], {
    numbered: true, fontSize: 7, empty: lab_('mr.no_meters'), pad: !!(o && o.pad),
    cellColor: function (i, c) { var s = rows[i].status; return c === 5 ? (s === 'OK' ? PDF_C_.good : (s === 'MISSING_READING' || s === 'NEEDS_REVIEW' ? PDF_C_.bad : PDF_C_.muted)) : null; }
  });
}

/** Ô tóm tắt của một loại: tiêu thụ tháng, trung bình ngày, ngày cao nhất, số ngày đủ số, tháng trước, thất thoát (một đồng hồ tổng) */
function utilTiles_(data, ut) {
  var unit = UTILITY_UNIT_[ut];
  var t = data.totals[ut];
  var tiles = [];
  if (t) {
    var none = !t.ok;
    tiles.push({
      label: lab_('mr.month_use'),
      value: none ? lab_(t.open ? 'utility_status.OPEN_PERIOD' : 'mr.no_valid') : fmtQty_(t.consumption) + ' ' + unit,
      note: !none && (t.partial || t.open) ? lab_('mr.partial_n', { N: t.missing + t.open, M: t.meters }) : lab_('mr.meters_n', { N: t.meters })
    });
  }
  var st = utilDailyStats_(data.daily, ut);
  if (st) {
    tiles.push({ label: lab_('mr.daily_avg'), value: st.avg === null ? '—' : fmtQty_(st.avg, 1) + ' ' + unit });
    tiles.push({ label: lab_('mr.daily_max'), value: st.max === null ? '—' : fmtQty_(st.max) + ' ' + unit, note: st.maxDay ? fmtDateVN_(st.maxDay) : '' });
    tiles.push({ label: lab_('mr.daily_ok'), value: st.ok + '/' + st.days });
    if (st.est) tiles.push({ label: lab_('mr.est_days'), value: String(st.est), note: lab_('mr.est_days_note') });
  }
  var pv = (data.prev_totals || {})[ut];
  if (pv && pv.ok && !pv.partial && !pv.open) tiles.push({ label: lab_('mr.prev_month'), value: fmtQty_(pv.consumption) + ' ' + unit, note: data.prev_start.slice(5, 7) + '/' + data.prev_start.slice(0, 4) });
  var bal = (data.balance || []).filter(function (r) { return r.utility_type === ut; });
  if (bal.length === 1) {
    var b0 = bal[0];
    tiles.push({ label: lab_('bal.tile'), value: b0.loss === null ? lab_('balance_status.' + b0.status) : fmtQty_(b0.loss) + ' ' + unit + (b0.pct === null ? '' : ' · ' + fmtQty_(b0.pct, 2) + ' %'),
      note: b0.loss === null ? '' : lab_('balance_status.' + b0.status) + ' (' + lab_('bal.col.tol') + ' ' + fmtQty_(b0.tol, 1) + ' %)' });
  }
  return tiles;
}

/** Dòng thông tin bên trái của báo cáo: tháng, khu vực, đồng hồ đang lọc */
function utilFilterLines_(data) {
  var f = data.filters || {};
  var lines = [[lab_('rpt.month'), data.ym.slice(5, 7) + '/' + data.ym.slice(0, 4)]];
  var ar = f.area;
  lines.push([lab_('rpt.area'), ar ? (ar.area_code ? ar.area_code + ' · ' : '') + (ar.name_vi || '') + (ar.name_zh ? ' · ' + ar.name_zh : '') : lab_('mr.all_areas')]);
  if (f.meter) lines.push([lab_('ut.meter'), f.meter.meter_code + (f.meter.name_vi ? ' · ' + f.meter.name_vi : '')]);
  return lines;
}

/** Một trang Điện hoặc Nước */
function utilPage_(pd, data, ut, code, chartBlob, first) {
  var unit = UTILITY_UNIT_[ut];
  var tp = LABELS['mr.title'] || ['', ''];
  var ul = LABELS['utility_type.' + ut] || ['', ''];
  var p0 = first ? pd.body.getParagraphs()[0] : pd.body.appendParagraph('');
  p0.setText(tp[0].toUpperCase() + ' — ' + ul[0].toUpperCase());
  pdfPara_(p0, { align: 'CENTER', after: 2, text: true, size: 15, color: PDF_C_.navy, bold: true });
  var p1 = pd.body.appendParagraph(tp[1] + ' — ' + ul[1]);
  pdfPara_(p1, { align: 'CENTER', after: 8, text: true, size: 12, color: ut === 'WATER' ? PDF_C_.water : PDF_C_.elec, bold: true });
  var gen = fmtDateVN_(data.generated_at) + ' ' + String(data.generated_at).slice(11, 16);
  pdfMeta_(pd, utilFilterLines_(data), (data.form_code ? [[lab_('rpt.form_code'), data.form_code]] : []).concat([
    [lab_('rpt.number'), code], [lab_('rpt.generated_at'), gen], [lab_('rpt.prepared_by'), data.generated_by_name]
  ]));
  pdfTiles_(pd, utilTiles_(data, ut));
  if (chartBlob) {
    try { pdfChartImage_(pd, chartBlob); } catch (e) { /* ảnh lỗi: PDF vẫn dựng, không ảnh */ }
  }
  var bal = (data.balance || []).filter(function (r) { return r.utility_type === ut; });
  var bd = data.balance_daily && bal.length === 1 && bal[0].meter_id === data.balance_daily.meter_id ? data.balance_daily : null;
  if (bal.length) {
    pdfHeading_(pd, lab_('bal.title'), 6);
    utilBalanceTable_(pd, bal, unit);
    utilBalanceNotes_(pd, bal);
  }
  if (bd) {
    utilBalanceShare_(pd, bal[0], ut);
    pdfHeading_(pd, lab_('bal.daily_title') + '  ·  ' + unit, 6);
    utilBalanceDaily_(pd, bd, unit);
  } else if (data.daily && data.daily.totals && data.daily.totals[ut]) {
    pdfHeading_(pd, lab_('mr.by_day') + '  ·  ' + unit, 6);
    utilDailyTable_(pd, data.daily, ut);
  }
  pdfHeading_(pd, lab_('mr.meters_detail'), 6);
  utilMeterTable_(pd, data.rows.filter(function (r) { return r.utility_type === ut; }));
  var notes = ['mr.note.rule', 'mr.note.daily'];
  var tt = data.daily && data.daily.totals && data.daily.totals[ut];
  if (tt && tt.st.indexOf('partial') >= 0) notes.push('mr.note.partial_day');
  if ((tt && tt.e && tt.e.indexOf(1) >= 0) || data.rows.some(function (r) { return r.utility_type === ut && r.estimated; })) notes.push('mr.note.est');
  if (bal.length) notes.push('bal.note');
  pdfNote_(pd, notes.map(function (n) { return lab_(n); }).join('  ·  '));
  pdfNote_(pd, lab_('ut.window_note', { W: data.window_hours }));
  pdfSign_(pd, data.generated_by_name);
}

/**
 * meter.reportPdf {ym, utility_type?, area_id?, meter_id?, charts?} — PDF báo cáo tháng điện nước, mỗi loại một trang A4 dọc.
 * Không có đồng hồ nào → NO_DATA. Trả {file_name, report_code, mime_type, content_b64}.
 */
function meterReportPdf_(ctx) {
  var p = ctx.req.payload || {};
  var data = meterReportData_(ctx, p);
  if (!data.types.length) throw validationError_([fieldError_('ym', 'NO_DATA')]);
  var code = withWriteLock_(function () {
    var st = readState_(), su = {};
    var c = allocCode_(st, su, 'REPORT');
    stateWrite_(st, su, ctx.user.user_id);
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'meter.reportPdf', entity_type: 'METER', entity_id: data.filters.meter_id || '',
      before_json: null, after_json: { report_code: c, ym: data.ym, utility_type: data.filters.utility_type, area_id: data.filters.area_id, meter_id: data.filters.meter_id },
      operation_id: '', auth_basis: authBasis_(ctx) });
    return c;
  });
  var charts = p.charts && typeof p.charts === 'object' ? p.charts : {};
  var tp = LABELS['mr.title'] || ['', ''];
  var gen = fmtDateVN_(data.generated_at) + ' ' + String(data.generated_at).slice(11, 16);
  var footer = (data.form_code ? data.form_code + ' · ' : '') + tp[0] + ' · ' + code + ' · ' + lab_('rpt.generated_at') + ' ' + gen;
  var pd = pdfStart_({ wide: false, footer: footer });
  try {
    data.types.forEach(function (ut, i) {
      if (i) pd.body.appendPageBreak();
      utilPage_(pd, data, ut, code, reportChartBlob_(charts[ut]), i === 0);
    });
  } catch (e) {
    try { DriveApp.getFileById(pd.doc.getId()).setTrashed(true); } catch (e2) { /* bỏ qua */ }
    throw e;
  }
  var bytes = pdfFinish_(pd);
  var tag = data.filters.meter ? data.filters.meter.meter_code : (data.filters.utility_type === 'ELECTRICITY' ? 'dien' : (data.filters.utility_type === 'WATER' ? 'nuoc' : 'dien-nuoc'));
  return { file_name: code + '_' + tag + '_' + data.ym + '.pdf', report_code: code, mime_type: 'application/pdf', content_b64: b64_(bytes) };
}
