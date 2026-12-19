/* 37_dossier: In hồ sơ tháng (người dùng chốt 05/12/2026 — ISO kiểm giấy: mỗi tháng in cả tập, ký, cất bìa).
 * Một tệp PDF cả tập: trang đầu mục lục (từng thiết bị: biểu, số kỳ đã kiểm / phải kiểm, kỳ thiếu, Không đạt chưa xử lý) + ô ký xác nhận
 * cả tập, rồi mỗi thiết bị một phiếu theo khung chung (machineSheet_, như báo cáo một máy), cuối cùng báo cáo điện nước tháng nếu có.
 * Apps Script chạy tối đa 6 phút và DocumentApp chậm (mỗi lệnh vài ms) nên dựng THEO BƯỚC: dossier.start tạo tài liệu tạm + mục lục
 * trống, app gọi dossier.step lặp lại (mỗi lần vài thiết bị, ≤ ~40 giây), dossier.finish điền mục lục, xuất PDF, lưu Drive
 * HoSo/YYYY/MM (riêng tư, tắt được), bỏ tài liệu tạm. Trạng thái việc giữ ở ScriptProperties (chia khúc ≤ 8000 ký tự).
 * Danh sách hồ sơ đã in đọc từ Drive (mô tả tệp giữ tháng, số, người in, phạm vi khu vực); tải lại bằng dossier.get.
 */

var DOSSIER_PREFIX_ = 'DSJ_';
var DOSSIER_CHUNK_ = 8000;
var DOSSIER_STEP_MS_ = 40000;      // chỉ mở thiết bị mới khi bước đã chạy chưa tới 40 giây (app chờ 170 giây)
var DOSSIER_SECTION_MS_ = 30000;   // mỗi phiếu đủ giờ định dạng hết bảng như report.pdf
var DOSSIER_LEASE_MS_ = 150000;    // một bước đang chạy giữ việc; gọi trùng (app thử lại khi mạng chậm) → JOB_BUSY
var DOSSIER_STALE_MS_ = 6 * 3600000;
var DOSSIER_MAX_SECTIONS_ = 300;
var DOSSIER_FOLDER_ = 'HoSo';

/* ---------------- Trạng thái việc (ScriptProperties chia khúc) ---------------- */

function dossierProps_() { return PropertiesService.getScriptProperties(); }

function dossierJobGet_(id) {
  if (!isUuidV4_(id)) return null;
  var props = dossierProps_();
  var n = Number(props.getProperty(DOSSIER_PREFIX_ + id) || 0);
  if (!n) return null;
  var s = '';
  for (var i = 0; i < n; i++) s += props.getProperty(DOSSIER_PREFIX_ + id + '_' + i) || '';
  try { return JSON.parse(s); } catch (e) { return null; }
}

function dossierJobPut_(job) {
  var props = dossierProps_();
  var s = JSON.stringify(job), o = {}, n = 0;
  for (var i = 0; i < s.length; i += DOSSIER_CHUNK_) o[DOSSIER_PREFIX_ + job.id + '_' + (n++)] = s.slice(i, i + DOSSIER_CHUNK_);
  var old = Number(props.getProperty(DOSSIER_PREFIX_ + job.id) || 0);
  o[DOSSIER_PREFIX_ + job.id] = String(n);
  props.setProperties(o);
  for (var k = n; k < old; k++) props.deleteProperty(DOSSIER_PREFIX_ + job.id + '_' + k);
}

function dossierJobDel_(id) {
  var props = dossierProps_();
  var n = Number(props.getProperty(DOSSIER_PREFIX_ + id) || 0);
  for (var i = 0; i < Math.max(n, 1); i++) props.deleteProperty(DOSSIER_PREFIX_ + id + '_' + i);
  props.deleteProperty(DOSSIER_PREFIX_ + id);
}

/** Bỏ việc dở quá 6 giờ (app đóng giữa chừng): xóa trạng thái, bỏ tài liệu tạm vào thùng rác */
function dossierCleanStale_() {
  var all = dossierProps_().getProperties() || {};
  Object.keys(all).forEach(function (k) {
    var m = /^DSJ_([0-9a-f-]{36})$/.exec(k);
    if (!m) return;
    var job = dossierJobGet_(m[1]);
    if (job && Date.now() - Number(job.at || 0) < DOSSIER_STALE_MS_) return;
    if (job && job.doc_id) { try { DriveApp.getFileById(job.doc_id).setTrashed(true); } catch (e) { /* bỏ qua */ } }
    dossierJobDel_(m[1]);
  });
}

/** Việc của chính người gọi (không ai khác bước/kết thúc/hủy được) */
function dossierJobOf_(ctx, id) {
  var job = dossierJobGet_(id);
  if (!job) throw validationError_([fieldError_('job_id', 'JOB_GONE')]);
  if (job.by !== ctx.user.user_id) throw apiError_('FORBIDDEN');
  return job;
}

/** Giữ việc cho một bước (dưới khóa ghi: hai lần gọi trùng không cùng chạy) */
function dossierLease_(ctx, id, fn) {
  var job = withWriteLock_(function () {
    var j = dossierJobOf_(ctx, id);
    if (Number(j.lease || 0) > Date.now()) throw validationError_([fieldError_('job_id', 'JOB_BUSY')]);
    j.lease = Date.now() + DOSSIER_LEASE_MS_;
    dossierJobPut_(j);
    return j;
  });
  var ok = false;
  try {
    var out = fn(job);
    ok = true;
    return out;
  } finally {
    // Thành công: lưu việc (fn đã đổi next/mục lục). Lỗi: chỉ nhả việc, giữ trạng thái đã lưu trước bước (bước sau dựng lại từ mốc cũ)
    try {
      var cur = ok ? job : dossierJobGet_(id);
      if (cur && dossierJobGet_(id)) { cur.lease = 0; dossierJobPut_(cur); }
    } catch (e) { /* bỏ qua */ }
  }
}

