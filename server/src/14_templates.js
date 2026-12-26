/* 14_templates: mẫu checksheet có phiên bản. Sửa hạng mục = phiên bản mới (đủ các dòng); lượt kiểm cũ giữ tiêu chuẩn lúc kiểm
 * (results_json), nên sửa mẫu không làm sai số liệu các tháng trước. item_key giữ nguyên qua phiên bản. */

var TPL_ITEM_SIG_ = ['item_key', 'group_key', 'name_vi', 'name_zh', 'input_type', 'unit', 'std_type', 'std_min', 'std_max', 'std_nominal',
  'std_tol_pct', 'warn_lo', 'warn_hi', 'choices_json', 'extra_json', 'std_text_vi', 'std_text_zh', 'how_vi', 'how_zh', 'required',
  'photo_on_fail', 'library_item_id', 'cycle'];
var TPL_ITEM_I18N_ = ['name', 'std_text', 'how'];
var MAX_TEMPLATE_ITEMS_ = 60;

/** Các dòng hạng mục của một phiên bản, theo thứ tự */
function templateItems_(templateId, revision, rows) {
  return (rows || findAll_('TemplateItems', 'template_id', templateId)).filter(function (r) {
    return r.template_id === templateId && Number(r.revision) === Number(revision) && !r.archived_at;
  }).sort(function (a, b) { return (a.step_no || 0) - (b.step_no || 0); });
}

function itemSig_(it) {
  return stableStringify_(TPL_ITEM_SIG_.map(function (f) {
    var v = it[f];
    if (v === undefined || v === '') v = null;
    if (f === 'required' || f === 'photo_on_fail') v = !!v;
    return v;
  }));
}

/** Ca của mẫu: chuỗi "1,3" từ mảng hoặc chuỗi; chỉ số ca đang có trong Settings */
function normShifts_(v) {
  var have = shiftsCfg_().map(function (s) { return String(s.no); });
  var list = (Array.isArray(v) ? v : String(v || '').split(',')).map(function (x) { return String(x).trim(); })
    .filter(function (x, i, a) { return have.indexOf(x) >= 0 && a.indexOf(x) === i; });
  list.sort();
  return list.join(',');
}

/** Đã chạy migrateSchema 1.3.0 (d1.11): Templates có off_days, plan_json; TemplateItems có cycle */
function formMigrated_() {
  return hdr_('Templates').cols.indexOf('off_days') >= 0 && hdr_('TemplateItems').cols.indexOf('cycle') >= 0;
}

/** Tần suất ghi trong khóa kỳ: 2026-12-21#1 → SHIFT, 2026-12-21 → DAY, 2026-W52 → WEEK, 2026-12 → MONTH */
function periodFreq_(key) {
  var k = String(key || '');
  return /#/.test(k) ? 'SHIFT' : /^\d{4}-W\d{2}$/.test(k) ? 'WEEK' : /^\d{4}-\d{2}-\d{2}$/.test(k) ? 'DAY' : /^\d{4}-\d{2}$/.test(k) ? 'MONTH' : '';
}

/**
 * Biểu đã có lượt kiểm hoặc lý do bỏ sót ghi theo tần suất freq? Đổi tần suất lúc đó thì các kỳ cũ không khớp cột nào của Bảng tháng, PDF
 * → số liệu cũ biến mất khỏi báo cáo (d1.46: không cho đổi, tạo biểu mới). Chỉ xét kỳ theo tần suất đang dùng nên biểu lỡ đổi trước đây
 * vẫn đổi lại được.
 */
function tplFreqUsed_(templateId, freq) {
  return ['Runs', 'MissedReasons'].some(function (sh) {
    return readCols_(sh, ['template_id', 'period_key', 'archived_at']).some(function (r) {
      return r.template_id === templateId && !r.archived_at && periodFreq_(r.period_key) === freq;
    });
  });
}

/**
 * template.edit {template_id, name_vi|name_zh, frequency, shifts, note_vi|note_zh, form_code, off_days, items:[…]} (expected_version khi sửa)
 * off_days (d1.11): mẫu theo ca/ngày nghỉ theo lịch công ty; không gửi = giữ. Hạng mục có cycle (chu kỳ in trên biểu); không gửi = giữ.
 * week_day (d1.62): mẫu theo tuần hẹn làm thứ mấy (1 = Thứ Hai … 7 = Chủ nhật; rỗng/0 = bỏ); không gửi = giữ. Chỉ để app hiện phiếu đúng ngày,
 * hạn của kỳ vẫn là hết tuần.
 * Mẫu mới: template_id là UUID do app tạo. Hạng mục: item_key có sẵn (giữ khi sửa) hoặc để trống (hạng mục mới).
 */
