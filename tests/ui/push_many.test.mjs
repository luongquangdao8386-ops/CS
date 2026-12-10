// d1.26 Lưu phiếu nhanh: hàng chờ gửi gộp (sync.pushMany — một lượt gọi cho nhiều phiếu, kèm thay đổi nên khỏi gọi sync.changes);
// phiếu lưu trong lúc app đang gửi phiếu trước được gửi luôn trong lượt đó (trước đây nằm "Đã lưu trên máy" chờ lượt đồng bộ sau);
// máy chủ chưa cập nhật Code.gs (không có sync.pushMany) → app tự gửi từng phiếu như cũ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, addUser } from '../helpers.mjs';

const NOW = '2026-10-28T08:10:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };

function seeded() {
  const env = freshServer({ now: NOW });
  ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  addUser(env, 'KT', 2, '583922');
  const day = new Set(env.rows('Templates').filter((t) => t.frequency === 'DAY' || t.frequency === 'SHIFT').map((t) => t.template_id));
  const asgs = env.rows('Assignments').filter((a) => day.has(a.template_id));
  return { env, asgs };
}
async function login(page) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', 'KT');
  await page.fill('#pin', '583922');
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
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
async function saveCard(page, asg) {
  await go(page, '#/check/' + asg.assignment_id);
  await fill(page, '20');
  await page.click('#ck-save');
  await page.waitForFunction(() => location.hash.startsWith('#/today'));
}
async function until(page, fn, timeout = 15000) {
  const t0 = Date.now();
  for (;;) {
    if (await page.evaluate(fn)) return;
    if (Date.now() - t0 > timeout) throw new Error('until: hết giờ chờ');
    await page.waitForTimeout(200);
  }
}
const queueEmpty = async () => (await import('./js/sync.js')).queueItems().then((l) => !l.length);
const runsOf = (env, asgs) => env.rows('Runs').filter((r) => asgs.some((a) => a.assignment_id === r.assignment_id));

test('iPhone: lưu 3 phiếu khi mất mạng → có mạng gửi cả 3 trong một lượt sync.pushMany, không gọi sync.push/sync.changes; Hôm nay hết "Đã lưu trên máy"', async () => {
  const { env, asgs } = seeded();
  assert.ok(asgs.length >= 3, 'mẫu có ≥ 3 máy theo ngày/ca');
  const pick = asgs.slice(0, 3);
  const app = await openApp({ env, now: NOW, ...IPHONE });
  try {
    const { page } = app;
    await login(page);
    await page.waitForTimeout(800);
    await app.offline(true);
    for (const a of pick) await saveCard(page, a);
    assert.equal(runsOf(env, pick).length, 0);
    const from = app.calls.length;
    await app.offline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await until(page, queueEmpty);
    assert.equal(runsOf(env, pick).length, 3);
    const sent = app.calls.slice(from);
    assert.equal(sent.filter((a) => a === 'sync.pushMany').length, 1, sent.join(','));
    assert.ok(!sent.includes('sync.push'), sent.join(','));
    await page.waitForTimeout(800);
    assert.ok(!app.calls.slice(from).includes('sync.changes'), 'thay đổi đi kèm phản hồi gửi gộp: ' + app.calls.slice(from).join(','));
    await go(page, '#/today');
    await page.waitForSelector('.view');
    await page.waitForTimeout(500);
    assert.doesNotMatch(await page.textContent('.view'), /Đã lưu trên máy/);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: máy chủ chậm — lưu phiếu thứ hai trong lúc đang gửi phiếu đầu → cả hai lên máy chủ trong cùng lượt đồng bộ', async () => {
  const { env, asgs } = seeded();
  const pick = asgs.slice(0, 2);
  const app = await openApp({ env, now: NOW, ...IPHONE, delays: { 'sync.pushMany': 2500 } });
  try {
    const { page } = app;
    await login(page);
    await page.waitForTimeout(800);
    await saveCard(page, pick[0]);
    await saveCard(page, pick[1]); // phiếu đầu vẫn đang gửi (máy chủ trả sau 2,5 giây)
    await until(page, queueEmpty, 20000);
    assert.equal(runsOf(env, pick).length, 2);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: máy chủ chưa dán Code.gs mới (không có sync.pushMany) → app tự gửi từng phiếu bằng sync.push', async () => {
  const { env, asgs } = seeded();
  delete env.g.ACTION_REGISTRY['sync.pushMany'];
  const pick = asgs.slice(0, 2);
  const app = await openApp({ env, now: NOW, ...IPHONE });
  try {
    const { page } = app;
    await login(page);
    await page.waitForTimeout(800);
    await app.offline(true);
    for (const a of pick) await saveCard(page, a);
    const from = app.calls.length;
    await app.offline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await until(page, queueEmpty);
    assert.equal(runsOf(env, pick).length, 2);
    const sent = app.calls.slice(from);
    assert.equal(sent.filter((a) => a === 'sync.push').length, 2, sent.join(','));
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

// d1.28: phiếu rời hàng chờ (máy chủ đã lưu) thì lượt kiểm máy chủ trả về được ghi ngay vào hồ sơ trên máy — trước đây phải đợi
// lấy thay đổi (sync.changes) xong; trong lúc đó / khi lấy thay đổi lỗi, Hôm nay hiện lại "Chưa kiểm" (người dùng báo 10/12/2026)
test('iPhone: lấy thay đổi chậm/lỗi — phiếu đã lưu máy chủ vẫn là Đã kiểm, không quay về "Chưa kiểm"', async () => {
  const { env, asgs } = seeded();
  const pick = asgs.slice(0, 3);
  env.g.syncChanges_ = () => { throw new Error('giả lập lấy thay đổi hỏng'); };
  const app = await openApp({ env, now: NOW, ...IPHONE, delays: { 'sync.pushMany': 1200, 'sync.changes': 60000 } });
  try {
    const { page } = app;
    await login(page);
    await page.waitForTimeout(800);
    for (const a of pick) await saveCard(page, a);
    await until(page, queueEmpty, 30000);
    assert.equal(runsOf(env, pick).length, 3);
    const ids = pick.map((a) => a.assignment_id);
    const states = await page.evaluate(async (ids) => {
      const { dueList, invalidate } = await import('./js/data.js');
      invalidate();
      const l = await dueList({ all: true });
      return ids.map((id) => (l.find((d) => d.asg.assignment_id === id) || {}).state);
    }, ids);
    for (const s of states) assert.ok(s && !['TODO', 'LOCAL', 'SENDFAIL'].includes(s.key), JSON.stringify(states));
    // Màn Hôm nay tự vẽ lại sau khi gửi: không còn "Đã lưu trên máy", ba máy không nằm ở Chưa kiểm
    await page.waitForTimeout(800);
    assert.doesNotMatch(await page.textContent('.view'), /Đã lưu trên máy/);
    assert.deepEqual(app.consoleErrors.filter((e) => !/giả lập/.test(e)), []);
  } finally { await app.close(); }
});
