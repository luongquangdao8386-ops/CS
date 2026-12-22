// d1.47 (Checksheet – Rà soát phiên 2) phần app: A1 một phiếu lỗi không chặn phiếu khác · A2 đọc bộ nhớ máy lỗi không làm mất hồ sơ
// · A3 tải lại toàn bộ đứt giữa chừng · A4 mở bằng PIN lúc máy chủ chậm rồi tự nối lại + tự gửi lại · A5 dọn hồ sơ cũ trên máy
// · A6 sửa phiếu đúng lúc đang gửi · A7 đồng hồ máy bị chỉnh lùi · A8 ảnh trong nháp phiếu
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, addUser, fakeJpegB64 } from '../helpers.mjs';

const NOW = '2026-10-28T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };

function seeded() {
  const env = freshServer({ now: NOW });
  ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  addUser(env, 'KT', 2, '583922');
  const day = new Set(env.rows('Templates').filter((t) => t.frequency === 'DAY' || t.frequency === 'SHIFT').map((t) => t.template_id));
  return { env, asgs: env.rows('Assignments').filter((a) => day.has(a.template_id)) };
}
async function login(page) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', 'KT');
  await page.fill('#pin', '583922');
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
  await page.waitForTimeout(800);
}
async function until(page, fn, arg, timeout = 15000) {
  const t0 = Date.now();
  for (;;) {
    if (await page.evaluate(fn, arg)) return;
    if (Date.now() - t0 > timeout) throw new Error('until: hết giờ chờ');
    await page.waitForTimeout(200);
  }
}
const openWith = async (fn, opt = {}) => {
  const s = seeded();
  const app = await openApp({ env: s.env, now: NOW, ...IPHONE, ...opt });
  try { await login(app.page); await fn({ ...s, app, page: app.page }); } finally { await app.close(); }
};
/** Xếp phiếu vào hàng chờ như màn kiểm (mọi mục Đạt / số 20) */
const queueRuns = (page, ids, opt = {}) => page.evaluate(async ({ ids, opt }) => {
  const { enqueue } = await import('./js/sync.js');
  const { byId, templateItems, currentShift } = await import('./js/data.js');
  const out = [];
  for (const id of ids) {
    const a = await byId('ASSIGNMENT', id), t = await byId('TEMPLATE', a.template_id), s = currentShift();
    const results = (await templateItems(t.template_id)).filter((x) => x.input_type === 'TEXT' || x.input_type === 'PASS_FAIL')
      .map((x) => (x.input_type === 'TEXT' ? { item_key: x.item_key, text: 'ok', note: '' } : { item_key: x.item_key, pass: true, note: '' }));
    const run_id = opt.run_id || crypto.randomUUID();
    await enqueue('check.submit', { run_id, assignment_id: id, template_revision: t.revision, work_date: s.work_date, shift: t.frequency === 'SHIFT' ? s.shift : '', results, note: opt.note || '' },
      { entity_type: 'RUN', entity_id: run_id, expected_version: 0, chain: true, merge: (o, n) => n });
    out.push(run_id);
  }
  return out;
}, { ids, opt });
const sync = (page) => page.evaluate(async () => { const r = await (await import('./js/app.js')).syncNow({ quiet: true }); return { ok: r.ok, code: r.code }; });
const queued = (page) => page.evaluate(async () => (await (await import('./js/sync.js')).queueItems()).map((o) => ({ id: o.entity_id, state: o.state })));
const count = (page, type) => page.evaluate(async (t) => (await (await import('./js/sync.js')).getRecords(t)).length, type);

test('A1 một phiếu bị lỗi máy chủ lặp lại: các phiếu sau vẫn được gửi, phiếu lỗi còn trong hàng chờ', () => openWith(async ({ env, asgs, page }) => {
  const bad = asgs[0].assignment_id;
  const real = env.g.executeWrite_;
  env.g.executeWrite_ = (ctx, o) => { if ((ctx.req.payload || {}).assignment_id === bad) throw new Error('hỏng'); return real(ctx, o); };
  const [first] = await queueRuns(page, asgs.slice(0, 3).map((a) => a.assignment_id));
  await sync(page);
  assert.equal(env.rows('Runs').filter((r) => asgs.slice(1, 3).some((a) => a.assignment_id === r.assignment_id)).length, 2, 'phiếu sau bị chặn');
  assert.deepEqual(await queued(page), [{ id: first, state: 'UNKNOWN' }]);
  env.g.executeWrite_ = real;
  await sync(page);
  assert.deepEqual(await queued(page), []);
}));

