/* 18_checks: ghi lượt kiểm (check.submit, chạy được từ hàng chờ offline) và dữ liệu bảng tháng của một máy (check.month).
 * Máy chủ tự đánh giá lại từng hạng mục theo tiêu chuẩn hiệu lực (không tin kết quả app gửi), lưu kèm tiêu chuẩn lúc kiểm,
 * mục Không đạt sinh dòng Abnormals (Trưởng bộ phận xử lý). */

/** Ngày đã được trưởng bộ phận xác nhận cho khu vực của máy → lượt kiểm khóa sửa */
function dayLocked_(workDate, areaId, confirms, macId) {
  return (confirms || findAll_('DayConfirms', 'work_date', workDate)).some(function (c) {
    return c.work_date === workDate && !c.archived_at && confirmCovers_(c, areaId, macId);
  });
}

/** Chuỗi giá trị đã nhập để hiện trong danh sách bất thường, báo cáo */
function valueText_(it, r) {
  var u = it.unit ? ' ' + it.unit : '';
  if (it.input_type === 'NUMBER') return r.value === null || r.value === undefined ? '' : fmtNumVi_(r.value) + u;
  if (it.input_type === 'THREE_PHASE') {
    if (!Array.isArray(r.values)) return '';
    return r.values.map(fmtNumVi_).join(' / ') + u + (r.imb !== undefined && r.imb !== null ? ' (' + fmtNumVi_(r.imb) + ' %)' : '');
  }
  if (it.input_type === 'CHOICE') {
    var c = (it.choices_json || []).filter(function (x) { return x.code === r.choice; })[0];
    return c ? (c.sym ? c.sym + ' ' : '') + (c.vi || c.zh) + (c.zh && c.vi ? ' · ' + c.zh : '') : '';
  }
  if (it.input_type === 'PASS_FAIL') return r.pass === true ? 'Đạt · 合格' : (r.pass === false ? 'Không đạt · 不合格' : '');
  return trimStr_(r.text);
}

/** Chuẩn hóa một kết quả nhập */
function normInput_(it, x) {
  x = x || {};
  var o = { note: trimStr_(x.note).slice(0, 500) };
  if (it.input_type === 'NUMBER') o.value = numOrNull_(x.value);
  else if (it.input_type === 'THREE_PHASE') {
    var v = Array.isArray(x.values) ? x.values : [];
    o.values = [0, 1, 2].map(function (i) { return numOrNull_(v[i]); });
    if (o.values.every(function (y) { return y === null; })) o.values = null;
  } else if (it.input_type === 'CHOICE') o.choice = trimStr_(x.choice).toUpperCase() || null;
  else if (it.input_type === 'PASS_FAIL') o.pass = x.pass === true ? true : (x.pass === false ? false : null);
  else if (it.input_type === 'TEXT') o.text = trimStr_(x.text).slice(0, 500);
  return o;
}

/**
 * Đánh giá cả lượt kiểm. Trả {results, counts, errs}.
 * opts: {offday, stored: {item_key: kết quả đang lưu của lượt}, oldRev: lượt theo phiên bản mẫu cũ}.
 * Mỗi kết quả lưu tên, kiểu nhập, tiêu chuẩn hiệu lực và chữ tiêu chuẩn lúc kiểm (sửa mẫu/tiêu chuẩn sau này không đổi kết quả cũ).
 */
