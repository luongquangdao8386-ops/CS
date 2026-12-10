// d1.29: Tài khoản → Quản trị → Lưu trữ năm (Quản trị, cần mạng). Chuyển dữ liệu phát sinh của năm cũ (lượt kiểm, bất thường đã xử lý,
// lý do bỏ sót, xác nhận ngày, ảnh, chỉ số điện nước, nhật ký, thao tác đã xong) sang tệp lưu trữ trên Drive để app không chậm dần.
// App giữ năm nay + năm trước; giữ nguyên thiết bị, mẫu, gán máy, đồng hồ, chốt tháng và PDF Hồ sơ tháng đã in.
// Máy chủ tự sao lưu trước, chạy theo bước (app gọi archive.step tới khi xong) — lấy ý M&E d4.27.
import { bi, esc, api, fmtDate, fmtDateTime, fmtNumber, resMsg, session } from '../core.js';
import { toast, dialog, ICON, $, $$ } from '../ui.js';
import { writeWithPin, busy } from '../form.js';

const TABLES = [['Runs', 'arc.t.runs'], ['Abnormals', 'arc.t.abnormals'], ['MissedReasons', 'arc.t.missed'], ['DayConfirms', 'arc.t.confirms'],
  ['MeterReadings', 'arc.t.readings'], ['Documents', 'arc.t.photos'], ['AuditLogs', 'arc.t.audit'], ['Operations', 'arc.t.ops']];
const PHASES = ['BACKUP', 'SUMMARY', 'RUNS', 'ABNORMALS', 'MISSED', 'CONFIRMS', 'READINGS', 'DOCUMENTS', 'AUDIT', 'OPERATIONS', 'DONE'];
const TABLE_OF = { RUNS: 'Runs', ABNORMALS: 'Abnormals', MISSED: 'MissedReasons', CONFIRMS: 'DayConfirms', READINGS: 'MeterReadings', DOCUMENTS: 'Documents', AUDIT: 'AuditLogs', OPERATIONS: 'Operations' };
let running = false;
const timeout = () => (session.settings.client_long_timeout_seconds || 55) * 1000;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const errText = (r) => {
  const e = r && r.errors && r.errors[0];
  return e && e.message_vi ? `${e.message_vi} · ${e.message_zh || ''}` : resMsg(r);
};

const countsHtml = (c) => `<div class="table-wrap"><table class="tbl arc-tbl"><tbody>${TABLES.map(([k, l]) => `<tr><td>${bi(l)}</td><td class="num"><strong>${fmtNumber((c && c[k]) || 0)}</strong></td></tr>`).join('')}</tbody></table></div>`;

function keptHtml(kept) {
  const parts = [];
  if (kept && kept.Runs) parts.push(bi('arc.kept_runs', { N: fmtNumber(kept.Runs) }));
  if (kept && kept.MeterReadings) parts.push(bi('arc.kept_readings', { N: fmtNumber(kept.MeterReadings) }));
  return parts.length ? `<p class="muted small">${parts.join('<br>')}</p>` : '';
}

function progressHtml(run) {
  const at = PHASES.indexOf(run.phase);
  const failed = run.phase === 'FAILED';
  return `<section class="card arc-run" id="arc-run"><h2>${bi('arc.run_title', { Y: run.year })}</h2>
    <ol class="arc-steps">${PHASES.slice(0, -1).map((p, i) => {
      const st = run.phase === 'DONE' || i < at ? 'done' : (i === at ? 'now' : 'todo');
      const n = run.moved && TABLE_OF[p] && run.moved[TABLE_OF[p]] !== undefined ? ` <span class="muted small">${fmtNumber(run.moved[TABLE_OF[p]])}</span>` : '';
      return `<li class="arc-${st}"><span class="arc-dot">${st === 'done' ? '✓' : (st === 'now' && !failed ? '…' : '')}</span>${bi('arc.phase.' + p)}${n}</li>`;
    }).join('')}</ol>
    ${failed ? `<p class="banner warn">${bi('arc.failed')}<br><span class="muted small">${esc(run.error || '')}</span></p><div class="row"><button type="button" class="btn small primary" data-arc-year="${esc(run.year)}" data-retry="1">${bi('arc.retry')}</button></div>`
    : (run.phase === 'DONE' ? `<p class="banner ok">${bi('arc.done', { Y: run.year })}</p>${run.file_url ? `<a class="btn small" href="${esc(run.file_url)}" target="_blank" rel="noopener">${bi('arc.open_file')}</a>` : ''}`
      : `<p class="muted small">${bi('arc.running_hint')}</p>${running ? '' : `<div class="row"><button type="button" class="btn small primary" id="arc-continue">${bi('arc.continue')}</button></div>`}`)}
  </section>`;
}

function yearHtml(y, run, today) {
  const miss = y.months_without_dossier || [];
  return `<div class="arc-year" data-year="${y.year}"><div class="row arc-year-head"><strong>${bi('arc.year_n', { Y: y.year })}</strong>
      ${y.allowed ? `<button type="button" class="btn small primary" data-arc-year="${y.year}" ${run ? 'disabled' : ''}>${bi('arc.start', { Y: y.year })}</button>`
    : `<span class="muted small">${!y.first && today >= y.allowed_from ? bi('arc.after_prev') : bi('arc.from', { D: fmtDate(y.allowed_from) })}</span>`}</div>
    ${y.counts ? countsHtml(y.counts) + keptHtml(y.counts.kept) : ''}
    <p class="small ${miss.length ? 'banner warn' : 'muted'}">${miss.length ? bi('arc.miss_dossier', { M: miss.join(', '), Y: y.year }) : bi('arc.all_dossier_n', { N: y.dossier_count })}</p></div>`;
}

