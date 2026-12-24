// Ảnh nền trang đăng nhập và trang chủ (d1.23): Quản trị thay trong app (Quản trị → Ảnh nền). Máy chủ giữ ảnh riêng tư trên Drive,
// app giữ bản trên máy (cs_auth kv 'bg', không mất khi đăng xuất) theo phiên bản (rev) và gắn vào biến CSS --bg-login / --bg-home.
// Chưa đặt ảnh thì CSS dùng ảnh mặc định trong assets/bg. Phiên bản mới đi kèm màn đăng nhập (system.getPublicState),
// trang đầu tải dữ liệu và mỗi lần lấy thay đổi — đổi ảnh không làm app tải lại dữ liệu.
// Video nền trang đăng nhập và màn chờ mở app (d1.55, như M&E 1.0.0-d4.68): riêng tư nên chỉ lấy được khi đã đăng nhập (settings.bg.video);
// máy giữ ở cs_auth kv 'bg_video' {rev, video, poster}, đăng xuất vẫn còn. Dấu cs.bg_video (localStorage: phiên bản + màu mép trên, mép dưới
// của hình) để js/early.js gắn lớp bg-video trước khi vẽ. Có video thì hai màn đó dùng video thay ảnh ở trên.
import { api, idb, ls, b64ToBytes } from './core.js';

export const BG_SLOTS = ['login', 'home'];
export const BG_DEFAULT = { login: 'assets/bg/factory.jpg', home: 'assets/bg/home.jpg' };
const KEY = 'bg';
let cur = null;
const urls = {};
let running = null;

function setVar(slot, v) {
  const st = document.documentElement.style;
  if (urls[slot]) { URL.revokeObjectURL(urls[slot]); delete urls[slot]; }
  if (v && v.b64) {
    try {
      urls[slot] = URL.createObjectURL(new Blob([b64ToBytes(v.b64)], { type: v.mime || 'image/jpeg' }));
      st.setProperty('--bg-' + slot, `url("${urls[slot]}")`);
      return;
    } catch (e) { /* ảnh hỏng: dùng ảnh mặc định */ }
  }
  st.removeProperty('--bg-' + slot);
}

async function load() {
  if (!cur) cur = (await idb.get('cs_auth', 'kv', KEY).catch(() => null)) || {};
  return cur;
}

/** Gắn ảnh nền đang giữ trên máy (gọi sớm khi mở app, trước màn đăng nhập); video đọc song song, không chờ (bgVideoReady) */
export async function applyBg() {
  bgVideoReady();
  await load();
  BG_SLOTS.forEach((s) => setVar(s, cur[s]));
}

/** Ảnh của một ô để xem trước: {custom, url} */
export async function bgOf(slot) {
  await load();
  return cur[slot] && cur[slot].b64 ? { custom: true, url: urls[slot] || `data:${cur[slot].mime};base64,${cur[slot].b64}` } : { custom: false, url: BG_DEFAULT[slot] };
}

/** Giữ ảnh vừa tải lên / về mặc định (v = null) */
export async function rememberBg(slot, v) {
  await load();
  if (v) cur[slot] = v; else delete cur[slot];
  await idb.put('cs_auth', 'kv', KEY, cur).catch(() => {});
  setVar(slot, cur[slot]);
}

/** Máy chủ báo phiên bản ảnh {login, home} (đã đăng nhập thì cả video): ô nào khác bản trên máy thì lấy về (một lượt chạy một lúc) */
export function syncBg(revs) {
  if (!revs || typeof revs !== 'object') return Promise.resolve();
  const run = async () => {
    await load();
    for (const s of BG_SLOTS) {
      if (!(s in revs)) continue;
      const want = String(revs[s] || '');
      if (want === (cur[s] ? String(cur[s].rev) : '')) continue;
      if (!want) { await rememberBg(s, null); continue; }
      const r = await api('settings.bg.get', { slot: s });
      if (!r.ok || !r.data) continue;
      await rememberBg(s, r.data.rev ? { rev: r.data.rev, mime: r.data.mime_type, b64: r.data.content_b64 } : null);
    }
    if ('video' in revs) await syncVideo(String(revs.video || ''));
  };
  running = (running || Promise.resolve()).then(run).catch(() => {}).finally(() => { running = null; });
  return running;
}

