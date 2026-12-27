// Mẫu checksheet (Trưởng bộ phận, Quản trị): danh sách, sửa mẫu (tần suất, ca, hạng mục từ thư viện, tiêu chuẩn), gán cho
// nhiều máy, ngừng dùng, xóa hẳn; thư viện hạng mục. Sửa hạng mục = phiên bản mới; lượt kiểm cũ giữ tiêu chuẩn lúc kiểm.
import { bi, biText, esc, uuid, nameText, biName, api, resMsg, badge, fmtDate, fmtDateTime, fmtNumber } from '../core.js';
import { ICON, dialog, toast, $, $$ } from '../ui.js';
import { isWide } from '../shell.js';
import { recs, byId, mapOf, roleLevel, shifts, templateItems, inMyAreas, today, lockChecker, macCmp } from '../data.js';
import { bilingualInputs, wireForm, showErrors, writeOnline, writeWithPin, writeFail, busy } from '../form.js';
import { app, afterCommit } from '../app.js';
import { navigate } from '../router.js';
import { itemEditorHtml, readItem, wireItems, GROUPS } from '../std-edit.js';
import { stdText, tplShifts, isPmItem, pmPlan, tplWeekDay, dayOnly } from '../judge.js';

const FREQS = ['SHIFT', 'DAY', 'WEEK', 'MONTH'];
let showArchived = false;

function needC3(view) {
  if (roleLevel() >= 3) return false;
  view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.forbidden')}</p></div>`;
  return true;
}

export function freqLabel(tpl) {
  const s = tpl.frequency === 'SHIFT' && tpl.shifts ? ' · ' + tplShifts(tpl, shifts()).map((x) => biText('shift.n', { N: x })).join(', ') : '';
  const off = tpl.off_days === true && (tpl.frequency === 'SHIFT' || tpl.frequency === 'DAY') ? ' · ' + bi('tpl.off_days_short') : '';
  const wd = tpl.frequency === 'WEEK' ? ' · ' + bi('weekday.' + (tplWeekDay(tpl) || 1)) : '';
  return `${bi('freq_each.' + tpl.frequency)}${esc(s)}${wd}${off}`;
}

export async function renderTemplates(view, { shell }) {
  shell.setScreen({ title: 'nav.templates', back: '/account' });
  if (needC3(view)) return;
  const tpls = (await recs('TEMPLATE')).filter((t) => showArchived || t.active).sort((a, b) => String(a.template_code).localeCompare(String(b.template_code)));
  const asg = await recs('ASSIGNMENT');
  const items = await recs('TEMPLATE_ITEM');
  const all = await recs('TEMPLATE');
  const archivedN = all.filter((t) => !t.active).length;
  const nItems = (t) => items.filter((x) => x.template_id === t.template_id && Number(x.revision) === Number(t.revision)).length;
  const nMac = (t) => asg.filter((a) => a.template_id === t.template_id && a.active).length;
  const online = navigator.onLine && !app.offline;
  const rows = tpls.map((t) => isWide()
    ? `<tr data-href="#/templates/${encodeURIComponent(t.template_id)}"><td class="code">${esc(t.template_code)}${t.form_code ? `<div class="muted small">${esc(t.form_code)}</div>` : ''}</td><td>${biName(t)}${t.active ? '' : ` <span class="badge t-grey">${bi('tpl.archived')}</span>`}</td>
        <td>${freqLabel(t)}</td><td class="num">${nItems(t)}</td><td class="num">${nMac(t)}</td><td class="num">${t.revision}</td></tr>`
    : `<a class="card rec-card link-card" href="#/templates/${encodeURIComponent(t.template_id)}">
        <div class="rec-top"><span class="code">${esc(t.template_code)}${t.form_code ? ` <span class="muted small">· ${esc(t.form_code)}</span>` : ''}</span>${t.active ? '' : `<span class="badge t-grey">${bi('tpl.archived')}</span>`}</div>
        <div class="rec-name">${biName(t)}</div>
        <div class="muted small">${freqLabel(t)} · ${bi('home.items_n', { N: nItems(t) })} · ${bi('tpl.machines_n', { N: nMac(t) })} · ${bi('rpt.revision', { N: t.revision })}</div></a>`).join('');
  view.innerHTML = `<div class="toolbar"><div class="row">
      <a class="btn small primary${online ? '' : ' disabled'}" href="#/templates/new">${ICON.plus}<span>${bi('tpl.new')}</span></a>
      <a class="btn small" href="#/templates/library">${ICON.library}<span>${bi('tpl.library')}</span></a>
      <a class="btn small" href="#/reports/forms" id="tp-blank">${ICON.file}<span>${bi('bf.nav')}</span></a>
      <button type="button" class="btn small" id="tp-iso"${online ? '' : ' disabled'}>${ICON.plus}<span>${bi('tpl.iso_btn')}</span></button>
      <button type="button" class="btn small" id="tp-daily"${online ? '' : ' disabled'}>${ICON.plus}<span>${bi('tpl.daily_btn')}</span></button>
      <button type="button" class="btn small" id="tp-forms"${online ? '' : ' disabled'}>${ICON.plus}<span>${bi('tpl.forms_btn')}</span></button>
      ${archivedN ? `<button type="button" class="btn small" id="tp-arch">${bi(showArchived ? 'tpl.hide_archived' : 'tpl.show_archived', { N: archivedN })}</button>` : ''}
      ${all.length ? `<button type="button" class="btn small danger" id="tp-purge"${online ? '' : ' disabled'}>${ICON.trash}<span>${bi('tpl.purge_many')}</span></button>` : ''}</div></div>
    ${online ? '' : `<p class="banner warn">${bi('sync.need_network')}</p>`}
    <p class="muted small">${bi('tpl.list_hint')}</p>
    ${tpls.length ? (isWide() ? `<div class="table-wrap"><table class="tbl clickable"><thead><tr><th>${bi('tpl.code')}</th><th>${bi('tpl.name')}</th><th>${bi('tpl.frequency')}</th><th>${bi('tpl.items')}</th><th>${bi('tpl.machines')}</th><th>${bi('tpl.revision')}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="cards">${rows}</div>`)
      : `<div class="card empty-state"><p class="muted">${bi('tpl.none')}</p></div>`}`;
  $$('tr[data-href]', view).forEach((tr) => tr.addEventListener('click', () => { location.hash = tr.dataset.href; }));
  const ab = $('#tp-arch', view);
  if (ab) ab.addEventListener('click', () => { showArchived = !showArchived; renderTemplates(view, { shell }); });
  $('#tp-iso', view).addEventListener('click', async (ev) => { if (await isoDialog(ev.currentTarget, 'ISO')) renderTemplates(view, { shell }); });
  $('#tp-daily', view).addEventListener('click', async (ev) => { if (await isoDialog(ev.currentTarget, 'DAILY')) renderTemplates(view, { shell }); });
  $('#tp-forms', view).addEventListener('click', async (ev) => { if (await isoDialog(ev.currentTarget, 'FORMS')) renderTemplates(view, { shell }); });
  const pg = $('#tp-purge', view);
  if (pg) pg.addEventListener('click', async () => {
    const ids = await pickPurge(all);
    if (ids && ids.length && await purgeFlow(ids, pg)) renderTemplates(view, { shell });
  });
}

