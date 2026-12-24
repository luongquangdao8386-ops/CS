// d1.23: ảnh nền trang đăng nhập / trang chủ — Quản trị đổi (PIN), lấy công khai cho màn đăng nhập, phiên bản đi kèm
// trạng thái công khai, bootstrap và changes; đổi ảnh không làm app tải lại dữ liệu (settings_rev không đổi)
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, makeClient, fakeJpegB64, fakePngB64, OWNER_PIN } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);

test('settings.bg: Quản trị đặt ảnh (PIN) → lấy công khai không cần đăng nhập; phiên bản trong trạng thái công khai, bootstrap, changes; về mặc định', () => {
  const env = freshServer({ now: '2026-12-09T08:00:00+07:00' });
  const owner = ownerClient(env);
  const anon = makeClient(env);
  // Chưa đặt: ảnh mặc định
  assert.deepEqual(ok(anon.call('system.getPublicState', {})).data.bg, { login: '', home: '' });
  assert.deepEqual(ok(anon.call('settings.bg.get', { slot: 'login' })).data, { slot: 'login', rev: '' });
  assert.equal(errCode(anon.call('settings.bg.get', { slot: 'x' })), 'INVALID_VALUE');
  // Đặt ảnh: cần PIN
  const img = fakeJpegB64(5000);
  assert.equal(owner.write('settings.bg.set', { slot: 'login', content_b64: img, mime_type: 'image/jpeg' }).code, 'REAUTH_REQUIRED');
  ok(owner.pin(OWNER_PIN));
  const settingsRev0 = ok(owner.call('sync.bootstrap', {})).data.settings_rev;
  const cursor0 = ok(owner.call('sync.bootstrap', {})).data.sync_cursor;
  const r = ok(owner.write('settings.bg.set', { slot: 'login', content_b64: img, mime_type: 'image/jpeg' }));
  assert.equal(r.data.slot, 'login');
  assert.match(r.data.rev, /^[A-Za-z0-9_-]{16}$/);
  // Cùng ảnh lần nữa: không tạo tệp mới
  assert.equal(ok(owner.write('settings.bg.set', { slot: 'login', content_b64: img, mime_type: 'image/jpeg' })).data.rev, r.data.rev);
  env.g.dbReset_();
  // Người chưa đăng nhập lấy được ảnh (màn đăng nhập)
  const g = ok(anon.call('settings.bg.get', { slot: 'login' })).data;
  assert.equal(g.rev, r.data.rev);
  assert.equal(g.mime_type, 'image/jpeg');
  assert.equal(g.content_b64, img);
  assert.deepEqual(ok(anon.call('system.getPublicState', {})).data.bg, { login: r.data.rev, home: '' });
  // App đã đăng nhập: bootstrap và changes báo phiên bản; settings_rev không đổi (không tải lại dữ liệu)
  const b = ok(owner.call('sync.bootstrap', {})).data;
  assert.deepEqual(b.bg, { login: r.data.rev, home: '', video: '' });
  assert.equal(b.settings_rev, settingsRev0);
  const ch = ok(owner.call('sync.changes', { cursor: Number(cursor0), limit: 500 })).data;
  assert.deepEqual(ch.bg, { login: r.data.rev, home: '', video: '' });
  assert.equal(ch.settings_rev, settingsRev0);
  // Nhật ký thao tác
  const au = env.rows('AuditLogs').filter((a) => a.action === 'settings.bg.set');
  assert.equal(au.length, 1);
  assert.equal(au[0].entity_id, 'bg_login');
  // Ảnh trang chủ PNG; đổi ảnh đăng nhập → tệp cũ vào thùng rác
  const png = ok(owner.write('settings.bg.set', { slot: 'home', content_b64: fakePngB64(3000), mime_type: 'image/png' })).data;
  const img2 = fakeJpegB64(6000);
  const r2 = ok(owner.write('settings.bg.set', { slot: 'login', content_b64: img2, mime_type: 'image/jpeg' })).data;
  assert.notEqual(r2.rev, r.data.rev);
  env.g.dbReset_();
  assert.deepEqual(ok(anon.call('system.getPublicState', {})).data.bg, { login: r2.rev, home: png.rev });
  assert.equal(ok(anon.call('settings.bg.get', { slot: 'login' })).data.content_b64, img2);
  // Về ảnh mặc định
  assert.deepEqual(ok(owner.write('settings.bg.set', { slot: 'login', remove: true })).data, { slot: 'login', rev: '' });
  env.g.dbReset_();
  assert.deepEqual(ok(anon.call('system.getPublicState', {})).data.bg, { login: '', home: png.rev });
  assert.equal(ok(anon.call('settings.bg.get', { slot: 'login' })).data.rev, '');
});

