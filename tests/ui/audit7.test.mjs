// d1.52 (Checksheet – Rà soát phiên 7) phần app: báo cáo điện nước theo tháng, theo năm, biểu đồ, Excel, thất thoát — app, PDF, Excel cùng một số.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, userClient, linkMe, uuid, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-05T10:00:00+07:00';
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const TBP = ['TBP-A', '583921'];
const T = (s) => s + ':00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const norm = (s) => String(s).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ');
const txt = async (page, sel) => norm(await page.textContent(sel));
const has = (page, sel, s, timeout = 15000) => page.waitForFunction(([q, x]) => (document.querySelector(q)?.textContent || '').replace(/[\u00a0\u202f]/g, ' ').includes(x), [sel, s], { timeout });
const META = '.paper-a4 .paper-meta-r';

function setup(now = NOW) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  userClient(env, TBP[0], 3, TBP[1], '');
  owner.pin(OWNER_PIN);
  const ids = {};
  const s = { env, owner, ids, now };
  s.add = (code, extra = {}) => {
    const x = { ...extra };
    if (x.parent) { x.parent_meter_id = ids[x.parent]; delete x.parent; }
    ids[code] = uuid();
    ok(owner.write('meter.edit', { meter_id: ids[code], meter_code: code, name_vi: 'Đồng hồ ' + code, utility_type: 'ELECTRICITY', area_id: 'loc-a', ...x }));
  };
  s.read = (code, at, v, extra = {}) => ok(owner.write('reading.create', { reading_id: uuid(), meter_id: ids[code], measured_at: T(at), cumulative_value: v, ...extra }));
  s.edit = (code, p) => { const m = env.rows('Meters').find((x) => x.meter_id === ids[code]); return ok(owner.write('meter.edit', { meter_id: ids[code], ...p }, { expected_version: m.record_version })); };
  /** Đọc 07:00 ngày 01 mỗi tháng, từ tháng from (YYYY-MM) */
  s.monthly = (code, from, vals) => vals.forEach((v, i) => {
    const [y, m] = from.split('-').map(Number);
    s.read(code, new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 10) + 'T07:00', v);
  });
  return s;
}
const run = async (s, fn, extra = {}) => {
  const app = await openApp({ env: s.env, now: s.now, ...WEB, ...extra });
  const { page } = app;
  try {
    await page.waitForSelector('#emp', { timeout: 15000 });
    await page.fill('#emp', TBP[0]); await page.fill('#pin', TBP[1]); await page.click('#login-btn');
    await page.waitForSelector('.grid9, .home-web', { timeout: 20000 });
    await page.waitForTimeout(500);
    await fn(page, app);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
};
async function excel(page) {
  await page.click('#mr-xlsx');
  await page.waitForSelector('.modal #of-open', { timeout: 20000 });
  const [xl] = await Promise.all([page.waitForEvent('download'), page.click('#of-open')]);
  await page.click('.modal-actions .btn');
  const b64 = fs.readFileSync(await xl.path()).toString('base64');
  return page.evaluate((data) => {
    const wb = window.XLSX.read(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), { type: 'array' });
    return Object.fromEntries(wb.SheetNames.map((n) => [n.split(' · ')[0], window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1 })]));
  }, b64);
}
const pdfText = (s) => norm([...s.env.drive._docs.values()].pop().text());

test('B1 bấm lùi tháng nhanh: trả lời muộn của tháng trước không đè lên tháng đang chọn', async () => {
  const s = setup();
  s.add('E1'); s.monthly('E1', '2026-10', [0, 1000, 3000]);
  const delays = {};
  await run(s, async (page) => {
    await go(page, '#/reports/utilities?ym=2026-12');
    await has(page, META, '12/2026');
    delays['meter.report'] = 2500;
    await page.click('#mr-prev'); // tháng 11: chậm
    await page.waitForTimeout(400);
    delays['meter.report'] = 0;
    await page.click('#mr-prev'); // tháng 10: nhanh
    await has(page, META, '10/2026');
    await page.waitForTimeout(3000);
    assert.match(await txt(page, '.month-nav strong'), /10\/2026/);
    assert.match(await txt(page, META), /10\/2026/);
  }, { delays });
});

