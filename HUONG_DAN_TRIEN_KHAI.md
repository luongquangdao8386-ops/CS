# Hướng dẫn triển khai Checksheet — bản 1.0.0-d1.67 (tổng hợp 02/01/2027)

Checksheet là app riêng, máy chủ riêng (dự án Apps Script riêng, bảng tính riêng), chỉ **đọc** danh sách thiết bị và khu vực từ M&E.
Máy chủ cài tự động từ GitHub khi phát hành (Phần BJ); app chạy trên GitHub Pages.

**Chỉ cần đọc từ đây tới hết mục *Khôi phục từ bản sao lưu*.** Các phần A, B, C… phía sau là hướng dẫn và lịch sử của từng bản, mở ra khi cần tra; phần **Cài** trong các bản cũ hơn d1.54 (dán Code.gs) không phải làm nữa.

> Lịch sử: d1.1 THỬ chạy và phát hành THẬT 28/10/2026 · d1.2 bộ mẫu theo biểu ISO · d1.3 bộ mẫu hằng ngày · d1.4 số tiêu chuẩn đề xuất · d1.5 xóa hẳn mẫu · d1.6 rà soát · d1.7–d1.10 điện nước Phiên 1–4 · d1.11 biểu KB · d1.12–d1.19 PDF gọn, bỏ xác nhận ngày · d1.20 Hồ sơ tháng · d1.22 Chốt tháng · d1.23 Ảnh nền · d1.24 Tăng tốc · d1.25 Bảo dưỡng trong biểu · d1.26 Lưu phiếu nhanh · d1.27 Thất thoát điện nước · d1.28–d1.29 Lưu trữ năm · d1.30 nối app ISO + rà soát cuối · d1.31 sửa "Lỗi trên máy" khi quét máy tiếp ngay sau khi lưu · d1.32 đọc lịch bảo dưỡng M&E · d1.33 nhắc chuẩn bị năm mới, tháng đã chốt giữ nguyên bản đã ký · d1.36–d1.38 số ước lượng ngày nghỉ, nhập bảng chỉ số · d1.39–d1.40 báo cáo điện nước năm · d1.41–d1.45 việc M&E trong biểu, biểu mẫu trống, mã biểu tự động · d1.46–d1.54 rà soát lỗi toàn app, 9 phiên (tổng kết ở `LO_TRINH_RA_SOAT.md`). · d1.55 video nền đăng nhập · d1.56 tem đồng hồ bỏ mã và khu vực · d1.57 bấm lần nữa để bỏ tích, rời phiếu chưa Lưu là bỏ

## Tổng hợp — đọc trước (cập nhật d1.67)

**Từ 05/12/2026 chỉ dùng THẬT** (`CS_MayChu_THAT`, trang `…github.io/CS/`). Các phần nói về THỬ (`CS_MayChu_THU`, `/CS-thu/`, Dữ liệu mẫu) giữ lại để tham khảo, không làm nữa.

### App gồm những gì — phần nào trong tài liệu này
| Việc | Ở đâu trong app | Phần |
| --- | --- | --- |
| Dựng máy chủ, đăng nhập lần đầu, nối M&E lấy thiết bị/khu vực | Tài khoản → Quản trị → Kết nối M&E | A–D, I |
| Người dùng, cấp 1–4, khu vực phụ trách, giờ ca, logo báo cáo | Tài khoản → Quản trị | F, BS |
| Mẫu checksheet, thư viện hạng mục, tiêu chuẩn riêng từng máy, xóa hẳn mẫu | Mẫu checksheet | F, J, K, L, M |
| 12 biểu KB-01…12, ký hiệu ✓✗△○●B, lịch ngày nghỉ | Mẫu → Tạo bộ biểu; Quản trị → Lịch ngày nghỉ | S |
| Bảo dưỡng trong biểu (lịch theo Word KH 2027), Kế hoạch – Thực hiện năm | Phiếu kiểm (phần Bảo dưỡng hôm nay); Báo cáo → Kế hoạch – Thực hiện | AG |
| Việc bảo dưỡng làm ở M&E: xem trên phiếu, ở Kiểm tra hôm nay và trong Kế hoạch – Thực hiện (chỉ đọc) | Phiếu kiểm (khung Bảo dưỡng ở M&E); Báo cáo → Kế hoạch – Thực hiện | AN |
| Tệp PDF lưu hồ sơ / ISO: kế hoạch năm một tờ cho cả hệ máy, hồ sơ thực hiện từng máy | Báo cáo → Kế hoạch – Thực hiện → *Tải tệp lưu hồ sơ* | BO |
| Kiểm tra hằng ngày, lưu khi mất mạng, gửi gộp | Kiểm tra hôm nay, Quét | N, AC, AF, AH, AJ, BN, BR, BS |
| Phiếu kiểm: ô nhập số lên đầu, mục tích ✓ theo sau | Kiểm tra hôm nay, Quét | BW |
| Phiếu kiểm: tích Máy dừng (B) thì ô số khóa lại, không báo thiếu | Kiểm tra hôm nay, Quét | BX |
| Bật/tắt bắt buộc quét QR trên máy mới kiểm được phiếu | Tài khoản → Quản trị → Bắt buộc quét QR | BT |
| Máy tính: Enter = nút xác nhận trong mọi hộp hỏi (PIN, xác nhận, lý do) | Mọi màn | BV |
| Chờ xử lý: Không đạt, bỏ sót, xác nhận ngày (bỏ xác nhận), sự kiện đồng hồ, thất thoát | Chờ xử lý | N, AA, Q, AI |
| Điện nước: đồng hồ, chỉ số, tem QR, sự kiện, Excel, báo cáo tháng, thất thoát | Điện nước; Báo cáo → Điện nước | O, P, Q, R, AI, AP, BM |
| Điện nước: số ước lượng cho ngày nghỉ, nhập cả bảng, báo cáo năm | Điện nước → Nhập bảng; Báo cáo → Điện nước → Theo năm | AR, AS, AT, AU, AV |
| Báo cáo một máy (PDF/Excel một trang) | Bảng tháng / Báo cáo | T–Z |
| Biểu mẫu trống của từng biểu, mã biểu tự động | Báo cáo → Biểu mẫu trống | AX, AY, BA |
| Hồ sơ tháng (in cả tập, lưu Drive), Chốt tháng (tháng đã chốt giữ nguyên bản đã ký) | Báo cáo → Hồ sơ tháng | AB, AD, AO |
| Nhắc chuẩn bị năm mới (ngày lễ/Tết, lịch bảo dưỡng năm sau) | Chờ xử lý; Trang chủ; Trạng thái hệ thống | AO |
| Ảnh nền đăng nhập/trang chủ; video nền đăng nhập + màn chờ | Quản trị → Ảnh nền | AE, BL |
| Lưu trữ năm (từ 01/01/2028 cho năm 2026) | Quản trị → Lưu trữ năm | AK |
| App ISO đọc ngày có hồ sơ (cả điện nước BM-CĐ-08-01) | — (máy chủ ISO tự hỏi mỗi giờ) | AL |
| Sao lưu, đổi mã kết nối, owner quên PIN | Quản trị → Sao lưu; trình soạn Apps Script | Lưu ý an toàn |
| Khôi phục dữ liệu từ bản sao lưu | Trình soạn Apps Script | Khôi phục từ bản sao lưu |
| Cài máy chủ tự động từ GitHub | — | BJ |

### Cài một bản mới
1. Checksheet → Tài khoản → Quản trị → **Sao lưu → Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. Nhắn Claude **"phát hành Checksheet"**. GitHub tự cài máy chủ rồi hỏi lại số bản; Claude đọc kết quả và báo lại. Không phải dán Code.gs.
3. App đang mở tự lên bản mới; chưa lên thì đóng hẳn app rồi mở lại (máy tính: Ctrl+Shift+R).
4. Quản trị → **Trạng thái hệ thống**: máy chủ đúng số bản mới.
- Bản cần `migrateSchema`: Claude sẽ dặn, làm theo Phần BJ mục *Từ đó về sau*.
- GitHub không cài được thì dán tay: `CS_MayChu_THAT` → Apps Script → **Code.gs** → xóa hết → dán mã ở link raw Claude gửi → **Lưu** → **Triển khai → Quản lý bản triển khai → bút chì → Phiên bản mới → Triển khai** (link `/exec` giữ nguyên).
- Lỗi lạ sau khi cài: xem dòng "Lỗi máy chủ (chi tiết)" trong thông báo, hoặc Tài khoản → **Nhật ký kết nối**, chụp gửi Claude.

### Việc định kỳ
- **Hằng ngày:** Người kiểm quét QR, kiểm theo phiếu (có bảo dưỡng thì làm cùng phiếu); đọc đồng hồ. Trưởng bộ phận xem **Chờ xử lý**.
- **Đầu tháng:** Báo cáo → **Hồ sơ tháng** tháng vừa xong → in, ký, cất bìa → **Chốt tháng**. Chờ xử lý → **Thất thoát**: ghi cách xử lý đồng hồ tổng vượt ngưỡng.
- **Hằng tuần (tự động):** sao lưu Chủ nhật 1 giờ, giữ 8 bản trong `CS_Backups`. Trạng thái hệ thống cảnh báo khi quá 8 ngày chưa sao lưu được.
- **Tháng 11–12:** Chờ xử lý nhắc **Chuẩn bị năm sau** → Lịch ngày nghỉ (lễ/Tết năm sau), Mẫu (lịch bảo dưỡng năm sau) (Phần AO).
- **Đầu năm:** Lưu trữ năm Y−2 (lần đầu: năm 2026, từ 01/01/2028) — in đủ Hồ sơ tháng trước. Năm 2028: sửa lịch bảo dưỡng ở Mẫu hoặc gửi Word KH 2028.
- **ISO đánh giá:** đưa bìa Hồ sơ tháng đã ký; app ISO có ô ✓ cho các biểu in từ Checksheet (Phần AL).

### Kiểm nhanh khi có chuyện
| Hiện tượng | Thường do | Làm |
| --- | --- | --- |
| Nút/màn mới không có, hoặc báo *Không có quyền* với tính năng mới | Máy chủ chưa lên bản mới | So số bản ở Trạng thái hệ thống, chụp gửi Claude |
| Báo *chưa chạy migrateSchema* | Bản có thêm sheet/cột mà chưa chạy `migrateSchema` | Chạy `migrateSchema`, rồi nhắn Claude "đã migrate" |
| Dữ liệu bị xóa hoặc hỏng nhiều, bảng tính mất | Sửa tay hoặc xóa nhầm bảng tính | Mục *Khôi phục từ bản sao lưu* ở dưới |
| Báo *Dữ liệu đã được đặt lại*, bắt đăng nhập lại | Quản trị vừa khôi phục từ bản sao lưu | Đăng nhập lại; phiếu chưa gửi xem ở Tài khoản → Nháp chờ gửi |
| App báo cần cập nhật | Quản trị đặt *Phiên bản app tối thiểu* cao hơn bản đang chạy | App tự lấy bản mới; chưa được thì đóng hẳn rồi mở lại |
| Phiếu nằm mãi "Đã lưu trên máy · chờ gửi" (ngăn *Đã kiểm*) | Mất mạng, hoặc máy chủ từ chối (kỳ đã kiểm ở máy khác) | Tài khoản → Nháp chờ gửi xem lý do; Phần AC |
| Không ghi/sửa được, báo tháng đã chốt | Tháng đã Chốt tháng | Trưởng bộ phận mở khóa có lý do (Phần AD) |
| App ISO thẻ Checksheet báo "App kia từ chối" | Máy chủ Checksheet chưa có d1.30, hoặc mã kết nối khác | Phần AL |
| Kế hoạch – Thực hiện báo *máy chủ M&E chưa có cửa đọc lịch* | M&E chưa dán Code.gs d4.54 / chưa Phiên bản mới | Phần AN |
| Lịch ngày nghỉ / lịch bảo dưỡng không bấm được ngày một tháng, nhãn *Đã chốt* | Tháng đó đã Chốt tháng | Mở khóa, sửa, in lại, chốt lại (Phần AD, AO) |
| In lại tháng đã chốt khác tờ đã ký | Tháng chốt trước d1.33 (chưa có bản chụp) | Phần AO — Lưu ý |

## Lưu ý an toàn

- **Mã kết nối M&E** giống mật khẩu: chỉ dán ở màn Kết nối M&E. Lộ mã: bên M&E xóa thuộc tính `FEED_KEY_CS` → chạy lại `adminCreateFeedKey` → nhập mã mới bên Checksheet.
- **Mã kết nối cho app ISO** (`FEED_KEY_ISO`, d1.30) cũng giống mật khẩu: chỉ dán ở app ISO. Lộ mã: xóa `FEED_KEY_ISO` → chạy lại `adminCreateFeedKeyIso` → dán mã mới bên ISO (Phần AL).
- Không chia sẻ, không sửa tay hai bảng tính `CS_NghiepVu` / `CS_BaoMat` trong thư mục `CS_HeThong`.
- **Owner quên PIN**: Thuộc tính tập lệnh thêm `OWNER_RESET_TEMP_PIN` = 6 số → chạy **`adminResetOwnerPin`** → đăng nhập bằng PIN tạm và đổi ngay.
- **Sao lưu** tự động hằng tuần (Chủ nhật 1 giờ, giữ 8 bản trong `CS_Backups`); **Quản trị → Sao lưu → Sao lưu ngay** trước khi sửa lớn.
- **Khôi phục**: làm theo mục *Khôi phục từ bản sao lưu* ngay dưới.
- **Bảo trì** (tạm dừng ghi): chạy `adminMaintenanceOn` / `adminMaintenanceOff`.
- **Kiểm tra sức khỏe**: chạy `healthCheck` hoặc Quản trị → **Trạng thái hệ thống** (kết nối M&E, trigger, sao lưu, số ô bảng tính).
- Lượt kiểm giữ trên điện thoại 40 ngày gần nhất; tháng cũ hơn xem ở Bảng tháng/Báo cáo khi có mạng.

## Khôi phục từ bản sao lưu (d1.54)

**Chỉ làm khi dữ liệu trong app bị mất hoặc hỏng nhiều.** Muốn xem lại vài số cũ thì mở thẳng bản sao lưu trong Drive (`CS_HeThong` → `CS_Backups` → thư mục theo ngày), không cần khôi phục. Mất vài dòng thì hỏi Claude trước.

**Trước khi làm, cần biết:**
- App quay về đúng lúc sao lưu. **Mọi thứ ghi sau lúc đó không còn trong app** (sao lưu tự động mỗi tuần một lần, nên có thể mất tới 7 ngày). Bảng tính cũ không bị xóa, vẫn mở ra xem và chép lại được.
- Mọi người phải đăng nhập lại. PIN, người bị khóa, quyền, khu vực phụ trách cũng quay về lúc sao lưu.
- Phiếu chưa gửi trên điện thoại không tự gửi vào dữ liệu đã khôi phục; nằm ở **Nháp chờ gửi → Nháp thế hệ dữ liệu cũ** để xem và nhập lại.
- Ảnh và PDF Hồ sơ tháng trên Drive không nằm trong bản sao lưu. Đừng xóa thư mục `CS_HeThong` và dự án `CS_MayChu_THAT`: khóa mã hóa PIN chỉ có ở đó, mất dự án thì bản sao lưu không đăng nhập được.

**Các bước (máy tính, đúng tài khoản Google giữ `CS_MayChu_THAT`):**
1. Mở `CS_MayChu_THAT` trong Apps Script → ô chọn hàm → **`adminRestoreBackup`** → **Chạy**. Lần này chưa đổi gì, chỉ in danh sách bản sao lưu ở **Nhật ký thực thi**, ví dụ `2026-12-20_0200`.
2. **Cài đặt dự án** (bánh răng) → **Thuộc tính tập lệnh** → thêm `RESTORE_REF` = tên bản muốn lấy → **Lưu**.
3. Quay lại trình soạn → **`adminRestoreBackup`** → **Chạy** lần nữa. Máy chủ tự dừng ghi, chép bản sao lưu ra, đếm lại số dòng, rồi mới đổi sang dùng. Thường vài phút, đừng đóng trang.
4. Nhật ký ghi **Đã khôi phục dữ liệu về bản …** là xong. `RESTORE_REF` tự xóa.
5. Vào app, đăng nhập lại, xem: lượt kiểm mới nhất, **Quản trị → Người dùng** (ai đã nghỉ thì khóa lại), **Trạng thái hệ thống**. Đúng rồi thì bấm **Sao lưu ngay**.

**Nếu báo lỗi:**
- *Chưa khôi phục: dữ liệu đang dùng không đổi*: app vẫn chạy như trước. Chọn bản khác hoặc chụp nhật ký gửi Claude.
- *Đã trỏ sang bản khôi phục nhưng còn bước lỗi*: app đang ở chế độ bảo trì (chỉ xem). Chụp nhật ký gửi Claude, chưa chạy lại.
- Chọn nhầm bản: làm lại từ bước 1 với bản khác. Bảng tính trước khi khôi phục vẫn ở `CS_HeThong`, tên có *(thay …)*.

---

# Hướng dẫn và lịch sử từng bản (tra khi cần)

## Hai môi trường

| | THỬ (làm trước) | THẬT (sau khi nói "phát hành THẬT") |
| --- | --- | --- |
| Dự án Apps Script | `CS_MayChu_THU`, thuộc tính `ENV = THU` | `CS_MayChu_THAT`, `ENV = THAT` |
| Thư mục Drive tự tạo | `CS_HeThong_THU` | `CS_HeThong` |
| Lấy thiết bị từ | M&E THỬ (`ME_MayChu_THU`) | M&E THẬT (`ME_MayChu_THAT`) |
| Trang app | <https://luongquangdao8386-ops.github.io/CS/> — dán link `/exec` THỬ ở màn đăng nhập | `/CS/` cố định link THẬT; trang thử riêng `/CS-thu/` (repo `CS-thu`, như `ME-thu`) |

App THỬ có nhãn vàng **THỬ** trên đầu màn hình; tên trên iPhone là "Checksheet THỬ".

---

## Phần A — Bật trang app (GitHub Pages, làm một lần)

1. Claude đẩy nhánh `main` của repo `CS` (Claude hỏi trước khi đẩy).
2. <https://github.com/luongquangdao8386-ops/CS> → **Settings → General → Default branch** → đổi sang `main` (lúc đầu GitHub lấy nhánh đẩy đầu tiên `claude/checksheet-d1`).
3. **Settings → Pages** → Source: **Deploy from a branch** → Branch: `main`, thư mục `/ (root)` → **Save**.
4. Chờ 2–3 phút → mở <https://luongquangdao8386-ops.github.io/CS/> → thấy màn đăng nhập có biểu tượng bảng kẹp vàng.

## Phần B — Dựng máy chủ THỬ (`CS_MayChu_THU`)

1. <https://script.google.com> → **Dự án mới** → đổi tên thành `CS_MayChu_THU`.
2. **Cài đặt dự án** (bánh răng bên trái):
   - tích **Hiển thị tệp kê khai "appsscript.json" trong trình chỉnh sửa**;
   - **Múi giờ**: `(GMT+07:00) Giờ Đông Dương - Hồ Chí Minh` (hoặc Bangkok);
   - **Thuộc tính tập lệnh → Thêm thuộc tính**: `ENV` = `THU` → **Lưu**.
3. **Trình chỉnh sửa** (`<>`):
   - tệp `appsscript.json` → Ctrl+A → xóa → dán nội dung link raw `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/main/apps-script/appsscript.json`;
   - tệp `Code.gs` → Ctrl+A → xóa → mở link raw `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/main/apps-script/Code.gs` → Ctrl+A → Ctrl+C → dán vào → **Lưu** (Ctrl+S).
   - (Chưa có `main` thì thay `main` trong hai link bằng `claude/checksheet-d1`.)
4. Ô chọn hàm → **`setup`** → **Chạy** → Google hỏi quyền: **Xem lại quyền** → chọn tài khoản → **Nâng cao** → **Đi tới CS_MayChu_THU (không an toàn)** → **Cho phép**.
   Nhật ký thực thi: `Xong setup. ENV=THU. Đã tạo 19 sheet…` và `Đã cài trigger: syncMachinesHourly, runBackgroundJobs, backupData`.
5. **Cài đặt dự án → Thuộc tính tập lệnh** → thêm 3 thuộc tính:
   - `SETUP_OWNER_CODE` = mã nhân viên của anh (vd `NV001`);
   - `SETUP_OWNER_NAME` = tên hiển thị;
   - `SETUP_OWNER_TEMP_PIN` = 6 số tạm (không dùng dãy dễ đoán như 123456, 111111, ngày sinh).
6. Chọn hàm **`adminSetupOwner`** → **Chạy** → nhật ký `Đã tạo owner …`. Ba thuộc tính trên tự xóa.
7. **Triển khai → Tùy chọn triển khai mới** → bánh răng → **Ứng dụng web** → Mô tả `THỬ d1.1` → Thực thi với tư cách **Tôi** → Người có quyền truy cập **Bất kỳ ai** → **Triển khai** → chép **URL ứng dụng web** (đuôi `/exec`).
8. Kiểm tra: cửa sổ ẩn danh → dán link `/exec` thêm `?action=system.health` → thấy `"ok":true`.

## Phần C — Đăng nhập lần đầu (owner, trên máy tính)

1. Mở <https://luongquangdao8386-ops.github.io/CS/> → cuối màn đăng nhập bấm **Địa chỉ máy chủ (/exec)** → dán link `/exec` THỬ → **Lưu**.
2. Nhập mã owner + PIN tạm → app bắt **đổi PIN** → đặt PIN mới 6 số.
3. Vào app thấy nhãn **THỬ**. **Tài khoản → Quản trị → Trạng thái hệ thống** → dòng `app_base_url` → **Sửa** → `https://luongquangdao8386-ops.github.io/CS/` → PIN.
4. Muốn khỏi dán link ở mỗi máy: gửi link `/exec` THỬ cho Claude để cố định trong trang thử (chỉ gửi link `/exec`, không gửi PIN hay mã nào khác).

## Phần D — Nối M&E THỬ (lấy thiết bị, khu vực)

Làm theo **Phần U** trong hướng dẫn của M&E (máy chủ M&E THỬ cần bản `1.0.0-d4.12` — đã có trên `ME-thu/main`):

1. Dự án `ME_MayChu_THU` → dán `Code.gs` từ `https://raw.githubusercontent.com/luongquangdao8386-ops/ME-thu/main/apps-script/Code.gs` → **Lưu** → **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link M&E giữ nguyên).
2. Bên M&E chọn hàm **`adminCreateFeedKey`** → **Chạy** → chép mã kết nối trong nhật ký.
3. Chép link `/exec` của **M&E THỬ**.
4. **Checksheet → Tài khoản → Quản trị → Kết nối M&E** → dán link `/exec` M&E và mã kết nối → **Lưu và lấy danh sách** → PIN → báo số thiết bị vừa lấy.
5. **Thiết bị** (web: menu trái; iPhone: Tài khoản → Công việc → Thiết bị) → thấy danh sách máy của M&E. Từ đây Checksheet tự cập nhật mỗi giờ; sửa thiết bị thì sửa ở M&E.

## Phần E — (Tùy chọn) Dữ liệu mẫu để thử nhanh

Dùng khi muốn thử app trước khi nối M&E. **Làm trước Phần D**, vì khi đã nối M&E, lần cập nhật sau sẽ ngừng các máy mẫu (không có bên M&E).

**Tài khoản → Quản trị → Dữ liệu mẫu → Tạo dữ liệu mẫu** → PIN → tạo 3 khu vực, 5 máy (TB-0007, TB-0008, TB-0012, TB-0031, TB-0102), 3 mẫu (theo ca / ngày / tuần) đã gán máy, 3 tài khoản mẫu `MAU-KT` (Người kiểm), `MAU-C3` (Trưởng bộ phận), `MAU-C1` (Tra cứu) — PIN tạm hiện **một lần**, chép lại ngay.

## Phần F — Thiết lập để dùng

1. **Giờ ca**: Tài khoản → Quản trị → **Giờ ca** (mặc định Ca 1 06:00–14:00, Ca 2 14:00–22:00, Ca 3 22:00–06:00). Ngày làm việc bắt đầu lúc vào Ca 1; ca qua nửa đêm tính vào ngày bắt đầu ca.
2. **Người dùng**: Quản trị → **Người dùng → Thêm người dùng**: mã nhân viên, tên, cấp (**Người kiểm** nhập checksheet · **Trưởng bộ phận** xử lý Không đạt, xác nhận ngày, sửa mẫu · **Tra cứu** chỉ xem · **Quản trị**), **khu vực phụ trách** (bỏ trống = mọi khu vực) → **Lưu** → PIN → PIN tạm hiện một lần, đưa tận tay người đó.
3. **Mẫu checksheet** (web dễ làm hơn): **Mẫu checksheet → Mẫu mới** → tên (một thứ tiếng là đủ, máy chủ tự dịch) → tần suất (mỗi ca / ngày / tuần / tháng) và ca → **Thêm từ thư viện** (tích các hạng mục) → mở từng hạng mục **sửa tiêu chuẩn theo tài liệu của máy** (tiêu chuẩn trong thư viện chỉ là ví dụ) → **Lưu** → **Gán cho máy** (chọn nhiều máy một lần).
4. **Tiêu chuẩn riêng của một máy** (vd máy cũ chạy nóng hơn): **Thiết bị → máy → Tiêu chuẩn riêng**.
5. **Logo công ty trên báo cáo**: Quản trị → **Logo trên báo cáo** → chọn ảnh PNG/JPG → xem mẫu → **Lưu** → PIN. Thay logo: làm lại bước này lúc nào cũng được. Logo chỉ hiện trên báo cáo (PDF, Excel, bản xem trước).
6. **iPhone**: mở link app bằng **Safari** → **Chia sẻ → Thêm vào MH chính** → mở từ biểu tượng → dán link `/exec` (nếu chưa cố định) → đăng nhập.

## Phần G — Thử trên THỬ

1. iPhone, tài khoản Người kiểm: **Hôm nay** hiện đúng ca và các máy phải kiểm theo khu vực; **Quét** tem QR M&E dán trên máy → mở thẳng phiếu của máy đó.
2. Nhập số đo: ô đổi màu ngay khi gõ (xanh Đạt, vàng Cần chú ý, đỏ Không đạt) và báo thấp/cao hơn tiêu chuẩn bao nhiêu; dòng 3 pha tự tính lệch pha; mục Không đạt bắt buộc ghi chú, **Chụp ảnh** được → **Lưu**.
3. Bật **chế độ máy bay** → kiểm một máy → **Lưu** → phiếu hiện "Đã lưu trên máy, chờ gửi" → tắt chế độ máy bay → app tự gửi, báo "Đã lưu máy chủ".
4. Tài khoản Trưởng bộ phận: **Chờ xử lý** → Không đạt → **Đã xử lý** (ghi cách xử lý); **Bỏ sót** → **Ghi lý do** hoặc **Kiểm bù** (trong 7 ngày); **Xác nhận ngày** → PIN → lượt kiểm ngày đó khóa sửa.
5. **Bảng tháng**: iPhone là lịch tô màu theo ngày, chạm ngày xem chi tiết; web là bảng hạng mục × ngày như phiếu giấy, bấm một dòng số đo để xem biểu đồ.
6. **Báo cáo** → chọn máy, tháng → **Tải PDF** (logo đầu trang, bảng từng ca, bất thường, khối ký) và **Tải Excel**.
7. Chụp màn hình chỗ chưa ưng gửi Claude.

## Phần H — Cập nhật máy chủ khi có bản mới

1. Dán `Code.gs` mới (link raw Claude gửi) vào dự án → **Lưu**.
2. Nếu ghi chú bản mới có thêm sheet/cột: chọn hàm **`migrateSchema`** → **Chạy**.
3. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link `/exec` giữ nguyên).
4. App trên GitHub Pages tự cập nhật; máy đang mở app bấm **Tải lại bản mới** nếu được hỏi.

## Phần I — Lên THẬT — đã xong 28/10/2026 (M&E THẬT 1.0.0-d4.12, `CS_MayChu_THAT`, trang `/CS/` dùng THẬT; còn trang thử `/CS-thu/` chờ repo `CS-thu`)

1. M&E THẬT phải có bản `1.0.0-d4.12` (phát hành M&E trước, theo Phần U của M&E).
2. Làm lại **Phần B** với dự án `CS_MayChu_THAT`, `ENV = THAT`; triển khai lấy link `/exec` THẬT.
3. Gửi link `/exec` THẬT cho Claude: Claude cố định link trong `config.js` của repo `CS` và dựng trang thử riêng `CS-thu` (anh tạo repo trống `CS-thu`, public, rồi báo Claude).
4. **Phần C, D, F** trên THẬT (không có Dữ liệu mẫu ở THẬT). Tải lại logo trên THẬT.

## Phần J — Bản 1.0.0-d1.2: bộ mẫu theo biểu ISO cơ điện (BM-CĐ-xx)

Thêm nút **Mẫu checksheet → Tạo bộ mẫu theo biểu ISO**: 23 mẫu soạn sẵn từ 21 biểu kiểm tra định kỳ trong bộ biểu ISO cơ điện
(03-04, 07-01/02/03/04/06/07/10/11, 08-12, 09-10/11/12, 10-02/03/04, 11-03/04/07, 13-01/02; biểu 07-06 và 07-07 mỗi biểu hai mẫu).
Mỗi mẫu mang **mã biểu mẫu** in trên PDF/Excel Bảng tháng (khối thông tin bên phải, tiêu đề từng mẫu, chân trang). Mẫu tự soạn
cũng nhập được mã ở ô **Mã biểu mẫu ISO** trong màn sửa mẫu.

Bản này đổi mã máy chủ, làm lần lượt trên **THỬ** (`CS_MayChu_THU`) rồi **THẬT** (`CS_MayChu_THAT`):

1. **Quản trị → Sao lưu → Sao lưu ngay** (cho chắc).
2. Mở dự án Apps Script → xóa hết `Code.gs` cũ → dán `Code.gs` mới (link raw Claude gửi) → **Lưu**.
3. Chọn hàm **`migrateSchema`** → **Chạy**. Nhật ký phải có: `Thêm: Templates(form_code)`. Chạy lại lần hai báo `Thêm: không có` là đúng.
4. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link `/exec` giữ nguyên).
5. Trên app (Trưởng bộ phận hoặc Quản trị): **Mẫu checksheet → Tạo bộ mẫu theo biểu ISO** → bỏ chọn biểu không dùng → **Tạo các mẫu đã chọn** → nhập PIN.
   Mẫu đã tạo hiện **Đã tạo · MS-xxxx**, bấm lại không tạo trùng (kể cả mẫu đã ngừng dùng).
6. Mở từng mẫu → **Gán cho máy**. Ô tiêu chuẩn để trống "……" trên biểu (theo nhà sản xuất) đang là *Không đặt*:
   đặt ở mẫu (áp cho mọi máy) hoặc **Thiết bị → Tiêu chuẩn riêng** (từng máy).
