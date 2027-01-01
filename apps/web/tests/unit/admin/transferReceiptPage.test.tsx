import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-toastify", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

import { adminApi } from "../../../src/middlewares/axiosConfig";
import TransferReceiptPage from "../../../src/pages/TransferReceiptPage/TransferReceiptPage";
import adminReducer, { loginAdmin } from "../../../src/store/slices/adminSlice";
import branchReducer from "../../../src/store/slices/branchSlice";
import transferReceiptReducer from "../../../src/store/slices/transferReceiptSlice";
import type { AdminSession } from "../../../src/types/auth";
import type { TransferReceiptDto } from "../../../src/types/inventory";

const originalAdapter = adminApi.defaults.adapter;

const pendingReceipt: TransferReceiptDto = {
  id: "10",
  code: "TR-0010",
  fromBranchId: "1",
  toBranchId: "2",
  status: "pending",
  createdBy: "99",
  createdAt: "2026-12-25T08:00:00.000Z",
  items: [{ productVariantId: "21", quantity: 3 }],
};

const renderPage = (role: string) => {
  const store = configureStore({
    reducer: {
      admin: adminReducer,
      branch: branchReducer,
      transferReceipt: transferReceiptReducer,
    },
  });
  store.dispatch(loginAdmin.pending("login", { username: "staff", password: "secret" }));
  store.dispatch(loginAdmin.fulfilled(
    { token: "t", accountId: "9", adminId: "9", employeeId: null, role, branchId: "1" } as unknown as AdminSession,
    "login",
    { username: "staff", password: "secret" },
  ));
  render(<Provider store={store}><TransferReceiptPage /></Provider>);
  return store;
};

const emptyPage = { pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } };

describe("TransferReceiptPage RBAC, double-click guard and detail error isolation (FE-16, FE-18)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    adminApi.defaults.adapter = originalAdapter;
    sessionStorage.clear();
  });

  it("hides Approve and Reject actions on pending receipts for INVENTORY_STAFF", async () => {
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/transfer-receipts") {
        return {
          config,
          data: { EC: 0, EM: "OK", DT: [pendingReceipt], pagination: { page: 1, limit: 100, totalItems: 1, totalPages: 1 } },
          headers: {},
          status: 200,
          statusText: "OK",
        };
      }
      return { config, data: { EC: 0, EM: "OK", DT: [], ...emptyPage }, headers: {}, status: 200, statusText: "OK" };
    };
    adminApi.defaults.adapter = adapter;

    renderPage("INVENTORY_STAFF");

    expect(await screen.findByText("TR-0010")).toBeVisible();
    expect(screen.getByRole("button", { name: "Xem TR-0010" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Duyệt TR-0010" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Từ chối TR-0010" })).toBeNull();
  });

  it("shows Approve/Reject for STORE_OWNER and sends only one approve request on synchronous double-click", async () => {
    let approveCalls = 0;
    let resolveApprove!: () => void;
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/transfer-receipts") {
        return {
          config,
          data: { EC: 0, EM: "OK", DT: [pendingReceipt], pagination: { page: 1, limit: 100, totalItems: 1, totalPages: 1 } },
          headers: {},
          status: 200,
          statusText: "OK",
        };
      }
      if (config.url === "/transfer-receipts/10/approve" && config.method === "post") {
        approveCalls += 1;
        await new Promise<void>((resolve) => { resolveApprove = resolve; });
        return { config, data: { EC: 0, EM: "OK", DT: { ...pendingReceipt, status: "approved" } }, headers: {}, status: 200, statusText: "OK" };
      }
      return { config, data: { EC: 0, EM: "OK", DT: [], ...emptyPage }, headers: {}, status: 200, statusText: "OK" };
    };
    adminApi.defaults.adapter = adapter;

    renderPage("STORE_OWNER");

    expect(await screen.findByRole("button", { name: "Duyệt TR-0010" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Từ chối TR-0010" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Duyệt TR-0010" }));
    const confirmButton = within(screen.getByRole("dialog", { name: "Xác nhận duyệt phiếu" })).getByRole("button", { name: "Duyệt phiếu" });
    act(() => {
      fireEvent.click(confirmButton);
      fireEvent.click(confirmButton);
    });

    await waitFor(() => expect(approveCalls).toBe(1));
    await act(async () => { resolveApprove(); });
    expect(approveCalls).toBe(1);
  });

  it("keeps the transfer receipts table intact when fetching one receipt detail returns 503", async () => {
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/transfer-receipts") {
        return {
          config,
          data: { EC: 0, EM: "OK", DT: [pendingReceipt], pagination: { page: 1, limit: 100, totalItems: 1, totalPages: 1 } },
          headers: {},
          status: 200,
          statusText: "OK",
        };
      }
      if (config.url === "/transfer-receipts/10") {
        throw new AxiosError("Unavailable", "ERR_BAD_RESPONSE", config, undefined, {
          config,
          data: { EC: 1, EM: "Service unavailable", DT: null },
          headers: {},
          status: 503,
          statusText: "Service Unavailable",
        });
      }
      return { config, data: { EC: 0, EM: "OK", DT: [], ...emptyPage }, headers: {}, status: 200, statusText: "OK" };
    };
    adminApi.defaults.adapter = adapter;

    renderPage("STORE_OWNER");

    expect(await screen.findByText("TR-0010")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Xem TR-0010" }));

    const dialog = await screen.findByRole("dialog", { name: "Không tải được phiếu" });
    expect(within(dialog).getByRole("alert")).toHaveTextContent(/không khả dụng/i);
    expect(screen.getByText("TR-0010")).toBeVisible();

    fireEvent.click(within(dialog).getByRole("button", { name: "Đóng hộp thoại" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("TR-0010")).toBeVisible();
    expect(screen.queryByText("Không thể tải dữ liệu")).not.toBeInTheDocument();
  });
});
