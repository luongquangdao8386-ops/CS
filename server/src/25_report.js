/* 25_report: logo công ty trên báo cáo và PDF bảng tháng của từng máy (bộ dựng PDF lấy từ M&E d4.11).
 * Logo công ty: tệp riêng tư trong thư mục dữ liệu app, Settings giữ ID tệp và mã phiên bản; Quản trị tải lên/gỡ trong app.
 * PDF dựng bằng Google Docs (khổ A4 ngang): đầu trang logo, tiêu đề hai thứ tiếng, thông tin máy, ô tóm tắt, bảng tháng
 * (hạng mục × ngày, ô Cần chú ý nền vàng, Không đạt nền đỏ, bỏ sót "–"), bất thường và cách xử lý, khối ký. */

function fmtDateVN_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
}

/** Nhãn hai thứ tiếng từ từ điển của app (i18n/labels.json chép vào Code.gs lúc build) */
function lab_(key, vars) {
  var p = LABELS[key] || [key, key];
  var vi = p[0], zh = p[1];
  if (vars) Object.keys(vars).forEach(function (k) { vi = vi.split('{' + k + '}').join(vars[k]); zh = zh.split('{' + k + '}').join(vars[k]); });
  return vi + ' · ' + zh;
}

var REPORT_LOGO_MAX_BYTES_ = 1048576;
var PDF_C_ = {
  navy: '#17324F', ink: '#1F2933', muted: '#5B6875', line: '#C9D3DF', head: '#E6ECF3', zebra: '#F7F9FC', tile: '#F1F5F9', white: '#FFFFFF', grid: '#AFBCCC',
  good: '#1E7B4A', bad: '#B42318', bar: '#2A78D6', elec: '#EB6834', water: '#2A78D6', elecLight: '#F6C1AA', waterLight: '#AFCBEF'
};
var PDF_STYLE_BUDGET_MS_ = 12000;
var PDF_LOGO_PX_H_ = 56;   // chiều cao logo đầu trang (Docs tính px ≈ 0,75 pt → khoảng 42 pt, 1,5 cm)
var PDF_MARGIN_ = 40;
var PDF_BAR_PT_ = 7;       // cỡ chữ của thanh; mỗi ký tự khối tính rộng tối đa 1 em (7 pt) để thanh dài nhất không tràn dòng dù phông thay thế rộng

/* ---------------- Logo báo cáo ---------------- */

/** Tệp logo đang dùng (Blob) hoặc null khi chưa có / tệp đã mất */
function reportLogoBlob_() {
  var id = setting_('report_logo_file_id');
  if (!id) return null;
  try {
    var f = DriveApp.getFileById(String(id));
    if (f.isTrashed()) return null;
    return f.getBlob();
  } catch (e) { return null; }
}

function reportLogoRev_() { return String(setting_('report_logo_rev') || ''); }

/** report.logo.get: logo cho bản xem trước và Excel trên máy ({rev: ''} khi chưa có) */
function reportLogoGet_(ctx) {
  var b = reportLogoBlob_();
  if (!b) return { rev: '' };
  return { rev: reportLogoRev_(), mime_type: b.getContentType(), content_b64: b64_(b.getBytes()) };
}

/**
 * report.logo.set {content_b64, mime_type: image/png | image/jpeg} hoặc {remove: true} — C4, PIN.
 * Ảnh ≤ 1 MB (app thu nhỏ trước khi gửi); cùng nội dung với logo đang dùng → trả luôn, không tạo tệp mới.
 */
function reportLogoSet_(ctx) {
  var p = ctx.req.payload || {};
  var by = ctx.user.user_id;
  var oldId = String(setting_('report_logo_file_id') || '');
  var before = { rev: reportLogoRev_() };
  var audit = function (after) {
    writeAudit_({ user_id: by, device_id: ctx.req.device_id, action: 'report.logo.set', entity_type: 'SETTINGS', entity_id: 'report_logo',
      before_json: before, after_json: after, operation_id: ctx.req.operation_id || '', auth_basis: authBasis_(ctx) });
  };
  if (p.remove === true) {
    withWriteLock_(function () {
      writeSetting_('report_logo_file_id', '', by);
      writeSetting_('report_logo_rev', '', by);
      audit({ rev: '' });
    });
    if (oldId) { try { trashQuietly_(DriveApp.getFileById(oldId)); } catch (e) { /* bỏ qua */ } }
    return { rev: '' };
  }
  var errs = [];
  if (p.mime_type !== 'image/png' && p.mime_type !== 'image/jpeg') errs.push(fieldError_('mime_type', 'FILE_TYPE'));
  if (typeof p.content_b64 !== 'string' || !p.content_b64) errs.push(fieldError_('content_b64', 'REQUIRED'));
  if (errs.length) throw validationError_(errs);
  var bytes;
  try { bytes = b64d_(p.content_b64); } catch (e) { throw validationError_([fieldError_('content_b64', 'INVALID_VALUE')]); }
  if (!bytes.length) throw validationError_([fieldError_('content_b64', 'REQUIRED')]);
  if (bytes.length > REPORT_LOGO_MAX_BYTES_) throw validationError_([fieldError_('content_b64', 'FILE_TOO_LARGE')]);
  if (!magicOk_(bytes, p.mime_type)) throw validationError_([fieldError_('mime_type', 'FILE_TYPE')]);
  var rev = b64url_(sha256_(bytes)).slice(0, 16);
  if (rev === before.rev && reportLogoBlob_()) return { rev: rev };
  var file = appFolder_().createFile(Utilities.newBlob(bytes, p.mime_type, 'report-logo.' + DOC_MIME_[p.mime_type].ext));
  try {
    withWriteLock_(function () {
      writeSetting_('report_logo_file_id', file.getId(), by);
      writeSetting_('report_logo_rev', rev, by);
      audit({ rev: rev, bytes: bytes.length, mime_type: p.mime_type });
    });
  } catch (e) {
    trashQuietly_(file);
    throw e;
  }
  if (oldId && oldId !== file.getId()) { try { trashQuietly_(DriveApp.getFileById(oldId)); } catch (e2) { /* bỏ qua */ } }
  return { rev: rev };
}

/* ---------------- Khung PDF dùng chung ---------------- */

function pdfAttrs_(o) {
  var A = DocumentApp.Attribute, out = {};
  Object.keys(o).forEach(function (k) { out[A[k]] = o[k]; });
  return out;
}

/** Chữ của cả phần tử: cỡ, màu, đậm, nghiêng (editAsText dùng được cho đoạn, ô, hàng, bảng) */
function pdfText_(el, size, color, bold, italic) {
  var t = el.editAsText();
  if (size) t.setFontSize(size);
  if (color) t.setForegroundColor(color);
  if (bold !== undefined && bold !== null) t.setBold(!!bold);
  if (italic !== undefined && italic !== null) t.setItalic(!!italic);
  return el;
}

function pdfPara_(p, o) {
  if (o.align) p.setAlignment(DocumentApp.HorizontalAlignment[o.align]);
  p.setSpacingBefore(o.before || 0);
  p.setSpacingAfter(o.after || 0);
  if (o.line) p.setLineSpacing(o.line);
  if (o.text !== undefined) pdfText_(p, o.size, o.color, o.bold, o.italic);
  return p;
}

/**
 * Tạo tài liệu tạm: khổ A4 (ngang khi `wide`), lề, đầu trang có logo (nếu có), chân trang một dòng.
 * Trả {doc, body, width (pt dùng được), t0, logo}.
 */
function pdfStart_(opts) {
  var doc = DocumentApp.create(NAME_PREFIX + 'TMP_' + uuid_());
  var body = doc.getBody();
  var pageW = opts.wide ? 842 : 595, pageH = opts.wide ? 595 : 842;
  body.setPageWidth(pageW);
  body.setPageHeight(pageH);
  var logo = opts.logo === undefined ? reportLogoBlob_() : opts.logo;
  body.setMarginLeft(PDF_MARGIN_).setMarginRight(PDF_MARGIN_).setMarginBottom(44).setMarginTop(logo ? 84 : 40);
  if (logo) {
    try {
      var hs = doc.addHeader();
      var hp = hs.getParagraphs()[0] || hs.appendParagraph('');
      pdfPara_(hp, { align: 'LEFT' });
      var img = hp.appendInlineImage(logo);
      var w0 = img.getWidth(), h0 = img.getHeight();
      var h = PDF_LOGO_PX_H_, w = w0 && h0 ? Math.round(h * w0 / h0) : h;
      if (w > 220) { w = 220; h = w0 && h0 ? Math.round(w * h0 / w0) : h; }
      img.setWidth(w).setHeight(h);
    } catch (e) { logo = null; body.setMarginTop(40); }
  }
  if (opts.footer) {
    var fs = doc.addFooter();
    var fp = fs.getParagraphs()[0] || fs.appendParagraph('');
    fp.setText(opts.footer);
    pdfPara_(fp, { align: 'CENTER', text: true, size: 7, color: PDF_C_.muted });
  }
  return { doc: doc, body: body, width: pageW - 2 * PDF_MARGIN_, t0: Date.now(), logo: !!logo };
}

/** Lưu, đổi sang PDF, bỏ tệp tạm vào thùng rác */
function pdfFinish_(pd) {
  var id = pd.doc.getId();
  try {
    pd.doc.saveAndClose();
    return DriveApp.getFileById(id).getAs('application/pdf').getBytes();
  } finally {
    try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* bỏ qua */ }
  }
}

function pdfTimeLeft_(pd) { return Date.now() - pd.t0 < (pd.budgetMs || PDF_STYLE_BUDGET_MS_); }

/** Khối tiêu đề: dòng Việt to, dòng Trung dưới, căn giữa (dùng đoạn trống đầu thân tài liệu) */
function pdfTitle_(pd, vi, zh, compact) {
  var p0 = pd.body.getParagraphs()[0];
  p0.setText(vi || zh || '');
  var gap = compact ? 4 : 10;
  pdfPara_(p0, { align: 'CENTER', after: zh && vi ? (compact ? 0 : 2) : gap, text: true, size: compact ? 14 : 16, color: PDF_C_.navy, bold: true });
  if (zh && vi) pdfPara_(pd.body.appendParagraph(zh), { align: 'CENTER', after: gap, text: true, size: compact ? 10 : 12, color: PDF_C_.navy, bold: true });
}

var PDF_TITLE_LOGO_PX_H_ = 84; // logo cạnh tiêu đề phiếu máy (≈ 63 pt, 2,2 cm)

/**
 * Hàng tiêu đề có logo: [logo | tên Việt / Trung căn giữa | trống] — không logo thì như pdfTitle_ gọn.
 * Mỗi bước trang trí bọc try riêng (d1.15: bản d1.14 lỗi trên máy chủ thật): bước nào hỏng thì bỏ qua, phiếu vẫn ra.
 */