test('A2 đọc bộ nhớ máy lỗi lúc lấy thay đổi: không ghi đè mất hồ sơ, lần sau lấy lại đủ', () => openWith(async ({ env, asgs, page }) => {
  await queueRuns(page, [asgs[0].assignment_id]);
  await sync(page);
  const machines = await count(page, 'MACHINE');
  assert.ok(machines > 2);
  // Có thay đổi thiết bị trên máy chủ
  env.g.dbReset_();
  const m = env.rows('Machines')[0];
  env.g.withWriteLock_(() => { env.g.dbReset_(); const cur = env.g.findOne_('Machines', 'machine_id', m.machine_id); cur.name_vi = 'Tên mới'; delete cur.__row; env.g.systemWrite_([{ sheet: 'Machines', mode: 'update', row: cur }]); });
  await page.evaluate(() => {
    const p = IDBObjectStore.prototype, real = p.get;
    window.__fix = () => { p.get = real; };
    p.get = function (k) { if (k === 'MACHINE') throw new DOMException('Connection to Indexed Database server lost', 'UnknownError'); return real.call(this, k); };
  });
  await sync(page).catch(() => null);
  await page.evaluate(() => window.__fix());
  assert.equal(await count(page, 'MACHINE'), machines, 'mất danh sách thiết bị trên máy');
  await sync(page);
  const name = await page.evaluate(async (id) => (await (await import('./js/sync.js')).getRecords('MACHINE')).find((x) => x.machine_id === id).name_vi, m.machine_id);
  assert.equal(name, 'Tên mới');
}));

test('A3 tải lại toàn bộ đứt lúc đang ghi vào máy: dữ liệu cũ còn nguyên', () => openWith(async ({ page }) => {
  const before = await count(page, 'MACHINE');
  await page.evaluate(async () => {
    const p = IDBObjectStore.prototype, real = p.put;
    p.put = function (v, k) { if (k === 'MACHINE') throw new DOMException('hết chỗ', 'QuotaExceededError'); return real.call(this, v, k); };
    try { await (await import('./js/sync.js')).bootstrap(); } catch (e) { /* bộ nhớ máy lỗi */ }
    p.put = real;
  });
  assert.equal(await count(page, 'MACHINE'), before);
}));

test('A3b máy chủ trả mãi trang tiếp: báo lỗi, không coi như đã tải đủ', () => openWith(async ({ env, page }) => {
  const real = env.g.syncBootstrap_;
  env.g.HANDLERS_ && (env.g.HANDLERS_['sync.bootstrap'] = (ctx) => ({ ...real(ctx), records: {}, next_page_token: '6:0' }));
  const before = await count(page, 'MACHINE');
  const r = await page.evaluate(async () => (await import('./js/sync.js')).bootstrap());
  assert.equal(r.ok, false);
  assert.equal(await count(page, 'MACHINE'), before);
}));

test('A4 mở bằng PIN lúc máy chủ không tới được rồi mạng tốt lại (điện thoại vẫn báo có mạng): phiếu chờ tự gửi', async () => {
  const { env, asgs } = seeded();
  const app = await openApp({ env, now: NOW, ...IPHONE });
  try {
    const { page } = app;
    await login(page);
    await page.evaluate(async () => { (await import('./js/app.js')).app.offline = true; });
    await queueRuns(page, [asgs[0].assignment_id]);
    await app.context.clock.setFixedTime(new Date(Date.parse(NOW) + 180000));
    env.clock.offset += 180000;
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await until(page, async () => !(await (await import('./js/sync.js')).queueItems()).length, null, 8000);
    assert.equal(env.rows('Runs').filter((r) => r.assignment_id === asgs[0].assignment_id).length, 1);
  } finally { await app.close(); }
});

