# Lộ trình rà soát lỗi Checksheet (lập 21/12/2026, trên bản 1.0.0-d1.45)

Mỗi phiên rà một phần của app. Anh mở phiên mới, chọn kho `luongquangdao8386-ops/CS`, dán **câu mở** của phiên đó. Làm lần lượt, không mở hai phiên cùng lúc.

## Hiện trạng ngày 21/12/2026
- 145 test máy chủ, 68 test giao diện, lint, quét bí mật: đều đạt.
- Đã đọc: phần lõi ghi dữ liệu, đồng bộ, lượt kiểm, xử lý bất thường, lấy thiết bị từ M&E. **Chưa đọc:** điện nước, đăng nhập/quyền, phần lớn báo cáo, lưu trữ năm.
- Thấy **6 lỗi có thật** mà bộ test chưa bắt được (bảng dưới). **Đã sửa cả 6 ở phiên 1 (d1.46).**

## Lỗi đã tái hiện — sửa ở phiên 1

| Mã | Mức | Anh sẽ gặp gì | Vì sao | Chỗ trong mã |
| --- | --- | --- | --- | --- |
| L1 | Cao | Biểu theo tuần (KB-09 máy phát chạy thử) kiểm ngày 29/12 thì tháng 01/2027 vẫn in tuần W53 là **bỏ sót "–"**. Bảng tháng, PDF, Hồ sơ tháng đều sai. Xảy ra ở mọi tuần nằm vắt hai tháng | Tháng chỉ lấy lượt kiểm có *ngày kiểm* trong tháng, còn cột tuần thì hiện ở cả hai tháng. Lý do bỏ sót lọc cùng cách | `server/src/18_checks.js:269-271`, `js/pages/month.js:56`, `server/src/37_dossier.js` |
| L2 | Cao | Mục Không đạt **đã xử lý** rồi, ai đó lưu lại phiếu (ví dụ ghi thêm việc bảo dưỡng) thì Chờ xử lý hiện **thêm một bất thường mới** của chính mục đó | Khi lưu lại, máy chủ chỉ đối chiếu bất thường đang mở, không thấy dòng đã xử lý nên tạo dòng mới | `server/src/18_checks.js:219` |
| L3 | Cao | Nếu M&E trả danh sách rỗng (ví dụ xóa sạch dữ liệu thử bên M&E) thì Checksheet **ngừng toàn bộ máy và khu vực** ngay trong lần lấy tự động mỗi giờ | Không có chốt an toàn khi danh sách rỗng hoặc hụt quá nhiều máy | `server/src/10_machines.js:98` |
| L4 | Vừa | Đổi tần suất mẫu đang dùng (ví dụ theo ngày → theo tuần) thì **các lượt đã kiểm biến mất** khỏi Bảng tháng và PDF của tháng chưa chốt. Dữ liệu gốc vẫn còn | Lượt cũ mang khóa kỳ kiểu cũ, bảng tìm theo khóa kiểu mới | `server/src/14_templates.js:52` |
| L5 | Vừa | Hai người cùng ghi lý do cho một kỳ bỏ sót thì có **hai dòng lý do** | Không kiểm trùng gán mẫu + kỳ | `server/src/19_review.js:55` |
| L6 | Thấp | Mẫu rất dài (thử với 60 hạng mục có cách kiểm) lưu xong báo **"Lỗi máy chủ"** dù đã lưu. 30 hạng mục thì bình thường | Phản hồi lưu vào một ô quá 50 000 ký tự, lỗi sau khi dữ liệu đã ghi | `server/src/08_ops.js:148` |

Hướng sửa đề xuất:
- **L1:** biểu tuần lấy lượt kiểm và lý do theo *khóa tuần* ở cả hai tháng. Sửa cùng lúc máy chủ và app.
- **L2:** mục đã xử lý mà kết quả và ghi chú không đổi thì giữ nguyên. Người dùng đổi kết quả/ghi chú thì mới tạo bất thường mới.
- **L3:** danh sách rỗng, hoặc mất quá nửa số máy đang dùng, thì không ghi và báo lỗi ở Trạng thái hệ thống. Bấm tay *Cập nhật từ M&E* vẫn chạy được nhưng phải xác nhận.
- **L4:** mẫu đã có lượt kiểm thì không cho đổi tần suất, nhắc tạo mẫu mới.
- **L5:** trả lỗi trùng, app hiện lý do đã có.
- **L6:** thu gọn phản hồi lưu lại trong nhật ký thao tác.

Cách tái hiện (viết thành test trong `tests/server` trước khi sửa):
- **L1:** mẫu WEEK, kiểm 2026-12-29, xem tháng 2027-01 ngày 2027-01-08 → cột W53 đang là "–".
- **L2:** mẫu 2 mục, lưu mục 1 Không đạt → `abnormal.resolve` → `check.submit` lại cùng `run_id`, chỉ thêm mục 2 → bảng Abnormals có RESOLVED + OPEN cùng mục.
- **L3:** `linkMe` rồi đổi feed thành `{rev:'r9', locations:[], equipment:[]}` → `syncMachines_(false)` → mọi máy `active=false`.
- **L4:** mẫu DAY có 3 lượt → `template.edit` chỉ đổi `frequency: 'WEEK'` → `monthGrid_` đếm 0 lượt.
- **L5:** gọi `missed.reason` hai lần, khác `missed_id`, cùng gán + ngày → 2 dòng.
- **L6:** `template.edit` 60 mục, mỗi mục `how_vi`/`how_zh` 20 ký tự → INTERNAL_ERROR "JSON cell too large" nhưng mẫu đã có trong sheet.

## Các phiên

