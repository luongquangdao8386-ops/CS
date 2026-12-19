/* 48_blank_form: Biểu mẫu trống (d1.42) — người dùng 19/12/2026: "hệ máy nén khí có 1 biểu mẫu chung và có mã … tải biểu mẫu đấy đầy
 * đủ để lưu hồ sơ", "biểu mẫu trống chưa ghi số liệu các ngày thôi, còn lại phải đầy đủ".
 * template.formPdf {template_id, ym?} → PDF A4 ngang của một mẫu checksheet như biểu giấy, chưa ghi số liệu: logo, tên biểu, mã biểu,
 * phiên bản, tần suất; ô Thiết bị / Khu vực / Tháng để ghi tay; bảng hạng mục (phần A kiểm tra, phần B bảo dưỡng định kỳ có chu kỳ)
 * × cột kỳ để trống, hàng Người kiểm / Người bảo dưỡng / Trưởng BP xác nhận; cách ghi + ký hiệu; bảng bất thường trống 2 dòng; khối ký (ký, ghi tên tay).
 * Có tháng (ym): ghi sẵn tháng, thứ dưới số ngày (Chủ nhật chữ đỏ), ô xám ngày nghỉ theo lịch và ngày không có lịch bảo dưỡng.
 * Trang sau (khi có): hướng dẫn kiểm tra từng hạng mục (tiêu chuẩn hai thứ tiếng, cách kiểm tra). Chỉ đọc, không cấp số báo cáo.
 */

var BF_BLANK_ = '________________';
var BF_APPLY_MAX_ = 30; // dòng "Áp dụng cho": tối đa 30 máy, còn lại ghi "+N"

/*
 * Bố cục một trang biểu trống (d1.45, người dùng 19/12/2026: "ưu tiên phần bảng cần to ra, chữ ký sát mép dưới, lề trên lề dưới sát mép").
 * Số đo từ PDF thật của Google (KB-02, d1.44, lề 28): khối tiêu đề + dòng Thiết bị/Khu vực/Tháng ≈ 68 pt; từ cuối bảng tới hết khối ký
 * (không kể dòng chú giải) ≈ 152 pt; mỗi dòng chú giải 7 pt ≈ 9,8 pt + 2 pt trước đoạn. Bảng được phần còn lại trừ 12 pt dự phòng.
 */
var BF_MARGIN_V_ = 12; // lề trên/dưới (pt) ≈ 4,2 mm — sát mép nhưng máy in văn phòng vẫn in hết
var BF_TOP_PT_ = 68, BF_BOTTOM_PT_ = 152, BF_SAFE_PT_ = 12;

/** Chiều cao dành cho cả bảng hạng mục (pt): trang trừ lề, khối tiêu đề, dòng chú giải (ước lượng số dòng), bất thường + khối ký, dự phòng */
function blankFormBudget_(pd, notes) {
  var noteH = notes.reduce(function (a, t) { return a + 2 + pdfEstLines_(t, pd.width, 7) * 9.8; }, 0);
  return Math.floor(595 - 2 * BF_MARGIN_V_ - BF_TOP_PT_ - BF_BOTTOM_PT_ - noteH - BF_SAFE_PT_);
}

/** Đoạn trống cuối trang (Google tự thêm sau bảng ký, cỡ 11 pt): thu nhỏ để không đẩy sang trang trắng khi bảng đã kín trang */
function blankFormTail_(pd) {
  pdfTry_('bf.tail', function () {
    var n = pd.body.getNumChildren();
    var last = n ? pd.body.getChild(n - 1) : null;
    var p = last && last.getType() === DocumentApp.ElementType.PARAGRAPH ? last.asParagraph() : pd.body.appendParagraph('');
    p.setAttributes(pdfAttrs_({ FONT_SIZE: 1, SPACING_BEFORE: 0, SPACING_AFTER: 0, LINE_SPACING: 1 }));
  });
}

