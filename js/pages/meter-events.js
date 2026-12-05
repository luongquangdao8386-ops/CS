// Điện nước Phiên 3 (d1.9 — lấy ý từ M&E): sự kiện đồng hồ (thay đồng hồ / đặt lại / đổi hệ số): người đọc lập, Trưởng bộ phận hoặc
// Quản trị khu vực đó duyệt có PIN (không tự duyệt; Quản trị tự duyệt phải ghi lý do) → máy chủ đóng giai đoạn cũ bằng số chốt, mở giai
// đoạn mới bằng số mở, tiêu thụ cộng theo từng giai đoạn. Giai đoạn & sự kiện trên trang đồng hồ. Sửa nhiều chỉ số một lượt (dời ngày /
// đặt giờ / hủy; xem trước; lỗi theo từng chỉ số; PIN) — dùng khi chép sổ giấy lệch ngày.
import { bi, biText, esc, uuid, fmtDateTime, fmtNumber, badge, biName, session } from '../core.js';
import { ICON, toast, dialog, $, $$ } from '../ui.js';
import { can, roleLevel, inMyAreas, nowMs } from '../data.js';
import { navigate } from '../router.js';
import { app, afterCommit } from '../app.js';
import { fieldWrap, wireForm, showErrors, writeOnline, writeWithPin, writeFail, busy, oneLang, parseNumberInput, unconfirmedAmbiguous } from '../form.js';
import { meterData, lastValidBefore, curMultiplier, vnLocal, fromVnLocal, timeMs, UNIT } from '../meters.js';

export const EVENT_TYPES = ['REPLACE', 'RESET', 'MULTIPLIER_CHANGE'];
const online = () => navigator.onLine && !app.offline;
const unitOf = (m) => (m && (m.unit || UNIT[m.utility_type])) || '';
const num = (v) => (v === null || v === undefined || v === '' ? '—' : fmtNumber(v));
const errText = (e) => (e.message_vi ? `${e.message_vi} · ${e.message_zh || ''}` : e.code);