| Phiên | Câu mở | Rà phần nào | Anh gửi kèm |
| --- | --- | --- | --- |
| 1 | `Checksheet – Rà soát phiên 1` | **Sửa 6 lỗi L1–L6** và thêm test. Phát hành ngay sau phiên | Không cần |
| 2 | `Checksheet – Rà soát phiên 2` | **Lưu và đồng bộ**: ghi sheet, chống ghi trùng, mất mạng, hàng chờ, ảnh, nhiều máy cùng sửa, nâng bản app | Ảnh Tài khoản → Nhật ký kết nối (nếu còn thấy chậm) |
| 3 | `Checksheet – Rà soát phiên 3` | **Phiếu kiểm hằng ngày**: ca/ngày/tuần/tháng, ngày nghỉ, chấm Đạt/Không đạt, mẫu và phiên bản mẫu, gán máy, bảo dưỡng trong biểu, quét QR | Không cần |
| 4 | `Checksheet – Rà soát phiên 4` | **Việc của Trưởng bộ phận**: Chờ xử lý, xác nhận ngày, chốt/mở khóa tháng, chuẩn bị năm, lưu trữ năm | Không cần |
| 5 | `Checksheet – Rà soát phiên 5` | **Báo cáo và bản in**: báo cáo máy, Hồ sơ tháng, biểu mẫu trống, Kế hoạch – Thực hiện, Excel | PDF thật từ app: một báo cáo máy, một Hồ sơ tháng, một biểu mẫu trống |
| 6 | `Checksheet – Rà soát phiên 6` | **Điện nước – nhập số**: đồng hồ, chỉ số, số ước lượng, bảng nhập, thay đồng hồ, Excel | Không cần |
| 7 | `Checksheet – Rà soát phiên 7` | **Điện nước – báo cáo**: chốt kỳ, tháng, năm, thất thoát, biểu đồ. Tính tay đối chiếu | PDF điện nước tháng gần nhất + ảnh sổ giấy cùng tháng |
| 8 | `Checksheet – Rà soát phiên 8` | **Đăng nhập, quyền, bảo mật**: PIN, phiên, 4 cấp, khu vực, cửa đọc cho app khác | Không cần |
| 9 | `Checksheet – Rà soát phiên 9` | **Vận hành và tổng kết**: nối M&E/ISO, sao lưu và thử khôi phục, dịch, dọn dữ liệu, tốc độ khi dữ liệu nhiều; dọn lại tài liệu hướng dẫn | Ảnh Quản trị → Trạng thái hệ thống |

**Phát hành:** sau các phiên 1, 3, 5, 7, 9 để anh đỡ phải dán Code.gs nhiều lần. Phiên nào thấy lỗi nặng thì phát hành ngay.

## Theo dõi

| Phiên | Trạng thái | Nhánh | Bản | Kết quả |
| --- | --- | --- | --- | --- |
| Lập lộ trình | ✅ 21/12/2026 | `claude/amazing-ride-rjnhhq` | d1.45 (không đổi mã) | 6 lỗi L1–L6 |
| 1 | ✅ 21/12/2026, đã phát hành THẬT | `claude/quirky-bell-3uooio` | d1.46 | Sửa đủ L1–L6; thêm 12 test máy chủ + 3 test giao diện; HUONG_DAN Phần BB |
| 2 | ✅ 21/12/2026, đã phát hành THẬT 22/12/2026 | `claude/focused-tesla-d9gwba` | d1.47 | Sửa 8 lỗi máy chủ + 12 lỗi app về lưu và đồng bộ; thêm 14 test máy chủ + 12 test giao diện; HUONG_DAN Phần BC |
| 3 | ✅ 22/12/2026, đã phát hành THẬT | `claude/vigilant-shannon-wn6kw8` | d1.48 | Sửa 15 lỗi về phiếu kiểm, mẫu, ca, bảo dưỡng trong biểu; thêm 13 test máy chủ + 13 test giao diện; HUONG_DAN Phần BD |
| 4 | ✅ 22/12/2026, đã phát hành THẬT | `claude/amazing-brown-s1p3j4` | d1.49 | Sửa 15 lỗi về chốt tháng, xác nhận ngày, Chờ xử lý, lưu trữ năm; thêm 16 test máy chủ + 9 test giao diện; HUONG_DAN Phần BE |
| 5 | ✅ 22/12/2026, đã phát hành THẬT | `claude/adoring-pasteur-mm582p` | d1.50 | Sửa 18 lỗi về PDF, Hồ sơ tháng, Kế hoạch – Thực hiện, màn Báo cáo, Excel (đối chiếu 3 PDF thật); thêm 10 test máy chủ + 6 test giao diện; HUONG_DAN Phần BF |
| 6 | ✅ 22/12/2026, đã phát hành THẬT | `claude/youthful-heisenberg-707w2e` | d1.51 | Sửa 12 lỗi máy chủ + 14 lỗi app về chỉ số, số ước lượng, thay đồng hồ, bảng nhập, Excel, tháng đã chốt; thêm 13 test máy chủ + 15 test giao diện; HUONG_DAN Phần BG |
| 7 | ✅ 22/12/2026, đã phát hành THẬT | `claude/ecstatic-volta-f7mx96` | d1.52 | Sửa 12 lỗi máy chủ + 9 lỗi app về đồng hồ thêm/tháo, tháng đã chốt, tổng – nhánh, báo cáo năm, biểu đồ, Excel; tính tay đối chiếu trong test (chưa có PDF, sổ giấy thật để so); thêm 14 test máy chủ + 9 test giao diện; HUONG_DAN Phần BH |
| 8 | ✅ 22/12/2026, đã phát hành THẬT | `claude/gallant-albattani-21hwu2` | d1.53 | Sửa 6 lỗi máy chủ + 5 lỗi app về khu vực phụ trách, nhật ký, máy dùng chung, PIN tạm, tên thao tác lạ, lời báo lỗi; gọi thẳng máy chủ mọi thao tác × từng cấp × ngoài khu vực, mở mọi màn với chữ có mã HTML; thêm 11 test máy chủ + 7 test giao diện; HUONG_DAN Phần BI |
| 9 | ✅ 22/12/2026, chờ phát hành | `claude/gallant-albattani-21hwu2` | d1.54 | Sửa 9 lỗi máy chủ + 2 lỗi app về sao lưu, phiếu ghi dở, lấy máy từ M&E, lịch M&E đầu/cuối năm, nâng bản app; viết và thử cách khôi phục từ bản sao lưu; đo tốc độ 2 năm × 40 máy; dọn đầu HUONG_DAN; thêm 15 test máy chủ + 2 test giao diện; HUONG_DAN Phần BK |