/** Chữ của các bộ mẫu soạn sẵn */
const PRESET_TEXT = {
  ISO: { title: 'tpl.iso_title', hint: 'tpl.iso_hint', none: 'tpl.iso_none_left' },
  DAILY: { title: 'tpl.daily_title', hint: 'tpl.daily_hint', none: 'tpl.daily_none_left' },
  FORMS: { title: 'tpl.forms_title', hint: 'tpl.forms_hint', none: 'tpl.forms_none_left', migrate: 'tpl.forms_migrate' }
};

/**
 * Bộ mẫu soạn sẵn: theo biểu ISO cơ điện (BM-CĐ-xx) hoặc hằng ngày cho 7 loại máy (HN-xx). Máy chủ giữ sẵn nội dung;
 * chọn mẫu → PIN → tạo (chưa gán máy). Mẫu đã tạo (kể cả đã ngừng) không tạo lại. Mẫu đã tạo mà bộ mẫu có tiêu chuẩn đề xuất mới
 * (máy chủ đếm updatable) → nút "Cập nhật tiêu chuẩn đề xuất": chỉ điền chỗ còn trống, phiên bản mới, gán máy giữ nguyên.
 */
async function isoDialog(btn, set) {
  const tx = PRESET_TEXT[set];
  busy(btn, true);
  const r = await api('template.isoList', { set }, { retry: true });
  busy(btn, false);
  if (!r.ok) { toast(esc(resMsg(r)), 'err'); return false; }
  // Máy chủ cũ (chưa dán Code.gs mới) không biết bộ hằng ngày → trả bộ ISO, không có trường set
  if ((r.data.set || 'ISO') !== set) { toast(bi('tpl.preset_old_server'), 'err'); return false; }
  const list = r.data.templates || [];
  const left = list.filter((t) => !t.exists);
  const upd = list.filter((t) => t.exists && t.updatable > 0);
  // Bảo dưỡng định kỳ (d1.25): mẫu KB đã tạo ở bản cũ còn thiếu phần bảo dưỡng / lịch KH → nút Thêm phần bảo dưỡng
  const pmAdd = list.filter((t) => t.exists && t.pm_add > 0 && t.active !== false);
  const row = (t) => `<label class="check lib-pick iso-pick"><input type="checkbox" value="${esc(t.key)}"${t.exists ? ' disabled' : ' checked'}>
    <span><span class="code">${esc(t.form_code || t.key)}</span> ${esc(nameText(t))}
    <span class="muted small"> · ${bi('freq_each.' + t.frequency)} · ${bi('home.items_n', { N: t.items })}${t.off_days ? ' · ' + bi('tpl.off_days_short') : ''}${t.pm ? ' · ' + bi('tpl.pm_n', { N: t.pm }) : ''}${t.exists && t.pm_add > 0 ? ` <span class="tag warn">${bi('tpl.pm_missing', { N: t.pm_add })}</span>` : ''}${t.exists ? ` · <span class="badge t-grey">${bi('tpl.iso_exists', { C: t.template_code })}</span>` : ''}${t.exists && t.updatable > 0 ? ` <span class="tag warn">${bi('tpl.preset_updatable', { N: t.updatable })}</span>` : ''}</span></span></label>`;
  const pick = await dialog({
    title: bi(tx.title),
    wide: true,
    body: `<p class="muted small">${bi(tx.hint)}</p>
      ${r.data.migrated === false ? `<p class="banner warn" id="iso-migrate">${bi(tx.migrate || 'tpl.iso_migrate')}</p>` : ''}
      ${left.length ? `<label class="check"><input type="checkbox" id="iso-all" checked><span>${bi('tpl.iso_all', { N: left.length })}</span></label>` : `<p class="muted">${bi(tx.none)}</p>`}
      ${upd.length ? `<p class="banner warn" id="iso-upd-hint">${bi('tpl.preset_update_hint', { N: upd.length })}</p>` : ''}
      ${pmAdd.length ? `<p class="banner info" id="iso-pm-hint">${bi('tpl.pm_apply_hint', { N: pmAdd.length })}</p>` : ''}
      <div class="lib-list" id="iso-list">${list.map(row).join('')}</div>`,
    actions: [{ label: bi('btn.cancel'), value: null }]
      .concat(upd.length ? [{ label: bi('tpl.preset_update', { N: upd.length }), kind: left.length ? '' : 'primary', value: { op: 'update', keys: upd.map((t) => t.key) } }] : [])
      .concat(pmAdd.length ? [{ label: bi('tpl.pm_apply', { N: pmAdd.length }), kind: left.length || upd.length ? '' : 'primary', value: { op: 'pm', keys: pmAdd.map((t) => t.key) } }] : [])
      .concat(left.length && r.data.migrated !== false
        ? [{ label: bi('tpl.iso_create'), kind: 'primary', read: (w) => ({ op: 'seed', keys: $$('#iso-list input:checked', w).map((i) => i.value) }) }] : []),
    onOpen: (w) => {
      const all = $('#iso-all', w);
      if (all) all.addEventListener('change', () => { $$('#iso-list input:not([disabled])', w).forEach((i) => { i.checked = all.checked; }); });
    }
  });
  if (!pick || !pick.keys || !pick.keys.length) return false;
  busy(btn, true);
  const res = await writeWithPin(pick.op === 'pm' ? 'template.pmApply' : pick.op === 'update' ? 'template.isoUpdate' : 'template.isoSeed', { keys: pick.keys });
  busy(btn, false);
  if (res.ok && pick.op === 'pm') { toast(bi('tpl.pm_applied', { N: (res.data.updated || []).length }), 'ok'); await afterCommit(); return true; }
  if (res.ok && pick.op === 'update') { toast(bi('tpl.preset_updated', { N: (res.data.updated || []).length }), 'ok'); await afterCommit(); return true; }
  if (res.ok) { toast(bi('tpl.iso_created', { N: (res.data.created || []).length }), 'ok'); await afterCommit(); return true; }
  writeFail(res);
  return false;
}

