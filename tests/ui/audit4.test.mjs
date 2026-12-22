// d1.49 (Checksheet – Rà soát phiên 4) phần app: V1 tuần nối hai tháng khi một tháng đã chốt · V2 máy chuyển khu vực sau khi chốt / xác nhận
// · V3 xác nhận ngày khi một khu vực đã chốt · V4 phiếu bị máy chủ từ chối không che kỳ bỏ sót · V5 chốt tháng khi ca cuối chưa hết
// · V6 lý do bỏ sót rồi phiếu gửi muộn · V7 bớt ca sau khi chốt · V8 nhắc lịch bảo dưỡng của máy đã ngừng
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { deptSetup, meFeed, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const run = async (s, now, fn, view = IPHONE) => {
  s.at(now);
  const app = await openApp({ env: s.env, now, ...view });
  const { page } = app;
  try {
    await page.waitForSelector('#emp', { timeout: 15000 });
    await page.fill('#emp', OWNER_CODE); await page.fill('#pin', OWNER_PIN); await page.click('#login-btn');
    await page.waitForSelector('.grid9, .home-web', { timeout: 20000 });
    await page.waitForTimeout(600);
    await fn(page, app);
    assert.deepEqual(app.consoleErrors.filter((x) => !/ERR_INTERNET|Failed to load/.test(x)), []);
  } finally { await app.close(); }
};
const sync = (page) => page.evaluate(async () => (await (await import('./js/app.js')).syncNow({ quiet: true })).ok);
/** Danh sách ở Chờ xử lý (js/data.js): fn = openAbnormals | missedPeriods | unconfirmedDays */
const missed = (page) => page.evaluate(async () => (await (await import('./js/data.js')).missedPeriods()).map((x) => [x.mac.machine_code, x.period_key, x.work_date]));
const days = (page) => page.evaluate(async () => (await (await import('./js/data.js')).unconfirmedDays()).map((x) => x.work_date));
const abn = (page) => page.evaluate(async () => (await (await import('./js/data.js')).openAbnormals()).map((x) => x.period_key));
/** Bảng tháng của app: [{ca, kỳ: trạng thái}] */
const model = (page, m, ym) => page.evaluate(async ([mid, y]) => {
  const M = await import('./js/pages/month.js');
  const d = await M.monthData(mid, y);
  if (!d.ok) return d.code;
  return M.monthModel(d, y).map((g) => ({ shift: g.shift, cols: Object.fromEntries(g.cols.map((c) => [c.key, c.state])), missed: g.cols.filter((c) => c.missed).map((c) => c.key) }));
}, [m, ym]);
const openCheck = async (page, asg, d) => { await go(page, '#/'); await page.waitForSelector('.grid9, .home-web'); await go(page, `#/check/${asg}?d=${d}`); await page.waitForSelector('.check-page'); };
const fillPin = async (page) => { await page.waitForSelector('.pin-input', { timeout: 6000 }); await page.fill('.pin-input', OWNER_PIN); await page.click('.modal .btn.primary'); };

test('V1a tháng 12 đã chốt, tuần W53 bỏ sót: vẫn hiện ở Chờ xử lý, ghi được lý do; Bảng tháng 12 giữ ô trống như lúc chốt', async () => {
  const s = deptSetup('2026-12-21T08:00:00+07:00'), t = s.tpl('WEEK', ['TB-0007']);
  ok(s.check(t, 'TB-0007', '2026-12-22'));
  s.at('2027-01-01T09:00:00+07:00');
  ok(s.owner.write('month.lock', { ym: '2026-12' }));
  await run(s, '2027-01-05T09:00:00+07:00', async (page) => {
    assert.deepEqual((await missed(page)).map((x) => x[1]), ['2026-W53'], 'W53 biến mất khỏi Chờ xử lý');
    assert.equal((await model(page, s.mac('TB-0007'), '2026-12'))[0].cols['2026-W53'], '');
    assert.equal((await model(page, s.mac('TB-0007'), '2027-01'))[0].cols['2026-W53'], 'MISSED');
    await go(page, '#/pending');
    await page.click('[data-tab="missed"]');
    await page.click('[data-reason]');
    await page.fill('#ask-text', 'Nghỉ Tết dương lịch');
    await page.click('.modal .btn.primary');
    await page.waitForFunction(() => !document.querySelector('[data-reason]'), null, { timeout: 8000 });
    assert.equal(s.env.rows('MissedReasons')[0].work_date.slice(0, 7), '2027-01');
  });
});

test('V1b lượt W53 đã in trong tháng 12 rồi chốt: mở lại chỉ xem, ghi rõ tháng 12 đã chốt', async () => {
  const s = deptSetup('2026-12-21T08:00:00+07:00'), t = s.tpl('WEEK', ['TB-0007']);
  s.at('2027-01-02T09:00:00+07:00');
  ok(s.check(t, 'TB-0007', '2027-01-02', 75));
  s.at('2027-01-03T09:00:00+07:00');
  ok(s.owner.write('month.lock', { ym: '2026-12' }));
  await run(s, '2027-01-03T10:00:00+07:00', async (page) => {
    await openCheck(page, t.asg['TB-0007'], '2027-01-03');
    assert.equal(await page.locator('#ck-save').count(), 0, 'còn nút Lưu, bấm sẽ bị máy chủ từ chối');
    assert.ok((await page.textContent('.check-page')).includes('12/2026'));
    assert.deepEqual(await abn(page), ['2026-W53'], 'Không đạt vẫn xử lý được');
  });
});

test('V2 máy chuyển khu vực sau khi chốt / xác nhận: app khóa đúng tháng, đúng ngày cũ; tháng mới bình thường', async () => {
  const s = deptSetup('2026-12-28T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007', 'TB-0031']);
  ok(s.check(t, 'TB-0007', '2026-12-28', 75)); ok(s.check(t, 'TB-0031', '2026-12-28'));
  s.at('2027-01-01T09:00:00+07:00');
  ok(s.check(t, 'TB-0007', '2027-01-01'));
  ok(s.owner.write('month.lock', { ym: '2026-12', area_ids: ['loc-a'] }));
  ok(s.owner.write('day.confirm', { work_date: '2027-01-01', area_ids: ['loc-a'] }));
  s.move('TB-0007', 'loc-b');
  await run(s, '2027-01-02T09:00:00+07:00', async (page) => {
    assert.deepEqual(await abn(page), [], 'Không đạt của tháng đã chốt hiện lại');
    assert.deepEqual((await missed(page)).filter((x) => x[0] === 'TB-0007'), []);
    assert.deepEqual((await missed(page)).filter((x) => x[0] === 'TB-0031').map((x) => x[1]), ['2027-01-01', '2026-12-31', '2026-12-30', '2026-12-29']);
    await openCheck(page, t.asg['TB-0007'], '2026-12-29');
    assert.ok((await page.textContent('.banner.warn')).includes('12/2026'));
    await openCheck(page, t.asg['TB-0007'], '2027-01-01');
    assert.equal(await page.locator('#ck-unlock').count(), 1, 'ngày đã xác nhận mở khóa mất');
    await openCheck(page, t.asg['TB-0007'], '2027-01-02');
    assert.equal(await page.locator('#ck-save').count(), 1);
    await go(page, `#/month?m=${s.mac('TB-0007')}&ym=2026-12`);
    await page.waitForSelector('.lock-badge');
    // Bỏ xác nhận từ phiếu của máy đã chuyển: đúng dòng xác nhận khu vực cũ
    await openCheck(page, t.asg['TB-0007'], '2027-01-01');
    await page.click('#ck-unlock');
    await page.fill('#uc-reason', 'kiểm lại');
    await page.click('.modal .btn.primary');
    await fillPin(page);
    await page.waitForSelector('#ck-save', { timeout: 8000 });
  });
});

