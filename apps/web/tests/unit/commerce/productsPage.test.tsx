import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProductsPage from "../../../src/components/ProductsPage/ProductsPage";
import { getProductCategories } from "../../../src/services/productService";

const mocks = vi.hoisted(() => ({
  dispatch: vi.fn(),
  state: {
    product: {
      error: null as string | null,
      products: [
        { id: "1", categoryId: "8", images: [], name: "Áo linen", price: "129000.0000" },
        { id: "2", categoryId: "9", images: [], name: "Váy midi", price: "99000.0000" },
      ],
      status: "succeeded" as "succeeded" | "failed",
    },
  },
}));

vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => mocks.dispatch,
  useAppSelector: (selector: (state: typeof mocks.state) => unknown) =>
    selector(mocks.state),
}));

vi.mock("react-redux", () => ({
  useDispatch: () => mocks.dispatch,
  useSelector: (selector: (state: typeof mocks.state) => unknown) =>
    selector(mocks.state),
}));

vi.mock("../../../src/services/productService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/services/productService")>();
  return { ...actual, getProductCategories: vi.fn() };
});

function LocationProbe() {
  const location = useLocation();
  return <output aria-label="URL hiện tại">{location.pathname}{location.search}</output>;
}

describe("ProductsPage", () => {
  beforeEach(() => {
    mocks.dispatch.mockReset();
    // Redux async-thunk dispatch returns an abortable promise, including on revalidation.
    mocks.dispatch.mockImplementation(() => Object.assign(Promise.resolve({ type: "products/fetchProducts/fulfilled" }), { abort: vi.fn() }));
    mocks.state.product.status = "succeeded";
    mocks.state.product.error = null;
    vi.mocked(getProductCategories).mockResolvedValue([
          { id: "8", name: "Áo" },
          { id: "9", name: "Váy" },
    ]);
  });

  it("filters with the V2 categoryId and preserves shareable URL state", async () => {
    render(
      <MemoryRouter initialEntries={["/products?search=linen&category=8"]}>
        <ProductsPage />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("link", { name: "Xem Áo linen" })).toHaveAttribute(
      "href",
      "/product/1",
    );
    expect(screen.queryByRole("link", { name: "Xem Váy midi" })).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Tìm sản phẩm" })).toHaveValue("linen");

    fireEvent.click(await screen.findByRole("button", { name: /Tất cả sản phẩm/ }));
    await waitFor(() =>
      expect(screen.getByLabelText("URL hiện tại")).toHaveTextContent(
        "/products?search=linen",
      ),
    );
  });

  it("renders an actionable load error", async () => {
    mocks.state.product.status = "failed";
    mocks.state.product.error = "Máy chủ danh mục không phản hồi";

    render(
      <MemoryRouter>
        <ProductsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("alert", { name: "Không thể tải sản phẩm" }))
      .toHaveTextContent("Máy chủ danh mục không phản hồi");
  });

  it("finds Vietnamese names using unaccented text, including đ", async () => {
    mocks.state.product.products = [
      { id: "1", categoryId: "8", images: [], name: "Áo đầm trắng", price: "129000.0000" },
      { id: "2", categoryId: "9", images: [], name: "Váy midi", price: "99000.0000" },
    ];
    render(<MemoryRouter initialEntries={["/products?search=AO%20DAM%20TRANG"]}><ProductsPage /></MemoryRouter>);
    expect(await screen.findByRole("link", { name: "Xem Áo đầm trắng" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Xem Váy midi" })).not.toBeInTheDocument();
  });
});