/** Chọn hạng mục từ thư viện (nhiều mục một lần) */
async function pickFromLibrary() {
  const lib = (await recs('LIBRARY_ITEM')).filter((x) => x.active !== false).sort((a, b) => (a.sort_order || 999) - (b.sort_order || 999));
  const body = GROUPS.map((g) => {
    const list = lib.filter((x) => (x.group_key || 'OTHER') === g);
    if (!list.length) return '';
    return `<h3 class="lib-group">${bi('grp.' + g)}</h3>${list.map((x) => `<label class="check lib-pick"><input type="checkbox" value="${esc(x.item_id)}"><span>${esc(x.name_vi || x.name_zh)}${x.name_zh && x.name_vi ? ` <span class="zh">${esc(x.name_zh)}</span>` : ''}
      <span class="muted small"> · ${bi('input_type.' + x.input_type)}${stdText(x, 'vi') ? ' · ' + esc(stdText(x, 'vi')) : ''}</span></span></label>`).join('')}`;
  }).join('');
  const ids = await dialog({
    title: bi('tpl.add_from_lib'),
    body: `<p class="muted small">${bi('tpl.lib_hint')}</p><div class="lib-list">${body}</div>`,
    actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('tpl.add_selected'), kind: 'primary', read: (w) => $$('input[type=checkbox]:checked', w).map((i) => i.value) }]
  });
  if (!ids || !ids.length) return [];
  return ids.map((id) => {
    const x = lib.find((l) => l.item_id === id);
    const it = { ...x, library_item_id: x.item_id, item_key: '', required: true, photo_on_fail: false };
    delete it.item_id;
    return it;
  });
}

