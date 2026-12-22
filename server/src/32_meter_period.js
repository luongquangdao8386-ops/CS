/* 32_meter_period: Điện nước — chốt kỳ B1 (lấy từ M&E d4.44, đã chạy THẬT), xem đồng hồ (meter.view), tổng hợp kỳ (meter.summary).
 * Số chốt tại mốc B (00:00 giờ Việt Nam của ngày mốc) = lần đọc hợp lệ ĐẦU TIÊN trong [B, B + W giờ) (W = meter_boundary_window_hours,
 * mặc định 24); một lần đọc vừa đóng kỳ trước vừa mở kỳ sau. Không có số trong W giờ → Thiếu số đo (đầu kỳ / cuối kỳ / cả hai):
 * không nội suy, không chia đều, không ghi 0. Lần đọc đầu tiên của đồng hồ = mốc gốc. Kỳ chưa hết = Kỳ chưa kết thúc; còn trong W giờ
 * đầu kỳ mà chưa đọc thì chưa báo thiếu. Tiêu thụ ngày D = lần đọc đầu tiên ngày D+1 − lần đọc đầu tiên ngày D.
 * Kết quả kỳ là dữ liệu tính, không lưu thành bảng.
 * Số ước lượng (d1.36, MeterReadings.estimated): người dùng tự nhập cho ngày nghỉ không đọc đồng hồ; dùng làm số chốt như số đọc, nhưng
 * trong cùng cửa sổ có số đọc thật thì lấy số thật; kỳ có số mở hoặc số chốt ước lượng mang `estimated: true` (báo cáo đánh dấu). */

var METER_DAILY_MAX_DAYS_ = 62;    // tổng hợp theo ngày (báo cáo tháng, khoảng ≤ 2 tháng)
var METER_SUMMARY_MAX_DAYS_ = 400;
var METER_VIEW_PERIODS_ = { DAY: 7, WEEK: 6, MONTH: 6 };

/** Mốc 00:00 giờ Việt Nam của một ngày YYYY-MM-DD (ms) */
function boundaryMs_(iso) {
  return Date.parse(iso + 'T00:00:00+07:00');
}

function windowHours_() {
  var w = Number(setting_('meter_boundary_window_hours'));
  return w >= 1 && w <= 24 ? Math.floor(w) : 24;
}

function dayNum_(iso) { return Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000); }

/** Kiểu kỳ theo tần suất đọc của đồng hồ: đọc theo ca/ngày → kỳ ngày; tuần → tuần (Thứ Hai–Chủ nhật); tháng → tháng */
function meterPeriodType_(m) {
  var f = m && m.read_freq;
  return f === 'WEEK' ? 'WEEK' : (f === 'MONTH' ? 'MONTH' : 'DAY');
}

/** Kỳ chứa ngày d: [đầu, cuối] (ngày, gồm cả hai đầu) */
function meterPeriodOf_(type, d) {
  if (type === 'WEEK') {
    var wd = new Date(d + 'T00:00:00Z').getUTCDay() || 7;
    var mon = addDaysIso_(d, 1 - wd);
    return [mon, addDaysIso_(mon, 6)];
  }
  if (type === 'MONTH') {
    var y = Number(d.slice(0, 4)), mo = Number(d.slice(5, 7));
    return [d.slice(0, 8) + '01', d.slice(0, 8) + pad2_(new Date(Date.UTC(y, mo, 0)).getUTCDate())];
  }
  return [d, d];
}

/** n kỳ kết thúc ở kỳ chứa ngày `at` (cũ → mới) */
function meterPeriodsBack_(type, at, n) {
  var out = [];
  var cur = meterPeriodOf_(type, at);
  for (var i = 0; i < n; i++) { out.unshift(cur); cur = meterPeriodOf_(type, addDaysIso_(cur[0], -1)); }
  return out;
}

/* ---------------- Dữ liệu tính kỳ ---------------- */

/**
 * Gom dữ liệu tính kỳ từ các dòng đã đọc: giai đoạn theo đồng hồ, lần đọc hợp lệ theo đồng hồ (đã sắp), lần đọc hợp lệ sớm nhất (ms).
 * ends (tùy chọn) {first, last}: lần đọc hợp lệ sớm nhất / muộn nhất (ms) của mỗi đồng hồ khi `reads` chỉ là một khoảng thời gian.
 */
