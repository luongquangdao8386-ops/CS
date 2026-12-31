// d1.66 Phiếu kiểm: hạng mục ghi số (số đo, dòng 3 pha) lên đầu phiếu, còn lại theo sau, trong mỗi phần giữ thứ tự của mẫu.
// Chỉ đổi thứ tự trên màn kiểm: mẫu, kết quả lưu, Bảng tháng vẫn theo mẫu
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, uuid, OWNER_PIN } from '../helpers.mjs';

const NOW = '2027-01-04T09:00:00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const FIELDS = ['item_key', 'group_key', 'name_vi', 'name_zh', 'input_type', 'unit', 'std_type', 'choices_json', 'extra_json', 'std_text_vi', 'std_text_zh', 'how_vi', 'how_zh', 'required', 'photo_on_fail', 'cycle'];
const TOP = ['Dòng điện quạt (ampe kế/biến tần)', 'Áp suất âm đường ống', 'Chênh áp than hoạt tính', 'Dòng điện 3 pha'];

/** KB-10 khí thải như người dùng sửa: mục 2 đổi sang ghi số A, thêm Pa, kPa (và một mục 3 pha) ở cuối, sau cả phần bảo dưỡng */
function seeded() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  ok(owner.pin(OWNER_PIN));
  ok(owner.write('template.isoSeed', { keys: ['KB-10', 'KB-11'] }));
  const tid = env.g.isoUuid_('KB-10'), tid2 = env.g.isoUuid_('KB-11'), asg = uuid(), asg2 = uuid();
  const tpl = (t = tid) => env.rows('Templates').find((x) => x.template_id === t);
  const items = (t = tid) => env.rows('TemplateItems').filter((x) => x.template_id === t && x.revision === tpl(t).revision).sort((a, b) => a.step_no - b.step_no);
  const list = items().map((x) => Object.fromEntries(FIELDS.map((f) => [f, x[f]])));
  Object.assign(list[1], { input_type: 'NUMBER', unit: 'A', std_type: 'NONE', choices_json: null });
  list.push({ name_vi: 'Áp suất âm đường ống', name_zh: '管道负压', group_key: 'PRESS', input_type: 'NUMBER', unit: 'Pa', std_type: 'NONE' },
    { name_vi: 'Chênh áp than hoạt tính', name_zh: '活性炭压差', group_key: 'PRESS', input_type: 'NUMBER', unit: 'kPa', std_type: 'NONE' },
    { name_vi: 'Dòng điện 3 pha', name_zh: '三相电流', group_key: 'ELEC', input_type: 'THREE_PHASE', unit: 'A', std_type: 'NONE' });
  ok(owner.write('template.edit', { template_id: tid, name_vi: tpl().name_vi, frequency: 'DAY', items: list }, { expected_version: tpl().record_version }));
  const mac = env.rows('Machines').filter((m) => m.active)[0];
  ok(owner.write('assignment.edit', { assignment_id: asg, machine_id: mac.machine_id, template_id: tid }));
  ok(owner.write('assignment.edit', { assignment_id: asg2, machine_id: mac.machine_id, template_id: tid2 }));
  userClient(env, 'KT', 2, '583922');
  return { env, asg, asg2, tid, tid2, mac, order: (t) => items(t).filter((x) => !x.cycle).map((x) => x.name_vi), runs: () => env.rows('Runs').filter((x) => x.assignment_id === asg) };
}
const names = (page) => page.$$eval('.check-page .ci:not(.ci-pm) .ci-name > .vi', (x) => x.map((e) => e.textContent));
const saved = async (page, s, n) => {
  await page.waitForFunction(() => location.hash.startsWith('#/today'));
  for (let i = 0; i < 50 && !(s.runs()[0] && s.runs()[0].record_version >= n); i++) await page.waitForTimeout(200);
};

