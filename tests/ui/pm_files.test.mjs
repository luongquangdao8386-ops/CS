// d1.58 Kế hoạch – Thực hiện: thẻ "Tải tệp lưu hồ sơ (PDF)" — tờ kế hoạch năm chung cho cả hệ máy và hồ sơ thực hiện từng máy; chọn hệ,
// chọn máy, tải; M&E không trả lời thì báo tệp thiếu phần M&E; máy chủ cũ (chưa có quyền) thì không hiện thẻ. 390×844 và 1440×900.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, linkMe, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const NOW = '2027-01-15T09:00:00+07:00';
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/** KB-01 gán hai máy, KB-02 gán máy thứ ba; M&E có việc quý ở máy 1 và một máy chỉ có việc M&E */
function seeded() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  owner.pin(OWNER_PIN);
  assert.equal(owner.write('template.isoSeed', { keys: ['KB-01', 'KB-02'] }).ok, true);
  const t1 = env.g.isoUuid_('KB-01'), t2 = env.g.isoUuid_('KB-02');
  const macs = env.rows('Machines').filter((m) => m.active);
  [[macs[0], t1], [macs[1], t1], [macs[2], t2]].forEach(([m, t]) => assert.equal(owner.write('assignment.edit',
    { assignment_id: uuid(), machine_id: m.machine_id, template_id: t, start_date: '2027-01-01' }).ok, true));
  const me = linkMe(env);
  me.pm = (y) => ({ rev: 'r1', year: Number(y), today: '', plans: Number(y) !== 2027 ? [] : [{ plan_id: 'p1', plan_code: 'KH-0001', equipment_id: macs[0].machine_id, equipment_code: macs[0].machine_code,
    equipment_name_vi: macs[0].name_vi, equipment_name_zh: macs[0].name_zh, location_id: macs[0].area_id, title_vi: 'KB-01 · Bảo dưỡng quý', title_zh: 'KB-01 · 季度保养', interval_type: 'DATES', interval_value: '', active: true,
    checklist: { template_id: 'c1', revision: 1, name_vi: 'C', name_zh: '单', form_code: '', steps: [{ no: 1, label_vi: 'Thay lọc dầu', label_zh: '更换油滤' }] },
    occurrences: ['2027-03-19', '2027-06-18', '2027-09-17', '2027-12-17'].map((date) => ({ date, status: 'PLANNED' })) }] });
  return { env, owner, macs, t1, t2, me };
}
async function login(page) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', OWNER_CODE);
  await page.fill('#pin', OWNER_PIN);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9, .home-web, .shift-card', { timeout: 20000 });
}
const closeModal = async (page) => { await page.click('.modal .actions button, .modal footer button, .modal .btn:not(#of-open)'); await page.waitForSelector('.modal', { state: 'detached' }); };

test('web: chọn hệ máy → tờ kế hoạch năm; chọn máy → hồ sơ thực hiện có số BC; lọc biểu thì hai ô chọn theo biểu', async () => {
  const s = seeded();
  const app = await openApp({ env: s.env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/reports/pm?y=2027');
    await page.waitForSelector('.pmf');
    const tpls = await page.locator('#pmf-t option').allTextContents();
    assert.equal(tpls.length, 2);
    assert.match(tpls[0], /^KB-01 · Máy nén khí .*\(2 máy/);
    assert.match(tpls[1], /^KB-02 .*\(1 máy/);
    assert.equal(await page.locator('#pmf-m option').count(), 3);
    await page.screenshot({ path: path.join(SHOTS, 'd158-web-pm-files.png') });
    await page.click('#pmf-t-dl');
    await page.waitForSelector('.modal #of-open');
    let m = await page.textContent('.modal');
    assert.ok(m.includes('KeHoachBaoDuong_KB-01_2027.pdf') && m.includes('Đã tạo tờ kế hoạch năm 2027'), m);
    await closeModal(page);
    await page.selectOption('#pmf-m', s.macs[1].machine_id);
    await page.click('#pmf-m-dl');
    await page.waitForSelector('.modal #of-open');
    m = await page.textContent('.modal');
    assert.ok(m.includes(`HoSoBaoDuong_${s.macs[1].machine_code}_2027.pdf`) && /BC-2701-\d{3}/.test(m), m);
    await closeModal(page);
    await page.selectOption('#pr-t', s.t2);
    await page.waitForFunction(() => document.querySelectorAll('#pmf-t option').length === 1 && document.querySelectorAll('#pmf-m option').length === 1);
    assert.match(await page.textContent('#pmf-t'), /KB-02/);
    // Lọc rồi bỏ lọc: máy đã chọn vẫn giữ
    await page.selectOption('#pr-t', '');
    await page.waitForFunction(() => document.querySelectorAll('#pmf-m option').length === 3);
    assert.equal(await page.inputValue('#pmf-m'), s.macs[1].machine_id);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: thẻ tải tệp vừa màn 390, nút đủ lớn để chạm; M&E không trả lời thì vẫn tải được và báo thiếu phần M&E', async () => {
  const s = seeded();
  s.me.pmDown = true;
  const app = await openApp({ env: s.env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/reports/pm?y=2027');
    await page.waitForSelector('.pmf');
    assert.ok(await noOverflow(page));
    for (const id of ['#pmf-t-dl', '#pmf-m-dl', '#pmf-t', '#pmf-m']) {
      const b = await page.locator(id).boundingBox();
      assert.ok(b.x >= 0 && b.x + b.width <= 390 && b.height >= 36, id + ' ' + JSON.stringify(b));
    }
    await page.locator('.pmf').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, 'd158-iphone-pm-files.png') });
    await page.click('#pmf-t-dl');
    await page.waitForSelector('.modal #of-open');
    assert.ok((await page.textContent('body')).includes('Tệp này thiếu phần việc M&E'));
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