7. Biểu kiểm theo **khu vực / nhóm** (khu vực kỹ thuật 09-12, bình chữa cháy 10-02, sprinkler – họng nước 10-03, đèn sự cố 10-04,
   kho hóa chất 11-07, kính – nhựa cứng 13-01/02…): Checksheet chỉ gán mẫu cho *thiết bị lấy từ M&E*, nên tạo bên M&E một thiết bị
   đại diện (vd "Khu vực kỹ thuật – Xưởng A", "Bình chữa cháy – Xưởng A") → **Cập nhật từ M&E** → gán mẫu.
8. Kiểm thử: **Báo cáo** → chọn máy đã gán mẫu ISO → **Tải PDF** → thấy *Mã biểu mẫu: BM-CĐ-…* ở góc phải và chân trang.

Nếu bấm *Tạo bộ mẫu* mà app báo **Máy chủ chưa chạy migrateSchema** → làm lại bước 3 rồi bước 4.

## Phần K — Bản 1.0.0-d1.3: bộ mẫu hằng ngày cho 7 loại máy, bỏ mục "nếu có" theo từng máy

Thêm nút **Mẫu checksheet → Tạo bộ mẫu hằng ngày**: 7 mẫu kiểm **mỗi ngày**, làm cùng cách bộ mẫu ISO (mã cố định, chọn để tạo, không tạo trùng):

| Mã | Mẫu | Hạng mục |
| --- | --- | --- |
| HN-01 | Máy phát điện (lúc máy đứng chờ) | 11 |
| HN-02 | Phòng điện | 10 |
| HN-03 | Máy nén khí | 10 |
| HN-04 | Máy sấy lạnh | 6 |
| HN-05 | Máy sấy hấp thụ | 8 |
| HN-06 | Chiller | 12 |
| HN-07 | Hệ bơm chiller (gán cho từng bơm) | 9 |

- Mẫu ISO vẫn giữ. Máy phát: mẫu ngày (đứng chờ) và mẫu ISO 07-06 (chạy thử tuần/tháng) gán cùng một máy được.
  Phòng điện, máy nén khí, chiller: mỗi máy nên gán **một** trong hai (mẫu ngày *hoặc* mẫu ISO theo ca 07-01 / 07-02 / 07-04), tránh ghi hai lần.
- **[Mức]** (dầu nhớt, nước làm mát, dầu máy nén) là ô chọn **Đủ** (Đạt) / **Thấp** (Cần chú ý) / **Dưới min** (Không đạt).
- Tiêu chuẩn "theo nhà sản xuất / cài đặt / thiết kế / định mức" để **Không đặt** (chỉ hiện chữ). Các số đề xuất (nhiên liệu ≥ 50 %,
  phòng điện ≤ 35 °C, điện áp 380 V ± 5 %, cos φ ≥ 0,9, phòng máy nén ≤ 40 °C, điểm sương ≤ 10 °C / ≤ −40 °C…) sửa được ở mẫu
  (áp cho mọi máy) hoặc **Thiết bị → máy → Tiêu chuẩn riêng** (từng máy, đổi được cả đơn vị, vd dòng máy nén chiller theo **%** tải).
- **Lưu ý điện áp**: 380 V ± 5 % = 361–399 V. Tủ tổng lưới 400 V thường đo 400–410 V → sẽ báo Không đạt. Khi đó sửa ở mẫu HN-02
  (hạng mục *Điện áp thanh cái tổng* → Định mức 400) hoặc ở Tiêu chuẩn riêng của từng phòng điện.
- **Mục "(nếu có)"** (nước giải nhiệt và dàn ngưng của chiller; biến tần và tháp giải nhiệt của bơm) không bắt buộc. Máy không có:
  **Thiết bị → máy → Tiêu chuẩn riêng** → tích **Máy này không có** ở mục đó → **Lưu**. Mục đó biến mất khỏi phiếu kiểm, Bảng tháng,
  PDF/Excel của máy đó và không làm phiếu thành "Chưa đủ". Bỏ tích là hiện lại. (Cũng dùng được cho mục "nếu có" của mẫu ISO.)
- Đổi sang kiểm **theo ca** sau này: mở mẫu → **Tần suất: Mỗi ca** → chọn ca → **Lưu** (từ hôm đó bảng tháng tách theo ca).

### Cập nhật máy chủ (không thêm sheet/cột — không cần migrateSchema)

Làm lần lượt trên **THỬ** (`CS_MayChu_THU`) rồi **THẬT** (`CS_MayChu_THAT`):

1. **Quản trị → Sao lưu → Sao lưu ngay**.
2. Mở dự án Apps Script → xóa hết `Code.gs` cũ → dán `Code.gs` mới (link raw Claude gửi) → **Lưu**.
3. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link `/exec` giữ nguyên).
4. Trên app: **Mẫu checksheet → Tạo bộ mẫu hằng ngày** → bỏ chọn mẫu không dùng → **Tạo các mẫu đã chọn** → PIN → mở từng mẫu → **Gán cho máy**.
   App báo **Máy chủ chưa có bộ mẫu này** → máy chủ chưa dán Code.gs mới hoặc chưa tạo Phiên bản mới (làm lại bước 2–3).

### Khai phòng điện và bơm bên M&E để gán mẫu

Checksheet chỉ gán mẫu cho **thiết bị lấy từ M&E**. Phòng điện và từng bơm phải là thiết bị trong M&E:

1. **M&E** → **Thiết bị** → thêm thiết bị mới, mỗi dòng dưới đây là **một thiết bị**:
   - Phòng điện: một thiết bị cho mỗi phòng điện (nếu một phòng có hai tủ tổng từ hai máy biến áp thì mỗi tủ tổng một thiết bị, vì điện áp/dòng đo theo tủ).
     Tên vd `Phòng điện – Xưởng A` / `配电室–A车间`; **khu vực** = khu vực có phòng điện; loại vd *Tủ điện*.
   - Bơm: mỗi bơm một thiết bị, vd `Bơm nước lạnh CHWP-1`, `Bơm nước lạnh CHWP-2`, `Bơm giải nhiệt CWP-1` (khu vực = phòng chiller / phòng bơm);
     ghi model, công suất, dòng định mức trên nhãn động cơ vào thông tin thiết bị để tra khi đặt tiêu chuẩn.
   - Trạng thái **đang dùng** (thiết bị ngừng / thanh lý thì Checksheet tự ẩn).
2. In **tem QR M&E** của thiết bị, dán ở cửa phòng điện / thân bơm → bấm **Quét** trên Checksheet mở thẳng phiếu kiểm.
3. **Checksheet → Thiết bị → Cập nhật từ M&E** (hoặc chờ tối đa 1 giờ) → thiết bị mới hiện trong danh sách.
4. **Mẫu checksheet** → mở **HN-02 Phòng điện** → **Gán cho máy** → chọn các phòng điện. Mở **HN-07 Hệ bơm chiller** → **Gán cho máy** → chọn tất cả bơm một lần.
5. **Thiết bị → từng máy → Tiêu chuẩn riêng**:
   - Phòng điện: *Dòng điện tổng* → **Dùng tiêu chuẩn riêng** → *Không quá* = dòng định mức tủ (A); lệch pha giữ 10 %.
   - Bơm: *Dòng điện động cơ* → *Không quá* = dòng định mức trên nhãn; *Áp suất hút / đẩy* → *Trong khoảng* theo thiết kế.
     Bơm không có biến tần → tích **Máy này không có** ở *Biến tần*; bơm nước lạnh (không cấp tháp) → tích **Máy này không có** ở *Tháp giải nhiệt*.
   - Bơm dự phòng đang đứng: vẫn kiểm mục "Bơm chạy; bơm dự phòng ở AUTO"; số đo bỏ trống và ghi chú "dự phòng" (phiếu hiện *Chưa đủ*).

## Phần L — Bản 1.0.0-d1.4: số tiêu chuẩn đề xuất cho bộ mẫu hằng ngày (vượt là báo đỏ)

Các mục số trước để "theo nhà sản xuất / cài đặt / thiết kế" nay có **số đề xuất** (người dùng duyệt 05/11/2026). Gõ số vượt tiêu chuẩn
thì ô tô **đỏ** (Không đạt, bắt buộc ghi chú, vào Chờ xử lý), vào vùng Cần chú ý thì tô **vàng**. Số nào cũng sửa được ở mẫu hoặc
**Tiêu chuẩn riêng** của từng máy.

| Mẫu | Hạng mục | Tiêu chuẩn (vàng = Cần chú ý) |
| --- | --- | --- |
| HN-01 Máy phát | Điện áp ắc quy | 24 – 28,8 V, vàng ≤ 25 V (máy ắc quy 12 V: đặt riêng 12 – 14,4 V) |
| HN-02 Phòng điện | Nhiệt độ phòng · cos φ | ≤ 35 °C (vàng ≥ 32) · ≥ 0,9 (vàng ≤ 0,92) |
| HN-03 Máy nén khí | Áp suất khí ra · nhiệt độ đầu nén · phòng máy | 6 – 8 bar (vàng ≤ 6,3) · 70 – 100 °C (vàng ≥ 95) · ≤ 40 °C (vàng ≥ 37) |
| HN-04 Máy sấy lạnh | Điểm sương | ≤ 10 °C (vàng ≥ 7) |
| HN-05 Máy sấy hấp thụ | Áp suất tháp làm việc | 6 – 8 bar |
| HN-06 Chiller | Nước lạnh vào · ra | 10 – 13 °C · 6 – 8 °C |
| HN-06 Chiller | Nước giải nhiệt vào · ra | ≤ 32 °C · ≤ 37 °C |
| HN-06 Chiller | Dòng máy nén | ≤ 100 % tải (vàng ≥ 95 %); máy hiện A: đặt riêng đơn vị A |

**Mục phải đặt theo từng máy** (không có số chung): dòng điện tổng phòng điện (định mức tủ), áp suất hút/đẩy môi chất chiller
(theo loại gas), áp suất hút/đẩy và dòng động cơ của bơm. Màn kiểm hiện chữ cam **Chưa đặt tiêu chuẩn**, thẻ mẫu ở màn máy hiện
**"N mục chưa đặt tiêu chuẩn"** cho tới khi Trưởng bộ phận đặt ở **Thiết bị → máy → Tiêu chuẩn riêng** (tích *Dùng tiêu chuẩn riêng* →
chọn kiểu → nhập số → Lưu). Gas thường gặp, áp suất đồng hồ (bar): R134a hút 1,8 – 3,5 · đẩy 6 – 13; R410A hút 6,5 – 9,5 · đẩy 20 – 34;
R22/R407C hút 3,8 – 5,5 · đẩy 12 – 19 — đối chiếu tài liệu chiller trước khi đặt. Số giờ chạy là số cộng dồn nên chỉ ghi.

Sửa thêm: tiêu chuẩn riêng của máy là **trọn bộ** — ô Cần chú ý để trống ở máy thì máy đó không có ngưỡng Cần chú ý (trước đây lấy
ngưỡng của mẫu dù ô để trống). Trong ô sửa hạng mục của mẫu có thêm tích **Mỗi máy phải đặt số (theo nhãn máy)** (khi Kiểu tiêu chuẩn
là *Chỉ ghi số*).

### Cập nhật (không cần migrateSchema)

1. **THẬT** (`CS_MayChu_THAT`) rồi **THỬ** (`CS_MayChu_THU`): **Sao lưu ngay** → dán `Code.gs` mới → **Lưu** → **Triển khai → Quản lý các bản
   triển khai** → bút chì → **Phiên bản mới** → **Triển khai**.
2. App: **Tải lại bản mới** → **Mẫu checksheet → Tạo bộ mẫu hằng ngày**. Mẫu đã tạo ở bản d1.3 hiện **"N mục có số đề xuất mới"** →
   bấm **Cập nhật tiêu chuẩn đề xuất (… mẫu)** → PIN. Chỉ điền mục còn *Không đặt* và ngưỡng Cần chú ý còn trống — số anh/chị đã sửa giữ
   nguyên; mẫu lên phiên bản mới, máy đã gán và tiêu chuẩn riêng giữ nguyên; lượt kiểm cũ giữ tiêu chuẩn lúc kiểm.
3. **Thiết bị** → từng phòng điện, chiller, bơm có chữ cam *N mục chưa đặt tiêu chuẩn* → **Tiêu chuẩn riêng** → đặt số.

## Phần M — Bản 1.0.0-d1.5: Xóa hẳn mẫu

Màn **Mẫu checksheet** có nút đỏ **Xóa hẳn mẫu…** (chọn một hoặc nhiều mẫu) và trong từng mẫu có nút **Xóa hẳn mẫu**.
App hỏi máy chủ đếm trước những gì sẽ bị xóa rồi mới cho xác nhận:

| Mẫu | Ai xóa được | Xác nhận | Bị xóa theo |
| --- | --- | --- | --- |
| Chưa có lượt kiểm, bất thường, lý do bỏ sót | Trưởng bộ phận, Quản trị | PIN | Mẫu, mọi phiên bản hạng mục, phần gán máy |
| Đã có lượt kiểm | Chỉ chủ hệ thống (owner) | Gõ chữ **XÓA** + PIN | Như trên + lượt kiểm, bất thường, lý do bỏ sót, ảnh (tệp ảnh trên Drive vào thùng rác, lấy lại được 30 ngày) |

- Hộp xác nhận ghi rõ số lượt kiểm / bất thường (còn mở bao nhiêu) / lý do bỏ sót / ảnh và ngày đầu – ngày cuối của dữ liệu, lần sao lưu gần
  nhất, nút **Mở Sao lưu**. Nên **Sao lưu ngay**, đợi báo *Đã kiểm chứng* rồi mới xóa (bản sao lưu không chứa ảnh).
- Có người vừa kiểm thêm sau lúc xem → máy chủ từ chối, app cho xem lại số mới.
- Chỉ xóa đúng các mẫu đã chọn; mẫu khác, lượt kiểm của mẫu khác không đổi. **Mã MS đã xóa không cấp lại** (mẫu mới lấy số tiếp theo).
  Bộ mẫu soạn sẵn (ISO, hằng ngày) đã xóa thì tạo lại được, mang mã MS mới.
- Điện thoại đang mở app: lần đồng bộ tới (mở lại app, quay lại tab, bấm Đồng bộ ngay) tự tải lại dữ liệu và bỏ mẫu đã xóa —
  **không phải đăng nhập lại**, cả máy chưa tải bản app mới. Phiếu đang chờ gửi của mẫu đã xóa sẽ bị từ chối (*Máy chưa được gán mẫu này*) →
  xóa nháp đó ở **Nháp chờ gửi**.
- Nhật ký (Quản trị → Nhật ký, nhóm Mẫu checksheet) ghi `template.purge` kèm mã, tên và số dòng đã xóa của từng mẫu.

### Cập nhật (không cần migrateSchema)

1. **THẬT** (`CS_MayChu_THAT`) rồi **THỬ** (`CS_MayChu_THU`): **Sao lưu ngay** → dán `Code.gs` mới → **Lưu** → **Triển khai → Quản lý các bản
   triển khai** → bút chì → **Phiên bản mới** → **Triển khai**.
2. Nói "phát hành Checksheet" để đẩy app lên `main` → mở app → **Tải lại bản mới**.
3. Xóa 9 mẫu hằng ngày chạy thử MS-0001 → MS-0009: đăng nhập owner → **Mẫu checksheet → Xóa hẳn mẫu…** → tích MS-0001 … MS-0009 →
   **Tiếp** → xem số đếm → gõ **XÓA** → **Xóa hẳn 9 mẫu** → PIN.

## Phần N — Bản 1.0.0-d1.6: rà soát lỗi (lưu nhanh khi dữ liệu nhiều, bỏ sót đúng hơn)

Không thêm màn mới; sửa các lỗi tìm được khi rà soát cả app:

| Lỗi | Trước | Sau |
| --- | --- | --- |
| Lưu phiếu chậm dần | Mỗi lần lưu, máy chủ đọc lại **từng lượt kiểm cũ** của máy đó (mẫu theo ca: thêm ~1 000 lần đọc mỗi năm) — vài tháng là lưu mất hàng chục giây, người khác bị *Máy chủ đang bận* | Chỉ đọc đúng lượt cùng kỳ; không tăng theo số lượt cũ. Lý do bỏ sót cũng vậy |
| Đồng bộ, Bảng tháng, PDF chậm dần | Mỗi lần đồng bộ đọc **cả bảng lượt kiểm** (khoảng 200 lượt là bộ nhớ đệm hết tác dụng); Bảng tháng/PDF tháng cũ đọc mọi lượt của máy | Chỉ đọc lượt mới đổi / lượt trong 40 ngày / lượt của đúng tháng |
| Nhật ký chậm | *Nhật ký của tôi* đọc từng dòng nhật ký; Quản trị → Nhật ký đọc cả bảng | Chỉ đọc các dòng gần nhất |
| Bỏ sót sai khi **ngừng mẫu** hoặc **máy ngừng sử dụng** (M&E) | Bảng tháng và PDF tô "–" mọi ngày sau khi ngừng | Không tính bỏ sót (như Chờ xử lý và lịch tuần) |
| Bỏ sót sai khi **gán lại** máy đã ngừng gán, **dùng lại** mẫu đã ngừng | Những ngày đã ngừng thành "bỏ sót" (Chờ xử lý bắt ghi lý do, PDF tô "–") | Tính kỳ từ ngày gán lại / dùng lại. Đổi lại: kỳ bỏ sót *trước lúc ngừng* trong tháng đó không còn tô "–" |
| Bớt ca trong **Giờ ca** (vd 3 ca → 2 kíp 12 giờ) | Mẫu "ca 1, 2, 3" vẫn còn ca 3 ma: mỗi ngày báo bỏ sót ca 3, Bảng tháng/PDF có bảng ca 3 trống | Ca không còn trong Giờ ca thì không tính; lượt kiểm cũ của ca đó vẫn hiện |
| Số ngày **ghi bù** | App luôn cho 7 ngày dù Cấu hình `check_backdate_days` khác → phiếu bị từ chối hoặc không ghi bù được | App theo đúng Cấu hình |
| **Đổi kỳ** | Chọn được kỳ chưa bắt đầu (vd ca 3 lúc đang ca 1) và lưu trước | Kỳ chưa bắt đầu chỉ xem (cho sớm tối đa 15 phút); máy chủ cũng từ chối (điện thoại chỉnh giờ sai) |
| Tạo cả bộ mẫu, gán nhiều máy, xác nhận ngày | App chỉ chờ 30 giây → có thể báo lỗi mạng trong khi máy chủ vẫn đang ghi | Chờ như các thao tác dài (55 giây) |
| Phiếu rất nhiều ghi chú dài (vượt 50 000 ký tự một ô Sheet) | *Lỗi máy chủ* | Báo *Phiếu quá dài: rút gọn bớt các ghi chú* |
| `runs_sync_days` < 31 | Đầu tháng hiện "bỏ sót" sai vì máy không còn lượt kiểm cũ | Hỏi máy chủ; ngày xem lại bỏ sót không vượt số ngày giữ trên máy |
| **Khu vực phụ trách** chỉ do app ẩn đi | Quét tem máy khu vực khác vẫn mở và kiểm được; điện thoại tải về dữ liệu mọi khu vực | Máy chủ chặn: lượt kiểm, ảnh, xử lý Không đạt, lý do bỏ sót, gán mẫu, Bảng tháng, PDF của máy ngoài khu vực (*Máy này không thuộc khu vực bạn phụ trách*). Điện thoại chỉ nhận máy, lượt kiểm… của khu vực mình |
| Mục **không bắt buộc** (giờ có tải, hóa chất châm, màu tem…, nhiều trong bộ mẫu ISO) để trống | Phiếu thành "Kiểm dở 9/10", máy nằm mãi ở *Chưa kiểm* | Đủ mục bắt buộc là **Xong**; mục không bắt buộc có nhãn *Không bắt buộc*. Lượt đã lưu trước bản này được máy chủ tự tính lại một lần (trong vòng 3 giờ sau khi cập nhật; chạy ngay: hàm `adminRecomputeRunStatus`) |
| Ô **Nhắc chụp ảnh khi Không đạt** (Sửa mẫu) | Không có tác dụng | Mục đó Không đạt mà chưa có ảnh → màn kiểm nhắc chụp (không chặn lưu) |
| Nháp **thế hệ dữ liệu cũ** | Báo "Tự xóa sau N ngày" nhưng không xóa | Tự xóa khi quá 30 ngày |
| Bảng phiên đăng nhập, nhật ký đăng nhập, thao tác tăng mãi | Không bao giờ dọn | Tự dọn mỗi ngày (trong trigger `runBackgroundJobs`): phiên hết hạn/thu hồi quá 30 ngày, nhật ký đăng nhập quá `auth_attempts_retention_days` (90 ngày), thao tác đã ghi xong quá 90 ngày. **Nhật ký thao tác (AuditLogs) giữ nguyên** |

**Lưu ý về khu vực:** người được gán khu vực (Tài khoản → Quản trị → Người dùng → *Khu vực phụ trách*) từ bản này **không kiểm được máy
khu vực khác, kể cả khi quét tem**. Ai đi kiểm thay ở khu vực khác thì thêm khu vực đó cho họ, hoặc để trống (= mọi khu vực).
Người không gán khu vực (owner, quản trị) không đổi gì. Khi M&E chuyển máy sang khu vực khác, điện thoại tự tải lại dữ liệu một lần.

### Cập nhật (không cần migrateSchema)

1. **THẬT** (`CS_MayChu_THAT`) rồi **THỬ** (`CS_MayChu_THU`): **Sao lưu ngay** → dán `Code.gs` mới → **Lưu** → **Triển khai → Quản lý các bản
   triển khai** → bút chì → **Phiên bản mới** → **Triển khai**.
2. Nói "phát hành Checksheet" để đẩy app lên `main` → mở app → **Tải lại bản mới**.
3. Không phải làm gì thêm. Máy đang gán từ trước giữ nguyên ngày bắt đầu; chỉ lần gán lại / dùng lại mẫu sau bản này mới đặt lại ngày bắt đầu.
   Việc dọn dữ liệu cũ tự chạy ở lần `runBackgroundJobs` kế tiếp (trong vòng 3 giờ); muốn chạy ngay: chọn hàm **`adminCleanupNow`** → **Chạy**
   (nhật ký in số dòng đã xóa mỗi bảng).
4. Kiểm lại **Khu vực phụ trách** của từng người (xem lưu ý trên).

## Phần O — Bản 1.0.0-d1.7: Điện nước Phiên 1 — máy chủ đồng hồ và chỉ số (app chưa có màn điện nước)

Điện nước **chuyển hẳn từ M&E sang Checksheet** (M&E đã gỡ ở d4.48; dữ liệu cũ bên M&E là dữ liệu thử đã xóa, Checksheet bắt đầu
trống). Làm theo 6 phiên; bản này là **Phiên 1: máy chủ**. App **chưa có màn điện nước** (Phiên 2) nên người dùng chưa thấy gì mới;
kiểm tra hằng ngày chạy như cũ.

**Đã chốt 04/12/2026** (mặc định lấy từ M&E cũ):

| Câu hỏi | Chốt |
| --- | --- |
| Đọc đồng hồ mấy lần | **Mỗi ngày** (mỗi đồng hồ chỉnh riêng được: mỗi ca / ngày / tuần / tháng) |
| Giờ chốt kỳ | 00:00 giờ Việt Nam; số chốt = lần đọc hợp lệ **đầu tiên** trong 24 giờ sau mốc |
| Ảnh đồng hồ | **Tùy chọn** |
| Tính tiền (biểu giá) | **Không** — chỉ số lượng kWh / m³ |
| Ngưỡng thất thoát tổng – nhánh | Điện 3 %, nước 5 % (Phiên 5) |
| Mã biểu ISO trên báo cáo | BM-CĐ-08-01 (Phiên 4) |

Máy chủ bản này có:

- **3 sheet mới** (thêm bằng `migrateSchema`): `Meters` (đồng hồ), `MeterSegments` (giai đoạn), `MeterReadings` (chỉ số).
- **Đồng hồ** là danh mục riêng của Checksheet: mã `DH-0001…` (hoặc tự đặt, vd `NT-01`), loại điện (kWh) / nước (m³) — không đổi
  sau khi thêm, **khu vực** (lấy từ M&E như máy), **đồng hồ tổng** (cùng loại, không vòng), **hệ số nhân** (biến dòng), tần suất đọc,
  vị trí, số serial, mã tem QR (in tem ở Phiên 2). Ngừng đồng hồ phải ghi lý do, lịch sử giữ nguyên.
- **Chỉ số lũy kế** ghi đúng **giờ đọc thực tế**; ghi được khi **mất mạng** (gửi sau); ảnh đồng hồ tùy chọn. Lần đọc đầu tiên là
  **mốc gốc**. Số nhỏ hơn lần trước → **Cần xem lại** (vẫn lưu, không chặn, không dùng để tính). Trùng lúc đọc, giờ ở tương lai bị chặn.
- **Sửa / hủy chỉ số** luôn bắt lý do, ghi nhật ký trước–sau.
- **Chốt kỳ (B1)** như M&E: không có số trong 24 giờ sau mốc → *Thiếu số đo* (đầu kỳ / cuối kỳ / cả hai), **không chia đều, không ghi 0**;
  kỳ chưa hết → *Kỳ chưa kết thúc*. **Tiêu thụ ngày D = lần đọc đầu tiên ngày D+1 − lần đọc đầu tiên ngày D** — chép sổ giấy thì nhập
  đúng ngày giờ đọc (số đọc sáng ngày 6 ghi ngày 6, không ghi "ngày 5"), nếu không cả biểu đồ lệch một ngày (bài học M&E d4.39).
  Tổng không cộng đồng hồ tổng với đồng hồ nhánh.
- **Đồng bộ**: điện thoại giữ chỉ số **45 ngày** gần nhất + số mới nhất của mỗi đồng hồ (màn nhập cần số trước khi mất mạng).

**Quyền** (không thêm vai trò mới):

| Cấp | Điện nước |
| --- | --- |
| 1 Tra cứu | Xem đồng hồ, chỉ số, kỳ |
| 2 Người kiểm | Ghi chỉ số đồng hồ **thuộc khu vực phụ trách**; tự sửa/hủy chỉ số của mình trong **24 giờ** |
| 3 Trưởng bộ phận, 4 Quản trị | Thêm/sửa/ngừng đồng hồ, sửa/hủy chỉ số của người khác — trong khu vực phụ trách (không gán khu vực = mọi khu vực) |

Cài đặt mới (`meter_boundary_window_hours` = 24, `reading_self_edit_hours` = 24, `meter_sync_days` = 45) máy chủ dùng mặc định;
**chưa hiện ở màn Cấu hình** tới Phiên 2.

### Cập nhật (CẦN chạy `migrateSchema` — thêm 3 sheet)

Làm **THỬ** (`CS_MayChu_THU`) trước, dùng thử bình thường, rồi **THẬT** (`CS_MayChu_THAT`):

1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay**.
2. Trình soạn Apps Script: dán toàn bộ `Code.gs` mới → **Lưu**.
3. Ô chọn hàm (cạnh nút Chạy) → **`migrateSchema`** → **Chạy**. Nhật ký phải có:
   `migrateSchema xong. Thêm: Meters; MeterSegments; MeterReadings. schema_version=1.1.0`.
4. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link /exec giữ nguyên).
5. App → Tài khoản → Quản trị → **Trạng thái hệ thống**: dòng *Phiên bản schema* = `1.1.0`, **Đạt**.
6. Xong cả hai máy chủ: nói **"phát hành Checksheet"** để đẩy app `1.0.0-d1.7` lên `main` (chỉ thêm chỗ nhận dữ liệu đồng hồ, chưa có
   màn) → mở app → **Tải lại bản mới**.

Quên bước 3: app vẫn chạy bình thường; Trạng thái hệ thống báo *Phiên bản schema 1.0.0* (cảnh báo); thao tác điện nước báo
*Máy chủ chưa chạy migrateSchema* — chạy bước 3 là xong (chạy lại nhiều lần không sao).

## Phần P — Bản 1.0.0-d1.8: Điện nước Phiên 2 — màn đồng hồ, ghi chỉ số, tem QR đồng hồ

App có **màn Điện nước** (menu trái trên máy tính; ô **Điện nước** ở Trang chủ; Tài khoản → Công việc):

- **Danh sách đồng hồ** theo khu vực phụ trách: iPhone dạng thẻ (mỗi thẻ có nút **Ghi chỉ số**), máy tính dạng bảng. Tìm theo mã,
  tên, serial, vị trí; lọc Điện / Nước, khu vực, Đang dùng / Cần đọc / Ngừng dùng.
- **Trạng thái đọc** mỗi đồng hồ theo tần suất của nó: *Cần đọc* (mốc 00:00 đầu ngày / Thứ Hai / ngày 1 đã tới, chưa có số trong 24 giờ
  sau mốc), *Đã đọc*, *Quá giờ chốt* (quá 24 giờ chưa đọc → kỳ đó sẽ *Thiếu số đo*), *Chưa đọc lần nào*; đọc **mỗi ca** thì mỗi ca một lần.
- **Trang chủ**: ô Điện nước hiện **"N cần đọc"**. **Kiểm tra hôm nay** có mục **Đọc đồng hồ** (đếm chung vào *Chưa kiểm* / *Đã kiểm*).
- **Ghi chỉ số** (iPhone): bàn phím số, hiện **chỉ số trước** và **tiêu thụ tạm** ngay khi gõ (đã nhân hệ số); số nhỏ hơn lần trước thì
  cảnh báo (vẫn lưu được, ở trạng thái *Cần xem lại*); ngày giờ đọc mặc định lúc bấm Lưu (chép sổ giấy thì sửa đúng ngày giờ đọc);
  ảnh tùy chọn (tối đa 3); ghi chú. **Mất mạng vẫn lưu**, có mạng tự gửi (xem ở *Nháp chờ gửi*). Lưu xong quay về màn trước.
- **Trang đồng hồ**: lần đọc gần nhất, chỉ số trước, tiêu thụ giữa hai lần đọc; **các ngày / tuần / tháng gần đây** (chốt kỳ B1, cần mạng);
  **lịch sử chỉ số** (xem thêm số cũ), ảnh; **sửa / hủy / dùng lại chỉ số** (cần mạng, bắt lý do): người đọc tự sửa trong 24 giờ,
  Trưởng bộ phận / Quản trị sửa mọi chỉ số trong khu vực mình.
- **Thêm / sửa đồng hồ** (Trưởng bộ phận, Quản trị; cần mạng): loại điện / nước (không đổi sau khi thêm), tên (một thứ tiếng, máy chủ dịch),
  mã (để trống → `DH-0001…`), khu vực, đồng hồ tổng (cùng loại), tần suất đọc, hệ số nhân (khóa khi đã có chỉ số), serial, vị trí,
  ghi chú, **chỉ số ban đầu** (tùy chọn — bỏ trống thì lần đọc đầu là mốc gốc). Ngừng dùng / Dùng lại có lý do.
