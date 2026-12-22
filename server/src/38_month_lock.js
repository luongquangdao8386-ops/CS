/* 38_month_lock: Chốt tháng (d1.22, người dùng chốt 05/12/2026 — ISO kiểm giấy: in cả tập, ký xong thì khóa tháng).
 * Trưởng bộ phận trở lên chốt một tháng đã hết cho khu vực mình (người không gán khu vực chốt cả nhà máy, area_id '*') có PIN.
 * Tháng đã chốt: mọi thao tác ghi vào dữ liệu của tháng đó bị từ chối MONTH_LOCKED — lượt kiểm (cả bản offline gửi muộn), xử lý
 * Không đạt, lý do bỏ sót, xác nhận / bỏ xác nhận ngày, chỉ số điện nước (ghi, sửa, dời, hủy, nhập Excel), sự kiện đồng hồ.
 * Chốt khu vực cha thì khu vực con cũng chốt. Mở khóa: Trưởng bộ phận + PIN + lý do, giữ lịch sử (dòng chuyển UNLOCKED, không xóa) để
 * bản in lại ghi "Đã chốt ngày … · mở khóa ngày …". Cần schema 1.4.0 (sheet MonthLocks, chạy migrateSchema); chưa migrate thì không
 * khóa gì, chốt báo MIGRATE_REQUIRED.
 * Điện nước: chỉ số tính kỳ theo cả các số sau nó (tiêu thụ ngày D = số đầu ngày D+1 − số đầu ngày D, NEEDS_REVIEW, mốc gốc) nên
 * chỉ số ở thời điểm t bị khóa khi có tháng đã chốt từ tháng của t trở về sau (cùng khu vực đồng hồ).
 * Giữ nguyên tháng đã chốt (d1.33): xem "Ảnh chụp lúc chốt" bên dưới.
 * Tuần nối hai tháng, máy chuyển khu vực sau khi chốt / xác nhận (d1.49): xem hai mục cùng tên bên dưới. */

var MONTH_LOCK_SCHEMA_ = '1.4.0';

/** Máy chủ đã chạy migrateSchema có sheet MonthLocks (schema ≥ 1.4.0) */
function lockReady_(st) {
  try {
    var v = st ? stateGet_(st, 'schema_version', '') : sysStateCached_().schema_version;
    return cmpVersion_(v || '0', MONTH_LOCK_SCHEMA_) >= 0;
  } catch (e) { return false; }
}

/** Các dòng chốt đang hiệu lực (status LOCKED); [] khi chưa migrate */
function activeLocks_() {
  if (!lockReady_()) return [];
  return readRows_('MonthLocks').filter(function (l) { return !l.archived_at && l.status === 'LOCKED'; });
}

/** Khu vực và các khu vực cha (theo parent_area_id) — chốt khu vực cha thì khu vực con cũng chốt */
function areaChain_(areaId, areasById) {
  var out = [], seen = {}, x = String(areaId || '');
  while (x && !seen[x]) {
    seen[x] = true;
    out.push(x);
    var a = areasById[x];
    x = a ? String(a.parent_area_id || '') : '';
  }
  return out;
}

function areasById_() {
  var by = {};
  readRows_('Areas').forEach(function (a) { by[a.area_id] = a; });
  return by;
}

/** Dòng chốt phủ khu vực areaId trong số `locks` (ưu tiên '*'); null nếu không có */
function lockCovering_(locks, areaId, areasBy) {
  if (!locks.length) return null;
  var all = locks.filter(function (l) { return l.area_id === '*'; })[0];
  if (all) return all;
  var chain = areaChain_(areaId, areasBy || areasById_());
  return locks.filter(function (l) { return chain.indexOf(String(l.area_id)) >= 0; })[0] || null;
}

/** Tháng ym đã chốt cho khu vực areaId → dòng chốt, không thì null */
function monthLockOf_(ym, areaId, locks) {
  var ls = (locks || activeLocks_()).filter(function (l) { return l.ym === ym; });
  return ls.length ? lockCovering_(ls, areaId) : null;
}

/** Lỗi trường MONTH_LOCKED có tháng trong lời báo ("Tháng 11/2026 đã chốt…") */
function monthLockedErr_(field, ym, row) {
  if (arcIsArchived_(ym)) return yearArchivedErr_(field, ym, row); // năm đã lưu trữ (d1.29)
  var e = fieldError_(field, 'MONTH_LOCKED', row);
  var m = String(ym || '');
  var t = m.slice(5, 7) + '/' + m.slice(0, 4);
  e.message_vi = 'Tháng ' + t + ' đã chốt — không ghi, sửa được nữa. Cần sửa thì Trưởng bộ phận mở khóa tháng (Báo cáo → Hồ sơ tháng)';
  e.message_zh = m.slice(0, 4) + '年' + Number(m.slice(5, 7)) + '月已结账——不能再录入或修改。如需修改，请部门主管解锁该月（报表 → 月度档案）';
  e.ym = m;
  return e;
}

/**
 * Ném MONTH_LOCKED khi ngày làm việc workDate thuộc tháng đã chốt của khu vực areaId (lượt kiểm, bất thường, bỏ sót, xác nhận ngày).
 * archivedOk: không chặn năm đã lưu trữ (Không đạt chưa xử lý được giữ lại trong app để xử lý nốt, d1.49)
 */
