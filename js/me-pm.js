// Đọc lịch bảo dưỡng M&E (d1.32 — "Checksheet – Đọc lịch bảo dưỡng M&E"): việc bảo dưỡng "Làm ở = M&E" làm và ghi ở app M&E (phiếu bảo
// trì); Checksheet chỉ đọc (pm.me → feed.maintenance của M&E) để nhân viên quét máy biết hôm nay M&E có việc gì trên máy này.
// Bản trên máy (meta) gồm các đợt 31 ngày trước – 7 ngày sau của máy khu vực mình: mở màn không phải chờ mạng; hỏi lại nền khi cũ hơn
// 30 phút hoặc sang ngày mới. Báo cáo Kế hoạch – Thực hiện cả năm hỏi máy chủ trực tiếp (pm-report.js).
import { api, bi, biText, esc, session } from './core.js';
import { getMeta, setMeta } from './sync.js';
import { can, today } from './data.js';
import { addDaysIso } from './judge.js';

const META = 'pm:me_due';
const FRESH_MS = 30 * 60 * 1000;
const DELAY_MS = 5000;
const SOON_DAYS = 7;
let inflight = null;
let timer = null;

const uid = () => (session.user && session.user.user_id) || '';
const sig = (x) => (x ? JSON.stringify([x.today, x.ok, x.linked, (x.plans || []).map((p) => [p.plan_id, p.occ.map((o) => o.date + o.status + (o.wo || ''))])]) : '');

/** Hỏi máy chủ ngay (trả bản mới hoặc null); bản đổi → phát cs:me-pm-changed */
export function fetchMeDue() {
  if (inflight) return inflight;
  if (!navigator.onLine) return Promise.resolve(null);
  inflight = (async () => {
    try {
      if (!(await can('pm.me'))) return null;
      const prev = await getMeta(META);
      const r = await api('pm.me', { due: true }, { retry: true });
      if (!r.ok || !r.data) return null;
      const d = r.data;
      const rec = { linked: !!d.linked, ok: !!d.ok, code: d.code || '', today: d.today || today(), plans: Array.isArray(d.plans) ? d.plans : [], at: Date.now(), uid: uid() };
      // M&E không trả lời mà máy đã có bản trước của cùng người: giữ bản trước (đừng xóa việc đang hiện)
      if (!rec.ok && prev && prev.uid === rec.uid && prev.ok && rec.linked) return prev;
      await setMeta(META, rec);
      if (sig(rec) !== sig(prev)) window.dispatchEvent(new Event('cs:me-pm-changed'));
      return rec;
    } catch (e) { return null; } finally { inflight = null; }
  })();
  return inflight;
}

const stale = (rec) => !rec || !rec.at || Date.now() - rec.at > FRESH_MS || rec.today !== today();

function refreshSoon() {
  if (inflight || timer || !navigator.onLine) return;
  timer = setTimeout(() => { timer = null; fetchMeDue(); }, DELAY_MS);
}

/** Bản trên máy (cũ thì hỏi lại nền sau vài giây); null khi chưa có / người khác */
export async function meDue({ refresh = true } = {}) {
  const rec = await getMeta(META);
  const mine = rec && rec.uid === uid() ? rec : null;
  if (refresh && stale(mine)) refreshSoon();
  return mine;
}

/** Bản trên máy + hỏi lại ngay nếu cũ; onUpdate(rec) khi có bản mới (màn kiểm vá khung việc M&E, không vẽ lại cả màn) */
export async function meDueLive(onUpdate) {
  const rec = await meDue({ refresh: false });
  if (stale(rec) && navigator.onLine) {
    fetchMeDue().then((n) => { if (n && sig(n) !== sig(rec)) onUpdate(n); });
  }
  return rec;
}

/** Trạng thái một đợt tính lại theo ngày trên máy (bản đọc hôm qua: đợt hôm qua chưa làm thành quá hạn) */
function statusOn(o, day) {
  if (['DONE', 'LATE', 'CANCELLED', 'MISSED', 'OVERDUE'].includes(o.status)) return o.status;
  return o.date < day ? 'OVERDUE' : o.date === day ? 'DUE' : 'PLANNED';
}

const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

/**
 * Việc M&E của một máy cần biết ngày `day` — mỗi kế hoạch một dòng, đợt đáng chú ý nhất:
 * TODAY (đợt hôm nay chưa làm) > OVER (đợt trước chưa làm, gần nhất) > DONE (hôm nay đã làm) > SOON (≤ 7 ngày tới).
 * → [{plan, occ, kind, days, more}] — more = số đợt trước khác cũng chưa làm.
 */
