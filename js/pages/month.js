// Bảng tháng của một máy: iPhone là lịch + chi tiết ngày; web là bảng như phiếu giấy (hạng mục × kỳ), biểu đồ xu hướng,
// bất thường trong tháng. Tháng còn trên máy đọc ngay (cả khi mất mạng); tháng cũ hơn hỏi máy chủ (check.month).
import { bi, biText, esc, api, resMsg, fmtDate, fmtDateTime, nameText, badge } from '../core.js';
import { ICON, $, $$ } from '../ui.js';
import { isWide } from '../shell.js';
import { recs, byId, today, nowMs, shifts, localFrom, weekday, inMyAreas, users, userName, offDay, monthLock, lockChecker, confirmCovers, macCmp } from '../data.js';
import { monthPeriods, periodSpan, fmtNumVi, stdText, stdBounds, numOrNull, effItem, offSkip, tplShifts, isPmItem, pmPlan, tplOffDay, inMonthPer, weekMonday, shortNames } from '../judge.js';
import { stateBadge } from './today.js';

const state = { m: '', ym: '', t: '', shift: '', item: '', day: '' };

export function ymOf(iso) { return iso.slice(0, 7); }

/** Tên người kiểm của lượt (__by) và người ghi từng kết quả (d1.25: người bảo dưỡng ghi thêm vào phiếu người kiểm) */
export function markBy(d, um) {
  // Tên ngắn trong ô bảng: hai người trùng chữ cuối tên thì phân biệt như bản PDF (d1.50)
  const short = shortNames(d.runs.flatMap((r) => [r.checked_by, ...(r.results_json || []).map((x) => x.by)]).filter(Boolean).map((id) => [id, userName(um, id)]));
  d.runs.forEach((r) => {
    r.__by = userName(um, r.checked_by);
    r.__sh = short[r.checked_by] || '';
    (r.results_json || []).forEach((x) => { x.__by = x.by ? userName(um, x.by) : r.__by; x.__sh = x.by ? short[x.by] || '' : r.__sh; });
  });
}
export function addMonths(ym, n) {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) - 1 + n;
  const d = new Date(Date.UTC(y, m, 1));
  return d.toISOString().slice(0, 7);
}
export function ymLabel(ym) { return `${ym.slice(5, 7)}/${ym.slice(0, 4)}`; }

/**
 * Dữ liệu một tháng của một máy: {machine, area, runs, abnormals, missed, confirms, assignments, templates, items, source}
 * items: hạng mục phiên bản hiện tại theo mẫu (Map template_id → [..]) để sắp dòng.
 */
export async function monthData(machineId, ym) {
  const first = ym + '-01';
  // Tháng có ngày cũ hơn số ngày lượt kiểm giữ trên máy (runs_sync_days < 31): hỏi máy chủ, kẻo ngày đầu tháng thành "bỏ sót";
  // mất mạng thì tháng đang chạy vẫn xem phần còn trên máy
  // Máy có biểu tuần (d1.46): tuần đầu tháng có thể kiểm từ cuối tháng trước → tính từ Thứ Hai của tuần đó
  const tplFreq = new Map((await recs('TEMPLATE')).map((t) => [t.template_id, t.frequency]));
  const assignments = (await recs('ASSIGNMENT')).filter((a) => a.machine_id === machineId);
  const from = assignments.some((a) => tplFreq.get(a.template_id) === 'WEEK') ? weekMonday(first) : first;
  let local = from >= localFrom() || (ym === ymOf(today()) && !navigator.onLine);
  // Tháng đã chốt có ảnh chụp lúc chốt (d1.33): hỏi máy chủ khi có mạng — mẫu, gán, lịch nghỉ như bản đã ký
  if (local && navigator.onLine) {
    const m0 = await byId('MACHINE', machineId);
    const lk = m0 ? await monthLock(ym, m0.area_id, machineId) : null;
    if (lk && lk.summary_json && lk.summary_json.fz) local = false;
  }
  if (!local) {
    if (!navigator.onLine) return { ok: false, code: 'NETWORK_ERROR' };
    const r = await api('check.month', { machine_id: machineId, ym }, { retry: true });
    if (!r.ok) return r;
    const d = r.data;
    const items = new Map();
    const add = (ti) => (items.get(ti.template_id) || items.set(ti.template_id, []).get(ti.template_id)).push(ti);
    for (const ti of await recs('TEMPLATE_ITEM')) add(ti);
    for (const ti of d.items || []) add(ti); // hạng mục phiên bản mẫu lúc chốt (máy chỉ giữ phiên bản hiện tại)
    return { ok: true, source: 'server', machine: d.machine, area: d.area, runs: d.runs, abnormals: d.abnormals, missed: d.missed, confirms: d.confirms, assignments: d.assignments, templates: d.templates, items, frz: d.frz || null };
  }
  const mac = await byId('MACHINE', machineId);
  if (!mac) return { ok: false, code: 'NOT_FOUND' };
  const own = (r) => String(r.work_date || '').slice(0, 7) === ym;
  const inPer = (await recs('RUN')).filter((r) => r.machine_id === machineId && inMonthPer(r, ym));
  // Tuần nối hai tháng thuộc cả hai tháng (d1.46); bản ghi có ngày ở tháng kia chỉ giữ khi biểu tuần đó có bảng trong tháng này (dropSpill_ của máy chủ)
  const tplOn = new Set((await recs('TEMPLATE')).filter((t) => t.active).map((t) => t.template_id));
  const weekly = new Set([...inPer.filter(own).map((r) => r.template_id),
    ...(mac.active ? assignments.filter((a) => a.active && tplOn.has(a.template_id) && (!a.start_date || String(a.start_date) <= ym + '-31')).map((a) => a.template_id) : [])]
    .filter((id) => tplFreq.get(id) === 'WEEK'));
  const inM = (r) => own(r) || (weekly.has(r.template_id) && inMonthPer(r, ym));
  const runs = inPer.filter(inM);
  // Lý do bỏ sót của kỳ sau đó đã có lượt kiểm (phiếu gửi muộn, ghi bù — d1.49): kỳ đó không còn bỏ sót
  const ran = new Set(runs.map((r) => r.assignment_id + '|' + r.period_key));
  const tplIds = new Set([...assignments.map((a) => a.template_id), ...runs.map((r) => r.template_id)]);
  const items = new Map();
  for (const ti of await recs('TEMPLATE_ITEM')) if (tplIds.has(ti.template_id)) (items.get(ti.template_id) || items.set(ti.template_id, []).get(ti.template_id)).push(ti);
  return {
    ok: true, source: 'local', machine: mac, area: await byId('AREA', mac.area_id), runs,
    abnormals: (await recs('ABNORMAL')).filter((a) => a.machine_id === machineId && inM(a) && a.status !== 'CANCELLED'),
    missed: (await recs('MISSED')).filter((x) => x.machine_id === machineId && inM(x) && !ran.has(x.assignment_id + '|' + x.period_key)),
    confirms: (await recs('DAY_CONFIRM')).filter((c) => own(c) && confirmCovers(c, mac.area_id, machineId)),
    assignments, templates: (await recs('TEMPLATE')).filter((t) => tplIds.has(t.template_id)), items
  };
}

