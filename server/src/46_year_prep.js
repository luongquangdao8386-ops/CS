/* 46_year_prep (d1.33): nhắc chuẩn bị năm mới.
 * Lịch ngày nghỉ (Settings off_dates_json — ngày lễ, Tết) và lịch bảo dưỡng trong biểu (Templates.plan_json) phải nhập cho từng năm:
 * năm chưa có ngày lễ/Tết thì những ngày đó thành "bỏ sót" ở mẫu "Nghỉ theo lịch"; biểu chưa có lịch năm đó thì phiếu không hiện việc
 * bảo dưỡng. Tháng 1–10 xét năm nay; từ tháng 11 (YEAR_PREP_FROM_MONTH_) xét năm sau (năm nay gần hết, báo thiếu chỉ làm rối).
 * Hiện ở Trạng thái hệ thống; app tự tính cùng quy tắc (js/data.js yearPrep) cho Chờ xử lý và Trang chủ. */

var YEAR_PREP_FROM_MONTH_ = 11;

/** Năm cần xét: năm nay (tháng 1–10), năm sau (từ tháng 11) */
function yearPrepYears_(todayIso) {
  var y = Number(String(todayIso).slice(0, 4)), m = Number(String(todayIso).slice(5, 7));
  return m >= YEAR_PREP_FROM_MONTH_ ? [y + 1] : [y];
}

/**
 * Tình trạng từng năm cần xét: [{year, off (số ngày lễ/Tết), tet (có ngày Tết), pm_total (số biểu có bảo dưỡng đang dùng và đang gán
 * máy còn dùng), pm_missing ([mã biểu chưa có ngày kế hoạch nào trong năm])}]
 */
function yearPrep_(todayIso) {
  var off = setting_('off_dates_json');
  off = Array.isArray(off) ? off : [];
  var used = {}, on = {};
  readRows_('Machines').forEach(function (m) { if (m.active) on[m.machine_id] = true; });
  readRows_('Assignments').forEach(function (a) { if (a.active && !a.archived_at && on[a.machine_id]) used[a.template_id] = true; });
  var tpls = readRows_('Templates').filter(function (t) { return t.active && !t.archived_at && used[t.template_id]; });
  var rev = {};
  tpls.forEach(function (t) { rev[t.template_id] = Number(t.revision); });
  var hasPm = {};
  readRows_('TemplateItems').forEach(function (it) {
    if (!it.archived_at && rev[it.template_id] === Number(it.revision) && isPmItem_(it)) hasPm[it.template_id] = true;
  });
  var pmTpls = tpls.filter(function (t) { return hasPm[t.template_id]; })
    .sort(function (a, b) { return String(a.form_code || a.template_code).localeCompare(String(b.form_code || b.template_code)); });
  return yearPrepYears_(todayIso).map(function (y) {
    var ys = String(y);
    var mine = off.filter(function (o) { return o && String(o.d).slice(0, 4) === ys; });
    return {
      year: y, off: mine.length, tet: mine.some(function (o) { return o.t === 'TET'; }), pm_total: pmTpls.length,
      pm_missing: pmTpls.filter(function (t) {
        var p = pmPlan_(t);
        return !Object.keys(p).some(function (k) { return p[k].some(function (d) { return d.slice(0, 4) === ys; }); });
      }).map(function (t) { return String(t.form_code || t.template_code || t.name_vi || ''); })
    };
  });
}

/** Dòng Trạng thái hệ thống: {ok, value, note} */
function yearPrepHealth_(todayIso) {
  var list = yearPrep_(todayIso);
  var gaps = [];
  var parts = list.map(function (x) {
    var miss = [];
    if (!x.off) miss.push(lab_('yp.off_missing', { Y: x.year }));
    else if (!x.tet) miss.push(lab_('yp.tet_missing', { Y: x.year }));
    if (x.pm_missing.length) miss.push(lab_('yp.pm_missing', { Y: x.year, N: x.pm_missing.length, L: x.pm_missing.join(', ') }));
    gaps = gaps.concat(miss);
    return miss.length ? miss.join(' · ') : lab_('yp.ok_year', { Y: x.year, N: x.off, A: x.pm_total - x.pm_missing.length, B: x.pm_total });
  });
  return { ok: !gaps.length, value: parts.join(' | '), note: gaps.length ? lab_('yp.health_note') : '' };
}
