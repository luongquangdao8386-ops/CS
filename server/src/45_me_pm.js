/* 45_me_pm: đọc lịch bảo dưỡng của M&E (d1.32 — "Checksheet – Đọc lịch bảo dưỡng M&E").
 * Việc bảo dưỡng "Làm ở = M&E" (dừng máy, tháo, vật tư, nhà thầu…) làm và ghi ở app M&E (kế hoạch bảo trì → phiếu). Checksheet chỉ ĐỌC
 * qua cửa feed.maintenance của M&E (M&E d4.54, cùng mã kết nối FEED_KEY_CS với feed.equipment) để:
 *  - báo cáo Kế hoạch – Thực hiện cả năm có cả phần M&E (đặt cạnh bản KH năm Word — Word có cả mục Checksheet lẫn M&E);
 *  - màn kiểm / Kiểm tra hôm nay cho biết "hôm nay M&E có việc bảo dưỡng gì" trên máy này (chỉ để biết, làm ở M&E).
 * Không ghi gì vào bảng tính của Checksheet; bản đọc giữ ở CacheService (đệm 10 phút, hỏi lại bằng since_rev). M&E đổi mốc rev mỗi ngày
 * nên trạng thái quá hạn luôn theo hôm nay.
 *
 * pm.me {year?, area_id?, due?, refresh?} — cấp 1, cần mạng:
 *  → {linked, ok, code?, stale?, fetched_at, year, today, plans: [{plan_id, plan_code, machine_id, machine_code, machine_name_vi/zh, in_cs,
 *     area_id, area, title_vi/zh, cycle W|M|Q|H|Y|'', interval_type, interval_value, active, form_code, checklist_vi/zh,
 *     steps: [{no, vi, zh}], occ: [{date, status, late?, extra?, wo?, done?, by?}]}]}
 *  status theo cách gọi của Checksheet: DONE · LATE · MISSED · OVERDUE · DUE (hôm nay) · PLANNED · CANCELLED; extra = phiếu ngoài lịch.
 *  due: true → chỉ các đợt trong [hôm nay − 31, hôm nay + 7] (màn kiểm, Kiểm tra hôm nay), không cần year.
 */

var ME_PM_FRESH_MS_ = 10 * 60000;
var ME_PM_CHUNK_ = 30000;
var ME_PM_MAX_CHUNKS_ = 60;
var ME_PM_DUE_BACK_ = 31;
var ME_PM_DUE_AHEAD_ = 7;

function mePmKey_(year) { return 'mepm:' + year; }

/** Bản đọc trên đệm: {meta: {n, rev, at, today}, data} hoặc null */
function mePmCacheGet_(year) {
  var c = cache_(), k = mePmKey_(year);
  try {
    var meta = JSON.parse(c.get(k) || 'null');
    if (!meta || !meta.n) return null;
    var keys = [];
    for (var i = 0; i < meta.n; i++) keys.push(k + ':' + i);
    var got = c.getAll(keys) || {};
    var parts = [];
    for (var j = 0; j < meta.n; j++) {
      var v = got[k + ':' + j];
      if (v === null || v === undefined) return null;
      parts.push(v);
    }
    return { meta: meta, data: JSON.parse(parts.join('')) };
  } catch (e) { return null; }
}

function mePmCachePut_(year, meta, data) {
  var c = cache_(), k = mePmKey_(year);
  try {
    if (data) {
      var js = JSON.stringify(data);
      if (js.length > ME_PM_CHUNK_ * ME_PM_MAX_CHUNKS_) { c.remove(k); return; }
      var put = {}, cnt = 0;
      for (var j = 0; j < js.length; j += ME_PM_CHUNK_) put[k + ':' + (cnt++)] = js.slice(j, j + ME_PM_CHUNK_);
      meta.n = cnt;
      c.putAll(put, 21600);
    }
    c.put(k, JSON.stringify(meta), 21600);
  } catch (e) { /* đầy đệm: lần sau đọc lại M&E */ }
}

