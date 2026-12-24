/**
 * Checksheet · 点检表 — Code.gs 1.0.0-d1.57
 * TỆP TẠO TỰ ĐỘNG từ server/src/*.js bằng "npm run build". Không sửa tay.
 * Dán toàn bộ nội dung vào tệp Code.gs của dự án Apps Script Checksheet.
 * Không chứa ID, khóa bí mật hay dữ liệu: các giá trị đó nằm trong Thuộc tính tập lệnh.
 */

// ===== 00_config.js =====
/* =====================================================================
 * Checksheet · 点检表 — máy chủ Google Apps Script
 * 00_config: hằng số, Settings mặc định, khóa SystemState
 * Lõi (PIN, phiên, ghi có xác nhận, đồng bộ, hàng chờ offline) lấy từ app M&E đã chạy THẬT.
 * ===================================================================== */

var APP_ID = 'CS';
var SERVER_VERSION = '1.0.0-d1.57';
var API_CONTRACT_VERSION = '1.0';
var SCHEMA_VERSION = '1.7.0';  // 1.1.0 (d1.7): sheet điện nước Meters, MeterSegments, MeterReadings; 1.2.0 (d1.9): MeterEvents;
                               // 1.3.0 (d1.11): Templates.off_days, plan_json; TemplateItems.cycle (biểu kiểm tra & bảo dưỡng)
                               // 1.4.0 (d1.22): sheet MonthLocks (chốt tháng)
                               // 1.5.0 (d1.25): Runs.pm_json (bảo dưỡng định kỳ trong biểu — báo cáo Kế hoạch – Thực hiện)
                               // 1.6.0 (d1.27): Meters.loss_tol_pct (ngưỡng thất thoát riêng), sheet BalanceNotes (cách xử lý thất thoát)
                               // 1.7.0 (d1.36): MeterReadings.estimated (số ước lượng cho ngày nghỉ không đọc đồng hồ)
var TZ = 'Asia/Ho_Chi_Minh';
var TZ_OFFSET_MIN = 7 * 60; // Việt Nam không có giờ mùa hè
var RELEASED_DOT = 1;

var SCHEMA_DOTS_ = { '1.0.0': 1, '1.1.0': 1, '1.2.0': 1, '1.3.0': 1, '1.4.0': 1, '1.5.0': 1, '1.6.0': 1, '1.7.0': 1 };
var NAME_PREFIX = 'CS_';    // tên spreadsheet, thư mục Drive

/** Bản ghi do máy chủ tạo thay mặt hệ thống (lấy thiết bị từ M&E, dịch nền, trigger). */
var SYSTEM_USER = 'SYSTEM';

/**
 * Lịch nghỉ mặc định năm 2027 (theo biểu kiểm tra & bảo dưỡng người dùng gửi 05/12/2026): lễ Việt Nam và nghỉ Tết công ty
 * 01/02–14/02. Sửa ở Cấu hình → Lịch ngày nghỉ. Mẫu có "Nghỉ theo lịch" (Templates.off_days) không phải kiểm những ngày này.
 */
var OFF_DATES_DEFAULT_ = ['2027-01-01', '2027-04-16', '2027-04-30', '2027-05-01', '2027-09-02', '2027-09-03', '2027-11-24']
  .map(function (d) { return { d: d, t: 'HOLIDAY' }; })
  .concat([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map(function (n) { return { d: '2027-02-' + (n < 10 ? '0' : '') + n, t: 'TET' }; }))
  .sort(function (a, b) { return a.d < b.d ? -1 : 1; });
var OFF_DATE_KINDS_ = ['HOLIDAY', 'TET'];

/** Ca mặc định: ca 3 qua nửa đêm tính vào ngày bắt đầu ca */
var DEFAULT_SHIFTS_ = [{ no: 1, start: '06:00', end: '14:00' }, { no: 2, start: '14:00', end: '22:00' }, { no: 3, start: '22:00', end: '06:00' }];

/**
 * Settings mặc định.
 * [khóa, kiểu, mặc định, gửi xuống client, đợt, mô tả Việt, mô tả Trung]
 */
var SETTINGS_DEFAULTS = [
  ['session_days', 'INT', 30, true, 1, 'Số ngày của phiên đăng nhập', '登录会话天数'],
  ['session_warn_days', 'INT', 3, true, 1, 'Cảnh báo trước khi phiên hết hạn (ngày)', '会话到期前提醒天数'],
  ['change_pin_session_minutes', 'INT', 10, false, 1, 'Hạn phiên đổi PIN (phút)', '修改PIN会话时限（分钟）'],
  ['reauth_window_minutes', 'INT', 5, true, 1, 'Hạn của lần nhập lại PIN (phút)', '重新输入PIN有效时间（分钟）'],
  ['temp_pin_hours', 'INT', 72, false, 1, 'Hạn PIN tạm (giờ)', '临时PIN有效期（小时）'],
  ['max_sessions_per_user', 'INT', 10, false, 1, 'Số phiên tối đa mỗi người', '每人最多会话数'],
  ['login_fail_limit', 'INT', 5, false, 1, 'Số lần sai PIN trước khi khóa', '锁定前允许输错PIN次数'],
  ['login_fail_window_minutes', 'INT', 15, false, 1, 'Cửa sổ đếm lần sai (phút)', '输错计数时间窗（分钟）'],
  ['login_lock_minutes', 'INT', 15, false, 1, 'Thời gian khóa (phút)', '锁定时长（分钟）'],
  ['login_global_fail_limit', 'INT', 30, false, 1, 'Số lần sai toàn hệ thống trước khi tạm dừng', '全系统暂停登录前的输错次数'],
  ['login_global_window_minutes', 'INT', 10, false, 1, 'Cửa sổ đếm sai toàn hệ thống (phút)', '全系统输错计数时间窗（分钟）'],
  ['login_global_pause_minutes', 'INT', 10, false, 1, 'Thời gian tạm dừng đăng nhập (phút)', '暂停登录时长（分钟）'],
  ['auth_attempts_retention_days', 'INT', 90, false, 1, 'Số ngày giữ nhật ký đăng nhập', '登录记录保留天数'],
  ['offline_unlock_attempts', 'INT', 5, true, 1, 'Số lần mở khóa ngoại tuyến sai trước khi khóa', '离线解锁锁定前允许输错次数'],
  ['offline_lock_minutes', 'INT', 15, true, 1, 'Thời gian khóa mở khóa ngoại tuyến (phút)', '离线解锁锁定时长（分钟）'],
  ['offline_max_lockouts', 'INT', 3, true, 1, 'Số lần bị khóa liên tiếp trước khi xóa dữ liệu đăng nhập trên máy', '连续锁定次数上限（超出则清除本机登录数据）'],
  ['offline_pbkdf2_iterations', 'INT', 200000, true, 1, 'Số vòng PBKDF2 cho mở khóa ngoại tuyến', '离线解锁PBKDF2迭代次数'],
  ['offline_probe_seconds', 'INT', 12, true, 1, 'Thời gian chờ máy chủ khi mở app (giây)', '打开应用时等待服务器时间（秒）'],
  ['machine_translation_enabled', 'BOOL', true, false, 1, 'Bật dịch máy', '启用机器翻译'],
  ['mt_chunk_chars', 'INT', 1000, false, 1, 'Độ dài tối đa mỗi đoạn dịch', '每段翻译最大字符数'],
  ['mt_max_fields_per_request', 'INT', 20, false, 1, 'Số trường dịch tối đa mỗi lần lưu', '每次保存最多翻译字段数'],
  ['mt_sync_budget_seconds', 'INT', 6, false, 1, 'Thời gian dịch tối đa khi lưu (giây)', '保存时翻译最长时间（秒）'],
  ['mt_daily_budget', 'INT', 3000, false, 1, 'Số lượt dịch tối đa mỗi ngày', '每日最多翻译次数'],
  ['app_base_url', 'STRING', '', false, 1, 'Địa chỉ app', '应用地址'],
  ['min_client_version', 'STRING', '1.0.0', true, 1, 'Phiên bản app tối thiểu (vd 1.0.0-d1.54; không cao hơn bản máy chủ)', '最低应用版本（如1.0.0-d1.54；不得高于服务器版本）'],
  ['client_timeout_seconds', 'INT', 30, true, 1, 'Thời gian chờ request thường (giây)', '普通请求超时（秒）'],
  ['client_long_timeout_seconds', 'INT', 55, true, 1, 'Thời gian chờ request dài (giây)', '长请求超时（秒）'],
  ['sync_page_size', 'INT', 500, true, 1, 'Số dòng mỗi trang đồng bộ', '同步每页行数'],
  ['doc_max_bytes', 'INT', 10485760, true, 1, 'Dung lượng tối đa mỗi tệp (byte)', '单个文件最大字节数'],
  ['doc_mobile_upload_max_bytes', 'INT', 5242880, true, 1, 'Dung lượng tối đa mỗi tệp khi tải lên từ điện thoại (byte)', '手机上传单个文件最大字节数'],
  ['photo_max_edge_px', 'INT', 1600, true, 1, 'Cạnh dài tối đa của ảnh (px)', '照片最长边（像素）'],
  ['photo_jpeg_quality', 'NUMBER', 0.8, true, 1, 'Chất lượng JPEG của ảnh', '照片JPEG质量'],
  ['photo_thumb_edge_px', 'INT', 400, true, 1, 'Cạnh dài của ảnh nhỏ (px)', '缩略图最长边（像素）'],
  ['backup_weekday', 'ENUM', 'SUNDAY', false, 1, 'Ngày sao lưu trong tuần', '每周备份日'],
  ['backup_hour', 'INT', 1, false, 1, 'Giờ sao lưu', '备份时间'],
  ['backup_keep_count', 'INT', 8, false, 1, 'Số bản sao lưu giữ lại', '保留备份份数'],
  // Checksheet
  ['shifts_json', 'JSON', DEFAULT_SHIFTS_, true, 1, 'Giờ các ca (ca qua nửa đêm tính vào ngày bắt đầu ca)', '班次时间（跨午夜的班次计入开始日期）'],
  ['runs_sync_days', 'INT', 40, true, 1, 'Số ngày lượt kiểm giữ trên máy', '本机保留点检记录天数'],
  ['missed_lookback_days', 'INT', 7, true, 1, 'Số ngày xem lại máy bỏ sót', '回看漏检天数'],
  ['check_backdate_days', 'INT', 7, true, 1, 'Lượt kiểm ghi muộn tối đa (ngày, khi mất mạng)', '离线补交点检最长天数'],
  // Lịch ngày nghỉ (d1.11): mẫu có "Nghỉ theo lịch" (theo ca, theo ngày) không phải kiểm, không tính bỏ sót, ô xám trên bảng tháng
  ['off_weekdays', 'STRING', '7', true, 1, 'Ngày nghỉ hằng tuần (1 = Thứ Hai … 7 = Chủ nhật)', '每周休息日（1=周一…7=周日）'],
  ['off_dates_json', 'JSON', OFF_DATES_DEFAULT_, true, 1, 'Ngày lễ, nghỉ Tết', '节假日、春节休假'],
  ['report_logo_file_id', 'STRING', '', false, 1, 'Tệp logo trên báo cáo (Drive)', '报表标志文件（云端硬盘）'],
  ['report_logo_rev', 'STRING', '', true, 1, 'Phiên bản logo trên báo cáo', '报表标志版本'],
  // Điện nước (d1.7, chuyển từ M&E). Hiện ở màn Cấu hình từ d1.8 (app có màn đồng hồ, nhập chỉ số — Phiên 2)
  ['meter_boundary_window_hours', 'INT', 24, true, 1, 'Cửa sổ chốt chỉ số theo kỳ (giờ, tính từ 00:00)', '抄表周期结算时间窗（小时，自00:00起）'],
  ['reading_self_edit_hours', 'INT', 24, true, 1, 'Thời gian người đọc tự sửa chỉ số của mình (giờ)', '抄表人修改本人读数时限（小时）'],
  ['meter_sync_days', 'INT', 45, true, 1, 'Số ngày chỉ số đồng hồ giữ trên máy', '本机保留仪表读数天数'],
  // Báo cáo tháng điện nước (d1.10, Phiên 4): mã biểu ISO in trên PDF/Excel; ngưỡng chênh lệch tổng – nhánh chung theo loại (%)
  ['utility_form_code', 'STRING', 'BM-CĐ-08-01', true, 1, 'Mã biểu mẫu ISO của báo cáo điện nước', '水电报表ISO表单编号'],
  ['meter_loss_tol_elec', 'NUMBER', 3, true, 1, 'Ngưỡng chênh lệch đồng hồ tổng – nhánh: điện (%)', '总表与分表差异允许范围：电（%）'],
  ['meter_loss_tol_water', 'NUMBER', 5, true, 1, 'Ngưỡng chênh lệch đồng hồ tổng – nhánh: nước (%)', '总表与分表差异允许范围：水（%）']
];

/** Khóa SystemState ban đầu. Bộ đếm `code_seq.*`, `table_rev.*` thêm khi dùng. */
var SYSTEM_STATE_INITIAL = [
  ['dataset_epoch', 'STRING', ''],
  ['maintenance_mode', 'BOOL', false],
  ['sync_revision', 'INT', 0],
  ['schema_version', 'STRING', SCHEMA_VERSION],
  ['login_paused_until', 'DATETIME', ''],
  ['mt_paused_until', 'DATETIME', ''],
  ['last_backup_at', 'DATETIME', ''],
  ['last_backup_ref', 'STRING', ''],
  ['last_backup_status', 'ENUM', ''],
  ['last_restore_at', 'DATETIME', ''],
  ['restored_from_ref', 'STRING', ''],
  ['restored_backup_at', 'DATETIME', ''],
  ['restored_by', 'STRING', ''],
  ['me_last_sync_at', 'DATETIME', ''],
  ['me_last_sync_status', 'STRING', ''],
  ['me_last_sync_error', 'STRING', ''],
  ['me_source_rev', 'STRING', '']
];

/** Mẫu mã hiển thị. yymm: true khi có phần năm-tháng. */
var CODE_PATTERNS = {
  TEMPLATE: { prefix: 'MS', digits: 4, yymm: false, sheet: 'Templates', col: 'template_code' },
  REPORT: { prefix: 'BC', digits: 3, yymm: true, sheet: null, col: null },
  METER: { prefix: 'DH', digits: 4, yymm: false, sheet: 'Meters', col: 'meter_code' }
};

/** Loại hồ sơ của ảnh (Documents.entity_type) */
var DOC_ENTITY_SHEETS_ = {
  RUN: { sheet: 'Runs', key: 'run_id', kind: 'PHOTO_CHECK' }, ABNORMAL: { sheet: 'Abnormals', key: 'abnormal_id', kind: 'PHOTO_CHECK' },
  READING: { sheet: 'MeterReadings', key: 'reading_id', kind: 'PHOTO_METER' } // ảnh đồng hồ khi ghi chỉ số (tùy chọn)
};

/** Trường không dịch tự động. Tên trường gốc (không hậu tố _vi/_zh). */
var NO_MT_FIELDS = {
  Settings: ['description']
};

/** Kiểu nhập của hạng mục và kiểu tiêu chuẩn */
var INPUT_TYPES_ = ['NUMBER', 'THREE_PHASE', 'CHOICE', 'PASS_FAIL', 'TEXT'];
var STD_TYPES_ = ['RANGE', 'MAX', 'MIN', 'TOL', 'NONE'];
var ITEM_GROUPS_ = ['TEMP', 'PRESS', 'ELEC', 'MECH', 'LEVEL', 'QUALITY', 'VISUAL', 'OTHER'];
var FREQUENCIES_ = ['SHIFT', 'DAY', 'WEEK', 'MONTH'];
var FORM_SCHEMA_ = '1.3.0';             // Templates.off_days, plan_json; TemplateItems.cycle (d1.11)
var CHOICE_RESULTS_ = ['OK', 'WARN', 'FAIL'];

/** Điện nước (d1.7) */
var UTILITY_TYPES_ = ['ELECTRICITY', 'WATER'];
var UTILITY_UNIT_ = { ELECTRICITY: 'kWh', WATER: 'm³' };
var METER_READ_FREQS_ = ['SHIFT', 'DAY', 'WEEK', 'MONTH'];
var METER_READ_FREQ_DEFAULT_ = 'DAY';   // người dùng chốt 04/12/2026: mặc định đọc mỗi ngày
var METER_SCHEMA_ = '1.1.0';            // máy chủ đã chạy migrateSchema có sheet điện nước
var METER_EVENT_SCHEMA_ = '1.2.0';      // có sheet MeterEvents (sự kiện đồng hồ, d1.9)
var METER_BAL_SCHEMA_ = '1.6.0';        // Meters.loss_tol_pct + sheet BalanceNotes (thất thoát, d1.27)
var METER_EST_SCHEMA_ = '1.7.0';        // MeterReadings.estimated (số ước lượng ngày nghỉ, d1.36)
var METER_EVENT_TYPES_ = ['REPLACE', 'RESET', 'MULTIPLIER_CHANGE'];

// ===== 01_util.js =====
/* 01_util: thời gian, UUID, byte, băm, mã hóa (phụ lục 1.5 mục 3.1, 3.3, 3.5) */

function now_() {
  return new Date();
}

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

/** Đổi Date sang các phần ngày giờ theo giờ Việt Nam (+07:00, không có giờ mùa hè). */
function vnParts_(d) {
  var t = new Date(d.getTime() + TZ_OFFSET_MIN * 60000);
  return {
    y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(),
    hh: t.getUTCHours(), mi: t.getUTCMinutes(), ss: t.getUTCSeconds()
  };
}

/** ISO 8601 có múi giờ, vd 2026-10-07T08:00:00+07:00 */
function isoVN_(d) {
  if (!d) return '';
  var p = vnParts_(d);
  return p.y + '-' + pad2_(p.m) + '-' + pad2_(p.d) + 'T' + pad2_(p.hh) + ':' + pad2_(p.mi) + ':' + pad2_(p.ss) + '+07:00';
}

/** YYYY-MM-DD theo giờ Việt Nam */
function dateVN_(d) {
  var p = vnParts_(d);
  return p.y + '-' + pad2_(p.m) + '-' + pad2_(p.d);
}

/** yymm từ một ngày YYYY-MM-DD hoặc Date */
function yymm_(v) {
  var s = (v instanceof Date) ? dateVN_(v) : String(v);
  var m = /^(\d{4})-(\d{2})/.exec(s);
  if (!m) return '';
  return m[1].slice(2) + m[2];
}

function parseTime_(s) {
  if (!s) return null;
  if (s instanceof Date) return s;
  var t = Date.parse(String(s));
  return isNaN(t) ? null : new Date(t);
}

function isDateStr_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  var d = new Date(String(s) + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === String(s);
}

function unixNow_() {
  return Math.floor(now_().getTime() / 1000);
}

/**
 * Tra bảng hằng số bằng chữ người gọi gửi lên (mã thao tác, loại hồ sơ, mã khu vực…): chỉ nhận khóa của chính bảng.
 * Tra thẳng `bang[khoa]` thì "constructor", "toString"… (thuộc tính có sẵn của JavaScript) cũng thành "có" (d1.53).
 */
function own_(map, key) {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

/** Che link, email, mã dài (ID bảng tính, tệp Drive, bản triển khai) trong lời lỗi trước khi gửi ra ngoài (d1.53) */
function hideIds_(s) {
  return String(s).replace(/https?:\/\/\S+/gi, '[link]').replace(/[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[^\s@<>"'(),;:]+/g, '[email]').replace(/[A-Za-z0-9_-]{25,}/g, '[id]');
}

/** UUID v4 chữ thường do máy chủ sinh (3.3) */
function uuid_() {
  return Utilities.getUuid().toLowerCase();
}

var UUID_V4_RE_ = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function isUuidV4_(s) {
  return typeof s === 'string' && UUID_V4_RE_.test(s);
}

/* ---------- byte ---------- */

/** Chuỗi → byte UTF-8 (byte có dấu như Java) */
function utf8Bytes_(s) {
  return Utilities.newBlob(String(s)).getBytes();
}

/** Byte có dấu → 0..255 */
function u8_(b) {
  return b & 0xFF;
}

function sha256_(bytesOrString) {
  if (typeof bytesOrString === 'string') {
    return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytesOrString, Utilities.Charset.UTF_8);
  }
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytesOrString);
}

/** HMAC-SHA256(value, key) — dùng overload (byte[] value, byte[] key) */
function hmac256_(valueBytes, keyBytes) {
  return Utilities.computeHmacSha256Signature(valueBytes, keyBytes);
}

function b64_(bytes) {
  return Utilities.base64Encode(bytes);
}

function b64d_(s) {
  return Utilities.base64Decode(s);
}

/** Base64url không đệm (3.5) */
function b64url_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function b64urlDecode_(s) {
  var t = String(s);
  while (t.length % 4) t += '=';
  return Utilities.base64DecodeWebSafe(t);
}

/** So sánh hai mảng byte theo thời gian hằng: XOR cộng dồn, không dừng sớm. */
function ctEqualBytes_(a, b) {
  var n = Math.max(a.length, b.length);
  var diff = a.length ^ b.length;
  for (var i = 0; i < n; i++) {
    var x = i < a.length ? u8_(a[i]) : 0;
    var y = i < b.length ? u8_(b[i]) : 0;
    diff |= (x ^ y);
  }
  return diff === 0;
}

function ctEqualStr_(a, b) {
  return ctEqualBytes_(utf8Bytes_(a || ''), utf8Bytes_(b || ''));
}

/** 16 byte ngẫu nhiên = 16 byte đầu SHA-256(2 UUID) (3.5) */
function randomBytes16_() {
  return sha256_(Utilities.getUuid() + Utilities.getUuid()).slice(0, 16);
}

/** 32 byte bí mật = SHA-256(3 UUID) (3.14) */
function randomSecret32_() {
  return sha256_(Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid());
}

var CROCKFORD_ = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Mã hóa nChars ký tự Crockford base32 từ các bit đầu của mảng byte */
function crockford_(bytes, nChars) {
  var out = '';
  var bitBuf = 0, bitLen = 0, i = 0;
  while (out.length < nChars) {
    if (bitLen < 5) {
      bitBuf = ((bitBuf << 8) | u8_(bytes[i++])) & 0xFFFF;
      bitLen += 8;
    }
    var idx = (bitBuf >> (bitLen - 5)) & 31;
    bitLen -= 5;
    out += CROCKFORD_.charAt(idx);
  }
  return out;
}

/** qr_key: 20 ký tự Crockford (100 bit) từ SHA-256(2 UUID) (2.8) */
function newQrKey_() {
  return crockford_(sha256_(Utilities.getUuid() + Utilities.getUuid()), 20);
}

var QR_KEY_RE_ = /^[0-9A-HJKMNP-TV-Z]{20}$/;

/** Chuẩn hóa chuỗi nhập tay: bỏ cách/gạch, chữ hoa, O→0, I/L→1 */
function normalizeQrKey_(s) {
  var t = String(s || '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return QR_KEY_RE_.test(t) ? t : null;
}

/** JSON ổn định (khóa sắp xếp) để băm payload */
function stableStringify_(v) {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return '[' + v.map(stableStringify_).join(',') + ']';
  if (typeof v === 'object') {
    var keys = Object.keys(v).filter(function (k) { return v[k] !== undefined; }).sort();
    return '{' + keys.map(function (k) { return JSON.stringify(k) + ':' + stableStringify_(v[k]); }).join(',') + '}';
  }
  return JSON.stringify(v);
}

var SECRET_KEYS_ = ['pin', 'current_pin', 'new_pin', 'token', 'reauth_token', 'temp_pin'];

/** Bỏ khóa bí mật khỏi bản sao payload trước khi ghi log/Operations (3.15) */
function redact_(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(redact_);
  var out = {};
  Object.keys(obj).forEach(function (k) {
    if (SECRET_KEYS_.indexOf(k) >= 0) return;
    if (k === 'content_b64' || k === 'thumb_b64') { out[k] = '[' + String(obj[k] || '').length + ' chars]'; return; }
    out[k] = redact_(obj[k]);
  });
  return out;
}

function clone_(o) {
  return JSON.parse(JSON.stringify(o));
}

function trimStr_(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

/** So sánh phiên bản dạng a.b.c (bỏ phần -poc...) */
function cmpVersion_(a, b) {
  var pa = String(a || '0').split('-')[0].split('.').map(Number);
  var pb = String(b || '0').split('-')[0].split('.').map(Number);
  for (var i = 0; i < 3; i++) {
    var x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

/** Phiên bản app dạng a.b.c hoặc a.b.c-dX.Y → 5 số (không có phần -d thì 0.0, tức cũ hơn mọi bản -d); sai dạng → null */
function appVersionParts_(v) {
  var m = /^(\d+)\.(\d+)\.(\d+)(?:-d(\d+)\.(\d+))?$/.exec(String(v || ''));
  return m ? m.slice(1).map(function (x) { return Number(x || 0); }) : null;
}

/** So hai phiên bản app kể cả phần -dX.Y (cmpVersion_ bỏ phần đó: mọi bản tới nay đều là 1.0.0-d…); sai dạng coi như cũ nhất */
function cmpAppVersion_(a, b) {
  var pa = appVersionParts_(a) || [0, 0, 0, 0, 0], pb = appVersionParts_(b) || [0, 0, 0, 0, 0];
  for (var i = 0; i < 5; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  return 0;
}

/** Trong một request (doPost/doGet) ScriptProperties chỉ đọc một lần; hàm chạy tay thì đọc trực tiếp */
var PROPS_MEMO_ = null, PROPS_MEMO_ON_ = false;

function propsReset_(on) {
  PROPS_MEMO_ = null;
  PROPS_MEMO_ON_ = !!on;
}

function prop_(key) {
  if (!PROPS_MEMO_ON_) return PropertiesService.getScriptProperties().getProperty(key);
  if (!PROPS_MEMO_) PROPS_MEMO_ = PropertiesService.getScriptProperties().getProperties() || {};
  var v = PROPS_MEMO_[key];
  return v === undefined ? null : v;
}

function setProp_(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, String(value));
  if (PROPS_MEMO_) PROPS_MEMO_[key] = String(value);
}

function delProp_(key) {
  PropertiesService.getScriptProperties().deleteProperty(key);
  if (PROPS_MEMO_) delete PROPS_MEMO_[key];
}

function envName_() {
  return prop_('ENV') || 'THU';
}

function isTestEnv_() {
  return envName_() === 'THU';
}

function cache_() {
  return CacheService.getScriptCache();
}

// ===== 02_schema.js =====
/* 02_schema: sheet và cột của Checksheet */

/**
 * Bộ cột C cho bảng nghiệp vụ. `sync_revision` là mốc đồng bộ của dòng (sync.changes lấy dòng đổi sau cursor).
 */
var C_COLS = ['dataset_epoch', 'record_version', 'sync_revision', 'created_at', 'created_by', 'updated_at', 'updated_by', 'archived_at'];

/** Cột tiêu chuẩn dùng chung của thư viện hạng mục và hạng mục trong mẫu */
var STD_COLS_ = 'group_key name_vi name_zh input_type unit std_type std_min std_max std_nominal std_tol_pct warn_lo warn_hi ' +
  'choices_json extra_json std_text_vi std_text_zh how_vi how_zh';

/**
 * book: B = Nghiệp vụ, S = Bảo mật. c: thêm bộ C. i18n: thêm `i18n_meta`.
 * cols: tên cột cách nhau bằng dấu cách; kiểu suy theo tên (colType_), ghi đè bằng "ten:KIEU".
 */
var SHEETS = {
  // ---- Nghiệp vụ ----
  Settings: { book: 'B', dot: 1, key: 'setting_key', i18n: true,
    cols: 'setting_key value:STRING value_type description_vi description_zh updated_at updated_by' },
  SystemState: { book: 'B', dot: 1, key: 'state_key',
    cols: 'state_key value:STRING value_type updated_at updated_by' },
  Glossary: { book: 'B', dot: 1, key: 'glossary_id', c: true,
    cols: 'glossary_id term_vi term_zh note active approved_by approved_at' },
  // Khu vực và thiết bị: chỉ máy chủ ghi, lấy một chiều từ M&E (area_id = location_id, machine_id = equipment_id của M&E)
  Areas: { book: 'B', dot: 1, key: 'area_id', c: true,
    cols: 'area_id area_code name_vi name_zh parent_area_id active source synced_at' },
  Machines: { book: 'B', dot: 1, key: 'machine_id', c: true,
    cols: 'machine_id machine_code name_vi name_zh area_id me_status category_vi category_zh model qr_key active source synced_at' },
  LibraryItems: { book: 'B', dot: 1, key: 'item_id', c: true, i18n: true,
    cols: 'item_id ' + STD_COLS_ + ' sort_order active builtin' },
  // off_days (d1.11): mẫu theo ca/ngày nghỉ theo lịch công ty (Settings off_weekdays, off_dates_json) — ngày nghỉ không phải kiểm.
  // plan_json (d1.11, dùng từ d1.25): lịch bảo dưỡng {v:1, items:{item_key: [ngày…]}} của mẫu theo Kế hoạch năm.
  Templates: { book: 'B', dot: 1, key: 'template_id', c: true, i18n: true,
    cols: 'template_id template_code name_vi name_zh frequency shifts revision active note_vi note_zh form_code off_days plan_json' },
  // Mỗi lần sửa mẫu = một phiên bản mới (đủ các dòng); item_key giữ nguyên qua các phiên bản (tiêu chuẩn riêng theo máy dựa vào đó)
  // cycle (d1.11): chu kỳ in trên biểu (tuần/tháng/quý/6 tháng/năm) của hạng mục bảo dưỡng định kỳ
  TemplateItems: { book: 'B', dot: 1, key: 'template_item_id', c: true, i18n: true,
    cols: 'template_item_id template_id revision item_key step_no ' + STD_COLS_ + ' required photo_on_fail library_item_id cycle' },
  Assignments: { book: 'B', dot: 1, key: 'assignment_id', c: true,
    cols: 'assignment_id machine_id template_id active overrides_json start_date note' },
  // Một lượt kiểm = một dòng (kết quả từng hạng mục và tiêu chuẩn lúc kiểm nằm trong results_json).
  // pm_json (d1.25, schema 1.5.0): việc bảo dưỡng định kỳ đã ghi trong lượt [{k: item_key, r: kết quả, s: ký hiệu, b: người ghi}]
  Runs: { book: 'B', dot: 1, key: 'run_id', c: true,
    cols: 'run_id machine_id template_id template_revision assignment_id frequency period_key work_date shift status results_json ' +
      'filled_count total_count fail_count warn_count checked_by checked_at note pm_json' },
  Abnormals: { book: 'B', dot: 1, key: 'abnormal_id', c: true, i18n: true,
    cols: 'abnormal_id run_id machine_id template_id item_key item_name_vi item_name_zh value_text std_text result note ' +
      'period_key work_date shift reported_by reported_at status resolution_vi resolution_zh resolved_by resolved_at' },
  MissedReasons: { book: 'B', dot: 1, key: 'missed_id', c: true, i18n: true,
    cols: 'missed_id assignment_id machine_id template_id period_key work_date shift reason_vi reason_zh recorded_by recorded_at' },
  DayConfirms: { book: 'B', dot: 1, key: 'confirm_id', c: true,
    cols: 'confirm_id work_date area_id confirmed_by confirmed_at summary_json' },
  Documents: { book: 'B', dot: 1, key: 'document_id', c: true,
    cols: 'document_id entity_type entity_id parent_run_id kind drive_file_id mime_type access_scope active managed_folder_id ' +
      'owned_by_app drive_sharing_state sharing_updated_at sharing_error_code size_bytes thumb_drive_file_id item_key' },
  // ---- Điện nước (d1.7, chuyển từ M&E; schema 1.1.0) ----
  // Đồng hồ là danh mục riêng của Checksheet (M&E không còn đồng hồ); khu vực lấy từ M&E (Areas). read_freq: SHIFT/DAY/WEEK/MONTH
  Meters: { book: 'B', dot: 1, key: 'meter_id', c: true, i18n: true,
    cols: 'meter_id meter_code name_vi name_zh utility_type area_id parent_meter_id current_segment_id serial unit multiplier ' +
      'read_freq position_vi position_zh qr_key active note loss_tol_pct' },
  // Giai đoạn: thay đồng hồ / đặt lại / đổi hệ số mở giai đoạn mới (số đóng, số mở); giai đoạn 1 mở khi thêm đồng hồ
  MeterSegments: { book: 'B', dot: 1, key: 'segment_id', c: true,
    cols: 'segment_id meter_id serial start_at end_at opening_value closing_value multiplier event_id status seq_no' },
  // Chỉ số lũy kế theo giờ đọc thực tế. status: VALID | NEEDS_REVIEW (nhỏ hơn số trước, không dùng để tính) | VOID (đã hủy)
  // estimated (d1.36, schema 1.7.0): số ước lượng người dùng tự nhập cho ngày nghỉ không đọc đồng hồ (tính kỳ như số đọc; số đọc thật
  // cùng cửa sổ được ưu tiên; báo cáo đánh dấu "Ước lượng"; không tính là bằng chứng đã đọc gửi app ISO)
  MeterReadings: { book: 'B', dot: 1, key: 'reading_id', c: true, i18n: true,
    cols: 'reading_id meter_id meter_segment_id measured_at cumulative_value multiplier_at_reading reading_user_id status note_vi note_zh ' +
      'reading_kind event_id edit_reason void_reason estimated' },
  // Sự kiện đồng hồ (d1.9, schema 1.2.0): thay đồng hồ / đặt lại / đổi hệ số. Lập (cấp 2+, khu vực mình) → cấp 3/4 duyệt có PIN
  // (không tự duyệt; Quản trị tự duyệt phải ghi lý do, như M&E d4.34) → đóng giai đoạn cũ (số chốt), mở giai đoạn mới (số mở)
  MeterEvents: { book: 'B', dot: 1, key: 'event_id', c: true, i18n: true,
    cols: 'event_id meter_id event_type event_at old_serial new_serial closing_value opening_value old_segment_id new_segment_id ' +
      'old_multiplier new_multiplier status approved_by approved_at reject_reason note_vi note_zh' },
  // Thất thoát (d1.27, schema 1.6.0): Trưởng bộ phận ghi cách xử lý khi đồng hồ tổng vượt ngưỡng / nhánh lớn hơn tổng trong một tháng
  // (một dòng mỗi đồng hồ tổng mỗi tháng; note_id cố định theo tháng + đồng hồ). Số liệu lúc ghi giữ lại để tra; báo cáo tính lại số mới.
  BalanceNotes: { book: 'B', dot: 1, key: 'note_id', c: true, i18n: true,
    cols: 'note_id ym meter_id utility_type status consumption children_sum loss pct tol resolution_vi resolution_zh resolved_by resolved_at' },
  // Chốt tháng (d1.22, schema 1.4.0): một dòng mỗi lần chốt một tháng cho một khu vực ('*' = cả nhà máy). Mở khóa: status UNLOCKED
  // (giữ dòng làm lịch sử, bản in lại ghi "chốt … · mở khóa …"); chốt lại = dòng mới
  MonthLocks: { book: 'B', dot: 1, key: 'lock_id', c: true,
    cols: 'lock_id ym area_id status locked_by locked_at dossier_code summary_json unlocked_by unlocked_at unlock_reason' },
  AuditLogs: { book: 'B', dot: 1, key: 'audit_id',
    cols: 'audit_id occurred_at user_id device_id action entity_type entity_id before_json after_json operation_id ' +
      'import_batch_id dataset_epoch reason auth_basis' },
  Operations: { book: 'B', dot: 1, key: 'operation_id',
    cols: 'operation_id user_id device_id entity_type entity_id expected_version received_at state result_code sync_revision ' +
      'committed_at dataset_epoch action payload_hash intent_json progress_json result_json' },

  // ---- Bảo mật ----
  Users: { book: 'S', dot: 1, key: 'user_id',
    cols: 'user_id employee_code display_name email role_level active pin_hash salt pin_hash_version failed_attempts ' +
      'locked_until created_at updated_at auth_version is_system_owner must_change_pin temp_pin_expires_at pin_changed_at ' +
      'failed_window_started_at last_login_at record_version created_by updated_by area_ids' },
  Sessions: { book: 'S', dot: 1, key: 'session_id',
    cols: 'session_id token_hash user_id device_id issued_at expires_at revoked_at auth_version dataset_epoch app_id ' +
      'origin_key session_kind last_seen_at revoke_reason device_label' },
  AuthAttempts: { book: 'S', dot: 1, key: 'attempt_id',
    cols: 'attempt_id occurred_at employee_code_hash device_id outcome attempt_kind user_id' }
};

var TYPE_OVERRIDES_ = {
  drive_file_id: 'STRING', managed_folder_id: 'STRING', thumb_drive_file_id: 'STRING',
  employee_code_hash: 'STRING', token_hash: 'STRING', payload_hash: 'STRING', pin_hash: 'STRING', salt: 'STRING',
  qr_key: 'STRING', origin_key: 'STRING', area_ids: 'STRING', item_key: 'STRING', period_key: 'STRING',
  record_version: 'INT', sync_revision: 'INT', role_level: 'INT', auth_version: 'INT', failed_attempts: 'INT',
  size_bytes: 'INT', revision: 'INT', template_revision: 'INT', step_no: 'INT', sort_order: 'INT', expected_version: 'INT',
  shift: 'STRING', shifts: 'STRING',
  filled_count: 'INT', total_count: 'INT', fail_count: 'INT', warn_count: 'INT',
  std_min: 'NUMBER', std_max: 'NUMBER', std_nominal: 'NUMBER', std_tol_pct: 'NUMBER', warn_lo: 'NUMBER', warn_hi: 'NUMBER',
  active: 'BOOL', owned_by_app: 'BOOL', must_change_pin: 'BOOL', is_system_owner: 'BOOL', builtin: 'BOOL', required: 'BOOL',
  photo_on_fail: 'BOOL', off_days: 'BOOL', estimated: 'BOOL', i18n_meta: 'JSON', schema_version: 'STRING', email: 'STRING', note: 'STRING',
  start_date: 'DATE', work_date: 'DATE',
  // Điện nước
  multiplier: 'NUMBER', opening_value: 'NUMBER', closing_value: 'NUMBER', cumulative_value: 'NUMBER', multiplier_at_reading: 'NUMBER',
  seq_no: 'INT', serial: 'STRING', old_serial: 'STRING', new_serial: 'STRING', old_multiplier: 'NUMBER', new_multiplier: 'NUMBER',
  loss_tol_pct: 'NUMBER', consumption: 'NUMBER', children_sum: 'NUMBER', loss: 'NUMBER', pct: 'NUMBER', tol: 'NUMBER', ym: 'STRING'
};

/** Kiểu cột suy theo tên. */
function colType_(name) {
  if (TYPE_OVERRIDES_[name]) return TYPE_OVERRIDES_[name];
  if (/^can_/.test(name)) return 'BOOL';
  if (/_json$/.test(name)) return 'JSON';
  if (/_id$/.test(name)) return 'ID';
  if (/_code$/.test(name)) return 'CODE';
  if (/_at$/.test(name) || /_until$/.test(name)) return 'DATETIME';
  if (/_date$/.test(name)) return 'DATE';
  return 'STRING';
}

var TEXT_FORMAT_TYPES_ = { ID: 1, CODE: 1, DATE: 1, DATETIME: 1, JSON: 1, STRING: 1, ENUM: 1 };

var schemaCache_ = {};

/** Danh sách cột và kiểu của một sheet: {cols:[name], types:{name:type}} */
function sheetSchema_(name) {
  if (schemaCache_[name]) return schemaCache_[name];
  var def = SHEETS[name];
  if (!def) throw new Error('Unknown sheet ' + name);
  var cols = [], types = {};
  def.cols.split(/\s+/).filter(String).forEach(function (spec) {
    var p = spec.split(':');
    cols.push(p[0]);
    types[p[0]] = p[1] || colType_(p[0]);
  });
  if (def.c) C_COLS.forEach(function (c) { if (cols.indexOf(c) < 0) { cols.push(c); types[c] = colType_(c); } });
  if (def.i18n && cols.indexOf('i18n_meta') < 0) { cols.push('i18n_meta'); types.i18n_meta = 'JSON'; }
  schemaCache_[name] = { cols: cols, types: types, key: def.key, book: def.book, dot: def.dot };
  return schemaCache_[name];
}

/** Sheet thuộc đợt ≤ dot */
function sheetsForDot_(dot) {
  return Object.keys(SHEETS).filter(function (n) { return SHEETS[n].dot <= dot; });
}

/** Giá trị JS → ô Sheet */
function toCell_(type, v) {
  if (v === null || v === undefined) return '';
  switch (type) {
    case 'BOOL': return v === true || v === 'TRUE' || v === 'true';
    case 'INT':
    case 'NUMBER':
      if (v === '') return '';
      var n = Number(v);
      return isNaN(n) ? '' : n;
    case 'JSON': {
      var s = typeof v === 'string' ? v : JSON.stringify(v);
      if (s.length > 50000) throw new Error('JSON cell too large');
      return s;
    }
    default: return String(v);
  }
}

/** Ô Sheet → giá trị JS */
function fromCell_(type, v) {
  switch (type) {
    case 'BOOL': return v === true || v === 'TRUE' || v === 'true';
    case 'INT':
    case 'NUMBER':
      if (v === '' || v === null || v === undefined) return null;
      var n = Number(v);
      return isNaN(n) ? null : n;
    case 'DATE':
      if (v instanceof Date) return dateVN_(v);
      return v === null || v === undefined ? '' : String(v);
    case 'DATETIME':
      if (v instanceof Date) return isoVN_(v);
      return v === null || v === undefined ? '' : String(v);
    case 'JSON':
      if (v === '' || v === null || v === undefined) return null;
      try { return JSON.parse(String(v)); } catch (e) { return null; }
    default:
      return v === null || v === undefined ? '' : String(v);
  }
}

// ===== 03_db.js =====
/* 03_db: đọc/ghi Sheet theo tên cột; SystemState; Settings */

var DB_ = { books: {}, sheets: {}, headers: {}, settings: null };

/** Xóa bộ nhớ đệm trong một lần chạy (dùng trong test và sau setup) */
function dbReset_() {
  DB_ = { books: {}, sheets: {}, headers: {}, settings: null };
  if (PROPS_MEMO_ON_) propsReset_(true);
}

function book_(b) {
  if (!DB_.books[b]) {
    var id = prop_(b === 'S' ? 'SECURITY_SPREADSHEET_ID' : 'BUSINESS_SPREADSHEET_ID');
    if (!id) throw apiError_('SYSTEM_NOT_READY');
    DB_.books[b] = SpreadsheetApp.openById(id);
  }
  return DB_.books[b];
}

function sh_(name) {
  if (!DB_.sheets[name]) {
    var s = sheetSchema_(name);
    var sheet = book_(s.book).getSheetByName(name);
    if (!sheet) throw apiError_('SYSTEM_NOT_READY', { missing_sheet: name });
    DB_.sheets[name] = sheet;
  }
  return DB_.sheets[name];
}

/** Hàng tiêu đề thực tế của sheet (có thể nhiều cột hơn schema sau migrate) */
function hdr_(name) {
  if (!DB_.headers[name]) {
    var sheet = sh_(name);
    var n = sheet.getLastColumn();
    setHeader_(name, n > 0 ? sheet.getRange(1, 1, 1, n).getValues()[0] : []);
  }
  return DB_.headers[name];
}

/** Ghi nhớ tiêu đề trong lượt chạy; bỏ các cột trống ở cuối (không tên thì không đọc/ghi) */
function setHeader_(name, row) {
  var cols = row.map(function (v) { return v === null || v === undefined ? '' : String(v); });
  while (cols.length && cols[cols.length - 1] === '') cols.pop();
  var idx = {};
  cols.forEach(function (c, i) { if (c) idx[c] = i; });
  DB_.headers[name] = { cols: cols, idx: idx };
  return DB_.headers[name];
}

function rowToObj_(name, h, r, rowNum) {
  var types = sheetSchema_(name).types;
  var o = { __row: rowNum };
  for (var j = 0; j < h.cols.length; j++) {
    var c = h.cols[j];
    if (!c) continue;
    o[c] = fromCell_(types[c] || 'STRING', r[j]);
  }
  return o;
}

function objToRow_(name, h, o) {
  var types = sheetSchema_(name).types;
  return h.cols.map(function (c) { return toCell_(types[c] || 'STRING', o[c]); });
}

/**
 * Đọc toàn bộ dòng dữ liệu. Bảng trống: 1 lần gọi Sheets (getLastRow); có dữ liệu: đọc tiêu đề cùng dữ liệu trong một
 * getValues (getLastRow + getLastColumn + getValues = 3 lần; trước là 4 vì đọc tiêu đề riêng).
 */
function readRows_(name) {
  var sheet = sh_(name);
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var n = DB_.headers[name] ? DB_.headers[name].cols.length : sheet.getLastColumn();
  if (!n) return [];
  var vals = sheet.getRange(1, 1, last, n).getValues();
  var h = setHeader_(name, vals[0]);
  var out = [];
  for (var i = 1; i < vals.length; i++) {
    if (vals[i][0] === '' || vals[i][0] === null) continue;
    out.push(rowToObj_(name, h, vals[i], i + 1));
  }
  return out;
}

/* ---------------- Đệm bảng theo phiên bản bảng (đăng nhập/đồng bộ đọc hàng chục bảng) ---------------- */

var TBL_CHUNK_ = 30000;      // ký tự mỗi ô đệm (≤ 100 KB kể cả chữ Việt/Trung 3 byte)
var TBL_CACHE_V_ = 1;        // tăng khi đổi cách chuyển ô → bản ghi (rowToObj_/fromCell_); dán Code.gs mới không làm mất đệm
var TBL_MAX_CHUNKS_ = 40;    // bảng lớn hơn ~1,2 triệu ký tự thì không đệm

function tblKey_(name, st) {
  var props = sysProps_();
  return 'tb' + TBL_CACHE_V_ + ':' + name + ':' + Number(stateGet_(st, 'table_rev.' + name, 0)) + ':' + (props.dataset_epoch || '') + ':' +
    (st.map.schema_version || '') + ':' + (st.map.last_restore_at || '') + ':' + (st.map.last_reset_at || '');
}

/**
 * Bộ đọc bảng có đệm CacheService theo table_rev: bảng không đổi phiên bản từ lần đọc trước thì không gọi Sheets.
 * Mọi ghi qua executeWrite_ tăng table_rev của bảng đã ghi — cùng điều kiện mà sync.changes dựa vào để biết bảng đổi.
 * st = readState_(). Trả {rows(name)}: bản sao mới mỗi lần (người gọi được sửa thoải mái).
 */
function tableCache_(names, st) {
  var c = cache_();
  var keys = {};
  names.forEach(function (n) { keys[n] = tblKey_(n, st); });
  var metas = {}, chunks = {};
  try {
    metas = c.getAll(names.map(function (n) { return keys[n]; })) || {};
    var need = [];
    names.forEach(function (n) { var m = Number(metas[keys[n]] || 0); for (var i = 0; i < m; i++) need.push(keys[n] + ':' + i); });
    if (need.length) chunks = c.getAll(need) || {};
  } catch (e) { metas = {}; chunks = {}; }
  return {
    rows: function (n) {
      var k = keys[n] || tblKey_(n, st);
      var m = Number(metas[k] || 0);
      if (m) {
        var parts = [];
        for (var i = 0; i < m; i++) { var v = chunks[k + ':' + i]; if (v === null || v === undefined) { parts = null; break; } parts.push(v); }
        if (parts) { try { return JSON.parse(parts.join('')); } catch (e) { /* đọc lại từ Sheets */ } }
      }
      var rows = readRows_(n);
      try {
        var js = JSON.stringify(rows);
        if (js.length <= TBL_CHUNK_ * TBL_MAX_CHUNKS_) {
          var put = {}, cnt = 0;
          for (var j = 0; j < js.length; j += TBL_CHUNK_) put[k + ':' + (cnt++)] = js.slice(j, j + TBL_CHUNK_);
          put[k] = String(cnt);
          c.putAll(put, 21600);
          metas[k] = String(cnt);
          Object.keys(put).forEach(function (pk) { if (pk !== k) chunks[pk] = put[pk]; });
        }
      } catch (e2) { /* đầy đệm: bỏ qua */ }
      return rows;
    }
  };
}

/** Đọc các dòng từ dòng `fromRow` tới cuối (đọc phần đuôi, vd AuthAttempts) */
function readTail_(name, maxRows) {
  var sheet = sh_(name);
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var start = Math.max(2, last - maxRows + 1);
  var h = hdr_(name);
  var vals = sheet.getRange(start, 1, last - start + 1, h.cols.length).getValues();
  return vals.map(function (r, i) { return rowToObj_(name, h, r, start + i); });
}

function readRowAt_(name, rowNum) {
  var h = hdr_(name);
  var r = sh_(name).getRange(rowNum, 1, 1, h.cols.length).getValues()[0];
  return rowToObj_(name, h, r, rowNum);
}

/** Tìm các số dòng có ô `col` khớp nguyên ô `value` */
function findRowNums_(name, col, value) {
  if (value === null || value === undefined || value === '') return [];
  var sheet = sh_(name);
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var h = hdr_(name);
  var ci = h.idx[col];
  if (ci === undefined) throw new Error('Unknown column ' + name + '.' + col);
  var found = sheet.getRange(2, ci + 1, last - 1, 1)
    .createTextFinder(String(value)).matchEntireCell(true).matchCase(true).findAll();
  return found.map(function (r) { return r.getRow(); });
}

function findOne_(name, col, value) {
  var rows = findRowNums_(name, col, value);
  if (!rows.length) return null;
  return readRowAt_(name, rows[0]);
}

/** Mọi dòng có ô `col` = `value`, đọc theo khối dòng liền nhau (không đọc từng dòng một) */
function findAll_(name, col, value) {
  return readRowsByNums_(name, findRowNums_(name, col, value));
}

/**
 * Các dòng thỏa đồng thời hai cột (giao hai lần tìm TextFinder) rồi chỉ đọc các dòng đó.
 * Dùng khi một cột có rất nhiều dòng trùng (vd lượt kiểm của một gán mẫu tăng mỗi ca) mà cặp cột chỉ có vài dòng.
 */
function findAllWhere2_(name, col1, v1, col2, v2) {
  var a = findRowNums_(name, col1, v1);
  if (!a.length) return [];
  var b = {};
  findRowNums_(name, col2, v2).forEach(function (n) { b[n] = true; });
  return readRowsByNums_(name, a.filter(function (n) { return b[n]; }));
}

/** Đọc các dòng có cột thỏa `pred` (đọc vài cột trước, rồi chỉ đọc trọn các dòng cần) */
function readRowsWhere_(name, cols, pred) {
  var nums = readCols_(name, cols).filter(pred).map(function (r) { return r.__row; });
  return readRowsByNums_(name, nums);
}

function ensureRows_(sheet, needLastRow, name) {
  var max = sheet.getMaxRows();
  if (needLastRow > max) {
    var add = needLastRow - max + 500;
    sheet.insertRowsAfter(max, add);
    applyColumnFormats_(sheet, name, max + 1, add);
  }
}

/** Thêm dòng ở cuối; trả số dòng đầu tiên */
function insertRows_(name, objs) {
  if (!objs.length) return 0;
  var sheet = sh_(name);
  var h = hdr_(name);
  var start = sheet.getLastRow() + 1;
  ensureRows_(sheet, start + objs.length - 1, name);
  var values = objs.map(function (o) { return objToRow_(name, h, o); });
  sheet.getRange(start, 1, values.length, h.cols.length).setValues(values);
  objs.forEach(function (o, i) { o.__row = start + i; });
  return start;
}

/** Ghi đè cả dòng */
function writeRow_(name, rowNum, obj) {
  var h = hdr_(name);
  sh_(name).getRange(rowNum, 1, 1, h.cols.length).setValues([objToRow_(name, h, obj)]);
}

/** Ghi một vài ô của một dòng */
function writeCells_(name, rowNum, partial) {
  var h = hdr_(name);
  var types = sheetSchema_(name).types;
  var sheet = sh_(name);
  Object.keys(partial).forEach(function (c) {
    if (c === '__row') return;
    var ci = h.idx[c];
    if (ci === undefined) throw new Error('Unknown column ' + name + '.' + c);
    sheet.getRange(rowNum, ci + 1).setValue(toCell_(types[c] || 'STRING', partial[c]));
  });
}

/** Định dạng ô Văn bản cho cột ID/CODE/DATE/DATETIME/JSON/STRING/ENUM (3.1) ở các dòng mới thêm */
function applyColumnFormats_(sheet, name, fromRow, numRows) {
  var types = sheetSchema_(name).types;
  var n = sheet.getLastColumn();
  var header = n > 0 ? sheet.getRange(1, 1, 1, n).getValues()[0] : [];
  header.forEach(function (c, i) {
    var t = types[String(c)] || 'STRING';
    if (TEXT_FORMAT_TYPES_[t]) sheet.getRange(fromRow, i + 1, numRows, 1).setNumberFormat('@');
  });
}

/* ---------------- SystemState ---------------- */

function parseStateValue_(type, v) {
  var s = v === null || v === undefined ? '' : String(v);
  if (type === 'INT' || type === 'NUMBER') return s === '' ? 0 : Number(s);
  if (type === 'BOOL') return s === 'true' || s === 'TRUE';
  if (type === 'JSON') { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  if (v instanceof Date) return isoVN_(v);
  return s;
}

function stateValueToCell_(type, v) {
  if (type === 'JSON') return JSON.stringify(v);
  if (type === 'BOOL') return v ? 'true' : 'false';
  return v === null || v === undefined ? '' : String(v);
}

/** Đọc SystemState (đọc thẳng Sheet; dùng dưới khóa ghi) */
function readState_() {
  var rows = readRows_('SystemState');
  var st = { map: {}, rows: {} };
  rows.forEach(function (r) {
    st.map[r.state_key] = parseStateValue_(r.value_type, r.value);
    st.rows[r.state_key] = { row: r.__row, type: r.value_type };
  });
  return st;
}

function stateGet_(st, key, def) {
  return Object.prototype.hasOwnProperty.call(st.map, key) ? st.map[key] : def;
}

/** Ghi nhiều khóa SystemState; khóa mới thêm dòng. updates: {key: [type, value]} */
function stateWrite_(st, updates, by) {
  var nowIso = isoVN_(now_());
  var inserts = [];
  Object.keys(updates).forEach(function (k) {
    var type = updates[k][0], val = updates[k][1];
    if (st.rows[k]) {
      writeCells_('SystemState', st.rows[k].row, { value: stateValueToCell_(type, val), updated_at: nowIso, updated_by: by || SYSTEM_USER });
    } else {
      inserts.push({ state_key: k, value: stateValueToCell_(type, val), value_type: type, updated_at: nowIso, updated_by: by || SYSTEM_USER });
    }
    st.map[k] = val;
  });
  if (inserts.length) {
    insertRows_('SystemState', inserts);
    inserts.forEach(function (o) { st.rows[o.state_key] = { row: o.__row, type: o.value_type }; });
  }
}

/** SystemState qua cache `sys:state` (TTL 60 giây, 3.7) */
function sysStateCached_() {
  var c = cache_().get('sys:state');
  if (c) return JSON.parse(c);
  var st = readState_().map;
  var small = {
    perm_version: st.perm_version || 1,
    login_paused_until: st.login_paused_until || '',
    mt_paused_until: st.mt_paused_until || '',
    last_reset_at: st.last_reset_at || '',
    last_restore_at: st.last_restore_at || '',
    restored_backup_at: st.restored_backup_at || '',
    schema_version: st.schema_version || '',
    // Ảnh nền (d1.23, 39_ui_bg): màn đăng nhập hỏi phiên bản ảnh mỗi lần mở
    'ui_bg.login': st['ui_bg.login'] || '',
    'ui_bg.home': st['ui_bg.home'] || '',
    'ui_bg.video': st['ui_bg.video'] || '',
    // Lưu trữ năm (d1.29, 43_archive): ngày trước mốc đã chuyển sang tệp lưu trữ
    archive_until: st.archive_until || ''
  };
  cache_().put('sys:state', JSON.stringify(small), 60);
  return small;
}

/** ScriptProperties không bí mật qua cache `sys:props` (TTL 30 giây) */
function sysProps_() {
  var c = cache_().get('sys:props');
  if (c) return JSON.parse(c);
  var props = {
    dataset_epoch: prop_('DATASET_EPOCH') || '',
    maintenance_mode: prop_('MAINTENANCE_MODE') === 'true',
    env: envName_()
  };
  cache_().put('sys:props', JSON.stringify(props), 30);
  return props;
}

/* ---------------- Settings ---------------- */

function parseSetting_(type, v) {
  if (type === 'INT' || type === 'NUMBER') return v === '' ? null : Number(v);
  if (type === 'BOOL') return String(v) === 'true' || String(v) === 'TRUE' || v === true;
  if (type === 'JSON') { try { return JSON.parse(String(v)); } catch (e) { return null; } }
  return String(v);
}

/** Settings: Sheet → cache 60 giây; thiếu khóa thì lấy mặc định */
function settings_() {
  if (DB_.settings) return DB_.settings;
  var c = cache_().get('cfg:settings');
  var map;
  if (c) {
    map = JSON.parse(c);
  } else {
    map = {};
    SETTINGS_DEFAULTS.forEach(function (d) { map[d[0]] = d[2]; });
    try {
      readRows_('Settings').forEach(function (r) { map[r.setting_key] = parseSetting_(r.value_type, r.value); });
    } catch (e) {
      // trước setup: dùng mặc định
    }
    cache_().put('cfg:settings', JSON.stringify(map), 60);
  }
  DB_.settings = map;
  return map;
}

function setting_(key) {
  var m = settings_();
  if (Object.prototype.hasOwnProperty.call(m, key)) return m[key];
  for (var i = 0; i < SETTINGS_DEFAULTS.length; i++) if (SETTINGS_DEFAULTS[i][0] === key) return SETTINGS_DEFAULTS[i][2];
  return null;
}

/**
 * Đọc nhiều dòng theo số dòng: gom các dòng liền nhau thành một lần đọc; quá nhiều khúc thì đọc một lần cả khoảng
 * từ dòng nhỏ nhất tới lớn nhất rồi lọc (lượt kiểm của một máy rải rác trong sheet).
 */
function readRowsByNums_(name, nums) {
  if (!nums.length) return [];
  var h = hdr_(name);
  var sorted = nums.slice().sort(function (a, b) { return a - b; });
  var blocks = [];
  sorted.forEach(function (n) {
    var b = blocks[blocks.length - 1];
    if (b && n === b.end + 1) b.end = n; else blocks.push({ start: n, end: n });
  });
  var sheet = sh_(name);
  var out = [];
  if (blocks.length > 20) {
    var lo = sorted[0], hi = sorted[sorted.length - 1];
    var want = {};
    sorted.forEach(function (n) { want[n] = true; });
    var vals = sheet.getRange(lo, 1, hi - lo + 1, h.cols.length).getValues();
    vals.forEach(function (r, i) { if (want[lo + i]) out.push(rowToObj_(name, h, r, lo + i)); });
    return out;
  }
  blocks.forEach(function (b) {
    var vals = sheet.getRange(b.start, 1, b.end - b.start + 1, h.cols.length).getValues();
    vals.forEach(function (r, i) { out.push(rowToObj_(name, h, r, b.start + i)); });
  });
  return out;
}

/**
 * Xóa hẳn các dòng có ô `col` thuộc `values` (đọc một-hai cột, xóa từng khối dòng liền nhau từ dưới lên).
 * Dùng dưới khóa ghi. Trả số dòng đã xóa.
 */
function deleteWhere_(name, col, values) {
  if (!values || !values.length) return 0;
  var sheet = sh_(name);
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var h = hdr_(name);
  var ci = h.idx[col], ki = h.idx[sheetSchema_(name).key];
  if (ci === undefined) throw new Error('Unknown column ' + name + '.' + col);
  var want = {};
  values.forEach(function (v) { want[String(v)] = true; });
  var vals = sheet.getRange(2, ci + 1, last - 1, 1).getValues();
  var keys = ci === ki ? vals : sheet.getRange(2, ki + 1, last - 1, 1).getValues();
  var blocks = [];
  for (var i = 0; i < vals.length; i++) {
    var k = keys[i][0];
    if (k === '' || k === null || !want[String(vals[i][0])]) continue;
    var b = blocks[blocks.length - 1], rn = i + 2;
    if (b && rn === b.end + 1) b.end = rn; else blocks.push({ start: rn, end: rn });
  }
  if (!blocks.length) return 0;
  // Sheets không cho xóa hết mọi dòng dưới tiêu đề: luôn để lại dòng trống ở cuối
  if (sheet.getMaxRows() <= last) ensureRows_(sheet, last + 1, name);
  var n = 0;
  for (var j = blocks.length - 1; j >= 0; j--) {
    sheet.deleteRows(blocks[j].start, blocks[j].end - blocks[j].start + 1);
    n += blocks[j].end - blocks[j].start + 1;
  }
  return n;
}

/** Đọc vài cột của mọi dòng có khóa (nhẹ hơn readRows_ với bảng có cột JSON lớn như Runs). Trả [{__row, cột…}] */
function readCols_(name, cols) {
  var sheet = sh_(name);
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var h = hdr_(name);
  var types = sheetSchema_(name).types;
  var key = sheetSchema_(name).key;
  var list = [key].concat(cols.filter(function (c) { return c !== key; }));
  var data = {};
  list.forEach(function (c) {
    var ci = h.idx[c];
    data[c] = ci === undefined ? null : sheet.getRange(2, ci + 1, last - 1, 1).getValues();
  });
  var out = [];
  for (var i = 0; i < last - 1; i++) {
    var kv = data[key][i][0];
    if (kv === '' || kv === null) continue;
    var o = { __row: i + 2 };
    list.forEach(function (c) { o[c] = data[c] ? fromCell_(types[c] || 'STRING', data[c][i][0]) : null; });
    out.push(o);
  }
  return out;
}

// ===== 04_i18n.js =====
/* 04_i18n: lời báo song ngữ cho mã kết quả */

var MSG = {
  OK: ['Thành công', '成功'],
  AUTH_REQUIRED: ['Cần đăng nhập lại', '需要重新登录'],
  AUTH_REQUIRED_REVOKED: ['Phiên đã bị thu hồi hoặc quyền đã thay đổi', '会话已撤销或权限已变更'],
  SESSION_EXPIRED: ['Phiên đăng nhập đã hết hạn', '登录会话已过期'],
  AUTH_FAILED: ['Mã nhân viên hoặc PIN không đúng', '工号或PIN错误'],
  PIN_LOCKED: ['Tạm khóa do nhập sai PIN nhiều lần, thử lại sau {n} phút', '因多次输错PIN已暂时锁定，请 {n} 分钟后重试'],
  LOGIN_PAUSED: ['Đăng nhập đang tạm dừng, thử lại sau {n} phút', '登录已暂停，请 {n} 分钟后重试'],
  ACCOUNT_DISABLED: ['Tài khoản đã bị khóa, liên hệ quản trị', '账户已被停用，请联系管理员'],
  MUST_CHANGE_PIN: ['Bạn đang dùng PIN tạm, hãy đặt PIN mới', '您正在使用临时PIN，请设置新PIN'],
  TEMP_PIN_EXPIRED: ['PIN tạm đã hết hạn, liên hệ quản trị để cấp lại', '临时PIN已过期，请联系管理员重新发放'],
  REAUTH_REQUIRED: ['Nhập lại PIN để tiếp tục', '请重新输入PIN以继续'],
  DATASET_RESET: ['Dữ liệu đã được đặt lại, cần tải lại', '数据已重置，需重新加载'],
  SYSTEM_MAINTENANCE: ['Hệ thống đang bảo trì', '系统维护中'],
  FORBIDDEN: ['Không có quyền', '无权限'],
  VALIDATION_ERROR: ['Dữ liệu chưa hợp lệ', '数据无效'],
  VERSION_CONFLICT: ['Xung đột, cần xử lý', '冲突，需处理'],
  DUPLICATE_OPERATION: ['Thao tác đã được ghi trước đó', '该操作此前已保存'],
  OPERATION_ID_REUSED: ['Mã thao tác bị dùng lại với nội dung khác', '操作编号被用于不同内容'],
  NOT_FOUND: ['Không tìm thấy', '未找到'],
  FEATURE_NOT_ENABLED: ['Chức năng chưa bật', '功能尚未启用'],
  CLIENT_UPDATE_REQUIRED: ['Cần cập nhật app, nháp vẫn được giữ', '需要更新应用，草稿仍会保留'],
  SERVER_BUSY: ['Máy chủ đang bận, thử lại sau ít giây', '服务器繁忙，请稍后重试'],
  QUOTA_EXCEEDED: ['Đã hết hạn mức của Google hôm nay', '今日谷歌配额已用尽'],
  INTERNAL_ERROR: ['Lỗi máy chủ', '服务器错误'],
  SYSTEM_NOT_READY: ['Máy chủ chưa được cài đặt', '服务器尚未初始化'],
  RECOVERY_REQUIRED: ['Thao tác ghi chưa hoàn tất, cần phục hồi', '写入未完成，需要恢复'],
  ME_LINK_FAILED: ['Không lấy được danh sách thiết bị từ M&E', '无法从 M&E 获取设备列表']
};

/** Lời báo cho mã con trong errors[] */
var SUB_MSG = {
  ID_INVALID: ['Mã định danh không hợp lệ', '标识无效'],
  ID_EXISTS: ['Mã định danh đã tồn tại', '标识已存在'],
  CODE_DUPLICATE: ['Mã đã được dùng', '编号已被使用'],
  CODE_INVALID: ['Mã chỉ gồm chữ hoa, số và . _ / -', '编号只能包含大写字母、数字及 . _ / -'],
  PIN_WEAK: ['PIN quá dễ đoán, hãy chọn PIN khác', 'PIN过于简单，请换一个'],
  PIN_FORMAT: ['PIN phải gồm đúng 6 chữ số', 'PIN必须为6位数字'],
  PIN_SAME: ['PIN mới phải khác PIN hiện tại', '新PIN不能与当前PIN相同'],
  REQUIRED: ['Bắt buộc nhập', '必填'],
  REQUIRED_ONE_LANGUAGE: ['Nhập ít nhất một thứ tiếng', '请至少填写一种语言'],
  INVALID_VALUE: ['Giá trị không hợp lệ', '值无效'],
  INVALID_DATE: ['Ngày không hợp lệ', '日期无效'],
  NOT_FOUND: ['Không tìm thấy hồ sơ liên quan', '未找到相关记录'],
  NEEDS_NETWORK: ['Cần kết nối mạng', '需要网络连接'],
  FILE_TOO_LARGE: ['Tệp quá lớn', '文件过大'],
  FILE_TYPE: ['Loại tệp không được hỗ trợ', '不支持的文件类型'],
  URL_INVALID: ['Liên kết không đúng dạng …/exec của Apps Script', '链接不是 Apps Script 的 …/exec 格式'],
  SELF_ACTION: ['Không thao tác lên chính mình', '不能对自己执行此操作'],
  LAST_ADMIN: ['Phải còn ít nhất một tài khoản Quản trị đang hoạt động', '必须保留至少一个启用的管理员账号'],
  STATUS_INVALID: ['Trạng thái hiện tại không cho thao tác này', '当前状态不允许此操作'],
  // Checksheet
  STD_INVALID: ['Tiêu chuẩn chưa hợp lệ (giá trị từ phải nhỏ hơn giá trị đến)', '标准无效（最小值须小于最大值）'],
  CHOICES_REQUIRED: ['Kiểu chọn cần ít nhất hai lựa chọn, có lựa chọn Đạt', '选择型至少两个选项，且须有合格项'],
  ITEMS_REQUIRED: ['Mẫu cần ít nhất một hạng mục', '模板至少需要一个项目'],
  SHIFTS_REQUIRED: ['Kiểm theo ca: chọn ít nhất một ca', '按班点检：至少选择一个班次'],
  ISO_ALL_EXIST: ['Các mẫu đã chọn đều đã được tạo', '所选模板均已创建'],
  RESULT_NOT_YOURS: ['Mục này người khác đã ghi — chỉ điền được mục còn trống hoặc mục của mình; nhờ Trưởng bộ phận sửa', '此项已由他人填写——只能填写空项或本人填写的项；请主管修改'],
  PLAN_TOO_MANY: ['Lịch bảo dưỡng quá nhiều ngày cho một hạng mục (tối đa 400)', '单个项目的保养计划日期过多（最多400）'],
  ISO_NOTHING_TO_UPDATE: ['Các mẫu đã chọn không còn tiêu chuẩn đề xuất nào để điền', '所选模板没有可填写的建议标准'],
  NO_DATA: ['Không có đồng hồ nào có số liệu trong tháng và bộ lọc này', '该月份及筛选条件下没有任何有数据的计量表'],
  MIGRATE_REQUIRED: ['Máy chủ chưa chạy migrateSchema (thiếu sheet/cột mới)', '服务器尚未运行migrateSchema（缺少新的工作表/列）'],
  FORM_CODE_LONG: ['Mã biểu mẫu tối đa 40 ký tự', '表单编号最多40个字符'],
  PURGE_OWNER_ONLY: ['Mẫu đã có lượt kiểm: chỉ chủ hệ thống xóa hẳn được', '模板已有点检记录：只有系统所有者可以彻底删除'],
  CONFIRM_TEXT: ['Gõ chữ XÓA để xác nhận', '请输入 XÓA 以确认'],
  PURGE_COUNTS_CHANGED: ['Số lượt kiểm đã thay đổi từ lúc xem, hãy xem lại trước khi xóa', '点检记录数量自查看后已变化，请重新查看后再删除'],
  OFF_REQUIRED: ['Chỉ bỏ được hạng mục không bắt buộc (mục "nếu có")', '只能取消非必填项目（“如有”项目）'],
  SHIFTS_INVALID: ['Giờ các ca không hợp lệ', '班次时间无效'],
  FAIL_NOTE_REQUIRED: ['Mục Không đạt phải có ghi chú', '不合格项目须填写备注'],
  PERIOD_INVALID: ['Ngày/ca của lượt kiểm không hợp lệ', '点检日期/班次无效'],
  PERIOD_TOO_OLD: ['Lượt kiểm quá cũ để ghi', '点检记录过旧，无法保存'],
  PERIOD_NOT_STARTED: ['Kỳ này chưa bắt đầu — chưa kiểm được', '该周期尚未开始，暂不能点检'],
  MISSED_EXISTS: ['Kỳ này đã có người ghi lý do bỏ sót', '该周期已有人填写漏检原因'],
  FREQ_HAS_RUNS: ['Biểu đã có lượt kiểm theo tần suất cũ — đổi tần suất thì số liệu cũ mất khỏi báo cáo. Cần tần suất khác thì tạo biểu mới rồi ngừng gán biểu này',
    '该表已有按原频率的点检记录——更改频率会使旧数据从报表中消失。如需其他频率，请新建点检表并停用本表的分配'],
  ME_MASS_DEACTIVATE: ['Danh sách M&E trả về thiếu quá nửa số máy đang dùng — chưa ngừng máy nào', 'M&E 返回的清单缺少半数以上在用设备——未停用任何设备'],
  RUN_EXISTS: ['Máy này đã có người kiểm trong ca/kỳ này', '该设备本班次/周期已有人点检'],
  RUN_LOCKED: ['Ngày này trưởng bộ phận đã xác nhận, không sửa được', '该日已由部门主管确认，不能修改'],
  NOT_ASSIGNED: ['Máy chưa được gán mẫu này hoặc đã ngừng', '设备未分配该模板或已停用'],
  MACHINE_INACTIVE: ['Máy đã ngừng dùng', '设备已停用'],
  AREA_FORBIDDEN: ['Ngoài khu vực bạn phụ trách', '不属于您负责的区域'],
  RESULTS_TOO_LARGE: ['Phiếu quá dài: rút gọn bớt các ghi chú rồi lưu lại', '点检表内容过长：请缩短备注后重新保存'],
  TEMPLATE_INACTIVE: ['Mẫu đã ngừng dùng', '模板已停用'],
  REVISION_UNKNOWN: ['Không có phiên bản mẫu này', '不存在该模板版本'],
  ASSIGNMENT_EXISTS: ['Máy đã được gán mẫu này', '设备已分配该模板'],
  FUTURE_DATE: ['Không xác nhận ngày chưa tới', '不能确认未来日期'],
  ALREADY_CONFIRMED: ['Ngày này đã được xác nhận', '该日已确认'],
  NOT_CONFIRMED: ['Ngày này chưa được xác nhận (hoặc đã bỏ xác nhận)', '该日未确认（或已取消确认）'],
  // In hồ sơ tháng (d1.20)
  DOSSIER_EMPTY: ['Tháng và bộ lọc này không có thiết bị nào có biểu kiểm tra', '该月份及筛选条件下没有任何有点检表的设备'],
  FORM_CODES_NONE: ['Mọi mẫu đang dùng đều đã có mã biểu', '所有使用中的模板都已有表单编号'],
  BF_EMPTY: ['Mẫu này chưa có hạng mục nào để in biểu mẫu', '该模板还没有任何项目，无法打印表单'],
  DOSSIER_TOO_BIG: ['Tập quá lớn (hơn 300 mục): lọc theo khu vực hoặc biểu rồi in từng phần', '记录过多（超过300项）：请按区域或表单筛选后分批打印'],
  JOB_GONE: ['Việc in đã hết hạn hoặc đã bị hủy — in lại từ đầu', '打印任务已过期或已取消，请重新打印'],
  JOB_BUSY: ['Máy chủ đang dựng phần trước, đợi vài giây', '服务器正在生成上一部分，请稍候'],
  JOB_NOT_DONE: ['Chưa dựng xong các mục của tập', '记录各项尚未生成完毕'],
  ME_LINK_FAILED: ['Không kết nối được M&E (kiểm tra link /exec và mã kết nối)', '无法连接 M&E（请检查 /exec 链接和连接密钥）'],
  KEY_FORMAT: ['Mã kết nối phải dài ít nhất 24 ký tự', '连接密钥至少24个字符'],
  // Điện nước (d1.7)
  METER_INACTIVE: ['Đồng hồ đã ngừng dùng', '仪表已停用'],
  METER_LOOP: ['Đồng hồ tổng không được là nhánh của chính nó', '总表不能是其自身的分表'],
  METER_PARENT_TYPE: ['Đồng hồ tổng phải cùng loại (điện/nước)', '总表必须为同一类型（电/水）'],
  METER_TYPE_FIXED: ['Không đổi loại điện/nước của đồng hồ đã thêm', '已添加的仪表不能更改电/水类型'],
  MULTIPLIER_NEEDS_EVENT: ['Đồng hồ đã có chỉ số: đổi hệ số bằng sự kiện đổi hệ số', '仪表已有读数：请通过倍率变更事件修改倍率'],
  READING_BEFORE_START: ['Lúc đọc trước khi đồng hồ bắt đầu dùng', '抄表时间早于仪表启用时间'],
  READING_DUPLICATE: ['Đồng hồ đã có chỉ số đúng lúc đọc này', '该仪表在此抄表时间已有读数'],
  READING_DECREASED: ['Chỉ số nhỏ hơn lần đọc trước — sửa số hoặc ghi sự kiện thay/đặt lại đồng hồ', '读数小于上次读数，请修改读数或登记换表/归零事件'],
  READING_FUTURE: ['Lúc đọc chưa tới', '抄表时间尚未到'],
  EDIT_WINDOW_PASSED: ['Đã quá thời gian tự sửa chỉ số, nhờ trưởng bộ phận sửa', '已超过本人修改读数时限，请由部门主管修改'],
  SEGMENT_BOUND_FIXED: ['Số mở/chốt của giai đoạn chỉ sửa được giá trị, không hủy, không đổi lúc đọc', '分段起止读数只能修改数值，不能作废或更改时间'],
  // Phiên 3 (d1.9): sự kiện đồng hồ, sửa nhiều chỉ số, nhập Excel
  READING_EST_BASELINE: ['Số ước lượng không làm mốc gốc / số mở, số chốt được — mốc gốc phải là số đọc thật trên đồng hồ', '估算读数不能作为基准读数或阶段起止读数——基准读数必须是表上实际读数'],
  READING_ABOVE_BASELINE: ['Lúc đọc sớm hơn mốc gốc nhưng chỉ số lớn hơn mốc gốc — kiểm tra lại số hoặc ngày giờ đọc', '读表时间早于基准读数，但读数大于基准读数——请核对读数或读表时间'],
  READING_VOID: ['Chỉ số đã hủy — bỏ chọn, hoặc bấm Dùng lại trước', '读数已作废——请取消选择，或先点击“恢复使用”'],
  READING_SAME_DAY: ['Sau khi dời, trùng ngày với một chỉ số khác của đồng hồ — chọn cả chỉ số đó hoặc dời ít ngày hơn', '调整后与该表另一读数同一天——请一并选择该读数或减少调整天数'],
  READING_ORDER: ['Sau khi dời, thứ tự số đọc bị đảo (số sau nhỏ hơn số trước)', '调整后读数顺序颠倒（后一读数小于前一读数）'],
  EVENT_PENDING: ['Đồng hồ đang có sự kiện chờ duyệt', '该仪表有待审批事件'],
  EVENT_CLOSING_TOO_LOW: ['Số chốt nhỏ hơn chỉ số hợp lệ đã ghi trước lúc sự kiện', '结束读数小于事件前已记录的有效读数'],
  EVENT_TIME_INVALID: ['Lúc sự kiện phải sau lúc bắt đầu giai đoạn hiện tại của đồng hồ', '事件时间必须晚于仪表当前阶段的开始时间'],
  EVENT_SELF: ['Bạn lập sự kiện này nên không tự duyệt — nhờ Trưởng bộ phận hoặc Quản trị khác duyệt', '您创建了此事件，不能自行审批——请其他部门主管或管理员审批'],
  MULTIPLIER_SAME: ['Hệ số mới trùng hệ số đang dùng', '新倍率与当前倍率相同'],
  IMPORT_EMPTY: ['Tệp không có dòng nào để nhập', '文件中没有可导入的行'],
  IMPORT_TOO_MANY: ['Tệp quá nhiều dòng (tối đa 300 đồng hồ, 3 000 chỉ số mỗi lần) — chia thành nhiều tệp', '文件行数过多（每次最多300个仪表、3000条读数）——请拆分为多个文件'],
  IMPORT_ROW_DUPLICATE: ['Đồng hồ này có hai dòng trong tệp', '该仪表在文件中出现两行'],
  IMPORT_METER_ROW_ERROR: ['Dòng đồng hồ này ở sheet meters đang lỗi', '该仪表在 meters 表中的行有错误'],
  ROW_CHANGED: ['Đồng hồ đã được sửa sau khi xuất tệp — xuất lại tệp mới', '导出文件后该仪表已被修改——请重新导出'],
  OPENING_ADD_ONLY: ['Chỉ số ban đầu chỉ dùng khi thêm đồng hồ — chỉ số khác ghi ở sheet readings', '初始读数仅用于新增仪表——其他读数请填写在 readings 表'],
  // Chốt tháng (d1.22) — MONTH_LOCKED được thay lời có tháng ở monthLockedErr_
  MONTH_LOCKED: ['Tháng này đã chốt — không ghi, sửa được nữa', '该月已结账——不能再录入或修改'],
  MONTH_NOT_ENDED: ['Tháng chưa hết — chỉ chốt được tháng đã qua', '该月尚未结束——只能对已过去的月份结账'],
  ALREADY_LOCKED: ['Tháng này đã chốt', '该月已结账'],
  NOT_LOCKED: ['Tháng này chưa chốt (hoặc đã mở khóa)', '该月未结账（或已解锁）'],
  // Thất thoát (d1.27)
  BAL_NO_CHILDREN: ['Đồng hồ này không có đồng hồ nhánh nên không có cân bằng tổng – nhánh', '该仪表没有分表，无总表–分表平衡'],
  // Lưu trữ năm (d1.29) — YEAR_ARCHIVED được thay lời có năm ở yearArchivedErr_
  YEAR_ARCHIVED: ['Dữ liệu năm này đã chuyển sang tệp lưu trữ', '该年数据已转入归档文件'],
  ARCHIVE_DONE: ['Năm này đã lưu trữ', '该年已归档'],
  ARCHIVE_TOO_EARLY: ['Chưa tới lúc lưu trữ năm này — app giữ năm nay và năm trước', '尚未到归档该年的时间——应用保留今年和去年的数据'],
  ARCHIVE_ORDER: ['Lưu trữ năm cũ hơn trước', '请先归档更早的年份'],
  TIME_MISSING: ['Thiếu giờ đọc — ghi dd/mm/yyyy hh:mm hoặc chọn giờ đọc mặc định', '缺少读表时间——请填写 dd/mm/yyyy hh:mm 或选择默认读表时间']
};

function fmtMsg_(pair, vars) {
  if (!vars) return pair;
  return pair.map(function (s) {
    return s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] !== undefined ? vars[k] : m; });
  });
}

/** Lỗi API: ném ra ở mọi tầng, dispatcher đổi thành phản hồi */
function apiError_(code, data, errors, msgVars) {
  var e = new Error(code);
  e.apiCode = code;
  e.apiData = data || null;
  e.apiErrors = errors || [];
  e.msgVars = msgVars || null;
  return e;
}

/** Một dòng errors[] */
function fieldError_(field, subCode, row) {
  var m = SUB_MSG[subCode] || [subCode, subCode];
  return { row: row === undefined ? null : row, field: field || null, code: subCode, message_vi: m[0], message_zh: m[1] };
}

function validationError_(errs) {
  return apiError_('VALIDATION_ERROR', null, errs);
}

// ===== 05_lock.js =====
/* 05_lock: khóa ghi chung (phụ lục 1.5 mục 3.15) */

var LOCK_DEPTH_ = 0;

/**
 * Chạy fn dưới ScriptLock. Chờ quá 10 giây → SERVER_BUSY.
 * Gọi lồng nhau thì dùng lại khóa đang giữ. Luôn flush trước khi nhả khóa,
 * kể cả khi fn ném lỗi sau khi đã ghi (vd ghi lần sai PIN rồi báo AUTH_FAILED).
 */
function withWriteLock_(fn) {
  if (LOCK_DEPTH_ > 0) return fn();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw apiError_('SERVER_BUSY');
  LOCK_DEPTH_++;
  try {
    return fn();
  } finally {
    LOCK_DEPTH_--;
    try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
  }
}

// ===== 06_auth.js =====
/* 06_auth: PIN, đăng nhập, token, phiên, hỏi lại PIN, đổi PIN (lấy từ M&E) */

function pepperKey_() {
  var p = prop_('PIN_PEPPER_V1');
  if (!p) throw apiError_('SYSTEM_NOT_READY');
  return b64d_(p);
}

function tokenKey_() {
  var p = prop_('TOKEN_SECRET_V1');
  if (!p) throw apiError_('SYSTEM_NOT_READY');
  return b64d_(p);
}

/** pin_hash = Base64(HMAC-SHA256(key = pepper, message = salt ‖ PIN)) (3.5) */
function pinHash_(pin, saltBytes, keyBytes) {
  var msg = saltBytes.concat(utf8Bytes_(pin));
  return b64_(hmac256_(msg, keyBytes));
}

/** employee_code_hash = base64url(HMAC-SHA256(key, "emp:" + MÃ)) (3.5) */
function empHash_(code, keyBytes) {
  return b64url_(hmac256_(utf8Bytes_('emp:' + code), keyBytes || pepperKey_()));
}

function normEmpCode_(s) {
  return trimStr_(s).toUpperCase();
}

/** Lý do PIN yếu, hoặc null (3.5). */
function pinWeakReason_(pin, employeeCode, currentPin) {
  if (!/^\d{6}$/.test(String(pin))) return 'PIN_FORMAT';
  if (/^(\d)\1{5}$/.test(pin)) return 'PIN_WEAK';
  if ('0123456789'.indexOf(pin) >= 0 || '9876543210'.indexOf(pin) >= 0) return 'PIN_WEAK';
  var digits = String(employeeCode || '').replace(/\D/g, '');
  if (digits.length) {
    var last6 = digits.length >= 6 ? digits.slice(-6) : ('000000' + digits).slice(-6);
    if (pin === last6) return 'PIN_WEAK';
  }
  if (currentPin && pin === currentPin) return 'PIN_WEAK';
  return null;
}

/** Sinh PIN 6 số ngẫu nhiên không yếu (PIN tạm, 3.6) */
function randomPin_(employeeCode) {
  for (var i = 0; i < 50; i++) {
    var b = sha256_(Utilities.getUuid());
    var n = ((u8_(b[0]) << 16) | (u8_(b[1]) << 8) | u8_(b[2])) % 1000000;
    var pin = ('000000' + n).slice(-6);
    if (!pinWeakReason_(pin, employeeCode)) return pin;
  }
  throw new Error('Cannot generate PIN');
}

/** Salt và hash mới cho một PIN */
function newPinRecord_(pin) {
  var salt = randomBytes16_();
  return { salt: b64_(salt), pin_hash: pinHash_(pin, salt, pepperKey_()), pin_hash_version: 'HMAC256-v1' };
}

function verifyPinAgainst_(user, pin) {
  var key = pepperKey_();
  if (!user || !user.salt || !user.pin_hash) {
    pinHash_(pin, sha256_('fake-salt').slice(0, 16), key); // giữ thời gian tương đương
    return false;
  }
  return ctEqualStr_(pinHash_(pin, b64d_(user.salt), key), user.pin_hash);
}

/* ---------------- AuthAttempts ---------------- */

function logAttempt_(kind, outcome, empHash, user, req) {
  insertRows_('AuthAttempts', [{
    attempt_id: uuid_(), occurred_at: isoVN_(now_()), employee_code_hash: empHash || '',
    device_id: isUuidV4_(req.device_id) ? req.device_id : '', outcome: outcome, attempt_kind: kind,
    user_id: user ? user.user_id : ''
  }]);
}

/** Đếm lần sai LOGIN toàn hệ thống trong cửa sổ (đọc phần đuôi AuthAttempts) */
function countRecentGlobalFails_(windowMin) {
  var since = now_().getTime() - windowMin * 60000;
  var tail = readTail_('AuthAttempts', 600);
  var n = 0;
  for (var i = tail.length - 1; i >= 0; i--) {
    var t = parseTime_(tail[i].occurred_at);
    if (!t) continue;
    if (t.getTime() < since) break;
    if (tail[i].attempt_kind === 'LOGIN' && tail[i].outcome === 'FAILED') n++;
  }
  return n;
}

/**
 * Ghi một lần sai theo người (Users) hoặc theo mã không tồn tại (CacheService).
 * Trả {locked: bool, retry: giây}.
 */
function registerFailure_(user, empHash) {
  var lim = setting_('login_fail_limit'), win = setting_('login_fail_window_minutes'), lockMin = setting_('login_lock_minutes');
  var t = now_().getTime();
  if (user) {
    var ws = parseTime_(user.failed_window_started_at);
    var count;
    if (!ws || t - ws.getTime() > win * 60000) { count = 1; ws = new Date(t); } else { count = (user.failed_attempts || 0) + 1; }
    var upd = { failed_attempts: count, failed_window_started_at: isoVN_(ws) };
    var locked = false;
    if (count >= lim) {
      upd = { failed_attempts: 0, failed_window_started_at: '', locked_until: isoVN_(new Date(t + lockMin * 60000)) };
      locked = true;
    }
    writeCells_('Users', user.__row, upd);
    cache_().remove('us:' + user.user_id);
    return { locked: locked, retry: lockMin * 60 };
  }
  var c = cache_();
  var fc = c.get('fc:' + empHash);
  var st = fc ? JSON.parse(fc) : null;
  if (!st || t - st.ws > win * 60000) st = { n: 1, ws: t }; else st.n++;
  if (st.n >= lim) {
    c.put('lk:' + empHash, String(t + lockMin * 60000), lockMin * 60);
    c.remove('fc:' + empHash);
    return { locked: true, retry: lockMin * 60 };
  }
  c.put('fc:' + empHash, JSON.stringify(st), win * 60);
  return { locked: false, retry: 0 };
}

/** Thời gian còn khóa (giây) theo người hoặc theo mã không tồn tại; 0 nếu không khóa */
function lockedRemaining_(user, empHash) {
  var t = now_().getTime();
  if (user) {
    var lu = parseTime_(user.locked_until);
    return lu && lu.getTime() > t ? Math.ceil((lu.getTime() - t) / 1000) : 0;
  }
  var lk = cache_().get('lk:' + empHash);
  return lk && Number(lk) > t ? Math.ceil((Number(lk) - t) / 1000) : 0;
}

function lockedError_(retry) {
  return apiError_('PIN_LOCKED', { retry_after_seconds: retry }, null, { n: Math.max(1, Math.ceil(retry / 60)) });
}

/* ---------------- Token và Sessions ---------------- */

function signToken_(sid, exp) {
  return b64url_(hmac256_(utf8Bytes_('v1.' + sid + '.' + exp), tokenKey_()));
}

function tokenHash_(token) {
  return b64url_(sha256_(token));
}

function sessionSeconds_(kind) {
  if (kind === 'CHANGE_PIN') return setting_('change_pin_session_minutes') * 60;
  var testSec = isTestEnv_() ? Number(prop_('TEST_SESSION_SECONDS') || 0) : 0;
  if (testSec > 0) return testSec;
  return setting_('session_days') * 86400;
}

/** Tạo phiên mới (dưới khóa ghi). Trả {token, expires_at, session_id} */
function createSession_(user, kind, req) {
  var sid = uuid_();
  var exp = unixNow_() + sessionSeconds_(kind);
  var token = 'v1.' + sid + '.' + exp + '.' + signToken_(sid, exp);
  var nowIso = isoVN_(now_());
  var p = req.payload || {};
  insertRows_('Sessions', [{
    session_id: sid, token_hash: tokenHash_(token), user_id: user.user_id,
    device_id: isUuidV4_(req.device_id) ? req.device_id : '', issued_at: nowIso,
    expires_at: isoVN_(new Date(exp * 1000)), revoked_at: '', auth_version: user.auth_version || 0,
    dataset_epoch: sysProps_().dataset_epoch, app_id: APP_ID, origin_key: '', session_kind: kind,
    last_seen_at: nowIso, revoke_reason: '', device_label: trimStr_(p.device_label).slice(0, 60)
  }]);
  if (kind === 'FULL') enforceMaxSessions_(user.user_id);
  return { token: token, expires_at: isoVN_(new Date(exp * 1000)), session_id: sid };
}

function isSessionActive_(s, tMs) {
  if (s.revoked_at) return false;
  var e = parseTime_(s.expires_at);
  return !!e && e.getTime() > tMs;
}

function enforceMaxSessions_(userId) {
  var max = setting_('max_sessions_per_user');
  var t = now_().getTime();
  var act = findAll_('Sessions', 'user_id', userId).filter(function (s) {
    return s.session_kind === 'FULL' && isSessionActive_(s, t);
  });
  if (act.length <= max) return;
  act.sort(function (a, b) { return String(a.issued_at) < String(b.issued_at) ? -1 : 1; });
  act.slice(0, act.length - max).forEach(function (s) { revokeSessionRow_(s, 'LIMIT'); });
}

/** Thu hồi một phiên: ghi Sheet trước rồi mới ghi cache (3.7) */
function revokeSessionRow_(s, reason) {
  writeCells_('Sessions', s.__row, { revoked_at: isoVN_(now_()), revoke_reason: reason });
  cache_().put('rv:' + s.session_id, reason === 'DATASET_RESET' ? 'DATASET_RESET' : '1', 21600);
  cache_().remove('ss:' + s.session_id);
}

/** Tăng auth_version, thu hồi mọi phiên còn hiệu lực của người dùng (dưới khóa ghi) */
function bumpAuthVersion_(user, extraUserFields) {
  var oldV = user.auth_version || 0;
  var newV = oldV + 1;
  var upd = extraUserFields || {};
  upd.auth_version = newV;
  upd.updated_at = isoVN_(now_());
  writeCells_('Users', user.__row, upd);
  var t = now_().getTime();
  findAll_('Sessions', 'user_id', user.user_id).forEach(function (s) {
    if (isSessionActive_(s, t)) {
      writeCells_('Sessions', s.__row, { revoked_at: isoVN_(now_()), revoke_reason: 'AUTH_VERSION' });
      cache_().remove('ss:' + s.session_id);
    }
  });
  var c = cache_();
  c.put('av:' + user.user_id, String(newV), 21600);
  c.remove('us:' + user.user_id);
  c.remove('scope:' + user.user_id + ':' + oldV);
  user.auth_version = newV;
  return newV;
}

function publicUser_(u) {
  return {
    user_id: u.user_id, employee_code: u.employee_code, display_name: u.display_name,
    role_level: u.role_level, is_system_owner: !!u.is_system_owner, area_ids: areaList_(u.area_ids)
  };
}

/** Danh sách khu vực của người dùng (chuỗi cách nhau bằng dấu phẩy); rỗng = mọi khu vực */
function areaList_(s) {
  return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(String);
}

/** Users không có pin_hash/salt, qua cache `us:` TTL 600 giây */
function userCached_(uid) {
  var c = cache_().get('us:' + uid);
  if (c) return JSON.parse(c);
  var u = findOne_('Users', 'user_id', uid);
  if (!u) return null;
  delete u.pin_hash; delete u.salt;
  cache_().put('us:' + uid, JSON.stringify(u), 600);
  return u;
}

/* ---------------- auth.login ---------------- */

// App gửi lại đúng request đăng nhập (cùng login_id) khi mất phản hồi: trả lại kết quả lần đầu trong 5 phút,
// không tính thêm lần sai, không tạo thêm phiên. Khóa cache băm cả mã NV + PIN + máy nên không dùng được cho PIN khác.
var LOGIN_REPLAY_SECONDS_ = 300;
var LOGIN_REPLAY_CODES_ = { AUTH_FAILED: 1, PIN_LOCKED: 1, ACCOUNT_DISABLED: 1, TEMP_PIN_EXPIRED: 1, MUST_CHANGE_PIN: 1 };

function loginReplayKey_(req, code, pin) {
  var lid = (req.payload || {}).login_id;
  if (!isUuidV4_(lid)) return null;
  return 'ln:' + b64url_(sha256_(lid + '|' + code + '|' + pin + '|' + String(req.device_id || '')));
}

function authLogin_(req) {
  var p = req.payload || {};
  var code = normEmpCode_(p.employee_code);
  var pin = String(p.pin === undefined || p.pin === null ? '' : p.pin);
  if (!code || code.length > 40) throw validationError_([fieldError_('employee_code', 'REQUIRED')]);
  if (!/^\d{6}$/.test(pin)) throw validationError_([fieldError_('pin', 'PIN_FORMAT')]);

  var rk = loginReplayKey_(req, code, pin);
  if (rk) {
    var hit = cache_().get(rk);
    if (hit) {
      var h = JSON.parse(hit);
      if (h.ok) return h.data;
      throw apiError_(h.code, h.data, null, h.vars);
    }
  }
  try {
    var out = authLoginCheck_(req, code, pin);
    if (rk) cache_().put(rk, JSON.stringify({ ok: true, data: out }), LOGIN_REPLAY_SECONDS_);
    return out;
  } catch (e) {
    if (rk && e && LOGIN_REPLAY_CODES_[e.apiCode]) {
      cache_().put(rk, JSON.stringify({ ok: false, code: e.apiCode, data: e.apiData, vars: e.msgVars }), LOGIN_REPLAY_SECONDS_);
    }
    throw e;
  }
}

function authLoginCheck_(req, code, pin) {
  var key = pepperKey_();
  var eh = empHash_(code, key);
  var t = now_().getTime();

  // Tạm dừng toàn hệ thống: không kiểm PIN, không tính lượt
  var ss = sysStateCached_();
  var paused = parseTime_(ss.login_paused_until);
  if (paused && paused.getTime() > t) {
    var retryP = Math.ceil((paused.getTime() - t) / 1000);
    withWriteLock_(function () { logAttempt_('LOGIN', 'PAUSED', eh, null, req); });
    throw apiError_('LOGIN_PAUSED', { retry_after_seconds: retryP }, null, { n: Math.max(1, Math.ceil(retryP / 60)) });
  }

  var user = findOne_('Users', 'employee_code', code);
  if (sysProps_().maintenance_mode) throw apiError_('SYSTEM_MAINTENANCE');
  var preLocked = lockedRemaining_(user, eh);
  if (preLocked > 0) {
    withWriteLock_(function () { logAttempt_('LOGIN', 'LOCKED', eh, user, req); });
    throw lockedError_(preLocked);
  }

  // HMAC ngoài khóa
  var okPin = verifyPinAgainst_(user, pin);

  return withWriteLock_(function () {
    if (user) {
      var pre = user;
      user = readRowAt_('Users', pre.__row);
      // PIN vừa bị đổi bởi request khác trong lúc tính HMAC: tính lại theo bản mới
      if (user.pin_hash !== pre.pin_hash || user.salt !== pre.salt) okPin = verifyPinAgainst_(user, pin);
    }
    var rem = lockedRemaining_(user, eh);
    if (rem > 0) {
      logAttempt_('LOGIN', 'LOCKED', eh, user, req);
      throw lockedError_(rem);
    }
    if (!okPin) {
      var f = registerFailure_(user, eh);
      logAttempt_('LOGIN', 'FAILED', eh, user, req);
      var gLim = setting_('login_global_fail_limit');
      if (countRecentGlobalFails_(setting_('login_global_window_minutes')) >= gLim) {
        var st = readState_();
        stateWrite_(st, { login_paused_until: ['DATETIME', isoVN_(new Date(t + setting_('login_global_pause_minutes') * 60000))] });
        cache_().remove('sys:state');
      }
      if (f.locked) throw lockedError_(f.retry);
      throw apiError_('AUTH_FAILED');
    }
    if (!user.active) {
      logAttempt_('LOGIN', 'DISABLED', eh, user, req);
      throw apiError_('ACCOUNT_DISABLED');
    }
    var upd = {};
    if (user.failed_attempts || user.failed_window_started_at || user.locked_until) {
      upd.failed_attempts = 0; upd.failed_window_started_at = ''; upd.locked_until = '';
    }
    if (user.must_change_pin) {
      var tExp = parseTime_(user.temp_pin_expires_at);
      if (!tExp || tExp.getTime() <= t) {
        if (Object.keys(upd).length) writeCells_('Users', user.__row, upd);
        logAttempt_('LOGIN', 'TEMP_PIN_EXPIRED', eh, user, req);
        throw apiError_('TEMP_PIN_EXPIRED');
      }
      if (Object.keys(upd).length) writeCells_('Users', user.__row, upd);
      var cs = createSession_(user, 'CHANGE_PIN', req);
      logAttempt_('LOGIN', 'MUST_CHANGE_PIN', eh, user, req);
      throw apiError_('MUST_CHANGE_PIN', { token: cs.token, expires_at: cs.expires_at, session_kind: 'CHANGE_PIN', user: publicUser_(user) });
    }
    upd.last_login_at = isoVN_(now_());
    writeCells_('Users', user.__row, upd);
    cache_().remove('us:' + user.user_id);
    var s = createSession_(user, 'FULL', req);
    logAttempt_('LOGIN', 'SUCCESS', eh, user, req);
    return { token: s.token, expires_at: s.expires_at, session_kind: 'FULL', user: publicUser_(user) };
  });
}

/* ---------------- Kiểm phiên ở mỗi request ---------------- */

function authRequired_(reason) {
  return apiError_('AUTH_REQUIRED', { reason: reason });
}

/** Các bước 1–7 của 3.7. Trả ctx {sid, session, user, req} */
function requireSession_(req, action) {
  var token = req.token;
  if (!token || typeof token !== 'string') throw authRequired_('INVALID');
  var parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1' || !isUuidV4_(parts[1]) || !/^\d{1,12}$/.test(parts[2])) throw authRequired_('INVALID');
  var sid = parts[1], exp = Number(parts[2]);
  if (!ctEqualStr_(signToken_(sid, exp), parts[3])) throw authRequired_('INVALID');
  var nowSec = unixNow_();
  if (exp <= nowSec) throw apiError_('SESSION_EXPIRED');
  // Dữ liệu vừa khôi phục (thế hệ khác): phiên tạo sau lần sao lưu không còn trong bảng, vẫn phải báo để app bỏ dữ liệu cũ trên máy
  if (req.dataset_epoch !== sysProps_().dataset_epoch) throw apiError_('DATASET_RESET');

  var c = cache_();
  var got = c.getAll(['ss:' + sid, 'rv:' + sid]);
  if (got['rv:' + sid]) throw got['rv:' + sid] === 'DATASET_RESET' ? apiError_('DATASET_RESET') : authRequired_('REVOKED');
  var ss = got['ss:' + sid] ? JSON.parse(got['ss:' + sid]) : null;
  if (!ss) {
    var row = findOne_('Sessions', 'session_id', sid);
    if (!row) throw authRequired_('INVALID');
    ss = {
      row: row.__row, user_id: row.user_id, token_hash: row.token_hash, session_kind: row.session_kind,
      auth_version: row.auth_version || 0, dataset_epoch: row.dataset_epoch, revoked_at: row.revoked_at,
      revoke_reason: row.revoke_reason, last_seen_at: row.last_seen_at
    };
    c.put('ss:' + sid, JSON.stringify(ss), Math.max(1, Math.min(21600, exp - nowSec)));
  }
  if (!ctEqualStr_(ss.token_hash, tokenHash_(token))) throw authRequired_('INVALID');
  // Phiên bị thu hồi do Xóa sạch/khôi phục: báo DATASET_RESET để app xóa dữ liệu cũ, giữ nháp thành "Nháp thế hệ dữ liệu cũ"
  if (ss.revoked_at && ss.revoke_reason === 'DATASET_RESET') throw apiError_('DATASET_RESET');
  if (ss.revoked_at) throw authRequired_(ss.revoke_reason === 'AUTH_VERSION' ? 'AUTH_VERSION' : 'REVOKED');

  var u = userCached_(ss.user_id);
  if (!u || !u.active) throw authRequired_('REVOKED');
  var av = c.get('av:' + ss.user_id);
  if (Number(ss.auth_version) !== Number(u.auth_version || 0) || (av !== null && av !== undefined && Number(av) !== Number(ss.auth_version))) {
    throw authRequired_('AUTH_VERSION');
  }
  var props = sysProps_();
  if (ss.dataset_epoch !== props.dataset_epoch || req.dataset_epoch !== props.dataset_epoch) throw apiError_('DATASET_RESET');
  if (ss.session_kind === 'CHANGE_PIN' && action !== 'pin.change' && action !== 'auth.logout') {
    throw apiError_('MUST_CHANGE_PIN');
  }
  // last_seen_at tối đa 1 lần/60 phút
  var ls = parseTime_(ss.last_seen_at);
  if (!ls || nowSec * 1000 - ls.getTime() > 3600000) {
    try {
      var nowIso = isoVN_(now_());
      // Số dòng trong cache có thể đã lệch nếu trigger xóa bớt dòng Sessions: kiểm lại trước khi ghi
      var rn = ss.row;
      if (!rn || sh_('Sessions').getRange(rn, 1).getValue() !== sid) rn = (findOne_('Sessions', 'session_id', sid) || {}).__row;
      if (rn) { writeCells_('Sessions', rn, { last_seen_at: nowIso }); ss.row = rn; }
      ss.last_seen_at = nowIso;
      c.put('ss:' + sid, JSON.stringify(ss), Math.max(1, Math.min(21600, exp - nowSec)));
    } catch (e) { /* không chặn request */ }
  }
  return { sid: sid, session: ss, user: u, req: req, token: token };
}

/* ---------------- auth.reauth ---------------- */

function signReauth_(payloadB64) {
  return b64url_(hmac256_(utf8Bytes_('r1.' + payloadB64), tokenKey_()));
}

function makeReauthToken_(ctx) {
  var exp = unixNow_() + setting_('reauth_window_minutes') * 60;
  var payload = b64url_(utf8Bytes_(JSON.stringify({
    session_id: ctx.sid, user_id: ctx.user.user_id, auth_version: ctx.user.auth_version || 0, exp: exp
  })));
  return { reauth_token: 'r1.' + payload + '.' + signReauth_(payload), expires_at: isoVN_(new Date(exp * 1000)) };
}

function verifyReauth_(ctx, rt) {
  if (!rt || typeof rt !== 'string') return false;
  var parts = rt.split('.');
  if (parts.length !== 3 || parts[0] !== 'r1') return false;
  if (!ctEqualStr_(signReauth_(parts[1]), parts[2])) return false;
  var p;
  try { p = JSON.parse(Utilities.newBlob(b64urlDecode_(parts[1])).getDataAsString()); } catch (e) { return false; }
  return p.exp > unixNow_() && p.session_id === ctx.sid && p.user_id === ctx.user.user_id &&
    Number(p.auth_version) === Number(ctx.user.auth_version || 0);
}

/**
 * Kiểm PIN của người đang có phiên (reauth, đổi PIN): chung bộ đếm theo người.
 * HMAC tính ngoài khóa; trong khóa đọc lại dòng, kiểm khóa lần nữa và tính lại nếu PIN vừa đổi.
 * PIN đúng → onOk(user mới đọc, empHash) chạy trong cùng khóa.
 */
function checkOwnPin_(ctx, pin, kind, onOk) {
  pin = String(pin === undefined || pin === null ? '' : pin);
  if (!/^\d{6}$/.test(pin)) throw validationError_([fieldError_(kind === 'CHANGE_PIN' ? 'current_pin' : 'pin', 'PIN_FORMAT')]);
  var pre = findOne_('Users', 'user_id', ctx.user.user_id);
  var rem0 = lockedRemaining_(pre, null);
  if (rem0 > 0) throw lockedError_(rem0);
  var ok = verifyPinAgainst_(pre, pin);
  var eh = empHash_(pre.employee_code);
  return withWriteLock_(function () {
    var u = readRowAt_('Users', pre.__row);
    var rem = lockedRemaining_(u, null);
    if (rem > 0) throw lockedError_(rem);
    if (u.pin_hash !== pre.pin_hash || u.salt !== pre.salt) ok = verifyPinAgainst_(u, pin);
    if (!ok) {
      var f = registerFailure_(u, eh);
      logAttempt_(kind, 'FAILED', eh, u, ctx.req);
      if (f.locked) throw lockedError_(f.retry);
      throw apiError_('AUTH_FAILED');
    }
    return onOk(u, eh);
  });
}

function authReauth_(ctx) {
  checkOwnPin_(ctx, (ctx.req.payload || {}).pin, 'REAUTH', function (u, eh) {
    if (u.failed_attempts || u.failed_window_started_at) {
      writeCells_('Users', u.__row, { failed_attempts: 0, failed_window_started_at: '' });
      cache_().remove('us:' + u.user_id);
    }
    logAttempt_('REAUTH', 'SUCCESS', eh, u, ctx.req);
  });
  return makeReauthToken_(ctx);
}

/* ---------------- pin.change ---------------- */

function pinChange_(ctx) {
  var p = ctx.req.payload || {};
  var cur = String(p.current_pin || ''), nw = String(p.new_pin || '');
  var rec = /^\d{6}$/.test(nw) ? newPinRecord_(nw) : null; // HMAC ngoài khóa
  return checkOwnPin_(ctx, cur, 'CHANGE_PIN', function (u, eh) {
    var weak = pinWeakReason_(nw, u.employee_code, cur);
    if (weak) throw validationError_([fieldError_('new_pin', weak)]);
    var nowIso = isoVN_(now_());
    bumpAuthVersion_(u, {
      pin_hash: rec.pin_hash, salt: rec.salt, pin_hash_version: rec.pin_hash_version, must_change_pin: false,
      temp_pin_expires_at: '', pin_changed_at: nowIso, failed_attempts: 0, failed_window_started_at: '', locked_until: ''
    });
    logAttempt_('CHANGE_PIN', 'SUCCESS', eh, u, ctx.req);
    writeAudit_({
      user_id: u.user_id, device_id: ctx.req.device_id, action: 'pin.change', entity_type: 'USER', entity_id: u.user_id,
      before_json: null, after_json: { pin_changed_at: nowIso }, operation_id: '', auth_basis: 'ROLE_LEVEL'
    });
    var s = createSession_(u, 'FULL', ctx.req);
    return { token: s.token, expires_at: s.expires_at, session_kind: 'FULL', user: publicUser_(u) };
  });
}

/* ---------------- logout ---------------- */

function authLogout_(ctx) {
  withWriteLock_(function () {
    var row = findOne_('Sessions', 'session_id', ctx.sid);
    if (row && !row.revoked_at) revokeSessionRow_(row, 'LOGOUT');
  });
  return { logged_out: true };
}

function authLogoutAll_(ctx) {
  withWriteLock_(function () {
    var u = findOne_('Users', 'user_id', ctx.user.user_id);
    bumpAuthVersion_(u, {});
    writeAudit_({
      user_id: u.user_id, device_id: ctx.req.device_id, action: 'auth.logoutAll', entity_type: 'USER', entity_id: u.user_id,
      before_json: null, after_json: { auth_version: u.auth_version }, operation_id: ctx.req.operation_id || '', auth_basis: 'ROLE_LEVEL'
    });
  });
  return { logged_out_all: true };
}

function accountView_(ctx) {
  var u = ctx.user;
  return {
    user: publicUser_(u), session_kind: ctx.session.session_kind,
    last_login_at: u.last_login_at, pin_changed_at: u.pin_changed_at
  };
}

/* ---------------- Phiên của chính mình (4.4.14) ---------------- */

/** session.listOwn: các phiên FULL còn hiệu lực của người gọi; không trả token_hash */
function sessionListOwn_(ctx) {
  var t = now_().getTime();
  var items = findAll_('Sessions', 'user_id', ctx.user.user_id).filter(function (s) {
    return s.session_kind === 'FULL' && isSessionActive_(s, t);
  }).map(function (s) {
    return {
      session_id: s.session_id, device_label: s.device_label, issued_at: s.issued_at, last_seen_at: s.last_seen_at,
      expires_at: s.expires_at, current: s.session_id === ctx.sid
    };
  });
  items.sort(function (a, b) { return String(b.issued_at).localeCompare(String(a.issued_at)); });
  return { items: items };
}

/** session.revokeOwn {session_id}: thu hồi một phiên khác của chính mình (máy này dùng Đăng xuất) */
function sessionRevokeOwn_(ctx) {
  var id = (ctx.req.payload || {}).session_id;
  if (!isUuidV4_(id)) throw validationError_([fieldError_('session_id', 'ID_INVALID')]);
  return withWriteLock_(function () {
    var s = findOne_('Sessions', 'session_id', id);
    if (!s || s.user_id !== ctx.user.user_id) throw apiError_('NOT_FOUND');
    if (!s.revoked_at) {
      revokeSessionRow_(s, 'LOGOUT');
      writeAudit_({
        user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'session.revokeOwn', entity_type: 'SESSION', entity_id: id,
        before_json: null, after_json: { revoked: true }, operation_id: '', auth_basis: 'ROLE_LEVEL'
      });
    }
    return { revoked: true, session_id: id };
  });
}

/* ---------------- Danh sách người (chọn người phụ trách, hiện tên) ---------------- */

/** Bản đồ user_id → {employee_code, display_name, active} qua cache 10 phút (không có PIN, email).
 *  Thao tác sửa người dùng phải remove('users:dir'). */
function userDirectory_() {
  if (DB_.userDir) return DB_.userDir;
  var c = cache_().get('users:dir');
  var m;
  if (c) {
    m = JSON.parse(c);
  } else {
    m = {};
    readRows_('Users').forEach(function (u) { m[u.user_id] = { employee_code: u.employee_code, display_name: u.display_name, active: !!u.active }; });
    try { cache_().put('users:dir', JSON.stringify(m), 600); } catch (e) { /* quá cỡ cache: đọc lại lần sau */ }
  }
  DB_.userDir = m;
  return m;
}

var NAME_FIELDS_ = {
  updated_by: 'updated_by_name', created_by: 'created_by_name', checked_by: 'checked_by_name', reported_by: 'reported_by_name',
  resolved_by: 'resolved_by_name', recorded_by: 'recorded_by_name', confirmed_by: 'confirmed_by_name', reading_user_id: 'reading_user_name',
  approved_by: 'approved_by_name'
};

/** Tên hiển thị của người phụ trách/người sửa gắn vào bản ghi gửi client */
function annotateNames_(o) {
  if (!o) return o;
  var dir = null;
  Object.keys(NAME_FIELDS_).forEach(function (f) {
    if (!o[f] || o[f] === SYSTEM_USER) return;
    if (!dir) dir = userDirectory_();
    var u = dir[o[f]];
    if (u) o[NAME_FIELDS_[f]] = u.display_name;
  });
  return o;
}

/** user.pickList: chỉ user_id, mã, tên hiển thị của người đang hoạt động */
function userPickList_() {
  var dir = userDirectory_();
  var items = Object.keys(dir).filter(function (id) { return dir[id].active; }).map(function (id) {
    return { user_id: id, employee_code: dir[id].employee_code, display_name: dir[id].display_name };
  });
  items.sort(function (a, b) { return String(a.employee_code).localeCompare(String(b.employee_code)); });
  return { items: items };
}

// ===== 07_perm.js =====
/* 07_perm: bảng thao tác và quyền theo cấp
 * Cấp: 1 Tra cứu · 2 Người kiểm · 3 Trưởng bộ phận · 4 Quản trị (số lớn quyền cao, như M&E); owner là cờ riêng.
 */

/*
 * Mỗi dòng: mã | cấp tối thiểu | mạng | R/W
 *  - cấp: 0 = không cần phiên (public); S = chỉ cần phiên (mọi cấp); 1–4; O = chỉ owner
 *  - mạng: net · offline (được vào hàng chờ) · pin (phải nhập lại PIN) · public · session · cache
 */
var ACTION_TABLE_ = [
  'auth.login|0|public|R',
  'system.health|0|public|R',
  'system.getPublicState|0|public|R',
  // App ISO lấy ngày có hồ sơ (không phiên, khóa bằng mã kết nối FEED_KEY_ISO, chỉ đọc; 44_iso_feed.js)
  'feed.isoEvidence|0|public|R',
  'auth.reauth|S|session|R',
  'auth.logout|S|session|R',
  'account.view|S|session|R',
  'pin.change|S|session|R',
  'session.listOwn|S|session|R',
  'session.revokeOwn|S|session|R',
  'auth.logoutAll|S|pin|R',
  'sync.bootstrap|S|session|R',
  'sync.changes|S|session|R',
  'sync.push|S|session|R',
  'sync.pushMany|S|session|R',
  'sync.getOperationStatus|S|session|R',
  // Kiểm tra
  'check.submit|2|offline|W',
  'check.month|1|net|R',
  'doc.upload|2|offline|W',
  // Trưởng bộ phận: xử lý bất thường, lý do bỏ sót, xác nhận ngày
  'abnormal.resolve|3|net|W',
  'missed.reason|3|net|W',
  'day.confirm|3|pin|W',
  'day.unconfirm|3|pin|W',
  // Chốt tháng (d1.22): Trưởng bộ phận trở lên chốt tháng đã hết (khóa mọi ghi vào tháng đó), mở khóa có lý do — đều nhập lại PIN
  'month.lock|3|pin|W',
  'month.unlock|3|pin|W',
  // Mẫu, thư viện hạng mục, gán máy, thiết bị
  'template.edit|3|net|W',
  // Điền mã biểu tự động cho mẫu còn trống mã (d1.43)
  'template.formCodes|3|net|W',
  'template.archive|3|net|W',
  'template.isoList|3|net|R',
  'template.isoSeed|3|pin|W',
  'template.isoUpdate|3|pin|W',
  'template.pmApply|3|pin|W',
  'pm.report|1|net|R',
  // Đọc lịch bảo dưỡng M&E (d1.32): phần việc M&E cho báo cáo Kế hoạch – Thực hiện và "hôm nay M&E có việc gì" — chỉ đọc, khu vực mình
  'pm.me|1|net|R',
  // Xóa hẳn mẫu: mẫu đã có dữ liệu kiểm thì chỉ owner (kiểm trong templatePurge_)
  'template.purgeInfo|3|net|R',
  'template.purge|3|pin|W',
  'library.edit|3|net|W',
  'assignment.edit|3|net|W',
  'assignment.add|3|net|W',
  'machine.sync|3|net|W',
  'i18n.suggest|3|net|R',
  // Điện nước (d1.7): cấp 3/4 thêm/sửa đồng hồ; cấp 2 Người kiểm ghi chỉ số (offline được) ở khu vực mình, tự sửa/hủy trong
  // reading_self_edit_hours; cấp 3/4 sửa/hủy chỉ số của người khác (kiểm trong readingEdit_); cấp 1 xem
  'meter.edit|3|net|W',
  'reading.create|2|offline|W',
  'reading.edit|2|net|W',
  'meter.view|1|net|R',
  'meter.summary|1|net|R',
  // Điện nước Phiên 3 (d1.9): sự kiện đồng hồ — người đọc trở lên lập ở khu vực mình, cấp 3/4 duyệt có PIN (không tự duyệt; Quản trị tự
  // duyệt phải ghi lý do); sửa nhiều chỉ số một lượt (dời ngày / hủy, PIN); nhập Excel đồng hồ + chỉ số (xem trước, ghi có PIN)
  'meter.event.create|2|net|W',
  'meter.event.approve|3|pin|W',
  'reading.bulk|3|pin|W',
  'meter.importCheck|3|net|R',
  'meter.import|3|pin|W',
  // Điện nước Phiên 4 (d1.10): báo cáo tháng (xem trước + Excel trên máy; PDF máy chủ dựng, mỗi loại một trang A4) — mọi cấp, khu vực mình
  'meter.report|1|net|R',
  'meter.reportPdf|1|net|R',
  'meter.reportYear|1|net|R',
  'meter.reportYearPdf|1|net|R',
  // Điện nước Phiên 5 (d1.27): báo thất thoát tháng vừa xong ở Chờ xử lý + ghi cách xử lý — Trưởng bộ phận, Quản trị (khu vực mình)
  'meter.balanceAlerts|3|net|R',
  'meter.balanceNote|3|net|W',
  // Báo cáo
  'report.pdf|1|net|R',
  // Biểu mẫu trống của một mẫu (d1.42): chỉ đọc, không cấp số báo cáo
  'template.formPdf|1|net|R',
  // In hồ sơ tháng (d1.20): Trưởng bộ phận trở lên in cả tập theo tháng (dựng theo bước), xem/tải lại hồ sơ đã lưu Drive
  'dossier.start|3|net|R',
  'dossier.step|3|net|R',
  'dossier.finish|3|net|R',
  'dossier.cancel|3|net|R',
  'dossier.list|3|net|R',
  'dossier.get|3|net|R',
  'report.logo.get|1|net|R',
  'report.logo.set|4|pin|W',
  // Ảnh nền trang đăng nhập / trang chủ (d1.23): lấy công khai (màn đăng nhập chưa có phiên), Quản trị đổi có PIN
  'settings.bg.get|0|public|R',
  // Video nền (d1.55): riêng tư, chỉ người đã đăng nhập lấy được
  'settings.bg.video|1|net|R',
  'settings.bg.set|4|pin|W',
  // Người dùng, quản trị
  'user.pickList|3|net|R',
  'user.view|4|net|R',
  'user.create|4|pin|W',
  'user.setRole|4|pin|W',
  'user.lock|4|pin|W',
  'user.unlock|4|pin|W',
  'user.resetPin|4|pin|W',
  'user.revokeSessions|4|pin|W',
  'audit.own|S|net|R',
  'audit.view|3|net|R',
  'backup.view|4|net|R',
  'backup.run|4|pin|W',
  // Lưu trữ năm (d1.29)
  'archive.view|4|net|R',
  'archive.start|4|pin|W',
  'archive.step|4|net|R',
  'settings.edit|4|pin|W',
  'system.status|4|net|R',
  'me.link.set|4|pin|W',
  'sample.seed|O|pin|W'
];

var ACTION_REGISTRY = (function () {
  var reg = {};
  ACTION_TABLE_.forEach(function (line) {
    var p = line.split('|');
    reg[p[0]] = { code: p[0], level: p[1], net: p[2], write: p[3] === 'W', dot: 1 };
  });
  return reg;
})();

/** Người dùng có được chạy action không (chưa xét hồ sơ) */
function levelAllows_(user, def) {
  if (def.level === '0' || def.level === 'S') return true;
  if (def.level === 'O') return !!user.is_system_owner && Number(user.role_level) === 4;
  return Number(user.role_level) >= Number(def.level);
}

/** Ném FORBIDDEN nếu cấp không đủ */
function authorize_(ctx, code) {
  var def = own_(ACTION_REGISTRY, code);
  if (!def || !levelAllows_(ctx.user, def)) throw apiError_('FORBIDDEN');
  return { level: Number(ctx.user.role_level) };
}

function can_(ctx, code) {
  try { authorize_(ctx, code); return true; } catch (e) { return false; }
}

/** Cơ sở quyền ghi vào AuditLogs.auth_basis */
function authBasis_(ctx) {
  return 'ROLE_LEVEL:' + Number(ctx.user.role_level);
}

function releasedDot_() { return RELEASED_DOT; }

/** Khối permissions của bootstrap: action được phép theo cấp */
function permissionSummary_(ctx) {
  var actions = [];
  Object.keys(ACTION_REGISTRY).forEach(function (code) {
    var def = ACTION_REGISTRY[code];
    if (!HANDLERS_[code]) return;
    if (levelAllows_(ctx.user, def)) actions.push(code);
  });
  return { perm_version: 1, actions: actions };
}

/** Khu vực của người dùng (rỗng = mọi khu vực) */
function userAreas_(u) {
  return areaList_(u && u.area_ids);
}

/** Khu vực có thuộc phạm vi phụ trách của người dùng không (người không gán khu vực: mọi khu vực) */
function areaAllowed_(u, areaId) {
  var mine = userAreas_(u);
  return !mine.length || mine.indexOf(String(areaId || '')) >= 0;
}

/** Ghi trên máy ngoài khu vực phụ trách → AREA_FORBIDDEN (app chỉ hiện máy khu vực mình; máy chủ chặn cả khi gửi thẳng) */
function assertMachineArea_(ctx, mac) {
  if (!areaAllowed_(ctx.user, mac && mac.area_id)) throw validationError_([fieldError_('machine_id', 'AREA_FORBIDDEN')]);
}

/** Ghi trên đồng hồ ngoài khu vực phụ trách → AREA_FORBIDDEN (đồng hồ không có khu vực: chỉ người không gán khu vực) */
function assertMeterArea_(ctx, m) {
  if (!areaAllowed_(ctx.user, m && m.area_id)) throw validationError_([fieldError_('meter_id', 'AREA_FORBIDDEN')]);
}

/** Đọc dữ liệu một máy ngoài khu vực phụ trách (Bảng tháng, PDF) → FORBIDDEN */
function assertMachineAreaRead_(ctx, mac) {
  if (!areaAllowed_(ctx.user, mac && mac.area_id)) throw apiError_('FORBIDDEN');
}

// ===== 08_ops.js =====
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

// ===== 09_api.js =====
/* 09_api: doPost, doGet, điều phối action (cùng phong bì và quy trình như M&E) */

/** Bảng thao tác đã có mã. Action có trong registry mà chưa có ở đây → FEATURE_NOT_ENABLED. */
var HANDLERS_ = {
  'auth.login': function (req) { return authLogin_(req); },
  'auth.reauth': function (ctx) { return authReauth_(ctx); },
  'auth.logout': function (ctx) { return authLogout_(ctx); },
  'auth.logoutAll': function (ctx) { return authLogoutAll_(ctx); },
  'pin.change': function (ctx) { return pinChange_(ctx); },
  'account.view': function (ctx) { return accountView_(ctx); },
  'session.listOwn': function (ctx) { return sessionListOwn_(ctx); },
  'session.revokeOwn': function (ctx) { return sessionRevokeOwn_(ctx); },
  'system.getPublicState': function (req) { return publicState_(req); },
  'system.health': function () { return { app_id: APP_ID }; },
  'sync.bootstrap': function (ctx) { return syncBootstrap_(ctx); },
  'sync.changes': function (ctx) { return syncChanges_(ctx); },
  'sync.push': function (ctx) { return syncPush_(ctx); },
  'sync.pushMany': function (ctx) { return syncPushMany_(ctx); },
  'sync.getOperationStatus': function (ctx) { return syncOpStatus_(ctx); },
  'check.submit': function (ctx) { return checkSubmit_(ctx); },
  'check.month': function (ctx) { return checkMonth_(ctx); },
  'doc.upload': function (ctx) { return docUpload_(ctx); },
  'abnormal.resolve': function (ctx) { return abnormalResolve_(ctx); },
  'missed.reason': function (ctx) { return missedReason_(ctx); },
  'day.confirm': function (ctx) { return dayConfirm_(ctx); },
  'day.unconfirm': function (ctx) { return dayUnconfirm_(ctx); },
  'month.lock': function (ctx) { return monthLock_(ctx); },
  'month.unlock': function (ctx) { return monthUnlock_(ctx); },
  'template.edit': function (ctx) { return templateEdit_(ctx); },
  'template.archive': function (ctx) { return templateArchive_(ctx); },
  'template.isoList': function (ctx) { return templateIsoList_(ctx); },
  'template.isoSeed': function (ctx) { return templateIsoSeed_(ctx); },
  'template.formPdf': function (ctx) { return templateFormPdf_(ctx); },
  'template.formCodes': function (ctx) { return templateFormCodes_(ctx); },
  'template.isoUpdate': function (ctx) { return templateIsoUpdate_(ctx); },
  'template.pmApply': function (ctx) { return templatePmApply_(ctx); },
  'pm.report': function (ctx) { return pmReport_(ctx); },
  'pm.me': function (ctx) { return pmMe_(ctx); },
  'template.purgeInfo': function (ctx) { return templatePurgeInfo_(ctx); },
  'template.purge': function (ctx) { return templatePurge_(ctx); },
  'library.edit': function (ctx) { return libraryEdit_(ctx); },
  'assignment.edit': function (ctx) { return assignmentEdit_(ctx); },
  'assignment.add': function (ctx) { return assignmentAdd_(ctx); },
  'machine.sync': function (ctx) { return machineSyncAction_(ctx); },
  'i18n.suggest': function (ctx) { return i18nSuggest_(ctx); },
  'meter.edit': function (ctx) { return meterEdit_(ctx); },
  'reading.create': function (ctx) { return readingCreate_(ctx); },
  'reading.edit': function (ctx) { return readingEdit_(ctx); },
  'meter.view': function (ctx) { return meterView_(ctx); },
  'meter.summary': function (ctx) { return meterSummary_(ctx); },
  'meter.event.create': function (ctx) { return meterEventCreate_(ctx); },
  'meter.event.approve': function (ctx) { return meterEventApprove_(ctx); },
  'reading.bulk': function (ctx) { return readingBulk_(ctx); },
  'meter.importCheck': function (ctx) { return meterImportCheck_(ctx); },
  'meter.import': function (ctx) { return meterImport_(ctx); },
  'meter.report': function (ctx) { return meterReport_(ctx); },
  'meter.reportPdf': function (ctx) { return meterReportPdf_(ctx); },
  'meter.reportYear': function (ctx) { return meterReportYear_(ctx); },
  'meter.reportYearPdf': function (ctx) { return meterReportYearPdf_(ctx); },
  'meter.balanceAlerts': function (ctx) { return meterBalanceAlerts_(ctx); },
  'meter.balanceNote': function (ctx) { return meterBalanceNote_(ctx); },
  'report.pdf': function (ctx) { return reportPdfAction_(ctx); },
  'archive.view': function (ctx) { return archiveView_(ctx); },
  'archive.start': function (ctx) { return archiveStart_(ctx); },
  'archive.step': function (ctx) { return archiveStep_(ctx); },
  'dossier.start': function (ctx) { return dossierStart_(ctx); },
  'dossier.step': function (ctx) { return dossierStep_(ctx); },
  'dossier.finish': function (ctx) { return dossierFinish_(ctx); },
  'dossier.cancel': function (ctx) { return dossierCancel_(ctx); },
  'dossier.list': function (ctx) { return dossierList_(ctx); },
  'dossier.get': function (ctx) { return dossierGet_(ctx); },
  'report.logo.get': function (ctx) { return reportLogoGet_(ctx); },
  'report.logo.set': function (ctx) { return reportLogoSet_(ctx); },
  'settings.bg.get': function (req) { return uiBgGet_(req); },
  'feed.isoEvidence': function (req) { return feedIsoEvidence_(req); },
  'settings.bg.video': function (ctx) { return uiBgVideo_(ctx.req); },
  'settings.bg.set': function (ctx) { return uiBgSet_(ctx); },
  'user.pickList': function (ctx) { return userPickList_(ctx); },
  'user.view': function (ctx) { return userView_(ctx); },
  'user.create': function (ctx) { return userCreate_(ctx); },
  'user.setRole': function (ctx) { return userSetRole_(ctx); },
  'user.lock': function (ctx) { return userLock_(ctx); },
  'user.unlock': function (ctx) { return userUnlock_(ctx); },
  'user.resetPin': function (ctx) { return userResetPin_(ctx); },
  'user.revokeSessions': function (ctx) { return userRevokeSessions_(ctx); },
  'audit.own': function (ctx) { return auditOwn_(ctx); },
  'audit.view': function (ctx) { return auditView_(ctx); },
  'backup.view': function (ctx) { return backupView_(ctx); },
  'backup.run': function (ctx) { return backupRun_(ctx); },
  'settings.edit': function (ctx) { return settingsEdit_(ctx); },
  'system.status': function (ctx) { return systemStatus_(ctx); },
  'me.link.set': function (ctx) { return meLinkSet_(ctx); },
  'sample.seed': function (ctx) { return sampleSeedAction_(ctx); }
};

/** Action không cần phiên (feed.isoEvidence: máy chủ app ISO gọi, khóa bằng mã kết nối FEED_KEY_ISO) */
var PUBLIC_ACTIONS_ = { 'auth.login': 1, 'system.getPublicState': 1, 'system.health': 1, 'settings.bg.get': 1, 'feed.isoEvidence': 1 };

/** Action được chạy khi bảo trì */
var MAINTENANCE_ALLOW_ = { 'system.health': 1, 'system.getPublicState': 1, 'auth.logout': 1, 'settings.bg.get': 1 };

function doPost(e) {
  var t0 = Date.now();
  var res;
  propsReset_(true);
  try {
    var body = e && e.postData ? e.postData.contents : '';
    var req;
    try { req = JSON.parse(body); } catch (err) { req = null; }
    if (!req || typeof req !== 'object' || Array.isArray(req)) {
      res = envelope_({}, { ok: false, code: 'VALIDATION_ERROR', errors: [fieldError_('body', 'INVALID_VALUE')] });
    } else {
      res = apiDispatch_(req);
    }
  } catch (err2) {
    res = internalError_({}, err2);
  } finally {
    propsReset_(false);
  }
  res.server_ms = Date.now() - t0;
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  var out;
  if (p.action === 'system.health') {
    out = { ok: true, code: 'OK', api_contract_version: API_CONTRACT_VERSION, app_id: APP_ID, server_time: isoVN_(now_()) };
  } else {
    // via:'GET' giúp app nhận ra một POST đã bị chuyển thành GET trên đường đi (bài học PoC của M&E)
    out = { ok: false, code: 'NOT_FOUND', via: 'GET', api_contract_version: API_CONTRACT_VERSION, app_id: APP_ID, server_time: isoVN_(now_()) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function publicState_(req) {
  var props = sysProps_();
  return {
    app_id: APP_ID, api_contract_version: API_CONTRACT_VERSION, server_version: SERVER_VERSION,
    maintenance_mode: props.maintenance_mode, env: props.env, min_client_version: setting_('min_client_version'),
    ready: !!prop_('BUSINESS_SPREADSHEET_ID'),
    bg: bgRevsSafe_()
  };
}

/** Phiên bản ảnh nền (màn đăng nhập) — máy chủ chưa cài xong thì {} */
function bgRevsSafe_() {
  try { return prop_('BUSINESS_SPREADSHEET_ID') ? uiBgRevs_() : {}; } catch (e) { return {}; }
}

/** Phong bì phản hồi chuẩn */
function envelope_(req, r) {
  var props;
  try { props = sysProps_(); } catch (e) { props = { dataset_epoch: '', maintenance_mode: false }; }
  var pair = MSG[r.code] || MSG.INTERNAL_ERROR;
  if (r.code === 'AUTH_REQUIRED' && r.data && (r.data.reason === 'REVOKED' || r.data.reason === 'AUTH_VERSION')) pair = MSG.AUTH_REQUIRED_REVOKED;
  pair = fmtMsg_(pair, r.msgVars);
  return {
    ok: !!r.ok, code: r.code, message_vi: pair[0], message_zh: pair[1],
    data: r.data === undefined ? null : r.data,
    api_contract_version: API_CONTRACT_VERSION, dataset_epoch: props.dataset_epoch || '',
    maintenance_mode: !!props.maintenance_mode,
    operation_id: req && req.operation_id ? String(req.operation_id) : null,
    state: r.state || null, record_version: r.record_version === undefined ? null : r.record_version,
    sync_cursor: r.sync_cursor || null, server_time: isoVN_(now_()), errors: r.errors || []
  };
}

function internalError_(req, err) {
  var id = uuid_();
  console.error('INTERNAL_ERROR ' + id + ' ' + (req && req.action) + ' ' + (err && err.stack ? err.stack : err));
  // Chi tiết ngắn cho người dùng chụp gửi (không cần mở nhật ký Apps Script) — chỉ thông điệp lỗi, không có dữ liệu; link và mã tệp che đi
  // (lời lỗi của Google hay chèn vào, mà người chưa đăng nhập cũng nhận được phản hồi này)
  var detail = hideIds_(String(err && err.message ? err.message : err || '').replace(/\s+/g, ' ')).slice(0, 200);
  return envelope_(req, { ok: false, code: 'INTERNAL_ERROR', data: { error_id: id, detail: detail } });
}

function errorToResponse_(req, e) {
  if (e && e.apiCode) {
    return envelope_(req, { ok: false, code: e.apiCode, data: e.apiData, errors: e.apiErrors, msgVars: e.msgVars });
  }
  return internalError_(req, e);
}

/** Điều phối một request (đã parse JSON). Luôn trả object phản hồi. */
function apiDispatch_(req) {
  try {
    return dispatchInner_(req, false);
  } catch (e) {
    return errorToResponse_(req, e);
  }
}

/**
 * auth.login {with_bootstrap: true}: kèm trang đầu của sync.bootstrap để app vào được sau một lượt gọi thay vì hai.
 * Lỗi phần dữ liệu không làm hỏng đăng nhập (app tự gọi sync.bootstrap như cũ).
 */
function loginWithBootstrap_(req, data) {
  var out = JSON.parse(JSON.stringify(data));
  try {
    var inner = {
      api_contract_version: req.api_contract_version, action: 'sync.bootstrap', payload: { budget_ms: 6000, pack: !!req.payload.pack }, token: data.token,
      dataset_epoch: sysProps_().dataset_epoch, device_id: req.device_id, app_version: req.app_version
    };
    var env = dispatchInner_(inner, false);
    if (env && env.ok && env.data) out.bootstrap = env.data;
  } catch (e) { /* app tự gọi sync.bootstrap */ }
  return out;
}

function dispatchInner_(req, viaPush) {
  if (typeof req.action !== 'string' || typeof req.payload !== 'object' || req.payload === null || Array.isArray(req.payload)) {
    throw validationError_([fieldError_('action', 'REQUIRED')]);
  }
  if (req.api_contract_version !== API_CONTRACT_VERSION) throw apiError_('CLIENT_UPDATE_REQUIRED');
  var def = own_(ACTION_REGISTRY, req.action);
  if (!def) throw apiError_('FORBIDDEN');
  if (!HANDLERS_[req.action]) throw apiError_('FEATURE_NOT_ENABLED');
  if (req.action !== 'system.health' && req.action !== 'system.getPublicState') {
    // feed.isoEvidence do máy chủ ISO gọi (app_version là phiên bản máy chủ ISO): không theo phiên bản app Checksheet tối thiểu
    if (req.action !== 'feed.isoEvidence' && cmpAppVersion_(req.app_version, setting_('min_client_version')) < 0) throw apiError_('CLIENT_UPDATE_REQUIRED');
    if (!isUuidV4_(req.device_id)) throw validationError_([fieldError_('device_id', 'ID_INVALID')]);
  }
  if (sysProps_().maintenance_mode && !MAINTENANCE_ALLOW_[req.action]) throw apiError_('SYSTEM_MAINTENANCE');
  if (PUBLIC_ACTIONS_[req.action]) {
    if (!prop_('BUSINESS_SPREADSHEET_ID') && req.action !== 'system.health' && req.action !== 'system.getPublicState') throw apiError_('SYSTEM_NOT_READY');
    var pub = HANDLERS_[req.action](req);
    if (req.action === 'auth.login' && req.payload.with_bootstrap && pub && pub.session_kind === 'FULL') pub = loginWithBootstrap_(req, pub);
    return envelope_(req, { ok: true, code: 'OK', data: pub });
  }
  var ctx = requireSession_(req, req.action);
  if (def.write && !isUuidV4_(req.operation_id)) throw validationError_([fieldError_('operation_id', 'ID_INVALID')]);
  ctx.auth = authorize_(ctx, req.action);
  // Hỏi lại PIN sau khi đã biết người dùng có quyền (không hỏi PIN người không có quyền)
  if (def.net === 'pin' && !verifyReauth_(ctx, req.reauth_token)) throw apiError_('REAUTH_REQUIRED');
  ctx.viaPush = !!viaPush;
  var out = HANDLERS_[req.action](ctx);
  if (out && out.__envelope) return out.__envelope; // sync.push: phản hồi giống action gốc
  var env = out && out.state === 'COMMITTED' && out.ok ? envelope_(req, out)
    : envelope_(req, { ok: true, code: 'OK', data: out, sync_cursor: out && out.sync_cursor ? String(out.sync_cursor) : null });
  if (def.write && !viaPush && env.ok && req.changes_since !== undefined && req.changes_since !== null) attachChanges_(ctx, req, env);
  return env;
}

/**
 * Ghi xong (COMMITTED): kèm luôn thay đổi từ cursor của app (như sync.changes) → app không phải gọi thêm một lượt sau mỗi lần lưu.
 */
function attachChanges_(ctx, req, env) {
  var since = Number(req.changes_since);
  if (!(since >= 0)) return;
  try {
    var c2 = Object.create(ctx);
    c2.req = { action: 'sync.changes', payload: { cursor: since, limit: 500, pack: !!req.changes_pack }, device_id: req.device_id };
    env.changes = syncChanges_(c2);
  } catch (e) { /* app tự gọi sync.changes */ }
}

// ===== 10_machines.js =====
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

// ===== 11_library.js =====
/* 11_library: thư viện hạng mục kiểm tra (có sẵn ~30 hạng mục, Trưởng bộ phận/Quản trị thêm, sửa) và kiểm tra tiêu chuẩn
 * dùng chung cho hạng mục trong mẫu. Tiêu chuẩn mặc định chỉ là ví dụ: từng mẫu/máy đặt theo tài liệu nhà sản xuất. */

var LV_CHOICES_ = [
  { code: 'LOW', vi: 'Thấp', zh: '偏低', result: 'FAIL' },
  { code: 'NORMAL', vi: 'Bình thường', zh: '正常', result: 'OK' },
  { code: 'HIGH', vi: 'Cao', zh: '偏高', result: 'WARN' }
];

/** [nhóm, tên Việt, tên Trung, kiểu nhập, đơn vị, kiểu tiêu chuẩn, min, max, chú ý dưới, chú ý trên, thêm] */
var LIBRARY_SEED_ = [
  ['TEMP', 'Nhiệt độ dầu', '油温', 'NUMBER', '°C', 'RANGE', 30, 60, null, 55],
  ['TEMP', 'Nhiệt độ khí xả', '排气温度', 'NUMBER', '°C', 'MAX', null, 100, null, 95],
  ['TEMP', 'Nhiệt độ vòng bi', '轴承温度', 'NUMBER', '°C', 'MAX', null, 80, null, 70],
  ['TEMP', 'Nhiệt độ động cơ', '电机温度', 'NUMBER', '°C', 'MAX', null, 90, null, 80],
  ['TEMP', 'Nhiệt độ nước làm mát vào', '冷却水进水温度', 'NUMBER', '°C', 'RANGE', 25, 32, null, null],
  ['TEMP', 'Nhiệt độ nước làm mát ra', '冷却水出水温度', 'NUMBER', '°C', 'RANGE', 25, 32, null, null],
  ['TEMP', 'Nhiệt độ tủ điện', '电柜温度', 'NUMBER', '°C', 'MAX', null, 40, null, 35],
  ['TEMP', 'Nhiệt độ phòng', '室温', 'NUMBER', '°C', 'MAX', null, 35, null, null],
  ['PRESS', 'Áp suất khí nén', '压缩空气压力', 'NUMBER', 'bar', 'RANGE', 6, 8, 6.2, 7.8],
  ['PRESS', 'Áp suất dầu', '油压', 'NUMBER', 'MPa', 'RANGE', 0.3, 0.5, null, null],
  ['PRESS', 'Áp suất nước', '水压', 'NUMBER', 'bar', 'MIN', 2, null, 2.2, null],
  ['PRESS', 'Chênh áp lọc', '过滤器压差', 'NUMBER', 'bar', 'MAX', null, 0.7, null, 0.6],
  ['PRESS', 'Áp cao gas lạnh', '制冷剂高压', 'NUMBER', 'bar', 'NONE', null, null, null, null],
  ['PRESS', 'Áp thấp gas lạnh', '制冷剂低压', 'NUMBER', 'bar', 'NONE', null, null, null, null],
  ['ELEC', 'Điện áp', '电压', 'NUMBER', 'V', 'TOL', null, null, null, null, { nominal: 380, tol: 5 }],
  ['ELEC', 'Dòng điện 3 pha', '三相电流', 'THREE_PHASE', 'A', 'MAX', null, 50, null, null, { extra: { imb_max: 10, imb_warn: 8 } }],
  ['ELEC', 'Hệ số công suất', '功率因数', 'NUMBER', '', 'MIN', 0.9, null, null, null],
  ['ELEC', 'Điện trở cách điện', '绝缘电阻', 'NUMBER', 'MΩ', 'MIN', 1, null, null, null],
  ['ELEC', 'Tần số', '频率', 'NUMBER', 'Hz', 'RANGE', 49.5, 50.5, null, null],
  ['MECH', 'Độ rung', '振动', 'NUMBER', 'mm/s', 'MAX', null, 4.5, null, 3.5],
  ['MECH', 'Tiếng ồn', '噪音', 'NUMBER', 'dB', 'MAX', null, 85, null, null],
  ['MECH', 'Tốc độ quay', '转速', 'NUMBER', 'rpm', 'NONE', null, null, null, null],
  ['MECH', 'Dây đai', '皮带', 'PASS_FAIL', '', 'NONE', null, null, null, null, { text: ['Căng đều, không nứt', '张紧均匀，无裂纹'] }],
  ['LEVEL', 'Mức dầu', '油位', 'CHOICE', '', 'NONE', null, null, null, null, { choices: LV_CHOICES_, text: ['Giữa vạch Min – Max', '在 Min – Max 刻度之间'] }],
  ['LEVEL', 'Mức nước', '水位', 'CHOICE', '', 'NONE', null, null, null, null, { choices: LV_CHOICES_ }],
  ['LEVEL', 'Lưu lượng', '流量', 'NUMBER', 'm³/h', 'NONE', null, null, null, null],
  ['QUALITY', 'Điểm sương khí nén', '压缩空气露点', 'NUMBER', '°C', 'MAX', null, 3, null, null],
  ['QUALITY', 'pH nước', '水的pH值', 'NUMBER', '', 'RANGE', 6.5, 8.5, null, null],
  ['QUALITY', 'Độ dẫn điện của nước', '水的电导率', 'NUMBER', 'µS/cm', 'NONE', null, null, null, null],
  ['VISUAL', 'Rò rỉ dầu, khí, nước', '漏油/漏气/漏水', 'PASS_FAIL', '', 'NONE', null, null, null, null, { text: ['Không rò rỉ', '无泄漏'] }],
  ['VISUAL', 'Vệ sinh máy', '设备清洁', 'PASS_FAIL', '', 'NONE', null, null, null, null, { text: ['Sạch, không bụi bẩn, không vật lạ', '清洁，无灰尘，无异物'] }],
  ['VISUAL', 'Bu lông, che chắn an toàn', '螺栓、安全防护罩', 'PASS_FAIL', '', 'NONE', null, null, null, null, { text: ['Chặt, đủ che chắn', '紧固，防护齐全'] }],
  ['VISUAL', 'Đèn báo, nút dừng khẩn', '指示灯、急停按钮', 'PASS_FAIL', '', 'NONE', null, null, null, null, { text: ['Hoạt động bình thường', '功能正常'] }],
  ['OTHER', 'Ghi chú khác', '其他备注', 'TEXT', '', 'NONE', null, null, null, null]
];

function librarySeedRows_() {
  var nowIso = isoVN_(now_());
  return LIBRARY_SEED_.map(function (r, i) {
    var x = r[10] || {};
    var row = {
      item_id: 'LIB-' + ('00' + (i + 1)).slice(-3), group_key: r[0], name_vi: r[1], name_zh: r[2], input_type: r[3], unit: r[4],
      std_type: r[5], std_min: r[6], std_max: r[7], std_nominal: x.nominal === undefined ? null : x.nominal,
      std_tol_pct: x.tol === undefined ? null : x.tol, warn_lo: r[8], warn_hi: r[9], choices_json: x.choices || null,
      extra_json: x.extra || null, std_text_vi: x.text ? x.text[0] : '', std_text_zh: x.text ? x.text[1] : '', how_vi: '', how_zh: '',
      sort_order: i + 1, active: true, builtin: true,
      i18n_meta: { name: { src: 'vi', state: 'HUMAN', at: nowIso } }
    };
    return cNewSystem_(row);
  });
}

/** Nạp thư viện có sẵn còn thiếu (setup, migrateSchema) — không ghi đè hạng mục đã sửa */
function seedLibrary_() {
  var have = {};
  readRows_('LibraryItems').forEach(function (r) { have[r.item_id] = true; });
  var add = librarySeedRows_().filter(function (r) { return !have[r.item_id]; });
  if (add.length) systemWrite_(add.map(function (r) { return { sheet: 'LibraryItems', mode: 'insert', row: r }; }));
  return add.length;
}

/* ---------------- Kiểm tra hạng mục (thư viện và mẫu) ---------------- */

var CHOICE_CODE_RE_ = /^[A-Z0-9_]{1,20}$/;

function numField_(errs, prefix, name, v, required) {
  if (v === null || v === undefined || v === '') {
    if (required) errs.push(fieldError_(prefix + name, 'REQUIRED'));
    return null;
  }
  var n = Number(v);
  if (!isFinite(n)) { errs.push(fieldError_(prefix + name, 'INVALID_VALUE')); return null; }
  return n;
}

/**
 * Chuẩn hóa phần tiêu chuẩn của một hạng mục; lỗi ghi vào errs (field có tiền tố, vd "items.3.std_min").
 * Trả object các trường STD (chưa gồm tên/cách kiểm song ngữ — phần đó qua applyTranslations_).
 */
function normStd_(p, errs, prefix) {
  prefix = prefix || '';
  var it = {};
  it.input_type = INPUT_TYPES_.indexOf(p.input_type) >= 0 ? p.input_type : null;
  if (!it.input_type) errs.push(fieldError_(prefix + 'input_type', 'INVALID_VALUE'));
  it.group_key = ITEM_GROUPS_.indexOf(p.group_key) >= 0 ? p.group_key : 'OTHER';
  it.unit = trimStr_(p.unit).slice(0, 20);
  it.std_type = 'NONE';
  it.std_min = null; it.std_max = null; it.std_nominal = null; it.std_tol_pct = null; it.warn_lo = null; it.warn_hi = null;
  it.choices_json = null; it.extra_json = null;
  if (it.input_type === 'NUMBER' || it.input_type === 'THREE_PHASE') {
    it.std_type = STD_TYPES_.indexOf(p.std_type) >= 0 ? p.std_type : 'NONE';
    if (it.std_type === 'RANGE') {
      it.std_min = numField_(errs, prefix, 'std_min', p.std_min, true);
      it.std_max = numField_(errs, prefix, 'std_max', p.std_max, true);
      if (it.std_min !== null && it.std_max !== null && !(it.std_min < it.std_max)) errs.push(fieldError_(prefix + 'std_max', 'STD_INVALID'));
    } else if (it.std_type === 'MAX') {
      it.std_max = numField_(errs, prefix, 'std_max', p.std_max, true);
    } else if (it.std_type === 'MIN') {
      it.std_min = numField_(errs, prefix, 'std_min', p.std_min, true);
    } else if (it.std_type === 'TOL') {
      it.std_nominal = numField_(errs, prefix, 'std_nominal', p.std_nominal, true);
      it.std_tol_pct = numField_(errs, prefix, 'std_tol_pct', p.std_tol_pct, true);
      if (it.std_tol_pct !== null && !(it.std_tol_pct > 0 && it.std_tol_pct < 100)) errs.push(fieldError_(prefix + 'std_tol_pct', 'INVALID_VALUE'));
    }
    it.warn_lo = numField_(errs, prefix, 'warn_lo', p.warn_lo, false);
    it.warn_hi = numField_(errs, prefix, 'warn_hi', p.warn_hi, false);
    if (it.input_type === 'THREE_PHASE') {
      var ex = p.extra_json || {};
      var imbMax = numField_(errs, prefix, 'imb_max', ex.imb_max, false);
      var imbWarn = numField_(errs, prefix, 'imb_warn', ex.imb_warn, false);
      if (imbMax !== null && !(imbMax > 0 && imbMax < 100)) errs.push(fieldError_(prefix + 'imb_max', 'INVALID_VALUE'));
      it.extra_json = { imb_max: imbMax === null ? 10 : imbMax };
      if (imbWarn !== null) it.extra_json.imb_warn = imbWarn;
    }
    // Không đặt nhưng mỗi máy phải đặt số theo nhãn máy (dòng định mức, áp suất thiết kế…): màn kiểm hiện "Chưa đặt tiêu chuẩn"
    if (it.std_type === 'NONE' && p.extra_json && p.extra_json.need_std === true) it.extra_json = Object.assign(it.extra_json || {}, { need_std: true });
  } else if (it.input_type === 'CHOICE') {
    var cs = Array.isArray(p.choices_json) ? p.choices_json : [];
    var seen = {}, okN = 0, bad = cs.length < 2 || cs.length > 8;
    var out = cs.map(function (c) {
      c = c || {};
      var code = trimStr_(c.code).toUpperCase();
      var vi = trimStr_(c.vi).slice(0, 60), zh = trimStr_(c.zh).slice(0, 60);
      var res = CHOICE_RESULTS_.indexOf(c.result) >= 0 ? c.result : 'OK';
      if (!CHOICE_CODE_RE_.test(code) || seen[code] || (!vi && !zh)) bad = true;
      seen[code] = true;
      if (res === 'OK') okN++;
      // Ký hiệu ghi biểu (d1.11, vd ✓ ✗ △ ○ ● B): hiện trên nút chọn, Bảng tháng, PDF; không có thì không thêm khóa (giữ chữ ký hạng mục cũ)
      var sym = trimStr_(c.sym).slice(0, 3);
      var o = { code: code, vi: vi, zh: zh, result: res };
      if (sym) o.sym = sym;
      return o;
    });
    if (bad || !okN) errs.push(fieldError_(prefix + 'choices_json', 'CHOICES_REQUIRED'));
    it.choices_json = out;
  }
  return it;
}

/* ---------------- library.edit ---------------- */

var LIB_I18N_ = ['name', 'std_text', 'how'];

/**
 * library.edit {item_id, group_key, name_vi|name_zh, input_type, unit, std_*, warn_*, choices_json, extra_json, std_text_*, how_*,
 *   sort_order, active}. Hạng mục mới: item_id là UUID do app tạo, expected_version 0.
 */
function libraryEdit_(ctx) {
  var p = ctx.req.payload || {};
  var id = p.item_id;
  var cur = id ? findOne_('LibraryItems', 'item_id', id) : null;
  if (!cur && !isUuidV4_(id)) throw validationError_([fieldError_('item_id', 'ID_INVALID')]);
  var errs = [];
  var std = normStd_(p, errs, '');
  requireOneLang_(errs, p, cur, 'name');
  if (errs.length) throw validationError_(errs);
  var tr = applyTranslations_('LibraryItems', LIB_I18N_, p, cur);
  return executeWrite_(ctx, {
    entity_type: 'LIBRARY_ITEM', entity_id: id,
    build: function () {
      var now = cur ? findOne_('LibraryItems', 'item_id', id) : null;
      if (cur && !now) throw apiError_('NOT_FOUND');
      if (now) assertVersion_(ctx, now, 'LIBRARY_ITEM', 'LibraryItems');
      if (!now && findRowNums_('LibraryItems', 'item_id', id).length) throw validationError_([fieldError_('item_id', 'ID_EXISTS')]);
      var row = Object.assign({}, now || {}, std, tr.values, { item_id: id, i18n_meta: tr.meta });
      delete row.__row;
      row.sort_order = p.sort_order !== undefined && isFinite(Number(p.sort_order)) ? Number(p.sort_order) : (now ? now.sort_order : 999);
      row.active = p.active === undefined ? (now ? now.active : true) : !!p.active;
      if (!now) { row.builtin = false; cNew_(ctx, row); } else cUpdate_(ctx, row);
      return {
        writes: [{ sheet: 'LibraryItems', mode: now ? 'update' : 'insert', row: row }],
        result: { item: projectRow_(ctx, row), record_version: row.record_version },
        record_version: row.record_version,
        audit: { entity_type: 'LIBRARY_ITEM', entity_id: id, before_json: now ? { name_vi: now.name_vi, std_type: now.std_type } : null, after_json: { name_vi: row.name_vi, std_type: row.std_type, active: row.active } }
      };
    }
  });
}

// ===== 12_docs.js =====
/* 12_docs: ảnh của lượt kiểm (mục Không đạt) trên Drive, "ai có link: xem" để app hiện bằng link ảnh (như ảnh hiện trường M&E) */

var DOC_MIME_ = {
  'image/jpeg': { magic: [0xFF, 0xD8, 0xFF], ext: 'jpg' },
  'image/png': { magic: [0x89, 0x50, 0x4E, 0x47], ext: 'png' }
};

function magicOk_(bytes, mime) {
  var m = own_(DOC_MIME_, mime);
  if (!m) return false;
  for (var i = 0; i < m.magic.length; i++) if (u8_(bytes[i]) !== m.magic[i]) return false;
  return true;
}

function appFolder_() {
  var id = prop_('DRIVE_ROOT_FOLDER_ID');
  if (!id) throw apiError_('SYSTEM_NOT_READY');
  return DriveApp.getFolderById(id);
}

function trashQuietly_(f) {
  if (!f) return;
  try { f.setTrashed(true); } catch (e) { /* bỏ qua */ }
}

/**
 * doc.upload {document_id, entity_type: RUN | ABNORMAL | READING, entity_id, item_key?, kind: PHOTO_CHECK (lượt kiểm) | PHOTO_METER (chỉ số
 * đồng hồ), mime_type, content_b64, thumb_b64}. Chạy được từ hàng chờ offline (đi sau lượt kiểm / chỉ số cùng mã).
 * Người kiểm của lượt, người đọc của chỉ số, hoặc cấp ≥ 3 thuộc khu vực.
 */
function docUpload_(ctx) {
  var p = ctx.req.payload || {};
  var errs = [];
  if (!isUuidV4_(p.document_id)) errs.push(fieldError_('document_id', 'ID_INVALID'));
  var et = own_(DOC_ENTITY_SHEETS_, p.entity_type);
  if (!et) errs.push(fieldError_('entity_type', 'INVALID_VALUE'));
  if (!isUuidV4_(p.entity_id)) errs.push(fieldError_('entity_id', 'ID_INVALID'));
  if (!et || p.kind !== et.kind) errs.push(fieldError_('kind', 'INVALID_VALUE'));
  if (!own_(DOC_MIME_, p.mime_type)) errs.push(fieldError_('mime_type', 'FILE_TYPE'));
  if (typeof p.content_b64 !== 'string' || !p.content_b64) errs.push(fieldError_('content_b64', 'REQUIRED'));
  if (Number(ctx.req.expected_version || 0) !== 0) errs.push(fieldError_('expected_version', 'INVALID_VALUE'));
  if (errs.length) throw validationError_(errs);
  if (p.entity_type === 'READING') assertMeterReady_();
  var entity = findOne_(et.sheet, et.key, p.entity_id);
  if (!entity || entity.archived_at) throw validationError_([fieldError_('entity_id', 'NOT_FOUND')]);
  var owner = entity.checked_by || entity.reported_by || entity.reading_user_id;
  if (owner !== ctx.user.user_id && Number(ctx.user.role_level) < 3) throw apiError_('FORBIDDEN');
  if (owner !== ctx.user.user_id) {
    if (p.entity_type === 'READING') assertMeterArea_(ctx, findOne_('Meters', 'meter_id', entity.meter_id));
    else assertMachineArea_(ctx, findOne_('Machines', 'machine_id', entity.machine_id));
  }

  // Đã có thao tác này → không tạo thêm file
  var ex = findOne_('Operations', 'operation_id', ctx.req.operation_id);
  var saved = findRowNums_('Documents', 'document_id', p.document_id).length > 0;
  // (lần trước đứt trước khi ghi dòng ảnh → đi tiếp: tạo tệp mới, executeWrite_ bỏ thao tác dở và ghi lại từ đầu)
  if (ex && (saved || ex.state !== 'PREPARED')) {
    var prev = withWriteLock_(function () { return existingOpResponse_(ctx, ex, payloadHash_(ctx)); });
    if (prev) return prev;
  }
  if (saved) throw validationError_([fieldError_('document_id', 'ID_EXISTS')]);

  var bytes = b64d_(p.content_b64);
  if (bytes.length > setting_('doc_max_bytes')) throw validationError_([fieldError_('content_b64', 'FILE_TOO_LARGE')]);
  if (!magicOk_(bytes, p.mime_type)) throw validationError_([fieldError_('mime_type', 'FILE_TYPE')]);
  var thumbBytes = null;
  if (typeof p.thumb_b64 === 'string' && p.thumb_b64) {
    thumbBytes = b64d_(p.thumb_b64);
    if (thumbBytes.length > 2000000 || !magicOk_(thumbBytes, 'image/jpeg')) throw validationError_([fieldError_('thumb_b64', 'FILE_TYPE')]);
  }
  // Drive: ngoài khóa ghi
  var folder = appFolder_();
  var file = folder.createFile(Utilities.newBlob(bytes, p.mime_type, p.document_id + '.' + DOC_MIME_[p.mime_type].ext));
  var thumb = thumbBytes ? folder.createFile(Utilities.newBlob(thumbBytes, 'image/jpeg', p.document_id + '_thumb.jpg')) : null;
  var sharing = 'NOT_SHARED', sharingErr = '';
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    if (thumb) thumb.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    sharing = 'LINK_SHARED';
  } catch (e) {
    sharing = 'FAILED'; sharingErr = String(e && e.message || e).slice(0, 80);
  }
  var nowIso = isoVN_(now_());
  var res;
  try {
    res = executeWrite_(ctx, {
      entity_type: 'DOCUMENT', entity_id: p.document_id,
      build: function () {
        if (findRowNums_('Documents', 'document_id', p.document_id).length) throw validationError_([fieldError_('document_id', 'ID_EXISTS')]);
        var row = cNew_(ctx, {
          document_id: p.document_id, entity_type: p.entity_type, entity_id: p.entity_id,
          parent_run_id: p.entity_type === 'RUN' ? p.entity_id : (entity.run_id || ''), kind: p.kind, drive_file_id: file.getId(),
          mime_type: p.mime_type, access_scope: 'LINK_VIEW', active: true, managed_folder_id: folder.getId(), owned_by_app: true,
          drive_sharing_state: sharing, sharing_updated_at: nowIso, sharing_error_code: sharingErr, size_bytes: bytes.length,
          thumb_drive_file_id: thumb ? thumb.getId() : '', item_key: trimStr_(p.item_key).slice(0, 60)
        });
        return {
          writes: [{ sheet: 'Documents', mode: 'insert', row: row }],
          result: { document_id: p.document_id, record_version: 1, record: projectDoc_(ctx, row) },
          record_version: 1,
          audit: { entity_type: 'DOCUMENT', entity_id: p.document_id, before_json: null, after_json: { kind: p.kind, entity_type: p.entity_type, entity_id: p.entity_id, size_bytes: bytes.length } }
        };
      }
    });
  } catch (e) {
    // Dòng ảnh đã ghi (đứt ở bước sau) thì giữ tệp: gửi lại sẽ dùng chính tệp này; không kiểm được cũng giữ
    var keep = true;
    try { keep = findRowNums_('Documents', 'drive_file_id', file.getId()).length > 0; } catch (e2) { /* giữ tệp */ }
    if (!keep) { trashQuietly_(file); trashQuietly_(thumb); }
    throw e;
  }
  if (res.code === 'DUPLICATE_OPERATION') { trashQuietly_(file); trashQuietly_(thumb); }
  return res;
}

/** Bỏ ID thư mục; ảnh chưa chia sẻ được thì không gửi ID tệp */
function projectDoc_(ctx, d) {
  var o = projectRow_(ctx, d);
  delete o.managed_folder_id;
  if (d.drive_sharing_state !== 'LINK_SHARED') { delete o.drive_file_id; delete o.thumb_drive_file_id; }
  return o;
}

// ===== 13_sync.js =====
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

// ===== 14_templates.js =====
/* 14_templates: mẫu checksheet có phiên bản. Sửa hạng mục = phiên bản mới (đủ các dòng); lượt kiểm cũ giữ tiêu chuẩn lúc kiểm
 * (results_json), nên sửa mẫu không làm sai số liệu các tháng trước. item_key giữ nguyên qua phiên bản. */

var TPL_ITEM_SIG_ = ['item_key', 'group_key', 'name_vi', 'name_zh', 'input_type', 'unit', 'std_type', 'std_min', 'std_max', 'std_nominal',
  'std_tol_pct', 'warn_lo', 'warn_hi', 'choices_json', 'extra_json', 'std_text_vi', 'std_text_zh', 'how_vi', 'how_zh', 'required',
  'photo_on_fail', 'library_item_id', 'cycle'];
var TPL_ITEM_I18N_ = ['name', 'std_text', 'how'];
var MAX_TEMPLATE_ITEMS_ = 60;

/** Các dòng hạng mục của một phiên bản, theo thứ tự */
function templateItems_(templateId, revision, rows) {
  return (rows || findAll_('TemplateItems', 'template_id', templateId)).filter(function (r) {
    return r.template_id === templateId && Number(r.revision) === Number(revision) && !r.archived_at;
  }).sort(function (a, b) { return (a.step_no || 0) - (b.step_no || 0); });
}

function itemSig_(it) {
  return stableStringify_(TPL_ITEM_SIG_.map(function (f) {
    var v = it[f];
    if (v === undefined || v === '') v = null;
    if (f === 'required' || f === 'photo_on_fail') v = !!v;
    return v;
  }));
}

/** Ca của mẫu: chuỗi "1,3" từ mảng hoặc chuỗi; chỉ số ca đang có trong Settings */
function normShifts_(v) {
  var have = shiftsCfg_().map(function (s) { return String(s.no); });
  var list = (Array.isArray(v) ? v : String(v || '').split(',')).map(function (x) { return String(x).trim(); })
    .filter(function (x, i, a) { return have.indexOf(x) >= 0 && a.indexOf(x) === i; });
  list.sort();
  return list.join(',');
}

/** Đã chạy migrateSchema 1.3.0 (d1.11): Templates có off_days, plan_json; TemplateItems có cycle */
function formMigrated_() {
  return hdr_('Templates').cols.indexOf('off_days') >= 0 && hdr_('TemplateItems').cols.indexOf('cycle') >= 0;
}

/** Tần suất ghi trong khóa kỳ: 2026-12-21#1 → SHIFT, 2026-12-21 → DAY, 2026-W52 → WEEK, 2026-12 → MONTH */
function periodFreq_(key) {
  var k = String(key || '');
  return /#/.test(k) ? 'SHIFT' : /^\d{4}-W\d{2}$/.test(k) ? 'WEEK' : /^\d{4}-\d{2}-\d{2}$/.test(k) ? 'DAY' : /^\d{4}-\d{2}$/.test(k) ? 'MONTH' : '';
}

/**
 * Biểu đã có lượt kiểm hoặc lý do bỏ sót ghi theo tần suất freq? Đổi tần suất lúc đó thì các kỳ cũ không khớp cột nào của Bảng tháng, PDF
 * → số liệu cũ biến mất khỏi báo cáo (d1.46: không cho đổi, tạo biểu mới). Chỉ xét kỳ theo tần suất đang dùng nên biểu lỡ đổi trước đây
 * vẫn đổi lại được.
 */
function tplFreqUsed_(templateId, freq) {
  return ['Runs', 'MissedReasons'].some(function (sh) {
    return readCols_(sh, ['template_id', 'period_key', 'archived_at']).some(function (r) {
      return r.template_id === templateId && !r.archived_at && periodFreq_(r.period_key) === freq;
    });
  });
}

/**
 * template.edit {template_id, name_vi|name_zh, frequency, shifts, note_vi|note_zh, form_code, off_days, items:[…]} (expected_version khi sửa)
 * off_days (d1.11): mẫu theo ca/ngày nghỉ theo lịch công ty; không gửi = giữ. Hạng mục có cycle (chu kỳ in trên biểu); không gửi = giữ.
 * Mẫu mới: template_id là UUID do app tạo. Hạng mục: item_key có sẵn (giữ khi sửa) hoặc để trống (hạng mục mới).
 */
function templateEdit_(ctx) {
  var p = ctx.req.payload || {};
  var id = p.template_id;
  var cur = id ? findOne_('Templates', 'template_id', id) : null;
  if (!cur && !isUuidV4_(id)) throw validationError_([fieldError_('template_id', 'ID_INVALID')]);
  var errs = [];
  requireOneLang_(errs, p, cur, 'name');
  var freq = p.frequency !== undefined ? p.frequency : (cur ? cur.frequency : null);
  if (FREQUENCIES_.indexOf(freq) < 0) errs.push(fieldError_('frequency', 'INVALID_VALUE'));
  var shifts = freq === 'SHIFT' ? normShifts_(p.shifts !== undefined ? p.shifts : (cur ? cur.shifts : '')) : '';
  if (freq === 'SHIFT' && !shifts) errs.push(fieldError_('shifts', 'SHIFTS_REQUIRED'));
  // Mã biểu mẫu ISO in trên PDF (vd. BM-CĐ-07-02); không gửi = giữ nguyên
  var formCode = p.form_code !== undefined ? trimStr_(p.form_code) : null;
  if (formCode && formCode.length > 40) errs.push(fieldError_('form_code', 'FORM_CODE_LONG'));
  var offDays = p.off_days !== undefined ? p.off_days === true : null;
  var migrated = formMigrated_();
  if (offDays === true && !migrated) errs.push(fieldError_('off_days', 'MIGRATE_REQUIRED'));
  var curItems = cur ? templateItems_(id, cur.revision) : [];
  var byKey = {};
  curItems.forEach(function (r) { byKey[r.item_key] = r; });
  var itemsIn = Array.isArray(p.items) ? p.items : null;
  if (!cur && !itemsIn) itemsIn = [];
  if (itemsIn && (!itemsIn.length || itemsIn.length > MAX_TEMPLATE_ITEMS_)) errs.push(fieldError_('items', 'ITEMS_REQUIRED'));
  var norm = null;
  if (itemsIn) {
    var keys = {};
    norm = itemsIn.map(function (x, i) {
      x = x || {};
      var pre = 'items.' + i + '.';
      var std = normStd_(x, errs, pre);
      var key = trimStr_(x.item_key);
      if (!key || keys[key]) key = uuid_();
      keys[key] = true;
      var old = byKey[key] || null;
      var tmpErrs = [];
      requireOneLang_(tmpErrs, x, null, 'name');
      tmpErrs.forEach(function (e) { e.field = pre + 'name'; errs.push(e); });
      return { x: x, std: std, key: key, old: old };
    });
  }
  // Lịch bảo dưỡng (d1.25): {v:1, items:{item_key:[ngày]}} chỉ cho hạng mục có chu kỳ; không gửi = giữ (bỏ lịch của hạng mục đã bỏ)
  var planIn = null;
  if (p.plan_json !== undefined) {
    if (!migrated) errs.push(fieldError_('plan_json', 'MIGRATE_REQUIRED'));
    var pmKeys = (norm ? norm.map(function (n) { return Object.assign({ item_key: n.key, cycle: n.x.cycle !== undefined ? trimStr_(n.x.cycle) : (n.old ? n.old.cycle : '') }); })
      : curItems).filter(isPmItem_).map(function (it) { return it.item_key; });
    planIn = normPlanJson_(p.plan_json, pmKeys, errs);
  }
  if (errs.length) throw validationError_(errs);
  // Ngày lịch bảo dưỡng thuộc tháng đã chốt (khu vực có máy gán mẫu) không đổi được nữa (d1.33)
  if (planIn && cur) assertPlanOpen_(cur, planIn);
  var trT = applyTranslations_('Templates', ['name', 'note'], p, cur);
  var items = norm ? norm.map(function (n, i) {
    var tr = applyTranslations_('TemplateItems', TPL_ITEM_I18N_, n.x, n.old);
    return Object.assign({}, n.std, tr.values, {
      item_key: n.key, step_no: i + 1, required: n.x.required === undefined ? true : !!n.x.required, photo_on_fail: !!n.x.photo_on_fail,
      library_item_id: trimStr_(n.x.library_item_id), i18n_meta: tr.meta,
      cycle: n.x.cycle !== undefined ? (PM_CYCLES_.indexOf(trimStr_(n.x.cycle)) >= 0 ? trimStr_(n.x.cycle) : '') : (n.old ? n.old.cycle || '' : '')
    });
  }) : null;
  return executeWrite_(ctx, {
    entity_type: 'TEMPLATE', entity_id: id,
    build: function (st) {
      var now = cur ? findOne_('Templates', 'template_id', id) : null;
      if (cur && !now) throw apiError_('NOT_FOUND');
      if (now) assertVersion_(ctx, now, 'TEMPLATE', 'Templates');
      if (now && freq !== now.frequency && tplFreqUsed_(id, now.frequency)) throw validationError_([fieldError_('frequency', 'FREQ_HAS_RUNS')]);
      if (!now && findRowNums_('Templates', 'template_id', id).length) throw validationError_([fieldError_('template_id', 'ID_EXISTS')]);
      var su = {};
      var nowItems = now ? templateItems_(id, now.revision) : [];
      var changed = !now;
      if (items && now) {
        var a = nowItems.map(itemSig_).join('|'), b = items.map(itemSig_).join('|');
        changed = a !== b;
      }
      var row = Object.assign({}, now || {}, trT.values, { template_id: id, frequency: freq, shifts: shifts, i18n_meta: trT.meta });
      delete row.__row;
      if (p.active !== undefined) row.active = !!p.active; else if (!now) row.active = true;
      if (formCode !== null) row.form_code = formCode; else if (!now) row.form_code = '';
      // Mẫu mới chưa ghi mã biểu: cấp mã tự động (d1.43) — mẫu bộ soạn sẵn theo khóa, còn lại KB-nn tiếp theo
      if (!now && !row.form_code) row.form_code = presetCodeById_()[id] || formCodeNext_(formCodesUsed_());
      if (offDays !== null) row.off_days = offDays; else if (!now) row.off_days = false;
      if (planIn) row.plan_json = planIn;
      else if (now && changed && migrated && now.plan_json) row.plan_json = planKeep_(now.plan_json, items);
      var writes = [];
      if (!now) {
        row.template_code = allocCode_(st, su, 'TEMPLATE');
        row.revision = 1;
        cNew_(ctx, row);
      } else {
        if (changed) row.revision = Number(now.revision || 1) + 1;
        cUpdate_(ctx, row);
      }
      if (changed) {
        items.forEach(function (it) {
          var r = Object.assign({}, it, { template_item_id: uuid_(), template_id: id, revision: row.revision });
          writes.push({ sheet: 'TemplateItems', mode: 'insert', row: cNew_(ctx, r) });
        });
      }
      writes.unshift({ sheet: 'Templates', mode: now ? 'update' : 'insert', row: row });
      var outItems = changed ? writes.slice(1).map(function (w) { return projectRow_(ctx, w.row); }) : nowItems.map(function (r) { return projectRow_(ctx, r); });
      return {
        writes: writes, state: su,
        result: { template: projectRow_(ctx, row), items: outItems, new_revision: changed, record_version: row.record_version },
        record_version: row.record_version,
        audit: {
          entity_type: 'TEMPLATE', entity_id: id, before_json: now ? { revision: now.revision, name_vi: now.name_vi, frequency: now.frequency } : null,
          after_json: { revision: row.revision, name_vi: row.name_vi, frequency: row.frequency, shifts: row.shifts, form_code: row.form_code || '', off_days: row.off_days === true, items: items ? items.length : nowItems.length, plan: planIn ? Object.keys(planIn.items).map(function (k) { return planIn.items[k].length; }).reduce(function (a, x) { return a + x; }, 0) : undefined }
        }
      };
    }
  });
}

/** template.archive {template_id, active} — ngừng/dùng lại mẫu (máy đã gán không còn phải kiểm theo mẫu đã ngừng) */
function templateArchive_(ctx) {
  var p = ctx.req.payload || {};
  if (!isUuidV4_(p.template_id)) throw validationError_([fieldError_('template_id', 'ID_INVALID')]);
  return executeWrite_(ctx, {
    entity_type: 'TEMPLATE', entity_id: p.template_id,
    build: function () {
      var now = findOne_('Templates', 'template_id', p.template_id);
      if (!now) throw apiError_('NOT_FOUND');
      assertVersion_(ctx, now, 'TEMPLATE', 'Templates');
      var row = Object.assign({}, now, { active: !!p.active });
      delete row.__row;
      cUpdate_(ctx, row);
      var writes = [{ sheet: 'Templates', mode: 'update', row: row }];
      // Dùng lại mẫu đã ngừng: máy đang gán tính kỳ từ hôm nay (những ngày mẫu ngừng không thành "bỏ sót")
      if (row.active && !now.active) {
        var today = todayVN_();
        readRows_('Assignments').forEach(function (a) {
          if (a.template_id !== p.template_id || !a.active || a.archived_at || String(a.start_date || '') >= today) return;
          var u = Object.assign({}, a, { start_date: today });
          delete u.__row;
          cUpdate_(ctx, u);
          writes.push({ sheet: 'Assignments', mode: 'update', row: u });
        });
      }
      return {
        writes: writes,
        result: { template: projectRow_(ctx, row), record_version: row.record_version }, record_version: row.record_version,
        audit: { entity_type: 'TEMPLATE', entity_id: p.template_id, before_json: { active: now.active }, after_json: { active: row.active } }
      };
    }
  });
}

/* ---------------- Mã biểu tự động (d1.43) ----------------
 * Người dùng 19/12/2026: "phần mã biểu bạn cũng thêm cho tôi nữa, sau này thêm biểu cũng cần thêm mã tự động".
 * Mẫu thuộc bộ soạn sẵn (ISO / hằng ngày / biểu kiểm tra & bảo dưỡng) không có mã riêng → mã = khóa của bộ (KB-01…12, HN-01…);
 * mẫu tự tạo → KB-nn tiếp theo (số lớn nhất trong các mã đang có, kể cả mẫu đã ngừng, + 1). Mẫu ISO giữ mã BM-CĐ của biểu. */

var FORM_CODE_AUTO_PREFIX_ = 'KB-';

/** Mã đang dùng (chữ hoa) của mọi mẫu */
function formCodesUsed_() {
  var used = {};
  readRows_('Templates').forEach(function (t) { var c = trimStr_(t.form_code).toUpperCase(); if (c) used[c] = true; });
  return used;
}

/** KB-nn tiếp theo (đánh dấu vào used để gọi liên tiếp không trùng) */
function formCodeNext_(used) {
  var n = 0;
  Object.keys(used).forEach(function (c) { var m = /^KB-(\d+)$/.exec(c); if (m) n = Math.max(n, Number(m[1])); });
  var code = FORM_CODE_AUTO_PREFIX_ + (n + 1 < 10 ? '0' : '') + (n + 1);
  used[code] = true;
  return code;
}

/** Mã của mẫu bộ soạn sẵn theo template_id (isoUuid_ của khóa): {template_id: form_code || khóa} */
function presetCodeById_() {
  var out = {};
  presetAll_().forEach(function (t) { out[isoUuid_(t.key)] = trimStr_(t.form_code) || t.key; });
  return out;
}

/**
 * template.formCodes {} — Trưởng bộ phận trở lên: điền mã biểu cho mọi mẫu đang dùng còn trống mã (theo thứ tự mã mẫu MS-…).
 * Trả {filled: [{template_id, template_code, form_code}]}; không có mẫu nào trống → lỗi FORM_CODES_NONE.
 */
function templateFormCodes_(ctx) {
  return executeWrite_(ctx, {
    entity_type: 'TEMPLATE', entity_id: '',
    build: function () {
      var used = formCodesUsed_();
      var preset = presetCodeById_();
      var todo = readRows_('Templates').filter(function (t) { return t.active && !t.archived_at && !trimStr_(t.form_code); })
        .sort(function (a, b) { return String(a.template_code).localeCompare(String(b.template_code)); });
      if (!todo.length) throw validationError_([fieldError_('form_code', 'FORM_CODES_NONE')]);
      // Mẫu bộ soạn sẵn nhận khóa trước, rồi mẫu tự tạo nhận số KB tiếp theo
      todo.forEach(function (t) { if (preset[t.template_id]) used[preset[t.template_id].toUpperCase()] = true; });
      var writes = [], filled = [];
      todo.forEach(function (t) {
        var row = Object.assign({}, t, { form_code: preset[t.template_id] || formCodeNext_(used) });
        delete row.__row;
        cUpdate_(ctx, row);
        writes.push({ sheet: 'Templates', mode: 'update', row: row });
        filled.push({ template_id: row.template_id, template_code: row.template_code, form_code: row.form_code });
      });
      return {
        writes: writes, noReplay: true,
        result: { filled: filled },
        audit: { entity_type: 'TEMPLATE', entity_id: '', after_json: { form_codes: filled.map(function (f) { return f.template_code + '=' + f.form_code; }) } }
      };
    }
  });
}

// ===== 15_admin.js =====
/* 15_admin: hàm chạy từ trình soạn Apps Script và trigger (lấy từ M&E)
 * Tên không có hậu tố "_" để hiện trong menu Chạy; không có tham số. */

function log_(msg) {
  Logger.log(msg);
}

/** Tạo một sheet với hàng tiêu đề, cố định hàng 1, định dạng ô theo kiểu (3.1) */
function createSheet_(book, name) {
  var s = sheetSchema_(name);
  var sheet = book.insertSheet(name);
  var cols = s.cols;
  if (sheet.getMaxColumns() < cols.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), cols.length - sheet.getMaxColumns());
  sheet.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  formatColumns_(sheet, name, cols, 0);
  return sheet;
}

/** Đặt định dạng Văn bản (@) cho các cột ID/CODE/DATE/DATETIME/JSON/STRING/ENUM từ vị trí fromIdx; gom cột liền nhau */
function formatColumns_(sheet, name, headerCols, fromIdx) {
  var types = sheetSchema_(name).types;
  var rows = Math.max(1, sheet.getMaxRows() - 1);
  var i = fromIdx;
  while (i < headerCols.length) {
    if (!TEXT_FORMAT_TYPES_[types[headerCols[i]] || 'STRING']) { i++; continue; }
    var j = i;
    while (j + 1 < headerCols.length && TEXT_FORMAT_TYPES_[types[headerCols[j + 1]] || 'STRING']) j++;
    sheet.getRange(2, i + 1, rows, j - i + 1).setNumberFormat('@');
    i = j + 1;
  }
}

function settingRow_(d) {
  var v = d[1] === 'JSON' ? JSON.stringify(d[2]) : (d[1] === 'BOOL' ? (d[2] ? 'true' : 'false') : String(d[2]));
  return { setting_key: d[0], value: v, value_type: d[1], description_vi: d[5], description_zh: d[6], updated_at: isoVN_(now_()), updated_by: SYSTEM_USER, i18n_meta: { description: { src: 'vi', state: 'HUMAN', at: isoVN_(now_()) } } };
}

/** Dựng môi trường mới (THỬ hoặc THẬT). Đã có BUSINESS_SPREADSHEET_ID thì dừng. */
function setup() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('BUSINESS_SPREADSHEET_ID')) {
    log_('Đã cài đặt trước đó — không làm gì. Muốn thêm sheet/cột thì chạy migrateSchema.');
    return;
  }
  // ENV đặt tay trước setup: quên đặt ở dự án THẬT thì THẬT chạy như THỬ (TEST_*, dữ liệu mẫu) — nên bắt buộc
  var env = String(props.getProperty('ENV') || '').trim();
  if (env !== 'THU' && env !== 'THAT') {
    throw new Error('Chưa đặt thuộc tính ENV (hoặc sai). Cài đặt dự án → Thuộc tính tập lệnh → thêm ENV = THAT (máy chủ dùng thật) hoặc THU (máy chủ thử), rồi chạy lại setup.');
  }
  props.setProperty('ENV', env);
  adminSetupSecrets();
  var suffix = env === 'THU' ? '_THU' : '';
  var parent = DriveApp.createFolder(NAME_PREFIX + 'HeThong' + suffix);
  var dataFolder = parent.createFolder(NAME_PREFIX + 'Data' + suffix);
  var backupFolder = parent.createFolder(NAME_PREFIX + 'Backups' + suffix);
  var biz = SpreadsheetApp.create(NAME_PREFIX + 'NghiepVu' + suffix);
  var sec = SpreadsheetApp.create(NAME_PREFIX + 'BaoMat' + suffix);
  biz.setSpreadsheetTimeZone(TZ);
  sec.setSpreadsheetTimeZone(TZ);
  DriveApp.getFileById(biz.getId()).moveTo(parent);
  DriveApp.getFileById(sec.getId()).moveTo(parent);
  props.setProperties({
    BUSINESS_SPREADSHEET_ID: biz.getId(), SECURITY_SPREADSHEET_ID: sec.getId(),
    DRIVE_ROOT_FOLDER_ID: dataFolder.getId(), DRIVE_BACKUP_FOLDER_ID: backupFolder.getId(),
    DATASET_EPOCH: uuid_(), MAINTENANCE_MODE: 'false'
  });
  dbReset_();
  sheetsForDot_(RELEASED_DOT).forEach(function (name) {
    createSheet_(sheetSchema_(name).book === 'S' ? sec : biz, name);
  });
  [biz, sec].forEach(function (b) {
    b.getSheets().forEach(function (s) { if (!SHEETS[s.getName()]) b.deleteSheet(s); });
  });
  dbReset_();
  seedBaseRows_();
  clearSysCaches_();
  log_('Xong setup. ENV=' + env + '. Đã tạo ' + sheetsForDot_(RELEASED_DOT).length + ' sheet trong thư mục ' + parent.getName() +
    '. Bước tiếp theo: đặt SETUP_OWNER_CODE, SETUP_OWNER_NAME, SETUP_OWNER_TEMP_PIN rồi chạy adminSetupOwner.');
  installTriggers();
}

/** Nạp Settings, SystemState, thư viện hạng mục còn thiếu (dùng chung cho setup và migrateSchema) */
function seedBaseRows_() {
  withWriteLock_(function () {
    var have = {};
    readRows_('Settings').forEach(function (r) { have[r.setting_key] = true; });
    var add = SETTINGS_DEFAULTS.filter(function (d) { return d[4] <= RELEASED_DOT && !have[d[0]]; }).map(settingRow_);
    if (add.length) insertRows_('Settings', add);

    var st = readState_();
    var su = {};
    SYSTEM_STATE_INITIAL.forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(st.map, k[0])) su[k[0]] = [k[1], k[2]];
    });
    su.dataset_epoch = ['STRING', prop_('DATASET_EPOCH')];
    su.maintenance_mode = ['BOOL', prop_('MAINTENANCE_MODE') === 'true'];
    su.schema_version = ['STRING', SCHEMA_VERSION];
    stateWrite_(st, su, SYSTEM_USER);
    // Thư viện hạng mục có sẵn (nhiệt độ, áp suất, điện, cơ khí…)
    seedLibrary_();
  });
}

/** Thêm sheet/cột/Settings còn thiếu; chạy nhiều lần vẫn cùng kết quả */
function migrateSchema() {
  if (!prop_('BUSINESS_SPREADSHEET_ID')) throw new Error('Chưa setup');
  dbReset_();
  var added = [];
  sheetsForDot_(RELEASED_DOT).forEach(function (name) {
    var s = sheetSchema_(name);
    var book = book_(s.book);
    var sheet = book.getSheetByName(name);
    if (!sheet) { createSheet_(book, name); added.push(name); return; }
    var n = sheet.getLastColumn();
    var header = n ? sheet.getRange(1, 1, 1, n).getValues()[0].map(String) : [];
    var missing = s.cols.filter(function (c) { return header.indexOf(c) < 0; });
    if (missing.length) {
      if (sheet.getMaxColumns() < header.length + missing.length) {
        sheet.insertColumnsAfter(sheet.getMaxColumns(), header.length + missing.length - sheet.getMaxColumns());
      }
      sheet.getRange(1, header.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
      added.push(name + '(' + missing.join(',') + ')');
    }
    // Định dạng Văn bản cho mọi cột kiểu chuỗi, kể cả cột cũ vừa đổi kiểu (vd. due_revision)
    formatColumns_(sheet, name, header.concat(missing), 0);
  });
  dbReset_();
  seedBaseRows_();
  clearSysCaches_();
  log_('migrateSchema xong. Thêm: ' + (added.length ? added.join('; ') : 'không có') + '. schema_version=' + SCHEMA_VERSION);
}

function clearSysCaches_() {
  cache_().removeAll(['sys:props', 'sys:state', 'cfg:settings']);
}

/** Sinh PIN_PEPPER_V1, TOKEN_SECRET_V1 nếu chưa có; không ghi đè */
function adminSetupSecrets() {
  var props = PropertiesService.getScriptProperties();
  ['PIN_PEPPER_V1', 'TOKEN_SECRET_V1'].forEach(function (k) {
    if (props.getProperty(k)) { log_(k + ': đã có, giữ nguyên.'); return; }
    props.setProperty(k, b64_(randomSecret32_()));
    log_(k + ': đã tạo.');
  });
}

/** Tạo owner đầu tiên từ SETUP_OWNER_CODE, SETUP_OWNER_NAME, SETUP_OWNER_TEMP_PIN; xóa ba khóa ngay sau khi dùng */
function adminSetupOwner() {
  if (!prop_('BUSINESS_SPREADSHEET_ID')) throw new Error('Chưa setup — chạy setup trước.');
  var code = normEmpCode_(prop_('SETUP_OWNER_CODE'));
  var name = trimStr_(prop_('SETUP_OWNER_NAME'));
  var pin = trimStr_(prop_('SETUP_OWNER_TEMP_PIN'));
  if (!code || !name || !pin) throw new Error('Thiếu SETUP_OWNER_CODE / SETUP_OWNER_NAME / SETUP_OWNER_TEMP_PIN trong Thuộc tính tập lệnh.');
  if (!/^[A-Z0-9][A-Z0-9._-]{0,39}$/.test(code)) throw new Error('Mã nhân viên chỉ gồm chữ, số, dấu . _ -');
  var weak = pinWeakReason_(pin, code, null);
  if (weak) throw new Error('PIN tạm không hợp lệ hoặc quá dễ đoán (' + weak + '). Chọn 6 số khác.');
  dbReset_();
  var created = withWriteLock_(function () {
    var users = readRows_('Users');
    if (users.some(function (u) { return u.is_system_owner && u.active && Number(u.role_level) === 4; })) {
      return 'EXISTS';
    }
    if (users.some(function (u) { return u.employee_code === code; })) throw new Error('Mã nhân viên đã tồn tại: ' + code);
    var rec = newPinRecord_(pin);
    var nowIso = isoVN_(now_());
    insertRows_('Users', [{
      user_id: uuid_(), employee_code: code, display_name: name, email: '', role_level: 4, active: true,
      pin_hash: rec.pin_hash, salt: rec.salt, pin_hash_version: rec.pin_hash_version, failed_attempts: 0, locked_until: '',
      created_at: nowIso, updated_at: nowIso, auth_version: 1, is_system_owner: true, must_change_pin: true,
      temp_pin_expires_at: isoVN_(new Date(now_().getTime() + setting_('temp_pin_hours') * 3600000)), pin_changed_at: '',
      failed_window_started_at: '', last_login_at: '', record_version: 1, created_by: SYSTEM_USER, updated_by: SYSTEM_USER, area_ids: ''
    }]);
    return 'CREATED';
  });
  ['SETUP_OWNER_CODE', 'SETUP_OWNER_NAME', 'SETUP_OWNER_TEMP_PIN'].forEach(delProp_);
  if (created === 'EXISTS') log_('Đã có owner đang hoạt động — không tạo thêm. Đã xóa 3 khóa SETUP_OWNER_*.');
  else log_('Đã tạo owner ' + code + ' (cấp 4). Đăng nhập bằng PIN tạm trong 72 giờ, app sẽ bắt đổi PIN. Đã xóa 3 khóa SETUP_OWNER_*.');
}

/**
 * Owner quên PIN (cả THỬ lẫn THẬT): trong app không ai được động tới owner trừ chính owner,
 * nên người giữ tài khoản Google cấp PIN tạm từ trình soạn. Đặt OWNER_RESET_TEMP_PIN (6 số) rồi chạy hàm này;
 * khóa tự xóa ngay, không ghi PIN vào log. Owner đăng nhập bằng PIN tạm trong 72 giờ và phải đổi PIN; mọi phiên cũ bị thu hồi.
 */
function adminResetOwnerPin() {
  if (!prop_('BUSINESS_SPREADSHEET_ID')) throw new Error('Chưa setup — chạy setup trước.');
  var pin = trimStr_(prop_('OWNER_RESET_TEMP_PIN'));
  delProp_('OWNER_RESET_TEMP_PIN');
  if (!pin) throw new Error('Thiếu OWNER_RESET_TEMP_PIN (6 số) trong Thuộc tính tập lệnh.');
  dbReset_();
  var code = withWriteLock_(function () {
    var owners = readRows_('Users').filter(function (u) { return u.is_system_owner && Number(u.role_level) === 4; });
    if (!owners.length) throw new Error('Chưa có owner — dùng adminSetupOwner.');
    if (owners.length > 1) throw new Error('Có hơn một owner — sửa tay sheet Users trước.');
    var u = owners[0];
    var weak = pinWeakReason_(pin, u.employee_code, null);
    if (weak) throw new Error('PIN tạm không hợp lệ hoặc quá dễ đoán (' + weak + '). Chọn 6 số khác.');
    var rec = newPinRecord_(pin);
    bumpAuthVersion_(u, {
      pin_hash: rec.pin_hash, salt: rec.salt, pin_hash_version: rec.pin_hash_version, must_change_pin: true,
      temp_pin_expires_at: isoVN_(new Date(now_().getTime() + setting_('temp_pin_hours') * 3600000)),
      failed_attempts: 0, failed_window_started_at: '', locked_until: '', active: true
    });
    writeAudit_({ user_id: SYSTEM_USER, action: 'user.resetPin', entity_type: 'USER', entity_id: u.user_id, before_json: null, after_json: { temp_pin_issued: true, by: 'adminResetOwnerPin' }, auth_basis: 'OWNER' });
    return u.employee_code;
  });
  log_('Đã cấp PIN tạm cho owner ' + code + ' (hạn 72 giờ). Mọi phiên cũ của owner đã bị thu hồi; đăng nhập rồi đổi PIN ngay. Đã xóa OWNER_RESET_TEMP_PIN.');
}

var TRIGGER_FUNCS_ = ['syncMachinesHourly', 'runBackgroundJobs', 'backupData'];

/**
 * Xóa trigger trùng tên rồi tạo lại đúng 3 trigger định kỳ: lấy thiết bị từ M&E mỗi giờ, dịch bù mỗi 3 giờ, sao lưu hằng tuần.
 * Lần sao lưu một lần đang chờ (Sao lưu ngay, chạy lại sau 15 phút) giữ nguyên.
 */
function installTriggers() {
  var once = oneShotIds_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (TRIGGER_FUNCS_.indexOf(t.getHandlerFunction()) >= 0 && once.indexOf(t.getUniqueId()) < 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncMachinesHourly').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('runBackgroundJobs').timeBased().everyHours(3).create();
  var wd = ScriptApp.WeekDay[String(setting_('backup_weekday') || 'SUNDAY')] || ScriptApp.WeekDay.SUNDAY;
  ScriptApp.newTrigger('backupData').timeBased().onWeekDay(wd).atHour(Number(setting_('backup_hour'))).inTimezone(TZ).create();
  var names = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  log_('Đã cài trigger: ' + names.join(', '));
}

/**
 * Kết nối M&E từ trình soạn (thay cho màn Quản trị → Kết nối M&E): đặt ME_EXEC_URL (link /exec của máy chủ M&E) và
 * ME_FEED_KEY (mã kết nối tạo bằng adminCreateFeedKey bên M&E) trong Thuộc tính tập lệnh rồi chạy hàm này để lấy danh sách lần đầu.
 */
function adminSyncMachinesNow() {
  dbReset_();
  var out;
  try { out = syncMachines_(true); } catch (e) {
    log_('Không lấy được danh sách từ M&E: ' + ((e.apiErrors && e.apiErrors[0] && e.apiErrors[0].message_vi) || e.message || e));
    throw e;
  }
  log_('Đã lấy danh sách từ M&E: ' + JSON.stringify(out));
}

function setMaintenance_(on) {
  setProp_('MAINTENANCE_MODE', on ? 'true' : 'false');
  withWriteLock_(function () {
    var st = readState_();
    stateWrite_(st, { maintenance_mode: ['BOOL', !!on] }, SYSTEM_USER);
  });
  cache_().removeAll(['sys:props', 'sys:state']);
}

function adminMaintenanceOn() { setMaintenance_(true); log_('Đã BẬT bảo trì.'); }
function adminMaintenanceOff() { setMaintenance_(false); log_('Đã TẮT bảo trì.'); }

function adminClearLoginPause() {
  withWriteLock_(function () {
    var st = readState_();
    stateWrite_(st, { login_paused_until: ['DATETIME', ''] }, SYSTEM_USER);
  });
  cache_().remove('sys:state');
  log_('Đã gỡ tạm dừng đăng nhập.');
}

function adminFlushAuthCache() {
  var keys = [];
  readRows_('Sessions').forEach(function (s) { keys.push('ss:' + s.session_id); });
  readRows_('Users').forEach(function (u) { keys.push('us:' + u.user_id); });
  keys.push('users:dir');
  for (var i = 0; i < keys.length; i += 500) cache_().removeAll(keys.slice(i, i + 500));
  log_('Đã xóa ' + keys.length + ' khóa cache phiên/người dùng.');
}

/* syncMachinesHourly (lấy thiết bị từ M&E mỗi giờ) ở 10_machines.js; runBackgroundJobs (dịch bù) ở 21_i18n.js;
   backupData (sao lưu hằng tuần) ở 23_backup.js */

// ===== 16_assign.js =====
/* 16_assign: gán mẫu cho máy và tiêu chuẩn riêng theo từng máy (overrides_json, khóa theo item_key của hạng mục).
 * {off: true} = máy này không có hạng mục đó (chỉ hạng mục không bắt buộc, mục "nếu có"): không hiện khi kiểm, không tính vào đủ/thiếu. */

var OVERRIDE_FIELDS_ = ['unit', 'std_type', 'std_min', 'std_max', 'std_nominal', 'std_tol_pct', 'warn_lo', 'warn_hi', 'extra_json'];

/** Kiểm và chuẩn hóa tiêu chuẩn riêng theo hạng mục của phiên bản hiện tại của mẫu */
function normOverrides_(ov, items, errs) {
  if (ov === undefined || ov === null) return null;
  if (typeof ov !== 'object' || Array.isArray(ov)) { errs.push(fieldError_('overrides', 'INVALID_VALUE')); return null; }
  var byKey = {};
  items.forEach(function (r) { byKey[r.item_key] = r; });
  var out = {};
  Object.keys(ov).forEach(function (k) {
    var o = ov[k];
    if (!o || typeof o !== 'object' || !Object.keys(o).length) return;
    var ti = byKey[k];
    if (!ti) { errs.push(fieldError_('overrides.' + k, 'NOT_FOUND')); return; }
    if (o.off === true) {
      if (ti.required !== false) errs.push(fieldError_('overrides.' + k, 'OFF_REQUIRED'));
      else out[k] = { off: true };
      return;
    }
    if (ti.input_type !== 'NUMBER' && ti.input_type !== 'THREE_PHASE') { errs.push(fieldError_('overrides.' + k, 'INVALID_VALUE')); return; }
    var merged = Object.assign({}, ti, o, { input_type: ti.input_type });
    var std = normStd_(merged, errs, 'overrides.' + k + '.');
    var keep = {};
    OVERRIDE_FIELDS_.forEach(function (f) { keep[f] = std[f]; });
    out[k] = keep;
  });
  return Object.keys(out).length ? out : null;
}

/**
 * assignment.edit {assignment_id, machine_id, template_id, active, overrides, note} — gán (mới) hoặc sửa tiêu chuẩn riêng, ngừng gán.
 */
function assignmentEdit_(ctx) {
  var p = ctx.req.payload || {};
  var id = p.assignment_id;
  var cur = id ? findOne_('Assignments', 'assignment_id', id) : null;
  if (!cur && !isUuidV4_(id)) throw validationError_([fieldError_('assignment_id', 'ID_INVALID')]);
  var machineId = cur ? cur.machine_id : p.machine_id;
  var templateId = cur ? cur.template_id : p.template_id;
  var tpl = findOne_('Templates', 'template_id', templateId);
  var mac = findOne_('Machines', 'machine_id', machineId);
  var errs = [];
  if (!tpl) errs.push(fieldError_('template_id', 'NOT_FOUND'));
  if (!mac) errs.push(fieldError_('machine_id', 'NOT_FOUND'));
  if (errs.length) throw validationError_(errs);
  assertMachineArea_(ctx, mac);
  var items = templateItems_(templateId, tpl.revision);
  var ov = p.overrides !== undefined ? normOverrides_(p.overrides, items, errs) : (cur ? cur.overrides_json : null);
  if (errs.length) throw validationError_(errs);
  return executeWrite_(ctx, {
    entity_type: 'ASSIGNMENT', entity_id: id,
    build: function () {
      var now = cur ? findOne_('Assignments', 'assignment_id', id) : null;
      if (now) assertVersion_(ctx, now, 'ASSIGNMENT', 'Assignments');
      var active = p.active === undefined ? (now ? now.active : true) : !!p.active;
      if (active) {
        var dup = findAll_('Assignments', 'machine_id', machineId).some(function (a) {
          return a.assignment_id !== id && a.template_id === templateId && a.active && !a.archived_at;
        });
        if (dup) throw validationError_([fieldError_('template_id', 'ASSIGNMENT_EXISTS')]);
        if (!now && !mac.active) throw validationError_([fieldError_('machine_id', 'MACHINE_INACTIVE')]);
      }
      var row = Object.assign({}, now || {}, {
        assignment_id: id, machine_id: machineId, template_id: templateId, active: active, overrides_json: ov,
        note: p.note !== undefined ? trimStr_(p.note).slice(0, 300) : (now ? now.note : ''),
        // Gán lại sau khi ngừng: tính kỳ từ hôm nay (những ngày đã ngừng gán không thành "bỏ sót")
        start_date: now && !(active && !now.active) ? now.start_date : todayVN_()
      });
      delete row.__row;
      if (now) cUpdate_(ctx, row); else cNew_(ctx, row);
      return {
        writes: [{ sheet: 'Assignments', mode: now ? 'update' : 'insert', row: row }],
        result: { assignment: projectRow_(ctx, row), record_version: row.record_version }, record_version: row.record_version,
        audit: { entity_type: 'ASSIGNMENT', entity_id: id, before_json: now ? { active: now.active, overrides_json: now.overrides_json } : null, after_json: { machine_id: machineId, template_id: templateId, active: active, overrides_json: ov } }
      };
    }
  });
}

/** assignment.add {template_id, machine_ids[]} — gán một mẫu cho nhiều máy (bỏ qua máy đã gán; gán lại máy đã ngừng gán) */
function assignmentAdd_(ctx) {
  var p = ctx.req.payload || {};
  var ids = Array.isArray(p.machine_ids) ? p.machine_ids.filter(function (x, i, a) { return typeof x === 'string' && x && a.indexOf(x) === i; }) : [];
  if (!ids.length || ids.length > 500) throw validationError_([fieldError_('machine_ids', 'REQUIRED')]);
  var tpl = findOne_('Templates', 'template_id', p.template_id);
  if (!tpl) throw validationError_([fieldError_('template_id', 'NOT_FOUND')]);
  return executeWrite_(ctx, {
    entity_type: 'TEMPLATE', entity_id: p.template_id,
    build: function () {
      var macs = {};
      readRows_('Machines').forEach(function (m) { macs[m.machine_id] = m; });
      var mine = readRows_('Assignments').filter(function (a) { return a.template_id === p.template_id && !a.archived_at; });
      var writes = [], added = 0, skipped = 0, reactivated = 0;
      ids.forEach(function (mid) {
        var m = macs[mid];
        if (!m || !m.active || !areaAllowed_(ctx.user, m.area_id)) { skipped++; return; }
        var ex = mine.filter(function (a) { return a.machine_id === mid; });
        if (ex.some(function (a) { return a.active; })) { skipped++; return; }
        if (ex.length) {
          var row = Object.assign({}, ex[0], { active: true, start_date: todayVN_() });
          delete row.__row;
          cUpdate_(ctx, row);
          writes.push({ sheet: 'Assignments', mode: 'update', row: row });
          reactivated++;
          return;
        }
        writes.push({ sheet: 'Assignments', mode: 'insert', row: cNew_(ctx, { assignment_id: uuid_(), machine_id: mid, template_id: p.template_id, active: true, overrides_json: null, start_date: todayVN_(), note: '' }) });
        added++;
      });
      return {
        writes: writes,
        result: { added: added, reactivated: reactivated, skipped: skipped, assignments: writes.map(function (w) { return projectRow_(ctx, w.row); }) },
        audit: { entity_type: 'TEMPLATE', entity_id: p.template_id, before_json: null, after_json: { added: added, reactivated: reactivated, skipped: skipped } }
      };
    }
  });
}

// ===== 17_judge.js =====
/* 17_judge: tiêu chuẩn hiệu lực (mẫu + tiêu chuẩn riêng theo máy), đánh giá Đạt / Cần chú ý / Không đạt, ca và kỳ kiểm.
 * App có bản cùng quy tắc ở js/judge.js (tests/server/judge.test.mjs so hai bản trên cùng bộ ví dụ). */

/** Trường tiêu chuẩn được ghi đè theo từng máy (Assignments.overrides_json, khóa theo item_key) */
var STD_FIELDS_ = ['unit', 'std_type', 'std_min', 'std_max', 'std_nominal', 'std_tol_pct', 'warn_lo', 'warn_hi', 'choices_json', 'extra_json', 'std_text_vi', 'std_text_zh'];
var STD_LIMIT_FIELDS_ = ['std_min', 'std_max', 'std_nominal', 'std_tol_pct', 'warn_lo', 'warn_hi'];
var ITEM_COPY_FIELDS_ =['item_key', 'template_item_id', 'step_no', 'group_key', 'name_vi', 'name_zh', 'input_type', 'how_vi', 'how_zh', 'required', 'photo_on_fail', 'cycle'];

function numOrNull_(v) {
  if (v === null || v === undefined || v === '') return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}

/**
 * Hạng mục hiệu lực của một máy: hạng mục của mẫu + tiêu chuẩn riêng (nếu có).
 * off = máy này không có hạng mục (chỉ khi hạng mục không bắt buộc; mẫu đổi sang bắt buộc thì hạng mục hiện lại).
 */
function effItem_(ti, overrides) {
  var o = {};
  ITEM_COPY_FIELDS_.concat(STD_FIELDS_).forEach(function (f) { o[f] = ti[f] === undefined ? null : ti[f]; });
  var ov = overrides && ti.item_key ? overrides[ti.item_key] : null;
  if (ov && typeof ov === 'object') {
    var own = false;
    STD_FIELDS_.forEach(function (f) { if (ov[f] !== undefined && ov[f] !== null && ov[f] !== '') { o[f] = ov[f]; own = true; } });
    // Tiêu chuẩn riêng là trọn bộ: giới hạn, ngưỡng Cần chú ý để trống ở máy = không có (không lấy ngưỡng của mẫu)
    if (ov.std_type) STD_LIMIT_FIELDS_.forEach(function (f) { o[f] = ov[f] === undefined || ov[f] === '' ? null : ov[f]; });
    if (own) o.overridden = true;
    if (ov.off === true && ti.required === false) o.off = true;
  }
  return o;
}

/**
 * Hạng mục theo tiêu chuẩn lưu trong kết quả r của lượt kiểm (d1.48): mục đã chấm giữ tiêu chuẩn lúc kiểm, đổi tiêu chuẩn riêng / mẫu sau đó
 * rồi có người ghi thêm vào phiếu thì không chấm lại. Cùng quy tắc với js/judge.js storedItem.
 */
function storedItem_(ti, r) {
  var o = {}, std = (r && r.std) || {};
  ITEM_COPY_FIELDS_.forEach(function (f) { o[f] = ti[f] === undefined ? null : ti[f]; });
  STD_FIELDS_.forEach(function (f) { o[f] = std[f] === undefined ? null : std[f]; });
  if (r && r.overridden) o.overridden = true;
  return o;
}
/** Mục của lượt đã có dùng tiêu chuẩn lưu trong lượt: đã có kết quả, hoặc phiếu theo phiên bản mẫu cũ (oldRev) */
function keepStd_(r, oldRev) { return !!r && !!r.std && (!!oldRev || (!!r.result && r.result !== 'EMPTY')); }

/** Hạng mục bị bỏ ở máy này mà lượt kiểm không có kết quả cho nó → không hiện (bảng tháng, báo cáo) */
function offSkip_(it, runs) {
  if (!it.off) return false;
  return !(runs || []).some(function (r) {
    return (r.results_json || []).some(function (x) { return x.item_key === it.item_key && x.result && x.result !== 'EMPTY'; });
  });
}

/** Giới hạn đạt {min, max} theo kiểu tiêu chuẩn; null = không giới hạn phía đó */
function stdBounds_(it) {
  var min = numOrNull_(it.std_min), max = numOrNull_(it.std_max);
  switch (it.std_type) {
    case 'RANGE': return { min: min, max: max };
    case 'MAX': return { min: null, max: max };
    case 'MIN': return { min: min, max: null };
    case 'TOL': {
      var nom = numOrNull_(it.std_nominal), t = numOrNull_(it.std_tol_pct);
      if (nom === null || t === null) return { min: null, max: null };
      var d = Math.abs(nom) * t / 100;
      return { min: Math.round((nom - d) * 1e6) / 1e6, max: Math.round((nom + d) * 1e6) / 1e6 };
    }
    default: return { min: null, max: null };
  }
}

function judgeNum_(it, v) {
  var n = numOrNull_(v);
  if (n === null) return 'EMPTY';
  var b = stdBounds_(it);
  if (b.min !== null && n < b.min) return 'FAIL';
  if (b.max !== null && n > b.max) return 'FAIL';
  var wl = numOrNull_(it.warn_lo), wh = numOrNull_(it.warn_hi);
  if ((wl !== null && n <= wl) || (wh !== null && n >= wh)) return 'WARN';
  return 'OK';
}

/** Lệch pha (%) = độ lệch lớn nhất so với trung bình / trung bình */
function imbalancePct_(vals) {
  var avg = (vals[0] + vals[1] + vals[2]) / 3;
  if (!(avg > 0)) return 0;
  var dev = Math.max(Math.abs(vals[0] - avg), Math.abs(vals[1] - avg), Math.abs(vals[2] - avg));
  return Math.round(dev / avg * 1000) / 10;
}

/**
 * Đánh giá một hạng mục. input: {value, values:[R,S,T], choice, pass, text}
 * Trả {result: OK|WARN|FAIL|EMPTY, imb?}
 */
function judgeItem_(it, input) {
  input = input || {};
  switch (it.input_type) {
    case 'NUMBER': return { result: judgeNum_(it, input.value) };
    case 'THREE_PHASE': {
      var raw = Array.isArray(input.values) ? input.values : [];
      var vals = [0, 1, 2].map(function (i) { return numOrNull_(raw[i]); });
      if (vals.some(function (x) { return x === null; })) return { result: 'EMPTY' };
      var ex = it.extra_json || {};
      var imbMax = numOrNull_(ex.imb_max), imbWarn = numOrNull_(ex.imb_warn);
      if (imbMax === null) imbMax = 10;
      var imb = imbalancePct_(vals);
      var per = vals.map(function (x) { return judgeNum_(it, x); });
      if (per.indexOf('FAIL') >= 0 || imb > imbMax) return { result: 'FAIL', imb: imb };
      if (per.indexOf('WARN') >= 0 || (imbWarn !== null && imb >= imbWarn)) return { result: 'WARN', imb: imb };
      return { result: 'OK', imb: imb };
    }
    case 'CHOICE': {
      var cs = Array.isArray(it.choices_json) ? it.choices_json : [];
      for (var i = 0; i < cs.length; i++) if (cs[i] && cs[i].code === input.choice) return { result: CHOICE_RESULTS_.indexOf(cs[i].result) >= 0 ? cs[i].result : 'OK' };
      return { result: 'EMPTY' };
    }
    case 'PASS_FAIL':
      if (input.pass === true) return { result: 'OK' };
      if (input.pass === false) return { result: 'FAIL' };
      return { result: 'EMPTY' };
    case 'TEXT':
      return { result: trimStr_(input.text) ? 'OK' : 'EMPTY' };
    default:
      return { result: 'EMPTY' };
  }
}

/** Số kiểu Việt: phần lẻ dấu phẩy, tối đa 3 chữ số lẻ */
function fmtNumVi_(n) {
  if (n === null || n === undefined || n === '' || !isFinite(Number(n))) return '';
  // Số đã gõ in đủ chữ số lẻ (0,00125 không thành 0,001 — d1.50); số tính ra dài hơn 9 số lẻ (10/3, 380 × 0,93) làm tròn 3 số
  var v = Number(n), t = Number(v.toFixed(9));
  if (Math.abs(v - t) > 1e-12 * Math.max(1, Math.abs(v))) t = Math.round(v * 1000) / 1000;
  var s = String(t);
  if (/e-/.test(s)) s = t.toFixed(9).replace(/0+$/, '');
  return s.replace('.', ',');
}

/**
 * Tên ngắn in trong ô bảng tháng: chữ cuối của tên (≤ 6 ký tự). Hai người trùng chữ cuối → thêm chữ đầu của chữ liền trước ("V.Nam", "H.Nam"),
 * vẫn trùng → thêm số. list = [[mã, tên đầy đủ]]; trả {mã: tên ngắn} (d1.50)
 */
function shortNames_(list) {
  var name = {}, group = {}, out = {}, used = {};
  list.forEach(function (x) { name[x[0]] = String(x[1] || '').trim().split(/\s+/); });
  var ids = Object.keys(name).sort();
  var last = function (id) { return name[id][name[id].length - 1].slice(0, 6); };
  ids.forEach(function (id) { group[last(id)] = (group[last(id)] || 0) + 1; });
  ids.forEach(function (id) {
    var w = name[id], s = last(id);
    if (s && group[s] > 1 && w.length > 1) s = (w[w.length - 2][0].toUpperCase() + '.' + s).slice(0, 6);
    var t = s;
    for (var k = 2; t && used[t]; k++) t = s.slice(0, 5) + k;
    out[id] = t;
    if (t) used[t] = true;
  });
  return out;
}

/** Chữ tiêu chuẩn hiện cho người kiểm và trên báo cáo. lang: 'vi' | 'zh' */
function stdText_(it, lang) {
  var u = it.unit ? ' ' + it.unit : '';
  var b = stdBounds_(it);
  var t = '';
  switch (it.std_type) {
    case 'RANGE': t = fmtNumVi_(b.min) + ' – ' + fmtNumVi_(b.max) + u; break;
    case 'MAX': t = '≤ ' + fmtNumVi_(b.max) + u; break;
    case 'MIN': t = '≥ ' + fmtNumVi_(b.min) + u; break;
    case 'TOL': t = fmtNumVi_(it.std_nominal) + u + ' ± ' + fmtNumVi_(it.std_tol_pct) + ' % (' + fmtNumVi_(b.min) + ' – ' + fmtNumVi_(b.max) + u + ')'; break;
    default: t = '';
  }
  var custom = trimStr_(lang === 'zh' ? (it.std_text_zh || it.std_text_vi) : (it.std_text_vi || it.std_text_zh));
  if (it.input_type === 'THREE_PHASE') {
    // Không đặt giới hạn mỗi pha: dùng chữ tiêu chuẩn (vd. "Theo định mức tủ") trước ngưỡng lệch pha
    var ex = it.extra_json || {};
    var imbMax = numOrNull_(ex.imb_max);
    var imb = fmtNumVi_(imbMax === null ? 10 : imbMax) + ' %';
    var head = t ? t + (lang === 'zh' ? '（每相）' : ' mỗi pha') : custom;
    t = head ? head + (lang === 'zh' ? '，不平衡 ≤ ' : ', lệch ≤ ') + imb : (lang === 'zh' ? '不平衡 ≤ ' : 'Lệch ≤ ') + imb;
  } else if (it.input_type === 'CHOICE') {
    var cs = Array.isArray(it.choices_json) ? it.choices_json : [];
    // Ghi ký hiệu như biểu (✓ ✗ △ ○ ● B): tiêu chuẩn là chữ của biểu, không phải danh sách lựa chọn Đạt
    if (custom && cs.some(function (c) { return c && c.sym; })) return custom;
    t = cs.filter(function (c) { return c && c.result === 'OK'; }).map(function (c) { return lang === 'zh' ? (c.zh || c.vi) : (c.vi || c.zh); }).join(' / ');
  }
  if (it.input_type === 'PASS_FAIL' || it.input_type === 'TEXT' || !t) return custom || t;
  return t;
}

/* ---------------- Ca và kỳ kiểm ---------------- */

function hhmmMin_(s) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  var h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

/** Ca hợp lệ từ Settings (1–4 ca, giờ HH:MM, số ca không trùng) */
function shiftsOk_(list) {
  if (!Array.isArray(list) || !list.length || list.length > 4) return false;
  var seen = {};
  return list.every(function (s) {
    if (!s || seen[s.no] || [1, 2, 3, 4].indexOf(Number(s.no)) < 0) return false;
    seen[s.no] = true;
    var a = hhmmMin_(s.start), b = hhmmMin_(s.end);
    return a !== null && b !== null && a !== b;
  });
}

/** Ca của mẫu theo ca còn trong giờ ca đang cài (Quản trị bớt ca 3 thì mẫu "1,2,3" chỉ còn ca 1, 2). cfg: giờ ca lúc chốt tháng (d1.49) */
function tplShifts_(tpl, cfg) {
  var have = (cfg || shiftsCfg_()).map(function (s) { return String(s.no); });
  return String((tpl && tpl.shifts) || '').split(',').map(function (x) { return x.trim(); })
    .filter(function (x, i, a) { return x && have.indexOf(x) >= 0 && a.indexOf(x) === i; });
}

function shiftsCfg_() {
  var s = setting_('shifts_json');
  if (!shiftsOk_(s)) s = DEFAULT_SHIFTS_;
  return s.slice().sort(function (a, b) { return Number(a.no) - Number(b.no); });
}

function addDaysIso_(iso, n) {
  var d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Tuần ISO (Thứ Hai đầu tuần): 2026-W44 */
function isoWeekKey_(iso) {
  var d = new Date(iso + 'T00:00:00Z');
  var dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum); // Thứ Năm của tuần quyết định năm
  var y = d.getUTCFullYear();
  var w = Math.ceil(((d - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return y + '-W' + (w < 10 ? '0' : '') + w;
}

/**
 * Bản ghi (lượt kiểm, bất thường, lý do bỏ sót) thuộc bảng tháng ym? Theo ngày làm việc; riêng kỳ tuần nối hai tháng thuộc cả hai tháng
 * (kiểm 29/12 = tuần 2026-W53 cũng là cột W53 của tháng 01) — như cột của monthPeriods_. Cùng quy tắc với inMonthPer (js/judge.js).
 */
function inMonthPer_(r, ym) {
  var wd = String(r.work_date || '').slice(0, 10);
  if (wd.slice(0, 7) === ym) return true;
  if (!wd || !/^\d{4}-W\d{2}$/.test(String(r.period_key || ''))) return false;
  var mon = addDaysIso_(wd, 1 - (new Date(wd + 'T00:00:00Z').getUTCDay() || 7));
  return mon.slice(0, 7) === ym || addDaysIso_(mon, 6).slice(0, 7) === ym;
}

/* ---------------- Lịch ngày nghỉ (d1.11) ---------------- */

/**
 * Lịch nghỉ từ Settings: {wd: {1..7: true}, dates: {'YYYY-MM-DD': 'HOLIDAY'|'TET'}}. off_weekdays "7" = Chủ nhật (1 = Thứ Hai).
 * Cùng quy tắc với offCal()/offDayKind() của app (js/judge.js); tests/server/judge.test.mjs so hai bản.
 */
/**
 * Lịch nghỉ: theo Settings, hoặc theo lịch chụp lúc chốt tháng (d1.33) src = {off_weekdays, off_dates_json} — tháng đã chốt giữ ngày
 * nghỉ như lúc chốt dù sau đó đổi ngày nghỉ hằng tuần. Cùng quy tắc với js/judge.js offCal(settings).
 */
function offCal_(src) {
  var wdRaw = src ? src.off_weekdays : setting_('off_weekdays'), dRaw = src ? src.off_dates_json : setting_('off_dates_json');
  var sig = String(wdRaw) + '|' + JSON.stringify(dRaw || []);
  if (offCal_.memo && offCal_.memo.sig === sig) return offCal_.memo.cal;
  var cal = { wd: {}, dates: {} };
  String(wdRaw === null || wdRaw === undefined ? '' : wdRaw).split(',').forEach(function (x) {
    var n = Number(String(x).trim());
    if (n >= 1 && n <= 7 && Math.floor(n) === n) cal.wd[n] = true;
  });
  (Array.isArray(dRaw) ? dRaw : []).forEach(function (o) {
    if (o && isDateStr_(String(o.d)) && OFF_DATE_KINDS_.indexOf(o.t) >= 0) cal.dates[String(o.d)] = o.t;
  });
  offCal_.memo = { sig: sig, cal: cal };
  return cal;
}

/** Loại ngày nghỉ của một ngày: 'TET' | 'HOLIDAY' | 'WEEKLY' | '' (ngày làm việc). Lễ/Tết ưu tiên hơn nghỉ hằng tuần. src: như offCal_ */
function offDayKind_(iso, src) {
  var cal = offCal_(src);
  if (cal.dates[iso]) return cal.dates[iso];
  var d = new Date(iso + 'T00:00:00Z').getUTCDay() || 7;
  return cal.wd[d] ? 'WEEKLY' : '';
}

/** Ngày nghỉ của mẫu: chỉ mẫu theo ca / theo ngày có "Nghỉ theo lịch" (off_days); trả loại ngày nghỉ hoặc '' */
function tplOffDay_(tpl, iso, src) {
  if (!tpl || tpl.off_days !== true || (tpl.frequency !== 'DAY' && tpl.frequency !== 'SHIFT')) return '';
  return offDayKind_(iso, src);
}

/* ---------------- Bảo dưỡng định kỳ trong biểu (d1.25) ----------------
 * Hạng mục có chu kỳ (TemplateItems.cycle W Tuần · M Tháng · Q Quý · H 6 tháng · Y Năm) là việc BẢO DƯỠNG của chính biểu đó (như phần
 * "Bảo dưỡng định kỳ" của biểu giấy): chỉ hiện trên phiếu ngày có lịch trong Templates.plan_json {v:1, items:{item_key:[ngày…]}} (dựng
 * từ Kế hoạch năm). Chưa làm thì hiện tiếp các ngày sau ("quá hạn", tối đa PM_CARRY_DAYS_ ngày) tới khi làm hoặc tới đợt kế hoạch sau.
 * Không bắt buộc cho trạng thái phiếu (phiếu Xong theo phần kiểm hằng ngày), không theo ngày nghỉ (tủ điện làm Chủ nhật/lễ).
 * Cùng quy tắc với js/judge.js (isPmItem, pmPlan, pmDueAt, pmOccur). */
var PM_CYCLES_ = ['W', 'M', 'Q', 'H', 'Y'];
var PM_CARRY_DAYS_ = 30;
var PM_PLAN_MAX_DATES_ = 400;

function isPmItem_(it) { return !!it && PM_CYCLES_.indexOf(String(it.cycle || '')) >= 0; }

function pmDays_(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }

/** Lịch bảo dưỡng của mẫu: {item_key: [ngày tăng dần, không trùng]} (plan_json hỏng/rỗng = {}) */
function pmPlan_(tpl) {
  var p = tpl ? tpl.plan_json : null;
  if (typeof p === 'string') { try { p = p ? JSON.parse(p) : null; } catch (e) { p = null; } }
  var items = p && typeof p === 'object' && p.items && typeof p.items === 'object' ? p.items : {};
  var out = {};
  Object.keys(items).forEach(function (k) {
    var a = (Array.isArray(items[k]) ? items[k] : []).map(String).filter(function (d, i, arr) { return /^\d{4}-\d{2}-\d{2}$/.test(d) && arr.indexOf(d) === i; });
    a.sort();
    if (a.length) out[k] = a;
  });
  return out;
}

/**
 * Việc bảo dưỡng của một hạng mục tại ngày `day`: đợt = lần kế hoạch gần nhất ≤ day. Đã làm trong đợt trước ngày này → không hiện;
 * làm đúng ngày này → {done: day}; chưa làm → đến hạn (overdue khi kế hoạch < day, quá carry ngày thì thôi hiện). Trả null khi không có việc.
 * doneDates: các ngày (work_date) có kết quả cho hạng mục.
 */
function pmDueAt_(dates, doneDates, day, carry) {
  var p = null;
  for (var i = 0; i < (dates || []).length && dates[i] <= day; i++) p = dates[i];
  if (!p) return null;
  var done = null;
  (doneDates || []).forEach(function (d) { if (d >= p && d <= day && (!done || d < done)) done = d; });
  if (done && done < day) return null;
  var late = pmDays_(p, day);
  if (!done && late > (carry === undefined ? PM_CARRY_DAYS_ : carry)) return null;
  return { plan: p, overdue: p < day, late: late, done: done };
}

/**
 * Kế hoạch – thực hiện của một hạng mục: mỗi ngày kế hoạch một đợt (tới ngày kế hoạch sau). done: [{d, ...}] (lần làm, ngày tăng dần).
 * status DONE (làm đúng ngày) · LATE (làm muộn trong đợt) · MISSED (tới đợt sau vẫn chưa làm) · OVERDUE (quá ngày, đợt chưa hết)
 * · DUE (hôm nay) · PLANNED (chưa tới). Trả [{plan, done (bản ghi lần làm | null), status, late}].
 */
function pmOccur_(dates, done, today) {
  return (dates || []).map(function (p, i) {
    var next = dates[i + 1] || null;
    var hit = null;
    (done || []).forEach(function (x) { if (!hit && x.d >= p && (!next || x.d < next)) hit = x; });
    var st;
    if (hit) st = hit.d === p ? 'DONE' : 'LATE';
    else if (p > today) st = 'PLANNED';
    else if (p === today) st = 'DUE';
    else st = next && next <= today ? 'MISSED' : 'OVERDUE';
    return { plan: p, done: hit, status: st, late: hit ? pmDays_(p, hit.d) : 0 };
  });
}

/** Việc bảo dưỡng máy này không có (bỏ ở Tiêu chuẩn riêng, d1.48): không đến hạn, không vào kế hoạch */
function pmOff_(ti, overrides) {
  var ov = overrides && overrides[ti.item_key];
  return !!(ov && ov.off === true && ti.required === false);
}

/** Khóa kỳ từ tần suất, ngày làm việc và ca */
function periodKey_(freq, workDate, shift) {
  if (freq === 'SHIFT') return workDate + '#' + shift;
  if (freq === 'DAY') return workDate;
  if (freq === 'WEEK') return isoWeekKey_(workDate);
  if (freq === 'MONTH') return workDate.slice(0, 7);
  return '';
}

/**
 * Ngày làm việc và ca của một thời điểm. Ngày làm việc bắt đầu lúc vào ca đầu tiên (mặc định 06:00):
 * 02:00 ngày 29 thuộc ca 3 của ngày 28.
 */
function shiftAt_(d) {
  var p = vnParts_(d);
  var date = p.y + '-' + pad2_(p.m) + '-' + pad2_(p.d);
  var min = p.hh * 60 + p.mi;
  var shifts = shiftsCfg_();
  var dayStart = hhmmMin_(shifts[0].start);
  var workDate = min >= dayStart ? date : addDaysIso_(date, -1);
  var no = '';
  shifts.forEach(function (s) {
    var a = hhmmMin_(s.start), b = hhmmMin_(s.end);
    var inS = a < b ? (min >= a && min < b) : (min >= a || min < b);
    if (inS && !no) no = String(s.no);
  });
  return { work_date: workDate, shift: no };
}

/** Hôm nay theo giờ Việt Nam (THỬ: TEST_TODAY nếu đặt) */
function todayVN_() {
  if (isTestEnv_()) {
    var t = prop_('TEST_TODAY');
    if (t && isDateStr_(t)) return t;
  }
  return dateVN_(now_());
}

/** Thời điểm hiện tại (ms) dời theo TEST_TODAY ở THỬ — như nowMs() của app (dời cùng số ngày) */
function nowEffMs_() {
  var real = dateVN_(now_());
  var off = Math.round((Date.parse(todayVN_() + 'T00:00:00Z') - Date.parse(real + 'T00:00:00Z')) / 86400000);
  return now_().getTime() + off * 86400000;
}

/**
 * Các kỳ (cột) của bảng tháng theo tần suất: ngày (theo ca hoặc cả ngày), tuần ISO có ngày trong tháng, hoặc cả tháng.
 * Trả [{key, label, date, last}] — date: ngày đầu của kỳ trong tháng, last: ngày cuối của kỳ trong tháng.
 */
function monthPeriods_(freq, ym, shift) {
  var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  var n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  var days = [];
  for (var d = 1; d <= n; d++) days.push(ym + '-' + pad2_(d));
  if (freq === 'SHIFT' || freq === 'DAY') {
    return days.map(function (iso, i) { return { key: periodKey_(freq, iso, shift), label: String(i + 1), date: iso, last: iso }; });
  }
  if (freq === 'WEEK') {
    var out = [], seen = {};
    days.forEach(function (iso) {
      var k = isoWeekKey_(iso);
      if (seen[k]) { seen[k].last = iso; return; }
      seen[k] = { key: k, label: 'W' + k.slice(-2), date: iso, last: iso };
      out.push(seen[k]);
    });
    return out;
  }
  return [{ key: ym, label: ym.slice(5, 7) + '/' + ym.slice(0, 4), date: days[0], last: days[n - 1] }];
}

function vnMs_(iso, min) { return Date.parse(iso + 'T00:00:00+07:00') + min * 60000; }

/**
 * Mốc bắt đầu và kết thúc (ms) của một kỳ: ca theo giờ ca (ca qua nửa đêm kết thúc ngày hôm sau; ca bắt đầu trước giờ vào ca đầu
 * tiên thuộc ngày hôm sau), ngày từ giờ vào ca đầu tiên tới hôm sau, tuần Thứ Hai–Chủ nhật, tháng trọn tháng.
 * Kỳ chưa kết thúc thì chưa tính là bỏ sót; kỳ chưa bắt đầu để trống. cfg: giờ ca lúc chốt tháng (d1.49), không có thì giờ ca đang cài.
 */
function periodSpan_(freq, per, shift, cfg) {
  var shifts = cfg || shiftsCfg_();
  var dayStart = hhmmMin_(shifts[0].start);
  if (freq === 'SHIFT') {
    var s = shifts.filter(function (x) { return String(x.no) === String(shift); })[0] || shifts[0];
    var a = hhmmMin_(s.start), b = hhmmMin_(s.end);
    var startDate = a < dayStart ? addDaysIso_(per.date, 1) : per.date;
    var endDate = b <= a ? addDaysIso_(startDate, 1) : startDate;
    return { start: vnMs_(startDate, a), end: vnMs_(endDate, b) };
  }
  if (freq === 'DAY') return { start: vnMs_(per.date, dayStart), end: vnMs_(addDaysIso_(per.date, 1), dayStart) };
  if (freq === 'WEEK') {
    var d = new Date(per.date + 'T00:00:00Z');
    var wd = d.getUTCDay() || 7;
    var mon = addDaysIso_(per.date, 1 - wd);
    return { start: vnMs_(mon, dayStart), end: vnMs_(addDaysIso_(mon, 7), dayStart) };
  }
  return { start: vnMs_(per.date, dayStart), end: vnMs_(addDaysIso_(per.last, 1), dayStart) };
}

// ===== 18_checks.js =====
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
      if (it.required !== false && !opts.offday) { c.reqTotal++; if (j.result !== 'EMPTY') c.reqFilled++; }
    }
    if (j.result === 'FAIL') { c.fail++; if (!r.note) errs.push(fieldError_('results.' + i + '.note', 'FAIL_NOTE_REQUIRED')); }
    if (j.result === 'WARN') c.warn++;
    results.push(r);
  });
  return { results: results, counts: c, errs: errs };
}

/** Phần giá trị của một kết quả (so bản cũ – bản mới) */
function resultSig_(r) {
  if (!r) return '';
  return JSON.stringify([r.value === undefined ? null : r.value, r.values || null, r.choice || null, r.pass === undefined ? null : r.pass, r.text || '', r.note || '']);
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

// ===== 19_review.js =====
/* 19_review: việc của Trưởng bộ phận — xử lý mục Không đạt, ghi lý do máy bỏ sót, xác nhận ngày (khóa sửa lượt kiểm ngày đó) */

/** abnormal.resolve {abnormal_id, resolution_vi|resolution_zh} — đánh dấu Đã xử lý kèm cách xử lý */
function abnormalResolve_(ctx) {
  var p = ctx.req.payload || {};
  var cur = isUuidV4_(p.abnormal_id) ? findOne_('Abnormals', 'abnormal_id', p.abnormal_id) : null;
  if (!cur) throw apiError_('NOT_FOUND');
  assertMachineArea_(ctx, findOne_('Machines', 'machine_id', cur.machine_id));
  var errs = [];
  requireOneLang_(errs, p, null, 'resolution');
  if (errs.length) throw validationError_(errs);
  var tr = applyTranslations_('Abnormals', ['resolution'], p, cur);
  return executeWrite_(ctx, {
    entity_type: 'ABNORMAL', entity_id: p.abnormal_id,
    build: function () {
      var now = findOne_('Abnormals', 'abnormal_id', p.abnormal_id);
      assertVersion_(ctx, now, 'ABNORMAL', 'Abnormals');
      if (now.status !== 'OPEN') throw validationError_([fieldError_('status', 'STATUS_INVALID')]);
      // Năm đã lưu trữ (d1.49): lượt còn Không đạt chưa xử lý được giữ lại trong app để xử lý nốt
      assertMonthOpen_(now.work_date, macAreaYm_(findOne_('Machines', 'machine_id', now.machine_id), String(now.work_date).slice(0, 7)), 'work_date', true);
      var row = Object.assign({}, now, tr.values, { status: 'RESOLVED', resolved_by: ctx.user.user_id, resolved_at: isoVN_(now_()), i18n_meta: tr.meta });
      delete row.__row;
      cUpdate_(ctx, row);
      return {
        writes: [{ sheet: 'Abnormals', mode: 'update', row: row }],
        result: { abnormal: projectRow_(ctx, row), record_version: row.record_version }, record_version: row.record_version,
        audit: { entity_type: 'ABNORMAL', entity_id: p.abnormal_id, before_json: { status: 'OPEN' }, after_json: { status: 'RESOLVED', resolution_vi: row.resolution_vi } }
      };
    }
  });
}

/** missed.reason {missed_id, assignment_id, work_date, shift, reason_vi|reason_zh} — lý do máy bỏ sót một kỳ */
function missedReason_(ctx) {
  var p = ctx.req.payload || {};
  if (!isUuidV4_(p.missed_id)) throw validationError_([fieldError_('missed_id', 'ID_INVALID')]);
  var cur = findOne_('MissedReasons', 'missed_id', p.missed_id);
  var asg = findOne_('Assignments', 'assignment_id', cur ? cur.assignment_id : p.assignment_id);
  var tpl = asg ? findOne_('Templates', 'template_id', asg.template_id) : null;
  if (!asg || !tpl) throw validationError_([fieldError_('assignment_id', 'NOT_ASSIGNED')]);
  assertMachineArea_(ctx, findOne_('Machines', 'machine_id', asg.machine_id));
  var wd = cur ? cur.work_date : trimStr_(p.work_date);
  var shift = cur ? String(cur.shift || '') : (tpl.frequency === 'SHIFT' ? trimStr_(p.shift) : '');
  var errs = [];
  requireOneLang_(errs, p, null, 'reason');
  if (!isDateStr_(wd) || wd > todayVN_()) errs.push(fieldError_('work_date', 'PERIOD_INVALID'));
  if (!cur && tpl.frequency === 'SHIFT' && tplShifts_(tpl).indexOf(shift) < 0) errs.push(fieldError_('shift', 'PERIOD_INVALID'));
  if (errs.length) throw validationError_(errs);
  var periodKey = periodKey_(tpl.frequency, wd, shift);
  var tr = applyTranslations_('MissedReasons', ['reason'], p, cur);
  return executeWrite_(ctx, {
    entity_type: 'MISSED', entity_id: p.missed_id,
    build: function () {
      var mac = findOne_('Machines', 'machine_id', asg.machine_id);
      assertMonthOpen_(wd, macAreaYm_(mac, wd.slice(0, 7)), 'work_date');
      var now = findOne_('MissedReasons', 'missed_id', p.missed_id);
      if (now) { assertVersion_(ctx, now, 'MISSED', 'MissedReasons'); assertSpillOpen_(now, mac, 'work_date'); }
      else {
        var hasRun = findAllWhere2_('Runs', 'period_key', periodKey, 'assignment_id', asg.assignment_id).some(function (r) { return !r.archived_at; });
        if (hasRun) throw validationError_([fieldError_('period_key', 'STATUS_INVALID')]);
        // Mỗi kỳ một lý do (d1.46): người khác đã ghi trước → trả lý do đó để app hiện, không thêm dòng thứ hai
        var dup = findAllWhere2_('MissedReasons', 'period_key', periodKey, 'assignment_id', asg.assignment_id).filter(function (r) { return !r.archived_at; })[0];
        if (dup) throw apiError_('VALIDATION_ERROR', { existing: projectRow_(ctx, dup) }, [fieldError_('period_key', 'MISSED_EXISTS')]);
      }
      var row = Object.assign({}, now || {}, tr.values, {
        missed_id: p.missed_id, assignment_id: asg.assignment_id, machine_id: asg.machine_id, template_id: asg.template_id,
        period_key: periodKey, work_date: wd, shift: shift, recorded_by: ctx.user.user_id, recorded_at: isoVN_(now_()), i18n_meta: tr.meta
      });
      delete row.__row;
      if (now) cUpdate_(ctx, row); else cNew_(ctx, row);
      return {
        writes: [{ sheet: 'MissedReasons', mode: now ? 'update' : 'insert', row: row }],
        result: { missed: projectRow_(ctx, row), record_version: row.record_version }, record_version: row.record_version,
        audit: { entity_type: 'MISSED', entity_id: p.missed_id, before_json: null, after_json: { period_key: periodKey, machine_id: asg.machine_id, reason_vi: row.reason_vi } }
      };
    }
  });
}

/** Xác nhận / bỏ xác nhận ngày của tháng đã chốt (d1.22) → MONTH_LOCKED; '*' (cả ngày) bị chặn khi có khu vực nào đã chốt tháng */
function dayMonthOpen_(wd, areaIds) {
  var ym = String(wd).slice(0, 7);
  assertNotArchived_(wd, 'work_date');
  var locks = activeLocks_().filter(function (l) { return l.ym === ym; });
  if (!locks.length) return;
  areaIds.forEach(function (a) {
    if (a === '*' || monthLockOf_(ym, a, locks)) throw validationError_([monthLockedErr_('work_date', ym)]);
  });
}

/** Khu vực xác nhận được khi một phần đã chốt tháng: bỏ khu vực đã chốt; '*' → các khu vực còn mở có máy đang dùng hoặc có lượt kiểm ngày đó. Không còn khu vực nào thì trả nguyên */
function dayOpenAreas_(ym, want, macs, macArea, runs) {
  var locks = activeLocks_().filter(function (l) { return l.ym === ym; });
  if (!locks.length) return want;
  var areasBy = areasById_(), list = want;
  if (want.indexOf('*') >= 0) {
    list = [];
    var ran = {};
    runs.forEach(function (r) { ran[r.machine_id] = true; });
    macs.forEach(function (m) { var a = String(macArea[m.machine_id] || ''); if ((m.active || ran[m.machine_id]) && list.indexOf(a) < 0) list.push(a); });
  }
  var open = list.filter(function (a) { return !lockCovering_(locks, a, areasBy); });
  return open.length ? open.sort() : want;
}

/**
 * day.confirm {work_date, area_ids?} (nhập lại PIN) — Trưởng bộ phận xác nhận ngày cho khu vực mình phụ trách.
 * Người không gán khu vực xác nhận cho mọi khu vực (area_id = '*'). Ngày đã xác nhận: lượt kiểm ngày đó khóa sửa.
 * Không chỉ rõ khu vực mà một phần đã chốt tháng (d1.49): xác nhận các khu vực còn lại — trước đây cả ngày bị chặn, việc nằm mãi ở Chờ xử lý.
 */
function dayConfirm_(ctx) {
  var p = ctx.req.payload || {};
  var wd = trimStr_(p.work_date);
  if (!isDateStr_(wd)) throw validationError_([fieldError_('work_date', 'INVALID_DATE')]);
  if (wd > todayVN_()) throw validationError_([fieldError_('work_date', 'FUTURE_DATE')]);
  var mine = userAreas_(ctx.user);
  var given = Array.isArray(p.area_ids) && p.area_ids.length > 0;
  var want = given ? p.area_ids.map(String) : (mine.length ? mine : ['*']);
  if (mine.length && want.some(function (a) { return mine.indexOf(a) < 0; })) throw apiError_('FORBIDDEN');
  // Khu vực gửi đích danh phải có thật (kể cả đã ngừng dùng), như month.lock (d1.53)
  if (given) {
    var known = {};
    readRows_('Areas').forEach(function (a) { known[a.area_id] = true; });
    if (want.some(function (a) { return a !== '*' && !own_(known, a); })) throw validationError_([fieldError_('area_ids', 'NOT_FOUND')]);
  }
  return executeWrite_(ctx, {
    entity_type: 'DAY', entity_id: wd,
    build: function () {
      var have = findAll_('DayConfirms', 'work_date', wd).filter(function (c) { return !c.archived_at; });
      var macArea = {}, ym = wd.slice(0, 7), lockRows = lockReady_() ? readRows_('MonthLocks') : [];
      var macs = readRows_('Machines');
      macs.forEach(function (m) { macArea[m.machine_id] = macAreaYm_(m, ym, lockRows); });
      var runs = findAll_('Runs', 'work_date', wd).filter(function (r) { return !r.archived_at; });
      var ask = given ? want : dayOpenAreas_(ym, want, macs, macArea, runs);
      var todo = ask.filter(function (a) { return !have.some(function (c) { return c.area_id === a || c.area_id === '*'; }); });
      if (!todo.length) throw validationError_([fieldError_('work_date', 'ALREADY_CONFIRMED')]);
      dayMonthOpen_(wd, todo);
      var writes = todo.map(function (a) {
        var rs = runs.filter(function (r) { return a === '*' || macArea[r.machine_id] === a; });
        var summary = {
          runs: rs.length, done: rs.filter(function (r) { return r.status === 'DONE'; }).length,
          fail_items: rs.reduce(function (s, r) { return s + (r.fail_count || 0); }, 0),
          warn_items: rs.reduce(function (s, r) { return s + (r.warn_count || 0); }, 0)
        };
        return { sheet: 'DayConfirms', mode: 'insert', row: cNew_(ctx, { confirm_id: uuid_(), work_date: wd, area_id: a, confirmed_by: ctx.user.user_id, confirmed_at: isoVN_(now_()), summary_json: summary }) };
      });
      return {
        writes: writes,
        result: { confirms: writes.map(function (w) { return projectRow_(ctx, w.row); }) },
        audit: { entity_type: 'DAY', entity_id: wd, before_json: null, after_json: { areas: todo } }
      };
    }
  });
}

/**
 * day.unconfirm {work_date, area_ids, reason} (nhập lại PIN) — Trưởng bộ phận bỏ xác nhận ngày (d1.19, người dùng báo 07/12/2026:
 * xác nhận ngày khi còn máy chưa kiểm thì máy đó không kiểm được nữa). area_ids = khu vực của các dòng xác nhận cần bỏ ('*' = cả ngày);
 * người có khu vực phụ trách chỉ bỏ được khu vực của mình (không bỏ được '*'). Dòng xác nhận lưu trữ (archived_at), lý do ghi nhật ký.
 */
function dayUnconfirm_(ctx) {
  var p = ctx.req.payload || {};
  var wd = trimStr_(p.work_date);
  var reason = trimStr_(p.reason).slice(0, 300);
  var errs = [];
  if (!isDateStr_(wd)) errs.push(fieldError_('work_date', 'INVALID_DATE'));
  if (!reason) errs.push(fieldError_('reason', 'REQUIRED'));
  if (!Array.isArray(p.area_ids) || !p.area_ids.length) errs.push(fieldError_('area_ids', 'REQUIRED'));
  if (errs.length) throw validationError_(errs);
  var want = p.area_ids.map(String);
  var mine = userAreas_(ctx.user);
  if (mine.length && want.some(function (a) { return a === '*' || mine.indexOf(a) < 0; })) throw apiError_('FORBIDDEN');
  return executeWrite_(ctx, {
    entity_type: 'DAY', entity_id: wd,
    build: function () {
      var rows = findAll_('DayConfirms', 'work_date', wd).filter(function (c) { return !c.archived_at && want.indexOf(String(c.area_id)) >= 0; });
      if (!rows.length) throw validationError_([fieldError_('work_date', 'NOT_CONFIRMED')]);
      dayMonthOpen_(wd, rows.map(function (c) { return String(c.area_id); }));
      var nowIso = isoVN_(now_());
      var writes = rows.map(function (c) {
        var row = Object.assign({}, c, { archived_at: nowIso });
        delete row.__row;
        cUpdate_(ctx, row);
        return { sheet: 'DayConfirms', mode: 'update', row: row };
      });
      return {
        writes: writes,
        result: { removed: rows.map(function (c) { return c.confirm_id; }) },
        audit: { entity_type: 'DAY', entity_id: wd, before_json: { areas: rows.map(function (c) { return c.area_id; }) }, after_json: { areas: [], reason: reason } }
      };
    }
  });
}

// ===== 20_users.js =====
/* 20_users: quản trị người dùng (lấy từ M&E; thay vai trò con bằng khu vực phụ trách).
 * Giới hạn: không thao tác lên chính mình; không thao tác lên owner trừ khi người làm là owner;
 * không hạ cấp/khóa cấp 4 cuối cùng còn active; mọi thay đổi tăng auth_version, trừ user.unlock.
 * PIN tạm chỉ trả một lần trong phản hồi: không ghi Operations.result_json/intent, AuditLogs, log. */

var EMP_CODE_RE_ = /^[A-Z0-9][A-Z0-9._-]{0,39}$/;
var EMAIL_RE_ = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/** Bản ghi người dùng gửi client: không bao giờ có pin_hash/salt; C3 không thấy email, lịch sử đăng nhập */
function projectUser_(ctx, u, sessionsByUser) {
  var t = now_().getTime();
  var lu = parseTime_(u.locked_until);
  var o = {
    user_id: u.user_id, employee_code: u.employee_code, display_name: u.display_name, role_level: Number(u.role_level),
    area_ids: areaList_(u.area_ids), active: !!u.active, is_system_owner: !!u.is_system_owner,
    pin_locked: !!(lu && lu.getTime() > t), locked_until: lu && lu.getTime() > t ? u.locked_until : '',
    must_change_pin: !!u.must_change_pin, temp_pin_expires_at: u.must_change_pin ? u.temp_pin_expires_at : '',
    record_version: u.record_version || 1, created_at: u.created_at, updated_at: u.updated_at
  };
  if (Number(ctx.user.role_level) >= 4) {
    o.email = u.email || '';
    o.last_login_at = u.last_login_at || '';
    o.pin_changed_at = u.pin_changed_at || '';
    o.active_sessions = sessionsByUser ? (sessionsByUser[u.user_id] || 0) : undefined;
  }
  return o;
}

function userView_(ctx) {
  var sess = null;
  if (Number(ctx.user.role_level) >= 4) {
    sess = {};
    var t = now_().getTime();
    readRows_('Sessions').forEach(function (s) {
      if (s.session_kind === 'FULL' && isSessionActive_(s, t)) sess[s.user_id] = (sess[s.user_id] || 0) + 1;
    });
  }
  var items = readRows_('Users').map(function (u) { return projectUser_(ctx, u, sess); });
  items.sort(function (a, b) { return String(a.employee_code).localeCompare(String(b.employee_code)); });
  return { items: items, me: ctx.user.user_id };
}

/** Kiểm cấp và khu vực phụ trách. Trả chuỗi area_ids đã chuẩn hóa (rỗng = mọi khu vực) */
function validateRole_(p, errs) {
  var lvl = Number(p.role_level);
  if (!(lvl >= 1 && lvl <= 4 && Math.floor(lvl) === lvl)) { errs.push(fieldError_('role_level', 'INVALID_VALUE')); return ''; }
  var list = Array.isArray(p.area_ids) ? p.area_ids.map(String) : areaList_(p.area_ids);
  var have = {};
  readRows_('Areas').forEach(function (a) { have[a.area_id] = true; });
  var out = [];
  list.forEach(function (a) {
    if (!own_(have, a)) errs.push(fieldError_('area_ids', 'NOT_FOUND'));
    else if (out.indexOf(a) < 0) out.push(a);
  });
  return out.join(',');
}

/** Người đích của thao tác quản trị: tồn tại, không phải mình, owner chỉ owner thao tác */
function adminTarget_(ctx, userId) {
  if (!isUuidV4_(userId)) throw validationError_([fieldError_('user_id', 'ID_INVALID')]);
  var u = findOne_('Users', 'user_id', userId);
  if (!u) throw apiError_('NOT_FOUND');
  if (u.user_id === ctx.user.user_id) throw validationError_([fieldError_('user_id', 'SELF_ACTION')]);
  if (u.is_system_owner && !ctx.user.is_system_owner) throw apiError_('FORBIDDEN');
  return u;
}

/** Còn cấp 4 active nào khác ngoài người này không */
function otherActiveAdmin_(userId) {
  return readRows_('Users').some(function (u) { return u.user_id !== userId && u.active && Number(u.role_level) === 4; });
}

/** So expected_version (không lộ dòng Users ra phản hồi lỗi) */
function assertUserVersion_(ctx, u) {
  var ev = ctx.req.expected_version;
  if (ev === undefined || ev === null || Number(ev) !== Number(u.record_version || 1)) {
    throw apiError_('VERSION_CONFLICT', { entity_type: 'USER', server: projectUser_(ctx, u, null), server_version: u.record_version || 1 });
  }
}

/** Thu hồi mọi phiên còn hiệu lực (dưới khóa; ghi Sheet trước, cache sau) */
function revokeUserSessions_(userId, reason) {
  var t = now_().getTime();
  findAll_('Sessions', 'user_id', userId).forEach(function (s) {
    if (isSessionActive_(s, t)) revokeSessionRow_(s, reason || 'AUTH_VERSION');
  });
}

/** Sau khi ghi Users: làm mới cache phiên/người dùng */
function afterUserWrite_(userId, oldAv, newAv) {
  var c = cache_();
  if (newAv !== undefined && newAv !== oldAv) c.put('av:' + userId, String(newAv), 21600);
  c.remove('us:' + userId);
  c.remove('users:dir');
  DB_.userDir = null;
}

/** Trả PIN tạm một lần, chỉ ở lần ghi đầu (gửi lại cùng operation_id không trả lại) */
function withTempPin_(res, box) {
  if (!res || res.code !== 'OK' || !box.pin) return res;
  var out = clone_(res);
  out.data = out.data || {};
  out.data.temp_pin = box.pin;
  return out;
}

/** user.create {user_id, employee_code, display_name, email?, role_level, area_ids[]} — Quản trị, PIN */
function userCreate_(ctx) {
  var p = ctx.req.payload || {};
  var errs = [];
  if (!isUuidV4_(p.user_id)) errs.push(fieldError_('user_id', 'ID_INVALID'));
  var code = normEmpCode_(p.employee_code);
  if (!code) errs.push(fieldError_('employee_code', 'REQUIRED'));
  else if (!EMP_CODE_RE_.test(code)) errs.push(fieldError_('employee_code', 'CODE_INVALID'));
  var name = trimStr_(p.display_name);
  if (!name) errs.push(fieldError_('display_name', 'REQUIRED'));
  if (name.length > 80) errs.push(fieldError_('display_name', 'INVALID_VALUE'));
  var email = trimStr_(p.email).toLowerCase();
  if (email && !EMAIL_RE_.test(email)) errs.push(fieldError_('email', 'INVALID_VALUE'));
  var areas = validateRole_(p, errs);
  if (Number(ctx.req.expected_version || 0) !== 0) errs.push(fieldError_('expected_version', 'INVALID_VALUE'));
  if (errs.length) throw validationError_(errs);
  var box = {};
  var res = executeWrite_(ctx, {
    entity_type: 'USER', entity_id: p.user_id,
    build: function () {
      if (findRowNums_('Users', 'user_id', p.user_id).length) throw validationError_([fieldError_('user_id', 'ID_EXISTS')]);
      if (findRowNums_('Users', 'employee_code', code).length) throw validationError_([fieldError_('employee_code', 'CODE_DUPLICATE')]);
      var pin = randomPin_(code);
      var rec = newPinRecord_(pin);
      var nowIso = isoVN_(now_());
      var exp = isoVN_(new Date(now_().getTime() + setting_('temp_pin_hours') * 3600000));
      var row = {
        user_id: p.user_id, employee_code: code, display_name: name, email: email, role_level: Number(p.role_level), active: true,
        pin_hash: rec.pin_hash, salt: rec.salt, pin_hash_version: rec.pin_hash_version, failed_attempts: 0, locked_until: '',
        created_at: nowIso, updated_at: nowIso, auth_version: 1, is_system_owner: false, must_change_pin: true,
        temp_pin_expires_at: exp, pin_changed_at: '', failed_window_started_at: '', last_login_at: '', record_version: 1,
        created_by: ctx.user.user_id, updated_by: ctx.user.user_id, area_ids: areas
      };
      var writes = [{ sheet: 'Users', mode: 'insert', row: row }];
      box.pin = pin;
      return {
        writes: writes, noReplay: true,
        result: { entity_type: 'USER', entity_id: p.user_id, employee_code: code, temp_pin_expires_at: exp, record_version: 1 },
        record_version: 1,
        audit: { entity_type: 'USER', entity_id: p.user_id, before_json: null, after_json: { employee_code: code, display_name: name, role_level: row.role_level, area_ids: areas, temp_pin_issued: true } }
      };
    }
  });
  afterUserWrite_(p.user_id);
  return withTempPin_(res, box);
}

/** user.setRole {user_id, role_level, area_ids[], display_name?, email?} — đổi cấp/khu vực (tăng auth_version) */
function userSetRole_(ctx) {
  var p = ctx.req.payload || {};
  var errs = [];
  var areas = validateRole_(p, errs);
  var name = p.display_name !== undefined ? trimStr_(p.display_name) : null;
  if (name !== null && (!name || name.length > 80)) errs.push(fieldError_('display_name', name ? 'INVALID_VALUE' : 'REQUIRED'));
  var email = p.email !== undefined ? trimStr_(p.email).toLowerCase() : null;
  if (email && !EMAIL_RE_.test(email)) errs.push(fieldError_('email', 'INVALID_VALUE'));
  if (errs.length) throw validationError_(errs);
  var av = {};
  var res = executeWrite_(ctx, {
    entity_type: 'USER', entity_id: p.user_id,
    build: function () {
      var u = adminTarget_(ctx, p.user_id);
      assertUserVersion_(ctx, u);
      var lvl = Number(p.role_level);
      if (Number(u.role_level) === 4 && lvl !== 4 && u.active && !otherActiveAdmin_(u.user_id)) throw validationError_([fieldError_('role_level', 'LAST_ADMIN')]);
      var before = { role_level: Number(u.role_level), area_ids: u.area_ids || '', display_name: u.display_name, email: u.email ? 'set' : '' };
      var row = clone_(u); delete row.__row;
      row.role_level = lvl;
      row.area_ids = areas;
      if (name !== null) row.display_name = name;
      if (email !== null) row.email = email;
      av.old = u.auth_version || 0;
      row.auth_version = av.old + 1;
      av.new = row.auth_version;
      row.record_version = (u.record_version || 1) + 1;
      row.updated_at = isoVN_(now_()); row.updated_by = ctx.user.user_id;
      var writes = [{ sheet: 'Users', mode: 'update', row: row }];
      revokeUserSessions_(u.user_id, 'AUTH_VERSION');
      return {
        writes: writes, noReplay: true,
        result: { entity_type: 'USER', entity_id: u.user_id, record_version: row.record_version },
        record_version: row.record_version,
        audit: { entity_type: 'USER', entity_id: u.user_id, before_json: before, after_json: { role_level: lvl, area_ids: areas, display_name: row.display_name, email: row.email ? 'set' : '' } }
      };
    }
  });
  afterUserWrite_(p.user_id, av.old, av.new);
  return res;
}

/** Khung chung cho lock/unlock/resetPin/revokeSessions */
function userAdminOp_(ctx, kind) {
  var p = ctx.req.payload || {};
  var reason = trimStr_(p.reason);
  if (kind === 'LOCK' && !reason) throw validationError_([fieldError_('reason', 'REQUIRED')]);
  var av = {}, box = {};
  var res = executeWrite_(ctx, {
    entity_type: 'USER', entity_id: p.user_id,
    build: function () {
      var u = adminTarget_(ctx, p.user_id);
      assertUserVersion_(ctx, u);
      var row = clone_(u); delete row.__row;
      var nowIso = isoVN_(now_());
      var before, after;
      av.old = u.auth_version || 0;
      if (kind === 'LOCK') {
        if (Number(u.role_level) === 4 && u.active && !otherActiveAdmin_(u.user_id)) throw validationError_([fieldError_('user_id', 'LAST_ADMIN')]);
        row.active = false;
        before = { active: !!u.active }; after = { active: false };
      } else if (kind === 'UNLOCK') {
        // Mở khóa: bật lại tài khoản và xóa khóa do nhập sai PIN; không tăng auth_version
        row.active = true; row.failed_attempts = 0; row.failed_window_started_at = ''; row.locked_until = '';
        before = { active: !!u.active, pin_locked: !!u.locked_until }; after = { active: true, pin_locked: false };
      } else if (kind === 'RESET_PIN') {
        var pin = randomPin_(u.employee_code);
        var rec = newPinRecord_(pin);
        row.pin_hash = rec.pin_hash; row.salt = rec.salt; row.pin_hash_version = rec.pin_hash_version;
        row.must_change_pin = true;
        row.temp_pin_expires_at = isoVN_(new Date(now_().getTime() + setting_('temp_pin_hours') * 3600000));
        row.failed_attempts = 0; row.failed_window_started_at = ''; row.locked_until = '';
        box.pin = pin;
        before = { must_change_pin: !!u.must_change_pin }; after = { must_change_pin: true, temp_pin_issued: true };
      } else {
        before = { auth_version: av.old }; after = { sessions_revoked: true };
      }
      if (kind !== 'UNLOCK') row.auth_version = av.old + 1;
      av.new = row.auth_version || 0;
      row.record_version = (u.record_version || 1) + 1;
      row.updated_at = nowIso; row.updated_by = ctx.user.user_id;
      if (kind !== 'UNLOCK') revokeUserSessions_(u.user_id, 'AUTH_VERSION');
      var result = { entity_type: 'USER', entity_id: u.user_id, record_version: row.record_version };
      if (kind === 'RESET_PIN') result.temp_pin_expires_at = row.temp_pin_expires_at;
      return {
        writes: [{ sheet: 'Users', mode: 'update', row: row }], noReplay: true,
        result: result, record_version: row.record_version,
        audit: { entity_type: 'USER', entity_id: u.user_id, before_json: before, after_json: after, reason: reason }
      };
    }
  });
  afterUserWrite_(p.user_id, av.old, av.new);
  return withTempPin_(res, box);
}

function userLock_(ctx) { return userAdminOp_(ctx, 'LOCK'); }
function userUnlock_(ctx) { return userAdminOp_(ctx, 'UNLOCK'); }
function userResetPin_(ctx) { return userAdminOp_(ctx, 'RESET_PIN'); }
function userRevokeSessions_(ctx) { return userAdminOp_(ctx, 'REVOKE'); }

// ===== 21_i18n.js =====
/* 21_i18n: từ điển thuật ngữ khi dịch, gợi ý dịch, dịch bù (lấy từ M&E).
 * Thuật ngữ chỉ dùng dòng active có approved_by; cả chuỗi trùng → GLOSSARY; chứa thuật ngữ → token ⟦n⟧ rồi dịch. */

/** Thuật ngữ đã duyệt, cache 600 giây (3.9) */
function glossaryTerms_() {
  if (DB_.glossary) return DB_.glossary;
  var c = cache_().get('glossary:approved');
  var list;
  if (c) {
    list = JSON.parse(c);
  } else {
    list = readRows_('Glossary').filter(function (g) {
      return g.active && g.approved_by && !g.archived_at && trimStr_(g.term_vi) && trimStr_(g.term_zh);
    }).map(function (g) { return { vi: trimStr_(g.term_vi), zh: trimStr_(g.term_zh) }; });
    try { cache_().put('glossary:approved', JSON.stringify(list), 600); } catch (e) { /* quá cỡ: đọc lại lần sau */ }
  }
  DB_.glossary = list;
  return list;
}

function normTerm_(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function escapeRe_(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Cả chuỗi trùng một thuật ngữ: trả bản đích, không thì null */
function glossaryExact_(text, src, tgt) {
  var n = normTerm_(text);
  if (!n) return null;
  var terms = glossaryTerms_();
  for (var i = 0; i < terms.length; i++) if (normTerm_(terms[i][src]) === n) return terms[i][tgt];
  return null;
}

/** Mã hiển thị, model/serial dạng mã, số kèm đơn vị: giữ nguyên qua token */
var KEEP_RE_ = /\b[A-Z]{1,6}-[0-9A-Z]{2,}(?:-[0-9A-Z]+)*\b|\d+(?:[.,]\d+)?\s?(?:kVA|kWh|kW|kg\/h|t\/h|m³\/h|m3\/h|MPa|bar|°C|Hz|mm\/s|mm|kg|dB|rpm|MΩ|V|A)(?![A-Za-z])/g;

/**
 * Dịch có thuật ngữ (2.3 quy tắc 4). Trả {text, state: 'GLOSSARY'|'MACHINE'} hoặc null khi dịch lỗi.
 * Người gọi kiểm mtEnabled_ trước khi cần dịch máy.
 */
function translateText_(text, src, tgt) {
  var exact = glossaryExact_(text, src, tgt);
  if (exact) return { text: exact, state: 'GLOSSARY' };
  var tokens = [];
  var put = function (v) { tokens.push(v); return '⟦' + (tokens.length - 1) + '⟧'; };
  var work = String(text);
  glossaryTerms_().filter(function (t) { return t[src]; })
    .sort(function (a, b) { return b[src].length - a[src].length; })
    .forEach(function (t) {
      work = work.replace(new RegExp(escapeRe_(t[src]), 'gi'), function () { return put(t[tgt]); });
    });
  work = work.replace(KEEP_RE_, function (m) { return put(m); });
  var out = mtTranslate_(work, src, tgt);
  if (!out) return null;
  // Máy dịch hay thêm "。"/"." cuối câu cho nhãn ngắn ("Kiểm tra dầu" → "检查机油。"): nguồn không có thì bỏ
  if (!/[.。!?！？…]\s*$/.test(String(text))) out = String(out).replace(/\s*[。.]\s*$/, '');
  if (!tokens.length) return { text: out, state: 'MACHINE' };
  // Thiếu hoặc thừa token → coi như dịch lỗi
  var seen = {};
  var bad = false;
  var res = out.replace(/⟦\s*(\d+)\s*⟧/g, function (m, d) {
    var i = Number(d);
    if (i >= tokens.length || seen[i]) { bad = true; return m; }
    seen[i] = true;
    return tokens[i];
  });
  if (bad || Object.keys(seen).length !== tokens.length) return null;
  return { text: res, state: 'MACHINE' };
}

/** Bảng có dịch máy (dịch bù) — trường gốc */
var MT_SHEETS_ = {
  LibraryItems: ['name', 'std_text', 'how'], Templates: ['name', 'note'], TemplateItems: ['name', 'std_text', 'how'],
  Abnormals: ['resolution'], MissedReasons: ['reason'],
  // Điện nước (d1.9): tên/vị trí đồng hồ, ghi chú chỉ số (nhập Excel để dịch nền), ghi chú sự kiện
  Meters: ['name', 'position'], MeterReadings: ['note'], MeterEvents: ['note']
};

/**
 * Dịch một trường PENDING của một dòng và ghi (không tăng record_version, 2.3 quy tắc 8).
 * Gọi ngoài khóa ghi; ghi dưới khóa sau khi so lại bản gốc. Trả true nếu đã ghi.
 */
function fillPendingField_(sheet, r, f, actorId, opId) {
  var m = r.i18n_meta && r.i18n_meta[f];
  if (!m || m.state !== 'PENDING') return false;
  var tgt = m.src === 'vi' ? 'zh' : 'vi';
  var srcText = trimStr_(r[f + '_' + m.src]);
  if (!srcText) return false;
  var tr = translateText_(srcText, m.src, tgt);
  if (!tr) return false;
  var key = sheetSchema_(sheet).key;
  return withWriteLock_(function () {
    var rn = findRowNums_(sheet, key, r[key])[0];
    if (!rn) return false;
    var cur = readRowAt_(sheet, rn);
    if (trimStr_(cur[f + '_' + m.src]) !== srcText) return false;
    var meta = cur.i18n_meta || {};
    if (!meta[f] || meta[f].state !== 'PENDING') return false;
    meta[f] = { src: m.src, state: tr.state, at: isoVN_(now_()) };
    var st = readState_();
    var rev = Number(stateGet_(st, 'sync_revision', 0)) + 1;
    var upd = { i18n_meta: meta };
    if (sheetSchema_(sheet).cols.indexOf('sync_revision') >= 0) upd.sync_revision = rev;
    upd[f + '_' + tgt] = tr.text;
    writeCells_(sheet, rn, upd);
    var su = { sync_revision: ['INT', rev] };
    su['table_rev.' + sheet] = ['INT', rev];
    stateWrite_(st, su, actorId);
    writeAudit_({ user_id: actorId, action: 'i18n.machineTranslate', entity_type: sheet, entity_id: r[key], before_json: null, after_json: { field: f, state: tr.state }, operation_id: opId || '', auth_basis: actorId === SYSTEM_USER ? 'SYSTEM' : 'ROLE_LEVEL' });
    return true;
  });
}

/** Mỗi 3 giờ: dịch bù trường PENDING; dịch bù không tăng record_version */
function runBackgroundJobs() {
  if (prop_('MAINTENANCE_MODE') === 'true') return;
  var t0 = Date.now();
  dbReset_();
  // Dọn phiên, nhật ký đăng nhập, thao tác cũ (tối đa 1 lần/ngày); lỗi không chặn dịch bù
  try { cleanupOld_(false); } catch (e) { console.warn('cleanupOld_ ' + (e && e.message || e)); }
  try { resumeStaleOps_(); } catch (e) { console.warn('resumeStaleOps_ ' + (e && e.message || e)); }
  try { recomputePartialRunsOnce_(); } catch (e) { console.warn('recomputePartialRunsOnce_ ' + (e && e.message || e)); }
  if (!mtEnabled_()) { recordTriggerRun_('runBackgroundJobs', t0); return; }
  var done = 0;
  Object.keys(MT_SHEETS_).forEach(function (sheet) {
    if (Date.now() - t0 > 150000) return;
    // Sheet điện nước chỉ có sau migrateSchema
    if ((sheet === 'Meters' || sheet === 'MeterReadings') && !meterReady_()) return;
    if (sheet === 'MeterEvents' && !meterEventReady_()) return;
    readRows_(sheet).forEach(function (r) {
      if (Date.now() - t0 > 150000 || !r.i18n_meta || !mtEnabled_()) return;
      MT_SHEETS_[sheet].forEach(function (f) {
        if (fillPendingField_(sheet, r, f, SYSTEM_USER)) done++;
      });
    });
  });
  recordTriggerRun_('runBackgroundJobs', t0);
  log_('runBackgroundJobs: dịch bù ' + done + ' trường.');
}

/* ---------------- Gợi ý dịch ---------------- */

/** i18n.suggest {text, from}: trả bản dịch gợi ý, không lưu gì (form mẫu, thư viện hạng mục) */
function i18nSuggest_(ctx) {
  var p = ctx.req.payload || {};
  var from = p.from === 'zh' ? 'zh' : 'vi', to = from === 'vi' ? 'zh' : 'vi';
  var text = trimStr_(p.text);
  if (!text) throw validationError_([fieldError_('text', 'REQUIRED')]);
  if (text.length > 2000) throw validationError_([fieldError_('text', 'INVALID_VALUE')]);
  if (!setting_('machine_translation_enabled')) throw apiError_('FEATURE_NOT_ENABLED');
  var tr = translateText_(text, from, to);
  if (!tr) throw apiError_('SERVER_BUSY');
  return { text: tr.text, from: from, to: to, state: tr.state };
}

// ===== 23_backup.js =====
/* 23_backup: sao lưu có kiểm chứng (hằng tuần + Sao lưu ngay), lấy từ M&E.
 * Bản sao ở thư mục Backups riêng tư: <yyyy-mm-dd_HHmm>/ gồm 2 spreadsheet + manifest.json.
 * ScriptProperties không nằm trong bản sao. Không chép ảnh. Khôi phục: adminRestoreBackup (chạy từ trình soạn, HUONG_DAN mục Khôi phục). */

/** Sheet ghi không qua sync_revision (đăng nhập, phiên): không dùng để kiểm chứng số dòng */
var BACKUP_VOLATILE_ = { AuthAttempts: 1, Sessions: 1, AuditLogs: 1, Operations: 1 };

function backupRoot_() {
  var id = prop_('DRIVE_BACKUP_FOLDER_ID');
  if (!id) throw new Error('Chưa có DRIVE_BACKUP_FOLDER_ID');
  return DriveApp.getFolderById(id);
}

/** Số dòng dữ liệu (trừ tiêu đề) từng sheet đã biết của một spreadsheet */
function countRows_(ss, out) {
  ss.getSheets().forEach(function (sh) {
    if (SHEETS[sh.getName()]) out[sh.getName()] = Math.max(0, sh.getLastRow() - 1);
  });
  return out;
}

function backupStamp_(d) {
  var iso = isoVN_(d);
  return iso.slice(0, 10) + '_' + iso.slice(11, 13) + iso.slice(14, 16);
}

/** Đọc manifest.json của một thư mục sao lưu, null nếu không có/hỏng */
function readManifest_(folder) {
  var it = folder.getFilesByName('manifest.json');
  if (!it.hasNext()) return null;
  try { return JSON.parse(it.next().getBlob().getDataAsString()); } catch (e) { return null; }
}

/** Danh sách thư mục sao lưu, mới nhất trước: [{folder, name, manifest}] */
function listBackups_() {
  var out = [];
  var it = backupRoot_().getFolders();
  while (it.hasNext()) {
    var f = it.next();
    if (!/^\d{4}-\d{2}-\d{2}_\d{4}/.test(f.getName())) continue;
    out.push({ folder: f, name: f.getName(), manifest: readManifest_(f) });
  }
  out.sort(function (a, b) { return a.name < b.name ? 1 : a.name > b.name ? -1 : 0; });
  return out;
}

/**
 * Trigger chạy một lần của backupData (Sao lưu ngay, chạy lại sau INCONSISTENT) còn trong danh sách trigger của dự án. Trigger đã mất
 * (xóa tay, cài lại trigger) thì không tính (d1.54: trước đây Sao lưu ngay báo "đang chờ" tới lần sao lưu tuần sau).
 */
function oneShotIds_() {
  var ids;
  try { ids = JSON.parse(prop_('BACKUP_ONESHOT_IDS') || '[]'); } catch (e) { return []; }
  if (!ids.length) return ids;
  var live = {};
  ScriptApp.getProjectTriggers().forEach(function (t) { live[t.getUniqueId()] = true; });
  return ids.filter(function (id) { return live[id]; });
}
function scheduleBackupOnce_(afterMs) {
  var t = ScriptApp.newTrigger('backupData').timeBased().after(afterMs).create();
  var ids = oneShotIds_();
  ids.push(t.getUniqueId());
  setProp_('BACKUP_ONESHOT_IDS', JSON.stringify(ids));
  return t.getUniqueId();
}
function clearOneShotTriggers_() {
  if (!prop_('BACKUP_ONESHOT_IDS') || prop_('BACKUP_ONESHOT_IDS') === '[]') return;
  var ids = oneShotIds_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'backupData' && ids.indexOf(t.getUniqueId()) >= 0) ScriptApp.deleteTrigger(t);
  });
  setProp_('BACKUP_ONESHOT_IDS', '[]');
}

/**
 * Trigger hằng tuần và "Sao lưu ngay" (6.5.4). Chạy được cả khi bảo trì (thủ tục khôi phục bước 2).
 * VERIFIED: số dòng bản sao khớp và sync_revision không đổi; INCONSISTENT: có ghi trong lúc chép (chạy lại một lần sau 15 phút);
 * FAILED: lỗi hoặc số dòng lệch khi không có ghi.
 */
function backupData() {
  var t0 = Date.now();
  try { return backupDataRun_(); } finally { recordTriggerRun_('backupData', t0); }
}

function backupDataRun_() {
  clearOneShotTriggers_();
  var isRetry = prop_('BACKUP_RETRY_PENDING') === 'true';
  if (isRetry) delProp_('BACKUP_RETRY_PENDING');
  dbReset_();
  var started = now_();
  var stamp = backupStamp_(started);
  var root = backupRoot_();
  var folder = root.createFolder(stamp);
  // Mọi bước sau khi có thư mục đều trong try: lỗi gì cũng ghi được manifest FAILED kèm lý do
  var manifest = {
    app_id: APP_ID, created_at: isoVN_(started), folder: stamp, server_version: SERVER_VERSION, retry: isRetry,
    status: 'FAILED', consistent: false, counts: {}, copied_counts: {}, files: {}
  };
  try {
    var st0 = readState_();
    var rev0 = Number(stateGet_(st0, 'sync_revision', 0));
    var bizId = prop_('BUSINESS_SPREADSHEET_ID'), secId = prop_('SECURITY_SPREADSHEET_ID');
    manifest.env = envName_();
    manifest.schema_version = stateGet_(st0, 'schema_version', SCHEMA_VERSION);
    manifest.dataset_epoch = sysProps_().dataset_epoch;
    manifest.sync_revision = rev0;
    countRows_(SpreadsheetApp.openById(bizId), manifest.counts);
    countRows_(SpreadsheetApp.openById(secId), manifest.counts);
    manifest.documents = manifest.counts.Documents || 0;
    var bizCopy = DriveApp.getFileById(bizId).makeCopy(NAME_PREFIX + 'NghiepVu_' + stamp, folder);
    var secCopy = DriveApp.getFileById(secId).makeCopy(NAME_PREFIX + 'BaoMat_' + stamp, folder);
    manifest.files = { business: bizCopy.getId(), security: secCopy.getId() };
    countRows_(SpreadsheetApp.openById(bizCopy.getId()), manifest.copied_counts);
    countRows_(SpreadsheetApp.openById(secCopy.getId()), manifest.copied_counts);
    dbReset_();
    var rev1 = Number(stateGet_(readState_(), 'sync_revision', 0));
    manifest.sync_revision_end = rev1;
    var mismatch = Object.keys(manifest.counts).filter(function (k) {
      return !BACKUP_VOLATILE_[k] && manifest.counts[k] !== manifest.copied_counts[k];
    });
    manifest.mismatch = mismatch;
    if (rev1 !== rev0) manifest.status = 'INCONSISTENT';
    else manifest.status = mismatch.length ? 'FAILED' : 'VERIFIED';
    manifest.consistent = manifest.status === 'VERIFIED';
  } catch (e) {
    manifest.status = 'FAILED';
    manifest.error = String(e && e.message || e).slice(0, 200);
  }
  manifest.finished_at = isoVN_(now_());
  folder.createFile(Utilities.newBlob(JSON.stringify(manifest, null, 2), 'application/json', 'manifest.json'));
  withWriteLock_(function () {
    var st = readState_();
    stateWrite_(st, {
      last_backup_at: ['DATETIME', manifest.created_at], last_backup_ref: ['STRING', stamp], last_backup_status: ['ENUM', manifest.status]
    }, SYSTEM_USER);
  });
  cache_().remove('sys:state');
  if (manifest.status === 'INCONSISTENT' && !isRetry) {
    setProp_('BACKUP_RETRY_PENDING', 'true');
    scheduleBackupOnce_(15 * 60000);
  }
  var trashed = pruneBackups_();
  log_('backupData: ' + stamp + ' → ' + manifest.status + (trashed ? '; đã chuyển ' + trashed + ' bản cũ vào thùng rác' : '') + '.');
  return manifest;
}

/**
 * Giữ backup_keep_count bản VERIFIED mới nhất; thư mục cũ hơn bản giữ cuối cùng vào thùng rác (chỉ trong Backups). Bản mà máy chủ đang
 * dùng thẳng làm dữ liệu (ai đó trỏ ID vào tệp sao lưu) thì không bao giờ xóa.
 */
function pruneBackups_() {
  var keep = Number(setting_('backup_keep_count') || 8);
  var list = listBackups_();
  var verified = list.filter(function (b) { return b.manifest && b.manifest.status === 'VERIFIED'; });
  if (verified.length <= keep) return 0;
  var cut = verified[keep - 1].name;
  var live = [prop_('BUSINESS_SPREADSHEET_ID'), prop_('SECURITY_SPREADSHEET_ID')];
  var n = 0;
  list.forEach(function (b) {
    var fl = (b.manifest && b.manifest.files) || {};
    if (b.name >= cut || live.indexOf(fl.business) >= 0 || live.indexOf(fl.security) >= 0) return;
    var it = b.folder.getFiles();
    while (it.hasNext()) it.next().setTrashed(true);
    b.folder.setTrashed(true);
    n++;
  });
  return n;
}

/* ---------------- Khôi phục (d1.54, chạy từ trình soạn) ---------------- */

/** Yêu cầu đã vào chờ khóa ghi (tối đa 10 giây, 05_lock) vẫn giữ ID bảng tính cũ: giữ bảo trì lâu hơn thế rồi mới mở */
var RESTORE_DRAIN_MS_ = 12000;

/**
 * Đưa dữ liệu về một bản sao lưu đã kiểm chứng. Chưa đặt RESTORE_REF: in danh sách bản có thể chọn, không làm gì.
 * Có RESTORE_REF (tên thư mục, vd 2026-12-20_0200): bật bảo trì → chép hai bảng tính của bản đó ra bản mới → so số dòng → trỏ máy chủ sang
 * bản mới, đổi thế hệ dữ liệu → tắt bảo trì. Bảng tính đang dùng chỉ đổi tên, không xóa; bản sao lưu không bị đụng tới. Lỗi trước lúc trỏ
 * sang bản mới thì app chạy tiếp với dữ liệu cũ.
 */
function adminRestoreBackup() {
  if (!prop_('DRIVE_BACKUP_FOLDER_ID')) throw new Error('Chưa setup');
  var ref = trimStr_(prop_('RESTORE_REF'));
  var usable = listBackups_().filter(function (b) { return b.manifest && b.manifest.status === 'VERIFIED' && b.manifest.files && b.manifest.files.business; });
  if (!ref) {
    log_('Chưa khôi phục gì. Các bản sao lưu đã kiểm chứng (mới nhất trước):');
    usable.slice(0, 15).forEach(function (b) { log_('  ' + b.name + ' · máy chủ ' + b.manifest.server_version + ' · ' + (b.manifest.counts.Runs || 0) + ' lượt kiểm, ' + (b.manifest.counts.MeterReadings || 0) + ' chỉ số điện nước'); });
    log_('Muốn khôi phục: Cài đặt dự án → Thuộc tính tập lệnh → thêm RESTORE_REF = tên bản (vd ' + (usable[0] ? usable[0].name : '2026-12-20_0200') + ') → Lưu → chạy lại adminRestoreBackup.');
    return null;
  }
  delProp_('RESTORE_REF');
  var pick = usable.filter(function (b) { return b.name === ref; })[0];
  if (!pick) throw new Error('Không có bản sao lưu đã kiểm chứng tên "' + ref + '". Để trống RESTORE_REF rồi chạy lại để xem danh sách.');
  var m = pick.manifest;
  if (m.env && m.env !== envName_()) throw new Error('Bản sao lưu của máy chủ ' + m.env + ', máy chủ này là ' + envName_() + '.');
  if (cmpVersion_(m.schema_version, SCHEMA_VERSION) > 0) throw new Error('Bản sao lưu có cấu trúc ' + m.schema_version + ' mới hơn mã máy chủ (' + SCHEMA_VERSION + '): cài Code.gs mới trước.');
  var wasOn = prop_('MAINTENANCE_MODE') === 'true', switched = false, out;
  // Không qua setMaintenance_: bảng tính đang dùng có thể đã hỏng / bị xóa, chính là lý do khôi phục
  setProp_('MAINTENANCE_MODE', 'true');
  clearSysCaches_();
  try {
    out = withWriteLock_(function () {
      var stamp = backupStamp_(now_());
      var old = [['NghiepVu', 'BUSINESS_SPREADSHEET_ID'], ['BaoMat', 'SECURITY_SPREADSHEET_ID']].map(function (x) { return { name: NAME_PREFIX + x[0] + (envName_() === 'THU' ? '_THU' : ''), id: prop_(x[1]) }; });
      var up = backupRoot_().getParents();
      var parent = up.hasNext() ? up.next() : backupRoot_();
      var biz = DriveApp.getFileById(m.files.business).makeCopy(old[0].name, parent), sec = DriveApp.getFileById(m.files.security).makeCopy(old[1].name, parent);
      var counts = {};
      countRows_(SpreadsheetApp.openById(biz.getId()), counts);
      countRows_(SpreadsheetApp.openById(sec.getId()), counts);
      var bad = Object.keys(m.copied_counts).filter(function (k) { return counts[k] !== m.copied_counts[k]; });
      if (bad.length) throw new Error('Bản chép ra lệch số dòng so với lúc sao lưu: ' + bad.join(', ') + '. Chưa đổi gì, chọn bản khác.');
      PropertiesService.getScriptProperties().setProperties({ BUSINESS_SPREADSHEET_ID: biz.getId(), SECURITY_SPREADSHEET_ID: sec.getId(), DATASET_EPOCH: uuid_() });
      switched = true;
      propsReset_(false);
      dbReset_();
      clearSysCaches_();
      old.forEach(function (o) { try { DriveApp.getFileById(o.id).setName(o.name + ' (thay ' + stamp + ')'); } catch (e) { /* tệp cũ đã mất */ } });
      // Bản đệm người dùng, phiên bản quyền của dữ liệu trước khi khôi phục: còn thì đăng nhập xong vẫn bị báo phiên cũ tới 6 giờ
      var keys = ['users:dir', 'glossary:approved'];
      readRows_('Users').forEach(function (u) { keys.push('us:' + u.user_id, 'av:' + u.user_id); });
      cache_().removeAll(keys);
      if (String(stateGet_(readState_(), 'schema_version', '')) !== SCHEMA_VERSION) migrateSchema();
      stateWrite_(readState_(), {
        dataset_epoch: ['STRING', prop_('DATASET_EPOCH')], last_restore_at: ['DATETIME', isoVN_(now_())], restored_from_ref: ['STRING', ref],
        restored_backup_at: ['DATETIME', m.created_at], restored_by: ['STRING', SYSTEM_USER]
      }, SYSTEM_USER);
      writeAudit_({ user_id: SYSTEM_USER, action: 'system.restore', entity_type: 'SYSTEM', entity_id: 'RESTORE', before_json: null, after_json: { ref: ref, backup_at: m.created_at }, auth_basis: 'OWNER' });
      return { ref: ref, backup_at: m.created_at, counts: counts };
    });
    try { installTriggers(); } catch (e) { log_('Chưa cài lại được trigger (' + (e && e.message) + '): chạy installTriggers.'); }
  } catch (e2) {
    if (!switched) { setProp_('MAINTENANCE_MODE', wasOn ? 'true' : 'false'); clearSysCaches_(); }
    log_(switched ? 'Đã trỏ sang bản khôi phục nhưng còn bước lỗi; app đang ở chế độ bảo trì. Gửi nhật ký này cho người code.' : 'Chưa khôi phục: dữ liệu đang dùng không đổi.');
    throw e2;
  }
  Utilities.sleep(RESTORE_DRAIN_MS_);
  setMaintenance_(wasOn);
  clearSysCaches_();
  log_('Đã khôi phục dữ liệu về bản ' + ref + ' (sao lưu lúc ' + String(m.created_at).slice(0, 16).replace('T', ' ') + '): ' + (out.counts.Runs || 0) + ' lượt kiểm, ' + (out.counts.MeterReadings || 0) + ' chỉ số.');
  log_('Bảng tính trước khi khôi phục vẫn còn trong thư mục ' + NAME_PREFIX + 'HeThong, tên có "(thay …)". Mọi người phải đăng nhập lại. Vào app xem lại số liệu, người dùng, rồi bấm Sao lưu ngay.');
  return out;
}

/* ---------------- Action ---------------- */

/** Bản sao lưu mất bao lâu tối đa (thời hạn trigger 6 phút + dư) trước khi coi thư mục không manifest là thất bại */
var BACKUP_RUNNING_MS_ = 30 * 60000;

/** Thư mục chưa có manifest.json: đang chạy nếu tạo chưa quá 30 phút, quá thì thất bại (trigger bị dừng giữa chừng) */
function backupRunningRef_(b, nowMs) {
  if (b.manifest) return false;
  var n = b.name;
  var t = Date.parse(n.slice(0, 10) + 'T' + n.slice(11, 13) + ':' + n.slice(13, 15) + ':00+07:00');
  return !isNaN(t) && nowMs - t < BACKUP_RUNNING_MS_;
}

/** backup.view: danh sách bản, trạng thái kiểm chứng, lần gần nhất, đang chờ chạy (C4) */
function backupView_(ctx) {
  var st = readState_();
  var nowMs = now_().getTime();
  var running = false;
  var items = listBackups_().slice(0, 30).map(function (b) {
    var m = b.manifest || {};
    var total = 0;
    Object.keys(m.counts || {}).forEach(function (k) { if (!BACKUP_VOLATILE_[k]) total += m.counts[k]; });
    var isRunning = backupRunningRef_(b, nowMs);
    if (isRunning) running = true;
    return {
      ref: b.name, created_at: m.created_at || '', finished_at: m.finished_at || '', status: isRunning ? 'RUNNING' : (m.status || 'FAILED'), consistent: !!m.consistent,
      schema_version: m.schema_version || '', rows: total, documents: m.documents || 0, retry: !!m.retry,
      error: m.error || (b.manifest || isRunning ? '' : 'NO_MANIFEST'), mismatch: m.mismatch || []
    };
  });
  return {
    items: items, queued: oneShotIds_().length > 0, running: running,
    last_backup_at: stateGet_(st, 'last_backup_at', ''), last_backup_ref: stateGet_(st, 'last_backup_ref', ''), last_backup_status: stateGet_(st, 'last_backup_status', ''),
    last_restore_at: stateGet_(st, 'last_restore_at', ''), restored_from_ref: stateGet_(st, 'restored_from_ref', ''),
    backup_weekday: setting_('backup_weekday'), backup_hour: setting_('backup_hour'), keep_count: setting_('backup_keep_count')
  };
}

/** backup.run: tạo trigger chạy một lần cho backupData, trả QUEUED (C4, PIN) */
function backupRun_(ctx) {
  if (oneShotIds_().length) return { status: 'QUEUED', already: true };
  var nowMs = now_().getTime();
  if (listBackups_().some(function (b) { return backupRunningRef_(b, nowMs); })) return { status: 'QUEUED', already: true };
  withWriteLock_(function () {
    scheduleBackupOnce_(1000);
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'backup.run', entity_type: 'BACKUP', entity_id: '',
      before_json: null, after_json: { status: 'QUEUED' }, operation_id: ctx.req.operation_id || '', auth_basis: authBasis_(ctx) });
  });
  return { status: 'QUEUED', already: false };
}


// ===== 24_system.js =====
/* 24_system: nhật ký thao tác, cấu hình, trạng thái hệ thống (lấy từ M&E, bỏ phần quyền theo module) */

/* ---------------- Nhật ký thao tác ---------------- */

function projectAudit_(ctx, a, dir) {
  var o = {
    audit_id: a.audit_id, occurred_at: a.occurred_at, user_id: a.user_id, action: a.action, entity_type: a.entity_type, entity_id: a.entity_id,
    before_json: a.before_json || null, after_json: a.after_json || null, reason: a.reason || '', operation_id: a.operation_id || '',
    auth_basis: a.auth_basis || ''
  };
  var u = dir[a.user_id];
  o.user_name = u ? u.employee_code + ' · ' + u.display_name : a.user_id;
  return o;
}

/** audit.own: nhật ký thao tác và trạng thái đồng bộ (Operations) của chính mình */
function auditOwn_(ctx) {
  var uid = ctx.user.user_id;
  var dir = userDirectory_();
  // Nhật ký ghi nối đuôi theo thời gian: chỉ đọc các dòng cuối của người này (không đọc mọi dòng từ trước tới nay)
  var lastOf = function (name, n) { return readRowsByNums_(name, findRowNums_(name, 'user_id', uid).slice(-n)); };
  var logs = lastOf('AuditLogs', 200).sort(function (a, b) { return String(b.occurred_at).localeCompare(String(a.occurred_at)); })
    .map(function (a) { return projectAudit_(ctx, a, dir); });
  var ops = lastOf('Operations', 100).sort(function (a, b) { return String(b.received_at).localeCompare(String(a.received_at)); })
    .map(function (o) {
      return { operation_id: o.operation_id, action: o.action, entity_type: o.entity_type, entity_id: o.entity_id, state: o.state, result_code: o.result_code, received_at: o.received_at, committed_at: o.committed_at };
    });
  return { items: logs, operations: ops };
}

var ADMIN_ACTION_PREFIX_ = ['user.', 'auth.', 'session.', 'pin.', 'settings.', 'system.', 'backup.', 'archive.', 'me.', 'report.logo', 'sample.'];

/**
 * Người có khu vực phụ trách chỉ xem nhật ký của máy / đồng hồ / ngày / tháng thuộc khu vực mình, cộng việc chính mình làm (d1.53: trước đây
 * thấy cả tên đồng hồ, số đo, lý do của khu vực khác). Hồ sơ không còn tìm ra khu vực (đã xóa, đã lưu trữ) thì không hiện.
 * Mẫu, thư viện, thao tác hệ thống không thuộc khu vực nào: hiện như cũ. Trả null khi người xem không giới hạn khu vực.
 * Bảng tra chỉ đọc khi gặp dòng cần tới.
 */
function auditAreaFilter_(ctx) {
  var user = ctx.user;
  if (!userAreas_(user).length) return null;
  var maps = {};
  var look = function (sheet, key, col, id) {
    if (!id) return '';
    var name = sheet + '.' + key;
    if (!maps[name]) {
      maps[name] = {};
      readCols_(sheet, [key, col]).forEach(function (r) { maps[name][r[key]] = r[col]; });
    }
    return own_(maps[name], String(id)) || '';
  };
  var inArea = function (area) { return !!area && areaAllowed_(user, area); };
  var machine = function (id) { return inArea(look('Machines', 'machine_id', 'area_id', id)); };
  var meter = function (id) { return inArea(look('Meters', 'meter_id', 'area_id', id)); };
  var meterCode = function (code) { return inArea(look('Meters', 'meter_code', 'area_id', code)); };
  var abnormal = function (id) { return machine(look('Abnormals', 'abnormal_id', 'machine_id', id)); };
  var areas = function (a, j) {
    return [].concat(j.areas || [], (a.before_json || {}).areas || []).some(function (x) { return x === '*' || areaAllowed_(user, x); });
  };
  var byType = {
    MACHINE: function (a) { return machine(a.entity_id); },
    RUN: function (a, j) { return machine(j.machine_id || look('Runs', 'run_id', 'machine_id', a.entity_id)); },
    ABNORMAL: function (a) { return abnormal(a.entity_id); },
    MISSED: function (a, j) { return machine(j.machine_id); },
    ASSIGNMENT: function (a, j) { return machine(j.machine_id || look('Assignments', 'assignment_id', 'machine_id', a.entity_id)); },
    DOCUMENT: function (a, j) {
      if (j.entity_type === 'READING') return meter(look('MeterReadings', 'reading_id', 'meter_id', j.entity_id));
      return j.entity_type === 'ABNORMAL' ? abnormal(j.entity_id) : machine(look('Runs', 'run_id', 'machine_id', j.entity_id));
    },
    // Không có mã đồng hồ: nhập Excel (danh sách mã trong tệp) hoặc in báo cáo điện nước (lọc khu vực)
    METER: function (a, j) {
      if (a.entity_id) return meter(a.entity_id);
      return Array.isArray(j.meters) ? j.meters.length > 0 && j.meters.every(meterCode) : inArea(j.area_id);
    },
    BALANCE_NOTE: function (a, j) { return meterCode(j.meter_code); },
    DAY: areas,
    MONTH: areas,
    DOSSIER: function (a, j) { return inArea(j.area_id); }
  };
  return function (a) {
    var f = own_(byType, String(a.entity_type || ''));
    return !f || a.user_id === user.user_id || f(a, a.after_json || {});
  };
}

/** audit.view {entity_id?, user_id?, action?, from?, to?, limit?}: Trưởng bộ phận, Quản trị (Trưởng bộ phận không xem thao tác quản trị; người có khu vực phụ trách chỉ xem khu vực mình) */
function auditView_(ctx) {
  var p = ctx.req.payload || {};
  var lvl = Number(ctx.user.role_level);
  var dir = userDirectory_();
  var visible = auditAreaFilter_(ctx);
  var limit = Math.min(500, Number(p.limit) || 200);
  var from = p.from && isDateStr_(p.from) ? p.from : '', to = p.to && isDateStr_(p.to) ? p.to : '';
  var items = [];
  // Đọc từ cuối bảng lên theo từng khúc (nhật ký chỉ tăng): đủ số dòng hoặc qua ngày "từ" thì dừng, không đọc cả bảng
  var sheet = sh_('AuditLogs'), last = sheet.getLastRow(), h = hdr_('AuditLogs');
  var CH = 1000, older = false;
  for (var end = last; end >= 2 && items.length < limit && !older; end -= CH) {
    var start = Math.max(2, end - CH + 1);
    var vals = sheet.getRange(start, 1, end - start + 1, h.cols.length).getValues();
    for (var i = vals.length - 1; i >= 0 && items.length < limit; i--) {
      if (vals[i][0] === '' || vals[i][0] === null) continue;
      var a = rowToObj_('AuditLogs', h, vals[i], start + i);
      var day = String(a.occurred_at).slice(0, 10);
      if (from && day < from) { older = true; break; }
      var act = String(a.action || '');
      if (lvl < 4 && ADMIN_ACTION_PREFIX_.some(function (x) { return act.indexOf(x) === 0; })) continue;
      if (p.entity_id && a.entity_id !== p.entity_id) continue;
      if (p.user_id && a.user_id !== p.user_id) continue;
      if (p.action && act.indexOf(p.action) !== 0) continue;
      if (to && day > to) continue;
      if (visible && !visible(a)) continue;
      items.push(projectAudit_(ctx, a, dir));
    }
  }
  items.sort(function (x, y) { return String(y.occurred_at).localeCompare(String(x.occurred_at)); });
  return { items: items, more: items.length >= limit };
}

/* ---------------- Cấu hình ---------------- */

/** Khóa không sửa trong màn Cấu hình (logo sửa ở màn riêng) */
var SETTINGS_READONLY_ = { report_logo_file_id: 1, report_logo_rev: 1 };
var SETTINGS_BOUNDS_ = {
  session_days: [1, 90], session_warn_days: [0, 30], change_pin_session_minutes: [5, 60], reauth_window_minutes: [1, 30], temp_pin_hours: [1, 168],
  max_sessions_per_user: [1, 50], login_fail_limit: [3, 20], login_fail_window_minutes: [1, 120], login_lock_minutes: [1, 1440],
  login_global_fail_limit: [5, 1000], login_global_window_minutes: [1, 120], login_global_pause_minutes: [1, 1440], auth_attempts_retention_days: [7, 3650],
  offline_unlock_attempts: [3, 20], offline_lock_minutes: [1, 1440], offline_max_lockouts: [1, 10], offline_pbkdf2_iterations: [150000, 2000000],
  offline_probe_seconds: [3, 30], mt_chunk_chars: [200, 5000], mt_max_fields_per_request: [1, 100], mt_sync_budget_seconds: [1, 20], mt_daily_budget: [0, 100000],
  client_timeout_seconds: [10, 60], client_long_timeout_seconds: [20, 300],
  sync_page_size: [100, 2000], doc_max_bytes: [1048576, 52428800], doc_mobile_upload_max_bytes: [1048576, 52428800],
  photo_max_edge_px: [640, 4096], photo_jpeg_quality: [0.5, 0.95], photo_thumb_edge_px: [120, 1024], backup_hour: [0, 23], backup_keep_count: [2, 52],
  runs_sync_days: [7, 120], missed_lookback_days: [1, 31], check_backdate_days: [0, 31],
  meter_boundary_window_hours: [1, 24], reading_self_edit_hours: [1, 168], meter_sync_days: [7, 120],
  meter_loss_tol_elec: [0, 50], meter_loss_tol_water: [0, 50]
};
var SETTINGS_ENUMS_ = {
  backup_weekday: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']
};

function settingsList_() {
  var s = settings_();
  return SETTINGS_DEFAULTS.filter(function (d) { return d[4] <= RELEASED_DOT; }).map(function (d) {
    return {
      key: d[0], type: d[1], value: s[d[0]], default_value: d[2], client: !!d[3], description_vi: d[5], description_zh: d[6],
      readonly: !!SETTINGS_READONLY_[d[0]], bounds: SETTINGS_BOUNDS_[d[0]] || null, options: SETTINGS_ENUMS_[d[0]] || null
    };
  });
}

/** Chuẩn hóa và kiểm một giá trị Settings; ném VALIDATION_ERROR */
function parseSettingInput_(def, v) {
  var key = def[0], type = def[1];
  var bad = function () { return validationError_([fieldError_(key, key === 'shifts_json' ? 'SHIFTS_INVALID' : 'INVALID_VALUE')]); };
  if (type === 'INT' || type === 'NUMBER') {
    var n = Number(v);
    if (v === '' || v === null || !isFinite(n) || (type === 'INT' && Math.floor(n) !== n)) throw bad();
    var b = SETTINGS_BOUNDS_[key];
    if (b && (n < b[0] || n > b[1])) throw bad();
    return n;
  }
  if (type === 'BOOL') { if (typeof v !== 'boolean') throw bad(); return v; }
  if (type === 'ENUM') { if ((SETTINGS_ENUMS_[key] || []).indexOf(v) < 0) throw bad(); return v; }
  if (type === 'JSON') {
    var arr;
    try { arr = typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { throw bad(); }
    if (key === 'shifts_json') {
      if (!shiftsOk_(arr)) throw bad();
      return arr.map(function (s) { return { no: Number(s.no), start: String(s.start), end: String(s.end) }; });
    }
    // Ngày lễ, nghỉ Tết (d1.11): [{d: 'YYYY-MM-DD', t: 'HOLIDAY'|'TET'}], tối đa 400 ngày, mỗi ngày một lần, sắp theo ngày
    if (key === 'off_dates_json') {
      if (!Array.isArray(arr) || arr.length > 400) throw bad();
      var seenD = {};
      var outD = arr.map(function (o) {
        o = o || {};
        var d = String(o.d || ''), t = String(o.t || '');
        if (!isDateStr_(d) || OFF_DATE_KINDS_.indexOf(t) < 0 || seenD[d]) throw bad();
        seenD[d] = true;
        return { d: d, t: t };
      });
      return outD.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    }
    if (!Array.isArray(arr)) throw bad();
    return arr;
  }
  var s = trimStr_(v);
  if (key === 'app_base_url' && s && !/^https:\/\/[^\s]+\/$/.test(s)) throw bad();
  // Cao hơn bản đang chạy thì mọi máy, kể cả máy Quản trị, bị chặn và không vào được để sửa lại
  if (key === 'min_client_version' && (!appVersionParts_(s) || cmpAppVersion_(s, SERVER_VERSION) > 0)) throw bad();
  if (key === 'utility_form_code' && s.length > 40) throw bad();
  // Ngày nghỉ hằng tuần: "7" (Chủ nhật), "6,7"… hoặc trống (không nghỉ hằng tuần); chuẩn hóa thành dãy tăng, không trùng
  if (key === 'off_weekdays') {
    var parts = s ? s.split(',').map(function (x) { return x.trim(); }) : [];
    if (parts.some(function (x) { return !/^[1-7]$/.test(x); })) throw bad();
    return parts.filter(function (x, i, a) { return a.indexOf(x) === i; }).sort().join(',');
  }
  if (s.length > 500) throw bad();
  return s;
}

function writeSetting_(key, value, by) {
  var def = SETTINGS_DEFAULTS.filter(function (d) { return d[0] === key; })[0];
  var cell = def[1] === 'JSON' ? JSON.stringify(value) : (def[1] === 'BOOL' ? (value ? 'true' : 'false') : String(value));
  var rn = findRowNums_('Settings', 'setting_key', key)[0];
  var nowIso = isoVN_(now_());
  if (rn) writeCells_('Settings', rn, { value: cell, updated_at: nowIso, updated_by: by });
  else insertRows_('Settings', [Object.assign(settingRow_(def), { value: cell, updated_by: by })]);
  // Cài đặt gửi xuống app nằm trong bootstrap: tăng mốc để app tải lại
  var st = readState_();
  var rev = Number(stateGet_(st, 'sync_revision', 0)) + 1;
  stateWrite_(st, { sync_revision: ['INT', rev], 'table_rev.Settings': ['INT', rev], settings_rev: ['INT', rev] }, by);
  cache_().remove('cfg:settings');
  DB_.settings = null;
}

/** settings.edit {changes: {key: value}, reason} — Quản trị, PIN */
function settingsEdit_(ctx) {
  var p = ctx.req.payload || {};
  var changes = p.changes && typeof p.changes === 'object' ? p.changes : null;
  if (!changes || !Object.keys(changes).length) throw validationError_([fieldError_('changes', 'REQUIRED')]);
  var parsed = {};
  var errs = [];
  Object.keys(changes).forEach(function (k) {
    var def = SETTINGS_DEFAULTS.filter(function (d) { return d[0] === k; })[0];
    if (!def || def[4] > RELEASED_DOT || SETTINGS_READONLY_[k]) { errs.push(fieldError_(k, 'INVALID_VALUE')); return; }
    try { parsed[k] = parseSettingInput_(def, changes[k]); } catch (e) { errs.push(fieldError_(k, k === 'shifts_json' ? 'SHIFTS_INVALID' : 'INVALID_VALUE')); }
  });
  if (parsed.client_long_timeout_seconds !== undefined || parsed.client_timeout_seconds !== undefined) {
    var shortT = parsed.client_timeout_seconds !== undefined ? parsed.client_timeout_seconds : setting_('client_timeout_seconds');
    var longT = parsed.client_long_timeout_seconds !== undefined ? parsed.client_long_timeout_seconds : setting_('client_long_timeout_seconds');
    if (longT < shortT) errs.push(fieldError_('client_long_timeout_seconds', 'INVALID_VALUE'));
  }
  if (errs.length) throw validationError_(errs);
  // Ngày lễ/Tết thuộc tháng đã chốt không đổi được nữa (d1.33); đổi ngày nghỉ hằng tuần thì tháng đã chốt giữ lịch lúc chốt
  if (parsed.off_dates_json !== undefined) assertOffDatesOpen_(setting_('off_dates_json'), parsed.off_dates_json);
  var before = {};
  Object.keys(parsed).forEach(function (k) { before[k] = setting_(k); });
  withWriteLock_(function () {
    Object.keys(parsed).forEach(function (k) { writeSetting_(k, parsed[k], ctx.user.user_id); });
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'settings.edit', entity_type: 'SETTINGS', entity_id: Object.keys(parsed).join(','),
      before_json: before, after_json: parsed, operation_id: ctx.req.operation_id || '', reason: trimStr_(p.reason).slice(0, 300), auth_basis: authBasis_(ctx) });
  });
  cache_().remove('cfg:settings');
  DB_.settings = null;
  // Đổi số ngày giữ trên máy: hồ sơ trên máy phải tải lại toàn bộ (d1.24 — đổi cài đặt khác chỉ tải lại cài đặt)
  if (['runs_sync_days', 'meter_sync_days'].some(function (k) { return parsed[k] !== undefined && parsed[k] !== before[k]; })) bumpDataRev_(ctx.user.user_id);
  if (['backup_weekday', 'backup_hour'].some(function (k) { return parsed[k] !== undefined && parsed[k] !== before[k]; })) {
    try { installTriggers(); } catch (e) { console.warn('installTriggers ' + (e && e.message)); }
  }
  return { settings: settingsList_() };
}

/* ---------------- Trạng thái hệ thống (healthCheck) ---------------- */

/** Ghi thời gian chạy trigger (24 giờ gần nhất) để healthCheck báo tổng phút */
function recordTriggerRun_(fn, startMs) {
  try {
    var now = Date.now();
    var list = JSON.parse(prop_('TRIGGER_RUNS') || '[]').filter(function (r) { return now - r.s < 86400000; });
    list.push({ f: fn, s: startMs, ms: now - startMs });
    setProp_('TRIGGER_RUNS', JSON.stringify(list.slice(-80)));
  } catch (e) { /* không chặn trigger */ }
}

var TEMP_PROP_KEYS_ = ['SETUP_OWNER_CODE', 'SETUP_OWNER_NAME', 'SETUP_OWNER_TEMP_PIN', 'OWNER_RESET_TEMP_PIN', 'RESTORE_REF'];
var TEST_PROP_KEYS_ = ['TEST_TODAY', 'TEST_SESSION_SECONDS', 'TEST_MT_FAIL'];

/** Kết quả kiểm tra: [{key, status: 'OK'|'WARN', value, note}] */
function healthRows_() {
  var rows = [];
  var add = function (key, ok, value, note) { rows.push({ key: key, status: ok ? 'OK' : 'WARN', value: value === undefined ? '' : value, note: note || '' }); };
  dbReset_();
  var st = readState_();
  var props = sysProps_();
  add('schema_version', String(stateGet_(st, 'schema_version', '')) === SCHEMA_VERSION, stateGet_(st, 'schema_version', ''), SCHEMA_VERSION);
  add('server_version', true, SERVER_VERSION);
  add('dataset_epoch', !!props.dataset_epoch, String(props.dataset_epoch || '').slice(0, 8));
  add('env', true, envName_());
  var leftover = TEMP_PROP_KEYS_.concat(isTestEnv_() ? [] : TEST_PROP_KEYS_).filter(function (k) { return prop_(k) !== null && prop_(k) !== ''; });
  add('temp_props', !leftover.length, leftover.join(', '), leftover.length ? 'Xóa ở Cài đặt dự án → Thuộc tính tập lệnh' : '');
  add('maintenance', !props.maintenance_mode, props.maintenance_mode ? 'ON' : 'OFF');
  var trig = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  var missing = TRIGGER_FUNCS_.filter(function (f) { return trig.indexOf(f) < 0; });
  add('triggers', !missing.length, trig.join(', '), missing.length ? 'Thiếu: ' + missing.join(', ') + ' — chạy installTriggers' : '');
  var runs = [];
  try { runs = JSON.parse(prop_('TRIGGER_RUNS') || '[]'); } catch (e) { runs = []; }
  var minutes = Math.round(runs.filter(function (r) { return Date.now() - r.s < 86400000; }).reduce(function (s, r) { return s + r.ms; }, 0) / 600) / 100;
  add('trigger_minutes_24h', minutes < 90, minutes);
  // Kết nối M&E: đã đặt link + mã, lần lấy gần nhất thành công và chưa quá 3 giờ
  var me = meLinkInfo_(st);
  var lst = parseTime_(me.last_sync_at);
  add('me_link', me.linked && me.last_sync_status === 'OK' && lst && now_().getTime() - lst.getTime() < 3 * 3600000,
    me.linked ? (me.last_sync_status || '—') + (me.last_sync_at ? ' · ' + String(me.last_sync_at).slice(0, 16).replace('T', ' ') : '') : 'NOT_LINKED',
    me.linked ? (me.last_sync_error || '') : 'Tài khoản → Quản trị → Kết nối M&E');
  // Cửa đọc cho app ISO (d1.30): bật khi đã tạo mã kết nối (adminCreateFeedKeyIso)
  var isoOn = isoFeedOn_();
  add('iso_feed', true, isoOn ? 'ON' : 'OFF', isoOn ? 'Mã biểu điện nước: ' + (trimStr_(setting_('utility_form_code')) || '—') : 'Chưa nối app ISO (chạy adminCreateFeedKeyIso khi cần)');
  // Lịch bảo dưỡng M&E (d1.32): lần đọc feed.maintenance gần nhất (chưa đọc lần nào thì đọc thử năm nay)
  if (me.linked) {
    var mp = mePmLast_();
    if (!mp) { mePmFeed_(todayVN_().slice(0, 4), false); mp = mePmLast_(); }
    add('me_pm', !!(mp && mp.ok), mp ? (mp.ok ? 'OK' : mp.code) + ' · ' + String(mp.at || '').slice(0, 16).replace('T', ' ') + ' · ' + mp.n + ' kế hoạch năm ' + mp.year : '—',
      mp && !mp.ok ? (mp.code === 'FORBIDDEN' ? 'M&E chưa có cửa đọc lịch bảo dưỡng — cần M&E d4.54 (dán Code.gs + Phiên bản mới, HUONG_DAN M&E Phần AT)' : 'Không đọc được lịch bảo dưỡng M&E') : '');
  }
  // Chuẩn bị năm (d1.33): ngày lễ/Tết và lịch bảo dưỡng của năm nay, từ tháng 11 cả năm sau
  var yp = yearPrepHealth_(todayVN_());
  add('year_prep', yp.ok, yp.value, yp.note);
  var macs = readRows_('Machines');
  add('machines', macs.some(function (m) { return m.active; }), macs.filter(function (m) { return m.active; }).length + ' / ' + macs.length);
  var lb = stateGet_(st, 'last_backup_at', ''), lbs = stateGet_(st, 'last_backup_status', '');
  var lbt = parseTime_(lb);
  add('last_backup', lbs === 'VERIFIED' && lbt && now_().getTime() - lbt.getTime() < 8 * 86400000, (lb ? lb.slice(0, 16).replace('T', ' ') : '') + (lbs ? ' · ' + lbs : ''), stateGet_(st, 'last_backup_ref', ''));
  var mtp = parseTime_(stateGet_(st, 'mt_paused_until', ''));
  add('mt_paused_until', !(mtp && mtp.getTime() > now_().getTime()), stateGet_(st, 'mt_paused_until', ''));
  var lpu = parseTime_(stateGet_(st, 'login_paused_until', ''));
  add('login_paused_until', !(lpu && lpu.getTime() > now_().getTime()), stateGet_(st, 'login_paused_until', ''));
  var base = String(setting_('app_base_url') || '');
  add('app_base_url', !!base, base, base ? '' : 'Chưa điền app_base_url');
  add('report_logo', true, setting_('report_logo_rev') ? 'ON' : 'OFF');
  var cells = 0;
  [prop_('BUSINESS_SPREADSHEET_ID'), prop_('SECURITY_SPREADSHEET_ID')].forEach(function (id) {
    if (!id) return;
    SpreadsheetApp.openById(id).getSheets().forEach(function (s) { cells += s.getMaxRows() * s.getMaxColumns(); });
  });
  add('spreadsheet_cells', cells < 5000000, cells);
  return rows;
}

/** Chạy từ trình soạn: in kết quả kiểm tra */
function healthCheck() {
  var rows = healthRows_();
  rows.forEach(function (r) { log_((r.status === 'OK' ? 'ĐẠT     ' : 'CẢNH BÁO') + '  ' + r.key + ': ' + r.value + (r.note ? ' (' + r.note + ')' : '')); });
  return rows;
}

/** system.status (Quản trị): kết quả healthCheck + Settings + kết nối M&E */
function systemStatus_(ctx) {
  dbReset_();
  return { checks: healthRows_(), settings: settingsList_(), me_link: meLinkInfo_(readState_()), checked_at: isoVN_(now_()) };
}

// ===== 25_report.js =====
/* 25_report: logo công ty trên báo cáo và PDF bảng tháng của từng máy (bộ dựng PDF lấy từ M&E d4.11).
 * Logo công ty: tệp riêng tư trong thư mục dữ liệu app, Settings giữ ID tệp và mã phiên bản; Quản trị tải lên/gỡ trong app.
 * PDF dựng bằng Google Docs (khổ A4 ngang): đầu trang logo, tiêu đề hai thứ tiếng, thông tin máy, ô tóm tắt, bảng tháng
 * (hạng mục × ngày, ô Cần chú ý nền vàng, Không đạt nền đỏ, bỏ sót "–"), bất thường và cách xử lý, khối ký. */

function fmtDateVN_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
}

/** Nhãn hai thứ tiếng từ từ điển của app (i18n/labels.json chép vào Code.gs lúc build) */
function lab_(key, vars) {
  var p = LABELS[key] || [key, key];
  var vi = p[0], zh = p[1];
  if (vars) Object.keys(vars).forEach(function (k) { vi = vi.split('{' + k + '}').join(vars[k]); zh = zh.split('{' + k + '}').join(vars[k]); });
  return vi + ' · ' + zh;
}

var REPORT_LOGO_MAX_BYTES_ = 1048576;
var PDF_C_ = {
  navy: '#17324F', ink: '#1F2933', muted: '#5B6875', line: '#C9D3DF', head: '#E6ECF3', zebra: '#F7F9FC', tile: '#F1F5F9', white: '#FFFFFF', grid: '#AFBCCC',
  good: '#1E7B4A', bad: '#B42318', bar: '#2A78D6', elec: '#EB6834', water: '#2A78D6', elecLight: '#F6C1AA', waterLight: '#AFCBEF'
};
var PDF_STYLE_BUDGET_MS_ = 12000;
var PDF_LOGO_PX_H_ = 56;   // chiều cao logo đầu trang (Docs tính px ≈ 0,75 pt → khoảng 42 pt, 1,5 cm)
var PDF_MARGIN_ = 40;
var PDF_BAR_PT_ = 7;       // cỡ chữ của thanh; mỗi ký tự khối tính rộng tối đa 1 em (7 pt) để thanh dài nhất không tràn dòng dù phông thay thế rộng

/* ---------------- Logo báo cáo ---------------- */

/** Tệp logo đang dùng (Blob) hoặc null khi chưa có / tệp đã mất */
function reportLogoBlob_() {
  var id = setting_('report_logo_file_id');
  if (!id) return null;
  try {
    var f = DriveApp.getFileById(String(id));
    if (f.isTrashed()) return null;
    return f.getBlob();
  } catch (e) { return null; }
}

function reportLogoRev_() { return String(setting_('report_logo_rev') || ''); }

/** report.logo.get: logo cho bản xem trước và Excel trên máy ({rev: ''} khi chưa có) */
function reportLogoGet_(ctx) {
  var b = reportLogoBlob_();
  if (!b) return { rev: '' };
  return { rev: reportLogoRev_(), mime_type: b.getContentType(), content_b64: b64_(b.getBytes()) };
}

/**
 * report.logo.set {content_b64, mime_type: image/png | image/jpeg} hoặc {remove: true} — C4, PIN.
 * Ảnh ≤ 1 MB (app thu nhỏ trước khi gửi); cùng nội dung với logo đang dùng → trả luôn, không tạo tệp mới.
 */
function reportLogoSet_(ctx) {
  var p = ctx.req.payload || {};
  var by = ctx.user.user_id;
  var oldId = String(setting_('report_logo_file_id') || '');
  var before = { rev: reportLogoRev_() };
  var audit = function (after) {
    writeAudit_({ user_id: by, device_id: ctx.req.device_id, action: 'report.logo.set', entity_type: 'SETTINGS', entity_id: 'report_logo',
      before_json: before, after_json: after, operation_id: ctx.req.operation_id || '', auth_basis: authBasis_(ctx) });
  };
  if (p.remove === true) {
    withWriteLock_(function () {
      writeSetting_('report_logo_file_id', '', by);
      writeSetting_('report_logo_rev', '', by);
      audit({ rev: '' });
    });
    if (oldId) { try { trashQuietly_(DriveApp.getFileById(oldId)); } catch (e) { /* bỏ qua */ } }
    return { rev: '' };
  }
  var errs = [];
  if (p.mime_type !== 'image/png' && p.mime_type !== 'image/jpeg') errs.push(fieldError_('mime_type', 'FILE_TYPE'));
  if (typeof p.content_b64 !== 'string' || !p.content_b64) errs.push(fieldError_('content_b64', 'REQUIRED'));
  if (errs.length) throw validationError_(errs);
  var bytes;
  try { bytes = b64d_(p.content_b64); } catch (e) { throw validationError_([fieldError_('content_b64', 'INVALID_VALUE')]); }
  if (!bytes.length) throw validationError_([fieldError_('content_b64', 'REQUIRED')]);
  if (bytes.length > REPORT_LOGO_MAX_BYTES_) throw validationError_([fieldError_('content_b64', 'FILE_TOO_LARGE')]);
  if (!magicOk_(bytes, p.mime_type)) throw validationError_([fieldError_('mime_type', 'FILE_TYPE')]);
  var rev = b64url_(sha256_(bytes)).slice(0, 16);
  if (rev === before.rev && reportLogoBlob_()) return { rev: rev };
  var file = appFolder_().createFile(Utilities.newBlob(bytes, p.mime_type, 'report-logo.' + DOC_MIME_[p.mime_type].ext));
  try {
    withWriteLock_(function () {
      writeSetting_('report_logo_file_id', file.getId(), by);
      writeSetting_('report_logo_rev', rev, by);
      audit({ rev: rev, bytes: bytes.length, mime_type: p.mime_type });
    });
  } catch (e) {
    trashQuietly_(file);
    throw e;
  }
  if (oldId && oldId !== file.getId()) { try { trashQuietly_(DriveApp.getFileById(oldId)); } catch (e2) { /* bỏ qua */ } }
  return { rev: rev };
}

/* ---------------- Khung PDF dùng chung ---------------- */

function pdfAttrs_(o) {
  var A = DocumentApp.Attribute, out = {};
  Object.keys(o).forEach(function (k) { out[A[k]] = o[k]; });
  return out;
}

/** Chữ của cả phần tử: cỡ, màu, đậm, nghiêng (editAsText dùng được cho đoạn, ô, hàng, bảng) */
function pdfText_(el, size, color, bold, italic) {
  var t = el.editAsText();
  if (size) t.setFontSize(size);
  if (color) t.setForegroundColor(color);
  if (bold !== undefined && bold !== null) t.setBold(!!bold);
  if (italic !== undefined && italic !== null) t.setItalic(!!italic);
  return el;
}

function pdfPara_(p, o) {
  if (o.align) p.setAlignment(DocumentApp.HorizontalAlignment[o.align]);
  p.setSpacingBefore(o.before || 0);
  p.setSpacingAfter(o.after || 0);
  if (o.line) p.setLineSpacing(o.line);
  // Google: đoạn thêm vào thừa hưởng đậm/nghiêng của đoạn trước → luôn đặt rõ, kẻo dòng chú thích nghiêng làm nghiêng cả phần sau (d1.50)
  if (o.text !== undefined) pdfText_(p, o.size, o.color, !!o.bold, !!o.italic);
  return p;
}

/** Thêm bảng vào thân tài liệu: chữ thường (bảng cũng thừa hưởng đậm/nghiêng của đoạn trước, d1.50); chỗ cần đậm/nghiêng thì đặt sau */
function pdfAppendTable_(pd, cells) {
  return pdfText_(pd.body.appendTable(cells), null, null, false, false);
}

/**
 * Tạo tài liệu tạm: khổ A4 (ngang khi `wide`), lề, đầu trang có logo (nếu có), chân trang một dòng.
 * Trả {doc, body, width (pt dùng được), t0, logo}.
 */
function pdfStart_(opts) {
  var doc = DocumentApp.create(NAME_PREFIX + 'TMP_' + uuid_());
  var body = doc.getBody();
  var pageW = opts.wide ? 842 : 595, pageH = opts.wide ? 595 : 842;
  body.setPageWidth(pageW);
  body.setPageHeight(pageH);
  var logo = opts.logo === undefined ? reportLogoBlob_() : opts.logo;
  body.setMarginLeft(PDF_MARGIN_).setMarginRight(PDF_MARGIN_).setMarginBottom(44).setMarginTop(logo ? 84 : 40);
  if (logo) {
    try {
      var hs = doc.addHeader();
      var hp = hs.getParagraphs()[0] || hs.appendParagraph('');
      pdfPara_(hp, { align: 'LEFT' });
      var img = hp.appendInlineImage(logo);
      var w0 = img.getWidth(), h0 = img.getHeight();
      var h = PDF_LOGO_PX_H_, w = w0 && h0 ? Math.round(h * w0 / h0) : h;
      if (w > 220) { w = 220; h = w0 && h0 ? Math.round(w * h0 / w0) : h; }
      img.setWidth(w).setHeight(h);
    } catch (e) { logo = null; body.setMarginTop(40); }
  }
  if (opts.footer) {
    var fs = doc.addFooter();
    var fp = fs.getParagraphs()[0] || fs.appendParagraph('');
    fp.setText(opts.footer);
    pdfPara_(fp, { align: 'CENTER', text: true, size: 7, color: PDF_C_.muted });
  }
  return { doc: doc, body: body, width: pageW - 2 * PDF_MARGIN_, t0: Date.now(), logo: !!logo };
}

/** Lưu, đổi sang PDF, bỏ tệp tạm vào thùng rác */
function pdfFinish_(pd) {
  var id = pd.doc.getId();
  try {
    pd.doc.saveAndClose();
    return DriveApp.getFileById(id).getAs('application/pdf').getBytes();
  } finally {
    try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* bỏ qua */ }
  }
}

function pdfTimeLeft_(pd) { return Date.now() - pd.t0 < (pd.budgetMs || PDF_STYLE_BUDGET_MS_); }

/** Khối tiêu đề: dòng Việt to, dòng Trung dưới, căn giữa (dùng đoạn trống đầu thân tài liệu) */
function pdfTitle_(pd, vi, zh, compact) {
  var p0 = pd.body.getParagraphs()[0];
  p0.setText(vi || zh || '');
  var gap = compact ? 4 : 10;
  pdfPara_(p0, { align: 'CENTER', after: zh && vi ? (compact ? 0 : 2) : gap, text: true, size: compact ? 14 : 16, color: PDF_C_.navy, bold: true });
  if (zh && vi) pdfPara_(pd.body.appendParagraph(zh), { align: 'CENTER', after: gap, text: true, size: compact ? 10 : 12, color: PDF_C_.navy, bold: true });
}

var PDF_TITLE_LOGO_PX_H_ = 84; // logo cạnh tiêu đề phiếu máy (≈ 63 pt, 2,2 cm)

/**
 * Hàng tiêu đề có logo: [logo | tên Việt / Trung căn giữa | trống] — không logo thì như pdfTitle_ gọn.
 * Mỗi bước trang trí bọc try riêng (d1.15: bản d1.14 lỗi trên máy chủ thật): bước nào hỏng thì bỏ qua, phiếu vẫn ra.
 */
function pdfTitleLogo_(pd, logo, vi, zh, right, o) {
  o = o || {};
  var side = Math.round(pd.width * 0.25);
  var t = pdfPlain_(pdfAppendTable_(pd, [['', vi || zh || '', (right || []).join('\n')]]));
  t.setColumnWidth(0, side).setColumnWidth(1, pd.width - 2 * side).setColumnWidth(2, side);
  // o.wideLogo (báo cáo năm d1.40): cột logo rộng theo tỷ lệ logo (25–42 % bề ngang), cột phải 22 % — logo ngang dài vẫn to
  var r = t.getRow(0);
  var tc = r.getCell(1);
  pdfText_(tc, 14, PDF_C_.navy, true);
  pdfCellAlign_(tc, 'CENTER');
  if (zh && vi) pdfPara_(tc.appendParagraph(zh), { align: 'CENTER', text: true, size: 10, color: PDF_C_.navy, bold: true });
  // Ô phải: mã biểu mẫu, số, lập lúc (căn phải, chữ nhỏ)
  var rc = r.getCell(2);
  pdfText_(rc, 8, PDF_C_.ink, false);
  pdfCellAlign_(rc, 'RIGHT');
  pdfTry_('title.pad', function () {
    for (var c = 0; c < 3; c++) { pdfCellPad_(r.getCell(c), 0, 0); r.getCell(c).setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER); }
  });
  if (logo) pdfTry_('title.logo', function () {
    var img = r.getCell(0).getChild(0).asParagraph().appendInlineImage(logo);
    var w0 = img.getWidth(), h0 = img.getHeight();
    var h = PDF_TITLE_LOGO_PX_H_, w = w0 && h0 ? Math.round(h * w0 / h0) : h;
    if (o.wideLogo) {
      var rs = Math.round(pd.width * 0.22);
      side = Math.max(Math.round(pd.width * 0.25), Math.min(Math.round(pd.width * 0.42), Math.ceil((w + 4) * 0.75)));
      t.setColumnWidth(0, side).setColumnWidth(1, pd.width - side - rs).setColumnWidth(2, rs);
    }
    var maxW = Math.floor(side / 0.75) - 4;
    if (w > maxW) { w = maxW; h = w0 && h0 ? Math.round(w * h0 / w0) : h; }
    img.setWidth(w).setHeight(h);
  });
  // Đoạn trống đầu tài liệu (trước bảng tiêu đề): thu nhỏ cho đỡ tốn chỗ
  pdfTry_('title.p0', function () { pdfPara_(pd.body.getParagraphs()[0], { before: 0, after: 0, text: true, size: 2 }); });
  pdfPara_(pd.body.appendParagraph(' '), { before: 0, after: 2, text: true, size: 4 });
}

/** Chạy một bước trang trí PDF; lỗi thì ghi nhật ký và bỏ qua (phiếu vẫn tạo được) */
function pdfTry_(name, fn) {
  try { fn(); return true; } catch (e) { console.warn('PDF_STEP ' + name + ' ' + (e && e.message ? e.message : e)); return false; }
}

function pdfHeading_(pd, text, before, size) {
  return pdfPara_(pd.body.appendParagraph(text), { before: before === undefined ? 12 : before, after: size ? 2 : 4, text: true, size: size || 10, color: PDF_C_.navy, bold: true });
}

function pdfNote_(pd, text) {
  return pdfPara_(pd.body.appendParagraph(text), { before: 2, text: true, size: 8, color: PDF_C_.muted, italic: true });
}

/** Bảng không viền, đệm ô nhỏ */
function pdfPlain_(t) {
  t.setBorderWidth(0);
  return t;
}

function pdfCellPad_(c, v, h) {
  c.setPaddingTop(v).setPaddingBottom(v).setPaddingLeft(h).setPaddingRight(h);
  return c;
}

/** Căn mọi đoạn trong ô */
function pdfCellAlign_(c, align) {
  var A = DocumentApp.HorizontalAlignment[align];
  for (var i = 0; i < c.getNumChildren(); i++) {
    var ch = c.getChild(i);
    if (ch.getType() === DocumentApp.ElementType.PARAGRAPH) ch.asParagraph().setAlignment(A);
  }
}

/** Giãn dòng mọi đoạn trong ô */
function pdfCellLine_(c, line) {
  pdfTry_('cell.line', function () {
    for (var i = 0; i < c.getNumChildren(); i++) {
      var ch = c.getChild(i);
      if (ch.getType() === DocumentApp.ElementType.PARAGRAPH) { var p = ch.asParagraph(); p.setLineSpacing(line); p.setSpacingBefore(0); p.setSpacingAfter(0); }
    }
  });
}

/** Thông tin hai cột: trái (kỳ, khu vực, lọc), phải (số báo cáo, ngày lập, người lập — căn phải). lines = [[nhãn, giá trị]] */
function pdfMeta_(pd, left, right, size) {
  var fmt = function (l) { return l[1] ? l[0] + ': ' + l[1] : l[0]; };
  var t = pdfPlain_(pdfAppendTable_(pd, [[left.map(fmt).join('\n'), right.map(fmt).join('\n')]]));
  t.setColumnWidth(0, Math.round(pd.width * 0.56)).setColumnWidth(1, pd.width - Math.round(pd.width * 0.56));
  pdfText_(t, size || 9, PDF_C_.ink);
  var r = t.getRow(0);
  pdfCellPad_(r.getCell(0), size ? 1 : 2, 0);
  pdfCellPad_(r.getCell(1), size ? 1 : 2, 0);
  pdfCellAlign_(r.getCell(1), 'RIGHT');
  return t;
}

/**
 * Ô số tóm tắt: tối đa 4 ô một hàng; mỗi ô nhãn nhỏ xám + số đậm. items = [{label, value}].
 * o.compact (báo cáo năm, d1.40 — cho vừa một tờ): 5–6 ô một hàng, đệm nhỏ, số nhỏ hơn.
 */
function pdfTiles_(pd, items, o) {
  if (!items.length) return null;
  o = o || {};
  var per = o.compact && items.length > 4 ? Math.min(items.length, 6) : 4; // cố định 4 cột: ít ô thì ô vẫn cỡ vừa, phần còn lại trống (không nền)
  var rows = [];
  for (var i = 0; i < items.length; i += per) {
    var row = [];
    for (var j = 0; j < per; j++) row.push('');
    rows.push(row);
  }
  var t = pdfAppendTable_(pd, rows);
  t.setBorderWidth(3).setBorderColor(PDF_C_.white);
  var w = Math.floor(pd.width / per);
  for (var k = 0; k < per; k++) t.setColumnWidth(k, w);
  items.forEach(function (it, n) {
    var c = t.getCell(Math.floor(n / per), n % per);
    c.setBackgroundColor(PDF_C_.tile);
    pdfCellPad_(c, o.compact ? 3 : 5, o.compact ? 5 : 7);
    var p0 = c.getChild(0).asParagraph();
    p0.setText(it.label);
    pdfText_(p0, o.compact ? 7 : 8, PDF_C_.muted, false, false);
    var p1 = c.appendParagraph(it.value);
    var vs = o.compact ? (per > 4 || it.value.length > 14 ? 10 : 12) : (it.value.length > 18 ? 10 : 13);
    pdfPara_(p1, { before: o.compact ? 1 : 2, text: true, size: vs, color: PDF_C_.navy, bold: true });
    if (it.note) pdfPara_(c.appendParagraph(it.note), { text: true, size: 7, color: PDF_C_.muted, bold: false });
  });
  return t;
}

/**
 * Dòng tóm tắt gọn (thay ô tóm tắt ở phiếu một máy, để phiếu vừa một trang): "Nhãn: giá trị   Nhãn: giá trị …",
 * giá trị đậm màu navy (hoặc màu riêng). items = [{label, value, color?}]
 */
function pdfSumLine_(pd, items) {
  var sep = '     ', txt = '', marks = [];
  items.forEach(function (it, i) {
    if (i) txt += sep;
    txt += it.label + ': ';
    marks.push([txt.length, txt.length + String(it.value).length - 1, it.color || PDF_C_.navy]);
    txt += String(it.value);
  });
  var p = pdfPara_(pd.body.appendParagraph(txt), { before: 0, after: 3, text: true, size: 8, color: PDF_C_.muted, bold: false });
  pdfTry_('sumline', function () {
    var t = p.editAsText();
    marks.forEach(function (m) { if (m[1] >= m[0]) { t.setBold(m[0], m[1], true); t.setForegroundColor(m[0], m[1], m[2]); } });
  });
  return p;
}

/**
 * Biểu đồ thanh ngang bằng ký tự khối (chữ của tài liệu, in nét): [nhãn | thanh | số]. Một chuỗi → một màu, không chú giải;
 * số ghi bằng màu chữ thường. items = [{label, value (null = không vẽ), text (chữ ở cột số), light (thanh nhạt: thiếu một phần)}]
 */
function pdfBars_(pd, title, items, color, lightColor) {
  if (!items.length) return;
  pdfHeading_(pd, title, 10);
  var max = 0;
  items.forEach(function (it) { if (it.value !== null && it.value > max) max = it.value; });
  var wl = Math.round(pd.width * 0.3), wv = Math.round(pd.width * 0.2), wb = pd.width - wl - wv;
  var maxChars = Math.max(10, Math.min(60, Math.floor((wb - 8) / PDF_BAR_PT_)));
  var cells = items.map(function (it) {
    var n = it.value === null || !(max > 0) ? 0 : Math.max(it.value > 0 ? 1 : 0, Math.round(it.value / max * maxChars));
    return [it.label, n ? new Array(n + 1).join('\u2588') : '', it.text];
  });
  var t = pdfPlain_(pdfAppendTable_(pd, cells));
  t.setColumnWidth(0, wl).setColumnWidth(1, wb).setColumnWidth(2, wv);
  pdfText_(t, 8, PDF_C_.ink);
  items.forEach(function (it, i) {
    var r = t.getRow(i);
    for (var c = 0; c < 3; c++) pdfCellPad_(r.getCell(c), 1, 2);
    var bar = r.getCell(1);
    if (bar.getText()) pdfText_(bar, PDF_BAR_PT_, it.light ? lightColor || color : color);
    if (it.value === null) pdfText_(r.getCell(2), 8, PDF_C_.muted, false, true);
  });
}

/**
 * Độ rộng cột (pt) theo nội dung: ước lượng số ký tự (dòng dài nhất trong ô, lấy mức 90 % các dòng để một ô quá dài không chiếm hết),
 * cột số/ngày hẹp, cột chữ có trần; thiếu chỗ thì co theo tỷ lệ nhưng không nhỏ hơn 26 pt; thừa chỗ thì giãn cho kín khổ.
 */
function pdfColWidths_(head, rows, types, avail, fixed0) {
  var n = head.length;
  var longest = function (s) { return String(s || '').split('\n').reduce(function (m, x) { return Math.max(m, x.length); }, 0); };
  var ideal = [];
  for (var c = 0; c < n; c++) {
    if (fixed0 && c === 0) { ideal.push(fixed0); continue; }
    var lens = rows.map(function (r) { return longest(r[c]); }).sort(function (a, b) { return a - b; });
    var p90 = lens.length ? lens[Math.min(lens.length - 1, Math.floor(lens.length * 0.9))] : 0;
    var hl = longest(head[c]);
    var ty = types[c] || 'text';
    var cap = ty === 'num' || ty === 'money' || ty === 'date' ? 16 : (ty === 'time' ? 16 : (ty === 'code' ? 18 : 42));
    var chars = Math.min(cap, Math.max(p90, Math.min(hl, cap), ty === 'num' ? 4 : (ty === 'code' ? 7 : 6)));
    ideal.push(chars * 5 + 12); // ~5 pt mỗi ký tự ở cỡ 7–8, đệm ô 2 × 5 pt + 2
  }
  var free = avail - (fixed0 || 0);
  var flex = ideal.slice(fixed0 ? 1 : 0);
  var sum = flex.reduce(function (a, b) { return a + b; }, 0);
  var out = flex.map(function (w) { return w * free / sum; });
  if (sum > free) {
    // Co: cột nhỏ hơn 26 pt nâng lên 26, phần thiếu trừ đều vào các cột còn lại theo tỷ lệ
    for (var k = 0; k < 4; k++) {
      var under = 0, rest = 0;
      out.forEach(function (w) { if (w < 26) under += 26 - w; else rest += w; });
      if (!under) break;
      if (!(rest > 0)) break;
      out = out.map(function (w) { return w < 26 ? 26 : w - under * w / rest; });
    }
  }
  out = out.map(function (w) { return Math.floor(w); });
  return fixed0 ? [fixed0].concat(out) : out;
}

/**
 * Bảng dữ liệu có định dạng: tiêu đề nền xám nhạt chữ đậm, viền mảnh, cột # (khi `numbered`), số/tiền căn phải, ngày căn giữa,
 * hàng xen kẽ (≤ 300 dòng). types[i]: num | money | date | time | code | text. cellColor(r, c) → màu chữ riêng của ô (vd Đạt/Không đạt).
 * opts.pad: đệm ô nhỏ (2/4 pt thay mặc định 5 pt) — báo cáo năm gọn một tờ (d1.40).
 */
function pdfTable_(pd, head, rows, types, opts) {
  opts = opts || {};
  var numbered = !!opts.numbered;
  var h = numbered ? ['#'].concat(head) : head.slice();
  var ty = numbered ? ['num'].concat(types) : types.slice();
  var data = rows.map(function (r, i) { return numbered ? [String(i + 1)].concat(r) : r; });
  if (!data.length) data = [h.map(function (x, i) { return i === (numbered ? 1 : 0) ? (opts.empty || lab_('field.no_records')) : ''; })];
  var t = pdfAppendTable_(pd, [h].concat(data));
  t.setBorderWidth(1).setBorderColor(PDF_C_.line);
  var widths = pdfColWidths_(h, data, ty, pd.width, numbered ? 24 : 0);
  widths.forEach(function (w, i) { t.setColumnWidth(i, w); });
  var fs = opts.fontSize || (h.length > 9 ? 7 : 8);
  pdfText_(t, fs, PDF_C_.ink);
  var hr = t.getRow(0);
  pdfText_(hr, fs, PDF_C_.navy, true);
  for (var c = 0; c < h.length; c++) {
    var hc = hr.getCell(c);
    hc.setBackgroundColor(PDF_C_.head);
    hc.setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
    if (opts.pad) pdfCellPad_(hc, 2, 4);
    if (ty[c] === 'num' || ty[c] === 'money') pdfCellAlign_(hc, 'RIGHT');
    else if (ty[c] === 'date') pdfCellAlign_(hc, 'CENTER');
  }
  if (!rows.length) { pdfText_(t.getRow(1), fs, PDF_C_.muted, false, true); return t; }
  var zebra = data.length <= 300;
  var alignCols = [];
  ty.forEach(function (x, i) { if (x === 'num' || x === 'money') alignCols.push([i, 'RIGHT']); else if (x === 'date') alignCols.push([i, 'CENTER']); });
  for (var r = 1; r <= data.length; r++) {
    if (!pdfTimeLeft_(pd)) break;
    var row = t.getRow(r);
    if (numbered) pdfText_(row.getCell(0), fs, PDF_C_.muted);
    if (opts.pad) for (var pz = 0; pz < h.length; pz++) pdfCellPad_(row.getCell(pz), 2, 4);
    if (zebra && r % 2 === 0) for (var z = 0; z < h.length; z++) row.getCell(z).setBackgroundColor(PDF_C_.zebra);
    for (var a = 0; a < alignCols.length; a++) {
      var cell = row.getCell(alignCols[a][0]);
      if (cell.getNumChildren()) cell.getChild(0).asParagraph().setAlignment(DocumentApp.HorizontalAlignment[alignCols[a][1]]);
    }
    if (opts.cellColor) {
      for (var cc = numbered ? 1 : 0; cc < h.length; cc++) {
        var col = opts.cellColor(r - 1, numbered ? cc - 1 : cc);
        if (col) pdfText_(row.getCell(cc), fs, col, true);
      }
    }
  }
  return t;
}

/** Bảng nhãn – giá trị (hồ sơ, phiếu): cột nhãn nền nhạt */
function pdfKv_(pd, kv) {
  var data = kv.length ? kv : [[lab_('field.no_records'), '']];
  var t = pdfAppendTable_(pd, data);
  t.setBorderWidth(1).setBorderColor(PDF_C_.line);
  var wl = Math.round(pd.width * 0.32);
  t.setColumnWidth(0, wl).setColumnWidth(1, pd.width - wl);
  pdfText_(t, 9, PDF_C_.ink);
  for (var i = 0; i < data.length; i++) {
    if (!pdfTimeLeft_(pd)) break;
    var c = t.getRow(i).getCell(0);
    c.setBackgroundColor(PDF_C_.tile);
    pdfText_(c, 8, PDF_C_.muted, true);
  }
  return t;
}

/** Khối ký: Người lập (có tên người tạo khi biết) · Trưởng bộ phận; dòng hướng dẫn ký, khoảng trống để ký */
function pdfSign_(pd, preparedName, compact, leftKey, noName) {
  var spacer = pd.body.appendParagraph('');
  pdfPara_(spacer, { before: compact ? 0 : 14 });
  if (compact) spacer.setAttributes(pdfAttrs_({ FONT_SIZE: 4 })); // đoạn trống: đặt cỡ chữ bằng thuộc tính đoạn
  var hint = lab_('rpt.sign_hint');
  var gap = compact ? '\n\n' : '\n\n\n';
  // noName (biểu mẫu trống d1.43): không có hàng tên in sẵn — ký và ghi tên tay ở hàng trống
  var rows = [[lab_(leftKey || 'rpt.prepared_by'), lab_('rpt.approved_by')], [hint, hint], [gap, gap]];
  if (!noName) rows.push([preparedName || '', '']);
  var t = pdfPlain_(pdfAppendTable_(pd, rows));
  var half = Math.floor(pd.width / 2);
  t.setColumnWidth(0, half).setColumnWidth(1, pd.width - half);
  pdfText_(t, 9, PDF_C_.ink);
  pdfText_(t.getRow(0), 9, PDF_C_.navy, true);
  pdfText_(t.getRow(1), 7, PDF_C_.muted, false, true);
  if (!noName) pdfText_(t.getRow(3), 9, PDF_C_.ink, true);
  if (compact) pdfText_(t.getRow(2), 8);
  for (var r = 0; r < rows.length; r++) for (var c = 0; c < 2; c++) { pdfCellPad_(t.getRow(r).getCell(c), 1, 4); pdfCellAlign_(t.getRow(r).getCell(c), 'CENTER'); }
  return t;
}


/* ---------------- PDF bảng tháng của một máy ---------------- */

var PDF_CELL_C_ = {
  WARN: { bg: '#FFF4D6', fg: '#7A4D00' }, FAIL: { bg: '#FDECEA', fg: '#9B2C20' }, MISS: { bg: '#EEF1F4', fg: '#52606D' }, OKMARK: { fg: '#1E7B4A' },
  OFF: { bg: '#D9D9D9', fg: '#52606D' } // ngày nghỉ theo lịch (mẫu có "Nghỉ theo lịch") — ô xám như biểu giấy
};

/** Chữ ngắn trong ô bảng tháng */
function gridCellText_(r) {
  if (!r || r.result === 'EMPTY') return '';
  if (r.sym) return r.sym;
  if (r.input_type === 'NUMBER') return fmtNumVi_(r.value);
  if (r.input_type === 'THREE_PHASE') return Array.isArray(r.values) ? fmtNumVi_(Math.max.apply(null, r.values.filter(function (x) { return x !== null; }))) : '';
  if (r.result === 'OK') return '✓';
  if (r.result === 'WARN') return '!';
  return '✕';
}

/**
 * Lưới một mẫu (một ca nếu kiểm theo ca): hạng mục × kỳ trong tháng. Trả {head, rows, colors, counts, people}.
 * colors[r][c] = {bg, fg}; counts = {due, done, fail, warn}.
 */
function monthGrid_(md, tpl, shift, people, me) {
  var periods = monthPeriods_(tpl.frequency, md.ym, shift);
  // Gán cũ đã ngừng và gán mới của cùng mẫu: ưu tiên gán đang dùng (như Bảng tháng trên app, d1.50)
  var asgs = md.assignments.filter(function (a) { return a.template_id === tpl.template_id; });
  var asg = asgs.filter(function (a) { return a.active; })[0] || asgs[0] || null;
  var inUse = !!asg && !!asg.active && !!tpl.active && !!md.machine.active;
  var runs = md.runs.filter(function (r) { return r.template_id === tpl.template_id && (tpl.frequency !== 'SHIFT' || String(r.shift) === String(shift)); });
  var runBy = {};
  runs.forEach(function (r) { runBy[r.period_key] = r; });
  var missedBy = {};
  md.missed.forEach(function (m) { if (m.template_id === tpl.template_id) missedBy[m.period_key] = m; });
  var items = templateItems_(tpl.template_id, tpl.revision);
  // Hạng mục máy này không có (bỏ ở Tiêu chuẩn riêng) và tháng này không có giá trị: không in dòng
  var keys = items.map(function (it) { return effItem_(it, asg ? asg.overrides_json : null); })
    .filter(function (e) { return !offSkip_(e, runs); })
    .map(function (e) { return { key: e.item_key, vi: e.name_vi, zh: e.name_zh, std: stdText_(e, 'vi'), pm: isPmItem_(e), cycle: e.cycle || '' }; });
  // Hạng mục chỉ có ở phiên bản cũ (đã bỏ khỏi mẫu) nhưng có kết quả trong tháng: vẫn hiện để không mất số liệu
  runs.forEach(function (r) {
    (r.results_json || []).forEach(function (x) {
      if (x.result === 'EMPTY' && items.some(function (it) { return it.item_key === x.item_key; })) return; // hạng mục đang bỏ ở máy này
      if (!keys.some(function (k) { return k.key === x.item_key; })) keys.push({ key: x.item_key, vi: x.name_vi, zh: x.name_zh, std: x.std_vi || '', pm: !!x.pm, cycle: x.cycle || '' });
    });
  });
  // Bảo dưỡng định kỳ (d1.25): phần B sau phần kiểm tra hằng ngày, như biểu giấy — ô trắng ngày có lịch, ô xám ngày không có lịch
  var planAll = pmPlan_(tpl), plan = {};
  // Đợt trước ngày gán máy không phải của máy này (như pm.report và app, d1.50)
  Object.keys(planAll).forEach(function (k) { plan[k] = planAll[k].filter(function (d) { return !asg || !asg.start_date || d >= asg.start_date; }); });
  var planIn = function (key, per) { return (plan[key] || []).some(function (d) { return d >= per.date && d <= per.last; }); };
  var pmKeys = keys.filter(function (k) { return k.pm; });
  keys = keys.filter(function (k) { return !k.pm; });
  pmKeys = pmKeys.filter(function (k) {
    var inMonth = (plan[k.key] || []).some(function (d) { return d.slice(0, 7) === md.ym; });
    return inMonth || runs.some(function (r) { return (r.results_json || []).some(function (x) { return x.item_key === k.key && x.result !== 'EMPTY'; }); });
  });
  // Ca mẫu (hoặc giờ ca) đã bỏ: chỉ tính phải kiểm tới lần kiểm cuối của ca đó trong tháng, sau đó để trống (d1.48; như Bảng tháng trên app)
  var cfg = md.frz ? md.frz.shifts : null; // tháng đã chốt: giờ ca lúc chốt (d1.49)
  var gone = tpl.frequency === 'SHIFT' && tplShifts_(tpl, cfg).indexOf(String(shift)) < 0;
  var lastRun = runs.reduce(function (m, r) { return String(r.work_date) > m ? String(r.work_date) : m; }, '');
  var nowMs = nowEffMs_(); // THỬ: dời theo TEST_TODAY như Bảng tháng trên app
  // Tháng đã chốt nhìn như lúc chốt (d1.49): tuần nối sang tháng sau lúc đó chưa hết thì vẫn để trống, không thành bỏ sót
  var frzAt = md.frz ? parseTime_(md.frz.at) : null;
  if (frzAt) nowMs = Math.min(nowMs, frzAt.getTime() + nowMs - now_().getTime());
  var counts = { due: 0, done: 0, fail: 0, warn: 0 };
  var state = periods.map(function (per) {
    var sp = periodSpan_(tpl.frequency, per, shift, cfg);
    var run = runBy[per.key] || null;
    var started = sp.start <= nowMs, ended = sp.end <= nowMs;
    var inScope = !asg || !asg.start_date || per.last >= asg.start_date;
    // Ngày nghỉ theo lịch (d1.11): không phải kiểm, không bỏ sót, ô xám
    var off = !!tplOffDay_(tpl, per.date, md.frz ? md.frz.cal : null); // tháng đã chốt: lịch nghỉ lúc chốt (d1.33)
    // Bỏ sót chỉ khi gán mẫu, mẫu và máy đều còn dùng (như Chờ xử lý và Bảng tháng trên app)
    var due = ended && inScope && !off && !(gone && per.date > lastRun) && inUse;
    if (missedBy[per.key]) due = true; // đã ghi lý do bỏ sót: vẫn là bỏ sót dù sau đó ngừng gán (như app, d1.50)
    if (run) { counts.due++; counts.done++; counts.fail += run.fail_count || 0; counts.warn += run.warn_count || 0; } else if (due) counts.due++;
    return { run: run, miss: !run && due, excused: !!missedBy[per.key], future: !started, off: off };
  });
  // Kiểm theo ngày/ca: dưới số ngày ghi thứ viết tắt (T2…CN), Chủ nhật chữ đỏ (người dùng yêu cầu 07/12/2026)
  var byDay = tpl.frequency === 'DAY' || tpl.frequency === 'SHIFT';
  var sun = [];
  var head = ['#', lab_('rpt.col_item'), lab_('rpt.col_std')].concat(periods.map(function (p, j) {
    if (!byDay) return p.label;
    var wd = new Date(p.date + 'T00:00:00Z').getUTCDay() || 7;
    if (wd === 7) sun.push(j + 3);
    return p.label + '\n' + ((LABELS['wd_short.' + wd] || [''])[0]);
  }));
  var rows = [], colors = [], meta = [];
  keys.forEach(function (k, i) {
    // Ít cột kỳ (tuần/tháng): cột hạng mục rộng → Việt · Trung một dòng cho hàng thấp; theo ngày/ca: hai dòng
    var row = [String(i + 1), (k.vi || '') + (k.zh ? (periods.length > 12 ? '\n' : ' · ') + k.zh : ''), k.std || ''];
    var col = [null, null, null];
    state.forEach(function (st) {
      if (st.run) {
        var x = (st.run.results_json || []).filter(function (y) { return y.item_key === k.key; })[0];
        row.push(gridCellText_(x));
        col.push(x && (x.result === 'WARN' || x.result === 'FAIL') ? PDF_CELL_C_[x.result] : (x && x.result === 'OK' && gridCellText_(x) === '✓' ? PDF_CELL_C_.OKMARK : null));
      } else if (st.miss) { row.push('–'); col.push(PDF_CELL_C_.MISS); } else { row.push(''); col.push(st.off ? PDF_CELL_C_.OFF : null); }
    });
    rows.push(row); colors.push(col); meta.push({ t: 'A', key: k.key });
  });
  // Người kiểm (số thứ tự, chú thích dưới bảng) và trưởng bộ phận xác nhận ngày
  var who = ['', lab_('rpt.row_checker'), ''], conf = ['', lab_('rpt.row_confirm'), ''];
  var wc = [null, null, null], cc = [null, null, null];
  state.forEach(function (st, j) {
    if (st.run) {
      if (!people.map[st.run.checked_by]) { people.list.push(st.run.checked_by); people.map[st.run.checked_by] = people.list.length; }
      // Tên ngắn (chữ cuối của tên, ≤ 6 ký tự) như bản xem trước trong app; không có tên thì số thứ tự
      who.push(people.short ? people.short(st.run.checked_by) || String(people.map[st.run.checked_by]) : String(people.map[st.run.checked_by])); wc.push(null);
    } else { who.push(st.miss ? '–' : ''); wc.push(st.miss ? PDF_CELL_C_.MISS : (st.off ? PDF_CELL_C_.OFF : null)); }
    var per = periods[j];
    var ok = (tpl.frequency === 'DAY' || tpl.frequency === 'SHIFT') && dayLocked_(per.date, md.machine.area_id, md.confirms, md.machine.machine_id);
    // Ngày nghỉ: ô xám kéo hết xuống hàng Trưởng BP xác nhận (người dùng báo 07/12/2026)
    conf.push(ok ? '✓' : ''); cc.push(ok ? PDF_CELL_C_.OKMARK : (state[j].off && !state[j].run ? PDF_CELL_C_.OFF : null));
  });
  rows.push(who); colors.push(wc); meta.push({ t: 'who' });
  var extra = [rows.length - 1];
  var pmStat = { plan: 0, done: 0, open: 0 };
  // Việc bảo dưỡng làm ở M&E (d1.41, người dùng 19/12/2026: "biểu đầy đủ từ checksheet và lần bảo dưỡng"): thêm vào phần B như biểu giấy
  var meRows = byDay && Array.isArray(me) ? me : [];
  if (pmKeys.length || meRows.length) {
    var todayIso = todayVN_();
    pmKeys.forEach(function (k, i) {
      var row = ['B' + (i + 1), (k.vi || '') + (k.zh ? (periods.length > 12 ? '\n' : ' · ') + k.zh : ''),
        (k.cycle ? lab_('cycle.' + k.cycle).split(' · ')[0] + (k.std ? ' · ' : '') : '') + (k.std || '')];
      var col = [null, null, null];
      state.forEach(function (st, j) {
        var x = st.run ? (st.run.results_json || []).filter(function (y) { return y.item_key === k.key; })[0] : null;
        if (x && x.result !== 'EMPTY') {
          row.push(gridCellText_(x));
          col.push(x.result === 'WARN' || x.result === 'FAIL' ? PDF_CELL_C_[x.result] : (gridCellText_(x) === '✓' ? PDF_CELL_C_.OKMARK : null));
        } else { row.push(''); col.push(planIn(k.key, periods[j]) ? null : PDF_CELL_C_.OFF); }
      });
      rows.push(row); colors.push(col); meta.push({ t: 'B', key: k.key });
      // Thống kê đợt kế hoạch trong tháng (mục lục hồ sơ tháng): đã làm (đúng ngày/muộn trong tháng) · chưa làm tới hôm nay
      var doneDates = [];
      runs.forEach(function (r) { (r.results_json || []).forEach(function (x) { if (x.item_key === k.key && x.result !== 'EMPTY') doneDates.push({ d: String(r.work_date) }); }); });
      doneDates.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
      pmOccur_(planAll[k.key] || [], doneDates, todayIso).forEach(function (o) {
        // Đợt trước ngày gán, hoặc biểu/máy đã ngừng: chỉ tính đợt đã làm
        if (o.plan.slice(0, 7) !== md.ym || (!o.done && (!inUse || (plan[k.key] || []).indexOf(o.plan) < 0))) return;
        pmStat.plan++;
        if (o.status === 'DONE' || o.status === 'LATE') pmStat.done++;
        else if (o.status === 'MISSED' || o.status === 'OVERDUE') pmStat.open++;
      });
    });
    // Việc M&E: mỗi kế hoạch một hàng nối số thứ tự phần B; ô trắng ngày KH, ✓ ngày làm, – đợt quá hạn/bỏ lỡ, ⊘ đợt hủy
    var meBy = {}; // ngày → [tên người làm M&E]
    var meOn = {}; // ngày có đợt M&E (ô Người bảo dưỡng không xám)
    meRows.forEach(function (pl, i) {
      var cells = meGridCells_(pl, md.ym);
      Object.keys(cells.plan).forEach(function (d) { meOn[d] = true; });
      Object.keys(cells.by).forEach(function (d) { (meBy[d] = meBy[d] || []).push.apply(meBy[d], cells.by[d]); meOn[d] = true; });
      var std = [pl.cycle ? lab_('cycle.' + pl.cycle).split(' · ')[0] : '', 'M&E' + (pl.plan_code ? ' ' + pl.plan_code : '')].filter(Boolean).join(' · ');
      var row = ['B' + (pmKeys.length + i + 1), (pl.title_vi || pl.title_zh || '') + (pl.title_zh && pl.title_vi ? (periods.length > 12 ? '\n' : ' · ') + pl.title_zh : ''), std];
      var col = [null, null, null];
      periods.forEach(function (per) {
        var m = cells.mark[per.date];
        if (m) { row.push(m.txt); col.push(m.col); } else { row.push(''); col.push(cells.plan[per.date] ? null : PDF_CELL_C_.OFF); }
      });
      rows.push(row); colors.push(col); meta.push({ t: 'M', key: 'me:' + pl.plan_id });
      pmStat.plan += cells.stat.plan; pmStat.done += cells.stat.done; pmStat.open += cells.stat.open;
    });
    // Người bảo dưỡng: tên ngắn người ghi việc bảo dưỡng trong ngày (cả người làm bên M&E)
    var pw = ['', lab_('rpt.row_maint'), ''], pc = [null, null, null];
    state.forEach(function (st, j) {
      var ids = [];
      if (st.run) (st.run.results_json || []).forEach(function (x) {
        if (!x.pm || x.result === 'EMPTY') return;
        var id = x.by || st.run.checked_by;
        if (ids.indexOf(id) < 0) ids.push(id);
      });
      ids.forEach(function (id) { if (!people.map[id]) { people.list.push(id); people.map[id] = people.list.length; } });
      var names = ids.map(function (id) { return people.short ? people.short(id) || String(people.map[id]) : String(people.map[id]); });
      (meBy[periods[j].date] || []).forEach(function (full) {
        var sh = people.shortMe ? people.shortMe(full) : meShortName_(full);
        people.ext = people.ext || {};
        if (sh && !people.ext[sh]) people.ext[sh] = full;
        if (sh && names.indexOf(sh) < 0) names.push(sh);
      });
      pw.push(names.join(' '));
      var planned = pmKeys.some(function (k) { return planIn(k.key, periods[j]); }) || !!meOn[periods[j].date];
      pc.push(names.length || planned ? null : PDF_CELL_C_.OFF);
    });
    rows.push(pw); colors.push(pc); meta.push({ t: 'maint' }); extra.push(rows.length - 1);
  }
  rows.push(conf); colors.push(cc); meta.push({ t: 'conf' }); extra.push(rows.length - 1);
  // Kỳ bỏ sót (chưa có lý do / đã có lý do) cho mục lục hồ sơ tháng; ký hiệu dùng trong mẫu cho dòng chú giải
  var missed = [], excused = [];
  state.forEach(function (st, j) { if (st.miss) (st.excused ? excused : missed).push(periods[j].label); });
  var syms = [];
  items.forEach(function (it) {
    (Array.isArray(it.choices_json) ? it.choices_json : []).forEach(function (c) {
      if (c && c.sym && !syms.some(function (x) { return x.sym === c.sym; })) syms.push({ sym: String(c.sym), vi: c.vi || '', zh: c.zh || '' });
    });
  });
  return { head: head, rows: rows, colors: colors, meta: meta, counts: counts, nCols: head.length, sun: sun, missed: missed, excused: excused, syms: syms, extra: extra, pm: pmStat,
    me: meRows.length, periods: periods.map(function (p) { return p.label; }) };
}

/** Tên ngắn người làm bên M&E (chữ cuối, ≤ 6 ký tự) như người kiểm */
function meShortName_(full) {
  var w = String(full || '').trim().split(/\s+/);
  return w.length && w[0] ? w[w.length - 1].slice(0, 6) : '';
}

/**
 * Ô của một kế hoạch M&E trong tháng: plan {ngày: true} (ô trắng), mark {ngày: {txt, col}}, by {ngày: [người làm]},
 * stat {plan, done, open} — đợt theo lịch trong tháng (không tính phiếu ngoài lịch, đợt hủy).
 */
function meGridCells_(pl, ym) {
  var out = { plan: {}, mark: {}, by: {}, stat: { plan: 0, done: 0, open: 0 } };
  (pl.occ || []).forEach(function (o) {
    var inM = String(o.date || '').slice(0, 7) === ym;
    if (inM && !o.extra) out.plan[o.date] = true;
    if (o.status === 'DONE' || o.status === 'LATE') {
      var d = o.done || o.date;
      if (String(d).slice(0, 7) === ym) {
        out.mark[d] = { txt: '✓', col: PDF_CELL_C_.OKMARK };
        if (o.by) (out.by[d] = out.by[d] || []).push(o.by);
      }
      if (inM && !o.extra) { out.stat.plan++; out.stat.done++; }
    } else if (o.status === 'MISSED' || o.status === 'OVERDUE') {
      if (inM) { if (!out.mark[o.date]) out.mark[o.date] = { txt: '–', col: PDF_CELL_C_.MISS }; if (!o.extra) { out.stat.plan++; out.stat.open++; } }
    } else if (o.status === 'CANCELLED') {
      if (inM && !out.mark[o.date]) out.mark[o.date] = { txt: '⊘', col: { fg: PDF_C_.muted } };
    } else if (inM && !o.extra) out.stat.plan++;
  });
  return out;
}

/** Bảng lưới tháng trong PDF: cột hẹp đều cho các kỳ, ô màu theo kết quả */
/** Số dòng ước lượng của một ô chữ: ký tự Hán rộng 1 em, ký tự khác ~0,5 em (Arial), nới 2 % vì xuống dòng theo từ */
function pdfEstLines_(text, widthPt, size) {
  return String(text || '').split('\n').reduce(function (n, seg) {
    var w = 0;
    for (var i = 0; i < seg.length; i++) w += /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(seg[i]) ? size : size * 0.5;
    return n + Math.max(1, Math.ceil(w * 1.02 / Math.max(1, widthPt)));
  }, 0);
}

/**
 * Cỡ bảng tự giãn (d1.18, người dùng chọn 07/12/2026): khung giống nhau (cùng cột), biểu ít hạng mục / tên ngắn thì chữ to hơn,
 * hàng cao hơn cho kín trang; biểu dài giữ cỡ nhỏ để vừa một trang. Ước lượng chiều cao từng hàng theo độ dài chữ (pdfEstLines_),
 * chọn mức to nhất còn vừa phần dành cho các hàng hạng mục (budget), rồi chia phần thừa thành chiều cao tối thiểu đều nhau (minH).
 * fs = chữ hạng mục/tiêu chuẩn, mark = ký hiệu ô kiểm (✓ ✗ △ …), markLong = số đo ≥ 4 ký tự (cột ngày ~17 pt: số > 8 pt xuống dòng),
 * padV = đệm trên/dưới. Phiếu nhiều bảng (mẫu theo ca in cả 3 ca) hoặc không có budget: mức nhỏ nhất, không giãn.
 */
function pdfGridScale_(g, many, rest, budget, wPer) {
  if (g.fitAll && budget) return pdfGridFit_(g, many, rest, budget, wPer);
  var levels = many
    ? [{ fs: 9, mark: 11, markLong: 8, padV: 2 }, { fs: 8, mark: 10, markLong: 8, padV: 2 }, { fs: 8, mark: 9, markLong: 8, padV: 1 }, { fs: 7, mark: 8, markLong: 8, padV: 1 }]
    : [{ fs: 10, mark: 12, markLong: 12, padV: 3 }, { fs: 9, mark: 11, markLong: 11, padV: 2 }, { fs: 8, mark: 10, markLong: 10, padV: 1 }];
  // Biểu mẫu trống (d1.43): thêm mức chữ 6 pt cho biểu dài để cả biểu + ô ký vừa một trang (ô kiểm trống, không cần chữ to)
  if (g.tight) levels = levels.concat([{ fs: 7, mark: 8, markLong: 7, padV: 0 }, { fs: 6, mark: 7, markLong: 6, padV: 0 }]);
  var ex = g.extra || [g.rows.length - 2, g.rows.length - 1];
  var items = g.rows.filter(function (r, i) { return ex.indexOf(i) < 0; });
  budget = budget ? budget - Math.max(0, ex.length - 2) * 14 : budget; // hàng Người bảo dưỡng (d1.25) chiếm chỗ như hàng Người kiểm
  var smallest = levels[levels.length - 1];
  var w62 = Math.round(rest * 0.62);
  if (!budget || !items.length) return { fs: smallest.fs, mark: smallest.mark, markLong: smallest.markLong, padV: smallest.padV, minH: 0, wItem: w62, wStd: rest - w62 };
  for (var k = 0; k < levels.length; k++) {
    var L = levels[k];
    var lh = L.fs * 1.15, markH = L.mark * 1.15 * (many ? 1.15 : 1);
    // Chia độ rộng Hạng mục / Tiêu chuẩn sao cho tổng chiều cao ước lượng nhỏ nhất (ít xuống dòng nhất)
    var best = null;
    [0.5, 0.55, 0.6, 0.65, 0.7, 0.75].forEach(function (ratio) {
      var wI = Math.round(rest * ratio), wS = rest - wI;
      var hh = items.map(function (row) {
        var lines = Math.max(pdfEstLines_(row[1], wI - 4, L.fs), pdfEstLines_(row[2], wS - 4, L.fs));
        return Math.max(lines * lh, markH) + 2 * L.padV + 1;
      });
      var tot = hh.reduce(function (a, x) { return a + x; }, 0);
      if (!best || tot < best.tot - 0.01) best = { tot: tot, hs: hh, wItem: wI, wStd: wS };
    });
    var hs = best.hs;
    var b = budget - (L.fs - smallest.fs) * 6; // hàng tiêu đề + 2 hàng cuối cao thêm theo cỡ chữ
    var sum = hs.reduce(function (a, x) { return a + x; }, 0);
    if (sum > b && k < levels.length - 1) continue;
    // Chiều cao tối thiểu lớn nhất mà tổng vẫn ≤ b (hàng nhiều dòng vẫn cao hơn)
    var minH = 0;
    for (var m = 60; m > 0; m--) {
      if (hs.reduce(function (a, x) { return a + Math.max(x, m); }, 0) <= b) { minH = m; break; }
    }
    return { fs: L.fs, mark: L.mark, markLong: L.markLong, padV: L.padV, minH: Math.max(0, minH - 1), wItem: best.wItem, wStd: best.wStd };
  }
}

/**
 * Biểu mẫu trống (d1.45, người dùng 19/12/2026: "ưu tiên phần bảng to ra, chữ ký sát mép dưới"): budget = chiều cao CẢ bảng (tiêu đề cột,
 * hàng hạng mục, hàng Người kiểm / Người bảo dưỡng / Trưởng BP). Ước lượng tiêu đề cột và hàng cuối theo từng cỡ chữ (không trừ cố định
 * như pdfGridScale_ cũ), chọn cỡ to nhất mà tổng hàng hạng mục (cộng 8 % dự phòng xuống dòng) vừa phần còn lại, rồi giãn hàng hạng mục
 * cho kín đúng phần đó (minH không trừ 1) — bảng chiếm hết chỗ, khối ký xuống sát cuối trang.
 */
function pdfGridFit_(g, many, rest, budget, wPer) {
  var levels = many
    ? [{ fs: 10, mark: 11, markLong: 8, padV: 2 }, { fs: 9, mark: 11, markLong: 8, padV: 2 }, { fs: 8, mark: 10, markLong: 8, padV: 2 },
      { fs: 8, mark: 9, markLong: 8, padV: 1 }, { fs: 7, mark: 8, markLong: 8, padV: 1 }, { fs: 7, mark: 8, markLong: 7, padV: 0 }, { fs: 6, mark: 7, markLong: 6, padV: 0 }]
    : [{ fs: 11, mark: 12, markLong: 12, padV: 3 }, { fs: 10, mark: 12, markLong: 12, padV: 3 }, { fs: 9, mark: 11, markLong: 11, padV: 2 },
      { fs: 8, mark: 10, markLong: 10, padV: 1 }, { fs: 7, mark: 8, markLong: 7, padV: 0 }, { fs: 6, mark: 7, markLong: 6, padV: 0 }];
  var ex = g.extra || [g.rows.length - 2, g.rows.length - 1];
  var F = 3;
  var pick = null;
  for (var k = 0; k < levels.length; k++) {
    var L = levels[k];
    var lh = L.fs * 1.15, markH = L.mark * 1.15 * (many ? 1.15 : 1);
    var headLines = 1;
    g.head.forEach(function (h, c) { if (c >= F) headLines = Math.max(headLines, pdfEstLines_(h, Math.max(1, (wPer || 18) - 2), L.fs)); });
    var best = null;
    [0.5, 0.55, 0.6, 0.65, 0.7, 0.75].forEach(function (ratio) {
      var wI = Math.round(rest * ratio), wS = rest - wI;
      var hl = Math.max(headLines, pdfEstLines_(g.head[1], wI - 2, L.fs), pdfEstLines_(g.head[2], wS - 2, L.fs));
      var fixed = hl * lh + 4.5, hs = [];
      g.rows.forEach(function (row, i) {
        var lines = Math.max(pdfEstLines_(row[1], wI - 4, L.fs), pdfEstLines_(row[2], wS - 4, L.fs));
        if (ex.indexOf(i) >= 0) fixed += lines * lh + 2 * L.padV + 2.5;
        else hs.push(Math.max(lines * lh, markH) + 2 * L.padV + 1);
      });
      var tot = fixed + hs.reduce(function (a, x) { return a + x; }, 0);
      if (!best || tot < best.tot - 0.01) best = { tot: tot, fixed: fixed, hs: hs, wItem: wI, wStd: wS };
    });
    var b = budget - best.fixed;
    var sum = best.hs.reduce(function (a, x) { return a + x; }, 0);
    pick = { L: L, best: best, b: b };
    if (sum * 1.08 <= b) break;
  }
  var minH = 0;
  for (var m = 120; m > 0; m--) {
    if (pick.best.hs.reduce(function (a, x) { return a + Math.max(x, m); }, 0) <= pick.b) { minH = m; break; }
  }
  return { fs: pick.L.fs, mark: pick.L.mark, markLong: pick.L.markLong, padV: pick.L.padV, minH: minH, wItem: pick.best.wItem, wStd: pick.best.wStd };
}

function pdfGrid_(pd, g, budget) {
  var t = pdfAppendTable_(pd, [g.head].concat(g.rows));
  t.setBorderWidth(1).setBorderColor(PDF_C_.grid);
  var F = 3; // số cột trước các cột kỳ: #, Hạng mục, Tiêu chuẩn
  var nPer = g.nCols - F, many = nPer > 20;
  // Cột kỳ: theo ngày thì chia đều phần còn lại; theo tuần/tháng (ít cột) thì cột kỳ ≤ 64 pt, phần thừa cho hạng mục/tiêu chuẩn (ít xuống dòng)
  var wNo = 14, avail = pd.width - wNo;
  var wPer = many ? Math.max(14, Math.floor((avail - 218) / nPer)) : Math.min(64, Math.floor((avail - 240) / Math.max(1, nPer)));
  var rest = avail - wPer * nPer;
  // Cỡ chữ, đệm, chiều cao hàng, chia cột Hạng mục/Tiêu chuẩn theo nội dung (pdfGridScale_); ô kiểm chữ đậm, căn giữa cả dọc
  var sc = pdfGridScale_(g, many, rest, budget, wPer);
  t.setColumnWidth(0, wNo).setColumnWidth(1, sc.wItem).setColumnWidth(2, sc.wStd);
  for (var c = F; c < g.nCols; c++) t.setColumnWidth(c, wPer);
  var fs = sc.fs, fsMark = sc.mark, padV = sc.padV;
  pdfText_(t, fsMark, PDF_C_.ink, true);
  // d1.17: mỗi ô định dạng bằng một lệnh setAttributes (ô) + một lệnh (đoạn) thay vì ~10 lệnh lẻ — bản d1.16 hết 12 giây giữa chừng,
  // các hàng sau giữ cỡ chữ mặc định và đẩy phiếu sang trang 2. Google không nhận cách gộp thì quay về lệnh lẻ.
  var A = DocumentApp.Attribute, fast = true;
  var cellA = function (pv, ph, bg) {
    var o = {};
    o[A.PADDING_TOP] = pv; o[A.PADDING_BOTTOM] = pv; o[A.PADDING_LEFT] = ph; o[A.PADDING_RIGHT] = ph;
    o[A.VERTICAL_ALIGNMENT] = DocumentApp.VerticalAlignment.CENTER;
    if (bg) o[A.BACKGROUND_COLOR] = bg;
    return o;
  };
  var paraA = function (align, line, size, color, bold) {
    var o = {};
    if (align) o[A.HORIZONTAL_ALIGNMENT] = DocumentApp.HorizontalAlignment[align];
    if (line) { o[A.LINE_SPACING] = line; o[A.SPACING_BEFORE] = 0; o[A.SPACING_AFTER] = 0; }
    if (size) o[A.FONT_SIZE] = size;
    if (color) o[A.FOREGROUND_COLOR] = color;
    if (bold !== undefined && bold !== null) o[A.BOLD] = !!bold;
    return o;
  };
  // style một ô: ca = thuộc tính ô, pa = thuộc tính mọi đoạn trong ô; slow() = cách cũ khi cách gộp lỗi
  var style = function (cell, ca, pa, slow, one) {
    if (fast) {
      try {
        cell.setAttributes(ca);
        if (one) { cell.getChild(0).asParagraph().setAttributes(pa); return; } // ô kiểm chỉ một đoạn: bớt lệnh
        var n = cell.getNumChildren();
        for (var k = 0; k < n; k++) { var ch = cell.getChild(k); if (ch.getType() === DocumentApp.ElementType.PARAGRAPH) ch.asParagraph().setAttributes(pa); }
        return;
      } catch (e) { fast = false; console.warn('PDF_STEP grid.fast ' + (e && e.message ? e.message : e)); }
    }
    pdfTry_('grid.slow', slow);
  };
  var hr = t.getRow(0);
  var sunSet = {};
  (g.sun || []).forEach(function (c) { sunSet[c] = true; });
  for (var h = 0; h < g.nCols; h++) {
    (function (hc, h) {
      var col = sunSet[h] ? PDF_C_.bad : PDF_C_.navy;
      style(hc, cellA(2, 1, PDF_C_.head), paraA(h >= F ? 'CENTER' : null, 1, fs, col, true), function () {
        hc.setBackgroundColor(PDF_C_.head); pdfCellPad_(hc, 2, 1); pdfText_(hc, fs, col, true);
        if (h >= F) { pdfCellAlign_(hc, 'CENTER'); pdfCellLine_(hc, 1); }
      });
    })(hr.getCell(h), h);
  }
  for (var r = 0; r < g.rows.length; r++) {
    if (!pdfTimeLeft_(pd)) break;
    var row = t.getRow(r + 1);
    var extra = (g.extra || [g.rows.length - 2, g.rows.length - 1]).indexOf(r) >= 0;
    if (sc.minH && !extra) pdfTry_('grid.minh', function () { row.setMinimumHeight(sc.minH); });
    for (var c2 = 0; c2 < g.nCols; c2++) {
      (function (cell, c2, col, txt) {
        var bg = col && col.bg ? col.bg : (extra && c2 === 1 ? PDF_C_.tile : null);
        if (c2 >= F) {
          // Ô kiểm: chữ to đậm (đã đặt cho cả bảng); hai hàng cuối (Người kiểm, Trưởng BP) chữ thường cỡ hạng mục
          // Số đo dài (≥ 4 ký tự, vd 0,72) dùng cỡ markLong để không xuống dòng trong cột hẹp
          var size = extra ? fs : (txt.length >= 4 && sc.markLong < fsMark ? sc.markLong : null);
          var pa = paraA('CENTER', many ? null : 1, size, col ? col.fg : null, extra ? !!col : null);
          style(cell, cellA(padV, 0, bg), pa, function () {
            pdfCellPad_(cell, padV, 0); pdfCellAlign_(cell, 'CENTER'); cell.setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
            if (bg) cell.setBackgroundColor(bg);
            pdfText_(cell, size || fsMark, col ? col.fg : null, extra ? !!col : true);
          }, true);
        } else {
          var fg = c2 === 0 ? PDF_C_.muted : (extra && c2 === 1 ? PDF_C_.navy : PDF_C_.ink);
          var b = extra && c2 === 1;
          style(cell, cellA(padV, 2, bg), paraA(null, 1, fs, fg, b), function () {
            pdfCellPad_(cell, padV, 2); if (bg) cell.setBackgroundColor(bg); pdfText_(cell, fs, fg, b); pdfCellLine_(cell, 1);
          });
        }
      })(row.getCell(c2), c2, g.colors[r][c2], String(g.rows[r][c2] || ''));
    }
  }
  return t;
}

/** Chú giải ký hiệu của các mẫu trong phiếu: "Ký hiệu: ✓ Đạt/正常 · ✗ Không đạt/异常 …" (rỗng khi mẫu không dùng ký hiệu) */
function symLegend_(grids) {
  var seen = {}, parts = [];
  grids.forEach(function (g) {
    (g.syms || []).forEach(function (x) { if (!seen[x.sym]) { seen[x.sym] = true; parts.push(x.sym + ' ' + x.vi + (x.zh ? '/' + x.zh : '')); } });
  });
  return parts.length ? lab_('rpt.symbols') + ': ' + parts.join(' · ') : '';
}

/**
 * Khung in chung một máy trong tháng (A4 ngang, như biểu giấy): hàng tiêu đề [logo | tên máy | mã biểu, số, lập lúc], dòng thiết bị ·
 * khu vực · tháng, mỗi mẫu/ca một bảng hạng mục × kỳ, chú giải (cả ký hiệu), bất thường + cách xử lý, lý do bỏ sót, khối ký.
 * Dùng cho report.pdf (một máy) và hồ sơ tháng (dossier, mỗi máy một trang). o = {code, shift, logo, prepared, right: [dòng thêm ô phải],
 * budgetAdj: pt bớt khỏi phần dành cho bảng}. Trả [{template_id, template_code, form_code, name_vi, name_zh, shift, counts, missed,
 * excused, open_fail}] cho mục lục.
 */
function machineSheet_(pd, md, tpls, o) {
  var mac = md.machine;
  var macName = (mac.name_vi || '') + (mac.name_zh ? ' · ' + mac.name_zh : '');
  // Tiêu đề phiếu = tên thiết bị (người dùng yêu cầu 07/12/2026), không còn chữ "Phiếu kiểm tra thiết bị"
  var titleVi = String(mac.name_vi || mac.name_zh || mac.machine_code || '').toUpperCase();
  var titleZh = mac.name_vi && mac.name_zh ? String(mac.name_zh) : '';
  var nowIso = isoVN_(now_());
  // Mã biểu mẫu ISO của các mẫu trong phiếu (Templates.form_code), in ở ô phải hàng tiêu đề
  var formCodes = tpls.map(function (t) { return trimStr_(t.form_code); }).filter(function (c, i, a) { return c && a.indexOf(c) === i; });
  var fmtL = function (l) { return l[0] + ': ' + l[1]; };
  // Logo to đặt cạnh tiêu đề (cùng hàng), không đặt ở đầu trang: logo to hơn mà phiếu không cao thêm (người dùng yêu cầu 07/12/2026)
  pdfTitleLogo_(pd, o.logo, titleVi, titleZh, (formCodes.length ? [[lab_('rpt.form_code'), formCodes.join(', ')]] : []).concat([
    [lab_('rpt.number'), o.code],
    [lab_('rpt.generated_at'), fmtDateVN_(nowIso) + ' ' + nowIso.slice(11, 16)]
  ]).map(fmtL).concat(o.right || []));
  var areaName = md.area ? (md.area.area_code ? md.area.area_code + ' · ' : '') + (md.area.name_vi || '') + (md.area.name_zh ? ' · ' + md.area.name_zh : '') : '';
  pdfSumLine_(pd, [
    { label: lab_('rpt.machine'), value: mac.machine_code + ' · ' + macName },
    { label: lab_('rpt.area'), value: areaName || '—' },
    { label: lab_('rpt.month'), value: md.ym.slice(5, 7) + '/' + md.ym.slice(0, 4) }
  ]);
  var dir = o.dir || userDirectory_();
  var nm = function (id) { var u = dir[id]; return u ? u.employee_code + ' ' + u.display_name : ''; };
  // Tên ngắn trong ô (chữ cuối của tên); trùng nhau thì thêm chữ đầu tên đệm để phân biệt (shortNames_, d1.50)
  var who = [];
  md.runs.forEach(function (r) {
    [r.checked_by].concat((r.results_json || []).map(function (x) { return x.by; })).forEach(function (id) { if (id) who.push([id, dir[id] ? dir[id].display_name : '']); });
  });
  var known = who.map(function (w) { return w[1]; });
  ((o.me && o.me.plans) || []).forEach(function (pl) { (pl.occ || []).forEach(function (x) { if (x.by && known.indexOf(x.by) < 0) who.push(['me:' + x.by, x.by]); }); });
  var shorts = shortNames_(who);
  var shortNm = function (id) { return shorts[id] || ''; };
  var shortMe = function (full) {
    if (shorts['me:' + full]) return shorts['me:' + full];
    var same = who.filter(function (w) { return w[1] === full; })[0];
    return same ? shortNm(same[0]) : meShortName_(full);
  };
  var people = { list: [], map: {}, short: shortNm, shortMe: shortMe };
  var shiftsAll = (md.frz && md.frz.shifts) || shiftsCfg_();
  // Đếm số bảng: một bảng thì không in dòng tên mẫu (người dùng bỏ dòng "MS-…" 07/12/2026); nhiều bảng thì dòng ngắn tên mẫu · ca
  var shiftsOf = function (tpl) {
    var shifts = tpl.frequency === 'SHIFT' ? tplShifts_(tpl, shiftsAll) : [''];
    if (tpl.frequency === 'SHIFT') md.runs.forEach(function (r) { if (r.template_id === tpl.template_id && r.shift && shifts.indexOf(String(r.shift)) < 0) shifts.push(String(r.shift)); });
    if (tpl.frequency === 'SHIFT' && o.shift && shifts.indexOf(String(o.shift)) >= 0) shifts = [String(o.shift)];
    return shifts;
  };
  var nGrids = tpls.reduce(function (n, tpl) { return n + shiftsOf(tpl).length; }, 0);
  var grids = [], stats = [];
  // Việc bảo dưỡng M&E (d1.41) vào phần B của biểu chính của máy (o.me = {tid, plans}); biểu chính không theo ngày → bảng riêng cuối phiếu
  var meTid = o.me && o.me.plans && o.me.plans.length ? o.me.tid : '';
  var meLeft = meTid && tpls.some(function (t) { return t.template_id === meTid; }) ? o.me.plans : null;
  tpls.forEach(function (tpl) {
    // Ca có lượt kiểm trong tháng mà mẫu/giờ ca đã bỏ: vẫn in (như Bảng tháng trên app)
    shiftsOf(tpl).forEach(function (sh) {
      var mine = meLeft && tpl.template_id === meTid && (tpl.frequency === 'DAY' || tpl.frequency === 'SHIFT') ? meLeft : null;
      if (mine) meLeft = null;
      var g = monthGrid_(md, tpl, sh, people, mine);
      grids.push(g);
      var shTxt = '';
      if (sh) {
        var sc = shiftsAll.filter(function (x) { return String(x.no) === sh; })[0];
        shTxt = ' · ' + lab_('rpt.shift', { N: sh }) + (sc ? ' (' + sc.start + ' – ' + sc.end + ')' : '');
      }
      if (nGrids > 1) pdfHeading_(pd, (tpl.name_vi || tpl.name_zh) + shTxt, 6, 9);
      var rate = g.counts.due ? Math.round(g.counts.done / g.counts.due * 1000) / 10 : 0;
      // Tóm tắt một dòng (trước đây 4 ô to chiếm nhiều chỗ)
      pdfSumLine_(pd, [
        { label: lab_('rpt.tile_runs'), value: g.counts.done + '/' + g.counts.due },
        { label: lab_('rpt.tile_rate'), value: String(rate).replace('.', ',') + ' %' },
        { label: lab_('rpt.tile_fail'), value: String(g.counts.fail), color: g.counts.fail ? PDF_C_.bad : null },
        { label: lab_('rpt.tile_warn'), value: String(g.counts.warn), color: g.counts.warn ? '#7A4D00' : null }
      ]);
      // Một bảng: phần dành cho các hàng hạng mục = trang (595 − lề 2 × 28) − phần còn lại của phiếu (~268 pt, đo bằng mô phỏng) − dự phòng 24
      pdfGrid_(pd, g, nGrids > 1 ? 0 : 595 - 56 - 268 - 24 - (o.budgetAdj || 0));
      stats.push({ template_id: tpl.template_id, template_code: tpl.template_code || '', form_code: trimStr_(tpl.form_code), name_vi: tpl.name_vi || '', name_zh: tpl.name_zh || '',
        frequency: tpl.frequency, shift: sh, counts: g.counts, missed: g.missed, excused: g.excused, pm: g.pm, me: g.me,
        open_fail: md.abnormals.filter(function (a) { return a.template_id === tpl.template_id && a.status === 'OPEN' && (!sh || String(a.shift) === sh); }).length });
    });
  });
  pdfText_(pdfNote_(pd, sheetLegend_(grids, people, shortNm, nm)), 7);
  if (o.meNote) pdfText_(pdfNote_(pd, o.meNote), 7);
  if (meLeft) meTable_(pd, meLeft, md.ym);
  // In một ca: bất thường và lý do bỏ sót cũng chỉ của ca đó (mẫu không theo ca thì giữ, d1.50)
  var inSheet = function (a) { return tpls.some(function (t) { return t.template_id === a.template_id && (!o.shift || t.frequency !== 'SHIFT' || shiftsOf(t).indexOf(String(a.shift)) >= 0); }); };
  var byDate = function (a, b) { return String(a.work_date + a.shift).localeCompare(String(b.work_date + b.shift)); };
  var abn = md.abnormals.filter(inSheet)
    .sort(byDate);
  pdfHeading_(pd, lab_('rpt.abnormals'), 6, 9);
  if (!abn.length) pdfNote_(pd, lab_('rpt.no_abnormals'));
  else pdfTable_(pd, [lab_('rpt.col_date'), lab_('rpt.col_item'), lab_('rpt.col_value'), lab_('rpt.col_std'), lab_('rpt.col_note'), lab_('rpt.col_resolution'), lab_('rpt.col_status')],
    abn.map(function (a) {
      return [fmtDateVN_(a.work_date) + (a.shift ? ' · ' + lab_('rpt.shift', { N: a.shift }).split(' · ')[0] : ''), a.item_name_vi || a.item_name_zh, a.value_text, a.std_text,
        a.note || '', (a.resolution_vi || a.resolution_zh || '') + (a.resolved_by ? ' (' + nm(a.resolved_by) + ')' : ''), lab_('abn_status.' + a.status)];
    }), ['date', 'text', 'text', 'text', 'text', 'text', 'text'],
    { numbered: true, empty: lab_('rpt.no_abnormals'), cellColor: function (r, c) { return c === 6 ? (abn[r].status === 'OPEN' ? PDF_C_.bad : PDF_C_.good) : null; } });
  var miss = md.missed.filter(inSheet).sort(byDate);
  if (miss.length) {
    pdfHeading_(pd, lab_('rpt.missed_reasons'), 6, 9);
    pdfTable_(pd, [lab_('rpt.col_date'), lab_('rpt.col_reason'), lab_('rpt.col_by')],
      miss.map(function (m) { return [fmtDateVN_(m.work_date) + (m.shift ? ' · ' + m.shift : ''), m.reason_vi || m.reason_zh, nm(m.recorded_by)]; }), ['date', 'text', 'text'], { numbered: true });
  }
  pdfSign_(pd, o.prepared, true);
  return stats;
}

/** Chú giải dưới bảng: ký hiệu, việc M&E, người kiểm / người bảo dưỡng (tên ngắn = mã + tên; người làm bên M&E ghi "(M&E)") */
function sheetLegend_(grids, people, shortNm, nm) {
  var sym = symLegend_(grids);
  var me = grids.some(function (g) { return g.me; });
  var who = people.list.map(function (id, i) { return (shortNm(id) || String(i + 1)) + ' = ' + nm(id); });
  Object.keys(people.ext || {}).forEach(function (k) { if (!who.some(function (w) { return w.indexOf(k + ' = ') === 0; })) who.push(k + ' = ' + people.ext[k] + ' (M&E)'); });
  return lab_('rpt.legend') + (sym ? ' · ' + sym : '') + (me ? ' · ' + lab_('rpt.legend_me') : '') + (who.length ? ' · ' + lab_('rpt.checkers') + ': ' + who.join(', ') : '');
}

/** Việc M&E của biểu không theo ngày (tuần/tháng): bảng danh sách đợt trong tháng. plans = kế hoạch M&E của máy */
function meTable_(pd, plans, ym) {
  var out = [];
  plans.forEach(function (pl) {
    (pl.occ || []).forEach(function (o) {
      var inM = String(o.date || '').slice(0, 7) === ym || String(o.done || '').slice(0, 7) === ym;
      if (!inM) return;
      out.push([pl.title_vi || pl.title_zh || '', pl.cycle ? lab_('cycle.' + pl.cycle).split(' · ')[0] : '', fmtDateVN_(o.date) + (o.extra ? ' (+)' : ''),
        lab_('pm_st.' + o.status), o.done ? fmtDateVN_(o.done) : '', o.by || '', o.wo || '']);
    });
  });
  if (!out.length) return;
  pdfHeading_(pd, lab_('rpt.me_title'), 6, 9);
  var head = [lab_('rpt.col_item'), lab_('rpt.me_cycle'), lab_('rpt.me_plan_date'), lab_('rpt.col_status'), lab_('rpt.me_done_date'), lab_('rpt.me_by'), lab_('rpt.me_wo')];
  var types = ['text', 'text', 'date', 'text', 'date', 'text', 'text'];
  pdfTable_(pd, head, out, types, { numbered: true });
}

/**
 * report.pdf {machine_id, ym, template_id?, shift?} — PDF bảng tháng của một máy. Mẫu kiểm theo ca: mỗi ca một bảng
 * (hoặc đúng ca chọn). Trả {file_name, report_code, content_b64}.
 */
function reportPdfAction_(ctx) {
  var p = ctx.req.payload || {};
  var md = monthData_(p.machine_id, trimStr_(p.ym));
  assertMonthRead_(ctx, md);
  // Mẫu vào phiếu như Hồ sơ tháng: có lượt kiểm trong tháng, hoặc gán còn dùng — mẫu đã ngừng gán mà không có lượt kiểm
  // trong tháng thì không in (người dùng báo 19/12/2026: TB-0014 Bình tích khí ra cả bảng Máy phát dự phòng đã ngừng gán)
  var tplById = {}, runsTpl = {};
  md.templates.forEach(function (t) { tplById[t.template_id] = t; });
  md.runs.forEach(function (r) { runsTpl[r.template_id] = true; });
  var tpls = dossierTplsOf_(md.machine, md.assignments, tplById, runsTpl, md.ym, p.template_id || '');
  if (!tpls.length) throw validationError_([fieldError_('template_id', 'NOT_ASSIGNED')]);
  var code = withWriteLock_(function () {
    var st = readState_(), su = {};
    var c = allocCode_(st, su, 'REPORT');
    stateWrite_(st, su, ctx.user.user_id);
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'report.pdf', entity_type: 'MACHINE', entity_id: md.machine.machine_id,
      before_json: null, after_json: { report_code: c, ym: md.ym, template_id: p.template_id || '' }, operation_id: '', auth_basis: authBasis_(ctx) });
    return c;
  });
  // Gọn một trang (d1.16): bỏ chân trang (thông tin đã có ở đầu phiếu), lề trên/dưới 28 pt; số biểu, số phiếu, lập lúc ở ô phải hàng tiêu đề;
  // thiết bị, khu vực, tháng một dòng. Người lập đã có ở khối ký cuối phiếu.
  var pd = pdfStart_({ wide: true, logo: null });
  pd.budgetMs = 30000; // phiếu một máy: đủ giờ định dạng hết bảng (app chờ tối đa 55 giây)
  pdfTry_('margins', function () { pd.body.setMarginTop(28).setMarginBottom(28); });
  // Tháng đã chốt (d1.22): ô phải ghi "Bản chốt dd/mm/yyyy" (đã mở khóa: "Đã mở khóa …")
  var ll = lockLine_(lockHistory_(md.ym, md.machine.area_id), userDirectory_());
  // Việc bảo dưỡng làm ở M&E (d1.41) in vào phần B của biểu chính của máy
  var meM = mePmMonth_(md.ym);
  machineSheet_(pd, md, tpls, { code: code, shift: p.shift, logo: reportLogoBlob_(), prepared: ctx.user.display_name, right: ll ? [ll.short] : [],
    me: meFor_(meM, md), meNote: mePmNoteLine_(meM) });
  var bytes = pdfFinish_(pd);
  return { file_name: code + '_' + md.machine.machine_code + '_' + md.ym + '.pdf', report_code: code, mime_type: 'application/pdf', content_b64: b64_(bytes) };
}

// ===== 26_sample.js =====
/* 26_sample: dữ liệu mẫu cho máy chủ THỬ (khu vực, thiết bị, 3 mẫu checksheet, gán máy, tài khoản MAU-*) để thử app
 * khi chưa nối M&E. Nối M&E rồi thì thiết bị mẫu tự ngừng ở lần lấy danh sách tiếp theo (không có trong M&E). */

var SAMPLE_AREAS_ = [['KV-A', 'Xưởng A', 'A车间'], ['KV-B', 'Xưởng B', 'B车间'], ['KV-D', 'Phòng điện', '配电室']];
var SAMPLE_MACHINES_ = [
  ['TB-0007', 'Máy nén khí 01', '空压机01', 0, 'Máy nén khí', '空压机'],
  ['TB-0008', 'Máy nén khí 02', '空压机02', 0, 'Máy nén khí', '空压机'],
  ['TB-0012', 'Máy sấy khí', '冷干机', 0, 'Máy sấy khí', '冷干机'],
  ['TB-0031', 'Chiller 01', '冷水机01', 1, 'Chiller', '冷水机'],
  ['TB-0102', 'Tủ điện tổng MSB', '总配电柜', 2, 'Tủ điện', '配电柜']
];
/** [tên Việt, tên Trung, tần suất, ca, số thứ tự hạng mục trong thư viện, máy (chỉ số trong SAMPLE_MACHINES_)] */
var SAMPLE_TEMPLATES_ = [
  ['Máy nén khí – hằng ca', '空压机 – 每班点检', 'SHIFT', '1,2,3', [1, 2, 9, 12, 16, 15, 20, 24, 30, 31], [0, 1]],
  ['Chiller – hằng ngày', '冷水机 – 每日点检', 'DAY', '', [5, 6, 13, 14, 16, 30], [2, 3]],
  ['Tủ điện – hằng tuần', '配电柜 – 每周点检', 'WEEK', '', [7, 15, 18, 33, 31], [4]]
];

function seedSample_(byUserId) {
  if (!isTestEnv_()) throw new Error('Chỉ chạy ở máy chủ THỬ (ENV=THU).');
  var nowIso = isoVN_(now_());
  var areas = readRows_('Areas');
  if (areas.some(function (a) { return a.source === 'SAMPLE'; })) return { already: true };
  var lib = {};
  readRows_('LibraryItems').forEach(function (r) { lib[r.item_id] = r; });
  var writes = [];
  var areaIds = SAMPLE_AREAS_.map(function (a) {
    var id = uuid_();
    writes.push({ sheet: 'Areas', mode: 'insert', row: cNewSystem_({ area_id: id, area_code: a[0], name_vi: a[1], name_zh: a[2], parent_area_id: '', active: true, source: 'SAMPLE', synced_at: nowIso }) });
    return id;
  });
  var macIds = SAMPLE_MACHINES_.map(function (m) {
    var id = uuid_();
    writes.push({ sheet: 'Machines', mode: 'insert', row: cNewSystem_({ machine_id: id, machine_code: m[0], name_vi: m[1], name_zh: m[2], area_id: areaIds[m[3]], me_status: 'RUNNING', category_vi: m[4], category_zh: m[5], model: '', qr_key: newQrKey_(), active: true, source: 'SAMPLE', synced_at: nowIso }) });
    return id;
  });
  var tplCodes = [];
  withWriteLock_(function () {
    var st = readState_(), su = {};
    SAMPLE_TEMPLATES_.forEach(function () { tplCodes.push(allocCode_(st, su, 'TEMPLATE')); });
    stateWrite_(st, su, SYSTEM_USER);
  });
  SAMPLE_TEMPLATES_.forEach(function (t, ti) {
    var tid = uuid_();
    writes.push({ sheet: 'Templates', mode: 'insert', row: cNewSystem_({ template_id: tid, template_code: tplCodes[ti], name_vi: t[0], name_zh: t[1], frequency: t[2], shifts: t[3], revision: 1, active: true, note_vi: '', note_zh: '', i18n_meta: { name: { src: 'vi', state: 'HUMAN', at: nowIso } } }) });
    t[4].forEach(function (n, i) {
      var li = lib['LIB-' + ('00' + n).slice(-3)];
      if (!li) return;
      var row = { template_item_id: uuid_(), template_id: tid, revision: 1, item_key: uuid_(), step_no: i + 1, required: true, photo_on_fail: false, library_item_id: li.item_id, i18n_meta: li.i18n_meta };
      STD_COLS_.split(' ').forEach(function (f) { row[f] = li[f]; });
      writes.push({ sheet: 'TemplateItems', mode: 'insert', row: cNewSystem_(row) });
    });
    t[5].forEach(function (mi) {
      writes.push({ sheet: 'Assignments', mode: 'insert', row: cNewSystem_({ assignment_id: uuid_(), machine_id: macIds[mi], template_id: tid, active: true, overrides_json: null, start_date: todayVN_(), note: '' }) });
    });
  });
  systemWrite_(writes, { action: 'sample.seed', entity_type: 'SYSTEM', after_json: { machines: macIds.length, templates: SAMPLE_TEMPLATES_.length, by: byUserId || SYSTEM_USER } });
  // Tài khoản mẫu: PIN tạm 72 giờ, đăng nhập lần đầu phải đổi PIN
  var users = [['MAU-KT', 'Người kiểm MẪU', 2], ['MAU-C3', 'Trưởng bộ phận MẪU', 3], ['MAU-C1', 'Tra cứu MẪU', 1]];
  var pins = {};
  withWriteLock_(function () {
    var have = {};
    readRows_('Users').forEach(function (u) { have[u.employee_code] = true; });
    var add = [];
    users.forEach(function (u) {
      if (have[u[0]]) return;
      var pin = randomPin_(u[0]);
      var rec = newPinRecord_(pin);
      pins[u[0]] = pin;
      add.push({
        user_id: uuid_(), employee_code: u[0], display_name: u[1], email: '', role_level: u[2], active: true, pin_hash: rec.pin_hash, salt: rec.salt,
        pin_hash_version: rec.pin_hash_version, failed_attempts: 0, locked_until: '', created_at: nowIso, updated_at: nowIso, auth_version: 1,
        is_system_owner: false, must_change_pin: true, temp_pin_expires_at: isoVN_(new Date(now_().getTime() + setting_('temp_pin_hours') * 3600000)),
        pin_changed_at: '', failed_window_started_at: '', last_login_at: '', record_version: 1, created_by: SYSTEM_USER, updated_by: SYSTEM_USER, area_ids: ''
      });
    });
    if (add.length) {
      insertRows_('Users', add);
      var st = readState_();
      var rev = Number(stateGet_(st, 'sync_revision', 0)) + 1;
      stateWrite_(st, { sync_revision: ['INT', rev], 'table_rev.Users': ['INT', rev] }, SYSTEM_USER);
    }
  });
  cache_().remove('users:dir');
  DB_.userDir = null;
  return { machines: macIds.length, templates: SAMPLE_TEMPLATES_.length, temp_pins: pins };
}

/** Chạy từ trình soạn ở máy chủ THỬ: in PIN tạm của tài khoản mẫu vào nhật ký thực thi */
function adminSeedSample() {
  dbReset_();
  var out = seedSample_(SYSTEM_USER);
  if (out.already) { log_('Đã có dữ liệu mẫu — không tạo thêm.'); return; }
  log_('Đã tạo dữ liệu mẫu: ' + out.machines + ' thiết bị, ' + out.templates + ' mẫu checksheet. PIN tạm (đổi khi đăng nhập lần đầu): ' +
    Object.keys(out.temp_pins).map(function (k) { return k + ' = ' + out.temp_pins[k]; }).join(', '));
}

/** sample.seed (owner, PIN, chỉ THỬ): như adminSeedSample, PIN tạm trả một lần trong phản hồi */
function sampleSeedAction_(ctx) {
  if (!isTestEnv_()) throw apiError_('FEATURE_NOT_ENABLED');
  return seedSample_(ctx.user.user_id);
}

// ===== 27_iso.js =====
/* 27_iso: bộ mẫu checksheet soạn từ bộ biểu mẫu ISO cơ điện của công ty (BM-CĐ-xx, người dùng yêu cầu 30/10/2026).
 * Mỗi mẫu mang mã biểu mẫu (Templates.form_code) in trên PDF Bảng tháng. Hạng mục, tiêu chuẩn lấy đúng chữ trên biểu;
 * ô "……" của biểu (điền theo nhà sản xuất / tiêu chuẩn công ty) để tiêu chuẩn "Không đặt" — Trưởng bộ phận đặt ở mẫu
 * hoặc tiêu chuẩn riêng theo máy. Hạng mục chỉ có ở một số máy/khu (diesel, xe điện, lò hơi…) không bắt buộc.
 * template.isoSeed tạo các mẫu được chọn (chưa gán máy); mẫu đã tạo (kể cả đã ngừng) không tạo lại.
 * Bộ mẫu hằng ngày (28_daily, d1.3) dùng chung cơ chế: template.isoList {set:'DAILY'}, template.isoSeed nhận khóa HN-xx. */

var ISO_PF_ = 'PASS_FAIL';

/** Hạng mục Đạt/Không đạt: tên, tiêu chuẩn chấp nhận (chữ), bắt buộc */
function isoPf_(vi, zh, stdVi, stdZh, req) {
  return { group_key: 'VISUAL', name_vi: vi, name_zh: zh, input_type: ISO_PF_, std_type: 'NONE', std_text_vi: stdVi || '', std_text_zh: stdZh || '', required: req !== false };
}

/**
 * Hạng mục số: nhóm, tên, đơn vị, kiểu tiêu chuẩn (RANGE/MAX/MIN/NONE), giới hạn;
 * o: {req, stdVi, stdZh, type: THREE_PHASE, imb, wlo, whi (ngưỡng Cần chú ý), need (mỗi máy phải đặt số — "Chưa đặt tiêu chuẩn")}
 */
function isoNum_(group, vi, zh, unit, std, min, max, o) {
  o = o || {};
  var it = { group_key: group, name_vi: vi, name_zh: zh, input_type: o.type || 'NUMBER', unit: unit || '', std_type: std || 'NONE',
    std_min: min === undefined ? null : min, std_max: max === undefined ? null : max, required: o.req !== false,
    warn_lo: o.wlo === undefined ? null : o.wlo, warn_hi: o.whi === undefined ? null : o.whi,
    std_text_vi: o.stdVi || (std === 'NONE' || !std ? 'Theo nhà sản xuất / tiêu chuẩn công ty' : ''),
    std_text_zh: o.stdZh || (std === 'NONE' || !std ? '按厂家/公司标准' : '') };
  if (o.type === 'THREE_PHASE') it.extra_json = { imb_max: o.imb || 10 };
  if (o.need) it.extra_json = Object.assign(it.extra_json || {}, { need_std: true });
  return it;
}

function isoText_(vi, zh, req) {
  return { group_key: 'OTHER', name_vi: vi, name_zh: zh, input_type: 'TEXT', std_type: 'NONE', required: req === true };
}

var ISO_OPT_ = { req: false };
var ISO_STD_MFR_ = ['Theo nhà sản xuất / tiêu chuẩn công ty', '按厂家/公司标准'];

/**
 * Bộ mẫu. key = mã sheet trên biểu (duy nhất), form_code = mã biểu mẫu in trên PDF, frequency SHIFT|DAY|WEEK|MONTH.
 */
var ISO_TEMPLATES_ = [
  { key: 'BM-CĐ-03-04', form_code: 'BM-CĐ-03-04', frequency: 'SHIFT',
    name_vi: 'Kiểm tra máy đầu ca của người vận hành', name_zh: '操作员班前设备点检',
    note_vi: 'Sản xuất thực hiện; mục 1–4 (an toàn) không đạt thì không chạy máy. Thêm hạng mục riêng của máy nếu cần.',
    note_zh: '由生产执行；第1–4项（安全）不合格不得开机。可按设备增加专用项目。',
    items: [
      isoPf_('Dừng khẩn', '急停', 'Nhấn thử – máy dừng ngay', '试按—设备立即停止'),
      isoPf_('Cửa che', '防护门', 'Mở cửa – máy không chạy', '开门—设备不能运行'),
      isoPf_('Rèm quang, cảm biến an toàn', '光幕、安全传感器', 'Che – máy dừng', '遮挡—停机'),
      isoPf_('Che chắn truyền động', '传动防护罩', 'Đủ, chắc', '齐全、牢固'),
      isoPf_('Khí nén', '气压', 'Kim đồng hồ ở vùng xanh', '压力表指针在绿区'),
      isoPf_('Dầu bôi trơn / thủy lực', '润滑油/液压油', 'Đủ mức', '油位正常'),
      isoPf_('Rò rỉ dầu, khí, nước', '漏油、漏气、漏水', 'Không có', '无'),
      isoPf_('Tiếng ồn, rung, mùi lạ', '噪音、振动、异味', 'Bình thường', '正常'),
      isoPf_('Đèn báo, màn hình', '指示灯、触摸屏', 'Không báo lỗi', '无报警'),
      isoPf_('Dây điện, ổ cắm', '电线、插座', 'Không dập, không hở', '无破损、无裸露'),
      isoPf_('Tủ điện', '电柜', 'Đóng cửa, không nóng', '门已关、无过热'),
      isoPf_('Vệ sinh', '清洁', 'Không bụi giấy, dầu đọng', '无纸尘、无积油'),
      isoPf_('Vật lạ trên máy, đường giấy', '设备及纸路异物', 'Không có', '无'),
      isoPf_('Dao (nếu có)', '刀片（如有）', 'Đủ, không mẻ', '齐全、无崩口', false),
      isoPf_('Băng tải, dây đai', '输送带、皮带', 'Không rách, lệch', '无撕裂、跑偏', false),
      isoPf_('Hút bụi, hút giấy vụn', '吸尘、废纸抽吸', 'Hoạt động', '运行正常', false)
    ] },
  { key: 'BM-CĐ-07-01', form_code: 'BM-CĐ-07-01', frequency: 'SHIFT',
    name_vi: 'Nhật ký vận hành trạm biến áp & tủ điện tổng (MSB)', name_zh: '变电站及总配电柜运行记录',
    note_vi: 'Không mở cửa tủ trung thế đang mang điện để ghi số liệu. Chỉ số công tơ cuối ngày chuyển vào sổ công tơ; sự cố điện lập báo cáo sự cố.',
    note_zh: '禁止为抄表打开带电的中压柜门。日末电表读数转入电表记录；电气故障填写故障报告。',
    items: [
      isoNum_('ELEC', 'Điện áp dây U12 / U23 / U31', '线电压U12/U23/U31', 'V', 'RANGE', 380, 420, { type: 'THREE_PHASE', imb: 3 }),
      isoNum_('ELEC', 'Dòng điện I1 / I2 / I3', '电流I1/I2/I3', 'A', 'NONE', null, null, { type: 'THREE_PHASE', imb: 10 }),
      isoNum_('ELEC', 'Công suất P', '有功功率P', 'kW', 'NONE', null, null, { stdVi: '—', stdZh: '—' }),
      isoNum_('ELEC', 'Hệ số công suất cos φ', '功率因数cos φ', '', 'MIN', 0.9),
      isoNum_('ELEC', 'Tụ bù: số cấp đang đóng', '电容投入级数', 'cấp', 'NONE', null, null, { stdVi: 'n / N cấp', stdZh: 'n/N级' }),
      isoNum_('TEMP', 'Nhiệt độ MBA', '变压器温度', '°C', 'NONE'),
      isoNum_('TEMP', 'Nhiệt độ phòng trạm', '配电房温度', '°C', 'MAX', null, 40),
      isoNum_('OTHER', 'Công tơ cuối ca – bình thường', '班末电表–平段', 'kWh', 'NONE', null, null, { stdVi: '—', stdZh: '—' }),
      isoNum_('OTHER', 'Công tơ cuối ca – cao điểm', '班末电表–峰段', 'kWh', 'NONE', null, null, { stdVi: '—', stdZh: '—' }),
      isoNum_('OTHER', 'Công tơ cuối ca – thấp điểm', '班末电表–谷段', 'kWh', 'NONE', null, null, { stdVi: '—', stdZh: '—' }),
      isoNum_('OTHER', 'Công tơ cuối ca – vô công', '班末电表–无功', 'kVArh', 'NONE', null, null, { stdVi: '—', stdZh: '—', req: false }),
      isoPf_('MBA', '变压器', 'Mức dầu trong vạch, hạt hút ẩm chưa đổi màu quá 2/3, không rò dầu, không tiếng kêu – mùi lạ (MBA khô: quạt, bộ điều khiển nhiệt hoạt động)',
        '油位在刻度内，吸湿剂变色未超过2/3，无渗油、无异响异味（干式变：风机、温控器正常）'),
      isoPf_('Tủ MSB', '总配电柜', 'ACB / MCCB tổng đúng trạng thái, đèn báo – đồng hồ bình thường, không mùi khét, không tiếng phóng điện', '总断路器状态正确，指示灯及仪表正常，无焦味、无放电声'),
      isoPf_('Tụ bù', '电容补偿柜', 'Bộ điều khiển hoạt động, tụ không phồng – nóng bất thường, quạt tủ chạy', '控制器正常，电容无鼓胀、无异常发热，柜内风扇运转'),
      isoPf_('Thanh cái, đầu cốt', '母排、端子', 'Không đổi màu, không nóng bất thường (quan sát qua kính / súng đo nhiệt)', '无变色、无异常发热（观察窗/测温枪）'),
      isoPf_('Phòng trạm', '配电房', 'Thông gió – điều hòa hoạt động, không dột – đọng nước, không côn trùng – chuột, cửa khóa', '通风/空调正常，无漏水积水，无虫鼠，门已上锁'),
      isoPf_('Dụng cụ an toàn điện & PCCC', '电气安全工器具及消防', 'Thảm, găng, ủng cách điện, sào thao tác, biển báo, bình CO₂ sẵn sàng', '绝缘垫、手套、绝缘靴、操作杆、警示牌、CO₂灭火器齐备')
    ] },
  { key: 'BM-CĐ-07-02', form_code: 'BM-CĐ-07-02', frequency: 'SHIFT',
    name_vi: 'Nhật ký vận hành máy nén khí & máy sấy khí', name_zh: '空压机及干燥机运行记录',
    note_vi: 'Gán cho từng máy nén. Hạng mục máy sấy không bắt buộc (máy nén không kèm máy sấy bỏ trống). Giờ chạy tích lũy dùng lên lịch bảo dưỡng ở M&E.',
    note_zh: '分配给每台空压机。干燥机项目非必填（无干燥机时留空）。累计运行小时用于在M&E安排保养。',
    items: [
      { group_key: 'OTHER', name_vi: 'Trạng thái máy', name_zh: '运行状态', input_type: 'CHOICE', std_type: 'NONE', required: true,
        choices_json: [{ code: 'LOAD', vi: '● Chạy có tải', zh: '● 加载运行', result: 'OK' }, { code: 'UNLOAD', vi: '○ Chạy không tải', zh: '○ 卸载运行', result: 'OK' },
          { code: 'STOP', vi: '✕ Dừng / dự phòng', zh: '✕ 停机/备用', result: 'OK' }] },
      isoNum_('PRESS', 'Áp suất xả', '排气压力', 'bar', 'NONE'),
      isoNum_('TEMP', 'Nhiệt độ xả / nhiệt độ dầu', '排气/油温度', '°C', 'RANGE', 70, 100),
      isoNum_('TEMP', 'Máy sấy: điểm sương áp suất (PDP)', '干燥机：压力露点（PDP）', '°C', 'MAX', null, 10, ISO_OPT_),
      isoNum_('PRESS', 'Máy sấy: chênh áp lọc ΔP', '干燥机：过滤器压差ΔP', 'bar', 'MAX', null, 0.35, ISO_OPT_),
      isoNum_('PRESS', 'Áp suất ống chính', '主管压力', 'bar', 'NONE'),
      isoNum_('TEMP', 'Nhiệt độ phòng máy', '机房温度', '°C', 'MAX', null, 40),
      isoNum_('OTHER', 'Giờ chạy tổng', '累计运行小时', 'h', 'NONE', null, null, { stdVi: '—', stdZh: '—', req: false }),
      isoNum_('OTHER', 'Giờ có tải', '累计加载小时', 'h', 'NONE', null, null, { stdVi: '—', stdZh: '—', req: false }),
      isoPf_('Xả nước ngưng', '排冷凝水', 'Đã xả bình chứa, lọc, máy sấy; van xả tự động hoạt động', '已排储气罐、过滤器、干燥机冷凝水；自动排水阀正常'),
      isoPf_('Mức dầu, rò rỉ', '油位、泄漏', 'Mức dầu trong vạch; không rò rỉ dầu – khí', '油位在刻度内；无漏油、漏气'),
      isoPf_('Tiếng ồn, rung, bộ điều khiển', '噪声、振动、控制器', 'Không ồn – rung bất thường; không báo lỗi', '无异常噪声、振动；控制器无报警'),
      isoPf_('Phòng máy', '机房', 'Thông gió – hút nhiệt hoạt động, lưới lọc cửa gió sạch', '通风排热正常，进风口滤网清洁'),
      isoPf_('Bình chứa khí', '储气罐', 'Van an toàn, áp kế bình thường, còn hạn kiểm định', '安全阀、压力表正常，在检验有效期内')
    ] },
  { key: 'BM-CĐ-07-03', form_code: 'BM-CĐ-07-03', frequency: 'MONTH',
    name_vi: 'Kiểm tra chất lượng khí nén tại điểm sử dụng', name_zh: '用气点压缩空气质量检查',
    note_vi: 'TT = thổi trực tiếp lên sản phẩm (cấp 2:2:1); GT = gián tiếp (cấp 2:4:2) theo ISO 8573-1. Không đạt: thay lõi lọc, kiểm tra máy sấy, báo QA. Sửa danh sách điểm cho đúng nhà máy.',
    note_zh: 'TT=直接吹向产品（2:2:1级）；GT=间接（2:4:2级），依据ISO 8573-1。不合格：更换滤芯、检查干燥机、通知品保。请按工厂实际修改用气点。',
    items: [
      ['Máy in offset – bộ cấp giấy (thổi tách tờ)', '胶印机–飞达（分纸吹气）', 1], ['Máy in offset – bộ ra giấy (thổi đỡ tờ)', '胶印机–收纸（吹气托纸）', 1],
      ['Máy phủ UV – thổi bụi bề mặt tờ in', 'UV上光机–印张表面吹尘', 1], ['Máy cán màng – thổi tách, làm sạch', '覆膜机–分纸、清洁吹气', 1],
      ['Máy bế – thổi phế liệu, tách sản phẩm', '模切机–吹废料、分离成品', 1], ['Máy dán hộp – thổi định vị hộp', '糊盒机–定位吹气', 1],
      ['Máy ép nhũ – thổi tách giấy', '烫金机–分纸吹气', 1], ['Súng thổi vệ sinh dùng chung', '公用清洁吹枪', 0],
      ['Xi lanh, van khí nén (không tiếp xúc sản phẩm)', '气缸、气阀（不接触产品）', 0], ['Sau máy sấy trung tâm (điểm đối chứng)', '中央干燥机出口（对照点）', 0]
    ].map(function (p) {
      return isoPf_(p[0], p[1], p[2] ? 'TT: điểm sương ≤ −40 °C, dầu ≤ 0,01 mg/m³; giấy trắng thổi 30 giây không vết nước, dầu; lọc tại điểm tốt'
        : 'GT: điểm sương ≤ +3 °C, dầu ≤ 0,1 mg/m³; giấy trắng không vết nước, dầu; lọc tại điểm tốt',
        p[2] ? 'TT：露点≤−40℃，含油≤0.01mg/m³；白纸吹30秒无水油痕；终端过滤器正常' : 'GT：露点≤+3℃，含油≤0.1mg/m³；白纸无水油痕；终端过滤器正常', false);
    }).concat([isoNum_('TEMP', 'Điểm sương sau máy sấy trung tâm', '中央干燥机出口露点', '°C', 'MAX', null, 3, ISO_OPT_)]) },
  { key: 'BM-CĐ-07-04', form_code: 'BM-CĐ-07-04', frequency: 'SHIFT',
    name_vi: 'Nhật ký vận hành chiller, tháp giải nhiệt & AHU', name_zh: '冷水机组、冷却塔及空调箱运行记录',
    note_vi: 'Gán cho từng chiller (phần tháp và AHU không bắt buộc nếu theo dõi riêng). Nhiệt độ – độ ẩm phòng so với giới hạn QA.',
    note_zh: '分配给每台冷水机组（冷却塔、空调箱部分单独记录时非必填）。室内温湿度对照品保限值。',
    items: [
      isoNum_('TEMP', 'Nước lạnh cấp', '冷冻水供水', '°C', 'RANGE', 6, 8),
      isoNum_('TEMP', 'Nước lạnh hồi', '冷冻水回水', '°C', 'RANGE', 10, 13),
      isoNum_('TEMP', 'Nước giải nhiệt vào', '冷却水进水', '°C', 'MAX', null, 32),
      isoNum_('TEMP', 'Nước giải nhiệt ra', '冷却水出水', '°C', 'MAX', null, 37),
      isoNum_('PRESS', 'Áp suất môi chất – ngưng tụ', '冷媒压力–冷凝', 'bar', 'NONE'),
      isoNum_('PRESS', 'Áp suất môi chất – bay hơi', '冷媒压力–蒸发', 'bar', 'NONE'),
      isoNum_('ELEC', 'Dòng điện chiller', '冷水机组电流', 'A', 'NONE'),
      isoPf_('Tháp: mực nước – phao', '冷却塔：水位–浮球阀', 'Đúng mức, phao hoạt động', '水位正常、浮球阀正常', false),
      isoNum_('QUALITY', 'Tháp: độ dẫn điện', '冷却塔：电导率', 'µS/cm', 'NONE', null, null, ISO_OPT_),
      isoNum_('QUALITY', 'Tháp: pH', '冷却塔：pH值', '', 'NONE', null, null, ISO_OPT_),
      isoPf_('Tháp: hóa chất', '冷却塔：药剂', 'Mức bồn đủ, bơm định lượng hoạt động', '药箱液位足、计量泵正常', false),
      isoPf_('Tháp: xả đáy', '冷却塔：排污', 'Đã xả', '已排污', false),
      isoPf_('Tháp: lưới lọc, rong rêu, cặn', '冷却塔：滤网、藻类、水垢', 'Sạch', '清洁', false),
      isoNum_('TEMP', 'AHU: nhiệt độ phòng', '空调箱：室内温度', '°C', 'NONE', null, null, ISO_OPT_),
      isoNum_('QUALITY', 'AHU: độ ẩm phòng', '空调箱：室内湿度', '%RH', 'NONE', null, null, ISO_OPT_),
      isoNum_('PRESS', 'AHU: chênh áp lọc', '空调箱：过滤器压差', 'Pa', 'NONE', null, null, ISO_OPT_),
      isoPf_('AHU: quạt – dây đai – xả nước ngưng', '空调箱：风机–皮带–冷凝水排放', 'Hoạt động tốt', '运行正常', false)
    ] },
  { key: 'BM-CĐ-07-06-KT', form_code: 'BM-CĐ-07-06', frequency: 'WEEK',
    name_vi: 'Máy phát dự phòng – chạy thử không tải (hằng tuần)', name_zh: '备用发电机–空载试机（每周）',
    note_vi: 'KT: chạy không tải hằng tuần. Thử có tải và chuyển nguồn ATS dùng mẫu hằng tháng.', note_zh: 'KT：每周空载试机。带载及ATS切换测试使用每月模板。',
    items: isoGenItems_(false) },
  { key: 'BM-CĐ-07-06-CT', form_code: 'BM-CĐ-07-06', frequency: 'MONTH',
    name_vi: 'Máy phát dự phòng – chạy có tải, thử ATS (hằng tháng)', name_zh: '备用发电机–带载试机及ATS测试（每月）',
    note_vi: 'CT: chạy có tải và thử chuyển nguồn ATS hằng tháng.', note_zh: 'CT：每月带载试机及ATS切换测试。',
    items: isoGenItems_(true) },
  { key: 'BM-CĐ-07-07a', form_code: 'BM-CĐ-07-07', frequency: 'SHIFT',
    name_vi: 'Nhật ký vận hành nồi hơi', name_zh: '锅炉运行记录',
    note_vi: 'Lò phải còn hạn kiểm định; người vận hành được huấn luyện. Mực nước, áp suất vượt giới hạn hoặc van an toàn, áp kế hư: dừng lò theo quy trình, báo ngay Tổ trưởng CĐ.',
    note_zh: '锅炉须在检验有效期内；司炉工须经培训。水位、压力超限或安全阀、压力表损坏：按规程停炉并立即报告机电组长。',
    items: [
      isoNum_('PRESS', 'Áp suất hơi', '蒸汽压力', 'bar', 'NONE'),
      isoPf_('Mực nước', '水位', 'Trong vạch Min – Max', '在Min–Max之间'),
      isoNum_('TEMP', 'Nhiệt độ nước cấp', '给水温度', '°C', 'NONE'),
      isoNum_('TEMP', 'Nhiệt độ khói', '排烟温度', '°C', 'NONE'),
      isoPf_('Ngọn lửa, buồng đốt', '火焰、炉膛', 'Ổn định, bình thường', '稳定、正常'),
      isoNum_('OTHER', 'Đồng hồ nước cấp', '给水表读数', 'm³', 'NONE', null, null, { stdVi: '—', stdZh: '—', req: false }),
      isoNum_('OTHER', 'Nhiên liệu tiêu thụ', '燃料消耗', '', 'NONE', null, null, { stdVi: 'L · m³ · kg', stdZh: 'L·m³·kg', req: false }),
      isoPf_('Ống thủy', '水位计', 'Đã thông rửa; 2 ống thủy cùng mức', '已冲洗；两只水位计液位一致'),
      isoPf_('Áp kế', '压力表', 'Kiểm tra bằng van 3 ngả; còn hạn kiểm định', '用三通阀校对；在检定有效期内'),
      isoNum_('OTHER', 'Xả đáy theo quy trình (số lần)', '按规程排污（次数）', 'lần', 'MIN', 1),
      isoPf_('Rơ le mức nước', '水位控制', 'Bơm tự động đóng – ngắt; báo động, ngắt lò khi mức thấp', '给水泵自动启停；低水位报警及联锁停炉'),
      isoPf_('Van an toàn', '安全阀', 'Không rò; thử nâng tay theo quy trình', '无泄漏；按规程手动提升试验'),
      isoPf_('Đường ống hơi – nước – nhiên liệu', '蒸汽、水、燃料管道', 'Không rò rỉ; bảo ôn nguyên vẹn', '无泄漏；保温完好'),
      isoPf_('Hóa chất xử lý nước lò', '锅炉水处理药剂', 'Mức bồn đủ, bơm định lượng hoạt động', '药箱液位足、计量泵正常'),
      isoNum_('QUALITY', 'Độ cứng nước cấp / TDS nước lò', '给水硬度/炉水TDS', 'mg/L', 'NONE')
    ] },
  { key: 'BM-CĐ-07-07b', form_code: 'BM-CĐ-07-07', frequency: 'SHIFT',
    name_vi: 'Nhật ký vận hành lò dầu tải nhiệt', name_zh: '导热油炉运行记录',
    note_vi: 'Nhiệt độ dầu ra không vượt nhiệt độ làm việc tối đa của loại dầu; dừng đầu đốt trước, chạy bơm tuần hoàn đến khi dầu nguội.',
    note_zh: '出油温度不得超过该导热油的最高使用温度；停炉时先停燃烧器，循环泵运行至油温降低。',
    items: [
      isoNum_('TEMP', 'Nhiệt độ dầu ra', '出油温度', '°C', 'NONE'),
      isoNum_('TEMP', 'Nhiệt độ dầu về', '回油温度', '°C', 'NONE'),
      isoNum_('PRESS', 'Áp suất dầu ra', '出油压力', 'bar', 'NONE'),
      isoNum_('PRESS', 'Áp suất dầu về', '回油压力', 'bar', 'NONE'),
      isoNum_('TEMP', 'Nhiệt độ khói', '排烟温度', '°C', 'NONE'),
      isoPf_('Mức dầu bình giãn nở', '膨胀槽油位', 'Trong vạch Min – Max', '在Min–Max之间'),
      isoNum_('TEMP', 'Nhiệt độ bình giãn nở', '膨胀槽温度', '°C', 'NONE'),
      isoNum_('OTHER', 'Nhiên liệu tiêu thụ', '燃料消耗', '', 'NONE', null, null, { stdVi: 'L · m³ · kg', stdZh: 'L·m³·kg', req: false }),
      isoPf_('Bơm dầu tuần hoàn (chính / dự phòng)', '循环油泵（主/备）', 'Không ồn, rung bất thường; không rò phớt', '无异常噪声、振动；机封无泄漏'),
      isoPf_('Đường ống, mặt bích, van dầu', '油管、法兰、阀门', 'Không rò rỉ; bảo ôn nguyên vẹn', '无泄漏；保温完好'),
      isoPf_('Bình giãn nở, bình xả dầu', '膨胀槽、储油槽', 'Mức dầu, van, ống thở bình thường', '油位、阀门、呼吸管正常'),
      isoPf_('Đầu đốt – buồng đốt', '燃烧器–炉膛', 'Ngọn lửa ổn định, khói thải bình thường', '火焰稳定，排烟正常'),
      isoPf_('Bảo vệ', '保护', 'Lưu lượng / chênh áp dầu, quá nhiệt, mức dầu thấp – đèn báo, liên động hoạt động', '油流量/压差、超温、低油位–指示及联锁正常'),
      isoPf_('Áp kế, nhiệt kế, van an toàn', '压力表、温度计、安全阀', 'Hoạt động, còn hạn kiểm định', '正常，在检定有效期内'),
      isoPf_('Khu lò', '炉区', 'Bình chữa cháy, cát đủ; không vật dễ cháy, không dầu rò xuống sàn', '灭火器、沙箱齐备；无易燃物，地面无漏油')
    ] },
  { key: 'BM-CĐ-07-10', form_code: 'BM-CĐ-07-10', frequency: 'DAY',
    name_vi: 'Nhật ký vận hành hệ thống cấp nước & xử lý nước cấp', name_zh: '供水及给水处理系统运行记录',
    note_vi: 'Ghi mỗi ngày vào giờ cố định. Hạng mục của hệ thống không có thì bỏ trống. Vượt giới hạn: hoàn nguyên, xả đáy hoặc chỉnh bơm hóa chất.',
    note_zh: '每日固定时间记录。无该系统的项目留空。超限：再生、排污或调整加药泵。',
    items: [
      isoNum_('OTHER', 'Đồng hồ nước cấp tổng', '总供水表读数', 'm³', 'NONE', null, null, { stdVi: '—', stdZh: '—' }),
      isoNum_('OTHER', 'Lưu lượng tức thời Q', '瞬时流量Q', 'm³/h', 'NONE', null, null, ISO_OPT_),
      isoNum_('PRESS', 'Áp suất cấp P', '供水压力P', 'bar', 'NONE'),
      isoNum_('QUALITY', 'Độ cứng nước mềm cấp lò hơi', '锅炉软化水硬度', 'mg/L', 'NONE', null, null, ISO_OPT_),
      isoNum_('QUALITY', 'TDS nước RO cấp tạo ẩm', '加湿RO水TDS', 'mg/L', 'NONE', null, null, ISO_OPT_),
      isoNum_('QUALITY', 'Độ dẫn điện nước tháp giải nhiệt', '冷却塔水电导率', 'µS/cm', 'NONE', null, null, ISO_OPT_),
      isoNum_('OTHER', 'Hóa chất châm', '加药量', 'L', 'NONE', null, null, { stdVi: '—', stdZh: '—', req: false }),
      isoPf_('Rửa lọc', '反洗', 'Đã rửa theo chu kỳ', '按周期反洗', false),
      isoPf_('Hoàn nguyên bộ làm mềm', '软化器再生', 'Đã hoàn nguyên theo chu kỳ', '按周期再生', false),
      isoNum_('OTHER', 'Muối hoàn nguyên', '再生用盐', 'kg', 'NONE', null, null, { stdVi: '—', stdZh: '—', req: false })
    ] },
  { key: 'BM-CĐ-07-11', form_code: 'BM-CĐ-07-11', frequency: 'MONTH',
    name_vi: 'Kiểm tra hệ thống thông gió & hút bụi giấy', name_zh: '通风及纸尘收集系统检查',
    note_vi: 'Gán cho từng hệ thống / quạt. Lưu lượng, áp suất giảm > 20 % so với thiết kế / lần trước: kiểm tra tắc ống, túi lọc, dây đai. Không đạt: lập phiếu sửa chữa.',
    note_zh: '分配给每个系统/风机。风量、压力较设计/上次下降>20%：检查风管堵塞、滤袋、皮带。不合格：开具维修单。',
    items: [
      isoNum_('OTHER', 'Lưu lượng', '风量', 'm³/h', 'NONE', null, null, ISO_OPT_),
      isoNum_('PRESS', 'Áp suất quạt', '风机压力', 'Pa', 'NONE', null, null, ISO_OPT_),
      isoNum_('ELEC', 'Dòng điện quạt', '风机电流', 'A', 'NONE'),
      isoNum_('PRESS', 'Chênh áp túi lọc ΔP', '滤袋压差ΔP', 'Pa', 'NONE', null, null, ISO_OPT_),
      isoNum_('OTHER', 'Độ ồn', '噪声', 'dB(A)', 'NONE', null, null, ISO_OPT_),
      isoPf_('Đường ống, chụp hút, cửa hút', '风管、吸罩、吸口', 'Không thủng, móp, hở mối nối', '无破损、变形、接口泄漏'),
      isoPf_('Bụi giấy tích tụ trong ống, chụp hút, dầm – máng cáp quanh máy', '风管、吸罩及周边梁、桥架积尘', 'Đã vệ sinh, không còn lớp bụi dày (nguy cơ cháy)', '已清理，无厚积尘（火灾隐患）'),
      isoPf_('Túi lọc / lõi lọc, cơ cấu rũ bụi', '滤袋/滤芯、清灰装置', 'Không rách; rũ bụi hoạt động', '无破损；清灰正常', false),
      isoPf_('Thùng / bao chứa bụi, cyclone', '集尘桶/袋、旋风分离器', 'Không đầy quá mức; đổ đúng nơi quy định', '未过满；按规定处置', false),
      isoPf_('Quạt: dây đai, vòng bi, rung, bu lông chân đế', '风机：皮带、轴承、振动、地脚螺栓', 'Dây đai đủ căng, không mòn; vòng bi không kêu, không nóng', '皮带张紧无磨损；轴承无异响、无过热'),
      isoPf_('Nối đất chống tĩnh điện', '防静电接地', 'Dây nối liên tục, chắc chắn', '跨接线连续、牢固'),
      isoPf_('Van chặn lửa, van một chiều, cửa xả áp nổ', '防火阀、止回阀、泄爆口', 'Hoạt động, không kẹt, không bị che chắn', '动作正常、无卡阻、无遮挡', false),
      isoPf_('Liên động quạt – máy sản xuất; lưới bảo vệ cánh quạt', '风机与生产设备联锁；叶轮防护网', 'Liên động đúng; lưới bảo vệ đủ', '联锁正常；防护网齐全')
    ] },
  { key: 'BM-CĐ-08-12', form_code: 'BM-CĐ-08-12', frequency: 'WEEK',
    name_vi: 'Kiểm soát thông số vận hành SEU', name_zh: 'SEU运行参数控制',
    note_vi: 'Giá trị chuẩn đặt theo tiêu chuẩn công ty / danh mục SEU (BM-CĐ-08-04). Không đạt ảnh hưởng EnPI: lập phiếu điều tra sai lệch; cần sửa: lập phiếu sửa chữa.',
    note_zh: '标准值按公司标准/SEU清单（BM-CĐ-08-04）设定。不合格影响EnPI：填写偏差调查单；需维修：开具维修单。',
    items: [
      isoNum_('PRESS', 'Khí nén: áp suất đặt máy nén (cắt tải)', '空压机设定压力（卸载）', 'bar', 'NONE'),
      isoNum_('PRESS', 'Khí nén: áp suất điểm dùng xa nhất', '最远用气点压力', 'bar', 'NONE'),
      isoNum_('TEMP', 'Khí nén: điểm sương máy sấy', '干燥机压力露点', '°C', 'NONE'),
      isoNum_('OTHER', 'Khí nén: tỷ lệ chạy không tải', '空压机空载率', '%', 'NONE'),
      isoPf_('Khí nén: van xả nước ngưng tự động', '自动排水阀', 'Hoạt động đúng chu kỳ', '按周期动作'),
      isoPf_('Khí nén: khóa van khí khu vực không sản xuất', '非生产区域供气阀', 'Đã khóa', '已关闭'),
      isoNum_('TEMP', 'Chiller: nhiệt độ đặt nước lạnh cấp', '冷冻水供水设定温度', '°C', 'NONE', null, null, ISO_OPT_),
      isoNum_('TEMP', 'Chiller: ΔT nước lạnh cấp – hồi', '冷冻水供回水温差ΔT', '°C', 'NONE', null, null, ISO_OPT_),
      isoPf_('Nhiệt độ – độ ẩm xưởng in, kho giấy', '印刷车间、纸库温湿度', 'Trong giới hạn QA', '在品保限值内', false),
      isoNum_('TEMP', 'Nhiệt độ nước giải nhiệt vào bình ngưng', '冷却水进冷凝器温度', '°C', 'NONE', null, null, ISO_OPT_),
      isoPf_('Lịch bật / tắt AHU, điều hòa văn phòng', '空调箱、办公空调开关时间', 'Đúng lịch', '符合时间表', false),
      isoPf_('Cửa khu điều hòa đóng kín; rèm gió chạy', '空调区门关闭严密；风幕机运行', 'Đóng kín', '关闭严密', false),
      isoPf_('Lịch bật / tắt đèn xưởng, kho, sân', '车间、仓库、室外照明开关时间', 'Đúng lịch / cài đặt', '符合时间表/设定'),
      isoPf_('Tắt đèn khu không người, đủ sáng', '无人区及自然光充足区关灯', 'Không vi phạm', '无违规'),
      isoPf_('Máy in: tắt sấy IR/UV, bơm khi chờ', '印刷机：待机关闭IR/UV干燥及泵', 'Chờ quá thời gian quy định: tắt', '待机超过规定时间：关闭'),
      isoPf_('Bế, dán, cán màng, ép nhũ: tắt khi chờ', '模切、糊盒、覆膜、烫金：待机关闭', 'Theo quy định', '按规定'),
      isoPf_('Hút bụi, quạt hút chạy theo máy chính', '纸尘收集、排风机随主机运行', 'Liên động', '联锁'),
      isoPf_('Lò hơi / lò dầu: áp suất, nhiệt độ đặt', '锅炉/导热油炉设定压力、温度', 'Đúng giá trị chuẩn', '符合标准值', false),
      isoNum_('TEMP', 'Lò hơi / lò dầu: nhiệt độ khói thải', '锅炉/导热油炉排烟温度', '°C', 'NONE', null, null, ISO_OPT_),
      isoPf_('Bảo ôn ống, van; không rò hơi / dầu', '管道阀门保温；无蒸汽/油泄漏', 'Không rò', '无泄漏', false),
      isoNum_('ELEC', 'Hệ số công suất cos φ tại tủ tổng', '总配电柜功率因数cos φ', '', 'MIN', 0.9),
      isoPf_('Tụ bù đóng đủ cấp, không quá nhiệt', '电容补偿投切正常、无过热', 'Đủ cấp, không nóng', '投切正常、无过热')
    ] },
  { key: 'BM-CĐ-09-10', form_code: 'BM-CĐ-09-10', frequency: 'MONTH',
    name_vi: 'Kiểm tra dụng cụ điện cầm tay, dây nối, ổ cắm di động', name_zh: '手持电动工具、延长线、移动插座检查',
    note_vi: 'Gán cho từng dụng cụ hoặc nhóm dụng cụ (khai trong M&E). Không đạt: dán tem đỏ "Không sử dụng", thu hồi sửa hoặc loại bỏ; ghi mã dụng cụ lỗi ở ghi chú.',
    note_zh: '分配给每件工具或工具组（在M&E登记）。不合格：贴红色“禁止使用”标签，收回维修或报废；在备注中记录不合格工具编号。',
    items: [
      isoPf_('A. Vỏ', 'A. 外壳', 'Không nứt vỡ, đủ vít, không biến dạng, cháy xém', '无裂损、螺钉齐全、无变形、无烧焦'),
      isoPf_('B. Dây dẫn', 'B. 导线', 'Không hở lõi, không dập, không nối bằng băng dính; giữ cáp đầu vào chắc', '无露芯、无压伤、无胶布接头；进线电缆固定牢靠'),
      isoPf_('C. Phích cắm, ổ cắm', 'C. 插头、插座', 'Chân cắm không cong, không cháy; đúng loại; ổ cắm không lỏng, không nứt', '插脚无弯曲、无烧痕；规格匹配；插座无松动、无裂纹'),
      isoPf_('D. Tiếp địa / cách điện kép', 'D. 接地/双重绝缘', 'Dây tiếp địa liên tục (cấp I) hoặc có ký hiệu cách điện kép (cấp II)', '接地线连续（I类）或有双重绝缘标志（II类）'),
      isoNum_('ELEC', 'E. Điện trở cách điện (500 V DC)', 'E. 绝缘电阻（500V DC）', 'MΩ', 'NONE'),
      isoPf_('F. RCD (chống dòng rò)', 'F. 漏电保护器', 'Nhấn TEST – RCD cắt; dòng tác động ≤ 30 mA', '按TEST能跳闸；额定动作电流≤30mA', false),
      isoPf_('G. Công tắc, che chắn', 'G. 开关、防护罩', 'Bật – tắt tốt, không kẹt; đủ chắn bảo vệ; chổi than không đánh lửa mạnh', '开关通断正常、无卡滞；防护罩齐全；碳刷无强烈火花'),
      isoText_('Màu tem tháng này', '本月标签颜色')
    ] },
  { key: 'BM-CĐ-09-11', form_code: 'BM-CĐ-09-11', frequency: 'SHIFT',
    name_vi: 'Kiểm tra xe nâng / thiết bị nâng trước khi sử dụng', name_zh: '叉车/起重设备使用前检查',
    note_vi: 'Không đạt: không sử dụng, báo ngay Tổ trưởng CĐ. Mục 7 cho xe dầu / gas, mục 8 cho xe điện.',
    note_zh: '不合格：停止使用，立即报告机电组长。第7项适用于内燃叉车，第8项适用于电动叉车。',
    items: [
      isoPf_('Phanh chân, phanh tay', '脚刹、手刹', 'Ăn tốt, xe không trôi', '制动有效、无溜车'),
      isoPf_('Còi, đèn chiếu sáng, đèn cảnh báo, còi lùi', '喇叭、照明灯、警示灯、倒车蜂鸣器', 'Hoạt động', '正常'),
      isoPf_('Vô lăng, hệ thống lái', '方向盘/转向系统', 'Nhẹ, không rơ', '轻便、无松旷'),
      isoPf_('Xích nâng, puli, khung nâng', '起升链条、链轮、门架', 'Không nứt, không giãn; đủ dầu mỡ', '无裂纹、无拉长；润滑良好'),
      isoPf_('Càng nâng, chốt khóa càng', '货叉及定位销', 'Không nứt, không cong; đủ chốt', '无裂纹、无弯曲；销齐全'),
      isoPf_('Xi lanh, ống dầu, gầm xe', '油缸、油管、车底', 'Không rò rỉ dầu, nhiên liệu', '无漏油、漏燃料'),
      isoPf_('Dầu thủy lực, nhớt, nước làm mát (xe dầu / gas)', '液压油、机油、冷却液（内燃车）', 'Đủ mức', '液位正常', false),
      isoPf_('Ắc quy, bộ sạc, dây sạc (xe điện)', '蓄电池、充电器、充电线（电动车）', 'Đủ điện, không rò axit, không hở', '电量足、无漏酸、无破损', false),
      isoPf_('Lốp, bánh xe', '轮胎、车轮', 'Không mòn quá giới hạn, không nứt', '无超限磨损、无裂纹'),
      isoPf_('Dây an toàn, khung bảo vệ đầu, tấm chắn tải', '安全带、护顶架、挡货架', 'Nguyên vẹn', '完好'),
      isoPf_('Cần nâng – hạ – nghiêng', '起升/下降/倾斜操纵杆', 'Hoạt động êm, đúng chiều', '动作平顺、方向正确'),
      isoPf_('Gương, biển tải trọng, bình chữa cháy trên xe, tem kiểm định', '后视镜、载荷铭牌、车载灭火器、检验标签', 'Đủ; tem kiểm định còn hạn', '齐全；检验标签有效')
    ] },
  { key: 'BM-CĐ-09-12', form_code: 'BM-CĐ-09-12', frequency: 'MONTH',
    name_vi: 'Kiểm tra an toàn định kỳ khu vực kỹ thuật', name_zh: '技术区域定期安全检查',
    note_vi: 'Gán cho từng khu (trạm biến áp, phòng tủ điện, phòng máy nén, phòng bơm, phòng chiller, phòng máy phát, khu sạc xe nâng, mái). Mục không có ở khu thì bỏ trống.',
    note_zh: '分配给每个区域（变电站、配电室、空压机房、泵房、冷水机房、发电机房、叉车充电区、屋面）。区域内无此项目留空。',
    items: [
      isoPf_('Biển cảnh báo, sơ đồ hệ thống, nội quy', '警示标识、系统图、操作规程', 'Đủ, rõ, không bong', '齐全、清晰、无脱落'),
      isoPf_('Cửa, khóa', '门锁', 'Đóng, có khóa; chỉ người được giao giữ chìa', '关闭上锁；仅授权人员持钥匙'),
      isoPf_('Lối đi, lối thoát', '通道、出口', 'Thông thoáng, không để vật tư; đèn EXIT sáng', '畅通无堆物；出口指示灯正常'),
      isoPf_('Chiếu sáng thường và đèn sự cố', '正常照明及应急照明', 'Hoạt động tốt', '工作正常'),
      isoPf_('Che chắn dây đai, khớp nối, quạt, phần mang điện', '皮带、联轴器、风扇、带电部位防护', 'Đầy đủ', '齐全', false),
      isoPf_('Tủ điện', '电柜', 'Cửa đóng, không quá nhiệt, mùi khét; cáp không hở', '柜门关闭，无过热、焦味；电缆无裸露', false),
      isoPf_('Thảm cách điện, dây tiếp địa vỏ thiết bị', '绝缘垫、设备外壳接地线', 'Có thảm trước tủ; tiếp địa bắt chắc', '柜前铺绝缘垫；接地线紧固', false),
      isoPf_('Rò rỉ dầu, nước, khí nén, môi chất lạnh, axit', '漏油、漏水、漏气、冷媒及酸液', 'Không rò rỉ', '无泄漏'),
      isoPf_('Vệ sinh', '清洁', 'Sạch; không bụi giấy, giẻ dầu, vật liệu dễ cháy', '清洁；无纸尘、油抹布、易燃物'),
      isoPf_('Thông gió, quạt hút, điều hòa phòng', '通风、排风扇、空调', 'Hoạt động; nhiệt độ đạt', '运行正常；温度符合要求', false),
      isoPf_('Van an toàn, đồng hồ áp, bình chịu áp lực', '安全阀、压力表、压力容器', 'Còn hạn kiểm định', '在检验有效期内', false),
      isoPf_('Bình chữa cháy', '灭火器', 'Đủ, đúng chỗ, kim ở vùng xanh, có tem kiểm tra', '数量足、位置对、压力在绿区、有检查标签'),
      isoPf_('Dụng cụ an toàn điện', '电气安全工器具', 'Đủ, còn hạn thử nghiệm', '齐全、在试验有效期内', false),
      isoPf_('Hóa chất, ắc quy', '化学品、蓄电池', 'Có SDS, khay chống tràn, nơi rửa mắt', '有SDS、防泄漏托盘、洗眼器', false),
      isoPf_('Lan can, thang leo, điểm neo, lối đi trên mái', '护栏、爬梯、锚固点、屋面走道', 'Nguyên vẹn', '完好', false),
      isoPf_('Chuột, chim, côn trùng', '鼠、鸟、虫', 'Không có dấu hiệu; lỗ hở đã bịt kín', '无迹象；孔洞已封堵')
    ] },
  { key: 'BM-CĐ-10-02', form_code: 'BM-CĐ-10-02', frequency: 'MONTH',
    name_vi: 'Kiểm tra bình chữa cháy hằng tháng', name_zh: '灭火器每月检查',
    note_vi: 'Gán cho từng khu (mỗi khu một thiết bị nhóm "Bình chữa cháy khu …" trong M&E). Bình không đạt: ghi mã vị trí ở ghi chú, lập phiếu sửa chữa; bình đi nạp phải có bình thay thế tạm.',
    note_zh: '分配给每个区域（在M&E中每区登记一个“…区灭火器”设备组）。不合格灭火器：在备注中记录位置编号并开具维修单；送充装须放置临时替换灭火器。',
    items: [
      isoNum_('OTHER', 'Số bình đã kiểm tra', '已检查灭火器数', 'bình', 'NONE', null, null, { stdVi: 'Đủ số bình của khu', stdZh: '本区全部灭火器' }),
      isoNum_('OTHER', 'Số bình không đạt', '不合格灭火器数', 'bình', 'MAX', null, 0),
      isoPf_('1. Áp suất', '1. 压力', 'Kim ở vùng xanh; bình CO₂ cân kiểm tra khối lượng', '指针在绿区；CO₂灭火器称重检查'),
      isoPf_('2. Chốt an toàn, niêm phong', '2. 保险销、铅封', 'Còn nguyên', '完好'),
      isoPf_('3. Vòi, loa phun', '3. 喷管、喷筒', 'Không nứt, gãy, tắc; lắp chắc chắn', '无裂纹、断裂、堵塞；连接牢固'),
      isoPf_('4. Vỏ bình, nhãn', '4. 瓶体、标签', 'Không móp, gỉ, phồng; nhãn rõ; sạch bụi giấy', '无凹陷、锈蚀、鼓包；标签清晰；无纸尘'),
      isoPf_('5. Vị trí', '5. 位置', 'Đúng vị trí trên sơ đồ; có giá / móc treo, biển báo', '与布置图一致；有支架/挂钩及标志'),
      isoPf_('6. Lối tiếp cận', '6. 取用通道', 'Thông thoáng, không bị pallet, cuộn giấy che', '畅通，无托盘、纸卷遮挡'),
      isoPf_('7. Hạn nạp lại, bảo dưỡng, kiểm định', '7. 再充装、保养、检验期限', 'Còn hạn (theo nhãn, tem)', '在有效期内（按标签）')
    ] },
  { key: 'BM-CĐ-10-03', form_code: 'BM-CĐ-10-03', frequency: 'WEEK',
    name_vi: 'Chạy thử bơm chữa cháy & kiểm tra sprinkler, họng nước', name_zh: '消防泵试运行及喷淋、消火栓检查',
    note_vi: 'Hạng mục "(hằng tháng)" làm ở tuần đầu tháng; hạng mục bơm diesel chỉ khi có. Giá trị chuẩn theo thiết kế / nhà sản xuất.',
    note_zh: '“（每月）”项目在每月第一周执行；柴油泵项目仅在有柴油泵时填写。标准值按设计/厂家要求。',
    items: [
      isoPf_('Bơm điện: chế độ tủ điều khiển, đèn báo', '电动泵：控制柜模式、指示灯', 'AUTO, không báo lỗi', 'AUTO，无故障报警'),
      isoPf_('Bơm điện: khởi động thử', '电动泵：试启动', 'Khởi động ngay, chạy êm', '立即启动，运行平稳'),
      isoNum_('PRESS', 'Bơm điện: áp suất đầu đẩy khi chạy', '电动泵：运行出口压力', 'bar', 'NONE', null, null, { stdVi: '≥ theo thiết kế', stdZh: '≥设计值' }),
      isoNum_('ELEC', 'Bơm điện: dòng điện khi chạy (pha lớn nhất)', '电动泵：运行电流（最大相）', 'A', 'NONE', null, null, { stdVi: '≤ định mức', stdZh: '≤额定值' }),
      isoNum_('OTHER', 'Bơm điện: thời gian chạy thử', '电动泵：试运行时间', 'phút', 'NONE', null, null, { stdVi: '≥ quy định công ty', stdZh: '≥公司规定' }),
      isoPf_('Bơm điện: rung, ồn, nhiệt độ ổ bi, rò rỉ phớt', '电动泵：振动、噪音、轴承温度、机封泄漏', 'Bình thường, không rò rỉ', '正常，无泄漏'),
      isoNum_('LEVEL', 'Bơm diesel: mức nhiên liệu trong bồn', '柴油泵：油箱燃油液位', '%', 'NONE', null, null, ISO_OPT_),
      isoNum_('ELEC', 'Bơm diesel: điện áp ắc quy khởi động', '柴油泵：启动蓄电池电压', 'V', 'NONE', null, null, ISO_OPT_),
      isoPf_('Bơm diesel: dầu máy, nước làm mát, ống nhiên liệu', '柴油泵：机油、冷却液、燃油管', 'Đủ mức, không rò rỉ', '液位正常，无泄漏', false),
      isoNum_('PRESS', 'Bơm diesel: áp suất đầu đẩy khi khởi động thử', '柴油泵：试启动出口压力', 'bar', 'NONE', null, null, ISO_OPT_),
      isoNum_('OTHER', 'Bơm diesel: thời gian chạy thử', '柴油泵：试运行时间', 'phút', 'NONE', null, null, ISO_OPT_),
      isoPf_('Bơm diesel: nhiệt độ nước, áp suất dầu khi chạy', '柴油泵：运行水温、机油压力', 'Trong dải nhà sản xuất', '在厂家规定范围内', false),
      isoNum_('PRESS', 'Áp suất mạng ống khi chờ', '待机管网压力', 'bar', 'NONE', null, null, { stdVi: 'Trong dải cài đặt', stdZh: '在设定范围内' }),
      isoPf_('Bơm bù áp tự chạy / tự dừng', '稳压泵自动启停', 'Đúng áp suất cài đặt', '符合设定压力'),
      isoNum_('LEVEL', 'Mực nước bể chữa cháy', '消防水池水位', 'm', 'NONE', null, null, { stdVi: '≥ theo thiết kế', stdZh: '≥设计值' }),
      isoPf_('Van chặn chính, van khu vực', '总控制阀、区域控制阀', 'Mở hết, có niêm phong', '全开，有铅封/锁'),
      isoNum_('PRESS', 'Áp suất trước van báo động', '报警阀前压力', 'bar', 'NONE'),
      isoNum_('PRESS', 'Áp suất sau van báo động', '报警阀后压力', 'bar', 'NONE'),
      isoPf_('Van phao, đường cấp bù, nắp bể (hằng tháng)', '浮球阀、补水管、水池盖板（每月）', 'Hoạt động tốt, nắp kín', '工作正常，盖板严密', false),
      isoPf_('Thử van báo động: chuông, tín hiệu về tủ (hằng tháng)', '报警阀测试：警铃、信号至主机（每月）', 'Chuông kêu, tủ báo đúng', '警铃响，主机报警正确', false),
      isoPf_('Đầu phun sprinkler (hằng tháng)', '喷头（每月）', 'Không che chắn, bụi, sơn', '无遮挡、积尘、涂漆', false),
      isoPf_('Tủ họng nước: vòi, lăng, khớp nối (hằng tháng)', '消火栓箱：水带、水枪、接口（每月）', 'Đủ, vòi không mục, thủng', '齐全，水带无老化、破洞', false),
      isoPf_('Van họng, trụ ngoài nhà, họng tiếp nước (hằng tháng)', '消火栓阀、室外消火栓、水泵接合器（每月）', 'Kín, không bị che chắn', '无泄漏、无遮挡', false)
    ] },
  { key: 'BM-CĐ-10-04', form_code: 'BM-CĐ-10-04', frequency: 'MONTH',
    name_vi: 'Kiểm tra, bảo dưỡng hệ thống báo cháy & đèn sự cố – chỉ dẫn thoát nạn', name_zh: '火灾报警系统及应急照明、疏散指示检查保养',
    note_vi: 'Hạng mục "(quý)" chỉ làm ở kỳ kiểm tra quý (tháng 3, 6, 9, 12). Lỗi: ghi zone – địa chỉ – vị trí ở ghi chú, theo dõi khắc phục qua phiếu sửa chữa.',
    note_zh: '“（季度）”项目仅在季度检查时执行（3、6、9、12月）。故障：在备注中记录回路–地址–位置，通过维修单跟踪整改。',
    items: [
      isoPf_('Tủ trung tâm: nguồn chính, đèn báo, màn hình', '报警主机：主电源、指示灯、显示屏', 'Không lỗi, không zone bị cô lập', '无故障、无屏蔽回路'),
      isoPf_('Tủ trung tâm: ắc quy dự phòng (cắt nguồn chính để thử)', '报警主机：备用电池（断主电测试）', 'Tủ chạy bằng ắc quy bình thường', '电池供电下主机正常'),
      isoNum_('ELEC', 'Điện áp ắc quy dự phòng', '备用电池电压', 'V', 'NONE', null, null, ISO_OPT_),
      isoPf_('Nhật ký sự kiện, đồng hồ của tủ', '主机事件记录、时钟', 'Ghi đủ sự kiện, giờ đúng', '记录完整、时间准确'),
      isoPf_('Giám sát đường dây: thử hở mạch / ngắn mạch (quý)', '线路监视：模拟断路/短路（季度）', 'Tủ báo lỗi đúng zone / loop', '主机正确显示故障回路', false),
      isoPf_('Liên động: bơm chữa cháy, quạt – AHU, cửa từ (quý)', '联动：消防泵、风机/空调箱、门磁（季度）', 'Liên động đúng thiết kế', '按设计联动', false),
      isoPf_('Đầu báo khói, nhiệt – thử luân phiên zone (quý)', '感烟、感温探测器–按回路轮换测试（季度）', 'Tủ nhận đúng địa chỉ / zone', '主机正确接收地址/回路', false),
      isoPf_('Đầu báo khu vực bụi giấy (bế, cắt, dán hộp)', '纸尘区域探测器（模切、切纸、糊盒）', 'Sạch, không bị che phủ', '清洁、无遮盖'),
      isoPf_('Nút ấn báo cháy (quý)', '手动报警按钮（季度）', 'Thử ngẫu nhiên đạt; nắp nguyên', '抽测合格；盖板完好', false),
      isoPf_('Chuông, còi, đèn chớp báo cháy (quý)', '警铃、警报器、声光报警器（季度）', 'Nghe, thấy rõ ở mọi khu vực', '各区域均可听到、看到', false),
      isoPf_('Đèn sự cố: nhấn TEST hoặc cắt nguồn', '应急灯：按TEST键或断电', 'Sáng ngay khi mất điện', '断电后立即点亮'),
      isoNum_('OTHER', 'Đèn sự cố: thời gian xả ắc quy (quý)', '应急灯：电池放电时间（季度）', 'phút', 'NONE', null, null, { stdVi: 'Đủ thời gian theo thiết kế', stdZh: '持续时间符合设计', req: false }),
      isoPf_('Đèn, biển chỉ dẫn thoát nạn (EXIT)', '疏散指示灯、标志（EXIT）', 'Sáng rõ, đúng hướng, không che', '明亮、方向正确、无遮挡'),
      isoPf_('Lối thoát nạn, cửa thoát nạn', '疏散通道、安全出口门', 'Không khóa, không chắn lối', '未上锁、无阻挡')
    ] },
  { key: 'BM-CĐ-11-03', form_code: 'BM-CĐ-11-03', frequency: 'DAY',
    name_vi: 'Nhật ký vận hành hệ thống xử lý nước thải', name_zh: '废水处理系统运行记录',
    note_vi: 'Giới hạn vận hành là giá trị mẫu – chỉnh theo hệ thống thực tế; giới hạn xả theo giấy phép môi trường / thỏa thuận đấu nối KCN. Vượt giới hạn: báo Tổ trưởng CĐ, lập CAR. Bùn ghi sổ chất thải.',
    note_zh: '运行限值为参考值——按实际系统调整；排放限值按环境许可/园区接管协议。超限：报告机电组长并开具纠正措施单。污泥记入废物台账。',
    items: [
      isoNum_('OTHER', 'Đồng hồ nước vào', '进水表读数', 'm³', 'NONE', null, null, { stdVi: '—', stdZh: '—' }),
      isoNum_('QUALITY', 'pH bể điều hòa', '调节池pH', '', 'RANGE', 6.5, 8.5),
      isoNum_('QUALITY', 'pH bể phản ứng', '反应池pH', '', 'NONE', null, null, ISO_OPT_),
      isoNum_('QUALITY', 'DO', '溶解氧DO', 'mg/L', 'RANGE', 2, 4),
      isoNum_('QUALITY', 'SV30', 'SV30', '%', 'RANGE', 15, 30),
      isoNum_('QUALITY', 'pH đầu ra', '出水pH', '', 'NONE', null, null, { stdVi: 'Theo giấy phép môi trường', stdZh: '按环境许可' }),
      isoPf_('Cảm quan nước đầu ra', '出水感官', 'Trong, không màu, mùi lạ', '清澈、无异色异味'),
      isoPf_('Thiết bị: bơm, máy thổi khí', '设备：水泵、鼓风机', 'Hoạt động bình thường', '运行正常'),
      isoText_('Hóa chất châm (loại – kg)', '加药（种类–kg）'),
      isoNum_('OTHER', 'Bùn xả / ép', '排泥/压泥', 'kg', 'NONE', null, null, { stdVi: '—', stdZh: '—', req: false }),
      isoNum_('QUALITY', 'COD đo nhanh', 'COD快检', 'mg/L', 'NONE', null, null, { stdVi: 'Theo giấy phép môi trường', stdZh: '按环境许可', req: false })
    ] },
  { key: 'BM-CĐ-11-04', form_code: 'BM-CĐ-11-04', frequency: 'DAY',
    name_vi: 'Nhật ký vận hành hệ thống xử lý khí thải (bụi, hơi dung môi VOC)', name_zh: '废气处理系统运行记录（粉尘、VOC）',
    note_vi: 'Gán cho từng hệ thống (than hoạt tính, tháp rửa khí, lọc bụi túi vải…). Giá trị chuẩn theo hướng dẫn vận hành / thiết kế. Than, túi lọc thải ghi sổ chất thải nguy hại.',
    note_zh: '分配给每个系统（活性炭、洗涤塔、布袋除尘等）。标准值按操作说明/设计。废活性炭、滤袋记入危废台账。',
    items: [
      isoPf_('Quạt hút', '引风机', 'Hoạt động bình thường', '运行正常'),
      isoNum_('ELEC', 'Tần số quạt', '风机频率', 'Hz', 'NONE', null, null, ISO_OPT_),
      isoNum_('ELEC', 'Dòng điện quạt', '风机电流', 'A', 'NONE'),
      isoNum_('PRESS', 'Chênh áp tầng lọc', '过滤层压差', 'Pa', 'NONE'),
      isoNum_('TEMP', 'Nhiệt độ khí vào', '进气温度', '°C', 'MAX', null, 40),
      isoNum_('QUALITY', 'Tháp rửa: pH', '洗涤塔pH', '', 'NONE', null, null, ISO_OPT_),
      isoNum_('PRESS', 'Áp rũ bụi', '清灰压力', 'bar', 'NONE', null, null, ISO_OPT_),
      isoPf_('Ống thải: cảm quan', '排气筒感官', 'Không khói, mùi bất thường', '无异常烟气、气味'),
      isoNum_('QUALITY', 'VOC đo nhanh', 'VOC快检', 'ppm', 'NONE', null, null, ISO_OPT_),
      isoPf_('Đường ống kín', '管道密封', 'Không hở, không rò', '无破损、无泄漏'),
      isoNum_('OTHER', 'Thay than hoạt tính', '更换活性炭', 'kg', 'NONE', null, null, { stdVi: '—', stdZh: '—', req: false })
    ] },
  { key: 'BM-CĐ-11-07', form_code: 'BM-CĐ-11-07', frequency: 'MONTH',
    name_vi: 'Kiểm tra khu lưu dầu – hóa chất & bộ ứng phó tràn đổ', name_zh: '油品、化学品存放区及泄漏应急包检查',
    note_vi: 'Gán cho từng khu (kho dầu mỡ, kho / tủ hóa chất, bồn dầu máy phát, kho chất thải nguy hại). Tồn tại nghiêm trọng / lặp lại: lập CAR.',
    note_zh: '分配给每个区域（油品仓库、化学品仓库/柜、发电机油罐、危废仓）。严重或重复问题：开具纠正措施单。',
    items: [
      isoPf_('Biển báo, nội quy, khóa cửa', '标识、制度、门锁', 'Đủ, rõ; hạn chế người không phận sự', '齐全清晰；限制无关人员进入'),
      isoPf_('Sàn, bờ bao, khay hứng', '地面、围堰、接油盘', 'Chống thấm, nguyên vẹn, không đọng dầu – hóa chất; đủ dung tích chứa', '防渗完好，无积存；容积足够'),
      isoPf_('Thùng chứa, nhãn', '容器、标签', 'Kín, có nắp, không rò rỉ; có tên & nhãn GHS', '密闭有盖无泄漏；有名称及GHS标签'),
      isoPf_('Phân khu hóa chất không tương thích', '不相容化学品分区', 'Để riêng (axit – kiềm, oxy hóa – dễ cháy)', '分开存放（酸—碱、氧化剂—易燃物）'),
      isoPf_('SDS & lượng tồn', 'SDS及存量', 'SDS tiếng Việt tại chỗ, đúng hóa chất; tồn ≤ mức tối đa', '现场有越南语SDS且一致；存量≤最大存量'),
      isoPf_('Thông gió, nguồn nhiệt, điện', '通风、热源、电气', 'Thông thoáng; xa nguồn nhiệt, tia lửa; không dây điện tạm', '通风良好；远离热源火花；无临时电线'),
      isoPf_('Chữa cháy, lối đi', '消防、通道', 'Bình chữa cháy còn hạn, không bị che; lối đi thông thoáng', '灭火器有效且无遮挡；通道畅通'),
      isoPf_('PPE, vòi rửa mắt', '防护用品、洗眼器', 'Đủ găng, kính, tạp dề; vòi rửa mắt hoạt động', '手套、护目镜、围裙齐全；洗眼器可用', false),
      isoPf_('Rãnh thoát nước gần khu', '附近排水沟', 'Có nắp / van chặn; chất tràn không ra cống nước mưa', '有盖板/截止阀；泄漏物不流入雨水管网'),
      isoPf_('Kho chất thải nguy hại', '危废仓', 'Biển cảnh báo; thùng có nhãn mã CTNH, đúng khu; sổ cập nhật', '设警示标识；容器标注危废代码并分区；台账已更新', false),
      isoPf_('Bộ ứng phó tràn đổ: vị trí', '泄漏应急包：位置', 'Gần khu, dễ thấy, dễ lấy, có biển chỉ dẫn', '靠近区域，醒目易取，有指示标识'),
      isoPf_('Bộ ứng phó: vật tư thấm hút', '应急包：吸附材料', 'Đủ theo danh mục (phao quây, gối thấm, tấm thấm, cát / bột thấm)', '按清单齐全（围栏索、吸附枕、吸附棉、砂/吸附粉）'),
      isoPf_('Bộ ứng phó: dụng cụ, PPE, niêm phong', '应急包：工具、防护用品、封条', 'Đủ xẻng, chổi, túi chất thải, găng, kính; niêm phong nguyên', '铲、扫帚、废物袋、手套、护目镜齐全；封条完好'),
      isoPf_('Bộ ứng phó: hướng dẫn', '应急包：处置说明', 'Có hướng dẫn xử lý tràn đổ & số điện thoại khẩn cấp', '附有泄漏处置说明及紧急联系电话')
    ] },
  { key: 'BM-CĐ-13-01', form_code: 'BM-CĐ-13-01', frequency: 'MONTH',
    name_vi: 'Kiểm tra định kỳ nhà xưởng & kết cấu trên cao', name_zh: '厂房及高处结构定期检查',
    note_vi: 'Gán cho từng nhà xưởng / kho (khai trong M&E). Mục 14–15 chỉ kiểm tra sau mưa bão (ghi ở ghi chú khi kiểm thêm). Không đạt vào Chờ xử lý; tồn tại nghiêm trọng lập CAR.',
    note_zh: '分配给每个厂房/仓库（在M&E登记）。第14–15项仅在暴雨台风后检查（加查写在备注）。不合格进入待处理；严重问题开具纠正措施单。',
    items: [
      isoPf_('Mái tôn, tấm lấy sáng, mái che', '屋面板、采光板、雨棚', 'Không thủng, dột, tốc; vít đủ, kín', '无破洞、漏水、掀起；螺钉齐全密封'),
      isoPf_('Máng xối, ống thoát nước mưa', '雨水槽、雨水管', 'Không tắc, không tràn; mối nối kín', '无堵塞、无溢流；接口密封'),
      isoPf_('Tường, vách ngăn, cột', '墙面、隔墙、柱', 'Không nứt, thấm; sơn không bong tróc', '无裂缝、渗水；油漆无剥落'),
      isoPf_('Sàn xưởng, sàn kho', '车间及仓库地面', 'Không nứt, bong; không đọng nước, dầu', '无裂缝、剥落；无积水、积油'),
      isoPf_('Cửa, cửa cuốn, rèm nhựa, cửa sổ', '门、卷帘门、塑料门帘、窗', 'Đóng kín; gioăng, chổi đáy, rèm còn tốt', '关闭严密；密封条、门底刷、门帘完好'),
      isoPf_('Rãnh thoát nước, hố ga trong xưởng', '车间排水沟、集水井', 'Có nắp, không tắc, không mùi', '有盖板、无堵塞、无异味'),
      isoPf_('Xà gồ, kèo, sàn thao tác, lan can', '檩条、屋架、操作平台、栏杆', 'Không gỉ bong, biến dạng; bu lông đủ', '无锈蚀剥落、变形；螺栓齐全'),
      isoPf_('Bụi giấy trên xà gồ, ống gió, máng đèn', '檩条、风管、灯槽纸尘', 'Không tích tụ', '无积尘'),
      isoPf_('Nước ngưng: ống gió, ống lạnh, AHU', '风管、冷水管、空调箱冷凝水', 'Không nhỏ giọt xuống máy, giấy, sản phẩm', '无滴落至设备、纸张、产品'),
      isoPf_('Đèn, máng đèn khu sản xuất, kho', '生产区及仓库灯具', 'Có chụp bảo vệ, không vỡ', '有防护罩、无破损'),
      isoPf_('Khe hở tường, mái, ống xuyên tường', '墙体、屋顶、穿墙管缝隙', 'Bịt kín; chim, chuột không lọt vào', '已封堵，鸟、鼠无法进入'),
      isoPf_('Lưới chắn côn trùng cửa sổ, ô gió', '窗户、通风口防虫网', 'Nguyên vẹn, không rách, không bụi dày', '完好、无破损、无严重积尘'),
      isoPf_('Dấu hiệu chim, côn trùng, chuột', '鸟、昆虫、鼠类迹象', 'Không phát hiện tổ, phân, xác, vết gặm', '未发现巢穴、粪便、尸体、咬痕'),
      isoPf_('Sau mưa bão: nước vào kho giấy, tủ điện, máy', '暴雨后：雨水侵入纸库、配电柜、设备', 'Không có; giấy, hàng ướt đã cách ly', '无；受潮纸张、货物已隔离', false),
      isoPf_('Sau mưa bão: biển hiệu, cây xanh, vật treo', '暴雨后：招牌、树木、悬挂物', 'Không lỏng, gãy, nghiêng, nguy cơ rơi đổ', '无松动、折断、倾斜、坠落风险', false)
    ] },
  { key: 'BM-CĐ-13-02', form_code: 'BM-CĐ-13-02', frequency: 'MONTH',
    name_vi: 'Kiểm tra kính, nhựa cứng dễ vỡ', name_zh: '玻璃及易碎硬塑检查',
    note_vi: 'Sửa danh sách hạng mục theo từng vị trí của khu (mã vị trí, vật dụng, số lượng; tối đa 60). Vỡ, nứt, thiếu: lập biên bản xử lý sự cố vỡ kính, QA xác nhận trước khi chạy lại.',
    note_zh: '按区域内每个位置修改项目清单（位置编号、物品、数量；最多60项）。破碎、裂纹、缺失：填写玻璃破碎事件处理记录，品保确认后方可恢复生产。',
    items: [
      isoPf_('Đèn, chụp đèn trên khu sản xuất', '生产区上方灯具、灯罩', 'Nguyên vẹn, có chụp bảo vệ', '完好，有防护罩'),
      isoPf_('Cửa kính, vách kính, cửa sổ', '玻璃门、玻璃隔断、窗户', 'Nguyên vẹn, không nứt', '完好、无裂纹'),
      isoPf_('Mặt kính đồng hồ, kính quan sát trên máy', '仪表玻璃、设备观察窗', 'Nguyên vẹn, không nứt', '完好、无裂纹'),
      isoPf_('Nắp, che chắn nhựa cứng trên máy', '设备硬塑盖板、防护罩', 'Nguyên vẹn, không thiếu mảnh', '完好、无缺损'),
      isoNum_('OTHER', 'Số vị trí đã kiểm tra', '已检查位置数', 'vị trí', 'NONE', null, null, { stdVi: 'Đủ vị trí trong danh mục', stdZh: '清单内全部位置' }),
      isoNum_('OTHER', 'Số vị trí vỡ, nứt, thiếu', '破损位置数', 'vị trí', 'MAX', null, 0)
    ] }
];

/** Hạng mục máy phát: withLoad = mẫu tháng (có tải, thử ATS) */
function isoGenItems_(withLoad) {
  var a = [
    isoPf_('Trước khởi động: nhớt, nước làm mát, dây đai', '启动前：机油、冷却液、皮带', 'Trong vạch Min – Max; không rò rỉ', '在Min–Max之间；无渗漏'),
    isoNum_('LEVEL', 'Nhiên liệu bồn ngày', '日用油箱油位', '%', 'NONE'),
    isoNum_('ELEC', 'Điện áp ắc quy khởi động', '启动蓄电池电压', 'V', 'NONE', null, null, { stdVi: '≥ theo nhà sản xuất; cọc bình, bộ sạc tốt', stdZh: '≥厂家要求；接线柱、充电器正常' }),
    isoPf_('Sấy nước làm mát, lọc gió, ống xả', '冷却液加热器、空气滤清器、排气管', 'Bình thường', '正常'),
    isoNum_('ELEC', 'Điện áp dây U12 / U23 / U31', '线电压U12/U23/U31', 'V', 'RANGE', 380, 420, { type: 'THREE_PHASE', imb: 3 }),
    isoNum_('ELEC', 'Tần số', '频率', 'Hz', 'RANGE', 49.5, 50.5)
  ];
  if (withLoad) {
    a.push(isoNum_('ELEC', 'Dòng điện I1 / I2 / I3 khi có tải', '带载电流I1/I2/I3', 'A', 'NONE', null, null, { type: 'THREE_PHASE', imb: 10 }));
    a.push(isoNum_('ELEC', 'Công suất tải', '负载功率', '% định mức', 'MIN', 30));
  }
  a.push(isoNum_('PRESS', 'Áp suất nhớt', '机油压力', 'bar', 'NONE'));
  a.push(isoNum_('TEMP', 'Nhiệt độ nước làm mát', '冷却液温度', '°C', 'MAX', null, 95));
  a.push(isoNum_('OTHER', 'Thời gian chạy', '运行时间', 'phút', 'MIN', withLoad ? 30 : 10));
  a.push(isoPf_('Khói thải, tiếng ồn, rung', '排烟、噪声、振动', 'Không bất thường', '无异常'));
  if (withLoad) {
    a.push(isoNum_('OTHER', 'Thử ATS: mất lưới → máy phát đóng tải', 'ATS测试：市电中断→发电机带载', 'giây', 'NONE'));
    a.push(isoPf_('Chuyển về lưới, làm mát máy', '恢复市电、冷机', 'Đúng trình tự', '程序正确'));
    a.push(isoNum_('LEVEL', 'Nhiên liệu tồn bồn chính', '主油罐存油量', 'L', 'NONE'));
  }
  a.push(isoNum_('OTHER', 'Giờ chạy tích lũy', '累计运行小时', 'h', 'NONE', null, null, { stdVi: '—', stdZh: '—' }));
  a.push(isoPf_('Sau khi thử', '试机后', 'Trả về AUTO; ATS tự động; CB máy phát đóng', '恢复AUTO；ATS自动；发电机断路器合闸'));
  return a;
}

/** UUID v4 cố định theo khóa (mẫu ISO tạo lại không trùng; chạy lại cùng lệnh không tạo hai lần) */
function isoUuid_(key) {
  var h = sha256_('iso-template:' + key).map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-' + '89ab'[parseInt(h.charAt(16), 16) % 4] + h.slice(17, 20) + '-' + h.slice(20, 32);
}

/** Bộ mẫu soạn sẵn: ISO = theo biểu BM-CĐ (27_iso), DAILY = hằng ngày cho 7 loại máy (28_daily),
 * FORMS = biểu kiểm tra & bảo dưỡng 2027 của người dùng (36_forms, d1.11) */
function presetSet_(set) {
  return set === 'DAILY' ? DAILY_TEMPLATES_ : (set === 'FORMS' ? FORM_TEMPLATES_ : ISO_TEMPLATES_);
}
function presetSetName_(set) {
  return set === 'DAILY' || set === 'FORMS' ? set : 'ISO';
}
/** Mọi mẫu của mọi bộ (khóa không trùng giữa các bộ) */
function presetAll_() {
  return ISO_TEMPLATES_.concat(DAILY_TEMPLATES_, FORM_TEMPLATES_);
}

/** Danh sách mẫu của một bộ cho app chọn: {key, set, form_code, name, frequency, off_days, items, template_id, exists, updatable} */
function isoTemplateList_(set) {
  set = presetSetName_(set);
  var have = {};
  readRows_('Templates').forEach(function (t) { have[t.template_id] = t; });
  return presetSet_(set).map(function (t) {
    var id = isoUuid_(t.key), cur = have[id];
    var curItems = cur ? templateItems_(id, cur.revision) : [];
    // Bảo dưỡng định kỳ (d1.25, bộ FORMS): số việc bảo dưỡng của biểu; pm_add = số việc mẫu đã tạo còn thiếu (nút Thêm phần bảo dưỡng)
    var pm = set === 'FORMS' ? formPmItems_(t.key) : [];
    var plan = cur ? pmPlan_(cur) : {};
    var pmAdd = cur ? pm.filter(function (d) { return !curItems.some(function (x) { return x.item_key === d.item_key; }) || !plan[d.item_key]; }).length : 0;
    return { key: t.key, set: set, form_code: t.form_code || '', name_vi: t.name_vi, name_zh: t.name_zh, frequency: t.frequency, off_days: t.off_days === true, items: t.items.length,
      pm: pm.length, pm_add: pmAdd,
      template_id: id, exists: !!cur, template_code: cur ? cur.template_code : '', active: cur ? cur.active !== false : null,
      updatable: cur ? presetFill_(t, curItems).length : 0 };
  });
}

var PRESET_STD_FIELDS_ = ['unit', 'std_type', 'std_min', 'std_max', 'std_nominal', 'std_tol_pct', 'warn_lo', 'warn_hi', 'extra_json'];

/**
 * Tiêu chuẩn đề xuất của bộ mẫu cần điền vào một mẫu đã tạo — chỉ chỗ còn trống, không đè số người dùng đã đặt:
 * hạng mục số còn Không đặt → lấy tiêu chuẩn đề xuất (kể cả đơn vị); cùng kiểu và cùng giới hạn → thêm ngưỡng Cần chú ý còn trống;
 * còn Không đặt mà bộ mẫu đánh dấu "mỗi máy phải đặt số" → thêm cờ need_std. Hạng mục khớp theo tên tiếng Việt và kiểu nhập.
 * Trả [{idx, std}] (idx = vị trí trong curItems).
 */
function presetFill_(t, curItems) {
  var used = {}, out = [];
  curItems.forEach(function (ci, idx) {
    var pi = -1;
    for (var k = 0; k < t.items.length; k++) if (!used[k] && t.items[k].name_vi === ci.name_vi) { pi = k; break; }
    if (pi < 0) return;
    used[pi] = true;
    var pre = t.items[pi];
    if (pre.input_type !== ci.input_type || (ci.input_type !== 'NUMBER' && ci.input_type !== 'THREE_PHASE')) return;
    var errs = [];
    var ps = normStd_(pre, errs, '');
    if (errs.length) return;
    var cur = {};
    PRESET_STD_FIELDS_.forEach(function (f) { cur[f] = ci[f] === undefined || ci[f] === '' ? null : ci[f]; });
    cur.std_text_vi = ci.std_text_vi || ''; cur.std_text_zh = ci.std_text_zh || '';
    var ex = cur.extra_json || {};
    var next = null;
    if (cur.std_type === 'NONE' || !cur.std_type) {
      if (ps.std_type !== 'NONE') {
        next = {};
        PRESET_STD_FIELDS_.forEach(function (f) { next[f] = ps[f]; });
        next.std_text_vi = pre.std_text_vi || ''; next.std_text_zh = pre.std_text_zh || '';
      } else if (ps.extra_json && ps.extra_json.need_std && !ex.need_std) {
        next = Object.assign({}, cur, { extra_json: Object.assign({}, ex, { need_std: true }) });
      }
    } else if (cur.std_type === ps.std_type && String(cur.unit || '') === String(ps.unit || '') &&
      ['std_min', 'std_max', 'std_nominal', 'std_tol_pct'].every(function (f) { return numOrNull_(cur[f]) === numOrNull_(ps[f]); })) {
      var addLo = numOrNull_(cur.warn_lo) === null && ps.warn_lo !== null, addHi = numOrNull_(cur.warn_hi) === null && ps.warn_hi !== null;
      if (addLo || addHi) {
        next = Object.assign({}, cur);
        if (addLo) next.warn_lo = ps.warn_lo;
        if (addHi) next.warn_hi = ps.warn_hi;
      }
    }
    if (next) out.push({ idx: idx, std: next });
  });
  return out;
}

/** Sheet Templates đã có cột form_code (đã chạy migrateSchema sau khi dán mã mới) */
function isoMigrated_() {
  return hdr_('Templates').cols.indexOf('form_code') >= 0;
}

/** template.isoList {set?: 'ISO'|'DAILY'|'FORMS'}: danh sách mẫu của bộ (mặc định ISO) và mẫu nào đã tạo; trả kèm set để app biết máy chủ
 * đã có bộ đó. migrated: đã chạy migrateSchema đủ cho bộ này (FORMS cần schema 1.3.0 — cột off_days). */
function templateIsoList_(ctx) {
  var set = presetSetName_((ctx.req.payload || {}).set);
  return { set: set, templates: isoTemplateList_(set), migrated: isoMigrated_() && (set !== 'FORMS' || formMigrated_()) };
}

/**
 * template.isoSeed {keys: [...]} — Trưởng bộ phận/Quản trị, PIN. Tạo các mẫu chọn của bộ ISO hoặc bộ hằng ngày (khóa không trùng
 * giữa hai bộ; phiên bản 1, đang dùng, chưa gán máy); mẫu đã có (kể cả đã ngừng) bỏ qua. Mẫu theo ca dùng mọi ca đang cài đặt.
 */
function templateIsoSeed_(ctx) {
  var p = ctx.req.payload || {};
  var keys = Array.isArray(p.keys) ? p.keys.map(String) : [];
  var defs = presetAll_().filter(function (t) { return keys.indexOf(t.key) >= 0; });
  if (!defs.length) throw validationError_([fieldError_('keys', 'REQUIRED')]);
  if (!isoMigrated_()) throw validationError_([fieldError_('keys', 'MIGRATE_REQUIRED')]);
  // Mẫu nghỉ theo lịch / hạng mục có chu kỳ cần cột mới (schema 1.3.0): chưa migrate thì không tạo (mất cờ nghỉ theo lịch)
  if (defs.some(function (t) { return t.off_days === true; }) && !formMigrated_()) throw validationError_([fieldError_('keys', 'MIGRATE_REQUIRED')]);
  var allShifts = shiftsCfg_().map(function (s) { return String(s.no); }).join(',');
  return executeWrite_(ctx, {
    entity_type: 'TEMPLATE', entity_id: '',
    build: function (st) {
      var have = {};
      readRows_('Templates').forEach(function (t) { have[t.template_id] = true; });
      var su = {}, writes = [], created = [], skipped = [];
      var nowIso = isoVN_(now_());
      var human = function (fields) { var m = {}; fields.forEach(function (f) { m[f] = { src: 'vi', state: 'HUMAN', at: nowIso }; }); return m; };
      defs.forEach(function (t) {
        var id = isoUuid_(t.key);
        if (have[id]) { skipped.push(t.key); return; }
        var row = cNew_(ctx, {
          template_id: id, template_code: allocCode_(st, su, 'TEMPLATE'), name_vi: t.name_vi, name_zh: t.name_zh, frequency: t.frequency,
          shifts: t.frequency === 'SHIFT' ? allShifts : '', revision: 1, active: true, note_vi: t.note_vi || '', note_zh: t.note_zh || '',
          form_code: t.form_code || t.key, off_days: t.off_days === true, plan_json: FORM_PM_[t.key] ? { v: 1, items: formPmPlan_(t.key) } : null,
          i18n_meta: human(['name', 'note'])
        });
        writes.push({ sheet: 'Templates', mode: 'insert', row: row });
        // Biểu KB (d1.25): phần bảo dưỡng định kỳ theo Kế hoạch năm nằm cuối mẫu (item_key cố định, lịch trong plan_json)
        t.items.concat(FORM_PM_[t.key] ? formPmItems_(t.key) : []).forEach(function (it, i) {
          var errs = [];
          var std = normStd_(it, errs, 'items.' + i + '.');
          if (errs.length) throw apiError_('INTERNAL_ERROR', 'ISO ' + t.key + ' #' + (i + 1) + ' ' + errs[0].code);
          var r = Object.assign(std, {
            template_item_id: uuid_(), template_id: id, revision: 1, item_key: it.item_key || uuid_(), step_no: i + 1, library_item_id: '',
            name_vi: it.name_vi, name_zh: it.name_zh, std_text_vi: it.std_text_vi || '', std_text_zh: it.std_text_zh || '',
            how_vi: it.how_vi || '', how_zh: it.how_zh || '', cycle: it.cycle || '',
            required: it.required !== false, photo_on_fail: false, i18n_meta: human(it.how_vi || it.how_zh ? ['name', 'std_text', 'how'] : ['name', 'std_text'])
          });
          writes.push({ sheet: 'TemplateItems', mode: 'insert', row: cNew_(ctx, r) });
        });
        created.push({ key: t.key, template_id: id, template_code: row.template_code });
      });
      if (!created.length) throw validationError_([fieldError_('keys', 'ISO_ALL_EXIST')]);
      return {
        writes: writes, state: su, noReplay: true,
        result: { created: created, skipped: skipped },
        audit: { entity_type: 'TEMPLATE', entity_id: '', after_json: { iso_created: created.map(function (c) { return c.key + '=' + c.template_code; }), skipped: skipped } }
      };
    }
  });
}

/**
 * template.isoUpdate {keys: [...]} — Trưởng bộ phận/Quản trị, PIN. Điền tiêu chuẩn đề xuất mới của bộ mẫu vào các mẫu đã tạo
 * (presetFill_: chỉ chỗ còn trống). Mẫu có thay đổi → phiên bản mới đủ các dòng, item_key giữ nguyên (gán máy, tiêu chuẩn riêng,
 * lượt kiểm cũ không đổi); mẫu chưa tạo hoặc không có gì để điền thì bỏ qua.
 */
function templateIsoUpdate_(ctx) {
  var p = ctx.req.payload || {};
  var keys = Array.isArray(p.keys) ? p.keys.map(String) : [];
  var defs = presetAll_().filter(function (t) { return keys.indexOf(t.key) >= 0; });
  if (!defs.length) throw validationError_([fieldError_('keys', 'REQUIRED')]);
  return executeWrite_(ctx, {
    entity_type: 'TEMPLATE', entity_id: '',
    build: function () {
      var writes = [], updated = [], skipped = [];
      defs.forEach(function (t) {
        var id = isoUuid_(t.key);
        var tpl = findOne_('Templates', 'template_id', id);
        if (!tpl) { skipped.push(t.key); return; }
        var items = templateItems_(id, tpl.revision);
        var fills = presetFill_(t, items);
        if (!fills.length) { skipped.push(t.key); return; }
        var byIdx = {};
        fills.forEach(function (f) { byIdx[f.idx] = f.std; });
        var row = Object.assign({}, tpl, { revision: Number(tpl.revision || 1) + 1 });
        delete row.__row;
        cUpdate_(ctx, row);
        writes.push({ sheet: 'Templates', mode: 'update', row: row });
        items.forEach(function (ci, idx) {
          var r = Object.assign({}, ci, byIdx[idx] || {}, { template_item_id: uuid_(), template_id: id, revision: row.revision });
          delete r.__row;
          writes.push({ sheet: 'TemplateItems', mode: 'insert', row: cNew_(ctx, r) });
        });
        updated.push({ key: t.key, template_id: id, template_code: tpl.template_code, revision: row.revision, items: fills.length });
      });
      if (!updated.length) throw validationError_([fieldError_('keys', 'ISO_NOTHING_TO_UPDATE')]);
      return {
        writes: writes, noReplay: true,
        result: { updated: updated, skipped: skipped },
        audit: { entity_type: 'TEMPLATE', entity_id: '', after_json: { preset_updated: updated.map(function (u) { return u.key + '=' + u.template_code + ' r' + u.revision + ' (' + u.items + ')'; }), skipped: skipped } }
      };
    }
  });
}

// ===== 28_daily.js =====
/* 28_daily: bộ mẫu checksheet HẰNG NGÀY cho 7 loại máy (người dùng yêu cầu 05/11/2026), làm cùng cách bộ mẫu ISO (27_iso):
 * mỗi mẫu có khóa cố định HN-xx → template_id = isoUuid_(khóa), Trưởng bộ phận/Quản trị chọn để tạo (template.isoList {set:'DAILY'},
 * template.isoSeed), không tạo trùng. Tần suất DAY (sửa sang theo ca ở màn Sửa mẫu khi cần).
 * d1.3: "theo nhà sản xuất / cài đặt / thiết kế / định mức" = tiêu chuẩn Không đặt (NONE) kèm chữ. d1.4 (người dùng duyệt 05/11/2026):
 * điền số đề xuất để vượt là báo đỏ; mục phụ thuộc nhãn từng máy (dòng định mức, áp suất thiết kế, áp suất môi chất) vẫn Không đặt
 * kèm cờ need_std → màn kiểm hiện "Chưa đặt tiêu chuẩn" tới khi đặt ở Tiêu chuẩn riêng. Số nào cũng sửa được ở mẫu và từng máy.
 * Hạng mục "(nếu có)" không bắt buộc, máy không có thì bỏ ở Tiêu chuẩn riêng (overrides off). Mẫu đã tạo: template.isoUpdate điền chỗ trống.
 * [Mức] = chọn Đủ (Đạt) / Thấp (Cần chú ý) / Dưới min (Không đạt). Không đặt mã biểu mẫu (không phải biểu ISO; sửa được ở mẫu). */

/** Chữ tiêu chuẩn cho hạng mục số không đặt giới hạn: [Việt, 中文] */
var DAILY_DESIGN_ = ['Theo thiết kế', '按设计值'];
var DAILY_LOG_ = ['Chỉ ghi', '仅记录'];

/** Lựa chọn của hạng mục [Mức] */
var DAILY_LEVEL_CHOICES_ = [
  { code: 'OK', vi: 'Đủ', zh: '充足', result: 'OK' },
  { code: 'LOW', vi: 'Thấp', zh: '偏低', result: 'WARN' },
  { code: 'BELOW_MIN', vi: 'Dưới min', zh: '低于下限', result: 'FAIL' }
];

/** [Mức]: Đủ / Thấp (cảnh báo) / Dưới min (không đạt) */
function dailyLevel_(vi, zh) {
  return { group_key: 'LEVEL', name_vi: vi, name_zh: zh, input_type: 'CHOICE', std_type: 'NONE', required: true,
    choices_json: DAILY_LEVEL_CHOICES_.map(function (c) { return Object.assign({}, c); }) };
}

/** [Số] không đặt giới hạn (NONE) với chữ tiêu chuẩn txt; o: {req, type, imb} như isoNum_ */
function dailyFree_(group, vi, zh, unit, txt, o) {
  return isoNum_(group, vi, zh, unit, 'NONE', null, null, Object.assign({ stdVi: txt[0], stdZh: txt[1] }, o || {}));
}

/** [Số] định mức ± % (TOL) */
function dailyTol_(group, vi, zh, unit, nominal, tolPct, o) {
  var it = isoNum_(group, vi, zh, unit, 'TOL', null, null, o);
  it.std_nominal = nominal;
  it.std_tol_pct = tolPct;
  return it;
}

var DAILY_OPT_ = { req: false };

/** Bộ mẫu hằng ngày. key cố định (duy nhất, không trùng khóa ISO), frequency DAY */
var DAILY_TEMPLATES_ = [
  { key: 'HN-01', form_code: '', frequency: 'DAY',
    name_vi: 'Máy phát điện – kiểm tra hằng ngày (máy đứng chờ)', name_zh: '发电机–每日点检（待机状态）',
    note_vi: 'Kiểm lúc máy đứng chờ, không chạy máy. Chạy thử tuần/tháng dùng mẫu ISO BM-CĐ-07-06. Điện áp ắc quy theo hệ 24 V; máy dùng ắc quy 12 V: đặt 12 – 14,4 V ở Tiêu chuẩn riêng của máy.',
    note_zh: '在待机状态下检查，不启动发电机。每周/每月试机使用ISO模板BM-CĐ-07-06。蓄电池电压按24V系统；使用12V蓄电池的设备：在设备专用标准中设定12–14.4V。',
    items: [
      isoPf_('Bộ điều khiển ở AUTO, không báo lỗi', '控制器处于AUTO，无报警'),
      isoPf_('ATS ở chế độ tự động', 'ATS处于自动模式'),
      dailyLevel_('Mức dầu nhớt', '机油油位'),
      dailyLevel_('Mức nước làm mát', '冷却液液位'),
      isoNum_('LEVEL', 'Mức nhiên liệu bồn ngày', '日用油箱燃油液位', '%', 'MIN', 50),
      isoNum_('ELEC', 'Điện áp ắc quy', '蓄电池电压', 'V', 'RANGE', 24, 28.8, { wlo: 25 }),
      isoPf_('Bộ sạc ắc quy hoạt động', '蓄电池充电器工作正常'),
      isoPf_('Bộ sấy nước làm mát hoạt động', '冷却液加热器工作正常'),
      isoPf_('Không rò rỉ dầu, nhớt, nước', '无燃油、机油、水泄漏'),
      isoPf_('Cửa gió thông thoáng, phòng máy sạch', '进出风口通畅，机房清洁'),
      dailyFree_('OTHER', 'Số giờ chạy tích lũy', '累计运行小时', 'h', DAILY_LOG_)
    ] },
  { key: 'HN-02', form_code: '', frequency: 'DAY',
    name_vi: 'Phòng điện – kiểm tra hằng ngày', name_zh: '配电室–每日点检',
    note_vi: 'Gán cho từng phòng điện (khai mỗi phòng là một thiết bị trong M&E). Lưới 400 V thì sửa điện áp định mức. Dòng điện tổng: đặt ≤ định mức tủ ở Tiêu chuẩn riêng của máy.',
    note_zh: '分配给每个配电室（在M&E中每个配电室登记为一台设备）。400V电网请修改额定电压。总电流：在设备专用标准中设定≤配电柜额定值。',
    items: [
      isoNum_('TEMP', 'Nhiệt độ phòng', '室内温度', '°C', 'MAX', null, 35, { whi: 32 }),
      dailyTol_('ELEC', 'Điện áp thanh cái tổng', '总母线电压', 'V', 380, 5, { type: 'THREE_PHASE', imb: 10 }),
      dailyFree_('ELEC', 'Dòng điện tổng', '总电流', 'A', ['Theo định mức tủ', '按配电柜额定值'], { type: 'THREE_PHASE', imb: 10, need: true }),
      isoNum_('ELEC', 'Hệ số công suất cos φ', '功率因数cos φ', '', 'MIN', 0.9, null, { wlo: 0.92 }),
      isoPf_('Đồng hồ, đèn báo trên tủ bình thường', '柜面仪表、指示灯正常'),
      isoPf_('Tụ bù hoạt động bình thường', '电容补偿装置运行正常'),
      isoPf_('Không mùi khét, tiếng kêu lạ, phóng điện', '无焦味、异响、放电'),
      isoPf_('Quạt thông gió / điều hòa phòng hoạt động', '通风风扇/空调运行正常'),
      isoPf_('Phòng khô, không dột, không để đồ', '室内干燥、无漏水、无堆放杂物'),
      isoPf_('Cửa tủ đóng; biển báo, dụng cụ an toàn đủ', '柜门关闭；警示牌、安全工器具齐全')
    ] },
  { key: 'HN-03', form_code: '', frequency: 'DAY',
    name_vi: 'Máy nén khí – kiểm tra hằng ngày', name_zh: '空压机–每日点检',
    note_vi: 'Gán cho từng máy nén. Áp suất khí ra, nhiệt độ đầu nén là số đề xuất (máy nén trục vít có dầu): máy khác cài đặt / nhà sản xuất thì sửa ở Tiêu chuẩn riêng của máy. Máy sấy dùng mẫu máy sấy riêng.',
    note_zh: '分配给每台空压机。排气压力、机头温度为建议值（喷油螺杆空压机）：设定值/厂家要求不同的设备请在设备专用标准中修改。干燥机使用单独的干燥机模板。',
    items: [
      isoNum_('PRESS', 'Áp suất khí ra', '排气压力', 'bar', 'RANGE', 6, 8, { wlo: 6.3 }),
      isoNum_('TEMP', 'Nhiệt độ khí ra đầu nén', '机头排气温度', '°C', 'RANGE', 70, 100, { whi: 95 }),
      dailyLevel_('Mức dầu', '油位'),
      isoPf_('Không báo lỗi, không báo thay lọc', '无故障报警、无更换滤芯提示'),
      isoPf_('Van xả nước ngưng hoạt động', '冷凝水排水阀工作正常'),
      isoPf_('Không rò rỉ dầu, khí', '无漏油、漏气'),
      isoPf_('Không ồn, rung bất thường', '无异常噪声、振动'),
      isoPf_('Két làm mát, lọc gió sạch', '冷却器、空气滤清器清洁'),
      isoNum_('TEMP', 'Nhiệt độ phòng máy', '机房温度', '°C', 'MAX', null, 40, { whi: 37 }),
      dailyFree_('OTHER', 'Số giờ chạy', '运行小时', 'h', DAILY_LOG_)
    ] },
  { key: 'HN-04', form_code: '', frequency: 'DAY',
    name_vi: 'Máy sấy lạnh – kiểm tra hằng ngày', name_zh: '冷冻式干燥机–每日点检',
    note_vi: 'Gán cho từng máy sấy lạnh (khai trong M&E là thiết bị riêng).', note_zh: '分配给每台冷冻式干燥机（在M&E中单独登记）。',
    items: [
      isoNum_('TEMP', 'Điểm sương áp suất', '压力露点', '°C', 'MAX', null, 10, { whi: 7 }),
      isoPf_('Đồng hồ gas trong vùng xanh', '冷媒压力表在绿区'),
      isoPf_('Xả nước ngưng tự động hoạt động', '自动排水工作正常'),
      isoPf_('Dàn ngưng sạch, quạt chạy', '冷凝器清洁、风扇运转'),
      isoPf_('Không báo lỗi', '无故障报警'),
      isoPf_('Không rò rỉ khí, dầu', '无漏气、漏油')
    ] },
  { key: 'HN-05', form_code: '', frequency: 'DAY',
    name_vi: 'Máy sấy hấp thụ – kiểm tra hằng ngày', name_zh: '吸附式干燥机–每日点检',
    note_vi: 'Điểm sương ≤ −40 °C theo cấp máy (máy cấp −70 °C: sửa ở Tiêu chuẩn riêng của máy). Áp suất tháp làm việc 6 – 8 bar (bằng áp đường ống); khác thì sửa theo nhà sản xuất.',
    note_zh: '露点≤−40℃，按设备等级（−70℃等级的设备：在设备专用标准中修改）。工作塔压力6–8 bar（与管网压力相同）；不同时按厂家要求修改。',
    items: [
      isoNum_('TEMP', 'Điểm sương áp suất', '压力露点', '°C', 'MAX', null, -40),
      isoNum_('PRESS', 'Áp suất tháp làm việc', '工作塔压力', 'bar', 'RANGE', 6, 8),
      isoPf_('Tháp tái sinh xả về gần 0 bar', '再生塔泄压至接近0 bar'),
      isoPf_('Chuyển tháp đúng chu kỳ', '切换塔按周期动作'),
      isoPf_('Chỉ thị độ ẩm ở màu khô', '湿度指示器显示干燥色'),
      isoPf_('Ống tiêu âm không ra bụi hạt hút ẩm', '消音器无吸附剂粉尘排出'),
      isoPf_('Lọc trước/sau không báo chênh áp, đã xả nước', '前置/后置过滤器无压差报警，已排水'),
      isoPf_('Không báo lỗi, không rò rỉ khí', '无故障报警、无漏气')
    ] },
  { key: 'HN-06', form_code: '', frequency: 'DAY',
    name_vi: 'Chiller – kiểm tra hằng ngày', name_zh: '冷水机组–每日点检',
    note_vi: 'Gán cho từng chiller. Giải nhiệt gió: bỏ hai mục nước giải nhiệt; giải nhiệt nước: bỏ mục dàn ngưng (Tiêu chuẩn riêng). Áp suất môi chất: đặt theo loại gas từng máy. Dòng máy nén tính % tải; máy hiện A thì đặt riêng.',
    note_zh: '分配给每台冷水机组。风冷：取消两项冷却水项目；水冷：取消冷凝器项目（设备专用标准）。冷媒压力：按各机冷媒类型设定。压缩机电流按负载%；显示A的设备请单独设定。',
    items: [
      isoNum_('TEMP', 'Nhiệt độ nước lạnh vào', '冷冻水进水温度', '°C', 'RANGE', 10, 13),
      isoNum_('TEMP', 'Nhiệt độ nước lạnh ra', '冷冻水出水温度', '°C', 'RANGE', 6, 8),
      isoNum_('TEMP', 'Nhiệt độ nước giải nhiệt vào (nếu có)', '冷却水进水温度（如有）', '°C', 'MAX', null, 32, DAILY_OPT_),
      isoNum_('TEMP', 'Nhiệt độ nước giải nhiệt ra (nếu có)', '冷却水出水温度（如有）', '°C', 'MAX', null, 37, DAILY_OPT_),
      dailyFree_('PRESS', 'Áp suất hút môi chất', '冷媒吸气压力', 'bar', ['Theo nhà sản xuất (theo loại gas)', '按厂家要求（按冷媒类型）'], { need: true }),
      dailyFree_('PRESS', 'Áp suất đẩy môi chất', '冷媒排气压力', 'bar', ['Theo nhà sản xuất (theo loại gas)', '按厂家要求（按冷媒类型）'], { need: true }),
      isoNum_('ELEC', 'Dòng điện máy nén', '压缩机电流', '%', 'MAX', null, 100, { whi: 95 }),
      dailyLevel_('Mức dầu máy nén', '压缩机油位'),
      isoPf_('Không báo lỗi', '无故障报警'),
      isoPf_('Không ồn, rung bất thường', '无异常噪声、振动'),
      isoPf_('Không rò rỉ nước, dầu, gas', '无漏水、漏油、漏冷媒'),
      isoPf_('Dàn ngưng sạch, quạt chạy đủ (nếu có)', '冷凝器清洁、风扇全部运转（如有）', '', '', false)
    ] },
  { key: 'HN-07', form_code: '', frequency: 'DAY',
    name_vi: 'Hệ bơm chiller – kiểm tra hằng ngày (từng bơm)', name_zh: '冷水系统水泵–每日点检（每台泵）',
    note_vi: 'Gán cho từng bơm (mỗi bơm một thiết bị trong M&E). Áp suất hút/đẩy, dòng động cơ: đặt ở Tiêu chuẩn riêng theo thiết kế và nhãn bơm. Bơm không có biến tần / không cấp cho tháp: bỏ mục đó.',
    note_zh: '分配给每台水泵（在M&E中每台泵登记为一台设备）。吸入/排出压力、电机电流：按设计及水泵铭牌在设备专用标准中设定。无变频器/不供冷却塔的泵：取消该项目。',
    items: [
      isoPf_('Bơm chạy; bơm dự phòng ở AUTO', '水泵运行；备用泵处于AUTO'),
      dailyFree_('PRESS', 'Áp suất hút', '吸入压力', 'bar', DAILY_DESIGN_, { need: true }),
      dailyFree_('PRESS', 'Áp suất đẩy', '排出压力', 'bar', DAILY_DESIGN_, { need: true }),
      dailyFree_('ELEC', 'Dòng điện động cơ', '电机电流', 'A', ['≤ định mức trên nhãn động cơ', '≤电机铭牌额定值'], { need: true }),
      isoPf_('Không rò rỉ phớt, mặt bích', '机封、法兰无泄漏'),
      isoPf_('Không ồn, rung, nóng ổ bi bất thường', '无异常噪声、振动、轴承发热'),
      isoPf_('Biến tần không báo lỗi (nếu có)', '变频器无故障报警（如有）', '', '', false),
      isoPf_('Áp suất / mức nước bình giãn nở đạt', '膨胀罐压力/水位正常'),
      isoPf_('Tháp giải nhiệt: mức nước bể, quạt, phao châm nước (nếu có)', '冷却塔：水池水位、风机、补水浮球阀（如有）', '', '', false)
    ] }
];

// ===== 29_purge.js =====
/* 29_purge: xóa hẳn mẫu checksheet (d1.5).
 * - Mẫu chưa có dữ liệu kiểm (lượt kiểm, bất thường, lý do bỏ sót): Trưởng bộ phận / Quản trị xóa được (PIN).
 * - Mẫu đã có dữ liệu kiểm: chỉ owner; gõ chữ XÓA; số đếm phải khớp lúc xem trước (PIN).
 * Xóa dòng thật trong Sheet: mẫu, mọi phiên bản hạng mục, gán máy, lượt kiểm, bất thường, lý do bỏ sót, dòng ảnh
 * (tệp ảnh trên Drive chuyển vào thùng rác). Chỉ xóa theo template_id nên mẫu khác không bị đụng.
 * Mã MS không cấp lại: bộ đếm code_seq.MS chỉ tăng. Điện thoại tự tải lại dữ liệu (settings_rev đổi như khi đổi cài đặt)
 * nên bỏ mẫu đã xóa mà không phải đăng nhập lại — cả app bản cũ cũng vậy. */

var PURGE_MAX_ = 30;
var PURGE_COUNT_KEYS_ = ['runs', 'abnormals', 'missed', 'documents'];

function purgeIds_(p) {
  var ids = Array.isArray(p.template_ids) ? p.template_ids.map(trimStr_) : [];
  var errs = [];
  if (!ids.length || ids.length > PURGE_MAX_) errs.push(fieldError_('template_ids', 'REQUIRED'));
  ids.forEach(function (id, i) { if (!isUuidV4_(id) || ids.indexOf(id) !== i) errs.push(fieldError_('template_ids.' + i, 'ID_INVALID')); });
  if (errs.length) throw validationError_(errs);
  return ids;
}

/**
 * Đếm những gì sẽ bị xóa theo từng mẫu (đọc thẳng Sheet, chỉ vài cột). Mẫu không có trong Sheet → NOT_FOUND.
 * Trả {list: [{template_id, template_code, …số đếm, has_history}], runIds: [], files: [drive id]}
 */
function purgeScan_(ids) {
  var by = {};
  readRows_('Templates').forEach(function (t) {
    if (ids.indexOf(t.template_id) < 0) return;
    by[t.template_id] = {
      template_id: t.template_id, template_code: t.template_code, name_vi: t.name_vi, name_zh: t.name_zh, form_code: t.form_code || '',
      active: !!t.active, revision: Number(t.revision) || 1, items: 0, assignments: 0, assignments_active: 0, runs: 0, abnormals: 0,
      abnormals_open: 0, missed: 0, documents: 0, first_date: '', last_date: ''
    };
  });
  var missing = ids.filter(function (id) { return !by[id]; });
  if (missing.length) throw apiError_('NOT_FOUND', { template_ids: missing });
  var span = function (o, d) {
    d = String(d || '').slice(0, 10);
    if (!d) return;
    if (!o.first_date || d < o.first_date) o.first_date = d;
    if (!o.last_date || d > o.last_date) o.last_date = d;
  };
  readCols_('TemplateItems', ['template_id']).forEach(function (r) { if (by[r.template_id]) by[r.template_id].items++; });
  readCols_('Assignments', ['template_id', 'active']).forEach(function (r) {
    var o = by[r.template_id];
    if (!o) return;
    o.assignments++;
    if (r.active) o.assignments_active++;
  });
  var runOf = {};
  readCols_('Runs', ['template_id', 'work_date']).forEach(function (r) {
    var o = by[r.template_id];
    if (!o) return;
    o.runs++;
    runOf[r.run_id] = o;
    span(o, r.work_date);
  });
  readCols_('Abnormals', ['template_id', 'status', 'run_id']).forEach(function (r) {
    var o = by[r.template_id];
    if (!o) return;
    o.abnormals++;
    if (r.status === 'OPEN') o.abnormals_open++;
  });
  readCols_('MissedReasons', ['template_id', 'work_date']).forEach(function (r) {
    var o = by[r.template_id];
    if (!o) return;
    o.missed++;
    span(o, r.work_date);
  });
  var files = [];
  readCols_('Documents', ['parent_run_id', 'drive_file_id', 'thumb_drive_file_id']).forEach(function (d) {
    var o = runOf[d.parent_run_id];
    if (!o) return;
    o.documents++;
    if (d.drive_file_id) files.push(d.drive_file_id);
    if (d.thumb_drive_file_id) files.push(d.thumb_drive_file_id);
  });
  var list = ids.map(function (id) {
    var o = by[id];
    o.has_history = o.runs + o.abnormals + o.missed + o.documents > 0;
    return o;
  });
  return { list: list, runIds: Object.keys(runOf), files: files };
}

/** "XÓA", "xoa", "Xóa" … đều được */
function purgeConfirmOk_(s) {
  var t = String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'D').trim().toUpperCase();
  return t === 'XOA';
}

/** template.purgeInfo {template_ids} (C3): xem trước số dòng sẽ bị xóa, ai được xóa, lần sao lưu gần nhất */
function templatePurgeInfo_(ctx) {
  var ids = purgeIds_(ctx.req.payload || {});
  var scan = purgeScan_(ids);
  var st = readState_();
  return {
    templates: scan.list, is_owner: levelAllows_(ctx.user, { level: 'O' }),
    last_backup_at: stateGet_(st, 'last_backup_at', ''), last_backup_status: stateGet_(st, 'last_backup_status', '')
  };
}

/**
 * template.purge {template_ids, confirm_text?, expect: {template_id: {runs, abnormals, missed, documents}}} (C3, PIN)
 * Mẫu có dữ liệu kiểm: chỉ owner, confirm_text = XÓA, expect phải khớp số đếm hiện tại (có người vừa kiểm thêm → xem lại).
 */
function templatePurge_(ctx) {
  var p = ctx.req.payload || {};
  var ids = purgeIds_(p);
  var isOwner = levelAllows_(ctx.user, { level: 'O' });
  var expect = p.expect && typeof p.expect === 'object' ? p.expect : {};
  var files = [];
  var res = executeWrite_(ctx, {
    entity_type: 'TEMPLATE', entity_id: ids.length === 1 ? ids[0] : '',
    build: function (st) {
      var scan = purgeScan_(ids);
      var hist = scan.list.filter(function (o) { return o.has_history; });
      if (hist.length && !isOwner) {
        throw apiError_('VALIDATION_ERROR', { templates: scan.list }, hist.map(function (o) { return fieldError_('template_ids.' + ids.indexOf(o.template_id), 'PURGE_OWNER_ONLY'); }));
      }
      if (hist.length && !purgeConfirmOk_(p.confirm_text)) throw validationError_([fieldError_('confirm_text', 'CONFIRM_TEXT')]);
      var changed = scan.list.filter(function (o) {
        var e = expect[o.template_id] || {};
        return PURGE_COUNT_KEYS_.some(function (k) { return Number(e[k] || 0) !== o[k]; });
      });
      if (changed.length) {
        throw apiError_('VALIDATION_ERROR', { templates: scan.list }, changed.map(function (o) { return fieldError_('template_ids.' + ids.indexOf(o.template_id), 'PURGE_COUNTS_CHANGED'); }));
      }
      files = scan.files;
      var tot = { templates: ids.length, items: 0, assignments: 0, runs: 0, abnormals: 0, missed: 0, documents: 0 };
      scan.list.forEach(function (o) { Object.keys(tot).forEach(function (k) { if (k !== 'templates') tot[k] += o[k]; }); });
      var writes = ['Documents'].map(function (s) { return { sheet: s, mode: 'delete', col: 'parent_run_id', values: scan.runIds }; })
        .filter(function (w) { return w.values.length; })
        .concat(['Abnormals', 'MissedReasons', 'Runs', 'Assignments', 'TemplateItems', 'Templates'].map(function (s) {
          return { sheet: s, mode: 'delete', col: 'template_id', values: ids };
        }));
      var rev = Number(stateGet_(st, 'sync_revision', 0)) + 1;
      return {
        writes: writes,
        // App mọi máy thấy data_rev đổi (d1.24; bản cũ: settings_rev) → tải lại toàn bộ dữ liệu → bỏ mẫu đã xóa, không phải đăng nhập lại
        state: { settings_rev: ['INT', rev], data_rev: ['INT', Number(stateGet_(st, 'data_rev', 0)) + 1] },
        result: { purged: scan.list.map(function (o) { return { template_id: o.template_id, template_code: o.template_code }; }), counts: tot },
        audit: {
          entity_type: 'TEMPLATE', entity_id: ids.length === 1 ? ids[0] : '', reason: 'PURGE',
          before_json: { templates: scan.list.map(function (o) { return { c: o.template_code, n: String(o.name_vi || o.name_zh || '').slice(0, 40), runs: o.runs, abn: o.abnormals, missed: o.missed, docs: o.documents, asg: o.assignments, items: o.items }; }) },
          after_json: { purged: ids.length, counts: tot }
        }
      };
    }
  });
  // Tệp ảnh trên Drive: ngoài khóa ghi, vào thùng rác (còn lấy lại được 30 ngày); quá giờ thì để lại, không ảnh hưởng app
  if (res && res.code === 'OK' && files.length && res.data) {
    var t0 = Date.now(), n = 0;
    for (var i = 0; i < files.length && Date.now() - t0 < 25000; i++) {
      try { DriveApp.getFileById(files[i]).setTrashed(true); n++; } catch (e) { /* tệp đã mất: bỏ qua */ }
    }
    res.data.files_trashed = n;
  }
  return res;
}

// ===== 30_cleanup.js =====
/* 30_cleanup: dọn dữ liệu kỹ thuật cũ để bảng tính không phình mãi (chạy trong runBackgroundJobs, tối đa 1 lần/ngày).
 * - Sessions: phiên đã hết hạn hoặc bị thu hồi quá 30 ngày (phiên còn hiệu lực không đụng).
 * - AuthAttempts: lần đăng nhập cũ hơn auth_attempts_retention_days (Cấu hình, mặc định 90 ngày).
 * - Operations: thao tác đã ghi xong (COMMITTED) quá 90 ngày — chỉ dùng để chống ghi trùng khi app gửi lại; thao tác chưa xong giữ nguyên.
 * Không xóa AuditLogs (nhật ký thao tác là hồ sơ) và không xóa dữ liệu nghiệp vụ. Xóa dưới khóa ghi, mỗi bảng tối đa CLEANUP_MAX_ROWS_ dòng/lần. */

var CLEANUP_SESSION_DAYS_ = 30;
var CLEANUP_OPS_DAYS_ = 90;
var CLEANUP_MAX_ROWS_ = 20000;
var CLEANUP_EVERY_MS_ = 20 * 3600000;

/** Dọn; force = chạy ngay (bỏ qua mốc 1 lần/ngày). Trả số dòng đã xóa mỗi bảng hoặc null khi chưa tới lượt */
function cleanupOld_(force) {
  var nowMs = now_().getTime();
  var day = 86400000;
  var ms = function (v) { var t = parseTime_(v); return t ? t.getTime() : 0; };
  var ids = function (name, cols, pred) {
    var key = sheetSchema_(name).key;
    return readCols_(name, cols).filter(pred).slice(0, CLEANUP_MAX_ROWS_).map(function (r) { return r[key]; });
  };
  return withWriteLock_(function () {
    var st = readState_();
    var last = ms(stateGet_(st, 'last_cleanup_at', ''));
    if (!force && last && nowMs - last < CLEANUP_EVERY_MS_) return null;
    var sCut = nowMs - CLEANUP_SESSION_DAYS_ * day;
    var aCut = nowMs - Math.max(7, Number(setting_('auth_attempts_retention_days') || 90)) * day;
    var oCut = nowMs - CLEANUP_OPS_DAYS_ * day;
    var out = {
      sessions: deleteWhere_('Sessions', 'session_id', ids('Sessions', ['expires_at', 'revoked_at'], function (r) {
        var e = ms(r.expires_at), v = ms(r.revoked_at);
        return (v && v < sCut) || (e && e < sCut);
      })),
      auth_attempts: deleteWhere_('AuthAttempts', 'attempt_id', ids('AuthAttempts', ['occurred_at'], function (r) {
        var t = ms(r.occurred_at);
        return t && t < aCut;
      })),
      operations: deleteWhere_('Operations', 'operation_id', ids('Operations', ['state', 'received_at'], function (r) {
        var t = ms(r.received_at);
        return r.state === 'COMMITTED' && t && t < oCut;
      }))
    };
    stateWrite_(st, { last_cleanup_at: ['DATETIME', isoVN_(now_())], last_cleanup_counts: ['STRING', JSON.stringify(out)] }, SYSTEM_USER);
    return out;
  });
}

/** Thao tác đứt giữa chừng quá 1 giờ (OP_STALE_MS_) mà điện thoại không gửi lại; mỗi lượt trigger tối đa OP_STALE_MAX_ thao tác, mới nhất trước
 * (dòng kẹt từ trước d1.47 không ghi nốt được, không để chiếm hết lượt) */
var OP_STALE_MS_ = 3600000;
var OP_STALE_MAX_ = 20;

/**
 * Google lỗi giữa lượt ghi rồi điện thoại gửi nó không mở lại (mất máy, xóa app): các dòng đã ghi nằm trong bảng mà máy khác không bao giờ
 * nhận, phần còn lại (bất thường…) không có. Trigger làm thay lần gửi lại đó (resumePrepared_): đã ghi một phần → ghi nốt; chưa ghi dòng
 * nào → bỏ dòng dở, không tự ghi thay (điện thoại gửi lại sau này vẫn lưu bình thường). Trả số thao tác đã xong.
 */
function resumeStaleOps_() {
  var cut = now_().getTime() - OP_STALE_MS_, n = 0;
  readCols_('Operations', ['state', 'received_at']).filter(function (r) {
    var t = parseTime_(r.received_at);
    return r.state === 'PREPARED' && t && t.getTime() < cut;
  }).reverse().slice(0, OP_STALE_MAX_).forEach(function (r) {
    try {
      withWriteLock_(function () {
        var ex = findOne_('Operations', 'operation_id', r.operation_id);
        if (!ex || ex.state !== 'PREPARED') return;
        resumePrepared_({ user: { user_id: ex.user_id } }, ex);
        n++;
      });
    } catch (e) { console.warn('resumeStaleOps_ ' + r.operation_id + ' ' + (e && e.apiCode || e && e.message || e)); }
  });
  return n;
}

/** Chạy tay từ trình soạn: dọn ngay và in số dòng đã xóa */
function adminCleanupNow() {
  dbReset_();
  log_('Đã dọn dữ liệu cũ: ' + JSON.stringify(cleanupOld_(true)));
}

/**
 * Lượt kiểm lưu trước d1.6 bị tính "Kiểm dở" chỉ vì mục không bắt buộc để trống: tính lại theo mục bắt buộc của đúng phiên bản mẫu
 * (Xong = có ít nhất một mục đã nhập và mọi mục bắt buộc đã nhập). Chỉ đổi status (không đổi record_version, không đụng nội dung);
 * tăng sync_revision để điện thoại nhận trạng thái mới. Ghi theo khúc 50 lượt để không giữ khóa ghi lâu. Trả số lượt đã đổi.
 */
function recomputePartialRuns_() {
  var runs = readRowsWhere_('Runs', ['status'], function (r) { return r.status === 'PARTIAL'; });
  if (!runs.length) return 0;
  var req = {};
  readRows_('TemplateItems').forEach(function (t) { req[t.template_id + '|' + Number(t.revision) + '|' + t.item_key] = t.required !== false; });
  var writes = [];
  runs.forEach(function (r) {
    if (r.archived_at) return;
    var filled = 0, missingReq = 0;
    (r.results_json || []).forEach(function (x) {
      var isReq = req[r.template_id + '|' + Number(r.template_revision) + '|' + x.item_key];
      if (!x.result || x.result === 'EMPTY') { if (isReq !== false) missingReq++; } else filled++;
    });
    if (filled > 0 && !missingReq) writes.push({ sheet: 'Runs', mode: 'update', partial: true, row: { run_id: r.run_id, status: 'DONE' } });
  });
  for (var i = 0; i < writes.length; i += 50) {
    systemWrite_(writes.slice(i, i + 50), { action: 'run.recomputeStatus', entity_type: 'RUN', after_json: { done: Math.min(50, writes.length - i) } });
  }
  return writes.length;
}

/** Một lần sau khi lên d1.6 (runBackgroundJobs gọi): tính lại các lượt "Kiểm dở" cũ */
function recomputePartialRunsOnce_() {
  if (stateGet_(readState_(), 'runs_status_v2', false)) return null;
  var n = recomputePartialRuns_();
  withWriteLock_(function () { var st = readState_(); stateWrite_(st, { runs_status_v2: ['BOOL', true] }, SYSTEM_USER); });
  return n;
}

/** Chạy tay từ trình soạn: tính lại ngay các lượt "Kiểm dở" */
function adminRecomputeRunStatus() {
  dbReset_();
  log_('Đã tính lại trạng thái: ' + recomputePartialRuns_() + ' lượt kiểm chuyển sang Xong.');
}

// ===== 31_meters.js =====
/* 31_meters: Điện nước (d1.7, chuyển từ M&E) — đồng hồ (meter.edit), chỉ số (reading.create chạy được từ hàng chờ offline,
 * reading.edit sửa/hủy). Chép ý từ M&E d4.44 (30_utilities.js), viết lại theo lõi Checksheet: cấp 2/3/4, khu vực phụ trách, executeWrite_.
 * Đồng hồ → giai đoạn (giai đoạn 1 mở khi thêm đồng hồ; thay/đặt lại/đổi hệ số mở giai đoạn mới — 33_meter_events.js) → chỉ số lũy kế ghi giờ
 * đọc thực tế. Chỉ số nhỏ hơn số trước trong cùng giai đoạn → NEEDS_REVIEW "Cần xem lại" (lưu, không chặn, không dùng để tính).
 * Tính bằng số nguyên phần nghìn (không lệch số lẻ). Chốt kỳ B1 ở 32_meter_period.js. */

var METER_VALUE_MAX_ = 1e12;
var MULTIPLIER_MAX_ = 100000;
var READING_KIND_ORDER_ = { SEGMENT_CLOSING: 0, SEGMENT_OPENING: 1, REGULAR: 2 };
var METER_TIME_RE_ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/* ---------------- Sẵn sàng, số, thời điểm ---------------- */

/** Máy chủ đã chạy migrateSchema có sheet điện nước (schema ≥ 1.1.0) */
function meterReady_(st) {
  try {
    var v = st ? stateGet_(st, 'schema_version', '') : sysStateCached_().schema_version;
    return cmpVersion_(v || '0', METER_SCHEMA_) >= 0;
  } catch (e) { return false; }
}

function assertMeterReady_() {
  if (!meterReady_()) throw validationError_([fieldError_('meter_id', 'MIGRATE_REQUIRED')]);
}

/** Số không âm, tối đa 3 chữ số lẻ (giữ đúng số lẻ đã nhập); null nếu sai */
function meterNum_(v, max) {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null;
  var n = Number(v);
  if (!isFinite(n) || n < 0 || n >= (max || METER_VALUE_MAX_)) return null;
  if (Math.abs(Math.round(n * 1000) - n * 1000) > 1e-6 * Math.max(1, Math.abs(n * 1000))) return null;
  return Math.round(n * 1000) / 1000;
}

function milli_(v) { return Math.round(Number(v) * 1000); }

/** (cuối − đầu) × hệ số, tính bằng số nguyên theo phần nghìn; trả số đã đổi lại đơn vị */
function segUse_(startV, endV, mult) {
  var d = milli_(endV) - milli_(startV), m = milli_(mult);
  var p = d * m;
  var outMilli = Math.abs(p) < 9e15 ? Math.round(p / 1000) : Number((BigInt(d) * BigInt(m) + BigInt(500)) / BigInt(1000));
  return outMilli / 1000;
}

function tms_(s) { var t = parseTime_(s); return t ? t.getTime() : null; }

/** Thời điểm chuẩn giờ Việt Nam (+07:00) */
function normTime_(s) { return s ? isoVN_(parseTime_(s)) : ''; }

/** Kiểm một trường thời điểm: phải có múi giờ, không ở tương lai (cho sớm 5 phút vì đồng hồ điện thoại lệch) */
function checkTimeField_(p, f, errs) {
  if (p[f] === undefined || p[f] === null || p[f] === '') return;
  var s = String(p[f]);
  var t = METER_TIME_RE_.test(s) ? tms_(s) : null;
  if (t === null) { errs.push(fieldError_(f, 'INVALID_VALUE')); return; }
  if (t > nowEffMs_() + 5 * 60000) errs.push(fieldError_(f, 'READING_FUTURE'));
}

/* ---------------- Đọc dữ liệu đồng hồ ---------------- */

function meterOrThrow_(id) {
  if (!isUuidV4_(id)) throw validationError_([fieldError_('meter_id', 'ID_INVALID')]);
  var m = findOne_('Meters', 'meter_id', id);
  if (!m || m.archived_at) throw apiError_('NOT_FOUND');
  return m;
}

/** Giai đoạn của đồng hồ, sắp theo thứ tự */
function meterSegments_(meterId, all) {
  return (all || findAll_('MeterSegments', 'meter_id', meterId)).filter(function (s) { return s.meter_id === meterId && !s.archived_at; })
    .sort(function (a, b) { return Number(a.seq_no) - Number(b.seq_no); });
}

/**
 * Giai đoạn đầu bắt đầu đúng lúc của mốc gốc (d1.51). Đồng hồ thêm không kèm số mở có start_at = lúc thêm; lần đọc đầu muộn hơn thì chỉ số,
 * sự kiện nằm giữa hai lúc đó phải coi là trước mốc gốc. Trả danh sách mới khi khác (không đổi dòng đọc từ bảng).
 */
function segsFromBaseline_(segs, all) {
  var ob = baselineReading_(all, segs[0]);
  if (!ob || ob.event_id || tms_(ob.measured_at) === tms_(segs[0].start_at)) return segs;
  return [Object.assign({}, segs[0], { start_at: ob.measured_at })].concat(segs.slice(1));
}

/** Giai đoạn chứa thời điểm ms: [start_at, end_at); null nếu trước giai đoạn đầu */
function segmentAt_(segs, ms) {
  for (var i = segs.length - 1; i >= 0; i--) {
    var s = segs[i];
    var st = tms_(s.start_at);
    if (st === null || ms >= st) {
      var en = tms_(s.end_at);
      if (en !== null && ms >= en) return null;
      return s;
    }
  }
  return null;
}

/** Thứ tự chọn số chốt: lúc đọc → giai đoạn cũ trước → chốt trước mở → lúc ghi */
function readingCmp_(segSeq) {
  return function (a, b) {
    return (tms_(a.measured_at) - tms_(b.measured_at)) || ((segSeq[a.meter_segment_id] || 0) - (segSeq[b.meter_segment_id] || 0)) ||
      ((READING_KIND_ORDER_[a.reading_kind] === undefined ? 2 : READING_KIND_ORDER_[a.reading_kind]) -
       (READING_KIND_ORDER_[b.reading_kind] === undefined ? 2 : READING_KIND_ORDER_[b.reading_kind])) ||
      String(a.created_at).localeCompare(String(b.created_at));
  };
}

function isBoundKind_(k) { return k === 'SEGMENT_OPENING' || k === 'SEGMENT_CLOSING'; }

/**
 * Trạng thái VALID/NEEDS_REVIEW của các lần đọc thường trong một giai đoạn (bỏ VOID). Xét theo thứ tự ghi (lần ghi trước được giữ):
 * một lần đọc hợp lệ khi không nhỏ hơn lần hợp lệ liền trước và không lớn hơn lần hợp lệ liền sau (theo lúc đọc).
 * Số mở/chốt của giai đoạn luôn hợp lệ. Số đọc thật xét trước, số ước lượng xét sau (d1.51: số thật trái với số ước lượng đã ghi thì số
 * ước lượng thành "cần xem lại"). untilMs: chỉ số trước mốc này thuộc tháng đã chốt → giữ nguyên trạng thái. Trả {reading_id: status}.
 */
function segmentStatuses_(rows, untilMs) {
  var valid = [];
  var out = {};
  var put = function (r) {
    var t = tms_(r.measured_at);
    var i = 0;
    while (i < valid.length && tms_(valid[i].measured_at) <= t) i++;
    valid.splice(i, 0, r);
  };
  var live = rows.filter(function (r) { return r.status !== 'VOID'; });
  live.filter(function (r) { return isBoundKind_(r.reading_kind); }).forEach(function (r) { out[r.reading_id] = 'VALID'; put(r); });
  var fixed = function (r) { return !!untilMs && tms_(r.measured_at) < untilMs; };
  var rest = live.filter(function (r) { return !isBoundKind_(r.reading_kind); });
  rest.filter(fixed).forEach(function (r) { out[r.reading_id] = r.status; if (r.status === 'VALID') put(r); });
  rest.filter(function (r) { return !fixed(r); })
    .sort(function (a, b) { return (isEstReading_(a) - isEstReading_(b)) || String(a.created_at).localeCompare(String(b.created_at)) || (tms_(a.measured_at) - tms_(b.measured_at)); })
    .forEach(function (r) {
      var t = tms_(r.measured_at), v = milli_(r.cumulative_value);
      var prev = null, next = null;
      valid.forEach(function (x) {
        var tx = tms_(x.measured_at);
        if (tx <= t) prev = x; else if (!next) next = x;
      });
      var ok = (!prev || v >= milli_(prev.cumulative_value)) && (!next || v <= milli_(next.cumulative_value));
      out[r.reading_id] = ok ? 'VALID' : 'NEEDS_REVIEW';
      if (ok) put(r);
    });
  return out;
}

/**
 * Tính lại trạng thái các lần đọc của những giai đoạn bị ảnh hưởng; đẩy dòng đổi trạng thái vào writes.
 * rowsBySeg: {segment_id: [chỉ số sau khi đã áp thay đổi]}; skip: {reading_id: row} đã có trong writes (đặt trạng thái lên chính row đó);
 * untilMs: meterLockedUntil_ của đồng hồ (chỉ số của tháng đã chốt giữ nguyên trạng thái)
 */
function recheckSegments_(ctx, rowsBySeg, writes, skip, untilMs) {
  var changed = [];
  Object.keys(rowsBySeg).forEach(function (sid) {
    var st = segmentStatuses_(rowsBySeg[sid], untilMs);
    rowsBySeg[sid].forEach(function (r) {
      if (r.status === 'VOID' || !st[r.reading_id]) return;
      if (skip && skip[r.reading_id]) { skip[r.reading_id].status = st[r.reading_id]; return; }
      if (r.status === st[r.reading_id]) return;
      var r2 = clone_(r); delete r2.__row;
      r2.status = st[r.reading_id];
      cUpdate_(ctx, r2);
      writes.push({ sheet: 'MeterReadings', mode: 'update', row: r2 });
      changed.push(r2.reading_id);
    });
  });
  return changed;
}

/* ---------------- Đồng hồ (meter.edit) ---------------- */

function checkMeterFields_(p, errs) {
  if (p.utility_type !== undefined && UTILITY_TYPES_.indexOf(p.utility_type) < 0) errs.push(fieldError_('utility_type', p.utility_type ? 'INVALID_VALUE' : 'REQUIRED'));
  if (p.multiplier !== undefined && p.multiplier !== '' && p.multiplier !== null) {
    var mu = meterNum_(p.multiplier, MULTIPLIER_MAX_);
    if (mu === null || mu === 0) errs.push(fieldError_('multiplier', 'INVALID_VALUE'));
  }
  if (p.read_freq !== undefined && METER_READ_FREQS_.indexOf(p.read_freq) < 0) errs.push(fieldError_('read_freq', 'INVALID_VALUE'));
  if (p.parent_meter_id !== undefined && p.parent_meter_id !== '' && p.parent_meter_id !== null && !isUuidV4_(p.parent_meter_id)) errs.push(fieldError_('parent_meter_id', 'ID_INVALID'));
  if (p.area_id !== undefined && String(p.area_id || '').length > 80) errs.push(fieldError_('area_id', 'INVALID_VALUE'));
  if (p.meter_code !== undefined && trimStr_(p.meter_code) && !MANUAL_CODE_RE_.test(trimStr_(p.meter_code).toUpperCase())) errs.push(fieldError_('meter_code', 'CODE_INVALID'));
  if (p.serial !== undefined && String(p.serial).length > 80) errs.push(fieldError_('serial', 'INVALID_VALUE'));
  if (p.note !== undefined && String(p.note).length > 500) errs.push(fieldError_('note', 'INVALID_VALUE'));
  ['name_vi', 'name_zh', 'position_vi', 'position_zh'].forEach(function (f) { if (p[f] !== undefined && String(p[f] || '').length > 200) errs.push(fieldError_(f, 'INVALID_VALUE')); });
  if (p.opening_value !== undefined && p.opening_value !== '' && p.opening_value !== null && meterNum_(p.opening_value) === null) errs.push(fieldError_('opening_value', 'INVALID_VALUE'));
  if (p.active !== undefined && typeof p.active !== 'boolean') errs.push(fieldError_('active', 'INVALID_VALUE'));
  if (p.loss_tol_pct !== undefined && p.loss_tol_pct !== '' && p.loss_tol_pct !== null && lossTolNum_(p.loss_tol_pct) === null) errs.push(fieldError_('loss_tol_pct', 'INVALID_VALUE'));
  checkTimeField_(p, 'opening_at', errs);
}

/** Đồng hồ tổng: cùng loại, không phải chính nó, không tạo vòng (A → B → A). all: {meter_id: row} */
function assertMeterParent_(meterId, parentId, type, all, errs) {
  if (!parentId) return;
  if (parentId === meterId) { errs.push(fieldError_('parent_meter_id', 'METER_LOOP')); return; }
  var p = all[parentId];
  if (!p || p.archived_at) { errs.push(fieldError_('parent_meter_id', 'NOT_FOUND')); return; }
  if (p.utility_type !== type) { errs.push(fieldError_('parent_meter_id', 'METER_PARENT_TYPE')); return; }
  var seen = {}, cur = p;
  for (var i = 0; cur && i < 200; i++) {
    if (cur.meter_id === meterId) { errs.push(fieldError_('parent_meter_id', 'METER_LOOP')); return; }
    if (seen[cur.meter_id]) break;
    seen[cur.meter_id] = true;
    cur = all[cur.parent_meter_id];
  }
}

/** qr_key mới cho tem đồng hồ (không trùng đồng hồ, máy) */
function meterQrKey_() {
  for (var i = 0; i < 20; i++) {
    var k = newQrKey_();
    if (!findRowNums_('Meters', 'qr_key', k).length && !findRowNums_('Machines', 'qr_key', k).length) return k;
  }
  throw apiError_('SERVER_BUSY');
}

/**
 * meter.edit (cấp 3/4): thêm/sửa/ngừng đồng hồ. Thêm: expected_version 0; sửa: expected_version = record_version.
 * {meter_id, meter_code? (trống = máy chủ cấp DH-0001…), name_vi/zh, utility_type (khi thêm; không đổi sau đó), area_id?,
 *  parent_meter_id? (đồng hồ tổng cùng loại), serial?, multiplier? (hệ số nhân/biến dòng, mặc định 1), read_freq? (SHIFT/DAY/WEEK/MONTH,
 *  mặc định DAY), position_vi/zh?, note?, opening_value?, opening_at? (khi thêm: số mở giai đoạn đầu; không có thì lần đọc đầu là mốc gốc),
 *  active?, reason? (khi ngừng), loss_tol_pct? (d1.27: ngưỡng thất thoát riêng 0–50 % khi là đồng hồ tổng; '' = dùng ngưỡng chung)}
 * Khu vực phụ trách: người có khu vực chỉ thêm/sửa đồng hồ thuộc khu vực mình (đồng hồ không khu vực: chỉ người không gán khu vực).
 * Hệ số sửa được khi giai đoạn hiện tại chưa có chỉ số; có rồi thì phải ghi sự kiện đổi hệ số (Phiên 3).
 */
function meterEdit_(ctx) {
  assertMeterReady_();
  var p = ctx.req.payload || {};
  var add = Number(ctx.req.expected_version || 0) === 0;
  var errs = [];
  if (!isUuidV4_(p.meter_id)) throw validationError_([fieldError_('meter_id', 'ID_INVALID')]);
  var cur0 = add ? null : meterOrThrow_(p.meter_id);
  if (add) {
    requireOneLang_(errs, p, null, 'name');
    if (!p.utility_type) errs.push(fieldError_('utility_type', 'REQUIRED'));
  } else {
    if (p.name_vi !== undefined || p.name_zh !== undefined) requireOneLang_(errs, p, cur0, 'name');
    if (p.utility_type !== undefined && p.utility_type !== cur0.utility_type) errs.push(fieldError_('utility_type', 'METER_TYPE_FIXED'));
    if (p.opening_value !== undefined || p.opening_at !== undefined) errs.push(fieldError_('opening_value', 'INVALID_VALUE'));
  }
  checkMeterFields_(p, errs);
  // Ngưỡng thất thoát riêng (d1.27): cột Meters.loss_tol_pct chỉ có sau migrateSchema 1.6.0; ô trống = dùng ngưỡng chung
  var tolSet = p.loss_tol_pct !== undefined;
  var tolVal = tolSet ? lossTolNum_(p.loss_tol_pct) : null;
  if (tolSet && !balReady_()) {
    if (tolVal !== null) errs.push(fieldError_('loss_tol_pct', 'MIGRATE_REQUIRED'));
    tolSet = false;
  }
  if (!add && p.active === false && cur0.active !== false && !trimStr_(p.reason)) errs.push(fieldError_('reason', 'REQUIRED'));
  if (errs.length) throw validationError_(errs);
  if (cur0) assertMeterArea_(ctx, cur0);
  var newArea = p.area_id !== undefined ? trimStr_(p.area_id) : (cur0 ? String(cur0.area_id || '') : '');
  if (!areaAllowed_(ctx.user, newArea)) throw validationError_([fieldError_('area_id', 'AREA_FORBIDDEN')]);
  var trF = ['name', 'position'].filter(function (f) { return p[f + '_vi'] !== undefined || p[f + '_zh'] !== undefined; });
  var tr = trF.length ? applyTranslations_('Meters', trF, p, cur0) : null;
  return executeWrite_(ctx, {
    entity_type: 'METER', entity_id: p.meter_id,
    build: function (st) {
      var e2 = [];
      var su = {};
      var nowIso = isoVN_(now_());
      var writes = [];
      var row, before = null;
      if (add) {
        if (findRowNums_('Meters', 'meter_id', p.meter_id).length) throw validationError_([fieldError_('meter_id', 'ID_EXISTS')]);
      } else {
        row = meterOrThrow_(p.meter_id);
        assertVersion_(ctx, row, 'METER', 'Meters');
        before = clone_(row); delete before.__row;
        row = clone_(row); delete row.__row;
      }
      var type = add ? p.utility_type : row.utility_type;
      if (newArea && (add || newArea !== String(row.area_id || ''))) {
        var area = findOne_('Areas', 'area_id', newArea);
        if (!area || area.archived_at) e2.push(fieldError_('area_id', 'NOT_FOUND'));
        else if (area.active === false) e2.push(fieldError_('area_id', 'INVALID_VALUE'));
      }
      if (p.parent_meter_id) {
        var all = {};
        readRows_('Meters').forEach(function (m) { all[m.meter_id] = m; });
        assertMeterParent_(p.meter_id, p.parent_meter_id, type, all, e2);
      }
      var code = trimStr_(p.meter_code).toUpperCase();
      if (code && (add || code !== row.meter_code) && codeExists_('Meters', 'meter_code', code)) e2.push(fieldError_('meter_code', 'CODE_DUPLICATE'));
      if (e2.length) throw validationError_(e2);
      if (add) {
        var segId = uuid_();
        var mult = p.multiplier !== undefined && p.multiplier !== '' && p.multiplier !== null ? meterNum_(p.multiplier, MULTIPLIER_MAX_) : 1;
        var openAt = p.opening_at ? normTime_(p.opening_at) : nowIso;
        var hasOpen = p.opening_value !== undefined && p.opening_value !== '' && p.opening_value !== null;
        if (hasOpen) assertMeterOpen_(openAt, { meter_id: p.meter_id, area_id: newArea }, 'opening_at', meterLocks_());
        row = cNew_(ctx, {
          meter_id: p.meter_id, meter_code: code || allocCode_(st, su, 'METER'), name_vi: tr ? tr.values.name_vi : '', name_zh: tr ? tr.values.name_zh : '',
          utility_type: type, area_id: newArea, parent_meter_id: p.parent_meter_id || '', current_segment_id: segId,
          serial: trimStr_(p.serial), unit: UTILITY_UNIT_[type], multiplier: mult, read_freq: p.read_freq || METER_READ_FREQ_DEFAULT_,
          position_vi: tr && tr.values.position_vi !== undefined ? tr.values.position_vi : '',
          position_zh: tr && tr.values.position_zh !== undefined ? tr.values.position_zh : '',
          qr_key: meterQrKey_(), active: true, note: trimStr_(p.note), i18n_meta: tr ? tr.meta : {}
        });
        if (tolSet) row.loss_tol_pct = tolVal === null ? '' : tolVal;
        var seg = cNew_(ctx, {
          segment_id: segId, meter_id: p.meter_id, serial: row.serial, start_at: openAt, end_at: '', opening_value: hasOpen ? meterNum_(p.opening_value) : '',
          closing_value: '', multiplier: mult, event_id: '', status: 'ACTIVE', seq_no: 1
        });
        writes.push({ sheet: 'Meters', mode: 'insert', row: row });
        writes.push({ sheet: 'MeterSegments', mode: 'insert', row: seg });
        if (hasOpen) {
          writes.push({ sheet: 'MeterReadings', mode: 'insert', row: cNew_(ctx, {
            reading_id: uuid_(), meter_id: p.meter_id, meter_segment_id: segId, measured_at: openAt, cumulative_value: seg.opening_value,
            multiplier_at_reading: mult, reading_user_id: ctx.user.user_id, status: 'VALID', note_vi: '', note_zh: '', i18n_meta: {},
            reading_kind: 'SEGMENT_OPENING', event_id: '', edit_reason: '', void_reason: ''
          }) });
        }
      } else {
        if (code) row.meter_code = code;
        if (tr) {
          trF.forEach(function (f) { row[f + '_vi'] = tr.values[f + '_vi']; row[f + '_zh'] = tr.values[f + '_zh']; });
          row.i18n_meta = Object.assign({}, row.i18n_meta || {});
          trF.forEach(function (f) { if (tr.meta[f]) row.i18n_meta[f] = tr.meta[f]; else delete row.i18n_meta[f]; });
        }
        if (p.area_id !== undefined) {
          // Đổi khu vực (d1.47): mọi máy tải lại toàn bộ như khi máy đổi khu vực — người khu vực mới nhận cả giai đoạn, chỉ số cũ
          if (newArea !== String(row.area_id || '')) {
            su.data_rev = ['INT', Number(stateGet_(st, 'data_rev', 0)) + 1];
            writes = writes.concat(meterMoveWrites_([{ id: row.meter_id, from: String(row.area_id || ''), to: newArea }])); // tháng đã chốt vẫn khóa theo khu vực cũ (d1.51)
          }
          row.area_id = newArea;
        }
        if (p.parent_meter_id !== undefined) row.parent_meter_id = p.parent_meter_id || '';
        if (p.serial !== undefined) row.serial = trimStr_(p.serial);
        if (p.note !== undefined) row.note = trimStr_(p.note);
        if (p.read_freq !== undefined) row.read_freq = p.read_freq;
        if (tolSet) row.loss_tol_pct = tolVal === null ? '' : tolVal;
        var segs = meterSegments_(row.meter_id);
        var curSeg = segs[segs.length - 1];
        var segUpd = null;
        var segRow = function () { if (!segUpd) { segUpd = clone_(curSeg); delete segUpd.__row; } return segUpd; };
        if (p.multiplier !== undefined && p.multiplier !== '' && p.multiplier !== null && meterNum_(p.multiplier, MULTIPLIER_MAX_) !== Number(row.multiplier)) {
          var used = curSeg && findAll_('MeterReadings', 'meter_id', row.meter_id).some(function (r) { return r.meter_segment_id === curSeg.segment_id && r.status !== 'VOID' && !r.archived_at; });
          if (used) throw validationError_([fieldError_('multiplier', 'MULTIPLIER_NEEDS_EVENT')]);
          row.multiplier = meterNum_(p.multiplier, MULTIPLIER_MAX_);
          if (curSeg) segRow().multiplier = row.multiplier;
        }
        // Sửa số serial (nhập nhầm) đổi theo giai đoạn hiện tại; thay đồng hồ thật thì ghi sự kiện thay (Phiên 3)
        if (p.serial !== undefined && curSeg && curSeg.serial !== row.serial) segRow().serial = row.serial;
        if (segUpd) { cUpdate_(ctx, segUpd); writes.push({ sheet: 'MeterSegments', mode: 'update', row: segUpd }); }
        if (p.active !== undefined) row.active = p.active !== false;
        cUpdate_(ctx, row);
        writes.unshift({ sheet: 'Meters', mode: 'update', row: row });
      }
      var after = clone_(row); delete after.__row;
      return {
        writes: writes, state: su,
        result: { entity_type: 'METER', entity_id: row.meter_id, display_code: row.meter_code, qr_key: row.qr_key, record_version: row.record_version, record: projectRow_(ctx, row) },
        record_version: row.record_version,
        audit: { entity_type: 'METER', entity_id: row.meter_id, before_json: before, after_json: after, reason: trimStr_(p.reason).slice(0, 300) }
      };
    }
  });
}

/* ---------------- Chỉ số (reading.create, reading.edit) ---------------- */

function readingOrThrow_(id) {
  if (!isUuidV4_(id)) throw validationError_([fieldError_('reading_id', 'ID_INVALID')]);
  var r = findOne_('MeterReadings', 'reading_id', id);
  if (!r || r.archived_at) throw apiError_('NOT_FOUND');
  return r;
}

/** Hai lần đọc cùng đồng hồ, cùng giai đoạn, cùng lúc đọc */
function readingDuplicate_(rows, segId, ms, exceptId) {
  return rows.some(function (r) { return r.reading_id !== exceptId && r.status !== 'VOID' && !r.archived_at && r.meter_segment_id === segId && tms_(r.measured_at) === ms; });
}

/** Lần hợp lệ liền trước cùng giai đoạn (app hiện tiêu thụ từ lần đọc trước) */
function prevValidReading_(rows, segId, ms, exceptId) {
  var prev = null;
  rows.forEach(function (r) {
    if (r.reading_id === exceptId || r.meter_segment_id !== segId || r.status !== 'VALID' || r.archived_at || tms_(r.measured_at) >= ms) return;
    if (!prev || tms_(r.measured_at) > tms_(prev.measured_at)) prev = r;
  });
  return prev;
}

/* ---------------- Ghi chỉ số trên bản trong bộ nhớ (reading.create, nhập Excel — d1.9) ---------------- */

/**
 * Bản trong bộ nhớ của một đồng hồ để lập kế hoạch ghi nhiều chỉ số liên tiếp (nhập Excel): giai đoạn và chỉ số (đã bỏ __row),
 * dòng đã đổi (w: khóa → {sheet, mode, row}, order: thứ tự ghi). Dòng đã có chỉ tăng record_version một lần dù đổi nhiều lần.
 * untilMs: meterLockedUntil_ của đồng hồ (chỉ số của tháng đã chốt giữ nguyên trạng thái).
 */
function meterMem_(segs, all, untilMs) {
  var strip = function (r) { var x = clone_(r); delete x.__row; return x; };
  return { segs: segsFromBaseline_(segs, all).map(strip), all: all.map(strip), w: {}, order: [], untilMs: untilMs || null };
}

/** Ghi nhận dòng đổi (row là chính đối tượng trong mem). mode insert: dòng mới (đã cNew_) */
function memTouch_(ctx, mem, sheet, row, mode) {
  var k = sheet + ':' + row[sheetSchema_(sheet).key];
  if (mem.w[k]) return row;
  if (mode !== 'insert') cUpdate_(ctx, row);
  mem.w[k] = { sheet: sheet, mode: mode || 'update', row: row };
  mem.order.push(k);
  return row;
}

function memWrites_(mem) {
  return mem.order.map(function (k) { return mem.w[k]; });
}

/** Tính lại trạng thái VALID/NEEDS_REVIEW các chỉ số của những giai đoạn segIds; fresh: {reading_id: true} dòng mới (đặt thẳng). Trả id đã đổi */
function memRecheck_(ctx, mem, segIds, fresh) {
  var flipped = [];
  Object.keys(segIds).forEach(function (sid) {
    var rows = mem.all.filter(function (r) { return r.meter_segment_id === sid; });
    var st = segmentStatuses_(rows, mem.untilMs);
    rows.forEach(function (r) {
      if (r.status === 'VOID' || !st[r.reading_id] || r.status === st[r.reading_id]) return;
      r.status = st[r.reading_id];
      if (fresh && fresh[r.reading_id]) return;
      memTouch_(ctx, mem, 'MeterReadings', r);
      flipped.push(r.reading_id);
    });
  });
  return flipped;
}

/** Máy chủ đã chạy migrateSchema 1.7.0: cột MeterReadings.estimated (số ước lượng, d1.36) */
function estReady_(st) {
  try {
    var v = st ? stateGet_(st, 'schema_version', '') : sysStateCached_().schema_version;
    return cmpVersion_(v || '0', METER_EST_SCHEMA_) >= 0;
  } catch (e) { return false; }
}

/** Kiểm trường estimated của reading.create / reading.edit: phải true/false; true mà chưa migrate 1.7.0 → MIGRATE_REQUIRED */
function estFieldCheck_(p, errs) {
  if (p.estimated === undefined || p.estimated === null) return;
  if (typeof p.estimated !== 'boolean') { errs.push(fieldError_('estimated', 'INVALID_VALUE')); return; }
  if (p.estimated && !estReady_()) errs.push(fieldError_('estimated', 'MIGRATE_REQUIRED'));
}

/** Số ước lượng (d1.36) — ô BOOL hoặc chữ "true" */
function isEstReading_(r) { return !!r && (r.estimated === true || r.estimated === 'TRUE' || r.estimated === 'true'); }

/** Mốc gốc hiện tại: số mở của giai đoạn đầu (không do sự kiện) */
function baselineReading_(all, firstSeg) {
  if (!firstSeg) return null;
  return all.filter(function (r) { return r.meter_segment_id === firstSeg.segment_id && r.reading_kind === 'SEGMENT_OPENING' && r.status !== 'VOID'; })[0] || null;
}

/**
 * Lập kế hoạch ghi một chỉ số lên bản trong bộ nhớ (kiểm hết rồi mới đổi mem). q: {reading_id, at (đã chuẩn +07:00), val, note_vi,
 * note_zh, i18n_meta}. Quy tắc (như M&E d4.44, thêm d1.9):
 *  - đồng hồ chưa có số mở và chưa có chỉ số nào: lần đọc đầu là mốc gốc (SEGMENT_OPENING) của giai đoạn đầu;
 *  - d1.9: lúc đọc sớm hơn mốc gốc của giai đoạn đầu (chép sổ giấy cũ sau khi đã đọc trên app) → thành mốc gốc mới, mốc gốc cũ
 *    thành chỉ số thường; số phải không lớn hơn mốc gốc cũ (READING_ABOVE_BASELINE);
 *  - còn lại thuộc giai đoạn chứa lúc đọc; nhỏ hơn số trước → NEEDS_REVIEW (lần ghi trước được giữ).
 * Trả {row, seg, kind, prev, flipped, baseline_moved}.
 */
function planReading_(ctx, m, mem, q) {
  var ms = tms_(q.at);
  var segs = mem.segs, all = mem.all;
  var seg = segmentAt_(segs, ms);
  var first = segs[0] || null;
  var kind = 'REGULAR', mode = '';
  var ob = null;
  var firstEmpty = first && segs.length === 1 && (first.opening_value === null || first.opening_value === '') &&
    !all.some(function (r) { return r.status !== 'VOID'; });
  if (firstEmpty) { seg = first; kind = 'SEGMENT_OPENING'; mode = 'FIRST'; }
  else if (!seg && first && ms < tms_(first.start_at)) {
    ob = baselineReading_(all, first);
    if (ob && !ob.event_id) {
      if (milli_(q.val) > milli_(ob.cumulative_value)) throw validationError_([fieldError_('cumulative_value', 'READING_ABOVE_BASELINE')]);
      seg = first; kind = 'SEGMENT_OPENING'; mode = 'EXTEND';
    }
  }
  if (!seg) throw validationError_([fieldError_('measured_at', 'READING_BEFORE_START')]);
  // Số ước lượng (d1.36) không làm mốc gốc: mốc gốc phải là số đọc thật
  if (q.est && mode) throw validationError_([fieldError_('estimated', 'READING_EST_BASELINE')]);
  if (readingDuplicate_(all, seg.segment_id, ms, null)) throw validationError_([fieldError_('measured_at', 'READING_DUPLICATE')]);
  var prev = mode ? null : prevValidReading_(all, seg.segment_id, ms, null);
  // Đủ điều kiện: đổi bản trong bộ nhớ
  if (mode) {
    seg.opening_value = q.val;
    seg.start_at = q.at;
    memTouch_(ctx, mem, 'MeterSegments', seg);
    if (ob) { ob.reading_kind = 'REGULAR'; memTouch_(ctx, mem, 'MeterReadings', ob); }
  }
  var row = cNew_(ctx, {
    reading_id: q.reading_id, meter_id: m.meter_id, meter_segment_id: seg.segment_id, measured_at: q.at, cumulative_value: q.val,
    multiplier_at_reading: seg.multiplier, reading_user_id: ctx.user.user_id, status: 'VALID',
    note_vi: q.note_vi || '', note_zh: q.note_zh || '', i18n_meta: q.i18n_meta || {},
    reading_kind: kind, event_id: '', edit_reason: '', void_reason: '', estimated: !!q.est
  });
  all.push(row);
  memTouch_(ctx, mem, 'MeterReadings', row, 'insert');
  var segIds = {}; segIds[seg.segment_id] = true;
  var fresh = {}; fresh[row.reading_id] = true;
  var flipped = memRecheck_(ctx, mem, segIds, fresh);
  return { row: row, seg: seg, kind: kind, prev: prev, flipped: flipped, baseline_moved: mode === 'EXTEND' };
}

/**
 * reading.create (cấp 2+, khu vực mình; offline được): {reading_id, meter_id, cumulative_value, measured_at, note_vi/zh?}.
 * Ảnh đồng hồ (tùy chọn) gửi sau bằng doc.upload {entity_type: READING, entity_id: reading_id, kind: PHOTO_METER}.
 * Lần đọc đầu tiên của đồng hồ chưa có số mở là mốc gốc (SEGMENT_OPENING). Chỉ số nhỏ hơn lần trước → NEEDS_REVIEW (lưu, không chặn).
 * Lúc đọc sớm hơn mốc gốc (giai đoạn đầu): thành mốc gốc mới (d1.9, nhập bù sổ giấy cũ).
 * Ghi đúng lúc đọc thực tế (chép sổ giấy: số đọc sáng ngày X+1 thì ghi ngày X+1 — bài học M&E d4.39).
 * estimated: true (d1.36, cần schema 1.7.0) = số ước lượng tự nhập cho ngày nghỉ không đọc đồng hồ (ghi lúc của ngày nghỉ đó); không
 * làm mốc gốc (READING_EST_BASELINE); tính kỳ như số đọc nhưng số đọc thật cùng cửa sổ được ưu tiên; báo cáo đánh dấu ≈.
 */
function readingCreate_(ctx) {
  assertMeterReady_();
  var p = ctx.req.payload || {};
  var errs = [];
  if (!isUuidV4_(p.reading_id)) errs.push(fieldError_('reading_id', 'ID_INVALID'));
  if (!isUuidV4_(p.meter_id)) errs.push(fieldError_('meter_id', p.meter_id ? 'ID_INVALID' : 'REQUIRED'));
  var val = meterNum_(p.cumulative_value);
  if (val === null) errs.push(fieldError_('cumulative_value', p.cumulative_value === '' || p.cumulative_value === undefined || p.cumulative_value === null ? 'REQUIRED' : 'INVALID_VALUE'));
  if (!p.measured_at) errs.push(fieldError_('measured_at', 'REQUIRED')); else checkTimeField_(p, 'measured_at', errs);
  ['note_vi', 'note_zh'].forEach(function (f) { if (p[f] !== undefined && String(p[f] || '').length > 200) errs.push(fieldError_(f, 'INVALID_VALUE')); });
  if (Number(ctx.req.expected_version || 0) !== 0) errs.push(fieldError_('expected_version', 'INVALID_VALUE'));
  estFieldCheck_(p, errs);
  if (errs.length) throw validationError_(errs);
  var m0 = meterOrThrow_(p.meter_id);
  assertMeterArea_(ctx, m0);
  var tr = (trimStr_(p.note_vi) || trimStr_(p.note_zh)) ? applyTranslations_('MeterReadings', ['note'], p, null) : null;
  return executeWrite_(ctx, {
    entity_type: 'METER_READING', entity_id: p.reading_id,
    build: function () {
      if (findRowNums_('MeterReadings', 'reading_id', p.reading_id).length) throw validationError_([fieldError_('reading_id', 'ID_EXISTS')]);
      var m = meterOrThrow_(p.meter_id);
      if (m.active === false) throw validationError_([fieldError_('meter_id', 'METER_INACTIVE')]);
      var at = normTime_(p.measured_at);
      var lc = meterLocks_();
      assertMeterOpen_(at, m, 'measured_at', lc);
      var mem = meterMem_(meterSegments_(m.meter_id), findAll_('MeterReadings', 'meter_id', m.meter_id).filter(function (r) { return !r.archived_at; }), meterLockedUntil_(m, lc));
      var pl = planReading_(ctx, m, mem, {
        reading_id: p.reading_id, at: at, val: val, est: p.estimated === true,
        note_vi: tr ? tr.values.note_vi : '', note_zh: tr ? tr.values.note_zh : '', i18n_meta: tr ? tr.meta : {}
      });
      var row = pl.row, prev = pl.prev;
      return {
        writes: memWrites_(mem),
        result: {
          entity_type: 'METER_READING', entity_id: row.reading_id, record_version: 1, status: row.status, record: projectRow_(ctx, row),
          previous: prev ? { reading_id: prev.reading_id, cumulative_value: prev.cumulative_value, measured_at: prev.measured_at } : null,
          consumption: prev && row.status === 'VALID' ? segUse_(prev.cumulative_value, row.cumulative_value, pl.seg.multiplier) : null,
          flipped: pl.flipped, baseline_moved: pl.baseline_moved
        },
        record_version: 1,
        audit: { entity_type: 'METER', entity_id: m.meter_id, before_json: null, after_json: { reading_id: row.reading_id, cumulative_value: val, measured_at: at, status: row.status, reading_kind: pl.kind, estimated: row.estimated === true } }
      };
    }
  });
}

/**
 * reading.edit: {reading_id, cumulative_value?, measured_at?, note_vi/zh?, status?: VOID | VALID, estimated? (d1.36), reason (bắt buộc)}.
 * Người đọc (cấp 2) sửa/hủy chỉ số của mình trong reading_self_edit_hours (mặc định 24 giờ) kể từ lúc ghi; cấp 3/4 sửa/hủy chỉ số
 * của mình bất cứ lúc nào và của người khác thuộc khu vực mình. Chỉ số đã hủy giữ nguyên (gạch), đặt lại VALID khi status = VALID.
 * Số mở/chốt của giai đoạn chỉ sửa giá trị, không hủy; riêng mốc gốc (giai đoạn 1, không do sự kiện) dời được lúc đọc sớm hơn mọi chỉ số khác.
 */
function readingEdit_(ctx) {
  assertMeterReady_();
  var p = ctx.req.payload || {};
  var errs = [];
  if (!trimStr_(p.reason)) errs.push(fieldError_('reason', 'REQUIRED'));
  if (String(p.reason || '').length > 300) errs.push(fieldError_('reason', 'INVALID_VALUE'));
  if (p.cumulative_value !== undefined && meterNum_(p.cumulative_value) === null) errs.push(fieldError_('cumulative_value', 'INVALID_VALUE'));
  if (p.measured_at !== undefined && !p.measured_at) errs.push(fieldError_('measured_at', 'REQUIRED'));
  checkTimeField_(p, 'measured_at', errs);
  if (p.status !== undefined && ['VOID', 'VALID'].indexOf(p.status) < 0) errs.push(fieldError_('status', 'INVALID_VALUE'));
  ['note_vi', 'note_zh'].forEach(function (f) { if (p[f] !== undefined && String(p[f] || '').length > 200) errs.push(fieldError_(f, 'INVALID_VALUE')); });
  estFieldCheck_(p, errs);
  if (errs.length) throw validationError_(errs);
  var r0 = readingOrThrow_(p.reading_id);
  var tr = (p.note_vi !== undefined || p.note_zh !== undefined) ? applyTranslations_('MeterReadings', ['note'], p, r0) : null;
  return executeWrite_(ctx, {
    entity_type: 'METER_READING', entity_id: p.reading_id,
    build: function () {
      var r = readingOrThrow_(p.reading_id);
      var lvl = Number(ctx.user.role_level);
      var own = r.reading_user_id === ctx.user.user_id;
      var m = meterOrThrow_(r.meter_id);
      if (!own) {
        if (lvl < 3) throw apiError_('FORBIDDEN');
        assertMeterArea_(ctx, m);
      } else if (lvl < 3) {
        var hrs = Number(setting_('reading_self_edit_hours') || 24);
        if (now_().getTime() - tms_(r.created_at) > hrs * 3600000) throw validationError_([fieldError_('reading_id', 'EDIT_WINDOW_PASSED')]);
        // Người đọc sửa được mốc gốc do chính mình ghi (lần đọc đầu), không sửa số chốt/mở do sự kiện sinh ra
        if (r.event_id) throw apiError_('FORBIDDEN');
      }
      assertVersion_(ctx, r, 'METER_READING', 'MeterReadings');
      var all = findAll_('MeterReadings', 'meter_id', m.meter_id).filter(function (x) { return !x.archived_at; });
      var segs = segsFromBaseline_(meterSegments_(m.meter_id), all);
      var before = { cumulative_value: r.cumulative_value, measured_at: r.measured_at, status: r.status, note_vi: r.note_vi, note_zh: r.note_zh, estimated: r.estimated === true };
      var row = clone_(r); delete row.__row;
      var bound = isBoundKind_(r.reading_kind);
      var curSeg = segs.filter(function (s) { return s.segment_id === r.meter_segment_id; })[0] || null;
      var newAt = p.measured_at !== undefined ? normTime_(p.measured_at) : r.measured_at;
      var timeChanged = newAt !== r.measured_at;
      // Tháng đã chốt (d1.22): chỉ số cũ hoặc lúc đọc mới thuộc / trước tháng đã chốt → không sửa được
      var lc = meterLocks_();
      assertMeterOpen_(r.measured_at, m, 'measured_at', lc);
      if (timeChanged) assertMeterOpen_(newAt, m, 'measured_at', lc);
      // Mốc gốc (giai đoạn 1, không do sự kiện): dời lúc đọc được nếu vẫn sớm hơn mọi chỉ số khác của giai đoạn
      var baseline = bound && r.reading_kind === 'SEGMENT_OPENING' && !r.event_id && curSeg && Number(curSeg.seq_no) === 1;
      if (bound && p.status === 'VOID') throw validationError_([fieldError_('reading_id', 'SEGMENT_BOUND_FIXED')]);
      if (bound && timeChanged) {
        var others = all.filter(function (x) { return x.reading_id !== r.reading_id && x.meter_segment_id === r.meter_segment_id && x.status !== 'VOID'; });
        if (!baseline || others.some(function (x) { return tms_(x.measured_at) <= tms_(newAt); })) throw validationError_([fieldError_('measured_at', 'SEGMENT_BOUND_FIXED')]);
      }
      if (p.cumulative_value !== undefined) row.cumulative_value = meterNum_(p.cumulative_value);
      // Số ước lượng (d1.36): mốc gốc, số mở/chốt do sự kiện luôn là số đọc thật
      if (typeof p.estimated === 'boolean') {
        if (p.estimated && bound) throw validationError_([fieldError_('estimated', 'READING_EST_BASELINE')]);
        row.estimated = p.estimated;
      }
      if (tr) { row.note_vi = tr.values.note_vi; row.note_zh = tr.values.note_zh; row.i18n_meta = Object.assign({}, row.i18n_meta || {}, tr.meta); }
      var oldSeg = r.meter_segment_id;
      var writes = [];
      if (timeChanged) {
        row.measured_at = newAt;
        if (!bound) {
          var seg = segmentAt_(segs, tms_(newAt));
          if (!seg) throw validationError_([fieldError_('measured_at', 'READING_BEFORE_START')]);
          row.meter_segment_id = seg.segment_id;
          row.multiplier_at_reading = seg.multiplier;
        }
      }
      if (p.status === 'VOID') { row.status = 'VOID'; row.void_reason = trimStr_(p.reason).slice(0, 300); }
      else if (p.status === 'VALID' && r.status === 'VOID') { row.status = 'VALID'; row.void_reason = ''; }
      if (row.status !== 'VOID' && readingDuplicate_(all, row.meter_segment_id, tms_(row.measured_at), row.reading_id)) throw validationError_([fieldError_('measured_at', 'READING_DUPLICATE')]);
      row.edit_reason = trimStr_(p.reason).slice(0, 300);
      cUpdate_(ctx, row);
      // Số mở/chốt sửa giá trị (hoặc dời mốc gốc): giai đoạn đổi theo
      if (bound && curSeg && (p.cumulative_value !== undefined || timeChanged)) {
        var s2 = clone_(curSeg); delete s2.__row;
        if (r.reading_kind === 'SEGMENT_OPENING') s2.opening_value = row.cumulative_value; else s2.closing_value = row.cumulative_value;
        if (timeChanged && baseline) s2.start_at = newAt;
        cUpdate_(ctx, s2);
        writes.push({ sheet: 'MeterSegments', mode: 'update', row: s2 });
      }
      var replaced = all.map(function (x) { return x.reading_id === row.reading_id ? row : x; });
      var bySeg = {};
      [oldSeg, row.meter_segment_id].forEach(function (sid) { bySeg[sid] = replaced.filter(function (x) { return x.meter_segment_id === sid; }); });
      var skip = {}; skip[row.reading_id] = row;
      var flipped = recheckSegments_(ctx, bySeg, writes, skip, meterLockedUntil_(m, lc));
      if (p.status === 'VALID' && row.status !== 'VALID') throw validationError_([fieldError_('cumulative_value', 'READING_DECREASED')]);
      // Sửa số mở/chốt làm lần đọc hợp lệ khác thành "cần xem lại" → từ chối (số mở/chốt phải bao các lần đọc của giai đoạn)
      if (bound && writes.some(function (w) { return w.sheet === 'MeterReadings' && flipped.indexOf(w.row.reading_id) >= 0 && w.row.status === 'NEEDS_REVIEW'; })) {
        throw validationError_([fieldError_('cumulative_value', 'READING_DECREASED')]);
      }
      writes.unshift({ sheet: 'MeterReadings', mode: 'update', row: row });
      return {
        writes: writes,
        result: { entity_type: 'METER_READING', entity_id: row.reading_id, record_version: row.record_version, status: row.status, record: projectRow_(ctx, row), flipped: flipped },
        record_version: row.record_version,
        audit: {
          entity_type: 'METER', entity_id: m.meter_id, before_json: before,
          after_json: { reading_id: row.reading_id, cumulative_value: row.cumulative_value, measured_at: row.measured_at, status: row.status, note_vi: row.note_vi, estimated: row.estimated === true },
          reason: trimStr_(p.reason).slice(0, 300)
        }
      };
    }
  });
}

// ===== 32_meter_period.js =====
/* 32_meter_period: Điện nước — chốt kỳ B1 (lấy từ M&E d4.44, đã chạy THẬT), xem đồng hồ (meter.view), tổng hợp kỳ (meter.summary).
 * Số chốt tại mốc B (00:00 giờ Việt Nam của ngày mốc) = lần đọc hợp lệ ĐẦU TIÊN trong [B, B + W giờ) (W = meter_boundary_window_hours,
 * mặc định 24); một lần đọc vừa đóng kỳ trước vừa mở kỳ sau. Không có số trong W giờ → Thiếu số đo (đầu kỳ / cuối kỳ / cả hai):
 * không nội suy, không chia đều, không ghi 0. Lần đọc đầu tiên của đồng hồ = mốc gốc. Kỳ chưa hết = Kỳ chưa kết thúc; còn trong W giờ
 * đầu kỳ mà chưa đọc thì chưa báo thiếu. Tiêu thụ ngày D = lần đọc đầu tiên ngày D+1 − lần đọc đầu tiên ngày D.
 * Kết quả kỳ là dữ liệu tính, không lưu thành bảng.
 * Số ước lượng (d1.36, MeterReadings.estimated): người dùng tự nhập cho ngày nghỉ không đọc đồng hồ; dùng làm số chốt như số đọc, nhưng
 * trong cùng cửa sổ có số đọc thật thì lấy số thật; kỳ có số mở hoặc số chốt ước lượng mang `estimated: true` (báo cáo đánh dấu). */

var METER_DAILY_MAX_DAYS_ = 62;    // tổng hợp theo ngày (báo cáo tháng, khoảng ≤ 2 tháng)
var METER_SUMMARY_MAX_DAYS_ = 400;
var METER_VIEW_PERIODS_ = { DAY: 7, WEEK: 6, MONTH: 6 };

/** Mốc 00:00 giờ Việt Nam của một ngày YYYY-MM-DD (ms) */
function boundaryMs_(iso) {
  return Date.parse(iso + 'T00:00:00+07:00');
}

function windowHours_() {
  var w = Number(setting_('meter_boundary_window_hours'));
  return w >= 1 && w <= 24 ? Math.floor(w) : 24;
}

function dayNum_(iso) { return Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000); }

/** Kiểu kỳ theo tần suất đọc của đồng hồ: đọc theo ca/ngày → kỳ ngày; tuần → tuần (Thứ Hai–Chủ nhật); tháng → tháng */
function meterPeriodType_(m) {
  var f = m && m.read_freq;
  return f === 'WEEK' ? 'WEEK' : (f === 'MONTH' ? 'MONTH' : 'DAY');
}

/** Kỳ chứa ngày d: [đầu, cuối] (ngày, gồm cả hai đầu) */
function meterPeriodOf_(type, d) {
  if (type === 'WEEK') {
    var wd = new Date(d + 'T00:00:00Z').getUTCDay() || 7;
    var mon = addDaysIso_(d, 1 - wd);
    return [mon, addDaysIso_(mon, 6)];
  }
  if (type === 'MONTH') {
    var y = Number(d.slice(0, 4)), mo = Number(d.slice(5, 7));
    return [d.slice(0, 8) + '01', d.slice(0, 8) + pad2_(new Date(Date.UTC(y, mo, 0)).getUTCDate())];
  }
  return [d, d];
}

/** n kỳ kết thúc ở kỳ chứa ngày `at` (cũ → mới) */
function meterPeriodsBack_(type, at, n) {
  var out = [];
  var cur = meterPeriodOf_(type, at);
  for (var i = 0; i < n; i++) { out.unshift(cur); cur = meterPeriodOf_(type, addDaysIso_(cur[0], -1)); }
  return out;
}

/* ---------------- Dữ liệu tính kỳ ---------------- */

/**
 * Gom dữ liệu tính kỳ từ các dòng đã đọc: giai đoạn theo đồng hồ, lần đọc hợp lệ theo đồng hồ (đã sắp), lần đọc hợp lệ sớm nhất (ms).
 * ends (tùy chọn) {first, last}: lần đọc hợp lệ sớm nhất / muộn nhất (ms) của mỗi đồng hồ khi `reads` chỉ là một khoảng thời gian.
 */
function meterDataOf_(meters, segRows, reads, ends) {
  var ids = {};
  meters.forEach(function (m) { ids[m.meter_id] = true; });
  var segsBy = {}, segSeq = {};
  segRows.forEach(function (s) {
    if (s.archived_at || !ids[s.meter_id]) return;
    (segsBy[s.meter_id] = segsBy[s.meter_id] || []).push(s);
    segSeq[s.segment_id] = Number(s.seq_no);
  });
  Object.keys(segsBy).forEach(function (k) { segsBy[k].sort(function (a, b) { return Number(a.seq_no) - Number(b.seq_no); }); });
  var readsBy = {}, first = {}, last = {};
  reads.forEach(function (r) {
    if (r.archived_at || r.status !== 'VALID' || !ids[r.meter_id]) return;
    (readsBy[r.meter_id] = readsBy[r.meter_id] || []).push(r);
    var t = tms_(r.measured_at);
    if (first[r.meter_id] === undefined || t < first[r.meter_id]) first[r.meter_id] = t;
    if (last[r.meter_id] === undefined || t > last[r.meter_id]) last[r.meter_id] = t;
  });
  var cmp = readingCmp_(segSeq);
  Object.keys(readsBy).forEach(function (k) { readsBy[k].sort(cmp); });
  return { segsBy: segsBy, segSeq: segSeq, readsBy: readsBy, firstMs: ends ? ends.first : first, lastMs: ends ? ends.last : last };
}

/**
 * Dữ liệu tính kỳ cho các đồng hồ trong khoảng [fromMs, toMs): đọc 4 cột của bảng chỉ số trước (lần đọc hợp lệ sớm nhất, muộn nhất của mỗi
 * đồng hồ để biết mốc gốc, lần đọc cuối trước khi ngừng dùng), rồi chỉ đọc trọn các dòng trong khoảng → thời gian không tăng theo số chỉ số tích lũy nhiều năm.
 */
function meterDataRange_(meters, fromMs, toMs) {
  var ids = {};
  meters.forEach(function (m) { ids[m.meter_id] = true; });
  var firstMs = {}, lastMs = {}, nums = [];
  readCols_('MeterReadings', ['meter_id', 'measured_at', 'status', 'archived_at']).forEach(function (r) {
    if (!ids[r.meter_id] || r.archived_at || r.status !== 'VALID') return;
    var t = tms_(r.measured_at);
    if (t === null) return;
    if (firstMs[r.meter_id] === undefined || t < firstMs[r.meter_id]) firstMs[r.meter_id] = t;
    if (lastMs[r.meter_id] === undefined || t > lastMs[r.meter_id]) lastMs[r.meter_id] = t;
    if (t >= fromMs && t < toMs) nums.push(r.__row);
  });
  return meterDataOf_(meters, readRows_('MeterSegments'), readRowsByNums_('MeterReadings', nums), { first: firstMs, last: lastMs });
}

/** Lần đọc hợp lệ đầu tiên trong [from, to) của danh sách đã sắp; có số đọc thật thì bỏ qua số ước lượng (d1.36) */
function firstReadingIn_(list, from, to) {
  var est = null;
  for (var i = 0; i < list.length; i++) {
    var t = tms_(list[i].measured_at);
    if (t >= to) break;
    if (t < from) continue;
    if (!isEstReading_(list[i])) return list[i];
    if (!est) est = list[i];
  }
  return est;
}

/**
 * Kết quả một đồng hồ trong kỳ [a, b] (ngày): {period_start, period_end, opening_*, closing_*, consumption, unit, status, missing_side, multiplier}.
 * status: OK | MISSING_READING (missing_side OPENING | CLOSING | BOTH) | BASELINE (kỳ chứa mốc gốc) | NEEDS_REVIEW |
 * OPEN_PERIOD (kỳ chưa kết thúc; await_opening = còn trong W giờ đầu kỳ, chưa đọc) | NO_READING (chưa có số đo nào tới kỳ này).
 * d1.52 — đồng hồ không thuộc kỳ (meterOut_, không phải thiếu số): đã ngừng dùng và không còn số nào sau số mở kỳ → NO_READING + ended;
 * số đầu tiên của đồng hồ chính là lần đọc cuối kỳ (bắt đầu từ kỳ sau) → BASELINE + before_first.
 * Đồng hồ của tháng đã chốt (metersInYm_): W theo ảnh chụp lúc chốt.
 */
function meterPeriod_(d, m, a, b, W, nowMs) {
  var list = d.readsBy[m.meter_id] || [];
  var bs = boundaryMs_(a), be = boundaryMs_(addDaysIso_(b, 1)), w = (m.__fz ? m.__fz.w : W) * 3600000;
  var out = {
    meter_id: m.meter_id, period_start: a, period_end: b, opening_reading_id: null, opening_value: null, opening_at: null,
    closing_reading_id: null, closing_value: null, closing_at: null, consumption: null, unit: m.unit || UTILITY_UNIT_[m.utility_type],
    status: 'OK', missing_side: null, multiplier: null, estimated: false
  };
  var first = d.firstMs[m.meter_id];
  if (first === undefined || first >= be + w) { out.status = 'NO_READING'; return out; }
  var o = firstReadingIn_(list, bs, bs + w), c = firstReadingIn_(list, be, be + w);
  if (o) { out.opening_reading_id = o.reading_id; out.opening_value = o.cumulative_value; out.opening_at = o.measured_at; if (isEstReading_(o)) out.opening_est = true; }
  if (c) { out.closing_reading_id = c.reading_id; out.closing_value = c.cumulative_value; out.closing_at = c.measured_at; if (isEstReading_(c)) out.closing_est = true; }
  out.estimated = !!(out.opening_est || out.closing_est);
  if (m.active === false && d.lastMs[m.meter_id] < bs + w) { out.status = 'NO_READING'; out.ended = true; return out; }
  if (!o && first >= bs) { out.status = 'BASELINE'; if (first >= be) out.before_first = true; return out; }
  // Còn trong W giờ đầu kỳ mà chưa đọc → chưa phải thiếu số; kỳ đang mở, chờ số đầu kỳ (hạn opening_due_at)
  if (!o && nowMs < bs + w) { out.status = 'OPEN_PERIOD'; out.await_opening = true; out.opening_due_at = isoVN_(new Date(bs + w)); return out; }
  if (!c && nowMs < be + w) { out.status = o ? 'OPEN_PERIOD' : 'MISSING_READING'; out.missing_side = o ? null : 'OPENING'; return out; }
  if (!o || !c) { out.status = 'MISSING_READING'; out.missing_side = !o && !c ? 'BOTH' : (!o ? 'OPENING' : 'CLOSING'); return out; }
  // Cộng các giai đoạn từ giai đoạn của số mở tới giai đoạn của số đóng (thay/đặt lại đồng hồ giữa kỳ)
  var segs = d.segsBy[m.meter_id] || [];
  var sa = d.segSeq[o.meter_segment_id], sb = d.segSeq[c.meter_segment_id];
  var total = 0, bad = false, mults = {};
  segs.forEach(function (s) {
    var q = Number(s.seq_no);
    if (q < sa || q > sb) return;
    var startV = q === sa ? o.cumulative_value : s.opening_value;
    var endV = q === sb ? c.cumulative_value : s.closing_value;
    if (startV === null || startV === '' || endV === null || endV === '' || s.multiplier === null || s.multiplier === '') { bad = true; return; }
    total += segUse_(startV, endV, s.multiplier);
    mults[s.multiplier] = true;
  });
  if (bad || sa === undefined || sb === undefined || sb < sa) { out.status = 'NEEDS_REVIEW'; return out; }
  out.consumption = Math.round(total * 1000) / 1000;
  var mk = Object.keys(mults);
  out.multiplier = mk.length === 1 ? Number(mk[0]) : null;
  return out;
}

/** Đồng hồ không thuộc kỳ của kết quả r: chưa bắt đầu hoặc đã ngừng trước kỳ — không đưa vào báo cáo, không tính là thiếu số (d1.52) */
function meterOut_(r) { return r.status === 'NO_READING' || r.before_first === true; }

/** Các đồng hồ cấp trên của m (đồng hồ tổng, tổng của đồng hồ tổng…) có trong `ids`; byId: mọi đồng hồ (kể cả ngoài phạm vi) */
function meterUps_(m, byId, ids) {
  var out = [], seen = {}, x = m;
  seen[m.meter_id] = true;
  while (x && x.parent_meter_id && !seen[x.parent_meter_id]) {
    seen[x.parent_meter_id] = true;
    if (ids[x.parent_meter_id]) out.push(x.parent_meter_id);
    x = byId[x.parent_meter_id];
  }
  return out;
}

/** Trạng thái một kỳ trong dãy (theo ngày, theo tháng): đồng hồ không thuộc kỳ → NO_READING */
function meterSeriesSt_(r) { return meterOut_(r) ? 'NO_READING' : r.status; }

/**
 * Tổng từng kỳ của các dãy cùng loại [{meter_id, v, s, e}]: không cộng đồng hồ tổng với nhánh. Kỳ mà các đồng hồ cấp trên chưa lắp / đã
 * ngừng thì cộng nhánh — đúng như báo cáo của riêng kỳ đó (d1.52). ups: {meter_id: [cấp trên trong báo cáo]}.
 * → {v: [tổng | null], st: ['ok'|'partial'|'open'|'none'|'future'], e: [0|1]}
 */
function meterSeriesTotals_(list, ups, n) {
  var by = {}, t = { v: [], st: [], e: [] };
  list.forEach(function (o) { by[o.meter_id] = o; });
  for (var i = 0; i < n; i++) {
    var sum = 0, ok = 0, miss = 0, open = 0, est = 0, fut = 0;
    list.forEach(function (o) {
      var st = o.s[i];
      if (st === 'FUTURE') { fut++; return; }
      if (st === 'NO_READING' || (ups[o.meter_id] || []).some(function (u) { return by[u] && by[u].s[i] !== 'NO_READING'; })) return;
      if (st === 'OK') { sum += o.v[i]; ok++; if (o.e[i]) est = 1; }
      else if (st === 'OPEN_PERIOD') open++;
      else miss++;
    });
    t.v.push(ok ? Math.round(sum * 1000) / 1000 : null);
    t.e.push(est);
    t.st.push(fut ? 'future' : (!ok ? (open ? 'open' : 'none') : (miss ? 'partial' : (open ? 'open' : 'ok'))));
  }
  return t;
}

/**
 * Tiêu thụ từng ngày trong [a, b]: mỗi ngày là một kỳ [d, d] theo đúng B1. Ngày sau hôm nay: FUTURE (để trống, không vẽ).
 * Trả {days, meters: [{meter_id, meter_code, name_vi/zh, utility_type, unit, in_total, v: [tiêu thụ | null], s: [trạng thái],
 * o: [số đầu ngày | null], t: ['HH:MM' giờ đọc số đầu ngày | ''], e: [ước lượng (d1.36): 1 nếu số đầu/cuối ngày là số ước lượng | 0],
 * oe: [1 nếu số đầu ngày là số ước lượng | 0]}], totals: {loại: {unit, v: [tổng | null], st: ['ok'|'partial'|'open'|'none'|'future'], e: [0|1]}}}.
 * Tổng: meterSeriesTotals_ (không cộng tổng với nhánh). ups: {meter_id: [đồng hồ cấp trên trong báo cáo]}.
 */
function meterDaily_(d, meters, ups, a, b, W, nowMs) {
  var days = [];
  for (var x = a; x <= b && days.length < METER_DAILY_MAX_DAYS_; x = addDaysIso_(x, 1)) days.push(x);
  var today = todayVN_();
  var list = meters.map(function (m) {
    var o = { meter_id: m.meter_id, meter_code: m.meter_code, name_vi: m.name_vi, name_zh: m.name_zh, utility_type: m.utility_type,
      unit: m.unit || UTILITY_UNIT_[m.utility_type], in_total: !ups[m.meter_id].length, v: [], s: [], o: [], t: [], e: [], oe: [] };
    days.forEach(function (day) {
      if (day > today) { o.v.push(null); o.s.push('FUTURE'); o.o.push(null); o.t.push(''); o.e.push(0); o.oe.push(0); return; }
      var r = meterPeriod_(d, m, day, day, W, nowMs);
      o.v.push(r.status === 'OK' ? r.consumption : null);
      o.s.push(meterSeriesSt_(r));
      o.o.push(r.opening_value === null || r.opening_value === undefined || r.opening_value === '' ? null : Number(r.opening_value));
      o.t.push(r.opening_at ? String(r.opening_at).slice(11, 16) : '');
      o.e.push(r.status === 'OK' && r.estimated ? 1 : 0);
      o.oe.push(r.opening_est ? 1 : 0);
    });
    return o;
  }).filter(function (o) { return o.s.some(function (st) { return st !== 'NO_READING' && st !== 'FUTURE'; }); });
  var totals = {};
  UTILITY_TYPES_.forEach(function (ut) {
    var ms = list.filter(function (o) { return o.utility_type === ut; });
    if (!ms.length) return;
    totals[ut] = Object.assign({ unit: UTILITY_UNIT_[ut] }, meterSeriesTotals_(ms, ups, days.length));
  });
  return { days: days, meters: list, totals: totals };
}

/* ---------------- Xem đồng hồ (meter.view) ---------------- */

/**
 * meter.view {meter_id, before? (thời điểm: trang lịch sử cũ hơn), limit? (≤ 200, mặc định 100), date? (ngày trong kỳ cuối, mặc định hôm nay)}
 * → hồ sơ đồng hồ, các giai đoạn, lịch sử chỉ số (mới nhất trước, kể cả đã hủy/cần xem lại), n kỳ gần nhất theo tần suất đọc (B1).
 */
function meterView_(ctx) {
  assertMeterReady_();
  var p = ctx.req.payload || {};
  var m = meterOrThrow_(p.meter_id);
  if (!areaAllowed_(ctx.user, m.area_id)) throw apiError_('FORBIDDEN');
  var segs = meterSegments_(m.meter_id);
  var all = findAll_('MeterReadings', 'meter_id', m.meter_id).filter(function (r) { return !r.archived_at; });
  var limit = Math.min(200, Math.max(1, Number(p.limit) || 100));
  var beforeMs = p.before ? tms_(p.before) : null;
  var hist = all.filter(function (r) { return beforeMs === null || tms_(r.measured_at) < beforeMs; }).sort(function (a, b) {
    return (tms_(b.measured_at) - tms_(a.measured_at)) || String(b.created_at).localeCompare(String(a.created_at));
  });
  // Hết trang giữa các dòng cùng lúc đọc (số chốt – số mở của một sự kiện): lấy luôn cả nhóm, trang sau chỉ lấy lúc sớm hơn (d1.51)
  var end = limit;
  while (end < hist.length && tms_(hist[end].measured_at) === tms_(hist[end - 1].measured_at)) end++;
  var type = meterPeriodType_(m);
  var W = windowHours_();
  var nowMs = nowEffMs_();
  var at = isDateStr_(p.date) ? p.date : todayVN_();
  var d = meterDataOf_([m], segs, all, null);
  var periods = meterPeriodsBack_(type, at, METER_VIEW_PERIODS_[type]).map(function (pr) { return meterPeriod_(d, m, pr[0], pr[1], W, nowMs); });
  return {
    meter: projectRow_(ctx, m), segments: segs.map(function (s) { return projectRow_(ctx, s); }),
    readings: hist.slice(0, end).map(function (r) { return projectRow_(ctx, r); }), more: hist.length > end,
    events: meterEventsOf_(m.meter_id).map(function (e) { return projectRow_(ctx, e); }),
    period_type: type, window_hours: W, periods: periods, today: todayVN_()
  };
}

/* ---------------- Tổng hợp kỳ (meter.summary) ---------------- */

/** Khu vực và các khu vực con (cây khu vực lấy từ M&E) */
function areaDescendants_(areaId) {
  var kids = {};
  readRows_('Areas').forEach(function (a) { if (a.parent_area_id) (kids[a.parent_area_id] = kids[a.parent_area_id] || []).push(a.area_id); });
  var out = {}, stack = [areaId];
  while (stack.length) {
    var x = stack.pop();
    if (out[x]) continue;
    out[x] = true;
    (kids[x] || []).forEach(function (k) { stack.push(k); });
  }
  return out;
}

/**
 * meter.summary {ym | from, to (≤ 400 ngày), utility_type?, area_id? (gồm khu vực con), meter_ids?}
 * → {period_start, period_end, window_hours, today, rows: [kết quả kỳ của từng đồng hồ + mã, tên, loại, khu vực, đồng hồ tổng, in_total],
 *    totals: {loại: {consumption, unit, meters, ok, missing, open, partial}}, daily (khoảng 2–62 ngày)}.
 * Chỉ đồng hồ thuộc khu vực phụ trách; đồng hồ đã ngừng vẫn có nếu có chỉ số. Tổng không cộng đồng hồ tổng với đồng hồ nhánh.
 */
function meterSummary_(ctx) {
  assertMeterReady_();
  var p = ctx.req.payload || {};
  var a, b;
  if (p.ym !== undefined) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(p.ym))) throw validationError_([fieldError_('ym', 'INVALID_VALUE')]);
    var pr = meterPeriodOf_('MONTH', p.ym + '-01');
    a = pr[0]; b = pr[1];
  } else {
    if (!isDateStr_(p.from)) throw validationError_([fieldError_('from', 'INVALID_DATE')]);
    if (!isDateStr_(p.to)) throw validationError_([fieldError_('to', 'INVALID_DATE')]);
    a = p.from; b = p.to;
    if (b < a) { var t0 = a; a = b; b = t0; }
    if (dayNum_(b) - dayNum_(a) + 1 > METER_SUMMARY_MAX_DAYS_) throw validationError_([fieldError_('to', 'INVALID_VALUE')]);
  }
  assertNotArchived_(a, p.ym !== undefined ? 'ym' : 'from');
  if (p.utility_type !== undefined && p.utility_type !== '' && UTILITY_TYPES_.indexOf(p.utility_type) < 0) throw validationError_([fieldError_('utility_type', 'INVALID_VALUE')]);
  var inArea = p.area_id ? areaDescendants_(String(p.area_id)) : null;
  var only = Array.isArray(p.meter_ids) && p.meter_ids.length ? p.meter_ids.map(String) : null;
  var W = windowHours_();
  var nowMs = nowEffMs_();
  var byId = {};
  var meters = readRows_('Meters').filter(function (m) {
    byId[m.meter_id] = m;
    return !m.archived_at && areaAllowed_(ctx.user, m.area_id) && (!p.utility_type || m.utility_type === p.utility_type) &&
      (!inArea || inArea[m.area_id]) && (!only || only.indexOf(m.meter_id) >= 0);
  });
  var d = meterDataRange_(meters, boundaryMs_(a), boundaryMs_(addDaysIso_(b, 1)) + W * 3600000);
  meters = meters.filter(function (m) { return m.active !== false || d.firstMs[m.meter_id] !== undefined; });
  var per = {}, ids = {}, inIds = {}, ups = {};
  meters.forEach(function (m) { ids[m.meter_id] = true; per[m.meter_id] = meterPeriod_(d, m, a, b, W, nowMs); });
  meters.forEach(function (m) { if (!meterOut_(per[m.meter_id])) inIds[m.meter_id] = true; ups[m.meter_id] = meterUps_(m, byId, ids); });
  var top = function (m) { return !ups[m.meter_id].some(function (u) { return inIds[u]; }); };
  var rows = meters.map(function (m) {
    var r = per[m.meter_id];
    r.meter_code = m.meter_code; r.name_vi = m.name_vi; r.name_zh = m.name_zh; r.utility_type = m.utility_type;
    r.area_id = m.area_id || ''; r.parent_meter_id = m.parent_meter_id || ''; r.in_total = top(m); r.active = m.active !== false;
    if (r.multiplier === null) { var segs = d.segsBy[m.meter_id] || []; r.multiplier = segs.length ? Number(segs[segs.length - 1].multiplier) : Number(m.multiplier); }
    return r;
  });
  rows.sort(function (x, y) { return String(x.utility_type).localeCompare(String(y.utility_type)) || String(x.meter_code).localeCompare(String(y.meter_code)); });
  var out = { period_start: a, period_end: b, window_hours: W, today: todayVN_(), rows: rows, totals: meterTotals_(rows) };
  var nDays = dayNum_(b) - dayNum_(a) + 1;
  if (nDays >= 2 && nDays <= METER_DAILY_MAX_DAYS_) out.daily = meterDaily_(d, meters, ups, a, b, W, nowMs);
  return out;
}

// ===== 33_meter_events.js =====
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

// ===== 34_meter_import.js =====
/* 34_meter_import: Điện nước Phiên 3 (d1.9) — nhập Excel đồng hồ + chỉ số (chép sổ giấy cũ). App đọc tệp (sheet meters, readings),
 * chuẩn hóa ô (ngày giờ → ISO +07:00, số, đúng/sai) rồi gửi:
 *  - meter.importCheck (cấp 3, xem trước, không ghi): từng dòng Thêm / Sửa (các cột đổi) / Không đổi / Lỗi; chỉ số: Thêm (mốc gốc,
 *    cần xem lại) / Đã có / Lỗi;
 *  - meter.import (cấp 3, PIN): kiểm lại dưới khóa ghi, còn lỗi thì không ghi gì; hết lỗi thì ghi một lượt, một dòng nhật ký.
 * Đồng hồ: có meter_id hoặc mã đã có → sửa (chỉ cột có trong tệp; ô trống = xóa trừ tên/loại/tần suất/hệ số/đang dùng giữ nguyên), không có →
 * thêm (mã trống = máy chủ cấp DH-0001…). Xuất ra rồi nhập lại nguyên tệp = không đổi.
 * Chỉ số: chỉ thêm; ghi theo thứ tự lúc đọc dù tệp đảo thứ tự (cùng quy tắc reading.create: mốc gốc, sớm hơn mốc gốc thành mốc gốc mới,
 * nhỏ hơn số trước → Cần xem lại); trùng đúng lúc đọc và cùng số → Đã có (bỏ qua), khác số → lỗi trùng. Người đọc = người nhập. */

var METER_IMPORT_MAX_METERS_ = 300;
var METER_IMPORT_MAX_READINGS_ = 3000;
var METER_IMPORT_MAX_ERRORS_ = 300;
var METER_IMPORT_FIELDS_ = ['meter_id', 'meter_code', 'name_vi', 'name_zh', 'utility_type', 'area_code', 'parent_meter_code', 'read_freq',
  'multiplier', 'serial', 'position_vi', 'position_zh', 'note', 'opening_value', 'opening_at', 'active', 'loss_tol_pct', 'record_version'];

function impBlank_(v) { return v === undefined || v === null || (typeof v === 'string' && v.trim() === ''); }
function impStr_(v) { return impBlank_(v) ? '' : String(v).trim(); }
/** Ô số của tệp nhập: chữ "12.345" không rõ 12 345 hay 12,345 → null (báo sai, d1.51); ô số thật và chữ rõ ràng như meterNum_ */
function impNum_(v, max) { return typeof v === 'string' && /^[1-9]\d{0,2}[.,]\d{3}$/.test(v.trim()) ? null : meterNum_(v, max); }

/** Kiểm khung payload (cỡ, kiểu dòng) */
function meterImportPayload_(ctx) {
  var p = ctx.req.payload || {};
  var meters = Array.isArray(p.meters) ? p.meters : [];
  var readings = Array.isArray(p.readings) ? p.readings : [];
  var errs = [];
  if (!meters.length && !readings.length) errs.push(fieldError_('file', 'IMPORT_EMPTY'));
  if (meters.length > METER_IMPORT_MAX_METERS_) errs.push(fieldError_('meters', 'IMPORT_TOO_MANY'));
  if (readings.length > METER_IMPORT_MAX_READINGS_) errs.push(fieldError_('readings', 'IMPORT_TOO_MANY'));
  if (meters.concat(readings).some(function (r) { return !r || typeof r !== 'object' || Array.isArray(r); })) errs.push(fieldError_('file', 'INVALID_VALUE'));
  if (errs.length) throw validationError_(errs);
  return { file_name: String(p.file_name || '').slice(0, 120), meters: meters, readings: readings };
}

/** qr_key đang dùng (đồng hồ, máy) — cấp tem mới không trùng mà không tìm từng cái trên bảng */
function qrKeysInUse_() {
  var used = {};
  ['Meters', 'Machines'].forEach(function (s) { readCols_(s, ['qr_key']).forEach(function (r) { if (r.qr_key) used[r.qr_key] = true; }); });
  return used;
}

/**
 * Lập kế hoạch nhập (dùng cho xem trước và khi ghi). opts: {commit, st, su (bộ đếm mã), tr: {i: kết quả dịch tên/vị trí dòng đồng hồ i}}.
 * Trả {meters: [kết quả dòng], readings: [kết quả dòng], counts, errors (phẳng, có sheet + row), writes (commit), tr_needs}.
 */
function meterImportPlan_(ctx, p, opts) {
  opts = opts || {};
  var nowIso = isoVN_(now_());
  var nowMs = nowEffMs_();
  var reg = { w: {}, order: [] };
  var allMeters = readRows_('Meters').filter(function (m) { return !m.archived_at; });
  var byId = {}, byCode = {};
  allMeters.forEach(function (m) { byId[m.meter_id] = m; byCode[String(m.meter_code).toUpperCase()] = m; });
  var areas = readRows_('Areas').filter(function (a) { return !a.archived_at; });
  var areaByKey = {};
  areas.forEach(function (a) { areaByKey[String(a.area_code || '').toUpperCase()] = a; areaByKey['#' + a.area_id] = a; });
  var segsBy = {};
  readRows_('MeterSegments').forEach(function (s) { if (!s.archived_at) (segsBy[s.meter_id] = segsBy[s.meter_id] || []).push(s); });
  Object.keys(segsBy).forEach(function (k) { segsBy[k].sort(function (a, b) { return Number(a.seq_no) - Number(b.seq_no); }); });
  // Tháng đã chốt (d1.22): chỉ số (cả chỉ số ban đầu của đồng hồ mới) thuộc / trước tháng đã chốt của khu vực → lỗi dòng MONTH_LOCKED
  // m: đồng hồ {meter_id, area_id} theo khu vực trước khi nhập (tệp đổi khu vực không mở được tháng đã chốt, d1.51)
  var lc = meterLocks_();
  var moves = []; // đồng hồ đổi khu vực trong tệp
  var lockErr = function (at, m, field, row) {
    var lk = (lc.act.length || archiveUntil_()) && at ? meterLockAt_(at, m, lc) : null;
    return lk ? monthLockedErr_(field, lk.ym, row) : null;
  };
  var errors = [];
  var counts = { meters_add: 0, meters_update: 0, meters_same: 0, readings_add: 0, readings_same: 0, readings_review: 0, baseline_moved: 0, flipped: 0, errors: 0 };
  var trNeeds = [];
  var tolReady = balReady_();
  var estReadyImp = estReady_();

  /* ---- Sheet meters ---- */
  var mres = [];
  var target = {};        // meter_id → chỉ số dòng (một đồng hồ hai dòng)
  var finalBy = {};       // meter_id → trạng thái sau nhập {meter_id, meter_code, utility_type, area_id, parent_meter_id, active, isNew}
  allMeters.forEach(function (m) { finalBy[m.meter_id] = { meter_id: m.meter_id, meter_code: m.meter_code, utility_type: m.utility_type, area_id: m.area_id, parent_meter_id: m.parent_meter_id, active: m.active !== false, cur: m }; });
  var fileCodes = {};
  p.meters.forEach(function (rr, i) {
    var res = { i: i, row: Number(rr.row) || i + 3, action: 'SAME', meter_code: '', name: impStr_(rr.name_vi) || impStr_(rr.name_zh), changes: [], errors: [] };
    mres.push(res);
    var err = function (f, code) { res.errors.push(fieldError_(f, code, res.row)); };
    var has = function (f) { return Object.prototype.hasOwnProperty.call(rr, f) && rr[f] !== undefined; };
    var code = impStr_(rr.meter_code).toUpperCase();
    var cur = null;
    if (!impBlank_(rr.meter_id)) {
      cur = byId[impStr_(rr.meter_id)] || null;
      if (!cur) { err('meter_id', 'NOT_FOUND'); return; }
    } else if (code && byCode[code]) cur = byCode[code];
    if (cur) {
      if (target[cur.meter_id] !== undefined) { err('meter_code', 'IMPORT_ROW_DUPLICATE'); return; }
      target[cur.meter_id] = i;
      if (!areaAllowed_(ctx.user, cur.area_id)) { err('meter_code', 'AREA_FORBIDDEN'); return; }
      if (has('record_version') && !impBlank_(rr.record_version) && Number(rr.record_version) !== Number(cur.record_version || 0)) err('record_version', 'ROW_CHANGED');
    }
    var add = !cur;
    res.action = add ? 'ADD' : 'SAME';
    res.meter_code = cur ? cur.meter_code : code;
    var q = {};       // giống payload meter.edit (chỉ trường đổi)
    var ch = function (f, v) { q[f] = v; res.changes.push(f); };
    // Mã
    if (code) {
      if (!MANUAL_CODE_RE_.test(code)) err('meter_code', 'CODE_INVALID');
      else if ((add || code !== cur.meter_code) && (byCode[code] && (!cur || byCode[code].meter_id !== cur.meter_id) || fileCodes[code])) err('meter_code', 'CODE_DUPLICATE');
      else if (!add && code !== cur.meter_code) ch('meter_code', code);
      if (add) q.meter_code = code;
      fileCodes[code] = true;
    }
    // Tên (ít nhất một thứ tiếng)
    var nv = has('name_vi') ? impStr_(rr.name_vi) : (cur ? String(cur.name_vi || '') : '');
    var nz = has('name_zh') ? impStr_(rr.name_zh) : (cur ? String(cur.name_zh || '') : '');
    if (!nv && !nz) err('name_vi', 'REQUIRED_ONE_LANGUAGE');
    else if (add) { q.name_vi = nv; q.name_zh = nz; }
    else if (nv !== String(cur.name_vi || '') || nz !== String(cur.name_zh || '')) { q.name_vi = nv; q.name_zh = nz; res.changes.push('name'); }
    ['name_vi', 'name_zh'].forEach(function (f) { if (q[f] !== undefined && q[f].length > 200) err(f, 'INVALID_VALUE'); });
    // Loại
    var ut = impStr_(rr.utility_type).toUpperCase();
    if (add) { if (!ut) err('utility_type', 'REQUIRED'); else if (UTILITY_TYPES_.indexOf(ut) < 0) err('utility_type', 'INVALID_VALUE'); else q.utility_type = ut; }
    else if (ut && ut !== cur.utility_type) err('utility_type', UTILITY_TYPES_.indexOf(ut) < 0 ? 'INVALID_VALUE' : 'METER_TYPE_FIXED');
    // Khu vực (mã khu vực lấy từ M&E)
    var areaId = cur ? String(cur.area_id || '') : '';
    if (has('area_code') || add) {
      var ac = impStr_(rr.area_code);
      var a = ac ? (areaByKey[ac.toUpperCase()] || areaByKey['#' + ac]) : null;
      if (ac && !a) err('area_code', 'NOT_FOUND');
      else if (a && a.active === false && a.area_id !== areaId) err('area_code', 'INVALID_VALUE');
      else {
        var na = a ? a.area_id : '';
        if (!areaAllowed_(ctx.user, na)) err('area_code', 'AREA_FORBIDDEN');
        else if (add) q.area_id = na;
        else if (na !== areaId) { ch('area_id', na); areaId = na; }
      }
    }
    // Tần suất đọc, hệ số
    var rf = impStr_(rr.read_freq).toUpperCase();
    if (rf && METER_READ_FREQS_.indexOf(rf) < 0) err('read_freq', 'INVALID_VALUE');
    else if (rf && (add || rf !== (cur.read_freq || METER_READ_FREQ_DEFAULT_))) { if (add) q.read_freq = rf; else ch('read_freq', rf); }
    if (!impBlank_(rr.multiplier)) {
      var mu = impNum_(rr.multiplier, MULTIPLIER_MAX_);
      if (mu === null || mu === 0) err('multiplier', 'INVALID_VALUE');
      else if (add) q.multiplier = mu;
      else {
        var segs0 = segsBy[cur.meter_id] || [];
        var curMult = segs0.length ? Number(segs0[segs0.length - 1].multiplier) : Number(cur.multiplier);
        if (milli_(mu) !== milli_(curMult)) {
          res.multiplierUsed = true; // kiểm có chỉ số ở dưới (cần đọc chỉ số)
          ch('multiplier', mu);
        }
      }
    }
    // Ngưỡng thất thoát riêng (d1.27, schema 1.6.0): ô trống = dùng ngưỡng chung; máy chủ chưa migrate thì bỏ qua cột (ô có số → lỗi)
    if (has('loss_tol_pct')) {
      var tolBlank = impBlank_(rr.loss_tol_pct), tolN = tolBlank ? null : lossTolNum_(rr.loss_tol_pct);
      var curTol = cur ? lossTolNum_(cur.loss_tol_pct) : null;
      if (!tolBlank && tolN === null) err('loss_tol_pct', 'INVALID_VALUE');
      else if (!tolBlank && !tolReady) err('loss_tol_pct', 'MIGRATE_REQUIRED');
      else if (tolReady && tolN !== curTol) { if (add) q.loss_tol_pct = tolN; else ch('loss_tol_pct', tolN); }
    }
    // Chữ tùy chọn (ô trống = xóa)
    [['serial', 80], ['note', 500]].forEach(function (x) {
      if (!has(x[0])) return;
      var v = impStr_(rr[x[0]]);
      if (v.length > x[1]) { err(x[0], 'INVALID_VALUE'); return; }
      if (add) q[x[0]] = v; else if (v !== String(cur[x[0]] || '')) ch(x[0], v);
    });
    if (has('position_vi') || has('position_zh')) {
      var pv = has('position_vi') ? impStr_(rr.position_vi) : (cur ? String(cur.position_vi || '') : '');
      var pz = has('position_zh') ? impStr_(rr.position_zh) : (cur ? String(cur.position_zh || '') : '');
      if (pv.length > 200) err('position_vi', 'INVALID_VALUE');
      if (pz.length > 200) err('position_zh', 'INVALID_VALUE');
      if (add) { q.position_vi = pv; q.position_zh = pz; }
      else if (pv !== String(cur.position_vi || '') || pz !== String(cur.position_zh || '')) { q.position_vi = pv; q.position_zh = pz; res.changes.push('position'); }
    }
    // Chỉ số ban đầu: chỉ khi thêm
    var hasOpen = !impBlank_(rr.opening_value), hasOpenAt = !impBlank_(rr.opening_at);
    if (!add && (hasOpen || hasOpenAt)) err('opening_value', 'OPENING_ADD_ONLY');
    else if (add && (hasOpen || hasOpenAt)) {
      if (!hasOpen) err('opening_value', 'REQUIRED');
      else if (impNum_(rr.opening_value) === null) err('opening_value', 'INVALID_VALUE');
      if (!hasOpenAt) err('opening_at', 'REQUIRED');
      else impTimeErr_(String(rr.opening_at), nowMs, function (c) { err('opening_at', c); });
      if (hasOpen && hasOpenAt) { q.opening_value = impNum_(rr.opening_value); q.opening_at = normTime_(String(rr.opening_at)); }
      if (q.opening_at && !res.errors.length) { var le = lockErr(q.opening_at, { meter_id: '', area_id: q.area_id || '' }, 'opening_at', res.row); if (le) res.errors.push(le); }
    }
    // Đang dùng
    if (has('active') && !impBlank_(rr.active)) {
      if (typeof rr.active !== 'boolean') err('active', 'INVALID_VALUE');
      else if (add) q.active = rr.active;
      else if (rr.active !== (cur.active !== false)) ch('active', rr.active);
    }
    // Đồng hồ tổng: xét ở lượt 2 (có thể là đồng hồ mới trong tệp)
    res.parentCode = has('parent_meter_code') ? impStr_(rr.parent_meter_code).toUpperCase() : null;
    res.q = q; res.cur = cur;
    res.meter_id = cur ? cur.meter_id : uuid_();
    if (add) res.meter_code = code;
    finalBy[res.meter_id] = {
      meter_id: res.meter_id, meter_code: q.meter_code || (cur ? cur.meter_code : ''), utility_type: add ? q.utility_type : cur.utility_type,
      area_id: add ? (q.area_id || '') : areaId, parent_meter_id: cur ? cur.parent_meter_id : '',
      active: q.active !== undefined ? q.active : (cur ? cur.active !== false : true), cur: cur, isNew: add, res: res
    };
  });
  // Mã → đồng hồ sau nhập (mã mới trong tệp, mã đổi)
  var codeTo = {};
  Object.keys(finalBy).forEach(function (id) { var f = finalBy[id]; if (f.meter_code) codeTo[String(f.meter_code).toUpperCase()] = f; });
  // Lượt 2: đồng hồ tổng (cùng loại, không vòng)
  mres.forEach(function (res) {
    if (res.parentCode === null || res.parentCode === undefined || !res.q) return;
    var f = finalBy[res.meter_id];
    var pid = '';
    if (res.parentCode) {
      var pf = codeTo[res.parentCode];
      if (!pf) { res.errors.push(fieldError_('parent_meter_code', 'NOT_FOUND', res.row)); return; }
      pid = pf.meter_id;
    } else if (res.cur && res.cur.parent_meter_id) {
      // Đồng hồ tổng ở khu vực người nhập không phụ trách: máy của họ không có nên xuất ra ô trống → giữ nguyên, không coi là bỏ (d1.51)
      var op = byId[res.cur.parent_meter_id];
      if (op && !areaAllowed_(ctx.user, op.area_id)) return;
    }
    if (res.cur ? pid !== String(res.cur.parent_meter_id || '') : !!pid) {
      if (res.cur) { res.q.parent_meter_id = pid; res.changes.push('parent_meter_id'); } else res.q.parent_meter_id = pid;
    }
    f.parent_meter_id = pid;
  });
  mres.forEach(function (res) {
    if (!res.q || res.q.parent_meter_id === undefined || !res.q.parent_meter_id) return;
    var e2 = [];
    assertMeterParent_(res.meter_id, res.q.parent_meter_id, finalBy[res.meter_id].utility_type, finalBy, e2);
    e2.forEach(function (e) { e.field = 'parent_meter_code'; e.row = res.row; res.errors.push(e); });
  });

  /* ---- Sheet readings: đọc chỉ số hiện có của các đồng hồ liên quan ---- */
  var rres = [];
  var touched = {};
  p.readings.forEach(function (rr) { var f = codeTo[impStr_(rr.meter_code).toUpperCase()]; if (f) touched[f.meter_id] = true; });
  mres.forEach(function (res) { if (res.multiplierUsed && res.cur) touched[res.cur.meter_id] = true; });
  var readsBy = {};
  if (Object.keys(touched).length) {
    readRowsWhere_('MeterReadings', ['meter_id'], function (r) { return touched[r.meter_id]; }).forEach(function (r) {
      if (!r.archived_at) (readsBy[r.meter_id] = readsBy[r.meter_id] || []).push(r);
    });
  }
  // Hệ số đổi được khi giai đoạn hiện tại chưa có chỉ số (như meter.edit)
  mres.forEach(function (res) {
    if (!res.multiplierUsed || !res.cur) return;
    var segs = segsBy[res.cur.meter_id] || [];
    var cs = segs[segs.length - 1];
    if (cs && (readsBy[res.cur.meter_id] || []).some(function (r) { return r.meter_segment_id === cs.segment_id && r.status !== 'VOID'; })) {
      res.errors.push(fieldError_('multiplier', 'MULTIPLIER_NEEDS_EVENT', res.row));
    }
  });

  /* ---- Ghi đồng hồ vào bản trong bộ nhớ (thêm: giai đoạn 1 + số mở; sửa: dòng đồng hồ + giai đoạn hiện tại) ---- */
  var su = opts.su || {};
  var seq = null, codesUsed = null, qrUsed = null;
  var mems = {};
  var memOf = function (id) {
    if (!mems[id]) {
      mems[id] = meterMem_(segsBy[id] || [], readsBy[id] || [], byId[id] ? meterLockedUntil_(byId[id], lc) : null);
      mems[id].w = reg.w; mems[id].order = reg.order;
    }
    return mems[id];
  };
  mres.forEach(function (res) {
    if (res.errors.length) { res.action = 'ERROR'; return; }
    if (res.cur && !res.changes.length) { res.action = 'SAME'; counts.meters_same++; return; }
    if (res.cur) { res.action = 'UPDATE'; counts.meters_update++; } else counts.meters_add++;
    var q = res.q, cur = res.cur;
    var trF = ['name', 'position'].filter(function (f) { return q[f + '_vi'] !== undefined; });
    if (trF.length) trNeeds.push({ i: res.i, fields: trF, input: q, cur: cur });
    // Xem trước cũng dựng bản trong bộ nhớ (chỉ số của đồng hồ mới trong tệp mới kiểm được); mã tự cấp, tem QR chỉ khi ghi
    var tr = opts.tr && opts.tr[res.i];
    var setText = function (row) {
      trF.forEach(function (f) {
        row[f + '_vi'] = tr ? tr.values[f + '_vi'] : q[f + '_vi'];
        row[f + '_zh'] = tr ? tr.values[f + '_zh'] : q[f + '_zh'];
      });
      row.i18n_meta = Object.assign({}, row.i18n_meta || {});
      trF.forEach(function (f) {
        var mt = tr ? tr.meta[f] : null;
        if (!mt && (row[f + '_vi'] || row[f + '_zh']) && !(row[f + '_vi'] && row[f + '_zh'])) mt = { src: row[f + '_vi'] ? 'vi' : 'zh', state: 'PENDING', at: nowIso };
        if (!mt && row[f + '_vi'] && row[f + '_zh']) mt = { src: 'vi', state: 'HUMAN', at: nowIso };
        if (mt) row.i18n_meta[f] = mt; else delete row.i18n_meta[f];
      });
    };
    if (!cur) {
      if (!q.meter_code && opts.commit) {
        // Cấp mã DH-0001… trong bộ nhớ (như allocCode_, không tìm từng mã trên bảng)
        if (seq === null) { seq = Number(stateGet_(opts.st, 'code_seq.DH', 0)); codesUsed = {}; Object.keys(byCode).forEach(function (c) { codesUsed[c] = true; }); Object.keys(fileCodes).forEach(function (c) { codesUsed[c] = true; }); }
        var c;
        do { seq++; var n = String(seq); while (n.length < CODE_PATTERNS.METER.digits) n = '0' + n; c = CODE_PATTERNS.METER.prefix + '-' + n; } while (codesUsed[c]);
        codesUsed[c] = true;
        q.meter_code = c; res.meter_code = c;
        su['code_seq.DH'] = ['INT', seq];
      }
      var qk = '';
      if (opts.commit) {
        if (qrUsed === null) qrUsed = qrKeysInUse_();
        do { qk = newQrKey_(); } while (qrUsed[qk]);
        qrUsed[qk] = true;
      }
      var segId = uuid_();
      var mult = q.multiplier !== undefined ? q.multiplier : 1;
      var row = cNew_(ctx, {
        meter_id: res.meter_id, meter_code: q.meter_code || '', name_vi: '', name_zh: '', utility_type: q.utility_type, area_id: q.area_id || '',
        parent_meter_id: q.parent_meter_id || '', current_segment_id: segId, serial: q.serial || '', unit: UTILITY_UNIT_[q.utility_type],
        multiplier: mult, read_freq: q.read_freq || METER_READ_FREQ_DEFAULT_, position_vi: '', position_zh: '', qr_key: qk,
        active: q.active !== false, note: q.note || '', i18n_meta: {}
      });
      if (q.loss_tol_pct !== undefined) row.loss_tol_pct = q.loss_tol_pct === null ? '' : q.loss_tol_pct;
      setText(row);
      memTouch_(ctx, reg, 'Meters', row, 'insert');
      var mem = memOf(res.meter_id);
      var hasOpen = q.opening_value !== undefined;
      var seg = cNew_(ctx, {
        segment_id: segId, meter_id: res.meter_id, serial: row.serial, start_at: hasOpen ? q.opening_at : nowIso, end_at: '',
        opening_value: hasOpen ? q.opening_value : '', closing_value: '', multiplier: mult, event_id: '', status: 'ACTIVE', seq_no: 1
      });
      mem.segs.push(seg);
      memTouch_(ctx, mem, 'MeterSegments', seg, 'insert');
      if (hasOpen) {
        var or = cNew_(ctx, {
          reading_id: uuid_(), meter_id: res.meter_id, meter_segment_id: segId, measured_at: q.opening_at, cumulative_value: q.opening_value,
          multiplier_at_reading: mult, reading_user_id: ctx.user.user_id, status: 'VALID', note_vi: '', note_zh: '', i18n_meta: {},
          reading_kind: 'SEGMENT_OPENING', event_id: '', edit_reason: '', void_reason: ''
        });
        mem.all.push(or);
        memTouch_(ctx, mem, 'MeterReadings', or, 'insert');
      }
      finalBy[res.meter_id].row = row;
    } else {
      var mrow = clone_(cur); delete mrow.__row;
      memTouch_(ctx, reg, 'Meters', mrow);
      // Đổi khu vực: mọi máy tải lại toàn bộ (như meter.edit, d1.47)
      if (opts.commit && q.area_id !== undefined && q.area_id !== String(cur.area_id || '')) {
        su.data_rev = ['INT', Number(stateGet_(opts.st, 'data_rev', 0)) + 1];
        moves.push({ id: cur.meter_id, from: String(cur.area_id || ''), to: q.area_id });
      }
      ['meter_code', 'area_id', 'parent_meter_id', 'read_freq', 'serial', 'note'].forEach(function (f) { if (q[f] !== undefined) mrow[f] = q[f]; });
      if (q.active !== undefined) mrow.active = q.active;
      if (q.loss_tol_pct !== undefined) mrow.loss_tol_pct = q.loss_tol_pct === null ? '' : q.loss_tol_pct;
      if (trF.length) setText(mrow);
      if (q.multiplier !== undefined || q.serial !== undefined) {
        var m2 = memOf(cur.meter_id);
        var cs = m2.segs[m2.segs.length - 1];
        if (q.multiplier !== undefined) { mrow.multiplier = q.multiplier; if (cs) cs.multiplier = q.multiplier; }
        if (cs && q.serial !== undefined && String(cs.serial || '') !== q.serial) cs.serial = q.serial;
        if (cs) memTouch_(ctx, m2, 'MeterSegments', cs);
      }
      finalBy[res.meter_id].row = mrow;
    }
  });

  /* ---- Chỉ số: nhóm theo đồng hồ, ghi theo thứ tự lúc đọc ---- */
  var groups = {};
  p.readings.forEach(function (rr, j) {
    var res = { j: j, row: Number(rr.row) || j + 3, action: 'ADD', meter_code: impStr_(rr.meter_code).toUpperCase(), measured_at: '', value: null, status: '', kind: '', errors: [] };
    rres.push(res);
    var err = function (f, code) { res.errors.push(fieldError_(f, code, res.row)); };
    var f = res.meter_code ? codeTo[res.meter_code] : null;
    if (!res.meter_code) err('meter_code', 'REQUIRED');
    else if (!f) err('meter_code', 'NOT_FOUND');
    else if (f.res && f.res.errors.length) err('meter_code', 'IMPORT_METER_ROW_ERROR');
    else if (!areaAllowed_(ctx.user, f.area_id)) err('meter_code', 'AREA_FORBIDDEN');
    else if (!f.active) err('meter_code', 'METER_INACTIVE');
    var t = impStr_(rr.measured_at);
    if (!t) err('measured_at', 'REQUIRED');
    else impTimeErr_(t, nowMs, function (c) { err('measured_at', c); });
    if (!res.errors.some(function (e) { return e.field === 'measured_at'; }) && t) res.measured_at = normTime_(t);
    var v = impNum_(rr.cumulative_value);
    if (v === null) err('cumulative_value', impBlank_(rr.cumulative_value) ? 'REQUIRED' : 'INVALID_VALUE'); else res.value = v;
    var nv = impStr_(rr.note_vi), nz = impStr_(rr.note_zh);
    if (nv.length > 200) err('note_vi', 'INVALID_VALUE');
    if (nz.length > 200) err('note_zh', 'INVALID_VALUE');
    res.note_vi = nv; res.note_zh = nz;
    // Cột "Ước lượng" (d1.36): Có = số ước lượng cho ngày nghỉ không đọc đồng hồ (app đổi Có/Không thành true/false)
    var ev = rr.estimated;
    if (ev === true || ev === false || impBlank_(ev)) res.estimated = ev === true;
    else err('estimated', 'INVALID_VALUE');
    if (res.estimated && !estReadyImp) err('estimated', 'MIGRATE_REQUIRED');
    if (res.errors.length) { res.action = 'ERROR'; return; }
    (groups[f.meter_id] = groups[f.meter_id] || []).push(res);
  });
  Object.keys(groups).forEach(function (mid) {
    var list = groups[mid].sort(function (a, b) { return (tms_(a.measured_at) - tms_(b.measured_at)) || (a.row - b.row); });
    var mem = memOf(mid);
    var m = finalBy[mid].row || finalBy[mid].cur;
    if (!m) { m = { meter_id: mid }; }
    var inFile = {};
    list.forEach(function (res) {
      var ms = tms_(res.measured_at);
      var mv = milli_(res.value);
      // Trùng trong tệp hoặc đã có trên máy chủ: cùng số → Đã có (bỏ qua), khác số → lỗi trùng
      if (inFile[ms] !== undefined) {
        if (inFile[ms] === mv) { res.action = 'SAME'; counts.readings_same++; return; }
        res.errors.push(fieldError_('measured_at', 'READING_DUPLICATE', res.row)); res.action = 'ERROR'; return;
      }
      inFile[ms] = mv;
      var same = mem.all.filter(function (r) { return r.status !== 'VOID' && tms_(r.measured_at) === ms; });
      if (same.length) {
        if (same.some(function (r) { return milli_(r.cumulative_value) === mv; })) { res.action = 'SAME'; res.status = same[0].status; counts.readings_same++; return; }
        res.errors.push(fieldError_('measured_at', 'READING_DUPLICATE', res.row)); res.action = 'ERROR'; return;
      }
      var le = lockErr(res.measured_at, byId[mid] || m, 'measured_at', res.row);
      if (le) { res.errors.push(le); res.action = 'ERROR'; return; }
      var meta = {};
      if (res.note_vi && res.note_zh) meta.note = { src: 'vi', state: 'HUMAN', at: nowIso };
      else if (res.note_vi || res.note_zh) meta.note = { src: res.note_vi ? 'vi' : 'zh', state: 'PENDING', at: nowIso };
      try {
        var pl = planReading_(ctx, m, mem, { reading_id: uuid_(), at: res.measured_at, val: res.value, est: res.estimated, note_vi: res.note_vi, note_zh: res.note_zh, i18n_meta: meta });
        res.rowRef = pl.row;
        res.kind = pl.kind;
        if (pl.baseline_moved) { res.baseline_moved = true; counts.baseline_moved++; }
        counts.flipped += pl.flipped.length;
      } catch (e) {
        (e.apiErrors && e.apiErrors.length ? e.apiErrors : [fieldError_('measured_at', e.apiCode || 'INVALID_VALUE')]).forEach(function (x) {
          res.errors.push(fieldError_(x.field, x.code, res.row));
        });
        res.action = 'ERROR';
      }
    });
  });
  rres.forEach(function (res) {
    if (res.action === 'ADD' && res.rowRef) {
      res.status = res.rowRef.status;
      counts.readings_add++;
      if (res.status === 'NEEDS_REVIEW') counts.readings_review++;
    }
  });

  mres.forEach(function (r) { r.errors.forEach(function (e) { e.sheet = 'meters'; errors.push(e); }); if (r.errors.length) r.action = 'ERROR'; });
  rres.forEach(function (r) { r.errors.forEach(function (e) { e.sheet = 'readings'; errors.push(e); }); });
  counts.errors = mres.filter(function (r) { return r.errors.length; }).length + rres.filter(function (r) { return r.errors.length; }).length;
  return {
    counts: counts, errors: errors.slice(0, METER_IMPORT_MAX_ERRORS_), errors_total: errors.length, tr_needs: trNeeds,
    writes: opts.commit && !counts.errors ? reg.order.map(function (k) { return reg.w[k]; }).concat(meterMoveWrites_(moves)) : null, su: su,
    meters: mres.map(function (r) {
      return { row: r.row, action: r.action, meter_id: r.action === 'ADD' || r.action === 'UPDATE' || r.action === 'SAME' ? r.meter_id : '', meter_code: r.meter_code, name: r.name, changes: r.changes };
    }),
    readings: rres.map(function (r) {
      return { row: r.row, action: r.action, meter_code: r.meter_code, measured_at: r.measured_at, value: r.value, status: r.status || '', kind: r.kind || '', baseline_moved: !!r.baseline_moved, estimated: !!r.estimated };
    })
  };
}

/** Kiểm một ô thời điểm của tệp nhập: chỉ có ngày → thiếu giờ; sai dạng; tương lai */
function impTimeErr_(s, nowMs, push) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { push('TIME_MISSING'); return; }
  var t = METER_TIME_RE_.test(s) ? tms_(s) : null;
  if (t === null) { push('INVALID_VALUE'); return; }
  if (t > nowMs + 5 * 60000) push('READING_FUTURE');
}

/** meter.importCheck (cấp 3): xem trước, không ghi */
function meterImportCheck_(ctx) {
  assertMeterReady_();
  var p = meterImportPayload_(ctx);
  var out = meterImportPlan_(ctx, p, {});
  delete out.tr_needs; delete out.writes; delete out.su;
  out.file_name = p.file_name;
  return out;
}

/**
 * meter.import (cấp 3, PIN): như xem trước; còn dòng lỗi → VALIDATION_ERROR (errors có sheet, row), không ghi gì. Dịch tên/vị trí đồng
 * hồ ngoài khóa ghi (tối đa ~20 giây, quá thì để dịch nền), ghi chú chỉ số để dịch nền.
 */
function meterImport_(ctx) {
  assertMeterReady_();
  var p = meterImportPayload_(ctx);
  var pre = meterImportPlan_(ctx, p, {});
  if (pre.counts.errors) throw validationError_(pre.errors);
  var tr = {};
  var t0 = Date.now();
  try {
    pre.tr_needs.forEach(function (n) {
      if (Date.now() - t0 > 20000) MT_DEFER_ = true;
      tr[n.i] = applyTranslations_('Meters', n.fields, n.input, n.cur);
    });
  } finally { MT_DEFER_ = false; }
  return executeWrite_(ctx, {
    entity_type: 'METER', entity_id: '',
    build: function (st) {
      var su = {};
      var pl = meterImportPlan_(ctx, p, { commit: true, st: st, su: su, tr: tr });
      if (pl.counts.errors) throw validationError_(pl.errors);
      return {
        writes: pl.writes, state: su,
        result: { entity_type: 'METER', counts: pl.counts, meters: pl.meters.filter(function (m) { return m.action !== 'SAME'; }), file_name: p.file_name },
        record_version: null,
        audit: {
          entity_type: 'METER', entity_id: '', before_json: null, reason: ('Excel: ' + p.file_name).slice(0, 300),
          after_json: { file_name: p.file_name, counts: pl.counts, meters: pl.meters.filter(function (m) { return m.action === 'ADD' || m.action === 'UPDATE'; }).map(function (m) { return m.meter_code; }).slice(0, 100) }
        }
      };
    }
  });
}

// ===== 35_meter_report.js =====
/* 35_meter_report: Điện nước Phiên 4 (d1.10) — báo cáo tháng điện nước, cân bằng đồng hồ tổng – nhánh (lấy ý từ M&E d4.22–d4.26).
 *
 * meter.report {ym, utility_type?, area_id? (gồm khu vực con), meter_id?} → dữ liệu cho bản xem trước và Excel trên máy:
 *   kỳ tháng theo chốt kỳ B1 của từng đồng hồ, tổng theo loại (không cộng tổng với nhánh), tháng trước, theo ngày (tiêu thụ ngày D =
 *   lần đọc đầu tiên ngày D+1 − lần đọc đầu tiên ngày D), cân bằng tổng – nhánh; lọc một đồng hồ có nhánh → cân bằng từng ngày.
 * meter.reportPdf {…như trên, charts?: {ELECTRICITY|WATER: PNG base64 biểu đồ app vẽ}} → PDF A4 dọc, mỗi loại (Điện, Nước) một trang:
 *   logo công ty, tiêu đề hai thứ tiếng, mã biểu mẫu ISO (Settings utility_form_code, mặc định BM-CĐ-08-01), ô tóm tắt, biểu đồ theo ngày,
 *   cân bằng tổng – nhánh, bảng theo ngày (hai nửa 1–16 | 17–31, kẻ khung từng ô), chi tiết đồng hồ, chú thích, khối ký. Mã BC-YYMM-nnn.
 *
 * Cân bằng: mỗi đồng hồ có nhánh trực tiếp (Meters.parent_meter_id trỏ tới nó): Thất thoát = Tổng − cộng nhánh trực tiếp; % = Thất thoát ÷ Tổng.
 * |%| ≤ ngưỡng → OK; % > ngưỡng → OVER (vượt ngưỡng); % < −ngưỡng → UNDER (nhánh lớn hơn tổng); tổng hoặc một nhánh thiếu số → MISSING
 * (không tính, không đoán); kỳ chưa kết thúc → OPEN. Ngưỡng chung theo loại: Settings meter_loss_tol_elec (3 %) / meter_loss_tol_water (5 %);
 * ngưỡng riêng của từng đồng hồ tổng: Meters.loss_tol_pct (Phiên 5, d1.27, schema 1.6.0). Báo ở Chờ xử lý + cách xử lý: 42_meter_loss.js.
 */

var LOSS_TOL_DEFAULT_ = { ELECTRICITY: 3, WATER: 5 };
var LOSS_TOL_KEY_ = { ELECTRICITY: 'meter_loss_tol_elec', WATER: 'meter_loss_tol_water' };
var PDF_CHART_MAX_B64_ = 800000;
var UTILITY_FORM_CODE_DEFAULT_ = 'BM-CĐ-08-01';

/* ---------------- Định dạng ---------------- */

/** Số kiểu app (fmtNumber): nhóm nghìn bằng khoảng trắng hẹp từ 4 chữ số, dấu chấm thập phân, bỏ số 0 cuối */
function fmtQty_(n, maxFrac) {
  if (n === null || n === undefined || n === '' || isNaN(Number(n))) return '';
  var v = Number(n), neg = v < 0;
  var s = Math.abs(v).toFixed(maxFrac === undefined ? 3 : maxFrac);
  if (s.indexOf('.') >= 0) s = s.replace(/\.?0+$/, '');
  var parts = s.split('.');
  var i = parts[0].length >= 4 ? parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : parts[0];
  return (neg ? '-' : '') + i + (parts[1] ? '.' + parts[1] : '');
}

/** "dd/mm HH:MM" của một thời điểm ISO (+07:00) */
function fmtShortVN_(iso) {
  var s = String(iso || '');
  return s.length >= 16 ? s.slice(8, 10) + '/' + s.slice(5, 7) + ' ' + s.slice(11, 16) : '';
}

/* ---------------- Ngưỡng, cân bằng ---------------- */

/** Ngưỡng chung theo loại (%): {ELECTRICITY, WATER} — thiếu/sai → mặc định */
function lossTolCfg_() {
  var out = {};
  UTILITY_TYPES_.forEach(function (t) {
    var v = setting_(LOSS_TOL_KEY_[t]);
    var n = Number(v);
    out[t] = v !== null && v !== '' && v !== undefined && isFinite(n) && n >= 0 && n <= 50 ? n : LOSS_TOL_DEFAULT_[t];
  });
  return out;
}

/** Ngưỡng (%) nhập vào: 0–50, làm tròn 0,1; trống/sai → null */
function lossTolNum_(v) {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null;
  var n = Number(String(v).replace(',', '.'));
  if (!isFinite(n) || n < 0 || n > 50) return null;
  return Math.round(n * 10) / 10;
}

/** Máy chủ đã chạy migrateSchema 1.6.0: Meters.loss_tol_pct, sheet BalanceNotes */
function balReady_(st) {
  try {
    var v = st ? stateGet_(st, 'schema_version', '') : sysStateCached_().schema_version;
    return cmpVersion_(v || '0', METER_BAL_SCHEMA_) >= 0;
  } catch (e) { return false; }
}

/** Ngưỡng của một đồng hồ tổng: riêng (Meters.loss_tol_pct) nếu có, không thì ngưỡng chung của loại (tháng đã chốt: lúc chốt) → {pct, own} */
function lossTolOf_(m, tolCfg) {
  var own = lossTolNum_(m.loss_tol_pct);
  return own !== null ? { pct: own, own: true } : { pct: ((m.__fz && m.__fz.tol) || tolCfg)[m.utility_type], own: false };
}

/** Nhánh trực tiếp của mỗi đồng hồ trong danh sách */
function meterKids_(meters) {
  var kids = {};
  meters.forEach(function (m) {
    if (!m.parent_meter_id || m.parent_meter_id === m.meter_id) return;
    (kids[m.parent_meter_id] = kids[m.parent_meter_id] || []).push(m);
  });
  Object.keys(kids).forEach(function (k) { kids[k].sort(function (a, b) { return String(a.meter_code).localeCompare(String(b.meter_code)); }); });
  return kids;
}

/**
 * Nhánh c (kết quả kỳ r) có mặt trong cân bằng của kỳ không: nhánh lắp sau kỳ hoặc đã ngừng trước kỳ thì không (không phải thiếu số, d1.52);
 * nhánh đang dùng mà chưa đọc lần nào thì vẫn tính (thiếu số — chưa biết nó dùng bao nhiêu).
 */
function kidIn_(d, c, r) { return !meterOut_(r) || (c.active !== false && d.firstMs[c.meter_id] === undefined); }

function r3_(x) { return Math.round(x * 1000) / 1000; }

/** Kết luận từ số tổng P, cộng nhánh S và ngưỡng tol: {loss, pct, status} */
function balanceVerdict_(P, S, tol) {
  var loss = r3_(P - S);
  if (!(P > 0)) return { loss: loss, pct: null, status: S > 0 ? 'UNDER' : 'OK' };
  var pct = Math.round(loss / P * 10000) / 100;
  return { loss: loss, pct: pct, status: pct > tol ? 'OVER' : (pct < -tol ? 'UNDER' : 'OK') };
}

/**
 * Cân bằng kỳ [a, b] cho các đồng hồ có nhánh trong `scope`. `calc` = scope + nhánh trực tiếp (để có số của nhánh ngoài phạm vi đang xem).
 * Dòng theo thứ tự cây: {meter_id, meter_code, name_vi, name_zh, utility_type, unit, level, consumption, children_n, children_sum, loss, pct,
 * tol, tol_own (ngưỡng riêng của đồng hồ), area_id, status: OK|OVER|UNDER|MISSING|OPEN, missing: [mã thiếu số],
 * children: [{meter_id, meter_code, name_vi, name_zh, consumption, status}]}
 */
function meterBalance_(d, calc, scope, a, b, W, nowMs, tolCfg) {
  var kids = meterKids_(calc);
  var byId = {};
  calc.forEach(function (m) { byId[m.meter_id] = m; });
  var memo = {};
  var per = function (m) { return memo[m.meter_id] || (memo[m.meter_id] = meterPeriod_(d, m, a, b, W, nowMs)); };
  var inScope = {};
  scope.forEach(function (m) { inScope[m.meter_id] = true; });
  var level = function (m) {
    var n = 0, x = m, seen = {};
    while (x && x.parent_meter_id && inScope[x.parent_meter_id] && byId[x.parent_meter_id] && !seen[x.meter_id] && n < 10) { seen[x.meter_id] = true; x = byId[x.parent_meter_id]; n++; }
    return n;
  };
  var rows = {};
  scope.forEach(function (m) {
    if (!kids[m.meter_id] || rows[m.meter_id]) return;
    var p = per(m);
    var ch = kids[m.meter_id].map(function (c) { return { m: c, r: per(c) }; }).filter(function (x) { return kidIn_(d, x.m, x.r); });
    if (!ch.length || meterOut_(p)) return;
    var tol = lossTolOf_(m, tolCfg);
    var row = {
      meter_id: m.meter_id, meter_code: m.meter_code, name_vi: m.name_vi || '', name_zh: m.name_zh || '', utility_type: m.utility_type,
      unit: m.unit || UTILITY_UNIT_[m.utility_type], level: level(m), consumption: p.status === 'OK' ? p.consumption : null,
      area_id: m.area_id || '', children_n: ch.length, children_sum: null, loss: null, pct: null, tol: tol.pct, tol_own: tol.own, status: 'OK', missing: [],
      children: ch.map(function (x) {
        return { meter_id: x.m.meter_id, meter_code: x.m.meter_code, name_vi: x.m.name_vi || '', name_zh: x.m.name_zh || '',
          consumption: x.r.status === 'OK' ? x.r.consumption : null, status: x.r.status };
      })
    };
    var all = [{ m: m, r: p }].concat(ch);
    if (all.some(function (x) { return x.r.status === 'OPEN_PERIOD'; })) row.status = 'OPEN';
    else {
      row.missing = all.filter(function (x) { return x.r.status !== 'OK'; }).map(function (x) { return x.m.meter_code; });
      if (row.missing.length) row.status = 'MISSING';
      else {
        var S = 0;
        ch.forEach(function (x) { S += x.r.consumption; });
        row.children_sum = r3_(S);
        var v = balanceVerdict_(p.consumption, S, row.tol);
        row.loss = v.loss; row.pct = v.pct; row.status = v.status;
      }
    }
    rows[m.meter_id] = row;
  });
  // Thứ tự cây: gốc (cha không là dòng khác) theo loại rồi mã, mỗi gốc kéo theo các dòng con của nó
  var out = [], done = {};
  var walk = function (id) {
    if (done[id] || !rows[id]) return;
    done[id] = true; out.push(rows[id]);
    (kids[id] || []).forEach(function (c) { walk(c.meter_id); });
  };
  Object.keys(rows).map(function (k) { return rows[k]; })
    .filter(function (r) { var m = byId[r.meter_id]; return !m.parent_meter_id || !rows[m.parent_meter_id]; })
    .sort(function (x, y) { return UTILITY_TYPES_.indexOf(x.utility_type) - UTILITY_TYPES_.indexOf(y.utility_type) || String(x.meter_code).localeCompare(String(y.meter_code)); })
    .forEach(function (r) { walk(r.meter_id); });
  Object.keys(rows).forEach(function (k) { if (!done[k]) { done[k] = true; out.push(rows[k]); } }); // vòng cha–con do sửa sheet tay
  return out;
}

/** Cân bằng một kỳ [a, b] của đồng hồ tổng m với các nhánh ch: {v (tổng), c (cộng nhánh), loss, pct, st: ok|over|under|none|open} */
function balancePoint_(d, m, ch, a, b, W, nowMs, tol) {
  var p = meterPeriod_(d, m, a, b, W, nowMs);
  var rs = ch.map(function (c) { return { m: c, r: meterPeriod_(d, c, a, b, W, nowMs) }; }).filter(function (x) { return kidIn_(d, x.m, x.r); });
  var out = { v: p.status === 'OK' ? p.consumption : null, c: null, loss: null, pct: null, st: 'none' };
  if (!rs.length) return out;
  if (p.status === 'OPEN_PERIOD' || rs.some(function (x) { return x.r.status === 'OPEN_PERIOD'; })) { out.st = 'open'; return out; }
  if (p.status !== 'OK' || rs.some(function (x) { return x.r.status !== 'OK'; })) return out;
  var S = 0;
  rs.forEach(function (x) { S += x.r.consumption; });
  var v = balanceVerdict_(p.consumption, S, tol);
  out.c = r3_(S); out.loss = v.loss; out.pct = v.pct; out.st = v.status === 'OK' ? 'ok' : v.status.toLowerCase();
  return out;
}

/** Cân bằng của m qua các kỳ [{k (nhãn: ngày | tháng), a, b}]: {<key>: [k], v, c, loss, pct, st}; kỳ sau hôm nay → future; không có nhánh → null */
function balanceSeries_(d, calc, m, key, periods, W, nowMs, tol, today) {
  var ch = meterKids_(calc)[m.meter_id] || [];
  if (!ch.length) return null;
  var out = { meter_id: m.meter_id, v: [], c: [], loss: [], pct: [], st: [] };
  out[key] = [];
  periods.forEach(function (x) {
    var o = x.a > today ? { v: null, c: null, loss: null, pct: null, st: 'future' } : balancePoint_(d, m, ch, x.a, x.b, W, nowMs, tol);
    out[key].push(x.k);
    ['v', 'c', 'loss', 'pct', 'st'].forEach(function (f) { out[f].push(o[f]); });
  });
  return out;
}

/**
 * Cân bằng từng ngày của một đồng hồ tổng (báo cáo lọc một đồng hồ có nhánh): mỗi ngày = kỳ [d, d] theo B1. Chỉ tham khảo (tổng và nhánh
 * thường đọc lệch giờ nhau) — kết luận dựa trên số cả tháng. {meter_id, days, v: [tổng], c: [cộng nhánh], loss, pct, st: ok|over|under|none|open|future}
 */
function meterBalanceDaily_(d, calc, m, a, b, W, nowMs, tol) {
  var days = [];
  for (var day = a; day <= b && days.length < METER_DAILY_MAX_DAYS_; day = addDaysIso_(day, 1)) days.push({ k: day, a: day, b: day });
  return balanceSeries_(d, calc, m, 'days', days, W, nowMs, tol, todayVN_());
}

/* ---------------- Dữ liệu báo cáo tháng ---------------- */

/** Tổng theo loại của các dòng kỳ (chỉ đồng hồ in_total): {consumption, unit, meters, ok, missing, open, partial, est (d1.36: số đồng hồ có số ước lượng)} */
function meterTotals_(rows) {
  var totals = {};
  UTILITY_TYPES_.forEach(function (ut) {
    var list = rows.filter(function (r) { return r.utility_type === ut && r.in_total; });
    if (!list.length) return;
    var sum = 0, missing = 0, open = 0, ok = 0, est = 0;
    list.forEach(function (r) {
      if (r.status === 'OK') { sum += r.consumption; ok++; if (r.estimated) est++; }
      else if (r.status === 'OPEN_PERIOD') open++;
      else if (!meterOut_(r)) missing++;
    });
    totals[ut] = { consumption: r3_(sum), unit: UTILITY_UNIT_[ut], meters: list.length, ok: ok, missing: missing, open: open, partial: missing > 0, est: est };
  });
  return totals;
}

/** Bộ lọc báo cáo: {ym, a, b, utility_type, area_id, meter_id} — ném VALIDATION_ERROR khi sai */
function meterReportFilters_(p) {
  var ym = String(p.ym || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw validationError_([fieldError_('ym', 'INVALID_VALUE')]);
  assertNotArchived_(ym, 'ym');
  if (p.utility_type !== undefined && p.utility_type !== '' && p.utility_type !== null && UTILITY_TYPES_.indexOf(p.utility_type) < 0) {
    throw validationError_([fieldError_('utility_type', 'INVALID_VALUE')]);
  }
  var pr = meterPeriodOf_('MONTH', ym + '-01');
  return { ym: ym, a: pr[0], b: pr[1], utility_type: p.utility_type || '', area_id: trimStr_(p.area_id), meter_id: trimStr_(p.meter_id) };
}

/** Mọi đồng hồ (chưa lưu trữ) */
function metersAll_() { return readRows_('Meters').filter(function (m) { return !m.archived_at; }); }

/**
 * Đồng hồ như trong tháng ym (d1.52): tháng đã chốt thì theo ảnh chụp lúc chốt (MonthLocks.summary_json.frz.ut, lockMeters_): đồng hồ tổng,
 * ngưỡng, đang dùng, cửa sổ W (m.__fz) — sửa đồng hồ sau khi chốt không đổi báo cáo đã ký; đồng hồ thêm sau khi chốt không có trong tháng đó.
 * Đồng hồ chuyển khu vực sau khi chốt: khu vực cũ (mv, d1.51), khu vực hiện tại ở m.__now. Dòng chốt trước d1.52 không có ảnh chụp đồng hồ.
 */
function metersInYm_(all, ym) {
  var rows = lockReady_() ? readRows_('MonthLocks').filter(function (l) { return l.ym === ym && !l.archived_at; }) : [];
  if (!rows.length) return all;
  var areasBy = areasById_();
  var locks = rows.filter(function (l) { return l.status === 'LOCKED' && l.summary_json && l.summary_json.frz && l.summary_json.frz.ut; });
  var out = [];
  all.forEach(function (m) {
    var a = mvAreaYm_(m.meter_id, ym, rows);
    var x = a === null || a === String(m.area_id || '') ? m : Object.assign({}, m, { area_id: a, __now: String(m.area_id || '') });
    var l = lockFrozenFor_(ym, x.area_id, locks, areasBy);
    if (l) {
      var ut = l.summary_json.frz.ut, z = ut.mt[m.meter_id];
      if (!z) return;
      x = Object.assign({}, x, { parent_meter_id: z[0], loss_tol_pct: z[1], active: z[2] === 1, __fz: ut });
    }
    out.push(x);
  });
  return out;
}

/**
 * Phạm vi báo cáo (tháng d1.10, năm d1.39): đồng hồ khu vực phụ trách theo loại / khu vực (gồm khu vực con) / một đồng hồ (đồng hồ đó + nhánh
 * trực tiếp). all: metersAll_ | metersInYm_. calc = phạm vi + nhánh trực tiếp ngoài phạm vi (cần số để cân bằng). → {byId, focus, scope, calc}
 */
function meterScope_(ctx, f, all) {
  var byId = {};
  all.forEach(function (m) { byId[m.meter_id] = m; });
  // Xem riêng một đồng hồ đã chuyển khu vực: người khu vực cũ và mới đều xem được tháng cũ
  var see = function (m) { return areaAllowed_(ctx.user, m.area_id) || (!!f.meter_id && m.__now !== undefined && areaAllowed_(ctx.user, m.__now)); };
  var focus = null;
  if (f.meter_id) {
    focus = byId[f.meter_id];
    if (!focus && !findOne_('Meters', 'meter_id', f.meter_id)) throw apiError_('NOT_FOUND');
    if (focus && !see(focus)) throw apiError_('FORBIDDEN');
  }
  var inArea = f.area_id ? areaDescendants_(f.area_id) : null;
  var scope = all.filter(function (m) {
    if (!see(m)) return false;
    if (f.utility_type && m.utility_type !== f.utility_type) return false;
    if (f.meter_id && !focus) return false;
    if (focus) return m.meter_id === focus.meter_id || m.parent_meter_id === focus.meter_id;
    return !inArea || inArea[m.area_id];
  });
  var inScope = {};
  scope.forEach(function (m) { inScope[m.meter_id] = true; });
  var calc = scope.concat(all.filter(function (m) { return !inScope[m.meter_id] && m.parent_meter_id && inScope[m.parent_meter_id]; }));
  return { byId: byId, focus: focus, scope: scope, calc: calc };
}

/** Thứ tự cây: đồng hồ tổng rồi các nhánh của nó (theo mã), trong từng loại; ids = đồng hồ có trong báo cáo (cấp giữa vắng mặt thì bỏ qua) */
function meterTreeOrder_(byId, ids) {
  var pathKey = function (m) {
    return meterUps_(m, byId, ids).reverse().map(function (id) { return String(byId[id].meter_code); }).concat([String(m.meter_code)]).join('\u0001');
  };
  return function (x, y) {
    var kx = pathKey(x), ky = pathKey(y);  // so sánh từng ký tự (localeCompare bỏ qua ký tự ngăn \u0001)
    return UTILITY_TYPES_.indexOf(x.utility_type) - UTILITY_TYPES_.indexOf(y.utility_type) || (kx < ky ? -1 : (kx > ky ? 1 : 0));
  };
}

/**
 * Các dòng của một kỳ [a, b] trong phạm vi sc (meterScope_): bỏ đồng hồ không thuộc kỳ (meterOut_: chưa bắt đầu, đã ngừng trước kỳ), xếp theo
 * cây. → {rows: [kết quả kỳ + mã, tên, loại, khu vực, in_total], scope (đồng hồ của các dòng), ids, ups (cấp trên có trong báo cáo)}
 */
function meterRowsOf_(d, sc, areas, a, b, W, nowMs) {
  var byId = sc.byId, ids = {}, ups = {}, rowBy = {};
  var scope = sc.scope.filter(function (m) {
    var r = meterPeriod_(d, m, a, b, W, nowMs);
    if (meterOut_(r)) return false;
    ids[m.meter_id] = true;
    rowBy[m.meter_id] = meterRowInfo_(d, r, m, byId, areas);
    return true;
  });
  scope.sort(meterTreeOrder_(byId, ids));
  scope.forEach(function (m) { ups[m.meter_id] = meterUps_(m, byId, ids); rowBy[m.meter_id].in_total = !ups[m.meter_id].length; });
  return { rows: scope.map(function (m) { return rowBy[m.meter_id]; }), scope: scope, ids: ids, ups: ups };
}

/** Thêm mã, tên, loại, khu vực, đồng hồ tổng, hệ số vào kết quả kỳ r của đồng hồ m */
function meterRowInfo_(d, r, m, byId, areas) {
  var segs = d.segsBy[m.meter_id] || [], ar = areas[m.area_id];
  r.meter_code = m.meter_code; r.name_vi = m.name_vi || ''; r.name_zh = m.name_zh || ''; r.utility_type = m.utility_type;
  r.area_id = m.area_id || ''; r.parent_meter_id = m.parent_meter_id || ''; r.active = m.active !== false;
  if (r.multiplier === null) r.multiplier = segs.length ? Number(segs[segs.length - 1].multiplier) : Number(m.multiplier);
  r.area_code = ar ? ar.area_code || '' : ''; r.area_vi = ar ? ar.name_vi || '' : ''; r.area_zh = ar ? ar.name_zh || '' : '';
  r.parent_code = m.parent_meter_id && byId[m.parent_meter_id] ? byId[m.parent_meter_id].meter_code : '';
  return r;
}

/**
 * Dữ liệu báo cáo tháng điện nước (dùng chung cho meter.report và meter.reportPdf). Chỉ đồng hồ khu vực phụ trách; đồng hồ đã ngừng có trong
 * các tháng nó còn được đọc. Lọc một đồng hồ: đồng hồ đó + các nhánh trực tiếp của nó. Tháng trước tính như báo cáo của chính tháng đó.
 */
function meterReportData_(ctx, p) {
  assertMeterReady_();
  var f = meterReportFilters_(p);
  var a = f.a, b = f.b;
  var W = windowHours_();
  var nowMs = nowEffMs_();
  var pa = meterPeriodOf_('MONTH', addDaysIso_(a, -1));
  var all = metersAll_();
  var sc = meterScope_(ctx, f, metersInYm_(all, f.ym)), sp = meterScope_(ctx, f, metersInYm_(all, pa[0].slice(0, 7)));
  var focus = sc.focus, calc = sc.calc;
  var d = meterDataRange_(calc.concat(sp.scope), boundaryMs_(pa[0]), boundaryMs_(addDaysIso_(b, 1)) + 86400000);
  var areas = {};
  readRows_('Areas').forEach(function (x) { areas[x.area_id] = x; });
  var cur = meterRowsOf_(d, sc, areas, a, b, W, nowMs);
  var rows = cur.rows, scope = cur.scope, ids = cur.ids;
  var prevRows = meterRowsOf_(d, sp, areas, pa[0], pa[1], W, nowMs).rows;
  // Mọi đồng hồ theo ảnh chụp lúc chốt: cửa sổ chốt kỳ, mã biểu mẫu của tháng đó
  var fz = scope.length && scope.every(function (m) { return m.__fz; }) ? scope[0].__fz : null;
  var tolCfg = fz ? fz.tol : lossTolCfg_();
  var balance = meterBalance_(d, calc, scope, a, b, W, nowMs, tolCfg);
  var bd = null;
  if (focus && ids[focus.meter_id]) bd = meterBalanceDaily_(d, calc, focus, a, b, W, nowMs, lossTolOf_(focus, tolCfg).pct);
  balanceNotesAttach_(balance, f.ym);
  var types = UTILITY_TYPES_.filter(function (t) {
    return (!f.utility_type || f.utility_type === t) && rows.some(function (r) { return r.utility_type === t; });
  });
  var area = f.area_id ? areas[f.area_id] : null;
  return {
    ym: f.ym, period_start: a, period_end: b, prev_start: pa[0], prev_end: pa[1], window_hours: fz ? fz.w : W, today: todayVN_(),
    generated_at: isoVN_(now_()), generated_by_name: ctx.user.display_name || '',
    form_code: fz ? fz.c : trimStr_(setting_('utility_form_code')), logo_rev: reportLogoRev_(),
    filters: {
      utility_type: f.utility_type, area_id: f.area_id, meter_id: f.meter_id,
      area: area ? { area_code: area.area_code || '', name_vi: area.name_vi || '', name_zh: area.name_zh || '' } : null,
      meter: focus ? { meter_code: focus.meter_code, name_vi: focus.name_vi || '', name_zh: focus.name_zh || '', utility_type: focus.utility_type } : null
    },
    types: types, tol: tolCfg, rows: rows, totals: meterTotals_(rows), prev_totals: meterTotals_(prevRows),
    daily: meterDaily_(d, scope, cur.ups, a, b, W, nowMs), balance: balance, balance_daily: bd
  };
}

/** meter.report — dữ liệu báo cáo tháng (xem trước, Excel trên máy) */
function meterReport_(ctx) {
  return meterReportData_(ctx, ctx.req.payload || {});
}

/* ---------------- PDF ---------------- */

/** Thống kê theo ngày của một loại: số ngày đủ số, trung bình ngày đủ số, ngày cao nhất */
function utilDailyStats_(daily, ut) {
  var t = daily && daily.totals && daily.totals[ut];
  if (!t) return null;
  var n = 0, sum = 0, max = null, maxDay = '', est = 0;
  t.v.forEach(function (v, i) {
    if (v !== null && t.e && t.e[i]) est++;
    if (v === null || t.st[i] !== 'ok') return;
    n++; sum += v;
    // Ngày cao nhất chỉ xét ngày có số đọc thật (số ước lượng do người dùng tự chia, d1.36)
    if (!(t.e && t.e[i]) && (max === null || v > max)) { max = v; maxDay = daily.days[i]; }
  });
  var past = daily.days.filter(function (x, i) { return t.st[i] !== 'future'; }).length;
  return { ok: n, days: past, avg: n ? r3_(sum / n) : null, max: max, maxDay: maxDay, est: est };
}

/** Nhãn hai dòng (Việt / Trung) cho tiêu đề cột */
function pdfHl_(key, vars) { var x = lab_(key, vars).split(' · '); return x[0] + '\n' + (x[1] || ''); }

/** Ngày + thứ: "05/10 CN 周日" */
function utilDayLabel_(iso) {
  var wd = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))).getUTCDay() || 7;
  var w = LABELS['wd_short.' + wd] || ['', ''];
  return iso.slice(8, 10) + '/' + iso.slice(5, 7) + ' ' + w[0] + ' 周' + w[1];
}

/** Ô số của một ngày: số (≈ = có số ước lượng, d1.36; * = thiếu một phần); ngày chưa tới → trống; chưa chốt → …; thiếu số đo → — */
function utilDayCell_(v, st, est) {
  if (v !== null && v !== undefined) return (est ? '≈' : '') + fmtQty_(v) + (st === 'partial' ? '*' : '');
  if (st === 'FUTURE' || st === 'future') return '';
  if (st === 'OPEN_PERIOD' || st === 'open') return '…';
  return '—';
}

/** Ảnh biểu đồ app gửi kèm (PNG base64) → Blob; sai/thiếu → null (PDF vẫn dựng, không ảnh) */
function reportChartBlob_(b64) {
  if (typeof b64 !== 'string' || !b64 || b64.length > PDF_CHART_MAX_B64_) return null;
  try {
    var bytes = b64d_(b64);
    if (!bytes.length || !magicOk_(bytes, 'image/png')) return null;
    return Utilities.newBlob(bytes, 'image/png', 'chart.png');
  } catch (e) { return null; }
}

/** Chèn ảnh biểu đồ vừa bề ngang trang (giữ tỷ lệ); maxPt = chiều cao tối đa (pt) — cao hơn thì thu nhỏ cả ảnh, căn giữa */
function pdfChartImage_(pd, blob, maxPt) {
  var p = pd.body.appendParagraph('');
  pdfPara_(p, { align: 'CENTER', before: maxPt ? 3 : 6, after: 2 });
  var img = p.appendInlineImage(blob);
  var w0 = img.getWidth(), h0 = img.getHeight();
  var w = Math.floor(pd.width / 0.75) - 4;
  var h = w0 && h0 ? Math.max(1, Math.round(w * h0 / w0)) : Math.round(w / 3.6);
  var maxPx = maxPt ? Math.round(maxPt / 0.75) : 0;
  if (maxPx && h > maxPx) { w = Math.max(1, Math.round(w * maxPx / h)); h = maxPx; }
  img.setWidth(w).setHeight(h);
  return img;
}

/**
 * Lưới theo ngày dùng chung (bảng theo ngày, cân bằng theo ngày): kẻ khung mọi ô, cột Ngày nền nhạt, hàng chẵn xen kẽ, Chủ nhật chữ ngày nhạt,
 * giờ đọc sau số chữ nhạt nhỏ; bảng ≤ 4 cột chia hai nửa cạnh nhau (1–16 | 17–31). mark(i) → [[cột, màu, đậm]] tô riêng ô của ngày i.
 */
function pdfDayGrid_(pd, days, head, types, rowOf, mark, o) {
  o = o || {};
  var nc = head.length;
  var split = o.split !== undefined ? !!o.split : nc <= 4 && days.length > 10;
  var half = split ? Math.ceil(days.length / 2) : days.length;
  var blank = head.map(function () { return ''; });
  var cells = [split ? head.concat(head) : head];
  var dayAt = [];
  for (var i = 0; i < half; i++) {
    var left = rowOf(i);
    if (split) {
      var j = i + half;
      cells.push(left.concat(j < days.length ? rowOf(j) : blank));
      dayAt.push([i, j < days.length ? j : -1]);
    } else { cells.push(left); dayAt.push([i, -1]); }
  }
  var t = pdfAppendTable_(pd, cells);
  t.setBorderWidth(1).setBorderColor(PDF_C_.grid);
  var wHalf = split ? Math.floor(pd.width / 2) : pd.width;
  var wDay = Math.round(wHalf * (o.wFirst || (nc <= 2 ? 0.5 : (nc >= 4 ? 0.3 : 0.36))));
  var wNum = Math.floor((wHalf - wDay) / (nc - 1));
  var widths = [wDay];
  for (var k = 1; k < nc; k++) widths.push(wNum);
  if (split) widths = widths.concat(widths.slice());
  widths.forEach(function (w, x) { t.setColumnWidth(x, w); });
  var fs = 8;
  pdfText_(t, fs, PDF_C_.ink);
  var ncol = widths.length;
  var colOf = function (c) { return split && c >= nc ? c - nc : c; };
  var hr = t.getRow(0);
  pdfText_(hr, 7, PDF_C_.navy, true);
  for (var c = 0; c < ncol; c++) {
    var hc = hr.getCell(c);
    pdfCellPad_(hc, 2, 4);
    hc.setBackgroundColor(PDF_C_.head);
    hc.setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
    if (types[colOf(c)] === 'num') pdfCellAlign_(hc, 'RIGHT');
  }
  var timeRe = /  (\d\d:\d\d)$/;
  for (var r = 1; r < cells.length; r++) {
    if (!pdfTimeLeft_(pd)) break;
    var row = t.getRow(r);
    for (var c2 = 0; c2 < ncol; c2++) {
      var cell = row.getCell(c2);
      var cc = colOf(c2);
      pdfCellPad_(cell, 1.5, 4);
      if (cc === 0) cell.setBackgroundColor(PDF_C_.tile);
      else if (r % 2 === 0) cell.setBackgroundColor(PDF_C_.zebra);
      if (types[cc] !== 'num') continue;
      pdfCellAlign_(cell, 'RIGHT');
      // Giờ đọc sau chỉ số ("1 993 818  07:36"): chữ nhạt, nhỏ hơn
      var tm = timeRe.exec(cells[r][c2]);
      if (tm) {
        var txt = cell.getChild(0).asParagraph().editAsText();
        var s0 = cells[r][c2].length - tm[1].length, s1 = cells[r][c2].length - 1;
        txt.setForegroundColor(s0, s1, PDF_C_.muted);
        txt.setFontSize(s0, s1, 7);
      }
    }
    [[dayAt[r - 1][0], 0], [dayAt[r - 1][1], split ? nc : -1]].forEach(function (x) {
      if (x[0] < 0 || x[1] < 0) return;
      if (/ CN /.test(cells[r][x[1]])) pdfText_(row.getCell(x[1]), fs, PDF_C_.muted);
      (mark ? mark(x[0]) || [] : []).forEach(function (mk) { pdfText_(row.getCell(x[1] + mk[0]), fs, mk[1], !!mk[2]); });
    });
  }
  return t;
}

/**
 * Bảng theo ngày của một loại: một đồng hồ → [Ngày | Chỉ số đầu ngày (giờ đọc) | Tiêu thụ]; 2–4 đồng hồ → [Ngày | từng đồng hồ | Tổng];
 * nhiều hơn → [Ngày | Tổng]. Ngày cao nhất in đậm.
 */
function utilDailyTable_(pd, daily, ut) {
  var tot = daily.totals[ut];
  if (!tot) return null;
  var days = daily.days, unit = tot.unit;
  var ms = daily.meters.filter(function (m) { return m.utility_type === ut; });
  var head, types, rowOf;
  if (ms.length === 1) {
    var m = ms[0];
    head = [pdfHl_('rpt.col_date'), pdfHl_('mr.day_open'), pdfHl_('mr.day_use') + ' (' + unit + ')'];
    types = ['text', 'num', 'num'];
    rowOf = function (i) {
      return [utilDayLabel_(days[i]), m.o[i] === null ? utilDayCell_(null, m.s[i] === 'FUTURE' ? 'FUTURE' : 'x') : (m.oe && m.oe[i] ? '≈' : '') + fmtQty_(m.o[i]) + (m.t[i] ? '  ' + m.t[i] : ''), utilDayCell_(m.v[i], m.s[i], m.e && m.e[i])];
    };
  } else if (ms.length <= 4) {
    head = [pdfHl_('rpt.col_date')].concat(ms.map(function (x) { return x.meter_code + (x.in_total ? '' : ' ↳'); })).concat([pdfHl_('mr.day_total') + ' (' + unit + ')']);
    types = ['text'].concat(ms.map(function () { return 'num'; })).concat(['num']);
    rowOf = function (i) { return [utilDayLabel_(days[i])].concat(ms.map(function (x) { return utilDayCell_(x.v[i], x.s[i], x.e && x.e[i]); })).concat([utilDayCell_(tot.v[i], tot.st[i], tot.e && tot.e[i])]); };
  } else {
    head = [pdfHl_('rpt.col_date'), pdfHl_('mr.day_total') + ' (' + unit + ')'];
    types = ['text', 'num'];
    rowOf = function (i) { return [utilDayLabel_(days[i]), utilDayCell_(tot.v[i], tot.st[i], tot.e && tot.e[i])]; };
  }
  var st = utilDailyStats_(daily, ut);
  var nc = head.length;
  return pdfDayGrid_(pd, days, head, types, rowOf, function (i) {
    return st && st.maxDay && days[i] === st.maxDay ? [[nc - 1, PDF_C_.navy, true]] : [];
  });
}

/** "200 (2 %)" — chênh lệch kèm tỷ lệ */
function balLossText_(loss, pct) {
  if (loss === null || loss === undefined) return '—';
  return fmtQty_(loss) + (pct === null || pct === undefined ? '' : ' (' + fmtQty_(pct, 2) + ' %)');
}

function balColor_(st) {
  return st === 'OK' ? PDF_C_.good : (st === 'OVER' || st === 'UNDER' ? PDF_C_.bad : PDF_C_.muted);
}

/** Bảng Cân bằng tổng – nhánh của một loại (một dòng mỗi đồng hồ có nhánh, thụt theo cấp) */
function utilBalanceTable_(pd, rows, unit, o) {
  var head = [lab_('bal.col.main'), lab_('bal.col.total') + ' (' + unit + ')', lab_('bal.col.children'), lab_('bal.col.loss'), lab_('bal.col.tol'), lab_('bal.col.result')];
  var data = rows.map(function (r) {
    var name = new Array(r.level * 2 + 1).join(' ') + (r.level ? '↳ ' : '') + r.meter_code + (r.name_vi ? ' · ' + r.name_vi : '') + '\n' + lab_('bal.n_children', { N: r.children_n });
    var res = lab_('balance_status.' + r.status) + (r.status === 'MISSING' && r.missing.length ? '\n' + lab_('bal.missing', { C: r.missing.slice(0, 4).join(', ') + (r.missing.length > 4 ? '…' : '') }) : '');
    return [name, r.consumption === null ? '—' : fmtQty_(r.consumption), r.children_sum === null ? '—' : fmtQty_(r.children_sum),
      balLossText_(r.loss, r.pct), fmtQty_(r.tol, 1) + ' %' + (r.tol_own ? '\n' + lab_('bal.tol_own') : ''), res];
  });
  return pdfTable_(pd, head, data, ['text', 'num', 'num', 'num', 'num', 'text'], {
    fontSize: 7, pad: !!(o && o.pad),
    cellColor: function (i, c) { return c === 5 ? balColor_(rows[i].status) : (c === 3 && (rows[i].status === 'OVER' || rows[i].status === 'UNDER') ? PDF_C_.bad : null); }
  });
}

/** Cách xử lý thất thoát Trưởng bộ phận đã ghi (d1.27): Đồng hồ tổng | Kết quả lúc ghi | Cách xử lý | Người ghi, ngày */
function utilBalanceNotes_(pd, rows) {
  var list = rows.filter(function (r) { return r.note; });
  if (!list.length) return;
  pdfHeading_(pd, lab_('bal.notes_title'), 6);
  var head = [lab_('bal.col.main'), lab_('bal.col.result'), lab_('bal.col.resolution'), lab_('bal.col.noted_by')];
  var data = list.map(function (r) {
    var n = r.note;
    var res = lab_('balance_status.' + n.status).split(' · ')[0] + (n.pct === null || n.pct === undefined || n.pct === '' ? '' : ' ' + fmtQty_(n.pct, 2) + ' %');
    return [r.meter_code + (r.name_vi ? ' · ' + r.name_vi : ''), res, [n.resolution_vi, n.resolution_zh].filter(String).join('\n'),
      (n.resolved_by_name || '') + '\n' + fmtDateVN_(n.resolved_at)];
  });
  pdfTable_(pd, head, data, ['text', 'text', 'text', 'text'], { fontSize: 7 });
}

/** Phân bổ theo nhánh (lọc một đồng hồ tổng): 10 nhánh dùng nhiều nhất, còn lại gộp, cộng phần thất thoát */
function utilBalanceShare_(pd, row, ut) {
  if (!row || !(row.consumption > 0) || row.status === 'MISSING' || row.status === 'OPEN') return;
  var unit = row.unit;
  var list = row.children.filter(function (x) { return x.consumption !== null; }).sort(function (a, b) { return b.consumption - a.consumption; });
  var pct = function (v) { return fmtQty_(Math.round(v / row.consumption * 1000) / 10, 1) + ' %'; };
  var items = list.slice(0, 10).map(function (x) { return { label: x.meter_code + (x.name_vi ? ' · ' + x.name_vi : ''), value: x.consumption, text: fmtQty_(x.consumption) + ' ' + unit + ' · ' + pct(x.consumption) }; });
  if (list.length > 10) {
    var rest = 0;
    list.slice(10).forEach(function (x) { rest += x.consumption; });
    items.push({ label: lab_('bal.others', { N: list.length - 10 }), value: rest, text: fmtQty_(rest) + ' ' + unit + ' · ' + pct(rest) });
  }
  if (row.loss > 0) items.push({ label: lab_('bal.loss'), value: row.loss, light: true, text: fmtQty_(row.loss) + ' ' + unit + ' · ' + pct(row.loss) });
  pdfBars_(pd, lab_('bal.share') + ' · ' + row.meter_code, items, ut === 'WATER' ? PDF_C_.water : PDF_C_.elec, PDF_C_.bad);
}

/** Cân bằng theo ngày của đồng hồ tổng đang lọc: Ngày | Tổng | Cộng nhánh | Chênh lệch (%) — ngày vượt ngưỡng chữ đỏ (tham khảo) */
function utilBalanceDaily_(pd, bd, unit) {
  var cell = function (v, st) { return v !== null && v !== undefined ? fmtQty_(v) : (st === 'future' ? '' : (st === 'open' ? '…' : '—')); };
  var head = [pdfHl_('rpt.col_date'), pdfHl_('bal.col.total') + ' (' + unit + ')', pdfHl_('bal.col.children'), pdfHl_('bal.col.loss')];
  return pdfDayGrid_(pd, bd.days, head, ['text', 'num', 'num', 'num'], function (i) {
    return [utilDayLabel_(bd.days[i]), cell(bd.v[i], bd.st[i]), cell(bd.c[i], bd.st[i]), bd.loss[i] === null ? cell(null, bd.st[i]) : balLossText_(bd.loss[i], bd.pct[i])];
  }, function (i) { return bd.st[i] === 'over' || bd.st[i] === 'under' ? [[3, PDF_C_.bad, true]] : []; });
}

/** Bảng chi tiết đồng hồ của một loại: mã, tên (khu vực), số đầu/cuối kỳ (giờ đọc), hệ số, tiêu thụ, trạng thái */
function utilMeterTable_(pd, rows, o) {
  var head = [lab_('ut.col.meter'), lab_('mr.col.opening'), lab_('mr.col.closing'), lab_('ut.multiplier'), lab_('ut.col.use'), lab_('col.status')];
  var val = function (v, at, est) { return v === null || v === undefined || v === '' ? '' : (est ? '≈' : '') + fmtQty_(v) + (at ? '\n' + fmtShortVN_(at) : ''); };
  var data = rows.map(function (r) {
    var name = (r.in_total ? '' : '↳ ') + r.meter_code + (r.name_vi || r.name_zh ? ' · ' + (r.name_vi || r.name_zh) : '') +
      (r.area_vi || r.area_code ? '\n' + (r.area_code ? r.area_code + ' ' : '') + (r.area_vi || '') : '');
    var st = lab_('utility_status.' + r.status).split(' · ')[0] + (r.missing_side ? ' (' + lab_('missing_side.' + r.missing_side).split(' · ')[0] + ')' : '') +
      (r.active ? '' : '\n' + lab_('ut.inactive').split(' · ')[0]);
    return [name, val(r.opening_value, r.opening_at, r.opening_est), val(r.closing_value, r.closing_at, r.closing_est), fmtQty_(r.multiplier),
      r.consumption === null || r.consumption === undefined ? '—' : (r.estimated ? '≈' : '') + fmtQty_(r.consumption) + ' ' + (r.unit || ''), st];
  });
  return pdfTable_(pd, head, data, ['text', 'num', 'num', 'num', 'num', 'text'], {
    numbered: true, fontSize: 7, empty: lab_('mr.no_meters'), pad: !!(o && o.pad),
    cellColor: function (i, c) { var s = rows[i].status; return c === 5 ? (s === 'OK' ? PDF_C_.good : (s === 'MISSING_READING' || s === 'NEEDS_REVIEW' ? PDF_C_.bad : PDF_C_.muted)) : null; }
  });
}

/** Ô tóm tắt của một loại: tiêu thụ tháng, trung bình ngày, ngày cao nhất, số ngày đủ số, tháng trước, thất thoát (một đồng hồ tổng) */
function utilTiles_(data, ut) {
  var unit = UTILITY_UNIT_[ut];
  var t = data.totals[ut];
  var tiles = [];
  if (t) {
    var none = !t.ok;
    tiles.push({
      label: lab_('mr.month_use'),
      value: none ? lab_(t.open ? 'utility_status.OPEN_PERIOD' : 'mr.no_valid') : fmtQty_(t.consumption) + ' ' + unit,
      note: !none && (t.partial || t.open) ? lab_('mr.partial_n', { N: t.missing + t.open, M: t.meters }) : lab_('mr.meters_n', { N: t.meters })
    });
  }
  var st = utilDailyStats_(data.daily, ut);
  if (st) {
    tiles.push({ label: lab_('mr.daily_avg'), value: st.avg === null ? '—' : fmtQty_(st.avg, 1) + ' ' + unit });
    tiles.push({ label: lab_('mr.daily_max'), value: st.max === null ? '—' : fmtQty_(st.max) + ' ' + unit, note: st.maxDay ? fmtDateVN_(st.maxDay) : '' });
    tiles.push({ label: lab_('mr.daily_ok'), value: st.ok + '/' + st.days });
    if (st.est) tiles.push({ label: lab_('mr.est_days'), value: String(st.est), note: lab_('mr.est_days_note') });
  }
  var pv = (data.prev_totals || {})[ut];
  if (pv && pv.ok && !pv.partial && !pv.open) tiles.push({ label: lab_('mr.prev_month'), value: fmtQty_(pv.consumption) + ' ' + unit, note: data.prev_start.slice(5, 7) + '/' + data.prev_start.slice(0, 4) });
  var bal = (data.balance || []).filter(function (r) { return r.utility_type === ut; });
  if (bal.length === 1) {
    var b0 = bal[0];
    tiles.push({ label: lab_('bal.tile'), value: b0.loss === null ? lab_('balance_status.' + b0.status) : fmtQty_(b0.loss) + ' ' + unit + (b0.pct === null ? '' : ' · ' + fmtQty_(b0.pct, 2) + ' %'),
      note: b0.loss === null ? '' : lab_('balance_status.' + b0.status) + ' (' + lab_('bal.col.tol') + ' ' + fmtQty_(b0.tol, 1) + ' %)' });
  }
  return tiles;
}

/** Dòng thông tin bên trái của báo cáo: tháng, khu vực, đồng hồ đang lọc */
function utilFilterLines_(data) {
  var f = data.filters || {};
  var lines = [[lab_('rpt.month'), data.ym.slice(5, 7) + '/' + data.ym.slice(0, 4)]];
  var ar = f.area;
  lines.push([lab_('rpt.area'), ar ? (ar.area_code ? ar.area_code + ' · ' : '') + (ar.name_vi || '') + (ar.name_zh ? ' · ' + ar.name_zh : '') : lab_('mr.all_areas')]);
  if (f.meter) lines.push([lab_('ut.meter'), f.meter.meter_code + (f.meter.name_vi ? ' · ' + f.meter.name_vi : '')]);
  return lines;
}

/** Một trang Điện hoặc Nước */
function utilPage_(pd, data, ut, code, chartBlob, first) {
  var unit = UTILITY_UNIT_[ut];
  var tp = LABELS['mr.title'] || ['', ''];
  var ul = LABELS['utility_type.' + ut] || ['', ''];
  var p0 = first ? pd.body.getParagraphs()[0] : pd.body.appendParagraph('');
  p0.setText(tp[0].toUpperCase() + ' — ' + ul[0].toUpperCase());
  pdfPara_(p0, { align: 'CENTER', after: 2, text: true, size: 15, color: PDF_C_.navy, bold: true });
  var p1 = pd.body.appendParagraph(tp[1] + ' — ' + ul[1]);
  pdfPara_(p1, { align: 'CENTER', after: 8, text: true, size: 12, color: ut === 'WATER' ? PDF_C_.water : PDF_C_.elec, bold: true });
  var gen = fmtDateVN_(data.generated_at) + ' ' + String(data.generated_at).slice(11, 16);
  pdfMeta_(pd, utilFilterLines_(data), (data.form_code ? [[lab_('rpt.form_code'), data.form_code]] : []).concat([
    [lab_('rpt.number'), code], [lab_('rpt.generated_at'), gen], [lab_('rpt.prepared_by'), data.generated_by_name]
  ]));
  pdfTiles_(pd, utilTiles_(data, ut));
  if (chartBlob) {
    try { pdfChartImage_(pd, chartBlob); } catch (e) { /* ảnh lỗi: PDF vẫn dựng, không ảnh */ }
  }
  var bal = (data.balance || []).filter(function (r) { return r.utility_type === ut; });
  var bd = data.balance_daily && bal.length === 1 && bal[0].meter_id === data.balance_daily.meter_id ? data.balance_daily : null;
  if (bal.length) {
    pdfHeading_(pd, lab_('bal.title'), 6);
    utilBalanceTable_(pd, bal, unit);
    utilBalanceNotes_(pd, bal);
  }
  if (bd) {
    utilBalanceShare_(pd, bal[0], ut);
    pdfHeading_(pd, lab_('bal.daily_title') + '  ·  ' + unit, 6);
    utilBalanceDaily_(pd, bd, unit);
  } else if (data.daily && data.daily.totals && data.daily.totals[ut]) {
    pdfHeading_(pd, lab_('mr.by_day') + '  ·  ' + unit, 6);
    utilDailyTable_(pd, data.daily, ut);
  }
  pdfHeading_(pd, lab_('mr.meters_detail'), 6);
  utilMeterTable_(pd, data.rows.filter(function (r) { return r.utility_type === ut; }));
  var notes = ['mr.note.rule', 'mr.note.daily'];
  var tt = data.daily && data.daily.totals && data.daily.totals[ut];
  if (tt && tt.st.indexOf('partial') >= 0) notes.push('mr.note.partial_day');
  if ((tt && tt.e && tt.e.indexOf(1) >= 0) || data.rows.some(function (r) { return r.utility_type === ut && r.estimated; })) notes.push('mr.note.est');
  if (bal.length) notes.push('bal.note');
  pdfNote_(pd, notes.map(function (n) { return lab_(n); }).join('  ·  '));
  pdfNote_(pd, lab_('ut.window_note', { W: data.window_hours }));
  pdfSign_(pd, data.generated_by_name);
}

/**
 * meter.reportPdf {ym, utility_type?, area_id?, meter_id?, charts?} — PDF báo cáo tháng điện nước, mỗi loại một trang A4 dọc.
 * Không có đồng hồ nào → NO_DATA. Trả {file_name, report_code, mime_type, content_b64}.
 */
function meterReportPdf_(ctx) {
  var p = ctx.req.payload || {};
  var data = meterReportData_(ctx, p);
  if (!data.types.length) throw validationError_([fieldError_('ym', 'NO_DATA')]);
  var code = withWriteLock_(function () {
    var st = readState_(), su = {};
    var c = allocCode_(st, su, 'REPORT');
    stateWrite_(st, su, ctx.user.user_id);
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'meter.reportPdf', entity_type: 'METER', entity_id: data.filters.meter_id || '',
      before_json: null, after_json: { report_code: c, ym: data.ym, utility_type: data.filters.utility_type, area_id: data.filters.area_id, meter_id: data.filters.meter_id },
      operation_id: '', auth_basis: authBasis_(ctx) });
    return c;
  });
  var charts = p.charts && typeof p.charts === 'object' ? p.charts : {};
  var tp = LABELS['mr.title'] || ['', ''];
  var gen = fmtDateVN_(data.generated_at) + ' ' + String(data.generated_at).slice(11, 16);
  var footer = (data.form_code ? data.form_code + ' · ' : '') + tp[0] + ' · ' + code + ' · ' + lab_('rpt.generated_at') + ' ' + gen;
  var pd = pdfStart_({ wide: false, footer: footer });
  try {
    data.types.forEach(function (ut, i) {
      if (i) pd.body.appendPageBreak();
      utilPage_(pd, data, ut, code, reportChartBlob_(charts[ut]), i === 0);
    });
  } catch (e) {
    try { DriveApp.getFileById(pd.doc.getId()).setTrashed(true); } catch (e2) { /* bỏ qua */ }
    throw e;
  }
  var bytes = pdfFinish_(pd);
  var tag = data.filters.meter ? data.filters.meter.meter_code : (data.filters.utility_type === 'ELECTRICITY' ? 'dien' : (data.filters.utility_type === 'WATER' ? 'nuoc' : 'dien-nuoc'));
  return { file_name: code + '_' + tag + '_' + data.ym + '.pdf', report_code: code, mime_type: 'application/pdf', content_b64: b64_(bytes) };
}

// ===== 36_forms.js =====
/* 36_forms: bộ mẫu "Biểu kiểm tra & bảo dưỡng" — dựng từ 12 biểu Excel năm 2027 người dùng gửi (05/12/2026).
 * TỆP DỮ LIỆU sinh bằng script từ các biểu (hạng mục, tiêu chuẩn, phương pháp, cách kiểm tra và xử lý khi không đạt ở trang
 * "HD kiểm tra"); sửa chữ ở đây hoặc ở màn Sửa mẫu của app. Dùng chung cơ chế bộ mẫu ISO (27_iso): template.isoList {set:'FORMS'},
 * template.isoSeed nhận khóa KB-xx (template_id cố định từ khóa, không tạo trùng).
 * Phiên 1 (d1.11): PHẦN KIỂM TRA HẰNG NGÀY của 11 biểu (mẫu theo ngày, nghỉ theo lịch công ty: Chủ nhật, lễ, Tết không kiểm, không
 * báo bỏ sót) + biểu chạy thử hằng tuần máy phát (KB-09, theo tuần). Hạng mục ghi ký hiệu như biểu: ✓ Đạt · ✗ Không đạt (bắt ghi
 * giá trị đo / hiện tượng, báo Trưởng bộ phận) · △ Đã điều chỉnh, sửa (Cần chú ý) · ○ Đã vệ sinh · ● Đã thay linh kiện · B Máy dừng.
 * Phần BẢO DƯỠNG ĐỊNH KỲ theo Kế hoạch năm: Phiên 2. */

/** Ký hiệu ghi biểu (chú thích trên biểu giấy) */
var FORM_SYM_CHOICES_ = [
  { code: 'OK', sym: '✓', vi: 'Đạt', zh: '正常', result: 'OK' },
  { code: 'NG', sym: '✗', vi: 'Không đạt', zh: '异常', result: 'FAIL' },
  { code: 'ADJ', sym: '△', vi: 'Đã điều chỉnh, sửa', zh: '已调整维修', result: 'WARN' },
  { code: 'CLEAN', sym: '○', vi: 'Đã vệ sinh', zh: '已清洁', result: 'OK' },
  { code: 'REPL', sym: '●', vi: 'Đã thay linh kiện', zh: '已更换零件', result: 'OK' },
  { code: 'STOP', sym: 'B', vi: 'Máy dừng, dự phòng', zh: '停机备用', result: 'OK' }
];
/** Biểu chạy thử máy phát: không có B, thêm MĐ (tuần này máy đã chạy khi mất điện ≥ 15 phút) */
var FORM_GEN_CHOICES_ = FORM_SYM_CHOICES_.slice(0, 5).concat([{ code: 'OUTAGE', sym: 'MĐ', vi: 'Đã chạy khi mất điện ≥ 15 phút', zh: '停电已运行≥15分钟', result: 'OK' }]);

/** Hạng mục ghi ký hiệu: [nhóm, tên Việt, tên Trung, tiêu chuẩn Việt, Trung, cách kiểm Việt, Trung] */
function formSym_(r, choices) {
  return { group_key: r[0], name_vi: r[1], name_zh: r[2], input_type: 'CHOICE', std_type: 'NONE', std_text_vi: r[3], std_text_zh: r[4],
    how_vi: r[5] || '', how_zh: r[6] || '', required: true, choices_json: (choices || FORM_SYM_CHOICES_).map(function (c) { return Object.assign({}, c); }) };
}

/** Hạng mục số của biểu chạy thử máy phát: isoNum_ + chữ tiêu chuẩn trên biểu */
function formNum_(group, vi, zh, unit, std, min, max, stdVi, stdZh) {
  var it = isoNum_(group, vi, zh, unit, std, min, max, { stdVi: stdVi, stdZh: stdZh });
  return it;
}

var FORM_TEMPLATES_ = [
  { key: 'KB-01', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Máy nén khí – kiểm tra hằng ngày', name_zh: '空压机–每日点检',
    note_vi: 'Thiết bị: Máy nén khí trục vít đơn không dầu, làm mát nước.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['VISUAL', 'Màn hình, đèn báo, bộ đếm giờ vật tư', '显示屏、指示灯、耗材计时', 'Không báo lỗi / quá hạn', '无故障报警，耗材未超期', 'Nhìn: Xem đèn: Nguồn sáng, Chạy sáng, Báo lỗi tắt. Trên màn hình xem không có thông báo lỗi; vào Menu → Thông số chạy, xem giờ đã dùng của nước bôi trơn (200 h), lọc nước (1000 h), lọc gió (1000 h), mỡ (2000 h). — Không đạt: Ghi tên lỗi hiện trên màn hình, báo tổ trưởng; không reset khi chưa rõ nguyên nhân. Vật tư sắp hết giờ → chuẩn bị vật tư thay.', '目视：电源灯、运行灯亮，故障灯灭；屏幕无报警。菜单→运行参数，查看润滑水(200h)、水滤(1000h)、空滤(1000h)、润滑脂(2000h)使用时间。 — 异常处理：记录报警名称并上报，未查明原因不得复位；耗材将到期时提前备料。']),
      formSym_(['LEVEL', 'Mực nước bình tách nước-khí', '水气桶水位（水位镜）', 'Trong vạch, có thể hơi cao', '在正常范围或略高', 'Nhìn: Trước khi chạy máy và khi đang chạy, nhìn kính thăm mực nước trên bình tách nước-khí. Mực nước phải nằm trong vạch bình thường, có thể hơi cao. — Không đạt: Thấp: kiểm tra thùng nước tinh khiết và van bổ sung nước. Cao: kiểm tra van xả tự động. Quá thấp hoặc quá cao → dừng máy, báo tổ trưởng.', '目视：开机前及运行中查看水气桶水位镜，水位在正常范围或略高。 — 异常处理：水位低：检查纯净水桶及补水阀；水位高：检查自动排水阀；过高或过低应停机上报。']),
      formSym_(['PRESS', 'Áp suất cấp khí', '供气压力', '0,60 ~ 0,80 MPa', '加载 0.60 / 卸载 0.80 MPa', 'Màn hình: Khi máy đang chạy, xem "Áp suất cấp khí" trên màn hình. Máy nạp tải khi áp xuống 0,60 MPa và xả tải khi lên 0,80 MPa; áp suất phải dao động trong khoảng này. — Không đạt: Áp thấp: kiểm tra rò rỉ đường ống, lọc gió tắc, dùng khí quá nhiều. Áp cao hoặc van an toàn xì: dừng máy, báo tổ trưởng.', '看屏：运行中查看屏幕"供气压力"，应在加载 0.60 ~ 卸载 0.80 MPa 之间。 — 异常处理：压力低：检查管路泄漏、空滤堵塞、用气量过大；压力高或安全阀起跳：停机上报。']),
      formSym_(['TEMP', 'Nhiệt độ khí xả', '排气温度', '≤ 60 ℃ (65 ℃ máy tự dừng)', '≤ 60 ℃（65 ℃ 自动停机）', 'Màn hình: Khi máy chạy tải ổn định từ 30 phút trở lên, xem "Nhiệt độ khí xả" trên màn hình: ≤ 60 ℃ và không cao hơn nhiệt độ phòng quá 20 ℃. Máy tự dừng ở 65 ℃. — Không đạt: Kiểm tra thông gió phòng máy, nước làm mát, lõi lọc nước tắc, van ngắt nước. Máy đã dừng vì nhiệt cao: tìm ra nguyên nhân rồi mới reset.', '看屏：稳定加载运行30分钟以上，查看"排气温度" ≤ 60 ℃，且不高于环境温度+20 ℃；65 ℃自动停机。 — 异常处理：检查机房通风、冷却水、水滤芯堵塞、断水阀；高温停机须查明原因后再复位。']),
      formSym_(['TEMP', 'Nhiệt độ phòng máy', '机房环境温度', '2 ~ 40 ℃', '2 ~ 40 ℃', 'Màn hình: Xem "Nhiệt độ môi trường" trên màn hình hoặc nhiệt kế phòng máy: 2 ~ 40 ℃. — Không đạt: Trên 40 ℃: mở cửa, bật quạt thông gió, dọn vật chắn cửa gió. Phòng nóng kéo dài → báo tổ trưởng.', '看屏：查看屏幕"环境温度"或机房温度计，应为 2 ~ 40 ℃。 — 异常处理：高于40 ℃：开门、开排风扇、清除进出风口障碍物；持续高温上报。']),
      formSym_(['LEVEL', 'Thùng nước tinh khiết', '纯净水桶水位', 'Đủ nước cho 1 lần thay', '足够一次换水量', 'Nhìn: Nhìn mực nước trong thùng nước tinh khiết; phải đủ cho 1 lần thay nước tự động (máy tự thay nước bôi trơn mỗi 200 h). — Không đạt: Bổ sung nước tinh khiết đạt chất lượng. Không dùng nước máy, nước giếng.', '目视：查看纯净水桶水位，须足够一次自动换水量（每200小时自动换水）。 — 异常处理：补充合格纯净水，严禁使用自来水、井水。']),
      formSym_(['VISUAL', 'Van tự động bổ sung / xả nước', '自动补水 / 排水电磁阀', 'Hoạt động bình thường', '动作正常', 'Nghe/nhìn: Nghe tiếng van điện từ tác động; khi mực nước cao, nhìn thấy nước chảy ra ở đường xả; mực nước trong kính thăm giữ ổn định. — Không đạt: Van không tác động hoặc xả liên tục: kiểm tra van điện từ, vệ sinh hoặc thay; báo tổ trưởng.', '听/看：听电磁阀动作声；水位高时排水口有水排出；水位镜水位保持稳定。 — 异常处理：电磁阀不动作或持续排水：检查、清洗或更换电磁阀并上报。']),
      formSym_(['MECH', 'Tiếng ồn, rung động khi chạy', '运行噪音、振动', 'Không tiếng lạ, không rung', '无异响，无异常振动', 'Nghe: Đứng cạnh máy nghe 1 ~ 2 phút khi máy chạy tải; nhìn ống, giá đỡ có rung mạnh không. Không chạm vào phần quay. — Không đạt: Có tiếng lạ (va đập, rít, gõ) hoặc rung mạnh → dừng máy, báo tổ trưởng.', '耳听：加载运行时在机旁听 1~2 分钟，观察管路、支架有无异常振动；勿触碰旋转部件。 — 异常处理：有撞击、尖叫等异响或剧烈振动：停机上报。']),
      formSym_(['VISUAL', 'Rò rỉ khí, nước: ống, đầu nối, van', '管路、接头、阀门漏气漏水', 'Không rò rỉ', '无泄漏', 'Nghe/nhìn: Nghe tiếng xì khí; nhìn vết nước ở đầu nối, van, ống mềm, đáy máy và quanh bình tách. — Không đạt: Đánh dấu điểm rò, ghi vào bảng bất thường. Rò nhỏ: siết lại. Rò lớn: dừng máy, xả áp về 0 rồi mới sửa.', '听/看：听有无漏气声；查看接头、阀门、软管、机底及水气桶周围有无水迹。 — 异常处理：标记泄漏点并记录；轻微泄漏紧固处理；严重泄漏停机泄压后维修。']),
      formSym_(['VISUAL', '5S thân máy và khu vực xung quanh', '设备本体及周边5S', 'Sạch, gọn, thông thoáng', '清洁、整齐、通风', 'Nhìn: Lau bụi thân máy; dọn dụng cụ, vật lạ; không để đồ chắn cửa hút gió, cửa thoát gió; sàn khô, không đọng nước. — Không đạt: Dọn ngay; khu vực ẩm ướt do rò nước → xử lý như mục 9.', '目视：清洁机身灰尘；清理工具杂物；进出风口无遮挡；地面干燥无积水。 — 异常处理：立即整理；漏水导致潮湿按第9项处理。'])
    ] },
  { key: 'KB-02', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Máy sấy hấp thụ (sấy khô) – kiểm tra hằng ngày', name_zh: '吸干机–每日点检',
    note_vi: 'Thiết bị: Máy sấy hấp thụ – hệ thống khí nén. Mang găng tay, kính bảo hộ; đeo nút tai khi đứng gần máy lúc tháp tái sinh xả khí. Trước khi tháo lọc, tiêu âm, van: đóng van khí vào và ra, xả hết áp, đồng hồ về 0 rồi mới tháo. Làm trong tủ điện: ngắt nguồn, khóa, treo biển.',
    note_zh: '点检及维修保养记录表—每日点检部分。佩戴手套、护目镜，再生排气时佩戴耳塞。拆卸滤芯、消音器、阀门前：关闭进出口阀，泄压至压力表归零后再操作。电控箱作业：断电、上锁挂牌。保养后缓慢开启阀门，确认无泄漏。',
    items: [
      formSym_(['VISUAL', 'Bảng điều khiển, đèn báo', '控制面板、指示灯', 'Bình thường, không báo lỗi', '显示正常，无报警', 'Nhìn: Nhìn đèn nguồn, đèn tháp A/B đang làm việc, xem có đèn hay mã báo lỗi không. — Không đạt: Ghi mã lỗi, báo tổ trưởng. Không reset nhiều lần.', '目视：查看电源灯、A/B塔工作灯，有无报警灯或故障代码。 — 异常处理：记录故障代码并报告班长，勿反复复位。']),
      formSym_(['PRESS', 'Áp suất khí vào', '进气压力', '0,6 ~ 0,8 MPa', '按空压机设定压力', 'Đồng hồ: Đọc đồng hồ áp đầu vào máy sấy. — Không đạt: Thấp: kiểm tra máy nén khí, van vào. Cao: báo tổ trưởng.', '看表：读取进气压力表。 — 异常处理：偏低：检查空压机、进气阀；偏高：报告班长。']),
      formSym_(['PRESS', 'Áp suất khí ra', '出气压力', 'Áp vào − áp ra ≤ 0,03 MPa', '进出口压差 ≤ 0.03 MPa', 'Đồng hồ: Đọc đồng hồ áp đầu ra, so với áp vào. — Không đạt: Chênh lớn: lõi lọc hoặc hạt hút ẩm tắc → báo, lên kế hoạch thay lọc.', '看表：读取出气压力表，与进气压力比较。 — 异常处理：压差大：滤芯或吸附剂堵塞，报告并安排更换。']),
      formSym_(['PRESS', 'Áp suất tháp tái sinh', '再生塔压力', '≤ 0,05 MPa (khi đang xả)', '再生排气时 ≤ 0.05 MPa', 'Đồng hồ: Đọc đồng hồ của tháp đang xả (tháp không làm việc). — Không đạt: Cao: bộ tiêu âm tắc hoặc van xả không mở → vệ sinh tiêu âm (bảo dưỡng mục 4), báo.', '看表：读取正在再生排气的塔的压力表。 — 异常处理：偏高：消音器堵塞或排气阀未开，清洁消音器并报告。']),
      formSym_(['VISUAL', 'Chuyển tháp A/B, van chuyển tháp', 'A/B塔切换、切换阀', 'Đúng chu kỳ, van không kẹt', '按周期切换，无卡滞', 'Nhìn/nghe: Quan sát đèn và đồng hồ hai tháp; nghe tiếng xả khi chuyển tháp. — Không đạt: Không chuyển hoặc kẹt: báo ngay, kiểm tra van điện từ.', '看/听：观察两塔指示灯和压力表，听切换排气声。 — 异常处理：不切换或卡滞：立即报告，检查电磁阀。']),
      formSym_(['VISUAL', 'Van xả nước tự động lọc trước', '前置过滤器自动排水阀', 'Xả bình thường, không kẹt', '排水正常，无卡滞', 'Nghe/nhìn: Nhấn nút test hoặc nghe tiếng xả; nhìn cốc lọc có đọng nước không. — Không đạt: Không xả: xả tay, vệ sinh van. Xả liên tục: báo thay van.', '听/看：按测试键或听排水声，观察滤杯有无积水。 — 异常处理：不排水：手动排水并清洁阀；连续排气：报告更换。']),
      formSym_(['VISUAL', 'Bộ tiêu âm khí xả tái sinh', '再生排气消音器', 'Thông, không phun bụi hạt', '无堵塞，无粉尘喷出', 'Nhìn: Nhìn cửa xả khi tháp tái sinh xả khí. — Không đạt: Có bụi trắng: hạt hút ẩm bị vỡ → báo. Tắc: vệ sinh hoặc thay.', '目视：再生排气时观察消音器出口。 — 异常处理：有白色粉尘：吸附剂破碎，报告；堵塞：清洁或更换。']),
      formSym_(['VISUAL', 'Rò rỉ khí: đầu nối, van, đường ống', '接头、阀门、管路泄漏', 'Không rò rỉ', '无泄漏', 'Nghe: Nghe tiếng xì ở đầu nối, van, đường ống; dùng tay cảm nhận. — Không đạt: Đánh dấu chỗ rò, ghi bảng bất thường; siết hoặc thay gioăng khi dừng máy.', '耳听：听接头、阀门、管路有无漏气声，用手感知。 — 异常处理：标记漏点并记录，停机时紧固或更换密封圈。']),
      formSym_(['VISUAL', '5S thân máy và khu vực xung quanh', '设备本体及周边5S', 'Sạch, gọn, thông thoáng', '清洁、整齐、通风', 'Nhìn: Nhìn thân máy, sàn, lối đi, khe gió tủ điện. — Không đạt: Dọn vệ sinh ngay, không để vật cản quanh máy.', '目视：查看机体、地面、通道及电控箱散热口。 — 异常处理：立即清理，设备周边不得堆放杂物。'])
    ] },
  { key: 'KB-03', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Máy sấy lạnh – kiểm tra hằng ngày', name_zh: '冷干机–每日点检',
    note_vi: 'Thiết bị: Máy sấy lạnh MIKOVS HD-069 (6,9 m³/min). Thứ tự chạy: bật máy sấy trước, chờ 3–5 phút mới chạy máy nén khí; khi dừng: tắt máy nén khí trước, sau đó mới tắt máy sấy. Sau khi tắt, chờ ít nhất 3 phút mới bật lại máy sấy. Không tự mở, nạp hay xả gas lạnh.',
    note_zh: '点检及维修保养记录表—每日点检部分。开机顺序：先开冷干机，3–5分钟后再开空压机；停机时先停空压机，再停冷干机。冷干机停机后至少等待3分钟再启动。不得自行打开、充注或排放冷媒。',
    items: [
      formSym_(['VISUAL', 'Nguồn điện, đèn báo, công tắc', '电源、指示灯、开关', 'Đèn sáng, máy chạy tốt', '指示正常，运行正常', 'Nhìn: Nhìn đèn nguồn, đèn chạy trên mặt máy; công tắc ở vị trí ON; nghe máy đang chạy. — Không đạt: Kiểm tra aptomat, nguồn 220 V; báo tổ trưởng để quyết định chạy by-pass hay dừng máy nén khí.', '目视：查看面板电源灯、运行灯；开关在ON位置；听设备运行声音。 — 异常处理：检查空开及220V电源；报告组长决定走旁通或停空压机。']),
      formSym_(['PRESS', 'Áp suất gas lạnh (đồng hồ gas)', '冷媒压力（冷媒压力表）', 'Kim trong vùng xanh', '指针在绿区', 'Đồng hồ: Cho máy chạy có tải ≥ 10 phút rồi đọc đồng hồ gas; nhìn kim có ổn định không. — Không đạt: Kim thấp: có thể thiếu gas, rò gas. Kim cao: dàn ngưng bẩn, quạt hỏng, phòng nóng. Ghi giá trị, thổi bụi dàn ngưng, báo thợ lạnh.', '看表：带载运行≥10分钟后读冷媒压力表，观察指针是否稳定。 — 异常处理：偏低：可能缺冷媒或泄漏；偏高：冷凝器脏、风扇故障或室温高。记录数值，清洁冷凝器，通知制冷人员。']),
      formSym_(['PRESS', 'Áp suất khí nén (đồng hồ khí)', '压缩空气压力（气压表）', '≤ 1,0 MPa', '≤ 1.0 MPa', 'Đồng hồ: Đọc đồng hồ áp suất khí; so với áp suất cài đặt của máy nén khí. — Không đạt: > 1,0 MPa: báo ngay, chỉnh áp máy nén khí. Thấp hơn nhiều so với máy nén khí: kiểm tra lọc tắc, rò khí.', '看表：读取气压表，并与空压机设定压力比较。 — 异常处理：>1.0MPa：立即报告并调整空压机压力；明显偏低：检查过滤器堵塞或泄漏。']),
      formSym_(['VISUAL', 'Ống khí ra', '出气管', 'Mát, không đọng nước', '微凉，无冷凝水', 'Sờ tay: Sờ ống khí ra sau máy sấy (không sờ ống vào). Mở thử van xả cuối đường ống xem có nước. — Không đạt: Ống ra ấm như ống vào: máy không làm lạnh. Có nước sau máy sấy: van xả kẹt hoặc quá tải. Báo bảo trì.', '手摸：手摸冷干机出气管（勿摸进气管）；打开管路末端排水阀查看是否有水。 — 异常处理：出气管与进气管一样热：不制冷；后段有水：排水阀卡滞或超负荷。通知维修。']),
      formSym_(['VISUAL', 'Van xả nước tự động', '自动排水阀', 'Xả đều, không kẹt', '排水正常，无卡滞', 'Xem/nghe: Nghe tiếng xả, nhìn đầu ống xả; nhấn nút TEST hoặc mở van xả tay (nếu có). — Không đạt: Không ra nước: lưới lọc tắc → vệ sinh. Xì liên tục: van kẹt mở → vệ sinh hoặc thay van.', '听/看：听排水声、看排水口；按TEST键或打开手动排水阀（如有）。 — 异常处理：不排水：滤网堵塞→清洗；连续排气：阀卡开→清洗或更换。']),
      formSym_(['VISUAL', 'Quạt dàn ngưng', '冷凝器风扇', 'Quay êm, gió nóng thổi ra', '运转平稳，出热风', 'Xem/nghe: Nhìn cánh quạt quay; đặt tay phía sau dàn ngưng (bên ngoài lưới) cảm nhận gió ấm. — Không đạt: Kim gas cao mà quạt không quay, quạt kêu lạ, rung: tắt máy, báo bảo trì.', '看/听：观察风扇转动；手放在冷凝器出风侧（网罩外）感受热风。 — 异常处理：冷媒压力高而风扇不转、有异响或振动：停机并通知维修。']),
      formSym_(['VISUAL', 'Máy nén lạnh', '制冷压缩机', 'Chạy êm, không tiếng lạ', '运行平稳，无异响振动', 'Nghe: Đứng cạnh máy nghe tiếng máy nén lạnh; nhìn thân máy, chân đế có rung không. — Không đạt: Tiếng gõ, rít, rung mạnh hoặc tự ngắt nhiều lần: tắt máy, báo bảo trì, không bật lại liên tục.', '耳听：在机旁听压缩机运行声，观察机身及底座有无振动。 — 异常处理：有敲击声、尖叫声、强烈振动或频繁跳停：停机通知维修，勿反复启动。']),
      formSym_(['VISUAL', 'Rò rỉ khí nén, vết dầu ống gas', '压缩空气泄漏、冷媒管油迹', 'Không rò rỉ, không vết dầu', '无泄漏，无油迹', 'Xem/nghe: Nghe tiếng xì ở đầu nối khí vào/ra (ren ZG 2"), van, ống xả; nhìn vết dầu ở ống đồng, mối hàn, van nạp gas. — Không đạt: Rò khí: đánh dấu, xả áp rồi siết/quấn lại băng tan. Vết dầu ở ống gas (dấu hiệu rò gas): báo thợ lạnh.', '听/看：听进出气接头（ZG2″螺纹）、阀门、排水管有无漏气声；查看铜管、焊点、充注阀有无油迹。 — 异常处理：漏气：做标记，泄压后紧固或重缠生料带；冷媒管有油迹（冷媒泄漏迹象）：通知制冷人员。']),
      formSym_(['VISUAL', '5S máy và khu vực, lối gió', '设备及周边5S、通风', 'Sạch, gọn, thông thoáng', '清洁、通风、无遮挡', 'Nhìn: Nhìn quanh máy: cửa gió vào/ra dàn ngưng, mặt máy, sàn quanh máy. — Không đạt: Dọn ngay vật che chắn; phòng quá nóng thì báo để tăng thông gió.', '目视：检查冷凝器进出风口、机身及周边地面。 — 异常处理：立即清除遮挡物；室温过高时报告并加强通风。'])
    ] },
  { key: 'KB-04', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Bình tích khí – kiểm tra hằng ngày', name_zh: '储气罐–每日点检',
    note_vi: 'Thiết bị: Bình tích khí – hệ thống khí nén. Đồng hồ: đọc đồng hồ áp suất gắn trên bình khi máy nén đang chạy, mắt nhìn thẳng mặt đồng hồ; đơn vị MPa (1 MPa = 10 bar). An toàn: bình chịu áp lực – không tự chỉnh, không tháo kẹp chì van an toàn. Mở van xả đáy từ từ, đứng tránh hướng xả, đeo kính.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['PRESS', 'Áp suất bình (đồng hồ trên bình)', '储气罐压力（罐体压力表）', '0,6~0,8 MPa (< P cho phép)', '0.6~0.8 MPa，低于最高工作压力', 'Đồng hồ: Đọc đồng hồ áp suất trên thân bình khi máy nén đang chạy (lúc tải). — Không đạt: Cao gần áp cho phép: báo ngay, kiểm tra cài đặt máy nén. Thấp: kiểm tra máy nén, rò rỉ.', '看表']),
      formSym_(['PRESS', 'Đồng hồ áp suất: kim, mặt kính', '压力表指针、表盘', 'Kim không rung, kính tốt', '指针稳定，表盘完好', 'Nhìn: Nhìn kim đồng hồ: dao động đều theo tải/không tải, không rung giật; mặt kính không vỡ, không mờ nước. — Không đạt: Kim kẹt, rung mạnh, kính vỡ: báo thay đồng hồ.', '目视']),
      formSym_(['VISUAL', 'Xả nước ngưng tại van xả đáy', '罐底排水阀排放冷凝水', 'Xả hết nước, van đóng kín', '排净积水，阀门关严', 'Xả tay: Mở từ từ van xả đáy đến khi hết nước, chỉ còn khí thì đóng lại. Có van xả tự động: nghe tiếng xả, nhìn nước thoát. — Không đạt: Nước nhiều, lẫn dầu: báo kiểm tra máy nén / máy sấy. Van không đóng kín: báo sửa.', '手动排水']),
      formSym_(['VISUAL', 'Van an toàn: xì khí, kẹp chì', '安全阀：漏气、铅封', 'Không xì, còn kẹp chì', '无漏气，铅封完好', 'Nghe/nhìn: Nghe tiếng xì ở cửa xả van an toàn; nhìn kẹp chì còn nguyên. — Không đạt: Xì khí, mất kẹp chì: báo trưởng bộ phận, không tự chỉnh van.', '听/看']),
      formSym_(['VISUAL', 'Rò rỉ: mặt bích, đầu nối, van', '法兰、接头、阀门泄漏', 'Không rò rỉ', '无泄漏', 'Nghe: Nghe tiếng xì tại mặt bích, đầu nối, van, đường ống quanh bình. — Không đạt: Rò: đánh dấu, ghi vào bảng bất thường, báo sửa.', '耳听']),
      formSym_(['VISUAL', 'Thân bình: gỉ, móp, phồng, bong sơn', '罐体：锈蚀、凹陷、鼓包、掉漆', 'Không gỉ, móp, phồng', '无锈蚀、变形、鼓包', 'Nhìn: Nhìn toàn thân bình, chú ý mối hàn và đáy bình. — Không đạt: Phồng, móp, nứt, rò ở mối hàn: báo ngay, đề nghị dừng, xả áp bình.', '目视']),
      formSym_(['VISUAL', 'Van vào/ra, van bypass đúng vị trí', '进出口阀、旁通阀位置', 'Đúng vị trí vận hành', '按运行状态开/关', 'Nhìn: Nhìn tay van vào/ra và van bypass (nếu có) đúng vị trí vận hành. — Không đạt: Sai vị trí: báo tổ trưởng trước khi chỉnh lại.', '目视']),
      formSym_(['VISUAL', 'Chân đế, bu lông neo, 5S xung quanh', '支座、地脚螺栓、周边5S', 'Chắc, sạch, không vật cản', '牢固、清洁、无障碍物', 'Nhìn: Nhìn chân đế, bu lông neo; khu vực quanh bình sạch, không để vật cản lối đi, van xả. — Không đạt: Bu lông lỏng: báo siết. Vật cản: dọn ngay trong ca.', '目视'])
    ] },
  { key: 'KB-05', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Chiller – kiểm tra hằng ngày', name_zh: '冷水机组–每日点检',
    note_vi: 'Thiết bị: Chiller trục vít giải nhiệt nước Midea SCWE230M. Đọc thông số: đăng nhập màn hình cảm ứng → MAIN → STATUS → TEMP/PRES. Máy 1 máy nén: chỉ đọc các dòng "1#". Áp suất trên màn hình là kPa (1 MPa = 1000 kPa). Mục 3–10 đọc trên cùng trang này.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['VISUAL', 'Màn hình cảm ứng, đèn báo, cảnh báo', '触摸屏、指示灯、报警记录', 'Không báo lỗi, chế độ đúng', '无报警，运行模式正确', 'Nhìn: Trang chính: trạng thái "Running", không có biểu tượng Alarm nhấp nháy. Xem lỗi: MAIN → STATUS → Message. — Không đạt: Ghi mã lỗi, tra bảng lỗi mục 5.1 sách HD, báo tổ trưởng. Không reset nhiều lần liên tiếp.', '目视']),
      formSym_(['ELEC', 'Điện áp nguồn 3 pha', '三相电源电压', '380 V ± 10 %, lệch ≤ 2 %', '380V±10%，不平衡≤2%', 'Đồng hồ: Đồng hồ V tại tủ cấp nguồn chiller, đọc 3 pha L1-L2, L2-L3, L3-L1 (hoặc thợ điện đo bằng đồng hồ vạn năng). — Không đạt: Ngoài 342 ~ 418 V hoặc lệch > 2 %: báo bộ phận điện; nặng thì dừng máy.', '看表']),
      formSym_(['ELEC', 'Dòng điện máy nén', '压缩机运行电流', '≤ định mức, lệch pha ≤ 5 %', '≤额定值，电流不平衡≤5%', 'Màn hình: Màn hình TEMP/PRES → "1#Comp. Current Feedback" (A). So với dòng định mức trên nameplate. Lệch pha: thợ điện đo ampe kìm. — Không đạt: Vượt định mức: kiểm tra nguồn, nước giải nhiệt, cao áp; báo kỹ thuật.', '看屏']),
      formSym_(['TEMP', 'Nhiệt độ nước lạnh ra (LWT)', '冷冻水出水温度', '5 ~ 15 °C, ổn định', '5~15°C，稳定', 'Màn hình: Màn hình TEMP/PRES → "Evaporator LWT". — Không đạt: Kiểm tra nhiệt độ cài đặt, bơm và van nước lạnh; báo tổ trưởng.', '看屏']),
      formSym_(['VISUAL', 'Chênh lệch nước lạnh vào – ra', '冷冻水进出水温差', '3 ~ 8 °C', '3~8°C', 'Màn hình: Màn hình TEMP/PRES → "Evaporator EWT" trừ "Evaporator LWT". — Không đạt: < 3 °C: tải nhỏ / lưu lượng lớn. > 8 °C: thiếu lưu lượng → kiểm tra bơm, van, lọc Y nước lạnh.', '看屏']),
      formSym_(['TEMP', 'Nhiệt độ nước giải nhiệt vào / ra', '冷却水进/出水温度', 'Vào 19~40 °C, ra 22~45 °C', '进水19~40°C，出水22~45°C', 'Màn hình: Màn hình TEMP/PRES → "Condenser EWT" (vào) và "Condenser LWT" (ra). — Không đạt: Nóng quá: kiểm tra tháp giải nhiệt (quạt, phun nước), bơm GN, lọc Y. Lạnh quá: báo kỹ thuật chỉnh van 3 ngả.', '看屏']),
      formSym_(['PRESS', 'Áp suất ngưng tụ (cao áp)', '冷凝压力（高压）', '1000 ~ 1500 kPa', '1000~1500 kPa', 'Màn hình: Màn hình TEMP/PRES → "1#Discharge Pres." (cột trái, dòng cuối), đơn vị kPa. — Không đạt: Cao: kiểm tra nước giải nhiệt (nhiệt độ, lưu lượng), ống bình ngưng bẩn. Thấp: báo kỹ thuật.', '看屏']),
      formSym_(['PRESS', 'Áp suất bay hơi (thấp áp)', '蒸发压力（低压）', '300 ~ 600 kPa', '300~600 kPa', 'Màn hình: Màn hình TEMP/PRES → "1#Suction Pres." (cột phải), đơn vị kPa. — Không đạt: Thấp: thiếu lưu lượng nước lạnh, lọc Y tắc, thiếu gas → báo kỹ thuật dò rò rỉ.', '看屏']),
      formSym_(['TEMP', 'Nhiệt độ khí xả máy nén', '压缩机排气温度', '≥ 45 °C, không báo xả cao', '≥45°C，无排温过高报警', 'Màn hình: Màn hình TEMP/PRES → "1#Discharge Temp." (cột trái). — Không đạt: Luôn < 45 °C: nguy cơ hồi lỏng → báo kỹ thuật (chỉ người có chuyên môn chỉnh van cấp dịch). Báo xả cao: dừng, báo.', '看屏']),
      formSym_(['TEMP', 'Chênh lệch nhiệt độ ngưng tụ', '冷凝温差（冷凝温度-冷却出水）', '≤ 6 °C (> 6: vệ sinh ống)', '≤6°C（>6°C需清洗铜管）', 'Màn hình: Màn hình TEMP/PRES → "Condenser LWT And Saturated Condensing Temp. Difference" (cột trái, dòng 3). — Không đạt: > 6 °C: ống bình ngưng bám cáu → lập kế hoạch vệ sinh ống, kiểm tra chất lượng nước GN.', '看屏']),
      formSym_(['LEVEL', 'Mức dầu, kính hồi dầu', '油位、回油视镜', 'Giữa kính xem dầu', '油位在视镜中间', 'Nhìn: Kính xem dầu trên máy nén / bình tách dầu; kính hồi dầu phía bình bay hơi. — Không đạt: Thấp rõ rệt hoặc dầu đục: báo kỹ thuật, chỉ bổ sung dầu cùng loại hãng.', '目视']),
      formSym_(['MECH', 'Tiếng ồn, rung; rò rỉ nước, dầu', '噪音、振动；漏水、漏油', 'Không tiếng lạ, không rò rỉ', '无异响，无泄漏', 'Nghe/nhìn: Đứng cách máy 1 m nghe; nhìn mối nối, mặt bích, van, sàn dưới máy. — Không đạt: Tiếng va đập, rung mạnh: dừng máy, báo ngay. Rò nước/dầu: lau, đánh dấu, báo sửa.', '听/看']),
      formSym_(['VISUAL', '5S thân máy và khu vực xung quanh', '机组本体及周边5S', 'Sạch, gọn, thông thoáng', '清洁、整齐、通风', 'Nhìn: Nhìn thân máy, tủ điện, sàn và lối đi quanh máy. — Không đạt: Dọn ngay; vật cản, dầu loang: xử lý trong ca.', '目视'])
    ] },
  { key: 'KB-06', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Tháp giải nhiệt, bơm nước chiller – kiểm tra hằng ngày', name_zh: '冷却塔及冷冻/冷却水泵–每日点检',
    note_vi: 'Thiết bị: Tháp giải nhiệt, bơm nước lạnh & bơm nước làm mát chiller. Đồng hồ: đọc đồng hồ áp suất đầu hút / đầu đẩy của bơm đang chạy và ampe kế ở tủ điện bơm, quạt tháp. Mức chuẩn áp suất = số đo khi hệ thống chạy ổn định, lọc sạch – ghi vào cột Tiêu chuẩn của biểu.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['PRESS', 'Áp suất hút / đẩy bơm nước lạnh', '冷冻水泵进/出口压力', 'Lệch ≤ 10 % mức chuẩn', '与基准值偏差≤10%', 'Đồng hồ: Đồng hồ áp suất đầu hút và đầu đẩy của bơm nước lạnh đang chạy; so với mức chuẩn. — Không đạt: Áp đẩy giảm, áp hút tụt sâu: lọc Y tắc, có khí, van đóng → vệ sinh lọc, xả khí, kiểm tra van. Đồng hồ hỏng: thay.', '看表']),
      formSym_(['PRESS', 'Áp suất hút / đẩy bơm nước làm mát', '冷却水泵进/出口压力', 'Lệch ≤ 10 % mức chuẩn', '与基准值偏差≤10%', 'Đồng hồ: Đồng hồ áp suất đầu hút và đầu đẩy của bơm nước làm mát đang chạy; so với mức chuẩn. — Không đạt: Áp hút tụt: bể tháp thiếu nước, lưới lọc bể / lọc Y tắc → bổ sung nước, vệ sinh lọc.', '看表']),
      formSym_(['ELEC', 'Dòng điện bơm nước lạnh', '冷冻水泵运行电流', '≤ định mức nameplate', '≤铭牌额定电流', 'Ampe kế: Ampe kế tại tủ điện bơm nước lạnh; so với dòng định mức trên nameplate động cơ. — Không đạt: Vượt định mức: kiểm tra van, lọc, kẹt cánh bơm, điện áp; báo bộ phận điện.', '看电流表']),
      formSym_(['ELEC', 'Dòng điện bơm nước làm mát', '冷却水泵运行电流', '≤ định mức nameplate', '≤铭牌额定电流', 'Ampe kế: Ampe kế tại tủ điện bơm nước làm mát; so với dòng định mức trên nameplate động cơ. — Không đạt: Vượt định mức: kiểm tra van, lọc, kẹt cánh bơm, điện áp; báo bộ phận điện.', '看电流表']),
      formSym_(['ELEC', 'Dòng điện quạt tháp giải nhiệt', '冷却塔风机运行电流', '≤ định mức nameplate', '≤铭牌额定电流', 'Ampe kế: Ampe kế tại tủ điện quạt tháp; so với dòng định mức trên nameplate động cơ quạt. — Không đạt: Vượt định mức: kiểm tra cánh quạt va quẹt, đai / hộp số, ổ bi; báo kỹ thuật.', '看电流表']),
      formSym_(['TEMP', 'Bơm, động cơ: tiếng ồn, rung, nhiệt độ', '水泵、电机：噪音、振动、温度', 'Không tiếng lạ, không nóng', '无异响，无过热', 'Nghe/sờ: Đứng cạnh bơm nghe; áp nhẹ mu bàn tay lên thân động cơ, gối đỡ (không chạm phần quay). — Không đạt: Tiếng rít, va đập, rung mạnh, nóng không áp tay được: chuyển bơm dự phòng (nếu có), báo kỹ thuật.', '听/摸']),
      formSym_(['MECH', 'Quạt tháp: tiếng ồn, rung, truyền động', '冷却塔风机：噪音、振动、传动', 'Quay êm, không rung, va đập', '运转平稳，无振动、碰撞', 'Nghe/nhìn: Nghe, nhìn quạt từ sàn thao tác / cửa thăm tháp; không mở cửa khi quạt đang chạy. — Không đạt: Rung, va quẹt: dừng quạt, khóa LOTO, kiểm tra cánh, đai, hộp số.', '听/看']),
      formSym_(['VISUAL', 'Phân phối nước trên tháp (béc, máng)', '布水（喷头、水槽）', 'Phun đều, không tắc', '布水均匀，无堵塞', 'Nhìn: Nhìn mặt trên tháp / khay phân phối: nước rải đều, không có vùng khô. — Không đạt: Béc tắc, máng tràn: vớt rác, vệ sinh béc.', '目视']),
      formSym_(['LEVEL', 'Mức nước bể tháp, phao cấp nước', '塔底水位、补水浮球阀', 'Đúng mức, phao không kẹt', '水位正常，浮球阀灵活', 'Nhìn: Nhìn mức nước bể đáy so với vạch; phao cấp nước đóng mở tốt. — Không đạt: Thấp: kiểm tra van cấp, phao kẹt. Cao, tràn: chỉnh phao.', '目视']),
      formSym_(['QUALITY', 'Nước bể tháp: độ sạch, rêu, bọt', '塔底水：清洁度、青苔、泡沫', 'Trong, không rêu, rác, bọt', '清澈，无青苔、杂物、泡沫', 'Nhìn: Nhìn màu nước, rêu ở thành bể, bọt trên mặt nước. — Không đạt: Đục, rêu, nhiều bọt: xả đáy, báo xử lý nước, châm hóa chất đúng liều.', '目视']),
      formSym_(['VISUAL', 'Tràn, bắn nước, rò rỉ thân tháp', '溢水、飘水、塔体渗漏', 'Không tràn, không rò rỉ', '无溢水，无渗漏', 'Nhìn: Đi quanh tháp: nước bắn ra ngoài, rò rỉ ở thân, đáy tháp, mặt bích ống. — Không đạt: Bắn nhiều: kiểm tra tấm chắn giọt. Rò: đánh dấu, báo sửa.', '目视']),
      formSym_(['VISUAL', '5S khu vực bơm và tháp giải nhiệt', '水泵房及冷却塔周边5S', 'Sạch, gọn, thông thoáng', '清洁、整齐、通风', 'Nhìn: Nhìn phòng bơm, sàn tháp, lối đi. — Không đạt: Dọn ngay trong ca.', '目视'])
    ] },
  { key: 'KB-07', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Máy hút ẩm – kiểm tra hằng ngày', name_zh: '除湿机–每日点检',
    note_vi: 'Thiết bị: Máy hút ẩm công nghiệp PARKOO CF-D20S (10 kg/h). Màn hình: đọc độ ẩm thực tế (%RH), nhiệt độ, độ ẩm cài đặt và mã lỗi trên màn hình điều khiển mặt trước máy, khi máy đang chạy.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['VISUAL', 'Màn hình, đèn báo, mã lỗi', '显示屏、指示灯、故障代码', 'Bình thường, không báo lỗi', '显示正常，无故障代码', 'Nhìn: Nhìn màn hình điều khiển mặt trước: máy đang chạy, không hiện mã lỗi / đèn báo lỗi. — Không đạt: Có mã lỗi: ghi mã vào bảng bất thường, báo tổ trưởng; không reset nhiều lần.', '目视']),
      formSym_(['QUALITY', 'Độ ẩm thực tế trên màn hình', '显示屏实际湿度', '≤ độ ẩm cài đặt + 5 %RH', '≤ 设定湿度 + 5%RH', 'Màn hình: Đọc dòng độ ẩm thực tế (%RH) và so với độ ẩm cài đặt trên màn hình. — Không đạt: Cao hơn cài đặt > 5 %RH: kiểm tra lọc, cửa kho mở, gió ra; báo kỹ thuật.', '看屏']),
      formSym_(['TEMP', 'Nhiệt độ môi trường trên màn hình', '显示屏环境温度', '5 ~ 38 °C', '5 ~ 38 °C', 'Màn hình: Đọc nhiệt độ môi trường trên màn hình. — Không đạt: Ngoài 5 ~ 38 °C: máy kém hiệu quả hoặc đóng băng dàn → báo kỹ thuật.', '看屏']),
      formSym_(['MECH', 'Máy nén, 4 quạt: tiếng chạy, rung', '压缩机、4台风机运行声音、振动', 'Êm, không rung, không ồn lạ', '运行平稳，无异响、无振动', 'Nghe: Đứng cạnh máy nghe máy nén và 4 quạt; nhìn thân máy có rung lắc không. — Không đạt: Tiếng kêu lạ, rung mạnh, quạt không quay: dừng máy, báo kỹ thuật.', '耳听']),
      formSym_(['VISUAL', 'Gió ra ở cửa thổi', '出风口出风', 'Gió đều, ấm hơn gió hồi', '出风均匀，温度高于回风', 'Cảm nhận: Đưa tay trước cửa thổi: gió đều, ấm hơn gió hút vào. — Không đạt: Gió yếu: lọc tắc. Gió không ấm/lạnh hơn: dàn đóng băng hoặc thiếu gas → báo.', '手感']),
      formSym_(['VISUAL', 'Lưới lọc gió hồi', '回风滤网', 'Sạch, không tắc bụi', '清洁，无积尘堵塞', 'Nhìn: Nhìn lưới lọc ở cửa gió hồi. — Không đạt: Bám bụi dày: vệ sinh ngay, không chờ lịch tuần.', '目视']),
      formSym_(['VISUAL', 'Nước đọng, rò rỉ quanh chân máy', '机身底部积水、漏水', 'Khô ráo, không đọng nước', '干燥，无积水', 'Nhìn: Nhìn sàn quanh chân máy và dưới khay nước. — Không đạt: Có nước: kiểm tra khay, ống xả, đầu nối; lau khô, báo sửa.', '目视']),
      formSym_(['VISUAL', 'Dây nguồn, aptomat cấp điện', '电源线、空开', 'Không nóng, không mùi khét', '无发热、无焦味', 'Quan sát: Nhìn dây nguồn, aptomat; ngửi mùi khét; không sờ đầu cốt. — Không đạt: Nóng, khét, dây trầy: cắt điện, báo thợ điện.', '观察']),
      formSym_(['VISUAL', '5S thân máy và khu vực xung quanh', '设备本体及周边5S', 'Sạch, cửa gió không bị che', '清洁，进出风口无遮挡', 'Nhìn: Nhìn thân máy, cửa gió vào/ra không bị hàng hóa che chắn. — Không đạt: Dọn ngay trong ca; giữ cách cửa gió ≥ 0,5 m.', '目视'])
    ] },
  { key: 'KB-08', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Máy phát điện – kiểm tra hằng ngày', name_zh: '发电机–每日点检',
    note_vi: 'Thiết bị: Máy phát điện AOSIF – động cơ Cummins (2 máy hòa đồng bộ). Màn hình: đọc điện áp ắc quy, giờ chạy, cảnh báo trên bộ điều khiển ở tủ điều khiển cạnh đầu phát của từng máy; khi chạy thử đọc thêm V, Hz, áp suất nhớt, nhiệt độ nước.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['VISUAL', 'Bộ điều khiển 2 máy: AUTO, không lỗi', '两台控制器处于AUTO、无报警', 'AUTO, không đèn cảnh báo', 'AUTO状态，无报警', 'Nhìn: Nhìn bộ điều khiển trên tủ cạnh đầu phát của MP1, MP2: chế độ AUTO, không có đèn/biểu tượng cảnh báo. — Không đạt: Có cảnh báo: ghi mã lỗi, báo tổ trưởng; không reset nhiều lần.', '目视']),
      formSym_(['ELEC', 'Điện áp ắc quy trên màn hình', '控制器蓄电池电压', '26 ~ 28 V (sạc nổi 24 V)', '浮充 26~28 V', 'Màn hình: Đọc dòng điện áp ắc quy (Battery) trên màn hình từng máy khi máy dừng. — Không đạt: < 26 V: kiểm tra bộ sạc, cọc bình. > 28 V: bộ sạc lỗi → báo điện.', '看屏']),
      formSym_(['LEVEL', 'Mức nhớt máy (que thăm)', '机油油位（油尺）', 'Giữa vạch MIN ~ MAX', '在MIN~MAX之间', 'Que thăm: Máy dừng ≥ 10 phút; rút que thăm, lau sạch, cắm lại rồi đọc mức nhớt. — Không đạt: Thiếu: bổ sung đúng loại nhớt. Nhớt đục, có nước: báo ngay, không chạy máy.', '油尺']),
      formSym_(['LEVEL', 'Mức nước làm mát (bình phụ)', '冷却液液位（副水箱）', 'Giữa vạch MIN ~ MAX', '在MIN~MAX之间', 'Nhìn: Nhìn mức nước ở bình phụ khi máy nguội; không mở nắp két khi máy nóng. — Không đạt: Thiếu: bổ sung nước làm mát cùng loại; hụt nhanh: tìm chỗ rò.', '目视']),
      formSym_(['LEVEL', 'Dầu bồn chính 3000 L', '主油箱油量（3000 L）', '≥ 2000 L (≥ 2/3 bồn)', '≥ 2000 L（2/3罐）', 'Đồng hồ: Đọc đồng hồ / thước mức dầu bồn chính 3000 L, ghi số lít khi không đạt. — Không đạt: < 2000 L: báo mua bổ sung dầu theo quy trình.', '看表']),
      formSym_(['VISUAL', 'Rò rỉ nhớt, nước, dầu; mương dầu', '机油、冷却液、燃油泄漏；油沟', 'Không rò rỉ, mương khô', '无泄漏，油沟干燥', 'Nhìn: Nhìn dưới đáy máy, đường ống dầu cấp – hồi, mương dầu và khay hứng. — Không đạt: Rò: đánh dấu, lau sạch, báo sửa; dầu đọng ở mương: báo ngay.', '目视']),
      formSym_(['VISUAL', 'Tủ hòa đồng bộ, ATS ở chế độ tự động', '并机柜、ATS处于自动', 'AUTO, đèn lưới sáng', '自动状态，市电灯亮', 'Nhìn: Nhìn tủ hòa đồng bộ và tủ ATS: công tắc ở AUTO, đèn nguồn lưới sáng, không có báo lỗi. — Không đạt: Không ở AUTO hoặc báo lỗi: báo tổ trưởng/điện trưởng, không tự thao tác.', '目视']),
      formSym_(['VISUAL', 'Phòng máy: thông gió, 5S, PCCC', '机房通风、5S、消防', 'Thông thoáng, gọn gàng', '通风良好、整洁', 'Nhìn: Nhìn cửa gió, quạt hút phòng máy; lối đi, bình chữa cháy, không để vật dễ cháy. — Không đạt: Dọn ngay trong ca; bình chữa cháy hết hạn: báo an toàn.', '目视'])
    ] },
  { key: 'KB-09', form_code: '', frequency: 'WEEK', off_days: false,
    name_vi: 'Máy phát điện – chạy thử hằng tuần', name_zh: '发电机–每周试运行',
    note_vi: 'Chạy thử hằng tuần (Thứ Bảy theo Kế hoạch bảo trì năm): A. trước khi chạy (máy dừng) mục 1–6; B. khi chạy không tải 10 ~ 15 phút mục 7–14; C. sau khi chạy mục 15–17. Gán cho từng máy phát (MP1, MP2), chạy từng máy, không tải ≤ 15 phút (tránh đóng muội); xong trả bộ điều khiển, tủ hòa, ATS về AUTO.',
    note_zh: '每周试运行（按年度维修计划周六进行）：A.运行前（停机）第1–6项；B.空载运行10~15分钟第7–14项；C.运行后第15–17项。分别分配给每台发电机（MP1、MP2），每台单独空载运行不超过15分钟；试运行后控制器、并机柜、ATS须恢复AUTO。本周停电已运行≥15分钟：选MĐ。',
    items: [
      formSym_(['LEVEL', 'Mức nhớt máy (que thăm)', '机油油位（油尺）', 'Giữa vạch MIN ~ MAX', '在MIN~MAX之间', '', ''], FORM_GEN_CHOICES_),
      formSym_(['LEVEL', 'Mức nước làm mát (bình phụ)', '冷却液液位（副水箱）', 'Giữa vạch MIN ~ MAX', '在MIN~MAX之间', '', ''], FORM_GEN_CHOICES_),
      formNum_('LEVEL', 'Dầu bồn chính 3000 L', '主油箱油量', 'L', 'MIN', 2000, null, '≥ 2000 L (≥ 2/3 bồn)', '≥ 2000 L（2/3罐）'),
      formNum_('ELEC', 'Điện áp ắc quy khi dừng', '停机蓄电池电压', 'V', 'RANGE', 26, 28, '26 ~ 28 V', '浮充 26~28 V'),
      formSym_(['MECH', 'Dây đai, ống nước, lá két, lọc gió', '皮带、水管、散热片、空滤', 'Không nứt, tắc; chỉ báo lọc không đỏ', '无裂纹、无堵塞，空滤指示未变红', '', ''], FORM_GEN_CHOICES_),
      formSym_(['VISUAL', 'Rò rỉ nhớt, nước, dầu (máy dừng)', '停机时漏油、漏水', 'Không rò rỉ', '无泄漏', '', ''], FORM_GEN_CHOICES_),
      Object.assign(isoText_('Giờ chạy – giờ dừng', '开机 – 停机时间', true), { std_text_vi: 'Chạy 10 ~ 15 phút', std_text_zh: '运行10~15分钟' }),
      formSym_(['MECH', 'Khởi động', '启动', '≤ 3 lần đề, mỗi lần ≤ 10 giây', '≤ 3次，每次 ≤ 10秒', '', ''], FORM_GEN_CHOICES_),
      formNum_('ELEC', 'Điện áp phát dây – dây', '输出线电压', 'V', 'RANGE', 380, 420, '380 ~ 420 V, 3 pha cân bằng', '380~420 V，三相平衡'),
      formNum_('ELEC', 'Tần số', '频率', 'Hz', 'RANGE', 49, 51, '49 ~ 51 Hz', '49~51 Hz'),
      formNum_('PRESS', 'Áp suất nhớt', '机油压力', 'bar', 'MIN', 2, null, '≥ 2 bar', '≥ 2 bar'),
      formNum_('TEMP', 'Nhiệt độ nước làm mát', '冷却液温度', '°C', 'MAX', null, 95, '≤ 95 °C', '≤ 95 °C'),
      formNum_('ELEC', 'Điện áp sạc khi chạy', '运行中充电电压', 'V', 'RANGE', 27, 29, '27 ~ 29 V', '27~29 V'),
      formSym_(['MECH', 'Khói, tiếng ồn, rung, rò rỉ khi chạy', '排烟、噪音、振动、运行中泄漏', 'Khói không đen, không tiếng lạ, không rò', '烟色正常、无异响、无泄漏', '', ''], FORM_GEN_CHOICES_),
      formNum_('OTHER', 'Giờ chạy tích lũy', '累计运行小时', 'h', 'NONE', null, null, 'Ghi số trên màn hình', '记录控制器读数'),
      formSym_(['VISUAL', 'Bộ điều khiển, tủ hòa, ATS về AUTO', '控制器、并机柜、ATS恢复AUTO', 'Sẵn sàng tự chạy khi mất điện', '处于自动备用状态', '', ''], FORM_GEN_CHOICES_),
      formSym_(['VISUAL', 'Vệ sinh máy, phòng máy (5S)', '设备及机房5S', 'Sạch, thông thoáng', '清洁、通风', '', ''], FORM_GEN_CHOICES_)
    ] },
  { key: 'KB-10', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Hệ thống xử lý khí thải (than hoạt tính) – kiểm tra hằng ngày', name_zh: '活性炭废气处理系统–每日点检',
    note_vi: 'Thiết bị: Hệ thống xử lý khí thải: hộp than hoạt tính + quạt hút. Đồng hồ: đọc dòng điện quạt trên ampe kế cửa tủ điện hoặc màn hình biến tần khi quạt đang chạy ổn định; so với dòng định mức ghi trên nameplate motor.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['MECH', 'Quạt hút: tiếng ồn, độ rung', '风机运行噪音、振动', 'Êm, không rung bất thường', '运转平稳，无异常振动', 'Nghe/sờ: Đứng cạnh quạt nghe tiếng chạy; đặt tay lên vỏ gối đỡ cảm nhận rung. — Không đạt: Kêu lạ, rung mạnh: dừng quạt, báo kỹ thuật kiểm tra ổ bi, cánh quạt.', '听/摸']),
      formSym_(['ELEC', 'Dòng điện quạt (ampe kế/biến tần)', '风机电流（电流表/变频器）', '≤ I định mức motor', '≤ 电机额定电流', 'Đồng hồ: Đọc ampe kế cửa tủ điện hoặc dòng ra trên biến tần khi quạt chạy ổn định. — Không đạt: Vượt định mức: kiểm tra van gió, dây đai, cánh quạt; báo điện.', '看表']),
      formSym_(['TEMP', 'Nhiệt độ motor, gối đỡ ổ bi', '电机、轴承座温度', '≤ 70 °C, không nóng rát', '≤ 70 °C', 'Sờ/đo: Sờ mu bàn tay hoặc súng đo nhiệt lên thân motor và gối đỡ ổ bi. — Không đạt: > 70 °C hoặc nóng rát: dừng quạt, kiểm tra mỡ, ổ bi, quá tải.', '手摸/测温']),
      formSym_(['VISUAL', 'Tủ điện, biến tần, đèn báo', '电控箱、变频器、指示灯', 'Bình thường, không báo lỗi', '显示正常，无报警', 'Nhìn: Nhìn đèn nguồn, đèn chạy, màn hình biến tần; không có đèn lỗi. — Không đạt: Có lỗi: ghi mã lỗi, báo điện; không reset nhiều lần.', '目视']),
      formSym_(['MECH', 'Dây đai, che chắn puly', '皮带、皮带轮防护罩', 'Không trượt; đủ che chắn', '皮带不打滑，防护罩齐全', 'Xem/nghe: Nhìn qua lưới che chắn: đai không văng, không rít khi khởi động. — Không đạt: Trượt, rít: báo chỉnh căng đai. Thiếu che chắn: không chạy, báo ngay.', '看/听']),
      formSym_(['VISUAL', 'Hút tại chụp hút / miệng hút', '集气罩吸风效果', 'Hút tốt, khí không lan ra', '吸风良好，废气不外溢', 'Thử giấy: Đưa mảnh giấy mỏng sát miệng chụp hút, giấy phải bị hút vào. — Không đạt: Hút yếu: kiểm tra van gió, ống thủng, đai trượt, lớp than tắc.', '纸条测试']),
      formSym_(['VISUAL', 'Hộp than: cửa kiểm tra, gioăng, vỏ', '活性炭箱：检修门、密封条、箱体', 'Kín, không rò, không thủng', '密封良好，无泄漏、无破损', 'Nhìn: Nhìn cửa kiểm tra, gioăng, mối hàn vỏ hộp than; nghe tiếng xì. — Không đạt: Rò, thủng: đánh dấu, báo sửa; không mở cửa khi quạt đang chạy.', '目视']),
      formSym_(['VISUAL', 'Ống gió, khớp nối mềm, van gió', '风管、软接头、风阀', 'Không rách; van đúng vị trí', '无破损泄漏，风阀位置正确', 'Nhìn: Nhìn dọc ống gió, khớp nối mềm; kiểm tra tay van gió đúng vạch. — Không đạt: Rách, rò: dán tạm, báo sửa. Van lệch: chỉnh về vị trí đánh dấu.', '目视']),
      formSym_(['QUALITY', 'Mùi khí tại ống xả sau hộp than', '活性炭箱出口排气异味', 'Không mùi dung môi rõ rệt', '无明显溶剂异味', 'Ngửi: Ngửi tại cửa lấy mẫu hoặc đầu ống xả sau hộp than (đứng đầu gió). — Không đạt: Có mùi dung môi rõ: than sắp bão hòa → báo tổ trưởng lên kế hoạch thay than.', '鼻闻']),
      formSym_(['VISUAL', '5S thiết bị và khu vực xung quanh', '设备及周边5S', 'Sạch, gọn, lối đi thông', '清洁、整齐、通道畅通', 'Nhìn: Nhìn thân quạt, hộp than và khu vực xung quanh. — Không đạt: Dọn ngay trong ca; không để vật dễ cháy gần hộp than.', '目视'])
    ] },
  { key: 'KB-11', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Thang máy – kiểm tra hằng ngày', name_zh: '电梯–每日点检',
    note_vi: 'Thiết bị: Thang máy (bảo trì định kỳ do nhà thầu). An toàn: nhân viên nội bộ chỉ kiểm tra từ trong cabin, sảnh tầng và phòng máy (đi cùng người phụ trách). Không vào nóc cabin, hố thang; không mở tủ điện, máy kéo – việc này của nhà thầu. Khi có sự cố: dừng thang, treo biển "Đang sửa chữa".',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['MECH', 'Vận hành lên / xuống, dừng tầng', '运行上/下、停层', 'Êm, không giật, không ồn lạ', '运行平稳，无冲击、无异响', 'Đi thử: Đi thử 1 vòng từ tầng dưới cùng lên tầng trên cùng và ngược lại; cảm nhận lúc khởi động, lúc dừng, nghe tiếng kêu. — Không đạt: Giật, rung, kêu lạ: ghi lại, gọi nhà thầu; nặng thì dừng thang, treo biển.', '试乘']),
      formSym_(['VISUAL', 'Độ bằng sàn khi dừng tầng', '平层精度', 'Lệch sàn ≤ 10 mm', '平层误差 ≤ 10 mm', 'Nhìn/đo: Khi cửa mở ở mỗi tầng, nhìn sàn cabin so với sàn tầng; nghi lệch thì đo bằng thước lá. — Không đạt: Lệch > 10 mm (vấp chân, xe đẩy vướng): dừng thang, treo biển, gọi nhà thầu.', '看/量']),
      formSym_(['VISUAL', 'Cửa cabin và cửa tầng đóng mở', '轿门、厅门开关', 'Êm, không kẹt, không va đập', '开关顺畅，无卡阻、无撞击', 'Nhìn/nghe: Quan sát cửa cabin và cửa tầng khi đóng mở ở từng tầng; nghe tiếng va, cọ, rít. — Không đạt: Kẹt, va đập, cửa tầng không khép kín: dừng thang, treo biển, gọi nhà thầu.', '看/听']),
      formSym_(['VISUAL', 'Mành chắn / thanh an toàn cửa', '光幕 / 安全触板', 'Chặn tay: cửa mở lại ngay', '遮挡后门立即重开', 'Thử: Khi cửa đang đóng, đưa tay hoặc vật mềm chắn giữa hai cánh cửa (không dùng chân, không dùng vật cứng). — Không đạt: Cửa không mở lại: dừng thang ngay, treo biển, gọi nhà thầu.', '测试']),
      formSym_(['VISUAL', 'Nút gọi tầng, nút cabin, hiển thị tầng', '召唤按钮、轿内按钮、楼层显示', 'Nút nhạy, hiển thị đúng', '按钮灵敏，显示正确', 'Thử: Bấm nút gọi tại từng tầng và các nút trong cabin; xem đèn nút, màn hiển thị tầng và chiều chạy. — Không đạt: Nút không nhận, hiển thị sai: ghi tầng/nút lỗi, báo nhà thầu.', '测试']),
      formSym_(['VISUAL', 'Đèn chiếu sáng, quạt cabin', '轿厢照明、风扇', 'Sáng đủ, quạt chạy êm', '照明充足，风扇正常', 'Nhìn: Nhìn đèn trần cabin, bật thử quạt thông gió. — Không đạt: Đèn cháy, quạt hỏng: báo nhà thầu thay; không tự tháo trần cabin.', '目视']),
      formSym_(['VISUAL', 'Rãnh ray cửa cabin và các tầng', '轿门、厅门地坎槽', 'Sạch, không vật kẹt', '清洁，无异物', 'Nhìn: Nhìn rãnh ray dưới cửa cabin và cửa từng tầng khi cửa đang mở. — Không đạt: Có sỏi, ốc vít, rác: giữ cửa mở, gắp ra bằng dụng cụ; không thò tay vào khe cửa.', '目视']),
      formSym_(['VISUAL', 'Biển tải trọng, nội quy, tem kiểm định', '载重标识、使用须知、检验合格证', 'Đầy đủ, rõ, còn hạn', '齐全、清晰、在有效期内', 'Nhìn: Nhìn biển tải trọng, nội quy sử dụng, tem/giấy kiểm định dán trong cabin. — Không đạt: Mất, mờ, hết hạn: báo trưởng bộ phận làm lại hoặc liên hệ kiểm định.', '目视']),
      formSym_(['VISUAL', '5S cabin, sảnh chờ các tầng', '轿厢及各层候梯厅5S', 'Sạch, không vật chắn cửa', '清洁，门口无杂物', 'Nhìn: Nhìn sàn, vách cabin và sảnh chờ các tầng; không để hàng hóa chắn cửa. — Không đạt: Dọn ngay trong ca; nhắc bộ phận để hàng chắn cửa.', '目视'])
    ] },
  { key: 'KB-12', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Tủ điện hạ thế, tụ bù – kiểm tra hằng ngày', name_zh: '低压配电柜及电容补偿柜–每日点检',
    note_vi: 'Thiết bị: Tủ điện hạ thế tổng + tủ tụ bù. Đồng hồ: V, A, cosφ đọc trên đồng hồ đa năng ở cửa tủ tổng; số cấp tụ đang đóng và cosφ đọc trên bộ điều khiển tụ bù. Đọc khi xưởng đang chạy tải bình thường. An toàn: kiểm tra hằng ngày chỉ nhìn từ ngoài, không mở nắp che thanh cái.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['ELEC', 'Điện áp dây 3 pha (U12, U23, U31)', '三相线电压', '380 ~ 420 V; lệch pha ≤ 2 %', '380~420 V，不平衡 ≤ 2%', 'Đồng hồ: Đồng hồ đa năng cửa tủ tổng, trang điện áp dây: đọc U12, U23, U31. — Không đạt: Ngoài 380–420 V hoặc lệch > 2 %: ghi giá trị, báo tổ trưởng; kiểm tra nấc phân áp MBA, báo điện lực nếu do lưới.', '看表']),
      formSym_(['ELEC', 'Dòng điện 3 pha (I1, I2, I3)', '三相电流', '≤ 80 % In ACB; lệch ≤ 10 %', '≤ 总开关额定 80%，不平衡 ≤ 10%', 'Đồng hồ: Đồng hồ đa năng, trang dòng điện: đọc I1, I2, I3; so với In ghi trên ACB tổng. — Không đạt: Quá 80 % In: báo để điều phối tải. Lệch > 10 %: kiểm tra, chia lại tải 1 pha.', '看表']),
      formSym_(['ELEC', 'Hệ số công suất cosφ', '功率因数', 'cosφ ≥ 0,90', '≥ 0.90', 'Đồng hồ: Đồng hồ đa năng trang PF/cosφ; đối chiếu số trên bộ điều khiển tụ bù. — Không đạt: < 0,90: kiểm tra bộ điều khiển tụ bù ở AUTO, cấp tụ có đóng không; báo kỹ thuật.', '看表']),
      formSym_(['ELEC', 'Bộ điều khiển tụ bù: chế độ, cấp đóng', '电容补偿控制器：模式、投切', 'AUTO, đóng cấp, không lỗi', '自动模式，正常投切，无报警', 'Nhìn: Bộ điều khiển tụ bù: đèn AUTO, đèn các cấp đang đóng, đèn ALARM / mã lỗi. — Không đạt: Ở MAN hoặc báo lỗi: ghi mã lỗi, chuyển AUTO nếu được phép, báo kỹ thuật.', '目视']),
      formSym_(['VISUAL', 'ACB, MCCB: trạng thái, không trip', 'ACB、MCCB 状态，无跳闸', 'Đúng trạng thái vận hành', '状态正确，无跳闸', 'Nhìn: Nhìn cần gạt / chỉ thị ON-OFF-TRIP của ACB tổng và các MCCB lộ ra. — Không đạt: MCCB trip: tìm nguyên nhân trước khi đóng lại, ghi vào bảng bất thường.', '目视']),
      formSym_(['QUALITY', 'Tiếng kêu, mùi khét, phóng điện', '异响、焦味、放电', 'Không kêu lạ, mùi khét', '无异响、无焦味', 'Nghe: Đứng ngoài tủ nghe tiếng rè, lách tách; ngửi mùi khét; nhìn khe tủ có chớp sáng. — Không đạt: Có mùi khét hoặc phóng điện: báo ngay, chuẩn bị cắt tải lộ đó, không mở tủ khi đang có điện.', '听/闻']),
      formSym_(['ELEC', 'Quạt thông gió tủ tổng, tủ tụ bù', '配电柜、电容柜散热风扇', 'Quạt chạy, lưới không tắc', '风扇运转，滤网无堵塞', 'Nhìn/nghe: Nghe quạt chạy, nhìn lưới lọc gió ở cửa tủ tổng và tủ tụ bù. — Không đạt: Quạt không chạy: kiểm tra cầu chì, thermostat, báo thay. Lưới tắc: vệ sinh.', '看/听']),
      formSym_(['VISUAL', 'Phòng điện: khô ráo, không dột, kín', '配电房：干燥、无漏水、密封', 'Khô, kín, không dột/chuột', '干燥、密封，无漏水、无鼠', 'Nhìn: Nhìn trần, sàn, máng cáp phòng điện; cửa, lỗ cáp kín; không nước dột, phân chuột. — Không đạt: Dột nước, lỗ hở: báo sửa ngay, che chắn tủ; bịt lỗ cáp.', '目视']),
      formSym_(['VISUAL', 'Cửa tủ, biển cảnh báo, lối đi, 5S', '柜门、警示牌、通道、5S', 'Cửa khóa, lối đi thông', '柜门上锁，通道畅通', 'Nhìn: Cửa tủ đóng khóa, biển cảnh báo đủ, lối đi trước tủ không để đồ. — Không đạt: Dọn ngay trong ca, khóa cửa tủ, bổ sung biển báo.', '目视'])
    ] }
];

// ===== 37_dossier.js =====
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
    if (!t || a.archived_at || (templateId && a.template_id !== templateId)) return;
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
  var locks = activeLocks_(), lockRows = lockReady_() ? readRows_('MonthLocks') : [];
  var macs = readRows_('Machines').map(function (m) { return macInYm_(m, ym, lockRows); }).filter(function (m) {
    if (!dossierAreaOk_(ctx, inArea, m.area_id)) return false;
    var asgs = asgBy[m.machine_id] || [], rt = runsBy[m.machine_id] || {};
    // Tháng đang chốt (d1.33): máy vào tập theo gán, mẫu lúc chốt (như lúc dựng phiếu qua monthData_)
    var ids = {};
    asgs.forEach(function (a) { ids[a.template_id] = true; });
    Object.keys(rt).forEach(function (tid) { ids[tid] = true; });
    var md = frozenMonth_({ ym: ym, machine: m, assignments: asgs, templates: Object.keys(ids).map(function (id) { return tplById[id]; }).filter(Boolean) }, locks, areas);
    var tb = {};
    md.templates.forEach(function (t) { tb[t.template_id] = t; });
    return dossierTplsOf_(md.machine, md.assignments, tb, rt, ym, templateId).length > 0;
  });
  var acode = function (m) { var a = areas[m.area_id]; return a ? String(a.area_code || a.name_vi || '') : '￿'; };
  macs.sort(function (a, b) { return acode(a).localeCompare(acode(b)) || macCmp_(a, b); });
  var sections = macs.map(function (m) { return { k: 'M', id: m.machine_id }; });
  if (p.utilities === true && !templateId && meterReady_()) {
    var anyMeter = readRows_('Meters').some(function (m) { return !m.archived_at && dossierAreaOk_(ctx, inArea, m.area_id); });
    if (anyMeter) sections.push({ k: 'U' });
  }
  if (!sections.length) throw validationError_([fieldError_('ym', 'DOSSIER_EMPTY')]);
  if (sections.length > DOSSIER_MAX_SECTIONS_) throw validationError_([fieldError_('ym', 'DOSSIER_TOO_BIG')]);
  return { ym: ym, area_id: areaId, template_id: templateId, area: areaId ? areas[areaId] : null, template: templateId ? tplById[templateId] : null, sections: sections };
}

/* ---------------- Tài liệu ---------------- */

/** Mở lại tài liệu tạm của việc (bước sau) — khổ A4 ngang, lề như phiếu một máy */
function dossierOpen_(job) {
  var doc = DocumentApp.openById(job.doc_id);
  return { doc: doc, body: doc.getBody(), width: 842 - 2 * PDF_MARGIN_, t0: Date.now(), budgetMs: DOSSIER_SECTION_MS_, logo: false };
}

/** Bước trước hỏng giữa chừng: bỏ các phần tử đã thêm sau mốc đã lưu (để không in trùng nửa phiếu) */
function dossierTrim_(pd, n) {
  if (!n || pd.body.getNumChildren() <= n) return;
  // Google không cho xóa đoạn đứng cuối tài liệu: thêm một đoạn trống nhỏ làm đoạn cuối rồi xóa hết phần dở trước nó (d1.50;
  // trước đây dừng ngay ở đoạn cuối nên nửa phiếu còn lại, phiếu đó in hai lần)
  pdfPara_(pd.body.appendParagraph(' '), { text: true, size: 1, color: PDF_C_.ink });
  for (var i = pd.body.getNumChildren() - 2; i >= n; i--) {
    (function (el) { pdfTry_('trim', function () { el.removeFromParent(); }); })(pd.body.getChild(i));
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
  var t = pdfAppendTable_(pd, rows);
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
    scope: userAreas_(ctx.user), sections: plan.sections, next: 0, toc: [], lease: 0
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
    sections: job.sections.map(function (s) { var m = s.k === 'M' ? macById[s.id] : null; return m ? { k: 'M', code: m.machine_code, name_vi: m.name_vi || '', name_zh: m.name_zh || '' } : { k: s.k }; })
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
      var entry = sec.k === 'U' ? dossierUtil_(ctx, pd, job) : dossierMachine_(ctx, pd, job, sec, job.next, logo, dir, lk, meM);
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
      var name = (e.code || '') + ' · ' + (e.vi || e.zh || '') + (e.vi && e.zh ? '\n' + e.zh : '') + (e.area ? '  (' + e.area + ')' : '');
      if (e.skip) cells = [String(i + 1), name, lab_('ds.skip_' + (e.skip === 'NO_TEMPLATE' ? 'tpl' : 'other')), '', '', ''];
      else {
        var g = e.grids || [];
        g.forEach(function (x) { tot.done += x.done; tot.due += x.due; tot.miss += x.miss.length; tot.open += x.open; tot.fail += x.fail; });
        // Mỗi biểu chiếm số dòng bằng nhau ở cả bốn cột (dòng bảo dưỡng ở cột này thì cột kia để dòng trống) — biểu sau không lệch dòng (d1.50)
        var cols = [[], [], [], []];
        g.forEach(function (x) {
          var part = [
            [(x.f || '—') + shiftTxt(x.s)],
            [x.done + '/' + x.due].concat(x.pm ? [lab_('ds.pm_done', { N: x.pm[0], M: x.pm[1] })] : []),
            [(x.miss.length ? dossierDays_(x.miss) : '—') + (x.exc ? ' (' + lab_('ds.excused', { N: x.exc }) + ')' : '')].concat(x.pm && x.pm[2] ? [lab_('ds.pm_open', { N: x.pm[2] })] : []),
            [x.open ? String(x.open) : '—']
          ];
          var h = Math.max.apply(null, part.map(function (p) { return p.length; }));
          part.forEach(function (p, c) { while (p.length < h) p.push(''); cols[c] = cols[c].concat(p); });
        });
        cells = [String(i + 1), name].concat(cols.map(function (c) { return c.join('\n').replace(/\n+$/, ''); }));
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
      area_id: job.area_id, area: job.area_name, template: job.template_name, sections: job.sections.length, totals: tot, locked: !!job.locked };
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

// ===== 38_month_lock.js =====
/* 38_month_lock: Chốt tháng (d1.22, người dùng chốt 05/12/2026 — ISO kiểm giấy: in cả tập, ký xong thì khóa tháng).
 * Trưởng bộ phận trở lên chốt một tháng đã hết cho khu vực mình (người không gán khu vực chốt cả nhà máy, area_id '*') có PIN.
 * Tháng đã chốt: mọi thao tác ghi vào dữ liệu của tháng đó bị từ chối MONTH_LOCKED — lượt kiểm (cả bản offline gửi muộn), xử lý
 * Không đạt, lý do bỏ sót, xác nhận / bỏ xác nhận ngày, chỉ số điện nước (ghi, sửa, dời, hủy, nhập Excel), sự kiện đồng hồ.
 * Chốt khu vực cha thì khu vực con cũng chốt. Mở khóa: Trưởng bộ phận + PIN + lý do, giữ lịch sử (dòng chuyển UNLOCKED, không xóa) để
 * bản in lại ghi "Đã chốt ngày … · mở khóa ngày …". Cần schema 1.4.0 (sheet MonthLocks, chạy migrateSchema); chưa migrate thì không
 * khóa gì, chốt báo MIGRATE_REQUIRED.
 * Điện nước: chỉ số tính kỳ theo cả các số sau nó (tiêu thụ ngày D = số đầu ngày D+1 − số đầu ngày D, NEEDS_REVIEW, mốc gốc) nên
 * chỉ số ở thời điểm t bị khóa khi có tháng đã chốt từ tháng của t trở về sau (cùng khu vực đồng hồ).
 * Giữ nguyên tháng đã chốt (d1.33): xem "Ảnh chụp lúc chốt" bên dưới.
 * Tuần nối hai tháng, máy chuyển khu vực sau khi chốt / xác nhận (d1.49): xem hai mục cùng tên bên dưới. */

var MONTH_LOCK_SCHEMA_ = '1.4.0';

/** Máy chủ đã chạy migrateSchema có sheet MonthLocks (schema ≥ 1.4.0) */
function lockReady_(st) {
  try {
    var v = st ? stateGet_(st, 'schema_version', '') : sysStateCached_().schema_version;
    return cmpVersion_(v || '0', MONTH_LOCK_SCHEMA_) >= 0;
  } catch (e) { return false; }
}

/** Các dòng chốt đang hiệu lực (status LOCKED); [] khi chưa migrate */
function activeLocks_() {
  if (!lockReady_()) return [];
  return readRows_('MonthLocks').filter(function (l) { return !l.archived_at && l.status === 'LOCKED'; });
}

/** Khu vực và các khu vực cha (theo parent_area_id) — chốt khu vực cha thì khu vực con cũng chốt */
function areaChain_(areaId, areasById) {
  var out = [], seen = {}, x = String(areaId || '');
  while (x && !seen[x]) {
    seen[x] = true;
    out.push(x);
    var a = areasById[x];
    x = a ? String(a.parent_area_id || '') : '';
  }
  return out;
}

function areasById_() {
  var by = {};
  readRows_('Areas').forEach(function (a) { by[a.area_id] = a; });
  return by;
}

/** Dòng chốt phủ khu vực areaId trong số `locks` (ưu tiên '*'); null nếu không có */
function lockCovering_(locks, areaId, areasBy) {
  if (!locks.length) return null;
  var all = locks.filter(function (l) { return l.area_id === '*'; })[0];
  if (all) return all;
  var chain = areaChain_(areaId, areasBy || areasById_());
  return locks.filter(function (l) { return chain.indexOf(String(l.area_id)) >= 0; })[0] || null;
}

/** Tháng ym đã chốt cho khu vực areaId → dòng chốt, không thì null */
function monthLockOf_(ym, areaId, locks) {
  var ls = (locks || activeLocks_()).filter(function (l) { return l.ym === ym; });
  return ls.length ? lockCovering_(ls, areaId) : null;
}

/** Lỗi trường MONTH_LOCKED có tháng trong lời báo ("Tháng 11/2026 đã chốt…") */
function monthLockedErr_(field, ym, row) {
  if (arcIsArchived_(ym)) return yearArchivedErr_(field, ym, row); // năm đã lưu trữ (d1.29)
  var e = fieldError_(field, 'MONTH_LOCKED', row);
  var m = String(ym || '');
  var t = m.slice(5, 7) + '/' + m.slice(0, 4);
  e.message_vi = 'Tháng ' + t + ' đã chốt — không ghi, sửa được nữa. Cần sửa thì Trưởng bộ phận mở khóa tháng (Báo cáo → Hồ sơ tháng)';
  e.message_zh = m.slice(0, 4) + '年' + Number(m.slice(5, 7)) + '月已结账——不能再录入或修改。如需修改，请部门主管解锁该月（报表 → 月度档案）';
  e.ym = m;
  return e;
}

/**
 * Ném MONTH_LOCKED khi ngày làm việc workDate thuộc tháng đã chốt của khu vực areaId (lượt kiểm, bất thường, bỏ sót, xác nhận ngày).
 * archivedOk: không chặn năm đã lưu trữ (Không đạt chưa xử lý được giữ lại trong app để xử lý nốt, d1.49)
 */
function assertMonthOpen_(workDate, areaId, field, archivedOk) {
  if (!archivedOk) assertNotArchived_(workDate, field || 'work_date');
  var ym = String(workDate || '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) return;
  var l = monthLockOf_(ym, areaId);
  if (l) throw validationError_([monthLockedErr_(field || 'work_date', ym)]);
}

/* ---------------- Máy chuyển khu vực sau khi chốt / xác nhận (d1.49) ----------------
 * Khu vực máy lấy từ M&E nên đổi bất cứ lúc nào, còn dòng chốt / xác nhận ngày ghi theo khu vực. Lúc lấy danh sách từ M&E thấy máy đổi khu
 * vực thì ghi khu vực cũ vào các dòng bị ảnh hưởng:
 *  - MonthLocks.summary_json.mv = {machine_id: khu vực của máy trong tháng đó}: máy rời khu vực đã chốt thì tháng đó vẫn khóa, vẫn in
 *    trong hồ sơ khu vực cũ; máy vào khu vực đã chốt thì tháng đó vẫn theo khu vực cũ (chưa chốt thì vẫn ghi được).
 *  - DayConfirms.summary_json.mv = [machine_id]: ngày đã xác nhận ở khu vực cũ vẫn khóa sửa và in ✓ cho máy đó.
 * Đồng hồ đổi khu vực (meter.edit, nhập Excel) cũng ghi vào MonthLocks.summary_json.mv = {meter_id: khu vực cũ} (d1.51, meterMoveWrites_).
 * App có cùng quy tắc ở js/data.js (areaOfMonth, confirmCovers). */
var MOVE_CONFIRM_DAYS_ = 62;

/** Khu vực của máy trong tháng ym (tháng đã chốt lúc máy còn ở khu vực khác thì là khu vực đó). rows: các dòng MonthLocks đọc sẵn */
function macAreaYm_(mac, ym, rows) {
  var cur = String((mac && mac.area_id) || '');
  if (!mac) return cur;
  var a = mvAreaYm_(mac.machine_id, ym, rows || (lockReady_() ? readRows_('MonthLocks') : []));
  return a === null ? cur : a;
}

/** Khu vực đã ghi lại cho máy / đồng hồ `id` trong tháng ym (đổi khu vực sau khi tháng đó chốt); null khi không có */
function mvAreaYm_(id, ym, rows) {
  for (var i = 0; i < rows.length; i++) {
    var l = rows[i], mv = l.ym === ym && !l.archived_at && l.summary_json ? l.summary_json.mv : null;
    if (mv && mv[id] !== undefined) return String(mv[id]);
  }
  return null;
}

/** Khu vực của đồng hồ trong tháng ym (chuyển khu vực sau khi chốt: khu vực cũ) */
function meterAreaYm_(m, ym) {
  var a = lockReady_() ? mvAreaYm_(m.meter_id, ym, readRows_('MonthLocks')) : null;
  return a === null ? String(m.area_id || '') : a;
}

/** Bản sao của máy với khu vực trong tháng ym (cùng đối tượng khi không đổi) */
function macInYm_(mac, ym, rows) {
  var a = macAreaYm_(mac, ym, rows);
  return !mac || a === String(mac.area_id || '') ? mac : Object.assign({}, mac, { area_id: a });
}

/** Dòng xác nhận ngày c phủ máy macId đang ở khu vực areaId */
function confirmCovers_(c, areaId, macId) {
  if (c.area_id === '*' || c.area_id === areaId) return true;
  var mv = c.summary_json && c.summary_json.mv;
  return !!macId && Array.isArray(mv) && mv.indexOf(macId) >= 0;
}

/** Dòng ghi summary_json.mv mới (null khi vượt cỡ một ô Sheet: 50 000 ký tự) */
function mvWrite_(sheet, row, mv, nowIso) {
  var sj = Object.assign({}, row.summary_json && typeof row.summary_json === 'object' ? row.summary_json : {}, { mv: mv });
  if (JSON.stringify(sj).length > 49000) return null;
  var u = Object.assign({}, row, { summary_json: sj, record_version: (row.record_version || 0) + 1, updated_at: nowIso, updated_by: SYSTEM_USER });
  delete u.__row;
  return { sheet: sheet, mode: 'update', row: u };
}

/** Dòng MonthLocks cần ghi khi máy / đồng hồ đổi khu vực. moved: [{id (machine_id | meter_id), from, to}] */
function lockMoveWrites_(moved, areasBy, nowIso) {
  var out = [];
  var rows = lockReady_() ? readRows_('MonthLocks') : [];
  rows.forEach(function (l) {
    if (l.archived_at || l.status !== 'LOCKED' || l.area_id === '*' || arcIsArchived_(l.ym)) return;
    var mv = Object.assign({}, l.summary_json && l.summary_json.mv), n = 0;
    moved.forEach(function (x) {
      if (mvAreaYm_(x.id, l.ym, rows) !== null) return; // khu vực trong tháng này đã ghi ở lần chuyển trước
      if ((areaChain_(x.from, areasBy).indexOf(l.area_id) >= 0) === (areaChain_(x.to, areasBy).indexOf(l.area_id) >= 0)) return;
      mv[x.id] = x.from; n++;
    });
    var w = n ? mvWrite_('MonthLocks', l, mv, nowIso) : null;
    if (w) out.push(w);
  });
  return out;
}

/** Đồng hồ đổi khu vực (d1.51): moved [{id: meter_id, from, to}] → dòng MonthLocks cần ghi thêm */
function meterMoveWrites_(moved) {
  return moved.length ? lockMoveWrites_(moved, areasById_(), isoVN_(now_())) : [];
}

/** Dòng MonthLocks, DayConfirms cần ghi thêm khi các dòng Machines sắp ghi (writes) có máy đổi khu vực */
function areaMoveWrites_(writes) {
  var was = {}, moved = [];
  readRows_('Machines').forEach(function (m) { was[m.machine_id] = m; });
  writes.forEach(function (w) {
    if (w.sheet !== 'Machines' || w.mode !== 'update') return;
    var o = was[w.row.machine_id], a = String((o && o.area_id) || ''), b = String(w.row.area_id || '');
    if (o && a !== b) moved.push({ mac: o, from: a, to: b });
  });
  if (!moved.length) return [];
  var nowIso = isoVN_(now_());
  var out = lockMoveWrites_(moved.map(function (x) { return { id: x.mac.machine_id, from: x.from, to: x.to }; }), areasById_(), nowIso);
  var since = addDaysIso_(todayVN_(), -MOVE_CONFIRM_DAYS_);
  var confirms = readRowsWhere_('DayConfirms', ['work_date'], function (c) { return String(c.work_date) >= since; }).filter(function (c) { return !c.archived_at; });
  confirms.forEach(function (c) {
    if (c.area_id === '*') return;
    var old = (c.summary_json && c.summary_json.mv) || [];
    var add = moved.filter(function (x) { return c.area_id === x.from && old.indexOf(x.mac.machine_id) < 0; }).map(function (x) { return x.mac.machine_id; });
    var w = add.length ? mvWrite_('DayConfirms', c, old.concat(add), nowIso) : null;
    if (w) out.push(w);
  });
  return out;
}

/* ---------------- Tuần nối hai tháng (d1.49) ----------------
 * Lượt kiểm, bất thường, lý do của tuần nối hai tháng in ở cả hai tháng (d1.46) nhưng khóa theo tháng của ngày làm việc. Tháng kia đã chốt:
 * bản ghi có trước lúc chốt đã nằm trong bản đã ký → không sửa được (assertSpillOpen_); bản ghi sau lúc chốt không vào bản in lại của tháng
 * đó (frozenMonth_), chỉ in ở tháng còn mở. */

/** Tháng kia của kỳ tuần nối hai tháng ('' khi tuần nằm gọn trong một tháng hoặc không phải kỳ tuần) */
function spillYm_(r) {
  var wd = String((r && r.work_date) || '').slice(0, 10);
  if (!r || !/^\d{4}-W\d{2}$/.test(String(r.period_key || '')) || !isDateStr_(wd)) return '';
  var mon = addDaysIso_(wd, 1 - (new Date(wd + 'T00:00:00Z').getUTCDay() || 7));
  var a = mon.slice(0, 7), b = addDaysIso_(mon, 6).slice(0, 7);
  return a === b ? '' : (wd.slice(0, 7) === a ? b : a);
}

/** Sửa bản ghi đã có (lượt kiểm, lý do bỏ sót) của tuần nối hai tháng đã in trong tháng kia rồi chốt → ném MONTH_LOCKED của tháng đó */
function assertSpillOpen_(r, mac, field) {
  var ym = spillYm_(r);
  if (!ym || arcIsArchived_(ym)) return;
  var l = monthLockOf_(ym, macAreaYm_(mac, ym));
  if (l && String(r.created_at || '') <= String(l.locked_at || '')) throw validationError_([monthLockedErr_(field || 'work_date', ym)]);
}

/** Bản ghi của tháng đã chốt lúc `at` nhìn như lúc chốt: bỏ bản ghi tuần nối hai tháng thêm sau đó; xử lý sau đó coi như chưa xử lý */
function spillAt_(list, ym, at) {
  return (list || []).filter(function (r) { return String(r.work_date || '').slice(0, 7) === ym || String(r.created_at || '') <= at; }).map(function (r) {
    if (r.status !== 'RESOLVED' || String(r.work_date || '').slice(0, 7) === ym || String(r.resolved_at || '') <= at) return r;
    return Object.assign({}, r, { status: 'OPEN', resolution_vi: '', resolution_zh: '', resolved_by: '', resolved_at: '' });
  });
}

/** Dữ liệu chốt đọc sẵn để tra nhiều lần (nhập Excel, sửa nhiều chỉ số): mọi dòng MonthLocks, dòng đang chốt, cây khu vực */
function meterLocks_() {
  var rows = lockReady_() ? readRows_('MonthLocks') : [];
  var act = rows.filter(function (l) { return !l.archived_at && l.status === 'LOCKED'; });
  return { rows: rows, act: act, areasBy: act.length ? areasById_() : {} };
}

/** Các dòng đang chốt phủ đồng hồ m {meter_id, area_id}, theo khu vực của đồng hồ trong tháng đó (đổi khu vực sau khi chốt: khu vực cũ, d1.51) */
function meterLocksOf_(m, lc) {
  return lc.act.filter(function (l) {
    if (l.area_id === '*') return true;
    var a = mvAreaYm_(m.meter_id, l.ym, lc.rows);
    return areaChain_(a === null ? m.area_id : a, lc.areasBy).indexOf(String(l.area_id)) >= 0;
  });
}

/** Chỉ số đo trước mốc này thuộc tháng đã chốt của đồng hồ (ms: hết tháng chốt gần nhất); null khi chưa chốt tháng nào */
function meterLockedUntil_(m, lc) {
  var yms = meterLocksOf_(m, lc).map(function (l) { return String(l.ym); }).sort();
  if (!yms.length) return null;
  var y = Number(yms[yms.length - 1].slice(0, 4)), mo = Number(yms[yms.length - 1].slice(5, 7));
  return Date.UTC(y, mo, 1) - 7 * 3600000; // 00:00 giờ Việt Nam ngày 1 tháng sau
}

/** Tháng đã chốt sớm nhất ≥ tháng của thời điểm `at` phủ đồng hồ m {meter_id, area_id} (chỉ số, sự kiện đồng hồ); null nếu không có */
function meterLockAt_(at, m, lc) {
  var t = at ? parseTime_(at) : null;
  if (!t) return null;
  var ym = isoVN_(t).slice(0, 7);
  if (arcIsArchived_(isoVN_(t).slice(0, 10))) return { ym: ym, area_id: '*', status: 'ARCHIVED', archived: true }; // năm đã lưu trữ (d1.29)
  var hit = meterLocksOf_(m, lc).filter(function (l) { return String(l.ym) >= ym; }).sort(function (a, b) { return String(a.ym).localeCompare(String(b.ym)); });
  return hit[0] || null;
}

/** Ném MONTH_LOCKED khi chỉ số / sự kiện lúc `at` của đồng hồ m thuộc hoặc trước tháng đã chốt. lc: meterLocks_() */
function assertMeterOpen_(at, m, field, lc) {
  var l = meterLockAt_(at, m, lc);
  if (l) throw validationError_([monthLockedErr_(field, l.ym)]);
}

/**
 * Lịch sử chốt của tháng ym phủ khu vực areaId (mọi dòng kể cả đã mở khóa, cũ trước) — dòng "Bản chốt / mở khóa" trên bản in.
 * areaId '*' = chỉ dòng cả nhà máy; '' (máy không có khu vực) = dòng cả nhà máy. rows/areasBy: truyền sẵn khi gọi nhiều lần (hồ sơ tháng).
 */
function lockHistory_(ym, areaId, rows, areasBy) {
  if (!rows) rows = lockReady_() ? readRows_('MonthLocks') : [];
  rows = rows.filter(function (l) { return !l.archived_at && l.ym === ym; });
  if (!rows.length) return [];
  var chain = areaId && areaId !== '*' ? areaChain_(areaId, areasBy || areasById_()).concat(['*']) : ['*'];
  return rows.filter(function (l) { return chain.indexOf(String(l.area_id)) >= 0; })
    .sort(function (a, b) { return String(a.locked_at).localeCompare(String(b.locked_at)); });
}

/**
 * Dòng trạng thái chốt in trên bản in. hist = lockHistory_ (cũ trước). Trả null khi tháng chưa từng chốt, không thì
 * {full (trang mục lục hồ sơ), short (ô phải của phiếu từng máy), locked}:
 *  - đang chốt: "Bản chốt — chốt ngày 03/12/2026 (Nguyễn A)"; đã từng mở khóa thì "chốt lại ngày … ; đã mở khóa n lần, gần nhất …"
 *  - đang mở khóa: "Đã mở khóa ngày 05/12/2026 (Nguyễn B) — số liệu có thể khác bản đã ký (chốt ngày 03/12/2026)"
 */
function lockLine_(hist, dir) {
  if (!hist || !hist.length) return null;
  var nm = function (id) { var u = dir && dir[id]; return u ? u.display_name || u.employee_code || '' : ''; };
  var cur = hist.filter(function (l) { return l.status === 'LOCKED'; }).slice(-1)[0];
  var opened = hist.filter(function (l) { return l.status === 'UNLOCKED' && l.unlocked_at; })
    .sort(function (a, b) { return String(a.unlocked_at).localeCompare(String(b.unlocked_at)); });
  if (cur) {
    var v = { D: fmtDateVN_(cur.locked_at), B: nm(cur.locked_by) || '—' };
    var full = opened.length ? lab_('lock.line_relocked', Object.assign(v, { N: opened.length, U: fmtDateVN_(opened[opened.length - 1].unlocked_at) })) : lab_('lock.line_locked', v);
    return { locked: true, full: full, short: lab_('lock.short_locked', { D: fmtDateVN_(cur.locked_at) }) };
  }
  var last = opened[opened.length - 1] || hist[hist.length - 1];
  var u = { U: fmtDateVN_(last.unlocked_at || last.locked_at), B: nm(last.unlocked_by) || '—', D: fmtDateVN_(last.locked_at) };
  return { locked: false, full: lab_('lock.line_reopened', u), short: lab_('lock.short_reopened', { U: u.U }) };
}

/* ---------------- Ảnh chụp lúc chốt (d1.33) ----------------
 * Bản in của một tháng còn phụ thuộc những thứ sửa ở nơi khác: lịch ngày nghỉ, gán mẫu (đang tính kỳ hay đã ngừng, ngày bắt đầu — app tự
 * đặt lại khi gán lại / dùng lại mẫu, tiêu chuẩn riêng), mẫu (phiên bản hạng mục, tên, tần suất, ca, nghỉ theo lịch, mã biểu, đang dùng,
 * lịch bảo dưỡng). Lúc chốt, dòng chốt ghi lại những thứ đó cho tháng (summary_json.frz); bản in lại của tháng đang chốt (PDF một máy,
 * hồ sơ tháng, Bảng tháng qua check.month) dùng ảnh chụp → sửa mẫu, đổi ngày nghỉ hằng tuần, ngừng / gán lại máy sau khi chốt không làm
 * bản in khác bản đã ký, mà vẫn áp cho các tháng sau. Ngày lễ/Tết và ngày lịch bảo dưỡng nằm trong tháng đã chốt thì chặn hẳn
 * (MONTH_LOCKED): muốn sửa thì mở khóa tháng, sửa, in lại, chốt lại (ảnh chụp mới). Dòng chốt trước d1.33 không có ảnh chụp: như cũ.
 * Ảnh chụp không gửi xuống app khi đồng bộ (lockSlim_ — app chỉ biết có ảnh chụp: summary_json.fz) để bootstrap không nặng thêm.
 */
var LOCK_FRZ_MAX_ = 45000;

/**
 * Ảnh chụp của dòng chốt khu vực areaId ('*' = cả nhà máy) tháng ym: {v, cal, tpl, asg[, nov]}; null khi quá LOCK_FRZ_MAX_ ký tự.
 *  cal: {off_weekdays, off_dates_json (chỉ ngày trong tháng)}
 *  tpl: {template_id: {r revision, f frequency, s shifts, o off_days, a active, c form_code, n [name_vi, name_zh], p {item_key: [ngày KH trong tháng]}}}
 *  asg: {assignment_id: [start_date, on (gán + máy còn dùng lúc chốt: 1|0), overrides_json?]} — gán của máy thuộc khu vực
 *  sh: giờ ca lúc chốt (d1.49 — bớt ca sau đó không làm mất bảng của ca đó)
 *  ut: đồng hồ điện nước lúc chốt (d1.52, lockMeters_) — báo cáo điện nước, cân bằng tổng – nhánh của tháng (metersInYm_)
 */
function lockFreeze_(ym, areaId, areasBy, macs, asgs, tpls, runs, lockRows) {
  var macIn = {};
  macs.forEach(function (m) { if (areaId === '*' || areaChain_(m.area_id, areasBy).indexOf(areaId) >= 0) macIn[m.machine_id] = m; });
  var tplBy = {};
  tpls.forEach(function (t) { tplBy[t.template_id] = t; });
  var use = {}, asg = {};
  asgs.forEach(function (a) {
    var m = macIn[a.machine_id];
    if (!m || a.archived_at || !tplBy[a.template_id]) return;
    var on = a.active && m.active ? 1 : 0;
    asg[a.assignment_id] = a.overrides_json ? [String(a.start_date || ''), on, a.overrides_json] : [String(a.start_date || ''), on];
    use[a.template_id] = true;
  });
  runs.forEach(function (r) { if (macIn[r.machine_id]) use[r.template_id] = true; });
  var tpl = {};
  Object.keys(use).forEach(function (id) {
    var t = tplBy[id];
    if (!t) return;
    var plan = pmPlan_(t), p = {};
    Object.keys(plan).forEach(function (k) {
      var ds = plan[k].filter(function (d) { return d.slice(0, 7) === ym; });
      if (ds.length) p[k] = ds;
    });
    tpl[id] = { r: Number(t.revision) || 1, f: t.frequency, s: String(t.shifts || ''), o: t.off_days === true, a: !!t.active, c: String(t.form_code || ''),
      n: [String(t.name_vi || ''), String(t.name_zh || '')], p: p };
  });
  var wd = setting_('off_weekdays'), od = setting_('off_dates_json');
  var cal = {
    off_weekdays: wd === null || wd === undefined ? '' : String(wd),
    off_dates_json: (Array.isArray(od) ? od : []).filter(function (o) { return o && String(o.d).slice(0, 7) === ym; })
  };
  var frz = { v: 1, cal: cal, tpl: tpl, asg: asg, sh: shiftsCfg_().map(function (s) { return { no: Number(s.no), start: s.start, end: s.end }; }) };
  var ut = lockMeters_(ym, areaId, areasBy, lockRows || []);
  if (ut) frz.ut = ut;
  if (JSON.stringify(frz).length <= LOCK_FRZ_MAX_) return frz;
  delete frz.ut; // quá lớn: bỏ ảnh chụp đồng hồ trước (báo cáo điện nước theo đồng hồ hiện tại, như trước d1.52)
  if (JSON.stringify(frz).length <= LOCK_FRZ_MAX_) return frz;
  // Quá lớn: bỏ tiêu chuẩn riêng (bản in lại dùng tiêu chuẩn riêng hiện tại), vẫn quá thì không chụp (như trước d1.33)
  Object.keys(asg).forEach(function (k) { asg[k] = asg[k].slice(0, 2); });
  frz.nov = 1;
  return JSON.stringify(frz).length <= LOCK_FRZ_MAX_ ? frz : null;
}

/**
 * Đồng hồ thuộc khu vực areaId trong tháng ym lúc chốt: {w (cửa sổ chốt kỳ, giờ), tol {loại: ngưỡng chung %}, c (mã biểu mẫu),
 * mt: {meter_id: [đồng hồ tổng, ngưỡng riêng | null, đang dùng 1|0]}}; null khi không có đồng hồ
 */
function lockMeters_(ym, areaId, areasBy, lockRows) {
  if (!meterReady_()) return null;
  var mt = {}, n = 0;
  metersAll_().forEach(function (m) {
    var a = mvAreaYm_(m.meter_id, ym, lockRows);
    if (areaId !== '*' && areaChain_(a === null ? m.area_id : a, areasBy).indexOf(areaId) < 0) return;
    mt[m.meter_id] = [String(m.parent_meter_id || ''), lossTolNum_(m.loss_tol_pct), m.active === false ? 0 : 1];
    n++;
  });
  return n ? { w: windowHours_(), tol: lossTolCfg_(), c: trimStr_(setting_('utility_form_code')), mt: mt } : null;
}

/** Dòng chốt gửi xuống app: bỏ ảnh chụp (nặng), chỉ để dấu fz: 1 */
function lockSlim_(o) {
  if (!o || !o.summary_json || typeof o.summary_json !== 'object' || !o.summary_json.frz) return o;
  var sj = {};
  Object.keys(o.summary_json).forEach(function (k) { if (k !== 'frz') sj[k] = o.summary_json[k]; });
  sj.fz = 1;
  return Object.assign({}, o, { summary_json: sj });
}

/**
 * Dòng chốt có ảnh chụp dùng cho tháng ym của khu vực areaId: trong các dòng đang chốt phủ khu vực, dòng chốt sớm nhất (lần chốt đầu
 * = bản đã ký); null khi không có (tháng chưa chốt, đã mở khóa, chốt trước d1.33).
 */
function lockFrozenFor_(ym, areaId, locks, areasBy) {
  var ls = (locks || activeLocks_()).filter(function (l) { return l.ym === ym && l.summary_json && l.summary_json.frz; });
  if (!ls.length) return null;
  var chain = null;
  return ls.filter(function (l) {
    if (l.area_id === '*') return true;
    if (!chain) chain = areaChain_(areaId, areasBy || areasById_());
    return chain.indexOf(String(l.area_id)) >= 0;
  }).sort(function (a, b) { return String(a.locked_at).localeCompare(String(b.locked_at)); })[0] || null;
}

/**
 * Dữ liệu tháng của một máy (monthData_) theo ảnh chụp lúc chốt khi tháng đang chốt: mẫu, gán thay bằng bản lúc chốt; md.frz =
 * {cal (lịch nghỉ lúc chốt), shifts (giờ ca lúc chốt | null), lock_id, at, changed (mẫu đã đổi phiên bản sau khi chốt)}. Máy coi như còn dùng (cờ on của gán đã gồm máy
 * còn dùng lúc chốt). Gán tạo sau khi chốt: không tính tháng đó. Không có ảnh chụp: trả nguyên md.
 */
function frozenMonth_(md, locks, areasBy) {
  var l = lockFrozenFor_(md.ym, md.machine.area_id || '', locks, areasBy);
  if (!l) return md;
  var fz = l.summary_json.frz;
  var changed = [];
  var templates = md.templates.map(function (t) {
    var x = fz.tpl[t.template_id];
    if (!x) return t;
    if (Number(x.r) !== Number(t.revision)) changed.push(t.template_id);
    // Lịch bảo dưỡng: tháng đã chốt theo ảnh chụp, các tháng khác theo lịch hiện tại (thống kê đợt nối sang tháng sau)
    var plan = pmPlan_(t), items = {};
    Object.keys(plan).forEach(function (k) {
      var o = plan[k].filter(function (d) { return d.slice(0, 7) !== md.ym; });
      if (o.length) items[k] = o;
    });
    Object.keys(x.p || {}).forEach(function (k) { items[k] = (items[k] || []).concat(x.p[k]).sort(); });
    var n = Array.isArray(x.n) ? x.n : [];
    return Object.assign({}, t, { revision: x.r, frequency: x.f, shifts: x.s, off_days: x.o === true, active: !!x.a, form_code: x.c,
      name_vi: n[0] !== undefined ? n[0] : t.name_vi, name_zh: n[1] !== undefined ? n[1] : t.name_zh, plan_json: { v: 1, items: items } });
  });
  var assignments = md.assignments.map(function (a) {
    var x = fz.asg[a.assignment_id];
    if (!x) return Object.assign({}, a, { active: false });
    var o = Object.assign({}, a, { start_date: x[0], active: x[1] === 1 });
    if (!fz.nov) o.overrides_json = x[2] || null;
    return o;
  });
  var out = Object.assign({}, md, {
    machine: Object.assign({}, md.machine, { active: true }), templates: templates, assignments: assignments,
    frz: { cal: fz.cal, shifts: Array.isArray(fz.sh) && fz.sh.length ? fz.sh : null, lock_id: l.lock_id, at: l.locked_at, changed: changed }
  });
  ['runs', 'abnormals', 'missed'].forEach(function (k) { if (md[k]) out[k] = spillAt_(md[k], md.ym, String(l.locked_at || '')); });
  return out;
}

/* ---------------- Chặn sửa ngày của tháng đã chốt (d1.33) ---------------- */

/** Ngày đổi giữa hai danh sách (thêm, bỏ, đổi loại) — a, b: {ngày: giá trị} */
function changedDates_(a, b) {
  var out = [];
  Object.keys(a).concat(Object.keys(b)).forEach(function (d) {
    if (out.indexOf(d) < 0 && JSON.stringify(a[d]) !== JSON.stringify(b[d])) out.push(d);
  });
  return out.sort();
}

/** Tháng đã chốt (sớm nhất, chưa lưu trữ) trong các ngày `dates`; areas: khu vực cần xét (null = bất kỳ khu vực — lịch nghỉ chung) */
function lockedYmIn_(dates, areas) {
  var yms = [];
  dates.forEach(function (d) { var ym = String(d).slice(0, 7); if (yms.indexOf(ym) < 0 && !arcIsArchived_(ym)) yms.push(ym); });
  if (!yms.length) return '';
  var locks = activeLocks_().filter(function (l) { return yms.indexOf(l.ym) >= 0; });
  if (!locks.length) return '';
  var areasBy = areas ? areasById_() : null;
  yms.sort();
  for (var i = 0; i < yms.length; i++) {
    var ls = locks.filter(function (l) { return l.ym === yms[i]; });
    if (!ls.length) continue;
    if (!areas) return yms[i];
    if (areas.some(function (ar) { return !!lockCovering_(ls, ar, areasBy); })) return yms[i];
  }
  return '';
}

/** Lịch ngày nghỉ: thêm / bỏ / đổi loại một ngày lễ, Tết thuộc tháng đã chốt → ném MONTH_LOCKED (lịch nghỉ dùng chung mọi khu vực) */
function assertOffDatesOpen_(oldList, newList) {
  var m = function (list) {
    var o = {};
    (Array.isArray(list) ? list : []).forEach(function (x) { if (x && x.d) o[String(x.d)] = String(x.t || ''); });
    return o;
  };
  var ym = lockedYmIn_(changedDates_(m(oldList), m(newList)), null);
  if (ym) throw validationError_([monthLockedErr_('off_dates_json', ym)]);
}

/** Lịch bảo dưỡng của mẫu: ngày kế hoạch thêm / bỏ trong tháng đã chốt của khu vực có máy gán mẫu → ném MONTH_LOCKED */
function assertPlanOpen_(tpl, newPlan) {
  var a = pmPlan_(tpl), b = pmPlan_({ plan_json: newPlan });
  var dates = [];
  Object.keys(a).concat(Object.keys(b)).forEach(function (k) {
    var sa = a[k] || [], sb = b[k] || [];
    sa.forEach(function (d) { if (sb.indexOf(d) < 0) dates.push(d); });
    sb.forEach(function (d) { if (sa.indexOf(d) < 0) dates.push(d); });
  });
  if (!dates.length) return;
  var macArea = {};
  readRows_('Machines').forEach(function (m) { macArea[m.machine_id] = String(m.area_id || ''); });
  var areas = [];
  readRows_('Assignments').forEach(function (x) {
    if (x.template_id !== tpl.template_id || x.archived_at) return;
    var ar = macArea[x.machine_id] || '';
    if (areas.indexOf(ar) < 0) areas.push(ar);
  });
  if (!areas.length) return;
  var ym = lockedYmIn_(dates, areas);
  if (ym) throw validationError_([monthLockedErr_('plan_json', ym)]);
}

/* ---------------- Actions ---------------- */

function monthLockYm_(p) {
  var ym = trimStr_(p.ym);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw validationError_([fieldError_('ym', 'INVALID_VALUE')]);
  return ym;
}

function assertLockReady_() {
  if (!lockReady_()) throw validationError_([fieldError_('ym', 'MIGRATE_REQUIRED')]);
}

/**
 * month.lock {ym, area_ids?, dossier_code?} (C3, PIN) — chốt tháng đã hết. Mặc định khu vực của người chốt (không gán khu vực = cả nhà
 * máy '*'); người có khu vực chỉ chốt khu vực mình. Khu vực đã được dòng chốt khác phủ (cả nhà máy / khu vực cha) thì bỏ qua; không còn
 * khu vực nào → ALREADY_LOCKED. Ghi tóm tắt (lượt kiểm, Không đạt chưa xử lý trong tháng) và số hồ sơ đã in kèm.
 */
function monthLock_(ctx) {
  assertLockReady_();
  var p = ctx.req.payload || {};
  var ym = monthLockYm_(p);
  // Tháng hết khi ngày làm việc cuối tháng đã hết (vào ca đầu ngày 01): 02:00 ngày 01 ca 3 của ngày cuối tháng còn đang kiểm (d1.49)
  if (periodSpan_('MONTH', monthPeriods_('MONTH', ym)[0]).end > nowEffMs_()) throw validationError_([fieldError_('ym', 'MONTH_NOT_ENDED')]);
  var mine = userAreas_(ctx.user);
  var want = Array.isArray(p.area_ids) && p.area_ids.length ? p.area_ids.map(String) : (mine.length ? mine : ['*']);
  if (mine.length && want.some(function (a) { return a === '*' || mine.indexOf(a) < 0; })) throw apiError_('FORBIDDEN');
  var areasBy = areasById_();
  if (want.some(function (a) { return a !== '*' && !own_(areasBy, a); })) throw validationError_([fieldError_('area_ids', 'NOT_FOUND')]);
  var code = trimStr_(p.dossier_code).slice(0, 40);
  return executeWrite_(ctx, {
    entity_type: 'MONTH', entity_id: ym,
    build: function () {
      var lockRows = readRows_('MonthLocks');
      var have = lockRows.filter(function (l) { return !l.archived_at && l.status === 'LOCKED' && l.ym === ym; });
      var todo = want.filter(function (a) { return a === '*' ? !have.some(function (l) { return l.area_id === '*'; }) : !lockCovering_(have, a, areasBy); });
      if (!todo.length) throw validationError_([fieldError_('ym', 'ALREADY_LOCKED')]);
      var macArea = {};
      var macs = readRows_('Machines').map(function (m) { return macInYm_(m, ym, lockRows); }); // khu vực của máy trong tháng (d1.49)
      macs.forEach(function (m) { macArea[m.machine_id] = m.area_id; });
      var asgs = readRows_('Assignments'), tpls = readRows_('Templates');
      var inMonth = function (r) { return String(r.work_date || '').slice(0, 7) === ym && !r.archived_at; };
      var runs = readRowsWhere_('Runs', ['work_date'], inMonth).filter(inMonth);
      var abn = readRowsWhere_('Abnormals', ['work_date', 'status'], function (a) { return a.status === 'OPEN' && String(a.work_date || '').slice(0, 7) === ym; }).filter(inMonth);
      var nowIso = isoVN_(now_());
      var writes = todo.map(function (a) {
        var under = function (mid) { return a === '*' || areaChain_(macArea[mid], areasBy).indexOf(a) >= 0; };
        var summary = {
          runs: runs.filter(function (r) { return under(r.machine_id); }).length,
          open_fail: abn.filter(function (x) { return under(x.machine_id); }).length
        };
        // Ảnh chụp lúc chốt (d1.33): bản in lại của tháng giữ nguyên lịch nghỉ, gán máy, mẫu như bản đã ký
        var frz = lockFreeze_(ym, a, areasBy, macs, asgs, tpls, runs, lockRows);
        if (frz) summary.frz = frz; else summary.frz_skip = 'TOO_BIG';
        // Khu vực con đang có dòng chốt riêng: giữ nguyên (dòng mới phủ thêm), mở khóa khu vực cha không mở khu vực con đã chốt riêng
        return { sheet: 'MonthLocks', mode: 'insert', row: cNew_(ctx, {
          lock_id: uuid_(), ym: ym, area_id: a, status: 'LOCKED', locked_by: ctx.user.user_id, locked_at: nowIso, dossier_code: code,
          summary_json: summary, unlocked_by: '', unlocked_at: '', unlock_reason: ''
        }) };
      });
      return {
        writes: writes,
        result: { locks: writes.map(function (w) { return lockSlim_(projectRow_(ctx, w.row)); }) },
        audit: { entity_type: 'MONTH', entity_id: ym, before_json: null, after_json: { areas: todo, dossier_code: code, summary: writes.map(function (w) { return { runs: w.row.summary_json.runs, open_fail: w.row.summary_json.open_fail, frz: !!w.row.summary_json.frz }; }) } }
      };
    }
  });
}

/**
 * month.unlock {ym, area_ids, reason} (C3, PIN) — mở khóa tháng đã chốt (sửa sai sau khi đã in, ký). area_ids = khu vực của các dòng chốt
 * cần mở ('*' = cả nhà máy); người có khu vực chỉ mở khu vực mình (không mở '*'). Dòng chốt chuyển UNLOCKED (giữ lịch sử), lý do ghi
 * dòng và nhật ký. Sửa xong thì in lại và chốt lại.
 */
function monthUnlock_(ctx) {
  assertLockReady_();
  var p = ctx.req.payload || {};
  var ym = monthLockYm_(p);
  var reason = trimStr_(p.reason).slice(0, 300);
  var errs = [];
  if (!reason) errs.push(fieldError_('reason', 'REQUIRED'));
  if (!Array.isArray(p.area_ids) || !p.area_ids.length) errs.push(fieldError_('area_ids', 'REQUIRED'));
  if (errs.length) throw validationError_(errs);
  var want = p.area_ids.map(String);
  var mine = userAreas_(ctx.user);
  if (mine.length && want.some(function (a) { return a === '*' || mine.indexOf(a) < 0; })) throw apiError_('FORBIDDEN');
  return executeWrite_(ctx, {
    entity_type: 'MONTH', entity_id: ym,
    build: function () {
      var rows = readRows_('MonthLocks').filter(function (l) { return !l.archived_at && l.status === 'LOCKED' && l.ym === ym && want.indexOf(String(l.area_id)) >= 0; });
      if (!rows.length) throw validationError_([fieldError_('ym', 'NOT_LOCKED')]);
      var nowIso = isoVN_(now_());
      var writes = rows.map(function (l) {
        var row = Object.assign({}, l, { status: 'UNLOCKED', unlocked_by: ctx.user.user_id, unlocked_at: nowIso, unlock_reason: reason });
        delete row.__row;
        cUpdate_(ctx, row);
        return { sheet: 'MonthLocks', mode: 'update', row: row };
      });
      return {
        writes: writes,
        result: { locks: writes.map(function (w) { return lockSlim_(projectRow_(ctx, w.row)); }) },
        audit: { entity_type: 'MONTH', entity_id: ym, before_json: { areas: rows.map(function (l) { return l.area_id; }) }, after_json: { areas: [], reason: reason }, reason: reason }
      };
    }
  });
}

// ===== 39_ui_bg.js =====
/* 39_ui_bg: ảnh nền trang đăng nhập và trang chủ do Quản trị thay trong app (d1.23, người dùng yêu cầu 09/12/2026).
 * Ảnh của công ty không để trong repo (repo công khai): tệp riêng tư trong thư mục dữ liệu app trên Drive, SystemState giữ
 * ID tệp + mã phiên bản (rev = băm nội dung). Chưa đặt ảnh thì app dùng ảnh mặc định trong assets/bg.
 * Trang đăng nhập hiện trước khi có phiên → settings.bg.get là action công khai (chỉ trả ảnh nền, không có dữ liệu nghiệp vụ).
 * App giữ ảnh trên máy theo rev; rev mới đi kèm system.getPublicState (màn đăng nhập), trang đầu sync.bootstrap và sync.changes
 * nên đổi ảnh không làm app tải lại dữ liệu. Không đổi settings_rev.
 * Ô video (d1.55, như M&E 1.0.0-d4.65): video nền trang đăng nhập và màn chờ mở app (MP4) kèm ảnh cảnh đầu (JPEG, app tự lấy từ video),
 * hiện khi video chưa chạy hoặc máy không tự phát. Video GIỮ RIÊNG TƯ: link /exec nằm trong repo công khai nên không trả video qua
 * settings.bg.get, chỉ người đã đăng nhập lấy được (settings.bg.video); phiên bản video cũng chỉ đi kèm bootstrap và changes. Máy đã
 * đăng nhập ít nhất một lần thì giữ video trên máy, màn đăng nhập những lần sau dùng bản đó. */

var UI_BG_SLOTS_ = { login: 1, home: 1 };
var UI_BG_VIDEO_ = 'video';
var UI_BG_MAX_BYTES_ = 1572864; // 1,5 MB (app thu nhỏ còn cạnh dài 1920 px trước khi gửi)
var UI_BG_VIDEO_MAX_BYTES_ = 3 * 1048576;

function uiBgKey_(slot) { return 'ui_bg.' + slot; }

/** {id, rev, mime} của ô ảnh nền hoặc null. st: SystemState đã đọc (không có thì đọc qua đệm) */
function uiBgMeta_(slot, st) {
  var map = st ? st.map : sysStateCached_();
  var v = map[uiBgKey_(slot)];
  if (!v) return null;
  try {
    var o = typeof v === 'string' ? JSON.parse(v) : v;
    return o && o.id && o.rev ? o : null;
  } catch (e) { return null; }
}

/** Phiên bản ảnh nền mỗi ô ('' = ảnh mặc định) — gửi kèm trạng thái công khai, bootstrap, changes */
function uiBgRevs_(st) {
  var out = {};
  Object.keys(UI_BG_SLOTS_).forEach(function (s) { var m = uiBgMeta_(s, st); out[s] = m ? String(m.rev) : ''; });
  return out;
}

/** Như uiBgRevs_ và thêm phiên bản video — chỉ gửi người đã đăng nhập (bootstrap, changes) */
function uiBgRevsUser_(st) {
  var out = uiBgRevs_(st), m = uiBgMeta_(UI_BG_VIDEO_, st);
  out[UI_BG_VIDEO_] = m ? String(m.rev) : '';
  return out;
}

function uiBgSlot_(p, withVideo) {
  var slot = String((p && p.slot) || '');
  if (!own_(UI_BG_SLOTS_, slot) && !(withVideo && slot === UI_BG_VIDEO_)) throw validationError_([fieldError_('slot', 'INVALID_VALUE')]);
  return slot;
}

/** Nội dung tệp trên Drive; null khi không có mã, tệp đã xóa hoặc nằm trong thùng rác */
function uiBgBlob_(id) {
  if (!id) return null;
  try {
    var f = DriveApp.getFileById(String(id));
    return f.isTrashed() ? null : f.getBlob();
  } catch (e) { return null; }
}

/** settings.bg.get {slot: login | home} — công khai. {slot, rev: ''} khi dùng ảnh mặc định hoặc tệp đã mất */
function uiBgGet_(req) {
  var slot = uiBgSlot_(req.payload);
  var m = uiBgMeta_(slot);
  var b = m && uiBgBlob_(m.id);
  if (!b) return { slot: slot, rev: '' };
  return { slot: slot, rev: String(m.rev), mime_type: b.getContentType(), content_b64: b64_(b.getBytes()) };
}

/**
 * settings.bg.video {have?} — mọi người đã đăng nhập: video nền + ảnh cảnh đầu. {rev: ''} khi không có video hoặc một trong hai tệp đã mất.
 * have = phiên bản máy đang giữ: trùng thì trả {rev, same: true}, không gửi lại video.
 */
function uiBgVideo_(req) {
  var m = uiBgMeta_(UI_BG_VIDEO_);
  if (m && String(m.rev) === String((req.payload || {}).have || '')) return { rev: String(m.rev), same: true };
  var v = m && uiBgBlob_(m.id), po = v && uiBgBlob_(m.poster);
  if (!po) return { rev: '' };
  return { rev: String(m.rev), mime_type: 'video/mp4', content_b64: b64_(v.getBytes()), poster_b64: b64_(po.getBytes()) };
}

/** Tệp MP4: hộp 'ftyp' ở byte 4–7 */
function uiBgMp4Ok_(bytes) {
  return bytes.length > 12 && [0x66, 0x74, 0x79, 0x70].every(function (c, i) { return (bytes[4 + i] & 0xFF) === c; });
}

/** Giải base64 một trường; thiếu, hỏng, quá cỡ → ghi vào errs và trả null */
function uiBgBytes_(p, field, max, errs) {
  var bytes = null, code = 'REQUIRED';
  if (typeof p[field] === 'string' && p[field]) {
    try { bytes = b64d_(p[field]); } catch (e) { code = 'INVALID_VALUE'; }
    if (bytes && bytes.length > max) code = 'FILE_TOO_LARGE';
    else if (bytes && bytes.length) return bytes;
  }
  errs.push(fieldError_(field, code));
  return null;
}

/**
 * settings.bg.set {slot, content_b64, mime_type: image/jpeg | image/png} hoặc {slot, remove: true} (về ảnh mặc định) — Quản trị, PIN.
 * slot video (d1.55): mime_type video/mp4 ≤ 3 MB, kèm poster_b64 (JPEG ≤ 1,5 MB, cảnh đầu của video); remove = bỏ video.
 * Cùng nội dung với ảnh / video đang dùng → trả luôn, không tạo tệp mới.
 */
function uiBgSet_(ctx) {
  var p = ctx.req.payload || {};
  var slot = uiBgSlot_(p, true);
  var video = slot === UI_BG_VIDEO_;
  var by = ctx.user.user_id;
  var old = uiBgMeta_(slot, readState_());
  var before = { rev: old ? old.rev : '' };
  var save = function (meta, after) {
    withWriteLock_(function () {
      var st = readState_();
      var su = {};
      su[uiBgKey_(slot)] = ['STRING', meta ? JSON.stringify(meta) : ''];
      stateWrite_(st, su, by);
      writeAudit_({ user_id: by, device_id: ctx.req.device_id, action: 'settings.bg.set', entity_type: 'SETTINGS', entity_id: 'bg_' + slot,
        before_json: before, after_json: after, operation_id: ctx.req.operation_id || '', auth_basis: authBasis_(ctx) });
    });
    cache_().remove('sys:state');
  };
  var trash = function (meta) {
    [meta && meta.id, meta && meta.poster].forEach(function (id) {
      if (id) { try { trashQuietly_(DriveApp.getFileById(String(id))); } catch (e) { /* bỏ qua */ } }
    });
  };
  if (p.remove === true) {
    save(null, { rev: '' });
    trash(old);
    return { slot: slot, rev: '' };
  }
  var errs = [];
  if (video ? p.mime_type !== 'video/mp4' : (p.mime_type !== 'image/png' && p.mime_type !== 'image/jpeg')) errs.push(fieldError_('mime_type', 'FILE_TYPE'));
  var bytes = uiBgBytes_(p, 'content_b64', video ? UI_BG_VIDEO_MAX_BYTES_ : UI_BG_MAX_BYTES_, errs);
  var poster = video ? uiBgBytes_(p, 'poster_b64', UI_BG_MAX_BYTES_, errs) : null;
  if (errs.length) throw validationError_(errs);
  if (!(video ? uiBgMp4Ok_(bytes) : magicOk_(bytes, p.mime_type))) errs.push(fieldError_('mime_type', 'FILE_TYPE'));
  if (video && !magicOk_(poster, 'image/jpeg')) errs.push(fieldError_('poster_b64', 'FILE_TYPE'));
  if (errs.length) throw validationError_(errs);
  var rev = b64url_(sha256_(bytes)).slice(0, 16);
  if (old && old.rev === rev && uiBgBlob_(old.id) && (!video || uiBgBlob_(old.poster))) return { slot: slot, rev: rev };
  var meta = { rev: rev, mime: p.mime_type };
  try {
    var put = function (data, mime, name) { return appFolder_().createFile(Utilities.newBlob(data, mime, name)).getId(); };
    meta.id = put(bytes, p.mime_type, 'bg-' + slot + '.' + (video ? 'mp4' : DOC_MIME_[p.mime_type].ext));
    if (video) meta.poster = put(poster, 'image/jpeg', 'bg-video-poster.jpg');
    save(meta, { rev: rev, bytes: bytes.length, mime_type: p.mime_type });
  } catch (e) {
    trash(meta);
    throw e;
  }
  trash(old);
  return { slot: slot, rev: rev };
}

// ===== 40_pm_data.js =====
/* 40_pm_data: PHẦN BẢO DƯỠNG ĐỊNH KỲ của 11 biểu KB (Checksheet – Bảo dưỡng trong biểu, 09/12/2026).
 * SINH BẰNG SCRIPT từ 12 biểu Excel 2027 (phần "Bảo dưỡng định kỳ" + trang hướng dẫn) và 11 Word "KH bảo trì <máy>" 2027
 * (mã số trên lịch = STT hạng mục; Word và ô trắng của Excel khớp nhau từng ngày). Chỉ các mục "Làm ở = Checksheet" (làm tại chỗ
 * khi kiểm: nhìn, vệ sinh ngoài, xả, đo nhanh bằng dụng cụ cầm tay); mục cần dừng máy/cắt điện, tháo lắp, thay vật tư, nhà thầu,
 * kiểm định, đo chuyên dụng làm ở M&E (phiên M&E – Nhập bảo dưỡng). no = STT trên biểu giấy; cycle W Tuần · M Tháng · Q Quý ·
 * H 6 tháng · Y Năm; d = các ngày theo KH năm (MMDD, năm `year`). */

var FORM_PM_YEAR_ = 2027;
var FORM_PM_ = {
  'KB-01': [
    { no: 1, cycle: 'W', name_vi: 'Kiểm tra tiêu hao nước bôi trơn, rò rỉ', name_zh: '检查润滑水消耗及泄漏',
      std_vi: 'Không rò rỉ; nước đủ', std_zh: '无泄漏，水量充足',
      how_vi: 'Kiểm tra: So mực nước bình tách và lượng nước đã dùng trong thùng nước tinh khiết với tuần trước. Kiểm tra toàn bộ đường nước bôi trơn: ống, đầu nối, van, đáy máy. — Không đạt: Tiêu hao tăng bất thường → tìm điểm rò, sửa và bổ sung nước tinh khiết.',
      how_zh: '检查：对比上周水气桶水位及纯净水消耗量；检查润滑水管路、接头、阀门、机底。 — 异常处理：消耗异常增加：查找泄漏点修复并补水。',
      d: '0108,0115,0122,0129,0219,0226,0305,0312,0319,0326,0402,0409,0423,0507,0514,0521,0528,0604,0611,0618,0625,0702,0709,0716,0723,0730,0806,0813,0820,0827,0910,0917,0924,1001,1008,1015,1022,1029,1105,1112,1119,1126,1203,1210,1217,1224,1231' },
    { no: 2, cycle: 'W', name_vi: 'Vệ sinh máy, lưới lọc vỏ; KT bu lông', name_zh: '清洁机组、机箱滤网，检查螺栓',
      std_vi: 'Sạch; bu lông không lỏng', std_zh: '无灰尘，螺栓无松动',
      how_vi: 'Vệ sinh: Dừng máy theo quy định an toàn. Tháo lưới lọc trên vỏ máy, thổi khí hoặc giặt sạch, phơi khô rồi lắp lại; lau vỏ và tủ điện bên ngoài. Kiểm tra bu lông chân máy, giá đỡ, kẹp ống. — Không đạt: Lưới rách → thay mới. Bu lông lỏng → siết lại; nứt gãy → báo thay.',
      how_zh: '清洁：按安全规定停机。拆下机箱滤网吹净或清洗晾干后装回；擦拭机箱及电控箱外部；检查地脚、支架、管夹螺栓。 — 异常处理：滤网破损更换；螺栓松动紧固，断裂上报更换。',
      d: '0108,0115,0122,0129,0219,0226,0305,0312,0319,0326,0402,0409,0423,0507,0514,0521,0528,0604,0611,0618,0625,0702,0709,0716,0723,0730,0806,0813,0820,0827,0910,0917,0924,1001,1008,1015,1022,1029,1105,1112,1119,1126,1203,1210,1217,1224,1231' },
    { no: 3, cycle: 'M', name_vi: 'KT nước tinh khiết, vệ sinh thùng', name_zh: '检查纯净水水质，清洁水桶',
      std_vi: 'Trong suốt, pH 6 ~ 8', std_zh: '透明无色，PH 6~8',
      how_vi: 'Đo pH: Lấy mẫu nước trong thùng vào cốc trong: phải trong suốt, không màu, không cặn. Đo pH bằng giấy quỳ hoặc bút đo: 6 ~ 8. Rửa sạch thùng, đậy nắp kín. — Không đạt: Nước đục hoặc pH ngoài 6 ~ 8 → xả bỏ, rửa thùng, thay nước mới; kiểm tra nguồn nước tinh khiết.',
      how_zh: '测PH：取样于透明杯：透明无色无沉淀；用试纸或PH笔测PH 6~8；清洗水桶，盖好桶盖。 — 异常处理：水质浑浊或PH超标：排空、清洗水桶、换新水，并检查纯净水来源。',
      d: '0115,0219,0319,0423,0521,0618,0716,0820,0917,1015,1119,1217' }
  ],
  'KB-02': [
    { no: 1, cycle: 'W', name_vi: 'Xả cặn cốc lọc, thử van xả tự động', name_zh: '过滤器排污，测试自动排水阀',
      std_vi: 'Xả sạch; van đóng mở tốt', std_zh: '排污干净，阀动作正常',
      how_vi: 'Thao tác: Mở van xả tay ở đáy cốc lọc trước và sau đến khi hết nước rồi đóng lại; nhấn nút test van xả tự động.',
      how_zh: '操作：打开前后过滤器底部手动排水阀至无水后关闭；按自动排水阀测试键。',
      d: '0108,0115,0122,0129,0219,0226,0305,0312,0319,0326,0402,0409,0423,0507,0514,0521,0528,0604,0611,0618,0625,0702,0709,0716,0723,0730,0806,0813,0820,0827,0910,0917,0924,1001,1008,1015,1022,1029,1105,1112,1119,1126,1203,1210,1217,1224,1231' },
    { no: 2, cycle: 'W', name_vi: 'Vệ sinh ngoài máy, tủ điện, khe gió', name_zh: '清洁设备外部、电控箱、散热口',
      std_vi: 'Sạch bụi, không bám dầu', std_zh: '无灰尘、无油污',
      how_vi: 'Vệ sinh: Lau bụi thân máy và khe gió tủ điện bằng khăn khô. Không xịt nước vào tủ điện.',
      how_zh: '清洁：用干布擦拭机体及电控箱散热口，禁止向电控箱喷水。',
      d: '0108,0115,0122,0129,0219,0226,0305,0312,0319,0326,0402,0409,0423,0507,0514,0521,0528,0604,0611,0618,0625,0702,0709,0716,0723,0730,0806,0813,0820,0827,0910,0917,0924,1001,1008,1015,1022,1029,1105,1112,1119,1126,1203,1210,1217,1224,1231' },
    { no: 3, cycle: 'M', name_vi: 'Thử rò rỉ bằng nước xà phòng', name_zh: '肥皂水检漏（接头、切换阀）',
      std_vi: 'Không sủi bọt', std_zh: '无气泡',
      how_vi: 'Xà phòng: Khi máy đang chạy, quét nước xà phòng lên mối nối, ren, van chuyển tháp; quan sát bọt.',
      how_zh: '肥皂水：设备运行时将肥皂水涂于接头、螺纹、切换阀处，观察气泡。',
      d: '0115,0219,0319,0423,0521,0618,0716,0820,0917,1015,1119,1217' },
    { no: 5, cycle: 'Q', name_vi: 'Kiểm tra van điện từ, van chuyển tháp', name_zh: '检查电磁阀、切换阀及切换周期',
      std_vi: 'Đúng chu kỳ, van không kẹt', std_zh: '动作灵活，周期正确',
      how_vi: 'Bấm giờ: Bấm giờ một chu kỳ chuyển tháp, so với cài đặt; nghe van đóng mở dứt khoát; vệ sinh lọc khí điều khiển.',
      how_zh: '秒表：用秒表测一个切换周期并与设定比较；确认阀动作干脆；清洁控制气源过滤器。',
      d: '0319,0618,0917,1217' }
  ],
  'KB-03': [
    { no: 1, cycle: 'W', name_vi: 'Xả tay, kiểm tra van xả nước tự động', name_zh: '手动排水，检查自动排水阀',
      std_vi: 'Xả sạch; van đóng mở tốt', std_zh: '排水干净，阀动作正常',
      how_vi: 'Thao tác: Mở van xả tay hoặc nhấn TEST 2–3 lần; nhìn nước ra và van đóng lại; xem ống xả không bị gập, tắc. — Không đạt: Không ra nước hoặc xì liên tục: làm sớm mục 7 (tháo vệ sinh van xả).',
      how_zh: '操作：打开手动排水阀或按TEST键2–3次；观察出水及阀关闭情况；检查排水管无折弯、堵塞。 — 异常处理：不排水或连续漏气：提前执行第7项（拆洗排水阀）。',
      d: '0108,0115,0122,0129,0219,0226,0305,0312,0319,0326,0402,0409,0423,0507,0514,0521,0528,0604,0611,0618,0625,0702,0709,0716,0723,0730,0806,0813,0820,0827,0910,0917,0924,1001,1008,1015,1022,1029,1105,1112,1119,1126,1203,1210,1217,1224,1231' },
    { no: 2, cycle: 'W', name_vi: 'Thổi bụi dàn ngưng tụ (lá tản nhiệt)', name_zh: '吹扫冷凝器散热片',
      std_vi: 'Lá tản nhiệt sạch, thông', std_zh: '散热片清洁无堵塞',
      how_vi: 'Khí nén: Tắt máy, ngắt aptomat. Thổi khí nén áp thấp ngược chiều gió (từ trong ra ngoài), vòi thổi vuông góc với lá tản nhiệt. — Không đạt: Bụi dầu bám chặt: làm mục 7 (rửa dàn ngưng). Lá tản nhiệt bị cong: chải thẳng lại.',
      how_zh: '压缩空气：停机断电；用低压压缩空气逆风向（由内向外）吹扫，喷嘴垂直于散热片。 — 异常处理：油污粘附：执行第7项（清洗冷凝器）；散热片变形：用翅片梳梳直。',
      d: '0108,0115,0122,0129,0219,0226,0305,0312,0319,0326,0402,0409,0423,0507,0514,0521,0528,0604,0611,0618,0625,0702,0709,0716,0723,0730,0806,0813,0820,0827,0910,0917,0924,1001,1008,1015,1022,1029,1105,1112,1119,1126,1203,1210,1217,1224,1231' },
    { no: 3, cycle: 'M', name_vi: 'Vệ sinh ngoài máy, tủ điện, cánh quạt', name_zh: '清洁设备外部、电控箱、风扇',
      std_vi: 'Sạch bụi, không bám dầu', std_zh: '无灰尘、无油污',
      how_vi: 'Vệ sinh: Ngắt điện. Lau vỏ máy; quét/hút bụi tủ điện bằng chổi khô; lau cánh quạt. Không dùng nước trong tủ điện. — Không đạt: Thấy dây cháy sém, côn trùng, nước trong tủ điện: báo thợ điện.',
      how_zh: '清洁：断电；擦拭机壳；用干刷/吸尘器清洁电控箱；擦拭风扇叶片。电控箱内禁止用水。 — 异常处理：发现电线烧焦、虫害或进水：通知电工。',
      d: '0115,0219,0319,0423,0521,0618,0716,0820,0917,1015,1119,1217' },
    { no: 4, cycle: 'M', name_vi: 'Thử rò rỉ bằng nước xà phòng', name_zh: '肥皂水检漏（接头、冷媒管）',
      std_vi: 'Không sủi bọt', std_zh: '无气泡',
      how_vi: 'Xà phòng: Khi máy có áp, quét nước xà phòng lên đầu nối khí vào/ra, van by-pass, van xả, mối nối ống; quan sát 10–20 giây. — Không đạt: Có bọt: đánh dấu, xả áp rồi siết/quấn lại băng tan, thử lại. Rò ở ống gas: báo thợ lạnh.',
      how_zh: '肥皂水：设备带压时，用肥皂水涂抹进出气接头、旁通阀、排水阀及管路接头，观察10–20秒。 — 异常处理：有气泡：做标记，泄压后紧固或重缠生料带并复检；冷媒管泄漏：通知制冷人员。',
      d: '0115,0219,0319,0423,0521,0618,0716,0820,0917,1015,1119,1217' },
    { no: 5, cycle: 'Q', name_vi: 'Đo dòng điện máy nén lạnh, quạt', name_zh: '测量压缩机、风扇电流',
      std_vi: '≤ dòng định mức trên tem', std_zh: '≤ 铭牌额定电流',
      how_vi: 'Ampe kìm: Máy chạy ổn định ≥ 10 phút. Kẹp ampe kìm vào 1 dây pha cấp cho máy nén lạnh, sau đó cho quạt; ghi giá trị. — Không đạt: Vượt định mức: kiểm tra dàn ngưng, quạt, điện áp; báo bảo trì.',
      how_zh: '钳形表：设备稳定运行≥10分钟；钳形表夹单根相线，分别测压缩机和风扇电流并记录。 — 异常处理：超过额定值：检查冷凝器、风扇及电压，通知维修。',
      d: '0319,0618,0917,1217' }
  ],
  'KB-04': [
    { no: 1, cycle: 'W', name_vi: 'Xả đáy kỹ, kiểm tra van xả tự động', name_zh: '彻底排污，检查自动排水阀',
      std_vi: 'Nước xả sạch, van đóng kín', std_zh: '排水干净，阀门关严',
      how_vi: 'Thao tác: Mở hết van xả đáy vài giây để xả sạch cặn; nhấn nút TEST của van xả tự động (nếu có). — Không đạt: Van tự động không xả: tháo vệ sinh lưới lọc hoặc thay.',
      how_zh: '操作',
      d: '0108,0115,0122,0129,0219,0226,0305,0312,0319,0326,0402,0409,0423,0507,0514,0521,0528,0604,0611,0618,0625,0702,0709,0716,0723,0730,0806,0813,0820,0827,0910,0917,0924,1001,1008,1015,1022,1029,1105,1112,1119,1126,1203,1210,1217,1224,1231' },
    { no: 2, cycle: 'W', name_vi: 'Vệ sinh thân bình, đồng hồ, các van', name_zh: '清洁罐体、压力表、阀门',
      std_vi: 'Sạch bụi, không bám dầu', std_zh: '无灰尘、无油污',
      how_vi: 'Vệ sinh: Lau khăn khô thân bình, mặt đồng hồ, tay van; không xịt nước vào đồng hồ. — Không đạt: Bám dầu nhiều: vệ sinh kỹ, tìm nguồn rò dầu.',
      how_zh: '清洁',
      d: '0108,0115,0122,0129,0219,0226,0305,0312,0319,0326,0402,0409,0423,0507,0514,0521,0528,0604,0611,0618,0625,0702,0709,0716,0723,0730,0806,0813,0820,0827,0910,0917,0924,1001,1008,1015,1022,1029,1105,1112,1119,1126,1203,1210,1217,1224,1231' },
    { no: 3, cycle: 'M', name_vi: 'Thử rò rỉ bằng nước xà phòng', name_zh: '肥皂水检漏（法兰、接头、阀门）',
      std_vi: 'Không sủi bọt', std_zh: '无气泡',
      how_vi: 'Xà phòng: Quét nước xà phòng lên mặt bích, đầu nối, ren van khi bình đang có áp. — Không đạt: Sủi bọt: đánh dấu, lập phiếu sửa (siết, thay gioăng).',
      how_zh: '肥皂水',
      d: '0115,0219,0319,0423,0521,0618,0716,0820,0917,1015,1119,1217' },
    { no: 4, cycle: 'M', name_vi: 'Tem kiểm định bình, van AT, đồng hồ', name_zh: '罐体、安全阀、压力表检验标签',
      std_vi: 'Còn hạn kiểm định', std_zh: '在检验有效期内',
      how_vi: 'Nhìn: Xem tem / biên bản kiểm định của bình, van an toàn, đồng hồ; ghi ngày hết hạn gần nhất. — Không đạt: Còn < 2 tháng hoặc hết hạn: báo trưởng bộ phận lập kế hoạch kiểm định.',
      how_zh: '目视',
      d: '0115,0219,0319,0423,0521,0618,0716,0820,0917,1015,1119,1217' },
    { no: 5, cycle: 'Q', name_vi: 'Thử tác động van an toàn (kéo tay)', name_zh: '手动拉动测试安全阀',
      std_vi: 'Xả khí, đóng lại kín', std_zh: '能排气，复位后不漏',
      how_vi: 'Kéo tay: Khi áp ≥ 75 % áp đặt van: kéo tay đòn van an toàn vài giây cho xả khí rồi thả ra. Đeo kính, bịt tai. — Không đạt: Không xả hoặc không đóng lại kín: báo thay / gửi kiểm định van.',
      how_zh: '手拉',
      d: '0319,0618,0917,1217' },
    { no: 6, cycle: 'Q', name_vi: 'Siết bu lông chân đế, mặt bích', name_zh: '紧固地脚、法兰螺栓',
      std_vi: 'Chặt, không lỏng', std_zh: '紧固无松动',
      how_vi: 'Dụng cụ: Dừng máy nén, xả áp về 0, LOTO; siết bu lông chân đế, mặt bích bằng cờ lê. — Không đạt: Ren hỏng, bu lông gỉ: thay mới.',
      how_zh: '工具',
      d: '0319,0618,0917,1217' }
  ],
  'KB-05': [
    { no: 1, cycle: 'W', name_vi: 'Vệ sinh máy, tủ điện; xử lý gỉ, bảo ôn', name_zh: '清洁机组、电控箱；除锈、修补保温',
      std_vi: 'Sạch, không gỉ, bảo ôn kín', std_zh: '清洁、无锈蚀、保温完好',
      how_vi: 'Vệ sinh: Lau khô, không xịt nước vào tủ điện. Gỉ: chà bàn chải sắt, sơn chống gỉ. Bảo ôn bong: dán keo. — Không đạt: Bảo ôn rách lớn, đọng sương: báo sửa.',
      how_zh: '清洁',
      d: '0107,0114,0121,0128,0218,0225,0304,0311,0318,0325,0401,0408,0415,0422,0429,0506,0513,0520,0527,0603,0610,0617,0624,0701,0708,0715,0722,0729,0805,0812,0819,0826,0909,0916,0923,0930,1007,1014,1021,1028,1104,1111,1118,1125,1202,1209,1216,1223,1230' },
    { no: 4, cycle: 'M', name_vi: 'Chất lượng dầu, nước lạnh, nước GN', name_zh: '检查润滑油、冷冻水、冷却水水质',
      std_vi: 'Không bẩn, đạt chuẩn nước', std_zh: '无污染，水质达标',
      how_vi: 'Lấy mẫu: Dầu: xem màu qua kính (trong, không đục). Nước lạnh và nước GN: lấy mẫu đo pH, độ cứng theo bảng chất lượng nước mục 6.3. — Không đạt: pH ≤ 6, nước cứng hoặc đục: báo xử lý nước; dầu đục: gửi phân tích.',
      how_zh: '取样',
      d: '0114,0218,0311,0408,0513,0610,0708,0812,0909,1014,1111,1209' }
  ],
  'KB-06': [
    { no: 1, cycle: 'W', name_vi: 'Xả đáy bể tháp, vớt rác, rửa lưới lọc', name_zh: '塔底排污、捞杂物、清洗滤网',
      std_vi: 'Bể sạch, không cặn, rác', std_zh: '塔底清洁，无沉积、杂物',
      how_vi: 'Vệ sinh: Mở van xả đáy đến khi nước trong; vớt lá, rác; tháo lưới lọc bể rửa sạch. — Không đạt: Cặn nhiều: tăng tần suất xả, báo xử lý nước.',
      how_zh: '清洁',
      d: '0107,0114,0121,0128,0218,0225,0304,0311,0318,0325,0401,0408,0415,0422,0429,0506,0513,0520,0527,0603,0610,0617,0624,0701,0708,0715,0722,0729,0805,0812,0819,0826,0909,0916,0923,0930,1007,1014,1021,1028,1104,1111,1118,1125,1202,1209,1216,1223,1230' },
    { no: 2, cycle: 'W', name_vi: 'Vệ sinh ngoài bơm, động cơ, tủ điện', name_zh: '清洁水泵、电机外部、电控箱',
      std_vi: 'Sạch bụi, khe gió thông', std_zh: '无灰尘，散热口畅通',
      how_vi: 'Vệ sinh: Cắt điện; lau bụi bằng khăn khô hoặc khí nén; không xịt nước vào động cơ, tủ điện. — Không đạt: Khe gió bít, gỉ: vệ sinh kỹ, sơn lại.',
      how_zh: '清洁',
      d: '0107,0114,0121,0128,0218,0225,0304,0311,0318,0325,0401,0408,0415,0422,0429,0506,0513,0520,0527,0603,0610,0617,0624,0701,0708,0715,0722,0729,0805,0812,0819,0826,0909,0916,0923,0930,1007,1014,1021,1028,1104,1111,1118,1125,1202,1209,1216,1223,1230' },
    { no: 3, cycle: 'M', name_vi: 'Xử lý nước tháp: đo pH, châm hóa chất', name_zh: '冷却水处理：测pH、加药',
      std_vi: 'pH 7 ~ 9; không cáu, rêu', std_zh: 'pH 7~9；无水垢、青苔',
      how_vi: 'Đo/châm: Lấy mẫu nước bể đo pH (giấy thử / bút đo); châm hóa chất chống cáu, diệt rêu theo hướng dẫn nhà cung cấp; ghi lượng châm. — Không đạt: pH < 7 hoặc > 9: báo nhà cung cấp hóa chất điều chỉnh liều.',
      how_zh: '测量/加药',
      d: '0128,0225,0325,0422,0527,0624,0722,0826,0923,1028,1125,1223' }
  ],
  'KB-07': [
    { no: 1, cycle: 'W', name_vi: 'Vệ sinh lưới lọc gió hồi', name_zh: '清洗回风滤网',
      std_vi: 'Sạch, khô hẳn mới lắp lại', std_zh: '清洁、晾干后装回',
      how_vi: 'Vệ sinh: Tắt máy; tháo lưới lọc, thổi khí nén hoặc rửa nước, phơi khô rồi lắp lại. — Không đạt: Lưới rách, biến dạng: thay mới.',
      how_zh: '清洁',
      d: '0107,0114,0121,0128,0218,0225,0304,0311,0318,0325,0401,0408,0415,0422,0429,0506,0513,0520,0527,0603,0610,0617,0624,0701,0708,0715,0722,0729,0805,0812,0819,0826,0909,0916,0923,0930,1007,1014,1021,1028,1104,1111,1118,1125,1202,1209,1216,1223,1230' },
    { no: 2, cycle: 'W', name_vi: 'Vệ sinh khay nước, ống xả, phao', name_zh: '清洁接水盘、排水管、浮球',
      std_vi: 'Thông, không cặn, phao nhạy', std_zh: '畅通无污垢，浮球灵活',
      how_vi: 'Vệ sinh: Tắt máy, cắt điện; lau khay nước, thông ống xả; nâng phao thử máy báo đầy và bơm chạy. — Không đạt: Phao kẹt, bơm không chạy: vệ sinh hoặc thay; báo kỹ thuật.',
      how_zh: '清洁',
      d: '0107,0114,0121,0128,0218,0225,0304,0311,0318,0325,0401,0408,0415,0422,0429,0506,0513,0520,0527,0603,0610,0617,0624,0701,0708,0715,0722,0729,0805,0812,0819,0826,0909,0916,0923,0930,1007,1014,1021,1028,1104,1111,1118,1125,1202,1209,1216,1223,1230' },
    { no: 3, cycle: 'M', name_vi: 'Vệ sinh vỏ máy, cửa gió vào/ra', name_zh: '清洁机壳、进出风口',
      std_vi: 'Sạch bụi, không vật cản', std_zh: '无灰尘、无遮挡',
      how_vi: 'Vệ sinh: Cắt điện; lau vỏ máy bằng khăn khô, hút bụi cửa gió vào/ra; không xịt nước vào máy. — Không đạt: Gỉ sét, móp vỏ: ghi nhận, báo.',
      how_zh: '清洁',
      d: '0114,0218,0311,0408,0513,0610,0708,0812,0909,1014,1111,1209' }
  ],
  'KB-08': [
    { no: 1, cycle: 'W', name_vi: 'Chạy thử không tải 10~15 phút từng máy', name_zh: '每台空载试运行10~15分钟',
      std_vi: 'Đạt – ghi Biểu chạy tuần', std_zh: '参数正常，填周运行表',
      how_vi: 'Chạy thử: Thứ Bảy hằng tuần: chạy từng máy không tải 10 ~ 15 phút, đọc thông số và ghi đủ Biểu chạy định kỳ hằng tuần. — Không đạt: Thông số không đạt: dừng máy, ghi biểu tuần và bảng bất thường, báo kỹ thuật.',
      how_zh: '试运行',
      d: '0102,0109,0116,0123,0130,0220,0227,0306,0313,0320,0327,0403,0410,0417,0424,0508,0515,0522,0529,0605,0612,0619,0626,0703,0710,0717,0724,0731,0807,0814,0821,0828,0904,0911,0918,0925,1002,1009,1016,1023,1030,1106,1113,1120,1127,1204,1211,1218,1225' },
    { no: 2, cycle: 'M', name_vi: 'Ắc quy: điện áp từng bình, cọc, bộ sạc', name_zh: '蓄电池单体电压、端子、充电器',
      std_vi: '≥ 12,6 V/bình, cọc chặt', std_zh: '单体 ≥ 12.6 V，端子紧固',
      how_vi: 'Đo: Đo điện áp từng bình 12 V bằng đồng hồ vạn năng; siết cọc, bôi mỡ cọc; xem đèn bộ sạc. — Không đạt: Bình < 12,4 V hoặc phồng, rò: báo thay ắc quy theo cặp.',
      how_zh: '测量',
      d: '0109,0220,0313,0410,0508,0612,0710,0814,0911,1009,1113,1211' },
    { no: 3, cycle: 'M', name_vi: 'Vệ sinh lọc gió, lá két nước, thân máy', name_zh: '清洁空滤、水箱散热片、机身',
      std_vi: 'Sạch, chỉ báo lọc không đỏ', std_zh: '清洁，空滤指示未变红',
      how_vi: 'Vệ sinh: Máy về OFF, treo biển; thổi bụi lọc gió, lá két bằng khí nén từ trong ra; lau thân máy. — Không đạt: Chỉ báo lọc đỏ, lá két bẹp, tắc: báo thay lọc / vệ sinh két.',
      how_zh: '清洁',
      d: '0109,0220,0313,0410,0508,0612,0710,0814,0911,1009,1113,1211' },
    { no: 4, cycle: 'Q', name_vi: 'Xả nước cặn bồn dầu, lọc tách nước', name_zh: '油箱及油水分离器排水排污',
      std_vi: 'Hết nước và cặn', std_zh: '无水、无杂质',
      how_vi: 'Xả: Mở van xả đáy bồn dầu và cốc lọc tách nước vào khay đến khi ra dầu sạch. — Không đạt: Nhiều nước hoặc cặn: báo, kiểm tra nắp bồn, nguồn dầu.',
      how_zh: '排放',
      d: '0313,0612,0911,1211' },
    { no: 5, cycle: 'Q', name_vi: 'Dây đai, ống nước, kẹp, gối chống rung', name_zh: '皮带、水管、卡箍、减振垫',
      std_vi: 'Không nứt, chặt, đủ căng', std_zh: '无裂纹、紧固、张紧适当',
      how_vi: 'Kiểm tra: Máy về OFF, LOTO; ấn dây đai kiểm tra độ căng, xem ống nước, kẹp, gối chống rung. — Không đạt: Đai nứt, chùng; ống phồng, nứt; gối nứt: thay.',
      how_zh: '检查',
      d: '0313,0612,0911,1211' }
  ],
  'KB-10': [
    { no: 1, cycle: 'W', name_vi: 'Vệ sinh ngoài quạt, motor, tủ điện', name_zh: '清洁风机、电机、电控箱外部',
      std_vi: 'Sạch bụi, khe gió thông', std_zh: '无灰尘，散热口畅通',
      how_vi: 'Vệ sinh: Cắt điện; lau khăn khô vỏ quạt, motor, tủ điện; thổi bụi khe gió motor bằng khí nén. — Không đạt: Gỉ sét, bám dầu nhiều: vệ sinh kỹ, báo sơn lại.',
      how_zh: '清洁',
      d: '0107,0114,0121,0128,0218,0225,0304,0311,0318,0325,0401,0408,0415,0422,0429,0506,0513,0520,0527,0603,0610,0617,0624,0701,0708,0715,0722,0729,0805,0812,0819,0826,0909,0916,0923,0930,1007,1014,1021,1028,1104,1111,1118,1125,1202,1209,1216,1223,1230' },
    { no: 2, cycle: 'W', name_vi: 'Kiểm tra độ căng, mòn dây đai', name_zh: '检查皮带张紧度、磨损',
      std_vi: 'Ấn võng 10~15 mm, không nứt', std_zh: '按压下沉10~15 mm，无裂纹',
      how_vi: 'Ấn tay: Cắt điện, LOTO, tháo che chắn; ấn giữa nhịp đai đo độ võng, xem mặt đai. — Không đạt: Võng ngoài 10~15 mm: chỉnh căng. Nứt, mòn, bóng mặt: thay cả bộ đai.',
      how_zh: '手压',
      d: '0107,0114,0121,0128,0218,0225,0304,0311,0318,0325,0401,0408,0415,0422,0429,0506,0513,0520,0527,0603,0610,0617,0624,0701,0708,0715,0722,0729,0805,0812,0819,0826,0909,0916,0923,0930,1007,1014,1021,1028,1104,1111,1118,1125,1202,1209,1216,1223,1230' },
    { no: 4, cycle: 'M', name_vi: 'Siết bu lông chân đế quạt, motor', name_zh: '紧固风机、电机底座螺栓',
      std_vi: 'Chặt, không lỏng', std_zh: '紧固无松动',
      how_vi: 'Dụng cụ: Cắt điện; siết bu lông chân đế quạt, motor, puly, đế giảm chấn. — Không đạt: Ren hỏng, đế giảm chấn nứt: thay.',
      how_zh: '工具',
      d: '0121,0218,0318,0415,0520,0617,0715,0819,0916,1021,1118,1216' }
  ],
  'KB-11': [
    { no: 1, cycle: 'W', name_vi: 'Thử chuông, điện thoại khẩn cấp cabin', name_zh: '测试轿厢警铃、紧急对讲电话',
      std_vi: 'Kêu to, liên lạc được ngay', std_zh: '铃声响亮，通话正常',
      how_vi: 'Thử: Nhấn nút chuông trong cabin; nhấn nút intercom gọi về phòng trực / bảo vệ, thử nói và nghe hai chiều. — Không đạt: Không kêu, không gọi được: báo nhà thầu sửa ngay, dán SĐT khẩn cấp trong cabin.',
      how_zh: '测试',
      d: '0104,0111,0118,0125,0215,0222,0301,0308,0315,0322,0329,0405,0412,0419,0426,0503,0510,0517,0524,0531,0607,0614,0621,0628,0705,0712,0719,0726,0802,0809,0816,0823,0830,0906,0913,0920,0927,1004,1011,1018,1025,1101,1108,1115,1122,1129,1206,1213,1220,1227' },
    { no: 2, cycle: 'W', name_vi: 'Vệ sinh rãnh ray cửa cabin, cửa tầng', name_zh: '清洁轿门、厅门地坎槽',
      std_vi: 'Sạch bụi, sỏi, vật lạ', std_zh: '无灰尘、砂石、异物',
      how_vi: 'Hút bụi: Cho thang dừng, giữ cửa mở bằng nút mở cửa; hút bụi, chải sạch rãnh ray cửa cabin và từng tầng. — Không đạt: Rãnh mòn, biến dạng, cửa vẫn kẹt: báo nhà thầu.',
      how_zh: '吸尘',
      d: '0104,0111,0118,0125,0215,0222,0301,0308,0315,0322,0329,0405,0412,0419,0426,0503,0510,0517,0524,0531,0607,0614,0621,0628,0705,0712,0719,0726,0802,0809,0816,0823,0830,0906,0913,0920,0927,1004,1011,1018,1025,1101,1108,1115,1122,1129,1206,1213,1220,1227' },
    { no: 3, cycle: 'M', name_vi: 'Thử đèn chiếu sáng khẩn cấp cabin', name_zh: '测试轿厢应急照明',
      std_vi: 'Đèn sáng khi mất điện', std_zh: '停电时应急灯亮',
      how_vi: 'Thử: Nhấn nút TEST của đèn khẩn cấp (nếu có); không có nút thì thử cùng nhà thầu lúc bảo trì. — Không đạt: Đèn không sáng hoặc tắt nhanh: báo nhà thầu thay ắc quy / đèn.',
      how_zh: '测试',
      d: '0111,0215,0308,0412,0510,0614,0712,0809,0913,1011,1108,1213' },
    { no: 4, cycle: 'M', name_vi: 'Phòng máy: vệ sinh, thông gió, khóa cửa', name_zh: '机房：清洁、通风、门锁',
      std_vi: 'Sạch, khô, không nóng', std_zh: '清洁、干燥、温度正常',
      how_vi: 'Nhìn/VS: Đi cùng người phụ trách: lau sàn, xem quạt/điều hòa, thấm dột, bình chữa cháy; không chạm tủ điện, máy kéo; khóa cửa khi ra. — Không đạt: Nóng, ẩm, dột: báo bộ phận xử lý; bình chữa cháy hết hạn: thay.',
      how_zh: '看/清洁',
      d: '0111,0215,0308,0412,0510,0614,0712,0809,0913,1011,1108,1213' },
    { no: 6, cycle: 'Q', name_vi: 'Kiểm tra bộ cứu hộ, chìa khóa cửa tầng', name_zh: '检查救援工具、厅门三角钥匙',
      std_vi: 'Đủ, đúng chỗ, có quy trình', std_zh: '齐全、定位、有救援流程',
      how_vi: 'Nhìn: Kiểm tra chìa khóa tam giác cửa tầng (để tủ có khóa), quy trình cứu hộ, SĐT nhà thầu dán trong cabin và phòng trực. — Không đạt: Thiếu, mất: bổ sung ngay; chỉ người đã đào tạo được giữ chìa.',
      how_zh: '目视',
      d: '0308,0614,0913,1213' }
  ],
  'KB-12': [
    { no: 1, cycle: 'M', name_vi: 'Vệ sinh ngoài tủ, quạt hút, lưới lọc gió', name_zh: '清洁柜体外部、风扇及滤网',
      std_vi: 'Sạch bụi, quạt chạy êm', std_zh: '无灰尘，风扇运转平稳',
      how_vi: 'Vệ sinh: Lau ngoài vỏ tủ bằng khăn khô; tháo lưới lọc gió thổi bụi hoặc rửa, phơi khô rồi lắp lại. — Không đạt: Quạt kêu, chạy yếu: thay quạt. Lưới rách: thay.',
      how_zh: '清洁',
      d: '0109,0220,0313,0410,0508,0612,0710,0814,0911,1009,1113,1211' },
    { no: 2, cycle: 'M', name_vi: 'Đo nhiệt độ điểm đấu nối (súng nhiệt)', name_zh: '测量接线点温度（测温枪）',
      std_vi: '≤ 70 °C; chênh pha ≤ 10 °C', std_zh: '≤ 70 °C，相间温差 ≤ 10 °C',
      how_vi: 'Đo nhiệt: Có tải ≥ 50 %: chiếu súng nhiệt vào đầu cốt ACB, MCCB, thanh cái qua cửa tủ; ghi nhiệt độ cao nhất 3 pha. — Không đạt: > 70 °C hoặc chênh pha > 10 °C: đánh dấu, siết lại vào ngày nghỉ (lễ / Chủ nhật) gần nhất.',
      how_zh: '测温枪',
      d: '0109,0220,0313,0410,0508,0612,0710,0814,0911,1009,1113,1211' },
    { no: 3, cycle: 'M', name_vi: 'Đo dòng từng cấp tụ bù (ampe kìm)', name_zh: '钳形表测各级电容电流',
      std_vi: '≥ 85 % Iđm; 3 pha đều', std_zh: '≥ 额定 85%，三相平衡',
      how_vi: 'Ampe kìm: Ampe kìm kẹp từng pha cáp vào từng cấp tụ khi cấp đó đang đóng; so với Iđm ghi trên tụ. — Không đạt: < 85 % Iđm hoặc lệch pha: tụ suy giảm → lập kế hoạch thay tụ.',
      how_zh: '钳形表',
      d: '0109,0220,0313,0410,0508,0612,0710,0814,0911,1009,1113,1211' },
    { no: 4, cycle: 'M', name_vi: 'Bình chữa cháy, thảm cách điện, sơ đồ', name_zh: '灭火器、绝缘垫、单线图',
      std_vi: 'Đủ, còn hạn, đúng chỗ', std_zh: '齐全、有效、定位',
      how_vi: 'Nhìn: Kiểm tra bình chữa cháy CO2 còn hạn, đủ áp; thảm cách điện, găng, sơ đồ một sợi tại phòng điện. — Không đạt: Thiếu, hết hạn: báo bổ sung, nạp lại bình.',
      how_zh: '目视',
      d: '0109,0220,0313,0410,0508,0612,0710,0814,0911,1009,1113,1211' }
  ]
};

// ===== 41_pm.js =====
/* 41_pm: Bảo dưỡng định kỳ trong biểu (d1.25 — "Checksheet – Bảo dưỡng trong biểu").
 * Việc bảo dưỡng là hạng mục của CHÍNH biểu KB của máy (TemplateItems.cycle W/M/Q/H/Y), như phần "Bảo dưỡng định kỳ" của biểu giấy;
 * lịch theo Kế hoạch năm ở Templates.plan_json {v:1, items:{item_key:[ngày…]}}. Phiếu ngày có lịch hiện thêm phần "Bảo dưỡng hôm nay";
 * chưa làm thì các ngày sau hiện "quá hạn" (17_judge pmDueAt_). Báo cáo Kế hoạch – Thực hiện cả năm đọc Runs.pm_json (schema 1.5.0).
 * - template.pmApply {keys}: thêm phần bảo dưỡng (40_pm_data) vào các mẫu KB đã tạo — không đụng hạng mục/chữ người dùng đã sửa;
 * - template.edit nhận plan_json (sửa lịch ở app);
 * - pm.report {year, area_id?, template_id?}: kế hoạch – thực hiện. */

var PM_CHOICES_ = function () { return FORM_SYM_CHOICES_.filter(function (c) { return c.code !== 'STOP'; }).map(function (c) { return Object.assign({}, c); }); };

/** Đã chạy migrateSchema 1.5.0: Runs có cột pm_json */
function pmMigrated_() { return hdr_('Runs').cols.indexOf('pm_json') >= 0; }

/** item_key cố định của việc bảo dưỡng số `no` trong biểu `key` (thêm lại không trùng, lịch gắn đúng hạng mục) */
function pmItemKey_(key, no) { return isoUuid_(key + '#PM' + no); }

/** Hạng mục bảo dưỡng của một biểu (định nghĩa như bộ mẫu: tên, tiêu chuẩn chữ, ký hiệu, cách làm, chu kỳ, item_key cố định) */
function formPmItems_(key) {
  return (FORM_PM_[key] || []).map(function (d) {
    return {
      item_key: pmItemKey_(key, d.no), pm_no: d.no, group_key: 'OTHER', name_vi: d.name_vi, name_zh: d.name_zh, input_type: 'CHOICE', std_type: 'NONE',
      std_text_vi: d.std_vi, std_text_zh: d.std_zh, how_vi: d.how_vi || '', how_zh: d.how_zh || '', required: false, cycle: d.cycle,
      choices_json: PM_CHOICES_()
    };
  });
}

/** Lịch bảo dưỡng của biểu theo Kế hoạch năm: {item_key: ['2027-01-08', …]} */
function formPmPlan_(key) {
  var out = {};
  (FORM_PM_[key] || []).forEach(function (d) {
    out[pmItemKey_(key, d.no)] = String(d.d || '').split(',').filter(String).map(function (md) { return FORM_PM_YEAR_ + '-' + md.slice(0, 2) + '-' + md.slice(2, 4); });
  });
  return out;
}

/**
 * Chuẩn hóa lịch gửi lên (template.edit): {v:1, items:{item_key:[ngày]}} chỉ giữ hạng mục bảo dưỡng của mẫu (pmKeys), ngày hợp lệ,
 * không trùng, ≤ PM_PLAN_MAX_DATES_ mỗi hạng mục. errs nhận lỗi trường plan_json.
 */
function normPlanJson_(raw, pmKeys, errs) {
  var p = raw;
  if (typeof p === 'string') { try { p = p ? JSON.parse(p) : null; } catch (e) { p = null; errs.push(fieldError_('plan_json', 'INVALID_VALUE')); } }
  var items = p && typeof p === 'object' && p.items && typeof p.items === 'object' ? p.items : {};
  var out = {};
  Object.keys(items).forEach(function (k) {
    if (pmKeys.indexOf(k) < 0) return;
    var list = Array.isArray(items[k]) ? items[k] : [];
    var a = [];
    list.forEach(function (d) {
      d = String(d);
      if (!isDateStr_(d) || d < '2020-01-01' || d > '2100-12-31') { errs.push(fieldError_('plan_json', 'INVALID_VALUE')); return; }
      if (a.indexOf(d) < 0) a.push(d);
    });
    if (a.length > PM_PLAN_MAX_DATES_) errs.push(fieldError_('plan_json', 'PLAN_TOO_MANY'));
    a.sort();
    if (a.length) out[k] = a;
  });
  return { v: 1, items: out };
}

/** Lịch hiện có chỉ giữ hạng mục bảo dưỡng còn trong danh sách (sửa mẫu bỏ hạng mục → bỏ lịch của nó) */
function planKeep_(plan, items) {
  var keys = items.filter(isPmItem_).map(function (it) { return it.item_key; });
  var cur = pmPlan_({ plan_json: plan });
  var out = {};
  keys.forEach(function (k) { if (cur[k]) out[k] = cur[k]; });
  return { v: 1, items: out };
}

/**
 * template.pmApply {keys: ['KB-01', …]} — Trưởng bộ phận/Quản trị, PIN. Thêm phần bảo dưỡng định kỳ (các mục "Làm ở = Checksheet"
 * của Kế hoạch năm) vào mẫu KB đã tạo: hạng mục bảo dưỡng chưa có thì thêm cuối mẫu (phiên bản mới, item_key cố định; hạng mục và chữ
 * người dùng đã sửa giữ nguyên); lịch của hạng mục chưa có lịch thì điền theo KH năm (lịch người dùng đã sửa giữ nguyên).
 */
function templatePmApply_(ctx) {
  var p = ctx.req.payload || {};
  var keys = Array.isArray(p.keys) ? p.keys.map(String) : [];
  keys = keys.filter(function (k) { return !!FORM_PM_[k]; });
  if (!keys.length) throw validationError_([fieldError_('keys', 'REQUIRED')]);
  if (!formMigrated_()) throw validationError_([fieldError_('keys', 'MIGRATE_REQUIRED')]);
  var nowIso = isoVN_(now_());
  return executeWrite_(ctx, {
    entity_type: 'TEMPLATE', entity_id: '',
    build: function () {
      var writes = [], updated = [], skipped = [];
      keys.forEach(function (k) {
        var id = isoUuid_(k);
        var tpl = findOne_('Templates', 'template_id', id);
        if (!tpl || tpl.archived_at) { skipped.push(k); return; }
        var items = templateItems_(id, tpl.revision);
        var have = {};
        items.forEach(function (it) { have[it.item_key] = true; });
        var defs = formPmItems_(k);
        var add = defs.filter(function (d) { return !have[d.item_key]; });
        if (items.length + add.length > MAX_TEMPLATE_ITEMS_) throw validationError_([fieldError_('keys', 'ITEMS_REQUIRED')]);
        var plan = pmPlan_(tpl), def = formPmPlan_(k), planAdd = 0;
        defs.forEach(function (d) { if (!plan[d.item_key] && def[d.item_key] && (have[d.item_key] || add.indexOf(d) >= 0)) { plan[d.item_key] = def[d.item_key]; planAdd++; } });
        if (!add.length && !planAdd) { skipped.push(k); return; }
        var row = Object.assign({}, tpl, { plan_json: { v: 1, items: plan } });
        delete row.__row;
        if (add.length) row.revision = Number(tpl.revision || 1) + 1;
        cUpdate_(ctx, row);
        writes.push({ sheet: 'Templates', mode: 'update', row: row });
        if (add.length) {
          var human = function (fields) { var m = {}; fields.forEach(function (f) { m[f] = { src: 'vi', state: 'HUMAN', at: nowIso }; }); return m; };
          items.forEach(function (ci) {
            var r = Object.assign({}, ci, { template_item_id: uuid_(), template_id: id, revision: row.revision });
            delete r.__row;
            writes.push({ sheet: 'TemplateItems', mode: 'insert', row: cNew_(ctx, r) });
          });
          add.forEach(function (d, i) {
            var errs = [];
            var std = normStd_(d, errs, 'pm.');
            if (errs.length) throw apiError_('INTERNAL_ERROR', 'PM ' + k + ' #' + d.pm_no + ' ' + errs[0].code);
            var r = Object.assign(std, {
              template_item_id: uuid_(), template_id: id, revision: row.revision, item_key: d.item_key, step_no: items.length + i + 1, library_item_id: '',
              group_key: d.group_key, name_vi: d.name_vi, name_zh: d.name_zh, std_text_vi: d.std_text_vi, std_text_zh: d.std_text_zh,
              how_vi: d.how_vi, how_zh: d.how_zh, cycle: d.cycle, required: false, photo_on_fail: false,
              i18n_meta: human(d.how_vi || d.how_zh ? ['name', 'std_text', 'how'] : ['name', 'std_text'])
            });
            writes.push({ sheet: 'TemplateItems', mode: 'insert', row: cNew_(ctx, r) });
          });
        }
        updated.push({ key: k, template_id: id, template_code: tpl.template_code, revision: row.revision, items: add.length, plans: planAdd });
      });
      if (!updated.length) throw validationError_([fieldError_('keys', 'ISO_NOTHING_TO_UPDATE')]);
      return {
        writes: writes, noReplay: true,
        result: { updated: updated, skipped: skipped },
        audit: { entity_type: 'TEMPLATE', entity_id: '', after_json: { pm_applied: updated.map(function (u) { return u.key + '=' + u.template_code + ' r' + u.revision + ' +' + u.items + ' lịch ' + u.plans; }), skipped: skipped } }
      };
    }
  });
}

/**
 * pm.report {year, area_id?, template_id?} — cấp 1 trở lên, cần mạng. Kế hoạch – Thực hiện bảo dưỡng định kỳ cả năm của các máy khu vực
 * mình: mỗi gán mẫu có lịch → mỗi hạng mục bảo dưỡng → mỗi ngày kế hoạch {plan, status, done, done_by, sym, result} (pmOccur_).
 * Đọc Runs theo cột (pm_json, không đọc results_json); chưa migrate 1.5.0 → MIGRATE_REQUIRED.
 */
function pmReport_(ctx) {
  var p = ctx.req.payload || {};
  var year = String(p.year || todayVN_().slice(0, 4));
  if (!/^\d{4}$/.test(year)) throw validationError_([fieldError_('year', 'INVALID_VALUE')]);
  assertNotArchived_(year + '-12-31', 'year');
  if (!pmMigrated_()) throw validationError_([fieldError_('year', 'MIGRATE_REQUIRED')]);
  var today = todayVN_();
  var areas = readRows_('Areas');
  var areaSet = null;
  if (p.area_id) {
    areaSet = {};
    var add = function (id) { if (areaSet[id]) return; areaSet[id] = true; areas.forEach(function (a) { if (a.parent_area_id === id) add(a.area_id); }); };
    add(String(p.area_id));
  }
  var tpls = readRows_('Templates').filter(function (t) { return !t.archived_at && (!p.template_id || t.template_id === p.template_id); });
  var plans = {}, tplBy = {};
  tpls.forEach(function (t) {
    var pl = pmPlan_(t), keep = {};
    // Giữ cả ngày ngoài năm: đợt cuối năm kết thúc ở ngày kế hoạch đầu năm sau (d1.48)
    Object.keys(pl).forEach(function (k) { if (pl[k].some(function (d) { return d.slice(0, 4) === year; })) keep[k] = pl[k]; });
    if (Object.keys(keep).length) { plans[t.template_id] = keep; tplBy[t.template_id] = t; }
  });
  var macs = {};
  readRows_('Machines').forEach(function (m) { macs[m.machine_id] = m; });
  var areaBy = {};
  areas.forEach(function (a) { areaBy[a.area_id] = a; });
  var asgs = readRows_('Assignments').filter(function (a) {
    var m = macs[a.machine_id];
    return !a.archived_at && plans[a.template_id] && m && areaAllowed_(ctx.user, m.area_id) && (!areaSet || areaSet[m.area_id]);
  });
  var asgIds = {};
  asgs.forEach(function (a) { asgIds[a.assignment_id] = true; });
  // Lượt kiểm trong năm (và ít ngày đầu năm sau: việc tháng 12 làm muộn) của các gán mẫu có lịch — chỉ cột cần
  var to = (Number(year) + 1) + '-01-31';
  var runs = readCols_('Runs', ['assignment_id', 'work_date', 'pm_json', 'checked_by', 'archived_at']).filter(function (r) {
    var d = String(r.work_date || '');
    return asgIds[r.assignment_id] && !r.archived_at && d >= year + '-01-01' && d <= to && r.pm_json;
  });
  var doneBy = {}; // assignment|item_key → [{d, r, s, by}]
  runs.forEach(function (r) {
    var list = r.pm_json;
    if (typeof list === 'string') { try { list = JSON.parse(list); } catch (e) { list = []; } }
    (Array.isArray(list) ? list : []).forEach(function (x) {
      if (!x || !x.k) return;
      var key = r.assignment_id + '|' + x.k;
      (doneBy[key] = doneBy[key] || []).push({ d: String(r.work_date), r: x.r || '', s: x.s || '', by: x.b || r.checked_by });
    });
  });
  var dir = userDirectory_();
  var nm = function (id) { var u = dir[id]; return u ? u.display_name || u.employee_code : ''; };
  var totals = { plan: 0, done: 0, late: 0, missed: 0, overdue: 0, due: 0, planned: 0 };
  var rows = asgs.map(function (a) {
    var t = tplBy[a.template_id], m = macs[a.machine_id], ar = areaBy[m.area_id];
    var inUse = !!a.active && !!m.active && t.active !== false;
    var items = templateItems_(t.template_id, t.revision);
    var nameOf = {};
    items.forEach(function (it) { nameOf[it.item_key] = it; });
    var plan = plans[a.template_id];
    var out = items.filter(function (it) {
      // Việc máy này không có (bỏ ở Tiêu chuẩn riêng) không vào kế hoạch, trừ khi trong năm đã từng làm (d1.48)
      return isPmItem_(it) && plan[it.item_key] && (!pmOff_(it, a.overrides_json) || doneBy[a.assignment_id + '|' + it.item_key]);
    }).map(function (it) {
      var done = (doneBy[a.assignment_id + '|' + it.item_key] || []).sort(function (x, y) { return x.d < y.d ? -1 : x.d > y.d ? 1 : 0; });
      // Đợt trước ngày gán máy (start_date) không tính, trừ đợt đã làm (máy ngừng rồi dùng lại, gán lại: start_date dời tới ngày đó, d1.48)
      var occ = pmOccur_(plan[it.item_key], done, today).filter(function (o) {
        // Biểu hoặc máy đã ngừng: chỉ còn các đợt đã làm, không báo bỏ/quá hạn (như bản in tháng, Chờ xử lý — d1.50)
        return o.plan.slice(0, 4) === year && (!!o.done || (inUse && (!a.start_date || o.plan >= a.start_date)));
      }).map(function (o) {
        totals.plan++;
        totals[{ DONE: 'done', LATE: 'late', MISSED: 'missed', OVERDUE: 'overdue', DUE: 'due', PLANNED: 'planned' }[o.status]]++;
        return { plan: o.plan, status: o.status, late: o.late, done: o.done ? o.done.d : '', sym: o.done ? o.done.s : '', result: o.done ? o.done.r : '', by: o.done ? nm(o.done.by) : '' };
      });
      return { item_key: it.item_key, step_no: it.step_no, name_vi: it.name_vi, name_zh: it.name_zh, cycle: it.cycle, occ: occ };
    });
    return {
      assignment_id: a.assignment_id, machine_id: m.machine_id, machine_code: m.machine_code, machine_name_vi: m.name_vi, machine_name_zh: m.name_zh,
      area: ar ? (ar.name_vi || ar.name_zh || '') : '', template_id: t.template_id, template_code: t.template_code, template_name_vi: t.name_vi,
      template_name_zh: t.name_zh, form_code: t.form_code || '', active: inUse, items: inUse ? out : out.filter(function (x) { return x.occ.length; })
    };
  }).filter(function (r) { return r.items.length; });
  rows.sort(function (x, y) { return macCmp_(macs[x.machine_id], macs[y.machine_id]) || String(x.template_code).localeCompare(String(y.template_code)); });
  return { year: year, today: today, rows: rows, totals: totals, generated_at: isoVN_(now_()) };
}

// ===== 42_meter_loss.js =====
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

// ===== 43_archive.js =====
/* 43_archive: Lưu trữ năm (d1.29, lấy ý M&E 41_archive d4.27; người dùng chốt: app giữ năm nay + năm trước).
 *
 * Mục đích: bảng phát sinh hằng ngày (Runs ~10 KB mỗi lượt kiểm) không phình mãi → app không chậm dần. Chỉ CHUYỂN (chép sang tệp lưu
 * trữ rồi mới xóa khỏi bảng chính) dữ liệu của năm Y khi đã sang năm Y+2 (giữ năm nay + năm trước). GIỮ NGUYÊN: thiết bị, khu vực, mẫu,
 * hạng mục, gán máy, đồng hồ, giai đoạn, sự kiện đồng hồ, chốt tháng, ghi chú thất thoát, người dùng, cài đặt. PDF Hồ sơ tháng đã in
 * (Drive HoSo/YYYY/MM) giữ nguyên — là bản giấy ISO cần.
 *
 * Chuyển (mốc C = 01/01 năm Y+1):
 *  - Runs: lượt kiểm có kỳ kết thúc trước C (tuần ISO vắt sang năm sau thì giữ); GIỮ lượt có Không đạt chưa xử lý.
 *  - Abnormals: bất thường đã xử lý / đã hủy của lượt kiểm đã chuyển (bất thường chưa xử lý giữ cùng lượt kiểm).
 *  - MissedReasons, DayConfirms: kỳ / ngày trước C.
 *  - MeterReadings: chỉ số đọc trước C; GIỮ lần đọc hợp lệ cuối cùng trước C của từng đồng hồ và từng giai đoạn (số đầu kỳ tháng 1 năm
 *    sau, so số giảm), mốc gốc / số mở / số chốt do sự kiện (reading_kind khác REGULAR) và chỉ số "Cần xem lại".
 *  - Documents: dòng ảnh của lượt kiểm / chỉ số đã chuyển (tệp ảnh vẫn ở Drive, tệp lưu trữ giữ mã tệp).
 *  - AuditLogs (occurred_at < C), Operations đã xong (received_at < C, không PREPARED).
 * Tệp lưu trữ: Google Sheets "CS_LuuTru_<năm>" trong thư mục LuuTru của app (riêng tư): Thông tin, Hồ sơ tháng (PDF đã in của năm),
 * Tổng kết kiểm tra (số lượt kiểm từng tháng mỗi máy × biểu), Tổng kết điện nước (tiêu thụ từng tháng mỗi đồng hồ), rồi mỗi bảng đã
 * chuyển một sheet (tiêu đề = tên cột).
 *
 * Chạy theo bước (app gọi archive.step tới khi xong; lease ScriptProperties chống chạy chồng): BACKUP (sao lưu phải VERIFIED) → SUMMARY →
 * RUNS → ABNORMALS → MISSED → CONFIRMS → READINGS → DOCUMENTS → AUDIT → OPERATIONS → DONE. Mỗi khúc chép trước, xóa sau (trong khóa ghi);
 * chạy lại sau sự cố không chép trùng (bỏ dòng đã có theo mã). Sau bước sao lưu, mốc `archive_until` = C được ghi: mọi thao tác ghi vào
 * ngày trước C bị từ chối YEAR_ARCHIVED (như tháng đã chốt) và các màn xem tháng / báo cáo của năm đó báo "đã lưu trữ" thay vì hiện số
 * thiếu. Điện thoại chỉ giữ 40–45 ngày gần nhất nên không phải tải lại dữ liệu; bảng đã chuyển tăng table_rev (đệm đọc bảng làm mới).
 */

var ARC_PHASES_ = ['BACKUP', 'SUMMARY', 'RUNS', 'ABNORMALS', 'MISSED', 'CONFIRMS', 'READINGS', 'DOCUMENTS', 'AUDIT', 'OPERATIONS', 'DONE'];
var ARC_TABLE_OF_ = { RUNS: 'Runs', ABNORMALS: 'Abnormals', MISSED: 'MissedReasons', CONFIRMS: 'DayConfirms', READINGS: 'MeterReadings',
  DOCUMENTS: 'Documents', AUDIT: 'AuditLogs', OPERATIONS: 'Operations' };
var ARC_TABLES_ = ['Runs', 'Abnormals', 'MissedReasons', 'DayConfirms', 'MeterReadings', 'Documents', 'AuditLogs', 'Operations'];
/** Số dòng mỗi khúc chép + xóa (Runs có results_json ~10 KB mỗi dòng nên khúc nhỏ) */
var ARC_CHUNK_ = { Runs: 600, Abnormals: 3000, Documents: 3000 };
var ARC_CHUNK_DEF_ = 5000;
var ARC_STEP_MS_ = 20000;
var ARC_LEASE_PROP_ = 'ARCHIVE_LEASE';
var ARC_LEASE_MS_ = 6 * 60000;
var ARC_FIRST_YEAR_ = 2026;
var ARC_KEEP_YEARS_ = 2; // năm nay + năm trước
var ARC_FOLDER_ = 'LuuTru';

/* ---------------- Mốc, danh sách năm ---------------- */

/** Mốc: dữ liệu trước ngày này của năm Y được chuyển */
function arcCutoff_(year) { return (Number(year) + 1) + '-01-01'; }
/** Năm Y lưu trữ được từ 01/01 năm Y+2 (app giữ năm nay + năm trước) */
function arcAllowedFrom_(year) { return (Number(year) + ARC_KEEP_YEARS_) + '-01-01'; }

function arcJson_(key, def) {
  var v = stateGet_(readState_(), key, '');
  try { var o = typeof v === 'string' ? JSON.parse(v || 'null') : v; return o === null || o === undefined ? def : o; } catch (e) { return def; }
}
function arcRegistry_() { var o = arcJson_('archive_years', {}); return o && typeof o === 'object' ? o : {}; }
function arcRun_() { var o = arcJson_('archive_run', null); return o && o.run_id ? o : null; }
function arcSaveRun_(run) {
  withWriteLock_(function () { stateWrite_(readState_(), { archive_run: ['STRING', JSON.stringify(run)] }, run.by || SYSTEM_USER); });
}

/** Mốc lưu trữ đang hiệu lực ('' = chưa lưu trữ năm nào): ngày trước mốc đã/đang chuyển sang tệp lưu trữ */
function archiveUntil_() {
  try { return String(sysStateCached_().archive_until || ''); } catch (e) { return ''; }
}

/** Ngày / tháng / thời điểm `v` (YYYY-MM-DD…, YYYY-MM, ISO) nằm trong phần đã lưu trữ */
function arcIsArchived_(v) {
  var cut = archiveUntil_();
  if (!cut || !v) return false;
  var s = String(v);
  if (/^\d{4}-\d{2}$/.test(s)) return s + '-01' < cut;
  if (/T/.test(s)) { var t = parseTime_(s); return t ? isoVN_(t).slice(0, 10) < cut : false; }
  return s.slice(0, 10) < cut;
}

/** Lỗi trường YEAR_ARCHIVED kèm năm ("Dữ liệu năm 2026 đã chuyển sang tệp lưu trữ…") */
function yearArchivedErr_(field, v, row) {
  var e = fieldError_(field, 'YEAR_ARCHIVED', row);
  var cut = archiveUntil_();
  var y = String(v || '').slice(0, 4);
  if (!/^\d{4}$/.test(y)) y = String(Number(cut.slice(0, 4)) - 1);
  e.message_vi = 'Dữ liệu năm ' + y + ' đã chuyển sang tệp lưu trữ — không ghi, sửa, xem trong app được nữa. Xem tệp lưu trữ (Tài khoản → Quản trị → Lưu trữ năm) hoặc PDF Hồ sơ tháng đã in';
  e.message_zh = y + '年的数据已转入归档文件——应用中不能再录入、修改或查看。请查看归档文件（账户 → 管理 → 按年归档）或已打印的月度档案PDF';
  e.year = y;
  return e;
}

/** Ném YEAR_ARCHIVED khi `v` thuộc phần đã lưu trữ (xem tháng, báo cáo, ghi) */
function assertNotArchived_(v, field) {
  if (arcIsArchived_(v)) throw validationError_([yearArchivedErr_(field || 'ym', v)]);
}

/* ---------------- Chọn dòng ---------------- */

/** Ngày cuối của kỳ: ca/ngày → ngày đó; tuần ISO → Chủ nhật; tháng → ngày cuối tháng */
function arcPeriodEnd_(periodKey, workDate) {
  var k = String(periodKey || '');
  var wd = String(workDate || '').slice(0, 10);
  if (/^\d{4}-W\d{2}$/.test(k) && isDateStr_(wd)) {
    var dow = new Date(wd + 'T00:00:00Z').getUTCDay() || 7;
    return addDaysIso_(wd, 7 - dow);
  }
  if (/^\d{4}-\d{2}$/.test(k)) {
    var y = Number(k.slice(0, 4)), m = Number(k.slice(5, 7));
    return k + '-' + pad2_(new Date(Date.UTC(y, m, 0)).getUTCDate());
  }
  return wd || k.slice(0, 10);
}

function arcTimeBefore_(v, cutoff) {
  var t = parseTime_(v);
  return !!t && isoVN_(t).slice(0, 10) < cutoff;
}

/** Mã các dòng của bảng chính (để biết lượt kiểm / chỉ số đã chuyển) */
function arcKeySet_(name) {
  var key = sheetSchema_(name).key, out = {};
  readCols_(name, []).forEach(function (r) { out[String(r[key])] = true; });
  return out;
}

/**
 * Dòng cần chuyển của một bảng (không ghi gì): trả {rows: [số hàng sheet], ids: [mã], kept: số dòng trước mốc vẫn giữ}.
 * `plan` (xem trước): mã lượt kiểm / chỉ số sẽ chuyển ở bước trước (bảng chưa đổi); không có thì đọc bảng chính hiện tại.
 */
function arcSelect_(phase, cutoff, plan) {
  var name = ARC_TABLE_OF_[phase];
  var key = sheetSchema_(name).key;
  var rows = [], ids = [], kept = 0;
  var take = function (r) { rows.push(r.__row); ids.push(String(r[key])); };
  if (phase === 'RUNS') {
    var openRun = {};
    readCols_('Abnormals', ['run_id', 'status']).forEach(function (a) { if (a.status === 'OPEN' && a.run_id) openRun[a.run_id] = true; });
    readCols_('Runs', ['period_key', 'work_date']).forEach(function (r) {
      if (!r.work_date || !(arcPeriodEnd_(r.period_key, r.work_date) < cutoff)) return;
      if (openRun[r.run_id]) { kept++; return; }
      take(r);
    });
  } else if (phase === 'ABNORMALS') {
    var runsLeft = plan ? null : arcKeySet_('Runs');
    var runsGone = plan ? plan.runs : null;
    readCols_('Abnormals', ['run_id', 'status', 'period_key', 'work_date']).forEach(function (a) {
      if (!a.work_date || !(arcPeriodEnd_(a.period_key, a.work_date) < cutoff)) return;
      if (a.status === 'OPEN') { kept++; return; }
      var gone = !a.run_id || (runsGone ? runsGone[a.run_id] : !runsLeft[a.run_id]);
      if (gone) take(a); else kept++;
    });
  } else if (phase === 'MISSED') {
    readCols_('MissedReasons', ['period_key', 'work_date']).forEach(function (r) {
      if (r.work_date && arcPeriodEnd_(r.period_key, r.work_date) < cutoff) take(r);
    });
  } else if (phase === 'CONFIRMS') {
    readCols_('DayConfirms', ['work_date']).forEach(function (r) { if (r.work_date && String(r.work_date).slice(0, 10) < cutoff) take(r); });
  } else if (phase === 'READINGS') {
    var list = readCols_('MeterReadings', ['meter_id', 'meter_segment_id', 'measured_at', 'status', 'reading_kind']);
    var latest = {};
    list.forEach(function (r) {
      var t = parseTime_(r.measured_at);
      if (!t || !arcTimeBefore_(r.measured_at, cutoff) || r.status !== 'VALID') return;
      var ms = t.getTime();
      [String(r.meter_id), String(r.meter_id) + '|' + String(r.meter_segment_id)].forEach(function (k) {
        if (!latest[k] || ms >= latest[k].ms) latest[k] = { ms: ms, id: r.reading_id };
      });
    });
    var keep = {};
    Object.keys(latest).forEach(function (k) { keep[latest[k].id] = true; });
    list.forEach(function (r) {
      if (!arcTimeBefore_(r.measured_at, cutoff)) return;
      if (keep[r.reading_id] || r.status === 'NEEDS_REVIEW' || (r.reading_kind || 'REGULAR') !== 'REGULAR') { kept++; return; }
      take(r);
    });
  } else if (phase === 'DOCUMENTS') {
    var runsHave = plan ? null : arcKeySet_('Runs');
    var readsHave = plan ? null : arcKeySet_('MeterReadings');
    readCols_('Documents', ['entity_type', 'entity_id', 'parent_run_id', 'created_at']).forEach(function (d) {
      if (!arcTimeBefore_(d.created_at, cutoff)) return;
      var gone = false;
      if (d.parent_run_id) gone = plan ? !!plan.runs[d.parent_run_id] : !runsHave[d.parent_run_id];
      else if (d.entity_type === 'READING' && d.entity_id) gone = plan ? !!plan.readings[d.entity_id] : !readsHave[d.entity_id];
      if (gone) take(d);
    });
  } else if (phase === 'AUDIT') {
    readCols_('AuditLogs', ['occurred_at']).forEach(function (r) { if (arcTimeBefore_(r.occurred_at, cutoff)) take(r); });
  } else if (phase === 'OPERATIONS') {
    readCols_('Operations', ['received_at', 'state']).forEach(function (r) {
      if (!arcTimeBefore_(r.received_at, cutoff)) return;
      if (r.state === 'PREPARED') { kept++; return; }
      take(r);
    });
  }
  return { rows: rows, ids: ids, kept: kept };
}

/** Xem trước số dòng sẽ chuyển của năm (không ghi gì) */
function arcPlanCounts_(year) {
  var cutoff = arcCutoff_(year);
  var out = { kept: {} };
  var plan = { runs: {}, readings: {} };
  ['RUNS', 'ABNORMALS', 'MISSED', 'CONFIRMS', 'READINGS', 'DOCUMENTS', 'AUDIT', 'OPERATIONS'].forEach(function (ph) {
    var s = arcSelect_(ph, cutoff, plan);
    if (ph === 'RUNS') s.ids.forEach(function (id) { plan.runs[id] = true; });
    if (ph === 'READINGS') s.ids.forEach(function (id) { plan.readings[id] = true; });
    out[ARC_TABLE_OF_[ph]] = s.ids.length;
    if (s.kept) out.kept[ARC_TABLE_OF_[ph]] = s.kept;
  });
  return out;
}

/* ---------------- Tệp lưu trữ ---------------- */

function arcFolder_() {
  var root = appFolder_();
  var it = root.getFolders();
  while (it.hasNext()) { var f = it.next(); if (f.getName() === ARC_FOLDER_ && !f.isTrashed()) return f; }
  return root.createFolder(ARC_FOLDER_);
}

/** Sheet trong tệp lưu trữ (tạo + tiêu đề khi chưa có; sheet trống mặc định của tệp mới được dùng luôn) */
function arcSheet_(ss, name, head) {
  var s = ss.getSheetByName(name);
  if (!s) {
    var first = ss.getSheets()[0];
    if (ss.getSheets().length === 1 && first.getLastRow() === 0 && /^(Sheet1|Trang tính1|工作表1)$/.test(first.getName())) { first.setName(name); s = first; }
    else s = ss.insertSheet(name);
  }
  if (head && s.getLastRow() === 0) arcWrite_(s, [head]);
  return s;
}

/**
 * Ghi thêm dòng vào cuối sheet (mở rộng hàng/cột khi cần). table: tên bảng chính → cột chữ đặt định dạng Văn bản trước khi ghi như bảng
 * chính (d1.49): không thì Google tự đổi '2026-12' thành ngày, '007' thành 7, ghi chú bắt đầu bằng '=' thành công thức.
 * Sheet tổng kết (không có table): chữ trông như số / ngày / công thức thì thêm dấu ' đầu ô.
 */
function arcWrite_(s, rows, table) {
  if (!rows.length) return;
  var w = 1;
  rows.forEach(function (r) { if (r.length > w) w = r.length; });
  rows = rows.map(function (r) { r = r.slice(); while (r.length < w) r.push(''); return r; });
  var start = s.getLastRow() + 1;
  var needR = start + rows.length - 1 - s.getMaxRows();
  if (needR > 0) s.insertRowsAfter(s.getMaxRows(), needR);
  var needC = w - s.getMaxColumns();
  if (needC > 0) s.insertColumnsAfter(s.getMaxColumns(), needC);
  if (table) applyColumnFormats_(s, table, start, rows.length);
  else rows = rows.map(function (r) { return r.map(function (v) { return typeof v === 'string' && /^[=+\-'\d]/.test(v) ? "'" + v : v; }); });
  s.getRange(start, 1, rows.length, w).setValues(rows);
}

/** Ô thô → giá trị ghi tệp lưu trữ (ngày giờ là Date thì đổi sang ISO giờ VN) */
function arcCell_(v) { return v instanceof Date ? isoVN_(v) : (v === null || v === undefined ? '' : v); }

/** Tăng table_rev của bảng đã xóa dòng: đệm đọc bảng (tableCache_) và sync.changes thấy bảng đổi */
function arcTouch_(name) {
  var st = readState_();
  var rev = Number(stateGet_(st, 'sync_revision', 0)) + 1;
  var su = { sync_revision: ['INT', rev] };
  su['table_rev.' + name] = ['INT', rev];
  stateWrite_(st, su, SYSTEM_USER);
}

/**
 * Một khúc của một bảng: chọn dòng, chép (bỏ dòng đã có trong tệp lưu trữ theo mã) rồi xóa khỏi bảng chính — dưới khóa ghi.
 * Trả {moved, more}.
 */
function arcMoveChunk_(run, phase, ss) {
  var name = ARC_TABLE_OF_[phase];
  return withWriteLock_(function () {
    dbReset_();
    var sel = arcSelect_(phase, run.cutoff, null);
    if (!sel.rows.length) return { moved: 0, more: false };
    var n = ARC_CHUNK_[name] || ARC_CHUNK_DEF_;
    var pick = sel.rows.map(function (r, i) { return { r: r, id: sel.ids[i] }; }).sort(function (a, b) { return a.r - b.r; }).slice(0, n);
    var h = hdr_(name);
    var target = arcSheet_(ss, name, h.cols);
    var have = {};
    if (target.getLastRow() > 1) target.getRange(2, 1, target.getLastRow() - 1, 1).getValues().forEach(function (r) { have[String(arcCell_(r[0]))] = true; });
    var keyIdx = h.idx[sheetSchema_(name).key];
    var sheet = sh_(name);
    var out = [];
    // Đọc theo khối hàng liền nhau (lượt cũ thường nằm liền ở đầu bảng)
    var blocks = [];
    pick.forEach(function (p) {
      var b = blocks[blocks.length - 1];
      if (b && p.r === b.end + 1) b.end = p.r; else blocks.push({ start: p.r, end: p.r });
    });
    blocks.forEach(function (b) {
      sheet.getRange(b.start, 1, b.end - b.start + 1, h.cols.length).getValues().forEach(function (row) {
        if (have[String(arcCell_(row[keyIdx]))]) return;
        out.push(row.map(arcCell_));
      });
    });
    arcWrite_(target, out, name);
    SpreadsheetApp.flush();
    var del = deleteWhere_(name, sheetSchema_(name).key, pick.map(function (p) { return p.id; }));
    arcTouch_(name);
    dbReset_();
    return { moved: del, more: sel.rows.length > pick.length };
  });
}

/* ---------------- Tổng kết ---------------- */

function arcLb_(k) { var x = LABELS[k] || [k, k]; return x[0] + ' · ' + x[1]; }
function arcMonths_(year) {
  var out = [];
  for (var mo = 1; mo <= 12; mo++) {
    var a = year + '-' + pad2_(mo) + '-01';
    out.push([a, addDaysIso_(mo === 12 ? (Number(year) + 1) + '-01-01' : year + '-' + pad2_(mo + 1) + '-01', -1)]);
  }
  return out;
}

/** PDF Hồ sơ tháng đã in của năm (đọc mô tả tệp ở Drive HoSo/YYYY/MM) */
function arcDossiers_(year) {
  var out = [];
  var it0 = appFolder_().getFolders(), root = null;
  while (it0.hasNext()) { var f0 = it0.next(); if (f0.getName() === DOSSIER_FOLDER_ && !f0.isTrashed()) { root = f0; break; } }
  if (!root) return out;
  var it1 = root.getFolders();
  while (it1.hasNext()) {
    var yf = it1.next();
    if (yf.getName() !== String(year) || yf.isTrashed()) continue;
    var it2 = yf.getFolders();
    while (it2.hasNext()) {
      var mf = it2.next();
      if (mf.isTrashed()) continue;
      var it3 = mf.getFiles();
      while (it3.hasNext()) {
        var file = it3.next();
        var meta = dossierMeta_(file);
        if (!meta || file.isTrashed()) continue;
        out.push({ ym: meta.ym, code: meta.code, at: meta.at, by_name: meta.by_name || '', area: meta.area || '', template: meta.template || '',
          area_id: String(meta.area_id || ''), scope: Array.isArray(meta.scope) ? meta.scope.map(String) : [],
          locked: !!meta.locked, name: file.getName(), url: file.getUrl ? file.getUrl() : '' });
      }
    }
  }
  out.sort(function (a, b) { return String(a.ym).localeCompare(String(b.ym)) || String(a.at).localeCompare(String(b.at)); });
  return out;
}

/**
 * Tháng của năm chưa in đủ hồ sơ tháng ('01'…'12'). Hồ sơ in riêng một biểu không tính; hồ sơ in riêng khu vực (hoặc người in chỉ phụ
 * trách vài khu vực) thì các bản cộng lại phải phủ mọi khu vực có lượt kiểm trong tháng (d1.49).
 */
function arcMonthsWithoutDossier_(year, list) {
  var have = {}, part = {};
  list.forEach(function (d) {
    var m = String(d.ym).slice(5, 7);
    if (d.template) return;
    if (!d.area_id && !d.scope.length) have[m] = true;
    else (part[m] = part[m] || []).push(d);
  });
  var left = Object.keys(part).filter(function (m) { return !have[m]; });
  if (left.length) {
    var areasBy = areasById_(), macs = {}, need = {}, lockRows = lockReady_() ? readRows_('MonthLocks') : [];
    readRows_('Machines').forEach(function (m) { macs[m.machine_id] = m; });
    readCols_('Runs', ['machine_id', 'work_date']).forEach(function (r) {
      var ym = String(r.work_date || '').slice(0, 7), m = ym.slice(5);
      if (ym.slice(0, 4) !== String(year) || !part[m] || !macs[r.machine_id]) return;
      (need[m] = need[m] || {})[macAreaYm_(macs[r.machine_id], ym, lockRows)] = true;
    });
    left.forEach(function (m) {
      have[m] = Object.keys(need[m] || {}).every(function (a) {
        return part[m].some(function (d) {
          return (!d.area_id || areaChain_(a, areasBy).indexOf(d.area_id) >= 0) && (!d.scope.length || d.scope.indexOf(a) >= 0);
        });
      });
    });
  }
  var out = [];
  for (var m = 1; m <= 12; m++) if (!have[pad2_(m)]) out.push(pad2_(m));
  return out;
}

/** Sheet Hồ sơ tháng, Tổng kết kiểm tra, Tổng kết điện nước — tính trước khi chuyển dữ liệu */
function arcSummary_(run, ss) {
  var year = run.year;
  var mh = [];
  for (var i = 1; i <= 12; i++) mh.push('T' + i);
  // Hồ sơ tháng đã in
  var s0 = arcSheet_(ss, 'Hồ sơ tháng · 月度档案', null);
  if (s0.getLastRow() === 0) {
    var ds = arcDossiers_(year);
    var rows0 = [[arcLb_('arc.col.month'), arcLb_('arc.col.code'), arcLb_('arc.col.printed'), arcLb_('arc.col.by'), arcLb_('arc.col.scope'),
      arcLb_('arc.col.locked'), arcLb_('arc.col.file'), arcLb_('arc.col.link')]];
    ds.forEach(function (d) {
      rows0.push([String(d.ym).slice(5, 7) + '/' + String(d.ym).slice(0, 4), d.code, d.at, d.by_name, [d.area, d.template].filter(String).join(' · '),
        d.locked ? '✓' : '', d.name, d.url]);
    });
    var miss = arcMonthsWithoutDossier_(year, ds);
    rows0.push([]);
    rows0.push([miss.length ? arcLb_('arc.no_dossier') + ': ' + miss.join(', ') : arcLb_('arc.all_dossier')]);
    arcWrite_(s0, rows0);
  }
  // Tổng kết kiểm tra: số lượt kiểm từng tháng mỗi máy × biểu
  var s1 = arcSheet_(ss, 'Tổng kết kiểm tra · 点检汇总', null);
  if (s1.getLastRow() === 0) {
    var macs = {}, tpls = {}, areas = {};
    readRows_('Machines').forEach(function (m) { macs[m.machine_id] = m; });
    readRows_('Templates').forEach(function (t) { tpls[t.template_id] = t; });
    readRows_('Areas').forEach(function (a) { areas[a.area_id] = a; });
    var agg = {};
    readCols_('Runs', ['machine_id', 'template_id', 'work_date', 'fail_count']).forEach(function (r) {
      var wd = String(r.work_date || '');
      if (wd.slice(0, 4) !== String(year)) return;
      var k = r.machine_id + '|' + r.template_id;
      var o = agg[k] || (agg[k] = { m: r.machine_id, t: r.template_id, n: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], fail: 0 });
      o.n[Number(wd.slice(5, 7)) - 1]++;
      if (Number(r.fail_count) > 0) o.fail++;
    });
    var nm = function (o) { return o ? [o.name_vi, o.name_zh].filter(Boolean).join(' · ') : ''; };
    var list = Object.keys(agg).map(function (k) { return agg[k]; }).sort(function (a, b) {
      var ma = macs[a.m] || {}, mb = macs[b.m] || {};
      return macCmp_(ma, mb) || String((tpls[a.t] || {}).template_code || '').localeCompare(String((tpls[b.t] || {}).template_code || ''));
    });
    var rows1 = [[arcLb_('arc.col.machine_code'), arcLb_('arc.col.machine'), arcLb_('arc.col.area'), arcLb_('arc.col.form'), arcLb_('arc.col.template')]
      .concat(mh).concat([arcLb_('arc.col.year_total'), arcLb_('arc.col.runs_fail')])];
    list.forEach(function (o) {
      var m = macs[o.m] || {}, t = tpls[o.t] || {};
      var tot = o.n.reduce(function (s, x) { return s + x; }, 0);
      rows1.push([m.machine_code || o.m, nm(m), nm(areas[m.area_id]), t.form_code || t.template_code || '', nm(t)].concat(o.n).concat([tot, o.fail]));
    });
    if (!list.length) rows1.push([arcLb_('arc.none_runs')]);
    rows1.push([]);
    rows1.push([arcLb_('arc.runs_note')]);
    arcWrite_(s1, rows1);
  }
  // Tổng kết điện nước: tiêu thụ từng tháng mỗi đồng hồ
  if (meterReady_()) {
    var s2 = arcSheet_(ss, 'Tổng kết điện nước · 水电汇总', null);
    if (s2.getLastRow() === 0) {
      var meters = readRows_('Meters').filter(function (m) { return !m.archived_at; })
        .sort(function (a, b) { return String(a.utility_type).localeCompare(String(b.utility_type)) || String(a.meter_code).localeCompare(String(b.meter_code)); });
      var byId = {};
      meters.forEach(function (m) { byId[m.meter_id] = m; });
      var W = windowHours_(), nowMs = nowEffMs_();
      var from = boundaryMs_(year + '-01-01'), to = boundaryMs_((Number(year) + 1) + '-01-01') + 2 * W * 3600000;
      var d = meterDataRange_(meters, from, to);
      var months = arcMonths_(year);
      var rows2 = [[arcLb_('arc.col.meter_code'), arcLb_('arc.col.meter'), arcLb_('arc.col.utility'), arcLb_('arc.col.parent'), arcLb_('arc.col.unit')]
        .concat(mh).concat([arcLb_('arc.col.year_total')])];
      var val = function (x) { return x.status === 'OK' ? x.consumption : (meterOut_(x) ? '' : '—'); };
      meters.forEach(function (m) {
        var r = [m.meter_code, [m.name_vi, m.name_zh].filter(Boolean).join(' · '), arcLb_('utility_type.' + m.utility_type),
          m.parent_meter_id && byId[m.parent_meter_id] ? byId[m.parent_meter_id].meter_code : '', m.unit || UTILITY_UNIT_[m.utility_type] || ''];
        var any = false;
        months.forEach(function (p) { var x = meterPeriod_(d, m, p[0], p[1], W, nowMs); if (!meterOut_(x)) any = true; r.push(val(x)); });
        var y = meterPeriod_(d, m, year + '-01-01', year + '-12-31', W, nowMs);
        r.push(val(y));
        if (any || !meterOut_(y)) rows2.push(r);
      });
      if (rows2.length === 1) rows2.push([arcLb_('arc.none_meters')]);
      rows2.push([]);
      rows2.push([arcLb_('arc.meter_note')]);
      arcWrite_(s2, rows2);
    }
  }
}

/* ---------------- Chạy theo bước ---------------- */

/** Chạy tiếp lượt lưu trữ đang dở trong ngân sách thời gian */
function arcAdvance_(budgetMs) {
  var run = arcRun_();
  if (!run || run.phase === 'DONE' || run.phase === 'FAILED') return run;
  var now = Date.now();
  if (Number(prop_(ARC_LEASE_PROP_) || 0) > now) return run; // lượt khác đang chạy
  setProp_(ARC_LEASE_PROP_, String(now + ARC_LEASE_MS_));
  var t0 = Date.now();
  try {
    while (run.phase !== 'DONE' && run.phase !== 'FAILED' && Date.now() - t0 < budgetMs) {
      if (run.phase === 'BACKUP') {
        var mf = backupDataRun_();
        run.backup_ref = mf.folder;
        if (mf.status !== 'VERIFIED') { run.phase = 'FAILED'; run.error = 'BACKUP_' + mf.status; break; }
        if (!run.file_id) { // lượt trước lỗi giữa chừng: dùng tiếp tệp đã có
          var ss = SpreadsheetApp.create(NAME_PREFIX + 'LuuTru_' + run.year);
          DriveApp.getFileById(ss.getId()).moveTo(arcFolder_());
          run.file_id = ss.getId();
        }
        // Từ đây ngày trước mốc không ghi / xem trong app được nữa (dữ liệu bắt đầu chuyển)
        withWriteLock_(function () {
          var st = readState_();
          if (String(stateGet_(st, 'archive_until', '')) < run.cutoff) stateWrite_(st, { archive_until: ['STRING', run.cutoff] }, run.by);
        });
        cache_().remove('sys:state');
        run.phase = 'SUMMARY';
      } else if (run.phase === 'SUMMARY') {
        arcSummary_(run, SpreadsheetApp.openById(run.file_id));
        run.phase = 'RUNS';
      } else {
        var name = ARC_TABLE_OF_[run.phase];
        var r = arcMoveChunk_(run, run.phase, SpreadsheetApp.openById(run.file_id));
        run.moved[name] = (run.moved[name] || 0) + r.moved;
        if (!r.more) run.phase = ARC_PHASES_[ARC_PHASES_.indexOf(run.phase) + 1];
        if (run.phase === 'DONE') arcFinish_(run);
      }
      arcSaveRun_(run);
    }
  } catch (e) {
    run.phase = 'FAILED';
    run.error = String(e && e.message || e).slice(0, 300);
  } finally {
    arcSaveRun_(run);
    delProp_(ARC_LEASE_PROP_);
  }
  return run;
}

/** Xong: sheet Thông tin, ghi danh sách năm đã lưu trữ, nhật ký */
function arcFinish_(run) {
  run.finished_at = isoVN_(now_());
  var ss = SpreadsheetApp.openById(run.file_id);
  var s = arcSheet_(ss, 'Thông tin · 信息', null);
  if (s.getLastRow() === 0) {
    var rows = [[arcLb_('arc.title'), String(run.year)], [arcLb_('arc.info.cutoff'), run.cutoff], [arcLb_('arc.info.started'), run.started_at],
      [arcLb_('arc.info.finished'), run.finished_at], [arcLb_('arc.info.by'), run.by_name || ''], [arcLb_('arc.info.backup'), run.backup_ref || ''],
      [arcLb_('arc.info.server'), SERVER_VERSION]];
    ARC_TABLES_.forEach(function (k) { rows.push([arcLb_('arc.info.moved') + ': ' + k, run.moved[k] || 0]); });
    arcWrite_(s, rows);
    try { ss.setActiveSheet(s); ss.moveActiveSheet(1); } catch (e) { /* thứ tự sheet không quan trọng */ }
  }
  withWriteLock_(function () {
    var st = readState_();
    var reg = arcRegistry_();
    reg[String(run.year)] = { year: run.year, file_id: run.file_id, at: run.finished_at, by: run.by, by_name: run.by_name || '', moved: run.moved, backup_ref: run.backup_ref || '' };
    stateWrite_(st, { archive_years: ['STRING', JSON.stringify(reg)] }, run.by);
    writeAudit_({ user_id: run.by, device_id: '', action: 'archive.done', entity_type: 'ARCHIVE', entity_id: String(run.year), before_json: null,
      after_json: { moved: run.moved, file_id: run.file_id }, operation_id: '', reason: '', auth_basis: 'ROLE_LEVEL:4' });
  });
}

function arcUrl_(id) { return id ? 'https://docs.google.com/spreadsheets/d/' + id + '/edit' : ''; }

function arcRunView_(run) {
  if (!run) return null;
  return { run_id: run.run_id, year: run.year, phase: run.phase, phases: ARC_PHASES_, moved: run.moved || {}, error: run.error || '',
    started_at: run.started_at, finished_at: run.finished_at || '', by_name: run.by_name || '', file_url: arcUrl_(run.file_id), backup_ref: run.backup_ref || '' };
}

/* ---------------- Actions ---------------- */

/** archive.view (C4): năm có thể lưu trữ (số dòng sẽ chuyển, tháng chưa in hồ sơ), các năm đã lưu trữ (link tệp), lượt đang chạy */
function archiveView_(ctx) {
  var reg = arcRegistry_();
  var today = todayVN_();
  var cur = Number(today.slice(0, 4));
  var years = [], first = true;
  for (var y = ARC_FIRST_YEAR_; y <= cur - 1; y++) {
    if (reg[String(y)]) continue;
    var allowedFrom = arcAllowedFrom_(y);
    var dossiers = [];
    try { dossiers = arcDossiers_(y); } catch (e) { dossiers = []; }
    years.push({ year: y, allowed: first && today >= allowedFrom, first: first, allowed_from: allowedFrom, cutoff: arcCutoff_(y), counts: first ? arcPlanCounts_(y) : null,
      dossier_count: dossiers.length, months_without_dossier: arcMonthsWithoutDossier_(y, dossiers) });
    first = false;
  }
  var nextYear = ARC_FIRST_YEAR_;
  while (reg[String(nextYear)]) nextYear++;
  var archives = Object.keys(reg).sort().reverse().map(function (k) {
    var x = reg[k];
    return { year: x.year, at: x.at, by_name: x.by_name, moved: x.moved, file_url: arcUrl_(x.file_id), backup_ref: x.backup_ref };
  });
  return { today: today, next_year: nextYear, next_allowed_from: arcAllowedFrom_(nextYear), keep_years: ARC_KEEP_YEARS_, archive_until: archiveUntil_(),
    years: years, archives: archives, run: arcRunView_(arcRun_()), tables: ARC_TABLES_ };
}

/** archive.start {year} (C4, PIN): kiểm năm, tạo lượt chạy (bước đầu: sao lưu); app gọi archive.step tới khi xong */
function archiveStart_(ctx) {
  var p = ctx.req.payload || {};
  var year = Number(p.year);
  var today = todayVN_();
  if (!Number.isInteger(year) || year < ARC_FIRST_YEAR_ || year >= Number(today.slice(0, 4))) throw validationError_([fieldError_('year', 'INVALID_VALUE')]);
  var reg = arcRegistry_();
  if (reg[String(year)]) throw validationError_([fieldError_('year', 'ARCHIVE_DONE')]);
  if (today < arcAllowedFrom_(year)) throw validationError_([fieldError_('year', 'ARCHIVE_TOO_EARLY')]);
  for (var y = ARC_FIRST_YEAR_; y < year; y++) if (!reg[String(y)]) throw validationError_([fieldError_('year', 'ARCHIVE_ORDER')]);
  var cur = arcRun_();
  if (cur && cur.phase !== 'DONE' && cur.phase !== 'FAILED') throw apiError_('SERVER_BUSY');
  var run = { run_id: uuid_(), year: year, cutoff: arcCutoff_(year), phase: 'BACKUP', started_at: isoVN_(now_()), by: ctx.user.user_id,
    by_name: (userDirectory_()[ctx.user.user_id] || {}).display_name || '', moved: {}, file_id: '' };
  // Lượt trước lỗi giữa chừng (đã có tệp lưu trữ cùng năm): dùng tiếp tệp đó, không chép trùng
  if (cur && cur.phase === 'FAILED' && Number(cur.year) === year && cur.file_id) { run.file_id = cur.file_id; run.moved = cur.moved || {}; }
  arcSaveRun_(run);
  withWriteLock_(function () {
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'archive.start', entity_type: 'ARCHIVE', entity_id: String(year), before_json: null,
      after_json: { cutoff: run.cutoff }, operation_id: ctx.req.operation_id || '', reason: '', auth_basis: authBasis_(ctx) });
  });
  return { run: arcRunView_(run) };
}

/** archive.step (C4): chạy tiếp ~20 giây (bước sao lưu có thể lâu hơn); trả trạng thái */
function archiveStep_(ctx) {
  if (!arcRun_()) throw apiError_('NOT_FOUND');
  var busy = Number(prop_(ARC_LEASE_PROP_) || 0) > Date.now(); // lượt khác đang chạy (sao lưu lâu, app mất phản hồi rồi hỏi lại)
  return { run: arcRunView_(busy ? arcRun_() : arcAdvance_(ARC_STEP_MS_)), busy: busy };
}

// ===== 44_iso_feed.js =====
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

// ===== 45_me_pm.js =====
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
function pmMe_(ctx) {
  var p = ctx.req.payload || {};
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

// ===== 46_year_prep.js =====
/* 46_year_prep (d1.33): nhắc chuẩn bị năm mới.
 * Lịch ngày nghỉ (Settings off_dates_json — ngày lễ, Tết) và lịch bảo dưỡng trong biểu (Templates.plan_json) phải nhập cho từng năm:
 * năm chưa có ngày lễ/Tết thì những ngày đó thành "bỏ sót" ở mẫu "Nghỉ theo lịch"; biểu chưa có lịch năm đó thì phiếu không hiện việc
 * bảo dưỡng. Tháng 1–10 xét năm nay; từ tháng 11 (YEAR_PREP_FROM_MONTH_) xét năm sau (năm nay gần hết, báo thiếu chỉ làm rối).
 * Hiện ở Trạng thái hệ thống; app tự tính cùng quy tắc (js/data.js yearPrep) cho Chờ xử lý và Trang chủ. */

var YEAR_PREP_FROM_MONTH_ = 11;

/** Năm cần xét: năm nay (tháng 1–10), năm sau (từ tháng 11) */
function yearPrepYears_(todayIso) {
  var y = Number(String(todayIso).slice(0, 4)), m = Number(String(todayIso).slice(5, 7));
  return m >= YEAR_PREP_FROM_MONTH_ ? [y + 1] : [y];
}

/**
 * Tình trạng từng năm cần xét: [{year, off (số ngày lễ/Tết), tet (có ngày Tết), pm_total (số biểu có bảo dưỡng đang dùng và đang gán
 * máy còn dùng), pm_missing ([mã biểu chưa có ngày kế hoạch nào trong năm])}]
 */
function yearPrep_(todayIso) {
  var off = setting_('off_dates_json');
  off = Array.isArray(off) ? off : [];
  var used = {}, on = {};
  readRows_('Machines').forEach(function (m) { if (m.active) on[m.machine_id] = true; });
  readRows_('Assignments').forEach(function (a) { if (a.active && !a.archived_at && on[a.machine_id]) used[a.template_id] = true; });
  var tpls = readRows_('Templates').filter(function (t) { return t.active && !t.archived_at && used[t.template_id]; });
  var rev = {};
  tpls.forEach(function (t) { rev[t.template_id] = Number(t.revision); });
  var hasPm = {};
  readRows_('TemplateItems').forEach(function (it) {
    if (!it.archived_at && rev[it.template_id] === Number(it.revision) && isPmItem_(it)) hasPm[it.template_id] = true;
  });
  var pmTpls = tpls.filter(function (t) { return hasPm[t.template_id]; })
    .sort(function (a, b) { return String(a.form_code || a.template_code).localeCompare(String(b.form_code || b.template_code)); });
  return yearPrepYears_(todayIso).map(function (y) {
    var ys = String(y);
    var mine = off.filter(function (o) { return o && String(o.d).slice(0, 4) === ys; });
    return {
      year: y, off: mine.length, tet: mine.some(function (o) { return o.t === 'TET'; }), pm_total: pmTpls.length,
      pm_missing: pmTpls.filter(function (t) {
        var p = pmPlan_(t);
        return !Object.keys(p).some(function (k) { return p[k].some(function (d) { return d.slice(0, 4) === ys; }); });
      }).map(function (t) { return String(t.form_code || t.template_code || t.name_vi || ''); })
    };
  });
}

/** Dòng Trạng thái hệ thống: {ok, value, note} */
function yearPrepHealth_(todayIso) {
  var list = yearPrep_(todayIso);
  var gaps = [];
  var parts = list.map(function (x) {
    var miss = [];
    if (!x.off) miss.push(lab_('yp.off_missing', { Y: x.year }));
    else if (!x.tet) miss.push(lab_('yp.tet_missing', { Y: x.year }));
    if (x.pm_missing.length) miss.push(lab_('yp.pm_missing', { Y: x.year, N: x.pm_missing.length, L: x.pm_missing.join(', ') }));
    gaps = gaps.concat(miss);
    return miss.length ? miss.join(' · ') : lab_('yp.ok_year', { Y: x.year, N: x.off, A: x.pm_total - x.pm_missing.length, B: x.pm_total });
  });
  return { ok: !gaps.length, value: parts.join(' | '), note: gaps.length ? lab_('yp.health_note') : '' };
}

// ===== 47_meter_year.js =====
/* 47_meter_year: báo cáo điện nước theo năm (d1.39) — người dùng muốn xem biểu đồ các tháng trong năm.
 *
 * meter.reportYear {year, utility_type?, area_id? (gồm khu vực con), meter_id?} → cùng phạm vi như báo cáo tháng (35_meter_report
 *   meterScope_), mỗi đồng hồ 12 kỳ tháng theo chốt kỳ B1 (tháng N = lần đọc đầu tiên 01/N → lần đọc đầu tiên 01/N+1, như sổ giấy),
 *   tổng theo loại từng tháng (không cộng tổng với nhánh) + cùng tháng năm trước, kỳ cả năm của từng đồng hồ tới hết tháng đã xong gần nhất,
 *   cân bằng tổng – nhánh cùng khoảng đó; lọc một đồng hồ tổng → cân bằng từng tháng.
 * meter.reportYearPdf {…như trên, charts?} → PDF A4 dọc, mỗi loại một trang: ô tóm tắt, biểu đồ 12 tháng (ảnh app vẽ), bảng theo tháng
 *   (từng đồng hồ khi ≤ 4, tổng, năm trước, ± %), cân bằng, chi tiết đồng hồ, khối ký. Mã BC-YYMM-nnn.
 * Tháng chưa tới: future; tháng đang chạy: open; thiếu số: không tính (— ), không chia, không ghi 0.
 */

var METER_YEAR_MIN_ = 2000;

/** Bộ lọc báo cáo năm: {year, a, b, utility_type, area_id, meter_id} */
function meterYearFilters_(p) {
  var y = String(p.year === undefined || p.year === null ? '' : p.year);
  var thisYear = Number(todayVN_().slice(0, 4));
  if (!/^\d{4}$/.test(y) || Number(y) < METER_YEAR_MIN_ || Number(y) > thisYear) throw validationError_([fieldError_('year', 'INVALID_VALUE')]);
  assertNotArchived_(y + '-12', 'year');
  if (p.utility_type !== undefined && p.utility_type !== '' && p.utility_type !== null && UTILITY_TYPES_.indexOf(p.utility_type) < 0) {
    throw validationError_([fieldError_('utility_type', 'INVALID_VALUE')]);
  }
  return { year: Number(y), a: y + '-01-01', b: y + '-12-31', utility_type: p.utility_type || '', area_id: trimStr_(p.area_id), meter_id: trimStr_(p.meter_id) };
}

/** 12 tháng của năm: [{ym, a, b}] */
function yearMonths_(year) {
  var out = [];
  for (var i = 1; i <= 12; i++) {
    var ym = year + '-' + (i < 10 ? '0' : '') + i;
    var pr = meterPeriodOf_('MONTH', ym + '-01');
    out.push({ ym: ym, a: pr[0], b: pr[1] });
  }
  return out;
}

/** Tháng đã xong gần nhất trong năm (ngày cuối tháng < hôm nay) → ngày cuối tháng đó; chưa có tháng nào → '' */
function yearThrough_(months, today) {
  var end = '';
  months.forEach(function (x) { if (x.b < today) end = x.b; });
  return end;
}

/** Tiêu thụ từng tháng của một đồng hồ: {v: [số | null], s: [trạng thái B1 | FUTURE], e: [1 khi có số ước lượng ở biên]} */
function meterMonthSeries_(d, m, months, W, nowMs, today) {
  var o = { v: [], s: [], e: [] };
  months.forEach(function (x) {
    if (x.a > today) { o.v.push(null); o.s.push('FUTURE'); o.e.push(0); return; }
    var r = meterPeriod_(d, m, x.a, x.b, W, nowMs);
    o.v.push(r.status === 'OK' ? r.consumption : null);
    o.s.push(meterSeriesSt_(r));
    o.e.push(r.status === 'OK' && r.estimated ? 1 : 0);
  });
  return o;
}

/** Cân bằng từng tháng của một đồng hồ tổng (lọc một đồng hồ có nhánh) — như meterBalanceDaily_ theo tháng */
function meterBalanceMonthly_(d, calc, m, months, W, nowMs, tol, today) {
  return balanceSeries_(d, calc, m, 'months', months.map(function (x) { return { k: x.ym, a: x.a, b: x.b }; }), W, nowMs, tol, today);
}

/**
 * Dữ liệu báo cáo năm (meter.reportYear, meter.reportYearPdf). Đồng hồ ngừng dùng vẫn có trong năm nó còn được đọc; đồng hồ chưa có số nào
 * tới hết năm thì bỏ. Tổng từng tháng (năm này, năm trước) cộng như báo cáo của tháng đó. Năm trước đã lưu trữ → không so sánh (prev_ok
 * false). Quan hệ tổng – nhánh, ngưỡng, khu vực theo hiện tại cho cả năm.
 */
function meterReportYearData_(ctx, p) {
  assertMeterReady_();
  var f = meterYearFilters_(p);
  var W = windowHours_();
  var nowMs = nowEffMs_();
  var today = todayVN_();
  var sc = meterScope_(ctx, f, metersAll_());
  var byId = sc.byId, focus = sc.focus, calc = sc.calc;
  var months = yearMonths_(f.year), prevMonths = yearMonths_(f.year - 1);
  var prevOk = !arcIsArchived_((f.year - 1) + '-01') && f.year - 1 >= METER_YEAR_MIN_;
  var aMs = boundaryMs_(f.a), endMs = boundaryMs_(addDaysIso_(f.b, 1)) + W * 3600000;
  var d = meterDataRange_(calc, prevOk ? boundaryMs_(prevMonths[0].a) : aMs, endMs);
  var through = yearThrough_(months, today);
  var areas = {};
  readRows_('Areas').forEach(function (x) { areas[x.area_id] = x; });
  var cur = meterRowsOf_(d, sc, areas, f.a, f.b, W, nowMs);
  var scope = cur.scope, ids = cur.ids;
  var series = function (m, ms) { return Object.assign({ meter_id: m.meter_id }, meterMonthSeries_(d, m, ms, W, nowMs, today)); };
  // Kỳ cả năm tới hết tháng đã xong gần nhất (năm nay) hoặc cả năm (năm đã qua); chưa xong tháng nào → kỳ đang mở
  var rows = scope.map(function (m, i) {
    var r = cur.rows[i];
    if (through && through !== f.b) {
      r = meterRowInfo_(d, meterPeriod_(d, m, f.a, through, W, nowMs), m, byId, areas);
      r.in_total = cur.rows[i].in_total;
    }
    r.m = series(m, months);
    return r;
  });
  var prevIds = {}, prevUps = {};
  sc.scope.forEach(function (m) { prevIds[m.meter_id] = true; });
  sc.scope.forEach(function (m) { prevUps[m.meter_id] = meterUps_(m, byId, prevIds); });
  var mtot = {};
  UTILITY_TYPES_.forEach(function (ut) {
    var list = rows.filter(function (r) { return r.utility_type === ut; });
    if (!list.length) return;
    var t = meterSeriesTotals_(list.map(function (r) { return r.m; }), cur.ups, 12);
    t.unit = UTILITY_UNIT_[ut];
    if (prevOk) {
      // Năm trước: cả đồng hồ đã ngừng trong năm trước (không còn trong năm nay) — bằng đúng báo cáo năm trước
      var pt = meterSeriesTotals_(sc.scope.filter(function (m) { return m.utility_type === ut; }).map(function (m) { return series(m, prevMonths); }), prevUps, 12);
      if (pt.v.some(function (v) { return v !== null; })) { t.pv = pt.v; t.pst = pt.st; }
    }
    mtot[ut] = t;
  });
  var tolCfg = lossTolCfg_();
  var balance = through ? meterBalance_(d, calc, scope, f.a, through, W, nowMs, tolCfg) : [];
  var bm = null;
  if (focus && ids[focus.meter_id]) bm = meterBalanceMonthly_(d, calc, focus, months, W, nowMs, lossTolOf_(focus, tolCfg).pct, today);
  var types = UTILITY_TYPES_.filter(function (t) {
    return (!f.utility_type || f.utility_type === t) && rows.some(function (r) { return r.utility_type === t; });
  });
  var area = f.area_id ? areas[f.area_id] : null;
  return {
    year: f.year, months: months.map(function (x) { return x.ym; }), period_start: f.a, period_end: f.b, through: through, prev_ok: prevOk,
    window_hours: W, today: today, generated_at: isoVN_(now_()), generated_by_name: ctx.user.display_name || '',
    form_code: trimStr_(setting_('utility_form_code')), logo_rev: reportLogoRev_(),
    filters: {
      utility_type: f.utility_type, area_id: f.area_id, meter_id: f.meter_id,
      area: area ? { area_code: area.area_code || '', name_vi: area.name_vi || '', name_zh: area.name_zh || '' } : null,
      meter: focus ? { meter_code: focus.meter_code, name_vi: focus.name_vi || '', name_zh: focus.name_zh || '', utility_type: focus.utility_type } : null
    },
    types: types, tol: tolCfg, rows: rows, totals: meterTotals_(rows), mtot: mtot, balance: balance, balance_monthly: bm
  };
}

/** meter.reportYear — dữ liệu báo cáo năm (xem trước, Excel trên máy) */
function meterReportYear_(ctx) {
  return meterReportYearData_(ctx, ctx.req.payload || {});
}

/* ---------------- PDF ---------------- */

/**
 * Thống kê 12 tháng của một loại (app có bản giống: js/pages/meter-year.js yearStats): tháng đủ số / tháng đã qua, cộng các tháng đủ số,
 * trung bình tháng, tháng cao nhất (bỏ tháng có số ước lượng), cùng các tháng đủ số của năm trước (so sánh %).
 */
function utilYearStats_(t) {
  if (!t) return null;
  var ok = 0, sum = 0, max = null, maxI = -1, est = 0, past = 0, cur = 0, prev = 0, same = 0;
  t.v.forEach(function (v, i) {
    if (t.st[i] !== 'future') past++;
    if (v !== null && t.e[i]) est++;
    if (v === null || t.st[i] !== 'ok') return;
    ok++; sum += v;
    if (!t.e[i] && (max === null || v > max)) { max = v; maxI = i; }
    if (t.pv && t.pv[i] !== null && t.pst[i] === 'ok') { same++; cur += v; prev += t.pv[i]; }
  });
  var prevAll = 0, prevOk = 0;
  if (t.pv) t.pv.forEach(function (v, i) { if (v !== null && t.pst[i] === 'ok') { prevOk++; prevAll += v; } });
  return { ok: ok, past: past, sum: r3_(sum), avg: ok ? r3_(sum / ok) : null, max: max, maxI: maxI, est: est,
    same: same, cur: r3_(cur), prev: r3_(prev), change: same && prev > 0 ? Math.round((cur - prev) / prev * 1000) / 10 : null,
    prevOk: prevOk, prevSum: r3_(prevAll) };
}

/** "Tháng 3 · 3月" ngắn cho bảng: "03/2026" */
function ymShort_(ym) { return ym.slice(5, 7) + '/' + ym.slice(0, 4); }

/** Ô tóm tắt của trang năm */
function utilYearTiles_(data, ut) {
  var unit = UTILITY_UNIT_[ut];
  var st = utilYearStats_(data.mtot[ut]);
  var tiles = [];
  if (!st) return tiles;
  tiles.push({ label: lab_('my.year_use'), value: st.ok ? fmtQty_(st.sum) + ' ' + unit : lab_('mr.no_valid'), note: lab_('my.months_ok', { N: st.ok, M: st.past }) });
  tiles.push({ label: lab_('my.month_avg'), value: st.avg === null ? '—' : fmtQty_(st.avg, 1) + ' ' + unit });
  tiles.push({ label: lab_('my.month_max'), value: st.max === null ? '—' : fmtQty_(st.max) + ' ' + unit, note: st.maxI >= 0 ? ymShort_(data.months[st.maxI]) : '' });
  if (st.est) tiles.push({ label: lab_('my.est_months'), value: String(st.est), note: lab_('mr.est_days_note') });
  if (st.prevOk) tiles.push({ label: lab_('my.prev_year'), value: fmtQty_(st.prevSum) + ' ' + unit, note: lab_('my.months_ok', { N: st.prevOk, M: 12 }) });
  if (st.change !== null) tiles.push({ label: lab_('my.change'), value: (st.change > 0 ? '+' : '') + fmtQty_(st.change, 1) + ' %', note: lab_('my.change_note', { N: st.same }) });
  return tiles;
}

/** Ô một tháng: số (≈ ước lượng, * thiếu một phần); tháng chưa tới → trống; đang chạy → …; thiếu số → — */
function utilMonthCell_(v, st, est) { return utilDayCell_(v, st, est); }

/**
 * Bảng theo tháng: Tháng | từng đồng hồ (≤ 4) | Tổng | Năm trước | ± % ; dòng Cả năm (cộng tháng đủ số).
 * d1.40 (người dùng muốn báo cáo năm một tờ): bảng ≤ 6 cột chia hai nửa cạnh nhau — tháng 1–6 | tháng 7–12, dòng Cả năm cuối nửa phải;
 * nhiều cột hơn (nhiều đồng hồ + năm trước) thì một bảng dọc như cũ.
 */
function utilYearTable_(pd, data, ut) {
  var t = data.mtot[ut];
  if (!t) return;
  var unit = t.unit;
  var ms = data.rows.filter(function (r) { return r.utility_type === ut; });
  var many = ms.length > 1 && ms.length <= 4;
  var st = utilYearStats_(t);
  // Nhiều đồng hồ + năm trước quá 6 cột: bỏ cột Năm trước / ± % (so sánh năm trước vẫn có ở ô tóm tắt, Excel) để bảng chia đôi được
  var pv = t.pv && !(many && ms.length + 4 > 6) ? t.pv : null;
  var head = [lab_('rpt.month')].concat(many ? ms.map(function (r) { return r.meter_code + (r.in_total ? '' : ' ↳'); }) : [])
    .concat([lab_('mr.day_total') + ' (' + unit + ')']).concat(pv ? [lab_('my.prev_year'), '± %'] : []);
  var types = head.map(function (x, i) { return i ? 'num' : 'text'; });
  var chg = function (v, pv, s, ps) { return v !== null && pv !== null && pv !== undefined && s === 'ok' && ps === 'ok' && pv > 0 ? ((v - pv) / pv * 100 > 0 ? '+' : '') + fmtQty_(Math.round((v - pv) / pv * 1000) / 10, 1) : ''; };
  var rows = data.months.map(function (ym, i) {
    var r = [ymShort_(ym)];
    if (many) ms.forEach(function (x) { r.push(utilMonthCell_(x.m.v[i], x.m.s[i], x.m.e[i])); });
    r.push(utilMonthCell_(t.v[i], t.st[i], t.e[i]));
    if (pv) r.push(utilMonthCell_(pv[i], t.pst[i] === 'future' ? 'future' : t.pst[i], 0), chg(t.v[i], pv[i], t.st[i], t.pst[i]));
    return r;
  });
  var foot = [lab_('my.whole_year')];
  if (many) ms.forEach(function (x) { var s = 0, n = 0; x.m.v.forEach(function (v, i) { if (v !== null && x.m.s[i] === 'OK') { s += v; n++; } }); foot.push(n ? fmtQty_(r3_(s)) : '—'); });
  foot.push(st.ok ? fmtQty_(st.sum) : '—');
  if (pv) foot.push(st.prevOk ? fmtQty_(st.prevSum) : '—', st.change === null ? '' : (st.change > 0 ? '+' : '') + fmtQty_(st.change, 1));
  var totCol = head.length - (pv ? 3 : 1);
  if (head.length <= 6) {
    // 14 hàng ảo chia đôi: nửa trái tháng 1–6 + hàng trống, nửa phải tháng 7–12 + Cả năm
    var blank = head.map(function () { return ''; });
    var at = function (i) { return i < 6 ? i : (i === 6 ? -1 : (i < 13 ? i - 1 : 12)); };
    var all = rows.concat([foot]);
    var navyAll = head.map(function (h, c) { return [c, PDF_C_.navy, true]; });
    return pdfDayGrid_(pd, all.concat([blank]), head, types, function (i) { var k = at(i); return k < 0 ? blank : all[k]; }, function (i) {
      var k = at(i);
      if (k === 12) return navyAll;
      return k >= 0 && k === st.maxI ? [[totCol, PDF_C_.navy, true]] : [];
    }, { split: true, wFirst: head.length > 5 ? 0.2 : 0.26 });
  }
  rows.push(foot);
  pdfTable_(pd, head, rows, types, {
    fontSize: 8,
    cellColor: function (i, c) { return (i === st.maxI && c === totCol) || i === 12 ? PDF_C_.navy : null; }
  });
}

/** Cân bằng từng tháng của đồng hồ tổng đang lọc: Tháng | Tổng | Cộng nhánh | Chênh lệch (%) */
function utilBalanceMonthly_(pd, bm, unit) {
  var cell = function (v, st) { return v !== null && v !== undefined ? fmtQty_(v) : (st === 'future' ? '' : (st === 'open' ? '…' : '—')); };
  var head = [lab_('rpt.month'), lab_('bal.col.total') + ' (' + unit + ')', lab_('bal.col.children'), lab_('bal.col.loss')];
  var rows = bm.months.map(function (ym, i) {
    return [ymShort_(ym), cell(bm.v[i], bm.st[i]), cell(bm.c[i], bm.st[i]), bm.loss[i] === null ? cell(null, bm.st[i]) : balLossText_(bm.loss[i], bm.pct[i])];
  });
  pdfTable_(pd, head, rows, ['text', 'num', 'num', 'num'], {
    fontSize: 8, cellColor: function (i, c) { return c === 3 && (bm.st[i] === 'over' || bm.st[i] === 'under') ? PDF_C_.bad : null; }
  });
}

/**
 * Chiều cao biểu đồ (pt) để trang năm vừa một tờ A4 (d1.40): mặc định ≤ 125 pt; mỗi dòng bảng cân bằng / chi tiết đồng hồ quá 5 dòng
 * bớt 20 pt, thấp nhất 70 pt (rất nhiều đồng hồ thì vẫn có thể sang trang 2).
 */
function utilYearChartPt_(nRows) { return Math.max(70, 125 - 20 * Math.max(0, nRows - 5)); }

/** Một trang năm của Điện hoặc Nước — gọn một tờ: hàng tiêu đề có logo to (như phiếu máy), một dòng thông tin, ô tóm tắt gọn */
function utilYearPage_(pd, data, ut, code, chartBlob, logo) {
  var unit = UTILITY_UNIT_[ut];
  var tp = LABELS['my.title'] || ['', ''];
  var ul = LABELS['utility_type.' + ut] || ['', ''];
  var f = data.filters || {};
  var ar = f.area;
  var gen = fmtDateVN_(data.generated_at) + ' ' + String(data.generated_at).slice(11, 16);
  var right = (data.form_code ? [lab_('rpt.form_code') + ': ' + data.form_code] : []).concat([lab_('rpt.number') + ': ' + code, lab_('rpt.generated_at') + ': ' + gen]);
  pdfTitleLogo_(pd, logo, tp[0].toUpperCase() + ' ' + data.year + ' — ' + ul[0].toUpperCase(), data.year + ' ' + tp[1] + ' — ' + ul[1], right, { wideLogo: true });
  var line = [{ label: lab_('my.year'), value: String(data.year) },
    { label: lab_('rpt.area'), value: ar ? (ar.area_code ? ar.area_code + ' · ' : '') + (ar.name_vi || '') + (ar.name_zh ? ' · ' + ar.name_zh : '') : lab_('mr.all_areas') }];
  if (f.meter) line.push({ label: lab_('ut.meter'), value: f.meter.meter_code + (f.meter.name_vi ? ' · ' + f.meter.name_vi : '') });
  line.push({ label: lab_('rpt.prepared_by'), value: data.generated_by_name || '' });
  pdfSumLine_(pd, line);
  pdfTiles_(pd, utilYearTiles_(data, ut), { compact: true });
  var bal = (data.balance || []).filter(function (r) { return r.utility_type === ut; });
  var bm = data.balance_monthly && bal.length === 1 && bal[0].meter_id === data.balance_monthly.meter_id ? data.balance_monthly : null;
  var mrows = data.rows.filter(function (r) { return r.utility_type === ut; });
  var extra = (bm ? 6 : bal.length) + (data.through ? mrows.length : 0);
  if (chartBlob) {
    try { pdfChartImage_(pd, chartBlob, utilYearChartPt_(extra)); } catch (e) { /* ảnh lỗi: PDF vẫn dựng, không ảnh */ }
  }
  pdfHeading_(pd, lab_('my.by_month') + '  ·  ' + unit, 4, 9);
  utilYearTable_(pd, data, ut);
  if (bm) {
    pdfHeading_(pd, lab_('my.bal_monthly') + '  ·  ' + unit, 4, 9);
    utilBalanceMonthly_(pd, bm, unit);
  } else if (bal.length) {
    pdfHeading_(pd, lab_('bal.title') + ' (' + lab_('my.through', { A: '01/' + data.year, B: ymShort_(data.through.slice(0, 7)) }) + ')', 4, 9);
    utilBalanceTable_(pd, bal, unit, { pad: true });
  }
  if (data.through) {
    pdfHeading_(pd, lab_('mr.meters_detail') + ' (' + lab_('my.through', { A: '01/' + data.year, B: ymShort_(data.through.slice(0, 7)) }) + ')', 4, 9);
    utilMeterTable_(pd, mrows, { pad: true });
  }
  var notes = ['my.note.rule', 'mr.note.rule'];
  var t = data.mtot[ut];
  if (t && t.st.indexOf('partial') >= 0) notes.push('my.note.partial');
  if (t && t.e.indexOf(1) >= 0) notes.push('mr.note.est');
  if (bal.length) notes.push('bal.note');
  notes = notes.map(function (n) { return lab_(n); });
  notes.push(lab_('ut.window_note', { W: data.window_hours }));
  pdfPara_(pd.body.appendParagraph(notes.join('  ·  ')), { before: 3, text: true, size: 7, color: PDF_C_.muted, italic: true });
  pdfSign_(pd, data.generated_by_name, true);
}

/** meter.reportYearPdf {year, utility_type?, area_id?, meter_id?, charts?} — PDF báo cáo năm, mỗi loại một trang A4 dọc */
function meterReportYearPdf_(ctx) {
  var p = ctx.req.payload || {};
  var data = meterReportYearData_(ctx, p);
  if (!data.types.length) throw validationError_([fieldError_('year', 'NO_DATA')]);
  var code = withWriteLock_(function () {
    var st = readState_(), su = {};
    var c = allocCode_(st, su, 'REPORT');
    stateWrite_(st, su, ctx.user.user_id);
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'meter.reportYearPdf', entity_type: 'METER', entity_id: data.filters.meter_id || '',
      before_json: null, after_json: { report_code: c, year: data.year, utility_type: data.filters.utility_type, area_id: data.filters.area_id, meter_id: data.filters.meter_id },
      operation_id: '', auth_basis: authBasis_(ctx) });
    return c;
  });
  var charts = p.charts && typeof p.charts === 'object' ? p.charts : {};
  var tp = LABELS['my.title'] || ['', ''];
  var gen = fmtDateVN_(data.generated_at) + ' ' + String(data.generated_at).slice(11, 16);
  var footer = (data.form_code ? data.form_code + ' · ' : '') + tp[0] + ' ' + data.year + ' · ' + code + ' · ' + lab_('rpt.generated_at') + ' ' + gen;
  // Logo không ở đầu trang mà cạnh tiêu đề (to hơn, đỡ tốn lề trên) — như phiếu một máy
  var logo = reportLogoBlob_();
  var pd = pdfStart_({ wide: false, footer: footer, logo: null });
  try {
    data.types.forEach(function (ut, i) {
      if (i) pd.body.appendPageBreak();
      utilYearPage_(pd, data, ut, code, reportChartBlob_(charts[ut]), logo);
    });
  } catch (e) {
    try { DriveApp.getFileById(pd.doc.getId()).setTrashed(true); } catch (e2) { /* bỏ qua */ }
    throw e;
  }
  var bytes = pdfFinish_(pd);
  var tag = data.filters.meter ? data.filters.meter.meter_code : (data.filters.utility_type === 'ELECTRICITY' ? 'dien' : (data.filters.utility_type === 'WATER' ? 'nuoc' : 'dien-nuoc'));
  return { file_name: code + '_' + tag + '_nam-' + data.year + '.pdf', report_code: code, mime_type: 'application/pdf', content_b64: b64_(bytes) };
}

// ===== 48_blank_form.js =====
/* 48_blank_form: Biểu mẫu trống (d1.42) — người dùng 19/12/2026: "hệ máy nén khí có 1 biểu mẫu chung và có mã … tải biểu mẫu đấy đầy
 * đủ để lưu hồ sơ", "biểu mẫu trống chưa ghi số liệu các ngày thôi, còn lại phải đầy đủ".
 * template.formPdf {template_id, ym?} → PDF A4 ngang của một mẫu checksheet như biểu giấy, chưa ghi số liệu: logo, tên biểu, mã biểu,
 * phiên bản, tần suất; ô Thiết bị / Khu vực / Tháng để ghi tay; bảng hạng mục (phần A kiểm tra, phần B bảo dưỡng định kỳ có chu kỳ)
 * × cột kỳ để trống, hàng Người kiểm / Người bảo dưỡng / Trưởng BP xác nhận; cách ghi + ký hiệu; bảng bất thường trống 2 dòng; khối ký (ký, ghi tên tay).
 * Có tháng (ym): ghi sẵn tháng, thứ dưới số ngày (Chủ nhật chữ đỏ), ô xám ngày nghỉ theo lịch và ngày không có lịch bảo dưỡng.
 * Trang sau (khi có): hướng dẫn kiểm tra từng hạng mục (tiêu chuẩn hai thứ tiếng, cách kiểm tra). Chỉ đọc, không cấp số báo cáo.
 */

var BF_BLANK_ = '________________';
var BF_APPLY_MAX_ = 30; // dòng "Áp dụng cho": tối đa 30 máy, còn lại ghi "+N"

/*
 * Bố cục một trang biểu trống (d1.45, người dùng 19/12/2026: "ưu tiên phần bảng cần to ra, chữ ký sát mép dưới, lề trên lề dưới sát mép").
 * Số đo từ PDF thật của Google (KB-02, d1.44, lề 28): khối tiêu đề + dòng Thiết bị/Khu vực/Tháng ≈ 68 pt; từ cuối bảng tới hết khối ký
 * (không kể dòng chú giải) ≈ 152 pt; mỗi dòng chú giải 7 pt ≈ 9,8 pt + 2 pt trước đoạn. Bảng được phần còn lại trừ 12 pt dự phòng.
 */
var BF_MARGIN_V_ = 12; // lề trên/dưới (pt) ≈ 4,2 mm — sát mép nhưng máy in văn phòng vẫn in hết
var BF_TOP_PT_ = 68, BF_BOTTOM_PT_ = 152, BF_SAFE_PT_ = 12;

/** Chiều cao dành cho cả bảng hạng mục (pt): trang trừ lề, khối tiêu đề, dòng chú giải (ước lượng số dòng), bất thường + khối ký, dự phòng */
function blankFormBudget_(pd, notes) {
  var noteH = notes.reduce(function (a, t) { return a + 2 + pdfEstLines_(t, pd.width, 7) * 9.8; }, 0);
  return Math.floor(595 - 2 * BF_MARGIN_V_ - BF_TOP_PT_ - BF_BOTTOM_PT_ - noteH - BF_SAFE_PT_);
}

/** Đoạn trống cuối trang (Google tự thêm sau bảng ký, cỡ 11 pt): thu nhỏ để không đẩy sang trang trắng khi bảng đã kín trang */
function blankFormTail_(pd) {
  pdfTry_('bf.tail', function () {
    var n = pd.body.getNumChildren();
    var last = n ? pd.body.getChild(n - 1) : null;
    var p = last && last.getType() === DocumentApp.ElementType.PARAGRAPH ? last.asParagraph() : pd.body.appendParagraph('');
    p.setAttributes(pdfAttrs_({ FONT_SIZE: 1, SPACING_BEFORE: 0, SPACING_AFTER: 0, LINE_SPACING: 1 }));
  });
}

/** Cột kỳ của biểu trống: [{label, date?}] — theo ngày 1–31 (hoặc ngày của tháng chọn), tuần 1–5, tháng T1–T12 */
function blankFormCols_(tpl, ym, shift) {
  var f = tpl.frequency;
  var out = [], i;
  if (f === 'MONTH') {
    for (i = 1; i <= 12; i++) out.push({ label: 'T' + i });
    return out;
  }
  if (ym) {
    return monthPeriods_(f, ym, shift).map(function (p) {
      if (f !== 'DAY' && f !== 'SHIFT') return { label: p.label };
      var wd = new Date(p.date + 'T00:00:00Z').getUTCDay() || 7;
      return { label: p.label + '\n' + ((LABELS['wd_short.' + wd] || [''])[0]), date: p.date, sun: wd === 7 };
    });
  }
  var n = f === 'WEEK' ? 5 : 31;
  for (i = 1; i <= n; i++) out.push({ label: f === 'WEEK' ? 'W' + i : String(i) });
  return out;
}

/** Hạng mục của phiên bản đang dùng: {a: [...], b: [...]} — b = bảo dưỡng định kỳ (có chu kỳ) */
function blankFormItems_(tpl) {
  var a = [], b = [];
  templateItems_(tpl.template_id, tpl.revision).forEach(function (it) {
    var e = effItem_(it, null);
    var stdVi = stdText_(e, 'vi'), stdZh = stdText_(e, 'zh');
    var x = { key: e.item_key, vi: e.name_vi || '', zh: e.name_zh || '', std: stdVi + (stdZh && stdZh !== stdVi ? '\n' + stdZh : ''),
      stdVi: stdVi, stdZh: stdZh, howVi: trimStr_(e.how_vi), howZh: trimStr_(e.how_zh), cycle: isPmItem_(e) ? String(e.cycle) : '', choices: it.choices_json };
    (x.cycle ? b : a).push(x);
  });
  return { a: a, b: b };
}

/**
 * Lưới biểu trống (cùng dạng monthGrid_ để in bằng pdfGrid_): hàng phần A, Người kiểm, phần B (B1…), Người bảo dưỡng, Trưởng BP xác nhận.
 * Ô trống; có tháng: ô xám ngày nghỉ theo lịch (cả cột) và ngày không có lịch bảo dưỡng (hàng B).
 */
function blankFormGrid_(tpl, items, ym, shift) {
  var cols = blankFormCols_(tpl, ym, shift);
  var byDay = tpl.frequency === 'DAY' || tpl.frequency === 'SHIFT';
  var head = ['#', lab_('rpt.col_item'), lab_('rpt.col_std')].concat(cols.map(function (c) { return c.label; }));
  var sun = [];
  cols.forEach(function (c, j) { if (c.sun) sun.push(j + 3); });
  var off = cols.map(function (c) { return !!(c.date && tplOffDay_(tpl, c.date, null)); });
  var plan = ym ? pmPlan_(tpl) : {};
  var rows = [], colors = [], extra = [];
  var name = function (k) { return k.vi + (k.zh ? (cols.length > 12 ? '\n' : ' · ') + k.zh : ''); };
  var push = function (row, colFn, isExtra) {
    var col = [null, null, null];
    cols.forEach(function (c, j) { row.push(''); col.push(colFn(c, j)); });
    rows.push(row); colors.push(col);
    if (isExtra) extra.push(rows.length - 1);
  };
  var offCol = function (c, j) { return off[j] ? PDF_CELL_C_.OFF : null; };
  items.a.forEach(function (k, i) { push([String(i + 1), name(k), k.std], offCol); });
  push(['', lab_('rpt.row_checker'), ''], offCol, true);
  if (items.b.length) {
    items.b.forEach(function (k, i) {
      var dates = {};
      (plan[k.key] || []).forEach(function (d) { dates[d] = true; });
      var cyc = lab_('cycle.' + k.cycle).split(' · ')[0];
      push(['B' + (i + 1), name(k), cyc + (k.std ? ' · ' + k.std : '')], function (c) { return ym && byDay && c.date && !dates[c.date] ? PDF_CELL_C_.OFF : null; });
    });
    push(['', lab_('rpt.row_maint'), ''], function (c) {
      if (!ym || !byDay || !c.date) return null;
      return items.b.some(function (k) { return (plan[k.key] || []).indexOf(c.date) >= 0; }) ? null : PDF_CELL_C_.OFF;
    }, true);
  }
  push(['', lab_('rpt.row_confirm'), ''], offCol, true);
  var syms = [];
  items.a.concat(items.b).forEach(function (k) {
    (Array.isArray(k.choices) ? k.choices : []).forEach(function (c) {
      if (c && c.sym && !syms.some(function (x) { return x.sym === c.sym; })) syms.push({ sym: String(c.sym), vi: c.vi || '', zh: c.zh || '' });
    });
  });
  return { head: head, rows: rows, colors: colors, nCols: head.length, sun: sun, extra: extra, syms: syms, tight: true, fitAll: true };
}

/** Máy đang gán mẫu này (gán còn dùng, máy còn dùng, khu vực người in) theo thứ tự máy */
function blankFormMachines_(ctx, tid) {
  var ids = {};
  readRows_('Assignments').forEach(function (a) { if (!a.archived_at && a.active && a.template_id === tid) ids[a.machine_id] = true; });
  return readRows_('Machines').filter(function (m) { return ids[m.machine_id] && m.active && !m.archived_at && areaAllowed_(ctx.user, m.area_id); }).sort(macCmp_);
}

/** Một trang biểu trống của mẫu (mỗi ca một trang với mẫu theo ca) */
function blankFormSheet_(pd, tpl, items, o) {
  var fc = trimStr_(tpl.form_code);
  pdfTitleLogo_(pd, o.logo, String(tpl.name_vi || tpl.name_zh || tpl.template_code || '').toUpperCase(), tpl.name_vi && tpl.name_zh ? String(tpl.name_zh) : '', [
    lab_('rpt.form_code') + ': ' + (fc || '__________'),
    lab_('bf.revision') + ': ' + (tpl.revision || 1),
    lab_('bf.freq') + ': ' + lab_('freq_each.' + tpl.frequency).split(' · ')[0]
  ].concat(o.shiftLine ? [o.shiftLine] : []));
  var ym = o.ym;
  pdfSumLine_(pd, [
    { label: lab_('rpt.machine'), value: BF_BLANK_ + BF_BLANK_ },
    { label: lab_('rpt.area'), value: BF_BLANK_ },
    tpl.frequency === 'MONTH'
      ? { label: lab_('bf.year'), value: ym ? ym.slice(0, 4) : '________' }
      : { label: lab_('rpt.month'), value: ym ? ym.slice(5, 7) + '/' + ym.slice(0, 4) : '_____/________' }
  ]);
  var g = blankFormGrid_(tpl, items, ym, o.shift);
  var sym = symLegend_([g]);
  var notes = [lab_('bf.legend') + (sym ? ' · ' + sym : '') + (items.b.length ? ' · ' + lab_(ym ? 'bf.legend_pm_plan' : 'bf.legend_pm') : '') +
    (ym && tpl.off_days === true && (tpl.frequency === 'DAY' || tpl.frequency === 'SHIFT') ? ' · ' + lab_('bf.legend_off') : '')];
  if (o.applies) notes.push(lab_('bf.applies') + ': ' + o.applies);
  // d1.45: bảng chiếm hết phần còn lại của trang (budget = cả bảng), khối ký xuống sát cuối trang
  pdfGrid_(pd, g, blankFormBudget_(pd, notes));
  notes.forEach(function (n) { pdfText_(pdfNote_(pd, n), 7); });
  pdfHeading_(pd, lab_('rpt.abnormals'), 4, 8);
  var t = pdfPlain_(pdfAppendTable_(pd, [[lab_('rpt.col_date'), lab_('rpt.col_item'), lab_('rpt.col_note'), lab_('rpt.col_resolution'), lab_('rpt.col_by')]]
    .concat([0, 1].map(function () { return ['', '', '', '', '']; }))));
  pdfTry_('bf.abn', function () {
    t.setBorderWidth(1).setBorderColor(PDF_C_.grid);
    var w = pd.width, ws = [70, Math.round(w * 0.24), Math.round(w * 0.24), 0, 110];
    ws[3] = w - ws.reduce(function (a, x) { return a + x; }, 0);
    ws.forEach(function (x, i) { t.setColumnWidth(i, x); });
    pdfText_(t, 8, PDF_C_.ink);
    pdfText_(t.getRow(0), 8, PDF_C_.navy, true);
    for (var c = 0; c < 5; c++) { t.getRow(0).getCell(c).setBackgroundColor(PDF_C_.head); pdfCellPad_(t.getRow(0).getCell(c), 1, 3); }
    for (var r = 1; r < 3; r++) t.getRow(r).setMinimumHeight(16);
  });
  pdfSign_(pd, '', true, 'bf.checked_by', true);
  blankFormTail_(pd);
  return g;
}

/** Trang hướng dẫn: hạng mục, tiêu chuẩn (Việt / Trung), cách kiểm tra, chu kỳ — khi mẫu có cách kiểm tra hoặc tiêu chuẩn tiếng Trung riêng */
function blankFormGuide_(pd, tpl, items) {
  var all = items.a.map(function (k, i) { return { no: String(i + 1), k: k }; })
    .concat(items.b.map(function (k, i) { return { no: 'B' + (i + 1), k: k }; }));
  var need = all.some(function (x) { return x.k.howVi || x.k.howZh || (x.k.stdZh && x.k.stdZh !== x.k.stdVi); });
  if (!need) return false;
  dossierBreak_(pd);
  pdfHeading_(pd, lab_('bf.guide_title'), 0, 11);
  pdfTable_(pd, ['#', lab_('rpt.col_item'), lab_('rpt.col_std'), lab_('bf.col_how'), lab_('rpt.me_cycle')], all.map(function (x) {
    var k = x.k;
    return [x.no, k.vi + (k.zh ? '\n' + k.zh : ''), k.std, k.howVi + (k.howZh && k.howZh !== k.howVi ? (k.howVi ? '\n' : '') + k.howZh : ''),
      lab_(k.cycle ? 'cycle.' + k.cycle : 'freq_each.' + tpl.frequency)];
  }), ['text', 'text', 'text', 'text', 'text']);
  return true;
}

/**
 * template.formPdf {template_id, ym?} — biểu mẫu trống của một mẫu (phiên bản đang dùng). Trả {file_name, mime_type, content_b64,
 * form_code, revision, pages: số trang biểu (mẫu theo ca: mỗi ca một trang), guide: có trang hướng dẫn}.
 */
function templateFormPdf_(ctx) {
  var p = ctx.req.payload || {};
  var tid = trimStr_(p.template_id);
  var tpl = tid ? findOne_('Templates', 'template_id', tid) : null;
  if (!tpl || tpl.archived_at) throw validationError_([fieldError_('template_id', 'NOT_FOUND')]);
  var ym = trimStr_(p.ym);
  if (ym && !/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw validationError_([fieldError_('ym', 'INVALID_VALUE')]);
  var items = blankFormItems_(tpl);
  if (!items.a.length && !items.b.length) throw validationError_([fieldError_('template_id', 'BF_EMPTY')]);
  var macs = blankFormMachines_(ctx, tid);
  var applies = macs.slice(0, BF_APPLY_MAX_).map(function (m) { return m.machine_code + ' ' + (m.name_vi || m.name_zh || ''); }).join(' · ') +
    (macs.length > BF_APPLY_MAX_ ? ' · +' + (macs.length - BF_APPLY_MAX_) : '');
  var shifts = [''];
  if (tpl.frequency === 'SHIFT') { shifts = tplShifts_(tpl); if (!shifts.length) shifts = ['']; }
  var shiftsAll = shiftsCfg_();
  var pd = pdfStart_({ wide: true, logo: null });
  pd.budgetMs = 30000;
  pdfTry_('margins', function () { pd.body.setMarginTop(BF_MARGIN_V_).setMarginBottom(BF_MARGIN_V_); });
  var logo = reportLogoBlob_();
  shifts.forEach(function (sh, i) {
    if (i) dossierBreak_(pd);
    var sc = sh ? shiftsAll.filter(function (x) { return String(x.no) === sh; })[0] : null;
    pd.t0 = Date.now();
    blankFormSheet_(pd, tpl, items, { logo: logo, ym: ym, shift: sh, applies: applies,
      shiftLine: sh ? lab_('rpt.shift', { N: sh }).split(' · ')[0] + (sc ? ' (' + sc.start + ' – ' + sc.end + ')' : '') : '' });
  });
  var guide = blankFormGuide_(pd, tpl, items);
  var bytes = pdfFinish_(pd);
  var tag = String(tpl.form_code || tpl.template_code || 'bieu').replace(/[\\/:*?"<>|\s]+/g, '-');
  return { file_name: 'BieuMau_' + tag + (ym ? '_' + ym : '') + '.pdf', mime_type: 'application/pdf', content_b64: b64_(bytes),
    form_code: trimStr_(tpl.form_code), revision: Number(tpl.revision) || 1, pages: shifts.length, guide: guide, machines: macs.length };
}

// ===== i18n/labels.json =====
/** Bản chép từ điển nhãn của app (5.3) cho email, Excel, lời báo */
var LABELS = {"rpt.title":["Phiếu kiểm tra thiết bị","设备点检表"],"rpt.machine":["Thiết bị","设备"],"rpt.area":["Khu vực","区域"],"rpt.month":["Tháng","月份"],"rpt.number":["Số","编号"],"rpt.form_code":["Mã biểu mẫu","表单编号"],"rpt.generated_at":["Lập lúc","编制时间"],"rpt.prepared_by":["Người lập","编制"],"rpt.approved_by":["Trưởng bộ phận","部门主管"],"rpt.sign_hint":["Ký, ghi rõ họ tên","签名"],"rpt.col_item":["Hạng mục","项目"],"rpt.col_std":["Tiêu chuẩn","标准"],"rpt.row_checker":["Người kiểm","点检人"],"rpt.row_confirm":["Trưởng BP xác nhận","主管确认"],"rpt.shift":["Ca {N}","{N}班"],"rpt.revision":["phiên bản {N}","第{N}版"],"rpt.tile_runs":["Lượt kiểm","点检次数"],"rpt.tile_rate":["Hoàn thành","完成率"],"rpt.tile_fail":["Không đạt","不合格"],"rpt.tile_warn":["Cần chú ý","需关注"],"rpt.legend":["Số = giá trị đo; ✓ Đạt; nền vàng = Cần chú ý; nền đỏ = Không đạt; – = bỏ sót; ô xám = ngày nghỉ; ô trống = chưa tới kỳ","数值=测量值；✓ 合格；黄底=需关注；红底=不合格；– =漏检；灰色=休息日；空白=未到期"],"rpt.checkers":["Người kiểm","点检人"],"ds.nav":["Hồ sơ tháng","月度记录"],"ds.print_title":["In hồ sơ tháng","打印月度记录"],"ds.print_hint":["Một tệp PDF cả tập: trang mục lục có ô ký, rồi mỗi thiết bị một phiếu như biểu giấy. In xong ký ngay, cất bìa hồ sơ.","整套一个PDF文件：目录页（含签字栏），之后每台设备一张与纸质表单相同的记录。打印后立即签字并归档。"],"ds.all_forms":["Tất cả biểu","全部表单"],"ds.with_utilities":["Kèm báo cáo điện nước tháng","附月度水电报告"],"ds.save_drive":["Lưu một bản vào Drive (thư mục HoSo)","在Drive保存一份（HoSo文件夹）"],"ds.preview":["{N} thiết bị · {M} biểu (ước tính trên máy)","{N}台设备 · {M}个表单（本机估算）"],"ds.preview_none":["Không có thiết bị nào có biểu theo bộ lọc này","此筛选条件下没有带表单的设备"],"ds.preview_note":["Máy chủ tính lại khi in: gồm cả máy có lượt kiểm trong tháng mà nay đã ngừng.","打印时由服务器重新计算：包括本月有点检记录但现已停用的设备。"],"ds.print_btn":["In hồ sơ tháng","打印月度记录"],"ds.starting":["Đang chuẩn bị…","正在准备…"],"ds.building":["Đang dựng mục {N}/{T}","正在生成第{N}/{T}项"],"ds.finishing":["Đang ghép tệp PDF, điền mục lục…","正在合成PDF、填写目录…"],"ds.keep_open":["Giữ app mở đến khi xong (mỗi thiết bị vài giây).","请保持应用打开直到完成（每台设备几秒钟）。"],"ds.cancelled":["Đã hủy in hồ sơ","已取消打印"],"ds.ready":["Hồ sơ {C} đã sẵn sàng","记录{C}已就绪"],"ds.ready_drive":["Hồ sơ {C} đã sẵn sàng — đã lưu một bản vào Drive","记录{C}已就绪——已在Drive保存一份"],"ds.history":["Hồ sơ đã in","已打印记录"],"ds.history_none":["Năm này chưa in hồ sơ nào (hoặc chưa lưu Drive)","本年尚未打印记录（或未保存到Drive）"],"ds.history_network":["Cần mạng để xem hồ sơ đã in","查看已打印记录需要网络"],"ds.year":["Năm","年份"],"ds.printed_at":["Ngày in","打印时间"],"ds.printed_by":["Người in","打印人"],"ds.scope":["Phạm vi","范围"],"ds.result":["Đã kiểm / phải kiểm","已检/应检"],"ds.n_items":["{N} mục","{N}项"],"ds.n_missed":["{N} kỳ thiếu","{N}个漏检"],"ds.n_open":["{N} chưa xử lý","{N}项未处理"],"ds.download":["Tải về","下载"],"ds.title":["Hồ sơ kiểm tra thiết bị","设备点检记录"],"ds.toc":["Mục lục","目录"],"ds.all":["Tất cả","全部"],"ds.n_sections":["Số mục","项数"],"ds.col_form":["Biểu","表单"],"ds.col_done":["Đã kiểm / phải kiểm","已检/应检"],"ds.col_missed":["Kỳ thiếu kiểm","漏检周期"],"ds.col_open":["Không đạt chưa xử lý","未处理异常"],"ds.excused":["{N} kỳ có lý do","{N}个周期有原因"],"ds.part":["Mục {N}/{T}","第{N}/{T}项"],"ds.util":["Báo cáo điện nước tháng","月度水电报告"],"ds.util_meters":["{N} đồng hồ","{N}个仪表"],"ds.util_missing":["{N} đồng hồ thiếu số","{N}个仪表缺读数"],"ds.util_bal":["{N} chênh lệch vượt ngưỡng","{N}项差异超限"],"ds.skip_util":["Không có số liệu trong tháng","本月无数据"],"ds.skip_tpl":["Không còn biểu nào trong tháng","本月已无点检表"],"ds.skip_other":["Không in được mục này","此项无法打印"],"ds.note":["Đã kiểm / phải kiểm: kỳ đã hết của mẫu còn dùng (ngày nghỉ theo lịch không tính). Kỳ thiếu kiểm: ngày (hoặc tuần W..) bỏ sót chưa có lý do. Mỗi mục sau là một phiếu theo biểu, có khối ký riêng.","已检/应检：在用模板已结束的周期（日历休息日不计）。漏检周期：未填写原因的漏检日期（或周 W..）。后附每项为一张按表单的记录，各有签字栏。"],"ds.sign_set":["Xác nhận cả tập hồ sơ","整套记录确认"],"rpt.symbols":["Ký hiệu","符号"],"rpt.abnormals":["Bất thường và xử lý","异常与处理"],"rpt.col_date":["Ngày","日期"],"rpt.col_value":["Kết quả","结果"],"rpt.col_note":["Ghi chú","备注"],"rpt.col_resolution":["Xử lý","处理"],"rpt.col_status":["Trạng thái","状态"],"rpt.no_abnormals":["Không có bất thường trong tháng","本月无异常"],"rpt.missed_reasons":["Lý do bỏ sót","漏检原因"],"rpt.col_reason":["Lý do","原因"],"rpt.col_by":["Người ghi","记录人"],"freq.SHIFT":["Mỗi ca","每班"],"freq.DAY":["Mỗi ngày","每日"],"freq.WEEK":["Mỗi tuần","每周"],"freq.MONTH":["Mỗi tháng","每月"],"abn_status.OPEN":["Chưa xử lý","未处理","red"],"abn_status.RESOLVED":["Đã xử lý","已处理","green"],"abn_status.CANCELLED":["Đã hủy","已取消","grey"],"field.no_records":["Chưa có dữ liệu","暂无数据"],"account.add_home":["Thêm app vào Màn hình chính: trong Safari bấm Chia sẻ → Thêm vào MH chính","将应用添加到主屏幕：在Safari中点击分享→添加到主屏幕"],"account.admin":["Quản trị","管理"],"account.api_version":["Phiên bản API","API版本"],"account.app_version":["Phiên bản app","应用版本"],"account.display_name":["Tên hiển thị","显示名称"],"account.expires":["Hết hạn","到期"],"account.guide":["Hướng dẫn","使用指南"],"account.info":["Thông tin","信息"],"account.issued":["Đăng nhập lúc","登录时间"],"account.last_seen":["Hoạt động gần nhất","最近活动"],"account.level":["Cấp","级别"],"account.profile":["Hồ sơ","个人资料"],"account.security":["Bảo mật","安全"],"account.server_version":["Phiên bản máy chủ","服务器版本"],"account.sessions":["Phiên đăng nhập","登录会话"],"account.sync":["Đồng bộ","同步"],"account.this_device":["Máy này","本机"],"adm.audit.after":["Sau","修改后"],"adm.audit.before":["Trước","修改前"],"adm.audit.from":["Từ ngày","从"],"adm.audit.more":["Còn nữa — thu hẹp bộ lọc để xem thêm","还有更多——请缩小筛选范围"],"adm.audit.to":["Đến ngày","至"],"adm.audit.user":["Người làm","操作人"],"adm.backup.docs":["Tài liệu","文件"],"adm.backup.last":["Lần sao lưu gần nhất","最近一次备份"],"adm.backup.no_manifest":["Không có manifest.json: lần chạy bị dừng giữa chừng, xem Lần thực thi trong Apps Script","缺少manifest.json：运行中途停止，请查看Apps Script执行记录"],"adm.backup.none":["Chưa có bản sao lưu","暂无备份"],"adm.backup.note":["Tự động hằng tuần ({D}, {H}:00), giữ {N} bản đã kiểm chứng. Khôi phục làm thủ công theo hướng dẫn","每周自动备份（{D} {H}:00），保留{N}份已校验备份。恢复需按指南手动操作"],"adm.backup.queued":["Đang chờ sao lưu, màn tự cập nhật…","等待备份中，页面自动刷新…"],"adm.backup.retry":["Chạy lại sau ghi đồng thời","因同时写入而重跑"],"adm.backup.rows":["Số dòng","行数"],"adm.backup.running":["Đang sao lưu (thường 1–3 phút), màn tự cập nhật…","正在备份（通常1–3分钟），页面自动刷新…"],"adm.status.base_mismatch":["Khác địa chỉ app đang dùng ({U})","与当前应用地址不同（{U}）"],"adm.status.checked_at":["Kiểm lúc {T}","检查于{T}"],"adm.status.default":["Mặc định","默认"],"adm.status.edit_setting":["Sửa cấu hình","修改设置"],"adm.status.ok":["Đạt","正常","green"],"adm.status.readonly":["Chỉ đọc","只读","grey"],"adm.status.settings":["Cấu hình","系统设置"],"adm.status.warn":["Cảnh báo","警告","amber"],"adm.user.add":["Thêm người dùng","新增用户"],"adm.user.code":["Mã nhân viên","员工编号"],"adm.user.confirm_reset":["Cấp PIN tạm mới? PIN cũ hết dùng, mọi phiên bị thu hồi","发放新的临时PIN？旧PIN失效，所有会话将被撤销"],"adm.user.confirm_revoke":["Thu hồi mọi phiên của người này? Họ phải đăng nhập lại","撤销该用户的所有会话？该用户需重新登录"],"adm.user.email":["Email (không bắt buộc)","邮箱（可选）"],"adm.user.hide_locked":["Ẩn tài khoản đã khóa","隐藏已锁定的账号"],"adm.user.last_login":["Đăng nhập cuối","最近登录"],"adm.user.owner_note":["Chủ hệ thống: chỉ chủ hệ thống thao tác được","系统所有者：仅系统所有者可操作"],"adm.user.pin_locked":["Đang khóa do nhập sai PIN","因输错PIN被锁定","amber"],"adm.user.role_note":["Đổi cấp hoặc vai trò làm mọi phiên của người này hết hiệu lực","修改级别或岗位后，该用户所有会话失效"],"adm.user.self_note":["Tài khoản của bạn: đổi PIN ở trang Tài khoản","这是您的账号：请在账户页修改PIN"],"adm.user.sessions":["Phiên đang mở","在线会话"],"adm.user.show_locked":["Hiện tài khoản đã khóa ({N})","显示已锁定的账号（{N}）"],"adm.user.temp_pin_lost":["Đã lưu, nhưng phản hồi bị mất trên đường nên PIN tạm không hiện lại được. Bấm Cấp PIN tạm ở dòng của người này để lấy PIN khác","已保存，但响应在途中丢失，临时PIN无法再次显示。请在该用户一行点击“发放临时PIN”重新获取"],"adm.user.temp_pin_once":["PIN tạm chỉ hiện một lần. Ghi lại và đưa tận tay người dùng; hạn {H} giờ, đăng nhập xong phải đổi PIN","临时PIN只显示一次。请记下并当面交给用户；有效期{H}小时，登录后必须修改PIN"],"adm.user.temp_pin_title":["PIN tạm","临时PIN"],"adm.user.temp_pin_until":["Hạn PIN tạm","临时PIN到期"],"adm.user.total":["{N} tài khoản","共{N}个账号"],"admin.audit":["Nhật ký thao tác","操作日志"],"admin.backup":["Sao lưu","备份"],"admin.report_logo":["Logo trên báo cáo","报表标志"],"admin.status":["Trạng thái hệ thống","系统状态"],"admin.users":["Người dùng và PIN tạm","用户与临时PIN"],"attempts_left":["Còn {N} lần thử","还可尝试 {N} 次"],"auth.checking_pin":["Đang kiểm tra PIN…","正在验证PIN…"],"auth.enter_now":["Vào ngay","直接进入"],"auth.expired_offline":["Phiên đã hết hạn: chỉ xem nháp và xuất dự phòng","会话已过期：只能查看草稿和导出备份"],"auth.hello":["Xin chào","你好"],"auth.loading_data":["Đang tải dữ liệu…","正在加载数据…"],"auth.loading_page":["Đang tải dữ liệu (phần {N})…","正在加载数据（第 {N} 部分）…"],"auth.logout_all_confirm":["Mọi phiên, kể cả máy đang dùng, sẽ hết hiệu lực. Dùng khi mất điện thoại.","所有会话（包括本机）将失效。用于手机丢失时。"],"auth.logout_has_drafts":["Còn {N} mục chưa gửi lên máy chủ. Chọn cách xử lý trước khi đăng xuất.","仍有 {N} 条未同步到服务器。退出前请选择处理方式。"],"auth.open_with_pin":["Mở bằng PIN","用PIN打开"],"auth.others_relogin":["Các thiết bị khác phải đăng nhập lại","其他设备需重新登录"],"auth.pin_skip_wait":["Không chờ mạng — mở bằng dữ liệu trên máy","不等网络 — 使用本机数据打开"],"auth.revoked":["Phiên đã bị thu hồi hoặc quyền đã thay đổi","会话已撤销或权限已变更"],"auth.seconds":["{N} giây","{N} 秒"],"auth.server_changed":["App đã chuyển sang máy chủ khác — đăng nhập lại. Nháp chưa gửi của máy chủ cũ nằm ở mục Nháp thế hệ dữ liệu cũ","应用已切换到其他服务器——请重新登录。旧服务器未发送的草稿在“旧数据草稿”中"],"auth.server_slow":["Máy chủ đang phản hồi chậm…","服务器响应较慢…"],"auth.session_warn":["Phiên sắp hết hạn — {D}","会话即将到期 — {D}"],"auth.step_connect":["Kết nối máy chủ","连接服务器"],"auth.step_data":["Cập nhật dữ liệu","更新数据"],"auth.step_open":["Mở trang chủ","打开首页"],"auth.temp_pin_stale":["PIN tạm này không còn dùng được (đã có PIN tạm mới hơn, hoặc quá hạn đổi PIN). Đăng nhập lại bằng PIN tạm mới nhất","此临时PIN已失效（已发放更新的临时PIN或超过修改时限）。请用最新的临时PIN重新登录"],"back":["Quay lại","返回"],"btn.back":["Quay lại","返回"],"btn.backup_now":["Sao lưu ngay","立即备份"],"btn.cancel":["Hủy","取消"],"btn.change_pin":["Đổi PIN","修改PIN"],"btn.close":["Đóng","关闭"],"btn.confirm":["Đúng","确认"],"btn.delete_draft":["Xóa nháp","删除草稿"],"btn.delete_drafts":["Xóa nháp","删除草稿"],"btn.edit":["Sửa","编辑"],"btn.export_backup":["Xuất dự phòng","导出备份"],"btn.filter":["Lọc","筛选"],"btn.keep_drafts":["Giữ nháp trên máy","保留本机草稿"],"btn.lock":["Khóa","锁定"],"btn.logout":["Đăng xuất","退出登录"],"btn.logout_all":["Đăng xuất mọi thiết bị","退出所有设备"],"btn.open":["Mở","打开"],"btn.relogin":["Đăng nhập lại","重新登录"],"btn.reset_pin":["Cấp PIN tạm","发放临时PIN"],"btn.retry":["Thử lại","重试"],"btn.revoke":["Thu hồi","撤销"],"btn.revoke_sessions":["Thu hồi phiên","撤销会话"],"btn.save":["Lưu","保存"],"btn.set_role":["Đổi cấp/vai trò","修改级别/岗位"],"btn.sync_now":["Đồng bộ ngay","立即同步"],"btn.unlock":["Mở khóa","解锁"],"btn.use_server":["Dùng bản máy chủ","采用服务器版本"],"cancel":["Hủy","取消"],"change_pin":["Đổi PIN","修改PIN"],"col.actions":["Thao tác","操作"],"col.status":["Trạng thái","状态"],"conflict.rebased":["Đã gửi lại thay đổi của bạn trên bản máy chủ mới nhất","已在服务器最新版本上重新发送您的修改"],"conflict.title":["Xử lý xung đột","处理冲突"],"conflict.use_server_confirm":["Bỏ thay đổi của bạn và dùng bản máy chủ? Có thể xuất dự phòng trước.","放弃您的修改并采用服务器版本？可先导出备份。"],"current_pin":["PIN hiện tại","当前PIN"],"draft.auto_delete":["Tự xóa sau {N} ngày","{N} 天后自动删除"],"draft.blocked_hint":["Mục trước của cùng lượt kiểm bị từ chối/xung đột; xử lý mục đó trước","同一点检的前一项被拒绝/冲突，请先处理该项"],"draft.created":["Tạo lúc","创建时间"],"draft.delete_all_confirm":["Xóa hẳn {N} nháp chưa gửi? Không lấy lại được.","确定删除 {N} 份未同步草稿？删除后无法恢复。"],"draft.delete_confirm":["Xóa hẳn nháp này? Không lấy lại được.","确定删除此草稿？删除后无法恢复。"],"draft.empty":["Không có mục nào","没有项目"],"draft.error_code":["Mã lỗi","错误代码"],"draft.old_epoch":["Nháp thế hệ dữ liệu cũ","旧数据草稿"],"draft.open_check":["Mở phiếu","打开点检表"],"draft.other_user":["Máy còn {N} nháp của người dùng khác","本机有 {N} 份其他用户的草稿"],"draft.photos":["{N} ảnh","{N} 张照片"],"draft.recent_sent":["Đã gửi lên máy chủ (7 ngày gần nhất)","已同步（最近7天）"],"draft.rejected":["Nháp bị từ chối","被拒草稿"],"draft.sent_at":["Gửi lúc","同步时间"],"draft.size":["Dung lượng","大小"],"draft.title":["Nháp chờ đồng bộ","待同步草稿"],"employee_code":["Mã nhân viên","员工编号"],"env_test":["THỬ","测试"],"err.client":["Lỗi trên máy","本机错误"],"err.local_storage":["Bộ nhớ trên máy đang lỗi hoặc đầy. Đóng hẳn app rồi mở lại; dữ liệu đã gửi vẫn còn trên máy chủ.","本机存储出错或已满。请完全关闭应用后重新打开；已发送的数据仍保存在服务器。"],"err.forbidden":["Không có quyền","无权限"],"err.not_found":["Không tìm thấy","未找到"],"err.reload_hint":["Nếu vừa có bản mới: bấm để tải lại toàn bộ app. Nháp chưa gửi vẫn giữ trên máy.","如刚更新版本：点击重新加载整个应用。未发送的草稿仍保留在本机。"],"err.reload_new":["Tải lại bản mới","重新加载最新版本"],"field.choose":["— Chọn —","— 请选择 —"],"field.invalid_date":["Ngày không hợp lệ","日期无效"],"field.name":["Tên","名称"],"field.number_ambiguous":["Đã hiểu là {A}. Nếu là số hàng nghìn, gõ liền không dấu (vd 12350)","已识别为 {A}；如为千位数，请连续输入（如 12350）"],"field.number_bad_sep":["Không dùng dấu chấm/phẩy để tách hàng nghìn; gõ 1234567","请勿使用千位分隔符，请输入 1234567"],"field.one_lang":["Chỉ cần nhập một thứ tiếng, máy chủ tự dịch bên kia","只需填写一种语言，服务器自动翻译另一种"],"field.reason":["Lý do","原因"],"field.reason_required":["Bắt buộc nhập lý do","必须填写原因"],"field.required":["Bắt buộc nhập","必填"],"forgot_pin":["Quên PIN","忘记PIN"],"forgot_pin_help":["Liên hệ quản trị để đặt lại PIN","请联系管理员重置密码"],"form.saved":["Đã lưu máy chủ","已同步"],"i18n.check_required":["Tick \"Đã kiểm tra bản dịch\" trước khi lưu","保存前请勾选\"已核对译文\""],"i18n.checked":["Đã kiểm tra bản dịch","已核对译文"],"i18n.lang_vi":["Tiếng Việt","越南语"],"i18n.lang_zh":["Tiếng Trung","中文"],"i18n.suggest":["Gợi ý dịch","翻译建议"],"i18n.suggest_need_one":["Nhập một bên rồi bấm Gợi ý dịch","先填写一种语言再点翻译建议"],"level.owner":["Chủ hệ thống","系统所有者"],"list.more":["Hiện thêm {N} (còn {R})","再显示{N}条（剩余{R}条）"],"locked":["Tạm khóa do nhập sai PIN nhiều lần, thử lại sau {N} phút","因多次输错PIN已暂时锁定，请 {N} 分钟后重试"],"login":["Đăng nhập","登录"],"logo.bad_type":["Chỉ nhận ảnh PNG hoặc JPEG","仅支持PNG或JPEG图片"],"logo.current":["Logo đang dùng","当前标志"],"logo.hint":["Nên dùng ảnh PNG nền trong suốt; app tự thu nhỏ còn tối đa 800 px trước khi gửi","建议使用透明背景PNG；应用发送前自动缩小至最长800像素"],"logo.none":["Chưa có logo — báo cáo in ra không có logo","尚未设置标志——报表不显示标志"],"logo.preview_note":["Xem trước ở cỡ đầu trang PDF","按PDF页眉大小预览"],"logo.remove":["Gỡ logo","移除标志"],"logo.remove_confirm":["Gỡ logo khỏi báo cáo? Báo cáo in sau đó sẽ không có logo.","从报表移除标志？之后打印的报表将不显示标志。"],"logo.removed":["Đã gỡ logo","已移除标志"],"logo.replace":["Đổi logo","更换标志"],"logo.saved":["Đã lưu logo — báo cáo in từ giờ có logo mới","标志已保存——此后打印的报表使用新标志"],"logo.upload":["Chọn ảnh logo","选择标志图片"],"logo.where":["Logo công ty hiện ở đầu mỗi trang PDF phiếu kiểm tra, trên bản xem trước và tệp Excel báo cáo","公司标志显示在点检表PDF每页页眉、报表预览及报表Excel中"],"manual_code":["Mở theo mã","按编号打开"],"menu.title":["Checksheet","点检表"],"nav.account":["Tài khoản","账户"],"nav.home":["Trang chủ","首页"],"nav.scan":["Quét","扫码"],"need_network":["Cần kết nối mạng","需要网络连接"],"network_error":["Không kết nối được máy chủ","无法连接服务器"],"new_pin":["PIN mới","新PIN"],"new_pin_again":["Nhập lại PIN mới","确认新PIN"],"no_reuse_pin":["Không dùng lại PIN của app khác","请勿重复使用其他应用的PIN"],"offline":["Ngoại tuyến","离线"],"offline_unlock":["Mở khóa ngoại tuyến","离线解锁"],"op_state.COMMITTED":["Đã lưu máy chủ","已同步","green"],"open_with_pin":["Mở bằng PIN","用PIN打开"],"pin6":["PIN 6 số","六位数字密码"],"pin_format":["PIN phải gồm đúng 6 chữ số","PIN必须为6位数字"],"pin_mismatch":["Hai lần nhập PIN mới không khớp","两次输入的新PIN不一致"],"qr_inactive":["Máy đã ngừng sử dụng bên M&E","该设备在M&E中已停用"],"safari_tab":["Đang chạy trong Safari: nháp có thể bị xóa sau 7 ngày không mở","在Safari中运行：7天未打开草稿可能被清除"],"save":["Lưu","保存"],"scan":["Quét QR máy","扫描设备二维码"],"scan_hint":["Đưa tem QR M&E dán trên máy vào khung, hoặc nhập mã máy (vd TB-0007)","将设备上的M&E二维码标签对准框内，或输入设备编号（如TB-0007）"],"server_url":["Địa chỉ máy chủ (/exec)","服务器地址 (/exec)"],"server_url_bad":["Link phải có dạng https://script.google.com/macros/s/…/exec","链接格式应为 https://script.google.com/macros/s/…/exec"],"server_url_missing":["Chưa có địa chỉ máy chủ","尚未设置服务器地址"],"shared_device":["Máy dùng chung","公用设备"],"show_pin":["Hiện PIN","显示PIN"],"sync.committed":["Đã lưu máy chủ","已同步"],"sync.committed_n":["Đã lưu máy chủ: {N} mục","已同步：{N} 条"],"sync.conflict":["Xung đột, cần xử lý","冲突，需处理"],"sync.dataset_reset":["Dữ liệu đã được đặt lại, cần tải lại","数据已重置，需重新加载"],"sync.done":["Đã đồng bộ","同步完成"],"sync.failed":["Lỗi gửi","同步失败"],"sync.last":["Lần đồng bộ cuối","上次同步"],"sync.maintenance":["Bảo trì","维护中"],"sync.need_network":["Cần kết nối mạng","需要网络连接"],"sync.incomplete":["Chưa tải đủ dữ liệu, thử lại sau","数据未下载完整，请稍后重试"],"sync.never":["Chưa đồng bộ","尚未同步"],"sync.offline":["Ngoại tuyến","离线"],"sync.online":["Trực tuyến","在线"],"sync.queued":["Chờ gửi","待同步"],"sync.queued_count":["{N} mục chờ gửi","待同步数据 {N} 条"],"sync.safari_tab":["Đang chạy trong Safari: nháp có thể bị xóa sau 7 ngày không mở","在Safari中运行：7天未打开草稿可能被清除"],"sys.maintenance":["Hệ thống đang bảo trì","系统维护中"],"sys.maintenance_over":["Hệ thống đã hết bảo trì","系统维护已结束"],"sys.maintenance_strip":["Hệ thống đang bảo trì — chỉ xem dữ liệu trên máy","系统维护中 — 仅可查看本机数据"],"sys.maintenance_unlock":["Hệ thống đang bảo trì (ví dụ đang Xóa sạch dữ liệu). Chỉ mở được dữ liệu đã có trên máy; bảo trì xong app tự kiểm tra lại.","系统维护中（例如正在清空数据）。仅可打开本机已有数据；维护结束后应用会自动重新检查。"],"tab.calendar":["Lịch","日程"],"tag.env_test":["THỬ","测试"],"tag.machine_translated":["dịch máy","机器翻译"],"tag.no_translation":["Chưa có bản dịch","暂无译文"],"temp_pin":["Bạn đang dùng PIN tạm, hãy đặt PIN mới","您正在使用临时PIN，请设置新PIN"],"unknown_result":["Chưa rõ kết quả, đang hỏi lại máy chủ","结果未知，正在向服务器确认"],"user_status.ACTIVE":["Đang hoạt động","正常","green"],"user_status.DISABLED":["Ngừng dùng","已停用","grey"],"user_status.MUST_CHANGE_PIN":["Phải đổi PIN","需修改PIN","amber"],"op_state.QUEUED":["Chờ gửi","待同步","amber"],"op_state.PREPARED":["Đang gửi","同步中","navy"],"op_state.SENDING":["Đang gửi","同步中","navy"],"op_state.FAILED":["Lỗi gửi","同步失败","red"],"op_state.REJECTED":["Bị từ chối","被拒","red"],"op_state.CONFLICT":["Xung đột","冲突","red"],"op_state.UNKNOWN":["Chưa rõ kết quả","结果未知","amber"],"op_state.UNKNOWN_RESULT":["Chưa rõ kết quả","结果未知","amber"],"user_status.LOCKED":["Tạm khóa","已锁定","red"],"backup_status.VERIFIED":["Đã kiểm chứng","已校验","green"],"backup_status.INCONSISTENT":["Không nhất quán","不一致","amber"],"backup_status.FAILED":["Thất bại","失败","red"],"backup_status.RUNNING":["Đang sao lưu","备份中","amber"],"op_state.BLOCKED":["Chờ mục trước","等待前项","amber"],"health.schema_version":["Phiên bản schema","架构版本"],"health.server_version":["Phiên bản máy chủ","服务器版本"],"health.dataset_epoch":["Thế hệ dữ liệu","数据批次"],"health.env":["Môi trường","环境"],"health.temp_props":["Khóa tạm còn sót trong Thuộc tính tập lệnh","脚本属性中残留的临时键"],"health.maintenance":["Bảo trì","维护模式"],"health.triggers":["Trigger đã cài","已安装触发器"],"health.trigger_minutes_24h":["Phút chạy trigger trong 24 giờ","24小时触发器运行分钟数"],"health.last_backup":["Sao lưu gần nhất","最近备份"],"health.mt_paused_until":["Tạm dừng dịch máy đến","机器翻译暂停至"],"health.login_paused_until":["Tạm dừng đăng nhập đến","登录暂停至"],"health.spreadsheet_cells":["Số ô bảng tính (giới hạn 5 triệu)","表格单元格数（上限500万）"],"brand.sub":["Kiểm tra hằng ngày","日常点检"],"nav.scan_qr":["Quét QR máy","扫码点检"],"nav.month":["Bảng tháng","月表"],"nav.pending":["Chờ xử lý","待处理"],"nav.machines":["Thiết bị","设备"],"nav.templates":["Mẫu checksheet","点检模板"],"nav.reports":["Báo cáo","报表"],"qr_foreign":["Mã này không phải tem thiết bị M&E","此码不是M&E设备标签"],"qr_unavailable":["Không tìm thấy máy này (hoặc không thuộc khu vực của bạn). Thử Đồng bộ ngay.","未找到该设备（或不属于您的区域）。请尝试立即同步。"],"level.1":["Tra cứu","查询"],"level.2":["Người kiểm","点检员"],"level.3":["Trưởng bộ phận","部门主管"],"level.4":["Quản trị","管理员"],"btn.delete":["Xóa","删除"],"form.fix_errors":["Kiểm tra lại các ô báo đỏ","请检查标红的项目"],"field.number_bad":["Nhập số, ví dụ 5,4","请输入数字，如5,4"],"account.scan_hint":["Quét tem QR M&E đang dán trên máy để mở đúng phiếu kiểm của máy đó","扫描设备上已贴的M&E二维码，直接打开该设备的点检表"],"account.areas":["Khu vực phụ trách","负责区域"],"account.work":["Công việc","工作"],"account.net_log":["Nhật ký kết nối","连接日志"],"account.net_log_hint":["60 lượt gọi máy chủ gần nhất của máy này. App chậm thì bấm Sao chép rồi gửi cho người hỗ trợ. «Máy chủ» nhanh mà «Cả chặng» lâu = mạng chậm hoặc tải nhiều dữ liệu.","本机最近60次服务器请求。应用变慢时点击复制并发送给技术支持。“服务器”快而“全程”慢 = 网络慢或数据量大。"],"account.net_empty":["Chưa có lượt gọi nào","暂无请求"],"account.net_copy":["Sao chép","复制"],"account.net_copied":["Đã sao chép nhật ký kết nối","已复制连接日志"],"account.net_at":["Lúc","时间"],"account.net_action":["Việc","操作"],"account.net_result":["Kết quả","结果"],"account.net_total":["Cả chặng (giây)","全程（秒）"],"account.net_server":["Máy chủ (giây)","服务器（秒）"],"account.net_kb":["KB","KB"],"action.check.submit":["Lượt kiểm","点检记录"],"action.doc.upload":["Ảnh kiểm tra","点检照片"],"conflict.help_run":["Lượt kiểm này đã được người khác sửa trên máy chủ trước khi bản của bạn gửi lên. Chọn giữ bản máy chủ (bỏ bản của bạn) hoặc gửi bản của bạn đè lên bản mới nhất.","该点检在您的版本上传前已被他人在服务器上修改。请选择保留服务器版本（放弃您的版本），或用您的版本覆盖最新版本。"],"conflict.mine_on_top":["Gửi bản của tôi lên bản mới nhất","用我的版本覆盖最新版本"],"weekday.1":["Thứ Hai","星期一"],"weekday.2":["Thứ Ba","星期二"],"weekday.3":["Thứ Tư","星期三"],"weekday.4":["Thứ Năm","星期四"],"weekday.5":["Thứ Sáu","星期五"],"weekday.6":["Thứ Bảy","星期六"],"weekday.7":["Chủ nhật","星期日"],"wd_short.1":["T2","一"],"wd_short.2":["T3","二"],"wd_short.3":["T4","三"],"wd_short.4":["T5","四"],"wd_short.5":["T6","五"],"wd_short.6":["T7","六"],"wd_short.7":["CN","日"],"shift.n":["Ca {N}","{N}班"],"shift.name1":["Ca 1","早班"],"shift.name2":["Ca 2","中班"],"shift.name3":["Ca 3","夜班"],"shift.name4":["Ca 4","四班"],"period.week":["Tuần {N}","第{N}周"],"period.month":["Tháng {M}","{M}月"],"freq_each.SHIFT":["Mỗi ca","每班"],"freq_each.DAY":["Mỗi ngày","每天"],"freq_each.WEEK":["Mỗi tuần","每周"],"freq_each.MONTH":["Mỗi tháng","每月"],"state.TODO":["Chưa kiểm","未检","grey"],"state.LOCAL":["Đã lưu trên máy","已存本机","navy"],"state.SENDFAIL":["Gửi lỗi","上传失败","red"],"state.PARTIAL":["Kiểm dở {N}/{M}","进行中 {N}/{M}","amber"],"state.FAIL":["Không đạt {N}","不合格 {N}","red"],"state.WARN":["Cần chú ý {N}","需关注 {N}","amber"],"state.DONE":["Đạt","合格","green"],"state.OFF_SHIFT":["Không kiểm ca này","本班不检","grey"],"state.MISSED":["Bỏ sót","漏检","grey"],"state.REASON":["Bỏ sót có lý do","漏检（已说明）","grey"],"state_short.DONE":["Đạt","合格"],"state_short.FAIL":["Không đạt","不合格"],"state_short.WARN":["Cần chú ý","需关注"],"res.OK":["✓ Đạt","合格"],"res.WARN":["! Cần chú ý","需关注"],"res.FAIL":["✕ Không đạt","不合格"],"res.EMPTY":["Chưa nhập","未填"],"res.PASS":["Đạt","合格"],"res.NOT_PASS":["Không đạt","不合格"],"grp.TEMP":["Nhiệt độ","温度"],"grp.PRESS":["Áp suất","压力"],"grp.ELEC":["Điện","电气"],"grp.MECH":["Cơ khí","机械"],"grp.LEVEL":["Mức, lưu lượng","液位/流量"],"grp.QUALITY":["Chất lượng nước, khí","水/气质量"],"grp.VISUAL":["Quan sát, vệ sinh","目视/清洁"],"grp.OTHER":["Khác","其他"],"input_type.NUMBER":["Số đo","数值"],"input_type.THREE_PHASE":["Dòng 3 pha (R/S/T)","三相 (R/S/T)"],"input_type.CHOICE":["Chọn mức","选择"],"input_type.PASS_FAIL":["Đạt / Không đạt","合格/不合格"],"input_type.TEXT":["Ghi chữ","文字"],"std_type.RANGE":["Trong khoảng (min – max)","范围（最小–最大）"],"std_type.MAX":["Không quá (≤ max)","不超过（≤ 最大）"],"std_type.MIN":["Không dưới (≥ min)","不低于（≥ 最小）"],"std_type.TOL":["Định mức ± %","额定值 ± %"],"std_type.NONE":["Chỉ ghi số (không có tiêu chuẩn)","仅记录（无标准）"],"home.today":["Hôm nay","今天"],"home.no_shift":["Ngoài giờ ca","非班次时间"],"home.left":["Còn {H} giờ {M} phút","剩余 {H} 小时 {M} 分"],"home.ring_unit":["phiếu","张"],"home.ring_aria":["Đã kiểm {N} trên {M} phiếu","已检 {N}/{M} 张"],"home.c_done":["Đã kiểm","已检"],"home.c_todo":["Chưa kiểm","未检"],"home.c_fail":["Không đạt","不合格"],"home.c_warn":["Cần chú ý","需关注"],"home.scan":["Quét QR máy để kiểm","扫码点检"],"home.pending_me":["Chờ bạn xử lý","待您处理"],"home.f_todo":["Chưa kiểm","未检"],"home.f_fail":["Không đạt","不合格"],"home.f_done":["Đã kiểm","已检"],"home.f_all":["Tất cả","全部"],"home.items_n":["{N} mục","{N}项"],"home.last":["Lần trước","上次"],"home.local_wait":["Đã lưu trên máy, chờ gửi","已存本机，待上传"],"home.checked_on":["kiểm ngày {D} (cả kỳ)","{D} 已检（本期）"],"home.draft_stuck":["Bản trên máy không gửi được — xem Nháp chờ gửi","本机记录上传失败 — 请查看待同步"],"home.left_n":["{N} phiếu chưa kiểm","{N}张未检"],"home.no_area":["Chưa có khu vực","未分区域"],"home.all_done":["Đã kiểm hết kỳ này. Tốt lắm!","本期已全部点检完成！"],"home.none_filter":["Không có mục nào","没有项目"],"home.no_assign":["Chưa có máy nào được gán mẫu checksheet trong khu vực của bạn. Báo Trưởng bộ phận.","您的区域内尚无设备分配点检模板，请联系部门主管。"],"home.no_assign_c3":["Chưa có máy nào được gán mẫu checksheet. Vào Thiết bị hoặc Mẫu checksheet để gán.","尚无设备分配点检模板。请到设备或点检模板中分配。"],"home.off_shift_n":["{N} phiếu không kiểm ca này (xem ở Tất cả)","{N}张本班不检（在“全部”中查看）"],"check.title":["Kiểm tra máy","设备点检"],"check.template":["Mẫu","模板"],"check.machine":["Máy","设备"],"check.change_period":["Đổi kỳ","更改周期"],"check.work_date":["Ngày làm việc","工作日"],"check.shift":["Ca","班次"],"check.period_hint":["Ghi bù được kỳ trong {N} ngày gần nhất (ca 3 qua nửa đêm tính vào ngày bắt đầu ca)","可补录最近{N}天内的周期（跨午夜的夜班计入开始日期）"],"check.no_period":["Mẫu này chưa có kỳ kiểm nào","该模板暂无点检周期"],"check.no_items":["Mẫu chưa có hạng mục","模板暂无项目"],"check.off_shift":["Giờ này không thuộc ca của mẫu — đang mở ca gần nhất của mẫu. Bấm Đổi kỳ để chọn ca khác.","当前时间不在该模板的班次内，已打开最近的班次。点击“更改周期”可选择其他班次。"],"check.queued_note":["Phiếu này đã lưu trên máy, chờ gửi lên máy chủ. Sửa và Lưu lại vẫn được.","此点检已存本机，待上传服务器。仍可修改后再次保存。"],"check.draft_stuck":["Bản lưu trên máy này bị máy chủ từ chối (có thể kỳ này đã được kiểm từ máy khác). Phiếu đang hiện bản máy chủ nếu có.","本机保存的记录被服务器拒绝（可能本期已在其他设备点检）。如服务器有记录则显示服务器版本。"],"check.draft_stuck_save":["Bấm Lưu để lưu lại thay bản cũ; không cần nữa thì xóa ở Nháp chờ gửi.","点保存以新记录替换旧记录；不需要时在待同步中删除。"],"check.draft_stuck_ro":["Không cần nữa thì xóa ở Nháp chờ gửi.","不需要时在待同步中删除。"],"check.editing":["Kỳ này đã có lượt kiểm — bạn đang sửa lượt đó","本周期已有点检记录，您正在修改该记录"],"check.ro_level":["Bạn chỉ có quyền xem","您只有查看权限"],"check.ro_locked":["Ngày này đã được Trưởng bộ phận xác nhận — không sửa được nữa","该日已由部门主管确认，不能再修改"],"check.unconfirm":["Bỏ xác nhận ngày","取消确认"],"check.unconfirm_q":["Bỏ xác nhận ngày {D} cho khu vực của máy này để kiểm bổ sung? Kiểm xong nhớ xác nhận lại ở Chờ xử lý.","取消 {D} 本区域的确认以补充点检？点检完请在待处理中重新确认。"],"check.unconfirm_reason":["Lý do bỏ xác nhận","取消确认原因"],"check.unconfirmed":["Đã bỏ xác nhận ngày {D} — kiểm được rồi","已取消 {D} 的确认，可以点检"],"check.ask_unconfirm":["Cần kiểm bổ sung: nhờ Trưởng bộ phận mở máy này, bấm Bỏ xác nhận ngày.","需补充点检：请部门主管打开本设备，点击取消确认。"],"check.ro_others":["Kỳ này người khác đã kiểm — chỉ xem (Trưởng bộ phận sửa được)","本周期已由他人点检，仅可查看（部门主管可修改）"],"check.ro_old":["Kỳ này đã quá hạn ghi bù","本周期已超过补录期限"],"check.ro_inactive":["Máy hoặc mẫu đã ngừng dùng — chỉ xem","设备或模板已停用，仅可查看"],"check.ro_future":["Kỳ này chưa bắt đầu — chưa kiểm được","该周期尚未开始，暂不能点检"],"chk.std":["Tiêu chuẩn","标准"],"chk.warn_at":["chú ý","关注"],"chk.own_std":["tiêu chuẩn riêng của máy","本机专用标准"],"chk.prev":["Lần trước","上次"],"chk.no_std":["Không có tiêu chuẩn — chỉ ghi số","无标准，仅记录"],"chk.measure":["Số đo","测量值"],"chk.phase":["Pha {P}","{P}相"],"chk.imb":["Lệch pha (app tự tính)","三相不平衡（自动计算）"],"chk.how":["Cách kiểm","方法"],"chk.note":["Ghi chú","备注"],"chk.note_required":["Ghi chú bắt buộc","必填备注"],"chk.add_note":["Ghi chú","备注"],"chk.photo":["Chụp ảnh","拍照"],"chk.photo_n":["{N} ảnh sẽ gửi khi lưu","{N}张照片将随保存上传"],"chk.photo_max":["Tối đa {N} ảnh mỗi mục","每项最多{N}张照片"],"chk.photo_fail":["Không đọc được ảnh","无法读取照片"],"chk.photos_saved":["{N} ảnh đã lưu","已存{N}张照片"],"chk.tell_c3":["Lưu xong sẽ báo Trưởng bộ phận","保存后通知部门主管"],"chk.bad_number":["Nhập số, ví dụ 5,4","请输入数字，如5,4"],"chk.below":["Thấp hơn tiêu chuẩn {D} {U}","低于标准 {D} {U}"],"chk.above":["Cao hơn tiêu chuẩn {D} {U}","高于标准 {D} {U}"],"chk.near":["Gần giới hạn, theo dõi thêm","接近极限，请关注"],"chk.phase_out":["Có pha ngoài tiêu chuẩn (lệch {P} %)","有相超出标准（不平衡 {P} %）"],"chk.imb_high":["Lệch pha {P} % vượt tiêu chuẩn","三相不平衡 {P} % 超出标准"],"chk.filled":["Đã nhập","已填"],"chk.filled_n":["Đã nhập {N}/{M}","已填 {N}/{M}"],"chk.fail_n":["{N} Không đạt","{N}项不合格"],"chk.warn_n":["{N} Cần chú ý","{N}项需关注"],"chk.left_n":["Còn {N} mục bắt buộc chưa nhập — vẫn lưu được, nhớ kiểm nốt","还有{N}个必填项未填，可先保存，请记得补齐"],"chk.optional":["Không bắt buộc","非必填"],"chk.photo_remind":["Mẫu yêu cầu chụp ảnh khi Không đạt — bấm Chụp ảnh","模板要求不合格时拍照——请点击“拍照”"],"chk.overall_note":["Ghi chú chung","总体备注"],"chk.offline_ok":["Mất mạng vẫn lưu trên máy, có mạng tự gửi","离线也可保存，联网后自动上传"],"chk.need_note":["Mục Không đạt phải ghi chú","不合格项必须填写备注"],"chk.nothing":["Chưa nhập mục nào","尚未填写任何项目"],"chk.saved":["Đã lưu","已保存"],"chk.saved_fail":["Đã lưu — đã báo Trưởng bộ phận các mục Không đạt","已保存，不合格项已通知部门主管"],"month.prev":["Tháng trước","上月"],"month.next":["Tháng sau","下月"],"month.no_machine":["Chưa có máy nào trong khu vực của bạn","您的区域内暂无设备"],"month.no_data":["Tháng này máy chưa có mẫu checksheet hoặc lượt kiểm","本月该设备暂无点检模板或记录"],"month.need_network":["Tháng này không còn trên máy — cần mạng để xem","本月数据不在本机，需联网查看"],"month.from_server":["Dữ liệu tháng cũ lấy từ máy chủ","旧月份数据来自服务器"],"month.missed":["Bỏ sót","漏检"],"month.no_abn":["Không có mục Không đạt","无不合格项"],"month.day_none":["Ngày này không có kỳ kiểm","该日无点检周期"],"month.open_run":["Mở lượt kiểm","打开点检"],"month.backfill":["Kiểm bù","补检"],"month.trend_none":["Chưa có số đo để vẽ","暂无可绘制的数值"],"month.trend_aria":["Biểu đồ {N} số đo trong tháng","本月{N}个测量值的趋势图"],"month.trend_tap":["Chạm vào một điểm để xem số đo","点击数据点查看测量值"],"month.trend_pick":["Bấm vào một dòng số đo trong bảng để xem biểu đồ của hạng mục đó","点击表中的数值行查看该项目的趋势图"],"month.trend_max_phase":["vẽ pha lớn nhất","显示最大相"],"pend.count":["{N} việc chờ xử lý","{N}项待处理"],"pend.n_abn":["{N} mục Không đạt chưa xử lý","{N}项不合格未处理"],"pend.n_missed":["{N} kỳ máy bỏ sót","{N}个漏检周期"],"pend.n_days":["{N} ngày chưa xác nhận","{N}天未确认"],"pend.tab_abn":["Không đạt","不合格"],"pend.tab_missed":["Bỏ sót","漏检"],"pend.tab_days":["Xác nhận ngày","日确认"],"pend.areas":["Khu vực phụ trách","负责区域"],"pend.all_areas":["Mọi khu vực","全部区域"],"pend.value":["Giá trị","数值"],"pend.resolve":["Đã xử lý","已处理"],"pend.resolution":["Cách xử lý","处理方法"],"pend.resolved":["Đã đánh dấu Đã xử lý","已标记为已处理"],"pend.one_lang":["Nhập một thứ tiếng, máy chủ tự dịch thứ tiếng kia","输入一种语言即可，服务器自动翻译"],"pend.write_reason":["Ghi lý do","填写原因"],"pend.reason_exists":["Kỳ này đã có người ghi lý do","该周期已有人填写原因"],"pend.reason":["Lý do bỏ sót","漏检原因"],"pend.confirm_day":["Xác nhận ngày","确认该日"],"pend.confirm_hint":["Xác nhận ngày = Trưởng bộ phận đã xem kết quả kiểm của ngày đó. Sau khi xác nhận, lượt kiểm ngày đó khóa sửa.","确认该日 = 部门主管已查看当日点检结果。确认后当日点检记录不可再修改。"],"pend.confirm_q":["Xác nhận kết quả kiểm ngày {D}?","确认 {D} 的点检结果？"],"pend.confirm_unchecked":["Còn {N} máy chưa kiểm hôm nay. Xác nhận xong sẽ không kiểm được nữa (trừ khi bỏ xác nhận).","今天还有 {N} 台设备未点检。确认后将无法再点检（除非取消确认）。"],"pend.confirm_lock":["Cần nhập lại PIN. Lượt kiểm của ngày này sẽ khóa sửa.","需重新输入PIN。该日点检记录将不可修改。"],"pend.confirmed":["Đã xác nhận ngày {D}","已确认 {D}"],"pend.day_missed":["Ngày này còn {N} kỳ bỏ sót chưa có lý do","该日还有{N}个漏检周期未说明原因"],"pend.partial_n":["{N} lượt kiểm dở","{N}次未完成"],"pend.none_abn":["Không có mục Không đạt nào chờ xử lý","没有待处理的不合格项"],"pend.none_missed":["Không có máy bỏ sót","没有漏检"],"pend.none_days":["Không có ngày nào chờ xác nhận","没有待确认的日期"],"mac.detail":["Thiết bị","设备"],"mac.search":["Tìm mã, tên máy","搜索设备编号、名称"],"mac.all_areas":["Mọi khu vực","全部区域"],"mac.only_assigned":["Đã gán mẫu","已分配模板"],"mac.only_unassigned":["Chưa gán mẫu","未分配模板"],"mac.only_all":["Tất cả đang dùng","全部在用"],"mac.only_inactive":["Đã ngừng dùng","已停用"],"mac.sync_me":["Cập nhật từ M&E","从M&E更新"],"mac.sync_done":["Đã cập nhật: thêm {A}, sửa {U}, ngừng {D}","已更新：新增{A}，修改{U}，停用{D}"],"mac.mass_title":["Danh sách M&E thiếu nhiều máy","M&E 清单缺少大量设备"],"mac.mass_body":["M&E trả về thiếu {N}/{T} máy và {A}/{B} khu vực đang dùng. Chưa ngừng máy nào.","M&E 返回的清单缺少 {N}/{T} 台在用设备、{A}/{B} 个在用区域。尚未停用任何设备。"],"mac.mass_hint":["Thường là M&E đang đọc lỗi: bấm Hủy, mở app M&E xem danh sách thiết bị rồi thử lại sau. Chỉ chọn Vẫn cập nhật khi các máy đó thật sự đã bỏ khỏi M&E — chúng sẽ ngừng kiểm.","通常是 M&E 读取异常：请点取消，打开 M&E 查看设备清单后再试。仅当这些设备确实已从 M&E 删除时才选择仍然更新——它们将停止点检。"],"mac.mass_go":["Vẫn cập nhật","仍然更新"],"mac.sync_unchanged":["Danh sách thiết bị không đổi","设备清单无变化"],"mac.me_last":["Lấy từ M&E lần cuối","最近从M&E获取"],"mac.me_not_linked":["Chưa kết nối M&E (Quản trị → Kết nối M&E)","尚未连接M&E（管理 → 连接M&E）"],"mac.me_hint":["Thiết bị chỉ sửa ở app M&E; app này tự cập nhật mỗi giờ","设备只在M&E中修改，本应用每小时自动更新"],"mac.count":["{N} máy","{N}台"],"mac.none":["Chưa có thiết bị — kết nối M&E để lấy danh sách","暂无设备，请连接M&E获取清单"],"mac.code":["Mã máy","设备编号"],"mac.name":["Tên máy","设备名称"],"mac.model":["Model","型号"],"mac.category":["Loại","类别"],"mac.me_status":["Trạng thái bên M&E","M&E中的状态"],"mac.templates":["Mẫu checksheet đang kiểm","在用点检模板"],"mac.no_tpl":["Chưa gán mẫu","未分配模板"],"mac.no_tpl_c3":["Máy chưa gán mẫu checksheet nào — bấm Gán mẫu","该设备尚未分配点检模板，请点击“分配模板”"],"mac.inactive":["Ngừng dùng","已停用"],"mac.from_me":["Thông tin lấy từ M&E lúc {T}","信息于 {T} 从M&E获取"],"mac.check_now":["Kiểm ngay","立即点检"],"mac.own_std":["Tiêu chuẩn riêng","专用标准"],"mac.own_std_n":["{N} tiêu chuẩn riêng","{N}项专用标准"],"mac.off_n":["{N} mục máy không có","{N}项本机没有"],"mac.unassign":["Ngừng gán","取消分配"],"mac.unassign_q":["Ngừng kiểm máy này theo mẫu “{T}”? Lượt kiểm cũ vẫn giữ.","停止按模板“{T}”点检该设备？已有记录保留。"],"mac.assign":["Gán mẫu","分配模板"],"mac.assign_none":["Không còn mẫu nào để gán","没有可分配的模板"],"mac.pick_template":["Chọn mẫu checksheet","选择点检模板"],"mac.stopped":["Đã ngừng gán","已取消分配"],"ov.hint":["Chỉ đặt cho máy khác tiêu chuẩn chung của mẫu (vd máy cũ). Bỏ tích = dùng tiêu chuẩn của mẫu. Mục \"nếu có\" mà máy này không có: tích \"Máy này không có\" để bỏ khỏi phiếu kiểm của máy.","仅在本机与模板通用标准不同时设置（如旧设备）。不勾选 = 使用模板标准。本机没有的“如有”项目：勾选“本机没有”即从本机点检表中取消。"],"ov.own":["Dùng tiêu chuẩn riêng","使用专用标准"],"ov.off":["Máy này không có","本机没有"],"ov.template_std":["Tiêu chuẩn của mẫu","模板标准"],"ov.no_numeric":["Mẫu này không có hạng mục số đo hay mục \"nếu có\"","该模板没有数值项目或“如有”项目"],"tpl.new":["Mẫu mới","新建模板"],"tpl.edit":["Sửa mẫu","编辑模板"],"tpl.library":["Thư viện hạng mục","项目库"],"tpl.code":["Mã mẫu","模板编号"],"tpl.name":["Tên mẫu","模板名称"],"tpl.frequency":["Tần suất kiểm","点检频率"],"tpl.shifts":["Kiểm vào các ca","点检班次"],"tpl.note":["Ghi chú của mẫu","模板备注"],"tpl.items":["Hạng mục kiểm","点检项目"],"tpl.machines":["Số máy","设备数"],"tpl.revision":["Phiên bản","版本"],"tpl.machines_n":["{N} máy","{N}台"],"tpl.archived":["Ngừng dùng","已停用","grey"],"tpl.show_archived":["Hiện {N} mẫu ngừng dùng","显示{N}个停用模板"],"tpl.hide_archived":["Ẩn mẫu ngừng dùng","隐藏停用模板"],"tpl.list_hint":["Một mẫu dùng cho nhiều máy cùng loại. Tiêu chuẩn khác cho từng máy đặt ở màn Thiết bị → Tiêu chuẩn riêng.","一个模板可用于多台同类设备。单台设备的不同标准请在设备 → 专用标准中设置。"],"tpl.none":["Chưa có mẫu checksheet — bấm Mẫu mới","暂无点检模板，请点击“新建模板”"],"tpl.revision_hint":["Sửa hạng mục hoặc tiêu chuẩn sẽ tạo phiên bản mới; lượt kiểm cũ giữ tiêu chuẩn lúc kiểm.","修改项目或标准将生成新版本；旧点检记录保留当时的标准。"],"tpl.add_from_lib":["Thêm từ thư viện","从项目库添加"],"tpl.add_blank":["Hạng mục trống","空白项目"],"tpl.add_selected":["Thêm các mục đã chọn","添加所选项目"],"tpl.lib_hint":["Tiêu chuẩn trong thư viện chỉ là ví dụ — sửa theo tài liệu nhà sản xuất của máy","项目库中的标准仅为示例，请按设备制造商资料修改"],"tpl.no_items":["Chưa có hạng mục — thêm từ thư viện hoặc hạng mục trống","暂无项目，请从项目库添加或添加空白项目"],"tpl.shifts_required":["Chọn ít nhất một ca","请至少选择一个班次"],"tpl.items_required":["Mẫu cần ít nhất một hạng mục (tối đa 60)","模板至少需要一个项目（最多60个）"],"tpl.saved_rev":["Đã lưu — phiên bản {N}","已保存，第{N}版"],"tpl.assigned":["Máy đang dùng mẫu này","使用该模板的设备"],"tpl.assigned_none":["Chưa gán cho máy nào","尚未分配给任何设备"],"tpl.assign":["Gán cho máy","分配给设备"],"tpl.assigned_n":["Đã gán cho {N} máy","已分配给{N}台设备"],"tpl.assign_none_left":["Không còn máy nào để gán","没有可分配的设备"],"tpl.archive":["Ngừng dùng mẫu","停用模板"],"tpl.unarchive":["Dùng lại mẫu","重新启用模板"],"tpl.archive_q":["Ngừng dùng mẫu này? Các máy đã gán sẽ không phải kiểm theo mẫu này nữa; lượt kiểm cũ vẫn giữ.","停用该模板？已分配的设备将不再按此模板点检；已有记录保留。"],"tpl.unarchive_q":["Dùng lại mẫu này?","重新启用该模板？"],"tpl.archive_hint":["Ngừng dùng: máy không phải kiểm theo mẫu nữa, lịch sử kiểm vẫn giữ. Xóa hẳn: xóa mẫu cùng mọi lượt kiểm của mẫu (mẫu đã có lượt kiểm chỉ chủ hệ thống xóa được).","停用：设备不再按此模板点检，点检历史保留。彻底删除：删除模板及其全部点检记录（已有点检记录的模板只有系统所有者可以删除）。"],"ie.new_item":["Hạng mục mới","新项目"],"ie.up":["Lên","上移"],"ie.down":["Xuống","下移"],"ie.name_vi":["Tên (tiếng Việt)","名称（越南语）"],"ie.name_zh":["Tên (tiếng Trung)","名称（中文）"],"ie.group":["Nhóm","分组"],"ie.input_type":["Kiểu nhập","填写方式"],"ie.unit":["Đơn vị","单位"],"ie.std_type":["Kiểu tiêu chuẩn","标准类型"],"ie.std_min":["Nhỏ nhất (min)","最小值"],"ie.std_max":["Lớn nhất (max)","最大值"],"ie.std_nominal":["Định mức","额定值"],"ie.std_tol_pct":["Sai lệch cho phép (%)","允许偏差（%）"],"ie.warn_lo":["Cần chú ý khi ≤","≤ 时需关注"],"ie.warn_hi":["Cần chú ý khi ≥","≥ 时需关注"],"ie.imb_max":["Lệch pha tối đa (%)","最大三相不平衡（%）"],"ie.imb_warn":["Cần chú ý khi lệch ≥ (%)","不平衡 ≥ 时需关注（%）"],"ie.choices":["Các mức để chọn (mức nào Đạt / Cần chú ý / Không đạt)","可选等级（合格/需关注/不合格）"],"ie.choice_add":["Thêm mức","添加等级"],"ie.std_text_vi":["Tiêu chuẩn bằng chữ (Việt)","文字标准（越南语）"],"ie.std_text_zh":["Tiêu chuẩn bằng chữ (Trung)","文字标准（中文）"],"ie.how_vi":["Cách kiểm (Việt)","点检方法（越南语）"],"ie.how_zh":["Cách kiểm (Trung)","点检方法（中文）"],"ie.required":["Bắt buộc nhập","必填"],"ie.photo_on_fail":["Nhắc chụp ảnh khi Không đạt","不合格时提醒拍照"],"lib.new":["Hạng mục mới","新建项目"],"lib.edit":["Sửa hạng mục","编辑项目"],"lib.hint":["Thư viện dùng khi tạo mẫu. Sửa thư viện không đổi các mẫu đã tạo.","项目库用于创建模板。修改项目库不影响已建模板。"],"lib.builtin":["có sẵn","内置"],"lib.active":["Đang dùng","启用"],"rp.all_templates":["Mọi mẫu","全部模板"],"rp.pdf":["Tải PDF","下载PDF"],"rp.excel":["Tải Excel","下载Excel"],"rp.pdf_ready":["PDF đã sẵn sàng · {C}","PDF已生成 · {C}"],"rp.excel_ready":["Excel đã sẵn sàng","Excel已生成"],"rp.open_file":["Mở / lưu tệp","打开/保存文件"],"rp.no_logo":["Chưa có logo công ty trên báo cáo.","报表尚未设置公司标志。"],"rp.date":["Ngày","日期"],"rp.missed_reasons":["Kỳ bỏ sót và lý do","漏检及原因"],"admin.shifts":["Giờ ca","班次时间"],"admin.me_link":["Kết nối M&E","连接M&E"],"admin.sample":["Dữ liệu mẫu","示例数据"],"adm.user.level_hint":["Người kiểm: nhập checksheet · Trưởng bộ phận: xử lý Không đạt, xác nhận ngày, sửa mẫu · Quản trị: người dùng, cấu hình","点检员：填写点检 · 部门主管：处理不合格、确认、编辑模板 · 管理员：用户、配置"],"adm.user.areas_hint":["Không chọn khu vực nào = phụ trách mọi khu vực","不选择区域 = 负责全部区域"],"adm.user.no_areas":["Chưa có khu vực (lấy từ M&E)","暂无区域（来自M&E）"],"adm.user.levels_note":["Mỗi người chỉ thấy máy trong khu vực phụ trách","每人只能看到负责区域内的设备"],"adm.audit.all":["Mọi thao tác","全部操作"],"audit_grp.check":["Lượt kiểm","点检"],"audit_grp.abnormal":["Xử lý Không đạt","不合格处理"],"audit_grp.missed":["Lý do bỏ sót","漏检原因"],"audit_grp.day":["Xác nhận ngày","日确认"],"audit_grp.template":["Mẫu checksheet","点检模板"],"audit_grp.library":["Thư viện hạng mục","项目库"],"audit_grp.assignment":["Gán mẫu cho máy","模板分配"],"audit_grp.machine":["Cập nhật thiết bị","设备更新"],"audit_grp.user":["Người dùng","用户"],"audit_grp.settings":["Cấu hình","配置"],"audit_grp.me":["Kết nối M&E","M&E连接"],"audit_grp.report":["Logo báo cáo","报表标志"],"audit_grp.backup":["Sao lưu","备份"],"health.me_link":["Kết nối M&E (lấy thiết bị mỗi giờ)","M&E连接（每小时获取设备）"],"health.iso_feed":["Cửa đọc cho app ISO (ngày có hồ sơ)","ISO应用读取接口（有记录的日期）"],"health.me_pm":["Lịch bảo dưỡng M&E (đọc gần nhất)","M&E保养计划（最近读取）"],"health.year_prep":["Chuẩn bị năm (ngày lễ/Tết, lịch bảo dưỡng)","年度准备（节假日/春节、保养计划）"],"yp.title":["Chuẩn bị năm {Y}","准备{Y}年"],"yp.hint":["Ngày lễ/Tết và lịch bảo dưỡng nhập cho từng năm. Từ tháng 11 app nhắc chuẩn bị năm sau.","节假日/春节和保养计划需按年录入。每年11月起应用提醒准备下一年。"],"yp.off_missing":["Chưa có ngày lễ/Tết năm {Y}","{Y}年尚未设置节假日/春节"],"yp.off_missing_why":["Ngày nghỉ chưa nhập sẽ thành bỏ sót ở các biểu nghỉ theo lịch.","未录入的休息日在按日历休息的表单中将计为漏检。"],"yp.tet_missing":["Năm {Y} chưa đánh dấu nghỉ Tết","{Y}年尚未标记春节休假"],"yp.pm_missing":["{N} biểu có bảo dưỡng chưa có lịch năm {Y}: {L}","{N}个含保养的表单尚无{Y}年计划：{L}"],"yp.pm_missing_why":["Chưa có lịch thì phiếu không hiện việc bảo dưỡng. Nhập ở Mẫu checksheet → mở biểu → Lịch của từng việc, hoặc gửi Word Kế hoạch bảo trì năm {Y} để nạp.","没有计划，点检单就不会显示保养工作。可在点检表模板 → 打开表单 → 各项的计划中录入，或发送{Y}年保养计划Word文件导入。"],"yp.ok_year":["{Y}: {N} ngày lễ/Tết · lịch bảo dưỡng {A}/{B} biểu","{Y}年：{N}天节假日 · 保养计划 {A}/{B} 个表单"],"yp.health_note":["Quản trị → Lịch ngày nghỉ; Mẫu checksheet → mở biểu → Lịch của từng việc bảo dưỡng","管理 → 休息日日历；点检表模板 → 打开表单 → 各保养项的计划"],"yp.go_off":["Mở Lịch ngày nghỉ","打开休息日日历"],"yp.go_tpl":["Mở Mẫu checksheet","打开点检表模板"],"yp.ask_admin":["Quản trị nhập ngày nghỉ (Tài khoản → Quản trị → Lịch ngày nghỉ).","由管理员录入休息日（账户 → 管理 → 休息日日历）。"],"pend.n_year":["Chuẩn bị năm {Y}: {N} việc","准备{Y}年：{N}项"],"health.machines":["Thiết bị đang dùng / tổng","在用设备/总数"],"health.report_logo":["Logo trên báo cáo","报表标志"],"health.app_base_url":["Địa chỉ app","应用地址"],"shf.hint":["Ngày làm việc bắt đầu lúc vào Ca 1. Ca qua nửa đêm (vd 22:00 – 06:00) tính vào ngày bắt đầu ca.","工作日从第1班开始计算。跨午夜的班次（如22:00–06:00）计入开始日期。"],"shf.start":["Bắt đầu","开始"],"shf.end":["Kết thúc","结束"],"shf.add":["Thêm ca","添加班次"],"shf.invalid":["Giờ ca không hợp lệ (giờ bắt đầu và kết thúc phải khác nhau)","班次时间无效（开始与结束时间须不同）"],"shf.note":["Đổi giờ ca không đổi các lượt kiểm đã lưu; mẫu theo ca chọn lại ca nếu bớt ca.","修改班次不影响已保存的点检；减少班次时请重新选择模板班次。"],"melink.state":["Trạng thái kết nối","连接状态"],"melink.linked":["Đã kết nối","已连接","green"],"melink.not_linked":["Chưa kết nối","未连接","amber"],"melink.url":["Link /exec của máy chủ M&E","M&E服务器 /exec 链接"],"melink.key":["Mã kết nối (tạo bên M&E)","连接码（在M&E中生成）"],"melink.how_often":["Checksheet tự lấy danh sách thiết bị và khu vực từ M&E mỗi giờ (chỉ đọc, không sửa gì bên M&E).","点检表每小时自动从M&E获取设备与区域清单（只读，不修改M&E）。"],"melink.set":["Kết nối với M&E","连接M&E"],"melink.change":["Đổi kết nối","更改连接"],"melink.step1":["Mở trình soạn Apps Script của máy chủ M&E (cùng THỬ hoặc cùng THẬT), chạy hàm adminCreateFeedKey, chép mã kết nối trong Nhật ký thực thi.","打开M&E服务器的Apps Script编辑器（测试对测试、正式对正式），运行 adminCreateFeedKey，复制执行日志中的连接码。"],"melink.step2":["Chép link /exec của máy chủ M&E (link đang dán trong app M&E).","复制M&E服务器的 /exec 链接（即M&E应用中使用的链接）。"],"melink.step3":["Dán cả hai vào đây rồi bấm Lưu và lấy danh sách — app thử lấy danh sách thiết bị trước khi lưu.","将两者粘贴到此处并点击“保存并获取清单”，应用会先尝试获取设备清单再保存。"],"melink.test_save":["Lưu và lấy danh sách","保存并获取清单"],"melink.url_bad":["Link phải có dạng https://script.google.com/macros/s/…/exec","链接格式须为 https://script.google.com/macros/s/…/exec"],"melink.key_bad":["Mã kết nối quá ngắn — chép đủ cả dòng","连接码太短，请完整复制"],"melink.ok":["Đã kết nối M&E — {N} thiết bị","已连接M&E，共{N}台设备"],"sample.what":["Tạo 3 khu vực, 5 máy, 3 mẫu checksheet (theo ca, ngày, tuần), gán mẫu và 3 tài khoản mẫu để thử app.","创建3个区域、5台设备、3个点检模板（每班、每天、每周）、模板分配及3个示例账户，用于试用。"],"sample.note":["Chỉ có ở máy chủ THỬ. Khi đã kết nối M&E, lần cập nhật sau sẽ ngừng các máy mẫu không có bên M&E.","仅测试服务器可用。连接M&E后，下次更新会停用M&E中不存在的示例设备。"],"sample.run":["Tạo dữ liệu mẫu","创建示例数据"],"sample.done":["Đã tạo {M} máy, {T} mẫu checksheet","已创建{M}台设备、{T}个点检模板"],"sample.already":["Đã có dữ liệu mẫu","示例数据已存在"],"sample.pins":["PIN tạm của tài khoản mẫu (đổi khi đăng nhập lần đầu, chỉ hiện một lần):","示例账户临时PIN（首次登录时修改，仅显示一次）："],"ie.collapse":["Thu gọn","收起"],"auth.reauth":["Nhập lại PIN để tiếp tục","请重新输入PIN以继续"],"melink.fail_title":["Không lấy được danh sách thiết bị từ M&E","无法从M&E获取设备清单"],"melink.reason":["Mã lỗi","错误代码"],"melink.fail_forbidden":["M&E từ chối. Thường do: (1) mã kết nối sai hoặc thiếu ký tự — chạy lại adminCreateFeedKey bên M&E và chép đủ; hoặc (2) máy chủ M&E chưa chạy bản mới 1.0.0-d4.12 — bên M&E dán Code.gs mới, Lưu, rồi Triển khai → Quản lý các bản triển khai → bút chì → Phiên bản mới → Triển khai.","M&E拒绝。通常原因：(1) 连接码错误或不完整——在M&E重新运行 adminCreateFeedKey 并完整复制；或 (2) M&E服务器尚未运行新版本 1.0.0-d4.12——在M&E粘贴新 Code.gs，保存，然后 部署 → 管理部署 → 编辑 → 新版本 → 部署。"],"melink.fail_url":["Link không trả lời đúng: kiểm tra đây là link /exec của máy chủ M&E (Triển khai → Quản lý các bản triển khai → URL ứng dụng web) và web app M&E cho phép Bất kỳ ai truy cập.","链接响应不正确：请确认这是M&E服务器的 /exec 链接（部署 → 管理部署 → 网页应用URL），且M&E网页应用允许任何人访问。"],"melink.fail_perm":["Máy chủ Checksheet chưa được cấp quyền kết nối ra ngoài: trong dự án CS_MayChu_THU chọn hàm adminSyncMachinesNow → Chạy → cho phép quyền, rồi thử lại.","点检表服务器尚未获得外部连接权限：在 CS_MayChu_THU 项目中选择 adminSyncMachinesNow → 运行 → 授权，然后重试。"],"melink.fail_other":["Lỗi khác — chụp màn hình gửi Claude (che mã kết nối).","其他错误——截图发给Claude（遮住连接码）。"],"nav.today":["Kiểm tra","点检"],"today.title":["Kiểm tra hôm nay","今日点检"],"tile.today":["Kiểm tra hôm nay","今日点检"],"tile.month":["Bảng tháng","月表"],"tile.pending":["Chờ xử lý","待处理"],"tile.machines":["Thiết bị","设备"],"tile.templates":["Mẫu checksheet","点检模板"],"tile.library":["Thư viện hạng mục","项目库"],"tile.reports":["Báo cáo","报表"],"tile.drafts":["Nháp chờ gửi","待同步"],"home.week":["Tuần này","本周"],"home.wk_plan":["Số phiếu phải kiểm","应检张数"],"home.wk_left":["còn {N}","剩{N}"],"home.all_done_short":["Đã kiểm hết","已全部点检"],"home.fail_n":["{N} Không đạt","{N}项不合格"],"home.none_pending":["Không có việc chờ","无待办"],"home.none_drafts":["Không có nháp","无草稿"],"home.today_table":["Phiếu kỳ này","本期点检表"],"home.col_period":["Kỳ","周期"],"tpl.count":["{N} mẫu","{N}个模板"],"tile.history":["Lịch sử kiểm","点检记录"],"hist.title":["Lịch sử kiểm","点检记录"],"hist.n7":["{N} lượt / 7 ngày","7天{N}次"],"hist.checked_at":["Lúc kiểm","点检时间"],"hist.fail_items":["Mục Không đạt","不合格项"],"hist.partial":["Kiểm dở","未完成"],"hist.search":["Tìm mã, tên máy, người kiểm","搜索设备编号、名称、点检人"],"hist.window":["Lượt kiểm từ {D} (cũ hơn xem ở Bảng tháng / Báo cáo)","自 {D} 起的点检（更早请看月表/报表）"],"hist.queued_n":["{N} lượt đang chờ gửi (xem Nháp chờ gửi)","{N}次待上传（见待同步）"],"hist.none":["Chưa có lượt kiểm nào","暂无点检记录"],"melink.url_self":["Đây là link của chính Checksheet — cần dán link /exec của máy chủ M&E (link đang dùng trong app M&E)","这是点检表自己的链接——请粘贴M&E服务器的 /exec 链接（M&E应用中使用的链接）"],"mac.saving":["Đang lưu…","保存中…"],"mac.assigned_ok":["Đã gán mẫu “{T}”","已分配模板“{T}”"],"tpl.assigning":["Đang gán cho {N} máy…","正在分配给{N}台设备…"],"tpl.form_code":["Mã biểu mẫu ISO","ISO表单编号"],"tpl.form_code_hint":["In trên PDF và Excel Bảng tháng, vd. BM-CĐ-07-02. Biểu mới để trống thì app tự cấp mã KB tiếp theo","打印在月度点检表PDF及Excel上，例如BM-CĐ-07-02。新表单留空时自动分配下一个KB编号"],"tpl.iso_btn":["Tạo bộ mẫu theo biểu ISO","按ISO表单创建模板"],"tpl.iso_title":["Bộ mẫu theo biểu ISO cơ điện","机电ISO表单模板"],"tpl.iso_hint":["Mẫu soạn sẵn từ bộ biểu BM-CĐ của công ty, mang mã biểu in trên PDF. Tạo xong mẫu chưa gán máy: mở từng mẫu → Gán cho máy. Ô tiêu chuẩn \"……\" trên biểu để Không đặt — đặt theo nhà sản xuất ở mẫu hoặc tiêu chuẩn riêng theo máy.","根据公司BM-CĐ表单预制的模板，带有打印在PDF上的表单编号。创建后尚未分配设备：逐个打开模板→分配给设备。表单上\"……\"的标准设为不设定——请按厂家要求在模板或设备专用标准中设置。"],"tpl.iso_all":["Chọn tất cả mẫu chưa tạo ({N})","全选未创建的模板（{N}）"],"tpl.iso_exists":["Đã tạo · {C}","已创建·{C}"],"tpl.iso_create":["Tạo các mẫu đã chọn","创建所选模板"],"tpl.iso_created":["Đã tạo {N} mẫu — mở từng mẫu để gán máy","已创建{N}个模板——请逐个打开分配设备"],"tpl.iso_none_left":["Đã tạo đủ các mẫu ISO","ISO模板已全部创建"],"tpl.iso_migrate":["Máy chủ chưa chạy migrateSchema sau khi dán mã mới — Quản trị chạy migrateSchema trong Apps Script rồi thử lại","服务器粘贴新代码后尚未运行migrateSchema——请管理员在Apps Script中运行migrateSchema后重试"],"tpl.daily_btn":["Tạo bộ mẫu hằng ngày","创建每日点检模板"],"tpl.daily_title":["Bộ mẫu kiểm tra hằng ngày (7 loại máy)","每日点检模板（7类设备）"],"tpl.daily_hint":["Mẫu soạn sẵn cho máy phát điện, phòng điện, máy nén khí, máy sấy lạnh, máy sấy hấp thụ, chiller và bơm chiller; kiểm theo ngày (đổi sang theo ca ở Sửa mẫu). Có sẵn số tiêu chuẩn đề xuất — vượt là báo đỏ; sửa ở mẫu hoặc ở Tiêu chuẩn riêng của từng máy. Mục phụ thuộc nhãn máy (dòng định mức, áp suất thiết kế, áp suất môi chất) hiện \"Chưa đặt tiêu chuẩn\" tới khi đặt ở Tiêu chuẩn riêng. Mục \"nếu có\" máy không có: bỏ ở Tiêu chuẩn riêng. Tạo xong mẫu chưa gán máy.","为发电机、配电室、空压机、冷冻式干燥机、吸附式干燥机、冷水机组及冷水系统水泵预制的模板；按日点检（可在编辑模板中改为按班）。已带建议标准值——超出即显示红色；可在模板或各设备的专用标准中修改。取决于设备铭牌的项目（额定电流、设计压力、冷媒压力）显示“尚未设定标准”，直至在专用标准中设定。本机没有的“如有”项目：在专用标准中取消。创建后尚未分配设备。"],"tpl.daily_none_left":["Đã tạo đủ các mẫu hằng ngày","每日点检模板已全部创建"],"tpl.preset_old_server":["Máy chủ chưa có bộ mẫu này — dán Code.gs mới và tạo Phiên bản mới rồi thử lại","服务器尚无此模板集——请粘贴新的Code.gs并创建新版本后重试"],"tpl.preset_updatable":["{N} mục có số đề xuất mới","{N}项有新的建议值"],"tpl.preset_update_hint":["{N} mẫu đã tạo có tiêu chuẩn đề xuất mới. Cập nhật chỉ điền mục còn Không đặt / ngưỡng Cần chú ý còn trống, không đè số đã sửa; mẫu lên phiên bản mới, máy đã gán và tiêu chuẩn riêng giữ nguyên.","{N}个已创建的模板有新的建议标准。更新只填写仍为不设定的项目/空白的需关注阈值，不覆盖已修改的数值；模板升级为新版本，已分配设备及专用标准保持不变。"],"tpl.preset_update":["Cập nhật tiêu chuẩn đề xuất ({N} mẫu)","更新建议标准（{N}个模板）"],"tpl.preset_updated":["Đã cập nhật {N} mẫu (phiên bản mới)","已更新{N}个模板（新版本）"],"ie.need_std":["Mỗi máy phải đặt số (theo nhãn máy) — màn kiểm báo \"Chưa đặt tiêu chuẩn\"","每台设备须设定数值（按铭牌）——点检画面提示“尚未设定标准”"],"ov.need_std":["Chưa đặt — cần đặt cho máy này","未设定——需为本机设定"],"chk.need_std":["Chưa đặt tiêu chuẩn","尚未设定标准"],"mac.need_std_n":["{N} mục chưa đặt tiêu chuẩn — bấm Tiêu chuẩn riêng","{N}项尚未设定标准——请点“专用标准”"],"tpl.purge":["Xóa hẳn mẫu","彻底删除模板"],"tpl.purge_many":["Xóa hẳn mẫu…","彻底删除模板…"],"tpl.purge_pick_hint":["Chọn các mẫu muốn xóa hẳn. Bước sau app cho xem số lượt kiểm sẽ bị xóa theo rồi mới hỏi xác nhận.","选择要彻底删除的模板。下一步会先显示将一并删除的点检记录数量，再请您确认。"],"tpl.purge_search":["Tìm mã, tên mẫu","搜索编号、模板名称"],"tpl.purge_next":["Tiếp","下一步"],"tpl.purge_plain":["Xóa hẳn {N} mẫu cùng hạng mục và phần gán máy. Mẫu chưa có lượt kiểm nào. Không hoàn tác được.","彻底删除 {N} 个模板及其项目和设备分配。这些模板尚无点检记录。无法撤销。"],"tpl.purge_hist":["Sẽ xóa luôn {R} lượt kiểm, {A} bất thường, {M} lý do bỏ sót và {P} ảnh của các mẫu này (ảnh trên Drive vào thùng rác). Không hoàn tác được.","将一并删除这些模板的 {R} 条点检记录、{A} 条异常、{M} 条漏检原因和 {P} 张照片（云端硬盘照片移到回收站）。无法撤销。"],"tpl.purge_owner_only":["Mẫu đã có lượt kiểm chỉ chủ hệ thống xóa hẳn được. Bỏ chọn các mẫu đó hoặc nhờ chủ hệ thống.","已有点检记录的模板只有系统所有者可以彻底删除。请取消选择这些模板或请系统所有者操作。"],"tpl.purge_need_owner":["Chỉ chủ hệ thống","仅系统所有者"],"tpl.purge_counts":["Hạng mục {I} · Gán máy {G} · Lượt kiểm {R} · Bất thường {A} · Lý do bỏ sót {M} · Ảnh {P}","项目 {I} · 分配设备 {G} · 点检记录 {R} · 异常 {A} · 漏检原因 {M} · 照片 {P}"],"tpl.purge_span":["Dữ liệu kiểm từ {F} đến {T}","点检数据 {F} 至 {T}"],"tpl.purge_open":["{N} bất thường chưa xử lý","{N} 条异常未处理"],"tpl.purge_backup_last":["Lần sao lưu gần nhất: {T}","最近一次备份：{T}"],"tpl.purge_backup_none":["Chưa có bản sao lưu nào.","尚无备份。"],"tpl.purge_backup_hint":["Nên sao lưu trước: bấm Mở Sao lưu → Sao lưu ngay, đợi báo Đã kiểm chứng rồi quay lại xóa.","建议先备份：点“打开备份”→“立即备份”，等显示“已验证”后再回来删除。"],"tpl.purge_backup_open":["Mở Sao lưu","打开备份"],"tpl.purge_type":["Gõ chữ XÓA để xác nhận","输入 XÓA 以确认"],"tpl.purge_do":["Xóa hẳn {N} mẫu","彻底删除 {N} 个模板"],"tpl.purging":["Đang xóa {N} mẫu…","正在删除 {N} 个模板…"],"tpl.purged":["Đã xóa hẳn {N} mẫu","已彻底删除 {N} 个模板"],"tpl.purge_changed":["Vừa có thêm lượt kiểm của mẫu này. Xem lại số đếm rồi xác nhận lại.","该模板刚有新的点检记录。请重新查看数量后再确认。"],"field.number_confirm":["Số có dấu phân cách dễ nhầm: bấm Đúng dưới ô để xác nhận","数字含易混淆的分隔符：请点击输入框下方的“确认”"],"nav.meters":["Điện nước","水电"],"tile.meters":["Điện nước","水电"],"action.reading.create":["Chỉ số đồng hồ","表计读数"],"action.photo_meter":["Ảnh đồng hồ","表计照片"],"audit_grp.meter":["Đồng hồ","计量表"],"audit_grp.reading":["Chỉ số đồng hồ","表计读数"],"utility_type.ELECTRICITY":["Điện","电"],"utility_type.WATER":["Nước","水"],"meter_kind.ELECTRICITY":["Đồng hồ điện","电表"],"meter_kind.WATER":["Đồng hồ nước","水表"],"utility_status.OK":["Đủ dữ liệu","数据完整","green"],"utility_status.MISSING_READING":["Thiếu số đo","缺少读数","red"],"utility_status.BASELINE":["Mốc gốc","基准读数","amber"],"utility_status.NEEDS_REVIEW":["Cần xem lại","需核查","amber"],"utility_status.OPEN_PERIOD":["Kỳ chưa kết thúc","本期未结束","navy"],"utility_status.NO_READING":["Chưa có chỉ số","暂无读数","grey"],"missing_side.OPENING":["thiếu số đầu kỳ","缺期初读数"],"missing_side.CLOSING":["thiếu số cuối kỳ","缺期末读数"],"missing_side.BOTH":["thiếu cả hai số","缺期初和期末读数"],"reading_status.VALID":["Hợp lệ","有效","green"],"reading_status.NEEDS_REVIEW":["Cần xem lại","需核查","amber"],"reading_status.VOID":["Đã hủy","已作废","grey"],"reading_kind.REGULAR":["Đọc thường","常规读数"],"reading_kind.SEGMENT_OPENING":["Mốc gốc","基准读数"],"reading_kind.SEGMENT_CLOSING":["Số chốt giai đoạn","阶段结束读数"],"reading_kind.EVENT_OPENING":["Số mở giai đoạn","阶段起始读数"],"ut_due.FIRST":["Chưa đọc lần nào","尚未抄表","amber"],"ut_due.DUE":["Cần đọc","待抄表","amber"],"ut_due.DONE":["Đã đọc","已抄表","green"],"ut_due.MISSED":["Quá giờ chốt","已过结算时间","red"],"ut_due.IDLE":["Ngoài giờ ca","非班次时间","grey"],"ut.meters":["Đồng hồ điện nước","水电表"],"ut.meter":["Đồng hồ","计量表"],"ut.meter_new":["Thêm đồng hồ","新增计量表"],"ut.meter_edit":["Sửa đồng hồ","编辑计量表"],"ut.meter_added":["Đã thêm đồng hồ {C}","已新增计量表 {C}"],"ut.meter_name":["Tên đồng hồ","表计名称"],"ut.meter_code":["Mã đồng hồ","表号"],"ut.code_hint":["Để trống: máy chủ tự cấp mã (DH-0001…)","留空：系统自动分配编号（DH-0001…）"],"ut.area_hint":["Chỉ người phụ trách khu vực này thấy và đọc đồng hồ","仅负责该区域的人员可查看及抄表"],"ut.parent_meter":["Đồng hồ tổng","总表"],"ut.parent_hidden":["Đồng hồ tổng ở khu vực khác (giữ nguyên)","总表在其他区域（保持不变）"],"ut.parent_hint":["Chọn nếu đồng hồ này là nhánh của một đồng hồ tổng cùng loại","如此表为同类总表的分表，请选择总表"],"ut.no_parent":["Không có (đồng hồ độc lập)","无（独立表）"],"ut.children":["Đồng hồ nhánh","分表"],"ut.read_freq":["Tần suất đọc","抄表频率"],"ut.freq_hint":["Đọc mỗi ngày / tuần / tháng: đọc sau 00:00 đầu ngày / Thứ Hai / ngày 1. Mỗi ca: mỗi ca đọc một lần","每天/每周/每月：在当天/周一/1日 00:00 后抄表。每班：每班抄一次"],"ut.multiplier":["Hệ số nhân","倍率"],"ut.multiplier_hint":["Biến dòng, vd CT 200/5 → 40; không có thì để 1","电流互感器倍率，如 CT 200/5 → 40；无则填 1"],"ut.multiplier_event_hint":["Đồng hồ đã có chỉ số: đổi hệ số bằng nút Thay / đặt lại / đổi hệ số trên trang đồng hồ","该表已有读数：请在表计页面用“换表 / 归零 / 变更倍率”按钮变更倍率"],"ut.serial":["Số serial","序列号"],"ut.position":["Vị trí đặt","安装位置"],"ut.note":["Ghi chú","备注"],"ut.note_ph":["Ghi chú (nếu có)","备注（如有）"],"ut.type_fixed":["Loại đồng hồ không đổi được sau khi thêm","新增后不可更改表计类型"],"ut.opening_create":["Chỉ số ban đầu","初始读数"],"ut.opening_reading":["Chỉ số trên đồng hồ","表上读数"],"ut.opening_at":["Đọc lúc","读取时间"],"ut.opening_hint":["Bỏ trống: lần đọc đầu tiên là mốc gốc","留空：首次读数即为基准"],"ut.stop":["Ngừng dùng","停用"],"ut.stop_q":["Ngừng dùng đồng hồ {C}? Lịch sử chỉ số vẫn giữ.","停用计量表 {C}？读数记录仍保留。"],"ut.resume":["Dùng lại","恢复使用"],"ut.resume_q":["Dùng lại đồng hồ {C}?","恢复使用计量表 {C}？"],"ut.inactive":["Ngừng dùng","停用","grey"],"ut.inactive_banner":["Đồng hồ đã ngừng dùng: không nhập chỉ số mới","该表已停用：不能录入新读数"],"ut.nothing_changed":["Chưa thay đổi gì","没有修改"],"ut.search_ph":["Tìm mã, tên đồng hồ, serial, vị trí","搜索表号、名称、序列号、位置"],"ut.show_active":["Đang dùng","使用中"],"ut.show_due":["Cần đọc","待抄表"],"ut.show_inactive":["Ngừng dùng","已停用"],"ut.show_all":["Tất cả","全部"],"ut.count":["{N} đồng hồ","{N} 只表"],"ut.due_n":["{N} cần đọc","{N} 只待抄"],"ut.none":["Chưa có đồng hồ nào ở khu vực bạn phụ trách","您负责的区域暂无计量表"],"ut.none_c3":["Chưa có đồng hồ. Thêm đồng hồ điện, nước rồi in tem QR dán lên đồng hồ","暂无计量表。请新增电表、水表，再打印二维码标签贴在表上"],"ut.col.code":["Mã","编号"],"ut.col.meter":["Đồng hồ","计量表"],"ut.col.type":["Loại","类型"],"ut.col.period":["Kỳ","期间"],"ut.col.use":["Tiêu thụ","用量"],"ut.read":["Ghi chỉ số","录入读数"],"ut.last_reading":["Lần đọc gần nhất","最近读数"],"ut.prev_reading":["Chỉ số trước","上次读数"],"ut.new_reading":["Chỉ số mới","本次读数"],"ut.no_reading":["Chưa có chỉ số","暂无读数"],"ut.local":["Chờ gửi","待同步"],"ut.first_note":["Lần đọc đầu là mốc gốc, chưa có tiêu thụ","首次读数为基准，暂无用量"],"ut.idle_note":["Ngoài giờ ca: đọc ở ca sau","非班次时间：请在下一班抄表"],"ut.due_before":["Đọc trước {T}","请于 {T} 前抄表"],"ut.due_shift":["Ca {S} · đọc trước {T}","第{S}班 · 请于 {T} 前抄表"],"ut.missed_note":["Không có lần đọc từ {A} đến trước {B} — kỳ này thiếu số; mốc kế tiếp {D}","{A} 至 {B} 前无读数——本期缺数；下一时点 {D}"],"ut.done_next":["Đã đọc mốc này · mốc kế tiếp {D}","本时点已抄 · 下一时点 {D}"],"ut.done_shift":["Đã đọc ca này","本班已抄"],"ut.reading_use":["Chỉ số và tiêu thụ","读数及用量"],"ut.use_between":["Tiêu thụ giữa hai lần đọc","两次读数之间用量"],"ut.use_temp":["Tiêu thụ tạm (so với số trước)","暂计用量（与上次相比）"],"ut.periods_DAY":["Các ngày gần đây","最近几天"],"ut.periods_WEEK":["Các tuần gần đây","最近几周"],"ut.periods_MONTH":["Các tháng gần đây","最近几个月"],"ut.periods_offline":["Tiêu thụ theo kỳ cần mạng","分期用量需联网"],"ut.loading":["Đang lấy số liệu từ máy chủ…","正在从服务器获取数据…"],"ut.pv.opening":["Số đầu kỳ","期初读数"],"ut.pv.closing":["Số cuối kỳ","期末读数"],"ut.await_opening":["chưa đọc số đầu kỳ · hạn {T}","尚未抄录期初读数 · 截止 {T}"],"ut.window_note":["Số chốt kỳ: lần đọc hợp lệ đầu tiên trong {W} giờ sau mốc 00:00","结算读数：00:00 时点后 {W} 小时内的首次有效读数"],"mr.title":["Báo cáo điện nước tháng","水电月报"],"mr.screen":["Báo cáo điện nước","水电报表"],"mr.btn":["Báo cáo","报表"],"mr.all_types":["Điện và nước","电和水"],"mr.no_meter_yet":["Chưa có đồng hồ điện nước nào trong khu vực của bạn","您负责的区域内还没有水电表"],"mr.need_network":["Báo cáo điện nước do máy chủ tính — cần có mạng để xem","水电报表由服务器计算——需要联网才能查看"],"mr.no_data":["Không có đồng hồ nào có số liệu trong tháng và bộ lọc này","该月份及筛选条件下没有任何有数据的计量表"],"rpt.period":["Kỳ","期间"],"chart.avg":["TB ngày","日均"],"chart.future":["Chưa tới","未到"],"chart.partial":["Thiếu số một phần","部分缺数"],"chart.open":["Chưa chốt","未结算"],"chart.none_day":["Chưa đủ số liệu","数据不足"],"chart.key_hollow":["Thiếu một phần","部分缺失"],"chart.key_none":["Chưa đủ số liệu","数据不足"],"chart.table_view":["Bảng số liệu","数据表"],"chart.no_data":["Dấu tròn: ngày chưa đủ số liệu để tính","圆点：该日数据不足，无法计算"],"ut.chart_hollow":["Cột rỗng: thiếu số của một số đồng hồ hoặc chưa chốt","空心柱：部分计量表缺数或尚未结算"],"mr.nav":["Điện nước","水电"],"mr.nav_machines":["Thiết bị","设备"],"mr.day_open":["Chỉ số đầu ngày","日初读数"],"mr.day_use":["Tiêu thụ","用量"],"mr.day_total":["Tổng","合计"],"mr.col.opening":["Số đầu kỳ","期初读数"],"mr.col.closing":["Số cuối kỳ","期末读数"],"mr.no_meters":["Không có đồng hồ","无计量表"],"mr.month_use":["Tiêu thụ tháng","本月用量"],"mr.no_valid":["Chưa đủ số liệu","数据不足"],"mr.partial_n":["thiếu số {N}/{M} đồng hồ","{N}/{M} 只表缺数"],"mr.meters_n":["{N} đồng hồ","{N} 只表"],"mr.daily_avg":["Trung bình ngày","日均用量"],"mr.daily_max":["Ngày cao nhất","最高日用量"],"mr.daily_ok":["Số ngày đủ số","数据完整天数"],"mr.prev_month":["Tháng trước","上月"],"mr.all_areas":["Mọi khu vực","全部区域"],"mr.all_meters":["Mọi đồng hồ","全部计量表"],"mr.by_day":["Tiêu thụ theo ngày","每日用量"],"mr.meters_detail":["Chi tiết đồng hồ","计量表明细"],"mr.chart_elec":["Điện tiêu thụ theo ngày","每日用电量"],"mr.chart_water":["Nước tiêu thụ theo ngày","每日用水量"],"mr.note.rule":["Tiêu thụ = (số cuối kỳ − số đầu kỳ) × hệ số, cộng theo giai đoạn khi thay/đặt lại đồng hồ; thiếu số đo thì không tính, không ghi 0","用量 =（期末读数 − 期初读数）× 倍率，换表/归零时按阶段累加；缺少读数则不计算、不记为0"],"mr.note.daily":["Tiêu thụ ngày D = lần đọc đầu tiên ngày D+1 − lần đọc đầu tiên ngày D; — = thiếu số đo; … = chưa chốt","D日用量 = D+1日首次读数 − D日首次读数；— = 缺少读数；… = 尚未结算"],"mr.note.partial_day":["* = trong ngày có đồng hồ thiếu số, tổng chỉ cộng đồng hồ đủ số","* = 当日部分计量表缺数，合计仅含数据完整的表"],"ut.est_label":["Số ước lượng (ngày nghỉ không đọc đồng hồ)","估算读数（休息日未抄表）"],"ut.est_hint":["Chọn đúng ngày nghỉ ở ô Lúc đọc (vd Chủ nhật 07:00). Hôm đó có số đọc thật thì app dùng số thật.","请在“读表时间”选择该休息日（如周日 07:00）。当天如有实际读数，以实际读数为准。"],"ut.est_suggest":["Gợi ý chia đều theo giờ: {V}","按小时平均分摊建议值：{V}"],"ut.est_use":["Dùng số này","使用此数"],"ut.est_need_time":["Số ước lượng: chọn ngày giờ của ngày nghỉ ở ô Lúc đọc","估算读数：请在“读表时间”选择休息日的日期时间"],"ut.est_badge":["Ước lượng","估算"],"ut.est_overruled":["Trái với số ước lượng đã ghi: số đọc thật này được dùng, số ước lượng chuyển thành Cần xem lại","与已录入的估算读数不符：以本次实际读数为准，估算读数转为“需核查”"],"ut.est_saved":["Đã lưu số ước lượng","已保存估算读数"],"mr.est_days":["Ngày có số ước lượng","含估算读数的天数"],"mr.est_days_note":["đánh dấu ≈ trong bảng","表中以 ≈ 标示"],"mr.note.est":["≈ = có số ước lượng (ngày nghỉ không đọc đồng hồ, số tự nhập)","≈ = 含估算读数（休息日未抄表，人工估算）"],"ut.x.estimated":["Ước lượng","估算"],"mr.note.total":["Tổng chỉ cộng đồng hồ không có đồng hồ tổng trong báo cáo (không cộng tổng với nhánh); ↳ = đồng hồ nhánh","合计仅含报表中无上级总表的计量表（总表与分表不重复相加）；↳ = 分表"],"my.title":["Báo cáo điện nước năm","水电年报"],"my.view_month":["Theo tháng","按月"],"my.view_year":["Theo năm","按年"],"my.year":["Năm","年份"],"my.year_n":["Năm {Y}","{Y}年"],"my.prev":["Năm trước","上一年"],"my.next":["Năm sau","下一年"],"my.year_use":["Tiêu thụ năm","全年用量"],"my.months_ok":["{N}/{M} tháng đủ số","{N}/{M} 个月数据完整"],"my.month_avg":["Trung bình tháng","月均用量"],"my.month_max":["Tháng cao nhất","最高月用量"],"my.est_months":["Tháng có số ước lượng","含估算读数的月份"],"my.prev_year":["Năm trước","上年"],"my.change":["So với cùng kỳ năm trước","同比"],"my.change_note":["so {N} tháng cùng đủ số","按 {N} 个双方数据完整的月份比较"],"my.by_month":["Tiêu thụ theo tháng","每月用量"],"my.chart_elec":["Điện tiêu thụ theo tháng","每月用电量"],"my.chart_water":["Nước tiêu thụ theo tháng","每月用水量"],"my.whole_year":["Cả năm","全年"],"my.bal_monthly":["Cân bằng tổng – nhánh theo tháng","总表与分表月度平衡"],"my.through":["{A}–{B}","{A}–{B}"],"my.month_n":["Tháng {M}","{M}月"],"my.avg":["TB tháng","月均"],"my.no_data":["Không có đồng hồ nào có số liệu trong năm và bộ lọc này","该年份及筛选条件下没有任何有数据的计量表"],"my.not_started":["Năm chưa xong tháng nào — chưa có kỳ cả năm","本年尚无已结束的月份——暂无全年期间"],"my.note.rule":["Tháng N = lần đọc đầu tiên ngày 01/N → lần đọc đầu tiên ngày 01 tháng sau (như sổ ghi đầu tháng); Cả năm = cộng các tháng đủ số","N月 = N月1日首次读数 → 次月1日首次读数（与月初抄表簿一致）；全年 = 数据完整月份之和"],"my.note.partial":["* = trong tháng có đồng hồ thiếu số, tổng chỉ cộng đồng hồ đủ số","* = 当月部分计量表缺数，合计仅含数据完整的表"],"my.excel_month":["Theo tháng","每月"],"bal.title":["Cân bằng đồng hồ tổng – nhánh","总表与分表平衡"],"bal.col.main":["Đồng hồ tổng","总表"],"bal.col.total":["Tổng","总表用量"],"bal.col.children":["Cộng nhánh","分表合计"],"bal.col.loss":["Chênh lệch","差异"],"bal.col.tol":["Ngưỡng","允许范围"],"bal.col.result":["Kết luận","结论"],"bal.n_children":["{N} nhánh","{N} 个分表"],"bal.missing":["thiếu số: {C}","缺数：{C}"],"bal.share":["Phân bổ theo nhánh","按分表分配"],"bal.others":["{N} nhánh khác","其他 {N} 个分表"],"bal.loss":["Thất thoát","损耗"],"bal.tile":["Thất thoát","损耗"],"bal.daily_title":["Cân bằng theo ngày (tham khảo)","每日平衡（参考）"],"bal.note":["Chênh lệch = tổng − cộng các nhánh trực tiếp; % = chênh lệch ÷ tổng; kết luận theo số cả tháng, số từng ngày chỉ tham khảo","差异 = 总表 − 直属分表合计；% = 差异 ÷ 总表；结论按整月数据，每日数据仅供参考"],"balance_status.OK":["Trong ngưỡng","在允许范围内","green"],"balance_status.OVER":["Vượt ngưỡng","超出允许范围","red"],"balance_status.UNDER":["Nhánh lớn hơn tổng","分表大于总表","red"],"balance_status.MISSING":["Thiếu số đo","缺少读数","grey"],"balance_status.OPEN":["Tháng chưa kết thúc","本月未结束","navy"],"bal.tol_own":["riêng","专用"],"bal.tol_common":["chung","通用"],"bal.notes_title":["Cách xử lý thất thoát","损耗处理措施"],"bal.col.resolution":["Cách xử lý","处理措施"],"bal.col.noted_by":["Người ghi","记录人"],"bal.tol_field":["Ngưỡng thất thoát riêng (%)","专用损耗允许范围（%）"],"bal.tol_field_hint":["Chỉ dùng khi đồng hồ này là đồng hồ tổng (có nhánh). Để trống = dùng ngưỡng chung trong Cấu hình ({T} %). Từ 0 đến 50.","仅用于本表为总表（有分表）时。留空 = 使用配置中的通用允许范围（{T} %）。0 至 50。"],"bal.tol_bad":["Ngưỡng phải từ 0 đến 50 %","允许范围须在 0 至 50 % 之间"],"bal.pend_sub":["Tháng {M}: tổng {P} {U}, cộng nhánh {C} {U}, chênh {L} {U} ({X}) — ngưỡng {T} %","{M}月：总表 {P} {U}，分表合计 {C} {U}，差异 {L} {U}（{X}）——允许范围 {T} %"],"bal.write_note":["Ghi cách xử lý","填写处理措施"],"bal.note_saved":["Đã ghi cách xử lý","已记录处理措施"],"bal.note_hint":["Ghi nguyên nhân và việc đã làm (kiểm rò rỉ, đồng hồ hỏng, nhánh chưa có đồng hồ…). Ghi xong mục này hết khỏi Chờ xử lý và in trong báo cáo tháng.","请填写原因及已采取的措施（检查泄漏、仪表故障、分支未装表等）。填写后此项从待处理中移除，并打印在月度报表中。"],"bal.noted":["Đã ghi cách xử lý","已记录处理措施"],"bal.edit_note":["Sửa cách xử lý","修改处理措施"],"bal.need_migrate":["Máy chủ chưa chạy migrateSchema 1.6.0 — chưa ghi được cách xử lý","服务器尚未运行 migrateSchema 1.6.0——暂不能记录处理措施"],"bal.see_report":["Xem báo cáo","查看报表"],"pend.tab_loss":["Thất thoát","损耗"],"pend.n_loss":["{N} đồng hồ tổng thất thoát vượt ngưỡng","{N}个总表损耗超出允许范围"],"pend.none_loss":["Không có đồng hồ tổng nào vượt ngưỡng","没有超出允许范围的总表"],"pend.loss_hint":["Cân bằng đồng hồ tổng – nhánh của tháng vừa xong. Sang tháng mới mục của tháng trước tự hết.","上月总表与分表平衡。进入新月份后，上月的项目自动消失。"],"ut.x.loss_tol_pct":["Ngưỡng thất thoát riêng (%) — chỉ đồng hồ tổng; trống = ngưỡng chung","专用损耗允许范围（%）——仅总表；留空 = 通用"],"ut.readings":["Lịch sử chỉ số","读数记录"],"ut.more_history":["Xem thêm chỉ số cũ","查看更早读数"],"ut.edit_window":["Người đọc tự sửa được trong {N} giờ sau khi ghi; Trưởng bộ phận sửa/hủy được mọi chỉ số","抄表人记录后 {N} 小时内可自行修改；部门主管可修改/作废所有读数"],"ut.local_history":["không có mạng: lịch sử {N} ngày gần đây trên máy","无网络：显示本机近 {N} 天记录"],"ut.info":["Thông tin đồng hồ","表计信息"],"ut.segments_n":["Số giai đoạn","阶段数"],"ut.edit_reading":["Sửa chỉ số","修改读数"],"ut.void_reading":["Hủy chỉ số","作废读数"],"ut.unvoid":["Dùng lại chỉ số","恢复读数"],"ut.void_q":["Hủy chỉ số {V} lúc {T}? Chỉ số đã hủy không dùng để tính.","作废 {T} 的读数 {V}？作废的读数不参与计算。"],"ut.unvoid_q":["Dùng lại chỉ số {V} lúc {T}?","恢复 {T} 的读数 {V}？"],"ut.reason":["Lý do","原因"],"ut.measured_at":["Ngày giờ đọc","读表时间"],"ut.at_hint":["Ghi đúng lúc đọc trên đồng hồ. Chép sổ giấy: số đọc sáng ngày X+1 thì nhập ngày X+1","请填写实际读表时间。抄录纸质记录：X+1日早上读的数录入X+1日"],"ut.value_bad":["Nhập số, ví dụ 12345,6","请输入数字，如 12345,6"],"ut.future":["Không ghi giờ đọc ở tương lai","读表时间不能晚于现在"],"ut.duplicate_time":["Đã có chỉ số cùng lúc đọc này","该时间已有读数"],"ut.before_start":["Sớm hơn mốc gốc của đồng hồ","早于该表的基准读数"],"ut.decreased_warn":["Chỉ số nhỏ hơn lần trước: vẫn lưu nhưng ở trạng thái Cần xem lại, không dùng để tính. Kiểm tra lại số trên đồng hồ.","读数小于上次：仍会保存，但标记为“需核查”且不参与计算。请核对表上读数。"],"ut.above_next":["Lớn hơn chỉ số đọc sau đó ({V} lúc {T}): kiểm tra lại số hoặc ngày giờ đọc","大于之后的读数（{T} 的 {V}）：请核对读数或读表时间"],"ut.photo":["Ảnh đồng hồ","表计照片"],"ut.take_photo":["Chụp ảnh","拍照"],"ut.photo_optional":["Ảnh tùy chọn, tối đa 3","照片可选，最多3张"],"ut.offline_reading":["Không có mạng: chỉ số lưu trên máy và tự gửi khi có mạng","无网络：读数保存在本机，联网后自动发送"],"ut.save_reading":["Lưu chỉ số","保存读数"],"ut.saved":["Đã lưu chỉ số","读数已保存"],"ut.saved_use":["Đã lưu chỉ số — tiêu thụ {V}","读数已保存——用量 {V}"],"ut.need_review_saved":["Đã lưu — chỉ số nhỏ hơn lần trước, chờ xem lại","已保存——读数小于上次，待核查"],"ut.qr":["Tem QR","二维码标签"],"ut.qr_hint":["Quét bằng nút Quét trong app (hoặc Camera iPhone): mở thẳng màn ghi chỉ số","用应用内扫码（或iPhone相机）扫描：直接打开录入读数"],"ut.labels":["In tem QR đồng hồ","打印表计二维码标签"],"ut.print":["In tem","打印标签"],"ut.print_n":["In tem QR ({N})","打印二维码（{N}）"],"ut.label_small":["Nhỏ 70 × 37 mm (24 tem/A4)","小 70 × 37 mm（每张A4 24枚）"],"ut.label_large":["Lớn 105 × 74 mm (8 tem/A4)","大 105 × 74 mm（每张A4 8枚）"],"ut.label_offset":["Chỉnh lệch lề (mm)","边距微调（毫米）"],"ut.print_hint":["Dùng In của trình duyệt hoặc Lưu PDF; khổ A4, lề 0","请使用浏览器打印或另存为PDF；A4纸，边距0"],"ut.print_standalone":["App trên Màn hình chính iPhone không in trực tiếp được: mở bằng Safari hoặc máy tính","iPhone主屏幕应用无法直接打印：请用Safari或电脑打开"],"ut.test_env_label":["Môi trường THỬ: không in tem thật (tem THỬ mở trang THỬ)","测试环境：请勿打印正式标签（测试标签打开测试页面）"],"ut.today_title":["Đọc đồng hồ","抄表"],"ut.today_due":["{N} đồng hồ cần đọc","{N} 只表待抄"],"ut.qr_inactive":["Đồng hồ đã ngừng dùng","该表已停用"],"pend.tab_events":["Sự kiện đồng hồ","表计事件"],"pend.n_events":["{N} sự kiện đồng hồ chờ duyệt","{N}个表计事件待审批"],"meter_event.REPLACE":["Thay đồng hồ","更换表计"],"meter_event.RESET":["Đặt lại đồng hồ","表计归零"],"meter_event.MULTIPLIER_CHANGE":["Đổi hệ số","变更倍率"],"event_status.PENDING_APPROVAL":["Chờ duyệt","待审批","amber"],"event_status.APPROVED":["Đã duyệt","已批准","green"],"event_status.REJECTED":["Bị từ chối","已驳回","red"],"segment_status.ACTIVE":["Đang dùng","使用中","green"],"segment_status.CLOSED":["Đã chốt","已结束","grey"],"ut.event_btn":["Thay / đặt lại / đổi hệ số","换表 / 归零 / 变更倍率"],"ut.event_new":["Sự kiện đồng hồ","表计事件"],"ut.event_type":["Loại sự kiện","事件类型"],"ut.event_type_help.REPLACE":["Tháo đồng hồ cũ, lắp đồng hồ mới: ghi số cuối của đồng hồ cũ và số đầu của đồng hồ mới","拆旧表、装新表：填写旧表最后读数和新表起始读数"],"ut.event_type_help.RESET":["Đồng hồ quay về 0 (hoặc bị đặt lại): ghi số ngay trước và ngay sau khi đặt lại","表计归零（或被重置）：填写重置前、后的读数"],"ut.event_type_help.MULTIPLIER_CHANGE":["Đổi biến dòng (CT): ghi chỉ số lúc đổi và hệ số mới; tiêu thụ trước/sau tính theo hệ số từng giai đoạn","更换电流互感器（CT）：填写变更时读数和新倍率；前后用量按各阶段倍率计算"],"ut.event_at":["Thời điểm","发生时间"],"ut.event_at_hint":["Lúc tháo / đặt lại / đổi hệ số (giờ Việt Nam)","拆表 / 归零 / 变更倍率的时间（越南时间）"],"ut.last_before_event":["Số đọc gần nhất trước lúc này","此时间前最近读数"],"ut.closing_value":["Số chốt đồng hồ cũ","旧表结束读数"],"ut.closing_value_mult":["Chỉ số lúc đổi hệ số","变更倍率时读数"],"ut.opening_value":["Số mở đồng hồ mới","新表起始读数"],"ut.opening_value_hint":["Đồng hồ mới thường bắt đầu từ 0","新表通常从 0 开始"],"ut.new_serial":["Serial mới","新序列号"],"ut.old_serial":["Serial đang dùng: {S}","当前序列号：{S}"],"ut.new_multiplier":["Hệ số mới","新倍率"],"ut.cur_multiplier":["Hệ số đang dùng: {V}; để trống = giữ nguyên","当前倍率：{V}；留空 = 不变"],"ut.event_help":["Sự kiện chờ Trưởng bộ phận hoặc Quản trị duyệt (có PIN); duyệt xong mới mở giai đoạn mới. Chỉ số ghi sau lúc sự kiện tự chuyển sang giai đoạn mới","事件需部门主管或管理员审批（输入PIN），批准后才开启新阶段。事件时间之后的读数自动归入新阶段"],"ut.event_send":["Gửi duyệt","提交审批"],"ut.event_saved":["Đã ghi sự kiện, chờ duyệt","事件已记录，待审批"],"ut.event_pending_block":["Đồng hồ đang có sự kiện chờ duyệt. Duyệt hoặc từ chối xong mới lập sự kiện mới","该表有待审批事件，审批或驳回后才能新建事件"],"ut.event_by":["Người lập: {N}","创建人：{N}"],"ut.event_approve":["Duyệt","批准"],"ut.event_reject":["Từ chối","驳回"],"ut.event_approve_note":["Duyệt: đóng giai đoạn cũ bằng số chốt, mở giai đoạn mới bằng số mở. Không hoàn tác được","批准后：旧阶段以结束读数结束，新阶段以起始读数开始。不可撤销"],"ut.event_self":["Bạn lập sự kiện này nên không tự duyệt — nhờ Trưởng bộ phận khác hoặc Quản trị","您创建了此事件，不能自行审批——请其他部门主管或管理员审批"],"ut.event_self_admin":["Bạn lập sự kiện này: Quản trị tự duyệt phải ghi lý do","您创建了此事件：管理员自行审批须填写原因"],"ut.event_wait":["Chờ Trưởng bộ phận hoặc Quản trị duyệt","等待部门主管或管理员审批"],"ut.self_reason":["Lý do tự duyệt","自行审批原因"],"ut.reject_reason":["Lý do từ chối","驳回原因"],"ut.event_approved":["Đã duyệt — đã mở giai đoạn mới","已批准——已开启新阶段"],"ut.event_rejected":["Đã từ chối sự kiện","已驳回事件"],"ut.event_approved_by":["Duyệt: {N}","批准人：{N}"],"ut.event_rejected_by":["Từ chối: {N}","驳回人：{N}"],"ut.segments":["Giai đoạn đồng hồ","表计阶段"],"ut.seg_from":["Từ","自"],"ut.seg_to":["Đến","至"],"ut.events":["Sự kiện đồng hồ","表计事件"],"ut.above_baseline":["Sớm hơn mốc gốc nên phải không lớn hơn mốc gốc ({V})","早于基准读数，读数不得大于基准（{V}）"],"ut.new_baseline_note":["Sớm hơn mốc gốc: số này sẽ thành mốc gốc mới (chép sổ giấy cũ)","早于基准读数：此读数将成为新的基准（录入旧纸质记录）"],"ut.bulk.start":["Sửa nhiều chỉ số","批量修改读数"],"ut.bulk.help":["Tick các chỉ số cần sửa rồi bấm Dời ngày hoặc Hủy. Chỉ số đã hủy, chưa gửi lên máy chủ hoặc do sự kiện đồng hồ không chọn được.","勾选要修改的读数，然后点击“调整日期”或“作废”。已作废、尚未上传或由表计事件生成的读数不可选择。"],"ut.bulk.all":["Chọn hết / bỏ chọn","全选 / 取消全选"],"ut.bulk.pick":["Chọn chỉ số này","选择此读数"],"ut.bulk.selected":["Đã chọn","已选"],"ut.bulk.shift_btn":["Dời ngày…","调整日期…"],"ut.bulk.void_btn":["Hủy các số đã chọn","作废所选"],"ut.bulk.exit":["Thôi","退出"],"ut.bulk.shift":["Dời ngày các chỉ số đã chọn","调整所选读数的日期"],"ut.bulk.shift_help":["Dời {N} chỉ số. Dùng khi chép sổ giấy bị lệch ngày: số đọc sáng ngày X+1 là số chốt của ngày X, nên phải nhập với ngày X+1.","调整{N}条读数。用于抄录纸质记录时日期错位：X+1日早上读的数是X日的结算数，应录入为X+1日。"],"ut.bulk.days":["Dời","调整"],"ut.bulk.later":["+{N} ngày (sang ngày sau)","+{N}天（往后）"],"ut.bulk.earlier":["−{N} ngày (về ngày trước)","−{N}天（往前）"],"ut.bulk.time":["Giờ đọc","读表时间"],"ut.bulk.time_hint":["Để trống = giữ giờ cũ","留空 = 保持原时间"],"ut.bulk.value":["Chỉ số","读数"],"ut.bulk.old":["Lúc đọc hiện tại","当前读表时间"],"ut.bulk.new":["Sau khi dời","调整后"],"ut.bulk.shift_ok":["Dời ngày","调整日期"],"ut.bulk.void":["Hủy các chỉ số đã chọn","作废所选读数"],"ut.bulk.void_help":["Hủy {N} chỉ số (vd số nhập thử). Chỉ số đã hủy không dùng để tính, vẫn hiện gạch ngang trong danh sách.","作废{N}条读数（如测试录入）。作废的读数不参与计算，仍以删除线显示在列表中。"],"ut.bulk.void_ok":["Hủy chỉ số","作废读数"],"ut.bulk.done":["Đã sửa {N} chỉ số","已修改{N}条读数"],"ut.bulk.errors":["Chưa sửa được — chưa chỉ số nào bị đổi","未能修改——尚无读数被更改"],"ut.bulk.changed":["Có chỉ số vừa được sửa ở máy khác — trang đã tải lại, hãy chọn lại","有读数刚在其他设备上被修改——页面已重新加载，请重新选择"],"ut.x.btn":["Excel","Excel"],"ut.x.title":["Excel đồng hồ + chỉ số","计量表 + 读数 Excel"],"ut.x.export_h":["Tải tệp Excel","下载 Excel 文件"],"ut.x.export_help":["Tệp có sheet meters (đồng hồ của khu vực bạn — sửa rồi nhập lại, thêm dòng để thêm đồng hồ) và sheet readings (trống — chép chỉ số từ sổ giấy). Xuất rồi nhập lại nguyên tệp thì không đổi gì.","文件含 meters 表（您负责区域的计量表——修改后重新导入，新增行即新增表）和 readings 表（空白——抄录纸质记录读数）。原样导出再导入不会有任何变化。"],"ut.x.export_btn":["Xuất đồng hồ ra Excel","导出计量表到 Excel"],"ut.x.blank_btn":["Mẫu trống","空白模板"],"ut.x.ready":["Tệp Excel đã sẵn sàng","Excel 文件已就绪"],"ut.x.import_h":["Nhập tệp Excel","导入 Excel 文件"],"ut.x.import_help":["Chọn tệp → xem trước từng dòng (thêm / sửa / không đổi / lỗi) → bấm Ghi vào hệ thống (nhập PIN). Còn lỗi thì không ghi gì. Ghi đúng ngày giờ đọc trên đồng hồ: số đọc sáng ngày X+1 phải ghi ngày X+1.","选择文件 → 逐行预览（新增 / 修改 / 不变 / 错误）→ 点击“写入系统”（输入PIN）。有错误则不写入。请按实际读表日期时间填写：X+1日早上读的数应填X+1日。"],"ut.x.default_time":["Giờ đọc cho dòng chỉ có ngày","仅有日期的行的读表时间"],"ut.x.default_time_hint":["Sổ giấy chỉ ghi ngày thì điền giờ đọc thường lệ (vd 07:00). Để trống: dòng thiếu giờ báo lỗi","纸质记录只写日期时，填写通常读表时间（如 07:00）。留空：缺少时间的行报错"],"ut.x.choose":["Chọn tệp Excel","选择 Excel 文件"],"ut.x.chosen":["Tệp","文件"],"ut.x.no_sheets":["Tệp không có sheet meters hoặc readings — hãy dùng tệp tải từ nút Xuất / Mẫu trống","文件中没有 meters 或 readings 表——请使用“导出 / 空白模板”下载的文件"],"ut.x.read_fail":["Không đọc được tệp","无法读取文件"],"ut.x.preview":["Xem trước","预览"],"ut.x.m_add":["Đồng hồ thêm","新增表"],"ut.x.m_update":["Đồng hồ sửa","修改表"],"ut.x.m_same":["Đồng hồ không đổi","不变的表"],"ut.x.r_add":["Chỉ số thêm","新增读数"],"ut.x.r_same":["Chỉ số đã có","已有读数"],"ut.x.r_review":["Cần xem lại","需核查"],"ut.x.r_baseline":["Mốc gốc mới","新基准"],"ut.x.errors":["Lỗi","错误"],"ut.x.has_errors":["Còn lỗi — sửa tệp rồi chọn lại tệp (hoặc bấm Kiểm lại). Chưa ghi gì.","仍有错误——请修改文件后重新选择（或点击“重新检查”）。尚未写入。"],"ut.x.sheet":["Sheet","工作表"],"ut.x.row":["Dòng","行"],"ut.x.column":["Cột","列"],"ut.x.problem":["Lỗi","问题"],"ut.x.more_errors":["… và {N} lỗi nữa","……另有{N}个错误"],"ut.x.more_rows":["… và {N} dòng nữa","……另有{N}行"],"ut.x.sheet_meters":["Đồng hồ (meters)","计量表（meters）"],"ut.x.sheet_readings":["Chỉ số (readings)","读数（readings）"],"ut.x.changes":["Cột đổi","变更列"],"ut.x.act_ADD":["Thêm","新增","green"],"ut.x.act_UPDATE":["Sửa","修改","navy"],"ut.x.act_SAME":["Không đổi","不变","grey"],"ut.x.act_ERROR":["Lỗi","错误","red"],"ut.x.new_baseline":["Mốc gốc mới","新基准"],"ut.x.nothing":["Tệp không có gì mới để ghi","文件中没有需要写入的新内容"],"ut.x.commit":["Ghi vào hệ thống","写入系统"],"ut.x.recheck":["Kiểm lại","重新检查"],"ut.x.done":["Đã ghi: {M} đồng hồ, {R} chỉ số","已写入：{M}只表，{R}条读数"],"ut.x.changed":["Dữ liệu vừa đổi — đã xem trước lại, hãy kiểm tra rồi ghi lại","数据刚有变化——已重新预览，请检查后再写入"],"ut.x.area_name":["Tên khu vực","区域名称"],"ut.x.g1":["Sheet meters: mỗi dòng một đồng hồ. Có meter_id hoặc mã đã có → sửa đồng hồ đó (chỉ cột có trong tệp); dòng mới → thêm đồng hồ (để trống mã: hệ thống tự cấp DH-0001…).","meters 表：每行一只表。有 meter_id 或已有编号 → 修改该表（仅文件中的列）；新行 → 新增表（编号留空：系统自动分配 DH-0001…）。"],"ut.x.g2":["utility_type: Điện / Nước (ELECTRICITY / WATER), không đổi được sau khi thêm. area_code: mã khu vực (xem sheet areas). parent_meter_code: mã đồng hồ tổng cùng loại (có thể là đồng hồ thêm trong cùng tệp).","utility_type：电 / 水（ELECTRICITY / WATER），新增后不可更改。area_code：区域编号（见 areas 表）。parent_meter_code：同类总表编号（可为本文件中新增的表）。"],"ut.x.g3":["read_freq: Ca / Ngày / Tuần / Tháng (SHIFT / DAY / WEEK / MONTH). multiplier: hệ số (biến dòng); đồng hồ đã có chỉ số thì đổi hệ số bằng sự kiện đồng hồ trên app.","read_freq：班 / 日 / 周 / 月（SHIFT / DAY / WEEK / MONTH）。multiplier：倍率（电流互感器）；已有读数的表须在 App 中用表计事件变更倍率。"],"ut.x.g4":["opening_value + opening_at: chỉ số ban đầu, chỉ khi thêm đồng hồ. active: Có / Không (TRUE / FALSE). Không sửa meter_id, record_version.","opening_value + opening_at：初始读数，仅新增表时填写。active：是 / 否（TRUE / FALSE）。请勿修改 meter_id、record_version。"],"ut.x.g5":["Sheet readings: mỗi dòng một lần đọc — meter_code, measured_at (ngày giờ đọc, vd 01/09/2026 07:00), cumulative_value (số trên đồng hồ), ghi chú.","readings 表：每行一次读数——meter_code、measured_at（读表日期时间，如 01/09/2026 07:00）、cumulative_value（表上读数）、备注。"],"ut.x.g6":["Ghi đúng ngày giờ ĐỌC: số đọc sáng ngày X+1 phải ghi ngày X+1 (không ghi ngày X), nếu không tiêu thụ cả tháng lệch một ngày.","请按实际读表时间填写：X+1日早上读的数应填X+1日（不要填X日），否则整月用量会错位一天。"],"ut.x.g7":["Thứ tự dòng không quan trọng: hệ thống ghi theo lúc đọc. Số sớm hơn mốc gốc thành mốc gốc mới; nhỏ hơn số trước → Cần xem lại. Nhập lại dòng đã có (cùng lúc, cùng số) → bỏ qua.","行顺序无关：系统按读表时间写入。早于基准的读数成为新基准；小于前一读数 → 需核查。重复导入已有行（同时间同读数）→ 跳过。"],"ut.x.g8":["Nhập: App → Điện nước → Excel → Chọn tệp → xem trước → Ghi vào hệ thống (PIN). Còn lỗi thì không ghi gì.","导入：App → 水电 → Excel → 选择文件 → 预览 → 写入系统（PIN）。有错误则不写入。"],"ut.x.g9":["Ngày nghỉ không đọc đồng hồ: ghi số ước lượng vào readings với ngày giờ của ngày nghỉ, cột Ước lượng = Có. Báo cáo đánh dấu ≈.","休息日未抄表：在 readings 中按该休息日的日期时间填写估算读数，“估算”列填“是”。报表以 ≈ 标示。"],"ut.x.meter_id":["Mã hệ thống (không sửa)","系统ID（勿改）"],"ut.x.meter_code":["Mã đồng hồ","表编号"],"ut.x.name_vi":["Tên (Việt)","名称（越）"],"ut.x.name_zh":["Tên (Trung)","名称（中）"],"ut.x.utility_type":["Loại: Điện / Nước","类型：电 / 水"],"ut.x.area_code":["Mã khu vực","区域编号"],"ut.x.parent_meter_code":["Mã đồng hồ tổng","总表编号"],"ut.x.read_freq":["Tần suất đọc","抄表频率"],"ut.x.multiplier":["Hệ số","倍率"],"ut.x.serial":["Serial","序列号"],"ut.x.position_vi":["Vị trí (Việt)","位置（越）"],"ut.x.position_zh":["Vị trí (Trung)","位置（中）"],"ut.x.note":["Ghi chú","备注"],"ut.x.opening_value":["Chỉ số ban đầu","初始读数"],"ut.x.opening_at":["Lúc đọc ban đầu","初始读表时间"],"ut.x.active":["Đang dùng (Có/Không)","使用中（是/否）"],"ut.x.record_version":["Phiên bản (không sửa)","版本（勿改）"],"ut.x.r_meter_code":["Mã đồng hồ","表编号"],"ut.x.r_measured_at":["Ngày giờ đọc","读表日期时间"],"ut.x.r_cumulative_value":["Chỉ số","读数"],"ut.x.r_note_vi":["Ghi chú (Việt)","备注（越）"],"ut.x.r_note_zh":["Ghi chú (Trung)","备注（中）"],"ut.x.r_estimated":["Ước lượng (Có/Không)","估算（是/否）"],"ut.g.btn":["Nhập bảng","表格录入"],"ut.g.title":["Nhập bảng chỉ số","表格录入读数"],"ut.g.mode_day":["Theo ngày (1 tháng)","按日（一个月）"],"ut.g.mode_month":["Theo tháng (cả năm)","按月（全年）"],"ut.g.year":["Năm","年份"],"ut.g.time":["Giờ đọc chung","统一读数时间"],"ut.g.time_need":["Chọn giờ đọc chung","请选择统一读数时间"],"ut.g.date":["Ngày","日期"],"ut.g.month":["Tháng","月份"],"ut.g.use":["Tiêu thụ (tạm)","用量（暂算）"],"ut.g.decrease":["Số giảm","读数下降"],"ut.g.next_month_start":["Đầu tháng sau","下月初"],"ut.g.year_open":["Số đầu năm {Y}","{Y}年初读数"],"ut.g.month_n":["Tháng {M}/{Y}","{Y}年{M}月"],"ut.g.read_on":["đọc","读"],"ut.g.from_date":["Nhập từ {D}","{D} 起可填"],"ut.g.have_at":["Đã có trong app (đọc lúc {T}) — sửa ở trang đồng hồ","系统已有（{T} 读数）— 请在计量表页面修改"],"ut.g.help_h":["Cách điền","填写说明"],"ut.g.help1":["Mỗi ô là chỉ số lũy kế đọc trên đồng hồ vào ngày của hàng, lúc \"giờ đọc chung\".","每格为该行日期、统一读数时间在表上读到的累计读数。"],"ut.g.help2":["Theo tháng: ghi như sổ — hàng đầu là số đầu năm (đọc 01/01), hàng Tháng N là số cuối tháng N, đọc đầu ngày 1 tháng sau (vd Tháng 12/2026 = số đọc 01/01/2027, nhập được từ 01/01/2027). Dưới mỗi ô là tiêu thụ tháng để so với sổ. Theo ngày: số đầu ngày 1 tháng sau = số cuối tháng này.","按月：按纸质记录填写 — 第一行为年初读数（1月1日读），“N月”行为N月末读数，于次月1日读（如 2026年12月 = 2027年1月1日读数，2027年1月1日起可填）。每格下方显示当月用量，便于与纸质记录核对。按日：下月1日读数 = 本月末读数。"],"ut.g.help3":["Ô xám là số đã có trong app; chỉ điền ô trống. Ô bỏ trống thì không ghi.","灰色格为系统已有读数；只填空格。空格不写入。"],"ut.g.help4":["Gõ ≈ hoặc ~ trước số để đánh dấu số ước lượng (ngày nghỉ không đọc).","在数字前输入 ≈ 或 ~ 表示估算值（休息日未读表）。"],"ut.g.help5":["Chép một cột hoặc một khối ô trong Excel rồi dán vào ô đầu tiên: app tự điền xuống dưới và sang phải. Bảng đang điền được giữ trên máy tới khi lưu.","在 Excel 复制一列或一块单元格，粘贴到第一格：自动向下、向右填入。未保存的表格保留在本机。"],"ut.g.count":["{N} ô sẽ ghi","将写入 {N} 格"],"ut.g.save":["Lưu tất cả","全部保存"],"ut.g.clear":["Xóa số đang điền","清除未保存的数字"],"ut.g.clear_q":["Xóa các số đang điền?","清除未保存的数字？"],"ut.g.clear_body":["Chỉ xóa số chưa lưu của bảng này; số đã có trong app giữ nguyên.","只清除本表未保存的数字；系统已有读数不变。"],"ut.g.has_errors":["{N} ô có lỗi (tô đỏ, chạm giữ hoặc rê chuột vào ô để xem lý do) — chưa ghi gì.","{N} 格有错误（红色，长按或鼠标悬停查看原因）— 尚未写入。"],"ut.g.bad_number":["Số không hợp lệ","数字无效"],"ut.g.amb":["Số mơ hồ: không dùng dấu chấm ngăn nghìn; số lẻ dùng dấu phẩy","数字不明确：不要用点分隔千位；小数用逗号"],"ut.g.too_many":["Quá {N} ô một lần — lưu từng phần (lọc theo loại / khu vực)","一次超过 {N} 格 — 请分批保存（按类型/区域筛选）"],"ut.g.nothing_new":["Không có số mới — các số đã có trong app","没有新读数 — 均已在系统中"],"ut.g.confirm_h":["Lưu các chỉ số này?","保存这些读数？"],"ut.g.confirm_note":["Lúc đọc = ngày của hàng, {T}. Cần nhập mã PIN.","读数时间 = 该行日期 {T}。需要输入 PIN。"],"ut.g.review_note":["Có số nhỏ hơn số trước — vẫn ghi nhưng đánh dấu Cần xem lại.","有读数小于前一读数 — 仍写入但标记为“需复核”。"],"ut.g.done":["Đã lưu {N} chỉ số","已保存 {N} 条读数"],"ut.g.file_name":["Bảng nhập {P}","表格录入 {P}"],"state.OFFDAY":["Ngày nghỉ","休息日","grey"],"off.WEEKLY":["Nghỉ hằng tuần","每周休息日","grey"],"off.HOLIDAY":["Nghỉ lễ","节假日","grey"],"off.TET":["Nghỉ Tết","春节休假","grey"],"off.legend":["Ngày nghỉ (không phải kiểm)","休息日（无需点检）"],"off_short.WEEKLY":["Nghỉ","休息"],"off_short.HOLIDAY":["Lễ","节日"],"off_short.TET":["Tết","春节"],"home.offday_n":["{N} phiếu hôm nay nghỉ ({K}) — không phải kiểm, vẫn kiểm được (xem ở Tất cả)","{N}张今日休息（{K}）——无需点检，仍可点检（在“全部”中查看）"],"home.offday_all":["Hôm nay nghỉ ({K}) — không có phiếu phải kiểm. Máy vẫn chạy thì vẫn kiểm được (xem ở Tất cả).","今日休息（{K}）——无需点检。设备仍在运行时仍可点检（在“全部”中查看）。"],"check.offday":["Hôm nay là ngày nghỉ ({K}) — mẫu này không bắt buộc kiểm; máy vẫn chạy thì kiểm và lưu như thường.","今天是休息日（{K}）——本模板无需点检；设备仍在运行时可照常点检并保存。"],"month.day_off":["Ngày nghỉ — không phải kiểm","休息日——无需点检"],"chk.all_ok":["Tất cả ✓","全部 ✓"],"chk.all_stop":["Máy dừng (B)","停机 (B)"],"chk.fill_hint":["Chỉ điền mục còn trống, bấm lần nữa để bỏ tích; mục khác chạm để đổi","仅填写空白项，再按一次取消；其他项点击修改"],"chk.filled_quick":["Đã điền {N} mục","已填写{N}项"],"chk.cleared_quick":["Đã bỏ tích {N} mục","已取消{N}项"],"chk.filled_none":["Không còn mục trống để điền","没有空白项可填写"],"ie.choice_sym":["Ký hiệu","符号"],"ie.choice_sym_hint":["Ký hiệu ghi trên biểu (vd ✓ ✗ △ ○ ● B), tối đa 3 ký tự — hiện to trên nút và trong bảng tháng","表格上的符号（如 ✓ ✗ △ ○ ● B），最多3个字符——在按钮和月表中显示"],"tpl.forms_btn":["Tạo bộ biểu kiểm tra & bảo dưỡng","创建点检及维修保养表模板"],"tpl.forms_title":["Bộ biểu kiểm tra & bảo dưỡng (12 biểu năm 2027)","点检及维修保养表模板（2027年12份）"],"tpl.forms_hint":["Dựng từ 12 biểu Excel: phần kiểm tra hằng ngày của 11 thiết bị (máy nén khí, máy sấy, chiller, tủ điện, máy phát, xử lý nước…) và biểu chạy thử hằng tuần máy phát. Ghi ký hiệu như biểu: ✓ Đạt · ✗ Không đạt (ghi giá trị/hiện tượng, báo Trưởng bộ phận) · △ Đã điều chỉnh, sửa · ○ Đã vệ sinh · ● Đã thay linh kiện · B Máy dừng. Mẫu theo ngày nghỉ theo lịch công ty (Chủ nhật, lễ, Tết — Quản trị › Lịch ngày nghỉ). Có cách kiểm tra và xử lý khi không đạt ở từng mục. Tạo xong mẫu chưa gán máy. Phần bảo dưỡng định kỳ theo Kế hoạch năm: bản sau.","根据12份Excel表格制作：11台设备（空压机、干燥机、冷水机组、配电柜、发电机、水处理等）的每日点检部分及发电机每周试运行表。按表格符号记录：✓ 合格 · ✗ 不合格（记录数值/现象，通知部门主管）· △ 已调整维修 · ○ 已清洁 · ● 已更换零件 · B 停机。按日模板按公司日历休息（周日、节假日、春节——管理›休息日历）。每项附检查方法及不合格处理。创建后尚未分配设备。按年度计划的定期保养部分：后续版本。"],"tpl.forms_none_left":["Đã tạo đủ 12 biểu","12份表格已全部创建"],"tpl.forms_migrate":["Máy chủ chưa chạy migrateSchema 1.3.0 (thêm cột Nghỉ theo lịch, chu kỳ) — Quản trị chạy migrateSchema trong Apps Script rồi thử lại","服务器尚未运行migrateSchema 1.3.0（新增按日历休息、周期列）——请管理员在Apps Script中运行migrateSchema后重试"],"tpl.off_days":["Nghỉ theo lịch công ty","按公司日历休息"],"tpl.off_days_short":["nghỉ theo lịch","按日历休息"],"tpl.off_days_hint":["Ngày nghỉ hằng tuần, lễ, Tết (Quản trị › Lịch ngày nghỉ) không phải kiểm, không báo bỏ sót, ô xám trên bảng tháng; máy vẫn chạy thì vẫn kiểm được. Chỉ cho mẫu theo ca, theo ngày.","每周休息日、节假日、春节（管理›休息日历）无需点检，不报漏检，月表显示灰色；设备仍运行时仍可点检。仅适用于按班、按日模板。"],"admin.offdays":["Lịch ngày nghỉ","休息日历"],"od.weekly":["Nghỉ hằng tuần","每周休息日"],"od.hint":["Mẫu có \"Nghỉ theo lịch công ty\" không phải kiểm những ngày nghỉ: không báo bỏ sót, ô xám trên bảng tháng và PDF. Mẫu khác vẫn kiểm mọi ngày.","勾选“按公司日历休息”的模板在休息日无需点检：不报漏检，月表及PDF显示灰色。其他模板每天照常点检。"],"od.dates":["Ngày lễ, nghỉ Tết","节假日、春节休假"],"od.mode":["Chạm ngày để đánh:","点击日期标记："],"od.mode_clear":["Bỏ đánh dấu","取消标记"],"od.range_apply":["Đánh cả khoảng","标记整段"],"od.range_bad":["Khoảng ngày không hợp lệ (tối đa 60 ngày)","日期范围无效（最多60天）"],"od.none_year":["Năm {Y} chưa có ngày lễ, Tết","{Y}年尚无节假日、春节"],"od.month_n":["Tháng {M}","{M}月"],"od.prev_year":["Năm trước","上一年"],"od.next_year":["Năm sau","下一年"],"od.unsaved":["Có thay đổi chưa lưu","有未保存的修改"],"od.note":["Lưu cần PIN. Đổi lịch không đổi các lượt kiểm đã lưu; ngày đã kiểm vẫn hiện kết quả.","保存需PIN。修改日历不影响已保存的点检；已点检日期仍显示结果。"],"od.old_server":["Máy chủ chưa có lịch ngày nghỉ — Quản trị dán Code.gs mới và chạy migrateSchema","服务器尚无休息日历——请管理员粘贴新的Code.gs并运行migrateSchema"],"od.n_dates":["{N} ngày","{N}天"],"lock.line_locked":["Bản chốt — chốt ngày {D} ({B})","结账版——{D} 结账（{B}）"],"lock.line_relocked":["Bản chốt — chốt lại ngày {D} ({B}); đã mở khóa {N} lần, gần nhất ngày {U}","结账版——{D} 重新结账（{B}）；已解锁 {N} 次，最近一次 {U}"],"lock.line_reopened":["Đã mở khóa ngày {U} ({B}) — số liệu có thể khác bản đã ký (chốt ngày {D})","已于 {U} 解锁（{B}）——数据可能与已签字版本不同（{D} 结账）"],"lock.short_locked":["Bản chốt {D}","结账版 {D}"],"lock.short_reopened":["Đã mở khóa {U}","已解锁 {U}"],"audit_grp.month":["Chốt tháng","月度结账"],"check.ro_month":["Tháng {M} đã chốt — chỉ xem, không ghi, sửa được nữa","{M} 已结账——仅可查看，不能再录入或修改"],"lock.open_dossier":["Mở Hồ sơ tháng","打开月度档案"],"lock.ask_unlock":["Cần sửa thì nhờ Trưởng bộ phận mở khóa tháng","如需修改，请部门主管解锁该月"],"lock.badge":["Đã chốt","已结账"],"lock.badge_title":["Tháng đã chốt ngày {D}","该月已于 {D} 结账"],"lock.frozen_note":["Bản chốt: mẫu, gán máy, ngày nghỉ như lúc chốt ({D}) — sửa sau đó không đổi tháng này","结账版：模板、设备分配、休息日按结账时（{D}）——之后的修改不影响本月"],"lock.frozen_hint":["Tháng đã chốt giữ mẫu, gán máy, ngày nghỉ như lúc chốt; sửa ở đây chỉ áp cho các tháng chưa chốt.","已结账月份保留结账时的模板、设备分配和休息日；此处修改只适用于未结账月份。"],"lock.month_locked_short":["Đã chốt","已结账"],"od.range_locked":["Khoảng ngày có tháng đã chốt — mở khóa tháng trước khi sửa ngày nghỉ của tháng đó","日期范围包含已结账月份——修改该月休息日前请先解锁"],"lock.final_badge":["Bản chốt","结账版"],"lock.reading_locked":["Tháng {M} đã chốt — không ghi chỉ số vào tháng này hoặc trước đó được nữa","{M} 已结账——不能再录入该月或更早的读数"],"lock.all_plant":["Cả nhà máy","全厂"],"lock.partial":["Chốt một phần","部分结账"],"lock.not_locked":["Chưa chốt","未结账"],"lock.title":["Chốt tháng {M}","{M} 月度结账"],"lock.hint":["In hồ sơ, ký xong thì bấm Chốt tháng: không ai ghi, sửa được dữ liệu của tháng nữa (lượt kiểm, xử lý Không đạt, lý do bỏ sót, xác nhận ngày, chỉ số điện nước). Cần sửa thì Mở khóa (ghi lý do), sửa xong in lại rồi chốt lại.","打印档案并签字后点击“月度结账”：该月数据（点检、不合格处理、漏检原因、日确认、水电读数）任何人都不能再录入或修改。如需修改请“解锁”（填写原因），改完后重新打印并再次结账。"],"lock.scope":["Chốt cho","结账范围"],"lock.after_print":["Đã in hồ sơ {C}. Ký xong thì bấm Chốt tháng.","档案 {C} 已打印。签字后请点击“月度结账”。"],"lock.not_ended":["Tháng chưa hết — hết tháng mới chốt được.","该月尚未结束——月底后才能结账。"],"lock.star_only":["Tháng đã chốt cho cả nhà máy — người phụ trách mọi khu vực mới mở khóa được.","该月已全厂结账——只有负责全部区域的人员才能解锁。"],"lock.btn":["Chốt tháng","月度结账"],"lock.unlock_btn":["Mở khóa","解锁"],"lock.h_locked":["chốt {D} ({B})","{D} 结账（{B}）"],"lock.h_dossier":["hồ sơ {C}","档案 {C}"],"lock.h_unlocked":["mở khóa {D} ({B})","{D} 解锁（{B}）"],"lock.warn_open":["Còn {N} mục Không đạt chưa xử lý trong tháng.","该月还有 {N} 项不合格未处理。"],"lock.warn_missed":["Hồ sơ vừa in có {N} kỳ thiếu kiểm chưa ghi lý do.","刚打印的档案中有 {N} 个漏检周期未填写原因。"],"lock.warn_loss":["Còn {N} đồng hồ tổng thất thoát vượt ngưỡng chưa ghi cách xử lý (Chờ xử lý → Thất thoát).","还有 {N} 个总表损耗超出允许范围未填写处理措施（待处理 → 损耗）。"],"lock.warn_after":["Chốt rồi thì không ghi bổ sung được nữa (trừ khi mở khóa).","结账后不能再补录（除非解锁）。"],"lock.confirm_q":["Chốt tháng {M} cho: {S}?","对 {S} 进行 {M} 月度结账？"],"lock.no_print":["Chưa in hồ sơ tháng này ở phiên này — nên in và ký trước khi chốt.","本次尚未打印该月档案——建议先打印签字再结账。"],"lock.confirm_note":["Cần nhập lại PIN. Nhật ký ghi người chốt và giờ chốt.","需要重新输入PIN。日志会记录结账人和时间。"],"lock.done":["Đã chốt tháng {M}","{M} 已结账"],"lock.unlock_q":["Mở khóa tháng {M} ({S})?","解锁 {M}（{S}）？"],"lock.unlock_note":["Mở khóa thì dữ liệu tháng sửa được lại. Sửa xong nhớ in lại hồ sơ, ký và chốt lại — bản in lại ghi ngày mở khóa.","解锁后该月数据可再次修改。改完后请重新打印档案、签字并再次结账——重新打印的版本会注明解锁日期。"],"lock.unlock_reason":["Lý do mở khóa","解锁原因"],"lock.unlocked":["Đã mở khóa tháng {M}","{M} 已解锁"],"admin.bg":["Ảnh nền","背景图片"],"bg.where":["Ảnh nền ở đầu trang đăng nhập và trang chủ. Ảnh lưu riêng trên Drive của app; mọi máy tự nhận ảnh mới ở lần mở app hoặc đồng bộ tiếp theo.","背景图片显示在登录页和首页顶部。图片单独保存在应用的云端硬盘中；所有设备在下次打开应用或同步时自动更新。"],"bg.login":["Trang đăng nhập","登录页"],"bg.home":["Trang chủ","首页"],"bg.default":["Ảnh mặc định","默认图片"],"bg.custom":["Ảnh đã tải lên","已上传图片"],"bg.pick":["Chọn ảnh","选择图片"],"bg.reset":["Về ảnh mặc định","恢复默认图片"],"bg.reset_q":["Dùng lại ảnh mặc định cho {S}?","{S} 恢复使用默认图片？"],"bg.reset_done":["Đã về ảnh mặc định","已恢复默认图片"],"bg.saved":["Đã lưu ảnh nền","背景图片已保存"],"bg.hint":["Nên dùng ảnh ngang (16:9), phần đẹp nằm giữa ảnh; góc trên bên trái có logo Checksheet nên tránh chữ ở đó. App tự thu nhỏ còn cạnh dài 1920 px trước khi gửi.","建议使用横向图片（16:9），主体居中；左上角有Checksheet标志，避免该处有文字。发送前应用自动缩小至最长1920像素。"],"bg.preview_note":["Xem trước: trên điện thoại ảnh bị cắt bớt hai bên, trên máy tính cắt bớt trên dưới.","预览：手机上两侧会被裁切，电脑上上下会被裁切。"],"bg.small":["Ảnh nhỏ (dưới 1000 px) — trên máy tính có thể bị mờ","图片较小（不足1000像素）——电脑上可能模糊"],"bg.video":["Video nền đăng nhập và màn chờ","登录页和等待页背景视频"],"bg.video_where":["Có video thì màn đăng nhập và màn chờ mở app chạy video này thay cho ảnh (không tiếng, lặp lại); mở app thì chờ video chạy hết ít nhất một lượt (tối đa {S} giây), có nút Vào ngay. Tệp MP4, tối đa {X} MB; muốn nét trên máy tính thì dùng video ngang 1920×1080. Video lưu riêng tư trên Drive; mỗi máy phải đăng nhập một lần mới có video.","有视频时，登录页和应用启动等待页循环播放此视频（无声），代替图片；打开应用时至少播放完一遍（最多{S}秒），可点“直接进入”。MP4文件，最大{X} MB；为在电脑上清晰显示，请使用1920×1080横向视频。视频私密保存在云端硬盘；每台设备登录过一次后才会有视频。"],"bg.video_still":["Máy này đang tắt hiệu ứng chuyển động nên chỉ hiện ảnh tĩnh, không chạy video. Bật lại — Windows: Cài đặt (Settings) → Trợ năng (Accessibility) → Visual effects → Animation effects; iPhone: Cài đặt → Trợ năng → Chuyển động → tắt Giảm chuyển động.","本设备已关闭动画效果，因此只显示静态图片，不播放视频。重新开启——Windows：设置（Settings）→辅助功能（Accessibility）→Visual effects→Animation effects；iPhone：设置→辅助功能→动态效果→关闭“减弱动态效果”。"],"bg.video_on":["Đang dùng","使用中"],"bg.video_off":["Chưa có","暂无"],"bg.video_pick":["Chọn video","选择视频"],"bg.video_replace":["Thay video khác","更换视频"],"bg.video_remove":["Bỏ video","移除视频"],"bg.video_remove_q":["Bỏ video nền? Màn đăng nhập và màn chờ dùng lại ảnh nền.","移除背景视频？登录页和等待页恢复使用背景图片。"],"bg.video_removed":["Đã bỏ video nền","已移除背景视频"],"bg.video_size":["Video {W}×{H} px, {S} giây, {M} MB","视频{W}×{H}像素，{S}秒，{M} MB"],"bg.video_saved":["Đã lưu video nền. Máy khác nhận video ở lần đồng bộ kế tiếp.","背景视频已保存。其他设备在下次同步时获取。"],"bg.video_type":["Chỉ nhận video MP4","仅支持MP4视频"],"bg.video_big":["Video {M} MB, tối đa {X} MB — hãy nén nhỏ hơn rồi chọn lại","视频{M} MB，最大{X} MB——请压缩后重新选择"],"bg.video_bad":["Không mở được video này — chọn video MP4 (H.264) khác","无法打开该视频——请选择其他MP4（H.264）视频"],"bg.video_server_old":["Máy chủ đang chạy bản {V}, video nền cần bản 1.0.0-d1.55 trở lên. Máy chủ tự cài vài phút sau khi phát hành — chờ rồi bấm Thử lại.","服务器当前运行版本{V}，背景视频需要1.0.0-d1.55或以上版本。发布后几分钟服务器会自动安装——请稍候再点“重试”。"],"bg.bad":["Không đọc được ảnh này — chọn ảnh JPEG hoặc PNG khác","无法读取此图片——请选择其他JPEG或PNG图片"],"cycle.W":["Tuần","每周"],"cycle.M":["Tháng","每月"],"cycle.Q":["Quý","每季"],"cycle.H":["6 tháng","半年"],"cycle.Y":["Năm","每年"],"rpt.row_maint":["Người bảo dưỡng","保养人"],"ds.pm_done":["BD {N}/{M}","保养 {N}/{M}"],"ds.pm_open":["BD chưa làm {N}","保养未做 {N}"],"pm.tag_due":["Bảo dưỡng {N}","保养 {N} 项"],"pm.tag_over":["Bảo dưỡng quá hạn {N}","保养逾期 {N} 项"],"pm.tag_done":["Đã bảo dưỡng","已保养"],"pm.plan_on":["KH {D}","计划 {D}"],"pm.late_n":["Quá hạn {N} ngày","逾期 {N} 天"],"pm.by":["{U} đã ghi","{U} 已填"],"pm.today":["Bảo dưỡng hôm nay","今日保养"],"pm.on_day":["Bảo dưỡng ngày {D}","{D} 保养"],"pm.hint":["Việc bảo dưỡng định kỳ theo Kế hoạch năm (không bắt buộc để lưu phiếu). Chưa làm thì các ngày sau vẫn hiện \"quá hạn\".","按年度计划的定期保养（保存点检表时非必填）。未做的项目后续几天仍显示\"逾期\"。"],"pm.offday":["Hôm nay là ngày nghỉ ({K}) — phần kiểm hằng ngày không bắt buộc; có việc bảo dưỡng theo kế hoạch ở cuối phiếu.","今天是休息日（{K}）——日常点检非必填；表单末尾有按计划的保养项目。"],"pm.others_fill":["{U} đã lưu phiếu này — anh/chị điền được mục còn trống (vd việc bảo dưỡng); mục người khác đã ghi chỉ xem.","{U} 已保存本表——您可填写空白项（如保养项目）；他人已填的项目仅可查看。"],"pm.filled_n":["Bảo dưỡng {N}/{M}","保养 {N}/{M}"],"pm.sec_b":["B. Bảo dưỡng định kỳ (theo Kế hoạch năm)","B. 定期保养（按年度计划）"],"pm.short":["Bảo dưỡng","保养"],"pm.planned_left":["theo KH chưa làm: {L}","计划未做：{L}"],"ie.cycle":["Chu kỳ bảo dưỡng","保养周期"],"ie.cycle_none":["— Kiểm hằng ngày (không phải bảo dưỡng)","— 日常点检（非保养）"],"tpl.pm_n":["{N} việc bảo dưỡng","{N} 项保养"],"tpl.pm_missing":["Thiếu phần bảo dưỡng ({N})","缺少保养部分（{N}）"],"tpl.pm_apply_hint":["{N} mẫu đã tạo từ bản cũ chưa có phần Bảo dưỡng định kỳ theo Kế hoạch năm 2027. Bấm \"Thêm phần bảo dưỡng\": thêm các việc bảo dưỡng làm ở Checksheet vào cuối mẫu (lên phiên bản) và điền lịch KH — hạng mục, chữ anh đã sửa giữ nguyên.","{N} 个旧版创建的模板尚无按2027年度计划的定期保养部分。点击\"添加保养部分\"：在模板末尾添加在点检表执行的保养项目（升版本）并填入计划日期——您已修改的项目和文字保持不变。"],"tpl.pm_apply":["Thêm phần bảo dưỡng ({N})","添加保养部分（{N}）"],"tpl.pm_applied":["Đã thêm phần bảo dưỡng vào {N} mẫu","已为 {N} 个模板添加保养部分"],"tpl.plan_title":["Lịch bảo dưỡng (Kế hoạch năm)","保养计划（年度计划）"],"tpl.plan_hint":["Ngày có lịch, phiếu kiểm của máy hiện thêm phần \"Bảo dưỡng hôm nay\"; chưa làm thì các ngày sau hiện \"quá hạn\" (tối đa 30 ngày). Sửa lịch không lên phiên bản mẫu.","计划当天，设备点检表会多出\"今日保养\"部分；未做的项目后续几天显示\"逾期\"（最多30天）。修改计划不会升模板版本。"],"tpl.plan_dates":["Ngày kế hoạch","计划日期"],"tpl.plan_n":["{N} ngày","{N} 天"],"tpl.plan_none":["Chưa có lịch","暂无计划"],"tpl.plan_edit":["Sửa lịch","修改计划"],"tpl.plan_edit_hint":["Chạm ngày để thêm/bỏ. Lịch theo Kế hoạch bảo trì năm (Word) — nên làm đúng ngày KH.","点击日期添加/取消。按年度维护计划（Word）——建议按计划日期执行。"],"pmr.nav":["Kế hoạch – Thực hiện","计划与执行"],"pmr.title":["KẾ HOẠCH – THỰC HIỆN BẢO DƯỠNG ĐỊNH KỲ NĂM {Y}","{Y}年定期保养计划与执行"],"pmr.hint":["Việc bảo dưỡng làm ở Checksheet theo Kế hoạch năm: mỗi ô là một ngày kế hoạch (số ngày), ký hiệu = kết quả. Để đặt cạnh bản Kế hoạch bảo trì năm khi đánh giá.","在点检表执行的年度计划保养：每格为一个计划日（日期），符号=执行结果。评审时可与年度维护计划放在一起。"],"pmr.year":["Năm","年份"],"pmr.year_n":["Năm {Y}","{Y}年"],"pmr.print":["In (khổ ngang)","打印（横向）"],"pmr.need_network":["Báo cáo Kế hoạch – Thực hiện cần mạng (máy chủ tính cả năm).","计划与执行报表需要网络（由服务器统计全年）。"],"pmr.migrate":["Máy chủ chưa chạy migrateSchema (schema 1.5.0) — Quản trị chạy migrateSchema trong Apps Script rồi thử lại.","服务器尚未运行migrateSchema（schema 1.5.0）——请管理员在Apps Script中运行migrateSchema后重试。"],"pmr.none":["Chưa có máy nào gán biểu có lịch bảo dưỡng trong năm này.","本年度尚无分配了带保养计划表单的设备。"],"pmr.generated":["Lập lúc {D}","生成于 {D}"],"pmr.t_plan":["Đợt kế hoạch","计划次数"],"pmr.pct":["Đúng hạn (đã tới hạn)","按时完成率（已到期）"],"pmr.on_time":["Đúng ngày","按时"],"pmr.month_short":["T{M}","{M}月"],"pmr.done_on":["làm {D}","执行 {D}"],"pmr.form":["Biểu","表单"],"pmr.plan_date":["Ngày KH","计划日期"],"pmr.status":["Trạng thái","状态"],"pmr.done_date":["Ngày làm","执行日期"],"pmr.late_days":["Muộn (ngày)","延迟（天）"],"pmr.by":["Người làm","执行人"],"pmr.sym":["Ký hiệu","符号"],"pmr.src":["Làm ở","执行处"],"pmr.src_all":["Mọi nơi làm (Checksheet + M&E)","全部（点检表 + M&E）"],"pmr.src_CS":["Làm ở Checksheet","在点检表执行"],"pmr.src_ME":["Làm ở M&E","在M&E执行"],"pmr.hint_me":["Việc bảo dưỡng theo Kế hoạch năm: phần làm ở Checksheet (ghi trong biểu) và phần làm ở M&E (nhãn M&E — phiếu bảo trì, chỉ đọc từ app M&E). Mỗi ô là một ngày kế hoạch (số ngày), ký hiệu = kết quả. Để đặt cạnh bản Kế hoạch bảo trì năm khi đánh giá.","按年度计划的保养：在点检表执行的部分（记录在表单中）和在M&E执行的部分（标M&E——维护工单，从M&E应用只读）。每格为一个计划日（日期），符号=执行结果。评审时可与年度维护计划放在一起。"],"pmr.me_at":["Phần M&E đọc từ app M&E lúc {D} (làm và ghi ở app M&E).","M&E部分于 {D} 从M&E应用读取（在M&E应用执行和记录）。"],"pmr.me_refresh":["Đọc lại lịch M&E","重新读取M&E计划"],"pmr.me_not_linked":["Chưa nối M&E nên báo cáo chưa có phần việc làm ở M&E (Tài khoản → Quản trị → Kết nối M&E).","尚未连接M&E，报表暂无在M&E执行的部分（账户 → 管理 → 连接M&E）。"],"pmr.me_old":["Chưa đọc được lịch bảo dưỡng M&E: máy chủ M&E chưa có cửa đọc lịch (cần M&E bản d4.54 — dán Code.gs M&E + Phiên bản mới, hướng dẫn M&E Phần AT).","暂无法读取M&E保养计划：M&E服务器尚无计划读取接口（需M&E d4.54版——粘贴M&E的Code.gs并发布新版本，见M&E指南AT部分）。"],"pmr.me_fail":["Chưa đọc được lịch bảo dưỡng M&E ({C}) — đợi ít phút rồi bấm Đọc lại lịch M&E.","暂无法读取M&E保养计划（{C}）——请稍后点击重新读取M&E计划。"],"pmr.me_stale":["M&E không trả lời — đang hiện lịch M&E đọc lúc {D}.","M&E无响应——显示 {D} 读取的M&E计划。"],"pmr.me_wo":["Phiếu M&E","M&E工单"],"pmr.me_only":["chỉ có việc làm ở M&E","仅有在M&E执行的工作"],"pmr.me_stopped":["kế hoạch đã ngừng","计划已停用"],"pmr.extra":["ngoài lịch","计划外"],"pmr.extra_legend":["phiếu M&E ngoài lịch (không tính vào đợt kế hoạch)","计划外M&E工单（不计入计划次数）"],"pmr.cycle_plan":["Theo KH","按计划"],"mepm.title":["Bảo dưỡng ở M&E","M&E保养"],"mepm.hint":["Việc này làm và ghi ở app M&E (phiếu bảo trì). Ở đây chỉ để biết, không cần tích.","此项在M&E应用执行和记录（维护工单）。此处仅供了解，无需勾选。"],"mepm.tag":["Việc M&E {N}","M&E工作 {N}"],"mepm.k_today":["Hôm nay","今天"],"mepm.k_done":["Đã làm {D}","已完成 {D}"],"mepm.k_soon":["Sắp tới {D}","即将 {D}"],"mepm.no_wo":["M&E chưa lập phiếu","M&E尚未开工单"],"mepm.more_over":["(+{N} đợt trước chưa làm)","（另有 {N} 次未做）"],"mepm.wo":["phiếu {C}","工单 {C}"],"mepm.steps_n":["{N} bước","{N} 个步骤"],"pm_st.DONE":["Làm đúng ngày","按期完成"],"pm_st.LATE":["Làm muộn","延迟完成"],"pm_st.MISSED":["Bỏ (không làm)","漏做"],"pm_st.OVERDUE":["Quá hạn chưa làm","逾期未做"],"pm_st.DUE":["Hôm nay","今天"],"pm_st.PLANNED":["Chưa tới","未到期"],"pm_st.CANCELLED":["Đã hủy","已取消"],"audit_grp.archive":["Lưu trữ năm","按年归档"],"arc.title":["Lưu trữ năm","按年归档"],"arc.intro":["Chuyển dữ liệu phát sinh hằng ngày của năm cũ sang một tệp lưu trữ trên Drive để app không chậm dần. App giữ năm nay và năm trước. Dữ liệu được chép sang tệp lưu trữ trước, rồi mới xóa khỏi bảng chính.","将旧年份的日常数据转移到云端硬盘上的归档文件，避免应用随时间变慢。应用保留今年和去年的数据。先复制到归档文件，再从主表中删除。"],"arc.moves":["Chuyển sang tệp lưu trữ","转入归档文件"],"arc.m1":["Lượt kiểm, bất thường đã xử lý, lý do bỏ sót, xác nhận ngày của năm đó (lượt kiểm còn Không đạt chưa xử lý thì giữ lại)","该年的点检记录、已处理的异常、漏检原因、日确认（仍有未处理不合格的点检记录保留）"],"arc.m2":["Chỉ số điện nước của năm đó — giữ lần đọc cuối năm mỗi đồng hồ và mốc gốc để tính tiếp","该年的水电读数——保留每块表年末最后一次读数和起始读数以便继续计算"],"arc.m3":["Dòng ảnh của lượt kiểm, chỉ số đã chuyển (tệp ảnh vẫn ở Drive)","已转移点检记录、读数的照片记录行（照片文件仍在云端硬盘）"],"arc.m4":["Nhật ký thao tác, thao tác đã xong","操作日志、已完成的操作"],"arc.keeps":["Giữ nguyên trong app","保留在应用中"],"arc.k1":["Thiết bị, khu vực, mẫu checksheet, gán máy, lịch bảo dưỡng","设备、区域、点检表模板、设备分配、保养计划"],"arc.k2":["Đồng hồ, giai đoạn, sự kiện đồng hồ, chốt tháng, cách xử lý thất thoát","计量表、阶段、计量表事件、月度结账、损耗处理措施"],"arc.k3":["PDF Hồ sơ tháng đã in (Drive HoSo) — bản giấy cho ISO","已打印的月度档案PDF（云端硬盘 HoSo）——供ISO审核的纸质版"],"arc.when":["Năm cũ lưu trữ được từ 01/01 của năm thứ hai sau đó (vd năm 2026 từ 01/01/2028). Lưu trữ lần lượt từ năm cũ nhất. Nên chạy ngoài giờ ghi phiếu; mất vài phút; máy chủ tự sao lưu trước khi chuyển.","旧年份自其后第二年的1月1日起可归档（例如2026年自2028年1月1日起）。按从旧到新的顺序归档。建议在非录入时间运行；需要几分钟；服务器在转移前自动备份。"],"arc.after":["Sau khi lưu trữ, Bảng tháng, báo cáo, Hồ sơ tháng, Kế hoạch – Thực hiện và báo cáo điện nước của năm đó không xem trong app được nữa — xem tệp lưu trữ (sheet Tổng kết) hoặc PDF Hồ sơ tháng đã in. Không ghi, sửa dữ liệu của năm đó được nữa.","归档后，该年的月表、报表、月度档案、计划–执行和水电报表不能再在应用中查看——请查看归档文件（汇总工作表）或已打印的月度档案PDF。该年的数据也不能再录入或修改。"],"arc.until":["Đã lưu trữ dữ liệu trước ngày {D}","已归档{D}之前的数据"],"arc.years":["Năm có thể lưu trữ","可归档的年份"],"arc.year_n":["Năm {Y}","{Y}年"],"arc.start":["Lưu trữ năm {Y}","归档{Y}年"],"arc.from":["Lưu trữ được từ {D}","自{D}起可归档"],"arc.after_prev":["Lưu trữ năm trước đó trước","请先归档前一年"],"arc.kept_runs":["Giữ lại trong app {N} lượt kiểm còn Không đạt chưa xử lý (tuần vắt sang năm sau cũng giữ).","应用中保留{N}条仍有未处理不合格的点检记录（跨入次年的周也保留）。"],"arc.kept_readings":["Giữ lại trong app {N} chỉ số (lần đọc cuối năm mỗi đồng hồ, mốc gốc, số do sự kiện, chỉ số cần xem lại).","应用中保留{N}条读数（每块表年末最后一次、起始读数、事件读数、待复核读数）。"],"arc.miss_dossier":["Tháng chưa in đủ Hồ sơ tháng của năm {Y}: {M}. Nên in trước khi lưu trữ (Báo cáo → Hồ sơ tháng) — sau khi lưu trữ không in được nữa.","{Y}年尚未完整打印月度档案的月份：{M}。建议归档前先打印（报表 → 月度档案）——归档后无法再打印。"],"arc.all_dossier_n":["Đã in {N} Hồ sơ tháng, đủ 12 tháng.","已打印{N}份月度档案，12个月齐全。"],"arc.none":["Chưa có năm nào để lưu trữ. Năm {Y} lưu trữ được từ {D}.","暂无可归档的年份。{Y}年自{D}起可归档。"],"arc.archived":["Đã lưu trữ","已归档"],"arc.archived_none":["Chưa lưu trữ năm nào.","尚未归档任何年份。"],"arc.open_file":["Mở tệp lưu trữ","打开归档文件"],"arc.file_hint":["Tệp lưu trữ CS_LuuTru_<năm> nằm trong thư mục LuuTru của app trên Drive, mở bằng tài khoản Google của máy chủ Checksheet (tải Excel: Tệp → Tải xuống).","归档文件 CS_LuuTru_<年> 位于云端硬盘应用的 LuuTru 文件夹，请使用点检表服务器的Google账号打开（下载Excel：文件 → 下载）。"],"arc.t.runs":["Lượt kiểm","点检记录"],"arc.t.abnormals":["Bất thường đã xử lý","已处理的异常"],"arc.t.missed":["Lý do bỏ sót","漏检原因"],"arc.t.confirms":["Xác nhận ngày","日确认"],"arc.t.readings":["Chỉ số điện nước","水电读数"],"arc.t.photos":["Ảnh (dòng hồ sơ)","照片（记录行）"],"arc.t.audit":["Nhật ký thao tác","操作日志"],"arc.t.ops":["Thao tác đã xong","已完成的操作"],"arc.confirm_title":["Lưu trữ năm {Y}?","归档{Y}年？"],"arc.confirm_body":["Máy chủ sẽ sao lưu, tạo tệp lưu trữ năm {Y}, chép dữ liệu sang rồi xóa khỏi bảng chính. Không làm lại được trong app (khôi phục bằng bản sao lưu). Giữ trang này mở tới khi xong.","服务器将备份、创建{Y}年归档文件、复制数据后从主表删除。应用内无法撤销（可用备份恢复）。请保持本页面打开直至完成。"],"arc.run_title":["Đang lưu trữ năm {Y}","正在归档{Y}年"],"arc.phase.BACKUP":["Sao lưu toàn bộ dữ liệu","备份全部数据"],"arc.phase.SUMMARY":["Tạo tệp lưu trữ, tổng kết năm","创建归档文件、年度汇总"],"arc.phase.RUNS":["Chuyển lượt kiểm","转移点检记录"],"arc.phase.ABNORMALS":["Chuyển bất thường đã xử lý","转移已处理的异常"],"arc.phase.MISSED":["Chuyển lý do bỏ sót","转移漏检原因"],"arc.phase.CONFIRMS":["Chuyển xác nhận ngày","转移日确认"],"arc.phase.READINGS":["Chuyển chỉ số điện nước","转移水电读数"],"arc.phase.DOCUMENTS":["Chuyển dòng ảnh","转移照片记录"],"arc.phase.AUDIT":["Chuyển nhật ký thao tác","转移操作日志"],"arc.phase.OPERATIONS":["Chuyển thao tác đã xong","转移已完成的操作"],"arc.running_hint":["Đang chạy — giữ trang này mở. Đóng trang thì mở lại và bấm Chạy tiếp.","正在运行——请保持本页面打开。关闭后重新打开并点击“继续运行”。"],"arc.continue":["Chạy tiếp","继续运行"],"arc.retry":["Chạy lại","重新运行"],"arc.done":["Đã lưu trữ xong năm {Y}","{Y}年归档完成"],"arc.failed":["Lưu trữ bị dừng do lỗi. Dữ liệu đã chép không mất; bấm Chạy lại để làm tiếp.","归档因错误停止。已复制的数据不会丢失；点击“重新运行”继续。"],"arc.col.month":["Tháng","月份"],"arc.col.code":["Số hồ sơ","档案编号"],"arc.col.printed":["In lúc","打印时间"],"arc.col.by":["Người in","打印人"],"arc.col.scope":["Phạm vi","范围"],"arc.col.locked":["Bản chốt","结账版"],"arc.col.file":["Tên tệp","文件名"],"arc.col.link":["Liên kết","链接"],"arc.no_dossier":["Tháng chưa in đủ Hồ sơ tháng","未完整打印月度档案的月份"],"arc.all_dossier":["Đủ Hồ sơ tháng 12 tháng","12个月月度档案齐全"],"arc.col.machine_code":["Mã máy","设备编号"],"arc.col.machine":["Thiết bị","设备"],"arc.col.area":["Khu vực","区域"],"arc.col.form":["Mã biểu","表单编号"],"arc.col.template":["Mẫu checksheet","点检表模板"],"arc.col.year_total":["Cả năm","全年"],"arc.col.runs_fail":["Lượt có Không đạt","含不合格的记录"],"arc.none_runs":["Năm này không có lượt kiểm","该年没有点检记录"],"arc.runs_note":["Số trong ô = số lượt kiểm đã lưu trong tháng. Chi tiết từng lượt ở sheet Runs; bảng kiểm từng máy xem ở PDF Hồ sơ tháng.","单元格中的数字 = 当月已保存的点检记录数。每条记录详情见 Runs 工作表；各设备点检表见月度档案PDF。"],"arc.col.meter_code":["Mã đồng hồ","计量表编号"],"arc.col.meter":["Đồng hồ","计量表"],"arc.col.utility":["Loại","类型"],"arc.col.parent":["Đồng hồ tổng","总表"],"arc.col.unit":["Đơn vị","单位"],"arc.none_meters":["Năm này không có chỉ số điện nước","该年没有水电读数"],"arc.meter_note":["— = thiếu số đo đầu/cuối kỳ (không nội suy). Chỉ số từng lần đọc ở sheet MeterReadings.","— = 缺期初/期末读数（不插值）。每次读数见 MeterReadings 工作表。"],"arc.info.cutoff":["Dữ liệu trước ngày","截止日期之前的数据"],"arc.info.started":["Bắt đầu","开始"],"arc.info.finished":["Xong","完成"],"arc.info.by":["Người chạy","执行人"],"arc.info.backup":["Bản sao lưu trước khi chuyển","归档前备份"],"arc.info.server":["Máy chủ","服务器"],"arc.info.moved":["Đã chuyển","已转移"],"rpt.legend_me":["hàng ghi M&E = việc bảo dưỡng làm ở app M&E: ô trắng = ngày theo kế hoạch, ✓ = ngày làm, – = quá hạn/bỏ, ⊘ = đã hủy","标注M&E的行=在M&E应用完成的保养：白格=计划日期，✓=完成日期，– =逾期/未做，⊘=已取消"],"rpt.me_title":["Bảo dưỡng làm ở M&E trong tháng","本月在M&E完成的保养"],"rpt.me_cycle":["Chu kỳ","周期"],"rpt.me_plan_date":["Ngày KH","计划日期"],"rpt.me_done_date":["Ngày làm","完成日期"],"rpt.me_by":["Người làm","执行人"],"rpt.me_wo":["Phiếu M&E","M&E工单"],"rpt.me_unread":["Chưa đọc được lịch bảo dưỡng M&E ({E}) — phần B chưa có việc làm ở M&E","未能读取M&E保养计划（{E}）——B部分未包含M&E的保养"],"rpt.me_stale":["Lịch bảo dưỡng M&E: dùng bản đọc trước (M&E chưa trả lời)","M&E保养计划：使用上次读取的数据（M&E未响应）"],"rp.me_in_pdf":["Các việc này in vào phần B của biểu (hàng ghi M&E).","这些保养打印在表单B部分（标注M&E的行）。"],"bf.nav":["Biểu mẫu trống","空白表单"],"bf.revision":["Phiên bản","版本"],"bf.freq":["Tần suất","频率"],"bf.year":["Năm","年份"],"bf.checked_by":["Người kiểm tra","点检人"],"bf.applies":["Áp dụng cho","适用设备"],"bf.legend":["Cách ghi: số đo ghi giá trị; ✓ Đạt; ✗ Không đạt (ghi vào bảng bất thường); – không kiểm (ghi lý do)","填写方法：测量值填数值；✓ 合格；✗ 不合格（填入异常表）；– 未点检（注明原因）"],"bf.legend_pm":["B = bảo dưỡng định kỳ theo chu kỳ: ghi ký hiệu vào ngày làm","B=按周期定期保养：在保养当天填写符号"],"bf.legend_pm_plan":["B = bảo dưỡng định kỳ: ô trắng = ngày theo kế hoạch, ghi ký hiệu vào ngày làm","B=定期保养：白格=计划日期，在保养当天填写符号"],"bf.legend_off":["ô xám = ngày nghỉ, không phải kiểm","灰色=休息日，无需点检"],"bf.guide_title":["Hướng dẫn kiểm tra từng hạng mục","各项目点检方法"],"bf.col_how":["Cách kiểm tra","点检方法"],"bf.hint":["Biểu mẫu trống của từng biểu (như biểu giấy, chưa ghi số liệu các ngày) để lưu bộ biểu mẫu ISO: logo, tên biểu, mã biểu, phiên bản, đủ hạng mục kiểm tra và bảo dưỡng định kỳ, tiêu chuẩn, chu kỳ, cột ngày, ký hiệu, bảng bất thường, ô ký. Mỗi hệ (vd máy nén khí) dùng chung một biểu.","各表单的空白表单（与纸质表单相同，未填写每日数据），用于ISO表单存档：公司标志、表单名称、表单编号、版本、全部点检及定期保养项目、标准、周期、日期栏、符号、异常表、签名栏。每个系统（如空压机）共用一张表单。"],"bf.month_opt":["Tháng in trên biểu","表单月份"],"bf.month_none":["Để trống (dùng tháng nào cũng được)","留空（任何月份通用）"],"bf.n_items":["{A} kiểm tra · {B} bảo dưỡng","{A}项点检·{B}项保养"],"bf.n_macs":["{N} thiết bị đang dùng","{N}台设备使用"],"bf.download":["Tải biểu mẫu","下载表单"],"bf.no_code":["chưa có mã biểu","未设表单编号"],"bf.no_code_hint":["Biểu chưa có mã thì ô Mã biểu để trống để ghi tay. Bấm Tự điền mã biểu (biểu của bộ soạn sẵn lấy mã KB-01…, HN-01…; biểu tự tạo lấy KB tiếp theo), hoặc tự ghi ở Mẫu checksheet → Sửa → Mã biểu mẫu. Biểu mới tạo được cấp mã tự động.","未设编号的表单，编号栏留空供手写。点击“自动填写表单编号”（预设表单使用KB-01…、HN-01…；自建表单使用下一个KB编号），或在 点检模板 → 编辑 → 表单编号 中自行填写。新建表单自动分配编号。"],"bf.fill_btn":["Tự điền mã biểu ({N} biểu)","自动填写表单编号（{N}张）"],"bf.filled":["Đã điền mã cho {N} biểu","已为{N}张表单填写编号"],"bf.ready":["Biểu mẫu {C} đã sẵn sàng","表单{C}已生成"],"bf.none":["Chưa có mẫu checksheet đang dùng","暂无使用中的点检模板"]};