test('settings.bg.set: chỉ Quản trị; kiểm loại tệp, nội dung, cỡ', () => {
  const env = freshServer({ now: '2026-12-09T08:00:00+07:00' });
  const owner = ownerClient(env);
  const tbp = userClient(env, 'TBP1', 3, '583920');
  ok(tbp.pin('583920'));
  assert.equal(errCode(tbp.write('settings.bg.set', { slot: 'home', content_b64: fakeJpegB64(), mime_type: 'image/jpeg' })), 'FORBIDDEN');
  ok(owner.pin(OWNER_PIN));
  const set = (p) => owner.write('settings.bg.set', { slot: 'home', ...p });
  assert.equal(errCode(set({ content_b64: fakeJpegB64(), mime_type: 'image/gif' })), 'FILE_TYPE');
  assert.equal(errCode(set({ content_b64: fakePngB64(), mime_type: 'image/jpeg' })), 'FILE_TYPE', 'nội dung không khớp loại');
  assert.equal(errCode(set({ mime_type: 'image/jpeg' })), 'REQUIRED');
  assert.equal(errCode(set({ content_b64: fakeJpegB64(1700000), mime_type: 'image/jpeg' })), 'FILE_TOO_LARGE');
  assert.equal(errCode(owner.write('settings.bg.set', { slot: 'menu', remove: true })), 'INVALID_VALUE');
});

/* ---------------- d1.55: video nền đăng nhập + màn chờ ---------------- */
/** MP4 giả: hộp ftyp ở byte 4–7, còn lại là nội dung bất kỳ */
function fakeMp4B64(size = 4000, seed = 7) {
  const b = Buffer.alloc(size, seed);
  b.writeUInt32BE(24, 0); b.write('ftypisom', 4, 'latin1');
  return b.toString('base64');
}

test('settings.bg video: Quản trị đặt (PIN) → chỉ người đã đăng nhập lấy được; người lạ không lấy được, không biết có video; bỏ video xóa cả hai tệp', () => {
  const env = freshServer({ now: '2026-12-24T08:00:00+07:00' });
  const owner = ownerClient(env);
  const viewer = userClient(env, 'XEM1', 1, '583920');
  const anon = makeClient(env);
  const vid = fakeMp4B64(50000), poster = fakeJpegB64(4000);
  const put = (p = {}) => owner.write('settings.bg.set', { slot: 'video', content_b64: vid, mime_type: 'video/mp4', poster_b64: poster, ...p });
  assert.equal(put().code, 'REAUTH_REQUIRED');
  ok(owner.pin(OWNER_PIN));
  assert.deepEqual(ok(viewer.call('settings.bg.video', {})).data, { rev: '' }, 'chưa có video');
  const settingsRev0 = ok(owner.call('sync.bootstrap', {})).data.settings_rev;
  const rev = ok(put()).data.rev;
  assert.match(rev, /^[A-Za-z0-9_-]{16}$/);
  env.g.dbReset_();
  // Người đã đăng nhập (cấp 1 Tra cứu): đủ video + ảnh cảnh đầu; máy đang giữ đúng bản thì không gửi lại
  assert.deepEqual(ok(viewer.call('settings.bg.video', {})).data, { rev, mime_type: 'video/mp4', content_b64: vid, poster_b64: poster });
  assert.deepEqual(ok(viewer.call('settings.bg.video', { have: rev })).data, { rev, same: true });
  assert.equal(ok(viewer.call('sync.bootstrap', {})).data.bg.video, rev);
  const ch = ok(viewer.call('sync.changes', { cursor: 0, limit: 1 })).data;
  assert.equal(ch.bg.video, rev);
  assert.equal(ok(owner.call('sync.bootstrap', {})).data.settings_rev, settingsRev0, 'không làm app tải lại dữ liệu');
  // Riêng tư: chưa đăng nhập thì bị từ chối, ô video không lấy được qua settings.bg.get, trạng thái công khai không nhắc tới video
  assert.equal(anon.call('settings.bg.video', {}).code, 'AUTH_REQUIRED');
  assert.equal(errCode(anon.call('settings.bg.get', { slot: 'video' })), 'INVALID_VALUE');
  assert.equal(errCode(viewer.call('settings.bg.get', { slot: 'video' })), 'INVALID_VALUE');
  assert.ok(!JSON.stringify(anon.call('system.getPublicState', {})).includes(rev));
  assert.deepEqual(ok(anon.call('system.getPublicState', {})).data.bg, { login: '', home: '' });
  // Cùng video lần nữa: không tạo tệp, không thêm nhật ký
  const meta = () => JSON.parse(env.g.readState_().map['ui_bg.video'] || 'null');
  const m1 = meta();
  assert.equal(ok(put()).data.rev, rev);
  env.g.dbReset_();
  assert.deepEqual(meta(), m1);
  assert.equal(env.rows('AuditLogs').filter((a) => a.action === 'settings.bg.set').length, 1);
  // Thay video khác: hai tệp cũ vào thùng rác
  const trashed = (id) => env.g.DriveApp.getFileById(id).isTrashed();
  const rev2 = ok(put({ content_b64: fakeMp4B64(60000, 9) })).data.rev;
  env.g.dbReset_();
  assert.notEqual(rev2, rev);
  assert.ok(trashed(m1.id) && trashed(m1.poster));
  const m2 = meta();
  assert.ok(!trashed(m2.id) && !trashed(m2.poster));
  // Mất ảnh cảnh đầu trên Drive: coi như không có video; tải lại cùng video thì tạo lại đủ
  env.g.DriveApp.getFileById(m2.poster).setTrashed(true);
  assert.deepEqual(ok(viewer.call('settings.bg.video', {})).data, { rev: '' });
  assert.equal(ok(put({ content_b64: fakeMp4B64(60000, 9) })).data.rev, rev2);
  env.g.dbReset_();
  assert.equal(ok(viewer.call('settings.bg.video', {})).data.rev, rev2);
  // Bỏ video
  const m3 = meta();
  assert.deepEqual(ok(owner.write('settings.bg.set', { slot: 'video', remove: true })).data, { slot: 'video', rev: '' });
  env.g.dbReset_();
  assert.ok(trashed(m3.id) && trashed(m3.poster));
  assert.equal(ok(viewer.call('sync.bootstrap', {})).data.bg.video, '');
  assert.deepEqual(ok(viewer.call('settings.bg.video', {})).data, { rev: '' });
});