/* ---------------- Phạm vi: thiết bị nào vào tập ---------------- */

function dossierYm_(ym) {
  ym = trimStr_(ym);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw validationError_([fieldError_('ym', 'INVALID_VALUE')]);
  if (ym > todayVN_().slice(0, 7)) throw validationError_([fieldError_('ym', 'FUTURE_DATE')]);
  assertNotArchived_(ym, 'ym');
  return ym;
}

/**
 * Mẫu của một máy vào hồ sơ tháng: có lượt kiểm trong tháng, hoặc gán còn dùng (mẫu, máy còn dùng, gán bắt đầu trước hết tháng).
 * templateId lọc một mẫu. Dùng chung cho kế hoạch (dossierPlan_) và lúc dựng phiếu (từ monthData_).
 */
function dossierTplsOf_(mac, asgs, tplById, runsTpl, ym, templateId) {
  var last = ym + '-31';
  var ids = {};
  asgs.forEach(function (a) {
    var t = tplById[a.template_id];
    if (!t || (templateId && a.template_id !== templateId)) return;
    if (runsTpl[a.template_id] || (a.active && t.active && mac.active && (!a.start_date || String(a.start_date) <= last))) ids[a.template_id] = true;
  });
  Object.keys(runsTpl).forEach(function (tid) { if (tplById[tid] && (!templateId || tid === templateId)) ids[tid] = true; });
  return Object.keys(ids).map(function (id) { return tplById[id]; })
    .sort(function (a, b) { return String(a.form_code || a.template_code || '').localeCompare(String(b.form_code || b.template_code || '')); });
}

/** Khu vực người dùng được in (rỗng = mọi khu vực) giao với khu vực lọc (gồm khu vực con) */
function dossierAreaOk_(ctx, inArea, areaId) {
  return areaAllowed_(ctx.user, areaId) && (!inArea || !!inArea[areaId]);
}

/** Danh sách mục của tập: [{k:'M', id}] theo khu vực rồi mã máy, + {k:'U'} (điện nước) khi chọn và có đồng hồ trong phạm vi */
function dossierPlan_(ctx, p) {
  var ym = dossierYm_(p.ym);
  var areaId = trimStr_(p.area_id), templateId = trimStr_(p.template_id);
  var areas = {};
  readRows_('Areas').forEach(function (a) { areas[a.area_id] = a; });
  if (areaId && !areas[areaId]) throw validationError_([fieldError_('area_id', 'NOT_FOUND')]);
  if (areaId && !areaAllowed_(ctx.user, areaId)) throw validationError_([fieldError_('area_id', 'AREA_FORBIDDEN')]);
  var inArea = areaId ? areaDescendants_(areaId) : null;
  var tplById = {};
  readRows_('Templates').forEach(function (t) { tplById[t.template_id] = t; });
  if (templateId && !tplById[templateId]) throw validationError_([fieldError_('template_id', 'NOT_FOUND')]);
  var asgBy = {};
  readRows_('Assignments').forEach(function (a) { if (!a.archived_at) (asgBy[a.machine_id] = asgBy[a.machine_id] || []).push(a); });
  var runsBy = {};
  readRowsWhere_('Runs', ['work_date'], function (r) { return String(r.work_date || '').slice(0, 7) === ym; }).forEach(function (r) {
    if (r.archived_at) return;
    (runsBy[r.machine_id] = runsBy[r.machine_id] || {})[r.template_id] = true;
  });
  var locks = activeLocks_();
  var tplsOf = {}; // machine_id → [template_id] vào tập (biểu theo hệ gom theo biểu)
  var macs = readRows_('Machines').filter(function (m) {
    if (!dossierAreaOk_(ctx, inArea, m.area_id)) return false;
    var asgs = asgBy[m.machine_id] || [], rt = runsBy[m.machine_id] || {};
    // Tháng đang chốt (d1.33): máy vào tập theo gán, mẫu lúc chốt (như lúc dựng phiếu qua monthData_)
    var ids = {};
    asgs.forEach(function (a) { ids[a.template_id] = true; });
    Object.keys(rt).forEach(function (tid) { ids[tid] = true; });
    var md = frozenMonth_({ ym: ym, machine: m, assignments: asgs, templates: Object.keys(ids).map(function (id) { return tplById[id]; }).filter(Boolean) }, locks, areas);
    var tb = {};
    md.templates.forEach(function (t) { tb[t.template_id] = t; });
    var list = dossierTplsOf_(md.machine, md.assignments, tb, rt, ym, templateId);
    tplsOf[m.machine_id] = list.map(function (t) { return t.template_id; });
    return list.length > 0;
  });
  var acode = function (m) { var a = areas[m.area_id]; return a ? String(a.area_code || a.name_vi || '') : '￿'; };
  macs.sort(function (a, b) { return acode(a).localeCompare(acode(b)) || macCmp_(a, b); });
  var sections;
  if (p.group === true) {
    // Mỗi hệ thống một biểu (d1.41): máy cùng khu vực, cùng biểu gộp một mục, theo thứ tự máy đầu tiên của hệ; > 40 máy chia phần
    var groups = {}, order = [];
    macs.forEach(function (m) {
      tplsOf[m.machine_id].forEach(function (tid) {
        var key = (m.area_id || '') + '|' + tid;
        if (!groups[key]) { groups[key] = { t: tid, ids: [] }; order.push(key); }
        groups[key].ids.push(m.machine_id);
      });
    });
    sections = [];
    order.forEach(function (key) {
      var gr = groups[key];
      for (var i = 0; i < gr.ids.length; i += SYS_MAX_MACHINES_) sections.push({ k: 'S', t: gr.t, ids: gr.ids.slice(i, i + SYS_MAX_MACHINES_) });
    });
  } else sections = macs.map(function (m) { return { k: 'M', id: m.machine_id }; });
  if (p.utilities === true && !templateId && meterReady_()) {
    var anyMeter = readRows_('Meters').some(function (m) { return !m.archived_at && dossierAreaOk_(ctx, inArea, m.area_id); });
    if (anyMeter) sections.push({ k: 'U' });
  }
  if (!sections.length) throw validationError_([fieldError_('ym', 'DOSSIER_EMPTY')]);
  if (sections.length > DOSSIER_MAX_SECTIONS_) throw validationError_([fieldError_('ym', 'DOSSIER_TOO_BIG')]);
  return { ym: ym, area_id: areaId, template_id: templateId, area: areaId ? areas[areaId] : null, template: templateId ? tplById[templateId] : null, sections: sections,
    group: p.group === true, tplById: tplById };
}