- **Tem QR đồng hồ** in từ Checksheet (A4: nhỏ 70 × 37 mm 24 tem, lớn 105 × 74 mm 8 tem; QR + mã + loại + tên Việt/Trung + khu vực):
  trang đồng hồ → **Tem QR** → **In tem**, hoặc danh sách → **In tem QR (N)** cho cả danh sách đang lọc. Quét tem (nút Quét trong app
  hoặc Camera iPhone) **mở thẳng màn Ghi chỉ số**; nhập tay mã đồng hồ (vd `DH-0001`) ở màn Quét cũng được. In tem từ trang THẬT `/CS/`.
- **Cấu hình** (Quản trị → Cấu hình) hiện 3 cài đặt điện nước: cửa sổ chốt kỳ (giờ, mặc định 24), giờ người đọc tự sửa chỉ số (24),
  số ngày chỉ số giữ trên điện thoại (45).
- **Nhật ký thao tác** có nhóm *Đồng hồ* và *Chỉ số đồng hồ*.

### Cập nhật (chỉ máy chủ THẬT; KHÔNG cần `migrateSchema` — THẬT đã ở d1.7)

Từ 05/12/2026 chỉ dùng **THẬT** (`CS_MayChu_THAT`, trang `/CS/`); máy chủ THỬ và trang `/CS-thu/` không cập nhật nữa.

1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay** (đợi báo *Đã kiểm chứng*).
2. Trình soạn Apps Script của `CS_MayChu_THAT`: dán toàn bộ `Code.gs` mới → **Lưu**.
3. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link /exec giữ nguyên).
4. App → Tài khoản → Quản trị → **Trạng thái hệ thống**: phiên bản máy chủ `1.0.0-d1.8`, schema `1.1.0`.
5. Nói **"phát hành Checksheet"** để đẩy app `1.0.0-d1.8` lên `main` → mở app → **Tải lại bản mới**.

Không có máy chủ thử nên **đừng thêm đồng hồ / chỉ số thử**: đồng hồ đã thêm chỉ *Ngừng dùng* được (không xóa), chỉ số chỉ *Hủy*
được (vẫn còn trong lịch sử, gạch ngang). Thêm luôn đồng hồ thật.

### Bắt đầu dùng điện nước

1. Trưởng bộ phận / Quản trị: **Điện nước → Thêm đồng hồ** cho từng đồng hồ (nhập chỉ số đang hiện trên đồng hồ làm chỉ số ban đầu).
2. Danh sách → **In tem QR (N)** → In (Safari hoặc máy tính; app trên Màn hình chính iPhone không in trực tiếp) → dán tem lên đồng hồ.
3. Người kiểm đi đọc: quét tem → gõ số → **Lưu chỉ số**. Ô Trang chủ hết "cần đọc" là đã đọc đủ mốc hôm nay.
4. Chép sổ giấy cũ: ghi đúng **ngày giờ đọc** (số đọc sáng ngày 6 ghi ngày 6). Nhập nhiều số một lúc bằng Excel: xem Phần Q.

## Phần Q — Bản 1.0.0-d1.9: Điện nước Phiên 3 — sự kiện đồng hồ, sửa nhiều chỉ số, Excel

- **Sự kiện đồng hồ** (trang đồng hồ → nút **Thay / đặt lại / đổi hệ số**; Người kiểm trở lên, khu vực mình, cần mạng):
  - *Thay đồng hồ*: số chốt đồng hồ cũ + số mở đồng hồ mới (thường 0), serial mới, hệ số mới (nếu đổi);
  - *Đặt lại đồng hồ*: số ngay trước và ngay sau khi đặt lại;
  - *Đổi hệ số* (đổi biến dòng CT): chỉ số lúc đổi + hệ số mới.
  Gửi xong là **Chờ duyệt**. Trưởng bộ phận / Quản trị khu vực đó duyệt ở **Chờ xử lý → Sự kiện đồng hồ** (Trang chủ báo
  "N sự kiện đồng hồ chờ duyệt") hoặc ngay trên trang đồng hồ → **Duyệt** (nhập PIN) hoặc **Từ chối** (ghi lý do). Người lập **không
  tự duyệt**; riêng Quản trị tự duyệt được nhưng phải ghi lý do (ghi vào nhật ký). Duyệt xong: giai đoạn cũ đóng bằng số chốt, giai đoạn mới
  mở bằng số mở; chỉ số đã ghi sau lúc sự kiện tự chuyển sang giai đoạn mới; tiêu thụ cộng theo từng giai đoạn (mỗi giai đoạn nhân hệ số
  của nó). Trang đồng hồ có bảng **Giai đoạn đồng hồ** và danh sách sự kiện.
- **Sửa nhiều chỉ số** (Trưởng bộ phận, Quản trị; cần mạng, PIN): trang đồng hồ → Lịch sử chỉ số → **Sửa nhiều chỉ số** → tick các số →
  **Dời ngày…** (±1–7 ngày, đặt giờ đọc nếu muốn, xem trước lúc đọc mới) hoặc **Hủy các số đã chọn**; bắt lý do. Có lỗi (trùng ngày,
  đảo thứ tự số…) thì báo đúng dòng và **không đổi gì**. Dùng khi chép sổ giấy lệch một ngày.
- **Excel đồng hồ + chỉ số** (Điện nước → nút **Excel**; Trưởng bộ phận, Quản trị):
  - **Xuất đồng hồ ra Excel** (hoặc **Mẫu trống**): sheet `huong_dan`, `meters` (đồng hồ của khu vực mình), `readings` (trống), `areas`.
  - Sửa / thêm đồng hồ ở sheet `meters` (để trống mã → tự cấp `DH-…`), chép số từ sổ giấy vào sheet `readings`
    (mã đồng hồ, **ngày giờ đọc**, chỉ số). Thứ tự dòng không quan trọng. Sổ chỉ ghi ngày → điền ô **Giờ đọc cho dòng chỉ có ngày** (vd 07:00).
  - **Chọn tệp Excel** → xem trước (thêm / sửa / không đổi / lỗi theo dòng) → **Ghi vào hệ thống** (PIN). Còn lỗi thì không ghi gì.
    Xuất rồi nhập lại nguyên tệp = không đổi gì; nhập lại số đã có = bỏ qua.
  - Số sớm hơn mốc gốc của đồng hồ (sổ cũ nhập sau) → thành **mốc gốc mới** (cả khi ghi tay trên app).
- Đồng hồ đã có chỉ số: đổi hệ số **chỉ** bằng sự kiện *Đổi hệ số* (ô hệ số ở màn Sửa đồng hồ khóa, Excel báo lỗi).

### Cập nhật (chỉ máy chủ THẬT; CẦN chạy `migrateSchema` — thêm sheet `MeterEvents`)

1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay** (đợi báo *Đã kiểm chứng*).
2. Trình soạn Apps Script của `CS_MayChu_THAT`: dán toàn bộ `Code.gs` mới → **Lưu**.
3. Ô chọn hàm (cạnh nút Chạy) → **`migrateSchema`** → **Chạy**. Nhật ký phải có:
   `migrateSchema xong. Thêm: MeterEvents. schema_version=1.2.0`.
4. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link /exec giữ nguyên).
5. App → Tài khoản → Quản trị → **Trạng thái hệ thống**: phiên bản máy chủ `1.0.0-d1.9`, *Phiên bản schema* = `1.2.0`, **Đạt**.
6. Nói **"phát hành Checksheet"** để đẩy app `1.0.0-d1.9` lên `main` → mở app → **Tải lại bản mới**.

Quên bước 3: đồng hồ, ghi chỉ số, sửa nhiều, Excel vẫn chạy; Trạng thái hệ thống cảnh báo *Phiên bản schema 1.1.0*; lập sự kiện đồng hồ
báo *Máy chủ chưa chạy migrateSchema* — chạy bước 3 là xong (chạy lại nhiều lần không sao).

Không có máy chủ thử nên **đừng nhập Excel / lập sự kiện thử** trên đồng hồ thật: sự kiện đã duyệt không hoàn tác; chỉ số nhập nhầm chỉ
*Hủy* được (Sửa nhiều chỉ số → Hủy).

## Phần R — Bản 1.0.0-d1.10: Điện nước Phiên 4 — báo cáo tháng điện nước

- **Mở báo cáo**: menu **Báo cáo** → thẻ **Điện nước** (cạnh thẻ *Thiết bị*); hoặc Điện nước → nút **Báo cáo**; hoặc trang một đồng hồ
  → **Báo cáo** (đồng hồ tổng thì mở thẳng báo cáo lọc đồng hồ đó). Mọi cấp xem được (chỉ đồng hồ khu vực mình); **cần mạng** (máy chủ tính).
- **Bộ lọc**: tháng (‹ ›), loại (*Điện và nước* / Điện / Nước), khu vực (khi phụ trách nhiều khu vực), **đồng hồ tổng** (xem đồng hồ đó +
  các nhánh, thêm *Phân bổ theo nhánh* và *Cân bằng theo ngày*).
- **Mỗi loại một trang A4** (như bản in): logo công ty, tiêu đề Việt · 中文, **mã biểu mẫu BM-CĐ-08-01**, ô tóm tắt (tiêu thụ tháng, trung bình
  ngày, ngày cao nhất, số ngày đủ số, tháng trước, thất thoát), **biểu đồ theo ngày** (điện cam, nước xanh; cột rỗng = thiếu số một phần
  hoặc chưa chốt; dấu tròn = ngày chưa đủ số), **cân bằng tổng – nhánh** (tổng, cộng nhánh, chênh lệch %, ngưỡng, kết luận), **bảng theo
  ngày** kẻ khung từng ô (ít đồng hồ thì hai nửa 1–16 | 17–31), chi tiết từng đồng hồ (số đầu/cuối kỳ, giờ đọc, hệ số, tiêu thụ, trạng thái),
  chú thích, ô ký Người lập / Trưởng bộ phận.
- **Tải PDF**: máy chủ dựng PDF A4 (mỗi loại một trang, kèm ảnh biểu đồ, số báo cáo `BC-YYMM-nnn`) → **Mở / lưu tệp**.
  **Tải Excel**: dựng ngay trên máy, có logo — sheet *Tóm tắt*, *Theo ngày* (chỉ số đầu ngày + tiêu thụ từng đồng hồ), *Đồng hồ*,
  *Cân bằng* (và *Cân bằng ngày* khi lọc một đồng hồ tổng).
- **Cách tính** (như M&E): tiêu thụ ngày D = lần đọc đầu tiên ngày D+1 − lần đọc đầu tiên ngày D; tổng của loại chỉ cộng đồng hồ không có
  đồng hồ tổng trong báo cáo (không cộng trùng nhánh); thiếu số thì để trống/—, **không chia đều, không ghi 0**.
- **Cài đặt mới** (Quản trị → Cấu hình): *Mã biểu mẫu ISO của báo cáo điện nước* (mặc định `BM-CĐ-08-01`), *Ngưỡng chênh lệch đồng hồ
  tổng – nhánh: điện (%)* 3, *… nước (%)* 5 (chung cho mọi đồng hồ tổng; ngưỡng riêng từng đồng hồ + báo ở Chờ xử lý là Phiên 5).
- Logo dùng chung với báo cáo thiết bị (Quản trị → **Logo trên báo cáo**); chưa có logo thì báo cáo vẫn xuất, có dòng nhắc.

### Cập nhật (chỉ máy chủ THẬT; KHÔNG cần `migrateSchema` — không thêm sheet/cột)

1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay** (đợi báo *Đã kiểm chứng*).
2. Trình soạn Apps Script của `CS_MayChu_THAT`: dán toàn bộ `Code.gs` mới → **Lưu**.
3. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link /exec giữ nguyên).
4. App → Tài khoản → Quản trị → **Trạng thái hệ thống**: phiên bản máy chủ `1.0.0-d1.10`, **Đạt**.
5. Nói **"phát hành Checksheet"** để đẩy app `1.0.0-d1.10` lên `main` → mở app → **Tải lại bản mới**.

Chưa dán Code.gs mà app đã lên bản mới: thẻ Điện nước ở Báo cáo báo *Không có quyền* — dán Code.gs (bước 2–3) là xong.
Báo cáo chỉ đọc, không ghi dữ liệu (chỉ cấp số báo cáo khi tải PDF) nên xem thử trên THẬT không sao.

## Phần S — Bản 1.0.0-d1.11: Biểu kiểm tra & bảo dưỡng – Phiên 1 (lịch ngày nghỉ, ký hiệu như biểu, 12 biểu)

Dựng từ 12 biểu Excel năm 2027 (phần **kiểm tra hằng ngày** của 11 thiết bị + **biểu chạy thử hằng tuần máy phát**). Phần **bảo dưỡng
định kỳ theo Kế hoạch năm** (các mã trên lịch Word) là Phiên 2; **PDF/Excel bảng tháng giống biểu giấy** là Phiên 3.

- **Bộ mẫu mới**: Mẫu checksheet → **Tạo bộ biểu kiểm tra & bảo dưỡng** → chọn (mặc định cả 12) → PIN. Mã mẫu `KB-01` … `KB-12`:
  01 máy nén khí · 02 máy sấy hấp thụ · 03 máy sấy lạnh · 04 bình tích khí · 05 chiller · 06 tháp giải nhiệt, bơm nước chiller ·
  07 máy hút ẩm · 08 máy phát (hằng ngày) · **09 máy phát chạy thử hằng tuần (theo tuần, có số đo điện áp, tần số, áp nhớt…)** ·
  10 xử lý khí thải · 11 thang máy · 12 tủ điện hạ thế, tụ bù.
  Tạo xong **chưa gán máy** → mở từng mẫu → **Gán máy**.
- **Một biểu như biểu giấy** — gán đúng như đang dùng biểu giấy: biểu làm cho từng máy (vd mỗi máy nén khí một tờ) → gán mẫu cho
  từng máy, mỗi máy một phiếu (máy đánh số bên **M&E**, mã IN HOA không dấu, vd `MNK-01`, `MNK-02`). Biểu chung cả hệ thống —
  **06 tháp + bơm**, **08 máy phát hằng ngày (MP1, MP2)**, **12 tủ điện tổng + tụ bù + phòng điện** → bên M&E tạo **một thiết bị cho cả
  hệ thống** (vd *Hệ thống tủ điện hạ thế*), dán tem QR ở phòng, gán mẫu một lần → một phiếu cho cả hệ thống. Biểu **09 chạy thử tuần**:
  gán cho từng máy phát (MP1, MP2).
- **Ghi ký hiệu như biểu**: mỗi mục có 6 nút to **✓ Đạt · ✗ Không đạt · △ Đã điều chỉnh, sửa · ○ Đã vệ sinh · ● Đã thay linh kiện ·
  B Máy dừng** (biểu chạy thử máy phát: **MĐ** = đã chạy khi mất điện ≥ 15 phút thay cho B). ✗ bắt ghi chú (giá trị đo / hiện tượng) và
  báo Trưởng bộ phận như Không đạt; △ tính *Cần chú ý*; ○ ● B tính Đạt. Bảng tháng và PDF in đúng ký hiệu trong ô.
- **Điền nhanh**: nút **Tất cả ✓** (điền ✓ cho mục còn trống) và **Máy dừng (B)** (điền B cho mục còn trống) — mục đã chọn không bị đè;
  mục khác chạm để đổi. Số đo vẫn nhập tay.
- **Cách kiểm tra và xử lý khi không đạt** lấy từ trang *HD kiểm tra* của từng biểu: chạm **Cách kiểm** dưới mục để mở. Phần tiếng Trung
  chỉ có chữ phương pháp (目视, 看屏…) ở các biểu mà trang hướng dẫn gốc chỉ viết tiếng Việt — sửa ở Sửa mẫu nếu cần.
  Đã bỏ mật khẩu màn hình máy có trong hướng dẫn gốc của chiller.
- **Lịch ngày nghỉ** (Tài khoản → Quản trị → **Lịch ngày nghỉ**): nghỉ hằng tuần (mặc định **Chủ nhật**) + ngày lễ, nghỉ Tết theo năm.
  Sẵn năm 2027: lễ 01/01, 16/04 (Giỗ Tổ), 30/04, 01/05, 02/09, 03/09, 24/11 và **Tết 01/02 – 14/02**. Chạm ngày trên lịch 12 tháng để
  đánh *Nghỉ lễ* / *Nghỉ Tết* / *Bỏ đánh dấu*, hoặc chọn khoảng ngày → **Đánh cả khoảng**; lưu cần PIN. **Sang năm nhớ đánh lịch năm mới.**
- **Mẫu "Nghỉ theo lịch công ty"** (ô mới ở Sửa mẫu, chỉ mẫu theo ca/ngày; 11 biểu KB đã bật sẵn): ngày nghỉ **không phải kiểm, không báo
  bỏ sót**, Kiểm tra hôm nay ghi *1 phiếu hôm nay nghỉ*, lịch tuần trang chủ có thẻ xám *Nghỉ/Lễ/Tết*, bảng tháng và PDF **ô xám**.
  Máy vẫn chạy ngày nghỉ thì vẫn kiểm và lưu như thường (màn kiểm báo *Hôm nay là ngày nghỉ*). Mẫu cũ không bật ô này vẫn kiểm mọi ngày.
- **Sửa mẫu**: lựa chọn có ô **Ký hiệu** (tối đa 3 ký tự) — mẫu khác cũng dùng được ký hiệu; ô *Cách kiểm* thành ô nhiều dòng (600 ký tự).

### Cập nhật (chỉ máy chủ THẬT; CẦN chạy `migrateSchema` — thêm cột, schema 1.3.0)

1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay** (đợi báo *Đã kiểm chứng*).
2. Trình soạn Apps Script của `CS_MayChu_THAT`: dán toàn bộ `Code.gs` mới → **Lưu**.
3. Ô chọn hàm (cạnh nút Chạy) → **`migrateSchema`** → **Chạy**. Nhật ký phải có:
   `migrateSchema xong. Thêm: Templates(off_days,plan_json); TemplateItems(cycle). schema_version=1.3.0`.
4. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link /exec giữ nguyên).
5. App → Tài khoản → Quản trị → **Trạng thái hệ thống**: phiên bản máy chủ `1.0.0-d1.11`, *Phiên bản schema* = `1.3.0`, **Đạt**;
   bảng cài đặt có *Ngày nghỉ hằng tuần* = `7` và *Ngày lễ, nghỉ Tết* = `21 ngày`.
6. Nói **"phát hành Checksheet"** để đẩy app `1.0.0-d1.11` lên `main` → mở app → **Tải lại bản mới**.
7. Quản trị → **Lịch ngày nghỉ**: soát lại lễ, Tết 2027 của công ty (sửa nếu công ty nghỉ khác) → Lưu.
8. Bên M&E: đánh số từng máy, tạo thiết bị cho các hệ thống dùng biểu chung (mục **Một biểu như biểu giấy** ở trên) → Checksheet
   Thiết bị → **Cập nhật từ M&E**.
9. Mẫu checksheet → **Tạo bộ biểu kiểm tra & bảo dưỡng** → PIN → mở từng mẫu KB → **Gán máy** (máy bên M&E đã có tem QR thì quét là
   ra biểu). Mẫu hằng ngày cũ (HN-xx) của cùng máy: ngừng dùng nếu thay bằng biểu KB, tránh kiểm hai lần.

Quên bước 3: tạo bộ biểu báo *Máy chủ chưa chạy migrateSchema 1.3.0*, ô "Nghỉ theo lịch" báo *Máy chủ chưa chạy migrateSchema*; mẫu và
lượt kiểm khác vẫn chạy — chạy bước 3 là xong (chạy lại nhiều lần không sao).

## Phần T — Bản 1.0.0-d1.12: Phiếu báo cáo máy gọn một trang

Thay đổi (người dùng yêu cầu 07/12/2026): PDF/xem trước/Excel báo cáo một máy (Báo cáo › Thiết bị)
- **Tiêu đề = tên thiết bị** (dòng Việt in hoa, dòng Trung dưới), không còn chữ "Phiếu kiểm tra thiết bị".
- 4 ô tóm tắt to → **một dòng**: Lượt kiểm · Hoàn thành · Không đạt (đỏ khi > 0) · Cần chú ý.
- Gọn để vừa **một trang A4 ngang**: chữ tiêu đề/thông tin nhỏ hơn, bỏ dòng "Người lập" ở đầu (đã có ở khối ký), cột hạng mục rộng hơn và giãn dòng 1, không có bất thường thì chỉ một dòng chữ, khối ký thấp hơn. Mẫu theo ca in cả 3 ca thì vẫn nhiều trang — chọn một ca ở ô Mẫu nếu muốn một trang.

Cài: **Sao lưu ngay** → dán `apps-script/Code.gs` mới vào `CS_MayChu_THAT` → Lưu → Triển khai › Quản lý › sửa › **Phiên bản mới** (không cần `migrateSchema`) → nói "phát hành Checksheet".

## Phần U — Bản 1.0.0-d1.13: Thứ trong tuần dưới số ngày

Thay đổi (người dùng yêu cầu 07/12/2026): bảng tháng của mẫu kiểm theo ngày/ca ghi thêm **thứ viết tắt T2 · T3 · … · T7 · CN** dưới số ngày (Chủ nhật chữ đỏ) — trên PDF báo cáo máy, bản xem trước, Bảng tháng web và Excel (thêm một hàng thứ dưới hàng ngày). Mẫu theo tuần/tháng không đổi.

Cài: **Sao lưu ngay** → dán `apps-script/Code.gs` mới vào `CS_MayChu_THAT` → Lưu → Triển khai › Quản lý › sửa › **Phiên bản mới** (không cần `migrateSchema`) → nói "phát hành Checksheet".

## Phần V — Bản 1.0.0-d1.14: Logo to hơn, hàng Người kiểm ghi tên

Thay đổi (người dùng yêu cầu 07/12/2026), PDF báo cáo một máy:
- **Logo to hơn** (cao khoảng 2,2 cm, trước 1,5 cm), đặt **cùng hàng với tiêu đề** (logo bên trái, tên thiết bị ở giữa) thay vì ở đầu trang — logo to mà phiếu không cao thêm, vẫn vừa một trang. Logo chỉ in ở trang đầu. Bản xem trước và Excel cũng hiện logo to hơn. Báo cáo điện nước giữ như cũ.
- **Hàng Người kiểm ghi tên ngắn** (chữ cuối của tên, như bản xem trước), không còn ghi số 1, 2…; chú thích dưới bảng ghi tên đầy đủ: "dao = NV0001 luong quang dao".

Cài: **Sao lưu ngay** → dán `apps-script/Code.gs` mới vào `CS_MayChu_THAT` → Lưu → Triển khai › Quản lý › sửa › **Phiên bản mới** (không cần `migrateSchema`) → nói "phát hành Checksheet".

## Phần W — Bản 1.0.0-d1.15: Sửa lỗi "Lỗi máy chủ" khi tải PDF báo cáo máy

Bản d1.14 tải PDF báo cáo máy báo *Lỗi máy chủ* trên máy chủ thật (máy giả lập không bị). Sửa: các bước trang trí mới (logo cạnh tiêu đề, dòng tóm tắt tô đậm, giãn dòng ô) chạy riêng từng bước — bước nào Google Docs không nhận thì bỏ qua, phiếu vẫn ra. Từ bản này, khi có *Lỗi máy chủ* app hiện thêm chi tiết lỗi trong ngoặc — chụp ảnh gửi là đủ, không cần mở nhật ký Apps Script.

Cài: **Sao lưu ngay** → dán `apps-script/Code.gs` mới vào `CS_MayChu_THAT` → Lưu → Triển khai › Quản lý › sửa › **Phiên bản mới** (không cần `migrateSchema`) → nói "phát hành Checksheet".

## Phần X — Bản 1.0.0-d1.16: Bảng chữ to hơn, bỏ dòng tên mẫu, vừa một trang

Thay đổi (người dùng yêu cầu 07/12/2026), PDF báo cáo một máy:
- **Bỏ dòng "MS-… · mã biểu · tên mẫu · Mỗi ngày · phiên bản"** trên bảng (chỉ còn khi phiếu có nhiều bảng, vd mẫu theo ca in cả 3 ca: dòng ngắn tên mẫu · ca).
- **Chữ trong bảng to hơn**: hạng mục 7 pt (biểu ngày) / 8 pt (biểu tuần, tháng); **ô kiểm 8 pt / 10 pt chữ đậm**, căn giữa cả ngang lẫn dọc; kẻ khung đậm hơn. Biểu tuần/tháng: cột hạng mục, tiêu chuẩn rộng ra, tên Việt · Trung một dòng.
- **Vẫn một trang**: số biểu, số phiếu, lập lúc chuyển lên ô phải hàng tiêu đề; thiết bị, khu vực, tháng một dòng; bỏ chân trang (thông tin đã có ở đầu phiếu); lề trên/dưới nhỏ hơn. Đã thử biểu 17 hạng mục (chạy thử tuần máy phát) và 13 hạng mục (chiller) đều vừa một trang.
- Bản xem trước trong app: một bảng thì cũng bỏ dòng tên mẫu.

Cài: **Sao lưu ngay** → dán `apps-script/Code.gs` mới vào `CS_MayChu_THAT` → Lưu → Triển khai › Quản lý › sửa › **Phiên bản mới** (không cần `migrateSchema`) → nói "phát hành Checksheet".

## Phần Y — Bản 1.0.0-d1.17: Sửa phiếu bị 2 trang, cột ngày nghỉ xám hết xuống dưới

Lỗi bản d1.16 (người dùng báo 07/12/2026): máy chủ chỉ kịp định dạng vài hàng đầu của bảng (quá 12 giây), các hàng sau giữ chữ to mặc định nên phiếu sang trang 2 và cột Chủ nhật không xám ở các hàng đó. Sửa: mỗi ô định dạng bằng 2 lệnh gộp thay vì khoảng 10 lệnh lẻ, cho thêm giờ (30 giây); hàng **Trưởng BP xác nhận** cũng tô xám ngày nghỉ.

Cài: **Sao lưu ngay** → dán `apps-script/Code.gs` mới vào `CS_MayChu_THAT` → Lưu → Triển khai › Quản lý › sửa › **Phiên bản mới** (không cần `migrateSchema`) → nói "phát hành Checksheet".

## Phần Z — Bản 1.0.0-d1.18: Bảng tự giãn theo số hạng mục

Người dùng chọn 07/12/2026 ("cách 1"): mọi biểu giữ cùng khung (31 cột ngày, logo, tiêu đề, khối ký như nhau), nhưng **cỡ chữ và chiều cao hàng tự chọn theo biểu**: máy chủ ước lượng chiều cao từng hàng theo độ dài tên hạng mục/tiêu chuẩn, chọn cỡ to nhất còn vừa một trang, chia phần trống còn lại thành hàng cao đều nhau, và chia độ rộng cột Hạng mục/Tiêu chuẩn cho ít xuống dòng nhất.
- Biểu ít hạng mục (máy nén khí 10, bình tích khí 8, máy phát 8…): chữ hạng mục 8 pt, ký hiệu ô kiểm 10 pt, hàng cao hơn.
- Biểu dài (chiller 13, tháp giải nhiệt 12): giữ cỡ nhỏ (7/8 pt) để vừa một trang.
- Số đo dài (vd 0,72) trong cột ngày luôn 8 pt để không xuống dòng (cột ngày chỉ ~6 mm).
- Phiếu nhiều bảng (mẫu theo ca in cả 3 ca): cỡ nhỏ, không giãn.
Đã thử bằng mô phỏng trang với cả 12 biểu KB: đều một trang.

Cài: **Sao lưu ngay** → dán `apps-script/Code.gs` mới vào `CS_MayChu_THAT` → Lưu → Triển khai › Quản lý › sửa › **Phiên bản mới** (không cần `migrateSchema`) → nói "phát hành Checksheet".

## Phần AA — Bản 1.0.0-d1.19: Bỏ xác nhận ngày

Lý do (07/12/2026): ngày đã được Trưởng bộ phận **xác nhận** thì mọi lượt kiểm của ngày đó trong khu vực bị khóa — kể cả máy **chưa kiểm** (màn kiểm hiện dòng vàng "Ngày này đã được Trưởng bộ phận xác nhận — không sửa được nữa", không bấm được ô kiểm).
- Trên dòng vàng, người **cấp 3 trở lên** (Trưởng bộ phận, Quản trị) có nút **Bỏ xác nhận ngày** → nhập **lý do** → nhập lại **PIN** (nếu hết hạn) → ngày mở lại cho khu vực của máy, kiểm/sửa được ngay. Người kiểm (cấp 2) thấy dòng nhắc "nhờ Trưởng bộ phận … bấm Bỏ xác nhận ngày".
- Chỉ bỏ được xác nhận khu vực mình phụ trách; xác nhận "tất cả khu vực" (`*`) chỉ người không giới hạn khu vực bỏ được. Lý do ghi vào **Nhật ký** (nhóm Xác nhận ngày).
- Kiểm xong → **Chờ xử lý › Ngày** → **Xác nhận ngày** lại như cũ.
- Khi xác nhận **hôm nay** mà còn máy (mẫu theo ca/ngày) chưa kiểm, hộp xác nhận hiện cảnh báo vàng kèm danh sách máy để khỏi khóa nhầm.

Cài: **Sao lưu ngay** → dán `apps-script/Code.gs` mới vào `CS_MayChu_THAT` → Lưu → Triển khai › Quản lý › sửa › **Phiên bản mới** (không cần `migrateSchema`) → nói "phát hành Checksheet".

## Phần AB — Bản 1.0.0-d1.20: In hồ sơ tháng

Mục đích: ISO kiểm giấy tờ, không kiểm app → mỗi tháng in **một tệp PDF cả tập**, ký ngay, cất bìa hồ sơ.

Ai dùng: **Trưởng bộ phận, Quản trị** (cấp 3–4). Người kiểm vẫn in phiếu từng máy ở thẻ **Thiết bị** như cũ. Người có khu vực phụ trách chỉ in được máy khu vực mình.

Cách in:
1. **Báo cáo → thẻ Hồ sơ tháng**. App tự chọn **tháng vừa xong** (đầu tháng in tháng trước); bấm ‹ › để đổi tháng.
2. Lọc nếu cần: **khu vực**, **biểu** (vd chỉ KB-01). Để trống = tất cả.
3. Tích **Kèm báo cáo điện nước tháng** nếu muốn trang điện nước (BM-CĐ-08-01) ở cuối tập (chỉ hiện khi có đồng hồ). Bản trong tập không có ảnh biểu đồ; cần biểu đồ thì in ở thẻ Điện nước.
4. **Lưu một bản vào Drive** — mặc định bật. Tệp nằm trong thư mục dữ liệu app › `HoSo › năm › tháng`, riêng tư.
5. Mở **N thiết bị · M biểu** để xem trước danh sách máy sẽ in.
6. Bấm **In hồ sơ tháng**. Thanh tiến độ chạy từng máy, mỗi máy vài giây. **Giữ app mở đến khi xong.** Bấm **Hủy** nếu muốn dừng.
7. Xong thì bấm **Mở / lưu tệp** → tệp `HoSo_Checksheet_YYYY-MM.pdf`. Máy tính: tải về. iPhone: bảng Chia sẻ → Lưu vào Tệp.

