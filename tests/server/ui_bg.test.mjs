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
  assert.deepEqual(b.bg, { login: r.data.rev, home: '' });
  assert.equal(b.settings_rev, settingsRev0);
  const ch = ok(owner.call('sync.changes', { cursor: Number(cursor0), limit: 500 })).data;
  assert.deepEqual(ch.bg, { login: r.data.rev, home: '' });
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
