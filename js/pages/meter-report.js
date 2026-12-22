// Báo cáo tháng điện nước (Điện nước Phiên 4, d1.10 — lấy ý từ M&E d4.22–d4.26): mỗi loại (Điện, Nước) một trang A4 như PDF —
// logo công ty, tiêu đề hai thứ tiếng, mã biểu mẫu ISO, ô tóm tắt, biểu đồ theo ngày (điện cam, nước xanh, cột rỗng = thiếu một phần),
// cân bằng đồng hồ tổng – nhánh, bảng theo ngày (hai nửa 1–16 | 17–31, kẻ khung từng ô), chi tiết đồng hồ, chú thích, khối ký.
// Số liệu do máy chủ tính (meter.report, chốt kỳ B1) nên cần mạng. PDF máy chủ dựng (meter.reportPdf, app gửi kèm ảnh biểu đồ);
// Excel dựng trên máy từ cùng số liệu, có logo công ty.
import { bi, biText, esc, api, resMsg, fmtDate, fmtDateTime, fmtNumber, nameText, b64ToBytes, badge, session, L } from '../core.js';
import { ICON, toast, $ } from '../ui.js';
import { mapOf, inMyAreas, today } from '../data.js';
import { getMeta } from '../sync.js';
import { busy } from '../form.js';
import { app } from '../app.js';
import { loadXlsx, workbookFile, cell } from '../xlsx.js';
import { reportLogo, logoBytes, logoSize } from '../report-logo.js';
import { columnChartHtml, barListHtml, wireCharts, chartModelOf, chartPng } from '../chart.js';
import { meterData, UNIT, UTILITY_TYPES } from '../meters.js';
import { ymOf, addMonths, ymLabel } from './month.js';
import { offerFile, reportTabsFor } from './reports.js';
import { yearPageHtml, buildYearExcel } from './meter-year.js';

export const TONE = { ELECTRICITY: 'elec', WATER: 'water' };
const F = { v: '', ym: '', y: 0, t: '', a: '', m: '' }; // v: '' = theo tháng, 'year' = theo năm (d1.39)
let cache = null; // {key, at, data}: vẽ lại cùng bộ lọc trong 60 giây không hỏi lại máy chủ; key có mốc đồng bộ → vừa ghi, sửa chỉ số thì hỏi lại (d1.52)
let renderNo = 0; // đổi tháng / bộ lọc nhanh: lần vẽ trước trả lời muộn thì bỏ, kẻo màn hiện tháng này mà nút PDF tải tháng khác (d1.52)
let urlQ = null; // bộ lọc trên địa chỉ đã lấy: vẽ lại (xoay màn hình) hay quay lại thì giữ bộ lọc đang chọn, không lấy lại từ địa chỉ (d1.52)
const online = () => navigator.onLine && !app.offline;

const weekday = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay() || 7;
const wdText = (iso) => { const w = L['wd_short.' + weekday(iso)] || ['', '']; return `${w[0]} 周${w[1]}`; };
const dayLabel = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export const pctText = (p) => (p === null || p === undefined ? '' : `${fmtNumber(p, 2)} %`);
export const lossText = (loss, p) => (loss === null || loss === undefined ? '—' : `${fmtNumber(loss)}${p === null || p === undefined ? '' : ` (${pctText(p)})`}`);
export const areaText = (a) => (a ? [a.area_code, nameText(a)].filter(Boolean).join(' · ') : '');

export const EST = '<span class="est-v">≈</span>';
/** Ô số của một ngày: số (≈ = có số ước lượng, d1.36; * = thiếu một phần); ngày chưa tới → trống; chưa chốt → …; thiếu số đo → — */
function dayCell(v, st, est) {
  if (v !== null && v !== undefined) return (est ? EST : '') + fmtNumber(v) + (st === 'partial' ? '*' : '');
  if (st === 'FUTURE' || st === 'future') return '';
  if (st === 'OPEN_PERIOD' || st === 'open') return '…';
  return '—';
}

/** Thống kê theo ngày của một loại: số ngày đủ số / số ngày đã qua, trung bình ngày đủ số, ngày cao nhất */
export function dailyStats(daily, t) {
  const x = daily && daily.totals && daily.totals[t];
  if (!x) return null;
  let n = 0, sum = 0, max = null, maxDay = '', est = 0;
  x.v.forEach((v, i) => {
    if (v !== null && x.e && x.e[i]) est++;
    if (v === null || x.st[i] !== 'ok') return;
    n++; sum += v;
    // Ngày cao nhất chỉ xét ngày có số đọc thật (số ước lượng do người dùng tự chia, d1.36)
    if (!(x.e && x.e[i]) && (max === null || v > max)) { max = v; maxDay = daily.days[i]; }
  });
  const past = x.st.filter((s) => s !== 'future').length;
  return { ok: n, days: past, avg: n ? Math.round((sum / n) * 1000) / 1000 : null, max, maxDay, est };
}

const balRows = (d, t) => (d.balance || []).filter((r) => r.utility_type === t);
/** Cân bằng từng ngày khi báo cáo lọc đúng một đồng hồ tổng */
const balDaily = (d, t) => { const b = balRows(d, t); return d.balance_daily && b.length === 1 && b[0].meter_id === d.balance_daily.meter_id ? d.balance_daily : null; };
export const chartStateKey = (p) => ({ partial: 'chart.partial', open: 'chart.open', none: 'chart.none_day' }[p.state] || '');

/* ======================= Các khối của một trang ======================= */