test('B2 vừa ghi chỉ số rồi mở lại báo cáo: thấy số mới ngay, không phải đợi hết 60 giây', async () => {
  const s = setup();
  s.add('E1'); s.monthly('E1', '2026-10', [0, 1000]);
  await run(s, async (page) => {
    await go(page, '#/reports/utilities?ym=2026-11');
    await has(page, META, '11/2026');
    assert.doesNotMatch(await txt(page, '.paper-tiles'), /2 000 kWh/);
    await go(page, `#/meters/${s.ids.E1}/read`);
    await page.waitForSelector('#f-value');
    await page.fill('#f-at', '2026-12-01T07:00'); await page.dispatchEvent('#f-at', 'change');
    await page.fill('#f-value', '3000');
    await page.click('#ut-save');
    for (let i = 0; i < 40 && !s.env.rows('MeterReadings').some((r) => Number(r.cumulative_value) === 3000); i++) await page.waitForTimeout(250);
    await page.waitForTimeout(1500);
    await go(page, '#/reports/utilities');
    await has(page, '.paper-tiles', '2 000 kWh', 8000);
  });
});

test('B3 báo cáo năm đang chạy: các tháng đã qua đủ số thì ô Tiêu thụ năm không tô vàng (tháng đang chạy không phải thiếu số)', async () => {
  const s = setup('2026-06-10T10:00:00+07:00');
  s.add('E1'); s.monthly('E1', '2026-01', [0, 100, 200, 300, 400, 500]);
  await run(s, async (page) => {
    await go(page, '#/reports/utilities?v=year&y=2026');
    await page.waitForSelector('.my-tbl');
    assert.match(await txt(page, '.paper-tile'), /500 kWh/);
    assert.equal(await page.locator('.paper-tile').first().evaluate((e) => e.className), 'paper-tile');
  });
});

test('B4 nhãn trục biểu đồ đúng số của vạch (triệu kWh, số rất nhỏ); nhãn cột gọn phân biệt được các tháng', async () => {
  const s = setup();
  await run(s, async (page) => {
    const r = await page.evaluate(async () => {
      const { chartSvg } = await import('./js/chart.js');
      const read = (vals, W) => {
        const m = { unit: 'kWh', tone: 'elec', points: vals.map((v, i) => ({ label: String(i + 1), value: v, state: 'ok' })), labelAt: vals.map((_, i) => i), compactLabels: true, maxIdx: 0 };
        const d = new DOMParser().parseFromString(chartSvg(m, W, 230), 'image/svg+xml');
        const t = (a) => [...d.querySelectorAll('text')].filter((e) => e.getAttribute('text-anchor') === a).map((e) => e.textContent);
        return { ticks: t('end'), bars: t('middle').slice(0, vals.length) };
      };
      return { big: read([1000000, 980000, 956000, 1000000, 990000, 970000, 965000, 1000000, 940000, 930000, 920000, 910000], 420), small: read([0.1, 0.06], 420), mid: read([9.8, 3], 420) };
    });
    assert.deepEqual(r.big.ticks, ['0M', '0.25M', '0.5M', '0.75M', '1M']);
    assert.deepEqual(r.big.bars.slice(0, 3), ['1M', '0.98M', '0.96M']);
    assert.deepEqual(r.small.ticks, ['0', '0.025', '0.05', '0.075', '0.1']);
    assert.deepEqual(r.mid.ticks, ['0', '2.5', '5', '7.5', '10']);
  });
});

