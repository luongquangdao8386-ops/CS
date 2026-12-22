// d1.49 (Checksheet – Rà soát phiên 4): việc của Trưởng bộ phận — mỗi lỗi một nhóm test tái hiện.
// W1 tuần nối hai tháng khi một tháng đã chốt · W2 máy chuyển khu vực sau khi chốt / xác nhận · W3 lý do bỏ sót rồi phiếu gửi muộn
// · W4 xác nhận cả ngày khi một khu vực đã chốt · W5 Không đạt chưa xử lý của năm đã lưu trữ · W6 chốt tháng khi ca cuối chưa hết
// · W7 bớt ca sau khi chốt · W8 nhắc lịch bảo dưỡng của máy đã ngừng · W9 tệp lưu trữ giữ nguyên chữ · W10 hồ sơ tháng in thiếu khu vực
import test from 'node:test';
import assert from 'node:assert/strict';
import { userClient, meFeed, uuid, deptSetup as setup } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const plain = (x) => JSON.parse(JSON.stringify(x));

/* ---------------- W1: tuần 2026-W53 = 28/12/2026 – 03/01/2027 ---------------- */

test('W1a tháng 12 đã chốt, kiểm biểu tuần W53 ngày 02/01: bản in lại tháng 12 không đổi, tháng 01 có lượt kiểm', () => {
  const s = setup('2026-12-21T08:00:00+07:00'), t = s.tpl('WEEK', ['TB-0007']);
  ok(s.check(t, 'TB-0007', '2026-12-22'));
  s.at('2027-01-01T09:00:00+07:00');
  const before = s.grid('TB-0007', '2026-12', t.tid);
  ok(s.owner.write('month.lock', { ym: '2026-12' }));
  s.at('2027-01-02T09:00:00+07:00');
  ok(s.check(t, 'TB-0007', '2027-01-02', 75));
  assert.deepEqual(s.grid('TB-0007', '2026-12', t.tid), before, 'bản in lại tháng 12 khác bản đã ký');
  assert.equal(s.grid('TB-0007', '2027-01', t.tid).counts.done, 1);
  assert.deepEqual(s.grid('TB-0007', '2027-01', t.tid).open, [['2026-W53', 'OPEN']]);
});

test('W1b tháng 12 chốt lúc tuần W53 chưa hết, sau đó W53 bỏ sót và được ghi lý do ở tháng 01: tháng 12 vẫn như lúc chốt', () => {
  const s = setup('2026-12-21T08:00:00+07:00'), t = s.tpl('WEEK', ['TB-0007']);
  ok(s.check(t, 'TB-0007', '2026-12-22'));
  s.at('2027-01-01T09:00:00+07:00');
  const before = s.grid('TB-0007', '2026-12', t.tid);
  assert.deepEqual(before.missed, []);
  ok(s.owner.write('month.lock', { ym: '2026-12' }));
  s.at('2027-01-05T09:00:00+07:00');
  assert.deepEqual(s.grid('TB-0007', '2026-12', t.tid), before, 'ô trống lúc chốt thành "–"');
  ok(s.owner.write('missed.reason', { missed_id: uuid(), assignment_id: t.asg['TB-0007'], work_date: '2027-01-03', reason_vi: 'Nghỉ Tết dương lịch' }));
  assert.deepEqual(s.grid('TB-0007', '2026-12', t.tid), before);
  assert.ok(!s.pdf('TB-0007', '2026-12').includes('Nghỉ Tết dương lịch'));
  assert.ok(s.pdf('TB-0007', '2027-01').includes('Nghỉ Tết dương lịch'));
});

