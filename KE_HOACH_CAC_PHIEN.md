# Kế hoạch các phiên — Checksheet và M&E (chốt 05/12/2026)

## Mục đích chung
- Hai app dùng để **giữ hồ sơ**:
  - ghi đủ việc đã làm;
  - khi có sự cố thì tra lại xem vì sao hỏng;
  - khi ISO đến kiểm thì có giấy tờ đưa ra.
- **ISO kiểm giấy tờ, không kiểm app.** Mỗi tháng làm như sau:
  - in cả tập việc trong tháng, ký ngay, cất vào bìa hồ sơ;
  - tệp PDF tải về máy tính, app lưu thêm một bản trên Drive;
  - dữ liệu gốc vẫn nằm trong app.
- **Không cần quy trình duyệt rườm rà.** App là hệ thống nhỏ anh tự quản lý, công ty đã có hệ thống riêng.
- **Kiểm tra hằng ngày chỉ dùng Checksheet.** Nhân viên quét QR là thấy biểu, biết hôm nay có việc bảo dưỡng nào, rồi tích chung vào một phiếu.

## Mỗi phiên làm một app
Mở phiên mới, gõ đúng **câu mở** trong bảng dưới đây, gửi kèm tệp nếu bảng có ghi.

| Thứ tự | App | Câu mở phiên | Làm gì | Anh chuẩn bị |
| --- | --- | --- | --- | --- |
| 0 ✅ | Checksheet | *(không cần phiên mới)* | **Xong — phát hành 07/12/2026.** Cài bản **d1.11** (12 biểu KB, lịch ngày nghỉ, ký hiệu ✓✗△○●B) rồi phát hành | Làm theo mục "Bước 0" bên dưới |
| 1 ✅ | Checksheet | `Checksheet – In hồ sơ tháng` | **Xong 09/12/2026 (bản d1.20).** Báo cáo → thẻ **Hồ sơ tháng**: chọn tháng là ra **một tệp PDF cả tập**, có mục lục và ô ký. Tải về máy và lưu Drive | **Đã phát hành 09/12/2026** |
| 2 ✅ | Checksheet | `Checksheet – Chốt tháng` | **Xong 09/12/2026 (bản d1.22).** Báo cáo → Hồ sơ tháng → **Chốt tháng**: tháng đã chốt không ai ghi, sửa được nữa. Mở khóa phải có PIN Trưởng bộ phận + lý do, app ghi nhật ký; bản in lại ghi "Bản chốt" / "Đã mở khóa" | **Đã phát hành 09/12/2026** |
| 2b ✅ | Checksheet | `Checksheet – Tăng tốc` | **Xong 09/12/2026 (bản d1.24).** Lên bản mới / đổi cài đặt không còn tải lại toàn bộ dữ liệu; lượt kiểm gửi gọn hơn ~7 lần; Tài khoản có **Nhật ký kết nối** | **App đã phát hành 09/12/2026.** Anh làm tiếp HUONG_DAN **Phần AF** từ bước 2 (mở app các máy → Sao lưu → dán Code.gs → Phiên bản mới) |
| 3 ✅ | Checksheet | `Checksheet – Bảo dưỡng trong biểu` | **Xong 09/12/2026 (bản d1.25).** Việc bảo dưỡng làm tại chỗ (43 việc, 11 biểu KB) nằm trong biểu của máy, lịch **theo Word KH 2027**: ngày có lịch phiếu hiện **Bảo dưỡng hôm nay**, chưa làm thì ngày sau hiện *quá hạn*; Bảng tháng/PDF có **phần B** + hàng Người bảo dưỡng; Báo cáo → **Kế hoạch – Thực hiện** cả năm. Chia danh mục 43 Checksheet / 36 M&E (tệp danh mục Claude gửi) | **Đã phát hành 09/12/2026.** HUONG_DAN **Phần AG**: Sao lưu → dán Code.gs → **`migrateSchema`** → Phiên bản mới → "phát hành Checksheet" → Mẫu → **Thêm phần bảo dưỡng** |
| 4 ✅ | Checksheet | `Checksheet điện nước – Phiên 5` | **Xong 09/12/2026 (bản d1.27).** Ngưỡng thất thoát **riêng** cho từng đồng hồ tổng (Sửa đồng hồ / Excel); **Chờ xử lý → Thất thoát** báo Trưởng bộ phận đồng hồ tổng vượt ngưỡng của tháng vừa xong → **Ghi cách xử lý**; báo cáo tháng in bảng *Cách xử lý thất thoát*. Không làm biểu giá | **Đã phát hành 09/12/2026.** HUONG_DAN **Phần AI**: Sao lưu → dán Code.gs → **`migrateSchema`** → Phiên bản mới → "phát hành Checksheet" |
| 5 ✅ | M&E | `M&E – Đơn giản duyệt` | **Xong 09/12/2026 (M&E d4.51).** Bỏ các bước gửi rồi chờ duyệt. Bảo trì, sửa chữa **làm xong là xong**. Có công tắc **Cần duyệt** (mặc định Tắt) | **Đã đẩy THẬT.** Dán Code.gs + Phiên bản mới (HUONG_DAN M&E Phần AQ) |
| 6 ✅ | M&E | `M&E – In hồ sơ tháng` | **Xong 10/12/2026 (M&E d4.52).** In một tệp cả tháng gồm phiếu bảo trì, phiếu sửa chữa, kiểm định đã làm, có mục lục và ô ký. Tải về máy và lưu Drive | **Đã đẩy THẬT.** Dán Code.gs + Phiên bản mới (HUONG_DAN M&E Phần AR) |
| 7 ✅ | M&E | `M&E – Nhập bảo dưỡng` | **Xong 10/12/2026 (M&E d4.53).** Chuyển các mục "Làm ở = M&E" thành tệp Excel nhập kế hoạch bảo trì và checklist của M&E, rồi anh nhập vào app | **Đã đẩy THẬT.** Dán Code.gs + Phiên bản mới, nhập 2 tệp Excel (HUONG_DAN M&E Phần AS) |
| 8 ✅ | Checksheet | `Checksheet – Lưu trữ năm` | **Xong 10/12/2026 (bản d1.29, làm sớm theo ý anh).** Tài khoản → Quản trị → **Lưu trữ năm**: chuyển lượt kiểm, chỉ số, nhật ký… của năm cũ sang tệp `CS_LuuTru_<năm>` trên Drive (có sheet Tổng kết). App giữ năm nay + năm trước: năm 2026 lưu trữ được từ **01/01/2028**. In đủ Hồ sơ tháng trước khi lưu trữ | **Đã phát hành 10/12/2026.** HUONG_DAN **Phần AK**: Sao lưu → dán Code.gs → Phiên bản mới (không migrate). Lần lưu trữ đầu: đầu năm 2028 |
| 9 ✅ | Checksheet | `Checksheet điện nước – Phiên 6` | **Xong 10/12/2026 (bản d1.30).** App ISO đọc lại được "ngày có hồ sơ" của Checksheet (cửa đọc bị mất từ giữa tháng 11), có thêm **biểu điện nước BM-CĐ-08-01** (ngày đọc chỉ số). Rà soát cuối: lint, đối chiếu quyền, mở mọi màn × 4 cấp × iPhone/web — không lỗi. Hướng dẫn có mục **Tổng hợp** ở đầu | **Đã phát hành 10/12/2026.** HUONG_DAN **Phần AL**: Sao lưu → dán Code.gs → Phiên bản mới (không migrate) → Trạng thái hệ thống dòng *Cửa đọc cho app ISO* = ON → "phát hành Checksheet" → app ISO: Kết nối → Cập nhật ngay |
| 10 ✅ | Checksheet | `Checksheet – Đọc lịch bảo dưỡng M&E` | **Xong 16/12/2026 (bản d1.32, phiên thêm sau M&E d4.54).** Checksheet đọc lịch + phiếu bảo trì của M&E: Báo cáo → **Kế hoạch – Thực hiện** có thêm các dòng **M&E** (lọc *Làm ở*); **Kiểm tra hôm nay** thẻ *Việc M&E n*; phiếu kiểm có khung **Bảo dưỡng ở M&E** (chỉ để biết — làm và ghi ở app M&E) | **Đã phát hành 17/12/2026.** Trước hết M&E: HUONG_DAN M&E **Phần AT** (d4.54). Rồi HUONG_DAN **Phần AN**: Sao lưu → dán Code.gs → Phiên bản mới (không migrate) → Trạng thái hệ thống dòng *Lịch bảo dưỡng M&E* → "phát hành Checksheet" |
| 11 ✅ | Checksheet | `Checksheet – Nhắc năm mới + giữ nguyên tháng đã chốt` | **Xong 17/12/2026 (bản d1.33, phiên thêm theo đề xuất sau d1.32).** Từ tháng 11 app nhắc **chuẩn bị năm sau** (ngày lễ/Tết, lịch bảo dưỡng các biểu) ở Chờ xử lý, Trang chủ, Trạng thái hệ thống. **Tháng đã chốt giữ nguyên bản đã ký**: in lại, Bảng tháng theo mẫu/gán máy/ngày nghỉ lúc chốt; ngày lễ/Tết và lịch bảo dưỡng của tháng đã chốt không sửa được | **Đã phát hành 17/12/2026.** HUONG_DAN **Phần AO**: Sao lưu → dán Code.gs → Phiên bản mới (không migrate) → Trạng thái hệ thống dòng *Chuẩn bị năm* → "phát hành Checksheet" |
| 12 ✅ | Checksheet | `Checksheet điện nước – Số ước lượng ngày nghỉ` | **Xong 18/12/2026 (bản d1.36, phiên thêm theo yêu cầu của anh).** Chủ nhật / ngày lễ không đọc đồng hồ: sáng Thứ Hai đọc rồi tự nhập **số ước lượng** cho ngày nghỉ (tick *Số ước lượng*, app gợi ý chia đều theo giờ). Thứ Bảy, Chủ nhật hết *Thiếu số đo*; ngày đầu tháng là ngày nghỉ vẫn chốt được tháng; báo cáo đánh dấu **≈**; Excel có cột *Ước lượng* | **Đã phát hành 18/12/2026.** Nếu chưa làm: HUONG_DAN **Phần AR** (Sao lưu → dán Code.gs → **`migrateSchema`** → Phiên bản mới) |
| 13 ✅ | Checksheet | `Checksheet điện nước – Nhập bảng chỉ số` | **Xong 18/12/2026 (bản d1.37, phiên thêm theo yêu cầu của anh).** Điện nước → **Nhập bảng**: điền nhiều chỉ số trên một bảng (theo ngày của một tháng, hoặc số đầu mỗi tháng cả năm), dán được từ Excel, **lưu một lần** có PIN — để đưa số năm 2026 vào app | **Đã phát hành 19/12/2026.** Chỉ app: tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại) — HUONG_DAN **Phần AS** |
| 14 ✅ | Checksheet | `Checksheet điện nước – Báo cáo năm` | **Xong 19/12/2026 (bản d1.39, phiên thêm theo yêu cầu của anh).** Báo cáo → Điện nước → **Theo năm**: biểu đồ 12 tháng có số trên cột, bảng theo tháng (từng đồng hồ, tổng, năm trước, ± %, cả năm), cân bằng tổng – nhánh, PDF và Excel; bấm một tháng mở báo cáo tháng đó | **Đã phát hành 19/12/2026.** Nếu chưa làm: HUONG_DAN **Phần AU** (Sao lưu → dán Code.gs → Phiên bản mới, không migrate) rồi tải lại app |
| 15 ✅ | Checksheet | `Checksheet điện nước – Báo cáo năm một tờ` | **Xong 19/12/2026 (bản d1.40, sửa theo yêu cầu của anh).** PDF báo cáo năm **một tờ** mỗi loại: logo to cạnh tiêu đề, bảng theo tháng chia đôi (tháng 1–6 | 7–12), ô tóm tắt và các bảng gọn lại | **Đã phát hành 19/12/2026.** Nếu chưa làm: HUONG_DAN **Phần AV** (Sao lưu → dán Code.gs → Phiên bản mới, không migrate) rồi tải lại app |
| 16 ✅ | Checksheet | `Checksheet – Biểu theo hệ` | **Xong 19/12/2026 (bản d1.41, phiên thêm theo yêu cầu của anh).** **Mỗi hệ thống một biểu**: các máy cùng biểu (ví dụ 4 máy nén khí) gộp vào một biểu, mỗi máy một hàng; phần B có cả **việc bảo dưỡng làm ở M&E** (cả phiếu một máy). Báo cáo → Thiết bị → nhóm *Theo hệ*; Hồ sơ tháng ô *Mỗi hệ thống một biểu* bật sẵn | **Đã phát hành 19/12/2026.** Nếu chưa làm: HUONG_DAN **Phần AW** (Sao lưu → dán Code.gs → Phiên bản mới, không migrate) rồi tải lại app |
| 17 ✅ | Checksheet | `Checksheet – Biểu mẫu trống` | **Xong 19/12/2026 (bản d1.42, sửa theo ý anh).** Báo cáo → thẻ **Biểu mẫu trống**: tải biểu mẫu của từng biểu (ví dụ KB-01 cho hệ máy nén khí) **đầy đủ, chỉ chưa ghi số liệu các ngày** — logo, tên, mã biểu, phiên bản, đủ hạng mục A + B, tiêu chuẩn, chu kỳ, cột ngày, ký hiệu, bất thường, ô ký + trang hướng dẫn. **Bỏ kiểu gộp** của d1.41 (vẫn giữ việc M&E ở phần B) | **Đã phát hành 19/12/2026.** Nếu chưa làm: HUONG_DAN **Phần AX** (Sao lưu → dán Code.gs → Phiên bản mới, không migrate) rồi tải lại app |
| 18 ✅ | Checksheet | `Checksheet – Mã biểu tự động` | **Xong 19/12/2026 (bản d1.43, sửa theo ý anh).** Biểu mẫu trống **gọn một trang** (ô ký không còn sang trang 2); **mã biểu tự động**: bộ soạn sẵn = KB-01…12 / HN-01…, biểu tự tạo = KB tiếp theo; nút **Tự điền mã biểu** cho biểu cũ | **Đã phát hành 19/12/2026.** Nếu chưa làm: HUONG_DAN **Phần AY** (Sao lưu → dán Code.gs → Phiên bản mới, không migrate), tải lại app → Báo cáo → Biểu mẫu trống → **Tự điền mã biểu** |
| 19 ✅ | Checksheet | `Checksheet – Báo cáo lệch biểu` | **Xong 19/12/2026 (bản d1.44, sửa lỗi anh báo).** Báo cáo tháng TB-0014 Bình tích khí ra cả bảng Máy phát dự phòng (biểu gán nhầm rồi đã ngừng gán). Nay Báo cáo / Bảng tháng / PDF chỉ có biểu đang gán hoặc có lượt kiểm trong tháng | **Đã phát hành 19/12/2026.** Nếu chưa làm: HUONG_DAN **Phần AZ** (Sao lưu → dán Code.gs → Phiên bản mới, không migrate) rồi tải lại app |
| 20 ✅ | Checksheet | `Checksheet – Biểu trống bảng to` | **Xong 19/12/2026 (bản d1.45, sửa theo ý anh).** Biểu mẫu trống mọi biểu: lề trên/dưới 12 pt, bảng giãn kín trang (hàng cao hơn ~25–30 %), khối ký sát cuối trang, vẫn một trang | **Đã phát hành 19/12/2026.** Nếu chưa làm: HUONG_DAN **Phần BA** (Sao lưu → dán Code.gs → Phiên bản mới, không migrate) rồi tải lại app |