Trong tệp:
- **Trang đầu — mục lục**: số hồ sơ, tháng, người lập; dòng tổng (đã kiểm / phải kiểm, tỷ lệ, kỳ thiếu, Không đạt chưa xử lý).
- Bảng mục lục, mỗi thiết bị một hàng: biểu, **đã kiểm / phải kiểm**, **kỳ thiếu kiểm** (ngày bỏ sót chưa có lý do, chữ đỏ), **Không đạt chưa xử lý** (chữ đỏ). Ô ký **Xác nhận cả tập hồ sơ**.
- **Mỗi thiết bị một trang** theo khung chung như phiếu một máy: logo, tên máy, mã biểu, "Mục n/N", bảng hạng mục × ngày, **chú giải ký hiệu** (✓ ✗ △ ○ ● B), bất thường và cách xử lý, lý do bỏ sót, khối ký.

**Hồ sơ đã in** (dưới cùng màn): danh sách các lần in đã lưu Drive trong năm (tháng, số, ngày in, người in, phạm vi, kết quả). Bấm **Tải về** để lấy lại tệp.

Chưa có: phần B bảo dưỡng trên biểu (có sau phiên *Bảo dưỡng trong biểu*); khóa tháng sau khi ký (phiên *Chốt tháng*).

Cài: **Sao lưu ngay** → dán `apps-script/Code.gs` mới vào `CS_MayChu_THAT` → Lưu → Triển khai › Quản lý › sửa › **Phiên bản mới** (không cần `migrateSchema`) → nói "phát hành Checksheet". Nếu Google hỏi cấp quyền thì bấm Cho phép (dùng lại quyền Docs/Drive đã có).

## Phần AC — Bản 1.0.0-d1.21: Sửa "Đã lưu trên máy, chờ gửi" không hết

Lỗi (09/12/2026): kiểm một máy trên iPhone, nhưng kỳ đó đã được kiểm từ máy tính (hoặc từ máy khác) → máy chủ **từ chối** bản trên iPhone (không ghi đè lượt đã có). Bản bị từ chối nằm lại trong **Nháp chờ gửi**, và Kiểm tra hôm nay hiện mãi **"Đã lưu trên máy · chờ gửi"** dù máy tính thấy đã kiểm xong.

Nay:
- Kiểm tra hôm nay / Trang chủ **theo lượt trên máy chủ** (Đã kiểm / Không đạt …), kèm dòng đỏ **"Bản trên máy không gửi được — xem Nháp chờ gửi"**. Chưa có lượt máy chủ thì hiện **Gửi lỗi** (đỏ, vẫn tính là chưa kiểm).
- Mở phiếu: hiện **bản máy chủ**, dòng vàng nói rõ bản trên máy bị từ chối + lý do máy chủ + nút **Nháp chờ gửi**.
  - Muốn dùng số mới trên iPhone: sửa (nếu cần) → **Lưu** → bản cũ bị thay, gửi lên bình thường (ảnh chờ gửi theo bản cũ chuyển sang phiếu, gửi lại).
  - Không cần nữa: **Tài khoản → Nháp chờ gửi → thẻ Nháp bị từ chối** → **Xóa nháp** (xác nhận 2 lần). Thẻ này có nút **Mở phiếu** để xem phiếu trước khi xóa.

Biểu **hằng tuần / hằng tháng** (vd Máy phát điện – chạy thử hằng tuần): kiểm một lần là **xong cả kỳ** (tuần Thứ Hai → Chủ nhật, tháng 1 → cuối tháng), nên sáng Thứ Tư chưa kiểm vẫn hiện **Đạt** nếu đã kiểm Thứ Hai. Nay dòng ghi rõ **"kiểm ngày 07/12/2026 (cả kỳ)"** để khỏi nhầm.

Đang bị lỗi trên bản cũ: vào **Tài khoản → Nháp chờ gửi → Nháp bị từ chối** → xem lỗi → **Xóa nháp** bản của máy đó (lượt máy tính đã ghi vẫn giữ nguyên).

Cài: chỉ sửa app — **không cần** dán Code.gs (máy chủ chỉ đổi số phiên bản; dán lúc nào tiện cũng được, không migrate). Nói "phát hành Checksheet" → điện thoại mở lại app 1–2 lần để nhận bản mới (Tài khoản hiện `1.0.0-d1.21`).

## Phần AD — Bản 1.0.0-d1.22: Chốt tháng

In hồ sơ tháng, ký xong thì **khóa tháng**: không ai ghi, sửa được dữ liệu của tháng đó nữa, để số liệu trong app luôn khớp bản giấy đã ký.

**Chốt tháng** (Trưởng bộ phận, Quản trị): Báo cáo → thẻ **Hồ sơ tháng** → chọn tháng → ô **Chốt tháng MM/YYYY**.
- Chỉ chốt được tháng **đã hết**. Người không gán khu vực chốt **cả nhà máy**; Trưởng bộ phận có khu vực chốt **khu vực mình**.
- Vừa in hồ sơ xong, ô hiện *"Đã in hồ sơ BC-… Ký xong thì bấm Chốt tháng"*. Bấm **Chốt tháng** → hộp xác nhận nhắc việc còn dở
  (Không đạt chưa xử lý, kỳ thiếu kiểm chưa ghi lý do) → **PIN**. Dòng chốt ghi người chốt, giờ chốt, số hồ sơ vừa in.
- Nên xử lý Không đạt, ghi lý do bỏ sót, xác nhận ngày **trước** khi in và chốt.

**Tháng đã chốt thì**:
- Màn kiểm của ngày trong tháng đó: dòng vàng *"Tháng … đã chốt — chỉ xem"*, không có nút Lưu. Trưởng bộ phận có nút **Mở Hồ sơ tháng**;
  người kiểm thấy *"Cần sửa thì nhờ Trưởng bộ phận mở khóa tháng"*.
- Bảng tháng có nhãn **Đã chốt**, không còn nút Kiểm bù. Chờ xử lý không còn việc của tháng đó (Không đạt, bỏ sót, xác nhận ngày).
- Máy chủ từ chối mọi ghi vào tháng đó: lượt kiểm (cả bản kiểm lúc mất mạng gửi muộn — nằm ở **Nháp chờ gửi → Nháp bị từ chối**, lý do
  *Tháng … đã chốt*), xử lý Không đạt, lý do bỏ sót, xác nhận / bỏ xác nhận ngày.
- **Điện nước**: chỉ số tính tiêu thụ theo cả các số sau nó, nên chỉ số **lúc đọc trong tháng đã chốt hoặc trước đó** không ghi, sửa,
  dời, hủy được; sự kiện đồng hồ lúc đó không lập / duyệt được; nhập Excel báo lỗi đúng dòng. Chỉ số tháng sau vẫn ghi bình thường
  (màn ghi chỉ số chặn ngay, kể cả khi mất mạng).
- Ảnh của phiếu đã gửi trước khi chốt vẫn gửi tiếp được (ảnh không in trong hồ sơ).
- In lại: phiếu từng máy (cả nút PDF ở Báo cáo → Thiết bị) ghi **"Bản chốt dd/mm/yyyy"** ở góc phải; trang mục lục hồ sơ ghi
  *"Bản chốt — chốt ngày … (người chốt)"*; danh sách Hồ sơ đã in có nhãn **Bản chốt**.

**Mở khóa** (cần sửa sau khi đã ký): cùng ô Chốt tháng → **Mở khóa** → ghi **lý do** → PIN. Nhật ký ghi lý do; dòng chốt cũ giữ lại
làm lịch sử. Sửa xong → **in lại → ký → Chốt tháng** lại. Bản in lại ghi *"chốt lại ngày …; đã mở khóa n lần, gần nhất ngày …"*; in khi
đang mở khóa thì ghi đỏ *"Đã mở khóa ngày … — số liệu có thể khác bản đã ký"*. Trưởng bộ phận có khu vực không mở được tháng đã chốt
cả nhà máy (nhờ người phụ trách mọi khu vực).

### Cập nhật (chỉ máy chủ THẬT; CẦN chạy `migrateSchema` — thêm sheet `MonthLocks`, schema 1.4.0)

1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay** (đợi báo *Đã kiểm chứng*).
2. Trình soạn Apps Script của `CS_MayChu_THAT` → tệp **Code.gs** → xóa hết, dán mã ở link
   `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/trusting-johnson-83qpza/apps-script/Code.gs` → **Lưu**.
3. Ô chọn hàm → **`migrateSchema`** → **Chạy**. Nhật ký phải có: `migrateSchema xong. Thêm: MonthLocks. schema_version=1.4.0`.
4. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link /exec giữ nguyên).
5. App → Quản trị → **Trạng thái hệ thống**: máy chủ `1.0.0-d1.22`, *Phiên bản schema* = `1.4.0`, **Đạt**.
6. Nói **"phát hành Checksheet"** → mở lại app 1–2 lần (Tài khoản hiện `1.0.0-d1.22`).

Quên bước 3: nút Chốt tháng báo *Máy chủ chưa chạy migrateSchema*; mọi thứ khác vẫn chạy, chưa khóa tháng nào. Chạy bước 3 là xong.
Bản này gồm cả d1.21 (sửa "Đã lưu trên máy, chờ gửi").

## Phần AE — Bản 1.0.0-d1.23: Thay ảnh nền trang đăng nhập và trang chủ

Quản trị tự thay ảnh nền ở đầu **trang đăng nhập** và **trang chủ** (làm được trên iPhone).

- Tài khoản → Quản trị → **Ảnh nền**: mỗi trang một ô xem trước (nhãn *Ảnh mặc định* hoặc *Ảnh đã tải lên*).
- **Chọn ảnh** → chọn ảnh trong máy (JPEG/PNG) → hộp **xem trước** cùng logo Checksheet → **Lưu** → **PIN**.
  App tự thu nhỏ còn cạnh dài 1920 px trước khi gửi.
- Nên dùng ảnh **ngang 16:9**, phần đẹp nằm giữa; góc trên bên trái có logo nên tránh chữ ở đó. Trên điện thoại ảnh bị cắt bớt
  hai bên, trên máy tính cắt bớt trên dưới.
- **Về ảnh mặc định**: dùng lại ảnh có sẵn của app.
- Ảnh lưu **riêng trên Drive** của app (thư mục dữ liệu), **không** đưa lên GitHub. Mọi máy tự nhận ảnh mới: màn đăng nhập hỏi
  máy chủ mỗi lần hiện; đang dùng app thì nhận ở lần đồng bộ tiếp theo. Đổi ảnh **không** làm app tải lại dữ liệu.
- Nhật ký thao tác ghi người đổi ảnh (nhóm Cài đặt).

### Cập nhật (chỉ máy chủ THẬT; dán Code.gs + Phiên bản mới, KHÔNG cần migrate)

1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay** (đợi báo *Đã kiểm chứng*).
2. Trình soạn Apps Script của `CS_MayChu_THAT` → tệp **Code.gs** → xóa hết, dán mã ở link
   `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/trusting-johnson-83qpza/apps-script/Code.gs` → **Lưu**.
3. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link /exec giữ nguyên).
4. App → Quản trị → **Trạng thái hệ thống**: máy chủ `1.0.0-d1.23`, **Đạt**.
5. Nói **"phát hành Checksheet"** → mở lại app 1–2 lần (Tài khoản hiện `1.0.0-d1.23`) → Tài khoản → **Ảnh nền**.

Lần mở app đầu tiên sau khi lên bản mới, mỗi máy tải lại toàn bộ dữ liệu một lần nên có thể chậm (việc "app chậm" đang để làm sau).

## Phần AF — Bản 1.0.0-d1.24: Tăng tốc (đăng nhập, lưu, đồng bộ)

Sửa lỗi app chậm anh báo 09/12/2026 (bấm Lưu gán mẫu quay hơn 1 phút; đăng nhập sau phát hành ~2 phút).

**Nguyên nhân.** Mỗi lần máy chủ lên bản mới (hoặc Quản trị đổi giờ ca, lịch nghỉ), mọi máy **tải lại toàn bộ dữ liệu**:
mỗi lượt kiểm ~10 KB (tên hạng mục, tiêu chuẩn, danh sách ký hiệu lặp lại ở từng lượt), 40 ngày × 125 máy ≈ 50 MB.
Việc tải lại chạy cả lúc bấm Lưu. Mạng chậm, tải hỏng giữa chừng thì lần đồng bộ sau lại tải từ đầu, lặp mãi.

**Đã sửa.**
- **Lên bản mới, đổi giờ ca / lịch nghỉ / cài đặt:** app chỉ tải lại **quyền + cài đặt** (vài KB), giữ nguyên hồ sơ trên máy.
- **Lượt kiểm gửi gọn:** phần giống nhau (tên, tiêu chuẩn, ký hiệu ✓ Đạt…) gửi một lần, app ghép lại đầy đủ như cũ —
  nhỏ đi khoảng **7 lần** (~10 KB → ~1,4 KB một lượt). Đăng nhập (tải toàn bộ) vì thế cũng nhanh hơn nhiều.
- Tải theo trang ~1,5 MB; tải hỏng thì **2 phút sau** mới thử lại (không lặp liên tục), hai việc cùng lúc dùng chung một lượt tải.
- Vẫn **tải lại toàn bộ** (đúng như trước) khi: xóa hẳn mẫu, máy đổi khu vực bên M&E, đổi *Số ngày giữ lượt kiểm / chỉ số trên máy*,
  hoặc bản sau có `migrateSchema` thêm loại hồ sơ mới.
- **Tài khoản → Đồng bộ → Nhật ký kết nối** (mở ra): 60 lượt gọi máy chủ gần nhất của máy đó — lúc, việc, kết quả, **Cả chặng**
  (giây, tính từ máy anh) , **Máy chủ** (giây Apps Script chạy), **KB** tải về. Còn chậm thì bấm **Sao chép** rồi dán gửi Claude
  (iPhone không cho chép tự động thì hiện ô chữ để chép tay). Máy chủ nhanh mà cả chặng lâu = mạng chậm hoặc tải nhiều.

### Cập nhật — LẦN NÀY LÀM NGƯỢC THỨ TỰ: phát hành app trước, dán Code.gs sau (KHÔNG cần migrate)

App d1.24 chạy được với máy chủ d1.23 (chỉ thêm trường tùy chọn, không có action mới). Nếu dán Code.gs trước, app d1.23 cũ trên
các máy thấy máy chủ đổi bản sẽ tải lại toàn bộ **một lần cuối** (chậm như cũ). Phát hành app trước thì tránh được lần đó.

1. Nói **"phát hành Checksheet"** (Claude đẩy app d1.24 lên trang `/CS/`).
2. Trên **từng máy đang dùng** (máy tính, iPhone): mở app, kéo tải lại 1–2 lần đến khi Tài khoản → *Phiên bản app* hiện
   `1.0.0-d1.24` (*Phiên bản máy chủ* vẫn `1.0.0-d1.23` — bình thường). Máy nào quên cũng không sao, chỉ chậm một lần.
3. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay** (đợi báo *Đã kiểm chứng*).
4. Trình soạn Apps Script của `CS_MayChu_THAT` → tệp **Code.gs** → xóa hết, dán mã ở link
   `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/main/apps-script/Code.gs` → **Lưu**.
5. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link /exec giữ nguyên).
6. App → Quản trị → **Trạng thái hệ thống**: máy chủ `1.0.0-d1.24`, **Đạt**. Bấm **Đồng bộ ngay**: xong trong vài giây.

Các lần phát hành sau trở lại thứ tự thường (dán Code.gs trước); từ d1.24 lên bản mới không còn tải lại toàn bộ.

## Phần AG — Bản 1.0.0-d1.25: Bảo dưỡng trong biểu (Kế hoạch bảo trì năm 2027)

Việc bảo dưỡng định kỳ **làm tại chỗ khi kiểm** (nhìn, vệ sinh ngoài, xả, đo nhanh) nằm luôn trong biểu KB của máy, lịch theo
**Word KH bảo trì 2027**. Việc cần dừng máy/cắt điện, tháo lắp, thay vật tư, nhà thầu, kiểm định, đo chuyên dụng để M&E
(phiên `M&E – Nhập bảo dưỡng`).

**Chia danh mục (anh giao Claude, 09/12/2026):** 79 việc bảo dưỡng định kỳ của 11 biểu → **43 làm ở Checksheet / 36 ở M&E**
(gợi ý cũ 44 / 35). KB-09 (máy phát chạy thử tuần) không có phần bảo dưỡng. Chi tiết từng mục ở tệp
`Danh_muc_hang_muc_kiem_tra_2027.xlsx` Claude gửi trong phiên (sheet *Danh mục*, cột **Làm ở**; sheet *Tóm tắt*).

**Nhân viên kiểm:**
- **Kiểm tra hôm nay:** máy có việc bảo dưỡng hôm nay hiện thẻ **Bảo dưỡng N** (đỏ *quá hạn* nếu ngày trước chưa làm).
  Số mục ghi bên cạnh chỉ đếm phần kiểm hằng ngày.
- **Phiếu kiểm:** cuối phiếu có phần **Bảo dưỡng hôm nay** — mỗi việc ghi chu kỳ (Tuần/Tháng/Quý/6 tháng/Năm), ngày KH,
  *Quá hạn N ngày*. Chọn ký hiệu như biểu giấy (✓ ✗ △ ○ ●). **Không bắt buộc** để lưu phiếu; nút **Tất cả ✓** chỉ điền phần
  hằng ngày. Chưa làm thì các ngày sau vẫn hiện (tối đa 30 ngày, hoặc tới lần KH kế tiếp).
- **Ngày nghỉ** mà có lịch bảo dưỡng (vd tủ điện làm Chủ nhật): phiếu vẫn hiện, phần hằng ngày không bắt buộc.
- **Người bảo dưỡng khác người kiểm:** người kiểm đã lưu phiếu, người khác (cấp 2) mở lại phiếu đó thì **chỉ điền được mục còn
  trống** (việc bảo dưỡng); mục người kiểm đã ghi chỉ xem. Chủ phiếu và Trưởng bộ phận sửa được mọi mục.

**Bảng tháng / In:** thêm phần **B. Bảo dưỡng định kỳ (theo Kế hoạch năm)** dưới phần kiểm hằng ngày: ô ngày có lịch để trắng,
ngày không lịch tô xám, đã làm thì có ký hiệu; hàng **Người bảo dưỡng** (tên ngắn). PDF một máy, Hồ sơ tháng, Excel đều có.

**Báo cáo → thẻ Kế hoạch – Thực hiện:** chọn năm (lọc khu vực/biểu) → bảng mỗi máy × 12 tháng: ngày KH, ngày làm, người làm,
trạng thái (Đúng hạn · Làm muộn · Bỏ sót · Quá hạn · Đến hạn · Kế hoạch). **In** (A4 ngang) để đặt cạnh bản KH năm, **Excel**.

**Mẫu (Trưởng bộ phận):**
- Sửa mẫu → mỗi hạng mục có ô **Chu kỳ bảo dưỡng** (để "— Kiểm hằng ngày" là mục kiểm thường).
- Mục **Lịch bảo dưỡng (Kế hoạch năm)** → **Sửa lịch**: lịch 12 tháng cho từng việc, chạm ngày để thêm/bỏ. Sửa lịch không lên
  phiên bản mẫu. Năm 2028: sửa lịch ở đây (hoặc nhờ Claude nạp Word KH 2028).

### Cập nhật — CẦN `migrateSchema` (schema 1.5.0)

1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay** (đợi *Đã kiểm chứng*).
2. Trình soạn Apps Script của `CS_MayChu_THAT` → tệp **Code.gs** → xóa hết, dán mã ở link
   `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/bold-darwin-j7vrs7/apps-script/Code.gs` → **Lưu**.
3. Chọn hàm **`migrateSchema`** → **Chạy**. Nhật ký phải có `Thêm: Runs(pm_json). schema_version=1.5.0`.
4. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai**.
5. App → Quản trị → **Trạng thái hệ thống**: máy chủ `1.0.0-d1.25`, schema `1.5.0`, **Đạt**.
6. Nhắn **"phát hành Checksheet"** (Claude đẩy app d1.25 lên `/CS/`). Mở app, kéo tải lại đến khi *Phiên bản app* `1.0.0-d1.25`.
7. **Mẫu checksheet → Tạo bộ biểu kiểm tra & bảo dưỡng** → banner *Thiếu phần bảo dưỡng* → bấm **Thêm phần bảo dưỡng (N)** (PIN).
   App thêm các việc bảo dưỡng vào cuối các biểu KB đã tạo (lên phiên bản) và điền lịch KH 2027; hạng mục, chữ anh đã sửa giữ nguyên.
   Biểu KB tạo mới từ nay có sẵn phần bảo dưỡng.
8. Thử: mở một máy có lịch thứ Sáu đầu tiên (08/01/2027 trở đi) — trước năm 2027 phiếu chưa có phần bảo dưỡng (lịch bắt đầu 2027).

## Phần AH — Bản 1.0.0-d1.26: Lưu phiếu nhanh (gửi gộp)

Sửa lỗi anh báo 09/12/2026: kiểm xong nhiều máy liền nhau, các phiếu nằm mãi **"Đã lưu trên máy · chờ gửi"**.

**Nguyên nhân.**
- Mỗi phiếu (và mỗi ảnh) gửi lên máy chủ **một lượt gọi riêng**, mỗi lượt Apps Script mất 2–8 giây → 10 phiếu là cả phút.
- Lưu phiếu thứ hai **trong lúc** app đang gửi phiếu đầu thì phiếu thứ hai không được gửi trong lượt đó, phải đợi lượt đồng bộ
  sau (mở lại app / quay lại app sau hơn 1 phút) → nhìn như "lưu không xong".

**Đã sửa.**
- **Gửi gộp:** app gửi tối đa 20 phiếu (kèm ảnh, ≤ 1,5 MB) trong **một lượt gọi**; máy chủ ghi lần lượt từng phiếu rồi trả kèm luôn
  thay đổi mới → khỏi gọi thêm lượt *lấy thay đổi*. 10 phiếu từ ~10 lượt gọi còn 1 lượt.
- Phiếu lưu trong lúc đang gửi được **gửi tiếp ngay trong lượt đó**.
- An toàn như cũ: phiếu nào bị máy chủ từ chối thì dừng ở phiếu đó (ảnh của phiếu đó không gửi), phiếu sau gửi lượt kế; mất mạng
  giữa chừng thì lần sau gửi lại cùng mã thao tác, máy chủ **không ghi trùng**.
- Máy chủ chưa dán Code.gs mới thì app tự gửi từng phiếu như trước (chỉ chậm như cũ, không lỗi).

### Cập nhật — KHÔNG cần migrate

1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay** (đợi *Đã kiểm chứng*).
2. Trình soạn Apps Script của `CS_MayChu_THAT` → tệp **Code.gs** → xóa hết, dán mã ở link
   `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/sleepy-lovelace-a8qgbg/apps-script/Code.gs` → **Lưu**.
3. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link /exec giữ nguyên).
4. App → Quản trị → **Trạng thái hệ thống**: máy chủ `1.0.0-d1.26`, **Đạt**.
5. Nhắn **"phát hành Checksheet"** (Claude đẩy app d1.26 lên `/CS/`). Trên từng máy: mở app, kéo tải lại đến khi
   Tài khoản → *Phiên bản app* `1.0.0-d1.26`.
6. Thử: kiểm liền 3–4 máy rồi về **Kiểm tra hôm nay** — sau vài giây các thẻ hết "Đã lưu trên máy". Tài khoản → Đồng bộ →
   **Nhật ký kết nối** có dòng `sync.pushMany` (một dòng cho nhiều phiếu). Còn chậm thì bấm **Sao chép** gửi Claude.

## Phần AI — Bản 1.0.0-d1.27: Thất thoát điện nước (ngưỡng riêng + Chờ xử lý)

Điện nước Phiên 5. Cân bằng **đồng hồ tổng – nhánh** đã có trong báo cáo tháng (Phiên 4); nay thêm ngưỡng riêng cho từng
đồng hồ tổng và báo Trưởng bộ phận khi thất thoát vượt ngưỡng. **Không có biểu giá / tính tiền** (anh đã chốt).

**Ngưỡng thất thoát.**
- Ngưỡng chung vẫn ở **Quản trị → Cấu hình** (điện 3 %, nước 5 %).
- Đồng hồ tổng cần ngưỡng khác: **Điện nước → mở đồng hồ tổng → Sửa → Ngưỡng thất thoát riêng (%)** (0–50, vd `1,5`).
  Để trống = dùng ngưỡng chung. Ô chỉ hiện ở đồng hồ tổng (đồng hồ có nhánh hoặc không có đồng hồ tổng phía trên).
- Trang đồng hồ tổng ghi *Ngưỡng: 1.5 % (riêng)* hoặc *(chung)*. Báo cáo tháng, PDF, Excel: cột Ngưỡng có chữ **riêng**.
- Excel đồng hồ (Điện nước → Excel) có thêm cột `loss_tol_pct` — nhập/sửa ngưỡng riêng nhiều đồng hồ một lần.

**Chờ xử lý → thẻ Thất thoát** (Trưởng bộ phận, Quản trị; chỉ đồng hồ khu vực mình).
- Đầu tháng, app tính cân bằng **tháng vừa xong**: đồng hồ tổng **Vượt ngưỡng** (tổng lớn hơn cộng nhánh quá ngưỡng) hoặc
  **Nhánh lớn hơn tổng** hiện một thẻ: tổng, cộng nhánh, chênh (%), ngưỡng. Trang chủ ô *Chờ bạn xử lý* có dòng
  *N đồng hồ tổng thất thoát vượt ngưỡng*.
- Bấm **Ghi cách xử lý** → ghi nguyên nhân / việc đã làm (một thứ tiếng, máy chủ dịch) → **Lưu**: mục hết khỏi số chờ, thẻ vẫn
  hiện *Đã ghi cách xử lý* (sửa lại được). Sang tháng mới, mục của tháng trước tự hết.
- Đồng hồ tổng **Thiếu số đo** không báo ở đây (xem báo cáo tháng để biết thiếu số nào).
- Tháng đã **Chốt** thì không sửa cách xử lý được. Bấm **Chốt tháng** (Báo cáo → Hồ sơ tháng) khi còn mục thất thoát chưa ghi,
  app nhắc thêm một dòng trong hộp xác nhận.

**Báo cáo tháng điện nước** (web, PDF, Hồ sơ tháng, Excel): dưới bảng cân bằng có bảng **Cách xử lý thất thoát**
(đồng hồ tổng, kết luận lúc ghi, cách xử lý, người ghi + ngày).

### Cập nhật — CẦN `migrateSchema` (schema 1.6.0)

1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay** (đợi *Đã kiểm chứng*).
2. Trình soạn Apps Script của `CS_MayChu_THAT` → tệp **Code.gs** → xóa hết, dán mã ở link
   `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/dazzling-fermi-g6mszi/apps-script/Code.gs` → **Lưu**.
3. Chọn hàm **`migrateSchema`** → **Chạy**. Nhật ký phải có `Thêm: Meters(loss_tol_pct); BalanceNotes. schema_version=1.6.0`.
4. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link /exec giữ nguyên).
5. App → Quản trị → **Trạng thái hệ thống**: máy chủ `1.0.0-d1.27`, schema `1.6.0`, **Đạt**.
6. Nhắn **"phát hành Checksheet"** (Claude đẩy app d1.27 lên `/CS/`). Mở app, kéo tải lại đến khi *Phiên bản app* `1.0.0-d1.27`.
7. Thử: Chờ xử lý → nếu tháng 11 có đồng hồ tổng lệch quá ngưỡng thì có thẻ **Thất thoát**. Không có thẻ = không đồng hồ tổng
   nào vượt ngưỡng (hoặc chưa có đồng hồ tổng – nhánh). Không tạo đồng hồ/chỉ số thử trên THẬT.
   Thẻ Thất thoát báo *chưa chạy migrateSchema 1.6.0* → làm lại bước 3–4.

## Phần AJ — Bản 1.0.0-d1.28: Phiếu đã gửi không quay về "Chưa kiểm"

**Lỗi người dùng báo (10/12/2026):** kiểm liền nhiều máy (Phòng Máy nén khí), một lúc sau các máy đã kiểm lại hiện **Chưa kiểm** (dòng "Lần trước: hôm qua"), các máy kiểm sau nằm lâu ở **Đã lưu trên máy**.

**Nguyên nhân:** phiếu gửi lên máy chủ xong thì rời hàng chờ, nhưng lượt kiểm chỉ được ghi vào dữ liệu trên điện thoại khi **cả lượt đồng bộ** xong (gửi hết các phiếu lưu sau đó rồi mới lấy thay đổi). Trong khoảng đó, hoặc khi bước lấy thay đổi chậm/lỗi trên mạng yếu, màn Hôm nay không thấy phiếu ở đâu → hiện "Chưa kiểm". Dữ liệu trên máy chủ **không mất**.

**Sửa (chỉ app):** máy chủ trả lại phiếu vừa lưu → app ghi ngay vào dữ liệu trên máy (cả bất thường, ảnh, chỉ số đồng hồ) trước khi bỏ khỏi hàng chờ; màn đang mở tự vẽ lại sau mỗi phiếu gửi xong (không đợi cả lượt); các lần ghi dữ liệu trên máy đi lần lượt (không ghi đè nhau).

**Cài:** máy chủ chỉ đổi số phiên bản → **không bắt buộc** dán Code.gs, không migrate. Nói "phát hành Checksheet" → trang app lên d1.28; trên iPhone đóng hẳn app rồi mở lại (hoặc kéo tải lại) để lấy bản mới.

**Lưu chậm:** gửi mỗi phiếu lên Google mất vài giây (d1.26 đã gửi gộp nhiều phiếu một lượt). Nếu vẫn chậm: Tài khoản → **Nhật ký kết nối**, chụp màn hình gửi Claude (xem dòng `sync.pushMany` bao nhiêu giây, có lỗi gì).

## Phần AK — Bản 1.0.0-d1.29: Lưu trữ năm

**Để làm gì:** bảng lượt kiểm trên Google Sheets lớn dần (mỗi lượt kiểm ~10 KB, 40 máy ≈ 15 nghìn lượt/năm). Mỗi đầu năm, anh chuyển dữ liệu của **năm cũ** sang một tệp lưu trữ riêng trên Drive. **App luôn giữ năm nay + năm trước**, nên app không chậm dần theo năm.

**Lưu trữ được khi nào:** năm Y lưu trữ được từ **01/01 năm Y+2**. Năm 2026 lưu trữ được từ **01/01/2028** (lúc đó app vẫn giữ 2027 và 2028). Lưu trữ lần lượt, năm cũ nhất trước. Bây giờ (12/2026) màn chỉ báo "Năm 2026 lưu trữ được từ 01/01/2028" — **chưa phải làm gì**.

