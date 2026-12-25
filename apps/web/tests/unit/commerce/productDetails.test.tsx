import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError } from "axios";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProductDetails from "../../../src/components/ProductDetails/ProductDetails";
import { getPickupBranches } from "../../../src/services/branchService";
import { getProductAvailability } from "../../../src/services/productService";
import { shopProducts, type ShopProduct } from "../../../src/services/shopProductService";
import { addToCartAsync } from "../../../src/store/slices/cartSlice";
import { addReview, getReviewsByProductId, getOwnReview, updateOwnReview, deleteOwnReview } from "../../../src/services/reviewService";
import { addViewAPI, getLikeStatusAPI, setLikeAPI } from "../../../src/services/behaviorService";

const mocks = vi.hoisted(() => ({
  dispatch: vi.fn(() => ({ unwrap: vi.fn().mockResolvedValue(undefined) })),
  state: { user: { currentUser: null as null | { userId: string } } },
}));

vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => mocks.dispatch,
  useAppSelector: (selector: (state: typeof mocks.state) => unknown) => selector(mocks.state),
}));

vi.mock("../../../src/services/productService", () => ({
  getRecommendProducts: vi.fn().mockResolvedValue({ data: { DT: [] } }),
  getProductAvailability: vi.fn(),
}));

vi.mock("../../../src/services/shopProductService", async (original) => ({
  ...await original<typeof import("../../../src/services/shopProductService")>(), shopProducts: { read: vi.fn() },
}));

vi.mock("../../../src/services/branchService", () => ({ getPickupBranches: vi.fn() }));

vi.mock("../../../src/services/reviewService", () => ({
  addReview: vi.fn(),
  getOwnReview: vi.fn(), updateOwnReview: vi.fn(), deleteOwnReview: vi.fn(),
  getReviewsByProductId: vi.fn().mockResolvedValue({ data: { EC: 0, DT: [] } }),
}));

vi.mock("../../../src/services/behaviorService", () => ({
  addViewAPI: vi.fn(),
  getLikeStatusAPI: vi.fn(),
  toggleLikeAPI: vi.fn(),
  setLikeAPI: vi.fn(),
}));

vi.mock("../../../src/store/slices/cartSlice", () => ({
  addToCartAsync: vi.fn((payload) => ({ type: "cart/add", payload })),
}));

const size = { code: "size", label: "Cỡ", values: [{ code: "m", label: "M" }] };
const shirt: ShopProduct = {
  id: "7", name: "Áo linen", slug: "ao-linen", description: "Mềm mại và dễ phối.", category: { id: "8", name: "Áo", slug: "ao" }, kind: null,
  minPrice: "129000.0000", maxPrice: "129000.0000", images: [], specs: [], sizeGuide: null, options: [size],
  variants: [{ id: "21", choices: { size: "m" }, price: "129000.0000", inStock: true }],
};
const serve = (change: Partial<ShopProduct>) => vi.mocked(shopProducts.read).mockResolvedValue({ ...shirt, ...change });

function LoginDestination() {
  const { state } = useLocation();
  return <output aria-label="Login return">{JSON.stringify(state?.from)}</output>;
}

