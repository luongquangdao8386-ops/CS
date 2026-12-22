/* 43_archive: Lưu trữ năm (d1.29, lấy ý M&E 41_archive d4.27; người dùng chốt: app giữ năm nay + năm trước).
 *
 * Mục đích: bảng phát sinh hằng ngày (Runs ~10 KB mỗi lượt kiểm) không phình mãi → app không chậm dần. Chỉ CHUYỂN (chép sang tệp lưu
 * trữ rồi mới xóa khỏi bảng chính) dữ liệu của năm Y khi đã sang năm Y+2 (giữ năm nay + năm trước). GIỮ NGUYÊN: thiết bị, khu vực, mẫu,
 * hạng mục, gán máy, đồng hồ, giai đoạn, sự kiện đồng hồ, chốt tháng, ghi chú thất thoát, người dùng, cài đặt. PDF Hồ sơ tháng đã in
 * (Drive HoSo/YYYY/MM) giữ nguyên — là bản giấy ISO cần.
 *
 * Chuyển (mốc C = 01/01 năm Y+1):
 *  - Runs: lượt kiểm có kỳ kết thúc trước C (tuần ISO vắt sang năm sau thì giữ); GIỮ lượt có Không đạt chưa xử lý.
 *  - Abnormals: bất thường đã xử lý / đã hủy của lượt kiểm đã chuyển (bất thường chưa xử lý giữ cùng lượt kiểm).
 *  - MissedReasons, DayConfirms: kỳ / ngày trước C.
 *  - MeterReadings: chỉ số đọc trước C; GIỮ lần đọc hợp lệ cuối cùng trước C của từng đồng hồ và từng giai đoạn (số đầu kỳ tháng 1 năm
 *    sau, so số giảm), mốc gốc / số mở / số chốt do sự kiện (reading_kind khác REGULAR) và chỉ số "Cần xem lại".
 *  - Documents: dòng ảnh của lượt kiểm / chỉ số đã chuyển (tệp ảnh vẫn ở Drive, tệp lưu trữ giữ mã tệp).
 *  - AuditLogs (occurred_at < C), Operations đã xong (received_at < C, không PREPARED).
 * Tệp lưu trữ: Google Sheets "CS_LuuTru_<năm>" trong thư mục LuuTru của app (riêng tư): Thông tin, Hồ sơ tháng (PDF đã in của năm),
 * Tổng kết kiểm tra (số lượt kiểm từng tháng mỗi máy × biểu), Tổng kết điện nước (tiêu thụ từng tháng mỗi đồng hồ), rồi mỗi bảng đã
 * chuyển một sheet (tiêu đề = tên cột).
 *
 * Chạy theo bước (app gọi archive.step tới khi xong; lease ScriptProperties chống chạy chồng): BACKUP (sao lưu phải VERIFIED) → SUMMARY →
 * RUNS → ABNORMALS → MISSED → CONFIRMS → READINGS → DOCUMENTS → AUDIT → OPERATIONS → DONE. Mỗi khúc chép trước, xóa sau (trong khóa ghi);
 * chạy lại sau sự cố không chép trùng (bỏ dòng đã có theo mã). Sau bước sao lưu, mốc `archive_until` = C được ghi: mọi thao tác ghi vào
 * ngày trước C bị từ chối YEAR_ARCHIVED (như tháng đã chốt) và các màn xem tháng / báo cáo của năm đó báo "đã lưu trữ" thay vì hiện số
 * thiếu. Điện thoại chỉ giữ 40–45 ngày gần nhất nên không phải tải lại dữ liệu; bảng đã chuyển tăng table_rev (đệm đọc bảng làm mới).
 */

var ARC_PHASES_ = ['BACKUP', 'SUMMARY', 'RUNS', 'ABNORMALS', 'MISSED', 'CONFIRMS', 'READINGS', 'DOCUMENTS', 'AUDIT', 'OPERATIONS', 'DONE'];
var ARC_TABLE_OF_ = { RUNS: 'Runs', ABNORMALS: 'Abnormals', MISSED: 'MissedReasons', CONFIRMS: 'DayConfirms', READINGS: 'MeterReadings',
  DOCUMENTS: 'Documents', AUDIT: 'AuditLogs', OPERATIONS: 'Operations' };
var ARC_TABLES_ = ['Runs', 'Abnormals', 'MissedReasons', 'DayConfirms', 'MeterReadings', 'Documents', 'AuditLogs', 'Operations'];
/** Số dòng mỗi khúc chép + xóa (Runs có results_json ~10 KB mỗi dòng nên khúc nhỏ) */
var ARC_CHUNK_ = { Runs: 600, Abnormals: 3000, Documents: 3000 };
var ARC_CHUNK_DEF_ = 5000;
var ARC_STEP_MS_ = 20000;
var ARC_LEASE_PROP_ = 'ARCHIVE_LEASE';
var ARC_LEASE_MS_ = 6 * 60000;
var ARC_FIRST_YEAR_ = 2026;
var ARC_KEEP_YEARS_ = 2; // năm nay + năm trước
var ARC_FOLDER_ = 'LuuTru';

