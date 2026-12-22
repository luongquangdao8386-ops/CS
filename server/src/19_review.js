/* 19_review: việc của Trưởng bộ phận — xử lý mục Không đạt, ghi lý do máy bỏ sót, xác nhận ngày (khóa sửa lượt kiểm ngày đó) */

/** abnormal.resolve {abnormal_id, resolution_vi|resolution_zh} — đánh dấu Đã xử lý kèm cách xử lý */
function abnormalResolve_(ctx) {
  var p = ctx.req.payload || {};
  var cur = isUuidV4_(p.abnormal_id) ? findOne_('Abnormals', 'abnormal_id', p.abnormal_id) : null;
  if (!cur) throw apiError_('NOT_FOUND');
  assertMachineArea_(ctx, findOne_('Machines', 'machine_id', cur.machine_id));
  var errs = [];
  requireOneLang_(errs, p, null, 'resolution');
  if (errs.length) throw validationError_(errs);
  var tr = applyTranslations_('Abnormals', ['resolution'], p, cur);
  return executeWrite_(ctx, {
    entity_type: 'ABNORMAL', entity_id: p.abnormal_id,
    build: function () {
      var now = findOne_('Abnormals', 'abnormal_id', p.abnormal_id);
      assertVersion_(ctx, now, 'ABNORMAL', 'Abnormals');
      if (now.status !== 'OPEN') throw validationError_([fieldError_('status', 'STATUS_INVALID')]);
      // Năm đã lưu trữ (d1.49): lượt còn Không đạt chưa xử lý được giữ lại trong app để xử lý nốt
      assertMonthOpen_(now.work_date, macAreaYm_(findOne_('Machines', 'machine_id', now.machine_id), String(now.work_date).slice(0, 7)), 'work_date', true);
      var row = Object.assign({}, now, tr.values, { status: 'RESOLVED', resolved_by: ctx.user.user_id, resolved_at: isoVN_(now_()), i18n_meta: tr.meta });
      delete row.__row;
      cUpdate_(ctx, row);
      return {
        writes: [{ sheet: 'Abnormals', mode: 'update', row: row }],
        result: { abnormal: projectRow_(ctx, row), record_version: row.record_version }, record_version: row.record_version,
        audit: { entity_type: 'ABNORMAL', entity_id: p.abnormal_id, before_json: { status: 'OPEN' }, after_json: { status: 'RESOLVED', resolution_vi: row.resolution_vi } }
      };
    }
  });
}

/** missed.reason {missed_id, assignment_id, work_date, shift, reason_vi|reason_zh} — lý do máy bỏ sót một kỳ */
function missedReason_(ctx) {
  var p = ctx.req.payload || {};
  if (!isUuidV4_(p.missed_id)) throw validationError_([fieldError_('missed_id', 'ID_INVALID')]);
  var cur = findOne_('MissedReasons', 'missed_id', p.missed_id);
  var asg = findOne_('Assignments', 'assignment_id', cur ? cur.assignment_id : p.assignment_id);
  var tpl = asg ? findOne_('Templates', 'template_id', asg.template_id) : null;
  if (!asg || !tpl) throw validationError_([fieldError_('assignment_id', 'NOT_ASSIGNED')]);
  assertMachineArea_(ctx, findOne_('Machines', 'machine_id', asg.machine_id));
  var wd = cur ? cur.work_date : trimStr_(p.work_date);
  var shift = cur ? String(cur.shift || '') : (tpl.frequency === 'SHIFT' ? trimStr_(p.shift) : '');
  var errs = [];
  requireOneLang_(errs, p, null, 'reason');
  if (!isDateStr_(wd) || wd > todayVN_()) errs.push(fieldError_('work_date', 'PERIOD_INVALID'));
  if (!cur && tpl.frequency === 'SHIFT' && tplShifts_(tpl).indexOf(shift) < 0) errs.push(fieldError_('shift', 'PERIOD_INVALID'));
  if (errs.length) throw validationError_(errs);
  var periodKey = periodKey_(tpl.frequency, wd, shift);
  var tr = applyTranslations_('MissedReasons', ['reason'], p, cur);
  return executeWrite_(ctx, {
    entity_type: 'MISSED', entity_id: p.missed_id,
    build: function () {
      var mac = findOne_('Machines', 'machine_id', asg.machine_id);
      assertMonthOpen_(wd, macAreaYm_(mac, wd.slice(0, 7)), 'work_date');
      var now = findOne_('MissedReasons', 'missed_id', p.missed_id);
      if (now) { assertVersion_(ctx, now, 'MISSED', 'MissedReasons'); assertSpillOpen_(now, mac, 'work_date'); }
      else {
        var hasRun = findAllWhere2_('Runs', 'period_key', periodKey, 'assignment_id', asg.assignment_id).some(function (r) { return !r.archived_at; });
        if (hasRun) throw validationError_([fieldError_('period_key', 'STATUS_INVALID')]);
        // Mỗi kỳ một lý do (d1.46): người khác đã ghi trước → trả lý do đó để app hiện, không thêm dòng thứ hai
        var dup = findAllWhere2_('MissedReasons', 'period_key', periodKey, 'assignment_id', asg.assignment_id).filter(function (r) { return !r.archived_at; })[0];
        if (dup) throw apiError_('VALIDATION_ERROR', { existing: projectRow_(ctx, dup) }, [fieldError_('period_key', 'MISSED_EXISTS')]);
      }
      var row = Object.assign({}, now || {}, tr.values, {
        missed_id: p.missed_id, assignment_id: asg.assignment_id, machine_id: asg.machine_id, template_id: asg.template_id,
        period_key: periodKey, work_date: wd, shift: shift, recorded_by: ctx.user.user_id, recorded_at: isoVN_(now_()), i18n_meta: tr.meta
      });
      delete row.__row;
      if (now) cUpdate_(ctx, row); else cNew_(ctx, row);
      return {
        writes: [{ sheet: 'MissedReasons', mode: now ? 'update' : 'insert', row: row }],
        result: { missed: projectRow_(ctx, row), record_version: row.record_version }, record_version: row.record_version,
        audit: { entity_type: 'MISSED', entity_id: p.missed_id, before_json: null, after_json: { period_key: periodKey, machine_id: asg.machine_id, reason_vi: row.reason_vi } }
      };
    }
  });
}

