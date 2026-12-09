// d1.24 Checksheet – Tăng tốc: đăng nhập tải lượt kiểm dạng gọn (app ghép lại đầy đủ, Bảng tháng hiện đúng tiêu chuẩn/ký hiệu);
// máy chủ lên bản mới + Quản trị đổi giờ ca → app chỉ tải lại phần đầu (không tải lại hồ sơ); xóa hẳn mẫu/máy đổi khu vực (data_rev)
// → tải lại toàn bộ; Tài khoản → Nhật ký kết nối (lúc, việc, kết quả, cả chặng, máy chủ, KB) + Sao chép.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, linkMe, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-09T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400)); return r; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };

/** Biểu KB-01 (ký hiệu ✓ ✗ …) gán TB-0007; kiểm 07–08/12 (ngày 08 một mục ✗ có ghi chú) */
function setup() {
  const env = freshServer({ now: '2026-12-07T08:00:00+07:00' });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  ok(owner.pin(OWNER_PIN));
  ok(owner.write('template.isoSeed', { keys: ['KB-01'] }));
  const tid = env.g.isoUuid_('KB-01');
  const mac = env.rows('Machines').find((m) => m.machine_code === 'TB-0007');
  ok(owner.write('assignment.add', { template_id: tid, machine_ids: [mac.machine_id] }));
  const aid = env.rows('Assignments')[0].assignment_id;
  const items = env.rows('TemplateItems').filter((x) => x.template_id === tid).sort((a, b) => a.step_no - b.step_no);
  for (const d of ['2026-12-07', '2026-12-08']) {
    setNow(env, d + 'T09:00:00+07:00');
    const res = items.map((it, i) => (d.endsWith('08') && i === 0 ? { item_key: it.item_key, choice: 'NG', note: 'Đèn báo lỗi E05' } : { item_key: it.item_key, choice: 'OK' }));
    ok(owner.write('check.submit', { run_id: uuid(), assignment_id: aid, template_revision: 1, work_date: d, results: res }));
  }
  setNow(env, NOW);
  env.g.dbReset_();
  return { env, owner, mac, tid };
}

async function login(page) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', OWNER_CODE);
  await page.fill('#pin', OWNER_PIN);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}

/** Lượt kiểm đang giữ trên máy (IndexedDB) */
const localRuns = (page) => page.evaluate(() => new Promise((res, rej) => {
  const o = indexedDB.open('cs_data');
  o.onerror = () => rej(o.error);
  o.onsuccess = () => {
    const g = o.result.transaction('records').objectStore('records').get('RUN');
    g.onsuccess = () => res(g.result || []);
    g.onerror = () => rej(g.error);
  };
}));

/** Bấm Đồng bộ ngay ở Tài khoản, đợi xong (màn vẽ lại) */
async function syncFromAccount(app) {
  const { page } = app;
  const n = app.reqs.length;
  await page.click('#ac-sync');
  await page.waitForFunction(() => { const b = document.querySelector('#ac-sync'); return b && !b.disabled; }, null, { timeout: 20000 });
  await page.waitForTimeout(300);
  // Màn Tài khoản vẽ lại thì hỏi danh sách phiên đăng nhập — không thuộc đồng bộ
  return app.reqs.slice(n).filter((r) => r.action !== 'session.listOwn');
}

