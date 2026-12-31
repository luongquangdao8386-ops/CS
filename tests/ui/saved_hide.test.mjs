// d1.61: bấm Lưu xong thì phiếu rời ngăn "Chưa kiểm" ngay, không đợi máy chủ nhận (người dùng báo 26/12/2026: phiếu vừa kiểm nằm lẫn
// với phiếu chưa kiểm). Vẫn ở lại: phiếu lưu thiếu mục bắt buộc (Kiểm dở), phiếu máy chủ không nhận (Gửi lỗi).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, addUser, uuid } from '../helpers.mjs';

const SHOTS = process.env.SHOTS || path.join(process.env.TMPDIR || '/tmp', 'cs-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const NOW = '2026-12-26T09:00:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400)); return r; };

/** Một biểu hằng ngày (2 mục bắt buộc, 1 mục không bắt buộc) gán cho 3 máy; không còn phiếu nào khác */
function seeded() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  addUser(env, 'KT', 2, '583922');
  env.rows('Assignments').forEach((a) => ok(owner.write('assignment.edit', { assignment_id: a.assignment_id, active: false }, { expected_version: a.record_version })));
  const tid = uuid();
  ok(owner.write('template.edit', { template_id: tid, name_vi: 'Biểu thử', frequency: 'DAY', items: [
    { name_vi: 'Nhiệt độ dầu', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 65 },
    { name_vi: 'Rò rỉ', input_type: 'PASS_FAIL' },
    { name_vi: 'Giờ có tải', input_type: 'NUMBER', unit: 'h', required: false }] }));
  const asgs = env.rows('Machines').filter((m) => m.active).slice(0, 3).map((m) => {
    const id = uuid();
    ok(owner.write('assignment.edit', { assignment_id: id, machine_id: m.machine_id, template_id: tid }));
    return id;
  });
  return { env, asgs };
}
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const row = (id) => `a.due-item[href="#/check/${id}"]`;
const count = async (page, f) => Number(await page.textContent(`[data-f="${f}"] b`));
const queueLen = (page) => page.evaluate(async () => (await (await import('./js/sync.js')).queueItems()).length);
async function until(page, fn, timeout = 15000) {
  const t0 = Date.now();
  while (!(await fn())) { if (Date.now() - t0 > timeout) throw new Error('until: hết giờ chờ'); await page.waitForTimeout(200); }
}
async function start(s, opts = {}) {
  const app = await openApp({ env: s.env, now: NOW, ...IPHONE, ...opts });
  const { page } = app;
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', 'KT');
  await page.fill('#pin', '583922');
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
  await go(page, '#/today');
  await page.waitForSelector(row(s.asgs[0]));
  return app;
}
/** Mở phiếu từ danh sách, điền, Lưu, đợi danh sách vẽ xong */
async function check(page, id, { partial = false } = {}) {
  await page.click(row(id));
  await page.waitForSelector('#v-0');
  await page.fill('#v-0', '60');
  if (!partial) await page.click('.ci:has-text("Rò rỉ") [data-pass="1"]');
  await page.click('#ck-save');
  await page.waitForSelector('.shift-card');
}

test('iPhone, máy chủ chậm: bấm Lưu là phiếu rời "Chưa kiểm" ngay lúc còn đang gửi; đang xem "Tất cả" thì lưu xong về "Chưa kiểm"', async () => {
  const s = seeded(), [a, b, c] = s.asgs;
  const app = await start(s, { delays: { 'sync.pushMany': 6000 } });
  const { page } = app;
  try {
    assert.equal(await count(page, 'todo'), 3);
    await check(page, a);
    assert.equal(await queueLen(page), 1, 'phiếu còn đang gửi');
    assert.equal(await page.locator(row(a)).count(), 0, 'phiếu vừa lưu còn nằm trong Chưa kiểm');
    assert.equal(await page.locator('.due-item').count(), 2);
    assert.equal(await count(page, 'todo'), 2);
    assert.equal(await count(page, 'done'), 1);
    assert.ok((await page.textContent('.ring-num')).includes('1/3'));
    await page.screenshot({ path: path.join(SHOTS, 'd161-iphone-after-save.png') });
    // Vẫn tìm lại được ở Đã kiểm, ghi rõ đang chờ gửi
    await page.click('[data-f="done"]');
    await page.waitForSelector(row(a));
    assert.ok((await page.textContent(row(a))).includes('chờ gửi'));
    // Trang chủ đếm giống màn Kiểm tra
    await go(page, '#/');
    await page.waitForSelector('.grid9');
    assert.ok((await page.textContent('.grid9')).includes('2 phiếu chưa kiểm'));
    assert.ok((await page.textContent('.home-week .day.today')).includes('còn 2'));
    // Đang xem Tất cả, mở phiếu thứ hai rồi Lưu: về Chưa kiểm, chỉ còn phiếu thứ ba
    await go(page, '#/today');
    await page.click('[data-f="all"]');
    await page.waitForFunction(() => document.querySelectorAll('.due-item').length === 3);
    await check(page, b);
    assert.ok((await page.getAttribute('[data-f="todo"]', 'class')).includes('on'));
    assert.deepEqual(await page.locator('.due-item').evaluateAll((l) => l.map((x) => x.getAttribute('href'))), ['#/check/' + c]);
    // Gửi xong: phiếu không quay lại Chưa kiểm
    await until(page, async () => !(await queueLen(page)), 30000);
    await page.waitForTimeout(800);
    assert.equal(s.env.rows('Runs').length, 2);
    assert.equal(await page.locator('.due-item').count(), 1);
    assert.equal(await count(page, 'done'), 2);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: lưu thiếu mục bắt buộc → phiếu ở lại "Chưa kiểm" cả lúc chờ gửi và sau khi gửi (Kiểm dở); bỏ trống mục không bắt buộc vẫn là xong', async () => {
  const s = seeded(), [a, b] = s.asgs;
  const app = await start(s, { delays: { 'sync.pushMany': 3000 } });
  const { page } = app;
  try {
    await check(page, a, { partial: true });
    assert.equal(await queueLen(page), 1);
    assert.match(await page.getAttribute(row(a), 'class'), /st-local/);
    await page.waitForSelector(row(a) + '.st-partial', { timeout: 20000 });
    assert.equal(await count(page, 'todo'), 3);
    // Điền nốt
    await check(page, a);
    assert.equal(await page.locator(row(a)).count(), 0);
    await check(page, b);
    assert.equal(await count(page, 'todo'), 1);
    await until(page, async () => !(await queueLen(page)), 30000);
    assert.deepEqual(s.env.rows('Runs').map((r) => r.status), ['DONE', 'DONE']);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: máy chủ không nhận phiếu → phiếu hiện lại ở "Chưa kiểm" với chữ Gửi lỗi, không mất dấu', async () => {
  const s = seeded(), [a] = s.asgs;
  const real = s.env.g.executeWrite_;
  s.env.g.executeWrite_ = (ctx, o) => {
    if ((ctx.req.payload || {}).assignment_id === a) throw s.env.g.validationError_([s.env.g.fieldError_('work_date', 'PERIOD_INVALID')]);
    return real(ctx, o);
  };
  const app = await start(s, { delays: { 'sync.pushMany': 1500 } });
  const { page } = app;
  try {
    await check(page, a);
    assert.equal(await page.locator(row(a)).count(), 0);
    await page.waitForSelector(row(a) + '.st-sendfail', { timeout: 20000 });
    assert.ok((await page.textContent(row(a))).includes('Gửi lỗi'));
    assert.equal(s.env.rows('Runs').length, 0);
  } finally { await app.close(); }
});
