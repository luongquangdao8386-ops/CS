// d1.25 Checksheet – Bảo dưỡng trong biểu: phiếu ngày có lịch KH hiện "Bảo dưỡng hôm nay" (không bắt buộc, không bị "Tất cả ✓"),
// quá hạn hiện tiếp ngày sau; người bảo dưỡng ghi thêm vào phiếu người kiểm; Bảng tháng phần B; Mẫu: lịch bảo dưỡng;
// báo cáo Kế hoạch – Thực hiện. 390×844 và 1440×900.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, addUser, makeClient, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };

/** Máy chủ có dữ liệu mẫu + biểu KB-01 (có phần bảo dưỡng, lịch KH 2027) gán cho một máy */
function seeded(now) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  owner.pin(OWNER_PIN);
  const r = owner.write('template.isoSeed', { keys: ['KB-01'] });
  assert.equal(r.ok, true, JSON.stringify(r));
  const tid = env.g.isoUuid_('KB-01');
  const mac = env.rows('Machines').filter((m) => m.active)[0];
  const asg = uuid();
  const a = owner.write('assignment.edit', { assignment_id: asg, machine_id: mac.machine_id, template_id: tid, start_date: '2027-01-01' });
  assert.equal(a.ok, true, JSON.stringify(a));
  const items = env.rows('TemplateItems').filter((x) => x.template_id === tid).sort((x, y) => x.step_no - y.step_no);
  return { env, owner, tid, mac, asg, items, daily: items.filter((x) => !x.cycle), pm: items.filter((x) => x.cycle) };
}
async function login(page, code = OWNER_CODE, pin = OWNER_PIN) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9, .home-web, .shift-card', { timeout: 20000 });
}
async function until(fn, timeout = 15000) {
  const t0 = Date.now();
  for (;;) {
    if (fn()) return;
    if (Date.now() - t0 > timeout) throw new Error('until: hết giờ chờ');
    await new Promise((r) => setTimeout(r, 200));
  }
}

test('iPhone thứ Sáu 08/01/2027: Hôm nay có thẻ Bảo dưỡng; phiếu có phần "Bảo dưỡng hôm nay" (không bắt buộc, Tất cả ✓ không điền); làm 1 việc → hôm sau việc còn lại "quá hạn 1 ngày"', async () => {
  const NOW = '2027-01-08T09:00:00+07:00';
  const s = seeded(NOW);
  const { env } = s;
  const plan = env.g.pmPlan_(env.rows('Templates').find((t) => t.template_id === s.tid));
  const dueToday = s.pm.filter((it) => (plan[it.item_key] || []).some((d) => d <= '2027-01-08'));
  assert.ok(dueToday.length >= 2, 'KB-01 có ít nhất 2 việc tuần ngày 08/01');
  const app = await openApp({ env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/today');
    const row = `a.due-item[href="#/check/${s.asg}"]`;
    await page.waitForSelector(row);
    assert.ok((await page.textContent(row)).includes(`Bảo dưỡng ${dueToday.length}`), await page.textContent(row));
    assert.ok((await page.textContent(row)).includes('10 mục'), 'số mục chỉ tính phần hằng ngày');
    await page.click(row);
    await page.waitForSelector('#ck-pm');
    assert.equal(await page.locator('.ci').count(), 10 + dueToday.length);
    assert.equal(await page.locator('#ck-pm .ci-pm').count(), dueToday.length);
    const pmTxt = await page.textContent('#ck-pm');
    assert.ok(pmTxt.includes('Bảo dưỡng hôm nay') && pmTxt.includes('KH 08/01') && pmTxt.includes('Tuần'), pmTxt);
    assert.ok(!pmTxt.includes('Không bắt buộc'), 'việc bảo dưỡng không gắn thẻ Không bắt buộc');
    assert.equal(await page.locator('#ck-pm [data-choice="STOP"]').count(), 0, 'bảo dưỡng không có B');
    await page.click('#ck-all-ok');
    await page.waitForFunction(() => /Đã điền 10 mục/.test(document.querySelector('#toast')?.textContent || ''));
    assert.equal(await page.locator('#ck-pm .opt.on').count(), 0, 'Tất cả ✓ không điền việc bảo dưỡng');
    assert.ok((await page.textContent('#ck-filled')).includes('10/10'));
    await page.locator('#ck-pm .ci-pm').first().locator('[data-choice="CLEAN"]').click();
    assert.ok((await page.textContent('#ck-pm-n')).includes(`1/${dueToday.length}`));
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'd125-iphone-check-pm.png'), fullPage: true });
    await page.click('#ck-save');
    await until(() => env.rows('Runs').length === 1);
    const run = env.rows('Runs')[0];
    assert.equal(run.status, 'DONE');
    const pj = typeof run.pm_json === 'string' ? JSON.parse(run.pm_json) : run.pm_json;
    assert.deepEqual(pj.map((x) => [x.k, x.s]), [[dueToday[0].item_key, '○']]);
    // Hôm nay: đã Lưu mà còn việc bảo dưỡng → rời "Chưa kiểm" sang ngăn "Còn bảo dưỡng" (d1.61)
    await page.waitForSelector('[data-f="pm"]');
    assert.equal(await page.locator(row).count(), 0);
    assert.ok((await page.textContent('.view')).includes('1 phiếu đã kiểm nhưng còn việc bảo dưỡng'));
    await page.screenshot({ path: path.join(SHOTS, 'd161-iphone-pm-left.png') });
    await page.click('[data-f="pm"]');
    await page.waitForSelector(row);
    await page.waitForFunction((sel) => /Bảo dưỡng 1\b|Bảo dưỡng \d/.test(document.querySelector(sel)?.textContent || ''), row, { timeout: 15000 });
  } finally { await app.close(); }
  // Hôm sau (Thứ Bảy 09/01): việc chưa làm hiện "Quá hạn 1 ngày", việc đã làm không hiện
  setNow(env, '2027-01-09T09:00:00+07:00');
  const app2 = await openApp({ env, now: '2027-01-09T09:00:00+07:00', ...IPHONE });
  try {
    const { page: p2 } = app2;
    await login(p2);
    await go(p2, '#/check/' + s.asg);
    await p2.waitForSelector('#ck-pm');
    assert.equal(await p2.locator('#ck-pm .ci-pm').count(), dueToday.length - 1);
    const t = await p2.textContent('#ck-pm');
    assert.ok(t.includes('Quá hạn 1 ngày') && t.includes('Bảo dưỡng ngày') === false, t);
    assert.ok(!t.includes(dueToday[0].name_vi), 'việc đã làm hôm qua không hiện');
    assert.deepEqual(app2.consoleErrors, []);
  } finally { await app2.close(); }
});