function templateEdit_(ctx) {
  var p = ctx.req.payload || {};
  var id = p.template_id;
  var cur = id ? findOne_('Templates', 'template_id', id) : null;
  if (!cur && !isUuidV4_(id)) throw validationError_([fieldError_('template_id', 'ID_INVALID')]);
  var errs = [];
  requireOneLang_(errs, p, cur, 'name');
  var freq = p.frequency !== undefined ? p.frequency : (cur ? cur.frequency : null);
  if (FREQUENCIES_.indexOf(freq) < 0) errs.push(fieldError_('frequency', 'INVALID_VALUE'));
  var shifts = freq === 'SHIFT' ? normShifts_(p.shifts !== undefined ? p.shifts : (cur ? cur.shifts : '')) : '';
  if (freq === 'SHIFT' && !shifts) errs.push(fieldError_('shifts', 'SHIFTS_REQUIRED'));
  // Mã biểu mẫu ISO in trên PDF (vd. BM-CĐ-07-02); không gửi = giữ nguyên
  var formCode = p.form_code !== undefined ? trimStr_(p.form_code) : null;
  if (formCode && formCode.length > 40) errs.push(fieldError_('form_code', 'FORM_CODE_LONG'));
  var offDays = p.off_days !== undefined ? p.off_days === true : null;
  var migrated = formMigrated_();
  if (offDays === true && !migrated) errs.push(fieldError_('off_days', 'MIGRATE_REQUIRED'));
  var weekDay = p.week_day === undefined ? null : Number(p.week_day || 0);
  if (weekDay !== null && !(Math.floor(weekDay) === weekDay && weekDay >= 0 && weekDay <= 7)) errs.push(fieldError_('week_day', 'INVALID_VALUE'));
  else if (weekDay && !migrated) errs.push(fieldError_('week_day', 'MIGRATE_REQUIRED'));
  var curItems = cur ? templateItems_(id, cur.revision) : [];
  var byKey = {};
  curItems.forEach(function (r) { byKey[r.item_key] = r; });
  var itemsIn = Array.isArray(p.items) ? p.items : null;
  if (!cur && !itemsIn) itemsIn = [];
  if (itemsIn && (!itemsIn.length || itemsIn.length > MAX_TEMPLATE_ITEMS_)) errs.push(fieldError_('items', 'ITEMS_REQUIRED'));
  var norm = null;
  if (itemsIn) {
    var keys = {};
    norm = itemsIn.map(function (x, i) {
      x = x || {};
      var pre = 'items.' + i + '.';
      var std = normStd_(x, errs, pre);
      var key = trimStr_(x.item_key);
      if (!key || keys[key]) key = uuid_();
      keys[key] = true;
      var old = byKey[key] || null;
      var tmpErrs = [];
      requireOneLang_(tmpErrs, x, null, 'name');
      tmpErrs.forEach(function (e) { e.field = pre + 'name'; errs.push(e); });
      return { x: x, std: std, key: key, old: old };
    });
  }
  // Lịch bảo dưỡng (d1.25): {v:1, items:{item_key:[ngày]}} chỉ cho hạng mục có chu kỳ; không gửi = giữ (bỏ lịch của hạng mục đã bỏ)
  var planIn = null;
  if (p.plan_json !== undefined) {
    if (!migrated) errs.push(fieldError_('plan_json', 'MIGRATE_REQUIRED'));
    var pmKeys = (norm ? norm.map(function (n) { return Object.assign({ item_key: n.key, cycle: n.x.cycle !== undefined ? trimStr_(n.x.cycle) : (n.old ? n.old.cycle : '') }); })
      : curItems).filter(isPmItem_).map(function (it) { return it.item_key; });
    planIn = normPlanJson_(p.plan_json, pmKeys, errs);
  }
  if (errs.length) throw validationError_(errs);
  // Ngày lịch bảo dưỡng thuộc tháng đã chốt (khu vực có máy gán mẫu) không đổi được nữa (d1.33)
  if (planIn && cur) assertPlanOpen_(cur, planIn);
  var trT = applyTranslations_('Templates', ['name', 'note'], p, cur);
  var items = norm ? norm.map(function (n, i) {
    var tr = applyTranslations_('TemplateItems', TPL_ITEM_I18N_, n.x, n.old);
    return Object.assign({}, n.std, tr.values, {
      item_key: n.key, step_no: i + 1, required: n.x.required === undefined ? true : !!n.x.required, photo_on_fail: !!n.x.photo_on_fail,
      library_item_id: trimStr_(n.x.library_item_id), i18n_meta: tr.meta,
      cycle: n.x.cycle !== undefined ? (PM_CYCLES_.indexOf(trimStr_(n.x.cycle)) >= 0 ? trimStr_(n.x.cycle) : '') : (n.old ? n.old.cycle || '' : '')
    });
  }) : null;
  return executeWrite_(ctx, {
    entity_type: 'TEMPLATE', entity_id: id,
    build: function (st) {
      var now = cur ? findOne_('Templates', 'template_id', id) : null;
      if (cur && !now) throw apiError_('NOT_FOUND');
      if (now) assertVersion_(ctx, now, 'TEMPLATE', 'Templates');
      if (now && freq !== now.frequency && tplFreqUsed_(id, now.frequency)) throw validationError_([fieldError_('frequency', 'FREQ_HAS_RUNS')]);
      if (!now && findRowNums_('Templates', 'template_id', id).length) throw validationError_([fieldError_('template_id', 'ID_EXISTS')]);
      var su = {};
      var nowItems = now ? templateItems_(id, now.revision) : [];
      var changed = !now;
      if (items && now) {
        var a = nowItems.map(itemSig_).join('|'), b = items.map(itemSig_).join('|');
        changed = a !== b;
      }
      var row = Object.assign({}, now || {}, trT.values, { template_id: id, frequency: freq, shifts: shifts, i18n_meta: trT.meta });
      delete row.__row;
      if (p.active !== undefined) row.active = !!p.active; else if (!now) row.active = true;
      if (formCode !== null) row.form_code = formCode; else if (!now) row.form_code = '';
      // Mẫu mới chưa ghi mã biểu: cấp mã tự động (d1.43) — mẫu bộ soạn sẵn theo khóa, còn lại KB-nn tiếp theo
      if (!now && !row.form_code) row.form_code = presetCodeById_()[id] || formCodeNext_(formCodesUsed_());
      if (offDays !== null) row.off_days = offDays; else if (!now) row.off_days = false;
      if (planIn) row.plan_json = planIn;
      else if (now && changed && migrated && now.plan_json) row.plan_json = planKeep_(now.plan_json, items);
      var wd = freq !== 'WEEK' ? 0 : weekDay !== null ? weekDay : tplWeekDay_(now);
      if (migrated && wd !== tplWeekDay_(row)) row.plan_json = planWeekDay_(row.plan_json, wd);
      var writes = [];
      if (!now) {
        row.template_code = allocCode_(st, su, 'TEMPLATE');
        row.revision = 1;
        cNew_(ctx, row);
      } else {
        if (changed) row.revision = Number(now.revision || 1) + 1;
        cUpdate_(ctx, row);
      }
      if (changed) {
        items.forEach(function (it) {
          var r = Object.assign({}, it, { template_item_id: uuid_(), template_id: id, revision: row.revision });
          writes.push({ sheet: 'TemplateItems', mode: 'insert', row: cNew_(ctx, r) });
        });
      }
      writes.unshift({ sheet: 'Templates', mode: now ? 'update' : 'insert', row: row });
      var outItems = changed ? writes.slice(1).map(function (w) { return projectRow_(ctx, w.row); }) : nowItems.map(function (r) { return projectRow_(ctx, r); });
      return {
        writes: writes, state: su,
        result: { template: projectRow_(ctx, row), items: outItems, new_revision: changed, record_version: row.record_version },
        record_version: row.record_version,
        audit: {
          entity_type: 'TEMPLATE', entity_id: id, before_json: now ? { revision: now.revision, name_vi: now.name_vi, frequency: now.frequency } : null,
          after_json: { revision: row.revision, name_vi: row.name_vi, frequency: row.frequency, shifts: row.shifts, form_code: row.form_code || '', off_days: row.off_days === true, week_day: tplWeekDay_(row) || undefined, items: items ? items.length : nowItems.length, plan: planIn ? Object.keys(planIn.items).map(function (k) { return planIn.items[k].length; }).reduce(function (a, x) { return a + x; }, 0) : undefined }
        }
      };
    }
  });
}