/** Sự kiện trên máy (đồng bộ) gộp bản máy chủ (meter.view), bản mới hơn thắng; mới nhất trước */
export function mergeEvents(local = [], server = []) {
  const by = new Map();
  for (const e of [...(server || []), ...(local || [])]) {
    const x = by.get(e.event_id);
    if (!x || Number(e.record_version || 0) >= Number(x.record_version || 0)) by.set(e.event_id, e);
  }
  return [...by.values()].sort((a, b) => (timeMs(b.event_at) - timeMs(a.event_at)) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
}

/** Số liệu của sự kiện: số chốt / số mở, serial, hệ số cũ → mới */
function eventValues(e, m) {
  const u = esc(unitOf(m));
  const parts = [];
  if (e.event_type === 'MULTIPLIER_CHANGE') parts.push(`${bi('ut.closing_value_mult')}: <strong>${num(e.closing_value)}</strong> ${u}`);
  else parts.push(`${bi('ut.closing_value')}: <strong>${num(e.closing_value)}</strong> ${u}`, `${bi('ut.opening_value')}: <strong>${num(e.opening_value)}</strong> ${u}`);
  if (e.event_type === 'REPLACE' && e.new_serial && e.new_serial !== e.old_serial) parts.push(`${bi('ut.serial')}: ${esc(e.old_serial || '—')} → <strong>${esc(e.new_serial)}</strong>`);
  if (e.event_type !== 'RESET' && e.new_multiplier !== '' && e.new_multiplier !== null && e.new_multiplier !== undefined && Number(e.new_multiplier) !== Number(e.old_multiplier)) {
    parts.push(`${bi('ut.multiplier')}: ${num(e.old_multiplier)} → <strong>${num(e.new_multiplier)}</strong>`);
  }
  return parts.join(' · ');
}

/** Người duyệt được: Trưởng bộ phận/Quản trị khu vực đồng hồ; người lập không tự duyệt (Quản trị thì được, phải ghi lý do) */
export async function approveRole(e, m) {
  if (!(await can('meter.event.approve')) || !inMyAreas(m.area_id)) return '';
  const self = e.created_by && session.user && e.created_by === session.user.user_id;
  if (!self) return 'OK';
  return roleLevel() >= 4 ? 'SELF_ADMIN' : 'SELF';
}

/** Thẻ sự kiện chờ duyệt (trang đồng hồ, Chờ xử lý) */
export function pendingEventHtml(e, m, role, { showMeter = false } = {}) {
  const dis = online() ? '' : ' disabled';
  return `<section class="card ev-pending" data-ev="${esc(e.event_id)}">
    <div class="row between"><strong>${showMeter ? `<span class="code">${esc(m.meter_code)}</span> ` : ''}${bi('meter_event.' + e.event_type)}</strong>${badge('event_status.PENDING_APPROVAL')}</div>
    ${showMeter ? `<div class="rec-name">${biName(m)}</div>` : ''}
    <div class="small">${bi('ut.event_at')}: <strong>${esc(fmtDateTime(e.event_at))}</strong></div>
    <div class="small">${eventValues(e, m)}</div>
    ${e.note_vi || e.note_zh ? `<div class="small">${biName(e, 'note')}</div>` : ''}
    <div class="muted small">${bi('ut.event_by', { N: e.created_by_name || '—' })} · ${esc(fmtDateTime(e.created_at))}</div>
    ${role === 'OK' || role === 'SELF_ADMIN' ? `<div class="row">
        <button type="button" class="btn small primary" data-ev-ok="${esc(e.event_id)}"${dis}>${ICON.check}<span>${bi('ut.event_approve')}</span></button>
        <button type="button" class="btn small danger" data-ev-no="${esc(e.event_id)}"${dis}>${bi('ut.event_reject')}</button>
        ${showMeter ? `<a class="btn small" href="#/meters/${encodeURIComponent(m.meter_id)}">${bi('ut.meter')}</a>` : ''}</div>
        ${role === 'SELF_ADMIN' ? `<p class="muted small">${bi('ut.event_self_admin')}</p>` : ''}`
      : `<p class="muted small">${bi(role === 'SELF' ? 'ut.event_self' : 'ut.event_wait')}</p>`}
  </section>`;
}

/** Duyệt / từ chối (PIN). Trả true khi đã ghi */
export async function decideEvent(e, m, decision, role) {
  const approve = decision === 'APPROVE';
  const needReason = !approve || role === 'SELF_ADMIN';
  let saved = null;
  const ok = await dialog({
    title: bi(approve ? 'ut.event_approve' : 'ut.event_reject'),
    body: `<p><strong>${esc(m.meter_code)}</strong> · ${bi('meter_event.' + e.event_type)} · ${esc(fmtDateTime(e.event_at))}</p>
      <p class="small">${eventValues(e, m)}</p>
      ${approve ? `<p class="muted small">${bi('ut.event_approve_note')}</p>` : ''}
      ${needReason ? `<div class="fld"><label for="ev-r">${bi(approve ? 'ut.self_reason' : 'ut.reject_reason')} <span class="req">*</span></label><textarea id="ev-r" class="inp" rows="2" maxlength="300"></textarea></div>` : ''}
      <p class="form-err err"></p>`,
    actions: [{ label: bi('btn.cancel'), value: null }, { label: bi(approve ? 'ut.event_approve' : 'ut.event_reject'), kind: approve ? 'primary' : 'danger', read: (w) => w }],
    keepOpen: async (w) => {
      const err = $('.form-err', w);
      const reason = needReason ? $('#ev-r', w).value.trim() : '';
      if (needReason && !reason) { err.innerHTML = bi('field.reason_required'); return false; }
      const p = { event_id: e.event_id, decision };
      if (reason) p.reason = reason;
      const r = await writeWithPin('meter.event.approve', p, { expected_version: e.record_version });
      if (r.ok) { saved = r; return true; }
      if (r.code === 'REAUTH_REQUIRED') return false;
      if (r.code === 'VALIDATION_ERROR') { err.textContent = (r.errors || []).map(errText).join(' · '); return false; }
      writeFail(r);
      if (r.code === 'VERSION_CONFLICT') { saved = r; return true; }
      return false;
    }
  });
  if (!ok || !saved) return false;
  if (!saved.ok) { await afterCommit(); return true; }
  toast(bi(approve ? 'ut.event_approved' : 'ut.event_rejected'), 'ok');
  await afterCommit();
  return true;
}

/** Nối nút Duyệt / Từ chối trong root */
export function wireEventButtons(root, list, after) {
  $$('[data-ev-ok],[data-ev-no]', root).forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.evOk || b.dataset.evNo;
    const x = list.find((y) => y.e.event_id === id);
    if (!x) return;
    if (!online()) { toast(bi('sync.need_network'), 'err'); return; }
    if (await decideEvent(x.e, x.m, b.dataset.evOk ? 'APPROVE' : 'REJECT', x.role)) after();
  }));
}

