// d1.33: tháng đã chốt giữ nguyên như bản đã ký (Bảng tháng dùng ảnh chụp lúc chốt: mẫu, gán, ngày nghỉ; dòng "Bản chốt"), màn Lịch ngày
// nghỉ và lịch bảo dưỡng khóa tháng đã chốt; nhắc chuẩn bị năm mới ở Chờ xử lý và Trang chủ. 1440×900 và 390×844.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, makeClient, linkMe, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-05T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };

/**
 * KB-01 theo ngày, nghỉ Chủ nhật theo lịch, có việc bảo dưỡng tháng (KH 27/11/2026) gán TB-0007; kiểm 03–04/11; chốt tháng 11.
 * Sau khi chốt: nghỉ cả Thứ Bảy, sửa mẫu (tiêu chuẩn 60 → 70, thêm "Áp suất").
 */
function setup() {
  const env = freshServer({ now: '2026-11-03T08:00:00+07:00' });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  ok(owner.pin(OWNER_PIN));
  const tid = uuid();
  const r = ok(owner.write('template.edit', {
    template_id: tid, name_vi: 'Máy nén khí', frequency: 'DAY', form_code: 'KB-01', off_days: true,
    items: [{ name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60 }, { name_vi: 'Vệ sinh lọc gió', input_type: 'PASS_FAIL', required: false, cycle: 'M' }]
  }));
  const [key, kpm] = r.data.items.map((x) => x.item_key);
  const tpl = () => env.rows('Templates').find((t) => t.template_id === tid);
  ok(owner.write('template.edit', { template_id: tid, plan_json: { v: 1, items: { [kpm]: ['2026-11-27', '2026-12-25'] } } }, { expected_version: tpl().record_version }));
  const mac = env.rows('Machines').find((m) => m.machine_code === 'TB-0007');
  const asg = uuid();
  ok(owner.write('assignment.edit', { assignment_id: asg, machine_id: mac.machine_id, template_id: tid }));
  for (const d of ['2026-11-03', '2026-11-04']) {
    setNow(env, d + 'T09:00:00+07:00');
    ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg, template_revision: 1, work_date: d, results: [{ item_key: key, value: 50 }] }));
  }
  setNow(env, NOW);
  env.g.dbReset_();
  const o2 = makeClient(env);
  ok(o2.login(OWNER_CODE, OWNER_PIN));
  ok(o2.pin(OWNER_PIN));
  ok(o2.write('month.lock', { ym: '2026-11' }));
  ok(o2.write('settings.edit', { changes: { off_weekdays: '6,7' }, reason: 'nghỉ cả Thứ Bảy' }));
  const items = env.rows('TemplateItems').filter((x) => x.template_id === tid && Number(x.revision) === 1).sort((a, b) => a.step_no - b.step_no);
  ok(o2.write('template.edit', {
    template_id: tid, items: [{ ...JSON.parse(JSON.stringify(items[0])), std_max: 70 }, JSON.parse(JSON.stringify(items[1])), { name_vi: 'Áp suất', input_type: 'NUMBER', unit: 'bar', std_type: 'MAX', std_max: 8 }]
  }, { expected_version: tpl().record_version }));
  return { env, tid, mac };
}
async function login(page, code = OWNER_CODE, pin = OWNER_PIN) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9, .home-web, .shift-card', { timeout: 20000 });
}

