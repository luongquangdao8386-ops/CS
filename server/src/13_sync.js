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

/**
 * Tăng tốc (d1.24). Hình dạng bản ghi gửi xuống app: tăng số này khi đổi cách chiếu dòng (thêm/bỏ trường của bản ghi đồng bộ)
 * → app tải lại toàn bộ một lần. Lên phiên bản máy chủ mà không đổi hình dạng: app chỉ tải lại quyền + cài đặt (không tải lại hồ sơ).
 */
var SYNC_SHAPE_ = 1;
/** Trang bootstrap gọn (pack): tối đa ~1,5 MB hoặc 5000 bản ghi mỗi trang */
var SYNC_PAGE_BYTES_ = 1500000;
var SYNC_PACK_PAGE_ROWS_ = 5000;
var SYNC_PAGE_MIN_MS_ = 4000;
/**
 * Phần tĩnh của một kết quả trong lượt kiểm (tên hạng mục, kiểu nhập, tiêu chuẩn, chữ tiêu chuẩn…): giống nhau ở mọi lượt kiểm
 * cùng hạng mục → gửi một lần trong `dict` của phản hồi; phần giá trị (✓ Đạt…) cũng vậy. Kết quả chỉ còn {"$s", "$v"}. Một lượt ~9,7 KB → ~1,3 KB.
 */
var RUN_STATIC_KEYS_ = { item_key: 1, template_item_id: 1, step_no: 1, group_key: 1, name_vi: 1, name_zh: 1, input_type: 1, unit: 1, std: 1, std_vi: 1, std_zh: 1, overridden: 1, pm: 1, cycle: 1 };

/** Các loại hồ sơ máy chủ đang gửi (theo schema đã migrate) */
function syncEntities_(st) {
  var meterOk = meterReady_(st), eventOk = meterEventReady_(st), lockOk = lockReady_(st);
  return SYNC_ENTITIES_.filter(function (ent) { return (!ent.meter || meterOk) && (!ent.meterEvent || eventOk) && (!ent.lock || lockOk); });
}

/** Dấu hình dạng dữ liệu đồng bộ: hình dạng bản ghi + các loại hồ sơ đang gửi (migrate thêm loại → dấu đổi → app tải lại toàn bộ) */
function syncSig_(st) {
  return SYNC_SHAPE_ + ':' + syncEntities_(st).map(function (e) { return e.type; }).join(',');
}

/** Mốc dữ liệu: tăng khi hồ sơ trên máy phải tải lại toàn bộ (xóa hẳn mẫu, máy đổi khu vực, đổi cửa sổ đồng bộ) */
function bumpDataRev_(by) {
  withWriteLock_(function () {
    var st = readState_();
    stateWrite_(st, { data_rev: ['INT', Number(stateGet_(st, 'data_rev', 0)) + 1] }, by || SYSTEM_USER);
  });
}

/** Thu gọn lượt kiểm (pack): phần tĩnh của từng kết quả vào aux.dict (dùng chung trong một phản hồi) */
function syncPackRun_(o, aux) {
  if (!aux.dict || !o || !Array.isArray(o.results_json)) return 0;
  var d = aux.dict, added = 0;
  o.results_json = o.results_json.map(function (r) {
    if (!r || typeof r !== 'object') return r;
    var s = {}, v = {};
    Object.keys(r).forEach(function (k) { (RUN_STATIC_KEYS_[k] ? s : v)[k] = r[k]; });
    var ref = function (obj, pre) {
      var key = JSON.stringify(obj);
      var id = d.ids[pre + key];
      if (!id) { id = pre + (++d.n); d.ids[pre + key] = id; d.out[id] = obj; added += key.length + id.length + 6; }
      return id;
    };
    // Giá trị cũng lặp nhiều (✓ Đạt…): mỗi kết quả chỉ còn {"$s": phần tĩnh, "$v": phần giá trị}
    return { $s: ref(s, ''), $v: ref(v, 'v') };
  });
  return added;
}

function meterSyncFrom_() {
  return addDaysIso_(todayVN_(), -Math.max(7, Number(setting_('meter_sync_days') || 45)));
}

