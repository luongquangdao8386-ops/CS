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
  // Hai tệp bảo dưỡng năm để lưu hồ sơ (d1.58): tờ kế hoạch chung của hệ máy; hồ sơ thực hiện của từng máy — chỉ đọc, khu vực mình
  'pm.planPdf|1|net|R',
  'pm.machinePdf|1|net|R',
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
