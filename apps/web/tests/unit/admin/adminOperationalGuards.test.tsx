import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AxiosAdapter } from "axios";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-toastify", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

import { ProductList } from "../../../src/components/ManageProducts/ProductList";
import { StockDialog } from "../../../src/components/ManageProducts/StockDialog";
import { shopKey } from "../../../src/config/shop";
import { adminApi } from "../../../src/middlewares/axiosConfig";
import BranchManager from "../../../src/pages/BranchManagerPage/BranchManager";
import StockRequestPage from "../../../src/pages/StockRequestPage/StockRequestPage";
import {
  hasUncertainStockRequest,
  resolveStockRequestAttempt,
  retainStockRequestAttempt,
} from "../../../src/services/stockRequestRecovery";
import { storeProducts } from "../../../src/services/storeProductService";
import adminReducer, { loginAdmin } from "../../../src/store/slices/adminSlice";
import branchReducer from "../../../src/store/slices/branchSlice";
import inventoryReducer from "../../../src/store/slices/inventorySlice";
import stockRequestReducer from "../../../src/store/slices/stockRequestSlice";
import type { AdminSession } from "../../../src/types/auth";
import type { StockRequestDto } from "../../../src/types/inventory";

const originalAdapter = adminApi.defaults.adapter;
const emptyPage = { pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } };

describe("Admin operational guards and UI stability (FE-28, FE-29)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    adminApi.defaults.adapter = originalAdapter;
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it("scopes uncertain stock-request recovery locks by admin account (FE-28)", () => {
    sessionStorage.setItem(shopKey("adminInfo"), JSON.stringify({ accountId: "1" }));
    const attempt = retainStockRequestAttempt("5");
    expect(hasUncertainStockRequest("5")).toBe(true);

    sessionStorage.setItem(shopKey("adminInfo"), JSON.stringify({ accountId: "2" }));
    expect(hasUncertainStockRequest("5")).toBe(false);

    sessionStorage.setItem(shopKey("adminInfo"), JSON.stringify({ accountId: "1" }));
    resolveStockRequestAttempt("5", attempt);
    expect(hasUncertainStockRequest("5")).toBe(false);
  });

  it("blocks duplicate submit, disables close while busy, and skips onDone after unmount in StockDialog (FE-28)", async () => {
    let resolveChange!: (value: { balanceAfter: number }) => void;
    const changeSpy = vi.spyOn(storeProducts, "changeStock").mockImplementation(
      () => new Promise<{ balanceAfter: number }>((resolve) => { resolveChange = resolve; }),
    );
    const onClose = vi.fn();
    const onDone = vi.fn();

    const { container, unmount } = render(
      <StockDialog branchId="1" onClose={onClose} onDone={onDone} title="Áo linen" variantId="21" />,
    );

    fireEvent.change(screen.getByLabelText("Số lượng"), { target: { value: "5" } });
    const form = container.querySelector("form");
    expect(form).not.toBeNull();

    fireEvent.submit(form!);
    fireEvent.submit(form!);

    await waitFor(() => expect(changeSpy).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Đóng" })).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();

    unmount();
    await act(async () => {
      resolveChange({ balanceAfter: 15 });
    });
    expect(onDone).not.toHaveBeenCalled();
  });

  it("ignores synchronous double-submit when creating a branch in BranchManager (FE-28)", async () => {
    let createCalls = 0;
    let resolveCreate!: () => void;
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/branch/read") {
        return {
          config,
          data: { EC: 0, EM: "OK", DT: [], ...emptyPage },
          headers: {},
          status: 200,
          statusText: "OK",
        };
      }
      if (config.url === "/branch/create") {
        createCalls += 1;
        await new Promise<void>((resolve) => { resolveCreate = resolve; });
        return {
          config,
          data: {
            EC: 0,
            EM: "OK",
            DT: {
              id: "9",
              code: "CN09",
              name: "Chi nhánh 9",
              address: "9 Lê Lợi",
              phone: null,
              email: null,
              type: "branch",
              pickupEnabled: true,
              managerEmployeeId: null,
            },
          },
          headers: {},
          status: 200,
          statusText: "OK",
        };
      }
      throw new Error(`Unexpected admin request: ${config.url}`);
    };
    adminApi.defaults.adapter = adapter;

    const store = configureStore({ reducer: { branch: branchReducer } });
    render(
      <Provider store={store}>
        <BranchManager setActiveTab={vi.fn()} setSelectedBranchId={vi.fn()} />
      </Provider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Thêm chi nhánh/ }));
    fireEvent.change(screen.getByLabelText(/Mã chi nhánh/), { target: { value: "CN09" } });
    fireEvent.change(screen.getByLabelText(/Tên chi nhánh/), { target: { value: "Chi nhánh 9" } });
    fireEvent.change(screen.getByLabelText(/Địa chỉ/), { target: { value: "9 Lê Lợi" } });

    const form = document.getElementById("branch-form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);
    fireEvent.submit(form!);

    await waitFor(() => expect(createCalls).toBe(1));
    await act(async () => {
      resolveCreate();
    });
    expect(createCalls).toBe(1);
  });

  it("keeps Trang trước available when ProductList lands on a page past total pages (FE-29)", async () => {
    vi.spyOn(storeProducts, "list").mockResolvedValue({
      page: 2,
      limit: 20,
      totalItems: 20,
      items: [],
    });
    const onQuery = vi.fn();

    render(
      <MemoryRouter>
        <ProductList
          addressOf={(id) => `/admin?tab=products&product=${id}`}
          categories={{ list: [], failed: false, retry: vi.fn() }}
          onNew={vi.fn()}
          onQuery={onQuery}
          query={{ page: 2 }}
        />
      </MemoryRouter>,
    );

    const prevButton = await screen.findByRole("button", { name: "Trang trước" });
    expect(prevButton).toBeEnabled();
    fireEvent.click(prevButton);
    expect(onQuery).toHaveBeenCalledWith({ page: 1 });
  });

  it("keeps the same variant select DOM node and focus when changing a stock-request edit row (FE-29)", async () => {
    const pendingRequest: StockRequestDto = {
      id: "1",
      code: "SR-001",
      fromBranchId: "5",
      toBranchId: "1",
      status: "pending",
      createdBy: "9",
      createdAt: "2026-12-25T08:00:00.000Z",
      items: [{ productVariantId: "21", quantity: 2 }],
    };

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/branch/read") {
        return {
          config,
          data: { EC: 0, EM: "OK", DT: [], ...emptyPage },
          headers: {},
          status: 200,
          statusText: "OK",
        };
      }
      if (config.url === "/stock-requests/my/5") {
        return {
          config,
          data: {
            EC: 0,
            EM: "OK",
            DT: [pendingRequest],
            pagination: { page: 1, limit: 100, totalItems: 1, totalPages: 1 },
          },
          headers: {},
          status: 200,
          statusText: "OK",
        };
      }
      if (config.url === "/inventory/5") {
        return {
          config,
          data: { EC: 0, EM: "OK", DT: [] },
          headers: {},
          status: 200,
          statusText: "OK",
        };
      }
      throw new Error(`Unexpected admin request: ${config.url}`);
    };
    adminApi.defaults.adapter = adapter;

    const store = configureStore({
      reducer: {
        admin: adminReducer,
        branch: branchReducer,
        inventory: inventoryReducer,
        stockRequest: stockRequestReducer,
      },
    });
    store.dispatch(loginAdmin.pending("login", { username: "inv", password: "secret" }));
    store.dispatch(loginAdmin.fulfilled(
      { token: "t", accountId: "9", adminId: "9", employeeId: null, role: "INVENTORY_STAFF", branchId: "5" } as unknown as AdminSession,
      "login",
      { username: "inv", password: "secret" },
    ));

    render(
      <Provider store={store}>
        <StockRequestPage setActiveTab={vi.fn()} />
      </Provider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Sửa SR-001" }));

    const variantSelect = screen.getByLabelText(/Biến thể 1/) as HTMLSelectElement;
    variantSelect.focus();
    expect(variantSelect).toHaveFocus();

    fireEvent.change(variantSelect, { target: { value: "" } });

    expect(screen.getByLabelText(/Biến thể 1/)).toBe(variantSelect);
    expect(variantSelect).toHaveFocus();
  });
});
