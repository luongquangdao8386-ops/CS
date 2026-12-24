// Kế hoạch – Thực hiện bảo dưỡng định kỳ cả năm (d1.25 — "Checksheet – Bảo dưỡng trong biểu"): mỗi máy có biểu KB có lịch
// (Templates.plan_json theo Kế hoạch năm) → mỗi việc bảo dưỡng → 12 tháng, mỗi ngày kế hoạch một ô: làm đúng ngày (xanh), làm muộn
// trong đợt (vàng), bỏ (đỏ, tới đợt sau vẫn chưa làm), quá hạn (đỏ, đợt chưa hết), hôm nay, chưa tới (xám). Để đặt cạnh bản KH năm
// (Word) khi ISO đánh giá: in trang (khổ ngang) hoặc tải Excel. Số liệu do máy chủ tính (pm.report) nên cần mạng.
// d1.32 ("Checksheet – Đọc lịch bảo dưỡng M&E"): thêm phần việc "Làm ở = M&E" đọc từ M&E (pm.me → feed.maintenance): mỗi kế hoạch bảo
// trì M&E một dòng (nhãn M&E, các bước checklist), ghép vào đúng máy; phiếu ngoài lịch hiện dấu +, không tính vào số đợt kế hoạch.
// d1.58: thẻ "Tải tệp lưu hồ sơ (PDF)": tờ kế hoạch năm chung cho cả hệ máy (pm.planPdf) và hồ sơ thực hiện từng máy (pm.machinePdf).
import { bi, biText, esc, api, resMsg, fmtDate, fmtDateTime, nameText, b64ToBytes } from '../core.js';
import { ICON, toast, $ } from '../ui.js';
import { mapOf, recs, inMyAreas, today, can, macCmp } from '../data.js';
import { busy } from '../form.js';
import { app } from '../app.js';
import { loadXlsx, workbookFile } from '../xlsx.js';
import { offerFile, reportTabsFor } from './reports.js';

const F = { y: '', a: '', t: '', s: '', pt: '', pm: '' }; // pt, pm: hệ máy và máy đang chọn ở thẻ tải tệp
let cache = null; // {key, at, data, me}
const online = () => navigator.onLine && !app.offline;
const ST = ['DONE', 'LATE', 'MISSED', 'OVERDUE', 'DUE', 'PLANNED'];
const SYM = { DONE: '✓', LATE: '◐', MISSED: '✗', OVERDUE: '!', DUE: '•', PLANNED: '', CANCELLED: '⊘' };
const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const symOf = (o) => (SYM[o.status] || '') + (o.extra ? '+' : '');

/** Chữ một đợt: "08/01 · làm 11/01 (muộn 3 ngày) · Tên · phiếu M&E" */
function occTitle(o) {
  return [biText('pm.plan_on', { D: dm(o.plan) }), biText('pm_st.' + o.status), o.extra ? biText('pmr.extra') : '', o.done ? biText('pmr.done_on', { D: dm(o.done) }) : '',
    o.late ? biText('pm.late_n', { N: o.late }) : '', o.by, o.sym, o.wo ? biText('mepm.wo', { C: o.wo }) : ''].filter(Boolean).join(' · ');
}

/** Tỉ lệ làm đúng hạn trên các đợt đã tới hạn (không tính chưa tới, hôm nay, đã hủy) */
export function onTimePct(t) {
  const due = t.done + t.late + t.missed + t.overdue;
  return due ? Math.round((t.done / due) * 1000) / 10 : null;
}

/** Một kế hoạch bảo trì M&E → một dòng việc của báo cáo (đợt: plan = ngày kế hoạch) */
function meItem(p) {
  return {
    src: 'ME', item_key: 'me:' + p.plan_id, name_vi: p.title_vi, name_zh: p.title_zh, cycle: p.cycle || '', plan_code: p.plan_code, steps: p.steps || [],
    active: p.active !== false,
    occ: p.occ.map((o) => ({ plan: o.date, status: o.status, late: o.late || 0, done: o.done || '', by: o.by || '', sym: '', wo: o.wo || '', extra: !!o.extra }))
  };
}

