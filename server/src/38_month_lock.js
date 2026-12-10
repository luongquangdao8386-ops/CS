/* 38_month_lock: Chốt tháng (d1.22, người dùng chốt 05/12/2026 — ISO kiểm giấy: in cả tập, ký xong thì khóa tháng).
 * Trưởng bộ phận trở lên chốt một tháng đã hết cho khu vực mình (người không gán khu vực chốt cả nhà máy, area_id '*') có PIN.
 * Tháng đã chốt: mọi thao tác ghi vào dữ liệu của tháng đó bị từ chối MONTH_LOCKED — lượt kiểm (cả bản offline gửi muộn), xử lý
 * Không đạt, lý do bỏ sót, xác nhận / bỏ xác nhận ngày, chỉ số điện nước (ghi, sửa, dời, hủy, nhập Excel), sự kiện đồng hồ.
 * Chốt khu vực cha thì khu vực con cũng chốt. Mở khóa: Trưởng bộ phận + PIN + lý do, giữ lịch sử (dòng chuyển UNLOCKED, không xóa) để
 * bản in lại ghi "Đã chốt ngày … · mở khóa ngày …". Cần schema 1.4.0 (sheet MonthLocks, chạy migrateSchema); chưa migrate thì không
 * khóa gì, chốt báo MIGRATE_REQUIRED.
 * Điện nước: chỉ số tính kỳ theo cả các số sau nó (tiêu thụ ngày D = số đầu ngày D+1 − số đầu ngày D, NEEDS_REVIEW, mốc gốc) nên
 * chỉ số ở thời điểm t bị khóa khi có tháng đã chốt từ tháng của t trở về sau (cùng khu vực đồng hồ). */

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

/** Ném MONTH_LOCKED khi ngày làm việc workDate thuộc tháng đã chốt của khu vực areaId (lượt kiểm, bất thường, bỏ sót, xác nhận ngày) */
function assertMonthOpen_(workDate, areaId, field) {
  assertNotArchived_(workDate, field || 'work_date');
  var ym = String(workDate || '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) return;
  var l = monthLockOf_(ym, areaId);
  if (l) throw validationError_([monthLockedErr_(field || 'work_date', ym)]);
}

/** Tháng đã chốt sớm nhất ≥ tháng của thời điểm `at` phủ khu vực đồng hồ (chỉ số, sự kiện đồng hồ); null nếu không có */
function meterLockAt_(at, areaId, locks, areasBy) {
  var t = at ? parseTime_(at) : null;
  if (!t) return null;
  var ym = isoVN_(t).slice(0, 7);
  if (arcIsArchived_(isoVN_(t).slice(0, 10))) return { ym: ym, area_id: '*', status: 'ARCHIVED', archived: true }; // năm đã lưu trữ (d1.29)
  var ls = (locks || activeLocks_()).filter(function (l) { return String(l.ym) >= ym; });
  if (!ls.length) return null;
  var chain = null;
  var hit = ls.filter(function (l) {
    if (l.area_id === '*') return true;
    if (!chain) chain = areaChain_(areaId, areasBy || areasById_());
    return chain.indexOf(String(l.area_id)) >= 0;
  }).sort(function (a, b) { return String(a.ym).localeCompare(String(b.ym)); });
  return hit[0] || null;
}

function assertMeterOpen_(at, areaId, field, row) {
  var l = meterLockAt_(at, areaId);
  if (l) throw validationError_([monthLockedErr_(field || 'measured_at', l.ym, row)]);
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
  if (ym >= todayVN_().slice(0, 7)) throw validationError_([fieldError_('ym', 'MONTH_NOT_ENDED')]);
  var mine = userAreas_(ctx.user);
  var want = Array.isArray(p.area_ids) && p.area_ids.length ? p.area_ids.map(String) : (mine.length ? mine : ['*']);
  if (mine.length && want.some(function (a) { return a === '*' || mine.indexOf(a) < 0; })) throw apiError_('FORBIDDEN');
  var areasBy = areasById_();
  if (want.some(function (a) { return a !== '*' && !areasBy[a]; })) throw validationError_([fieldError_('area_ids', 'NOT_FOUND')]);
  var code = trimStr_(p.dossier_code).slice(0, 40);
  return executeWrite_(ctx, {
    entity_type: 'MONTH', entity_id: ym,
    build: function () {
      var have = readRows_('MonthLocks').filter(function (l) { return !l.archived_at && l.status === 'LOCKED' && l.ym === ym; });
      var todo = want.filter(function (a) { return a === '*' ? !have.some(function (l) { return l.area_id === '*'; }) : !lockCovering_(have, a, areasBy); });
      if (!todo.length) throw validationError_([fieldError_('ym', 'ALREADY_LOCKED')]);
      var macArea = {};
      readRows_('Machines').forEach(function (m) { macArea[m.machine_id] = m.area_id; });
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
        // Khu vực con đang có dòng chốt riêng: giữ nguyên (dòng mới phủ thêm), mở khóa khu vực cha không mở khu vực con đã chốt riêng
        return { sheet: 'MonthLocks', mode: 'insert', row: cNew_(ctx, {
          lock_id: uuid_(), ym: ym, area_id: a, status: 'LOCKED', locked_by: ctx.user.user_id, locked_at: nowIso, dossier_code: code,
          summary_json: summary, unlocked_by: '', unlocked_at: '', unlock_reason: ''
        }) };
      });
      return {
        writes: writes,
        result: { locks: writes.map(function (w) { return projectRow_(ctx, w.row); }) },
        audit: { entity_type: 'MONTH', entity_id: ym, before_json: null, after_json: { areas: todo, dossier_code: code, summary: writes.map(function (w) { return w.row.summary_json; }) } }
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
        result: { locks: writes.map(function (w) { return projectRow_(ctx, w.row); }) },
        audit: { entity_type: 'MONTH', entity_id: ym, before_json: { areas: rows.map(function (l) { return l.area_id; }) }, after_json: { areas: [], reason: reason }, reason: reason }
      };
    }
  });
}
