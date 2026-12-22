// Điện nước (Phiên 2, d1.8 — chuyển từ M&E): danh sách đồng hồ theo khu vực (iPhone thẻ, web bảng), trang đồng hồ (lần đọc gần nhất,
// kỳ gần đây theo chốt kỳ B1, lịch sử chỉ số, sửa/hủy chỉ số), thêm/sửa đồng hồ (Trưởng bộ phận, Quản trị), nhập chỉ số (bàn phím số,
// số trước + tiêu thụ tạm, ảnh tùy chọn, mất mạng vẫn lưu được), tem QR đồng hồ.
// Ghi chỉ số = reading.create vào hàng chờ trên máy (như lượt kiểm), có mạng tự gửi; ảnh đi sau chỉ số (doc.upload, parent_id = reading_id).
import { bi, biText, esc, api, uuid, fmtDate, fmtDateTime, fmtNumber, badge, biName, nameText, session, blobToB64, resMsg } from '../core.js';
import { ICON, toast, dialog, $, $$, setViewHtml, wireSearch, freshFilters, listChunk, wireMore } from '../ui.js';
import { isWide } from '../shell.js';
import { mapOf, can, roleLevel, inMyAreas, myAreas, boot, nowMs, meterLockAt } from '../data.js';
import { navigate, back } from '../router.js';
import { app, afterCommit, syncNow, updateSyncStatus, refreshAfterSend } from '../app.js';
import { enqueue, recentDone } from '../sync.js';
import {
  textInput, selectInput, bilingualInputs, textArea, fieldWrap, wireForm, readField, showErrors, writeOnline, writeFail, busy, evBtn,
  loadFormDraft, saveFormDraft, clearFormDraft, parseNumberInput, unconfirmedAmbiguous, oneLang
} from '../form.js';
import { processPhoto, photoUrls } from '../media.js';
import { mergeEvents, approveRole, pendingEventHtml, wireEventButtons, segmentsHtml, bulkPickable, bulkDialog } from './meter-events.js';
import {
  UTILITY_TYPES, UNIT, READ_FREQS, MAX_READ_PHOTOS, meterData, readingDue, needsRead, lastValidBefore, firstValidAfter, curMultiplier, useOf,
  segmentAt, vnLocal, fromVnLocal, selfEditHours, windowHours, shortVn, timeMs, baselineOf, isEst, multiplierAt
} from '../meters.js';
import { tolOf, tolCommon, fetchBalanceAlerts } from '../meter-balance.js';

const online = () => navigator.onLine && !app.offline;
const TONE = { ELECTRICITY: 'elec', WATER: 'water' };
export const icoOf = (t) => `<span class="ut-ico tone-${TONE[t] || 'elec'}">${ICON[t === 'WATER' ? 'drop' : 'bolt']}</span>`;
const unitOf = (m) => (m && (m.unit || UNIT[m.utility_type])) || '';
const qty = (v, unit) => (v === null || v === undefined || v === '' ? '—' : `${fmtNumber(v)} ${esc(unit || '')}`);
const ML0 = { q: '', type: '', area: '', show: 'active' };
const ML = { ...ML0 };

/* ======================= Nhãn trạng thái đọc ======================= */

/** Nhãn trạng thái đọc ở mốc hiện tại (đồng hồ ngừng dùng: nhãn Ngừng dùng) */
export function dueBadge(m, d) {
  if (m.active === false) return badge('ut.inactive');
  if (!d) return '';
  return badge('ut_due.' + d.state);
}

/** Nhắc hạn đọc: "Đọc trước 00:00 06/12", "Ca 1 · đọc trước 14:00", quá giờ chốt → mốc kế tiếp */
export function dueHint(m, d) {
  if (!d || m.active === false) return '';
  if (d.state === 'FIRST') return bi('ut.first_note');
  if (d.state === 'IDLE') return bi('ut.idle_note');
  if (d.state === 'DUE') return d.shift ? bi('ut.due_shift', { S: d.shift, T: shortVn(d.to).slice(6) }) : bi('ut.due_before', { T: shortVn(d.to) });
  if (d.state === 'MISSED') return bi('ut.missed_note', { A: shortVn(d.from), B: shortVn(d.to), D: fmtDate(d.next) });
  if (d.state === 'DONE') return d.next ? bi('ut.done_next', { D: fmtDate(d.next) }) : bi('ut.done_shift');
  return '';
}

/** "Đồng hồ điện · Mỗi ngày · Khu vực" */
function metaLine(m, area) {
  return `${bi('meter_kind.' + m.utility_type)} · ${bi('freq_each.' + (m.read_freq || 'DAY'))}${area ? ' · ' + esc(nameText(area)) : ''}`;
}
function lastLine(m, last) {
  return last ? `${bi('ut.last_reading')}: <strong>${qty(last.cumulative_value, unitOf(m))}</strong> · ${esc(fmtDateTime(last.measured_at))}${last._local ? ` <span class="badge t-navy">${bi('ut.local')}</span>` : ''}`
    : bi('ut.no_reading');
}

/* ======================= Danh sách đồng hồ ======================= */

