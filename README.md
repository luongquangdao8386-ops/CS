# Checksheet · 点检表

App kiểm tra thiết bị hằng ngày (checksheet): Google Sheets + Apps Script (máy chủ) + PWA trên GitHub Pages (iPhone và máy tính).
Cùng bố cục, màu sắc và lõi đăng nhập/đồng bộ với app M&E. Giao diện luôn song ngữ Việt · 中文. Đăng nhập bằng mã nhân viên + PIN 6 số.

**Trạng thái:** đang chạy THẬT; bản mới nhất ở cuối danh sách dưới. Bản `1.0.0-d1.1` — THỬ chạy từ 28/10/2026 (nối M&E THỬ); phát hành THẬT 28/10/2026 (`/CS/` → `CS_MayChu_THAT`, nối M&E THẬT 1.0.0-d4.12). Trang thử riêng `/CS-thu/` (repo `CS-thu`).
Bản `1.0.0-d1.2` (30/10/2026, nhánh `claude/iso-templates`): bộ mẫu theo biểu ISO cơ điện BM-CĐ-xx + mã biểu mẫu trên PDF/Excel Bảng tháng — xem Phần J của HUONG_DAN_TRIEN_KHAI.md.
Bản `1.0.0-d1.3` (05/11/2026, nhánh `claude/daily-templates`, phát hành THẬT 05/11/2026 — máy chủ THẬT/THỬ dán Code.gs theo Phần K): bộ mẫu hằng ngày 7 loại máy + bỏ mục "nếu có" theo từng máy — xem Phần K.
Bản `1.0.0-d1.4` (05/11/2026, phát hành THẬT): số tiêu chuẩn đề xuất cho bộ mẫu hằng ngày (vượt là báo đỏ), mục phải đặt theo từng máy hiện "Chưa đặt tiêu chuẩn", nút *Cập nhật tiêu chuẩn đề xuất* cho mẫu đã tạo — xem Phần L.
Bản `1.0.0-d1.5` (14/11/2026, phát hành THẬT 14/11/2026 — máy chủ THẬT/THỬ dán Code.gs theo Phần M): nút *Xóa hẳn mẫu* — mẫu chưa có lượt kiểm: Trưởng bộ phận/Quản trị (PIN); mẫu đã có lượt kiểm: chỉ owner, gõ XÓA + PIN, xóa theo lượt kiểm/bất thường/lý do bỏ sót/ảnh; điện thoại tự bỏ mẫu đã xóa — xem Phần M.
Bản `1.0.0-d1.6` (26/11/2026, nhánh `claude/friendly-knuth-gsjl8c`, phát hành THẬT 26/11/2026 — máy chủ THẬT/THỬ dán Code.gs theo Phần N): rà soát lỗi — lưu phiếu, đồng bộ, Bảng tháng/PDF, nhật ký không còn chậm dần theo số lượt kiểm; bỏ sót đúng khi ngừng mẫu/máy, gán lại, bớt ca; ghi bù theo Cấu hình; không kiểm trước kỳ chưa bắt đầu; máy chủ giữ khu vực phụ trách (chặn ghi/xem máy khu vực khác, đồng bộ chỉ gửi khu vực mình); tự dọn phiên, nhật ký đăng nhập, thao tác cũ; mục không bắt buộc để trống vẫn Xong; nhắc chụp ảnh khi Không đạt — xem Phần N.

Bản `1.0.0-d1.7` (04/12/2026, nhánh `claude/charming-volta-7dg5l0`, phát hành THẬT 05/12/2026 — máy chủ dán Code.gs + `migrateSchema` theo Phần O): **Điện nước Phiên 1 — máy chủ** (điện nước chuyển từ M&E sang Checksheet): sheet đồng hồ / giai đoạn / chỉ số (cần `migrateSchema`), quyền theo cấp + khu vực, thêm/sửa đồng hồ, ghi chỉ số (offline được), sửa/hủy chỉ số, đồng bộ (chỉ số 45 ngày + số mới nhất), chốt kỳ B1 như M&E. App chưa có màn điện nước (Phiên 2) — xem Phần O.

Bản `1.0.0-d1.8` (05/12/2026, nhánh `claude/confident-hopper-ug3fgo`, phát hành THẬT 05/12/2026 — máy chủ THẬT dán Code.gs theo Phần P, không cần migrate; từ 05/12/2026 chỉ dùng THẬT, không cập nhật THỬ nữa): **Điện nước Phiên 2 — app**: danh sách đồng hồ theo khu vực (iPhone thẻ, web bảng), trang đồng hồ (kỳ gần đây, lịch sử, sửa/hủy chỉ số), thêm/sửa đồng hồ, ghi chỉ số trên iPhone (số trước + tiêu thụ tạm, ảnh, mất mạng vẫn lưu), tem QR đồng hồ in từ Checksheet + quét mở thẳng màn ghi, Trang chủ ô "N cần đọc", Kiểm tra hôm nay có mục Đọc đồng hồ — xem Phần P.

Bản `1.0.0-d1.9` (05/12/2026, nhánh `claude/bold-curie-x31p6k`, phát hành THẬT 05/12/2026 — máy chủ THẬT dán Code.gs + chạy `migrateSchema` theo Phần Q): **Điện nước Phiên 3** — sự kiện đồng hồ (thay / đặt lại / đổi hệ số: người đọc lập, Trưởng bộ phận / Quản trị duyệt có PIN ở Chờ xử lý hoặc trang đồng hồ, mở giai đoạn mới, tiêu thụ cộng theo giai đoạn), sửa nhiều chỉ số một lượt (dời ngày / đặt giờ / hủy, xem trước, PIN), Excel đồng hồ + chỉ số (xuất / mẫu trống, nhập sổ giấy cũ theo thời điểm đọc dù tệp đảo thứ tự, xem trước rồi ghi có PIN; xuất → nhập lại = không đổi); số sớm hơn mốc gốc thành mốc gốc mới — xem Phần Q.

