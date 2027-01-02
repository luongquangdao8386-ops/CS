// Kiểm tra máy: một phiếu = một máy × một mẫu × một kỳ (ca/ngày/tuần/tháng).
// Mỗi hạng mục hiện tiêu chuẩn ngay cạnh ô nhập; gõ tới đâu tô màu tới đó (Đạt / Cần chú ý / Không đạt) mà không vẽ lại
// ô đang gõ (iPhone giữ bàn phím số). Không đạt bắt buộc ghi chú, chụp ảnh được. Lưu vào hàng chờ trên máy, có mạng tự gửi.
import { bi, biText, esc, session, uuid, isoNowVN, fmtDate, fmtDateTime, nameText, blobToB64 } from '../core.js';
import { ICON, toast, dialog, $, $$ } from '../ui.js';
import { enqueue, supersedeStuck } from '../sync.js';
import { byId, recs, templateItems, roleLevel, can, today, nowMs, shifts, dayConfirms, monthLock, spillLock, users, userName, queuedRuns, queuedRunOps, queuedStuck, backdateDays, currentShift, offDay, pmDoneIndex, pmDueFor } from '../data.js';
import { effItem, storedItem, keepStd, judgeItem, stdText, warnText, fmtNumVi, numInput, stdBounds, currentPeriod, periodKey, periodSpan, addDaysIso, isoWeekKey, needStd, tplShifts, isPmItem } from '../judge.js';
import { loadFormDraft, saveFormDraft, clearFormDraft, writeWithPin, writeFail } from '../form.js';
import { processPhoto } from '../media.js';
import { meDueLive, meItemsFor, meCardHtml } from '../me-pm.js';
import { syncNow, updateSyncStatus, refreshAfterSend, afterCommit, openResolved } from '../app.js';
import { openScanner, parseScan, resolveScan } from '../scan.js';
import { scanNeeded, scannedLately, markScanned, SCAN_VALID_MIN } from '../scan-gate.js';
import { navigate, refresh, lastNavKind } from '../router.js';
import { leaveAllFilter } from './today.js';

const MAX_PHOTOS = 3;
/** Cho kiểm sớm trước giờ bắt đầu kỳ tối đa (phút) */
const EARLY_MIN = 15;
/** Nháp phiếu chỉ để vẽ lại màn / app bị tắt lúc phiếu đang mở; quá số giờ này thì bỏ */
const DRAFT_HOURS = 12;
/** Phiếu đang mở trên màn (khóa nháp): chỉ phiếu này được ghi nháp, rời phiếu là thôi (d1.57) */
let liveDraft = null;
/** Phiếu đang mở đã qua bước quét QR (khóa nháp): vẽ lại màn (xoay máy, đồng bộ) lúc hết hạn quét thì không khóa phiếu đang ghi dở (d1.63) */
let scanPassed = null;

/** Ô số: "5,4" và "5.4" đều được; trống → null; sai → NaN */
export function parseNum(raw) {
  const t = String(raw ?? '').trim().replace(/[\s  ]/g, '');
  if (!t) return null;
  if (!/^[-+]?\d+(?:[.,]\d+)?$/.test(t) && !/^[-+]?[.,]\d+$/.test(t)) return NaN;
  return Number(t.replace(',', '.'));
}

/** Chữ một kỳ: "Ca 1 · 早班 · 28/10/2026", "Tuần 44 · 第44周 (26/10 – 01/11/2026)", "Tháng 10/2026" */
export function periodLabel(freq, workDate, shift) {
  if (freq === 'SHIFT') return `${bi('shift.name' + shift)} · ${esc(fmtDate(workDate))}`;
  if (freq === 'WEEK') {
    const wd = new Date(workDate + 'T00:00:00Z').getUTCDay() || 7;
    const mon = addDaysIso(workDate, 1 - wd), sun = addDaysIso(mon, 6);
    return `${bi('period.week', { N: isoWeekKey(workDate).slice(-2) })} (${esc(fmtDate(mon).slice(0, 5))} – ${esc(fmtDate(sun))})`;
  }
  if (freq === 'MONTH') return bi('period.month', { M: workDate.slice(5, 7) + '/' + workDate.slice(0, 4) });
  return esc(fmtDate(workDate));
}

/** Hạng mục của lượt đã kiểm theo phiên bản mẫu cũ: dựng lại từ kết quả đã lưu (tên, kiểu nhập, tiêu chuẩn lúc kiểm) */
function itemsFromRun(run, tplByKey) {
  return (run.results_json || []).map((r) => {
    const ti = tplByKey.get(r.item_key) || {};
    return { ...(r.std || {}), item_key: r.item_key, step_no: r.step_no, group_key: r.group_key, name_vi: r.name_vi, name_zh: r.name_zh, input_type: r.input_type, unit: r.unit, how_vi: ti.how_vi || '', how_zh: ti.how_zh || '', photo_on_fail: !!ti.photo_on_fail, required: r.pm ? false : ti.required !== false, cycle: r.cycle || (r.pm ? ti.cycle || 'M' : '') };
  });
}

const isNum = (it) => it.input_type === 'NUMBER' || it.input_type === 'THREE_PHASE';

/**
 * Phiếu kiểm: hạng mục ghi số (số đo, dòng 3 pha) lên đầu để nhập liền một mạch trên điện thoại, còn lại theo sau (người dùng yêu cầu
 * 31/12/2026, d1.66). Trong mỗi phần giữ thứ tự của mẫu. Chỉ là thứ tự trên màn: mẫu, kết quả lưu, Bảng tháng, biểu in theo mẫu như cũ.
 */
function numbersFirst(items) {
  return [...items.filter(isNum), ...items.filter((it) => !isNum(it))];
}

/** Giá trị nhập (chuỗi như người dùng gõ) từ một kết quả đã lưu */
function valFromResult(r) {
  const v = { note: r.note || '' };
  if (r.value !== undefined && r.value !== null) v.value = numInput(r.value);
  if (Array.isArray(r.values)) v.values = r.values.map((x) => (x === null ? '' : numInput(x)));
  if (r.choice) v.choice = r.choice;
  if (r.pass === true || r.pass === false) v.pass = r.pass;
  if (r.text) v.text = r.text;
  if (r.stop) v.stop = true;
  return v;
}

/** Hai giá trị nhập của một mục có như nhau (trống, null, không có = nhau) */
const valSig = (v) => JSON.stringify([v && v.value || '', (v && v.values || []).map((x) => x || '').join('|').replace(/^\|+$/, ''), v && v.choice || '', v && (v.pass === true || v.pass === false) ? v.pass : '', v && v.text || '', v && v.note || '']);

/** Kỳ của phiếu đang mở (link không có ?d=): vẽ lại màn (xoay máy) lúc vừa sang ca/ngày mới thì vẫn là phiếu đang ghi (d1.48) */
let openPer = null;

