// d1.53 (Checksheet – Rà soát phiên 8) phần app: người dùng và khu vực phụ trách, máy dùng chung đổi người, hạn PIN tạm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, EXEC } from './harness.mjs';
import { freshServer, ownerClient, addUser, linkMe, meFeed, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-10T08:10:00+07:00';
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const has = (page, sel, s, timeout = 15000) => page.waitForFunction(([q, x]) => (document.querySelector(q)?.textContent || '').includes(x), [sel, s], { timeout });

function setup() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  const me = linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  owner.pin(OWNER_PIN);
  return { env, owner, me };
}

async function login(page, code, pin, { shared = false } = {}) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  if (shared) await page.check('#shared');
  await page.click('#login-btn');
}

async function enterPin(page, pin = OWNER_PIN) {
  await page.waitForSelector('.modal input.pin-input');
  await page.fill('.modal input.pin-input', pin);
  await page.evaluate(() => [...document.querySelectorAll('.modal .btn.primary')].pop().click());
}

/** Khu vực B ngừng dùng bên M&E */
function stopAreaB(env, me) {
  const f = meFeed({ rev: 'r2' });
  f.locations.find((l) => l.location_id === 'loc-b').active = false;
  me.feed = f;
  env.g.dbReset_();
  env.g.syncMachines_(true);
  assert.equal(env.rows('Areas').find((a) => a.area_id === 'loc-b').active, false);
}

test('sửa tên người phụ trách khu vực đã ngừng dùng: giữ nguyên khu vực (không thành phụ trách mọi khu vực); bỏ tick thì mới bỏ', async () => {
  const { env, me } = setup();
  addUser(env, 'KT-B', 2, '583920', 'loc-b');
  addUser(env, 'KT-AB', 2, '583921', 'loc-a,loc-b');
  stopAreaB(env, me);
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  const row = (code) => env.rows('Users').find((u) => u.employee_code === code);
  const open = async (code) => {
    const id = row(code).user_id;
    await page.waitForSelector(`[data-act="role"][data-id="${id}"]`);
    await page.click(`[data-act="role"][data-id="${id}"]`);
    await page.waitForSelector('.modal [data-x="save"]');
  };
  const save = async (pin) => { await page.click('.modal [data-x="save"]'); if (pin) await enterPin(page); await page.waitForFunction(() => !document.querySelector('.modal')); };
  try {
    await login(page, OWNER_CODE, OWNER_PIN);
    await page.waitForSelector('.grid9', { timeout: 20000 });
    await go(page, '#/admin/users');
    await open('KT-B');
    await page.fill('.modal #f-display_name', 'Tên mới B');
    await save(true);
    assert.equal(row('KT-B').display_name, 'Tên mới B');
    assert.equal(row('KT-B').area_ids, 'loc-b');
    await has(page, '#view', 'Tên mới B');
    await open('KT-AB');
    await page.fill('.modal #f-display_name', 'Tên mới AB');
    await save(false);
    assert.equal(row('KT-AB').area_ids, 'loc-a,loc-b');
    await has(page, '#view', 'Tên mới AB');
    // Muốn bỏ khu vực ngừng dùng thì bỏ tick như khu vực khác
    await open('KT-AB');
    await page.uncheck('.modal [data-area="loc-b"]');
    await save(false);
    assert.equal(row('KT-AB').area_ids, 'loc-a');
    // Thêm người mới: không mời chọn khu vực đã ngừng
    await page.click('#u-add');
    await page.waitForSelector('.modal [data-area="loc-a"]');
    assert.equal(await page.locator('.modal [data-area="loc-b"]').count(), 0);
  } finally { await app.close(); }
});

