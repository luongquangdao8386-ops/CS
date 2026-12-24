// d1.57 Phiếu kiểm: nút "Tất cả ✓" / "Máy dừng (B)" bấm lần nữa là bỏ tích; rời phiếu mà chưa Lưu thì bỏ phần đã tích, đã gõ, đã chụp.
// Vẫn giữ khi chưa rời phiếu: xoay máy, app bị tải lại, hết phiên phải đăng nhập lại
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, uuid, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-21T09:00:00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const CH = [
  { code: 'OK', sym: '✓', vi: 'Đạt', zh: '正常', result: 'OK' }, { code: 'NG', sym: '✗', vi: 'Không đạt', zh: '异常', result: 'FAIL' },
  { code: 'STOP', sym: 'B', vi: 'Máy dừng', zh: '停机', result: 'OK' }];

/** Biểu 5 mục: 3 mục ký hiệu, 1 mục Đạt/Không đạt, 1 số đo */
function seeded() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  ok(owner.pin(OWNER_PIN));
  const mac = env.rows('Machines').filter((m) => m.active)[0], tid = uuid(), asg = uuid();
  ok(owner.write('template.edit', { template_id: tid, name_vi: 'Biểu thử', frequency: 'DAY', items: [
    ...['Màn hình', 'Tiếng ồn', 'Rò rỉ'].map((name_vi) => ({ name_vi, input_type: 'CHOICE', choices_json: CH })),
    { name_vi: 'Vệ sinh', input_type: 'PASS_FAIL' },
    { name_vi: 'Áp suất', input_type: 'NUMBER', unit: 'bar', std_type: 'MIN', std_min: 5 }] }));
  ok(owner.write('assignment.edit', { assignment_id: asg, machine_id: mac.machine_id, template_id: tid }));
  userClient(env, 'KT', 2, '583922');
  return { env, asg, runs: () => env.rows('Runs').filter((x) => x.assignment_id === asg) };
}
async function login(page) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', 'KT');
  await page.fill('#pin', '583922');
  await page.click('#login-btn');
  await page.waitForSelector('.grid9, .home-web', { timeout: 20000 });
  await page.waitForTimeout(400);
}
const run = async (fn) => {
  const s = seeded();
  const app = await openApp({ env: s.env, now: NOW, viewport: { width: 390, height: 844 }, mobile: true });
  try { await login(app.page); await fn(s, app.page, app); assert.deepEqual(app.consoleErrors, []); } finally { await app.close(); }
};
const open = async (page, asg) => { await go(page, '#/check/' + asg); await page.waitForSelector('.check-page'); };
const leave = async (page) => { await go(page, '#/today'); await page.waitForSelector('.shift-card'); };
/** Ký hiệu / Đạt đang chọn của từng mục ('' = trống), số đo ở cuối */
const state = (page) => page.evaluate(() => [0, 1, 2, 3].map((i) => { const b = document.querySelector(`#ci-${i} .opt.on`); return b ? b.dataset.choice || 'P' + b.dataset.pass : ''; }).concat(document.querySelector('#v-4').value));
const toastIs = (page, t) => page.waitForFunction((x) => (document.querySelector('#toast')?.textContent || '').includes(x), t, { timeout: 5000 });
const isOn = async (page, sel) => { const b = page.locator(sel); const on = (await b.getAttribute('class')).split(' ').includes('on'); assert.equal(await b.getAttribute('aria-pressed'), String(on)); return on; };
const EMPTY = ['', '', '', '', ''];

test('Tất cả ✓ và Máy dừng (B): lần 1 điền mục trống, lần 2 bỏ tích; mục chọn khác, số đo, ghi chú giữ nguyên', () => run(async (s, page) => {
  await open(page, s.asg);
  assert.equal(await isOn(page, '#ck-all-ok'), false);
  await page.click('#ck-all-ok');
  await toastIs(page, 'Đã điền 4 mục');
  assert.deepEqual(await state(page), ['OK', 'OK', 'OK', 'P1', '']);
  assert.equal(await isOn(page, '#ck-all-ok'), true);
  assert.equal(await isOn(page, '#ck-all-stop'), false);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, 'd157-iphone-all-ok-on.png') });
  await page.click('#ck-all-ok');
  await toastIs(page, 'Đã bỏ tích 4 mục');
  assert.deepEqual(await state(page), EMPTY);
  assert.equal(await isOn(page, '#ck-all-ok'), false);
  assert.ok((await page.textContent('#ck-filled')).startsWith('0/'));
  // Máy dừng (B): chỉ mục có lựa chọn B
  await page.click('#ck-all-stop');
  assert.deepEqual(await state(page), ['STOP', 'STOP', 'STOP', '', '']);
  assert.equal(await isOn(page, '#ck-all-stop'), true);
  await page.click('#ck-all-stop');
  assert.deepEqual(await state(page), EMPTY);
  // Có mục ✗ kèm ghi chú và số đo: bỏ tích chỉ bỏ các ô ✓
  await page.click('#ci-1 [data-choice="NG"]');
  await page.fill('#n-1', 'ồn to');
  await page.fill('#v-4', '6,5');
  await page.click('#ck-all-ok');
  assert.deepEqual(await state(page), ['OK', 'NG', 'OK', 'P1', '6,5']);
  await page.click('#ck-all-ok');
  await toastIs(page, 'Đã bỏ tích 3 mục');
  assert.deepEqual(await state(page), ['', 'NG', '', '', '6,5']);
  assert.equal(await page.inputValue('#n-1'), 'ồn to');
  // Bỏ tay một mục thì nút tắt sáng, bấm lại là điền tiếp mục trống
  await page.click('#ck-all-ok');
  await page.click('#ci-0 [data-choice="OK"]');
  assert.equal(await isOn(page, '#ck-all-ok'), false);
  await page.click('#ck-all-ok');
  await toastIs(page, 'Đã điền 1 mục');
  // Lưu ghi đúng như trên màn
  await page.click('#ck-save');
  await page.waitForFunction(() => location.hash.startsWith('#/today'));
  for (let i = 0; i < 40 && !s.runs().length; i++) await page.waitForTimeout(200);
  assert.deepEqual(s.runs()[0].results_json.map((x) => x.choice ?? x.pass ?? x.value), ['OK', 'NG', 'OK', true, 6.5]);
}));