## Tổng kết 9 phiên (22/12/2026)

- **Đã rà hết** mã máy chủ và app theo danh sách tệp của từng phiên. Bắt đầu ở d1.45, kết thúc ở d1.54.
- **Sửa khoảng 140 lỗi**, lỗi nào cũng có test dựng lại được. Test máy chủ 145 → 272, test giao diện 68 → 144.

| Trước đây | Bây giờ |
| --- | --- |
| Mất mạng hoặc Google lỗi giữa chừng có thể kẹt phiếu, thành hai phiếu một kỳ, mất ảnh | Tự gửi lại hoặc tự ghi nốt, không trùng |
| Báo cáo tháng đã chốt có thể đổi khi sau đó đổi máy, ca, đồng hồ | Tháng đã chốt giữ như lúc chốt (trừ phần ghi ở bảng dưới) |
| Tuần nối hai tháng, việc làm sang tháng sau in thành bỏ sót | Có ở phiếu của tháng đã làm |
| Người phụ trách một khu vực có thể thành phụ trách mọi khu vực, xem được nhật ký khu vực khác | Đúng khu vực được giao |
| Có sao lưu nhưng không có cách khôi phục | Có hàm khôi phục và các bước làm |

**Biết mà chưa sửa** (ít gặp, hoặc sửa thì phải đổi cách dùng):

| Việc | Ảnh hưởng |
| --- | --- |
| Sao lưu tự động mỗi tuần một lần | Khôi phục có thể mất tới 7 ngày dữ liệu trong app |
| Báo cáo điện nước **năm** dùng đồng hồ tổng, ngưỡng, khu vực hiện tại cho cả 12 tháng | Đổi đồng hồ tổng giữa năm thì bảng năm lệch với các tờ tháng đã ký |
| Tháng tháo đồng hồ giữa chừng | Báo thiếu số cuối kỳ |
| Bảng nhập điện nước hiểu `12,345` là mười hai phẩy ba | Gõ số nghìn thì không gõ dấu |
| Càng nhiều dữ liệu, ghi một chỉ số và mở trang một đồng hồ càng chậm | Lưu trữ năm giữ dữ liệu trong 2 năm nên không tăng mãi |
| 4 dòng ở Cấu hình không có tác dụng: 3 dòng về dịch tự động, 1 dòng cỡ tệp tối đa trên điện thoại | Để nguyên, không phải chỉnh |

**Chưa kiểm được ngoài thực tế:** khôi phục và tự cài máy chủ mới chỉ thử trên máy chủ giả lập (tự cài đã thử phần đọc với Google thật); báo cáo điện nước chưa so với sổ giấy thật.

---

## Dành cho Claude — cách làm mỗi phiên

1. Nạp skill `checksheet-cs`. `git fetch`, xem bảng **Theo dõi**: làm tiếp từ nhánh của phiên gần nhất nếu nhánh đó chưa vào `main`, không thì từ `origin/main`.
2. Chạy `npm run check`, `npm run lint`, `npm run test:ui` (liên kết `node_modules/playwright` tới bản cài sẵn) để có mốc trước khi sửa.
3. Đọc **hết** các tệp của phiên theo danh sách dưới. Nghi vấn nào cũng viết test tái hiện, không báo lỗi chỉ từ đọc mã.
4. Sửa lỗi đã tái hiện, kèm test. Không làm tính năng mới, không đổi bố cục. Việc phải đổi cách dùng thì hỏi người dùng.
5. Lỗi thuộc phần của phiên khác: ghi vào **Nghi vấn** của phiên đó, không sửa lan.
6. Có sửa thì lên bản (4 chỗ số bản), viết phần HUONG_DAN, chạy lại toàn bộ test. Không có lỗi thì ghi "không thấy lỗi" và liệt kê đã kiểm gì.
7. Cập nhật bảng Theo dõi và mục **Ghi chú cho phiên sau** ở cuối tệp này, đẩy nhánh, kết thúc bằng mục **Phiên sau** có câu mở kèm tên nhánh. Không đẩy `main` khi người dùng chưa nói "phát hành Checksheet".

### Phiên 1 — Sửa L1–L6
- Tệp: như bảng lỗi. `17_judge` và `js/judge.js` phải sửa cùng nhau.
- L1: kiểm cả tháng đã chốt (`frozenMonth_`), Hồ sơ tháng (`dossierPlan_`, mục lục đếm kỳ thiếu), Excel, và tuần vắt năm khi năm cũ đã lưu trữ.

### Phiên 2 — Lưu và đồng bộ
- Máy chủ: `00_config 01_util 02_schema 03_db 04_i18n 05_lock 08_ops 09_api 12_docs 13_sync`
- App: `core sync sync-rules app main router drafts media dict` + `sw.js index.html config.js`
- Nghi vấn (**cả ba đã tái hiện và sửa ở d1.47**):
  - `08_ops.js:135`: thao tác > 40 000 ký tự bị ngắt giữa chừng thì không chạy lại được, kẹt RECOVERY_REQUIRED.
  - `replayPrepared_` ghi dòng với `sync_revision` cũ: máy khác đã qua mốc đó có thể không bao giờ nhận.
  - Bootstrap chia trang theo vị trí dòng: dòng bị xóa giữa hai trang có thể làm sót bản ghi.

