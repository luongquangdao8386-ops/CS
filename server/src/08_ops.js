/* 08_ops: Operations (chống ghi trùng), mã hiển thị, AuditLogs, dịch máy (lấy từ M&E) */

/** Băm payload chuẩn hóa: action, hồ sơ, expected_version, epoch, người dùng (1.4 §10.3.1) */
function payloadHash_(ctx) {
  var req = ctx.req;
  var norm = normalizeForHash_(req.payload || {});
  return b64url_(sha256_(stableStringify_({
    action: req.action, expected_version: req.expected_version === undefined ? null : req.expected_version,
    dataset_epoch: req.dataset_epoch, user_id: ctx.user.user_id, payload: norm
  })));
}

function normalizeForHash_(o) {
  if (o === null || typeof o !== 'object') return o;
  if (Array.isArray(o)) return o.map(normalizeForHash_);
  var out = {};
  Object.keys(o).forEach(function (k) {
    if (SECRET_KEYS_.indexOf(k) >= 0) return;
    if ((k === 'content_b64' || k === 'thumb_b64') && typeof o[k] === 'string') { out[k] = 'sha:' + b64url_(sha256_(o[k])); return; }
    out[k] = normalizeForHash_(o[k]);
  });
  return out;
}

function writeAudit_(a) {
  var lim = function (v) {
    if (v === null || v === undefined) return '';
    var s = JSON.stringify(redact_(v));
    return s.length > 4000 ? JSON.stringify({ truncated: true, size: s.length }) : s;
  };
  insertRows_('AuditLogs', [{
    audit_id: uuid_(), occurred_at: isoVN_(now_()), user_id: a.user_id, device_id: isUuidV4_(a.device_id) ? a.device_id : '',
    action: a.action, entity_type: a.entity_type || '', entity_id: a.entity_id || '', before_json: lim(a.before_json),
    after_json: lim(a.after_json), operation_id: a.operation_id || '', import_batch_id: a.import_batch_id || '',
    dataset_epoch: sysProps_().dataset_epoch, reason: a.reason || '', auth_basis: a.auth_basis || ''
  }]);
}

/** Phản hồi khi operation_id đã có (3.15); null = lần trước chưa ghi gì, người gọi chạy lại thao tác từ đầu (resumePrepared_) */
function existingOpResponse_(ctx, ex, hash) {
  if (ex.user_id !== ctx.user.user_id || ex.payload_hash !== hash || ex.action !== ctx.req.action) {
    throw apiError_('OPERATION_ID_REUSED');
  }
  if (ex.state === 'COMMITTED') {
    var data = ex.result_json || null;
    return { ok: true, code: 'DUPLICATE_OPERATION', state: 'COMMITTED', data: data, record_version: data ? data.record_version : null };
  }
  if (ex.state === 'PREPARED') return resumePrepared_(ctx, ex);
  throw apiError_('RECOVERY_REQUIRED', { operation_state: ex.state });
}

/** Ghi các dòng của kế hoạch. Chế độ replay: bỏ qua dòng đã có/đã áp. */
function applyWrites_(writes, replay) {
  var inserts = {};
  writes.forEach(function (w) {
    if (w.mode === 'insert') {
      if (replay) {
        var key = sheetSchema_(w.sheet).key;
        if (findRowNums_(w.sheet, key, w.row[key]).length) return;
      }
      (inserts[w.sheet] = inserts[w.sheet] || []).push(w.row);
    } else if (w.mode === 'delete') {
      // Xóa hẳn dòng (xóa mẫu): tìm lại theo cột mỗi lần chạy nên chạy lại (replay) không xóa nhầm
      deleteWhere_(w.sheet, w.col, w.values);
    } else if (w.mode === 'update') {
      var keyU = sheetSchema_(w.sheet).key;
      var rn = findRowNums_(w.sheet, keyU, w.row[keyU])[0];
      if (!rn) throw apiError_('RECOVERY_REQUIRED', { missing: w.sheet });
      if (replay && w.row.record_version !== undefined) {
        var cur = readRowAt_(w.sheet, rn);
        if ((cur.record_version || 0) >= w.row.record_version) return;
      }
      if (w.partial) writeCells_(w.sheet, rn, w.row); else writeRow_(w.sheet, rn, w.row);
    }
  });
  Object.keys(inserts).forEach(function (s) { insertRows_(s, inserts[s]); });
}

