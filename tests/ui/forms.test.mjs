// d1.11 Biểu kiểm tra & bảo dưỡng – Phiên 1: bộ biểu KB-01…16 (mỗi máy một phiếu), ghi ký hiệu như biểu (✓ ✗ △ ○ ● B, Tất cả ✓, Máy dừng),
// lịch ngày nghỉ (Chủ nhật, lễ, Tết: không phải kiểm, ô xám), màn Quản trị › Lịch ngày nghỉ; 1440×900 và 390×844
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };

/** Máy chủ có dữ liệu mẫu, đã tạo biểu KB-01 (máy nén khí) gán cho một máy từ `now` */
function seeded(now, { withForm = true } = {}) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  const out = { env, owner };
  if (withForm) {
    owner.pin(OWNER_PIN);
    const r = owner.write('template.isoSeed', { keys: ['KB-01'] });
    assert.equal(r.ok, true, JSON.stringify(r));
    out.mac = env.rows('Machines').filter((m) => m.active)[0];
    out.asg = uuid();
    const a = owner.write('assignment.edit', { assignment_id: out.asg, machine_id: out.mac.machine_id, template_id: env.g.isoUuid_('KB-01') });
    assert.equal(a.ok, true, JSON.stringify(a));
  }
  return out;
}
async function login(page) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', OWNER_CODE);
  await page.fill('#pin', OWNER_PIN);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
async function pin(page) {
  await page.waitForSelector('.modal .pin-input');
  await page.fill('.modal .pin-input', OWNER_PIN);
  await page.click('.modal-actions .btn.primary');
}

