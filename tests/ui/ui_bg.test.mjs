// d1.23: Quản trị → Ảnh nền: thay ảnh nền trang chủ và trang đăng nhập (iPhone), xem trước, PIN; máy khác mở trang đăng nhập
// nhận ảnh mới (lấy công khai trước khi đăng nhập); Về ảnh mặc định. Chưa đặt ảnh thì vẫn là ảnh mặc định trong assets/bg.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const NOW = '2026-12-09T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const bgOf = (page, sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).backgroundImage, sel);

async function login(page) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', OWNER_CODE);
  await page.fill('#pin', OWNER_PIN);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
async function maybePin(page) {
  try { await page.waitForSelector('.pin-input', { timeout: 3000 }); } catch (e) { return; }
  await page.fill('.pin-input', OWNER_PIN);
  await page.click('.modal .btn.primary');
}
/** Chọn ảnh cho một ô rồi bấm Lưu ở hộp xem trước */
async function upload(page, slot, file) {
  await page.setInputFiles(`input[type=file][data-slot="${slot}"]`, file);
  await page.waitForSelector('.modal .bg-prev', { timeout: 10000 });
  await page.click('.modal .btn.primary');
  await maybePin(page);
  await page.waitForFunction((s) => !document.querySelector('.modal') && document.querySelector(`[data-prev="${s}"] .bg-tag.t-navy`), slot, { timeout: 15000 });
}