Bản `1.0.0-d1.10` (05/12/2026, nhánh `claude/sharp-carson-jbn8o0`, phát hành THẬT 05/12/2026 — máy chủ THẬT dán Code.gs theo Phần R, không cần migrate): **Điện nước Phiên 4** — báo cáo tháng điện nước (Báo cáo → thẻ Điện nước): mỗi loại một trang A4 có logo, mã biểu mẫu BM-CĐ-08-01, ô tóm tắt, biểu đồ theo ngày (cột rỗng = thiếu một phần), cân bằng tổng – nhánh (ngưỡng điện 3 % / nước 5 % trong Cấu hình), bảng theo ngày, chi tiết đồng hồ; lọc tháng / loại / khu vực / đồng hồ tổng; PDF (máy chủ) + Excel (trên máy) — xem Phần R.

Bản `1.0.0-d1.20` (09/12/2026, nhánh `claude/zealous-pascal-jka80m`, phát hành THẬT 09/12/2026; dán Code.gs + Phiên bản mới, không migrate): **In hồ sơ tháng** — Báo cáo → thẻ Hồ sơ tháng (Trưởng bộ phận trở lên): một PDF cả tập theo tháng (mục lục + ô ký cả tập, mỗi thiết bị một phiếu khung chung có chú giải ký hiệu, kèm điện nước tùy chọn), dựng theo bước có thanh tiến độ, lưu Drive HoSo/YYYY/MM, danh sách Hồ sơ đã in tải lại được (HUONG_DAN Phần AB).

Bản `1.0.0-d1.21` (09/12/2026, nhánh `claude/zealous-pascal-jka80m`, phát hành THẬT 09/12/2026 cùng d1.22; chỉ app, không cần dán Code.gs): sửa **"Đã lưu trên máy, chờ gửi" không hết** khi bản trên điện thoại bị máy chủ từ chối (kỳ đã kiểm từ máy khác) — Hôm nay theo lượt máy chủ + nhắc đỏ, phiếu hiện lý do, Lưu lại thay bản cũ, Nháp bị từ chối có nút Mở phiếu; biểu tuần/tháng ghi rõ "kiểm ngày … (cả kỳ)" (HUONG_DAN Phần AC).

Bản `1.0.0-d1.22` (09/12/2026, nhánh `claude/trusting-johnson-83qpza`, phát hành THẬT 09/12/2026; dán Code.gs + **`migrateSchema`** (schema 1.4.0, sheet MonthLocks) + Phiên bản mới; gồm d1.21): **Chốt tháng** — Báo cáo → Hồ sơ tháng → Chốt tháng (Trưởng bộ phận, PIN): tháng đã chốt không ghi, sửa được nữa (lượt kiểm kể cả bản offline gửi muộn, Không đạt, bỏ sót, xác nhận ngày, chỉ số điện nước); màn kiểm chỉ xem, Bảng tháng nhãn Đã chốt, Chờ xử lý bỏ việc tháng đó; Mở khóa có lý do + PIN, giữ lịch sử; bản in ghi "Bản chốt" / "Đã mở khóa" (HUONG_DAN Phần AD).

Bản `1.0.0-d1.23` (09/12/2026, nhánh `claude/trusting-johnson-83qpza`, phát hành THẬT 09/12/2026; dán Code.gs + Phiên bản mới, không migrate): **Ảnh nền** — Quản trị → Ảnh nền: thay ảnh nền trang đăng nhập và trang chủ (xem trước, PIN, Về ảnh mặc định); ảnh lưu riêng trên Drive, không trong repo; máy khác nhận ảnh mới ở màn đăng nhập (lấy công khai `settings.bg.get`) và lần đồng bộ sau, không tải lại dữ liệu (HUONG_DAN Phần AE).

Bản `1.0.0-d1.24` (09/12/2026, nhánh `claude/magical-heisenberg-lozrif`, phát hành THẬT 09/12/2026 — **app trước**, rồi dán Code.gs + Phiên bản mới, không migrate): **Tăng tốc** — máy chủ lên bản mới hoặc đổi cài đặt thì app chỉ tải lại quyền + cài đặt (không tải lại toàn bộ hồ sơ); lượt kiểm gửi gọn ~7 lần (phần tĩnh gửi một lần, app ghép lại); tải lại toàn bộ chỉ khi xóa hẳn mẫu, máy đổi khu vực, đổi số ngày giữ trên máy; tải hỏng không lặp liên tục; Tài khoản → Nhật ký kết nối (HUONG_DAN Phần AF).

Bản `1.0.0-d1.25` (09/12/2026, nhánh `claude/bold-darwin-j7vrs7`, phát hành THẬT 09/12/2026; dán Code.gs + **`migrateSchema`** (schema 1.5.0, cột Runs.pm_json) + Phiên bản mới, rồi "phát hành Checksheet" và bấm Mẫu → **Thêm phần bảo dưỡng**): **Bảo dưỡng trong biểu** — 43 việc bảo dưỡng làm tại chỗ của 11 biểu KB (`Làm ở = Checksheet`) thêm vào cuối biểu, lịch theo Word KH 2027 (`Templates.plan_json`, `TemplateItems.cycle`); phiếu hiện **Bảo dưỡng hôm nay** ngày có lịch, quá hạn mang sang ngày sau (≤ 30 ngày), không bắt buộc, không theo ngày nghỉ; người khác (cấp 2) điền tiếp mục trống vào phiếu đã lưu; Bảng tháng/PDF/Hồ sơ tháng/Excel **phần B** + hàng Người bảo dưỡng; Báo cáo → **Kế hoạch – Thực hiện** năm (`pm.report`, in A4 ngang, Excel); Mẫu: chu kỳ hạng mục + sửa lịch 12 tháng (HUONG_DAN Phần AG).