/** keep: phần đang sửa dở {revision, items, open, fields} giữ lại khi vẽ lại màn sau khi lưu lịch bảo dưỡng, gán máy, ngừng dùng (d1.48) */
export async function renderTemplateForm(view, { shell, params, keep = null }) {
  const isNew = !params.id;
  const tpl = isNew ? null : await byId('TEMPLATE', params.id);
  shell.setScreen({ title: isNew ? 'tpl.new' : 'tpl.edit', back: '/templates' });
  if (needC3(view)) return;
  if (!isNew && !tpl) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.not_found')}</p></div>`; return; }
  const sh = shifts();
  const saved = isNew ? [] : (await templateItems(tpl.template_id)).map((x) => ({ ...x }));
  // Người khác vừa lên phiên bản mẫu thì không giữ phần đang sửa (tránh ghi đè bản mới)
  const kept = keep && !isNew && Number(keep.revision) === Number(tpl.revision) ? keep : null;
  const items = kept ? kept.items : saved;
  const id = isNew ? uuid() : tpl.template_id;
  let freq = tpl ? tpl.frequency : 'SHIFT';
  const curShifts = tpl ? String(tpl.shifts || '').split(',').filter(Boolean) : sh.map((s) => String(s.no));
  const asg = isNew ? [] : (await recs('ASSIGNMENT')).filter((a) => a.template_id === id && a.active);
  const macs = await mapOf('MACHINE');
  const online = navigator.onLine && !app.offline;
  // Lịch bảo dưỡng theo Kế hoạch năm (d1.25): mỗi việc bảo dưỡng (hạng mục có chu kỳ) một dòng; sửa lịch không lên phiên bản mẫu
  const pmItems = saved.filter(isPmItem);
  const plan = tpl ? pmPlan(tpl) : {};
  const planSec = !pmItems.length ? '' : `<section class="card" id="tp-plan"><h2>${bi('tpl.plan_title')}</h2><p class="muted small">${bi('tpl.plan_hint')}</p>
    <div class="table-wrap"><table class="tbl"><thead><tr><th>${bi('rpt.col_item')}</th><th>${bi('ie.cycle')}</th><th>${bi('tpl.plan_dates')}</th><th></th></tr></thead><tbody>
    ${pmItems.map((it) => { const d = plan[it.item_key] || []; return `<tr><td>${esc(it.name_vi || it.name_zh)}</td><td>${bi('cycle.' + it.cycle)}</td>
      <td>${d.length ? `${bi('tpl.plan_n', { N: d.length })} <span class="muted small">(${esc(d.slice(0, 4).map((x) => x.slice(8, 10) + '/' + x.slice(5, 7)).join(', '))}${d.length > 4 ? '…' : ''})</span>` : `<span class="tag warn">${bi('tpl.plan_none')}</span>`}</td>
      <td><button type="button" class="btn tiny" data-plan="${esc(it.item_key)}"${online && it.item_key ? '' : ' disabled'}>${ICON.calendar}<span>${bi('tpl.plan_edit')}</span></button></td></tr>`; }).join('')}
    </tbody></table></div></section>`;

  view.innerHTML = `<div class="tpl-form">
    <section class="card">
      ${isNew ? '' : `<div class="row between"><span class="code">${esc(tpl.template_code)}</span><span class="muted small">${bi('rpt.revision', { N: tpl.revision })} · ${bi('tpl.machines_n', { N: asg.length })}</span></div>`}
      ${bilingualInputs('name', tpl, { labelKey: 'tpl.name', maxlength: 120 })}
      <div class="form-grid">
        <div class="fld" data-field="frequency"><label for="f-frequency">${bi('tpl.frequency')} <span class="req">*</span></label>
          <select class="inp sel" id="f-frequency">${FREQS.map((f) => `<option value="${f}"${f === freq ? ' selected' : ''}>${esc(biText('freq_each.' + f))}</option>`).join('')}</select><div class="ferr"></div></div>
        <div class="fld" data-field="shifts" id="shift-box"${freq === 'SHIFT' ? '' : ' hidden'}><label>${bi('tpl.shifts')}</label>
          <div class="row">${sh.map((s) => `<label class="check"><input type="checkbox" data-shift="${s.no}"${curShifts.includes(String(s.no)) ? ' checked' : ''}><span>${bi(dayOnly(sh) ? 'shift.day' : 'shift.name' + s.no)} <span class="muted small">${esc(s.start)}–${esc(s.end)}</span></span></label>`).join('')}</div><div class="ferr"></div></div>
        <div class="fld" data-field="week_day" id="wd-box"${freq === 'WEEK' ? '' : ' hidden'}><label for="f-week_day">${bi('tpl.week_day')}</label>
          <select class="inp sel" id="f-week_day">${[1, 2, 3, 4, 5, 6, 7].map((d) => `<option value="${d}"${d === (tplWeekDay(tpl) || 1) ? ' selected' : ''}>${esc(biText('weekday.' + d))}</option>`).join('')}</select>
          <div class="muted small">${bi('tpl.week_day_hint')}</div><div class="ferr"></div></div>
      </div>
      <div class="fld" data-field="off_days" id="off-box"${freq === 'SHIFT' || freq === 'DAY' ? '' : ' hidden'}><label class="check"><input type="checkbox" id="f-off_days"${tpl && tpl.off_days === true ? ' checked' : ''}><span>${bi('tpl.off_days')}</span></label>
        <div class="muted small">${bi('tpl.off_days_hint')}</div><div class="ferr"></div></div>
      <div class="fld" data-field="form_code"><label for="f-form_code">${bi('tpl.form_code')}</label>
        <input class="inp" id="f-form_code" maxlength="40" autocomplete="off" value="${esc(tpl ? tpl.form_code || '' : '')}" placeholder="BM-CĐ-07-02"><div class="muted small">${bi('tpl.form_code_hint')}</div><div class="ferr"></div></div>
      ${bilingualInputs('note', tpl, { labelKey: 'tpl.note', required: false, maxlength: 300, area: true })}
      ${isNew ? '' : `<p class="muted small">${bi('tpl.revision_hint')}</p>`}
    </section>
    <h2 class="sec-title">${bi('tpl.items')} <span class="muted" id="tp-count"></span></h2>
    <div id="tp-items"></div>
    <div class="row"><button type="button" class="btn small" id="tp-lib">${ICON.library}<span>${bi('tpl.add_from_lib')}</span></button>
      <button type="button" class="btn small" id="tp-blank">${ICON.plus}<span>${bi('tpl.add_blank')}</span></button></div>
    ${planSec}
    <p class="form-err err"></p>
    <div class="row form-actions"><button type="button" class="btn primary" id="tp-save"${online ? '' : ' disabled'}>${bi('btn.save')}</button>
      <a class="btn" href="#/templates">${bi('btn.cancel')}</a></div>
    ${online ? '' : `<p class="banner warn">${bi('sync.need_network')}</p>`}
    ${isNew ? '' : `<section class="card"><h2>${bi('tpl.assigned')}</h2>
      ${asg.length ? `<div class="chips">${asg.map((a) => { const m = macs.get(a.machine_id); return m ? `<a class="chip" href="#/m/${encodeURIComponent(m.machine_id)}">${esc(m.machine_code)}</a>` : ''; }).join('')}</div>` : `<p class="muted">${bi('tpl.assigned_none')}</p>`}
      <div class="row"><button type="button" class="btn small primary" id="tp-assign"${online && tpl.active ? '' : ' disabled'}>${ICON.plus}<span>${bi('tpl.assign')}</span></button>
        <button type="button" class="btn small${tpl.active ? ' danger' : ''}" id="tp-archive"${online ? '' : ' disabled'}>${ICON.archive}<span>${bi(tpl.active ? 'tpl.archive' : 'tpl.unarchive')}</span></button>
        <button type="button" class="btn small danger" id="tp-purge"${online ? '' : ' disabled'}>${ICON.trash}<span>${bi('tpl.purge')}</span></button></div>
      <p class="muted small">${bi('tpl.archive_hint')}</p></section>`}
  </div>`;
  wireForm(view);
  const box = $('#tp-items', view);
  const fields = () => $$('.tpl-form input, .tpl-form select, .tpl-form textarea', view).filter((x) => !box.contains(x) && (x.id || x.dataset.shift));
  const fkey = (x) => x.id || 'shift-' + x.dataset.shift;
  if (kept) fields().forEach((x) => { const v = kept.fields[fkey(x)]; if (v === undefined) return; if (x.type === 'checkbox') x.checked = v; else x.value = v; });
  // Ô đang mở (đang sửa) giữ mở qua các lần vẽ lại; hạng mục cũ thu gọn, hạng mục mới thêm thì mở
  const open = kept ? kept.open : new Set();
  // Đọc lại các ô đang sửa trước mỗi lần vẽ lại danh sách (thêm/xóa/đổi thứ tự): sửa tại chỗ để giữ đúng đối tượng trong `open`
  const sync = () => { $$('.ie', box).forEach((b, i) => { Object.assign(items[i], readItem(b, [])); if (b.classList.contains('closed')) open.delete(items[i]); else open.add(items[i]); }); };
  const draw = () => {
    box.innerHTML = items.map((it, i) => itemEditorHtml(it, i, { move: true, del: true, count: items.length, closed: !open.has(it), cycle: true })).join('') || `<div class="card empty-state"><p class="muted">${bi('tpl.no_items')}</p></div>`;
    $('#tp-count', view).textContent = items.length ? `(${items.length})` : '';
    wireItems(box);
  };
  draw();
  box.addEventListener('click', (e) => {
    const up = e.target.closest('[data-up]'), down = e.target.closest('[data-down]'), del = e.target.closest('[data-del]');
    if (!up && !down && !del) return;
    sync();
    if (up) { const i = Number(up.dataset.up); [items[i - 1], items[i]] = [items[i], items[i - 1]]; }
    if (down) { const i = Number(down.dataset.down); [items[i + 1], items[i]] = [items[i], items[i + 1]]; }
    if (del) items.splice(Number(del.dataset.del), 1);
    draw();
  });
  const freqBoxes = () => { freq = $('#f-frequency', view).value; $('#shift-box', view).hidden = freq !== 'SHIFT'; $('#wd-box', view).hidden = freq !== 'WEEK'; $('#off-box', view).hidden = freq !== 'SHIFT' && freq !== 'DAY'; };
  if (kept) freqBoxes();
  $('#f-frequency', view).addEventListener('change', freqBoxes);
  /** Vẽ lại (lịch, máy đã gán, trạng thái mẫu mới) mà giữ phần đang sửa */
  const redraw = () => {
    sync();
    return renderTemplateForm(view, { shell, params, keep: { revision: tpl.revision, items, open, fields: Object.fromEntries(fields().map((x) => [fkey(x), x.type === 'checkbox' ? x.checked : x.value])) } });
  };
  $('#tp-lib', view).addEventListener('click', async () => { sync(); const add = await pickFromLibrary(); add.forEach((x) => open.add(x)); items.push(...add); draw(); });
  $('#tp-blank', view).addEventListener('click', () => {
    sync();
    const blank = { item_key: '', name_vi: '', name_zh: '', group_key: 'OTHER', input_type: 'NUMBER', std_type: 'RANGE', required: true };
    open.add(blank);
    items.push(blank);
    draw();
    const last = $$('.ie', box).pop();
    if (last) { last.scrollIntoView({ block: 'center' }); $('[data-k="name_vi"]', last).focus(); }
  });
  $('#tp-save', view).addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    sync();
    const errs = [];
    const its = $$('.ie', box).map((b, i) => readItem(b, errs, 'items.' + i + '.'));
    const p = {
      template_id: id, name_vi: $('#f-name_vi', view).value.trim(), name_zh: $('#f-name_zh', view).value.trim(),
      note_vi: $('#f-note_vi', view).value.trim(), note_zh: $('#f-note_zh', view).value.trim(),
      form_code: $('#f-form_code', view).value.trim(), off_days: $('#f-off_days', view).checked,
      frequency: $('#f-frequency', view).value, shifts: $$('[data-shift]', view).filter((c) => c.checked).map((c) => c.dataset.shift), items: its
    };
    if (p.frequency === 'WEEK') p.week_day = Number($('#f-week_day', view).value);
    if (!p.name_vi && !p.name_zh) errs.push({ field: 'name', key: 'field.one_lang' });
    if (p.frequency === 'SHIFT' && !p.shifts.length) errs.push({ field: 'shifts', key: 'tpl.shifts_required' });
    if (!its.length) errs.push({ field: 'items', key: 'tpl.items_required' });
    its.forEach((it, i) => { if (!it.name_vi && !it.name_zh) errs.push({ field: 'items.' + i + '.name_vi', key: 'field.one_lang' }); });
    if (errs.length) { showItemErrors(view, errs); return; }
    busy(btn, true);
    const res = await writeOnline('template.edit', p, { expected_version: tpl ? tpl.record_version : 0 });
    busy(btn, false);
    if (res.ok) {
      const d = res.data || {};
      toast(d.new_revision && !isNew ? bi('tpl.saved_rev', { N: d.template ? d.template.revision : '' }) : bi('form.saved'), 'ok');
      await afterCommit();
      navigate('/templates/' + encodeURIComponent(id), { replace: true });
      return;
    }
    if (res.code === 'VALIDATION_ERROR') { showItemErrors(view, res.errors || []); return; }
    writeFail(res);
  });
  const as = $('#tp-assign', view);
  if (as) as.addEventListener('click', async () => { if (await assignDialog(tpl, asg)) redraw(); });
  $$('[data-plan]', view).forEach((b) => b.addEventListener('click', async () => {
    const it = pmItems.find((x) => x.item_key === b.dataset.plan);
    if (it && await planDialog(tpl, it, plan)) redraw();
  }));
  const ar = $('#tp-archive', view);
  if (ar) ar.addEventListener('click', async () => {
    const ok = await dialog({ title: bi(tpl.active ? 'tpl.archive' : 'tpl.unarchive'), body: `<p>${bi(tpl.active ? 'tpl.archive_q' : 'tpl.unarchive_q')}</p>`,
      actions: [{ label: bi('btn.cancel'), value: false }, { label: bi(tpl.active ? 'tpl.archive' : 'tpl.unarchive'), kind: tpl.active ? 'danger' : 'primary', value: true }] });
    if (!ok) return;
    const res = await writeOnline('template.archive', { template_id: tpl.template_id, active: !tpl.active }, { expected_version: tpl.record_version });
    if (res.ok) { toast(bi('form.saved'), 'ok'); await afterCommit(); redraw(); return; }
    writeFail(res);
  });
  const pg = $('#tp-purge', view);
  if (pg) pg.addEventListener('click', async () => { if (await purgeFlow([tpl.template_id], pg)) navigate('/templates', { replace: true }); });
}

