// d1.27 Điện nước Phiên 5: thất thoát — Trưởng bộ phận thấy "N đồng hồ tổng thất thoát vượt ngưỡng" ở Trang chủ / số Chờ xử lý, tab Thất thoát
// (tháng vừa xong) → Ghi cách xử lý → mục hết khỏi Chờ xử lý, báo cáo tháng in bảng Cách xử lý; ngưỡng riêng ở Sửa đồng hồ (đồng hồ tổng),
// trang đồng hồ ghi "riêng"; nhánh thuần không có ô ngưỡng; 390×844 và 1440×900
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
const tc = async (pg, sel) => String(await pg.textContent(sel)).replace(/[  ]/g, ' ');
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const viewHas = (page, s, timeout = 15000) => page.waitForFunction((x) => document.querySelector('.view')?.textContent.replace(/[  ]/g, ' ').includes(x), s, { timeout });

/** Điện tổng E-TONG 100/ngày, nhánh 60 + 38 (chênh 2 %, trong ngưỡng 3 %); nước tổng W-TONG 10/ngày, nhánh W-N1 11/ngày (nhánh lớn hơn tổng 10 %) */
function setup() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const kt = userClient(env, KT[0], 2, KT[1], 'loc-a');
  userClient(env, TBP[0], 3, TBP[1], 'loc-a');
  const ids = {};
  const add = (code, name, type, parent, perDay) => {
    const id = uuid();
    ok(owner.write('meter.edit', { meter_id: id, meter_code: code, name_vi: name, utility_type: type, area_id: 'loc-a', ...(parent ? { parent_meter_id: ids[parent] } : {}) }));
    ids[code] = id;
    for (let i = 0; i <= 30; i++) {
      const day = new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
      ok(kt.write('reading.create', { reading_id: uuid(), meter_id: id, measured_at: `${day}T07:00:00+07:00`, cumulative_value: 1000 + perDay * i }));
    }
  };
  add('E-TONG', 'Điện tổng xưởng A', 'ELECTRICITY', '', 100);
  add('E-N1', 'Nhánh máy nén', 'ELECTRICITY', 'E-TONG', 60);
  add('E-N2', 'Nhánh chiếu sáng', 'ELECTRICITY', 'E-TONG', 38);
  add('W-TONG', 'Nước tổng xưởng A', 'WATER', '', 10);
  add('W-N1', 'Nước nhà ăn', 'WATER', 'W-TONG', 11);
  return { env, ids };
}
async function login(page, code, pin) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}

