import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BranchManagerAssignment, EmployeeAssignments } from "../../../src/components/admin/OrganizationAssignments";
import { linkEmployeeAccount } from "../../../src/services/employeeService";
import { assignBranchManager, getAllBranches, getBranchById } from "../../../src/services/branchService";
import type { EmployeeDto } from "../../../src/types/organization";

vi.mock("../../../src/services/employeeService", () => ({ linkEmployeeAccount: vi.fn(), transferEmployee: vi.fn(), fetchStaffAccess: vi.fn(), replaceStaffRole: vi.fn() }));
vi.mock("../../../src/services/branchService", () => ({ assignBranchManager: vi.fn(), getBranchById: vi.fn(), getAllBranches: vi.fn() }));
const employee: EmployeeDto = {
  id: "5", branchId: "1", fullName: "Nhân viên Alpha", code: "EMP-5", accountId: null,
  position: null, phone: null, email: null, salary: null, hiredAt: null, status: "active",
};

describe("ORG02 assignment acknowledgement", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("separates a committed account link from a failed refresh so retry cannot send the link again", async () => {
    vi.mocked(linkEmployeeAccount).mockResolvedValue({ data: { EC: 0, EM: "Đã liên kết", DT: null } } as never);
    const onChanged = vi.fn().mockRejectedValueOnce(new Error("Danh sách nhân viên chưa tải được"))
      .mockResolvedValue(undefined);
    render(<EmployeeAssignments employee={employee} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "Liên kết tài khoản" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Email tài khoản/ }), { target: { value: "alpha@example.test" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận cập nhật" }));
    await screen.findByText(/Danh sách nhân viên chưa tải được/);
    expect(screen.queryByRole("button", { name: "Xác nhận cập nhật" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Thử lại|Tải lại/ }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(2));
    expect(linkEmployeeAccount).toHaveBeenCalledTimes(1);
  });

  it("does not erase the next operation draft when the preceding link acknowledgement arrives", async () => {
    let finish!: (response: Awaited<ReturnType<typeof linkEmployeeAccount>>) => void;
    vi.mocked(linkEmployeeAccount).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    vi.mocked(getAllBranches).mockResolvedValue({ data: { EC: 0, DT: [{ id: "2", code: "B", name: "Chi nhánh Beta" }] } } as never);
    render(<EmployeeAssignments employee={employee} onChanged={vi.fn().mockResolvedValue(undefined)} />);
    fireEvent.click(screen.getByRole("button", { name: "Liên kết tài khoản" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Email tài khoản/ }), { target: { value: "alpha@example.test" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận cập nhật" }));
    fireEvent.click(screen.getByRole("button", { name: "Điều chuyển nhân viên" }));
    await screen.findByRole("option", { name: "B · Chi nhánh Beta" });
    fireEvent.change(screen.getByRole("combobox", { name: "Chi nhánh đích" }), { target: { value: "2" } });
    await act(async () => { finish({ data: { EC: 0, EM: "Đã liên kết", DT: null } } as never); });
    const transfer = screen.getByRole("region", { name: "Điều chuyển nhân viên" });
    expect(within(transfer).getByRole("combobox", { name: "Chi nhánh đích" })).toHaveValue("2");
  });

  it("ORG04 sends one manager assignment for two form submits before React pending renders", async () => {
    vi.mocked(getBranchById).mockResolvedValue({ data: { EC: 0, DT: { managerEmployeeId: null } } } as never);
    vi.mocked(assignBranchManager).mockReturnValue(new Promise(() => {}));
    render(<BranchManagerAssignment branchId="1" employees={[employee]} onChanged={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Nhân viên quản lý" })).not.toBeDisabled());
    fireEvent.change(screen.getByRole("combobox", { name: "Nhân viên quản lý" }), { target: { value: "5" } });
    const form = screen.getByRole("form", { name: "Phân công quản lý chi nhánh" });
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(assignBranchManager).toHaveBeenCalledTimes(1);
  });

  it("ORG04 retries only the employee reload after an acknowledged manager assignment", async () => {
    vi.mocked(getBranchById).mockResolvedValue({ data: { EC: 0, DT: { managerEmployeeId: null } } } as never);
    vi.mocked(assignBranchManager).mockResolvedValue({ data: { EC: 0, DT: null } } as never);
    const onChanged = vi.fn().mockRejectedValueOnce(new Error("Chưa tải được nhân viên")).mockResolvedValue(undefined);
    render(<BranchManagerAssignment branchId="1" employees={[employee]} onChanged={onChanged} />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Nhân viên quản lý" })).not.toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "Lưu quản lý" }));
    await screen.findByText(/Chưa tải được nhân viên/);
    expect(screen.getByRole("button", { name: "Lưu quản lý" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Tải lại danh sách nhân viên" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(2));
    expect(assignBranchManager).toHaveBeenCalledTimes(1);
  });
});