export async function renderArchive(view, { shell }) {
  shell.setScreen({ title: 'arc.title', back: '/account' });
  if (!navigator.onLine) { view.innerHTML = `<div class="card empty-state">${ICON.sync}<p class="muted">${bi('sync.need_network')}</p></div>`; return; }
  if (!view.querySelector('.arc')) view.innerHTML = '<div class="spinner" role="status"></div>';
  const r = await api('archive.view', {}, { retry: true, timeoutMs: timeout() });
  if (!r.ok) { view.innerHTML = `<div class="card"><p class="banner warn">${esc(errText(r))}</p></div>`; return; }
  const d = r.data;
  const run = d.run && d.run.phase !== 'DONE' ? d.run : null;
  view.innerHTML = `<div class="arc"><section class="card"><h2>${bi('arc.title')}</h2>
      <p>${bi('arc.intro')}</p>
      <div class="arc-cols"><div><h3>${bi('arc.moves')}</h3><ul class="small">${['arc.m1', 'arc.m2', 'arc.m3', 'arc.m4'].map((k) => `<li>${bi(k)}</li>`).join('')}</ul></div>
        <div><h3>${bi('arc.keeps')}</h3><ul class="small">${['arc.k1', 'arc.k2', 'arc.k3'].map((k) => `<li>${bi(k)}</li>`).join('')}</ul></div></div>
      <p class="muted small">${bi('arc.when')}</p><p class="muted small">${bi('arc.after')}</p>
      ${d.archive_until ? `<p class="small"><strong>${bi('arc.until', { D: fmtDate(d.archive_until) })}</strong></p>` : ''}</section>
    ${run ? progressHtml(run) : ''}
    <section class="card"><h2>${bi('arc.years')}</h2>
      ${d.years.length ? d.years.map((y) => yearHtml(y, run, d.today)).join('') : `<p class="muted" id="arc-none">${bi('arc.none', { Y: d.next_year, D: fmtDate(d.next_allowed_from) })}</p>`}
    </section>
    <section class="card"><h2>${bi('arc.archived')}</h2>
      ${d.archives.length ? d.archives.map((a) => `<div class="arc-year"><div class="row arc-year-head"><strong>${bi('arc.year_n', { Y: a.year })}</strong>
          <span class="muted small">${esc(fmtDateTime(a.at))}${a.by_name ? ' · ' + esc(a.by_name) : ''}</span>
          ${a.file_url ? `<a class="btn small" href="${esc(a.file_url)}" target="_blank" rel="noopener">${bi('arc.open_file')}</a>` : ''}</div>
          ${countsHtml(a.moved)}</div>`).join('') + `<p class="muted small">${bi('arc.file_hint')}</p>` : `<p class="muted">${bi('arc.archived_none')}</p>`}
    </section></div>`;
  const again = () => renderArchive(view, { shell });
  $$('[data-arc-year]', view).forEach((b) => b.addEventListener('click', async () => {
    const Y = Number(b.dataset.arcYear);
    const y = d.years.find((x) => x.year === Y);
    const miss = y ? y.months_without_dossier || [] : [];
    const yes = await dialog({ title: bi('arc.confirm_title', { Y }),
      body: `<p>${bi('arc.confirm_body', { Y })}</p>${miss.length ? `<p class="banner warn small">${bi('arc.miss_dossier', { M: miss.join(', '), Y })}</p>` : ''}`,
      actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('arc.start', { Y }), kind: 'primary', value: true }] });
    if (!yes) return;
    busy(b, true);
    const s = await writeWithPin('archive.start', { year: Y });
    busy(b, false);
    if (!s.ok) { if (s.code !== 'REAUTH_REQUIRED') toast(esc(errText(s)), 'err'); return; }
    await drive(view, s.data.run);
    again();
  }));
  const cont = $('#arc-continue', view);
  if (cont) cont.addEventListener('click', async () => { await drive(view, run); again(); });
}

/** Gọi archive.step tới khi xong/lỗi; vẽ tiến độ sau mỗi lượt. Mất phản hồi (lượt sao lưu lâu) → chờ rồi hỏi lại */
async function drive(view, run) {
  running = true;
  let cur = run, miss = 0;
  const paint = () => {
    const box = $('#arc-run', view);
    const html = progressHtml(cur);
    if (box) box.outerHTML = html; else (view.querySelector('.arc') || view).insertAdjacentHTML('afterbegin', html);
  };
  try {
    paint();
    while (cur.phase !== 'DONE' && cur.phase !== 'FAILED') {
      if (!view.isConnected) break;
      const r = await api('archive.step', {}, { timeoutMs: timeout() });
      if (r.ok && r.data && r.data.run) {
        cur = r.data.run; miss = 0; paint();
        if (r.data.busy) await sleep(5000); // máy chủ còn đang chạy lượt trước
        continue;
      }
      if (++miss > 20) { toast(esc(errText(r)), 'err'); break; }
      await sleep(5000);
    }
  } finally { running = false; }
  if (cur.phase === 'DONE') toast(bi('arc.done', { Y: cur.year }), 'ok');
  else if (cur.phase === 'FAILED') toast(bi('arc.failed'), 'err');
}