test('máy dùng chung: phiên người trước hết hạn, người khác đăng nhập trong cùng tab → không còn thiết bị, quyền của người trước', async () => {
  const { env } = setup();
  addUser(env, 'TBP-A', 3, '583921', 'loc-a');
  addUser(env, 'KT-B', 2, '583922', 'loc-b');
  const app = await openApp({ env, now: NOW });
  const { page } = app;
  const records = () => page.evaluate(() => new Promise((res, rej) => {
    const o = indexedDB.open('cs_thu_data');
    o.onerror = () => rej(o.error);
    o.onsuccess = () => { const q = o.result.transaction('records').objectStore('records').getAll(); q.onsuccess = () => { o.result.close(); res(JSON.stringify(q.result)); }; };
  }));
  try {
    await login(page, 'TBP-A', '583921', { shared: true });
    await page.waitForSelector('.grid9', { timeout: 20000 });
    assert.match(await records(), /TB-0007/);
    // Phiên hết hạn (máy chủ), máy chủ lại lỗi khi trả dữ liệu cho người sau
    const real = env.g.HANDLERS_['sync.changes'], boot = env.g.HANDLERS_['sync.bootstrap'];
    env.g.HANDLERS_['sync.changes'] = () => { throw env.g.apiError_('SESSION_EXPIRED'); };
    await go(page, '#/account');
    await page.waitForSelector('#ac-sync');
    await page.click('#ac-sync');
    await page.waitForSelector('#emp', { timeout: 20000 });
    env.g.HANDLERS_['sync.changes'] = real;
    env.g.HANDLERS_['sync.bootstrap'] = () => { throw env.g.apiError_('SERVER_BUSY'); };
    await login(page, 'KT-B', '583922', { shared: true });
    await page.waitForSelector('.grid9', { timeout: 20000 });
    assert.doesNotMatch(await records(), /TB-0007/);
    await go(page, '#/machines');
    await page.waitForTimeout(500);
    assert.doesNotMatch(await page.innerText('body'), /TB-0007|Máy nén khí/);
    env.g.HANDLERS_['sync.bootstrap'] = boot;
  } finally { await app.close(); }
});

test('cấp PIN tạm: lời nhắc nói đúng số giờ đang đặt ở Cấu hình, không cố định 72 giờ', async () => {
  const { env, owner } = setup();
  addUser(env, 'KT-1', 2, '583920');
  ok(owner.write('settings.edit', { changes: { temp_pin_hours: 24 } }));
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page, OWNER_CODE, OWNER_PIN);
    await page.waitForSelector('.grid9', { timeout: 20000 });
    await go(page, '#/admin/users');
    const id = env.rows('Users').find((u) => u.employee_code === 'KT-1').user_id;
    await page.click(`[data-act="reset"][data-id="${id}"]`);
    await page.waitForSelector('.modal .btn.primary');
    await page.click('.modal .btn.primary');
    await enterPin(page);
    await page.waitForSelector('.modal .temp-pin');
    const t = await page.innerText('.modal');
    assert.match(t, /hạn 24 giờ/);
    assert.match(t, /11\/12\/2026 08:1/);
  } finally { await app.close(); }
});

test('tài khoản đang bị khóa PIN do nhập sai: vẫn khóa hẳn được ngay, không phải mở khóa trước', async () => {
  const { env } = setup();
  const id = addUser(env, 'KT-1', 2, '583920');
  env.g.dbReset_();
  env.g.withWriteLock_(() => env.g.writeCells_('Users', env.g.findRowNums_('Users', 'user_id', id)[0], { locked_until: '2026-12-10T09:00:00+07:00' }));
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  try {
    await login(page, OWNER_CODE, OWNER_PIN);
    await page.waitForSelector('.grid9', { timeout: 20000 });
    await go(page, '#/admin/users');
    await page.waitForSelector(`[data-act="unlock"][data-id="${id}"]`);
    await page.click(`[data-act="lock"][data-id="${id}"]`, { timeout: 5000 });
    await page.fill('#ask-text', 'Nghỉ việc');
    await page.click('.modal .btn.primary');
    await enterPin(page);
    await page.waitForFunction((x) => !document.querySelector(`[data-id="${x}"]`), id);
    assert.equal(env.rows('Users').find((u) => u.user_id === id).active, false);
  } finally { await app.close(); }
});