/**
 * Ghép phần M&E vào các máy của báo cáo: máy đã có dòng (biểu KB có lịch) thì thêm việc M&E vào cuối; máy chưa có thì thêm mục máy mới
 * (chỉ việc M&E). Trả bản mới (không sửa dữ liệu đệm).
 */
export function mergeMe(rows, me, macs) {
  const out = rows.map((r) => ({ ...r, items: r.items.map((it) => ({ ...it, src: 'CS' })) }));
  if (!me || !Array.isArray(me.plans)) return out;
  const byMac = new Map();
  out.forEach((r) => { if (!byMac.has(r.machine_id)) byMac.set(r.machine_id, r); });
  me.plans.forEach((p) => {
    let r = byMac.get(p.machine_id);
    if (!r) {
      r = {
        assignment_id: '', machine_id: p.machine_id, machine_code: p.machine_code, machine_name_vi: p.machine_name_vi, machine_name_zh: p.machine_name_zh,
        area: p.area || '', template_id: '', template_code: '', template_name_vi: '', template_name_zh: '', form_code: '', active: true, me_only: true, items: []
      };
      byMac.set(p.machine_id, r);
      out.push(r);
    }
    r.items.push(meItem(p));
  });
  // Theo từng hệ (d1.35): loại → tên → mã, máy chưa có ở Checksheet lấy tên/mã từ dòng báo cáo
  const key = (r) => (macs && macs.get(r.machine_id)) || { name_vi: r.machine_name_vi, name_zh: r.machine_name_zh, machine_code: r.machine_code };
  out.sort((x, y) => macCmp(key(x), key(y)) || String(x.template_code).localeCompare(String(y.template_code)));
  return out;
}

/** "Máy nén khí – kiểm tra hằng ngày" → "Máy nén khí" (tên hệ máy, như tiêu đề tờ kế hoạch) */
const sysName = (n) => String(n || '').split(/\s*–\s*|\s+-\s+/)[0].trim();

/**
 * Hệ máy (biểu) và máy chọn được ở thẻ tải tệp, theo khu vực và biểu đang lọc: {tpls: [{id, text}], macs: [{id, text}]}. Máy chỉ có việc M&E
 * thì tính vào biểu theo ngày đang gán của máy. Máy chưa có ở Checksheet thì không có tệp.
 */
async function fileChoices(all) {
  const [macs, tplBy, asgs] = [await mapOf('MACHINE'), await mapOf('TEMPLATE'), (await recs('ASSIGNMENT')).filter((a) => a.active)];
  const inUse = (tid) => asgs.filter((a) => a.template_id === tid && macs.get(a.machine_id) && macs.get(a.machine_id).active !== false && inMyAreas(macs.get(a.machine_id).area_id)).length;
  const rowTpl = (r) => r.template_id || (asgs.filter((a) => a.machine_id === r.machine_id).map((a) => tplBy.get(a.template_id))
    .filter((t) => t && t.active !== false && (t.frequency === 'DAY' || t.frequency === 'SHIFT'))
    .sort((a, b) => String(a.form_code || a.template_code).localeCompare(String(b.form_code || b.template_code)))[0] || {}).template_id || '';
  const rows = all.filter((r) => macs.has(r.machine_id)).map((r) => ({ r, tid: rowTpl(r) })).filter((x) => !F.t || x.tid === F.t);
  const tpls = [...new Set(rows.map((x) => x.tid))].map((id) => tplBy.get(id)).filter((t) => t && inUse(t.template_id))
    .sort((a, b) => String(a.form_code || a.template_code).localeCompare(String(b.form_code || b.template_code)))
    .map((t) => ({ id: t.template_id, text: `${t.form_code || t.template_code} · ${nameText({ name_vi: sysName(t.name_vi), name_zh: sysName(t.name_zh) })} (${biText('pmf.n', { N: inUse(t.template_id) })})` }));
  const seen = new Map(rows.map(({ r }) => [r.machine_id, { id: r.machine_id, text: `${r.machine_code} · ${nameText(macs.get(r.machine_id))}` }]));
  return { tpls, macs: [...seen.values()] };
}

