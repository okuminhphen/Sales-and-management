import { isAxiosError } from "axios";

/** Refusals of the staff commands that the owner can act on. */
const REFUSALS: Readonly<Record<string, string>> = {
  account_already_linked: "Tài khoản này đã thuộc một nhân viên khác của cửa hàng.",
  account_not_active: "Tài khoản liên kết đang bị khóa hoặc ngừng hoạt động.",
  account_not_linked: "Nhân viên chưa có tài khoản. Đóng hồ sơ, mở lại và liên kết tài khoản trước.",
  account_roles_require_review: "Tài khoản này đang giữ vai trò khác. Hãy nhờ quản trị hệ thống kiểm tra.",
  employee_branch_changed: "Nhân viên vừa được chuyển chi nhánh. Đóng hồ sơ và mở lại ở chi nhánh mới.",
  employee_not_active: "Hồ sơ này đã ngừng hoạt động.",
  role_not_ready: "Vai trò này chưa dùng được. Hãy nhờ quản trị hệ thống chạy lại lệnh db:seed.",
};

export const assignmentFailure = (failure: unknown): string => {
  if (!isAxiosError<{ EM?: string }>(failure)) return failure instanceof Error ? failure.message : "Không thể cập nhật phân công.";
  const reason = failure.response?.data?.EM;
  return (reason && REFUSALS[reason]) || reason || "Không thể cập nhật. Hãy kiểm tra quyền và tải lại dữ liệu.";
};
