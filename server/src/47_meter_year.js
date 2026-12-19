/* 47_meter_year: báo cáo điện nước theo năm (d1.39) — người dùng muốn xem biểu đồ các tháng trong năm.
 *
 * meter.reportYear {year, utility_type?, area_id? (gồm khu vực con), meter_id?} → cùng phạm vi như báo cáo tháng (35_meter_report
 *   meterScope_), mỗi đồng hồ 12 kỳ tháng theo chốt kỳ B1 (tháng N = lần đọc đầu tiên 01/N → lần đọc đầu tiên 01/N+1, như sổ giấy),
 *   tổng theo loại từng tháng (không cộng tổng với nhánh) + cùng tháng năm trước, kỳ cả năm của từng đồng hồ tới hết tháng đã xong gần nhất,
 *   cân bằng tổng – nhánh cùng khoảng đó; lọc một đồng hồ tổng → cân bằng từng tháng.
 * meter.reportYearPdf {…như trên, charts?} → PDF A4 dọc, mỗi loại một trang: ô tóm tắt, biểu đồ 12 tháng (ảnh app vẽ), bảng theo tháng
 *   (từng đồng hồ khi ≤ 4, tổng, năm trước, ± %), cân bằng, chi tiết đồng hồ, khối ký. Mã BC-YYMM-nnn.
 * Tháng chưa tới: future; tháng đang chạy: open; thiếu số: không tính (— ), không chia, không ghi 0.
 */

var METER_YEAR_MIN_ = 2000;

/** Bộ lọc báo cáo năm: {year, a, b, utility_type, area_id, meter_id} */
function meterYearFilters_(p) {
  var y = String(p.year === undefined || p.year === null ? '' : p.year);
  var thisYear = Number(todayVN_().slice(0, 4));
  if (!/^\d{4}$/.test(y) || Number(y) < METER_YEAR_MIN_ || Number(y) > thisYear) throw validationError_([fieldError_('year', 'INVALID_VALUE')]);
  assertNotArchived_(y + '-12', 'year');
  if (p.utility_type !== undefined && p.utility_type !== '' && p.utility_type !== null && UTILITY_TYPES_.indexOf(p.utility_type) < 0) {
    throw validationError_([fieldError_('utility_type', 'INVALID_VALUE')]);
  }
  return { year: Number(y), a: y + '-01-01', b: y + '-12-31', utility_type: p.utility_type || '', area_id: trimStr_(p.area_id), meter_id: trimStr_(p.meter_id) };
}

/** 12 tháng của năm: [{ym, a, b}] */
function yearMonths_(year) {
  var out = [];
  for (var i = 1; i <= 12; i++) {
    var ym = year + '-' + (i < 10 ? '0' : '') + i;
    var pr = meterPeriodOf_('MONTH', ym + '-01');
    out.push({ ym: ym, a: pr[0], b: pr[1] });
  }
  return out;
}

/** Tháng đã xong gần nhất trong năm (ngày cuối tháng < hôm nay) → ngày cuối tháng đó; chưa có tháng nào → '' */
function yearThrough_(months, today) {
  var end = '';
  months.forEach(function (x) { if (x.b < today) end = x.b; });
  return end;
}

/** Tiêu thụ từng tháng của một đồng hồ: {v: [số | null], s: [trạng thái B1 | FUTURE], e: [1 khi có số ước lượng ở biên]} */
function meterMonthSeries_(d, m, months, W, nowMs, today) {
  var o = { v: [], s: [], e: [] };
  months.forEach(function (x) {
    if (x.a > today) { o.v.push(null); o.s.push('FUTURE'); o.e.push(0); return; }
    var r = meterPeriod_(d, m, x.a, x.b, W, nowMs);
    o.v.push(r.status === 'OK' ? r.consumption : null);
    o.s.push(r.status);
    o.e.push(r.status === 'OK' && r.estimated ? 1 : 0);
  });
  return o;
}