export function meItemsFor(rec, machineId, day = today()) {
  if (!rec || !Array.isArray(rec.plans)) return [];
  const soon = addDaysIso(day, SOON_DAYS);
  const rank = { OVER: 0, TODAY: 1, DONE: 2, SOON: 3 };
  const out = [];
  for (const p of rec.plans) {
    if (p.machine_id !== machineId) continue;
    const c = { TODAY: [], OVER: [], DONE: [], SOON: [] };
    for (const o of p.occ || []) {
      const st = statusOn(o, day);
      if (st === 'CANCELLED') continue;
      if (o.date === day) (st === 'DONE' || st === 'LATE' ? c.DONE : c.TODAY).push(o);
      else if (o.date < day && (st === 'OVERDUE' || st === 'MISSED')) c.OVER.push(o);
      else if (o.date > day && o.date <= soon && !o.done) c.SOON.push(o);
      else if (o.date < day && o.done === day) c.DONE.push(o);
    }
    let pick = null;
    if (c.TODAY.length) pick = { kind: 'TODAY', occ: c.TODAY[0] };
    else if (c.OVER.length) pick = { kind: 'OVER', occ: c.OVER[c.OVER.length - 1] };
    else if (c.DONE.length) pick = { kind: 'DONE', occ: c.DONE[c.DONE.length - 1] };
    else if (c.SOON.length) pick = { kind: 'SOON', occ: c.SOON[0] };
    if (!pick) continue;
    out.push({ plan: p, occ: pick.occ, kind: pick.kind, days: dayDiff(pick.occ.date, day), more: c.OVER.length - (pick.kind === 'OVER' ? 1 : 0) });
  }
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || String(a.occ.date).localeCompare(String(b.occ.date)));
}

/** Số việc M&E cần làm (hôm nay / quá hạn) của mỗi máy: Map machine_id → n */
export function meOpenCount(rec, day = today()) {
  const m = new Map();
  if (!rec || !Array.isArray(rec.plans)) return m;
  const ids = new Set(rec.plans.map((p) => p.machine_id));
  for (const id of ids) {
    const n = meItemsFor(rec, id, day).filter((x) => x.kind === 'TODAY' || x.kind === 'OVER').length;
    if (n) m.set(id, n);
  }
  return m;
}

/** Thẻ ở Kiểm tra hôm nay: "M&E 1" */
export function meTag(n) {
  return n ? `<span class="tag me-tag">${bi('mepm.tag', { N: n })}</span>` : '';
}

const tName = (p) => `${esc(p.title_vi || p.title_zh)}${p.title_zh && p.title_vi ? ` <span class="zh small">${esc(p.title_zh)}</span>` : ''}`;
const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

/** Dòng chữ trạng thái một việc */
function kindText(x) {
  const o = x.occ;
  if (x.kind === 'TODAY') return `<span class="badge t-amber">${bi('mepm.k_today')}</span>${o.wo ? '' : ` <span class="muted small">${bi('mepm.no_wo')}</span>`}`;
  if (x.kind === 'OVER') return `<span class="badge t-red">${bi('pm.late_n', { N: x.days })}</span> <span class="muted small">${bi('pm.plan_on', { D: dm(o.date) })}${o.wo ? '' : ' · ' + bi('mepm.no_wo')}</span>`;
  if (x.kind === 'DONE') return `<span class="badge t-green">${bi('mepm.k_done', { D: dm(o.done || o.date) })}</span>${o.by ? ` <span class="muted small">${esc(o.by)}</span>` : ''}`;
  return `<span class="badge t-grey">${bi('mepm.k_soon', { D: dm(o.date) })}</span>`;
}

/** Khung "Bảo dưỡng ở M&E" trên màn kiểm (chỉ để biết) */
export function meCardHtml(items) {
  if (!items || !items.length) return '';
  const line = (x) => {
    const p = x.plan, o = x.occ;
    const steps = (p.steps || []).filter((s) => s.vi || s.zh);
    return `<div class="me-line k-${x.kind}">
      <div class="me-top"><span class="tag me-src">M&amp;E</span> <b>${tName(p)}</b></div>
      <div class="me-st">${kindText(x)}${x.more > 0 ? ` <span class="muted small">${bi('mepm.more_over', { N: x.more })}</span>` : ''}</div>
      <div class="muted small">${[p.plan_code, o.wo ? biText('mepm.wo', { C: o.wo }) : '', p.cycle ? biText('cycle.' + p.cycle) : ''].filter(Boolean).map(esc).join(' · ')}</div>
      ${steps.length ? `<details class="me-steps"><summary class="small">${bi('mepm.steps_n', { N: steps.length })}</summary><ol class="small">${steps.map((s) => `<li>${esc(s.vi || s.zh)}${s.zh && s.vi ? ` <span class="zh">${esc(s.zh)}</span>` : ''}</li>`).join('')}</ol></details>` : ''}
    </div>`;
  };
  return `<section class="card me-pm" id="ck-me"><h2 class="grp-title">${bi('mepm.title')}</h2>
    <p class="muted small">${bi('mepm.hint')}</p>${items.map(line).join('')}</section>`;
}