function evaluateRun_(items, overrides, inputs, opts) {
  opts = opts || {};
  var byKey = {};
  (inputs || []).forEach(function (x) { if (x && x.item_key) byKey[x.item_key] = x; });
  var errs = [];
  var c = { filled: 0, total: 0, fail: 0, warn: 0, reqTotal: 0, reqFilled: 0, pmFilled: 0 };
  var results = [];
  var stopC = null, idle = []; // máy dừng (d1.67): lựa chọn Máy dừng của phiếu, các ô số để trống vì máy dừng
  items.forEach(function (ti) {
    var it = effItem_(ti, overrides);
    var pm = isPmItem_(ti);
    var was = opts.stored ? opts.stored[ti.item_key] : null;
    // Máy không có hạng mục này (bỏ ở Tiêu chuẩn riêng): không lưu, không tính vào đủ/thiếu — trừ khi app vẫn gửi giá trị (lượt cũ).
    // Việc bảo dưỡng định kỳ (d1.25): chỉ lưu khi phiếu có ghi (ngày có lịch / quá hạn), không tính vào đủ/thiếu của phần kiểm hằng ngày
    if ((it.off || pm) && !byKey[ti.item_key]) return;
    // Sửa lượt đã có: mục đã chấm giữ tiêu chuẩn lúc kiểm (d1.48)
    if (keepStd_(was, opts.oldRev)) it = storedItem_(ti, was);
    var i = results.length;
    var inp = normInput_(it, byKey[ti.item_key]);
    var j = judgeItem_(it, inp);
    var r = {
      item_key: ti.item_key, template_item_id: ti.template_item_id, step_no: ti.step_no, group_key: ti.group_key,
      name_vi: ti.name_vi, name_zh: ti.name_zh, input_type: it.input_type, unit: it.unit || '',
      std: {}, std_vi: stdText_(it, 'vi'), std_zh: stdText_(it, 'zh'), result: j.result, note: inp.note
    };
    STD_FIELDS_.forEach(function (f) { if (it[f] !== null && it[f] !== undefined && it[f] !== '') r.std[f] = it[f]; });
    ['value', 'values', 'choice', 'pass', 'text'].forEach(function (f) { if (inp[f] !== undefined) r[f] = inp[f]; });
    if (j.imb !== undefined) r.imb = j.imb;
    // Ký hiệu của lựa chọn (✓ ✗ △ ○ ● B…) lưu kèm để Bảng tháng, PDF in đúng ký hiệu như biểu giấy
    if (it.input_type === 'CHOICE' && inp.choice) {
      var ch = (it.choices_json || []).filter(function (x) { return x.code === inp.choice; })[0];
      if (ch && ch.sym) r.sym = ch.sym;
      if (ch && ch.code === 'STOP' && !pm) stopC = ch;
    }
    r.value_text = valueText_(it, r);
    if (it.overridden) r.overridden = true;
    if (pm) {
      r.pm = true; r.cycle = String(ti.cycle);
      if (j.result !== 'EMPTY') c.pmFilled++;
    } else {
      c.total++;
      if (j.result !== 'EMPTY') c.filled++;
      // Mục bắt buộc quyết định Xong/Kiểm dở; mục không bắt buộc (giờ có tải, hóa chất châm, "nếu có"…) để trống vẫn là Xong.
      // Ngày nghỉ theo lịch (d1.25): phiếu chỉ ghi việc bảo dưỡng vẫn là Xong (phần hằng ngày không phải kiểm)
      var req = it.required !== false && !opts.offday;
      if (req) { c.reqTotal++; if (j.result !== 'EMPTY') c.reqFilled++; }
      if (j.result === 'EMPTY' && idleAsked_(it, inp, byKey[ti.item_key], was)) idle.push({ r: r, req: req });
    }
    if (j.result === 'FAIL') { c.fail++; if (!r.note) errs.push(fieldError_('results.' + i + '.note', 'FAIL_NOTE_REQUIRED')); }
    if (j.result === 'WARN') c.warn++;
    results.push(r);
  });
  // Phiếu có mục Máy dừng: ô số để trống ghi ký hiệu B như biểu giấy, tính là đã ghi (không thành Kiểm dở)
  if (stopC) idle.forEach(function (o) {
    o.r.result = 'OK'; o.r.stop = true; o.r.sym = stopC.sym || 'B';
    o.r.value_text = valueText_({ input_type: 'CHOICE', choices_json: [stopC] }, { choice: 'STOP' });
    c.filled++;
    if (o.req) c.reqFilled++;
  });
  return { results: results, counts: c, errs: errs };
}

/**
 * Ô số (số đo, dòng 3 pha) để trống vì máy dừng (d1.67)? App gửi stop: true; app bản cũ không biết stop thì giữ như đang lưu
 * (không thì người bảo dưỡng ghi thêm vào phiếu người khác bị báo sửa mục của người khác).
 */
function idleAsked_(it, inp, x, was) {
  if (it.input_type === 'NUMBER' ? inp.value !== null : it.input_type !== 'THREE_PHASE' || inp.values) return false;
  return x && x.stop !== undefined ? x.stop === true : !!(was && was.stop);
}

/** Phần giá trị của một kết quả (so bản cũ – bản mới) */
function resultSig_(r) {
  if (!r) return '';
  return JSON.stringify([r.value === undefined ? null : r.value, r.values || null, r.choice || null, r.pass === undefined ? null : r.pass, r.text || '', r.note || '', !!r.stop]);
}
function resultHas_(r) { return !!r && ((r.result && r.result !== 'EMPTY') || !!trimStr_(r.note)); }

