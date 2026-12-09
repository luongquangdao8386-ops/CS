// d1.22 Checksheet – Chốt tháng: Báo cáo → Hồ sơ tháng: in xong gợi ý Chốt tháng → Chốt tháng (PIN) → tháng đã chốt: màn kiểm chỉ xem
// (nút Mở Hồ sơ tháng), Bảng tháng có nhãn Đã chốt, Chờ xử lý không còn việc của tháng đó; Mở khóa (lý do + PIN) → sửa được lại.
// iPhone: không ghi chỉ số điện nước vào tháng đã chốt (chặn trước khi vào hàng chờ); Người kiểm thấy lời nhờ Trưởng BP mở khóa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, makeClient, linkMe, uuid } from '../helpers.mjs';

const NOW = '2026-12-05T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const KT = ['KT-A', '583920'];
const TBP = ['TBP-A', '583921'];
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };
const tc = async (page, sel) => String(await page.textContent(sel)).replace(/[  ]/g, ' ');

/** Mẫu KB-01 theo ngày gán TB-0007, TB-0031; kiểm 03–04/11 (TB-0007 ngày 04 Không đạt); đồng hồ điện khu vực A có số 30/11 */
function setup() {
  const env = freshServer({ now: '2026-11-03T08:00:00+07:00' });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  userClient(env, KT[0], 2, KT[1], 'loc-a');
  userClient(env, TBP[0], 3, TBP[1], 'loc-a');
  const tid = uuid();
  const r = ok(owner.write('template.edit', { template_id: tid, name_vi: 'Máy nén khí', frequency: 'DAY', form_code: 'KB-01', items: [{ name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60 }] }));
  const key = r.data.items[0].item_key;
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  const asg = {};
  for (const code of ['TB-0007', 'TB-0031']) {
    asg[code] = uuid();
    ok(owner.write('assignment.edit', { assignment_id: asg[code], machine_id: mac(code).machine_id, template_id: tid }));
  }
  for (const d of ['2026-11-03', '2026-11-04']) {
    setNow(env, d + 'T09:00:00+07:00');
    for (const code of ['TB-0007', 'TB-0031']) ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg[code], template_revision: 1, work_date: d, results: [{ item_key: key, value: d.endsWith('04') && code === 'TB-0007' ? 70 : 50, note: 'nóng' }] }));
  }
  setNow(env, '2026-11-30T09:00:00+07:00');
  const meter = uuid();
  ok(owner.write('meter.edit', { meter_id: meter, meter_code: 'DH-E01', name_vi: 'Điện tổng', utility_type: 'ELECTRICITY', area_id: 'loc-a' }));
  ok(owner.write('reading.create', { reading_id: uuid(), meter_id: meter, measured_at: '2026-11-30T07:00:00+07:00', cumulative_value: 1000 }));
  setNow(env, NOW);
  env.g.dbReset_();
  // Trưởng BP đăng nhập lại lúc NOW (phiên lúc dựng dữ liệu đã hết hạn)
  const tbp = makeClient(env);
  ok(tbp.login(TBP[0], TBP[1]));
  return { env, asg, meter, tbp };
}
async function login(page, code, pin) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
/** PIN chỉ hỏi khi lần nhập lại trước đã hết hạn (reauth_window_minutes) */
async function maybePin(page, pin) {
  try { await page.waitForSelector('.pin-input', { timeout: 3000 }); } catch (e) { return; }
  await page.fill('.pin-input', pin);
  await page.click('.modal .btn.primary');
}
async function pinOk(page, pin) {
  await page.waitForSelector('.pin-input', { timeout: 15000 });
  await page.fill('.pin-input', pin);
  await page.click('.modal .btn.primary');
}

