// d1.48 (Checksheet – Rà soát phiên 3) phần app: B1 tiêu chuẩn riêng đổi sau khi kiểm · B2 bảo dưỡng thêm vào mẫu sau khi phiếu đã lưu
// · B3 mẫu lên phiên bản khi phiếu còn chờ gửi · B4 nháp cũ không đè số người khác vừa ghi · B5 số nhiều chữ số lẻ · B6 việc bảo dưỡng máy
// không có · B7 việc bảo dưỡng mới có ghi chú chưa phải đã làm · B8 mục chỉ có ghi chú · B9 ca đã bỏ · B10 vẽ lại màn khi sang ca
// · B11 ghi bù biểu tháng/tuần · B12 sửa mẫu dở rồi lưu lịch bảo dưỡng
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, userClient, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-21T09:00:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const PM = { name_vi: 'Vệ sinh lọc', input_type: 'PASS_FAIL', required: false, cycle: 'M' };

function seeded({ now = NOW, frequency = 'DAY', shifts } = {}) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  ok(owner.pin(OWNER_PIN));
  // Chỉ còn biểu của test: gán mẫu có sẵn ngừng hết
  env.rows('Assignments').forEach((a) => ok(owner.write('assignment.edit', { assignment_id: a.assignment_id, active: false }, { expected_version: a.record_version })));
  const mac = env.rows('Machines').filter((m) => m.active)[0], tid = uuid(), asg = uuid();
  const r = ok(owner.write('template.edit', { template_id: tid, name_vi: 'Biểu thử', frequency, shifts, items: [
    { name_vi: 'Nhiệt độ dầu', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 65 },
    { name_vi: 'Áp suất', input_type: 'NUMBER', unit: 'bar', std_type: 'MIN', std_min: 5 },
    { name_vi: 'Rò rỉ', input_type: 'PASS_FAIL' }] }));
  ok(owner.write('assignment.edit', { assignment_id: asg, machine_id: mac.machine_id, template_id: tid }));
  const kt = userClient(env, 'KT', 2, '583922'), bd = userClient(env, 'BD', 2, '274615');
  const s = {
    env, owner, kt, bd, mac, tid, asg, keys: r.data.items.map((x) => x.item_key), tplItems: r.data.items,
    tpl: () => env.rows('Templates').find((t) => t.template_id === tid),
    asgRow: () => env.rows('Assignments').find((a) => a.assignment_id === asg),
    runs: () => env.rows('Runs').filter((x) => x.assignment_id === asg),
    submit: (c, id, results, extra = {}, ver = 0) => ok(c.write('check.submit', { run_id: id, assignment_id: asg, template_revision: 1, work_date: now.slice(0, 10), results, ...extra }, { expected_version: ver })),
    editTpl: (p) => ok(owner.write('template.edit', { template_id: tid, ...p }, { expected_version: s.tpl().record_version })),
    overrides: (o) => ok(owner.write('assignment.edit', { assignment_id: asg, overrides: o }, { expected_version: s.asgRow().record_version })),
    addPm(dates) {
      const k = s.editTpl({ items: s.tplItems.concat([PM]) }).data.items.find((x) => x.cycle).item_key;
      s.editTpl({ plan_json: { v: 1, items: { [k]: dates } } });
      return k;
    }
  };
  return s;
}
async function login(page, code = 'KT', pin = '583922') {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9, .home-web', { timeout: 20000 });
  await page.waitForTimeout(600);
}
const run = async (s, fn, { now = NOW, user, view = IPHONE } = {}) => {
  const app = await openApp({ env: s.env, now, ...view });
  try { await login(app.page, ...(user || [])); await fn(app.page, app); assert.deepEqual(app.consoleErrors.filter((x) => !/ERR_INTERNET|Failed to load/.test(x)), []); } finally { await app.close(); }
};
const OWNER = [OWNER_CODE, OWNER_PIN];
const sync = (page) => page.evaluate(async () => (await (await import('./js/app.js')).syncNow({ quiet: true })).ok);
const openCheck = async (page, asg, q = '') => { await go(page, '#/'); await page.waitForSelector('.grid9, .home-web'); await go(page, `#/check/${asg}${q}`); await page.waitForSelector('.check-page'); };
const save = async (page) => { await page.click('#ck-save'); await page.waitForFunction(() => location.hash.startsWith('#/today'), null, { timeout: 8000 }); await sync(page); await page.waitForTimeout(300); };
const dueOf = (page, asg) => page.evaluate(async (id) => { const x = (await (await import('./js/data.js')).dueList({ all: true })).find((y) => y.asg.assignment_id === id); return x && x.pm; }, asg);
const stuck = (page) => page.evaluate(async () => (await (await import('./js/sync.js')).queueItems()).filter((o) => o.state !== 'COMMITTED').map((o) => [o.state, (o.errors || []).map((e) => e.code)]));