/**
 * Ghi người ghi từng kết quả (r.by, chỉ khi khác chủ phiếu) so với bản cũ: mục không đổi giữ người ghi cũ; mục đổi → người đang lưu.
 * limited (cấp 2 sửa phiếu người khác): mục người khác đã ghi mà bị đổi/bỏ → lỗi RESULT_NOT_YOURS (theo dòng).
 */
function attributeResults_(results, oldList, owner, me, limited) {
  var old = {};
  (oldList || []).forEach(function (r) { if (r && r.item_key) old[r.item_key] = r; });
  var errs = [];
  var mine = function (o) { return (o.by || owner) === me; };
  results.forEach(function (r, i) {
    var o = old[r.item_key];
    delete old[r.item_key];
    var by;
    if (o && resultSig_(o) === resultSig_(r)) by = o.by || owner;
    else {
      if (limited && o && resultHas_(o) && !mine(o)) errs.push(fieldError_('results.' + i, 'RESULT_NOT_YOURS'));
      by = me;
    }
    if (by && by !== owner) r.by = by; else delete r.by;
  });
  if (limited) Object.keys(old).forEach(function (k) { if (resultHas_(old[k]) && !mine(old[k])) errs.push(fieldError_('results', 'RESULT_NOT_YOURS')); });
  if (errs.length) throw validationError_(errs);
}

/** Runs.pm_json (d1.25): việc bảo dưỡng đã ghi trong lượt, gọn để báo cáo Kế hoạch – Thực hiện đọc cả năm không phải đọc results_json */
function pmRunJson_(results, owner) {
  var out = [];
  results.forEach(function (r) {
    if (!r.pm || r.result === 'EMPTY') return;
    var o = { k: r.item_key, r: r.result };
    if (r.sym) o.s = r.sym;
    if (r.by && r.by !== owner) o.b = r.by;
    out.push(o);
  });
  return out.length ? out : '';
}

/**
 * Việc bảo dưỡng ghi vào phiếu của phiên bản mẫu cũ (d1.48): mẫu được thêm phần bảo dưỡng sau khi phiếu hôm nay đã lưu thì phiên bản của
 * phiếu chưa có việc đó. Lấy hạng mục theo phiên bản hiện tại; việc đã ghi mà mẫu bỏ rồi thì dựng lại từ kết quả đang lưu.
 */
function pmExtraItems_(tpl, items, inputs, stored, oldRev) {
  var have = {}, want = [];
  items.forEach(function (it) { have[it.item_key] = true; });
  (Array.isArray(inputs) ? inputs : []).forEach(function (x) { if (x && x.item_key && !have[x.item_key]) { have[x.item_key] = true; want.push(x.item_key); } });
  if (!want.length) return [];
  var now = {};
  if (oldRev) templateItems_(tpl.template_id, tpl.revision).forEach(function (it) { now[it.item_key] = it; });
  return want.map(function (k) {
    if (now[k]) return isPmItem_(now[k]) ? now[k] : null;
    var r = stored[k];
    return r && r.pm ? { item_key: k, template_item_id: r.template_item_id, step_no: r.step_no, group_key: r.group_key, name_vi: r.name_vi, name_zh: r.name_zh,
      input_type: r.input_type, required: false, cycle: r.cycle } : null;
  }).filter(Boolean);
}

/** Ca đã bỏ (Quản trị bớt ca, mẫu bỏ ca) nhưng phiếu kiểm trước lần đổi cài đặt / sửa mẫu gần nhất: điện thoại mất mạng gửi muộn vẫn nhận (d1.48) */
function shiftWas_(tpl, shift, checkedAt) {
  var at = parseTime_(checkedAt);
  if (!/^[1-4]$/.test(shift) || !at) return false;
  var set = findOne_('Settings', 'setting_key', 'shifts_json');
  return [set && set.updated_at, tpl.updated_at].some(function (x) { var d = parseTime_(x); return !!d && at.getTime() < d.getTime(); });
}

/**
 * check.submit {run_id, assignment_id, template_revision, work_date, shift, checked_at, results:[…], note}
 * Lượt mới: expected_version 0. Sửa lượt đã có (cùng kỳ, chưa xác nhận ngày): expected_version = record_version hiện tại.
 */
