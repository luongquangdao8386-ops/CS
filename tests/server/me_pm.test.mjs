// d1.32 (Checksheet – Đọc lịch bảo dưỡng M&E): pm.me đọc feed.maintenance của M&E (d4.54, cùng mã kết nối FEED_KEY_CS) — ghép máy theo
// ID/mã, khu vực mình, trạng thái theo cách gọi của báo cáo Kế hoạch – Thực hiện, đệm 10 phút + since_rev, M&E cũ (FORBIDDEN) / mất
// mạng (dùng bản cũ), chế độ due cho màn kiểm (31 ngày trước – 7 ngày sau, qua năm), Trạng thái hệ thống dòng me_pm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, linkMe } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); };
const NOW = '2027-03-16T08:00:00+07:00';

const steps = (n) => Array.from({ length: n }, (_, i) => ({ no: i + 1, label_vi: 'Bước ' + (i + 1), label_zh: '步骤' + (i + 1) }));
const plan = (o) => ({
  plan_id: o.id, plan_code: o.code, equipment_id: o.eq, equipment_code: o.eqc, equipment_name_vi: o.eqn || '', equipment_name_zh: '',
  location_id: o.loc || '', title_vi: o.title, title_zh: o.title + ' 中', interval_type: o.type, interval_value: o.v === undefined ? '' : o.v,
  active: o.active !== false,
  checklist: o.steps ? { template_id: 'cl-' + o.id, revision: 1, name_vi: 'Checklist ' + o.code, name_zh: '清单', form_code: o.form || '', steps: steps(o.steps) } : null,
  occurrences: o.occ
});

/** Lịch M&E năm 2027 giả: chiller quý (DATES, phiếu quá hạn), máy nén tháng (xong, muộn, hôm nay, chưa tới, phiếu ngoài lịch),
 * máy nén 02 năm (phiếu hủy), máy chưa có ở Checksheet (TB-0099) */
function pm2027(rev = 'pm-r1') {
  return {
    rev, year: 2027, today: '2027-03-16', server_time: '',
    plans: [
      plan({ id: 'p1', code: 'KH-0001', eq: 'eq-31', eqc: 'TB-0031', loc: 'loc-b', title: 'KB-05 · Bảo dưỡng quý – Chiller', type: 'DATES', steps: 3, form: 'KB-05',
        occ: [{ date: '2027-03-15', status: 'OVERDUE', work_order_id: 'w1', work_order_code: 'BT-2703-001' }, { date: '2027-06-15', status: 'PLANNED' },
          { date: '2027-09-15', status: 'PLANNED' }, { date: '2027-12-15', status: 'PLANNED' }] }),
      plan({ id: 'p2', code: 'KH-0002', eq: 'eq-7', eqc: 'TB-0007', loc: 'loc-a', title: 'KB-01 · Bảo dưỡng tháng – Máy nén khí', type: 'DATES', steps: 2,
        occ: [{ date: '2027-01-15', status: 'DONE', work_order_code: 'BT-2701-001', done_date: '2027-01-15', done_by_name: 'Anh A' },
          { date: '2027-02-15', status: 'LATE', work_order_code: 'BT-2702-001', done_date: '2027-02-18', done_by_name: 'Anh B' },
          { date: '2027-02-20', status: 'DONE', extra: true, work_order_code: 'BT-2702-009', done_date: '2027-02-20', done_by_name: 'Anh B' },
          { date: '2027-03-16', status: 'OPEN', work_order_code: 'BT-2703-002' }, { date: '2027-04-15', status: 'PLANNED' }] }),
      plan({ id: 'p4', code: 'KH-0004', eq: 'eq-8', eqc: 'TB-0008', loc: 'loc-a', title: 'KB-01 · Bảo dưỡng năm – Máy nén khí 02', type: 'MONTH', v: 12,
        occ: [{ date: '2027-01-10', status: 'CANCELLED', work_order_code: 'BT-2701-005' }] }),
      plan({ id: 'p3', code: 'KH-0003', eq: 'eq-99', eqc: 'TB-0099', eqn: 'Tủ điện tổng', loc: 'loc-b', title: 'KB-12 · Bảo dưỡng 6 tháng – Tủ điện', type: 'DATES',
        occ: [{ date: '2027-02-13', status: 'MISSED' }, { date: '2027-08-08', status: 'PLANNED' }] })
    ]
  };
}

function setup(now = NOW) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  const me = linkMe(env);
  env.g.dbReset_();
  env.g.syncMachines_(true);
  me.pm = (y) => (Number(y) === 2027 ? pm2027(me.rev2027 || 'pm-r1') : { rev: 'pm-' + y, year: Number(y), today: '', plans: [] });
  return { env, owner, me };
}

