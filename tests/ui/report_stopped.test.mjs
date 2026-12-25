// d1.59: Báo cáo → Thiết bị không còn phiếu trống của máy đã ngừng gán biểu (người dùng báo 25/12/2026: TB-0006 Máy phát điện
// vẫn ra phiếu trống tháng 12); máy đã ngừng gán mà tháng đó có lượt kiểm thì vẫn xem lại, in được
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, makeClient, linkMe, meFeed, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const eq = (code, name, cat) => ({
  equipment_id: 'eq-' + code, equipment_code: code, name_vi: name, name_zh: name, location_id: 'loc-a', status: 'RUNNING',
  category_vi: cat, category_zh: cat, model: '', qr_key: ('QR' + code.replace(/\D/g, '')).padEnd(20, 'A'), archived: false
});
const SEED = '2026-10-20T08:00:00+07:00';
const NOW = '2026-12-25T13:26:00+07:00';

test('web: máy đã ngừng gán không có lượt kiểm thì không ra phiếu trống; có lượt kiểm trong tháng thì vẫn xem lại được', async () => {
  const env = freshServer({ now: SEED });
  let owner = ownerClient(env);
  linkMe(env, meFeed({
    equipment: [
      eq('TB-0006', 'Máy phát điện', 'A máy phát'), eq('TB-0007', 'Máy phát điện 2', 'A máy phát'),
      eq('TB-0014', 'Máy nén khí #1', 'Máy nén khí'), eq('TB-0099', 'Quạt chưa gán', 'Quạt')
    ]
  }));
  env.g.dbReset_();
  env.g.syncMachines_(true);
  owner.pin(OWNER_PIN);
  const tid = uuid();
  assert.equal(owner.write('template.edit', { template_id: tid, name_vi: 'Kiểm tra hằng ngày', frequency: 'DAY', items: [{ name_vi: 'Tình trạng', input_type: 'PASS_FAIL' }] }).ok, true);
  const mac = (c) => env.rows('Machines').find((m) => m.machine_code === c).machine_id;
  const asg = {};
  for (const c of ['TB-0006', 'TB-0007', 'TB-0014']) {
    asg[c] = uuid();
    assert.equal(owner.write('assignment.edit', { assignment_id: asg[c], machine_id: mac(c), template_id: tid }).ok, true);
  }
  env.clock.advance(Date.parse(NOW) - Date.parse(SEED));
  owner = makeClient(env);
  assert.equal(owner.login(OWNER_CODE, OWNER_PIN).ok, true);
  // TB-0007 đã kiểm một lần rồi mới ngừng gán; TB-0006 ngừng gán khi chưa kiểm lần nào
  const key = env.rows('TemplateItems').find((x) => x.template_id === tid).item_key;
  const run = owner.write('check.submit', { run_id: uuid(), assignment_id: asg['TB-0007'], template_revision: 1, work_date: '2026-12-25', results: [{ item_key: key, pass: true }] });
  assert.equal(run.ok, true, JSON.stringify(run));
  for (const c of ['TB-0006', 'TB-0007']) {
    const a = env.rows('Assignments').find((x) => x.assignment_id === asg[c]);
    const r = owner.write('assignment.edit', { assignment_id: a.assignment_id, machine_id: a.machine_id, template_id: a.template_id, active: false }, { expected_version: a.record_version });
    assert.equal(r.ok, true, JSON.stringify(r));
  }

  const app = await openApp({ env, now: NOW, viewport: { width: 1440, height: 900 }, mobile: false });
  const { page } = app;
  const opts = () => page.locator('#rp-m option').allTextContents().then((l) => l.map((x) => x.split(' · ')[0]));
  try {
    await page.waitForSelector('#emp', { timeout: 15000 });
    await page.fill('#emp', OWNER_CODE);
    await page.fill('#pin', OWNER_PIN);
    await page.click('#login-btn');
    await page.waitForSelector('.grid9', { timeout: 20000 });

    // Mở Báo cáo: máy đang dùng, và máy đã ngừng gán nhưng tháng này có lượt kiểm (xếp sau); không có TB-0006
    await go(page, '#/reports');
    await page.waitForSelector('.rp-paper');
    assert.deepEqual(await opts(), ['TB-0014', 'TB-0007']);
    assert.equal(await page.locator('#rp-m').inputValue(), mac('TB-0014'));

    // Máy đã ngừng gán có lượt kiểm: vẫn đủ phiếu và nút tải
    await page.selectOption('#rp-m', mac('TB-0007'));
    await page.waitForFunction(() => /TB-0007/.test((document.querySelector('.rp-paper .paper-meta') || {}).textContent || ''));
    assert.equal(await page.locator('.rp-paper .mgrid').count(), 1);
    assert.equal(await page.locator('#rp-pdf').count(), 1);

    // Mở thẳng TB-0006 (từ màn Thiết bị): báo không có biểu, không dựng phiếu trống, không có nút tải
    await go(page, '#/reports?m=' + encodeURIComponent(mac('TB-0006')));
    await page.waitForSelector('.empty-state');
    assert.match(await page.textContent('.empty-state'), /chưa có mẫu checksheet hoặc lượt kiểm/);
    assert.equal(await page.locator('#rp-m').inputValue(), mac('TB-0006'));
    assert.equal(await page.locator('.rp-paper').count(), 0);
    assert.equal(await page.locator('#rp-pdf, #rp-xlsx').count(), 0);
    await page.screenshot({ path: path.join(SHOTS, 'd159-web-report-stopped.png') });

    // Chọn máy khác thì TB-0006 hết trong danh sách
    await page.selectOption('#rp-m', mac('TB-0014'));
    await page.waitForSelector('.rp-paper');
    assert.deepEqual(await opts(), ['TB-0014', 'TB-0007']);

    // Tháng cũ hơn phần lượt kiểm giữ trên máy: máy đã ngừng gán vẫn chọn được (xếp sau) để tra lại hồ sơ
    await page.click('#rp-prev');
    await page.waitForFunction(() => /11\/2026/.test(document.querySelector('.rp-filters .month-nav').textContent) && document.querySelector('.rp-paper'));
    assert.deepEqual(await opts(), ['TB-0014', 'TB-0006', 'TB-0007']);
    assert.equal(await page.locator('#rp-pdf').count(), 1);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
