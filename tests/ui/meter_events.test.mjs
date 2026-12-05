// d1.9 Điện nước Phiên 3: sự kiện đồng hồ (người đọc lập trên iPhone → Trưởng bộ phận duyệt ở Chờ xử lý có PIN → giai đoạn mới),
// sửa nhiều chỉ số (chọn → dời ngày, xem trước, lỗi theo dòng, PIN), Excel đồng hồ + chỉ số (xuất → nhập lại = không đổi; chép sổ giấy
// đảo thứ tự, giờ chung cho dòng chỉ có ngày → xem trước → ghi có PIN); 390×844 và 1440×900
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
const tc = async (pg, sel) => String(await pg.textContent(sel)).replace(/[  ]/g, ' ');
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const viewHas = (page, s, timeout = 15000) => page.waitForFunction((x) => document.querySelector('.view')?.textContent.replace(/[  ]/g, ' ').includes(x), s, { timeout });
const T = (s) => s + ':00+07:00';

function setup(meters = []) {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const kt = userClient(env, KT[0], 2, KT[1], 'loc-a');
  userClient(env, TBP[0], 3, TBP[1], 'loc-a');
  const ids = {};
  for (const m of meters) {
    const id = uuid();
    ok(owner.write('meter.edit', { meter_id: id, meter_code: m.code, name_vi: m.name, utility_type: m.type || 'ELECTRICITY', area_id: 'loc-a', ...(m.mult ? { multiplier: m.mult } : {}) }));
    ids[m.code] = id;
  }
  return { env, owner, kt, ids };
}
const read = (c, meterId, at, value) => ok(c.write('reading.create', { reading_id: uuid(), meter_id: meterId, measured_at: T(at), cumulative_value: value }));
async function login(page, code, pin) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
/** Hộp thoại PIN (chồng lên hộp thoại đang mở) nếu máy chủ đòi nhập lại PIN */
async function pinIfAsked(page, pin) {
  const p = page.locator('.modal .pin-input');
  try { await p.waitFor({ timeout: 4000 }); } catch (e) { return; }
  await p.fill(pin);
  await page.locator('.modal').last().locator('.modal-actions .btn.primary').click();
}

