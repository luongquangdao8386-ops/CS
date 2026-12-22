// d1.37: Nhập bảng chỉ số (Trưởng bộ phận, Quản trị; cần mạng) — điền nhiều chỉ số trên một bảng rồi lưu một lần.
//  - Theo ngày: một tháng, hàng = ngày 1…cuối tháng + ngày 1 tháng sau (số đầu ngày 1 tháng sau = số cuối tháng), cột = đồng hồ.
//  - Theo tháng: cả năm, xếp như sổ giấy (d1.38): hàng đầu = số đầu năm (đọc 01/01), rồi Tháng 1 … Tháng 12 = số cuối tháng, đọc đầu
//    ngày 1 tháng sau (Tháng 12/2026 = số đọc 01/01/2027, nhập được từ 01/01/2027 — hàng chưa tới hiện mờ); dưới mỗi ô là tiêu thụ tháng.
//  - Ô đã có số trên máy chủ (lần đọc đầu tiên của ngày đó) hiện xám, không sửa ở đây (sửa ở trang đồng hồ). Ô trống thì gõ;
//    "≈" hoặc "~" đầu số = số ước lượng (d1.36). Dán một khối ô chép từ Excel vào một ô → điền xuống / sang phải.
//  - Lưu: dùng lại cửa nhập Excel của máy chủ (meter.importCheck xem trước → meter.import có PIN): còn ô lỗi thì không ghi gì,
//    ô lỗi tô đỏ kèm lý do. Lúc đọc = ngày của hàng + "giờ đọc" chung. Bảng đang điền giữ trên máy (nháp) tới khi lưu xong.
import { bi, biText, esc, api, fmtNumber, nameText, L, resMsg } from '../core.js';
import { ICON, toast, dialog, $, $$, setViewHtml } from '../ui.js';
import { can, mapOf, inMyAreas, nowMs } from '../data.js';
import { app, afterCommit } from '../app.js';
import { writeWithPin, writeFail, busy, loadFormDraft, saveFormDraft, clearFormDraft, parseNumberInput } from '../form.js';
import { UTILITY_TYPES, UNIT, meterData, curMultiplier, vnLocal } from '../meters.js';
import { icoOf } from './meters.js';

const online = () => navigator.onLine && !app.offline;
const pad2 = (n) => String(n).padStart(2, '0');
const MAX_READINGS = 3000;   // = METER_IMPORT_MAX_READINGS_ của máy chủ
const G = { mode: 'day', ym: '', year: 0, type: '', area: '', hm: '08:00', vals: {}, errs: {}, key: '' };
/** Số đã có trên máy chủ, đệm 60 giây theo bộ lọc: key → {at, data: {`${meter_id}|${date}`: {v, t, e}}} */
const have = new Map();
let renderNo = 0; // đổi tháng / loại nhanh: lần vẽ trước trả lời muộn thì bỏ (d1.51)

/** Nháp ghi sau 0,4 giây ngừng gõ; đổi kỳ ngay sau khi gõ thì ghi luôn đúng kỳ vừa gõ (d1.51) */
const pend = { timer: null, save: null };
function draftLater() {
  const key = G.key, vals = G.vals;
  clearTimeout(pend.timer);
  pend.save = () => saveFormDraft(key, { vals, hm: G.hm });
  pend.timer = setTimeout(draftNow, 400);
}
async function draftNow() {
  clearTimeout(pend.timer);
  const save = pend.save;
  pend.save = null;
  if (save) await save();
}
function draftDrop() { clearTimeout(pend.timer); pend.save = null; }

