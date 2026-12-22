// Báo cáo điện nước theo năm (d1.39 — người dùng muốn xem biểu đồ các tháng trong năm). Mỗi loại một trang A4 như báo cáo tháng:
// ô tóm tắt (tiêu thụ năm = cộng các tháng đủ số, trung bình tháng, tháng cao nhất, năm trước, so với cùng kỳ), biểu đồ 12 tháng
// (điện cam, nước xanh, cột rỗng = thiếu một phần), bảng theo tháng (từng đồng hồ khi ≤ 4, tổng, năm trước, ± %, dòng Cả năm),
// cân bằng tổng – nhánh (cả năm tới hết tháng đã xong, hoặc từng tháng khi lọc một đồng hồ tổng), chi tiết đồng hồ, khối ký.
// Số liệu máy chủ tính (meter.reportYear, chốt kỳ B1: tháng N = đọc 01/N → đọc 01/N+1). PDF: meter.reportYearPdf; Excel dựng trên máy.
import { bi, biText, esc, fmtDateTime, fmtNumber } from '../core.js';
import { loadXlsx, workbookFile } from '../xlsx.js';
import { logoBytes, logoSize } from '../report-logo.js';
import { columnChartHtml } from '../chart.js';
import { UNIT } from '../meters.js';
import { TONE, lossText, areaText, EST, chartStateKey, tilesHtml, balanceHtml, metersHtml, tableSheet, estText } from './meter-report.js';