### Phiên 3 — Phiếu kiểm hằng ngày
- Máy chủ: `11_library 14_templates 16_assign 17_judge 18_checks 27_iso 28_daily 29_purge 36_forms 40_pm_data 41_pm`
- App: `data judge form std-edit scan qr-worker ui shell` + `pages/home today check history machines templates`
- Nghi vấn: sửa mẫu hoặc đổi giờ ca khi điện thoại khác còn phiếu chưa gửi (**có lỗi, đã sửa d1.48**); ca qua nửa đêm ở ngày cuối tháng (đọc mã, không thấy lỗi); bảo dưỡng quá hạn khi máy ngừng rồi dùng lại (**có lỗi, đã sửa d1.48**).

### Phiên 4 — Việc của Trưởng bộ phận
- Máy chủ: `19_review 38_month_lock 43_archive 46_year_prep`
- App: `pages/pending month archive`
- Nghi vấn (**cả ba có lỗi, đã sửa d1.49**; riêng Không đạt của tuần đó đếm ở mục lục cả hai tháng là đúng ý, giữ nguyên): tuần vắt tháng khi một trong hai tháng đã chốt (từ d1.46 lượt của tuần đó in ở cả hai tháng nhưng khóa chỉ xét tháng của *ngày kiểm*: tháng 12 đã chốt, kiểm W53 ngày 02/01 thì bản in lại tháng 12 đổi từ "–" thành có kết quả; Không đạt chưa xử lý của tuần đó đếm ở mục lục cả hai tháng); máy chuyển khu vực sau khi xác nhận/chốt; ghi lý do bỏ sót rồi mới có lượt kiểm gửi muộn.

### Phiên 5 — Báo cáo và bản in
- Máy chủ: `25_report 37_dossier 48_blank_form`
- App: `report-logo xlsx labels` + `pages/reports dossier blank-forms pm-report`
- Nghi vấn (**cả ba có lỗi, đã sửa d1.50**): `25_report.js:511` lấy gán mẫu đầu tiên, app lại ưu tiên gán đang dùng → PDF có thể thiếu "bỏ sót". Đã tái hiện khi gọi thẳng máy chủ; các màn trong app dùng lại gán cũ nên người dùng chưa gặp.
- Nghi vấn (từ phiên 3, **đã sửa d1.50**): `fmtNumVi` / `fmtNumVi_` làm tròn 3 số lẻ khi in chữ tiêu chuẩn và kết quả, giới hạn rất nhỏ (0,00125) in thành 0,001.
- Nghi vấn (từ phiên 4, **đã sửa d1.50**): ô xem trước "N thiết bị · M biểu" ở màn Hồ sơ tháng đếm theo khu vực hiện tại của máy, máy đã chuyển khu vực sau khi chốt thì có thể lệch với tập máy chủ in.
- Chưa từng đo trên Google thật: thời gian dựng Hồ sơ tháng, số trang biểu mẫu trống.

### Phiên 6 — Điện nước: nhập số
- Máy chủ: `31_meters 33_meter_events 34_meter_import`
- App: `meters` + `pages/meters meter-events meter-excel meter-grid`
- Nghi vấn (từ phiên 2, **có lỗi, đã sửa d1.51**): hủy chỉ số mới nhất của đồng hồ đã lâu không đọc (quá `meter_sync_days`) thì điện thoại khác không nhận lại số hợp lệ liền trước, số trước khi nhập có thể trống tới lần tải lại toàn bộ.
- Đã kiểm (d1.51), mục nào cũng có lỗi và đã sửa: thay đồng hồ giữa kỳ, đổi hệ số, số ước lượng cạnh số thật, sửa số cũ, tháng đã chốt.

### Phiên 7 — Điện nước: báo cáo
- Máy chủ: `32_meter_period 35_meter_report 42_meter_loss 47_meter_year`
- App: `chart meter-balance` + `pages/meter-report meter-year`
- Nghi vấn (từ phiên 6, **có lỗi, đã sửa d1.52**): đổi đồng hồ tổng hoặc khu vực của đồng hồ sau khi tháng đã chốt thì báo cáo, cân bằng của tháng đó tính lại theo quan hệ mới (báo cáo điện nước không đọc `mv` ở dòng chốt).
- Nghi vấn (từ phiên 6, **có lỗi, đã sửa d1.52**): `meter.balanceNote` (`42_meter_loss`) và Thất thoát ở app (`meter-balance.js`, `pending.js`) xét khóa tháng theo khu vực hiện tại của đồng hồ, chưa theo `mv`.
- Đã kiểm (d1.52): tính tay trong test; tổng 12 tháng = cả năm; app, PDF, Excel cùng một số. **Chưa so với PDF và sổ giấy thật** (người dùng chưa gửi).

### Phiên 8 — Đăng nhập, quyền, bảo mật
- Máy chủ: `06_auth 07_perm 20_users 39_ui_bg 44_iso_feed`
- App: `auth bg` + `pages/account admin`
- Đã kiểm (d1.53):
  - Mọi thao tác × cấp 1–4, không phiên, phiên PIN tạm, chưa nhập lại PIN: **đúng**, không dòng nào đổi.
  - Mọi thao tác × người khu vực A nhắm vào khu vực B: không ghi được; đọc thì chỉ `audit.view` lộ (**có lỗi, đã sửa**).
  - Khóa, hạ cấp, đổi khu vực, cấp PIN mới, thu hồi phiên: **có hiệu lực ngay** ở lượt gọi kế tiếp, kể cả hàng chờ offline.
  - Chữ người dùng nhập có mã HTML: mở mọi màn, bấm mọi nút (khoảng 100 hộp thoại mỗi khung iPhone, web), **không chỗ nào** chạy thành HTML.
  - PIN: khóa sau 5 lần sai, tạm dừng toàn hệ thống sau 30 lần, hạn PIN tạm, hạn phiên, token sửa hỏng: **đúng**.