export async function renderMeters(view, ctx) {
  const { shell } = ctx;
  freshFilters(ctx, ML, ML0);
  const wide = isWide();
  const c3 = await can('meter.edit');
  const canRead = await can('reading.create');
  const canX = await can('meter.importCheck');
  const canGrid = await can('meter.import');
  shell.setScreen({
    title: 'ut.meters', back: wide ? null : '/',
    actions: !wide && c3 ? [{ icon: 'plus', label: biText('ut.meter_new'), onClick: () => navigate('/meters/new'), disabled: !online() }] : []
  });
  const d = await meterData();
  const areas = await mapOf('AREA');
  const now = nowMs();
  const mine = d.meters.filter((m) => inMyAreas(m.area_id));
  const info = new Map(mine.map((m) => {
    const reads = d.readsBy.get(m.meter_id) || [];
    return [m.meter_id, { due: m.active === false ? null : readingDue(m, reads, now), last: lastValidBefore(reads, null) }];
  }));
  const ql = ML.q.trim().toLowerCase();
  const list = mine.filter((m) => {
    if (ML.type && m.utility_type !== ML.type) return false;
    if (ML.area && m.area_id !== ML.area) return false;
    if (ML.show === 'active' && m.active === false) return false;
    if (ML.show === 'inactive' && m.active !== false) return false;
    if (ML.show === 'due' && !(m.active !== false && needsRead(info.get(m.meter_id).due))) return false;
    if (ql && ![m.meter_code, m.name_vi, m.name_zh, m.serial, m.position_vi, m.position_zh].join(' ').toLowerCase().includes(ql)) return false;
    return true;
  });
  const areaKey = (m) => { const a = areas.get(m.area_id); return a ? String(a.area_code || a.name_vi) : '~'; };
  list.sort((a, b) => areaKey(a).localeCompare(areaKey(b)) || String(a.meter_code).localeCompare(String(b.meter_code)));
  const usedAreas = [...new Set(mine.map((m) => m.area_id).filter(Boolean))].map((id) => areas.get(id)).filter(Boolean)
    .sort((a, b) => String(a.area_code || a.name_vi).localeCompare(String(b.area_code || b.name_vi)));
  const nDue = mine.filter((m) => m.active !== false && needsRead(info.get(m.meter_id).due)).length;
  const { shown, more } = listChunk('meters', list, JSON.stringify(ML));
  const readHref = (m) => `#/meters/${encodeURIComponent(m.meter_id)}/read`;
  const canReadM = (m) => canRead && m.active !== false;
  const seg = (k, label) => `<button type="button" class="seg${ML.type === k ? ' on' : ''}" data-type="${k}" aria-pressed="${ML.type === k}">${label}</button>`;
  const printIds = list.filter((m) => m.active !== false && m.qr_key).map((m) => m.meter_id);
  const toolbar = `<div class="toolbar">
      <div class="search">${ICON.search}<input class="inp" id="ml-q" type="search" placeholder="${esc(biText('ut.search_ph'))}" value="${esc(ML.q)}" autocomplete="off"></div>
      <div class="segs ut-types">${seg('', bi('home.f_all'))}${UTILITY_TYPES.map((t) => seg(t, bi('utility_type.' + t))).join('')}</div>
      <div class="row">
        <select class="inp sel" id="ml-area" aria-label="${esc(biText('rpt.area'))}"><option value="">${esc(biText('mac.all_areas'))}</option>${usedAreas.map((a) => `<option value="${esc(a.area_id)}"${a.area_id === ML.area ? ' selected' : ''}>${esc(nameText(a))}</option>`).join('')}</select>
        <select class="inp sel" id="ml-show">${['active', 'due', 'inactive', 'all'].map((k) => `<option value="${k}"${ML.show === k ? ' selected' : ''}>${esc(biText('ut.show_' + k))}</option>`).join('')}</select>
      </div>
      ${c3 || wide || mine.length ? `<div class="row tools">
        ${c3 && wide ? `<a class="btn small primary${online() ? '' : ' dim'}" href="#/meters/new" id="ml-new">${ICON.plus}<span>${bi('ut.meter_new')}</span></a>` : ''}
        ${mine.length ? `<a class="btn small${online() ? '' : ' dim'}" href="#/reports/utilities?t=${encodeURIComponent(ML.type)}&a=${encodeURIComponent(ML.area)}&m=" id="ml-report">${ICON.reports}<span>${bi('mr.btn')}</span></a>` : ''}
        ${c3 && printIds.length ? `<a class="btn small" href="#/meters/print?ids=${printIds.join(',')}" id="ml-print">${ICON.print}<span>${bi('ut.print_n', { N: printIds.length })}</span></a>` : ''}
        ${canGrid && mine.length ? `<a class="btn small${online() ? '' : ' dim'}" href="#/meters/grid" id="ml-grid">${ICON.edit}<span>${bi('ut.g.btn')}</span></a>` : ''}
        ${canX ? `<a class="btn small${online() ? '' : ' dim'}" href="#/meters/excel" id="ml-excel">${ICON.excel}<span>${bi('ut.x.btn')}</span></a>` : ''}
      </div>` : ''}
    </div>
    <p class="muted small">${bi('ut.count', { N: list.length })}${nDue ? ` · <span class="t-amber-text">${bi('ut.due_n', { N: nDue })}</span>` : ''}</p>`;
  let body;
  if (!mine.length) {
    body = `<div class="card empty-state">${ICON.utilities}<p class="muted">${bi(c3 ? 'ut.none_c3' : 'ut.none')}</p>
      ${c3 ? `<a class="btn small primary" href="#/meters/new">${ICON.plus}<span>${bi('ut.meter_new')}</span></a>` : ''}</div>`;
  } else if (!list.length) {
    body = `<div class="card empty-state"><p class="muted">${bi('home.none_filter')}</p></div>`;
  } else if (wide) {
    body = `<div class="table-wrap"><table class="tbl clickable ut-table"><thead><tr><th>${bi('ut.col.code')}</th><th>${bi('ut.col.meter')}</th><th>${bi('ut.col.type')}</th>
      <th>${bi('rpt.area')}</th><th>${bi('ut.read_freq')}</th><th class="num">${bi('ut.multiplier')}</th><th class="num">${bi('ut.last_reading')}</th><th>${bi('col.status')}</th><th></th></tr></thead>
      <tbody>${shown.map((m) => {
        const x = info.get(m.meter_id);
        return `<tr class="click" data-href="/meters/${encodeURIComponent(m.meter_id)}"><td class="code">${esc(m.meter_code)}</td>
          <td>${biName(m)}${m.parent_meter_id && d.byId.get(m.parent_meter_id) ? `<div class="muted small">${bi('ut.parent_meter')}: ${esc(d.byId.get(m.parent_meter_id).meter_code)}</div>` : ''}</td>
          <td>${icoOf(m.utility_type)} ${bi('utility_type.' + m.utility_type)}</td><td>${esc(nameText(areas.get(m.area_id)))}</td>
          <td>${bi('freq_each.' + (m.read_freq || 'DAY'))}</td><td class="num">${fmtNumber(curMultiplier(m, d.segsBy.get(m.meter_id)))}</td>
          <td class="num">${x.last ? `${qty(x.last.cumulative_value, unitOf(m))}<div class="muted small">${esc(fmtDateTime(x.last.measured_at))}</div>` : '—'}</td>
          <td>${dueBadge(m, x.due)}</td>
          <td>${canReadM(m) ? `<a class="btn tiny primary" href="${readHref(m)}">${ICON.plus}<span>${bi('ut.read')}</span></a>` : ''}</td></tr>`;
      }).join('')}</tbody></table></div>${more}`;
  } else {
    let lastArea = null;
    body = shown.map((m) => {
      const x = info.get(m.meter_id);
      const a = areas.get(m.area_id);
      const head = m.area_id !== lastArea ? `<div class="area-head"><h3>${a ? esc(nameText(a)) : bi('home.no_area')}</h3></div>` : '';
      lastArea = m.area_id;
      const st = m.active === false ? 'off' : (x.due ? x.due.state.toLowerCase() : '');
      return `${head}<div class="card rec-card meter-card st-${st}">
        <a class="mc-main" href="#/meters/${encodeURIComponent(m.meter_id)}">${icoOf(m.utility_type)}
          <span class="mc-text"><span class="mc-top"><span class="code">${esc(m.meter_code)}</span>${dueBadge(m, x.due)}</span>
            <span class="rec-name">${biName(m)}</span>
            <span class="muted small">${metaLine(m, null)}</span>
            <span class="muted small">${lastLine(m, x.last)}</span></span></a>
        ${canReadM(m) ? `<div class="mc-foot"><span class="muted small">${dueHint(m, x.due)}</span><a class="btn small primary" href="${readHref(m)}">${ICON.plus}<span>${bi('ut.read')}</span></a></div>` : ''}
      </div>`;
    }).join('') + more;
  }
  setViewHtml(view, `<div class="ut-page">${toolbar}<div id="ml-list">${body}</div></div>`);
  const again = () => renderMeters(view, ctx);
  wireMore(view, again);
  wireSearch(view, '#ml-q', (v) => { ML.q = v; }, again);
  $$('[data-type]', view).forEach((b) => b.addEventListener('click', () => { ML.type = b.dataset.type; again(); }));
  $('#ml-area', view).addEventListener('change', (e) => { ML.area = e.target.value; again(); });
  $('#ml-show', view).addEventListener('change', (e) => { ML.show = e.target.value; again(); });
  $$('tr[data-href]', view).forEach((tr) => tr.addEventListener('click', (e) => { if (!e.target.closest('a')) navigate(tr.dataset.href); }));
  for (const id of ['#ml-new', '#ml-excel', '#ml-grid']) {
    const nb = $(id, view);
    if (nb) nb.addEventListener('click', (e) => { if (!online()) { e.preventDefault(); toast(bi('sync.need_network'), 'err'); } });
  }
}

/* ======================= Trang đồng hồ ======================= */

/**
 * Bản máy chủ của trang đồng hồ (meter.view: lịch sử cũ hơn cửa sổ đồng bộ, kỳ gần đây B1). Đệm 30 giây; dữ liệu trên máy của đồng hồ
 * đổi (sig: bản ghi đồng hồ + chỉ số trên máy, vd vừa đồng bộ chỉ số mới, vừa sửa đồng hồ) thì hỏi lại ngay.
 */
const full = { id: '', at: 0, sig: '', data: null };
/** Đã bấm "Xem thêm lịch sử" tới lúc nào: hỏi lại máy chủ thì nạp lại đủ các trang đó (d1.51) */
const depth = { id: '', ms: null };
/** Chế độ chọn nhiều chỉ số của trang đồng hồ đang mở */
const bulk = { id: '', on: false, picked: new Set() };
async function meterFull(id, sig = '', fresh = false) {
  if (!online()) return null;
  if (!fresh && full.id === id && full.data && full.sig === sig && Date.now() - full.at < 30000) return full.data;
  const r = await api('meter.view', { meter_id: id, limit: 100 }, { retry: true });
  if (!r.ok) return full.id === id ? full.data : null;
  for (let i = 0; i < 20 && depth.id === id && r.data.more; i++) {
    const oldest = r.data.readings[r.data.readings.length - 1].measured_at;
    if (timeMs(oldest) <= depth.ms) break;
    const p = await api('meter.view', { meter_id: id, limit: 100, before: oldest }, { retry: true });
    if (!p.ok) break;
    r.data.readings = r.data.readings.concat(p.data.readings);
    r.data.more = p.data.more;
  }
  Object.assign(full, { id, at: Date.now(), sig, data: r.data });
  return r.data;
}
const sigOf = (m, reads) => `${m.record_version}|${reads.map((r) => `${r.reading_id}:${r._local ? 'L' : r.record_version}`).join(',')}`;
const cachedFull = (id) => (full.id === id ? full.data : null);

/** Nhãn một kỳ: ngày / tuần / tháng */
function periodText(type, a, b) {
  if (type === 'MONTH') return bi('period.month', { M: a.slice(5, 7) + '/' + a.slice(0, 4) });
  if (type === 'WEEK') return `${esc(fmtDate(a).slice(0, 5))} – ${esc(fmtDate(b))}`;
  return esc(fmtDate(a));
}
function statusNote(r) {
  if (r.await_opening) return bi('ut.await_opening', { T: fmtDateTime(r.opening_due_at) });
  return r.missing_side ? bi('missing_side.' + r.missing_side) : '';
}

