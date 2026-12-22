// Điện nước Phiên 3 (d1.9): Excel đồng hồ + chỉ số (Trưởng bộ phận, Quản trị; cần mạng).
//  - Tải mẫu: sheet huong_dan, meters (đồng hồ hiện có của khu vực mình — sửa rồi nhập lại; thêm dòng mới để thêm đồng hồ), readings (trống —
//    chép chỉ số từ sổ giấy cũ), areas (mã khu vực), _meta. Xuất rồi nhập lại nguyên tệp = không đổi gì.
//  - Nhập: đọc tệp trên máy, chuẩn hóa ô (ngày giờ → giờ Việt Nam, số, Có/Không, Điện/Nước, tần suất), xem trước (meter.importCheck: thêm /
//    sửa / không đổi / lỗi theo dòng) rồi ghi một lượt có PIN (meter.import). Còn lỗi thì không ghi gì. Chỉ số ghi theo lúc đọc dù tệp đảo
//    thứ tự; sổ giấy chỉ ghi ngày thì điền "giờ đọc" chung.
import { bi, biText, esc, api, fmtNumber, fmtDateTime, badge, L, resMsg, BUILD_VERSION } from '../core.js';
import { ICON, toast, dialog, $ } from '../ui.js';
import { can, mapOf, inMyAreas } from '../data.js';
import { app, afterCommit } from '../app.js';
import { writeWithPin, writeFail, busy } from '../form.js';
import { shareFileNow } from '../media.js';
import { loadXlsx, buildSheet, aoaSheet, workbookFile, readImportFile } from '../xlsx.js';
import { meterData, curMultiplier, vnLocal } from '../meters.js';

const online = () => navigator.onLine && !app.offline;
export const METER_FIELDS = ['meter_id', 'meter_code', 'name_vi', 'name_zh', 'utility_type', 'area_code', 'parent_meter_code', 'read_freq',
  'multiplier', 'serial', 'position_vi', 'position_zh', 'note', 'opening_value', 'opening_at', 'active', 'loss_tol_pct', 'record_version'];
const METER_TYPES = ['code', 'code', 'text', 'text', 'code', 'code', 'code', 'code', 'num', 'code', 'text', 'text', 'text', 'num', 'text', 'bool', 'num', 'num'];
export const READING_FIELDS = ['meter_code', 'measured_at', 'cumulative_value', 'note_vi', 'note_zh', 'estimated'];
const READING_TYPES = ['code', 'text', 'num', 'text', 'text', 'bool'];
const MAX_SHOW = 200;
const pair = (k) => L[k] || [k, k];

/* ---------------- Chuẩn hóa ô ---------------- */

const low = (v) => String(v ?? '').trim().toLowerCase().normalize('NFC');
const TYPE_ALIAS = { 'điện': 'ELECTRICITY', dien: 'ELECTRICITY', electricity: 'ELECTRICITY', '电': 'ELECTRICITY', '电表': 'ELECTRICITY', 'nước': 'WATER', nuoc: 'WATER', water: 'WATER', '水': 'WATER', '水表': 'WATER' };
const FREQ_ALIAS = {
  ca: 'SHIFT', 'mỗi ca': 'SHIFT', 'theo ca': 'SHIFT', shift: 'SHIFT', '每班': 'SHIFT', '班': 'SHIFT',
  'ngày': 'DAY', 'mỗi ngày': 'DAY', day: 'DAY', '每天': 'DAY', '每日': 'DAY', '日': 'DAY',
  'tuần': 'WEEK', 'mỗi tuần': 'WEEK', week: 'WEEK', '每周': 'WEEK', '周': 'WEEK',
  'tháng': 'MONTH', 'mỗi tháng': 'MONTH', month: 'MONTH', '每月': 'MONTH', '月': 'MONTH'
};
const YES = new Set(['true', 'có', 'co', '1', 'yes', 'x', 'đang dùng', 'dang dung', '是', '使用中']);
const NO = new Set(['false', 'không', 'khong', '0', 'no', 'ngừng', 'ngung', 'ngừng dùng', '否', '停用']);
const pad2 = (n) => String(n).padStart(2, '0');

/** Số: ô số giữ nguyên; chữ "1234,5" → 1234.5; "1.234" (không rõ nghìn hay thập phân) → gửi nguyên để máy chủ báo sai */
export function numCell(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (typeof v === 'number') return v;
  const t = String(v).trim().replace(/[\s  ]/g, '');
  if (!t) return '';
  if (/^\d+([.,]\d+)?$/.test(t) && !/^[1-9]\d{0,2}[.,]\d{3}$/.test(t)) return Number(t.replace(',', '.'));
  return String(v);
}