/* ---------------- Mốc, danh sách năm ---------------- */

/** Mốc: dữ liệu trước ngày này của năm Y được chuyển */
function arcCutoff_(year) { return (Number(year) + 1) + '-01-01'; }
/** Năm Y lưu trữ được từ 01/01 năm Y+2 (app giữ năm nay + năm trước) */
function arcAllowedFrom_(year) { return (Number(year) + ARC_KEEP_YEARS_) + '-01-01'; }

function arcJson_(key, def) {
  var v = stateGet_(readState_(), key, '');
  try { var o = typeof v === 'string' ? JSON.parse(v || 'null') : v; return o === null || o === undefined ? def : o; } catch (e) { return def; }
}
function arcRegistry_() { var o = arcJson_('archive_years', {}); return o && typeof o === 'object' ? o : {}; }
function arcRun_() { var o = arcJson_('archive_run', null); return o && o.run_id ? o : null; }
function arcSaveRun_(run) {
  withWriteLock_(function () { stateWrite_(readState_(), { archive_run: ['STRING', JSON.stringify(run)] }, run.by || SYSTEM_USER); });
}

/** Mốc lưu trữ đang hiệu lực ('' = chưa lưu trữ năm nào): ngày trước mốc đã/đang chuyển sang tệp lưu trữ */
function archiveUntil_() {
  try { return String(sysStateCached_().archive_until || ''); } catch (e) { return ''; }
}

/** Ngày / tháng / thời điểm `v` (YYYY-MM-DD…, YYYY-MM, ISO) nằm trong phần đã lưu trữ */
function arcIsArchived_(v) {
  var cut = archiveUntil_();
  if (!cut || !v) return false;
  var s = String(v);
  if (/^\d{4}-\d{2}$/.test(s)) return s + '-01' < cut;
  if (/T/.test(s)) { var t = parseTime_(s); return t ? isoVN_(t).slice(0, 10) < cut : false; }
  return s.slice(0, 10) < cut;
}

/** Lỗi trường YEAR_ARCHIVED kèm năm ("Dữ liệu năm 2026 đã chuyển sang tệp lưu trữ…") */
function yearArchivedErr_(field, v, row) {
  var e = fieldError_(field, 'YEAR_ARCHIVED', row);
  var cut = archiveUntil_();
  var y = String(v || '').slice(0, 4);
  if (!/^\d{4}$/.test(y)) y = String(Number(cut.slice(0, 4)) - 1);
  e.message_vi = 'Dữ liệu năm ' + y + ' đã chuyển sang tệp lưu trữ — không ghi, sửa, xem trong app được nữa. Xem tệp lưu trữ (Tài khoản → Quản trị → Lưu trữ năm) hoặc PDF Hồ sơ tháng đã in';
  e.message_zh = y + '年的数据已转入归档文件——应用中不能再录入、修改或查看。请查看归档文件（账户 → 管理 → 按年归档）或已打印的月度档案PDF';
  e.year = y;
  return e;
}

/** Ném YEAR_ARCHIVED khi `v` thuộc phần đã lưu trữ (xem tháng, báo cáo, ghi) */
function assertNotArchived_(v, field) {
  if (arcIsArchived_(v)) throw validationError_([yearArchivedErr_(field || 'ym', v)]);
}

/* ---------------- Chọn dòng ---------------- */

/** Ngày cuối của kỳ: ca/ngày → ngày đó; tuần ISO → Chủ nhật; tháng → ngày cuối tháng */
function arcPeriodEnd_(periodKey, workDate) {
  var k = String(periodKey || '');
  var wd = String(workDate || '').slice(0, 10);
  if (/^\d{4}-W\d{2}$/.test(k) && isDateStr_(wd)) {
    var dow = new Date(wd + 'T00:00:00Z').getUTCDay() || 7;
    return addDaysIso_(wd, 7 - dow);
  }
  if (/^\d{4}-\d{2}$/.test(k)) {
    var y = Number(k.slice(0, 4)), m = Number(k.slice(5, 7));
    return k + '-' + pad2_(new Date(Date.UTC(y, m, 0)).getUTCDate());
  }
  return wd || k.slice(0, 10);
}

function arcTimeBefore_(v, cutoff) {
  var t = parseTime_(v);
  return !!t && isoVN_(t).slice(0, 10) < cutoff;
}

/** Mã các dòng của bảng chính (để biết lượt kiểm / chỉ số đã chuyển) */
function arcKeySet_(name) {
  var key = sheetSchema_(name).key, out = {};
  readCols_(name, []).forEach(function (r) { out[String(r[key])] = true; });
  return out;
}

/**
 * Dòng cần chuyển của một bảng (không ghi gì): trả {rows: [số hàng sheet], ids: [mã], kept: số dòng trước mốc vẫn giữ}.
 * `plan` (xem trước): mã lượt kiểm / chỉ số sẽ chuyển ở bước trước (bảng chưa đổi); không có thì đọc bảng chính hiện tại.
 */