test('V3 một khu vực đã chốt tháng: xác nhận ngày cho phần còn lại xong thì hết việc ở Chờ xử lý', async () => {
  const s = deptSetup('2026-12-30T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007', 'TB-0031']);
  ok(s.check(t, 'TB-0007', '2026-12-30')); ok(s.check(t, 'TB-0031', '2026-12-30'));
  s.at('2027-01-02T09:00:00+07:00');
  ok(s.owner.write('month.lock', { ym: '2026-12', area_ids: ['loc-a'] }));
  await run(s, '2027-01-02T09:10:00+07:00', async (page) => {
    assert.deepEqual(await days(page), ['2026-12-30']);
    await go(page, '#/pending');
    await page.click('[data-tab="days"]');
    await page.click('[data-confirm="2026-12-30"]');
    await page.click('.modal .btn.primary');
    await fillPin(page);
    await page.waitForFunction(() => !document.querySelector('[data-confirm]'), null, { timeout: 8000 });
    assert.deepEqual(await days(page), []);
    assert.deepEqual(s.env.rows('DayConfirms').map((c) => c.area_id), ['loc-b']);
  });
});

test('V4 phiếu ghi bù bị máy chủ từ chối: kỳ đó vẫn ở Bỏ sót để ghi lý do', async () => {
  const s = deptSetup('2026-12-21T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007']);
  await run(s, '2026-12-22T09:00:00+07:00', async (page) => {
    assert.deepEqual((await missed(page)).map((x) => x[1]), ['2026-12-21']);
    await openCheck(page, t.asg['TB-0007'], '2026-12-21');
    await page.fill('#v-0', '50');
    ok(s.owner.write('day.confirm', { work_date: '2026-12-21' })); // Trưởng bộ phận khác vừa xác nhận ngày
    await page.click('#ck-save');
    await page.waitForTimeout(1500);
    await sync(page);
    const q = await page.evaluate(async () => (await (await import('./js/sync.js')).queueItems()).map((o) => o.state));
    assert.deepEqual(q, ['REJECTED']);
    assert.deepEqual((await missed(page)).map((x) => x[1]), ['2026-12-21'], 'kỳ bỏ sót bị phiếu kẹt che mất');
  });
});

