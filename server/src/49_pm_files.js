/* 49_pm_files: hai tệp bảo dưỡng năm để lưu hồ sơ (d1.58, người dùng chốt 24/12/2026: "kế hoạch năm = một tờ chung cho cả hệ máy, ghi rõ áp
 * dụng cho máy nào; phần thực hiện = mỗi máy một tệp"). Cả hai là PDF A4 ngang, có logo, mã biểu, chỗ ký, đủ mọi mục của Kế hoạch năm:
 * mục làm ở Checksheet (trong biểu của máy) và mục làm ở M&E (đọc từ app M&E, 45_me_pm).
 * - pm.planPdf {year, template_id}: tờ kế hoạch năm của hệ (các máy đang dùng biểu): mục × 12 tháng + lịch theo ngày
 *   ("08: 1, 2" như tờ Kế hoạch bảo trì năm bằng Word). Các máy cùng ngày thì chung một hàng; máy khác ngày thì hàng riêng, ghi rõ máy.
 * - pm.machinePdf {year, machine_id}: hồ sơ thực hiện của một máy: mục × 12 tháng kèm kết quả, bảng từng lần đã tới hạn (ngày làm, người làm,
 *   số phiếu M&E), bất thường của việc bảo dưỡng. Cấp số BC-… như báo cáo máy.
 * Số mục: việc của bộ biểu soạn sẵn giữ đúng số trên tờ Kế hoạch năm (FORM_PM_[KB].no), việc M&E điền vào các số còn lại theo chu kỳ.
 */

var PMF_MARGIN_V_ = 24;
var PMF_ME_VALUE_ = /^\s*(Ghi số đo|记录测量值)/; // bước "Ghi số đo: …" của checklist M&E đi kèm bước trước, không phải một mục của kế hoạch

/** Nhãn một thứ tiếng (0 = Việt, 1 = Trung) */
function pmfLab_(key, i, vars) { return lab_(key, vars).split(' · ')[i]; }

/** Số mục trên tờ Kế hoạch năm của việc bảo dưỡng trong bộ biểu soạn sẵn: {item_key: số} */
function pmfKnownNo_(tid) {
  var out = {};
  Object.keys(FORM_PM_).forEach(function (k) {
    if (isoUuid_(k) !== tid) return;
    FORM_PM_[k].forEach(function (d) { out[pmItemKey_(k, d.no)] = d.no; });
  });
  return out;
}

/** Các mục của một kế hoạch M&E: mỗi bước checklist một mục; không có checklist thì tên kế hoạch (bỏ mã biểu ở đầu) */
function pmfMeSteps_(pl) {
  var st = (pl.steps || []).filter(function (s) { return (s.vi || s.zh) && !PMF_ME_VALUE_.test(s.vi || s.zh); });
  if (st.length) return st.map(function (s) { return { vi: s.vi, zh: s.zh }; });
  var cut = function (t) { return String(t || '').replace(/^[A-Za-z]{2,}-[\w-]+\s*·\s*/, ''); };
  return [{ vi: cut(pl.title_vi), zh: cut(pl.title_zh) }];
}

