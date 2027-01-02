// d1.67 Phiếu kiểm: tích Máy dừng thì ô số còn trống khóa lại, ghi B, không tính thiếu; bỏ tích (máy chạy) thì ghi số được
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, uuid, OWNER_PIN } from '../helpers.mjs';

const NOW = '2027-01-04T09:00:00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const FIELDS = ['item_key', 'group_key', 'name_vi', 'name_zh', 'input_type', 'unit', 'std_type', 'choices_json', 'extra_json', 'std_text_vi', 'std_text_zh', 'how_vi', 'how_zh', 'required', 'photo_on_fail', 'cycle'];

/** KB-10 khí thải như người dùng sửa: dòng điện quạt ghi số A, thêm chênh áp than kPa và một mục 3 pha */
function seeded() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  ok(owner.pin(OWNER_PIN));
  ok(owner.write('template.isoSeed', { keys: ['KB-10'] }));
  const tid = env.g.isoUuid_('KB-10'), asg = uuid();
  const tpl = env.rows('Templates').find((x) => x.template_id === tid);
  const list = env.rows('TemplateItems').filter((x) => x.template_id === tid && x.revision === tpl.revision).sort((a, b) => a.step_no - b.step_no).map((x) => Object.fromEntries(FIELDS.map((f) => [f, x[f]])));
  Object.assign(list[1], { input_type: 'NUMBER', unit: 'A', std_type: 'NONE', choices_json: null });
  list.push({ name_vi: 'Chênh áp than hoạt tính', name_zh: '活性炭压差', group_key: 'PRESS', input_type: 'NUMBER', unit: 'kPa', std_type: 'NONE' },
    { name_vi: 'Dòng điện 3 pha', name_zh: '三相电流', group_key: 'ELEC', input_type: 'THREE_PHASE', unit: 'A', std_type: 'NONE' });
  ok(owner.write('template.edit', { template_id: tid, name_vi: tpl.name_vi, frequency: 'DAY', items: list }, { expected_version: tpl.record_version }));
  const mac = env.rows('Machines').filter((m) => m.active)[0];
  ok(owner.write('assignment.edit', { assignment_id: asg, machine_id: mac.machine_id, template_id: tid }));
  userClient(env, 'KT', 2, '583922');
  return { env, asg, mac, run: () => env.rows('Runs').find((x) => x.assignment_id === asg) };
}
const INP = ['#v-0', '#v-1', '#v-2-0', '#v-2-1', '#v-2-2'];
const locked = (page) => Promise.all(INP.map((s) => page.isDisabled(s)));
const ALL = [true, true, true, true, true], NONE = [false, false, false, false, false];
const fan = '.ci:has-text("tiếng ồn, độ rung") ';
const pill = async (page, i) => (await page.textContent('#pill-' + i)).replace(/\s+/g, ' ').trim();
async function open(s, vp) {
  const app = await openApp({ env: s.env, now: NOW, ...vp });
  const { page } = app;
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', 'KT'); await page.fill('#pin', '583922'); await page.click('#login-btn');
  await page.waitForSelector('.home-web, .grid9', { timeout: 20000 });
  await go(page, '#/check/' + s.asg);
  await page.waitForSelector('.check-page');
  return app;
}
async function save(page, s, n) {
  await page.click('#ck-save');
  await page.waitForFunction(() => location.hash.startsWith('#/today'));
  for (let i = 0; i < 50 && !(s.run() && s.run().record_version >= n); i++) await page.waitForTimeout(200);
  await page.waitForTimeout(500);
}

