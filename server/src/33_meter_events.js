/* 33_meter_events: Điện nước Phiên 3 (d1.9) — sự kiện đồng hồ (thay / đặt lại / đổi hệ số, duyệt có PIN, mở giai đoạn mới) và
 * sửa nhiều chỉ số một lượt (dời ngày / hủy). Chép ý từ M&E d4.44 (meterEventCreate_, meterEventApprove_, readingBulk_), viết lại theo
 * lõi Checksheet: cấp 2/3/4, khu vực phụ trách, executeWrite_. Sự kiện cần schema 1.2.0 (sheet MeterEvents, chạy migrateSchema). */

var READING_BULK_MAX_ = 200;

/** Máy chủ đã chạy migrateSchema có sheet MeterEvents (schema ≥ 1.2.0) */
function meterEventReady_(st) {
  try {
    var v = st ? stateGet_(st, 'schema_version', '') : sysStateCached_().schema_version;
    return cmpVersion_(v || '0', METER_EVENT_SCHEMA_) >= 0;
  } catch (e) { return false; }
}

function assertMeterEventReady_() {
  assertMeterReady_();
  if (!meterEventReady_()) throw validationError_([fieldError_('event_id', 'MIGRATE_REQUIRED')]);
}

/** Sự kiện của một đồng hồ (mới nhất trước); [] khi chưa migrate */
function meterEventsOf_(meterId) {
  if (!meterEventReady_()) return [];
  return findAll_('MeterEvents', 'meter_id', meterId).filter(function (e) { return !e.archived_at; })
    .sort(function (a, b) { return tms_(b.event_at) - tms_(a.event_at) || String(b.created_at).localeCompare(String(a.created_at)); });
}

/** Số hợp lệ lớn nhất của giai đoạn tới lúc ms (số chốt không được nhỏ hơn) */
function maxValidUntil_(reads, segId, ms) {
  var low = null;
  reads.forEach(function (r) {
    if (r.archived_at || r.meter_segment_id !== segId || r.status !== 'VALID' || tms_(r.measured_at) > ms) return;
    if (low === null || milli_(r.cumulative_value) > milli_(low)) low = r.cumulative_value;
  });
  return low;
}

/* ---------------- Sự kiện đồng hồ ---------------- */

/**
 * meter.event.create (cấp 2+, khu vực mình; cần mạng): {event_id, meter_id, event_type: REPLACE | RESET | MULTIPLIER_CHANGE, event_at,
 * closing_value (số chốt đồng hồ cũ), opening_value (số mở; đổi hệ số = số chốt), new_serial? (thay), new_multiplier? (thay; đổi hệ số:
 * bắt buộc, khác hệ số đang dùng), note_vi/zh?}. Chờ duyệt; mỗi đồng hồ một sự kiện chờ duyệt (EVENT_PENDING). Lúc sự kiện phải sau
 * đầu giai đoạn hiện tại; số chốt không nhỏ hơn chỉ số hợp lệ đã ghi trước lúc đó (EVENT_CLOSING_TOO_LOW).
 */
