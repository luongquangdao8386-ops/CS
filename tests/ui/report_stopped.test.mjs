// d1.59: Báo cáo → Thiết bị không còn phiếu trống của máy đã ngừng gán biểu (người dùng báo 25/12/2026: TB-0006 Máy phát điện
// vẫn ra phiếu trống tháng 12); máy đã ngừng gán mà tháng đó có lượt kiểm thì vẫn xem lại, in được
// d1.60: Bảng tháng cùng danh sách máy với Báo cáo; gán vẫn còn mà biểu đã ngừng (TB-0008) cũng là máy đã ngừng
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
      eq('TB-0008', 'Máy phát điện 3', 'A máy phát'),
      eq('TB-0014', 'Máy nén khí #1', 'Máy nén khí'), eq('TB-0099', 'Quạt chưa gán', 'Quạt')
    ]
  }));
  env.g.dbReset_();
  env.g.syncMachines_(true);
  owner.pin(OWNER_PIN);
  const tid = uuid();
  assert.equal(owner.write('template.edit', { template_id: tid, name_vi: 'Kiểm tra hằng ngày', frequency: 'DAY', items: [{ name_vi: 'Tình trạng', input_type: 'PASS_FAIL' }] }).ok, true);
  const wid = uuid();
  assert.equal(owner.write('template.edit', { template_id: wid, name_vi: 'Máy phát dự phòng chạy thử', frequency: 'WEEK', items: [{ name_vi: 'Tần số', input_type: 'NUMBER', unit: 'Hz' }] }).ok, true);
  const mac = (c) => env.rows('Machines').find((m) => m.machine_code === c).machine_id;
  const asg = {};
  for (const c of ['TB-0006', 'TB-0007', 'TB-0014']) {
    asg[c] = uuid();
    assert.equal(owner.write('assignment.edit', { assignment_id: asg[c], machine_id: mac(c), template_id: tid }).ok, true);
  }
  assert.equal(owner.write('assignment.edit', { assignment_id: uuid(), machine_id: mac('TB-0008'), template_id: wid }).ok, true);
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
  // TB-0008: gán vẫn còn, biểu đã ngừng
  const w = env.rows('Templates').find((t) => t.template_id === wid);
  assert.equal(owner.write('template.archive', { template_id: wid, active: false }, { expected_version: w.record_version }).ok, true);

  const app = await openApp({ env, now: NOW, viewport: { width: 1440, height: 900 }, mobile: false });
  const { page } = app;
  page.setDefaultTimeout(10000);
  const opts = (id = 'rp-m') => page.locator(`#${id} option`).allTextContents().then((l) => l.map((x) => x.split(' · ')[0]));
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
    assert.deepEqual(await opts(), ['TB-0014', 'TB-0006', 'TB-0007', 'TB-0008']);
    assert.equal(await page.locator('#rp-pdf').count(), 1);

    // Bảng tháng (d1.60): cùng danh sách, máy chưa gán biểu nào (TB-0099) cũng không có
    await go(page, '#/month');
    await page.waitForSelector('.mgrid');
    assert.deepEqual(await opts('mo-m'), ['TB-0014', 'TB-0007']);
    assert.equal(await page.locator('#mo-m').inputValue(), mac('TB-0014'));
    await page.screenshot({ path: path.join(SHOTS, 'd160-web-month.png') });
    await page.click('#mo-prev');
    await page.waitForFunction(() => /11\/2026/.test(document.querySelector('.month-bar .month-nav').textContent) && document.querySelector('.mgrid'));
    assert.deepEqual(await opts('mo-m'), ['TB-0014', 'TB-0006', 'TB-0007', 'TB-0008']);
    // Mở thẳng từ màn Thiết bị: đúng máy đó, báo chưa có biểu; chọn máy khác thì hết trong danh sách
    await go(page, '#/month?ym=2026-12&m=' + encodeURIComponent(mac('TB-0099')));
    await page.waitForSelector('.empty-state');
    assert.equal(await page.locator('#mo-m').inputValue(), mac('TB-0099'));
    await page.selectOption('#mo-m', mac('TB-0014'));
    await page.waitForSelector('.mgrid');
    assert.deepEqual(await opts('mo-m'), ['TB-0014', 'TB-0007']);

    // Thiết bị: biểu đã ngừng không còn ghi như đang gán
    await go(page, '#/machines');
    await page.waitForSelector('#mc-list tr[data-href]');
    const row = await page.locator('#mc-list tr[data-href]', { hasText: 'TB-0008' }).textContent();
    assert.doesNotMatch(row, /chạy thử/);
    assert.match(row, /Chưa gán/i);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
