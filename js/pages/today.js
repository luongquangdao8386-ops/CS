// Kiểm tra hôm nay: ca đang chạy, vòng tiến độ, nút quét, danh sách máy phải kiểm kỳ này theo khu vực, việc chờ Trưởng bộ phận
import { bi, biText, esc, badge, fmtDate, nameText } from '../core.js';
import { ICON } from '../ui.js';
import { isWide } from '../shell.js';
import { dueList, roleLevel, today, currentShift, nowMs, shifts, openAbnormals, missedPeriods, unconfirmedDays, users, userName, stillTodo } from '../data.js';
import { periodSpan, dayOnly } from '../judge.js';
import { scanAndOpen } from '../app.js';
import { meterDueList, needsRead } from '../meters.js';
import { meDue, meOpenCount, meTag } from '../me-pm.js';

let filter = 'todo';

/** Vừa Lưu một phiếu: đang xem "Tất cả" thì về "Chưa kiểm", để phiếu vừa kiểm không nằm lẫn với phiếu chưa kiểm (d1.61) */
export function leaveAllFilter() { if (filter === 'all') filter = 'todo'; }

/** Nhãn trạng thái một phiếu kỳ này */
export function stateBadge(st) {
  if (st.key === 'OFFDAY') return badge('off.' + st.kind);
  if (st.key === 'PARTIAL') return badge('state.PARTIAL', { N: st.filled, M: st.total });
  if (st.key === 'FAIL' || st.key === 'WARN') return badge('state.' + st.key, { N: st.n });
  return badge('state.' + st.key);
}

/** Thẻ bảo dưỡng của phiếu kỳ này (d1.25): "Bảo dưỡng 2" (vàng) · "quá hạn" (đỏ) · "Đã bảo dưỡng" (xanh) */
export function pmTag(pm) {
  if (!pm) return '';
  const left = pm.n - pm.done;
  if (!left) return `<span class="tag pm-tag ok">${bi('pm.tag_done')}</span>`;
  return `<span class="tag pm-tag${pm.overdue ? ' over' : ''}">${bi(pm.overdue ? 'pm.tag_over' : 'pm.tag_due', { N: left })}</span>`;
}

/** "Mỗi ca · 10 mục" */
export function freqText(tpl, items) {
  return `${bi('freq_each.' + tpl.frequency)}${items ? ` · ${bi('home.items_n', { N: items })}` : ''}`;
}

function lastText(last, um) {
  if (!last) return '';
  const res = last.fail_count ? 'state_short.FAIL' : last.warn_count ? 'state_short.WARN' : 'state_short.DONE';
  const when = last.work_date === today() ? biText('home.today') : fmtDate(last.work_date);
  return ` · ${bi('home.last')}: ${esc(when)}${last.shift ? ' ' + bi('shift.n', { N: last.shift }) : ''}, ${bi(res)}${um ? ` (${esc(userName(um, last.checked_by))})` : ''}`;
}