function meterEventCreate_(ctx) {
  assertMeterEventReady_();
  var p = ctx.req.payload || {};
  var errs = [];
  if (!isUuidV4_(p.event_id)) errs.push(fieldError_('event_id', 'ID_INVALID'));
  if (!isUuidV4_(p.meter_id)) errs.push(fieldError_('meter_id', p.meter_id ? 'ID_INVALID' : 'REQUIRED'));
  if (METER_EVENT_TYPES_.indexOf(p.event_type) < 0) errs.push(fieldError_('event_type', p.event_type ? 'INVALID_VALUE' : 'REQUIRED'));
  if (!p.event_at) errs.push(fieldError_('event_at', 'REQUIRED')); else checkTimeField_(p, 'event_at', errs);
  var blank = function (v) { return v === undefined || v === null || v === ''; };
  var closing = meterNum_(p.closing_value);
  if (closing === null) errs.push(fieldError_('closing_value', blank(p.closing_value) ? 'REQUIRED' : 'INVALID_VALUE'));
  var opening = p.event_type === 'MULTIPLIER_CHANGE' ? closing : meterNum_(p.opening_value);
  if (opening === null && p.event_type !== 'MULTIPLIER_CHANGE') errs.push(fieldError_('opening_value', blank(p.opening_value) ? 'REQUIRED' : 'INVALID_VALUE'));
  var newMult = null;
  if (!blank(p.new_multiplier) && p.event_type !== 'RESET') {
    newMult = meterNum_(p.new_multiplier, MULTIPLIER_MAX_);
    if (newMult === null || newMult === 0) errs.push(fieldError_('new_multiplier', 'INVALID_VALUE'));
  }
  if (p.event_type === 'MULTIPLIER_CHANGE' && blank(p.new_multiplier)) errs.push(fieldError_('new_multiplier', 'REQUIRED'));
  if (p.new_serial !== undefined && String(p.new_serial).length > 80) errs.push(fieldError_('new_serial', 'INVALID_VALUE'));
  ['note_vi', 'note_zh'].forEach(function (f) { if (p[f] !== undefined && String(p[f] || '').length > 300) errs.push(fieldError_(f, 'INVALID_VALUE')); });
  if (Number(ctx.req.expected_version || 0) !== 0) errs.push(fieldError_('expected_version', 'INVALID_VALUE'));
  if (errs.length) throw validationError_(errs);
  var m0 = meterOrThrow_(p.meter_id);
  assertMeterArea_(ctx, m0);
  var tr = (trimStr_(p.note_vi) || trimStr_(p.note_zh)) ? applyTranslations_('MeterEvents', ['note'], p, null) : null;
  return executeWrite_(ctx, {
    entity_type: 'METER_EVENT', entity_id: p.event_id,
    build: function () {
      if (findRowNums_('MeterEvents', 'event_id', p.event_id).length) throw validationError_([fieldError_('event_id', 'ID_EXISTS')]);
      var m = meterOrThrow_(p.meter_id);
      if (m.active === false) throw validationError_([fieldError_('meter_id', 'METER_INACTIVE')]);
      if (meterEventsOf_(m.meter_id).some(function (e) { return e.status === 'PENDING_APPROVAL'; })) throw validationError_([fieldError_('meter_id', 'EVENT_PENDING')]);
      var all = findAll_('MeterReadings', 'meter_id', m.meter_id).filter(function (r) { return !r.archived_at; });
      var segs = segsFromBaseline_(meterSegments_(m.meter_id), all);
      var cur = segs[segs.length - 1];
      var at = normTime_(p.event_at), ms = tms_(at);
      if (!cur || ms <= tms_(cur.start_at)) throw validationError_([fieldError_('event_at', 'EVENT_TIME_INVALID')]);
      assertMeterOpen_(at, m, 'event_at', meterLocks_());
      var oldMult = Number(cur.multiplier);
      var nm = newMult === null ? oldMult : newMult;
      if (p.event_type === 'MULTIPLIER_CHANGE' && milli_(nm) === milli_(oldMult)) throw validationError_([fieldError_('new_multiplier', 'MULTIPLIER_SAME')]);
      var low = maxValidUntil_(all, cur.segment_id, ms);
      if (low !== null && milli_(closing) < milli_(low)) throw validationError_([fieldError_('closing_value', 'EVENT_CLOSING_TOO_LOW')]);
      var oldSerial = String(cur.serial || m.serial || '');
      var row = cNew_(ctx, {
        event_id: p.event_id, meter_id: m.meter_id, event_type: p.event_type, event_at: at, old_serial: oldSerial,
        new_serial: p.event_type === 'REPLACE' ? trimStr_(p.new_serial) : oldSerial, closing_value: closing, opening_value: opening,
        old_segment_id: cur.segment_id, new_segment_id: '', old_multiplier: oldMult, new_multiplier: nm, status: 'PENDING_APPROVAL',
        approved_by: '', approved_at: '', reject_reason: '', note_vi: tr ? tr.values.note_vi : '', note_zh: tr ? tr.values.note_zh : '',
        i18n_meta: tr ? tr.meta : {}
      });
      return {
        writes: [{ sheet: 'MeterEvents', mode: 'insert', row: row }],
        result: { entity_type: 'METER_EVENT', entity_id: row.event_id, record_version: 1, status: row.status, record: projectRow_(ctx, row) },
        record_version: 1,
        audit: { entity_type: 'METER', entity_id: m.meter_id, before_json: null, after_json: { event_id: row.event_id, event_type: row.event_type, event_at: at, closing_value: closing, opening_value: opening, new_multiplier: nm, new_serial: row.new_serial } }
      };
    }
  });
}