/** Thẻ tải hai tệp PDF để lưu hồ sơ / đưa ra khi ISO kiểm */
function filesHtml(c, may) {
  const line = (id, key, pick, list, on) => (!on || !list.length ? '' : `<div class="pmf-line"><label class="small" for="${id}">${bi(key)}</label>
      <div class="pmf-row"><select class="inp sel" id="${id}" aria-label="${esc(biText(pick))}">${list.map((x) => `<option value="${esc(x.id)}">${esc(x.text)}</option>`).join('')}</select>
      <button type="button" class="btn small primary" id="${id}-dl">${ICON.download}<span>${bi('pmf.dl')}</span></button></div></div>`);
  const body = line('pmf-t', 'pmf.plan', 'pmf.pick_tpl', c.tpls, may.plan) + line('pmf-m', 'pmf.rec', 'pmf.pick_mac', c.macs, may.rec);
  return body ? `<section class="card pmf no-print"><h3>${bi('pmf.title')}</h3>${body}<p class="muted small">${bi('pmf.hint')}</p></section>` : '';
}

async function downloadFile(btn, action, payload, title) {
  if (!online()) { toast(bi('sync.need_network'), 'err'); return; }
  busy(btn, true);
  const r = await api(action, payload, { retry: true, timeoutMs: 90000 });
  busy(btn, false);
  if (!r.ok) {
    const e = r.errors && r.errors[0];
    toast(esc(e && e.message_vi ? `${e.message_vi} · ${e.message_zh || ''}` : resMsg(r)), 'err');
    return;
  }
  if (r.data.me_missing) toast(bi('pmf.me_warn'), 'err');
  offerFile(new File([b64ToBytes(r.data.content_b64)], r.data.file_name, { type: r.data.mime_type || 'application/pdf' }), title(r.data));
}

let renderNo = 0; // đổi năm / khu vực nhanh: lần vẽ trước trả lời muộn thì bỏ (d1.50)

