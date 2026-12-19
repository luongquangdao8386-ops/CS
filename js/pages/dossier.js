// In hồ sơ tháng (d1.20, người dùng chốt 05/12/2026 — ISO kiểm giấy: mỗi tháng in cả tập, ký ngay, cất bìa).
// Trưởng bộ phận trở lên chọn tháng (lọc khu vực / biểu tùy chọn, kèm báo cáo điện nước) → một tệp PDF cả tập: trang mục lục
// + ô ký cả tập, rồi mỗi thiết bị một phiếu theo khung chung. Máy chủ dựng theo bước (Apps Script tối đa 6 phút): app gọi
// dossier.start → dossier.step (lặp, thanh tiến độ) → dossier.finish; tệp tải về máy và (mặc định) lưu một bản ở Drive HoSo/YYYY/MM.
// Danh sách "Hồ sơ đã in" đọc từ Drive, tải lại được.
// Chốt tháng (d1.22): in, ký xong thì bấm Chốt tháng (PIN) — không ai ghi, sửa dữ liệu tháng đó nữa; mở khóa có lý do + PIN, giữ lịch sử.
import { bi, biText, esc, api, resMsg, fmtDateTime, nameText, b64ToBytes } from '../core.js';
import { ICON, toast, dialog, $ } from '../ui.js';
import { recs, mapOf, inMyAreas, myAreas, today, can, users, userName, areaChain, lockChecker, macCmp } from '../data.js';
import { busy, writeWithPin, writeFail } from '../form.js';
import { app, afterCommit } from '../app.js';
import { ymOf, addMonths, ymLabel } from './month.js';
import { offerFile, reportTabsFor } from './reports.js';

const F = { ym: '', a: '', t: '', ut: false, drive: true, year: '', group: true };
const online = () => navigator.onLine && !app.offline;
const STEP_TIMEOUT_MS = 170000; // một bước máy chủ ≤ ~75 giây; chờ rộng tay cho mạng chậm
let running = null; // {job_id, cancel} khi đang in (rời màn rồi quay lại vẫn thấy đang in)
let lastPrint = null; // {ym, code, totals} hồ sơ vừa in của tháng chưa chốt (gợi ý Chốt tháng, ghi số hồ sơ vào dòng chốt)

/** Lời báo lỗi: lỗi trường (JOB_BUSY, DOSSIER_EMPTY…) đọc ở errors[0] */
function errText(r) {
  const e = r && r.errors && r.errors[0];
  return e && e.message_vi ? `${e.message_vi} · ${e.message_zh || ''}` : resMsg(r);
}
const errCode = (r) => (r && r.errors && r.errors[0] ? r.errors[0].code : r && r.code);
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const areaText = (a) => (a ? [a.area_code, nameText(a)].filter(Boolean).join(' · ') : '');
const sizeText = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Khu vực và các khu vực con (theo parent_area_id) */
function descendants(areas, id) {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const a of areas.values()) if (a.parent_area_id && out.has(a.parent_area_id) && !out.has(a.area_id)) { out.add(a.area_id); grew = true; }
  }
  return out;
}

/** Ước lượng trên máy (máy chủ tính lại khi in): máy khu vực mình có gán mẫu còn dùng (theo bộ lọc) */
async function previewOf(areas) {
  const tpls = await mapOf('TEMPLATE');
  const asg = (await recs('ASSIGNMENT')).filter((a) => !F.t || a.template_id === F.t);
  const inArea = F.a ? descendants(areas, F.a) : null;
  const macs = (await recs('MACHINE')).filter((m) => inMyAreas(m.area_id) && (!inArea || inArea.has(m.area_id)));
  const byMac = new Map();
  for (const a of asg) {
    const t = tpls.get(a.template_id);
    if (!t || !a.active || !t.active) continue;
    if (!byMac.has(a.machine_id)) byMac.set(a.machine_id, []);
    byMac.get(a.machine_id).push(t);
  }
  const acode = (m) => { const a = areas.get(m.area_id); return a ? String(a.area_code || a.name_vi || '') : '￿'; };
  return macs.filter((m) => m.active !== false && byMac.has(m.machine_id))
    .sort((x, y) => acode(x).localeCompare(acode(y)) || macCmp(x, y))
    .map((m) => ({ m, tpls: byMac.get(m.machine_id) }));
}

