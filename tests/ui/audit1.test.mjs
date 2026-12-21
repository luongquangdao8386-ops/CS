// d1.46 (Checksheet – Rà soát phiên 1), phần app: tuần nối hai tháng trong Bảng tháng / Báo cáo / Excel; lý do bỏ sót trùng hiện lý do
// người trước; Cập nhật từ M&E thiếu nhiều máy thì hỏi lại; đổi tần suất biểu đã kiểm báo lỗi ngay dưới ô Tần suất; mẫu dài lưu không báo lỗi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, makeClient, linkMe, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2027-01-08T09:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); env.g.dbReset_(); };

/** TB-0007 biểu tuần (Không đạt 29/12/2026 = W53) và biểu ngày; TB-0031 biểu tuần chưa kiểm W53 */
function setup() {
  const env = freshServer({ now: '2026-12-29T09:00:00+07:00' });
  const owner = ownerClient(env);
  const me = linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  const mac = (code) => env.rows('Machines').find((m) => m.machine_code === code);
  const wid = uuid(), did = uuid();
  const key = ok(owner.write('template.edit', { template_id: wid, name_vi: 'Vệ sinh hằng tuần', frequency: 'WEEK', items: [{ name_vi: 'Rò dầu', input_type: 'PASS_FAIL' }] })).data.items[0].item_key;
  ok(owner.write('template.edit', { template_id: did, name_vi: 'Hằng ngày', frequency: 'DAY', items: [{ name_vi: 'Tiếng ồn', input_type: 'PASS_FAIL' }] }));
  const asg = {};
  for (const [k, code, t] of [['w7', 'TB-0007', wid], ['w31', 'TB-0031', wid], ['d8', 'TB-0008', did]]) {
    asg[k] = uuid();
    ok(owner.write('assignment.edit', { assignment_id: asg[k], machine_id: mac(code).machine_id, template_id: t }));
  }
  ok(owner.write('check.submit', { run_id: uuid(), assignment_id: asg.w7, template_revision: 1, work_date: '2026-12-29', results: [{ item_key: key, pass: false, note: 'rò dầu' }] }));
  setNow(env, NOW);
  return { env, me, mac, asg, wid, did };
}
const again = (env) => { const c = makeClient(env); ok(c.login(OWNER_CODE, OWNER_PIN)); return c; };
async function login(page) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', OWNER_CODE);
  await page.fill('#pin', OWNER_PIN);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}