test('B1 đổi tiêu chuẩn riêng sau khi kiểm: mở lại phiếu vẫn Đạt theo tiêu chuẩn lúc kiểm, ghi thêm mục khác lưu được', async () => {
  const s = seeded(), [t, p, l] = s.keys, id = uuid();
  s.submit(s.kt, id, [{ item_key: t, value: 62 }, { item_key: p, value: 6 }]);
  s.overrides({ [t]: { std_type: 'MAX', std_max: 60, unit: '°C' } });
  await run(s, async (page) => {
    await openCheck(page, s.asg);
    assert.ok((await page.getAttribute('#ci-0', 'class')).includes('st-ok'), 'mục đã Đạt bị chấm lại');
    assert.ok((await page.textContent('#ci-0 .ci-std')).includes('≤ 65'));
    await page.click('#ci-2 [data-pass="1"]');
    await save(page);
    assert.deepEqual(await stuck(page), []);
    const r = s.runs()[0];
    assert.equal(r.status, 'DONE'); assert.equal(r.fail_count, 0);
    assert.equal(r.results_json.find((x) => x.item_key === l).result, 'OK');
  });
});

test('B2 phần bảo dưỡng thêm vào mẫu sau khi phiếu hôm nay đã lưu: phiếu hiện việc bảo dưỡng, người bảo dưỡng ghi được', async () => {
  const s = seeded(), [t, p, l] = s.keys;
  s.submit(s.kt, uuid(), [{ item_key: t, value: 60 }, { item_key: p, value: 6 }, { item_key: l, pass: true }]);
  const k = s.addPm(['2026-12-21']);
  await run(s, async (page) => {
    assert.deepEqual(await dueOf(page, s.asg), { n: 1, done: 0, overdue: 0 });
    await openCheck(page, s.asg);
    assert.equal(await page.locator('#ck-pm .ci-pm').count(), 1, 'phiếu cũ không có phần bảo dưỡng');
    await page.click('#ck-pm [data-pass="1"]');
    await save(page);
    assert.deepEqual(await stuck(page), []);
    assert.equal(s.runs()[0].results_json.find((x) => x.item_key === k).result, 'OK');
    assert.deepEqual(await dueOf(page, s.asg), { n: 1, done: 1, overdue: 0 });
  }, { user: ['BD', '274615'] });
});

test('B3 phiếu còn chờ gửi thì mẫu thêm hạng mục: mở lại điền mục mới rồi lưu, mục mới không mất', async () => {
  const s = seeded();
  await run(s, async (page) => {
    // Máy chủ lỗi riêng phiếu này: phiếu nằm lại hàng chờ, các thay đổi khác vẫn về máy
    const real = s.env.g.executeWrite_;
    s.env.g.executeWrite_ = (ctx, o) => { if ((ctx.req.payload || {}).assignment_id === s.asg) throw new Error('hỏng'); return real(ctx, o); };
    await openCheck(page, s.asg);
    await page.fill('#v-0', '60');
    await save(page);
    s.editTpl({ items: s.tplItems.concat([{ name_vi: 'Mức dầu', input_type: 'PASS_FAIL' }]) });
    await sync(page);
    assert.equal((await stuck(page)).length, 1);
    s.env.g.executeWrite_ = real;
    await openCheck(page, s.asg);
    assert.equal(await page.locator('.ci').count(), 4);
    await page.click('#ci-3 [data-pass="1"]');
    await save(page);
    const r = s.runs();
    assert.equal(r.length, 1);
    assert.ok(r[0].results_json.some((x) => x.name_vi === 'Mức dầu' && x.result === 'OK'), 'mất mục mới');
  });
});

test('B4 nháp cũ của phiếu: chỉ giữ ô mình đã gõ, số người khác vừa sửa không bị đè về số cũ', async () => {
  const s = seeded(), [t, p, l] = s.keys, id = uuid();
  s.submit(s.kt, id, [{ item_key: t, value: 60 }, { item_key: p, value: 6 }]);
  await run(s, async (page) => {
    await openCheck(page, s.asg);
    await page.click('#ci-2 [data-pass="1"]'); // sửa dở, chưa lưu
    await page.waitForTimeout(600);
    s.submit(s.owner, id, [{ item_key: t, value: 61 }, { item_key: p, value: 7 }], { note: 'TBP sửa' }, 1);
    await page.reload(); // app bị tắt lúc phiếu đang mở (d1.57: tự rời phiếu thì nháp bỏ luôn, xem check_leave.test)
    await page.waitForSelector('.check-page', { timeout: 20000 });
    assert.equal(await page.inputValue('#v-0'), '61');
    assert.equal(await page.inputValue('#v-1'), '7');
    assert.equal(await page.inputValue('#ck-note'), 'TBP sửa');
    assert.ok((await page.getAttribute('#ci-2 [data-pass="1"]', 'class')).includes('on'), 'mất ô đang gõ dở');
    await save(page);
    const r = s.runs()[0];
    assert.deepEqual([t, p, l].map((k) => { const x = r.results_json.find((y) => y.item_key === k); return x.value ?? x.pass; }), [61, 7, true]);
  });
});

