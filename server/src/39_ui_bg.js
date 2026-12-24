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