/* ---------------- Video nền trang đăng nhập và màn chờ mở app (d1.55) ---------------- */
const VKEY = 'bg_video';
const VIDEO_EVENT = 'cs:bg-video';
/** Video đang giữ: {rev, url, poster} (url, poster = URL blob); null = không có */
let vid = null;
let vidLoad = null;
/** Lấy video không được: chờ vài phút mới thử lại (tệp vài MB, đừng tải lại ở mỗi lần đồng bộ) */
const VIDEO_RETRY_MS = 5 * 60000;
let vidRetryAt = 0;

/** Màu trung bình mép trên và mép dưới của ảnh cảnh đầu: nền trang trên iPhone liền tông với hình */
async function edgeTone(poster) {
  const url = URL.createObjectURL(poster);
  try {
    const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url; });
    const W = 16, H = 16;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.drawImage(img, 0, 0, W, H);
    const avg = (y) => {
      const d = g.getImageData(0, y, W, 2).data, sum = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += d[i + c];
      return `rgb(${sum.map((x) => Math.round(x / (W * 2))).join(',')})`;
    };
    return { top: avg(0), bottom: avg(H - 2) };
  } catch (e) { return {}; } finally { URL.revokeObjectURL(url); }
}

/** Gắn / bỏ video lên trang: lớp bg-video + biến CSS trên <html>, báo cho màn đang mở (mountBgVideo) */
function showVideo(rec, tone = {}) {
  const old = vid, root = document.documentElement;
  vid = rec ? { rev: String(rec.rev), url: URL.createObjectURL(new Blob([rec.video], { type: 'video/mp4' })), poster: URL.createObjectURL(new Blob([rec.poster], { type: 'image/jpeg' })) } : null;
  root.classList.toggle('bg-video', !!vid);
  for (const [name, v] of [['--bg-poster', vid && `url("${vid.poster}")`], ['--bg-video-top', vid && tone.top], ['--bg-video-bottom', vid && tone.bottom]]) {
    if (v) root.style.setProperty(name, v); else root.style.removeProperty(name);
  }
  if (old || vid) window.dispatchEvent(new Event(VIDEO_EVENT));
  if (old) { URL.revokeObjectURL(old.url); URL.revokeObjectURL(old.poster); }
}

function readFlag() { try { return JSON.parse(ls.get(VKEY) || '{}') || {}; } catch (e) { return {}; } }

/** Đọc video đang giữ trên máy (một lần khi mở app). Màn chờ phải đợi xong mới biết có video để chạy hết lượt không */
export function bgVideoReady() {
  if (!vidLoad) {
    vidLoad = (async () => {
      const rec = await idb.get('cs_auth', 'kv', VKEY).catch(() => null);
      if (rec && rec.video && rec.poster) showVideo(rec, readFlag()); else { ls.del(VKEY); showVideo(null); }
    })().catch(() => {});
  }
  return vidLoad;
}

/** Video đang giữ {rev, url, poster} hoặc null */
export const bgVideo = () => vid;

/** Giữ video vừa tải lên / vừa lấy về trên máy rồi gắn lên trang; v = {rev, b64, poster_b64}, null = bỏ video */
export async function rememberVideo(v) {
  await bgVideoReady();
  if (!v || !v.b64 || !v.poster_b64) {
    await idb.del('cs_auth', 'kv', VKEY).catch(() => {});
    ls.del(VKEY);
    showVideo(null);
    return;
  }
  const rec = { rev: String(v.rev), video: b64ToBytes(v.b64).buffer, poster: b64ToBytes(v.poster_b64).buffer };
  const tone = await edgeTone(new Blob([rec.poster], { type: 'image/jpeg' }));
  // Máy không giữ được (hết chỗ, tab riêng tư): chỉ hiện trong lần mở này, không ghi dấu
  let kept = true;
  try { await idb.put('cs_auth', 'kv', VKEY, rec); } catch (e) { kept = false; }
  if (kept) ls.set(VKEY, JSON.stringify({ rev: rec.rev, ...tone })); else ls.del(VKEY);
  showVideo(rec, tone);
}