/** Bỏ bản đọc (bấm "Cập nhật từ M&E") */
function mePmForget_() {
  try {
    var y = Number(todayVN_().slice(0, 4));
    cache_().removeAll([mePmKey_(y - 1), mePmKey_(y), mePmKey_(y + 1)]);
  } catch (e) { /* bỏ qua */ }
}

/** Lần đọc M&E gần nhất (Trạng thái hệ thống): {at, ok, code, year, n} */
function mePmLast_() {
  try { return JSON.parse(prop_('ME_PM_LAST') || 'null'); } catch (e) { return null; }
}

function mePmNote_(ok, code, year, n) {
  try { setProp_('ME_PM_LAST', JSON.stringify({ at: isoVN_(now_()), ok: !!ok, code: code || '', year: Number(year), n: n })); } catch (e) { /* bỏ qua */ }
}

function mePmErrCode_(e) {
  return String((e && e.apiData && e.apiData.reason) || (e && e.apiCode) || (e && e.message) || e || 'ERROR').slice(0, 120);
}

/**
 * Lịch năm `year` của M&E: {ok, data: {rev, year, today, plans}, at (ms), stale?, code?} hoặc {ok: false, code}.
 * Bản trên đệm còn mới (≤ 10 phút, cùng ngày) thì dùng luôn; không thì hỏi M&E với since_rev (không đổi → giữ bản cũ).
 * M&E không trả lời mà còn bản cũ → dùng bản cũ, stale: true.
 */
function mePmFeed_(year, refresh) {
  year = String(year);
  if (!meLinked_()) return { ok: false, code: 'NOT_LINKED' };
  var today = todayVN_();
  var nowMs = now_().getTime();
  var cached = mePmCacheGet_(year);
  if (cached && !refresh && cached.meta.today === today && nowMs - Number(cached.meta.at || 0) < ME_PM_FRESH_MS_) {
    return { ok: true, data: cached.data, at: Number(cached.meta.at) };
  }
  var url = prop_('ME_EXEC_URL'), key = prop_('ME_FEED_KEY');
  var data = null, code = '';
  try {
    data = meFeedCall_(url, key, 'feed.maintenance', { year: Number(year), since_rev: cached ? cached.meta.rev || '' : '' });
    if (data.unchanged && !cached) data = meFeedCall_(url, key, 'feed.maintenance', { year: Number(year), since_rev: '' });
    if (!data.unchanged && !Array.isArray(data.plans)) { data = null; code = 'BAD_DATA'; }
  } catch (e) { data = null; code = mePmErrCode_(e); }
  var out;
  if (!data) {
    mePmNote_(false, code, year, cached ? cached.data.plans.length : 0);
    out = cached ? { ok: true, data: cached.data, at: Number(cached.meta.at), stale: true, code: code } : { ok: false, code: code };
  } else if (data.unchanged) {
    mePmCachePut_(year, Object.assign({}, cached.meta, { at: nowMs, today: today }), null);
    mePmNote_(true, '', year, cached.data.plans.length);
    out = { ok: true, data: cached.data, at: nowMs };
  } else {
    var keep = { rev: String(data.rev || ''), year: Number(data.year || year), today: String(data.today || today), plans: data.plans };
    mePmCachePut_(year, { rev: keep.rev, at: nowMs, today: today }, keep);
    mePmNote_(true, '', year, keep.plans.length);
    out = { ok: true, data: keep, at: nowMs };
  }
  return out;
}