/** Kỳ mặc định khi mẫu theo ca không có ca đang chạy: ca gần nhất đã bắt đầu của mẫu */
function lastStartedShiftPeriod(tpl, sh) {
  const allowed = tplShifts(tpl, sh);
  const now = nowMs();
  for (let back = 0; back <= 1; back++) {
    const d = addDaysIso(today(), -back);
    const cands = allowed.map((s) => ({ s, sp: periodSpan('SHIFT', { date: d }, s, sh) })).filter((x) => x.sp.start <= now).sort((a, b) => b.sp.start - a.sp.start);
    if (cands.length) return { work_date: d, shift: cands[0].s, period_key: periodKey('SHIFT', d, cands[0].s) };
  }
  return null;
}

export async function renderCheck(view, { shell, params, query, app, isCurrent }) {
  shell.setScreen({ title: 'check.title', back: '/today' });
  const asg = await byId('ASSIGNMENT', params.assignment);
  const tpl = asg && await byId('TEMPLATE', asg.template_id);
  const mac = asg && await byId('MACHINE', asg.machine_id);
  if (!asg || !tpl || !mac) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.not_found')}</p><a class="btn small" href="#/">${bi('nav.home')}</a></div>`; return; }
  const area = await byId('AREA', mac.area_id);
  const sh = shifts();
  const lvl = roleLevel();
  const me = session.user && session.user.user_id;
  const um = await users();

  // ---- Kỳ kiểm: ?d=ngày&s=ca (ghi bù kỳ đã qua) hoặc kỳ đang chạy ----
  let per = null;
  if (query.d && /^\d{4}-\d{2}-\d{2}$/.test(query.d)) {
    const s = tpl.frequency === 'SHIFT' ? String(query.s || '') : '';
    per = { work_date: query.d, shift: s, period_key: periodKey(tpl.frequency, query.d, s) };
  } else if (lastNavKind() === 'refresh' && openPer && openPer.asg === asg.assignment_id) {
    per = openPer.per;
  } else {
    per = currentPeriod(tpl, new Date(nowMs()), sh);
  }
  let offShift = false;
  if (!per) { per = lastStartedShiftPeriod(tpl, sh); offShift = true; }
  openPer = per && !query.d ? { asg: asg.assignment_id, per } : null;
  if (!per) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('check.no_period')}</p></div>`; return; }

  // ---- Lượt đã có trong kỳ (bản máy chủ) và bản trong hàng chờ của tôi ----
  const runs = (await recs('RUN')).filter((r) => r.assignment_id === asg.assignment_id);
  const run = runs.find((r) => r.period_key === per.period_key) || null;
  // Bản trên máy bị máy chủ từ chối/xung đột (vd kỳ này đã kiểm từ máy khác): có lượt máy chủ thì hiện bản máy chủ, lưu lại sẽ thay bản cũ
  const qLast = (await queuedRuns()).get(asg.assignment_id + '|' + per.period_key) || null;
  const stuckQ = queuedStuck(qLast) ? qLast : null;
  const queued = stuckQ && run ? null : qLast;
  const prev = runs.filter((r) => r.period_key !== per.period_key && String(r.work_date) <= per.work_date)
    .sort((a, b) => String(b.checked_at).localeCompare(String(a.checked_at)))[0] || null;
  const prevVal = new Map((prev && prev.results_json || []).map((r) => [r.item_key, r.value_text]));

  // ---- Hạng mục ----
  const tplItems = await templateItems(tpl.template_id);
  const tplByKey = new Map(tplItems.map((x) => [x.item_key, x]));
  // Phiếu còn chờ gửi (máy chủ chưa có) theo phiên bản đang hiện trên màn, không giữ phiên bản lúc ghi lần đầu (d1.48)
  const rev = run ? Number(run.template_revision) : Number(tpl.revision);
  const oldRev = rev !== Number(tpl.revision);
  const runRes = new Map(((run && run.results_json) || []).map((r) => [r.item_key, r]));
  // Hạng mục máy này không có (bỏ ở Tiêu chuẩn riêng): không hiện, trừ khi lượt đã có giá trị cho nó
  const hasVal = new Set([...((run && run.results_json) || []).filter((r) => (r.result && r.result !== 'EMPTY') || (r.note || '').trim()), ...((queued && queued.payload.results) || [])].map((r) => r.item_key));
  // Mục đã chấm giữ tiêu chuẩn lúc kiểm; mục còn trống theo tiêu chuẩn hiện tại (d1.48, như evaluateRun_ của máy chủ)
  const cur = (ti) => { const r = runRes.get(ti.item_key); return keepStd(r, false) ? storedItem(ti, r) : effItem(ti, asg.overrides_json); };
  // Phiếu theo phiên bản mẫu cũ: thêm việc bảo dưỡng của mẫu hiện tại (mẫu có phần bảo dưỡng sau khi phiếu đã lưu, d1.48)
  const all = (oldRev
    ? [...itemsFromRun(run, tplByKey).map((ti) => ({ ...effItem(ti, null), how_vi: ti.how_vi, how_zh: ti.how_zh, cycle: ti.cycle })), ...tplItems.filter((ti) => isPmItem(ti) && !runRes.has(ti.item_key)).map(cur)]
    : tplItems.map(cur)).filter((it) => !it.off || hasVal.has(it.item_key));
  // Bảo dưỡng định kỳ trong biểu (d1.25): mục có chu kỳ chỉ hiện ngày có lịch KH (và các ngày sau khi quá hạn chưa làm), hoặc khi phiếu đã ghi
  const curRunId = run ? run.run_id : queued ? queued.payload.run_id : '';
  const pmDue = new Map(pmDueFor(tpl, asg, per.work_date, await pmDoneIndex(), all.filter(isPmItem), curRunId).map((x) => [x.item.item_key, x]));
  const daily = numbersFirst(all.filter((it) => !isPmItem(it)));
  const pmList = all.filter((it) => isPmItem(it) && (pmDue.has(it.item_key) || hasVal.has(it.item_key)));
  // Việc bảo dưỡng làm ở M&E trên máy này (d1.32): chỉ để biết — hiện khi phiếu là hôm nay / hôm qua (ca đêm); bản cũ thì hỏi lại nền
  const meShow = per.work_date >= addDaysIso(today(), -1);
  const meRec = meShow ? await meDueLive((n) => {
    const slot = view.querySelector('#ck-me-slot');
    if (slot && slot.isConnected) slot.innerHTML = meCardHtml(meItemsFor(n, mac.machine_id));
  }) : null;
  const meCard = meShow ? meCardHtml(meItemsFor(meRec, mac.machine_id)) : '';
  const items = [...daily, ...pmList];
  if (!items.length) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('check.no_items')}</p></div>`; return; }

  // ---- Quyền sửa ----
  const locked = (await dayConfirms(per.work_date, mac)).length > 0;
  // Tháng đã chốt (d1.22): chỉ xem; mở khóa ở Báo cáo → Hồ sơ tháng (Trưởng bộ phận + PIN)
  const mLock = await monthLock(String(per.work_date).slice(0, 7), mac.area_id, mac.machine_id) || await spillLock(run, mac);
  const canCheck = await can('check.submit');
  // Người khác đã ghi (d1.25): người kiểm cấp 2 điền được mục còn trống của phiếu người khác (người bảo dưỡng ghi thêm phần bảo dưỡng),
  // mục người khác đã ghi thì chỉ xem; chủ phiếu và Trưởng bộ phận sửa được mọi mục
  const byOf = (r) => (r && r.by) || (run && run.checked_by) || '';
  const takenBy = new Map(lvl < 3 && run && run.checked_by !== me ? (run.results_json || []).filter((r) => (r.result && r.result !== 'EMPTY') || (r.note || '').trim()).filter((r) => byOf(r) !== me).map((r) => [r.item_key, byOf(r)]) : []);
  const notMine = !!run && run.checked_by !== me && lvl < 3;
  const others = notMine && items.every((it) => takenBy.has(it.item_key));
  const tooOld = !run && per.work_date < addDaysIso(today(), -backdateDays());
  // Kỳ chưa bắt đầu (vd chọn ca 3 lúc đang ca 1): chưa cho kiểm trước
  const notYet = !run && !queued && periodSpan(tpl.frequency, { date: per.work_date, last: per.work_date }, per.shift, sh).start > nowMs() + EARLY_MIN * 60000;
  const roBase = !canCheck || !!mLock || locked || others || tooOld || notYet || !mac.active || (!run && (!asg.active || !tpl.active));
  // Bắt buộc quét QR (d1.63): chưa quét tem của máy thì chỉ xem. Bản trên máy bị máy chủ từ chối đã qua bước quét lúc ghi: sửa rồi gửi lại được ngay
  const draftKey = 'check:' + asg.assignment_id + '|' + per.period_key;
  const needScan = !roBase && !stuckQ && scanNeeded(mac) && !scannedLately(mac.machine_id) && !(lastNavKind() === 'refresh' && scanPassed === draftKey);
  if (isCurrent()) scanPassed = roBase || needScan ? null : draftKey;
  const ro = roBase || needScan;
  const offK = offDay(tpl, per.work_date); // ngày nghỉ theo lịch: không bắt buộc kiểm, kiểm vẫn được
  // Điền nhanh như ghi biểu: "Tất cả ✓" (hạng mục chọn có lựa chọn Đạt, Đạt/Không đạt) · "Máy dừng (B)" (hạng mục có lựa chọn B)
  const okChoice = (it) => (it.choices_json || []).find((c) => c.sym === '✓') || (it.choices_json || []).find((c) => c.result === 'OK' && c.code === 'OK') || null;
  const stopChoice = (it) => (it.choices_json || []).find((c) => c.code === 'STOP') || null;
  const free = (it) => !takenBy.has(it.item_key);
  const itemRo = (it) => ro || !free(it);
  const fillOk = daily.filter((it) => free(it) && (it.input_type === 'PASS_FAIL' || (it.input_type === 'CHOICE' && okChoice(it))));
  const fillStop = daily.filter((it) => free(it) && it.input_type === 'CHOICE' && stopChoice(it));
  const roWhy = !canCheck ? 'check.ro_level' : mLock ? 'check.ro_month' : locked ? 'check.ro_locked' : others ? 'check.ro_others' : tooOld ? 'check.ro_old' : notYet ? 'check.ro_future' : 'check.ro_inactive';

  // ---- Giá trị ban đầu: nháp đang gõ > bản trong hàng chờ > bản máy chủ ----
  const vals = {};
  const fromResults = (list) => { for (const r of list || []) vals[r.item_key] = valFromResult(r); };
  if (run) fromResults(run.results_json);
  let overallNote = run ? run.note || '' : '';
  if (queued) {
    const p = queued.payload;
    fromResults(p.results);
    overallNote = p.note || '';
  }
  // Rời phiếu mà chưa bấm Lưu thì bỏ phần đã tích/đã gõ (người dùng chốt 24/12/2026, d1.57). Nháp chỉ còn khi phiếu chưa hề bị rời:
  // vẽ lại màn, app bị tắt lúc phiếu đang mở (iPhone mở máy ảnh, lên bản mới), hết phiên phải đăng nhập lại
  const dr = !ro ? await loadFormDraft(draftKey) : null;
  const draft = dr && dr.saved && Date.now() - dr.saved < DRAFT_HOURS * 3600000 ? dr : null;
  if (!roBase && isCurrent()) {
    liveDraft = needScan ? null : draftKey;
    app.onLeave = () => { liveDraft = null; clearFormDraft(draftKey).catch((e) => console.warn('draft', e)); };
  }
  // Nháp chỉ đè ô mình đã đổi so với lúc mở phiếu (base): người khác ghi thêm / sửa trong lúc nháp còn đó thì số mới của họ giữ nguyên (d1.48)
  const base = JSON.parse(JSON.stringify(vals)), baseNote = overallNote;
  if (draft && draft.vals) {
    for (const [k, v] of Object.entries(draft.vals)) if (!draft.base || valSig(v) !== valSig(draft.base[k])) vals[k] = v;
    if (!draft.base || (draft.note ?? '') !== (draft.base_note ?? '')) overallNote = draft.note ?? overallNote;
  }
  // Mục người khác đã ghi: luôn theo bản máy chủ (nháp cũ không đè)
  if (takenBy.size) for (const r of run.results_json || []) if (takenBy.has(r.item_key)) vals[r.item_key] = valFromResult(r);
  if (notMine) overallNote = run.note || '';
  const runId = run ? run.run_id : (queued ? queued.payload.run_id : (draft && draft.run_id) || uuid());
  // item_key → [{id, b64, thumb_b64}]; ảnh nằm trong nháp như chữ đang gõ (d1.47: iPhone tắt app lúc mở máy ảnh, app lên bản mới… thì ảnh còn)
  const photos = (draft && draft.photos) || {};
  items.forEach((it) => { if (!vals[it.item_key]) vals[it.item_key] = {}; });
  const docs = run ? (await recs('DOCUMENT')).filter((d) => d.parent_run_id === run.run_id) : [];

  // ---- Máy dừng (d1.67, người dùng yêu cầu 02/01/2027): phiếu có mục tích Máy dừng thì ô số còn trống khóa lại, ghi B, không tính thiếu ----
  // Ô đã có số thì giữ số. Một biểu chung nhiều máy (bơm dự phòng dừng, máy vẫn chạy): bấm "Máy chạy, ghi số" là mở lại các ô số
  let numOpen = !!(draft && draft.num_open);
  let typing = null; // ô số đang gõ: xóa hết số để gõ lại thì chưa khóa, rời ô mới khóa
  const stopped = () => daily.some((it) => it.input_type === 'CHOICE' && vals[it.item_key].choice === 'STOP' && stopChoice(it));
  const isIdle = (it) => {
    const v = vals[it.item_key];
    if (!isNum(it) || isPmItem(it) || [v.value, ...(v.values || [])].some((x) => String(x || '').trim())) return false;
    return itemRo(it) ? !!v.stop : !numOpen && typing !== it.item_key && stopped();
  };

  // ---- Đánh giá một hạng mục từ chuỗi đang gõ ----
  const evalItem = (it) => {
    if (isIdle(it)) return { result: 'OK', stop: true, input: {} };
    const v = vals[it.item_key] || {};
    const input = {};
    let bad = false;
    if (it.input_type === 'NUMBER') { const n = parseNum(v.value); if (Number.isNaN(n)) bad = true; else input.value = n; }
    else if (it.input_type === 'THREE_PHASE') {
      const arr = [0, 1, 2].map((i) => parseNum((v.values || [])[i]));
      if (arr.some((x) => Number.isNaN(x))) bad = true; else input.values = arr;
    } else if (it.input_type === 'CHOICE') input.choice = v.choice || null;
    else if (it.input_type === 'PASS_FAIL') input.pass = v.pass;
    else input.text = v.text || '';
    if (bad) return { result: 'BAD', input };
    return { ...judgeItem(it, input), input };
  };
  const msgOf = (it, j) => {
    if (j.result === 'BAD') return biText('chk.bad_number');
    if (it.input_type === 'NUMBER' && (j.result === 'FAIL' || j.result === 'WARN')) {
      const b = stdBounds(it), n = j.input.value, u = it.unit || '';
      if (j.result === 'FAIL' && b.min !== null && n < b.min) return biText('chk.below', { D: fmtNumVi(Math.round((b.min - n) * 1000) / 1000), U: u });
      if (j.result === 'FAIL' && b.max !== null && n > b.max) return biText('chk.above', { D: fmtNumVi(Math.round((n - b.max) * 1000) / 1000), U: u });
      return biText('chk.near');
    }
    if (it.input_type === 'THREE_PHASE' && (j.result === 'FAIL' || j.result === 'WARN')) {
      const b = stdBounds(it);
      const out = (j.input.values || []).some((x) => (b.min !== null && x < b.min) || (b.max !== null && x > b.max));
      if (j.result === 'FAIL') return biText(out ? 'chk.phase_out' : 'chk.imb_high', { P: fmtNumVi(j.imb) });
      return biText('chk.near');
    }
    return '';
  };

  // ---- Vẽ ----
  const pill = (r) => bi('res.' + (r === 'BAD' ? 'EMPTY' : r));
  const stdLine = (it) => {
    const s = stdText(it, 'vi'), z = stdText(it, 'zh');
    const w = warnText(it);
    const pv = prevVal.get(it.item_key);
    const std = s ? `${bi('chk.std')}: <b>${esc(s)}</b>${z && z !== s ? ` <span class="zh">${esc(z)}</span>` : ''}` : '';
    const need = needStd(it) ? `<span class="tag warn ci-need">${bi('chk.need_std')}</span>` : '';
    return [std, w ? `${bi('chk.warn_at')} ${esc(w)}` : '', it.overridden ? `<span class="tag">${bi('chk.own_std')}</span>` : '', need, pv ? `${bi('chk.prev')}: ${esc(pv)}` : ''].filter(Boolean).join(' · ');
  };
  const inputHtml = (it, i) => {
    const v = vals[it.item_key];
    const dis = itemRo(it) ? ' disabled' : '';
    if (it.input_type === 'NUMBER') {
      return `<div class="ci-num"><label for="v-${i}">${bi('chk.measure')}</label>
        <input class="inp ci-inp" id="v-${i}" data-i="${i}" data-f="value" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" value="${esc(v.value || '')}"${dis}>
        <span class="ci-unit">${esc(it.unit || '')}</span></div>`;
    }
    if (it.input_type === 'THREE_PHASE') {
      return `<div class="ci-3p">${['R', 'S', 'T'].map((ph, k) => `<div><label for="v-${i}-${k}">${bi('chk.phase', { P: ph })}${it.unit ? ` (${esc(it.unit)})` : ''}</label>
        <input class="inp ci-inp" id="v-${i}-${k}" data-i="${i}" data-f="values" data-k="${k}" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" value="${esc((v.values || [])[k] || '')}"${dis}></div>`).join('')}</div>
        <div class="ci-imb muted small">${bi('chk.imb')}: <b data-imb="${i}">—</b></div>`;
    }
    if (it.input_type === 'CHOICE') {
      // Ký hiệu như biểu giấy (✓ ✗ △ ○ ● B): ký hiệu to, chữ nhỏ bên dưới, 3 nút một hàng
      const syms = (it.choices_json || []).some((c) => c.sym);
      return `<div class="ci-opts${syms ? ' syms' : ''}">${(it.choices_json || []).map((c) => `<button type="button" class="opt res-${(c.result || 'OK').toLowerCase()}${v.choice === c.code ? ' on' : ''}" data-i="${i}" data-choice="${esc(c.code)}"${dis}>${c.sym ? `<span class="opt-sym">${esc(c.sym)}</span>` : ''}<span class="vi">${esc(c.vi || c.zh)}</span><span class="zh">${esc(c.zh || '')}</span></button>`).join('')}</div>`;
    }
    if (it.input_type === 'PASS_FAIL') {
      return `<div class="ci-opts two"><button type="button" class="opt res-ok${v.pass === true ? ' on' : ''}" data-i="${i}" data-pass="1"${dis}>${bi('res.PASS')}</button>
        <button type="button" class="opt res-fail${v.pass === false ? ' on' : ''}" data-i="${i}" data-pass="0"${dis}>${bi('res.NOT_PASS')}</button></div>`;
    }
    return `<textarea class="inp ci-text" id="v-${i}" data-i="${i}" data-f="text" rows="2" maxlength="500"${dis}>${esc(v.text || '')}</textarea>`;
  };
  const itemHtml = (it, i) => {
    // Cách kiểm tra (và xử lý khi không đạt): ngắn thì hiện luôn, dài thì gập lại, chạm để xem
    const howT = [it.how_vi, it.how_zh].filter(Boolean);
    const how = !howT.length ? '' : howT.join('').length <= 90
      ? `<div class="ci-how muted small">${bi('chk.how')}: ${esc(howT.join(' · '))}</div>`
      : `<details class="ci-how small"><summary>${bi('chk.how')}</summary>${howT.map((x) => `<p class="ci-how-t">${esc(x)}</p>`).join('')}</details>`;
    const nDocs = docs.filter((d) => d.item_key === it.item_key).length;
    const iro = itemRo(it);
    const pm = isPmItem(it);
    const due = pm ? pmDue.get(it.item_key) : null;
    const tags = pm
      ? `<span class="tag pm-cyc">${bi('cycle.' + it.cycle)}</span>${due ? `<span class="tag">${bi('pm.plan_on', { D: fmtDate(due.plan).slice(0, 5) })}</span>${due.overdue && !due.done ? `<span class="tag pm-tag over">${bi('pm.late_n', { N: due.late })}</span>` : ''}` : ''}`
      : (it.required === false ? `<span class="tag ci-opt">${bi('chk.optional')}</span>` : '');
    const by = takenBy.get(it.item_key);
    return `<div class="ci${pm ? ' ci-pm' : ''}" id="ci-${i}" data-i="${i}">
      <div class="ci-head"><div class="ci-name"><div class="vi">${esc(it.name_vi || it.name_zh)}</div>${it.name_zh && it.name_vi ? `<div class="zh">${esc(it.name_zh)}</div>` : ''}${tags}${by && !ro ? `<span class="tag">${bi('pm.by', { U: userName(um, by) })}</span>` : ''}</div><span class="ci-pill" id="pill-${i}"></span></div>
      ${stdLine(it) ? `<div class="ci-std small">${stdLine(it)}</div>` : (it.input_type === 'PASS_FAIL' ? '' : `<div class="ci-std small"><span class="muted">${bi('chk.no_std')}</span></div>`)}
      ${inputHtml(it, i)}
      <div class="ci-msg" id="msg-${i}" hidden></div>
      ${isNum(it) && !pm ? `<div class="ci-stop small" id="stp-${i}" hidden><span>${bi('chk.stopped_hint')}</span>${iro ? '' : `<button type="button" class="btn tiny" data-run="${i}">${bi('chk.stop_run')}</button>`}</div>` : ''}
      ${how}
      <div class="ci-note" id="note-${i}" hidden>
        <label for="n-${i}" id="nl-${i}"></label>
        <textarea class="inp" id="n-${i}" data-i="${i}" data-f="note" rows="2" maxlength="500"${iro ? ' disabled' : ''}>${esc(vals[it.item_key].note || '')}</textarea>
        ${iro ? '' : `<div class="row ci-photo"><label class="btn small">${ICON.camera}<span>${bi('chk.photo')}</span><input type="file" accept="image/*" capture="environment" data-photo="${i}" hidden></label><span class="muted small" id="pc-${i}"></span></div>`}
        ${nDocs ? `<div class="muted small">${bi('chk.photos_saved', { N: nDocs })}</div>` : ''}
        ${iro || !it.photo_on_fail || nDocs ? '' : `<div class="small t-amber-text ci-photo-need" id="phn-${i}" hidden>${bi('chk.photo_remind')}</div>`}
        <div class="muted small ci-tell" id="tell-${i}" hidden>${bi('chk.tell_c3')}</div>
      </div>
      ${iro ? '' : `<button type="button" class="link-btn small" id="addn-${i}" data-addnote="${i}">＋ ${bi('chk.add_note')}</button>`}
    </div>`;
  };
  let lastGroup = null;
  const body = daily.map((it, i) => {
    const g = it.group_key || 'OTHER';
    const head = g !== lastGroup ? `<h2 class="grp-title">${bi('grp.' + g)}</h2>` : '';
    lastGroup = g;
    return head + itemHtml(it, i);
  }).join('');
  // Phần bảo dưỡng: tiêu đề riêng (như phần "Bảo dưỡng định kỳ" của biểu giấy)
  const pmBody = pmList.length ? `<section class="pm-sec" id="ck-pm"><h2 class="grp-title pm-title">${bi(per.work_date === today() ? 'pm.today' : 'pm.on_day', { D: fmtDate(per.work_date) })} <span class="muted small" id="ck-pm-n"></span></h2>
    <p class="muted small">${bi('pm.hint')}</p>${pmList.map((it, k) => itemHtml(it, daily.length + k)).join('')}</section>` : '';
  const checker = run ? userName(um, run.checked_by) : (session.user && session.user.display_name);
  view.innerHTML = `<div class="ck-root"><div class="check-page">
    <section class="card mac-card">
      <div class="mac-top"><span class="code">${esc(mac.machine_code)}</span><span class="per-chip">${periodLabel(tpl.frequency, per.work_date, per.shift)}${tpl.frequency === 'SHIFT' ? (() => { const d = sh.find((x) => String(x.no) === per.shift); return d ? ` · ${esc(d.start)} – ${esc(d.end)}` : ''; })() : ''}</span></div>
      <div class="mac-name">${esc(nameText(mac))}</div>
      <div class="muted small">${area ? esc(nameText(area)) + ' · ' : ''}${bi('check.template')}: ${esc(nameText(tpl))} (${bi('rpt.revision', { N: rev })})</div>
      <div class="muted small">${bi('rpt.row_checker')}: ${esc(checker || '')}${run ? ' · ' + esc(fmtDateTime(run.checked_at)) : ''}</div>
      <div class="row mac-links"><a class="btn tiny" href="#/month?m=${encodeURIComponent(mac.machine_id)}">${ICON.calendar}<span>${bi('nav.month')}</span></a>
        <a class="btn tiny" href="#/m/${encodeURIComponent(mac.machine_id)}">${ICON.equipment}<span>${bi('check.machine')}</span></a>
        ${ro ? '' : `<button type="button" class="btn tiny" id="ck-period">${ICON.calendar}<span>${bi('check.change_period')}</span></button>`}</div>
    </section>
    ${offShift && !query.d ? `<p class="banner warn">${bi('check.off_shift')}</p>` : ''}
    ${offK && !run && !queued ? `<p class="banner info">${bi(pmList.length ? 'pm.offday' : 'check.offday', { K: biText('off.' + offK) })}</p>` : ''}
    ${notMine && !others && !ro ? `<p class="banner info">${bi('pm.others_fill', { U: userName(um, run.checked_by) })}</p>` : ''}
    ${needScan ? `<p class="banner info" id="ck-need-scan">${bi('check.need_scan', { C: mac.machine_code, N: SCAN_VALID_MIN })}</p>` : ro ? `<p class="banner warn">${mLock ? bi('check.ro_month', { M: mLock.ym.slice(5, 7) + '/' + mLock.ym.slice(0, 4) }) + (lvl >= 3 ? ` <a class="btn tiny" href="#/reports/dossier?ym=${esc(mLock.ym)}">${ICON.lock}<span>${bi('lock.open_dossier')}</span></a>` : `<br><span class="small">${bi('lock.ask_unlock')}</span>`) : bi(roWhy)}${locked && !mLock && lvl >= 3 ? ` <button type="button" class="btn tiny" id="ck-unlock">${ICON.lock}<span>${bi('check.unconfirm')}</span></button>` : locked && !mLock ? `<br><span class="small">${bi('check.ask_unconfirm')}</span>` : ''}</p>` : ''}
    ${queued && !stuckQ ? `<p class="banner info">${bi('check.queued_note')}</p>` : ''}
    ${stuckQ ? `<p class="banner warn" id="ck-stuck">${bi('check.draft_stuck')} ${bi(ro ? 'check.draft_stuck_ro' : 'check.draft_stuck_save')}${stuckMsg(stuckQ)} <a class="btn tiny" href="#/account/drafts">${bi('tile.drafts')}</a></p>` : ''}
    ${run && !ro ? `<p class="banner info">${bi('check.editing')}</p>` : ''}
    <div id="ck-me-slot">${meCard}</div>
    <div class="ck-progress"><div class="row between small"><span>${bi('chk.filled')} <b id="ck-filled"></b></span><span id="ck-pct"></span></div><div class="bar-track"><div class="bar-fill" id="ck-bar"></div></div></div>
    ${ro || !fillOk.length ? '' : `<div class="row ck-fill"><button type="button" class="btn small" id="ck-all-ok">${bi('chk.all_ok')}</button>${fillStop.length ? `<button type="button" class="btn small" id="ck-all-stop">${bi('chk.all_stop')}</button>` : ''}<span class="muted small">${bi('chk.fill_hint')}</span></div>`}
    ${body}
    ${pmBody}
    <div class="fld"><label for="ck-note">${bi('chk.overall_note')}</label><textarea class="inp" id="ck-note" rows="2" maxlength="500"${ro || notMine ? ' disabled' : ''}>${esc(overallNote)}</textarea></div>
    <div class="ck-spacer"></div>
  </div>
  ${needScan ? `<div class="ck-bar" id="ck-foot"><button type="button" class="btn primary block" id="ck-scan">${ICON.scan}<span>${bi('check.scan_btn')}</span></button></div>` : ro ? '' : `<div class="ck-bar" id="ck-foot">
    <div class="ck-sum small"><span id="ck-s-filled"></span><span class="t-red-text" id="ck-s-fail"></span><span class="t-amber-text" id="ck-s-warn"></span></div>
    <div class="ck-left small" id="ck-left" hidden></div>
    <button type="button" class="btn primary block" id="ck-save">${bi('btn.save')}</button>
    <div class="muted small center">${bi('chk.offline_ok')}</div>
  </div>`}</div>`;
  // Sự kiện gắn vào khung con (vẽ lại cùng màn thay khung, không gắn chồng)
  const R = view.firstElementChild;

  // ---- Tô màu một hạng mục (không đụng ô đang gõ) ----
  const results = new Array(items.length);
  const paint = (i) => {
    const it = items[i];
    const j = evalItem(it);
    results[i] = j;
    const card = $('#ci-' + i, R);
    card.className = 'ci' + (isPmItem(it) ? ' ci-pm' : '') + ' st-' + (j.stop ? 'stop' : j.result.toLowerCase());
    $('#pill-' + i, R).innerHTML = j.stop ? bi('chk.stopped') : pill(j.result);
    const sp = $('#stp-' + i, R);
    if (sp) {
      sp.hidden = !j.stop;
      $$('.ci-inp', card).forEach((x) => { x.disabled = itemRo(it) || !!j.stop; x.placeholder = j.stop ? 'B' : ''; });
    }
    const m = msgOf(it, j);
    const mb = $('#msg-' + i, R);
    mb.hidden = !m; mb.textContent = m;
    const imb = $(`[data-imb="${i}"]`, R);
    if (imb) imb.textContent = j.imb !== undefined ? fmtNumVi(j.imb) + ' %' : '—';
    const v = vals[it.item_key];
    const fail = j.result === 'FAIL';
    const nb = $('#note-' + i, R);
    const wantNote = fail || !!(v.note && v.note.trim()) || nb.dataset.open === '1';
    nb.hidden = !wantNote;
    $('#nl-' + i, R).innerHTML = fail ? `${bi('chk.note_required')} <span class="req">*</span>` : bi('chk.note');
    const tell = $('#tell-' + i, R);
    if (tell) tell.hidden = !fail;
    const add = $('#addn-' + i, R);
    if (add) add.hidden = wantNote;
    const pc = $('#pc-' + i, R);
    if (pc) pc.textContent = (photos[it.item_key] || []).length ? biText('chk.photo_n', { N: photos[it.item_key].length }) : '';
    // Mẫu đánh dấu "Nhắc chụp ảnh khi Không đạt": nhắc tới khi có ảnh (không chặn lưu)
    const phn = $('#phn-' + i, R);
    if (phn) phn.hidden = !fail || (photos[it.item_key] || []).length > 0;
    card.classList.toggle('need-note', fail && !(v.note || '').trim() && card.dataset.tried === '1');
  };
  const has = (j) => j && j.result !== 'EMPTY' && j.result !== 'BAD';
  const summary = () => {
    // Tiến độ theo phần kiểm hằng ngày (như máy chủ: mục bảo dưỡng không tính vào số mục); phần bảo dưỡng đếm riêng
    const nD = daily.length;
    const dFilled = results.slice(0, nD).filter(has).length;
    const pmFilled = results.slice(nD).filter(has).length;
    const filled = dFilled + pmFilled;
    const reqLeft = daily.filter((it, k) => it.required !== false && (!results[k] || results[k].result === 'EMPTY' || results[k].result === 'BAD')).length;
    const fail = results.filter((j) => j && j.result === 'FAIL').length;
    const warn = results.filter((j) => j && j.result === 'WARN').length;
    const pct = nD ? Math.round(dFilled / nD * 100) : (pmList.length ? Math.round(pmFilled / pmList.length * 100) : 0);
    $('#ck-filled', R).textContent = nD ? `${dFilled}/${nD}` : `${pmFilled}/${pmList.length}`;
    $('#ck-pct', R).textContent = pct + ' %';
    $('#ck-bar', R).style.width = pct + '%';
    const pn = $('#ck-pm-n', R);
    if (pn) pn.textContent = `${pmFilled}/${pmList.length}`;
    if (!ro) {
      $('#ck-s-filled', R).innerHTML = bi('chk.filled_n', { N: dFilled, M: nD }) + (pmList.length ? ' · ' + bi('pm.filled_n', { N: pmFilled, M: pmList.length }) : '');
      $('#ck-s-fail', R).innerHTML = fail ? bi('chk.fail_n', { N: fail }) : '';
      $('#ck-s-warn', R).innerHTML = warn ? bi('chk.warn_n', { N: warn }) : '';
      const lb = $('#ck-left', R);
      lb.hidden = !reqLeft || !filled;
      lb.innerHTML = reqLeft ? bi('chk.left_n', { N: reqLeft }) : '';
    }
    quick.forEach((q) => { const on = isFull(q); q.btn.classList.toggle('on', on); q.btn.setAttribute('aria-pressed', String(on)); });
    return { filled, fail, warn };
  };
  // Nút điền nhanh sáng khi mọi mục của nút đã có giá trị và còn mục mang đúng ký hiệu của nút: bấm lần nữa là bỏ tích (d1.57)
  const blank = (it) => { const v = vals[it.item_key]; return it.input_type === 'PASS_FAIL' ? !(v.pass === true || v.pass === false) : !v.choice; };
  const picked = (it, pick) => { const v = vals[it.item_key]; return it.input_type === 'PASS_FAIL' ? v.pass === true : v.choice === pick(it).code; };
  const quick = [['#ck-all-ok', fillOk, okChoice], ['#ck-all-stop', fillStop, stopChoice]].map(([sel, list, pick]) => ({ btn: $(sel, R), list, pick })).filter((q) => q.btn);
  const isFull = (q) => !q.list.some(blank) && q.list.some((it) => picked(it, q.pick));
  items.forEach((_, i) => paint(i));
  summary();
  /** Khóa hoặc mở lại các ô số theo Máy dừng (vừa tích / bỏ tích ký hiệu, trước khi lưu) */
  const paintNums = () => {
    typing = null;
    if (!stopped()) numOpen = false;
    daily.forEach((it, i) => { if (isNum(it)) paint(i); });
  };

  // ---- Nháp trên máy: vẽ lại màn, app bị tắt vẫn còn chữ đang gõ (rời phiếu thì bỏ, xem app.onLeave ở trên) ----
  let draftTimer = null;
  const saveDraftSoon = () => {
    if (ro) return;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraftNow, 400);
  };
  // Bấm chọn: lưu ngay (màn có thể vẽ lại liền sau đó — đổi cỡ cửa sổ, xoay máy — thì nháp vẫn còn)
  function saveDraftNow() {
    if (ro || liveDraft !== draftKey) return;
    clearTimeout(draftTimer);
    saveFormDraft(draftKey, { saved: Date.now(), run_id: runId, vals, note: $('#ck-note', R).value, photos, base, base_note: baseNote, num_open: numOpen }).catch((e) => console.warn('draft', e));
  }

  // ---- Sự kiện ----
  R.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'ck-note') { saveDraftSoon(); return; }
    if (!t.dataset || t.dataset.i === undefined || !t.dataset.f) return;
    const i = Number(t.dataset.i), it = items[i];
    const v = vals[it.item_key];
    if (t.dataset.f === 'values') { v.values = v.values || ['', '', '']; v.values[Number(t.dataset.k)] = t.value; } else v[t.dataset.f] = t.value;
    if (isNum(it) && t.dataset.f !== 'note') typing = it.item_key;
    paint(i); summary(); saveDraftSoon();
  });
  R.addEventListener('focusout', (e) => {
    const t = e.target, to = e.relatedTarget;
    if (!typing || !t.classList.contains('ci-inp') || (to && to.dataset && to.dataset.i === t.dataset.i)) return; // sang pha khác của cùng ô 3 pha
    typing = null;
    paint(Number(t.dataset.i)); summary();
  });
  /** Tô nút đang chọn của một hạng mục */
  const markOpts = (i) => {
    const v = vals[items[i].item_key];
    $$(`button[data-i="${i}"]`, R).forEach((x) => x.classList.toggle('on', x.dataset.choice !== undefined ? x.dataset.choice === v.choice : (x.dataset.pass === '1' ? v.pass === true : v.pass === false)));
  };
  R.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b && !ro && !b.disabled && (b.dataset.choice !== undefined || b.dataset.pass !== undefined)) {
      const i = Number(b.dataset.i), it = items[i];
      if (takenBy.has(it.item_key)) return;
      const v = vals[it.item_key];
      if (b.dataset.choice !== undefined) v.choice = v.choice === b.dataset.choice ? null : b.dataset.choice;
      else { const want = b.dataset.pass === '1'; v.pass = v.pass === want ? undefined : want; }
      markOpts(i); paint(i); paintNums(); summary(); saveDraftNow();
      if (results[i].result === 'FAIL') setTimeout(() => { const n = $('#n-' + i, R); if (n && !n.value) n.focus(); }, 50);
      return;
    }
    const rb = e.target.closest('[data-run]');
    if (rb) { numOpen = true; paintNums(); summary(); saveDraftNow(); $('#ci-' + rb.dataset.run + ' .ci-inp', R).focus(); return; }
    const an = e.target.closest('[data-addnote]');
    if (an) { const i = Number(an.dataset.addnote); $('#note-' + i, R).dataset.open = '1'; paint(i); $('#n-' + i, R).focus(); }
  });
  // Điền nhanh: lần 1 chỉ điền hạng mục còn trống, không đè hạng mục đã chọn; lần 2 bỏ các mục đang mang ký hiệu của nút, mục chọn khác
  // giữ nguyên. Số đo, chữ, ghi chú vẫn nhập tay
  const fill = (q) => {
    const off = isFull(q);
    const list = q.list.filter((it) => (off ? picked(it, q.pick) : blank(it)));
    list.forEach((it) => {
      const i = items.indexOf(it), v = vals[it.item_key];
      if (it.input_type === 'PASS_FAIL') v.pass = off ? undefined : true; else v.choice = off ? null : q.pick(it).code;
      markOpts(i);
      paint(i);
    });
    if (q.pick === stopChoice) numOpen = false;
    paintNums(); summary(); saveDraftNow();
    toast(list.length ? bi(off ? 'chk.cleared_quick' : 'chk.filled_quick', { N: list.length }) : bi('chk.filled_none'));
  };
  quick.forEach((q) => q.btn.addEventListener('click', () => fill(q)));
  R.addEventListener('change', async (e) => {
    const f = e.target.closest('input[data-photo]');
    if (!f) return;
    const i = Number(f.dataset.photo), it = items[i];
    const file = f.files && f.files[0];
    f.value = '';
    if (!file) return;
    const list = photos[it.item_key] = photos[it.item_key] || [];
    if (list.length >= MAX_PHOTOS) { toast(bi('chk.photo_max', { N: MAX_PHOTOS }), 'err'); return; }
    try {
      const p = await processPhoto(file);
      list.push({ id: uuid(), b64: await blobToB64(p.main), thumb_b64: await blobToB64(p.thumb) });
      paint(i); saveDraftNow();
    } catch (err) { toast(bi('chk.photo_fail'), 'err'); }
  });
  const sb = $('#ck-scan', R);
  if (sb) sb.addEventListener('click', () => scanToUnlock(mac));
  const ub = $('#ck-unlock', R);
  if (ub) ub.addEventListener('click', () => unconfirmDay(per.work_date, mac, ub));
  const pb = $('#ck-period', R);
  if (pb) pb.addEventListener('click', () => pickPeriod(tpl, per, sh, asg));

  const sv = $('#ck-save', R);
  if (sv) sv.addEventListener('click', async () => {
    // Kiểm trước khi lưu: số sai, Không đạt thiếu ghi chú
    let first = null;
    paintNums();
    items.forEach((it, i) => {
      const j = results[i];
      const card = $('#ci-' + i, R);
      card.dataset.tried = '1';
      const needNote = j.result === 'FAIL' && !(vals[it.item_key].note || '').trim();
      if ((j.result === 'BAD' || needNote) && first === null) first = i;
      paint(i);
    });
    const s = summary();
    if (first !== null) {
      const j = results[first];
      toast(bi(j.result === 'BAD' ? 'chk.bad_number' : 'chk.need_note'), 'err');
      const card = $('#ci-' + first, R);
      card.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const target = j.result === 'BAD' ? card.querySelector('.ci-inp') : $('#n-' + first, R);
      if (target) setTimeout(() => target.focus(), 300);
      return;
    }
    if (!s.filled) { toast(bi('chk.nothing'), 'err'); return; }
    sv.disabled = true;
    try {
      const out = [];
      items.forEach((it, i) => {
        const j = results[i];
        const v = vals[it.item_key];
        const note = (v.note || '').trim();
        if (j.result === 'EMPTY' && !note && !v.stop) return;
        const r = { item_key: it.item_key, note };
        if (j.stop || v.stop) r.stop = !!j.stop;
        if (it.input_type === 'NUMBER') r.value = j.input.value;
        else if (it.input_type === 'THREE_PHASE') r.values = j.input.values;
        else if (it.input_type === 'CHOICE') r.choice = j.input.choice;
        else if (it.input_type === 'PASS_FAIL') r.pass = j.input.pass === undefined ? null : j.input.pass;
        else r.text = j.input.text;
        out.push(r);
      });
      const payload = {
        run_id: runId, assignment_id: asg.assignment_id, template_revision: rev, work_date: per.work_date, shift: per.shift,
        checked_at: run ? run.checked_at : (queued ? queued.payload.checked_at : isoNowVN()), results: out, note: notMine ? run.note || '' : $('#ck-note', R).value.trim()
      };
      // Bản cũ bị từ chối/xung đột của phiếu này: bản vừa lưu thay thế (không để lại "Đã lưu trên máy" mãi)
      const old = (await queuedRunOps(asg.assignment_id, per.period_key)).filter(queuedStuck);
      if (old.length) await supersedeStuck(old, runId);
      await enqueue('check.submit', payload, {
        entity_type: 'RUN', entity_id: runId, expected_version: run ? Number(run.record_version) || 0 : 0, chain: true,
        merge: (o, n) => ({ ...n, checked_at: o.checked_at })
      });
      for (const [key, list] of Object.entries(photos)) {
        for (const p of list) {
          await enqueue('doc.upload', { document_id: p.id, entity_type: 'RUN', entity_id: runId, item_key: key, kind: 'PHOTO_CHECK', mime_type: 'image/jpeg', content_b64: p.b64, thumb_b64: p.thumb_b64 },
            { entity_type: 'DOCUMENT', entity_id: p.id, parent_id: runId });
        }
      }
      clearTimeout(draftTimer);
      await clearFormDraft(draftKey);
      toast(bi(s.fail ? 'chk.saved_fail' : 'chk.saved'), 'ok');
      await updateSyncStatus();
      leaveAllFilter();
      navigate('/today', { replace: true });
      if (navigator.onLine) syncNow({ quiet: true }).then(refreshAfterSend);
    } catch (err) {
      sv.disabled = false;
      toast(esc(err && err.message), 'err');
    }
  });
}

/** Quét tem để mở phiếu (d1.63): đúng máy thì phiếu ghi được ngay; tem máy khác thì báo, cho mở máy vừa quét */
function scanToUnlock(mac) {
  const at = location.hash;
  openScanner({
    manual: false,
    hint: bi('check.scan_hint', { C: mac.machine_code, N: nameText(mac) }),
    onResult: async (raw) => {
      const r = await resolveScan(parseScan(raw));
      if (r.qr_state === 'OK' && r.machine_id) markScanned(r.machine_id);
      if (location.hash !== at) return;
      if (r.machine_id === mac.machine_id) { refresh(); return; }
      if (!r.code && !r.machine_id && !r.meter_id) { await openResolved(r); return; } // tem lạ, tem hỏng, máy ngoài khu vực: báo như màn Quét
      const other = r.machine_id ? await byId('MACHINE', r.machine_id) : await byId('METER', r.meter_id);
      const go = await dialog({
        title: bi('check.scan_wrong'),
        body: `<p>${bi('check.scan_wrong_q', { A: r.code || (other && other.machine_code) || '', B: mac.machine_code })}</p>${other ? `<p class="muted small">${esc(nameText(other))}</p>` : ''}`,
        actions: [{ label: bi('btn.close'), value: false }, { label: bi('check.scan_open'), kind: 'primary', value: true }]
      });
      if (go) await openResolved(r, { replace: true });
    }
  });
}

/** Lỗi máy chủ của bản bị từ chối (mục đầu), để hiện trên phiếu */
function stuckMsg(op) {
  const e = (op.errors || [])[0];
  const m = e ? [e.message_vi || e.code, e.message_zh].filter(Boolean).join(' · ') : op.last_code;
  return m ? `<br><span class="small">${esc(m)}</span>` : '';
}

/** Đổi kỳ (ghi bù kỳ đã qua trong 7 ngày) */
async function pickPeriod(tpl, per, sh, asg) {
  const dates = [];
  const back = backdateDays();
  // Từ ngày làm việc hiện tại (02:00 sáng còn thuộc ngày hôm trước) lùi về, không quá hạn ghi bù của máy chủ
  const minDate = addDaysIso(today(), -back);
  for (let d = currentShift().work_date; d >= minDate; d = addDaysIso(d, -1)) dates.push(d);
  const allowed = tplShifts(tpl, sh);
  const v = await dialog({
    title: bi('check.change_period'),
    body: `<label class="lbl" for="pp-d">${bi('check.work_date')}</label>
      <select class="inp sel" id="pp-d">${dates.map((d) => `<option value="${d}"${d === per.work_date ? ' selected' : ''}>${esc(fmtDate(d))}${tpl.frequency === 'WEEK' ? ' · W' + isoWeekKey(d).slice(-2) : ''}</option>`).join('')}</select>
      ${tpl.frequency === 'SHIFT' ? `<label class="lbl" for="pp-s">${bi('check.shift')}</label><select class="inp sel" id="pp-s">${allowed.map((s) => `<option value="${s}"${s === per.shift ? ' selected' : ''}>${esc(biText('shift.name' + s))}</option>`).join('')}</select>` : ''}
      <p class="muted small">${bi('check.period_hint', { N: back })}</p>`,
    actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('btn.open'), kind: 'primary', read: (w) => ({ d: $('#pp-d', w).value, s: tpl.frequency === 'SHIFT' ? $('#pp-s', w).value : '' }) }]
  });
  if (!v) return;
  if (periodSpan(tpl.frequency, { date: v.d, last: v.d }, v.s, sh).start > nowMs() + EARLY_MIN * 60000) { toast(bi('check.ro_future'), 'err'); return; }
  const now = currentPeriod(tpl, new Date(nowMs()), sh);
  if (now && now.work_date === v.d && now.shift === v.s) { navigate('/check/' + encodeURIComponent(asg.assignment_id), { replace: true }); return; }
  navigate(`/check/${encodeURIComponent(asg.assignment_id)}?d=${v.d}${v.s ? '&s=' + v.s : ''}`, { replace: true });
}

/** Trưởng BP bỏ xác nhận ngày (khu vực của máy) để kiểm bổ sung; cần lý do + PIN, ghi nhật ký */
async function unconfirmDay(workDate, mac, btn) {
  const area_ids = [...new Set((await dayConfirms(workDate, mac)).map((c) => String(c.area_id)))];
  if (!area_ids.length) { refresh(); return; }
  const reason = await dialog({
    title: bi('check.unconfirm'),
    body: `<p>${bi('check.unconfirm_q', { D: fmtDate(workDate) })}</p><label class="lbl" for="uc-reason">${bi('check.unconfirm_reason')}</label><textarea class="inp" id="uc-reason" rows="3" maxlength="300"></textarea>`,
    actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('check.unconfirm'), kind: 'primary', read: (w) => $('#uc-reason', w).value.trim() }]
  });
  if (reason === null || reason === undefined) return;
  if (!reason) { toast(bi('field.required'), 'err'); return; }
  btn.disabled = true;
  const res = await writeWithPin('day.unconfirm', { work_date: workDate, area_ids, reason });
  if (res.ok) { toast(bi('check.unconfirmed', { D: fmtDate(workDate) }), 'ok'); await afterCommit(); refresh(); return; }
  btn.disabled = false;
  writeFail(res);
}