test('web: Tạo bộ biểu kiểm tra & bảo dưỡng → 16 mẫu, mỗi máy một phiếu (15 theo ngày nghỉ theo lịch + chạy thử tuần máy phát) → PIN → đã tạo; Sửa mẫu có ô Nghỉ theo lịch', async () => {
  const NOW = '2026-12-07T08:10:00+07:00';
  const { env } = seeded(NOW, { withForm: false });
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/templates');
    await page.click('#tp-forms');
    await page.waitForSelector('.modal #iso-list');
    assert.equal(await page.locator('#iso-list input:checked').count(), 16);
    const txt = await page.textContent('.modal');
    for (const s of ['KB-01', 'KB-16', 'Máy nén khí', 'Bơm nước chiller', 'Tháp giải nhiệt', 'Phòng máy phát', 'Tủ tụ bù', 'Phòng điện', 'Mỗi tuần', 'nghỉ theo lịch', '✓ Đạt']) assert.ok(txt.includes(s), s);
    await page.screenshot({ path: path.join(SHOTS, 'd111-web-forms-dialog.png') });
    await page.click('.modal-actions .btn.primary');
    await pin(page);
    await page.waitForFunction(() => /Đã tạo 16/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 20000 });
    await page.waitForFunction(() => document.querySelector('.view')?.textContent.includes('Máy nén khí – kiểm tra hằng ngày'), null, { timeout: 20000 });
    const ids = new Set(Array.from({ length: 16 }, (_, i) => env.g.isoUuid_('KB-' + String(i + 1).padStart(2, '0'))));
    const tpls = env.rows('Templates').filter((t) => ids.has(t.template_id));
    assert.equal(tpls.length, 16);
    assert.equal(tpls.filter((t) => t.off_days === true).length, 15);
    // Sửa mẫu: ô "Nghỉ theo lịch công ty" đang chọn; bỏ chọn → lưu không lên phiên bản (hạng mục giữ nguyên)
    const t1 = env.g.isoUuid_('KB-01');
    await go(page, '#/templates/' + t1);
    await page.waitForSelector('#f-off_days');
    assert.equal(await page.isChecked('#f-off_days'), true);
    // Theo tuần: ẩn ô nghỉ theo lịch; về theo ngày hiện lại
    await page.selectOption('#f-frequency', 'WEEK');
    assert.equal(await page.locator('#off-box').isHidden(), true);
    await page.selectOption('#f-frequency', 'DAY');
    assert.equal(await page.locator('#off-box').isVisible(), true);
    await page.uncheck('#f-off_days');
    await page.click('#tp-save');
    await page.waitForFunction(() => /Đã lưu/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 15000 });
    const t = env.rows('Templates').find((x) => x.template_id === t1);
    assert.equal(t.off_days, false);
    assert.equal(t.revision, 1, 'chỉ đổi cờ, ký hiệu và cách kiểm giữ nguyên → không lên phiên bản');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone Chủ nhật: Phiếu hôm nay báo nghỉ, không đếm phải kiểm; màn kiểm báo ngày nghỉ, nút ký hiệu to, Tất cả ✓ + ✗ có ghi chú → lưu ký hiệu', async () => {
  const NOW = '2027-01-03T09:00:00+07:00'; // Chủ nhật
  const s = seeded(NOW);
  const { env } = s;
  const app = await openApp({ env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/today');
    await page.waitForSelector('.shift-card');
    // Dữ liệu mẫu còn phiếu khác (không nghỉ theo lịch) vẫn phải kiểm; biểu KB-01 nghỉ → không đếm, chỉ báo một dòng
    const ring = (await page.textContent('.ring-num')).trim();
    const nDue = env.rows('Assignments').filter((a) => a.active && a.template_id !== env.g.isoUuid_('KB-01')).length;
    assert.ok(ring.includes('0/' + nDue), ring + ' / ' + nDue);
    assert.ok((await page.textContent('.view')).includes('1 phiếu hôm nay nghỉ (Nghỉ hằng tuần · 每周休息日)'));
    assert.equal(await page.locator('.due-item.st-offday').count(), 0, 'không nằm trong Chưa kiểm');
    await page.click('[data-f="all"]');
    await page.waitForSelector('.due-item.st-offday');
    assert.ok((await page.textContent('.due-item.st-offday')).includes('Nghỉ hằng tuần'));
    await page.click('.due-item.st-offday');
    await page.waitForSelector('.ci-opts.syms');
    assert.ok((await page.textContent('.check-page')).includes('Hôm nay là ngày nghỉ (Nghỉ hằng tuần · 每周休息日)'));
    assert.equal(await page.locator('.ci').count(), 10);
    assert.equal(await page.locator('#ci-0 .opt').count(), 6);
    assert.deepEqual(await page.locator('#ci-0 .opt-sym').allTextContents(), ['✓', '✗', '△', '○', '●', 'B']);
    // Mục 1 ✗ (chọn trước), rồi Tất cả ✓ điền 9 mục còn trống
    await page.click('#ci-0 [data-choice="NG"]');
    await page.waitForSelector('#note-0:not([hidden])');
    await page.fill('#n-0', 'Màn hình báo E05');
    await page.click('#ck-all-ok');
    await page.waitForFunction(() => /Đã điền 9 mục/.test(document.querySelector('#toast')?.textContent || ''));
    assert.equal(await page.locator('.opt.on').count(), 10);
    assert.ok((await page.textContent('#ck-filled')).includes('10/10'));
    // Cách kiểm tra dài: gập lại
    assert.ok(await page.locator('details.ci-how').count() > 0);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'd111-iphone-check-syms.png'), fullPage: true });
    await page.click('#ck-save');
    await page.waitForFunction(() => location.hash.startsWith('#/today') || location.hash.startsWith('#/m/') || location.hash === '#/', null, { timeout: 20000 }).catch(() => {});
    await page.waitForFunction(() => true);
    // Lượt đã lên máy chủ: ký hiệu ✗ và ✓
    for (let i = 0; i < 40 && !env.rows('Runs').length; i++) await page.waitForTimeout(250);
    const run = env.rows('Runs')[0];
    assert.ok(run, 'đã lưu lượt kiểm');
    assert.equal(run.work_date, '2027-01-03');
    assert.equal(run.fail_count, 1);
    assert.deepEqual(run.results_json.map((x) => x.sym), ['✗', '✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓']);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('web: Bảng tháng 01/2027 — lễ 01/01, Chủ nhật ô xám, không tính bỏ sót; ô ghi ký hiệu như biểu', async () => {
  const s = seeded('2026-12-31T08:00:00+07:00');
  const { env } = s;
  const NOW = '2027-01-06T08:10:00+07:00';
  setNow(env, '2027-01-04T09:00:00+07:00');
  const kt = s.owner;
  const items = env.rows('TemplateItems').filter((x) => x.template_id === env.g.isoUuid_('KB-01')).sort((a, b) => a.step_no - b.step_no);
  const r = kt.write('check.submit', { run_id: uuid(), assignment_id: s.asg, template_revision: 1, work_date: '2027-01-04', results: items.map((it, i) => ({ item_key: it.item_key, choice: i === 1 ? 'CLEAN' : 'OK' })) });
  assert.equal(r.ok, true, JSON.stringify(r));
  setNow(env, NOW);
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    await go(page, `#/month?m=${encodeURIComponent(s.mac.machine_id)}&ym=2027-01`);
    await page.waitForSelector('.mgrid');
    const tab = page.locator(`[data-tab^="${env.g.isoUuid_('KB-01')}|"]`);
    if (await tab.count()) { await tab.click(); await page.waitForSelector(`[data-tab^="${env.g.isoUuid_('KB-01')}|"].on`); }
    const offHead = await page.locator('.mgrid thead .gc-h.off').allTextContents();
    for (const d of ['1', '3', '10', '17', '24', '31']) assert.ok(offHead.includes(d), 'ô xám ' + d);
    assert.ok(!offHead.includes('2') && !offHead.includes('4'));
    // Bỏ sót: 02 (Thứ Bảy), 05 (Thứ Ba); lễ 01/01 và Chủ nhật 03 không tính
    const kpi = await page.locator('.kpi', { hasText: 'Bỏ sót' }).textContent();
    assert.ok(/2\s*$/.test(kpi.trim()), kpi);
    const row2 = await page.locator('.mgrid tbody tr').nth(1).locator('td.gc').allTextContents();
    assert.equal(row2[3], '○', 'ô ghi ký hiệu ○ Đã vệ sinh');
    assert.equal(row2[0], '');
    assert.equal(row2[1], '–');
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'd111-web-month-off.png') });
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('Quản trị › Lịch ngày nghỉ: mở năm 2027 có Tết 01/02 – 14/02; thêm Thứ Bảy và ngày lễ 31/12 → lý do, PIN → lưu cài đặt (web + iPhone không tràn)', async () => {
  const NOW = '2026-12-07T08:10:00+07:00';
  const { env } = seeded(NOW, { withForm: false });
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/account');
    await page.waitForSelector('a[href="#/admin/offdays"]');
    await page.click('a[href="#/admin/offdays"]');
    await page.waitForSelector('.oc-months');
    assert.equal((await page.textContent('.od-year')).trim(), '2027');
    const list = await page.textContent('.od-list');
    assert.ok(list.includes('Nghỉ Tết: 01/02 – 14/02'), list);
    assert.ok(list.includes('Nghỉ lễ: 01/01'));
    assert.equal(await page.locator('.oc-d.k-tet').count(), 14);
    assert.equal(await page.isChecked('[data-wd="7"]'), true);
    assert.equal(await page.locator('#od-save[disabled]').count(), 1, 'chưa đổi → chưa lưu được');
    await page.check('[data-wd="6"]');
    await page.click('.oc-d[data-d="2027-12-31"]');
    assert.ok((await page.textContent('.od-list')).includes('31/12'));
    await page.screenshot({ path: path.join(SHOTS, 'd111-web-offdays.png'), fullPage: true });
    await page.click('#od-save');
    await page.waitForSelector('.modal #ask-text');
    await page.fill('.modal #ask-text', 'Lịch 2027');
    await page.click('.modal-actions .btn.primary');
    await pin(page);
    await page.waitForFunction(() => /Đã lưu/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 15000 });
    env.g.dbReset_();
    assert.equal(env.g.setting_('off_weekdays'), '6,7');
    const dates = env.g.setting_('off_dates_json');
    assert.equal(dates.length, 22);
    assert.deepEqual(dates[dates.length - 1], { d: '2027-12-31', t: 'HOLIDAY' });
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
  const app2 = await openApp({ env, now: NOW, ...IPHONE });
  try {
    await login(app2.page);
    await go(app2.page, '#/admin/offdays');
    await app2.page.waitForSelector('.oc-months');
    assert.ok(await noOverflow(app2.page));
    assert.equal(await app2.page.isChecked('[data-wd="6"]'), true);
    await app2.page.screenshot({ path: path.join(SHOTS, 'd111-iphone-offdays.png') });
    assert.deepEqual(app2.consoleErrors, []);
  } finally { await app2.close(); }
});