function pdfTitleLogo_(pd, logo, vi, zh, right, o) {
  o = o || {};
  var side = Math.round(pd.width * 0.25);
  var t = pdfPlain_(pd.body.appendTable([['', vi || zh || '', (right || []).join('\n')]]));
  t.setColumnWidth(0, side).setColumnWidth(1, pd.width - 2 * side).setColumnWidth(2, side);
  // o.wideLogo (báo cáo năm d1.40): cột logo rộng theo tỷ lệ logo (25–42 % bề ngang), cột phải 22 % — logo ngang dài vẫn to
  var r = t.getRow(0);
  var tc = r.getCell(1);
  pdfText_(tc, 14, PDF_C_.navy, true);
  pdfCellAlign_(tc, 'CENTER');
  if (zh && vi) pdfPara_(tc.appendParagraph(zh), { align: 'CENTER', text: true, size: 10, color: PDF_C_.navy, bold: true });
  // Ô phải: mã biểu mẫu, số, lập lúc (căn phải, chữ nhỏ)
  var rc = r.getCell(2);
  pdfText_(rc, 8, PDF_C_.ink, false);
  pdfCellAlign_(rc, 'RIGHT');
  pdfTry_('title.pad', function () {
    for (var c = 0; c < 3; c++) { pdfCellPad_(r.getCell(c), 0, 0); r.getCell(c).setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER); }
  });
  if (logo) pdfTry_('title.logo', function () {
    var img = r.getCell(0).getChild(0).asParagraph().appendInlineImage(logo);
    var w0 = img.getWidth(), h0 = img.getHeight();
    var h = PDF_TITLE_LOGO_PX_H_, w = w0 && h0 ? Math.round(h * w0 / h0) : h;
    if (o.wideLogo) {
      var rs = Math.round(pd.width * 0.22);
      side = Math.max(Math.round(pd.width * 0.25), Math.min(Math.round(pd.width * 0.42), Math.ceil((w + 4) * 0.75)));
      t.setColumnWidth(0, side).setColumnWidth(1, pd.width - side - rs).setColumnWidth(2, rs);
    }
    var maxW = Math.floor(side / 0.75) - 4;
    if (w > maxW) { w = maxW; h = w0 && h0 ? Math.round(w * h0 / w0) : h; }
    img.setWidth(w).setHeight(h);
  });
  // Đoạn trống đầu tài liệu (trước bảng tiêu đề): thu nhỏ cho đỡ tốn chỗ
  pdfTry_('title.p0', function () { pdfPara_(pd.body.getParagraphs()[0], { before: 0, after: 0, text: true, size: 2 }); });
  pdfPara_(pd.body.appendParagraph(' '), { before: 0, after: 2, text: true, size: 4 });
}

/** Chạy một bước trang trí PDF; lỗi thì ghi nhật ký và bỏ qua (phiếu vẫn tạo được) */
function pdfTry_(name, fn) {
  try { fn(); return true; } catch (e) { console.warn('PDF_STEP ' + name + ' ' + (e && e.message ? e.message : e)); return false; }
}

function pdfHeading_(pd, text, before, size) {
  return pdfPara_(pd.body.appendParagraph(text), { before: before === undefined ? 12 : before, after: size ? 2 : 4, text: true, size: size || 10, color: PDF_C_.navy, bold: true });
}

function pdfNote_(pd, text) {
  return pdfPara_(pd.body.appendParagraph(text), { before: 2, text: true, size: 8, color: PDF_C_.muted, italic: true });
}

/** Bảng không viền, đệm ô nhỏ */
function pdfPlain_(t) {
  t.setBorderWidth(0);
  return t;
}

function pdfCellPad_(c, v, h) {
  c.setPaddingTop(v).setPaddingBottom(v).setPaddingLeft(h).setPaddingRight(h);
  return c;
}

/** Căn mọi đoạn trong ô */
function pdfCellAlign_(c, align) {
  var A = DocumentApp.HorizontalAlignment[align];
  for (var i = 0; i < c.getNumChildren(); i++) {
    var ch = c.getChild(i);
    if (ch.getType() === DocumentApp.ElementType.PARAGRAPH) ch.asParagraph().setAlignment(A);
  }
}

/** Giãn dòng mọi đoạn trong ô */
function pdfCellLine_(c, line) {
  pdfTry_('cell.line', function () {
    for (var i = 0; i < c.getNumChildren(); i++) {
      var ch = c.getChild(i);
      if (ch.getType() === DocumentApp.ElementType.PARAGRAPH) { var p = ch.asParagraph(); p.setLineSpacing(line); p.setSpacingBefore(0); p.setSpacingAfter(0); }
    }
  });
}

/** Thông tin hai cột: trái (kỳ, khu vực, lọc), phải (số báo cáo, ngày lập, người lập — căn phải). lines = [[nhãn, giá trị]] */
function pdfMeta_(pd, left, right, size) {
  var fmt = function (l) { return l[1] ? l[0] + ': ' + l[1] : l[0]; };
  var t = pdfPlain_(pd.body.appendTable([[left.map(fmt).join('\n'), right.map(fmt).join('\n')]]));
  t.setColumnWidth(0, Math.round(pd.width * 0.56)).setColumnWidth(1, pd.width - Math.round(pd.width * 0.56));
  pdfText_(t, size || 9, PDF_C_.ink);
  var r = t.getRow(0);
  pdfCellPad_(r.getCell(0), size ? 1 : 2, 0);
  pdfCellPad_(r.getCell(1), size ? 1 : 2, 0);
  pdfCellAlign_(r.getCell(1), 'RIGHT');
  return t;
}

/**
 * Ô số tóm tắt: tối đa 4 ô một hàng; mỗi ô nhãn nhỏ xám + số đậm. items = [{label, value}].
 * o.compact (báo cáo năm, d1.40 — cho vừa một tờ): 5–6 ô một hàng, đệm nhỏ, số nhỏ hơn.
 */
function pdfTiles_(pd, items, o) {
  if (!items.length) return null;
  o = o || {};
  var per = o.compact && items.length > 4 ? Math.min(items.length, 6) : 4; // cố định 4 cột: ít ô thì ô vẫn cỡ vừa, phần còn lại trống (không nền)
  var rows = [];
  for (var i = 0; i < items.length; i += per) {
    var row = [];
    for (var j = 0; j < per; j++) row.push('');
    rows.push(row);
  }
  var t = pd.body.appendTable(rows);
  t.setBorderWidth(3).setBorderColor(PDF_C_.white);
  var w = Math.floor(pd.width / per);
  for (var k = 0; k < per; k++) t.setColumnWidth(k, w);
  items.forEach(function (it, n) {
    var c = t.getCell(Math.floor(n / per), n % per);
    c.setBackgroundColor(PDF_C_.tile);
    pdfCellPad_(c, o.compact ? 3 : 5, o.compact ? 5 : 7);
    var p0 = c.getChild(0).asParagraph();
    p0.setText(it.label);
    pdfText_(p0, o.compact ? 7 : 8, PDF_C_.muted, false);
    var p1 = c.appendParagraph(it.value);
    var vs = o.compact ? (per > 4 || it.value.length > 14 ? 10 : 12) : (it.value.length > 18 ? 10 : 13);
    pdfPara_(p1, { before: o.compact ? 1 : 2, text: true, size: vs, color: PDF_C_.navy, bold: true });
    if (it.note) pdfPara_(c.appendParagraph(it.note), { text: true, size: 7, color: PDF_C_.muted, bold: false });
  });
  return t;
}

/**
 * Dòng tóm tắt gọn (thay ô tóm tắt ở phiếu một máy, để phiếu vừa một trang): "Nhãn: giá trị   Nhãn: giá trị …",
 * giá trị đậm màu navy (hoặc màu riêng). items = [{label, value, color?}]
 */
function pdfSumLine_(pd, items) {
  var sep = '     ', txt = '', marks = [];
  items.forEach(function (it, i) {
    if (i) txt += sep;
    txt += it.label + ': ';
    marks.push([txt.length, txt.length + String(it.value).length - 1, it.color || PDF_C_.navy]);
    txt += String(it.value);
  });
  var p = pdfPara_(pd.body.appendParagraph(txt), { before: 0, after: 3, text: true, size: 8, color: PDF_C_.muted, bold: false });
  pdfTry_('sumline', function () {
    var t = p.editAsText();
    marks.forEach(function (m) { if (m[1] >= m[0]) { t.setBold(m[0], m[1], true); t.setForegroundColor(m[0], m[1], m[2]); } });
  });
  return p;
}

/**
 * Biểu đồ thanh ngang bằng ký tự khối (chữ của tài liệu, in nét): [nhãn | thanh | số]. Một chuỗi → một màu, không chú giải;
 * số ghi bằng màu chữ thường. items = [{label, value (null = không vẽ), text (chữ ở cột số), light (thanh nhạt: thiếu một phần)}]
 */
function pdfBars_(pd, title, items, color, lightColor) {
  if (!items.length) return;
  pdfHeading_(pd, title, 10);
  var max = 0;
  items.forEach(function (it) { if (it.value !== null && it.value > max) max = it.value; });
  var wl = Math.round(pd.width * 0.3), wv = Math.round(pd.width * 0.2), wb = pd.width - wl - wv;
  var maxChars = Math.max(10, Math.min(60, Math.floor((wb - 8) / PDF_BAR_PT_)));
  var cells = items.map(function (it) {
    var n = it.value === null || !(max > 0) ? 0 : Math.max(it.value > 0 ? 1 : 0, Math.round(it.value / max * maxChars));
    return [it.label, n ? new Array(n + 1).join('\u2588') : '', it.text];
  });
  var t = pdfPlain_(pd.body.appendTable(cells));
  t.setColumnWidth(0, wl).setColumnWidth(1, wb).setColumnWidth(2, wv);
  pdfText_(t, 8, PDF_C_.ink);
  items.forEach(function (it, i) {
    var r = t.getRow(i);
    for (var c = 0; c < 3; c++) pdfCellPad_(r.getCell(c), 1, 2);
    var bar = r.getCell(1);
    if (bar.getText()) pdfText_(bar, PDF_BAR_PT_, it.light ? lightColor || color : color);
    if (it.value === null) pdfText_(r.getCell(2), 8, PDF_C_.muted, false, true);
  });
}

/**
 * Độ rộng cột (pt) theo nội dung: ước lượng số ký tự (dòng dài nhất trong ô, lấy mức 90 % các dòng để một ô quá dài không chiếm hết),
 * cột số/ngày hẹp, cột chữ có trần; thiếu chỗ thì co theo tỷ lệ nhưng không nhỏ hơn 26 pt; thừa chỗ thì giãn cho kín khổ.
 */
function pdfColWidths_(head, rows, types, avail, fixed0) {
  var n = head.length;
  var longest = function (s) { return String(s || '').split('\n').reduce(function (m, x) { return Math.max(m, x.length); }, 0); };
  var ideal = [];
  for (var c = 0; c < n; c++) {
    if (fixed0 && c === 0) { ideal.push(fixed0); continue; }
    var lens = rows.map(function (r) { return longest(r[c]); }).sort(function (a, b) { return a - b; });
    var p90 = lens.length ? lens[Math.min(lens.length - 1, Math.floor(lens.length * 0.9))] : 0;
    var hl = longest(head[c]);
    var ty = types[c] || 'text';
    var cap = ty === 'num' || ty === 'money' || ty === 'date' ? 16 : (ty === 'time' ? 16 : (ty === 'code' ? 18 : 42));
    var chars = Math.min(cap, Math.max(p90, Math.min(hl, cap), ty === 'num' ? 4 : (ty === 'code' ? 7 : 6)));
    ideal.push(chars * 5 + 12); // ~5 pt mỗi ký tự ở cỡ 7–8, đệm ô 2 × 5 pt + 2
  }
  var free = avail - (fixed0 || 0);
  var flex = ideal.slice(fixed0 ? 1 : 0);
  var sum = flex.reduce(function (a, b) { return a + b; }, 0);
  var out = flex.map(function (w) { return w * free / sum; });
  if (sum > free) {
    // Co: cột nhỏ hơn 26 pt nâng lên 26, phần thiếu trừ đều vào các cột còn lại theo tỷ lệ
    for (var k = 0; k < 4; k++) {
      var under = 0, rest = 0;
      out.forEach(function (w) { if (w < 26) under += 26 - w; else rest += w; });
      if (!under) break;
      if (!(rest > 0)) break;
      out = out.map(function (w) { return w < 26 ? 26 : w - under * w / rest; });
    }
  }
  out = out.map(function (w) { return Math.floor(w); });
  return fixed0 ? [fixed0].concat(out) : out;
}

