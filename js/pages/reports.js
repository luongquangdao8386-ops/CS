// Báo cáo: phiếu kiểm tra tháng của một máy (như phiếu giấy) có logo công ty — xem trước, tải PDF (máy chủ dựng),
// tải Excel (dựng trên máy, dùng được cả khi mất mạng với tháng còn trên máy)
import { bi, biText, esc, api, resMsg, fmtDate, fmtDateTime, nameText, b64ToBytes, session } from '../core.js';
import { ICON, toast, dialog, $ } from '../ui.js';
import { recs, mapOf, today, weekday, inMyAreas, users, userName, can, macCmp } from '../data.js';
import { busy } from '../form.js';
import { shareFileNow } from '../media.js';
import { loadXlsx, workbookFile } from '../xlsx.js';
import { pmPlan } from '../judge.js';
import { meDue } from '../me-pm.js';
import { reportLogo, logoBytes, logoSize } from '../report-logo.js';
import { monthData, monthModel, gridHtml, cellText, ymOf, addMonths, ymLabel, scrollGridsToToday, markBy } from './month.js';

const f = { m: '', ym: '', t: '', shift: '' };

/**
 * Thẻ đầu màn Báo cáo: Thiết bị (phiếu kiểm tra tháng của một máy) · Điện nước (báo cáo tháng điện nước, d1.10, khi có đồng hồ) ·
 * Hồ sơ tháng (in cả tập, d1.20, Trưởng bộ phận trở lên). Chỉ một thẻ thì không hiện.
 */
export function reportTabs(active, { ut = true, ds = false, pm = false } = {}) {
  const tab = (k, href, label) => `<a class="seg${active === k ? ' on' : ''}" href="${href}" role="tab" aria-selected="${active === k}" id="rpt-tab-${k}">${bi(label)}</a>`;
  if (!ut && !ds && !pm) return '';
  return `<div class="segs mr-seg no-print" role="tablist">${tab('mac', '#/reports', 'mr.nav_machines')}${pm ? tab('pm', '#/reports/pm', 'pmr.nav') : ''}${ut ? tab('ut', '#/reports/utilities', 'mr.nav') : ''}${ds ? tab('ds', '#/reports/dossier', 'ds.nav') : ''}</div>`;
}

/** Thẻ theo dữ liệu trên máy: Điện nước khi có đồng hồ khu vực mình, Hồ sơ tháng khi được in cả tập,
 * Kế hoạch – Thực hiện (d1.25) khi có mẫu đang dùng có lịch bảo dưỡng */
export async function reportTabsFor(active) {
  // Thẻ Kế hoạch – Thực hiện: có biểu có lịch bảo dưỡng, hoặc đã nối M&E (d1.32: có phần việc làm ở M&E)
  const me = await meDue({ refresh: false });
  const pm = (await recs('TEMPLATE')).some((t) => t.active && Object.keys(pmPlan(t)).length) || !!(me && me.linked && me.plans.length);
  return reportTabs(active, { ut: (await recs('METER')).some((m) => inMyAreas(m.area_id)), ds: await can('dossier.start'), pm });
}