/** Xác nhận / bỏ xác nhận ngày của tháng đã chốt (d1.22) → MONTH_LOCKED; '*' (cả ngày) bị chặn khi có khu vực nào đã chốt tháng */
function dayMonthOpen_(wd, areaIds) {
  var ym = String(wd).slice(0, 7);
  assertNotArchived_(wd, 'work_date');
  var locks = activeLocks_().filter(function (l) { return l.ym === ym; });
  if (!locks.length) return;
  areaIds.forEach(function (a) {
    if (a === '*' || monthLockOf_(ym, a, locks)) throw validationError_([monthLockedErr_('work_date', ym)]);
  });
}

/** Khu vực xác nhận được khi một phần đã chốt tháng: bỏ khu vực đã chốt; '*' → các khu vực còn mở có máy đang dùng hoặc có lượt kiểm ngày đó. Không còn khu vực nào thì trả nguyên */
function dayOpenAreas_(ym, want, macs, macArea, runs) {
  var locks = activeLocks_().filter(function (l) { return l.ym === ym; });
  if (!locks.length) return want;
  var areasBy = areasById_(), list = want;
  if (want.indexOf('*') >= 0) {
    list = [];
    var ran = {};
    runs.forEach(function (r) { ran[r.machine_id] = true; });
    macs.forEach(function (m) { var a = String(macArea[m.machine_id] || ''); if ((m.active || ran[m.machine_id]) && list.indexOf(a) < 0) list.push(a); });
  }
  var open = list.filter(function (a) { return !lockCovering_(locks, a, areasBy); });
  return open.length ? open.sort() : want;
}

/**
 * day.confirm {work_date, area_ids?} (nhập lại PIN) — Trưởng bộ phận xác nhận ngày cho khu vực mình phụ trách.
 * Người không gán khu vực xác nhận cho mọi khu vực (area_id = '*'). Ngày đã xác nhận: lượt kiểm ngày đó khóa sửa.
 * Không chỉ rõ khu vực mà một phần đã chốt tháng (d1.49): xác nhận các khu vực còn lại — trước đây cả ngày bị chặn, việc nằm mãi ở Chờ xử lý.
 */