Ghi chú:
- **21/12/2026:** anh yêu cầu rà soát lỗi toàn app, chia 9 phiên — xem **`LO_TRINH_RA_SOAT.md`** (câu mở `Checksheet – Rà soát phiên N`). Phiên 1 ✅ xong 21/12/2026 (d1.46, sửa 6 lỗi), **đã phát hành 21/12/2026**; nếu chưa cài máy chủ: HUONG_DAN **Phần BB**. Phiên 2 ✅ xong 21/12/2026 (d1.47, lưu và đồng bộ), **đã phát hành 22/12/2026**; nếu chưa cài máy chủ: HUONG_DAN **Phần BC**. Phiên 3 ✅ xong 22/12/2026 (d1.48, phiếu kiểm hằng ngày), **đã phát hành 22/12/2026**; nếu chưa cài máy chủ: HUONG_DAN **Phần BD**. Phiên 4 ✅ xong 22/12/2026 (d1.49, việc của Trưởng bộ phận), **đã phát hành 22/12/2026**; nếu chưa cài máy chủ: HUONG_DAN **Phần BE**. Phiên 5 ✅ xong 22/12/2026 (d1.50, báo cáo và bản in), **đã phát hành 22/12/2026**; nếu chưa cài máy chủ: HUONG_DAN **Phần BF**. Phiên 6 ✅ xong 22/12/2026 (d1.51, điện nước – nhập số), **đã phát hành 22/12/2026**; nếu chưa cài máy chủ: HUONG_DAN **Phần BG**. Phiên 7 ✅ xong 22/12/2026 (d1.52, điện nước – báo cáo), **đã phát hành 22/12/2026**; nếu chưa cài máy chủ: HUONG_DAN **Phần BH**. Phiên 8 ✅ xong 22/12/2026 (d1.53, đăng nhập, quyền, bảo mật), **chưa phát hành**: làm HUONG_DAN **Phần BI** rồi nói "phát hành Checksheet".
- **19/12/2026:** thêm phiên 20 `Checksheet – Biểu trống bảng to` (d1.45) — anh muốn biểu mẫu trống bảng to hơn, chữ ký sát mép dưới, lề trên/dưới sát mép.
- **19/12/2026:** thêm phiên 19 `Checksheet – Báo cáo lệch biểu` (d1.44) — anh báo báo cáo TB-0014 Bình tích khí hiện biểu Máy phát dự phòng.
- **19/12/2026:** thêm phiên 18 `Checksheet – Mã biểu tự động` (d1.43) — anh báo biểu mẫu trống sang 2 trang, muốn thêm mã biểu và mã tự động khi thêm biểu.
- **19/12/2026:** thêm phiên 17 `Checksheet – Biểu mẫu trống` (d1.42) — anh nói d1.41 chưa đúng ý: cần biểu mẫu chung của hệ (có mã) đầy đủ, chưa ghi số liệu, để lưu hồ sơ; bỏ kiểu gộp.
- **19/12/2026:** thêm phiên 16 `Checksheet – Biểu theo hệ` (d1.41) — anh muốn mỗi hệ thống một biểu đầy đủ (kiểm tra + các lần bảo dưỡng, cả bên M&E) để lưu hồ sơ.
- **18/12/2026:** thêm phiên 13 `Checksheet điện nước – Nhập bảng chỉ số` (d1.37) — anh muốn đưa số từng tháng năm 2026 vào app bằng một bảng, điền xong lưu một lần.
- **18/12/2026:** thêm phiên 12 `Checksheet điện nước – Số ước lượng ngày nghỉ` (d1.36) — anh hỏi nhập bù ngày Chủ nhật không làm việc, chọn cách *tự nhập số ước lượng*.
- **17/12/2026:** thêm phiên 11 `Checksheet – Nhắc năm mới + giữ nguyên tháng đã chốt` (d1.33) — hai việc nhỏ Claude đề xuất sau d1.32, anh chọn làm cả hai.
- **16/12/2026:** thêm phiên 10 `Checksheet – Đọc lịch bảo dưỡng M&E` (d1.32) sau phiên M&E d4.54 (lịch bảo trì theo ngày KH năm + cửa đọc cho Checksheet).
- **Đã xong mọi phiên trong kế hoạch (10/12/2026).** d1.30 đã phát hành 10/12/2026 (dòng 9) — anh làm nốt Phần AL nếu chưa: Trạng thái hệ thống dòng *Cửa đọc cho app ISO* = ON, app ISO → Cập nhật ngay. Lần lưu trữ năm đầu tiên: đầu năm 2028. Phiên mới chỉ khi anh có yêu cầu (sửa lỗi, tính năng mới, ISO sửa Nơi làm của BM-CĐ-08-01, M&E "khóa tháng").
- **Thứ tự mới (anh chốt 09/12/2026): làm xong Checksheet trước**, rồi mới tới M&E. Phiên 3 là phần quan trọng nhất: nhân viên biết hôm nay có việc bảo dưỡng nào.
- Chia danh mục: anh giao cho Claude — đã chia xong 09/12/2026: **43 Checksheet / 36 M&E** (gợi ý cũ 44 / 35), lịch theo Word KH 2027.
- M&E đã có sẵn Lưu trữ theo năm, không cần làm lại.
- **Cuối mỗi phiên** Claude viết mục **"Phiên sau"**: việc anh làm trước (cài, dán Code.gs, phát hành), phiên tiếp theo (chọn kho nào, gõ câu mở gì), tệp cần đính kèm, và đánh dấu ✅ vào bảng này.
- Mỗi phiên làm xong, tôi gửi hướng dẫn cài từng bước. Phiên nào đổi máy chủ thì anh dán Code.gs, và chạy `migrateSchema` nếu tôi dặn.

