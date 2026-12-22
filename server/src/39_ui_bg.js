/* 39_ui_bg: ảnh nền trang đăng nhập và trang chủ do Quản trị thay trong app (d1.23, người dùng yêu cầu 09/12/2026).
 * Ảnh của công ty không để trong repo (repo công khai): tệp riêng tư trong thư mục dữ liệu app trên Drive, SystemState giữ
 * ID tệp + mã phiên bản (rev = băm nội dung). Chưa đặt ảnh thì app dùng ảnh mặc định trong assets/bg.
 * Trang đăng nhập hiện trước khi có phiên → settings.bg.get là action công khai (chỉ trả ảnh nền, không có dữ liệu nghiệp vụ).
 * App giữ ảnh trên máy theo rev; rev mới đi kèm system.getPublicState (màn đăng nhập), trang đầu sync.bootstrap và sync.changes
 * nên đổi ảnh không làm app tải lại dữ liệu. Không đổi settings_rev. */

var UI_BG_SLOTS_ = { login: 1, home: 1 };
var UI_BG_MAX_BYTES_ = 1572864; // 1,5 MB (app thu nhỏ còn cạnh dài 1920 px trước khi gửi)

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

function uiBgSlot_(p) {
  var slot = String((p && p.slot) || '');
  if (!own_(UI_BG_SLOTS_, slot)) throw validationError_([fieldError_('slot', 'INVALID_VALUE')]);
  return slot;
}

/** settings.bg.get {slot: login | home} — công khai. {slot, rev: ''} khi dùng ảnh mặc định hoặc tệp đã mất */
function uiBgGet_(req) {
  var slot = uiBgSlot_(req.payload);
  var m = uiBgMeta_(slot);
  if (!m) return { slot: slot, rev: '' };
  try {
    var f = DriveApp.getFileById(String(m.id));
    if (f.isTrashed()) return { slot: slot, rev: '' };
    var b = f.getBlob();
    return { slot: slot, rev: String(m.rev), mime_type: b.getContentType(), content_b64: b64_(b.getBytes()) };
  } catch (e) { return { slot: slot, rev: '' }; }
}

/**
 * settings.bg.set {slot, content_b64, mime_type: image/jpeg | image/png} hoặc {slot, remove: true} (về ảnh mặc định) — Quản trị, PIN.
 * Cùng nội dung với ảnh đang dùng → trả luôn, không tạo tệp mới.
 */
function uiBgSet_(ctx) {
  var p = ctx.req.payload || {};
  var slot = uiBgSlot_(p);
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
  if (p.remove === true) {
    save(null, { rev: '' });
    if (old) { try { trashQuietly_(DriveApp.getFileById(String(old.id))); } catch (e) { /* bỏ qua */ } }
    return { slot: slot, rev: '' };
  }
  var errs = [];
  if (p.mime_type !== 'image/png' && p.mime_type !== 'image/jpeg') errs.push(fieldError_('mime_type', 'FILE_TYPE'));
  if (typeof p.content_b64 !== 'string' || !p.content_b64) errs.push(fieldError_('content_b64', 'REQUIRED'));
  if (errs.length) throw validationError_(errs);
  var bytes;
  try { bytes = b64d_(p.content_b64); } catch (e) { throw validationError_([fieldError_('content_b64', 'INVALID_VALUE')]); }
  if (!bytes.length) throw validationError_([fieldError_('content_b64', 'REQUIRED')]);
  if (bytes.length > UI_BG_MAX_BYTES_) throw validationError_([fieldError_('content_b64', 'FILE_TOO_LARGE')]);
  if (!magicOk_(bytes, p.mime_type)) throw validationError_([fieldError_('mime_type', 'FILE_TYPE')]);
  var rev = b64url_(sha256_(bytes)).slice(0, 16);
  if (old && old.rev === rev) {
    try { if (!DriveApp.getFileById(String(old.id)).isTrashed()) return { slot: slot, rev: rev }; } catch (e) { /* tạo lại */ }
  }
  var file = appFolder_().createFile(Utilities.newBlob(bytes, p.mime_type, 'bg-' + slot + '.' + DOC_MIME_[p.mime_type].ext));
  try {
    save({ id: file.getId(), rev: rev, mime: p.mime_type }, { rev: rev, bytes: bytes.length, mime_type: p.mime_type });
  } catch (e) {
    trashQuietly_(file);
    throw e;
  }
  if (old && old.id !== file.getId()) { try { trashQuietly_(DriveApp.getFileById(String(old.id))); } catch (e2) { /* bỏ qua */ } }
  return { slot: slot, rev: rev };
}