test('cấp PIN tạm mà mất phản hồi: báo rõ PIN không hiện lại được và phải cấp lại, không chỉ báo "đã lưu"', async () => {
  const { env } = setup();
  const id = addUser(env, 'KT-1', 2, '583920');
  const app = await openApp({ env, now: NOW, ...WEB });
  const { page } = app;
  let lost = 0;
  try {
    await login(page, OWNER_CODE, OWNER_PIN);
    await page.waitForSelector('.grid9', { timeout: 20000 });
    await go(page, '#/admin/users');
    // Máy chủ ghi xong nhưng phản hồi đầu tiên không về tới điện thoại
    await app.context.route(EXEC + '**', async (route) => {
      const q = JSON.parse(route.request().postData() || '{}');
      if (q.action !== 'user.resetPin' || !q.reauth_token || lost) { await route.fallback(); return; }
      lost++;
      env.g.dbReset_();
      env.post(q);
      await route.abort('connectionreset');
    });
    await page.click(`[data-act="reset"][data-id="${id}"]`);
    await page.click('.modal .btn.primary');
    await enterPin(page);
    await has(page, '.modal', 'Cấp PIN tạm', 20000);
    assert.equal(lost, 1);
    assert.equal(env.rows('Users').find((u) => u.user_id === id).must_change_pin, true);
    const t = await page.innerText('.modal');
    assert.match(t, /KT-1/);
    assert.match(t, /không hiện lại được/);
    assert.equal(await page.locator('.modal .temp-pin').count(), 0);
  } finally { await app.close(); }
});

/* ---------------- Chữ người dùng nhập có ký tự HTML ---------------- */

const BAD = `"'><b class=xss>X</b>&lt;`;
/** Thêm đoạn HTML vào mọi ô chữ người dùng nhập được (tên, ghi chú, lý do, đơn vị, ký hiệu, seri…), kể cả chữ nằm trong ô JSON */
function poison(env) {
  const g = env.g;
  const COL = /^(name_|note|category_|model|unit$|std_text|how_|group_key|item_name_|value_text|resolution_|reason|reject_reason|edit_reason|void_reason|unlock_reason|position_|serial|old_serial|new_serial|display_name|device_label|form_code|machine_code|meter_code|template_code|area_code)/;
  const KEY = /^(note|value_text|name_|unit|std_vi|std_zh|vi$|zh$|reason|resolution|sym$)/;
  const deep = (v, k) => (typeof v === 'string' ? (KEY.test(k) ? v + BAD : v)
    : Array.isArray(v) ? v.map((x) => deep(x, k)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, deep(b, a)])) : v);
  g.dbReset_();
  for (const name of Object.keys(g.SHEETS)) {
    if (['Settings', 'SystemState', 'Operations', 'AuthAttempts'].includes(name)) continue;
    const sc = g.sheetSchema_(name);
    for (const r of g.readRows_(name)) {
      const upd = {};
      for (const c of sc.cols) {
        if (sc.types[c] === 'JSON' && r[c] && c !== 'i18n_meta') upd[c] = deep(JSON.parse(JSON.stringify(r[c])), c);
        else if (COL.test(c)) upd[c] = (r[c] || 'z') + BAD;
      }
      if (Object.keys(upd).length) g.withWriteLock_(() => g.writeCells_(name, r.__row, upd));
    }
  }
  g.cache_().remove('users:dir');
  g.dbReset_();
}