const mShort = (ym) => `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
const r3 = (x) => Math.round(x * 1000) / 1000;

/** Ô một tháng: số (≈ ước lượng, * thiếu một phần); tháng chưa tới → trống; đang chạy → …; thiếu số → — */
function monthCell(v, st, est) {
  if (v !== null && v !== undefined) return (est ? EST : '') + fmtNumber(v) + (st === 'partial' ? '*' : '');
  if (st === 'future') return '';
  if (st === 'open') return '…';
  return '—';
}

/** Thống kê 12 tháng (= utilYearStats_ máy chủ): tháng đủ số / đã qua, cộng, trung bình, tháng cao nhất (bỏ ước lượng), so cùng kỳ năm trước */
export function yearStats(t) {
  if (!t) return null;
  let ok = 0, sum = 0, max = null, maxI = -1, est = 0, past = 0, cur = 0, prev = 0, same = 0;
  t.v.forEach((v, i) => {
    if (t.st[i] !== 'future') past++;
    if (v !== null && t.e[i]) est++;
    if (v === null || t.st[i] !== 'ok') return;
    ok++; sum += v;
    if (!t.e[i] && (max === null || v > max)) { max = v; maxI = i; }
    if (t.pv && t.pv[i] !== null && t.pst[i] === 'ok') { same++; cur += v; prev += t.pv[i]; }
  });
  let prevAll = 0, prevOk = 0;
  if (t.pv) t.pv.forEach((v, i) => { if (v !== null && t.pst[i] === 'ok') { prevOk++; prevAll += v; } });
  return { ok, past, sum: r3(sum), avg: ok ? r3(sum / ok) : null, max, maxI, est, same, cur: r3(cur), prev: r3(prev),
    change: same && prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null, prevOk, prevSum: r3(prevAll) };
}

const signPct = (x) => `${x > 0 ? '+' : ''}${fmtNumber(x, 1)} %`;
/** ± % một tháng so với cùng tháng năm trước (chỉ khi cả hai tháng đủ số) */
function monthChange(t, i) {
  if (!t.pv) return null;
  const v = t.v[i], pv = t.pv[i];
  if (v === null || pv === null || t.st[i] !== 'ok' || t.pst[i] !== 'ok' || !(pv > 0)) return null;
  return Math.round(((v - pv) / pv) * 1000) / 10;
}

/** Ô tóm tắt của một loại */
function yearTiles(d, t) {
  const unit = UNIT[t];
  const st = yearStats(d.mtot[t]);
  if (!st) return [];
  const out = [
    { label: biText('my.year_use'), value: st.ok ? `${fmtNumber(st.sum)} ${unit}` : biText('mr.no_valid'), note: biText('my.months_ok', { N: st.ok, M: st.past }),
      tone: st.ok && st.ok < st.past - (d.mtot[t].st.includes('open') ? 1 : 0) ? 'amber' : '' },
    { label: biText('my.month_avg'), value: st.avg === null ? '—' : `${fmtNumber(st.avg, 1)} ${unit}` },
    { label: biText('my.month_max'), value: st.max === null ? '—' : `${fmtNumber(st.max)} ${unit}`, note: st.maxI >= 0 ? mShort(d.months[st.maxI]) : '' }
  ];
  if (st.est) out.push({ label: biText('my.est_months'), value: String(st.est), note: biText('mr.est_days_note'), tone: 'amber' });
  if (st.prevOk) out.push({ label: biText('my.prev_year'), value: `${fmtNumber(st.prevSum)} ${unit}`, note: biText('my.months_ok', { N: st.prevOk, M: 12 }) });
  if (st.change !== null) out.push({ label: biText('my.change'), value: signPct(st.change), note: biText('my.change_note', { N: st.same }) });
  return out;
}

/** Biểu đồ 12 tháng của một loại: số trên mọi cột, đường trung bình tháng */
function yearChartHtml(d, t) {
  const x = d.mtot[t];
  if (!x) return '';
  const st = yearStats(x);
  const points = d.months.map((ym, i) => ({
    label: String(Number(ym.slice(5, 7))), title: biText('my.month_n', { M: `${Number(ym.slice(5, 7))}/${ym.slice(0, 4)}` }), value: x.v[i],
    state: x.st[i] === 'future' ? 'future' : (x.v[i] === null ? (x.st[i] === 'open' ? 'open' : 'none') : x.st[i])
  }));
  const key = t === 'WATER' ? 'my.chart_water' : 'my.chart_elec';
  return columnChartHtml({ title: bi(key), titleText: `${biText(key)} — ${d.year}`, unit: UNIT[t], tone: TONE[t], points, stateKey: chartStateKey,
    avg: st && st.avg, avgKey: 'my.avg', labels: 'all', tableHead: [biText('rpt.month'), UNIT[t]] });
}

/**
 * Bảng theo tháng: Tháng | từng đồng hồ (2–4) | Tổng | Năm trước | ± %; dòng Cả năm. Chạm một tháng → báo cáo tháng đó.
 * d1.40: bảng ≤ 6 cột chia hai nửa cạnh nhau như PDF — tháng 1–6 | tháng 7–12 (dòng Cả năm cuối nửa phải); màn hẹp thì hai nửa xếp dọc.
 */
function yearTableHtml(d, t) {
  const x = d.mtot[t];
  if (!x) return '';
  const unit = x.unit || UNIT[t];
  const ms = d.rows.filter((r) => r.utility_type === t);
  const many = ms.length > 1 && ms.length <= 4;
  const st = yearStats(x);
  // Như PDF (utilYearTable_): nhiều đồng hồ + năm trước quá 6 cột → bỏ cột Năm trước / ± % (so sánh vẫn ở ô tóm tắt, Excel) để chia đôi được
  const pv = x.pv && !(many && ms.length + 4 > 6);
  const sumOf = (s) => { let a = 0, n = 0; s.v.forEach((v, i) => { if (v !== null && s.s[i] === 'OK') { a += v; n++; } }); return n ? fmtNumber(r3(a)) : '—'; };
  const head = [bi('rpt.month'), ...(many ? ms.map((m) => `<span class="code">${esc(m.meter_code)}</span>${m.in_total ? '' : ' ↳'}`) : []),
    `${bi('mr.day_total')} (${esc(unit)})`, ...(pv ? [bi('my.prev_year'), '± %'] : [])];
  const rowHtml = (ym, i) => {
    const ch = pv ? monthChange(x, i) : null;
    const cells = [...(many ? ms.map((m) => monthCell(m.m.v[i], m.m.s[i] === 'FUTURE' ? 'future' : (m.m.s[i] === 'OPEN_PERIOD' ? 'open' : (m.m.s[i] === 'OK' ? 'ok' : 'none')), m.m.e[i])) : []),
      `<strong>${monthCell(x.v[i], x.st[i], x.e[i])}</strong>`, ...(pv ? [monthCell(x.pv[i], x.pst[i], 0), ch === null ? '' : `<span class="${ch > 0 ? 'my-up' : 'my-down'}">${esc(signPct(ch))}</span>`] : [])];
    const future = x.st[i] === 'future';
    return `<tr class="${i === st.maxI ? 'peak' : ''}${future ? ' muted' : ''}"><td>${future ? bi('my.month_n', { M: Number(ym.slice(5, 7)) })
      : `<a href="#" class="my-ym" data-ym="${esc(ym)}">${bi('my.month_n', { M: Number(ym.slice(5, 7)) })}</a>`}</td>${cells.map((c) => `<td class="num">${c}</td>`).join('')}</tr>`;
  };
  const foot = `<tr class="my-foot"><td>${bi('my.whole_year')}</td>${many ? ms.map((m) => `<td class="num">${sumOf(m.m)}</td>`).join('') : ''}
    <td class="num"><strong>${st.ok ? fmtNumber(st.sum) : '—'}</strong></td>${pv ? `<td class="num">${st.prevOk ? fmtNumber(st.prevSum) : '—'}</td><td class="num">${st.change === null ? '' : esc(signPct(st.change))}</td>` : ''}</tr>`;
  const thead = `<thead><tr>${head.map((h, i) => `<th${i ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead>`;
  const table = (from, to, withFoot) => `<div class="table-wrap"><table class="tbl paper-tbl my-tbl">${thead}
    <tbody>${d.months.slice(from, to).map((ym, k) => rowHtml(ym, from + k)).join('')}</tbody>${withFoot ? `<tfoot>${foot}</tfoot>` : ''}</table></div>`;
  const body = head.length <= 6 ? `<div class="my-split">${table(0, 6, false)}${table(6, 12, true)}</div>` : table(0, 12, true);
  return `<h3>${bi('my.by_month')} <span class="muted small">${esc(unit)}</span></h3>${body}`;
}

/** Cân bằng từng tháng của đồng hồ tổng đang lọc */
function balanceMonthlyHtml(bm, unit) {
  const c = (v, st) => (v !== null && v !== undefined ? fmtNumber(v) : (st === 'future' ? '' : (st === 'open' ? '…' : '—')));
  return `<h3>${bi('my.bal_monthly')} <span class="muted small">${esc(unit)}</span></h3><div class="table-wrap"><table class="tbl paper-tbl my-tbl bal-dd"><thead><tr><th>${bi('rpt.month')}</th>
    <th class="num">${bi('bal.col.total')} (${esc(unit)})</th><th class="num">${bi('bal.col.children')}</th><th class="num">${bi('bal.col.loss')}</th></tr></thead>
    <tbody>${bm.months.map((ym, i) => `<tr class="${bm.st[i] === 'over' || bm.st[i] === 'under' ? 'bal-bad' : ''}"><td>${bi('my.month_n', { M: Number(ym.slice(5, 7)) })}</td>
      <td class="num">${c(bm.v[i], bm.st[i])}</td><td class="num">${c(bm.c[i], bm.st[i])}</td><td class="num bal-loss">${bm.loss[i] === null ? c(null, bm.st[i]) : lossText(bm.loss[i], bm.pct[i])}</td></tr>`).join('')}</tbody></table></div>`;
}

const balRows = (d, t) => (d.balance || []).filter((r) => r.utility_type === t);
const balMonthly = (d, t) => { const b = balRows(d, t); return d.balance_monthly && b.length === 1 && b[0].meter_id === d.balance_monthly.meter_id ? d.balance_monthly : null; };
const throughText = (d) => (d.through ? `01/${d.year}–${mShort(d.through.slice(0, 7))}` : '');

/** Một trang A4 năm của một loại */
export function yearPageHtml(d, t, logo) {
  const unit = UNIT[t];
  const f = d.filters || {};
  const bal = balRows(d, t), bm = balMonthly(d, t);
  const x = d.mtot[t];
  const notes = ['my.note.rule', 'mr.note.rule', ...(x && x.st.includes('partial') ? ['my.note.partial'] : []), ...(x && x.e.includes(1) ? ['mr.note.est'] : []),
    'mr.note.total', ...(bal.length ? ['bal.note'] : [])];
  const title = biText('my.title').split(' · ');
  const rows = d.rows.filter((r) => r.utility_type === t);
  return `<article class="paper paper-a4" data-type="${t}" aria-label="${esc(biText('my.title') + ' ' + d.year + ' — ' + biText('utility_type.' + t))}">
    <div class="paper-head my-head">${logo ? `<img class="paper-logo" src="${esc(logo.url)}" alt="">` : ''}
      <div class="paper-title"><div class="pt-vi">${esc(title[0].toUpperCase())} ${d.year}</div><div class="pt-zh">${d.year} ${esc(title[1] || '')}</div>
        <span class="pt-sub tone-${TONE[t]}">${bi('utility_type.' + t)}</span></div>
      <div class="paper-meta-r small">${d.form_code ? `${bi('rpt.form_code')}: <strong>${esc(d.form_code)}</strong><br>` : ''}${bi('my.year')}: <strong>${d.year}</strong><br>${bi('rpt.generated_at')}: ${esc(fmtDateTime(d.generated_at))}</div></div>
    <div class="paper-meta small"><span>${bi('rpt.area')}: <strong>${f.area ? esc(areaText(f.area)) : bi('mr.all_areas')}</strong></span>
      ${f.meter ? `<span>${bi('ut.meter')}: <strong>${esc(f.meter.meter_code)}${f.meter.name_vi ? ' · ' + esc(f.meter.name_vi) : ''}</strong></span>` : ''}
      <span>${bi('rpt.prepared_by')}: <strong>${esc(d.generated_by_name || '')}</strong></span></div>
    ${tilesHtml(yearTiles(d, t))}
    ${yearChartHtml(d, t)}
    ${yearTableHtml(d, t)}
    ${bm ? balanceMonthlyHtml(bm, unit) : (bal.length ? balanceHtml(bal, unit).replace('</h3>', ` <span class="muted small">(${esc(throughText(d))})</span></h3>`) : '')}
    ${d.through ? `<h3>${bi('mr.meters_detail')} <span class="muted small">(${esc(throughText(d))})</span></h3>${metersHtml(rows)}` : `<p class="muted small">${bi('my.not_started')}</p>`}
    <p class="paper-notes muted small">${notes.map((n) => bi(n)).join(' · ')}<br>${bi('ut.window_note', { W: d.window_hours })}</p>
    <div class="paper-sign">
      <div><div>${bi('rpt.prepared_by')}</div><div class="sign-line"></div><div class="sign-name">${esc(d.generated_by_name || '')}</div></div>
      <div><div>${bi('rpt.approved_by')}</div><div class="sign-line"></div><div class="muted small">${bi('rpt.sign_hint')}</div></div>
    </div>
  </article>`;
}

/** Excel năm: Tóm tắt (logo), Theo tháng (từng đồng hồ + tổng + năm trước), Đồng hồ (kỳ cả năm + 12 tháng), Cân bằng, Cân bằng tháng */
export async function buildYearExcel(d, logo) {
  const X = await loadXlsx();
  const wb = X.utils.book_new();
  const f = d.filters || {};
  const sum = [];
  if (logo) sum.push([], [], [], []);
  sum.push([`${biText('my.title').toUpperCase()} ${d.year}`]);
  if (d.form_code) sum.push([biText('rpt.form_code'), d.form_code]);
  sum.push([biText('my.year'), String(d.year)], [biText('rpt.area'), f.area ? areaText(f.area) : biText('mr.all_areas')]);
  if (f.meter) sum.push([biText('ut.meter'), `${f.meter.meter_code} · ${f.meter.name_vi || f.meter.name_zh || ''}`]);
  sum.push([biText('rpt.generated_at'), fmtDateTime(d.generated_at)], [biText('rpt.prepared_by'), d.generated_by_name || ''], []);
  d.types.forEach((t) => {
    sum.push([biText('utility_type.' + t).toUpperCase(), '']);
    yearTiles(d, t).forEach((x) => sum.push([x.label, x.value, x.note || '']));
    sum.push([]);
  });
  const mt = d.types.map((t) => d.mtot[t]).filter(Boolean);
  if (mt.some((x) => x.st.includes('partial'))) sum.push([biText('my.note.partial')]);
  if (mt.some((x) => x.e.includes(1)) || d.rows.some((r) => r.estimated)) sum.push([biText('mr.note.est')]);
  sum.push([biText('my.note.rule')], [biText('mr.note.rule')], [biText('mr.note.total')], [biText('ut.window_note', { W: d.window_hours })]);
  const ws1 = X.utils.aoa_to_sheet(sum);
  ws1['!cols'] = [{ wch: 40 }, { wch: 26 }, { wch: 36 }];
  X.utils.book_append_sheet(wb, ws1, 'Tóm tắt · 摘要');
  // Theo tháng: mỗi dòng một tháng; tiêu thụ từng đồng hồ, tổng, năm trước từng loại
  const head = [biText('rpt.month')], types = ['text'], get = [(i) => mShort(d.months[i])];
  d.types.forEach((t) => {
    d.rows.filter((r) => r.utility_type === t).forEach((r) => {
      head.push(`${r.meter_code}${r.in_total ? '' : ' ↳'} (${r.unit})`);
      types.push('num');
      get.push((i) => r.m.v[i]);
    });
    const x = d.mtot[t];
    if (!x) return;
    head.push(`${biText('mr.day_total')} — ${biText('utility_type.' + t)} (${x.unit})`);
    types.push('num');
    get.push((i) => x.v[i]);
    if (x.st.includes('partial') || x.e.includes(1)) {
      head.push(`${biText('col.status')} — ${biText('utility_type.' + t)}`);
      types.push('text');
      get.push((i) => [x.st[i] === 'partial' ? '*' : '', x.e[i] ? '≈' : ''].join(''));
    }
    if (x.pv) {
      head.push(`${biText('my.prev_year')} — ${biText('utility_type.' + t)} (${x.unit})`, `± % — ${biText('utility_type.' + t)}`);
      types.push('num', 'num');
      get.push((i) => x.pv[i], (i) => monthChange(x, i));
    }
  });
  const mrows = d.months.map((_, i) => get.map((g) => g(i)));
  X.utils.book_append_sheet(wb, tableSheet(X, head, mrows, types, head.map((h, i) => (i ? 18 : 10))), 'Theo tháng · 每月');
  // Đồng hồ: kỳ cả năm (tới hết tháng đã xong) + 12 tháng
  const mh = [biText('ut.col.code'), biText('ut.col.meter'), biText('ut.col.type'), biText('rpt.area'), biText('ut.parent_meter'), biText('mr.col.opening'), biText('ut.opening_at'),
    biText('mr.col.closing'), biText('ut.opening_at'), biText('ut.multiplier'), biText('ut.col.use'), 'Đơn vị · 单位', biText('col.status'), biText('ut.x.estimated'), ...d.months.map(mShort)];
  const rows = d.rows.filter((r) => d.types.includes(r.utility_type)).map((r) => [r.meter_code, [r.name_vi, r.name_zh].filter(Boolean).join(' · '), biText('utility_type.' + r.utility_type),
    [r.area_code, r.area_vi].filter(Boolean).join(' · '), r.parent_code || '', r.opening_value, r.opening_at ? fmtDateTime(r.opening_at) : '', r.closing_value,
    r.closing_at ? fmtDateTime(r.closing_at) : '', r.multiplier, r.consumption, r.unit, biText('utility_status.' + r.status) + (r.missing_side ? ' — ' + biText('missing_side.' + r.missing_side) : ''),
    estText(r), ...r.m.v]);
  X.utils.book_append_sheet(wb, tableSheet(X, mh, rows, ['code', 'text', 'text', 'text', 'code', 'num', 'text', 'num', 'text', 'num', 'num', 'code', 'text', 'text', ...d.months.map(() => 'num')],
    [12, 30, 12, 22, 12, 16, 18, 16, 18, 10, 14, 8, 30, 24, ...d.months.map(() => 12)]), 'Đồng hồ · 计量表');
  const bal = (d.balance || []).filter((r) => d.types.includes(r.utility_type));
  if (bal.length) {
    const bh = [biText('bal.col.main'), biText('ut.col.meter'), biText('ut.col.type'), biText('bal.col.total'), biText('bal.col.children'), biText('bal.col.loss'), '%',
      biText('bal.col.tol') + ' (%)', biText('bal.col.result')];
    const brows = bal.map((r) => [r.meter_code, [r.name_vi, r.name_zh].filter(Boolean).join(' · '), biText('utility_type.' + r.utility_type), r.consumption, r.children_sum,
      r.loss, r.pct, r.tol, biText('balance_status.' + r.status)]);
    X.utils.book_append_sheet(wb, tableSheet(X, bh, brows, ['code', 'text', 'text', 'num', 'num', 'num', 'num', 'num', 'text'], [12, 30, 10, 14, 14, 14, 8, 12, 24]),
      `Cân bằng ${throughText(d).replace(/\//g, '.')}`.slice(0, 31));
  }
  const bm = d.balance_monthly;
  if (bm) {
    const r = bm.months.map((ym, i) => [mShort(ym), bm.v[i], bm.c[i], bm.loss[i], bm.pct[i]]);
    X.utils.book_append_sheet(wb, tableSheet(X, [biText('rpt.month'), biText('bal.col.total'), biText('bal.col.children'), biText('bal.col.loss'), '%'], r,
      ['text', 'num', 'num', 'num', 'num'], [10, 16, 16, 16, 8]), 'Cân bằng tháng · 月度平衡');
  }
  let image = null;
  if (logo) {
    const sz = await logoSize(logo, 56);
    image = { sheet: 1, bytes: logoBytes(logo), mime: logo.mime, wPx: sz.w, hPx: sz.h };
  }
  const tag = f.meter ? '_' + f.meter.meter_code : (f.utility_type === 'ELECTRICITY' ? '_dien' : (f.utility_type === 'WATER' ? '_nuoc' : ''));
  return workbookFile(X, wb, `bao-cao-dien-nuoc_nam-${d.year}${tag}.xlsx`.replace(/[\\/:*?"<>|]+/g, '_'), image);
}

