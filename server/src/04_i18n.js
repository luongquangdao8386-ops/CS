/* 04_i18n: lời báo song ngữ cho mã kết quả */

var MSG = {
  OK: ['Thành công', '成功'],
  AUTH_REQUIRED: ['Cần đăng nhập lại', '需要重新登录'],
  AUTH_REQUIRED_REVOKED: ['Phiên đã bị thu hồi hoặc quyền đã thay đổi', '会话已撤销或权限已变更'],
  SESSION_EXPIRED: ['Phiên đăng nhập đã hết hạn', '登录会话已过期'],
  AUTH_FAILED: ['Mã nhân viên hoặc PIN không đúng', '工号或PIN错误'],
  PIN_LOCKED: ['Tạm khóa do nhập sai PIN nhiều lần, thử lại sau {n} phút', '因多次输错PIN已暂时锁定，请 {n} 分钟后重试'],
  LOGIN_PAUSED: ['Đăng nhập đang tạm dừng, thử lại sau {n} phút', '登录已暂停，请 {n} 分钟后重试'],
  ACCOUNT_DISABLED: ['Tài khoản đã bị khóa, liên hệ quản trị', '账户已被停用，请联系管理员'],
  MUST_CHANGE_PIN: ['Bạn đang dùng PIN tạm, hãy đặt PIN mới', '您正在使用临时PIN，请设置新PIN'],
  TEMP_PIN_EXPIRED: ['PIN tạm đã hết hạn, liên hệ quản trị để cấp lại', '临时PIN已过期，请联系管理员重新发放'],
  REAUTH_REQUIRED: ['Nhập lại PIN để tiếp tục', '请重新输入PIN以继续'],
  DATASET_RESET: ['Dữ liệu đã được đặt lại, cần tải lại', '数据已重置，需重新加载'],
  SYSTEM_MAINTENANCE: ['Hệ thống đang bảo trì', '系统维护中'],
  FORBIDDEN: ['Không có quyền', '无权限'],
  VALIDATION_ERROR: ['Dữ liệu chưa hợp lệ', '数据无效'],
  VERSION_CONFLICT: ['Xung đột, cần xử lý', '冲突，需处理'],
  DUPLICATE_OPERATION: ['Thao tác đã được ghi trước đó', '该操作此前已保存'],
  OPERATION_ID_REUSED: ['Mã thao tác bị dùng lại với nội dung khác', '操作编号被用于不同内容'],
  NOT_FOUND: ['Không tìm thấy', '未找到'],
  FEATURE_NOT_ENABLED: ['Chức năng chưa bật', '功能尚未启用'],
  CLIENT_UPDATE_REQUIRED: ['Cần cập nhật app, nháp vẫn được giữ', '需要更新应用，草稿仍会保留'],
  SERVER_BUSY: ['Máy chủ đang bận, thử lại sau ít giây', '服务器繁忙，请稍后重试'],
  QUOTA_EXCEEDED: ['Đã hết hạn mức của Google hôm nay', '今日谷歌配额已用尽'],
  INTERNAL_ERROR: ['Lỗi máy chủ', '服务器错误'],
  SYSTEM_NOT_READY: ['Máy chủ chưa được cài đặt', '服务器尚未初始化'],
  RECOVERY_REQUIRED: ['Thao tác ghi chưa hoàn tất, cần phục hồi', '写入未完成，需要恢复'],
  ME_LINK_FAILED: ['Không lấy được danh sách thiết bị từ M&E', '无法从 M&E 获取设备列表']
};

