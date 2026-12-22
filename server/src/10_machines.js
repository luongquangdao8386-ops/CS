/* 10_machines: lấy khu vực và thiết bị một chiều từ M&E (action feed.equipment của máy chủ M&E, khóa bằng mã kết nối)
 * Thiết bị chỉ sửa ở M&E; Checksheet không có thêm/sửa thiết bị. Máy mất khỏi M&E, bị lưu trữ hoặc Ngừng sử dụng → ngừng kiểm
 * (lịch sử giữ nguyên). ID giữ nguyên ID của M&E nên đổi tên, đổi khu vực không làm sai lịch sử. */

var ME_EXEC_RE_ = /^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[A-Za-z0-9_-]{20,}\/exec$/;

/** Gọi một cửa đọc của M&E (feed.equipment, feed.maintenance…) bằng mã kết nối. Mất phản hồi (chặng chuyển hướng của Google) thì thử
 * lại tối đa 3 lần. Lỗi → ME_LINK_FAILED {reason}: mã lỗi M&E trả (FORBIDDEN: sai mã hoặc M&E chưa có cửa này) hoặc lỗi mạng. */
function meFeedCall_(url, key, action, payload) {
  var dev = prop_('ME_FEED_DEVICE_ID');
  if (!isUuidV4_(dev)) { dev = uuid_(); setProp_('ME_FEED_DEVICE_ID', dev); }
  var body = JSON.stringify({
    api_contract_version: '1.0', action: action, payload: Object.assign({ key: key, client: APP_ID }, payload || {}),
    device_id: dev, app_version: SERVER_VERSION
  });
  var json = null, lastErr = '';
  for (var attempt = 0; attempt < 3; attempt++) {
    try {
      var resp = UrlFetchApp.fetch(url, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: body, muteHttpExceptions: true, followRedirects: true });
      var text = resp.getContentText();
      try { json = JSON.parse(text); } catch (e) { json = null; lastErr = 'NON_JSON_' + resp.getResponseCode(); }
      if (json && json.via !== 'GET') break;
      if (json) lastErr = 'REDIRECTED_AS_GET';
      json = null;
    } catch (e2) { lastErr = String(e2 && e2.message || e2).slice(0, 120); }
    Utilities.sleep(1500);
  }
  if (!json) throw apiError_('ME_LINK_FAILED', { reason: lastErr || 'NO_RESPONSE' }, [fieldError_('exec_url', 'ME_LINK_FAILED')]);
  if (!json.ok) throw apiError_('ME_LINK_FAILED', { reason: json.code || 'ERROR' }, [fieldError_('key', 'ME_LINK_FAILED')]);
  return json.data || {};
}

/** Gọi feed.equipment của M&E */
function meFetchWith_(url, key, sinceRev) {
  return meFeedCall_(url, key, 'feed.equipment', { since_rev: sinceRev || '' });
}

function meLinked_() { return !!(prop_('ME_EXEC_URL') && prop_('ME_FEED_KEY')); }

/** So chuỗi tự nhiên: không phân biệt hoa thường, số so theo giá trị ("#2" trước "#10") — như Intl.Collator numeric ở app. */
function natCmp_(a, b) {
  var x = String(a || '').toLowerCase().match(/\d+|\D+/g) || [], y = String(b || '').toLowerCase().match(/\d+|\D+/g) || [];
  for (var i = 0; i < Math.min(x.length, y.length); i++) {
    var dx = /^\d/.test(x[i]), dy = /^\d/.test(y[i]);
    var c = dx && dy ? (Number(x[i]) - Number(y[i]) || x[i].length - y[i].length) : x[i].localeCompare(y[i]);
    if (c) return c < 0 ? -1 : 1;
  }
  return x.length - y.length;
}

/**
 * Thứ tự thiết bị theo từng hệ (d1.35) = js/data.js macCmp: Loại (category từ M&E; trống xếp cuối) → tên (số tự nhiên) → mã máy.
 * Máy cùng loại khai báo ở M&E vào lúc khác nhau (mã không liền) vẫn đứng liền nhau.
 */