export async function renderPmReport(view, { shell, query }) {
  const my = ++renderNo;
  shell.setScreen({ title: 'nav.reports', wide: true });
  const tabs = await reportTabsFor('pm');
  if (query.y && /^\d{4}$/.test(query.y)) F.y = query.y;
  if (!F.y) F.y = today().slice(0, 4);
  const areas = [...(await mapOf('AREA')).values()].filter((a) => inMyAreas(a.area_id) && a.active !== false)
    .sort((a, b) => String(a.area_code || a.name_vi).localeCompare(String(b.area_code || b.name_vi)));
  const years = [];
  for (let y = Number(today().slice(0, 4)) + 1; y >= 2027; y--) years.push(String(y));
  if (!years.includes(F.y)) years.push(F.y);
  const head = `${tabs}<div class="toolbar rp-filters no-print"><div class="row">
      <select class="inp sel" id="pr-y" aria-label="${esc(biText('pmr.year'))}">${years.map((y) => `<option value="${y}"${y === F.y ? ' selected' : ''}>${esc(biText('pmr.year_n', { Y: y }))}</option>`).join('')}</select>
      ${areas.length > 1 ? `<select class="inp sel" id="pr-a"><option value="">${esc(biText('mr.all_areas'))}</option>${areas.map((a) => `<option value="${esc(a.area_id)}"${a.area_id === F.a ? ' selected' : ''}>${esc(nameText(a))}</option>`).join('')}</select>` : ''}
      <select class="inp sel" id="pr-t" hidden></select><select class="inp sel" id="pr-s" hidden aria-label="${esc(biText('pmr.src'))}"></select></div>
      <div class="row"><button type="button" class="btn small primary" id="pr-print">${ICON.file}<span>${bi('pmr.print')}</span></button>
        <button type="button" class="btn small" id="pr-xlsx">${ICON.excel}<span>${bi('rp.excel')}</span></button></div></div>`;
  if (!online()) { view.innerHTML = head + `<p class="banner warn">${bi('pmr.need_network')}</p>`; wire(view, shell, null); return; }
  view.innerHTML = head + '<div class="loading"><div class="spinner small"></div></div>';
  wire(view, shell, null); // đang tải vẫn đổi được năm, khu vực (d1.50: trước đây lựa chọn lúc này bị bỏ qua)
  const key = [F.y, F.a].join('|');
  let c = cache && cache.key === key && Date.now() - cache.at < 60000 ? cache : null;
  if (!c) {
    // Phần Checksheet và phần M&E hỏi cùng lúc; phần M&E lỗi không làm hỏng báo cáo
    const withMe = await can('pm.me');
    const [r, rm] = await Promise.all([
      api('pm.report', { year: F.y, area_id: F.a || undefined }, { retry: true }),
      withMe ? api('pm.me', { year: Number(F.y), area_id: F.a || undefined }, { retry: true }).catch(() => null) : Promise.resolve(null)
    ]);
    if (my !== renderNo) return;
    if (!r.ok) {
      const mig = (r.errors || []).some((e) => e.code === 'MIGRATE_REQUIRED');
      view.innerHTML = head + `<p class="banner warn">${mig ? bi('pmr.migrate') : esc(resMsg(r))}</p>`;
      wire(view, shell, null);
      return;
    }
    c = cache = { key, at: Date.now(), data: r.data, me: !withMe ? null : rm && rm.ok ? rm.data : { linked: true, ok: false, code: (rm && rm.code) || 'NETWORK', plans: [] } };
  }
  const d = c.data;
  const all = mergeMe(d.rows, c.me, await mapOf('MACHINE'));
  const hasMe = all.some((r) => r.items.some((it) => it.src === 'ME'));
  // Lọc biểu (KB-xx) và nơi làm trên máy
  const tpls = [...new Map(all.filter((r) => r.template_id).map((r) => [r.template_id, r])).values()].sort((a, b) => String(a.template_code).localeCompare(String(b.template_code)));
  if (F.t && !tpls.some((t) => t.template_id === F.t)) F.t = '';
  if (!hasMe) F.s = '';
  const rows = all.filter((r) => !F.t || r.template_id === F.t)
    .map((r) => (F.s ? { ...r, items: r.items.filter((it) => it.src === F.s) } : r)).filter((r) => r.items.length);
  const may = { plan: await can('pm.planPdf'), rec: await can('pm.machinePdf') };
  const files = may.plan || may.rec ? await fileChoices(all) : { tpls: [], macs: [] };
  if (my !== renderNo) return;
  view.innerHTML = head + filesHtml(files, may) + pageHtml(d, rows, c.me, hasMe);
  const ts = $('#pr-t', view);
  if (tpls.length > 1) {
    ts.hidden = false;
    ts.innerHTML = `<option value="">${esc(biText('rp.all_templates'))}</option>${tpls.map((t) => `<option value="${esc(t.template_id)}"${t.template_id === F.t ? ' selected' : ''}>${esc(t.form_code || t.template_code)} · ${esc(nameText({ name_vi: t.template_name_vi, name_zh: t.template_name_zh }))}</option>`).join('')}`;
  }
  const ss = $('#pr-s', view);
  if (hasMe) {
    ss.hidden = false;
    ss.innerHTML = [['', 'pmr.src_all'], ['CS', 'pmr.src_CS'], ['ME', 'pmr.src_ME']].map(([v, k]) => `<option value="${v}"${v === F.s ? ' selected' : ''}>${esc(biText(k))}</option>`).join('');
  }
  wire(view, shell, { d, rows, me: c.me });
}

/** Tổng theo các dòng đang xem (phiếu M&E ngoài lịch không phải đợt kế hoạch) */
function totalsOf(rows) {
  const t = { plan: 0, done: 0, late: 0, missed: 0, overdue: 0, due: 0, planned: 0, cancelled: 0 };
  rows.forEach((r) => r.items.forEach((it) => it.occ.forEach((o) => { if (o.extra) return; t.plan++; t[o.status.toLowerCase()]++; })));
  return t;
}