/**
 * Bảng dữ liệu có định dạng: tiêu đề nền xám nhạt chữ đậm, viền mảnh, cột # (khi `numbered`), số/tiền căn phải, ngày căn giữa,
 * hàng xen kẽ (≤ 300 dòng). types[i]: num | money | date | time | code | text. cellColor(r, c) → màu chữ riêng của ô (vd Đạt/Không đạt).
 * opts.pad: đệm ô nhỏ (2/4 pt thay mặc định 5 pt) — báo cáo năm gọn một tờ (d1.40).
 */
function pdfTable_(pd, head, rows, types, opts) {
  opts = opts || {};
  var numbered = !!opts.numbered;
  var h = numbered ? ['#'].concat(head) : head.slice();
  var ty = numbered ? ['num'].concat(types) : types.slice();
  var data = rows.map(function (r, i) { return numbered ? [String(i + 1)].concat(r) : r; });
  if (!data.length) data = [h.map(function (x, i) { return i === (numbered ? 1 : 0) ? (opts.empty || lab_('field.no_records')) : ''; })];
  var t = pd.body.appendTable([h].concat(data));
  t.setBorderWidth(1).setBorderColor(PDF_C_.line);
  var widths = pdfColWidths_(h, data, ty, pd.width, numbered ? 24 : 0);
  widths.forEach(function (w, i) { t.setColumnWidth(i, w); });
  var fs = opts.fontSize || (h.length > 9 ? 7 : 8);
  pdfText_(t, fs, PDF_C_.ink);
  var hr = t.getRow(0);
  pdfText_(hr, fs, PDF_C_.navy, true);
  for (var c = 0; c < h.length; c++) {
    var hc = hr.getCell(c);
    hc.setBackgroundColor(PDF_C_.head);
    hc.setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
    if (opts.pad) pdfCellPad_(hc, 2, 4);
    if (ty[c] === 'num' || ty[c] === 'money') pdfCellAlign_(hc, 'RIGHT');
    else if (ty[c] === 'date') pdfCellAlign_(hc, 'CENTER');
  }
  if (!rows.length) { pdfText_(t.getRow(1), fs, PDF_C_.muted, false, true); return t; }
  var zebra = data.length <= 300;
  var alignCols = [];
  ty.forEach(function (x, i) { if (x === 'num' || x === 'money') alignCols.push([i, 'RIGHT']); else if (x === 'date') alignCols.push([i, 'CENTER']); });
  for (var r = 1; r <= data.length; r++) {
    if (!pdfTimeLeft_(pd)) break;
    var row = t.getRow(r);
    if (numbered) pdfText_(row.getCell(0), fs, PDF_C_.muted);
    if (opts.pad) for (var pz = 0; pz < h.length; pz++) pdfCellPad_(row.getCell(pz), 2, 4);
    if (zebra && r % 2 === 0) for (var z = 0; z < h.length; z++) row.getCell(z).setBackgroundColor(PDF_C_.zebra);
    for (var a = 0; a < alignCols.length; a++) {
      var cell = row.getCell(alignCols[a][0]);
      if (cell.getNumChildren()) cell.getChild(0).asParagraph().setAlignment(DocumentApp.HorizontalAlignment[alignCols[a][1]]);
    }
    if (opts.cellColor) {
      for (var cc = numbered ? 1 : 0; cc < h.length; cc++) {
        var col = opts.cellColor(r - 1, numbered ? cc - 1 : cc);
        if (col) pdfText_(row.getCell(cc), fs, col, true);
      }
    }
  }
  return t;
}

/** Bảng nhãn – giá trị (hồ sơ, phiếu): cột nhãn nền nhạt */
function pdfKv_(pd, kv) {
  var data = kv.length ? kv : [[lab_('field.no_records'), '']];
  var t = pd.body.appendTable(data);
  t.setBorderWidth(1).setBorderColor(PDF_C_.line);
  var wl = Math.round(pd.width * 0.32);
  t.setColumnWidth(0, wl).setColumnWidth(1, pd.width - wl);
  pdfText_(t, 9, PDF_C_.ink);
  for (var i = 0; i < data.length; i++) {
    if (!pdfTimeLeft_(pd)) break;
    var c = t.getRow(i).getCell(0);
    c.setBackgroundColor(PDF_C_.tile);
    pdfText_(c, 8, PDF_C_.muted, true);
  }
  return t;
}

/** Khối ký: Người lập (có tên người tạo khi biết) · Trưởng bộ phận; dòng hướng dẫn ký, khoảng trống để ký */
function pdfSign_(pd, preparedName, compact) {
  var spacer = pd.body.appendParagraph('');
  pdfPara_(spacer, { before: compact ? 0 : 14 });
  if (compact) spacer.setAttributes(pdfAttrs_({ FONT_SIZE: 4 })); // đoạn trống: đặt cỡ chữ bằng thuộc tính đoạn
  var hint = lab_('rpt.sign_hint');
  var gap = compact ? '\n\n' : '\n\n\n';
  var t = pdfPlain_(pd.body.appendTable([
    [lab_('rpt.prepared_by'), lab_('rpt.approved_by')],
    [hint, hint],
    [gap, gap],
    [preparedName || '', '']
  ]));
  var half = Math.floor(pd.width / 2);
  t.setColumnWidth(0, half).setColumnWidth(1, pd.width - half);
  pdfText_(t, 9, PDF_C_.ink);
  pdfText_(t.getRow(0), 9, PDF_C_.navy, true);
  pdfText_(t.getRow(1), 7, PDF_C_.muted, false, true);
  pdfText_(t.getRow(3), 9, PDF_C_.ink, true);
  if (compact) pdfText_(t.getRow(2), 8);
  for (var r = 0; r < 4; r++) for (var c = 0; c < 2; c++) { pdfCellPad_(t.getRow(r).getCell(c), 1, 4); pdfCellAlign_(t.getRow(r).getCell(c), 'CENTER'); }
  return t;
}


/* ---------------- PDF bảng tháng của một máy ---------------- */

var PDF_CELL_C_ = {
  WARN: { bg: '#FFF4D6', fg: '#7A4D00' }, FAIL: { bg: '#FDECEA', fg: '#9B2C20' }, MISS: { bg: '#EEF1F4', fg: '#52606D' }, OKMARK: { fg: '#1E7B4A' },
  OFF: { bg: '#D9D9D9', fg: '#52606D' } // ngày nghỉ theo lịch (mẫu có "Nghỉ theo lịch") — ô xám như biểu giấy
};

/** Chữ ngắn trong ô bảng tháng */
function gridCellText_(r) {
  if (!r || r.result === 'EMPTY') return '';
  if (r.sym) return r.sym;
  if (r.input_type === 'NUMBER') return fmtNumVi_(r.value);
  if (r.input_type === 'THREE_PHASE') return Array.isArray(r.values) ? fmtNumVi_(Math.max.apply(null, r.values.filter(function (x) { return x !== null; }))) : '';
  if (r.result === 'OK') return '✓';
  if (r.result === 'WARN') return '!';
  return '✕';
}

/**
 * Lưới một mẫu (một ca nếu kiểm theo ca): hạng mục × kỳ trong tháng. Trả {head, rows, colors, counts, people}.
 * colors[r][c] = {bg, fg}; counts = {due, done, fail, warn}.
 */