/**
 * Lúc đọc → "YYYY-MM-DDTHH:MM:00+07:00" (giờ Việt Nam). Nhận ô ngày giờ Excel ("YYYY-MM-DD HH:MM"), chữ "dd/mm/yyyy HH:MM",
 * "yyyy-mm-dd HH:MM", ISO có múi giờ, số ngày Excel. Chỉ có ngày: dùng giờ chung hm, không có thì trả "YYYY-MM-DD" (máy chủ báo thiếu giờ).
 */
export function timeCell(v, hm = '') {
  if (v === '' || v === null || v === undefined) return '';
  let y, mo, d, h = null, mi = null;
  if (typeof v === 'number' && isFinite(v) && v > 0) {
    const tot = Math.round(v * 1440);
    const day = Math.floor(tot / 1440);
    const dt = new Date(Date.UTC(1899, 11, 30) + day * 86400000);
    y = dt.getUTCFullYear(); mo = dt.getUTCMonth() + 1; d = dt.getUTCDate();
    if (tot % 1440) { h = Math.floor((tot % 1440) / 60); mi = tot % 60; }
  } else {
    const s = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(s)) return s;
    let x = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2})[:h](\d{2})(?::\d{2})?)?$/.exec(s);
    if (x) { y = +x[1]; mo = +x[2]; d = +x[3]; if (x[4] !== undefined) { h = +x[4]; mi = +x[5]; } }
    else {
      x = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s+(\d{1,2})[:h](\d{2})(?::\d{2})?)?$/.exec(s);
      if (!x) return s;
      d = +x[1]; mo = +x[2]; y = +x[3];
      if (x[4] !== undefined) { h = +x[4]; mi = +x[5]; }
    }
  }
  const chk = new Date(Date.UTC(y, mo - 1, d));
  if (chk.getUTCMonth() !== mo - 1 || chk.getUTCDate() !== d || (h !== null && (h > 23 || mi > 59))) return String(v);
  const day = `${y}-${pad2(mo)}-${pad2(d)}`;
  if (h === null) {
    if (!/^\d{2}:\d{2}$/.test(hm)) return day;
    return `${day}T${hm}:00+07:00`;
  }
  return `${day}T${pad2(h)}:${pad2(mi)}:00+07:00`;
}

function boolCell(v) {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return v;
  const t = low(v);
  if (YES.has(t)) return true;
  if (NO.has(t)) return false;
  return String(v);
}

/** Dòng đọc từ tệp → payload gửi máy chủ (chỉ cột có trong tệp) */
export function toPayload(file, rows, hm) {
  const meters = [], readings = [];
  for (const r of rows) {
    const v = r.values;
    if (r.sheet === 'meters') {
      const o = { row: r.row_number };
      for (const k of METER_FIELDS) {
        if (!(k in v)) continue;
        let x = v[k];
        if (k === 'utility_type') x = TYPE_ALIAS[low(x)] || String(x ?? '').trim().toUpperCase();
        else if (k === 'read_freq') x = FREQ_ALIAS[low(x)] || String(x ?? '').trim().toUpperCase();
        else if (k === 'multiplier' || k === 'opening_value' || k === 'record_version' || k === 'loss_tol_pct') x = numCell(x);
        else if (k === 'opening_at') x = timeCell(x, hm);
        else if (k === 'active') x = boolCell(x);
        else x = typeof x === 'string' ? x.trim() : (x === '' || x === null || x === undefined ? '' : String(x));
        o[k] = x;
      }
      meters.push(o);
    } else if (r.sheet === 'readings') {
      readings.push({
        row: r.row_number, meter_code: String(v.meter_code ?? '').trim(), measured_at: timeCell(v.measured_at, hm), cumulative_value: numCell(v.cumulative_value),
        note_vi: String(v.note_vi ?? '').trim(), note_zh: String(v.note_zh ?? '').trim(),
        // d1.36: cột Ước lượng (Có = số ước lượng cho ngày nghỉ không đọc đồng hồ); tệp cũ không có cột = số đọc thật
        ...('estimated' in v ? { estimated: boolCell(v.estimated) } : {})
      });
    }
  }
  return { file_name: String(file.name || '').slice(0, 120), meters, readings };
}

/* ---------------- Mẫu / xuất ---------------- */

