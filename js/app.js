// Điều khiển app sau đăng nhập: khung, định tuyến, đồng bộ nền, quét QR máy
import { bi, esc, session, resMsg } from './core.js';
import { getMeta, pullChanges, queueItems, flushQueue, takeWriteChanges, pruneOldEpochDrafts, localFail } from './sync.js';
import { mountShell, isWide } from './shell.js';
import { route, match, currentPath, queryParams, navigate, back, startRouter, refresh, lastNavKind } from './router.js';
import { invalidate, boot as bootData, dueList, pendingCount, recs, inMyAreas, can } from './data.js';
import { toast, dialog, reloadFreshHtml, wireReloadFresh, resetListChunks } from './ui.js';
import { openScanner, parseScan, resolveScan, qrStateText } from './scan.js';
import { markScanned } from './scan-gate.js';

export const app = {
  shell: null,
  offline: false,
  /** máy chủ đang bảo trì (SYSTEM_MAINTENANCE): chỉ xem dữ liệu trên máy */
  maintenance: false,
  /** do main.js gán: đăng xuất, đăng nhập lại, xử lý lỗi phiên */
  onLogout: null,
  onRelogin: null,
  onSessionError: null,
  /** do màn đang mở gán: chạy một lần khi người dùng sang màn khác (phiếu kiểm bỏ phần chưa lưu, d1.57) */
  onLeave: null
};

let lastWide = null;
let renderSeq = 0;

async function renderRoute() {
  const seq = ++renderSeq;
  const path = currentPath();
  const m = match(path);
  const shell = app.shell;
  if (!m) { navigate('/', { replace: true }); return; }
  shell.setActive(m.route.opts.nav || '');
  shell.setBackHandler((target) => back(target || '/'));
  const main = shell.view;
  main.className = 'view';
  // Mỗi địa chỉ một khung nội dung riêng: màn trước tải chậm xong muộn chỉ vẽ vào khung cũ đã gỡ
  const hash = location.hash || '#/';
  let view = main.firstElementChild;
  const redraw = !!view && view.classList.contains('view-page') && view.dataset.hash === hash;
  if (!redraw) {
    const leave = app.onLeave;
    app.onLeave = null;
    if (leave) leave();
    const fresh = document.createElement('div');
    fresh.className = 'view-page';
    fresh.dataset.hash = hash;
    main.replaceChildren(fresh);
    view = fresh;
    view.innerHTML = '<div class="loading"><div class="spinner small" aria-hidden="true"></div></div>';
  }
  const mod = path.split('/').slice(0, 2).join('/');
  const kind = lastNavKind();
  const entered = mod !== main.dataset.path && kind !== 'pop' && kind !== 'refresh';
  if (entered) resetListChunks();
  main.dataset.path = mod;
  // Màn đã bị thay không được đổi tiêu đề/nút trên header nữa
  const pageShell = Object.assign(Object.create(shell), { setScreen: (o) => { if (seq === renderSeq) shell.setScreen(o); } });
  try {
    await m.route.handler(view, { params: m.params, query: Object.fromEntries(queryParams()), shell: pageShell, app, seq, entered, isCurrent: () => seq === renderSeq });
  } catch (e) {
    if (seq !== renderSeq) return;
    view.innerHTML = `<div class="card"><p class="banner warn">${bi('err.client')}: ${esc(e && e.message)}</p>${reloadFreshHtml()}</div>`;
    wireReloadFresh(view);
    console.error(e);
  }
}

/** Cập nhật dải đồng bộ và số việc chờ */
export async function updateSyncStatus() {
  if (!app.shell) return;
  const q = await queueItems().catch(() => []);
  const mine = q.filter((o) => o.user_id === (session.user && session.user.user_id) && o.dataset_epoch === session.epoch);
  const problems = mine.filter((o) => o.state === 'CONFLICT' || o.state === 'REJECTED').length;
  app.shell.setSync({ offline: app.offline || !navigator.onLine, maintenance: !!app.maintenance, lastSync: await getMeta('last_sync'), queued: mine.length - problems, problems });
  try { app.shell.setBadge('pending', await pendingCount()); } catch (e) { console.warn(e); }
}

let syncing = null;
let syncAgain = false; // có phiếu mới lưu trong lúc đang gửi: gửi tiếp ngay trong lượt này (trước đây phải chờ lượt đồng bộ sau)