export async function renderDossier(view, { shell, isCurrent, query = {} }) {
  shell.setScreen({ title: 'nav.reports', wide: true });
  // Mở từ màn kiểm của tháng đã chốt (?ym=YYYY-MM): đúng tháng đó
  if (query.ym && /^\d{4}-(0[1-9]|1[0-2])$/.test(query.ym) && query.ym <= ymOf(today())) F.ym = query.ym;
  if (!F.ym) F.ym = addMonths(ymOf(today()), -1); // mặc định tháng vừa xong (in đầu tháng sau)
  const again = () => renderDossier(view, { shell, isCurrent });
  const hasMeters = (await recs('METER')).some((m) => inMyAreas(m.area_id));
  const tabs = await reportTabsFor('ds');
  const areas = await mapOf('AREA');
  const myMacs = (await recs('MACHINE')).filter((m) => inMyAreas(m.area_id));
  const usedAreas = [...new Set(myMacs.map((m) => m.area_id).filter(Boolean))].map((id) => areas.get(id)).filter(Boolean)
    .sort((a, b) => String(a.area_code || a.name_vi).localeCompare(String(b.area_code || b.name_vi)));
  const macIds = new Set(myMacs.map((m) => m.machine_id));
  const tplIds = new Set((await recs('ASSIGNMENT')).filter((a) => macIds.has(a.machine_id)).map((a) => a.template_id));
  const tplList = (await recs('TEMPLATE')).filter((t) => tplIds.has(t.template_id))
    .sort((a, b) => String(a.form_code || a.template_code).localeCompare(String(b.form_code || b.template_code)));
  if (F.a && !usedAreas.some((a) => a.area_id === F.a)) F.a = '';
  if (F.t && !tplList.some((t) => t.template_id === F.t)) F.t = '';
  const pv = await previewOf(areas);
  const nTpl = pv.reduce((n, x) => n + x.tpls.length, 0);
  // Mỗi hệ thống một biểu (d1.41): đếm số biểu sẽ in = số cặp (khu vực, biểu)
  const nSys = new Set(pv.flatMap((x) => x.tpls.map((t) => `${x.m.area_id || ''}|${t.template_id}`))).size;
  if (isCurrent && !isCurrent()) return;
  view.innerHTML = `${tabs}
    <section class="card ds-card">
      <h2>${bi('ds.print_title')}</h2>
      <p class="muted small">${bi('ds.print_hint')}</p>
      <div class="toolbar rp-filters mr-filters">
        <div class="month-nav"><button type="button" class="icon-btn" id="ds-prev" aria-label="${esc(biText('month.prev'))}">${ICON.back}</button>
          <strong>${bi('period.month', { M: ymLabel(F.ym) })}</strong>
          <button type="button" class="icon-btn" id="ds-next" aria-label="${esc(biText('month.next'))}"${F.ym >= ymOf(today()) ? ' disabled' : ''}>${ICON.chevron}</button></div>
        ${usedAreas.length > 1 ? `<select class="inp sel" id="ds-a" aria-label="${esc(biText('rpt.area'))}"><option value="">${esc(biText('mr.all_areas'))}</option>${usedAreas.map((a) => `<option value="${esc(a.area_id)}"${a.area_id === F.a ? ' selected' : ''}>${esc(areaText(a))}</option>`).join('')}</select>` : ''}
        ${tplList.length > 1 ? `<select class="inp sel" id="ds-t" aria-label="${esc(biText('ds.col_form'))}"><option value="">${esc(biText('ds.all_forms'))}</option>${tplList.map((t) => `<option value="${esc(t.template_id)}"${t.template_id === F.t ? ' selected' : ''}>${esc([t.form_code || t.template_code, nameText(t)].filter(Boolean).join(' · '))}</option>`).join('')}</select>` : ''}
      </div>
      <div class="ds-opts">
        ${hasMeters ? `<label class="check"><input type="checkbox" id="ds-ut"${F.ut && !F.t ? ' checked' : ''}${F.t ? ' disabled' : ''}><span>${bi('ds.with_utilities')}</span></label>` : ''}
        <label class="check"><input type="checkbox" id="ds-group"${F.group ? ' checked' : ''}><span>${bi('ds.group')}</span></label>
        <label class="check"><input type="checkbox" id="ds-drive"${F.drive ? ' checked' : ''}><span>${bi('ds.save_drive')}</span></label>
      </div>
      ${F.group ? `<p class="muted small">${bi('ds.group_hint')}</p>` : ''}
      <details class="ds-preview"><summary>${bi('ds.preview', { N: pv.length, M: nTpl })}${F.group ? ` · ${bi('ds.preview_sys', { S: nSys })}` : ''}</summary>
        ${pv.length ? `<ol class="ds-list small">${pv.map((x) => `<li><strong>${esc(x.m.machine_code)}</strong> · ${esc(nameText(x.m))} <span class="muted">— ${esc(x.tpls.map((t) => t.form_code || t.template_code).join(', '))}</span></li>`).join('')}</ol>` : `<p class="muted small">${bi('ds.preview_none')}</p>`}
        <p class="muted small">${bi('ds.preview_note')}</p></details>
      <div id="ds-run"></div>
      <div class="row"><button type="button" class="btn primary" id="ds-print">${ICON.file}<span>${bi('ds.print_btn')}</span></button></div>
    </section>
    <section class="card ds-card" id="ds-lock"></section>
    <section class="card ds-card">
      <div class="row between"><h2>${bi('ds.history')}</h2><span id="ds-years"></span></div>
      <div id="ds-hist"><div class="loading"><div class="spinner small"></div></div></div>
    </section>`;
  $('#ds-prev', view).addEventListener('click', () => { F.ym = addMonths(F.ym, -1); again(); });
  $('#ds-next', view).addEventListener('click', () => { F.ym = addMonths(F.ym, 1); again(); });
  const sa = $('#ds-a', view);
  if (sa) sa.addEventListener('change', (e) => { F.a = e.target.value; again(); });
  const st = $('#ds-t', view);
  if (st) st.addEventListener('change', (e) => { F.t = e.target.value; again(); });
  const su = $('#ds-ut', view);
  if (su) su.addEventListener('change', (e) => { F.ut = e.target.checked; });
  $('#ds-drive', view).addEventListener('change', (e) => { F.drive = e.target.checked; });
  $('#ds-group', view).addEventListener('change', (e) => { F.group = e.target.checked; again(); });
  $('#ds-print', view).addEventListener('click', () => printRun(view, hasMeters, again));
  if (running) { running.view = view; showRunning(view); }
  await renderLock(view, again);
  loadHistory(view, isCurrent);
}

