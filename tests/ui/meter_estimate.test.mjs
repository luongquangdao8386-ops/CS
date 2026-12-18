// d1.36: số ước lượng cho ngày nghỉ không đọc đồng hồ — iPhone: người đọc tick "Số ước lượng", chọn Chủ nhật, app gợi ý chia đều theo giờ,
// lưu (offline được) → máy chủ ghi estimated; lịch sử đồng hồ có nhãn Ước lượng; web: báo cáo tháng đánh dấu ≈, ô "Ngày có số ước lượng"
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
const tc = async (pg, sel) => String(await pg.textContent(sel)).replace(/[\u00a0\u202f]/g, ' ');
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const until = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return; await new Promise((r) => setTimeout(r, 200)); } throw new Error('hết giờ chờ'); };

/** Điện E-01 100 kWh/ngày (1000 + 100 × số ngày từ 31/10), đọc 07:00 mọi ngày trừ Chủ nhật tới 08/12; Chủ nhật tháng 11 đã có số ước lượng (−20) */
function setup() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const kt = userClient(env, KT[0], 2, KT[1], 'loc-a');
  userClient(env, TBP[0], 3, TBP[1], 'loc-a');
  const id = uuid();
  ok(owner.write('meter.edit', { meter_id: id, meter_code: 'E-01', name_vi: 'Điện tổng xưởng A', utility_type: 'ELECTRICITY', area_id: 'loc-a' }));
  for (let i = 0; i <= 38; i++) {
    const d = new Date(Date.UTC(2026, 9, 31 + i));
    const day = d.toISOString().slice(0, 10);
    const sun = d.getUTCDay() === 0;
    if (sun && day > '2026-11-30') continue;
    ok(kt.write('reading.create', { reading_id: uuid(), meter_id: id, measured_at: `${day}T07:00:00+07:00`, cumulative_value: 1000 + 100 * i - (sun ? 20 : 0), ...(sun ? { estimated: true } : {}) }));
  }
  return { env, id };
}
async function login(page, code, pin) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}

test('iPhone: Chủ nhật không đọc → Thứ Hai nhập số ước lượng cho Chủ nhật, gợi ý chia đều, lưu → máy chủ ghi ước lượng; lịch sử có nhãn; web báo cáo đánh dấu ≈', async () => {
  const { env, id } = setup();
  let app = await openApp({ env, now: NOW, ...IPHONE });
  let page = app.page;
  try {
    await login(page, ...KT);
    await go(page, `#/meters/${id}/read`);
    await page.waitForSelector('#f-value');
    assert.ok(await page.locator('#ut-est-hint').isHidden());
    // Tick "Số ước lượng" mà chưa chọn ngày giờ → báo chọn ngày giờ của ngày nghỉ
    await page.check('#f-est');
    await page.waitForSelector('#ut-est-hint:not([hidden])');
    await page.fill('#f-value', '4590');
    await page.click('#ut-save');
    await page.waitForFunction(() => document.querySelector('[data-field="measured_at"] .ferr')?.textContent.includes('ngày nghỉ'));
    // Chọn Chủ nhật 06/12 07:00: gợi ý chia đều giữa 05/12 (4 500) và 07/12 (4 700) = 4 600
    await page.fill('#f-at', '2026-12-06T07:00');
    await page.dispatchEvent('#f-at', 'change');
    await page.waitForSelector('#ut-est-sug:not([hidden])');
    assert.ok((await tc(page, '#ut-est-sug')).includes('4 600 kWh'));
    await page.click('#ut-est-use');
    assert.equal(await page.inputValue('#f-value'), '4600');
    await page.waitForFunction(() => document.querySelector('#ut-use')?.textContent.includes('100'));
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'd136-iphone-estimate.png') });
    await page.click('#ut-save');
    await until(() => { env.g.dbReset_(); return env.rows('MeterReadings').some((r) => String(r.measured_at).startsWith('2026-12-06')); });
    const row = env.rows('MeterReadings').find((r) => String(r.measured_at).startsWith('2026-12-06'));
    assert.deepEqual([Number(row.cumulative_value), row.estimated, row.status], [4600, true, 'VALID']);
    // Lịch sử đồng hồ: nhãn Ước lượng
    await go(page, `#/meters/${id}`);
    await page.waitForSelector('.ut-reads .est-badge', { timeout: 20000 });
    assert.ok((await tc(page, '.ut-reads')).includes('Ước lượng'));
    // Hôm nay đã đọc 08/12 thật → vẫn Đã đọc; số ước lượng không làm "đã đọc"
    assert.deepEqual(app.consoleErrors.filter((e) => !/Failed to load resource/.test(e)), []);
  } finally { await app.close(); }

  app = await openApp({ env, now: NOW, ...WEB });
  page = app.page;
  try {
    await login(page, ...TBP);
    await go(page, '#/reports/utilities?ym=2026-11');
    await page.waitForFunction(() => document.querySelector('.paper-a4 .paper-meta-r')?.textContent.includes('11/2026'), null, { timeout: 20000 });
    const t = await tc(page, '.paper-a4[data-type="ELECTRICITY"]');
    for (const s of ['Ngày có số ước lượng', '≈80', '≈ = có số ước lượng']) assert.ok(t.includes(s), s + ' ⟵ ' + t.slice(0, 1500));
    assert.ok(!/\b(mr|ut)\.[a-z_]+/.test(t), 'khóa nhãn thô');
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'd136-web-report.png'), fullPage: true });
  } finally { await app.close(); }
});
