import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-toastify", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

import sharedApi, { adminApi } from "../../../src/middlewares/axiosConfig";
import BranchDetail from "../../../src/pages/BranchDetail/BranchDetail";
import Category from "../../../src/pages/CategoryPage/Category";
import branchReducer, { createBranchThunk, updateBranchThunk } from "../../../src/store/slices/branchSlice";
import employeeReducer from "../../../src/store/slices/employeeSlice";
import inventoryReducer from "../../../src/store/slices/inventorySlice";

const originalAdminAdapter = adminApi.defaults.adapter;
const originalSharedAdapter = sharedApi.defaults.adapter;

const employeeFixture = {
  id: "101",
  accountId: null,
  branchId: "5",
  code: "EMP001",
  fullName: "Trần Minh",
  position: "Thu ngân",
  phone: "0901234567",
  email: "minh@example.test",
  salary: null,
  status: "active",
  hiredAt: null,
};

const branchFixture = {
  id: "5",
  code: "CN05",
  name: "Chi nhánh 5",
  address: "5 Lê Lợi",
  phone: null,
  email: null,
  type: "branch",
  pickupEnabled: true,
  managerEmployeeId: null,
};

describe("admin mutation errors stay scoped to the dialog and keep tables intact (FE-16)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    adminApi.defaults.adapter = originalAdminAdapter;
    sharedApi.defaults.adapter = originalSharedAdapter;
  });

  it("keeps the employee table intact and renders one alert when creating an employee fails with 409", async () => {
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/employee/read/5") {
        return {
          config,
          data: { EC: 0, EM: "OK", DT: [employeeFixture], pagination: { page: 1, limit: 100, totalItems: 1, totalPages: 1 } },
          headers: {},
          status: 200,
          statusText: "OK",
        };
      }
      if (config.url === "/branch/5") {
        return { config, data: { EC: 0, EM: "OK", DT: branchFixture }, headers: {}, status: 200, statusText: "OK" };
      }
      if (config.url === "/employee/create" && config.method === "post") {
        throw new AxiosError("Conflict", "ERR_BAD_REQUEST", config, undefined, {
          config,
          data: { EC: 1, EM: "employee_code_conflict", DT: null },
          headers: {},
          status: 409,
          statusText: "Conflict",
        });
      }
      return {
        config,
        data: { EC: 0, EM: "OK", DT: [], pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } },
        headers: {},
        status: 200,
        statusText: "OK",
      };
    };
    adminApi.defaults.adapter = adapter;

    const store = configureStore({
      reducer: {
        employee: employeeReducer,
        inventory: inventoryReducer,
      },
    });
    render(<Provider store={store}><BranchDetail branchId="5" /></Provider>);

    expect(await screen.findByText("Trần Minh")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Thêm nhân viên/ }));
    const dialog = screen.getByRole("dialog", { name: "Thêm nhân viên" });
    fireEvent.change(within(dialog).getByLabelText(/Mã nhân viên/), { target: { value: "EMP001" } });
    fireEvent.change(within(dialog).getByLabelText(/Họ và tên/), { target: { value: "Nguyễn Trùng" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Tạo nhân viên" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Mã nhân viên đã tồn tại.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByText("Trần Minh")).toBeVisible();
    expect(store.getState().employee.error).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Hủy" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Trần Minh")).toBeVisible();
    expect(screen.queryByText("Không thể tải dữ liệu")).not.toBeInTheDocument();
  });

  it("renders only one alert inside the dialog and keeps the category table when saving fails", async () => {
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/category/read") {
        return {
          config,
          data: {
            EC: 0,
            EM: "OK",
            DT: [{ id: "1", name: "Áo sơ mi", description: "Vải linen" }],
            pagination: { page: 1, limit: 100, totalItems: 1, totalPages: 1 },
          },
          headers: {},
          status: 200,
          statusText: "OK",
        };
      }
      if (config.url === "/category/create" && config.method === "post") {
        throw new AxiosError("Conflict", "ERR_BAD_REQUEST", config, undefined, {
          config,
          data: { EC: 1, EM: "Danh mục đã tồn tại", DT: null },
          headers: {},
          status: 409,
          statusText: "Conflict",
        });
      }
      throw new Error(`Unexpected request: ${config.url}`);
    };
    sharedApi.defaults.adapter = adapter;

    render(<Category />);

    expect(await screen.findByText("Áo sơ mi")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Thêm danh mục/ }));
    const dialog = screen.getByRole("dialog", { name: "Thêm danh mục" });
    fireEvent.change(within(dialog).getByLabelText(/Tên danh mục/), { target: { value: "Áo sơ mi" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Tạo danh mục" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Danh mục đã tồn tại");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByText("Áo sơ mi")).toBeVisible();
  });

  it("does not overwrite branch list state.error when create or update branch fails", async () => {
    const adapter: AxiosAdapter = async (config) => {
      throw new AxiosError("Conflict", "ERR_BAD_REQUEST", config, undefined, {
        config,
        data: { EC: 1, EM: "Branch code already exists", DT: null },
        headers: {},
        status: 409,
        statusText: "Conflict",
      });
    };
    adminApi.defaults.adapter = adapter;

    const store = configureStore({ reducer: { branch: branchReducer } });

    const createResult = await store.dispatch(createBranchThunk({
      code: "CN05",
      name: "Chi nhánh 5",
      address: "5 Lê Lợi",
      phone: null,
      email: null,
      type: "branch",
      pickupEnabled: true,
    }));
    expect(createBranchThunk.rejected.match(createResult)).toBe(true);
    expect(store.getState().branch.error).toBeNull();
    expect(store.getState().branch.loading).toBe(false);

    const updateResult = await store.dispatch(updateBranchThunk({
      branchId: "5",
      branchData: {
        name: "Chi nhánh 5",
        address: "5 Lê Lợi",
        phone: null,
        email: null,
        type: "branch",
        pickupEnabled: true,
      },
    }));
    expect(updateBranchThunk.rejected.match(updateResult)).toBe(true);
    expect(store.getState().branch.error).toBeNull();
    expect(store.getState().branch.loading).toBe(false);
  });
});