function meterDataOf_(meters, segRows, reads, ends) {
  var ids = {};
  meters.forEach(function (m) { ids[m.meter_id] = true; });
  var segsBy = {}, segSeq = {};
  segRows.forEach(function (s) {
    if (s.archived_at || !ids[s.meter_id]) return;
    (segsBy[s.meter_id] = segsBy[s.meter_id] || []).push(s);
    segSeq[s.segment_id] = Number(s.seq_no);
  });
  Object.keys(segsBy).forEach(function (k) { segsBy[k].sort(function (a, b) { return Number(a.seq_no) - Number(b.seq_no); }); });
  var readsBy = {}, first = {}, last = {};
  reads.forEach(function (r) {
    if (r.archived_at || r.status !== 'VALID' || !ids[r.meter_id]) return;
    (readsBy[r.meter_id] = readsBy[r.meter_id] || []).push(r);
    var t = tms_(r.measured_at);
    if (first[r.meter_id] === undefined || t < first[r.meter_id]) first[r.meter_id] = t;
    if (last[r.meter_id] === undefined || t > last[r.meter_id]) last[r.meter_id] = t;
  });
  var cmp = readingCmp_(segSeq);
  Object.keys(readsBy).forEach(function (k) { readsBy[k].sort(cmp); });
  return { segsBy: segsBy, segSeq: segSeq, readsBy: readsBy, firstMs: ends ? ends.first : first, lastMs: ends ? ends.last : last };
}

/**
 * Dữ liệu tính kỳ cho các đồng hồ trong khoảng [fromMs, toMs): đọc 4 cột của bảng chỉ số trước (lần đọc hợp lệ sớm nhất, muộn nhất của mỗi
 * đồng hồ để biết mốc gốc, lần đọc cuối trước khi ngừng dùng), rồi chỉ đọc trọn các dòng trong khoảng → thời gian không tăng theo số chỉ số tích lũy nhiều năm.
 */
function meterDataRange_(meters, fromMs, toMs) {
  var ids = {};
  meters.forEach(function (m) { ids[m.meter_id] = true; });
  var firstMs = {}, lastMs = {}, nums = [];
  readCols_('MeterReadings', ['meter_id', 'measured_at', 'status', 'archived_at']).forEach(function (r) {
    if (!ids[r.meter_id] || r.archived_at || r.status !== 'VALID') return;
    var t = tms_(r.measured_at);
    if (t === null) return;
    if (firstMs[r.meter_id] === undefined || t < firstMs[r.meter_id]) firstMs[r.meter_id] = t;
    if (lastMs[r.meter_id] === undefined || t > lastMs[r.meter_id]) lastMs[r.meter_id] = t;
    if (t >= fromMs && t < toMs) nums.push(r.__row);
  });
  return meterDataOf_(meters, readRows_('MeterSegments'), readRowsByNums_('MeterReadings', nums), { first: firstMs, last: lastMs });
}

/** Lần đọc hợp lệ đầu tiên trong [from, to) của danh sách đã sắp; có số đọc thật thì bỏ qua số ước lượng (d1.36) */
function firstReadingIn_(list, from, to) {
  var est = null;
  for (var i = 0; i < list.length; i++) {
    var t = tms_(list[i].measured_at);
    if (t >= to) break;
    if (t < from) continue;
    if (!isEstReading_(list[i])) return list[i];
    if (!est) est = list[i];
  }
  return est;
}

/**
 * Kết quả một đồng hồ trong kỳ [a, b] (ngày): {period_start, period_end, opening_*, closing_*, consumption, unit, status, missing_side, multiplier}.
 * status: OK | MISSING_READING (missing_side OPENING | CLOSING | BOTH) | BASELINE (kỳ chứa mốc gốc) | NEEDS_REVIEW |
 * OPEN_PERIOD (kỳ chưa kết thúc; await_opening = còn trong W giờ đầu kỳ, chưa đọc) | NO_READING (chưa có số đo nào tới kỳ này).
 * d1.52 — đồng hồ không thuộc kỳ (meterOut_, không phải thiếu số): đã ngừng dùng và không còn số nào sau số mở kỳ → NO_READING + ended;
 * số đầu tiên của đồng hồ chính là lần đọc cuối kỳ (bắt đầu từ kỳ sau) → BASELINE + before_first.
 * Đồng hồ của tháng đã chốt (metersInYm_): W theo ảnh chụp lúc chốt.
 */