/* ---------------- Chốt tháng (d1.22) ---------------- */

/** Ô Chốt tháng của tháng đang chọn: trạng thái, lịch sử chốt / mở khóa, nút Chốt tháng / Mở khóa */
async function renderLock(view, again) {
  const box = $('#ds-lock', view);
  if (!box) return;
  const ym = F.ym;
  const all = (await recs('MONTH_LOCK')).filter((l) => l.ym === ym);
  const areas = await mapOf('AREA');
  const um = await users();
  const mine = myAreas();
  // Phạm vi chốt: khu vực phụ trách; không gán khu vực = cả nhà máy ('*')
  const targets = mine.length ? mine : ['*'];
  const active = all.filter((l) => l.status === 'LOCKED');
  const coveredBy = (a) => (a === '*' ? active.find((l) => l.area_id === '*') : active.find((l) => l.area_id === '*' || areaChain(areas, a).includes(String(l.area_id)))) || null;
  const allCovered = targets.every((a) => coveredBy(a));
  // Dòng liên quan: cả nhà máy + khu vực của mình (và khu vực cha); người không gán khu vực thấy mọi dòng
  const mineChain = new Set(mine.flatMap((a) => areaChain(areas, a)));
  const rows = all.filter((l) => !mine.length || l.area_id === '*' || mineChain.has(String(l.area_id)))
    .sort((a, b) => String(b.locked_at).localeCompare(String(a.locked_at)));
  const unlockable = active.filter((l) => (mine.length ? mine.includes(String(l.area_id)) : true));
  const ended = ym < ymOf(today());
  const online0 = online();
  const canLock = await can('month.lock');
  const areaName = (id) => (id === '*' ? biText('lock.all_plant') : areaText(areas.get(id)) || id);
  const scopeTxt = targets.map(areaName).join(', ');
  const st = allCovered ? `<span class="badge t-navy">${bi('lock.badge')}</span>` : active.length ? `<span class="badge t-amber">${bi('lock.partial')}</span>` : `<span class="badge t-grey">${bi('lock.not_locked')}</span>`;
  const hist = rows.map((l) => `<li><strong>${esc(areaName(l.area_id))}</strong> — ${bi('lock.h_locked', { D: fmtDateTime(l.locked_at), B: userName(um, l.locked_by) || '—' })}${l.dossier_code ? ` · ${bi('lock.h_dossier', { C: l.dossier_code })}` : ''}${l.status === 'UNLOCKED' ? `<br><span class="t-amber-text">${bi('lock.h_unlocked', { D: fmtDateTime(l.unlocked_at), B: userName(um, l.unlocked_by) || '—' })}</span>${l.unlock_reason ? ` <span class="muted">— ${esc(l.unlock_reason)}</span>` : ''}` : ''}</li>`).join('');
  const justPrinted = lastPrint && lastPrint.ym === ym && !allCovered;
  const starOnly = mine.length && !unlockable.length && active.some((l) => l.area_id === '*');
  box.innerHTML = `<div class="row between"><h2>${bi('lock.title', { M: ymLabel(ym) })}</h2>${st}</div>
    <p class="muted small">${bi('lock.hint')}</p>
    <div class="kv"><span>${bi('lock.scope')}</span><strong>${esc(scopeTxt)}</strong></div>
    ${justPrinted ? `<p class="banner info" id="ds-lock-next">${bi('lock.after_print', { C: lastPrint.code })}</p>` : ''}
    ${rows.length ? `<ul class="ds-lock-hist small">${hist}</ul>` : ''}
    ${!ended ? `<p class="muted small">${bi('lock.not_ended')}</p>` : ''}
    ${starOnly ? `<p class="muted small">${bi('lock.star_only')}</p>` : ''}
    ${canLock && ((ended && !allCovered) || unlockable.length) ? `<div class="row">
      ${ended && !allCovered ? `<button type="button" class="btn primary" id="ds-lock-btn"${online0 ? '' : ' disabled'}>${ICON.lock}<span>${bi('lock.btn')}</span></button>` : ''}
      ${unlockable.length ? `<button type="button" class="btn" id="ds-unlock-btn"${online0 ? '' : ' disabled'}>${bi('lock.unlock_btn')}</button>` : ''}</div>` : ''}`;
  const lb = $('#ds-lock-btn', box);
  if (lb) lb.addEventListener('click', () => lockMonth(ym, lb, again, scopeTxt));
  const ub = $('#ds-unlock-btn', box);
  if (ub) ub.addEventListener('click', () => unlockMonth(ym, unlockable, ub, again, areaName));
}