/** Trạng thái ô của một kỳ: FAIL · WARN · DONE · PARTIAL · MISSED (bỏ sót) · REASON (bỏ sót có lý do) · '' (chưa tới/chưa gán/ngày nghỉ)
 * — cùng quy tắc với bảng của PDF (25_report.js): bỏ sót khi kỳ đã hết, gán mẫu, mẫu và máy còn dùng, kỳ không trước ngày gán,
 * không phải ngày nghỉ theo lịch (mẫu "Nghỉ theo lịch") */
function cellState(run, missedRec, span, asg, per, tpl, mac, off, gone, now) {
  if (run) return run.status === 'PARTIAL' ? 'PARTIAL' : run.fail_count ? 'FAIL' : run.warn_count ? 'WARN' : 'DONE';
  if (missedRec) return 'REASON';
  if (off || gone || span.end > now) return '';
  if (!asg || !asg.active || !tpl || !tpl.active || !mac || !mac.active || (asg.start_date && per.last < asg.start_date)) return '';
  return 'MISSED';
}

/**
 * Mô hình bảng: mỗi (gán mẫu, ca) một bảng: {asg, tpl, shift, rows:[{item_key, name_vi, name_zh, unit, std_vi, input_type, std}], cols:[{key,label,date,last,run,missed,state}],
 * pmRows:[{…, cycle, plan: Set ngày KH}]} — pmRows (d1.25): phần B bảo dưỡng định kỳ (như PDF monthGrid_), không nằm trong rows
 */