test('iPhone: Quản trị đổi ảnh nền trang chủ + đăng nhập → máy khác thấy ở màn đăng nhập; Về ảnh mặc định', async () => {
  const env = freshServer({ now: NOW });
  ownerClient(env);
  const app = await openApp({ env, now: NOW, ...IPHONE, site: 'CS' });
  const { page } = app;
  let app2 = null;
  try {
    // Chưa đặt: ảnh mặc định (đường dẫn tương đối của CSS vẫn đúng khi qua biến --bg-*)
    await page.waitForSelector('.login-hero');
    assert.match(await bgOf(page, '.login-hero'), /assets\/bg\/factory\.jpg/);
    await login(page);
    assert.match(await bgOf(page, '.home-hero'), /assets\/bg\/home\.jpg/);
    // Tài khoản → Ảnh nền
    await go(page, '#/account');
    await page.waitForSelector('a[href="#/admin/background"]', { timeout: 10000 });
    await page.click('a[href="#/admin/background"]');
    await page.waitForSelector('[data-prev="home"]');
    assert.equal(await page.locator('.bg-tag.t-grey').count(), 2, 'cả hai đang là ảnh mặc định');
    assert.equal(await page.locator('[data-reset]').count(), 0);
    await page.screenshot({ path: path.join(SHOTS, 'ui-bg-admin-iphone.png') });
    // Trang chủ: dùng ảnh nhà máy làm ảnh mới (khác ảnh mặc định của trang chủ)
    await upload(page, 'home', path.join(ROOT, 'assets/bg/factory.jpg'));
    assert.ok(app.calls.includes('settings.bg.set'));
    env.g.dbReset_();
    const homeRev = env.g.uiBgRevs_().home;
    assert.ok(homeRev);
    await go(page, '#/');
    await page.waitForSelector('.home-hero');
    assert.match(await bgOf(page, '.home-hero'), /^url\("blob:/, 'trang chủ dùng ảnh vừa tải lên');
    // Trang đăng nhập
    await go(page, '#/admin/background');
    await page.waitForSelector('[data-prev="login"]');
    await upload(page, 'login', path.join(ROOT, 'assets/bg/home.jpg'));
    env.g.dbReset_();
    assert.ok(env.g.uiBgRevs_().login);
    assert.equal(env.rows('AuditLogs').filter((a) => a.action === 'settings.bg.set').length, 2);

    // Máy khác (chưa từng đăng nhập): màn đăng nhập hiện ảnh mới (lấy công khai trước khi đăng nhập)
    app2 = await openApp({ env, now: NOW, ...IPHONE, site: 'CS' });
    await app2.page.waitForSelector('.login-hero');
    await app2.page.waitForFunction(() => /blob:/.test(getComputedStyle(document.querySelector('.login-hero')).backgroundImage), null, { timeout: 15000 });
    assert.ok(app2.calls.includes('settings.bg.get'));
    await app2.page.screenshot({ path: path.join(SHOTS, 'ui-bg-login-iphone.png') });
    await login(app2.page);
    // Trang chủ máy 2 nhận ảnh trang chủ qua lần tải dữ liệu đầu
    await app2.page.waitForFunction(() => /blob:/.test(getComputedStyle(document.querySelector('.home-hero')).backgroundImage), null, { timeout: 15000 });

    // Về ảnh mặc định (trang chủ) → máy 2 nhận ở lần lấy thay đổi tiếp theo
    await page.click('[data-reset="home"]');
    await page.click('.modal .btn.primary');
    await maybePin(page);
    await page.waitForFunction(() => document.querySelector('[data-prev="home"] .bg-tag.t-grey'), null, { timeout: 15000 });
    await go(page, '#/');
    await page.waitForSelector('.home-hero');
    assert.match(await bgOf(page, '.home-hero'), /assets\/bg\/home\.jpg/);
    await app2.page.evaluate(async () => { const m = await import('./js/app.js'); await m.syncNow({ quiet: true }); });
    await app2.page.waitForFunction(() => /assets\/bg\/home\.jpg/.test(getComputedStyle(document.querySelector('.home-hero')).backgroundImage), null, { timeout: 15000 });
    assert.deepEqual(app.consoleErrors, []);
    assert.deepEqual(app2.consoleErrors, []);
  } finally {
    await app.close();
    if (app2) await app2.close();
  }
});

/* ---------- d1.55: video nền màn đăng nhập + màn chờ ---------- */
// Video tự sinh (ffmpeg testsrc 320×180, 2 giây) — repo công khai, không đưa video thật của công ty vào đây
const VIDEO = { name: 'nen.mp4', mimeType: 'video/mp4', buffer: fs.readFileSync(path.join(ROOT, 'tests/ui/login-video-sample.mp4')) };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const playing = (page, host = '.login-media') => page.waitForFunction((h) => { const v = document.querySelector(h + ' video.on'); return v && !v.paused && v.currentTime > 0; }, host, { timeout: 15000 });
/** Màn chờ mở app: video đang chạy và thẻ đã trượt lên xong */
async function bootPlaying(page) {
  await playing(page, '.boot-photo');
  await page.waitForFunction(() => document.querySelector('.boot-card').getAnimations().every((a) => a.playState === 'finished'));
}
const boxOf = (page, sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, top: r.top, bottom: r.bottom, right: r.right, h: r.height, w: r.width }; }, sel);
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const toastText = (page, re) => page.waitForFunction((x) => new RegExp(x).test(document.querySelector('#toast').textContent), re.source, { timeout: 10000 });
async function loginAs(page, code, pin) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
async function logout(page) {
  await go(page, '#/account');
  await page.waitForSelector('#ac-logout');
  await page.click('#ac-logout');
  await page.waitForSelector('#emp', { timeout: 15000 });
}
async function openBg(page) {
  await go(page, '#/admin/background');
  await page.waitForSelector('#bg-video');
}
/** Chọn video → xem trước → Lưu → PIN */
async function uploadVideo(page) {
  await page.setInputFiles('#bg-video-file', VIDEO);
  await page.waitForSelector('.modal .bg-prev video', { timeout: 10000 });
  await page.click('.modal .btn.primary');
  await maybePin(page);
  await page.waitForFunction(() => !document.querySelector('.modal') && document.querySelector('#bg-video-state.t-navy'), null, { timeout: 15000 });
}
/** Máy chủ có sẵn video nền + một người xem */
function serverWithVideo() {
  const env = freshServer({ now: NOW });
  const o = ownerClient(env);
  o.pin(OWNER_PIN);
  const r = o.write('settings.bg.set', { slot: 'video', content_b64: VIDEO.buffer.toString('base64'), mime_type: 'video/mp4', poster_b64: fs.readFileSync(path.join(ROOT, 'assets/bg/home.jpg')).toString('base64') });
  assert.equal(r.ok, true, JSON.stringify(r));
  userClient(env, 'XEM1', 1, '583920');
  env.g.dbReset_();
  return env;
}