**Chuyển sang tệp lưu trữ** (chép sang tệp trước, xóa khỏi bảng chính sau):
- lượt kiểm, bất thường đã xử lý, lý do bỏ sót, xác nhận ngày của năm đó — lượt kiểm còn **Không đạt chưa xử lý** thì giữ lại trong app;
- chỉ số điện nước của năm đó — giữ **mốc gốc** và **lần đọc cuối năm** mỗi đồng hồ để báo cáo tháng 1 năm sau vẫn tính đúng;
- dòng ảnh của lượt kiểm / chỉ số đã chuyển (tệp ảnh vẫn nằm ở Drive);
- nhật ký thao tác, thao tác đã xong.

**Giữ nguyên trong app:** thiết bị, khu vực, mẫu, gán máy, lịch bảo dưỡng, đồng hồ, sự kiện đồng hồ, chốt tháng, cách xử lý thất thoát, người dùng, cài đặt. **PDF Hồ sơ tháng đã in** (Drive `HoSo/YYYY/MM`) giữ nguyên — đó là bản giấy cho ISO.

**Sau khi lưu trữ năm Y:** Bảng tháng, báo cáo một máy, Hồ sơ tháng, Kế hoạch – Thực hiện, báo cáo điện nước của năm Y **không xem trong app được nữa** (app báo "Dữ liệu năm Y đã chuyển sang tệp lưu trữ…"). Không ghi, sửa dữ liệu năm Y được nữa. → **In đủ Hồ sơ tháng 12 tháng của năm Y trước khi lưu trữ.** Màn Lưu trữ năm nhắc vàng các tháng chưa in.

**Tệp lưu trữ** `CS_LuuTru_<năm>` (Google Sheets, thư mục `LuuTru` của app trên Drive, riêng tư), các sheet:
- **Thông tin** — năm, mốc, ai chạy, lúc nào, bản sao lưu trước khi chuyển, số dòng đã chuyển;
- **Hồ sơ tháng** — danh sách PDF Hồ sơ tháng đã in của năm (số hồ sơ, người in, bản chốt, liên kết) + tháng chưa in;
- **Tổng kết kiểm tra** — mỗi máy × biểu: số lượt kiểm từng tháng T1…T12, cả năm, số lượt có Không đạt;
- **Tổng kết điện nước** — tiêu thụ từng tháng mỗi đồng hồ (— = thiếu số đo đầu/cuối kỳ);
- rồi mỗi bảng đã chuyển một sheet (`Runs`, `Abnormals`, `MissedReasons`, `DayConfirms`, `MeterReadings`, `Documents`, `AuditLogs`, `Operations`).
Mở tệp bằng tài khoản Google của máy chủ Checksheet; tải Excel: Tệp → Tải xuống.

### Cài bản d1.29 (bây giờ)
1. Checksheet → Tài khoản → Quản trị → **Sao lưu → Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. Mở `CS_MayChu_THAT` → Tiện ích mở rộng → Apps Script → **Code.gs** → xóa hết, dán mã ở link raw của nhánh (Claude gửi trong tin nhắn) → Lưu. **Không cần `migrateSchema`** (không thêm sheet/cột).
3. Triển khai → Quản lý bản triển khai → Sửa → **Phiên bản mới** → Triển khai.
4. Quản trị → Trạng thái hệ thống: máy chủ `1.0.0-d1.29`.
5. Nhắn **"phát hành Checksheet"** → trang app lên d1.29 (gồm cả d1.28). iPhone: đóng hẳn app rồi mở lại.
6. Thử: Tài khoản → Quản trị → **Lưu trữ năm** → thấy "Năm 2026 lưu trữ được từ 01/01/2028". Không có mục này = máy chủ chưa dán Code.gs d1.29 / chưa Phiên bản mới.

### Khi lưu trữ (từ 01/01/2028, Quản trị)
1. Báo cáo → **Hồ sơ tháng**: in đủ 12 tháng của năm cần lưu trữ (nếu chưa in).
2. Chọn lúc không ai ghi phiếu (vd chiều tối). Tài khoản → Quản trị → **Lưu trữ năm** → xem số dòng sẽ chuyển → **Lưu trữ năm 2026** → xác nhận → PIN.
3. Giữ trang mở: máy chủ **tự sao lưu trước** (phải *Đã kiểm chứng*, không thì dừng, chưa chuyển gì), tạo tệp, rồi chuyển từng bảng. Thường vài phút.
4. Xong: mục **Đã lưu trữ** có nút **Mở tệp lưu trữ**.
- Đóng trang giữa chừng: mở lại màn Lưu trữ năm → **Chạy tiếp**.
- Lỗi giữa chừng: bấm **Chạy lại** — dùng tiếp tệp cũ, không chép trùng. Muốn lấy lại như trước: khôi phục từ bản sao lưu ghi ở sheet Thông tin (mục *Khôi phục từ bản sao lưu* ở đầu tài liệu).

## Phần AL — Bản 1.0.0-d1.30: Điện nước Phiên 6 — nối app ISO + rà soát cuối

**Để làm gì:** app ISO · 体系管理 hỏi Checksheet mỗi giờ "mã biểu nào có hồ sơ vào ngày nào" để ô ✓ của biểu in từ Checksheet tự lên,
không ai phải nộp lại. Giờ có thêm **biểu điện nước BM-CĐ-08-01** (trước đây ISO lấy từ M&E; M&E đã bỏ điện nước từ 04/12/2026).

**Vì sao phải làm lại:** cửa đọc này đã làm ở bản d1.5 trên một nhánh riêng (11/11/2026) và anh đã dán vào máy chủ (ISO báo *Kết nối
Checksheet Đạt* 12/11). Nhưng nhánh đó **không vào `main`**, nên từ lần dán Code.gs sau (d1.5 Xóa hẳn mẫu, 14/11) cửa này mất — app ISO
thẻ **App Checksheet** từ đó báo lỗi kết nối / "App kia từ chối". Mã kết nối `FEED_KEY_ISO` vẫn còn trong Thuộc tính tập lệnh (dán
Code.gs không xóa) → cài d1.30 xong là ISO nối lại, **không phải dán mã mới** bên ISO.

**Checksheet gửi gì** (chỉ đọc, 400 ngày gần nhất, không tên máy / người / kết quả / chỉ số / ảnh):
- **Lượt kiểm:** ngày làm việc (ca 3 qua nửa đêm tính vào ngày bắt đầu ca) của mẫu có **Mã biểu mẫu ISO**; số lượt trong ngày. Mẫu đã
  ngừng vẫn tính lượt cũ, lượt đã xóa không tính. Mẫu chưa có mã biểu (12 biểu **KB-01…12**, bộ hằng ngày HN-01…07) **không gửi** — muốn ISO
  thấy thì Mẫu checksheet → bấm mẫu → ô **Mã biểu mẫu ISO** → điền đúng mã trong danh mục ISO → Lưu.
- **Điện nước:** ngày đọc chỉ số (giờ Việt Nam) của chỉ số còn hiệu lực (kể cả *Cần xem lại*; chỉ số đã hủy không tính) → mã biểu ở
  **Quản trị → Cấu hình → Mã biểu mẫu ISO của báo cáo điện nước** (mặc định `BM-CĐ-08-01`; xóa trống = không gửi điện nước).
- Năm đã lưu trữ (Phần AK) không còn trong app nên không gửi nữa; ISO giữ ô ✓ đã nhận.

**Rà soát cuối (không đổi gì anh thấy, trừ dòng Trạng thái hệ thống):**
- ESLint toàn bộ mã máy chủ + app: không có biến chưa khai báo, không trùng tên hàm giữa các tệp; dọn 5 biến thừa. Lệnh `npm run lint`.
- Test mới đối chiếu **bảng quyền ↔ hàm máy chủ ↔ chỗ app gọi**: 82 thao tác đều có hàm; thao tác cần PIN đều hỏi PIN; thao tác ghi đều đi
  đường ghi (chống ghi trùng); thao tác offline chỉ đi hàng chờ. Không phát hiện lỗi.
- Test mới **mở 37 màn × 4 cấp (Tra cứu, Người kiểm, Trưởng bộ phận, Quản trị) × iPhone/web**: mọi màn vẽ xong, không lỗi, không lộ khóa
  nhãn, iPhone không tràn ngang.
- 116 test máy chủ + 54 test giao diện đạt.

### Cài bản d1.30
1. Checksheet → Tài khoản → Quản trị → **Sao lưu → Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. `CS_MayChu_THAT` → Apps Script → **Code.gs** → xóa hết → dán mã ở link raw Claude gửi → **Lưu**. **Không cần `migrateSchema`.**
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App → Quản trị → **Trạng thái hệ thống**: máy chủ `1.0.0-d1.30`; dòng **Cửa đọc cho app ISO (ngày có hồ sơ)** = **ON**, ghi chú
   "Mã biểu điện nước: BM-CĐ-08-01".
   - Dòng này **OFF** = chưa có mã kết nối: trong trình soạn chọn hàm **`adminCreateFeedKeyIso`** → **Chạy** → Nhật ký thực thi có
     "Mã kết nối cho app ISO: …" → chép mã (không gửi qua chat) → app ISO → Tài khoản → Quản trị → **Kết nối M&E / Checksheet** → thẻ
     **App Checksheet** → dán **link /exec** của `CS_MayChu_THAT` + mã → **Thử kết nối** → **Lưu** (PIN).
5. Nhắn **"phát hành Checksheet"**.
6. App ISO → Quản trị → **Kết nối M&E / Checksheet** → thẻ **App Checksheet** → **Cập nhật ngay** → *Đã nối*, có số biểu và số dòng
   ngày. Bảng kỳ của **BM-CĐ-08-01** có ✓ ở các ngày đã đọc đồng hồ ("Có hồ sơ trong Checksheet").
   - Bên ISO, cột **Nơi làm** của BM-CĐ-08-01 đang là *Một phần M&E* → nên sửa thành *Một phần Checksheet* (hoặc *Checksheet*) khi
     anh mở phiên ISO; không sửa thì ô ✓ vẫn lên.
   - ISO báo "mã biểu không có trong danh mục": sửa **Mã biểu mẫu ISO** của mẫu bên Checksheet cho khớp danh mục ISO (mã con như
     `BM-CĐ-07-06-KT` được, ISO tự gộp về mã cha).

**Đổi mã** (lộ mã): Thuộc tính tập lệnh của `CS_MayChu_THAT` → xóa `FEED_KEY_ISO` → chạy lại `adminCreateFeedKeyIso` → dán mã mới ở app ISO
(mã cũ hết dùng được ngay). **Ngắt hẳn**: xóa `FEED_KEY_ISO` (Trạng thái hệ thống về OFF).

## Phần AM — Bản 1.0.0-d1.31: Sửa "Lỗi trên máy" khi quét máy tiếp ngay sau khi lưu

**Lỗi:** người kiểm lưu phiếu máy này rồi quét ngay máy tiếp theo. Nếu đúng lúc đó phiếu trước vừa gửi lên máy chủ xong, màn phiếu
mới có khi hiện **"Lỗi trên máy · 本机错误"** (kèm chữ *is not iterable* hoặc *reading 'set'*) thay vì mở phiếu; quét lại thì được.
Claude tìm ra khi đo tốc độ với 100 máy × 40 ngày lượt kiểm trên điện thoại chậm (lần thử nào cũng gặp sau 1–2 máy).

**Nguyên nhân:** từ d1.28, mỗi khi một phiếu gửi xong app xóa bộ nhớ tạm để vẽ lại màn cho đúng. Lần đọc dữ liệu đang dở của màn
phiếu mới bị xóa theo → màn vỡ. Nay bộ nhớ tạm giữ nguyên lần đọc đang dở (lần đọc sau mới đọc lại), nhiều màn đọc cùng lúc dùng chung
một lần đọc. Dữ liệu, phiếu đã lưu không bị ảnh hưởng (phiếu luôn lưu trên máy trước rồi mới gửi).

**Đo tốc độ kiểm hằng ngày** (100 máy × 40 ngày, iPhone giả lập; máy chủ trễ 6 giây mỗi lần gọi): quét tem → mở phiếu 0,2–0,4 s;
*Tất cả ✓* ~0,1 s; Lưu → về Kiểm tra hôm nay 0,3–0,6 s — người kiểm **không chờ máy chủ** (phiếu gửi nền). Bước chậm duy nhất là
**đăng nhập / tải lại toàn bộ** (~30 giây khi Google chậm), phiên đăng nhập giữ 30 ngày nên ít gặp.

### Cài bản d1.31
Chỉ đổi app: **không bắt buộc dán Code.gs** (máy chủ chỉ đổi số phiên bản), không migrate. Nhắn **"phát hành Checksheet"** → trang
app lên d1.31. iPhone: đóng hẳn app rồi mở lại; máy tính: Ctrl+Shift+R. Tài khoản → Thông tin ghi `1.0.0-d1.31`.

## Phần AN — Bản 1.0.0-d1.32: Đọc lịch bảo dưỡng M&E

**Để làm gì:** việc bảo dưỡng chia hai nơi làm (danh mục 2027: 43 việc **Checksheet**, 36 việc **M&E**). Việc Checksheet nằm trong biểu
(Phần AG); việc M&E làm và ghi ở **app M&E** (kế hoạch bảo trì → phiếu bảo trì, M&E bản d4.54 lịch theo đúng ngày Word KH 2027). Từ bản
này Checksheet **đọc** lịch + phiếu của M&E để:
- **Báo cáo → Kế hoạch – Thực hiện** có đủ cả hai phần — một bảng đặt cạnh bản KH năm (Word có cả mục Checksheet lẫn M&E) khi ISO đánh giá;
- nhân viên quét QR máy thấy **hôm nay M&E có việc bảo dưỡng gì** trên máy đó.

Checksheet **không ghi gì** sang M&E và không cho tích việc M&E (tránh ghi hai nơi). Muốn ghi việc M&E đã làm → mở app M&E, làm phiếu bảo trì.

**Anh sẽ thấy:**
- **Báo cáo → Kế hoạch – Thực hiện:** mỗi kế hoạch bảo trì M&E một dòng có nhãn **M&E**, dưới tên là mã kế hoạch (KH-…) và các bước
  checklist; ô tháng như phần Checksheet: ✓ làm đúng ngày · ◐ làm muộn · ✗ bỏ · ! quá hạn (phiếu còn mở) · • hôm nay · ⊘ phiếu đã hủy.
  Phiếu M&E **ngoài lịch** có dấu **+** (khung nét đứt), không tính vào số đợt kế hoạch. Rê chuột vào ô (máy tính) thấy mã phiếu, ngày
  làm, người làm. Máy chỉ có việc M&E (không có biểu KB có lịch) hiện mục riêng "chỉ có việc làm ở M&E".
  - Ô chọn mới **Mọi nơi làm / Làm ở Checksheet / Làm ở M&E**; Excel có thêm cột **Làm ở** và **Phiếu M&E**.
  - Dòng "Phần M&E đọc từ app M&E lúc …" + nút **Đọc lại lịch M&E** (lấy ngay, không đợi 10 phút).
- **Kiểm tra hôm nay:** máy có việc M&E hôm nay hoặc quá hạn chưa làm có thẻ xanh **Việc M&E n** (không tính vào "Chưa kiểm").
- **Phiếu kiểm** (quét QR): khung **Bảo dưỡng ở M&E** ở đầu phiếu — mỗi kế hoạch một dòng: *Hôm nay* / *Quá hạn N ngày* (KH ngày …) /
  *Đã làm* / *Sắp tới* (≤ 7 ngày), mã phiếu M&E hoặc "M&E chưa lập phiếu", bấm **N bước** xem checklist. Không có ô tích.

**Cách app lấy:** máy chủ Checksheet hỏi M&E bằng **chính link /exec + mã kết nối đã dán ở Kết nối M&E** (không cần mã mới), giữ bản đọc
10 phút; bấm **Cập nhật từ M&E** (Thiết bị) cũng đọc lại. Điện thoại giữ bản việc M&E của 31 ngày trước – 7 ngày sau, hỏi lại mỗi 30 phút
khi mở Kiểm tra hôm nay / phiếu. M&E không trả lời thì dùng bản đọc trước (báo cáo ghi rõ giờ đọc).
Máy ghép theo **ID thiết bị** (Checksheet lấy nguyên ID của M&E) — đổi mã, đổi tên bên M&E không lệch. Người dùng chỉ thấy máy khu vực mình.

### Cài bản d1.32
**Trước hết, bên M&E** phải có bản **d4.54** trên máy chủ THẬT (`ME_MayChu_THAT`): HUONG_DAN của M&E **Phần AT** (Sao lưu → dán Code.gs
`main` → `healthCheck` → Phiên bản mới → sau cùng `migrateSchema` 1.5.9) và đã nhập tệp `NhapBaoDuong_ME_2027.xlsx`. Chưa có thì Checksheet
vẫn chạy bình thường, chỉ báo "máy chủ M&E chưa có cửa đọc lịch".

1. Checksheet → Tài khoản → Quản trị → **Sao lưu → Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. `CS_MayChu_THAT` → Apps Script → **Code.gs** → xóa hết → dán mã ở link raw Claude gửi → **Lưu**. **Không cần `migrateSchema`.**
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App → Quản trị → **Trạng thái hệ thống**: máy chủ `1.0.0-d1.32`; dòng mới **Lịch bảo dưỡng M&E (đọc gần nhất)**:
   - `OK · <giờ> · N kế hoạch năm 2026` — nối được (năm 2026 có thể 0 kế hoạch vì lịch M&E bắt đầu 2027; mở Kế hoạch – Thực hiện **Năm
     2027** thì dòng này ghi số kế hoạch 2027);
   - `FORBIDDEN` — M&E chưa dán Code.gs d4.54 / chưa Phiên bản mới → làm Phần AT bên M&E rồi bấm **Đọc lại lịch M&E**;
   - lỗi khác (mạng…) — đợi vài phút, thử lại.
5. Nhắn **"phát hành Checksheet"** → trang app lên d1.32. iPhone: đóng hẳn app rồi mở lại; máy tính: Ctrl+Shift+R.
6. Báo cáo → **Kế hoạch – Thực hiện** → **Năm 2027**: có các dòng **M&E** (29–76 kế hoạch tùy cách nhập bên M&E). Đối chiếu nhanh vài
   ngày với Word KH 2027.

**Lưu ý:**
- Máy bên M&E mà Checksheet chưa có (vừa thêm ở M&E, chưa tới giờ lấy thiết bị) vẫn hiện trong báo cáo theo mã M&E; bấm **Cập nhật từ M&E**
  để Checksheet lấy ngay.
- Lịch M&E sửa ở **app M&E** (Bảo trì → Kế hoạch). Lịch việc Checksheet sửa ở **Mẫu** (Phần AG). Hai bên không chép lịch cho nhau.
- Hồ sơ tháng của Checksheet **không** in phiếu M&E — phiếu M&E in ở **Hồ sơ tháng của M&E** (M&E d4.52).

## Phần AO — Bản 1.0.0-d1.33: Nhắc chuẩn bị năm mới + tháng đã chốt giữ nguyên bản đã ký

**Để làm gì:**
1. **Nhắc chuẩn bị năm mới.** Ngày lễ/Tết (Quản trị → Lịch ngày nghỉ) và lịch bảo dưỡng trong biểu (Mẫu → Lịch của từng việc) nhập
   **cho từng năm**. Quên nhập thì: ngày lễ/Tết chưa có thành **bỏ sót** ở các biểu "Nghỉ theo lịch công ty"; biểu chưa có lịch năm đó thì
   phiếu **không hiện việc bảo dưỡng**. Từ bản này app tự nhắc.
2. **Tháng đã chốt giữ nguyên.** Trước đây chốt tháng chỉ khóa *ghi* lượt kiểm; sửa ngày nghỉ, gán máy, mẫu sau đó vẫn làm **bản in lại**
   của tháng đã chốt khác tờ giấy đã ký. Từ bản này lúc **Chốt tháng** máy chủ chụp lại mẫu, gán máy, ngày nghỉ của tháng đó; in lại
   (PDF một máy, Hồ sơ tháng) và Bảng tháng của tháng đã chốt luôn theo bản chụp.

**Anh sẽ thấy — nhắc năm mới:**
- Quy tắc: tháng 1–10 xét **năm nay**; từ **tháng 11** xét **năm sau** (bây giờ, 12/2026: xét năm 2027). Thiếu một trong:
  - năm đó chưa có ngày lễ/Tết nào → *Chưa có ngày lễ/Tết năm Y*;
  - có ngày lễ nhưng chưa đánh dấu Tết → *Năm Y chưa đánh dấu nghỉ Tết*;
  - biểu đang dùng, đang gán máy, có phần bảo dưỡng mà chưa có ngày kế hoạch nào trong năm → *N biểu có bảo dưỡng chưa có lịch năm Y: KB-…*.
- **Quản trị → Trạng thái hệ thống:** dòng mới **Chuẩn bị năm (ngày lễ/Tết, lịch bảo dưỡng)** — đủ thì xanh, ví dụ
  `2027: 21 ngày lễ/Tết · lịch bảo dưỡng 11/11 biểu`; thiếu thì vàng, ghi việc thiếu.
- **Chờ xử lý** (Trưởng bộ phận, Quản trị): thẻ vàng **Chuẩn bị năm Y** ở đầu màn, mỗi việc một dòng + nút **Mở Lịch ngày nghỉ** (Quản trị)
  / **Mở Mẫu checksheet**. Trưởng bộ phận không sửa được ngày nghỉ thấy dòng "Quản trị nhập ngày nghỉ…".
- **Trang chủ:** ô Chờ bạn xử lý thêm dòng **Chuẩn bị năm Y: N việc**. Đủ rồi thì không hiện gì. Người kiểm (cấp 2) và Tra cứu không thấy.

**Anh sẽ thấy — tháng đã chốt:**
- **Bảng tháng** của tháng đã chốt (sau khi cài bản này) có dòng 🔒 *Bản chốt: mẫu, gán máy, ngày nghỉ như lúc chốt (dd/mm/yyyy) — sửa sau
  đó không đổi tháng này*. Hạng mục, tiêu chuẩn, ô xám ngày nghỉ, việc bảo dưỡng theo lúc chốt; tháng chưa chốt theo dữ liệu mới.
- **Lịch ngày nghỉ:** tháng đã chốt (ở bất kỳ khu vực nào) có nhãn 🔒 **Đã chốt**, ô ngày không bấm được; **Đánh cả khoảng** chạm tháng
  đã chốt thì báo đỏ, không đánh. Đổi **Nghỉ hằng tuần** vẫn được (dòng nhắc: chỉ áp cho tháng chưa chốt).
- **Mẫu → Lịch của từng việc bảo dưỡng:** tháng đã chốt (của khu vực máy đang gán biểu) có nhãn **Đã chốt**, ngày không bấm được.
- Máy chủ cũng chặn (kể cả app cũ chưa tải lại): thêm/bỏ/đổi loại ngày lễ/Tết hoặc ngày kế hoạch bảo dưỡng trong tháng đã chốt → báo
  *tháng … đã chốt*. Muốn sửa: Trưởng bộ phận **mở khóa** tháng (Hồ sơ tháng, có lý do — Phần AD), sửa, in lại, **chốt lại**.
- Sửa mẫu (thêm/bớt hạng mục, đổi tiêu chuẩn, ngừng mẫu), ngừng gán máy, máy ngừng bên M&E, đổi nghỉ hằng tuần: **vẫn làm được**, chỉ
  áp cho tháng chưa chốt. Ngày bắt đầu gán máy luôn là hôm nay (người dùng không chọn), nên gán mới không lọt vào tháng đã chốt.

### Cài bản d1.33
1. Checksheet → Tài khoản → Quản trị → **Sao lưu → Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. `CS_MayChu_THAT` → Apps Script → **Code.gs** → xóa hết → dán mã ở link raw Claude gửi → **Lưu**. **Không cần `migrateSchema`.**
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App → Quản trị → **Trạng thái hệ thống**: máy chủ `1.0.0-d1.33`; có dòng **Chuẩn bị năm (ngày lễ/Tết, lịch bảo dưỡng)**. Vàng thì làm
   theo dòng đó (thường: Lịch ngày nghỉ → năm 2027 soát lễ/Tết; Mẫu → biểu KB còn thiếu lịch 2027).
5. Nhắn **"phát hành Checksheet"** → trang app lên d1.33. iPhone: đóng hẳn app rồi mở lại; máy tính: Ctrl+Shift+R.

**Lưu ý:**
- **Tháng đã chốt TRƯỚC bản này chưa có bản chụp** — in lại vẫn theo dữ liệu hiện tại (như trước). Ngày lễ/Tết và lịch bảo dưỡng của các
  tháng đó vẫn được máy chủ chặn sửa. Muốn có bản chụp: Hồ sơ tháng → chọn tháng → **Mở khóa** (lý do "chụp lại bản chốt") → **Chốt tháng**
  lại. Bản chụp lấy theo dữ liệu *lúc chốt lại* — chỉ nên làm nếu từ lúc in tới giờ chưa sửa mẫu/gán máy/ngày nghỉ (không chắc thì in lại
  Hồ sơ tháng đó trước, so với tờ đã ký).
- Bảng tháng của tháng đã chốt lấy bản chụp từ máy chủ — mất mạng thì hiện theo dữ liệu trên điện thoại (có thể khác). PDF và Hồ sơ tháng
  luôn theo bản chụp.
- Trường hợp rất hiếm bản chụp quá lớn (rất nhiều tiêu chuẩn riêng từng máy): bỏ phần tiêu chuẩn riêng khỏi bản chụp; lớn hơn nữa thì tháng
  đó chốt như trước (không chụp).

## Phần AP — Bản 1.0.0-d1.34: Tem QR đồng hồ — chữ dưới mã, tên in đậm

**Đổi:** tem QR đồng hồ điện nước (Điện nước → In tem QR) nay xếp **mã QR ở trên, chữ ở dưới** (căn giữa): mã đồng hồ, loại,
**tên Việt và tên Trung in đậm**, khu vực. Tên quá dài thì cắt bằng "…" trên một dòng để không tràn khung tem.
Tem nhỏ (70 × 37 mm, 24 tem/A4): mã QR 19 mm; tem lớn (105 × 74 mm, 8 tem/A4): mã QR 40 mm. Vùng trắng quanh mã QR thu còn
2 ô (lề tem đã trắng) để mã QR không nhỏ đi nhiều. Khổ giấy tem, vị trí tem trên trang không đổi — giấy tem đang dùng vẫn hợp.

### Cài bản d1.34
Chỉ đổi app: **không bắt buộc dán Code.gs** (máy chủ chỉ đổi số phiên bản), không migrate. Nhắn **"phát hành Checksheet"** → trang
app lên d1.34. Máy tính: Ctrl+Shift+R; iPhone: đóng hẳn app rồi mở lại. Tài khoản → Thông tin ghi `1.0.0-d1.34`. In thử một trang
tem, quét thử bằng Camera iPhone trước khi in nhiều.

## Phần AQ — Bản 1.0.0-d1.35: Thiết bị xếp theo từng hệ

