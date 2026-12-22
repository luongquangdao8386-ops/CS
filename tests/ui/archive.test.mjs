// d1.29 Checksheet – Lưu trữ năm: Tài khoản → Quản trị → Lưu trữ năm (web máy tính): xem trước số dòng, nhắc tháng chưa in Hồ sơ tháng,
// Lưu trữ năm 2026 (xác nhận + PIN) → các bước chạy tới xong → Đã lưu trữ (Mở tệp lưu trữ); Bảng tháng của năm đã lưu trữ báo rõ.
// iPhone: màn vừa khung, không tràn ngang.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, makeClient, linkMe, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2028-01-05T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); env.g.dbReset_(); };
const tc = async (page, sel) => String(await page.textContent(sel)).replace(/[  ]/g, ' ');

/** Mẫu theo ngày gán TB-0007, kiểm 20–21/12/2026; 02/01/2028 kiểm thêm (năm hiện tại) */
function setup() {
  const env = freshServer({ now: '2026-12-20T08:00:00+07:00' });
  ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  let owner = makeClient(env); ok(owner.login(OWNER_CODE, OWNER_PIN)); ok(owner.pin(OWNER_PIN));
  const tid = uuid(), asg = uuid();
  const key = ok(owner.write('template.edit', { template_id: tid, name_vi: 'Máy nén khí', frequency: 'DAY', form_code: 'KB-01',
    items: [{ name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60 }] })).data.items[0].item_key;
  const mac = env.rows('Machines').find((m) => m.machine_code === 'TB-0007');
  ok(owner.write('assignment.edit', { assignment_id: asg, machine_id: mac.machine_id, template_id: tid, start_date: '2026-12-20' }));
  for (const d of ['2026-12-20', '2026-12-21']) {
    setNow(env, d + 'T09:00:00+07:00');
    owner = makeClient(env); ok(owner.login(OWNER_CODE, OWNER_PIN));
    ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg, template_revision: 1, work_date: d, results: [{ item_key: key, value: 50 }] }));
  }
  setNow(env, NOW);
  return { env, mac };
}

async function login(page) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', OWNER_CODE);
  await page.fill('#pin', OWNER_PIN);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}

test('web: Quản trị → Lưu trữ năm 2026 (PIN) → chạy tới xong, Đã lưu trữ có Mở tệp lưu trữ; Bảng tháng 12/2026 báo đã lưu trữ', async () => {
  const { env, mac } = setup();
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/account');
    await page.waitForSelector('a[href="#/admin/archive"]', { timeout: 15000 });
    await page.click('a[href="#/admin/archive"]');
    await page.waitForSelector('[data-arc-year="2026"]', { timeout: 20000 });
    const y = await tc(page, '.arc-year[data-year="2026"]');
    assert.match(y, /Lượt kiểm · 点检记录\s*2/);
    assert.ok(y.includes('Tháng chưa in đủ Hồ sơ tháng của năm 2026'), y);
    assert.ok((await tc(page, '.arc-year[data-year="2027"]')).includes('Lưu trữ được từ 01/01/2029'));
    await page.screenshot({ path: path.join(SHOTS, 'archive-web.png'), fullPage: true });
    await page.click('[data-arc-year="2026"]');
    await page.waitForSelector('.modal .btn.primary');
    assert.ok((await tc(page, '.modal')).includes('Lưu trữ năm 2026?'));
    await page.click('.modal .btn.primary');
    try {
      await page.waitForSelector('.pin-input', { timeout: 5000 });
      await page.fill('.pin-input', OWNER_PIN);
      await page.click('.modal .btn.primary');
    } catch (e) { /* PIN còn hiệu lực */ }
    await page.waitForSelector('.arc-year a[href^="https://docs.google.com/spreadsheets/d/"]', { timeout: 60000 });
    const done = await tc(page, '.arc');
    assert.ok(done.includes('Đã lưu trữ dữ liệu trước ngày 01/01/2027'), done);
    assert.equal(env.rows('Runs').length, 0);
    await page.screenshot({ path: path.join(SHOTS, 'archive-web-done.png'), fullPage: true });
    // Bảng tháng 12/2026 → lời báo đã lưu trữ
    await go(page, `#/month?m=${encodeURIComponent(mac.machine_id)}&ym=2026-12`);
    await page.waitForFunction(() => /đã chuyển sang tệp lưu trữ/.test(document.body.textContent), null, { timeout: 15000 });
  } finally { await app.close(); }
});

test('iPhone: màn Lưu trữ năm vừa khung, chưa tới năm lưu trữ được thì báo ngày', async () => {
  const env = freshServer({ now: '2026-12-10T08:00:00+07:00' });
  ownerClient(env);
  const app = await openApp({ env, now: '2026-12-10T08:10:00+07:00', ...IPHONE });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/admin/archive');
    await page.waitForSelector('#arc-none', { timeout: 20000 });
    assert.ok((await tc(page, '#arc-none')).includes('Năm 2026 lưu trữ được từ 01/01/2028'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.screenshot({ path: path.join(SHOTS, 'archive-iphone.png'), fullPage: true });
  } finally { await app.close(); }
});
