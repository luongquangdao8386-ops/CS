// Ảnh nền trang đăng nhập và trang chủ (d1.23): Quản trị thay trong app (Quản trị → Ảnh nền). Máy chủ giữ ảnh riêng tư trên Drive,
// app giữ bản trên máy (cs_auth kv 'bg', không mất khi đăng xuất) theo phiên bản (rev) và gắn vào biến CSS --bg-login / --bg-home.
// Chưa đặt ảnh thì CSS dùng ảnh mặc định trong assets/bg. Phiên bản mới đi kèm màn đăng nhập (system.getPublicState),
// trang đầu tải dữ liệu và mỗi lần lấy thay đổi — đổi ảnh không làm app tải lại dữ liệu.
import { api, idb, b64ToBytes } from './core.js';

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

/** Gắn ảnh nền đang giữ trên máy (gọi sớm khi mở app, trước màn đăng nhập) */
export async function applyBg() {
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

/** Máy chủ báo phiên bản ảnh {login, home}: ô nào khác bản trên máy thì lấy về (một lượt chạy một lúc) */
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
  };
  running = (running || Promise.resolve()).then(run).catch(() => {}).finally(() => { running = null; });
  return running;
}
