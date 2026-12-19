// d1.39: báo cáo điện nước theo năm (d1.40: bảng chia hai nửa, logo to) — Báo cáo → Điện nước → Theo năm: mỗi loại một trang A4 (biểu đồ 12 tháng có số trên cột, bảng theo tháng
// có năm trước và ± %, cân bằng, chi tiết đồng hồ); năm trước/sau; chạm một tháng → báo cáo tháng đó; PDF (meter.reportYearPdf kèm ảnh), Excel;
// iPhone 390×844 không tràn ngang
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, linkMe, uuid } from '../helpers.mjs';

const NOW = '2026-12-19T09:00:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const TBP = ['TBP-A', '583921'];
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const tc = async (pg, sel) => String(await pg.textContent(sel)).replace(/[\u00a0\u202f]/g, ' ');
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const firstOf = (y, m) => `${y}-${String(m).padStart(2, '0')}-01`;

/** Đọc ngày 01 mỗi tháng: điện tổng E-TONG 3 000 kWh/tháng năm 2025, 3 300 năm 2026; hai nhánh năm 2026 (2 000 + 1 250); nước 100 m³/tháng năm 2026 */
function setup() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  userClient(env, TBP[0], 3, TBP[1], 'loc-a');
  const ids = {};
  const mk = (code, name, type, parent) => {
    const id = uuid();
    ok(owner.write('meter.edit', { meter_id: id, meter_code: code, name_vi: name, utility_type: type, area_id: 'loc-a', ...(parent ? { parent_meter_id: ids[parent] } : {}) }));
    ids[code] = id;
  };
  mk('E-TONG', 'Điện tổng xưởng A', 'ELECTRICITY');
  mk('E-N1', 'Nhánh máy nén', 'ELECTRICITY', 'E-TONG');
  mk('E-N2', 'Nhánh chiếu sáng', 'ELECTRICITY', 'E-TONG');
  mk('W-01', 'Nước xưởng A', 'WATER');
  const read = (code, day, v) => ok(owner.write('reading.create', { reading_id: uuid(), meter_id: ids[code], measured_at: day + 'T07:00:00+07:00', cumulative_value: v }));
  let v = 2000000;
  for (let i = 0; i < 24; i++) {
    const y = 2025 + Math.floor(i / 12), m = (i % 12) + 1;
    read('E-TONG', firstOf(y, m), v);
    v += y === 2025 ? 3000 : 3300 + (m === 7 ? 900 : 0);
  }
  for (let m = 1; m <= 12; m++) {
    read('E-N1', firstOf(2026, m), 5000 + 2000 * (m - 1));
    read('E-N2', firstOf(2026, m), 1000 + 1250 * (m - 1));
    read('W-01', firstOf(2026, m), 300 + 100 * (m - 1));
  }
  return { env, ids };
}
async function login(page, code, pin) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
const yearShown = (page, y) => page.waitForFunction((x) => document.querySelector('.paper-a4 .paper-meta-r')?.textContent.includes(x) && document.querySelector('.my-tbl'), String(y), { timeout: 15000 });