async function runSync() {
  let f = { sent: 0, committed: 0, stopped_code: null };
  for (let i = 0; i < 20; i++) {
    syncAgain = false;
    const g = await flushQueue();
    f = { ...g, sent: f.sent + g.sent, committed: f.committed + g.committed };
    if (g.stopped_code || !syncAgain) break;
  }
  if (f.stopped_code === 'SYSTEM_MAINTENANCE') { await setMaintenance(true); return { ok: false, code: f.stopped_code, committed: f.committed }; }
  if (f.stopped_code && app.onSessionError && await app.onSessionError({ code: f.stopped_code, data: f.response && f.response.data })) return { ok: false, code: f.stopped_code, handled: true, committed: f.committed };
  // Máy chủ gửi kèm thay đổi trong phản hồi gửi gộp → khỏi gọi sync.changes thêm một lượt
  const r = await pullChanges({ first: takeWriteChanges(await getMeta('cursor')) });
  if (r.code === 'SYSTEM_MAINTENANCE') { await setMaintenance(true); return { ...r, committed: f.committed }; }
  invalidate();
  const wasOff = app.offline;
  if (r.code !== 'NETWORK_ERROR') app.offline = false; // máy chủ đã trả lời
  if (r.ok && app.maintenance) { app.maintenance = false; toast(bi('sys.maintenance_over'), 'ok'); }
  await updateSyncStatus();
  if (!r.ok) {
    if (app.onSessionError && await app.onSessionError(r)) return { ...r, handled: true, committed: f.committed };
    return { ...r, committed: f.committed };
  }
  return { ok: true, committed: f.committed, applied: r.applied || (wasOff ? 1 : 0) }; // vừa nối lại: vẽ lại màn xem (nút cần mạng sáng lên)
}

/** Máy chủ đang bảo trì: app chỉ xem dữ liệu trên máy; mỗi phút hỏi lại */
export async function setMaintenance(on) {
  app.maintenance = on;
  if (on) app.offline = true;
  await updateSyncStatus();
}

let rechecking = false;
async function recheckMaintenance() {
  if (!app.shell || !app.maintenance || rechecking || !navigator.onLine || document.visibilityState !== 'visible') return;
  rechecking = true;
  try {
    const r = await syncNow({ quiet: true });
    if (r && r.ok) refresh();
  } finally { rechecking = false; }
}
setInterval(recheckMaintenance, 60000);

/**
 * Đồng bộ ngay: gửi hàng chờ rồi lấy thay đổi. Trả {ok, code, committed}.
 * Hai lần gọi trùng nhau dùng chung một lượt, không gửi hai lần.
 */
export async function syncNow({ quiet = false } = {}) {
  if (!navigator.onLine) { if (!quiet) toast(bi('sync.need_network'), 'err'); return { ok: false, code: 'NETWORK_ERROR' }; }
  const start = () => syncing || (syncing = runSync().catch(localFail).finally(() => { syncing = null; }));
  if (syncing) syncAgain = true;
  let r = await start();
  // Lưu đúng lúc lượt trước đang lấy thay đổi (đã gửi xong): gửi thêm một lượt ngay
  if (syncAgain && r.ok) r = await start();
  if (!r.ok) { if (!quiet && !r.handled) toast(esc(resMsg(r)), 'err'); return r; }
  if (r.committed) toast(bi('sync.committed_n', { N: r.committed }), 'ok');
  else if (!quiet) toast(bi('sync.done'), 'ok');
  return r;
}

/** Sau một thao tác ghi COMMITTED: lấy thay đổi (dùng luôn thay đổi máy chủ gửi kèm phản hồi ghi nếu cùng cursor) */
export async function afterCommit() {
  const r = await pullChanges({ first: takeWriteChanges(await getMeta('cursor')) });
  invalidate();
  await updateSyncStatus();
  return r;
}

/** Mở máy vừa quét: một mẫu đang tới kỳ → vào thẳng màn kiểm; nhiều mẫu → màn máy để chọn */
export async function openMachine(machineId, { replace = false } = {}) {
  const due = (await dueList({ all: true })).filter((d) => d.mac.machine_id === machineId && d.period);
  // Ngày nghỉ theo lịch: mẫu nghỉ hôm nay không tính khi chọn (vd Chủ nhật máy phát chỉ còn biểu chạy thử tuần)
  // — trừ khi hôm nay có việc bảo dưỡng theo kế hoạch (d1.25: tủ điện làm Chủ nhật)
  // Phiếu tuần/tháng hôm nay không có việc (đã xong, chưa tới ngày hẹn) cũng không tính (d1.62)
  const work = due.filter((d) => !d.hide && (d.state.key !== 'OFFDAY' || (d.pm && d.pm.done < d.pm.n)));
  const one = work.length === 1 ? work[0] : due.length === 1 ? due[0] : null;
  if (one) { navigate('/check/' + encodeURIComponent(one.asg.assignment_id), { replace }); return; }
  navigate('/m/' + encodeURIComponent(machineId), { replace });
}