test('web: tuần 29/12 (W53) có trong Bảng tháng, Báo cáo và Excel tháng 01 (dữ liệu trên máy) và tháng 12 (hỏi máy chủ), không báo bỏ sót', async () => {
  const s = setup();
  const app = await openApp({ env: s.env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    const m = encodeURIComponent(s.mac('TB-0007').machine_id);
    const month = async (ym) => {
      await go(page, `#/month?m=${m}&ym=${ym}`);
      await page.waitForFunction((y) => { const t = document.querySelector('#view').textContent; return t.includes('Tháng ' + y) && /W53/.test(t) && document.querySelector('td.gc'); }, `${ym.slice(5)}/${ym.slice(0, 4)}`, { timeout: 15000 });
      return page.textContent('#view');
    };
    const calls0 = app.calls.filter((x) => x === 'check.month').length;
    let txt = await month('2027-01');
    assert.match(txt, /W53/);
    assert.match(txt, /[✕✗×]/, 'kết quả W53 (Không đạt) có trong tháng 01');
    assert.match(txt, /rò dầu/, 'dòng bất thường của ô ✕');
    assert.equal(app.calls.filter((x) => x === 'check.month').length, calls0, 'tháng 01 đọc từ dữ liệu trên máy');
    await page.screenshot({ path: path.join(SHOTS, 'web-audit1-month-w53.png'), fullPage: true });
    txt = await month('2026-12');
    assert.match(txt, /[✕✗×]/);
    // Báo cáo + Excel tháng 01
    await go(page, '#/reports');
    await page.waitForSelector('#rp-m');
    await page.selectOption('#rp-m', s.mac('TB-0007').machine_id);
    await page.waitForFunction(() => /W53/.test(document.querySelector('.rp-paper')?.textContent || ''), null, { timeout: 15000 });
    assert.match(await page.textContent('.rp-paper'), /[✕✗×]/);
    await page.click('#rp-xlsx');
    await page.waitForSelector('#of-open');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#of-open')]);
    const b64 = fs.readFileSync(await dl.path()).toString('base64');
    const cells = await page.evaluate(async (b) => {
      const X = window.XLSX;
      const wb = X.read(b, { type: 'base64' });
      return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false }).map((r) => r.map((c) => (c === null || c === undefined ? '' : String(c))));
    }, b64);
    const head = cells.find((r) => r.some((c) => c.includes('W53')));
    const col = head.findIndex((c) => c.includes('W53'));
    const row = cells.find((r) => r.some((c) => c.includes('Rò dầu')));
    assert.match(row[col], /[✕✗×]/, JSON.stringify(cells));
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: Chờ xử lý — người khác đã ghi lý do cho kỳ này → hiện lý do đó, kỳ hết trong danh sách, máy chủ chỉ có một dòng', async () => {
  const s = setup();
  const app = await openApp({ env: s.env, now: NOW, ...IPHONE });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/pending');
    await page.waitForSelector('[data-tab="miss"], [data-tab="missed"]');
    await page.click('[data-tab="miss"], [data-tab="missed"]');
    const sel = `[data-reason^="${s.asg.d8}|2027-01-07"]`;
    await page.waitForSelector(sel);
    // Trong lúc đó người khác ghi trước trên máy khác
    ok(again(s.env).write('missed.reason', { missed_id: uuid(), assignment_id: s.asg.d8, work_date: '2027-01-07', reason_vi: 'Dừng máy bảo trì' }));
    await page.click(sel);
    await page.fill('#ask-text', 'Quên kiểm');
    await page.click('.modal-actions .btn.primary');
    await page.waitForFunction(() => /Dừng máy bảo trì/.test(document.querySelector('.modal')?.textContent || ''), null, { timeout: 15000 });
    assert.match(await page.textContent('.modal h2'), /đã có người ghi lý do/);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'ip-audit1-reason-exists.png') });
    await page.click('.modal-actions .btn.primary');
    await page.waitForFunction((q) => !document.querySelector(q), sel, { timeout: 15000 });
    assert.equal(s.env.rows('MissedReasons').length, 1);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('web: Cập nhật từ M&E khi danh sách trống → hỏi lại, Hủy thì máy còn nguyên, Vẫn cập nhật mới ngừng; đổi tần suất biểu đã kiểm báo ngay dưới ô', async () => {
  const s = setup();
  const app = await openApp({ env: s.env, now: NOW, ...WEB });
  const { page } = app;
  const act = () => s.env.rows('Machines').filter((m) => m.active === true).length;
  try {
    await login(page);
    // Đổi tần suất biểu tuần đã có lượt kiểm
    await go(page, '#/templates/' + s.wid);
    await page.waitForSelector('#f-frequency');
    await page.selectOption('#f-frequency', 'DAY');
    await page.click('#tp-save');
    await page.waitForFunction(() => /đã có lượt kiểm/.test(document.querySelector('[data-field="frequency"] .ferr')?.textContent || ''), null, { timeout: 15000 });
    await page.screenshot({ path: path.join(SHOTS, 'web-audit1-freq.png') });
    assert.equal(s.env.rows('Templates').find((t) => t.template_id === s.wid).frequency, 'WEEK');
    // M&E trả danh sách trống
    s.me.feed = { rev: 'r9', locations: [], equipment: [] };
    await go(page, '#/machines');
    await page.waitForSelector('#mc-sync');
    await page.click('#mc-sync');
    await page.waitForFunction(() => /thiếu 3\/3 máy và 2\/2 khu vực/.test(document.querySelector('.modal')?.textContent || ''), null, { timeout: 15000 });
    await page.screenshot({ path: path.join(SHOTS, 'web-audit1-mass.png') });
    await page.click('.modal-actions .btn:not(.danger)');
    await page.waitForFunction(() => !document.querySelector('.modal'));
    assert.equal(act(), 3);
    await page.click('#mc-sync');
    await page.waitForSelector('.modal-actions .btn.danger');
    await page.click('.modal-actions .btn.danger');
    await page.waitForFunction(() => /ngừng 3/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 15000 });
    assert.equal(act(), 0);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
