/* 13_sync: sync.bootstrap, sync.changes, sync.push, sync.getOperationStatus (cùng giao thức như M&E)
 * Lượt kiểm, bất thường, lý do bỏ sót, xác nhận ngày, ảnh chỉ gửi xuống máy trong runs_sync_days ngày gần nhất
 * (bất thường còn mở luôn gửi); tháng cũ hơn xem qua check.month (cần mạng).
 * Điện nước (d1.7): đồng hồ, giai đoạn gửi đủ (theo khu vực); chỉ số chỉ meter_sync_days ngày gần nhất (45) + lần hợp lệ mới nhất của
 * mỗi đồng hồ (màn nhập offline cần số trước); lịch sử cũ hơn xem qua meter.view. Máy chủ chưa chạy migrateSchema: bỏ qua. */

var SYNC_ENTITIES_ = [
  { type: 'AREA', sheet: 'Areas' },
  { type: 'MACHINE', sheet: 'Machines' },
  { type: 'LIBRARY_ITEM', sheet: 'LibraryItems' },
  { type: 'TEMPLATE', sheet: 'Templates' },
  { type: 'TEMPLATE_ITEM', sheet: 'TemplateItems', currentRev: true },
  { type: 'ASSIGNMENT', sheet: 'Assignments' },
  { type: 'RUN', sheet: 'Runs', window: true },
  { type: 'ABNORMAL', sheet: 'Abnormals', window: true },
  { type: 'MISSED', sheet: 'MissedReasons', window: true },
  { type: 'DAY_CONFIRM', sheet: 'DayConfirms', window: true },
  { type: 'DOCUMENT', sheet: 'Documents', window: true },
  { type: 'METER', sheet: 'Meters', meter: true },
  { type: 'METER_SEGMENT', sheet: 'MeterSegments', meter: true },
  { type: 'METER_READING', sheet: 'MeterReadings', meter: true, readWindow: true },
  // Sự kiện đồng hồ (d1.9, schema 1.2.0): gửi đủ theo khu vực (ít dòng; Chờ xử lý cần sự kiện chờ duyệt)
  { type: 'METER_EVENT', sheet: 'MeterEvents', meter: true, meterEvent: true },
  // Chốt tháng (d1.22, schema 1.4.0): gửi đủ (vài dòng mỗi tháng) — app khóa màn kiểm, nhập chỉ số, Chờ xử lý của tháng đã chốt
  { type: 'MONTH_LOCK', sheet: 'MonthLocks', lock: true }
];

function meterSyncFrom_() {
  return addDaysIso_(todayVN_(), -Math.max(7, Number(setting_('meter_sync_days') || 45)));
}

/** reading_id → true: lần đọc hợp lệ mới nhất (theo lúc đọc) của mỗi đồng hồ — giữ trên máy kể cả khi cũ hơn cửa sổ đồng bộ */
function latestReadingIds_(rows) {
  var best = {};
  rows.forEach(function (r) {
    if (r.archived_at || r.status !== 'VALID') return;
    var b = best[r.meter_id];
    if (!b || String(r.measured_at) > String(b.measured_at)) best[r.meter_id] = r;
  });
  var out = {};
  Object.keys(best).forEach(function (k) { out[best[k].reading_id] = true; });
  return out;
}

/** Chỉ số để đồng bộ: bảng nhỏ đọc cả bảng qua đệm; bảng lớn đọc vài cột trước rồi chỉ đọc trọn các dòng cần */
function meterReadingRows_(ent, aux, cursor) {
  if (sh_(ent.sheet).getLastRow() - 1 <= SYNC_BIG_ROWS_) {
    var rows = aux.tc.rows(ent.sheet);
    aux.latestReading = latestReadingIds_(rows);
    return rows;
  }
  var cols = readCols_(ent.sheet, ['meter_id', 'measured_at', 'status', 'sync_revision', 'archived_at']);
  aux.latestReading = latestReadingIds_(cols);
  if (!aux.meterFrom) aux.meterFrom = meterSyncFrom_();
  var nums = cols.filter(function (r) {
    if (cursor !== null && cursor !== undefined) return Number(r.sync_revision || 0) > cursor;
    return String(r.measured_at).slice(0, 10) >= aux.meterFrom || aux.latestReading[r.reading_id];
  }).map(function (r) { return r.__row; });
  return readRowsByNums_(ent.sheet, nums);
}

function syncFromDate_() {
  return addDaysIso_(todayVN_(), -Math.max(7, Number(setting_('runs_sync_days') || 40)));
}