### Phiên 9 — Vận hành và tổng kết
- Máy chủ: `10_machines 15_admin 21_i18n 23_backup 24_system 26_sample 30_cleanup 45_me_pm`
- App: `me-pm` + `css/app.css i18n/labels.json tools/`
- Nghi vấn (từ phiên 2, chưa tái hiện): `min_client_version` so bản bỏ phần `-d1.x` nên không ép được máy đang chạy bản cũ; thao tác bị ngắt một phần mà điện thoại gửi nó không bao giờ mở lại thì các máy khác không nhận những dòng đã ghi.
- Nghi vấn (từ phiên 5, chưa tái hiện): `mePmMonth_` (`45_me_pm`) lấy lịch M&E theo năm của tháng in, đợt kế hoạch tháng 12 mà làm sang tháng 1 năm sau có thể thiếu ở phiếu tháng 1.
- Đã kiểm (d1.54):
  - Hai nghi vấn phiên 2 và nghi vấn phiên 5: **có lỗi thật, đã sửa**.
  - Sao lưu khi đang có người ghi: **đúng** (báo Không nhất quán, 15 phút sau tự chạy lại, đạt).
  - Khôi phục: viết `adminRestoreBackup`, thử cả khi bảng tính đang dùng đã mất, bản sao lỗi, có người ghi cùng lúc, điện thoại đang mở có phiếu chưa gửi.
  - Tốc độ, dữ liệu giả 2 năm × 40 máy × 30 đồng hồ (32 920 lượt kiểm): 3,08 triệu ô (Google cho 10 triệu, Trạng thái hệ thống cảnh báo từ 5 triệu). Số ô đọc mỗi lượt: ghi phiếu 735, đồng bộ 165, bảng tháng 186 nghìn, PDF 179 nghìn, mở app lần đầu 116–311 nghìn, **ghi một chỉ số và mở trang đồng hồ 518 nghìn**. Lưu trữ năm 2026 chạy hết.
  - Nhãn hai thứ tiếng: không trùng khóa, đủ chỗ điền số; CSS không dùng biến thiếu.

## Ghi chú cho phiên sau
- **Không gửi thẻ skill, không nhắc người dùng lưu skill** (21/12/2026: người dùng làm trên điện thoại, đã thử cả `.skill` và `.plugin` đều không lưu được). Quy tắc này thay phần "đóng gói skill gửi người dùng bấm Lưu" trong skill `checksheet-cs`. Skill trong tài khoản dừng ở d1.45; điều gì mới thì ghi vào mục này.
- **d1.46 (phiên 1):**
  - `inMonthPer_` (`17_judge`) = `inMonthPer` (`js/judge.js`): bản ghi tuần nối hai tháng thuộc cả hai tháng. Chỗ nào lọc lượt kiểm, bất thường, lý do theo tháng để **hiện bảng** thì dùng hàm này; đếm khi chốt tháng và `dossierPlan_` vẫn theo ngày kiểm.
  - `dropSpill_` (`18_checks`): bản ghi có ngày ở tháng kia chỉ giữ khi biểu tuần đó có bảng trong tháng đang xem.
  - App đọc tháng từ dữ liệu trên máy khi **Thứ Hai của tuần đầu tháng** còn trong `runs_sync_days` (chỉ với máy có biểu tuần), không thì hỏi `check.month`.
  - Mã lỗi mới: `ME_MASS_DEACTIVATE` (`data` có số máy, khu vực thiếu; gửi lại kèm `confirm: true`), `FREQ_HAS_RUNS`, `MISSED_EXISTS` (`data.existing`). App: `fieldErr(res, code)` ở `form.js`, `confirmMassGone` ở `machines.js`.
  - `opResultJson_` (`08_ops`): kết quả > 45 000 ký tự lưu bản rút gọn có `trimmed`. Trả lời ngay vẫn đủ, chỉ lần gửi lại mới nhận bản rút gọn.
  - L4 chỉ xét kỳ ghi theo tần suất **đang dùng**, nên biểu lỡ đổi trước d1.46 vẫn đổi lại được.
- **d1.47 (phiên 2):**
  - Máy chủ `08_ops`: ý định của thao tác dài chia ra ba ô `OP_CELLS_`; dài hơn nữa thì chỉ ghi dấu (`opMarks_`). Gửi lại thao tác PREPARED: `opProgress_` NONE → xóa dòng Operations, chạy lại từ đầu (kiểm trùng kỳ, phiên bản như lần mới); PART/ALL → ghi nốt, cấp `sync_revision` mới, `data_rev` +1. `existingOpResponse_` **có thể trả null**.
  - `13_sync`: page_token tải ban đầu có khóa dòng cuối, máy chủ **có thể gửi lại một bản ghi** ở trang sau; app khử trùng theo khóa.
  - `syncChanges_` bỏ qua dòng có `sync_revision` lớn hơn mốc vừa đọc: chặn phòng xa, **chưa có test tái hiện**.
  - Đồng hồ đổi khu vực tăng `data_rev` (mọi máy tải lại toàn bộ).
  - App `sync.js`: chỗ nào đọc danh sách để **ghi lại** thì dùng `readRecords` (lỗi thì ném), không dùng `getRecords` (lỗi thì trả rỗng). Sửa mục hàng chờ phải qua `queueLock`. Thay nhiều kho một lúc dùng `idb.multi`.
  - `keepLocal` (`sync-rules.js`) phải khớp `syncProject_` (`13_sync`): đổi quy tắc giữ ngày ở máy chủ thì sửa cả hai.
  - Nháp phiếu có `photos` (ảnh base64), xóa khi lưu. `retryQueued` chạy mỗi phút, bỏ qua khi con trỏ đang ở ô nhập.
