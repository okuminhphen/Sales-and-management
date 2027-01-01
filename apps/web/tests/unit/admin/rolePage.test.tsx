import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AxiosAdapter } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-toastify", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

import { adminApi } from "../../../src/middlewares/axiosConfig";
import Role from "../../../src/pages/RolePage/Role";
import type { PermissionDto, RoleDto } from "../../../src/types/role";

const originalAdapter = adminApi.defaults.adapter;

const rolesFixture: RoleDto[] = [
  { id: 1, code: "SUPER_ADMIN", name: "Quản trị tối cao", description: null, permissionCodes: ["role.manage"] },
  { id: 2, code: "STORE_OWNER", name: "Chủ cửa hàng", description: null, permissionCodes: ["store.manage"] },
  { id: 3, code: "WAREHOUSE_AUDITOR", name: "Kiểm kho", description: "Kiểm kê định kỳ", permissionCodes: ["inventory.read"] },
];

const permissionsFixture: PermissionDto[] = [
  { code: "inventory.read", description: "Xem tồn kho" },
];

describe("RolePage RBAC protection and double-submit guard (FE-18)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    adminApi.defaults.adapter = originalAdapter;
  });

  it("protects STORE_OWNER as a system role and excludes it from custom role counts", async () => {
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/role/read") {
        return { config, data: { EC: 0, EM: "OK", DT: rolesFixture }, headers: {}, status: 200, statusText: "OK" };
      }
      if (config.url === "/role/permissions") {
        return { config, data: { EC: 0, EM: "OK", DT: permissionsFixture }, headers: {}, status: 200, statusText: "OK" };
      }
      throw new Error(`Unexpected request: ${config.url}`);
    };
    adminApi.defaults.adapter = adapter;

    render(<Role />);

    expect(await screen.findByText("Chủ cửa hàng")).toBeVisible();
    expect(screen.getByRole("button", { name: "Sửa vai trò Chủ cửa hàng" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Xóa vai trò Chủ cửa hàng" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Sửa vai trò Kiểm kho" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Xóa vai trò Kiểm kho" })).toBeEnabled();

    const customStat = screen.getByText("Vai trò tùy chỉnh").parentElement!;
    expect(customStat).toHaveTextContent("1");
    const totalStat = screen.getByText("Tổng vai trò").parentElement!;
    expect(totalStat).toHaveTextContent("3");
  });

  it("sends only one create request when the role form is submitted twice synchronously", async () => {
    let createCalls = 0;
    let resolveCreate!: () => void;
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/role/read") {
        return { config, data: { EC: 0, EM: "OK", DT: rolesFixture }, headers: {}, status: 200, statusText: "OK" };
      }
      if (config.url === "/role/permissions") {
        return { config, data: { EC: 0, EM: "OK", DT: permissionsFixture }, headers: {}, status: 200, statusText: "OK" };
      }
      if (config.url === "/role/create" && config.method === "post") {
        createCalls += 1;
        await new Promise<void>((resolve) => { resolveCreate = resolve; });
        return {
          config,
          data: { EC: 0, EM: "OK", DT: { id: 4, code: "ORDER_AUDITOR", name: "Kiểm đơn", description: null, permissionCodes: ["inventory.read"] } },
          headers: {},
          status: 201,
          statusText: "Created",
        };
      }
      throw new Error(`Unexpected request: ${config.url}`);
    };
    adminApi.defaults.adapter = adapter;

    render(<Role />);
    await screen.findByText("Kiểm kho");

    fireEvent.click(screen.getByRole("button", { name: /Thêm Vai trò/ }));
    const codeInput = screen.getByPlaceholderText("WAREHOUSE_AUDITOR");
    fireEvent.change(codeInput, { target: { value: "ORDER_AUDITOR" } });
    const textInputs = screen.getAllByRole("textbox");
    fireEvent.change(textInputs[1]!, { target: { value: "Kiểm đơn" } });
    fireEvent.click(screen.getByLabelText(/inventory\.read/));

    const form = screen.getByRole("button", { name: "Tạo mới" }).closest("form")!;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });

    await waitFor(() => expect(createCalls).toBe(1));
    await act(async () => { resolveCreate(); });
    expect(createCalls).toBe(1);
  });
});
