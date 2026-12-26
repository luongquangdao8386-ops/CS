// d1.62 (người dùng báo 26/12/2026): (1) chỉ làm một ca ngày: chọn một nút ở Giờ ca; (2) số ở ngăn "Chưa kiểm" khớp thẻ ca, đồng hồ
// điện nước đếm riêng; (3) phiếu tuần chỉ hiện từ ngày hẹn, kiểm xong thì hôm sau không hiện nữa tới tuần sau
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, addUser, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const SHOTS = process.env.SHOTS || path.join(process.env.TMPDIR || '/tmp', 'cs-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400)); return r; };
const at = (d, t = '09:00') => `${d}T${t}:00+07:00`;

/** Một máy: biểu hằng ngày + biểu chạy thử hằng tuần (hẹn thứ `day`, null = không đặt); 1 đồng hồ điện chưa đọc */
function seeded(day) {
  const env = freshServer({ now: at('2026-12-19') });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  addUser(env, 'KT', 2, '583922');
  env.rows('Assignments').forEach((a) => ok(owner.write('assignment.edit', { assignment_id: a.assignment_id, active: false }, { expected_version: a.record_version })));
  const mac = env.rows('Machines').find((m) => m.active);
  const mk = (p) => {
    const tid = uuid(), asg = uuid();
    ok(owner.write('template.edit', { template_id: tid, items: [{ name_vi: 'Rò rỉ', input_type: 'PASS_FAIL' }], ...p }));
    ok(owner.write('assignment.edit', { assignment_id: asg, machine_id: mac.machine_id, template_id: tid, start_date: '2026-12-01' }));
    return { tid, asg };
  };
  const daily = mk({ name_vi: 'Kiểm tra hằng ngày', frequency: 'DAY' });
  const weekly = mk({ name_vi: 'Chạy thử hằng tuần', frequency: 'WEEK', ...(day ? { week_day: day } : {}) });
  ok(owner.write('meter.edit', { meter_id: uuid(), meter_code: 'DH-E01', name_vi: 'Điện tổng', utility_type: 'ELECTRICITY', area_id: mac.area_id, multiplier: 1, unit: 'kWh', read_freq: 'DAY' }));
  return { env, owner, mac, daily, weekly };
}
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const row = (x) => `a.due-item[href="#/check/${x.asg}"]`;
const chip = async (page, f) => Number(await page.textContent(`[data-f="${f}"] b`));
/** Mở app vào thời điểm `now`, đăng nhập, chạy fn */
async function run(s, now, opts, fn, who = ['KT', '583922']) {
  s.env.clock.offset = Date.parse(now) - Date.now();
  s.env.g.dbReset_(); s.env.g.cache_().remove('sys:state');
  const app = await openApp({ env: s.env, now, ...opts });
  const { page } = app;
  try {
    await page.waitForSelector('#emp', { timeout: 15000 });
    await page.fill('#emp', who[0]);
    await page.fill('#pin', who[1]);
    await page.click('#login-btn');
    await page.waitForSelector('.grid9', { timeout: 20000 });
    await go(page, '#/today');
    await page.waitForSelector('.shift-card');
    await fn(page);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
}
async function check(page, x) {
  await page.click(row(x));
  await page.waitForSelector('#ci-0 [data-pass="1"]');
  await page.click('#ci-0 [data-pass="1"]');
  await page.click('#ck-save');
  await page.waitForSelector('.shift-card');
  await page.waitForFunction(async () => (await (await import('./js/sync.js')).queueItems()).length === 0, null, { timeout: 15000 });
}

test('phiếu tuần không đặt ngày: đầu tuần hiện, kiểm xong thì hôm sau không hiện, Thứ Hai tuần sau hiện lại; số ngăn khớp thẻ ca', async () => {
  const s = seeded(null);
  await run(s, at('2026-12-21'), IPHONE, async (page) => { // Thứ Hai
    await page.waitForSelector(row(s.weekly));
    // 2 phiếu + 1 đồng hồ: ngăn chỉ đếm phiếu, khớp vòng tiến độ; đồng hồ có số riêng
    assert.equal(await chip(page, 'todo'), 2);
    assert.equal(await chip(page, 'all'), 2);
    assert.ok((await page.textContent('.ring-num')).includes('0/2'));
    assert.equal(await page.locator('.ut-due').count(), 1);
    assert.ok((await page.textContent('.ut-today-head')).includes('1 cần đọc'));
    assert.ok((await page.textContent(row(s.weekly))).includes('Lịch 21/12'));
    await check(page, s.weekly);
    assert.equal(await page.locator(row(s.weekly)).count(), 0);
    assert.equal(await chip(page, 'done'), 1, 'trong ngày vẫn xem lại được ở Đã kiểm');
  });
  await run(s, at('2026-12-22'), IPHONE, async (page) => { // Thứ Ba: hết
    await page.waitForSelector(row(s.daily));
    assert.equal(await chip(page, 'todo'), 1);
    assert.equal(await chip(page, 'done'), 0);
    for (const f of ['done', 'all', 'todo']) { await page.click(`[data-f="${f}"]`); assert.equal(await page.locator(row(s.weekly)).count(), 0, f); }
    assert.ok((await page.textContent('.view')).includes('1 phiếu tuần/tháng đã kiểm xong'));
    await page.screenshot({ path: path.join(SHOTS, 'd162-iphone-tue.png'), fullPage: true });
    // Quét QR máy: vào thẳng phiếu hằng ngày, không hỏi chọn phiếu tuần
    await page.evaluate(async (id) => { await (await import('./js/app.js')).openMachine(id); }, s.mac.machine_id);
    await page.waitForFunction((a) => location.hash.includes(a), s.daily.asg);
    // Trang máy vẫn xem được trạng thái phiếu tuần
    await go(page, '#/m/' + s.mac.machine_id);
    await page.waitForSelector('.asg-card');
    assert.equal(await page.locator('.asg-card').count(), 2);
  });
  await run(s, at('2026-12-28'), IPHONE, async (page) => { // Thứ Hai tuần sau
    await page.waitForSelector(row(s.weekly));
    assert.equal(await chip(page, 'todo'), 2);
  });
});

test('phiếu tuần hẹn Thứ Tư: Thứ Ba chưa hiện, Thứ Tư hiện, chưa kiểm thì còn hiện tới hết tuần; Chủ nhật vẫn kiểm được', async () => {
  const s = seeded(3);
  const has = async (page) => { await page.waitForSelector(row(s.daily)); return page.locator(row(s.weekly)).count(); };
  await run(s, at('2026-12-22'), IPHONE, async (page) => { assert.equal(await has(page), 0); assert.equal(await chip(page, 'todo'), 1); });
  await run(s, at('2026-12-23'), IPHONE, async (page) => { assert.equal(await has(page), 1); assert.equal(await page.locator(row(s.weekly) + ' .t-amber-text').count(), 0); });
  await run(s, at('2026-12-27'), IPHONE, async (page) => {
    assert.equal(await has(page), 1);
    assert.ok((await page.textContent(row(s.weekly) + ' .t-amber-text')).includes('Lịch 23/12'), 'quá ngày hẹn: chữ vàng');
    await check(page, s.weekly);
    assert.equal(await page.locator(row(s.weekly)).count(), 0);
  });
  await run(s, at('2026-12-28'), IPHONE, async (page) => { assert.equal(await has(page), 0, 'tuần mới chưa tới Thứ Tư'); });
});

test('web Quản trị: Mẫu đặt Ngày kiểm trong tuần; ô chỉ hiện khi biểu theo tuần; lưu không lên phiên bản', async () => {
  const s = seeded(null);
  await run(s, at('2026-12-28'), WEB, async (page) => {
    await go(page, '#/templates/' + s.weekly.tid);
    await page.waitForSelector('#f-week_day');
    assert.equal(await page.inputValue('#f-week_day'), '1');
    assert.ok(await page.isVisible('#f-week_day'));
    await page.selectOption('#f-week_day', '5');
    await page.screenshot({ path: path.join(SHOTS, 'd162-web-template.png') });
    await page.evaluate(() => { window.__old = document.querySelector('#tp-save'); });
    await page.click('#tp-save');
    await page.waitForFunction(() => !document.contains(window.__old) && document.querySelector('#f-week_day')?.value === '5', null, { timeout: 10000 }); // lưu xong, màn vẽ lại
    const t = s.env.rows('Templates').find((x) => x.template_id === s.weekly.tid);
    assert.equal(s.env.g.tplWeekDay_(t), 5);
    assert.equal(Number(t.revision), 1);
    await go(page, '#/today');
    await page.waitForSelector(row(s.daily));
    assert.equal(await page.locator(row(s.weekly)).count(), 0, 'Thứ Hai: chưa tới Thứ Sáu');
    await go(page, '#/templates/' + s.daily.tid);
    await page.waitForSelector('#f-frequency');
    await page.waitForFunction(() => document.querySelector('#f-frequency').value === 'DAY');
    assert.equal(await page.isVisible('#f-week_day'), false);
    await page.selectOption('#f-frequency', 'WEEK');
    assert.equal(await page.isVisible('#f-week_day'), true);
  }, [OWNER_CODE, OWNER_PIN]);
});

test('web Quản trị: Giờ ca bấm "Chỉ làm 1 ca ngày", sửa giờ, Lưu → thẻ ca ghi Ca ngày; 7:10 kiểm trước giờ vào ca vẫn tính hôm nay', async () => {
  const s = seeded(null);
  await run(s, at('2026-12-28'), WEB, async (page) => {
    await go(page, '#/admin/shifts');
    await page.waitForSelector('#sf-day');
    assert.equal(await page.locator('.shift-row').count(), 3);
    await page.screenshot({ path: path.join(SHOTS, 'd162-web-shifts-3.png') });
    await page.click('#sf-day');
    assert.equal(await page.locator('.shift-row').count(), 1);
    assert.ok((await page.textContent('.shift-row')).includes('Ca ngày'));
    await page.fill('.shift-row [data-f="start"]', '07:30');
    await page.fill('.shift-row [data-f="end"]', '16:30');
    await page.screenshot({ path: path.join(SHOTS, 'd162-web-shifts-1.png') });
    await page.click('#sf-save');
    await page.waitForSelector('#ask-text');
    await page.click('.modal .btn.primary');
    await page.waitForSelector('.pin-input');
    await page.fill('.pin-input', OWNER_PIN);
    await page.click('.modal .btn.primary');
    await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 10000 });
    await go(page, '#/today');
    await page.waitForFunction(() => document.querySelector('.shift-card')?.textContent.includes('Ca ngày'), null, { timeout: 10000 });
    assert.ok((await page.textContent('.shift-head')).includes('07:30 – 16:30'));
    await page.screenshot({ path: path.join(SHOTS, 'd162-web-today.png') });
  }, [OWNER_CODE, OWNER_PIN]);
  await run(s, at('2026-12-29', '07:10'), IPHONE, async (page) => { await page.waitForSelector(row(s.daily)); await check(page, s.daily); });
  const r = s.env.rows('Runs').find((x) => x.assignment_id === s.daily.asg);
  assert.equal(String(r.work_date).slice(0, 10), '2026-12-29');
});