function assertMonthOpen_(workDate, areaId, field, archivedOk) {
  if (!archivedOk) assertNotArchived_(workDate, field || 'work_date');
  var ym = String(workDate || '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) return;
  var l = monthLockOf_(ym, areaId);
  if (l) throw validationError_([monthLockedErr_(field || 'work_date', ym)]);
}

/* ---------------- Máy chuyển khu vực sau khi chốt / xác nhận (d1.49) ----------------
 * Khu vực máy lấy từ M&E nên đổi bất cứ lúc nào, còn dòng chốt / xác nhận ngày ghi theo khu vực. Lúc lấy danh sách từ M&E thấy máy đổi khu
 * vực thì ghi khu vực cũ vào các dòng bị ảnh hưởng:
 *  - MonthLocks.summary_json.mv = {machine_id: khu vực của máy trong tháng đó}: máy rời khu vực đã chốt thì tháng đó vẫn khóa, vẫn in
 *    trong hồ sơ khu vực cũ; máy vào khu vực đã chốt thì tháng đó vẫn theo khu vực cũ (chưa chốt thì vẫn ghi được).
 *  - DayConfirms.summary_json.mv = [machine_id]: ngày đã xác nhận ở khu vực cũ vẫn khóa sửa và in ✓ cho máy đó.
 * Đồng hồ đổi khu vực (meter.edit, nhập Excel) cũng ghi vào MonthLocks.summary_json.mv = {meter_id: khu vực cũ} (d1.51, meterMoveWrites_).
 * App có cùng quy tắc ở js/data.js (areaOfMonth, confirmCovers). */
var MOVE_CONFIRM_DAYS_ = 62;

/** Khu vực của máy trong tháng ym (tháng đã chốt lúc máy còn ở khu vực khác thì là khu vực đó). rows: các dòng MonthLocks đọc sẵn */
function macAreaYm_(mac, ym, rows) {
  var cur = String((mac && mac.area_id) || '');
  if (!mac) return cur;
  var a = mvAreaYm_(mac.machine_id, ym, rows || (lockReady_() ? readRows_('MonthLocks') : []));
  return a === null ? cur : a;
}

/** Khu vực đã ghi lại cho máy / đồng hồ `id` trong tháng ym (đổi khu vực sau khi tháng đó chốt); null khi không có */
function mvAreaYm_(id, ym, rows) {
  for (var i = 0; i < rows.length; i++) {
    var l = rows[i], mv = l.ym === ym && !l.archived_at && l.summary_json ? l.summary_json.mv : null;
    if (mv && mv[id] !== undefined) return String(mv[id]);
  }
  return null;
}

/** Khu vực của đồng hồ trong tháng ym (chuyển khu vực sau khi chốt: khu vực cũ) */
function meterAreaYm_(m, ym) {
  var a = lockReady_() ? mvAreaYm_(m.meter_id, ym, readRows_('MonthLocks')) : null;
  return a === null ? String(m.area_id || '') : a;
}

/** Bản sao của máy với khu vực trong tháng ym (cùng đối tượng khi không đổi) */
function macInYm_(mac, ym, rows) {
  var a = macAreaYm_(mac, ym, rows);
  return !mac || a === String(mac.area_id || '') ? mac : Object.assign({}, mac, { area_id: a });
}

/** Dòng xác nhận ngày c phủ máy macId đang ở khu vực areaId */
function confirmCovers_(c, areaId, macId) {
  if (c.area_id === '*' || c.area_id === areaId) return true;
  var mv = c.summary_json && c.summary_json.mv;
  return !!macId && Array.isArray(mv) && mv.indexOf(macId) >= 0;
}

/** Dòng ghi summary_json.mv mới (null khi vượt cỡ một ô Sheet: 50 000 ký tự) */
function mvWrite_(sheet, row, mv, nowIso) {
  var sj = Object.assign({}, row.summary_json && typeof row.summary_json === 'object' ? row.summary_json : {}, { mv: mv });
  if (JSON.stringify(sj).length > 49000) return null;
  var u = Object.assign({}, row, { summary_json: sj, record_version: (row.record_version || 0) + 1, updated_at: nowIso, updated_by: SYSTEM_USER });
  delete u.__row;
  return { sheet: sheet, mode: 'update', row: u };
}

/** Dòng MonthLocks cần ghi khi máy / đồng hồ đổi khu vực. moved: [{id (machine_id | meter_id), from, to}] */
function lockMoveWrites_(moved, areasBy, nowIso) {
  var out = [];
  var rows = lockReady_() ? readRows_('MonthLocks') : [];
  rows.forEach(function (l) {
    if (l.archived_at || l.status !== 'LOCKED' || l.area_id === '*' || arcIsArchived_(l.ym)) return;
    var mv = Object.assign({}, l.summary_json && l.summary_json.mv), n = 0;
    moved.forEach(function (x) {
      if (mvAreaYm_(x.id, l.ym, rows) !== null) return; // khu vực trong tháng này đã ghi ở lần chuyển trước
      if ((areaChain_(x.from, areasBy).indexOf(l.area_id) >= 0) === (areaChain_(x.to, areasBy).indexOf(l.area_id) >= 0)) return;
      mv[x.id] = x.from; n++;
    });
    var w = n ? mvWrite_('MonthLocks', l, mv, nowIso) : null;
    if (w) out.push(w);
  });
  return out;
}

/** Đồng hồ đổi khu vực (d1.51): moved [{id: meter_id, from, to}] → dòng MonthLocks cần ghi thêm */
function meterMoveWrites_(moved) {
  return moved.length ? lockMoveWrites_(moved, areasById_(), isoVN_(now_())) : [];
}

/** Dòng MonthLocks, DayConfirms cần ghi thêm khi các dòng Machines sắp ghi (writes) có máy đổi khu vực */
function areaMoveWrites_(writes) {
  var was = {}, moved = [];
  readRows_('Machines').forEach(function (m) { was[m.machine_id] = m; });
  writes.forEach(function (w) {
    if (w.sheet !== 'Machines' || w.mode !== 'update') return;
    var o = was[w.row.machine_id], a = String((o && o.area_id) || ''), b = String(w.row.area_id || '');
    if (o && a !== b) moved.push({ mac: o, from: a, to: b });
  });
  if (!moved.length) return [];
  var nowIso = isoVN_(now_());
  var out = lockMoveWrites_(moved.map(function (x) { return { id: x.mac.machine_id, from: x.from, to: x.to }; }), areasById_(), nowIso);
  var since = addDaysIso_(todayVN_(), -MOVE_CONFIRM_DAYS_);
  var confirms = readRowsWhere_('DayConfirms', ['work_date'], function (c) { return String(c.work_date) >= since; }).filter(function (c) { return !c.archived_at; });
  confirms.forEach(function (c) {
    if (c.area_id === '*') return;
    var old = (c.summary_json && c.summary_json.mv) || [];
    var add = moved.filter(function (x) { return c.area_id === x.from && old.indexOf(x.mac.machine_id) < 0; }).map(function (x) { return x.mac.machine_id; });
    var w = add.length ? mvWrite_('DayConfirms', c, old.concat(add), nowIso) : null;
    if (w) out.push(w);
  });
  return out;
}

/* ---------------- Tuần nối hai tháng (d1.49) ----------------
 * Lượt kiểm, bất thường, lý do của tuần nối hai tháng in ở cả hai tháng (d1.46) nhưng khóa theo tháng của ngày làm việc. Tháng kia đã chốt:
 * bản ghi có trước lúc chốt đã nằm trong bản đã ký → không sửa được (assertSpillOpen_); bản ghi sau lúc chốt không vào bản in lại của tháng
 * đó (frozenMonth_), chỉ in ở tháng còn mở. */

/** Tháng kia của kỳ tuần nối hai tháng ('' khi tuần nằm gọn trong một tháng hoặc không phải kỳ tuần) */
function spillYm_(r) {
  var wd = String((r && r.work_date) || '').slice(0, 10);
  if (!r || !/^\d{4}-W\d{2}$/.test(String(r.period_key || '')) || !isDateStr_(wd)) return '';
  var mon = addDaysIso_(wd, 1 - (new Date(wd + 'T00:00:00Z').getUTCDay() || 7));
  var a = mon.slice(0, 7), b = addDaysIso_(mon, 6).slice(0, 7);
  return a === b ? '' : (wd.slice(0, 7) === a ? b : a);
}

/** Sửa bản ghi đã có (lượt kiểm, lý do bỏ sót) của tuần nối hai tháng đã in trong tháng kia rồi chốt → ném MONTH_LOCKED của tháng đó */
function assertSpillOpen_(r, mac, field) {
  var ym = spillYm_(r);
  if (!ym || arcIsArchived_(ym)) return;
  var l = monthLockOf_(ym, macAreaYm_(mac, ym));
  if (l && String(r.created_at || '') <= String(l.locked_at || '')) throw validationError_([monthLockedErr_(field || 'work_date', ym)]);
}

/** Bản ghi của tháng đã chốt lúc `at` nhìn như lúc chốt: bỏ bản ghi tuần nối hai tháng thêm sau đó; xử lý sau đó coi như chưa xử lý */
function spillAt_(list, ym, at) {
  return (list || []).filter(function (r) { return String(r.work_date || '').slice(0, 7) === ym || String(r.created_at || '') <= at; }).map(function (r) {
    if (r.status !== 'RESOLVED' || String(r.work_date || '').slice(0, 7) === ym || String(r.resolved_at || '') <= at) return r;
    return Object.assign({}, r, { status: 'OPEN', resolution_vi: '', resolution_zh: '', resolved_by: '', resolved_at: '' });
  });
}

/** Dữ liệu chốt đọc sẵn để tra nhiều lần (nhập Excel, sửa nhiều chỉ số): mọi dòng MonthLocks, dòng đang chốt, cây khu vực */
function meterLocks_() {
  var rows = lockReady_() ? readRows_('MonthLocks') : [];
  var act = rows.filter(function (l) { return !l.archived_at && l.status === 'LOCKED'; });
  return { rows: rows, act: act, areasBy: act.length ? areasById_() : {} };
}

/** Các dòng đang chốt phủ đồng hồ m {meter_id, area_id}, theo khu vực của đồng hồ trong tháng đó (đổi khu vực sau khi chốt: khu vực cũ, d1.51) */
function meterLocksOf_(m, lc) {
  return lc.act.filter(function (l) {
    if (l.area_id === '*') return true;
    var a = mvAreaYm_(m.meter_id, l.ym, lc.rows);
    return areaChain_(a === null ? m.area_id : a, lc.areasBy).indexOf(String(l.area_id)) >= 0;
  });
}

/** Chỉ số đo trước mốc này thuộc tháng đã chốt của đồng hồ (ms: hết tháng chốt gần nhất); null khi chưa chốt tháng nào */
function meterLockedUntil_(m, lc) {
  var yms = meterLocksOf_(m, lc).map(function (l) { return String(l.ym); }).sort();
  if (!yms.length) return null;
  var y = Number(yms[yms.length - 1].slice(0, 4)), mo = Number(yms[yms.length - 1].slice(5, 7));
  return Date.UTC(y, mo, 1) - 7 * 3600000; // 00:00 giờ Việt Nam ngày 1 tháng sau
}

/** Tháng đã chốt sớm nhất ≥ tháng của thời điểm `at` phủ đồng hồ m {meter_id, area_id} (chỉ số, sự kiện đồng hồ); null nếu không có */
function meterLockAt_(at, m, lc) {
  var t = at ? parseTime_(at) : null;
  if (!t) return null;
  var ym = isoVN_(t).slice(0, 7);
  if (arcIsArchived_(isoVN_(t).slice(0, 10))) return { ym: ym, area_id: '*', status: 'ARCHIVED', archived: true }; // năm đã lưu trữ (d1.29)
  var hit = meterLocksOf_(m, lc).filter(function (l) { return String(l.ym) >= ym; }).sort(function (a, b) { return String(a.ym).localeCompare(String(b.ym)); });
  return hit[0] || null;
}

/** Ném MONTH_LOCKED khi chỉ số / sự kiện lúc `at` của đồng hồ m thuộc hoặc trước tháng đã chốt. lc: meterLocks_() */
function assertMeterOpen_(at, m, field, lc) {
  var l = meterLockAt_(at, m, lc);
  if (l) throw validationError_([monthLockedErr_(field, l.ym)]);
}

/**
 * Lịch sử chốt của tháng ym phủ khu vực areaId (mọi dòng kể cả đã mở khóa, cũ trước) — dòng "Bản chốt / mở khóa" trên bản in.
 * areaId '*' = chỉ dòng cả nhà máy; '' (máy không có khu vực) = dòng cả nhà máy. rows/areasBy: truyền sẵn khi gọi nhiều lần (hồ sơ tháng).
 */
function lockHistory_(ym, areaId, rows, areasBy) {
  if (!rows) rows = lockReady_() ? readRows_('MonthLocks') : [];
  rows = rows.filter(function (l) { return !l.archived_at && l.ym === ym; });
  if (!rows.length) return [];
  var chain = areaId && areaId !== '*' ? areaChain_(areaId, areasBy || areasById_()).concat(['*']) : ['*'];
  return rows.filter(function (l) { return chain.indexOf(String(l.area_id)) >= 0; })
    .sort(function (a, b) { return String(a.locked_at).localeCompare(String(b.locked_at)); });
}

/**
 * Dòng trạng thái chốt in trên bản in. hist = lockHistory_ (cũ trước). Trả null khi tháng chưa từng chốt, không thì
 * {full (trang mục lục hồ sơ), short (ô phải của phiếu từng máy), locked}:
 *  - đang chốt: "Bản chốt — chốt ngày 03/12/2026 (Nguyễn A)"; đã từng mở khóa thì "chốt lại ngày … ; đã mở khóa n lần, gần nhất …"
 *  - đang mở khóa: "Đã mở khóa ngày 05/12/2026 (Nguyễn B) — số liệu có thể khác bản đã ký (chốt ngày 03/12/2026)"
 */
function lockLine_(hist, dir) {
  if (!hist || !hist.length) return null;
  var nm = function (id) { var u = dir && dir[id]; return u ? u.display_name || u.employee_code || '' : ''; };
  var cur = hist.filter(function (l) { return l.status === 'LOCKED'; }).slice(-1)[0];
  var opened = hist.filter(function (l) { return l.status === 'UNLOCKED' && l.unlocked_at; })
    .sort(function (a, b) { return String(a.unlocked_at).localeCompare(String(b.unlocked_at)); });
  if (cur) {
    var v = { D: fmtDateVN_(cur.locked_at), B: nm(cur.locked_by) || '—' };
    var full = opened.length ? lab_('lock.line_relocked', Object.assign(v, { N: opened.length, U: fmtDateVN_(opened[opened.length - 1].unlocked_at) })) : lab_('lock.line_locked', v);
    return { locked: true, full: full, short: lab_('lock.short_locked', { D: fmtDateVN_(cur.locked_at) }) };
  }
  var last = opened[opened.length - 1] || hist[hist.length - 1];
  var u = { U: fmtDateVN_(last.unlocked_at || last.locked_at), B: nm(last.unlocked_by) || '—', D: fmtDateVN_(last.locked_at) };
  return { locked: false, full: lab_('lock.line_reopened', u), short: lab_('lock.short_reopened', { U: u.U }) };
}

/* ---------------- Ảnh chụp lúc chốt (d1.33) ----------------
 * Bản in của một tháng còn phụ thuộc những thứ sửa ở nơi khác: lịch ngày nghỉ, gán mẫu (đang tính kỳ hay đã ngừng, ngày bắt đầu — app tự
 * đặt lại khi gán lại / dùng lại mẫu, tiêu chuẩn riêng), mẫu (phiên bản hạng mục, tên, tần suất, ca, nghỉ theo lịch, mã biểu, đang dùng,
 * lịch bảo dưỡng). Lúc chốt, dòng chốt ghi lại những thứ đó cho tháng (summary_json.frz); bản in lại của tháng đang chốt (PDF một máy,
 * hồ sơ tháng, Bảng tháng qua check.month) dùng ảnh chụp → sửa mẫu, đổi ngày nghỉ hằng tuần, ngừng / gán lại máy sau khi chốt không làm
 * bản in khác bản đã ký, mà vẫn áp cho các tháng sau. Ngày lễ/Tết và ngày lịch bảo dưỡng nằm trong tháng đã chốt thì chặn hẳn
 * (MONTH_LOCKED): muốn sửa thì mở khóa tháng, sửa, in lại, chốt lại (ảnh chụp mới). Dòng chốt trước d1.33 không có ảnh chụp: như cũ.
 * Ảnh chụp không gửi xuống app khi đồng bộ (lockSlim_ — app chỉ biết có ảnh chụp: summary_json.fz) để bootstrap không nặng thêm.
 */
var LOCK_FRZ_MAX_ = 45000;

/**
 * Ảnh chụp của dòng chốt khu vực areaId ('*' = cả nhà máy) tháng ym: {v, cal, tpl, asg[, nov]}; null khi quá LOCK_FRZ_MAX_ ký tự.
 *  cal: {off_weekdays, off_dates_json (chỉ ngày trong tháng)}
 *  tpl: {template_id: {r revision, f frequency, s shifts, o off_days, a active, c form_code, n [name_vi, name_zh], p {item_key: [ngày KH trong tháng]}}}
 *  asg: {assignment_id: [start_date, on (gán + máy còn dùng lúc chốt: 1|0), overrides_json?]} — gán của máy thuộc khu vực
 *  sh: giờ ca lúc chốt (d1.49 — bớt ca sau đó không làm mất bảng của ca đó)
 *  ut: đồng hồ điện nước lúc chốt (d1.52, lockMeters_) — báo cáo điện nước, cân bằng tổng – nhánh của tháng (metersInYm_)
 */
function lockFreeze_(ym, areaId, areasBy, macs, asgs, tpls, runs, lockRows) {
  var macIn = {};
  macs.forEach(function (m) { if (areaId === '*' || areaChain_(m.area_id, areasBy).indexOf(areaId) >= 0) macIn[m.machine_id] = m; });
  var tplBy = {};
  tpls.forEach(function (t) { tplBy[t.template_id] = t; });
  var use = {}, asg = {};
  asgs.forEach(function (a) {
    var m = macIn[a.machine_id];
    if (!m || a.archived_at || !tplBy[a.template_id]) return;
    var on = a.active && m.active ? 1 : 0;
    asg[a.assignment_id] = a.overrides_json ? [String(a.start_date || ''), on, a.overrides_json] : [String(a.start_date || ''), on];
    use[a.template_id] = true;
  });
  runs.forEach(function (r) { if (macIn[r.machine_id]) use[r.template_id] = true; });
  var tpl = {};
  Object.keys(use).forEach(function (id) {
    var t = tplBy[id];
    if (!t) return;
    var plan = pmPlan_(t), p = {};
    Object.keys(plan).forEach(function (k) {
      var ds = plan[k].filter(function (d) { return d.slice(0, 7) === ym; });
      if (ds.length) p[k] = ds;
    });
    tpl[id] = { r: Number(t.revision) || 1, f: t.frequency, s: String(t.shifts || ''), o: t.off_days === true, a: !!t.active, c: String(t.form_code || ''),
      n: [String(t.name_vi || ''), String(t.name_zh || '')], p: p };
  });
  var wd = setting_('off_weekdays'), od = setting_('off_dates_json');
  var cal = {
    off_weekdays: wd === null || wd === undefined ? '' : String(wd),
    off_dates_json: (Array.isArray(od) ? od : []).filter(function (o) { return o && String(o.d).slice(0, 7) === ym; })
  };
  var frz = { v: 1, cal: cal, tpl: tpl, asg: asg, sh: shiftsCfg_().map(function (s) { return { no: Number(s.no), start: s.start, end: s.end }; }) };
  var ut = lockMeters_(ym, areaId, areasBy, lockRows || []);
  if (ut) frz.ut = ut;
  if (JSON.stringify(frz).length <= LOCK_FRZ_MAX_) return frz;
  delete frz.ut; // quá lớn: bỏ ảnh chụp đồng hồ trước (báo cáo điện nước theo đồng hồ hiện tại, như trước d1.52)
  if (JSON.stringify(frz).length <= LOCK_FRZ_MAX_) return frz;
  // Quá lớn: bỏ tiêu chuẩn riêng (bản in lại dùng tiêu chuẩn riêng hiện tại), vẫn quá thì không chụp (như trước d1.33)
  Object.keys(asg).forEach(function (k) { asg[k] = asg[k].slice(0, 2); });
  frz.nov = 1;
  return JSON.stringify(frz).length <= LOCK_FRZ_MAX_ ? frz : null;
}

/**
 * Đồng hồ thuộc khu vực areaId trong tháng ym lúc chốt: {w (cửa sổ chốt kỳ, giờ), tol {loại: ngưỡng chung %}, c (mã biểu mẫu),
 * mt: {meter_id: [đồng hồ tổng, ngưỡng riêng | null, đang dùng 1|0]}}; null khi không có đồng hồ
 */
function lockMeters_(ym, areaId, areasBy, lockRows) {
  if (!meterReady_()) return null;
  var mt = {}, n = 0;
  metersAll_().forEach(function (m) {
    var a = mvAreaYm_(m.meter_id, ym, lockRows);
    if (areaId !== '*' && areaChain_(a === null ? m.area_id : a, areasBy).indexOf(areaId) < 0) return;
    mt[m.meter_id] = [String(m.parent_meter_id || ''), lossTolNum_(m.loss_tol_pct), m.active === false ? 0 : 1];
    n++;
  });
  return n ? { w: windowHours_(), tol: lossTolCfg_(), c: trimStr_(setting_('utility_form_code')), mt: mt } : null;
}

/** Dòng chốt gửi xuống app: bỏ ảnh chụp (nặng), chỉ để dấu fz: 1 */
function lockSlim_(o) {
  if (!o || !o.summary_json || typeof o.summary_json !== 'object' || !o.summary_json.frz) return o;
  var sj = {};
  Object.keys(o.summary_json).forEach(function (k) { if (k !== 'frz') sj[k] = o.summary_json[k]; });
  sj.fz = 1;
  return Object.assign({}, o, { summary_json: sj });
}

/**
 * Dòng chốt có ảnh chụp dùng cho tháng ym của khu vực areaId: trong các dòng đang chốt phủ khu vực, dòng chốt sớm nhất (lần chốt đầu
 * = bản đã ký); null khi không có (tháng chưa chốt, đã mở khóa, chốt trước d1.33).
 */
function lockFrozenFor_(ym, areaId, locks, areasBy) {
  var ls = (locks || activeLocks_()).filter(function (l) { return l.ym === ym && l.summary_json && l.summary_json.frz; });
  if (!ls.length) return null;
  var chain = null;
  return ls.filter(function (l) {
    if (l.area_id === '*') return true;
    if (!chain) chain = areaChain_(areaId, areasBy || areasById_());
    return chain.indexOf(String(l.area_id)) >= 0;
  }).sort(function (a, b) { return String(a.locked_at).localeCompare(String(b.locked_at)); })[0] || null;
}

/**
 * Dữ liệu tháng của một máy (monthData_) theo ảnh chụp lúc chốt khi tháng đang chốt: mẫu, gán thay bằng bản lúc chốt; md.frz =
 * {cal (lịch nghỉ lúc chốt), shifts (giờ ca lúc chốt | null), lock_id, at, changed (mẫu đã đổi phiên bản sau khi chốt)}. Máy coi như còn dùng (cờ on của gán đã gồm máy
 * còn dùng lúc chốt). Gán tạo sau khi chốt: không tính tháng đó. Không có ảnh chụp: trả nguyên md.
 */
function frozenMonth_(md, locks, areasBy) {
  var l = lockFrozenFor_(md.ym, md.machine.area_id || '', locks, areasBy);
  if (!l) return md;
  var fz = l.summary_json.frz;
  var changed = [];
  var templates = md.templates.map(function (t) {
    var x = fz.tpl[t.template_id];
    if (!x) return t;
    if (Number(x.r) !== Number(t.revision)) changed.push(t.template_id);
    // Lịch bảo dưỡng: tháng đã chốt theo ảnh chụp, các tháng khác theo lịch hiện tại (thống kê đợt nối sang tháng sau)
    var plan = pmPlan_(t), items = {};
    Object.keys(plan).forEach(function (k) {
      var o = plan[k].filter(function (d) { return d.slice(0, 7) !== md.ym; });
      if (o.length) items[k] = o;
    });
    Object.keys(x.p || {}).forEach(function (k) { items[k] = (items[k] || []).concat(x.p[k]).sort(); });
    var n = Array.isArray(x.n) ? x.n : [];
    return Object.assign({}, t, { revision: x.r, frequency: x.f, shifts: x.s, off_days: x.o === true, active: !!x.a, form_code: x.c,
      name_vi: n[0] !== undefined ? n[0] : t.name_vi, name_zh: n[1] !== undefined ? n[1] : t.name_zh, plan_json: { v: 1, items: items } });
  });
  var assignments = md.assignments.map(function (a) {
    var x = fz.asg[a.assignment_id];
    if (!x) return Object.assign({}, a, { active: false });
    var o = Object.assign({}, a, { start_date: x[0], active: x[1] === 1 });
    if (!fz.nov) o.overrides_json = x[2] || null;
    return o;
  });
  var out = Object.assign({}, md, {
    machine: Object.assign({}, md.machine, { active: true }), templates: templates, assignments: assignments,
    frz: { cal: fz.cal, shifts: Array.isArray(fz.sh) && fz.sh.length ? fz.sh : null, lock_id: l.lock_id, at: l.locked_at, changed: changed }
  });
  ['runs', 'abnormals', 'missed'].forEach(function (k) { if (md[k]) out[k] = spillAt_(md[k], md.ym, String(l.locked_at || '')); });
  return out;
}

/* ---------------- Chặn sửa ngày của tháng đã chốt (d1.33) ---------------- */

/** Ngày đổi giữa hai danh sách (thêm, bỏ, đổi loại) — a, b: {ngày: giá trị} */
function changedDates_(a, b) {
  var out = [];
  Object.keys(a).concat(Object.keys(b)).forEach(function (d) {
    if (out.indexOf(d) < 0 && JSON.stringify(a[d]) !== JSON.stringify(b[d])) out.push(d);
  });
  return out.sort();
}

/** Tháng đã chốt (sớm nhất, chưa lưu trữ) trong các ngày `dates`; areas: khu vực cần xét (null = bất kỳ khu vực — lịch nghỉ chung) */
function lockedYmIn_(dates, areas) {
  var yms = [];
  dates.forEach(function (d) { var ym = String(d).slice(0, 7); if (yms.indexOf(ym) < 0 && !arcIsArchived_(ym)) yms.push(ym); });
  if (!yms.length) return '';
  var locks = activeLocks_().filter(function (l) { return yms.indexOf(l.ym) >= 0; });
  if (!locks.length) return '';
  var areasBy = areas ? areasById_() : null;
  yms.sort();
  for (var i = 0; i < yms.length; i++) {
    var ls = locks.filter(function (l) { return l.ym === yms[i]; });
    if (!ls.length) continue;
    if (!areas) return yms[i];
    if (areas.some(function (ar) { return !!lockCovering_(ls, ar, areasBy); })) return yms[i];
  }
  return '';
}

/** Lịch ngày nghỉ: thêm / bỏ / đổi loại một ngày lễ, Tết thuộc tháng đã chốt → ném MONTH_LOCKED (lịch nghỉ dùng chung mọi khu vực) */
function assertOffDatesOpen_(oldList, newList) {
  var m = function (list) {
    var o = {};
    (Array.isArray(list) ? list : []).forEach(function (x) { if (x && x.d) o[String(x.d)] = String(x.t || ''); });
    return o;
  };
  var ym = lockedYmIn_(changedDates_(m(oldList), m(newList)), null);
  if (ym) throw validationError_([monthLockedErr_('off_dates_json', ym)]);
}

/** Lịch bảo dưỡng của mẫu: ngày kế hoạch thêm / bỏ trong tháng đã chốt của khu vực có máy gán mẫu → ném MONTH_LOCKED */
function assertPlanOpen_(tpl, newPlan) {
  var a = pmPlan_(tpl), b = pmPlan_({ plan_json: newPlan });
  var dates = [];
  Object.keys(a).concat(Object.keys(b)).forEach(function (k) {
    var sa = a[k] || [], sb = b[k] || [];
    sa.forEach(function (d) { if (sb.indexOf(d) < 0) dates.push(d); });
    sb.forEach(function (d) { if (sa.indexOf(d) < 0) dates.push(d); });
  });
  if (!dates.length) return;
  var macArea = {};
  readRows_('Machines').forEach(function (m) { macArea[m.machine_id] = String(m.area_id || ''); });
  var areas = [];
  readRows_('Assignments').forEach(function (x) {
    if (x.template_id !== tpl.template_id || x.archived_at) return;
    var ar = macArea[x.machine_id] || '';
    if (areas.indexOf(ar) < 0) areas.push(ar);
  });
  if (!areas.length) return;
  var ym = lockedYmIn_(dates, areas);
  if (ym) throw validationError_([monthLockedErr_('plan_json', ym)]);
}

/* ---------------- Actions ---------------- */

function monthLockYm_(p) {
  var ym = trimStr_(p.ym);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw validationError_([fieldError_('ym', 'INVALID_VALUE')]);
  return ym;
}

function assertLockReady_() {
  if (!lockReady_()) throw validationError_([fieldError_('ym', 'MIGRATE_REQUIRED')]);
}

/**
 * month.lock {ym, area_ids?, dossier_code?} (C3, PIN) — chốt tháng đã hết. Mặc định khu vực của người chốt (không gán khu vực = cả nhà
 * máy '*'); người có khu vực chỉ chốt khu vực mình. Khu vực đã được dòng chốt khác phủ (cả nhà máy / khu vực cha) thì bỏ qua; không còn
 * khu vực nào → ALREADY_LOCKED. Ghi tóm tắt (lượt kiểm, Không đạt chưa xử lý trong tháng) và số hồ sơ đã in kèm.
 */
function monthLock_(ctx) {
  assertLockReady_();
  var p = ctx.req.payload || {};
  var ym = monthLockYm_(p);
  // Tháng hết khi ngày làm việc cuối tháng đã hết (vào ca đầu ngày 01): 02:00 ngày 01 ca 3 của ngày cuối tháng còn đang kiểm (d1.49)
  if (periodSpan_('MONTH', monthPeriods_('MONTH', ym)[0]).end > nowEffMs_()) throw validationError_([fieldError_('ym', 'MONTH_NOT_ENDED')]);
  var mine = userAreas_(ctx.user);
  var want = Array.isArray(p.area_ids) && p.area_ids.length ? p.area_ids.map(String) : (mine.length ? mine : ['*']);
  if (mine.length && want.some(function (a) { return a === '*' || mine.indexOf(a) < 0; })) throw apiError_('FORBIDDEN');
  var areasBy = areasById_();
  if (want.some(function (a) { return a !== '*' && !own_(areasBy, a); })) throw validationError_([fieldError_('area_ids', 'NOT_FOUND')]);
  var code = trimStr_(p.dossier_code).slice(0, 40);
  return executeWrite_(ctx, {
    entity_type: 'MONTH', entity_id: ym,
    build: function () {
      var lockRows = readRows_('MonthLocks');
      var have = lockRows.filter(function (l) { return !l.archived_at && l.status === 'LOCKED' && l.ym === ym; });
      var todo = want.filter(function (a) { return a === '*' ? !have.some(function (l) { return l.area_id === '*'; }) : !lockCovering_(have, a, areasBy); });
      if (!todo.length) throw validationError_([fieldError_('ym', 'ALREADY_LOCKED')]);
      var macArea = {};
      var macs = readRows_('Machines').map(function (m) { return macInYm_(m, ym, lockRows); }); // khu vực của máy trong tháng (d1.49)
      macs.forEach(function (m) { macArea[m.machine_id] = m.area_id; });
      var asgs = readRows_('Assignments'), tpls = readRows_('Templates');
      var inMonth = function (r) { return String(r.work_date || '').slice(0, 7) === ym && !r.archived_at; };
      var runs = readRowsWhere_('Runs', ['work_date'], inMonth).filter(inMonth);
      var abn = readRowsWhere_('Abnormals', ['work_date', 'status'], function (a) { return a.status === 'OPEN' && String(a.work_date || '').slice(0, 7) === ym; }).filter(inMonth);
      var nowIso = isoVN_(now_());
      var writes = todo.map(function (a) {
        var under = function (mid) { return a === '*' || areaChain_(macArea[mid], areasBy).indexOf(a) >= 0; };
        var summary = {
          runs: runs.filter(function (r) { return under(r.machine_id); }).length,
          open_fail: abn.filter(function (x) { return under(x.machine_id); }).length
        };
        // Ảnh chụp lúc chốt (d1.33): bản in lại của tháng giữ nguyên lịch nghỉ, gán máy, mẫu như bản đã ký
        var frz = lockFreeze_(ym, a, areasBy, macs, asgs, tpls, runs, lockRows);
        if (frz) summary.frz = frz; else summary.frz_skip = 'TOO_BIG';
        // Khu vực con đang có dòng chốt riêng: giữ nguyên (dòng mới phủ thêm), mở khóa khu vực cha không mở khu vực con đã chốt riêng
        return { sheet: 'MonthLocks', mode: 'insert', row: cNew_(ctx, {
          lock_id: uuid_(), ym: ym, area_id: a, status: 'LOCKED', locked_by: ctx.user.user_id, locked_at: nowIso, dossier_code: code,
          summary_json: summary, unlocked_by: '', unlocked_at: '', unlock_reason: ''
        }) };
      });
      return {
        writes: writes,
        result: { locks: writes.map(function (w) { return lockSlim_(projectRow_(ctx, w.row)); }) },
        audit: { entity_type: 'MONTH', entity_id: ym, before_json: null, after_json: { areas: todo, dossier_code: code, summary: writes.map(function (w) { return { runs: w.row.summary_json.runs, open_fail: w.row.summary_json.open_fail, frz: !!w.row.summary_json.frz }; }) } }
      };
    }
  });
}

/**
 * month.unlock {ym, area_ids, reason} (C3, PIN) — mở khóa tháng đã chốt (sửa sai sau khi đã in, ký). area_ids = khu vực của các dòng chốt
 * cần mở ('*' = cả nhà máy); người có khu vực chỉ mở khu vực mình (không mở '*'). Dòng chốt chuyển UNLOCKED (giữ lịch sử), lý do ghi
 * dòng và nhật ký. Sửa xong thì in lại và chốt lại.
 */
function monthUnlock_(ctx) {
  assertLockReady_();
  var p = ctx.req.payload || {};
  var ym = monthLockYm_(p);
  var reason = trimStr_(p.reason).slice(0, 300);
  var errs = [];
  if (!reason) errs.push(fieldError_('reason', 'REQUIRED'));
  if (!Array.isArray(p.area_ids) || !p.area_ids.length) errs.push(fieldError_('area_ids', 'REQUIRED'));
  if (errs.length) throw validationError_(errs);
  var want = p.area_ids.map(String);
  var mine = userAreas_(ctx.user);
  if (mine.length && want.some(function (a) { return a === '*' || mine.indexOf(a) < 0; })) throw apiError_('FORBIDDEN');
  return executeWrite_(ctx, {
    entity_type: 'MONTH', entity_id: ym,
    build: function () {
      var rows = readRows_('MonthLocks').filter(function (l) { return !l.archived_at && l.status === 'LOCKED' && l.ym === ym && want.indexOf(String(l.area_id)) >= 0; });
      if (!rows.length) throw validationError_([fieldError_('ym', 'NOT_LOCKED')]);
      var nowIso = isoVN_(now_());
      var writes = rows.map(function (l) {
        var row = Object.assign({}, l, { status: 'UNLOCKED', unlocked_by: ctx.user.user_id, unlocked_at: nowIso, unlock_reason: reason });
        delete row.__row;
        cUpdate_(ctx, row);
        return { sheet: 'MonthLocks', mode: 'update', row: row };
      });
      return {
        writes: writes,
        result: { locks: writes.map(function (w) { return lockSlim_(projectRow_(ctx, w.row)); }) },
        audit: { entity_type: 'MONTH', entity_id: ym, before_json: { areas: rows.map(function (l) { return l.area_id; }) }, after_json: { areas: [], reason: reason }, reason: reason }
      };
    }
  });
}
