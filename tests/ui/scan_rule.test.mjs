// d1.63: bắt buộc quét QR mới kiểm được phiếu (cài đặt check_require_scan, Quản trị → Bắt buộc quét QR).
// Camera giả: getUserMedia trả luồng từ canvas, BarcodeDetector trả window.__qr (tem đang "đưa vào khung").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, addUser, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-10-28T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };

function seeded({ on = true } = {}) {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  addUser(env, 'KT', 2, '583922');
  addUser(env, 'TBP', 3, '583921');
  if (on) { owner.pin(OWNER_PIN); assert.equal(owner.write('settings.edit', { changes: { check_require_scan: true } }).ok, true); }
  env.g.dbReset_();
  const macs = new Map(env.rows('Machines').map((m) => [m.machine_id, m]));
  const freq = new Map(env.rows('Templates').map((t) => [t.template_id, t.frequency]));
  const day = env.rows('Assignments').filter((a) => a.active !== false && freq.get(a.template_id) === 'DAY');
  const a = day[0];
  const mac = macs.get(a.machine_id);
  const other = [...macs.values()].find((m) => m.machine_id !== mac.machine_id && m.active);
  return { env, owner, a, mac, other };
}
async function login(page, code, pin) {
  page.setDefaultTimeout(12000);
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
async function fakeCamera(app) {
  const f = () => {
    window.__qr = '';
    const cv = document.createElement('canvas');
    cv.width = 320; cv.height = 240;
    const g = cv.getContext('2d');
    setInterval(() => { g.fillStyle = '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0'); g.fillRect(0, 0, 320, 240); }, 60);
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => {
      if (window.__noCam) throw new DOMException('x', 'NotAllowedError');
      return cv.captureStream(15);
    } } });
    window.BarcodeDetector = class { static async getSupportedFormats() { return ['qr_code']; } async detect() { return window.__qr ? [{ rawValue: window.__qr }] : []; } };
  };
  await app.page.evaluate(f);
}
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const tag = (m) => `https://luongquangdao8386-ops.github.io/ME/#/r/${m.qr_key}`;
/** Đưa tem vào khung, đợi màn quét đóng */
async function aim(page, raw) {
  await page.waitForSelector('.scanner');
  await page.evaluate((x) => { window.__qr = x; }, raw);
  await page.waitForSelector('.scanner', { state: 'detached', timeout: 10000 });
  await page.evaluate(() => { window.__qr = ''; });
}
const locked = async (page) => {
  await page.waitForSelector('#ck-scan');
  assert.equal(await page.locator('#ck-save').count(), 0);
  assert.equal(await page.locator('.ci input:not([disabled]), .ci textarea:not([disabled]), .ci .opt:not([disabled])').count(), 0);
};
async function fill(page) {
  const n = await page.locator('.ci-inp').count();
  for (let i = 0; i < n; i++) await page.locator('.ci-inp').nth(i).fill('20');
  const g = page.locator('.ci-opts');
  for (let i = 0; i < await g.count(); i++) { const o = g.nth(i).locator('.opt').first(); if (!/\bon\b/.test(await o.getAttribute('class'))) await o.click(); }
  for (const ci of await page.locator('.ci.st-fail').all()) await ci.locator('.ci-note textarea').fill('ghi chú');
}