/** Giai đoạn đồng hồ (từ – đến, số mở – số chốt, hệ số, serial) và các sự kiện đã lập */
export function segmentsHtml(segs, evs, m) {
  if (segs.length <= 1 && !evs.length) return '';
  const segRows = segs.map((s) => `<tr><td>${esc(String(s.seq_no))}</td>
      <td>${esc(fmtDateTime(s.start_at) || '—')}</td><td>${s.end_at ? esc(fmtDateTime(s.end_at)) : '—'}</td>
      <td class="num">${num(s.opening_value)}</td><td class="num">${num(s.closing_value)}</td><td class="num">× ${num(s.multiplier)}</td>
      <td>${esc(s.serial || '')}</td><td>${badge('segment_status.' + (s.status || 'ACTIVE'))}</td></tr>`).join('');
  const evRows = evs.map((e) => `<li>
      <div class="row between"><strong>${bi('meter_event.' + e.event_type)}</strong>${badge('event_status.' + e.status)}</div>
      <div class="small">${esc(fmtDateTime(e.event_at))} · ${eventValues(e, m)}</div>
      ${e.note_vi || e.note_zh ? `<div class="small">${biName(e, 'note')}</div>` : ''}
      <div class="muted small">${bi('ut.event_by', { N: e.created_by_name || '—' })}${e.approved_by_name ? ' · ' + bi(e.status === 'REJECTED' ? 'ut.event_rejected_by' : 'ut.event_approved_by', { N: e.approved_by_name }) : ''}${e.approved_at ? ' · ' + esc(fmtDateTime(e.approved_at)) : ''}</div>
      ${e.reject_reason ? `<div class="small">${bi('ut.reject_reason')}: ${esc(e.reject_reason)}</div>` : ''}
    </li>`).join('');
  return `<section class="card ut-segs"><div class="card-head"><h2>${bi('ut.segments')}</h2></div>
    <div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>${bi('ut.seg_from')}</th><th>${bi('ut.seg_to')}</th><th class="num">${bi('ut.pv.opening')}</th>
      <th class="num">${bi('ut.pv.closing')}</th><th class="num">${bi('ut.multiplier')}</th><th>${bi('ut.serial')}</th><th>${bi('col.status')}</th></tr></thead>
      <tbody>${segRows}</tbody></table></div>
    ${evs.length ? `<h3>${bi('ut.events')}</h3><ul class="list ut-events">${evRows}</ul>` : ''}
  </section>`;
}

/* ======================= Lập sự kiện ======================= */