/** Cột kỳ của biểu trống: [{label, date?}] — theo ngày 1–31 (hoặc ngày của tháng chọn), tuần 1–5, tháng T1–T12 */
function blankFormCols_(tpl, ym, shift) {
  var f = tpl.frequency;
  var out = [], i;
  if (f === 'MONTH') {
    for (i = 1; i <= 12; i++) out.push({ label: 'T' + i });
    return out;
  }
  if (ym) {
    return monthPeriods_(f, ym, shift).map(function (p) {
      if (f !== 'DAY' && f !== 'SHIFT') return { label: p.label };
      var wd = new Date(p.date + 'T00:00:00Z').getUTCDay() || 7;
      return { label: p.label + '\n' + ((LABELS['wd_short.' + wd] || [''])[0]), date: p.date, sun: wd === 7 };
    });
  }
  var n = f === 'WEEK' ? 5 : 31;
  for (i = 1; i <= n; i++) out.push({ label: f === 'WEEK' ? 'W' + i : String(i) });
  return out;
}

/** Hạng mục của phiên bản đang dùng: {a: [...], b: [...]} — b = bảo dưỡng định kỳ (có chu kỳ) */
function blankFormItems_(tpl) {
  var a = [], b = [];
  templateItems_(tpl.template_id, tpl.revision).forEach(function (it) {
    var e = effItem_(it, null);
    var stdVi = stdText_(e, 'vi'), stdZh = stdText_(e, 'zh');
    var x = { key: e.item_key, vi: e.name_vi || '', zh: e.name_zh || '', std: stdVi + (stdZh && stdZh !== stdVi ? '\n' + stdZh : ''),
      stdVi: stdVi, stdZh: stdZh, howVi: trimStr_(e.how_vi), howZh: trimStr_(e.how_zh), cycle: isPmItem_(e) ? String(e.cycle) : '', choices: it.choices_json };
    (x.cycle ? b : a).push(x);
  });
  return { a: a, b: b };
}

/**
 * Lưới biểu trống (cùng dạng monthGrid_ để in bằng pdfGrid_): hàng phần A, Người kiểm, phần B (B1…), Người bảo dưỡng, Trưởng BP xác nhận.
 * Ô trống; có tháng: ô xám ngày nghỉ theo lịch (cả cột) và ngày không có lịch bảo dưỡng (hàng B).
 */
function blankFormGrid_(tpl, items, ym, shift) {
  var cols = blankFormCols_(tpl, ym, shift);
  var byDay = tpl.frequency === 'DAY' || tpl.frequency === 'SHIFT';
  var head = ['#', lab_('rpt.col_item'), lab_('rpt.col_std')].concat(cols.map(function (c) { return c.label; }));
  var sun = [];
  cols.forEach(function (c, j) { if (c.sun) sun.push(j + 3); });
  var off = cols.map(function (c) { return !!(c.date && tplOffDay_(tpl, c.date, null)); });
  var plan = ym ? pmPlan_(tpl) : {};
  var rows = [], colors = [], extra = [];
  var name = function (k) { return k.vi + (k.zh ? (cols.length > 12 ? '\n' : ' · ') + k.zh : ''); };
  var push = function (row, colFn, isExtra) {
    var col = [null, null, null];
    cols.forEach(function (c, j) { row.push(''); col.push(colFn(c, j)); });
    rows.push(row); colors.push(col);
    if (isExtra) extra.push(rows.length - 1);
  };
  var offCol = function (c, j) { return off[j] ? PDF_CELL_C_.OFF : null; };
  items.a.forEach(function (k, i) { push([String(i + 1), name(k), k.std], offCol); });
  push(['', lab_('rpt.row_checker'), ''], offCol, true);
  if (items.b.length) {
    items.b.forEach(function (k, i) {
      var dates = {};
      (plan[k.key] || []).forEach(function (d) { dates[d] = true; });
      var cyc = lab_('cycle.' + k.cycle).split(' · ')[0];
      push(['B' + (i + 1), name(k), cyc + (k.std ? ' · ' + k.std : '')], function (c) { return ym && byDay && c.date && !dates[c.date] ? PDF_CELL_C_.OFF : null; });
    });
    push(['', lab_('rpt.row_maint'), ''], function (c) {
      if (!ym || !byDay || !c.date) return null;
      return items.b.some(function (k) { return (plan[k.key] || []).indexOf(c.date) >= 0; }) ? null : PDF_CELL_C_.OFF;
    }, true);
  }
  push(['', lab_('rpt.row_confirm'), ''], offCol, true);
  var syms = [];
  items.a.concat(items.b).forEach(function (k) {
    (Array.isArray(k.choices) ? k.choices : []).forEach(function (c) {
      if (c && c.sym && !syms.some(function (x) { return x.sym === c.sym; })) syms.push({ sym: String(c.sym), vi: c.vi || '', zh: c.zh || '' });
    });
  });
  return { head: head, rows: rows, colors: colors, nCols: head.length, sun: sun, extra: extra, syms: syms, tight: true, fitAll: true };
}