test('iPhone, đang bật: bấm phiếu chỉ xem; tem máy khác, tem lạ, nhập mã tay không mở; quét đúng tem thì ghi và Lưu được', async () => {
  const { env, a, mac, other } = seeded();
  const app = await openApp({ env, now: NOW, ...IPHONE });
  try {
    const { page } = app;
    await login(page, 'KT', '583922');
    await fakeCamera(app);
    await go(page, '#/today');
    const row = `a.due-item[href^="#/check/${a.assignment_id}"]`;
    await page.click(row);
    await locked(page);
    assert.ok((await page.textContent('#ck-need-scan')).includes(mac.machine_code));
    await page.screenshot({ path: path.join(SHOTS, 'd163-iphone-locked.png') });

    // Màn quét của phiếu: không có ô nhập mã; tem máy khác → báo không đúng máy, phiếu vẫn khóa
    await page.click('#ck-scan');
    await page.waitForSelector('.scanner');
    assert.equal(await page.locator('#sc-input').count(), 0);
    await page.screenshot({ path: path.join(SHOTS, 'd163-iphone-scanner.png') });
    await aim(page, tag(other));
    await page.waitForSelector('.modal');
    const t = await page.textContent('.modal');
    assert.ok(t.includes(other.machine_code) && t.includes(mac.machine_code), t);
    await page.screenshot({ path: path.join(SHOTS, 'd163-iphone-wrong.png') });
    await page.click('.modal-actions .btn:not(.primary)');
    await locked(page);

    // Tem lạ
    await page.click('#ck-scan');
    await aim(page, 'https://example.com/abc');
    await page.waitForSelector('.modal .raw');
    await page.click('.modal-actions .btn.primary');
    await locked(page);

    // Nhập mã máy bằng tay ở nút Quét: mở phiếu/máy để xem, vẫn phải quét
    await go(page, '#/today');
    await page.waitForSelector('.shift-card');
    await page.click('#bnav-scan');
    await page.waitForSelector('#sc-input');
    await page.fill('#sc-input', mac.machine_code);
    await page.click('#sc-form .btn');
    await page.waitForFunction(() => /^#\/(check|m)\//.test(location.hash));
    await go(page, '#/today');
    await page.click(row);
    await locked(page);

    // Đúng tem: ghi được ngay trên phiếu; xoay máy (vẽ lại) sau khi hết hạn quét không khóa phiếu đang ghi dở
    await page.click('#ck-scan');
    await aim(page, tag(mac));
    await page.waitForSelector('#ck-save');
    assert.equal(await page.locator('#ck-need-scan').count(), 0);
    await fill(page);
    const v0 = await page.locator('.ci-inp').first().inputValue();
    await page.waitForTimeout(600); // nháp ghi trễ 0,4 giây
    await app.context.clock.setFixedTime(new Date('2026-10-28T08:55:00+07:00'));
    await page.evaluate(async () => (await import('./js/router.js')).refresh());
    await page.waitForTimeout(500);
    await page.waitForSelector('#ck-save');
    assert.equal(await page.locator('.ci-inp').first().inputValue(), v0);
    await page.click('#ck-save');
    await page.waitForFunction(() => location.hash.startsWith('#/today'));
    await page.waitForFunction(async () => !(await (await import('./js/sync.js')).queueItems()).length, null, { timeout: 15000 });
    env.g.dbReset_();
    assert.equal(env.rows('Runs').filter((r) => r.assignment_id === a.assignment_id && r.work_date === '2026-10-28').length, 1);

    // Quá 30 phút: mở lại phiếu phải quét lại
    await go(page, '#/check/' + a.assignment_id);
    await locked(page);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone, đang bật: nút Quét quét tem là vào thẳng phiếu ghi được, cả khi mất mạng; trong 30 phút mở lại không phải quét; không có camera thì chỉ cách bật', async () => {
  const { env, a, mac } = seeded();
  const app = await openApp({ env, now: NOW, ...IPHONE });
  try {
    const { page } = app;
    await login(page, 'KT', '583922');
    await fakeCamera(app);
    await go(page, '#/check/' + a.assignment_id);
    await locked(page);
    await page.evaluate(() => { window.__noCam = true; });
    await page.click('#ck-scan');
    await page.waitForFunction(() => document.querySelector('#sc-status').textContent.includes('bắt buộc quét'));
    await page.screenshot({ path: path.join(SHOTS, 'd163-iphone-nocam.png') });
    await page.click('#sc-close');
    await page.evaluate(() => { window.__noCam = false; });
    await go(page, '#/today');
    await page.waitForSelector('#h-scan');
    await app.offline(true);
    await page.click('#h-scan');
    await aim(page, tag(mac));
    await page.waitForFunction(() => /^#\/(check|m)\//.test(location.hash));
    await go(page, '#/today');
    await page.waitForSelector('.shift-card');
    await go(page, '#/check/' + a.assignment_id);
    await page.waitForSelector('#ck-save');
    await fill(page);
    await page.click('#ck-save');
    await page.waitForFunction(() => location.hash.startsWith('#/today'));
    // Trưởng bộ phận trên điện thoại cũng phải quét (quét của người khác không dùng chung)
    await app.offline(false);
    assert.equal(await page.evaluate(async () => {
      const { session } = await import('./js/core.js');
      const { scannedLately } = await import('./js/scan-gate.js');
      const id = JSON.parse(localStorage.getItem('cs_thu.scan_ok'));
      const k = Object.keys(id.m)[0];
      const mine = scannedLately(k);
      const u = session.user; session.user = { ...u, user_id: 'khac', role_level: 3 };
      const theirs = scannedLately(k); session.user = u;
      return mine && !theirs;
    }), true);
  } finally { await app.close(); }
});

test('iPhone: Trưởng bộ phận cũng phải quét; đang tắt thì bấm phiếu là kiểm được như cũ', async () => {
  for (const on of [true, false]) {
    const { env, a } = seeded({ on });
    const app = await openApp({ env, now: NOW, ...IPHONE });
    try {
      await login(app.page, 'TBP', '583921');
      await go(app.page, '#/check/' + a.assignment_id);
      if (on) await locked(app.page);
      else { await app.page.waitForSelector('#ck-save'); assert.equal(await app.page.locator('#ck-scan').count(), 0); }
      assert.deepEqual(app.consoleErrors, []);
    } finally { await app.close(); }
  }
});

test('web: Quản trị bật/tắt ở Quản trị → Bắt buộc quét QR (PIN); trên máy tính Quản trị ghi không cần quét, Người kiểm vẫn phải quét', async () => {
  const { env, a } = seeded({ on: false });
  const app = await openApp({ env, now: NOW, ...WEB });
  const setting = () => { env.g.dbReset_(); return env.g.setting_('check_require_scan'); };
  try {
    const { page } = app;
    await login(page, OWNER_CODE, OWNER_PIN);
    await go(page, '#/account');
    await page.click('a[href="#/admin/scan-rule"]');
    await page.waitForSelector('#sq-state.t-grey');
    await page.click('#sq-toggle');
    const pin = page.locator('.modal input');
    if (await pin.first().waitFor({ timeout: 3000 }).then(() => true, () => false)) { await pin.first().fill(OWNER_PIN); await page.click('.modal-actions .btn.primary'); }
    await page.waitForSelector('#sq-state.t-green', { timeout: 15000 });
    assert.equal(setting(), true);
    await page.screenshot({ path: path.join(SHOTS, 'd163-web-rule.png') });
    await go(page, '#/check/' + a.assignment_id);
    await page.waitForSelector('#ck-save');
    await go(page, '#/admin/scan-rule');
    await page.click('#sq-toggle');
    await page.waitForSelector('#sq-state.t-grey', { timeout: 15000 });
    assert.equal(setting(), false);
    await page.click('#sq-toggle');
    await page.waitForSelector('#sq-state.t-green', { timeout: 15000 });
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
  const app2 = await openApp({ env, now: NOW, ...WEB });
  try {
    await login(app2.page, 'KT', '583922');
    await go(app2.page, '#/check/' + a.assignment_id);
    await locked(app2.page);
  } finally { await app2.close(); }
});

test('web: cài đặt trên máy thiếu mục này (tải đúng lúc máy chủ vừa đổi bản) thì màn tự hỏi lại, không báo nhầm "chưa lên bản mới" (d1.64)', async () => {
  const { env } = seeded({ on: false });
  const app = await openApp({ env, now: NOW, ...WEB });
  try {
    const { page } = app;
    await login(page, OWNER_CODE, OWNER_PIN);
    await page.evaluate(async () => {
      const { session } = await import(new URL('js/core.js', location.href).href);
      const { getMeta, setMeta } = await import(new URL('js/sync.js', location.href).href);
      delete session.settings.check_require_scan;
      const b = await getMeta('bootstrap');
      delete b.settings.check_require_scan;
      await setMeta('bootstrap', b);
    });
    await go(page, '#/admin/scan-rule');
    await page.waitForSelector('#sq-state.t-grey');
    assert.equal(await page.locator('#sq-toggle').isDisabled(), false);
    assert.equal(await page.getByText('Máy chủ chưa lên bản mới').count(), 0);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
