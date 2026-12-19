// d1.37: Nhập bảng chỉ số — Trưởng bộ phận điền nhiều chỉ số trên một bảng (theo ngày của một tháng / theo tháng cả năm), lưu một lần có PIN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, linkMe, uuid } from '../helpers.mjs';

const NOW = '2026-12-08T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const KT = ['KT-A', '583920'];
const TBP = ['TBP-A', '583921'];
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const cell = (id, date) => `.mg-in[data-k="${id}|${date}"]`;

function setup() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const kt = userClient(env, KT[0], 2, KT[1], 'loc-a');
  userClient(env, TBP[0], 3, TBP[1], 'loc-a');
  const e = uuid(), w = uuid();
  ok(owner.write('meter.edit', { meter_id: e, meter_code: 'E-01', name_vi: 'Điện tổng xưởng A', utility_type: 'ELECTRICITY', area_id: 'loc-a' }));
  ok(owner.write('meter.edit', { meter_id: w, meter_code: 'W-01', name_vi: 'Nước tổng', utility_type: 'WATER', area_id: 'loc-a' }));
  // Đã có: E-01 01/11 = 1000, 10/11 = 1900
  ok(kt.write('reading.create', { reading_id: uuid(), meter_id: e, measured_at: '2026-11-01T07:30:00+07:00', cumulative_value: 1000 }));
  ok(kt.write('reading.create', { reading_id: uuid(), meter_id: e, measured_at: '2026-11-10T07:30:00+07:00', cumulative_value: 1900 }));
  return { env, e, w };
}
async function login(page, code, pin) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
async function pinIfAsked(page, pin) {
  const p = page.locator('.modal .pin-input');
  try { await p.waitFor({ timeout: 4000 }); } catch (e) { return; }
  await p.fill(pin);
  await page.locator('.modal').last().locator('.modal-actions .btn.primary').click();
}
const paste = (page, sel, txt) => page.evaluate(([s, t]) => {
  const dt = new DataTransfer();
  dt.setData('text/plain', t);
  document.querySelector(s).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, [sel, txt]);

test('web: bảng theo ngày tháng 11 — ô đã có xám, dán cột từ Excel, ô sai tô đỏ, số ước lượng ≈, lưu một lần có PIN; người kiểm không có nút', async () => {
  const { env, e, w } = setup();
  const app = await openApp({ env, now: NOW, ...WEB });
  const page = app.page;
  try {
    await login(page, ...TBP);
    await go(page, '#/meters');
    await page.waitForSelector('#ml-grid');
    await page.click('#ml-grid');
    await page.waitForSelector('.mg-tbl', { timeout: 20000 });
    // Mặc định tháng này (12/2026): hàng tới hôm nay 08/12
    assert.equal(await page.locator('.mg-tbl tbody tr').count(), 8);
    await page.fill('#mg-ym', '2026-11');
    await page.dispatchEvent('#mg-ym', 'change');
    await page.waitForSelector(cell(e, '2026-11-02'), { timeout: 20000 });
    // 30 ngày + đầu tháng sau
    assert.equal(await page.locator('.mg-tbl tbody tr').count(), 31);
    // Ô đã có: 01/11 và 10/11 của E-01 là ô xám, không có ô gõ
    assert.equal(await page.locator(cell(e, '2026-11-01')).count(), 0);
    assert.equal(await page.locator(cell(e, '2026-11-10')).count(), 0);
    assert.equal(await page.locator('.mg-have').count(), 2);
    // Dán cột 02/11 → 04/11 (E-01) và khối 2 cột từ 01/12 (E-01, W-01)
    await paste(page, cell(e, '2026-11-02'), '1100\r\n1200\r\n1300\r\n');
    assert.equal(await page.inputValue(cell(e, '2026-11-04')), '1300');
    await page.fill(cell(w, '2026-11-01'), '50');
    await paste(page, cell(e, '2026-12-01'), '4000\t80');
    assert.equal(await page.inputValue(cell(w, '2026-12-01')), '80');
    // Chủ nhật 08/11 không đọc: số ước lượng; ô sai
    await page.fill(cell(e, '2026-11-08'), '≈1700');
    await page.fill(cell(e, '2026-11-05'), '1.400');
    assert.ok(await page.locator(`td.est:has(${cell(e, '2026-11-08')})`).count());
    // Tiêu thụ tạm W-01 = 80 − 50
    assert.equal((await page.textContent(`.mg-use[data-m="${w}"]`)).trim(), '30');
    assert.ok((await page.textContent('#mg-count')).includes('8 ô'));
    await page.click('#mg-save');
    await page.waitForSelector('#mg-errs', { timeout: 10000 });
    assert.ok(await page.locator(`td.bad:has(${cell(e, '2026-11-05')})`).count());
    assert.equal(env.rows('MeterReadings').length, 2);
    // Sửa ô sai → lưu → hộp xác nhận → PIN
    await page.fill(cell(e, '2026-11-05'), '1400');
    await page.screenshot({ path: path.join(SHOTS, 'd137-web-grid.png') });
    await page.click('#mg-save');
    await page.waitForSelector('.modal .tiles-sum', { timeout: 20000 });
    assert.ok((await page.textContent('.modal')).includes('8'));
    await page.click('.modal-actions .btn.primary');
    await pinIfAsked(page, TBP[1]);
    await page.waitForFunction(() => document.querySelectorAll('.mg-have').length === 10, null, { timeout: 20000 });
    env.g.dbReset_();
    const rows = env.rows('MeterReadings');
    assert.equal(rows.length, 10);
    const est = rows.find((r) => String(r.measured_at).startsWith('2026-11-08'));
    assert.deepEqual([Number(est.cumulative_value), est.estimated, String(est.measured_at).slice(11, 16)], [1700, true, '08:00']);
    // Nháp đã xóa: tải lại màn không còn số đang điền
    assert.equal(await page.locator('.mg-in').evaluateAll((els) => els.filter((x) => x.value).length), 0);
    // Theo tháng cả năm, như sổ giấy: Số đầu năm (01/01) + Tháng 1 … Tháng 12 (số cuối tháng, đọc 01 tháng sau);
    // Tháng 12/2026 = đọc 01/01/2027, chưa tới → khóa; Tháng 10 (đọc 01/11) và Tháng 11 (đọc 01/12) đã có, dưới ô là tiêu thụ tháng
    await page.click('[data-mode="month"]');
    await page.waitForSelector(cell(w, '2026-10-01'), { timeout: 20000 });
    assert.equal(await page.locator('.mg-tbl tbody tr').count(), 13);
    assert.ok((await page.textContent('.mg-tbl tbody tr:first-child th')).includes('Số đầu năm 2026'));
    assert.ok((await page.textContent('.mg-tbl tbody tr:nth-child(12) th')).includes('Tháng 11/2026'));
    assert.ok((await page.textContent('.mg-tbl tbody tr:nth-child(12) th')).includes('01/12/2026'));
    assert.equal(await page.locator(cell(e, '2027-01-01')).count(), 0);
    assert.equal(await page.locator('.mg-tbl tbody tr:last-child .mg-future').count(), 2);
    assert.equal(await page.locator(cell(e, '2026-11-01')).count(), 0);
    assert.equal(await page.locator(cell(e, '2026-12-01')).count(), 0);
    // Tháng 11 của E-01 = 4000 − 1000 (01/11)
    assert.equal((await page.textContent(`[data-du="${e}|2026-12-01"]`)).replace(/[\u00a0\u202f ]/g, ''), '+3000');
    await page.screenshot({ path: path.join(SHOTS, 'd138-web-grid-month.png') });
    assert.ok(await noOverflow(page));
  } finally { await app.close(); }
  // Người kiểm (cấp 2): không có nút Nhập bảng
  const app2 = await openApp({ env, now: NOW, ...IPHONE });
  try {
    await login(app2.page, ...KT);
    await go(app2.page, '#/meters');
    await app2.page.waitForSelector('#ml-list');
    assert.equal(await app2.page.locator('#ml-grid').count(), 0);
  } finally { await app2.close(); }
});

test('iPhone: bảng cuộn ngang trong khung, không tràn trang; nháp giữ khi rời màn', async () => {
  const { env, e } = setup();
  const app = await openApp({ env, now: NOW, ...IPHONE });
  const page = app.page;
  try {
    await login(page, ...TBP);
    await go(page, '#/meters/grid?mode=day&ym=2026-11');
    await page.waitForSelector(cell(e, '2026-11-02'), { timeout: 20000 });
    await page.fill(cell(e, '2026-11-02'), '1100');
    await page.waitForTimeout(600);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'd137-iphone-grid.png') });
    await go(page, '#/meters');
    await page.waitForSelector('#ml-list');
    await go(page, '#/meters/grid');
    await page.waitForSelector(cell(e, '2026-11-02'), { timeout: 20000 });
    assert.equal(await page.inputValue(cell(e, '2026-11-02')), '1100');
  } finally { await app.close(); }
});