/** Máy đang gán mẫu này (gán còn dùng, máy còn dùng, khu vực người in) theo thứ tự máy */
function blankFormMachines_(ctx, tid) {
  var ids = {};
  readRows_('Assignments').forEach(function (a) { if (!a.archived_at && a.active && a.template_id === tid) ids[a.machine_id] = true; });
  return readRows_('Machines').filter(function (m) { return ids[m.machine_id] && m.active && !m.archived_at && areaAllowed_(ctx.user, m.area_id); }).sort(macCmp_);
}

/** Một trang biểu trống của mẫu (mỗi ca một trang với mẫu theo ca) */
function blankFormSheet_(pd, tpl, items, o) {
  var fc = trimStr_(tpl.form_code);
  pdfTitleLogo_(pd, o.logo, String(tpl.name_vi || tpl.name_zh || tpl.template_code || '').toUpperCase(), tpl.name_vi && tpl.name_zh ? String(tpl.name_zh) : '', [
    lab_('rpt.form_code') + ': ' + (fc || '__________'),
    lab_('bf.revision') + ': ' + (tpl.revision || 1),
    lab_('bf.freq') + ': ' + lab_('freq_each.' + tpl.frequency).split(' · ')[0]
  ].concat(o.shiftLine ? [o.shiftLine] : []));
  var ym = o.ym;
  pdfSumLine_(pd, [
    { label: lab_('rpt.machine'), value: BF_BLANK_ + BF_BLANK_ },
    { label: lab_('rpt.area'), value: BF_BLANK_ },
    tpl.frequency === 'MONTH'
      ? { label: lab_('bf.year'), value: ym ? ym.slice(0, 4) : '________' }
      : { label: lab_('rpt.month'), value: ym ? ym.slice(5, 7) + '/' + ym.slice(0, 4) : '_____/________' }
  ]);
  var g = blankFormGrid_(tpl, items, ym, o.shift);
  var sym = symLegend_([g]);
  var notes = [lab_('bf.legend') + (sym ? ' · ' + sym : '') + (items.b.length ? ' · ' + lab_(ym ? 'bf.legend_pm_plan' : 'bf.legend_pm') : '') +
    (ym && tpl.off_days === true && (tpl.frequency === 'DAY' || tpl.frequency === 'SHIFT') ? ' · ' + lab_('bf.legend_off') : '')];
  if (o.applies) notes.push(lab_('bf.applies') + ': ' + o.applies);
  // d1.45: bảng chiếm hết phần còn lại của trang (budget = cả bảng), khối ký xuống sát cuối trang
  pdfGrid_(pd, g, blankFormBudget_(pd, notes));
  notes.forEach(function (n) { pdfText_(pdfNote_(pd, n), 7); });
  pdfHeading_(pd, lab_('rpt.abnormals'), 4, 8);
  var t = pdfPlain_(pd.body.appendTable([[lab_('rpt.col_date'), lab_('rpt.col_item'), lab_('rpt.col_note'), lab_('rpt.col_resolution'), lab_('rpt.col_by')]]
    .concat([0, 1].map(function () { return ['', '', '', '', '']; }))));
  pdfTry_('bf.abn', function () {
    t.setBorderWidth(1).setBorderColor(PDF_C_.grid);
    var w = pd.width, ws = [70, Math.round(w * 0.24), Math.round(w * 0.24), 0, 110];
    ws[3] = w - ws.reduce(function (a, x) { return a + x; }, 0);
    ws.forEach(function (x, i) { t.setColumnWidth(i, x); });
    pdfText_(t, 8, PDF_C_.ink);
    pdfText_(t.getRow(0), 8, PDF_C_.navy, true);
    for (var c = 0; c < 5; c++) { t.getRow(0).getCell(c).setBackgroundColor(PDF_C_.head); pdfCellPad_(t.getRow(0).getCell(c), 1, 3); }
    for (var r = 1; r < 3; r++) t.getRow(r).setMinimumHeight(16);
  });
  pdfSign_(pd, '', true, 'bf.checked_by', true);
  blankFormTail_(pd);
  return g;
}