function monthGrid_(md, tpl, shift, people, me) {
  var periods = monthPeriods_(tpl.frequency, md.ym, shift);
  var asg = md.assignments.filter(function (a) { return a.template_id === tpl.template_id; })[0] || null;
  var runs = md.runs.filter(function (r) { return r.template_id === tpl.template_id && (tpl.frequency !== 'SHIFT' || String(r.shift) === String(shift)); });
  var runBy = {};
  runs.forEach(function (r) { runBy[r.period_key] = r; });
  var missedBy = {};
  md.missed.forEach(function (m) { if (m.template_id === tpl.template_id) missedBy[m.period_key] = m; });
  var items = templateItems_(tpl.template_id, tpl.revision);
  // Hạng mục máy này không có (bỏ ở Tiêu chuẩn riêng) và tháng này không có giá trị: không in dòng
  var keys = items.map(function (it) { return effItem_(it, asg ? asg.overrides_json : null); })
    .filter(function (e) { return !offSkip_(e, runs); })
    .map(function (e) { return { key: e.item_key, vi: e.name_vi, zh: e.name_zh, std: stdText_(e, 'vi'), pm: isPmItem_(e), cycle: e.cycle || '' }; });
  // Hạng mục chỉ có ở phiên bản cũ (đã bỏ khỏi mẫu) nhưng có kết quả trong tháng: vẫn hiện để không mất số liệu
  runs.forEach(function (r) {
    (r.results_json || []).forEach(function (x) {
      if (x.result === 'EMPTY' && items.some(function (it) { return it.item_key === x.item_key; })) return; // hạng mục đang bỏ ở máy này
      if (!keys.some(function (k) { return k.key === x.item_key; })) keys.push({ key: x.item_key, vi: x.name_vi, zh: x.name_zh, std: x.std_vi || '', pm: !!x.pm, cycle: x.cycle || '' });
    });
  });
  // Bảo dưỡng định kỳ (d1.25): phần B sau phần kiểm tra hằng ngày, như biểu giấy — ô trắng ngày có lịch, ô xám ngày không có lịch
  var plan = pmPlan_(tpl);
  var pmKeys = keys.filter(function (k) { return k.pm; });
  keys = keys.filter(function (k) { return !k.pm; });
  pmKeys = pmKeys.filter(function (k) {
    var inMonth = (plan[k.key] || []).some(function (d) { return d.slice(0, 7) === md.ym; });
    return inMonth || runs.some(function (r) { return (r.results_json || []).some(function (x) { return x.item_key === k.key && x.result !== 'EMPTY'; }); });
  });
  var nowMs = nowEffMs_(); // THỬ: dời theo TEST_TODAY như Bảng tháng trên app
  var counts = { due: 0, done: 0, fail: 0, warn: 0 };
  var state = periods.map(function (per) {
    var sp = periodSpan_(tpl.frequency, per, shift);
    var run = runBy[per.key] || null;
    var started = sp.start <= nowMs, ended = sp.end <= nowMs;
    var inScope = !asg || !asg.start_date || per.last >= asg.start_date;
    // Ngày nghỉ theo lịch (d1.11): không phải kiểm, không bỏ sót, ô xám
    var off = !!tplOffDay_(tpl, per.date, md.frz ? md.frz.cal : null); // tháng đã chốt: lịch nghỉ lúc chốt (d1.33)
    // Bỏ sót chỉ khi gán mẫu, mẫu và máy đều còn dùng (như Chờ xử lý và Bảng tháng trên app)
    var due = ended && inScope && !off && !!asg && !!asg.active && !!tpl.active && !!md.machine.active;
    if (run) { counts.due++; counts.done++; counts.fail += run.fail_count || 0; counts.warn += run.warn_count || 0; } else if (due) counts.due++;
    return { run: run, miss: !run && due, excused: !!missedBy[per.key], future: !started, off: off };
  });
  // Kiểm theo ngày/ca: dưới số ngày ghi thứ viết tắt (T2…CN), Chủ nhật chữ đỏ (người dùng yêu cầu 07/12/2026)
  var byDay = tpl.frequency === 'DAY' || tpl.frequency === 'SHIFT';
  var sun = [];
  var head = ['#', lab_('rpt.col_item'), lab_('rpt.col_std')].concat(periods.map(function (p, j) {
    if (!byDay) return p.label;
    var wd = new Date(p.date + 'T00:00:00Z').getUTCDay() || 7;
    if (wd === 7) sun.push(j + 3);
    return p.label + '\n' + ((LABELS['wd_short.' + wd] || [''])[0]);
  }));
  var rows = [], colors = [], meta = [];
  keys.forEach(function (k, i) {
    // Ít cột kỳ (tuần/tháng): cột hạng mục rộng → Việt · Trung một dòng cho hàng thấp; theo ngày/ca: hai dòng
    var row = [String(i + 1), (k.vi || '') + (k.zh ? (periods.length > 12 ? '\n' : ' · ') + k.zh : ''), k.std || ''];
    var col = [null, null, null];
    state.forEach(function (st) {
      if (st.run) {
        var x = (st.run.results_json || []).filter(function (y) { return y.item_key === k.key; })[0];
        row.push(gridCellText_(x));
        col.push(x && (x.result === 'WARN' || x.result === 'FAIL') ? PDF_CELL_C_[x.result] : (x && x.result === 'OK' && gridCellText_(x) === '✓' ? PDF_CELL_C_.OKMARK : null));
      } else if (st.miss) { row.push('–'); col.push(PDF_CELL_C_.MISS); } else { row.push(''); col.push(st.off ? PDF_CELL_C_.OFF : null); }
    });
    rows.push(row); colors.push(col); meta.push({ t: 'A', key: k.key });
  });
  // Người kiểm (số thứ tự, chú thích dưới bảng) và trưởng bộ phận xác nhận ngày
  var who = ['', lab_('rpt.row_checker'), ''], conf = ['', lab_('rpt.row_confirm'), ''];
  var wc = [null, null, null], cc = [null, null, null];
  state.forEach(function (st, j) {
    if (st.run) {
      if (!people.map[st.run.checked_by]) { people.list.push(st.run.checked_by); people.map[st.run.checked_by] = people.list.length; }
      // Tên ngắn (chữ cuối của tên, ≤ 6 ký tự) như bản xem trước trong app; không có tên thì số thứ tự
      who.push(people.short ? people.short(st.run.checked_by) || String(people.map[st.run.checked_by]) : String(people.map[st.run.checked_by])); wc.push(null);
    } else { who.push(st.miss ? '–' : ''); wc.push(st.miss ? PDF_CELL_C_.MISS : (st.off ? PDF_CELL_C_.OFF : null)); }
    var per = periods[j];
    var ok = (tpl.frequency === 'DAY' || tpl.frequency === 'SHIFT') && dayLocked_(per.date, md.machine.area_id, md.confirms);
    // Ngày nghỉ: ô xám kéo hết xuống hàng Trưởng BP xác nhận (người dùng báo 07/12/2026)
    conf.push(ok ? '✓' : ''); cc.push(ok ? PDF_CELL_C_.OKMARK : (state[j].off && !state[j].run ? PDF_CELL_C_.OFF : null));
  });
  rows.push(who); colors.push(wc); meta.push({ t: 'who' });
  var extra = [rows.length - 1];
  var pmStat = { plan: 0, done: 0, open: 0 };
  // Việc bảo dưỡng làm ở M&E (d1.41, người dùng 19/12/2026: "biểu đầy đủ từ checksheet và lần bảo dưỡng"): thêm vào phần B như biểu giấy
  var meRows = byDay && Array.isArray(me) ? me : [];
  if ((pmKeys.length || meRows.length) && byDay) {
    var todayIso = todayVN_();
    pmKeys.forEach(function (k, i) {
      var dates = plan[k.key] || [];
      var planSet = {};
      dates.forEach(function (d) { planSet[d] = true; });
      var row = ['B' + (i + 1), (k.vi || '') + (k.zh ? (periods.length > 12 ? '\n' : ' · ') + k.zh : ''),
        (k.cycle ? lab_('cycle.' + k.cycle).split(' · ')[0] + (k.std ? ' · ' : '') : '') + (k.std || '')];
      var col = [null, null, null];
      state.forEach(function (st, j) {
        var x = st.run ? (st.run.results_json || []).filter(function (y) { return y.item_key === k.key; })[0] : null;
        if (x && x.result !== 'EMPTY') {
          row.push(gridCellText_(x));
          col.push(x.result === 'WARN' || x.result === 'FAIL' ? PDF_CELL_C_[x.result] : (gridCellText_(x) === '✓' ? PDF_CELL_C_.OKMARK : null));
        } else { row.push(''); col.push(planSet[periods[j].date] ? null : PDF_CELL_C_.OFF); }
      });
      rows.push(row); colors.push(col); meta.push({ t: 'B', key: k.key });
      // Thống kê đợt kế hoạch trong tháng (mục lục hồ sơ tháng): đã làm (đúng ngày/muộn trong tháng) · chưa làm tới hôm nay
      var doneDates = [];
      runs.forEach(function (r) { (r.results_json || []).forEach(function (x) { if (x.item_key === k.key && x.result !== 'EMPTY') doneDates.push({ d: String(r.work_date) }); }); });
      doneDates.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
      pmOccur_(dates, doneDates, todayIso).forEach(function (o) {
        if (o.plan.slice(0, 7) !== md.ym) return;
        pmStat.plan++;
        if (o.status === 'DONE' || o.status === 'LATE') pmStat.done++;
        else if (o.status === 'MISSED' || o.status === 'OVERDUE') pmStat.open++;
      });
    });
    // Việc M&E: mỗi kế hoạch một hàng nối số thứ tự phần B; ô trắng ngày KH, ✓ ngày làm, – đợt quá hạn/bỏ lỡ, ⊘ đợt hủy
    var meBy = {}; // ngày → [tên người làm M&E]
    var meOn = {}; // ngày có đợt M&E (ô Người bảo dưỡng không xám)
    meRows.forEach(function (pl, i) {
      var cells = meGridCells_(pl, md.ym);
      Object.keys(cells.plan).forEach(function (d) { meOn[d] = true; });
      Object.keys(cells.by).forEach(function (d) { (meBy[d] = meBy[d] || []).push.apply(meBy[d], cells.by[d]); meOn[d] = true; });
      var std = [pl.cycle ? lab_('cycle.' + pl.cycle).split(' · ')[0] : '', 'M&E' + (pl.plan_code ? ' ' + pl.plan_code : '')].filter(Boolean).join(' · ');
      var row = ['B' + (pmKeys.length + i + 1), (pl.title_vi || pl.title_zh || '') + (pl.title_zh && pl.title_vi ? (periods.length > 12 ? '\n' : ' · ') + pl.title_zh : ''), std];
      var col = [null, null, null];
      periods.forEach(function (per) {
        var m = cells.mark[per.date];
        if (m) { row.push(m.txt); col.push(m.col); } else { row.push(''); col.push(cells.plan[per.date] ? null : PDF_CELL_C_.OFF); }
      });
      rows.push(row); colors.push(col); meta.push({ t: 'M', key: 'me:' + pl.plan_id });
      pmStat.plan += cells.stat.plan; pmStat.done += cells.stat.done; pmStat.open += cells.stat.open;
    });
    // Người bảo dưỡng: tên ngắn người ghi việc bảo dưỡng trong ngày (cả người làm bên M&E)
    var pw = ['', lab_('rpt.row_maint'), ''], pc = [null, null, null];
    state.forEach(function (st, j) {
      var ids = [];
      if (st.run) (st.run.results_json || []).forEach(function (x) {
        if (!x.pm || x.result === 'EMPTY') return;
        var id = x.by || st.run.checked_by;
        if (ids.indexOf(id) < 0) ids.push(id);
      });
      ids.forEach(function (id) { if (!people.map[id]) { people.list.push(id); people.map[id] = people.list.length; } });
      var names = ids.map(function (id) { return people.short ? people.short(id) || String(people.map[id]) : String(people.map[id]); });
      (meBy[periods[j].date] || []).forEach(function (full) {
        var sh = meShortName_(full);
        people.ext = people.ext || {};
        if (sh && !people.ext[sh]) people.ext[sh] = full;
        if (sh && names.indexOf(sh) < 0) names.push(sh);
      });
      pw.push(names.join(' '));
      var planned = pmKeys.some(function (k) { return (plan[k.key] || []).indexOf(periods[j].date) >= 0; }) || !!meOn[periods[j].date];
      pc.push(names.length || planned ? null : PDF_CELL_C_.OFF);
    });
    rows.push(pw); colors.push(pc); meta.push({ t: 'maint' }); extra.push(rows.length - 1);
  }
  rows.push(conf); colors.push(cc); meta.push({ t: 'conf' }); extra.push(rows.length - 1);
  // Kỳ bỏ sót (chưa có lý do / đã có lý do) cho mục lục hồ sơ tháng; ký hiệu dùng trong mẫu cho dòng chú giải
  var missed = [], excused = [];
  state.forEach(function (st, j) { if (st.miss) (st.excused ? excused : missed).push(periods[j].label); });
  var syms = [];
  items.forEach(function (it) {
    (Array.isArray(it.choices_json) ? it.choices_json : []).forEach(function (c) {
      if (c && c.sym && !syms.some(function (x) { return x.sym === c.sym; })) syms.push({ sym: String(c.sym), vi: c.vi || '', zh: c.zh || '' });
    });
  });
  return { head: head, rows: rows, colors: colors, meta: meta, counts: counts, nCols: head.length, fixed: 3, sun: sun, missed: missed, excused: excused, syms: syms, extra: extra, pm: pmStat,
    me: meRows.length, periods: periods.map(function (p) { return p.label; }) };
}

/** Tên ngắn người làm bên M&E (chữ cuối, ≤ 6 ký tự) như người kiểm */
function meShortName_(full) {
  var w = String(full || '').trim().split(/\s+/);
  return w.length && w[0] ? w[w.length - 1].slice(0, 6) : '';
}

/**
 * Ô của một kế hoạch M&E trong tháng: plan {ngày: true} (ô trắng), mark {ngày: {txt, col}}, by {ngày: [người làm]},
 * stat {plan, done, open} — đợt theo lịch trong tháng (không tính phiếu ngoài lịch, đợt hủy).
 */
function meGridCells_(pl, ym) {
  var out = { plan: {}, mark: {}, by: {}, stat: { plan: 0, done: 0, open: 0 } };
  (pl.occ || []).forEach(function (o) {
    var inM = String(o.date || '').slice(0, 7) === ym;
    if (inM && !o.extra) out.plan[o.date] = true;
    if (o.status === 'DONE' || o.status === 'LATE') {
      var d = o.done || o.date;
      if (String(d).slice(0, 7) === ym) {
        out.mark[d] = { txt: '✓', col: PDF_CELL_C_.OKMARK };
        if (o.by) (out.by[d] = out.by[d] || []).push(o.by);
      }
      if (inM && !o.extra) { out.stat.plan++; out.stat.done++; }
    } else if (o.status === 'MISSED' || o.status === 'OVERDUE') {
      if (inM) { if (!out.mark[o.date]) out.mark[o.date] = { txt: '–', col: PDF_CELL_C_.MISS }; if (!o.extra) { out.stat.plan++; out.stat.open++; } }
    } else if (o.status === 'CANCELLED') {
      if (inM && !out.mark[o.date]) out.mark[o.date] = { txt: '⊘', col: { fg: PDF_C_.muted } };
    } else if (inM && !o.extra) out.stat.plan++;
  });
  return out;
}