test('iPhone: người đọc lập "Thay đồng hồ" trên trang đồng hồ → chờ duyệt; Trưởng bộ phận thấy ở trang chủ + Chờ xử lý, duyệt có PIN → giai đoạn mới, số chốt/mở trong lịch sử', async () => {
  const { env, kt, ids } = setup([{ code: 'DH-E01', name: 'Điện xưởng A', mult: 1 }]);
  const m = ids['DH-E01'];
  read(kt, m, '2026-12-03T07:00', 1000);
  read(kt, m, '2026-12-04T07:00', 1040);
  const app = await openApp({ env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page, ...KT);
    await go(page, '#/meters/' + m);
    await page.waitForSelector('#mt-event');
    await page.click('#mt-event');
    await page.waitForSelector('.ev-form');
    assert.ok(await noOverflow(page));
    // Mặc định Thay đồng hồ: có số mở, serial mới, hệ số mới; Đổi hệ số ẩn số mở
    assert.ok(await page.locator('#ev-opening').isVisible());
    await page.click('[data-et="MULTIPLIER_CHANGE"]');
    assert.equal(await page.locator('#ev-opening').isVisible(), false);
    await page.click('[data-et="REPLACE"]');
    await page.fill('#f-event_at', '2026-12-04T15:00');
    await viewHas(page, '1 040');
    // Số chốt nhỏ hơn số đã đọc → máy chủ báo ngay dưới ô
    await page.fill('#f-closing_value', '1030');
    await page.fill('#f-opening_value', '0');
    await page.fill('#f-new_serial', 'SN-NEW');
    await page.fill('#f-note', 'Đồng hồ cũ cháy');
    await page.click('#ev-save');
    await page.waitForSelector('[data-field="closing_value"].bad', { timeout: 15000 });
    await page.fill('#f-closing_value', '1062');
    await page.screenshot({ path: path.join(SHOTS, 'd19-iphone-event-form.png') });
    await page.click('#ev-save');
    await page.waitForSelector('.ev-pending', { timeout: 15000 });
    env.g.dbReset_();
    const ev = env.rows('MeterEvents');
    assert.equal(ev.length, 1);
    assert.deepEqual([ev[0].event_type, ev[0].status, Number(ev[0].closing_value), Number(ev[0].opening_value), ev[0].new_serial], ['REPLACE', 'PENDING_APPROVAL', 1062, 0, 'SN-NEW']);
    const t = await tc(page, '.ev-pending');
    for (const s of ['Thay đồng hồ', 'Chờ duyệt', '1 062', 'SN-NEW', 'Chờ Trưởng bộ phận hoặc Quản trị duyệt']) assert.ok(t.includes(s), s);
    assert.equal(await page.locator('#mt-event').count(), 0, 'đang có sự kiện chờ: không lập thêm');
    await page.screenshot({ path: path.join(SHOTS, 'd19-iphone-event-pending.png') });
  } finally { await app.close(); }

  // Trưởng bộ phận (web): trang chủ báo, Chờ xử lý tab Sự kiện đồng hồ → Duyệt (PIN)
  const app2 = await openApp({ env, now: NOW, ...WEB });
  const p2 = app2.page;
  try {
    await login(p2, ...TBP);
    await p2.waitForSelector('.pend-card');
    assert.ok((await tc(p2, '.pend-card')).includes('1 sự kiện đồng hồ chờ duyệt'));
    await p2.click('.pend-card');
    await p2.waitForSelector('[data-tab="ev"]');
    await p2.click('[data-tab="ev"]');
    await p2.waitForSelector('[data-ev-ok]');
    assert.ok((await tc(p2, '.view')).includes('DH-E01'));
    await p2.screenshot({ path: path.join(SHOTS, 'd19-web-pending-event.png') });
    await p2.click('[data-ev-ok]');
    await p2.waitForSelector('.modal');
    assert.ok((await tc(p2, '.modal')).includes('Không hoàn tác được'));
    await p2.locator('.modal').last().locator('.modal-actions .btn.primary').click();
    await pinIfAsked(p2, TBP[1]);
    await p2.waitForFunction(() => !document.querySelector('[data-tab="ev"]'), null, { timeout: 15000 });
    env.g.dbReset_();
    assert.equal(env.rows('MeterEvents')[0].status, 'APPROVED');
    const segs = env.rows('MeterSegments').filter((s) => s.meter_id === m);
    assert.equal(segs.length, 2);
    // Trang đồng hồ: bảng giai đoạn, sự kiện đã duyệt, số chốt/mở trong lịch sử
    await go(p2, '#/meters/' + m);
    await p2.waitForSelector('.ut-segs');
    const t2 = await tc(p2, '.view');
    for (const s of ['Giai đoạn đồng hồ', 'Đã chốt', 'Đang dùng', 'Đã duyệt', 'Duyệt: TBP-A', 'Số chốt giai đoạn', 'Số mở giai đoạn', 'SN-NEW']) assert.ok(t2.includes(s), s);
    assert.ok((await tc(p2, '.kv-grid')).includes('0 kWh'), 'lần đọc gần nhất: số mở đồng hồ mới');
    await p2.screenshot({ path: path.join(SHOTS, 'd19-web-meter-segments.png'), fullPage: true });
    assert.deepEqual(app2.consoleErrors, []);
  } finally { await app2.close(); }
});