/* ---------------- Biểu theo hệ (d1.41) ---------------- */

var SYS_MAX_MACHINES_ = 40; // một biểu gộp tối đa 40 máy (hồ sơ tháng chia phần, báo cáo báo SYS_TOO_BIG)

/** Máy có biểu tid trong tháng (gán chưa bỏ hoặc có lượt kiểm), khu vực mình (lọc đúng khu vực areaId), theo thứ tự hệ (macCmp_) */
function sysMachineIds_(ctx, ym, tid, areaId) {
  var ids = {};
  readRows_('Assignments').forEach(function (a) { if (!a.archived_at && a.template_id === tid) ids[a.machine_id] = true; });
  readRowsWhere_('Runs', ['template_id', 'work_date'], function (r) { return r.template_id === tid && String(r.work_date || '').slice(0, 7) === ym; })
    .forEach(function (r) { if (!r.archived_at) ids[r.machine_id] = true; });
  return readRows_('Machines').filter(function (m) { return ids[m.machine_id] && areaAllowed_(ctx.user, m.area_id) && (!areaId || m.area_id === areaId); })
    .sort(macCmp_).map(function (m) { return m.machine_id; });
}

/**
 * Phần của biểu theo hệ: [{md, tpl (bản mẫu của máy đó), me (việc M&E khi biểu này là biểu chính của máy)}] — chỉ máy còn biểu này trong
 * tháng (dossierTplsOf_, kể cả tháng đã chốt) và trong khu vực người in.
 */
function sysParts_(ctx, ym, tid, ids, meM) {
  var out = [];
  ids.forEach(function (id) {
    var md = monthData_(id, ym);
    if (!areaAllowed_(ctx.user, md.machine.area_id)) return;
    var tplById = {}, runsTpl = {};
    md.templates.forEach(function (t) { tplById[t.template_id] = t; });
    md.runs.forEach(function (r) { runsTpl[r.template_id] = true; });
    var t = dossierTplsOf_(md.machine, md.assignments, tplById, runsTpl, ym, tid)[0];
    if (!t) return;
    var me = meFor_(meM, md);
    out.push({ md: md, tpl: t, me: me && me.tid === tid ? me.plans : null });
  });
  return out;
}

/* ---------------- Tài liệu ---------------- */

/** Mở lại tài liệu tạm của việc (bước sau) — khổ A4 ngang, lề như phiếu một máy */
function dossierOpen_(job) {
  var doc = DocumentApp.openById(job.doc_id);
  return { doc: doc, body: doc.getBody(), width: 842 - 2 * PDF_MARGIN_, t0: Date.now(), budgetMs: DOSSIER_SECTION_MS_, logo: false };
}

/** Bước trước hỏng giữa chừng: bỏ các phần tử đã thêm sau mốc đã lưu (để không in trùng nửa phiếu) */
function dossierTrim_(pd, n) {
  if (!n) return;
  for (var i = pd.body.getNumChildren() - 1; i >= n; i--) {
    var el = pd.body.getChild(i);
    if (!pdfTry_('trim', function () { el.removeFromParent(); })) break;
  }
}

/** Ngắt trang trước mỗi mục; đoạn chứa dấu ngắt thu nhỏ để không đẩy phiếu (đo vừa một trang) xuống trang sau */
function dossierBreak_(pd) {
  var pb = pd.body.appendPageBreak();
  pdfTry_('break.shrink', function () {
    var par = pb.getParent();
    if (par && par.getType() === DocumentApp.ElementType.PARAGRAPH) par.asParagraph().setAttributes(pdfAttrs_({ FONT_SIZE: 1, SPACING_BEFORE: 0, SPACING_AFTER: 0, LINE_SPACING: 1 }));
  });
}

var DOSSIER_TOC_HEAD_ = ['#', 'rpt.machine', 'ds.col_form', 'ds.col_done', 'ds.col_missed', 'ds.col_open'];