/** Bảng kỳ gần đây (máy chủ tính theo B1) */
function periodsHtml(fd, m) {
  if (!fd) return `<p class="muted small">${bi(online() ? 'ut.loading' : 'ut.periods_offline')}</p>`;
  const rows = (fd.periods || []).slice().reverse();
  return `<div class="table-wrap"><table class="tbl ut-periods"><thead><tr><th>${bi('ut.col.period')}</th><th class="num">${bi('ut.pv.opening')}</th><th class="num">${bi('ut.pv.closing')}</th>
    <th class="num">${bi('ut.col.use')}</th><th>${bi('col.status')}</th></tr></thead><tbody>${rows.map((r) => `<tr>
      <td>${periodText(fd.period_type, r.period_start, r.period_end)}</td>
      <td class="num">${r.opening_value === null ? '—' : fmtNumber(r.opening_value)}${r.opening_at ? `<div class="muted small">${esc(shortVn(timeMs(r.opening_at)))}</div>` : ''}</td>
      <td class="num">${r.closing_value === null ? '—' : fmtNumber(r.closing_value)}${r.closing_at ? `<div class="muted small">${esc(shortVn(timeMs(r.closing_at)))}</div>` : ''}</td>
      <td class="num"><strong>${r.status === 'OK' ? qty(r.consumption, r.unit || unitOf(m)) : '—'}</strong></td>
      <td>${badge(r.ended ? 'ut.inactive' : 'utility_status.' + r.status)}${statusNote(r) ? `<div class="muted small">${statusNote(r)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted small">${bi('ut.window_note', { W: fd.window_hours || windowHours() })}</p>`;
}

/** Ai sửa/hủy được chỉ số: người đọc trong N giờ sau khi ghi; Trưởng bộ phận, Quản trị mọi chỉ số thuộc khu vực mình */
function canEditReading(r, m, lvl, uid) {
  if (r._local || !online()) return false;
  if (lvl >= 3) return inMyAreas(m.area_id);
  if (lvl < 2 || r.reading_user_id !== uid || r.event_id) return false;
  return nowMs() - (timeMs(r.created_at) || 0) < selfEditHours() * 3600000;
}

function readingsHtml(reads, m, docsOf, canEdit, more, pick = null) {
  if (!reads.length) return `<p class="muted">${bi('ut.no_reading')}</p>`;
  return `<ul class="list ut-reads${pick ? ' picking' : ''}">${reads.map((r) => {
    const ph = r._local ? [] : docsOf(r.reading_id);
    const ed = !pick && canEdit(r);
    const pk = pick && bulkPickable(r) ? `<label class="ut-pick"><input type="checkbox" data-pick="${esc(r.reading_id)}"${pick.has(r.reading_id) ? ' checked' : ''} aria-label="${esc(biText('ut.bulk.pick'))}"></label>` : '';
    const bound = r.reading_kind && r.reading_kind !== 'REGULAR';
    const tags = [
      r._local ? `<span class="badge t-navy">${bi('ut.local')}</span>` : (r.status !== 'VALID' ? badge('reading_status.' + r.status) : ''),
      bound ? `<span class="badge t-grey">${bi(r.event_id && r.reading_kind === 'SEGMENT_OPENING' ? 'reading_kind.EVENT_OPENING' : 'reading_kind.' + r.reading_kind)}</span>` : '',
      isEst(r) ? `<span class="badge t-amber est-badge">≈ ${bi('ut.est_badge')}</span>` : ''
    ].join('');
    const sub = [r.reading_user_name ? esc(r.reading_user_name) : '', r.note_vi || r.note_zh ? biName(r, 'note') : '',
      r.void_reason ? `${bi('ut.reason')}: ${esc(r.void_reason)}` : (r.edit_reason ? `${bi('ut.reason')}: ${esc(r.edit_reason)}` : '')].filter(Boolean).join(' · ');
    return `<li class="${r.status === 'VOID' ? 'void' : ''}${pick && pick.has(r.reading_id) ? ' picked' : ''}" data-rid="${esc(r.reading_id)}">
      <div class="ut-read-top">${pk}<strong class="num">${fmtNumber(r.cumulative_value)}</strong><span class="muted small">${esc(unitOf(m))}</span>
        <span class="muted small">${esc(fmtDateTime(r.measured_at))}</span>${tags}</div>
      ${sub ? `<div class="muted small">${sub}</div>` : ''}
      ${ph.length ? `<div class="photos small">${ph.map((dc) => (dc.drive_file_id ? `<a href="${esc(photoUrls(dc.drive_file_id, 1600).lh3)}" target="_blank" rel="noopener noreferrer"><img src="${esc(photoUrls(dc.thumb_drive_file_id || dc.drive_file_id, 200).lh3)}" alt="${esc(biText('ut.photo'))}" loading="lazy" referrerpolicy="no-referrer"></a>` : '')).join('')}</div>` : ''}
      ${ed ? `<div class="row"><button type="button" class="btn tiny" data-rd-edit="${esc(r.reading_id)}">${ICON.edit}<span>${bi('ut.edit_reading')}</span></button>
        ${!bound && r.status !== 'VOID' ? `<button type="button" class="btn tiny danger" data-rd-void="${esc(r.reading_id)}">${bi('ut.void_reading')}</button>` : ''}
        ${r.status === 'VOID' ? `<button type="button" class="btn tiny" data-rd-ok="${esc(r.reading_id)}">${bi('ut.unvoid')}</button>` : ''}</div>` : ''}
    </li>`;
  }).join('')}</ul>
  ${more ? `<div class="list-more"><button type="button" class="btn small" id="rd-more">${bi('ut.more_history')}</button></div>` : ''}`;
}

export async function renderMeter(view, ctx) {
  const { shell, params } = ctx;
  const d = await meterData();
  const m = d.byId.get(params.id);
  const lvl = roleLevel();
  const c3 = await can('meter.edit') && m && inMyAreas(m.area_id);
  shell.setScreen({
    title: 'ut.meter', back: '/meters',
    actions: m && m.qr_key && !isWide() ? [{ icon: 'qr', label: biText('ut.qr'), onClick: () => qrDialog(m, c3) }] : []
  });
  if (!m || !inMyAreas(m.area_id)) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.not_found')}</p><a class="btn small" href="#/meters">${bi('ut.meters')}</a></div>`; return; }
  const area = (await mapOf('AREA')).get(m.area_id);
  const segs = d.segsBy.get(m.meter_id) || [];
  const fd = cachedFull(m.meter_id);
  const localReads = d.readsBy.get(m.meter_id) || [];
  const sig = sigOf(m, localReads);
  // Lịch sử: bản máy chủ (meter.view, có mạng) gộp chỉ số trên máy (chờ gửi của tôi, bản mới hơn vừa đồng bộ); không mạng: chỉ số trên máy
  const merged = new Map((fd ? fd.readings : []).map((r) => [r.reading_id, r]));
  for (const r of localReads) { const x = merged.get(r.reading_id); if (!x || r._local || Number(r.record_version || 0) > Number(x.record_version || 0)) merged.set(r.reading_id, r); }
  const reads = [...merged.values()]
    .sort((a, b) => (timeMs(b.measured_at) - timeMs(a.measured_at)) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const asc = localReads; // tính số trước/tiêu thụ trên máy (đã gồm số mới nhất mỗi đồng hồ)
  const due = m.active === false ? null : readingDue(m, asc);
  const last = lastValidBefore(asc, segs);
  // Số trước cùng giai đoạn: vừa thay đồng hồ thì số mở mới không trừ cho số của đồng hồ cũ (d1.51)
  const prev = last ? lastValidBefore(asc.filter((r) => r.meter_segment_id === last.meter_segment_id), segs, timeMs(last.measured_at) - 1, last.reading_id) : null;
  const mult = curMultiplier(m, segs);
  const use = last && prev ? useOf(prev.cumulative_value, last.cumulative_value, last.multiplier_at_reading || mult) : null;
  const parent = m.parent_meter_id ? d.byId.get(m.parent_meter_id) : null;
  const kids = d.meters.filter((x) => x.parent_meter_id === m.meter_id);
  const docs = (await mapOf('DOCUMENT'));
  const docsOf = (rid) => [...docs.values()].filter((x) => x.entity_type === 'READING' && x.entity_id === rid && x.active !== false);
  const uid = session.user && session.user.user_id;
  const canRead = await can('reading.create') && m.active !== false;
  // Sự kiện đồng hồ (Phiên 3): chờ duyệt → thẻ Duyệt/Từ chối; chưa có sự kiện chờ thì người đọc lập được
  const evs = mergeEvents(d.eventsBy.get(m.meter_id) || [], fd ? fd.events : []);
  const pend = evs.find((e) => e.status === 'PENDING_APPROVAL');
  const pendRole = pend ? await approveRole(pend, m) : '';
  const canEvent = await can('meter.event.create') && m.active !== false && !pend;
  // Sửa nhiều chỉ số (Trưởng bộ phận, Quản trị; cần mạng)
  const canBulk = await can('reading.bulk') && online();
  if (bulk.id !== m.meter_id || !canBulk) Object.assign(bulk, { id: m.meter_id, on: false, picked: new Set() });
  const pick = bulk.on ? bulk.picked : null;
  if (pick) for (const id of [...pick]) { const r = reads.find((x) => x.reading_id === id); if (!r || !bulkPickable(r)) pick.delete(id); }
  const kv = (k, v) => (v ? `<div class="kv"><span>${bi(k)}</span><strong>${v}</strong></div>` : '');
  view.innerHTML = `<div class="ut-meter">
    <section class="card ut-head">
      ${m.active === false ? `<p class="banner warn">${bi('ut.inactive_banner')}</p>` : ''}
      <div class="mc-main">${icoOf(m.utility_type)}<div class="mc-text">
        <div class="mc-top"><span class="code big">${esc(m.meter_code)}</span>${dueBadge(m, due)}</div>
        <h2 class="mac-name">${biName(m)}</h2>
        <div class="muted small">${metaLine(m, area)}</div>
        ${m.position_vi || m.position_zh ? `<div class="muted small">${bi('ut.position')}: ${biName(m, 'position')}</div>` : ''}
      </div></div>
      ${due && dueHint(m, due) ? `<p class="small ut-hint">${dueHint(m, due)}</p>` : ''}
      <div class="row">
        ${canRead ? `<a class="btn primary" href="#/meters/${encodeURIComponent(m.meter_id)}/read" id="mt-read">${ICON.plus}<span>${bi('ut.read')}</span></a>` : ''}
        ${c3 ? `<a class="btn small${online() ? '' : ' dim'}" href="#/meters/${encodeURIComponent(m.meter_id)}/edit" id="mt-edit">${ICON.edit}<span>${bi('btn.edit')}</span></a>` : ''}
        ${m.qr_key ? `<button type="button" class="btn small" id="mt-qr">${ICON.qr}<span>${bi('ut.qr')}</span></button>` : ''}
        ${canEvent ? `<a class="btn small${online() ? '' : ' dim'}" href="#/meters/${encodeURIComponent(m.meter_id)}/event" id="mt-event">${ICON.sync}<span>${bi('ut.event_btn')}</span></a>` : ''}
        <a class="btn small${online() ? '' : ' dim'}" href="#/reports/utilities?t=${encodeURIComponent(m.utility_type)}&a=${kids.length ? '' : encodeURIComponent(m.area_id || '')}&m=${kids.length ? encodeURIComponent(m.meter_id) : ''}" id="mt-report">${ICON.reports}<span>${bi('mr.btn')}</span></a>
      </div>
    </section>
    ${pend ? pendingEventHtml(pend, m, pendRole) : ''}
    <section class="card"><div class="card-head"><h2>${bi('ut.reading_use')}</h2></div><div class="kv-grid">
      ${kv('ut.last_reading', last ? `${qty(last.cumulative_value, unitOf(m))} <span class="muted small">${esc(fmtDateTime(last.measured_at))}</span>${last._local ? ` <span class="badge t-navy">${bi('ut.local')}</span>` : ''}` : bi('ut.no_reading'))}
      ${kv('ut.prev_reading', prev ? `${qty(prev.cumulative_value, unitOf(m))} <span class="muted small">${esc(fmtDateTime(prev.measured_at))}</span>` : '—')}
      ${kv('ut.use_between', use !== null ? `<strong>${qty(use, unitOf(m))}</strong>` : (last && !prev && !last.event_id ? bi('ut.first_note') : '—'))}
      ${kv('ut.multiplier', fmtNumber(mult))}
    </div></section>
    <section class="card"><div class="card-head"><h2>${bi('ut.periods_' + (fd ? fd.period_type : (m.read_freq === 'WEEK' ? 'WEEK' : m.read_freq === 'MONTH' ? 'MONTH' : 'DAY')))}</h2></div>
      <div id="mt-periods">${periodsHtml(fd, m)}</div></section>
    <section class="card"><div class="card-head"><h2>${bi('ut.readings')}</h2>
        ${canBulk && !bulk.on && reads.some(bulkPickable) ? `<button type="button" class="btn tiny" id="bk-start">${ICON.checklist}<span>${bi('ut.bulk.start')}</span></button>` : ''}</div>
      ${bulk.on ? `<p class="muted small">${bi('ut.bulk.help')}</p>
        <div class="bulk-bar row" id="bk-bar"><span>${bi('ut.bulk.selected')}: <strong id="bk-n">${pick.size}</strong></span>
          <button type="button" class="btn tiny" id="bk-all">${bi('ut.bulk.all')}</button>
          <button type="button" class="btn tiny primary" id="bk-shift"${pick.size ? '' : ' disabled'}>${bi('ut.bulk.shift_btn')}</button>
          <button type="button" class="btn tiny danger" id="bk-void"${pick.size ? '' : ' disabled'}>${bi('ut.bulk.void_btn')}</button>
          <button type="button" class="btn tiny" id="bk-exit">${bi('ut.bulk.exit')}</button></div>` : ''}
      <div id="mt-reads">${readingsHtml(reads, m, docsOf, (r) => canEditReading(r, m, lvl, uid), fd && fd.more, pick)}</div>
      <p class="muted small">${bi('ut.edit_window', { N: selfEditHours() })}${fd ? '' : ' · ' + bi('ut.local_history', { N: Number(session.settings.meter_sync_days) || 45 })}</p></section>
    ${segmentsHtml(segs, evs, m)}
    <details class="card more"${isWide() ? ' open' : ''}><summary>${bi('ut.info')}</summary><div class="kv-grid">
      ${kv('ut.meter_code', `<span class="code">${esc(m.meter_code)}</span>`)}${kv('ut.col.type', `${bi('meter_kind.' + m.utility_type)} (${esc(unitOf(m))})`)}
      ${kv('rpt.area', esc(nameText(area) || '—'))}${kv('ut.read_freq', bi('freq_each.' + (m.read_freq || 'DAY')))}
      ${kv('ut.parent_meter', parent ? `<a href="#/meters/${encodeURIComponent(parent.meter_id)}">${esc(parent.meter_code)} · ${esc(nameText(parent))}</a>` : '')}
      ${kv('ut.children', kids.length ? kids.map((k) => `<a href="#/meters/${encodeURIComponent(k.meter_id)}">${esc(k.meter_code)}</a>`).join(', ') : '')}
      ${kids.length ? kv('bal.col.tol', (() => { const t = tolOf(m); return `${fmtNumber(t.pct, 1)} % <span class="muted small">(${bi(t.own ? 'bal.tol_own' : 'bal.tol_common')})</span>`; })()) : ''}
      ${kv('ut.serial', esc(m.serial || ''))}${kv('ut.multiplier', fmtNumber(mult))}
      ${kv('ut.note', esc(m.note || ''))}${kv('ut.segments_n', segs.length > 1 ? String(segs.length) : '')}
    </div></details></div>`;
  const again = () => renderMeter(view, ctx);
  const qb = $('#mt-qr', view);
  if (qb) qb.addEventListener('click', () => qrDialog(m, c3));
  for (const id of ['#mt-edit', '#mt-event']) {
    const eb = $(id, view);
    if (eb) eb.addEventListener('click', (e) => { if (!online()) { e.preventDefault(); toast(bi('sync.need_network'), 'err'); } });
  }
  if (pend) wireEventButtons(view, [{ e: pend, m, role: pendRole }], () => { full.id = ''; if (view.isConnected) renderMeter(view, { ...ctx, fromServer: false }); });
  // Sửa nhiều chỉ số: chọn → Dời ngày / Hủy (xem trước, PIN)
  const bs = $('#bk-start', view);
  if (bs) bs.addEventListener('click', () => { Object.assign(bulk, { id: m.meter_id, on: true, picked: new Set() }); again(); });
  if (bulk.on) {
    // Tick không vẽ lại cả trang (bấm nhanh liên tiếp không lạc ô): chỉ đổi số đã chọn và nút
    const paintBar = () => {
      $('#bk-n', view).textContent = String(pick.size);
      $('#bk-shift', view).disabled = !pick.size;
      $('#bk-void', view).disabled = !pick.size;
    };
    $$('[data-pick]', view).forEach((c) => c.addEventListener('change', () => {
      if (c.checked) pick.add(c.dataset.pick); else pick.delete(c.dataset.pick);
      const li = c.closest('li');
      if (li) li.classList.toggle('picked', c.checked);
      paintBar();
    }));
    $('#bk-exit', view).addEventListener('click', () => { bulk.on = false; bulk.picked = new Set(); again(); });
    $('#bk-all', view).addEventListener('click', () => {
      const all = reads.filter(bulkPickable).map((r) => r.reading_id);
      bulk.picked = pick.size === all.length ? new Set() : new Set(all);
      again();
    });
    const go = async (op) => {
      const list = reads.filter((r) => pick.has(r.reading_id)).sort((a, b) => timeMs(a.measured_at) - timeMs(b.measured_at));
      if (!list.length) return;
      const res = await bulkDialog(op, list, m);
      if (!res) return;
      bulk.on = false; bulk.picked = new Set(); full.id = '';
      if (res === 'RELOAD') await afterCommit();
      if (view.isConnected) renderMeter(view, { ...ctx, fromServer: false });
    };
    $('#bk-shift', view).addEventListener('click', () => go('SHIFT'));
    $('#bk-void', view).addEventListener('click', () => go('VOID'));
  }
  $$('[data-rd-edit],[data-rd-void],[data-rd-ok]', view).forEach((b) => b.addEventListener('click', async () => {
    const rid = b.dataset.rdEdit || b.dataset.rdVoid || b.dataset.rdOk;
    const rd = reads.find((x) => x.reading_id === rid);
    if (!rd) return;
    if (await readingEditDialog(rd, m, b.dataset.rdVoid ? 'VOID' : (b.dataset.rdOk ? 'VALID' : 'EDIT'))) { full.id = ''; if (view.isConnected) again(); }
  }));
  const mb = $('#rd-more', view);
  if (mb) mb.addEventListener('click', async (ev) => {
    const btn = evBtn(ev);
    const oldest = fd.readings[fd.readings.length - 1];
    busy(btn, true);
    const r = await api('meter.view', { meter_id: m.meter_id, limit: 100, before: oldest.measured_at }, { retry: true });
    busy(btn, false);
    if (!r.ok) { toast(esc(resMsg(r)), 'err'); return; }
    const cur = cachedFull(m.meter_id) || fd; // có thể vừa được nạp lại ở nền trong lúc chờ
    const seen = new Set(cur.readings.map((x) => x.reading_id));
    cur.readings = cur.readings.concat(r.data.readings.filter((x) => !seen.has(x.reading_id)));
    cur.more = r.data.more;
    Object.assign(depth, { id: m.meter_id, ms: timeMs(cur.readings[cur.readings.length - 1].measured_at) });
    if (view.isConnected && ctx.isCurrent()) again();
  });
  // Có mạng: hỏi máy chủ ở nền (kỳ gần đây, lịch sử dài hơn) rồi vẽ lại nếu vẫn đang mở đúng màn này
  if (online() && !ctx.fromServer) {
    const before = cachedFull(m.meter_id);
    meterFull(m.meter_id, sig).then((x) => {
      if (!x || !ctx.isCurrent() || !view.isConnected) return;
      if (x === before) return;
      renderMeter(view, { ...ctx, fromServer: true });
    });
  }
}

/** Sửa / hủy / dùng lại một chỉ số (cần mạng): lý do bắt buộc */
async function readingEditDialog(rd, m, mode) {
  const bound = rd.reading_kind && rd.reading_kind !== 'REGULAR';
  const body = `${mode === 'EDIT' ? `<div class="fld"><label for="re-v">${bi('ut.new_reading')} (${esc(unitOf(m))})</label><input id="re-v" class="inp num big" type="text" inputmode="decimal" autocomplete="off" data-num="dec" value="${esc(fmtNumber(rd.cumulative_value))}"><div class="amb" hidden></div></div>
      <div class="fld"><label for="re-t">${bi('ut.measured_at')}</label><input id="re-t" class="inp" type="datetime-local" value="${esc(vnLocal(timeMs(rd.measured_at)))}"${bound && (rd.event_id || rd.reading_kind !== 'SEGMENT_OPENING') ? ' disabled' : ''}></div>
      ${bound ? '' : `<label class="check"><input type="checkbox" id="re-est"${isEst(rd) ? ' checked' : ''}><span>${bi('ut.est_label')}</span></label>`}` : ''}
    ${mode === 'VOID' ? `<p>${bi('ut.void_q', { V: fmtNumber(rd.cumulative_value), T: fmtDateTime(rd.measured_at) })}</p>` : ''}
    ${mode === 'VALID' ? `<p>${bi('ut.unvoid_q', { V: fmtNumber(rd.cumulative_value), T: fmtDateTime(rd.measured_at) })}</p>` : ''}
    <div class="fld"><label for="re-r">${bi('ut.reason')} <span class="req">*</span></label><textarea id="re-r" class="inp" rows="2" maxlength="300"></textarea></div>
    <p class="form-err err"></p>`;
  const title = mode === 'VOID' ? 'ut.void_reading' : (mode === 'VALID' ? 'ut.unvoid' : 'ut.edit_reading');
  let saved = null;
  const ok = await dialog({
    title: bi(title), body, onOpen: wireForm,
    actions: [{ label: bi('btn.cancel'), value: null }, { label: bi(mode === 'VOID' ? 'ut.void_reading' : 'btn.save'), kind: mode === 'VOID' ? 'danger' : 'primary', read: (w) => w }],
    keepOpen: async (w) => {
      const reason = $('#re-r', w).value.trim();
      const err = $('.form-err', w);
      if (!reason) { err.innerHTML = bi('field.reason_required'); return false; }
      const payload = { reading_id: rd.reading_id, reason };
      if (mode === 'VOID') payload.status = 'VOID';
      if (mode === 'VALID') payload.status = 'VALID';
      if (mode === 'EDIT') {
        const n = parseNumberInput($('#re-v', w).value);
        if (n.error || n.value === null) { err.innerHTML = bi('ut.value_bad'); return false; }
        if (Number(n.value) !== Number(rd.cumulative_value)) {
          if (unconfirmedAmbiguous(w)) { err.innerHTML = bi('field.number_confirm'); return false; }
          payload.cumulative_value = n.value;
        }
        const t = $('#re-t', w);
        const at = fromVnLocal(t.value);
        if (!t.disabled && at && at.slice(0, 16) !== vnLocal(timeMs(rd.measured_at))) payload.measured_at = at;
        const es = $('#re-est', w);
        if (es && es.checked !== isEst(rd)) payload.estimated = es.checked;
        if (payload.cumulative_value === undefined && payload.measured_at === undefined && payload.estimated === undefined) { err.innerHTML = bi('ut.nothing_changed'); return false; }
      }
      const r = await writeOnline('reading.edit', payload, { expected_version: rd.record_version });
      if (r.ok) { saved = r; return true; }
      if (r.code === 'VALIDATION_ERROR') { err.textContent = (r.errors || []).map((e) => (e.message_vi ? `${e.message_vi} · ${e.message_zh || ''}` : e.code)).join(' · '); return false; }
      writeFail(r);
      return false;
    }
  });
  if (!ok || !saved) return false;
  await afterCommit();
  toast(bi(saved.data && saved.data.status === 'NEEDS_REVIEW' ? 'ut.need_review_saved' : 'form.saved'), saved.data && saved.data.status === 'NEEDS_REVIEW' ? 'err' : 'ok');
  return true;
}

/** Tem QR của một đồng hồ: QR lớn, mã, tên; in tem (Trưởng bộ phận, Quản trị) */
async function qrDialog(m, c3) {
  const { qrSvg, qrLink } = await import('../labels.js');
  const go = await dialog({
    title: bi('ut.qr'),
    body: `<div class="qr-view"><div class="qr-big">${qrSvg(qrLink(m.qr_key))}</div>
      <div class="code big">${esc(m.meter_code)}</div><div>${biName(m)}</div>
      <p class="muted small">${bi('ut.qr_hint')}</p></div>`,
    actions: [{ label: bi('btn.close'), value: false }].concat(c3 ? [{ label: `${ICON.print}<span>${bi('ut.print')}</span>`, kind: 'primary', value: true }] : [])
  });
  if (go) navigate('/meters/print?ids=' + encodeURIComponent(m.meter_id));
}

/* ======================= Thêm / sửa đồng hồ ======================= */

/** Đồng hồ m và mọi nhánh của nó (không chọn làm đồng hồ tổng: tránh vòng) */
function subtree(meters, id) {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const x of meters) if (x.parent_meter_id && out.has(x.parent_meter_id) && !out.has(x.meter_id)) { out.add(x.meter_id); grew = true; }
  }
  return out;
}