export function monthModel(d, ym, { templateId = '', shift = '' } = {}) {
  // Tháng đã chốt: giờ ca lúc chốt, kỳ lúc đó chưa hết (tuần nối sang tháng sau) vẫn để trống (d1.49; như monthGrid_ của máy chủ)
  const sh = (d.frz && d.frz.shifts) || shifts();
  const now = d.frz && d.frz.at ? Math.min(nowMs(), Date.parse(d.frz.at) + nowMs() - Date.now()) : nowMs();
  const out = [];
  // Một mẫu có thể có gán cũ đã ngừng và gán mới: ưu tiên gán đang dùng
  const asgByTpl = new Map();
  d.assignments.forEach((a) => { const o = asgByTpl.get(a.template_id); if (!o || (a.active && !o.active)) asgByTpl.set(a.template_id, a); });
  for (const tpl of d.templates) {
    if (templateId && tpl.template_id !== templateId) continue;
    const asg = asgByTpl.get(tpl.template_id) || null;
    const tRuns = d.runs.filter((r) => r.template_id === tpl.template_id);
    // Như Hồ sơ tháng / PDF (dossierTplsOf_): có lượt kiểm trong tháng, hoặc gán còn dùng (mẫu, máy còn dùng, gán bắt đầu trước hết tháng).
    // Mẫu đã ngừng gán không có lượt kiểm trong tháng thì không có bảng (TB-0014 ra bảng Máy phát dự phòng đã ngừng gán, 19/12/2026)
    if (!tRuns.length && !(asg && asg.active && tpl.active && d.machine && d.machine.active && (!asg.start_date || String(asg.start_date) <= ym + '-31'))) continue;
    const shiftList = tpl.frequency === 'SHIFT' ? tplShifts(tpl, sh) : [''];
    // Ca có lượt kiểm mà mẫu (hoặc giờ ca) đã bỏ ca đó: vẫn hiện
    tRuns.forEach((r) => { if (tpl.frequency === 'SHIFT' && r.shift && !shiftList.includes(String(r.shift))) shiftList.push(String(r.shift)); });
    for (const s of shiftList) {
      if (shift && tpl.frequency === 'SHIFT' && s !== shift) continue;
      const runByKey = new Map(tRuns.filter((r) => tpl.frequency !== 'SHIFT' || String(r.shift) === s).map((r) => [r.period_key, r]));
      const missByKey = new Map(d.missed.filter((m) => m.template_id === tpl.template_id).map((m) => [m.period_key, m]));
      // Ca mẫu (hoặc giờ ca) đã bỏ: chỉ tính phải kiểm tới lần kiểm cuối của ca đó trong tháng (d1.48; như monthGrid_ của máy chủ)
      const goneAfter = tpl.frequency === 'SHIFT' && !tplShifts(tpl, sh).includes(s) ? [...runByKey.values()].reduce((m, r) => (String(r.work_date) > m ? String(r.work_date) : m), '') : null;
      const cols = monthPeriods(tpl.frequency, ym, s).map((p) => {
        const run = runByKey.get(p.key) || null;
        const missed = missByKey.get(p.key) || null;
        const span = periodSpan(tpl.frequency, p, s, sh);
        // 'WEEKLY' | 'HOLIDAY' | 'TET' | '' — tháng đã chốt: lịch nghỉ lúc chốt (d1.33)
        const off = d.frz ? tplOffDay(tpl, p.date, d.frz.cal) : offDay(tpl, p.date);
        return { ...p, shift: s, run, missed, off, state: cellState(run, missed, span, asg, p, tpl, d.machine, off, goneAfter !== null && p.date > goneAfter, now) };
      });
      // Dòng: hạng mục phiên bản hiện tại, thêm hạng mục chỉ có trong lượt cũ
      const rows = [], pmRows = [];
      const plan = pmPlan(tpl);
      const cur = (d.items.get(tpl.template_id) || []).filter((x) => Number(x.revision) === Number(tpl.revision)).sort((a, b) => a.step_no - b.step_no);
      // Hạng mục máy này không có (bỏ ở Tiêu chuẩn riêng) và không có giá trị trong tháng: không có dòng
      const offKeys = new Set();
      const seen = new Set();
      const pmRow = (o, cycle) => ({ ...o, pm: true, cycle, plan: new Set((plan[o.item_key] || []).filter((x) => x.slice(0, 7) === ym && (!asg || !asg.start_date || x >= asg.start_date))) });
      cur.forEach((ti) => {
        const e = effItem(ti, asg ? asg.overrides_json : null); // tiêu chuẩn của máy này (mẫu + tiêu chuẩn riêng)
        if (offSkip(e, tRuns)) { offKeys.add(ti.item_key); return; }
        seen.add(ti.item_key);
        const o = { item_key: ti.item_key, name_vi: ti.name_vi, name_zh: ti.name_zh, unit: e.unit, input_type: ti.input_type, std_vi: stdText(e, 'vi'), std: e };
        if (isPmItem(ti)) pmRows.push(pmRow(o, ti.cycle)); else rows.push(o);
      });
      tRuns.forEach((r) => (r.results_json || []).forEach((x) => {
        if (seen.has(x.item_key) || offKeys.has(x.item_key)) return;
        seen.add(x.item_key);
        const o = { item_key: x.item_key, name_vi: x.name_vi, name_zh: x.name_zh, unit: x.unit, input_type: x.input_type, std_vi: x.std_vi, std: { ...(x.std || {}), input_type: x.input_type } };
        if (x.pm) pmRows.push(pmRow(o, x.cycle || '')); else rows.push(o);
      }));
      // Phần B chỉ việc có kế hoạch trong tháng hoặc đã làm trong tháng, cùng số thứ tự B1, B2… với bản PDF (d1.50)
      const did = new Set(tRuns.flatMap((r) => (r.results_json || []).filter((x) => x.result && x.result !== 'EMPTY').map((x) => x.item_key)));
      out.push({ asg, tpl, shift: s, rows, pmRows: pmRows.filter((r) => r.plan.size || did.has(r.item_key)), cols });
    }
  }
  return out;
}

/** Chữ trong một ô của bảng */
export function cellText(res) {
  if (!res) return '';
  if (res.sym) return res.sym; // ký hiệu như biểu giấy (✓ ✗ △ ○ ● B)
  if (res.input_type === 'PASS_FAIL') return res.pass === true ? '✓' : res.pass === false ? '✗' : '';
  if (res.input_type === 'NUMBER') return res.value === null || res.value === undefined ? '' : fmtNumVi(res.value);
  if (res.input_type === 'THREE_PHASE') return Array.isArray(res.values) ? res.values.map(fmtNumVi).join('/') : '';
  if (res.input_type === 'CHOICE') return String(res.value_text || '').split(' · ')[0];
  if (res.input_type === 'TEXT') return res.text ? '✎' : '';
  return res.value_text || '';
}

/** Kỳ (cột) c có ngày kế hoạch của việc bảo dưỡng row — biểu tuần/tháng: ngày bất kỳ trong kỳ (d1.50) */
export const pmPlanned = (row, c) => [...row.plan].some((x) => x >= c.date && x <= c.last);

