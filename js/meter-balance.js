// Điện nước Phiên 5 (d1.27): thất thoát — báo Trưởng bộ phận ở Chờ xử lý khi đồng hồ tổng vượt ngưỡng / nhánh lớn hơn tổng trong tháng
// vừa xong, ghi cách xử lý (in trong báo cáo tháng). Lấy ý M&E d4.26.
// Số do máy chủ tính (meter.balanceAlerts: cần chỉ số cả tháng, điện thoại chỉ giữ 45 ngày). Bản trên máy (meta) giúp mở app không phải chờ
// mạng; hỏi lại nền khi cũ hơn 30 phút hoặc sang tháng mới — sang tháng mới mục của tháng trước tự hết (không cần bấm gì).
import { api, badge, bi, esc, fmtDate, fmtNumber, nameText, session } from './core.js';
import { getMeta, setMeta } from './sync.js';
import { can, roleLevel, today, inMyAreas, monthLock } from './data.js';

const META = 'ut:bal_alerts';
const FRESH_MS = 30 * 60 * 1000;
const DELAY_MS = 4000;
const LOSS_DEFAULT = { ELECTRICITY: 3, WATER: 5 };
let inflight = null;
let timer = null;

/** Tháng vừa kết thúc theo ngày trên máy: 'yyyy-mm' */
export function prevMonth(t = today()) {
  const y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

const uid = () => (session.user && session.user.user_id) || '';
const sig = (x) => (x ? x.ym + JSON.stringify(x.items.map((i) => [i.meter_id, i.status, i.pct, i.tol, i.note ? i.note.record_version : 0])) : '');

/** Hỏi máy chủ ngay (trả bản mới hoặc null); bản đổi → phát cs:pending-changed để vẽ lại số Chờ xử lý */
export function fetchBalanceAlerts() {
  if (inflight) return inflight;
  if (!navigator.onLine) return Promise.resolve(null);
  inflight = (async () => {
    try {
      const prev = await getMeta(META);
      const r = await api('meter.balanceAlerts', {}, { retry: true });
      if (!r.ok || !r.data || !Array.isArray(r.data.items)) return null;
      const rec = { ym: r.data.ym, items: r.data.items, migrated: r.data.migrated !== false, at: Date.now(), uid: uid() };
      await setMeta(META, rec);
      if (sig(rec) !== sig(prev)) window.dispatchEvent(new Event('cs:pending-changed'));
      return rec;
    } catch (e) { return null; } finally { inflight = null; }
  })();
  return inflight;
}

/** Hỏi lại nền (trễ vài giây để lượt mở app/đồng bộ đi trước) */
function refreshSoon() {
  if (inflight || timer || !navigator.onLine) return;
  timer = setTimeout(() => { timer = null; fetchBalanceAlerts(); }, DELAY_MS);
}

/** Bản trên máy của tháng vừa xong (cũ thì hỏi lại nền); null khi không có quyền / chưa có */
export async function balanceAlerts({ refresh = true } = {}) {
  if (roleLevel() < 3 || !(await can('meter.balanceAlerts'))) return null;
  const rec = await getMeta(META);
  const ok = rec && rec.ym === prevMonth() && rec.uid === uid();
  if (refresh && (!ok || !rec.at || Date.now() - rec.at > FRESH_MS)) refreshSoon();
  return ok ? rec : null;
}

/** Ghi lại một mục sau khi ghi cách xử lý (không chờ máy chủ tính lại) */
export async function rememberNote(meterId, note) {
  const rec = await getMeta(META);
  if (!rec || !Array.isArray(rec.items)) return;
  const it = rec.items.find((x) => x.meter_id === meterId);
  if (it) it.note = note;
  await setMeta(META, rec);
}

/** Mục còn chờ xử lý: vượt ngưỡng / nhánh lớn hơn tổng, chưa ghi cách xử lý, khu vực mình, tháng chưa chốt */
export async function lossPending() {
  const rec = await balanceAlerts();
  if (!rec) return [];
  const out = [];
  for (const x of rec.items) {
    if ((x.status !== 'OVER' && x.status !== 'UNDER') || x.note || !inMyAreas(x.area_id)) continue;
    if (await monthLock(rec.ym, x.area_id)) continue;
    out.push(x);
  }
  return out;
}

/** Ngưỡng chung theo loại (Cấu hình) */
export function tolCommon(t) {
  const k = t === 'WATER' ? 'meter_loss_tol_water' : 'meter_loss_tol_elec';
  const v = (session.settings || {})[k];
  return v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? LOSS_DEFAULT[t] : Number(v);
}

/** Ngưỡng của một đồng hồ tổng: {pct, own} */
export function tolOf(m) {
  const v = m && m.loss_tol_pct;
  const own = v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  return own ? { pct: Number(v), own: true } : { pct: tolCommon(m && m.utility_type), own: false };
}

const ymText = (ym) => `${Number(ym.slice(5, 7))}/${ym.slice(0, 4)}`;

/** Dòng tóm tắt một mục: "Tháng 10/2026: tổng 310 m³, cộng nhánh 341 m³, chênh -31 m³ (-10 %) — ngưỡng 5 %" */
export function lossSubHtml(ym, x) {
  const n = (v) => (v === null || v === undefined ? '—' : fmtNumber(v));
  return bi('bal.pend_sub', { M: ymText(ym), P: n(x.consumption), C: n(x.children_sum), L: n(x.loss), U: esc(x.unit || ''),
    X: x.pct === null || x.pct === undefined ? '—' : `${fmtNumber(x.pct, 2)} %`, T: fmtNumber(x.tol, 1) });
}

/** Thẻ một đồng hồ tổng ở Chờ xử lý (tab Thất thoát) */
export function lossCardHtml(ym, x, { dis = '', locked = false } = {}) {
  const n = x.note;
  return `<div class="card loss-card" data-loss="${esc(x.meter_id)}">
    <div class="row between"><span class="code">${esc(x.meter_code)}</span><span class="row">${x.tol_own ? `<span class="badge t-grey">${bi('bal.tol_own')}</span>` : ''}${badge('balance_status.' + x.status)}</span></div>
    <div class="rec-name">${esc(nameText(x))} <span class="muted small">· ${bi('utility_type.' + x.utility_type)}</span></div>
    <div class="small">${lossSubHtml(ym, x)}</div>
    ${n ? `<div class="abn-note"><strong>${bi('bal.noted')}:</strong> ${esc(n.resolution_vi || n.resolution_zh)}${n.resolution_vi && n.resolution_zh ? ` <span class="zh">${esc(n.resolution_zh)}</span>` : ''}
      <div class="muted small">${esc(n.resolved_by_name || '')}${n.resolved_at ? ' · ' + esc(fmtDate(n.resolved_at)) : ''}</div></div>` : ''}
    <div class="row">${locked ? '' : `<button type="button" class="btn small${n ? '' : ' primary'}" data-loss-note="${esc(x.meter_id)}"${dis}>${bi(n ? 'bal.edit_note' : 'bal.write_note')}</button>`}
      <a class="btn small" href="#/reports/utilities?ym=${esc(ym)}&t=${esc(x.utility_type)}&a=&m=${encodeURIComponent(x.meter_id)}">${bi('bal.see_report')}</a></div>
  </div>`;
}

