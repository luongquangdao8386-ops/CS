// d1.35: thiết bị xếp theo từng hệ — Loại (từ M&E) → tên (số tự nhiên #2 trước #10) → mã máy. Máy cùng loại khai báo ở M&E
// vào lúc khác nhau (mã không liền: TB-0013, TB-0015, TB-0020, TB-0030) vẫn đứng liền nhau trong Hồ sơ tháng.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, linkMe, meFeed, uuid, OWNER_PIN } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };
const eq = (code, name, cat, loc = 'loc-a') => ({
  equipment_id: 'eq-' + code, equipment_code: code, name_vi: name, name_zh: name, location_id: loc, status: 'RUNNING',
  category_vi: cat, category_zh: cat, model: '', qr_key: ('QR' + code.replace(/\D/g, '')).padEnd(20, 'A'), archived: false
});

test('macCmp_: loại → tên số tự nhiên → mã; loại trống xếp cuối', () => {
  const env = freshServer({ now: '2026-12-17T08:00:00+07:00' });
  const list = [
    { machine_code: 'TB-0030', name_vi: 'Bình tích khí #10', category_vi: 'Bình tích khí' },
    { machine_code: 'TB-0014', name_vi: 'Máy nén khí #1', category_vi: 'Máy nén khí' },
    { machine_code: 'TB-0013', name_vi: 'Bình tích khí #1', category_vi: 'Bình tích khí' },
    { machine_code: 'TB-0099', name_vi: 'Quạt hút', category_vi: '' },
    { machine_code: 'TB-0020', name_vi: 'Bình tích khí #2', category_vi: 'Bình tích khí' },
    { machine_code: 'TB-0021', name_vi: 'bình tích khí #2', category_vi: 'Bình tích khí' }
  ];
  const codes = list.slice().sort((a, b) => env.g.macCmp_(a, b)).map((m) => m.machine_code);
  assert.deepEqual(codes, ['TB-0013', 'TB-0020', 'TB-0021', 'TB-0030', 'TB-0014', 'TB-0099']);
});

test('Hồ sơ tháng: các phiếu xếp theo hệ, không theo mã máy', () => {
  const env = freshServer({ now: '2026-11-20T08:00:00+07:00' });
  const owner = ownerClient(env);
  linkMe(env, meFeed({
    equipment: [
      eq('TB-0013', 'Bình tích khí #1', 'Bình tích khí'),
      eq('TB-0014', 'Máy nén khí #1', 'Máy nén khí'),
      eq('TB-0015', 'Bình tích khí #3', 'Bình tích khí'),
      eq('TB-0016', 'Máy nén khí #2', 'Máy nén khí'),
      eq('TB-0020', 'Bình tích khí #2', 'Bình tích khí'),
      eq('TB-0030', 'Bình tích khí #4', 'Bình tích khí')
    ]
  }));
  env.g.dbReset_();
  env.g.syncMachines_(true);
  ok(owner.pin(OWNER_PIN));
  const tid = uuid();
  ok(owner.write('template.edit', { template_id: tid, name_vi: 'Kiểm tra hằng ngày', frequency: 'DAY', items: [{ name_vi: 'Tình trạng', input_type: 'PASS_FAIL' }] }));
  for (const m of env.rows('Machines')) ok(owner.write('assignment.edit', { assignment_id: uuid(), machine_id: m.machine_id, template_id: tid }));
  setNow(env, '2026-12-02T08:00:00+07:00');
  env.g.dbReset_();
  const start = ok(owner.call('dossier.start', { ym: '2026-11', drive: false })).data;
  assert.deepEqual(start.sections.map((s) => s.code), ['TB-0013', 'TB-0020', 'TB-0015', 'TB-0030', 'TB-0014', 'TB-0016']);
  ok(owner.call('dossier.cancel', { job_id: start.job_id }));
});