/** Tổng theo loại từng tháng của các dãy (chỉ đồng hồ in_total): {v, st: ok|partial|open|none|future, e} — như meterDaily_ */
function meterMonthTotals_(list, n) {
  var t = { v: [], st: [], e: [] };
  for (var i = 0; i < n; i++) {
    var sum = 0, ok = 0, miss = 0, open = 0, est = 0, fut = 0;
    list.forEach(function (o) {
      var st = o.s[i];
      if (st === 'OK') { sum += o.v[i]; ok++; if (o.e[i]) est = 1; }
      else if (st === 'OPEN_PERIOD') open++;
      else if (st === 'FUTURE') fut++;
      else if (st !== 'NO_READING') miss++;
    });
    t.v.push(ok ? r3_(sum) : null);
    t.e.push(est);
    t.st.push(fut && !ok && !open && !miss ? 'future' : (!ok ? (open ? 'open' : 'none') : (miss ? 'partial' : (open ? 'open' : 'ok'))));
  }
  return t;
}

/** Cân bằng từng tháng của một đồng hồ tổng (lọc một đồng hồ có nhánh) — như meterBalanceDaily_ theo tháng */
function meterBalanceMonthly_(d, calc, m, months, W, nowMs, tol, today) {
  var ch = meterKids_(calc, d)[m.meter_id] || [];
  if (!ch.length) return null;
  var out = { meter_id: m.meter_id, months: [], v: [], c: [], loss: [], pct: [], st: [] };
  months.forEach(function (x) {
    out.months.push(x.ym);
    if (x.a > today) { out.v.push(null); out.c.push(null); out.loss.push(null); out.pct.push(null); out.st.push('future'); return; }
    var rs = [m].concat(ch).map(function (k) { return meterPeriod_(d, k, x.a, x.b, W, nowMs); });
    out.v.push(rs[0].status === 'OK' ? rs[0].consumption : null);
    if (rs.some(function (r) { return r.status === 'OPEN_PERIOD'; })) { out.c.push(null); out.loss.push(null); out.pct.push(null); out.st.push('open'); return; }
    if (rs.some(function (r) { return r.status !== 'OK'; })) { out.c.push(null); out.loss.push(null); out.pct.push(null); out.st.push('none'); return; }
    var S = 0;
    for (var i = 1; i < rs.length; i++) S += rs[i].consumption;
    var v = balanceVerdict_(rs[0].consumption, S, tol);
    out.c.push(r3_(S)); out.loss.push(v.loss); out.pct.push(v.pct); out.st.push(v.status === 'OK' ? 'ok' : v.status.toLowerCase());
  });
  return out;
}

/**
 * Dữ liệu báo cáo năm (meter.reportYear, meter.reportYearPdf). Đồng hồ ngừng dùng vẫn có nếu có chỉ số trong năm; đồng hồ chưa có số nào
 * tới hết năm thì bỏ. Năm trước đã lưu trữ → không so sánh (prev_ok false).
 */
