// d1.8 Điện nước Phiên 2: danh sách đồng hồ (iPhone thẻ, web bảng), thêm đồng hồ, trang đồng hồ (kỳ gần đây, lịch sử, sửa/hủy chỉ số),
// ghi chỉ số (số trước + tiêu thụ tạm, ảnh, mất mạng vẫn lưu → tự gửi), tem QR + quét mở thẳng màn ghi chỉ số,
// trang chủ ô "N cần đọc", Kiểm tra hôm nay có mục đọc đồng hồ; 390×844 và 1440×900
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, linkMe, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-05T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const KT = ['KT-A', '583920'];
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
/** Chữ của phần tử, dấu cách hàng nghìn (U+202F) và cách cứng đổi thành dấu cách thường */
const tc = async (pg, sel) => String(await pg.textContent(sel)).replace(/[\u202f\u00a0]/g, ' ');
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
/** Chờ điều kiện phía máy chủ giả (tối đa 20 giây) */
async function until(fn, ms = 20000) {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('until: hết giờ'); await new Promise((r) => setTimeout(r, 200)); }
}
const viewHas = (page, s, timeout = 15000) => page.waitForFunction((x) => document.querySelector('.view')?.textContent.includes(x), s, { timeout });
/** Ảnh JPEG thật vẽ bằng canvas trong trình duyệt (để chọn ở ô chụp ảnh) */
const jpegOf = async (page) => Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d'); x.fillStyle = '#2a78d6'; x.fillRect(0, 0, 640, 480); return c.toDataURL('image/jpeg', 0.9); })).split(',')[1], 'base64');

/** Máy chủ: khu vực từ M&E (loc-a, loc-b), Người kiểm KT-A (loc-a); meters: [{code, name, type, area, freq, opening:[giá trị, lúc]}] */
function setup(meters = []) {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  userClient(env, KT[0], 2, KT[1], 'loc-a');
  const ids = {};
  for (const m of meters) {
    const id = uuid();
    const r = ok(owner.write('meter.edit', { meter_id: id, meter_code: m.code, name_vi: m.name, utility_type: m.type || 'ELECTRICITY', area_id: m.area || 'loc-a', read_freq: m.freq || 'DAY',
      ...(m.mult ? { multiplier: m.mult } : {}), ...(m.opening ? { opening_value: m.opening[0], opening_at: m.opening[1] } : {}) }));
    ids[m.code] = { id, qr: r.data.qr_key };
  }
  return { env, owner, ids };
}
function readAs(c, meterId, at, value) {
  return ok(c.write('reading.create', { reading_id: uuid(), meter_id: meterId, measured_at: at, cumulative_value: value }));
}
async function login(page, code = OWNER_CODE, pin = OWNER_PIN) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}

test('web: tem QR không có mã và khu vực; tên dài xuống 2 dòng, không tràn khung tem nhỏ và lớn', async () => {
  const long = 'Đồng hồ điện tổng trạm biến áp số 2 cấp cho xưởng in và khu máy nén khí';
  const { env, owner, ids } = setup([{ code: 'DH-0002', name: 'Thoát khói PCCC' }, { code: 'DH-0003', name: long }]);
  for (const [code, zh] of [['DH-0002', '火灾排气 排烟'], ['DH-0003', '二号变压器总电表供印刷车间和空压机区域使用以及附属设备']]) {
    const m = env.rows('Meters').find((x) => x.meter_code === code);
    ok(owner.write('meter.edit', { meter_id: m.meter_id, name_zh: zh }, { expected_version: m.record_version }));
  }
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/meters/print?ids=' + ids['DH-0002'].id + ',' + ids['DH-0003'].id);
    for (const size of ['SMALL', 'LARGE']) {
      await page.click(`input[name=lbsize][value=${size}]`);
      await page.waitForSelector('.label-page.' + size.toLowerCase());
      const r = await page.evaluate(() => [...document.querySelectorAll('.label')].map((el) => {
        const box = el.getBoundingClientRect();
        const kids = [...el.querySelectorAll('.label-qr, .label-text > div')].map((k) => k.getBoundingClientRect());
        const names = [...el.querySelectorAll('.label-name')];
        return { text: el.textContent, inside: kids.every((k) => k.top >= box.top && k.bottom <= box.bottom),
          cut: names.some((x) => x.scrollHeight > x.clientHeight + 1), lines: names.map((x) => Math.round(x.clientHeight / parseFloat(getComputedStyle(x).lineHeight))) };
      }));
      assert.equal(r.length, 2);
      for (const x of r) {
        assert.ok(!/DH-|KV-/.test(x.text), 'không có mã, khu vực: ' + x.text);
        assert.ok(x.inside, size + ': chữ nằm trong khung tem');
        assert.ok(!x.cut, size + ': tên không bị cắt');
      }
      assert.deepEqual(r[0].lines, [1, 1]);
      assert.equal(r[1].lines[0], 2, size + ': tên dài xuống 2 dòng');
      assert.ok(r[0].text.includes('Thoát khói PCCC') && r[0].text.includes('火灾排气 排烟'));
      await page.locator('.label-page').first().screenshot({ path: path.join(SHOTS, `d156-tem-${size.toLowerCase()}.png`) });
    }
  } finally { await app.close(); }
});