test('W1c lượt W53 kiểm 02/01 đã in trong hồ sơ tháng 12 rồi mới chốt: sửa lượt đó bị chặn MONTH_LOCKED; xử lý Không đạt được, bản in tháng 12 giữ như lúc chốt', () => {
  const s = setup('2026-12-21T08:00:00+07:00'), t = s.tpl('WEEK', ['TB-0007']);
  s.at('2027-01-02T09:00:00+07:00');
  const id = uuid();
  ok(s.check(t, 'TB-0007', '2027-01-02', 75, { run_id: id }));
  s.at('2027-01-03T09:00:00+07:00');
  const before = s.grid('TB-0007', '2026-12', t.tid);
  assert.equal(before.counts.fail, 1);
  ok(s.owner.write('month.lock', { ym: '2026-12' }));
  s.at('2027-01-04T09:00:00+07:00');
  const r = s.check(t, 'TB-0007', '2027-01-02', 50, { run_id: id }, 1);
  assert.equal(errCode(r), 'MONTH_LOCKED');
  assert.equal(r.errors[0].ym, '2026-12');
  const a = s.env.rows('Abnormals')[0];
  ok(s.owner.write('abnormal.resolve', { abnormal_id: a.abnormal_id, resolution_vi: 'Đã vệ sinh két' }, { expected_version: a.record_version }));
  assert.deepEqual(s.grid('TB-0007', '2026-12', t.tid), before);
  assert.ok(!s.pdf('TB-0007', '2026-12').includes('Đã vệ sinh két'));
  assert.ok(s.pdf('TB-0007', '2027-01').includes('Đã vệ sinh két'));
  // Mở khóa tháng 12 thì sửa được
  ok(s.owner.write('month.unlock', { ym: '2026-12', area_ids: ['*'], reason: 'sửa số' }));
  ok(s.check(t, 'TB-0007', '2027-01-02', 50, { run_id: id }, 1));
});

/* ---------------- W2 ---------------- */

test('W2a máy chuyển từ khu vực đã chốt sang khu vực chưa chốt: tháng đó vẫn khóa, bản in vẫn là Bản chốt, vẫn vào hồ sơ khu vực cũ', () => {
  const s = setup('2026-12-21T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007', 'TB-0031']);
  ok(s.check(t, 'TB-0007', '2026-12-21')); ok(s.check(t, 'TB-0031', '2026-12-21'));
  s.at('2027-01-02T09:00:00+07:00');
  ok(s.owner.write('month.lock', { ym: '2026-12', area_ids: ['loc-a'] }));
  const before = s.grid('TB-0007', '2026-12', t.tid);
  s.move('TB-0007', 'loc-b');
  assert.equal(errCode(s.check(t, 'TB-0007', '2026-12-30')), 'MONTH_LOCKED');
  assert.equal(errCode(s.owner.write('missed.reason', { missed_id: uuid(), assignment_id: t.asg['TB-0007'], work_date: '2026-12-29', reason_vi: 'x' })), 'MONTH_LOCKED');
  assert.deepEqual(s.grid('TB-0007', '2026-12', t.tid), before);
  const pdf = s.pdf('TB-0007', '2026-12');
  assert.ok(pdf.includes('Bản chốt'), 'mất dấu Bản chốt'); assert.ok(pdf.includes('Xưởng A'));
  const secs = (area) => ok(s.owner.call('dossier.start', { ym: '2026-12', area_id: area, drive: false })).data.sections.map((x) => x.code);
  assert.deepEqual(secs('loc-a'), ['TB-0007']); assert.deepEqual(secs('loc-b'), ['TB-0031']);
  // Tháng mới: theo khu vực mới, ghi bình thường; app nhận dấu khu vực lúc chốt
  ok(s.check(t, 'TB-0007', '2027-01-02'));
  assert.equal(s.md('TB-0007', '2027-01').area.area_id, 'loc-b');
  assert.deepEqual(plain(ok(s.owner.call('sync.bootstrap', {})).data.records.MONTH_LOCK[0].summary_json.mv), { [s.mac('TB-0007')]: 'loc-a' });
  // Trưởng bộ phận khu vực mới vẫn xem được Bảng tháng cũ của máy mình đang giữ
  const b = userClient(s.env, 'TBP-B', 3, '583922', 'loc-b');
  ok(b.call('check.month', { machine_id: s.mac('TB-0007'), ym: '2026-12' }));
});

