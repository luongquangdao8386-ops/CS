/* 42_meter_loss: Điện nước Phiên 5 (d1.27) — thất thoát điện nước: báo Trưởng bộ phận ở Chờ xử lý, ghi cách xử lý (lấy ý M&E d4.26).
 *
 * meter.balanceAlerts {} (cấp 3+, cần mạng, chỉ đọc): cân bằng tổng – nhánh của tháng vừa kết thúc (theo ngày giờ VN) cho các đồng hồ tổng
 *   trong khu vực phụ trách. Trả dòng OVER (vượt ngưỡng) / UNDER (nhánh lớn hơn tổng) và dòng đã ghi cách xử lý (kèm note). Sang tháng mới
 *   thì báo của tháng trước tự hết (như M&E). Số tính trên máy chủ (cần chỉ số cả tháng, điện thoại chỉ giữ 45 ngày); đệm 10 phút.
 * meter.balanceNote {ym, meter_id, resolution_vi|resolution_zh} (cấp 3+, cần mạng): ghi/sửa cách xử lý của một đồng hồ tổng trong một
 *   tháng — một dòng BalanceNotes mỗi đồng hồ mỗi tháng (note_id cố định), lần đầu expected_version 0, sửa = record_version. Giữ số liệu lúc
 *   ghi (kết quả, %, ngưỡng). Tháng phải đã hết; tháng đã chốt → MONTH_LOCKED; cần schema 1.6.0 (migrateSchema).
 * Báo cáo tháng điện nước (meter.report / PDF / hồ sơ tháng) in thêm bảng "Cách xử lý thất thoát" (35_meter_report.js utilBalanceNotes_).
 */

var BAL_ALERT_TTL_S_ = 600;
var BAL_NOTE_MAX_ = 500;

/** Tháng vừa kết thúc theo ngày VN: 'yyyy-mm' */
function prevMonthYm_() {
  return addDaysIso_(todayVN_().slice(0, 8) + '01', -1).slice(0, 7);
}

/** note_id cố định của (tháng, đồng hồ tổng): ghi lại không tạo dòng trùng */
function balNoteId_(ym, meterId) { return isoUuid_('balance-note|' + ym + '|' + meterId); }

/** Cách xử lý đã ghi của tháng ym: {meter_id: dòng BalanceNotes}; {} khi chưa migrate */
function balanceNotesOf_(ym) {
  if (!balReady_()) return {};
  var out = {};
  readRows_('BalanceNotes').forEach(function (n) { if (!n.archived_at && String(n.ym) === ym) out[n.meter_id] = n; });
  return out;
}

/** Bản gọn gửi app / in báo cáo */
function balNoteOut_(n, dir) {
  var u = dir[n.resolved_by];
  var num = function (v) { return v === '' || v === null || v === undefined ? null : Number(v); };
  return {
    note_id: n.note_id, ym: String(n.ym), meter_id: n.meter_id, status: n.status, consumption: num(n.consumption), children_sum: num(n.children_sum),
    loss: num(n.loss), pct: num(n.pct), tol: num(n.tol), resolution_vi: n.resolution_vi || '', resolution_zh: n.resolution_zh || '',
    resolved_by: n.resolved_by || '', resolved_by_name: u ? u.display_name || '' : '', resolved_at: n.resolved_at || '', record_version: Number(n.record_version || 0)
  };
}

/** Gắn `note` (cách xử lý đã ghi) vào các dòng cân bằng của tháng ym */
function balanceNotesAttach_(rows, ym) {
  var notes = balanceNotesOf_(ym);
  if (!Object.keys(notes).length) return rows;
  var dir = userDirectory_();
  rows.forEach(function (r) { if (notes[r.meter_id]) r.note = balNoteOut_(notes[r.meter_id], dir); });
  return rows;
}

/**
 * Cân bằng tháng ym của mọi đồng hồ tổng (mọi khu vực — lọc khu vực phụ trách sau). only: {meter_id: true} để tính vài đồng hồ.
 * Đồng hồ tổng chưa bắt đầu hoặc đã ngừng trước tháng đó thì bỏ (meterBalance_).
 */