export async function renderReports(view, { shell, query }) {
  shell.setScreen({ title: 'nav.reports', wide: true });
  const tabs = await reportTabsFor('mac');
  if (query.m) f.m = query.m;
  if (query.ym && /^\d{4}-\d{2}$/.test(query.ym)) f.ym = query.ym;
  if (!f.ym) f.ym = ymOf(today());
  const asgAll = await recs('ASSIGNMENT');
  const withAsg = new Set(asgAll.map((a) => a.machine_id));
  const macs = (await recs('MACHINE')).filter((m) => withAsg.has(m.machine_id) && inMyAreas(m.area_id))
    .sort(macCmp);
  // Biểu theo hệ (d1.41): các máy cùng khu vực có cùng biểu (≥ 2 máy) — một biểu cho cả hệ
  const systems = await systemList(macs, asgAll);
  if (query.s) f.m = 'sys:' + query.s;
  const isSys = f.m.startsWith('sys:');
  if (isSys ? !systems.some((x) => x.key === f.m) : (!f.m || !macs.some((m) => m.machine_id === f.m))) f.m = macs.length ? macs[0].machine_id : '';
  if (!f.m) { view.innerHTML = `${tabs}<div class="card empty-state"><p class="muted">${bi('month.no_machine')}</p></div>`; return; }
  const again = () => renderReports(view, { shell, query: {} });
  const opt = (v, label) => `<option value="${esc(v)}"${v === f.m ? ' selected' : ''}>${esc(label)}</option>`;
  const macSelect = `<select class="inp sel" id="rp-m" aria-label="${esc(biText('rpt.machine'))}">${systems.length
    ? `<optgroup label="${esc(biText('rp.by_system'))}">${systems.map((x) => opt(x.key, x.label)).join('')}</optgroup><optgroup label="${esc(biText('rp.by_machine'))}">${macs.map((m) => opt(m.machine_id, `${m.machine_code} · ${nameText(m)}`)).join('')}</optgroup>`
    : macs.map((m) => opt(m.machine_id, `${m.machine_code} · ${nameText(m)}`)).join('')}</select>`;
  if (f.m.startsWith('sys:')) { await renderSystem(view, { tabs, macSelect, sys: systems.find((x) => x.key === f.m), again }); return; }
  const tpls = (await recs('TEMPLATE')).filter((t) => asgAll.some((a) => a.machine_id === f.m && a.template_id === t.template_id));
  const head = `${tabs}<div class="toolbar rp-filters">
      ${macSelect}
      <div class="month-nav"><button type="button" class="icon-btn" id="rp-prev" aria-label="${esc(biText('month.prev'))}">${ICON.back}</button>
        <strong>${bi('period.month', { M: ymLabel(f.ym) })}</strong>
        <button type="button" class="icon-btn" id="rp-next" aria-label="${esc(biText('month.next'))}"${f.ym >= ymOf(today()) ? ' disabled' : ''}>${ICON.chevron}</button></div>
      ${tpls.length > 1 ? `<select class="inp sel" id="rp-t"><option value="">${esc(biText('rp.all_templates'))}</option>${tpls.map((t) => `<option value="${esc(t.template_id)}"${t.template_id === f.t ? ' selected' : ''}>${esc(nameText(t))}</option>`).join('')}</select>` : ''}
      <div class="row"><button type="button" class="btn small primary" id="rp-pdf">${ICON.file}<span>${bi('rp.pdf')}</span></button>
        <button type="button" class="btn small" id="rp-xlsx">${ICON.excel}<span>${bi('rp.excel')}</span></button></div>
    </div>`;
  view.innerHTML = head + '<div class="loading"><div class="spinner small"></div></div>';
  const wire = () => {
    $('#rp-m', view).addEventListener('change', (e) => { f.m = e.target.value; f.t = ''; again(); });
    $('#rp-prev', view).addEventListener('click', () => { f.ym = addMonths(f.ym, -1); again(); });
    $('#rp-next', view).addEventListener('click', () => { f.ym = addMonths(f.ym, 1); again(); });
    const ts = $('#rp-t', view);
    if (ts) ts.addEventListener('change', (e) => { f.t = e.target.value; again(); });
  };
  wire();
  const d = await monthData(f.m, f.ym);
  if (!d.ok) {
    view.innerHTML = head + `<div class="card empty-state"><p class="muted">${d.code === 'NETWORK_ERROR' ? bi('month.need_network') : esc(resMsg(d))}</p></div>`;
    wire();
    return;
  }
  const um = await users();
  markBy(d, um);
  const model = monthModel(d, f.ym, { templateId: f.t });
  const logo = await reportLogo().catch(() => null);
  const checkers = [...new Set(d.runs.map((r) => r.__by).filter(Boolean))];
  const abn = d.abnormals.slice().sort((a, b) => String(a.work_date).localeCompare(String(b.work_date)));
  const missedRows = model.flatMap((g) => g.cols.filter((c) => c.state === 'REASON').map((c) => ({ g, c })));
  const tiles = (() => {
    const cols = model.flatMap((g) => g.cols);
    const due = cols.filter((c) => c.state).length, done = cols.filter((c) => c.run).length;
    return { due, done, rate: due ? Math.round(done / due * 100) : 0, fail: d.runs.reduce((s, r) => s + (r.fail_count || 0), 0), warn: d.runs.reduce((s, r) => s + (r.warn_count || 0), 0) };
  })();
  const formCodes = [...new Set(model.map((g) => String(g.tpl.form_code || '').trim()).filter(Boolean))];
  view.innerHTML = head + `
    ${d.source === 'server' ? `<p class="muted small">${bi('month.from_server')}</p>` : ''}
    ${logo ? '' : `<p class="muted small">${bi('rp.no_logo')}${session.user && Number(session.user.role_level) >= 4 ? ` <a href="#/admin/report-logo">${bi('admin.report_logo')}</a>` : ''}</p>`}
    <div class="paper rp-paper">
      <div class="paper-head">${logo ? `<img class="paper-logo" src="${esc(logo.url)}" alt="">` : ''}
        <div class="paper-title"><div class="pt-vi">${esc(String(d.machine.name_vi || d.machine.name_zh || d.machine.machine_code).toUpperCase())}</div>${d.machine.name_vi && d.machine.name_zh ? `<div class="pt-zh">${esc(d.machine.name_zh)}</div>` : ''}</div>
        <div class="paper-meta-r small">${formCodes.length ? `${bi('rpt.form_code')}: <strong>${esc(formCodes.join(', '))}</strong><br>` : ''}${bi('rpt.month')}: <strong>${esc(ymLabel(f.ym))}</strong><br>${bi('rpt.generated_at')}: ${esc(fmtDateTime(new Date().toISOString()))}</div></div>
      <div class="paper-meta small"><span>${bi('rpt.machine')}: <strong>${esc(d.machine.machine_code)} · ${esc(nameText(d.machine))}</strong></span>
        <span>${bi('rpt.area')}: <strong>${esc(nameText(d.area) || '—')}</strong></span>${d.machine.model ? `<span>${bi('mac.model')}: ${esc(d.machine.model)}</span>` : ''}</div>
      <div class="paper-sumline small"><span>${bi('rpt.tile_runs')}: <strong>${tiles.done}/${tiles.due}</strong></span>
        <span>${bi('rpt.tile_rate')}: <strong>${tiles.rate} %</strong></span>
        <span>${bi('rpt.tile_fail')}: <strong class="${tiles.fail ? 't-red-text' : ''}">${tiles.fail}</strong></span>
        <span>${bi('rpt.tile_warn')}: <strong class="${tiles.warn ? 't-amber-text' : ''}">${tiles.warn}</strong></span></div>
      ${model.map((g) => `${model.length > 1 ? `<h3 class="paper-sec">${esc(nameText(g.tpl))}${g.shift ? ' · ' + bi('shift.name' + g.shift) : ''} <span class="muted small">(${esc(g.tpl.template_code)}${g.tpl.form_code ? ' · ' + esc(g.tpl.form_code) : ''} · ${bi('freq_each.' + g.tpl.frequency)})</span></h3>` : ''}${gridHtml(g, { clickable: false })}`).join('') || `<p class="muted">${bi('month.no_data')}</p>`}
      <p class="muted small">${bi('rpt.legend')}</p>
      <div id="rp-me"></div>
      <h3 class="paper-sec">${bi('rpt.abnormals')}</h3>
      ${abn.length ? `<div class="table-wrap"><table class="tbl paper-tbl"><thead><tr><th>${bi('rp.date')}</th><th>${bi('rpt.col_item')}</th><th>${bi('pend.value')}</th><th>${bi('rpt.col_std')}</th><th>${bi('chk.note')}</th><th>${bi('pend.resolution')}</th></tr></thead>
        <tbody>${abn.map((a) => `<tr><td>${esc(fmtDate(a.work_date))}${a.shift ? ' · ' + esc(biText('shift.n', { N: a.shift })) : ''}</td><td>${esc(a.item_name_vi || a.item_name_zh)}</td><td class="t-red-text">${esc(a.value_text)}</td><td>${esc(a.std_text)}</td><td>${esc(a.note || '')}</td>
          <td>${a.status === 'RESOLVED' ? esc([a.resolution_vi, a.resolution_zh].filter(Boolean).join(' · ')) + ` <span class="muted small">(${esc(userName(um, a.resolved_by))})</span>` : `<span class="badge t-red">${bi('abn_status.OPEN')}</span>`}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted small">${bi('month.no_abn')}</p>`}
      ${missedRows.length ? `<h3 class="paper-sec">${bi('rp.missed_reasons')}</h3><div class="table-wrap"><table class="tbl paper-tbl"><tbody>${missedRows.map(({ g, c }) => `<tr><td>${esc(fmtDate(c.date))}${c.shift ? ' · ' + esc(biText('shift.n', { N: c.shift })) : ''}</td><td>${esc(nameText(g.tpl))}</td><td>${esc([c.missed.reason_vi, c.missed.reason_zh].filter(Boolean).join(' · '))}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <div class="paper-sign">
        <div><div>${bi('rpt.checkers')}</div><div class="sign-name">${esc(checkers.join(', ') || '—')}</div></div>
        <div><div>${bi('rpt.approved_by')}</div><div class="sign-line"></div><div class="muted small">${bi('rpt.sign_hint')}</div></div>
      </div>
    </div>`;
  wire();
  scrollGridsToToday(view);
  meMonthHtml([f.m], f.ym).then((html) => { const box = $('#rp-me', view); if (box && html) box.innerHTML = html; }).catch(() => {});
  $('#rp-pdf', view).addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    if (!navigator.onLine) { toast(bi('sync.need_network'), 'err'); return; }
    busy(btn, true);
    const payload = { machine_id: f.m, ym: f.ym };
    if (f.t) payload.template_id = f.t;
    const r = await api('report.pdf', payload, { retry: true });
    busy(btn, false);
    if (!r.ok) { toast(esc(resMsg(r)), 'err'); return; }
    const file = new File([b64ToBytes(r.data.content_b64)], r.data.file_name, { type: r.data.mime_type || 'application/pdf' });
    offerFile(file, bi('rp.pdf_ready', { C: r.data.report_code }));
  });
  $('#rp-xlsx', view).addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    busy(btn, true);
    try {
      const file = await buildExcel(d, model, logo, um);
      busy(btn, false);
      offerFile(file, bi('rp.excel_ready'));
    } catch (e) {
      busy(btn, false);
      toast(esc(e && e.message), 'err');
    }
  });
}

/**
 * Các hệ (d1.41): máy khu vực mình cùng khu vực có cùng biểu (gán còn dùng, biểu còn dùng), ≥ 2 máy.
 * [{key: 'sys:<template_id>|<area_id>', tid, area_id, tpl, macs, label}] theo mã biểu rồi khu vực.
 */
async function systemList(macs, asgAll) {
  const tpls = await mapOf('TEMPLATE');
  const areas = await mapOf('AREA');
  const byKey = new Map();
  for (const m of macs) {
    if (m.active === false) continue;
    for (const a of asgAll) {
      if (a.machine_id !== m.machine_id || !a.active) continue;
      const t = tpls.get(a.template_id);
      if (!t || !t.active) continue;
      const key = `sys:${t.template_id}|${m.area_id || ''}`;
      if (!byKey.has(key)) byKey.set(key, { key, tid: t.template_id, area_id: m.area_id || '', tpl: t, macs: [] });
      if (!byKey.get(key).macs.includes(m)) byKey.get(key).macs.push(m);
    }
  }
  const areaCount = new Set([...byKey.values()].map((x) => x.area_id)).size;
  return [...byKey.values()].filter((x) => x.macs.length > 1).map((x) => {
    const ar = areas.get(x.area_id);
    const label = `${[x.tpl.form_code, nameText(x.tpl)].filter(Boolean).join(' · ')} (${biText('rp.n_mac', { N: x.macs.length })})`
      + (areaCount > 1 && ar ? ` — ${ar.area_code || nameText(ar)}` : '');
    return { ...x, macs: x.macs.slice().sort(macCmp), label };
  }).sort((a, b) => String(a.tpl.form_code || a.tpl.template_code).localeCompare(String(b.tpl.form_code || b.tpl.template_code)) || a.label.localeCompare(b.label));
}

/** Việc bảo dưỡng làm ở M&E của các máy trong tháng (d1.41) — bảng nhỏ dưới bản xem trước; PDF in vào phần B. '' khi không có / không đọc được */
async function meMonthHtml(machineIds, ym) {
  if (!navigator.onLine || !(await can('pm.me'))) return '';
  const r = await api('pm.me', { year: Number(ym.slice(0, 4)) }, { retry: true });
  if (!r.ok || !r.data.ok) return '';
  const ids = new Set(machineIds);
  const rows = [];
  for (const pl of r.data.plans) {
    if (!ids.has(pl.machine_id)) continue;
    for (const o of pl.occ) {
      if (String(o.date).slice(0, 7) !== ym && String(o.done || '').slice(0, 7) !== ym) continue;
      rows.push({ pl, o });
    }
  }
  if (!rows.length) return '';
  const multi = ids.size > 1;
  const tone = (s) => (s === 'DONE' ? 't-green' : s === 'LATE' || s === 'DUE' ? 't-amber' : s === 'MISSED' || s === 'OVERDUE' ? 't-red' : 't-grey');
  return `<h3 class="paper-sec">${bi('rpt.me_title')}</h3>
    <div class="table-wrap"><table class="tbl paper-tbl rp-me-tbl"><thead><tr>${multi ? `<th>${bi('rpt.col_unit')}</th>` : ''}<th>${bi('rpt.col_item')}</th><th>${bi('rpt.me_cycle')}</th><th>${bi('rpt.me_plan_date')}</th><th>${bi('rpt.col_status')}</th><th>${bi('rpt.me_done_date')}</th><th>${bi('rpt.me_by')}</th><th>${bi('rpt.me_wo')}</th></tr></thead>
    <tbody>${rows.map(({ pl, o }) => `<tr>${multi ? `<td>${esc(pl.machine_code)}</td>` : ''}<td>${esc(pl.title_vi || pl.title_zh)}</td><td>${pl.cycle ? bi('cycle.' + pl.cycle) : ''}</td>
      <td>${esc(fmtDate(o.date))}${o.extra ? ' (+)' : ''}</td><td><span class="badge ${tone(o.status)}">${bi('pm_st.' + o.status)}</span></td><td>${o.done ? esc(fmtDate(o.done)) : ''}</td><td>${esc(o.by || '')}</td><td>${esc(o.wo || '')}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted small">${bi('rp.me_in_pdf')}</p>`;
}

/**
 * Biểu theo hệ (d1.41): xem trước từng máy (bảng tháng của biểu này) + việc M&E; PDF máy chủ gộp một biểu (report.pdf system).
 * Excel chưa có cho biểu theo hệ (tải Excel từng máy).
 */
async function renderSystem(view, { tabs, macSelect, sys, again }) {
  const head = `${tabs}<div class="toolbar rp-filters">
      ${macSelect}
      <div class="month-nav"><button type="button" class="icon-btn" id="rp-prev" aria-label="${esc(biText('month.prev'))}">${ICON.back}</button>
        <strong>${bi('period.month', { M: ymLabel(f.ym) })}</strong>
        <button type="button" class="icon-btn" id="rp-next" aria-label="${esc(biText('month.next'))}"${f.ym >= ymOf(today()) ? ' disabled' : ''}>${ICON.chevron}</button></div>
      <div class="row"><button type="button" class="btn small primary" id="rp-pdf">${ICON.file}<span>${bi('rp.pdf_system')}</span></button></div>
    </div>`;
  const wire = () => {
    $('#rp-m', view).addEventListener('change', (e) => { f.m = e.target.value; f.t = ''; again(); });
    $('#rp-prev', view).addEventListener('click', () => { f.ym = addMonths(f.ym, -1); again(); });
    $('#rp-next', view).addEventListener('click', () => { f.ym = addMonths(f.ym, 1); again(); });
    $('#rp-pdf', view).addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      if (!navigator.onLine) { toast(bi('sync.need_network'), 'err'); return; }
      busy(btn, true);
      const payload = { system: true, template_id: sys.tid, ym: f.ym };
      if (sys.area_id) payload.area_id = sys.area_id;
      const r = await api('report.pdf', payload, { retry: true, timeoutMs: 170000 });
      busy(btn, false);
      if (!r.ok) {
        const e = r.errors && r.errors[0];
        toast(esc(e && e.message_vi ? `${e.message_vi} · ${e.message_zh || ''}` : resMsg(r)), 'err');
        return;
      }
      const file = new File([b64ToBytes(r.data.content_b64)], r.data.file_name, { type: r.data.mime_type || 'application/pdf' });
      offerFile(file, bi('rp.pdf_ready', { C: r.data.report_code }));
    });
  };
  view.innerHTML = head + '<div class="loading"><div class="spinner small"></div></div>';
  wire();
  const um = await users();
  const parts = [];
  for (const m of sys.macs) {
    const d = await monthData(m.machine_id, f.ym);
    if (!d.ok) { parts.push({ m, err: d }); continue; }
    markBy(d, um);
    parts.push({ m, model: monthModel(d, f.ym, { templateId: sys.tid }) });
  }
  if (!document.body.contains(view)) return;
  const logo = await reportLogo().catch(() => null);
  const areas = await mapOf('AREA');
  const ar = areas.get(sys.area_id);
  view.innerHTML = head + `
    <p class="muted small">${bi('rp.sys_hint')}</p>
    <div class="paper rp-paper rp-sys">
      <div class="paper-head">${logo ? `<img class="paper-logo" src="${esc(logo.url)}" alt="">` : ''}
        <div class="paper-title"><div class="pt-vi">${esc(String(sys.tpl.name_vi || sys.tpl.name_zh || sys.tpl.template_code).toUpperCase())}</div>${sys.tpl.name_vi && sys.tpl.name_zh ? `<div class="pt-zh">${esc(sys.tpl.name_zh)}</div>` : ''}</div>
        <div class="paper-meta-r small">${sys.tpl.form_code ? `${bi('rpt.form_code')}: <strong>${esc(sys.tpl.form_code)}</strong><br>` : ''}${bi('rpt.month')}: <strong>${esc(ymLabel(f.ym))}</strong></div></div>
      <div class="paper-meta small"><span>${bi('rpt.system')}: <strong>${esc(biText('rpt.n_machines', { N: sys.macs.length }))}</strong></span>
        <span>${bi('rpt.area')}: <strong>${esc(nameText(ar) || '—')}</strong></span></div>
      ${parts.map((p) => `<h3 class="paper-sec">${esc(p.m.machine_code)} · ${esc(nameText(p.m))}</h3>
        ${p.err ? `<p class="muted small">${p.err.code === 'NETWORK_ERROR' ? bi('month.need_network') : esc(resMsg(p.err))}</p>`
          : p.model.map((g) => `${g.shift ? `<p class="muted small">${bi('shift.name' + g.shift)}</p>` : ''}${gridHtml(g, { clickable: false })}`).join('') || `<p class="muted small">${bi('month.no_data')}</p>`}`).join('')}
      <p class="muted small">${bi('rpt.legend')}</p>
      <div id="rp-me"></div>
    </div>`;
  wire();
  scrollGridsToToday(view);
  meMonthHtml(sys.macs.map((m) => m.machine_id), f.ym).then((html) => { const box = $('#rp-me', view); if (box && html) box.innerHTML = html; }).catch(() => {});
}

/** Tệp đã sẵn sàng: iPhone chỉ mở bảng Chia sẻ trong một lần chạm mới, nên đưa nút "Mở / lưu tệp" */
export function offerFile(file, titleHtml) {
  dialog({
    title: titleHtml,
    body: `<p class="muted small">${esc(file.name)}</p><button type="button" class="btn primary block" id="of-open">${ICON.download}<span>${bi('rp.open_file')}</span></button>`,
    actions: [{ label: bi('btn.close'), value: true }],
    onOpen: (w) => $('#of-open', w).addEventListener('click', () => { shareFileNow(file).catch(() => {}); })
  });
}

/** Excel: mỗi mẫu/ca một sheet như phiếu giấy (logo ở sheet đầu), thêm sheet Bất thường */
async function buildExcel(d, model, logo, um) {
  const X = await loadXlsx();
  const wb = X.utils.book_new();
  const used = new Set();
  const sheetName = (s) => {
    let n = String(s).replace(/[\\/?*[\]:]/g, ' ').slice(0, 28).trim() || 'Sheet';
    let k = 1, out = n;
    while (used.has(out)) out = `${n.slice(0, 25)} ${++k}`;
    used.add(out);
    return out;
  };
  const top = logo ? 5 : 0; // chừa chỗ cho logo
  const title = String(d.machine.name_vi || d.machine.name_zh || d.machine.machine_code).toUpperCase() + (d.machine.name_vi && d.machine.name_zh ? ' · ' + d.machine.name_zh : '');
  model.forEach((g) => {
    const aoa = [];
    for (let i = 0; i < top; i++) aoa.push([]);
    aoa.push(g.tpl.form_code ? [title, '', `${biText('rpt.form_code')}: ${g.tpl.form_code}`] : [title]);
    aoa.push([`${biText('rpt.machine')}: ${d.machine.machine_code} · ${nameText(d.machine)}`, '', `${biText('rpt.area')}: ${nameText(d.area)}`]);
    aoa.push([`${biText('rpt.month')}: ${ymLabel(d.ym || f.ym)}`, '', `${nameText(g.tpl)}${g.shift ? ' · ' + biText('shift.n', { N: g.shift }) : ''} (${g.tpl.template_code})`]);
    aoa.push([]);
    aoa.push([biText('rpt.col_item'), biText('rpt.col_std'), ...g.cols.map((c) => c.label)]);
    if (g.tpl.frequency === 'DAY' || g.tpl.frequency === 'SHIFT') aoa.push(['', '', ...g.cols.map((c) => biText('wd_short.' + weekday(c.date)).split(' · ')[0])]);
    const resBy = g.cols.map((c) => new Map(((c.run && c.run.results_json) || []).map((r) => [r.item_key, r])));
    g.rows.forEach((row) => {
      aoa.push([nameText(row), row.std_vi || '', ...g.cols.map((c, k) => {
        const r = resBy[k].get(row.item_key);
        if (!r) return c.state === 'MISSED' ? '–' : '';
        const t = cellText(r);
        const n = Number(String(t).replace(',', '.'));
        return r.input_type === 'NUMBER' && t !== '' && Number.isFinite(n) ? n : t;
      })]);
    });
    aoa.push([biText('rpt.row_checker'), '', ...g.cols.map((c) => (c.run ? c.run.__by || '' : ''))]);
    // Phần B bảo dưỡng định kỳ (d1.25): "·" = ngày có kế hoạch chưa ghi
    if ((g.pmRows || []).length) {
      aoa.push([biText('pm.sec_b')]);
      g.pmRows.forEach((row, n) => {
        aoa.push([`B${n + 1}. ${nameText(row)}`, (row.cycle ? biText('cycle.' + row.cycle).split(' · ')[0] + ' · ' : '') + (row.std_vi || ''), ...g.cols.map((c, k) => {
          const r = resBy[k].get(row.item_key);
          return r && r.result && r.result !== 'EMPTY' ? cellText(r) : row.plan.has(c.date) ? '·' : '';
        })]);
      });
      aoa.push([biText('rpt.row_maint'), '', ...g.cols.map((c, k) => [...new Set(g.pmRows.map((row) => resBy[k].get(row.item_key)).filter((r) => r && r.result && r.result !== 'EMPTY').map((r) => r.__by || ''))].join(', '))]);
    }
    aoa.push([]);
    aoa.push([biText('rpt.legend')]);
    const ws = X.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 34 }, { wch: 22 }, ...g.cols.map(() => ({ wch: g.tpl.frequency === 'MONTH' ? 12 : 7 }))];
    X.utils.book_append_sheet(wb, ws, sheetName(`${g.tpl.template_code}${g.shift ? ' C' + g.shift : ''}`));
  });
  const ab = [[biText('rpt.abnormals')], [], [biText('rp.date'), biText('rpt.col_item'), biText('pend.value'), biText('rpt.col_std'), biText('chk.note'), biText('col.status'), biText('pend.resolution')]];
  d.abnormals.forEach((a) => ab.push([fmtDate(a.work_date) + (a.shift ? ' · ' + biText('shift.n', { N: a.shift }) : ''), nameText({ name_vi: a.item_name_vi, name_zh: a.item_name_zh }), a.value_text, a.std_text, a.note || '',
    biText('abn_status.' + a.status), [a.resolution_vi, a.resolution_zh].filter(Boolean).join(' · ') + (a.resolved_by ? ` (${userName(um, a.resolved_by)})` : '')]));
  const ws2 = X.utils.aoa_to_sheet(ab);
  ws2['!cols'] = [{ wch: 16 }, { wch: 30 }, { wch: 16 }, { wch: 18 }, { wch: 30 }, { wch: 14 }, { wch: 34 }];
  X.utils.book_append_sheet(wb, ws2, sheetName(biText('rpt.abnormals').split(' · ')[0]));
  let image = null;
  if (logo) {
    const sz = await logoSize(logo, 80);
    image = { sheet: 1, bytes: logoBytes(logo), mime: logo.mime, wPx: sz.w, hPx: sz.h };
  }
  return workbookFile(X, wb, `phieu-kiem-tra_${d.machine.machine_code}_${f.ym}.xlsx`, image);
}