/**
 * Biểu theo hệ (d1.41, người dùng 19/12/2026: "mỗi hệ thống 1 biểu — như máy nén khí thì chỉ cần 1 biểu"): các máy cùng một biểu gộp vào
 * một bảng. Mỗi hạng mục một nhóm hàng, mỗi máy một hàng (cột Máy = tên ngắn, chú thích dưới bảng); tên hạng mục, tiêu chuẩn chỉ ghi ở
 * hàng đầu nhóm (máy có tiêu chuẩn riêng khác thì ghi ở hàng của máy đó). Phần B: việc bảo dưỡng theo lịch của biểu (mỗi máy một hàng),
 * rồi việc M&E của từng máy. Hàng Người kiểm / Người bảo dưỡng gộp tên các máy trong ngày; Trưởng BP xác nhận ✓ khi mọi máy đã xác nhận.
 * parts = [{md, tpl (bản mẫu của máy đó — tháng chốt có thể là phiên bản cũ), me, label}]. Trả lưới như monthGrid_ với fixed = 4.
 */
function systemGrid_(parts, shift, people) {
  var gs = parts.map(function (p) { return monthGrid_(p.md, p.tpl, shift, people, p.me); });
  var g0 = gs[0];
  var nPer = g0.nCols - 3;
  var head = [g0.head[0], g0.head[1], lab_('rpt.col_unit'), g0.head[2]].concat(g0.head.slice(3));
  var rows = [], colors = [], extra = [];
  var cellsOf = function (g, ri) { return g.rows[ri].slice(3); };
  var colsOf = function (g, ri) { return g.colors[ri].slice(3); };
  var idxOf = function (g, t, key) {
    for (var i = 0; i < g.meta.length; i++) if (g.meta[i].t === t && (key === undefined || g.meta[i].key === key)) return i;
    return -1;
  };
  var keysOf = function (t) {
    var out = [];
    gs.forEach(function (g) { g.meta.forEach(function (m) { if (m.t === t && out.indexOf(m.key) < 0) out.push(m.key); }); });
    return out;
  };
  var push = function (row, col) { rows.push(row); colors.push(col); };
  var group = function (t, keys, prefix) {
    keys.forEach(function (key, n) {
      var first = null;
      gs.forEach(function (g, i) {
        var ri = idxOf(g, t, key);
        if (ri < 0) return;
        var src = g.rows[ri];
        var std = String(src[2] || '');
        var row = [first ? '' : prefix + (n + 1), first ? '' : src[1], parts[i].label, first && std === first ? '' : std].concat(cellsOf(g, ri));
        if (!first) first = std || ' ';
        push(row, [null, null, null, null].concat(colsOf(g, ri)));
      });
    });
  };
  // Gộp hàng tên người (Người kiểm, Người bảo dưỡng): tên khác nhau trong ngày ghi cạnh nhau; chỉ có "–" (bỏ sót) thì giữ "–"
  var mergeNames = function (t, label) {
    var ris = gs.map(function (g) { return idxOf(g, t); });
    if (ris.every(function (ri) { return ri < 0; })) return;
    var row = ['', label, '', ''], col = [null, null, null, null];
    for (var j = 0; j < nPer; j++) {
      var names = [], dash = false, off = true;
      gs.forEach(function (g, i) {
        var ri = ris[i];
        if (ri < 0) return;
        var v = String(g.rows[ri][3 + j] || ''), c = g.colors[ri][3 + j];
        if (c !== PDF_CELL_C_.OFF) off = false;
        if (v === '–') { dash = true; return; }
        v.split(' ').forEach(function (x) { if (x && names.indexOf(x) < 0) names.push(x); });
      });
      if (names.length) { row.push(names.join(' ')); col.push(null); } else if (dash) { row.push('–'); col.push(PDF_CELL_C_.MISS); } else { row.push(''); col.push(off ? PDF_CELL_C_.OFF : null); }
    }
    push(row, col); extra.push(rows.length - 1);
  };
  group('A', keysOf('A'), '');
  mergeNames('who', lab_('rpt.row_checker'));
  group('B', keysOf('B'), 'B');
  // Việc M&E: mỗi kế hoạch của mỗi máy một hàng, nối số thứ tự phần B
  var nB = keysOf('B').length, nM = 0;
  gs.forEach(function (g, i) {
    g.meta.forEach(function (m, ri) {
      if (m.t !== 'M') return;
      var src = g.rows[ri];
      push(['B' + (nB + (++nM)), src[1], parts[i].label, src[2]].concat(cellsOf(g, ri)), [null, null, null, null].concat(colsOf(g, ri)));
    });
  });
  mergeNames('maint', lab_('rpt.row_maint'));
  // Trưởng bộ phận xác nhận: ✓ khi mọi máy của hệ đã xác nhận ngày đó
  var crow = ['', lab_('rpt.row_confirm'), '', ''], ccol = [null, null, null, null];
  for (var j = 0; j < nPer; j++) {
    var all = gs.every(function (g) { return g.rows[idxOf(g, 'conf')][3 + j] === '✓'; });
    var off = gs.every(function (g) { return g.colors[idxOf(g, 'conf')][3 + j] === PDF_CELL_C_.OFF; });
    crow.push(all ? '✓' : ''); ccol.push(all ? PDF_CELL_C_.OKMARK : (off ? PDF_CELL_C_.OFF : null));
  }
  push(crow, ccol); extra.push(rows.length - 1);
  var counts = { due: 0, done: 0, fail: 0, warn: 0 }, pm = { plan: 0, done: 0, open: 0 };
  var miss = {}, exc = {}, syms = [];
  gs.forEach(function (g) {
    Object.keys(counts).forEach(function (k) { counts[k] += g.counts[k]; });
    Object.keys(pm).forEach(function (k) { pm[k] += g.pm[k]; });
    g.missed.forEach(function (l) { miss[l] = true; });
    g.excused.forEach(function (l) { exc[l] = true; });
    g.syms.forEach(function (x) { if (!syms.some(function (y) { return y.sym === x.sym; })) syms.push(x); });
  });
  return { head: head, rows: rows, colors: colors, counts: counts, nCols: head.length, fixed: 4, sun: (g0.sun || []).map(function (c) { return c + 1; }),
    missed: g0.periods.filter(function (l) { return miss[l]; }), excused: g0.periods.filter(function (l) { return exc[l]; }), syms: syms, extra: extra, pm: pm,
    me: gs.reduce(function (n, g) { return n + g.me; }, 0), periods: g0.periods };
}

/** Bảng lưới tháng trong PDF: cột hẹp đều cho các kỳ, ô màu theo kết quả */
/** Số dòng ước lượng của một ô chữ: ký tự Hán rộng 1 em, ký tự khác ~0,5 em (Arial), nới 2 % vì xuống dòng theo từ */
function pdfEstLines_(text, widthPt, size) {
  return String(text || '').split('\n').reduce(function (n, seg) {
    var w = 0;
    for (var i = 0; i < seg.length; i++) w += /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(seg[i]) ? size : size * 0.5;
    return n + Math.max(1, Math.ceil(w * 1.02 / Math.max(1, widthPt)));
  }, 0);
}

/**
 * Cỡ bảng tự giãn (d1.18, người dùng chọn 07/12/2026): khung giống nhau (cùng cột), biểu ít hạng mục / tên ngắn thì chữ to hơn,
 * hàng cao hơn cho kín trang; biểu dài giữ cỡ nhỏ để vừa một trang. Ước lượng chiều cao từng hàng theo độ dài chữ (pdfEstLines_),
 * chọn mức to nhất còn vừa phần dành cho các hàng hạng mục (budget), rồi chia phần thừa thành chiều cao tối thiểu đều nhau (minH).
 * fs = chữ hạng mục/tiêu chuẩn, mark = ký hiệu ô kiểm (✓ ✗ △ …), markLong = số đo ≥ 4 ký tự (cột ngày ~17 pt: số > 8 pt xuống dòng),
 * padV = đệm trên/dưới. Phiếu nhiều bảng (mẫu theo ca in cả 3 ca) hoặc không có budget: mức nhỏ nhất, không giãn.
 */
function pdfGridScale_(g, many, rest, budget) {
  var levels = many
    ? [{ fs: 9, mark: 11, markLong: 8, padV: 2 }, { fs: 8, mark: 10, markLong: 8, padV: 2 }, { fs: 8, mark: 9, markLong: 8, padV: 1 }, { fs: 7, mark: 8, markLong: 8, padV: 1 }]
    : [{ fs: 10, mark: 12, markLong: 12, padV: 3 }, { fs: 9, mark: 11, markLong: 11, padV: 2 }, { fs: 8, mark: 10, markLong: 10, padV: 1 }];
  var ex = g.extra || [g.rows.length - 2, g.rows.length - 1];
  var items = g.rows.filter(function (r, i) { return ex.indexOf(i) < 0; });
  budget = budget ? budget - Math.max(0, ex.length - 2) * 14 : budget; // hàng Người bảo dưỡng (d1.25) chiếm chỗ như hàng Người kiểm
  var smallest = levels[levels.length - 1];
  var w62 = Math.round(rest * 0.62);
  if (!budget || !items.length) return { fs: smallest.fs, mark: smallest.mark, markLong: smallest.markLong, padV: smallest.padV, minH: 0, wItem: w62, wStd: rest - w62 };
  for (var k = 0; k < levels.length; k++) {
    var L = levels[k];
    var lh = L.fs * 1.15, markH = L.mark * 1.15 * (many ? 1.15 : 1);
    // Chia độ rộng Hạng mục / Tiêu chuẩn sao cho tổng chiều cao ước lượng nhỏ nhất (ít xuống dòng nhất)
    var best = null;
    [0.5, 0.55, 0.6, 0.65, 0.7, 0.75].forEach(function (ratio) {
      var wI = Math.round(rest * ratio), wS = rest - wI;
      var hh = items.map(function (row) {
        var lines = Math.max(pdfEstLines_(row[1], wI - 4, L.fs), pdfEstLines_(row[(g.fixed || 3) - 1], wS - 4, L.fs));
        return Math.max(lines * lh, markH) + 2 * L.padV + 1;
      });
      var tot = hh.reduce(function (a, x) { return a + x; }, 0);
      if (!best || tot < best.tot - 0.01) best = { tot: tot, hs: hh, wItem: wI, wStd: wS };
    });
    var hs = best.hs;
    var b = budget - (L.fs - smallest.fs) * 6; // hàng tiêu đề + 2 hàng cuối cao thêm theo cỡ chữ
    var sum = hs.reduce(function (a, x) { return a + x; }, 0);
    if (sum > b && k < levels.length - 1) continue;
    // Chiều cao tối thiểu lớn nhất mà tổng vẫn ≤ b (hàng nhiều dòng vẫn cao hơn)
    var minH = 0;
    for (var m = 60; m > 0; m--) {
      if (hs.reduce(function (a, x) { return a + Math.max(x, m); }, 0) <= b) { minH = m; break; }
    }
    return { fs: L.fs, mark: L.mark, markLong: L.markLong, padV: L.padV, minH: Math.max(0, minH - 1), wItem: best.wItem, wStd: best.wStd };
  }
}