function balanceMonthAll_(ym, only) { // đồng hồ như trong tháng ym (metersInYm_): khu vực, đồng hồ tổng, ngưỡng lúc chốt
  var pr = meterPeriodOf_('MONTH', ym + '-01');
  var a = pr[0], b = pr[1];
  var W = windowHours_();
  var all = metersInYm_(metersAll_(), ym);
  var hasKids = {};
  all.forEach(function (m) { if (m.parent_meter_id && m.parent_meter_id !== m.meter_id) hasKids[m.parent_meter_id] = true; });
  var mains = all.filter(function (m) { return hasKids[m.meter_id] && (!only || only[m.meter_id]); });
  if (!mains.length) return [];
  var isMain = {};
  mains.forEach(function (m) { isMain[m.meter_id] = true; });
  var calc = all.filter(function (m) { return isMain[m.meter_id] || isMain[m.parent_meter_id]; });
  var d = meterDataRange_(calc, boundaryMs_(a), boundaryMs_(addDaysIso_(b, 1)) + 86400000);
  return meterBalance_(d, calc, mains, a, b, W, nowEffMs_(), lossTolCfg_());
}

/** Khóa đệm kết quả: đổi khi đồng hồ / chỉ số / sự kiện / ghi chú / cài đặt đổi, sau 10 phút, khi lên bản máy chủ */
function balAlertKey_(ym) {
  var sm = readState_().map;
  var revs = ['Meters', 'MeterSegments', 'MeterReadings', 'MeterEvents', 'BalanceNotes', 'Settings', 'MonthLocks'].map(function (n) { return Number(sm['table_rev.' + n] || 0); }).join('.');
  return 'balal:' + ym + ':' + revs + ':' + (sm.schema_version || '') + ':' + Math.floor(now_().getTime() / (BAL_ALERT_TTL_S_ * 1000)) + ':' +
    SERVER_VERSION + ':' + String(sm.last_reset_at || '').slice(0, 19) + ':' + String(sm.last_restore_at || '').slice(0, 19);
}

/**
 * meter.balanceAlerts — báo thất thoát của tháng vừa kết thúc cho Chờ xử lý: {ym, period_start, period_end, migrated, items: [
 *   {meter_id, meter_code, name_vi, name_zh, utility_type, unit, area_id, consumption, children_sum, loss, pct, tol, tol_own, status, note}]}
 * items = đồng hồ OVER/UNDER (chưa hoặc đã ghi cách xử lý) + đồng hồ đã ghi cách xử lý (kể cả nay đã trong ngưỡng / thiếu số).
 */
function meterBalanceAlerts_(ctx) {
  assertMeterReady_();
  var ym = prevMonthYm_();
  var key = null, items = null;
  try {
    key = balAlertKey_(ym);
    var hit = cache_().get(key);
    if (hit) items = JSON.parse(hit);
  } catch (e) { key = null; }
  if (!items) {
    var rows = balanceNotesAttach_(balanceMonthAll_(ym), ym);
    items = rows.filter(function (r) { return r.status === 'OVER' || r.status === 'UNDER' || r.note; }).map(function (r) {
      return {
        meter_id: r.meter_id, meter_code: r.meter_code, name_vi: r.name_vi, name_zh: r.name_zh, utility_type: r.utility_type, unit: r.unit,
        area_id: r.area_id, consumption: r.consumption, children_sum: r.children_sum, loss: r.loss, pct: r.pct, tol: r.tol, tol_own: !!r.tol_own,
        status: r.status, note: r.note || null
      };
    });
    if (key) { try { cache_().put(key, JSON.stringify(items), BAL_ALERT_TTL_S_); } catch (e2) { /* quá cỡ: tính lại lần sau */ } }
  }
  var pr = meterPeriodOf_('MONTH', ym + '-01');
  return {
    ym: ym, period_start: pr[0], period_end: pr[1], migrated: balReady_(),
    items: items.filter(function (x) { return areaAllowed_(ctx.user, x.area_id); })
  };
}