## Bước 0 — cài Checksheet d1.11 (anh tự làm, 10 phút)
1. Checksheet → **Quản trị → Sao lưu → Sao lưu ngay**, đợi báo *Đã kiểm chứng*.
2. Mở `CS_MayChu_THAT` → Tiện ích mở rộng → Apps Script → tệp **Code.gs** → xóa hết, dán mã ở link:
   `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/blissful-lamport-k9hel7/apps-script/Code.gs` → Lưu.
3. Chọn hàm **`migrateSchema`** → Chạy. Nhật ký phải có: `schema_version=1.3.0`.
4. Triển khai → Quản lý bản triển khai → Sửa → **Phiên bản mới** → Triển khai.
5. Mở app → **Quản trị → Trạng thái hệ thống**: máy chủ `1.0.0-d1.11`, schema `1.3.0`.
6. Nhắn **"phát hành Checksheet"**. Nhắn ở phiên này hoặc ở đầu phiên Checksheet tiếp theo đều được.

## Thông tin cho phiên sau (kỹ thuật)
- **Checksheet:** bản **d1.24 Tăng tốc** (trên d1.23 Ảnh nền, d1.22 Chốt tháng, schema 1.4.0) đã phát hành THẬT 09/12/2026 (`main` CS). Phiên Checksheet sau làm tiếp từ `main`.
  - **d1.25 Bảo dưỡng trong biểu** (schema 1.5.0, cần `migrateSchema`): **đã phát hành THẬT 09/12/2026** (`main` CS). Phiên Checksheet sau làm tiếp từ `main`.
  - **d1.26 Lưu phiếu nhanh** (gửi gộp nhiều phiếu một lần gọi, không migrate): **đã phát hành THẬT 09/12/2026** (`main` CS). Phiên Checksheet sau làm tiếp từ `main`.
  - **d1.27 Thất thoát điện nước** (điện nước Phiên 5; schema 1.6.0, cần `migrateSchema`): **đã phát hành THẬT 09/12/2026** (`main` CS). Phiên Checksheet sau làm tiếp từ `main`.
  - **d1.28** (phiếu đã gửi không quay về "Chưa kiểm", chỉ app) + **d1.29 Lưu trữ năm** (máy chủ, không migrate): **đã phát hành THẬT 10/12/2026** (`main` CS). Phiên Checksheet sau làm tiếp từ `main`.
  - **d1.31** (sửa "Lỗi trên máy" khi quét máy tiếp ngay sau khi lưu, chỉ app): **đã phát hành THẬT 10/12/2026** (chỉ app, không dán Code.gs).
  - **d1.32 Đọc lịch bảo dưỡng M&E** (máy chủ `pm.me` đọc `feed.maintenance` của M&E d4.54, không migrate): **đã phát hành THẬT 17/12/2026** (`main` CS). Phiên Checksheet sau làm tiếp từ `main`.
  - **d1.33 Nhắc năm mới + giữ nguyên tháng đã chốt** (máy chủ, không migrate; ảnh chụp lúc chốt trong `MonthLocks.summary_json.frz`): **đã phát hành THẬT 17/12/2026** (`main` CS). Phiên Checksheet sau làm tiếp từ `main`.
  - **d1.34** (tem QR đồng hồ: chữ dưới mã QR, tên in đậm, chỉ app): **đã phát hành THẬT 17/12/2026** (chỉ app, không dán Code.gs).
  - **d1.35** (thiết bị xếp theo từng hệ: Loại → tên → mã, máy chủ + app, không migrate): **đã phát hành THẬT 17/12/2026** (`main` CS; HUONG_DAN Phần AQ). Phiên Checksheet sau làm tiếp từ `main`.
  - **d1.36** (số ước lượng cho ngày nghỉ điện nước, schema 1.7.0 — cần `migrateSchema`): **đã phát hành THẬT 18/12/2026** (`main` CS; HUONG_DAN Phần AR). Phiên Checksheet sau làm tiếp từ `main`.
  - **d1.37** (nhập bảng chỉ số điện nước, chỉ app — không bắt buộc dán Code.gs, không migrate): **đã phát hành THẬT 19/12/2026** (`main` CS; chỉ app; HUONG_DAN Phần AS). Phiên Checksheet sau làm tiếp từ `main`.
  - **d1.38** (bảng Theo tháng xếp như sổ giấy: Tháng N = số đọc 01 tháng N+1, chỉ app): **đã phát hành THẬT 19/12/2026** (HUONG_DAN Phần AT).
  - **d1.39** (báo cáo điện nước theo năm: biểu đồ 12 tháng, máy chủ + app, không migrate): **đã phát hành THẬT 19/12/2026** (`main` CS; HUONG_DAN Phần AU). Phiên Checksheet sau làm tiếp từ `main`.
  - **d1.30 Điện nước Phiên 6** (cửa đọc `feed.isoEvidence` cho app ISO + rà soát, không migrate): **đã phát hành THẬT 10/12/2026** (`main` CS). Phiên Checksheet sau làm tiếp từ `main`.
  - Ghi chú chi tiết ở skill `checksheet-cs`.