/** template.archive {template_id, active} — ngừng/dùng lại mẫu (máy đã gán không còn phải kiểm theo mẫu đã ngừng) */
function templateArchive_(ctx) {
  var p = ctx.req.payload || {};
  if (!isUuidV4_(p.template_id)) throw validationError_([fieldError_('template_id', 'ID_INVALID')]);
  return executeWrite_(ctx, {
    entity_type: 'TEMPLATE', entity_id: p.template_id,
    build: function () {
      var now = findOne_('Templates', 'template_id', p.template_id);
      if (!now) throw apiError_('NOT_FOUND');
      assertVersion_(ctx, now, 'TEMPLATE', 'Templates');
      var row = Object.assign({}, now, { active: !!p.active });
      delete row.__row;
      cUpdate_(ctx, row);
      var writes = [{ sheet: 'Templates', mode: 'update', row: row }];
      // Dùng lại mẫu đã ngừng: máy đang gán tính kỳ từ hôm nay (những ngày mẫu ngừng không thành "bỏ sót")
      if (row.active && !now.active) {
        var today = todayVN_();
        readRows_('Assignments').forEach(function (a) {
          if (a.template_id !== p.template_id || !a.active || a.archived_at || String(a.start_date || '') >= today) return;
          var u = Object.assign({}, a, { start_date: today });
          delete u.__row;
          cUpdate_(ctx, u);
          writes.push({ sheet: 'Assignments', mode: 'update', row: u });
        });
      }
      return {
        writes: writes,
        result: { template: projectRow_(ctx, row), record_version: row.record_version }, record_version: row.record_version,
        audit: { entity_type: 'TEMPLATE', entity_id: p.template_id, before_json: { active: now.active }, after_json: { active: row.active } }
      };
    }
  });
}