function dossierScopeText_(job) {
  return [
    { label: lab_('rpt.area'), value: job.area_name || lab_('ds.all') },
    { label: lab_('ds.col_form'), value: job.template_name || lab_('ds.all') },
    { label: lab_('ds.n_sections'), value: String(job.sections.length) }
  ];
}

/**
 * Trang mục lục (dựng ở dossier.start, điền ở dossier.finish): tiêu đề có logo, dòng phạm vi, dòng tổng (điền sau), bảng mục lục
 * mỗi mục một hàng (mẫu theo ca / nhiều biểu: mỗi biểu một dòng trong ô), chú thích, ô ký xác nhận cả tập. Trả chỉ số phần tử.
 */
function dossierCover_(pd, job, logo) {
  var nowIso = isoVN_(now_());
  pdfTitleLogo_(pd, logo, String((LABELS['ds.title'] || [''])[0]).toUpperCase() + ' — ' + job.ym.slice(5, 7) + '/' + job.ym.slice(0, 4),
    (LABELS['ds.title'] || ['', ''])[1] + ' ' + job.ym.slice(0, 4) + '年' + Number(job.ym.slice(5, 7)) + '月', [
      lab_('rpt.number') + ': ' + job.code,
      lab_('rpt.generated_at') + ': ' + fmtDateVN_(nowIso) + ' ' + nowIso.slice(11, 16),
      lab_('rpt.prepared_by') + ': ' + job.by_name
    ]);
  pdfSumLine_(pd, dossierScopeText_(job));
  // Tháng đã chốt (d1.22): "Bản chốt — chốt ngày … (người)"; đã mở khóa: "Đã mở khóa ngày … — số liệu có thể khác bản đã ký"
  if (job.lock_full) pdfPara_(pd.body.appendParagraph(job.lock_full), { before: 0, after: 3, text: true, size: 9, color: job.locked ? PDF_C_.navy : PDF_C_.bad, bold: true });
  var sumIdx = pd.body.getNumChildren();
  pdfPara_(pd.body.appendParagraph(' '), { before: 0, after: 3, text: true, size: 8, color: PDF_C_.muted });
  pdfHeading_(pd, lab_('ds.toc'), 2, 10);
  var head = DOSSIER_TOC_HEAD_.map(function (k) { return k === '#' ? '#' : lab_(k); });
  var rows = [head];
  job.sections.forEach(function () { rows.push(head.map(function () { return ''; })); });
  var tocIdx = pd.body.getNumChildren();
  var t = pd.body.appendTable(rows);
  t.setBorderWidth(1).setBorderColor(PDF_C_.line);
  var w = pd.width, ws = [22, Math.round(w * 0.30), Math.round(w * 0.20), Math.round(w * 0.12), 0, Math.round(w * 0.11)];
  ws[4] = w - ws.reduce(function (a, x) { return a + x; }, 0);
  ws.forEach(function (x, i) { t.setColumnWidth(i, x); });
  pdfText_(t, 8, PDF_C_.ink);
  var hr = t.getRow(0);
  pdfText_(hr, 8, PDF_C_.navy, true);
  for (var c = 0; c < head.length; c++) { hr.getCell(c).setBackgroundColor(PDF_C_.head); pdfCellPad_(hr.getCell(c), 2, 3); }
  pdfText_(pdfNote_(pd, lab_('ds.note')), 7);
  pdfHeading_(pd, lab_('ds.sign_set'), 8, 9);
  pdfSign_(pd, job.by_name, true);
  return { sum: sumIdx, toc: tocIdx };
}

/** Một mục thiết bị: trang mới, khung chung; trả mục lục của mục (bỏ qua khi máy không còn biểu nào vào tập) */
function dossierMachine_(ctx, pd, job, sec, i, logo, dir, lk, meM) {
  var md = monthData_(sec.id, job.ym);
  if (!areaAllowed_(ctx.user, md.machine.area_id)) return { k: 'M', skip: 'AREA' };
  var tplById = {}, runsTpl = {};
  md.templates.forEach(function (t) { tplById[t.template_id] = t; });
  md.runs.forEach(function (r) { runsTpl[r.template_id] = true; });
  var tpls = dossierTplsOf_(md.machine, md.assignments, tplById, runsTpl, job.ym, job.template_id);
  var mac = md.machine;
  var base = { k: 'M', code: mac.machine_code, vi: mac.name_vi || '', zh: mac.name_zh || '', area: md.area ? md.area.area_code || md.area.name_vi || '' : '' };
  if (!tpls.length) { base.skip = 'NO_TEMPLATE'; return base; }
  dossierBreak_(pd);
  pd.t0 = Date.now();
  pd.budgetMs = DOSSIER_SECTION_MS_;
  base.grids = machineSheet_(pd, md, tpls, {
    code: job.code, logo: logo, prepared: job.by_name, dir: dir, budgetAdj: 14, me: meFor_(meM, md), meNote: mePmNoteLine_(meM),
    right: [lab_('ds.part', { N: i + 1, T: job.sections.length })].concat(dossierLockShort_(job, mac, lk))
  }).map(dossierGridToc_);
  return base;
}

function dossierGridToc_(g) {
  return { f: g.form_code || g.template_code, s: g.shift, done: g.counts.done, due: g.counts.due, fail: g.counts.fail, miss: g.missed, exc: g.excused.length, open: g.open_fail,
    pm: g.pm && g.pm.plan ? [g.pm.done, g.pm.plan, g.pm.open] : null };
}