test('A4b gửi lỗi mạng lúc app đang mở: mỗi phút tự gửi lại; đang gõ thì để yên', () => openWith(async ({ env, asgs, page, app }) => {
  await page.context().setOffline(false);
  await queueRuns(page, [asgs[0].assignment_id]);
  const tick = () => page.evaluate(async () => (await import('./js/app.js')).retryQueued());
  const from = app.calls.length;
  await page.evaluate(() => { const i = document.createElement('input'); i.id = 'go'; document.body.append(i); i.focus(); });
  await tick();
  assert.ok(!app.calls.slice(from).includes('sync.pushMany'));
  await page.evaluate(() => document.getElementById('go').remove());
  await tick();
  assert.deepEqual(await queued(page), []);
  assert.equal(env.rows('Runs').filter((r) => r.assignment_id === asgs[0].assignment_id).length, 1);
}));

test('A5 hồ sơ quá số ngày giữ trên máy được dọn như bản tải mới; việc còn mở và chỉ số mới nhất giữ lại', () => openWith(async ({ page }) => {
  const r = await page.evaluate(async () => {
    const { idb } = await import('./js/core.js');
    const S = await import('./js/sync.js');
    const put = async (t, l) => idb.put('cs_data', 'records', t, [...(await S.getRecords(t)), ...l]);
    await put('RUN', [{ run_id: 'cu', work_date: '2026-07-01' }, { run_id: 'moi', work_date: '2026-10-20' }]);
    await put('ABNORMAL', [{ abnormal_id: 'mo', status: 'OPEN', work_date: '2026-07-01' }, { abnormal_id: 'xong', status: 'RESOLVED', work_date: '2026-07-01' }]);
    await put('METER_READING', [{ reading_id: 'r1', meter_id: 'm', status: 'VALID', measured_at: '2026-06-01T08:00:00+07:00' }, { reading_id: 'r2', meter_id: 'm', status: 'VALID', measured_at: '2026-07-01T08:00:00+07:00' }]);
    await S.setMeta('pruned_on', null);
    await S.pullChanges();
    const ids = async (t, k) => (await S.getRecords(t)).map((x) => x[k]);
    return { run: await ids('RUN', 'run_id'), ab: await ids('ABNORMAL', 'abnormal_id'), rd: await ids('METER_READING', 'reading_id') };
  });
  assert.ok(r.run.includes('moi') && !r.run.includes('cu'), JSON.stringify(r.run.slice(-3)));
  assert.ok(r.ab.includes('mo') && !r.ab.includes('xong'));
  assert.ok(r.rd.includes('r2') && !r.rd.includes('r1'));
}));

test('A6 lưu lại phiếu đúng lúc bản trước bắt đầu gửi: máy chủ có bản mới nhất, không mất sửa', () => openWith(async ({ env, asgs, page }) => {
  const id = asgs[0].assignment_id;
  for (let k = 0; k < 8; k++) {
    const rid = await page.evaluate(() => crypto.randomUUID());
    const asg = asgs[k % asgs.length].assignment_id;
    env.g.dbReset_();
    env.g.withWriteLock_(() => { for (const r of env.rows('Runs')) env.g.deleteWhere_('Runs', 'run_id', [r.run_id]); });
    await queueRuns(page, [asg], { run_id: rid, note: 'cũ' });
    await page.evaluate(async ({ k, rid }) => {
      const S = await import('./js/sync.js');
      const old = (await S.queueItems()).find((o) => o.entity_id === rid);
      const f = S.flushQueue();
      for (let i = 0; i < k * 3; i++) await new Promise((r) => (k % 2 ? setTimeout(r, 0) : queueMicrotask(r)));
      const e = S.enqueue('check.submit', { ...old.payload, note: 'mới' }, { entity_type: 'RUN', entity_id: rid, expected_version: 0, chain: true, merge: (o, n) => n });
      await Promise.all([f, e]);
      await S.flushQueue();
    }, { k, rid });
    const run = env.rows('Runs').find((r) => r.run_id === rid);
    assert.equal(run && run.note, 'mới', 'lần ' + k);
  }
  assert.ok(id);
}));

