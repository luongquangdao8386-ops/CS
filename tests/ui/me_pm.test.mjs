// d1.32 Checksheet – Đọc lịch bảo dưỡng M&E: báo cáo Kế hoạch – Thực hiện có thêm phần việc làm ở M&E (nhãn M&E, lọc Làm ở, phiếu ngoài
// lịch, Excel); Kiểm tra hôm nay có thẻ "M&E n"; màn kiểm có khung "Bảo dưỡng ở M&E" (chỉ để biết); M&E cũ chưa có cửa → báo rõ.
// 390×844 và 1440×900.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, linkMe, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/** Máy chủ có dữ liệu mẫu + biểu KB-01 (có lịch bảo dưỡng 2027) gán máy đầu; nối M&E giả có lịch bảo dưỡng cho máy đó + một máy khác */
function seeded(now, { meOld = false } = {}) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  owner.pin(OWNER_PIN);
  assert.equal(owner.write('template.isoSeed', { keys: ['KB-01'] }).ok, true);
  const tid = env.g.isoUuid_('KB-01');
  const macs = env.rows('Machines').filter((m) => m.active);
  const mac = macs[0], other = macs[1];
  const asg = uuid();
  assert.equal(owner.write('assignment.edit', { assignment_id: asg, machine_id: mac.machine_id, template_id: tid, start_date: '2027-01-01' }).ok, true);
  const me = linkMe(env);
  const steps = [{ no: 1, label_vi: 'Đo cách điện động cơ (≥ 1 MΩ)', label_zh: '测量电机绝缘（≥ 1 MΩ）' }, { no: 2, label_vi: 'Thay lọc dầu', label_zh: '更换油滤' }];
  const pl = (id, code, m, title, occ) => ({
    plan_id: id, plan_code: code, equipment_id: m.machine_id, equipment_code: m.machine_code, equipment_name_vi: m.name_vi, equipment_name_zh: m.name_zh,
    location_id: m.area_id, title_vi: title, title_zh: title + ' 保养', interval_type: 'DATES', interval_value: '', active: true,
    checklist: { template_id: 'cl-' + id, revision: 1, name_vi: 'Checklist', name_zh: '清单', form_code: '', steps }, occurrences: occ
  });
  me.pm = meOld ? null : (y) => (Number(y) !== 2027 ? { rev: 'x' + y, year: Number(y), today: '', plans: [] } : {
    rev: 'r1', year: 2027, today: '',
    plans: [
      pl('p1', 'KH-0001', mac, 'KB-01 · Bảo dưỡng tháng – M&E', [
        { date: '2027-01-15', status: 'OPEN', work_order_id: 'w1', work_order_code: 'BT-2701-001' },
        { date: '2027-02-15', status: 'PLANNED' }, { date: '2027-03-15', status: 'PLANNED' }, { date: '2027-04-15', status: 'PLANNED' }]),
      pl('p2', 'KH-0002', mac, 'KB-01 · Bảo dưỡng quý – M&E', [
        { date: '2027-01-08', status: 'MISSED' }, { date: '2027-01-09', status: 'DONE', extra: true, work_order_code: 'BT-2701-009', done_date: '2027-01-09', done_by_name: 'Thợ A' },
        { date: '2027-04-08', status: 'PLANNED' }]),
      pl('p3', 'KH-0003', other, 'Bảo dưỡng năm – máy khác', [{ date: '2027-06-10', status: 'PLANNED' }])
    ]
  });
  return { env, owner, tid, mac, other, asg, me };
}
async function login(page, code = OWNER_CODE, pin = OWNER_PIN) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9, .home-web, .shift-card', { timeout: 20000 });
}