test('web: người bảo dưỡng (cấp 2) mở phiếu người kiểm đã lưu → mục hằng ngày chỉ xem, ghi thêm việc bảo dưỡng; Bảng tháng phần B có ký hiệu + Người bảo dưỡng', async () => {
  const NOW = '2027-01-08T15:00:00+07:00';
  const s = seeded(NOW);
  const { env, owner } = s;
  const runId = uuid();
  const r = owner.write('check.submit', { run_id: runId, assignment_id: s.asg, template_revision: 1, work_date: '2027-01-08', results: s.daily.map((it) => ({ item_key: it.item_key, choice: 'OK' })) });
  assert.equal(r.ok, true, JSON.stringify(r));
  const bdId = addUser(env, 'BD', 2, '274615');
  makeClient(env);
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page, 'BD', '274615');
    await go(page, '#/check/' + s.asg);
    await page.waitForSelector('#ck-pm');
    assert.ok((await page.textContent('.check-page')).includes('điền được mục còn trống'));
    assert.equal(await page.locator('#ci-0 .opt[disabled]').count(), 6, 'mục người kiểm đã ghi: chỉ xem');
    assert.equal(await page.locator('#ck-note[disabled]').count(), 1);
    assert.equal(await page.locator('#ck-all-ok').count(), 0, 'không còn mục hằng ngày trống');
    const first = page.locator('#ck-pm .ci-pm').first();
    await first.locator('[data-choice="REPL"]').click();
    await page.waitForSelector('#ck-pm .ci-pm .opt.on');
    await page.screenshot({ path: path.join(SHOTS, 'd125-web-check-maintainer.png'), fullPage: true });
    await page.click('#ck-save');
    await until(() => (env.rows('Runs')[0].results_json || []).some((x) => x.by === bdId));
    const run = env.rows('Runs')[0];
    assert.equal(run.results_json.filter((x) => x.by === bdId).length, 1);
    assert.equal(run.results_json.find((x) => x.item_key === s.daily[0].item_key).by, undefined);
    // Bảng tháng: phần B bảo dưỡng định kỳ, ô ●, hàng Người bảo dưỡng ghi BD
    await page.waitForFunction(() => location.hash.startsWith('#/today'), null, { timeout: 15000 }).catch(() => {});
    await go(page, `#/month?m=${encodeURIComponent(s.mac.machine_id)}&ym=2027-01`);
    await page.waitForSelector('.mgrid');
    const tab = page.locator(`[data-tab^="${s.tid}|"]`);
    if (await tab.count()) { await tab.click(); await page.waitForSelector(`[data-tab^="${s.tid}|"].on`); }
    await page.waitForFunction(() => document.querySelector('.mgrid .grid-sec'), null, { timeout: 15000 });
    assert.ok((await page.textContent('.mgrid .grid-sec')).includes('Bảo dưỡng định kỳ'));
    assert.equal(await page.locator('.mgrid tr.pm-row').count(), s.pm.length);
    const b1 = await page.locator('.mgrid tr.pm-row').first().locator('td.gc').allTextContents();
    assert.equal(b1[7], '●', 'ngày 08');
    assert.ok(await page.locator('.mgrid tr.pm-row').first().locator('td.gc-pm-off').count() > 10, 'ngày không có KH: xám');
    const maint = page.locator('.mgrid tr.gc-foot', { hasText: 'Người bảo dưỡng' });
    assert.equal((await maint.locator('td.gc').allTextContents())[7], 'BD');
    await page.screenshot({ path: path.join(SHOTS, 'd125-web-month-pm.png') });
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('web: Mẫu KB-01 có Lịch bảo dưỡng (sửa lịch, không lên phiên bản); báo cáo Kế hoạch – Thực hiện năm 2027 + Excel; mẫu cũ thiếu phần bảo dưỡng → Thêm phần bảo dưỡng (PIN)', async () => {
  const NOW = '2027-01-20T09:00:00+07:00';
  const s = seeded('2027-01-08T09:00:00+07:00');
  const { env, owner } = s;
  const w = s.pm[0];
  assert.equal(owner.write('check.submit', { run_id: uuid(), assignment_id: s.asg, template_revision: 1, work_date: '2027-01-08', results: [{ item_key: w.item_key, choice: 'OK' }] }).ok, true);
  setNow(env, NOW);
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    // Báo cáo Kế hoạch – Thực hiện
    await go(page, '#/reports');
    await page.waitForSelector('#rpt-tab-pm');
    await page.click('#rpt-tab-pm');
    await page.waitForSelector('.pm-report .pm-tbl');
    const txt = await page.textContent('.pm-report');
    assert.ok(txt.includes('KẾ HOẠCH – THỰC HIỆN BẢO DƯỠNG ĐỊNH KỲ NĂM 2027'), txt.slice(0, 200));
    assert.equal(await page.locator('.pm-tbl tbody tr').count(), s.pm.length);
    assert.ok(await page.locator('.pm-o.pm-DONE').count() >= 1);
    assert.ok(await page.locator('.pm-o.pm-MISSED').count() >= 1, 'việc tuần 08/01 việc 2 tới 15/01 chưa làm → bỏ');
    await page.screenshot({ path: path.join(SHOTS, 'd125-web-pm-report.png'), fullPage: true });
    await page.click('#pr-xlsx');
    await page.waitForSelector('.modal #of-open');
    assert.ok((await page.textContent('.modal')).includes('ke-hoach-thuc-hien-bao-duong_2027.xlsx'));
    await page.click('.modal-actions .btn');
    // Mẫu: Lịch bảo dưỡng → sửa lịch việc 1: bỏ 08/01
    await go(page, '#/templates/' + s.tid);
    await page.waitForSelector('#tp-plan');
    assert.ok((await page.textContent('#tp-plan')).includes('47 ngày'));
    await page.click(`#tp-plan [data-plan="${w.item_key}"]`);
    await page.waitForSelector('.modal .plan-cal');
    await page.click('.modal .pc-d[data-d="2027-01-08"]');
    assert.ok((await page.textContent('#pl-n')).includes('46'));
    await page.click('.modal-actions .btn.primary');
    await page.waitForFunction(() => /Đã lưu/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 15000 });
    const t = env.rows('Templates').find((x) => x.template_id === s.tid);
    assert.equal(Number(t.revision), 1, 'sửa lịch không lên phiên bản');
    assert.ok(!env.g.pmPlan_(t)[w.item_key].includes('2027-01-08'));
    // Mẫu tạo từ bản cũ (bỏ phần bảo dưỡng): Mẫu → Tạo bộ biểu → Thêm phần bảo dưỡng → PIN
    const items = env.rows('TemplateItems').filter((x) => x.template_id === s.tid && Number(x.revision) === 1 && !x.cycle);
    const e = owner.write('template.edit', { template_id: s.tid, items, plan_json: { v: 1, items: {} } }, { expected_version: t.record_version });
    assert.equal(e.ok, true, JSON.stringify(e));
    await page.reload();
    await page.waitForSelector('.shell, .hdr, .side', { timeout: 20000 });
    await go(page, '#/templates');
    await page.waitForSelector('#tp-forms');
    await page.click('#tp-forms');
    await page.waitForSelector('.modal #iso-pm-hint');
    assert.ok((await page.textContent('.modal #iso-list')).includes('Thiếu phần bảo dưỡng (3)'));
    await page.click('.modal-actions .btn:has-text("Thêm phần bảo dưỡng")');
    await page.waitForSelector('.modal .pin-input');
    await page.fill('.modal .pin-input', OWNER_PIN);
    await page.click('.modal-actions .btn.primary');
    await page.waitForFunction(() => /Đã thêm phần bảo dưỡng vào 1 mẫu/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 20000 });
    const t2 = env.rows('Templates').find((x) => x.template_id === s.tid);
    assert.equal(env.rows('TemplateItems').filter((x) => x.template_id === s.tid && Number(x.revision) === Number(t2.revision)).length, 13);
    assert.ok(await noOverflow(page));
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
