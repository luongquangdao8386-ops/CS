// d1.21: lưu phiếu trên iPhone khi mất mạng, trong lúc đó kỳ này đã được kiểm từ máy tính (lượt khác) → máy chủ từ chối (RUN_EXISTS).
// Trước đây Hôm nay hiện mãi "Đã lưu trên máy, chờ gửi". Nay: Hôm nay theo lượt máy chủ + nhắc đỏ "không gửi được";
// mở phiếu thấy bản máy chủ + lỗi; bấm Lưu lại → bản cũ bị thay, gửi được, hết nhắc.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, addUser, makeClient, linkMe, uuid } from '../helpers.mjs';

const NOW = '2026-10-28T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };

function seeded() {
  const env = freshServer({ now: NOW });
  ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  addUser(env, 'KT', 2, '583922');
  const tpl = env.rows('Templates').find((t) => t.frequency === 'DAY');
  const asg = env.rows('Assignments').find((a) => a.template_id === tpl.template_id);
  return { env, asg, items: env.rows('TemplateItems').filter((x) => x.template_id === tpl.template_id) };
}
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
async function fill(page, v) {
  await page.waitForSelector('.ci');
  const n = await page.locator('.ci-inp').count();
  for (let i = 0; i < n; i++) await page.locator('.ci-inp').nth(i).fill(v);
  const groups = page.locator('.ci-opts');
  for (let i = 0; i < await groups.count(); i++) {
    const o = groups.nth(i).locator('.opt').first();
    if (!/\bon\b/.test(await o.getAttribute('class'))) await o.click();
  }
  for (const ci of await page.locator('.ci.st-fail').all()) await ci.locator('.ci-note textarea').fill('ghi chú');
}
async function until(page, fn, timeout = 15000) {
  const t0 = Date.now();
  for (;;) {
    if (await page.evaluate(fn)) return;
    if (Date.now() - t0 > timeout) throw new Error('until: hết giờ chờ');
    await page.waitForTimeout(200);
  }
}
const queue = (page) => page.evaluate(async () => (await import('./js/sync.js')).queueItems().then((l) => l.map((o) => [o.action, o.state, o.last_code])));