**Đổi:** trước đây mọi danh sách xếp theo **mã máy** (TB-0013, TB-0014, TB-0015…), nên máy cùng loại khai báo ở M&E vào lúc khác nhau
(vd 4 bình tích khí TB-0013, TB-0015, TB-0020, TB-0030) bị tách mỗi chỗ một máy. Nay xếp theo **từng hệ**:
1. **Loại** của máy (ô *Loại* lấy từ M&E, vd "Bình tích khí", "Máy nén khí"); máy chưa có Loại xếp cuối;
2. rồi **tên máy**, số đọc theo giá trị (#1, #2, … #10 — không còn #10 đứng trước #2);
3. cùng tên thì theo mã máy.

Áp dụng ở: Kiểm tra hôm nay (vẫn chia theo khu vực, trong mỗi khu vực xếp theo hệ), Thiết bị, Trang chủ (bảng phiếu kỳ này), Bảng tháng
và Báo cáo (ô chọn máy), Gán mẫu cho máy, việc bỏ sót, **Hồ sơ tháng** (thứ tự các phiếu trong PDF), Kế hoạch – Thực hiện, tệp Lưu trữ năm.

**Muốn đổi thứ tự:** sửa ở **M&E** (Checksheet chỉ đọc thiết bị từ M&E): đặt cùng một *Loại* cho các máy cùng hệ và đánh số tên
cho đều (vd "Bình tích khí #1" … "#4"). Checksheet tự cập nhật mỗi giờ, hoặc Thiết bị → **Cập nhật từ M&E**.

### Cài bản d1.35
1. Quản trị → **Sao lưu ngay**.
2. Dự án `CS_MayChu_THAT` → `Code.gs` → xóa hết, dán nội dung
   `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/wonderful-carson-pxy2v2/apps-script/Code.gs` (Ctrl+A, Ctrl+C) → Lưu. **Không migrate.**
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. Nhắn **"phát hành Checksheet"** → trang app lên d1.35. Máy tính: Ctrl+Shift+R; iPhone: đóng hẳn app rồi mở lại.
   Tài khoản → Thông tin ghi `1.0.0-d1.35`.

Chưa dán Code.gs thì app vẫn xếp theo hệ ở mọi màn; chỉ **Hồ sơ tháng** (PDF dựng ở máy chủ) và tệp Lưu trữ năm còn theo mã máy.
Tháng đã in/ký trước đây không bị ảnh hưởng (chỉ thứ tự trang khi in lại).

## Phần AR — Bản 1.0.0-d1.36: Số ước lượng cho ngày nghỉ (điện nước)

**Vì sao:** Chủ nhật / ngày lễ không ai đọc đồng hồ. App chốt số theo *lần đọc đầu tiên của mỗi ngày*, nên trước đây cả **Thứ Bảy**
và **Chủ nhật** đều báo *Thiếu số đo*. Nếu ngày đầu tháng rơi vào ngày nghỉ (vd **01/08/2027 là Chủ nhật**) thì cả tháng trước và tháng
đó đều thiếu số. Bên anh vẫn làm như sổ giấy: sáng Thứ Hai đọc, rồi tự ước lượng số cho ngày nghỉ và ghi bù. Nay app làm được đúng như vậy.

**Cách nhập (iPhone hoặc máy tính):**
1. Sáng Thứ Hai đọc đồng hồ như mọi ngày (số thật).
2. Mở lại đồng hồ đó → **Ghi chỉ số** → tick **Số ước lượng (ngày nghỉ không đọc đồng hồ)**.
3. Ô **Lúc đọc**: chọn **ngày nghỉ**, vd Chủ nhật 07:00 (bắt buộc; không chọn thì app nhắc).
4. App hiện **Gợi ý chia đều theo giờ** (giữa số Thứ Bảy và số Thứ Hai). Bấm **Dùng số này**, hoặc tự gõ số anh ước lượng
   (vd Chủ nhật xưởng nghỉ thì dùng ít hơn).
5. **Lưu chỉ số**. Mất mạng vẫn lưu được, có mạng thì tự gửi.

**App xử lý số ước lượng thế nào:**
- Số ước lượng được dùng để tính như số đọc, nên Thứ Bảy và Chủ nhật đều có số tiêu thụ, tháng có ngày đầu tháng là ngày nghỉ vẫn chốt được.
- Hôm nghỉ mà có người **đọc thật** (vd bảo vệ đọc lúc 15:00) thì app **lấy số thật**, bỏ qua số ước lượng.
- **Lịch sử đồng hồ** có nhãn vàng **≈ Ước lượng**. Muốn đổi thì bấm **Sửa** (phải ghi lý do): bỏ tick là thành số đọc thật, tick là thành số ước lượng.
- **Báo cáo tháng (app, PDF, Excel):** số có dấu **≈** (vd `≈80`), có ô **Ngày có số ước lượng** và dòng chú thích
  *≈ = có số ước lượng*. Ô *Ngày cao nhất* chỉ xét ngày có số đọc thật.
- **Excel nhập chỉ số:** sheet `readings` có thêm cột **Ước lượng (Có/Không)**. Tệp mẫu cũ không có cột này vẫn nhập được (coi là số thật).
- **Không** gửi sang app ISO như ngày có hồ sơ đọc đồng hồ (ISO chỉ nhận ngày có người đọc thật).
- Số ước lượng **không** làm được mốc gốc (lần đọc đầu tiên của đồng hồ phải là số thật).
- Số ước lượng **không** tính là "đã đọc hôm nay": ô *Cần đọc* ở Trang chủ không bị tắt vì số ước lượng.

### Cài bản d1.36 — CẦN `migrateSchema` (schema 1.7.0)
1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay** (đợi *Đã kiểm chứng*).
2. Trình soạn Apps Script của `CS_MayChu_THAT` → tệp **Code.gs** → xóa hết, dán mã ở link
   `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/festive-hamilton-lgmbjb/apps-script/Code.gs` (Ctrl+A, Ctrl+C) → Lưu.
3. Chọn hàm **`migrateSchema`** → **Chạy**. Nhật ký phải có `Thêm: MeterReadings(estimated). schema_version=1.7.0`.
4. **Triển khai → Quản lý các bản triển khai** → bút chì → **Phiên bản mới** → **Triển khai** (link /exec giữ nguyên).
5. App → Quản trị → **Trạng thái hệ thống**: máy chủ `1.0.0-d1.36`, schema `1.7.0`, **Đạt**.
6. Nhắn **"phát hành Checksheet"** (Claude đẩy app d1.36 lên `/CS/`). Máy tính: Ctrl+Shift+R; iPhone: đóng hẳn app rồi mở lại.
   Tài khoản → Thông tin ghi `1.0.0-d1.36`.
7. Thử trên một đồng hồ có ngày Chủ nhật chưa đọc: nhập số ước lượng như trên → Báo cáo → Điện nước có số `≈`.
   Lưu mà máy chủ báo *chưa chạy migrateSchema* → làm lại bước 3–4.

## Phần AS — Bản 1.0.0-d1.37: Nhập bảng chỉ số (điện nước)

**Vì sao:** anh muốn đưa số điện nước của từng tháng năm 2026 (sổ giấy / Excel cũ) vào app mà không phải ghi từng số một.
Nay có màn **Nhập bảng**: một bảng ngày × đồng hồ, điền xong **lưu một lần** (nhập mã PIN một lần).

**Mở màn:** Điện nước → nút **Nhập bảng** (Trưởng bộ phận, Quản trị; cần mạng).

**Hai kiểu bảng:**
- **Theo ngày (1 tháng)** — chọn tháng (vd 01/2026): hàng = ngày 1 … ngày cuối tháng + **ngày 1 tháng sau**, cột = từng đồng hồ.
  Dùng khi sổ có số đọc mỗi ngày. Số của ngày 1 tháng sau = số cuối tháng này (để app tính được ngày cuối tháng).
- **Theo tháng (cả năm)** — chọn năm (vd 2026): hàng = ngày 1 của từng tháng (01/01 … 01/12) + 01/01 năm sau.
  Dùng khi chỉ có **một số mỗi tháng**: điền số đọc đầu mỗi tháng → app ra tiêu thụ từng tháng (báo cáo theo ngày sẽ trống, là đúng).

**Cách điền:**
1. Chọn kiểu bảng, tháng/năm, **Giờ đọc chung** (mặc định 08:00 — lúc đọc của mọi ô = ngày của hàng + giờ này), lọc Loại / Khu vực nếu cần.
2. Ô **xám** = số đã có trong app (không sửa ở đây; muốn sửa thì mở trang đồng hồ). Chỉ điền **ô trống**; ô bỏ trống thì không ghi.
3. Gõ số lũy kế đọc trên đồng hồ (số lẻ dùng **dấu phẩy**, không dùng dấu chấm ngăn nghìn). Gõ **≈** hoặc **~** trước số
   (vd `≈1250`) = **số ước lượng** (ngày nghỉ không đọc, như Phần AR).
4. **Chép từ Excel:** bôi đen một cột (hoặc một khối nhiều cột) trong Excel → Ctrl+C → bấm vào ô đầu tiên trong bảng → Ctrl+V:
   app tự điền xuống dưới và sang phải. Phím **Enter** / mũi tên lên xuống để sang ô khác.
5. Dòng **Tiêu thụ (tạm)** cuối bảng = số cuối − số đầu × hệ số của từng đồng hồ. Ô viền vàng = số nhỏ hơn số trước (kiểm lại).
6. Bấm **Lưu tất cả** → app kiểm cả bảng với máy chủ:
   - còn ô sai → ô **tô đỏ** (rê chuột / chạm giữ để xem lý do), **chưa ghi gì**; sửa rồi bấm lại;
   - hết lỗi → hộp tóm tắt (số chỉ số sẽ thêm, số cần xem lại) → **Ghi vào hệ thống** → nhập PIN.
7. Đang điền dở mà thoát ra: bảng được **giữ trên máy** (theo tháng/năm), mở lại là còn. **Xóa số đang điền** để bỏ.

**Lưu ý:**
- Chỉ số ghi theo đúng quy tắc như ghi tay: lần đọc đầu tiên của đồng hồ là **mốc gốc**; số sớm hơn mốc gốc thành mốc gốc mới;
  số nhỏ hơn số trước vẫn ghi nhưng **Cần xem lại**; tháng đã chốt / năm đã lưu trữ thì báo lỗi ô đó.
- Một lần lưu tối đa 3 000 ô (một tháng × 30 đồng hồ ≈ 930 ô — thoải mái). Nhật ký ghi một dòng `meter.import` ("Bảng nhập 2026-01").
- Nhập năm 2026 nên đi **từ tháng cũ tới tháng mới** (01 → 12) và soát dòng *Tiêu thụ (tạm)* trước khi lưu.

### Cài bản d1.37 — chỉ app (không bắt buộc dán Code.gs, không migrate)
Máy chủ dùng lại cửa nhập Excel đã có (`meter.importCheck` / `meter.import`), Code.gs chỉ đổi số phiên bản.
1. Nhắn **"phát hành Checksheet"** (Claude đẩy app d1.37 lên `/CS/`).
2. Máy tính: Ctrl+Shift+R; iPhone: đóng hẳn app rồi mở lại. Tài khoản → Thông tin ghi `1.0.0-d1.37`.
3. (Tùy chọn, để Trạng thái hệ thống ghi đúng số bản) Sao lưu → dán Code.gs ở link
   `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/great-noether-xnlady/apps-script/Code.gs` → Phiên bản mới.
4. Điện nước → **Nhập bảng** → Theo ngày → tháng 01/2026 → điền → Lưu tất cả → kiểm Báo cáo → Điện nước tháng 01/2026.

## Phần AT — Bản 1.0.0-d1.38: Bảng *Theo tháng* xếp như sổ giấy

**Vì sao:** sổ của anh ghi theo **tháng tiêu thụ**: số *tháng 11/2026* là số đọc **đầu ngày 01/12/2026**, số *tháng 12/2026* đọc
**01/01/2027**. Bản d1.37 ghi hàng theo ngày đọc ("Đầu tháng 11" = đọc 01/11), nên dễ điền lệch lên một hàng.

**Nay bảng Theo tháng (cả năm) có 13 hàng:**
- **Số đầu năm 2026** — đọc 01/01/2026 (= số cuối tháng 12/2025; sổ tháng 1/2026 ghi ở cột *Ghi chép tháng trước*).
- **Tháng 1/2026** — đọc 01/02/2026 … **Tháng 11/2026** — đọc 01/12/2026 (= cột *Ghi chép tháng này* của sổ từng tháng).
- **Tháng 12/2026** — đọc 01/01/2027: hàng mờ *Nhập từ 01/01/2027*, tới ngày đó mới nhập được (chọn năm **2026**).
- Dưới mỗi ô có **tiêu thụ tháng** (vd `+152 409`) — so với cột *Tiêu thụ điện hàng tháng* của sổ.

**Nếu đã điền dở bằng bản d1.37** (số tháng N để ở hàng "Đầu tháng N"): mở lại bảng, các số sẽ nằm **lệch lên một hàng**
(vd 2 338 597 đứng ở *Tháng 10/2026*). Bấm **Xóa số đang điền** rồi điền / dán lại cho đúng hàng.
Nếu đã **lưu** rồi: báo Claude để dời các chỉ số đó sang ngày đúng.

Cài: chỉ app (đã phát hành 19/12/2026) — tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại);
Tài khoản → Thông tin ghi `1.0.0-d1.38`.

## Phần AU — Bản 1.0.0-d1.39: Báo cáo điện nước theo năm

**Vì sao:** anh muốn xem biểu đồ các tháng trong năm, không chỉ từng tháng.

**Dùng:** Báo cáo → **Điện nước** → bấm **Theo năm** (cạnh *Theo tháng*). Dùng **‹ ›** để đổi năm; lọc loại, khu vực, đồng hồ tổng như báo cáo tháng.
Mỗi loại (Điện, Nước) một trang A4:
- **Ô tóm tắt:** *Tiêu thụ năm* (cộng các tháng đủ số, ghi "11/12 tháng đủ số"), *Trung bình tháng*, *Tháng cao nhất*, *Năm trước*,
  *So với cùng kỳ năm trước* (chỉ so các tháng cả hai năm đều đủ số).
- **Biểu đồ 12 tháng** có số trên từng cột (cột đặc = đủ số, cột rỗng = thiếu một phần, tháng đang chạy chưa vẽ), đường *TB tháng*.
- **Bảng theo tháng:** từng đồng hồ (khi có 2–4 đồng hồ), Tổng, Năm trước, ± %, dòng **Cả năm**. Bấm **Tháng N** để mở báo cáo tháng đó.
- **Cân bằng tổng – nhánh** từ 01 tới hết tháng đã xong gần nhất (lọc một đồng hồ tổng → cân bằng **từng tháng**), **Chi tiết đồng hồ**, khối ký.
- **Tải PDF** (máy chủ dựng, kèm ảnh biểu đồ) và **Tải Excel** (sheet Tóm tắt, Theo tháng, Đồng hồ, Cân bằng).

**Cách tính:** *Tháng N* = lần đọc đầu tiên ngày **01/N** → lần đọc đầu tiên ngày **01 tháng sau** (như sổ ghi đầu tháng) — cùng số với báo cáo tháng.
Thiếu số đầu/cuối tháng thì tháng đó ghi **—**, không tính, không chia.

**Cài (máy chủ có đổi, không migrate):**
1. Mở `CS_MayChu_THAT` → **Sao lưu ngay** (Quản trị → Sao lưu).
2. Apps Script → tệp `Code.gs` → xóa hết, dán mã mới (link raw nhánh phiên) → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.39`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).

Nếu bấm *Theo năm* mà báo *Không có quyền* / lỗi chức năng: máy chủ chưa dán Code.gs d1.39 hoặc chưa *Phiên bản mới*.

## Phần AV — Bản 1.0.0-d1.40: Báo cáo năm gọn một tờ

**Vì sao:** PDF báo cáo năm ra 2 trang; anh muốn **một tờ**, logo to hơn, bảng theo tháng chia đôi 6 tháng mỗi bên.

**Đã đổi (PDF và bản xem trong app):**
- **Logo** không còn ở đầu trang mà nằm cạnh tiêu đề, to hơn (cột logo rộng theo tỷ lệ logo, logo ngang dài vẫn to). Ô phải: mã biểu mẫu, số, lập lúc; một dòng Năm · Khu vực · Người lập.
- **Bảng theo tháng chia hai nửa cạnh nhau:** tháng 1–6 bên trái, tháng 7–12 bên phải, dòng **Cả năm** cuối nửa phải. Trên iPhone hai nửa xếp trên – dưới.
  Khi có **3–4 đồng hồ** cùng năm trước, bảng bỏ cột *Năm trước / ± %* để vừa chia đôi (so với năm trước vẫn ở ô tóm tắt và trong Excel).
- Ô tóm tắt một hàng (5–6 ô), biểu đồ thấp hơn, bảng cân bằng / chi tiết đồng hồ đệm nhỏ, khối ký gọn. Nhiều đồng hồ thì biểu đồ tự thấp lại để vẫn một tờ;
  rất nhiều đồng hồ (khoảng trên 9 đồng hồ một loại) thì phần chi tiết đồng hồ có thể sang trang 2.
- Báo cáo tháng, Excel: không đổi.

**Cài (máy chủ có đổi, không migrate):**
1. Mở `CS_MayChu_THAT` → **Sao lưu ngay** (Quản trị → Sao lưu).
2. Apps Script → tệp `Code.gs` → xóa hết, dán mã mới (link raw nhánh phiên) → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.40`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Báo cáo → Điện nước → Theo năm → **Tải PDF**: mỗi loại một tờ.

PDF vẫn như cũ (logo nhỏ đầu trang, 2 trang) = máy chủ chưa dán Code.gs d1.40 hoặc chưa *Phiên bản mới*.

## Phần AW — Bản 1.0.0-d1.41: Biểu theo hệ + việc bảo dưỡng M&E trong biểu

> **Từ bản d1.42 đã bỏ kiểu gộp nhiều máy một biểu** (anh chọn *Bỏ kiểu gộp*): Báo cáo và Hồ sơ tháng in lại mỗi máy một tờ. Phần **việc bảo dưỡng M&E trong phần B vẫn giữ**. Biểu chung của cả hệ để lưu hồ sơ: xem **Phần AX** (Biểu mẫu trống).

**Vì sao:** anh muốn mỗi hệ thống **một biểu đầy đủ** để lưu hồ sơ: phần kiểm tra hằng ngày từ Checksheet **và các lần bảo dưỡng**. Ví dụ máy nén khí chỉ cần một biểu, không phải mỗi máy một tờ.

**Đã thêm:**
- **Biểu theo hệ:** các máy **cùng khu vực, cùng biểu** (ví dụ 4 máy nén khí cùng KB-01) gộp vào **một biểu**.
  - Mỗi hạng mục là một nhóm hàng, **mỗi máy một hàng**. Cột *Máy* ghi tên ngắn: phần khác nhau của tên, ví dụ "01", "02"; tên trùng hoặc quá dài thì ghi mã máy. Dòng dưới tiêu đề ghi tên ngắn ứng với mã + tên máy.
  - Tên hạng mục và tiêu chuẩn chỉ ghi ở hàng đầu nhóm. Máy có tiêu chuẩn riêng khác thì ghi ở hàng của máy đó.
  - Hàng *Người kiểm* và *Người bảo dưỡng* gộp tên của các máy trong ngày.
  - *Trưởng BP xác nhận* có ✓ khi mọi máy của hệ đã được xác nhận ngày đó.
  - Bảng *Bất thường* và *Lý do bỏ sót* có thêm cột *Máy*.
- **Phần B có cả việc bảo dưỡng làm ở M&E** (đọc từ app M&E, như báo cáo *Kế hoạch – Thực hiện*):
  - Mỗi kế hoạch bảo trì của máy là một hàng, nối số thứ tự B (ví dụ B4), cột tiêu chuẩn ghi "Tháng · M&E KH-0007".
  - Ô trắng = ngày kế hoạch, **✓ = ngày làm**, **–** = quá hạn hoặc bỏ, **⊘** = đã hủy.
  - Người làm bên M&E có trong hàng *Người bảo dưỡng*. Chú giải ghi tên ngắn ứng với họ tên kèm "(M&E)".
  - Áp dụng cho **cả phiếu một máy**.
  - Việc M&E của máy in vào **biểu chính** của máy: biểu theo ngày/ca đầu tiên. Biểu tuần/tháng thì in thành bảng danh sách cuối phiếu.
  - M&E không trả lời: phiếu ghi một dòng *Chưa đọc được lịch bảo dưỡng M&E*, phần còn lại vẫn in bình thường.

**Tải ở đâu:**
- **Báo cáo → Thiết bị**: ô chọn thiết bị có nhóm **"Theo hệ — mỗi biểu một tờ"** (chỉ hiện khi có từ 2 máy cùng biểu, cùng khu vực).
  - Chọn hệ (ví dụ *KB-01 · Máy nén khí (4 máy)*) → chọn tháng → **Tải PDF biểu theo hệ**.
  - Màn hình xem trước từng máy, và cuối trang có bảng *Bảo dưỡng làm ở M&E trong tháng*.
  - Biểu theo hệ chỉ có PDF. Excel vẫn tải theo từng máy.
- **Báo cáo → Hồ sơ tháng**: ô **"Mỗi hệ thống một biểu"** **bật sẵn**. Cả tập in mỗi hệ một mục; mục lục ghi tên biểu và các máy của hệ.
  - Bỏ tick thì in mỗi máy một mục như trước.
- Một hệ gộp tối đa 40 máy. Hồ sơ tháng tự chia phần; báo cáo một hệ quá 40 máy thì báo lỗi, khi đó chọn khu vực hoặc in từng máy.

**Lưu ý:** biểu gộp nhiều máy dài hơn phiếu một máy. Ví dụ 4 máy nén khí × 10 hạng mục khoảng **2 trang A4 ngang**, vì mỗi máy một hàng.

**Cài (máy chủ có đổi, không migrate):**
1. Mở `CS_MayChu_THAT` → **Sao lưu ngay** (Quản trị → Sao lưu).
2. Apps Script → tệp `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/festive-mendel-w28281/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.41`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Báo cáo → Thiết bị → chọn hệ máy nén khí → **Tải PDF biểu theo hệ**.

Nếu tải PDF biểu theo hệ mà ra phiếu một máy hoặc báo lỗi, thì máy chủ chưa dán Code.gs d1.41 hoặc chưa làm *Phiên bản mới*.
Nếu PDF không có hàng M&E, kiểm tra: tháng đó M&E có kế hoạch cho máy không, và Trạng thái hệ thống dòng *Lịch bảo dưỡng M&E* có OK không.

**Mã biểu mẫu:** số *BC-…* trên phiếu là **số phiếu in** (mỗi lần in một số mới), không phải mã biểu.
Muốn in mã biểu (ví dụ KB-01) trên phiếu: **Mẫu** → mở biểu → **Sửa** → ô **Mã biểu mẫu** → **Lưu**. Các biểu KB-01…12 đang để trống ô này.

## Phần AX — Bản 1.0.0-d1.42: Biểu mẫu trống + bỏ kiểu gộp

**Vì sao:** anh cần **biểu mẫu chung của mỗi hệ** (ví dụ hệ máy nén khí dùng biểu KB-01), có mã biểu, **đầy đủ** để lưu bộ biểu mẫu ISO, **chỉ chưa ghi số liệu các ngày**. Bản d1.41 gộp số liệu nhiều máy vào một biểu — không đúng ý anh, nên đã bỏ.

**Đã thêm — Báo cáo → thẻ "Biểu mẫu trống":**
- Mỗi biểu đang dùng một dòng: mã biểu, tên biểu, tần suất, số hạng mục kiểm tra / bảo dưỡng, số thiết bị đang dùng biểu → nút **Tải biểu mẫu**.
- Vào nhanh từ **Mẫu checksheet** → nút **Biểu mẫu trống**.
- PDF A4 ngang, như biểu giấy, chưa ghi số liệu:
  - **Hàng tiêu đề:** logo công ty, tên biểu Việt / Trung, **Mã biểu mẫu**, **Phiên bản** (lần sửa mẫu), **Tần suất**.
  - **Ô ghi tay:** Thiết bị, Khu vực, Tháng.
  - **Bảng:** đủ hạng mục phần A (kiểm tra) kèm tiêu chuẩn Việt / Trung, rồi phần B (bảo dưỡng định kỳ, B1…) kèm **chu kỳ**. Cột ngày 1–31 để trống (biểu tuần: W1–W5; biểu tháng: T1–T12). Có các hàng *Người kiểm*, *Người bảo dưỡng*, *Trưởng BP xác nhận*.
  - **Cuối trang:** cách ghi + ký hiệu (✓ ✗ △ ○ ● B…), dòng *Áp dụng cho* (các máy đang dùng biểu), bảng *Bất thường và xử lý* trống 3 dòng, ô ký *Người kiểm tra / Trưởng bộ phận*.
  - **Trang sau:** *Hướng dẫn kiểm tra từng hạng mục* (tiêu chuẩn và cách kiểm tra hai thứ tiếng, chu kỳ).
- Ô **"Tháng in trên biểu"**:
  - Để trống: dùng được cho tháng nào cũng được.
  - Chọn tháng: biểu ghi sẵn tháng và thứ dưới số ngày (Chủ nhật chữ đỏ). Ô xám là ngày nghỉ, và ở phần B là ngày không có lịch bảo dưỡng.
- Tải biểu mẫu **không cấp số BC-…** (không phải phiếu in số liệu).

**Mã biểu:** biểu chưa có mã thì trên PDF ô *Mã biểu mẫu* để trống ghi tay, và trong danh sách hiện nhãn vàng *chưa có mã biểu*. Điền mã: **Mẫu checksheet** → mở biểu → **Sửa** → ô **Mã biểu mẫu** (ví dụ KB-01) → **Lưu**. Các biểu KB-01…12 đang để trống ô này.

**Đã bỏ (kiểu gộp d1.41):** nhóm *Theo hệ* ở Báo cáo → Thiết bị, và ô *Mỗi hệ thống một biểu* ở Hồ sơ tháng. Phiếu từng máy và Hồ sơ tháng **vẫn có việc bảo dưỡng M&E ở phần B**.

**Cài (máy chủ có đổi, không migrate):**
1. Mở `CS_MayChu_THAT` → **Sao lưu ngay** (Quản trị → Sao lưu).
2. Apps Script → tệp `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/festive-mendel-w28281/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.42`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Báo cáo → **Biểu mẫu trống** → KB-01 → **Tải biểu mẫu**.

Không thấy thẻ *Biểu mẫu trống* = máy chủ chưa dán Code.gs d1.42 hoặc chưa làm *Phiên bản mới* (thẻ chỉ hiện khi máy chủ có chức năng này).

## Phần AY — Bản 1.0.0-d1.43: Biểu mẫu trống gọn một trang + mã biểu tự động

**Vì sao:** anh báo biểu mẫu trống bị **tràn sang trang 2** (ô ký nằm trang sau), và muốn **có mã biểu cho các biểu**, sau này thêm biểu cũng **tự có mã**.

**Đã sửa — gọn một trang:**
- Bảng hạng mục được dành chỗ hẹp hơn. Trước đây Google giãn hàng cho kín chỗ nên đẩy ô ký sang trang 2.
- Chữ trong bảng nhỏ lại (6–7 pt) với biểu dài. Ô kiểm vẫn đủ chỗ ghi tay.
- Bảng bất thường còn 2 dòng trống.
- Ô ký bỏ dòng tên in sẵn: ký và ghi tên tay.

**Mã biểu tự động:**
- Biểu của bộ soạn sẵn lấy đúng khóa của bộ: **KB-01…KB-12** (biểu kiểm tra & bảo dưỡng), **HN-01…** (bộ hằng ngày). Biểu ISO giữ mã **BM-CĐ-…** như cũ.
- Biểu anh **tự tạo**: để trống ô *Mã biểu mẫu* → app cấp **KB tiếp theo** (ví dụ KB-13). Tự ghi mã thì giữ mã anh ghi.
- Biểu **đã có từ trước** mà chưa có mã: **Báo cáo → Biểu mẫu trống** → bấm **Tự điền mã biểu (N biểu)**. Cần Trưởng bộ phận trở lên; chỉ điền biểu đang dùng.
- Đổi mã bất cứ lúc nào: Mẫu checksheet → mở biểu → Sửa → Mã biểu mẫu.
- Lưu ý: mã biểu cũng được gửi sang app ISO (ngày có hồ sơ). Mã KB-xx chưa có trong danh mục ISO thì app ISO chỉ bỏ qua.

**Cài (máy chủ có đổi, không migrate):**
1. Mở `CS_MayChu_THAT` → **Sao lưu ngay** (Quản trị → Sao lưu).
2. Apps Script → tệp `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/festive-mendel-w28281/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.43`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Báo cáo → **Biểu mẫu trống** → **Tự điền mã biểu** → tải lại KB-01: ô Mã biểu ghi KB-01, cả biểu một trang.

## Phần AZ — Bản 1.0.0-d1.44: Báo cáo tháng không còn lẫn biểu đã ngừng gán

**Vì sao:** anh báo báo cáo tháng của **TB-0014 Bình tích khí #2** ra cả bảng **Máy phát dự phòng – chạy thử không tải (MS-0010, BM-CĐ-07-06)**, trong khi máy chỉ đang kiểm biểu *Bình tích khí – kiểm tra hằng ngày* (KB-04).

**Nguyên nhân:** máy này từng được gán biểu máy phát (gán nhầm) rồi **ngừng gán**. Danh sách Thiết bị chỉ tính gán đang dùng nên đúng, nhưng Báo cáo / Bảng tháng / PDF vẫn đưa cả gán đã ngừng vào, kể cả khi tháng đó không có lượt kiểm nào của biểu ấy.

**Đã sửa:**
- Báo cáo (xem trước, PDF, Excel) và Bảng tháng chỉ có biểu **đang gán** cho máy, hoặc biểu **có lượt kiểm trong tháng** (tháng cũ đã kiểm theo biểu đó vẫn in đủ để giữ hồ sơ). Cùng quy tắc với Hồ sơ tháng.
- Ô chọn mẫu ở Báo cáo chỉ liệt kê biểu đang gán.
- Ô *Mã biểu mẫu* trên PDF của TB-0014 chỉ còn **KB-04**; *Lượt kiểm* đếm lại theo đúng biểu.

**Cài (máy chủ có đổi, không migrate):**
1. Mở `CS_MayChu_THAT` → **Sao lưu ngay** (Quản trị → Sao lưu).
2. Apps Script → tệp `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/practical-rubin-q3doff/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.44`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Báo cáo → chọn TB-0014 → tháng 12/2026: chỉ còn bảng Bình tích khí.

## Phần BA — Bản 1.0.0-d1.45: Biểu mẫu trống — bảng to hơn, chữ ký sát cuối trang, lề trên/dưới sát mép

**Vì sao:** anh gửi ảnh biểu trống KB-02 Máy sấy hấp thụ: bảng nhỏ, dưới khối ký còn trống gần 1/4 trang. Anh muốn ưu tiên phần bảng to ra, chữ ký sát mép dưới, lề trên/dưới sát mép nhất — cho **tất cả các biểu** (Báo cáo → Biểu mẫu trống).

**Đã sửa (chỉ biểu mẫu trống; báo cáo tháng, Hồ sơ tháng không đổi):**
- Lề trên và lề dưới **12 pt (≈ 4,2 mm)** thay 28 pt (≈ 1 cm). Lề trái/phải giữ nguyên.
- Phần dành cho bảng tính lại theo số đo trên PDF thật của anh: bảng **giãn kín chỗ còn lại của trang**, hàng hạng mục cao hơn khoảng 25–30 % (KB-02: hàng ~15 pt → ~19 pt); biểu ít hạng mục thì chữ to hơn. Khối ký xuống sát cuối trang (chừa khoảng 12 pt dự phòng để không sang trang 2).
- Đoạn trống Google tự thêm sau khối ký được thu nhỏ, để không đẩy ra một trang trắng.

**Cài (máy chủ có đổi, không migrate):**
1. Mở `CS_MayChu_THAT` → **Sao lưu ngay** (Quản trị → Sao lưu).
2. Apps Script → tệp `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/zen-carson-f3o3wg/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.45`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Báo cáo → Biểu mẫu trống → tải KB-02 (và một biểu theo ca nếu có): bảng to hơn, ô ký ở cuối trang, **vẫn một trang**. Nếu biểu nào sang trang 2 hoặc có trang trắng: chụp ảnh gửi Claude (chỉnh số dự phòng).

## Phần BB — Bản 1.0.0-d1.46: Rà soát phiên 1 — sửa 6 lỗi

**Vì sao:** rà soát cả app theo `LO_TRINH_RA_SOAT.md`, thấy 6 lỗi mà bộ test cũ chưa bắt được. Mỗi lỗi nay có test riêng.

**Đã sửa:**
- **Tuần nối hai tháng** (KB-09 máy phát chạy thử kiểm 29/12 = tuần W53): Bảng tháng, báo cáo PDF/Excel, Hồ sơ tháng của **cả hai tháng** đều thấy lượt kiểm, dòng Không đạt và lý do bỏ sót của tuần đó. Trước đây tháng kia báo bỏ sót "–".
- **Không đạt đã xử lý** không hiện lại ở Chờ xử lý khi người khác ghi thêm mục vào phiếu. Sửa kết quả hoặc ghi chú của chính mục đó thì vẫn báo mới.
- **M&E trả danh sách trống hoặc thiếu quá nửa** số máy (hay khu vực) đang dùng: không ngừng máy nào, Trạng thái hệ thống → Kết nối M&E báo đỏ kèm số máy thiếu, giờ sau thử lại. Bấm tay *Cập nhật từ M&E* thì app hỏi lại; chọn **Vẫn cập nhật** mới ngừng.
- **Đổi tần suất** biểu đã có lượt kiểm hoặc lý do bỏ sót: không cho, báo ngay dưới ô Tần suất. Cần tần suất khác thì tạo biểu mới, gán biểu mới rồi ngừng gán biểu cũ. Biểu chưa kiểm lần nào vẫn đổi được.
- **Hai người ghi lý do cho cùng một kỳ:** người sau thấy lý do đã có, không thành hai dòng.
- **Mẫu rất dài** (khoảng 60 hạng mục có cách kiểm): lưu xong không còn báo "Lỗi máy chủ".

**Cài (máy chủ có đổi, không migrate):**
1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. `CS_MayChu_THAT` → Apps Script → `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/quirky-bell-3uooio/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.46`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Thử nhanh: Mẫu → mở một biểu đang dùng → đổi Tần suất → Lưu → phải báo *Biểu đã có lượt kiểm theo tần suất cũ…* (chưa lưu gì).

**Lưu ý:** lý do trùng hoặc bất thường trùng đã sinh ra trước bản này vẫn còn trong dữ liệu. Bất thường trùng thì xử lý ở Chờ xử lý như thường.

## Phần BC — Bản 1.0.0-d1.47: Rà soát phiên 2 — Lưu và đồng bộ