function checkSubmit_(ctx) {
  var p = ctx.req.payload || {};
  if (!isUuidV4_(p.run_id)) throw validationError_([fieldError_('run_id', 'ID_INVALID')]);
  var cur = findOne_('Runs', 'run_id', p.run_id);
  var asg = findOne_('Assignments', 'assignment_id', cur ? cur.assignment_id : p.assignment_id);
  if (!asg) throw validationError_([fieldError_('assignment_id', 'NOT_ASSIGNED')]);
  var tpl = findOne_('Templates', 'template_id', asg.template_id);
  var mac = findOne_('Machines', 'machine_id', asg.machine_id);
  if (!tpl || !mac) throw validationError_([fieldError_('assignment_id', 'NOT_ASSIGNED')]);
  // Khu vực phụ trách: lượt mới, hoặc sửa lượt của người khác (Trưởng bộ phận); tự sửa lượt của mình thì được dù máy đã chuyển khu vực
  if (!cur || cur.checked_by !== ctx.user.user_id) assertMachineArea_(ctx, mac);
  if (!cur) {
    if (!asg.active || asg.archived_at) throw validationError_([fieldError_('assignment_id', 'NOT_ASSIGNED')]);
    if (!mac.active) throw validationError_([fieldError_('machine_id', 'MACHINE_INACTIVE')]);
    if (!tpl.active) throw validationError_([fieldError_('template_id', 'TEMPLATE_INACTIVE')]);
  }
  var rev = cur ? Number(cur.template_revision) : (Number(p.template_revision) || Number(tpl.revision));
  // Chủ phiếu sửa tiếp trên điện thoại khi bản đầu chưa gửi xong mà mẫu đã lên phiên bản (d1.48): bản sau theo phiên bản mới
  // (app chỉ gửi phiên bản mới hơn phiếu trong trường hợp này), không bỏ mất hạng mục mới; mục đã chấm vẫn giữ tiêu chuẩn lúc kiểm
  if (cur && cur.checked_by === ctx.user.user_id && Number(p.template_revision) === Number(tpl.revision) && Number(tpl.revision) > rev) rev = Number(tpl.revision);
  var items = templateItems_(tpl.template_id, rev);
  if (!items.length) throw validationError_([fieldError_('template_revision', 'REVISION_UNKNOWN')]);
  var stored = {};
  (cur && Array.isArray(cur.results_json) ? cur.results_json : []).forEach(function (r) { if (r && r.item_key) stored[r.item_key] = r; });
  var oldRev = rev !== Number(tpl.revision);
  items = items.concat(pmExtraItems_(tpl, items, p.results, stored, oldRev));
  // Kỳ kiểm: tính lại từ ngày làm việc và ca (không tin period_key app gửi)
  var wd = cur ? cur.work_date : trimStr_(p.work_date);
  var shift = cur ? String(cur.shift || '') : trimStr_(p.shift);
  var freq = tpl.frequency;
  var errs = [];
  if (!isDateStr_(wd)) errs.push(fieldError_('work_date', 'PERIOD_INVALID'));
  // Lượt mới: ca phải thuộc mẫu và còn trong giờ ca đang cài; sửa lượt đã có thì giữ ca cũ
  // (trừ phiếu kiểm trước lúc bớt ca mà điện thoại gửi muộn — shiftWas_)
  if (freq === 'SHIFT') { if (!cur && tplShifts_(tpl).indexOf(shift) < 0 && !shiftWas_(tpl, shift, p.checked_at)) errs.push(fieldError_('shift', 'PERIOD_INVALID')); } else shift = '';
  if (!errs.length && !cur) {
    var today = todayVN_();
    var back = Number(setting_('check_backdate_days') || 7);
    if (wd > addDaysIso_(today, 1)) errs.push(fieldError_('work_date', 'PERIOD_INVALID'));
    else if (wd < addDaysIso_(today, -back)) errs.push(fieldError_('work_date', 'PERIOD_TOO_OLD'));
    // Kỳ chưa bắt đầu (vd ca 3 lúc đang ca 1, đồng hồ điện thoại chạy nhanh): cho sớm tối đa 15 phút như app
    else if (periodSpan_(freq, { date: wd, last: wd }, shift).start > nowEffMs_() + 15 * 60000) errs.push(fieldError_('work_date', 'PERIOD_NOT_STARTED'));
  }
  if (errs.length) throw validationError_(errs);
  var periodKey = periodKey_(freq, wd, shift);
  var ev = evaluateRun_(items, asg.overrides_json, p.results, { offday: !!tplOffDay_(tpl, wd), stored: stored, oldRev: oldRev });
  if (ev.errs.length) throw validationError_(ev.errs);
  // Ô Sheet tối đa 50 000 ký tự: phiếu quá dài (rất nhiều ghi chú dài) báo rõ thay vì "Lỗi máy chủ"
  if (JSON.stringify(ev.results).length > 48000) throw validationError_([fieldError_('results', 'RESULTS_TOO_LARGE')]);
  var checkedAt = parseTime_(p.checked_at);
  if (!checkedAt || checkedAt.getTime() > now_().getTime() + 15 * 60000) checkedAt = now_();
  return executeWrite_(ctx, {
    entity_type: 'RUN', entity_id: p.run_id,
    build: function () {
      var now = findOne_('Runs', 'run_id', p.run_id);
      var lvl = Number(ctx.user.role_level);
      if (now) {
        assertVersion_(ctx, now, 'RUN', 'Runs');
      } else {
        // Chỉ đọc lượt của đúng gán mẫu + kỳ (không đọc mọi lượt cũ của gán mẫu: số lượt tăng mỗi ca)
        var dup = findAllWhere2_('Runs', 'period_key', periodKey, 'assignment_id', asg.assignment_id).filter(function (r) { return !r.archived_at; })[0];
        if (dup) throw apiError_('VALIDATION_ERROR', { existing: projectRow_(ctx, dup) }, [fieldError_('run_id', 'RUN_EXISTS')]);
      }
      var area = macAreaYm_(mac, String(wd).slice(0, 7));
      if (dayLocked_(wd, area, null, mac.machine_id)) throw validationError_([fieldError_('work_date', 'RUN_LOCKED')]);
      // Tháng đã chốt (d1.22): lượt mới, sửa lượt, bản offline gửi muộn đều bị từ chối
      assertMonthOpen_(wd, area, 'work_date');
      if (now) assertSpillOpen_(now, mac, 'work_date');
      // Ai ghi từng mục (d1.25): người bảo dưỡng ghi thêm việc bảo dưỡng vào phiếu người kiểm đã lưu (và ngược lại). Người kiểm cấp 2
      // không phải chủ phiếu chỉ được điền mục còn trống / sửa mục mình đã ghi; chủ phiếu và Trưởng bộ phận sửa được mọi mục (ghi tên người sửa)
      var others = !!now && now.checked_by !== ctx.user.user_id;
      var owner = now ? now.checked_by : ctx.user.user_id;
      attributeResults_(ev.results, now ? now.results_json : null, owner, ctx.user.user_id, others && lvl < 3);
      var row = Object.assign({}, now || {}, {
        run_id: p.run_id, machine_id: asg.machine_id, template_id: tpl.template_id, template_revision: rev, assignment_id: asg.assignment_id,
        frequency: freq, period_key: periodKey, work_date: wd, shift: shift,
        status: ev.counts.filled + ev.counts.pmFilled > 0 && ev.counts.reqFilled === ev.counts.reqTotal ? 'DONE' : 'PARTIAL', results_json: ev.results,
        filled_count: ev.counts.filled, total_count: ev.counts.total, fail_count: ev.counts.fail, warn_count: ev.counts.warn,
        checked_by: now ? now.checked_by : ctx.user.user_id, checked_at: now ? now.checked_at : isoVN_(checkedAt),
        note: others && lvl < 3 ? now.note || '' : trimStr_(p.note).slice(0, 500)
      });
      if (hdr_('Runs').cols.indexOf('pm_json') >= 0) row.pm_json = pmRunJson_(ev.results, row.checked_by);
      delete row.__row;
      if (now) cUpdate_(ctx, row); else cNew_(ctx, row);
      var writes = [{ sheet: 'Runs', mode: now ? 'update' : 'insert', row: row }];
      // Bất thường: một dòng mỗi mục Không đạt; mục hết Không đạt khi sửa lượt → Đã hủy; mục đã xử lý giữ nguyên
      var olds = now ? findAll_('Abnormals', 'run_id', p.run_id).filter(function (a) { return !a.archived_at; }) : [];
      var openByKey = {}, doneByKey = {}, prevSig = {};
      olds.forEach(function (a) {
        if (a.status === 'OPEN') openByKey[a.item_key] = a;
        else if (a.status === 'RESOLVED') doneByKey[a.item_key] = true;
      });
      (now && Array.isArray(now.results_json) ? now.results_json : []).forEach(function (o) { if (o.result === 'FAIL') prevSig[o.item_key] = resultSig_(o); });
      var abn = [];
      ev.results.forEach(function (r) {
        if (r.result !== 'FAIL') return;
        var a = openByKey[r.item_key];
        var fields = {
          run_id: p.run_id, machine_id: asg.machine_id, template_id: tpl.template_id, item_key: r.item_key, item_name_vi: r.name_vi,
          item_name_zh: r.name_zh, value_text: r.value_text, std_text: r.std_vi, result: 'FAIL', note: r.note, period_key: periodKey,
          work_date: wd, shift: shift
        };
        if (a) {
          delete openByKey[r.item_key];
          var u = Object.assign({}, a, fields);
          delete u.__row;
          cUpdate_(ctx, u);
          writes.push({ sheet: 'Abnormals', mode: 'update', row: u });
          abn.push(u);
        } else if (doneByKey[r.item_key] && prevSig[r.item_key] === resultSig_(r)) {
          // Đã xử lý và kết quả mục này không đổi (d1.46): người khác ghi thêm mục / thêm ảnh vào phiếu không báo lại lần nữa
          return;
        } else {
          var n = cNew_(ctx, Object.assign({ abnormal_id: uuid_(), reported_by: r.by || row.checked_by, reported_at: isoVN_(now_()), status: 'OPEN', resolution_vi: '', resolution_zh: '', resolved_by: '', resolved_at: '' }, fields));
          writes.push({ sheet: 'Abnormals', mode: 'insert', row: n });
          abn.push(n);
        }
      });
      Object.keys(openByKey).forEach(function (k) {
        var x = Object.assign({}, openByKey[k], { status: 'CANCELLED' });
        delete x.__row;
        cUpdate_(ctx, x);
        writes.push({ sheet: 'Abnormals', mode: 'update', row: x });
      });
      return {
        writes: writes,
        result: { run: projectRow_(ctx, row), abnormals: abn.map(function (a) { return projectRow_(ctx, a); }), record_version: row.record_version },
        record_version: row.record_version,
        audit: {
          entity_type: 'RUN', entity_id: p.run_id, before_json: now ? { fail_count: now.fail_count, status: now.status } : null,
          after_json: { machine_id: asg.machine_id, period_key: periodKey, status: row.status, fail_count: row.fail_count, warn_count: row.warn_count }
        }
      };
    }
  });
}