export async function renderMeterForm(view, ctx) {
  const { shell, params } = ctx;
  const add = !params.id;
  shell.setScreen({ title: add ? 'ut.meter_new' : 'ut.meter_edit', back: add ? '/meters' : '/meters/' + params.id });
  if (!(await can('meter.edit'))) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.forbidden')}</p></div>`; return; }
  const d = await meterData();
  const rec = add ? null : d.byId.get(params.id);
  if (!add && (!rec || !inMyAreas(rec.area_id))) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.not_found')}</p></div>`; return; }
  const areaBy = await mapOf('AREA');
  const areas = [...areaBy.values()].filter((a) => !a.archived_at && a.active !== false && inMyAreas(a.area_id))
    .sort((a, b) => String(a.area_code || a.name_vi).localeCompare(String(b.area_code || b.name_vi)));
  const areaOpts = areas.map((a) => [a.area_id, esc(nameText(a))]);
  // Khu vực đang ghi đã ngừng bên M&E: vẫn có trong danh sách, không thì bấm Lưu là mất khu vực (d1.51)
  if (rec && rec.area_id && !areas.some((a) => a.area_id === rec.area_id)) {
    const a = areaBy.get(rec.area_id);
    areaOpts.unshift([rec.area_id, `${esc(a ? nameText(a) : rec.area_id)} (${esc(biText('mac.inactive'))})`]);
  }
  const used = !add && (d.readsBy.get(rec.meter_id) || []).some((r) => r.status !== 'VOID');
  const st = { type: rec ? rec.utility_type : '' };
  const banned = add ? new Set() : subtree(d.meters, rec.meter_id);
  // Đồng hồ tổng ở khu vực khác không có trên máy của Trưởng bộ phận: giữ lựa chọn đang có, không để trống (d1.51)
  const hiddenParent = rec && rec.parent_meter_id && !d.byId.has(rec.parent_meter_id) ? [[rec.parent_meter_id, esc(biText('ut.parent_hidden'))]] : [];
  const parentOpts = () => hiddenParent.concat(d.meters.filter((x) => x.utility_type === st.type && !banned.has(x.meter_id) && (x.active !== false || (rec && rec.parent_meter_id === x.meter_id)))
    .map((x) => [x.meter_id, `${esc(x.meter_code)} · ${esc(nameText(x))}`]));
  const typeSeg = add
    ? fieldWrap('utility_type', 'ut.col.type', `<div class="segs" id="f-utility_type" role="radiogroup">${UTILITY_TYPES.map((t) => `<button type="button" class="seg" data-ut="${t}" aria-pressed="false">${icoOf(t)} ${bi('meter_kind.' + t)}</button>`).join('')}</div>`, { required: true, hint: bi('ut.type_fixed') })
    : `<div class="kv"><span>${bi('ut.col.type')}</span><strong>${icoOf(rec.utility_type)} ${bi('meter_kind.' + rec.utility_type)} (${esc(unitOf(rec))})</strong></div>`;
  const nowLocal = vnLocal(nowMs());
  // Ngưỡng thất thoát riêng (d1.27): đồng hồ tổng (có nhánh) hoặc đồng hồ chưa có tổng (có thể là tổng); nhánh thuần thì ẩn
  const kidsN = add ? 0 : d.meters.filter((x) => x.parent_meter_id === rec.meter_id).length;
  const ownTol = rec && rec.loss_tol_pct !== null && rec.loss_tol_pct !== undefined && rec.loss_tol_pct !== '' ? Number(rec.loss_tol_pct) : null;
  const showTol = add || kidsN > 0 || !rec.parent_meter_id || ownTol !== null;
  const tolField = (cur) => {
    const t = st.type ? tolCommon(st.type) : null;
    return fieldWrap('loss_tol_pct', 'bal.tol_field', `<input class="inp num" id="f-loss_tol_pct" name="loss_tol_pct" type="text" inputmode="decimal" autocomplete="off" data-num="dec" maxlength="5"
      value="${esc(cur !== undefined ? cur : (ownTol === null ? '' : fmtNumber(ownTol, 1)))}" placeholder="${t === null ? '' : esc(fmtNumber(t, 1))}"><div class="amb" hidden></div>`,
    { hint: bi('bal.tol_field_hint', { T: t === null ? '—' : fmtNumber(t, 1) }) });
  };
  view.innerHTML = `<form class="form-card card ut-form" novalidate>
    ${online() ? '' : `<p class="banner warn">${bi('sync.need_network')}</p>`}
    ${typeSeg}
    ${bilingualInputs('name', rec, { required: true, labelKey: 'ut.meter_name' })}
    ${textInput('meter_code', 'ut.meter_code', rec ? rec.meter_code : '', { maxlength: 32, upper: true, hint: add ? bi('ut.code_hint') : '' })}
    ${selectInput('area_id', 'rpt.area', areaOpts, rec ? rec.area_id : (areas.length === 1 ? areas[0].area_id : ''), { required: !!myAreas().length, hint: bi('ut.area_hint') })}
    <div id="parent-box">${selectInput('parent_meter_id', 'ut.parent_meter', parentOpts(), rec ? rec.parent_meter_id : '', { hint: bi('ut.parent_hint'), empty: 'ut.no_parent' })}</div>
    ${selectInput('read_freq', 'ut.read_freq', READ_FREQS.map((f) => [f, bi('freq_each.' + f)]), rec ? rec.read_freq || 'DAY' : 'DAY', { empty: null, hint: bi('ut.freq_hint') })}
    ${fieldWrap('multiplier', 'ut.multiplier', `<input class="inp num" id="f-multiplier" name="multiplier" type="text" inputmode="decimal" autocomplete="off" data-num="dec" value="${esc(fmtNumber(rec ? curMultiplier(rec, d.segsBy.get(rec.meter_id)) : 1))}"${used ? ' disabled' : ''}><div class="amb" hidden></div>`, { hint: bi(used ? 'ut.multiplier_event_hint' : 'ut.multiplier_hint') })}
    ${textInput('serial', 'ut.serial', rec ? rec.serial : '', { maxlength: 80 })}
    ${showTol ? `<div id="tol-box">${tolField()}</div>` : ''}
    ${bilingualInputs('position', rec, { required: false, labelKey: 'ut.position' })}
    ${textArea('note', 'ut.note', rec ? rec.note : '', { rows: 2 })}
    ${add ? `<fieldset class="bi-pair"><legend>${bi('ut.opening_create')}</legend>
      ${fieldWrap('opening_value', 'ut.opening_reading', `<input class="inp num" id="f-opening_value" name="opening_value" type="text" inputmode="decimal" autocomplete="off" data-num="dec" value=""><div class="amb" hidden></div>`)}
      ${fieldWrap('opening_at', 'ut.opening_at', `<input class="inp" id="f-opening_at" name="opening_at" type="datetime-local" value="${esc(nowLocal)}" max="${esc(nowLocal)}">`)}
      <div class="hint">${bi('ut.opening_hint')}</div></fieldset>` : ''}
    <p class="form-err err" role="alert"></p>
    <div class="row form-actions"><button type="submit" class="btn primary" id="mf-save"${online() ? '' : ' disabled'}>${bi('btn.save')}</button>
      ${!add ? `<button type="button" class="btn ${rec.active === false ? '' : 'danger'}" id="mf-active"${online() ? '' : ' disabled'}>${bi(rec.active === false ? 'ut.resume' : 'ut.stop')}</button>` : ''}</div>
  </form>`;
  const form = $('form', view);
  wireForm(form);
  const paintParent = () => {
    const cur = readField(form, 'parent_meter_id');
    $('#parent-box', form).innerHTML = selectInput('parent_meter_id', 'ut.parent_meter', parentOpts(), cur, { hint: bi('ut.parent_hint'), empty: 'ut.no_parent' });
  };
  $$('[data-ut]', form).forEach((b) => b.addEventListener('click', () => {
    st.type = b.dataset.ut;
    $$('[data-ut]', form).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    paintParent();
    const tb = $('#tol-box', form);
    if (tb) { tb.innerHTML = tolField($('#f-loss_tol_pct', form).value); wireForm(tb); }
  }));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!online()) { toast(bi('sync.need_network'), 'err'); return; }
    const errs = [];
    const val = (id) => readField(form, id);
    const amb = unconfirmedAmbiguous(form);
    if (amb) { toast(bi('field.number_confirm'), 'err'); amb.focus(); return; }
    if (add && !st.type) errs.push({ field: 'utility_type', key: 'field.required' });
    if (!val('name_vi') && !val('name_zh')) errs.push({ field: 'name', key: 'field.required' });
    if (myAreas().length && !val('area_id')) errs.push({ field: 'area_id', key: 'field.required' });
    const mult = $('#f-multiplier', form).disabled ? undefined : val('multiplier');
    if (mult !== undefined && (Number.isNaN(mult) || mult === null || mult <= 0)) errs.push({ field: 'multiplier', key: 'ut.value_bad' });
    const tol = $('#f-loss_tol_pct', form) ? val('loss_tol_pct') : undefined;
    if (tol !== undefined && tol !== null && (Number.isNaN(tol) || tol < 0 || tol > 50)) errs.push({ field: 'loss_tol_pct', key: 'bal.tol_bad' });
    let openV, openAt;
    if (add) {
      openV = val('opening_value');
      if (Number.isNaN(openV)) errs.push({ field: 'opening_value', key: 'ut.value_bad' });
      openAt = fromVnLocal($('#f-opening_at', form).value);
      if (openV !== null && !Number.isNaN(openV) && !openAt) errs.push({ field: 'opening_at', key: 'field.required' });
      if (openAt && timeMs(openAt) > nowMs() + 5 * 60000) errs.push({ field: 'opening_at', key: 'ut.future' });
    }
    if (errs.length) { showErrors(form, errs); return; }
    const p = { meter_id: add ? uuid() : rec.meter_id };
    const ch = (k, v, old) => { if (add || String(v ?? '') !== String(old ?? '')) p[k] = v; };
    if (add) p.utility_type = st.type;
    for (const base of ['name', 'position']) {
      const vi = val(base + '_vi'), zh = val(base + '_zh');
      if (add ? (vi || zh) : (vi !== (rec[base + '_vi'] || '') || zh !== (rec[base + '_zh'] || ''))) { p[base + '_vi'] = vi; p[base + '_zh'] = zh; }
    }
    const code = val('meter_code').toUpperCase();
    if (code && (add || code !== rec.meter_code)) p.meter_code = code;
    ch('area_id', val('area_id'), rec && rec.area_id);
    ch('parent_meter_id', val('parent_meter_id'), rec && rec.parent_meter_id);
    ch('read_freq', val('read_freq'), rec && rec.read_freq);
    ch('serial', val('serial'), rec && rec.serial);
    ch('note', val('note'), rec && rec.note);
    if (mult !== undefined && (add || Number(mult) !== curMultiplier(rec, d.segsBy.get(rec.meter_id)))) p.multiplier = mult;
    if (tol !== undefined && (add ? tol !== null : (tol === null ? ownTol !== null : Math.round(tol * 10) / 10 !== ownTol))) p.loss_tol_pct = tol === null ? '' : tol;
    if (add && openV !== null) { p.opening_value = openV; p.opening_at = openAt; }
    if (!add && Object.keys(p).length === 1) { toast(bi('ut.nothing_changed')); return; }
    const btn = $('#mf-save', form);
    busy(btn, true);
    const res = await writeOnline('meter.edit', p, { expected_version: add ? 0 : rec.record_version });
    busy(btn, false);
    if (!res.ok) {
      if (res.code === 'VALIDATION_ERROR') { showErrors(form, res.errors); return; }
      writeFail(res);
      return;
    }
    toast(add ? bi('ut.meter_added', { C: res.data.display_code || '' }) : bi('form.saved'), 'ok');
    full.id = '';
    await afterCommit();
    if (p.loss_tol_pct !== undefined || p.parent_meter_id !== undefined) fetchBalanceAlerts(); // ngưỡng / cây tổng – nhánh đổi: báo Chờ xử lý tính lại
    navigate('/meters/' + encodeURIComponent(p.meter_id), { replace: true });
  });
  const ab = $('#mf-active', form);
  if (ab) ab.addEventListener('click', async () => {
    const stop = rec.active !== false;
    const reason = await dialog({
      title: bi(stop ? 'ut.stop' : 'ut.resume'),
      body: `<p>${bi(stop ? 'ut.stop_q' : 'ut.resume_q', { C: rec.meter_code })}</p><label for="st-r">${bi('ut.reason')}${stop ? ' <span class="req">*</span>' : ''}</label><textarea id="st-r" class="inp" rows="2" maxlength="300"></textarea>`,
      actions: [{ label: bi('btn.cancel'), value: null }, { label: bi(stop ? 'ut.stop' : 'ut.resume'), kind: stop ? 'danger' : 'primary', read: (w) => $('#st-r', w).value.trim() }]
    });
    if (reason === null) return;
    if (stop && !reason) { toast(bi('field.reason_required'), 'err'); return; }
    busy(ab, true);
    const res = await writeOnline('meter.edit', { meter_id: rec.meter_id, active: !stop, reason }, { expected_version: rec.record_version });
    busy(ab, false);
    if (!res.ok) { writeFail(res); return; }
    toast(bi('form.saved'), 'ok');
    await afterCommit();
    navigate('/meters/' + encodeURIComponent(rec.meter_id), { replace: true });
  });
}