test('B5 số có nhiều hơn 3 chữ số lẻ: mở lại phiếu lưu không đổi số; người khác ghi thêm không bị báo sửa mục của người khác', async () => {
  const s = seeded(), [t, p] = s.keys;
  s.submit(s.kt, uuid(), [{ item_key: t, value: 60.12345 }, { item_key: p, value: 6 }]);
  await run(s, async (page) => {
    await openCheck(page, s.asg);
    assert.equal(await page.inputValue('#v-0'), '60,12345');
    await page.click('#ci-2 [data-pass="1"]');
    await save(page);
    assert.deepEqual(await stuck(page), []);
    const r = s.runs()[0];
    assert.equal(r.results_json.find((x) => x.item_key === t).value, 60.12345);
    assert.equal(r.status, 'DONE');
  }, { user: ['BD', '274615'] });
});

test('B5b tiêu chuẩn có nhiều hơn 3 chữ số lẻ: mở mẫu ra lưu lại không đổi tiêu chuẩn, không lên phiên bản', async () => {
  const s = seeded();
  const items = s.tplItems.map((x) => ({ ...x })); items[0].std_max = 0.00125;
  s.editTpl({ items });
  await run(s, async (page) => {
    await go(page, '#/templates/' + s.tid);
    await page.waitForSelector('#tp-save');
    await page.click('#tp-save');
    await page.waitForTimeout(1500);
    assert.equal(s.tpl().record_version, 3, 'chưa lưu');
    assert.equal(Number(s.tpl().revision), 2);
  }, { user: OWNER, view: WEB });
});

test('B6 việc bảo dưỡng máy này không có (bỏ ở Tiêu chuẩn riêng): Hôm nay không đếm', async () => {
  const s = seeded(), k = s.addPm(['2026-12-21']);
  s.overrides({ [k]: { off: true } });
  await run(s, async (page) => {
    assert.equal(await dueOf(page, s.asg), null);
    await openCheck(page, s.asg);
    assert.equal(await page.locator('#ck-pm').count(), 0);
  });
});

test('B7 việc bảo dưỡng mới ghi chú, chưa chọn kết quả, phiếu chờ gửi: vẫn là việc chưa làm', async () => {
  const s = seeded(); s.addPm(['2026-12-21']);
  await run(s, async (page, app) => {
    await app.offline(true);
    await openCheck(page, s.asg);
    await page.fill('#v-0', '60');
    await page.click('#ck-pm [data-addnote]');
    await page.fill('#ck-pm textarea[data-f="note"]', 'hết lọc, chờ mua');
    await page.click('#ck-save');
    await page.waitForFunction(() => location.hash.startsWith('#/today'));
    assert.deepEqual(await dueOf(page, s.asg), { n: 1, done: 0, overdue: 0 });
  });
});

test('B8 việc bảo dưỡng hết hạn hiện mà phiếu chỉ có ghi chú: mở lại vẫn thấy, lưu lại không mất ghi chú', async () => {
  const s = seeded(), k = s.addPm(['2026-12-21']), [t] = s.keys;
  s.submit(s.kt, uuid(), [{ item_key: t, value: 60 }, { item_key: k, note: 'chờ lọc mới' }], { template_revision: 2 });
  s.editTpl({ plan_json: { v: 1, items: { [k]: ['2026-12-28'] } } }); // dời lịch
  await run(s, async (page) => {
    await openCheck(page, s.asg);
    assert.equal(await page.locator('#ck-pm .ci-pm').count(), 1);
    await page.fill('#v-1', '6');
    await save(page);
    assert.deepEqual(await stuck(page), []);
    assert.equal(s.runs()[0].results_json.find((x) => x.item_key === k).note, 'chờ lọc mới');
  });
});