describe("ProductDetails", () => {
  beforeEach(() => {
    mocks.state.user.currentUser = null;
    vi.mocked(addViewAPI).mockReset().mockResolvedValue({} as never);
    vi.mocked(getLikeStatusAPI).mockReset().mockResolvedValue({ data: { EC: 0, DT: false } } as never);
    vi.mocked(setLikeAPI).mockReset();
    vi.mocked(getOwnReview).mockReset().mockResolvedValue(null);
    vi.mocked(updateOwnReview).mockReset(); vi.mocked(deleteOwnReview).mockReset();
    vi.mocked(addReview).mockReset();
    vi.mocked(getProductAvailability).mockReset().mockResolvedValue([{ variantId: "21", available: 3 }]);
    vi.mocked(getReviewsByProductId).mockReset().mockResolvedValue({ data: { EC: 0, DT: [], pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 } } } as never);
    mocks.dispatch.mockClear();
    vi.mocked(addToCartAsync).mockClear();
    vi.mocked(shopProducts.read).mockReset();
    serve({});
  });

  it("renders safe media and adds the selected V2 variant to cart", async () => {
    render(
      <MemoryRouter initialEntries={["/product/7"]}>
        <Routes><Route path="/product/:id" element={<ProductDetails />} /></Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { level: 1, name: "Áo linen" })).toBeVisible();
    expect(screen.getByLabelText("Chưa có ảnh cho Áo linen")).toBeVisible();
    // One value is not a question: it is already chosen.
    expect(screen.getByRole("radio", { name: "M" })).toBeChecked();
    fireEvent.click(await screen.findByRole("button", { name: /Thêm vào giỏ hàng/ }));

    await waitFor(() => expect(addToCartAsync).toHaveBeenCalledWith({
      productId: "7", productVariantId: "21", quantity: 1, name: "Áo linen", price: "129000.0000", images: [],
      choices: [{ code: "size", label: "Cỡ", value: "M" }],
    }));
  });

  it.each(["Thêm vào yêu thích", "Gửi đánh giá"])("retains the product destination when a guest selects %s", async action => {
    render(<MemoryRouter initialEntries={["/product/7?from=collection#product-reviews-title"]}><Routes>
      <Route path="/product/:id" element={<ProductDetails />} />
      <Route path="/login" element={<LoginDestination />} />
    </Routes></MemoryRouter>);
    await screen.findByRole("heading", { level: 1, name: "Áo linen" });
    const button = screen.getByRole("button", { name: action });
    if (action === "Gửi đánh giá") fireEvent.submit(button.closest("form")!);
    else fireEvent.click(button);
    expect(JSON.parse((await screen.findByLabelText("Login return")).textContent!)).toEqual({
      pathname: "/product/7", search: "?from=collection", hash: "#product-reviews-title",
    });
  });

  it("replaces a failed gallery image with a usable placeholder", async () => {
    serve({ images: [{ url: "https://example.test/broken.jpg" }] });
    render(<MemoryRouter initialEntries={["/product/7"]}><Routes><Route path="/product/:id" element={<ProductDetails />} /></Routes></MemoryRouter>);
    fireEvent.error(await screen.findByRole("img", { name: "Áo linen" }));
    expect(screen.getByLabelText("Chưa có ảnh cho Áo linen")).toBeVisible();
  });

  it("keeps product B when the earlier product A response arrives last", async () => {
    let resolveA!: (value: ShopProduct) => void;
    vi.mocked(shopProducts.read).mockImplementation((id) => id === "7"
      ? new Promise(resolve => { resolveA = resolve; }) : Promise.resolve({ ...shirt, id: "8", name: "Sản phẩm B" }));
    render(<MemoryRouter initialEntries={["/product/7"]}><Link to="/product/8">Mở B</Link><Routes><Route path="/product/:id" element={<ProductDetails />} /></Routes></MemoryRouter>);
    fireEvent.click(screen.getByRole("link", { name: "Mở B" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Sản phẩm B" })).toBeVisible();
    await act(async () => resolveA({ ...shirt, name: "Sản phẩm A" }));
    expect(screen.getByRole("heading", { level: 1, name: "Sản phẩm B" })).toBeVisible();
    expect(screen.queryByRole("heading", { level: 1, name: "Sản phẩm A" })).not.toBeInTheDocument();
  });

  it("shows the API review author and loads the next review page without duplicates", async () => {
    const review = (id: string, username: string) => ({ id, user: { username }, rating: 5, reviewText: `Nội dung ${id}`, createdAt: "2026-10-19" });
    vi.mocked(getReviewsByProductId)
      .mockResolvedValueOnce({ data: { EC: 0, DT: [review("1", "Lan")], pagination: { page: 1, limit: 20, totalItems: 2, totalPages: 2 } } } as never)
      .mockResolvedValueOnce({ data: { EC: 0, DT: [review("1", "Lan"), review("2", "Minh")], pagination: { page: 2, limit: 20, totalItems: 2, totalPages: 2 } } } as never);
    render(<MemoryRouter initialEntries={["/product/7"]}><Routes><Route path="/product/:id" element={<ProductDetails />} /></Routes></MemoryRouter>);
    expect(await screen.findByText("Lan")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Xem thêm đánh giá" }));
    expect(await screen.findByText("Minh")).toBeVisible();
    expect(screen.getAllByText("Lan")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Xem thêm đánh giá" })).not.toBeInTheDocument();
  });

  it("distinguishes a review read failure from no reviews and allows retry", async () => {
    vi.mocked(getReviewsByProductId).mockRejectedValueOnce(new Error("offline"));
    render(<MemoryRouter initialEntries={["/product/7"]}><Routes><Route path="/product/:id" element={<ProductDetails />} /></Routes></MemoryRouter>);
    expect(await screen.findByRole("alert", { name: "Không thể tải đánh giá" })).toBeVisible();
    expect(screen.queryByText(/Chưa có đánh giá nào/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Thử tải lại đánh giá" }));
    expect(await screen.findByText(/Chưa có đánh giá nào/)).toBeVisible();
  });

  it("caps quantity at availability and disables an out-of-stock value", async () => {
    vi.mocked(getProductAvailability).mockResolvedValueOnce([{ variantId: "21", available: 0 }]);
    render(<MemoryRouter initialEntries={["/product/7"]}><Routes><Route path="/product/:id" element={<ProductDetails />} /></Routes></MemoryRouter>);
    expect(await screen.findByRole("radio", { name: /M.*Hết hàng/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Thêm vào giỏ hàng/ })).toBeDisabled();
  });

  it("prevents quantities above the available stock", async () => {
    render(<MemoryRouter initialEntries={["/product/7"]}><Routes><Route path="/product/:id" element={<ProductDetails />} /></Routes></MemoryRouter>);
    await screen.findByText(/Tối đa 3 sản phẩm/);
    const quantity = screen.getByRole("spinbutton", { name: "Số lượng" });
    fireEvent.change(quantity, { target: { value: "4" } });
    expect(quantity).toHaveValue(3);
    fireEvent.click(screen.getByRole("button", { name: /Thêm vào giỏ hàng/ }));
    await waitFor(() => expect(addToCartAsync).toHaveBeenCalledWith(expect.objectContaining({ quantity: 3 })));
  });

  it("blocks adding when availability is unknown and lets the customer retry", async () => {
    vi.mocked(getProductAvailability).mockRejectedValueOnce(new Error("offline"));
    render(<MemoryRouter initialEntries={["/product/7"]}><Routes><Route path="/product/:id" element={<ProductDetails />} /></Routes></MemoryRouter>);
    const retry = await screen.findByRole("button", { name: "Thử lại tồn kho" });
    expect(screen.getByRole("button", { name: /Thêm vào giỏ hàng/ })).toBeDisabled();
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByRole("button", { name: /Thêm vào giỏ hàng/ })).toBeEnabled());
  });

  const open = () => render(<MemoryRouter initialEntries={["/product/7"]}><Routes><Route path="/product/:id" element={<ProductDetails />} /></Routes></MemoryRouter>);
  const add = () => screen.getByRole("button", { name: /Thêm vào giỏ hàng/ });
  const twoOptions: Partial<ShopProduct> = {
    minPrice: "490000.0000", maxPrice: "520000.0000", kind: { code: "apparel", label: "Quần áo", comparable: true, selfTransport: false },
    options: [{ code: "size", label: "Cỡ", values: ["m", "l", "xl"].map((code) => ({ code, label: code.toUpperCase() })) },
      { code: "color", label: "Màu", values: [{ code: "kem", label: "Kem" }, { code: "đen", label: "Đen" }] }],
    variants: [
      { id: "21", choices: { size: "m", color: "kem" }, price: "490000.0000", inStock: true },
      { id: "22", choices: { size: "l", color: "kem" }, price: "490000.0000", inStock: true },
      { id: "23", choices: { size: "m", color: "đen" }, price: "520000.0000", inStock: true },
      { id: "24", choices: { size: "xl", color: "đen" }, price: "520000.0000", inStock: true }],
  };
  it("leads from two options to one SKU, its price and its stock", async () => {
    serve(twoOptions);
    vi.mocked(getProductAvailability).mockResolvedValue([{ variantId: "21", available: 3 }, { variantId: "22", available: 0 }, { variantId: "23", available: 5 }, { variantId: "24", available: 1 }]);
    open();
    expect(await screen.findByText("Từ 490.000 ₫")).toBeVisible();
    // Sold out in one place and in another way: the shop has no XL in Kem at all.
    expect(await screen.findByRole("radio", { name: "L · Hết hàng" })).toBeDisabled();
    fireEvent.click(add());
    expect(addToCartAsync).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: "Kem" }));
    expect(screen.getByRole("radio", { name: "XL · Không có" })).toBeDisabled();
    expect(screen.getByText("490.000 ₫")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Chọn lại" }));
    fireEvent.click(screen.getByRole("radio", { name: "Đen" }));
    fireEvent.click(screen.getByRole("radio", { name: "M" }));
    expect(screen.getByText("520.000 ₫")).toBeVisible();
    expect(screen.getByText(/Cỡ: M · Màu: Đen\. Tối đa 5 sản phẩm/)).toBeVisible();
    fireEvent.click(add());
    expect(addToCartAsync).toHaveBeenCalledWith(expect.objectContaining({ productVariantId: "23", price: "520000.0000",
      choices: [{ code: "size", label: "Cỡ", value: "M" }, { code: "color", label: "Màu", value: "Đen" }] }));
  });
  it("sells a product with nothing to choose, and shows its specs and size guide", async () => {
    serve({ options: [], variants: [{ id: "21", choices: {}, price: "129000.0000", inStock: true }],
      specs: [{ code: "material", label: "Chất liệu", value: "Linen" }, { code: "widthCm", label: "Rộng", value: "180 cm" }],
      sizeGuide: [{ size: "M", chestCm: 98.5 }, { size: "L", chestCm: 104, lengthCm: 70 }] });
    open();
    expect(await screen.findByText(/^Tối đa 3 sản phẩm/)).toBeVisible();
    expect(screen.queryByRole("group", { name: /^Chọn/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Chọn lại" })).not.toBeInTheDocument();
    expect(screen.getByText("Chất liệu").closest("div")).toHaveTextContent("Chất liệuLinen");
    fireEvent.click(screen.getByText("Bảng số đo"));
    expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Cỡ", "Ngực (cm)", "Dài (cm)"]);
    expect(screen.getByRole("row", { name: "M 98,5 –" })).toBeInTheDocument();
    fireEvent.click(add());
    expect(addToCartAsync).toHaveBeenCalledWith(expect.objectContaining({ productVariantId: "21", choices: [] }));
  });
  it("tells the buyer of furniture its size, where it is collected and who moves it, before the order button", async () => {
    vi.mocked(getPickupBranches).mockRejectedValueOnce(new Error("down")).mockResolvedValue([{ id: "1", name: "Nếp Quận 1", address: "12 Lê Lợi", type: "branch" }]);
    const measure = (code: string, label: string, value: string) => ({ code, label, value });
    serve({ options: [], variants: [{ id: "21", choices: {}, price: "129000.0000", inStock: true }],
      kind: { code: "sofa", label: "Sofa", comparable: false, selfTransport: true },
      specs: [measure("room", "Phòng", "Phòng khách"), measure("widthCm", "Rộng", "180,5 cm"), measure("depthCm", "Sâu", "90 cm"), measure("heightCm", "Cao", "75 cm")] });
    open();
    expect((await screen.findByText("Kích thước")).closest("div")).toHaveTextContent("Kích thước180,5 × 90 × 75 cm (rộng × sâu × cao)");
    expect(screen.queryByText("Rộng")).toBeNull();
    const note = screen.getByRole("region", { name: "Nhận hàng" });
    expect(note).toHaveTextContent("Bạn tự bố trí vận chuyển");
    fireEvent.click(await screen.findByRole("button", { name: "Tải lại điểm nhận" }));
    expect(await screen.findByText("Nếp Quận 1")).toBeVisible();
    expect(note.compareDocumentPosition(add()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("says nothing about transport for goods that can be carried", async () => {
    vi.mocked(getPickupBranches).mockClear();
    serve({ kind: { code: "bag", label: "Túi xách", comparable: false, selfTransport: false }, specs: [{ code: "widthCm", label: "Rộng", value: "30 cm" }] });
    open();
    expect(await screen.findByText("Rộng")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Nhận hàng" })).toBeNull();
    expect(getPickupBranches).not.toHaveBeenCalled();
  });
  it("says that a product is gone, and offers a retry only when a retry can help", async () => {
    vi.mocked(shopProducts.read).mockRejectedValueOnce(new AxiosError("gone", "ERR", undefined, null, { status: 404, data: { error: { code: "PRODUCT_NOT_FOUND" } } } as never));
    const view = open();
    expect(await screen.findByText("Sản phẩm này không còn bán")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
    view.unmount();
    vi.mocked(shopProducts.read).mockRejectedValueOnce(new Error("offline"));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Thử lại" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Áo linen" })).toBeVisible();
  });
  it("uses the server like result after another tab changed the favorite", async () => {
    mocks.state.user.currentUser = { userId: "1" };
    vi.mocked(getLikeStatusAPI).mockResolvedValueOnce({ data: { EC: 0, DT: false } } as never)
      .mockResolvedValue({ data: { EC: 0, DT: true } } as never);
    vi.mocked(setLikeAPI).mockResolvedValue({ data: { EC: 0, DT: true } } as never);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Thêm vào yêu thích" }));
    expect(await screen.findByRole("button", { name: "Bỏ khỏi yêu thích" })).toBeEnabled();
    expect(setLikeAPI).toHaveBeenCalledWith("7", true);
  });
  it("shows unknown like state and retry after a failed initial read", async () => {
    mocks.state.user.currentUser = { userId: "1" };
    vi.mocked(getLikeStatusAPI).mockRejectedValueOnce(new Error("offline"));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Thử tải lại yêu thích" }));
    expect(await screen.findByRole("button", { name: "Thêm vào yêu thích" })).toBeEnabled();
  });
  it("reconciles a lost like acknowledgement without toggling twice", async () => {
    mocks.state.user.currentUser = { userId: "1" };
    vi.mocked(getLikeStatusAPI).mockResolvedValueOnce({ data: { EC: 0, DT: false } } as never)
      .mockResolvedValue({ data: { EC: 0, DT: true } } as never);
    vi.mocked(setLikeAPI).mockRejectedValue(new Error("timeout after commit"));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Thêm vào yêu thích" }));
    expect(await screen.findByRole("button", { name: "Bỏ khỏi yêu thích" })).toBeEnabled();
    expect(setLikeAPI).toHaveBeenCalledTimes(1);
  });
  it("keeps the review draft and explains a duplicate review conflict", async () => {
    mocks.state.user.currentUser = { userId: "1" };
    vi.mocked(addReview).mockRejectedValue({ response: { status: 409 } });
    open();
    fireEvent.click(await screen.findByRole("radio", { name: "5" }));
    fireEvent.change(screen.getByLabelText("Chia sẻ trải nghiệm"), { target: { value: "Vải đẹp" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi đánh giá" }));
    expect(await screen.findByRole("alert", { name: "Chưa gửi được đánh giá" })).toHaveTextContent(/đã đánh giá/);
    expect(screen.getByLabelText("Chia sẻ trải nghiệm")).toHaveValue("Vải đẹp");
  });
  it("submits one review, clears the draft after acknowledgement and reloads page one", async () => {
    mocks.state.user.currentUser = { userId: "1" };
    let done!: (value: never) => void;
    vi.mocked(addReview).mockImplementation(() => new Promise(resolve => { done = resolve; }));
    open();
    fireEvent.click(await screen.findByRole("radio", { name: "5" }));
    fireEvent.change(screen.getByLabelText("Chia sẻ trải nghiệm"), { target: { value: "Vải đẹp" } });
    const form = screen.getByRole("button", { name: "Gửi đánh giá" }).closest("form")!;
    fireEvent.submit(form); fireEvent.submit(form);
    expect(addReview).toHaveBeenCalledTimes(1);
    await act(async () => done({ data: { EC: 0, DT: { id: "91" } } } as never));
    expect(screen.getByLabelText("Chia sẻ trải nghiệm")).toHaveValue("");
    expect(getReviewsByProductId).toHaveBeenLastCalledWith("7", 1);
  });
  it("loads the owner's review, edits it and deletes it only after confirmation", async () => {
    mocks.state.user.currentUser = { userId: "1" };
    vi.mocked(getOwnReview).mockResolvedValueOnce({ id: "91", rating: 4, comment: "Bản gốc" }).mockResolvedValue({ id: "91", rating: 5, comment: "Đã sửa" });
    vi.mocked(updateOwnReview).mockResolvedValue({ data: { EC: 0 } } as never);
    vi.mocked(deleteOwnReview).mockResolvedValue({ data: { EC: 0 } } as never);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Sửa đánh giá của tôi" }));
    expect(screen.getByLabelText("Chia sẻ trải nghiệm")).toHaveValue("Bản gốc");
    fireEvent.click(screen.getByRole("radio", { name: "5" }));
    fireEvent.change(screen.getByLabelText("Chia sẻ trải nghiệm"), { target: { value: "Đã sửa" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi đánh giá" }));
    await waitFor(() => expect(updateOwnReview).toHaveBeenCalledWith("91", 5, "Đã sửa"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Lưu thay đổi đánh giá" })).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Xóa đánh giá của tôi" }));
    expect(deleteOwnReview).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Giữ đánh giá" }));
    expect(deleteOwnReview).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Xóa đánh giá của tôi" }));
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận xóa đánh giá" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Sửa đánh giá của tôi" })).not.toBeInTheDocument());
    expect(deleteOwnReview).toHaveBeenCalledWith("91");
  });
  it("retains page one when review page two fails, retries page two and uses the anonymous fallback", async () => {
    const review = { id: "1", user: null, rating: 4, reviewText: "Đánh giá còn giữ", createdAt: "2026-10-19" };
    vi.mocked(getReviewsByProductId).mockResolvedValueOnce({ data: { EC: 0, DT: [review], pagination: { page: 1, totalPages: 2 } } } as never)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ data: { EC: 0, DT: [{ ...review, id: "2", reviewText: "Trang hai" }], pagination: { page: 2, totalPages: 2 } } } as never);
    open();
    expect(await screen.findByText("Khách hàng HappyShop")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Xem thêm đánh giá" }));
    fireEvent.click(await screen.findByRole("button", { name: "Thử tải lại đánh giá" }));
    expect(await screen.findByText("Trang hai")).toBeVisible();
    expect(screen.getByText("Đánh giá còn giữ")).toBeVisible();
    expect(getReviewsByProductId).toHaveBeenLastCalledWith("7", 2);
  });
  it("keeps an editable draft after a failed review update", async () => {
    mocks.state.user.currentUser = { userId: "1" };
    vi.mocked(getOwnReview).mockResolvedValue({ id: "91", rating: 4, comment: "Gốc" });
    vi.mocked(updateOwnReview).mockRejectedValue(new Error("offline")); open();
    fireEvent.click(await screen.findByRole("button", { name: "Sửa đánh giá của tôi" }));
    fireEvent.change(screen.getByLabelText("Chia sẻ trải nghiệm"), { target: { value: "Đang sửa" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi đánh giá" }));
    expect(await screen.findByRole("alert", { name: "Chưa gửi được đánh giá" })).toBeVisible();
    expect(screen.getByLabelText("Chia sẻ trải nghiệm")).toHaveValue("Đang sửa");
    expect(screen.getByRole("button", { name: "Lưu thay đổi đánh giá" })).toBeEnabled();
  });
  it("does not let a pending own-review read restore a deleted review", async () => {
    mocks.state.user.currentUser = { userId: "1" };
    const original = { id: "91", rating: 4, comment: "Đã xóa" };
    let finish!: (row: typeof original) => void;
    vi.mocked(getOwnReview).mockResolvedValueOnce(original).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    vi.mocked(deleteOwnReview).mockResolvedValue({ data: { EC: 0 } } as never);
    open(); await screen.findByRole("button", { name: "Sửa đánh giá của tôi" });
    fireEvent.click(screen.getByRole("button", { name: "Tải đánh giá của bạn" }));
    fireEvent.click(screen.getByRole("button", { name: "Xóa đánh giá của tôi" }));
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận xóa đánh giá" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Sửa đánh giá của tôi" })).not.toBeInTheDocument());
    await act(async () => finish(original));
    expect(screen.queryByRole("button", { name: "Sửa đánh giá của tôi" })).not.toBeInTheDocument();
  });
  it("disables favorite mutation while its initial state is unknown", async () => {
    mocks.state.user.currentUser = { userId: "1" };
    let finish!: (response: never) => void;
    vi.mocked(getLikeStatusAPI).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    open(); const button = await screen.findByRole("button", { name: "Đang tải yêu thích" });
    expect(button).toBeDisabled(); fireEvent.click(button);
    expect(setLikeAPI).not.toHaveBeenCalled();
    await act(async () => finish({ data: { EC: 0, DT: true } } as never));
    expect(screen.getByRole("button", { name: "Bỏ khỏi yêu thích" })).toBeEnabled();
  });
  it("uses the acknowledged boolean instead of inverting local favorite state", async () => {
    mocks.state.user.currentUser = { userId: "1" };
    vi.mocked(setLikeAPI).mockResolvedValue({ data: { EC: 0, DT: false } } as never);
    open(); fireEvent.click(await screen.findByRole("button", { name: "Thêm vào yêu thích" }));
    await waitFor(() => expect(setLikeAPI).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Thêm vào yêu thích" })).toBeEnabled());
    expect(screen.queryByRole("button", { name: "Bỏ khỏi yêu thích" })).not.toBeInTheDocument();
  });
  it("ignores an old product's pending review page after navigation", async () => {
    let finish!: (response: never) => void;
    vi.mocked(shopProducts.read).mockImplementation(async (id) => ({ ...shirt, id }));
    vi.mocked(getReviewsByProductId).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    render(<MemoryRouter initialEntries={["/product/7"]}><Link to="/product/8">Đổi sản phẩm</Link><Routes><Route path="/product/:id" element={<ProductDetails />} /></Routes></MemoryRouter>);
    await screen.findByRole("heading", { name: "Áo linen", level: 1 });
    fireEvent.click(screen.getByRole("link", { name: "Đổi sản phẩm" }));
    await waitFor(() => expect(getReviewsByProductId).toHaveBeenCalledWith("8", 1));
    await act(async () => finish({ data: { EC: 0, DT: [{ id: "91", user: { username: "Khách cũ" }, rating: 5, reviewText: "Review sản phẩm cũ", createdAt: "2026-10-19" }], pagination: { page: 1, totalPages: 1 } } } as never));
    expect(screen.queryByText("Review sản phẩm cũ")).not.toBeInTheDocument();
  });
});