/* ======================= Nhập chỉ số ======================= */

const DRAFT_HOURS = 12;

export async function renderReading(view, ctx) {
  const { shell, params } = ctx;
  shell.setScreen({ title: 'ut.read', back: '/meters/' + params.id });
  const d = await meterData();
  const m = d.byId.get(params.id);
  if (!m || !inMyAreas(m.area_id)) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.not_found')}</p><a class="btn small" href="#/meters">${bi('ut.meters')}</a></div>`; return; }
  if (!(await can('reading.create'))) { navigate('/meters/' + encodeURIComponent(m.meter_id), { replace: true }); return; }
  if (m.active === false) { view.innerHTML = `<div class="card"><p class="banner warn">${bi('ut.inactive_banner')}</p><a class="btn small" href="#/meters/${encodeURIComponent(m.meter_id)}">${bi('ut.meter')}</a></div>`; return; }
  const area = (await mapOf('AREA')).get(m.area_id);
  const segs = d.segsBy.get(m.meter_id) || [];
  const reads = d.readsBy.get(m.meter_id) || [];
  const unit = unitOf(m);
  const due = readingDue(m, reads);
  const draftKey = 'read:' + m.meter_id;
  const dr = await loadFormDraft(draftKey);
  const draft = dr && dr.saved && Date.now() - dr.saved < DRAFT_HOURS * 3600000 ? dr : null;
  const v = { at: draft && draft.at_touched ? draft.at : vnLocal(nowMs()), at_touched: !!(draft && draft.at_touched), value: draft ? draft.value || '' : '', note: draft ? draft.note || '' : '', photos: draft ? draft.photos || [] : [], est: !!(draft && draft.est) };
  view.innerHTML = `<div class="ut-read-root"><form class="ut-read" novalidate>
    <section class="card ut-head"><div class="mc-main">${icoOf(m.utility_type)}<div class="mc-text">
      <div class="mc-top"><span class="code big">${esc(m.meter_code)}</span>${dueBadge(m, due)}</div>
      <div class="rec-name">${biName(m)}</div><div class="muted small">${metaLine(m, area)}</div></div></div>
      ${dueHint(m, due) ? `<p class="small ut-hint">${dueHint(m, due)}</p>` : ''}</section>
    <section class="card form-card">
      <div class="kv ut-prev"><span>${bi('ut.prev_reading')}</span><strong id="ut-prev-v">—</strong></div>
      <div class="fld ut-val" data-field="cumulative_value"><label for="f-value">${bi('ut.new_reading')} <span class="req">*</span></label>
        <div class="ut-val-row"><input class="inp num big" id="f-value" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" data-num="dec" value="${esc(v.value)}" placeholder="0"><span class="ut-unit">${esc(unit)}</span></div>
        <div class="amb" hidden></div><div class="ferr" role="alert"></div></div>
      <div class="kv" id="ut-mult" hidden><span>${bi('ut.multiplier')}</span><strong></strong></div>
      <div class="kv ut-use"><span>${bi('ut.use_temp')}</span><strong id="ut-use">—</strong></div>
      <p class="banner warn" id="ut-dec" hidden></p>
      <p class="banner info" id="ut-base" hidden>${bi('ut.new_baseline_note')}</p>
      <div class="fld" data-field="measured_at"><label for="f-at">${bi('ut.measured_at')} <span class="req">*</span></label>
        <input class="inp" type="datetime-local" id="f-at" value="${esc(v.at)}" max="${esc(vnLocal(nowMs() + 5 * 60000))}"><div class="hint">${bi('ut.at_hint')}</div><div class="ferr" role="alert"></div></div>
      <div class="fld ut-est" data-field="estimated"><label class="check"><input type="checkbox" id="f-est"${v.est ? ' checked' : ''}><span>${bi('ut.est_label')}</span></label>
        <div class="hint" id="ut-est-hint"${v.est ? '' : ' hidden'}>${bi('ut.est_hint')}</div>
        <div class="ut-est-sug" id="ut-est-sug" hidden></div><div class="ferr" role="alert"></div></div>
      <section class="ut-photos"><div class="photos" id="ut-photos"></div>
        <label class="btn small file" id="ut-photo-btn">${ICON.camera}<span>${bi('ut.take_photo')}</span><input type="file" accept="image/*" capture="environment" id="ut-photo" hidden></label>
        <span class="muted small">${bi('ut.photo_optional')}</span></section>
      <div class="fld" data-field="note"><label for="f-note">${bi('ut.note')}</label>
        <textarea class="inp" id="f-note" rows="2" maxlength="200" placeholder="${esc(biText('ut.note_ph'))}">${esc(v.note)}</textarea></div>
      ${online() ? '' : `<p class="banner info">${bi('ut.offline_reading')}</p>`}
      <p class="form-err err" role="alert"></p>
      <button type="submit" class="btn primary block" id="ut-save">${bi('ut.save_reading')}</button>
      ${online() ? `<div class="muted small center">${bi('chk.offline_ok')}</div>` : ''}
    </section></form></div>`;
  const form = $('form', view);
  wireForm(form);
  let tm = null;
  const saveDraft = () => { clearTimeout(tm); tm = setTimeout(() => saveFormDraft(draftKey, { ...v, saved: Date.now() }), 300); };
  const atMs = () => timeMs(fromVnLocal(v.at));
  /**
   * Số liền trước, liền sau dùng để so với số `value` đọc lúc t. Số ước lượng trái với số đọc thật này thì máy chủ dùng số thật, số ước
   * lượng thành "Cần xem lại" (d1.51) → bỏ qua số ước lượng đó, `over` = true.
   */
  const around = (t, value) => {
    const pick = (list) => ({ prev: lastValidBefore(list, segs, t), next: firstValidAfter(list, segs, t) });
    const x = pick(reads);
    if (v.est || value === null) return { ...x, over: false };
    const y = pick(reads.filter((r) => !isEst(r) || (timeMs(r.measured_at) < t ? Number(r.cumulative_value) <= value : Number(r.cumulative_value) >= value)));
    return { ...y, over: y.prev !== x.prev || y.next !== x.next };
  };
  /** Số trước, tiêu thụ tạm, cảnh báo — chỉ đổi chữ, không vẽ lại ô đang gõ (iPhone giữ bàn phím số) */
  const paint = () => {
    const t = atMs() ?? nowMs();
    const n = parseNumberInput(v.value);
    const { prev, next, over } = around(t, n.error ? null : n.value);
    const mult = multiplierAt(m, segs, t);
    $('#ut-mult', form).hidden = mult === 1;
    $('#ut-mult strong', form).textContent = '× ' + fmtNumber(mult);
    // Số ước lượng (d1.36): gợi ý chia đều theo giờ giữa số trước và số sau (người dùng tự quyết số cuối cùng)
    const sug = $('#ut-est-sug', form);
    $('#ut-est-hint', form).hidden = !v.est;
    const pt = prev ? timeMs(prev.measured_at) : null, nt = next ? timeMs(next.measured_at) : null;
    if (v.est && v.at_touched && prev && next && nt > pt) {
      // Làm tròn theo số lẻ của số trước / số sau (nước 10,2 → 10,4: gợi ý 10,3, không phải 10 — d1.51)
      const a = Number(prev.cumulative_value), b = Number(next.cumulative_value);
      const frac = Math.max(...[a, b].map((x) => (String(x).split('.')[1] || '').length));
      const g = Math.min(Math.max(a, b), Math.max(Math.min(a, b), Number((a + (b - a) * (t - pt) / (nt - pt)).toFixed(Math.min(3, frac)))));
      sug.hidden = false;
      sug.innerHTML = `<span>${bi('ut.est_suggest', { V: esc(fmtNumber(g) + ' ' + unit) })}</span> <button type="button" class="btn tiny" id="ut-est-use" data-v="${g}">${bi('ut.est_use')}</button>`;
    } else { sug.hidden = true; sug.innerHTML = ''; }
    $('#ut-base', form).hidden = !(segs.length && t < timeMs(segs[0].start_at) && baselineOf(reads, segs));
    $('#ut-prev-v', form).innerHTML = prev ? `${qty(prev.cumulative_value, unit)} <span class="muted small">${esc(fmtDateTime(prev.measured_at))}</span>${prev._local ? ` <span class="badge t-navy">${bi('ut.local')}</span>` : ''}` : `<span class="muted">${bi('ut.first_note')}</span>`;
    const dec = $('#ut-dec', form), useEl = $('#ut-use', form);
    dec.hidden = true;
    if (over) { dec.hidden = false; dec.innerHTML = bi('ut.est_overruled'); }
    if (n.error || n.value === null) { useEl.textContent = '—'; return; }
    if (next && n.value > Number(next.cumulative_value)) { dec.hidden = false; dec.innerHTML = bi('ut.above_next', { V: fmtNumber(next.cumulative_value), T: fmtDateTime(next.measured_at) }); }
    if (!prev) { useEl.innerHTML = `<span class="muted">${bi('ut.first_note')}</span>`; return; }
    const u = useOf(prev.cumulative_value, n.value, mult);
    if (u < 0) { dec.hidden = false; dec.innerHTML = bi('ut.decreased_warn'); useEl.textContent = '—'; return; }
    useEl.innerHTML = qty(u, unit);
  };
  const paintPhotos = () => {
    const box = $('#ut-photos', form);
    box.innerHTML = v.photos.map((ph, i) => `<figure class="photo"><img src="data:image/jpeg;base64,${ph.thumb_b64 || ph.b64}" alt="${esc(biText('ut.photo'))} ${i + 1}">
      <figcaption><button type="button" class="btn tiny" data-rm="${i}" aria-label="${esc(biText('btn.delete'))}">${ICON.trash}</button></figcaption></figure>`).join('');
    $('#ut-photo-btn', form).hidden = v.photos.length >= MAX_READ_PHOTOS;
  };
  paint(); paintPhotos();
  // iPhone bàn phím số không có nút Xong: tính tiêu thụ ngay khi gõ
  $('#f-value', form).addEventListener('input', (e) => { v.value = e.target.value; paint(); saveDraft(); });
  $('#f-at', form).addEventListener('change', (e) => {
    v.at = e.target.value; v.at_touched = true;
    // Đã chọn ngày giờ: bỏ lời nhắc cũ của ô (vd "Số ước lượng: chọn ngày giờ…")
    const fl = $('[data-field="measured_at"]', form);
    fl.classList.remove('bad'); $('.ferr', fl).textContent = '';
    paint(); saveDraft();
  });
  $('#f-note', form).addEventListener('input', (e) => { v.note = e.target.value; saveDraft(); });
  $('#f-est', form).addEventListener('change', (e) => { v.est = e.target.checked; paint(); saveDraft(); });
  $('#ut-est-sug', form).addEventListener('click', (e) => {
    const b = e.target.closest('#ut-est-use');
    if (!b) return;
    $('#f-value', form).value = String(b.dataset.v);
    $('#f-value', form).dataset.confirmed = '1'; // số app tự tính (vd 12.345 m³): không hỏi lại dấu phân cách
    v.value = String(b.dataset.v);
    paint(); saveDraft();
  });
  $('#ut-photos', form).addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    v.photos.splice(Number(b.dataset.rm), 1);
    saveDraft(); paintPhotos();
  });
  $('#ut-photo', form).addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f || v.photos.length >= MAX_READ_PHOTOS) return;
    try {
      const ph = await processPhoto(f);
      v.photos.push({ id: uuid(), b64: await blobToB64(ph.main), thumb_b64: await blobToB64(ph.thumb) });
      saveDraft(); paintPhotos();
    } catch (err) { toast(bi('chk.photo_fail'), 'err'); }
  });
  let sending = false; // bấm Lưu hai lần liền nhau: chỉ ghi một số (d1.51)
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (sending) return;
    sending = true;
    try { await submit(); } finally { sending = false; }
  });
  const submit = async () => {
    const btn = $('#ut-save', form);
    // Số ước lượng phải chọn ngày giờ của ngày nghỉ (không lấy lúc bấm Lưu)
    const errs = [];
    if (v.est && !v.at_touched) errs.push({ field: 'measured_at', key: 'ut.est_need_time' });
    // Không chỉnh giờ đọc: lấy đúng lúc bấm Lưu
    if (!v.at_touched) { v.at = vnLocal(nowMs()); $('#f-at', form).value = v.at; }
    const n = parseNumberInput(v.value);
    const at = fromVnLocal(v.at);
    const t = timeMs(at);
    const amb = unconfirmedAmbiguous(form);
    if (n.error || n.value === null) errs.push({ field: 'cumulative_value', key: n.error ? 'ut.value_bad' : 'field.required' });
    else if (amb) errs.push({ field: 'cumulative_value', key: 'field.number_confirm' });
    // Tháng đã chốt (d1.22): chỉ số thuộc / trước tháng đã chốt không ghi được (máy chủ cũng từ chối — chặn trước để không kẹt hàng chờ)
    const lk = t === null ? null : await meterLockAt(at, m.area_id, m.meter_id);
    if (t === null) errs.push({ field: 'measured_at', key: 'field.required' });
    else if (t > nowMs() + 5 * 60000) errs.push({ field: 'measured_at', key: 'ut.future' });
    else if (lk) errs.push({ field: 'measured_at', key: 'lock.reading_locked', vars: { M: lk.ym.slice(5, 7) + '/' + lk.ym.slice(0, 4) } });
    else {
      const live = reads.filter((r) => r.status !== 'VOID');
      const seg = segs.length ? segmentAt(segs, t) : null;
      if (live.some((r) => timeMs(r.measured_at) === t && (!seg || !r.meter_segment_id || r.meter_segment_id === seg.segment_id))) errs.push({ field: 'measured_at', key: 'ut.duplicate_time' });
      else if (live.length && segs.length && !seg) {
        // Sớm hơn mốc gốc (chép sổ giấy cũ): thành mốc gốc mới nếu không lớn hơn mốc gốc cũ; giai đoạn do sự kiện: không ghi được
        const b = t < timeMs(segs[0].start_at) ? baselineOf(reads, segs) : null;
        if (!b) errs.push({ field: 'measured_at', key: 'ut.before_start' });
        else if (n.value !== null && !n.error && n.value > Number(b.cumulative_value)) errs.push({ field: 'cumulative_value', key: 'ut.above_baseline', vars: { V: fmtNumber(b.cumulative_value) } });
      }
    }
    if (errs.length) { showErrors(form, errs); return; }
    busy(btn, true);
    try {
      const p = { reading_id: uuid(), meter_id: m.meter_id, measured_at: at, cumulative_value: n.value, ...oneLang('note', v.note) };
      if (v.est) p.estimated = true;
      const op = await enqueue('reading.create', p, { entity_type: 'METER_READING', entity_id: p.reading_id });
      for (const ph of v.photos) {
        await enqueue('doc.upload', { document_id: ph.id || uuid(), entity_type: 'READING', entity_id: p.reading_id, kind: 'PHOTO_METER', mime_type: 'image/jpeg', content_b64: ph.b64, thumb_b64: ph.thumb_b64 },
          { entity_type: 'DOCUMENT', entity_id: ph.id, parent_id: p.reading_id });
      }
      clearTimeout(tm);
      await clearFormDraft(draftKey);
      const { prev } = around(t, n.value);
      const u = prev ? useOf(prev.cumulative_value, n.value, multiplierAt(m, segs, t)) : null;
      toast(v.est ? bi('ut.est_saved') : (u !== null && u >= 0 ? bi('ut.saved_use', { V: fmtNumber(u) + ' ' + unit }) : bi('ut.saved')), 'ok');
      await updateSyncStatus();
      back('/meters/' + encodeURIComponent(m.meter_id));
      if (navigator.onLine) {
        syncNow({ quiet: true }).then(async (r) => {
          refreshAfterSend(r);
          const done = (await recentDone()).find((o) => o.operation_id === op.operation_id);
          if (done && done.result && done.result.status === 'NEEDS_REVIEW') toast(bi('ut.need_review_saved'), 'err');
        });
      }
    } catch (err) {
      busy(btn, false);
      toast(esc(err && err.message), 'err');
    }
  };
}

