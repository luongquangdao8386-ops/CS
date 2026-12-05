/* 36_forms: bộ mẫu "Biểu kiểm tra & bảo dưỡng" — dựng từ 12 biểu Excel năm 2027 người dùng gửi (05/12/2026).
 * TỆP DỮ LIỆU sinh bằng script từ các biểu (hạng mục, tiêu chuẩn, phương pháp, cách kiểm tra và xử lý khi không đạt ở trang
 * "HD kiểm tra"); sửa chữ ở đây hoặc ở màn Sửa mẫu của app. Dùng chung cơ chế bộ mẫu ISO (27_iso): template.isoList {set:'FORMS'},
 * template.isoSeed nhận khóa KB-xx (template_id cố định từ khóa, không tạo trùng).
 * Phiên 1 (d1.11): PHẦN KIỂM TRA HẰNG NGÀY của 11 biểu (mẫu theo ngày, nghỉ theo lịch công ty: Chủ nhật, lễ, Tết không kiểm, không
 * báo bỏ sót) + biểu chạy thử hằng tuần máy phát (KB-09, theo tuần). Hạng mục ghi ký hiệu như biểu: ✓ Đạt · ✗ Không đạt (bắt ghi
 * giá trị đo / hiện tượng, báo Trưởng bộ phận) · △ Đã điều chỉnh, sửa (Cần chú ý) · ○ Đã vệ sinh · ● Đã thay linh kiện · B Máy dừng.
 * MỖI MÁY MỘT PHIẾU: biểu giấy gộp nhiều máy được tách — KB-06 bơm (từng bơm) + KB-13 tháp giải nhiệt (từng tháp); KB-08 máy phát
 * (từng máy) + KB-14 phòng máy phát (bồn dầu, tủ hòa, ATS, phòng: một phiếu chung); KB-12 tủ điện (từng tủ) + KB-15 tủ tụ bù
 * (từng tủ) + KB-16 phòng điện (một phiếu chung). Hạng mục máy có thể không có (đồng hồ, quạt): formOpt_ — không bắt buộc, chọn
 * "Máy này không có" ở từng phép gán. Phần BẢO DƯỠNG ĐỊNH KỲ theo Kế hoạch năm: Phiên 2. */

/** Ký hiệu ghi biểu (chú thích trên biểu giấy) */
var FORM_SYM_CHOICES_ = [
  { code: 'OK', sym: '✓', vi: 'Đạt', zh: '正常', result: 'OK' },
  { code: 'NG', sym: '✗', vi: 'Không đạt', zh: '异常', result: 'FAIL' },
  { code: 'ADJ', sym: '△', vi: 'Đã điều chỉnh, sửa', zh: '已调整维修', result: 'WARN' },
  { code: 'CLEAN', sym: '○', vi: 'Đã vệ sinh', zh: '已清洁', result: 'OK' },
  { code: 'REPL', sym: '●', vi: 'Đã thay linh kiện', zh: '已更换零件', result: 'OK' },
  { code: 'STOP', sym: 'B', vi: 'Máy dừng, dự phòng', zh: '停机备用', result: 'OK' }
];
/** Biểu chạy thử máy phát: không có B, thêm MĐ (tuần này máy đã chạy khi mất điện ≥ 15 phút) */
var FORM_GEN_CHOICES_ = FORM_SYM_CHOICES_.slice(0, 5).concat([{ code: 'OUTAGE', sym: 'MĐ', vi: 'Đã chạy khi mất điện ≥ 15 phút', zh: '停电已运行≥15分钟', result: 'OK' }]);

/** Hạng mục ghi ký hiệu: [nhóm, tên Việt, tên Trung, tiêu chuẩn Việt, Trung, cách kiểm Việt, Trung] */
function formSym_(r, choices) {
  return { group_key: r[0], name_vi: r[1], name_zh: r[2], input_type: 'CHOICE', std_type: 'NONE', std_text_vi: r[3], std_text_zh: r[4],
    how_vi: r[5] || '', how_zh: r[6] || '', required: true, choices_json: (choices || FORM_SYM_CHOICES_).map(function (c) { return Object.assign({}, c); }) };
}

/** Hạng mục ghi ký hiệu mà có máy không có (đồng hồ, quạt…): không bắt buộc → tắt được ở từng phép gán ("Máy này không có") */
function formOpt_(r, choices) {
  var it = formSym_(r, choices);
  it.required = false;
  return it;
}

/** Hạng mục số của biểu chạy thử máy phát: isoNum_ + chữ tiêu chuẩn trên biểu */
function formNum_(group, vi, zh, unit, std, min, max, stdVi, stdZh) {
  var it = isoNum_(group, vi, zh, unit, std, min, max, { stdVi: stdVi, stdZh: stdZh });
  return it;
}