function macCmp_(a, b) {
  a = a || {}; b = b || {};
  var ca = String(a.category_vi || a.category_zh || '').trim(), cb = String(b.category_vi || b.category_zh || '').trim();
  if (!ca !== !cb) return ca ? -1 : 1;
  return natCmp_(ca, cb) || natCmp_(a.name_vi || a.name_zh, b.name_vi || b.name_zh) || natCmp_(a.machine_code, b.machine_code);
}

function areaRowFrom_(loc, nowIso) {
  return {
    area_id: String(loc.location_id), area_code: trimStr_(loc.location_code), name_vi: trimStr_(loc.name_vi), name_zh: trimStr_(loc.name_zh),
    parent_area_id: trimStr_(loc.parent_location_id), active: loc.active !== false && !loc.archived, source: 'ME', synced_at: nowIso
  };
}

function machineRowFrom_(eq, nowIso) {
  return {
    machine_id: String(eq.equipment_id), machine_code: trimStr_(eq.equipment_code), name_vi: trimStr_(eq.name_vi), name_zh: trimStr_(eq.name_zh),
    area_id: trimStr_(eq.location_id), me_status: trimStr_(eq.status), category_vi: trimStr_(eq.category_vi), category_zh: trimStr_(eq.category_zh),
    model: trimStr_(eq.model), qr_key: trimStr_(eq.qr_key), active: !eq.archived && eq.status !== 'RETIRED', source: 'ME', synced_at: nowIso
  };
}

/** Các dòng thay đổi để khớp danh sách mới (thêm, sửa, ngừng dòng không còn trong nguồn) */
function diffRows_(sheet, key, incoming, fields, counts) {
  var cur = {};
  readRows_(sheet).forEach(function (r) { cur[r[key]] = r; });
  var writes = [], seen = {};
  var nowIso = isoVN_(now_());
  incoming.forEach(function (n) {
    if (!n[key] || seen[n[key]]) return;
    seen[n[key]] = true;
    var old = cur[n[key]];
    if (!old) { writes.push({ sheet: sheet, mode: 'insert', row: cNewSystem_(n) }); counts.added++; return; }
    var diff = fields.some(function (f) { return String(old[f] === null || old[f] === undefined ? '' : old[f]) !== String(n[f] === null || n[f] === undefined ? '' : n[f]); });
    if (!diff) return;
    var row = Object.assign({}, old, n);
    delete row.__row;
    row.record_version = (old.record_version || 0) + 1;
    row.updated_at = nowIso; row.updated_by = SYSTEM_USER;
    writes.push({ sheet: sheet, mode: 'update', row: row });
    if (old.active && !n.active) counts.deactivated++; else counts.updated++;
    if (n.area_id !== undefined && String(old.area_id || '') !== String(n.area_id || '')) counts.moved = (counts.moved || 0) + 1;
  });
  Object.keys(cur).forEach(function (id) {
    var old = cur[id];
    if (seen[id] || !old.active) return;
    var row = Object.assign({}, old, { active: false, record_version: (old.record_version || 0) + 1, updated_at: nowIso, updated_by: SYSTEM_USER });
    delete row.__row;
    writes.push({ sheet: sheet, mode: 'update', row: row });
    counts.deactivated++;
  });
  return writes;
}

/**
 * Máy ngừng rồi dùng lại bên M&E (d1.48): gán mẫu đang dùng của máy tính kỳ từ hôm nay, như gán lại / dùng lại mẫu — những ngày máy ngừng
 * không thành "bỏ sót", việc bảo dưỡng rơi vào lúc ngừng không thành "quá hạn". Ngừng và dùng lại trong cùng ngày thì giữ nguyên.
 */
function restartAssignments_(writes) {
  var today = todayVN_(), nowIso = isoVN_(now_());
  var was = {}, back = {};
  readRows_('Machines').forEach(function (m) { was[m.machine_id] = m.active || String(m.updated_at || '').slice(0, 10) >= today; });
  writes.forEach(function (w) { if (w.sheet === 'Machines' && w.mode === 'update' && w.row.active && was[w.row.machine_id] === false) back[w.row.machine_id] = true; });
  if (!Object.keys(back).length) return [];
  return readRows_('Assignments').filter(function (a) { return back[a.machine_id] && a.active && !a.archived_at && String(a.start_date || '') < today; }).map(function (a) {
    var u = Object.assign({}, a, { start_date: today, record_version: (a.record_version || 0) + 1, updated_at: nowIso, updated_by: SYSTEM_USER });
    delete u.__row;
    return { sheet: 'Assignments', mode: 'update', row: u };
  });
}