/** Bảng hạng mục × kỳ (web, xem trước báo cáo) */
export function gridHtml(g, { clickable = true } = {}) {
  const resBy = g.cols.map((c) => new Map(((c.run && c.run.results_json) || []).map((r) => [r.item_key, r])));
  const t = today();
  const byDay = g.tpl.frequency === 'DAY' || g.tpl.frequency === 'SHIFT'; // dưới số ngày ghi thứ T2…CN
  const tdHead = g.cols.map((c) => `<th class="gc-h${weekday(c.date) === 7 && g.tpl.frequency !== 'WEEK' && g.tpl.frequency !== 'MONTH' ? ' sun' : ''}${c.off ? ' off' : ''}${c.date <= t && c.last >= t ? ' today' : ''}"${c.off ? ` title="${esc(biText('off.' + c.off))}"` : ''}>${esc(c.label)}${byDay ? `<span class="gc-wd">${esc(biText('wd_short.' + weekday(c.date)).split(' · ')[0])}</span>` : ''}</th>`).join('');
  const rowHtml = (row) => `<tr${clickable && (row.input_type === 'NUMBER' || row.input_type === 'THREE_PHASE') ? ` class="trend-row" data-item="${esc(row.item_key)}"` : ''}>
    <th class="gc-item"><span class="vi">${esc(row.name_vi || row.name_zh)}</span>${row.name_zh && row.name_vi ? `<span class="zh">${esc(row.name_zh)}</span>` : ''}</th>
    <td class="gc-std">${esc(row.std_vi || '')}</td>
    ${g.cols.map((c, k) => {
      const r = resBy[k].get(row.item_key);
      if (!r) return `<td class="gc st-${c.state ? c.state.toLowerCase() : 'none'}${!c.run && c.off ? ' off' : ''}">${c.state === 'MISSED' ? '–' : c.state === 'REASON' ? '·' : ''}</td>`;
      const cls = r.result === 'FAIL' ? 'res-fail' : r.result === 'WARN' ? 'res-warn' : r.result === 'OK' ? 'res-ok' : '';
      return `<td class="gc ${cls}" title="${esc((r.value_text || '') + (r.note ? ' — ' + r.note : ''))}">${esc(cellText(r))}</td>`;
    }).join('')}</tr>`;
  // Phần B bảo dưỡng định kỳ (d1.25): ô trắng ngày có kế hoạch, xám ngày khác, ký hiệu khi đã làm; hàng Người bảo dưỡng
  const pmRows = g.pmRows || [];
  const pmHtml = !pmRows.length ? '' : `<tr class="grid-sec"><td colspan="${g.cols.length + 2}">${bi('pm.sec_b')}</td></tr>
    ${pmRows.map((row, n) => `<tr class="pm-row"><th class="gc-item"><span class="vi">B${n + 1}. ${esc(row.name_vi || row.name_zh)}</span>${row.name_zh && row.name_vi ? `<span class="zh">${esc(row.name_zh)}</span>` : ''}</th>
      <td class="gc-std">${row.cycle ? bi('cycle.' + row.cycle) + (row.std_vi ? ' · ' : '') : ''}${esc(row.std_vi || '')}</td>
      ${g.cols.map((c, k) => {
        const r = resBy[k].get(row.item_key);
        if (r && r.result && r.result !== 'EMPTY') {
          const cls = r.result === 'FAIL' ? 'res-fail' : r.result === 'WARN' ? 'res-warn' : 'res-ok';
          return `<td class="gc ${cls}" title="${esc((r.value_text || '') + (r.__by ? ' — ' + r.__by : '') + (r.note ? ' — ' + r.note : ''))}">${esc(cellText(r))}</td>`;
        }
        const on = pmPlanned(row, c);
        return `<td class="gc${on ? ' pm-plan' : ' gc-pm-off'}"${on ? ` title="${esc(biText('pm.plan_on', { D: fmtDate([...row.plan].find((x) => x >= c.date && x <= c.last)) }))}"` : ''}></td>`;
      }).join('')}</tr>`).join('')}
    <tr class="gc-foot"><th class="gc-item" colspan="2">${bi('rpt.row_maint')}</th>${g.cols.map((c, k) => `<td class="gc">${esc([...new Set(pmRows.map((row) => resBy[k].get(row.item_key)).filter((r) => r && r.result && r.result !== 'EMPTY').map((r) => r.__sh || ''))].join(' '))}</td>`).join('')}</tr>`;
  return `<div class="table-wrap grid-wrap"><table class="tbl mgrid">
    <thead><tr><th class="gc-item">${bi('rpt.col_item')}</th><th class="gc-std">${bi('rpt.col_std')}</th>${tdHead}</tr></thead>
    <tbody>${g.rows.map(rowHtml).join('')}
      <tr class="gc-foot"><th class="gc-item" colspan="2">${bi('rpt.row_checker')}</th>${g.cols.map((c) => `<td class="gc${!c.run && c.off ? ' off' : ''}">${c.run ? esc(c.run.__sh || '') : ''}</td>`).join('')}</tr>
      ${pmHtml}
    </tbody></table></div>`;
}

/** Cuộn bảng tới cột hôm nay (tháng đang chạy, màn hẹp không thấy hết 31 cột) */
export function scrollGridsToToday(root) {
  root.querySelectorAll('.grid-wrap').forEach((w) => {
    const th = w.querySelector('.gc-h.today');
    if (th && w.scrollWidth > w.clientWidth) w.scrollLeft = Math.max(0, th.offsetLeft - w.clientWidth * 0.6);
  });
}

