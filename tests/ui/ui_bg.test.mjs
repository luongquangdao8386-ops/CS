// d1.23: Quản trị → Ảnh nền: thay ảnh nền trang chủ và trang đăng nhập (iPhone), xem trước, PIN; máy khác mở trang đăng nhập
// nhận ảnh mới (lấy công khai trước khi đăng nhập); Về ảnh mặc định. Chưa đặt ảnh thì vẫn là ảnh mặc định trong assets/bg.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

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