/* ---------------- Lịch bảo dưỡng (d1.25) ---------------- */

/** Sửa lịch một việc bảo dưỡng: lịch 12 tháng của một năm, chạm ngày để bật/tắt; lưu bằng template.edit plan_json (không lên phiên bản) */
async function planDialog(tpl, it, plan) {
  const cur = new Set(plan[it.item_key] || []);
  // Tháng đã chốt của khu vực có máy gán mẫu (d1.33): ngày kế hoạch trong tháng đó không đổi được (máy chủ chặn MONTH_LOCKED)
  const locked = await lockChecker();
  const macs = await mapOf('MACHINE');
  const areas = [...new Set((await recs('ASSIGNMENT')).filter((a) => a.template_id === tpl.template_id).map((a) => String((macs.get(a.machine_id) || {}).area_id || '')))];
  const ymLocked = (ym) => areas.some((ar) => !!locked(ym, ar));
  const years = [...new Set([...cur].map((d) => d.slice(0, 4)))].sort();
  let year = years.length ? years[years.length - 1] : today().slice(0, 4);
  const nYear = () => [...cur].filter((d) => d.startsWith(year)).length;
  const cal = () => Array.from({ length: 12 }, (_, m) => {
    const ym = `${year}-${String(m + 1).padStart(2, '0')}`;
    const n = new Date(Date.UTC(Number(year), m + 1, 0)).getUTCDate();
    const lead = (new Date(Date.UTC(Number(year), m, 1)).getUTCDay() + 6) % 7;
    const lk = ymLocked(ym);
    const cells = Array.from({ length: lead }, () => '<span class="pc-d blank"></span>').join('')
      + Array.from({ length: n }, (_, k) => { const d = `${ym}-${String(k + 1).padStart(2, '0')}`; return `<button type="button" class="pc-d${cur.has(d) ? ' on' : ''}" data-d="${d}"${lk ? ' disabled' : ''}>${k + 1}</button>`; }).join('');
    return `<div class="pc-m${lk ? ' oc-locked' : ''}"><h4>${bi('period.month', { M: String(m + 1).padStart(2, '0') + '/' + year })}${lk ? ` <span class="badge t-navy lock-badge">${ICON.lock}${bi('lock.month_locked_short')}</span>` : ''}</h4><div class="pc-g">${cells}</div></div>`;
  }).join('');
  const out = await dialog({
    title: bi('tpl.plan_edit'),
    wide: true,
    body: `<p><strong>${esc(it.name_vi || it.name_zh)}</strong> · ${bi('cycle.' + it.cycle)}</p><p class="muted small">${bi('tpl.plan_edit_hint')}</p>
      <div class="row"><button type="button" class="btn tiny" id="pl-prev">‹</button><strong id="pl-year"></strong><button type="button" class="btn tiny" id="pl-next">›</button>
      <span class="muted small" id="pl-n"></span></div><div class="plan-cal" id="pl-cal"></div>`,
    actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('btn.save'), kind: 'primary', read: () => [...cur].sort() }],
    onOpen: (w) => {
      const draw = () => { $('#pl-cal', w).innerHTML = cal(); $('#pl-year', w).textContent = year; $('#pl-n', w).innerHTML = bi('tpl.plan_n', { N: nYear() }); };
      draw();
      $('#pl-prev', w).addEventListener('click', () => { year = String(Number(year) - 1); draw(); });
      $('#pl-next', w).addEventListener('click', () => { year = String(Number(year) + 1); draw(); });
      $('#pl-cal', w).addEventListener('click', (e) => {
        const b = e.target.closest('[data-d]');
        if (!b) return;
        const d = b.dataset.d;
        if (cur.has(d)) cur.delete(d); else cur.add(d);
        b.classList.toggle('on', cur.has(d));
        $('#pl-n', w).innerHTML = bi('tpl.plan_n', { N: nYear() });
      });
    }
  });
  if (!out) return false;
  const next = { ...plan, [it.item_key]: out };
  if (!out.length) delete next[it.item_key];
  const res = await writeOnline('template.edit', { template_id: tpl.template_id, plan_json: { v: 1, items: next } }, { expected_version: tpl.record_version });
  if (res.ok) { toast(bi('form.saved'), 'ok'); await afterCommit(); return true; }
  writeFail(res);
  return false;
}