test('V5 02:00 ngày 01: tháng cũ chưa hết ngày làm việc cuối → chưa có nút Chốt tháng; sau 06:00 thì có', async () => {
  const s = deptSetup('2026-12-31T23:00:00+07:00'); s.tpl('DAY', ['TB-0007']);
  for (const [now, n] of [['2027-01-01T02:00:00+07:00', 0], ['2027-01-01T06:10:00+07:00', 1]]) {
    await run(s, now, async (page) => {
      await go(page, '#/reports/dossier?ym=2026-12');
      await page.waitForSelector('#ds-lock .badge');
      assert.equal(await page.locator('#ds-lock-btn').count(), n, now);
    }, WEB);
  }
});

test('V6 ghi lý do bỏ sót rồi phiếu của kỳ đó gửi muộn: Bảng tháng coi là đã kiểm, không còn dòng lý do', async () => {
  const s = deptSetup('2026-12-21T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007']);
  s.at('2026-12-22T08:00:00+07:00');
  ok(s.owner.write('missed.reason', { missed_id: uuid(), assignment_id: t.asg['TB-0007'], work_date: '2026-12-21', reason_vi: 'Quên kiểm' }));
  ok(s.check(t, 'TB-0007', '2026-12-21'));
  await run(s, '2026-12-22T09:00:00+07:00', async (page) => {
    const g = (await model(page, s.mac('TB-0007'), '2026-12'))[0];
    assert.equal(g.cols['2026-12-21'], 'DONE');
    assert.deepEqual(g.missed, []);
  });
});

test('V7 bớt ca 3 sau khi chốt: Bảng tháng đã chốt vẫn đủ 3 ca, kỳ bỏ sót như lúc chốt', async () => {
  const s = deptSetup('2026-12-28T08:00:00+07:00'), t = s.tpl('SHIFT', ['TB-0007'], { shifts: '1,2,3' });
  ok(s.check(t, 'TB-0007', '2026-12-28', 50, { shift: '1' }));
  s.at('2027-01-02T09:00:00+07:00');
  ok(s.owner.write('month.lock', { ym: '2026-12' }));
  ok(s.owner.write('settings.edit', { changes: { shifts_json: [{ no: 1, start: '07:00', end: '15:00' }, { no: 2, start: '15:00', end: '23:00' }] }, reason: 'bỏ ca 3' }));
  await run(s, '2027-01-02T10:00:00+07:00', async (page) => {
    const g = await model(page, s.mac('TB-0007'), '2026-12');
    assert.deepEqual(g.map((x) => x.shift), ['1', '2', '3']);
    assert.equal(g[2].cols['2026-12-31#3'], 'MISSED');
  });
});

test('V8 biểu bảo dưỡng chỉ còn gán cho máy đã ngừng: Chờ xử lý không nhắc xếp lịch năm mới', async () => {
  const s = deptSetup('2026-12-21T08:00:00+07:00');
  s.tpl('DAY', ['TB-0007'], { form_code: 'KB-01', items: [{ name_vi: 'Rò rỉ', input_type: 'PASS_FAIL' }, { name_vi: 'Vệ sinh lọc', input_type: 'PASS_FAIL', required: false, cycle: 'M' }] });
  const gaps = (page) => page.evaluate(async () => (await (await import('./js/data.js')).yearPrepGaps()).filter((x) => x.kind === 'PM').map((x) => x.codes));
  const f = meFeed({ rev: 'r9' });
  s.link.feed = { ...f, equipment: f.equipment.map((q) => (q.equipment_code === 'TB-0007' ? { ...q, status: 'RETIRED' } : q)) };
  s.env.g.dbReset_(); s.env.g.syncMachines_(true);
  await run(s, '2026-12-21T09:00:00+07:00', async (page) => assert.deepEqual(await gaps(page), []));
});
