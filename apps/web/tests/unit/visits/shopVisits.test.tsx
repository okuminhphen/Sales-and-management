import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { configureStore } from "@reduxjs/toolkit";
import { render, screen, waitFor } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { StrictMode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-toastify", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));
vi.mock("../../../src/services/shopProductService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/services/shopProductService")>();
  return {
    ...actual,
    shopProducts: {
      ...actual.shopProducts,
      read: vi.fn(),
    },
  };
});
vi.mock("../../../src/services/productService", () => ({
  getProductAvailability: vi.fn(),
  getRecommendProducts: vi.fn(),
}));
vi.mock("../../../src/services/behaviorService", () => ({
  addViewAPI: vi.fn(),
  getLikeStatusAPI: vi.fn(),
  setLikeAPI: vi.fn(),
}));
vi.mock("../../../src/services/reviewService", () => ({
  addReview: vi.fn(),
  deleteOwnReview: vi.fn(),
  getOwnReview: vi.fn(),
  getReviewsByProductId: vi.fn(),
  updateOwnReview: vi.fn(),
}));
vi.mock("../../../src/services/checkoutService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/services/checkoutService")>();
  return { ...actual, readQuote: vi.fn() };
});
vi.mock("../../../src/services/cartRead", () => ({
  readCompleteCart: vi.fn().mockResolvedValue([]),
}));

import PaymentPage from "../../../src/components/PaymentPage/PaymentPage";
import ProductDetails from "../../../src/components/ProductDetails/ProductDetails";
import MainLayout from "../../../src/layouts/MainLayout";
import { adminApi } from "../../../src/middlewares/axiosConfig";
import PrivateRoutes from "../../../src/routes/PrivateRoutes";
import { readQuote } from "../../../src/services/checkoutService";
import { parseV2EntityId, parseV2Money } from "../../../src/services/database-v2.contract";
import { getProductAvailability, getRecommendProducts } from "../../../src/services/productService";
import { getReviewsByProductId } from "../../../src/services/reviewService";
import { shopProducts, type ShopProduct } from "../../../src/services/shopProductService";
import { recordVisit, visitReport } from "../../../src/services/visitService";
import cartReducer from "../../../src/store/slices/cartSlice";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const originalAdminAdapter = adminApi.defaults.adapter;

const sampleProduct: ShopProduct = {
  id: "11",
  name: "Áo sơ mi linen",
  slug: "ao-so-mi-linen",
  description: "Vải thoáng mát",
  category: { id: "1", name: "Áo", slug: "ao" },
  kind: null,
  minPrice: "250000.0000",
  maxPrice: "250000.0000",
  images: [{ url: "/uploads/shirt.jpg" }],
  specs: [],
  sizeGuide: null,
  options: [{ code: "size", label: "Cỡ", values: [{ code: "m", label: "M" }] }],
  variants: [{ id: "101", choices: { size: "m" }, price: "250000.0000", inStock: true }],
};