/* ---------------- Xóa hẳn mẫu ---------------- */

/** "XÓA", "xoa", "Xóa"… đều được (cùng quy tắc với purgeConfirmOk_ của máy chủ) */
const confirmOk = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'D').trim().toUpperCase() === 'XOA';

/** Chọn các mẫu để xóa hẳn (mọi mẫu, kể cả đã ngừng); trả danh sách template_id */
async function pickPurge(all) {
  const list = all.slice().sort((a, b) => String(a.template_code).localeCompare(String(b.template_code)));
  return dialog({
    title: bi('tpl.purge'),
    wide: true,
    body: `<p class="muted small">${bi('tpl.purge_pick_hint')}</p>
      <input class="inp" id="pg-q" data-noenter placeholder="${esc(biText('tpl.purge_search'))}" autocomplete="off">
      <div class="lib-list" id="pg-list">${list.map((t) => `<label class="check lib-pick" data-q="${esc((t.template_code + ' ' + (t.form_code || '') + ' ' + nameText(t)).toLowerCase())}"><input type="checkbox" value="${esc(t.template_id)}">
        <span><span class="code">${esc(t.template_code)}</span> ${esc(nameText(t))}${t.form_code ? ` <span class="muted small">· ${esc(t.form_code)}</span>` : ''}${t.active ? '' : ` <span class="badge t-grey">${bi('tpl.archived')}</span>`}</span></label>`).join('')}</div>`,
    actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('tpl.purge_next'), kind: 'danger', read: (w) => $$('#pg-list input:checked', w).map((i) => i.value) }],
    onOpen: (w) => {
      const q = $('#pg-q', w);
      q.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); $$('[data-q]', w).forEach((l) => { l.hidden = !!t && !l.dataset.q.includes(t); }); });
    }
  });
}