/** Bảng có cửa sổ ngày (lượt kiểm…) lớn hơn số dòng này thì không đọc cả bảng khi đồng bộ (lượt kiểm ~6 KB/dòng, quá đệm) */
var SYNC_BIG_ROWS_ = 200;

/**
 * Các dòng của một loại hồ sơ để đồng bộ. cursor null (bootstrap): bảng có cửa sổ chỉ đọc dòng trong cửa sổ ngày;
 * cursor số (changes): chỉ đọc dòng có sync_revision > cursor. Bảng nhỏ hoặc không có cửa sổ: đọc cả bảng qua đệm.
 * Lọc trước theo vài cột rồi mới đọc trọn dòng → thời gian đồng bộ không tăng theo số lượt kiểm tích lũy.
 */
function syncRows_(ent, aux, cursor) {
  if (ent.readWindow) return meterReadingRows_(ent, aux, cursor);
  if (!ent.window || sh_(ent.sheet).getLastRow() - 1 <= SYNC_BIG_ROWS_) return aux.tc.rows(ent.sheet);
  if (cursor !== null && cursor !== undefined) {
    return readRowsWhere_(ent.sheet, ['sync_revision'], function (r) { return Number(r.sync_revision || 0) > cursor; });
  }
  if (!aux.from) aux.from = syncFromDate_();
  var from = aux.from;
  if (ent.type === 'DOCUMENT') return readRowsWhere_(ent.sheet, ['created_at', 'active'], function (r) { return r.active && String(r.created_at).slice(0, 10) >= from; });
  if (ent.type === 'ABNORMAL') return readRowsWhere_(ent.sheet, ['work_date', 'status'], function (r) { return r.status === 'OPEN' || String(r.work_date) >= from; });
  return readRowsWhere_(ent.sheet, ['work_date'], function (r) { return String(r.work_date) >= from; });
}

/**
 * Người có khu vực phụ trách chỉ nhận máy, gán mẫu, lượt kiểm, bất thường, lý do bỏ sót, xác nhận ngày, ảnh của máy thuộc khu vực mình.
 * Khu vực, thư viện hạng mục, mẫu: gửi đủ. Người không gán khu vực: gửi tất cả.
 */
function syncInScope_(ent, row, aux) {
  if (!aux.scope || !aux.scope.length) return true;
  var inArea = function (a) { return aux.scope.indexOf(String(a || '')) >= 0; };
  var macArea = function (mid) {
    if (!aux.macArea) { aux.macArea = {}; aux.tc.rows('Machines').forEach(function (m) { aux.macArea[m.machine_id] = m.area_id; }); }
    return aux.macArea[mid];
  };
  var meterArea = function (mid) {
    if (!aux.meterArea) { aux.meterArea = {}; aux.tc.rows('Meters').forEach(function (m) { aux.meterArea[m.meter_id] = m.area_id; }); }
    return aux.meterArea[mid];
  };
  switch (ent.type) {
    case 'MACHINE': return inArea(row.area_id);
    case 'ASSIGNMENT': case 'RUN': case 'ABNORMAL': case 'MISSED': return inArea(macArea(row.machine_id));
    case 'DAY_CONFIRM': return row.area_id === '*' || inArea(row.area_id);
    case 'METER': return inArea(row.area_id);
    case 'METER_SEGMENT': case 'METER_READING': case 'METER_EVENT': return inArea(meterArea(row.meter_id));
    case 'DOCUMENT': {
      if (row.entity_type === 'READING') {
        if (!aux.readMeter) { aux.readMeter = {}; readCols_('MeterReadings', ['meter_id']).forEach(function (r) { aux.readMeter[r.reading_id] = r.meter_id; }); }
        return inArea(meterArea(aux.readMeter[row.entity_id]));
      }
      if (!aux.runMac) { aux.runMac = {}; readCols_('Runs', ['machine_id']).forEach(function (r) { aux.runMac[r.run_id] = r.machine_id; }); }
      return inArea(macArea(aux.runMac[row.parent_run_id]));
    }
    default: return true;
  }
}