test('web: Trưởng bộ phận sửa nhiều chỉ số — chọn, dời +1 ngày đặt 07:00, xem trước; trùng ngày báo lỗi đúng dòng, không ghi gì; hủy nhiều có lý do', async () => {
  const { env, kt, ids } = setup([{ code: 'DH-B01', name: 'Nước nhà ăn', type: 'WATER' }]);
  const m = ids['DH-B01'];
  read(kt, m, '2026-11-20T07:30', 100);
  read(kt, m, '2026-11-21T07:30', 110);
  read(kt, m, '2026-11-22T07:30', 125);
  read(kt, m, '2026-11-25T07:30', 140);
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  const pick = async (v) => page.locator(`.ut-reads li:has-text("${v}") [data-pick]`).check();
  try {
    await login(page, ...TBP);
    await go(page, '#/meters/' + m);
    await page.waitForSelector('#bk-start');
    await page.click('#bk-start');
    await page.waitForSelector('#bk-bar');
    assert.equal(await page.locator('#bk-shift').isDisabled(), true);
    // Chỉ dời số 140 về −3 ngày (22/11) → trùng ngày với số 125
    await pick('140');
    await page.click('#bk-shift');
    await page.waitForSelector('.modal #bk-days');
    await page.selectOption('#bk-days', '-3');
    await page.fill('#bk-time', '06:00');
    assert.ok((await tc(page, '#bk-pv')).includes('22/11/2026 06:00'));
    await page.fill('#bk-r', 'Thử');
    await page.locator('.modal').last().locator('.modal-actions .btn.primary').click();
    await pinIfAsked(page, TBP[1]);
    await page.waitForSelector('#bk-pv tr.bad', { timeout: 15000 });
    assert.ok((await tc(page, '.modal')).includes('Chưa sửa được'));
    env.g.dbReset_();
    assert.equal(env.rows('MeterReadings').filter((r) => r.measured_at === T('2026-11-25T07:30')).length, 1, 'lỗi: chưa ghi gì');
    await page.click('.modal-actions .btn:not(.primary)');
    // Bỏ chọn, chọn ba số đầu → +1 ngày, đặt 07:00
    await page.click('#bk-exit');
    await page.click('#bk-start');
    for (const v of ['100', '110', '125']) await pick(v);
    assert.ok((await tc(page, '#bk-bar')).includes('3'));
    await page.click('#bk-shift');
    await page.waitForSelector('.modal #bk-days');
    await page.fill('#bk-time', '07:00');
    const pv = await tc(page, '#bk-pv');
    for (const s of ['21/11/2026 07:00', '22/11/2026 07:00', '23/11/2026 07:00']) assert.ok(pv.includes(s), s);
    await page.fill('#bk-r', 'Chép sổ lệch ngày');
    await page.screenshot({ path: path.join(SHOTS, 'd19-web-bulk-shift.png') });
    await page.locator('.modal').last().locator('.modal-actions .btn.primary').click();
    await pinIfAsked(page, TBP[1]);
    await page.waitForFunction(() => !document.querySelector('.modal') && !document.querySelector('#bk-bar'), null, { timeout: 15000 });
    env.g.dbReset_();
    const at = env.rows('MeterReadings').filter((r) => r.meter_id === m && r.status !== 'VOID').map((r) => r.measured_at).sort();
    assert.deepEqual(at, [T('2026-11-21T07:00'), T('2026-11-22T07:00'), T('2026-11-23T07:00'), T('2026-11-25T07:30')]);
    // Hủy nhiều
    await page.waitForSelector('#bk-start');
    await page.click('#bk-start');
    await pick('140');
    await page.click('#bk-void');
    await page.waitForSelector('.modal #bk-r');
    await page.fill('#bk-r', 'Nhập thử');
    await page.locator('.modal').last().locator('.modal-actions .btn.danger').click();
    await pinIfAsked(page, TBP[1]);
    await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 15000 });
    env.g.dbReset_();
    assert.equal(env.rows('MeterReadings').find((r) => Number(r.cumulative_value) === 140).status, 'VOID');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('web + iPhone: Excel — xuất đồng hồ rồi nhập lại nguyên tệp = không đổi; chép sổ giấy (đảo thứ tự, chỉ có ngày + giờ chung, thêm đồng hồ mới) → xem trước → ghi có PIN; người đọc không thấy nút Excel', async () => {
  const { env, ids } = setup([{ code: 'DH-X01', name: 'Điện tổng', mult: 40 }]);
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page, ...TBP);
    await go(page, '#/meters');
    await page.waitForSelector('#ml-excel');
    await page.click('#ml-excel');
    await page.waitForSelector('#x-export');
    await page.click('#x-export');
    await page.waitForSelector('.modal #of-open');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#of-open')]);
    assert.match(dl.suggestedFilename(), /^dong-ho_xuat_\d{8}\.xlsx$/);
    const file = await dl.path();
    await page.click('.modal-actions .btn');
    // Nhập lại nguyên tệp: một đồng hồ không đổi, không có gì để ghi
    await page.setInputFiles('#x-file', file);
    await page.waitForSelector('.tiles-sum', { timeout: 20000 });
    assert.ok((await tc(page, '#x-preview')).includes('Tệp không có gì mới để ghi'));
    assert.equal(await page.locator('#x-commit').isDisabled(), true);
    // Chép sổ giấy: sửa tệp vừa xuất trong trình duyệt (SheetJS) — thêm đồng hồ nước mới (mã tự cấp) + chỉ số đảo thứ tự, chỉ ghi ngày
    const b64 = fs.readFileSync(file).toString('base64');
    const out = await page.evaluate(async (data) => {
      const X = window.XLSX;
      const wb = X.read(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), { type: 'array' });
      X.utils.sheet_add_aoa(wb.Sheets.meters, [['', 'DN-01', 'Nước tổng', '', 'Nước', 'KV-A', '', 'Ngày', 1]], { origin: 'A4' });
      X.utils.sheet_add_aoa(wb.Sheets.readings, [
        ['DH-X01', '03/11/2026', 1300], ['DH-X01', '01/11/2026', 1000, 'Sổ giấy'], ['DH-X01', '02/11/2026 07:00', 1150], ['DN-01', '2026-11-01', 20]
      ], { origin: 'A3' });
      const u8 = new Uint8Array(X.write(wb, { type: 'array', bookType: 'xlsx' }));
      let s = ''; for (const x of u8) s += String.fromCharCode(x);
      return btoa(s);
    }, b64);
    await page.fill('#x-hm', '07:00');
    await page.setInputFiles('#x-file', { name: 'so-giay-thang-11.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(out, 'base64') });
    await page.waitForFunction(() => document.querySelector('#x-preview')?.textContent.includes('so-giay-thang-11.xlsx'), null, { timeout: 20000 });
    const pv = await tc(page, '#x-preview');
    for (const s of ['Đồng hồ thêm', 'Chỉ số thêm', 'DN-01', 'Thêm']) assert.ok(pv.includes(s), s);
    assert.equal(await page.locator('.x-errors').count(), 0, pv);
    assert.equal(await page.locator('#x-commit').isDisabled(), false);
    await page.screenshot({ path: path.join(SHOTS, 'd19-web-excel-preview.png'), fullPage: true });
    await page.click('#x-commit');
    await pinIfAsked(page, TBP[1]);
    await page.waitForFunction(() => !document.querySelector('.tiles-sum'), null, { timeout: 20000 });
    env.g.dbReset_();
    const dn = env.rows('Meters').find((x) => x.meter_code === 'DN-01');
    assert.ok(dn);
    assert.deepEqual([dn.utility_type, dn.area_id, dn.read_freq], ['WATER', 'loc-a', 'DAY']);
    const rs = env.rows('MeterReadings').filter((r) => r.meter_id === ids['DH-X01']).sort((a, b) => a.measured_at.localeCompare(b.measured_at));
    assert.deepEqual(rs.map((r) => [r.measured_at, Number(r.cumulative_value), r.reading_kind]), [
      [T('2026-11-01T07:00'), 1000, 'SEGMENT_OPENING'], [T('2026-11-02T07:00'), 1150, 'REGULAR'], [T('2026-11-03T07:00'), 1300, 'REGULAR']]);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }

  // iPhone: người đọc không có nút Excel; Trưởng bộ phận mở được màn Excel không tràn ngang
  const a2 = await openApp({ env, now: NOW, ...IPHONE });
  try {
    await login(a2.page, ...KT);
    await go(a2.page, '#/meters');
    await a2.page.waitForSelector('.meter-card');
    assert.equal(await a2.page.locator('#ml-excel').count(), 0);
  } finally { await a2.close(); }
  const a3 = await openApp({ env, now: NOW, ...IPHONE });
  try {
    await login(a3.page, ...TBP);
    await go(a3.page, '#/meters/excel');
    await a3.page.waitForSelector('#x-export');
    assert.ok(await noOverflow(a3.page));
    await a3.page.screenshot({ path: path.join(SHOTS, 'd19-iphone-excel.png') });
  } finally { await a3.close(); }
});