test('web: Kế hoạch – Thực hiện có phần M&E (nhãn M&E, bước checklist, máy chỉ có việc M&E, phiếu ngoài lịch), lọc Làm ở, Excel', async () => {
  const NOW = '2027-01-15T09:00:00+07:00';
  const s = seeded(NOW);
  const app = await openApp({ env: s.env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/reports/pm?y=2027');
    await page.waitForSelector('.pm-report .pm-me-row');
    const txt = await page.textContent('.pm-report');
    assert.ok(txt.includes('Bảo dưỡng tháng – M&E'), txt.slice(0, 300));
    assert.ok(txt.includes('Đo cách điện động cơ'), 'bước checklist M&E');
    assert.ok(txt.includes('BT-2701-001') === false, 'mã phiếu chỉ ở chú thích ô');
    assert.ok(txt.includes(s.other.machine_code) && txt.includes('chỉ có việc làm ở M&E'), 'máy chỉ có việc M&E');
    assert.equal(await page.locator('.pm-me-row').count(), 3);
    assert.ok(await page.locator('.pm-o.pm-DUE').count() >= 1, 'đợt M&E hôm nay');
    assert.equal(await page.locator('.pm-tbl .pm-o.pm-extra').count(), 1);
    assert.ok((await page.getAttribute('.pm-tbl .pm-o.pm-extra', 'title')).includes('BT-2701-009'));
    assert.ok((await page.textContent('.pm-me-at')).includes('Phần M&E đọc từ app M&E'));
    await page.screenshot({ path: path.join(SHOTS, 'd132-web-pm-report-me.png'), fullPage: true });
    // Lọc chỉ M&E / chỉ Checksheet
    await page.selectOption('#pr-s', 'ME');
    await page.waitForSelector('#pr-s:not([hidden])');
    await page.waitForFunction(() => document.querySelectorAll('.pm-tbl tbody tr').length === 3);
    await page.selectOption('#pr-s', 'CS');
    await page.waitForFunction(() => document.querySelectorAll('.pm-me-row').length === 0 && document.querySelectorAll('.pm-tbl tbody tr').length > 0);
    await page.selectOption('#pr-s', '');
    await page.waitForSelector('.pm-me-row');
    // Đọc lại lịch M&E (refresh) — không lỗi
    const n0 = s.me.pmCalls;
    await page.click('#pr-me-refresh');
    await page.waitForFunction((n) => !document.querySelector('#pr-me-refresh[disabled]'), n0);
    await page.waitForSelector('.pm-me-row');
    assert.ok(s.me.pmCalls > n0);
    await page.click('#pr-xlsx');
    await page.waitForSelector('.modal #of-open');
    assert.ok((await page.textContent('.modal')).includes('ke-hoach-thuc-hien-bao-duong_2027.xlsx'));
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: Kiểm tra hôm nay có thẻ "M&E 2"; màn kiểm có khung Bảo dưỡng ở M&E (hôm nay, quá hạn, bước) — chỉ để biết', async () => {
  const NOW = '2027-01-15T09:00:00+07:00';
  const s = seeded(NOW);
  const app = await openApp({ env: s.env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/today');
    await page.waitForSelector('.due-item');
    // Bản việc M&E hỏi nền (vài giây) rồi vẽ lại danh sách
    await page.waitForSelector('.tag.me-tag', { timeout: 20000 });
    assert.ok((await page.textContent('.tag.me-tag')).includes('Việc M&E 2'));
    await page.screenshot({ path: path.join(SHOTS, 'd132-iphone-today-me.png') });
    await go(page, '#/check/' + s.asg);
    await page.waitForSelector('#ck-me');
    const card = await page.textContent('#ck-me');
    assert.ok(card.includes('Bảo dưỡng ở M&E'));
    assert.ok(card.includes('Hôm nay') && card.includes('BT-2701-001'), card);
    assert.ok(card.includes('Quá hạn 7 ngày') && card.includes('M&E chưa lập phiếu'), card);
    assert.equal(await page.locator('#ck-me .me-line').count(), 2);
    await page.click('#ck-me details summary');
    assert.ok((await page.textContent('#ck-me')).includes('Thay lọc dầu'));
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'd132-iphone-check-me.png'), fullPage: true });
    // Khung M&E không có ô tích: số mục đã điền của phiếu không đổi
    assert.equal(await page.locator('#ck-me input, #ck-me .opt').count(), 0);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('M&E chưa có cửa đọc (FORBIDDEN): báo cáo báo cần M&E d4.54, phần Checksheet vẫn đủ; màn kiểm không có khung M&E', async () => {
  const NOW = '2027-01-15T09:00:00+07:00';
  const s = seeded(NOW, { meOld: true });
  const app = await openApp({ env: s.env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/reports/pm?y=2027');
    await page.waitForSelector('.pm-report .pm-tbl');
    assert.ok((await page.textContent('.pm-report')).includes('d4.54'));
    assert.equal(await page.locator('.pm-me-row').count(), 0);
    assert.equal(await page.locator('#pr-s:not([hidden])').count(), 0);
    await go(page, '#/check/' + s.asg);
    await page.waitForSelector('.ck-progress');
    await page.waitForTimeout(6500);
    assert.equal(await page.locator('#ck-me').count(), 0);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