async function syncVideo(want) {
  await bgVideoReady();
  if (want === (vid ? vid.rev : '')) return;
  if (!want) { await rememberVideo(null); return; }
  if (Date.now() < vidRetryAt) return;
  vidRetryAt = Date.now() + VIDEO_RETRY_MS;
  const r = await api('settings.bg.video', {});
  if (!r.ok || !r.data) return;
  if (r.data.rev) { await rememberVideo({ rev: r.data.rev, b64: r.data.content_b64, poster_b64: r.data.poster_b64 }); vidRetryAt = 0; } else if (vid) await rememberVideo(null);
}

/** Thẻ <video> nền: không tiếng (iPhone chỉ tự phát video không tiếng), lặp, không mở toàn màn hình */
export function videoEl(url, cls) {
  const v = document.createElement('video');
  v.className = cls;
  v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto'; v.tabIndex = -1;
  for (const a of ['muted', 'playsinline', 'webkit-playsinline', 'disablepictureinpicture']) v.setAttribute(a, '');
  v.setAttribute('aria-hidden', 'true');
  v.src = url;
  return v;
}
/** Máy đặt Giảm chuyển động (iPhone) / tắt Hiệu ứng hoạt họa (Windows): chỉ hiện ảnh cảnh đầu */
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Phát, bỏ qua lỗi trình duyệt chặn tự phát (Chế độ nguồn điện thấp): khi đó còn ảnh cảnh đầu */
export function playQuiet(v, onBlocked) { const p = v.play(); if (p && p.catch) p.catch((e) => { if (onBlocked && e && e.name === 'NotAllowedError') onBlocked(); }); }

/** Màn chờ giữ lại cho video chạy hết một lượt: video dài thì tối đa 30 giây; 2,5 giây mà video không chạy được thì thôi chờ */
export const LAP_MAX_SEC = 30;
const LAP_START_MS = 2500;

/**
 * Gắn video nền vào khung `host` của màn đăng nhập / màn chờ mở app; tự gắn khi video tới sau (đang đọc bộ nhớ máy) và tự gỡ khi rời màn.
 * Video chỉ hiện (lớp on) khi đã chạy thật; lỗi, bị chặn tự phát hoặc máy đặt Giảm chuyển động → giữ ảnh cảnh đầu.
 * Trả { lapDone(), lap() }: lapDone = không phải chờ nữa (video đã chạy hết một lượt, hoặc không có video / không chạy được / đang ẩn trang);
 * lap = chờ tới lúc đó. Video lặp liền mạch nên nhận ra hết lượt khi thời điểm phát nhảy lùi về đầu.
 */
export function mountBgVideo(host) {
  let v = null, lapped = false, blocked = false, playedAt = 0, last = 0;
  const lapDone = () => lapped || blocked || !v || !host.isConnected || document.hidden
    || (playedAt > 0 && performance.now() - playedAt > Math.min(v.duration || 0, LAP_MAX_SEC) * 1000 + LAP_START_MS);
  const lap = async () => {
    const from = performance.now();
    while (!lapDone() && (playedAt || performance.now() - from < LAP_START_MS)) await new Promise((r) => setTimeout(r, 100));
  };
  const still = reducedMotion();
  const drop = () => { if (v) { v.pause(); v.removeAttribute('src'); v.remove(); v = null; } };
  const off = () => { window.removeEventListener(VIDEO_EVENT, attach); document.removeEventListener('visibilitychange', onVis); drop(); };
  function attach() {
    if (!host.isConnected) { off(); return; }
    drop();
    if (!vid || still) return;
    v = videoEl(vid.url, 'login-video');
    blocked = false; playedAt = 0; last = 0;
    // Sự kiện đến muộn của thẻ video đã gỡ (video vừa đổi) thì bỏ qua
    const on = (name, fn) => v.addEventListener(name, (e) => { if (e.target === v) fn(); });
    const onTime = () => { const t = v.currentTime; if (t < last - 0.5) lapped = true; last = t; };
    on('playing', () => { v.classList.add('on'); playedAt = playedAt || performance.now(); });
    on('error', () => { blocked = true; v.remove(); });
    on('timeupdate', onTime);
    on('seeked', onTime);
    host.append(v);
    playQuiet(v, () => { blocked = true; });
  }
  function onVis() {
    if (!host.isConnected) { off(); return; }
    if (v) { if (document.hidden) v.pause(); else playQuiet(v); }
  }
  window.addEventListener(VIDEO_EVENT, attach);
  document.addEventListener('visibilitychange', onVis);
  attach();
  return { lapDone, lap };
}