var FORM_TEMPLATES_ = [
  { key: 'KB-01', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Máy nén khí – kiểm tra hằng ngày', name_zh: '空压机–每日点检',
    note_vi: 'Thiết bị: Máy nén khí trục vít đơn không dầu, làm mát nước.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['VISUAL', 'Màn hình, đèn báo, bộ đếm giờ vật tư', '显示屏、指示灯、耗材计时', 'Không báo lỗi / quá hạn', '无故障报警，耗材未超期', 'Nhìn: Xem đèn: Nguồn sáng, Chạy sáng, Báo lỗi tắt. Trên màn hình xem không có thông báo lỗi; vào Menu → Thông số chạy, xem giờ đã dùng của nước bôi trơn (200 h), lọc nước (1000 h), lọc gió (1000 h), mỡ (2000 h). — Không đạt: Ghi tên lỗi hiện trên màn hình, báo tổ trưởng; không reset khi chưa rõ nguyên nhân. Vật tư sắp hết giờ → chuẩn bị vật tư thay.', '目视：电源灯、运行灯亮，故障灯灭；屏幕无报警。菜单→运行参数，查看润滑水(200h)、水滤(1000h)、空滤(1000h)、润滑脂(2000h)使用时间。 — 异常处理：记录报警名称并上报，未查明原因不得复位；耗材将到期时提前备料。']),
      formSym_(['LEVEL', 'Mực nước bình tách nước-khí', '水气桶水位（水位镜）', 'Trong vạch, có thể hơi cao', '在正常范围或略高', 'Nhìn: Trước khi chạy máy và khi đang chạy, nhìn kính thăm mực nước trên bình tách nước-khí. Mực nước phải nằm trong vạch bình thường, có thể hơi cao. — Không đạt: Thấp: kiểm tra thùng nước tinh khiết và van bổ sung nước. Cao: kiểm tra van xả tự động. Quá thấp hoặc quá cao → dừng máy, báo tổ trưởng.', '目视：开机前及运行中查看水气桶水位镜，水位在正常范围或略高。 — 异常处理：水位低：检查纯净水桶及补水阀；水位高：检查自动排水阀；过高或过低应停机上报。']),
      formSym_(['PRESS', 'Áp suất cấp khí', '供气压力', '0,60 ~ 0,80 MPa', '加载 0.60 / 卸载 0.80 MPa', 'Màn hình: Khi máy đang chạy, xem "Áp suất cấp khí" trên màn hình. Máy nạp tải khi áp xuống 0,60 MPa và xả tải khi lên 0,80 MPa; áp suất phải dao động trong khoảng này. — Không đạt: Áp thấp: kiểm tra rò rỉ đường ống, lọc gió tắc, dùng khí quá nhiều. Áp cao hoặc van an toàn xì: dừng máy, báo tổ trưởng.', '看屏：运行中查看屏幕"供气压力"，应在加载 0.60 ~ 卸载 0.80 MPa 之间。 — 异常处理：压力低：检查管路泄漏、空滤堵塞、用气量过大；压力高或安全阀起跳：停机上报。']),
      formSym_(['TEMP', 'Nhiệt độ khí xả', '排气温度', '≤ 60 ℃ (65 ℃ máy tự dừng)', '≤ 60 ℃（65 ℃ 自动停机）', 'Màn hình: Khi máy chạy tải ổn định từ 30 phút trở lên, xem "Nhiệt độ khí xả" trên màn hình: ≤ 60 ℃ và không cao hơn nhiệt độ phòng quá 20 ℃. Máy tự dừng ở 65 ℃. — Không đạt: Kiểm tra thông gió phòng máy, nước làm mát, lõi lọc nước tắc, van ngắt nước. Máy đã dừng vì nhiệt cao: tìm ra nguyên nhân rồi mới reset.', '看屏：稳定加载运行30分钟以上，查看"排气温度" ≤ 60 ℃，且不高于环境温度+20 ℃；65 ℃自动停机。 — 异常处理：检查机房通风、冷却水、水滤芯堵塞、断水阀；高温停机须查明原因后再复位。']),
      formSym_(['TEMP', 'Nhiệt độ phòng máy', '机房环境温度', '2 ~ 40 ℃', '2 ~ 40 ℃', 'Màn hình: Xem "Nhiệt độ môi trường" trên màn hình hoặc nhiệt kế phòng máy: 2 ~ 40 ℃. — Không đạt: Trên 40 ℃: mở cửa, bật quạt thông gió, dọn vật chắn cửa gió. Phòng nóng kéo dài → báo tổ trưởng.', '看屏：查看屏幕"环境温度"或机房温度计，应为 2 ~ 40 ℃。 — 异常处理：高于40 ℃：开门、开排风扇、清除进出风口障碍物；持续高温上报。']),
      formSym_(['LEVEL', 'Thùng nước tinh khiết', '纯净水桶水位', 'Đủ nước cho 1 lần thay', '足够一次换水量', 'Nhìn: Nhìn mực nước trong thùng nước tinh khiết; phải đủ cho 1 lần thay nước tự động (máy tự thay nước bôi trơn mỗi 200 h). — Không đạt: Bổ sung nước tinh khiết đạt chất lượng. Không dùng nước máy, nước giếng.', '目视：查看纯净水桶水位，须足够一次自动换水量（每200小时自动换水）。 — 异常处理：补充合格纯净水，严禁使用自来水、井水。']),
      formSym_(['VISUAL', 'Van tự động bổ sung / xả nước', '自动补水 / 排水电磁阀', 'Hoạt động bình thường', '动作正常', 'Nghe/nhìn: Nghe tiếng van điện từ tác động; khi mực nước cao, nhìn thấy nước chảy ra ở đường xả; mực nước trong kính thăm giữ ổn định. — Không đạt: Van không tác động hoặc xả liên tục: kiểm tra van điện từ, vệ sinh hoặc thay; báo tổ trưởng.', '听/看：听电磁阀动作声；水位高时排水口有水排出；水位镜水位保持稳定。 — 异常处理：电磁阀不动作或持续排水：检查、清洗或更换电磁阀并上报。']),
      formSym_(['MECH', 'Tiếng ồn, rung động khi chạy', '运行噪音、振动', 'Không tiếng lạ, không rung', '无异响，无异常振动', 'Nghe: Đứng cạnh máy nghe 1 ~ 2 phút khi máy chạy tải; nhìn ống, giá đỡ có rung mạnh không. Không chạm vào phần quay. — Không đạt: Có tiếng lạ (va đập, rít, gõ) hoặc rung mạnh → dừng máy, báo tổ trưởng.', '耳听：加载运行时在机旁听 1~2 分钟，观察管路、支架有无异常振动；勿触碰旋转部件。 — 异常处理：有撞击、尖叫等异响或剧烈振动：停机上报。']),
      formSym_(['VISUAL', 'Rò rỉ khí, nước: ống, đầu nối, van', '管路、接头、阀门漏气漏水', 'Không rò rỉ', '无泄漏', 'Nghe/nhìn: Nghe tiếng xì khí; nhìn vết nước ở đầu nối, van, ống mềm, đáy máy và quanh bình tách. — Không đạt: Đánh dấu điểm rò, ghi vào bảng bất thường. Rò nhỏ: siết lại. Rò lớn: dừng máy, xả áp về 0 rồi mới sửa.', '听/看：听有无漏气声；查看接头、阀门、软管、机底及水气桶周围有无水迹。 — 异常处理：标记泄漏点并记录；轻微泄漏紧固处理；严重泄漏停机泄压后维修。']),
      formSym_(['VISUAL', '5S thân máy và khu vực xung quanh', '设备本体及周边5S', 'Sạch, gọn, thông thoáng', '清洁、整齐、通风', 'Nhìn: Lau bụi thân máy; dọn dụng cụ, vật lạ; không để đồ chắn cửa hút gió, cửa thoát gió; sàn khô, không đọng nước. — Không đạt: Dọn ngay; khu vực ẩm ướt do rò nước → xử lý như mục 9.', '目视：清洁机身灰尘；清理工具杂物；进出风口无遮挡；地面干燥无积水。 — 异常处理：立即整理；漏水导致潮湿按第9项处理。'])
    ] },
  { key: 'KB-02', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Máy sấy hấp thụ (sấy khô) – kiểm tra hằng ngày', name_zh: '吸干机–每日点检',
    note_vi: 'Thiết bị: Máy sấy hấp thụ – hệ thống khí nén. Mang găng tay, kính bảo hộ; đeo nút tai khi đứng gần máy lúc tháp tái sinh xả khí. Trước khi tháo lọc, tiêu âm, van: đóng van khí vào và ra, xả hết áp, đồng hồ về 0 rồi mới tháo. Làm trong tủ điện: ngắt nguồn, khóa, treo biển.',
    note_zh: '点检及维修保养记录表—每日点检部分。佩戴手套、护目镜，再生排气时佩戴耳塞。拆卸滤芯、消音器、阀门前：关闭进出口阀，泄压至压力表归零后再操作。电控箱作业：断电、上锁挂牌。保养后缓慢开启阀门，确认无泄漏。',
    items: [
      formSym_(['VISUAL', 'Bảng điều khiển, đèn báo', '控制面板、指示灯', 'Bình thường, không báo lỗi', '显示正常，无报警', 'Nhìn: Nhìn đèn nguồn, đèn tháp A/B đang làm việc, xem có đèn hay mã báo lỗi không. — Không đạt: Ghi mã lỗi, báo tổ trưởng. Không reset nhiều lần.', '目视：查看电源灯、A/B塔工作灯，有无报警灯或故障代码。 — 异常处理：记录故障代码并报告班长，勿反复复位。']),
      formSym_(['PRESS', 'Áp suất khí vào', '进气压力', '0,6 ~ 0,8 MPa', '按空压机设定压力', 'Đồng hồ: Đọc đồng hồ áp đầu vào máy sấy. — Không đạt: Thấp: kiểm tra máy nén khí, van vào. Cao: báo tổ trưởng.', '看表：读取进气压力表。 — 异常处理：偏低：检查空压机、进气阀；偏高：报告班长。']),
      formSym_(['PRESS', 'Áp suất khí ra', '出气压力', 'Áp vào − áp ra ≤ 0,03 MPa', '进出口压差 ≤ 0.03 MPa', 'Đồng hồ: Đọc đồng hồ áp đầu ra, so với áp vào. — Không đạt: Chênh lớn: lõi lọc hoặc hạt hút ẩm tắc → báo, lên kế hoạch thay lọc.', '看表：读取出气压力表，与进气压力比较。 — 异常处理：压差大：滤芯或吸附剂堵塞，报告并安排更换。']),
      formSym_(['PRESS', 'Áp suất tháp tái sinh', '再生塔压力', '≤ 0,05 MPa (khi đang xả)', '再生排气时 ≤ 0.05 MPa', 'Đồng hồ: Đọc đồng hồ của tháp đang xả (tháp không làm việc). — Không đạt: Cao: bộ tiêu âm tắc hoặc van xả không mở → vệ sinh tiêu âm (bảo dưỡng mục 4), báo.', '看表：读取正在再生排气的塔的压力表。 — 异常处理：偏高：消音器堵塞或排气阀未开，清洁消音器并报告。']),
      formSym_(['VISUAL', 'Chuyển tháp A/B, van chuyển tháp', 'A/B塔切换、切换阀', 'Đúng chu kỳ, van không kẹt', '按周期切换，无卡滞', 'Nhìn/nghe: Quan sát đèn và đồng hồ hai tháp; nghe tiếng xả khi chuyển tháp. — Không đạt: Không chuyển hoặc kẹt: báo ngay, kiểm tra van điện từ.', '看/听：观察两塔指示灯和压力表，听切换排气声。 — 异常处理：不切换或卡滞：立即报告，检查电磁阀。']),
      formSym_(['VISUAL', 'Van xả nước tự động lọc trước', '前置过滤器自动排水阀', 'Xả bình thường, không kẹt', '排水正常，无卡滞', 'Nghe/nhìn: Nhấn nút test hoặc nghe tiếng xả; nhìn cốc lọc có đọng nước không. — Không đạt: Không xả: xả tay, vệ sinh van. Xả liên tục: báo thay van.', '听/看：按测试键或听排水声，观察滤杯有无积水。 — 异常处理：不排水：手动排水并清洁阀；连续排气：报告更换。']),
      formSym_(['VISUAL', 'Bộ tiêu âm khí xả tái sinh', '再生排气消音器', 'Thông, không phun bụi hạt', '无堵塞，无粉尘喷出', 'Nhìn: Nhìn cửa xả khi tháp tái sinh xả khí. — Không đạt: Có bụi trắng: hạt hút ẩm bị vỡ → báo. Tắc: vệ sinh hoặc thay.', '目视：再生排气时观察消音器出口。 — 异常处理：有白色粉尘：吸附剂破碎，报告；堵塞：清洁或更换。']),
      formSym_(['VISUAL', 'Rò rỉ khí: đầu nối, van, đường ống', '接头、阀门、管路泄漏', 'Không rò rỉ', '无泄漏', 'Nghe: Nghe tiếng xì ở đầu nối, van, đường ống; dùng tay cảm nhận. — Không đạt: Đánh dấu chỗ rò, ghi bảng bất thường; siết hoặc thay gioăng khi dừng máy.', '耳听：听接头、阀门、管路有无漏气声，用手感知。 — 异常处理：标记漏点并记录，停机时紧固或更换密封圈。']),
      formSym_(['VISUAL', '5S thân máy và khu vực xung quanh', '设备本体及周边5S', 'Sạch, gọn, thông thoáng', '清洁、整齐、通风', 'Nhìn: Nhìn thân máy, sàn, lối đi, khe gió tủ điện. — Không đạt: Dọn vệ sinh ngay, không để vật cản quanh máy.', '目视：查看机体、地面、通道及电控箱散热口。 — 异常处理：立即清理，设备周边不得堆放杂物。'])
    ] },
  { key: 'KB-03', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Máy sấy lạnh – kiểm tra hằng ngày', name_zh: '冷干机–每日点检',
    note_vi: 'Thiết bị: Máy sấy lạnh MIKOVS HD-069 (6,9 m³/min). Thứ tự chạy: bật máy sấy trước, chờ 3–5 phút mới chạy máy nén khí; khi dừng: tắt máy nén khí trước, sau đó mới tắt máy sấy. Sau khi tắt, chờ ít nhất 3 phút mới bật lại máy sấy. Không tự mở, nạp hay xả gas lạnh.',
    note_zh: '点检及维修保养记录表—每日点检部分。开机顺序：先开冷干机，3–5分钟后再开空压机；停机时先停空压机，再停冷干机。冷干机停机后至少等待3分钟再启动。不得自行打开、充注或排放冷媒。',
    items: [
      formSym_(['VISUAL', 'Nguồn điện, đèn báo, công tắc', '电源、指示灯、开关', 'Đèn sáng, máy chạy tốt', '指示正常，运行正常', 'Nhìn: Nhìn đèn nguồn, đèn chạy trên mặt máy; công tắc ở vị trí ON; nghe máy đang chạy. — Không đạt: Kiểm tra aptomat, nguồn 220 V; báo tổ trưởng để quyết định chạy by-pass hay dừng máy nén khí.', '目视：查看面板电源灯、运行灯；开关在ON位置；听设备运行声音。 — 异常处理：检查空开及220V电源；报告组长决定走旁通或停空压机。']),
      formSym_(['PRESS', 'Áp suất gas lạnh (đồng hồ gas)', '冷媒压力（冷媒压力表）', 'Kim trong vùng xanh', '指针在绿区', 'Đồng hồ: Cho máy chạy có tải ≥ 10 phút rồi đọc đồng hồ gas; nhìn kim có ổn định không. — Không đạt: Kim thấp: có thể thiếu gas, rò gas. Kim cao: dàn ngưng bẩn, quạt hỏng, phòng nóng. Ghi giá trị, thổi bụi dàn ngưng, báo thợ lạnh.', '看表：带载运行≥10分钟后读冷媒压力表，观察指针是否稳定。 — 异常处理：偏低：可能缺冷媒或泄漏；偏高：冷凝器脏、风扇故障或室温高。记录数值，清洁冷凝器，通知制冷人员。']),
      formSym_(['PRESS', 'Áp suất khí nén (đồng hồ khí)', '压缩空气压力（气压表）', '≤ 1,0 MPa', '≤ 1.0 MPa', 'Đồng hồ: Đọc đồng hồ áp suất khí; so với áp suất cài đặt của máy nén khí. — Không đạt: > 1,0 MPa: báo ngay, chỉnh áp máy nén khí. Thấp hơn nhiều so với máy nén khí: kiểm tra lọc tắc, rò khí.', '看表：读取气压表，并与空压机设定压力比较。 — 异常处理：>1.0MPa：立即报告并调整空压机压力；明显偏低：检查过滤器堵塞或泄漏。']),
      formSym_(['VISUAL', 'Ống khí ra', '出气管', 'Mát, không đọng nước', '微凉，无冷凝水', 'Sờ tay: Sờ ống khí ra sau máy sấy (không sờ ống vào). Mở thử van xả cuối đường ống xem có nước. — Không đạt: Ống ra ấm như ống vào: máy không làm lạnh. Có nước sau máy sấy: van xả kẹt hoặc quá tải. Báo bảo trì.', '手摸：手摸冷干机出气管（勿摸进气管）；打开管路末端排水阀查看是否有水。 — 异常处理：出气管与进气管一样热：不制冷；后段有水：排水阀卡滞或超负荷。通知维修。']),
      formSym_(['VISUAL', 'Van xả nước tự động', '自动排水阀', 'Xả đều, không kẹt', '排水正常，无卡滞', 'Xem/nghe: Nghe tiếng xả, nhìn đầu ống xả; nhấn nút TEST hoặc mở van xả tay (nếu có). — Không đạt: Không ra nước: lưới lọc tắc → vệ sinh. Xì liên tục: van kẹt mở → vệ sinh hoặc thay van.', '听/看：听排水声、看排水口；按TEST键或打开手动排水阀（如有）。 — 异常处理：不排水：滤网堵塞→清洗；连续排气：阀卡开→清洗或更换。']),
      formSym_(['VISUAL', 'Quạt dàn ngưng', '冷凝器风扇', 'Quay êm, gió nóng thổi ra', '运转平稳，出热风', 'Xem/nghe: Nhìn cánh quạt quay; đặt tay phía sau dàn ngưng (bên ngoài lưới) cảm nhận gió ấm. — Không đạt: Kim gas cao mà quạt không quay, quạt kêu lạ, rung: tắt máy, báo bảo trì.', '看/听：观察风扇转动；手放在冷凝器出风侧（网罩外）感受热风。 — 异常处理：冷媒压力高而风扇不转、有异响或振动：停机并通知维修。']),
      formSym_(['VISUAL', 'Máy nén lạnh', '制冷压缩机', 'Chạy êm, không tiếng lạ', '运行平稳，无异响振动', 'Nghe: Đứng cạnh máy nghe tiếng máy nén lạnh; nhìn thân máy, chân đế có rung không. — Không đạt: Tiếng gõ, rít, rung mạnh hoặc tự ngắt nhiều lần: tắt máy, báo bảo trì, không bật lại liên tục.', '耳听：在机旁听压缩机运行声，观察机身及底座有无振动。 — 异常处理：有敲击声、尖叫声、强烈振动或频繁跳停：停机通知维修，勿反复启动。']),
      formSym_(['VISUAL', 'Rò rỉ khí nén, vết dầu ống gas', '压缩空气泄漏、冷媒管油迹', 'Không rò rỉ, không vết dầu', '无泄漏，无油迹', 'Xem/nghe: Nghe tiếng xì ở đầu nối khí vào/ra (ren ZG 2"), van, ống xả; nhìn vết dầu ở ống đồng, mối hàn, van nạp gas. — Không đạt: Rò khí: đánh dấu, xả áp rồi siết/quấn lại băng tan. Vết dầu ở ống gas (dấu hiệu rò gas): báo thợ lạnh.', '听/看：听进出气接头（ZG2″螺纹）、阀门、排水管有无漏气声；查看铜管、焊点、充注阀有无油迹。 — 异常处理：漏气：做标记，泄压后紧固或重缠生料带；冷媒管有油迹（冷媒泄漏迹象）：通知制冷人员。']),
      formSym_(['VISUAL', '5S máy và khu vực, lối gió', '设备及周边5S、通风', 'Sạch, gọn, thông thoáng', '清洁、通风、无遮挡', 'Nhìn: Nhìn quanh máy: cửa gió vào/ra dàn ngưng, mặt máy, sàn quanh máy. — Không đạt: Dọn ngay vật che chắn; phòng quá nóng thì báo để tăng thông gió.', '目视：检查冷凝器进出风口、机身及周边地面。 — 异常处理：立即清除遮挡物；室温过高时报告并加强通风。'])
    ] },
  { key: 'KB-04', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Bình tích khí – kiểm tra hằng ngày', name_zh: '储气罐–每日点检',
    note_vi: 'Thiết bị: Bình tích khí – hệ thống khí nén. Đồng hồ: đọc đồng hồ áp suất gắn trên bình khi máy nén đang chạy, mắt nhìn thẳng mặt đồng hồ; đơn vị MPa (1 MPa = 10 bar). An toàn: bình chịu áp lực – không tự chỉnh, không tháo kẹp chì van an toàn. Mở van xả đáy từ từ, đứng tránh hướng xả, đeo kính.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['PRESS', 'Áp suất bình (đồng hồ trên bình)', '储气罐压力（罐体压力表）', '0,6~0,8 MPa (< P cho phép)', '0.6~0.8 MPa，低于最高工作压力', 'Đồng hồ: Đọc đồng hồ áp suất trên thân bình khi máy nén đang chạy (lúc tải). — Không đạt: Cao gần áp cho phép: báo ngay, kiểm tra cài đặt máy nén. Thấp: kiểm tra máy nén, rò rỉ.', '看表']),
      formSym_(['PRESS', 'Đồng hồ áp suất: kim, mặt kính', '压力表指针、表盘', 'Kim không rung, kính tốt', '指针稳定，表盘完好', 'Nhìn: Nhìn kim đồng hồ: dao động đều theo tải/không tải, không rung giật; mặt kính không vỡ, không mờ nước. — Không đạt: Kim kẹt, rung mạnh, kính vỡ: báo thay đồng hồ.', '目视']),
      formSym_(['VISUAL', 'Xả nước ngưng tại van xả đáy', '罐底排水阀排放冷凝水', 'Xả hết nước, van đóng kín', '排净积水，阀门关严', 'Xả tay: Mở từ từ van xả đáy đến khi hết nước, chỉ còn khí thì đóng lại. Có van xả tự động: nghe tiếng xả, nhìn nước thoát. — Không đạt: Nước nhiều, lẫn dầu: báo kiểm tra máy nén / máy sấy. Van không đóng kín: báo sửa.', '手动排水']),
      formSym_(['VISUAL', 'Van an toàn: xì khí, kẹp chì', '安全阀：漏气、铅封', 'Không xì, còn kẹp chì', '无漏气，铅封完好', 'Nghe/nhìn: Nghe tiếng xì ở cửa xả van an toàn; nhìn kẹp chì còn nguyên. — Không đạt: Xì khí, mất kẹp chì: báo trưởng bộ phận, không tự chỉnh van.', '听/看']),
      formSym_(['VISUAL', 'Rò rỉ: mặt bích, đầu nối, van', '法兰、接头、阀门泄漏', 'Không rò rỉ', '无泄漏', 'Nghe: Nghe tiếng xì tại mặt bích, đầu nối, van, đường ống quanh bình. — Không đạt: Rò: đánh dấu, ghi vào bảng bất thường, báo sửa.', '耳听']),
      formSym_(['VISUAL', 'Thân bình: gỉ, móp, phồng, bong sơn', '罐体：锈蚀、凹陷、鼓包、掉漆', 'Không gỉ, móp, phồng', '无锈蚀、变形、鼓包', 'Nhìn: Nhìn toàn thân bình, chú ý mối hàn và đáy bình. — Không đạt: Phồng, móp, nứt, rò ở mối hàn: báo ngay, đề nghị dừng, xả áp bình.', '目视']),
      formSym_(['VISUAL', 'Van vào/ra, van bypass đúng vị trí', '进出口阀、旁通阀位置', 'Đúng vị trí vận hành', '按运行状态开/关', 'Nhìn: Nhìn tay van vào/ra và van bypass (nếu có) đúng vị trí vận hành. — Không đạt: Sai vị trí: báo tổ trưởng trước khi chỉnh lại.', '目视']),
      formSym_(['VISUAL', 'Chân đế, bu lông neo, 5S xung quanh', '支座、地脚螺栓、周边5S', 'Chắc, sạch, không vật cản', '牢固、清洁、无障碍物', 'Nhìn: Nhìn chân đế, bu lông neo; khu vực quanh bình sạch, không để vật cản lối đi, van xả. — Không đạt: Bu lông lỏng: báo siết. Vật cản: dọn ngay trong ca.', '目视'])
    ] },
  { key: 'KB-05', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Chiller – kiểm tra hằng ngày', name_zh: '冷水机组–每日点检',
    note_vi: 'Thiết bị: Chiller trục vít giải nhiệt nước Midea SCWE230M. Đọc thông số: đăng nhập màn hình cảm ứng → MAIN → STATUS → TEMP/PRES. Máy 1 máy nén: chỉ đọc các dòng "1#". Áp suất trên màn hình là kPa (1 MPa = 1000 kPa). Mục 3–10 đọc trên cùng trang này.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['VISUAL', 'Màn hình cảm ứng, đèn báo, cảnh báo', '触摸屏、指示灯、报警记录', 'Không báo lỗi, chế độ đúng', '无报警，运行模式正确', 'Nhìn: Trang chính: trạng thái "Running", không có biểu tượng Alarm nhấp nháy. Xem lỗi: MAIN → STATUS → Message. — Không đạt: Ghi mã lỗi, tra bảng lỗi mục 5.1 sách HD, báo tổ trưởng. Không reset nhiều lần liên tiếp.', '目视']),
      formSym_(['ELEC', 'Điện áp nguồn 3 pha', '三相电源电压', '380 V ± 10 %, lệch ≤ 2 %', '380V±10%，不平衡≤2%', 'Đồng hồ: Đồng hồ V tại tủ cấp nguồn chiller, đọc 3 pha L1-L2, L2-L3, L3-L1 (hoặc thợ điện đo bằng đồng hồ vạn năng). — Không đạt: Ngoài 342 ~ 418 V hoặc lệch > 2 %: báo bộ phận điện; nặng thì dừng máy.', '看表']),
      formSym_(['ELEC', 'Dòng điện máy nén', '压缩机运行电流', '≤ định mức, lệch pha ≤ 5 %', '≤额定值，电流不平衡≤5%', 'Màn hình: Màn hình TEMP/PRES → "1#Comp. Current Feedback" (A). So với dòng định mức trên nameplate. Lệch pha: thợ điện đo ampe kìm. — Không đạt: Vượt định mức: kiểm tra nguồn, nước giải nhiệt, cao áp; báo kỹ thuật.', '看屏']),
      formSym_(['TEMP', 'Nhiệt độ nước lạnh ra (LWT)', '冷冻水出水温度', '5 ~ 15 °C, ổn định', '5~15°C，稳定', 'Màn hình: Màn hình TEMP/PRES → "Evaporator LWT". — Không đạt: Kiểm tra nhiệt độ cài đặt, bơm và van nước lạnh; báo tổ trưởng.', '看屏']),
      formSym_(['VISUAL', 'Chênh lệch nước lạnh vào – ra', '冷冻水进出水温差', '3 ~ 8 °C', '3~8°C', 'Màn hình: Màn hình TEMP/PRES → "Evaporator EWT" trừ "Evaporator LWT". — Không đạt: < 3 °C: tải nhỏ / lưu lượng lớn. > 8 °C: thiếu lưu lượng → kiểm tra bơm, van, lọc Y nước lạnh.', '看屏']),
      formSym_(['TEMP', 'Nhiệt độ nước giải nhiệt vào / ra', '冷却水进/出水温度', 'Vào 19~40 °C, ra 22~45 °C', '进水19~40°C，出水22~45°C', 'Màn hình: Màn hình TEMP/PRES → "Condenser EWT" (vào) và "Condenser LWT" (ra). — Không đạt: Nóng quá: kiểm tra tháp giải nhiệt (quạt, phun nước), bơm GN, lọc Y. Lạnh quá: báo kỹ thuật chỉnh van 3 ngả.', '看屏']),
      formSym_(['PRESS', 'Áp suất ngưng tụ (cao áp)', '冷凝压力（高压）', '1000 ~ 1500 kPa', '1000~1500 kPa', 'Màn hình: Màn hình TEMP/PRES → "1#Discharge Pres." (cột trái, dòng cuối), đơn vị kPa. — Không đạt: Cao: kiểm tra nước giải nhiệt (nhiệt độ, lưu lượng), ống bình ngưng bẩn. Thấp: báo kỹ thuật.', '看屏']),
      formSym_(['PRESS', 'Áp suất bay hơi (thấp áp)', '蒸发压力（低压）', '300 ~ 600 kPa', '300~600 kPa', 'Màn hình: Màn hình TEMP/PRES → "1#Suction Pres." (cột phải), đơn vị kPa. — Không đạt: Thấp: thiếu lưu lượng nước lạnh, lọc Y tắc, thiếu gas → báo kỹ thuật dò rò rỉ.', '看屏']),
      formSym_(['TEMP', 'Nhiệt độ khí xả máy nén', '压缩机排气温度', '≥ 45 °C, không báo xả cao', '≥45°C，无排温过高报警', 'Màn hình: Màn hình TEMP/PRES → "1#Discharge Temp." (cột trái). — Không đạt: Luôn < 45 °C: nguy cơ hồi lỏng → báo kỹ thuật (chỉ người có chuyên môn chỉnh van cấp dịch). Báo xả cao: dừng, báo.', '看屏']),
      formSym_(['TEMP', 'Chênh lệch nhiệt độ ngưng tụ', '冷凝温差（冷凝温度-冷却出水）', '≤ 6 °C (> 6: vệ sinh ống)', '≤6°C（>6°C需清洗铜管）', 'Màn hình: Màn hình TEMP/PRES → "Condenser LWT And Saturated Condensing Temp. Difference" (cột trái, dòng 3). — Không đạt: > 6 °C: ống bình ngưng bám cáu → lập kế hoạch vệ sinh ống, kiểm tra chất lượng nước GN.', '看屏']),
      formSym_(['LEVEL', 'Mức dầu, kính hồi dầu', '油位、回油视镜', 'Giữa kính xem dầu', '油位在视镜中间', 'Nhìn: Kính xem dầu trên máy nén / bình tách dầu; kính hồi dầu phía bình bay hơi. — Không đạt: Thấp rõ rệt hoặc dầu đục: báo kỹ thuật, chỉ bổ sung dầu cùng loại hãng.', '目视']),
      formSym_(['MECH', 'Tiếng ồn, rung; rò rỉ nước, dầu', '噪音、振动；漏水、漏油', 'Không tiếng lạ, không rò rỉ', '无异响，无泄漏', 'Nghe/nhìn: Đứng cách máy 1 m nghe; nhìn mối nối, mặt bích, van, sàn dưới máy. — Không đạt: Tiếng va đập, rung mạnh: dừng máy, báo ngay. Rò nước/dầu: lau, đánh dấu, báo sửa.', '听/看']),
      formSym_(['VISUAL', '5S thân máy và khu vực xung quanh', '机组本体及周边5S', 'Sạch, gọn, thông thoáng', '清洁、整齐、通风', 'Nhìn: Nhìn thân máy, tủ điện, sàn và lối đi quanh máy. — Không đạt: Dọn ngay; vật cản, dầu loang: xử lý trong ca.', '目视'])
    ] },
  { key: 'KB-06', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Bơm nước chiller – kiểm tra hằng ngày', name_zh: '冷冻/冷却水泵–每日点检',
    note_vi: 'Thiết bị: Bơm nước lạnh, bơm nước làm mát chiller — mỗi bơm một phiếu (gán mẫu này cho từng bơm). Đồng hồ: đọc áp suất đầu hút / đầu đẩy và ampe kế ở tủ điện bơm khi bơm đang chạy. Bơm dự phòng không chạy: chọn B. Mức chuẩn áp suất = số đo khi hệ thống chạy ổn định, lọc sạch.',
    note_zh: '点检及维修保养记录表—每日点检部分。每台水泵一张表（冷冻水泵、冷却水泵分别分配）。水泵运行时读进/出口压力表及配电柜电流表；备用泵未运行选B。压力基准值＝系统稳定运行、过滤器清洁时的读数。',
    items: [
      formSym_(['PRESS', 'Áp suất hút / đẩy của bơm', '水泵进/出口压力', 'Lệch ≤ 10 % mức chuẩn', '与基准值偏差≤10%', 'Đồng hồ: Đồng hồ áp suất đầu hút và đầu đẩy của bơm khi bơm đang chạy; so với mức chuẩn. — Không đạt: Áp đẩy giảm, áp hút tụt sâu: lọc Y tắc, có khí, van đóng; bơm nước làm mát còn do bể tháp thiếu nước, lưới lọc bể tắc → vệ sinh lọc, xả khí, kiểm tra van, bổ sung nước. Đồng hồ hỏng: thay.', '看表：水泵运行时读进/出口压力表，与基准值比较。 — 异常处理：出口压力下降、进口压力过低：Y型过滤器堵塞、有空气、阀门关闭；冷却水泵还可能是塔底缺水、滤网堵塞 → 清洗过滤器、排气、检查阀门、补水。压力表损坏：更换。']),
      formSym_(['ELEC', 'Dòng điện bơm', '水泵运行电流', '≤ định mức nameplate', '≤铭牌额定电流', 'Ampe kế: Ampe kế tại tủ điện của bơm; so với dòng định mức trên nameplate động cơ. — Không đạt: Vượt định mức: kiểm tra van, lọc, kẹt cánh bơm, điện áp; báo bộ phận điện.', '看电流表：水泵配电柜电流表，与电机铭牌额定电流比较。 — 异常处理：超过额定值：检查阀门、过滤器、叶轮卡阻、电压，通知电工。']),
      formSym_(['TEMP', 'Bơm, động cơ: tiếng ồn, rung, nhiệt độ', '水泵、电机：噪音、振动、温度', 'Không tiếng lạ, không nóng', '无异响，无过热', 'Nghe/sờ: Đứng cạnh bơm nghe; áp nhẹ mu bàn tay lên thân động cơ, gối đỡ (không chạm phần quay). — Không đạt: Tiếng rít, va đập, rung mạnh, nóng không áp tay được: chuyển bơm dự phòng (nếu có), báo kỹ thuật.', '听/摸']),
      formSym_(['VISUAL', '5S, rò rỉ quanh bơm', '水泵周边5S、渗漏', 'Sạch, gọn, không rò rỉ', '清洁整齐，无渗漏', 'Nhìn: Nhìn quanh bơm, phớt, mặt bích, sàn phòng bơm và lối đi. — Không đạt: Rò nước: đánh dấu, báo sửa. Bẩn, bừa: dọn ngay trong ca.', '目视：查看水泵周边、机封、法兰、泵房地面及通道。 — 异常处理：漏水：做标记并报修；脏乱：当班整理。'])
    ] },
  { key: 'KB-07', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Máy hút ẩm – kiểm tra hằng ngày', name_zh: '除湿机–每日点检',
    note_vi: 'Thiết bị: Máy hút ẩm công nghiệp PARKOO CF-D20S (10 kg/h). Màn hình: đọc độ ẩm thực tế (%RH), nhiệt độ, độ ẩm cài đặt và mã lỗi trên màn hình điều khiển mặt trước máy, khi máy đang chạy.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['VISUAL', 'Màn hình, đèn báo, mã lỗi', '显示屏、指示灯、故障代码', 'Bình thường, không báo lỗi', '显示正常，无故障代码', 'Nhìn: Nhìn màn hình điều khiển mặt trước: máy đang chạy, không hiện mã lỗi / đèn báo lỗi. — Không đạt: Có mã lỗi: ghi mã vào bảng bất thường, báo tổ trưởng; không reset nhiều lần.', '目视']),
      formSym_(['QUALITY', 'Độ ẩm thực tế trên màn hình', '显示屏实际湿度', '≤ độ ẩm cài đặt + 5 %RH', '≤ 设定湿度 + 5%RH', 'Màn hình: Đọc dòng độ ẩm thực tế (%RH) và so với độ ẩm cài đặt trên màn hình. — Không đạt: Cao hơn cài đặt > 5 %RH: kiểm tra lọc, cửa kho mở, gió ra; báo kỹ thuật.', '看屏']),
      formSym_(['TEMP', 'Nhiệt độ môi trường trên màn hình', '显示屏环境温度', '5 ~ 38 °C', '5 ~ 38 °C', 'Màn hình: Đọc nhiệt độ môi trường trên màn hình. — Không đạt: Ngoài 5 ~ 38 °C: máy kém hiệu quả hoặc đóng băng dàn → báo kỹ thuật.', '看屏']),
      formSym_(['MECH', 'Máy nén, 4 quạt: tiếng chạy, rung', '压缩机、4台风机运行声音、振动', 'Êm, không rung, không ồn lạ', '运行平稳，无异响、无振动', 'Nghe: Đứng cạnh máy nghe máy nén và 4 quạt; nhìn thân máy có rung lắc không. — Không đạt: Tiếng kêu lạ, rung mạnh, quạt không quay: dừng máy, báo kỹ thuật.', '耳听']),
      formSym_(['VISUAL', 'Gió ra ở cửa thổi', '出风口出风', 'Gió đều, ấm hơn gió hồi', '出风均匀，温度高于回风', 'Cảm nhận: Đưa tay trước cửa thổi: gió đều, ấm hơn gió hút vào. — Không đạt: Gió yếu: lọc tắc. Gió không ấm/lạnh hơn: dàn đóng băng hoặc thiếu gas → báo.', '手感']),
      formSym_(['VISUAL', 'Lưới lọc gió hồi', '回风滤网', 'Sạch, không tắc bụi', '清洁，无积尘堵塞', 'Nhìn: Nhìn lưới lọc ở cửa gió hồi. — Không đạt: Bám bụi dày: vệ sinh ngay, không chờ lịch tuần.', '目视']),
      formSym_(['VISUAL', 'Nước đọng, rò rỉ quanh chân máy', '机身底部积水、漏水', 'Khô ráo, không đọng nước', '干燥，无积水', 'Nhìn: Nhìn sàn quanh chân máy và dưới khay nước. — Không đạt: Có nước: kiểm tra khay, ống xả, đầu nối; lau khô, báo sửa.', '目视']),
      formSym_(['VISUAL', 'Dây nguồn, aptomat cấp điện', '电源线、空开', 'Không nóng, không mùi khét', '无发热、无焦味', 'Quan sát: Nhìn dây nguồn, aptomat; ngửi mùi khét; không sờ đầu cốt. — Không đạt: Nóng, khét, dây trầy: cắt điện, báo thợ điện.', '观察']),
      formSym_(['VISUAL', '5S thân máy và khu vực xung quanh', '设备本体及周边5S', 'Sạch, cửa gió không bị che', '清洁，进出风口无遮挡', 'Nhìn: Nhìn thân máy, cửa gió vào/ra không bị hàng hóa che chắn. — Không đạt: Dọn ngay trong ca; giữ cách cửa gió ≥ 0,5 m.', '目视'])
    ] },
  { key: 'KB-08', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Máy phát điện – kiểm tra hằng ngày', name_zh: '发电机–每日点检',
    note_vi: 'Thiết bị: Máy phát điện AOSIF – động cơ Cummins — mỗi máy một phiếu (MP1, MP2). Màn hình: đọc điện áp ắc quy, giờ chạy, cảnh báo trên bộ điều khiển ở tủ cạnh đầu phát. Bồn dầu chính, tủ hòa đồng bộ, ATS, phòng máy: biểu "Phòng máy phát: bồn dầu, tủ hòa, ATS".',
    note_zh: '点检及维修保养记录表—每日点检部分。每台发电机一张表（MP1、MP2）。在发电机旁控制器上读蓄电池电压、运行小时、报警。主油箱、并机柜、ATS、机房：见“发电机房：主油箱、并机柜、ATS”表。',
    items: [
      formSym_(['VISUAL', 'Bộ điều khiển máy: AUTO, không lỗi', '控制器处于AUTO、无报警', 'AUTO, không đèn cảnh báo', 'AUTO状态，无报警', 'Nhìn: Nhìn bộ điều khiển trên tủ cạnh đầu phát: chế độ AUTO, không có đèn/biểu tượng cảnh báo. — Không đạt: Có cảnh báo: ghi mã lỗi, báo tổ trưởng; không reset nhiều lần.', '目视：查看发电机旁控制柜上的控制器：处于AUTO，无报警灯/图标。 — 异常处理：有报警：记录代码并上报，不得多次复位。']),
      formSym_(['ELEC', 'Điện áp ắc quy trên màn hình', '控制器蓄电池电压', '26 ~ 28 V (sạc nổi 24 V)', '浮充 26~28 V', 'Màn hình: Đọc dòng điện áp ắc quy (Battery) trên màn hình bộ điều khiển khi máy dừng. — Không đạt: < 26 V: kiểm tra bộ sạc, cọc bình. > 28 V: bộ sạc lỗi → báo điện.', '看屏：停机时在控制器屏幕上读蓄电池电压（Battery）。 — 异常处理：<26 V：检查充电器、电池端子；>28 V：充电器故障，通知电工。']),
      formSym_(['LEVEL', 'Mức nhớt máy (que thăm)', '机油油位（油尺）', 'Giữa vạch MIN ~ MAX', '在MIN~MAX之间', 'Que thăm: Máy dừng ≥ 10 phút; rút que thăm, lau sạch, cắm lại rồi đọc mức nhớt. — Không đạt: Thiếu: bổ sung đúng loại nhớt. Nhớt đục, có nước: báo ngay, không chạy máy.', '油尺']),
      formSym_(['LEVEL', 'Mức nước làm mát (bình phụ)', '冷却液液位（副水箱）', 'Giữa vạch MIN ~ MAX', '在MIN~MAX之间', 'Nhìn: Nhìn mức nước ở bình phụ khi máy nguội; không mở nắp két khi máy nóng. — Không đạt: Thiếu: bổ sung nước làm mát cùng loại; hụt nhanh: tìm chỗ rò.', '目视']),
      formSym_(['VISUAL', 'Rò rỉ nhớt, nước, dầu ở máy', '机组机油、冷却液、燃油泄漏', 'Không rò rỉ', '无泄漏', 'Nhìn: Nhìn dưới đáy máy, két nước, đường ống dầu cấp – hồi của máy và khay hứng. — Không đạt: Rò: đánh dấu, lau sạch, báo sửa.', '目视：查看机组底部、水箱、本机进/回油管及接油盘。 — 异常处理：泄漏：做标记、擦净并报修。'])
    ] },
  { key: 'KB-09', form_code: '', frequency: 'WEEK', off_days: false,
    name_vi: 'Máy phát điện – chạy thử hằng tuần', name_zh: '发电机–每周试运行',
    note_vi: 'Chạy thử hằng tuần (Thứ Bảy theo Kế hoạch bảo trì năm): A. trước khi chạy (máy dừng) mục 1–6; B. khi chạy không tải 10 ~ 15 phút mục 7–14; C. sau khi chạy mục 15–17. Gán cho từng máy phát (MP1, MP2), chạy từng máy, không tải ≤ 15 phút (tránh đóng muội); xong trả bộ điều khiển, tủ hòa, ATS về AUTO.',
    note_zh: '每周试运行（按年度维修计划周六进行）：A.运行前（停机）第1–6项；B.空载运行10~15分钟第7–14项；C.运行后第15–17项。分别分配给每台发电机（MP1、MP2），每台单独空载运行不超过15分钟；试运行后控制器、并机柜、ATS须恢复AUTO。本周停电已运行≥15分钟：选MĐ。',
    items: [
      formSym_(['LEVEL', 'Mức nhớt máy (que thăm)', '机油油位（油尺）', 'Giữa vạch MIN ~ MAX', '在MIN~MAX之间', '', ''], FORM_GEN_CHOICES_),
      formSym_(['LEVEL', 'Mức nước làm mát (bình phụ)', '冷却液液位（副水箱）', 'Giữa vạch MIN ~ MAX', '在MIN~MAX之间', '', ''], FORM_GEN_CHOICES_),
      formNum_('LEVEL', 'Dầu bồn chính 3000 L', '主油箱油量', 'L', 'MIN', 2000, null, '≥ 2000 L (≥ 2/3 bồn)', '≥ 2000 L（2/3罐）'),
      formNum_('ELEC', 'Điện áp ắc quy khi dừng', '停机蓄电池电压', 'V', 'RANGE', 26, 28, '26 ~ 28 V', '浮充 26~28 V'),
      formSym_(['MECH', 'Dây đai, ống nước, lá két, lọc gió', '皮带、水管、散热片、空滤', 'Không nứt, tắc; chỉ báo lọc không đỏ', '无裂纹、无堵塞，空滤指示未变红', '', ''], FORM_GEN_CHOICES_),
      formSym_(['VISUAL', 'Rò rỉ nhớt, nước, dầu (máy dừng)', '停机时漏油、漏水', 'Không rò rỉ', '无泄漏', '', ''], FORM_GEN_CHOICES_),
      Object.assign(isoText_('Giờ chạy – giờ dừng', '开机 – 停机时间', true), { std_text_vi: 'Chạy 10 ~ 15 phút', std_text_zh: '运行10~15分钟' }),
      formSym_(['MECH', 'Khởi động', '启动', '≤ 3 lần đề, mỗi lần ≤ 10 giây', '≤ 3次，每次 ≤ 10秒', '', ''], FORM_GEN_CHOICES_),
      formNum_('ELEC', 'Điện áp phát dây – dây', '输出线电压', 'V', 'RANGE', 380, 420, '380 ~ 420 V, 3 pha cân bằng', '380~420 V，三相平衡'),
      formNum_('ELEC', 'Tần số', '频率', 'Hz', 'RANGE', 49, 51, '49 ~ 51 Hz', '49~51 Hz'),
      formNum_('PRESS', 'Áp suất nhớt', '机油压力', 'bar', 'MIN', 2, null, '≥ 2 bar', '≥ 2 bar'),
      formNum_('TEMP', 'Nhiệt độ nước làm mát', '冷却液温度', '°C', 'MAX', null, 95, '≤ 95 °C', '≤ 95 °C'),
      formNum_('ELEC', 'Điện áp sạc khi chạy', '运行中充电电压', 'V', 'RANGE', 27, 29, '27 ~ 29 V', '27~29 V'),
      formSym_(['MECH', 'Khói, tiếng ồn, rung, rò rỉ khi chạy', '排烟、噪音、振动、运行中泄漏', 'Khói không đen, không tiếng lạ, không rò', '烟色正常、无异响、无泄漏', '', ''], FORM_GEN_CHOICES_),
      formNum_('OTHER', 'Giờ chạy tích lũy', '累计运行小时', 'h', 'NONE', null, null, 'Ghi số trên màn hình', '记录控制器读数'),
      formSym_(['VISUAL', 'Bộ điều khiển, tủ hòa, ATS về AUTO', '控制器、并机柜、ATS恢复AUTO', 'Sẵn sàng tự chạy khi mất điện', '处于自动备用状态', '', ''], FORM_GEN_CHOICES_),
      formSym_(['VISUAL', 'Vệ sinh máy, phòng máy (5S)', '设备及机房5S', 'Sạch, thông thoáng', '清洁、通风', '', ''], FORM_GEN_CHOICES_)
    ] },
  { key: 'KB-10', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Hệ thống xử lý khí thải (than hoạt tính) – kiểm tra hằng ngày', name_zh: '活性炭废气处理系统–每日点检',
    note_vi: 'Thiết bị: Hệ thống xử lý khí thải: hộp than hoạt tính + quạt hút. Đồng hồ: đọc dòng điện quạt trên ampe kế cửa tủ điện hoặc màn hình biến tần khi quạt đang chạy ổn định; so với dòng định mức ghi trên nameplate motor.',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['MECH', 'Quạt hút: tiếng ồn, độ rung', '风机运行噪音、振动', 'Êm, không rung bất thường', '运转平稳，无异常振动', 'Nghe/sờ: Đứng cạnh quạt nghe tiếng chạy; đặt tay lên vỏ gối đỡ cảm nhận rung. — Không đạt: Kêu lạ, rung mạnh: dừng quạt, báo kỹ thuật kiểm tra ổ bi, cánh quạt.', '听/摸']),
      formSym_(['ELEC', 'Dòng điện quạt (ampe kế/biến tần)', '风机电流（电流表/变频器）', '≤ I định mức motor', '≤ 电机额定电流', 'Đồng hồ: Đọc ampe kế cửa tủ điện hoặc dòng ra trên biến tần khi quạt chạy ổn định. — Không đạt: Vượt định mức: kiểm tra van gió, dây đai, cánh quạt; báo điện.', '看表']),
      formSym_(['TEMP', 'Nhiệt độ motor, gối đỡ ổ bi', '电机、轴承座温度', '≤ 70 °C, không nóng rát', '≤ 70 °C', 'Sờ/đo: Sờ mu bàn tay hoặc súng đo nhiệt lên thân motor và gối đỡ ổ bi. — Không đạt: > 70 °C hoặc nóng rát: dừng quạt, kiểm tra mỡ, ổ bi, quá tải.', '手摸/测温']),
      formSym_(['VISUAL', 'Tủ điện, biến tần, đèn báo', '电控箱、变频器、指示灯', 'Bình thường, không báo lỗi', '显示正常，无报警', 'Nhìn: Nhìn đèn nguồn, đèn chạy, màn hình biến tần; không có đèn lỗi. — Không đạt: Có lỗi: ghi mã lỗi, báo điện; không reset nhiều lần.', '目视']),
      formSym_(['MECH', 'Dây đai, che chắn puly', '皮带、皮带轮防护罩', 'Không trượt; đủ che chắn', '皮带不打滑，防护罩齐全', 'Xem/nghe: Nhìn qua lưới che chắn: đai không văng, không rít khi khởi động. — Không đạt: Trượt, rít: báo chỉnh căng đai. Thiếu che chắn: không chạy, báo ngay.', '看/听']),
      formSym_(['VISUAL', 'Hút tại chụp hút / miệng hút', '集气罩吸风效果', 'Hút tốt, khí không lan ra', '吸风良好，废气不外溢', 'Thử giấy: Đưa mảnh giấy mỏng sát miệng chụp hút, giấy phải bị hút vào. — Không đạt: Hút yếu: kiểm tra van gió, ống thủng, đai trượt, lớp than tắc.', '纸条测试']),
      formSym_(['VISUAL', 'Hộp than: cửa kiểm tra, gioăng, vỏ', '活性炭箱：检修门、密封条、箱体', 'Kín, không rò, không thủng', '密封良好，无泄漏、无破损', 'Nhìn: Nhìn cửa kiểm tra, gioăng, mối hàn vỏ hộp than; nghe tiếng xì. — Không đạt: Rò, thủng: đánh dấu, báo sửa; không mở cửa khi quạt đang chạy.', '目视']),
      formSym_(['VISUAL', 'Ống gió, khớp nối mềm, van gió', '风管、软接头、风阀', 'Không rách; van đúng vị trí', '无破损泄漏，风阀位置正确', 'Nhìn: Nhìn dọc ống gió, khớp nối mềm; kiểm tra tay van gió đúng vạch. — Không đạt: Rách, rò: dán tạm, báo sửa. Van lệch: chỉnh về vị trí đánh dấu.', '目视']),
      formSym_(['QUALITY', 'Mùi khí tại ống xả sau hộp than', '活性炭箱出口排气异味', 'Không mùi dung môi rõ rệt', '无明显溶剂异味', 'Ngửi: Ngửi tại cửa lấy mẫu hoặc đầu ống xả sau hộp than (đứng đầu gió). — Không đạt: Có mùi dung môi rõ: than sắp bão hòa → báo tổ trưởng lên kế hoạch thay than.', '鼻闻']),
      formSym_(['VISUAL', '5S thiết bị và khu vực xung quanh', '设备及周边5S', 'Sạch, gọn, lối đi thông', '清洁、整齐、通道畅通', 'Nhìn: Nhìn thân quạt, hộp than và khu vực xung quanh. — Không đạt: Dọn ngay trong ca; không để vật dễ cháy gần hộp than.', '目视'])
    ] },
  { key: 'KB-11', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Thang máy – kiểm tra hằng ngày', name_zh: '电梯–每日点检',
    note_vi: 'Thiết bị: Thang máy (bảo trì định kỳ do nhà thầu). An toàn: nhân viên nội bộ chỉ kiểm tra từ trong cabin, sảnh tầng và phòng máy (đi cùng người phụ trách). Không vào nóc cabin, hố thang; không mở tủ điện, máy kéo – việc này của nhà thầu. Khi có sự cố: dừng thang, treo biển "Đang sửa chữa".',
    note_zh: '点检及维修保养记录表—每日点检部分。',
    items: [
      formSym_(['MECH', 'Vận hành lên / xuống, dừng tầng', '运行上/下、停层', 'Êm, không giật, không ồn lạ', '运行平稳，无冲击、无异响', 'Đi thử: Đi thử 1 vòng từ tầng dưới cùng lên tầng trên cùng và ngược lại; cảm nhận lúc khởi động, lúc dừng, nghe tiếng kêu. — Không đạt: Giật, rung, kêu lạ: ghi lại, gọi nhà thầu; nặng thì dừng thang, treo biển.', '试乘']),
      formSym_(['VISUAL', 'Độ bằng sàn khi dừng tầng', '平层精度', 'Lệch sàn ≤ 10 mm', '平层误差 ≤ 10 mm', 'Nhìn/đo: Khi cửa mở ở mỗi tầng, nhìn sàn cabin so với sàn tầng; nghi lệch thì đo bằng thước lá. — Không đạt: Lệch > 10 mm (vấp chân, xe đẩy vướng): dừng thang, treo biển, gọi nhà thầu.', '看/量']),
      formSym_(['VISUAL', 'Cửa cabin và cửa tầng đóng mở', '轿门、厅门开关', 'Êm, không kẹt, không va đập', '开关顺畅，无卡阻、无撞击', 'Nhìn/nghe: Quan sát cửa cabin và cửa tầng khi đóng mở ở từng tầng; nghe tiếng va, cọ, rít. — Không đạt: Kẹt, va đập, cửa tầng không khép kín: dừng thang, treo biển, gọi nhà thầu.', '看/听']),
      formSym_(['VISUAL', 'Mành chắn / thanh an toàn cửa', '光幕 / 安全触板', 'Chặn tay: cửa mở lại ngay', '遮挡后门立即重开', 'Thử: Khi cửa đang đóng, đưa tay hoặc vật mềm chắn giữa hai cánh cửa (không dùng chân, không dùng vật cứng). — Không đạt: Cửa không mở lại: dừng thang ngay, treo biển, gọi nhà thầu.', '测试']),
      formSym_(['VISUAL', 'Nút gọi tầng, nút cabin, hiển thị tầng', '召唤按钮、轿内按钮、楼层显示', 'Nút nhạy, hiển thị đúng', '按钮灵敏，显示正确', 'Thử: Bấm nút gọi tại từng tầng và các nút trong cabin; xem đèn nút, màn hiển thị tầng và chiều chạy. — Không đạt: Nút không nhận, hiển thị sai: ghi tầng/nút lỗi, báo nhà thầu.', '测试']),
      formSym_(['VISUAL', 'Đèn chiếu sáng, quạt cabin', '轿厢照明、风扇', 'Sáng đủ, quạt chạy êm', '照明充足，风扇正常', 'Nhìn: Nhìn đèn trần cabin, bật thử quạt thông gió. — Không đạt: Đèn cháy, quạt hỏng: báo nhà thầu thay; không tự tháo trần cabin.', '目视']),
      formSym_(['VISUAL', 'Rãnh ray cửa cabin và các tầng', '轿门、厅门地坎槽', 'Sạch, không vật kẹt', '清洁，无异物', 'Nhìn: Nhìn rãnh ray dưới cửa cabin và cửa từng tầng khi cửa đang mở. — Không đạt: Có sỏi, ốc vít, rác: giữ cửa mở, gắp ra bằng dụng cụ; không thò tay vào khe cửa.', '目视']),
      formSym_(['VISUAL', 'Biển tải trọng, nội quy, tem kiểm định', '载重标识、使用须知、检验合格证', 'Đầy đủ, rõ, còn hạn', '齐全、清晰、在有效期内', 'Nhìn: Nhìn biển tải trọng, nội quy sử dụng, tem/giấy kiểm định dán trong cabin. — Không đạt: Mất, mờ, hết hạn: báo trưởng bộ phận làm lại hoặc liên hệ kiểm định.', '目视']),
      formSym_(['VISUAL', '5S cabin, sảnh chờ các tầng', '轿厢及各层候梯厅5S', 'Sạch, không vật chắn cửa', '清洁，门口无杂物', 'Nhìn: Nhìn sàn, vách cabin và sảnh chờ các tầng; không để hàng hóa chắn cửa. — Không đạt: Dọn ngay trong ca; nhắc bộ phận để hàng chắn cửa.', '目视'])
    ] },
  { key: 'KB-12', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Tủ điện hạ thế – kiểm tra hằng ngày', name_zh: '低压配电柜–每日点检',
    note_vi: 'Thiết bị: Tủ điện hạ thế — mỗi tủ một phiếu (tủ tổng, tủ phân phối…). V, A, cosφ đọc trên đồng hồ đa năng ở cửa tủ khi xưởng chạy tải bình thường; tủ không có đồng hồ hoặc quạt: chọn "Máy này không có" khi gán. An toàn: chỉ nhìn từ ngoài, không mở nắp che thanh cái.',
    note_zh: '点检及维修保养记录表—每日点检部分。每台配电柜一张表。工厂正常负载时读柜门多功能表的电压、电流、cosφ；无仪表或风扇的柜在分配时选“本设备没有”。安全：只从外部检查，不得打开母排护板。',
    items: [
      formOpt_(['ELEC', 'Điện áp dây 3 pha (U12, U23, U31)', '三相线电压', '380 ~ 420 V; lệch pha ≤ 2 %', '380~420 V，不平衡 ≤ 2%', 'Đồng hồ: Đồng hồ đa năng cửa tủ tổng, trang điện áp dây: đọc U12, U23, U31. — Không đạt: Ngoài 380–420 V hoặc lệch > 2 %: ghi giá trị, báo tổ trưởng; kiểm tra nấc phân áp MBA, báo điện lực nếu do lưới.', '看表']),
      formOpt_(['ELEC', 'Dòng điện 3 pha (I1, I2, I3)', '三相电流', '≤ 80 % In ACB; lệch ≤ 10 %', '≤ 总开关额定 80%，不平衡 ≤ 10%', 'Đồng hồ: Đồng hồ đa năng, trang dòng điện: đọc I1, I2, I3; so với In ghi trên ACB tổng. — Không đạt: Quá 80 % In: báo để điều phối tải. Lệch > 10 %: kiểm tra, chia lại tải 1 pha.', '看表']),
      formOpt_(['ELEC', 'Hệ số công suất cosφ', '功率因数', 'cosφ ≥ 0,90', '≥ 0.90', 'Đồng hồ: Đồng hồ đa năng trang PF/cosφ. — Không đạt: < 0,90: kiểm tra tủ tụ bù (bộ điều khiển ở AUTO, cấp tụ có đóng không); báo kỹ thuật.', '看表：多功能表PF/cosφ页。 — 异常处理：<0.90：检查电容补偿柜（控制器是否自动、电容是否投入），通知技术员。']),
      formSym_(['VISUAL', 'ACB, MCCB: trạng thái, không trip', 'ACB、MCCB 状态，无跳闸', 'Đúng trạng thái vận hành', '状态正确，无跳闸', 'Nhìn: Nhìn cần gạt / chỉ thị ON-OFF-TRIP của ACB tổng và các MCCB lộ ra. — Không đạt: MCCB trip: tìm nguyên nhân trước khi đóng lại, ghi vào bảng bất thường.', '目视']),
      formSym_(['QUALITY', 'Tiếng kêu, mùi khét, phóng điện', '异响、焦味、放电', 'Không kêu lạ, mùi khét', '无异响、无焦味', 'Nghe: Đứng ngoài tủ nghe tiếng rè, lách tách; ngửi mùi khét; nhìn khe tủ có chớp sáng. — Không đạt: Có mùi khét hoặc phóng điện: báo ngay, chuẩn bị cắt tải lộ đó, không mở tủ khi đang có điện.', '听/闻']),
      formOpt_(['ELEC', 'Quạt thông gió tủ', '配电柜散热风扇', 'Quạt chạy, lưới không tắc', '风扇运转，滤网无堵塞', 'Nhìn/nghe: Nghe quạt chạy, nhìn lưới lọc gió ở cửa tủ. — Không đạt: Quạt không chạy: kiểm tra cầu chì, thermostat, báo thay. Lưới tắc: vệ sinh.', '看/听：听风扇运转，查看柜门滤网。 — 异常处理：风扇不转：检查保险丝、温控器并报修；滤网堵塞：清洁。']),
      formSym_(['VISUAL', 'Cửa tủ, biển cảnh báo, vệ sinh tủ', '柜门、警示牌、柜体清洁', 'Cửa khóa, đủ biển báo', '柜门上锁，警示牌齐全', 'Nhìn: Cửa tủ đóng khóa, biển cảnh báo trên tủ đủ, mặt tủ sạch. — Không đạt: Khóa cửa tủ, bổ sung biển báo, vệ sinh trong ca.', '目视：柜门关闭上锁，柜上警示牌齐全，柜面清洁。 — 异常处理：锁好柜门、补齐警示牌、当班清洁。'])
    ] },
  { key: 'KB-13', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Tháp giải nhiệt – kiểm tra hằng ngày', name_zh: '冷却塔–每日点检',
    note_vi: 'Thiết bị: Tháp giải nhiệt chiller — mỗi tháp một phiếu (gán mẫu này cho từng tháp). Ampe kế quạt đọc ở tủ điện quạt tháp. Không mở cửa thăm khi quạt đang chạy. Tháp dừng dự phòng: chọn B.',
    note_zh: '点检及维修保养记录表—每日点检部分。每台冷却塔一张表。风机电流在冷却塔风机配电柜读取。风机运行时不得打开检修门。备用停机：选B。',
    items: [
      formSym_(['ELEC', 'Dòng điện quạt tháp', '冷却塔风机运行电流', '≤ định mức nameplate', '≤铭牌额定电流', 'Ampe kế: Ampe kế tại tủ điện quạt tháp; so với dòng định mức trên nameplate động cơ quạt. — Không đạt: Vượt định mức: kiểm tra cánh quạt va quẹt, đai / hộp số, ổ bi; báo kỹ thuật.', '看电流表']),
      formSym_(['MECH', 'Quạt tháp: tiếng ồn, rung, truyền động', '冷却塔风机：噪音、振动、传动', 'Quay êm, không rung, va đập', '运转平稳，无振动、碰撞', 'Nghe/nhìn: Nghe, nhìn quạt từ sàn thao tác / cửa thăm tháp; không mở cửa khi quạt đang chạy. — Không đạt: Rung, va quẹt: dừng quạt, khóa LOTO, kiểm tra cánh, đai, hộp số.', '听/看']),
      formSym_(['VISUAL', 'Phân phối nước trên tháp (béc, máng)', '布水（喷头、水槽）', 'Phun đều, không tắc', '布水均匀，无堵塞', 'Nhìn: Nhìn mặt trên tháp / khay phân phối: nước rải đều, không có vùng khô. — Không đạt: Béc tắc, máng tràn: vớt rác, vệ sinh béc.', '目视']),
      formSym_(['LEVEL', 'Mức nước bể tháp, phao cấp nước', '塔底水位、补水浮球阀', 'Đúng mức, phao không kẹt', '水位正常，浮球阀灵活', 'Nhìn: Nhìn mức nước bể đáy so với vạch; phao cấp nước đóng mở tốt. — Không đạt: Thấp: kiểm tra van cấp, phao kẹt. Cao, tràn: chỉnh phao.', '目视']),
      formSym_(['QUALITY', 'Nước bể tháp: độ sạch, rêu, bọt', '塔底水：清洁度、青苔、泡沫', 'Trong, không rêu, rác, bọt', '清澈，无青苔、杂物、泡沫', 'Nhìn: Nhìn màu nước, rêu ở thành bể, bọt trên mặt nước. — Không đạt: Đục, rêu, nhiều bọt: xả đáy, báo xử lý nước, châm hóa chất đúng liều.', '目视']),
      formSym_(['VISUAL', 'Tràn, bắn nước, rò rỉ thân tháp', '溢水、飘水、塔体渗漏', 'Không tràn, không rò rỉ', '无溢水，无渗漏', 'Nhìn: Đi quanh tháp: nước bắn ra ngoài, rò rỉ ở thân, đáy tháp, mặt bích ống. — Không đạt: Bắn nhiều: kiểm tra tấm chắn giọt. Rò: đánh dấu, báo sửa.', '目视']),
      formSym_(['VISUAL', '5S khu vực tháp giải nhiệt', '冷却塔周边5S', 'Sạch, gọn, thông thoáng', '清洁、整齐、通风', 'Nhìn: Nhìn sàn tháp, chân tháp, lối đi lên tháp. — Không đạt: Dọn ngay trong ca.', '目视：查看塔平台、塔底周边及通道。 — 异常处理：当班整理。'])
    ] },
  { key: 'KB-14', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Phòng máy phát: bồn dầu, tủ hòa, ATS – kiểm tra hằng ngày', name_zh: '发电机房：主油箱、并机柜、ATS–每日点检',
    note_vi: 'Dùng chung cả phòng máy phát (MP1, MP2): bồn dầu chính 3000 L, tủ hòa đồng bộ, tủ ATS, phòng máy. Trong M&E tạo một thiết bị cho phòng máy phát (vd "Phòng máy phát – bồn dầu, tủ hòa, ATS"), dán mã QR ở cửa phòng rồi gán mẫu này.',
    note_zh: '点检及维修保养记录表—每日点检部分。整个发电机房共用一张表（MP1、MP2）：3000 L主油箱、并机柜、ATS柜、机房。在M&E中为发电机房建一台设备，二维码贴在机房门口，再分配本模板。',
    items: [
      formSym_(['LEVEL', 'Dầu bồn chính 3000 L', '主油箱油量（3000 L）', '≥ 2000 L (≥ 2/3 bồn)', '≥ 2000 L（2/3罐）', 'Đồng hồ: Đọc đồng hồ / thước mức dầu bồn chính 3000 L, ghi số lít khi không đạt. — Không đạt: < 2000 L: báo mua bổ sung dầu theo quy trình.', '看表']),
      formSym_(['VISUAL', 'Bồn dầu, đường ống chung, mương dầu', '主油箱、公共油管、油沟', 'Không rò rỉ, mương khô', '无泄漏，油沟干燥', 'Nhìn: Nhìn quanh bồn dầu chính, đường ống dầu chung đến các máy, mương dầu và khay hứng. — Không đạt: Rò: đánh dấu, lau sạch, báo sửa; dầu đọng ở mương: báo ngay.', '目视：查看主油箱周边、通往各机组的公共油管、油沟及接油盘。 — 异常处理：泄漏：做标记、擦净并报修；油沟积油：立即上报。']),
      formSym_(['VISUAL', 'Tủ hòa đồng bộ, ATS ở chế độ tự động', '并机柜、ATS处于自动', 'AUTO, đèn lưới sáng', '自动状态，市电灯亮', 'Nhìn: Nhìn tủ hòa đồng bộ và tủ ATS: công tắc ở AUTO, đèn nguồn lưới sáng, không có báo lỗi. — Không đạt: Không ở AUTO hoặc báo lỗi: báo tổ trưởng/điện trưởng, không tự thao tác.', '目视']),
      formSym_(['VISUAL', 'Phòng máy: thông gió, 5S, PCCC', '机房通风、5S、消防', 'Thông thoáng, gọn gàng', '通风良好、整洁', 'Nhìn: Nhìn cửa gió, quạt hút phòng máy; lối đi, bình chữa cháy, không để vật dễ cháy. — Không đạt: Dọn ngay trong ca; bình chữa cháy hết hạn: báo an toàn.', '目视'])
    ] },
  { key: 'KB-15', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Tủ tụ bù – kiểm tra hằng ngày', name_zh: '电容补偿柜–每日点检',
    note_vi: 'Thiết bị: Tủ tụ bù — mỗi tủ một phiếu. Số cấp tụ đang đóng và cosφ đọc trên bộ điều khiển tụ bù khi xưởng chạy tải bình thường. An toàn: chỉ nhìn từ ngoài; tụ còn điện áp dư sau khi cắt, không mở tủ khi chưa xả.',
    note_zh: '点检及维修保养记录表—每日点检部分。每台电容补偿柜一张表。工厂正常负载时在补偿控制器上读投入级数及功率因数。安全：只从外部检查；电容断电后仍有残压，未放电不得开柜。',
    items: [
      formSym_(['ELEC', 'Bộ điều khiển tụ bù: chế độ, cấp đóng', '电容补偿控制器：模式、投切', 'AUTO, đóng cấp, không lỗi', '自动模式，正常投切，无报警', 'Nhìn: Bộ điều khiển tụ bù: đèn AUTO, đèn các cấp đang đóng, đèn ALARM / mã lỗi. — Không đạt: Ở MAN hoặc báo lỗi: ghi mã lỗi, chuyển AUTO nếu được phép, báo kỹ thuật.', '目视']),
      formSym_(['ELEC', 'cosφ trên bộ điều khiển tụ bù', '补偿控制器功率因数', 'cosφ ≥ 0,90', '≥ 0.90', 'Màn hình: Đọc cosφ trên bộ điều khiển tụ bù khi xưởng chạy tải bình thường. — Không đạt: < 0,90: kiểm tra bộ điều khiển ở AUTO, cấp tụ có đóng không; báo kỹ thuật.', '看屏：工厂正常负载时读补偿控制器上的功率因数。 — 异常处理：<0.90：检查控制器是否自动、电容是否投入，通知技术员。']),
      formSym_(['QUALITY', 'Tiếng kêu, mùi khét, phóng điện', '异响、焦味、放电', 'Không kêu lạ, mùi khét', '无异响、无焦味', 'Nghe: Đứng ngoài tủ nghe tiếng rè, lách tách; ngửi mùi khét; nhìn khe tủ có chớp sáng. — Không đạt: Có mùi khét hoặc phóng điện: báo ngay, chuẩn bị cắt tải lộ đó, không mở tủ khi đang có điện.', '听/闻']),
      formOpt_(['ELEC', 'Quạt thông gió tủ tụ bù', '电容柜散热风扇', 'Quạt chạy, lưới không tắc', '风扇运转，滤网无堵塞', 'Nhìn/nghe: Nghe quạt chạy, nhìn lưới lọc gió ở cửa tủ tụ bù. — Không đạt: Quạt không chạy: kiểm tra cầu chì, thermostat, báo thay. Lưới tắc: vệ sinh.', '看/听：听风扇运转，查看电容柜门滤网。 — 异常处理：风扇不转：检查保险丝、温控器并报修；滤网堵塞：清洁。']),
      formSym_(['VISUAL', 'Cửa tủ, biển cảnh báo, vệ sinh tủ', '柜门、警示牌、柜体清洁', 'Cửa khóa, đủ biển báo', '柜门上锁，警示牌齐全', 'Nhìn: Cửa tủ đóng khóa, biển cảnh báo trên tủ đủ, mặt tủ sạch. — Không đạt: Khóa cửa tủ, bổ sung biển báo, vệ sinh trong ca.', '目视：柜门关闭上锁，柜上警示牌齐全，柜面清洁。 — 异常处理：锁好柜门、补齐警示牌、当班清洁。'])
    ] },
  { key: 'KB-16', form_code: '', frequency: 'DAY', off_days: true,
    name_vi: 'Phòng điện – kiểm tra hằng ngày', name_zh: '配电房–每日点检',
    note_vi: 'Dùng chung cả phòng điện. Trong M&E tạo một thiết bị cho phòng điện (vd "Phòng điện hạ thế"), dán mã QR ở cửa phòng rồi gán mẫu này; từng tủ điện, tủ tụ bù kiểm ở biểu riêng.',
    note_zh: '点检及维修保养记录表—每日点检部分。整个配电房共用一张表。在M&E中为配电房建一台设备，二维码贴在门口，再分配本模板；各配电柜、电容柜用各自的表。',
    items: [
      formSym_(['VISUAL', 'Phòng điện: khô ráo, không dột, kín', '配电房：干燥、无漏水、密封', 'Khô, kín, không dột/chuột', '干燥、密封，无漏水、无鼠', 'Nhìn: Nhìn trần, sàn, máng cáp phòng điện; cửa, lỗ cáp kín; không nước dột, phân chuột. — Không đạt: Dột nước, lỗ hở: báo sửa ngay, che chắn tủ; bịt lỗ cáp.', '目视']),
      formSym_(['VISUAL', 'Lối đi, biển cảnh báo, 5S phòng điện', '配电房通道、警示牌、5S', 'Lối đi thông, đủ biển báo', '通道畅通，警示牌齐全', 'Nhìn: Lối đi trước các tủ không để đồ, biển cảnh báo ở cửa phòng đủ, phòng gọn sạch. — Không đạt: Dọn ngay trong ca, bổ sung biển báo.', '目视：柜前通道无杂物，配电房门口警示牌齐全，房间整洁。 — 异常处理：当班整理，补齐警示牌。'])
    ] }
];