function meterReportYearData_(ctx, p) {
  assertMeterReady_();
  var f = meterYearFilters_(p);
  var W = windowHours_();
  var nowMs = nowEffMs_();
  var today = todayVN_();
  var sc = meterScope_(ctx, f);
  var byId = sc.byId, focus = sc.focus, scope = sc.scope, calc = sc.calc;
  var months = yearMonths_(f.year), prevMonths = yearMonths_(f.year - 1);
  var prevOk = !arcIsArchived_((f.year - 1) + '-01') && f.year - 1 >= METER_YEAR_MIN_;
  var aMs = boundaryMs_(f.a), endMs = boundaryMs_(addDaysIso_(f.b, 1)) + W * 3600000;
  var d = meterDataRange_(calc, prevOk ? boundaryMs_(prevMonths[0].a) : aMs, endMs);
  var hasData = function (m) { var r = d.readsBy[m.meter_id] || []; return r.some(function (x) { var t = tms_(x.measured_at); return t >= aMs && t < endMs; }); };
  scope = scope.filter(function (m) { return m.active !== false || hasData(m); });
  var through = yearThrough_(months, today);
  var ids = {};
  scope.forEach(function (m) { ids[m.meter_id] = true; });
  var areas = {};
  readRows_('Areas').forEach(function (x) { areas[x.area_id] = x; });
  var rows = [];
  scope = scope.filter(function (m) {
    var whole = meterPeriod_(d, m, f.a, f.b, W, nowMs);
    if (whole.status === 'NO_READING') { delete ids[m.meter_id]; return false; }
    // Kỳ cả năm tới hết tháng đã xong gần nhất (năm nay) hoặc cả năm (năm đã qua); chưa xong tháng nào → kỳ đang mở
    var r = through ? meterPeriod_(d, m, f.a, through, W, nowMs) : whole;
    r.meter_code = m.meter_code; r.name_vi = m.name_vi || ''; r.name_zh = m.name_zh || ''; r.utility_type = m.utility_type;
    r.area_id = m.area_id || ''; r.parent_meter_id = m.parent_meter_id || ''; r.active = m.active !== false;
    var segs = d.segsBy[m.meter_id] || [];
    if (r.multiplier === null) r.multiplier = segs.length ? Number(segs[segs.length - 1].multiplier) : Number(m.multiplier);
    var ar = areas[m.area_id];
    r.area_code = ar ? ar.area_code || '' : ''; r.area_vi = ar ? ar.name_vi || '' : ''; r.area_zh = ar ? ar.name_zh || '' : '';
    r.parent_code = m.parent_meter_id && byId[m.parent_meter_id] ? byId[m.parent_meter_id].meter_code : '';
    r.m = meterMonthSeries_(d, m, months, W, nowMs, today);
    r.pm = prevOk ? meterMonthSeries_(d, m, prevMonths, W, nowMs, today) : null;
    rows.push(r);
    return true;
  });
  rows.forEach(function (r) { r.in_total = !r.parent_meter_id || !ids[r.parent_meter_id]; });
  var order = meterTreeOrder_(byId, ids);
  rows.sort(function (x, y) { return order(byId[x.meter_id], byId[y.meter_id]); });
  scope.sort(order);
  var mtot = {};
  UTILITY_TYPES_.forEach(function (ut) {
    var list = rows.filter(function (r) { return r.utility_type === ut && r.in_total; });
    if (!list.length) return;
    var t = meterMonthTotals_(list.map(function (r) { return r.m; }), 12);
    t.unit = UTILITY_UNIT_[ut];
    if (prevOk) {
      var pt = meterMonthTotals_(list.map(function (r) { return r.pm; }), 12);
      if (pt.v.some(function (v) { return v !== null; })) { t.pv = pt.v; t.pst = pt.st; }
    }
    mtot[ut] = t;
  });
  var tolCfg = lossTolCfg_();
  var balance = through ? meterBalance_(d, calc, scope, f.a, through, W, nowMs, tolCfg) : [];
  var bm = null;
  if (focus && ids[focus.meter_id]) bm = meterBalanceMonthly_(d, calc, focus, months, W, nowMs, lossTolOf_(focus, tolCfg).pct, today);
  var types = UTILITY_TYPES_.filter(function (t) {
    return (!f.utility_type || f.utility_type === t) && rows.some(function (r) { return r.utility_type === t; });
  });
  var area = f.area_id ? areas[f.area_id] : null;
  return {
    year: f.year, months: months.map(function (x) { return x.ym; }), period_start: f.a, period_end: f.b, through: through, prev_ok: prevOk,
    window_hours: W, today: today, generated_at: isoVN_(now_()), generated_by_name: ctx.user.display_name || '',
    form_code: trimStr_(setting_('utility_form_code')), logo_rev: reportLogoRev_(),
    filters: {
      utility_type: f.utility_type, area_id: f.area_id, meter_id: f.meter_id,
      area: area ? { area_code: area.area_code || '', name_vi: area.name_vi || '', name_zh: area.name_zh || '' } : null,
      meter: focus ? { meter_code: focus.meter_code, name_vi: focus.name_vi || '', name_zh: focus.name_zh || '', utility_type: focus.utility_type } : null
    },
    types: types, tol: tolCfg, rows: rows, totals: meterTotals_(rows), mtot: mtot, balance: balance, balance_monthly: bm
  };
}