test('A6b mở lại phiếu vừa lưu để sửa, bản trước gửi xong trong lúc đang sửa: lưu được, không tự xung đột với mình', () => openWith(async ({ env, asgs, page }) => {
  const [rid] = await queueRuns(page, [asgs[0].assignment_id]);
  await page.evaluate((id) => { location.hash = '#/check/' + id; }, asgs[0].assignment_id);
  await page.waitForSelector('#ck-note');
  await sync(page); // bản trước gửi ở nền
  for (const x of await page.locator('.ci-inp').all()) await x.fill('20');
  for (const g of await page.locator('.ci-opts').all()) if (!(await g.locator('.opt.on').count())) await g.locator('.opt').first().click();
  for (const ci of await page.locator('.ci.st-fail').all()) await ci.locator('.ci-note textarea').fill('ghi chú');
  await page.fill('#ck-note', 'sửa lại');
  await page.click('#ck-save');
  await page.waitForFunction(() => location.hash.startsWith('#/today'));
  await until(page, async () => !(await (await import('./js/sync.js')).queueItems()).some((o) => o.state === 'QUEUED' || o.state === 'SENDING'));
  assert.deepEqual(await queued(page), []);
  const run = env.rows('Runs').find((r) => r.run_id === rid);
  assert.equal(run.note, 'sửa lại');
  assert.equal(run.record_version, 2);
}));

test('A7 đồng hồ điện thoại bị chỉnh lùi giữa lúc lưu phiếu và ảnh: ảnh vẫn đi sau phiếu', () => openWith(async ({ env, app, asgs, page }) => {
  const [rid] = await queueRuns(page, [asgs[0].assignment_id]);
  await app.context.clock.setFixedTime(new Date(Date.parse(NOW) - 600000));
  await page.evaluate(async ({ rid, b64 }) => {
    const id = crypto.randomUUID();
    await (await import('./js/sync.js')).enqueue('doc.upload', { document_id: id, entity_type: 'RUN', entity_id: rid, item_key: 'x', kind: 'PHOTO_CHECK', mime_type: 'image/jpeg', content_b64: b64, thumb_b64: b64 }, { entity_type: 'DOCUMENT', entity_id: id, parent_id: rid });
  }, { rid, b64: fakeJpegB64() });
  await sync(page);
  assert.deepEqual(await queued(page), []);
  assert.equal(env.rows('Documents').filter((d) => d.entity_id === rid).length, 1);
}));

test('A7b đồng bộ lúc vừa qua nửa đêm, máy chủ còn 23:59: điện thoại không bị giữ ở "hôm qua"', () => openWith(async ({ env, app, page }) => {
  env.clock.offset += Date.parse('2026-10-28T23:59:00+07:00') - Date.parse(NOW);
  await app.context.clock.setFixedTime(new Date('2026-10-29T00:01:00+07:00'));
  const off = await page.evaluate(async () => {
    const r = await (await import('./js/sync.js')).pullChanges();
    return [r.ok, (await import('./js/core.js')).session.settings.__today_offset_days];
  });
  assert.deepEqual(off, [true, 0]);
}));

test('A8 chụp ảnh trong phiếu rồi app bị tải lại (iPhone tắt app, lên bản mới): ảnh còn trong nháp và được gửi', () => openWith(async ({ env, asgs, page }) => {
  await page.evaluate((id) => { location.hash = '#/check/' + id; }, asgs[0].assignment_id);
  await page.waitForSelector('.ci');
  const jpg = await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 80; c.height = 60; c.getContext('2d').fillRect(0, 0, 40, 40); return c.toDataURL('image/jpeg').split(',')[1]; });
  await page.locator('[data-addnote]').first().click();
  await page.locator('.ci-note textarea').first().fill('rò nhẹ');
  await page.locator('input[data-photo]').first().setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') });
  await page.waitForFunction(() => /1/.test((document.querySelector('.ci-photo .muted') || {}).textContent || ''));
  await page.waitForTimeout(700);
  await page.reload();
  await page.waitForSelector('.ci', { timeout: 20000 });
  await page.waitForFunction(() => /1/.test((document.querySelector('.ci-photo .muted') || {}).textContent || ''), null, { timeout: 4000 });
  for (const x of await page.locator('.ci-inp').all()) await x.fill('20');
  for (const g of await page.locator('.ci-opts').all()) await g.locator('.opt').first().click();
  for (const ci of await page.locator('.ci.st-fail').all()) await ci.locator('.ci-note textarea').fill('ghi chú');
  await page.click('#ck-save');
  await page.waitForFunction(() => location.hash.startsWith('#/today'));
  await until(page, async () => !(await (await import('./js/sync.js')).queueItems()).length);
  assert.equal(env.rows('Documents').length, 1);
}));