/** Dòng → bản ghi gửi client; null nếu không gửi (ngoài cửa sổ, phiên bản mẫu cũ, đã gỡ, ngoài khu vực phụ trách) */
function syncProject_(ctx, ent, row, aux) {
  if (ent.currentRev) {
    if (!aux.tplRev) { aux.tplRev = {}; (aux.tc ? aux.tc.rows('Templates') : readRows_('Templates')).forEach(function (t) { aux.tplRev[t.template_id] = Number(t.revision); }); }
    if (aux.tplRev[row.template_id] !== Number(row.revision)) return null;
  }
  if (ent.window) {
    if (!aux.from) aux.from = syncFromDate_();
    if (ent.type === 'DOCUMENT') {
      if (!row.active || String(row.created_at).slice(0, 10) < aux.from) return null;
    } else if (ent.type === 'ABNORMAL') {
      if (row.status === 'CANCELLED') return null;
      if (row.status !== 'OPEN' && String(row.work_date) < aux.from) return null;
    } else if (String(row.work_date) < aux.from) return null;
  }
  if (ent.readWindow) {
    if (!aux.meterFrom) aux.meterFrom = meterSyncFrom_();
    if (String(row.measured_at).slice(0, 10) < aux.meterFrom) {
      if (!aux.latestReading) aux.latestReading = latestReadingIds_(readCols_('MeterReadings', ['meter_id', 'measured_at', 'status', 'archived_at']));
      if (!aux.latestReading[row.reading_id]) return null;
    }
  }
  if (!syncInScope_(ent, row, aux)) return null;
  return ent.type === 'DOCUMENT' ? projectDoc_(ctx, row) : projectRow_(ctx, row);
}

function syncBootstrap_(ctx) {
  var p = ctx.req.payload || {};
  var pageSize = Math.min(2000, setting_('sync_page_size') || 500);
  var tok = String(p.page_token || '0:0').split(':');
  var ei = Number(tok[0]) || 0, off = Number(tok[1]) || 0;
  var st = readState_();
  var cursor = p.page_token && p.sync_cursor ? Number(p.sync_cursor) : Number(stateGet_(st, 'sync_revision', 0));
  var ents = SYNC_ENTITIES_;
  var tc = tableCache_(ents.slice(ei).map(function (e) { return e.sheet; }).concat(['Templates']), st);
  var aux = { tc: tc, scope: userAreas_(ctx.user) };
  var records = {};
  var count = 0;
  var next = null;
  var t0 = Date.now();
  var budget = Math.max(2000, Math.min(15000, Number(p.budget_ms) || 15000));
  var meterOk = meterReady_(st), eventOk = meterEventReady_(st), lockOk = lockReady_(st);
  for (; ei < ents.length; ei++) {
    var ent = ents[ei];
    if (ent.meter && !meterOk) continue;
    if (ent.meterEvent && !eventOk) continue;
    if (ent.lock && !lockOk) continue;
    if (count && Date.now() - t0 > budget) { next = ei + ':0'; break; }
    var rows = syncRows_(ent, aux, null);
    var list = records[ent.type] = records[ent.type] || [];
    for (var i = off; i < rows.length; i++) {
      if (count >= pageSize || Date.now() - t0 > budget) { next = ei + ':' + i; break; }
      if (rows[i].archived_at) continue;
      var o = syncProject_(ctx, ent, rows[i], aux);
      if (o) { list.push(o); count++; }
    }
    off = 0;
    if (next) break;
  }
  var out = { records: records, next_page_token: next, sync_cursor: String(cursor) };
  if (!p.page_token) {
    out.user = publicUser_(ctx.user);
    out.settings = clientSettings_();
    out.permissions = permissionSummary_(ctx);
    out.server_version = SERVER_VERSION;
    out.released_dot = releasedDot_();
    out.env = envName_();
    out.server_today = todayVN_();
    out.me_link = { linked: meLinked_(), last_sync_at: stateGet_(st, 'me_last_sync_at', ''), last_sync_status: stateGet_(st, 'me_last_sync_status', '') };
    out.users = userDirList_();
    out.settings_rev = Number(stateGet_(st, 'settings_rev', 0));
    out.bg = uiBgRevs_(st);
  }
  return out;
}

/** Tên người dùng (mã, tên hiển thị, cấp, khu vực) để hiện người kiểm, người xử lý */
function userDirList_() {
  var dir = userDirectory_();
  return Object.keys(dir).map(function (id) { return { user_id: id, employee_code: dir[id].employee_code, display_name: dir[id].display_name, active: dir[id].active }; });
}

function clientSettings_() {
  var s = settings_();
  var out = {};
  SETTINGS_DEFAULTS.forEach(function (d) { if (d[3]) out[d[0]] = s[d[0]]; });
  out.shifts_json = shiftsCfg_();
  return out;
}