/** Dữ liệu một tháng của một máy (dòng gốc): lượt kiểm, bất thường, lý do bỏ sót, xác nhận ngày, gán mẫu, mẫu */
function monthData_(machineId, ym) {
  if (!/^\d{4}-\d{2}$/.test(ym)) throw validationError_([fieldError_('ym', 'INVALID_VALUE')]);
  assertNotArchived_(ym, 'ym');
  var macNow = findOne_('Machines', 'machine_id', machineId);
  if (!macNow) throw apiError_('NOT_FOUND');
  var mac = macInYm_(macNow, ym); // tháng đã chốt: khu vực lúc chốt (d1.49)
  var inMonth = function (r) { return inMonthPer_(r, ym) && !r.archived_at; };
  // Lọc theo máy + tháng trên hai cột trước, chỉ đọc trọn các dòng của tháng (không đọc mọi lượt kiểm từ trước tới nay của máy)
  // Tuần nối hai tháng (d1.46): lượt kiểm, bất thường, lý do của tuần đó thuộc cả hai tháng (inMonthPer_)
  var macMonth = function (r) { return r.machine_id === mac.machine_id && inMonthPer_(r, ym); };
  var perCols = ['machine_id', 'work_date', 'period_key'];
  var runs = readRowsWhere_('Runs', perCols, macMonth).filter(inMonth);
  var abn = readRowsWhere_('Abnormals', perCols, macMonth).filter(function (a) { return inMonth(a) && a.status !== 'CANCELLED'; });
  var missed = readRowsWhere_('MissedReasons', perCols, macMonth).filter(inMonth);
  var confirms = readRows_('DayConfirms').filter(function (c) { return inMonth(c) && confirmCovers_(c, mac.area_id, mac.machine_id); });
  var asg = findAll_('Assignments', 'machine_id', mac.machine_id).filter(function (a) { return !a.archived_at; });
  var tplIds = {};
  asg.forEach(function (a) { tplIds[a.template_id] = true; });
  runs.forEach(function (r) { tplIds[r.template_id] = true; });
  var templates = readRows_('Templates').filter(function (t) { return tplIds[t.template_id]; });
  var area = mac.area_id ? findOne_('Areas', 'area_id', mac.area_id) : null;
  // Tháng đang chốt có ảnh chụp lúc chốt (d1.33): mẫu, gán, lịch nghỉ như bản đã ký
  return dropRan_(dropSpill_(frozenMonth_({ machine: mac, area_now: macNow.area_id, area: area, ym: ym, runs: runs, abnormals: abn, missed: missed, confirms: confirms, assignments: asg, templates: templates })));
}