**Vì sao:** phiên 2 của `LO_TRINH_RA_SOAT.md` rà phần ghi dữ liệu, mất mạng, hàng chờ, ảnh, nhiều máy cùng dùng. Lỗi nào cũng dựng lại được bằng test trước khi sửa. Phần lớn chỉ xảy ra khi Google hoặc app **bị ngắt đúng lúc đang ghi**, nên ít gặp nhưng mất dữ liệu.

**Đã sửa ở máy chủ:**
- **Lưu phiếu/mẫu dài bị ngắt giữa chừng** rồi gửi lại: không còn kẹt mãi, máy khác vẫn nhận được.
- **Hai phiếu cho một kỳ** hoặc **mất bản sửa của người khác** khi phiếu bị ngắt được gửi lại muộn: nay kiểm lại như lần gửi mới.
- **Ảnh đã lưu** không bị đưa vào thùng rác khi bước cuối bị lỗi.
- **Tải dữ liệu lần đầu** (nhiều trang) không sót hồ sơ khi có người thêm/xóa đúng lúc đó; không lặp mãi khi bảng đọc chậm.
- **Đồng hồ điện nước đổi khu vực:** người của khu vực mới thấy ngay, khu vực cũ không còn thấy.

**Đã sửa ở app:**
- Một phiếu bị lỗi máy chủ **không chặn** các phiếu sau.
- Còn phiếu chờ gửi mà app đang mở: **tự gửi lại** mỗi phút (lỗi tiếp thì giãn dần tới 15 phút; đang gõ thì để yên). Mở bằng PIN lúc máy chủ chậm cũng tự nối lại.
- **Ảnh vừa chụp trong phiếu** nằm trong nháp: iPhone tắt app hay app lên bản mới thì ảnh còn.
- Mở lại phiếu vừa lưu để sửa trong lúc bản trước đang gửi: không mất bản sửa, không báo xung đột với chính mình.
- Bộ nhớ điện thoại lỗi hoặc đầy, app bị tắt lúc đang tải: dữ liệu cũ trên máy còn nguyên, có báo lỗi rõ.
- Hồ sơ quá số ngày giữ (40 ngày, chỉ số 45 ngày) được dọn khỏi điện thoại mỗi ngày. Máy chủ vẫn giữ đủ.
- Đồng bộ đúng lúc nửa đêm hoặc đồng hồ điện thoại bị chỉnh lùi: không lệch ngày, ảnh không đi trước phiếu.

**Cài (máy chủ có đổi, không migrate):**
1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. `CS_MayChu_THAT` → Apps Script → `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/focused-tesla-d9gwba/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.47`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Thử nhanh trên iPhone: mở một phiếu, chụp một ảnh, **đừng bấm Lưu**, đóng hẳn app rồi mở lại phiếu đó → vẫn ghi *1 ảnh*.

## Phần BD — Bản 1.0.0-d1.48: Rà soát phiên 3 — Phiếu kiểm hằng ngày

**Vì sao:** phiên 3 của `LO_TRINH_RA_SOAT.md` rà phiếu kiểm, mẫu, tiêu chuẩn riêng, ca/tuần/tháng và bảo dưỡng trong biểu. Lỗi nào cũng dựng lại được bằng test trước khi sửa.

**Đã sửa — phiếu kiểm:**
- **Đổi tiêu chuẩn riêng của máy sau khi đã kiểm:** mục đã chấm giữ tiêu chuẩn lúc kiểm. Trước đây ai ghi thêm vào phiếu thì mục cũ bị chấm lại theo số mới, đang Đạt thành Không đạt. Mục còn trống thì theo tiêu chuẩn mới.
- **Nháp cũ đè số của người khác:** đang gõ dở một phiếu, người khác lưu phiếu đó, mở lại thì chỉ giữ ô mình đã gõ; số người kia vừa sửa giữ nguyên.
- **Mẫu thêm hạng mục khi phiếu còn chờ gửi:** mở lại điền mục mới rồi lưu, mục mới không mất.
- **Số có hơn 3 chữ số lẻ** (kết quả đo và tiêu chuẩn): mở ra lưu lại không bị làm tròn.
- **Mục chỉ có ghi chú** không bị ẩn khi mở lại phiếu.
- **Xoay máy đúng lúc vừa sang ca mới:** vẫn ở phiếu đang ghi, không nhảy sang phiếu ca sau.

**Đã sửa — bảo dưỡng trong biểu:**
- Thêm phần bảo dưỡng vào mẫu **sau khi phiếu hôm nay đã lưu:** phiếu đó có phần bảo dưỡng và ghi được. Trước đây trang Hôm nay báo có việc mà mở phiếu không thấy.
- Việc **máy này không có** (bỏ ở Tiêu chuẩn riêng): không đếm ở Hôm nay, không tính vào Kế hoạch – Thực hiện.
- Việc chỉ mới ghi chú, chưa chọn kết quả: vẫn là chưa làm.
- Báo cáo Kế hoạch – Thực hiện: việc cuối tháng 12 chưa làm không bị tính là "làm muộn" nhờ lần làm đầu tháng 01 năm sau.

**Đã sửa — ca, kỳ, máy, mẫu:**
- **Bớt ca** (ở Quản trị hoặc ở mẫu) khi điện thoại còn phiếu ca đó chưa gửi: phiếu kiểm trước lúc đổi vẫn vào. Bảng tháng và PDF không ghi "bỏ sót" cho ca đó ở các ngày sau lần kiểm cuối.
- **Biểu theo tháng / theo tuần bỏ sót:** Chờ xử lý có nút **Kiểm bù** khi ngày cuối kỳ còn trong hạn ghi bù (7 ngày).
- **Máy ngừng bên M&E rồi dùng lại:** tính kỳ từ ngày dùng lại, những ngày ngừng không thành bỏ sót hay bảo dưỡng quá hạn. Các ngày bỏ sót trước lúc ngừng cũng không còn báo.
- **Đang sửa mẫu dở** mà lưu Lịch bảo dưỡng hoặc gán thêm máy: phần đang sửa còn nguyên.

**Cài (máy chủ có đổi, không migrate):**
1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. `CS_MayChu_THAT` → Apps Script → `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/vigilant-shannon-wn6kw8/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.48`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Thử nhanh trên máy tính: Mẫu → mở một biểu có bảo dưỡng → gõ thêm vài chữ ở *Ghi chú* (chưa Lưu) → sửa lịch một việc bảo dưỡng rồi Lưu lịch → chữ vừa gõ vẫn còn. Bấm **Hủy** để không đổi mẫu; nhớ trả lại lịch bảo dưỡng nếu đã đổi.

## Phần BE — Bản 1.0.0-d1.49: Rà soát phiên 4 — Việc của Trưởng bộ phận

**Vì sao:** phiên 4 của `LO_TRINH_RA_SOAT.md` rà Chờ xử lý, xác nhận ngày, chốt/mở khóa tháng, chuẩn bị năm và lưu trữ năm. Lỗi nào cũng dựng lại được bằng test trước khi sửa.

**Đã sửa — chốt tháng:**
- **Biểu tuần nối hai tháng** (ví dụ 28/12–03/01) khi tháng 12 đã chốt: bản in lại tháng 12 giữ nguyên như lúc chốt. Lượt kiểm, lý do, cách xử lý ghi sau đó chỉ vào tháng 01.
- Lượt tuần đó **đã in trong tháng 12** rồi mới chốt thì chỉ xem. Muốn sửa phải mở khóa tháng 12.
- Tuần đó bỏ sót: vẫn hiện ở Chờ xử lý để ghi lý do. Trước đây biến mất.
- **Máy chuyển khu vực** (đổi bên M&E) sau khi tháng cũ đã chốt: tháng đó vẫn khóa, vẫn in *Bản chốt*, vẫn nằm trong hồ sơ khu vực cũ. Trước đây máy đó sửa lại được tháng đã ký.
- Máy chuyển khu vực sau khi **xác nhận ngày**: ngày đó vẫn khóa sửa, bản in vẫn có ✓.
- **Bớt ca hoặc đổi giờ ca** sau khi chốt: bản in lại vẫn đủ các ca như lúc chốt (áp dụng cho tháng chốt từ bản này).
- **Chốt tháng lúc 00:00–06:00 ngày 01:** chưa cho chốt, vì ca đêm của ngày cuối tháng còn đang kiểm. Từ giờ vào ca đầu thì chốt được.

**Đã sửa — Chờ xử lý:**
- **Một khu vực đã chốt tháng:** người phụ trách nhiều khu vực vẫn xác nhận ngày được cho các khu vực còn lại. Trước đây bị chặn cả ngày, việc nằm mãi trong danh sách.
- **Đã ghi lý do bỏ sót, sau đó phiếu gửi muộn mới về:** kỳ đó là đã kiểm, bản in không còn ghi ở *Lý do bỏ sót*.
- Phiếu bị máy chủ từ chối không còn che kỳ bỏ sót.
- Nhắc xếp lịch bảo dưỡng năm mới: bỏ qua biểu chỉ còn gán cho máy đã ngừng.

**Đã sửa — lưu trữ năm** (lần đầu dùng: năm 2026, từ 01/01/2028):
- Không đạt chưa xử lý của năm đã lưu trữ: xử lý được, không kẹt ở Chờ xử lý.
- Tệp lưu trữ giữ nguyên chữ: kỳ `2026-12`, mã `007`, ghi chú bắt đầu bằng dấu `=`. Trước đây Google tự đổi thành ngày, số hoặc công thức.
- Nhắc *tháng chưa in đủ Hồ sơ tháng*: tháng mới in một biểu, hoặc mới in một khu vực, vẫn được nhắc.

**Cài (máy chủ có đổi, không migrate):**
1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. `CS_MayChu_THAT` → Apps Script → `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/amazing-brown-s1p3j4/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.49`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Thử nhanh: Báo cáo → Hồ sơ tháng → chọn một tháng đã chốt → bản in lại vẫn ghi *Bản chốt* và số liệu như bản đã ký.

## Phần BF — Bản 1.0.0-d1.50: Rà soát phiên 5 — Báo cáo và bản in

**Vì sao:** phiên 5 của `LO_TRINH_RA_SOAT.md` rà báo cáo máy, Hồ sơ tháng, biểu mẫu trống, Kế hoạch – Thực hiện và Excel, đối chiếu với 3 PDF thật. Lỗi nào cũng dựng lại được bằng test trước khi sửa.

**Đã sửa — bản in PDF:**
- **Chữ nghiêng lan sang bảng và khối ký** (thấy ở PDF thật): chỉ dòng chú thích còn nghiêng.
- **Số nhỏ bị làm tròn:** tiêu chuẩn 0,00125 trước đây in thành 0,001. Giờ in đủ số đã gõ, cả trên app.
- **Hai người trùng chữ cuối tên** (ví dụ cùng tên Nam): ô người kiểm ghi `V.Nam`, `H.Nam`, chú giải ghi theo.
- **Việc bảo dưỡng nằm trong biểu tuần / biểu tháng:** trước đây PDF không in, giờ có phần B.
- **Lý do bỏ sót** xếp theo ngày.
- Máy có gán cũ đã ngừng rồi gán lại đúng biểu đó: bảng lấy gán đang dùng, không mất dấu bỏ sót.

**Đã sửa — Hồ sơ tháng:**
- Dựng dở bị ngắt rồi chạy tiếp: không còn nửa phiếu thừa trong tập.
- Trang mục lục: máy có nhiều biểu, trong đó có biểu kèm bảo dưỡng, thì số đã kiểm, bỏ sót, chưa xử lý thẳng hàng với đúng biểu của nó. Trước đây bị lệch dòng.
- Số thiết bị xem trước khớp với tập in ra, kể cả máy đã chuyển khu vực sau khi chốt.

**Đã sửa — Kế hoạch – Thực hiện:**
- Đợt bảo dưỡng trước ngày gán máy, hoặc của máy / biểu đã ngừng: không còn tính là *chưa làm*. Đợt đã làm vẫn giữ.
- Đổi năm lúc đang tải: nhận ngay lựa chọn mới.

**Đã sửa — màn Báo cáo và Excel:**
- Bấm chuyển tháng nhanh: số của tháng trước về muộn không đè lên tháng đang xem.
- Đang lọc một biểu rồi mở máy khác: không còn ra trang trống.
- Lọc một biểu: bất thường, số Không đạt, người kiểm chỉ của biểu đó, như PDF.
- Excel: kỳ bỏ sót đã ghi lý do hiện `–` như PDF (trước để trống); bất thường xếp theo ngày.
- Phần B trên app và Excel cùng số thứ tự với PDF: chỉ hiện việc có lịch hoặc đã làm trong tháng.

**Cài (máy chủ có đổi, không migrate):**
1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. `CS_MayChu_THAT` → Apps Script → `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/adoring-pasteur-mm582p/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.50`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Thử nhanh: Báo cáo → chọn một máy → **Tải PDF** → chữ trong bảng và khối ký đứng thẳng, chỉ dòng chú thích nghiêng.

## Phần BG — Bản 1.0.0-d1.51: Rà soát phiên 6 — Điện nước, nhập số

**Vì sao:** phiên 6 của `LO_TRINH_RA_SOAT.md` rà đồng hồ, chỉ số, số ước lượng, bảng nhập, thay đồng hồ và Excel điện nước. Lỗi nào cũng dựng lại được bằng test trước khi sửa.

**Đã sửa — chỉ số và số ước lượng:**
- **Số đọc thật trái với số ước lượng:** trước đây ghi số thật nhỏ hơn số ước lượng trước đó thì *số thật* bị *Cần xem lại*. Giờ số thật được dùng, số ước lượng chuyển thành *Cần xem lại*. Màn ghi chỉ số báo trước việc này. Số của tháng đã chốt giữ nguyên.
- **Nhập bù số cũ hơn lần đọc đầu tiên** của đồng hồ thêm không kèm chỉ số ban đầu: trước đây bị từ chối hoặc xếp sai, giờ thành mốc gốc mới.
- **Dời nhiều chỉ số** gồm cả mốc gốc: các số còn lại xét theo mốc gốc mới.
- **Hủy hoặc dời chỉ số mới nhất** của đồng hồ đã lâu không đọc: điện thoại khác nhận lại đúng số trước đó.
- **Bấm Lưu hai lần liền nhau:** chỉ ghi một số, không còn bản trùng kẹt ở *Nháp chờ gửi*.
- **Gợi ý số ước lượng** giữ số lẻ (nước 10,2 → 10,4 gợi ý 10,3, trước đây ra 10).
- **Sửa chỉ số** gõ `12.345`: app hỏi lại là 12 345 hay 12,345.

**Đã sửa — thay đồng hồ, đổi hệ số:**
- Trang đồng hồ vừa thay: *Tiêu thụ giữa hai lần đọc* không còn ra số âm.
- Nhập bù cho ngày trước lúc đổi hệ số: tiêu thụ tạm tính theo hệ số cũ.
- Sửa số serial khi sự kiện đang chờ duyệt: duyệt xong không trả về serial cũ.
- Sự kiện có lúc trước lần đọc đầu tiên bị từ chối. Trước đây ghi được, làm giai đoạn bị ngược.
- Thay đồng hồ rồi lâu không đọc: máy tải mới nhận số mở của đồng hồ mới, không phải số chốt của đồng hồ cũ.
- *Xem thêm lịch sử*: không sót dòng khi số chốt và số mở cùng lúc, không mất các trang đã mở và số đang chọn khi màn vẽ lại.

**Đã sửa — sửa đồng hồ và tháng đã chốt:**
- **Chuyển đồng hồ sang khu vực khác** (sửa tay hoặc Excel): tháng đã chốt ở khu vực cũ vẫn khóa. Áp dụng cho lần chuyển từ bản này trở đi.
- Sửa tên đồng hồ khi khu vực đã ngừng bên M&E, hoặc đồng hồ tổng nằm ở khu vực khác: hai ô đó giữ nguyên, không bị xóa trống.
- Đồng hồ có hệ số ba số lẻ (ví dụ 1,155): sửa tên và lưu được.

**Đã sửa — bảng nhập chỉ số:**
- Đang lọc *Nước* mà bấm Lưu hoặc Xóa: số điện chưa lưu còn nguyên.
- Gõ xong đổi tháng ngay: số vừa gõ không mất.
- Đổi tháng nhanh: số của tháng trước về muộn không đè lên tháng đang chọn.
- Hủy một số ở trang đồng hồ rồi quay lại bảng: ô đó gõ được ngay.

**Đã sửa — Excel:**
- Ô chữ `12.345` hoặc `12,345` báo sai để anh sửa, không tự đoán. Số nhập dạng số của Excel, và số bắt đầu bằng 0 như `0,125`, không bị ảnh hưởng.
- Trưởng bộ phận xuất rồi nhập lại: đồng hồ tổng ở khu vực khác không bị xóa.
- Đổi *giờ đọc chung* sau khi xem trước: app xem trước lại theo giờ mới, không ghi theo giờ cũ.

**Cài (máy chủ có đổi, không migrate):**
1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. `CS_MayChu_THAT` → Apps Script → `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/youthful-heisenberg-707w2e/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.51`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Thử nhanh: Điện nước → Bảng nhập → gõ một số, đổi sang tháng khác rồi quay lại → số vừa gõ còn nguyên (bấm Xóa nếu không muốn ghi).

## Phần BH — Bản 1.0.0-d1.52: Rà soát phiên 7 — Điện nước, báo cáo

**Vì sao:** phiên 7 của `LO_TRINH_RA_SOAT.md` rà cách chốt kỳ, báo cáo tháng, báo cáo năm, thất thoát, biểu đồ và Excel điện nước. Lỗi nào cũng dựng lại được bằng test trước khi sửa. Số tháng, năm đã tính tay đối chiếu trong test (hệ số 40, thay đồng hồ, số ước lượng); app, PDF và Excel ra cùng một số.

**Đã sửa — đồng hồ thêm mới hoặc đã tháo:**
- **Đồng hồ đã ngừng dùng:** trước đây các tháng sau khi tháo vẫn bị báo *Thiếu số đo*, tổng tháng thành "thiếu một phần" và tổng năm mất các tháng đó. Đồng hồ tổng có một nhánh đã tháo thì cân bằng báo thiếu số mãi. Giờ đồng hồ đã tháo chỉ có mặt trong những tháng nó còn được đọc.
- **Đồng hồ mới:** đọc lần đầu sáng 01/11 thì chỉ có từ tháng 11, không làm tháng 10 thành thiếu số. Thêm nhánh mới không làm hỏng cân bằng của các tháng trước.
- **Đồng hồ tổng lắp sau các nhánh:** những tháng chưa có đồng hồ tổng thì tổng = cộng các nhánh.
- **Đồng hồ cấp giữa nằm ở khu vực khác:** đồng hồ cấp dưới của nó không bị cộng hai lần.
- Ô *Tháng trước*, cột *Năm trước* bằng đúng báo cáo của chính tháng đó, năm đó.

**Đã sửa — tháng đã chốt:**
- Sau khi chốt tháng, đổi đồng hồ tổng, ngưỡng thất thoát, cửa sổ chốt kỳ, mã biểu mẫu, ngừng dùng hoặc thêm đồng hồ **không làm đổi** báo cáo tháng đó. Chuyển đồng hồ sang khu vực khác thì tháng đã chốt vẫn in ở khu vực cũ.
- Cách xử lý thất thoát của tháng đã chốt không sửa được nữa dù đồng hồ tổng đã chuyển khu vực.
- Áp dụng cho tháng **chốt từ bản này trở đi**. Tháng đã chốt trước đó vẫn tính theo đồng hồ hiện tại; muốn giữ thì mở khóa rồi chốt lại.

**Đã sửa — màn báo cáo, biểu đồ, Excel:**
- Bấm lùi tháng nhanh: số của tháng trước về muộn không đè lên tháng đang chọn.
- Vừa ghi hoặc sửa chỉ số rồi mở lại báo cáo: thấy số mới ngay, trước đây phải đợi 1 phút.
- Xoay màn hình hoặc quay lại từ trang đồng hồ: giữ tháng và bộ lọc đang chọn.
- Nhãn trục biểu đồ đúng với vạch (trước đây 0,25 triệu ghi thành 0.3M, 0,025 ghi thành 0.03).
- Báo cáo năm đang chạy: ô *Tiêu thụ năm* không tô vàng khi các tháng đã qua đủ số. PDF năm: dòng *Cả năm* có ± %.
- Excel: ngày thiếu một phần có dấu `*`, đồng hồ có số ước lượng trong báo cáo năm có dấu `≈`, như trên app.
- Trang đồng hồ đã tháo: các kỳ sau khi tháo ghi *Ngừng dùng*, không ghi *Chưa có chỉ số*.

**Mẹo khi tháo đồng hồ giữa tháng:** tháng đó vẫn báo *thiếu số cuối kỳ*, vì app không tự đoán. Muốn tháng đó đủ số thì **trước khi bấm Ngừng dùng**, đợi sang ngày 01 tháng sau và ghi thêm một chỉ số đúng bằng số lúc tháo.

**Cài (máy chủ có đổi, không migrate):**
1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. `CS_MayChu_THAT` → Apps Script → `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/ecstatic-volta-f7mx96/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.52`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Thử nhanh: Báo cáo → Điện nước → bấm lùi hai tháng liền nhau → tiêu đề và số liệu cùng một tháng.

## Phần BI — Bản 1.0.0-d1.53: Rà soát phiên 8 — Đăng nhập, quyền, bảo mật

**Vì sao:** phiên 8 của `LO_TRINH_RA_SOAT.md` rà PIN, phiên đăng nhập, 4 cấp, khu vực phụ trách và cửa đọc cho app khác. Đã gọi thẳng máy chủ mọi thao tác bằng từng cấp và bằng người của khu vực khác; đã mở và bấm mọi màn với tên, ghi chú có mã HTML. Lỗi nào cũng dựng lại được bằng test trước khi sửa.

**Đã sửa — người dùng và khu vực:**
- **Người phụ trách một khu vực đã ngừng dùng bên M&E:** trước đây Quản trị chỉ sửa tên hay email rồi Lưu là khu vực đó mất; người chỉ có một khu vực đó thành **phụ trách mọi khu vực**. Giờ khu vực đã ngừng vẫn hiện trong ô chọn, ghi *(Ngừng dùng)*, giữ nguyên cho tới khi Quản trị bỏ tick.
- **Nhật ký thao tác:** Trưởng bộ phận có khu vực phụ trách trước đây thấy cả việc của khu vực khác (tên đồng hồ, chỉ số, lý do). Giờ chỉ thấy việc của khu vực mình, việc mình làm và việc dùng chung như sửa mẫu. Người không gán khu vực vẫn thấy hết. Việc lưu trữ năm chỉ Quản trị thấy.
- **Tài khoản đang bị khóa do nhập sai PIN:** có thêm nút **Khóa** để khóa hẳn ngay, không phải mở khóa trước.

**Đã sửa — PIN và đăng nhập:**
- **Cấp PIN tạm mà mất phản hồi giữa chừng:** trước đây app chỉ báo *đã lưu*, PIN cũ đã hết dùng mà không ai biết PIN mới. Giờ app báo rõ phải bấm **Cấp PIN tạm** lần nữa.
- Lời nhắc hạn PIN tạm nói đúng số giờ đang đặt ở Cấu hình (trước đây luôn ghi 72 giờ).
- **Máy dùng chung:** phiên người trước hết hạn, người khác đăng nhập ngay trong tab đó thì dữ liệu người trước được xóa trước. Trước đây nếu lần tải dữ liệu sau đó bị lỗi thì người sau thấy thiết bị của người trước.

**Đã sửa — máy chủ:**
- Một số tên thao tác lạ của JavaScript (như `constructor`) gửi thẳng tới máy chủ được trả lời "thành công". Không lấy được dữ liệu, nhưng giờ bị từ chối như mọi thao tác lạ khác. Mã khu vực kiểu đó, hoặc khu vực không có thật khi xác nhận ngày, chốt tháng cũng không còn được nhận.
- Lời báo lỗi hệ thống không còn kèm link và mã bảng tính, mã tệp mà Google hay chèn vào.

**Đã kiểm, không thấy lỗi:** thao tác dưới cấp đều bị từ chối, thao tác cần PIN đều hỏi PIN; người khu vực này không ghi, không đọc được hồ sơ khu vực khác; khóa người, đổi cấp, đổi khu vực, cấp PIN mới, thu hồi phiên có hiệu lực ngay ở lần gọi kế tiếp; sai PIN 5 lần khóa 15 phút; PIN tạm và phiên hết hạn đúng giờ; chữ người dùng nhập có mã HTML chỉ hiện thành chữ.

**Cài (máy chủ có đổi, không migrate):**
1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. `CS_MayChu_THAT` → Apps Script → `Code.gs` → xóa hết, dán mã mới từ link raw: `https://raw.githubusercontent.com/luongquangdao8386-ops/CS/claude/gallant-albattani-21hwu2/apps-script/Code.gs` → Lưu.
3. **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới → Triển khai.**
4. App: Tài khoản → Trạng thái hệ thống ghi `1.0.0-d1.53`.
5. Nói "phát hành Checksheet" để Claude đưa app lên `main`, rồi tải lại app (máy tính Ctrl+Shift+R, iPhone đóng hẳn rồi mở lại).
6. Xem lại một lần: Quản trị → **Người dùng**, cột *Khu vực phụ trách*. Ai đang ghi *mọi khu vực* mà đáng ra chỉ phụ trách một khu vực thì chọn lại.

## Phần BJ — Cài máy chủ tự động từ GitHub (không còn dán Code.gs)

**Kết quả:** anh nói "phát hành Checksheet", Claude đưa bản mới lên `main`, GitHub tự đưa `Code.gs` lên `CS_MayChu_THAT` và tạo phiên bản mới. Link /exec giữ nguyên. Không cần bật máy tính.

**Tình trạng:** đã lưu khóa, đã tự cài thật lần đầu (d1.54) 22/12/2026, không phải làm lại phần *Chuẩn bị một lần* (trừ khi thu hồi khóa hoặc đổi tài khoản Google).

**Tự bảo vệ:** trước khi cài thì kiểm đúng dự án Checksheet và đúng link THẬT; cài xong thì hỏi lại máy chủ xem đã đúng số bản chưa; không đúng thì tự quay lại bản cũ.

### Chuẩn bị một lần (làm trên máy tính, Chrome đăng nhập đúng tài khoản Google giữ `CS_MayChu_THAT`)

**Không gửi khóa, mật khẩu, link có chữ `code=` cho ai, kể cả qua chat với Claude.**

**Bước 1 — Cho phép sửa Apps Script từ ngoài:** mở `https://script.google.com/home/usersettings` → bấm **API Google Apps Script** (Google Apps Script API) → **Bật**.

**Bước 2 — Lấy khóa Google:**
1. Mở `https://shell.cloud.google.com/?show=terminal` (cửa sổ dòng lệnh của Google, miễn phí). Lần đầu thì đồng ý điều khoản, bấm **Continue / Authorize**, đợi hiện dòng có dấu `$`.
2. Dán cả dòng này rồi Enter (hỏi gì thì gõ `y`):
```bash
mkdir -p ~/cs && cd ~/cs && echo '{"scriptId":"x"}' > .clasp.json && echo '{"oauthScopes":["https://www.googleapis.com/auth/script.projects","https://www.googleapis.com/auth/script.deployments","https://www.googleapis.com/auth/userinfo.email"]}' > appsscript.json && npx -y @google/clasp@3.4.1 login --no-localhost --use-project-scopes
```
3. Bấm vào link dài vừa hiện → chọn tài khoản → **tick hết các ô quyền** (Google để trống sẵn, không tick thì khóa thiếu quyền) → **Tiếp tục / Cho phép**.
4. Trình duyệt báo *không truy cập được localhost*: **đúng như vậy**. Bấm vào thanh địa chỉ, chép cả địa chỉ, quay lại cửa sổ dòng lệnh, dán vào rồi Enter. Hiện *You are logged in as…* đúng tài khoản là được.
5. Dán dòng này để hiện khóa. Hiện *THIEU QUYEN* thì vào `https://myaccount.google.com/connections` → *clasp* → xóa quyền, rồi làm lại từ ý 2. Không thì chép cả dòng kết quả, từ dấu `{` đầu tới dấu `}` cuối:
```bash
node -e "const t=JSON.parse(fs.readFileSync(os.homedir()+'/.clasprc.json')),d=t.tokens.default;fetch('https://oauth2.googleapis.com/tokeninfo?access_token='+d.access_token).then(r=>r.json()).then(i=>{const s=i.scope||'';console.log(/script.projects/.test(s)&&/script.deployments/.test(s)&&d.refresh_token?JSON.stringify(t):'THIEU QUYEN - lam lai tu dau, tick het cac o')})"
```

**Bước 3 — Lưu vào GitHub:**
1. Mở `https://github.com/luongquangdao8386-ops/CS/settings/environments/new`, tên gõ đúng `THAT` → **Configure environment**.
2. Mục **Deployment branches and tags** → chọn **Selected branches and tags** → **Add deployment branch or tag rule** → gõ `main` → **Add rule**. Nhờ vậy chỉ bản đã phát hành mới dùng được khóa.
3. Mục **Environment secrets** → **Add environment secret**, thêm hai mục:
   - Tên `KHOA_GOOGLE`, nội dung là dòng vừa chép ở Bước 2.
   - Tên `ID_TAP_LENH`, nội dung lấy ở `CS_MayChu_THAT` → Apps Script → **Cài đặt dự án** (bánh răng) → **ID tập lệnh** → **Sao chép**.
4. Quay lại cửa sổ dòng lệnh, xóa khóa khỏi đó:
```bash
rm -rf ~/.clasprc.json ~/cs; clear
```

**Bước 4:** nhắn Claude "đã lưu khóa". Claude chạy lượt **kiem-tra** (chỉ xem, không đổi gì) để chắc là nối được.

### Từ đó về sau
- **Phát hành:** bấm **Sao lưu ngay** trong app, đợi *Đã kiểm chứng*, rồi nói "phát hành Checksheet". Claude đọc kết quả và báo lại.
- **Bản cần `migrateSchema`:** GitHub đưa mã lên rồi dừng, app vẫn chạy bản cũ. Anh mở Apps Script, chạy `migrateSchema`, rồi nói "đã migrate".
- **Tự chạy bằng điện thoại:** GitHub → repo CS → **Actions** → **Cài máy chủ THẬT** → **Run workflow** → chọn việc.
- **Dán tay như cũ vẫn được** bất cứ lúc nào.
- **Quay lại bản cũ bằng tay:** Apps Script → Triển khai → Quản lý bản triển khai → Sửa → chọn phiên bản trước → Triển khai.
- **Thu hồi khóa:** `https://myaccount.google.com/connections` → *clasp* → xóa quyền. Sau đó GitHub không cài được nữa, app vẫn chạy bình thường.

**Giữ khóa này như mật khẩu.** Nó không mở thẳng Drive hay Gmail, nhưng sửa và triển khai được **mọi** dự án Apps Script của tài khoản đó (cả M&E, ISO). Ai có khóa thì thay được mã máy chủ, tức là xem được dữ liệu trong app. Nghi bị lộ thì thu hồi ngay như trên.