export async function renderMeterEvent(view, ctx) {
  const { shell, params } = ctx;
  shell.setScreen({ title: 'ut.event_new', back: '/meters/' + params.id });
  const d = await meterData();
  const m = d.byId.get(params.id);
  const toMeter = `<a class="btn small" href="#/meters/${encodeURIComponent(params.id)}">${bi('ut.meter')}</a>`;
  if (!m || !inMyAreas(m.area_id)) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.not_found')}</p>${toMeter}</div>`; return; }
  if (!(await can('meter.event.create'))) { navigate('/meters/' + encodeURIComponent(m.meter_id), { replace: true }); return; }
  if (m.active === false) { view.innerHTML = `<div class="card"><p class="banner warn">${bi('ut.inactive_banner')}</p>${toMeter}</div>`; return; }
  const pend = (d.eventsBy.get(m.meter_id) || []).find((e) => e.status === 'PENDING_APPROVAL');
  if (pend) { view.innerHTML = `<div class="card"><p class="banner warn">${bi('ut.event_pending_block')}</p>${toMeter}</div>`; return; }
  const segs = d.segsBy.get(m.meter_id) || [];
  const reads = d.readsBy.get(m.meter_id) || [];
  const mult = curMultiplier(m, segs);
  const unit = unitOf(m);
  const st = { type: 'REPLACE' };
  const nowLocal = vnLocal(nowMs());
  const numInp = (id, value = '') => `<input class="inp num" id="f-${id}" name="${id}" type="text" inputmode="decimal" autocomplete="off" data-num="dec" value="${esc(value)}"><div class="amb" hidden></div>`;
  view.innerHTML = `<form class="form-card card ut-form ev-form" novalidate>
    ${online() ? '' : `<p class="banner warn">${bi('sync.need_network')}</p>`}
    <div class="mc-top"><span class="code big">${esc(m.meter_code)}</span></div><div class="rec-name">${biName(m)}</div>
    ${fieldWrap('event_type', 'ut.event_type', `<div class="segs" id="f-event_type" role="radiogroup">${EVENT_TYPES.map((t) => `<button type="button" class="seg${t === st.type ? ' on' : ''}" data-et="${t}" aria-pressed="${t === st.type}">${bi('meter_event.' + t)}</button>`).join('')}</div>`, { required: true })}
    <p class="muted small" id="ev-type-help"></p>
    ${fieldWrap('event_at', 'ut.event_at', `<input class="inp" id="f-event_at" type="datetime-local" value="${esc(nowLocal)}" max="${esc(vnLocal(nowMs() + 5 * 60000))}">`, { required: true, hint: bi('ut.event_at_hint') })}
    <div class="kv"><span>${bi('ut.last_before_event')}</span><strong id="ev-last">—</strong></div>
    <div id="ev-closing">${fieldWrap('closing_value', 'ut.closing_value', numInp('closing_value'), { required: true })}</div>
    <div id="ev-opening">${fieldWrap('opening_value', 'ut.opening_value', numInp('opening_value'), { required: true, hint: bi('ut.opening_value_hint') })}</div>
    <div id="ev-serial">${fieldWrap('new_serial', 'ut.new_serial', `<input class="inp" id="f-new_serial" type="text" maxlength="80" autocomplete="off" value="">`, { hint: m.serial ? bi('ut.old_serial', { S: m.serial }) : '' })}</div>
    <div id="ev-mult">${fieldWrap('new_multiplier', 'ut.new_multiplier', numInp('new_multiplier'), { hint: bi('ut.cur_multiplier', { V: fmtNumber(mult) }) })}</div>
    ${fieldWrap('note', 'ut.note', `<textarea class="inp" id="f-note" rows="2" maxlength="300"></textarea>`)}
    <p class="banner info small">${bi('ut.event_help')}</p>
    <p class="form-err err" role="alert"></p>
    <div class="row form-actions"><button type="submit" class="btn primary" id="ev-save"${online() ? '' : ' disabled'}>${bi('ut.event_send')}</button></div>
  </form>`;
  const form = $('form', view);
  wireForm(form);
  const paint = () => {
    $$('[data-et]', form).forEach((x) => { x.classList.toggle('on', x.dataset.et === st.type); x.setAttribute('aria-pressed', String(x.dataset.et === st.type)); });
    $('#ev-type-help', form).innerHTML = bi('ut.event_type_help.' + st.type);
    $('#ev-opening', form).hidden = st.type === 'MULTIPLIER_CHANGE';
    $('#ev-serial', form).hidden = st.type !== 'REPLACE';
    $('#ev-mult', form).hidden = st.type === 'RESET';
    const lbl = $('#ev-closing label', form);
    if (lbl) lbl.innerHTML = `${bi(st.type === 'MULTIPLIER_CHANGE' ? 'ut.closing_value_mult' : 'ut.closing_value')} <span class="req">*</span>`;
    const ml = $('#ev-mult label', form);
    if (ml) ml.innerHTML = `${bi('ut.new_multiplier')}${st.type === 'MULTIPLIER_CHANGE' ? ' <span class="req">*</span>' : ''}`;
    const t = timeMs(fromVnLocal($('#f-event_at', form).value)) ?? nowMs();
    const last = lastValidBefore(reads, segs, t);
    $('#ev-last', form).innerHTML = last ? `${fmtNumber(last.cumulative_value)} ${esc(unit)} <span class="muted small">${esc(fmtDateTime(last.measured_at))}</span>` : '—';
  };
  paint();
  $$('[data-et]', form).forEach((b) => b.addEventListener('click', () => { st.type = b.dataset.et; paint(); }));
  $('#f-event_at', form).addEventListener('change', paint);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!online()) { toast(bi('sync.need_network'), 'err'); return; }
    const amb = unconfirmedAmbiguous(form);
    if (amb) { toast(bi('field.number_confirm'), 'err'); amb.focus(); return; }
    const errs = [];
    const at = fromVnLocal($('#f-event_at', form).value);
    if (!at) errs.push({ field: 'event_at', key: 'field.required' });
    else if (timeMs(at) > nowMs() + 5 * 60000) errs.push({ field: 'event_at', key: 'ut.future' });
    const nv = (id) => parseNumberInput($('#f-' + id, form).value);
    const closing = nv('closing_value');
    if (closing.error || closing.value === null) errs.push({ field: 'closing_value', key: closing.error ? 'ut.value_bad' : 'field.required' });
    const opening = nv('opening_value');
    if (st.type !== 'MULTIPLIER_CHANGE' && (opening.error || opening.value === null)) errs.push({ field: 'opening_value', key: opening.error ? 'ut.value_bad' : 'field.required' });
    const nm = nv('new_multiplier');
    if (st.type !== 'RESET' && (nm.error || (nm.value !== null && nm.value <= 0))) errs.push({ field: 'new_multiplier', key: 'ut.value_bad' });
    if (st.type === 'MULTIPLIER_CHANGE' && !nm.error && nm.value === null) errs.push({ field: 'new_multiplier', key: 'field.required' });
    if (errs.length) { showErrors(form, errs); return; }
    const p = { event_id: uuid(), meter_id: m.meter_id, event_type: st.type, event_at: at, closing_value: closing.value, ...oneLang('note', $('#f-note', form).value.trim()) };
    if (st.type !== 'MULTIPLIER_CHANGE') p.opening_value = opening.value;
    if (st.type === 'REPLACE' && $('#f-new_serial', form).value.trim()) p.new_serial = $('#f-new_serial', form).value.trim();
    if (st.type !== 'RESET' && nm.value !== null) p.new_multiplier = nm.value;
    const btn = $('#ev-save', form);
    busy(btn, true);
    const r = await writeOnline('meter.event.create', p);
    busy(btn, false);
    if (!r.ok) {
      if (r.code === 'VALIDATION_ERROR') { showErrors(form, r.errors); return; }
      writeFail(r);
      return;
    }
    toast(bi('ut.event_saved'), 'ok');
    await afterCommit();
    navigate('/meters/' + encodeURIComponent(m.meter_id), { replace: true });
  });
}