function pmfNorm_(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

/** Biểu của máy mà kế hoạch M&E thuộc về: theo mã biểu của checklist / đầu tên kế hoạch; không khớp thì biểu có lịch bảo dưỡng, rồi biểu theo ngày */
function pmfOwnerTid_(pl, tpls, year) {
  var head = /^([A-Za-z]{2,}-[\w-]+)\s*·/.exec(String(pl.title_vi || pl.title_zh || ''));
  var codes = [pl.form_code, head ? head[1] : ''].map(pmfNorm_).filter(String);
  var hit = tpls.filter(function (t) { return codes.indexOf(pmfNorm_(t.form_code)) >= 0 || codes.some(function (c) { return isoUuid_(c.toUpperCase()) === t.template_id; }); })[0] ||
    tpls.filter(function (t) { return pmfHasPlan_(t, year); })[0] ||
    tpls.filter(function (t) { return t.frequency === 'DAY' || t.frequency === 'SHIFT'; })[0] || tpls[0];
  return hit ? hit.template_id : '';
}

/** Mẫu có ngày kế hoạch bảo dưỡng trong năm */
function pmfHasPlan_(tpl, year) {
  var p = pmPlan_(tpl);
  return Object.keys(p).some(function (k) { return p[k].some(function (d) { return d.slice(0, 4) === year; }); });
}

/** Dữ liệu chung: mẫu, máy, khu vực người in được xem, mẫu đang gán từng máy, kế hoạch M&E của năm (gắn vào biểu của máy) */
function pmfLoad_(ctx, year) {
  var tplBy = {}, macBy = {}, areaBy = {}, asgOf = {};
  readRows_('Templates').forEach(function (t) { if (!t.archived_at) tplBy[t.template_id] = t; });
  readRows_('Areas').forEach(function (a) { areaBy[a.area_id] = a; });
  readRows_('Machines').forEach(function (m) { if (areaAllowed_(ctx.user, m.area_id)) macBy[m.machine_id] = m; });
  readRows_('Assignments').forEach(function (a) {
    if (a.archived_at || !macBy[a.machine_id] || !tplBy[a.template_id]) return;
    (asgOf[a.machine_id] = asgOf[a.machine_id] || []).push(a);
  });
  var tplsOf = function (mid) {
    return (asgOf[mid] || []).filter(function (a) { return a.active && tplBy[a.template_id].active !== false; }).map(function (a) { return tplBy[a.template_id]; })
      .sort(function (a, b) { return String(a.form_code || a.template_code || '').localeCompare(String(b.form_code || b.template_code || '')); });
  };
  var me = pmMeFor_(ctx, { year: year });
  me.plans.forEach(function (pl) {
    pl.occ = pl.occ.filter(function (o) { return o.date.slice(0, 4) === year; });
    pl.tid = macBy[pl.machine_id] ? pmfOwnerTid_(pl, tplsOf(pl.machine_id), year) : '';
  });
  return { year: year, tplBy: tplBy, macBy: macBy, areaBy: areaBy, asgOf: asgOf, me: me };
}

/** Các máy đang dùng biểu tid (gán, máy còn dùng), theo thứ tự máy của app */
function pmfMembers_(d, tid) {
  return Object.keys(d.macBy).map(function (id) { return d.macBy[id]; }).filter(function (m) {
    return m.active && !m.archived_at && (d.asgOf[m.machine_id] || []).some(function (a) { return a.active && a.template_id === tid; });
  }).sort(macCmp_);
}

/**
 * Các mục bảo dưỡng của hệ (biểu tpl, các máy members) trong năm, đã đánh số: [{key, no, vi, zh, cycle, src 'CS'|'ME', old, per: {machine_id:
 * [ngày kế hoạch]}}]. Cùng một việc M&E ở nhiều máy (cùng tên bước) là một mục. tpl null: máy chỉ có việc M&E. old: chỉ còn ở kế hoạch M&E đã
 * ngừng (vào hồ sơ thực hiện nếu đã làm, không vào tờ kế hoạch). Trả thêm keyOf[plan_id] = [khóa mục từng bước].
 */
function pmfItems_(d, tpl, members) {
  var year = d.year, items = [], keyOf = {}, isIn = {};
  members.forEach(function (m) { isIn[m.machine_id] = true; });
  if (tpl) {
    var plan = pmPlan_(tpl);
    templateItems_(tpl.template_id, tpl.revision).forEach(function (it) {
      var dates = isPmItem_(it) ? (plan[it.item_key] || []).filter(function (x) { return x.slice(0, 4) === year; }) : [];
      if (!dates.length) return;
      var e = effItem_(it, null), per = {}, n = 0;
      members.forEach(function (m) {
        var asg = (d.asgOf[m.machine_id] || []).filter(function (a) { return a.template_id === tpl.template_id; });
        asg = asg.filter(function (a) { return a.active; })[0] || asg[0];
        if (asg && pmOff_(it, asg.overrides_json)) return;
        per[m.machine_id] = dates; n++;
      });
      if (!n) return;
      var sv = stdText_(e, 'vi'), sz = stdText_(e, 'zh');
      items.push({ key: 'cs:' + it.item_key, vi: (e.name_vi || '') + (e.name_vi && sv ? ' (' + sv + ')' : ''), zh: (e.name_zh || '') + (e.name_zh && sz ? '（' + sz + '）' : ''),
        cycle: String(it.cycle || ''), src: 'CS', old: false, per: per });
    });
  }
  // Việc M&E: gom theo tên bước; cùng tên mà một máy có hai chu kỳ thì là hai mục, không thì một mục (chu kỳ nhiều máy dùng nhất)
  var by = {}, order = [];
  d.me.plans.forEach(function (pl) {
    if (!isIn[pl.machine_id] || pl.tid !== (tpl ? tpl.template_id : '') || !pl.occ.length) return;
    keyOf[pl.plan_id] = pmfMeSteps_(pl).map(function (s) {
      var k = pmfNorm_(s.vi || s.zh);
      if (!by[k]) { by[k] = { k: k, s: s, uses: [] }; order.push(k); }
      by[k].uses.push(pl);
      return k;
    });
  });
  var rank = function (c) { var i = PM_CYCLES_.indexOf(c); return i < 0 ? 9 : i; };
  order.forEach(function (k) {
    var g = by[k], cyc = {}, split = false;
    g.uses.forEach(function (pl) { if (pl.cycle) cyc[pl.cycle] = (cyc[pl.cycle] || 0) + 1; });
    var best = Object.keys(cyc).sort(function (a, b) { return cyc[b] - cyc[a] || rank(a) - rank(b); })[0] || '';
    var cy = function (pl) { return pl.cycle || best; };
    g.uses.forEach(function (pl) { if (g.uses.some(function (o) { return o.machine_id === pl.machine_id && cy(o) !== cy(pl); })) split = true; });
    (split ? Object.keys(cyc).sort(function (a, b) { return rank(a) - rank(b); }) : [best]).forEach(function (c) {
      var it = { key: 'me:' + k + (split ? '|' + c : ''), vi: g.s.vi, zh: g.s.zh, cycle: c, src: 'ME', old: true, per: {} };
      g.uses.forEach(function (pl) {
        if (split && cy(pl) !== c) return;
        keyOf[pl.plan_id] = keyOf[pl.plan_id].map(function (x) { return x === k ? it.key : x; });
        if (!pl.active) return;
        it.old = false;
        var a = it.per[pl.machine_id] = it.per[pl.machine_id] || [];
        pl.occ.forEach(function (o) { if (!o.extra && o.status !== 'CANCELLED' && a.indexOf(o.date) < 0) a.push(o.date); });
        a.sort();
      });
      items.push(it);
    });
  });
  // Đánh số: mục biết số thì giữ, còn lại điền vào số trống theo chu kỳ (tuần → năm), việc Checksheet trước việc M&E
  var known = tpl ? pmfKnownNo_(tpl.template_id) : {}, used = {};
  items.forEach(function (it, i) { it.i = i; var n = it.src === 'CS' ? known[it.key.slice(3)] : 0; if (n) { it.no = n; used[n] = true; } });
  var next = 1;
  items.filter(function (it) { return !it.no; }).sort(function (a, b) {
    return (a.old ? 1 : 0) - (b.old ? 1 : 0) || rank(a.cycle) - rank(b.cycle) || (a.src === b.src ? a.i - b.i : a.src === 'CS' ? -1 : 1);
  }).forEach(function (it) { while (used[next]) next++; used[next] = true; it.no = next; });
  items.sort(function (a, b) { return a.no - b.no; });
  return { items: items, keyOf: keyOf };
}

/** Dãy số gọn: [1,2,3,5] → "1–3, 5" */
function pmfRange_(nos) {
  var a = nos.filter(function (n, i) { return nos.indexOf(n) === i; }).sort(function (x, y) { return x - y; }), out = [];
  for (var i = 0; i < a.length; i++) {
    var j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    out.push(j - i > 1 ? a[i] + '–' + a[j] : a.slice(i, j + 1).join(', '));
    i = j;
  }
  return out.join(', ');
}

/** Tên hệ từ tên biểu: phần trước dấu "–" ("Máy nén khí – kiểm tra hằng ngày" → "Máy nén khí") */
function pmfSystem_(name) { return String(name || '').split(/\s*–\s*|\s+-\s+/)[0].trim(); }

/**
 * Bảng kẻ khung gọn: rows chữ, widths pt, o = {fs, align: [LEFT|CENTER…], cell(r, c) → {bg, fg, bold, marks: [[đầu, cuối, màu]]}, pad}.
 * Mỗi ô một lệnh gộp (như pdfGrid_ d1.17); Google không nhận thì quay về lệnh lẻ.
 */
function pmfTable_(pd, head, rows, widths, o) {
  var t = pdfAppendTable_(pd, [head].concat(rows));
  t.setBorderWidth(1).setBorderColor(PDF_C_.grid);
  widths.forEach(function (w, i) { t.setColumnWidth(i, w); });
  pdfText_(t, o.fs, PDF_C_.ink);
  var A = DocumentApp.Attribute, fast = true, pv = o.pad === undefined ? 1 : o.pad;
  for (var r = 0; r <= rows.length; r++) {
    if (!pdfTimeLeft_(pd)) break;
    var row = t.getRow(r);
    for (var c = 0; c < head.length; c++) {
      (function (cell, r, c) {
        var x = r ? (o.cell ? o.cell(r - 1, c) : null) || {} : { bg: PDF_C_.head, fg: PDF_C_.navy, bold: true };
        var align = r && o.align[c] !== 'CENTER' ? 'LEFT' : 'CENTER';
        var done = false;
        if (fast) {
          try {
            var ca = {}, pa = {};
            ca[A.PADDING_TOP] = pv; ca[A.PADDING_BOTTOM] = pv; ca[A.PADDING_LEFT] = 2; ca[A.PADDING_RIGHT] = 2;
            ca[A.VERTICAL_ALIGNMENT] = DocumentApp.VerticalAlignment.CENTER;
            if (x.bg) ca[A.BACKGROUND_COLOR] = x.bg;
            pa[A.HORIZONTAL_ALIGNMENT] = DocumentApp.HorizontalAlignment[align];
            pa[A.LINE_SPACING] = 1; pa[A.SPACING_BEFORE] = 0; pa[A.SPACING_AFTER] = 0;
            if (x.fg) pa[A.FOREGROUND_COLOR] = x.fg;
            if (x.bold) pa[A.BOLD] = true;
            cell.setAttributes(ca);
            for (var k = 0, n = cell.getNumChildren(); k < n; k++) { var ch = cell.getChild(k); if (ch.getType() === DocumentApp.ElementType.PARAGRAPH) ch.asParagraph().setAttributes(pa); }
            done = true;
          } catch (e) { fast = false; console.warn('PDF_STEP pmf.fast ' + (e && e.message ? e.message : e)); }
        }
        if (!done) pdfTry_('pmf.slow', function () {
          pdfCellPad_(cell, pv, 2); cell.setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
          if (x.bg) cell.setBackgroundColor(x.bg);
          pdfText_(cell, o.fs, x.fg || PDF_C_.ink, !!x.bold); pdfCellAlign_(cell, align); pdfCellLine_(cell, 1);
        });
        if (x.marks && x.marks.length) pdfTry_('pmf.marks', function () {
          var tx = cell.editAsText();
          x.marks.forEach(function (m) { tx.setForegroundColor(m[0], m[1], m[2]); if (m[2] !== PDF_C_.muted) tx.setBold(m[0], m[1], true); });
        });
      })(row.getCell(c), r, c);
    }
  }
  return t;
}

function pmfMonths_() { var a = []; for (var i = 1; i <= 12; i++) a.push(pad2_(i)); return a; }
function pmfMonthHead_() { return pmfMonths_().map(function (m) { return pmfLab_('pmr.month_short', 0, { M: Number(m) }) + '\n' + pmfLab_('pmr.month_short', 1, { M: Number(m) }); }); }
function pmfSrc_(it) { return it.src === 'ME' ? 'M&E' : 'Checksheet'; }

/** Dòng "Mục 1–3 ghi trên biểu kiểm tra (Checksheet); mục 4–6 ghi trên phiếu bảo trì M&E" */
function pmfWhereNote_(items) {
  var of = function (s) { return pmfRange_(items.filter(function (it) { return it.src === s; }).map(function (it) { return it.no; })); };
  var cs = of('CS'), me = of('ME');
  return [cs ? lab_('pmf.note_cs', { N: cs }) : '', me ? lab_('pmf.note_me', { N: me }) : ''].filter(String).join(' · ');
}

/** Dòng báo khi đã nối M&E mà không đọc được lịch, hoặc đang dùng bản đọc trước. missing = tệp thiếu hẳn phần M&E */
function pmfMeState_(me) {
  if (!me.linked) return { text: '', missing: false };
  if (!me.ok) return { text: lab_('pmf.me_missing', { E: me.code || 'ERROR' }), missing: true };
  return { text: me.stale ? lab_('pmf.me_stale', { D: fmtDateVN_(me.fetched_at) + ' ' + String(me.fetched_at).slice(11, 16) }) : '', missing: false };
}

function pmfYear_(v) {
  var y = String(v === undefined || v === null || v === '' ? todayVN_().slice(0, 4) : v);
  if (!/^\d{4}$/.test(y) || y < '2020' || y > '2100') throw validationError_([fieldError_('year', 'INVALID_VALUE')]);
  assertNotArchived_(y + '-12-31', 'year');
  return y;
}

function pmfStart_() {
  var pd = pdfStart_({ wide: true, logo: null });
  pd.budgetMs = 30000;
  pdfTry_('margins', function () { pd.body.setMarginTop(PMF_MARGIN_V_).setMarginBottom(PMF_MARGIN_V_); });
  return pd;
}

function pmfNow_() { var n = isoVN_(now_()); return lab_('rpt.generated_at') + ': ' + fmtDateVN_(n) + ' ' + n.slice(11, 16); }
function pmfTag_(s) { return String(s || '').replace(/[\\/:*?"<>|\s]+/g, '-'); }

/** Dòng báo M&E màu đỏ (tệp thiếu phần M&E) hoặc chú thích thường */
function pmfMeLine_(pd, st) { if (st.text) pdfText_(pdfNote_(pd, st.text), 8, st.missing ? PDF_C_.bad : PDF_C_.muted, st.missing); }

/** pm.planPdf {year, template_id} — tờ kế hoạch bảo dưỡng năm dùng chung cho cả hệ máy. Chỉ đọc, không cấp số. */
function pmPlanPdf_(ctx) {
  var p = ctx.req.payload || {};
  var year = pmfYear_(p.year);
  var d = pmfLoad_(ctx, year);
  var tpl = d.tplBy[trimStr_(p.template_id)];
  if (!tpl) throw validationError_([fieldError_('template_id', 'NOT_FOUND')]);
  var shown = pmfMembers_(d, tpl.template_id);
  // Mỗi mục: các máy cùng ngày thì một hàng; máy khác ngày thì tách hàng, ghi rõ máy (cùng số mục)
  var rows = [];
  pmfItems_(d, tpl, shown).items.forEach(function (it) {
    if (it.old) return;
    var g = {}, order = [];
    shown.forEach(function (m) {
      var ds = it.per[m.machine_id];
      if (!ds || !ds.length) return;
      var k = ds.join(',');
      if (!g[k]) { g[k] = { dates: ds, macs: [] }; order.push(k); }
      g[k].macs.push(m.machine_code);
    });
    order.forEach(function (k) { rows.push({ it: it, dates: g[k].dates, macs: g[k].macs, part: g[k].macs.length < shown.length }); });
  });
  if (!rows.length) throw validationError_([fieldError_('template_id', 'PMF_EMPTY')]);
  var sysVi = pmfSystem_(tpl.name_vi || tpl.name_zh), sysZh = pmfSystem_(tpl.name_zh || tpl.name_vi);
  var pd = pmfStart_();
  pdfTitleLogo_(pd, reportLogoBlob_(), pmfLab_('pmf.plan_title', 0, { Y: year }) + '\n' + sysVi.toUpperCase(), pmfLab_('pmf.plan_title', 1, { Y: year }) + ' – ' + sysZh, [
    lab_('rpt.form_code') + ': ' + (trimStr_(tpl.form_code) || '__________'), lab_('bf.revision') + ': ' + (tpl.revision || 1), pmfNow_()]);
  var areaNames = [];
  shown.forEach(function (m) { var a = d.areaBy[m.area_id], n = a ? a.name_vi || a.name_zh : ''; if (n && areaNames.indexOf(n) < 0) areaNames.push(n); });
  var days = [];
  rows.forEach(function (r) { r.dates.forEach(function (x) { if (days.indexOf(x) < 0) days.push(x); }); });
  pdfSumLine_(pd, [{ label: lab_('pmf.year'), value: year }, { label: lab_('rpt.area'), value: areaNames.slice(0, 6).join(', ') + (areaNames.length > 6 ? ' +' + (areaNames.length - 6) : '') || '—' },
    { label: lab_('pmf.n_macs'), value: String(shown.length) }, { label: lab_('pmf.n_days'), value: String(days.length) }]);
  pdfSumLine_(pd, [{ label: lab_('bf.applies'), value: shown.map(function (m) { return m.machine_code + ' ' + (m.name_vi || m.name_zh || ''); }).join(' · ') }]);
  var st = pmfMeState_(d.me);
  pmfMeLine_(pd, st);
  var months = pmfMonths_(), fs = rows.length > 14 ? 6 : rows.length > 6 ? 7 : 8;
  var wM = 37, w = [18, 0, 40, 52].concat(months.map(function () { return wM; }), [30]);
  w[1] = pd.width - w.reduce(function (a, x) { return a + x; }, 0);
  pmfTable_(pd, ['#', lab_('rpt.col_item'), lab_('pmf.cycle').replace(' · ', '\n'), lab_('pmr.src').replace(' · ', '\n')].concat(pmfMonthHead_(), [lab_('pmf.times').replace(' · ', '\n')]), rows.map(function (r) {
    return [String(r.it.no), [r.it.vi, r.it.zh !== r.it.vi ? r.it.zh : '', r.part ? lab_('pmf.only', { M: r.macs.join(', ') }) : ''].filter(String).join('\n'),
      r.it.cycle ? lab_('cycle.' + r.it.cycle).replace(' · ', '\n') : pmfLab_('pmr.cycle_plan', 0), pmfSrc_(r.it)].concat(months.map(function (m) {
      return r.dates.filter(function (x) { return x.slice(5, 7) === m; }).map(function (x) { return x.slice(8, 10); }).join(' ');
    }), [String(r.dates.length)]);
  }), w, { fs: fs, align: ['CENTER', 'LEFT', 'CENTER', 'CENTER'].concat(months.map(function () { return 'CENTER'; }), ['CENTER']), cell: function (r, c) {
    if (c === 0) return { bold: true };
    if (c === 1 && rows[r].part) { var a = [rows[r].it.vi, rows[r].it.zh !== rows[r].it.vi ? rows[r].it.zh : ''].filter(String).join('\n').length + 1; return { marks: [[a, a + lab_('pmf.only', { M: rows[r].macs.join(', ') }).length - 1, PDF_C_.bad]] }; }
    return c > 3 && c < 16 && !rows[r].dates.some(function (x) { return x.slice(5, 7) === months[c - 4]; }) ? { bg: PDF_C_.zebra } : null;
  } });
  // Lịch theo ngày: ngày nào làm các mục nào (cách đọc của tờ Kế hoạch bảo trì năm bằng Word)
  pdfHeading_(pd, lab_('pmf.by_day'), 5, 8);
  var star = false;
  var byDay = months.map(function (m) {
    return days.filter(function (x) { return x.slice(5, 7) === m; }).sort().map(function (x) {
      var full = [], part = [];
      rows.forEach(function (r) { if (r.dates.indexOf(x) >= 0) (r.part ? part : full).push(r.it.no); });
      part = part.filter(function (n, i) { return full.indexOf(n) < 0 && part.indexOf(n) === i; });
      if (part.length) star = true;
      return x.slice(8, 10) + ': ' + full.map(String).concat(part.map(function (n) { return n + '*'; })).sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); }).join(', ');
    }).join('\n');
  });
  var wD = Math.floor(pd.width / 12);
  pmfTable_(pd, pmfMonthHead_().map(function (h) { return h.replace('\n', ' · '); }), [byDay], months.map(function () { return wD; }), { fs: 7, align: months.map(function () { return 'LEFT'; }) });
  pdfText_(pdfNote_(pd, [lab_('pmf.plan_legend') + (star ? ' · ' + lab_('pmf.star') : ''), pmfWhereNote_(rows.map(function (r) { return r.it; })), lab_('pmf.plan_note')].filter(String).join('\n')), 7);
  pdfSign_(pd, ctx.user.display_name, true);
  blankFormTail_(pd);
  var bytes = pdfFinish_(pd);
  return { file_name: 'KeHoachBaoDuong_' + pmfTag_(tpl.form_code || tpl.template_code || 'bieu') + '_' + year + '.pdf', mime_type: 'application/pdf', content_b64: b64_(bytes),
    machines: shown.length, items: rows.length, me_missing: st.missing };
}

/** Chữ một đợt trong ô tháng của hồ sơ máy: "08 ✓", "15→18 ✓" (làm muộn), "22 –" (chưa làm), "05" (chưa tới), "⊘" hủy, "+" ngoài lịch */
function pmfOccText_(o) {
  var d = o.plan.slice(8, 10);
  if (o.done && o.done !== o.plan) d += '→' + (o.done.slice(0, 7) === o.plan.slice(0, 7) ? o.done.slice(8, 10) : o.done.slice(8, 10) + '/' + o.done.slice(5, 7));
  var s = o.done ? o.sym || '✓' : o.status === 'MISSED' || o.status === 'OVERDUE' ? '–' : o.status === 'CANCELLED' ? '⊘' : '';
  return d + (s ? ' ' + s : '') + (o.extra ? '+' : '');
}

function pmfOccColor_(o) {
  if (o.result === 'FAIL' || o.status === 'MISSED' || o.status === 'OVERDUE') return PDF_C_.bad;
  if (o.status === 'LATE' || o.status === 'DUE') return '#7A4D00';
  return o.status === 'PLANNED' || o.status === 'CANCELLED' ? PDF_C_.muted : null;
}

/** pm.machinePdf {year, machine_id} — hồ sơ thực hiện bảo dưỡng cả năm của một máy (cấp số BC-…) */
function pmMachinePdf_(ctx) {
  var p = ctx.req.payload || {};
  var year = pmfYear_(p.year), mid = trimStr_(p.machine_id);
  var mac = mid ? findOne_('Machines', 'machine_id', mid) : null;
  if (!mac) throw validationError_([fieldError_('machine_id', 'NOT_FOUND')]);
  assertMachineAreaRead_(ctx, mac);
  var d = pmfLoad_(ctx, year);
  d.macBy[mid] = mac;
  var rep = pmReportFor_(ctx, { year: year, machine_id: mid });
  var tids = rep.rows.map(function (r) { return r.template_id; });
  d.me.plans.forEach(function (pl) { if (pl.machine_id === mid && pl.occ.length && tids.indexOf(pl.tid) < 0) tids.push(pl.tid); });
  var totals = { plan: 0, done: 0, late: 0, missed: 0, overdue: 0, due: 0, planned: 0, cancelled: 0 };
  var count = function (o) { if (o.extra) return; totals.plan++; totals[o.status.toLowerCase()]++; };
  var parts = tids.map(function (tid) {
    var tpl = d.tplBy[tid] || null;
    var members = tpl ? pmfMembers_(d, tid) : [];
    if (!members.some(function (m) { return m.machine_id === mid; })) members.push(mac);
    var sys = pmfItems_(d, tpl, members), occ = {};
    rep.rows.filter(function (r) { return r.template_id === tid; }).forEach(function (r) {
      r.items.forEach(function (it) { occ['cs:' + it.item_key] = (occ['cs:' + it.item_key] || []).concat(it.occ); });
    });
    d.me.plans.forEach(function (pl) {
      if (pl.machine_id !== mid || pl.tid !== tid || !sys.keyOf[pl.plan_id]) return;
      var list = pl.occ.map(function (o) {
        return { plan: o.date, status: o.status, late: o.late || 0, done: o.done || '', sym: '', result: '', by: o.by || '', wo: o.wo || '', extra: !!o.extra };
      });
      sys.keyOf[pl.plan_id].forEach(function (k) { occ[k] = (occ[k] || []).concat(list); });
    });
    var items = sys.items.filter(function (it) { return (occ[it.key] || []).length; }).map(function (it) {
      return Object.assign({}, it, { occ: occ[it.key].slice().sort(function (a, b) { return a.plan < b.plan ? -1 : a.plan > b.plan ? 1 : 0; }) });
    });
    return { tpl: tpl, items: items };
  }).filter(function (x) { return x.items.length; });
  // Đếm theo từng mục, khớp cột "Đúng ngày" của bảng trên cùng tờ giấy (màn hình đếm mỗi kế hoạch M&E là một việc nên số đợt có thể ít hơn)
  parts.forEach(function (x) { x.items.forEach(function (it) { it.occ.forEach(count); }); });
  var st = pmfMeState_(d.me);
  if (!parts.length) throw validationError_([fieldError_('machine_id', 'PMF_EMPTY')]);
  var code = withWriteLock_(function () {
    var s = readState_(), su = {};
    var c = allocCode_(s, su, 'REPORT');
    stateWrite_(s, su, ctx.user.user_id);
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'pm.machinePdf', entity_type: 'MACHINE', entity_id: mid,
      before_json: null, after_json: { report_code: c, year: year, me_missing: st.missing }, operation_id: '', auth_basis: authBasis_(ctx) });
    return c;
  });
  var fcs = parts.map(function (x) { return x.tpl ? trimStr_(x.tpl.form_code) : ''; }).filter(String);
  var area = d.areaBy[mac.area_id];
  var pd = pmfStart_();
  pdfTitleLogo_(pd, reportLogoBlob_(), pmfLab_('pmf.rec_title', 0, { Y: year }) + '\n' + String(mac.name_vi || mac.name_zh || mac.machine_code).toUpperCase(),
    pmfLab_('pmf.rec_title', 1, { Y: year }) + ' – ' + (mac.name_zh || mac.name_vi || mac.machine_code),
    (fcs.length ? [lab_('rpt.form_code') + ': ' + fcs.join(', ')] : []).concat([lab_('rpt.number') + ': ' + code, pmfNow_()]));
  pdfSumLine_(pd, [{ label: lab_('rpt.machine'), value: mac.machine_code + ' · ' + (mac.name_vi || '') + (mac.name_zh ? ' · ' + mac.name_zh : '') },
    { label: lab_('rpt.area'), value: area ? (area.name_vi || '') + (area.name_zh ? ' · ' + area.name_zh : '') : '—' }, { label: lab_('pmf.year'), value: year }]);
  var due = totals.done + totals.late + totals.missed + totals.overdue;
  pdfSumLine_(pd, [{ label: lab_('pmr.t_plan'), value: String(totals.plan) }, { label: lab_('pm_st.DONE'), value: String(totals.done) },
    { label: lab_('pm_st.LATE'), value: String(totals.late), color: totals.late ? '#7A4D00' : null }, { label: lab_('pm_st.MISSED'), value: String(totals.missed), color: totals.missed ? PDF_C_.bad : null },
    { label: lab_('pm_st.OVERDUE'), value: String(totals.overdue), color: totals.overdue ? PDF_C_.bad : null }, { label: lab_('pm_st.PLANNED'), value: String(totals.planned + totals.due) },
    { label: lab_('pmr.pct'), value: due ? String(Math.round(totals.done / due * 1000) / 10).replace('.', ',') + ' %' : '—' }]);
  pmfMeLine_(pd, st);
  var months = pmfMonths_(), wM = 42, syms = [];
  parts.forEach(function (x) {
    if (parts.length > 1) pdfHeading_(pd, x.tpl ? (trimStr_(x.tpl.form_code) ? x.tpl.form_code + ' · ' : '') + (x.tpl.name_vi || x.tpl.name_zh) : lab_('pmr.me_only'), 6, 9);
    var w = [18, 0, 36].concat(months.map(function () { return wM; }), [34]);
    w[1] = pd.width - w.reduce(function (a, y) { return a + y; }, 0);
    var inM = function (it, m) { return it.occ.filter(function (o) { return o.plan.slice(5, 7) === m; }); };
    pmfTable_(pd, ['#', lab_('rpt.col_item'), lab_('pmf.cycle').replace(' · ', '\n')].concat(pmfMonthHead_(), [lab_('pmr.on_time').replace(' · ', '\n')]), x.items.map(function (it) {
      var plan = it.occ.filter(function (o) { return !o.extra; });
      return [String(it.no), [it.vi, it.zh !== it.vi ? it.zh : '', it.src === 'ME' ? 'M&E' : ''].filter(String).join('\n'), it.cycle ? lab_('cycle.' + it.cycle).replace(' · ', '\n') : pmfLab_('pmr.cycle_plan', 0)]
        .concat(months.map(function (m) { return inM(it, m).map(pmfOccText_).join('\n'); }), [plan.filter(function (o) { return o.status === 'DONE'; }).length + '/' + plan.length]);
    }), w, { fs: 7, align: ['CENTER', 'LEFT', 'CENTER'].concat(months.map(function () { return 'CENTER'; }), ['CENTER']), cell: function (r, c) {
      if (c === 0) return { bold: true };
      if (c < 3 || c > 14) return null;
      var os = inM(x.items[r], months[c - 3]), at = 0, marks = [];
      if (!os.length) return { bg: PDF_C_.zebra };
      os.forEach(function (o) { var n = pmfOccText_(o).length, col = pmfOccColor_(o); if (col) marks.push([at, at + n - 1, col]); at += n + 1; });
      return { marks: os.every(function (o) { return o.status === 'PLANNED'; }) ? [] : marks, fg: os.every(function (o) { return o.status === 'PLANNED'; }) ? PDF_C_.muted : null };
    } });
    if (x.tpl) templateItems_(x.tpl.template_id, x.tpl.revision).forEach(function (it) {
      (isPmItem_(it) && Array.isArray(it.choices_json) ? it.choices_json : []).forEach(function (ch) {
        if (ch && ch.sym && !syms.some(function (s) { return s.sym === ch.sym; })) syms.push({ sym: String(ch.sym), vi: ch.vi || '', zh: ch.zh || '' });
      });
    });
  });
  var sym = symLegend_([{ syms: syms }]);
  pdfText_(pdfNote_(pd, lab_('pmf.rec_legend') + (sym ? ' · ' + sym : '')), 7);
  pmfDetail_(pd, parts);
  pmfAbnormals_(pd, parts, mid, year);
  pdfSign_(pd, ctx.user.display_name, true);
  blankFormTail_(pd);
  var bytes = pdfFinish_(pd);
  return { file_name: 'HoSoBaoDuong_' + pmfTag_(mac.machine_code) + '_' + year + '.pdf', report_code: code, mime_type: 'application/pdf', content_b64: b64_(bytes),
    totals: totals, me_missing: st.missing };
}