/** Bỏ lý do bỏ sót của kỳ sau đó đã có lượt kiểm (phiếu offline gửi muộn, ghi bù — d1.49); chạy sau frozenMonth_: tháng đã chốt giữ như lúc chốt */
function dropRan_(md) {
  var ran = {};
  md.runs.forEach(function (r) { ran[r.assignment_id + '|' + r.period_key] = true; });
  return Object.assign({}, md, { missed: md.missed.filter(function (m) { return !ran[m.assignment_id + '|' + m.period_key]; }) });
}

/**
 * Bản ghi của tuần nối hai tháng mà ngày làm việc ở tháng kia (d1.46) chỉ giữ khi biểu tuần đó có bảng trong tháng này
 * (theo lượt kiểm trong tháng và gán — dossierTplsOf_, như kế hoạch Hồ sơ tháng): biểu đã ngừng gán không ra bảng chỉ vì tuần chung.
 */
function dropSpill_(md) {
  var own = function (r) { return String(r.work_date || '').slice(0, 7) === md.ym; };
  if (md.runs.every(own) && md.abnormals.every(own) && md.missed.every(own)) return md;
  var tplById = {}, runsTpl = {}, keep = {};
  md.templates.forEach(function (t) { tplById[t.template_id] = t; });
  md.runs.filter(own).forEach(function (r) { runsTpl[r.template_id] = true; });
  dossierTplsOf_(md.machine, md.assignments, tplById, runsTpl, md.ym, '').forEach(function (t) { if (t.frequency === 'WEEK') keep[t.template_id] = true; });
  var f = function (r) { return own(r) || !!keep[r.template_id]; };
  return Object.assign({}, md, { runs: md.runs.filter(f), abnormals: md.abnormals.filter(f), missed: md.missed.filter(f) });
}