/**
 * Một mục biểu theo hệ (d1.41): các máy cùng khu vực có cùng biểu gộp một biểu (systemSheet_); hệ chỉ một máy thì phiếu một máy chỉ với biểu
 * này. Mục lục: tên biểu + các máy.
 */
function dossierSystem_(ctx, pd, job, sec, i, logo, dir, lk, meM) {
  var parts = sysParts_(ctx, job.ym, sec.t, sec.ids, meM);
  var tpl = parts.length ? parts[0].tpl : findOne_('Templates', 'template_id', sec.t) || {};
  var right = [lab_('ds.part', { N: i + 1, T: job.sections.length })];
  if (!parts.length) return { k: 'M', code: '', vi: tpl.name_vi || '', zh: tpl.name_zh || '', area: '', skip: 'NO_TEMPLATE' };
  var mac0 = parts[0].md.machine;
  right = right.concat(dossierLockShort_(job, mac0, lk));
  dossierBreak_(pd);
  pd.t0 = Date.now();
  pd.budgetMs = Math.min(90000, DOSSIER_SECTION_MS_ + 12000 * (parts.length - 1));
  var o = { code: job.code, logo: logo, prepared: job.by_name, dir: dir, budgetAdj: 14, right: right, meNote: mePmNoteLine_(meM) };
  var area = parts[0].md.area;
  var areaTxt = area ? area.area_code || area.name_vi || '' : '';
  var base;
  if (parts.length === 1) {
    base = { k: 'M', code: mac0.machine_code, vi: mac0.name_vi || '', zh: mac0.name_zh || '', area: areaTxt };
    base.grids = machineSheet_(pd, parts[0].md, [parts[0].tpl], Object.assign(o, { me: parts[0].me ? { tid: sec.t, plans: parts[0].me } : null })).map(dossierGridToc_);
  } else {
    base = { k: 'M', code: '', vi: tpl.name_vi || '', zh: tpl.name_zh || '', area: areaTxt, sys: parts.map(function (x) { return x.md.machine.machine_code; }) };
    base.grids = systemSheet_(pd, parts, o).map(dossierGridToc_);
  }
  return base;
}

/** Ô phải phiếu trong tập: "Bản chốt dd/mm/yyyy" khi tháng của khu vực máy đã chốt (hoặc đã mở khóa) */
function dossierLockShort_(job, mac, lk) {
  if (!lk || !lk.rows.length) return [];
  var ll = lockLine_(lockHistory_(job.ym, mac.area_id || '', lk.rows, lk.areas), lk.dir);
  if (ll) job.lock_seen = true;
  return ll ? [ll.short] : [];
}

/** Mục điện nước: mỗi loại một trang (khung báo cáo điện nước tháng, không ảnh biểu đồ — bảng theo ngày đủ số liệu) */
function dossierUtil_(ctx, pd, job) {
  var data;
  try { data = meterReportData_(ctx, { ym: job.ym, area_id: job.area_id || '' }); } catch (e) { return { k: 'U', skip: 'NO_DATA' }; }
  if (!data.types.length) return { k: 'U', skip: 'NO_DATA' };
  data.types.forEach(function (ut) {
    dossierBreak_(pd);
    pd.t0 = Date.now();
    utilPage_(pd, data, ut, job.code, null, false);
  });
  var bal = (data.balance || []).filter(function (b) { return b.status === 'OVER' || b.status === 'UNDER'; }).length;
  var missing = data.rows.filter(function (r) { return r.status === 'MISSING_READING'; }).length;
  return { k: 'U', types: data.types, meters: data.rows.length, bal: bal, missing: missing, form: data.form_code || '' };
}

/* ---------------- Actions ---------------- */

/**
 * dossier.start {ym, area_id?, template_id?, utilities?: bool, drive?: bool (mặc định lưu)} — C3. Tạo tài liệu tạm + trang mục lục.
 * Trả {job_id, code, total, next: 0, sections: [{k, code?, name?}]}.
 */