- **d1.48 (phiên 3):**
  - `storedItem` / `keepStd` (`js/judge.js`) = `storedItem_` / `keepStd_` (`17_judge`): mục đã có kết quả giữ `std` lưu trong lượt; mục EMPTY theo tiêu chuẩn hiện tại; phiếu theo phiên bản mẫu cũ thì mọi mục dùng `std` đã lưu. Sửa một bên phải sửa bên kia.
  - `pmExtraItems_` (`18_checks`): phiếu bản cũ nhận thêm việc bảo dưỡng của mẫu hiện tại. Phiếu giữ `template_revision` lúc kiểm, trừ khi **chủ phiếu** gửi đúng phiên bản hiện tại (bản đầu còn trong hàng chờ) thì lên phiên bản mới.
  - `shiftWas_`: nhận phiếu của ca đã bỏ khi `checked_at` trước lần đổi `shifts_json` hoặc lần sửa mẫu gần nhất.
  - `restartAssignments_` (`10_machines`): máy RETIRED/lưu trữ rồi dùng lại thì `Assignments.start_date` = hôm nay; ngừng và dùng lại trong cùng ngày thì giữ. `pmReport_` vẫn hiện đợt **đã làm** trước `start_date`.
  - `endedPeriods` trả thêm `last` (ngày cuối kỳ): link Kiểm bù và hạn ghi bù dùng `last`, không dùng `work_date`.
  - Nháp phiếu có `base`, `base_note` (giá trị lúc mở): chỉ ô khác `base` mới đè lên số máy chủ. Nháp cũ không có `base` thì đè như trước.
  - `numInput` (`js/judge.js`) để điền số vào **ô nhập**; `fmtNumVi` chỉ để hiện chữ.
  - Sửa mẫu: vẽ lại màn phải qua `redraw()` để giữ phần đang sửa.
- **d1.49 (phiên 4):**
  - Máy chuyển khu vực: `areaMoveWrites_` (`38_month_lock`, gọi trong `syncMachines_`) ghi `summary_json.mv` vào dòng chốt (`{machine_id: khu vực cũ}`) và dòng xác nhận ngày (`[machine_id]`, 62 ngày gần nhất). Chỗ nào cần khu vực của máy **trong một tháng** thì dùng `macAreaYm_` / `macInYm_`, không dùng `mac.area_id`; app truyền thêm mã máy: `monthLock(ym, area, macId)`, `lockChecker()(ngày, area, macId)`, `dayConfirms(ngày, mac)`.
  - Tuần nối hai tháng: `spillAt_` cho bản in tháng đã chốt nhìn như lúc chốt; `assertSpillOpen_` (máy chủ) = `spillLock` (app) chặn sửa lượt đã nằm trong bản đã ký.
  - Ảnh chụp lúc chốt thêm `sh` (giờ ca); tháng chốt trước d1.49 không có thì dùng giờ ca đang cài. `check.month` trả `frz.shifts`.
  - `day.confirm` không kèm `area_ids`: một phần đã chốt thì xác nhận các khu vực còn mở; gửi đích danh `'*'` hay khu vực đã chốt thì vẫn báo MONTH_LOCKED.
  - `arcWrite_(s, rows, table)`: ghi bảng chính sang tệp lưu trữ phải có `table` để đặt định dạng Văn bản.
  - Test dùng chung `deptSetup` (`tests/helpers.mjs`): dựng biểu, kiểm, chốt, chuyển khu vực, in lại.
  - Biết mà không sửa: đổi quan hệ khu vực cha/con sau khi chốt; máy chuyển vào khu vực đã xác nhận ngày đó thì ngày đó cũng khóa với máy (Trưởng bộ phận bỏ xác nhận được); lý do bỏ sót gửi thẳng máy chủ khi kỳ chưa hết; xóa hẳn mẫu làm mất dữ liệu cả tháng đã chốt (theo quyết định cũ).
- **d1.50 (phiên 5):**
  - Google Docs cho đoạn/bảng thêm sau **thừa hưởng nghiêng, đậm** của đoạn đứng trước. `pdfPara_` luôn đặt rõ hai thuộc tính; thêm bảng thì dùng `pdfAppendTable_(pd, cells)`, không gọi `body.appendTable` trực tiếp. `gas-mock` đã mô phỏng việc này và việc Google không cho xóa đoạn cuối thân.
  - `fmtNumVi` / `fmtNumVi_`: số đã gõ in đủ (≤ 9 số lẻ), số tính ra dài hơn thì làm tròn 3 số.
  - `shortNames` (`js/judge.js`) = `shortNames_` (`17_judge`): tên ngắn trong ô bảng. App gắn vào lượt kiểm ở `markBy` (`__sh`). Sửa một bên phải sửa bên kia.
  - `monthGrid_` (PDF) và `monthModel` (app) phải ra cùng dòng, cùng ô: test Y5 (`tests/ui/audit5.test.mjs`) so hai bên. Ngày kế hoạch của biểu tuần/tháng xét cả khoảng của kỳ (`pmPlanned`, `planIn`).
  - `pmReport_`: gán, máy, biểu đã ngừng chỉ còn đợt đã làm; đợt trước `start_date` không tính chưa làm.
  - App: khu vực của máy trong một tháng lấy qua `areaInMonth(ym)` (`data.js`). Màn hỏi máy chủ khi đổi kỳ có `renderNo`: lần vẽ cũ trả lời muộn thì bỏ. Màn mới kiểu này làm theo.
  - Biết mà không sửa: tải Hồ sơ tháng mà mất mạng đúng lúc kết thúc thì bấm lại báo việc đã hết, tệp vẫn có ở *Hồ sơ đã in*; đợt bảo dưỡng làm sang tháng sau vẫn ghi chưa làm ở tháng kế hoạch.