/** Ô tóm tắt: tiêu thụ tháng, trung bình ngày, ngày cao nhất, số ngày đủ số, tháng trước, thất thoát (một đồng hồ tổng) */
function tiles(d, t) {
  const unit = UNIT[t];
  const out = [];
  const x = d.totals[t];
  if (x) {
    const none = !x.ok;
    out.push({ label: biText('mr.month_use'), value: none ? biText(x.open ? 'utility_status.OPEN_PERIOD' : 'mr.no_valid') : `${fmtNumber(x.consumption)} ${unit}`,
      note: !none && (x.partial || x.open) ? biText('mr.partial_n', { N: x.missing + x.open, M: x.meters }) : biText('mr.meters_n', { N: x.meters }),
      tone: !none && x.partial ? 'amber' : '' });
  }
  const st = dailyStats(d.daily, t);
  if (st) {
    out.push({ label: biText('mr.daily_avg'), value: st.avg === null ? '—' : `${fmtNumber(st.avg, 1)} ${unit}` });
    out.push({ label: biText('mr.daily_max'), value: st.max === null ? '—' : `${fmtNumber(st.max)} ${unit}`, note: st.maxDay ? fmtDate(st.maxDay) : '' });
    out.push({ label: biText('mr.daily_ok'), value: `${st.ok}/${st.days}` });
    if (st.est) out.push({ label: biText('mr.est_days'), value: String(st.est), note: biText('mr.est_days_note'), tone: 'amber' });
  }
  const pv = (d.prev_totals || {})[t];
  if (pv && pv.ok && !pv.partial && !pv.open) out.push({ label: biText('mr.prev_month'), value: `${fmtNumber(pv.consumption)} ${unit}`, note: ymLabel(d.prev_start.slice(0, 7)) });
  const bal = balRows(d, t);
  if (bal.length === 1) {
    const b = bal[0];
    out.push(b.loss === null ? { label: biText('bal.tile'), value: biText('balance_status.' + b.status) }
      : { label: biText('bal.tile'), value: `${fmtNumber(b.loss)} ${unit}${b.pct === null ? '' : ' · ' + pctText(b.pct)}`, note: `${biText('balance_status.' + b.status)} (${biText('bal.col.tol')} ${fmtNumber(b.tol, 1)} %)`,
        tone: b.status === 'OK' ? 'green' : 'red' });
  }
  return out;
}
export const tilesHtml = (list) => `<div class="paper-tiles">${list.map((s) => `<div class="paper-tile${s.tone ? ' tone-' + s.tone : ''}"><span>${esc(s.label)}</span><strong>${esc(s.value)}</strong>${s.note ? `<span class="pt-note">${esc(s.note)}</span>` : ''}</div>`).join('')}</div>`;

/** Biểu đồ tiêu thụ theo ngày của một loại (cột rỗng = thiếu số một số đồng hồ hoặc chưa chốt, dấu tròn = thiếu số đo) */
function chartHtml(d, t) {
  const x = d.daily && d.daily.totals && d.daily.totals[t];
  if (!x) return '';
  const st = dailyStats(d.daily, t);
  const points = d.daily.days.map((day, i) => ({
    label: String(Number(day.slice(8, 10))), title: `${fmtDate(day)} (${wdText(day)})`, value: x.v[i],
    state: x.st[i] === 'future' ? 'future' : (x.v[i] === null ? (x.st[i] === 'open' ? 'open' : 'none') : x.st[i]), weekend: weekday(day) === 7
  }));
  const key = t === 'WATER' ? 'mr.chart_water' : 'mr.chart_elec';
  return columnChartHtml({ title: bi(key), titleText: biText(key), unit: UNIT[t], tone: TONE[t], points, stateKey: chartStateKey, avg: st && st.avg, labels: 'peak',
    tableHead: [biText('rpt.col_date'), UNIT[t]] });
}

/** Bảng theo ngày: một đồng hồ → Ngày | Chỉ số đầu ngày (giờ đọc) | Tiêu thụ; 2–4 đồng hồ → từng đồng hồ + Tổng; nhiều hơn → Tổng.
 *  Bảng ≤ 4 cột chia hai nửa đặt cạnh nhau (1–16 | 17–31); ngày cao nhất in đậm. */
