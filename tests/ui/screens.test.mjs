// d1.30 (rà soát cuối): mở MỌI màn của app với cả 4 cấp (Tra cứu, Người kiểm, Trưởng bộ phận, Quản trị) trên iPhone 390×844 và web
// 1440×900. Mỗi màn phải: vẽ xong (không kẹt vòng quay), không lỗi trình duyệt, không "Lỗi trong app", không lộ khóa nhãn thô,
// iPhone không tràn ngang. Màn không đủ quyền phải báo "không có quyền" chứ không vỡ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, addUser, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-10-28T08:10:00+07:00';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LABEL_KEYS = Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n/labels.json'), 'utf8')));
const VIEWS = {
  iphone: { viewport: { width: 390, height: 844 }, mobile: true },
  web: { viewport: { width: 1440, height: 900 }, mobile: false }
};
const USERS = [
  { code: OWNER_CODE, pin: OWNER_PIN, level: 4 },
  { code: 'TBP1', pin: '583921', level: 3 },
  { code: 'KT1', pin: '583920', level: 2 },
  { code: 'TC1', pin: '583922', level: 1 }
];

/** Máy chủ giả có dữ liệu mẫu (khu vực, máy, mẫu, gán, lượt kiểm) + một đồng hồ điện tổng, một nhánh, vài chỉ số */
function seeded() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  env.g.dbReset_();
  const area = env.rows('Areas').find((a) => a.active !== false).area_id;
  const total = uuid(), branch = uuid();
  const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
  ok(owner.write('meter.edit', { meter_id: total, name_vi: 'Điện tổng', name_zh: '总电表', utility_type: 'ELECTRICITY', area_id: area }));
  ok(owner.write('meter.edit', { meter_id: branch, name_vi: 'Điện nhánh', name_zh: '分电表', utility_type: 'ELECTRICITY', area_id: area, parent_meter_id: total }));
  [['2026-10-25', 100, 50], ['2026-10-26', 220, 100], ['2026-10-27', 350, 160], ['2026-10-28', 460, 205]].forEach(([d, a, b]) => {
    ok(owner.write('reading.create', { reading_id: uuid(), meter_id: total, measured_at: d + 'T07:00:00+07:00', cumulative_value: a }));
    ok(owner.write('reading.create', { reading_id: uuid(), meter_id: branch, measured_at: d + 'T07:05:00+07:00', cumulative_value: b }));
  });
  USERS.filter((u) => u.level < 4).forEach((u) => addUser(env, u.code, u.level, u.pin));
  env.g.dbReset_();
  const asg = env.rows('Assignments').find((a) => a.active !== false);
  return {
    env,
    ids: { asg: asg.assignment_id, machine: asg.machine_id, template: asg.template_id, meter: total }
  };
}

function routes(ids) {
  return [
    '/', '/today', '/check/' + ids.asg, '/m/' + ids.machine, '/month', '/history', '/pending',
    '/machines', '/templates', '/templates/library', '/templates/new', '/templates/' + ids.template,
    '/meters', '/meters/new', '/meters/print?ids=' + ids.meter, '/meters/excel', '/meters/' + ids.meter, '/meters/' + ids.meter + '/edit',
    '/meters/' + ids.meter + '/read', '/meters/' + ids.meter + '/event',
    '/reports', '/reports/utilities?ym=2026-10', '/reports/dossier', '/reports/pm',
    '/account', '/account/drafts',
    '/admin/users', '/admin/status', '/admin/shifts', '/admin/offdays', '/admin/scan-rule', '/admin/me-link', '/admin/report-logo', '/admin/background',
    '/admin/backup', '/admin/archive', '/admin/audit', '/admin/sample'
  ];
}

async function login(page, u) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', u.code);
  await page.fill('#pin', u.pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}

/** Đợi màn vẽ xong: có nội dung, hết vòng quay (tối đa 10 s), rồi thêm chút cho phần vẽ sau */
async function settle(page) {
  const t0 = Date.now();
  while (Date.now() - t0 < 10000) {
    const busy = await page.evaluate(() => {
      const v = document.querySelector('#view');
      return !v || !v.children.length || !!v.querySelector('.loading, .spinner:not(.ds-progress .spinner)');
    });
    if (!busy) break;
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(250);
  return page.evaluate(() => {
    const v = document.querySelector('#view');
    return { busy: !v || !v.children.length || !!v.querySelector('.loading'), text: v ? v.innerText : '' };
  });
}

async function sweep(viewName, u) {
  const { env, ids } = seeded();
  const app = await openApp({ env, now: NOW, site: 'CS-thu', ...VIEWS[viewName] });
  const problems = [];
  try {
    const { page } = app;
    await login(page, u);
    for (const r of routes(ids)) {
      const before = app.consoleErrors.length;
      await page.evaluate((h) => { location.hash = h; }, '#' + r);
      const st = await settle(page);
      const where = `${viewName} cấp ${u.level} ${r}`;
      if (st.busy) problems.push(`${where}: chưa vẽ xong sau 10 s`);
      if (/Lỗi trên máy|本机错误/.test(st.text)) problems.push(`${where}: lỗi app — ${st.text.slice(0, 160)}`);
      const errs = app.consoleErrors.slice(before).filter((e) => !/Failed to load resource|favicon/.test(e));
      if (errs.length) problems.push(`${where}: lỗi trình duyệt — ${errs.join(' | ').slice(0, 300)}`);
      const raw = LABEL_KEYS.filter((k) => k.includes('.') && st.text.includes(k));
      if (raw.length) problems.push(`${where}: lộ khóa nhãn ${raw.slice(0, 5).join(', ')}`);
      if (viewName === 'iphone') {
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (wide > 1) problems.push(`${where}: tràn ngang ${wide}px`);
      }
      // Đóng hộp thoại nếu màn tự mở (không để che màn sau)
      await page.evaluate(() => document.querySelectorAll('.modal').forEach((m) => m.remove()));
    }
  } finally {
    await app.close();
  }
  return problems;
}

for (const viewName of Object.keys(VIEWS)) {
  test(`mở mọi màn × 4 cấp — ${viewName}`, async () => {
    const all = [];
    for (const u of USERS) all.push(...await sweep(viewName, u));
    assert.deepEqual(all, []);
  });
}