- **d1.51 (phiên 6):**
  - Mốc gốc: `segsFromBaseline_` (`31_meters`) = đoạn đầu `meterData()` (`js/meters.js`): giai đoạn đầu bắt đầu **đúng lúc mốc gốc** (không do sự kiện), dù `start_at` đã lưu khác. Đọc giai đoạn thì qua hàm này.
  - `segmentStatuses_(rows, untilMs)`: xét số đọc thật trước, số ước lượng sau; chỉ số trước `untilMs` (cuối tháng đã chốt gần nhất, `meterLockedUntil_`) giữ nguyên trạng thái. App: `around()` trong màn ghi chỉ số theo cùng quy tắc.
  - Đồng hồ chuyển khu vực: `meterMoveWrites_` ghi vào `summary_json.mv` của dòng chốt, chung map với máy (mã đồng hồ và mã máy đều là UUID). Khóa của đồng hồ gọi `assertMeterOpen_(at, m, field, lc)` với `m = {meter_id, area_id}`, app `meterLockAt(iso, areaId, meterId)`. Lần chuyển trước d1.51 không có dấu nên không khóa được.
  - Cùng lúc sự kiện có hai số (chốt, mở): số mới nhất là **số mở**, ở `latestReadingIds_` (`13_sync`) và `keepLocal` (`sync-rules.js`). Sửa một bên phải sửa bên kia.
  - `readingCarry_` (`13_sync`): chỉ số mới nhất bị hủy hoặc dời thì gửi kèm số hợp lệ liền trước, dù đã ngoài `meter_sync_days`.
  - Chữ số mơ hồ trong Excel: `impNum_` (máy chủ) = `numCell` (`meter-excel.js`), mẫu `[1-9]\d{0,2}[.,]\d{3}`.
  - Bảng nhập (`meter-grid.js`): nháp ghi qua `draftLater` / `draftNow` (giữ khóa kỳ lúc gõ); bỏ số đã lưu qua `dropVals(keys)`, không gán `G.vals = {}`.
  - `unconfirmedAmbiguous` (`form.js`) bỏ qua ô đang khóa.
  - Biết mà không sửa: số *Cần xem lại* vẫn tính là chưa đọc; cửa sổ chốt W đặt dưới 24 giờ; bảng nhập hiểu `12,345` (dấu phẩy) là số lẻ; thay đồng hồ giữ hệ số lúc lập sự kiện.
- **d1.52 (phiên 7):**
  - Đồng hồ **không thuộc kỳ** (`meterOut_`, `32_meter_period`): chưa có số nào tới hết kỳ, đọc lần đầu từ lúc kết thúc kỳ trở đi (`before_first`), hoặc đã ngừng dùng và không còn số nào sau số mở kỳ (`ended`). Chỗ nào bỏ đồng hồ khỏi kỳ thì dùng hàm này, không so `status === 'NO_READING'`.
  - Tổng từng ngày, từng tháng: `meterSeriesTotals_(list, ups, n)`; `ups` = `meterUps_` (cấp trên có trong báo cáo, bỏ qua cấp giữa vắng mặt). Kỳ nào cấp trên không thuộc kỳ thì nhánh được cộng thẳng vào tổng.
  - Cân bằng xét nhánh theo từng kỳ (`kidIn_`): nhánh đang dùng mà chưa đọc lần nào vẫn báo thiếu số. Cân bằng ngày và tháng dùng chung `balanceSeries_`.
  - Ảnh chụp lúc chốt thêm `frz.ut` (`lockMeters_`): đồng hồ tổng, ngưỡng, đang dùng, cửa sổ W, mã biểu. Đọc đồng hồ của một tháng qua `metersInYm_(all, ym)` (có `__fz`; `__now` = khu vực hiện tại). Ảnh chụp quá lớn thì bỏ `ut` trước tiên.
  - `meter-report.js`: đệm 60 giây theo cả mốc đồng bộ (`cursor`) và người dùng; `urlQ` để chỉ lấy bộ lọc trên địa chỉ một lần.
  - Biết mà không sửa: báo cáo **năm** dùng đồng hồ tổng, ngưỡng, khu vực hiện tại cho cả 12 tháng, kể cả tháng đã chốt; tháng tháo đồng hồ giữa chừng vẫn thiếu số cuối kỳ; dòng cả năm của đồng hồ lắp hoặc tháo giữa năm là *Mốc gốc* / *Thiếu số đo* (tổng năm vẫn cộng các tháng đủ số); cột Hệ số là hệ số đang dùng; nhãn cột cao nhất trên biểu đồ ngày tính cả ngày ước lượng.
