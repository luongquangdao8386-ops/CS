/* 41_pm: Bảo dưỡng định kỳ trong biểu (d1.25 — "Checksheet – Bảo dưỡng trong biểu").
 * Việc bảo dưỡng là hạng mục của CHÍNH biểu KB của máy (TemplateItems.cycle W/M/Q/H/Y), như phần "Bảo dưỡng định kỳ" của biểu giấy;
 * lịch theo Kế hoạch năm ở Templates.plan_json {v:1, items:{item_key:[ngày…]}}. Phiếu ngày có lịch hiện thêm phần "Bảo dưỡng hôm nay";
 * chưa làm thì các ngày sau hiện "quá hạn" (17_judge pmDueAt_). Báo cáo Kế hoạch – Thực hiện cả năm đọc Runs.pm_json (schema 1.5.0).
 * - template.pmApply {keys}: thêm phần bảo dưỡng (40_pm_data) vào các mẫu KB đã tạo — không đụng hạng mục/chữ người dùng đã sửa;
 * - template.edit nhận plan_json (sửa lịch ở app);
 * - pm.report {year, area_id?, template_id?}: kế hoạch – thực hiện. */

var PM_CHOICES_ = function () { return FORM_SYM_CHOICES_.filter(function (c) { return c.code !== 'STOP'; }).map(function (c) { return Object.assign({}, c); }); };

/** Đã chạy migrateSchema 1.5.0: Runs có cột pm_json */
function pmMigrated_() { return hdr_('Runs').cols.indexOf('pm_json') >= 0; }

/** item_key cố định của việc bảo dưỡng số `no` trong biểu `key` (thêm lại không trùng, lịch gắn đúng hạng mục) */
function pmItemKey_(key, no) { return isoUuid_(key + '#PM' + no); }

/** Hạng mục bảo dưỡng của một biểu (định nghĩa như bộ mẫu: tên, tiêu chuẩn chữ, ký hiệu, cách làm, chu kỳ, item_key cố định) */
function formPmItems_(key) {
  return (FORM_PM_[key] || []).map(function (d) {
    return {
      item_key: pmItemKey_(key, d.no), pm_no: d.no, group_key: 'OTHER', name_vi: d.name_vi, name_zh: d.name_zh, input_type: 'CHOICE', std_type: 'NONE',
      std_text_vi: d.std_vi, std_text_zh: d.std_zh, how_vi: d.how_vi || '', how_zh: d.how_zh || '', required: false, cycle: d.cycle,
      choices_json: PM_CHOICES_()
    };
  });
}

/** Lịch bảo dưỡng của biểu theo Kế hoạch năm: {item_key: ['2027-01-08', …]} */
function formPmPlan_(key) {
  var out = {};
  (FORM_PM_[key] || []).forEach(function (d) {
    out[pmItemKey_(key, d.no)] = String(d.d || '').split(',').filter(String).map(function (md) { return FORM_PM_YEAR_ + '-' + md.slice(0, 2) + '-' + md.slice(2, 4); });
  });
  return out;
}

/**
 * Chuẩn hóa lịch gửi lên (template.edit): {v:1, items:{item_key:[ngày]}} chỉ giữ hạng mục bảo dưỡng của mẫu (pmKeys), ngày hợp lệ,
 * không trùng, ≤ PM_PLAN_MAX_DATES_ mỗi hạng mục. errs nhận lỗi trường plan_json.
 */
function normPlanJson_(raw, pmKeys, errs) {
  var p = raw;
  if (typeof p === 'string') { try { p = p ? JSON.parse(p) : null; } catch (e) { p = null; errs.push(fieldError_('plan_json', 'INVALID_VALUE')); } }
  var items = p && typeof p === 'object' && p.items && typeof p.items === 'object' ? p.items : {};
  var out = {};
  Object.keys(items).forEach(function (k) {
    if (pmKeys.indexOf(k) < 0) return;
    var list = Array.isArray(items[k]) ? items[k] : [];
    var a = [];
    list.forEach(function (d) {
      d = String(d);
      if (!isDateStr_(d) || d < '2020-01-01' || d > '2100-12-31') { errs.push(fieldError_('plan_json', 'INVALID_VALUE')); return; }
      if (a.indexOf(d) < 0) a.push(d);
    });
    if (a.length > PM_PLAN_MAX_DATES_) errs.push(fieldError_('plan_json', 'PLAN_TOO_MANY'));
    a.sort();
    if (a.length) out[k] = a;
  });
  return { v: 1, items: out };
}