function pdfGrid_(pd, g, budget) {
  var t = pd.body.appendTable([g.head].concat(g.rows));
  t.setBorderWidth(1).setBorderColor(PDF_C_.grid);
  var F = g.fixed || 3; // số cột trước các cột kỳ: #, Hạng mục, (Máy — biểu theo hệ), Tiêu chuẩn
  var nPer = g.nCols - F, many = nPer > 20;
  // Cột Máy (biểu theo hệ): vừa tên ngắn dài nhất
  var wMac = 0;
  if (F === 4) {
    var ml = 0;
    g.rows.forEach(function (r) { ml = Math.max(ml, String(r[2] || '').length); });
    wMac = Math.max(24, Math.min(64, Math.round(ml * 4.2 + 8)));
  }
  // Cột kỳ: theo ngày thì chia đều phần còn lại; theo tuần/tháng (ít cột) thì cột kỳ ≤ 64 pt, phần thừa cho hạng mục/tiêu chuẩn (ít xuống dòng)
  var wNo = F === 4 ? 18 : 14, avail = pd.width - wNo - wMac;
  var wPer = many ? Math.max(14, Math.floor((avail - 218) / nPer)) : Math.min(64, Math.floor((avail - 240) / Math.max(1, nPer)));
  var rest = avail - wPer * nPer;
  // Cỡ chữ, đệm, chiều cao hàng, chia cột Hạng mục/Tiêu chuẩn theo nội dung (pdfGridScale_); ô kiểm chữ đậm, căn giữa cả dọc
  var sc = pdfGridScale_(g, many, rest, budget);
  t.setColumnWidth(0, wNo).setColumnWidth(1, sc.wItem);
  if (F === 4) t.setColumnWidth(2, wMac);
  t.setColumnWidth(F - 1, sc.wStd);
  for (var c = F; c < g.nCols; c++) t.setColumnWidth(c, wPer);
  var fs = sc.fs, fsMark = sc.mark, padV = sc.padV;
  pdfText_(t, fsMark, PDF_C_.ink, true);
  // d1.17: mỗi ô định dạng bằng một lệnh setAttributes (ô) + một lệnh (đoạn) thay vì ~10 lệnh lẻ — bản d1.16 hết 12 giây giữa chừng,
  // các hàng sau giữ cỡ chữ mặc định và đẩy phiếu sang trang 2. Google không nhận cách gộp thì quay về lệnh lẻ.
  var A = DocumentApp.Attribute, fast = true;
  var cellA = function (pv, ph, bg) {
    var o = {};
    o[A.PADDING_TOP] = pv; o[A.PADDING_BOTTOM] = pv; o[A.PADDING_LEFT] = ph; o[A.PADDING_RIGHT] = ph;
    o[A.VERTICAL_ALIGNMENT] = DocumentApp.VerticalAlignment.CENTER;
    if (bg) o[A.BACKGROUND_COLOR] = bg;
    return o;
  };
  var paraA = function (align, line, size, color, bold) {
    var o = {};
    if (align) o[A.HORIZONTAL_ALIGNMENT] = DocumentApp.HorizontalAlignment[align];
    if (line) { o[A.LINE_SPACING] = line; o[A.SPACING_BEFORE] = 0; o[A.SPACING_AFTER] = 0; }
    if (size) o[A.FONT_SIZE] = size;
    if (color) o[A.FOREGROUND_COLOR] = color;
    if (bold !== undefined && bold !== null) o[A.BOLD] = !!bold;
    return o;
  };
  // style một ô: ca = thuộc tính ô, pa = thuộc tính mọi đoạn trong ô; slow() = cách cũ khi cách gộp lỗi
  var style = function (cell, ca, pa, slow, one) {
    if (fast) {
      try {
        cell.setAttributes(ca);
        if (one) { cell.getChild(0).asParagraph().setAttributes(pa); return; } // ô kiểm chỉ một đoạn: bớt lệnh
        var n = cell.getNumChildren();
        for (var k = 0; k < n; k++) { var ch = cell.getChild(k); if (ch.getType() === DocumentApp.ElementType.PARAGRAPH) ch.asParagraph().setAttributes(pa); }
        return;
      } catch (e) { fast = false; console.warn('PDF_STEP grid.fast ' + (e && e.message ? e.message : e)); }
    }
    pdfTry_('grid.slow', slow);
  };
  var hr = t.getRow(0);
  var sunSet = {};
  (g.sun || []).forEach(function (c) { sunSet[c] = true; });
  for (var h = 0; h < g.nCols; h++) {
    (function (hc, h) {
      var col = sunSet[h] ? PDF_C_.bad : PDF_C_.navy;
      style(hc, cellA(2, 1, PDF_C_.head), paraA(h >= F ? 'CENTER' : null, 1, fs, col, true), function () {
        hc.setBackgroundColor(PDF_C_.head); pdfCellPad_(hc, 2, 1); pdfText_(hc, fs, col, true);
        if (h >= F) { pdfCellAlign_(hc, 'CENTER'); pdfCellLine_(hc, 1); }
      });
    })(hr.getCell(h), h);
  }
  for (var r = 0; r < g.rows.length; r++) {
    if (!pdfTimeLeft_(pd)) break;
    var row = t.getRow(r + 1);
    var extra = (g.extra || [g.rows.length - 2, g.rows.length - 1]).indexOf(r) >= 0;
    if (sc.minH && !extra) pdfTry_('grid.minh', function () { row.setMinimumHeight(sc.minH); });
    for (var c2 = 0; c2 < g.nCols; c2++) {
      (function (cell, c2, col, txt) {
        var bg = col && col.bg ? col.bg : (extra && c2 === 1 ? PDF_C_.tile : null);
        if (c2 >= F) {
          // Ô kiểm: chữ to đậm (đã đặt cho cả bảng); hai hàng cuối (Người kiểm, Trưởng BP) chữ thường cỡ hạng mục
          // Số đo dài (≥ 4 ký tự, vd 0,72) dùng cỡ markLong để không xuống dòng trong cột hẹp
          var size = extra ? fs : (txt.length >= 4 && sc.markLong < fsMark ? sc.markLong : null);
          var pa = paraA('CENTER', many ? null : 1, size, col ? col.fg : null, extra ? !!col : null);
          style(cell, cellA(padV, 0, bg), pa, function () {
            pdfCellPad_(cell, padV, 0); pdfCellAlign_(cell, 'CENTER'); cell.setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
            if (bg) cell.setBackgroundColor(bg);
            pdfText_(cell, size || fsMark, col ? col.fg : null, extra ? !!col : true);
          }, true);
        } else {
          var fg = c2 === 0 ? PDF_C_.muted : (extra && c2 === 1 ? PDF_C_.navy : PDF_C_.ink);
          var b = (extra && c2 === 1) || (F === 4 && c2 === 2); // cột Máy chữ đậm cho dễ dò hàng
          style(cell, cellA(padV, 2, bg), paraA(F === 4 && c2 === 2 ? 'CENTER' : null, 1, fs, fg, b), function () {
            pdfCellPad_(cell, padV, 2); if (bg) cell.setBackgroundColor(bg); pdfText_(cell, fs, fg, b); pdfCellLine_(cell, 1);
          });
        }
      })(row.getCell(c2), c2, g.colors[r][c2], String(g.rows[r][c2] || ''));
    }
  }
  return t;
}

/** Chú giải ký hiệu của các mẫu trong phiếu: "Ký hiệu: ✓ Đạt/正常 · ✗ Không đạt/异常 …" (rỗng khi mẫu không dùng ký hiệu) */
function symLegend_(grids) {
  var seen = {}, parts = [];
  grids.forEach(function (g) {
    (g.syms || []).forEach(function (x) { if (!seen[x.sym]) { seen[x.sym] = true; parts.push(x.sym + ' ' + x.vi + (x.zh ? '/' + x.zh : '')); } });
  });
  return parts.length ? lab_('rpt.symbols') + ': ' + parts.join(' · ') : '';
}

/**
 * Khung in chung một máy trong tháng (A4 ngang, như biểu giấy): hàng tiêu đề [logo | tên máy | mã biểu, số, lập lúc], dòng thiết bị ·
 * khu vực · tháng, mỗi mẫu/ca một bảng hạng mục × kỳ, chú giải (cả ký hiệu), bất thường + cách xử lý, lý do bỏ sót, khối ký.
 * Dùng cho report.pdf (một máy) và hồ sơ tháng (dossier, mỗi máy một trang). o = {code, shift, logo, prepared, right: [dòng thêm ô phải],
 * budgetAdj: pt bớt khỏi phần dành cho bảng}. Trả [{template_id, template_code, form_code, name_vi, name_zh, shift, counts, missed,
 * excused, open_fail}] cho mục lục.
 */