test('web: Bảng tháng của tháng đã chốt theo ảnh chụp (ngày nghỉ, tiêu chuẩn, hạng mục lúc chốt, dòng "Bản chốt"); tháng sau theo dữ liệu mới; Lịch ngày nghỉ và lịch bảo dưỡng khóa tháng đã chốt', async () => {
  const { env, tid, mac } = setup();
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    await go(page, `#/month?m=${mac.machine_id}&ym=2026-11`);
    await page.waitForSelector('.frz-note', { timeout: 15000 });
    assert.match(await page.textContent('.frz-note'), /Bản chốt: mẫu, gán máy, ngày nghỉ như lúc chốt/);
    assert.equal(await page.locator('th.gc-h.off').count(), 5, 'tháng 11 đã chốt: chỉ 5 Chủ nhật nghỉ (Thứ Bảy nghỉ từ sau khi chốt)');
    const std = await page.locator('.gc-std').allTextContents();
    assert.ok(std.some((x) => /≤ 60/.test(x)), 'tiêu chuẩn lúc chốt: ' + std.join(' | '));
    assert.ok(!std.some((x) => /≤ 70/.test(x)));
    assert.equal(await page.locator('.gc-item:has-text("Áp suất")').count(), 0, 'hạng mục thêm sau khi chốt không có trong tháng đã chốt');
    assert.equal(await page.locator('tr.pm-row').count(), 1, 'việc bảo dưỡng KH 27/11 vẫn có');
    await page.screenshot({ path: path.join(SHOTS, 'd133-web-month-frozen.png') });
    // Tháng 12 (chưa chốt): ngày nghỉ, mẫu mới
    await go(page, `#/month?m=${mac.machine_id}&ym=2026-12`);
    await page.waitForSelector('.gc-item:has-text("Áp suất")', { timeout: 15000 });
    assert.equal(await page.locator('.frz-note').count(), 0);
    assert.equal(await page.locator('th.gc-h.off').count(), 8, 'tháng 12: Thứ Bảy + Chủ nhật');
    // Lịch ngày nghỉ: tháng 11/2026 khóa
    await go(page, '#/admin/offdays');
    await page.waitForSelector('.od-year', { timeout: 15000 });
    if ((await page.textContent('.od-year')).trim() !== '2026') { await page.click('#od-prev'); await page.waitForSelector('.oc-m.oc-locked'); }
    assert.equal(await page.locator('.oc-m.oc-locked').count(), 1);
    assert.match(await page.locator('.oc-m.oc-locked .oc-mt').textContent(), /Đã chốt/);
    assert.equal(await page.locator('.oc-m.oc-locked .oc-d[data-d]:not([disabled])').count(), 0, 'ô ngày tháng đã chốt không bấm được');
    assert.ok(await page.locator('.oc-d[data-d="2026-12-10"]:not([disabled])').count(), 'tháng 12 vẫn sửa được');
    assert.match(await page.textContent('#app-view, main'), /Tháng đã chốt giữ mẫu, gán máy, ngày nghỉ như lúc chốt/);
    // Khoảng ngày chạm tháng đã chốt → báo, không đánh dấu
    await page.fill('#od-from', '2026-11-28');
    await page.fill('#od-to', '2026-12-02');
    await page.click('#od-range');
    await page.waitForFunction(() => /tháng đã chốt/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 5000 });
    await page.screenshot({ path: path.join(SHOTS, 'd133-web-offdays-locked.png') });
    // Lịch bảo dưỡng: tháng 11 khóa, tháng 12 bấm được
    await go(page, `#/templates/${tid}`);
    await page.waitForSelector('[data-plan]', { timeout: 15000 });
    await page.click('[data-plan]');
    await page.waitForSelector('.plan-cal .pc-m', { timeout: 10000 });
    assert.equal(await page.locator('.plan-cal .pc-m.oc-locked').count(), 1);
    assert.equal(await page.locator('.pc-d[data-d="2026-11-27"][disabled]').count(), 1);
    assert.equal(await page.locator('.pc-d[data-d="2026-12-25"]:not([disabled])').count(), 1);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: nhắc chuẩn bị năm mới ở Trang chủ và Chờ xử lý (biểu có bảo dưỡng chưa có lịch năm sau), mở Mẫu; Bảng tháng đã chốt có dòng "Bản chốt"', async () => {
  const { env, mac } = setup();
  setNow(env, '2026-12-05T08:10:00+07:00');
  const app = await openApp({ env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page);
    // Tháng 12/2026: xét năm 2027 — ngày lễ/Tết 2027 có sẵn, KB-01 chưa có lịch bảo dưỡng 2027
    await page.waitForSelector('.pend-card', { timeout: 15000 });
    assert.match(await page.textContent('.pend-card'), /Chuẩn bị năm 2027: 1 việc/);
    await go(page, '#/pending');
    await page.waitForSelector('#yp-card', { timeout: 15000 });
    const t = await page.textContent('#yp-card');
    assert.match(t, /Chuẩn bị năm 2027/);
    assert.match(t, /1 biểu có bảo dưỡng chưa có lịch năm 2027: KB-01/);
    assert.ok(!/ngày lễ\/Tết năm 2027/.test(t), 'đã có ngày lễ/Tết 2027');
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'd133-iphone-year-prep.png') });
    await page.click('#yp-card a[href="#/templates"]');
    await page.waitForFunction(() => location.hash.startsWith('#/templates'), null, { timeout: 10000 });
    // Bảng tháng tháng 11 (đã chốt)
    await go(page, `#/month?m=${mac.machine_id}&ym=2026-11`);
    await page.waitForSelector('.frz-note', { timeout: 15000 });
    assert.ok(await noOverflow(page));
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