/** meter.reportYear — dữ liệu báo cáo năm (xem trước, Excel trên máy) */
function meterReportYear_(ctx) {
  return meterReportYearData_(ctx, ctx.req.payload || {});
}

/* ---------------- PDF ---------------- */

/**
 * Thống kê 12 tháng của một loại (app có bản giống: js/pages/meter-year.js yearStats): tháng đủ số / tháng đã qua, cộng các tháng đủ số,
 * trung bình tháng, tháng cao nhất (bỏ tháng có số ước lượng), cùng các tháng đủ số của năm trước (so sánh %).
 */
function utilYearStats_(t) {
  if (!t) return null;
  var ok = 0, sum = 0, max = null, maxI = -1, est = 0, past = 0, cur = 0, prev = 0, same = 0;
  t.v.forEach(function (v, i) {
    if (t.st[i] !== 'future') past++;
    if (v !== null && t.e[i]) est++;
    if (v === null || t.st[i] !== 'ok') return;
    ok++; sum += v;
    if (!t.e[i] && (max === null || v > max)) { max = v; maxI = i; }
    if (t.pv && t.pv[i] !== null && t.pst[i] === 'ok') { same++; cur += v; prev += t.pv[i]; }
  });
  var prevAll = 0, prevOk = 0;
  if (t.pv) t.pv.forEach(function (v, i) { if (v !== null && t.pst[i] === 'ok') { prevOk++; prevAll += v; } });
  return { ok: ok, past: past, sum: r3_(sum), avg: ok ? r3_(sum / ok) : null, max: max, maxI: maxI, est: est,
    same: same, cur: r3_(cur), prev: r3_(prev), change: same && prev > 0 ? Math.round((cur - prev) / prev * 1000) / 10 : null,
    prevOk: prevOk, prevSum: r3_(prevAll) };
}

/** "Tháng 3 · 3月" ngắn cho bảng: "03/2026" */
function ymShort_(ym) { return ym.slice(5, 7) + '/' + ym.slice(0, 4); }

/** Ô tóm tắt của trang năm */
function utilYearTiles_(data, ut) {
  var unit = UTILITY_UNIT_[ut];
  var st = utilYearStats_(data.mtot[ut]);
  var tiles = [];
  if (!st) return tiles;
  tiles.push({ label: lab_('my.year_use'), value: st.ok ? fmtQty_(st.sum) + ' ' + unit : lab_('mr.no_valid'), note: lab_('my.months_ok', { N: st.ok, M: st.past }) });
  tiles.push({ label: lab_('my.month_avg'), value: st.avg === null ? '—' : fmtQty_(st.avg, 1) + ' ' + unit });
  tiles.push({ label: lab_('my.month_max'), value: st.max === null ? '—' : fmtQty_(st.max) + ' ' + unit, note: st.maxI >= 0 ? ymShort_(data.months[st.maxI]) : '' });
  if (st.est) tiles.push({ label: lab_('my.est_months'), value: String(st.est), note: lab_('mr.est_days_note') });
  if (st.prevOk) tiles.push({ label: lab_('my.prev_year'), value: fmtQty_(st.prevSum) + ' ' + unit, note: lab_('my.months_ok', { N: st.prevOk, M: 12 }) });
  if (st.change !== null) tiles.push({ label: lab_('my.change'), value: (st.change > 0 ? '+' : '') + fmtQty_(st.change, 1) + ' %', note: lab_('my.change_note', { N: st.same }) });
  return tiles;
}

/** Ô một tháng: số (≈ ước lượng, * thiếu một phần); tháng chưa tới → trống; đang chạy → …; thiếu số → — */
function utilMonthCell_(v, st, est) { return utilDayCell_(v, st, est); }