test('iPhone: Ảnh nền → Chọn video → Lưu → PIN; đăng nhập và màn chờ chạy video, thẻ gọn không che hình; mở lại không tải lại; máy khác nhận sau khi đăng nhập; Bỏ video về ảnh', async () => {
  const env = freshServer({ now: NOW });
  ownerClient(env);
  userClient(env, 'XEM1', 1, '583920');
  const delays = {};
  const app = await openApp({ env, now: NOW, ...IPHONE, site: 'CS', delays });
  let app2 = null;
  try {
    const { page } = app;
    await page.waitForSelector('.login-hero');
    assert.equal(await page.locator('.login-media video').count(), 0, 'chưa có video: chỉ ảnh nền');
    assert.ok((await boxOf(page, '.login-card')).h < 200, 'thẻ đăng nhập gọn cả khi không có video');
    await page.screenshot({ path: path.join(SHOTS, 'd155-login-photo-iphone.png') });
    await login(page);
    await openBg(page);
    assert.match(await page.textContent('#bg-video'), /Video nền đăng nhập và màn chờ.*登录页和等待页背景视频[\s\S]*Chưa có/);
    // Tệp sai: không phải MP4, quá 3 MB, MP4 hỏng → báo rõ, không mở hộp xem trước
    const pick = (f) => page.setInputFiles('#bg-video-file', f);
    await pick({ name: 'IMG_1.MOV', mimeType: 'video/quicktime', buffer: VIDEO.buffer });
    await toastText(page, /Chỉ nhận video MP4/);
    await pick({ ...VIDEO, buffer: Buffer.concat([VIDEO.buffer, Buffer.alloc(3 * 1048576)]) });
    await toastText(page, /Video 3\.0 MB, tối đa 3 MB/);
    await pick({ ...VIDEO, buffer: Buffer.alloc(5000, 1) });
    await toastText(page, /Không mở được video này/);
    assert.equal(await page.locator('.modal').count(), 0);
    // Ảnh riêng trang đăng nhập đặt trước: video vẫn được ưu tiên
    await upload(page, 'login', path.join(ROOT, 'assets/bg/home.jpg'));
    await pick(VIDEO);
    await page.waitForSelector('.modal .bg-prev video');
    assert.match(await page.textContent('.modal'), /Video 320×180 px, 2 giây, 0\.0 MB/);
    await page.click('.modal .btn.primary');
    await maybePin(page);
    await page.waitForSelector('#bg-video-state.t-navy');
    await page.waitForSelector('#bg-video .bg-prev video');
    assert.ok(await noSideScroll(page));
    await page.screenshot({ path: path.join(SHOTS, 'd155-bg-admin-iphone.png'), fullPage: true });
    // Màn đăng nhập: video chạy, không tiếng; thẻ gọn nằm dưới hình
    await logout(page);
    await playing(page);
    assert.equal(await page.evaluate(() => document.querySelector('.login-media video').muted), true);
    assert.equal(await bgOf(page, '.login-hero'), 'none', 'ảnh riêng không đè lên video');
    const lm = await boxOf(page, '.login-media'), lc = await boxOf(page, '.login-card');
    assert.ok(lm.h >= 230 && lc.top >= lm.bottom && lc.h < 200, `hình ${lm.top}–${lm.bottom}, thẻ từ ${lc.top} cao ${lc.h}`);
    assert.ok(await noSideScroll(page));
    assert.ok(parseFloat(await page.evaluate(() => getComputedStyle(document.querySelector('#emp')).fontSize)) >= 16, 'iPhone không tự phóng to');
    // Màn chờ mở app: cùng khung hình với màn đăng nhập, thẻ gọn nằm dưới hình
    await login(page);
    delays['sync.changes'] = 3500;
    await page.reload();
    await bootPlaying(page);
    const bp = await boxOf(page, '.boot-photo'), bc = await boxOf(page, '.boot-card');
    assert.ok(Math.abs(bp.top - lm.top) <= 1 && Math.abs(bp.h - lm.h) <= 1, `khung hình màn chờ ${bp.top}/${bp.h}, đăng nhập ${lm.top}/${lm.h}`);
    assert.ok(bc.top >= bp.bottom && bc.h < 150, `thẻ màn chờ từ ${bc.top} (hình tới ${bp.bottom}), cao ${bc.h}`);
    assert.ok(await noSideScroll(page));
    await page.screenshot({ path: path.join(SHOTS, 'd155-boot-video-iphone.png') });
    delays['sync.changes'] = 0;
    await page.waitForSelector('.boot-card', { state: 'detached', timeout: 20000 });
    await logout(page);
    // Mở lại trang: lớp bg-video có trước khi vẽ, không tải ảnh mặc định, video lấy từ máy
    const loaded = [];
    page.on('request', (rq) => { if (/assets\/bg\//.test(rq.url())) loaded.push(rq.url()); });
    const gets = app.calls.filter((a) => a === 'settings.bg.video').length;
    await page.reload({ waitUntil: 'commit' });
    await page.waitForFunction(() => document.body);
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('bg-video')), true);
    await playing(page);
    assert.match(await bgOf(page, '.login-media'), /^url\("blob:/, 'ảnh cảnh đầu nằm sau video');
    assert.deepEqual(loaded.filter((u) => /factory\.jpg/.test(u)), []);
    assert.equal(app.calls.filter((a) => a === 'settings.bg.video').length, gets, 'không tải lại từ máy chủ');
    // Nền trang lấy màu mép của video, không phải trắng
    assert.match(await page.evaluate(() => document.documentElement.style.getPropertyValue('--bg-video-bottom')), /^rgb\(/);
    await page.screenshot({ path: path.join(SHOTS, 'd155-login-video-iphone.png') });
    // Trang THỬ (/CS-thu/) cùng máy, cùng origin: bộ nhớ riêng, không có video
    const thu = await app.context.newPage();
    await thu.goto(app.base.replace('/CS/', '/CS-thu/'));
    await thu.waitForSelector('.login-hero');
    assert.equal(await thu.evaluate(() => document.documentElement.classList.contains('bg-video')), false);
    await thu.close();

    // Máy thứ hai: chưa đăng nhập thì không có video và không hỏi video; đăng nhập một lần rồi có
    app2 = await openApp({ env, now: NOW, ...IPHONE, site: 'CS' });
    const p2 = app2.page;
    await p2.waitForSelector('.login-hero');
    await p2.waitForFunction(() => /blob:/.test(getComputedStyle(document.querySelector('.login-hero')).backgroundImage), null, { timeout: 15000 });
    assert.equal(await p2.locator('.login-media video').count(), 0);
    assert.ok(!app2.calls.includes('settings.bg.video'));
    await loginAs(p2, 'XEM1', '583920');
    await p2.waitForFunction(() => document.documentElement.classList.contains('bg-video'), null, { timeout: 15000 });
    await logout(p2);
    await playing(p2);
    // Máy đặt Giảm chuyển động: chỉ ảnh cảnh đầu
    await p2.emulateMedia({ reducedMotion: 'reduce' });
    await p2.reload();
    await p2.waitForFunction(() => { const m = document.querySelector('.login-media'); return m && /^url\("blob:/.test(getComputedStyle(m).backgroundImage); });
    assert.equal(await p2.locator('.login-media video').count(), 0);
    // Quản trị đang tắt hiệu ứng chuyển động: thẻ video nói rõ vì sao chỉ thấy ảnh tĩnh
    await login(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openBg(page);
    assert.match(await page.textContent('#bg-video-still'), /chỉ hiện ảnh tĩnh/);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    // Bỏ video → về ảnh riêng của trang đăng nhập, ở cả hai máy
    await page.click('#bg-video-remove');
    assert.match(await page.textContent('.modal'), /Bỏ video nền\?/);
    await page.click('.modal .btn.primary');
    await maybePin(page);
    await page.waitForSelector('#bg-video-state.t-grey');
    await logout(page);
    assert.equal(await page.locator('.login-media video').count(), 0);
    assert.match(await bgOf(page, '.login-hero'), /^url\("blob:/);
    await loginAs(p2, 'XEM1', '583920');
    await p2.waitForFunction(() => !document.documentElement.classList.contains('bg-video'), null, { timeout: 15000 });
    assert.deepEqual(await p2.evaluate(async () => { const { idb, ls } = await import('./js/core.js'); return [await idb.get('cs_auth', 'kv', 'bg_video') || null, ls.get('bg_video')]; }), [null, null], 'video đã xóa khỏi máy');
    assert.deepEqual(app.consoleErrors, []);
    assert.deepEqual(app2.consoleErrors, []);
  } finally {
    await app.close();
    if (app2) await app2.close();
  }
});

test('web: video phủ cả màn đăng nhập và màn chờ, thẻ là một thanh mỏng ở đáy; máy chủ cũ vẫn đổi được ảnh', async () => {
  const env = freshServer({ now: NOW });
  ownerClient(env);
  const delays = {};
  const app = await openApp({ env, now: NOW, ...WEB, site: 'CS', delays });
  try {
    const { page } = app;
    await page.waitForSelector('.login-card');
    await page.screenshot({ path: path.join(SHOTS, 'd155-login-photo-web.png') });
    await login(page);
    // Máy chủ trước d1.55 không biết settings.bg.video: thẻ video ghi rõ bản đang chạy, hai ô ảnh vẫn dùng được; lên bản mới thì Thử lại là có
    const g = env.g, ver = g.SERVER_VERSION, def = g.ACTION_REGISTRY['settings.bg.video'];
    delete g.ACTION_REGISTRY['settings.bg.video'];
    g.SERVER_VERSION = '1.0.0-d1.54';
    await openBg(page);
    assert.match(await page.textContent('#bg-video'), /Máy chủ đang chạy bản 1\.0\.0-d1\.54/);
    assert.equal(await page.locator('input[type=file][data-slot]').count(), 2);
    assert.equal(await page.locator('#bg-video-file').count(), 0);
    g.ACTION_REGISTRY['settings.bg.video'] = def;
    g.SERVER_VERSION = ver;
    await page.click('#bg-video-retry');
    await page.waitForSelector('#bg-video-file', { state: 'attached' });
    await uploadVideo(page);
    await page.screenshot({ path: path.join(SHOTS, 'd155-bg-admin-web.png'), fullPage: true });
    // Màn chờ: video phủ kín, không phóng to, thẻ là thanh mỏng ở đáy
    await go(page, '#/');
    await page.waitForSelector('.grid9');
    delays['sync.changes'] = 3500;
    await page.reload();
    await bootPlaying(page);
    assert.match(await bgOf(page, '.boot-photo'), /^url\("blob:/, 'ảnh cảnh đầu nằm sau video');
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.boot-photo')).animationName), 'none', 'không phóng to làm nhòe hình');
    const bp = await boxOf(page, '.boot-photo'), bc = await boxOf(page, '.boot-card');
    assert.ok(bp.h >= 899 && bp.right >= 1439, 'video phủ màn chờ');
    assert.ok(bc.h <= 72 && bc.top > 900 * 0.88, `thanh màn chờ cao ${bc.h}, từ ${bc.top}`);
    assert.ok(Math.abs((bc.x + bc.right) / 2 - 720) < 2, 'nằm giữa theo chiều ngang');
    await page.screenshot({ path: path.join(SHOTS, 'd155-boot-video-web.png') });
    delays['sync.changes'] = 0;
    // Dữ liệu đã xong mà video chưa hết lượt: nút Vào ngay thế chỗ nút Mở bằng PIN, thanh vẫn mỏng, không đổi bề rộng
    await page.waitForSelector('.boot-card', { state: 'detached', timeout: 20000 });
    await page.reload();
    await page.waitForSelector('#boot-enter:not([hidden])');
    const be = await boxOf(page, '.boot-card');
    assert.ok(be.h <= 72, `thanh cao ${be.h} khi có nút Vào ngay`);
    assert.ok(Math.abs(be.w - bc.w) <= 12, `bề rộng ${be.w}, trước đó ${bc.w}`);
    await page.waitForSelector('.grid9', { timeout: 20000 });
    await logout(page);
    await playing(page);
    for (const [w, hh] of [[1920, 950], [1440, 900], [1366, 650], [1024, 768], [900, 700]]) {
      await page.setViewportSize({ width: w, height: hh });
      const m = await boxOf(page, '.login-media'), c = await boxOf(page, '.login-card');
      assert.ok(m.h >= hh - 1 && m.right >= w - 1, `video phủ màn ${w}×${hh}`);
      assert.ok(c.h <= 90 && c.top > hh * 0.8, `thanh đăng nhập ${w}×${hh}: cao ${c.h}, từ ${c.top}`);
      assert.ok(c.x >= 0 && c.right <= w, 'không tràn ngang');
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: path.join(SHOTS, 'd155-login-video-web.png') });
    assert.deepEqual(app.consoleErrors, []);
  } finally {
    await app.close();
  }
});

test('màn chờ có video: máy chủ nhanh vẫn chờ hết một lượt; máy chủ chậm thì video lặp, xong là vào; Vào ngay; tắt chuyển động hoặc video bị chặn thì không giữ lại; đổi máy chủ thì bỏ video', async () => {
  const env = serverWithVideo();
  const delays = {};
  const app = await openApp({ env, now: NOW, ...IPHONE, site: 'CS', delays });
  try {
    const { page } = app;
    // Đo trong trang: lúc video bắt đầu chạy, số lần quay về đầu, lúc trang chủ hiện
    await page.addInitScript(() => {
      const m = window.__m = { play: 0, laps: 0, home: 0, boot: 0 };
      let last = 0;
      document.addEventListener('playing', (e) => { if (e.target.closest('.boot-photo') && !m.play) m.play = performance.now(); }, true);
      document.addEventListener('timeupdate', (e) => { if (!e.target.closest('.boot-photo')) return; const t = e.target.currentTime; if (t < last - 0.5) m.laps++; last = t; }, true);
      new MutationObserver(() => {
        if (!m.boot && document.querySelector('.boot-card')) m.boot = performance.now();
        if (!m.home && document.querySelector('.grid9')) m.home = performance.now();
      }).observe(document, { childList: true, subtree: true });
    });
    await loginAs(page, 'XEM1', '583920');
    await page.waitForFunction(() => document.documentElement.classList.contains('bg-video'), null, { timeout: 15000 });
    const reopen = async () => { await page.reload(); await page.waitForFunction(() => window.__m && window.__m.home > 0, null, { timeout: 20000 }); return page.evaluate(() => window.__m); };
    // 1. Máy chủ nhanh: đợi hết lượt đầu (2 giây) rồi vào ngay, không đợi lượt thứ hai
    let m = await reopen();
    assert.ok(m.play > 0, 'video có chạy');
    assert.ok(m.home - m.play >= 1900, `vào sau khi video chạy ${Math.round(m.home - m.play)} ms`);
    assert.ok(m.home - m.play < 3600, `không đợi thêm lượt nữa: ${Math.round(m.home - m.play)} ms`);
    // 2. Máy chủ chậm hơn một lượt: video lặp lại, có dữ liệu là vào luôn
    delays['sync.changes'] = 3000;
    m = await reopen();
    assert.ok(m.laps >= 1, 'video đã lặp lại');
    assert.ok(m.home - m.boot >= 2900 && m.home - m.boot < 4300, `xong là vào, không đợi hết lượt đang chạy: ${Math.round(m.home - m.boot)} ms`);
    delays['sync.changes'] = 0;
    // 3. Vào ngay: bỏ qua phần còn lại; nút nằm ở chỗ nút Mở bằng PIN, đủ to để bấm
    await page.reload();
    await page.waitForSelector('#boot-enter:not([hidden])');
    assert.equal(await page.textContent('#boot-enter'), 'Vào ngay · 直接进入');
    assert.equal(await page.isVisible('#open-pin'), false);
    assert.ok((await boxOf(page, '#boot-enter')).h >= 44);
    assert.ok((await boxOf(page, '.boot-card')).h < 150, 'thẻ vẫn gọn');
    await page.screenshot({ path: path.join(SHOTS, 'd155-boot-enter-iphone.png') });
    await page.click('#boot-enter');
    await page.waitForSelector('.grid9', { timeout: 5000 });
    m = await page.evaluate(() => window.__m);
    assert.equal(m.laps, 0, 'vào khi video chưa hết lượt');
    // 4. Máy tắt hiệu ứng chuyển động: chỉ có ảnh tĩnh nên không giữ lại
    await page.emulateMedia({ reducedMotion: 'reduce' });
    m = await reopen();
    assert.equal(m.play, 0);
    assert.ok(m.home - m.boot < 1900, `không giữ lại: ${Math.round(m.home - m.boot)} ms`);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    // 5. iPhone chặn tự phát (Chế độ nguồn điện thấp): không kẹt ở màn chờ
    await page.addInitScript(() => { HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException('blocked', 'NotAllowedError')); }; });
    m = await reopen();
    assert.equal(m.play, 0);
    assert.ok(m.home - m.boot < 1900, `không giữ lại: ${Math.round(m.home - m.boot)} ms`);
    // 6. Video không bao giờ chạy mà trình duyệt cũng không báo gì: chờ tối đa khoảng 2,5 giây
    await page.addInitScript(() => { HTMLMediaElement.prototype.play = function () { return new Promise(() => {}); }; });
    m = await reopen();
    assert.ok(m.home - m.boot < 4500, `vẫn vào được: ${Math.round(m.home - m.boot)} ms`);
    // 7. Trang chuyển sang máy chủ khác: video của máy chủ cũ bỏ khỏi máy
    await page.evaluate(() => localStorage.setItem('cs.server', 'https://script.google.com/macros/s/khac/exec'));
    await page.reload();
    await page.waitForSelector('#emp');
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('bg-video') || !!localStorage.getItem('cs.bg_video')), false);
    assert.deepEqual(app.consoleErrors, []);
  } finally {
    await app.close();
  }
});