var OP_RESULT_MAX_ = 45000; // một ô Google Sheets tối đa 50 000 ký tự

/**
 * Kết quả ghi vào Operations.result_json để trả lại khi app gửi lại cùng thao tác. Dài quá một ô (mẫu nhiều hạng mục, cách kiểm dài) thì bỏ
 * phần lớn nhất trước (vd items), giữ mã và record_version, đánh dấu trimmed — trước d1.46 lỗi ở đây làm app báo lỗi dù đã lưu xong.
 */
function opResultJson_(result) {
  var s = JSON.stringify(result || null);
  if (s.length <= OP_RESULT_MAX_) return s;
  var o = Object.assign({}, result), cut = [];
  while (s.length > OP_RESULT_MAX_) {
    var big = '', n = 0;
    Object.keys(o).forEach(function (k) { var l = k === 'trimmed' ? 0 : (JSON.stringify(o[k]) || '').length; if (l > n) { n = l; big = k; } });
    if (!big) return 'null';
    delete o[big];
    cut.push(big);
    o.trimmed = cut;
    s = JSON.stringify(o);
  }
  return s;
}

/* ---------------- Thao tác đứt giữa chừng (d1.47) ----------------
 * Google lỗi giữa lượt ghi → Operations còn PREPARED. App gửi lại cùng mã thao tác, máy chủ xem lần trước đã ghi tới đâu:
 *  - chưa ghi dòng nào → bỏ dòng Operations dở, chạy lại từ đầu (kiểm lại phiên bản, trùng kỳ, khóa ngày… theo dữ liệu bây giờ);
 *  - đã ghi một phần / hết → ghi nốt theo ý định đã lưu, cấp mốc đồng bộ mới cho mọi dòng của thao tác để máy khác nhận được.
 * Trước đó: luôn ghi theo ý định cũ (thành hai phiếu một kỳ, mất bản sửa mà báo đã lưu), phiếu dài thì kẹt RECOVERY_REQUIRED mãi.
 */
var OP_CELL_MAX_ = 48000; // một ô tối đa 50 000 ký tự
var OP_CELLS_ = ['intent_json', 'progress_json', 'result_json']; // ý định dài chia ra 3 ô (progress_json, result_json trống khi chưa xong)

/** Dấu gọn để biết đã ghi tới đâu khi không lưu đủ dòng: dòng sửa đầu + cuối, dòng thêm đầu tiên của mỗi bảng (mỗi bảng thêm bằng một lần ghi) */
function opMarks_(writes) {
  var mark = function (w) {
    var k = sheetSchema_(w.sheet).key, r = w.row, up = w.mode === 'update';
    return { s: w.sheet, k: r[k], v: up ? r.record_version : 0, t: (up ? r.updated_at : r.created_at) || '', b: (up ? r.updated_by : r.created_by) || '' };
  };
  var ups = writes.filter(function (w) { return w.mode === 'update' && w.row.record_version !== undefined; });
  var seen = {}, ins = [];
  writes.forEach(function (w) { if (w.mode === 'insert' && !seen[w.sheet]) { seen[w.sheet] = true; ins.push(mark(w)); } });
  return (ups.length ? [mark(ups[0])] : []).concat(ups.length > 1 ? [mark(ups[ups.length - 1])] : []).concat(ins);
}

/** Dòng của dấu đã được chính thao tác này ghi chưa (so người ghi + lúc ghi: người khác có thể đã ghi cùng số phiên bản) */
function opMarkDone_(m) {
  var cur = findOne_(m.s, sheetSchema_(m.s).key, m.k);
  if (!cur) return false;
  if (!m.v) return String(cur.created_at || '') === String(m.t) && String(cur.created_by || '') === String(m.b);
  return Number(cur.record_version || 0) === Number(m.v) && String(cur.updated_at || '') === String(m.t) && String(cur.updated_by || '') === String(m.b);
}