Bản `1.0.0-d1.26` (09/12/2026, nhánh `claude/sleepy-lovelace-a8qgbg`, phát hành THẬT 09/12/2026; dán Code.gs + Phiên bản mới, không migrate): **Lưu phiếu nhanh** — hàng chờ gửi gộp tối đa 20 phiếu/ảnh một lượt gọi (`sync.pushMany`, kèm thay đổi nên khỏi gọi `sync.changes`); phiếu lưu trong lúc đang gửi được gửi luôn trong lượt đó; dừng ở phiếu bị từ chối, gửi lại không ghi trùng; máy chủ cũ thì gửi từng phiếu như trước (HUONG_DAN Phần AH).

Bản `1.0.0-d1.28` (10/12/2026, nhánh `claude/sweet-albattani-24ndh2`, chỉ app — không bắt buộc dán Code.gs, không migrate; phát hành THẬT 10/12/2026 cùng d1.29): **phiếu đã gửi không quay về "Chưa kiểm"** — lượt kiểm máy chủ trả về được ghi ngay vào dữ liệu trên máy trước khi rời hàng chờ, màn đang mở vẽ lại sau mỗi phiếu gửi xong (HUONG_DAN Phần AJ).

Bản `1.0.0-d1.29` (10/12/2026, nhánh `claude/lucid-goldberg-bv0aey`, gồm d1.28; phát hành THẬT 10/12/2026; dán Code.gs + Phiên bản mới, không migrate): **Lưu trữ năm** — Tài khoản → Quản trị → Lưu trữ năm (Quản trị, PIN): chuyển lượt kiểm, bất thường đã xử lý, lý do bỏ sót, xác nhận ngày, ảnh, chỉ số điện nước, nhật ký, thao tác đã xong của năm cũ sang tệp `CS_LuuTru_<năm>` (Drive LuuTru: Thông tin, Hồ sơ tháng, Tổng kết kiểm tra, Tổng kết điện nước + từng bảng); app giữ năm nay + năm trước (năm Y từ 01/01 năm Y+2); sao lưu trước, chạy theo bước, chạy lại không chép trùng; giữ lượt Không đạt chưa xử lý, mốc gốc + lần đọc cuối năm mỗi đồng hồ; năm đã lưu trữ không ghi / xem trong app (YEAR_ARCHIVED), nhắc in đủ Hồ sơ tháng trước (HUONG_DAN Phần AK).

Bản `1.0.0-d1.31` (**phát hành THẬT 10/12/2026**; chỉ app — không bắt buộc dán Code.gs, không migrate): sửa **"Lỗi trên máy" khi quét máy tiếp theo ngay sau khi lưu phiếu** — phiếu trước vừa gửi xong (app xóa bộ nhớ tạm) đúng lúc màn phiếu sau đang đọc dữ liệu thì lần đọc dở bị hỏng; nay bộ nhớ tạm giữ lần đọc đang dở (HUONG_DAN Phần AM).