async function lockMonth(ym, btn, again, scopeTxt) {
  if (!online()) { toast(bi('sync.need_network'), 'err'); return; }
  // Nhắc việc còn dở trong tháng: Không đạt chưa xử lý (trên máy), kỳ thiếu kiểm của hồ sơ vừa in
  const macs = await mapOf('MACHINE');
  const locked = await lockChecker();
  const openN = (await recs('ABNORMAL')).filter((a) => {
    const area = (macs.get(a.machine_id) || {}).area_id;
    return a.status === 'OPEN' && String(a.work_date).slice(0, 7) === ym && inMyAreas(area) && !locked(a.work_date, area);
  }).length;
  const lp = lastPrint && lastPrint.ym === ym ? lastPrint : null;
  const warn = [];
  if (openN) warn.push(bi('lock.warn_open', { N: openN }));
  if (lp && lp.totals && lp.totals.miss) warn.push(bi('lock.warn_missed', { N: lp.totals.miss }));
  // Thất thoát điện nước của tháng này chưa ghi cách xử lý (d1.27; chỉ có số của tháng vừa xong)
  try {
    const { lossPending, prevMonth } = await import('../meter-balance.js');
    if (ym === prevMonth()) { const n = (await lossPending()).length; if (n) warn.push(bi('lock.warn_loss', { N: n })); }
  } catch (e) { /* phần phụ */ }
  const ok = await dialog({
    title: bi('lock.btn'),
    body: `${warn.length ? `<div class="banner warn"><p>${warn.join('<br>')}</p><p class="small">${bi('lock.warn_after')}</p></div>` : ''}
      <p>${bi('lock.confirm_q', { M: ymLabel(ym), S: scopeTxt })}</p>
      ${lp ? '' : `<p class="muted small">${bi('lock.no_print')}</p>`}
      <p class="muted small">${bi('lock.confirm_note')}</p>`,
    actions: [{ label: bi('btn.cancel'), value: false }, { label: bi('lock.btn'), kind: 'primary', value: true }]
  });
  if (!ok) return;
  busy(btn, true);
  const payload = { ym };
  if (lp) payload.dossier_code = lp.code;
  const res = await writeWithPin('month.lock', payload);
  if (res.ok) { toast(bi('lock.done', { M: ymLabel(ym) }), 'ok'); lastPrint = null; await afterCommit(); again(); return; }
  busy(btn, false);
  writeFail(res);
}