/** meter.balanceNote — ghi/sửa cách xử lý thất thoát của một đồng hồ tổng trong một tháng đã hết */
function meterBalanceNote_(ctx) {
  assertMeterReady_();
  var p = ctx.req.payload || {};
  if (!balReady_()) throw validationError_([fieldError_('resolution', 'MIGRATE_REQUIRED')]);
  var ym = String(p.ym || '');
  var errs = [];
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) errs.push(fieldError_('ym', 'INVALID_VALUE'));
  else if (ym >= todayVN_().slice(0, 7)) errs.push(fieldError_('ym', 'MONTH_NOT_ENDED'));
  requireOneLang_(errs, p, null, 'resolution');
  ['resolution_vi', 'resolution_zh'].forEach(function (f) { if (p[f] !== undefined && String(p[f] || '').length > BAL_NOTE_MAX_) errs.push(fieldError_(f, 'INVALID_VALUE')); });
  if (errs.length) throw validationError_(errs);
  var m = meterOrThrow_(p.meter_id);
  // Khu vực của đồng hồ trong tháng đó (chuyển khu vực sau khi chốt: khu vực cũ, d1.52) — khớp danh sách meter.balanceAlerts
  assertMeterArea_(ctx, Object.assign({}, m, { area_id: meterAreaYm_(m, ym) }));
  assertMonthOpen_(ym + '-01', meterAreaYm_(m, ym), 'ym');
  var only = {};
  only[m.meter_id] = true;
  var row = balanceMonthAll_(ym, only).filter(function (r) { return r.meter_id === m.meter_id; })[0];
  if (!row) throw validationError_([fieldError_('meter_id', 'BAL_NO_CHILDREN')]);
  var noteId = balNoteId_(ym, m.meter_id);
  var cur0 = findOne_('BalanceNotes', 'note_id', noteId);
  var tr = applyTranslations_('BalanceNotes', ['resolution'], p, cur0 && !cur0.archived_at ? cur0 : null);
  return executeWrite_(ctx, {
    entity_type: 'BALANCE_NOTE', entity_id: noteId,
    build: function () {
      assertMonthOpen_(ym + '-01', meterAreaYm_(m, ym), 'ym');
      var cur = findOne_('BalanceNotes', 'note_id', noteId);
      var live = cur && !cur.archived_at;
      if (live || Number(ctx.req.expected_version || 0) !== 0) {
        if (!cur) throw apiError_('VERSION_CONFLICT', { entity_type: 'BALANCE_NOTE', server: null, server_version: 0 });
        assertVersion_(ctx, cur, 'BALANCE_NOTE', 'BalanceNotes');
      }
      var before = live ? clone_(cur) : null;
      if (before) delete before.__row;
      var snap = {
        ym: ym, meter_id: m.meter_id, utility_type: m.utility_type, status: row.status,
        consumption: row.consumption === null ? '' : row.consumption, children_sum: row.children_sum === null ? '' : row.children_sum,
        loss: row.loss === null ? '' : row.loss, pct: row.pct === null ? '' : row.pct, tol: row.tol,
        resolution_vi: tr.values.resolution_vi, resolution_zh: tr.values.resolution_zh, resolved_by: ctx.user.user_id, resolved_at: isoVN_(now_())
      };
      var out;
      if (cur) {
        out = Object.assign(clone_(cur), snap, { archived_at: '', i18n_meta: tr.meta });
        delete out.__row;
        cUpdate_(ctx, out);
      } else {
        out = cNew_(ctx, Object.assign({ note_id: noteId, i18n_meta: tr.meta }, snap));
      }
      var dir = userDirectory_();
      return {
        writes: [{ sheet: 'BalanceNotes', mode: cur ? 'update' : 'insert', row: out }],
        result: { note: balNoteOut_(out, dir), record_version: out.record_version }, record_version: out.record_version,
        audit: { entity_type: 'BALANCE_NOTE', entity_id: noteId, before_json: before, after_json: { ym: ym, meter_code: m.meter_code, status: row.status, pct: row.pct, tol: row.tol, resolution_vi: out.resolution_vi, resolution_zh: out.resolution_zh } }
      };
    }
  });
}