/* ---------------- Mã biểu tự động (d1.43) ----------------
 * Người dùng 19/12/2026: "phần mã biểu bạn cũng thêm cho tôi nữa, sau này thêm biểu cũng cần thêm mã tự động".
 * Mẫu thuộc bộ soạn sẵn (ISO / hằng ngày / biểu kiểm tra & bảo dưỡng) không có mã riêng → mã = khóa của bộ (KB-01…12, HN-01…);
 * mẫu tự tạo → KB-nn tiếp theo (số lớn nhất trong các mã đang có, kể cả mẫu đã ngừng, + 1). Mẫu ISO giữ mã BM-CĐ của biểu. */

var FORM_CODE_AUTO_PREFIX_ = 'KB-';

/** Mã đang dùng (chữ hoa) của mọi mẫu */
function formCodesUsed_() {
  var used = {};
  readRows_('Templates').forEach(function (t) { var c = trimStr_(t.form_code).toUpperCase(); if (c) used[c] = true; });
  return used;
}

/** KB-nn tiếp theo (đánh dấu vào used để gọi liên tiếp không trùng) */
function formCodeNext_(used) {
  var n = 0;
  Object.keys(used).forEach(function (c) { var m = /^KB-(\d+)$/.exec(c); if (m) n = Math.max(n, Number(m[1])); });
  var code = FORM_CODE_AUTO_PREFIX_ + (n + 1 < 10 ? '0' : '') + (n + 1);
  used[code] = true;
  return code;
}

/** Mã của mẫu bộ soạn sẵn theo template_id (isoUuid_ của khóa): {template_id: form_code || khóa} */
function presetCodeById_() {
  var out = {};
  presetAll_().forEach(function (t) { out[isoUuid_(t.key)] = trimStr_(t.form_code) || t.key; });
  return out;
}

/**
 * template.formCodes {} — Trưởng bộ phận trở lên: điền mã biểu cho mọi mẫu đang dùng còn trống mã (theo thứ tự mã mẫu MS-…).
 * Trả {filled: [{template_id, template_code, form_code}]}; không có mẫu nào trống → lỗi FORM_CODES_NONE.
 */
function templateFormCodes_(ctx) {
  return executeWrite_(ctx, {
    entity_type: 'TEMPLATE', entity_id: '',
    build: function () {
      var used = formCodesUsed_();
      var preset = presetCodeById_();
      var todo = readRows_('Templates').filter(function (t) { return t.active && !t.archived_at && !trimStr_(t.form_code); })
        .sort(function (a, b) { return String(a.template_code).localeCompare(String(b.template_code)); });
      if (!todo.length) throw validationError_([fieldError_('form_code', 'FORM_CODES_NONE')]);
      // Mẫu bộ soạn sẵn nhận khóa trước, rồi mẫu tự tạo nhận số KB tiếp theo
      todo.forEach(function (t) { if (preset[t.template_id]) used[preset[t.template_id].toUpperCase()] = true; });
      var writes = [], filled = [];
      todo.forEach(function (t) {
        var row = Object.assign({}, t, { form_code: preset[t.template_id] || formCodeNext_(used) });
        delete row.__row;
        cUpdate_(ctx, row);
        writes.push({ sheet: 'Templates', mode: 'update', row: row });
        filled.push({ template_id: row.template_id, template_code: row.template_code, form_code: row.form_code });
      });
      return {
        writes: writes, noReplay: true,
        result: { filled: filled },
        audit: { entity_type: 'TEMPLATE', entity_id: '', after_json: { form_codes: filled.map(function (f) { return f.template_code + '=' + f.form_code; }) } }
      };
    }
  });
}