/** Ô ý định của dòng Operations mới: {intent_json, progress_json?, result_json?} */
function opIntentCells_(plan, su, audit) {
  var out = {};
  var pack = function (o) {
    var s = JSON.stringify(o);
    if (s.length <= OP_CELL_MAX_) { out.intent_json = s; return true; }
    var cells = [], i = 0;
    while (i < s.length && cells.length < OP_CELLS_.length) {
      // Bọc thành chuỗi JSON nên dấu " dài thêm: thu khúc cho vừa ô
      var n = Math.min(s.length - i, OP_CELL_MAX_), c;
      while (JSON.stringify(c = s.slice(i, i + n)).length + 20 > OP_CELL_MAX_) n = Math.floor(n * 0.9);
      cells.push(c); i += n;
    }
    if (i < s.length) return false;
    cells.forEach(function (c2, j) { out[OP_CELLS_[j]] = JSON.stringify(j ? c2 : { parts: cells.length, p: c2 }); });
    return true;
  };
  if (!plan.noReplay && pack({ writes: plan.writes, state: su, audit: audit, result: plan.result })) return out;
  var lite = { no_writes: true, marks: opMarks_(plan.writes), state: su, audit: audit ? { user_id: audit.user_id, device_id: audit.device_id, action: audit.action, entity_type: audit.entity_type,
    entity_id: audit.entity_id, operation_id: audit.operation_id, reason: audit.reason, auth_basis: audit.auth_basis } : null };
  if (pack(Object.assign({ result: JSON.parse(opResultJson_(plan.result)) }, lite))) return out;
  pack(lite);
  return out;
}

/** Ý định đã lưu của dòng Operations còn PREPARED (ghép các khúc) */
function opIntent_(ex) {
  var it = ex.intent_json;
  if (!it || !it.parts) return it || {};
  try { return JSON.parse([it.p, ex.progress_json, ex.result_json].slice(0, it.parts).join('')); } catch (e) { return {}; }
}

/** NONE: lần trước chưa ghi dòng nào · PART: đã ghi một phần (hoặc không rõ) · ALL: đã ghi hết */
function opProgress_(ex, it) {
  if (it.writes && it.writes.some(function (w) { return w.mode === 'delete'; })) return 'PART'; // xóa hẳn: chạy lại không hại
  var marks = it.writes ? opMarks_(it.writes) : it.marks;
  if (marks) {
    var done = marks.map(opMarkDone_);
    if (!done.some(Boolean)) return 'NONE';
    return done[done.length - 1] ? 'ALL' : 'PART';
  }
  // Phiếu dài kẹt từ trước d1.47 (không lưu ý định): xem dòng lượt kiểm
  if (ex.entity_type === 'RUN') {
    var run = findOne_('Runs', 'run_id', ex.entity_id);
    if (!run || Number(run.record_version || 0) <= Number(ex.expected_version || 0)) return 'NONE';
  }
  return 'PART';
}

/** Phiếu đã có người sửa sau lượt đứt: bản sửa đó đã tính lại bất thường, không ghi nốt bất thường của bản cũ (thành hai dòng một mục) */
function dropStaleAbnormals_(writes) {
  var newer = {};
  writes.forEach(function (w) {
    if (w.sheet !== 'Runs' || w.mode !== 'insert') return;
    var cur = findOne_('Runs', 'run_id', w.row.run_id);
    if (cur && Number(cur.record_version || 0) > Number(w.row.record_version || 0)) newer[w.row.run_id] = true;
  });
  return writes.filter(function (w) { return !(w.sheet === 'Abnormals' && w.row && newer[w.row.run_id]); });
}

function resumePrepared_(ctx, ex) {
  var it = opIntent_(ex);
  var prog = opProgress_(ex, it);
  if (prog === 'NONE') { deleteWhere_('Operations', 'operation_id', [ex.operation_id]); return null; }
  if (!it.writes && !(it.no_writes && prog === 'ALL')) throw apiError_('RECOVERY_REQUIRED', { operation_state: 'PREPARED' });
  var st = readState_();
  var oldRev = Number(ex.sync_revision || 0), rev = Number(stateGet_(st, 'sync_revision', 0)) + 1;
  if (it.writes) {
    it.writes = dropStaleAbnormals_(it.writes);
    it.writes.forEach(function (w) { if (w.row && w.row.sync_revision !== undefined) w.row.sync_revision = rev; });
    applyWrites_(it.writes, true);
  }
  var su = {};
  Object.keys(it.state || {}).forEach(function (k) {
    var v = it.state[k], tb = /^table_rev\.(.+)$/.exec(k);
    // Mốc đồng bộ mới: máy khác có thể đã qua mốc cũ (thao tác khác ghi trong lúc này) nên không bao giờ hỏi lại các dòng mốc cũ
    if (tb) { su[k] = ['INT', rev]; bumpRowsRev_(tb[1], oldRev, rev); return; }
    if (k === 'sync_revision' || k === 'settings_rev') { su[k] = ['INT', rev]; return; }
    if (k === 'data_rev') { su[k] = ['INT', Number(stateGet_(st, k, 0)) + 1]; return; }
    if (v[0] === 'INT' && Number(stateGet_(st, k, 0)) >= Number(v[1])) return;
    su[k] = v;
  });
  if (Object.keys(su).length) stateWrite_(st, su, ctx.user.user_id);
  if (it.audit) writeAudit_(it.audit);
  var res = it.result || null;
  writeCells_('Operations', ex.__row, {
    state: 'COMMITTED', result_code: 'OK', committed_at: isoVN_(now_()), sync_revision: rev, progress_json: '', result_json: opResultJson_(res)
  });
  return { ok: true, code: 'DUPLICATE_OPERATION', state: 'COMMITTED', data: res, record_version: res ? res.record_version : null };
}