function meterPeriod_(d, m, a, b, W, nowMs) {
  var list = d.readsBy[m.meter_id] || [];
  var bs = boundaryMs_(a), be = boundaryMs_(addDaysIso_(b, 1)), w = (m.__fz ? m.__fz.w : W) * 3600000;
  var out = {
    meter_id: m.meter_id, period_start: a, period_end: b, opening_reading_id: null, opening_value: null, opening_at: null,
    closing_reading_id: null, closing_value: null, closing_at: null, consumption: null, unit: m.unit || UTILITY_UNIT_[m.utility_type],
    status: 'OK', missing_side: null, multiplier: null, estimated: false
  };
  var first = d.firstMs[m.meter_id];
  if (first === undefined || first >= be + w) { out.status = 'NO_READING'; return out; }
  var o = firstReadingIn_(list, bs, bs + w), c = firstReadingIn_(list, be, be + w);
  if (o) { out.opening_reading_id = o.reading_id; out.opening_value = o.cumulative_value; out.opening_at = o.measured_at; if (isEstReading_(o)) out.opening_est = true; }
  if (c) { out.closing_reading_id = c.reading_id; out.closing_value = c.cumulative_value; out.closing_at = c.measured_at; if (isEstReading_(c)) out.closing_est = true; }
  out.estimated = !!(out.opening_est || out.closing_est);
  if (m.active === false && d.lastMs[m.meter_id] < bs + w) { out.status = 'NO_READING'; out.ended = true; return out; }
  if (!o && first >= bs) { out.status = 'BASELINE'; if (first >= be) out.before_first = true; return out; }
  // Còn trong W giờ đầu kỳ mà chưa đọc → chưa phải thiếu số; kỳ đang mở, chờ số đầu kỳ (hạn opening_due_at)
  if (!o && nowMs < bs + w) { out.status = 'OPEN_PERIOD'; out.await_opening = true; out.opening_due_at = isoVN_(new Date(bs + w)); return out; }
  if (!c && nowMs < be + w) { out.status = o ? 'OPEN_PERIOD' : 'MISSING_READING'; out.missing_side = o ? null : 'OPENING'; return out; }
  if (!o || !c) { out.status = 'MISSING_READING'; out.missing_side = !o && !c ? 'BOTH' : (!o ? 'OPENING' : 'CLOSING'); return out; }
  // Cộng các giai đoạn từ giai đoạn của số mở tới giai đoạn của số đóng (thay/đặt lại đồng hồ giữa kỳ)
  var segs = d.segsBy[m.meter_id] || [];
  var sa = d.segSeq[o.meter_segment_id], sb = d.segSeq[c.meter_segment_id];
  var total = 0, bad = false, mults = {};
  segs.forEach(function (s) {
    var q = Number(s.seq_no);
    if (q < sa || q > sb) return;
    var startV = q === sa ? o.cumulative_value : s.opening_value;
    var endV = q === sb ? c.cumulative_value : s.closing_value;
    if (startV === null || startV === '' || endV === null || endV === '' || s.multiplier === null || s.multiplier === '') { bad = true; return; }
    total += segUse_(startV, endV, s.multiplier);
    mults[s.multiplier] = true;
  });
  if (bad || sa === undefined || sb === undefined || sb < sa) { out.status = 'NEEDS_REVIEW'; return out; }
  out.consumption = Math.round(total * 1000) / 1000;
  var mk = Object.keys(mults);
  out.multiplier = mk.length === 1 ? Number(mk[0]) : null;
  return out;
}

/** Đồng hồ không thuộc kỳ của kết quả r: chưa bắt đầu hoặc đã ngừng trước kỳ — không đưa vào báo cáo, không tính là thiếu số (d1.52) */
function meterOut_(r) { return r.status === 'NO_READING' || r.before_first === true; }