async function unlockMonth(ym, rows, btn, again, areaName) {
  if (!online()) { toast(bi('sync.need_network'), 'err'); return; }
  const reason = await dialog({
    title: bi('lock.unlock_btn'),
    body: `<p>${bi('lock.unlock_q', { M: ymLabel(ym), S: rows.map((l) => areaName(l.area_id)).join(', ') })}</p>
      <p class="muted small">${bi('lock.unlock_note')}</p>
      <label class="lbl" for="ul-reason">${bi('lock.unlock_reason')}</label><textarea class="inp" id="ul-reason" rows="3" maxlength="300"></textarea>`,
    actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('lock.unlock_btn'), kind: 'primary', read: (w) => $('#ul-reason', w).value.trim() }]
  });
  if (reason === null || reason === undefined) return;
  if (!reason) { toast(bi('field.required'), 'err'); return; }
  busy(btn, true);
  const res = await writeWithPin('month.unlock', { ym, area_ids: [...new Set(rows.map((l) => String(l.area_id)))], reason });
  if (res.ok) { toast(bi('lock.unlocked', { M: ymLabel(ym) }), 'ok'); await afterCommit(); again(); return; }
  busy(btn, false);
  writeFail(res);
}


/** Thanh tiến độ khi đang in */
function progressHtml(p) {
  const pct = p.total ? Math.round(p.done / p.total * 100) : 0;
  return `<div class="ds-progress" role="status" aria-live="polite">
      <div class="row between small"><span>${p.label}</span><span>${pct} %</span></div>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      <p class="muted small">${bi('ds.keep_open')}</p>
      <button type="button" class="btn small" id="ds-cancel">${bi('btn.cancel')}</button></div>`;
}