/** Lời báo cho mã con trong errors[] */
var SUB_MSG = {
  ID_INVALID: ['Mã định danh không hợp lệ', '标识无效'],
  ID_EXISTS: ['Mã định danh đã tồn tại', '标识已存在'],
  CODE_DUPLICATE: ['Mã đã được dùng', '编号已被使用'],
  CODE_INVALID: ['Mã chỉ gồm chữ hoa, số và . _ / -', '编号只能包含大写字母、数字及 . _ / -'],
  PIN_WEAK: ['PIN quá dễ đoán, hãy chọn PIN khác', 'PIN过于简单，请换一个'],
  PIN_FORMAT: ['PIN phải gồm đúng 6 chữ số', 'PIN必须为6位数字'],
  PIN_SAME: ['PIN mới phải khác PIN hiện tại', '新PIN不能与当前PIN相同'],
  REQUIRED: ['Bắt buộc nhập', '必填'],
  REQUIRED_ONE_LANGUAGE: ['Nhập ít nhất một thứ tiếng', '请至少填写一种语言'],
  INVALID_VALUE: ['Giá trị không hợp lệ', '值无效'],
  INVALID_DATE: ['Ngày không hợp lệ', '日期无效'],
  NOT_FOUND: ['Không tìm thấy hồ sơ liên quan', '未找到相关记录'],
  NEEDS_NETWORK: ['Cần kết nối mạng', '需要网络连接'],
  FILE_TOO_LARGE: ['Tệp quá lớn', '文件过大'],
  FILE_TYPE: ['Loại tệp không được hỗ trợ', '不支持的文件类型'],
  URL_INVALID: ['Liên kết không đúng dạng …/exec của Apps Script', '链接不是 Apps Script 的 …/exec 格式'],
  SELF_ACTION: ['Không thao tác lên chính mình', '不能对自己执行此操作'],
  LAST_ADMIN: ['Phải còn ít nhất một tài khoản Quản trị đang hoạt động', '必须保留至少一个启用的管理员账号'],
  STATUS_INVALID: ['Trạng thái hiện tại không cho thao tác này', '当前状态不允许此操作'],
  // Checksheet
  STD_INVALID: ['Tiêu chuẩn chưa hợp lệ (giá trị từ phải nhỏ hơn giá trị đến)', '标准无效（最小值须小于最大值）'],
  CHOICES_REQUIRED: ['Kiểu chọn cần ít nhất hai lựa chọn, có lựa chọn Đạt', '选择型至少两个选项，且须有合格项'],
  ITEMS_REQUIRED: ['Mẫu cần ít nhất một hạng mục', '模板至少需要一个项目'],
  SHIFTS_REQUIRED: ['Kiểm theo ca: chọn ít nhất một ca', '按班点检：至少选择一个班次'],
  ISO_ALL_EXIST: ['Các mẫu đã chọn đều đã được tạo', '所选模板均已创建'],
  RESULT_NOT_YOURS: ['Mục này người khác đã ghi — chỉ điền được mục còn trống hoặc mục của mình; nhờ Trưởng bộ phận sửa', '此项已由他人填写——只能填写空项或本人填写的项；请主管修改'],
  PLAN_TOO_MANY: ['Lịch bảo dưỡng quá nhiều ngày cho một hạng mục (tối đa 400)', '单个项目的保养计划日期过多（最多400）'],
  ISO_NOTHING_TO_UPDATE: ['Các mẫu đã chọn không còn tiêu chuẩn đề xuất nào để điền', '所选模板没有可填写的建议标准'],
  NO_DATA: ['Không có đồng hồ nào có số liệu trong tháng và bộ lọc này', '该月份及筛选条件下没有任何有数据的计量表'],
  MIGRATE_REQUIRED: ['Máy chủ chưa chạy migrateSchema (thiếu sheet/cột mới)', '服务器尚未运行migrateSchema（缺少新的工作表/列）'],
  FORM_CODE_LONG: ['Mã biểu mẫu tối đa 40 ký tự', '表单编号最多40个字符'],
  PURGE_OWNER_ONLY: ['Mẫu đã có lượt kiểm: chỉ chủ hệ thống xóa hẳn được', '模板已有点检记录：只有系统所有者可以彻底删除'],
  CONFIRM_TEXT: ['Gõ chữ XÓA để xác nhận', '请输入 XÓA 以确认'],
  PURGE_COUNTS_CHANGED: ['Số lượt kiểm đã thay đổi từ lúc xem, hãy xem lại trước khi xóa', '点检记录数量自查看后已变化，请重新查看后再删除'],
  OFF_REQUIRED: ['Chỉ bỏ được hạng mục không bắt buộc (mục "nếu có")', '只能取消非必填项目（“如有”项目）'],
  SHIFTS_INVALID: ['Giờ các ca không hợp lệ', '班次时间无效'],
  FAIL_NOTE_REQUIRED: ['Mục Không đạt phải có ghi chú', '不合格项目须填写备注'],
  PERIOD_INVALID: ['Ngày/ca của lượt kiểm không hợp lệ', '点检日期/班次无效'],
  PERIOD_TOO_OLD: ['Lượt kiểm quá cũ để ghi', '点检记录过旧，无法保存'],
  PERIOD_NOT_STARTED: ['Kỳ này chưa bắt đầu — chưa kiểm được', '该周期尚未开始，暂不能点检'],
  MISSED_EXISTS: ['Kỳ này đã có người ghi lý do bỏ sót', '该周期已有人填写漏检原因'],
  FREQ_HAS_RUNS: ['Biểu đã có lượt kiểm theo tần suất cũ — đổi tần suất thì số liệu cũ mất khỏi báo cáo. Cần tần suất khác thì tạo biểu mới rồi ngừng gán biểu này',
    '该表已有按原频率的点检记录——更改频率会使旧数据从报表中消失。如需其他频率，请新建点检表并停用本表的分配'],
  ME_MASS_DEACTIVATE: ['Danh sách M&E trả về thiếu quá nửa số máy đang dùng — chưa ngừng máy nào', 'M&E 返回的清单缺少半数以上在用设备——未停用任何设备'],
  RUN_EXISTS: ['Máy này đã có người kiểm trong ca/kỳ này', '该设备本班次/周期已有人点检'],
  RUN_LOCKED: ['Ngày này trưởng bộ phận đã xác nhận, không sửa được', '该日已由部门主管确认，不能修改'],
  NOT_ASSIGNED: ['Máy chưa được gán mẫu này hoặc đã ngừng', '设备未分配该模板或已停用'],
  MACHINE_INACTIVE: ['Máy đã ngừng dùng', '设备已停用'],
  AREA_FORBIDDEN: ['Ngoài khu vực bạn phụ trách', '不属于您负责的区域'],
  RESULTS_TOO_LARGE: ['Phiếu quá dài: rút gọn bớt các ghi chú rồi lưu lại', '点检表内容过长：请缩短备注后重新保存'],
  TEMPLATE_INACTIVE: ['Mẫu đã ngừng dùng', '模板已停用'],
  REVISION_UNKNOWN: ['Không có phiên bản mẫu này', '不存在该模板版本'],
  ASSIGNMENT_EXISTS: ['Máy đã được gán mẫu này', '设备已分配该模板'],
  FUTURE_DATE: ['Không xác nhận ngày chưa tới', '不能确认未来日期'],
  ALREADY_CONFIRMED: ['Ngày này đã được xác nhận', '该日已确认'],
  NOT_CONFIRMED: ['Ngày này chưa được xác nhận (hoặc đã bỏ xác nhận)', '该日未确认（或已取消确认）'],
  // In hồ sơ tháng (d1.20)
  DOSSIER_EMPTY: ['Tháng và bộ lọc này không có thiết bị nào có biểu kiểm tra', '该月份及筛选条件下没有任何有点检表的设备'],
  FORM_CODES_NONE: ['Mọi mẫu đang dùng đều đã có mã biểu', '所有使用中的模板都已有表单编号'],
  PMF_EMPTY: ['Năm này không có việc bảo dưỡng nào theo kế hoạch', '该年度没有任何计划保养项目'],
  BF_EMPTY: ['Mẫu này chưa có hạng mục nào để in biểu mẫu', '该模板还没有任何项目，无法打印表单'],
  DOSSIER_TOO_BIG: ['Tập quá lớn (hơn 300 mục): lọc theo khu vực hoặc biểu rồi in từng phần', '记录过多（超过300项）：请按区域或表单筛选后分批打印'],
  JOB_GONE: ['Việc in đã hết hạn hoặc đã bị hủy — in lại từ đầu', '打印任务已过期或已取消，请重新打印'],
  JOB_BUSY: ['Máy chủ đang dựng phần trước, đợi vài giây', '服务器正在生成上一部分，请稍候'],
  JOB_NOT_DONE: ['Chưa dựng xong các mục của tập', '记录各项尚未生成完毕'],
  ME_LINK_FAILED: ['Không kết nối được M&E (kiểm tra link /exec và mã kết nối)', '无法连接 M&E（请检查 /exec 链接和连接密钥）'],
  KEY_FORMAT: ['Mã kết nối phải dài ít nhất 24 ký tự', '连接密钥至少24个字符'],
  // Điện nước (d1.7)
  METER_INACTIVE: ['Đồng hồ đã ngừng dùng', '仪表已停用'],
  METER_LOOP: ['Đồng hồ tổng không được là nhánh của chính nó', '总表不能是其自身的分表'],
  METER_PARENT_TYPE: ['Đồng hồ tổng phải cùng loại (điện/nước)', '总表必须为同一类型（电/水）'],
  METER_TYPE_FIXED: ['Không đổi loại điện/nước của đồng hồ đã thêm', '已添加的仪表不能更改电/水类型'],
  MULTIPLIER_NEEDS_EVENT: ['Đồng hồ đã có chỉ số: đổi hệ số bằng sự kiện đổi hệ số', '仪表已有读数：请通过倍率变更事件修改倍率'],
  READING_BEFORE_START: ['Lúc đọc trước khi đồng hồ bắt đầu dùng', '抄表时间早于仪表启用时间'],
  READING_DUPLICATE: ['Đồng hồ đã có chỉ số đúng lúc đọc này', '该仪表在此抄表时间已有读数'],
  READING_DECREASED: ['Chỉ số nhỏ hơn lần đọc trước — sửa số hoặc ghi sự kiện thay/đặt lại đồng hồ', '读数小于上次读数，请修改读数或登记换表/归零事件'],
  READING_FUTURE: ['Lúc đọc chưa tới', '抄表时间尚未到'],
  EDIT_WINDOW_PASSED: ['Đã quá thời gian tự sửa chỉ số, nhờ trưởng bộ phận sửa', '已超过本人修改读数时限，请由部门主管修改'],
  SEGMENT_BOUND_FIXED: ['Số mở/chốt của giai đoạn chỉ sửa được giá trị, không hủy, không đổi lúc đọc', '分段起止读数只能修改数值，不能作废或更改时间'],
  // Phiên 3 (d1.9): sự kiện đồng hồ, sửa nhiều chỉ số, nhập Excel
  READING_EST_BASELINE: ['Số ước lượng không làm mốc gốc / số mở, số chốt được — mốc gốc phải là số đọc thật trên đồng hồ', '估算读数不能作为基准读数或阶段起止读数——基准读数必须是表上实际读数'],
  READING_ABOVE_BASELINE: ['Lúc đọc sớm hơn mốc gốc nhưng chỉ số lớn hơn mốc gốc — kiểm tra lại số hoặc ngày giờ đọc', '读表时间早于基准读数，但读数大于基准读数——请核对读数或读表时间'],
  READING_VOID: ['Chỉ số đã hủy — bỏ chọn, hoặc bấm Dùng lại trước', '读数已作废——请取消选择，或先点击“恢复使用”'],
  READING_SAME_DAY: ['Sau khi dời, trùng ngày với một chỉ số khác của đồng hồ — chọn cả chỉ số đó hoặc dời ít ngày hơn', '调整后与该表另一读数同一天——请一并选择该读数或减少调整天数'],
  READING_ORDER: ['Sau khi dời, thứ tự số đọc bị đảo (số sau nhỏ hơn số trước)', '调整后读数顺序颠倒（后一读数小于前一读数）'],
  EVENT_PENDING: ['Đồng hồ đang có sự kiện chờ duyệt', '该仪表有待审批事件'],
  EVENT_CLOSING_TOO_LOW: ['Số chốt nhỏ hơn chỉ số hợp lệ đã ghi trước lúc sự kiện', '结束读数小于事件前已记录的有效读数'],
  EVENT_TIME_INVALID: ['Lúc sự kiện phải sau lúc bắt đầu giai đoạn hiện tại của đồng hồ', '事件时间必须晚于仪表当前阶段的开始时间'],
  EVENT_SELF: ['Bạn lập sự kiện này nên không tự duyệt — nhờ Trưởng bộ phận hoặc Quản trị khác duyệt', '您创建了此事件，不能自行审批——请其他部门主管或管理员审批'],
  MULTIPLIER_SAME: ['Hệ số mới trùng hệ số đang dùng', '新倍率与当前倍率相同'],
  IMPORT_EMPTY: ['Tệp không có dòng nào để nhập', '文件中没有可导入的行'],
  IMPORT_TOO_MANY: ['Tệp quá nhiều dòng (tối đa 300 đồng hồ, 3 000 chỉ số mỗi lần) — chia thành nhiều tệp', '文件行数过多（每次最多300个仪表、3000条读数）——请拆分为多个文件'],
  IMPORT_ROW_DUPLICATE: ['Đồng hồ này có hai dòng trong tệp', '该仪表在文件中出现两行'],
  IMPORT_METER_ROW_ERROR: ['Dòng đồng hồ này ở sheet meters đang lỗi', '该仪表在 meters 表中的行有错误'],
  ROW_CHANGED: ['Đồng hồ đã được sửa sau khi xuất tệp — xuất lại tệp mới', '导出文件后该仪表已被修改——请重新导出'],
  OPENING_ADD_ONLY: ['Chỉ số ban đầu chỉ dùng khi thêm đồng hồ — chỉ số khác ghi ở sheet readings', '初始读数仅用于新增仪表——其他读数请填写在 readings 表'],
  // Chốt tháng (d1.22) — MONTH_LOCKED được thay lời có tháng ở monthLockedErr_
  MONTH_LOCKED: ['Tháng này đã chốt — không ghi, sửa được nữa', '该月已结账——不能再录入或修改'],
  MONTH_NOT_ENDED: ['Tháng chưa hết — chỉ chốt được tháng đã qua', '该月尚未结束——只能对已过去的月份结账'],
  ALREADY_LOCKED: ['Tháng này đã chốt', '该月已结账'],
  NOT_LOCKED: ['Tháng này chưa chốt (hoặc đã mở khóa)', '该月未结账（或已解锁）'],
  // Thất thoát (d1.27)
  BAL_NO_CHILDREN: ['Đồng hồ này không có đồng hồ nhánh nên không có cân bằng tổng – nhánh', '该仪表没有分表，无总表–分表平衡'],
  // Lưu trữ năm (d1.29) — YEAR_ARCHIVED được thay lời có năm ở yearArchivedErr_
  YEAR_ARCHIVED: ['Dữ liệu năm này đã chuyển sang tệp lưu trữ', '该年数据已转入归档文件'],
  ARCHIVE_DONE: ['Năm này đã lưu trữ', '该年已归档'],
  ARCHIVE_TOO_EARLY: ['Chưa tới lúc lưu trữ năm này — app giữ năm nay và năm trước', '尚未到归档该年的时间——应用保留今年和去年的数据'],
  ARCHIVE_ORDER: ['Lưu trữ năm cũ hơn trước', '请先归档更早的年份'],
  TIME_MISSING: ['Thiếu giờ đọc — ghi dd/mm/yyyy hh:mm hoặc chọn giờ đọc mặc định', '缺少读表时间——请填写 dd/mm/yyyy hh:mm 或选择默认读表时间']
};

function fmtMsg_(pair, vars) {
  if (!vars) return pair;
  return pair.map(function (s) {
    return s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] !== undefined ? vars[k] : m; });
  });
}

/** Lỗi API: ném ra ở mọi tầng, dispatcher đổi thành phản hồi */
function apiError_(code, data, errors, msgVars) {
  var e = new Error(code);
  e.apiCode = code;
  e.apiData = data || null;
  e.apiErrors = errors || [];
  e.msgVars = msgVars || null;
  return e;
}

/** Một dòng errors[] */
function fieldError_(field, subCode, row) {
  var m = SUB_MSG[subCode] || [subCode, subCode];
  return { row: row === undefined ? null : row, field: field || null, code: subCode, message_vi: m[0], message_zh: m[1] };
}

function validationError_(errs) {
  return apiError_('VALIDATION_ERROR', null, errs);
}