function ring(done, total) {
  const r = 38, c = 2 * Math.PI * r;
  const k = total ? done / total : 0;
  return `<svg class="ring" width="92" height="92" viewBox="0 0 92 92" role="img" aria-label="${esc(biText('home.ring_aria', { N: done, M: total }))}">
    <circle cx="46" cy="46" r="${r}" fill="none" stroke="#E2E6EB" stroke-width="10"/>
    ${done ? `<circle cx="46" cy="46" r="${r}" fill="none" stroke="#17324F" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(c * k).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 46 46)"/>` : ''}
  </svg>`;
}

function leftText(ms) {
  if (ms <= 0) return '';
  const m = Math.round(ms / 60000);
  return biText('home.left', { H: Math.floor(m / 60), M: m % 60 });
}

export async function renderToday(view, { shell }) {
  shell.setScreen({ title: 'today.title' });
  const lvl = roleLevel();
  // Phiếu tuần/tháng chỉ hiện từ ngày hẹn tới khi kiểm xong; hôm sau không hiện nữa tới kỳ sau (d1.62)
  const every = await dueList();
  const list = every.filter((d) => !d.hide);
  const nHide = every.length - list.length;
  const um = await users();
  // Việc bảo dưỡng làm ở M&E hôm nay / quá hạn trên máy (d1.32): thẻ "M&E n" — chỉ để biết, không tính vào Chưa kiểm
  const meN = meOpenCount(await meDue());
  // Ngày nghỉ theo lịch (mẫu "Nghỉ theo lịch", chưa kiểm): không phải kiểm — chỉ hiện ở "Tất cả", vẫn mở kiểm được
  // Bảo dưỡng định kỳ (d1.25): ngày nghỉ mà có việc bảo dưỡng đến hạn thì phiếu vẫn là "Chưa kiểm". Phiếu đã Lưu mà còn việc bảo dưỡng
  // rời "Chưa kiểm" sang ngăn "Còn bảo dưỡng" (d1.61), không nằm lẫn với phiếu chưa kiểm
  const pmOpen = (d) => !!d.pm && d.pm.done < d.pm.n;
  const isTodo = (d) => stillTodo(d.state) || (d.state.key === 'OFFDAY' && pmOpen(d));
  const isPmLeft = (d) => !isTodo(d) && pmOpen(d);
  const due = list.filter((d) => d.period && (d.state.key !== 'OFFDAY' || pmOpen(d)));
  const off = list.filter((d) => !d.period);
  const offDay = list.filter((d) => d.state.key === 'OFFDAY' && !pmOpen(d));
  const n = {
    done: due.filter((d) => !isTodo(d)).length,
    todo: due.filter(isTodo).length,
    pm: due.filter(isPmLeft).length,
    fail: due.filter((d) => d.state.key === 'FAIL').length,
    warn: due.filter((d) => d.state.key === 'WARN').length
  };
  const cs = currentShift();
  const sh = shifts();
  const span = cs.def ? periodSpan('SHIFT', { date: cs.work_date }, cs.shift, sh) : null;
  // Việc chờ Trưởng bộ phận
  let pend = null;
  if (lvl >= 3) pend = { abn: (await openAbnormals()).length, missed: (await missedPeriods()).length, days: (await unconfirmedDays()).length };
  const pick = {
    todo: isTodo,
    pm: isPmLeft,
    fail: (d) => d.state.key === 'FAIL',
    done: (d) => !isTodo(d),
    all: () => true
  };
  if (!pick[filter] || (filter === 'pm' && !n.pm)) filter = 'todo';
  const shown = (filter === 'all' ? list : due).filter(pick[filter]);
  // Đọc đồng hồ điện nước đến hạn (người kiểm trở lên): cần đọc nằm dưới "Chưa kiểm", đã đọc dưới "Đã kiểm"; số trên ngăn chỉ đếm phiếu
  // máy cho khớp thẻ ca (d1.62), đồng hồ có số riêng ở đầu mục Đọc đồng hồ
  const mAll = lvl >= 2 ? await meterDueList() : [];
  const mPick = { todo: (x) => needsRead(x.due), pm: () => false, fail: () => false, done: (x) => x.due.state === 'DONE', all: () => true };
  const mShown = mAll.filter(mPick[filter]);
  const mDue = mAll.filter((x) => needsRead(x.due)).length;
  // Nhóm theo khu vực
  const groups = new Map();
  for (const d of shown) {
    const k = d.area ? d.area.area_id : '';
    if (!groups.has(k)) groups.set(k, { area: d.area, items: [] });
    groups.get(k).items.push(d);
  }
  const gList = [...groups.values()].sort((a, b) => String(a.area ? a.area.area_code || a.area.name_vi : '~').localeCompare(String(b.area ? b.area.area_code || b.area.name_vi : '~')));
  const item = (d) => {
    const href = d.period ? '#/check/' + encodeURIComponent(d.asg.assignment_id) : '#/m/' + encodeURIComponent(d.mac.machine_id);
    const sub = d.state.key === 'LOCAL' ? ` · ${bi('home.local_wait')}` : (d.run ? ` · ${esc(userName(um, d.run.checked_by))}${['WEEK', 'MONTH'].includes(d.tpl.frequency) && d.run.work_date ? ` · ${bi('home.checked_on', { D: fmtDate(d.run.work_date) })}` : ''}` : lastText(d.last, null))
      + (d.sched && isTodo(d) ? ` · <span${d.sched < d.period.work_date ? ' class="t-amber-text"' : ''}>${bi('home.sched', { D: fmtDate(d.sched).slice(0, 5) })}</span>` : '')
      + (d.state.key === 'SENDFAIL' || d.state.draft ? ` · <span class="t-red-text">${bi('home.draft_stuck')}</span>` : '');
    return `<a class="due-item st-${d.state.key.toLowerCase()}${d.period && (d.state.key !== 'OFFDAY' || pmOpen(d)) ? '' : ' dim'}" href="${href}">
      <div class="due-main"><div class="due-top"><span class="code">${esc(d.mac.machine_code)}</span>${d.period ? stateBadge(d.state) : badge('state.OFF_SHIFT')}${pmTag(d.pm)}${meTag(meN.get(d.mac.machine_id))}</div>
      <div class="due-name">${esc(nameText(d.mac))}</div>
      <div class="muted small">${esc(nameText(d.tpl))} · ${freqText(d.tpl, d.items)}${sub}</div></div>${ICON.chevron}</a>`;
  };
  const chips = [['todo', 'home.f_todo', n.todo], ...(n.pm ? [['pm', 'home.f_pm', n.pm]] : []), ['fail', 'home.f_fail', n.fail], ['done', 'home.f_done', n.done], ['all', 'home.f_all', list.length]];
  const { icoOf, dueBadge, dueHint } = mAll.length ? await import('./meters.js') : {};
  const mItem = (x) => `<a class="due-item ut-due st-${x.due.state.toLowerCase()}" href="#/meters/${encodeURIComponent(x.m.meter_id)}${needsRead(x.due) ? '/read' : ''}">
      ${icoOf(x.m.utility_type)}<div class="due-main"><div class="due-top"><span class="code">${esc(x.m.meter_code)}</span>${dueBadge(x.m, x.due)}</div>
      <div class="due-name">${esc(nameText(x.m))}</div>
      <div class="muted small">${bi('freq_each.' + (x.m.read_freq || 'DAY'))}${dueHint(x.m, x.due) ? ' · ' + dueHint(x.m, x.due) : ''}</div></div>${ICON.chevron}</a>`;
  const meterHtml = mShown.length ? `<div class="area-head ut-today-head"><h3><a href="#/meters">${ICON.utilities}${bi('ut.today_title')}</a></h3>${mDue ? `<span class="muted small">${bi('ut.due_n', { N: mDue })}</span>` : ''}</div><div class="due-list">${mShown.map(mItem).join('')}</div>` : '';
  const shiftCard = `<section class="card shift-card">
      <div class="shift-head"><h2>${cs.def ? `${bi(dayOnly(sh) ? 'shift.day' : 'shift.name' + cs.shift)} <span class="muted">${esc(cs.def.start)} – ${esc(cs.def.end)}</span>` : bi('home.no_shift')}</h2>
        ${span ? `<span class="muted small">${esc(leftText(span.end - nowMs()))}</span>` : ''}</div>
      <div class="shift-body"><div class="ring-box">${ring(n.done, due.length)}<div class="ring-num"><strong>${n.done}/${due.length}</strong><span>${bi('home.ring_unit')}</span></div></div>
        <div class="kcounts">
          <div class="kc"><strong>${n.done}</strong><span>${bi('home.c_done')}</span></div>
          <div class="kc"><strong>${n.todo}</strong><span>${bi('home.c_todo')}</span></div>
          <div class="kc red"><strong>${n.fail}</strong><span>${bi('home.c_fail')}</span></div>
          <div class="kc amber"><strong>${n.warn}</strong><span>${bi('home.c_warn')}</span></div>
        </div></div>
      ${mDue ? `<a class="ut-shift-line small" href="#/meters">${ICON.utilities}<span>${bi('ut.today_due', { N: mDue })}</span></a>` : ''}
    </section>`;
  const pendCard = pend && (pend.abn || pend.missed || pend.days) ? `<a class="card pend-card" href="#/pending">
      <div class="pend-title">${ICON.alert}<strong>${bi('home.pending_me')}</strong>${ICON.chevron}</div>
      <div class="pend-rows">${pend.abn ? `<span class="t-red-text">${bi('pend.n_abn', { N: pend.abn })}</span>` : ''}${pend.missed ? `<span>${bi('pend.n_missed', { N: pend.missed })}</span>` : ''}${pend.days ? `<span>${bi('pend.n_days', { N: pend.days })}</span>` : ''}</div></a>` : '';
  const listHtml = `<div class="chips" role="tablist">${chips.map(([k, l, c]) => `<button type="button" class="chip${filter === k ? ' on' : ''}" data-f="${k}">${bi(l)} <b>${c}</b></button>`).join('')}</div>
    ${gList.map((g) => {
      const left = g.items.filter((d) => d.period && isTodo(d)).length;
      return `<div class="area-head"><h3>${g.area ? esc(nameText(g.area)) : bi('home.no_area')}</h3>${left ? `<span class="muted small">${bi('home.left_n', { N: left })}</span>` : ''}</div>
        <div class="due-list">${g.items.map(item).join('')}</div>`;
    }).join('') || (meterHtml ? '' : `<div class="card empty-state"><p class="muted">${filter === 'todo' && !due.length && offDay.length ? bi('home.offday_all', { K: biText('off.' + offDay[0].state.kind) }) : bi(list.length ? (filter === 'todo' ? 'home.all_done' : 'home.none_filter') : (lvl >= 3 ? 'home.no_assign_c3' : 'home.no_assign'))}</p>
      ${!list.length && lvl >= 3 ? `<a class="btn small primary" href="#/machines">${bi('nav.machines')}</a>` : ''}</div>`)}
    ${meterHtml}
    ${n.pm && filter === 'todo' ? `<p class="t-amber-text small">${bi('home.pm_left_n', { N: n.pm })}</p>` : ''}
    ${nHide && (filter === 'todo' || filter === 'all') ? `<p class="muted small">${bi('home.hide_n', { N: nHide })}</p>` : ''}
    ${off.length && filter !== 'all' ? `<p class="muted small">${bi('home.off_shift_n', { N: off.length })}</p>` : ''}
    ${offDay.length && filter !== 'all' ? `<p class="muted small">${bi('home.offday_n', { N: offDay.length, K: biText('off.' + offDay[0].state.kind) })}</p>` : ''}`;
  const scanBtn = `<button type="button" class="scan-big" id="h-scan">${ICON.scan}<span>${bi('home.scan')}</span></button>`;
  view.innerHTML = isWide()
    ? `<div class="home-web"><div class="home-web-main">${listHtml}</div><aside class="home-web-side">${shiftCard}${scanBtn}${pendCard}</aside></div>`
    : `${shiftCard}${scanBtn}${pendCard}${listHtml}`;
  view.querySelector('#h-scan').addEventListener('click', () => scanAndOpen());
  view.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; renderToday(view, { shell }); }));
}