/** Các dòng mang mốc đồng bộ `from` → mốc `to` (ghi theo khối dòng liền nhau) */
function bumpRowsRev_(name, from, to) {
  if (!from || sheetSchema_(name).cols.indexOf('sync_revision') < 0) return;
  var blocks = [];
  readCols_(name, ['sync_revision']).forEach(function (r) {
    if (Number(r.sync_revision || 0) !== from) return;
    var b = blocks[blocks.length - 1];
    if (b && r.__row === b.end + 1) b.end = r.__row; else blocks.push({ start: r.__row, end: r.__row });
  });
  var ci = hdr_(name).idx.sync_revision;
  blocks.forEach(function (b) {
    var v = [];
    for (var i = b.start; i <= b.end; i++) v.push([to]);
    sh_(name).getRange(b.start, ci + 1, v.length, 1).setValues(v);
  });
}

/**
 * Thực hiện một thao tác ghi có xác nhận COMMITTED.
 * opts.build(st) chạy dưới khóa ghi, trả {writes, state, result, audit, record_version, noReplay}.
 *  - writes: [{sheet, mode:'insert'|'update', row, partial?}] hoặc {sheet, mode:'delete', col, values} (xóa hẳn dòng có cột col ∈ values)
 *  - state: {khóa SystemState: [kiểu, giá trị]} (vd code_seq)
 *  - noReplay: không lưu nội dung các dòng vào Operations (mã PIN băm, dữ liệu rất dài), chỉ lưu dấu (opMarks_)
 *  - audit: {action, entity_type, entity_id, before_json, after_json, reason}
 */
function executeWrite_(ctx, opts) {
  var req = ctx.req;
  var hash = payloadHash_(ctx);
  return withWriteLock_(function () {
    // Bảo trì vừa bật: ghi đã qua bước kiểm ở dispatcher cũng dừng dưới khóa ghi
    if (PropertiesService.getScriptProperties().getProperty('MAINTENANCE_MODE') === 'true') throw apiError_('SYSTEM_MAINTENANCE');
    var ex = findOne_('Operations', 'operation_id', req.operation_id);
    var prev = ex ? existingOpResponse_(ctx, ex, hash) : null;
    if (prev) return prev;
    var st = readState_();
    var plan = opts.build(st);
    var rev = Number(stateGet_(st, 'sync_revision', 0)) + 1;
    var nowIso = isoVN_(now_());
    var touched = {};
    plan.writes.forEach(function (w) {
      if (w.row && sheetSchema_(w.sheet).cols.indexOf('sync_revision') >= 0) w.row.sync_revision = rev;
      touched[w.sheet] = true;
    });
    var su = plan.state || {};
    su.sync_revision = ['INT', rev];
    Object.keys(touched).forEach(function (s) { su['table_rev.' + s] = ['INT', rev]; });
    var audit = null;
    if (plan.audit) {
      audit = {
        user_id: ctx.user.user_id, device_id: req.device_id, action: req.action, entity_type: plan.audit.entity_type,
        entity_id: plan.audit.entity_id, before_json: plan.audit.before_json || null, after_json: plan.audit.after_json || null,
        operation_id: req.operation_id, reason: plan.audit.reason || '', auth_basis: plan.audit.auth_basis || authBasis_(ctx)
      };
    }
    var cells = opIntentCells_(plan, su, audit);
    var opRow = {
      operation_id: req.operation_id, user_id: ctx.user.user_id, device_id: isUuidV4_(req.device_id) ? req.device_id : '',
      entity_type: opts.entity_type || '', entity_id: opts.entity_id || '',
      expected_version: req.expected_version === undefined ? '' : req.expected_version, received_at: nowIso,
      state: 'PREPARED', result_code: '', sync_revision: rev, committed_at: '', dataset_epoch: sysProps_().dataset_epoch,
      action: req.action, payload_hash: hash, intent_json: cells.intent_json, progress_json: cells.progress_json || '', result_json: cells.result_json || ''
    };
    insertRows_('Operations', [opRow]);
    applyWrites_(plan.writes, false);
    stateWrite_(st, su, ctx.user.user_id);
    if (audit) writeAudit_(audit);
    writeCells_('Operations', opRow.__row, Object.assign({
      state: 'COMMITTED', result_code: 'OK', committed_at: isoVN_(now_()), result_json: opResultJson_(plan.result)
    }, cells.progress_json ? { progress_json: '' } : {}));
    return { ok: true, code: 'OK', state: 'COMMITTED', data: plan.result || null, record_version: plan.record_version };
  });
}