test('web: Trưởng bộ phận — Trang chủ báo thất thoát, Chờ xử lý tab Thất thoát → Ghi cách xử lý → mục hết; báo cáo tháng có bảng Cách xử lý', async () => {
  const { env, ids } = setup();
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page, ...TBP);
    // Hỏi máy chủ nền (vài giây sau khi mở app) → ô Chờ bạn xử lý
    await page.waitForFunction(() => document.querySelector('.pend-card')?.textContent.includes('1 đồng hồ tổng thất thoát vượt ngưỡng'), null, { timeout: 20000 });
    assert.ok(app.calls.includes('meter.balanceAlerts'));
    await go(page, '#/pending');
    await page.waitForSelector('[data-tab="loss"]', { timeout: 15000 });
    assert.match(await tc(page, '[data-tab="loss"]'), /Thất thoát[^0-9]*1/);
    await page.click('[data-tab="loss"]');
    await page.waitForSelector('.loss-card');
    const card = await tc(page, '.loss-card');
    for (const s of ['W-TONG', 'Nước tổng xưởng A', 'Nhánh lớn hơn tổng', 'Tháng 11/2026', 'tổng 300 m³', 'cộng nhánh 330 m³', '-10 %', 'ngưỡng 5 %']) assert.ok(card.includes(s), s + ' ⟵ ' + card);
    assert.equal(await page.locator('.loss-card').count(), 1, 'E-TONG trong ngưỡng: không báo');
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'loss-web-pending.png'), fullPage: true });
    await page.click('[data-loss-note]');
    await page.waitForSelector('.modal #ask-text');
    await page.fill('#ask-text', 'Đồng hồ tổng nước chạy chậm, đã báo thay');
    await page.click('.modal .btn.primary');
    await page.waitForFunction(() => document.querySelector('.loss-card')?.textContent.includes('Đã ghi cách xử lý · 已记录处理措施:'), null, { timeout: 15000 });
    const rows = env.rows('BalanceNotes');
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].ym, rows[0].meter_id, rows[0].status, rows[0].resolution_vi], ['2026-11', ids['W-TONG'], 'UNDER', 'Đồng hồ tổng nước chạy chậm, đã báo thay']);
    assert.match(await tc(page, '[data-tab="loss"]'), /Thất thoát[^0-9]*0/);
    assert.ok((await tc(page, '.loss-card')).includes('Sửa cách xử lý'));
    // Trang chủ: hết báo thất thoát
    await go(page, '#/');
    await page.waitForSelector('.grid9');
    assert.ok(!(await page.textContent('.view')).includes('đồng hồ tổng thất thoát'));
    // Báo cáo tháng: bảng Cách xử lý thất thoát dưới bảng cân bằng
    await go(page, '#/reports/utilities?ym=2026-11&t=&a=&m=');
    await page.waitForSelector('.paper-a4[data-type="WATER"] .bal-notes', { timeout: 15000 });
    const notes = await tc(page, '.paper-a4[data-type="WATER"] .bal-notes');
    for (const s of ['Cách xử lý', 'W-TONG', 'Đồng hồ tổng nước chạy chậm, đã báo thay', 'TBP-A', '05/12/2026']) assert.ok(notes.includes(s), s + ' ⟵ ' + notes);
    assert.equal(await page.locator('.paper-a4[data-type="ELECTRICITY"] .bal-notes').count(), 0);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: Sửa đồng hồ tổng — ngưỡng thất thoát riêng (1,5 %) → trang đồng hồ ghi "riêng", Chờ xử lý báo vượt ngưỡng; nhánh không có ô ngưỡng; người kiểm không có tab Thất thoát', async () => {
  const { env, ids } = setup();
  const app = await openApp({ env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page, ...TBP);
    // Nhánh thuần: không có ô ngưỡng
    await go(page, `#/meters/${ids['E-N1']}/edit`);
    await page.waitForSelector('#f-serial');
    assert.equal(await page.locator('#f-loss_tol_pct').count(), 0);
    // Đồng hồ tổng: ô ngưỡng, gợi ý ngưỡng chung 3 %
    await go(page, `#/meters/${ids['E-TONG']}/edit`);
    await page.waitForSelector('#f-loss_tol_pct');
    assert.equal(await page.getAttribute('#f-loss_tol_pct', 'placeholder'), '3');
    assert.ok((await tc(page, '[data-field="loss_tol_pct"]')).includes('ngưỡng chung trong Cấu hình (3 %)'));
    await page.fill('#f-loss_tol_pct', '60');
    await page.click('#mf-save');
    await page.waitForFunction(() => document.querySelector('[data-field="loss_tol_pct"] .ferr')?.textContent.includes('0 đến 50'));
    await page.fill('#f-loss_tol_pct', '1,5');
    await page.click('#mf-save');
    await page.waitForFunction((id) => location.hash === '#/meters/' + id, ids['E-TONG'], { timeout: 15000 });
    assert.equal(env.rows('Meters').find((m) => m.meter_id === ids['E-TONG']).loss_tol_pct, 1.5);
    await viewHas(page, '1.5 % (riêng');
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'loss-iphone-meter.png'), fullPage: true });
    // Chờ xử lý: E-TONG vượt ngưỡng riêng (2 % > 1,5 %) + W-TONG nhánh lớn hơn tổng
    await go(page, '#/pending');
    await page.waitForSelector('[data-tab="loss"]', { timeout: 20000 });
    await page.click('[data-tab="loss"]');
    await page.waitForFunction(() => document.querySelectorAll('.loss-card').length === 2, null, { timeout: 15000 });
    const first = await tc(page, '.loss-card[data-loss]');
    assert.ok(first.includes('E-TONG') && first.includes('Vượt ngưỡng') && first.includes('riêng') && first.includes('ngưỡng 1.5 %'), first);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'loss-iphone-pending.png'), fullPage: true });
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
  // Người kiểm (cấp 2): không hỏi báo thất thoát
  const app2 = await openApp({ env, now: NOW, ...IPHONE });
  try {
    await login(app2.page, ...KT);
    await new Promise((r) => setTimeout(r, 5000));
    assert.ok(!app2.calls.includes('meter.balanceAlerts'));
  } finally { await app2.close(); }
});
