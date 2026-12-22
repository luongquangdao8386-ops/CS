// d1.50 (Checksheet – Rà soát phiên 5) phần app: Y1 xem trước Hồ sơ tháng khớp máy chủ · Y2 lọc biểu của máy trước còn dính khi mở máy khác,
// lọc một biểu thì bất thường, số Không đạt chỉ của biểu đó · Y3 bấm chuyển tháng nhanh, tháng cũ trả lời muộn không đè tháng đang chọn
// · Y4 Excel: bỏ sót có lý do, bất thường theo ngày, số nhỏ đủ chữ số · Y5 biểu tuần có bảo dưỡng: xem trước, PDF cùng số dòng, cùng ô
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openApp } from './harness.mjs';
import { deptSetup, userClient, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const run = async (s, now, fn, extra = {}) => {
  s.at(now);
  const app = await openApp({ env: s.env, now, ...WEB, ...extra });
  const { page } = app;
  try {
    await page.waitForSelector('#emp', { timeout: 15000 });
    await page.fill('#emp', OWNER_CODE); await page.fill('#pin', OWNER_PIN); await page.click('#login-btn');
    await page.waitForSelector('.grid9, .home-web', { timeout: 20000 });
    await page.waitForTimeout(600);
    await fn(page, app);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
};
const paper = (page) => page.textContent('.rp-paper');

test('Y1 Hồ sơ tháng: số thiết bị xem trước khớp máy chủ — máy đã chuyển khu vực sau khi chốt, máy gán sau tháng đó', async () => {
  const s = deptSetup('2026-11-03T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007', 'TB-0031']);
  ok(s.check(t, 'TB-0007', '2026-11-03')); ok(s.check(t, 'TB-0031', '2026-11-03'));
  s.at('2026-12-02T08:00:00+07:00');
  ok(s.owner.write('month.lock', { ym: '2026-11', area_ids: ['loc-a'] }));
  s.move('TB-0007', 'loc-b');
  ok(s.owner.write('assignment.edit', { assignment_id: uuid(), machine_id: s.mac('TB-0008'), template_id: t.tid }));
  await run(s, '2026-12-05T08:00:00+07:00', async (page) => {
    for (const area of ['loc-a', 'loc-b']) {
      const want = ok(s.owner.call('dossier.start', { ym: '2026-11', area_id: area })).data.sections.map((x) => x.code).sort();
      await go(page, '#/reports/dossier');
      await page.waitForSelector('#ds-a');
      await page.selectOption('#ds-a', area);
      await page.waitForFunction((a) => document.querySelector('#ds-a')?.value === a && document.querySelector('#ds-hist'), area);
      await page.waitForTimeout(200);
      const got = (await page.$$eval('.ds-list li strong', (l) => l.map((x) => x.textContent))).sort();
      assert.deepEqual(got, want, area);
    }
  });
});

test('Y2 Báo cáo: mở máy khác không giữ lọc biểu của máy trước; lọc một biểu thì bất thường và số Không đạt chỉ của biểu đó (như PDF)', async () => {
  const s = deptSetup('2026-12-21T08:00:00+07:00');
  const a = s.tpl('DAY', ['TB-0007', 'TB-0008'], { name_vi: 'Biểu ngày' }), b = s.tpl('WEEK', ['TB-0007'], { name_vi: 'Biểu tuần' });
  ok(s.check(a, 'TB-0007', '2026-12-21', 71)); ok(s.check(b, 'TB-0007', '2026-12-21', 82)); ok(s.check(a, 'TB-0008', '2026-12-21', 51));
  await run(s, '2026-12-21T09:00:00+07:00', async (page) => {
    await go(page, '#/reports?m=' + s.mac('TB-0007'));
    await page.waitForSelector('.rp-paper');
    await page.selectOption('#rp-t', b.tid);
    await page.waitForFunction(() => /W52/.test(document.querySelector('.rp-paper .mgrid')?.textContent || '') && document.querySelectorAll('.rp-paper .mgrid').length === 1);
    const txt = await paper(page);
    assert.ok(txt.includes('82 °C') && !txt.includes('71 °C'), 'bất thường của biểu khác');
    assert.match(await page.textContent('.rp-paper .paper-sumline'), /Không đạt[^0-9]*1\b/);
    await go(page, '#/reports?m=' + s.mac('TB-0008'));
    await page.waitForFunction(() => /TB-0008/.test(document.querySelector('.rp-paper')?.textContent || ''));
    assert.equal(await page.locator('.rp-paper .mgrid').count(), 1, 'bảng trống vì còn lọc biểu của máy trước');
  });
});

test('Y3 Báo cáo, Bảng tháng, Kế hoạch – Thực hiện: chuyển kỳ nhanh, kỳ trước trả lời muộn không đè kỳ đang chọn', async () => {
  const s = deptSetup('2026-10-05T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007'], { items: [
    { name_vi: 'Nhiệt độ', input_type: 'NUMBER', unit: '°C', std_type: 'MAX', std_max: 60 },
    { name_vi: 'Vệ sinh lọc', input_type: 'CHOICE', required: false, cycle: 'W', choices_json: [{ code: 'OK', sym: '✓', vi: 'Đạt', zh: '正常', result: 'OK' }, { code: 'NG', sym: '✗', vi: 'Hỏng', zh: '异常', result: 'FAIL' }] }] });
  ok(s.check(t, 'TB-0007', '2026-10-05'));
  await run(s, '2026-12-21T09:00:00+07:00', async (page) => {
    for (const [h, prev, next, body] of [['#/reports?m=' + s.mac('TB-0007'), '#rp-prev', '#rp-next', '.rp-paper'], ['#/month?m=' + s.mac('TB-0007'), '#mo-prev', '#mo-next', '.mgrid']]) {
      await go(page, h);
      await page.waitForSelector(body);
      await page.click(prev); // 11/2026: hỏi máy chủ (chậm)
      await page.click(next); // 12/2026: dữ liệu trên máy
      await page.waitForSelector(body);
      await page.waitForTimeout(2200);
      assert.match(await page.textContent('.month-nav strong'), /12\/2026/, h);
      if (body === '.rp-paper') assert.match(await page.textContent('.paper-meta-r'), /12\/2026/);
    }
  }, { delays: { 'check.month': 1200 } });
  await run(s, '2027-01-10T09:00:00+07:00', async (page) => {
    await go(page, '#/reports/pm?y=2027');
    await page.waitForSelector('.pm-h', { timeout: 10000 });
    await page.selectOption('#pr-y', '2028'); // hỏi máy chủ (chậm)
    await page.waitForTimeout(200);
    await page.selectOption('#pr-y', '2027'); // vừa tải, có sẵn
    await page.waitForTimeout(2200);
    assert.equal(await page.inputValue('#pr-y'), '2027');
    assert.match(await page.textContent('.pm-h'), /2027/);
  }, { delays: { 'pm.report': 1200 } });
});