async function buildTemplate(withMeters) {
  const X = await loadXlsx();
  const d = await meterData();
  const areas = [...(await mapOf('AREA')).values()].filter((a) => !a.archived_at && a.active !== false && inMyAreas(a.area_id))
    .sort((a, b) => String(a.area_code || '').localeCompare(String(b.area_code || '')));
  const areaMap = await mapOf('AREA');
  const mine = withMeters ? d.meters.filter((m) => inMyAreas(m.area_id)) : [];
  const wb = X.utils.book_new();
  const guide = ['ut.x.g1', 'ut.x.g2', 'ut.x.g3', 'ut.x.g4', 'ut.x.g5', 'ut.x.g6', 'ut.x.g7', 'ut.x.g9', 'ut.x.g8'].map((k) => [pair(k)[0], pair(k)[1]]);
  X.utils.book_append_sheet(wb, aoaSheet(X, [[pair('ut.x.title')[0], pair('ut.x.title')[1]], [], ...guide]), 'huong_dan');
  const mrows = mine.map((m) => {
    const p = m.parent_meter_id ? d.byId.get(m.parent_meter_id) : null;
    const a = areaMap.get(m.area_id);
    return [m.meter_id, m.meter_code, m.name_vi || '', m.name_zh || '', m.utility_type, a ? a.area_code || '' : '', p ? p.meter_code : '', m.read_freq || 'DAY',
      curMultiplier(m, d.segsBy.get(m.meter_id)), m.serial || '', m.position_vi || '', m.position_zh || '', m.note || '', '', '', m.active !== false,
      m.loss_tol_pct === null || m.loss_tol_pct === undefined ? '' : m.loss_tol_pct, Number(m.record_version) || 1];
  });
  X.utils.book_append_sheet(wb, buildSheet(X, METER_FIELDS, METER_FIELDS.map((k) => pair('ut.x.' + k)), METER_TYPES, mrows, { textRows: mrows.length + 50 }), 'meters');
  X.utils.book_append_sheet(wb, buildSheet(X, READING_FIELDS, READING_FIELDS.map((k) => pair('ut.x.r_' + k)), READING_TYPES, [], { textRows: 300 }), 'readings');
  X.utils.book_append_sheet(wb, aoaSheet(X, [['area_code', pair('ut.x.area_name')[0], pair('ut.x.area_name')[1]], ...areas.map((a) => [a.area_code || '', a.name_vi || '', a.name_zh || ''])]), 'areas');
  X.utils.book_append_sheet(wb, aoaSheet(X, [['template', 'cs_meters'], ['version', BUILD_VERSION], ['exported_at', vnLocal(Date.now()).replace('T', ' ')]]), '_meta');
  const stamp = vnLocal(Date.now()).slice(0, 10).replace(/-/g, '');
  return workbookFile(X, wb, `dong-ho_${withMeters ? 'xuat' : 'mau'}_${stamp}.xlsx`);
}

function offerFile(file) {
  dialog({
    title: bi('ut.x.ready'),
    body: `<p class="muted small">${esc(file.name)}</p><button type="button" class="btn primary block" id="of-open">${ICON.download}<span>${bi('rp.open_file')}</span></button>`,
    actions: [{ label: bi('btn.close'), value: true }],
    onOpen: (w) => $('#of-open', w).addEventListener('click', () => { shareFileNow(file).catch(() => {}); })
  });
}

/* ---------------- Màn ---------------- */

const st = { file: null, payload: null, check: null, hm: '', checkedHm: '' };
const errMsg = (e) => (e.message_vi ? `${e.message_vi} · ${e.message_zh || ''}` : e.code);
const SHEET_LBL = { meters: 'ut.x.sheet_meters', readings: 'ut.x.sheet_readings' };