function dailyHtml(d, t) {
  const daily = d.daily;
  const tot = daily && daily.totals && daily.totals[t];
  if (!tot) return '';
  const unit = tot.unit || UNIT[t];
  const ms = daily.meters.filter((m) => m.utility_type === t);
  const st = dailyStats(daily, t);
  let head, rowOf;
  if (ms.length === 1) {
    const m = ms[0];
    head = [bi('rpt.col_date'), bi('mr.day_open'), `${bi('mr.day_use')} (${esc(unit)})`];
    rowOf = (i) => [m.o[i] === null ? dayCell(null, m.s[i] === 'FUTURE' ? 'FUTURE' : 'x') : `${m.oe && m.oe[i] ? EST : ''}${fmtNumber(m.o[i])}${m.t[i] ? ` <span class="muted small">${esc(m.t[i])}</span>` : ''}`, dayCell(m.v[i], m.s[i], m.e && m.e[i])];
  } else if (ms.length <= 4) {
    head = [bi('rpt.col_date'), ...ms.map((m) => `<span class="code">${esc(m.meter_code)}</span>${m.in_total ? '' : ' ↳'}`), `${bi('mr.day_total')} (${esc(unit)})`];
    rowOf = (i) => [...ms.map((m) => dayCell(m.v[i], m.s[i], m.e && m.e[i])), dayCell(tot.v[i], tot.st[i], tot.e && tot.e[i])];
  } else {
    head = [bi('rpt.col_date'), `${bi('mr.day_total')} (${esc(unit)})`];
    rowOf = (i) => [dayCell(tot.v[i], tot.st[i], tot.e && tot.e[i])];
  }
  const n = daily.days.length;
  const split = head.length <= 4 && n > 10;
  const half = split ? Math.ceil(n / 2) : n;
  const table = (a, b) => `<table class="tbl paper-tbl dd-tbl"><thead><tr>${head.map((h, i) => `<th${i ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead>
    <tbody>${daily.days.slice(a, b).map((day, k) => {
      const i = a + k;
      return `<tr class="${weekday(day) === 7 ? 'sun' : ''}${st && st.maxDay === day ? ' peak' : ''}"><td>${esc(dayLabel(day))} <span class="muted small">${esc(wdText(day))}</span></td>${rowOf(i).map((c) => `<td class="num">${c}</td>`).join('')}</tr>`;
    }).join('')}</tbody></table>`;
  return `<h3>${bi('mr.by_day')} <span class="muted small">${esc(unit)}</span></h3><div class="table-wrap"><div class="dd-split${split ? ' two' : ''}">${table(0, half)}${split ? table(half, n) : ''}</div></div>`;
}

/** Cân bằng tổng – nhánh: một dòng mỗi đồng hồ có nhánh (thụt theo cấp), chênh lệch (%), ngưỡng, kết luận */
export function balanceHtml(rows, unit) {
  if (!rows.length) return '';
  return `<h3>${bi('bal.title')}</h3><div class="table-wrap"><table class="tbl paper-tbl bal-tbl"><thead><tr><th>${bi('bal.col.main')}</th><th class="num">${bi('bal.col.total')} (${esc(unit)})</th>
    <th class="num">${bi('bal.col.children')}</th><th class="num">${bi('bal.col.loss')}</th><th class="num">${bi('bal.col.tol')}</th><th>${bi('bal.col.result')}</th></tr></thead>
    <tbody>${rows.map((r) => `<tr class="bal-${esc(String(r.status).toLowerCase())}" data-meter="${esc(r.meter_id)}">
      <td style="padding-left:${8 + r.level * 14}px">${r.level ? '↳ ' : ''}<span class="code">${esc(r.meter_code)}</span> ${esc(r.name_vi || r.name_zh || '')}<div class="muted small">${bi('bal.n_children', { N: r.children_n })}</div></td>
      <td class="num">${r.consumption === null ? '—' : fmtNumber(r.consumption)}</td><td class="num">${r.children_sum === null ? '—' : fmtNumber(r.children_sum)}</td>
      <td class="num bal-loss">${lossText(r.loss, r.pct)}</td><td class="num">${fmtNumber(r.tol, 1)} %${r.tol_own ? `<div class="muted small">${bi('bal.tol_own')}</div>` : ''}</td>
      <td>${badge('balance_status.' + r.status)}${r.status === 'MISSING' && r.missing.length ? `<div class="muted small">${bi('bal.missing', { C: r.missing.slice(0, 4).join(', ') + (r.missing.length > 4 ? '…' : '') })}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}

/** Cách xử lý thất thoát Trưởng bộ phận đã ghi (d1.27, ghi ở Chờ xử lý) */
function balanceNotesHtml(rows) {
  const list = rows.filter((r) => r.note);
  if (!list.length) return '';
  return `<h3>${bi('bal.notes_title')}</h3><div class="table-wrap"><table class="tbl paper-tbl bal-notes"><thead><tr><th>${bi('bal.col.main')}</th><th>${bi('bal.col.result')}</th>
    <th>${bi('bal.col.resolution')}</th><th>${bi('bal.col.noted_by')}</th></tr></thead>
    <tbody>${list.map((r) => { const n = r.note; return `<tr data-meter="${esc(r.meter_id)}"><td><span class="code">${esc(r.meter_code)}</span> ${esc(r.name_vi || r.name_zh || '')}</td>
      <td>${badge('balance_status.' + n.status)}${n.pct === null || n.pct === undefined ? '' : ` <span class="small">${pctText(n.pct)}</span>`}</td>
      <td>${esc(n.resolution_vi || '')}${n.resolution_zh ? `<div class="zh">${esc(n.resolution_zh)}</div>` : ''}</td>
      <td>${esc(n.resolved_by_name || '')}<div class="muted small">${esc(fmtDate(n.resolved_at))}</div></td></tr>`; }).join('')}</tbody></table></div>`;
}

/** Phân bổ theo nhánh của một đồng hồ tổng: 10 nhánh dùng nhiều nhất, còn lại gộp, cộng phần thất thoát */
function shareHtml(r, t) {
  if (!r || !(r.consumption > 0) || r.status === 'MISSING' || r.status === 'OPEN') return '';
  const pc = (v) => ` (${fmtNumber(Math.round((v / r.consumption) * 1000) / 10, 1)} %)`;
  const list = r.children.filter((x) => x.consumption !== null).sort((a, b) => b.consumption - a.consumption);
  const items = list.slice(0, 10).map((x) => ({ label: `${x.meter_code}${x.name_vi ? ' · ' + x.name_vi : ''}${pc(x.consumption)}`, value: x.consumption }));
  if (list.length > 10) { const rest = list.slice(10).reduce((a, x) => a + x.consumption, 0); items.push({ label: biText('bal.others', { N: list.length - 10 }) + pc(rest), value: rest }); }
  if (r.loss > 0) items.push({ label: biText('bal.loss') + pc(r.loss), value: r.loss });
  return `<div class="bal-share">${barListHtml({ title: `${bi('bal.share')} · <span class="code">${esc(r.meter_code)}</span>`, unit: UNIT[t], tone: TONE[t], items })}</div>`;
}

/** Cân bằng theo ngày (tham khảo): Ngày | Tổng | Cộng nhánh | Chênh lệch (%) — hai nửa; ngày vượt ngưỡng chữ đỏ */
function balanceDailyHtml(bd, unit) {
  const c = (v, st) => (v !== null && v !== undefined ? fmtNumber(v) : (st === 'future' ? '' : (st === 'open' ? '…' : '—')));
  const n = bd.days.length;
  const split = n > 10;
  const half = split ? Math.ceil(n / 2) : n;
  const table = (a, b) => `<table class="tbl paper-tbl dd-tbl bal-dd"><thead><tr><th>${bi('rpt.col_date')}</th><th class="num">${bi('bal.col.total')} (${esc(unit)})</th><th class="num">${bi('bal.col.children')}</th><th class="num">${bi('bal.col.loss')}</th></tr></thead>
    <tbody>${bd.days.slice(a, b).map((day, k) => {
      const i = a + k;
      const bad = bd.st[i] === 'over' || bd.st[i] === 'under';
      return `<tr class="${weekday(day) === 7 ? 'sun' : ''}${bad ? ' bal-bad' : ''}"><td>${esc(dayLabel(day))} <span class="muted small">${esc(wdText(day))}</span></td>
        <td class="num">${c(bd.v[i], bd.st[i])}</td><td class="num">${c(bd.c[i], bd.st[i])}</td><td class="num bal-loss">${bd.loss[i] === null ? c(null, bd.st[i]) : lossText(bd.loss[i], bd.pct[i])}</td></tr>`;
    }).join('')}</tbody></table>`;
  return `<h3>${bi('bal.daily_title')} <span class="muted small">${esc(unit)}</span></h3><div class="table-wrap"><div class="dd-split${split ? ' two' : ''}">${table(0, half)}${split ? table(half, n) : ''}</div></div>`;
}

/** Chi tiết đồng hồ: mã + tên (khu vực), số đầu/cuối kỳ (giờ đọc), hệ số, tiêu thụ, trạng thái */
export function metersHtml(rows) {
  if (!rows.length) return `<p class="muted small">${bi('mr.no_meters')}</p>`;
  const val = (v, at, est) => (v === null || v === undefined || v === '' ? '' : `${est ? EST : ''}${fmtNumber(v)}${at ? `<div class="muted small">${esc(fmtDateTime(at))}</div>` : ''}`);
  return `<div class="table-wrap"><table class="tbl paper-tbl mr-meters"><thead><tr><th class="num">#</th><th>${bi('ut.col.meter')}</th><th class="num">${bi('mr.col.opening')}</th>
    <th class="num">${bi('mr.col.closing')}</th><th class="num">${bi('ut.multiplier')}</th><th class="num">${bi('ut.col.use')}</th><th>${bi('col.status')}</th></tr></thead>
    <tbody>${rows.map((r, i) => `<tr><td class="num muted">${i + 1}</td>
      <td>${r.in_total ? '' : '↳ '}<a class="code" href="#/meters/${encodeURIComponent(r.meter_id)}">${esc(r.meter_code)}</a> ${esc(r.name_vi || r.name_zh || '')}
        ${r.area_vi || r.area_code ? `<div class="muted small">${esc([r.area_code, r.area_vi].filter(Boolean).join(' · '))}</div>` : ''}</td>
      <td class="num">${val(r.opening_value, r.opening_at, r.opening_est)}</td><td class="num">${val(r.closing_value, r.closing_at, r.closing_est)}</td><td class="num">${fmtNumber(r.multiplier)}</td>
      <td class="num">${r.consumption === null || r.consumption === undefined ? '—' : `${r.estimated ? EST : ''}<strong>${fmtNumber(r.consumption)}</strong> ${esc(r.unit || '')}`}</td>
      <td>${badge('utility_status.' + r.status)}${r.missing_side ? `<div class="muted small">${bi('missing_side.' + r.missing_side)}</div>` : ''}${r.active ? '' : ` ${badge('ut.inactive')}`}</td></tr>`).join('')}</tbody></table></div>`;
}

/** Một trang A4 của một loại */
function pageHtml(d, t, logo) {
  const unit = UNIT[t];
  const f = d.filters || {};
  const bal = balRows(d, t), bd = balDaily(d, t);
  const tot = d.daily && d.daily.totals && d.daily.totals[t];
  const hasEst = (tot && tot.e && tot.e.includes(1)) || d.rows.some((r) => r.utility_type === t && r.estimated);
  const notes = ['mr.note.rule', 'mr.note.daily', ...(tot && tot.st.includes('partial') ? ['mr.note.partial_day'] : []), ...(hasEst ? ['mr.note.est'] : []), 'mr.note.total', ...(bal.length ? ['bal.note'] : [])];
  const title = biText('mr.title').split(' · ');
  return `<article class="paper paper-a4" data-type="${t}" aria-label="${esc(biText('mr.title') + ' — ' + biText('utility_type.' + t))}">
    <div class="paper-head">${logo ? `<img class="paper-logo" src="${esc(logo.url)}" alt="">` : ''}
      <div class="paper-title"><div class="pt-vi">${esc(title[0].toUpperCase())}</div><div class="pt-zh">${esc(title[1] || '')}</div>
        <span class="pt-sub tone-${TONE[t]}">${bi('utility_type.' + t)}</span></div>
      <div class="paper-meta-r small">${d.form_code ? `${bi('rpt.form_code')}: <strong>${esc(d.form_code)}</strong><br>` : ''}${bi('rpt.month')}: <strong>${esc(ymLabel(d.ym))}</strong><br>${bi('rpt.generated_at')}: ${esc(fmtDateTime(d.generated_at))}</div></div>
    <div class="paper-meta small"><span>${bi('rpt.area')}: <strong>${f.area ? esc(areaText(f.area)) : bi('mr.all_areas')}</strong></span>
      ${f.meter ? `<span>${bi('ut.meter')}: <strong>${esc(f.meter.meter_code)}${f.meter.name_vi ? ' · ' + esc(f.meter.name_vi) : ''}</strong></span>` : ''}
      <span>${bi('rpt.prepared_by')}: <strong>${esc(d.generated_by_name || '')}</strong></span></div>
    ${tilesHtml(tiles(d, t))}
    ${chartHtml(d, t)}
    ${balanceHtml(bal, unit)}${balanceNotesHtml(bal)}
    ${bd ? shareHtml(bal[0], t) + balanceDailyHtml(bd, unit) : dailyHtml(d, t)}
    <h3>${bi('mr.meters_detail')}</h3>${metersHtml(d.rows.filter((r) => r.utility_type === t))}
    <p class="paper-notes muted small">${notes.map((n) => bi(n)).join(' · ')}<br>${bi('ut.window_note', { W: d.window_hours })}</p>
    <div class="paper-sign">
      <div><div>${bi('rpt.prepared_by')}</div><div class="sign-line"></div><div class="sign-name">${esc(d.generated_by_name || '')}</div></div>
      <div><div>${bi('rpt.approved_by')}</div><div class="sign-line"></div><div class="muted small">${bi('rpt.sign_hint')}</div></div>
    </div>
  </article>`;
}

/* ======================= Màn hình ======================= */

const payloadOf = () => ({ ...(F.v === 'year' ? { year: F.y } : { ym: F.ym }), ...(F.t ? { utility_type: F.t } : {}), ...(F.a ? { area_id: F.a } : {}), ...(F.m ? { meter_id: F.m } : {}) });

export async function renderMeterReport(view, { shell, query: q0, isCurrent, entered = false }) {
  const my = ++renderNo;
  const stale = () => my !== renderNo || !view.isConnected || (isCurrent && !isCurrent());
  shell.setScreen({ title: 'mr.screen', wide: true });
  let query = {};
  if (q0 && (entered || urlQ !== JSON.stringify(q0))) { query = q0; urlQ = JSON.stringify(q0); }
  const tabs = await reportTabsFor('ut');
  if (query.ym && /^\d{4}-\d{2}$/.test(query.ym)) F.ym = query.ym;
  if (query.t !== undefined) F.t = UTILITY_TYPES.includes(query.t) ? query.t : '';
  if (query.a !== undefined) F.a = query.a;
  if (query.m !== undefined) F.m = query.m;
  if (query.v !== undefined) F.v = query.v === 'year' ? 'year' : '';
  if (query.y && /^\d{4}$/.test(query.y)) F.y = Number(query.y);
  if (!F.ym) F.ym = ymOf(today());
  const thisYear = Number(today().slice(0, 4));
  if (!F.y || F.y > thisYear) F.y = Number(F.ym.slice(0, 4));
  const isYear = F.v === 'year';
  const md = await meterData();
  const areas = await mapOf('AREA');
  const mine = md.meters.filter((m) => inMyAreas(m.area_id));
  // Lọc một đồng hồ: chỉ đồng hồ tổng (có nhánh) — xem đồng hồ đó, các nhánh và cân bằng từng ngày; đồng hồ khác thì xem ở trang đồng hồ
  const parents = new Set(md.meters.filter((m) => m.parent_meter_id).map((m) => m.parent_meter_id));
  const mains = mine.filter((m) => parents.has(m.meter_id) && (!F.t || m.utility_type === F.t) && (!F.a || m.area_id === F.a))
    .sort((a, b) => String(a.meter_code).localeCompare(String(b.meter_code)));
  const focus = F.m ? md.byId.get(F.m) : null;
  if (F.m && !focus) F.m = '';
  const usedAreas = [...new Set(mine.map((m) => m.area_id).filter(Boolean))].map((id) => areas.get(id)).filter(Boolean)
    .sort((a, b) => String(a.area_code || a.name_vi).localeCompare(String(b.area_code || b.name_vi)));
  const meterOpts = focus && !mains.some((m) => m.meter_id === focus.meter_id) ? [focus, ...mains] : mains;
  const again = () => renderMeterReport(view, { shell, isCurrent });
  const head = `${tabs}
    <div class="toolbar rp-filters mr-filters">
      <div class="segs mr-view" role="group" aria-label="${esc(biText('rpt.period'))}">
        <button type="button" class="seg${isYear ? '' : ' on'}" data-view="" aria-pressed="${!isYear}">${bi('my.view_month')}</button>
        <button type="button" class="seg${isYear ? ' on' : ''}" data-view="year" aria-pressed="${isYear}">${bi('my.view_year')}</button></div>
      ${isYear
    ? `<div class="month-nav"><button type="button" class="icon-btn" id="mr-prev" aria-label="${esc(biText('my.prev'))}">${ICON.back}</button>
        <strong>${bi('my.year_n', { Y: F.y })}</strong>
        <button type="button" class="icon-btn" id="mr-next" aria-label="${esc(biText('my.next'))}"${F.y >= thisYear ? ' disabled' : ''}>${ICON.chevron}</button></div>`
    : `<div class="month-nav"><button type="button" class="icon-btn" id="mr-prev" aria-label="${esc(biText('month.prev'))}">${ICON.back}</button>
        <strong>${bi('period.month', { M: ymLabel(F.ym) })}</strong>
        <button type="button" class="icon-btn" id="mr-next" aria-label="${esc(biText('month.next'))}"${F.ym >= ymOf(today()) ? ' disabled' : ''}>${ICON.chevron}</button></div>`}
      <select class="inp sel" id="mr-t" aria-label="${esc(biText('ut.col.type'))}"><option value="">${esc(biText('mr.all_types'))}</option>${UTILITY_TYPES.map((t) => `<option value="${t}"${F.t === t ? ' selected' : ''}>${esc(biText('utility_type.' + t))}</option>`).join('')}</select>
      ${usedAreas.length > 1 || F.a ? `<select class="inp sel" id="mr-a" aria-label="${esc(biText('rpt.area'))}"><option value="">${esc(biText('mr.all_areas'))}</option>${usedAreas.map((a) => `<option value="${esc(a.area_id)}"${a.area_id === F.a ? ' selected' : ''}>${esc(areaText(a))}</option>`).join('')}</select>` : ''}
      ${meterOpts.length ? `<select class="inp sel" id="mr-m" aria-label="${esc(biText('bal.col.main'))}"><option value="">${esc(biText('mr.all_meters'))}</option>${meterOpts.map((m) => `<option value="${esc(m.meter_id)}"${m.meter_id === F.m ? ' selected' : ''}>${esc(m.meter_code)} · ${esc(nameText(m))}</option>`).join('')}</select>` : ''}
      <div class="row"><button type="button" class="btn small primary" id="mr-pdf" disabled>${ICON.file}<span>${bi('rp.pdf')}</span></button>
        <button type="button" class="btn small" id="mr-xlsx" disabled>${ICON.excel}<span>${bi('rp.excel')}</span></button></div>
    </div>`;
  const wire = () => {
    $('#mr-prev', view).addEventListener('click', () => { if (isYear) F.y -= 1; else F.ym = addMonths(F.ym, -1); again(); });
    $('#mr-next', view).addEventListener('click', () => { if (isYear) F.y += 1; else F.ym = addMonths(F.ym, 1); again(); });
    view.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.view === F.v) return;
      F.v = b.dataset.view;
      if (F.v === 'year') F.y = Number(F.ym.slice(0, 4));
      else if (Number(F.ym.slice(0, 4)) !== F.y) F.ym = F.y === thisYear ? ymOf(today()) : `${F.y}-12`;
      again();
    }));
    $('#mr-t', view).addEventListener('change', (e) => { F.t = e.target.value; if (F.m && focus && F.t && focus.utility_type !== F.t) F.m = ''; again(); });
    const sa = $('#mr-a', view);
    if (sa) sa.addEventListener('change', (e) => { F.a = e.target.value; F.m = ''; again(); });
    const sm = $('#mr-m', view);
    if (sm) sm.addEventListener('change', (e) => { F.m = e.target.value; again(); });
  };
  const cursor = await getMeta('cursor').catch(() => null);
  if (stale()) return;
  if (!mine.length) {
    view.innerHTML = `${tabs}<div class="card empty-state">${ICON.utilities}<p class="muted">${bi('mr.no_meter_yet')}</p></div>`;
    return;
  }
  const payload = payloadOf();
  const key = JSON.stringify([payload, session.user && session.user.user_id, cursor]);
  let d = cache && cache.key === key && Date.now() - cache.at < 60000 ? cache.data : null;
  if (!d) {
    view.innerHTML = head + '<div class="loading"><div class="spinner small"></div></div>';
    wire();
    if (!online()) { view.innerHTML = head + `<div class="card empty-state"><p class="muted">${bi('mr.need_network')}</p></div>`; wire(); return; }
    const r = await api(isYear ? 'meter.reportYear' : 'meter.report', payload, { retry: true });
    if (stale()) return;
    if (!r.ok) {
      view.innerHTML = head + `<div class="card empty-state"><p class="muted">${r.code === 'NETWORK_ERROR' ? bi('mr.need_network') : esc(resMsg(r))}</p></div>`;
      wire();
      return;
    }
    d = r.data;
    cache = { key, at: Date.now(), data: d };
  }
  const logo = await reportLogo(d.logo_rev).catch(() => null);
  if (stale()) return;
  view.innerHTML = head + (d.types.length
    ? `${logo ? '' : `<p class="muted small">${bi('rp.no_logo')}</p>`}<div class="paper-set">${d.types.map((t) => (isYear ? yearPageHtml(d, t, logo) : pageHtml(d, t, logo))).join('')}</div>`
    : `<div class="card empty-state"><p class="muted">${bi(isYear ? 'my.no_data' : 'mr.no_data')}</p></div>`);
  wire();
  wireCharts(view);
  // Báo cáo năm: chạm một tháng trong bảng → báo cáo tháng đó
  view.querySelectorAll('.my-ym').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); F.v = ''; F.ym = a.dataset.ym; again(); }));
  const pdfBtn = $('#mr-pdf', view), xBtn = $('#mr-xlsx', view);
  pdfBtn.disabled = xBtn.disabled = !d.types.length;
  pdfBtn.addEventListener('click', async () => {
    if (!online()) { toast(bi('sync.need_network'), 'err'); return; }
    busy(pdfBtn, true);
    const charts = await chartImages(view, d, isYear ? { height: 210 } : undefined);
    const r = await api(isYear ? 'meter.reportYearPdf' : 'meter.reportPdf', { ...payload, charts }, { retry: true });
    busy(pdfBtn, false);
    if (!r.ok) { toast(esc(resMsg(r)), 'err'); return; }
    const file = new File([b64ToBytes(r.data.content_b64)], r.data.file_name, { type: r.data.mime_type || 'application/pdf' });
    offerFile(file, bi('rp.pdf_ready', { C: r.data.report_code }));
  });
  xBtn.addEventListener('click', async () => {
    busy(xBtn, true);
    try {
      const file = await (isYear ? buildYearExcel(d, logo) : buildExcel(d, logo));
      busy(xBtn, false);
      offerFile(file, bi('rp.excel_ready'));
    } catch (e) {
      busy(xBtn, false);
      toast(esc(e && e.message), 'err');
    }
  });
}