function syncChanges_(ctx) {
  var p = ctx.req.payload || {};
  var cursor = Number(p.cursor);
  if (!(cursor >= 0)) throw validationError_([fieldError_('cursor', 'INVALID_VALUE')]);
  var limit = Math.min(500, Number(p.limit) || 500);
  var st = readState_();
  var head = Number(stateGet_(st, 'sync_revision', 0));
  var changes = [];
  var meterOk = meterReady_(st), eventOk = meterEventReady_(st), lockOk = lockReady_(st);
  var ents = SYNC_ENTITIES_.filter(function (ent) { return (!ent.meter || meterOk) && (!ent.meterEvent || eventOk) && (!ent.lock || lockOk) && Number(stateGet_(st, 'table_rev.' + ent.sheet, 0)) > cursor; });
  var tc = ents.length ? tableCache_(ents.map(function (e) { return e.sheet; }).concat(['Templates']), st) : null;
  var aux = { tc: tc, scope: userAreas_(ctx.user) };
  ents.forEach(function (ent) {
    var key = sheetSchema_(ent.sheet).key;
    syncRows_(ent, aux, cursor).forEach(function (r) {
      if (!(Number(r.sync_revision || 0) > cursor)) return;
      var o = r.archived_at ? null : syncProject_(ctx, ent, r, aux);
      // Hạng mục của phiên bản mẫu cũ không gửi xóa (app chỉ dùng phiên bản hiện tại của mẫu)
      if (!o && ent.currentRev && !r.archived_at) return;
      changes.push({
        entity_type: ent.type, entity_id: r[key], op: o ? 'UPSERT' : 'TOMBSTONE',
        record_version: r.record_version, sync_revision: r.sync_revision, data: o
      });
    });
  });
  changes.sort(function (a, b) { return a.sync_revision - b.sync_revision; });
  var hasMore = false;
  if (changes.length > limit) {
    var cut = changes[limit - 1].sync_revision;
    var k = limit;
    while (k < changes.length && changes[k].sync_revision === cut) k++;
    hasMore = k < changes.length;
    changes = changes.slice(0, k);
  }
  var nextCursor = hasMore ? changes[changes.length - 1].sync_revision : head;
  var out = {
    changes: changes, next_cursor: String(nextCursor), has_more: hasMore,
    perm_version: 1, sync_cursor: String(nextCursor), server_today: todayVN_(), server_version: SERVER_VERSION,
    released_dot: releasedDot_()
  };
  if (Number(stateGet_(st, 'table_rev.Users', 0)) > cursor) out.users = userDirList_();
  out.settings_rev = Number(stateGet_(st, 'settings_rev', 0));
  out.bg = uiBgRevs_(st);
  return out;
}

/** Một thao tác của hàng chờ offline */
function syncPush_(ctx) {
  var op = (ctx.req.payload || {}).op;
  if (!op || typeof op !== 'object' || typeof op.action !== 'string') throw validationError_([fieldError_('op', 'REQUIRED')]);
  var def = ACTION_REGISTRY[op.action];
  if (!def) throw apiError_('FORBIDDEN');
  if (def.net === 'pin') throw apiError_('REAUTH_REQUIRED');
  if (def.net !== 'offline') throw validationError_([fieldError_('op.action', 'NEEDS_NETWORK')]);
  var inner = {
    api_contract_version: ctx.req.api_contract_version, action: op.action, payload: op.payload || {},
    token: ctx.req.token, operation_id: op.operation_id, dataset_epoch: ctx.req.dataset_epoch,
    device_id: ctx.req.device_id, expected_version: op.expected_version, app_version: ctx.req.app_version,
    client_time: op.local_created_at
  };
  var env;
  try {
    env = dispatchInner_(inner, true);
  } catch (e) {
    env = errorToResponse_(inner, e);
  }
  return { __envelope: env };
}

function syncOpStatus_(ctx) {
  var id = (ctx.req.payload || {}).operation_id;
  if (!isUuidV4_(id)) throw validationError_([fieldError_('operation_id', 'ID_INVALID')]);
  var ex = findOne_('Operations', 'operation_id', id);
  if (!ex || ex.user_id !== ctx.user.user_id) return { operation_id: id, state: 'NOT_FOUND' };
  return {
    operation_id: id, state: ex.state, result_code: ex.result_code, action: ex.action,
    committed_at: ex.committed_at, result: ex.result_json || null,
    record_version: ex.result_json ? ex.result_json.record_version : null
  };
}