/**
 * reading_id → true: lần đọc hợp lệ mới nhất (theo lúc đọc) của mỗi đồng hồ — giữ trên máy kể cả khi cũ hơn cửa sổ đồng bộ. Cùng lúc
 * (sự kiện thay đồng hồ: số chốt cũ + số mở mới) thì lấy số mở — số trước của lần đọc tới (d1.51)
 */
function latestReadingIds_(rows) {
  var best = {};
  rows.forEach(function (r) {
    if (r.archived_at || r.status !== 'VALID') return;
    var b = best[r.meter_id];
    if (!b || String(r.measured_at) > String(b.measured_at) || (String(r.measured_at) === String(b.measured_at) && r.reading_kind === 'SEGMENT_OPENING')) best[r.meter_id] = r;
  });
  var out = {};
  Object.keys(best).forEach(function (k) { out[best[k].reading_id] = true; });
  return out;
}

/**
 * Đồng hồ lâu không đọc: chỉ số mới nhất bị hủy / dời thì lần hợp lệ liền trước (đã quá số ngày giữ, máy khác không có) thành mới nhất mà
 * dòng của nó không đổi → gửi kèm, không thì máy báo "chưa đọc lần nào" (d1.51). aux.readRev = {reading_id: sync_revision của lần đổi}.
 */
function readingCarry_(rows, aux, cursor) {
  aux.readRev = {};
  var rev = {};
  rows.forEach(function (r) {
    var rr = Number(r.sync_revision || 0);
    if (rr > cursor && rr <= aux.head) rev[r.meter_id] = Math.max(rev[r.meter_id] || 0, rr);
  });
  rows.forEach(function (r) {
    if (aux.latestReading[r.reading_id] && rev[r.meter_id] && !(Number(r.sync_revision || 0) > cursor) && String(r.measured_at).slice(0, 10) < aux.meterFrom) aux.readRev[r.reading_id] = rev[r.meter_id];
  });
}

/** Chỉ số để đồng bộ: bảng nhỏ đọc cả bảng qua đệm; bảng lớn đọc vài cột trước rồi chỉ đọc trọn các dòng cần */
function meterReadingRows_(ent, aux, cursor) {
  var delta = cursor !== null && cursor !== undefined;
  if (!aux.meterFrom) aux.meterFrom = meterSyncFrom_();
  if (sh_(ent.sheet).getLastRow() - 1 <= SYNC_BIG_ROWS_) {
    var rows = aux.tc.rows(ent.sheet);
    aux.latestReading = latestReadingIds_(rows);
    if (delta) readingCarry_(rows, aux, cursor);
    return rows;
  }
  var cols = readCols_(ent.sheet, ['meter_id', 'measured_at', 'status', 'sync_revision', 'archived_at', 'reading_kind']);
  aux.latestReading = latestReadingIds_(cols);
  if (delta) readingCarry_(cols, aux, cursor);
  var nums = cols.filter(function (r) {
    if (delta) return Number(r.sync_revision || 0) > cursor || !!aux.readRev[r.reading_id];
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
    // Máy của khu vực mình chuyển từ khu vực đã xác nhận ngày (d1.49): app cần dòng đó để biết ngày đã khóa
    case 'DAY_CONFIRM': return row.area_id === '*' || inArea(row.area_id) || ((row.summary_json && row.summary_json.mv) || []).some(function (m) { return inArea(macArea(m)); });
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
      if (!aux.latestReading) aux.latestReading = latestReadingIds_(readCols_('MeterReadings', ['meter_id', 'measured_at', 'status', 'archived_at', 'reading_kind']));
      if (!aux.latestReading[row.reading_id]) return null;
    }
  }
  if (!syncInScope_(ent, row, aux)) return null;
  if (ent.type === 'DOCUMENT') return projectDoc_(ctx, row);
  var o = projectRow_(ctx, row);
  if (ent.type === 'MONTH_LOCK') return lockSlim_(o); // ảnh chụp lúc chốt ở lại máy chủ (d1.33)
  if (ent.type === 'RUN' && aux.dict) aux.dictBytes = (aux.dictBytes || 0) + syncPackRun_(o, aux);
  return o;
}