- **M&E:** `main` = 10144d7 (d4.54, 16/12/2026: lịch bảo trì theo ngày KH năm + cửa đọc `feed.maintenance` cho Checksheet) — trước đó đã xong cả 3 phiên M&E (Đơn giản duyệt, In hồ sơ tháng, Nhập bảo dưỡng).
  - M&E **chưa dùng thật**: dữ liệu là dữ liệu thử.
  - Ghi chú chi tiết ở skill `quan-ly-me`.
- **Tệp danh mục** `Danh_muc_hang_muc_kiem_tra_2027.xlsx`:
  - Sheet **Danh mục**, các cột: Mã biểu · Hệ thống · Phần (Kiểm tra / Bảo dưỡng định kỳ) · STT · Hạng mục · Tiêu chuẩn · Phương pháp · Cách kiểm tra · Xử lý khi không đạt · Chu kỳ · **Làm ở** · Lý do gợi ý · Kiểu ghi · Đơn vị · Nhỏ nhất · Lớn nhất · Thay đổi (Sửa / Mới / Bỏ) · Ghi chú của anh.
  - Gợi ý ban đầu: 44 mục Checksheet, 35 mục M&E. **Bản chốt (09/12/2026, Claude dựng lại từ 12 Excel): 43 Checksheet / 36 M&E** — gửi trong phiên 3, giữ để làm phiên `M&E – Nhập bảo dưỡng`.
- **Tệp gốc** (12 Excel biểu, 11 Word KH 2027): không lưu trong repo (repo công khai). Phiên nào cần thì anh gửi lại.