/**
 * meter.event.approve (cấp 3/4, PIN, khu vực mình): {event_id, decision: APPROVE | REJECT, reason (từ chối; Quản trị tự duyệt sự kiện
 * mình lập)}. Người lập không tự duyệt (EVENT_SELF), trừ Quản trị (cấp 4) ghi lý do — như M&E d4.34.
 * Duyệt: đóng giai đoạn cũ (số chốt, end_at = lúc sự kiện), mở giai đoạn mới (số mở, hệ số, serial), ghi hai chỉ số SEGMENT_CLOSING /
 * SEGMENT_OPENING đúng lúc sự kiện; chỉ số thường ghi sau lúc sự kiện chuyển sang giai đoạn mới (trùng đúng lúc sự kiện thì hủy — số
 * chốt thay thế) và được xét lại trạng thái. Đồng hồ nhận hệ số, serial, giai đoạn hiện tại mới.
 */
function meterEventApprove_(ctx) {
  assertMeterEventReady_();
  var p = ctx.req.payload || {};
  var errs = [];
  if (['APPROVE', 'REJECT'].indexOf(p.decision) < 0) errs.push(fieldError_('decision', p.decision ? 'INVALID_VALUE' : 'REQUIRED'));
  if (p.decision === 'REJECT' && !trimStr_(p.reason)) errs.push(fieldError_('reason', 'REQUIRED'));
  if (String(p.reason || '').length > 300) errs.push(fieldError_('reason', 'INVALID_VALUE'));
  if (!isUuidV4_(p.event_id)) errs.push(fieldError_('event_id', 'ID_INVALID'));
  if (errs.length) throw validationError_(errs);
  return executeWrite_(ctx, {
    entity_type: 'METER_EVENT', entity_id: p.event_id,
    build: function () {
      var ev = findOne_('MeterEvents', 'event_id', p.event_id);
      if (!ev || ev.archived_at) throw apiError_('NOT_FOUND');
      var m = meterOrThrow_(ev.meter_id);
      assertMeterArea_(ctx, m);
      var basis = authBasis_(ctx);
      if (ev.created_by === ctx.user.user_id) {
        if (Number(ctx.user.role_level) < 4) throw validationError_([fieldError_('event_id', 'EVENT_SELF')]);
        if (!trimStr_(p.reason)) throw validationError_([fieldError_('reason', 'REQUIRED')]);
        basis = 'SELF_APPROVAL_ADMIN';
      }
      assertVersion_(ctx, ev, 'METER_EVENT', 'MeterEvents');
      if (ev.status !== 'PENDING_APPROVAL') throw validationError_([fieldError_('status', 'STATUS_INVALID')]);
      var e2 = clone_(ev); delete e2.__row;
      var writes = [];
      if (p.decision === 'REJECT') {
        e2.status = 'REJECTED'; e2.reject_reason = trimStr_(p.reason).slice(0, 300);
        e2.approved_by = ctx.user.user_id; e2.approved_at = isoVN_(now_());
        cUpdate_(ctx, e2);
        writes.push({ sheet: 'MeterEvents', mode: 'update', row: e2 });
      } else {
        var all = findAll_('MeterReadings', 'meter_id', m.meter_id).filter(function (r) { return !r.archived_at; });
        var segs = segsFromBaseline_(meterSegments_(m.meter_id), all);
        var cur = segs[segs.length - 1];
        var ms = tms_(ev.event_at);
        if (!cur || cur.segment_id !== ev.old_segment_id || ms <= tms_(cur.start_at)) throw validationError_([fieldError_('event_at', 'EVENT_TIME_INVALID')]);
        // Duyệt đóng/mở giai đoạn và chuyển chỉ số sau lúc sự kiện: lúc sự kiện thuộc / trước tháng đã chốt → không duyệt được (từ chối được)
        var lc = meterLocks_();
        assertMeterOpen_(ev.event_at, m, 'event_at', lc);
        var low = maxValidUntil_(all, cur.segment_id, ms);
        if (low !== null && milli_(ev.closing_value) < milli_(low)) throw validationError_([fieldError_('closing_value', 'EVENT_CLOSING_TOO_LOW')]);
        // Serial sửa sau lúc lập sự kiện (nhập nhầm): theo serial hiện tại; chỉ thay đồng hồ mới có serial mới (d1.51)
        e2.old_serial = String(cur.serial || m.serial || '');
        if (ev.event_type !== 'REPLACE') e2.new_serial = e2.old_serial;
        var newSegId = uuid_();
        var oldSeg = clone_(cur); delete oldSeg.__row;
        oldSeg.end_at = ev.event_at; oldSeg.closing_value = ev.closing_value; oldSeg.status = 'CLOSED';
        cUpdate_(ctx, oldSeg);
        var newSeg = cNew_(ctx, {
          segment_id: newSegId, meter_id: m.meter_id, serial: e2.new_serial || '', start_at: ev.event_at, end_at: '',
          opening_value: ev.opening_value, closing_value: '', multiplier: Number(ev.new_multiplier), event_id: ev.event_id, status: 'ACTIVE',
          seq_no: Number(cur.seq_no) + 1
        });
        var mk = function (segId, kind, value, mult) {
          return cNew_(ctx, {
            reading_id: uuid_(), meter_id: m.meter_id, meter_segment_id: segId, measured_at: ev.event_at, cumulative_value: value,
            multiplier_at_reading: mult, reading_user_id: ev.created_by, status: 'VALID', note_vi: '', note_zh: '', i18n_meta: {},
            reading_kind: kind, event_id: ev.event_id, edit_reason: '', void_reason: ''
          });
        };
        var closeR = mk(cur.segment_id, 'SEGMENT_CLOSING', ev.closing_value, Number(cur.multiplier));
        var openR = mk(newSegId, 'SEGMENT_OPENING', ev.opening_value, Number(ev.new_multiplier));
        // Chỉ số thường ghi sau lúc sự kiện (đã ghi trước khi duyệt) thuộc giai đoạn mới; trùng đúng lúc sự kiện: hủy (số chốt thay thế)
        var moved = [], keep = [];
        all.forEach(function (r) {
          if (r.meter_segment_id === cur.segment_id && tms_(r.measured_at) >= ms && (r.reading_kind || 'REGULAR') === 'REGULAR') {
            var r2 = clone_(r); delete r2.__row;
            r2.meter_segment_id = newSegId; r2.multiplier_at_reading = Number(ev.new_multiplier);
            if (r2.status !== 'VOID' && tms_(r2.measured_at) === ms) { r2.status = 'VOID'; r2.void_reason = 'Trùng lúc sự kiện đồng hồ · 与表计事件同时'; }
            moved.push(r2);
          } else keep.push(r);
        });
        var mm = clone_(m); delete mm.__row;
        mm.current_segment_id = newSegId; mm.serial = newSeg.serial; mm.multiplier = Number(ev.new_multiplier);
        cUpdate_(ctx, mm);
        e2.status = 'APPROVED'; e2.approved_by = ctx.user.user_id; e2.approved_at = isoVN_(now_()); e2.new_segment_id = newSegId;
        if (basis === 'SELF_APPROVAL_ADMIN') e2.reject_reason = '';
        cUpdate_(ctx, e2);
        writes.push({ sheet: 'MeterEvents', mode: 'update', row: e2 });
        writes.push({ sheet: 'MeterSegments', mode: 'update', row: oldSeg });
        writes.push({ sheet: 'MeterSegments', mode: 'insert', row: newSeg });
        writes.push({ sheet: 'Meters', mode: 'update', row: mm });
        writes.push({ sheet: 'MeterReadings', mode: 'insert', row: closeR });
        writes.push({ sheet: 'MeterReadings', mode: 'insert', row: openR });
        var bySeg = {};
        bySeg[cur.segment_id] = keep.filter(function (r) { return r.meter_segment_id === cur.segment_id; }).concat([closeR]);
        bySeg[newSegId] = moved.concat([openR]);
        var skip = {};
        moved.forEach(function (r) { skip[r.reading_id] = r; });
        skip[closeR.reading_id] = closeR; skip[openR.reading_id] = openR;
        recheckSegments_(ctx, bySeg, writes, skip, meterLockedUntil_(m, lc));
        moved.forEach(function (r) { cUpdate_(ctx, r); writes.push({ sheet: 'MeterReadings', mode: 'update', row: r }); });
      }
      return {
        writes: writes,
        result: { entity_type: 'METER_EVENT', entity_id: e2.event_id, status: e2.status, record_version: e2.record_version, record: projectRow_(ctx, e2) },
        record_version: e2.record_version,
        audit: {
          entity_type: 'METER', entity_id: ev.meter_id, before_json: { event_id: ev.event_id, status: ev.status },
          after_json: { event_id: ev.event_id, event_type: ev.event_type, status: e2.status, new_segment_id: e2.new_segment_id || undefined },
          reason: trimStr_(p.reason).slice(0, 300), auth_basis: basis
        }
      };
    }
  });
}