const today = () => vnLocal(nowMs()).slice(0, 10);
const addMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`; };
const daysIn = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const wdOf = (iso) => { const w = new Date(iso + 'T00:00:00Z').getUTCDay(); return w === 0 ? 7 : w; };
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const periodKey = () => (G.mode === 'day' ? G.ym : String(G.year));
const draftKey = () => `ut-grid:${G.mode}:${periodKey()}`;

/**
 * Hàng của bảng: [{date (ngày đọc), last, open (số đầu năm), month (tháng tiêu thụ 1–12), future}].
 * Theo ngày: bỏ ngày sau hôm nay. Theo tháng: giữ đủ 13 hàng, hàng có ngày đọc chưa tới thì khóa (future).
 */
function rowsOf() {
  const out = [];
  const t = today();
  if (G.mode === 'day') {
    const n = daysIn(G.ym);
    for (let d = 1; d <= n; d++) out.push({ date: `${G.ym}-${pad2(d)}`, last: false });
    out.push({ date: `${addMonth(G.ym, 1)}-01`, last: true });
    return out.filter((r) => r.date <= t);
  }
  out.push({ date: `${G.year}-01-01`, open: true });
  for (let m = 1; m <= 12; m++) out.push({ date: `${addMonth(`${G.year}-${pad2(m)}`, 1)}-01`, month: m });
  return out.map((r) => ({ ...r, future: r.date > t }));
}

/** Ô gõ: "≈1234,5" / "~1234" → {value, est, error} */
export function parseCell(s) {
  let t = String(s ?? '').trim();
  let est = false;
  if (/^[≈~]/.test(t)) { est = true; t = t.slice(1).trim(); }
  if (!t) return { value: null, est, error: est ? 'VALUE' : null };
  const r = parseNumberInput(t);
  if (r.error) return { value: null, est, error: r.error };
  if (r.ambiguous && t.includes('.')) return { value: null, est, error: 'AMB' };
  return { value: r.value, est, error: null };
}

async function fetchHave(meters, rows) {
  const key = JSON.stringify([G.mode, periodKey(), G.type, G.area]);
  const c = have.get(key);
  if (c && Date.now() - c.at < 60000) return c.data;
  const data = {};
  const ids = meters.map((m) => m.meter_id);
  if (!ids.length || !rows.length) return data;
  const base = { meter_ids: ids, ...(G.type ? { utility_type: G.type } : {}) };
  if (G.mode === 'day') {
    const r = await api('meter.summary', { ...base, from: `${G.ym}-01`, to: `${addMonth(G.ym, 1)}-01` }, { retry: true });
    if (!r.ok) throw r;
    const dl = r.data.daily;
    if (dl) {
      for (const m of dl.meters) {
        dl.days.forEach((day, i) => {
          if (m.o[i] !== null && m.o[i] !== undefined) data[`${m.meter_id}|${day}`] = { v: m.o[i], t: m.t[i] || '', e: !!(m.oe && m.oe[i]) };
        });
      }
    }
  } else {
    const yms = [];
    for (let m = 1; m <= 12; m++) { const ym = `${G.year}-${pad2(m)}`; if (`${ym}-01` <= today()) yms.push(ym); }
    const put = (id, day, v, at, e) => { if (v !== null && v !== undefined && v !== '') data[`${id}|${day}`] = { v: Number(v), t: at ? String(at).slice(11, 16) : '', e: !!e }; };
    // 12 tháng: hỏi 4 tháng một lượt
    for (let i = 0; i < yms.length; i += 4) {
      const res = await Promise.all(yms.slice(i, i + 4).map((ym) => api('meter.summary', { ...base, ym }, { retry: true })));
      res.forEach((r, j) => {
        if (!r.ok) throw r;
        const ym = yms[i + j];
        for (const x of r.data.rows) {
          put(x.meter_id, `${ym}-01`, x.opening_value, x.opening_at, x.opening_est);
          put(x.meter_id, `${addMonth(ym, 1)}-01`, x.closing_value, x.closing_at, x.closing_est);
        }
      });
    }
  }
  have.set(key, { at: Date.now(), data });
  return data;
}

/** Tiêu thụ tạm của một cột: số cuối − số đầu (đã có + đang gõ) × hệ số; số giảm → đánh dấu ô */
function columnCalc(m, rows, hv, mult) {
  const seq = [];
  for (const r of rows) {
    const k = `${m.meter_id}|${r.date}`;
    if (hv[k]) seq.push({ k, v: hv[k].v, own: false });
    else if (G.vals[k]) { const p = parseCell(G.vals[k]); if (p.value !== null) seq.push({ k, v: p.value, own: true }); }
  }
  const down = new Set();
  for (let i = 1; i < seq.length; i++) if (seq[i].v < seq[i - 1].v) down.add(seq[i].k);
  const use = seq.length > 1 && !down.size ? Math.round((seq[seq.length - 1].v - seq[0].v) * mult * 1000) / 1000 : null;
  // Tiêu thụ từng hàng (bảng theo tháng): số hàng này − số hàng ngay trên (cả hai phải có)
  const step = new Map();
  const at = new Map(seq.map((x) => [x.k, x.v]));
  for (let i = 1; i < rows.length; i++) {
    const k = `${m.meter_id}|${rows[i].date}`, kp = `${m.meter_id}|${rows[i - 1].date}`;
    if (at.has(k) && at.has(kp)) step.set(k, Math.round((at.get(k) - at.get(kp)) * mult * 1000) / 1000);
  }
  return { down, use, step };
}

function cellHtml(m, r, hv) {
  const k = `${m.meter_id}|${r.date}`;
  const h = hv[k];
  const du = G.mode === 'month' && !r.open ? `<span class="mg-du small muted" data-du="${esc(k)}"></span>` : '';
  if (h) return `<td class="num mg-have" title="${esc(biText('ut.g.have_at', { T: h.t || '' }))}">${h.e ? '≈' : ''}${fmtNumber(h.v)}${du}</td>`;
  if (r.future) return `<td class="mg-c mg-future"><span class="small muted">${bi('ut.g.from_date', { D: ddmm(r.date) + '/' + r.date.slice(0, 4) })}</span></td>`;
  const err = G.errs[k];
  return `<td class="mg-c${err ? ' bad' : ''}"><input class="inp num mg-in" type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off"
    data-k="${esc(k)}" value="${esc(G.vals[k] || '')}" aria-label="${esc(`${m.meter_code} ${ddmm(r.date)}`)}"${err ? ` title="${esc(err)}"` : ''}>${du}</td>`;
}

function rowLabel(r) {
  if (G.mode === 'month') {
    const read = `${bi('ut.g.read_on')} ${ddmm(r.date)}/${r.date.slice(0, 4)}`;
    return r.open
      ? `<th class="mg-d mg-open"><strong>${bi('ut.g.year_open', { Y: G.year })}</strong><span class="small muted">${read}</span></th>`
      : `<th class="mg-d${r.future ? ' future' : ''}"><strong>${bi('ut.g.month_n', { M: r.month, Y: G.year })}</strong><span class="small muted">${read}</span></th>`;
  }
  const wd = wdOf(r.date);
  const sub = r.last ? bi('ut.g.next_month_start') : `<span class="${wd === 7 ? 'sun' : ''}">${esc((L['wd_short.' + wd] || ['', ''])[0])}</span>`;
  return `<th class="mg-d${r.last ? ' last' : ''}"><strong>${ddmm(r.date)}</strong><span class="small muted">${sub}</span></th>`;
}

export async function renderMeterGrid(view, ctx) {
  const { shell, query = {} } = ctx;
  shell.setScreen({ title: 'ut.g.title', back: '/meters' });
  if (!(await can('meter.import'))) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.forbidden')}</p></div>`; return; }
  const t = today();
  if (query.mode === 'day' || query.mode === 'month') G.mode = query.mode;
  if (query.ym && /^\d{4}-\d{2}$/.test(query.ym)) G.ym = query.ym;
  if (query.y && /^\d{4}$/.test(query.y)) G.year = Number(query.y);
  if (!G.ym || G.ym > t.slice(0, 7)) G.ym = t.slice(0, 7);
  if (!G.year || G.year > Number(t.slice(0, 4))) G.year = Number(t.slice(0, 4));
  const my = ++renderNo;
  const stale = () => my !== renderNo || !view.isConnected || !ctx.isCurrent();
  if (!ctx.again) have.clear(); // vào màn từ nơi khác: có thể vừa sửa / hủy số ở trang đồng hồ → hỏi lại máy chủ (d1.51)
  const again = () => renderMeterGrid(view, { ...ctx, query: {}, again: true });

  // Nháp của bảng (đổi tháng/năm thì nạp nháp của kỳ đó)
  if (G.key !== draftKey()) {
    const key = draftKey();
    await draftNow();
    const dr = await loadFormDraft(key);
    if (stale()) return;
    G.key = key;
    G.vals = (dr && dr.vals) || {};
    if (dr && dr.hm) G.hm = dr.hm;
    G.errs = {};
  }
  const d = await meterData();
  const areas = await mapOf('AREA');
  if (stale()) return;
  const mine = d.meters.filter((m) => m.active !== false && inMyAreas(m.area_id));
  const usedAreas = [...new Set(mine.map((m) => m.area_id).filter(Boolean))].map((id) => areas.get(id)).filter(Boolean)
    .sort((a, b) => String(a.area_code || a.name_vi).localeCompare(String(b.area_code || b.name_vi)));
  if (G.area && !usedAreas.some((a) => a.area_id === G.area)) G.area = '';
  const areaKey = (m) => { const a = areas.get(m.area_id); return a ? String(a.area_code || a.name_vi) : '~'; };
  const meters = mine.filter((m) => (!G.type || m.utility_type === G.type) && (!G.area || m.area_id === G.area))
    .sort((a, b) => String(a.utility_type).localeCompare(String(b.utility_type)) || areaKey(a).localeCompare(areaKey(b)) || String(a.meter_code).localeCompare(String(b.meter_code)));
  const rows = rowsOf();
  const seg = (attr, k, cur, label) => `<button type="button" class="seg${cur === k ? ' on' : ''}" data-${attr}="${k}" aria-pressed="${cur === k}">${label}</button>`;
  const years = [];
  for (let y = Number(t.slice(0, 4)); y >= Number(t.slice(0, 4)) - 3; y--) years.push(y);
  const controls = `<section class="card mg-controls">
    <div class="segs">${seg('mode', 'day', G.mode, bi('ut.g.mode_day'))}${seg('mode', 'month', G.mode, bi('ut.g.mode_month'))}</div>
    <div class="row mg-filters">
      ${G.mode === 'day'
        ? `<label class="fld"><span>${bi('rpt.period')}</span><input class="inp" type="month" id="mg-ym" value="${esc(G.ym)}" max="${esc(t.slice(0, 7))}"></label>`
        : `<label class="fld"><span>${bi('ut.g.year')}</span><select class="inp sel" id="mg-year">${years.map((y) => `<option value="${y}"${y === G.year ? ' selected' : ''}>${y}</option>`).join('')}</select></label>`}
      <label class="fld"><span>${bi('ut.g.time')}</span><input class="inp" type="time" id="mg-hm" value="${esc(G.hm)}"></label>
      <label class="fld"><span>${bi('ut.col.type')}</span><select class="inp sel" id="mg-type"><option value="">${esc(biText('home.f_all'))}</option>${UTILITY_TYPES.map((u) => `<option value="${u}"${u === G.type ? ' selected' : ''}>${esc(biText('utility_type.' + u))}</option>`).join('')}</select></label>
      ${usedAreas.length > 1 ? `<label class="fld"><span>${bi('rpt.area')}</span><select class="inp sel" id="mg-area"><option value="">${esc(biText('mac.all_areas'))}</option>${usedAreas.map((a) => `<option value="${esc(a.area_id)}"${a.area_id === G.area ? ' selected' : ''}>${esc(nameText(a))}</option>`).join('')}</select></label>` : ''}
    </div>
    <details class="mg-help"><summary>${bi('ut.g.help_h')}</summary>
      <ul class="small">${['ut.g.help1', 'ut.g.help2', 'ut.g.help3', 'ut.g.help4', 'ut.g.help5'].map((k) => `<li>${bi(k)}</li>`).join('')}</ul></details>
  </section>`;
  if (!online()) {
    setViewHtml(view, `<div class="mg-page">${controls}<p class="banner warn">${bi('sync.need_network')}</p></div>`);
    wireControls(view, again);
    return;
  }
  if (!meters.length) {
    setViewHtml(view, `<div class="mg-page">${controls}<div class="card empty-state"><p class="muted">${bi('home.none_filter')}</p></div></div>`);
    wireControls(view, again);
    return;
  }
  setViewHtml(view, `<div class="mg-page">${controls}<div class="card"><p class="muted">${bi('ut.loading')}</p></div></div>`);
  wireControls(view, again);
  let hv;
  try { hv = await fetchHave(meters, rows); } catch (e) {
    if (stale()) return;
    const box = $('.mg-page > .card:last-child', view);
    if (box) box.innerHTML = `<p class="banner warn">${esc(resMsg(e))}</p><button type="button" class="btn small" id="mg-retry">${ICON.refresh}<span>${bi('btn.retry')}</span></button>`;
    const rb = $('#mg-retry', view);
    if (rb) rb.addEventListener('click', () => { have.clear(); again(); });
    return;
  }
  if (stale()) return;
  const mult = new Map(meters.map((m) => [m.meter_id, curMultiplier(m, d.segsBy.get(m.meter_id))]));
  const head = `<tr><th class="mg-d">${bi(G.mode === 'month' ? 'ut.g.month' : 'ut.g.date')}</th>${meters.map((m) => `<th class="mg-h tone-${m.utility_type === 'WATER' ? 'water' : 'elec'}">
    <span class="mg-hc">${icoOf(m.utility_type)}<span class="code">${esc(m.meter_code)}</span></span>
    <span class="mg-hn small">${esc(nameText(m))}</span><span class="muted small">${esc(m.unit || UNIT[m.utility_type] || '')}${mult.get(m.meter_id) !== 1 ? ` · ×${fmtNumber(mult.get(m.meter_id))}` : ''}</span></th>`).join('')}</tr>`;
  const body = rows.map((r) => `<tr>${rowLabel(r)}${meters.map((m) => cellHtml(m, r, hv)).join('')}</tr>`).join('');
  const foot = `<tr><th class="mg-d">${bi('ut.g.use')}</th>${meters.map((m) => `<td class="num mg-use" data-m="${esc(m.meter_id)}"></td>`).join('')}</tr>`;
  const nErr = Object.keys(G.errs).length;
  setViewHtml(view, `<div class="mg-page">${controls}
    <section class="card mg-card">
      ${nErr ? `<p class="banner warn" id="mg-errs">${bi('ut.g.has_errors', { N: nErr })}</p>` : ''}
      <div class="table-wrap mg-wrap"><table class="tbl mg-tbl mg-${G.mode}"><thead>${head}</thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>
      <p class="muted small" id="mg-count"></p>
      <div class="row form-actions">
        <button type="button" class="btn primary" id="mg-save">${ICON.check}<span>${bi('ut.g.save')}</span></button>
        <button type="button" class="btn" id="mg-clear">${ICON.trash}<span>${bi('ut.g.clear')}</span></button>
      </div>
    </section></div>`);
  wireControls(view, again);

  const filled = () => Object.entries(G.vals).filter(([k, v]) => String(v).trim() && rows.some((r) => !r.future && k.endsWith('|' + r.date)) && meters.some((m) => k.startsWith(m.meter_id + '|')) && !hv[k]);
  const refreshCol = (mid) => {
    const m = meters.find((x) => x.meter_id === mid);
    if (!m) return;
    const c = columnCalc(m, rows, hv, mult.get(mid));
    for (const r of rows) {
      const k = `${mid}|${r.date}`;
      const du = view.querySelector(`.mg-du[data-du="${CSS.escape(k)}"]`);
      if (du) du.textContent = c.step.has(k) ? (c.step.get(k) < 0 ? '−' : '+') + fmtNumber(Math.abs(c.step.get(k))) : '';
      const inp = view.querySelector(`.mg-in[data-k="${CSS.escape(k)}"]`);
      if (!inp) continue;
      const p = parseCell(inp.value);
      inp.closest('td').classList.toggle('bad', !!(G.errs[k] || p.error));
      inp.closest('td').classList.toggle('warn', c.down.has(k));
      inp.closest('td').classList.toggle('est', p.est && !p.error);
    }
    const u = view.querySelector(`.mg-use[data-m="${CSS.escape(mid)}"]`);
    if (u) u.innerHTML = c.down.size ? `<span class="t-amber-text">${bi('ut.g.decrease')}</span>` : (c.use === null ? '—' : fmtNumber(c.use));
  };
  const refreshCount = () => { const n = filled().length; $('#mg-count', view).innerHTML = bi('ut.g.count', { N: n }); $('#mg-save', view).disabled = !n; };
  meters.forEach((m) => refreshCol(m.meter_id));
  refreshCount();
  /** Bỏ các số ở những ô keys khỏi bảng đang điền; số của đồng hồ đang ẩn vì lọc loại / khu vực giữ lại (d1.51) */
  const dropVals = async (keys) => {
    draftDrop();
    keys.forEach((k) => { delete G.vals[k]; });
    G.errs = {};
    if (Object.keys(G.vals).length) await saveFormDraft(G.key, { vals: G.vals, hm: G.hm }); else await clearFormDraft(G.key);
  };
  const shownKeys = () => Object.keys(G.vals).filter((k) => meters.some((m) => k.startsWith(m.meter_id + '|')));
  const inputs = $$('.mg-in', view);
  const pos = new Map(inputs.map((el) => [el.dataset.k, el]));
  const keyAt = (ri, ci) => (rows[ri] && meters[ci] ? `${meters[ci].meter_id}|${rows[ri].date}` : null);
  const idxOf = (k) => { const [mid, date] = k.split('|'); return [rows.findIndex((r) => r.date === date), meters.findIndex((m) => m.meter_id === mid)]; };
  const setVal = (el, v) => {
    el.value = v;
    const k = el.dataset.k;
    if (String(v).trim()) G.vals[k] = String(v).trim(); else delete G.vals[k];
    delete G.errs[k];
    el.removeAttribute('title');
  };
  for (const el of inputs) {
    el.addEventListener('input', () => { setVal(el, el.value); refreshCol(el.dataset.k.split('|')[0]); refreshCount(); draftLater(); });
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const [ri, ci] = idxOf(el.dataset.k);
      const step = e.key === 'ArrowUp' ? -1 : 1;
      for (let r = ri + step; r >= 0 && r < rows.length; r += step) {
        const nx = pos.get(keyAt(r, ci));
        if (nx) { e.preventDefault(); nx.focus(); nx.select(); return; }
      }
    });
    // Dán khối ô chép từ Excel: hàng xuống dưới, cột sang phải (ô đã có số thì bỏ qua)
    el.addEventListener('paste', (e) => {
      const txt = (e.clipboardData || window.clipboardData).getData('text');
      if (!/[\t\n]/.test(String(txt).trim())) return;
      e.preventDefault();
      const lines = String(txt).replace(/\r/g, '').replace(/\n+$/, '').split('\n').map((l) => l.split('\t'));
      const [ri, ci] = idxOf(el.dataset.k);
      const touched = new Set();
      lines.forEach((cols, i) => cols.forEach((v, j) => {
        const k = keyAt(ri + i, ci + j);
        const tgt = k && pos.get(k);
        if (!tgt) return;
        setVal(tgt, v.trim());
        touched.add(k.split('|')[0]);
      }));
      touched.forEach(refreshCol);
      refreshCount();
      draftLater();
    });
  }
  $('#mg-clear', view).addEventListener('click', async () => {
    const yes = await dialog({ title: bi('ut.g.clear_q'), body: `<p class="small">${bi('ut.g.clear_body')}</p>`, actions: [{ label: bi('btn.cancel'), value: false }, { label: bi('ut.g.clear'), value: true, kind: 'danger' }] });
    if (!yes) return;
    await dropVals(shownKeys());
    again();
  });
  $('#mg-save', view).addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    if (!online()) { toast(bi('sync.need_network'), 'err'); return; }
    if (!/^\d{2}:\d{2}$/.test(G.hm)) { toast(bi('ut.g.time_need'), 'err'); return; }
    const list = filled();
    const readings = [];
    const rowKey = new Map();
    const codeOf = new Map(meters.map((m) => [m.meter_id, m.meter_code]));
    let bad = 0;
    for (const [k, v] of list) {
      const p = parseCell(v);
      if (p.error) { G.errs[k] = biText(p.error === 'AMB' ? 'ut.g.amb' : 'ut.g.bad_number'); bad++; continue; }
      const [mid, date] = k.split('|');
      const row = readings.length + 1;
      rowKey.set(row, k);
      readings.push({ row, meter_code: codeOf.get(mid), measured_at: `${date}T${G.hm}:00+07:00`, cumulative_value: p.value, note_vi: '', note_zh: '', ...(p.est ? { estimated: true } : {}) });
    }
    if (bad) { toast(bi('ut.g.has_errors', { N: bad }), 'err'); again(); return; }
    if (readings.length > MAX_READINGS) { toast(bi('ut.g.too_many', { N: MAX_READINGS }), 'err'); return; }
    const payload = { file_name: biText('ut.g.file_name', { P: G.mode === 'day' ? G.ym : String(G.year) }).slice(0, 120), meters: [], readings };
    busy(btn, true);
    const markErrors = (errs) => {
      G.errs = {};
      for (const e of errs || []) {
        const k = rowKey.get(Number(e.row));
        if (!k) continue;
        const msg = e.message_vi ? `${e.message_vi} · ${e.message_zh || ''}` : e.code;
        G.errs[k] = G.errs[k] ? `${G.errs[k]}; ${msg}` : msg;
      }
    };
    const chk = await api('meter.importCheck', payload, { retry: true });
    busy(btn, false);
    if (!chk.ok) {
      if (chk.code === 'VALIDATION_ERROR' && (chk.errors || []).some((e) => rowKey.has(Number(e.row)))) { markErrors(chk.errors); again(); return; }
      writeFail(chk);
      return;
    }
    const c = chk.data.counts;
    if (c.errors) { markErrors(chk.data.errors); toast(bi('ut.g.has_errors', { N: Object.keys(G.errs).length || c.errors }), 'err'); again(); return; }
    if (!c.readings_add) { toast(bi('ut.g.nothing_new'), 'ok'); return; }
    const tile = (key, n, cls = '') => `<div class="tile-sum${cls ? ' ' + cls : ''}"><strong>${fmtNumber(n)}</strong><span>${bi(key)}</span></div>`;
    const go = await dialog({
      title: bi('ut.g.confirm_h'),
      body: `<div class="tiles-sum">${tile('ut.x.r_add', c.readings_add)}${c.readings_same ? tile('ut.x.r_same', c.readings_same) : ''}
        ${c.readings_review ? tile('ut.x.r_review', c.readings_review, 'warn') : ''}${c.baseline_moved ? tile('ut.x.r_baseline', c.baseline_moved) : ''}</div>
        ${c.readings_review ? `<p class="small t-amber-text">${bi('ut.g.review_note')}</p>` : ''}<p class="small muted">${bi('ut.g.confirm_note', { T: G.hm })}</p>`,
      actions: [{ label: bi('btn.cancel'), value: false }, { label: bi('ut.x.commit'), value: true, kind: 'primary' }]
    });
    if (!go) return;
    busy(btn, true);
    const r = await writeWithPin('meter.import', payload);
    busy(btn, false);
    if (r.ok) {
      toast(bi('ut.g.done', { N: r.data.counts.readings_add }), 'ok');
      await dropVals([...rowKey.values(), ...shownKeys().filter((k) => hv[k])]);
      have.clear();
      await afterCommit();
      again();
      return;
    }
    if (r.code === 'VALIDATION_ERROR' && (r.errors || []).some((e) => rowKey.has(Number(e.row)))) { markErrors(r.errors); toast(bi('ut.x.changed'), 'err'); again(); return; }
    writeFail(r);
  });
}

function wireControls(view, again) {
  $$('[data-mode]', view).forEach((b) => b.addEventListener('click', () => { G.mode = b.dataset.mode; again(); }));
  const on = (sel, fn) => { const el = $(sel, view); if (el) el.addEventListener('change', (e) => { fn(e.target.value); again(); }); };
  on('#mg-ym', (v) => { if (/^\d{4}-\d{2}$/.test(v)) G.ym = v; });
  on('#mg-year', (v) => { G.year = Number(v); });
  on('#mg-type', (v) => { G.type = v; });
  on('#mg-area', (v) => { G.area = v; });
  const hm = $('#mg-hm', view);
  if (hm) hm.addEventListener('change', () => { G.hm = hm.value; saveFormDraft(G.key, { vals: G.vals, hm: G.hm }); });
}
