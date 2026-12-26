import { isAxiosError } from "axios";

// EC is shared by unrelated refusals. Translate the specific reason before using HTTP status.
const reasons: Readonly<Record<string, string>> = {
  "Email already exists": "Email đã tồn tại. Vui lòng đăng nhập hoặc dùng email khác.",
  "The email is already exist": "Email đã tồn tại. Vui lòng đăng nhập hoặc dùng email khác.",
  "Username already exists": "Tên đăng nhập đã tồn tại. Vui lòng chọn tên khác.",
  "Email verification invalid": "Xác minh email không hợp lệ. Vui lòng yêu cầu mã mới.",
  "Current password is incorrect": "Mật khẩu hiện tại không đúng.",
  "Password changed concurrently or is unchanged": "Mật khẩu đã thay đổi hoặc trùng với mật khẩu mới. Vui lòng kiểm tra lại.",
  "Password service unavailable": "Tạm thời không thể đổi mật khẩu. Vui lòng thử lại sau.",
  "Branch code already exists": "Mã chi nhánh đã tồn tại.",
  "Branch not found": "Không tìm thấy chi nhánh.",
  "Manager must be active in this branch": "Quản lý phải là nhân viên đang làm việc tại chi nhánh này.",
  account_already_linked: "Tài khoản này đã thuộc một nhân viên khác của cửa hàng.",
  account_not_active: "Tài khoản liên kết đang bị khóa hoặc ngừng hoạt động.",
  account_not_linked: "Nhân viên chưa có tài khoản. Đóng hồ sơ, mở lại và liên kết tài khoản trước.",
  account_roles_require_review: "Tài khoản này đang giữ vai trò khác. Hãy nhờ quản trị hệ thống kiểm tra.",
  employee_branch_changed: "Nhân viên vừa được chuyển chi nhánh. Đóng hồ sơ và mở lại ở chi nhánh mới.",
  employee_not_active: "Hồ sơ này đã ngừng hoạt động.",
  role_not_ready: "Vai trò này chưa dùng được. Hãy nhờ quản trị hệ thống chạy lại lệnh db:seed.",
  employee_code_conflict: "Mã nhân viên đã tồn tại.",
  "Employee, branch or account not found": "Không tìm thấy nhân viên, chi nhánh hoặc tài khoản liên kết.",
  "Role or permission not found": "Không tìm thấy vai trò hoặc quyền đã chọn.",
  role_code_conflict: "Mã vai trò đã tồn tại.",
  role_in_use: "Vai trò đang được sử dụng nên chưa thể xóa.",
  system_role_immutable: "Không thể thay đổi vai trò hệ thống.",
  category_in_use: "Danh mục đang được sử dụng. Hãy chuyển sản phẩm và danh mục con trước khi xóa.",
  category_cycle: "Không thể chọn chính danh mục này hoặc danh mục con làm danh mục cha.",
  category_not_found: "Không tìm thấy danh mục.",
  parent_not_found: "Không tìm thấy danh mục cha.",
  "Employee not found": "Không tìm thấy nhân viên.",
  "Order not found": "Không tìm thấy đơn hàng.",
  "Product variant not found": "Không tìm thấy phiên bản sản phẩm.",
  "Stock request not found": "Không tìm thấy yêu cầu nhập hàng.",
  "Stock request already processed": "Yêu cầu đã được xử lý. Vui lòng tải lại.",
  "Transfer receipt not found": "Không tìm thấy phiếu chuyển kho.",
  transfer_already_processed: "Phiếu chuyển kho đã được xử lý.",
  already_recorded: "Phiếu đã được ghi nhận. Vui lòng tải lại.",
  transfer_conflict: "Phiếu chuyển kho đã thay đổi. Vui lòng tải lại.",
  discrepancy_requires_approval: "Chênh lệch khi nhận hàng cần được duyệt.",
  separation_of_duties: "Cần người khác duyệt chênh lệch này.",
  insufficient_stock: "Không đủ hàng trong kho.",
  "Access denied": "Bạn không có quyền thực hiện thao tác này.",
};

export function apiMessage(reason: unknown, fallback: string, status?: number): string {
  if (typeof reason === "string") {
    if (Object.hasOwn(reasons, reason)) return reasons[reason];
    // The older endpoints also send actionable Vietnamese validation and OTP messages.
    if (/[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ\u1ea0-\u1ef9]/iu.test(reason)) return reason;
  }
  if (status === 401) return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
  if (status === 403) return "Bạn không có quyền thực hiện thao tác này.";
  if (status === 409) return "Dữ liệu đã thay đổi. Vui lòng tải lại và kiểm tra.";
  if (status === 429) return "Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.";
  if (status && status >= 500) return "Dịch vụ tạm thời không khả dụng. Vui lòng thử lại sau.";
  return fallback;
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!isAxiosError<{ EM?: unknown }>(error)) return fallback;
  return apiMessage(error.response?.data?.EM, fallback, error.response?.status);
}

// Never distinguish a missing account from a wrong password, even for a localized EM.
export function loginMessage(reason: unknown, status?: number): string {
  if (status === 429) return "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau.";
  if (reason === "Thiếu thông tin xác minh reCAPTCHA" || reason === "Xác minh reCAPTCHA thất bại" ||
      reason === "Không thể xác minh reCAPTCHA vào lúc này") return reason;
  if ((status && status >= 500) || reason === "Authentication unavailable") {
    return "Tạm thời không thể đăng nhập. Vui lòng thử lại sau.";
  }
  return "Thông tin đăng nhập không đúng";
}

export function loginErrorMessage(error: unknown): string {
  if (!isAxiosError<{ EM?: unknown }>(error) || !error.response) return "Không thể kết nối đến máy chủ";
  return loginMessage(error.response.data?.EM, error.response.status);
}
