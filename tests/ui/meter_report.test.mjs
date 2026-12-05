// d1.10 Điện nước Phiên 4: báo cáo tháng điện nước — Báo cáo → thẻ Điện nước (hoặc nút Báo cáo ở Điện nước), mỗi loại một trang A4
// (logo, mã biểu mẫu ISO, ô tóm tắt, biểu đồ theo ngày, cân bằng tổng – nhánh, bảng theo ngày, chi tiết đồng hồ), PDF qua máy chủ kèm
// ảnh biểu đồ, Excel trên máy; lọc một đồng hồ tổng; người đọc trên iPhone; mất mạng thì báo cần mạng; 390×844 và 1440×900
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
const tc = async (pg, sel) => String(await pg.textContent(sel)).replace(/[\u00a0\u202f]/g, ' ');
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const viewHas = (page, s, timeout = 15000) => page.waitForFunction((x) => document.querySelector('.view')?.textContent.replace(/[\u00a0\u202f]/g, ' ').includes(x), s, { timeout });

/** Điện tổng E-TONG 100/ngày, hai nhánh 60 + 38 (thất thoát 2 %), nước W-01 5/ngày; đọc 07:00 mỗi ngày 01/11 → 01/12 */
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
  add('W-01', 'Nước xưởng A', 'WATER', '', 5);
  return { env, ids };
}
async function login(page, code, pin) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
async function prevMonth(page) {
  await page.waitForSelector('#mr-prev');
  await page.click('#mr-prev');
  await page.waitForFunction(() => document.querySelector('.paper-a4 .paper-meta-r')?.textContent.includes('11/2026'), null, { timeout: 15000 });
}