test('Rời phiếu chưa Lưu rồi vào lại: phiếu trống như chưa ghi (tích, số đo vừa gõ, ghi chú, ảnh)', () => run(async (s, page) => {
  await open(page, s.asg);
  await page.click('#ck-all-ok');
  await page.click('#ci-1 [data-choice="NG"]');
  await page.fill('#n-1', 'ồn to');
  const jpg = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 80; c.height = 60; c.getContext('2d').fillRect(0, 0, 40, 40); return c.toDataURL('image/jpeg').split(',')[1]; });
  await page.locator('input[data-photo="1"]').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') });
  await page.waitForFunction(() => /1/.test(document.querySelector('#pc-1').textContent));
  await page.fill('#v-4', '6'); // rời ngay, bộ hẹn ghi nháp còn đang chờ
  await leave(page);
  await page.waitForTimeout(700);
  await open(page, s.asg);
  assert.deepEqual(await state(page), EMPTY);
  assert.equal(await page.inputValue('#n-1'), '');
  assert.equal(await page.textContent('#pc-1'), '');
  // Nút ‹ và nút lùi của máy cũng vậy
  await page.click('#ck-all-ok');
  await page.goBack();
  await page.waitForSelector('.shift-card');
  await open(page, s.asg);
  assert.deepEqual(await state(page), EMPTY);
  assert.equal(await page.evaluate(async () => (await (await import('./js/sync.js')).queueItems()).length), 0);
  assert.equal(s.runs().length, 0);
}));

test('Sửa phiếu đã lưu rồi rời ra không Lưu: vào lại thấy đúng bản đã lưu', () => run(async (s, page) => {
  await open(page, s.asg);
  await page.click('#ck-all-ok');
  await page.fill('#v-4', '6');
  await page.click('#ck-save');
  await page.waitForFunction(() => location.hash.startsWith('#/today'));
  for (let i = 0; i < 40 && !s.runs().length; i++) await page.waitForTimeout(200);
  await page.waitForTimeout(500);
  await open(page, s.asg);
  assert.equal(await isOn(page, '#ck-all-ok'), true);
  await page.click('#ck-all-ok');
  await page.fill('#v-4', '9');
  assert.deepEqual(await state(page), ['', '', '', '', '9']);
  await leave(page);
  await open(page, s.asg);
  assert.deepEqual(await state(page), ['OK', 'OK', 'OK', 'P1', '6']);
  assert.equal(s.runs()[0].record_version, 1);
}));

test('Chưa rời phiếu thì không mất: xoay máy, app bị tải lại, hết phiên đăng nhập lại; nháp cũ của bản trước không hiện lại', () => run(async (s, page) => {
  const want = ['OK', 'OK', 'OK', 'P1', '7'];
  // Nháp để lại từ bản trước (không có giờ ghi) và nháp quá 12 giờ: bỏ
  const put = (saved) => page.evaluate(async ([asg, at]) => {
    const { saveFormDraft } = await import('./js/form.js');
    const { templateItems, byId } = await import('./js/data.js');
    const it = (await templateItems((await byId('ASSIGNMENT', asg)).template_id))[0];
    await saveFormDraft('check:' + asg + '|2026-12-21', { vals: { [it.item_key]: { choice: 'NG', note: 'cũ' } }, note: '', ...(at ? { saved: at } : {}) });
  }, [s.asg, saved]);
  await put(0);
  await open(page, s.asg);
  assert.deepEqual(await state(page), EMPTY);
  await leave(page);
  await put(Date.parse(NOW) - 13 * 3600000);
  await open(page, s.asg);
  assert.deepEqual(await state(page), EMPTY);
  // Xoay máy
  await page.click('#ck-all-ok');
  await page.fill('#v-4', '7');
  await page.waitForTimeout(600);
  await page.evaluate(() => document.activeElement.blur());
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.waitForTimeout(600);
  assert.deepEqual(await state(page), want);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  // App bị tải lại ngay trên phiếu
  await page.reload();
  await page.waitForSelector('.check-page', { timeout: 20000 });
  assert.deepEqual(await state(page), want);
  // Hết phiên lúc đang ghi: đăng nhập lại, mở phiếu thấy còn
  await page.evaluate(async () => { const { app } = await import('./js/app.js'); await app.onSessionError({ code: 'SESSION_EXPIRED' }); });
  await login(page);
  await open(page, s.asg);
  assert.deepEqual(await state(page), want);
  // Rời ra thật thì bỏ
  await leave(page);
  await open(page, s.asg);
  assert.deepEqual(await state(page), EMPTY);
}));