test('pm.me: ghép máy theo ID (máy chưa có ở Checksheet vẫn hiện theo mã), chu kỳ, trạng thái theo cách gọi Checksheet, bước checklist', () => {
  const { env, owner, me } = setup();
  const r = ok(owner.call('pm.me', { year: 2027 }));
  const d = r.data;
  assert.equal(d.linked, true);
  assert.equal(d.ok, true);
  assert.equal(d.year, 2027);
  assert.equal(d.today, '2027-03-16');
  assert.deepEqual(d.plans.map((p) => p.plan_code), ['KH-0002', 'KH-0004', 'KH-0001', 'KH-0003']);
  const by = Object.fromEntries(d.plans.map((p) => [p.plan_code, p]));
  const p1 = by['KH-0001'], p2 = by['KH-0002'], p3 = by['KH-0003'], p4 = by['KH-0004'];
  const m31 = env.rows('Machines').find((m) => m.machine_code === 'TB-0031');
  assert.equal(p1.machine_id, m31.machine_id);
  assert.equal(p1.in_cs, true);
  assert.equal(p1.machine_name_vi, 'Chiller 01');
  assert.equal(p1.area, 'Xưởng B');
  assert.equal(p1.cycle, 'Q');
  assert.equal(p1.form_code, 'KB-05');
  assert.deepEqual(p1.steps.map((s) => s.vi), ['Bước 1', 'Bước 2', 'Bước 3']);
  assert.deepEqual(p1.occ[0], { date: '2027-03-15', status: 'OVERDUE', wo: 'BT-2703-001' });
  assert.equal(p2.cycle, 'M');
  assert.deepEqual(p2.occ.map((o) => o.status), ['DONE', 'LATE', 'DONE', 'DUE', 'PLANNED']);
  assert.equal(p2.occ[1].late, 3);
  assert.equal(p2.occ[1].by, 'Anh B');
  assert.equal(p2.occ[2].extra, true);
  assert.equal(p2.occ[3].wo, 'BT-2703-002');
  assert.equal(p4.cycle, 'Y');
  assert.equal(p4.occ[0].status, 'CANCELLED');
  assert.equal(p3.in_cs, false);
  assert.equal(p3.machine_code, 'TB-0099');
  assert.equal(p3.machine_name_vi, 'Tủ điện tổng');
  assert.equal(p3.cycle, 'H');
  assert.equal(p3.occ[0].status, 'MISSED');
  // Năm không có kế hoạch: danh sách rỗng, vẫn ok
  const r26 = ok(owner.call('pm.me', { year: 2026 })).data;
  assert.equal(r26.ok, true);
  assert.equal(r26.plans.length, 0);
  assert.equal(errCode(owner.call('pm.me', { year: '27' })), 'INVALID_VALUE');
  // Cửa M&E được gọi bằng mã kết nối, năm là số
  const call = env.urlFetch.calls.map((c) => JSON.parse(c.payload)).find((b) => b.action === 'feed.maintenance');
  assert.equal(call.payload.year, 2027);
  assert.equal(call.payload.client, 'CS');
  assert.ok(me.pmCalls >= 2);
});

test('pm.me: chỉ máy khu vực mình (cấp 1 xem được), lọc khu vực', () => {
  const { owner, env } = setup();
  const a = userClient(env, 'TC1', 1, '583920', 'loc-a');
  const ra = ok(a.call('pm.me', { year: 2027 })).data;
  assert.deepEqual(ra.plans.map((p) => p.plan_code), ['KH-0002', 'KH-0004']);
  const rb = ok(owner.call('pm.me', { year: 2027, area_id: 'loc-b' })).data;
  assert.deepEqual(rb.plans.map((p) => p.plan_code), ['KH-0001', 'KH-0003']);
});

test('pm.me: đệm 10 phút; hỏi lại bằng since_rev (không đổi thì không tải lại); refresh hỏi ngay; Cập nhật từ M&E bỏ đệm', () => {
  const { env, owner, me } = setup();
  ok(owner.call('pm.me', { year: 2027 }));
  const n0 = me.pmCalls;
  ok(owner.call('pm.me', { year: 2027 }));
  assert.equal(me.pmCalls, n0, 'trong 10 phút dùng bản đệm');
  setNow(env, '2027-03-16T08:11:00+07:00');
  const r1 = ok(owner.call('pm.me', { year: 2027 })).data;
  assert.equal(me.pmCalls, n0 + 1);
  const last = JSON.parse(env.urlFetch.calls[env.urlFetch.calls.length - 1].payload);
  assert.equal(last.payload.since_rev, 'pm-r1');
  assert.equal(r1.plans.length, 4);
  // M&E đổi dữ liệu: bấm cập nhật (refresh) thấy ngay
  me.rev2027 = 'pm-r2';
  const old = me.pm;
  me.pm = (y) => { const d = old(y); if (Number(y) === 2027) d.plans = d.plans.slice(0, 1); return d; };
  assert.equal(ok(owner.call('pm.me', { year: 2027 })).data.plans.length, 4, 'chưa hết 10 phút: bản đệm');
  assert.equal(ok(owner.call('pm.me', { year: 2027, refresh: true })).data.plans.length, 1);
  const n1 = me.pmCalls;
  ok(owner.pin('604817'));
  ok(owner.write('machine.sync', {}));
  ok(owner.call('pm.me', { year: 2027 }));
  assert.equal(me.pmCalls, n1 + 1, 'Cập nhật từ M&E bỏ đệm');
  // Sang ngày mới: hỏi lại (trạng thái quá hạn theo hôm nay)
  setNow(env, '2027-03-17T00:02:00+07:00');
  ok(owner.call('pm.me', { year: 2027 }));
  assert.equal(me.pmCalls, n1 + 2);
});