## Phần BK — Bản 1.0.0-d1.54: Rà soát phiên 9 — Vận hành và tổng kết

**Vì sao:** phiên cuối của `LO_TRINH_RA_SOAT.md`, rà phần chạy ngầm: lấy thiết bị từ M&E, lịch M&E, sao lưu, cấu hình, dọn dữ liệu, dịch, nâng bản app. Lỗi nào cũng dựng lại được bằng test trước khi sửa.

**Mới — cách khôi phục từ bản sao lưu:** trước đây app chỉ biết sao lưu, chưa có cách lấy lại. Giờ có, và đã thử cả lượt trên máy chủ giả lập với điện thoại đang mở (chưa thử trên Google thật). Các bước ở mục **Khôi phục từ bản sao lưu** đầu tài liệu.

**Đã sửa — máy chủ:**
- **Sao lưu ngay bị kẹt:** bấm *Sao lưu ngay* rồi đổi thứ, giờ sao lưu thì bản đang chờ bị hủy, app báo *Đang chờ sao lưu* mãi và không bấm lại được.
- **Phiếu ghi dở:** Google lỗi đúng lúc đang ghi mà điện thoại gửi phiếu không mở lại thì máy khác không bao giờ thấy phiếu đó. Giờ máy chủ tự ghi nốt sau khoảng một giờ. Trong lúc đó có người khác sửa phiếu thì giữ bản sửa, không thành hai dòng Không đạt cho một mục.
- **Máy trùng dòng:** bấm *Cập nhật từ M&E* đúng lúc máy chủ tự lấy danh sách mỗi giờ thì máy mới bị thêm hai dòng.
- **Danh sách máy không tới điện thoại:** Google lỗi ngay sau khi ghi danh sách máy thì điện thoại vẫn giữ tên cũ.
- **Phiếu tháng 1 và tháng 12:** việc M&E kế hoạch tháng 12 mà làm sang tháng 1 (hoặc làm sớm hơn, từ tháng 12) giờ có ở phiếu của tháng đã làm.

**Đã sửa — nâng bản app:**
- *Phiên bản app tối thiểu* (Cấu hình) trước đây không ép được máy đang chạy bản cũ. Giờ gõ đủ số bản, ví dụ `1.0.0-d1.54`, là chặn đúng máy cũ hơn.
- Gõ số cao hơn bản đang chạy thì không lưu được. Trước đây lưu được, và mọi máy kể cả Quản trị bị chặn, không vào sửa lại được.
- App đang mở mà bị báo bản quá cũ thì tự lấy bản mới và chạy tiếp, phiếu chờ gửi giữ nguyên. Trước đây chỉ hiện lời báo.
- Máy mở app lần đầu rồi để đó: khi có bản mới, app tự tải lại. Trước đây lần đầu đó bị bỏ qua.

**Cài (máy chủ có đổi, không migrate):**
1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. Nói **"phát hành Checksheet"**. Đã phát hành 22/12/2026: GitHub tự cài lên máy chủ thật, lần đầu và đạt.
3. App: Quản trị → Trạng thái hệ thống ghi `1.0.0-d1.54`.

## Phần BL — Bản 1.0.0-d1.55: Video nền màn đăng nhập và màn chờ mở app

**Vì sao:** anh yêu cầu 23/12/2026: màn đăng nhập và màn chờ của Checksheet chạy video nền như app M&E bản 1.0.0-d4.68.

**Mới:**
- **Quản trị → Ảnh nền** có thêm thẻ **Video nền đăng nhập và màn chờ**: chọn tệp MP4 (tối đa 3 MB), xem trước, Lưu, nhập PIN. Có nút *Thay video khác* và *Bỏ video*.
- Có video thì **màn đăng nhập** và **màn chờ mở app** đều chạy video, không tiếng, lặp lại. Chưa có video thì vẫn dùng ảnh nền như trước.
- **Ô đăng nhập và ô chờ gọn lại, không che hình:** iPhone nằm dưới hình; máy tính là một thanh mỏng ở đáy màn hình.
- **Màn chờ chạy hết video ít nhất một lượt** rồi mới vào (tối đa 30 giây). Dữ liệu chưa tải xong thì video lặp lại; đã chạy hết một lượt thì tải xong là vào luôn. Người đang vội bấm **Vào ngay**.

**Riêng tư:**
- Video và ảnh cảnh đầu nằm riêng tư trên Drive của máy chủ, không có trong kho mã.
- Link máy chủ nằm trong kho mã công khai, nên máy chủ **chỉ gửi video cho người đã đăng nhập**. Vì vậy mỗi máy phải đăng nhập một lần rồi màn đăng nhập mới có video; trước đó hiện ảnh nền. Đăng xuất thì máy vẫn giữ video.

**Khi chỉ thấy ảnh đứng yên:** máy đang tắt hiệu ứng chuyển động, hoặc iPhone đang bật *Chế độ nguồn điện thấp*. Lúc đó app hiện cảnh đầu của video và không bắt chờ.
- Windows: Cài đặt → Trợ năng → Visual effects → bật *Animation effects*.
- iPhone: Cài đặt → Trợ năng → Chuyển động → tắt *Giảm chuyển động*.

**Cài (máy chủ có đổi, không migrate):**
1. App → Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay**, đợi *Đã kiểm chứng*.
2. Nói **"phát hành Checksheet"**. Đã phát hành 24/12/2026: GitHub tự cài lên máy chủ thật, đạt.
3. App: Quản trị → Trạng thái hệ thống ghi `1.0.0-d1.55`.
4. Quản trị → **Ảnh nền** → thẻ *Video nền đăng nhập và màn chờ* → **Chọn video** → xem trước → **Lưu** → nhập PIN.
5. Tắt hẳn app rồi mở lại: màn chờ chạy video. Đăng xuất để xem màn đăng nhập. Máy khác nhận video ở lần đồng bộ kế tiếp.

**Tệp video nên dùng:** MP4 (H.264), ngang 1920×1080, không tiếng, tối đa 3 MB. Phần quan trọng nằm giữa hình, vì iPhone cắt hai bên.

## Phần BM — Bản 1.0.0-d1.56: Tem QR đồng hồ — bỏ mã và khu vực

**Vì sao:** anh yêu cầu 24/12/2026 (ảnh tem DH-0002): bỏ mã đồng hồ và khu vực trên tem.

**Đổi:**
- Tem QR đồng hồ (Điện nước → In tem QR) chỉ còn: **mã QR**, loại đồng hồ, **tên Việt** và **tên Trung** in đậm. Không còn dòng mã (DH-…) và dòng khu vực (KV-…).
- Tên dài xuống được 2 dòng, vì giờ chỉ phân biệt các tem bằng tên. Dài hơn 2 dòng mới cắt "…".
- Dấu tiếng Việt trên tem không còn bị xén mép trên (trước đây "Đồng hồ" in ra thiếu dấu huyền).

**Không đổi:** nội dung mã QR, khổ giấy tem, vị trí tem trên trang. Tem cũ đã dán vẫn quét được, không phải in lại.

**Nên biết:**
- Hai đồng hồ trùng tên thì tem giống hệt nhau. Sửa tên cho khác nhau trước khi in.
- Tem hỏng không quét được thì tìm đồng hồ theo tên trong Điện nước (mã vẫn hiện trong app).

**Cài (chỉ app đổi, máy chủ chỉ đổi số bản, không migrate):**
1. Nói **"phát hành Checksheet"**. Đã phát hành 24/12/2026: GitHub tự cài lên máy chủ thật, đạt.
2. Máy tính: Ctrl+Shift+R. iPhone: tắt hẳn app rồi mở lại.
3. In thử một trang tem, quét thử bằng iPhone trước khi in nhiều.

## Phần BN — Bản 1.0.0-d1.57: Bấm lần nữa để bỏ tích; rời phiếu chưa Lưu là bỏ

**Vì sao:** anh yêu cầu 24/12/2026 (ảnh phiếu TB-0010): nút *Tất cả ✓* và *Máy dừng (B)* bấm lần nữa phải xóa tích; thoát phiếu mà chưa Lưu thì không giữ ô đã tích.

**Đổi trong màn Kiểm tra máy:**
- **Tất cả ✓** và **Máy dừng (B):** bấm lần 1 điền các mục còn trống, nút chuyển nền đậm. Bấm lần 2 bỏ các ô mang đúng ký hiệu của nút đó. Mục chọn khác (ví dụ ✗), số đo và ghi chú giữ nguyên.
- **Rời phiếu mà chưa bấm Lưu:** bỏ hết phần vừa tích, vừa gõ, vừa chụp. Rời phiếu là bấm ‹, bấm menu, mở Bảng tháng / Máy, đổi kỳ hoặc quét máy khác. Vào lại thấy phiếu trống, hoặc đúng bản đã lưu trước đó.
- Phần tích dở còn sót từ bản cũ không hiện lại nữa.

**Vẫn giữ khi phiếu chưa hề bị rời:** xoay máy, app bị tắt hoặc tải lại lúc phiếu đang mở (iPhone mở máy ảnh, app lên bản mới), hết phiên phải đăng nhập lại. App không phân biệt được iPhone tự tắt app với tự tay vuốt tắt app, nên vuốt tắt app lúc phiếu đang mở thì mở lại vẫn còn. Phần giữ này tự bỏ sau 12 giờ.

**Không đổi:** phiếu đã bấm Lưu lúc mất mạng vẫn nằm ở *Nháp chờ gửi* và tự gửi. Màn ghi chỉ số đồng hồ và Nhập bảng vẫn giữ số đang gõ khi rời màn.

**Cài (chỉ app đổi, máy chủ chỉ đổi số bản, không migrate):**
1. Nói **"phát hành Checksheet"**. Đã phát hành 24/12/2026: GitHub tự cài lên máy chủ thật, đạt.
2. iPhone: tắt hẳn app rồi mở lại. Máy tính: Ctrl+Shift+R.

## Phần BO — Bản 1.0.0-d1.58: Kế hoạch năm một tờ cho cả hệ máy, hồ sơ thực hiện từng máy

**Vì sao:** anh yêu cầu 24/12/2026. Tệp PDF tải ở app M&E không có ngày 8/1, vì ngày đó làm mục 1–2 và hai mục này ghi ở Checksheet. ISO cần một tệp đủ mọi mục như tờ Kế hoạch bảo trì năm.

**Ở đâu:** Báo cáo → **Kế hoạch – Thực hiện** → chọn năm → thẻ **Tải tệp lưu hồ sơ (PDF)**. Có hai loại tệp, đều có logo, mã biểu, chỗ ký.

| Tệp | Chọn gì | Trong tệp có gì |
| --- | --- | --- |
| **Kế hoạch năm** – một tờ chung cho cả hệ máy | Hệ máy (ví dụ KB-01 Máy nén khí) | Danh sách máy áp dụng; đủ mọi mục theo 12 tháng, ghi rõ mục nào làm ở Checksheet, mục nào làm ở M&E; bảng *Lịch theo ngày*, ví dụ `08: 1, 2` · `19: 1, 2, 3, 4` như tờ Word |
| **Hồ sơ thực hiện** – mỗi máy một tệp | Máy | Đủ mọi mục kèm kết quả từng tháng; bảng *Chi tiết từng lần* (ngày kế hoạch, ngày làm, người làm, số phiếu M&E); bất thường và cách xử lý; số BC-… |

**Dùng khi nào:**
- **Đầu năm** (và mỗi lần đổi lịch): tải Kế hoạch năm của từng hệ máy, in, ký, cất bìa.
- **Cuối năm hoặc khi ISO hỏi một máy:** tải Hồ sơ thực hiện của máy đó. Biểu kiểm tra & bảo dưỡng hằng tháng vẫn in theo Hồ sơ tháng như cũ.

**Nên biết:**
- Các máy cùng ngày thì chung một hàng. Máy nào có ngày khác thì tách hàng, ghi chữ đỏ *Chỉ máy: …*, và trong Lịch theo ngày số mục có dấu `*`. Muốn cả hệ một lịch thì sửa ngày cho giống nhau ở app M&E.
- Số mục: việc của bộ biểu KB giữ đúng số trên tờ Word; việc M&E điền vào các số còn trống theo chu kỳ (tháng → quý → 6 tháng → năm).
- Bước *Ghi số đo* của phiếu M&E không tính là một mục riêng.
- Tệp đếm số đợt theo từng mục. Màn hình đếm mỗi kế hoạch M&E là một việc, nên tổng số đợt trên màn có thể ít hơn vài đợt.
- App M&E không trả lời: tệp vẫn tải được nhưng in dòng đỏ *CHƯA CÓ PHẦN VIỆC M&E* và app cảnh báo. Đừng ký tệp này. Bấm **Đọc lại lịch M&E** rồi tải lại.
- Năm đã Lưu trữ năm thì không tải được nữa: tải và in hồ sơ thực hiện trước khi lưu trữ.
- Mọi cấp tải được, chỉ thấy máy trong khu vực mình. Tờ kế hoạch không cấp số báo cáo; hồ sơ thực hiện có số BC và ghi nhật ký.

**Cài (máy chủ + app, không migrate):**
1. Quản trị → **Sao lưu ngay**.
2. Nói **"phát hành Checksheet"**. Đã phát hành 25/12/2026: GitHub tự cài lên máy chủ thật, đạt.
3. Máy tính: Ctrl+Shift+R. iPhone: tắt hẳn app rồi mở lại.
4. Báo cáo → Kế hoạch – Thực hiện → **Năm 2027** → tải thử Kế hoạch năm của KB-01, đối chiếu với tờ Word: 08/01 mục 1, 2 · 19/03 mục 1–4 · 18/06 mục 1–6.

## Phần BP — Bản 1.0.0-d1.59: Báo cáo không còn phiếu trống của máy đã ngừng gán biểu

**Vì sao:** anh báo 25/12/2026 (ảnh Báo cáo TB-0006 Máy phát điện, tháng 12/2026): máy không còn biểu nào mà app vẫn ra phiếu trống 0/0. Ô chọn máy ở Báo cáo trước đây lấy mọi máy **đã từng** gán biểu, kể cả đã ngừng gán.

**Đổi trong Báo cáo → Thiết bị:**
- Ô chọn máy chỉ còn máy đang dùng có biểu đang gán.
- Máy đã ngừng (ngừng gán, ngừng biểu hoặc ngừng máy bên M&E) chỉ hiện ở tháng còn hồ sơ để tra lại, xếp cuối danh sách: tháng có lượt kiểm, tháng đã chốt, và các tháng cũ hơn khoảng 40 ngày (app không giữ lượt kiểm trên máy nên phải hỏi máy chủ).
- Máy không có biểu nào trong tháng thì hiện một dòng báo, không dựng phiếu trống, không có nút Tải PDF / Tải Excel.

**Không đổi:** lượt kiểm cũ, PDF, Hồ sơ tháng, Bảng tháng. Muốn máy có phiếu trở lại: Mẫu → mở biểu → gán máy.

**Cài (chỉ app đổi, máy chủ chỉ đổi số bản, không migrate):**
1. Nói **"phát hành Checksheet"**. Đã phát hành 25/12/2026: GitHub tự cài lên máy chủ thật, đạt.
2. Máy tính: Ctrl+Shift+R. iPhone: tắt hẳn app rồi mở lại.

## Phần BQ — Bản 1.0.0-d1.60: Bảng tháng cũng bỏ máy đã ngừng

**Vì sao:** anh báo 25/12/2026 (ảnh Bảng tháng): d1.59 chỉ sửa màn Báo cáo, ô chọn máy ở Bảng tháng vẫn có TB-0006, còn đứng đầu danh sách. Bảng tháng lấy mọi máy còn hoạt động và coi máy là "đã gán" dù biểu gán cho nó đã ngừng.

**Đổi:**
- **Bảng tháng** và **Báo cáo → Thiết bị** dùng chung một danh sách: máy đang dùng, có biểu đang gán và biểu còn dùng.
- Máy đã ngừng (ngừng gán, ngừng biểu, ngừng máy bên M&E) chỉ hiện ở cuối danh sách trong tháng còn hồ sơ, như Phần BP.
- Máy chưa gán biểu nào cũng không còn trong ô chọn của Bảng tháng. Mở Bảng tháng từ màn Thiết bị thì vẫn ra đúng máy đó, app báo chưa có biểu.
- **Thiết bị:** biểu đã ngừng không còn ghi cạnh máy như đang gán; máy đó nằm trong bộ lọc *Chưa gán mẫu*.

**Không đổi:** lượt kiểm cũ vẫn giữ nguyên, ví dụ lượt tuần 46 tháng 11/2026 của TB-0006 (biểu BM-CĐ-07-06) vẫn xem và in được.

**Cài (chỉ app đổi, máy chủ chỉ đổi số bản, không migrate):**
1. Nói **"phát hành Checksheet"**. Đã phát hành 25/12/2026: GitHub tự cài lên máy chủ thật, đạt.
2. Máy tính: Ctrl+Shift+R. iPhone: tắt hẳn app rồi mở lại.

## Phần BR — Bản 1.0.0-d1.61: Lưu xong là phiếu rời danh sách "Chưa kiểm"

**Vì sao:** anh yêu cầu 26/12/2026: kiểm xong một phiếu, bấm Lưu thì phiếu đó không hiện nữa, để bấm phiếu khác không lẫn. Trước đây phiếu vừa lưu nằm lại trong *Chưa kiểm* tới khi máy chủ nhận xong (vài giây, mạng yếu thì vài phút, mất mạng thì tới khi có mạng).

**Đổi ở Kiểm tra hôm nay:**
- Bấm **Lưu** là phiếu rời *Chưa kiểm* ngay, kể cả lúc còn đang gửi hoặc mất mạng. Số đếm và vòng tiến độ đổi theo. Xem lại phiếu ở **Đã kiểm**; đang chờ gửi thì phiếu có chữ *Đã lưu trên máy, chờ gửi*.
- Đang xem **Tất cả** mà mở phiếu rồi Lưu: danh sách trở về *Chưa kiểm*.
- Phiếu đã kiểm nhưng **còn việc bảo dưỡng** hôm nay chưa làm: rời *Chưa kiểm* sang ngăn mới **Còn bảo dưỡng**. Ngăn này chỉ hiện khi có phiếu như vậy; cuối danh sách *Chưa kiểm* có dòng nhắc màu vàng.
- Trang chủ (ô *Kiểm tra hôm nay*, lịch tuần) đếm giống vậy.

**Vẫn ở lại *Chưa kiểm*:** phiếu Lưu khi còn thiếu mục bắt buộc (*Kiểm dở*); phiếu máy chủ không nhận (*Gửi lỗi*, màn tự vẽ lại ngay khi bị từ chối).

**Không đổi:** bảng *Phiếu kỳ này* ở Trang chủ trên máy tính vẫn liệt kê đủ mọi phiếu kèm trạng thái.

**Cài (chỉ app đổi, máy chủ chỉ đổi số bản, không migrate):**
1. Nói **"phát hành Checksheet"**. Đã phát hành 26/12/2026: GitHub tự cài lên máy chủ thật, đạt.
2. iPhone: tắt hẳn app rồi mở lại. Máy tính: Ctrl+Shift+R.

## Phần BS — Bản 1.0.0-d1.62: một ca ngày, số đếm khớp nhau, phiếu tuần chỉ hiện khi tới ngày

**Vì sao:** anh báo 26/12/2026 (ảnh Kiểm tra hôm nay): bên anh chỉ làm một ca ngày mà không chọn được; ngăn *Chưa kiểm* ghi 54 còn thẻ ca ghi 39; phiếu chạy thử máy phát hằng tuần muốn tới ngày mới hiện, kiểm xong thì hết.

**1. Chỉ làm một ca ngày.** Quản trị → **Giờ ca** → **Chỉ làm 1 ca ngày** → sửa giờ vào ca, tan ca → **Lưu** → PIN.
- Thẻ ca ghi *Ca ngày · 白班*.
- Làm một ca ngày thì ngày làm việc tính từ 0 giờ: đến sớm kiểm trước giờ vào ca vẫn tính đúng hôm nay (trước đây bị tính sang hôm trước).
- Làm nhiều ca, hoặc một ca qua đêm, thì vẫn như cũ. Nút *Bỏ ca này* thay cho biểu tượng thùng rác.

**2. Số đếm.** 54 = 38 phiếu chưa kiểm + 16 đồng hồ chưa đọc; 39 = 38 phiếu chưa kiểm + 1 phiếu đã kiểm. Nay các ngăn chỉ đếm **phiếu**, khớp với thẻ ca. Đồng hồ vẫn nằm dưới danh sách, có số riêng ở đầu mục *Đọc đồng hồ* và dòng vàng trong thẻ ca.

**3. Phiếu theo tuần.** Mẫu checksheet → mở biểu theo tuần → ô mới **Ngày kiểm trong tuần** (không chọn thì là Thứ Hai).
- Tới ngày đó phiếu mới hiện. Kiểm xong: trong ngày xem lại ở *Đã kiểm*, hôm sau không hiện nữa, tuần sau tới ngày lại hiện.
- Chưa kiểm thì phiếu còn hiện tới hết Chủ nhật, dòng *Lịch dd/mm* đổi màu vàng. Hết tuần mới tính bỏ sót, như trước.
- Cuối danh sách có dòng *N phiếu tuần/tháng đã kiểm xong kỳ này hoặc chưa tới lịch*. Muốn làm sớm: Thiết bị → mở máy → *Kiểm ngay*.
- Biểu theo tháng: kiểm xong thì hôm sau cũng không hiện nữa tới tháng sau.
- Quét QR máy có cả phiếu ngày và phiếu tuần: phiếu tuần không có việc hôm nay thì vào thẳng phiếu ngày.

**Không đổi:** Bảng tháng, báo cáo, PDF, lượt kiểm cũ. Đổi *Ngày kiểm trong tuần* không lên phiên bản mẫu.

**Cài (máy chủ + app, không migrate):**
1. Quản trị → **Sao lưu ngay**.
2. Nói **"phát hành Checksheet"**. Đã phát hành 26/12/2026: GitHub tự cài lên máy chủ thật, đạt.
3. iPhone: tắt hẳn app rồi mở lại. Máy tính: Ctrl+Shift+R.
4. Quản trị → Giờ ca → **Chỉ làm 1 ca ngày**. Mẫu → biểu chạy thử máy phát → chọn **Ngày kiểm trong tuần**.

## Phần BT — Bản 1.0.0-d1.63: bắt buộc quét QR mới kiểm được phiếu (bật/tắt được)

**Vì sao:** anh yêu cầu 26/12/2026: trên điện thoại bấm vào phiếu là kiểm được, không cần tới máy quét mã. Anh muốn bắt buộc quét và bật/tắt được.

**Bật hoặc tắt:** Tài khoản → Quản trị → **Bắt buộc quét QR** → *Bật bắt buộc quét* / *Tắt bắt buộc quét* → PIN. Chỉ Quản trị đổi được. Cài bản mới xong thì chức năng **đang tắt**, app chạy như cũ tới khi anh bật.

**Khi đang bật:**
- Bấm vào phiếu: vẫn mở xem được, nhưng không ghi được. Cuối màn có nút **Quét mã QR để kiểm**.
- Quét đúng tem dán trên máy: phiếu ghi được ngay. Quét bằng nút Quét ở thanh dưới cũng vậy.
- Quét tem máy khác: app báo không đúng máy, phiếu vẫn khóa.
- Quét một lần ghi được mọi phiếu của máy đó trong 30 phút. Phiếu đang ghi dở thì không bị khóa giữa chừng.
- Nhập mã máy bằng tay (vd TB-0007): chỉ mở xem, không tính là quét.
- Mất mạng vẫn quét và ghi được.
- Trên điện thoại thì ai cũng phải quét, kể cả Trưởng bộ phận và Quản trị. Trên **máy tính**, Trưởng bộ phận và Quản trị vẫn ghi bù, sửa phiếu không cần quét; Người kiểm thì vẫn phải quét.

**Tem hỏng, điện thoại không mở được camera:** Trưởng bộ phận ghi giúp trên máy tính, hoặc Quản trị tạm tắt. Tem in lại ở app M&E.

**Không đổi:** ghi chỉ số điện nước, Bảng tháng, báo cáo, phiếu đã lưu. App không phân biệt được tem dán trên máy với ảnh chụp tem.

**Cài (máy chủ + app, không migrate):**
1. Quản trị → **Sao lưu ngay**.
2. Nói **"phát hành Checksheet"**.
3. iPhone: tắt hẳn app rồi mở lại. Máy tính: Ctrl+Shift+R.
4. Kiểm mọi máy đã dán tem rồi mới vào Quản trị → **Bắt buộc quét QR** → bật. Điện thoại đang mở app nhận thay đổi ở lần đồng bộ kế tiếp.

## Phần BU — Bản 1.0.0-d1.64: màn Bắt buộc quét QR báo nhầm "Máy chủ chưa lên bản mới"

**Vì sao:** anh báo 26/12/2026: phát hành d1.63 xong, màn *Bắt buộc quét QR* cứ báo máy chủ chưa lên bản mới, nút Bật bị khóa.

**Nguyên nhân:** máy chủ đã lên d1.63. Trong khoảng 60 giây đầu sau khi lên bản, máy chủ còn dùng cài đặt nhớ tạm của bản cũ, chưa có mục này. App nào đang mở đúng lúc đó nhận thiếu, rồi không hỏi lại nữa.

**Đã sửa:** máy chủ luôn gửi đủ cài đặt mới ngay khi lên bản. Màn *Bắt buộc quét QR* thấy thiếu thì tự hỏi lại máy chủ. Các bản sau thêm cài đặt mới cũng không bị nữa.

**Bật ngay khi chưa cài d1.64:** Quản trị → **Trạng thái hệ thống** → mục *Phải quét mã QR trên máy mới kiểm được phiếu* → **Sửa** → tick → Lưu → PIN.

**Cài (máy chủ + app, không migrate):** nói **"phát hành Checksheet"**, rồi tải lại app. Không phải làm gì thêm.

## Phần BV — Bản 1.0.0-d1.65: ấn Enter để xác nhận, không phải di chuột bấm OK

**Vì sao:** anh yêu cầu 27/12/2026: gõ PIN xong muốn ấn Enter là xong, thay vì di chuột bấm OK.

**Trên máy tính, trong mọi hộp hỏi của app:**
- **Nhập PIN:** gõ đủ 6 số rồi Enter. Gõ thiếu số thì app báo ngay tại chỗ, không gửi lên máy chủ.
- **Hỏi xác nhận** (chốt tháng, xác nhận ngày, cấp PIN tạm…): Enter = bấm nút xanh. Trước đây Enter lại thành *Hủy*.
- **Ghi lý do, cách xử lý:** Enter = Lưu. Muốn xuống dòng thì **Shift + Enter**. Dưới ô có dòng nhắc.
- **Nút đỏ** (xóa, bỏ gán, ngừng, đăng xuất mọi thiết bị): vẫn phải bấm chuột, tránh lỡ tay; ấn Enter ở hộp này là *Hủy*, như trước. Riêng hộp có ô phải gõ (lý do hủy chỉ số, gõ chữ XÓA) thì gõ xong Enter được.
- Ô *Cách kiểm tra* khi sửa hạng mục vẫn dùng Enter để xuống dòng. Ô tìm trong danh sách chọn máy, chọn mẫu thì Enter không làm gì.
- Đang chọn chữ của bộ gõ tiếng Trung hoặc tiếng Việt thì Enter vẫn là của bộ gõ.

**iPhone:** không đổi. Enter trong ô lý do vẫn là xuống dòng.

**Cài (app, không migrate, không bắt buộc Sao lưu):**
1. Nói **"phát hành Checksheet"**.
2. Máy tính: Ctrl+Shift+R. iPhone: tắt hẳn app rồi mở lại.

## Phần BW — Bản 1.0.0-d1.66: phiếu kiểm đưa ô nhập số lên đầu

**Vì sao:** anh yêu cầu 31/12/2026: mục nào ghi chỉ số thì đưa lên đầu, mở phiếu trên điện thoại là nhập được ngay.

**Đã đổi:** trên phiếu kiểm, mục kiểu **Số đo** và **Dòng 3 pha** nằm trên cùng, ngay dưới nút *Tất cả ✓*. Các mục tích ký hiệu, Đạt / Không đạt, ghi chữ nằm bên dưới. Trong mỗi phần vẫn theo thứ tự của mẫu. Áp dụng cho mọi mẫu, kể cả mẫu anh tự tạo hoặc sửa sau này, không phải kéo từng mẫu.

**Không đổi:** thứ tự trong Sửa mẫu, Bảng tháng, PDF, Excel, biểu mẫu trống (vẫn như biểu giấy); phần bảo dưỡng định kỳ vẫn ở cuối phiếu; số liệu đã lưu.

**Lưu ý:** mục đang ghi bằng ký hiệu ✓ (phần lớn biểu KB-01…12) không phải ô số nên không lên đầu. Muốn ghi số thì vào Mẫu checksheet → mở biểu → Sửa mục đó → Kiểu nhập **Số đo**; lưu xong mục tự lên đầu phiếu.

**Cài (app, không migrate, không bắt buộc Sao lưu):**
1. Nói **"phát hành Checksheet"**.
2. iPhone: tắt hẳn app rồi mở lại. Máy tính: Ctrl+Shift+R.

## Phần BX — Bản 1.0.0-d1.67: máy dừng thì ô số khóa lại, không báo thiếu

**Vì sao:** anh yêu cầu 02/01/2027: máy dừng thì ô số không phải ghi và không báo lỗi; máy chạy thì mới ghi thông số.

**Đã đổi:**
- Tích **Máy dừng (B)** ở một mục bất kỳ, hoặc bấm nút *Máy dừng (B)* đầu phiếu: các ô số còn trống (Số đo, Dòng 3 pha) khóa lại, hiện chữ **B**, tính là đã ghi. Lưu xong phiếu là **Xong**, không còn **Kiểm dở**.
- Bỏ tích Máy dừng (bấm lần nữa): ô số mở ra, ghi như thường.
- Ô đã gõ số trước khi tích Máy dừng thì giữ nguyên số. Muốn bỏ thì xóa số, rời ô là khóa.
- Biểu chung nhiều máy (ví dụ một bơm dự phòng dừng, hệ thống vẫn chạy): bấm **Máy chạy, ghi số** ngay dưới ô để mở lại các ô số.
- Bảng tháng, PDF, Excel: ô số của ngày máy dừng ghi **B** như biểu giấy. Biểu đồ bỏ qua ngày đó.

**Không đổi:** mục tích ký hiệu, Đạt / Không đạt, ghi chữ và phần bảo dưỡng định kỳ; số liệu đã lưu.

**Lưu ý:** phiếu máy dừng đã lưu trước bản này vẫn là Kiểm dở. Mở phiếu đó ra bấm **Lưu** một lần là thành Xong.

**Cài (app + máy chủ, không migrate):**
1. Tài khoản → Quản trị → Sao lưu → **Sao lưu ngay**.
2. Nói **"phát hành Checksheet"**.
3. iPhone: tắt hẳn app rồi mở lại. Máy tính: Ctrl+Shift+R.