test('web: Quản trị thêm đồng hồ (hệ số, chỉ số ban đầu) → trang đồng hồ; danh sách dạng bảng; tem QR → trang in tem; nhật ký có nhóm Đồng hồ', async () => {
  const { env } = setup([{ code: 'DH-W01', name: 'Nước tổng', type: 'WATER', area: 'loc-b' }]);
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    // Menu trái có Điện nước; ô trang chủ
    assert.ok(await page.locator('.side-item[data-nav="meters"]').isVisible());
    assert.ok((await tc(page, '.grid9')).includes('Điện nước'));
    await page.click('.side-item[data-nav="meters"]');
    await page.waitForSelector('.ut-table');
    await page.click('#ml-new');
    await page.waitForSelector('.ut-form');
    await page.click('[data-ut="ELECTRICITY"]');
    await page.fill('#f-name_vi', 'Điện tổng xưởng A');
    await page.selectOption('#f-area_id', 'loc-a');
    await page.fill('#f-multiplier', '40');
    await page.fill('#f-serial', 'SN-123');
    await page.fill('#f-opening_value', '1000');
    await page.fill('#f-opening_at', '2026-12-04T07:00');
    await page.screenshot({ path: path.join(SHOTS, 'd18-web-meter-new.png') });
    await page.click('#mf-save');
    await page.waitForSelector('.ut-meter', { timeout: 15000 });
    const m = env.rows('Meters').find((x) => x.name_vi === 'Điện tổng xưởng A');
    assert.ok(m);
    assert.deepEqual([m.meter_code, m.utility_type, m.area_id, m.read_freq, Number(m.multiplier), m.serial], ['DH-0001', 'ELECTRICITY', 'loc-a', 'DAY', 40, 'SN-123']);
    const r0 = env.rows('MeterReadings').filter((x) => x.meter_id === m.meter_id);
    assert.equal(r0.length, 1);
    assert.equal(Number(r0[0].cumulative_value), 1000);
    assert.equal(r0[0].reading_kind, 'SEGMENT_OPENING');
    // Trang đồng hồ: đã có số ngày 04/12 (mốc gốc) nhưng chưa đọc mốc 00:00 hôm nay → Cần đọc; kỳ gần đây từ máy chủ
    await viewHas(page, 'Các ngày gần đây');
    await page.waitForSelector('.ut-periods');
    const t = await tc(page, '.view');
    for (const s of ['DH-0001', 'Điện tổng xưởng A', 'Cần đọc', '1 000', 'Hệ số nhân', 'Lịch sử chỉ số', 'Mốc gốc']) assert.ok(t.includes(s), s);
    await page.screenshot({ path: path.join(SHOTS, 'd18-web-meter-page.png') });
    // Sửa đồng hồ: hệ số khóa vì đã có chỉ số; đổi tần suất
    await page.click('#mt-edit');
    await page.waitForSelector('.ut-form');
    assert.equal(await page.locator('#f-multiplier').isDisabled(), true);
    await page.selectOption('#f-read_freq', 'WEEK');
    await page.click('#mf-save');
    await page.waitForSelector('.ut-meter', { timeout: 15000 });
    env.g.dbReset_();
    assert.equal(env.rows('Meters').find((x) => x.meter_id === m.meter_id).read_freq, 'WEEK');
    await viewHas(page, 'Các tuần gần đây');
    // Tem QR: hộp thoại → In tem → trang in A4
    await page.click('#mt-qr');
    await page.waitForSelector('.modal .qr-big svg');
    await page.click('.modal-actions .btn.primary');
    await page.waitForSelector('.label-page .label');
    assert.equal(await page.locator('.label').count(), 1);
    const lt = await tc(page, '.label');
    for (const s of ['Đồng hồ điện', '电表', 'Điện tổng xưởng A']) assert.ok(lt.includes(s), s);
    for (const s of ['DH-0001', 'KV-A']) assert.ok(!lt.includes(s), 'tem không in mã đồng hồ, khu vực: ' + s);
    assert.ok(await page.locator('.print-tools .banner.warn').isVisible(), 'môi trường THỬ cảnh báo không in tem thật');
    await page.click('input[name=lbsize][value=LARGE]');
    await page.waitForSelector('.label-page.large');
    await page.screenshot({ path: path.join(SHOTS, 'd18-web-labels.png') });
    // Danh sách: bảng hai đồng hồ, lọc loại Nước, In tem QR cho cả danh sách
    await go(page, '#/meters');
    await page.waitForSelector('.ut-table tbody tr');
    assert.equal(await page.locator('.ut-table tbody tr').count(), 2);
    await page.click('[data-type="WATER"]');
    await page.waitForFunction(() => document.querySelectorAll('.ut-table tbody tr').length === 1);
    assert.ok((await tc(page, '.ut-table')).includes('Nước tổng'));
    await page.click('[data-type=""]');
    await page.waitForFunction(() => document.querySelectorAll('.ut-table tbody tr').length === 2);
    assert.ok((await tc(page, '#ml-print')).includes('(2)'));
    await page.screenshot({ path: path.join(SHOTS, 'd18-web-meters.png') });
    assert.ok(await noOverflow(page));
    // Nhật ký thao tác có nhóm Đồng hồ, mục meter.edit hiện mã đồng hồ
    await go(page, '#/admin/audit');
    await page.waitForSelector('#a-act');
    await page.selectOption('#a-act', 'meter.');
    await page.waitForFunction(() => document.querySelector('.audit')?.textContent.includes('meter.edit'));
    assert.ok((await tc(page, '.audit')).includes('DH-0001'));
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: Người kiểm — trang chủ "N cần đọc", Kiểm tra hôm nay có mục đọc đồng hồ; ghi chỉ số mất mạng (số trước, tiêu thụ tạm, ảnh) → hàng chờ → có mạng tự gửi', async () => {
  const { env, owner, ids } = setup([
    { code: 'DH-E01', name: 'Điện xưởng A', mult: 2 },
    { code: 'DH-N01', name: 'Nước xưởng A', type: 'WATER' },
    { code: 'DH-B01', name: 'Điện xưởng B', area: 'loc-b' }
  ]);
  readAs(owner, ids['DH-E01'].id, '2026-12-04T07:00:00+07:00', 1200);
  readAs(owner, ids['DH-N01'].id, '2026-12-04T07:05:00+07:00', 50);
  readAs(owner, ids['DH-N01'].id, '2026-12-05T07:05:00+07:00', 53.5);
  const app = await openApp({ env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page, ...KT);
    // Trang chủ: ô Điện nước "1 cần đọc" (DH-E01; nước đã đọc sáng nay; DH-B01 khu vực khác)
    const tile = page.locator('.tile', { hasText: 'Điện nước' });
    assert.ok(String(await tile.textContent()).includes('1 cần đọc'));
    await page.screenshot({ path: path.join(SHOTS, 'd18-iphone-home.png') });
    // Kiểm tra hôm nay: mục Đọc đồng hồ, chip Chưa kiểm đếm cả đồng hồ
    await go(page, '#/today');
    await page.waitForSelector('.ut-today-head');
    assert.equal(await page.locator('.ut-due').count(), 1);
    assert.ok((await tc(page, '.ut-due')).includes('DH-E01'));
    assert.ok((await tc(page, '.shift-card')).includes('1 đồng hồ cần đọc'));
    await page.click('[data-f="done"]');
    await page.waitForFunction(() => document.querySelector('.ut-due')?.textContent.includes('DH-N01'));
    await page.click('[data-f="todo"]');
    await page.waitForSelector('.ut-due.st-due');
    await page.screenshot({ path: path.join(SHOTS, 'd18-iphone-today.png') });
    // Danh sách đồng hồ: thẻ theo khu vực, chỉ khu vực mình
    await go(page, '#/meters');
    await page.waitForSelector('.meter-card');
    assert.equal(await page.locator('.meter-card').count(), 2);
    assert.ok(!(await tc(page, '.view')).includes('DH-B01'));
    await page.screenshot({ path: path.join(SHOTS, 'd18-iphone-meters.png') });
    assert.ok(await noOverflow(page));
    // Nạp sẵn màn trước khi mất mạng (test không có Service Worker)
    await page.locator('.meter-card', { hasText: 'DH-E01' }).locator('.mc-foot .btn').click();
    await page.waitForSelector('#f-value');
    await go(page, '#/account/drafts');
    await viewHas(page, 'Nháp');
    await go(page, '#/meters');
    await page.waitForSelector('.meter-card');
    await app.offline(true);
    await page.locator('.meter-card', { hasText: 'DH-E01' }).locator('.mc-foot .btn').click();
    await page.waitForSelector('#f-value');
    let t = await tc(page, '.ut-read');
    for (const s of ['Chỉ số trước', '1 200', 'Không có mạng', '× 2']) assert.ok(t.includes(s), s);
    assert.equal(await page.getAttribute('#f-value', 'inputmode'), 'decimal');
    // Số nhỏ hơn số trước → cảnh báo; số đúng → tiêu thụ tạm (1234,5 − 1200) × 2 = 69 kWh
    await page.fill('#f-value', '1100');
    await page.waitForSelector('#ut-dec:not([hidden])');
    await page.fill('#f-value', '1234,5');
    await page.waitForFunction(() => document.querySelector('#ut-use')?.textContent.includes('69'));
    assert.ok(await page.locator('#ut-dec').isHidden());
    await page.setInputFiles('#ut-photo', { name: 'dh.jpg', mimeType: 'image/jpeg', buffer: await jpegOf(page) });
    await page.waitForSelector('#ut-photos .photo img', { timeout: 15000 });
    await page.fill('#f-note', 'Đọc sáng');
    await page.screenshot({ path: path.join(SHOTS, 'd18-iphone-reading.png') });
    await page.click('#ut-save');
    // Lưu xong quay về màn trước (danh sách): thẻ hiện ngay số mới (chờ gửi), đã đọc
    await page.waitForSelector('.meter-card', { timeout: 15000 });
    const card = async () => String(await page.locator('.meter-card', { hasText: 'DH-E01' }).textContent()).replace(/[\u202f\u00a0]/g, ' ');
    t = await card();
    for (const s of ['1 234.5', 'Chờ gửi', 'Đã đọc']) assert.ok(t.includes(s), s);
    assert.equal(env.rows('MeterReadings').filter((x) => x.meter_id === ids['DH-E01'].id).length, 1, 'chưa gửi lên máy chủ');
    // Trang đồng hồ khi mất mạng: lịch sử trên máy có số chờ gửi, tiêu thụ giữa hai lần đọc 69 kWh
    await page.locator('.meter-card', { hasText: 'DH-E01' }).locator('.mc-main').click();
    await page.waitForSelector('.ut-meter');
    t = await tc(page, '.view');
    for (const s of ['Chờ gửi', '69 kWh', 'Tiêu thụ theo kỳ cần mạng']) assert.ok(t.includes(s), s);
    // Nháp chờ gửi: chỉ số + ảnh đồng hồ
    await go(page, '#/account/drafts');
    await viewHas(page, 'Chỉ số đồng hồ');
    t = await tc(page, '.view');
    assert.ok(t.includes('Ảnh đồng hồ'));
    assert.ok(t.includes('DH-E01'));
    // Có mạng: tự gửi; máy chủ có chỉ số + ảnh READING
    await app.offline(false);
    await until(() => { env.g.dbReset_(); return env.rows('Documents').some((d) => d.entity_type === 'READING'); });
    await page.waitForFunction(() => document.querySelector('.chips.tabs .chip.on .count')?.textContent === '0', null, { timeout: 20000 });
    env.g.dbReset_();
    const rows = env.rows('MeterReadings').filter((x) => x.meter_id === ids['DH-E01'].id);
    assert.equal(rows.length, 2);
    const nr = rows.find((x) => Number(x.cumulative_value) === 1234.5);
    assert.ok(nr);
    assert.equal(nr.status, 'VALID');
    assert.equal(nr.note_vi, 'Đọc sáng');
    assert.equal(String(nr.measured_at).slice(0, 16), '2026-12-05T08:10');
    const docs = env.rows('Documents').filter((d) => d.entity_type === 'READING' && d.entity_id === nr.reading_id);
    assert.equal(docs.length, 1);
    assert.equal(docs[0].kind, 'PHOTO_METER');
    // Trang chủ hết "cần đọc"
    await go(page, '#/');
    await page.waitForSelector('.grid9');
    assert.ok(!(await page.locator('.tile', { hasText: 'Điện nước' }).textContent()).includes('cần đọc'));
    assert.deepEqual(app.consoleErrors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e)), []);
  } finally { await app.close(); }
});