/** Dòng báo phần M&E: đọc lúc…, chưa nối, M&E chưa có cửa, M&E không trả lời (đang dùng bản cũ) */
function meNote(me) {
  if (!me) return '';
  if (!me.linked) return `<p class="muted small no-print">${bi('pmr.me_not_linked')}</p>`;
  const again = `<button type="button" class="btn tiny no-print" id="pr-me-refresh">${ICON.refresh}<span>${bi('pmr.me_refresh')}</span></button>`;
  if (!me.ok) return `<p class="banner warn no-print">${me.code === 'FORBIDDEN' ? bi('pmr.me_old') : bi('pmr.me_fail', { C: me.code || '—' })} ${again}</p>`;
  if (me.stale) return `<p class="banner warn no-print">${bi('pmr.me_stale', { D: fmtDateTime(me.fetched_at) })} ${again}</p>`;
  return `<p class="muted small pm-me-at">${bi('pmr.me_at', { D: fmtDateTime(me.fetched_at) })} ${again}</p>`;
}

function pageHtml(d, rows, me, hasMe) {
  const t = totalsOf(rows);
  const pct = onTimePct(t);
  const tile = (k, n, cls = '') => `<div class="kc ${cls}"><strong>${n}</strong><span class="small">${bi(k)}</span></div>`;
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  const itemName = (it) => {
    if (it.src !== 'ME') return `${esc(it.name_vi || it.name_zh)}${it.name_zh && it.name_vi ? `<div class="zh small">${esc(it.name_zh)}</div>` : ''}`;
    const steps = it.steps.filter((s) => s.vi || s.zh);
    const shown = steps.slice(0, 12).map((s) => esc(s.vi || s.zh)).join(' · ') + (steps.length > 12 ? ` · +${steps.length - 12}` : '');
    return `<span class="tag me-src">M&amp;E</span> ${esc(it.name_vi || it.name_zh)}${it.name_zh && it.name_vi ? `<div class="zh small">${esc(it.name_zh)}</div>` : ''}
      <div class="muted small pm-me-sub">${esc(it.plan_code)}${it.active ? '' : ' · ' + bi('pmr.me_stopped')}${shown ? ' · ' + shown : ''}</div>`;
  };
  const machine = (r) => {
    const body = r.items.map((it) => {
      const plan = it.occ.filter((o) => !o.extra);
      const done = plan.filter((o) => o.status === 'DONE').length;
      const cells = months.map((m) => {
        const os = it.occ.filter((o) => o.plan.slice(5, 7) === m);
        if (!os.length) return '<td class="pm-none"></td>';
        return `<td class="pm-cell">${os.map((o) => `<span class="pm-o pm-${o.status}${o.extra ? ' pm-extra' : ''}" title="${esc(occTitle(o))}">${esc(o.plan.slice(8, 10))}${symOf(o) ? `<sup>${symOf(o)}</sup>` : ''}</span>`).join(' ')}</td>`;
      }).join('');
      return `<tr${it.src === 'ME' ? ' class="pm-me-row"' : ''}><td class="l">${itemName(it)}</td><td>${it.cycle ? bi('cycle.' + it.cycle) : bi('pmr.cycle_plan')}</td>${cells}<td>${done}/${plan.length}</td></tr>`;
    }).join('');
    const sub = r.me_only ? bi('pmr.me_only') : `${esc(r.form_code || r.template_code)} ${esc(nameText({ name_vi: r.template_name_vi, name_zh: r.template_name_zh }))}`;
    return `<section class="card pm-mac"><h3><span class="code">${esc(r.machine_code)}</span> ${esc(nameText({ name_vi: r.machine_name_vi, name_zh: r.machine_name_zh }))}
      <span class="muted small">· ${sub}${r.area ? ' · ' + esc(r.area) : ''}${r.active ? '' : ' · ' + bi('tpl.archived')}</span></h3>
      <div class="pm-wrap"><table class="pm-tbl"><thead><tr><th class="l">${bi('rpt.col_item')}</th><th>${bi('ie.cycle')}</th>${months.map((m) => `<th>${bi('pmr.month_short', { M: Number(m) })}</th>`).join('')}<th>${bi('pmr.on_time')}</th></tr></thead>
      <tbody>${body}</tbody></table></div></section>`;
  };
  const legend = ST.concat(hasMe ? ['CANCELLED'] : []).map((s) => `<span class="pm-o pm-${s}">dd${SYM[s] ? `<sup>${SYM[s]}</sup>` : ''}</span> ${bi('pm_st.' + s)}`)
    .concat(hasMe ? [`<span class="pm-o pm-DONE pm-extra">dd<sup>✓+</sup></span> ${bi('pmr.extra_legend')}`] : []).join(' · ');
  return `<div class="pm-report">
    <h2 class="pm-h">${bi('pmr.title', { Y: d.year })}</h2>
    <p class="muted small">${bi(hasMe ? 'pmr.hint_me' : 'pmr.hint')}</p>
    ${meNote(me)}
    <div class="pm-sum">${tile('pmr.t_plan', t.plan)}${tile('pm_st.DONE', t.done, 'green')}${tile('pm_st.LATE', t.late, 'amber')}${tile('pm_st.MISSED', t.missed, 'red')}${tile('pm_st.OVERDUE', t.overdue, 'red')}${tile('pm_st.DUE', t.due)}${tile('pm_st.PLANNED', t.planned)}${t.cancelled ? tile('pm_st.CANCELLED', t.cancelled) : ''}${tile('pmr.pct', pct === null ? '—' : pct + ' %')}</div>
    <p class="small pm-legend">${legend}</p>
    ${rows.length ? rows.map(machine).join('') : `<div class="card empty-state"><p class="muted">${bi('pmr.none')}</p></div>`}
    <p class="muted small">${bi('pmr.generated', { D: fmtDateTime(d.generated_at) })}</p>
  </div>`;
}