function noteMeSync_(status, error, rev) {
  withWriteLock_(function () {
    var st = readState_();
    var su = { me_last_sync_at: ['DATETIME', isoVN_(now_())], me_last_sync_status: ['STRING', status], me_last_sync_error: ['STRING', error || ''] };
    if (rev !== undefined) su.me_source_rev = ['STRING', String(rev)];
    stateWrite_(st, su, SYSTEM_USER);
  });
}

/** Số dòng đang dùng ở đây mà danh sách mới không còn (máy Ngừng sử dụng / lưu trữ bên M&E vẫn có trong danh sách nên không tính) */
function goneRows_(sheet, key, incoming) {
  var has = {};
  incoming.forEach(function (n) { has[n[key]] = true; });
  var act = readRows_(sheet).filter(function (r) { return r.active; });
  return { gone: act.filter(function (r) { return !has[r[key]]; }).length, total: act.length };
}

/**
 * Danh sách M&E trả về trống hoặc thiếu quá nửa số máy / khu vực đang dùng (d1.46): coi là M&E đọc lỗi, không ngừng hàng loạt — máy ngừng
 * thì mất khỏi Hôm nay, quét tem báo ngừng. Người bấm Cập nhật từ M&E / Kết nối M&E xác nhận (confirm) thì mới ghi.
 */
function assertNotMassGone_(areas, machines) {
  var m = goneRows_('Machines', 'machine_id', machines), a = goneRows_('Areas', 'area_id', areas);
  if (m.gone * 2 <= m.total && a.gone * 2 <= a.total) return;
  var e = fieldError_('exec_url', 'ME_MASS_DEACTIVATE');
  e.message_vi = 'Danh sách M&E trả về thiếu ' + m.gone + '/' + m.total + ' máy, ' + a.gone + '/' + a.total + ' khu vực đang dùng — chưa ngừng máy nào';
  e.message_zh = 'M&E 返回的清单缺少 ' + m.gone + '/' + m.total + ' 台在用设备、' + a.gone + '/' + a.total + ' 个在用区域——未停用任何设备';
  throw apiError_('VALIDATION_ERROR', { machines: m.gone, machines_total: m.total, areas: a.gone, areas_total: a.total }, [e]);
}

/**
 * Lấy danh sách từ M&E và ghi thay đổi. force: bỏ qua mốc phiên bản nguồn (lấy đủ). confirm: đã xác nhận ngừng nhiều máy.
 * Bị chặn vì thiếu quá nửa: không lưu mốc phiên bản nguồn → giờ sau hỏi lại đủ danh sách, còn thiếu thì vẫn báo lỗi.
 */
function syncMachines_(force, link, confirm) {
  var url = link ? link.url : prop_('ME_EXEC_URL'), key = link ? link.key : prop_('ME_FEED_KEY');
  if (!url || !key) throw apiError_('ME_LINK_FAILED', { reason: 'NOT_LINKED' }, [fieldError_('exec_url', 'REQUIRED')]);
  var since = force ? '' : String(stateGet_(readState_(), 'me_source_rev', '') || '');
  var data;
  try {
    data = meFetchWith_(url, key, since);
  } catch (e) {
    noteMeSync_('FAILED', (e.apiData && e.apiData.reason) || String(e.message || e).slice(0, 120));
    throw e;
  }
  if (data.unchanged) { noteMeSync_('OK', '', data.rev); return { unchanged: true, rev: data.rev }; }
  var nowIso = isoVN_(now_());
  var ca = { added: 0, updated: 0, deactivated: 0 }, cm = { added: 0, updated: 0, deactivated: 0 };
  var areas = (data.locations || []).map(function (l) { return areaRowFrom_(l, nowIso); });
  var machines = (data.equipment || []).map(function (q) { return machineRowFrom_(q, nowIso); });
  if (!confirm) {
    try { assertNotMassGone_(areas, machines); } catch (e3) {
      noteMeSync_('FAILED', e3.apiErrors ? e3.apiErrors[0].message_vi + ' · ' + e3.apiErrors[0].message_zh : String(e3.message || e3).slice(0, 120));
      throw e3;
    }
  }
  // So và ghi trong cùng một lần giữ khóa (d1.54): trigger mỗi giờ và nút Cập nhật từ M&E chạy cùng lúc từng cùng thấy một máy mới → hai dòng
  withWriteLock_(function () {
    var w = diffRows_('Areas', 'area_id', areas, ['area_code', 'name_vi', 'name_zh', 'parent_area_id', 'active', 'source'], ca)
      .concat(diffRows_('Machines', 'machine_id', machines,
        ['machine_code', 'name_vi', 'name_zh', 'area_id', 'me_status', 'category_vi', 'category_zh', 'model', 'qr_key', 'active', 'source'], cm));
    w = w.concat(restartAssignments_(w), areaMoveWrites_(w));
    if (!w.length) return;
    var rev = systemWrite_(w, { action: 'machine.sync', entity_type: 'MACHINE', after_json: { areas: ca, machines: cm, rev: data.rev } });
    // Máy đổi khu vực: app mọi máy tải lại toàn bộ (như khi đổi cài đặt) — người khu vực mới nhận cả gán mẫu, lượt kiểm của máy đó
    if (cm.moved) { var st = readState_(); stateWrite_(st, { settings_rev: ['INT', rev], data_rev: ['INT', Number(stateGet_(st, 'data_rev', 0)) + 1] }, SYSTEM_USER); }
  });
  noteMeSync_('OK', '', data.rev);
  return { unchanged: false, rev: data.rev, areas: ca, machines: cm, total_machines: machines.length };
}