/** Ngày hẹn của mẫu theo tuần (d1.62): plan_json.week_day 1 = Thứ Hai … 7 = Chủ nhật; 0 = chưa đặt (coi như Thứ Hai). Như tplWeekDay (js/judge.js) */
function tplWeekDay_(tpl) {
  var p = tpl ? tpl.plan_json : null;
  if (typeof p === 'string') { try { p = p ? JSON.parse(p) : null; } catch (e) { p = null; } }
  var n = p && typeof p === 'object' ? Number(p.week_day) : 0;
  return Math.floor(n) === n && n >= 1 && n <= 7 ? n : 0;
}

/** plan_json giữ nguyên lịch bảo dưỡng, đặt lại ngày hẹn trong tuần (0 = bỏ) */
function planWeekDay_(plan, day) {
  var out = { v: 1, items: pmPlan_({ plan_json: plan }) };
  if (day) out.week_day = day;
  return out;
}

/** Lịch hiện có chỉ giữ hạng mục bảo dưỡng còn trong danh sách (sửa mẫu bỏ hạng mục → bỏ lịch của nó) */
function planKeep_(plan, items) {
  var keys = items.filter(isPmItem_).map(function (it) { return it.item_key; });
  var cur = pmPlan_({ plan_json: plan });
  var out = {};
  keys.forEach(function (k) { if (cur[k]) out[k] = cur[k]; });
  return { v: 1, items: out };
}

/**
 * template.pmApply {keys: ['KB-01', …]} — Trưởng bộ phận/Quản trị, PIN. Thêm phần bảo dưỡng định kỳ (các mục "Làm ở = Checksheet"
 * của Kế hoạch năm) vào mẫu KB đã tạo: hạng mục bảo dưỡng chưa có thì thêm cuối mẫu (phiên bản mới, item_key cố định; hạng mục và chữ
 * người dùng đã sửa giữ nguyên); lịch của hạng mục chưa có lịch thì điền theo KH năm (lịch người dùng đã sửa giữ nguyên).
 */
function templatePmApply_(ctx) {
  var p = ctx.req.payload || {};
  var keys = Array.isArray(p.keys) ? p.keys.map(String) : [];
  keys = keys.filter(function (k) { return !!FORM_PM_[k]; });
  if (!keys.length) throw validationError_([fieldError_('keys', 'REQUIRED')]);
  if (!formMigrated_()) throw validationError_([fieldError_('keys', 'MIGRATE_REQUIRED')]);
  var nowIso = isoVN_(now_());
  return executeWrite_(ctx, {
    entity_type: 'TEMPLATE', entity_id: '',
    build: function () {
      var writes = [], updated = [], skipped = [];
      keys.forEach(function (k) {
        var id = isoUuid_(k);
        var tpl = findOne_('Templates', 'template_id', id);
        if (!tpl || tpl.archived_at) { skipped.push(k); return; }
        var items = templateItems_(id, tpl.revision);
        var have = {};
        items.forEach(function (it) { have[it.item_key] = true; });
        var defs = formPmItems_(k);
        var add = defs.filter(function (d) { return !have[d.item_key]; });
        if (items.length + add.length > MAX_TEMPLATE_ITEMS_) throw validationError_([fieldError_('keys', 'ITEMS_REQUIRED')]);
        var plan = pmPlan_(tpl), def = formPmPlan_(k), planAdd = 0;
        defs.forEach(function (d) { if (!plan[d.item_key] && def[d.item_key] && (have[d.item_key] || add.indexOf(d) >= 0)) { plan[d.item_key] = def[d.item_key]; planAdd++; } });
        if (!add.length && !planAdd) { skipped.push(k); return; }
        var row = Object.assign({}, tpl, { plan_json: planWeekDay_({ v: 1, items: plan }, tplWeekDay_(tpl)) });
        delete row.__row;
        if (add.length) row.revision = Number(tpl.revision || 1) + 1;
        cUpdate_(ctx, row);
        writes.push({ sheet: 'Templates', mode: 'update', row: row });
        if (add.length) {
          var human = function (fields) { var m = {}; fields.forEach(function (f) { m[f] = { src: 'vi', state: 'HUMAN', at: nowIso }; }); return m; };
          items.forEach(function (ci) {
            var r = Object.assign({}, ci, { template_item_id: uuid_(), template_id: id, revision: row.revision });
            delete r.__row;
            writes.push({ sheet: 'TemplateItems', mode: 'insert', row: cNew_(ctx, r) });
          });
          add.forEach(function (d, i) {
            var errs = [];
            var std = normStd_(d, errs, 'pm.');
            if (errs.length) throw apiError_('INTERNAL_ERROR', 'PM ' + k + ' #' + d.pm_no + ' ' + errs[0].code);
            var r = Object.assign(std, {
              template_item_id: uuid_(), template_id: id, revision: row.revision, item_key: d.item_key, step_no: items.length + i + 1, library_item_id: '',
              group_key: d.group_key, name_vi: d.name_vi, name_zh: d.name_zh, std_text_vi: d.std_text_vi, std_text_zh: d.std_text_zh,
              how_vi: d.how_vi, how_zh: d.how_zh, cycle: d.cycle, required: false, photo_on_fail: false,
              i18n_meta: human(d.how_vi || d.how_zh ? ['name', 'std_text', 'how'] : ['name', 'std_text'])
            });
            writes.push({ sheet: 'TemplateItems', mode: 'insert', row: cNew_(ctx, r) });
          });
        }
        updated.push({ key: k, template_id: id, template_code: tpl.template_code, revision: row.revision, items: add.length, plans: planAdd });
      });
      if (!updated.length) throw validationError_([fieldError_('keys', 'ISO_NOTHING_TO_UPDATE')]);
      return {
        writes: writes, noReplay: true,
        result: { updated: updated, skipped: skipped },
        audit: { entity_type: 'TEMPLATE', entity_id: '', after_json: { pm_applied: updated.map(function (u) { return u.key + '=' + u.template_code + ' r' + u.revision + ' +' + u.items + ' lịch ' + u.plans; }), skipped: skipped } }
      };
    }
  });
}