test('W2b máy chuyển vào khu vực đã chốt: tháng cũ của máy chưa chốt nên vẫn ghi bù, vẫn in đủ; chốt khu vực cũ sau đó vẫn gồm máy này', () => {
  const s = setup('2026-12-21T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007', 'TB-0031']);
  ok(s.check(t, 'TB-0007', '2026-12-21')); ok(s.check(t, 'TB-0031', '2026-12-21'));
  s.at('2027-01-02T09:00:00+07:00');
  ok(s.owner.write('month.lock', { ym: '2026-12', area_ids: ['loc-b'] }));
  const before = s.grid('TB-0007', '2026-12', t.tid);
  s.move('TB-0007', 'loc-b');
  assert.deepEqual(s.grid('TB-0007', '2026-12', t.tid), before, 'các kỳ bỏ sót biến mất');
  ok(s.check(t, 'TB-0007', '2026-12-30'));
  assert.ok(!s.pdf('TB-0007', '2026-12').includes('Bản chốt'));
  ok(s.owner.write('month.lock', { ym: '2026-12', area_ids: ['loc-a'] }));
  const l = s.env.rows('MonthLocks').find((x) => x.area_id === 'loc-a');
  assert.equal(l.summary_json.runs, 2);
  assert.equal(errCode(s.check(t, 'TB-0007', '2026-12-29')), 'MONTH_LOCKED');
});

test('W2c máy chuyển khu vực sau khi xác nhận ngày: ngày đã xác nhận vẫn khóa sửa và vẫn có dấu ✓; bỏ xác nhận khu vực cũ thì mở lại', () => {
  const s = setup('2026-12-21T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007', 'TB-0031']), id = uuid();
  ok(s.check(t, 'TB-0007', '2026-12-21', 50, { run_id: id }));
  ok(s.owner.write('day.confirm', { work_date: '2026-12-21', area_ids: ['loc-a'] }));
  const before = s.grid('TB-0007', '2026-12', t.tid);
  s.move('TB-0007', 'loc-b');
  assert.deepEqual(s.grid('TB-0007', '2026-12', t.tid), before, 'mất dấu xác nhận');
  assert.equal(errCode(s.check(t, 'TB-0007', '2026-12-21', 55, { run_id: id }, 1)), 'RUN_LOCKED');
  // Người chỉ phụ trách khu vực mới cũng nhận được dòng xác nhận này
  const b = userClient(s.env, 'TBP-B', 3, '583922', 'loc-b');
  assert.equal(ok(b.call('sync.bootstrap', {})).data.records.DAY_CONFIRM.length, 1);
  ok(s.owner.write('day.unconfirm', { work_date: '2026-12-21', area_ids: ['loc-a'], reason: 'kiểm lại' }));
  ok(s.check(t, 'TB-0007', '2026-12-21', 55, { run_id: id }, 1));
});

/* ---------------- W3 ---------------- */

test('W3 ghi lý do bỏ sót rồi phiếu của kỳ đó gửi muộn: PDF, Bảng tháng không còn ghi kỳ đó là bỏ sót', () => {
  const s = setup('2026-12-21T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007']);
  s.at('2026-12-23T08:00:00+07:00');
  ok(s.owner.write('missed.reason', { missed_id: uuid(), assignment_id: t.asg['TB-0007'], work_date: '2026-12-21', reason_vi: 'Quên kiểm' }));
  ok(s.owner.write('missed.reason', { missed_id: uuid(), assignment_id: t.asg['TB-0007'], work_date: '2026-12-22', reason_vi: 'Dừng máy' }));
  ok(s.check(t, 'TB-0007', '2026-12-21', 50, { checked_at: '2026-12-21T09:00:00+07:00' }));
  const pdf = s.pdf('TB-0007', '2026-12');
  assert.ok(!pdf.includes('Quên kiểm'), 'kỳ đã kiểm vẫn in trong Lý do bỏ sót');
  assert.ok(pdf.includes('Dừng máy'));
  const m = ok(s.owner.call('check.month', { machine_id: s.mac('TB-0007'), ym: '2026-12' })).data.missed;
  assert.deepEqual(m.map((x) => x.period_key), ['2026-12-22']);
});