test('pm.me: chưa nối M&E / M&E chưa có cửa (FORBIDDEN) / mất mạng còn bản cũ → stale; Trạng thái hệ thống dòng me_pm', () => {
  // Chưa nối
  const env0 = freshServer({ now: NOW });
  const o0 = ownerClient(env0);
  const n = ok(o0.call('pm.me', { year: 2027 })).data;
  assert.deepEqual([n.linked, n.ok, n.code, n.plans.length], [false, false, 'NOT_LINKED', 0]);
  assert.equal(env0.g.healthRows_().some((x) => x.key === 'me_pm'), false);

  const { env, owner, me } = setup();
  const pm = me.pm;
  me.pm = null; // M&E chưa dán Code.gs d4.54
  const f = ok(owner.call('pm.me', { year: 2027 })).data;
  assert.deepEqual([f.linked, f.ok, f.code], [true, false, 'FORBIDDEN']);
  env.g.dbReset_();
  const h = env.g.healthRows_().find((x) => x.key === 'me_pm');
  assert.equal(h.status, 'WARN');
  assert.match(h.value, /^FORBIDDEN/);
  assert.match(h.note, /d4\.54/);
  // M&E có cửa → đọc được, dòng trạng thái OK
  me.pm = pm;
  ok(owner.call('pm.me', { year: 2027 }));
  env.g.dbReset_();
  const h2 = env.g.healthRows_().find((x) => x.key === 'me_pm');
  assert.equal(h2.status, 'OK');
  assert.match(h2.value, /4 kế hoạch năm 2027/);
  // Mất mạng sau 10 phút: dùng bản cũ, báo stale
  setNow(env, '2027-03-16T08:30:00+07:00');
  me.pmDown = true;
  const s = ok(owner.call('pm.me', { year: 2027 })).data;
  assert.equal(s.ok, true);
  assert.equal(s.stale, true);
  assert.equal(s.plans.length, 4);
  assert.match(s.fetched_at, /^2027-03-16T08:00/);
});

test('pm.me due: chỉ đợt trong 31 ngày trước – 7 ngày sau; đầu năm đọc cả năm trước', () => {
  const { owner } = setup();
  const d = ok(owner.call('pm.me', { due: true })).data;
  const by = Object.fromEntries(d.plans.map((p) => [p.plan_code, p]));
  assert.deepEqual(Object.keys(by).sort(), ['KH-0001', 'KH-0002', 'KH-0003']);
  assert.deepEqual(by['KH-0002'].occ.map((o) => o.date), ['2027-02-15', '2027-02-20', '2027-03-16']);
  assert.deepEqual(by['KH-0001'].occ.map((o) => o.date), ['2027-03-15']);
  assert.deepEqual(by['KH-0003'].occ.map((o) => o.status), ['MISSED']);

  const s2 = setup('2027-01-05T08:00:00+07:00');
  s2.me.pm = (y) => (Number(y) === 2026
    ? { rev: 'a', year: 2026, today: '', plans: [plan({ id: 'p9', code: 'KH-0009', eq: 'eq-7', eqc: 'TB-0007', loc: 'loc-a', title: 'Tháng', type: 'MONTH', v: 1, occ: [{ date: '2026-12-20', status: 'MISSED' }] })] }
    : { rev: 'b', year: 2027, today: '', plans: [plan({ id: 'p9', code: 'KH-0009', eq: 'eq-7', eqc: 'TB-0007', loc: 'loc-a', title: 'Tháng', type: 'MONTH', v: 1, occ: [{ date: '2027-01-10', status: 'PLANNED' }, { date: '2027-02-10', status: 'PLANNED' }] })] });
  const d2 = ok(s2.owner.call('pm.me', { due: true })).data;
  assert.equal(d2.plans.length, 1);
  assert.deepEqual(d2.plans[0].occ.map((o) => o.date), ['2026-12-20', '2027-01-10']);
});