function dayConfirm_(ctx) {
  var p = ctx.req.payload || {};
  var wd = trimStr_(p.work_date);
  if (!isDateStr_(wd)) throw validationError_([fieldError_('work_date', 'INVALID_DATE')]);
  if (wd > todayVN_()) throw validationError_([fieldError_('work_date', 'FUTURE_DATE')]);
  var mine = userAreas_(ctx.user);
  var given = Array.isArray(p.area_ids) && p.area_ids.length > 0;
  var want = given ? p.area_ids.map(String) : (mine.length ? mine : ['*']);
  if (mine.length && want.some(function (a) { return mine.indexOf(a) < 0; })) throw apiError_('FORBIDDEN');
  // Khu vực gửi đích danh phải có thật (kể cả đã ngừng dùng), như month.lock (d1.53)
  if (given) {
    var known = {};
    readRows_('Areas').forEach(function (a) { known[a.area_id] = true; });
    if (want.some(function (a) { return a !== '*' && !own_(known, a); })) throw validationError_([fieldError_('area_ids', 'NOT_FOUND')]);
  }
  return executeWrite_(ctx, {
    entity_type: 'DAY', entity_id: wd,
    build: function () {
      var have = findAll_('DayConfirms', 'work_date', wd).filter(function (c) { return !c.archived_at; });
      var macArea = {}, ym = wd.slice(0, 7), lockRows = lockReady_() ? readRows_('MonthLocks') : [];
      var macs = readRows_('Machines');
      macs.forEach(function (m) { macArea[m.machine_id] = macAreaYm_(m, ym, lockRows); });
      var runs = findAll_('Runs', 'work_date', wd).filter(function (r) { return !r.archived_at; });
      var ask = given ? want : dayOpenAreas_(ym, want, macs, macArea, runs);
      var todo = ask.filter(function (a) { return !have.some(function (c) { return c.area_id === a || c.area_id === '*'; }); });
      if (!todo.length) throw validationError_([fieldError_('work_date', 'ALREADY_CONFIRMED')]);
      dayMonthOpen_(wd, todo);
      var writes = todo.map(function (a) {
        var rs = runs.filter(function (r) { return a === '*' || macArea[r.machine_id] === a; });
        var summary = {
          runs: rs.length, done: rs.filter(function (r) { return r.status === 'DONE'; }).length,
          fail_items: rs.reduce(function (s, r) { return s + (r.fail_count || 0); }, 0),
          warn_items: rs.reduce(function (s, r) { return s + (r.warn_count || 0); }, 0)
        };
        return { sheet: 'DayConfirms', mode: 'insert', row: cNew_(ctx, { confirm_id: uuid_(), work_date: wd, area_id: a, confirmed_by: ctx.user.user_id, confirmed_at: isoVN_(now_()), summary_json: summary }) };
      });
      return {
        writes: writes,
        result: { confirms: writes.map(function (w) { return projectRow_(ctx, w.row); }) },
        audit: { entity_type: 'DAY', entity_id: wd, before_json: null, after_json: { areas: todo } }
      };
    }
  });
}

/**
 * day.unconfirm {work_date, area_ids, reason} (nhập lại PIN) — Trưởng bộ phận bỏ xác nhận ngày (d1.19, người dùng báo 07/12/2026:
 * xác nhận ngày khi còn máy chưa kiểm thì máy đó không kiểm được nữa). area_ids = khu vực của các dòng xác nhận cần bỏ ('*' = cả ngày);
 * người có khu vực phụ trách chỉ bỏ được khu vực của mình (không bỏ được '*'). Dòng xác nhận lưu trữ (archived_at), lý do ghi nhật ký.
 */
function dayUnconfirm_(ctx) {
  var p = ctx.req.payload || {};
  var wd = trimStr_(p.work_date);
  var reason = trimStr_(p.reason).slice(0, 300);
  var errs = [];
  if (!isDateStr_(wd)) errs.push(fieldError_('work_date', 'INVALID_DATE'));
  if (!reason) errs.push(fieldError_('reason', 'REQUIRED'));
  if (!Array.isArray(p.area_ids) || !p.area_ids.length) errs.push(fieldError_('area_ids', 'REQUIRED'));
  if (errs.length) throw validationError_(errs);
  var want = p.area_ids.map(String);
  var mine = userAreas_(ctx.user);
  if (mine.length && want.some(function (a) { return a === '*' || mine.indexOf(a) < 0; })) throw apiError_('FORBIDDEN');
  return executeWrite_(ctx, {
    entity_type: 'DAY', entity_id: wd,
    build: function () {
      var rows = findAll_('DayConfirms', 'work_date', wd).filter(function (c) { return !c.archived_at && want.indexOf(String(c.area_id)) >= 0; });
      if (!rows.length) throw validationError_([fieldError_('work_date', 'NOT_CONFIRMED')]);
      dayMonthOpen_(wd, rows.map(function (c) { return String(c.area_id); }));
      var nowIso = isoVN_(now_());
      var writes = rows.map(function (c) {
        var row = Object.assign({}, c, { archived_at: nowIso });
        delete row.__row;
        cUpdate_(ctx, row);
        return { sheet: 'DayConfirms', mode: 'update', row: row };
      });
      return {
        writes: writes,
        result: { removed: rows.map(function (c) { return c.confirm_id; }) },
        audit: { entity_type: 'DAY', entity_id: wd, before_json: { areas: rows.map(function (c) { return c.area_id; }) }, after_json: { areas: [], reason: reason } }
      };
    }
  });
}