function showRunning(view) {
  const box = $('#ds-run', view), btn = $('#ds-print', view);
  if (!box) return;
  if (!running) { box.innerHTML = ''; if (btn) btn.disabled = false; return; }
  box.innerHTML = progressHtml(running.progress);
  if (btn) btn.disabled = true;
  $('#ds-cancel', box).addEventListener('click', () => { if (running) running.cancel = true; });
}

/** Một bước có thử lại: mạng lỗi (đợi 3, 8, 15 giây), máy chủ đang dựng phần trước (JOB_BUSY: đợi 10 giây, tối đa 20 lần) */
async function stepCall(action, payload) {
  let busyTries = 0, netTries = 0;
  for (;;) {
    const r = await api(action, payload, { timeoutMs: STEP_TIMEOUT_MS });
    if (r.ok) return r;
    if (errCode(r) === 'JOB_BUSY' && busyTries++ < 20) { await sleep(10000); continue; }
    if (r.code === 'NETWORK_ERROR' && netTries < 3) { await sleep([3000, 8000, 15000][netTries++]); continue; }
    return r;
  }
}

async function printRun(view, hasMeters, again) {
  if (running) return;
  if (!online()) { toast(bi('sync.need_network'), 'err'); return; }
  const payload = { ym: F.ym, drive: F.drive, group: F.group };
  if (F.a) payload.area_id = F.a;
  if (F.t) payload.template_id = F.t;
  if (hasMeters && F.ut && !F.t) payload.utilities = true;
  running = { cancel: false, view, progress: { done: 0, total: 0, label: esc(biText('ds.starting')) } };
  // Rời màn rồi quay lại: vẽ tiến độ vào màn đang mở (running.view đổi khi vẽ lại)
  let last = view;
  const cur = () => { if (running && running.view) last = running.view; return document.body.contains(last) ? last : null; };
  const paint = () => { const v = cur(); if (v) showRunning(v); };
  paint();
  let jobId = '';
  try {
    const s = await api('dossier.start', payload, { timeoutMs: STEP_TIMEOUT_MS });
    if (!s.ok) { toast(esc(errText(s)), 'err'); return; }
    jobId = s.data.job_id;
    running.job_id = jobId;
    const secs = s.data.sections || [];
    const label = (i) => {
      const x = secs[i];
      const name = !x ? '' : (x.k === 'U' ? biText('ds.util') : `${x.code} · ${nameText(x)}${x.k === 'S' && x.n > 1 ? ` (${biText('rpt.n_machines', { N: x.n })})` : ''}`);
      return `${esc(biText('ds.building', { N: Math.min(i + 1, s.data.total), T: s.data.total }))} — ${esc(name)}`;
    };
    let next = 0;
    running.progress = { done: 0, total: s.data.total, label: label(0) };
    paint();
    while (next < s.data.total) {
      if (running.cancel) { await api('dossier.cancel', { job_id: jobId }); toast(bi('ds.cancelled')); return; }
      const r = await stepCall('dossier.step', { job_id: jobId, next });
      if (!r.ok) { toast(esc(errText(r)), 'err'); await api('dossier.cancel', { job_id: jobId }); return; }
      next = r.data.next;
      running.progress = { done: next, total: s.data.total, label: next < s.data.total ? label(next) : esc(biText('ds.finishing')) };
      paint();
    }
    if (running.cancel) { await api('dossier.cancel', { job_id: jobId }); toast(bi('ds.cancelled')); return; }
    const f = await stepCall('dossier.finish', { job_id: jobId });
    if (!f.ok) { toast(esc(errText(f)), 'err'); await api('dossier.cancel', { job_id: jobId }); return; }
    const file = new File([b64ToBytes(f.data.content_b64)], f.data.file_name, { type: f.data.mime_type || 'application/pdf' });
    offerFile(file, bi(f.data.file_id ? 'ds.ready_drive' : 'ds.ready', { C: f.data.report_code }));
    // Tháng chưa chốt: gợi ý Chốt tháng sau khi ký (số hồ sơ ghi vào dòng chốt)
    if (!f.data.locked) lastPrint = { ym: payload.ym, code: f.data.report_code, totals: f.data.totals };
  } finally {
    running = null;
    paint();
    const v = cur();
    if (v) { loadHistory(v); renderLock(v, v === view ? again : () => {}); }
  }
}