/** Xem tháng của một máy: người phụ trách khu vực hiện tại của máy, hoặc khu vực của máy trong tháng đó (đã chốt rồi mới chuyển, d1.49) */
function assertMonthRead_(ctx, md) {
  if (!areaAllowed_(ctx.user, md.area_now)) assertMachineAreaRead_(ctx, md.machine);
}

/** check.month {machine_id, ym} — lượt kiểm, bất thường, lý do bỏ sót, xác nhận ngày của một máy trong một tháng */
function checkMonth_(ctx) {
  var p = ctx.req.payload || {};
  var md = monthData_(p.machine_id, trimStr_(p.ym));
  assertMonthRead_(ctx, md);
  var pr = function (list) { return list.map(function (r) { return projectRow_(ctx, r); }); };
  var out = {
    machine: projectRow_(ctx, md.machine), area: md.area ? projectRow_(ctx, md.area) : null, ym: md.ym, runs: pr(md.runs), abnormals: pr(md.abnormals),
    missed: pr(md.missed), confirms: pr(md.confirms), assignments: pr(md.assignments), templates: pr(md.templates)
  };
  // Tháng đã chốt (d1.33): lịch nghỉ lúc chốt + hạng mục của phiên bản mẫu lúc chốt (app chỉ giữ phiên bản hiện tại)
  if (md.frz) {
    out.frz = { cal: md.frz.cal, at: md.frz.at, shifts: md.frz.shifts };
    out.items = [];
    md.templates.forEach(function (t) {
      if (md.frz.changed.indexOf(t.template_id) >= 0) out.items = out.items.concat(pr(templateItems_(t.template_id, t.revision)));
    });
  }
  return out;
}