/* ---------------- W4 ---------------- */

test('W4 một khu vực đã chốt tháng: người phụ trách mọi khu vực / hai khu vực vẫn xác nhận được ngày cho phần chưa chốt', () => {
  const s = setup('2026-12-30T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007', 'TB-0031']);
  ok(s.check(t, 'TB-0007', '2026-12-30')); ok(s.check(t, 'TB-0031', '2026-12-30'));
  s.at('2027-01-02T09:00:00+07:00');
  ok(s.check(t, 'TB-0031', '2026-12-31'));
  ok(s.owner.write('month.lock', { ym: '2026-12', area_ids: ['loc-a'] }));
  const r = ok(s.owner.write('day.confirm', { work_date: '2026-12-30' }));
  assert.deepEqual(r.data.confirms.map((c) => c.area_id), ['loc-b']);
  assert.equal(r.data.confirms[0].summary_json.runs, 1);
  assert.equal(errCode(s.owner.write('day.confirm', { work_date: '2026-12-30' })), 'ALREADY_CONFIRMED');
  const two = userClient(s.env, 'TBP-2', 3, '583923', 'loc-a,loc-b');
  ok(two.pin('583923'));
  assert.deepEqual(ok(two.write('day.confirm', { work_date: '2026-12-31' })).data.confirms.map((c) => c.area_id), ['loc-b']);
  // Chỉ đúng khu vực đã chốt, hoặc mọi khu vực đã chốt: vẫn chặn
  assert.equal(errCode(s.owner.write('day.confirm', { work_date: '2026-12-31', area_ids: ['loc-a'] })), 'MONTH_LOCKED');
  ok(s.owner.write('month.lock', { ym: '2026-12' }));
  assert.equal(errCode(s.owner.write('day.confirm', { work_date: '2026-12-29' })), 'MONTH_LOCKED');
});

/* ---------------- W5, W9, W10: lưu trữ năm ---------------- */

const runAll = (c) => { for (let i = 0; i < 40; i++) { const r = ok(c.call('archive.step', {})).data.run; if (r.phase === 'DONE' || r.phase === 'FAILED') return r; } };

test('W5 Không đạt chưa xử lý của năm đã lưu trữ: xử lý được (không kẹt ở Chờ xử lý); ghi khác của năm đó vẫn chặn', () => {
  const s = setup('2026-12-28T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007']);
  ok(s.check(t, 'TB-0007', '2026-12-28', 75));
  s.at('2028-01-05T09:00:00+07:00');
  ok(s.owner.write('archive.start', { year: 2026 }));
  assert.equal(runAll(s.owner).phase, 'DONE');
  const a = s.env.rows('Abnormals')[0];
  assert.equal(a.status, 'OPEN');
  ok(s.owner.write('abnormal.resolve', { abnormal_id: a.abnormal_id, resolution_vi: 'Đã thay két' }, { expected_version: a.record_version }));
  const run = s.env.rows('Runs')[0];
  assert.equal(errCode(s.owner.write('check.submit', { run_id: run.run_id, assignment_id: t.asg['TB-0007'], results: [{ item_key: t.key, value: 50 }] }, { expected_version: run.record_version })), 'YEAR_ARCHIVED');
});

test('W9 tệp lưu trữ giữ nguyên chữ: kỳ tháng "2026-12", ngày, ghi chú bắt đầu bằng "=" hoặc toàn số', () => {
  const s = setup('2026-12-28T08:00:00+07:00'), t = s.tpl('MONTH', ['TB-0007', 'TB-0031']);
  ok(s.check(t, 'TB-0007', '2026-12-28', 50, { note: '=bơm 2 dừng' }));
  ok(s.check(t, 'TB-0031', '2026-12-28', 50, { note: '007' }));
  s.at('2028-01-05T09:00:00+07:00');
  ok(s.owner.write('archive.start', { year: 2026 }));
  const run = runAll(s.owner);
  assert.equal(run.phase, 'DONE', run.error);
  const sh = s.env.g.SpreadsheetApp.openById(run.file_url.split('/d/')[1].split('/')[0]).getSheetByName('Runs').getDataRange().getValues();
  const col = (c) => sh.slice(1).map((r) => r[sh[0].indexOf(c)]);
  assert.deepEqual(plain(col('note')).sort(), ['007', '=bơm 2 dừng']);
  assert.deepEqual(plain(col('work_date')), ['2026-12-28', '2026-12-28']);
  assert.deepEqual(plain(col('period_key')), ['2026-12', '2026-12']);
  assert.equal(typeof col('filled_count')[0], 'number');
});