/* ---------------- Mã hiển thị (3.3) ---------------- */

var MANUAL_CODE_RE_ = /^[A-Z0-9][A-Z0-9._\/-]{0,31}$/;

function codeExists_(sheet, col, code) {
  return findRowNums_(sheet, col, code).length > 0;
}

/**
 * Cấp mã hiển thị dưới khóa ghi (mã máy chủ cấp, không nhập tay).
 * su: object state update để ghi bộ đếm. Trả mã.
 */
function allocCode_(st, su, kind, bizDate) {
  var pat = CODE_PATTERNS[kind];
  var ym = pat.yymm ? yymm_(bizDate || now_()) : '';
  var key = 'code_seq.' + pat.prefix + (pat.yymm ? '.' + ym : '');
  var n = Number(stateGet_(st, key, 0));
  var code;
  for (var guard = 0; guard < 100000; guard++) {
    n++;
    var num = String(n);
    while (num.length < pat.digits) num = '0' + num;
    code = pat.prefix + '-' + (pat.yymm ? ym + '-' : '') + num;
    if (!pat.sheet || !codeExists_(pat.sheet, pat.col, code)) break;
  }
  st.map[key] = n;
  su[key] = ['INT', n];
  return code;
}

/** Bộ cột C cho dòng mới */
function cNew_(ctx, row) {
  var nowIso = isoVN_(now_());
  row.dataset_epoch = sysProps_().dataset_epoch;
  row.record_version = 1;
  row.created_at = nowIso; row.created_by = ctx.user.user_id;
  row.updated_at = nowIso; row.updated_by = ctx.user.user_id;
  row.archived_at = '';
  return row;
}

function cUpdate_(ctx, row) {
  row.record_version = (row.record_version || 0) + 1;
  row.updated_at = isoVN_(now_());
  row.updated_by = ctx.user.user_id;
  return row;
}

/** So expected_version với bản trên máy chủ (dưới khóa) */
function assertVersion_(ctx, current, entityType, sheet) {
  var ev = ctx.req.expected_version;
  if (ev === undefined || ev === null || Number(ev) !== Number(current.record_version || 0)) {
    var server = projectRow_(ctx, current);
    throw apiError_('VERSION_CONFLICT', { entity_type: entityType, server: server, server_version: current.record_version });
  }
}

/** Ghi lỗi validation cho ID client tạo (3.3) */
function assertNewId_(sheet, field, id) {
  if (!isUuidV4_(id)) throw validationError_([fieldError_(field, 'ID_INVALID')]);
  if (findRowNums_(sheet, sheetSchema_(sheet).key, id).length) throw validationError_([fieldError_(field, 'ID_EXISTS')]);
}

/* ---------------- Dịch máy (2.3) ---------------- */

/** Commit Excel không dịch (2.3 quy tắc 9): trường cần dịch đặt PENDING cho runBackgroundJobs */
var MT_DEFER_ = false;

function mtEnabled_() {
  if (!setting_('machine_translation_enabled')) return false;
  var paused = parseTime_(sysStateCached_().mt_paused_until);
  return !(paused && paused.getTime() > now_().getTime());
}