/* ======================= In tem QR ======================= */

export async function renderLabels(view, { shell, query }) {
  const ids = String(query.ids || '').split(',').filter(Boolean);
  shell.setScreen({ title: 'ut.labels', back: ids.length === 1 ? '/meters/' + ids[0] : '/meters' });
  if (!(await can('meter.edit'))) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.forbidden')}</p></div>`; return; }
  const d = await meterData();
  const areas = await mapOf('AREA');
  const items = ids.map((id) => d.byId.get(id)).filter((m) => m && m.qr_key && inMyAreas(m.area_id)).map((m) => {
    const a = areas.get(m.area_id);
    const t = [biText('meter_kind.' + m.utility_type).split(' · ')[0], biText('meter_kind.' + m.utility_type).split(' · ')[1] || ''];
    return { code: m.meter_code, qr_key: m.qr_key, type_vi: t[0], type_zh: t[1], name_vi: m.name_vi, name_zh: m.name_zh, area: a ? a.area_code || nameText(a) : '' };
  });
  if (!items.length) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.not_found')}</p></div>`; return; }
  const b = await boot();
  const { labelSheetHtml } = await import('../labels.js');
  const { ls } = await import('../core.js');
  const size = ls.get('label_size') === 'LARGE' ? 'LARGE' : 'SMALL';
  view.innerHTML = `<div class="no-print card print-tools">
      ${b.env === 'THU' ? `<p class="banner warn">${bi('ut.test_env_label')}</p>` : ''}
      <div class="row">
        <label class="check"><input type="radio" name="lbsize" value="SMALL" ${size === 'SMALL' ? 'checked' : ''}><span>${bi('ut.label_small')}</span></label>
        <label class="check"><input type="radio" name="lbsize" value="LARGE" ${size === 'LARGE' ? 'checked' : ''}><span>${bi('ut.label_large')}</span></label>
      </div>
      <div class="row"><label class="inline">${bi('ut.label_offset')} <input type="number" id="lb-off" value="${esc(ls.get('label_offset') || '0')}" step="0.5" class="tiny-input"></label>
        <button type="button" class="btn primary" id="lb-print">${ICON.print}<span>${bi('ut.print')}</span></button></div>
      <p class="muted small">${bi('ut.print_hint')} · ${bi('ut.count', { N: items.length })}</p>
    </div>
    <div id="lb-sheets" class="labels-screen"></div>`;
  const paint = () => {
    const s = view.querySelector('input[name=lbsize]:checked').value;
    ls.set('label_size', s);
    $('#lb-sheets', view).innerHTML = labelSheetHtml(items, s);
  };
  const off = () => { const x = Number($('#lb-off', view).value) || 0; ls.set('label_offset', String(x)); document.documentElement.style.setProperty('--label-offset', x + 'mm'); };
  $$('input[name=lbsize]', view).forEach((r) => r.addEventListener('change', paint));
  $('#lb-off', view).addEventListener('change', off);
  $('#lb-print', view).addEventListener('click', () => {
    if (window.navigator.standalone === true) { toast(bi('ut.print_standalone')); return; }
    window.print();
  });
  off(); paint();
}