/**
 * Bảng theo tháng: Tháng | từng đồng hồ (≤ 4) | Tổng | Năm trước | ± % ; dòng Cả năm (cộng tháng đủ số).
 * d1.40 (người dùng muốn báo cáo năm một tờ): bảng ≤ 6 cột chia hai nửa cạnh nhau — tháng 1–6 | tháng 7–12, dòng Cả năm cuối nửa phải;
 * nhiều cột hơn (nhiều đồng hồ + năm trước) thì một bảng dọc như cũ.
 */
function utilYearTable_(pd, data, ut) {
  var t = data.mtot[ut];
  if (!t) return;
  var unit = t.unit;
  var ms = data.rows.filter(function (r) { return r.utility_type === ut; });
  var many = ms.length > 1 && ms.length <= 4;
  var st = utilYearStats_(t);
  // Nhiều đồng hồ + năm trước quá 6 cột: bỏ cột Năm trước / ± % (so sánh năm trước vẫn có ở ô tóm tắt, Excel) để bảng chia đôi được
  var pv = t.pv && !(many && ms.length + 4 > 6) ? t.pv : null;
  var head = [lab_('rpt.month')].concat(many ? ms.map(function (r) { return r.meter_code + (r.in_total ? '' : ' ↳'); }) : [])
    .concat([lab_('mr.day_total') + ' (' + unit + ')']).concat(pv ? [lab_('my.prev_year'), '± %'] : []);
  var types = head.map(function (x, i) { return i ? 'num' : 'text'; });
  var chg = function (v, pv, s, ps) { return v !== null && pv !== null && pv !== undefined && s === 'ok' && ps === 'ok' && pv > 0 ? ((v - pv) / pv * 100 > 0 ? '+' : '') + fmtQty_(Math.round((v - pv) / pv * 1000) / 10, 1) : ''; };
  var rows = data.months.map(function (ym, i) {
    var r = [ymShort_(ym)];
    if (many) ms.forEach(function (x) { r.push(utilMonthCell_(x.m.v[i], x.m.s[i], x.m.e[i])); });
    r.push(utilMonthCell_(t.v[i], t.st[i], t.e[i]));
    if (pv) r.push(utilMonthCell_(pv[i], t.pst[i] === 'future' ? 'future' : t.pst[i], 0), chg(t.v[i], pv[i], t.st[i], t.pst[i]));
    return r;
  });
  var foot = [lab_('my.whole_year')];
  if (many) ms.forEach(function (x) { var s = 0, n = 0; x.m.v.forEach(function (v, i) { if (v !== null && x.m.s[i] === 'OK') { s += v; n++; } }); foot.push(n ? fmtQty_(r3_(s)) : '—'); });
  foot.push(st.ok ? fmtQty_(st.sum) : '—');
  if (pv) foot.push(st.prevOk ? fmtQty_(st.prevSum) : '—', '');
  var totCol = head.length - (pv ? 3 : 1);
  if (head.length <= 6) {
    // 14 hàng ảo chia đôi: nửa trái tháng 1–6 + hàng trống, nửa phải tháng 7–12 + Cả năm
    var blank = head.map(function () { return ''; });
    var at = function (i) { return i < 6 ? i : (i === 6 ? -1 : (i < 13 ? i - 1 : 12)); };
    var all = rows.concat([foot]);
    var navyAll = head.map(function (h, c) { return [c, PDF_C_.navy, true]; });
    return pdfDayGrid_(pd, all.concat([blank]), head, types, function (i) { var k = at(i); return k < 0 ? blank : all[k]; }, function (i) {
      var k = at(i);
      if (k === 12) return navyAll;
      return k >= 0 && k === st.maxI ? [[totCol, PDF_C_.navy, true]] : [];
    }, { split: true, wFirst: head.length > 5 ? 0.2 : 0.26 });
  }
  rows.push(foot);
  pdfTable_(pd, head, rows, types, {
    fontSize: 8,
    cellColor: function (i, c) { return (i === st.maxI && c === totCol) || i === 12 ? PDF_C_.navy : null; }
  });
}