/** Quét QR từ nav/menu */
export function scanAndOpen() {
  openScanner({
    onResult: async (raw, info) => {
      const r = await resolveScan(parseScan(raw, info.manual));
      if (!info.manual && r.qr_state === 'OK' && r.machine_id) markScanned(r.machine_id);
      await openResolved(r);
    }
  });
}

/** Mở đồng hồ vừa quét: người đọc được (cấp 2+, khu vực mình) → thẳng màn ghi chỉ số; không thì trang đồng hồ */
export async function openMeter(meterId, { replace = false } = {}) {
  const m = (await recs('METER')).find((x) => x.meter_id === meterId);
  const read = m && m.active !== false && inMyAreas(m.area_id) && await can('reading.create');
  navigate('/meters/' + encodeURIComponent(meterId) + (read ? '/read' : ''), { replace });
}

export async function openResolved(r, { replace = false } = {}) {
  if (r.qr_state === 'OK' && r.machine_id) { await openMachine(r.machine_id, { replace }); return; }
  if (r.qr_state === 'OK' && r.meter_id) { await openMeter(r.meter_id, { replace }); return; }
  if (r.qr_state === 'INACTIVE' && r.machine_id) { navigate('/m/' + encodeURIComponent(r.machine_id), { replace }); toast(bi('qr_inactive')); return; }
  if (r.qr_state === 'INACTIVE' && r.meter_id) { navigate('/meters/' + encodeURIComponent(r.meter_id), { replace }); toast(bi('ut.qr_inactive')); return; }
  await dialog({
    title: bi('nav.scan'),
    body: `<p>${bi(qrStateText(r.qr_state, r) || 'qr_unavailable')}</p>${r.qr_state === 'FOREIGN' && r.raw ? `<p class="raw">${esc(r.raw.slice(0, 300))}</p>` : ''}`,
    actions: [{ label: bi('btn.close'), kind: 'primary', value: true }]
  });
}

