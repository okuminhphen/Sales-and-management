import { act, cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const socket = vi.hoisted(() => {
  window.history.replaceState({}, "", "/s/may-wear");
  return { io: vi.fn() };
});
vi.mock("socket.io-client", () => ({ io: socket.io }));
import App from "../../../src/App";
import sharedApi, { adminApi, customerApi } from "../../../src/middlewares/axiosConfig";
import store from "../../../src/store/store";
import { logout, setUser } from "../../../src/store/slices/userSlice";
import type { UserSession } from "../../../src/types/auth";
import { addToLocalStorageCart } from "../../../src/utils/localStorageCart";

configure({ asyncUtilTimeout: 10_000 });
const session = { userId: "21", customerId: "21", accountId: "9", email: "lan@example.test", token: "may-token", userRole: { name: "CUSTOMER" } } as UserSession;
const calls: string[] = [];
/** Answers only what the server still answers for a closed shop. */
const adapter: AxiosAdapter = async (config) => {
  const path = `${config.baseURL}${config.url}`.replace("/api/v1/shops/may-wear", "");
  calls.push(`${config.method} ${path}`);
  const reply = (data: unknown, status = 200) => ({ config, data, status, statusText: "", headers: {} });
  if (path === "") return reply({ data: { storeId: "7", slug: "may-wear", name: "Mây", open: false, page: null } });
  if (path === "/login") return reply({ EC: 0, DT: session });
  if (path === "/logout") return reply({ EC: 0, DT: null });
  if (path === "/user/21") return reply({ EC: 0, DT: { userId: "21", accountId: "9", email: "lan@example.test", username: "lan", fullname: "Lan", phone: null } });
  if (path === "/order/read/21") return reply({ EC: 0, DT: [], pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } });
  if (path === "/order/12") return reply({
    EC: 0,
    DT: {
      id: "12",
      code: "ORD-000012",
      customerId: "21",
      branchId: "2",
      channel: "online",
      fulfillmentType: "store_pickup",
      fulfillmentStatus: "ready_for_pickup",
      orderDate: "2026-10-22T08:30:00.000Z",
      totalPrice: "100000.0000",
      subtotalAmount: "100000.0000",
      discountAmount: "0.0000",
      shippingFee: "0.0000",
      status: "CONFIRMED",
      customerName: "Lan",
      customerEmail: "lan@example.test",
      customerPhone: "0901234567",
      paymentMode: "cash_pickup",
      pickupDueAt: null,
      shipment: null,
      ordersDetails: [{
        id: "1",
        orderId: "12",
        productId: "5",
        skuSnapshot: "SKU-5",
        productName: "Ghế mây",
        choices: [],
        productImage: null,
        quantity: 1,
        priceAtOrder: "100000.0000",
        discountAmount: "0.0000",
        totalPrice: "100000.0000",
      }],
    },
  });
  if (path === "/branch/pickup/read") {
    if (config.headers.get("Authorization") === "Bearer may-token") {
      return reply({
        EC: 0,
        DT: [{ id: "2", name: "Chi nhánh Quận 1", address: "12 Lê Lợi, Quận 1", type: "branch" }],
        pagination: { page: 1, limit: 100, totalItems: 1, totalPages: 1 },
      });
    }
    throw new AxiosError("Unauthorized", "ERR_BAD_REQUEST", config, undefined, reply({ error: { code: "UNAUTHENTICATED" } }, 401));
  }
  if (path === "/order/12/payment-status") return reply({ EC: 0, DT: { orderId: "12", paymentStatus: "unpaid", totalAmount: "100000.0000", amountPaid: "0.0000", recovery: { action: "pay" } } });
  throw new AxiosError("Closed", "ERR_BAD_REQUEST", config, undefined, reply({ error: { code: "STORE_CLOSED" } }, 404));
};
const visit = (path: string) => {
  window.history.replaceState({}, "", `/s/may-wear${path}`);
  return render(<Provider store={store}><App /></Provider>);
};
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });

describe("a shop that closed", () => {
  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    calls.length = 0; socket.io.mockClear(); localStorage.clear();
    for (const client of [sharedApi, customerApi, adminApi]) client.defaults.adapter = adapter;
  });
  afterEach(() => { cleanup(); act(() => { store.dispatch(logout()); }); vi.restoreAllMocks(); });

  it.each(["", "/products", "/product/5", "/cart", "/payment", "/register", "/favorites", "/admin"])("says so at '%s' and sells nothing", async (path) => {
    visit(path);
    expect(await heading("Mây đang tạm đóng")).toBeVisible();
    expect(document.title).toBe("Mây");
    expect(calls).toEqual(expect.arrayContaining(["get "]));
    expect(new Set(calls)).toEqual(new Set(["get "]));
    expect(socket.io).not.toHaveBeenCalled();
    for (const name of [/Mở chat|trợ lý/i]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByRole("link", { name: /giỏ hàng|sản phẩm/i })).toBeNull();
  });

  it("names the browser tab together with the page", async () => {
    let titleWithPage: string | undefined;
    const observer = new MutationObserver(() => {
      if (document.querySelector("h1")?.textContent?.includes("Mây")) titleWithPage ??= document.title;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    visit("");
    await heading("Mây đang tạm đóng");
    observer.disconnect();
    expect(titleWithPage).toBe("Mây");
  });

  it("takes a customer from sign-in to their orders and leaves the guest cart alone", async () => {
    addToLocalStorageCart({ productId: "5", productVariantId: "6", quantity: 3 });
    visit("");
    fireEvent.click(await screen.findByRole("link", { name: "Đăng nhập để xem đơn" }));
    await heading("Đăng nhập");
    expect(screen.queryByRole("link", { name: /Tạo tài khoản/ })).toBeNull();
    expect(document.body).not.toHaveTextContent(/mua sắm|giỏ hàng/i);
    fireEvent.change(screen.getByLabelText(/Email hoặc số điện thoại/), { target: { value: "lan@example.test" } });
    fireEvent.change(screen.getByLabelText(/Mật khẩu/), { target: { value: "a-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
    fireEvent.click(await screen.findByRole("link", { name: "Xem đơn đã đặt" }));
    expect(await heading("Đơn hàng của tôi")).toBeVisible();
    await waitFor(() => expect(calls).toContain("get /order/read/21"));
    expect(calls.filter((call) => call.includes("cart"))).toEqual([]);
    expect(localStorage.getItem("shop:may-wear:guest_cart")).toContain('"quantity":3');

    fireEvent.click(screen.getByRole("button", { name: "Đăng xuất" }));
    expect(await heading("Đăng nhập")).toBeVisible();
    expect(calls).toContain("post /logout");
  });

  it("shows whether an order is paid without offering to pay", async () => {
    act(() => { store.dispatch(setUser(session)); });
    visit("/payment-status?orderId=12");
    expect(await heading("Thanh toán chưa hoàn tất")).toBeVisible();
    expect(await screen.findByText(/đang tạm đóng nên không nhận thanh toán/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Tiếp tục thanh toán" })).toBeNull();
    expect(calls.filter((call) => call.startsWith("post") || call.includes("capabilities"))).toEqual([]);
  });

  it("shows the pickup address on an existing order when signed in, and returns 401 to guests for pickup branches", async () => {
    await expect(customerApi.get("/branch/pickup/read")).rejects.toMatchObject({ response: { status: 401 } });

    act(() => { store.dispatch(setUser(session)); });
    visit("/orders/details/12");
    expect(await heading("Đơn hàng ORD-000012")).toBeVisible();
    expect(await screen.findByText("Chi nhánh Quận 1")).toBeVisible();
    expect(screen.getByText("12 Lê Lợi, Quận 1")).toBeVisible();
  });
});