function dossierStart_(ctx) {
  var p = ctx.req.payload || {};
  dossierCleanStale_();
  var plan = dossierPlan_(ctx, p);
  var code = withWriteLock_(function () {
    var st = readState_(), su = {};
    var c = allocCode_(st, su, 'REPORT');
    stateWrite_(st, su, ctx.user.user_id);
    return c;
  });
  var macById = {};
  readRows_('Machines').forEach(function (m) { macById[m.machine_id] = m; });
  var tpl = plan.template;
  var job = {
    v: 1, id: uuid_(), ym: plan.ym, by: ctx.user.user_id, by_name: ctx.user.display_name || '', at: Date.now(), code: code,
    area_id: plan.area_id, template_id: plan.template_id, drive: p.drive !== false,
    area_name: plan.area ? (plan.area.area_code ? plan.area.area_code + ' · ' : '') + (plan.area.name_vi || '') : '',
    area_code: plan.area ? String(plan.area.area_code || '') : '',
    template_name: tpl ? (tpl.form_code ? tpl.form_code + ' · ' : '') + (tpl.name_vi || tpl.name_zh || '') : '',
    template_code: tpl ? String(tpl.form_code || tpl.template_code || '') : '',
    scope: userAreas_(ctx.user), sections: plan.sections, next: 0, toc: [], lease: 0, group: plan.group
  };
  var lockKey = job.area_id || (job.scope.length === 1 ? job.scope[0] : '*');
  var ll = lockLine_(lockHistory_(job.ym, lockKey), userDirectory_());
  job.lock_full = ll ? ll.full : '';
  job.locked = !!(ll && ll.locked);
  var logo = reportLogoBlob_();
  var pd = pdfStart_({ wide: true, logo: null });
  try {
    pdfTry_('margins', function () { pd.body.setMarginTop(28).setMarginBottom(28); });
    var ix = dossierCover_(pd, job, logo);
    job.sum_idx = ix.sum; job.toc_idx = ix.toc;
    job.doc_id = pd.doc.getId();
    job.n_child = pd.body.getNumChildren();
    pd.doc.saveAndClose();
    dossierJobPut_(job);
  } catch (e) {
    try { DriveApp.getFileById(pd.doc.getId()).setTrashed(true); } catch (e2) { /* bỏ qua */ }
    throw e;
  }
  return {
    job_id: job.id, code: code, ym: job.ym, total: job.sections.length, next: 0,
    sections: job.sections.map(function (s) {
      if (s.k === 'S') {
        var t = plan.tplById[s.t] || {};
        if (s.ids.length === 1 && macById[s.ids[0]]) { var m1 = macById[s.ids[0]]; return { k: 'S', code: m1.machine_code, name_vi: m1.name_vi || '', name_zh: m1.name_zh || '', n: 1, form: String(t.form_code || t.template_code || '') }; }
        return { k: 'S', code: String(t.form_code || t.template_code || ''), name_vi: t.name_vi || '', name_zh: t.name_zh || '', n: s.ids.length };
      }
      var m = s.k === 'M' ? macById[s.id] : null;
      return m ? { k: 'M', code: m.machine_code, name_vi: m.name_vi || '', name_zh: m.name_zh || '' } : { k: s.k };
    })
  };
}

/**
 * dossier.step {job_id, next} — dựng tiếp các mục từ `next` (app gửi số mục đã xong nó biết; khác máy chủ thì trả trạng thái máy chủ,
 * không dựng lại). Mỗi bước ít nhất một mục, mở mục mới khi chưa quá DOSSIER_STEP_MS_. Trả {next, total, done}.
 */
function dossierStep_(ctx) {
  var p = ctx.req.payload || {};
  return dossierLease_(ctx, p.job_id, function (job) {
    if (Number(p.next) !== job.next || job.next >= job.sections.length) return { job_id: job.id, next: job.next, total: job.sections.length, done: job.next >= job.sections.length };
    var t0 = Date.now();
    var pd = dossierOpen_(job);
    dossierTrim_(pd, job.n_child);
    var logo = reportLogoBlob_(), dir = userDirectory_();
    var lkRows = lockReady_() ? readRows_('MonthLocks').filter(function (l) { return l.ym === job.ym; }) : [];
    var lk = { rows: lkRows, areas: lkRows.length ? areasById_() : {}, dir: dir };
    var n = 0;
    // Việc bảo dưỡng M&E của tháng (d1.41): đọc một lần mỗi bước (đệm 10 phút ở máy chủ)
    var meM = job.sections.some(function (x) { return x.k !== 'U'; }) ? mePmMonth_(job.ym) : null;
    while (job.next < job.sections.length && (n === 0 || Date.now() - t0 < DOSSIER_STEP_MS_)) {
      var sec = job.sections[job.next];
      var entry = sec.k === 'U' ? dossierUtil_(ctx, pd, job)
        : sec.k === 'S' ? dossierSystem_(ctx, pd, job, sec, job.next, logo, dir, lk, meM) : dossierMachine_(ctx, pd, job, sec, job.next, logo, dir, lk, meM);
      job.toc[job.next] = entry;
      job.next++;
      n++;
    }
    job.n_child = pd.body.getNumChildren();
    pd.doc.saveAndClose();
    dossierJobPut_(job);
    return { job_id: job.id, next: job.next, total: job.sections.length, done: job.next >= job.sections.length };
  });
}

/** Chữ các kỳ thiếu: "3, 5, 12–14" (ngày liền nhau gộp), tối đa ~14 mục rồi "…" */
function dossierDays_(labels) {
  var out = [], i = 0;
  while (i < labels.length) {
    var a = labels[i], j = i;
    while (j + 1 < labels.length && /^\d+$/.test(labels[j + 1]) && /^\d+$/.test(labels[j]) && Number(labels[j + 1]) === Number(labels[j]) + 1) j++;
    out.push(j > i + 1 ? a + '–' + labels[j] : (j === i + 1 ? a + ', ' + labels[j] : a));
    i = j + 1;
  }
  var s = out.join(', ');
  return s.length > 70 ? s.slice(0, 68).replace(/,?\s*\d*$/, '') + ' …' : s;
}

