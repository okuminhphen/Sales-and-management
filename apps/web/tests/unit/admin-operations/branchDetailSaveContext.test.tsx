import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";
import BranchDetail from "../../../src/pages/BranchDetail/BranchDetail";
import employeeReducer from "../../../src/store/slices/employeeSlice";
import type { EmployeeDto } from "../../../src/types/organization";

const boundary = vi.hoisted(() => ({ fetchEmployeesByBranchId: vi.fn(), updateEmployee: vi.fn() }));
vi.mock("../../../src/services/employeeService", async importOriginal => ({
  ...await importOriginal<typeof import("../../../src/services/employeeService")>(), ...boundary,
}));
vi.mock("../../../src/store/slices/inventorySlice", () => ({ fetchInventoryByBranch: () => ({ type: "test/inventory-loaded" }) }));
vi.mock("../../../src/components/admin/OrganizationAssignments", () => ({ BranchManagerAssignment: () => null, EmployeeAssignments: () => null }));

const employee = (id: string, branchId: string, fullName: string): EmployeeDto => ({
  id, branchId, fullName, code: `EMP-${id}`, accountId: null, position: null, phone: null, email: null,
  salary: null, hiredAt: null, status: "active",
});

describe("branch detail save context", () => {
  it("ORG04 closes the branch A form on branch change and preserves branch B draft when the old save finishes", async () => {
    const alpha = employee("5", "1", "Alpha");
    const beta = employee("6", "2", "Beta");
    boundary.fetchEmployeesByBranchId.mockImplementation(async (branchId: string) => ({ data: { EC: 0, EM: "OK", DT: branchId === "1" ? [alpha] : [beta] } }));
    let finishSave!: (response: unknown) => void;
    boundary.updateEmployee.mockReturnValue(new Promise(resolve => { finishSave = resolve; }));
    const store = configureStore({ reducer: {
      employee: employeeReducer,
      inventory: () => ({ items: [], status: "succeeded", error: null }),
    } });
    const mount = (branchId: string) => <Provider store={store}><BranchDetail branchId={branchId} /></Provider>;
    const view = render(mount("1"));
    fireEvent.click(await screen.findByRole("button", { name: "Sửa Alpha" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Họ và tên/ }), { target: { value: "Alpha draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(boundary.updateEmployee).toHaveBeenCalledWith("5", expect.objectContaining({ fullName: "Alpha draft" }));

    view.rerender(mount("2"));
    await screen.findByRole("button", { name: "Sửa Beta" });
    expect(screen.queryByRole("dialog", { name: "Sửa nhân viên" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sửa Beta" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Họ và tên/ }), { target: { value: "Beta draft" } });
    await act(async () => { finishSave({ data: { EC: 0, EM: "OK", DT: { ...alpha, fullName: "Alpha draft" } } }); });
    expect(screen.getByRole("dialog", { name: "Sửa nhân viên" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Họ và tên/ })).toHaveValue("Beta draft");
  });
});