/** Bảng từng lần đã tới hạn (hoặc đã làm): các mục cùng ngày, cùng người, cùng kết quả đúng hạn thì một dòng */
function pmfDetail_(pd, parts) {
  var g = {}, order = [];
  parts.forEach(function (x, i) {
    x.items.forEach(function (it) {
      it.occ.forEach(function (o) {
        if (o.status === 'PLANNED') return;
        var k = [o.plan, i, it.src, o.status, o.done, o.by, o.wo || '', o.extra ? 1 : 0].join('|');
        if (!g[k]) { g[k] = { o: o, i: i, src: it.src, nos: [] }; order.push(k); }
        g[k].nos.push([it.no, o.done ? o.sym || '✓' : '', o.result]);
      });
    });
  });
  pdfHeading_(pd, lab_('pmf.detail'), 6, 9);
  if (!order.length) { pdfNote_(pd, lab_('pmf.none_due')); return; }
  var list = order.map(function (k) { return g[k]; });
  list.forEach(function (x) { x.nos.sort(function (a, b) { return a[0] - b[0]; }); });
  list.sort(function (a, b) { return a.o.plan < b.o.plan ? -1 : a.o.plan > b.o.plan ? 1 : a.i - b.i || a.nos[0][0] - b.nos[0][0]; });
  var w = [70, 150, 62, 130, 70, 50, 0, 90];
  w[6] = pd.width - w.reduce(function (a, x) { return a + x; }, 0);
  pmfTable_(pd, [lab_('pmr.plan_date'), lab_('pmf.col_nos'), lab_('pmr.src'), lab_('pmr.status'), lab_('pmr.done_date'), lab_('pmr.late_days'), lab_('pmr.by'), lab_('pmr.me_wo')], list.map(function (x) {
    var o = x.o;
    return [fmtDateVN_(o.plan), (parts.length > 1 && parts[x.i].tpl ? (trimStr_(parts[x.i].tpl.form_code) || parts[x.i].tpl.template_code) + ': ' : '') +
      x.nos.map(function (n) { return n[0] + (n[1] ? ' ' + n[1] : ''); }).join(', '), pmfSrc_(x), lab_('pm_st.' + o.status) + (o.extra ? ' (' + pmfLab_('pmr.extra', 0) + ')' : ''),
    o.done ? fmtDateVN_(o.done) : '', o.late ? String(o.late) : '', o.by || '', o.wo || ''];
  }), w, { fs: 7, align: ['CENTER', 'LEFT', 'CENTER', 'LEFT', 'CENTER', 'CENTER', 'LEFT', 'LEFT'], cell: function (r, c) {
    var x = list[r];
    if (c === 3) { var col = pmfOccColor_({ status: x.o.status }); return { fg: col || PDF_C_.good, bold: true }; }
    return c === 1 && x.nos.some(function (n) { return n[2] === 'FAIL'; }) ? { fg: PDF_C_.bad, bold: true } : null;
  } });
}

