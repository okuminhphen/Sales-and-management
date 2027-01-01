import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/services/productService", async (original) => ({
  ...await original<object>(),
  getProductAvailability: vi.fn().mockResolvedValue([{ variantId: "21", available: 10 }]),
}));

import AppRoutes from "../../../src/routes/AppRoutes";
import adminReducer from "../../../src/store/slices/adminSlice";
import cartReducer from "../../../src/store/slices/cartSlice";
import userReducer, { logout } from "../../../src/store/slices/userSlice";
import { getLocalStorageCart, saveLocalStorageCart } from "../../../src/utils/localStorageCart";

function LocationStateProbe() {
  const location = useLocation();
  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? "";
  return (
    <>
      <output aria-label="Route path">{location.pathname}</output>
      <output aria-label="Return path">{from}</output>
    </>
  );
}

const guestItem = {
  id: "local_1",
  productId: "7",
  productVariantId: "21",
  name: "Áo linen",
  price: "129000.0000",
  quantity: 2,
  images: [],
  choices: [{ code: "size", label: "Cỡ", value: "M" }],
  catalogActive: true,
};

const renderAtCart = () => {
  const store = configureStore({
    reducer: {
      admin: adminReducer,
      cart: cartReducer,
      user: userReducer,
    },
  });
  store.dispatch(logout());
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/cart"]}>
        <LocationStateProbe />
        <AppRoutes />
      </MemoryRouter>
    </Provider>,
  );
  return store;
};

describe("guest cart route access (FE-01)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    saveLocalStorageCart([guestItem]);
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("lets an unauthenticated guest view, update and remove local cart items at /cart", async () => {
    renderAtCart();

    expect(await screen.findByRole("heading", { level: 1, name: "Giỏ hàng của bạn" })).toBeVisible();
    expect(screen.getByLabelText("Route path")).toHaveTextContent("/cart");
    expect(await screen.findByText("Áo linen")).toBeVisible();
    await waitFor(() => expect(screen.getByRole("button", { name: "Tăng số lượng" })).toBeEnabled());

    fireEvent.click(screen.getByRole("button", { name: "Tăng số lượng" }));
    await waitFor(() => expect(getLocalStorageCart()[0]?.quantity).toBe(3));

    fireEvent.click(screen.getByRole("button", { name: "Xóa Áo linen khỏi giỏ hàng" }));
    await waitFor(() => expect(getLocalStorageCart()).toEqual([]));
    expect(await screen.findByText(/Giỏ hàng đang trống/)).toBeVisible();
  });

  it("redirects an unauthenticated guest from checkout to /login with /payment as return destination", async () => {
    renderAtCart();

    const checkoutLink = await screen.findByRole("link", { name: /Tiến hành thanh toán/ });
    fireEvent.click(checkoutLink);

    expect(await screen.findByRole("heading", { level: 1, name: "Đăng nhập" })).toBeVisible();
    expect(screen.getByLabelText("Route path")).toHaveTextContent("/login");
    expect(screen.getByLabelText("Return path")).toHaveTextContent("/payment");
  });
});
