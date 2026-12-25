import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EmployeeAssignments } from "../../../src/components/admin/OrganizationAssignments";
import { fetchStaffAccess, linkEmployeeAccount, replaceStaffRole, transferEmployee } from "../../../src/services/employeeService";
import type { EmployeeDto, StaffAccessDto } from "../../../src/types/organization";

vi.mock("../../../src/services/employeeService", () => ({
  linkEmployeeAccount: vi.fn(), transferEmployee: vi.fn(), fetchStaffAccess: vi.fn(), replaceStaffRole: vi.fn(),
}));
vi.mock("../../../src/services/branchService", () => ({ assignBranchManager: vi.fn(), getBranchById: vi.fn(), getAllBranches: vi.fn() }));

const linked: EmployeeDto = {
  id: "12", branchId: "5", fullName: "An", code: "NV-12", accountId: "31", email: "an@example.test",
  position: null, phone: null, salary: null, hiredAt: null, status: "active",
};
const roles = [
  { code: "BRANCH_MANAGER", name: "Quản lý chi nhánh", description: "Đơn hàng và tồn kho." },
  { code: "SALES_STAFF", name: "Nhân viên bán hàng", description: "Xem và xử lý đơn." },
];
const access = (...held: string[]): StaffAccessDto => ({
  employeeId: "12", branchId: "5", accountId: "31", roles, grants: held.map((roleCode) => ({ roleCode, branchId: "5" })),
});
const refusal = (status: number, EM: string) => new AxiosError("Refused", "ERR_BAD_REQUEST", undefined, undefined,
  { status, data: { EM, EC: 1, DT: null }, statusText: "", headers: {}, config: { headers: new AxiosHeaders() } });
const open = (employee = linked, onChanged = vi.fn().mockResolvedValue(undefined)) => {
  render(<EmployeeAssignments employee={employee} onChanged={onChanged} />);
  return onChanged;
};
const roleField = () => screen.findByRole("combobox", { name: "Vai trò" });
const choose = async (code: string) => fireEvent.change(await roleField(), { target: { value: code } });
const save = () => screen.getByRole("button", { name: "Lưu vai trò" });

describe("the role of an employee", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(fetchStaffAccess).mockResolvedValue(access());
  });

  it("gives a role, says what it allows and where the employee signs in", async () => {
    vi.mocked(replaceStaffRole).mockResolvedValue(access("SALES_STAFF"));
    open();
    expect(await roleField()).toHaveValue("");
    expect(screen.getByText("Tài khoản này chưa vào được khu quản trị.")).toBeVisible();
    expect(save()).toBeDisabled();
    await choose("SALES_STAFF");
    expect(screen.getByText("Xem và xử lý đơn.")).toBeVisible();
    fireEvent.click(save());
    expect(await screen.findByText(/^Đã lưu vai trò/)).toHaveTextContent(`${window.location.origin}/admin`);
    expect(replaceStaffRole).toHaveBeenCalledWith("12", { roleCode: "SALES_STAFF", branchId: "5" });
    expect(await roleField()).toHaveValue("SALES_STAFF");
    expect(save()).toBeDisabled();
  });

  it("takes the role away", async () => {
    vi.mocked(fetchStaffAccess).mockResolvedValue(access("SALES_STAFF"));
    vi.mocked(replaceStaffRole).mockResolvedValue(access());
    open();
    expect(await roleField()).toHaveValue("SALES_STAFF");
    await choose("");
    fireEvent.click(save());
    expect(await screen.findByText("Đã thu hồi quyền. Nhân viên không vào được khu quản trị nữa.")).toBeVisible();
    expect(replaceStaffRole).toHaveBeenCalledWith("12", null);
  });

  it("asks for an account first", () => {
    open({ ...linked, accountId: null });
    expect(screen.getByText("Liên kết tài khoản trước, rồi chọn vai trò.")).toBeVisible();
    expect(fetchStaffAccess).not.toHaveBeenCalled();
  });

  it("sends one request for two quick clicks, and a refusal keeps the choice", async () => {
    let refuse!: (reason: unknown) => void;
    vi.mocked(replaceStaffRole).mockReturnValue(new Promise((_resolve, reject) => { refuse = reject; }));
    open();
    await choose("SALES_STAFF");
    const form = screen.getByRole("form", { name: "Quyền truy cập" });
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(replaceStaffRole).toHaveBeenCalledTimes(1);
    await act(async () => { refuse(refusal(409, "employee_branch_changed")); });
    expect(await screen.findByRole("alert")).toHaveTextContent("Nhân viên vừa được chuyển chi nhánh. Đóng hồ sơ và mở lại ở chi nhánh mới.");
    expect(await roleField()).toHaveValue("SALES_STAFF");
    expect(save()).toBeEnabled();
  });

  it("offers a retry when the role cannot be read", async () => {
    vi.mocked(fetchStaffAccess).mockRejectedValueOnce(refusal(503, "Staff grants unavailable"));
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent("Chưa tải được vai trò.");
    expect(screen.queryByRole("combobox", { name: "Vai trò" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await roleField()).toBeVisible();
  });

  it("explains a database that has no role to give", async () => {
    vi.mocked(fetchStaffAccess).mockResolvedValue({ ...access(), roles: [] });
    open();
    expect(await screen.findByText(/Chưa có vai trò nào để cấp/)).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Vai trò" })).toBeNull();
  });
});