test('B5 app, PDF, Excel cùng một số (tháng + năm, có đồng hồ tháo giữa tháng, số ước lượng, tổng – nhánh); Excel đánh dấu ngày thiếu một phần', async () => {
  const s = setup();
  s.add('TONG', { multiplier: 40 }); s.add('N1', { parent: 'TONG' }); s.add('LE');
  s.monthly('TONG', '2026-10', [100, 130.5]); s.monthly('N1', '2026-10', [0, 1150]);
  const day = (i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
  for (let i = 1; i <= 30; i++) { // TONG 1,25 × 40 = 50 kWh/ngày; N1 48; LE 2 tới 20/11 rồi quên đọc 5 ngày
    s.read('TONG', day(i) + 'T07:00', 130.5 + 1.25 * i, i === 8 ? { estimated: true } : {});
    s.read('N1', day(i) + 'T07:00', 1150 + 48 * i);
  }
  for (let i = 0; i <= 30; i++) if (i < 20 || i > 24) s.read('LE', day(i) + 'T07:00', 2 * i);
  await run(s, async (page) => {
    // Tay: TONG 37,5 × 40 = 1 500; N1 1 440; LE 60 → tổng tháng 11 = 1 560; thất thoát 60 (4 %)
    await go(page, '#/reports/utilities?ym=2026-11&t=&a=&m=');
    await has(page, META, '11/2026');
    const app = await txt(page, '.paper-a4');
    const x = await excel(page);
    ok(s.owner.call('meter.reportPdf', { ym: '2026-11' }));
    const pdf = pdfText(s);
    for (const [n, t] of [['app', app], ['PDF', pdf], ['Excel', norm(JSON.stringify(x['Tóm tắt']))]]) {
      assert.match(t, /1 560 kWh/, n);
      assert.match(t, /60 kWh · 4 %/, n);
      assert.match(t, /1 220 kWh/, n + ' tháng trước'); // 30,5 × 40
    }
    const code = (r) => x['Đồng hồ'].find((q) => q[0] === r);
    assert.deepEqual([code('TONG')[10], code('N1')[10], code('LE')[10]], [1500, 1440, 60]);
    const head = x['Theo ngày'][0], rows = x['Theo ngày'].slice(1);
    const iTot = head.findIndex((h) => /^Tổng/.test(h) || /Cộng|Tổng/.test(h));
    const iMark = head.findIndex((h) => String(h).startsWith('Trạng thái'));
    assert.ok(iMark > 0, 'thiếu cột dấu: ' + head.join(' | '));
    assert.deepEqual(rows.map((r, i) => (r[iMark] === '*' ? i + 1 : 0)).filter(Boolean), [20, 21, 22, 23, 24, 25]);
    assert.equal(rows[0][iTot], 52);
    assert.match(JSON.stringify(x['Tóm tắt']), /\* = trong ngày có đồng hồ thiếu số/);
    // Theo năm: tháng 10 = 1 220, tháng 11 = 1 560 → 2 780
    await go(page, '#/reports/utilities?v=year&y=2026&t=&a=&m=');
    await page.waitForSelector('.my-tbl');
    const y = await excel(page);
    ok(s.owner.call('meter.reportYearPdf', { year: 2026 }));
    for (const [n, t] of [['app', await txt(page, '.paper-a4')], ['PDF', pdfText(s)], ['Excel', norm(JSON.stringify(y['Tóm tắt']))]]) assert.match(t, /2 780 kWh/, 'năm ' + n);
    const im = y['Theo tháng'][0].findIndex((h) => /Tổng/.test(h));
    assert.deepEqual([y['Theo tháng'][10][im], y['Theo tháng'][11][im]], [1220, 1560]);
  });
});

test('B5b Excel năm: đồng hồ có số đầu / cuối kỳ là số ước lượng thì có dấu ≈ như app và Excel tháng', async () => {
  const s = setup();
  s.add('E1'); s.read('E1', '2026-01-01T07:00', 0); s.read('E1', '2026-12-01T07:00', 1100, { estimated: true });
  await run(s, async (page) => {
    await go(page, '#/reports/utilities?v=year&y=2026&t=&a=&m=');
    await page.waitForSelector('.mr-meters');
    assert.match(await txt(page, '.mr-meters'), /≈1 100/);
    const y = await excel(page);
    assert.match(JSON.stringify(y['Đồng hồ'][1]), /≈/);
  });
});

test('B6 mở báo cáo từ thẻ Thất thoát rồi đổi tháng: xoay màn hình / quay lại từ trang đồng hồ vẫn giữ tháng, bộ lọc đang chọn', async () => {
  const s = setup();
  s.add('TONG'); s.add('N1', { parent: 'TONG' });
  s.monthly('TONG', '2026-09', [0, 1000, 2000, 3000]); s.monthly('N1', '2026-09', [0, 900, 1800, 2700]);
  await run(s, async (page) => {
    await go(page, `#/reports/utilities?ym=2026-11&t=ELECTRICITY&a=&m=${s.ids.TONG}`);
    await has(page, META, '11/2026');
    await page.click('#mr-prev');
    await has(page, META, '10/2026');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(1200);
    assert.match(await txt(page, '.month-nav strong'), /10\/2026/, 'xoay màn hình');
    await page.click('.mr-meters a.code');
    await page.waitForSelector('.ut-meter');
    await page.goBack();
    await page.waitForSelector('.month-nav strong');
    await page.waitForTimeout(800);
    assert.match(await txt(page, '.month-nav strong'), /10\/2026/, 'quay lại');
  });
});

test('B7 đồng hồ tổng không chạy mà nhánh có số: ô thất thoát không có dấu chấm thừa; đồng hồ đã ngừng: kỳ sau khi tháo ghi "Ngừng dùng", không ghi "Chưa có chỉ số"', async () => {
  const s = setup();
  s.add('TONG'); s.add('N1', { parent: 'TONG' }); s.add('CU', { read_freq: 'MONTH' });
  s.monthly('TONG', '2026-11', [500, 500]); s.monthly('N1', '2026-11', [0, 60]);
  s.monthly('CU', '2026-08', [0, 100, 200]);
  s.edit('CU', { active: false, reason: 'tháo' });
  await run(s, async (page) => {
    await go(page, '#/reports/utilities?ym=2026-11&t=&a=&m=');
    await has(page, META, '11/2026');
    const t = await txt(page, '.paper-tiles');
    assert.match(t, /-60 kWh/);
    assert.doesNotMatch(t, /-60 kWh ·/);
    await go(page, '#/meters/' + s.ids.CU);
    await page.waitForSelector('.ut-periods');
    const p = await page.$$eval('.ut-periods tbody tr', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ')));
    const nov = p.find((x) => x.includes('11/2026'));
    assert.match(nov, /Ngừng dùng/);
    assert.doesNotMatch(nov, /Chưa có chỉ số/);
  });
});

test('B8 đồng hồ tổng chuyển khu vực sau khi chốt tháng: thẻ Thất thoát tháng đó là đã chốt, không báo còn việc', async () => {
  const s = setup();
  s.add('TONG'); s.add('N1', { parent: 'TONG' });
  s.monthly('TONG', '2026-10', [0, 1000, 2000]); s.monthly('N1', '2026-10', [0, 900, 1800]);
  ok(s.owner.write('month.lock', { ym: '2026-11', area_ids: ['loc-a'] }));
  s.edit('TONG', { area_id: 'loc-b' });
  await run(s, async (page) => {
    await page.waitForTimeout(1500);
    const r = await page.evaluate(async () => {
      const b = await import('./js/meter-balance.js');
      await b.balanceAlerts({ refresh: true });
      await b.fetchBalanceAlerts();
      return { all: (await b.balanceAlerts()).items.length, open: (await b.lossPending()).length };
    });
    assert.deepEqual(r, { all: 1, open: 0 });
  });
});