/**
 * pm.report {year, area_id?, template_id?} — cấp 1 trở lên, cần mạng. Kế hoạch – Thực hiện bảo dưỡng định kỳ cả năm của các máy khu vực
 * mình: mỗi gán mẫu có lịch → mỗi hạng mục bảo dưỡng → mỗi ngày kế hoạch {plan, status, done, done_by, sym, result} (pmOccur_).
 * Đọc Runs theo cột (pm_json, không đọc results_json); chưa migrate 1.5.0 → MIGRATE_REQUIRED.
 */
function pmReport_(ctx) { return pmReportFor_(ctx, ctx.req.payload || {}); }

/** Phần tính của pm.report; p.machine_id: chỉ một máy (hồ sơ bảo dưỡng của máy, 49_pm_files) */
function pmReportFor_(ctx, p) {
  var year = String(p.year || todayVN_().slice(0, 4));
  if (!/^\d{4}$/.test(year)) throw validationError_([fieldError_('year', 'INVALID_VALUE')]);
  assertNotArchived_(year + '-12-31', 'year');
  if (!pmMigrated_()) throw validationError_([fieldError_('year', 'MIGRATE_REQUIRED')]);
  var today = todayVN_();
  var areas = readRows_('Areas');
  var areaSet = null;
  if (p.area_id) {
    areaSet = {};
    var add = function (id) { if (areaSet[id]) return; areaSet[id] = true; areas.forEach(function (a) { if (a.parent_area_id === id) add(a.area_id); }); };
    add(String(p.area_id));
  }
  var tpls = readRows_('Templates').filter(function (t) { return !t.archived_at && (!p.template_id || t.template_id === p.template_id); });
  var plans = {}, tplBy = {};
  tpls.forEach(function (t) {
    var pl = pmPlan_(t), keep = {};
    // Giữ cả ngày ngoài năm: đợt cuối năm kết thúc ở ngày kế hoạch đầu năm sau (d1.48)
    Object.keys(pl).forEach(function (k) { if (pl[k].some(function (d) { return d.slice(0, 4) === year; })) keep[k] = pl[k]; });
    if (Object.keys(keep).length) { plans[t.template_id] = keep; tplBy[t.template_id] = t; }
  });
  var macs = {};
  readRows_('Machines').forEach(function (m) { macs[m.machine_id] = m; });
  var areaBy = {};
  areas.forEach(function (a) { areaBy[a.area_id] = a; });
  var asgs = readRows_('Assignments').filter(function (a) {
    var m = macs[a.machine_id];
    return !a.archived_at && plans[a.template_id] && m && areaAllowed_(ctx.user, m.area_id) && (!areaSet || areaSet[m.area_id]) &&
      (!p.machine_id || a.machine_id === p.machine_id);
  });
  var asgIds = {};
  asgs.forEach(function (a) { asgIds[a.assignment_id] = true; });
  // Lượt kiểm trong năm (và ít ngày đầu năm sau: việc tháng 12 làm muộn) của các gán mẫu có lịch — chỉ cột cần
  var to = (Number(year) + 1) + '-01-31';
  var runs = readCols_('Runs', ['assignment_id', 'work_date', 'pm_json', 'checked_by', 'archived_at']).filter(function (r) {
    var d = String(r.work_date || '');
    return asgIds[r.assignment_id] && !r.archived_at && d >= year + '-01-01' && d <= to && r.pm_json;
  });
  var doneBy = {}; // assignment|item_key → [{d, r, s, by}]
  runs.forEach(function (r) {
    var list = r.pm_json;
    if (typeof list === 'string') { try { list = JSON.parse(list); } catch (e) { list = []; } }
    (Array.isArray(list) ? list : []).forEach(function (x) {
      if (!x || !x.k) return;
      var key = r.assignment_id + '|' + x.k;
      (doneBy[key] = doneBy[key] || []).push({ d: String(r.work_date), r: x.r || '', s: x.s || '', by: x.b || r.checked_by });
    });
  });
  var dir = userDirectory_();
  var nm = function (id) { var u = dir[id]; return u ? u.display_name || u.employee_code : ''; };
  var totals = { plan: 0, done: 0, late: 0, missed: 0, overdue: 0, due: 0, planned: 0 };
  var rows = asgs.map(function (a) {
    var t = tplBy[a.template_id], m = macs[a.machine_id], ar = areaBy[m.area_id];
    var inUse = !!a.active && !!m.active && t.active !== false;
    var items = templateItems_(t.template_id, t.revision);
    var nameOf = {};
    items.forEach(function (it) { nameOf[it.item_key] = it; });
    var plan = plans[a.template_id];
    var out = items.filter(function (it) {
      // Việc máy này không có (bỏ ở Tiêu chuẩn riêng) không vào kế hoạch, trừ khi trong năm đã từng làm (d1.48)
      return isPmItem_(it) && plan[it.item_key] && (!pmOff_(it, a.overrides_json) || doneBy[a.assignment_id + '|' + it.item_key]);
    }).map(function (it) {
      var done = (doneBy[a.assignment_id + '|' + it.item_key] || []).sort(function (x, y) { return x.d < y.d ? -1 : x.d > y.d ? 1 : 0; });
      // Đợt trước ngày gán máy (start_date) không tính, trừ đợt đã làm (máy ngừng rồi dùng lại, gán lại: start_date dời tới ngày đó, d1.48)
      var occ = pmOccur_(plan[it.item_key], done, today).filter(function (o) {
        // Biểu hoặc máy đã ngừng: chỉ còn các đợt đã làm, không báo bỏ/quá hạn (như bản in tháng, Chờ xử lý — d1.50)
        return o.plan.slice(0, 4) === year && (!!o.done || (inUse && (!a.start_date || o.plan >= a.start_date)));
      }).map(function (o) {
        totals.plan++;
        totals[{ DONE: 'done', LATE: 'late', MISSED: 'missed', OVERDUE: 'overdue', DUE: 'due', PLANNED: 'planned' }[o.status]]++;
        return { plan: o.plan, status: o.status, late: o.late, done: o.done ? o.done.d : '', sym: o.done ? o.done.s : '', result: o.done ? o.done.r : '', by: o.done ? nm(o.done.by) : '' };
      });
      return { item_key: it.item_key, step_no: it.step_no, name_vi: it.name_vi, name_zh: it.name_zh, cycle: it.cycle, occ: occ };
    });
    return {
      assignment_id: a.assignment_id, machine_id: m.machine_id, machine_code: m.machine_code, machine_name_vi: m.name_vi, machine_name_zh: m.name_zh,
      area: ar ? (ar.name_vi || ar.name_zh || '') : '', template_id: t.template_id, template_code: t.template_code, template_name_vi: t.name_vi,
      template_name_zh: t.name_zh, form_code: t.form_code || '', active: inUse, items: inUse ? out : out.filter(function (x) { return x.occ.length; })
    };
  }).filter(function (r) { return r.items.length; });
  rows.sort(function (x, y) { return macCmp_(macs[x.machine_id], macs[y.machine_id]) || String(x.template_code).localeCompare(String(y.template_code)); });
  return { year: year, today: today, rows: rows, totals: totals, generated_at: isoVN_(now_()) };
}
