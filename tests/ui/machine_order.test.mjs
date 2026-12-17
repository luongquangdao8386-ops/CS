// d1.35: thiết bị xếp theo từng hệ (Loại → tên số tự nhiên → mã) ở Kiểm tra hôm nay và Thiết bị — máy cùng loại khai báo
// ở M&E vào lúc khác nhau (mã không liền) vẫn đứng liền nhau; iPhone 390×844
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, linkMe, meFeed, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const eq = (code, name, cat) => ({
  equipment_id: 'eq-' + code, equipment_code: code, name_vi: name, name_zh: name, location_id: 'loc-a', status: 'RUNNING',
  category_vi: cat, category_zh: cat, model: '', qr_key: ('QR' + code.replace(/\D/g, '')).padEnd(20, 'A'), archived: false
});
const ORDER = ['TB-0013', 'TB-0020', 'TB-0015', 'TB-0030', 'TB-0014', 'TB-0016'];

test('iPhone: Kiểm tra hôm nay và Thiết bị xếp theo hệ (4 bình tích khí liền nhau, rồi máy nén khí), không theo mã máy', async () => {
  const NOW = '2026-12-17T08:10:00+07:00';
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env, meFeed({
    equipment: [
      eq('TB-0013', 'Bình tích khí #1', 'Bình tích khí'),
      eq('TB-0014', 'Máy nén khí #1', 'Máy nén khí'),
      eq('TB-0015', 'Bình tích khí #3', 'Bình tích khí'),
      eq('TB-0016', 'Máy nén khí #2', 'Máy nén khí'),
      eq('TB-0020', 'Bình tích khí #2', 'Bình tích khí'),
      eq('TB-0030', 'Bình tích khí #4', 'Bình tích khí')
    ]
  }));
  env.g.dbReset_();
  env.g.syncMachines_(true);
  owner.pin(OWNER_PIN);
  const tid = uuid();
  assert.equal(owner.write('template.edit', { template_id: tid, name_vi: 'Kiểm tra hằng ngày', frequency: 'DAY', items: [{ name_vi: 'Tình trạng', input_type: 'PASS_FAIL' }] }).ok, true);
  for (const m of env.rows('Machines')) assert.equal(owner.write('assignment.edit', { assignment_id: uuid(), machine_id: m.machine_id, template_id: tid }).ok, true);
  const app = await openApp({ env, now: NOW });
  const { page } = app;
  try {
    await page.waitForSelector('#emp', { timeout: 15000 });
    await page.fill('#emp', OWNER_CODE);
    await page.fill('#pin', OWNER_PIN);
    await page.click('#login-btn');
    await page.waitForSelector('.grid9', { timeout: 20000 });
    await go(page, '#/today');
    await page.waitForSelector('.due-item');
    assert.deepEqual(await page.locator('.due-item .code').allTextContents(), ORDER);
    await page.screenshot({ path: path.join(SHOTS, 'd135-today-order.png') });
    await go(page, '#/machines');
    await page.waitForSelector('.rec-card');
    assert.deepEqual(await page.locator('.rec-card .code').allTextContents(), ORDER);
  } finally { await app.close(); }
});
