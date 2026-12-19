// d1.42 Biểu mẫu trống: Báo cáo → thẻ Biểu mẫu trống → mỗi mẫu một dòng (mã biểu, tên, hạng mục, thiết bị) → Tải biểu mẫu
// (template.formPdf; chọn tháng thì gửi ym). Mẫu checksheet có nút sang thẻ này. Hồ sơ tháng không còn ô gộp hệ. 1440×900 và 390×844
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, linkMe, uuid, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-19T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const TBP = ['TBP-A', '583921'];
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };

function setup() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  userClient(env, TBP[0], 3, TBP[1], 'loc-a');
  owner.pin(OWNER_PIN);
  ok(owner.write('template.isoSeed', { keys: ['KB-01', 'KB-09'] }));
  const kb01 = env.rows('Templates').find((t) => t.frequency === 'DAY');
  // Dữ liệu cũ (trước d1.43): KB-09 chưa có mã
  const kb09 = env.rows('Templates').find((t) => t.frequency === 'WEEK');
  assert.equal(kb01.form_code, 'KB-01', 'd1.43: bộ biểu tạo ra có mã sẵn');
  ok(owner.write('template.edit', { template_id: kb09.template_id, form_code: '' }, { expected_version: kb09.record_version }));
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  for (const code of ['TB-0007', 'TB-0008']) ok(owner.write('assignment.edit', { assignment_id: uuid(), machine_id: mac(code).machine_id, template_id: kb01.template_id }));
  env.g.dbReset_();
  return { env };
}
async function login(page, code, pin) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}

test('web: Báo cáo → Biểu mẫu trống → KB-01 (2 thiết bị) → Tải biểu mẫu → PDF biểu trống có mã biểu; Hồ sơ tháng không còn ô gộp', async () => {
  const { env } = setup();
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  const calls = [];
  page.on('request', (req) => {
    if (req.method() !== 'POST') return;
    try { const b = JSON.parse(req.postData() || '{}'); if (b.action === 'template.formPdf') calls.push(b.payload); } catch (e) { /* bỏ qua */ }
  });
  try {
    await login(page, ...TBP);
    await go(page, '#/reports');
    await page.waitForSelector('#rpt-tab-bf');
    assert.equal(await page.locator('#rp-m optgroup').count(), 0, 'không còn nhóm Theo hệ');
    await page.click('#rpt-tab-bf');
    await page.waitForSelector('.bf-list');
    assert.equal(await page.getAttribute('#rpt-tab-bf', 'aria-selected'), 'true');
    const rows = await page.$$eval('.bf-row', (els) => els.map((el) => [el.querySelector('.bf-code').textContent.trim(), el.querySelector('.bf-name').textContent.trim(), el.querySelector('.bf-n').textContent.trim()]));
    assert.equal(rows.length, 2);
    assert.equal(rows[0][0], 'KB-01', 'biểu có mã lên đầu');
    assert.match(rows[0][1], /Máy nén khí/i);
    assert.match(rows[0][2], /^2 thiết bị/);
    assert.match(rows[1][0], /chưa có mã biểu/);
    assert.match(await page.textContent('.bf-card'), /Mẫu checksheet → Sửa → Mã biểu mẫu/);
    // Tự điền mã biểu (d1.43): KB-09 lấy lại khóa của bộ
    await page.click('#bf-fill');
    await page.waitForFunction(() => !document.querySelector('#bf-fill') && document.querySelectorAll('.bf-row .bf-code strong').length === 2, null, { timeout: 15000 });
    assert.deepEqual(await page.$$eval('.bf-row .bf-code', (els) => els.map((e) => e.textContent.trim())), ['KB-01', 'KB-09']);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'd142-web-blank-forms.png'), fullPage: true });
    await page.click('.bf-row:first-child .bf-dl');
    await page.waitForSelector('.modal #of-open', { timeout: 30000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#of-open')]);
    assert.equal(dl.suggestedFilename(), 'BieuMau_KB-01.pdf');
    const fs = await import('node:fs');
    const pdf = fs.readFileSync(await dl.path(), 'utf8');
    assert.ok(pdf.includes('Mã biểu mẫu · 表单编号: KB-01'));
    assert.ok(pdf.includes('Tháng · 月份: _____/________'));
    await page.click('.modal-actions .btn');
    assert.deepEqual(Object.keys(calls[0]), ['template_id'], 'không chọn tháng: chỉ gửi mẫu');
    // Hồ sơ tháng: không còn ô "Mỗi hệ thống một biểu"
    await page.click('#rpt-tab-ds');
    await page.waitForSelector('#ds-print');
    assert.equal(await page.locator('#ds-group').count(), 0);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: Mẫu checksheet → nút Biểu mẫu trống → chọn tháng 01/2027 → tải gửi ym; vừa màn hình', async () => {
  const { env } = setup();
  const app = await openApp({ env, now: NOW, ...IPHONE });
  const { page } = app;
  const calls = [];
  page.on('request', (req) => {
    if (req.method() !== 'POST') return;
    try { const b = JSON.parse(req.postData() || '{}'); if (b.action === 'template.formPdf') calls.push(b.payload); } catch (e) { /* bỏ qua */ }
  });
  try {
    await login(page, ...TBP);
    await go(page, '#/templates');
    await page.waitForSelector('#tp-blank');
    await page.click('#tp-blank');
    await page.waitForSelector('.bf-list');
    await page.selectOption('#bf-ym', '2027-01');
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'd142-iphone-blank-forms.png') });
    await page.click('.bf-row:first-child .bf-dl');
    await page.waitForSelector('.modal #of-open', { timeout: 30000 });
    assert.match(await page.textContent('.modal'), /Biểu mẫu KB-01 đã sẵn sàng/);
    assert.equal(calls[0].ym, '2027-01');
    await page.click('.modal-actions .btn');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