for (const [view, opt] of [['web', WEB], ['iphone', {}]]) {
  test(`chữ người dùng nhập có mã HTML (tên máy, mẫu, đồng hồ, ghi chú, lý do, tên người…): mọi màn hiện nguyên chữ, không chạy thành HTML — ${view}`, async () => {
    const { env, owner } = setup();
    const tid = uuid(), asg = uuid(), run = uuid(), meter = uuid(), sub = uuid(), rd = uuid();
    const mac = env.rows('Machines').find((m) => m.machine_code === 'TB-0007').machine_id;
    const t = ok(owner.write('template.edit', { template_id: tid, name_vi: 'Hằng ngày', note_vi: 'ghi chú', frequency: 'DAY', items: [
      { name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60, how_vi: 'Xem đồng hồ' },
      { name_vi: 'Ngoại quan', input_type: 'CHOICE', std_type: 'CHOICE', choices_json: [{ code: 'OK', sym: '✓', vi: 'Đạt', zh: '正常', result: 'OK' }, { code: 'NG', sym: '✗', vi: 'Hỏng', zh: '坏', result: 'FAIL' }] },
      { name_vi: 'Thay dầu', input_type: 'PASS_FAIL', cycle: 'M' }] })).data;
    ok(owner.write('template.edit', { template_id: tid, plan_json: { v: 1, items: { [t.items[2].item_key]: ['2026-12-10'] } } }, { expected_version: t.record_version }));
    ok(owner.write('assignment.edit', { assignment_id: asg, machine_id: mac, template_id: tid }));
    ok(owner.write('template.edit', { template_id: uuid(), name_vi: 'Vệ sinh', frequency: 'WEEK', items: [{ name_vi: 'Vệ sinh', input_type: 'PASS_FAIL' }] }));
    ok(owner.write('check.submit', { run_id: run, assignment_id: asg, template_revision: 1, work_date: '2026-12-09', results: [{ item_key: t.items[0].item_key, value: 70, note: 'nóng' }] }));
    ok(owner.write('missed.reason', { missed_id: uuid(), assignment_id: asg, work_date: '2026-12-08', reason_vi: 'Dừng máy' }));
    ok(owner.write('meter.edit', { meter_id: meter, meter_code: 'DT', name_vi: 'Điện tổng', utility_type: 'ELECTRICITY', area_id: 'loc-a' }));
    ok(owner.write('meter.edit', { meter_id: sub, meter_code: 'DN', name_vi: 'Điện nhánh', utility_type: 'ELECTRICITY', area_id: 'loc-a', parent_meter_id: meter }));
    [[meter, 0, 1000, rd], [sub, 0, 500, uuid()]].forEach(([m, a, b, id]) => {
      ok(owner.write('reading.create', { reading_id: uuid(), meter_id: m, measured_at: '2026-11-01T07:00:00+07:00', cumulative_value: a }));
      ok(owner.write('reading.create', { reading_id: id, meter_id: m, measured_at: '2026-12-01T07:00:00+07:00', cumulative_value: b, note_vi: 'ghi chú' }));
    });
    ok(owner.write('meter.event.create', { event_id: uuid(), meter_id: meter, event_type: 'RESET', event_at: '2026-12-09T09:00:00+07:00', closing_value: 1200, opening_value: 0, note_vi: 'ghi chú' }));
    addUser(env, 'KT-1', 2, '583920', 'loc-a');
    poison(env);
    const app = await openApp({ env, now: NOW, ...opt });
    const { page } = app;
    const wrong = [];
    try {
      await login(page, OWNER_CODE, OWNER_PIN);
      await page.waitForSelector('.grid9', { timeout: 20000 });
      // [màn, có hiện chữ người dùng nhập không, nút mở hộp thoại cần xem thêm]
      const SCREENS = [['/', 0], ['/today', 1], ['/check/' + asg, 1], ['/check/' + asg + '?d=2026-12-09', 1], ['/m/' + mac, 1, '#mc-assign'], ['/month?m=' + mac + '&ym=2026-12', 1], ['/history', 1], ['/pending', 1],
        ['/machines', 1], ['/templates', 1], ['/templates/library', 0], ['/templates/' + tid, 1, '#tp-assign'], ['/meters', 1], ['/meters/grid', 1], ['/meters/print?ids=' + meter, 1], ['/meters/' + meter, 1],
        ['/meters/' + meter + '/edit', 1], ['/meters/' + sub + '/read', 1], ['/meters/' + sub + '/event', 1], ['/reports', 1], ['/reports/utilities?ym=2026-11', 1], ['/reports/dossier', 1], ['/reports/pm', 1],
        ['/reports/forms', 1], ['/account', 1], ['/admin/users', 1, '#u-add'], ['/admin/users', 1, '[data-act="role"]'], ['/admin/audit', 1]];
      for (const [r, shows, btn] of SCREENS) {
        await page.evaluate((h) => { document.querySelectorAll('.modal').forEach((m) => m.remove()); location.hash = '#/x'; location.hash = h; }, '#' + r);
        await page.waitForTimeout(150);
        await page.waitForFunction(() => { const v = document.querySelector('#view'); return v && v.children.length && !v.querySelector('.loading, .spinner'); }, null, { timeout: 15000 });
        if (shows) await page.waitForFunction(() => (document.querySelector('#view').innerHTML + document.querySelector('#view').innerText).includes('&lt;b class=xss&gt;'), null, { timeout: 8000 }).catch(() => wrong.push(r + ': không thấy chữ thử (màn trống?)'));
        if (btn) { await page.click(btn, { timeout: 8000 }); await page.waitForSelector('.modal', { timeout: 8000 }); }
        const hit = await page.evaluate(() => [...document.querySelectorAll('.xss')].slice(0, 1).map((e) => e.parentElement.outerHTML.slice(0, 200))[0] || '');
        if (hit) wrong.push(`${r} ${btn || ''}: ${hit}`);
      }
    } finally { await app.close(); }
    assert.deepEqual(wrong, []);
  });
}