function registerRoutes() {
  const lazy = (mod, fn) => async (view, ctx) => { const m = await import(mod); return m[fn](view, ctx); };
  route('/', lazy('./pages/home.js', 'renderHome'), { nav: 'home' });
  route('/today', lazy('./pages/today.js', 'renderToday'), { nav: 'today' });
  route('/check/:assignment', lazy('./pages/check.js', 'renderCheck'), { nav: 'today' });
  route('/m/:machine', lazy('./pages/machines.js', 'renderMachine'), { nav: 'machines' });
  route('/month', lazy('./pages/month.js', 'renderMonth'), { nav: 'month' });
  route('/history', lazy('./pages/history.js', 'renderHistory'), { nav: 'home' });
  route('/pending', lazy('./pages/pending.js', 'renderPending'), { nav: 'pending' });
  route('/machines', lazy('./pages/machines.js', 'renderMachines'), { nav: 'machines' });
  route('/templates', lazy('./pages/templates.js', 'renderTemplates'), { nav: 'templates' });
  route('/templates/library', lazy('./pages/templates.js', 'renderLibrary'), { nav: 'templates' });
  route('/templates/new', lazy('./pages/templates.js', 'renderTemplateForm'), { nav: 'templates' });
  route('/templates/:id', lazy('./pages/templates.js', 'renderTemplateForm'), { nav: 'templates' });
  route('/meters', lazy('./pages/meters.js', 'renderMeters'), { nav: 'meters' });
  route('/meters/new', lazy('./pages/meters.js', 'renderMeterForm'), { nav: 'meters' });
  route('/meters/print', lazy('./pages/meters.js', 'renderLabels'), { nav: 'meters' });
  route('/meters/excel', lazy('./pages/meter-excel.js', 'renderMeterExcel'), { nav: 'meters' });
  route('/meters/grid', lazy('./pages/meter-grid.js', 'renderMeterGrid'), { nav: 'meters' });
  route('/meters/:id', lazy('./pages/meters.js', 'renderMeter'), { nav: 'meters' });
  route('/meters/:id/edit', lazy('./pages/meters.js', 'renderMeterForm'), { nav: 'meters' });
  route('/meters/:id/read', lazy('./pages/meters.js', 'renderReading'), { nav: 'meters' });
  route('/meters/:id/event', lazy('./pages/meter-events.js', 'renderMeterEvent'), { nav: 'meters' });
  route('/reports', lazy('./pages/reports.js', 'renderReports'), { nav: 'reports' });
  route('/reports/utilities', lazy('./pages/meter-report.js', 'renderMeterReport'), { nav: 'reports' });
  route('/reports/dossier', lazy('./pages/dossier.js', 'renderDossier'), { nav: 'reports' });
  route('/reports/pm', lazy('./pages/pm-report.js', 'renderPmReport'), { nav: 'reports' });
  route('/reports/forms', lazy('./pages/blank-forms.js', 'renderBlankForms'), { nav: 'reports' });
  route('/account', lazy('./pages/account.js', 'renderAccount'), { nav: 'account' });
  route('/account/drafts', lazy('./pages/drafts.js', 'renderDrafts'), { nav: 'account' });
  route('/account/conflict/:op', lazy('./pages/drafts.js', 'renderConflict'), { nav: 'account' });
  route('/admin/users', lazy('./pages/admin.js', 'renderUsers'), { nav: 'account' });
  route('/admin/status', lazy('./pages/admin.js', 'renderStatus'), { nav: 'account' });
  route('/admin/shifts', lazy('./pages/admin.js', 'renderShifts'), { nav: 'account' });
  route('/admin/offdays', lazy('./pages/admin.js', 'renderOffDays'), { nav: 'account' });
  route('/admin/scan-rule', lazy('./pages/admin.js', 'renderScanRule'), { nav: 'account' });
  route('/admin/me-link', lazy('./pages/admin.js', 'renderMeLink'), { nav: 'account' });
  route('/admin/report-logo', lazy('./pages/admin.js', 'renderReportLogo'), { nav: 'account' });
  route('/admin/background', lazy('./pages/admin.js', 'renderBackground'), { nav: 'account' });
  route('/admin/backup', lazy('./pages/admin.js', 'renderBackup'), { nav: 'account' });
  route('/admin/archive', lazy('./pages/archive.js', 'renderArchive'), { nav: 'account' });
  route('/admin/audit', lazy('./pages/admin.js', 'renderAudit'), { nav: 'account' });
  route('/admin/sample', lazy('./pages/admin.js', 'renderSample'), { nav: 'account' });
  // Link tem QR M&E (máy) hoặc tem đồng hồ Checksheet mở trong app (vd quét bằng Camera rồi chọn mở bằng Checksheet)
  route('/r/:key', async (view, ctx) => {
    const r = await resolveScan(parseScan(ctx.params.key, true));
    if (r.qr_state === 'OK' || (r.qr_state === 'INACTIVE' && r.meter_id)) { await openResolved(r, { replace: true }); return; }
    navigate('/', { replace: true });
    await openResolved(r);
  }, { nav: '' });
}

let routesReady = false;

/** Vào app (sau đăng nhập hoặc mở khóa ngoại tuyến) */
export async function enterApp(root, { offline = false, maintenance = false } = {}) {
  app.offline = offline || maintenance;
  app.maintenance = maintenance;
  app.onLeave = null; // hết phiên lúc đang ghi phiếu: không phải người dùng rời phiếu, nháp còn để ghi tiếp
  invalidate();
  const b = await bootData();
  if (!routesReady) { registerRoutes(); routesReady = true; }
  app.shell = mountShell(root, { env: b.env, onScan: scanAndOpen });
  app.shell.setSessionWarn(session.expires_at, () => app.onRelogin && app.onRelogin());
  await pruneOldEpochDrafts().catch(() => 0);
  await updateSyncStatus();
  lastWide = isWide();
  startRouter(renderRoute);
  await renderRoute();
  // Vào app khi có mạng: gửi nháp của người này ở nền
  if (!offline) sendMineInBackground();
}

async function hasMineQueued() {
  const uid = session.user && session.user.user_id;
  return !!uid && (await queueItems().catch(() => [])).some((o) => o.user_id === uid && o.dataset_epoch === session.epoch && o.state !== 'REJECTED' && o.state !== 'CONFLICT');
}

async function sendMineInBackground() {
  if (!navigator.onLine || !app.shell || !(await hasMineQueued())) return;
  refreshAfterSend(await syncNow({ quiet: true }));
}

// Đổi giữa bố cục iPhone và web khi xoay/kéo cửa sổ: vẽ lại màn hiện tại (không vẽ lại khi đang gõ trong màn kiểm)
window.addEventListener('resize', () => {
  if (!app.shell) return;
  const w = isWide();
  if (w === lastWide) return;
  lastWide = w;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.closest('.view')) return;
  refresh();
});