/** Cân bằng từng tháng của đồng hồ tổng đang lọc: Tháng | Tổng | Cộng nhánh | Chênh lệch (%) */
function utilBalanceMonthly_(pd, bm, unit) {
  var cell = function (v, st) { return v !== null && v !== undefined ? fmtQty_(v) : (st === 'future' ? '' : (st === 'open' ? '…' : '—')); };
  var head = [lab_('rpt.month'), lab_('bal.col.total') + ' (' + unit + ')', lab_('bal.col.children'), lab_('bal.col.loss')];
  var rows = bm.months.map(function (ym, i) {
    return [ymShort_(ym), cell(bm.v[i], bm.st[i]), cell(bm.c[i], bm.st[i]), bm.loss[i] === null ? cell(null, bm.st[i]) : balLossText_(bm.loss[i], bm.pct[i])];
  });
  pdfTable_(pd, head, rows, ['text', 'num', 'num', 'num'], {
    fontSize: 8, cellColor: function (i, c) { return c === 3 && (bm.st[i] === 'over' || bm.st[i] === 'under') ? PDF_C_.bad : null; }
  });
}

/**
 * Chiều cao biểu đồ (pt) để trang năm vừa một tờ A4 (d1.40): mặc định ≤ 125 pt; mỗi dòng bảng cân bằng / chi tiết đồng hồ quá 5 dòng
 * bớt 20 pt, thấp nhất 70 pt (rất nhiều đồng hồ thì vẫn có thể sang trang 2).
 */
function utilYearChartPt_(nRows) { return Math.max(70, 125 - 20 * Math.max(0, nRows - 5)); }

/** Một trang năm của Điện hoặc Nước — gọn một tờ: hàng tiêu đề có logo to (như phiếu máy), một dòng thông tin, ô tóm tắt gọn */
function utilYearPage_(pd, data, ut, code, chartBlob, logo) {
  var unit = UTILITY_UNIT_[ut];
  var tp = LABELS['my.title'] || ['', ''];
  var ul = LABELS['utility_type.' + ut] || ['', ''];
  var f = data.filters || {};
  var ar = f.area;
  var gen = fmtDateVN_(data.generated_at) + ' ' + String(data.generated_at).slice(11, 16);
  var right = (data.form_code ? [lab_('rpt.form_code') + ': ' + data.form_code] : []).concat([lab_('rpt.number') + ': ' + code, lab_('rpt.generated_at') + ': ' + gen]);
  pdfTitleLogo_(pd, logo, tp[0].toUpperCase() + ' ' + data.year + ' — ' + ul[0].toUpperCase(), data.year + ' ' + tp[1] + ' — ' + ul[1], right, { wideLogo: true });
  var line = [{ label: lab_('my.year'), value: String(data.year) },
    { label: lab_('rpt.area'), value: ar ? (ar.area_code ? ar.area_code + ' · ' : '') + (ar.name_vi || '') + (ar.name_zh ? ' · ' + ar.name_zh : '') : lab_('mr.all_areas') }];
  if (f.meter) line.push({ label: lab_('ut.meter'), value: f.meter.meter_code + (f.meter.name_vi ? ' · ' + f.meter.name_vi : '') });
  line.push({ label: lab_('rpt.prepared_by'), value: data.generated_by_name || '' });
  pdfSumLine_(pd, line);
  pdfTiles_(pd, utilYearTiles_(data, ut), { compact: true });
  var bal = (data.balance || []).filter(function (r) { return r.utility_type === ut; });
  var bm = data.balance_monthly && bal.length === 1 && bal[0].meter_id === data.balance_monthly.meter_id ? data.balance_monthly : null;
  var mrows = data.rows.filter(function (r) { return r.utility_type === ut; });
  var extra = (bm ? 6 : bal.length) + (data.through ? mrows.length : 0);
  if (chartBlob) {
    try { pdfChartImage_(pd, chartBlob, utilYearChartPt_(extra)); } catch (e) { /* ảnh lỗi: PDF vẫn dựng, không ảnh */ }
  }
  pdfHeading_(pd, lab_('my.by_month') + '  ·  ' + unit, 4, 9);
  utilYearTable_(pd, data, ut);
  if (bm) {
    pdfHeading_(pd, lab_('my.bal_monthly') + '  ·  ' + unit, 4, 9);
    utilBalanceMonthly_(pd, bm, unit);
  } else if (bal.length) {
    pdfHeading_(pd, lab_('bal.title') + ' (' + lab_('my.through', { A: '01/' + data.year, B: ymShort_(data.through.slice(0, 7)) }) + ')', 4, 9);
    utilBalanceTable_(pd, bal, unit, { pad: true });
  }
  if (data.through) {
    pdfHeading_(pd, lab_('mr.meters_detail') + ' (' + lab_('my.through', { A: '01/' + data.year, B: ymShort_(data.through.slice(0, 7)) }) + ')', 4, 9);
    utilMeterTable_(pd, mrows, { pad: true });
  }
  var notes = ['my.note.rule', 'mr.note.rule'];
  var t = data.mtot[ut];
  if (t && t.st.indexOf('partial') >= 0) notes.push('my.note.partial');
  if (t && t.e.indexOf(1) >= 0) notes.push('mr.note.est');
  if (bal.length) notes.push('bal.note');
  notes = notes.map(function (n) { return lab_(n); });
  notes.push(lab_('ut.window_note', { W: data.window_hours }));
  pdfPara_(pd.body.appendParagraph(notes.join('  ·  ')), { before: 3, text: true, size: 7, color: PDF_C_.muted, italic: true });
  pdfSign_(pd, data.generated_by_name, true);
}