test('iPhone: quét tem đồng hồ (link …/#/r/<mã tem>) mở thẳng màn ghi chỉ số; nhập tay mã đồng hồ; tự sửa chỉ số của mình có lý do; Tra cứu chỉ xem', async () => {
  const { env, owner, ids } = setup([{ code: 'DH-E01', name: 'Điện xưởng A', opening: [500, '2026-12-01T07:00:00+07:00'] }]);
  const app = await openApp({ env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page, ...KT);
    // Link tem mở trong app
    await go(page, '#/r/' + ids['DH-E01'].qr);
    await page.waitForSelector('#f-value');
    assert.ok((await tc(page, '.ut-read')).includes('DH-E01'));
    assert.ok(page.url().includes('/meters/' + ids['DH-E01'].id + '/read'));
    await page.fill('#f-value', '520');
    await page.waitForFunction(() => document.querySelector('#ut-use')?.textContent.includes('20'));
    await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
    await page.screenshot({ path: path.join(SHOTS, 'd18-iphone-reading-top.png') });
    await page.click('#ut-save');
    await page.waitForSelector('.ut-meter');
    await page.waitForFunction(() => !document.querySelector('.view')?.textContent.includes('Chờ gửi'), null, { timeout: 20000 });
    env.g.dbReset_();
    const mine = env.rows('MeterReadings').find((x) => Number(x.cumulative_value) === 520);
    assert.ok(mine);
    // Tự sửa chỉ số của mình (trong 24 giờ) — bắt lý do
    await page.waitForSelector(`[data-rd-edit="${mine.reading_id}"]`, { timeout: 15000 });
    await page.click(`[data-rd-edit="${mine.reading_id}"]`);
    await page.waitForSelector('.modal #re-v');
    await page.fill('.modal #re-v', '525');
    await page.click('.modal-actions .btn.primary');
    await page.waitForFunction(() => document.querySelector('.modal .form-err')?.textContent.includes('lý do'));
    await page.fill('.modal #re-r', 'Đọc nhầm');
    await page.click('.modal-actions .btn.primary');
    await page.waitForSelector('.modal', { state: 'detached', timeout: 15000 });
    env.g.dbReset_();
    assert.equal(Number(env.rows('MeterReadings').find((x) => x.reading_id === mine.reading_id).cumulative_value), 525);
    // Mốc gốc (của Quản trị) Người kiểm không sửa được
    const base = env.rows('MeterReadings').find((x) => x.reading_kind === 'SEGMENT_OPENING');
    assert.equal(await page.locator(`[data-rd-edit="${base.reading_id}"]`).count(), 0);
    await page.screenshot({ path: path.join(SHOTS, 'd18-iphone-meter-page.png') });
    // Quét: nhập tay mã đồng hồ
    await page.click('#bnav-scan');
    await page.waitForSelector('#sc-input');
    await page.fill('#sc-input', 'dh-e01');
    await page.click('#sc-form .btn');
    await page.waitForSelector('#f-value');
    assert.ok(page.url().includes('/meters/' + ids['DH-E01'].id + '/read'));
    // Đồng hồ ngừng dùng: tem mở trang đồng hồ, không cho ghi
    ok(owner.write('meter.edit', { meter_id: ids['DH-E01'].id, active: false, reason: 'Thay tủ' }, { expected_version: env.rows('Meters')[0].record_version }));
    await page.evaluate(async () => { const m = await import('./js/app.js'); await m.syncNow({ quiet: true }); });
    await go(page, '#/r/' + ids['DH-E01'].qr);
    await page.waitForSelector('.ut-meter .banner.warn');
    assert.equal(await page.locator('#mt-read').count(), 0);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }

  // Tra cứu (cấp 1): xem được, không có nút ghi chỉ số; mở link tem vào trang đồng hồ
  userClient(env, 'TC-1', 1, '583922', '');
  ok(owner.write('meter.edit', { meter_id: ids['DH-E01'].id, active: true, reason: '' }, { expected_version: env.rows('Meters')[0].record_version }));
  const app2 = await openApp({ env, now: NOW, ...IPHONE });
  try {
    await login(app2.page, 'TC-1', '583922');
    await go(app2.page, '#/r/' + ids['DH-E01'].qr);
    await app2.page.waitForSelector('.ut-meter');
    assert.equal(await app2.page.locator('#mt-read').count(), 0);
    assert.ok(!app2.page.url().includes('/read'));
    assert.deepEqual(app2.consoleErrors, []);
  } finally { await app2.close(); }
});