// Màn xem (Hôm nay, Bảng tháng, Chờ xử lý, máy) vẽ lại sau khi tự gửi nháp xong.
// Không vẽ lại màn nhập (kiểm tra, sửa mẫu), khi đang mở hộp thoại hoặc đang gõ.
const VIEW_PAGE = /^\/(today|history|month|pending|machines|m\/[^/]+|meters(\/(?!new$|print$|excel$|grid$)[^/]+)?|account(\/drafts)?)?$/;
export function refreshAfterSend(r) {
  if (!app.shell) return;
  const path = currentPath();
  if (!r || !(r.committed || r.applied) || !VIEW_PAGE.test(path) || document.querySelector('.modal')) return;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('.view')) return;
  refresh();
}

window.addEventListener('online', async () => {
  app.offline = false;
  await updateSyncStatus();
  const r = app.shell && await hasMineQueued() ? await syncNow({ quiet: true }) : null;
  refreshAfterSend(r);
});
window.addEventListener('offline', () => { updateSyncStatus(); if (app.shell && currentPath().startsWith('/account')) refresh(); });
// Báo thất thoát điện nước (d1.27) hỏi máy chủ nền xong và có thay đổi: cập nhật số Chờ xử lý, vẽ lại Trang chủ / Chờ xử lý
window.addEventListener('cs:pending-changed', async () => {
  if (!app.shell) return;
  await updateSyncStatus();
  if (!['/', '/pending'].includes(currentPath()) || document.querySelector('.modal')) return;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('.view')) return;
  refresh();
});

// d1.32: lịch bảo dưỡng M&E vừa đọc lại và có thay đổi → vẽ lại Kiểm tra hôm nay (thẻ "M&E n"); màn kiểm tự vá khung của nó
window.addEventListener('cs:me-pm-changed', () => {
  if (!app.shell || currentPath() !== '/today' || document.querySelector('.modal')) return;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('.view')) return;
  refresh();
});

// d1.28: phiếu trong hàng chờ vừa lưu máy chủ (đã ghi vào hồ sơ trên máy) → vẽ lại màn xem đang mở ngay, không đợi cả lượt đồng bộ
let sentTimer = null;
window.addEventListener('cs:sent', () => {
  if (!app.shell) return;
  clearTimeout(sentTimer);
  sentTimer = setTimeout(async () => {
    invalidate();
    await updateSyncStatus();
    refreshAfterSend({ committed: 1 });
  }, 400);
});

// Quay lại app/tab: lần đồng bộ cuối quá 1 phút thì lấy thay đổi của người khác; có thay đổi thì vẽ lại màn xem đang mở
let lastReturnSync = 0;
async function syncOnReturn() {
  if (app.maintenance) return recheckMaintenance();
  // Mở bằng PIN lúc máy chủ chậm (app.offline) mà điện thoại vẫn có mạng: cứ hỏi lại máy chủ, trước d1.47 không bao giờ tự nối lại
  if (!app.shell || !navigator.onLine || document.visibilityState !== 'visible') return;
  const last = Date.parse((await getMeta('last_sync')) || '') || 0;
  if (Date.now() - Math.max(last, lastReturnSync) < 60000) return;
  lastReturnSync = Date.now();
  refreshAfterSend(await syncNow({ quiet: true }));
}
document.addEventListener('visibilitychange', syncOnReturn);
window.addEventListener('focus', syncOnReturn);
/**
 * Còn phiếu chờ mà app vẫn đang mở (gửi lỗi mạng chập chờn, máy chủ bận): tự gửi lại mỗi phút, lỗi tiếp thì giãn dần tới 15 phút (d1.47;
 * trước đây phải thoát ra vào lại hoặc bấm Đồng bộ). Không chạy khi đang gõ.
 */
let retryWait = 1, retryLeft = 1;
export async function retryQueued() {
  if (!app.shell || app.maintenance || syncing || !navigator.onLine || document.visibilityState !== 'visible') return;
  if (!(await hasMineQueued())) { retryWait = retryLeft = 1; return; }
  if (--retryLeft > 0) return;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { retryLeft = 1; return; }
  refreshAfterSend(await syncNow({ quiet: true }));
  retryWait = (await hasMineQueued()) ? Math.min(15, retryWait * 2) : 1;
  retryLeft = retryWait;
}
setInterval(retryQueued, 60000);
// Trang Hôm nay đổi theo ca: mỗi phút vẽ lại nếu sang ca mới (không khi đang gõ)
let lastShiftKey = '';
setInterval(async () => {
  if (!app.shell || !['/', '/today'].includes(currentPath())) return;
  const { currentShift } = await import('./data.js');
  const s = currentShift();
  const k = s.work_date + '#' + s.shift;
  if (lastShiftKey && k !== lastShiftKey) refresh();
  lastShiftKey = k;
}, 60000);