/**
 * Xóa hẳn mẫu: máy chủ đếm trước những gì sẽ bị xóa → xác nhận → PIN. Mẫu chưa có lượt kiểm: Trưởng bộ phận / Quản trị.
 * Mẫu đã có lượt kiểm: chỉ owner; báo số lượt kiểm / bất thường / lý do bỏ sót / ảnh sẽ bị xóa theo, khuyên sao lưu trước,
 * phải gõ chữ XÓA. Có người vừa kiểm thêm (số đếm đổi) → xem lại. Xóa xong máy này và mọi điện thoại tự tải lại dữ liệu.
 */
async function purgeFlow(ids, btn) {
  for (let round = 0; round < 3; round++) {
    busy(btn, true);
    const r = await api('template.purgeInfo', { template_ids: ids }, { retry: true });
    busy(btn, false);
    if (!r.ok) { toast(esc(resMsg(r)), 'err'); return false; }
    const d = r.data;
    const list = d.templates || [];
    const hist = list.filter((t) => t.has_history);
    const blocked = hist.length > 0 && !d.is_owner;
    const sum = (k) => fmtNumber(list.reduce((n, t) => n + (Number(t[k]) || 0), 0));
    const row = (t) => `<div class="card rec-card purge-row${t.has_history ? ' purge-hist' : ''}">
        <div class="rec-top"><span class="code">${esc(t.template_code)}${t.form_code ? ` <span class="muted small">· ${esc(t.form_code)}</span>` : ''}</span>
          ${t.has_history && !d.is_owner ? `<span class="tag warn">${bi('tpl.purge_need_owner')}</span>` : ''}${t.active ? '' : `<span class="badge t-grey">${bi('tpl.archived')}</span>`}</div>
        <div class="rec-name">${biName(t)}</div>
        <div class="muted small">${bi('tpl.purge_counts', { I: t.items, G: t.assignments, R: t.runs, A: t.abnormals, M: t.missed, P: t.documents })}</div>
        ${t.first_date ? `<div class="muted small">${bi('tpl.purge_span', { F: fmtDate(t.first_date), T: fmtDate(t.last_date) })}${t.abnormals_open ? ` · ${bi('tpl.purge_open', { N: t.abnormals_open })}` : ''}</div>` : ''}</div>`;
    const backup = hist.length && !blocked ? `<div class="purge-backup">
        <p>${d.last_backup_at ? `${bi('tpl.purge_backup_last', { T: fmtDateTime(d.last_backup_at) })} ${badge('backup_status.' + (d.last_backup_status || 'FAILED'))}` : bi('tpl.purge_backup_none')}</p>
        <p class="muted small">${bi('tpl.purge_backup_hint')}</p></div>
      <div class="fld"><label for="pg-confirm">${bi('tpl.purge_type')}</label><input class="inp" id="pg-confirm" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XÓA"></div>` : '';
    const v = await dialog({
      title: bi('tpl.purge'),
      wide: true,
      body: `${blocked ? `<p class="banner err">${bi('tpl.purge_owner_only')}</p>`
          : hist.length ? `<p class="banner err">${bi('tpl.purge_hist', { R: sum('runs'), A: sum('abnormals'), M: sum('missed'), P: sum('documents') })}</p>`
            : `<p class="banner warn">${bi('tpl.purge_plain', { N: list.length })}</p>`}
        <div class="cards purge-list">${list.map(row).join('')}</div>${backup}`,
      actions: [{ label: bi('btn.cancel'), value: null }]
        .concat(hist.length && !blocked && roleLevel() >= 4 ? [{ label: bi('tpl.purge_backup_open'), value: { backup: true } }] : [])
        .concat(blocked ? [] : [{ label: bi('tpl.purge_do', { N: list.length }), kind: 'danger', read: (w) => ({ confirm: ($('#pg-confirm', w) || {}).value || '' }) }]),
      onOpen: (w) => {
        const inp = $('#pg-confirm', w);
        if (!inp) return;
        const go = $$('.modal-actions .btn', w).pop();
        const upd = () => { go.disabled = !confirmOk(inp.value); };
        inp.addEventListener('input', upd);
        upd();
      }
    });
    if (!v) return false;
    if (v.backup) { navigate('/admin/backup'); return false; }
    const expect = Object.fromEntries(list.map((t) => [t.template_id, { runs: t.runs, abnormals: t.abnormals, missed: t.missed, documents: t.documents }]));
    busy(btn, true);
    toast(`<span class="spinner tiny"></span> ${bi('tpl.purging', { N: list.length })}`);
    const res = await writeWithPin('template.purge', { template_ids: ids, confirm_text: v.confirm, expect });
    busy(btn, false);
    if (res.ok) {
      toast(bi('tpl.purged', { N: res.data && res.data.purged ? res.data.purged.length : list.length }), 'ok');
      await afterCommit();
      return true;
    }
    if (res.code === 'VALIDATION_ERROR' && (res.errors || []).some((e) => e.code === 'PURGE_COUNTS_CHANGED')) { toast(bi('tpl.purge_changed'), 'err'); continue; }
    writeFail(res);
    return false;
  }
  return false;
}

/** Lỗi theo trường của máy chủ: "items.3.std_max" → ô của hạng mục 3 */
function showItemErrors(view, errors) {
  const general = [];
  $$('.ferr', view).forEach((e) => { e.textContent = ''; });
  $$('.bad', view).forEach((e) => e.classList.remove('bad'));
  let first = null;
  for (const e of errors) {
    const m = /^items\.(\d+)\.(.+)$/.exec(e.field || '');
    const msg = e.message_vi ? `${e.message_vi} · ${e.message_zh || ''}` : biText(e.key || e.code);
    let box = null;
    if (m) {
      const card = $(`.ie[data-ie="${m[1]}"]`, view);
      if (card) card.classList.remove('closed');
      const f = m[2] === 'name' ? 'name_vi' : m[2];
      box = card && ($(`[data-field="${f}"] > .ferr`, card) || $('.ie-preview', card));
    } else box = $(`[data-field="${(e.field || '').replace(/_(vi|zh)$/, '')}"] > .ferr`, view) || $(`[data-field="${e.field}"] > .ferr`, view);
    if (box) { box.textContent = msg; (box.closest('.fld, .bi-pair, .ie') || box).classList.add('bad'); if (!first) first = box; } else general.push(msg);
  }
  $('.form-err', view).textContent = general.join(' · ');
  if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
  toast(bi('form.fix_errors'), 'err');
}