/** Dịch một chuỗi; lỗi thì trả null. Cache theo SHA-256(nguồn + chiều). */
function mtTranslate_(text, from, to) {
  if (!text) return '';
  if (isTestEnv_() && prop_('TEST_MT_FAIL') === 'true') return null;
  var ck = 'mt:' + b64url_(sha256_(from + '>' + to + ':' + text));
  var c = cache_().get(ck);
  if (c !== null && c !== undefined) return c;
  try {
    var out = LanguageApp.translate(text, from === 'zh' ? 'zh-CN' : from, to === 'zh' ? 'zh-CN' : to, { contentType: 'text' });
    if (out && out.length < 90000) cache_().put(ck, out, 21600);
    return out;
  } catch (e) {
    var msg = String(e && e.message || e);
    if (/quota|limit|too many/i.test(msg)) {
      try {
        withWriteLock_(function () {
          var st = readState_();
          stateWrite_(st, { mt_paused_until: ['DATETIME', isoVN_(new Date(now_().getTime() + 86400000))] });
        });
        cache_().remove('sys:state');
      } catch (e2) { /* bỏ qua */ }
    }
    return null;
  }
}

/**
 * Điền bên còn thiếu của các cặp trường *_vi/*_zh theo 2.3 (quy tắc 1, 5, 7).
 * fields: tên trường gốc (vd ['name']). current: bản ghi hiện có (khi sửa) hoặc null.
 * Trả {values: {name_vi, name_zh}, meta: i18n_meta mới}. Gọi NGOÀI khóa ghi.
 */
function applyTranslations_(sheet, fields, input, current) {
  var noMt = NO_MT_FIELDS[sheet] || [];
  var meta = current && current.i18n_meta ? clone_(current.i18n_meta) : {};
  var values = {};
  var budgetEnd = now_().getTime() + setting_('mt_sync_budget_seconds') * 1000;
  var nowIso = isoVN_(now_());
  var has = function (k) { return Object.prototype.hasOwnProperty.call(input, k) && input[k] !== undefined && input[k] !== null; };

  function oneSide(f, src, text) {
    var kv = f + '_vi', kz = f + '_zh';
    values[kv] = src === 'vi' ? text : '';
    values[kz] = src === 'zh' ? text : '';
    if (noMt.indexOf(f) >= 0) { meta[f] = { src: src, state: 'MANUAL_REQUIRED', at: nowIso }; return; }
    var tgt = src === 'vi' ? 'zh' : 'vi';
    // Cả chuỗi trùng thuật ngữ đã duyệt: lấy từ điển, không cần dịch máy (2.3 quy tắc 4)
    var g = glossaryExact_(text, src, tgt);
    if (g) { values[tgt === 'zh' ? kz : kv] = g; meta[f] = { src: src, state: 'GLOSSARY', at: nowIso }; return; }
    if (MT_DEFER_ || !mtEnabled_() || now_().getTime() > budgetEnd) { meta[f] = { src: src, state: 'PENDING', at: nowIso }; return; }
    var out = translateText_(text, src, tgt);
    if (out) {
      values[tgt === 'zh' ? kz : kv] = out.text;
      meta[f] = { src: src, state: out.state, at: nowIso };
    } else {
      meta[f] = { src: src, state: 'PENDING', at: nowIso };
    }
  }

  fields.forEach(function (f) {
    var kv = f + '_vi', kz = f + '_zh';
    var curVi = current ? trimStr_(current[kv]) : '', curZh = current ? trimStr_(current[kz]) : '';
    var newVi = has(kv) ? trimStr_(input[kv]) : curVi;
    var newZh = has(kz) ? trimStr_(input[kz]) : curZh;
    var m = meta[f] || null;

    if (current && m && (m.state === 'MACHINE' || m.state === 'PENDING')) {
      var src = m.src, tgt = src === 'vi' ? 'zh' : 'vi';
      var srcNew = src === 'vi' ? newVi : newZh, srcCur = src === 'vi' ? curVi : curZh;
      var tgtNew = tgt === 'vi' ? newVi : newZh, tgtCur = tgt === 'vi' ? curVi : curZh;
      var tgtTouched = has(f + '_' + tgt) && tgtNew !== '' && tgtNew !== tgtCur;
      if (tgtTouched) {
        if (!srcNew) { oneSide(f, tgt, tgtNew); return; }
        values[kv] = newVi; values[kz] = newZh;
        meta[f] = { src: src, state: 'HUMAN', at: nowIso };
        return;
      }
      if (!srcNew) { values[kv] = ''; values[kz] = ''; delete meta[f]; return; }
      if (srcNew !== srcCur || m.state === 'PENDING') { oneSide(f, src, srcNew); return; }
      values[kv] = curVi; values[kz] = curZh;
      return;
    }

    if (newVi && newZh) {
      values[kv] = newVi; values[kz] = newZh;
      if (!current || newVi !== curVi || newZh !== curZh || !m) {
        meta[f] = { src: m ? m.src : (has(kv) ? 'vi' : 'zh'), state: 'HUMAN', at: nowIso };
      }
      return;
    }
    if (!newVi && !newZh) { values[kv] = ''; values[kz] = ''; delete meta[f]; return; }
    var s1 = newVi ? 'vi' : 'zh';
    var t1 = newVi || newZh;
    if (current && m && m.state === 'MANUAL_REQUIRED' && t1 === (s1 === 'vi' ? curVi : curZh)) {
      values[kv] = newVi; values[kz] = newZh;
      return;
    }
    oneSide(f, s1, t1);
  });
  // Đã dùng "Gợi ý dịch" và người dùng tick đã kiểm tra: HUMAN kèm assisted (2.3)
  (Array.isArray(input.i18n_assisted) ? input.i18n_assisted : []).forEach(function (f) {
    if (fields.indexOf(f) >= 0 && meta[f] && meta[f].state === 'HUMAN') meta[f].assisted = true;
  });
  return { values: values, meta: meta };
}

