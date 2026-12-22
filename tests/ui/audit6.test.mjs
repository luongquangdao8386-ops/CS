// d1.51 (Checksheet – Rà soát phiên 6) phần app: điện nước – nhập số — trang đồng hồ, màn ghi chỉ số, sửa đồng hồ, bảng nhập, Excel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, userClient, linkMe, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-08T08:10:00+07:00';
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const TBP = ['TBP-A', '583921'], OWNER = [OWNER_CODE, OWNER_PIN];
const T = (s) => s + ':00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const txt = async (page, sel) => String(await page.textContent(sel)).replace(/[\u00a0\u202f]/g, ' ');
const cell = (id, date) => `.mg-in[data-k="${id}|${date}"]`;
const until = async (fn, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return; await new Promise((r) => setTimeout(r, 150)); } throw new Error('hết giờ chờ'); };

function setup() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  userClient(env, TBP[0], 3, TBP[1], 'loc-a');
  owner.pin(OWNER_PIN);
  const s = { env, owner };
  s.meter = (code, extra = {}) => { const id = uuid(); ok(owner.write('meter.edit', { meter_id: id, meter_code: code, name_vi: 'Đồng hồ ' + code, utility_type: 'ELECTRICITY', area_id: 'loc-a', ...extra })); return id; };
  s.read = (m, at, v, extra = {}) => { const id = uuid(); ok(owner.write('reading.create', { reading_id: id, meter_id: m, measured_at: T(at), cumulative_value: v, ...extra })); return id; };
  s.event = (m, p) => { const id = uuid(); ok(owner.write('meter.event.create', { event_id: id, meter_id: m, ...p })); ok(owner.write('meter.event.approve', { event_id: id, decision: 'APPROVE', reason: 'tự duyệt' }, { expected_version: 1 })); };
  s.row = (sheet, key, id) => { env.g.dbReset_(); return env.rows(sheet).find((x) => x[key] === id); };
  return s;
}
const run = async (s, [code, pin], fn, extra = {}) => {
  const app = await openApp({ env: s.env, now: NOW, ...WEB, ...extra });
  const { page } = app;
  try {
    await page.waitForSelector('#emp', { timeout: 15000 });
    await page.fill('#emp', code); await page.fill('#pin', pin); await page.click('#login-btn');
    await page.waitForSelector('.grid9, .home-web', { timeout: 20000 });
    await page.waitForTimeout(500);
    await fn(page, app);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
};
async function pinIfAsked(page, pin) {
  const p = page.locator('.modal .pin-input');
  try { await p.waitFor({ timeout: 3000 }); } catch (e) { return; }
  await p.fill(pin);
  await page.locator('.modal').last().locator('.modal-actions .btn.primary').click();
}
const setYm = async (page, ym) => { await page.fill('#mg-ym', ym); await page.dispatchEvent('#mg-ym', 'change'); };

test('A1 trang đồng hồ vừa thay: tiêu thụ giữa hai lần đọc không trừ số mở của đồng hồ mới cho số của đồng hồ cũ', async () => {
  const s = setup(), m = s.meter('E-01', { opening_value: 1000, opening_at: T('2026-11-01T07:00') });
  s.read(m, '2026-12-05T07:00', 5000);
  s.event(m, { event_type: 'REPLACE', event_at: T('2026-12-07T09:00'), closing_value: 5200, opening_value: 0 });
  await run(s, OWNER, async (page) => {
    await go(page, '#/meters/' + m);
    await page.waitForSelector('.ut-meter .kv-grid');
    await page.waitForTimeout(500);
    const t = await txt(page, '.ut-meter .kv-grid');
    assert.ok(!/[-−]\s?5/.test(t), 'tiêu thụ âm: ' + t);
  });
});

test('A2 nhập bù trước lúc đổi hệ số: tiêu thụ tạm theo hệ số lúc đó', async () => {
  const s = setup(), m = s.meter('E-01', { opening_value: 1000, opening_at: T('2026-12-01T07:00') });
  s.event(m, { event_type: 'MULTIPLIER_CHANGE', event_at: T('2026-12-06T09:00'), closing_value: 1500, new_multiplier: 40 });
  await run(s, OWNER, async (page) => {
    await go(page, `#/meters/${m}/read`);
    await page.waitForSelector('#f-value');
    await page.fill('#f-at', '2026-12-03T07:00'); await page.dispatchEvent('#f-at', 'change');
    await page.fill('#f-value', '1200');
    assert.match(await txt(page, '#ut-use'), /^200 /);
    await page.click('#ut-save');
    await page.waitForFunction(() => /200 kWh/.test(document.querySelector('#toast').textContent.replace(/[\u00a0\u202f]/g, ' ')));
  });
});

test('A9 bấm Lưu chỉ số hai lần liền nhau chỉ ghi một số, không để số trùng kẹt trong hàng chờ', async () => {
  const s = setup(), m = s.meter('E-01', { opening_value: 1000, opening_at: T('2026-12-01T07:00') });
  await run(s, OWNER, async (page) => {
    await go(page, `#/meters/${m}/read`);
    await page.waitForSelector('#f-value');
    await page.fill('#f-value', '1200');
    await page.evaluate(() => { const f = document.querySelector('form.ut-read'); f.requestSubmit(); f.requestSubmit(); });
    const live = () => { s.env.g.dbReset_(); return s.env.rows('MeterReadings').filter((r) => r.meter_id === m && r.reading_kind === 'REGULAR'); };
    await until(() => live().length > 0);
    await page.waitForTimeout(2500);
    assert.equal(live().length, 1);
    assert.ok(!(await page.locator('#toast.show.err').count()), 'báo lỗi sau khi lưu');
    const q = await page.evaluate(() => new Promise((res) => { indexedDB.databases().then(async (l) => { let n = 0; for (const d of l) { await new Promise((r2) => { const o = indexedDB.open(d.name); o.onsuccess = () => { const db = o.result; if (![...db.objectStoreNames].includes('queue')) { db.close(); r2(); return; } const g = db.transaction('queue').objectStore('queue').getAll(); g.onsuccess = () => { n += g.result.filter((x) => x.action === 'reading.create' && x.state !== 'COMMITTED').length; db.close(); r2(); }; g.onerror = () => r2(); }; o.onerror = () => r2(); }); } res(n); }); }));
    assert.equal(q, 0, 'số ghi trùng kẹt trong hàng chờ');
  });
});

test('A3 sửa tên đồng hồ: khu vực đã ngừng, đồng hồ tổng ở khu vực khác không bị xóa mất', async () => {
  const s = setup(), total = s.meter('E-00', { area_id: 'loc-b' }), m = s.meter('E-01', { parent_meter_id: total });
  await run(s, TBP, async (page) => {
    await go(page, `#/meters/${m}/edit`);
    await page.waitForSelector('#f-name_vi');
    await page.fill('#f-name_vi', 'Tên mới');
    await page.click('#mf-save');
    await until(() => s.row('Meters', 'meter_id', m).name_vi === 'Tên mới');
    assert.equal(s.row('Meters', 'meter_id', m).parent_meter_id, total);
  });
  // Khu vực bên M&E đã ngừng
  const { env } = s;
  env.g.dbReset_();
  env.g.withWriteLock_(() => env.g.applyWrites_([{ sheet: 'Areas', mode: 'update', row: { ...JSON.parse(JSON.stringify(env.rows('Areas').find((a) => a.area_id === 'loc-a'))), active: false } }], false));
  env.g.dbReset_();
  assert.equal(s.row('Areas', 'area_id', 'loc-a').active, false);
  await run(s, OWNER, async (page) => {
    await go(page, `#/meters/${m}/edit`);
    await page.waitForSelector('#f-name_vi');
    await page.fill('#f-name_vi', 'Tên mới 2');
    await page.click('#mf-save');
    await until(() => s.row('Meters', 'meter_id', m).name_vi === 'Tên mới 2');
    assert.equal(s.row('Meters', 'meter_id', m).area_id, 'loc-a');
  });
});

test('A4 bảng nhập chỉ số: lưu khi đang lọc loại không mất số chưa lưu của loại bị ẩn', async () => {
  const s = setup(), e = s.meter('E-01', { opening_value: 1000, opening_at: T('2026-11-01T07:00') }), w = s.meter('W-01', { utility_type: 'WATER', opening_value: 10, opening_at: T('2026-11-01T07:00') });
  await run(s, OWNER, async (page) => {
    await go(page, '#/meters/grid');
    await page.waitForSelector(cell(e, '2026-12-02'));
    await page.fill(cell(e, '2026-12-02'), '1500');
    await page.selectOption('#mg-type', 'WATER');
    await page.waitForFunction((x) => !document.querySelector(x), cell(e, '2026-12-02'));
    await page.waitForSelector(cell(w, '2026-12-02'));
    await page.fill(cell(w, '2026-12-02'), '30');
    await page.click('#mg-save');
    await page.locator('.modal-actions .btn.primary').click();
    await pinIfAsked(page, OWNER_PIN);
    await until(() => { s.env.g.dbReset_(); return s.env.rows('MeterReadings').some((r) => r.meter_id === w && Number(r.cumulative_value) === 30); });
    await page.waitForFunction((x) => !document.querySelector(x), cell(w, '2026-12-02'));
    await page.selectOption('#mg-type', '');
    await page.waitForSelector(cell(e, '2026-12-02'));
    assert.equal(await page.inputValue(cell(e, '2026-12-02')), '1500');
  });
});

test('A7 bảng nhập: gõ xong đổi tháng ngay, số vừa gõ không mất', async () => {
  const s = setup(), e = s.meter('E-01', { opening_value: 1000, opening_at: T('2026-10-01T07:00') });
  await run(s, OWNER, async (page) => {
    await go(page, '#/meters/grid');
    await page.waitForSelector(cell(e, '2026-12-02'));
    await page.evaluate(([c]) => { // gõ xong đổi tháng ngay (< 0,4 giây)
      const i = document.querySelector(c); i.value = '1500'; i.dispatchEvent(new Event('input', { bubbles: true }));
      const y = document.querySelector('#mg-ym'); y.value = '2026-11'; y.dispatchEvent(new Event('change', { bubbles: true }));
    }, [cell(e, '2026-12-02')]);
    await page.waitForSelector(cell(e, '2026-11-02'));
    await page.waitForTimeout(700);
    await setYm(page, '2026-12');
    await page.waitForSelector(cell(e, '2026-12-02'));
    assert.equal(await page.inputValue(cell(e, '2026-12-02')), '1500');
  });
});

test('A5 bảng nhập: đổi tháng nhanh, tháng trước trả lời muộn không đè tháng đang chọn', async () => {
  const s2 = setup(), e2 = s2.meter('E-01', { opening_value: 1000, opening_at: T('2026-09-01T07:00') });
  let n = 0;
  await run(s2, OWNER, async (page) => {
    await go(page, '#/meters/grid');
    await page.waitForSelector(cell(e2, '2026-12-02'));
    // Tháng 10 trả lời chậm hơn tháng 11 bấm sau
    await page.route('**/macros/s/**', async (route) => {
      const b = route.request().postData() || '';
      if (b.includes('meter.summary') && b.includes('2026-10-01')) { n++; await new Promise((r) => setTimeout(r, 1200)); }
      await route.fallback();
    });
    await page.evaluate(() => { const y = document.querySelector('#mg-ym'); y.value = '2026-10'; y.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForTimeout(300);
    await setYm(page, '2026-11');
    await page.waitForTimeout(2200);
    assert.ok(n > 0);
    assert.equal(await page.inputValue('#mg-ym'), '2026-11');
    assert.equal(await page.locator(cell(e2, '2026-11-02')).count(), 1, 'bảng tháng 10 đè tháng 11');
  });
});

test('A6 bảng nhập: hủy một số ở trang đồng hồ rồi quay lại bảng thì ô đó gõ được ngay', async () => {
  const s = setup(), e = s.meter('E-01', { opening_value: 1000, opening_at: T('2026-11-01T07:00') }), r = s.read(e, '2026-12-03T07:00', 9999);
  await run(s, OWNER, async (page) => {
    await go(page, '#/meters/grid');
    await page.waitForSelector(cell(e, '2026-12-02'));
    assert.equal(await page.locator(cell(e, '2026-12-03')).count(), 0);
    await go(page, '#/meters/' + e);
    await page.waitForSelector(`[data-rd-void="${r}"]`);
    await page.click(`[data-rd-void="${r}"]`);
    await page.fill('#re-r', 'ghi nhầm');
    await page.locator('.modal-actions .btn.danger').click();
    await until(() => s.row('MeterReadings', 'reading_id', r).status === 'VOID');
    await page.waitForFunction(() => !document.querySelector('.modal'));
    await go(page, '#/meters/grid');
    await page.waitForSelector(cell(e, '2026-12-02'));
    assert.equal(await page.locator(cell(e, '2026-12-03')).count(), 1);
  });
});

test('A8 nhập Excel: đổi giờ đọc chung sau khi xem trước thì ghi theo giờ mới; chữ 0,125 không coi là mơ hồ', async () => {
  const s = setup(), e = s.meter('E-01', { opening_value: 1000, opening_at: T('2026-11-01T07:00') }), w = s.meter('W-01', { utility_type: 'WATER', opening_value: 0, opening_at: T('2026-11-01T07:00') });
  await run(s, OWNER, async (page) => {
    await go(page, '#/meters/excel');
    await page.waitForSelector('#x-file', { state: 'attached' });
    await page.fill('#x-hm', '07:00'); await page.dispatchEvent('#x-hm', 'change');
    const b64 = await page.evaluate(async () => {
      const { loadXlsx } = await import('./js/xlsx.js');
      const X = await loadXlsx();
      const wb = X.utils.book_new();
      X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['meter_code', 'measured_at', 'cumulative_value'], ['Mã', 'Lúc đọc', 'Chỉ số'], ['E-01', '03/12/2026', 1200], ['W-01', '03/12/2026', '0,125']]), 'readings');
      return X.write(wb, { type: 'base64', bookType: 'xlsx' });
    });
    await page.setInputFiles('#x-file', { name: 'a.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(b64, 'base64') });
    await page.waitForSelector('#x-commit');
    assert.match(await txt(page, '#x-preview'), /03\/12\/2026 07:00/);
    await page.fill('#x-hm', '09:30'); await page.dispatchEvent('#x-hm', 'change');
    await page.locator('#x-hm').blur();
    await page.waitForFunction(() => /09:30/.test(document.querySelector('#x-preview')?.textContent || ''), null, { timeout: 5000 });
    await page.click('#x-commit');
    await pinIfAsked(page, OWNER_PIN);
    await until(() => { s.env.g.dbReset_(); return s.env.rows('MeterReadings').some((r) => r.meter_id === e && String(r.measured_at).startsWith('2026-12-03T09:30')); }, 6000);
    assert.ok(s.env.rows('MeterReadings').some((r) => r.meter_id === w && Number(r.cumulative_value) === 0.125));
  });
});

test('A10 số ước lượng: gợi ý giữ số lẻ, không ra ngoài số trước – số sau', async () => {
  const s = setup(), w = s.meter('W-01', { utility_type: 'WATER', opening_value: 10.2, opening_at: T('2026-12-01T07:00') });
  s.read(w, '2026-12-03T07:00', 10.4);
  await run(s, OWNER, async (page) => {
    await go(page, `#/meters/${w}/read`);
    await page.waitForSelector('#f-est');
    await page.check('#f-est');
    await page.fill('#f-at', '2026-12-02T07:00'); await page.dispatchEvent('#f-at', 'change');
    await page.click('#ut-est-use');
    assert.match(await page.inputValue('#f-value'), /^10[.,]3$/);
  });
});

test('A11 sửa chỉ số: số mơ hồ phải xác nhận; số mở do thay đồng hồ không đổi được giờ', async () => {
  const s = setup(), w = s.meter('W-01', { utility_type: 'WATER', opening_value: 10.2, opening_at: T('2026-12-01T07:00') });
  const a = s.read(w, '2026-12-03T07:00', 10.4);
  const e = s.meter('E-01', { opening_value: 0, opening_at: T('2026-11-01T07:00') });
  s.event(e, { event_type: 'REPLACE', event_at: T('2026-12-02T09:00'), closing_value: 5200, opening_value: 3 });
  await run(s, OWNER, async (page) => {
    await go(page, '#/meters/' + w);
    await page.waitForSelector(`[data-rd-edit="${a}"]`);
    await page.click(`[data-rd-edit="${a}"]`);
    await page.fill('#re-v', '12.345');
    await page.fill('#re-r', 'sửa');
    await page.locator('.modal-actions .btn.primary').click();
    await page.waitForTimeout(1200);
    assert.equal(s.row('MeterReadings', 'reading_id', a).cumulative_value, 10.4, 'ghi 12,345 mà không hỏi');
    await page.waitForSelector('.modal .amb:not([hidden]) button');
    await page.click('.modal .amb button');
    await page.locator('.modal-actions .btn.primary').click();
    await until(() => s.row('MeterReadings', 'reading_id', a).cumulative_value === 12.345);
    // Số mở do sự kiện: khóa ô giờ (máy chủ không cho dời)
    s.env.g.dbReset_();
    const op = s.env.rows('MeterReadings').find((r) => r.meter_id === e && r.reading_kind === 'SEGMENT_OPENING' && r.event_id).reading_id;
    await page.waitForFunction(() => !document.querySelector('.modal'));
    await go(page, '#/meters/' + e);
    await page.waitForSelector(`[data-rd-edit="${op}"]`);
    await page.click(`[data-rd-edit="${op}"]`);
    assert.ok(await page.locator('#re-t').isDisabled());
  });
});

test('A12 trang đồng hồ: đã bấm Xem thêm lịch sử thì vẽ lại (có số mới) vẫn giữ các trang cũ và số đang chọn', async () => {
  const s = setup(), m = s.meter('E-01', { opening_value: 0, opening_at: T('2026-08-01T07:00') });
  let first = '';
  for (let i = 1; i <= 125; i++) { const d = new Date(Date.UTC(2026, 7, 1 + i)).toISOString().slice(0, 10); const id = s.read(m, d + 'T07:00', i * 10); if (i === 3) first = id; }
  await run(s, OWNER, async (page) => {
    await go(page, '#/meters/' + m);
    await page.waitForSelector('#rd-more');
    await page.click('#rd-more');
    await page.waitForSelector(`li[data-rid="${first}"]`);
    await page.click('#bk-start');
    await page.check(`[data-pick="${first}"]`);
    // Người khác ghi thêm một số → máy này đồng bộ, trang vẽ lại
    s.read(m, '2026-12-08T07:30', 1300);
    await page.evaluate(async () => { const { syncNow } = await import('./js/app.js'); await syncNow({ quiet: true }); });
    await go(page, '#/meters');
    await page.waitForSelector('#ml-list');
    await go(page, '#/meters/' + m);
    await page.waitForFunction(() => /1\s?300/.test(document.querySelector('#mt-reads')?.textContent.replace(/[\u00a0\u202f]/g, ' ') || ''));
    await page.waitForTimeout(800);
    assert.equal(await page.locator(`li[data-rid="${first}"]`).count(), 1, 'mất trang lịch sử cũ');
    assert.equal(await txt(page, '#bk-n'), '1');
  });
});

test('A13 sửa đồng hồ có hệ số 3 số lẻ (ô hệ số đang khóa): lưu được, không đòi xác nhận ô không bấm được', async () => {
  const s = setup(), m = s.meter('E-01', { multiplier: 1.155, opening_value: 0, opening_at: T('2026-11-01T07:00') });
  await run(s, OWNER, async (page) => {
    await go(page, `#/meters/${m}/edit`);
    await page.waitForSelector('#f-name_vi');
    assert.ok(await page.locator('#f-multiplier').isDisabled());
    await page.fill('#f-name_vi', 'Tên mới');
    await page.click('#mf-save');
    await until(() => s.row('Meters', 'meter_id', m).name_vi === 'Tên mới', 6000);
  });
});

test('A14 ghi số đọc thật nhỏ hơn số ước lượng trước đó: báo số ước lượng sẽ bị thay (không báo số thật sai), tiêu thụ so với số thật', async () => {
  const s = setup(), m = s.meter('E-01', { opening_value: 1000, opening_at: T('2026-12-05T07:00') }), keep = s.read(m, '2026-12-06T07:00', 1100, { estimated: true }), e = s.read(m, '2026-12-07T07:00', 1300, { estimated: true });
  await run(s, OWNER, async (page) => {
    await go(page, `#/meters/${m}/read`);
    await page.waitForSelector('#f-value');
    await page.fill('#f-value', '1200');
    assert.match(await txt(page, '#ut-dec'), /số ước lượng chuyển thành Cần xem lại/);
    assert.match(await txt(page, '#ut-use'), /^100 /); // số ước lượng 1100 vẫn hợp với số thật
    await page.click('#ut-save');
    await until(() => s.row('MeterReadings', 'reading_id', e).status === 'NEEDS_REVIEW');
    assert.equal(s.row('MeterReadings', 'reading_id', keep).status, 'VALID');
    s.env.g.dbReset_();
    assert.equal(s.env.rows('MeterReadings').find((r) => r.meter_id === m && r.cumulative_value === 1200).status, 'VALID');
    await page.waitForTimeout(800);
    assert.ok(!(await page.locator('#toast.show.err').count()));
  });
});

test('A15 đồng hồ chuyển khu vực sau khi tháng cũ đã chốt: màn ghi chỉ số vẫn chặn số của tháng đó', async () => {
  const s = setup(), m = s.meter('E-01', { opening_value: 1000, opening_at: T('2026-11-01T07:00') });
  ok(s.owner.write('month.lock', { ym: '2026-11', area_ids: ['loc-a'] }));
  ok(s.owner.write('meter.edit', { meter_id: m, area_id: 'loc-b' }, { expected_version: s.row('Meters', 'meter_id', m).record_version }));
  await run(s, OWNER, async (page) => {
    await go(page, `#/meters/${m}/read`);
    await page.waitForSelector('#f-value');
    await page.fill('#f-value', '1200');
    await page.fill('#f-at', '2026-11-20T07:00'); await page.dispatchEvent('#f-at', 'change');
    await page.click('#ut-save');
    await page.waitForFunction(() => /11\/2026/.test(document.querySelector('[data-field="measured_at"] .ferr')?.textContent || ''), null, { timeout: 5000 });
  });
});