/** Biểu đồ xu hướng một hạng mục số: đường giá trị, dải tiêu chuẩn, điểm tô theo kết quả (chạm để xem số) */
export function trendSvg(g, itemKey) {
  const row = g.rows.find((r) => r.item_key === itemKey);
  if (!row) return '';
  const pts = [];
  g.cols.forEach((c, k) => {
    const r = c.run && (c.run.results_json || []).find((x) => x.item_key === itemKey);
    if (!r) return;
    let v = null;
    if (r.input_type === 'NUMBER') v = numOrNull(r.value);
    else if (Array.isArray(r.values)) { const a = r.values.map(numOrNull).filter((x) => x !== null); v = a.length ? Math.max(...a) : null; }
    if (v !== null) pts.push({ k, v, res: r.result, label: c.label, text: r.value_text, date: c.date });
  });
  if (!pts.length) return `<p class="muted small">${bi('month.trend_none')}</p>`;
  const b = stdBounds(row.std || {});
  const W = 640, H = 200, L = 44, R = 12, T = 12, B = 26;
  const vals = pts.map((p) => p.v).concat([b.min, b.max].filter((x) => x !== null));
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12;
  lo -= pad; hi += pad;
  const n = g.cols.length;
  const x = (k) => L + (n <= 1 ? 0 : (k / (n - 1)) * (W - L - R));
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
  const band = b.min !== null || b.max !== null
    ? `<rect class="tr-band" x="${L}" y="${y(b.max !== null ? b.max : hi).toFixed(1)}" width="${W - L - R}" height="${(y(b.min !== null ? b.min : lo) - y(b.max !== null ? b.max : hi)).toFixed(1)}"/>` : '';
  const lim = [b.min, b.max].filter((v) => v !== null).map((v) => `<line class="tr-lim" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="tr-lim-t" x="${W - R}" y="${(y(v) - 4).toFixed(1)}" text-anchor="end">${esc(fmtNumVi(v))}</text>`).join('');
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.k).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const xl = g.cols.map((c, k) => (k % Math.max(1, Math.ceil(n / 10)) === 0 || k === n - 1 ? `<text class="tr-ax" x="${x(k).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(c.label)}</text>` : '')).join('');
  return `<figure class="trend">
    <figcaption><strong>${esc(row.name_vi || row.name_zh)}</strong>${row.name_zh && row.name_vi ? ` <span class="zh">${esc(row.name_zh)}</span>` : ''}${row.unit ? ` <span class="muted">(${esc(row.unit)})</span>` : ''}
      ${row.std_vi ? `<span class="muted small"> · ${bi('chk.std')}: ${esc(row.std_vi)}</span>` : ''}${row.input_type === 'THREE_PHASE' ? `<span class="muted small"> · ${bi('month.trend_max_phase')}</span>` : ''}</figcaption>
    <svg viewBox="0 0 ${W} ${H}" class="trend-svg" role="img" aria-label="${esc(biText('month.trend_aria', { N: pts.length }))}">
      ${ticks.map((t) => `<line class="tr-grid" x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text class="tr-ax" x="${L - 6}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${esc(fmtNumVi(Math.round(t * 100) / 100))}</text>`).join('')}
      ${band}${lim}
      <path class="tr-line" d="${path}"/>
      ${pts.map((p) => `<g class="tr-pt" data-tip="${esc(`${p.label} · ${fmtDate(p.date)}: ${p.text || fmtNumVi(p.v)} — ${biText('res.' + p.res)}`)}">
        <circle class="tr-hit" cx="${x(p.k).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="12"/>
        <circle class="tr-dot res-${String(p.res).toLowerCase()}" cx="${x(p.k).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4.5"/></g>`).join('')}
      ${xl}
    </svg>
    <div class="trend-tip muted small" aria-live="polite">${bi('month.trend_tap')}</div>
  </figure>`;
}

function wireTrend(root) {
  $$('.trend', root).forEach((fig) => {
    const tip = $('.trend-tip', fig);
    $$('.tr-pt', fig).forEach((g) => {
      const show = () => { tip.textContent = g.dataset.tip; $$('.tr-pt.on', fig).forEach((x) => x.classList.remove('on')); g.classList.add('on'); };
      g.addEventListener('mouseenter', show);
      g.addEventListener('click', show);
    });
  });
}

/**
 * Máy trong ô chọn của Bảng tháng (d1.60) và Báo cáo (d1.59): máy đang dùng có biểu đang gán, biểu còn dùng; xếp sau là máy đã ngừng
 * (gán, biểu hoặc máy) mà tháng xem còn hồ sơ — có lượt kiểm trên máy, tháng đã chốt, hoặc tháng cũ hơn phần lượt kiểm giữ trên máy
 * (chưa biết, máy chủ trả lời). Máy đang mở (`keep`) luôn có. Trước đây máy từng gán một lần là nằm mãi trong danh sách (TB-0006, 25/12/2026).
 */
export async function monthMachines(ym, keep = '') {
  const asg = await recs('ASSIGNMENT');
  const tplOn = new Set((await recs('TEMPLATE')).filter((t) => t.active).map((t) => t.template_id));
  const live = new Set(asg.filter((a) => a.active && tplOn.has(a.template_id)).map((a) => a.machine_id));
  const had = new Set(asg.filter((a) => !a.start_date || String(a.start_date) <= ym + '-31').map((a) => a.machine_id));
  const ran = new Set((await recs('RUN')).filter((r) => inMonthPer(r, ym)).map((r) => r.machine_id));
  const old = weekMonday(ym + '-01') < localFrom(), locked = await lockChecker();
  const isLive = (m) => !!m.active && live.has(m.machine_id);
  return (await recs('MACHINE')).filter((m) => inMyAreas(m.area_id) && (isLive(m) || m.machine_id === keep || ran.has(m.machine_id) ||
    (had.has(m.machine_id) && (old || !!locked(ym, m.area_id, m.machine_id)))))
    .sort((a, b) => (isLive(b) - isLive(a)) || macCmp(a, b));
}

let renderNo = 0; // bấm chuyển tháng / máy nhanh: lần vẽ trước hỏi máy chủ xong muộn thì bỏ (d1.50)

export async function renderMonth(view, { shell, query }) {
  const my = ++renderNo;
  shell.setScreen({ title: 'nav.month', wide: true });
  if (query.m) state.m = query.m;
  if (query.ym && /^\d{4}-\d{2}$/.test(query.ym)) state.ym = query.ym;
  if (!state.ym) state.ym = ymOf(today());
  const choices = await monthMachines(state.ym, state.m);
  if (!state.m || !choices.some((m) => m.machine_id === state.m)) state.m = query.m || (choices.length ? choices[0].machine_id : '');
  if (!state.m) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('month.no_machine')}</p></div>`; return; }
  const ym = state.ym;
  const again = () => renderMonth(view, { shell, query: {} });
  const go = (patch) => { Object.assign(state, patch); again(); };
  const um = await users();
  // Tháng đã chốt (d1.22): nhãn "Đã chốt" cạnh tháng, không còn nút Kiểm bù
  const ml = await monthLock(ym, (choices.find((m) => m.machine_id === state.m) || {}).area_id, state.m);
  const head = `<div class="month-bar">
      <select class="inp sel" id="mo-m" aria-label="${esc(biText('rpt.machine'))}">${choices.map((m) => `<option value="${esc(m.machine_id)}"${m.machine_id === state.m ? ' selected' : ''}>${esc(m.machine_code)} · ${esc(nameText(m))}</option>`).join('')}</select>
      <div class="month-nav"><button type="button" class="icon-btn" id="mo-prev" aria-label="${esc(biText('month.prev'))}">${ICON.back}</button>
        <strong>${bi('period.month', { M: ymLabel(ym) })}</strong>${ml ? ` <span class="badge t-navy lock-badge" title="${esc(biText('lock.badge_title', { D: fmtDate(ml.locked_at) }))}">${ICON.lock}${bi('lock.badge')}</span>` : ''}
        <button type="button" class="icon-btn" id="mo-next" aria-label="${esc(biText('month.next'))}"${ym >= ymOf(today()) ? ' disabled' : ''}>${ICON.chevron}</button></div>
    </div>`;
  view.innerHTML = head + '<div class="loading"><div class="spinner small"></div></div>';
  const wireHead = () => {
    $('#mo-m', view).addEventListener('change', (e) => go({ m: e.target.value, t: '', shift: '', item: '', day: '' }));
    $('#mo-prev', view).addEventListener('click', () => go({ ym: addMonths(ym, -1), day: '' }));
    $('#mo-next', view).addEventListener('click', () => go({ ym: addMonths(ym, 1), day: '' }));
  };
  wireHead();
  const d = await monthData(state.m, ym);
  if (my !== renderNo) return;
  if (!d.ok) {
    view.innerHTML = head + `<div class="card empty-state"><p class="muted">${d.code === 'NETWORK_ERROR' ? bi('month.need_network') : esc(resMsg(d))}</p></div>`;
    wireHead();
    return;
  }
  markBy(d, um);
  const model = monthModel(d, ym);
  const t = today();
  const srcNote = (d.source === 'server' ? `<p class="muted small">${bi('month.from_server')}</p>` : '') +
    (d.frz ? `<p class="muted small frz-note">${ICON.lock}${bi('lock.frozen_note', { D: fmtDate(d.frz.at) })}</p>` : '');
  if (!model.length) {
    view.innerHTML = head + `<div class="card empty-state"><p class="muted">${bi('month.no_data')}</p><a class="btn small" href="#/m/${encodeURIComponent(state.m)}">${bi('check.machine')}</a></div>`;
    wireHead();
    return;
  }
  const abn = d.abnormals.slice().sort((a, b) => String(b.work_date).localeCompare(String(a.work_date)));
  const abnHtml = `<section class="card"><h2>${bi('rpt.abnormals')} <span class="muted">${abn.length}</span></h2>
    ${abn.length ? `<div class="abn-list">${abn.map((a) => `<div class="abn-row">
      <div class="abn-top"><span>${esc(fmtDate(a.work_date))}${a.shift ? ' · ' + bi('shift.n', { N: a.shift }) : ''}</span>${a.status === 'RESOLVED' ? `<span class="badge t-green">${bi('abn_status.RESOLVED')}</span>` : `<span class="badge t-red">${bi('abn_status.OPEN')}</span>`}</div>
      <div><strong>${esc(a.item_name_vi || a.item_name_zh)}</strong>: ${esc(a.value_text)} <span class="muted small">(${bi('chk.std')}: ${esc(a.std_text)})</span></div>
      ${a.note ? `<div class="muted small">${esc(a.note)}</div>` : ''}
      ${a.status === 'RESOLVED' ? `<div class="small">${bi('pend.resolution')}: ${esc([a.resolution_vi, a.resolution_zh].filter(Boolean).join(' · '))} — ${esc(userName(um, a.resolved_by))}</div>` : ''}</div>`).join('')}</div>` : `<p class="muted">${bi('month.no_abn')}</p>`}</section>`;

  if (isWide()) {
    // Web: chọn mẫu + ca (một bảng), biểu đồ xu hướng, bất thường
    const tabs = model.map((g, i) => ({ i, key: g.tpl.template_id + '|' + g.shift, label: `${nameText(g.tpl)}${g.shift ? ' · ' + biText('shift.n', { N: g.shift }) : ''}` }));
    let cur = tabs.find((x) => x.key === state.t + '|' + state.shift) || tabs[0];
    const g = model[cur.i];
    const runsN = g.cols.filter((c) => c.run).length, due = g.cols.filter((c) => c.state).length;
    const failN = g.cols.reduce((s, c) => s + (c.run ? c.run.fail_count || 0 : 0), 0), warnN = g.cols.reduce((s, c) => s + (c.run ? c.run.warn_count || 0 : 0), 0);
    const missN = g.cols.filter((c) => c.state === 'MISSED').length;
    if (!state.item || !g.rows.some((r) => r.item_key === state.item)) { const fr = g.rows.find((r) => r.input_type === 'NUMBER' || r.input_type === 'THREE_PHASE'); state.item = fr ? fr.item_key : ''; }
    view.innerHTML = head + srcNote + `
      ${tabs.length > 1 ? `<div class="chips">${tabs.map((x) => `<button type="button" class="chip${x === cur ? ' on' : ''}" data-tab="${esc(x.key)}">${esc(x.label)}</button>`).join('')}</div>` : ''}
      <div class="kpis small-kpis">
        <div class="kpi"><span class="kpi-label">${bi('rpt.tile_runs')}</span><span class="kpi-value">${runsN}/${due}</span></div>
        <div class="kpi"><span class="kpi-label">${bi('rpt.tile_fail')}</span><span class="kpi-value t-red-text">${failN}</span></div>
        <div class="kpi"><span class="kpi-label">${bi('rpt.tile_warn')}</span><span class="kpi-value t-amber-text">${warnN}</span></div>
        <div class="kpi"><span class="kpi-label">${bi('month.missed')}</span><span class="kpi-value">${missN}</span></div>
      </div>
      <section class="card"><div class="row between"><h2>${esc(nameText(g.tpl))}${g.shift ? ' · ' + bi('shift.name' + g.shift) : ''}</h2>
        <a class="btn small" href="#/reports?m=${encodeURIComponent(state.m)}&ym=${ym}">${ICON.reports}<span>${bi('nav.reports')}</span></a></div>
        <p class="muted small">${bi('rpt.legend')}</p>${gridHtml(g)}</section>
      ${state.item ? `<section class="card">${trendSvg(g, state.item)}<p class="muted small">${bi('month.trend_pick')}</p></section>` : ''}
      ${abnHtml}`;
    wireHead();
    $$('[data-tab]', view).forEach((b) => b.addEventListener('click', () => { const [tt, ss] = b.dataset.tab.split('|'); go({ t: tt, shift: ss, item: '' }); }));
    $$('.trend-row', view).forEach((tr) => tr.addEventListener('click', () => go({ item: tr.dataset.item })));
    $$('.trend-row', view).forEach((tr) => tr.classList.toggle('on', tr.dataset.item === state.item));
    wireTrend(view);
    scrollGridsToToday(view);
    return;
  }

  // iPhone: lịch tháng, mỗi ngày tô theo kết quả xấu nhất trong ngày; chạm ngày xem chi tiết
  const byDay = new Map();
  const rank = { FAIL: 5, MISSED: 4, PARTIAL: 3, WARN: 2, REASON: 1, DONE: 0 };
  for (const g of model) {
    if (g.tpl.frequency !== 'SHIFT' && g.tpl.frequency !== 'DAY') continue;
    for (const c of g.cols) {
      if (!c.state) continue;
      const x = byDay.get(c.date) || { worst: null, list: [] };
      x.list.push({ g, c });
      if (x.worst === null || rank[c.state] > rank[x.worst]) x.worst = c.state;
      byDay.set(c.date, x);
    }
  }
  // Ngày nghỉ theo lịch của các mẫu theo ca/ngày đang gán (lễ, Tết, nghỉ hằng tuần): ô xám
  const offOf = (iso) => { for (const g of model) { const c = g.cols.find((z) => z.date === iso && z.off); if (c && (g.tpl.frequency === 'SHIFT' || g.tpl.frequency === 'DAY')) return c.off; } return ''; };
  const y = Number(ym.slice(0, 4)), mo = Number(ym.slice(5, 7));
  const n = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const lead = weekday(ym + '-01') - 1;
  if (!state.day || ymOf(state.day) !== ym) state.day = ym === ymOf(t) ? t : ym + '-01';
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span class="cal-cell blank"></span>');
  for (let k = 1; k <= n; k++) {
    const iso = `${ym}-${String(k).padStart(2, '0')}`;
    const x = byDay.get(iso);
    const offK = offOf(iso);
    const st = x ? x.worst.toLowerCase() : offK ? 'offday' : (iso > t ? 'future' : 'none');
    const dots = x ? x.list.filter((e) => e.c.shift).map((e) => `<i class="dot st-${e.c.state.toLowerCase()}"></i>`).join('') : '';
    cells.push(`<button type="button" class="cal-cell st-${st}${iso === state.day ? ' sel' : ''}${iso === t ? ' today' : ''}" data-day="${iso}"><span class="cal-n">${k}</span><span class="cal-dots">${dots}</span></button>`);
  }
  // Chi tiết ngày đang chọn + các mẫu tuần/tháng
  const sel = byDay.get(state.day);
  const dayRows = (sel ? sel.list : []).map(({ g, c }) => {
    const r = c.run;
    const st = c.state === 'MISSED' ? '<span class="badge t-grey">' + bi('state.MISSED') + '</span>' : c.state === 'REASON' ? '<span class="badge t-grey">' + bi('state.REASON') + '</span>' : stateBadge(r.status === 'PARTIAL' ? { key: 'PARTIAL', filled: r.filled_count, total: r.total_count } : r.fail_count ? { key: 'FAIL', n: r.fail_count } : r.warn_count ? { key: 'WARN', n: r.warn_count } : { key: 'DONE' });
    const fails = r ? (r.results_json || []).filter((x) => x.result === 'FAIL' || x.result === 'WARN') : [];
    // Bảo dưỡng trong ngày: việc đã làm (ký hiệu, người làm) và việc có kế hoạch chưa làm
    const pmDone = r ? (r.results_json || []).filter((x) => x.pm && x.result && x.result !== 'EMPTY') : [];
    const pmLeft = (g.pmRows || []).filter((row) => row.plan.has(c.date) && !pmDone.some((x) => x.item_key === row.item_key));
    const pmLine = pmDone.length || pmLeft.length ? `<div class="small">${bi('pm.short')}: ${pmDone.map((x) => `${esc(x.sym || cellText(x))} ${esc(x.name_vi || x.name_zh)} (${esc(x.__by || '')})`).join(', ')}${pmLeft.length ? `${pmDone.length ? ' · ' : ''}<span class="t-amber-text">${bi('pm.planned_left', { L: pmLeft.map((row) => row.name_vi || row.name_zh).join(', ') })}</span>` : ''}</div>` : '';
    const href = g.asg ? `#/check/${encodeURIComponent(g.asg.assignment_id)}?d=${c.date}${c.shift ? '&s=' + c.shift : ''}` : '';
    return `<div class="day-run">
      <div class="row between"><strong>${esc(nameText(g.tpl))}${c.shift ? ' · ' + bi('shift.name' + c.shift) : ''}</strong>${st}</div>
      ${r ? `<div class="muted small">${esc(r.__by || '')} · ${esc(fmtDateTime(r.checked_at))} · ${bi('chk.filled_n', { N: r.filled_count, M: r.total_count })}</div>` : ''}
      ${c.missed ? `<div class="muted small">${bi('pend.reason')}: ${esc([c.missed.reason_vi, c.missed.reason_zh].filter(Boolean).join(' · '))}</div>` : ''}
      ${pmLine}
      ${fails.map((x) => `<div class="small ${x.result === 'FAIL' ? 't-red-text' : 't-amber-text'}">${esc(x.name_vi || x.name_zh)}: ${esc(x.value_text)} (${esc(x.std_vi || '')})${x.note ? ' — ' + esc(x.note) : ''}</div>`).join('')}
      ${href && (r || (c.state === 'MISSED' && !ml)) ? `<a class="btn tiny" href="${href}">${bi(r ? 'month.open_run' : 'month.backfill')}</a>` : ''}
    </div>`;
  }).join('');
  const longer = model.filter((g) => g.tpl.frequency === 'WEEK' || g.tpl.frequency === 'MONTH').map((g) => `<section class="card"><h3>${esc(nameText(g.tpl))} · ${bi('freq.' + g.tpl.frequency)}</h3>
    <div class="per-row">${g.cols.map((c) => `<span class="per-cell st-${(c.state || 'none').toLowerCase()}" title="${esc(c.label)}">${esc(c.label)}</span>`).join('')}</div></section>`).join('');
  view.innerHTML = head + srcNote + `<section class="card cal-card">
      <div class="cal-grid cal-head">${[1, 2, 3, 4, 5, 6, 7].map((w) => `<span>${bi('wd_short.' + w)}</span>`).join('')}</div>
      <div class="cal-grid">${cells.join('')}</div>
      <div class="cal-legend small"><span><i class="dot st-done"></i>${bi('res.OK')}</span><span><i class="dot st-warn"></i>${bi('res.WARN')}</span><span><i class="dot st-fail"></i>${bi('res.FAIL')}</span><span><i class="dot st-missed"></i>${bi('state.MISSED')}</span>${model.some((g) => g.cols.some((c) => c.off)) ? `<span><i class="dot st-offday"></i>${bi('off.legend')}</span>` : ''}</div>
    </section>
    <section class="card"><h2>${bi('weekday.' + weekday(state.day))} ${esc(fmtDate(state.day))}${offOf(state.day) ? ' ' + badge('off.' + offOf(state.day)) : ''}</h2>${dayRows || `<p class="muted">${bi(offOf(state.day) ? 'month.day_off' : 'month.day_none')}</p>`}</section>
    ${longer}${abnHtml}`;
  wireHead();
  $$('[data-day]', view).forEach((b) => b.addEventListener('click', () => go({ day: b.dataset.day })));
}