test('W10 lưu trữ năm nhắc cả tháng mới in hồ sơ cho một khu vực / một biểu; các khu vực in riêng đủ thì thôi nhắc', () => {
  const s = setup('2026-12-28T08:00:00+07:00'), t = s.tpl('DAY', ['TB-0007', 'TB-0031']);
  ok(s.check(t, 'TB-0007', '2026-12-28')); ok(s.check(t, 'TB-0031', '2026-12-28'));
  const print = (p) => {
    const d = ok(s.owner.call('dossier.start', { ym: '2026-12', ...p })).data;
    for (let n = 0; n < d.total;) n = ok(s.owner.call('dossier.step', { job_id: d.job_id, next: n })).data.next;
    ok(s.owner.call('dossier.finish', { job_id: d.job_id }));
  };
  const miss = () => ok(s.owner.call('archive.view', {})).data.years[0].months_without_dossier.includes('12');
  s.at('2027-02-05T09:00:00+07:00');
  assert.equal(miss(), true);
  print({ template_id: t.tid }); assert.equal(miss(), true, 'mới in một biểu');
  print({ area_id: 'loc-a' }); assert.equal(miss(), true, 'mới in khu vực A');
  print({ area_id: 'loc-b' }); assert.equal(miss(), false, 'A + B đủ');
});

/* ---------------- W6, W7, W8 ---------------- */

test('W6 chốt tháng lúc 02:00 ngày 01: ca 3 / kỳ ngày của ngày cuối tháng chưa hết → MONTH_NOT_ENDED; từ 06:00 thì chốt được', () => {
  const s = setup('2026-12-31T23:00:00+07:00'), t = s.tpl('SHIFT', ['TB-0007'], { shifts: '1,2,3' });
  s.at('2027-01-01T02:00:00+07:00');
  assert.equal(errCode(s.owner.write('month.lock', { ym: '2026-12' })), 'MONTH_NOT_ENDED');
  ok(s.check(t, 'TB-0007', '2026-12-31', 50, { shift: '3' }));
  s.at('2027-01-01T06:05:00+07:00');
  ok(s.owner.write('month.lock', { ym: '2026-12' }));
});

test('W7 bớt ca / đổi giờ ca sau khi chốt: bản in lại tháng đã chốt vẫn đủ ca, kỳ bỏ sót như lúc chốt', () => {
  const s = setup('2026-12-28T08:00:00+07:00'), t = s.tpl('SHIFT', ['TB-0007', 'TB-0031'], { shifts: '1,2,3' });
  ok(s.check(t, 'TB-0007', '2026-12-28', 50, { shift: '1' }));
  s.at('2027-01-02T09:00:00+07:00');
  ok(s.owner.write('month.lock', { ym: '2026-12' }));
  const before = [1, 2, 3].map((n) => s.grid('TB-0007', '2026-12', t.tid, String(n)));
  const pdf0 = s.pdf('TB-0007', '2026-12');
  assert.ok(pdf0.includes('22:00'));
  ok(s.owner.write('settings.edit', { changes: { shifts_json: [{ no: 1, start: '07:00', end: '15:00' }, { no: 2, start: '15:00', end: '23:00' }] }, reason: 'bỏ ca 3' }));
  assert.deepEqual([1, 2, 3].map((n) => s.grid('TB-0007', '2026-12', t.tid, String(n))), before);
  const pdf = s.pdf('TB-0007', '2026-12');
  assert.ok(pdf.includes('22:00'), 'bảng ca 3 biến mất khỏi bản in lại');
  assert.ok(!pdf.includes('07:00'));
  assert.deepEqual(plain(ok(s.owner.call('check.month', { machine_id: s.mac('TB-0007'), ym: '2026-12' })).data.frz.shifts).map((x) => x.no), [1, 2, 3]);
});