test('iPhone: bản lưu trên máy bị từ chối vì kỳ đã kiểm từ máy tính → Hôm nay không còn "Đã lưu trên máy"; Lưu lại trên phiếu thay bản cũ', async () => {
  const { env, asg, items } = seeded();
  const app = await openApp({ env, now: NOW, ...IPHONE });
  try {
    const { page } = app;
    await page.waitForSelector('#emp', { timeout: 15000 });
    await page.fill('#emp', 'KT');
    await page.fill('#pin', '583922');
    await page.click('#login-btn');
    await page.waitForSelector('.grid9', { timeout: 20000 });
    const row = `a.due-item[href^="#/check/${asg.assignment_id}"]`;

    // iPhone mất mạng: lưu phiếu → chờ gửi
    await go(page, '#/check/' + asg.assignment_id);
    await page.waitForSelector('.ci');
    await app.offline(true);
    await fill(page, '20');
    await page.click('#ck-save');
    await page.waitForFunction(() => location.hash.startsWith('#/today'));
    await page.waitForSelector('.shift-card');
    await page.click('[data-f="all"]'); // phiếu vừa lưu đã rời "Chưa kiểm" (d1.61)
    await page.waitForSelector(row);
    assert.match(await page.getAttribute(row, 'class'), /st-local/);

    // Cùng người kiểm kiểm kỳ này từ máy tính (lượt khác)
    const pc = makeClient(env);
    assert.equal(pc.login('KT', '583922').ok, true);
    const res = items.filter((x) => x.input_type !== 'CHOICE').map((x) => (x.input_type === 'NUMBER' ? { item_key: x.item_key, value: 30 } : { item_key: x.item_key, pass: true }));
    const r = pc.write('check.submit', { run_id: uuid(), assignment_id: asg.assignment_id, template_revision: 1, work_date: '2026-10-28', results: res });
    assert.equal(r.ok, true, JSON.stringify(r));

    // Có mạng lại: máy chủ từ chối bản trên iPhone
    await app.offline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await until(page, async () => (await import('./js/sync.js')).queueItems().then((l) => l.some((o) => o.state === 'REJECTED')));
    await go(page, '#/history');
    await go(page, '#/today');
    await page.waitForFunction((sel) => { const a = document.querySelector(sel); return a && !/st-local/.test(a.className); }, row, { timeout: 15000 });
    const txt = await page.textContent(row);
    assert.ok(!txt.includes('Đã lưu trên máy'), txt);
    assert.ok(txt.includes('không gửi được'), txt);
    await page.screenshot({ path: path.join(SHOTS, 'stuck-today.png') });

    // Mở phiếu: bản máy chủ (30) + lỗi; Lưu lại → thay bản cũ
    await page.click(row);
    await page.waitForSelector('#ck-stuck');
    assert.equal(await page.locator('.ci-inp').first().inputValue(), '30');
    assert.ok((await page.textContent('#ck-stuck')).includes('Nháp chờ gửi'));
    await fill(page, '22');
    await page.click('#ck-save');
    await page.waitForFunction(() => location.hash.startsWith('#/today'));
    await until(page, async () => (await import('./js/sync.js')).queueItems().then((l) => !l.length));
    const runs = env.rows('Runs').filter((x) => x.assignment_id === asg.assignment_id);
    assert.equal(runs.length, 1);
    assert.equal(runs[0].record_version, 2);
    assert.ok(runs[0].results_json.filter((x) => x.input_type === 'NUMBER').every((x) => x.value === 22));
    const st = await page.evaluate(async (id) => (await (await import('./js/data.js')).dueList()).find((d) => d.asg.assignment_id === id).state, asg.assignment_id);
    assert.ok(!st.draft && st.key !== 'LOCAL' && st.key !== 'SENDFAIL', JSON.stringify(st));
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: biểu hằng tuần kiểm Thứ Hai → Thứ Tư vẫn Đạt cả tuần nhưng không hiện ở Kiểm tra hôm nay nữa (d1.62), có dòng báo', async () => {
  const env = freshServer({ now: '2026-12-07T09:00:00+07:00' });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  addUser(env, 'KT', 2, '583922');
  const tid = uuid();
  const r = owner.write('template.edit', { template_id: tid, name_vi: 'Máy phát điện – chạy thử', frequency: 'WEEK', items: [{ name_vi: 'Điện áp', input_type: 'NUMBER', unit: 'V', std_type: 'MAX', std_max: 500 }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  const mac = env.rows('Machines')[0];
  const aid = uuid();
  assert.equal(owner.write('assignment.edit', { assignment_id: aid, machine_id: mac.machine_id, template_id: tid }).ok, true);
  assert.equal(owner.write('check.submit', { run_id: uuid(), assignment_id: aid, template_revision: 1, work_date: '2026-12-07', results: [{ item_key: r.data.items[0].item_key, value: 400 }] }).ok, true);
  const now = '2026-12-09T07:41:00+07:00';
  env.clock.offset = Date.parse(now) - Date.now();
  env.g.dbReset_();
  const app = await openApp({ env, now, ...IPHONE });
  try {
    const { page } = app;
    await page.waitForSelector('#emp', { timeout: 15000 });
    await page.fill('#emp', 'KT');
    await page.fill('#pin', '583922');
    await page.click('#login-btn');
    await page.waitForSelector('.grid9', { timeout: 20000 });
    await go(page, '#/today');
    const row = `a.due-item[href^="#/check/${aid}"]`;
    const st = await page.evaluate(async (id) => (await (await import('./js/data.js')).dueList()).find((d) => d.asg.assignment_id === id).state.key, aid);
    assert.equal(st, 'DONE');
    await page.click('[data-f="done"]');
    await page.waitForSelector('[data-f="done"].on');
    assert.equal(await page.locator(row).count(), 0);
    await page.click('[data-f="todo"]');
    await page.waitForFunction(() => document.querySelector('#view').textContent.includes('1 phiếu tuần/tháng đã kiểm xong kỳ này'), null, { timeout: 8000 });
    assert.equal(await page.locator(row).count(), 0);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
