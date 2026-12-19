// d1.20 Checksheet – In hồ sơ tháng: Báo cáo → thẻ Hồ sơ tháng (Trưởng bộ phận trở lên): chọn tháng (mặc định tháng vừa xong),
// xem trước các thiết bị, In hồ sơ tháng → thanh tiến độ (dossier.start → step… → finish) → tải PDF cả tập; danh sách Hồ sơ đã in
// (Drive) tải lại được; người kiểm không có thẻ; 1440×900 và 390×844
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, linkMe, uuid } from '../helpers.mjs';

const NOW = '2026-12-05T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const KT = ['KT-A', '583920'];
const TBP = ['TBP-A', '583921'];
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };

/** Mẫu KB-01 theo ngày gán TB-0007, TB-0008 (khu vực A) và TB-0031 (khu vực B); kiểm vài ngày tháng 11 */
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
  for (const code of ['TB-0007', 'TB-0008', 'TB-0031']) {
    asg[code] = uuid();
    ok(owner.write('assignment.edit', { assignment_id: asg[code], machine_id: mac(code).machine_id, template_id: tid }));
  }
  for (const d of ['2026-11-03', '2026-11-04']) {
    setNow(env, d + 'T09:00:00+07:00');
    for (const code of ['TB-0007', 'TB-0031']) ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg[code], template_revision: 1, work_date: d, results: [{ item_key: key, value: d.endsWith('04') && code === 'TB-0007' ? 70 : 50, note: 'nóng' }] }));
  }
  setNow(env, NOW);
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

test('web: Trưởng BP in hồ sơ tháng 11 — xem trước 2 thiết bị khu vực mình, tiến độ theo bước, tải PDF cả tập, Hồ sơ đã in tải lại', async () => {
  const { env } = setup();
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  const steps = [];
  page.on('request', (req) => {
    if (req.method() !== 'POST') return;
    try { const b = JSON.parse(req.postData() || '{}'); if (/^dossier\./.test(b.action)) steps.push(b.action); } catch (e) { /* bỏ qua */ }
  });
  try {
    await login(page, ...TBP);
    await go(page, '#/reports');
    await page.waitForSelector('#rpt-tab-ds');
    await page.click('#rpt-tab-ds');
    await page.waitForSelector('#ds-print');
    assert.equal(await page.getAttribute('#rpt-tab-ds', 'aria-selected'), 'true');
    // d1.41: mặc định mỗi hệ một biểu; bài này giữ cách cũ (mỗi máy một mục) — xem tests/ui/system_sheet.test.mjs
    assert.equal(await page.isChecked('#ds-group'), true);
    await page.uncheck('#ds-group');
    await page.waitForFunction(() => !document.querySelector('.ds-preview summary').textContent.includes('in thành'));
    const card = await page.textContent('.ds-card');
    assert.ok(card.includes('11/2026'), 'mặc định tháng vừa xong');
    assert.ok(card.includes('2 thiết bị · 2 biểu'), card);
    assert.ok(!(await page.isVisible('#ds-ut')), 'không có đồng hồ → không có ô điện nước');
    await page.click('.ds-preview summary');
    const list = await page.textContent('.ds-list');
    assert.ok(list.includes('TB-0007') && list.includes('TB-0008') && !list.includes('TB-0031'), list);
    assert.ok(await noOverflow(page));
    await page.waitForFunction(() => document.querySelector('#ds-hist')?.textContent.includes('chưa in'), null, { timeout: 15000 });
    await page.screenshot({ path: path.join(SHOTS, 'ds-web.png'), fullPage: true });

    await page.click('#ds-print');
    await page.waitForSelector('.modal #of-open', { timeout: 30000 });
    assert.equal(steps.filter((x) => x !== 'dossier.list')[0], 'dossier.start');
    assert.ok(steps.includes('dossier.step'));
    assert.equal(steps.filter((x) => x === 'dossier.finish').length, 1);
    assert.ok((await page.textContent('.modal')).includes('Drive'));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#of-open')]);
    assert.equal(dl.suggestedFilename(), 'HoSo_Checksheet_2026-11.pdf');
    const fs = await import('node:fs');
    const pdf = fs.readFileSync(await dl.path(), 'utf8');
    assert.ok(pdf.includes('HỒ SƠ KIỂM TRA THIẾT BỊ — 11/2026'));
    assert.ok(pdf.includes('Mục 2/2'));
    await page.click('.modal-actions .btn');
    // Hết tiến độ, nút in dùng lại được; Hồ sơ đã in có một dòng
    await page.waitForFunction(() => !document.querySelector('.ds-progress') && !document.querySelector('#ds-print').disabled);
    await page.waitForSelector('#ds-hist [data-get]', { timeout: 15000 });
    const hist = await page.textContent('#ds-hist');
    assert.ok(hist.includes('11/2026') && hist.includes('TBP-A') && hist.includes('2 mục'), hist);
    await page.click('#ds-hist [data-get]');
    await page.waitForSelector('.modal #of-open', { timeout: 20000 });
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#of-open')]);
    assert.equal(dl2.suggestedFilename(), 'HoSo_Checksheet_2026-11.pdf');
    await page.click('.modal-actions .btn');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: Trưởng BP in không lưu Drive (vừa màn hình, có tiến độ); người kiểm không có thẻ Hồ sơ tháng', async () => {
  const { env } = setup();
  const app = await openApp({ env, now: NOW, ...IPHONE, delays: { 'dossier.step': 400 } });
  const { page } = app;
  try {
    await login(page, ...TBP);
    await go(page, '#/reports/dossier');
    await page.waitForSelector('#ds-print');
    assert.ok(await noOverflow(page));
    await page.uncheck('#ds-drive');
    await page.click('#ds-print');
    await page.waitForSelector('.ds-progress', { timeout: 10000 });
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'ds-iphone-progress.png') });
    await page.waitForSelector('.modal #of-open', { timeout: 30000 });
    assert.ok(!(await page.textContent('.modal')).includes('Drive'));
    await page.click('.modal-actions .btn');
    await page.waitForFunction(() => document.querySelector('#ds-hist')?.textContent.includes('chưa in'), null, { timeout: 15000 });
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }

  const app2 = await openApp({ env, now: NOW, ...IPHONE });
  try {
    await login(app2.page, ...KT);
    await go(app2.page, '#/reports');
    await app2.page.waitForSelector('#rp-pdf, .empty-state', { timeout: 15000 });
    assert.equal(await app2.page.locator('#rpt-tab-ds').count(), 0);
  } finally { await app2.close(); }
});