test('W8 chuẩn bị năm: biểu bảo dưỡng chỉ còn gán cho máy đã ngừng thì không nhắc xếp lịch', () => {
  const s = setup('2026-12-21T08:00:00+07:00');
  s.tpl('DAY', ['TB-0007'], { form_code: 'KB-01', items: [{ name_vi: 'Rò rỉ', input_type: 'PASS_FAIL' }, { name_vi: 'Vệ sinh lọc', input_type: 'PASS_FAIL', required: false, cycle: 'M' }] });
  s.env.g.dbReset_();
  assert.deepEqual(plain(s.env.g.yearPrep_('2026-12-21')[0].pm_missing), ['KB-01']);
  const f = meFeed({ rev: 'r9' });
  s.link.feed = { ...f, equipment: f.equipment.map((q) => (q.equipment_code === 'TB-0007' ? { ...q, status: 'RETIRED' } : q)) };
  s.env.g.dbReset_(); s.env.g.syncMachines_(true); s.env.g.dbReset_();
  assert.deepEqual(plain(s.env.g.yearPrep_('2026-12-21')[0]).pm_missing, []);
});

test('W1d lý do bỏ sót W53 đã in trong tháng 12 rồi chốt, sau đó ghi bù lượt W53: tháng 12 giữ lý do như lúc chốt, tháng 01 là đã kiểm', () => {
  const s = setup('2026-12-21T08:00:00+07:00'), t = s.tpl('WEEK', ['TB-0007']);
  s.at('2027-01-04T08:00:00+07:00');
  ok(s.owner.write('missed.reason', { missed_id: uuid(), assignment_id: t.asg['TB-0007'], work_date: '2026-12-31', reason_vi: 'Nghỉ Tết dương lịch' }));
  const before = s.grid('TB-0007', '2026-12', t.tid);
  ok(s.owner.write('month.lock', { ym: '2026-12' }));
  s.at('2027-01-04T10:00:00+07:00');
  ok(s.check(t, 'TB-0007', '2027-01-03'));
  assert.deepEqual(s.grid('TB-0007', '2026-12', t.tid), before);
  assert.ok(s.pdf('TB-0007', '2026-12').includes('Nghỉ Tết dương lịch'));
  assert.ok(!s.pdf('TB-0007', '2027-01').includes('Nghỉ Tết dương lịch'));
});

test('W1e máy gán biểu tuần sau khi tháng 12 đã chốt, kiểm W53 ngày 02/01: hồ sơ tháng 12 in lại không thêm máy đó', () => {
  const s = setup('2026-12-21T08:00:00+07:00'), t = s.tpl('WEEK', ['TB-0007']);
  ok(s.check(t, 'TB-0007', '2026-12-22'));
  s.at('2027-01-01T09:00:00+07:00');
  const secs = (ym) => ok(s.owner.call('dossier.start', { ym, drive: false })).data.sections.map((x) => x.code);
  assert.deepEqual(secs('2026-12'), ['TB-0007']);
  ok(s.owner.write('month.lock', { ym: '2026-12' }));
  s.at('2027-01-02T09:00:00+07:00');
  t.asg['TB-0031'] = uuid();
  ok(s.owner.write('assignment.edit', { assignment_id: t.asg['TB-0031'], machine_id: s.mac('TB-0031'), template_id: t.tid }));
  ok(s.check(t, 'TB-0031', '2027-01-02'));
  assert.deepEqual(secs('2026-12'), ['TB-0007']);
  assert.deepEqual(secs('2027-01'), ['TB-0007', 'TB-0031']);
});