/** Kiểm bắt buộc một thứ tiếng (3.9) */
function requireOneLang_(errs, input, current, f) {
  var vi = input[f + '_vi'] !== undefined ? trimStr_(input[f + '_vi']) : (current ? trimStr_(current[f + '_vi']) : '');
  var zh = input[f + '_zh'] !== undefined ? trimStr_(input[f + '_zh']) : (current ? trimStr_(current[f + '_zh']) : '');
  if (!vi && !zh) errs.push(fieldError_(f, 'REQUIRED_ONE_LANGUAGE'));
}

/* ---------------- Chiếu dữ liệu ra client ---------------- */

/** Bỏ khóa nội bộ, gắn tên người */
function projectRow_(ctx, row) {
  if (!row) return null;
  var out = {};
  Object.keys(row).forEach(function (k) { if (k !== '__row') out[k] = row[k]; });
  return annotateNames_(out);
}

/* ---------------- Ghi của hệ thống (trigger, lấy thiết bị từ M&E, dịch nền) ---------------- */

/**
 * Ghi các dòng không qua thao tác người dùng: tăng sync_revision, table_rev của bảng đã ghi (để app đồng bộ thấy),
 * không có Operations. Gọi dưới khóa ghi hoặc tự lấy khóa. audit: {action, entity_type, entity_id, after_json} (tùy chọn).
 */
function systemWrite_(writes, audit) {
  if (!writes.length) return 0;
  return withWriteLock_(function () {
    var st = readState_();
    var rev = Number(stateGet_(st, 'sync_revision', 0)) + 1;
    var touched = {};
    writes.forEach(function (w) {
      if (w.row && sheetSchema_(w.sheet).cols.indexOf('sync_revision') >= 0) w.row.sync_revision = rev;
      touched[w.sheet] = true;
    });
    var su = { sync_revision: ['INT', rev] };
    Object.keys(touched).forEach(function (s) { su['table_rev.' + s] = ['INT', rev]; });
    try {
      applyWrites_(writes, false);
      stateWrite_(st, su, SYSTEM_USER);
    } catch (e) {
      // Google lỗi khi có thể đã ghi vài dòng: vẫn tăng mốc, không thì các dòng đó không tới máy nào (lần sau so lại thấy đã khớp nên không ghi nữa)
      try { stateWrite_(readState_(), su, SYSTEM_USER); } catch (e2) { /* lỗi kéo dài */ }
      throw e;
    }
    if (audit) writeAudit_({ user_id: SYSTEM_USER, action: audit.action, entity_type: audit.entity_type || '', entity_id: audit.entity_id || '', before_json: null, after_json: audit.after_json || null, auth_basis: 'SYSTEM' });
    return rev;
  });
}

/** Bộ cột C cho dòng do hệ thống tạo */
function cNewSystem_(row) {
  var nowIso = isoVN_(now_());
  row.dataset_epoch = sysProps_().dataset_epoch;
  row.record_version = 1;
  row.created_at = nowIso; row.created_by = SYSTEM_USER;
  row.updated_at = nowIso; row.updated_by = SYSTEM_USER;
  row.archived_at = '';
  return row;
}