/** Ảnh PNG các biểu đồ đang hiện (gửi kèm khi xuất PDF); lỗi vẽ → bỏ qua (máy chủ in không ảnh) */
export async function chartImages(root, d, size) {
  const out = {};
  for (const t of d.types) {
    const fig = root.querySelector(`.paper-a4[data-type="${t}"] .vz2`);
    const m = fig && chartModelOf(fig);
    if (!m) continue;
    try { out[t] = await chartPng(m, size); } catch (e) { /* bỏ qua */ }
  }
  return out;
}

/* ======================= Excel ======================= */

/** Sheet một hàng tiêu đề hai thứ tiếng + dữ liệu có kiểu (số #,##0, mã giữ nguyên) */
export function tableSheet(X, head, rows, types, widths) {
  const ws = {};
  const put = (r, c, o) => { if (o) { if (o.z === undefined) delete o.z; ws[X.utils.encode_cell({ r, c })] = o; } };
  head.forEach((h, c) => put(0, c, { t: 's', v: h }));
  rows.forEach((row, i) => row.forEach((v, c) => put(i + 1, c, cell(types[c] || 'text', v))));
  ws['!ref'] = X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, rows.length), c: Math.max(0, head.length - 1) } });
  ws['!cols'] = (widths || head.map(() => 14)).map((w) => ({ wch: w }));
  return ws;
}

