// d1.65 Enter = bấm nút xác nhận của hộp thoại (hỏi PIN, xác nhận, lý do); nút đỏ không tự bấm khi chưa gõ gì; giữ phím không bấm xuyên
// hộp thoại vừa hiện; Shift + Enter xuống dòng; iPhone Enter trong ô lý do vẫn xuống dòng
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, linkMe, deptSetup, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-05T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const focused = (page) => page.evaluate(() => document.activeElement.textContent.trim());
const enter = (page) => page.keyboard.press('Enter');
const modals = (page) => page.locator('.modal').count();
const noModal = (page) => page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 15000 });
const run = async (env, now, view, fn) => {
  const app = await openApp({ env, now, ...view });
  try {
    await app.page.waitForSelector('#emp', { timeout: 15000 });
    await app.page.fill('#emp', OWNER_CODE);
    await app.page.fill('#pin', OWNER_PIN);
    await app.page.click('#login-btn');
    await app.page.waitForSelector('.grid9, .home-web', { timeout: 20000 });
    await app.page.waitForTimeout(400);
    await fn(app.page, app);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
};

test('Web: cả chuỗi Cấp lại PIN chỉ dùng Enter (xác nhận → PIN → đóng); PIN thiếu số báo tại chỗ; giữ phím không bấm xuyên; nút đỏ vẫn phải bấm', async () => {
  const env = freshServer({ now: NOW });
  ownerClient(env);
  userClient(env, 'KT-A', 2, '583920');
  const kt = () => env.rows('Users').find((u) => u.employee_code === 'KT-A');
  await run(env, NOW, WEB, async (page, app) => {
    const sent = (a) => app.calls.filter((x) => x === a).length;
    await go(page, '#/admin/users');
    const reset = `[data-act="reset"][data-id="${kt().user_id}"]`;
    await page.waitForSelector(reset);
    // Bấm nút trên màn bằng Enter rồi giữ phím: hộp thoại hiện ra nhưng không tự xác nhận
    await page.focus(reset);
    await page.keyboard.down('Enter');
    await page.waitForSelector('.modal');
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    assert.equal(await modals(page), 1);
    assert.equal(await page.locator('.pin-input').count(), 0);
    // Không có ô nhập: đứng sẵn ở nút xanh
    assert.match(await focused(page), /^Đúng/);
    await enter(page);
    await page.waitForSelector('.pin-input');
    // Chưa gõ đủ 6 số: báo tại chỗ, không gửi lên máy chủ, con trỏ vẫn ở ô PIN
    await page.keyboard.type('58');
    await enter(page);
    assert.match(await page.textContent('.modal .err'), /PIN phải gồm đúng 6 chữ số/);
    assert.equal(await page.evaluate(() => document.activeElement.className), 'pin-input');
    assert.equal(sent('auth.reauth'), 0);
    await page.screenshot({ path: path.join(SHOTS, 'd165-web-pin.png') });
    await page.fill('.pin-input', '');
    await page.keyboard.type(OWNER_PIN);
    await enter(page);
    await page.waitForSelector('.temp-pin', { timeout: 15000 });
    assert.equal(sent('auth.reauth'), 1);
    await enter(page);
    await noModal(page);

    // Ô lý do một dòng (Khóa người dùng)
    await page.click(`[data-act="lock"][data-id="${kt().user_id}"]`);
    await page.waitForSelector('#ask-text');
    // Bộ gõ đang chọn chữ (tiếng Trung, Telex): Enter là của bộ gõ
    await page.evaluate(() => document.querySelector('#ask-text').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true })));
    assert.equal(await modals(page), 1);
    await page.keyboard.type('Nghỉ việc');
    await enter(page);
    await noModal(page);
    await page.waitForFunction((id) => !document.querySelector(`[data-act="lock"][data-id="${id}"]`), kt().user_id, { timeout: 15000 });
    assert.equal(kt().active, false);

    // Hộp thêm người dùng: con trỏ còn ở nút phía sau, Enter = Lưu chứ không mở thêm một hộp nữa
    await page.locator('button', { hasText: 'Thêm người dùng' }).first().click();
    await page.waitForSelector('.modal #f-employee_code');
    await enter(page);
    assert.equal(await modals(page), 1);
    assert.ok(await page.locator('.modal .fld.bad').count() > 0);
    await page.click('.modal [data-x="cancel"]');

    // Nút đỏ, không có ô nhập: Enter không đăng xuất; bấm vào chữ rồi Enter cũng không
    await go(page, '#/account');
    await page.click('#ac-logout-all');
    await page.waitForSelector('.modal');
    await page.click('.modal h2');
    await enter(page);
    await page.waitForTimeout(200);
    assert.equal(await modals(page), 1);
    assert.equal(sent('auth.logoutAll'), 0);
    await page.click('.modal-actions .btn:first-child');
    await noModal(page);
  });
});