test('B9 bớt ca 3: Bảng tháng còn cột ca 3 đã kiểm, các ngày sau đó không ghi bỏ sót; mở lại phiếu ca 3 được', async () => {
  const s = seeded({ now: '2026-12-10T07:00:00+07:00', frequency: 'SHIFT', shifts: ['1', '2', '3'] });
  s.submit(s.kt, uuid(), [{ item_key: s.keys[0], value: 60 }], { work_date: '2026-12-09', shift: '3', checked_at: '2026-12-09T23:00:00+07:00' });
  s.editTpl({ shifts: ['1', '2'] });
  s.env.clock.offset = Date.parse(NOW) - Date.now();
  await run(s, async (page) => {
    const m = await page.evaluate(async (mid) => {
      const { monthData, monthModel } = await import('./js/pages/month.js');
      const d = await monthData(mid, '2026-12');
      return monthModel(d, '2026-12').filter((g) => g.shift === '3').map((g) => g.cols.filter((c) => c.state).map((c) => c.date + ' ' + c.state));
    }, s.mac.machine_id);
    assert.deepEqual(m, [['2026-12-09 PARTIAL']]);
    await openCheck(page, s.asg, '?d=2026-12-09&s=3');
    assert.equal(await page.inputValue('#v-0'), '60');
  });
});

test('B10 đang ghi phiếu ca 1, sang ca 2 thì xoay máy: vẫn là phiếu ca 1 với số đang gõ', async () => {
  const s = seeded({ frequency: 'SHIFT', shifts: ['1', '2', '3'], now: '2026-12-21T13:55:00+07:00' });
  await run(s, async (page, app) => {
    await openCheck(page, s.asg);
    await page.fill('#v-0', '60');
    await page.waitForTimeout(600);
    await page.evaluate(() => document.activeElement.blur());
    await app.context.clock.setFixedTime(new Date('2026-12-21T14:05:00+07:00'));
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.waitForTimeout(800);
    assert.ok((await page.textContent('.per-chip')).includes('Ca 1'), await page.textContent('.per-chip'));
    assert.equal(await page.inputValue('#v-0'), '60');
    // Vào lại từ Hôm nay thì theo ca đang chạy
    await openCheck(page, s.asg);
    assert.ok((await page.textContent('.per-chip')).includes('Ca 2'));
  }, { now: '2026-12-21T13:55:00+07:00' });
});

test('B11 biểu tháng bỏ sót tháng trước: còn trong hạn ghi bù thì Chờ xử lý có Kiểm bù, lưu vào đúng tháng trước', async () => {
  const now = '2026-12-03T09:00:00+07:00';
  const s = seeded({ now: '2026-11-02T09:00:00+07:00', frequency: 'MONTH' });
  s.env.clock.offset = Date.parse(now) - Date.now();
  await run(s, async (page) => {
    await go(page, '#/pending?tab=missed');
    await page.waitForSelector('[data-tab="missed"], .card');
    const tab = page.locator('[data-tab="missed"]');
    if (await tab.count()) await tab.first().click();
    const link = page.locator(`a.btn[href*="/check/${s.asg}"]`);
    await link.waitFor({ timeout: 5000 });
    await link.click();
    await page.waitForSelector('#ck-save');
    assert.ok((await page.textContent('.per-chip')).includes('11/2026'));
    await page.fill('#v-0', '60');
    await save(page);
    assert.deepEqual(s.runs().map((r) => r.period_key), ['2026-11']);
  }, { now, user: OWNER });
});

test('B12 đang sửa mẫu dở mà lưu lịch bảo dưỡng: phần đang sửa còn nguyên', async () => {
  const s = seeded(); s.addPm(['2026-12-21']);
  await run(s, async (page) => {
    await go(page, '#/templates/' + s.tid);
    await page.waitForSelector('#tp-plan');
    await page.fill('#f-name_vi', 'Biểu đổi tên');
    await page.click('#tp-blank');
    await page.fill('#tp-items .ie:last-child [data-k="name_vi"]', 'Mục đang thêm');
    await page.selectOption('#tp-items .ie:last-child [data-k="input_type"]', 'PASS_FAIL');
    await page.click('[data-plan]');
    await page.click('.modal [data-d="2026-12-28"]');
    await page.locator('.modal .btn.primary').click();
    await page.waitForFunction(() => !document.querySelector('.modal'));
    await page.waitForTimeout(1200);
    assert.ok(s.tpl().plan_json && JSON.stringify(s.tpl().plan_json).includes('2026-12-28'));
    assert.equal(await page.inputValue('#f-name_vi'), 'Biểu đổi tên');
    assert.equal(await page.locator('#tp-items .ie').count(), 5);
    assert.equal(await page.inputValue('#tp-items .ie:last-child [data-k="name_vi"]'), 'Mục đang thêm');
    await page.click('#tp-save');
    await page.waitForTimeout(1500);
    assert.equal(s.tpl().name_vi, 'Biểu đổi tên');
  }, { user: OWNER, view: WEB });
});