describe("Shop visits tracking, report contract, nginx logging and 360px fixes (spec 038)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    vi.mocked(getProductAvailability).mockResolvedValue([{ variantId: "101", available: 5 }]);
    vi.mocked(getRecommendProducts).mockResolvedValue({ data: { EC: 0, DT: [] } } as never);
    vi.mocked(getReviewsByProductId).mockResolvedValue({
      data: { EC: 0, DT: [], pagination: { page: 1, limit: 10, totalItems: 0, totalPages: 0 } },
    } as never);
    vi.mocked(readQuote).mockResolvedValue({
      quoteToken: "tok-1",
      expiresAt: "2027-01-02T00:00:00.000Z",
      items: [{
        variantId: parseV2EntityId("101")!,
        unitPrice: parseV2Money("250000.0000")!,
        quantity: 1,
        lineTotal: parseV2Money("250000.0000")!,
      }],
      subtotalAmount: parseV2Money("250000.0000")!,
      discountAmount: parseV2Money("0.0000")!,
      totalAmount: parseV2Money("250000.0000")!,
      paymentModes: ["cash_pickup"],
      branches: [{ id: parseV2EntityId("1")!, name: "Quận 1", address: "1 Lê Lợi", missing: [] }],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    adminApi.defaults.adapter = originalAdminAdapter;
    vi.restoreAllMocks();
    sessionStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("sends each step once per Vietnam day, marks before sending, and sends again after Vietnam midnight", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-01T16:59:59.000Z")); // 23:59:59 UTC+7 on 2027-01-01

    const fetchMock = vi.fn<typeof globalThis.fetch>(() => {
      // Must already be marked in sessionStorage before fetch runs.
      expect(sessionStorage.getItem("visit:2027-01-01:visit")).toBe("1");
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    recordVisit("visit");
    recordVisit("visit");
    recordVisit("product");
    recordVisit("product");
    recordVisit("checkout");
    recordVisit("checkout");

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/v1/visits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ step: "visit" }),
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });

    // After Vietnam midnight (00:00:00 UTC+7 on 2027-01-02), the same step records again.
    vi.setSystemTime(new Date("2027-01-01T17:00:00.000Z"));
    recordVisit("visit");
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(sessionStorage.getItem("visit:2027-01-02:visit")).toBe("1");
  });

  it("skips sending when sessionStorage is blocked, stays silent on fetch errors, and blocks /admin and /studio", async () => {
    const fetchMock = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const getSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    recordVisit("visit");
    expect(fetchMock).not.toHaveBeenCalled();
    getSpy.mockRestore();

    window.history.replaceState(null, "", "/admin");
    recordVisit("visit");
    window.history.replaceState(null, "", "/studio/7");
    recordVisit("visit");
    expect(fetchMock).not.toHaveBeenCalled();

    window.history.replaceState(null, "", "/");
    recordVisit("visit");
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("sends visit once under StrictMode in MainLayout and skips when trackVisit is false", () => {
    const fetchMock = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal("fetch", fetchMock);

    const store = configureStore({
      reducer: {
        cart: () => ({ cartItems: [], totalQuantity: 0 }),
        user: () => ({ currentUser: null }),
      },
    });

    const { rerender } = render(
      <StrictMode>
        <Provider store={store}>
          <MemoryRouter>
            <MainLayout trackVisit={false}><div>404</div></MainLayout>
          </MemoryRouter>
        </Provider>
      </StrictMode>,
    );
    expect(fetchMock).not.toHaveBeenCalled();

    rerender(
      <StrictMode>
        <Provider store={store}>
          <MemoryRouter>
            <MainLayout><div>Home</div></MainLayout>
          </MemoryRouter>
        </Provider>
      </StrictMode>,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/visits", expect.objectContaining({
      body: JSON.stringify({ step: "visit" }),
    }));
  });

  it("sends product step only after ProductDetails loads successfully, never on 404 or failure", async () => {
    const fetchMock = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal("fetch", fetchMock);
    const store = configureStore({
      reducer: {
        cart: cartReducer,
        user: () => ({ currentUser: null }),
      },
    });

    vi.mocked(shopProducts.read).mockRejectedValue(
      new AxiosError("Not found", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 404,
        data: { error: { code: "PRODUCT_NOT_FOUND" } },
        headers: {},
        statusText: "Not Found",
        config: {} as never,
      }),
    );
    const first = render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/product/11"]}>
          <Routes><Route path="/product/:id" element={<ProductDetails />} /></Routes>
        </MemoryRouter>
      </Provider>,
    );
    expect(await screen.findByText("Sản phẩm này không còn bán")).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
    first.unmount();

    vi.mocked(shopProducts.read).mockResolvedValue(sampleProduct);
    render(
      <StrictMode>
        <Provider store={store}>
          <MemoryRouter initialEntries={["/product/11"]}>
            <Routes><Route path="/product/:id" element={<ProductDetails />} /></Routes>
          </MemoryRouter>
        </Provider>
      </StrictMode>,
    );
    expect(await screen.findByRole("heading", { name: "Áo sơ mi linen" })).toBeVisible();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/visits", expect.objectContaining({
      body: JSON.stringify({ step: "product" }),
    }));
  });

  it("sends checkout only when PaymentPage has items to order, skips guest redirect, and pads empty cart", async () => {
    const fetchMock = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal("fetch", fetchMock);

    const emptyStore = configureStore({
      reducer: {
        cart: () => ({ cartItems: [], totalQuantity: 0, status: "succeeded", error: null }),
        user: () => ({ currentUser: { userId: "7", token: "t", userRole: { name: "CUSTOMER" } } }),
      },
    });
    const { container, unmount } = render(
      <Provider store={emptyStore}>
        <MemoryRouter initialEntries={["/payment"]}>
          <PaymentPage />
        </MemoryRouter>
      </Provider>,
    );
    expect(screen.getByText("Chưa có sản phẩm để đặt")).toBeVisible();
    expect(container.querySelector(".hs-checkout .hs-checkout__state")).not.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    unmount();

    const guestStore = configureStore({
      reducer: {
        cart: () => ({ cartItems: [], totalQuantity: 0, status: "succeeded", error: null }),
        user: () => ({ currentUser: null }),
      },
    });
    const guestRender = render(
      <Provider store={guestStore}>
        <MemoryRouter initialEntries={["/payment"]}>
          <Routes>
            <Route element={<PrivateRoutes />}>
              <Route path="/payment" element={<PaymentPage />} />
            </Route>
            <Route path="/login" element={<div>Trang đăng nhập</div>} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );
    expect(screen.getByText("Trang đăng nhập")).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
    guestRender.unmount();

    const readyStore = configureStore({
      reducer: {
        cart: () => ({
          cartItems: [{ id: "1", productId: "11", productVariantId: "101", name: "Áo sơ mi", price: "250000.0000", quantity: 1, images: [] }],
          totalQuantity: 1,
          status: "succeeded",
          error: null,
        }),
        user: () => ({ currentUser: { userId: "7", token: "t", userRole: { name: "CUSTOMER" } } }),
      },
    });
    render(
      <StrictMode>
        <Provider store={readyStore}>
          <MemoryRouter initialEntries={["/payment"]}>
            <PaymentPage />
          </MemoryRouter>
        </Provider>
      </StrictMode>,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/visits", expect.objectContaining({
      body: JSON.stringify({ step: "checkout" }),
    }));
  });

  it("reads /reports/visits via adminApi without branchId and validates the response", async () => {
    let seenUrl = "";
    let seenParams: Record<string, unknown> | undefined;
    const adapter: AxiosAdapter = async (config) => {
      seenUrl = config.url ?? "";
      seenParams = config.params as Record<string, unknown> | undefined;
      return {
        config,
        data: {
          data: {
            from: "2027-01-01", to: "2027-01-03", by: "day",
            firstRecordedOn: "2027-01-02", orderScope: "shop",
            visits: 12, productViews: 8, checkouts: 4, onlineOrders: 3, trackedOrders: 1, abandonmentPercent: 75,
            periods: [],
          },
        },
        headers: {},
        status: 200,
        statusText: "OK",
      };
    };
    adminApi.defaults.adapter = adapter;

    const result = await visitReport.read({ from: "2027-01-01", to: "2027-01-03", by: "day" });
    expect(seenUrl).toBe("/reports/visits");
    expect(seenParams).toEqual({ from: "2027-01-01", to: "2027-01-03", by: "day" });
    expect(result.visits).toBe(12);
  });

  it("disables access and IP error logging in nginx.conf only for the two visit POST paths and keeps 360px chat icon button rules", () => {
    const nginx = readFileSync(resolve(webRoot, "nginx.conf"), "utf8");
    const exactBlock = nginx.match(/location\s*=\s*\/api\/v1\/visits\s*\{[\s\S]*?\}/)?.[0] ?? "";
    const shopBlock = nginx.match(/location\s*~\s*\^\/api\/v1\/shops\/\[a-z0-9\]\+\(\?:-\[a-z0-9\]\+\)\*\/visits\$\s*\{[\s\S]*?\}/)?.[0] ?? "";
    const apiBlock = nginx.match(/location\s+\/api\/\s*\{[\s\S]*?\}/)?.[0] ?? "";

    for (const block of [exactBlock, shopBlock]) {
      expect(block).toMatch(/access_log\s+off;/);
      expect(block).toMatch(/error_log\s+\/dev\/null\s+emerg;/);
      expect(block).toMatch(/client_max_body_size\s+6m;/);
      expect(block).toMatch(/proxy_pass\s+http:\/\/api:8080;/);
      expect(block).toMatch(/proxy_set_header\s+Host\s+\$host;/);
      expect(block).toMatch(/proxy_set_header\s+X-Real-IP\s+\$remote_addr;/);
      expect(block).toMatch(/proxy_set_header\s+X-Forwarded-For\s+\$proxy_add_x_forwarded_for;/);
      expect(block).toMatch(/proxy_set_header\s+X-Forwarded-Proto\s+\$scheme;/);
    }
    expect(apiBlock).not.toMatch(/access_log\s+off/);

    const chatScss = readFileSync(resolve(webRoot, "src/components/ChatRealTime/ChatRealTime.scss"), "utf8");
    expect(chatScss).toMatch(/@media\s*\(max-width:\s*560px\)[\s\S]*\.chat-toggle-btn[\s\S]*min-block-size:\s*2\.75rem[\s\S]*min-inline-size:\s*2\.75rem[\s\S]*&__label\s*\{[^}]*display:\s*none/s);
  });

  it("isolates two shops by shopKey and never sends under preview or managed admin URLs", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-01T10:00:00.000Z"));
    const fetchMock = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal("fetch", fetchMock);

    window.history.replaceState(null, "", "/s/may-wear");
    vi.resetModules();
    const mayMod = await import("../../../src/services/visitService");
    mayMod.recordVisit("visit");
    mayMod.recordVisit("visit");

    window.history.replaceState(null, "", "/s/volt-tech");
    vi.resetModules();
    const voltMod = await import("../../../src/services/visitService");
    voltMod.recordVisit("visit");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/v1/shops/may-wear/visits", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ step: "visit" }),
      credentials: "omit",
      referrerPolicy: "no-referrer",
    }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/v1/shops/volt-tech/visits", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ step: "visit" }),
    }));
    expect(sessionStorage.getItem("shop:may-wear:visit:2027-01-01:visit")).toBe("1");
    expect(sessionStorage.getItem("shop:volt-tech:visit:2027-01-01:visit")).toBe("1");

    window.history.replaceState(null, "", "/stores/7/preview");
    vi.resetModules();
    const previewMod = await import("../../../src/services/visitService");
    previewMod.recordVisit("visit");
    previewMod.recordVisit("product");

    window.history.replaceState(null, "", "/stores/7/admin");
    vi.resetModules();
    const adminMod = await import("../../../src/services/visitService");
    adminMod.recordVisit("visit");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    window.history.replaceState(null, "", "/");
    vi.resetModules();
  });
});
