// Quy tắc đồng bộ không phụ thuộc trình duyệt (d1.24 Tăng tốc) — tách riêng để test máy chủ dùng chung

/**
 * Lượt kiểm gọn (pack, d1.24): phần tĩnh của từng kết quả (tên, kiểu nhập, tiêu chuẩn…) máy chủ gửi một lần trong `dict`,
 * phần giá trị lặp (✓ Đạt…) cũng vậy; kết quả chỉ còn {"$s", "$v"}. Ghép lại ngay khi nhận → hồ sơ trên máy đầy đủ như trước.
 */
export function unpackRuns(list, dict) {
  if (!dict || !Array.isArray(list)) return list;
  for (const rec of list) {
    if (!rec || !Array.isArray(rec.results_json)) continue;
    rec.results_json = rec.results_json.map((x) => {
      if (!x || !x.$s) return x;
      const { $s, $v, ...v } = x;
      return { ...(dict[$s] || {}), ...($v ? dict[$v] || {} : {}), ...v };
    });
  }
  return list;
}

/** Hồ sơ trên máy phải tải lại toàn bộ: hình dạng dữ liệu đổi (migrate thêm loại hồ sơ…) hoặc mốc dữ liệu đổi (xóa hẳn mẫu, máy đổi khu vực…) */
export function needsReload(boot, d) {
  if (!boot || !d) return false;
  if (boot.permissions && d.perm_version !== undefined && d.perm_version !== boot.permissions.perm_version) return true;
  if (boot.sync_sig !== undefined && d.sync_sig !== undefined && d.sync_sig !== boot.sync_sig) return true;
  if (boot.data_rev !== undefined && d.data_rev !== undefined && Number(d.data_rev) !== Number(boot.data_rev)) return true;
  // Máy chủ cũ (chưa có data_rev): như trước — đổi cài đặt là tải lại toàn bộ
  if (d.data_rev === undefined && d.settings_rev !== undefined && Number(d.settings_rev) !== Number(boot.settings_rev || 0)) return true;
  return false;
}

/** Chỉ cần tải lại phần đầu: máy chủ lên phiên bản mới, đổi cài đặt (giờ ca, lịch nghỉ…) */
export function needsHead(boot, d) {
  if (!boot || !d) return false;
  if (d.server_version && boot.server_version && d.server_version !== boot.server_version) return true;
  if (d.settings_rev !== undefined && Number(d.settings_rev) !== Number(boot.settings_rev || 0)) return true;
  // Lần đầu sau khi lên bản có data_rev: ghi lại mốc (không tải lại hồ sơ)
  if (d.data_rev !== undefined && boot.data_rev === undefined) return true;
  if (d.sync_sig !== undefined && boot.sync_sig === undefined) return true;
  return false;
}

/**
 * Độ lệch ngày "hôm nay" của máy chủ so với máy này. Lệch đúng 1 ngày mà giờ máy đang sát nửa đêm (±10 phút) là do phản hồi vắt qua 0 giờ
 * hoặc hai đồng hồ lệch nhau vài phút, không phải sai ngày (d1.47: trước đây giữ "hôm qua" tới lần đồng bộ sau) → giữ độ lệch cũ `prev`.
 */
export function dayOffset(serverToday, localToday, localMinutes, prev = 0) {
  const re = /^(\d{4})-(\d{2})-(\d{2})/;
  const a = re.exec(String(localToday || '')), b = re.exec(String(serverToday || ''));
  if (!a || !b) return 0;
  const n = Math.round((Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 86400000);
  const p = Number(prev) || 0;
  if ((n - p === -1 && localMinutes < 10) || (n - p === 1 && localMinutes >= 1430)) return p;
  return n;
}

/**
 * Hồ sơ còn giữ trên máy theo đúng quy tắc máy chủ gửi khi tải mới (13_sync.js syncProject_), d1.47: lấy thay đổi chỉ thêm/sửa nên hồ sơ
 * quá số ngày giữ nằm lại mãi trên máy, app chậm dần. from: ngày đầu của lượt kiểm…; meterFrom: ngày đầu của chỉ số đồng hồ.
 */
export function keepLocal(type, list, from, meterFrom) {
  const day = (x) => String(x || '').slice(0, 10);
  if (type === 'RUN' || type === 'MISSED' || type === 'DAY_CONFIRM') return list.filter((r) => day(r.work_date) >= from);
  if (type === 'ABNORMAL') return list.filter((r) => r.status === 'OPEN' || day(r.work_date) >= from);
  if (type === 'DOCUMENT') return list.filter((r) => day(r.created_at) >= from);
  if (type === 'METER_READING') {
    const best = new Map(); // lần đọc hợp lệ mới nhất mỗi đồng hồ: số trước khi nhập chỉ số
    for (const r of list) {
      if (r.status !== 'VALID') continue;
      const b = best.get(r.meter_id);
      // Cùng lúc (thay đồng hồ: số chốt cũ + số mở mới): giữ số mở, như latestReadingIds_ của máy chủ
      if (!b || String(r.measured_at) > String(b.measured_at) || (String(r.measured_at) === String(b.measured_at) && r.reading_kind === 'SEGMENT_OPENING')) best.set(r.meter_id, r);
    }
    return list.filter((r) => day(r.measured_at) >= meterFrom || best.get(r.meter_id) === r);
  }
  return list;
}
export const WINDOW_TYPES = ['RUN', 'MISSED', 'DAY_CONFIRM', 'ABNORMAL', 'DOCUMENT', 'METER_READING'];