/** Trigger mỗi giờ */
function syncMachinesHourly() {
  var t0 = Date.now();
  propsReset_(true);
  try {
    dbReset_();
    if (!prop_('BUSINESS_SPREADSHEET_ID') || !meLinked_()) return;
    syncMachines_(false);
  } catch (e) {
    console.warn('syncMachinesHourly ' + (e && e.apiCode ? e.apiCode + ' ' + JSON.stringify(e.apiData) : e));
  } finally {
    try { recordTriggerRun_('syncMachinesHourly', t0); } catch (e2) { /* bỏ qua */ }
    propsReset_(false);
  }
}

/** machine.sync {confirm?}: Trưởng bộ phận/Quản trị bấm "Cập nhật từ M&E"; confirm = đã xác nhận ngừng nhiều máy (ME_MASS_DEACTIVATE) */
function machineSyncAction_(ctx) {
  var out = syncMachines_(true, null, (ctx.req.payload || {}).confirm === true);
  mePmForget_(); // lịch bảo dưỡng M&E cũng đọc lại ở lần xem sau
  out.last_sync_at = isoVN_(now_());
  return out;
}

/** me.link.set {exec_url, key, confirm?}: lưu link /exec M&E và mã kết nối (Quản trị + PIN); thử kết nối trước khi lưu */
function meLinkSet_(ctx) {
  var p = ctx.req.payload || {};
  var url = trimStr_(p.exec_url), key = trimStr_(p.key);
  var errs = [];
  if (!ME_EXEC_RE_.test(url)) errs.push(fieldError_('exec_url', 'URL_INVALID'));
  if (key.length < 24 || key.length > 200) errs.push(fieldError_('key', 'KEY_FORMAT'));
  if (errs.length) throw validationError_(errs);
  var out = syncMachines_(true, { url: url, key: key }, p.confirm === true);
  setProp_('ME_EXEC_URL', url);
  setProp_('ME_FEED_KEY', key);
  withWriteLock_(function () {
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'me.link.set', entity_type: 'SYSTEM', entity_id: 'ME_LINK', before_json: null, after_json: { exec_url_tail: url.slice(-12), linked: true }, operation_id: ctx.req.operation_id || '', auth_basis: authBasis_(ctx) });
  });
  cache_().remove('sys:props');
  return { linked: true, sync: out };
}

/** Trạng thái kết nối M&E cho màn quản trị (không lộ mã kết nối) */
function meLinkInfo_(st) {
  var url = prop_('ME_EXEC_URL') || '';
  return {
    linked: meLinked_(), exec_url_tail: url ? '…' + url.slice(-14) : '',
    last_sync_at: stateGet_(st, 'me_last_sync_at', ''), last_sync_status: stateGet_(st, 'me_last_sync_status', ''),
    last_sync_error: stateGet_(st, 'me_last_sync_error', '')
  };
}
