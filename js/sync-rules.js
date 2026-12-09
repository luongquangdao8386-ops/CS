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