test('web: Theo năm — biểu đồ 12 tháng, bảng theo tháng có năm trước, cân bằng; năm trước; chạm tháng → báo cáo tháng; PDF, Excel', async () => {
  const { env } = setup();
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  const pdfBodies = [];
  page.on('request', (req) => {
    if (req.method() !== 'POST') return;
    try { const b = JSON.parse(req.postData() || '{}'); if (b.action === 'meter.reportYearPdf') pdfBodies.push(b); } catch (e) { /* bỏ qua */ }
  });
  try {
    await login(page, ...TBP);
    await go(page, '#/reports/utilities');
    await page.waitForSelector('[data-view="year"]');
    await page.click('[data-view="year"]');
    await yearShown(page, '2026');
    assert.equal(await page.getAttribute('[data-view="year"]', 'aria-pressed'), 'true');
    assert.ok(app.calls.includes('meter.reportYear'));
    const elec = await tc(page, '.paper-a4[data-type="ELECTRICITY"]');
    const water = await tc(page, '.paper-a4[data-type="WATER"]');
    for (const s of ['BÁO CÁO ĐIỆN NƯỚC NĂM 2026', '2026 水电年报', 'Tiêu thụ năm', '37 200', '11/12 tháng đủ số', 'Tháng cao nhất', '4 200', '07/2026',
      'Năm trước', '36 000', 'So với cùng kỳ năm trước', '+12.7 %', 'Tiêu thụ theo tháng', 'Cả năm', 'Cân bằng đồng hồ tổng – nhánh', '01/2026–11/2026', 'E-N1']) {
      assert.ok(elec.includes(s), s + ' ⟵ ' + elec.slice(0, 2000));
    }
    for (const s of ['W-01', '1 100', 'Tháng 11']) assert.ok(water.includes(s), s);
    // Biểu đồ: 12 cột, số trên 11 cột đã xong (tháng 12 đang chạy, chưa vẽ)
    assert.equal(await page.locator('.paper-a4 .vz2 svg').count(), 2);
    const labels = await page.locator('.paper-a4[data-type="ELECTRICITY"] .vz2 svg text[font-weight]').count();
    assert.ok(labels >= 11, 'nhãn số trên cột: ' + labels);
    assert.ok(!/\b(my|mr|bal|chart|ut)\.[a-z_]+/.test(elec + water), 'khóa nhãn thô');
    assert.ok(await noOverflow(page));
    // d1.40: bảng theo tháng chia hai nửa cạnh nhau — tháng 1–6 | tháng 7–12 + Cả năm; logo to hơn
    const halves = await page.$$eval('.paper-a4[data-type="ELECTRICITY"] .my-split .my-tbl', (ts) => ts.map((t) => ({
      rows: t.querySelectorAll('tbody tr').length, first: t.querySelector('tbody tr td')?.textContent || '', foot: !!t.querySelector('tfoot'),
      top: Math.round(t.getBoundingClientRect().top) })));
    assert.equal(halves.length, 2);
    assert.deepEqual(halves.map((h) => [h.rows, h.foot]), [[6, false], [6, true]]);
    assert.ok(halves[0].first.includes('Tháng 1') && halves[1].first.includes('Tháng 7'), JSON.stringify(halves));
    assert.equal(halves[0].top, halves[1].top, 'hai nửa cạnh nhau trên web');
    await page.screenshot({ path: path.join(SHOTS, 'd140-web-year.png'), fullPage: true });

    // PDF năm kèm ảnh biểu đồ
    await page.click('#mr-pdf');
    await page.waitForSelector('.modal #of-open', { timeout: 20000 });
    const pb = pdfBodies[pdfBodies.length - 1];
    assert.equal(pb.payload.year, 2026);
    assert.ok(pb.payload.charts && typeof pb.payload.charts.ELECTRICITY === 'string' && pb.payload.charts.ELECTRICITY.length > 100);
    // Ảnh biểu đồ năm thấp hơn (900×210 × 2) để trang năm vừa một tờ
    const ih = Buffer.from(pb.payload.charts.ELECTRICITY, 'base64');
    assert.deepEqual([ih.readUInt32BE(16), ih.readUInt32BE(20)], [1800, 420]);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#of-open')]);
    assert.match(dl.suggestedFilename(), /^BC-\d{4}-\d{3}_dien-nuoc_nam-2026\.pdf$/);
    await page.click('.modal-actions .btn');

    // Excel năm
    await page.click('#mr-xlsx');
    await page.waitForSelector('.modal #of-open', { timeout: 20000 });
    const [xl] = await Promise.all([page.waitForEvent('download'), page.click('#of-open')]);
    assert.equal(xl.suggestedFilename(), 'bao-cao-dien-nuoc_nam-2026.xlsx');
    await page.click('.modal-actions .btn');

    // Năm trước (2025): cả 12 tháng đủ số, không có năm 2024 để so
    await page.click('#mr-prev');
    await yearShown(page, '2025');
    const e25 = await tc(page, '.paper-a4[data-type="ELECTRICITY"]');
    for (const s of ['36 000', '12/12 tháng đủ số', '01/2025–12/2025']) assert.ok(e25.includes(s), s);
    assert.ok(!e25.includes('So với cùng kỳ'));
    await page.click('#mr-next');
    await yearShown(page, '2026');

    // Chạm Tháng 7 → báo cáo tháng 07/2026
    await page.click('.paper-a4[data-type="ELECTRICITY"] .my-ym[data-ym="2026-07"]');
    await page.waitForFunction(() => document.querySelector('.paper-a4 .paper-meta-r')?.textContent.includes('07/2026') && !document.querySelector('.my-tbl'), null, { timeout: 15000 });
    assert.equal(await page.getAttribute('[data-view=""]', 'aria-pressed'), 'true');
  } finally {
    await app.close();
  }
});

test('iPhone: Theo năm qua đường dẫn, không tràn ngang, biểu đồ vừa khung', async () => {
  const { env } = setup();
  const app = await openApp({ env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page, ...TBP);
    await go(page, '#/reports/utilities?v=year&y=2026&t=ELECTRICITY');
    await yearShown(page, '2026');
    assert.equal(await page.locator('.paper-a4').count(), 1);
    assert.ok(await noOverflow(page));
    const w = await page.evaluate(() => { const s = document.querySelector('.paper-a4 .vz2 svg'); return s ? s.getBoundingClientRect().width : 0; });
    assert.ok(w > 200 && w <= 390, 'bề rộng biểu đồ ' + w);
    // Màn hẹp: hai nửa bảng xếp dọc
    const tops = await page.$$eval('.my-split .my-tbl', (ts) => ts.map((t) => Math.round(t.getBoundingClientRect().top)));
    assert.ok(tops.length === 2 && tops[1] > tops[0], 'xếp dọc ' + tops);
    await page.screenshot({ path: path.join(SHOTS, 'd140-iphone-year.png'), fullPage: true });
  } finally {
    await app.close();
  }
});