/** Trang hướng dẫn: hạng mục, tiêu chuẩn (Việt / Trung), cách kiểm tra, chu kỳ — khi mẫu có cách kiểm tra hoặc tiêu chuẩn tiếng Trung riêng */
function blankFormGuide_(pd, tpl, items) {
  var all = items.a.map(function (k, i) { return { no: String(i + 1), k: k }; })
    .concat(items.b.map(function (k, i) { return { no: 'B' + (i + 1), k: k }; }));
  var need = all.some(function (x) { return x.k.howVi || x.k.howZh || (x.k.stdZh && x.k.stdZh !== x.k.stdVi); });
  if (!need) return false;
  dossierBreak_(pd);
  pdfHeading_(pd, lab_('bf.guide_title'), 0, 11);
  pdfTable_(pd, ['#', lab_('rpt.col_item'), lab_('rpt.col_std'), lab_('bf.col_how'), lab_('rpt.me_cycle')], all.map(function (x) {
    var k = x.k;
    return [x.no, k.vi + (k.zh ? '\n' + k.zh : ''), k.std, k.howVi + (k.howZh && k.howZh !== k.howVi ? (k.howVi ? '\n' : '') + k.howZh : ''),
      lab_(k.cycle ? 'cycle.' + k.cycle : 'freq_each.' + tpl.frequency)];
  }), ['text', 'text', 'text', 'text', 'text']);
  return true;
}

/**
 * template.formPdf {template_id, ym?} — biểu mẫu trống của một mẫu (phiên bản đang dùng). Trả {file_name, mime_type, content_b64,
 * form_code, revision, pages: số trang biểu (mẫu theo ca: mỗi ca một trang), guide: có trang hướng dẫn}.
 */
function templateFormPdf_(ctx) {
  var p = ctx.req.payload || {};
  var tid = trimStr_(p.template_id);
  var tpl = tid ? findOne_('Templates', 'template_id', tid) : null;
  if (!tpl || tpl.archived_at) throw validationError_([fieldError_('template_id', 'NOT_FOUND')]);
  var ym = trimStr_(p.ym);
  if (ym && !/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw validationError_([fieldError_('ym', 'INVALID_VALUE')]);
  var items = blankFormItems_(tpl);
  if (!items.a.length && !items.b.length) throw validationError_([fieldError_('template_id', 'BF_EMPTY')]);
  var macs = blankFormMachines_(ctx, tid);
  var applies = macs.slice(0, BF_APPLY_MAX_).map(function (m) { return m.machine_code + ' ' + (m.name_vi || m.name_zh || ''); }).join(' · ') +
    (macs.length > BF_APPLY_MAX_ ? ' · +' + (macs.length - BF_APPLY_MAX_) : '');
  var shifts = [''];
  if (tpl.frequency === 'SHIFT') { shifts = tplShifts_(tpl); if (!shifts.length) shifts = ['']; }
  var shiftsAll = shiftsCfg_();
  var pd = pdfStart_({ wide: true, logo: null });
  pd.budgetMs = 30000;
  pdfTry_('margins', function () { pd.body.setMarginTop(BF_MARGIN_V_).setMarginBottom(BF_MARGIN_V_); });
  var logo = reportLogoBlob_();
  shifts.forEach(function (sh, i) {
    if (i) dossierBreak_(pd);
    var sc = sh ? shiftsAll.filter(function (x) { return String(x.no) === sh; })[0] : null;
    pd.t0 = Date.now();
    blankFormSheet_(pd, tpl, items, { logo: logo, ym: ym, shift: sh, applies: applies,
      shiftLine: sh ? lab_('rpt.shift', { N: sh }).split(' · ')[0] + (sc ? ' (' + sc.start + ' – ' + sc.end + ')' : '') : '' });
  });
  var guide = blankFormGuide_(pd, tpl, items);
  var bytes = pdfFinish_(pd);
  var tag = String(tpl.form_code || tpl.template_code || 'bieu').replace(/[\\/:*?"<>|\s]+/g, '-');
  return { file_name: 'BieuMau_' + tag + (ym ? '_' + ym : '') + '.pdf', mime_type: 'application/pdf', content_b64: b64_(bytes),
    form_code: trimStr_(tpl.form_code), revision: Number(tpl.revision) || 1, pages: shifts.length, guide: guide, machines: macs.length };
}