test('settings.bg.set video: kiểm loại, cỡ, nội dung, thiếu ảnh cảnh đầu; sai thì không để lại tệp trên Drive; chỉ Quản trị', () => {
  const env = freshServer({ now: '2026-12-24T08:00:00+07:00' });
  const owner = ownerClient(env);
  const tbp = userClient(env, 'TBP1', 3, '583920');
  ok(tbp.pin('583920'));
  const good = { slot: 'video', content_b64: fakeMp4B64(), mime_type: 'video/mp4', poster_b64: fakeJpegB64() };
  assert.equal(errCode(tbp.write('settings.bg.set', good)), 'FORBIDDEN');
  ok(owner.pin(OWNER_PIN));
  const errs = (p) => { const r = owner.write('settings.bg.set', { ...good, ...p }); assert.equal(r.ok, false); return (r.errors || []).map((e) => [e.field, e.code]); };
  assert.deepEqual(errs({ mime_type: 'video/quicktime' }), [['mime_type', 'FILE_TYPE']]);
  assert.deepEqual(errs({ mime_type: 'image/jpeg', content_b64: fakeJpegB64() }), [['mime_type', 'FILE_TYPE']], 'ô video không nhận ảnh');
  assert.deepEqual(errs({ content_b64: Buffer.alloc(4000, 1).toString('base64') }), [['mime_type', 'FILE_TYPE']], 'không phải MP4');
  assert.deepEqual(errs({ content_b64: fakeMp4B64(3 * 1048576 + 1) }), [['content_b64', 'FILE_TOO_LARGE']]);
  assert.deepEqual(errs({ content_b64: undefined }), [['content_b64', 'REQUIRED']]);
  assert.deepEqual(errs({ poster_b64: undefined }), [['poster_b64', 'REQUIRED']]);
  assert.deepEqual(errs({ poster_b64: fakePngB64() }), [['poster_b64', 'FILE_TYPE']]);
  assert.deepEqual(errs({ poster_b64: fakeJpegB64(1700000) }), [['poster_b64', 'FILE_TOO_LARGE']]);
  // Video không lọt vào ô ảnh
  assert.equal(errCode(owner.write('settings.bg.set', { ...good, slot: 'login' })), 'FILE_TYPE');
  env.g.dbReset_();
  assert.equal(env.g.readState_().map['ui_bg.video'] || '', '');
  // Đúng 3 MB vẫn nhận
  assert.equal(owner.write('settings.bg.set', { ...good, content_b64: fakeMp4B64(3 * 1048576) }).ok, true);
});