/** Gán mẫu cho nhiều máy một lần (lọc theo khu vực, tìm theo mã/tên) */
async function assignDialog(tpl, asg) {
  const have = new Set(asg.map((a) => a.machine_id));
  const areas = await mapOf('AREA');
  const list = (await recs('MACHINE')).filter((m) => m.active && !have.has(m.machine_id) && inMyAreas(m.area_id))
    .sort(macCmp);
  if (!list.length) { toast(bi('tpl.assign_none_left')); return false; }
  const ids = await dialog({
    title: `${bi('tpl.assign')} · ${esc(nameText(tpl))}`,
    body: `<input class="inp" id="as-q" data-noenter placeholder="${esc(biText('mac.search'))}" autocomplete="off">
      <div class="lib-list" id="as-list">${list.map((m) => `<label class="check lib-pick" data-q="${esc((m.machine_code + ' ' + nameText(m) + ' ' + nameText(areas.get(m.area_id))).toLowerCase())}"><input type="checkbox" value="${esc(m.machine_id)}"><span><span class="code">${esc(m.machine_code)}</span> ${esc(nameText(m))} <span class="muted small">${esc(nameText(areas.get(m.area_id)))}</span></span></label>`).join('')}</div>`,
    actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('tpl.assign'), kind: 'primary', read: (w) => $$('#as-list input:checked', w).map((i) => i.value) }],
    onOpen: (w) => { const q = $('#as-q', w); q.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); $$('[data-q]', w).forEach((l) => { l.hidden = !!t && !l.dataset.q.includes(t); }); }); }
  });
  if (!ids || !ids.length) return false;
  const btn = document.getElementById('tp-assign');
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  toast(`<span class="spinner tiny"></span> ${bi('tpl.assigning', { N: ids.length })}`);
  const res = await writeOnline('assignment.add', { template_id: tpl.template_id, machine_ids: ids });
  if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
  if (res.ok) { toast(bi('tpl.assigned_n', { N: (res.data.added || 0) + (res.data.reactivated || 0) }), 'ok'); await afterCommit(); return true; }
  writeFail(res);
  return false;
}

/* ---------------- Thư viện hạng mục ---------------- */

export async function renderLibrary(view, { shell }) {
  shell.setScreen({ title: 'tpl.library', back: '/templates' });
  if (needC3(view)) return;
  const lib = (await recs('LIBRARY_ITEM')).sort((a, b) => (a.sort_order || 999) - (b.sort_order || 999));
  const online = navigator.onLine && !app.offline;
  view.innerHTML = `<div class="toolbar"><div class="row"><button type="button" class="btn small primary" id="lb-new"${online ? '' : ' disabled'}>${ICON.plus}<span>${bi('lib.new')}</span></button></div></div>
    <p class="muted small">${bi('lib.hint')}</p>
    ${GROUPS.map((g) => {
      const list = lib.filter((x) => (x.group_key || 'OTHER') === g);
      if (!list.length) return '';
      return `<h2 class="grp-title">${bi('grp.' + g)}</h2><div class="cards">${list.map((x) => `<div class="card rec-card${x.active === false ? ' dim' : ''}">
        <div class="rec-top"><strong>${biName(x)}</strong>${x.active === false ? `<span class="badge t-grey">${bi('tpl.archived')}</span>` : ''}</div>
        <div class="muted small">${bi('input_type.' + x.input_type)}${stdText(x, 'vi') ? ' · ' + bi('chk.std') + ': ' + esc(stdText(x, 'vi')) : ''}${x.builtin ? ' · ' + bi('lib.builtin') : ''}</div>
        <div class="row"><button type="button" class="btn tiny" data-edit="${esc(x.item_id)}"${online ? '' : ' disabled'}>${ICON.edit}<span>${bi('btn.edit')}</span></button></div></div>`).join('')}</div>`;
    }).join('')}`;
  const again = () => renderLibrary(view, { shell });
  const open = async (x) => {
    const isNew = !x;
    const it = x || { group_key: 'OTHER', input_type: 'NUMBER', std_type: 'RANGE' };
    const v = await dialog({
      title: bi(isNew ? 'lib.new' : 'lib.edit'),
      wide: true,
      body: `<div class="lib-edit">${itemEditorHtml(it, 0)}<label class="check"><input type="checkbox" id="lb-active"${it.active === false ? '' : ' checked'}><span>${bi('lib.active')}</span></label><p class="form-err err"></p></div>`,
      actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('btn.save'), kind: 'primary', read: (w) => w }],
      onOpen: (w) => wireItems(w),
      keepOpen: async (w) => {
        const errs = [];
        const p = readItem($('.ie', w), errs);
        delete p.item_key; delete p.library_item_id; delete p.required; delete p.photo_on_fail;
        p.item_id = isNew ? uuid() : x.item_id;
        p.active = $('#lb-active', w).checked;
        if (!p.name_vi && !p.name_zh) errs.push({ field: 'name_vi', key: 'field.one_lang' });
        if (errs.length) { showErrors(w, errs); return false; }
        const res = await writeOnline('library.edit', p, { expected_version: isNew ? 0 : x.record_version });
        if (res.ok) return true;
        if (res.code === 'VALIDATION_ERROR') { showErrors(w, res.errors); return false; }
        writeFail(res);
        return false;
      }
    });
    if (v) { toast(bi('form.saved'), 'ok'); await afterCommit(); again(); }
  };
  $('#lb-new', view).addEventListener('click', () => open(null));
  $$('[data-edit]', view).forEach((b) => b.addEventListener('click', () => open(lib.find((x) => x.item_id === b.dataset.edit))));
}

