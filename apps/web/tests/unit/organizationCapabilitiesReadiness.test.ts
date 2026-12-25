import { beforeEach, describe, expect, it, vi } from "vitest";

const clients = vi.hoisted(() => ({
  admin: { put: vi.fn(), get: vi.fn() },
  customer: { put: vi.fn(), get: vi.fn() },
}));
vi.mock("../../src/middlewares/axiosConfig", () => ({ default: clients.customer, adminApi: clients.admin, customerApi: clients.customer }));

import * as employeeService from "../../src/services/employeeService";
import * as branchService from "../../src/services/branchService";

type Command = (...args: unknown[]) => unknown;
const command = (name: string): Command => {
  const exports = name === "assignBranchManager" ? branchService : employeeService;
  const candidate = (exports as unknown as Record<string, unknown>)[name];
  expect(candidate, `${name} must exist before testing input validation`).toBeTypeOf("function");
  return candidate as Command;
};

const employeeId = "9007199254740993";
const branchId = "9007199254740994";
const accountId = "9007199254740995";

describe("organization capability command contracts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clients.admin.put.mockResolvedValue({ data: { EC: 0, EM: "OK", DT: {
      id: employeeId, accountId, branchId, code: "EMP_01", fullName: "Nguyễn An",
      position: null, phone: null, email: null, salary: null, status: "active", hiredAt: null,
    } } });
  });

  it.each([
    ["an@example.test", { email: "an@example.test" }], [null, { accountId: null }],
  ])("links or unlinks account %s through the admin client", async (email, body) => {
    await command("linkEmployeeAccount")(employeeId, email);
    expect(clients.admin.put).toHaveBeenCalledWith(`/employee/${employeeId}/account`, body);
    expect(clients.customer.put).not.toHaveBeenCalled();
  });

  it("reads and replaces the role of one employee through the admin client", async () => {
    const roles = [{ code: "SALES_STAFF", name: "Nhân viên bán hàng", description: null }];
    const access = { employeeId, branchId, accountId, grants: [{ roleCode: "SALES_STAFF", branchId }], roles };
    clients.admin.get.mockResolvedValue({ data: { EC: 0, EM: "OK", DT: access } });
    clients.admin.put.mockResolvedValue({ data: { EC: 0, EM: "OK", DT: { ...access, grants: [] } } });
    expect(await command("fetchStaffAccess")(employeeId)).toEqual(access);
    expect(clients.admin.get).toHaveBeenCalledWith(`/staff/${employeeId}/grants`);
    expect(await command("replaceStaffRole")(employeeId, { roleCode: "SALES_STAFF", branchId })).toEqual({ ...access, grants: [] });
    expect(clients.admin.put).toHaveBeenLastCalledWith(`/staff/${employeeId}/grants`, { grants: [{ roleCode: "SALES_STAFF", branchId }] });
    await command("replaceStaffRole")(employeeId, null);
    expect(clients.admin.put).toHaveBeenLastCalledWith(`/staff/${employeeId}/grants`, { grants: [] });
    for (const broken of [{ ...access, branchId: 5 }, { ...access, grants: null }, { ...access, grants: [{ roleCode: "", branchId }] },
      { ...access, roles: [{ code: "SALES_STAFF" }] }, null]) {
      clients.admin.get.mockResolvedValue({ data: { EC: 0, EM: "OK", DT: broken } });
      await expect(command("fetchStaffAccess")(employeeId)).rejects.toThrow();
    }
    expect(clients.customer.put).not.toHaveBeenCalled();
  });

  it("transfers an employee with canonical branch and employee IDs", async () => {
    await command("transferEmployee")(employeeId, branchId);
    expect(clients.admin.put).toHaveBeenCalledWith(`/employee/${employeeId}/transfer`, { branchId });
    expect(clients.customer.put).not.toHaveBeenCalled();
  });

  it.each([employeeId, null])("assigns or clears manager %s through the dedicated manager endpoint", async (manager) => {
    clients.admin.put.mockResolvedValue({ data: { EC: 0, EM: "OK", DT: {
      id: branchId, code: "BRANCH_01", name: "Quận 1", address: "1 Lê Lợi",
      phone: null, email: null, type: "branch", pickupEnabled: true, managerEmployeeId: manager,
    } } });
    await command("assignBranchManager")(branchId, manager);
    expect(clients.admin.put).toHaveBeenCalledWith(`/branch/${branchId}/manager`, { employeeId: manager });
    expect(clients.customer.put).not.toHaveBeenCalled();
  });

  it.each(["linkEmployeeAccount", "transferEmployee", "assignBranchManager"])("rejects noncanonical target IDs for %s", async (name) => {
    const operation = command(name);
    for (const invalidId of ["0", "01", "1/account", "9223372036854775808", 9007199254740992]) {
      await expect(Promise.resolve().then(() => operation(invalidId, branchId))).rejects.toThrow();
    }
    expect(clients.admin.put).not.toHaveBeenCalled();
    expect(clients.customer.put).not.toHaveBeenCalled();
  });

  it.each(["linkEmployeeAccount", "transferEmployee", "assignBranchManager"])("rejects invalid assignment IDs for %s", async (name) => {
    const operation = command(name);
    for (const invalidId of ["0", "01", "../account", "9223372036854775808", 7]) {
      await expect(Promise.resolve().then(() => operation(employeeId, invalidId))).rejects.toThrow();
    }
    expect(clients.admin.put).not.toHaveBeenCalled();
  });
});