/* ======================= Sửa nhiều chỉ số ======================= */

/** Chọn được để sửa nhiều: chỉ số đã lên máy chủ, chưa hủy, không do sự kiện (số chốt/mở giữ nguyên) */
export const bulkPickable = (r) => !r._local && r.status !== 'VOID' && !r.event_id;

/** Lúc đọc sau khi dời: + N ngày, có giờ thì đặt giờ đó (giờ Việt Nam) */
function shifted(iso, days, hm) {
  const s = vnLocal(timeMs(iso) + days * 86400000);
  return hm ? `${s.slice(0, 11)}${hm}` : s;
}
const showVn = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}`;

/**
 * Hộp thoại dời ngày / hủy các chỉ số đã chọn (list: cũ → mới). Xem trước lúc đọc mới; lỗi máy chủ hiện ở đúng dòng; PIN.
 * Trả 'DONE' | 'RELOAD' (chỉ số vừa đổi ở máy khác) | null.
 */
export async function bulkDialog(op, list, m) {
  const shift = op === 'SHIFT';
  const n = list.length;
  const dayOpts = [1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7]
    .map((x) => `<option value="${x}"${x === 1 ? ' selected' : ''}>${biText(x > 0 ? 'ut.bulk.later' : 'ut.bulk.earlier', { N: Math.abs(x) })}</option>`).join('');
  let out = null;
  const rowsHtml = (w, errs = {}) => {
    const days = shift ? Number($('#bk-days', w).value) : 0;
    const hm = shift ? $('#bk-time', w).value : '';
    return list.map((r, i) => `<tr class="${errs[i] ? 'bad' : ''}"><td class="num">${fmtNumber(r.cumulative_value)}</td><td>${esc(fmtDateTime(r.measured_at))}</td>
      ${shift ? `<td><strong>${esc(showVn(shifted(r.measured_at, days, hm)))}</strong></td>` : ''}
      <td class="err small">${errs[i] ? esc(errs[i]) : ''}</td></tr>`).join('');
  };
  const ok = await dialog({
    title: bi(shift ? 'ut.bulk.shift' : 'ut.bulk.void'),
    wide: true,
    body: `<p class="small">${bi(shift ? 'ut.bulk.shift_help' : 'ut.bulk.void_help', { N: n })}</p>
      ${shift ? `<div class="row"><div class="fld"><label for="bk-days">${bi('ut.bulk.days')}</label><select id="bk-days" class="inp">${dayOpts}</select></div>
        <div class="fld"><label for="bk-time">${bi('ut.bulk.time')}</label><input id="bk-time" class="inp" type="time"><div class="hint">${bi('ut.bulk.time_hint')}</div></div></div>` : ''}
      <div class="fld"><label for="bk-r">${bi('ut.reason')} <span class="req">*</span></label><textarea id="bk-r" class="inp" rows="2" maxlength="300"></textarea></div>
      <div class="table-wrap"><table class="tbl bk-pv"><thead><tr><th class="num">${bi('ut.bulk.value')} (${esc(unitOf(m))})</th><th>${bi('ut.bulk.old')}</th>${shift ? `<th>${bi('ut.bulk.new')}</th>` : ''}<th></th></tr></thead>
        <tbody id="bk-pv"></tbody></table></div>
      <p class="form-err err"></p>`,
    onOpen: (w) => {
      const paint = () => { $('#bk-pv', w).innerHTML = rowsHtml(w); };
      paint();
      if (shift) { $('#bk-days', w).addEventListener('change', paint); $('#bk-time', w).addEventListener('input', paint); }
    },
    actions: [{ label: bi('btn.cancel'), value: null }, { label: bi(shift ? 'ut.bulk.shift_ok' : 'ut.bulk.void_ok'), kind: shift ? 'primary' : 'danger', read: (w) => w }],
    keepOpen: async (w) => {
      const err = $('.form-err', w);
      err.textContent = '';
      const reason = $('#bk-r', w).value.trim();
      if (!reason) { err.innerHTML = bi('field.reason_required'); return false; }
      const p = { meter_id: m.meter_id, reading_ids: list.map((r) => r.reading_id), op, reason, versions: Object.fromEntries(list.map((r) => [r.reading_id, Number(r.record_version) || 1])) };
      if (shift) { p.days = Number($('#bk-days', w).value); const hm = $('#bk-time', w).value; if (hm) p.time = hm; }
      const r = await writeWithPin('reading.bulk', p);
      if (r.ok) { out = 'DONE'; return true; }
      if (r.code === 'REAUTH_REQUIRED') return false;
      if (r.code === 'VERSION_CONFLICT') { toast(bi('ut.bulk.changed'), 'err'); out = 'RELOAD'; return true; }
      if (r.code === 'VALIDATION_ERROR') {
        const rowErr = {};
        const gen = [];
        for (const e of r.errors || []) {
          if (e.field === 'reading_ids' && e.row !== null && e.row !== undefined && list[e.row]) rowErr[e.row] = rowErr[e.row] ? `${rowErr[e.row]} · ${errText(e)}` : errText(e);
          else gen.push(errText(e));
        }
        $('#bk-pv', w).innerHTML = rowsHtml(w, rowErr);
        err.textContent = [biText('ut.bulk.errors'), ...gen].join(' · ');
        return false;
      }
      writeFail(r);
      return false;
    }
  });
  if (!ok) return out;
  if (out === 'DONE') { toast(bi('ut.bulk.done', { N: n }), 'ok'); await afterCommit(); }
  return out;
}