function wire(view, shell, ctx) {
  const go = () => renderPmReport(view, { shell, query: {} });
  const y = $('#pr-y', view), a = $('#pr-a', view), t = $('#pr-t', view), s = $('#pr-s', view);
  if (y) y.addEventListener('change', () => { F.y = y.value; go(); });
  if (a) a.addEventListener('change', () => { F.a = a.value; go(); });
  if (t) t.addEventListener('change', () => { F.t = t.value; go(); });
  if (s) s.addEventListener('change', () => { F.s = s.value; go(); });
  const pr = $('#pr-print', view), xb = $('#pr-xlsx', view);
  if (!ctx) { if (pr) pr.disabled = true; if (xb) xb.disabled = true; return; }
  const rf = $('#pr-me-refresh', view);
  if (rf) {
    rf.addEventListener('click', async () => {
      busy(rf, true);
      const mine = cache; // đổi năm trong lúc chờ: không ghi số M&E năm này vào dữ liệu năm khác (d1.50)
      const r = await api('pm.me', { year: Number(F.y), area_id: F.a || undefined, refresh: true }, { retry: true }).catch(() => null);
      if (mine) mine.me = r && r.ok ? r.data : { linked: true, ok: false, code: (r && r.code) || 'NETWORK', plans: [] };
      go();
    });
  }
  const ft = $('#pmf-t', view), fm = $('#pmf-m', view);
  [[ft, 'pt'], [fm, 'pm']].forEach(([el, k]) => {
    if (!el) return;
    if ([...el.options].some((o) => o.value === F[k])) el.value = F[k];
    el.addEventListener('change', () => { F[k] = el.value; });
  });
  if (ft) $('#pmf-t-dl', view).addEventListener('click', (e) => downloadFile(e.currentTarget, 'pm.planPdf', { year: Number(ctx.d.year), template_id: ft.value }, () => bi('pmf.ready_plan', { Y: ctx.d.year })));
  if (fm) $('#pmf-m-dl', view).addEventListener('click', (e) => downloadFile(e.currentTarget, 'pm.machinePdf', { year: Number(ctx.d.year), machine_id: fm.value }, (x) => bi('pmf.ready_rec', { C: x.report_code })));
  pr.addEventListener('click', () => window.print());
  xb.addEventListener('click', async () => {
    busy(xb, true);
    try {
      const file = await buildExcel(ctx.d, ctx.rows);
      offerFile(file, bi('rp.excel_ready'));
    } catch (e) { toast(esc(e && e.message), 'err'); }
    busy(xb, false);
  });
}

