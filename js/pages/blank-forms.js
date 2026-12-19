// Biểu mẫu trống (d1.42, người dùng 19/12/2026: "hệ máy nén khí có 1 biểu mẫu chung và có mã … tải biểu mẫu đấy đầy đủ để lưu hồ sơ";
// "biểu mẫu trống chưa ghi số liệu các ngày thôi, còn lại phải đầy đủ"). Báo cáo → thẻ Biểu mẫu trống: mỗi mẫu checksheet đang dùng một
// dòng (mã biểu, tên, tần suất, số hạng mục kiểm tra / bảo dưỡng, số thiết bị dùng) + nút Tải biểu mẫu (template.formPdf, PDF như biểu
// giấy chưa ghi số liệu). Chọn tháng thì biểu ghi sẵn tháng, thứ, ô xám ngày nghỉ và ngày không có lịch bảo dưỡng.
// d1.43: biểu chưa có mã → nút Tự điền mã biểu (template.formCodes: bộ soạn sẵn = khóa KB-xx/HN-xx, mẫu tự tạo KB-nn tiếp theo).
import { bi, biText, esc, api, resMsg, nameText, b64ToBytes } from '../core.js';
import { ICON, toast, $ } from '../ui.js';
import { recs, mapOf, inMyAreas, today, can } from '../data.js';
import { busy, writeOnline, writeFail } from '../form.js';
import { app, afterCommit } from '../app.js';
import { isPmItem } from '../judge.js';
import { ymOf, addMonths, ymLabel } from './month.js';
import { offerFile, reportTabsFor } from './reports.js';

const F = { ym: '' };
const online = () => navigator.onLine && !app.offline;

/** Mẫu đang dùng kèm số hạng mục (phiên bản đang dùng) và số thiết bị khu vực mình đang gán, theo mã biểu */
async function formList() {
  const tpls = (await recs('TEMPLATE')).filter((t) => t.active);
  const items = await recs('TEMPLATE_ITEM');
  const asg = (await recs('ASSIGNMENT')).filter((a) => a.active);
  const macs = await mapOf('MACHINE');
  return tpls.map((t) => {
    const its = items.filter((x) => x.template_id === t.template_id && Number(x.revision) === Number(t.revision) && !x.archived_at);
    const b = its.filter(isPmItem).length;
    const n = new Set(asg.filter((a) => a.template_id === t.template_id).map((a) => macs.get(a.machine_id))
      .filter((m) => m && m.active !== false && inMyAreas(m.area_id)).map((m) => m.machine_id)).size;
    return { t, a: its.length - b, b, n };
  }).sort((x, y) => String(x.t.form_code || '\uffff' + x.t.template_code).localeCompare(String(y.t.form_code || '\uffff' + y.t.template_code)));
}

export async function renderBlankForms(view, { shell }) {
  shell.setScreen({ title: 'nav.reports', wide: true });
  const tabs = await reportTabsFor('bf');
  const list = await formList();
  const cur = ymOf(today());
  const months = [-1, 0, 1, 2, 3].map((d) => addMonths(cur, d));
  if (F.ym && !months.includes(F.ym)) F.ym = '';
  const noCode = list.filter((x) => !x.t.form_code).length;
  const canFill = noCode > 0 && await can('template.formCodes');
  view.innerHTML = `${tabs}
    <section class="card bf-card">
      <h2>${bi('bf.nav')}</h2>
      <p class="muted small">${bi('bf.hint')}</p>
      <div class="toolbar rp-filters">
        <label class="small">${bi('bf.month_opt')}
          <select class="inp sel" id="bf-ym"><option value="">${esc(biText('bf.month_none'))}</option>${months.map((m) => `<option value="${m}"${m === F.ym ? ' selected' : ''}>${esc(ymLabel(m))}</option>`).join('')}</select></label>
      </div>
      ${list.length ? `<ul class="bf-list">${list.map((x) => `<li class="bf-row" data-id="${esc(x.t.template_id)}">
          <div class="bf-main"><div class="bf-code">${x.t.form_code ? `<strong>${esc(x.t.form_code)}</strong>` : `<span class="tag warn">${bi('bf.no_code')}</span>`}</div>
            <div class="bf-name">${esc(nameText(x.t))}</div>
            <div class="muted small">${esc(x.t.template_code || '')} · ${bi('freq_each.' + x.t.frequency)} · ${bi('bf.n_items', { A: x.a, B: x.b })} · <span class="bf-n">${bi('bf.n_macs', { N: x.n })}</span></div></div>
          <button type="button" class="btn small primary bf-dl">${ICON.file}<span>${bi('bf.download')}</span></button></li>`).join('')}</ul>`
        : `<p class="muted">${bi('bf.none')}</p>`}
      ${noCode ? `<div class="bf-fill"><p class="muted small">${bi('bf.no_code_hint')}</p>${canFill ? `<button type="button" class="btn small" id="bf-fill"${online() ? '' : ' disabled'}>${bi('bf.fill_btn', { N: noCode })}</button>` : ''}</div>` : ''}
    </section>`;
  $('#bf-ym', view).addEventListener('change', (e) => { F.ym = e.target.value; });
  const fb = $('#bf-fill', view);
  if (fb) fb.addEventListener('click', async () => {
    busy(fb, true);
    const res = await writeOnline('template.formCodes', {});
    busy(fb, false);
    if (!res.ok) { writeFail(res); return; }
    toast(bi('bf.filled', { N: (res.data.filled || []).length }), 'ok');
    await afterCommit();
    renderBlankForms(view, { shell });
  });
  view.querySelectorAll('.bf-dl').forEach((btn) => btn.addEventListener('click', () => download(btn, btn.closest('.bf-row').dataset.id, list)));
}

async function download(btn, tid, list) {
  if (!online()) { toast(bi('sync.need_network'), 'err'); return; }
  const payload = { template_id: tid };
  if (F.ym) payload.ym = F.ym;
  busy(btn, true);
  const r = await api('template.formPdf', payload, { retry: true, timeoutMs: 90000 });
  busy(btn, false);
  if (!r.ok) {
    const e = r.errors && r.errors[0];
    toast(esc(e && e.message_vi ? `${e.message_vi} · ${e.message_zh || ''}` : resMsg(r)), 'err');
    return;
  }
  const x = list.find((y) => y.t.template_id === tid);
  const file = new File([b64ToBytes(r.data.content_b64)], r.data.file_name, { type: r.data.mime_type || 'application/pdf' });
  offerFile(file, bi('bf.ready', { C: r.data.form_code || (x ? x.t.template_code : '') }));
}