function arcSelect_(phase, cutoff, plan) {
  var name = ARC_TABLE_OF_[phase];
  var key = sheetSchema_(name).key;
  var rows = [], ids = [], kept = 0;
  var take = function (r) { rows.push(r.__row); ids.push(String(r[key])); };
  if (phase === 'RUNS') {
    var openRun = {};
    readCols_('Abnormals', ['run_id', 'status']).forEach(function (a) { if (a.status === 'OPEN' && a.run_id) openRun[a.run_id] = true; });
    readCols_('Runs', ['period_key', 'work_date']).forEach(function (r) {
      if (!r.work_date || !(arcPeriodEnd_(r.period_key, r.work_date) < cutoff)) return;
      if (openRun[r.run_id]) { kept++; return; }
      take(r);
    });
  } else if (phase === 'ABNORMALS') {
    var runsLeft = plan ? null : arcKeySet_('Runs');
    var runsGone = plan ? plan.runs : null;
    readCols_('Abnormals', ['run_id', 'status', 'period_key', 'work_date']).forEach(function (a) {
      if (!a.work_date || !(arcPeriodEnd_(a.period_key, a.work_date) < cutoff)) return;
      if (a.status === 'OPEN') { kept++; return; }
      var gone = !a.run_id || (runsGone ? runsGone[a.run_id] : !runsLeft[a.run_id]);
      if (gone) take(a); else kept++;
    });
  } else if (phase === 'MISSED') {
    readCols_('MissedReasons', ['period_key', 'work_date']).forEach(function (r) {
      if (r.work_date && arcPeriodEnd_(r.period_key, r.work_date) < cutoff) take(r);
    });
  } else if (phase === 'CONFIRMS') {
    readCols_('DayConfirms', ['work_date']).forEach(function (r) { if (r.work_date && String(r.work_date).slice(0, 10) < cutoff) take(r); });
  } else if (phase === 'READINGS') {
    var list = readCols_('MeterReadings', ['meter_id', 'meter_segment_id', 'measured_at', 'status', 'reading_kind']);
    var latest = {};
    list.forEach(function (r) {
      var t = parseTime_(r.measured_at);
      if (!t || !arcTimeBefore_(r.measured_at, cutoff) || r.status !== 'VALID') return;
      var ms = t.getTime();
      [String(r.meter_id), String(r.meter_id) + '|' + String(r.meter_segment_id)].forEach(function (k) {
        if (!latest[k] || ms >= latest[k].ms) latest[k] = { ms: ms, id: r.reading_id };
      });
    });
    var keep = {};
    Object.keys(latest).forEach(function (k) { keep[latest[k].id] = true; });
    list.forEach(function (r) {
      if (!arcTimeBefore_(r.measured_at, cutoff)) return;
      if (keep[r.reading_id] || r.status === 'NEEDS_REVIEW' || (r.reading_kind || 'REGULAR') !== 'REGULAR') { kept++; return; }
      take(r);
    });
  } else if (phase === 'DOCUMENTS') {
    var runsHave = plan ? null : arcKeySet_('Runs');
    var readsHave = plan ? null : arcKeySet_('MeterReadings');
    readCols_('Documents', ['entity_type', 'entity_id', 'parent_run_id', 'created_at']).forEach(function (d) {
      if (!arcTimeBefore_(d.created_at, cutoff)) return;
      var gone = false;
      if (d.parent_run_id) gone = plan ? !!plan.runs[d.parent_run_id] : !runsHave[d.parent_run_id];
      else if (d.entity_type === 'READING' && d.entity_id) gone = plan ? !!plan.readings[d.entity_id] : !readsHave[d.entity_id];
      if (gone) take(d);
    });
  } else if (phase === 'AUDIT') {
    readCols_('AuditLogs', ['occurred_at']).forEach(function (r) { if (arcTimeBefore_(r.occurred_at, cutoff)) take(r); });
  } else if (phase === 'OPERATIONS') {
    readCols_('Operations', ['received_at', 'state']).forEach(function (r) {
      if (!arcTimeBefore_(r.received_at, cutoff)) return;
      if (r.state === 'PREPARED') { kept++; return; }
      take(r);
    });
  }
  return { rows: rows, ids: ids, kept: kept };
}

/** Xem trước số dòng sẽ chuyển của năm (không ghi gì) */
function arcPlanCounts_(year) {
  var cutoff = arcCutoff_(year);
  var out = { kept: {} };
  var plan = { runs: {}, readings: {} };
  ['RUNS', 'ABNORMALS', 'MISSED', 'CONFIRMS', 'READINGS', 'DOCUMENTS', 'AUDIT', 'OPERATIONS'].forEach(function (ph) {
    var s = arcSelect_(ph, cutoff, plan);
    if (ph === 'RUNS') s.ids.forEach(function (id) { plan.runs[id] = true; });
    if (ph === 'READINGS') s.ids.forEach(function (id) { plan.readings[id] = true; });
    out[ARC_TABLE_OF_[ph]] = s.ids.length;
    if (s.kept) out.kept[ARC_TABLE_OF_[ph]] = s.kept;
  });
  return out;
}

