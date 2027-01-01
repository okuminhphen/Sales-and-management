import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/services/paymentService", () => ({
  getOrderPaymentStatus: vi.fn(),
  getPaymentCapabilities: vi.fn(),
}));
vi.mock("../../../src/services/orderService", () => ({
  getOrder: vi.fn(),
  getOrdersByUserId: vi.fn(),
  readShopOrder: vi.fn(),
  takeOrderStep: vi.fn(),
}));

import { AdminPageHeader } from "../../../src/components/admin/AdminOperations";
import AdminTopNavbar from "../../../src/components/AdminTopNavbar/AdminTopNavbar";
import { ProductPictures } from "../../../src/components/ManageProducts/ProductPictures";
import OrdersPage from "../../../src/components/OrdersPage/OrdersPage";
import PaymentStatus from "../../../src/components/PaymentStatusPage/PaymentStatus";
import ProductFilters from "../../../src/components/ProductsPage/ProductFilters";
import MainLayout from "../../../src/layouts/MainLayout";
import { getOrdersByUserId } from "../../../src/services/orderService";
import { getOrderPaymentStatus, getPaymentCapabilities } from "../../../src/services/paymentService";
import orderReducer from "../../../src/store/slices/orderSlice";
import type { AdminSession } from "../../../src/types/auth";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const readWebSource = (relativePath: string) =>
  readFileSync(resolve(webRoot, relativePath), "utf8");

describe("Storefront & Admin accessibility, layout structure and guards (FE-20, FE-33, FE-34, FE-35, HYP-10)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps Windows High Contrast focus outlines, star focus ring, and responsive layout fixes in CSS", () => {
    const noOutlineNoneFiles = [
      "src/components/storefront/FormField/FormField.scss",
      "src/components/Navigation/Nav.scss",
      "src/components/ProductsPage/ProductsPage.scss",
      "src/components/ProductDetails/ProductDetails.scss",
      "src/components/admin/AdminOperations/AdminOperations.scss",
      "src/pages/StoreStudio/StoreStudio.scss",
      "src/pages/StockRequestPage/StockRequestPage.scss",
    ];
    for (const file of noOutlineNoneFiles) {
      expect(readWebSource(file), file).not.toMatch(/outline:\s*none\b/);
    }

    expect(readWebSource("src/components/ProductDetails/ProductDetails.scss")).toMatch(
      /input:focus-visible\s*\+\s*span/,
    );
    expect(readWebSource("src/pages/StockRequestPage/StockRequestPage.scss")).toMatch(
      /&:focus-within/,
    );
    expect(readWebSource("src/pages/StoreStudio/StudioEditor.scss")).toMatch(
      /min-width:\s*768\.02px/,
    );
  });

  it("renders exactly one <main> landmark when OrdersPage is wrapped in MainLayout (FE-33)", async () => {
    vi.mocked(getOrdersByUserId).mockResolvedValue({ data: { EC: 0, DT: [] } } as never);
    const store = configureStore({
      reducer: {
        cart: () => ({ cartItems: [], totalQuantity: 0 }),
        orders: orderReducer,
        user: () => ({ currentUser: null }),
      },
    });

    render(
      <Provider store={store}>
        <MemoryRouter>
          <MainLayout>
            <OrdersPage />
          </MainLayout>
        </MemoryRouter>
      </Provider>,
    );

    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(await screen.findByRole("heading", { name: "Đơn hàng của tôi" })).toBeVisible();
  });

  it("places ProductFilters error outside <label> and PaymentStatus alert outside action buttons (FE-34)", async () => {
    const onChange = vi.fn();
    render(
      <ProductFilters
        data={{ categories: [], minPrice: "100000.0000", maxPrice: "500000.0000", filters: [] }}
        onChange={onChange}
        params={new URLSearchParams()}
      />,
    );

    const minInput = screen.getByLabelText("Giá từ (₫)");
    fireEvent.change(minInput, { target: { value: "abc" } });
    fireEvent.blur(minInput);

    const problem = screen.getByText("Nhập một số.");
    expect(problem.closest("label")).toBeNull();
    expect(minInput).toHaveAttribute("aria-invalid", "true");

    vi.mocked(getOrderPaymentStatus).mockResolvedValueOnce({
      data: {
        EC: 0,
        DT: {
          orderId: "12",
          paymentStatus: "unpaid",
          totalAmount: "150000.0000",
          amountPaid: "0.0000",
          recovery: { action: "pay" },
        },
      },
    } as never);
    vi.mocked(getPaymentCapabilities).mockResolvedValueOnce({ vnPayEnabled: false });

    const { container } = render(
      <MemoryRouter initialEntries={["/payment-status?orderId=12"]}>
        <PaymentStatus />
      </MemoryRouter>,
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/VNPay chưa sẵn sàng/);
    expect(container.querySelector(".hs-payment-result__actions")?.contains(alert)).toBe(false);
  });

  it("rejects 0-byte images in ProductPictures and keeps one <h1> with Escape-closing user menu in AdminTopNavbar (FE-35)", () => {
    const onChoose = vi.fn();
    render(<ProductPictures current={[]} files={[]} name="Áo linen" onChoose={onChoose} />);

    fireEvent.change(screen.getByLabelText(/Chọn ảnh/), {
      target: { files: [new File([], "empty.jpg", { type: "image/jpeg" })] },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/JPG, PNG hoặc WebP/);
    expect(onChoose).not.toHaveBeenCalled();

    const store = configureStore({
      reducer: { admin: () => ({ adminInfo: null }) },
    });
    const adminInfo = {
      token: "t",
      accountId: "9",
      adminId: "9",
      employeeId: null,
      role: "STORE_OWNER",
      branchId: null,
      username: "owner",
    } as unknown as AdminSession;

    render(
      <Provider store={store}>
        <MemoryRouter>
          <AdminTopNavbar
            adminInfo={adminInfo}
            isSidebarCollapsed={false}
            onToggleSidebar={vi.fn()}
            onToggleTheme={vi.fn()}
            pageTitle="Sản phẩm"
            theme="dark"
          />
          <AdminPageHeader description="Mô tả" title="Danh sách sản phẩm" />
        </MemoryRouter>
      </Provider>,
    );

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 2, name: "Danh sách sản phẩm" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Mở hoặc thu gọn menu quản trị" })).toHaveAttribute("aria-expanded", "true");

    const details = document.querySelector("details.hs-admin-user-menu") as HTMLDetailsElement;
    const summary = details.querySelector("summary") as HTMLElement;
    details.open = true;
    fireEvent.keyDown(details, { key: "Escape" });
    expect(details.open).toBe(false);
    expect(summary).toHaveFocus();
  });
});