test('web: Báo cáo → thẻ Điện nước, tháng trước: mỗi loại một trang A4 (mã biểu mẫu, biểu đồ, cân bằng, theo ngày); PDF kèm ảnh biểu đồ; Excel 4 sheet; lọc đồng hồ tổng', async () => {
  const { env, ids } = setup();
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  const pdfBodies = [];
  page.on('request', (req) => {
    if (req.method() !== 'POST') return;
    try { const b = JSON.parse(req.postData() || '{}'); if (b.action === 'meter.reportPdf') pdfBodies.push(b); } catch (e) { /* bỏ qua */ }
  });
  try {
    await login(page, ...TBP);
    await go(page, '#/reports');
    await page.waitForSelector('#rpt-tab-ut');
    assert.equal(await page.getAttribute('#rpt-tab-mac', 'aria-selected'), 'true');
    await page.click('#rpt-tab-ut');
    await page.waitForSelector('#mr-prev');
    assert.equal(await page.getAttribute('#rpt-tab-ut', 'aria-selected'), 'true');
    await prevMonth(page);
    await page.waitForFunction(() => document.querySelectorAll('.paper-a4').length === 2);
    const elec = await tc(page, '.paper-a4[data-type="ELECTRICITY"]');
    const water = await tc(page, '.paper-a4[data-type="WATER"]');
    for (const s of ['BÁO CÁO ĐIỆN NƯỚC THÁNG', '水电月报', 'BM-CĐ-08-01', '11/2026', 'E-TONG', 'E-N1', 'E-N2', '3 000', 'Cân bằng đồng hồ tổng – nhánh']) assert.ok(elec.includes(s), s + ' ⟵ ' + elec.slice(0, 1500));
    assert.ok(!elec.includes('W-01'));
    for (const s of ['W-01', '150', '01/11']) assert.ok(water.includes(s), s);
    assert.ok(!water.includes('E-TONG'));
    // Biểu đồ theo ngày mỗi trang; bảng theo ngày kẻ khung, không còn khóa nhãn thô
    assert.equal(await page.locator('.paper-a4 .vz2 svg').count(), 2);
    assert.ok(await page.locator('.paper-a4[data-type="ELECTRICITY"] .bal-tbl').count() > 0);
    assert.ok(!/\b(mr|bal|chart|ut)\.[a-z_]+/.test(elec + water), 'khóa nhãn thô');
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'mr-web-month.png'), fullPage: true });

    // PDF: máy chủ dựng, app gửi kèm ảnh PNG biểu đồ từng loại
    await page.click('#mr-pdf');
    await page.waitForSelector('.modal #of-open', { timeout: 20000 });
    assert.ok(app.calls.includes('meter.reportPdf'));
    const pb = pdfBodies[pdfBodies.length - 1];
    assert.equal(pb.payload.ym, '2026-11');
    assert.ok(pb.payload.charts && typeof pb.payload.charts.ELECTRICITY === 'string' && pb.payload.charts.ELECTRICITY.length > 100);
    assert.ok(typeof pb.payload.charts.WATER === 'string');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#of-open')]);
    assert.match(dl.suggestedFilename(), /^BC-\d{4}-\d{3}_dien-nuoc_2026-11\.pdf$/);
    await page.click('.modal-actions .btn');

    // Excel: Tóm tắt, Theo ngày, Đồng hồ, Cân bằng
    await page.click('#mr-xlsx');
    await page.waitForSelector('.modal #of-open', { timeout: 20000 });
    const [xl] = await Promise.all([page.waitForEvent('download'), page.click('#of-open')]);
    assert.equal(xl.suggestedFilename(), 'bao-cao-dien-nuoc_2026-11.xlsx');
    await page.click('.modal-actions .btn');
    const fs = await import('node:fs');
    const b64 = fs.readFileSync(await xl.path()).toString('base64');
    const info = await page.evaluate((data) => {
      const X = window.XLSX;
      const wb = X.read(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), { type: 'array' });
      const daily = X.utils.sheet_to_json(wb.Sheets['Theo ngày · 每日'], { header: 1 });
      const meters = X.utils.sheet_to_json(wb.Sheets['Đồng hồ · 计量表'], { header: 1 });
      return { names: wb.SheetNames, head: daily[0], first: daily[1], days: daily.length - 1, codes: meters.slice(1).map((r) => r[0]) };
    }, b64);
    assert.deepEqual(info.names, ['Tóm tắt · 摘要', 'Theo ngày · 每日', 'Đồng hồ · 计量表', 'Cân bằng · 平衡']);
    assert.equal(info.days, 30);
    assert.deepEqual(info.codes, ['E-TONG', 'E-N1', 'E-N2', 'W-01']);
    const iTotE = info.head.findIndex((h) => String(h).includes('Điện'));
    assert.ok(iTotE > 0);
    assert.equal(info.first[iTotE], 100);

    // Lọc đồng hồ tổng: chỉ trang Điện, đồng hồ tổng + nhánh, phân bổ theo nhánh + cân bằng theo ngày
    await page.selectOption('#mr-m', ids['E-TONG']);
    await page.waitForFunction(() => document.querySelectorAll('.paper-a4').length === 1 && document.querySelector('.paper-a4').textContent.includes('Phân bổ theo nhánh'));
    const f = await tc(page, '.paper-a4');
    for (const s of ['E-TONG', 'E-N1', 'E-N2', 'Cân bằng theo ngày']) assert.ok(f.includes(s), s);
    assert.ok(!f.includes('W-01'));
    assert.ok(await noOverflow(page));
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: người đọc mở báo cáo từ nút Báo cáo ở Điện nước; trang A4 vừa màn hình; mất mạng → báo cần mạng', async () => {
  const { env } = setup();
  const app = await openApp({ env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page, ...KT);
    await go(page, '#/meters');
    await page.waitForSelector('#ml-report');
    await page.click('#ml-report');
    await page.waitForSelector('#rpt-tab-ut');
    await prevMonth(page);
    await page.waitForFunction(() => document.querySelectorAll('.paper-a4').length === 2);
    assert.ok((await tc(page, '.paper-a4[data-type="ELECTRICITY"]')).includes('BM-CĐ-08-01'));
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'mr-iphone-month.png'), fullPage: false });
    // Excel dựng được trên iPhone (người đọc cấp 2)
    await page.click('#mr-xlsx');
    await page.waitForSelector('.modal #of-open', { timeout: 20000 });
    await page.click('.modal-actions .btn');
    // Mất mạng: bộ lọc mới chưa có trong bộ nhớ đệm → báo cần mạng, không lỗi
    await app.offline(true);
    await page.selectOption('#mr-t', 'WATER');
    await viewHas(page, 'cần có mạng');
    assert.equal(await page.locator('.paper-a4').count(), 0);
    assert.ok(await noOverflow(page));
    assert.deepEqual(app.consoleErrors.filter((e) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(e)), []);
  } finally { await app.close(); }
});