function machineSheet_(pd, md, tpls, o) {
  var mac = md.machine;
  var macName = (mac.name_vi || '') + (mac.name_zh ? ' · ' + mac.name_zh : '');
  // Tiêu đề phiếu = tên thiết bị (người dùng yêu cầu 07/12/2026), không còn chữ "Phiếu kiểm tra thiết bị"
  var titleVi = String(mac.name_vi || mac.name_zh || mac.machine_code || '').toUpperCase();
  var titleZh = mac.name_vi && mac.name_zh ? String(mac.name_zh) : '';
  var nowIso = isoVN_(now_());
  // Mã biểu mẫu ISO của các mẫu trong phiếu (Templates.form_code), in ở ô phải hàng tiêu đề
  var formCodes = tpls.map(function (t) { return trimStr_(t.form_code); }).filter(function (c, i, a) { return c && a.indexOf(c) === i; });
  var fmtL = function (l) { return l[0] + ': ' + l[1]; };
  // Logo to đặt cạnh tiêu đề (cùng hàng), không đặt ở đầu trang: logo to hơn mà phiếu không cao thêm (người dùng yêu cầu 07/12/2026)
  pdfTitleLogo_(pd, o.logo, titleVi, titleZh, (formCodes.length ? [[lab_('rpt.form_code'), formCodes.join(', ')]] : []).concat([
    [lab_('rpt.number'), o.code],
    [lab_('rpt.generated_at'), fmtDateVN_(nowIso) + ' ' + nowIso.slice(11, 16)]
  ]).map(fmtL).concat(o.right || []));
  var areaName = md.area ? (md.area.area_code ? md.area.area_code + ' · ' : '') + (md.area.name_vi || '') + (md.area.name_zh ? ' · ' + md.area.name_zh : '') : '';
  pdfSumLine_(pd, [
    { label: lab_('rpt.machine'), value: mac.machine_code + ' · ' + macName },
    { label: lab_('rpt.area'), value: areaName || '—' },
    { label: lab_('rpt.month'), value: md.ym.slice(5, 7) + '/' + md.ym.slice(0, 4) }
  ]);
  var dir = o.dir || userDirectory_();
  var nm = function (id) { var u = dir[id]; return u ? u.employee_code + ' ' + u.display_name : ''; };
  var shortNm = function (id) { var u = dir[id]; var w = u ? String(u.display_name || '').trim().split(/\s+/) : []; return w.length ? w[w.length - 1].slice(0, 6) : ''; };
  var people = { list: [], map: {}, short: shortNm };
  var shiftsAll = shiftsCfg_();
  // Đếm số bảng: một bảng thì không in dòng tên mẫu (người dùng bỏ dòng "MS-…" 07/12/2026); nhiều bảng thì dòng ngắn tên mẫu · ca
  var shiftsOf = function (tpl) {
    var shifts = tpl.frequency === 'SHIFT' ? tplShifts_(tpl) : [''];
    if (tpl.frequency === 'SHIFT') md.runs.forEach(function (r) { if (r.template_id === tpl.template_id && r.shift && shifts.indexOf(String(r.shift)) < 0) shifts.push(String(r.shift)); });
    if (tpl.frequency === 'SHIFT' && o.shift && shifts.indexOf(String(o.shift)) >= 0) shifts = [String(o.shift)];
    return shifts;
  };
  var nGrids = tpls.reduce(function (n, tpl) { return n + shiftsOf(tpl).length; }, 0);
  var grids = [], stats = [];
  // Việc bảo dưỡng M&E (d1.41) vào phần B của biểu chính của máy (o.me = {tid, plans}); biểu chính không theo ngày → bảng riêng cuối phiếu
  var meTid = o.me && o.me.plans && o.me.plans.length ? o.me.tid : '';
  var meLeft = meTid && tpls.some(function (t) { return t.template_id === meTid; }) ? o.me.plans : null;
  tpls.forEach(function (tpl) {
    // Ca có lượt kiểm trong tháng mà mẫu/giờ ca đã bỏ: vẫn in (như Bảng tháng trên app)
    shiftsOf(tpl).forEach(function (sh) {
      var mine = meLeft && tpl.template_id === meTid && (tpl.frequency === 'DAY' || tpl.frequency === 'SHIFT') ? meLeft : null;
      if (mine) meLeft = null;
      var g = monthGrid_(md, tpl, sh, people, mine);
      grids.push(g);
      var shTxt = '';
      if (sh) {
        var sc = shiftsAll.filter(function (x) { return String(x.no) === sh; })[0];
        shTxt = ' · ' + lab_('rpt.shift', { N: sh }) + (sc ? ' (' + sc.start + ' – ' + sc.end + ')' : '');
      }
      if (nGrids > 1) pdfHeading_(pd, (tpl.name_vi || tpl.name_zh) + shTxt, 6, 9);
      var rate = g.counts.due ? Math.round(g.counts.done / g.counts.due * 1000) / 10 : 0;
      // Tóm tắt một dòng (trước đây 4 ô to chiếm nhiều chỗ)
      pdfSumLine_(pd, [
        { label: lab_('rpt.tile_runs'), value: g.counts.done + '/' + g.counts.due },
        { label: lab_('rpt.tile_rate'), value: String(rate).replace('.', ',') + ' %' },
        { label: lab_('rpt.tile_fail'), value: String(g.counts.fail), color: g.counts.fail ? PDF_C_.bad : null },
        { label: lab_('rpt.tile_warn'), value: String(g.counts.warn), color: g.counts.warn ? '#7A4D00' : null }
      ]);
      // Một bảng: phần dành cho các hàng hạng mục = trang (595 − lề 2 × 28) − phần còn lại của phiếu (~268 pt, đo bằng mô phỏng) − dự phòng 24
      pdfGrid_(pd, g, nGrids > 1 ? 0 : 595 - 56 - 268 - 24 - (o.budgetAdj || 0));
      stats.push({ template_id: tpl.template_id, template_code: tpl.template_code || '', form_code: trimStr_(tpl.form_code), name_vi: tpl.name_vi || '', name_zh: tpl.name_zh || '',
        frequency: tpl.frequency, shift: sh, counts: g.counts, missed: g.missed, excused: g.excused, pm: g.pm, me: g.me,
        open_fail: md.abnormals.filter(function (a) { return a.template_id === tpl.template_id && a.status === 'OPEN' && (!sh || String(a.shift) === sh); }).length });
    });
  });
  pdfText_(pdfNote_(pd, sheetLegend_(grids, people, shortNm, nm)), 7);
  if (o.meNote) pdfText_(pdfNote_(pd, o.meNote), 7);
  if (meLeft) meTable_(pd, meLeft.map(function (pl) { return { pl: pl }; }), md.ym);
  var abn = md.abnormals.filter(function (a) { return tpls.some(function (t) { return t.template_id === a.template_id; }); })
    .sort(function (a, b) { return String(a.work_date + a.shift).localeCompare(String(b.work_date + b.shift)); });
  pdfHeading_(pd, lab_('rpt.abnormals'), 6, 9);
  if (!abn.length) pdfNote_(pd, lab_('rpt.no_abnormals'));
  else pdfTable_(pd, [lab_('rpt.col_date'), lab_('rpt.col_item'), lab_('rpt.col_value'), lab_('rpt.col_std'), lab_('rpt.col_note'), lab_('rpt.col_resolution'), lab_('rpt.col_status')],
    abn.map(function (a) {
      return [fmtDateVN_(a.work_date) + (a.shift ? ' · ' + lab_('rpt.shift', { N: a.shift }).split(' · ')[0] : ''), a.item_name_vi || a.item_name_zh, a.value_text, a.std_text,
        a.note || '', (a.resolution_vi || a.resolution_zh || '') + (a.resolved_by ? ' (' + nm(a.resolved_by) + ')' : ''), lab_('abn_status.' + a.status)];
    }), ['date', 'text', 'text', 'text', 'text', 'text', 'text'],
    { numbered: true, empty: lab_('rpt.no_abnormals'), cellColor: function (r, c) { return c === 6 ? (abn[r].status === 'OPEN' ? PDF_C_.bad : PDF_C_.good) : null; } });
  var miss = md.missed.filter(function (m) { return tpls.some(function (t) { return t.template_id === m.template_id; }); });
  if (miss.length) {
    pdfHeading_(pd, lab_('rpt.missed_reasons'), 6, 9);
    pdfTable_(pd, [lab_('rpt.col_date'), lab_('rpt.col_reason'), lab_('rpt.col_by')],
      miss.map(function (m) { return [fmtDateVN_(m.work_date) + (m.shift ? ' · ' + m.shift : ''), m.reason_vi || m.reason_zh, nm(m.recorded_by)]; }), ['date', 'text', 'text'], { numbered: true });
  }
  pdfSign_(pd, o.prepared, true);
  return stats;
}

/** Chú giải dưới bảng: ký hiệu, việc M&E, người kiểm / người bảo dưỡng (tên ngắn = mã + tên; người làm bên M&E ghi "(M&E)") */
function sheetLegend_(grids, people, shortNm, nm) {
  var sym = symLegend_(grids);
  var me = grids.some(function (g) { return g.me; });
  var who = people.list.map(function (id, i) { return (shortNm(id) || String(i + 1)) + ' = ' + nm(id); });
  Object.keys(people.ext || {}).forEach(function (k) { if (!who.some(function (w) { return w.indexOf(k + ' = ') === 0; })) who.push(k + ' = ' + people.ext[k] + ' (M&E)'); });
  return lab_('rpt.legend') + (sym ? ' · ' + sym : '') + (me ? ' · ' + lab_('rpt.legend_me') : '') + (who.length ? ' · ' + lab_('rpt.checkers') + ': ' + who.join(', ') : '');
}

/** Việc M&E của biểu không theo ngày (tuần/tháng): bảng danh sách đợt trong tháng. rows = [{label?, pl}] */
function meTable_(pd, rows, ym) {
  var withMac = rows.some(function (r) { return r.label; });
  var out = [];
  rows.forEach(function (r) {
    (r.pl.occ || []).forEach(function (o) {
      var inM = String(o.date || '').slice(0, 7) === ym || String(o.done || '').slice(0, 7) === ym;
      if (!inM) return;
      var line = [r.pl.title_vi || r.pl.title_zh || '', r.pl.cycle ? lab_('cycle.' + r.pl.cycle).split(' · ')[0] : '', fmtDateVN_(o.date) + (o.extra ? ' (+)' : ''),
        lab_('pm_st.' + o.status), o.done ? fmtDateVN_(o.done) : '', o.by || '', o.wo || ''];
      out.push(withMac ? [r.label || ''].concat(line) : line);
    });
  });
  if (!out.length) return;
  pdfHeading_(pd, lab_('rpt.me_title'), 6, 9);
  var head = [lab_('rpt.col_item'), lab_('rpt.me_cycle'), lab_('rpt.me_plan_date'), lab_('rpt.col_status'), lab_('rpt.me_done_date'), lab_('rpt.me_by'), lab_('rpt.me_wo')];
  var types = ['text', 'text', 'date', 'text', 'date', 'text', 'text'];
  pdfTable_(pd, withMac ? [lab_('rpt.col_unit')].concat(head) : head, out, withMac ? ['text'].concat(types) : types, { numbered: true });
}

/**
 * Tên ngắn các máy trong biểu theo hệ: phần tên khác nhau sau các chữ chung ("Máy nén khí 01", "Máy nén khí 02" → "01", "02");
 * trùng, trống hoặc dài quá 12 ký tự thì dùng mã máy.
 */
