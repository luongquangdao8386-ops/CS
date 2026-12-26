// d1.62: ngày hẹn của mẫu theo tuần (template.edit week_day, lưu trong Templates.plan_json) — không migrate, không lên phiên bản mẫu,
// app bản cũ sửa mẫu / sửa lịch bảo dưỡng thì ngày hẹn giữ nguyên
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as J from '../../js/judge.js';
import { freshServer, ownerClient, uuid } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400)); return r; };
const err = (r) => { assert.equal(r.ok, false, JSON.stringify(r).slice(0, 300)); return (r.errors || [])[0] || r; };

function setup(freq = 'WEEK') {
  const env = freshServer({ now: '2026-12-26T09:00:00+07:00' });
  const owner = ownerClient(env);
  env.g.dbReset_();
  const tid = uuid();
  const items = [{ name_vi: 'Điện áp', input_type: 'PASS_FAIL' }, { name_vi: 'Thay nhớt', input_type: 'PASS_FAIL', cycle: 'M' }];
  const edit = (p) => { const t = env.rows('Templates').find((x) => x.template_id === tid); return owner.write('template.edit', { template_id: tid, ...p }, { expected_version: t ? t.record_version : 0 }); };
  const tpl = () => env.rows('Templates').find((x) => x.template_id === tid);
  return { env, owner, tid, edit, tpl, create: (p = {}) => edit({ name_vi: 'Chạy thử', frequency: freq, items, ...p }) };
}
const day = (s) => { const a = s.env.g.tplWeekDay_(s.tpl()); assert.equal(J.tplWeekDay(s.tpl()), a, 'app khác máy chủ'); return a; };

test('week_day: đặt lúc tạo, đổi, bỏ; không lên phiên bản mẫu; giá trị sai bị chặn', () => {
  const s = setup();
  ok(s.create({ week_day: 3 }));
  assert.equal(day(s), 3);
  const rev = s.tpl().revision;
  ok(s.edit({ week_day: 5 }));
  assert.equal(day(s), 5);
  assert.equal(s.tpl().revision, rev);
  for (const bad of [8, -1, 2.5, 'x']) assert.equal(err(s.edit({ week_day: bad })).field, 'week_day', String(bad));
  assert.equal(day(s), 5);
  ok(s.edit({ week_day: 0 }));
  assert.equal(day(s), 0);
});

test('week_day: app bản cũ (không gửi) sửa tên, sửa hạng mục, sửa lịch bảo dưỡng thì ngày hẹn và lịch đều giữ', () => {
  const s = setup();
  ok(s.create({ week_day: 4 }));
  const its = ok(s.edit({ name_vi: 'Chạy thử máy phát' })).data.items;
  assert.equal(day(s), 4);
  const pm = its.find((x) => x.cycle === 'M').item_key;
  ok(s.edit({ plan_json: { v: 1, items: { [pm]: ['2027-01-08'] } } }));
  assert.equal(day(s), 4);
  assert.deepEqual(J.pmPlan(s.tpl()), { [pm]: ['2027-01-08'] });
  ok(s.edit({ items: its.map((x) => ({ ...x, name_vi: x.name_vi + ' 2' })) }));
  assert.equal(day(s), 4);
  ok(s.edit({ week_day: 1 }));
  assert.deepEqual(J.pmPlan(s.tpl()), { [pm]: ['2027-01-08'] }, 'đổi ngày hẹn không mất lịch bảo dưỡng');
});

test('week_day: chỉ cho mẫu theo tuần; đổi sang tần suất khác thì bỏ', () => {
  const s = setup('DAY');
  ok(s.create({ week_day: 3 }));
  assert.equal(day(s), 0);
  ok(s.edit({ frequency: 'WEEK', week_day: 2 }));
  assert.equal(day(s), 2);
  ok(s.edit({ frequency: 'MONTH' }));
  assert.equal(day(s), 0);
});