/** Các đồng hồ cấp trên của m (đồng hồ tổng, tổng của đồng hồ tổng…) có trong `ids`; byId: mọi đồng hồ (kể cả ngoài phạm vi) */
function meterUps_(m, byId, ids) {
  var out = [], seen = {}, x = m;
  seen[m.meter_id] = true;
  while (x && x.parent_meter_id && !seen[x.parent_meter_id]) {
    seen[x.parent_meter_id] = true;
    if (ids[x.parent_meter_id]) out.push(x.parent_meter_id);
    x = byId[x.parent_meter_id];
  }
  return out;
}

/** Trạng thái một kỳ trong dãy (theo ngày, theo tháng): đồng hồ không thuộc kỳ → NO_READING */
function meterSeriesSt_(r) { return meterOut_(r) ? 'NO_READING' : r.status; }

/**
 * Tổng từng kỳ của các dãy cùng loại [{meter_id, v, s, e}]: không cộng đồng hồ tổng với nhánh. Kỳ mà các đồng hồ cấp trên chưa lắp / đã
 * ngừng thì cộng nhánh — đúng như báo cáo của riêng kỳ đó (d1.52). ups: {meter_id: [cấp trên trong báo cáo]}.
 * → {v: [tổng | null], st: ['ok'|'partial'|'open'|'none'|'future'], e: [0|1]}
 */
function meterSeriesTotals_(list, ups, n) {
  var by = {}, t = { v: [], st: [], e: [] };
  list.forEach(function (o) { by[o.meter_id] = o; });
  for (var i = 0; i < n; i++) {
    var sum = 0, ok = 0, miss = 0, open = 0, est = 0, fut = 0;
    list.forEach(function (o) {
      var st = o.s[i];
      if (st === 'FUTURE') { fut++; return; }
      if (st === 'NO_READING' || (ups[o.meter_id] || []).some(function (u) { return by[u] && by[u].s[i] !== 'NO_READING'; })) return;
      if (st === 'OK') { sum += o.v[i]; ok++; if (o.e[i]) est = 1; }
      else if (st === 'OPEN_PERIOD') open++;
      else miss++;
    });
    t.v.push(ok ? Math.round(sum * 1000) / 1000 : null);
    t.e.push(est);
    t.st.push(fut ? 'future' : (!ok ? (open ? 'open' : 'none') : (miss ? 'partial' : (open ? 'open' : 'ok'))));
  }
  return t;
}

/**
 * Tiêu thụ từng ngày trong [a, b]: mỗi ngày là một kỳ [d, d] theo đúng B1. Ngày sau hôm nay: FUTURE (để trống, không vẽ).
 * Trả {days, meters: [{meter_id, meter_code, name_vi/zh, utility_type, unit, in_total, v: [tiêu thụ | null], s: [trạng thái],
 * o: [số đầu ngày | null], t: ['HH:MM' giờ đọc số đầu ngày | ''], e: [ước lượng (d1.36): 1 nếu số đầu/cuối ngày là số ước lượng | 0],
 * oe: [1 nếu số đầu ngày là số ước lượng | 0]}], totals: {loại: {unit, v: [tổng | null], st: ['ok'|'partial'|'open'|'none'|'future'], e: [0|1]}}}.
 * Tổng: meterSeriesTotals_ (không cộng tổng với nhánh). ups: {meter_id: [đồng hồ cấp trên trong báo cáo]}.
 */
function meterDaily_(d, meters, ups, a, b, W, nowMs) {
  var days = [];
  for (var x = a; x <= b && days.length < METER_DAILY_MAX_DAYS_; x = addDaysIso_(x, 1)) days.push(x);
  var today = todayVN_();
  var list = meters.map(function (m) {
    var o = { meter_id: m.meter_id, meter_code: m.meter_code, name_vi: m.name_vi, name_zh: m.name_zh, utility_type: m.utility_type,
      unit: m.unit || UTILITY_UNIT_[m.utility_type], in_total: !ups[m.meter_id].length, v: [], s: [], o: [], t: [], e: [], oe: [] };
    days.forEach(function (day) {
      if (day > today) { o.v.push(null); o.s.push('FUTURE'); o.o.push(null); o.t.push(''); o.e.push(0); o.oe.push(0); return; }
      var r = meterPeriod_(d, m, day, day, W, nowMs);
      o.v.push(r.status === 'OK' ? r.consumption : null);
      o.s.push(meterSeriesSt_(r));
      o.o.push(r.opening_value === null || r.opening_value === undefined || r.opening_value === '' ? null : Number(r.opening_value));
      o.t.push(r.opening_at ? String(r.opening_at).slice(11, 16) : '');
      o.e.push(r.status === 'OK' && r.estimated ? 1 : 0);
      o.oe.push(r.opening_est ? 1 : 0);
    });
    return o;
  }).filter(function (o) { return o.s.some(function (st) { return st !== 'NO_READING' && st !== 'FUTURE'; }); });
  var totals = {};
  UTILITY_TYPES_.forEach(function (ut) {
    var ms = list.filter(function (o) { return o.utility_type === ut; });
    if (!ms.length) return;
    totals[ut] = Object.assign({ unit: UTILITY_UNIT_[ut] }, meterSeriesTotals_(ms, ups, days.length));
  });
  return { days: days, meters: list, totals: totals };
}