/** Excel: sheet "Theo tháng" (như trang) + sheet "Chi tiết" (mỗi đợt kế hoạch một dòng) — có cột Làm ở (Checksheet / M&E) */
async function buildExcel(d, rows) {
  const X = await loadXlsx();
  const wb = X.utils.book_new();
  const t = totalsOf(rows);
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  const srcText = (it) => (it.src === 'ME' ? 'M&E' : 'Checksheet');
  const cyc = (it) => (it.cycle ? biText('cycle.' + it.cycle) : biText('pmr.cycle_plan'));
  const a1 = [[biText('pmr.title', { Y: d.year })], [biText('pmr.generated', { D: fmtDateTime(d.generated_at) })],
    [`${biText('pmr.t_plan')}: ${t.plan}`, `${biText('pm_st.DONE')}: ${t.done}`, `${biText('pm_st.LATE')}: ${t.late}`, `${biText('pm_st.MISSED')}: ${t.missed}`, `${biText('pm_st.OVERDUE')}: ${t.overdue}`, ...(t.cancelled ? [`${biText('pm_st.CANCELLED')}: ${t.cancelled}`] : [])],
    [ST.concat(['CANCELLED']).map((s) => `dd${SYM[s]} = ${biText('pm_st.' + s)}`).join('  ·  ') + `  ·  dd+ = ${biText('pmr.extra_legend')}`], [],
    [biText('rpt.machine'), biText('pmr.src'), biText('rpt.col_item'), biText('ie.cycle'), ...months.map((m) => biText('pmr.month_short', { M: Number(m) })), biText('pmr.on_time')]];
  const a2 = [[biText('rpt.machine'), biText('rpt.area'), biText('pmr.form'), biText('pmr.src'), biText('rpt.col_item'), biText('ie.cycle'), biText('pmr.plan_date'), biText('pmr.status'), biText('pmr.done_date'), biText('pmr.late_days'), biText('pmr.by'), biText('pmr.sym'), biText('pmr.me_wo')]];
  rows.forEach((r) => {
    const mac = `${r.machine_code} · ${nameText({ name_vi: r.machine_name_vi, name_zh: r.machine_name_zh })}`;
    r.items.forEach((it) => {
      const plan = it.occ.filter((o) => !o.extra);
      a1.push([mac, srcText(it), nameText(it), cyc(it), ...months.map((m) => it.occ.filter((o) => o.plan.slice(5, 7) === m).map((o) => o.plan.slice(8, 10) + symOf(o)).join(' ')),
        `${plan.filter((o) => o.status === 'DONE').length}/${plan.length}`]);
      it.occ.forEach((o) => a2.push([mac, r.area, it.src === 'ME' ? it.plan_code : r.form_code || r.template_code, srcText(it), nameText(it), cyc(it), fmtDate(o.plan),
        biText('pm_st.' + o.status) + (o.extra ? ' (' + biText('pmr.extra') + ')' : ''), o.done ? fmtDate(o.done) : '', o.late || '', o.by || '', o.sym || '', o.wo || '']));
    });
  });
  const s1 = X.utils.aoa_to_sheet(a1);
  s1['!cols'] = [{ wch: 30 }, { wch: 11 }, { wch: 40 }, { wch: 10 }, ...months.map(() => ({ wch: 14 })), { wch: 9 }];
  X.utils.book_append_sheet(wb, s1, 'Theo thang');
  const s2 = X.utils.aoa_to_sheet(a2);
  s2['!cols'] = [{ wch: 30 }, { wch: 18 }, { wch: 14 }, { wch: 11 }, { wch: 40 }, { wch: 10 }, { wch: 12 }, { wch: 20 }, { wch: 12 }, { wch: 8 }, { wch: 18 }, { wch: 6 }, { wch: 14 }];
  X.utils.book_append_sheet(wb, s2, 'Chi tiet');
  return workbookFile(X, wb, `ke-hoach-thuc-hien-bao-duong_${d.year}.xlsx`);
}
