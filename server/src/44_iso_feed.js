/* 44_iso_feed: cửa chỉ-đọc "ngày có hồ sơ" cho app ISO · 体系管理 (1.0.0-d1.30, điện nước Phiên 6; hợp đồng Phần K hướng dẫn app ISO).
 * Bản đầu ở nhánh d1.5 (11/11/2026) chưa từng vào main → các bản sau dán Code.gs đã làm mất cửa này; d1.30 đưa lại và thêm điện nước.
 *
 * Máy chủ app ISO (mỗi giờ) hỏi: mã biểu nào có hồ sơ vào ngày nào. Không cần phiên; khóa bằng mã kết nối FEED_KEY_ISO trong Thuộc tính
 * tập lệnh (tạo bằng adminCreateFeedKeyIso, chép sang app ISO → Quản trị → Kết nối M&E / Checksheet → thẻ App Checksheet). Riêng với mã
 * kết nối M&E (ME_FEED_KEY) mà Checksheet dùng để lấy thiết bị.
 *
 *   POST {api_contract_version:'1.0', action:'feed.isoEvidence', payload:{key, since:'YYYY-MM-DD', client:'ISO'}, device_id, app_version}
 *   → data = {app_id:'CS', items:[{form_code, date, count}], server_time}
 *
 * Ngày có hồ sơ:
 *  - lượt kiểm: ngày làm việc (Runs.work_date) của lượt thuộc mẫu có Templates.form_code; count = số lượt trong ngày (mẫu đã ngừng vẫn
 *    tính lượt cũ; lượt đã xóa — archived_at — không tính);
 *  - điện nước: ngày (giờ VN) của lần đọc chỉ số còn hiệu lực (VALID / NEEDS_REVIEW, không VOID, không xóa) → mã biểu của báo cáo điện
 *    nước (Settings utility_form_code, mặc định BM-CĐ-08-01; trống = không gửi); count = số lần đọc trong ngày.
 * Mẫu nào cũng mang đúng mã đó thì cộng chung. Chỉ trả mã biểu, ngày, số lượt: không tên máy, người kiểm, kết quả, chỉ số hay ảnh.
 * App ISO không ghi gì sang Checksheet. Năm đã lưu trữ (43_archive) không còn trong app → không gửi (ISO giữ Evidence đã nhận). */

var ISO_FEED_DAYS_ = 400;        // since cũ hơn hôm nay − 400 ngày thì tự cắt
var ISO_FEED_MAX_ITEMS_ = 60000; // tối đa của hợp đồng (giữ các ngày gần nhất)
var ISO_FEED_MIN_KEY_ = 24;      // mã ngắn hơn coi như chưa đặt (giống feed.equipment của M&E)

/** feed.isoEvidence {key, since?, client?} — public, chỉ đọc; thiếu hoặc sai mã → FORBIDDEN */
function feedIsoEvidence_(req) {
  var p = req.payload || {};
  var want = prop_('FEED_KEY_ISO') || '';
  if (want.length < ISO_FEED_MIN_KEY_ || !ctEqualStr_(String(p.key || ''), want)) throw apiError_('FORBIDDEN');
  var today = todayVN_();
  var floor = addDaysIso_(today, -ISO_FEED_DAYS_);
  var since = typeof p.since === 'string' ? trimStr_(p.since) : '';
  if (!isDateStr_(since) || since < floor) since = floor;
  return { app_id: APP_ID, items: isoEvidenceItems_(since, today), server_time: isoVN_(now_()) };
}

/** Đã tạo mã kết nối cho app ISO (dòng iso_feed ở Trạng thái hệ thống) */
function isoFeedOn_() {
  return String(prop_('FEED_KEY_ISO') || '').length >= ISO_FEED_MIN_KEY_;
}

/** [{form_code, date, count}] của các ngày trong [since, today], mới nhất trước khi phải cắt */
function isoEvidenceItems_(since, today) {
  var counts = {};
  var bump = function (code, d) {
    if (!code || !isDateStr_(d) || d < since || d > today) return;
    var k = code + '\n' + d;
    counts[k] = (counts[k] || 0) + 1;
  };
  var codeOf = {};
  readCols_('Templates', ['form_code']).forEach(function (t) {
    var c = trimStr_(t.form_code);
    if (c) codeOf[t.template_id] = c;
  });
  readCols_('Runs', ['template_id', 'work_date', 'archived_at']).forEach(function (r) {
    if (r.archived_at) return;
    bump(codeOf[r.template_id], String(r.work_date || ''));
  });
  var uCode = trimStr_(setting_('utility_form_code'));
  if (uCode && meterReady_()) {
    // Số ước lượng (d1.36) không phải lần đọc đồng hồ thật → không tính là bằng chứng đã đọc
    readCols_('MeterReadings', ['measured_at', 'status', 'archived_at', 'estimated']).forEach(function (r) {
      if (r.archived_at || r.status === 'VOID' || isEstReading_(r)) return;
      var t = tms_(r.measured_at);
      if (t === null) return;
      bump(uCode, dateVN_(new Date(t)));
    });
  }
  var items = Object.keys(counts).map(function (k) {
    var i = k.indexOf('\n');
    return { form_code: k.slice(0, i), date: k.slice(i + 1), count: counts[k] };
  });
  items.sort(function (a, b) {
    return a.date !== b.date ? (a.date < b.date ? 1 : -1) : (a.form_code < b.form_code ? -1 : (a.form_code > b.form_code ? 1 : 0));
  });
  return items.slice(0, ISO_FEED_MAX_ITEMS_);
}

/**
 * Chạy từ trình soạn: tạo mã kết nối cho app ISO (một lần) và in ra nhật ký để chép sang app ISO → Tài khoản → Quản trị →
 * Kết nối M&E / Checksheet → thẻ App Checksheet. Đã có mã thì in lại mã cũ (không đổi, app ISO vẫn chạy).
 * Muốn đổi mã (lộ mã): xóa FEED_KEY_ISO trong Thuộc tính tập lệnh rồi chạy lại, dán mã mới bên app ISO.
 */
function adminCreateFeedKeyIso() {
  var props = PropertiesService.getScriptProperties();
  var k = props.getProperty('FEED_KEY_ISO');
  if (!k || k.length < ISO_FEED_MIN_KEY_) {
    k = b64url_(randomSecret32_());
    props.setProperty('FEED_KEY_ISO', k);
    log_('Đã tạo mã kết nối mới cho app ISO.');
  } else {
    log_('Đã có mã kết nối cho app ISO (giữ nguyên, app ISO không phải dán lại).');
  }
  log_('Mã kết nối cho app ISO: ' + k);
  log_('Chép mã này và link /exec của máy chủ Checksheet này sang app ISO → Tài khoản → Quản trị → Kết nối M&E / Checksheet → thẻ App Checksheet. Không gửi mã qua chat.');
}