/* ---------------- Xem đồng hồ (meter.view) ---------------- */

/**
 * meter.view {meter_id, before? (thời điểm: trang lịch sử cũ hơn), limit? (≤ 200, mặc định 100), date? (ngày trong kỳ cuối, mặc định hôm nay)}
 * → hồ sơ đồng hồ, các giai đoạn, lịch sử chỉ số (mới nhất trước, kể cả đã hủy/cần xem lại), n kỳ gần nhất theo tần suất đọc (B1).
 */
function meterView_(ctx) {
  assertMeterReady_();
  var p = ctx.req.payload || {};
  var m = meterOrThrow_(p.meter_id);
  if (!areaAllowed_(ctx.user, m.area_id)) throw apiError_('FORBIDDEN');
  var segs = meterSegments_(m.meter_id);
  var all = findAll_('MeterReadings', 'meter_id', m.meter_id).filter(function (r) { return !r.archived_at; });
  var limit = Math.min(200, Math.max(1, Number(p.limit) || 100));
  var beforeMs = p.before ? tms_(p.before) : null;
  var hist = all.filter(function (r) { return beforeMs === null || tms_(r.measured_at) < beforeMs; }).sort(function (a, b) {
    return (tms_(b.measured_at) - tms_(a.measured_at)) || String(b.created_at).localeCompare(String(a.created_at));
  });
  // Hết trang giữa các dòng cùng lúc đọc (số chốt – số mở của một sự kiện): lấy luôn cả nhóm, trang sau chỉ lấy lúc sớm hơn (d1.51)
  var end = limit;
  while (end < hist.length && tms_(hist[end].measured_at) === tms_(hist[end - 1].measured_at)) end++;
  var type = meterPeriodType_(m);
  var W = windowHours_();
  var nowMs = nowEffMs_();
  var at = isDateStr_(p.date) ? p.date : todayVN_();
  var d = meterDataOf_([m], segs, all, null);
  var periods = meterPeriodsBack_(type, at, METER_VIEW_PERIODS_[type]).map(function (pr) { return meterPeriod_(d, m, pr[0], pr[1], W, nowMs); });
  return {
    meter: projectRow_(ctx, m), segments: segs.map(function (s) { return projectRow_(ctx, s); }),
    readings: hist.slice(0, end).map(function (r) { return projectRow_(ctx, r); }), more: hist.length > end,
    events: meterEventsOf_(m.meter_id).map(function (e) { return projectRow_(ctx, e); }),
    period_type: type, window_hours: W, periods: periods, today: todayVN_()
  };
}

/* ---------------- Tổng hợp kỳ (meter.summary) ---------------- */

/** Khu vực và các khu vực con (cây khu vực lấy từ M&E) */
function areaDescendants_(areaId) {
  var kids = {};
  readRows_('Areas').forEach(function (a) { if (a.parent_area_id) (kids[a.parent_area_id] = kids[a.parent_area_id] || []).push(a.area_id); });
  var out = {}, stack = [areaId];
  while (stack.length) {
    var x = stack.pop();
    if (out[x]) continue;
    out[x] = true;
    (kids[x] || []).forEach(function (k) { stack.push(k); });
  }
  return out;
}