- Repo công khai: không ghi link /exec, mã kết nối, PIN, email, tên người vào đây.
- **d1.53 (phiên 8):**
  - `own_(map, key)` (`01_util`): tra bảng hằng số bằng chữ người gọi gửi lên thì dùng hàm này, không viết `BANG[p.x]` ("constructor", "toString" cũng thành có). `hideIds_`: che link, email, mã dài trong lời lỗi nội bộ; lời đầy đủ vẫn nằm trong nhật ký Apps Script theo `error_id`.
  - `auditAreaFilter_` (`24_system`): thêm loại hồ sơ mới có khu vực vào nhật ký thì thêm một dòng ở `byType`, không thì người có khu vực vẫn thấy dòng của khu vực khác.
  - `tests/server/audit8.test.mjs`: **thêm thao tác mới vào `ACTION_TABLE_` thì phải thêm yêu cầu mẫu vào `requests()`** (test báo tên còn thiếu). Test tự gọi thao tác đó với từng cấp và với người ngoài khu vực, rồi dò chữ đánh dấu khu vực kia trong phản hồi và PDF.
  - `tests/ui/audit8.test.mjs`: `poison(env)` chèn mã HTML vào mọi ô chữ; màn mới có chữ người dùng nhập thì thêm vào `SCREENS`.
  - App `login()` (`js/auth.js`): chủ của dữ liệu trên máy lấy cả từ `cs_data/meta/bootstrap.user`, vì máy dùng chung giữ phiên trong tab và không có verifier.
  - `showTempPin(code, res)` nhận cả phản hồi; không có `temp_pin` nghĩa là mất phản hồi đầu, phải cấp lại.
  - Biết mà không sửa: yêu cầu đang đợi khóa ghi lúc Quản trị khóa người đó thì vẫn ghi xong (coi như gửi trước khi bị khóa); Trưởng bộ phận, Quản trị có khu vực vẫn sửa được mẫu và thư viện dùng chung; Quản trị có khu vực vẫn tạo được người phụ trách mọi khu vực; danh sách mã và tên người dùng gửi cho mọi cấp; *Xuất dự phòng* gồm nháp của mọi người trên máy đó.
- **Cài máy chủ tự động (22/12/2026, HUONG_DAN Phần BJ):**
  - `.github/workflows/cai-may-chu.yml` + `tools/deploy-server.mjs`: `main` có `Code.gs` mới thì tự cài lên THẬT, hỏi lại số bản, hỏng thì quay lại bản cũ. Khóa ở GitHub → Environments → `THAT` (chỉ nhánh `main`): `KHOA_GOOGLE`, `ID_TAP_LENH`.
  - **Lượt `kiem-tra` đạt 22/12/2026** (đọc được dự án, máy chủ THẬT đúng d1.53). Từ nay phần **Cài** trong HUONG_DAN và mục **Phiên sau** không hướng dẫn dán Code.gs nữa, chỉ còn: *Sao lưu ngay* → nói "phát hành Checksheet".
  - **Chưa cài thật lần nào** (mới thử quyền đọc). Lần phát hành đầu: theo dõi tới khi lượt chạy xong, hỏi lại số bản; hỏng thì hướng dẫn dán tay như cũ.
  - Phát hành: nhắc người dùng *Sao lưu ngay* → đẩy `main` → đợi lượt chạy *Cài máy chủ THẬT* xong (`gh api repos/{owner}/{repo}/actions/runs`) → báo kết quả. Lượt chạy đỏ thì đọc lời báo, không nói là đã cài.
  - Claude tự chạy được từ phiên trên web: `gh api -X POST repos/{owner}/{repo}/actions/workflows/cai-may-chu.yml/dispatches -f ref=main -f 'inputs[viec]=kiem-tra'`, đọc nhật ký ở `actions/jobs/{id}/logs`.
  - Đổi schema: lượt chạy tự dừng sau khi đưa mã lên; người dùng chạy `migrateSchema` rồi chạy lại với việc `cai-sau-migrate`.
  - Nhật ký Actions của repo công khai ai cũng đọc được: không in thêm gì ngoài số bản; lời của Google phải qua `clean()`.
- **d1.54 (phiên 9):**
  - `adminRestoreBackup` (`23_backup`), thuộc tính `RESTORE_REF`: không đi qua `setMaintenance_` lúc bắt đầu vì bảng tính đang dùng có thể đã mất. Đổi `DATASET_EPOCH` nên mọi phiên cũ nhận `DATASET_RESET` (`requireSession_` xét ngay sau chữ ký, trước khi tra phiên). Thêm bộ đệm mới giữ dữ liệu bảng tính thì xóa ở đây. Thuộc tính tập lệnh (khóa PIN) không có trong bản sao lưu.
  - `pruneBackups_` không bao giờ xóa thư mục chứa tệp đang dùng làm dữ liệu.
  - Trigger chạy một lần của *Sao lưu ngay*: `oneShotIds_()` chỉ tính trigger còn thật; `installTriggers` giữ lại trigger đang chờ.
  - `resumeStaleOps_` (`30_cleanup`, chạy trong `runBackgroundJobs`): thao tác PREPARED quá 1 giờ được ghi nốt, tối đa 20 mỗi lượt, mới nhất trước. `dropStaleAbnormals_` (`08_ops`): phiếu đã có người sửa sau lượt đứt thì không ghi nốt bất thường của bản cũ.
  - `systemWrite_` lỗi giữa chừng vẫn tăng `sync_revision` rồi mới ném lỗi. `syncMachines_` so và ghi trong cùng một khóa.
  - So bản app dùng `cmpAppVersion_` (có phần `-dX.Y`); `cmpVersion_` chỉ dùng cho `schema_version`. Máy chủ không nhận `min_client_version` cao hơn `SERVER_VERSION`.
  - `mePmMonth_`: tháng 1–3 đọc thêm lịch năm trước, tháng 12 đọc thêm lịch năm sau, gộp theo `plan_id`.
  - App: `askNewVersion` (`main.js`) gọi `reg.update()` khi bị báo `CLIENT_UPDATE_REQUIRED`. Thử nâng bản: `openApp({ transform })` bật Service Worker và giả trang đang phát hành bản khác (`tests/ui/audit9.test.mjs`).
  - Biết mà không sửa: `reading.create`, `meter.view` đọc cả khối `MeterReadings` vì dòng của các đồng hồ xen nhau; gửi gộp 20 chỉ số có thể phải chia nhiều lượt. Settings không dùng: `mt_chunk_chars`, `mt_max_fields_per_request`, `mt_daily_budget`, `doc_mobile_upload_max_bytes`. Khôi phục về trước lần Lưu trữ năm thì phải lưu trữ lại năm đó.