/** Một kỳ bỏ sót chờ ghi lý do (Chờ xử lý) */
function missedSetup() {
  const s = deptSetup('2026-12-21T08:00:00+07:00');
  s.tpl('DAY', ['TB-0007']);
  s.at('2026-12-22T09:00:00+07:00');
  return s;
}
const openReason = async (page) => {
  await go(page, '#/pending');
  await page.click('[data-tab="missed"]');
  await page.click('[data-reason]');
  await page.waitForSelector('.modal #ask-text');
};

test('Web: ô lý do nhiều dòng — Enter là Lưu, Shift + Enter xuống dòng, có dòng nhắc', async () => {
  const s = missedSetup();
  await run(s.env, '2026-12-22T09:00:00+07:00', WEB, async (page) => {
    await openReason(page);
    assert.match(await page.textContent('.modal .enter-hint'), /Enter: xác nhận, Shift \+ Enter: xuống dòng/);
    await page.keyboard.type('Mất điện');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('cả ngày');
    assert.equal(await page.inputValue('#ask-text'), 'Mất điện\ncả ngày');
    await page.screenshot({ path: path.join(SHOTS, 'd165-web-reason.png') });
    await enter(page);
    await noModal(page);
    await page.waitForFunction(() => !document.querySelector('[data-reason]'), null, { timeout: 15000 });
    assert.equal(s.env.rows('MissedReasons').length, 1);
    assert.equal(s.env.rows('MissedReasons')[0].reason_vi, 'Mất điện\ncả ngày');
  });
});

test('iPhone: Enter trong ô lý do vẫn xuống dòng, không có dòng nhắc', async () => {
  const s = missedSetup();
  await run(s.env, '2026-12-22T09:00:00+07:00', IPHONE, async (page) => {
    await openReason(page);
    assert.equal(await page.locator('.modal .enter-hint').count(), 0);
    await page.keyboard.type('Mất điện');
    await enter(page);
    await page.keyboard.type('cả ngày');
    assert.equal(await page.inputValue('#ask-text'), 'Mất điện\ncả ngày');
    assert.equal(s.env.rows('MissedReasons').length, 0);
  });
});

test('Web: hủy chỉ số (nút đỏ) — gõ lý do rồi Enter là hủy; chưa gõ lý do thì báo thiếu, không ghi', async () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const m = uuid();
  ok(owner.write('meter.edit', { meter_id: m, meter_code: 'DH-E01', name_vi: 'Điện xưởng A', utility_type: 'ELECTRICITY', area_id: 'loc-a' }));
  ['2026-12-03', '2026-12-04'].forEach((d, i) => ok(owner.write('reading.create', { reading_id: uuid(), meter_id: m, measured_at: d + 'T07:00:00+07:00', cumulative_value: 1000 + i * 40 })));
  const voided = () => env.rows('MeterReadings').filter((r) => r.status === 'VOID').length;
  await run(env, NOW, WEB, async (page) => {
    await go(page, '#/meters/' + m);
    const btn = page.locator('.view button', { hasText: 'Hủy chỉ số' }).first();
    await btn.waitFor({ timeout: 15000 });
    await btn.click();
    await page.waitForSelector('.modal #re-r');
    await enter(page);
    await page.waitForFunction(() => document.querySelector('.modal .form-err')?.textContent.includes('lý do'));
    assert.equal(voided(), 0);
    await page.click('#re-r');
    await page.keyboard.type('Đọc nhầm');
    await enter(page);
    await noModal(page);
    assert.equal(voided(), 1);
  });
});