function previewHtml(c) {
  const k = c.counts;
  const tile = (key, n, cls = '') => `<div class="tile-sum${cls ? ' ' + cls : ''}"><strong>${fmtNumber(n)}</strong><span>${bi(key)}</span></div>`;
  const mChanged = c.meters.filter((x) => x.action !== 'SAME');
  const rShown = c.readings.filter((x) => x.action !== 'SAME');
  const ok = !k.errors && (k.meters_add + k.meters_update + k.readings_add) > 0;
  return `<section class="card"><div class="card-head"><h2>${bi('ut.x.preview')}</h2><span class="muted small">${esc(c.file_name || '')}</span></div>
    <div class="tiles-sum">
      ${tile('ut.x.m_add', k.meters_add)}${tile('ut.x.m_update', k.meters_update)}${tile('ut.x.m_same', k.meters_same)}
      ${tile('ut.x.r_add', k.readings_add)}${tile('ut.x.r_same', k.readings_same)}
      ${k.readings_review ? tile('ut.x.r_review', k.readings_review, 'warn') : ''}${k.baseline_moved ? tile('ut.x.r_baseline', k.baseline_moved) : ''}
      ${tile('ut.x.errors', k.errors, k.errors ? 'bad' : '')}
    </div>
    ${k.errors ? `<p class="banner warn">${bi('ut.x.has_errors')}</p>
      <div class="table-wrap"><table class="tbl x-errors"><thead><tr><th>${bi('ut.x.sheet')}</th><th>${bi('ut.x.row')}</th><th>${bi('ut.x.column')}</th><th>${bi('ut.x.problem')}</th></tr></thead>
      <tbody>${c.errors.map((e) => `<tr><td>${bi(SHEET_LBL[e.sheet] || 'ut.x.sheet_meters')}</td><td class="num">${esc(String(e.row ?? ''))}</td><td class="code">${esc(e.field || '')}</td><td>${esc(errMsg(e))}</td></tr>`).join('')}</tbody></table></div>
      ${c.errors_total > c.errors.length ? `<p class="muted small">${bi('ut.x.more_errors', { N: c.errors_total - c.errors.length })}</p>` : ''}` : ''}
    ${mChanged.length ? `<h3>${bi('ut.x.sheet_meters')}</h3><div class="table-wrap"><table class="tbl"><thead><tr><th>${bi('ut.x.row')}</th><th>${bi('ut.col.code')}</th><th>${bi('ut.col.meter')}</th><th></th><th>${bi('ut.x.changes')}</th></tr></thead>
      <tbody>${mChanged.slice(0, MAX_SHOW).map((x) => `<tr><td class="num">${x.row}</td><td class="code">${esc(x.meter_code || '—')}</td><td>${esc(x.name || '')}</td>
        <td>${badge('ut.x.act_' + x.action)}</td><td class="small">${(x.changes || []).map((f) => esc(f)).join(', ')}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${rShown.length ? `<h3>${bi('ut.x.sheet_readings')}</h3><div class="table-wrap"><table class="tbl"><thead><tr><th>${bi('ut.x.row')}</th><th>${bi('ut.col.code')}</th><th>${bi('ut.measured_at')}</th><th class="num">${bi('ut.bulk.value')}</th><th></th></tr></thead>
      <tbody>${rShown.slice(0, MAX_SHOW).map((x) => `<tr><td class="num">${x.row}</td><td class="code">${esc(x.meter_code || '')}</td><td>${x.measured_at ? esc(fmtDateTime(x.measured_at)) : '—'}</td>
        <td class="num">${x.value === null || x.value === undefined ? '—' : fmtNumber(x.value)}</td>
        <td>${badge('ut.x.act_' + x.action)}${x.status === 'NEEDS_REVIEW' ? ' ' + badge('reading_status.NEEDS_REVIEW') : ''}${x.baseline_moved ? ` <span class="badge t-grey">${bi('ut.x.new_baseline')}</span>` : (x.kind === 'SEGMENT_OPENING' ? ` <span class="badge t-grey">${bi('reading_kind.SEGMENT_OPENING')}</span>` : '')}${x.estimated ? ` <span class="badge t-amber">≈ ${bi('ut.est_badge')}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>
      ${rShown.length > MAX_SHOW ? `<p class="muted small">${bi('ut.x.more_rows', { N: rShown.length - MAX_SHOW })}</p>` : ''}` : ''}
    ${!k.errors && !ok ? `<p class="banner info">${bi('ut.x.nothing')}</p>` : ''}
    <div class="row form-actions"><button type="button" class="btn primary" id="x-commit"${ok && online() ? '' : ' disabled'}>${bi('ut.x.commit')}</button>
      <button type="button" class="btn" id="x-recheck">${ICON.refresh}<span>${bi('ut.x.recheck')}</span></button></div>
  </section>`;
}

export async function renderMeterExcel(view, ctx) {
  const { shell } = ctx;
  shell.setScreen({ title: 'ut.x.title', back: '/meters' });
  if (!(await can('meter.importCheck'))) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.forbidden')}</p></div>`; return; }
  const again = () => renderMeterExcel(view, ctx);
  view.innerHTML = `<div class="ut-excel">
    ${online() ? '' : `<p class="banner warn">${bi('sync.need_network')}</p>`}
    <section class="card"><div class="card-head"><h2>${ICON.download} ${bi('ut.x.export_h')}</h2></div>
      <p class="small">${bi('ut.x.export_help')}</p>
      <div class="row"><button type="button" class="btn primary" id="x-export">${ICON.excel}<span>${bi('ut.x.export_btn')}</span></button>
        <button type="button" class="btn" id="x-blank">${bi('ut.x.blank_btn')}</button></div></section>
    <section class="card"><div class="card-head"><h2>${ICON.upload} ${bi('ut.x.import_h')}</h2></div>
      <p class="small">${bi('ut.x.import_help')}</p>
      <div class="fld"><label for="x-hm">${bi('ut.x.default_time')}</label><input id="x-hm" class="inp" type="time" value="${esc(st.hm)}"><div class="hint">${bi('ut.x.default_time_hint')}</div></div>
      <label class="btn primary file${online() ? '' : ' dim'}" id="x-pick">${ICON.upload}<span>${bi('ut.x.choose')}</span>
        <input type="file" id="x-file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden${online() ? '' : ' disabled'}></label>
      ${st.file ? `<p class="muted small">${bi('ut.x.chosen')}: <strong>${esc(st.file.name)}</strong></p>` : ''}
      <p class="form-err err" id="x-err"></p>
    </section>
    <div id="x-preview">${st.check ? previewHtml(st.check) : ''}</div>
  </div>`;
  const exportBtn = async (ev, withMeters) => {
    const btn = ev.currentTarget;
    busy(btn, true);
    try { const f = await buildTemplate(withMeters); busy(btn, false); offerFile(f); } catch (e) { busy(btn, false); toast(esc(e && e.message), 'err'); }
  };
  $('#x-export', view).addEventListener('click', (ev) => exportBtn(ev, true));
  $('#x-blank', view).addEventListener('click', (ev) => exportBtn(ev, false));
  // Đổi giờ đọc chung sau khi xem trước: khóa nút Ghi rồi kiểm lại theo giờ mới khi rời ô (d1.51 — trước đây vẫn ghi theo giờ cũ)
  $('#x-hm', view).addEventListener('change', (e) => {
    st.hm = e.target.value;
    const c = $('#x-commit', view);
    if (c && st.hm !== st.checkedHm) c.disabled = true;
  });
  $('#x-hm', view).addEventListener('blur', () => { if (st.file && st.check && st.hm !== st.checkedHm) check($('#x-pick', view)); });
  const check = async (btn) => {
    const err = $('#x-err', view);
    err.textContent = '';
    if (!online()) { toast(bi('sync.need_network'), 'err'); return; }
    busy(btn, true);
    st.checkedHm = st.hm;
    try {
      const rd = await readImportFile(st.file, ['meters', 'readings']);
      if (rd.missing.length === 2) { err.innerHTML = bi('ut.x.no_sheets'); st.check = null; busy(btn, false); return; }
      st.payload = toPayload(st.file, rd.rows, st.hm);
      const r = await api('meter.importCheck', st.payload, { retry: true });
      busy(btn, false);
      if (!r.ok) {
        st.check = null;
        err.textContent = r.code === 'VALIDATION_ERROR' ? (r.errors || []).map(errMsg).join(' · ') : resMsg(r);
        $('#x-preview', view).innerHTML = '';
        return;
      }
      st.check = r.data;
      again();
    } catch (e) {
      busy(btn, false);
      err.textContent = biText('ut.x.read_fail') + (e && e.message ? ` (${e.message})` : '');
    }
  };
  $('#x-file', view).addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    st.file = f; st.check = null; st.payload = null;
    await check($('#x-pick', view));
  });
  const rb = $('#x-recheck', view);
  if (rb) rb.addEventListener('click', async (ev) => { if (st.file) await check(ev.currentTarget); });
  const cb = $('#x-commit', view);
  if (cb) cb.addEventListener('click', async () => {
    if (!st.payload) return;
    busy(cb, true);
    const r = await writeWithPin('meter.import', st.payload);
    busy(cb, false);
    if (r.ok) {
      const k = r.data.counts;
      toast(bi('ut.x.done', { M: k.meters_add + k.meters_update, R: k.readings_add }), 'ok');
      st.file = null; st.payload = null; st.check = null;
      await afterCommit();
      again();
      return;
    }
    if (r.code === 'VALIDATION_ERROR' && r.errors && r.errors.length) {
      // Dữ liệu vừa đổi giữa lúc xem trước và lúc ghi: xem trước lại
      toast(bi('ut.x.changed'), 'err');
      if (st.file) await check(cb);
      return;
    }
    writeFail(r);
  });
}
