// d1.54 (Checksheet – Rà soát phiên 9) phần app: nâng bản khi app đang mở, điện thoại sau khi khôi phục dữ liệu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { deptSetup, addUser } from '../helpers.mjs';

const NOW = '2026-12-22T08:10:00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const has = (page, sel, s, timeout = 15000) => page.waitForFunction(([q, x]) => (document.querySelector(q)?.textContent || '').includes(x), [sel, s], { timeout });

async function login(page, code, pin) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
}

/** Ghi một phiếu trên màn kiểm */
async function check(page, asg, value) {
  await go(page, `#/check/${asg}`);
  await page.waitForSelector('#ck-save', { timeout: 15000 });
  await page.fill('#v-0', value);
  await page.click('#ck-save');
  await page.waitForFunction(() => !location.hash.startsWith('#/check'), null, { timeout: 8000 });
}
const inApp = (page) => page.waitForFunction(() => !document.querySelector('#emp') && document.querySelector('#view'), null, { timeout: 20000 });
const until = async (fn, ms) => { const t0 = Date.now(); while (!fn() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 200)); };

test('Quản trị đặt Phiên bản app tối thiểu: app đang mở ở bản cũ tự lấy bản mới rồi chạy tiếp, phiếu chờ gửi không mất', async (tc) => {
  const s = deptSetup(NOW);
  const t = s.tpl('DAY', ['TB-0007']);
  addUser(s.env, 'KT1', 2, '583920');
  const cur = s.env.g.SERVER_VERSION;
  // Trang đang phát hành bản cũ
  let ver = '1.0.0-d1.40';
  const transform = (p, src) => (ver === cur ? src : p === 'config.js' ? src.replace(cur, ver) : src.replace(cur, ver).replace(/const BUILD_HASH = '[^']*'/, "const BUILD_HASH = 'cu0000000000'"));
  const app = await openApp({ env: s.env, now: NOW, transform });
  tc.after(() => app.close());
  const { page } = app;
  await login(page, 'KT1', '583920');
  await inApp(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 });
  const last = () => app.reqs[app.reqs.length - 1].app_version;
  assert.equal(last(), '1.0.0-d1.40');
  // Lưu một phiếu khi mất mạng, rồi phát hành bản mới + chặn bản cũ
  await app.offline(true);
  await check(page, t.asg['TB-0007'], '50');
  ver = cur;
  ok(s.owner.write('settings.edit', { changes: { min_client_version: cur } }, { app_version: cur }));
  await app.offline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online'))).catch(() => {});
  await until(() => s.env.rows('Runs').length > 0, 20000);
  assert.equal(s.env.rows('Runs').length, 1, 'phiếu chờ gửi đã lên máy chủ sau khi app tự lên bản: ' + JSON.stringify(app.calls.slice(-8)) + ' ' + last());
  assert.equal(last(), cur);
  const shells = await page.evaluate(() => caches.keys());
  assert.deepEqual(shells.filter((k) => k.includes('-shell-')).map((k) => k.includes(cur)), [true], 'chỉ còn vỏ bản mới');
});

test('khôi phục dữ liệu: điện thoại đang mở báo dữ liệu đã đặt lại, đăng nhập lại thấy đúng dữ liệu bản sao lưu; phiếu chưa gửi nằm ở Nháp thế hệ dữ liệu cũ, không tự gửi', async (tc) => {
  const s = deptSetup(NOW);
  const t = s.tpl('DAY', ['TB-0007', 'TB-0008']);
  addUser(s.env, 'KT1', 2, '583920');
  const m = s.env.g.backupData();
  assert.equal(m.status, 'VERIFIED');
  s.env.clock.offset += 60000 * 5;
  ok(s.check(t, 'TB-0007', '2026-12-22', 50));
  const app = await openApp({ env: s.env, now: NOW });
  tc.after(() => app.close());
  const { page } = app;
  await login(page, 'KT1', '583920');
  await inApp(page);
  await go(page, '#/today');
  await has(page, '#view', '1/2');
  // Mở màn kiểm một lần khi còn mạng (test này không có Service Worker giữ sẵn các màn)
  await go(page, `#/check/${t.asg['TB-0008']}`);
  await page.waitForSelector('#ck-save', { timeout: 15000 });
  await go(page, '#/today');
  await has(page, '#view', '1/2');
  // Phiếu thứ hai lưu khi mất mạng
  await app.offline(true);
  await check(page, t.asg['TB-0008'], '51');
  s.env.props.setProperty('RESTORE_REF', m.folder);
  s.env.g.adminRestoreBackup();
  s.env.g.dbReset_();
  assert.equal(s.env.rows('Runs').length, 0);
  await app.offline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online'))).catch(() => {});
  await page.waitForSelector('#emp', { timeout: 20000 });
  await has(page, '#app', 'Dữ liệu đã được đặt lại');
  await login(page, 'KT1', '583920');
  await inApp(page);
  await go(page, '#/today');
  await has(page, '#view', '0/2');
  await page.waitForTimeout(1500);
  assert.equal(s.env.rows('Runs').length, 0, 'không tự gửi phiếu của dữ liệu cũ');
  await go(page, '#/account/drafts');
  await has(page, '#view', 'Nháp thế hệ dữ liệu cũ');
  // Ghi tiếp bình thường
  await check(page, t.asg['TB-0007'], '52');
  await until(() => s.env.rows('Runs').length > 0, 15000);
  assert.equal(s.env.rows('Runs').length, 1);
  assert.equal(s.env.rows('Runs')[0].results_json[0].value, 52);
});