/* ---------------- Tệp lưu trữ ---------------- */

function arcFolder_() {
  var root = appFolder_();
  var it = root.getFolders();
  while (it.hasNext()) { var f = it.next(); if (f.getName() === ARC_FOLDER_ && !f.isTrashed()) return f; }
  return root.createFolder(ARC_FOLDER_);
}

/** Sheet trong tệp lưu trữ (tạo + tiêu đề khi chưa có; sheet trống mặc định của tệp mới được dùng luôn) */
function arcSheet_(ss, name, head) {
  var s = ss.getSheetByName(name);
  if (!s) {
    var first = ss.getSheets()[0];
    if (ss.getSheets().length === 1 && first.getLastRow() === 0 && /^(Sheet1|Trang tính1|工作表1)$/.test(first.getName())) { first.setName(name); s = first; }
    else s = ss.insertSheet(name);
  }
  if (head && s.getLastRow() === 0) arcWrite_(s, [head]);
  return s;
}

/**
 * Ghi thêm dòng vào cuối sheet (mở rộng hàng/cột khi cần). table: tên bảng chính → cột chữ đặt định dạng Văn bản trước khi ghi như bảng
 * chính (d1.49): không thì Google tự đổi '2026-12' thành ngày, '007' thành 7, ghi chú bắt đầu bằng '=' thành công thức.
 * Sheet tổng kết (không có table): chữ trông như số / ngày / công thức thì thêm dấu ' đầu ô.
 */