/** meter.reportYearPdf {year, utility_type?, area_id?, meter_id?, charts?} — PDF báo cáo năm, mỗi loại một trang A4 dọc */
function meterReportYearPdf_(ctx) {
  var p = ctx.req.payload || {};
  var data = meterReportYearData_(ctx, p);
  if (!data.types.length) throw validationError_([fieldError_('year', 'NO_DATA')]);
  var code = withWriteLock_(function () {
    var st = readState_(), su = {};
    var c = allocCode_(st, su, 'REPORT');
    stateWrite_(st, su, ctx.user.user_id);
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'meter.reportYearPdf', entity_type: 'METER', entity_id: data.filters.meter_id || '',
      before_json: null, after_json: { report_code: c, year: data.year, utility_type: data.filters.utility_type, area_id: data.filters.area_id, meter_id: data.filters.meter_id },
      operation_id: '', auth_basis: authBasis_(ctx) });
    return c;
  });
  var charts = p.charts && typeof p.charts === 'object' ? p.charts : {};
  var tp = LABELS['my.title'] || ['', ''];
  var gen = fmtDateVN_(data.generated_at) + ' ' + String(data.generated_at).slice(11, 16);
  var footer = (data.form_code ? data.form_code + ' · ' : '') + tp[0] + ' ' + data.year + ' · ' + code + ' · ' + lab_('rpt.generated_at') + ' ' + gen;
  // Logo không ở đầu trang mà cạnh tiêu đề (to hơn, đỡ tốn lề trên) — như phiếu một máy
  var logo = reportLogoBlob_();
  var pd = pdfStart_({ wide: false, footer: footer, logo: null });
  try {
    data.types.forEach(function (ut, i) {
      if (i) pd.body.appendPageBreak();
      utilYearPage_(pd, data, ut, code, reportChartBlob_(charts[ut]), logo);
    });
  } catch (e) {
    try { DriveApp.getFileById(pd.doc.getId()).setTrashed(true); } catch (e2) { /* bỏ qua */ }
    throw e;
  }
  var bytes = pdfFinish_(pd);
  var tag = data.filters.meter ? data.filters.meter.meter_code : (data.filters.utility_type === 'ELECTRICITY' ? 'dien' : (data.filters.utility_type === 'WATER' ? 'nuoc' : 'dien-nuoc'));
  return { file_name: code + '_' + tag + '_nam-' + data.year + '.pdf', report_code: code, mime_type: 'application/pdf', content_b64: b64_(bytes) };
}