test('web: lượt kiểm tải dạng gọn, Bảng tháng đủ ký hiệu/tiêu chuẩn; phát hành bản mới + đổi giờ ca chỉ tải lại phần đầu; xóa hẳn mẫu thì tải lại toàn bộ; Nhật ký kết nối', async () => {
  const { env, owner, mac } = setup();
  const app = await openApp({ env, now: NOW, ...WEB, site: 'CS' });
  const { page } = app;
  try {
    await login(page);
    const login1 = app.reqs.find((r) => r.action === 'auth.login');
    assert.equal(login1.payload.pack, 1, 'đăng nhập xin trang đầu dạng gọn');
    // Hồ sơ trên máy đầy đủ như trước (tên, tiêu chuẩn, ký hiệu, ghi chú)
    const runs = await localRuns(page);
    assert.equal(runs.length, 2);
    const r8 = runs.find((r) => r.work_date === '2026-12-08');
    assert.equal(r8.results_json[0].sym, '✗');
    assert.equal(r8.results_json[0].note, 'Đèn báo lỗi E05');
    assert.ok(r8.results_json.every((x) => x.name_vi && x.std && x.std_vi !== undefined && !x.$s), 'đã ghép phần tĩnh');
    assert.deepEqual(r8.results_json, env.rows('Runs').find((r) => r.work_date === '2026-12-08').results_json);
    await go(page, `#/month?m=${encodeURIComponent(mac.machine_id)}&ym=2026-12`);
    await page.waitForSelector('.gc-std', { timeout: 15000 });
    const grid = await page.textContent('body');
    assert.match(grid, /✗/);
    assert.match(grid, /Không báo lỗi/, 'tiêu chuẩn theo chữ của biểu');

    // Phát hành bản mới (máy chủ đổi phiên bản) + Quản trị đổi giờ ca: chỉ tải lại phần đầu
    env.g.SERVER_VERSION = '1.0.0-d1.99';
    ok(owner.pin(OWNER_PIN));
    ok(owner.write('settings.edit', { changes: { shifts_json: [{ no: 1, start: '07:00', end: '19:00' }, { no: 2, start: '19:00', end: '07:00' }] } }));
    await go(page, '#/account');
    await page.waitForSelector('#ac-sync', { timeout: 10000 });
    let sent = await syncFromAccount(app);
    const boots = sent.filter((r) => r.action === 'sync.bootstrap');
    assert.equal(boots.length, 1, JSON.stringify(sent.map((r) => r.action)));
    assert.equal(boots[0].payload.head_only, 1, 'chỉ tải lại phần đầu');
    await page.waitForFunction(() => /1\.0\.0-d1\.99/.test(document.body.textContent), null, { timeout: 10000 });
    assert.equal(await page.evaluate(() => new Promise((res) => {
      const o = indexedDB.open('cs_data');
      o.onsuccess = () => { const g = o.result.transaction('meta').objectStore('meta').get('bootstrap'); g.onsuccess = () => res(g.result.settings.shifts_json.length); };
    })), 2, 'cài đặt ca mới');
    assert.equal((await localRuns(page)).length, 2, 'hồ sơ giữ nguyên');
    // Đồng bộ lần nữa: không tải lại gì
    sent = await syncFromAccount(app);
    assert.deepEqual(sent.map((r) => r.action), ['sync.changes']);

    // Hồ sơ phải tải lại toàn bộ (xóa hẳn mẫu, máy đổi khu vực…): data_rev
    env.g.bumpDataRev_();
    sent = await syncFromAccount(app);
    const full = sent.filter((r) => r.action === 'sync.bootstrap');
    assert.ok(full.length >= 1 && !full[0].payload.head_only && full[0].payload.pack === 1, JSON.stringify(sent.map((r) => [r.action, r.payload])));
    assert.equal((await localRuns(page)).length, 2);

    // Nhật ký kết nối
    await page.click('#ac-net summary');
    await page.waitForSelector('#ac-net .net-log tbody tr');
    const log = await page.textContent('#ac-net');
    assert.match(log, /sync\.changes/);
    assert.match(log, /sync\.bootstrap/);
    assert.match(log, /auth\.login/);
    await page.locator('#ac-net').screenshot({ path: path.join(SHOTS, 'sync-netlog-web.png') });
    assert.deepEqual(app.consoleErrors, []);
  } finally {
    await app.close();
  }
});

test('iPhone: Nhật ký kết nối không tràn ngang; Sao chép không được thì hiện chữ để chép tay', async () => {
  const { env } = setup();
  const app = await openApp({ env, now: NOW, ...IPHONE, site: 'CS' });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/account');
    await page.waitForSelector('#ac-net', { timeout: 10000 });
    await page.click('#ac-net summary');
    await page.waitForSelector('#ac-net .net-log tbody tr');
    assert.ok(await noOverflow(page), 'không tràn ngang');
    // Trình duyệt chặn clipboard (không có quyền) → hộp chữ
    await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true }); });
    await page.click('#ac-net-copy');
    await page.waitForSelector('.modal .net-log-text', { timeout: 5000 });
    const txt = await page.inputValue('.modal .net-log-text');
    assert.match(txt, /^Checksheet 1\.0\.0-d1\.\d+/);
    assert.match(txt, /sync\.bootstrap|auth\.login/);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'sync-netlog-iphone.png') });
  } finally {
    await app.close();
  }
});