/** Cột Ước lượng của một đồng hồ: ≈ + số đầu / cuối kỳ nào là số ước lượng */
export const estText = (r) => (r.estimated ? '≈ ' + [r.opening_est ? biText('mr.col.opening') : '', r.closing_est ? biText('mr.col.closing') : ''].filter(Boolean).join(', ') : '');

/** Excel: Tóm tắt (logo, mã biểu mẫu, mỗi loại các số chính), Theo ngày, Đồng hồ, Cân bằng (nếu có), Cân bằng theo ngày (lọc một đồng hồ tổng) */
async function buildExcel(d, logo) {
  const X = await loadXlsx();
  const wb = X.utils.book_new();
  const f = d.filters || {};
  const sum = [];
  if (logo) sum.push([], [], [], []);
  sum.push([biText('mr.title').toUpperCase()]);
  if (d.form_code) sum.push([biText('rpt.form_code'), d.form_code]);
  sum.push([biText('rpt.month'), ymLabel(d.ym)], [biText('rpt.area'), f.area ? areaText(f.area) : biText('mr.all_areas')]);
  if (f.meter) sum.push([biText('ut.meter'), `${f.meter.meter_code} · ${f.meter.name_vi || f.meter.name_zh || ''}`]);
  sum.push([biText('rpt.generated_at'), fmtDateTime(d.generated_at)], [biText('rpt.prepared_by'), d.generated_by_name || ''], []);
  d.types.forEach((t) => {
    sum.push([biText('utility_type.' + t).toUpperCase(), '']);
    tiles(d, t).forEach((x) => sum.push([x.label, x.value, x.note || '']));
    sum.push([]);
  });
  const dt = d.types.map((t) => d.daily && d.daily.totals[t]).filter(Boolean);
  if (dt.some((x) => x.st.includes('partial'))) sum.push([biText('mr.note.partial_day')]);
  if (dt.some((x) => x.e && x.e.includes(1)) || d.rows.some((r) => r.estimated)) sum.push([biText('mr.note.est')]);
  sum.push([biText('mr.note.rule')], [biText('mr.note.daily')], [biText('mr.note.total')], [biText('ut.window_note', { W: d.window_hours })]);
  const ws1 = X.utils.aoa_to_sheet(sum);
  ws1['!cols'] = [{ wch: 40 }, { wch: 26 }, { wch: 36 }];
  X.utils.book_append_sheet(wb, ws1, 'Tóm tắt · 摘要');
  // Theo ngày: mỗi dòng một ngày; chỉ số đầu ngày + tiêu thụ từng đồng hồ, tổng từng loại
  if (d.daily && d.daily.days.length) {
    const head = [biText('rpt.col_date'), 'Thứ · 星期'], types = ['date', 'text'], get = [(i) => d.daily.days[i], (i) => wdText(d.daily.days[i])];
    d.types.forEach((t) => {
      d.daily.meters.filter((m) => m.utility_type === t).forEach((m) => {
        head.push(`${m.meter_code} — ${biText('mr.day_open')}`, `${m.meter_code} — ${biText('mr.day_use')} (${m.unit})`);
        types.push('num', 'num');
        get.push((i) => m.o[i], (i) => m.v[i]);
      });
      const tot = d.daily.totals[t];
      if (tot) {
        head.push(`${biText('mr.day_total')} — ${biText('utility_type.' + t)} (${tot.unit})`);
        types.push('num');
        get.push((i) => tot.v[i]);
        // Ngày thiếu một phần: tổng chỉ cộng đồng hồ đủ số — đánh dấu * như app và PDF (d1.52)
        if (tot.st.includes('partial')) {
          head.push(`${biText('col.status')} — ${biText('utility_type.' + t)}`);
          types.push('text');
          get.push((i) => (tot.st[i] === 'partial' ? '*' : ''));
        }
        // d1.36: ngày có số ước lượng
        if (tot.e && tot.e.includes(1)) {
          head.push(`${biText('ut.x.estimated')} — ${biText('utility_type.' + t)}`);
          types.push('text');
          get.push((i) => (tot.e[i] ? '≈' : ''));
        }
      }
    });
    const rows = d.daily.days.map((_, i) => get.map((g) => g(i)));
    X.utils.book_append_sheet(wb, tableSheet(X, head, rows, types, head.map((h, i) => (i < 2 ? 12 : 20))), 'Theo ngày · 每日');
  }
  // Đồng hồ: số đầu/cuối kỳ, giờ đọc, hệ số, tiêu thụ, trạng thái
  const mh = [biText('ut.col.code'), biText('ut.col.meter'), biText('ut.col.type'), biText('rpt.area'), biText('ut.parent_meter'), biText('mr.col.opening'), biText('ut.opening_at'),
    biText('mr.col.closing'), biText('ut.opening_at'), biText('ut.multiplier'), biText('ut.col.use'), 'Đơn vị · 单位', biText('col.status'), biText('ut.x.estimated')];
  const mrows = d.rows.filter((r) => d.types.includes(r.utility_type)).map((r) => [r.meter_code, [r.name_vi, r.name_zh].filter(Boolean).join(' · '), biText('utility_type.' + r.utility_type),
    [r.area_code, r.area_vi].filter(Boolean).join(' · '), r.parent_code || '', r.opening_value, r.opening_at ? fmtDateTime(r.opening_at) : '', r.closing_value,
    r.closing_at ? fmtDateTime(r.closing_at) : '', r.multiplier, r.consumption, r.unit, biText('utility_status.' + r.status) + (r.missing_side ? ' — ' + biText('missing_side.' + r.missing_side) : ''),
    estText(r)]);
  X.utils.book_append_sheet(wb, tableSheet(X, mh, mrows, ['code', 'text', 'text', 'text', 'code', 'num', 'text', 'num', 'text', 'num', 'num', 'code', 'text', 'text'],
    [12, 30, 12, 22, 12, 16, 18, 16, 18, 10, 14, 8, 30, 24]), 'Đồng hồ · 计量表');
  const bal = (d.balance || []).filter((r) => d.types.includes(r.utility_type));
  if (bal.length) {
    const bh = [biText('bal.col.main'), biText('ut.col.meter'), biText('ut.col.type'), biText('bal.col.total'), biText('bal.n_children', { N: '' }).trim(), biText('bal.col.children'),
      biText('bal.col.loss'), '%', biText('bal.col.tol') + ' (%)', biText('bal.tol_own'), biText('bal.col.result'), biText('bal.missing', { C: '' }).replace(/[:：]\s*$/, ''),
      biText('bal.col.resolution'), biText('bal.col.noted_by')];
    const brows = bal.map((r) => [r.meter_code, [r.name_vi, r.name_zh].filter(Boolean).join(' · '), biText('utility_type.' + r.utility_type), r.consumption, r.children_n, r.children_sum,
      r.loss, r.pct, r.tol, r.tol_own ? '✓' : '', biText('balance_status.' + r.status), (r.missing || []).join(', '),
      r.note ? [r.note.resolution_vi, r.note.resolution_zh].filter(Boolean).join(' · ') : '', r.note ? `${r.note.resolved_by_name || ''} ${fmtDate(r.note.resolved_at)}`.trim() : '']);
    X.utils.book_append_sheet(wb, tableSheet(X, bh, brows, ['code', 'text', 'text', 'num', 'num', 'num', 'num', 'num', 'num', 'text', 'text', 'text', 'text', 'text'],
      [12, 30, 10, 14, 10, 14, 14, 8, 12, 8, 24, 20, 40, 22]), 'Cân bằng · 平衡');
  }
  const bd = d.balance_daily;
  if (bd) {
    const rows = bd.days.map((day, i) => [day, wdText(day), bd.v[i], bd.c[i], bd.loss[i], bd.pct[i]]);
    X.utils.book_append_sheet(wb, tableSheet(X, [biText('rpt.col_date'), 'Thứ · 星期', biText('bal.col.total'), biText('bal.col.children'), biText('bal.col.loss'), '%'], rows,
      ['date', 'text', 'num', 'num', 'num', 'num'], [12, 12, 16, 16, 16, 8]), 'Cân bằng ngày · 每日平衡');
  }
  let image = null;
  if (logo) {
    const sz = await logoSize(logo, 56);
    image = { sheet: 1, bytes: logoBytes(logo), mime: logo.mime, wPx: sz.w, hPx: sz.h };
  }
  const tag = f.meter ? '_' + f.meter.meter_code : (f.utility_type === 'ELECTRICITY' ? '_dien' : (f.utility_type === 'WATER' ? '_nuoc' : ''));
  return workbookFile(X, wb, `bao-cao-dien-nuoc_${d.ym}${tag}.xlsx`.replace(/[\\/:*?"<>|]+/g, '_'), image);
}