function isoDayDiff_(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

/** Chu kỳ in trên báo cáo (như cột Chu kỳ của biểu): theo kiểu chu kỳ của M&E; "theo ngày KH năm" thì theo khoảng cách giữa các ngày */
function mePmCycle_(pl) {
  var t = String(pl.interval_type || ''), v = Number(pl.interval_value);
  if (t === 'MONTH') return { 1: 'M', 3: 'Q', 6: 'H', 12: 'Y' }[v] || '';
  if (t === 'WEEK') return v === 1 ? 'W' : '';
  if (t === 'DAY') return v === 7 ? 'W' : '';
  if (t !== 'DATES') return '';
  var ds = (pl.occurrences || []).filter(function (o) { return !o.extra && isDateStr_(o.date); }).map(function (o) { return o.date; }).sort();
  if (!ds.length) return '';
  if (ds.length === 1) return 'Y';
  var gaps = [];
  for (var i = 1; i < ds.length; i++) gaps.push(isoDayDiff_(ds[i - 1], ds[i]));
  gaps.sort(function (a, b) { return a - b; });
  var g = gaps[Math.floor(gaps.length / 2)];
  return g <= 10 ? 'W' : g <= 45 ? 'M' : g <= 120 ? 'Q' : g <= 240 ? 'H' : 'Y';
}

/** Một đợt của M&E → cách gọi trạng thái của báo cáo Checksheet */
function mePmOcc_(o, today) {
  var d = String(o.date || '');
  var st = String(o.status || '');
  var s = st === 'DONE' || st === 'LATE' || st === 'MISSED' || st === 'OVERDUE' || st === 'CANCELLED' ? st
    : d === today ? 'DUE' : d < today ? (st === 'OPEN' ? 'OVERDUE' : 'MISSED') : 'PLANNED';
  var out = { date: d, status: s };
  if (o.extra) out.extra = true;
  if (o.work_order_code) out.wo = String(o.work_order_code);
  if (o.done_date && isDateStr_(String(o.done_date))) {
    out.done = String(o.done_date);
    if (s === 'LATE' && out.done > d) out.late = isoDayDiff_(d, out.done);
  }
  if (o.done_by_name) out.by = String(o.done_by_name);
  return out;
}

/**
 * pm.me — xem đầu tệp. Máy ghép theo ID (thiết bị Checksheet lấy nguyên ID của M&E), không có thì theo mã; khu vực theo máy bên
 * Checksheet (không có thì khu vực của M&E). Người dùng chỉ thấy máy khu vực mình.
 */
function pmMe_(ctx) { return pmMeFor_(ctx, ctx.req.payload || {}); }

/** Phần đọc của pm.me (dùng lại cho hai tệp bảo dưỡng năm, 49_pm_files) */
function pmMeFor_(ctx, p) {
  var today = todayVN_();
  var due = p.due === true;
  var years;
  if (due) {
    var y0 = addDaysIso_(today, -ME_PM_DUE_BACK_).slice(0, 4), y1 = addDaysIso_(today, ME_PM_DUE_AHEAD_).slice(0, 4);
    years = y0 === y1 ? [y1] : [y0, y1];
  } else {
    var y = String(p.year === undefined || p.year === null || p.year === '' ? today.slice(0, 4) : p.year);
    if (!/^\d{4}$/.test(y) || y < '2020' || y > '2100') throw validationError_([fieldError_('year', 'INVALID_VALUE')]);
    years = [y];
  }
  var base = { linked: meLinked_(), year: Number(years[years.length - 1]), today: today, plans: [] };
  if (!base.linked) return Object.assign(base, { ok: false, code: 'NOT_LINKED' });
  var areas = readRows_('Areas');
  var areaBy = {};
  areas.forEach(function (a) { areaBy[a.area_id] = a; });
  var areaSet = null;
  if (p.area_id) {
    areaSet = {};
    var add = function (id) { if (areaSet[id]) return; areaSet[id] = true; areas.forEach(function (a) { if (a.parent_area_id === id) add(a.area_id); }); };
    add(String(p.area_id));
  }
  var macs = {}, byCode = {};
  readRows_('Machines').forEach(function (m) { macs[m.machine_id] = m; if (m.machine_code) byCode[m.machine_code] = m; });
  var lo = due ? addDaysIso_(today, -ME_PM_DUE_BACK_) : '', hi = due ? addDaysIso_(today, ME_PM_DUE_AHEAD_) : '';
  var plans = {}, order = [], code = '', stale = false, at = 0, okAny = false;
  years.forEach(function (yr) {
    var r = mePmFeed_(yr, !!p.refresh && !due);
    if (!r.ok) { code = code || r.code; return; }
    okAny = true;
    if (r.stale) { stale = true; code = code || r.code; }
    at = at ? Math.min(at, r.at) : r.at;
    (r.data.plans || []).forEach(function (pl) {
      var mac = macs[pl.equipment_id] || (pl.equipment_code && byCode[pl.equipment_code]) || null;
      var areaId = String(mac ? mac.area_id || '' : pl.location_id || '');
      if (!areaAllowed_(ctx.user, areaId) || (areaSet && !areaSet[areaId])) return;
      var occ = (pl.occurrences || []).filter(function (o) { return isDateStr_(String(o.date || '')) && (!due || (o.date >= lo && o.date <= hi)); })
        .map(function (o) { return mePmOcc_(o, today); });
      var cur = plans[pl.plan_id];
      if (cur) { cur.occ = cur.occ.concat(occ); return; }
      var cl = pl.checklist || null;
      var ar = areaBy[areaId];
      plans[pl.plan_id] = {
        plan_id: String(pl.plan_id), plan_code: String(pl.plan_code || ''), machine_id: mac ? mac.machine_id : String(pl.equipment_id || ''),
        machine_code: mac ? mac.machine_code : String(pl.equipment_code || ''), machine_name_vi: mac ? mac.name_vi : String(pl.equipment_name_vi || ''),
        machine_name_zh: mac ? mac.name_zh : String(pl.equipment_name_zh || ''), in_cs: !!mac, area_id: areaId,
        area: ar ? (ar.name_vi || ar.name_zh || '') : '', title_vi: String(pl.title_vi || ''), title_zh: String(pl.title_zh || ''),
        cycle: mePmCycle_(pl), interval_type: String(pl.interval_type || ''), interval_value: pl.interval_value === '' || pl.interval_value === null || pl.interval_value === undefined ? '' : Number(pl.interval_value),
        active: pl.active !== false, form_code: cl ? String(cl.form_code || '') : '', checklist_vi: cl ? String(cl.name_vi || '') : '', checklist_zh: cl ? String(cl.name_zh || '') : '',
        steps: cl && Array.isArray(cl.steps) ? cl.steps.map(function (s) { return { no: Number(s.no) || 0, vi: String(s.label_vi || ''), zh: String(s.label_zh || '') }; }) : [],
        occ: occ
      };
      order.push(pl.plan_id);
    });
  });
  var list = order.map(function (id) { return plans[id]; }).filter(function (pl) {
    pl.occ.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return pl.occ.length > 0;
  });
  list.sort(function (a, b) { return String(a.machine_code).localeCompare(String(b.machine_code)) || String(a.plan_code).localeCompare(String(b.plan_code)); });
  return Object.assign(base, { ok: okAny, code: code, stale: stale, fetched_at: at ? isoVN_(new Date(at)) : '', plans: list });
}

/**
 * Việc M&E của tháng ym theo máy (d1.41 — biểu đầy đủ: phần B có cả việc làm ở M&E): {linked, ok, code, by: {machine_id: [{plan_id,
 * plan_code, title_vi/zh, cycle, occ}]}}. occ giữ đợt có ngày KH hoặc ngày làm trong tháng. Chưa nối / M&E cũ (FORBIDDEN) / lỗi → by rỗng.
 * M&E trả lịch theo năm của ngày KH: tháng 1–3 đọc thêm năm trước (KH tháng 12 làm muộn sang năm mới), tháng 12 đọc thêm năm sau (KH
 * tháng 1 làm sớm) — d1.54, trước đây các việc đó không có ở phiếu của tháng đã làm.
 */
function mePmMonth_(ym) {
  var out = { linked: meLinked_(), ok: false, code: '', by: {} };
  if (!out.linked) return out;
  var read = function (y) { try { return mePmFeed_(y, false); } catch (e) { return { ok: false, code: mePmErrCode_(e) }; } };
  var year = Number(ym.slice(0, 4)), mm = Number(ym.slice(5, 7));
  // Năm của tháng in đọc sau cùng: dòng Lịch bảo dưỡng M&E ở Trạng thái hệ thống ghi lần đọc cuối
  var side = mm <= 3 ? read(year - 1) : mm === 12 ? read(year + 1) : null;
  var r = read(year);
  if (!r.ok) { out.code = r.code || 'ERROR'; return out; }
  out.ok = true;
  if (r.stale) out.code = r.code || '';
  else if (side && (!side.ok || side.stale)) out.code = side.code || '';
  var plans = {}, order = [];
  [r, side].forEach(function (f) {
    ((f && f.ok && f.data.plans) || []).forEach(function (pl) {
      var k = String(pl.plan_id);
      if (!plans[k]) { plans[k] = { pl: pl, occ: [] }; order.push(k); }
      plans[k].occ = plans[k].occ.concat(pl.occurrences || []);
    });
  });
  var today = todayVN_();
  var macs = {}, byCode = {};
  readRows_('Machines').forEach(function (m) { macs[m.machine_id] = m; if (m.machine_code) byCode[m.machine_code] = m; });
  order.forEach(function (k) {
    var pl = plans[k].pl;
    var mac = macs[pl.equipment_id] || (pl.equipment_code && byCode[pl.equipment_code]) || null;
    if (!mac) return;
    var occ = plans[k].occ.filter(function (o) { return isDateStr_(String(o.date || '')); }).map(function (o) { return mePmOcc_(o, today); })
      .filter(function (o) { return o.date.slice(0, 7) === ym || String(o.done || '').slice(0, 7) === ym; });
    if (!occ.length) return;
    occ.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    (out.by[mac.machine_id] = out.by[mac.machine_id] || []).push({
      plan_id: String(pl.plan_id), plan_code: String(pl.plan_code || ''), title_vi: String(pl.title_vi || ''), title_zh: String(pl.title_zh || ''), cycle: mePmCycle_(pl), occ: occ
    });
  });
  Object.keys(out.by).forEach(function (id) { out.by[id].sort(function (a, b) { return a.plan_code.localeCompare(b.plan_code); }); });
  return out;
}

/** Dòng ghi chú trên phiếu khi đã nối M&E mà không đọc được lịch (lỗi mạng…); M&E cũ chưa có cửa đọc (FORBIDDEN) thì không ghi */
function mePmNoteLine_(meM) {
  if (!meM || !meM.linked || meM.code === 'FORBIDDEN') return '';
  if (!meM.ok) return lab_('rpt.me_unread', { E: meM.code });
  return meM.code ? lab_('rpt.me_stale') : '';
}

/**
 * Biểu chính của máy (việc M&E in vào phần B của biểu này): biểu theo ngày/ca đầu tiên trong các biểu của máy trong tháng (theo mã biểu),
 * không có thì biểu đầu tiên. md từ monthData_.
 */
function meHolderTid_(md) {
  var tplById = {}, runsTpl = {};
  md.templates.forEach(function (t) { tplById[t.template_id] = t; });
  md.runs.forEach(function (r) { runsTpl[r.template_id] = true; });
  var tpls = dossierTplsOf_(md.machine, md.assignments, tplById, runsTpl, md.ym, '');
  var day = tpls.filter(function (t) { return t.frequency === 'DAY' || t.frequency === 'SHIFT'; })[0];
  return day ? day.template_id : (tpls[0] ? tpls[0].template_id : '');
}

/** Việc M&E của máy để in kèm phiếu có biểu tpls: {tid, plans} hoặc null */
function meFor_(meM, md) {
  var plans = meM && meM.by ? meM.by[md.machine.machine_id] : null;
  return plans && plans.length ? { tid: meHolderTid_(md), plans: plans } : null;
}