/** Điền mục lục + dòng tổng (cuối việc, khi đã biết số liệu từng mục) */
function dossierFillToc_(pd, job) {
  var tot = { done: 0, due: 0, miss: 0, open: 0, fail: 0 };
  var t = pd.body.getChild(job.toc_idx).asTable();
  var shiftTxt = function (s) { return s ? ' · ' + lab_('rpt.shift', { N: s }).split(' · ')[0] : ''; };
  job.sections.forEach(function (sec, i) {
    var e = job.toc[i] || { skip: 'NOT_BUILT' };
    var r = t.getRow(i + 1);
    var cells;
    if (e.k === 'U') {
      cells = [String(i + 1), lab_('ds.util'), e.form || '',
        e.skip ? lab_('ds.skip_util') : lab_('ds.util_meters', { N: e.meters }), e.skip ? '' : (e.missing ? lab_('ds.util_missing', { N: e.missing }) : '—'),
        e.skip ? '' : (e.bal ? lab_('ds.util_bal', { N: e.bal }) : '—')];
    } else {
      var name = e.sys
        ? (e.vi || e.zh || '') + (e.vi && e.zh ? '\n' + e.zh : '') + (e.area ? '  (' + e.area + ')' : '') + '\n' + lab_('rpt.n_machines', { N: e.sys.length }) + ': ' + e.sys.join(', ')
        : (e.code || '') + ' · ' + (e.vi || e.zh || '') + (e.vi && e.zh ? '\n' + e.zh : '') + (e.area ? '  (' + e.area + ')' : '');
      if (e.skip) cells = [String(i + 1), name, lab_('ds.skip_' + (e.skip === 'NO_TEMPLATE' ? 'tpl' : 'other')), '', '', ''];
      else {
        var g = e.grids || [];
        g.forEach(function (x) { tot.done += x.done; tot.due += x.due; tot.miss += x.miss.length; tot.open += x.open; tot.fail += x.fail; });
        cells = [String(i + 1), name,
          g.map(function (x) { return (x.f || '—') + shiftTxt(x.s); }).join('\n'),
          g.map(function (x) { return x.done + '/' + x.due + (x.pm ? '\n' + lab_('ds.pm_done', { N: x.pm[0], M: x.pm[1] }) : ''); }).join('\n'),
          g.map(function (x) { return (x.miss.length ? dossierDays_(x.miss) : '—') + (x.exc ? ' (' + lab_('ds.excused', { N: x.exc }) + ')' : '') + (x.pm && x.pm[2] ? '\n' + lab_('ds.pm_open', { N: x.pm[2] }) : ''); }).join('\n'),
          g.map(function (x) { return x.open ? String(x.open) : '—'; }).join('\n')];
      }
    }
    for (var c = 0; c < cells.length; c++) {
      (function (cell, txt, c) {
        cell.setText(txt);
        var bad = (c === 4 && e.grids && e.grids.some(function (x) { return x.miss.length || (x.pm && x.pm[2]); })) || (c === 5 && e.grids && e.grids.some(function (x) { return x.open; }))
          || (e.k === 'U' && !e.skip && ((c === 4 && e.missing) || (c === 5 && e.bal)));
        pdfText_(cell, 8, c === 0 ? PDF_C_.muted : (bad ? PDF_C_.bad : (e.skip ? PDF_C_.muted : PDF_C_.ink)), c === 1 ? false : !!bad, !!e.skip && c > 1);
        pdfCellPad_(cell, 2, 3);
        if (i % 2 === 1) cell.setBackgroundColor(PDF_C_.zebra);
        if (c === 1) pdfTry_('toc.name', function () {
          var tx = cell.editAsText(), k = String(e.code || '').length;
          if (k) tx.setBold(0, k - 1, true);
        });
      })(r.getCell(c), cells[c], c);
    }
  });
  var rate = tot.due ? Math.round(tot.done / tot.due * 1000) / 10 : 0;
  var items = [
    { label: lab_('rpt.tile_runs'), value: tot.done + '/' + tot.due },
    { label: lab_('rpt.tile_rate'), value: String(rate).replace('.', ',') + ' %' },
    { label: lab_('ds.col_missed'), value: String(tot.miss), color: tot.miss ? PDF_C_.bad : null },
    { label: lab_('ds.col_open'), value: String(tot.open), color: tot.open ? PDF_C_.bad : null },
    { label: lab_('rpt.tile_fail'), value: String(tot.fail) }
  ];
  var p = pd.body.getChild(job.sum_idx).asParagraph();
  var txt = '', marks = [];
  items.forEach(function (it, i) {
    if (i) txt += '     ';
    txt += it.label + ': ';
    marks.push([txt.length, txt.length + it.value.length - 1, it.color || PDF_C_.navy]);
    txt += it.value;
  });
  p.setText(txt);
  pdfPara_(p, { before: 0, after: 3, text: true, size: 8, color: PDF_C_.muted, bold: false });
  pdfTry_('toc.sum', function () {
    var tx = p.editAsText();
    marks.forEach(function (m) { tx.setBold(m[0], m[1], true); tx.setForegroundColor(m[0], m[1], m[2]); });
  });
  return tot;
}

/** Thư mục con theo tên (tạo khi chưa có) */
function dossierSubFolder_(parent, name) {
  var it = parent.getFolders();
  while (it.hasNext()) { var f = it.next(); if (f.getName() === name && !f.isTrashed()) return f; }
  return parent.createFolder(name);
}