test('web: Trưởng BP in hồ sơ tháng 11 → Chốt tháng (PIN) → màn kiểm chỉ xem, Bảng tháng "Đã chốt", Chờ xử lý bỏ việc tháng 11; Mở khóa (lý do) → sửa được lại', async () => {
  const { env, asg } = setup();
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page, ...TBP);
    // Trước khi chốt: Chờ xử lý có mục Không đạt ngày 04/11
    await go(page, '#/pending');
    await page.waitForSelector('[data-resolve]');
    await go(page, '#/reports/dossier');
    await page.waitForSelector('#ds-lock-btn');
    let lock = await tc(page, '#ds-lock');
    for (const s of ['Chốt tháng 11/2026', 'Chưa chốt', 'Xưởng A']) assert.ok(lock.includes(s), s + ' | ' + lock);
    // In xong → gợi ý chốt
    await page.click('#ds-print');
    await page.waitForSelector('.modal #of-open', { timeout: 30000 });
    await page.click('.modal-actions .btn');
    await page.waitForSelector('#ds-lock-next', { timeout: 15000 });
    assert.match(await tc(page, '#ds-lock-next'), /Đã in hồ sơ BC-2612-\d{3}\. Ký xong thì bấm Chốt tháng/);
    await page.screenshot({ path: path.join(SHOTS, 'lock-web-before.png'), fullPage: true });
    // Chốt: hộp xác nhận nhắc Không đạt chưa xử lý → PIN
    await page.click('#ds-lock-btn');
    await page.waitForSelector('.modal');
    const dlg = await tc(page, '.modal');
    for (const s of ['Còn 1 mục Không đạt chưa xử lý', 'Chốt tháng 11/2026 cho: KV-A · Xưởng A']) assert.ok(dlg.includes(s), s + ' | ' + dlg);
    await page.click('.modal .btn.primary');
    await pinOk(page, TBP[1]);
    await page.waitForFunction(() => document.querySelector('#ds-lock')?.textContent.includes('Đã chốt'), null, { timeout: 15000 });
    env.g.dbReset_();
    const rows = env.rows('MonthLocks');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].area_id, 'loc-a');
    assert.match(rows[0].dossier_code, /^BC-2612-\d{3}$/, 'ghi số hồ sơ vừa in');
    lock = await tc(page, '#ds-lock');
    assert.ok(lock.includes('chốt 05/12/2026') && lock.includes('TBP-A') && lock.includes('hồ sơ BC-2612-'), lock);
    assert.equal(await page.locator('#ds-lock-btn').count(), 0);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'lock-web-locked.png'), fullPage: true });
    // Màn kiểm ngày 04/11: chỉ xem, nút Mở Hồ sơ tháng
    await go(page, `#/check/${asg['TB-0007']}?d=2026-11-04`);
    await page.waitForSelector('.ci');
    assert.ok((await tc(page, '.check-page')).includes('Tháng 11/2026 đã chốt — chỉ xem'));
    assert.equal(await page.locator('#ck-save').count(), 0);
    assert.equal(await page.locator('#ck-unlock').count(), 0);
    // Bảng tháng: nhãn Đã chốt
    await go(page, `#/month?m=${encodeURIComponent(env.rows('Machines').find((m) => m.machine_code === 'TB-0007').machine_id)}&ym=2026-11`);
    await page.waitForSelector('.lock-badge', { timeout: 15000 });
    // Chờ xử lý: mục Không đạt của tháng đã chốt không còn
    await go(page, '#/pending');
    await page.waitForSelector('.chips');
    assert.equal(await page.locator('[data-resolve]').count(), 0);
    // Mở khóa: lý do + PIN → màn kiểm sửa được
    await go(page, `#/check/${asg['TB-0007']}?d=2026-11-04`);
    await page.waitForSelector('.check-page a[href^="#/reports/dossier?ym=2026-11"]');
    await page.click('.check-page a[href^="#/reports/dossier?ym=2026-11"]');
    await page.waitForSelector('#ds-unlock-btn');
    await page.click('#ds-unlock-btn');
    await page.waitForSelector('#ul-reason');
    await page.fill('#ul-reason', 'Sửa số nhiệt độ ghi nhầm');
    await page.click('.modal .btn.primary');
    await maybePin(page, TBP[1]);
    await page.waitForSelector('#ds-lock-btn', { timeout: 15000 });
    lock = await tc(page, '#ds-lock');
    assert.ok(lock.includes('mở khóa 05/12/2026') && lock.includes('Sửa số nhiệt độ ghi nhầm'), lock);
    env.g.dbReset_();
    assert.equal(env.rows('MonthLocks')[0].status, 'UNLOCKED');
    await go(page, `#/check/${asg['TB-0007']}?d=2026-11-04`);
    await page.waitForSelector('#ck-save');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: tháng 11 đã chốt — ghi chỉ số lúc 30/11 bị chặn ngay (không vào hàng chờ), lúc 05/12 ghi được; Người kiểm thấy lời nhờ Trưởng BP mở khóa', async () => {
  const { env, asg, meter, tbp } = setup();
  ok(tbp.pin(TBP[1]));
  ok(tbp.write('month.lock', { ym: '2026-11' }));
  const app = await openApp({ env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page, ...KT);
    await go(page, `#/meters/${meter}/read`);
    await page.waitForSelector('#f-value');
    await page.fill('#f-value', '1080');
    await page.fill('#f-at', '2026-11-30T20:00');
    await page.dispatchEvent('#f-at', 'change');
    await page.click('#ut-save');
    await page.waitForFunction(() => document.querySelector('[data-field="measured_at"] .ferr')?.textContent.includes('đã chốt'), null, { timeout: 10000 });
    assert.ok((await tc(page, '[data-field="measured_at"] .ferr')).includes('Tháng 11/2026 đã chốt'));
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'lock-iphone-reading.png') });
    // Lúc 05/12: ghi được
    await page.fill('#f-at', '2026-12-05T07:30');
    await page.dispatchEvent('#f-at', 'change');
    await page.click('#ut-save');
    await page.waitForFunction(() => !document.querySelector('#ut-save'), null, { timeout: 15000 });
    // Màn kiểm tháng đã chốt: Người kiểm thấy lời nhờ Trưởng BP mở khóa, không có nút mở Hồ sơ tháng
    await go(page, `#/check/${asg['TB-0007']}?d=2026-11-04`);
    await page.waitForSelector('.ci');
    const t = await tc(page, '.check-page');
    assert.ok(t.includes('đã chốt') && t.includes('nhờ Trưởng bộ phận mở khóa tháng'), t);
    assert.equal(await page.locator('.check-page a[href^="#/reports/dossier"]').count(), 0);
    assert.equal(await page.locator('#ck-save').count(), 0);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'lock-iphone-check.png') });
    // Chỉ số 05/12 đã gửi lên máy chủ; không có chỉ số 30/11 20:00
    await page.waitForFunction(async () => true);
    env.g.dbReset_();
    const reads = env.rows('MeterReadings').filter((x) => x.meter_id === meter).map((x) => x.measured_at.slice(0, 16));
    assert.ok(!reads.includes('2026-11-30T20:00'), reads.join(','));
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