describe("the account of an employee", () => {
  const link = () => fireEvent.click(screen.getByRole("button", { name: /Liên kết tài khoản|Đổi tài khoản/ }));
  const confirm = () => { fireEvent.click(screen.getByRole("checkbox")); fireEvent.click(screen.getByRole("button", { name: "Xác nhận cập nhật" })); };
  beforeEach(() => { vi.resetAllMocks(); vi.mocked(fetchStaffAccess).mockResolvedValue(access()); });

  it("is linked by the email of the employee file unless the owner types another", async () => {
    vi.mocked(linkEmployeeAccount).mockResolvedValue({ data: { EC: 0, EM: "ok", DT: null } } as never);
    const onChanged = open({ ...linked, accountId: null });
    link();
    const email = screen.getByRole("textbox", { name: /Email tài khoản/ });
    expect(email).toHaveValue("an@example.test");
    fireEvent.change(email, { target: { value: "  binh@example.test " } });
    confirm();
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(linkEmployeeAccount).toHaveBeenCalledWith("12", "binh@example.test");
  });

  it.each(["", "31", "an@"])("is never unlinked or linked by the entry '%s'", (entry) => {
    open(); link();
    const field = screen.getByRole("textbox", { name: /Email tài khoản/ });
    fireEvent.change(field, { target: { value: entry } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.submit(field.closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent("Nhập email hợp lệ của tài khoản nhân viên.");
    expect(linkEmployeeAccount).not.toHaveBeenCalled();
  });

  it("is removed only by its own command", async () => {
    vi.mocked(linkEmployeeAccount).mockResolvedValue({ data: { EC: 0, EM: "ok", DT: null } } as never);
    const onChanged = open();
    fireEvent.click(screen.getByRole("button", { name: "Gỡ tài khoản" }));
    confirm();
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(linkEmployeeAccount).toHaveBeenCalledWith("12", null);
    expect(transferEmployee).not.toHaveBeenCalled();
  });

  it.each([
    [404, "Employee, branch or account not found", "Không tìm thấy tài khoản dùng được với email này. Nhân viên cần đăng ký và xác minh email trước."],
    [409, "account_already_linked", "Tài khoản này đã thuộc một nhân viên khác của cửa hàng."],
    [409, "account_roles_require_review", "Tài khoản này đang giữ vai trò khác. Hãy nhờ quản trị hệ thống kiểm tra."],
  ])("explains the refusal %i %s", async (status, code, message) => {
    vi.mocked(linkEmployeeAccount).mockRejectedValue(refusal(status, code));
    open({ ...linked, accountId: null }); link(); confirm();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });
});