Bản `1.0.0-d1.33` (17/12/2026, nhánh `claude/gracious-thompson-dfvrzg`, **phát hành THẬT 17/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **Nhắc chuẩn bị năm mới** — tháng 1–10 xét năm nay, từ tháng 11 xét năm sau: chưa có ngày lễ/Tết, chưa đánh dấu Tết, biểu có bảo dưỡng chưa có lịch năm đó → Trạng thái hệ thống dòng *Chuẩn bị năm*, Chờ xử lý thẻ *Chuẩn bị năm Y* (nút mở Lịch ngày nghỉ / Mẫu), Trang chủ dòng *Chuẩn bị năm Y: N việc*; **tháng đã chốt giữ nguyên bản đã ký** — Chốt tháng chụp lại mẫu, gán máy, ngày nghỉ của tháng đó; Bảng tháng, PDF một máy, Hồ sơ tháng của tháng đã chốt theo bản chụp (dòng *Bản chốt*); sửa ngày lễ/Tết hoặc ngày kế hoạch bảo dưỡng trong tháng đã chốt bị chặn (Lịch ngày nghỉ, lịch bảo dưỡng khóa tháng đó); sửa mẫu, nghỉ hằng tuần, gán máy chỉ áp cho tháng chưa chốt (HUONG_DAN Phần AO).

Bản `1.0.0-d1.34` (17/12/2026, nhánh `claude/gifted-mendel-000938`, **phát hành THẬT 17/12/2026**; chỉ app — không bắt buộc dán Code.gs, không migrate): **tem QR đồng hồ** xếp chữ xuống dưới mã QR (căn giữa), tên đồng hồ Việt + Trung in đậm, tên dài cắt "…" một dòng (HUONG_DAN Phần AP).

Bản `1.0.0-d1.35` (17/12/2026, nhánh `claude/wonderful-carson-pxy2v2`, **phát hành THẬT 17/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **thiết bị xếp theo từng hệ** — Loại (từ M&E) → tên (số tự nhiên #2 trước #10) → mã máy, thay cho xếp theo mã máy; máy cùng loại khai báo ở M&E vào lúc khác nhau nay đứng liền nhau ở Kiểm tra hôm nay, Thiết bị, Bảng tháng, Báo cáo, Hồ sơ tháng (HUONG_DAN Phần AQ).

Bản `1.0.0-d1.36` (18/12/2026, nhánh `claude/festive-hamilton-lgmbjb`, **phát hành THẬT 18/12/2026**; dán Code.gs + **`migrateSchema`** (schema 1.7.0) + Phiên bản mới): **số ước lượng cho ngày nghỉ (điện nước)** — Chủ nhật / ngày lễ không đọc đồng hồ thì sáng Thứ Hai tự nhập số ước lượng cho ngày nghỉ (ô *Số ước lượng*, gợi ý chia đều theo giờ); tính kỳ như số đọc nhưng số đọc thật cùng ngày được ưu tiên, không làm mốc gốc; Thứ Bảy/Chủ nhật hết *Thiếu số đo*, ngày đầu tháng là ngày nghỉ vẫn chốt được tháng; lịch sử nhãn *Ước lượng*, báo cáo/PDF/Excel đánh dấu ≈ + ô *Ngày có số ước lượng*; Excel nhập chỉ số cột *Ước lượng*; không gửi app ISO (HUONG_DAN Phần AR).

Bản `1.0.0-d1.37` (18/12/2026, nhánh `claude/great-noether-xnlady`, **phát hành THẬT 19/12/2026**; chỉ app — không bắt buộc dán Code.gs, không migrate): **nhập bảng chỉ số (điện nước)** — Điện nước → *Nhập bảng*: bảng ngày × đồng hồ, *Theo ngày* (một tháng, hàng ngày 1 … cuối tháng + ngày 1 tháng sau) hoặc *Theo tháng* (cả năm, số đầu mỗi tháng); ô xám = số đã có, điền ô trống, `≈` = số ước lượng, dán khối ô chép từ Excel, dòng *Tiêu thụ (tạm)*; *Lưu tất cả* kiểm cả bảng (ô sai tô đỏ, chưa ghi gì) rồi ghi một lần có PIN qua `meter.importCheck`/`meter.import`; bảng đang điền giữ trên máy (HUONG_DAN Phần AS).

Bản `1.0.0-d1.38` (19/12/2026, nhánh `claude/great-noether-xnlady`, **phát hành THẬT 19/12/2026**; chỉ app): bảng *Nhập bảng → Theo tháng* xếp như sổ giấy — *Số đầu năm* (đọc 01/01) + *Tháng 1 … Tháng 12* = số cuối tháng, đọc đầu ngày 1 tháng sau (Tháng 12/2026 = đọc 01/01/2027, hàng khóa tới ngày đó), dưới mỗi ô là tiêu thụ tháng (HUONG_DAN Phần AT).

Bản `1.0.0-d1.39` (19/12/2026, nhánh `claude/sleepy-hawking-0p6sel`, **phát hành THẬT 19/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **báo cáo điện nước theo năm** — Báo cáo → Điện nước → *Theo năm*: 12 kỳ tháng B1 (`meter.reportYear`), biểu đồ 12 tháng có số trên cột, bảng theo tháng (từng đồng hồ, tổng, năm trước, ± %, cả năm), cân bằng tới hết tháng đã xong (lọc đồng hồ tổng → từng tháng), PDF `meter.reportYearPdf`, Excel (HUONG_DAN Phần AU).

Bản `1.0.0-d1.40` (19/12/2026, nhánh `claude/peaceful-thompson-npoky4`, **phát hành THẬT 19/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **báo cáo điện nước năm gọn một tờ** — logo to cạnh tiêu đề, bảng theo tháng chia đôi (tháng 1–6 | 7–12, dòng Cả năm cuối nửa phải), ô tóm tắt một hàng, biểu đồ thấp hơn, bảng cân bằng/chi tiết đồng hồ gọn; app xem trước giống PDF (HUONG_DAN Phần AV).

Bản `1.0.0-d1.44` (19/12/2026, nhánh `claude/practical-rubin-q3doff`, **phát hành THẬT 19/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **báo cáo tháng không còn lẫn biểu đã ngừng gán** (`report.pdf` dùng `dossierTplsOf_`: có lượt kiểm trong tháng hoặc gán đang dùng; app `monthModel` cùng quy tắc, ưu tiên gán đang dùng; ô chọn mẫu ở Báo cáo chỉ mẫu đang gán) (HUONG_DAN Phần AZ).

Bản `1.0.0-d1.45` (19/12/2026, nhánh `claude/zen-carson-f3o3wg`, **phát hành THẬT 19/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **biểu mẫu trống bảng to hơn** — lề trên/dưới 12 pt, `pdfGridFit_` giãn cả bảng kín phần còn lại của trang (budget tính theo số đo PDF thật: khối tiêu đề 68 pt, từ cuối bảng tới hết khối ký 152 pt, dòng chú giải ước lượng, dự phòng 12 pt), khối ký sát cuối trang, đoạn cuối thu nhỏ (HUONG_DAN Phần BA).

Bản `1.0.0-d1.46` (21/12/2026, nhánh `claude/quirky-bell-3uooio`, **phát hành THẬT 21/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **rà soát phiên 1, sửa 6 lỗi** L1–L6 của `LO_TRINH_RA_SOAT.md` — tuần nối hai tháng, bất thường đã xử lý báo lại, M&E trả danh sách trống, đổi tần suất biểu đã kiểm, hai lý do một kỳ, mẫu rất dài báo lỗi sau khi lưu (HUONG_DAN Phần BB).

Bản `1.0.0-d1.47` (21/12/2026, nhánh `claude/focused-tesla-d9gwba`, **phát hành THẬT 22/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **rà soát phiên 2 – Lưu và đồng bộ** — thao tác bị ngắt giữa chừng không còn kẹt, không thành hai phiếu một kỳ, không mất ảnh; tải dữ liệu nhiều trang không sót; một phiếu lỗi không chặn phiếu khác; tự gửi lại khi app đang mở; ảnh nằm trong nháp phiếu; dọn hồ sơ cũ trên máy (HUONG_DAN Phần BC).

Bản `1.0.0-d1.48` (22/12/2026, nhánh `claude/vigilant-shannon-wn6kw8`, **phát hành THẬT 22/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **rà soát phiên 3 – Phiếu kiểm hằng ngày** — mục đã chấm giữ tiêu chuẩn lúc kiểm, nháp cũ không đè số người khác, bảo dưỡng thêm vào mẫu sau khi phiếu đã lưu vẫn ghi được, bớt ca không mất phiếu chờ gửi, kiểm bù biểu tuần/tháng, máy ngừng rồi dùng lại không thành bỏ sót (HUONG_DAN Phần BD).

Bản `1.0.0-d1.49` (22/12/2026, nhánh `claude/amazing-brown-s1p3j4`, **phát hành THẬT 22/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **rà soát phiên 4 – Việc của Trưởng bộ phận** — tuần nối hai tháng, máy chuyển khu vực, đổi giờ ca không làm đổi tháng đã chốt; xác nhận ngày được khi một khu vực đã chốt; tệp lưu trữ năm giữ nguyên chữ (HUONG_DAN Phần BE).

Bản `1.0.0-d1.50` (22/12/2026, nhánh `claude/adoring-pasteur-mm582p`, **phát hành THẬT 22/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **rà soát phiên 5 – Báo cáo và bản in** — PDF hết chữ nghiêng lan, số nhỏ in đủ, phân biệt người trùng tên, có phần bảo dưỡng của biểu tuần/tháng; Hồ sơ tháng không sót nửa phiếu; đợt bảo dưỡng trước ngày gán không tính chưa làm; xem trước, Excel khớp PDF (HUONG_DAN Phần BF).

Bản `1.0.0-d1.51` (22/12/2026, nhánh `claude/youthful-heisenberg-707w2e`, **phát hành THẬT 22/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **rà soát phiên 6 – Điện nước, nhập số** — số đọc thật thắng số ước lượng; đồng hồ chuyển khu vực không mở được tháng đã chốt; bảng nhập không mất số khi lọc hoặc đổi tháng; thay đồng hồ không ra tiêu thụ âm; Excel không tự đoán `12.345` (HUONG_DAN Phần BG).

Bản `1.0.0-d1.52` (22/12/2026, nhánh `claude/ecstatic-volta-f7mx96`, **phát hành THẬT 22/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **rà soát phiên 7 – Điện nước, báo cáo** — đồng hồ thêm mới hoặc đã tháo không làm tháng khác thành thiếu số; sửa đồng hồ sau khi chốt không đổi báo cáo tháng đã chốt; tháng trước, năm trước bằng đúng báo cáo của kỳ đó; đổi tháng nhanh không hiện nhầm số; trục biểu đồ, dấu trong Excel đúng (HUONG_DAN Phần BH).

Bản `1.0.0-d1.53` (22/12/2026, nhánh `claude/gallant-albattani-21hwu2`, **phát hành THẬT 22/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **rà soát phiên 8 – Đăng nhập, quyền, bảo mật** — sửa người dùng không làm mất khu vực đã ngừng dùng; Nhật ký thao tác theo khu vực phụ trách; máy dùng chung đổi người thì xóa dữ liệu người trước; cấp PIN tạm mất phản hồi báo phải cấp lại; tên thao tác lạ bị từ chối; lời báo lỗi không kèm link, mã tệp (HUONG_DAN Phần BI).

Bản `1.0.0-d1.54` (22/12/2026, nhánh `claude/gallant-albattani-21hwu2`, **phát hành THẬT 22/12/2026**; máy chủ GitHub tự cài, không migrate): **rà soát phiên 9 – Vận hành và tổng kết** — khôi phục từ bản sao lưu (`adminRestoreBackup`, chạy từ trình soạn Apps Script); *Sao lưu ngay* không còn kẹt; phiếu ghi dở được máy chủ ghi nốt; máy mới từ M&E không còn trùng dòng; *Phiên bản app tối thiểu* so đủ số bản, app đang mở tự lấy bản mới; việc M&E tháng 12 làm sang tháng 1 có ở phiếu tháng 1 (HUONG_DAN Phần BK, mục *Khôi phục từ bản sao lưu*; tổng kết 9 phiên ở `LO_TRINH_RA_SOAT.md`).

**Cài máy chủ tự động** (22/12/2026, không đổi số bản): `main` có `Code.gs` mới thì GitHub Actions tự đưa lên Apps Script THẬT và kiểm lại số bản; cần lưu khóa một lần theo HUONG_DAN Phần BJ.

Bản `1.0.0-d1.43` (19/12/2026, nhánh `claude/festive-mendel-w28281`, **phát hành THẬT 19/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **biểu mẫu trống một trang** (budget bảng 595−56−305−Áp dụng 10−tiêu đề 2 dòng 8; `g.tight` thêm mức chữ 7/6 pt trong `pdfGridScale_`; bất thường 2 dòng; `pdfSign_(…, noName)`) + **mã biểu tự động** (`14_templates.js`: mẫu mới trống mã → `presetCodeById_` (khóa bộ soạn sẵn) hoặc `formCodeNext_` KB-nn; `template.isoSeed` form_code = mã riêng hoặc khóa; `template.formCodes` cấp 3 điền mẫu đang dùng còn trống; app Biểu mẫu trống nút *Tự điền mã biểu*) (HUONG_DAN Phần AY).

Bản `1.0.0-d1.42` (19/12/2026, nhánh `claude/festive-mendel-w28281`, **phát hành THẬT 19/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **biểu mẫu trống** — `template.formPdf {template_id, ym?}` (cấp 1, chỉ đọc, không cấp số báo cáo; `48_blank_form.js`): PDF A4 ngang của một mẫu như biểu giấy chưa ghi số liệu (logo, tên, mã biểu, phiên bản, tần suất, ô ghi tay Thiết bị/Khu vực/Tháng, hạng mục A + B có chu kỳ × cột kỳ trống, hàng Người kiểm/Người bảo dưỡng/Trưởng BP, cách ghi + ký hiệu, Áp dụng cho, bất thường trống, ký; trang hướng dẫn kiểm tra); có `ym` thì ghi thứ, ô xám ngày nghỉ và ngày không có lịch bảo dưỡng. App Báo cáo → thẻ *Biểu mẫu trống* (`#/reports/forms`), nút ở Mẫu checksheet. **Bỏ kiểu gộp d1.41** (`report.pdf {system}`, `dossier.start {group}`, `systemGrid_`/`systemSheet_`); việc M&E ở phần B vẫn giữ (HUONG_DAN Phần AX).

Bản `1.0.0-d1.41` (19/12/2026, nhánh `claude/festive-mendel-w28281`, **phát hành THẬT 19/12/2026**; dán Code.gs + Phiên bản mới, không migrate): **biểu theo hệ** — `report.pdf {system: true, template_id, ym, area_id?}` gộp các máy cùng khu vực, cùng biểu vào một biểu (`systemGrid_`/`systemSheet_`: mỗi hạng mục một nhóm, mỗi máy một hàng, cột Máy tên ngắn `sysLabels_`); `dossier.start {group: true}` mỗi hệ một mục (`k: 'S'`, tối đa 40 máy/mục); **việc bảo dưỡng M&E vào phần B** của biểu chính của máy, cả phiếu một máy (`mePmMonth_`, `meGridCells_`; ✓ ngày làm, – quá hạn, ⊘ hủy); app Báo cáo → nhóm *Theo hệ — mỗi biểu một tờ* + bảng việc M&E dưới bản xem trước; Hồ sơ tháng ô *Mỗi hệ thống một biểu* (HUONG_DAN Phần AW).

Bản `1.0.0-d1.32` (16/12/2026, nhánh `claude/gracious-thompson-dfvrzg`, **phát hành THẬT 17/12/2026**; dán Code.gs + Phiên bản mới, không migrate; cần M&E d4.54 trên máy chủ M&E): **Đọc lịch bảo dưỡng M&E** — máy chủ đọc cửa `feed.maintenance` của M&E bằng link + mã kết nối M&E đã có (`pm.me`, đệm 10 phút, since_rev; M&E không trả lời thì dùng bản cũ); Báo cáo → **Kế hoạch – Thực hiện** có thêm các dòng **M&E** (kế hoạch bảo trì, bước checklist, phiếu ngoài lịch dấu +, lọc *Làm ở*, Excel cột Làm ở + Phiếu M&E); **Kiểm tra hôm nay** thẻ *Việc M&E n*; phiếu kiểm có khung **Bảo dưỡng ở M&E** (hôm nay / quá hạn / sắp tới, chỉ để biết); Trạng thái hệ thống dòng *Lịch bảo dưỡng M&E* (HUONG_DAN Phần AN).

Bản `1.0.0-d1.30` (10/12/2026, nhánh `claude/jolly-brahmagupta-3vnfk3`, phát hành THẬT 10/12/2026; dán Code.gs + Phiên bản mới, không migrate): **Điện nước Phiên 6 — nối app ISO + rà soát cuối** — cửa chỉ-đọc `feed.isoEvidence` cho app ISO (mã biểu · ngày · số lượt, khóa `FEED_KEY_ISO`, hàm `adminCreateFeedKeyIso`): ngày có lượt kiểm của mẫu có *Mã biểu mẫu ISO* + **ngày đọc chỉ số điện nước** theo mã biểu ở Cấu hình (BM-CĐ-08-01); bản đầu (nhánh d1.5, 11/11) chưa từng vào `main` nên các lần dán Code.gs sau đã làm mất. Rà soát: ESLint (`npm run lint`), test đối chiếu bảng quyền ↔ hàm ↔ chỗ app gọi, test mở 37 màn × 4 cấp × iPhone/web; HUONG_DAN có mục **Tổng hợp** ở đầu (HUONG_DAN Phần AL).

Bản `1.0.0-d1.27` (09/12/2026, nhánh `claude/dazzling-fermi-g6mszi`, phát hành THẬT 09/12/2026; dán Code.gs + **`migrateSchema`** (schema 1.6.0, cột Meters.loss_tol_pct, sheet BalanceNotes) + Phiên bản mới, rồi "phát hành Checksheet"): **Thất thoát điện nước** (điện nước Phiên 5) — ngưỡng thất thoát **riêng** từng đồng hồ tổng (Sửa đồng hồ, Excel cột `loss_tol_pct`; trống = ngưỡng chung Cấu hình), cân bằng/báo cáo dùng ngưỡng riêng (cột Ngưỡng ghi "riêng"); **Chờ xử lý → Thất thoát** (C3+, khu vực mình): đồng hồ tổng Vượt ngưỡng / Nhánh lớn hơn tổng của tháng vừa xong (`meter.balanceAlerts`), **Ghi cách xử lý** (`meter.balanceNote`, dịch, chặn khi tháng đã chốt) → mục hết khỏi số chờ; Trang chủ dòng thất thoát; Chốt tháng nhắc mục chưa ghi; báo cáo tháng/PDF/Hồ sơ tháng/Excel thêm bảng **Cách xử lý thất thoát**. Không làm biểu giá (HUONG_DAN Phần AI).

Bản `1.0.0-d1.19` (07/12/2026, nhánh `claude/hopeful-dijkstra-76aj02`, phát hành THẬT 07/12/2026; dán Code.gs + Phiên bản mới, không migrate): **Bỏ xác nhận ngày** — Trưởng bộ phận mở lại ngày đã xác nhận (lý do + PIN) để kiểm bổ sung máy chưa kiểm; xác nhận hôm nay mà còn máy chưa kiểm thì cảnh báo (HUONG_DAN Phần AA).

Bản `1.0.0-d1.18` (07/12/2026, nhánh `claude/hopeful-dijkstra-76aj02`, phát hành THẬT 07/12/2026 — gồm cả d1.17; dán Code.gs + Phiên bản mới, không migrate): PDF báo cáo máy **bảng tự giãn theo số hạng mục** — biểu ít hạng mục chữ to, hàng cao; biểu dài vẫn một trang (HUONG_DAN Phần Z).

Bản `1.0.0-d1.17` (07/12/2026, nhánh `claude/hopeful-dijkstra-76aj02`, phát hành cùng d1.18): sửa PDF báo cáo máy bị 2 trang (định dạng bảng nhanh hơn), cột ngày nghỉ xám hết xuống hàng cuối (HUONG_DAN Phần Y).

Bản `1.0.0-d1.16` (07/12/2026, nhánh `claude/hopeful-dijkstra-76aj02`, phát hành THẬT 07/12/2026 — gồm cả d1.15; dán Code.gs + Phiên bản mới, không migrate): PDF báo cáo máy **chữ bảng to hơn**, ô kiểm đậm, **bỏ dòng tên mẫu**, vẫn một trang (HUONG_DAN Phần X).

Bản `1.0.0-d1.15` (07/12/2026, nhánh `claude/hopeful-dijkstra-76aj02`, phát hành cùng d1.16): sửa *Lỗi máy chủ* khi tải PDF báo cáo máy (bước trang trí lỗi thì bỏ qua); *Lỗi máy chủ* hiện chi tiết (HUONG_DAN Phần W).

Bản `1.0.0-d1.14` (07/12/2026, nhánh `claude/hopeful-dijkstra-76aj02`, phát hành THẬT 07/12/2026 — dán Code.gs + Phiên bản mới, không migrate): PDF báo cáo máy **logo to hơn** đặt cạnh tiêu đề, hàng **Người kiểm ghi tên** như bản xem trước (HUONG_DAN Phần V).

Bản `1.0.0-d1.13` (07/12/2026, nhánh `claude/hopeful-dijkstra-76aj02`, phát hành THẬT 07/12/2026 — dán Code.gs + Phiên bản mới, không migrate): bảng tháng ghi **thứ T2…CN dưới số ngày** (PDF, xem trước, Bảng tháng, Excel; HUONG_DAN Phần U).

Bản `1.0.0-d1.12` (07/12/2026, nhánh `claude/hopeful-dijkstra-76aj02`, phát hành THẬT 07/12/2026 — máy chủ THẬT dán Code.gs + Phiên bản mới, không migrate): phiếu báo cáo một máy **gọn một trang** — tiêu đề là tên thiết bị, ô tóm tắt thành một dòng (HUONG_DAN Phần T).

Bản `1.0.0-d1.11` (05/12/2026, nhánh `claude/blissful-lamport-k9hel7`, phát hành THẬT 07/12/2026 — máy chủ THẬT dán Code.gs + chạy `migrateSchema` (schema 1.3.0) theo Phần S): **Biểu kiểm tra & bảo dưỡng – Phiên 1** — **lịch ngày nghỉ** công ty (Quản trị › Lịch ngày nghỉ: nghỉ tuần, Lễ, Tết; mẫu theo ca/ngày bật *Nghỉ theo lịch công ty* thì ngày nghỉ không tính bỏ sót, ô xám trên bảng tháng/PDF); **ký hiệu như biểu giấy** ✓ ✗ △ ○ ● B, nút *Tất cả ✓* và *Máy dừng (B)*; **bộ 12 biểu kiểm tra & bảo dưỡng KB-01…12** (nút *Tạo bộ biểu kiểm tra & bảo dưỡng*; một biểu như biểu giấy — gán từng máy hoặc một thiết bị cho cả hệ thống). Kế hoạch các phiên tiếp theo: `KE_HOACH_CAC_PHIEN.md`.

## App làm gì

- **Thiết bị và khu vực lấy một chiều từ M&E** (cửa chỉ-đọc `feed.equipment` của M&E, mỗi giờ hoặc bấm *Cập nhật từ M&E*). Thiết bị chỉ sửa ở M&E. Tem QR M&E đang dán trên máy quét được luôn trong Checksheet.
- **Mẫu checksheet** có phiên bản: tần suất mỗi ca / ngày / tuần / tháng; hạng mục lấy từ thư viện (~34 hạng mục có sẵn: nhiệt độ, áp suất, điện áp, dòng 3 pha, độ rung, mức dầu, rò rỉ…) hoặc tự thêm. Kiểu tiêu chuẩn: khoảng, tối đa, tối thiểu, định mức ± %, không có; ngưỡng *Cần chú ý*; dòng 3 pha tự tính lệch pha. Tiêu chuẩn riêng cho từng máy.
- **Bộ mẫu theo biểu ISO** (d1.2): nút *Tạo bộ mẫu theo biểu ISO* tạo sẵn 23 mẫu từ bộ biểu kiểm tra BM-CĐ-xx của công ty (chưa gán máy, không tạo trùng); mỗi mẫu có **mã biểu mẫu** in trên PDF/Excel Bảng tháng.
- **Xóa hẳn mẫu** (d1.5): mẫu chưa có lượt kiểm thì Trưởng bộ phận/Quản trị xóa được; mẫu đã có lượt kiểm chỉ owner xóa, app báo trước số lượt kiểm/bất thường/lý do bỏ sót/ảnh sẽ bị xóa theo, gõ XÓA + PIN. Mã MS không cấp lại; điện thoại tự tải lại, không phải đăng nhập lại.
- **Bộ mẫu hằng ngày** (d1.3): nút *Tạo bộ mẫu hằng ngày* tạo sẵn 7 mẫu kiểm mỗi ngày (máy phát điện, phòng điện, máy nén khí, máy sấy lạnh, máy sấy hấp thụ, chiller, bơm chiller; mã HN-01…07, không tạo trùng). Mục "nếu có" máy không có thì bỏ ở *Tiêu chuẩn riêng* của máy (**Máy này không có**).
- **Biểu kiểm tra & bảo dưỡng** (d1.11): 12 biểu KB-01…12 soạn từ biểu giấy năm 2027 (máy nén khí, máy sấy, bình tích khí, chiller, tháp + bơm, hút ẩm, máy phát, chạy thử tuần máy phát, khí thải, thang máy, tủ điện hạ thế + tụ bù + phòng điện); ký hiệu như biểu, lịch ngày nghỉ công ty. Phần bảo dưỡng định kỳ theo kế hoạch năm làm ở phiên sau.
- **Màn kiểm**: tiêu chuẩn hiện ngay cạnh ô nhập, gõ tới đâu tô màu tới đó (Đạt / Cần chú ý / Không đạt), Không đạt bắt buộc ghi chú, chụp ảnh. Mất mạng vẫn lưu trên máy, có mạng tự gửi. Máy chủ đánh giá lại khi lưu và lưu kèm tiêu chuẩn lúc kiểm.
- **Trưởng bộ phận**: mục Không đạt chờ xử lý, máy bỏ sót kỳ kiểm (ghi lý do), xác nhận ngày (khóa sửa). Mỗi người chỉ thấy khu vực mình phụ trách.
- **Hồ sơ tháng, Chốt tháng** (d1.20, d1.22, d1.33): in cả tập tháng, ký, chốt; tháng đã chốt không ghi/sửa được và **in lại giữ nguyên bản đã ký** (mẫu, gán máy, ngày nghỉ như lúc chốt). Từ tháng 11 app **nhắc chuẩn bị năm sau** (ngày lễ/Tết, lịch bảo dưỡng).
- **Điện nước** (từ d1.7, đang làm theo 6 phiên; chuyển từ M&E): đồng hồ điện/nước theo khu vực, đồng hồ tổng – nhánh, hệ số nhân; chỉ số lũy kế ghi đúng giờ đọc (offline được, ảnh tùy chọn); chốt kỳ B1 (số chốt = lần đọc đầu tiên trong 24 giờ sau 00:00; thiếu thì báo *Thiếu số đo*, không chia đều). Có màn đồng hồ, ghi chỉ số, tem QR đồng hồ (d1.8); sự kiện đồng hồ, sửa nhiều chỉ số, Excel (d1.9); báo cáo tháng + cân bằng tổng – nhánh (d1.10); ngưỡng thất thoát riêng + Chờ xử lý → Thất thoát (d1.27); app ISO đọc ngày có chỉ số (d1.30) — xong cả 6 phiên.
- **App ISO đọc ngày có hồ sơ** (d1.30): cửa chỉ-đọc `feed.isoEvidence` trả mã biểu · ngày · số lượt (400 ngày gần nhất) của các mẫu có *Mã biểu mẫu ISO* và của chỉ số điện nước (mã biểu ở Cấu hình, mặc định BM-CĐ-08-01), khóa bằng mã kết nối riêng `FEED_KEY_ISO`. Không gửi tên máy, người, kết quả, chỉ số, ảnh; ISO không ghi gì sang Checksheet.
- **Bảng tháng** (lịch trên iPhone, bảng như phiếu giấy + biểu đồ xu hướng trên web) và **báo cáo** mỗi máy mỗi tháng: PDF (máy chủ dựng, logo công ty ở đầu trang) và Excel (có logo).

## Cấu trúc

| Thư mục | Nội dung |
| --- | --- |
| `index.html`, `config.js`, `sw.js`, `manifest.webmanifest`, `css/`, `js/` | App tĩnh (GitHub Pages, phạm vi `/CS/`, trang thử `/CS-thu/`) |
| `js/judge.js` | Đánh giá Đạt/Chú ý/Không đạt, ca, kỳ — cùng quy tắc với `server/src/17_judge.js` (test đối chiếu) |
| `assets/` | Biểu tượng app (bảng kẹp + dấu tick, SVG và PNG 180/192/512), ảnh nền |
| `vendor/` | jsQR 1.4.0 (quét QR), SheetJS 0.20.3 (Excel), qrcode-generator 2.0.4 (tem QR đồng hồ, MIT) |
| `server/src/` | Mã máy chủ theo mô-đun |
| `apps-script/` | `Code.gs` (tạo bằng `npm run build`) và `appsscript.json` để dán vào Apps Script |
| `i18n/labels.json` | Từ điển nhãn duy nhất [Việt, 中文] → `js/dict.js` và `LABELS` trong `Code.gs` |
| `tests/` | Giả lập Apps Script cho Node, test máy chủ, test giao diện Playwright |
| `tools/` | Ghép `Code.gs`, quét bí mật trước khi push |

## Lệnh

```
npm run build        # ghép server/src → apps-script/Code.gs, sinh js/dict.js, kiểm phiên bản khớp 4 nơi
npm test             # test máy chủ + đối chiếu app/máy chủ + đủ nhãn song ngữ
npm run test:ui      # test giao diện 390×844 và 1440×900 (cần Playwright)
npm run check        # build + test + quét bí mật
npm run lint         # ESLint (biến chưa khai báo, trùng tên hàm giữa các tệp server…; cần eslint cài sẵn)
```

Triển khai: xem `HUONG_DAN_TRIEN_KHAI.md`.

## Quy ước

- Repo public: không commit ID bảng tính, link `/exec` thật (trừ `config.js`), dữ liệu, PIN, khóa bí mật, logo công ty. Bí mật nằm trong Thuộc tính tập lệnh của Apps Script.
- Mọi tên lưu trữ trình duyệt có tiền tố `cs` (IndexedDB `cs_*`, Cache `cs-*`, localStorage `cs.*`; trang THỬ `cs_thu`) — chung origin `github.io` với M&E (`me*`) mà không đụng nhau.
- Biểu tượng app chỉ ở biểu tượng iPhone, màn đăng nhập và trang Hôm nay. Logo công ty chỉ ở báo cáo (PDF, Excel, bản xem trước) — quản trị tải lên trong app, lưu riêng tư trên Drive.
- Phiên bản phải khớp ở `package.json`, `server/src/00_config.js`, `config.js`, `sw.js` (build kiểm). Thêm tệp js mới thì thêm vào `FILES` của `sw.js`.