test('Y4 Excel: kỳ bỏ sót có lý do ghi "–" như PDF, bất thường theo thứ tự ngày, số nhỏ giữ đủ chữ số và vẫn là số', async () => {
  const s = deptSetup('2026-12-17T08:00:00+07:00');
  const t = s.tpl('DAY', ['TB-0007'], { items: [{ name_vi: 'Dòng rò', input_type: 'NUMBER', unit: 'A', std_type: 'MAX', std_max: 0.00125 }] });
  s.at('2026-12-20T09:00:00+07:00');
  ok(s.check(t, 'TB-0007', '2026-12-20', 0.0014, { results: [{ item_key: t.key, value: 0.0014, note: 'x' }] })); ok(s.check(t, 'TB-0007', '2026-12-19', 0.00126, { results: [{ item_key: t.key, value: 0.00126, note: 'x' }] }));
  s.at('2026-12-21T09:00:00+07:00');
  ok(s.check(t, 'TB-0007', '2026-12-21', 0.0004));
  ok(s.owner.write('missed.reason', { missed_id: uuid(), assignment_id: t.asg['TB-0007'], work_date: '2026-12-18', reason_vi: 'Dừng máy' }));
  const errs = s.env.rows('Runs').length; assert.equal(errs, 3);
  await run(s, '2026-12-21T10:00:00+07:00', async (page) => {
    await go(page, '#/reports?m=' + s.mac('TB-0007'));
    await page.waitForSelector('.rp-paper .mgrid');
    await page.click('#rp-xlsx');
    await page.waitForSelector('#of-open');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#of-open')]);
    const wb = await page.evaluate((b) => { const X = window.XLSX, w = X.read(b, { type: 'base64' }); return w.SheetNames.map((n) => X.utils.sheet_to_json(w.Sheets[n], { header: 1, defval: '' })); }, fs.readFileSync(await dl.path()).toString('base64'));
    const row = wb[0].find((r) => String(r[0]).startsWith('Dòng rò'));
    assert.equal(row[1], '≤ 0,00125 A');
    assert.deepEqual(row.slice(2 + 16, 2 + 21), ['–', '–', 0.00126, 0.0014, 0.0004]);
    assert.deepEqual(wb[1].filter((r) => /^\d\d\//.test(r[0])).map((r) => r[0]), ['19/12/2026', '20/12/2026']);
  });
});

test('Y5 xem trước = PDF: cùng số dòng phần A, phần B, cùng ô có số / bỏ sót / ngày kế hoạch (biểu ngày, biểu tuần có bảo dưỡng)', async () => {
  const s = deptSetup('2026-12-07T08:00:00+07:00');
  const pm = (n, c) => ({ name_vi: n, input_type: 'CHOICE', required: false, cycle: c, choices_json: [{ code: 'OK', sym: '✓', vi: 'Đạt', zh: '正常', result: 'OK' }, { code: 'NG', sym: '✗', vi: 'Hỏng', zh: '异常', result: 'FAIL' }] });
  const tpls = [];
  for (const f of ['DAY', 'WEEK']) {
    const t = s.tpl(f, ['TB-0007'], { items: [{ name_vi: 'Nhiệt độ', input_type: 'NUMBER', std_type: 'MAX', std_max: 60 }, pm('Thay dầu', 'Y'), pm('Vệ sinh lọc', 'W')] });
    const keys = s.env.rows('TemplateItems').filter((x) => x.template_id === t.tid).sort((x, y) => x.step_no - y.step_no).map((x) => x.item_key);
    const tp = s.env.rows('Templates').find((x) => x.template_id === t.tid);
    ok(s.owner.write('template.edit', { template_id: t.tid, name_vi: tp.name_vi, plan_json: { v: 1, items: { [keys[1]]: ['2027-03-05'], [keys[2]]: ['2026-12-04', '2026-12-11', '2026-12-18'] } } }, { expected_version: tp.record_version }));
    s.at('2026-12-11T09:00:00+07:00');
    ok(s.owner.write('check.submit', { run_id: uuid(), assignment_id: t.asg['TB-0007'], template_revision: 1, work_date: '2026-12-11', results: [{ item_key: t.key, value: 50 }, { item_key: keys[2], choice: 'OK' }] }));
    tpls.push(t);
  }
  s.at('2026-12-21T09:00:00+07:00');
  const md = s.md('TB-0007', '2026-12');
  await run(s, '2026-12-21T09:00:00+07:00', async (page) => {
    for (const t of tpls) {
      const g = s.env.g.monthGrid_(md, md.templates.find((x) => x.template_id === t.tid), '', { list: [], map: {} });
      const pdf = g.rows.map((r, i) => [r, g.colors[i]]).filter(([r]) => /^B?\d/.test(r[0])).map(([r, c]) => r.slice(3).map((x, j) => (x ? x : /^B/.test(r[0]) && !(c[3 + j] && c[3 + j].bg) ? 'KH' : '')).join('|'));
      const app = await page.evaluate(async ([mid, tid]) => {
        const M = await import('./js/pages/month.js');
        const d = await M.monthData(mid, '2026-12'), m = M.monthModel(d, '2026-12', { templateId: tid })[0];
        const box = document.createElement('div'); box.innerHTML = M.gridHtml(m);
        return [...box.querySelectorAll('tbody tr')].filter((tr) => !tr.matches('.gc-foot, .grid-sec')).map((tr) => [...tr.querySelectorAll('td.gc')].map((td) => td.textContent.trim() || (td.classList.contains('pm-plan') ? 'KH' : '')).join('|'));
      }, [s.mac('TB-0007'), t.tid]);
      assert.deepEqual(app, [...pdf]);
    }
  });
});

test('Y6 hai người kiểm trùng chữ cuối tên: hàng Người kiểm trên app phân biệt được, chữ y như PDF', async () => {
  const s = deptSetup('2026-12-21T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007']);
  ok(s.check(t, 'TB-0007', '2026-12-20')); ok(s.check(t, 'TB-0007', '2026-12-21'));
  userClient(s.env, 'KT2', 2, '583920');
  const g = s.env.g, u = s.env.rows('Users');
  const own = s.env.rows('Runs')[0].checked_by, other = u.find((x) => x.user_id !== own).user_id;
  [[own, 'Trần Văn Nam'], [other, 'Lê Hữu Nam']].forEach(([id, name]) => g.writeCells_('Users', g.findOne_('Users', 'user_id', id).__row, { display_name: name }));
  const r = s.env.rows('Runs').find((x) => x.work_date === '2026-12-21');
  g.writeCells_('Runs', g.findOne_('Runs', 'run_id', r.run_id).__row, { checked_by: other });
  g.cache_().remove('users:dir'); g.dbReset_();
  const want = g.shortNames_([[own, 'Trần Văn Nam'], [other, 'Lê Hữu Nam']]);
  assert.deepEqual([want[own], want[other]], ['V.Nam', 'H.Nam']);
  await run(s, '2026-12-21T09:00:00+07:00', async (page) => {
    await go(page, '#/reports?m=' + s.mac('TB-0007'));
    await page.waitForSelector('.rp-paper .mgrid');
    const cells = await page.$$eval('.rp-paper .gc-foot td.gc', (l) => l.map((x) => x.textContent.trim()).filter(Boolean));
    assert.deepEqual(cells, ['V.Nam', 'H.Nam']);
  });
});