test('iPhone: ô số lên đầu phiếu, nhập liền một mạch; lưu và Bảng tháng vẫn theo thứ tự của mẫu; mở lại phiếu đúng số', async () => {
  const s = seeded();
  const app = await openApp({ env: s.env, now: NOW, viewport: { width: 390, height: 844 }, mobile: true });
  const { page } = app;
  try {
    await page.waitForSelector('#emp', { timeout: 15000 });
    await page.fill('#emp', 'KT'); await page.fill('#pin', '583922'); await page.click('#login-btn');
    await page.waitForSelector('.grid9', { timeout: 20000 });
    await go(page, '#/check/' + s.asg);
    await page.waitForSelector('.check-page');
    const tplOrder = s.order();
    assert.equal(tplOrder[1], TOP[0], 'mẫu không đổi thứ tự');
    assert.deepEqual(await names(page), [...TOP, ...tplOrder.filter((x) => !TOP.includes(x))]);
    // Không có ô nhập nào khác đang hiện xen giữa các ô số (nút ⌄ của bàn phím iPhone nhảy thẳng sang ô số kế tiếp)
    const seen = await page.$$eval('.check-page input:not([type=file]), .check-page textarea', (x) => x.filter((e) => e.offsetParent).map((e) => e.id));
    assert.deepEqual(seen, ['v-0', 'v-1', 'v-2', 'v-3-0', 'v-3-1', 'v-3-2', 'ck-note']);
    await page.click('#ck-all-ok');
    const vals = { 'v-0': '35', 'v-1': '500', 'v-2': '0,05', 'v-3-0': '35', 'v-3-1': '35', 'v-3-2': '36' };
    for (const [k, v] of Object.entries(vals)) await page.fill('#' + k, v);
    assert.equal(await page.textContent('#ck-filled'), '13/13');
    assert.equal(await page.locator('#ck-left').isVisible(), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(SHOTS, 'd166-iphone-numbers-first.png') });
    // Không đạt ở mục phía dưới: ghi chú vẫn đi với đúng mục
    await page.click('.ci:has-text("tiếng ồn, độ rung") [data-choice="NG"]');
    await page.fill('.ci:has-text("tiếng ồn, độ rung") [data-f="note"]', 'kêu to');
    await page.click('#ck-save');
    await saved(page, s, 1);
    const run = s.runs()[0];
    assert.equal(run.status, 'DONE');
    assert.deepEqual(run.results_json.map((x) => x.name_vi), tplOrder, 'kết quả lưu theo thứ tự của mẫu');
    const by = Object.fromEntries(run.results_json.map((x) => [x.name_vi, x]));
    assert.deepEqual([by[TOP[0]].value, by[TOP[1]].value, by[TOP[2]].value, by[TOP[3]].values], [35, 500, 0.05, [35, 35, 36]]);
    assert.deepEqual([by[tplOrder[0]].result, by[tplOrder[0]].note], ['FAIL', 'kêu to']);
    // Mở lại phiếu đã lưu: cùng thứ tự, đúng số; sửa một số rồi lưu
    await page.waitForTimeout(600);
    await go(page, '#/check/' + s.asg);
    await page.waitForSelector('.check-page');
    assert.deepEqual((await names(page)).slice(0, 4), TOP);
    assert.deepEqual([await page.inputValue('#v-0'), await page.inputValue('#v-1'), await page.inputValue('#v-2')], ['35', '500', '0,05']);
    await page.fill('#v-1', '480');
    await page.click('#ck-save');
    await saved(page, s, 2);
    assert.equal(s.runs()[0].results_json.find((x) => x.name_vi === TOP[1]).value, 480);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('Máy tính: Bảng tháng vẫn theo thứ tự của mẫu; biểu không có ô số (KB-11) giữ nguyên thứ tự trên phiếu', async () => {
  const s = seeded();
  const app = await openApp({ env: s.env, now: NOW, viewport: { width: 1440, height: 900 }, mobile: false });
  const { page } = app;
  try {
    await page.waitForSelector('#emp', { timeout: 15000 });
    await page.fill('#emp', 'KT'); await page.fill('#pin', '583922'); await page.click('#login-btn');
    await page.waitForSelector('.home-web, .grid9', { timeout: 20000 });
    await go(page, '#/check/' + s.asg);
    await page.waitForSelector('.check-page');
    assert.deepEqual((await names(page)).slice(0, 4), TOP, 'màn máy tính cũng ô số trước');
    await page.fill('#v-0', '35');
    await page.click('#ck-save');
    await saved(page, s, 1);
    await go(page, `#/month?m=${s.mac.machine_id}&ym=2027-01`);
    await page.waitForSelector('.mgrid tbody tr');
    await page.locator('[data-tab]', { hasText: 'khí thải' }).click();
    await page.waitForFunction((t) => (document.querySelector('.mgrid tbody')?.textContent || '').includes(t), TOP[1]);
    const rows = (await page.$$eval('.mgrid tbody tr', (x) => x.map((e) => e.textContent.replace(/\s+/g, ' ')))).join('\n');
    const at = s.order().map((n) => rows.indexOf(n));
    assert.ok(at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])), 'Bảng tháng theo mẫu: ' + at.join(','));
    await go(page, '#/check/' + s.asg2);
    await page.waitForFunction((t) => (document.querySelector('.check-page .ci-name > .vi')?.textContent || '') === t, s.order(s.tid2)[0]);
    assert.deepEqual(await names(page), s.order(s.tid2));
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