/** Bất thường ghi ở việc bảo dưỡng (Checksheet) của máy trong năm và cách xử lý */
function pmfAbnormals_(pd, parts, mid, year) {
  var noOf = {};
  parts.forEach(function (x) { x.items.forEach(function (it) { if (it.src === 'CS') noOf[it.key.slice(3)] = it.no; }); });
  if (!Object.keys(noOf).length) return;
  var list = readRows_('Abnormals').filter(function (a) {
    return !a.archived_at && a.machine_id === mid && noOf[a.item_key] && a.status !== 'CANCELLED' && String(a.work_date).slice(0, 4) === year;
  }).sort(function (a, b) { return String(a.work_date).localeCompare(String(b.work_date)); });
  if (!list.length) return;
  var dir = userDirectory_();
  var nm = function (id) { var u = dir[id]; return u ? u.display_name || u.employee_code : ''; };
  pdfHeading_(pd, lab_('rpt.abnormals'), 6, 9);
  pdfTable_(pd, [lab_('rpt.col_date'), lab_('rpt.col_item'), lab_('rpt.col_note'), lab_('rpt.col_resolution'), lab_('rpt.col_status')], list.map(function (a) {
    return [fmtDateVN_(a.work_date), noOf[a.item_key] + '. ' + (a.item_name_vi || a.item_name_zh || ''), a.note || '',
      (a.resolution_vi || a.resolution_zh || '') + (a.resolved_by ? ' (' + nm(a.resolved_by) + ')' : ''), lab_('abn_status.' + a.status)];
  }), ['date', 'text', 'text', 'text', 'text'], { pad: true, cellColor: function (r, c) { return c === 4 ? (list[r].status === 'OPEN' ? PDF_C_.bad : PDF_C_.good) : null; } });
}
