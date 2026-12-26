// Bắt buộc quét QR mới kiểm phiếu (d1.63, cài đặt check_require_scan, bật/tắt ở Quản trị → Bắt buộc quét QR).
// Chỉ lần quét bằng camera trong app mới mở phiếu; nhập mã tay thì chỉ xem. Chạy được khi mất mạng (tem tra trong dữ liệu trên máy).
import { ls, session } from './core.js';
import { roleLevel } from './data.js';
import { isWide } from './shell.js';

/** Quét một lần thì ghi được mọi phiếu của máy đó trong bấy nhiêu phút (máy có cả phiếu ngày và phiếu tuần, sửa lại phiếu vừa lưu) */
export const SCAN_VALID_MIN = 30;
const K = 'scan_ok';

export function scanRuleOn() { return !!session.settings && session.settings.check_require_scan === true; }

/** Máy tính bàn, máy xách tay: màn rộng và dùng chuột (điện thoại xoay ngang, iPad vẫn phải quét) */
const onComputer = () => isWide() && !window.matchMedia('(pointer: coarse)').matches;

/** Phiếu của máy này có phải quét không. Trưởng bộ phận trở lên ngồi máy tính được ghi bù, sửa phiếu không cần quét */
export function scanNeeded(mac) {
  return scanRuleOn() && !!(mac && mac.qr_key) && !(roleLevel() >= 3 && onComputer());
}

function read() {
  try {
    const o = JSON.parse(ls.get(K) || '{}');
    return o && o.u === (session.user && session.user.user_id) && o.m ? o.m : {};
  } catch (e) { return {}; }
}
const fresh = (t) => { const d = Date.now() - Number(t); return d >= 0 && d < SCAN_VALID_MIN * 60000; };

/** Vừa quét tem của máy bằng camera. Lưu trên máy theo người dùng: iPhone tắt app lúc mở máy ảnh thì không phải quét lại */
export function markScanned(machineId) {
  const m = Object.fromEntries(Object.entries(read()).filter(([, t]) => fresh(t)));
  m[machineId] = Date.now();
  ls.set(K, JSON.stringify({ u: session.user && session.user.user_id, m }));
}

export function scannedLately(machineId) { return fresh(read()[machineId]); }
