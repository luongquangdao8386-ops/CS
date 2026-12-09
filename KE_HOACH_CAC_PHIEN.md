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
| 2 ✅ | Checksheet | `Checksheet – Chốt tháng` | **Xong 09/12/2026 (bản d1.22).** Báo cáo → Hồ sơ tháng → **Chốt tháng**: tháng đã chốt không ai ghi, sửa được nữa. Mở khóa phải có PIN Trưởng bộ phận + lý do, app ghi nhật ký; bản in lại ghi "Bản chốt" / "Đã mở khóa" | Cài theo HUONG_DAN **Phần AD** (dán Code.gs + `migrateSchema`) rồi nói "phát hành Checksheet" |
| 3 | M&E | `M&E – Đơn giản duyệt` | Bỏ các bước gửi rồi chờ duyệt. Bảo trì, sửa chữa **làm xong là xong**. Có công tắc **Cần duyệt** (mặc định Tắt) | Muốn giữ bước duyệt nào thì nói khi mở phiên |
| 4 | M&E | `M&E – In hồ sơ tháng` | In một tệp cả tháng gồm phiếu bảo trì, phiếu sửa chữa, kiểm định đã làm, có mục lục và ô ký. Tải về máy và lưu Drive | Không cần gì |
| — | *(anh)* | — | **Chia danh mục**: điền cột **Làm ở** (Checksheet / M&E) trong `Danh_muc_hang_muc_kiem_tra_2027.xlsx` và **chọn cách xếp lịch bảo dưỡng**: theo Word KH 2027 (khuyên dùng) hoặc theo chu kỳ | Tệp danh mục đã chia |
| 5 | Checksheet | `Checksheet – Bảo dưỡng trong biểu` | Thêm các mục bảo dưỡng "Làm ở = Checksheet" vào đúng biểu KB của máy. Ngày đến lịch, phiếu tự hiện phần **Bảo dưỡng hôm nay**; việc quá hạn chuyển sang ngày sau. In được **Kế hoạch – Thực hiện** cả năm | Danh mục đã chia; **11 tệp Word KH 2027** nếu xếp lịch theo Word |
| 6 | M&E | `M&E – Nhập bảo dưỡng` | Chuyển các mục "Làm ở = M&E" thành tệp Excel nhập kế hoạch bảo trì và checklist của M&E, rồi anh nhập vào app | Danh mục đã chia |
| 7 | Checksheet | `Checksheet – Lưu trữ năm` | Đầu năm chuyển dữ liệu cũ sang tệp lưu trữ riêng trên Drive. App chỉ giữ năm nay và năm trước nên luôn nhanh | Làm vào cuối năm 2027 |
| (chờ) | Checksheet | `Checksheet điện nước – Phiên 5` | Ngưỡng thất thoát riêng cho từng đồng hồ tổng, báo Trưởng bộ phận khi vượt | Làm lúc nào cũng được |

Ghi chú:
- Chia xong danh mục sớm thì **bước 5 làm sớm được**. Đây là phần quan trọng nhất: nhân viên biết hôm nay có việc bảo dưỡng nào.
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
- **Checksheet:** bản **d1.20 In hồ sơ tháng** đã phát hành THẬT 09/12/2026 (`main` CS). Bản **d1.22 Chốt tháng** (gồm d1.21) ở nhánh `claude/trusting-johnson-83qpza`, chờ anh cài (Phần AD, có `migrateSchema`) và nói "phát hành Checksheet". Phiên Checksheet sau làm từ `main` khi đã phát hành, chưa thì từ nhánh đó.
  - Ghi chú chi tiết ở skill `checksheet-cs`.
- **M&E:** `main` = 4725882 (d4.48).
  - M&E **chưa dùng thật**: dữ liệu là dữ liệu thử.
  - Ghi chú chi tiết ở skill `quan-ly-me`.
- **Tệp danh mục** `Danh_muc_hang_muc_kiem_tra_2027.xlsx`:
  - Sheet **Danh mục**, các cột: Mã biểu · Hệ thống · Phần (Kiểm tra / Bảo dưỡng định kỳ) · STT · Hạng mục · Tiêu chuẩn · Phương pháp · Cách kiểm tra · Xử lý khi không đạt · Chu kỳ · **Làm ở** · Lý do gợi ý · Kiểu ghi · Đơn vị · Nhỏ nhất · Lớn nhất · Thay đổi (Sửa / Mới / Bỏ) · Ghi chú của anh.
  - Gợi ý ban đầu: 44 mục Checksheet, 35 mục M&E.
- **Tệp gốc** (12 Excel biểu, 11 Word KH 2027): không lưu trong repo (repo công khai). Phiên nào cần thì anh gửi lại.