function syncBootstrap_(ctx) {
  var p = ctx.req.payload || {};
  var pack = !!p.pack;
  var pageSize = pack ? SYNC_PACK_PAGE_ROWS_ : Math.min(2000, setting_('sync_page_size') || 500);
  var maxBytes = pack ? SYNC_PAGE_BYTES_ : Infinity;
  var tok = String(p.page_token || '0:0').split(':');
  // Trang sau bắt đầu ngay sau dòng cuối đã xét của trang trước (tìm theo khóa, d1.47): giữa hai trang danh sách có thể đổi — qua nửa đêm
  // cửa sổ ngày trượt, dòng bị lưu trữ/xóa — tính theo vị trí thì sót dòng. Dòng đó không còn → gửi lại loại này từ đầu (app bỏ bản trùng)
  var ei = Number(tok[0]) || 0, after = tok[2] ? decodeURIComponent(tok[2]) : '';
  var st = readState_();
  var cursor = p.page_token && p.sync_cursor ? Number(p.sync_cursor) : Number(stateGet_(st, 'sync_revision', 0));
  var ents = SYNC_ENTITIES_;
  var records = {};
  var next = null;
  var aux = null;
  // head_only (d1.24): chỉ quyền, cài đặt, người dùng… — app gọi khi máy chủ lên phiên bản mới hoặc đổi cài đặt (không tải lại hồ sơ)
  if (!p.head_only) {
    var tc = tableCache_(ents.slice(ei).map(function (e) { return e.sheet; }).concat(['Templates']), st);
    aux = { tc: tc, scope: userAreas_(ctx.user), dict: pack ? { n: 0, ids: {}, out: {} } : null };
    var count = 0, bytes = 0;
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
      var key = sheetSchema_(ent.sheet).key;
      var list = records[ent.type] = records[ent.type] || [];
      var i = 0, t1 = Date.now(), n0 = count;
      if (after) { for (var j = 0; j < rows.length; j++) if (String(rows[j][key]) === after) { i = j + 1; break; } }
      after = '';
      for (; i < rows.length; i++) {
        // Hết giờ thì dừng, nhưng đọc bảng lâu hơn hạn cũng phải gửi được ít nhất vài giây bản ghi (không thì trang rỗng lặp mãi)
        var late = count > n0 && Date.now() - t0 > budget && Date.now() - t1 > SYNC_PAGE_MIN_MS_;
        if (count && (count >= pageSize || bytes + (aux.dictBytes || 0) >= maxBytes || late)) { next = ei + ':' + i + (i ? ':' + encodeURIComponent(String(rows[i - 1][key])) : ''); break; }
        if (rows[i].archived_at) continue;
        var o = syncProject_(ctx, ent, rows[i], aux);
        if (!o) continue;
        list.push(o);
        count++;
        if (pack) bytes += JSON.stringify(o).length + 1;
      }
      if (next) break;
    }
  }
  var out = { records: records, next_page_token: next, sync_cursor: String(cursor) };
  if (aux && aux.dict) out.dict = aux.dict.out;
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
    out.data_rev = Number(stateGet_(st, 'data_rev', 0));
    out.sync_sig = syncSig_(st);
    out.bg = uiBgRevsUser_(st);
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
  var ents = syncEntities_(st).filter(function (ent) { return Number(stateGet_(st, 'table_rev.' + ent.sheet, 0)) > cursor; });
  var tc = ents.length ? tableCache_(ents.map(function (e) { return e.sheet; }).concat(['Templates']), st) : null;
  var aux = { tc: tc, scope: userAreas_(ctx.user), dict: p.pack ? { n: 0, ids: {}, out: {} } : null, head: head };
  ents.forEach(function (ent) {
    var key = sheetSchema_(ent.sheet).key;
    syncRows_(ent, aux, cursor).forEach(function (r) {
      var rr = (ent.readWindow && aux.readRev[r[key]]) || Number(r.sync_revision || 0);
      // rr > head: thao tác khác đang ghi dở (ghi dòng trước, nâng mốc sau) → lần sau lấy trọn, không để con trỏ vượt mốc
      if (!(rr > cursor) || rr > head) return;
      var o = r.archived_at ? null : syncProject_(ctx, ent, r, aux);
      // Hạng mục của phiên bản mẫu cũ không gửi xóa (app chỉ dùng phiên bản hiện tại của mẫu)
      if (!o && ent.currentRev && !r.archived_at) return;
      changes.push({
        entity_type: ent.type, entity_id: r[key], op: o ? 'UPSERT' : 'TOMBSTONE',
        record_version: r.record_version, sync_revision: rr, data: o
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
  if (aux.dict) out.dict = aux.dict.out;
  if (Number(stateGet_(st, 'table_rev.Users', 0)) > cursor) out.users = userDirList_();
  out.settings_rev = Number(stateGet_(st, 'settings_rev', 0));
  out.data_rev = Number(stateGet_(st, 'data_rev', 0));
  out.sync_sig = syncSig_(st);
  out.bg = uiBgRevsUser_(st);
  return out;
}

/** Một thao tác của hàng chờ offline */
function syncPush_(ctx) {
  var op = (ctx.req.payload || {}).op;
  if (!op || typeof op !== 'object' || typeof op.action !== 'string') throw validationError_([fieldError_('op', 'REQUIRED')]);
  var def = own_(ACTION_REGISTRY, op.action);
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

/*
 * sync.pushMany (d1.26): nhiều thao tác của hàng chờ trong một lượt gọi (trước đây mỗi phiếu một lượt 2–8 giây → lưu
 * 10 phiếu liền nhau mất cả phút). Chạy lần lượt như sync.push từng mục; dừng ở mục đầu tiên không COMMITTED
 * (các mục sau của cùng phiếu, vd ảnh, không được ghi khi phiếu bị từ chối) hoặc khi quá PUSH_MANY_BUDGET_MS_;
 * mục chưa chạy app gửi lại lượt sau. Gửi lại cùng operation_id không ghi trùng (DUPLICATE_OPERATION).
 * payload {ops: [op…], changes_since?, pack?} → {results: [phản hồi từng mục theo thứ tự], changes?}
 */
var PUSH_MANY_MAX_ = 25;
var PUSH_MANY_BUDGET_MS_ = 20000;
function syncPushMany_(ctx) {
  var p = ctx.req.payload || {};
  if (!Array.isArray(p.ops) || !p.ops.length) throw validationError_([fieldError_('ops', 'REQUIRED')]);
  var t0 = Date.now();
  var results = [], committed = 0;
  for (var i = 0; i < p.ops.length && i < PUSH_MANY_MAX_; i++) {
    if (i > 0 && Date.now() - t0 > PUSH_MANY_BUDGET_MS_) break;
    var op = p.ops[i];
    var c2 = Object.create(ctx);
    c2.req = Object.assign({}, ctx.req, { payload: { op: op } });
    var env;
    try {
      env = syncPush_(c2).__envelope;
    } catch (e) {
      env = errorToResponse_({ action: op && op.action, operation_id: op && op.operation_id }, e);
    }
    results.push(env);
    if (!(env && env.ok && env.state === 'COMMITTED')) break;
    committed++;
  }
  var out = { results: results };
  var since = Number(p.changes_since);
  if (committed && p.changes_since !== undefined && p.changes_since !== null && p.changes_since !== '' && since >= 0) {
    try {
      var c3 = Object.create(ctx);
      c3.req = { action: 'sync.changes', payload: { cursor: since, limit: 500, pack: !!p.pack }, device_id: ctx.req.device_id };
      out.changes = syncChanges_(c3);
    } catch (e2) { /* app tự gọi sync.changes */ }
  }
  return out;
}

function syncOpStatus_(ctx) {
  var id = (ctx.req.payload || {}).operation_id;
  if (!isUuidV4_(id)) throw validationError_([fieldError_('operation_id', 'ID_INVALID')]);
  var ex = findOne_('Operations', 'operation_id', id);
  if (!ex || ex.user_id !== ctx.user.user_id) return { operation_id: id, state: 'NOT_FOUND' };
  return {
    operation_id: id, state: ex.state, result_code: ex.result_code, action: ex.action,
    committed_at: ex.committed_at, result: ex.state === 'COMMITTED' ? ex.result_json || null : null,
    record_version: ex.state === 'COMMITTED' && ex.result_json ? ex.result_json.record_version : null
  };
}