function dossierFileName_(job) {
  var tag = (job.area_code ? '_' + job.area_code : '') + (job.template_code ? '_' + job.template_code : '');
  return ('HoSo_Checksheet_' + job.ym + tag).replace(/[\\/:*?"<>|\s]+/g, '-') + '.pdf';
}

/**
 * dossier.finish {job_id} — điền mục lục, xuất PDF, lưu Drive HoSo/YYYY/MM (khi drive), bỏ tài liệu tạm, ghi nhật ký.
 * Trả {file_name, report_code, file_id ('' khi không lưu Drive), mime_type, content_b64, totals}.
 */
function dossierFinish_(ctx) {
  var p = ctx.req.payload || {};
  return dossierLease_(ctx, p.job_id, function (job) {
    if (job.next < job.sections.length) throw validationError_([fieldError_('job_id', 'JOB_NOT_DONE')]);
    var pd = dossierOpen_(job);
    pd.budgetMs = 60000;
    dossierTrim_(pd, job.n_child);
    var tot = dossierFillToc_(pd, job);
    var bytes = pdfFinish_(pd);
    var name = dossierFileName_(job);
    var fileId = '';
    var meta = { cs: 'dossier', v: 1, ym: job.ym, code: job.code, at: isoVN_(now_()), by: job.by, by_name: job.by_name, scope: job.scope,
      area_id: job.area_id, area: job.area_name, template: job.template_name, sections: job.sections.length, totals: tot, locked: !!job.locked, group: !!job.group };
    if (job.drive) {
      var folder = dossierSubFolder_(dossierSubFolder_(dossierSubFolder_(appFolder_(), DOSSIER_FOLDER_), job.ym.slice(0, 4)), job.ym.slice(5, 7));
      var f = folder.createFile(Utilities.newBlob(bytes, 'application/pdf', name));
      pdfTry_('drive.desc', function () { f.setDescription(JSON.stringify(meta)); });
      fileId = f.getId();
    }
    withWriteLock_(function () {
      writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'dossier.print', entity_type: 'DOSSIER', entity_id: job.ym,
        before_json: null, after_json: { report_code: job.code, ym: job.ym, area_id: job.area_id, template_id: job.template_id, sections: job.sections.length, file_id: fileId, bytes: bytes.length },
        operation_id: '', auth_basis: authBasis_(ctx) });
    });
    dossierJobDel_(job.id);
    return { file_name: name, report_code: job.code, file_id: fileId, mime_type: 'application/pdf', content_b64: b64_(bytes), totals: tot, locked: !!job.locked, ym: job.ym, area_id: job.area_id };
  });
}

/** dossier.cancel {job_id} — bỏ việc dở (tài liệu tạm vào thùng rác) */
function dossierCancel_(ctx) {
  var p = ctx.req.payload || {};
  var job = dossierJobGet_(p.job_id);
  if (!job) return { cancelled: false };
  if (job.by !== ctx.user.user_id) throw apiError_('FORBIDDEN');
  if (job.doc_id) { try { DriveApp.getFileById(job.doc_id).setTrashed(true); } catch (e) { /* bỏ qua */ } }
  dossierJobDel_(job.id);
  return { cancelled: true };
}

/** Người dùng xem/tải được hồ sơ: không gán khu vực = mọi hồ sơ; có khu vực = hồ sơ in trong phạm vi khu vực mình */
function dossierVisible_(ctx, meta) {
  var mine = userAreas_(ctx.user);
  if (!mine.length) return true;
  var scope = Array.isArray(meta.scope) ? meta.scope : [];
  if (meta.area_id && mine.indexOf(meta.area_id) >= 0) return true;
  return scope.length > 0 && scope.every(function (a) { return mine.indexOf(a) >= 0; });
}

function dossierMeta_(f) {
  try {
    var m = JSON.parse(f.getDescription() || '');
    return m && m.cs === 'dossier' ? m : null;
  } catch (e) { return null; }
}

/** dossier.list {year?} — hồ sơ đã in trong năm (mới nhất trước) + các năm có hồ sơ */
function dossierList_(ctx) {
  var p = ctx.req.payload || {};
  var year = /^\d{4}$/.test(String(p.year || '')) ? String(p.year) : todayVN_().slice(0, 4);
  var root = null;
  var it0 = appFolder_().getFolders();
  while (it0.hasNext()) { var f0 = it0.next(); if (f0.getName() === DOSSIER_FOLDER_ && !f0.isTrashed()) { root = f0; break; } }
  if (!root) return { year: year, years: [], items: [] };
  var years = [], yf = null;
  var it1 = root.getFolders();
  while (it1.hasNext()) { var f1 = it1.next(); if (/^\d{4}$/.test(f1.getName()) && !f1.isTrashed()) { years.push(f1.getName()); if (f1.getName() === year) yf = f1; } }
  years.sort().reverse();
  var items = [];
  if (yf) {
    var it2 = yf.getFolders();
    while (it2.hasNext()) {
      var mf = it2.next();
      if (mf.isTrashed()) continue;
      var it3 = mf.getFiles();
      while (it3.hasNext()) {
        var file = it3.next();
        var meta = dossierMeta_(file);
        if (!meta || !dossierVisible_(ctx, meta)) continue;
        items.push({ file_id: file.getId(), file_name: file.getName(), size: file.getSize(), ym: meta.ym, code: meta.code, at: meta.at, by_name: meta.by_name,
          area: meta.area || '', template: meta.template || '', sections: meta.sections, totals: meta.totals || null, locked: !!meta.locked });
      }
    }
  }
  items.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  return { year: year, years: years, items: items };
}

/** dossier.get {file_id} — tải lại PDF hồ sơ đã lưu Drive (chỉ tệp hồ sơ của app, trong phạm vi khu vực) */
function dossierGet_(ctx) {
  var p = ctx.req.payload || {};
  var f = null;
  try { f = DriveApp.getFileById(String(p.file_id || '')); } catch (e) { f = null; }
  var meta = f && !f.isTrashed() ? dossierMeta_(f) : null;
  if (!meta) throw apiError_('NOT_FOUND');
  if (!dossierVisible_(ctx, meta)) throw apiError_('FORBIDDEN');
  return { file_name: f.getName(), report_code: meta.code, mime_type: 'application/pdf', content_b64: b64_(f.getBlob().getBytes()) };
}