test('iPhone: Máy dừng khóa ô số, đủ mục, lưu là Xong; mở lại vẫn khóa; bỏ Máy dừng thì ghi số', async () => {
  const s = seeded();
  const app = await open(s, { viewport: { width: 390, height: 844 }, mobile: true });
  const { page } = app;
  try {
    assert.deepEqual(await locked(page), NONE);
    assert.equal(await page.locator('#stp-0').isVisible(), false);
    // Bấm Máy dừng (B) đầu phiếu: mọi mục B, ô số khóa, 12/12, không còn dòng "Còn N mục"
    await page.click('#ck-all-stop');
    assert.deepEqual(await locked(page), ALL);
    assert.equal(await pill(page, 0), 'Máy dừng · 停机');
    assert.equal(await page.textContent('#ck-filled'), '12/12');
    assert.equal(await page.locator('#ck-left').isVisible(), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.evaluate(() => window.scrollTo(0, 260));
    await page.screenshot({ path: path.join(SHOTS, 'd167-iphone-stop.png') });
    // Bấm lần nữa (máy chạy): ô số mở lại, lại là chưa nhập
    await page.click('#ck-all-stop');
    assert.deepEqual(await locked(page), NONE);
    assert.equal(await pill(page, 0), 'Chưa nhập · 未填');
    await page.click('#ck-all-stop');
    await save(page, s, 1);
    let run = s.run();
    assert.deepEqual([run.status, run.filled_count, run.total_count], ['DONE', 12, 12]);
    assert.equal(run.results_json.filter((x) => x.stop && x.sym === 'B').length, 3);
    // Mở lại: vẫn khóa; máy chạy lại thì bỏ B, ghi số, lưu
    await go(page, '#/check/' + s.asg);
    await page.waitForSelector('.check-page');
    assert.deepEqual(await locked(page), ALL);
    await page.click('#ck-all-stop');
    await page.click('#ck-all-ok');
    assert.deepEqual(await locked(page), NONE);
    for (const [k, v] of [['#v-0', '35'], ['#v-1', '0,05'], ['#v-2-0', '35'], ['#v-2-1', '35'], ['#v-2-2', '36']]) await page.fill(k, v);
    await save(page, s, 2);
    run = s.run();
    assert.equal(run.status, 'DONE');
    assert.equal(run.results_json.filter((x) => x.stop).length, 0);
    assert.equal(run.results_json.find((x) => x.name_vi.startsWith('Dòng điện quạt')).value, 35);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('Máy tính: chỉ tích B một mục cũng khóa; ô đã có số giữ số; xóa số để gõ lại không bị khóa giữa chừng; Máy chạy, ghi số; Bảng tháng ghi B', async () => {
  const s = seeded();
  const app = await open(s, { viewport: { width: 1440, height: 900 }, mobile: false });
  const { page } = app;
  try {
    await page.fill('#v-0', '35');
    await page.click(fan + '[data-choice="STOP"]');
    assert.deepEqual(await locked(page), [false, true, true, true, true], 'ô đã có số không mất');
    assert.equal(await page.inputValue('#v-0'), '35');
    // Xóa hết số rồi gõ số khác
    await page.fill('#v-0', '');
    assert.equal(await page.isDisabled('#v-0'), false);
    await page.type('#v-0', '36');
    assert.equal(await page.inputValue('#v-0'), '36');
    await page.fill('#v-0', '');
    await page.focus('#ck-note');
    assert.equal(await page.isDisabled('#v-0'), true, 'rời ô trống thì khóa');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(SHOTS, 'd167-web-stop.png') });
    // Biểu chung: một bơm dự phòng dừng, máy vẫn chạy
    await page.click('[data-run="0"]');
    assert.deepEqual(await locked(page), NONE);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'v-0');
    await page.keyboard.type('41');
    // Gõ dở rồi vẽ lại màn: nháp giữ số và trạng thái mở
    await page.waitForTimeout(600);
    await page.reload();
    await page.waitForSelector('.check-page', { timeout: 20000 });
    assert.deepEqual([await page.inputValue('#v-0'), await page.isDisabled('#v-1')], ['41', false]);
    // Bỏ B rồi tích lại: khóa lại các ô còn trống
    await page.click(fan + '[data-choice="STOP"]');
    await page.click(fan + '[data-choice="STOP"]');
    assert.deepEqual(await locked(page), [false, true, true, true, true]);
    await page.click('#ck-all-ok');
    await save(page, s, 1);
    const run = s.run();
    assert.deepEqual([run.status, run.filled_count], ['DONE', 12]);
    assert.deepEqual(run.results_json.filter((x) => x.stop).map((x) => x.name_vi), ['Chênh áp than hoạt tính', 'Dòng điện 3 pha']);
    await go(page, `#/month?m=${s.mac.machine_id}&ym=2027-01`);
    await page.waitForSelector('.mgrid tbody tr');
    await page.locator('[data-tab]', { hasText: 'khí thải' }).click();
    await page.waitForFunction(() => (document.querySelector('.mgrid tbody')?.textContent || '').includes('Chênh áp than'));
    const cells = await page.locator('.mgrid tbody tr', { hasText: 'Chênh áp than' }).locator('td').allTextContents();
    assert.ok(cells.includes('B'), cells.join('|'));
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