function sysLabels_(macs) {
  var words = macs.map(function (m) { return String(m.name_vi || m.name_zh || '').trim().split(/\s+/); });
  var k = 0;
  if (macs.length > 1) {
    while (words.every(function (w) { return w.length > k + 1 && w[k] === words[0][k]; })) k++;
  }
  var lab = words.map(function (w) { return w.slice(k).join(' ').replace(/^[#№]\s*/, '#'); });
  var bad = macs.length < 2 || lab.some(function (x, i) { return !x || x.length > 12 || lab.indexOf(x) !== i; });
  return bad ? macs.map(function (m) { return String(m.machine_code || ''); }) : lab;
}

/**
 * Biểu theo hệ (d1.41): một biểu, nhiều máy cùng biểu — khung như phiếu một máy (A4 ngang): hàng tiêu đề [logo | tên biểu | mã biểu,
 * số, lập lúc], dòng hệ thống · khu vực · tháng, dòng các máy (tên ngắn = mã + tên), bảng gộp (systemGrid_), chú giải, bất thường và
 * lý do bỏ sót có cột Máy, khối ký. parts = [{md, tpl, me (việc M&E khi biểu này là biểu chính của máy)}]. Trả thống kê như machineSheet_.
 */
function systemSheet_(pd, parts, o) {
  var tpl = parts[0].tpl;
  var labels = sysLabels_(parts.map(function (p) { return p.md.machine; }));
  parts = parts.map(function (p, i) { return { md: p.md, tpl: p.tpl, me: p.me || null, label: labels[i] }; });
  var nowIso = isoVN_(now_());
  var fc = trimStr_(tpl.form_code);
  var fmtL = function (l) { return l[0] + ': ' + l[1]; };
  pdfTitleLogo_(pd, o.logo, String(tpl.name_vi || tpl.name_zh || tpl.template_code || '').toUpperCase(), tpl.name_vi && tpl.name_zh ? String(tpl.name_zh) : '',
    (fc ? [[lab_('rpt.form_code'), fc]] : []).concat([
      [lab_('rpt.number'), o.code],
      [lab_('rpt.generated_at'), fmtDateVN_(nowIso) + ' ' + nowIso.slice(11, 16)]
    ]).map(fmtL).concat(o.right || []));
  var areaNames = [];
  parts.forEach(function (p) {
    var a = p.md.area;
    var n = a ? (a.area_code ? a.area_code + ' · ' : '') + (a.name_vi || '') + (a.name_zh ? ' · ' + a.name_zh : '') : '';
    if (n && areaNames.indexOf(n) < 0) areaNames.push(n);
  });
  var ym = parts[0].md.ym;
  pdfSumLine_(pd, [
    { label: lab_('rpt.system'), value: lab_('rpt.n_machines', { N: parts.length }) },
    { label: lab_('rpt.area'), value: areaNames.join(', ') || '—' },
    { label: lab_('rpt.month'), value: ym.slice(5, 7) + '/' + ym.slice(0, 4) }
  ]);
  pdfText_(pdfNote_(pd, lab_('rpt.machine') + ': ' + parts.map(function (p) {
    var m = p.md.machine;
    return (p.label === m.machine_code ? '' : p.label + ' = ') + m.machine_code + ' ' + (m.name_vi || m.name_zh || '');
  }).join(' · ')), 8);
  var dir = o.dir || userDirectory_();
  var nm = function (id) { var u = dir[id]; return u ? u.employee_code + ' ' + u.display_name : ''; };
  var shortNm = function (id) { var u = dir[id]; var w = u ? String(u.display_name || '').trim().split(/\s+/) : []; return w.length ? w[w.length - 1].slice(0, 6) : ''; };
  var people = { list: [], map: {}, short: shortNm };
  var shiftsAll = shiftsCfg_();
  var shifts = [''];
  if (tpl.frequency === 'SHIFT') {
    shifts = tplShifts_(tpl);
    parts.forEach(function (p) { p.md.runs.forEach(function (r) { if (r.template_id === tpl.template_id && r.shift && shifts.indexOf(String(r.shift)) < 0) shifts.push(String(r.shift)); }); });
    if (o.shift && shifts.indexOf(String(o.shift)) >= 0) shifts = [String(o.shift)];
  }
  var byDay = tpl.frequency === 'DAY' || tpl.frequency === 'SHIFT';
  var grids = [], stats = [];
  shifts.forEach(function (sh, si) {
    // Việc M&E chỉ ở bảng đầu (mẫu theo ca: ca đầu)
    var g = systemGrid_(parts.map(function (p) { return { md: p.md, tpl: p.tpl, me: si === 0 && byDay ? p.me : null, label: p.label }; }), sh, people);
    grids.push(g);
    if (shifts.length > 1) {
      var sc = shiftsAll.filter(function (x) { return String(x.no) === sh; })[0];
      pdfHeading_(pd, lab_('rpt.shift', { N: sh }) + (sc ? ' (' + sc.start + ' – ' + sc.end + ')' : ''), 6, 9);
    }
    var rate = g.counts.due ? Math.round(g.counts.done / g.counts.due * 1000) / 10 : 0;
    pdfSumLine_(pd, [
      { label: lab_('rpt.tile_runs'), value: g.counts.done + '/' + g.counts.due },
      { label: lab_('rpt.tile_rate'), value: String(rate).replace('.', ',') + ' %' },
      { label: lab_('rpt.tile_fail'), value: String(g.counts.fail), color: g.counts.fail ? PDF_C_.bad : null },
      { label: lab_('rpt.tile_warn'), value: String(g.counts.warn), color: g.counts.warn ? '#7A4D00' : null }
    ]);
    // Như phiếu một máy, bớt một dòng (dòng các máy); biểu nhiều máy dài hơn một trang thì cỡ nhỏ nhất, sang trang sau
    pdfGrid_(pd, g, shifts.length > 1 ? 0 : 595 - 56 - 268 - 24 - 14 - (o.budgetAdj || 0));
    stats.push({ template_id: tpl.template_id, template_code: tpl.template_code || '', form_code: fc, name_vi: tpl.name_vi || '', name_zh: tpl.name_zh || '',
      frequency: tpl.frequency, shift: sh, counts: g.counts, missed: g.missed, excused: g.excused, pm: g.pm, me: g.me, machines: parts.length,
      open_fail: parts.reduce(function (n, p) {
        return n + p.md.abnormals.filter(function (a) { return a.template_id === tpl.template_id && a.status === 'OPEN' && (!sh || String(a.shift) === sh); }).length;
      }, 0) });
  });
  pdfText_(pdfNote_(pd, sheetLegend_(grids, people, shortNm, nm)), 7);
  if (o.meNote) pdfText_(pdfNote_(pd, o.meNote), 7);
  if (!byDay) {
    var meRows = [];
    parts.forEach(function (p) { (p.me || []).forEach(function (pl) { meRows.push({ label: p.label, pl: pl }); }); });
    if (meRows.length) meTable_(pd, meRows, ym);
  }
  var abn = [];
  parts.forEach(function (p) { p.md.abnormals.forEach(function (a) { if (a.template_id === tpl.template_id) abn.push({ a: a, label: p.label }); }); });
  abn.sort(function (x, y) { return String(x.a.work_date + x.a.shift + x.label).localeCompare(String(y.a.work_date + y.a.shift + y.label)); });
  pdfHeading_(pd, lab_('rpt.abnormals'), 6, 9);
  if (!abn.length) pdfNote_(pd, lab_('rpt.no_abnormals'));
  else pdfTable_(pd, [lab_('rpt.col_date'), lab_('rpt.col_unit'), lab_('rpt.col_item'), lab_('rpt.col_value'), lab_('rpt.col_std'), lab_('rpt.col_note'), lab_('rpt.col_resolution'), lab_('rpt.col_status')],
    abn.map(function (x) {
      var a = x.a;
      return [fmtDateVN_(a.work_date) + (a.shift ? ' · ' + lab_('rpt.shift', { N: a.shift }).split(' · ')[0] : ''), x.label, a.item_name_vi || a.item_name_zh, a.value_text, a.std_text,
        a.note || '', (a.resolution_vi || a.resolution_zh || '') + (a.resolved_by ? ' (' + nm(a.resolved_by) + ')' : ''), lab_('abn_status.' + a.status)];
    }), ['date', 'text', 'text', 'text', 'text', 'text', 'text', 'text'],
    { numbered: true, empty: lab_('rpt.no_abnormals'), cellColor: function (r, c) { return c === 7 ? (abn[r].a.status === 'OPEN' ? PDF_C_.bad : PDF_C_.good) : null; } });
  var miss = [];
  parts.forEach(function (p) { p.md.missed.forEach(function (m) { if (m.template_id === tpl.template_id) miss.push({ m: m, label: p.label }); }); });
  if (miss.length) {
    pdfHeading_(pd, lab_('rpt.missed_reasons'), 6, 9);
    pdfTable_(pd, [lab_('rpt.col_date'), lab_('rpt.col_unit'), lab_('rpt.col_reason'), lab_('rpt.col_by')],
      miss.map(function (x) { var m = x.m; return [fmtDateVN_(m.work_date) + (m.shift ? ' · ' + m.shift : ''), x.label, m.reason_vi || m.reason_zh, nm(m.recorded_by)]; }),
      ['date', 'text', 'text', 'text'], { numbered: true });
  }
  pdfSign_(pd, o.prepared, true);
  return stats;
}

/**
 * report.pdf {machine_id, ym, template_id?, shift?} — PDF bảng tháng của một máy. Mẫu kiểm theo ca: mỗi ca một bảng
 * (hoặc đúng ca chọn). Trả {file_name, report_code, content_b64}.
 */
function reportPdfAction_(ctx) {
  var p = ctx.req.payload || {};
  if (p.system === true) return reportSystemPdf_(ctx, p);
  var md = monthData_(p.machine_id, trimStr_(p.ym));
  assertMachineAreaRead_(ctx, md.machine);
  var tpls = md.templates.filter(function (t) { return !p.template_id || t.template_id === p.template_id; });
  if (!tpls.length) throw validationError_([fieldError_('template_id', 'NOT_ASSIGNED')]);
  var code = withWriteLock_(function () {
    var st = readState_(), su = {};
    var c = allocCode_(st, su, 'REPORT');
    stateWrite_(st, su, ctx.user.user_id);
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'report.pdf', entity_type: 'MACHINE', entity_id: md.machine.machine_id,
      before_json: null, after_json: { report_code: c, ym: md.ym, template_id: p.template_id || '' }, operation_id: '', auth_basis: authBasis_(ctx) });
    return c;
  });
  // Gọn một trang (d1.16): bỏ chân trang (thông tin đã có ở đầu phiếu), lề trên/dưới 28 pt; số biểu, số phiếu, lập lúc ở ô phải hàng tiêu đề;
  // thiết bị, khu vực, tháng một dòng. Người lập đã có ở khối ký cuối phiếu.
  var pd = pdfStart_({ wide: true, logo: null });
  pd.budgetMs = 30000; // phiếu một máy: đủ giờ định dạng hết bảng (app chờ tối đa 55 giây)
  pdfTry_('margins', function () { pd.body.setMarginTop(28).setMarginBottom(28); });
  // Tháng đã chốt (d1.22): ô phải ghi "Bản chốt dd/mm/yyyy" (đã mở khóa: "Đã mở khóa …")
  var ll = lockLine_(lockHistory_(md.ym, md.machine.area_id), userDirectory_());
  // Việc bảo dưỡng làm ở M&E (d1.41) in vào phần B của biểu chính của máy
  var meM = mePmMonth_(md.ym);
  machineSheet_(pd, md, tpls, { code: code, shift: p.shift, logo: reportLogoBlob_(), prepared: ctx.user.display_name, right: ll ? [ll.short] : [],
    me: meFor_(meM, md), meNote: mePmNoteLine_(meM) });
  var bytes = pdfFinish_(pd);
  return { file_name: code + '_' + md.machine.machine_code + '_' + md.ym + '.pdf', report_code: code, mime_type: 'application/pdf', content_b64: b64_(bytes) };
}

/**
 * report.pdf {system: true, template_id, ym, area_id?, shift?} — biểu theo hệ (d1.41): mọi máy khu vực mình (lọc khu vực) có biểu này
 * trong tháng gộp một biểu. Một máy thì in như phiếu một máy (chỉ biểu này). Trả như report.pdf.
 */
function reportSystemPdf_(ctx, p) {
  var ym = trimStr_(p.ym);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw validationError_([fieldError_('ym', 'INVALID_VALUE')]);
  assertNotArchived_(ym, 'ym');
  var tid = trimStr_(p.template_id), areaId = trimStr_(p.area_id);
  var tpl = tid ? findOne_('Templates', 'template_id', tid) : null;
  if (!tpl) throw validationError_([fieldError_('template_id', 'NOT_FOUND')]);
  if (areaId && !areaAllowed_(ctx.user, areaId)) throw validationError_([fieldError_('area_id', 'AREA_FORBIDDEN')]);
  var ids = sysMachineIds_(ctx, ym, tid, areaId);
  if (ids.length > SYS_MAX_MACHINES_) throw validationError_([fieldError_('template_id', 'SYS_TOO_BIG')]);
  var meM = mePmMonth_(ym);
  var parts = sysParts_(ctx, ym, tid, ids, meM);
  if (!parts.length) throw validationError_([fieldError_('template_id', 'NOT_ASSIGNED')]);
  var code = withWriteLock_(function () {
    var st = readState_(), su = {};
    var c = allocCode_(st, su, 'REPORT');
    stateWrite_(st, su, ctx.user.user_id);
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'report.pdf', entity_type: 'TEMPLATE', entity_id: tid,
      before_json: null, after_json: { report_code: c, ym: ym, system: true, area_id: areaId, machines: parts.map(function (x) { return x.md.machine.machine_code; }) },
      operation_id: '', auth_basis: authBasis_(ctx) });
    return c;
  });
  var pd = pdfStart_({ wide: true, logo: null });
  pd.budgetMs = Math.min(90000, 30000 + 12000 * (parts.length - 1)); // bảng gộp nhiều hàng: thêm giờ định dạng (app chờ 170 giây)
  pdfTry_('margins', function () { pd.body.setMarginTop(28).setMarginBottom(28); });
  var dir = userDirectory_();
  var areas0 = parts.map(function (x) { return x.md.machine.area_id || ''; }).filter(function (a, i, arr) { return arr.indexOf(a) === i; });
  var ll = areas0.length === 1 ? lockLine_(lockHistory_(ym, areas0[0]), dir) : null;
  var o = { code: code, shift: p.shift, logo: reportLogoBlob_(), prepared: ctx.user.display_name, dir: dir, right: ll ? [ll.short] : [], meNote: mePmNoteLine_(meM) };
  if (parts.length === 1) machineSheet_(pd, parts[0].md, [parts[0].tpl], Object.assign(o, { me: parts[0].me ? { tid: tid, plans: parts[0].me } : null }));
  else systemSheet_(pd, parts, o);
  var bytes = pdfFinish_(pd);
  var tag = String(tpl.form_code || tpl.template_code || 'he').replace(/[\\/:*?"<>|\s]+/g, '-');
  return { file_name: code + '_' + tag + '_' + ym + '.pdf', report_code: code, mime_type: 'application/pdf', content_b64: b64_(bytes), machines: parts.length };
}