/* ---------------- Sửa nhiều chỉ số (reading.bulk) ---------------- */

/**
 * reading.bulk (cấp 3/4 + PIN, khu vực mình; M&E d4.39 — chép sổ giấy theo "ngày chốt" làm lệch một ngày, sửa từng số rất lâu):
 * {meter_id, reading_ids: [...] (1–200), op: SHIFT | VOID, days (SHIFT: −7…7, khác 0), time? 'HH:MM' (SHIFT: đặt giờ đọc, trống = giữ giờ),
 *  reason, versions?: {reading_id: record_version}} — một lượt ghi, một dòng nhật ký; lỗi ở dòng nào thì không ghi gì.
 * SHIFT: dời lúc đọc thêm `days` ngày; chặn: chỉ số đã hủy, số mở/chốt do sự kiện (mốc gốc dời được nếu vẫn là số sớm nhất của giai
 * đoạn đầu), thời điểm tương lai, trùng lúc đọc, rơi vào cùng ngày với chỉ số khác (trước đó khác ngày), đảo thứ tự (số hợp lệ thành
 * "cần xem lại"). VOID: hủy các chỉ số thường. Lỗi theo dòng: field reading_ids, row = vị trí trong reading_ids.
 */
function readingBulk_(ctx) {
  assertMeterReady_();
  var p = ctx.req.payload || {};
  var errs = [];
  var ids = Array.isArray(p.reading_ids) ? p.reading_ids.map(String) : [];
  var uniq = {};
  ids.forEach(function (id) { uniq[id] = true; });
  if (!isUuidV4_(p.meter_id)) errs.push(fieldError_('meter_id', p.meter_id ? 'ID_INVALID' : 'REQUIRED'));
  if (!ids.length || ids.length > READING_BULK_MAX_ || Object.keys(uniq).length !== ids.length || ids.some(function (id) { return !isUuidV4_(id); })) {
    errs.push(fieldError_('reading_ids', ids.length ? 'INVALID_VALUE' : 'REQUIRED'));
  }
  if (p.op !== 'SHIFT' && p.op !== 'VOID') errs.push(fieldError_('op', p.op ? 'INVALID_VALUE' : 'REQUIRED'));
  var days = Number(p.days);
  if (p.op === 'SHIFT' && !(days >= -7 && days <= 7 && days !== 0 && Math.floor(days) === days)) errs.push(fieldError_('days', 'INVALID_VALUE'));
  var hm = p.op === 'SHIFT' && p.time !== undefined && p.time !== null && p.time !== '' ? String(p.time) : '';
  if (hm && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hm)) errs.push(fieldError_('time', 'INVALID_VALUE'));
  var reason = trimStr_(p.reason);
  if (!reason) errs.push(fieldError_('reason', 'REQUIRED'));
  if (reason.length > 300) errs.push(fieldError_('reason', 'INVALID_VALUE'));
  if (errs.length) throw validationError_(errs);
  var m0 = meterOrThrow_(p.meter_id);
  assertMeterArea_(ctx, m0);
  return executeWrite_(ctx, {
    entity_type: 'METER', entity_id: p.meter_id,
    build: function () {
      var m = meterOrThrow_(p.meter_id);
      var all = findAll_('MeterReadings', 'meter_id', m.meter_id).filter(function (r) { return !r.archived_at; });
      var segs = segsFromBaseline_(meterSegments_(m.meter_id), all);
      var firstSeg = segs[0] || null;
      var byId = {};
      all.forEach(function (r) { byId[r.reading_id] = r; });
      var vers = p.versions && typeof p.versions === 'object' ? p.versions : {};
      var rowErrs = [];
      var bad = function (i, code) { rowErrs.push(fieldError_('reading_ids', code, i)); };
      var dayOf = function (iso) { return isoVN_(parseTime_(iso)).slice(0, 10); };
      var nowMs = nowEffMs_();
      var moved = {}, olds = {};
      var segUpd = null;
      var lc = meterLocks_();
      var lockedAt = function (i, iso) {
        var lk = lc.act.length || archiveUntil_() ? meterLockAt_(iso, m, lc) : null;
        if (lk) rowErrs.push(monthLockedErr_('reading_ids', lk.ym, i));
        return !!lk;
      };
      var shifted = function (r) {
        var at = isoVN_(new Date(tms_(r.measured_at) + days * 86400000));
        return hm ? normTime_(at.slice(0, 10) + 'T' + hm + ':00+07:00') : at;
      };
      // Dời cả mốc gốc về trước: giai đoạn đầu bắt đầu từ lúc mới của mốc gốc — các chỉ số dời cùng xét theo đó (d1.51)
      var ob = p.op === 'SHIFT' ? baselineReading_(all, firstSeg) : null;
      if (ob && !ob.event_id && ids.indexOf(ob.reading_id) >= 0 && tms_(shifted(ob)) < tms_(firstSeg.start_at)) {
        segs = [Object.assign({}, firstSeg, { start_at: shifted(ob) })].concat(segs.slice(1));
        firstSeg = segs[0];
      }
      ids.forEach(function (id, i) {
        var r = byId[id];
        if (!r) { bad(i, 'NOT_FOUND'); return; }
        if (vers[id] !== undefined && Number(vers[id]) !== Number(r.record_version || 0)) {
          throw apiError_('VERSION_CONFLICT', { entity_type: 'METER_READING', server: projectRow_(ctx, r), server_version: r.record_version });
        }
        if (r.status === 'VOID') { bad(i, 'READING_VOID'); return; }
        if (lockedAt(i, r.measured_at)) return;
        var kind = r.reading_kind || 'REGULAR';
        // Mốc gốc (số mở giai đoạn đầu, không do sự kiện) dời được; số mở/chốt do sự kiện thì không
        var baseline = kind === 'SEGMENT_OPENING' && !r.event_id && firstSeg && r.meter_segment_id === firstSeg.segment_id;
        if (kind !== 'REGULAR' && !(p.op === 'SHIFT' && baseline)) { bad(i, 'SEGMENT_BOUND_FIXED'); return; }
        var row = clone_(r); delete row.__row;
        olds[id] = { measured_at: r.measured_at, status: r.status, segment: r.meter_segment_id };
        if (p.op === 'VOID') {
          row.status = 'VOID'; row.void_reason = reason.slice(0, 300);
        } else {
          var at = shifted(r);
          var ms = tms_(at);
          if (ms > nowMs + 5 * 60000) { bad(i, 'READING_FUTURE'); return; }
          if (lockedAt(i, at)) return;
          var seg = segmentAt_(segs, ms);
          if (!seg) { bad(i, 'READING_BEFORE_START'); return; }
          if (baseline && seg.segment_id !== firstSeg.segment_id) { bad(i, 'SEGMENT_BOUND_FIXED'); return; }
          // Mốc gốc dời: giai đoạn đầu bắt đầu theo mốc gốc (như reading.edit)
          if (baseline) { segUpd = clone_(firstSeg); delete segUpd.__row; segUpd.start_at = at; }
          row.measured_at = at;
          row.meter_segment_id = seg.segment_id;
          row.multiplier_at_reading = seg.multiplier;
        }
        row.edit_reason = reason.slice(0, 300);
        moved[id] = row;
      });
      if (rowErrs.length) throw validationError_(rowErrs);
      var replaced = all.map(function (x) { return moved[x.reading_id] || x; });
      var live = replaced.filter(function (x) { return x.status !== 'VOID'; });
      if (p.op === 'SHIFT') {
        ids.forEach(function (id, i) {
          var row = moved[id];
          var ms = tms_(row.measured_at), d = dayOf(row.measured_at), d0 = dayOf(olds[id].measured_at);
          if (readingDuplicate_(replaced, row.meter_segment_id, ms, row.reading_id)) { bad(i, 'READING_DUPLICATE'); return; }
          // Rơi vào cùng ngày với một chỉ số khác (trước khi dời hai số khác ngày) → số đầu ngày dùng để tính đổi ngầm: chặn.
          // Số chốt/mở do sự kiện vốn nằm cùng ngày với số thường: không tính là trùng ngày
          var clash = live.some(function (y) {
            if (y.reading_id === id || y.event_id || dayOf(y.measured_at) !== d) return false;
            var y0 = olds[y.reading_id] ? olds[y.reading_id].measured_at : y.measured_at;
            return dayOf(y0) !== d0;
          });
          if (clash) { bad(i, 'READING_SAME_DAY'); return; }
          if (row.reading_kind === 'SEGMENT_OPENING' && live.some(function (y) { return y.reading_id !== id && y.meter_segment_id === row.meter_segment_id && tms_(y.measured_at) < ms; })) {
            bad(i, 'SEGMENT_BOUND_FIXED');
          }
        });
        if (rowErrs.length) throw validationError_(rowErrs);
      }
      var writes = [];
      var bySeg = {};
      ids.forEach(function (id) { bySeg[olds[id].segment] = true; bySeg[moved[id].meter_segment_id] = true; });
      Object.keys(bySeg).forEach(function (sid) { bySeg[sid] = replaced.filter(function (x) { return x.meter_segment_id === sid; }); });
      var skip = {};
      ids.forEach(function (id) { skip[id] = moved[id]; });
      recheckSegments_(ctx, bySeg, writes, skip, meterLockedUntil_(m, lc));
      if (p.op === 'SHIFT') {
        // Đảo thứ tự: số đang hợp lệ (dời hoặc không) thành "cần xem lại" → chặn, không ghi gì
        ids.forEach(function (id, i) { if (olds[id].status === 'VALID' && moved[id].status === 'NEEDS_REVIEW') bad(i, 'READING_ORDER'); });
        writes.forEach(function (w) {
          if (w.row.status !== 'NEEDS_REVIEW') return;
          var at0 = byId[w.row.reading_id];
          if (at0 && at0.status === 'VALID') rowErrs.push(fieldError_('reading_ids', 'READING_ORDER', null));
        });
        if (rowErrs.length) throw validationError_(rowErrs);
      }
      ids.forEach(function (id) { cUpdate_(ctx, moved[id]); writes.unshift({ sheet: 'MeterReadings', mode: 'update', row: moved[id] }); });
      if (segUpd) { cUpdate_(ctx, segUpd); writes.push({ sheet: 'MeterSegments', mode: 'update', row: segUpd }); }
      var items = ids.map(function (id) { var r = moved[id]; return { reading_id: id, measured_at: r.measured_at, status: r.status, record_version: r.record_version }; });
      return {
        writes: writes,
        result: { entity_type: 'METER', entity_id: m.meter_id, op: p.op, count: ids.length, items: items },
        record_version: null,
        audit: {
          entity_type: 'METER', entity_id: m.meter_id, reason: reason,
          before_json: { op: p.op, items: ids.map(function (id) { return { reading_id: id, measured_at: olds[id].measured_at, status: olds[id].status }; }) },
          after_json: { op: p.op, days: p.op === 'SHIFT' ? days : undefined, time: hm || undefined, items: items.map(function (x) { return { reading_id: x.reading_id, measured_at: x.measured_at, status: x.status }; }) }
        }
      };
    }
  });
}
