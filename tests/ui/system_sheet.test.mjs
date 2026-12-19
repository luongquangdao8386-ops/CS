// d1.41 Biểu theo hệ: Báo cáo → ô chọn có nhóm "Theo hệ — mỗi biểu một tờ" (máy cùng khu vực, cùng biểu, ≥ 2 máy) → xem trước từng máy
// + việc M&E trong tháng → Tải PDF biểu theo hệ (report.pdf system); Hồ sơ tháng ô "Mỗi hệ thống một biểu" (mặc định bật) → một mục cho
// cả hệ; phiếu một máy có bảng việc M&E dưới bản xem trước. 1440×900 và 390×844
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, linkMe, uuid } from '../helpers.mjs';

const NOW = '2026-12-05T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const TBP = ['TBP-A', '583921'];
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };

function setup() {
  const env = freshServer({ now: '2026-12-01T08:00:00+07:00' });
  const owner = ownerClient(env);
  const me = linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  me.pm = (y) => ({
    rev: 'r' + y, year: Number(y), today: '', plans: Number(y) !== 2026 ? [] : [{
      plan_id: 'p8', plan_code: 'KH-0008', equipment_id: 'eq-8', equipment_code: 'TB-0008', location_id: 'loc-a', title_vi: 'Thay lọc dầu máy nén', title_zh: '更换油滤',
      interval_type: 'MONTH', interval_value: 1, active: true, checklist: null,
      occurrences: [{ date: '2026-12-02', status: 'DONE', done_date: '2026-12-02', done_by_name: 'Trần Văn Hùng', work_order_code: 'BT-2612-001' }]
    }]
  });
  userClient(env, TBP[0], 3, TBP[1], 'loc-a');
  const tid = uuid();
  const r = ok(owner.write('template.edit', { template_id: tid, name_vi: 'Biểu kiểm tra máy nén khí', frequency: 'DAY', form_code: 'KB-01', items: [{ name_vi: 'Áp suất', input_type: 'NUMBER', unit: 'bar', std_type: 'MAX', std_max: 8 }] }));
  const key = r.data.items[0].item_key;
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  const asg = {};
  for (const code of ['TB-0007', 'TB-0008']) {
    asg[code] = uuid();
    ok(owner.write('assignment.edit', { assignment_id: asg[code], machine_id: mac(code).machine_id, template_id: tid }));
  }
  for (const d of ['2026-12-01', '2026-12-02']) {
    setNow(env, d + 'T09:00:00+07:00');
    for (const code of ['TB-0007', 'TB-0008']) ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg[code], template_revision: 1, work_date: d, results: [{ item_key: key, value: 7 }] }));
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

test('web: Báo cáo → chọn hệ Máy nén khí (2 máy) → xem trước từng máy + việc M&E → tải PDF biểu theo hệ; phiếu một máy có bảng việc M&E', async () => {
  const { env } = setup();
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page, ...TBP);
    await go(page, '#/reports');
    await page.waitForSelector('#rp-m optgroup', { state: 'attached' });
    const groups = await page.$$eval('#rp-m optgroup', (gs) => gs.map((g) => [g.label, [...g.querySelectorAll('option')].map((o) => o.textContent)]));
    assert.match(groups[0][0], /Theo hệ/);
    assert.equal(groups[0][1].length, 1, 'một hệ (TB-0007, TB-0008)');
    assert.match(groups[0][1][0], /^KB-01 · Biểu kiểm tra máy nén khí.* \(2 máy · 2台\)$/);
    // Phiếu một máy (TB-0008): bảng việc M&E dưới bản xem trước
    await page.selectOption('#rp-m', { label: groups[1][1].find((x) => x.startsWith('TB-0008')) });
    await page.waitForSelector('#rp-me .rp-me-tbl', { timeout: 15000 });
    assert.match(await page.textContent('#rp-me'), /Thay lọc dầu máy nén[\s\S]*BT-2612-001/);
    // Chọn hệ
    await page.selectOption('#rp-m', { label: groups[0][1][0] });
    await page.waitForSelector('.rp-sys');
    const paper = await page.textContent('.rp-sys');
    assert.ok(paper.includes('BIỂU KIỂM TRA MÁY NÉN KHÍ') && paper.includes('TB-0007') && paper.includes('TB-0008'), paper);
    assert.equal(await page.locator('.rp-sys .mgrid').count(), 2, 'xem trước từng máy');
    assert.equal(await page.locator('#rp-xlsx').count(), 0, 'biểu theo hệ chỉ có PDF');
    await page.waitForSelector('#rp-me .rp-me-tbl', { timeout: 15000 });
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'd141-web-system.png'), fullPage: true });
    await page.click('#rp-pdf');
    await page.waitForSelector('.modal #of-open', { timeout: 30000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#of-open')]);
    assert.match(dl.suggestedFilename(), /^BC-2612-\d{3}_KB-01_2026-12\.pdf$/);
    const fs = await import('node:fs');
    const pdf = fs.readFileSync(await dl.path(), 'utf8');
    assert.ok(pdf.includes('BIỂU KIỂM TRA MÁY NÉN KHÍ'));
    assert.ok(pdf.includes('Hệ thống · 系统: 2 thiết bị'));
    await page.click('.modal-actions .btn');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: Hồ sơ tháng — ô Mỗi hệ thống một biểu bật sẵn, 2 máy in thành 1 biểu, tiến độ ghi tên hệ; vừa màn hình', async () => {
  const { env } = setup();
  const app = await openApp({ env, now: NOW, ...IPHONE, delays: { 'dossier.step': 1500 } });
  const { page } = app;
  const starts = [];
  page.on('request', (req) => {
    if (req.method() !== 'POST') return;
    try { const b = JSON.parse(req.postData() || '{}'); if (b.action === 'dossier.start') starts.push(b.payload); } catch (e) { /* bỏ qua */ }
  });
  try {
    await login(page, ...TBP);
    await go(page, '#/reports/dossier?ym=2026-12');
    await page.waitForSelector('#ds-print');
    assert.equal(await page.isChecked('#ds-group'), true);
    assert.match(await page.textContent('.ds-preview summary'), /in thành 1 biểu/);
    assert.ok(await noOverflow(page));
    await page.uncheck('#ds-drive');
    await page.click('#ds-print');
    await page.waitForSelector('.ds-progress', { timeout: 10000 });
    await page.waitForFunction(() => /KB-01 · Biểu kiểm tra máy nén khí.*\(2 thiết bị/.test(document.querySelector('.ds-progress')?.textContent || ''), null, { timeout: 10000 });
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'd141-iphone-dossier.png') });
    await page.waitForSelector('.modal #of-open', { timeout: 30000 });
    assert.equal(starts[0].group, true);
    await page.click('.modal-actions .btn');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