async function loadHistory(view, isCurrent) {
  const box = $('#ds-hist', view);
  if (!box) return;
  if (!online()) { box.innerHTML = `<p class="muted small">${bi('ds.history_network')}</p>`; return; }
  const r = await api('dossier.list', F.year ? { year: F.year } : {}, { retry: true });
  if ((isCurrent && !isCurrent()) || !document.body.contains(box)) return;
  if (!r.ok) { box.innerHTML = `<p class="muted small">${esc(errText(r))}</p>`; return; }
  const d = r.data;
  F.year = d.year;
  const ys = [...new Set([d.year, ...d.years])].sort().reverse();
  const yBox = $('#ds-years', view);
  if (yBox) {
    yBox.innerHTML = ys.length > 1 ? `<select class="inp sel small" id="ds-year" aria-label="${esc(biText('ds.year'))}">${ys.map((y) => `<option${y === d.year ? ' selected' : ''}>${esc(y)}</option>`).join('')}</select>` : '';
    const sy = $('#ds-year', yBox);
    if (sy) sy.addEventListener('change', (e) => { F.year = e.target.value; loadHistory(view, isCurrent); });
  }
  box.innerHTML = d.items.length ? `<div class="table-wrap"><table class="tbl ds-tbl"><thead><tr><th>${bi('rpt.month')}</th><th>${bi('rpt.number')}</th><th>${bi('ds.printed_at')}</th><th>${bi('ds.printed_by')}</th><th>${bi('ds.scope')}</th><th>${bi('ds.result')}</th><th></th></tr></thead>
    <tbody>${d.items.map((x) => `<tr><td><strong>${esc(ymLabel(x.ym))}</strong>${x.locked ? `<br><span class="badge t-navy">${bi('lock.final_badge')}</span>` : ''}</td><td>${esc(x.code)}</td><td>${esc(fmtDateTime(x.at))}</td><td>${esc(x.by_name || '')}</td>
      <td class="small">${esc([x.area, x.template].filter(Boolean).join(' · ') || biText('ds.all'))} · ${esc(biText('ds.n_items', { N: x.sections }))}</td>
      <td class="small">${x.totals ? `${x.totals.done}/${x.totals.due}${x.totals.miss ? ` · <span class="t-red-text">${esc(biText('ds.n_missed', { N: x.totals.miss }))}</span>` : ''}${x.totals.open ? ` · <span class="t-red-text">${esc(biText('ds.n_open', { N: x.totals.open }))}</span>` : ''}` : ''}</td>
      <td><button type="button" class="btn small" data-get="${esc(x.file_id)}">${ICON.download}<span>${bi('ds.download')}</span></button><div class="muted small">${esc(sizeText(x.size || 0))}</div></td></tr>`).join('')}</tbody></table></div>`
    : `<p class="muted small">${bi('ds.history_none')}</p>`;
  box.querySelectorAll('[data-get]').forEach((btn) => btn.addEventListener('click', async () => {
    if (!online()) { toast(bi('sync.need_network'), 'err'); return; }
    busy(btn, true);
    const g = await api('dossier.get', { file_id: btn.dataset.get }, { retry: true, timeoutMs: STEP_TIMEOUT_MS });
    busy(btn, false);
    if (!g.ok) { toast(esc(errText(g)), 'err'); return; }
    offerFile(new File([b64ToBytes(g.data.content_b64)], g.data.file_name, { type: 'application/pdf' }), bi('ds.ready', { C: g.data.report_code }));
  }));
}