/**
 * meter.summary {ym | from, to (≤ 400 ngày), utility_type?, area_id? (gồm khu vực con), meter_ids?}
 * → {period_start, period_end, window_hours, today, rows: [kết quả kỳ của từng đồng hồ + mã, tên, loại, khu vực, đồng hồ tổng, in_total],
 *    totals: {loại: {consumption, unit, meters, ok, missing, open, partial}}, daily (khoảng 2–62 ngày)}.
 * Chỉ đồng hồ thuộc khu vực phụ trách; đồng hồ đã ngừng vẫn có nếu có chỉ số. Tổng không cộng đồng hồ tổng với đồng hồ nhánh.
 */
function meterSummary_(ctx) {
  assertMeterReady_();
  var p = ctx.req.payload || {};
  var a, b;
  if (p.ym !== undefined) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(p.ym))) throw validationError_([fieldError_('ym', 'INVALID_VALUE')]);
    var pr = meterPeriodOf_('MONTH', p.ym + '-01');
    a = pr[0]; b = pr[1];
  } else {
    if (!isDateStr_(p.from)) throw validationError_([fieldError_('from', 'INVALID_DATE')]);
    if (!isDateStr_(p.to)) throw validationError_([fieldError_('to', 'INVALID_DATE')]);
    a = p.from; b = p.to;
    if (b < a) { var t0 = a; a = b; b = t0; }
    if (dayNum_(b) - dayNum_(a) + 1 > METER_SUMMARY_MAX_DAYS_) throw validationError_([fieldError_('to', 'INVALID_VALUE')]);
  }
  assertNotArchived_(a, p.ym !== undefined ? 'ym' : 'from');
  if (p.utility_type !== undefined && p.utility_type !== '' && UTILITY_TYPES_.indexOf(p.utility_type) < 0) throw validationError_([fieldError_('utility_type', 'INVALID_VALUE')]);
  var inArea = p.area_id ? areaDescendants_(String(p.area_id)) : null;
  var only = Array.isArray(p.meter_ids) && p.meter_ids.length ? p.meter_ids.map(String) : null;
  var W = windowHours_();
  var nowMs = nowEffMs_();
  var byId = {};
  var meters = readRows_('Meters').filter(function (m) {
    byId[m.meter_id] = m;
    return !m.archived_at && areaAllowed_(ctx.user, m.area_id) && (!p.utility_type || m.utility_type === p.utility_type) &&
      (!inArea || inArea[m.area_id]) && (!only || only.indexOf(m.meter_id) >= 0);
  });
  var d = meterDataRange_(meters, boundaryMs_(a), boundaryMs_(addDaysIso_(b, 1)) + W * 3600000);
  meters = meters.filter(function (m) { return m.active !== false || d.firstMs[m.meter_id] !== undefined; });
  var per = {}, ids = {}, inIds = {}, ups = {};
  meters.forEach(function (m) { ids[m.meter_id] = true; per[m.meter_id] = meterPeriod_(d, m, a, b, W, nowMs); });
  meters.forEach(function (m) { if (!meterOut_(per[m.meter_id])) inIds[m.meter_id] = true; ups[m.meter_id] = meterUps_(m, byId, ids); });
  var top = function (m) { return !ups[m.meter_id].some(function (u) { return inIds[u]; }); };
  var rows = meters.map(function (m) {
    var r = per[m.meter_id];
    r.meter_code = m.meter_code; r.name_vi = m.name_vi; r.name_zh = m.name_zh; r.utility_type = m.utility_type;
    r.area_id = m.area_id || ''; r.parent_meter_id = m.parent_meter_id || ''; r.in_total = top(m); r.active = m.active !== false;
    if (r.multiplier === null) { var segs = d.segsBy[m.meter_id] || []; r.multiplier = segs.length ? Number(segs[segs.length - 1].multiplier) : Number(m.multiplier); }
    return r;
  });
  rows.sort(function (x, y) { return String(x.utility_type).localeCompare(String(y.utility_type)) || String(x.meter_code).localeCompare(String(y.meter_code)); });
  var out = { period_start: a, period_end: b, window_hours: W, today: todayVN_(), rows: rows, totals: meterTotals_(rows) };
  var nDays = dayNum_(b) - dayNum_(a) + 1;
  if (nDays >= 2 && nDays <= METER_DAILY_MAX_DAYS_) out.daily = meterDaily_(d, meters, ups, a, b, W, nowMs);
  return out;
}