function arcWrite_(s, rows, table) {
  if (!rows.length) return;
  var w = 1;
  rows.forEach(function (r) { if (r.length > w) w = r.length; });
  rows = rows.map(function (r) { r = r.slice(); while (r.length < w) r.push(''); return r; });
  var start = s.getLastRow() + 1;
  var needR = start + rows.length - 1 - s.getMaxRows();
  if (needR > 0) s.insertRowsAfter(s.getMaxRows(), needR);
  var needC = w - s.getMaxColumns();
  if (needC > 0) s.insertColumnsAfter(s.getMaxColumns(), needC);
  if (table) applyColumnFormats_(s, table, start, rows.length);
  else rows = rows.map(function (r) { return r.map(function (v) { return typeof v === 'string' && /^[=+\-'\d]/.test(v) ? "'" + v : v; }); });
  s.getRange(start, 1, rows.length, w).setValues(rows);
}

/** Ô thô → giá trị ghi tệp lưu trữ (ngày giờ là Date thì đổi sang ISO giờ VN) */
function arcCell_(v) { return v instanceof Date ? isoVN_(v) : (v === null || v === undefined ? '' : v); }

/** Tăng table_rev của bảng đã xóa dòng: đệm đọc bảng (tableCache_) và sync.changes thấy bảng đổi */
function arcTouch_(name) {
  var st = readState_();
  var rev = Number(stateGet_(st, 'sync_revision', 0)) + 1;
  var su = { sync_revision: ['INT', rev] };
  su['table_rev.' + name] = ['INT', rev];
  stateWrite_(st, su, SYSTEM_USER);
}

/**
 * Một khúc của một bảng: chọn dòng, chép (bỏ dòng đã có trong tệp lưu trữ theo mã) rồi xóa khỏi bảng chính — dưới khóa ghi.
 * Trả {moved, more}.
 */
function arcMoveChunk_(run, phase, ss) {
  var name = ARC_TABLE_OF_[phase];
  return withWriteLock_(function () {
    dbReset_();
    var sel = arcSelect_(phase, run.cutoff, null);
    if (!sel.rows.length) return { moved: 0, more: false };
    var n = ARC_CHUNK_[name] || ARC_CHUNK_DEF_;
    var pick = sel.rows.map(function (r, i) { return { r: r, id: sel.ids[i] }; }).sort(function (a, b) { return a.r - b.r; }).slice(0, n);
    var h = hdr_(name);
    var target = arcSheet_(ss, name, h.cols);
    var have = {};
    if (target.getLastRow() > 1) target.getRange(2, 1, target.getLastRow() - 1, 1).getValues().forEach(function (r) { have[String(arcCell_(r[0]))] = true; });
    var keyIdx = h.idx[sheetSchema_(name).key];
    var sheet = sh_(name);
    var out = [];
    // Đọc theo khối hàng liền nhau (lượt cũ thường nằm liền ở đầu bảng)
    var blocks = [];
    pick.forEach(function (p) {
      var b = blocks[blocks.length - 1];
      if (b && p.r === b.end + 1) b.end = p.r; else blocks.push({ start: p.r, end: p.r });
    });
    blocks.forEach(function (b) {
      sheet.getRange(b.start, 1, b.end - b.start + 1, h.cols.length).getValues().forEach(function (row) {
        if (have[String(arcCell_(row[keyIdx]))]) return;
        out.push(row.map(arcCell_));
      });
    });
    arcWrite_(target, out, name);
    SpreadsheetApp.flush();
    var del = deleteWhere_(name, sheetSchema_(name).key, pick.map(function (p) { return p.id; }));
    arcTouch_(name);
    dbReset_();
    return { moved: del, more: sel.rows.length > pick.length };
  });
}

/* ---------------- Tổng kết ---------------- */

function arcLb_(k) { var x = LABELS[k] || [k, k]; return x[0] + ' · ' + x[1]; }
function arcMonths_(year) {
  var out = [];
  for (var mo = 1; mo <= 12; mo++) {
    var a = year + '-' + pad2_(mo) + '-01';
    out.push([a, addDaysIso_(mo === 12 ? (Number(year) + 1) + '-01-01' : year + '-' + pad2_(mo + 1) + '-01', -1)]);
  }
  return out;
}

/** PDF Hồ sơ tháng đã in của năm (đọc mô tả tệp ở Drive HoSo/YYYY/MM) */
function arcDossiers_(year) {
  var out = [];
  var it0 = appFolder_().getFolders(), root = null;
  while (it0.hasNext()) { var f0 = it0.next(); if (f0.getName() === DOSSIER_FOLDER_ && !f0.isTrashed()) { root = f0; break; } }
  if (!root) return out;
  var it1 = root.getFolders();
  while (it1.hasNext()) {
    var yf = it1.next();
    if (yf.getName() !== String(year) || yf.isTrashed()) continue;
    var it2 = yf.getFolders();
    while (it2.hasNext()) {
      var mf = it2.next();
      if (mf.isTrashed()) continue;
      var it3 = mf.getFiles();
      while (it3.hasNext()) {
        var file = it3.next();
        var meta = dossierMeta_(file);
        if (!meta || file.isTrashed()) continue;
        out.push({ ym: meta.ym, code: meta.code, at: meta.at, by_name: meta.by_name || '', area: meta.area || '', template: meta.template || '',
          area_id: String(meta.area_id || ''), scope: Array.isArray(meta.scope) ? meta.scope.map(String) : [],
          locked: !!meta.locked, name: file.getName(), url: file.getUrl ? file.getUrl() : '' });
      }
    }
  }
  out.sort(function (a, b) { return String(a.ym).localeCompare(String(b.ym)) || String(a.at).localeCompare(String(b.at)); });
  return out;
}

/**
 * Tháng của năm chưa in đủ hồ sơ tháng ('01'…'12'). Hồ sơ in riêng một biểu không tính; hồ sơ in riêng khu vực (hoặc người in chỉ phụ
 * trách vài khu vực) thì các bản cộng lại phải phủ mọi khu vực có lượt kiểm trong tháng (d1.49).
 */
function arcMonthsWithoutDossier_(year, list) {
  var have = {}, part = {};
  list.forEach(function (d) {
    var m = String(d.ym).slice(5, 7);
    if (d.template) return;
    if (!d.area_id && !d.scope.length) have[m] = true;
    else (part[m] = part[m] || []).push(d);
  });
  var left = Object.keys(part).filter(function (m) { return !have[m]; });
  if (left.length) {
    var areasBy = areasById_(), macs = {}, need = {}, lockRows = lockReady_() ? readRows_('MonthLocks') : [];
    readRows_('Machines').forEach(function (m) { macs[m.machine_id] = m; });
    readCols_('Runs', ['machine_id', 'work_date']).forEach(function (r) {
      var ym = String(r.work_date || '').slice(0, 7), m = ym.slice(5);
      if (ym.slice(0, 4) !== String(year) || !part[m] || !macs[r.machine_id]) return;
      (need[m] = need[m] || {})[macAreaYm_(macs[r.machine_id], ym, lockRows)] = true;
    });
    left.forEach(function (m) {
      have[m] = Object.keys(need[m] || {}).every(function (a) {
        return part[m].some(function (d) {
          return (!d.area_id || areaChain_(a, areasBy).indexOf(d.area_id) >= 0) && (!d.scope.length || d.scope.indexOf(a) >= 0);
        });
      });
    });
  }
  var out = [];
  for (var m = 1; m <= 12; m++) if (!have[pad2_(m)]) out.push(pad2_(m));
  return out;
}

/** Sheet Hồ sơ tháng, Tổng kết kiểm tra, Tổng kết điện nước — tính trước khi chuyển dữ liệu */
function arcSummary_(run, ss) {
  var year = run.year;
  var mh = [];
  for (var i = 1; i <= 12; i++) mh.push('T' + i);
  // Hồ sơ tháng đã in
  var s0 = arcSheet_(ss, 'Hồ sơ tháng · 月度档案', null);
  if (s0.getLastRow() === 0) {
    var ds = arcDossiers_(year);
    var rows0 = [[arcLb_('arc.col.month'), arcLb_('arc.col.code'), arcLb_('arc.col.printed'), arcLb_('arc.col.by'), arcLb_('arc.col.scope'),
      arcLb_('arc.col.locked'), arcLb_('arc.col.file'), arcLb_('arc.col.link')]];
    ds.forEach(function (d) {
      rows0.push([String(d.ym).slice(5, 7) + '/' + String(d.ym).slice(0, 4), d.code, d.at, d.by_name, [d.area, d.template].filter(String).join(' · '),
        d.locked ? '✓' : '', d.name, d.url]);
    });
    var miss = arcMonthsWithoutDossier_(year, ds);
    rows0.push([]);
    rows0.push([miss.length ? arcLb_('arc.no_dossier') + ': ' + miss.join(', ') : arcLb_('arc.all_dossier')]);
    arcWrite_(s0, rows0);
  }
  // Tổng kết kiểm tra: số lượt kiểm từng tháng mỗi máy × biểu
  var s1 = arcSheet_(ss, 'Tổng kết kiểm tra · 点检汇总', null);
  if (s1.getLastRow() === 0) {
    var macs = {}, tpls = {}, areas = {};
    readRows_('Machines').forEach(function (m) { macs[m.machine_id] = m; });
    readRows_('Templates').forEach(function (t) { tpls[t.template_id] = t; });
    readRows_('Areas').forEach(function (a) { areas[a.area_id] = a; });
    var agg = {};
    readCols_('Runs', ['machine_id', 'template_id', 'work_date', 'fail_count']).forEach(function (r) {
      var wd = String(r.work_date || '');
      if (wd.slice(0, 4) !== String(year)) return;
      var k = r.machine_id + '|' + r.template_id;
      var o = agg[k] || (agg[k] = { m: r.machine_id, t: r.template_id, n: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], fail: 0 });
      o.n[Number(wd.slice(5, 7)) - 1]++;
      if (Number(r.fail_count) > 0) o.fail++;
    });
    var nm = function (o) { return o ? [o.name_vi, o.name_zh].filter(Boolean).join(' · ') : ''; };
    var list = Object.keys(agg).map(function (k) { return agg[k]; }).sort(function (a, b) {
      var ma = macs[a.m] || {}, mb = macs[b.m] || {};
      return macCmp_(ma, mb) || String((tpls[a.t] || {}).template_code || '').localeCompare(String((tpls[b.t] || {}).template_code || ''));
    });
    var rows1 = [[arcLb_('arc.col.machine_code'), arcLb_('arc.col.machine'), arcLb_('arc.col.area'), arcLb_('arc.col.form'), arcLb_('arc.col.template')]
      .concat(mh).concat([arcLb_('arc.col.year_total'), arcLb_('arc.col.runs_fail')])];
    list.forEach(function (o) {
      var m = macs[o.m] || {}, t = tpls[o.t] || {};
      var tot = o.n.reduce(function (s, x) { return s + x; }, 0);
      rows1.push([m.machine_code || o.m, nm(m), nm(areas[m.area_id]), t.form_code || t.template_code || '', nm(t)].concat(o.n).concat([tot, o.fail]));
    });
    if (!list.length) rows1.push([arcLb_('arc.none_runs')]);
    rows1.push([]);
    rows1.push([arcLb_('arc.runs_note')]);
    arcWrite_(s1, rows1);
  }
  // Tổng kết điện nước: tiêu thụ từng tháng mỗi đồng hồ
  if (meterReady_()) {
    var s2 = arcSheet_(ss, 'Tổng kết điện nước · 水电汇总', null);
    if (s2.getLastRow() === 0) {
      var meters = readRows_('Meters').filter(function (m) { return !m.archived_at; })
        .sort(function (a, b) { return String(a.utility_type).localeCompare(String(b.utility_type)) || String(a.meter_code).localeCompare(String(b.meter_code)); });
      var byId = {};
      meters.forEach(function (m) { byId[m.meter_id] = m; });
      var W = windowHours_(), nowMs = nowEffMs_();
      var from = boundaryMs_(year + '-01-01'), to = boundaryMs_((Number(year) + 1) + '-01-01') + 2 * W * 3600000;
      var d = meterDataRange_(meters, from, to);
      var months = arcMonths_(year);
      var rows2 = [[arcLb_('arc.col.meter_code'), arcLb_('arc.col.meter'), arcLb_('arc.col.utility'), arcLb_('arc.col.parent'), arcLb_('arc.col.unit')]
        .concat(mh).concat([arcLb_('arc.col.year_total')])];
      var val = function (x) { return x.status === 'OK' ? x.consumption : (x.status === 'NO_READING' ? '' : '—'); };
      meters.forEach(function (m) {
        var r = [m.meter_code, [m.name_vi, m.name_zh].filter(Boolean).join(' · '), arcLb_('utility_type.' + m.utility_type),
          m.parent_meter_id && byId[m.parent_meter_id] ? byId[m.parent_meter_id].meter_code : '', m.unit || UTILITY_UNIT_[m.utility_type] || ''];
        var any = false;
        months.forEach(function (p) { var x = meterPeriod_(d, m, p[0], p[1], W, nowMs); if (x.status !== 'NO_READING') any = true; r.push(val(x)); });
        var y = meterPeriod_(d, m, year + '-01-01', year + '-12-31', W, nowMs);
        r.push(val(y));
        if (any || y.status !== 'NO_READING') rows2.push(r);
      });
      if (rows2.length === 1) rows2.push([arcLb_('arc.none_meters')]);
      rows2.push([]);
      rows2.push([arcLb_('arc.meter_note')]);
      arcWrite_(s2, rows2);
    }
  }
}

/* ---------------- Chạy theo bước ---------------- */

/** Chạy tiếp lượt lưu trữ đang dở trong ngân sách thời gian */
function arcAdvance_(budgetMs) {
  var run = arcRun_();
  if (!run || run.phase === 'DONE' || run.phase === 'FAILED') return run;
  var now = Date.now();
  if (Number(prop_(ARC_LEASE_PROP_) || 0) > now) return run; // lượt khác đang chạy
  setProp_(ARC_LEASE_PROP_, String(now + ARC_LEASE_MS_));
  var t0 = Date.now();
  try {
    while (run.phase !== 'DONE' && run.phase !== 'FAILED' && Date.now() - t0 < budgetMs) {
      if (run.phase === 'BACKUP') {
        var mf = backupDataRun_();
        run.backup_ref = mf.folder;
        if (mf.status !== 'VERIFIED') { run.phase = 'FAILED'; run.error = 'BACKUP_' + mf.status; break; }
        if (!run.file_id) { // lượt trước lỗi giữa chừng: dùng tiếp tệp đã có
          var ss = SpreadsheetApp.create(NAME_PREFIX + 'LuuTru_' + run.year);
          DriveApp.getFileById(ss.getId()).moveTo(arcFolder_());
          run.file_id = ss.getId();
        }
        // Từ đây ngày trước mốc không ghi / xem trong app được nữa (dữ liệu bắt đầu chuyển)
        withWriteLock_(function () {
          var st = readState_();
          if (String(stateGet_(st, 'archive_until', '')) < run.cutoff) stateWrite_(st, { archive_until: ['STRING', run.cutoff] }, run.by);
        });
        cache_().remove('sys:state');
        run.phase = 'SUMMARY';
      } else if (run.phase === 'SUMMARY') {
        arcSummary_(run, SpreadsheetApp.openById(run.file_id));
        run.phase = 'RUNS';
      } else {
        var name = ARC_TABLE_OF_[run.phase];
        var r = arcMoveChunk_(run, run.phase, SpreadsheetApp.openById(run.file_id));
        run.moved[name] = (run.moved[name] || 0) + r.moved;
        if (!r.more) run.phase = ARC_PHASES_[ARC_PHASES_.indexOf(run.phase) + 1];
        if (run.phase === 'DONE') arcFinish_(run);
      }
      arcSaveRun_(run);
    }
  } catch (e) {
    run.phase = 'FAILED';
    run.error = String(e && e.message || e).slice(0, 300);
  } finally {
    arcSaveRun_(run);
    delProp_(ARC_LEASE_PROP_);
  }
  return run;
}

/** Xong: sheet Thông tin, ghi danh sách năm đã lưu trữ, nhật ký */
function arcFinish_(run) {
  run.finished_at = isoVN_(now_());
  var ss = SpreadsheetApp.openById(run.file_id);
  var s = arcSheet_(ss, 'Thông tin · 信息', null);
  if (s.getLastRow() === 0) {
    var rows = [[arcLb_('arc.title'), String(run.year)], [arcLb_('arc.info.cutoff'), run.cutoff], [arcLb_('arc.info.started'), run.started_at],
      [arcLb_('arc.info.finished'), run.finished_at], [arcLb_('arc.info.by'), run.by_name || ''], [arcLb_('arc.info.backup'), run.backup_ref || ''],
      [arcLb_('arc.info.server'), SERVER_VERSION]];
    ARC_TABLES_.forEach(function (k) { rows.push([arcLb_('arc.info.moved') + ': ' + k, run.moved[k] || 0]); });
    arcWrite_(s, rows);
    try { ss.setActiveSheet(s); ss.moveActiveSheet(1); } catch (e) { /* thứ tự sheet không quan trọng */ }
  }
  withWriteLock_(function () {
    var st = readState_();
    var reg = arcRegistry_();
    reg[String(run.year)] = { year: run.year, file_id: run.file_id, at: run.finished_at, by: run.by, by_name: run.by_name || '', moved: run.moved, backup_ref: run.backup_ref || '' };
    stateWrite_(st, { archive_years: ['STRING', JSON.stringify(reg)] }, run.by);
    writeAudit_({ user_id: run.by, device_id: '', action: 'archive.done', entity_type: 'ARCHIVE', entity_id: String(run.year), before_json: null,
      after_json: { moved: run.moved, file_id: run.file_id }, operation_id: '', reason: '', auth_basis: 'ROLE_LEVEL:4' });
  });
}

function arcUrl_(id) { return id ? 'https://docs.google.com/spreadsheets/d/' + id + '/edit' : ''; }

function arcRunView_(run) {
  if (!run) return null;
  return { run_id: run.run_id, year: run.year, phase: run.phase, phases: ARC_PHASES_, moved: run.moved || {}, error: run.error || '',
    started_at: run.started_at, finished_at: run.finished_at || '', by_name: run.by_name || '', file_url: arcUrl_(run.file_id), backup_ref: run.backup_ref || '' };
}

/* ---------------- Actions ---------------- */

/** archive.view (C4): năm có thể lưu trữ (số dòng sẽ chuyển, tháng chưa in hồ sơ), các năm đã lưu trữ (link tệp), lượt đang chạy */
function archiveView_(ctx) {
  var reg = arcRegistry_();
  var today = todayVN_();
  var cur = Number(today.slice(0, 4));
  var years = [], first = true;
  for (var y = ARC_FIRST_YEAR_; y <= cur - 1; y++) {
    if (reg[String(y)]) continue;
    var allowedFrom = arcAllowedFrom_(y);
    var dossiers = [];
    try { dossiers = arcDossiers_(y); } catch (e) { dossiers = []; }
    years.push({ year: y, allowed: first && today >= allowedFrom, first: first, allowed_from: allowedFrom, cutoff: arcCutoff_(y), counts: first ? arcPlanCounts_(y) : null,
      dossier_count: dossiers.length, months_without_dossier: arcMonthsWithoutDossier_(y, dossiers) });
    first = false;
  }
  var nextYear = ARC_FIRST_YEAR_;
  while (reg[String(nextYear)]) nextYear++;
  var archives = Object.keys(reg).sort().reverse().map(function (k) {
    var x = reg[k];
    return { year: x.year, at: x.at, by_name: x.by_name, moved: x.moved, file_url: arcUrl_(x.file_id), backup_ref: x.backup_ref };
  });
  return { today: today, next_year: nextYear, next_allowed_from: arcAllowedFrom_(nextYear), keep_years: ARC_KEEP_YEARS_, archive_until: archiveUntil_(),
    years: years, archives: archives, run: arcRunView_(arcRun_()), tables: ARC_TABLES_ };
}

/** archive.start {year} (C4, PIN): kiểm năm, tạo lượt chạy (bước đầu: sao lưu); app gọi archive.step tới khi xong */
function archiveStart_(ctx) {
  var p = ctx.req.payload || {};
  var year = Number(p.year);
  var today = todayVN_();
  if (!Number.isInteger(year) || year < ARC_FIRST_YEAR_ || year >= Number(today.slice(0, 4))) throw validationError_([fieldError_('year', 'INVALID_VALUE')]);
  var reg = arcRegistry_();
  if (reg[String(year)]) throw validationError_([fieldError_('year', 'ARCHIVE_DONE')]);
  if (today < arcAllowedFrom_(year)) throw validationError_([fieldError_('year', 'ARCHIVE_TOO_EARLY')]);
  for (var y = ARC_FIRST_YEAR_; y < year; y++) if (!reg[String(y)]) throw validationError_([fieldError_('year', 'ARCHIVE_ORDER')]);
  var cur = arcRun_();
  if (cur && cur.phase !== 'DONE' && cur.phase !== 'FAILED') throw apiError_('SERVER_BUSY');
  var run = { run_id: uuid_(), year: year, cutoff: arcCutoff_(year), phase: 'BACKUP', started_at: isoVN_(now_()), by: ctx.user.user_id,
    by_name: (userDirectory_()[ctx.user.user_id] || {}).display_name || '', moved: {}, file_id: '' };
  // Lượt trước lỗi giữa chừng (đã có tệp lưu trữ cùng năm): dùng tiếp tệp đó, không chép trùng
  if (cur && cur.phase === 'FAILED' && Number(cur.year) === year && cur.file_id) { run.file_id = cur.file_id; run.moved = cur.moved || {}; }
  arcSaveRun_(run);
  withWriteLock_(function () {
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'archive.start', entity_type: 'ARCHIVE', entity_id: String(year), before_json: null,
      after_json: { cutoff: run.cutoff }, operation_id: ctx.req.operation_id || '', reason: '', auth_basis: authBasis_(ctx) });
  });
  return { run: arcRunView_(run) };
}

/** archive.step (C4): chạy tiếp ~20 giây (bước sao lưu có thể lâu hơn); trả trạng thái */
function archiveStep_(ctx) {
  if (!arcRun_()) throw apiError_('NOT_FOUND');
  var busy = Number(prop_(ARC_LEASE_PROP_) || 0) > Date.now(); // lượt khác đang chạy (sao lưu lâu, app mất phản hồi rồi hỏi lại)
  return { run: arcRunView_(busy ? arcRun_() : arcAdvance_(ARC_STEP_MS_)), busy: busy };
}
