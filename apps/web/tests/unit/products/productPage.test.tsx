import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import Products from "../../../src/components/ManageProducts/Products";
import { getAllBranches } from "../../../src/services/branchService";
import { getProductCategories } from "../../../src/services/productService";
import { storeProducts, type KindForm, type StoreProduct } from "../../../src/services/storeProductService";
import store from "../../../src/store/store";
import { loginAdmin, logoutAdmin } from "../../../src/store/slices/adminSlice";
import type { AdminSession } from "../../../src/types/auth";

vi.mock("../../../src/services/storeProductService", async (original) => ({
  ...await original<object>(),
  storeProducts: { schema: vi.fn(), list: vi.fn(), read: vi.fn(), save: vi.fn(), replaceImages: vi.fn(), changeStock: vi.fn() },
}));
vi.mock("../../../src/services/productService", () => ({ getProductCategories: vi.fn() }));
vi.mock("../../../src/services/branchService", () => ({ getAllBranches: vi.fn() }));

const apparel: KindForm = {
  code: "apparel", label: "Quần áo", needsAxis: false,
  required: [{ code: "material", label: "Chất liệu", type: "choice", choices: { cotton: "Cotton", linen: "Linen" } }],
  optional: [{ code: "sizeGuide", label: "Bảng số đo", type: "sizeGuide" }],
  axes: [{ code: "size", label: "Cỡ", type: "text", max: 20 }, { code: "color", label: "Màu", type: "text", max: 40 }],
};
const bag: KindForm = { ...apparel, code: "bag", label: "Túi", optional: [], axes: [apparel.axes[1]] };
const phone: KindForm = {
  code: "phone", label: "Điện thoại", needsAxis: false, required: [{ code: "brand", label: "Thương hiệu", type: "text", max: 60 }], optional: [],
  axes: [{ code: "storageGb", label: "Dung lượng", type: "number", unit: "GB", min: 1, max: 65_536, step: 1 }],
};
const saved: StoreProduct = {
  id: "7", version: "3", name: "Áo linen", slug: "ao-linen", description: null, categoryId: "12", status: "active", productKind: "apparel",
  basePrice: "490000.0000", attributes: { material: "linen" }, images: [], optionsLocked: false,
  options: [{ axis: "size", label: "Cỡ", values: ["M"] }],
  variants: [{ id: "71", sku: "AO-M", priceOverride: null, choices: { size: "M" }, stock: [{ branchId: "5", onHand: 4, reserved: 1, available: 3 }] }],
  retired: [],
};
const refusal = (status: number, code: string, details?: object[]) => new AxiosError("Refused", "ERR_BAD_REQUEST", undefined, undefined,
  { status, data: { error: { code, details } }, statusText: "", headers: {}, config: { headers: new AxiosHeaders() } });
const lost = () => new AxiosError("Network Error", "ERR_NETWORK");

const open = (query = "") => render(<Provider store={store}><MemoryRouter initialEntries={[`/admin?tab=products${query}`]}><Products /></MemoryRouter></Provider>);
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
/** The fields of the category are here, so the form can be saved. */
const ready = () => screen.findByRole("group", { name: "M" });
const addChoice = (axis: string, value: string) => {
  const input = screen.getByLabelText(`Thêm ${axis}`);
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: "Enter" });
};
const chooseKind = async (code: string) => {
  await screen.findByRole("option", { name: "Quần áo" });
  type(/^Loại hàng/, code);
};
const lastSave = () => vi.mocked(storeProducts.save).mock.lastCall!;

beforeEach(() => {
  vi.resetAllMocks();
  act(() => { store.dispatch(loginAdmin.pending("1", { username: "", password: "" }));
    store.dispatch(loginAdmin.fulfilled({ token: "t", accountId: "31", role: "STORE_OWNER" } as unknown as AdminSession, "1", { username: "", password: "" })); });
  vi.mocked(getProductCategories).mockResolvedValue([{ id: "12", name: "Áo", parentId: null }, { id: "13", name: "Điện thoại", parentId: null }]);
  vi.mocked(storeProducts.schema).mockImplementation(async (categoryId) => ({ profile: categoryId, maxVariants: 100, kinds: categoryId === "13" ? [phone] : [apparel, bag] }));
  vi.mocked(storeProducts.read).mockResolvedValue(saved);
  vi.mocked(storeProducts.save).mockResolvedValue(saved);
  vi.mocked(storeProducts.list).mockResolvedValue({ page: 1, limit: 20, totalItems: 45, items: [{
    id: "7", name: "Áo linen", status: "active", productKind: "apparel", categoryName: "Áo", image: null, minPrice: "490000.0000", maxPrice: "520000.0000", variantCount: 2, available: 0 }] });
  vi.mocked(getAllBranches).mockResolvedValue({ data: { DT: [{ id: "5", code: "CN1", name: "Quận 1" }] } } as never);
});
afterEach(() => { cleanup(); act(() => { store.dispatch(logoutAdmin()); }); sessionStorage.clear(); });

it("asks what the kind of product needs and sends the SKUs its choices make", async () => {
  open();
  fireEvent.click(await screen.findByRole("button", { name: "Thêm sản phẩm" }));
  fireEvent.change(await screen.findByLabelText(/^Danh mục/), { target: { value: "12" } });
  await chooseKind("apparel");
  type(/^Tên sản phẩm/, "Áo linen"); type(/^Giá bán/, "490.000"); type(/^Chất liệu/, "linen");
  addChoice("Cỡ", "M"); addChoice("Cỡ", "L"); addChoice("Màu", "Kem");
  const large = screen.getByRole("group", { name: "L · Kem" });
  fireEvent.change(within(large).getByLabelText("Giá riêng"), { target: { value: "520000" } });
  press("Đăng bán");
  expect(await screen.findByText("Đã lưu sản phẩm.")).toBeVisible();
  expect(lastSave()).toEqual([expect.objectContaining({
    name: "Áo linen", status: "active", categoryId: "12", productKind: "apparel", basePrice: "490000", attributes: { material: "linen" },
    options: [{ axis: "size", values: ["M", "L"] }, { axis: "color", values: ["Kem"] }],
    variants: [{ sku: "AO-LINEN-M-KEM", choices: { size: "M", color: "Kem" } }, { sku: "AO-LINEN-L-KEM", choices: { size: "L", color: "Kem" }, priceOverride: "520000" }],
  }), undefined]);
  // The next save changes the product that now exists, from the version the server gave it.
  type(/^Tên sản phẩm/, "Áo linen dài tay");
  press("Lưu thay đổi");
  await waitFor(() => expect(storeProducts.save).toHaveBeenCalledTimes(2));
  expect(lastSave()).toEqual([expect.objectContaining({ name: "Áo linen dài tay", version: "3", status: "active" }), "7"]);
  expect(storeProducts.read).not.toHaveBeenCalled();
});

it("says which fields are missing before it asks the server, and saves a draft without them", async () => {
  open("&product=new");
  await screen.findByLabelText(/^Danh mục/);
  press("Lưu nháp");
  expect(await screen.findByText("Chọn danh mục của sản phẩm.")).toBeVisible();
  // The focus moves in an effect, just after the message is drawn.
  await waitFor(() => expect(screen.getByLabelText(/^Danh mục/)).toHaveFocus());
  expect(storeProducts.save).not.toHaveBeenCalled();
  type(/^Danh mục/, "12");
  await chooseKind("apparel");
  type(/^Tên sản phẩm/, "Áo");
  press("Lưu nháp");
  await waitFor(() => expect(lastSave()[0]).toMatchObject({ name: "Áo", status: "draft", variants: [{ sku: "AO", choices: {} }] }));
});

it("shows a problem of the server at its field and keeps what was typed", async () => {
  vi.mocked(storeProducts.save).mockRejectedValue(refusal(409, "SKU_TAKEN", [{ path: ["variants", 0, "sku"], code: "sku_taken" }]));
  open("&product=7");
  await ready();
  type(/^Tên sản phẩm/, "Áo mới");
  press("Lưu thay đổi");
  const row = screen.getByRole("group", { name: "M" });
  expect(await within(row).findByText("Mã này đã dùng cho sản phẩm khác.")).toBeVisible();
  await waitFor(() => expect(within(row).getByLabelText("Mã SKU")).toHaveFocus());
  expect(screen.getByLabelText(/^Tên sản phẩm/)).toHaveValue("Áo mới");
});

it("lets the person choose when to take the version someone else saved", async () => {
  vi.mocked(storeProducts.save).mockRejectedValue(refusal(409, "VERSION_CONFLICT"));
  open("&product=7");
  await ready();
  type(/^Tên sản phẩm/, "Áo của tôi");
  press("Lưu thay đổi");
  expect(await screen.findByText(/đã được sửa ở nơi khác/)).toBeVisible();
  expect(screen.getByLabelText(/^Tên sản phẩm/)).toHaveValue("Áo của tôi");
  vi.mocked(storeProducts.read).mockResolvedValue({ ...saved, version: "4", name: "Áo của người khác" });
  press("Bỏ thay đổi và tải bản mới nhất");
  expect(await screen.findByDisplayValue("Áo của người khác")).toBeVisible();
});

it("brings back what was typed when the form was left, based on the version it was typed for", async () => {
  const { unmount } = open("&product=7");
  await ready();
  type(/^Tên sản phẩm/, "Áo đang sửa");
  unmount();
  vi.mocked(storeProducts.read).mockResolvedValue({ ...saved, version: "4" });
  const again = open("&product=7");
  await ready();
  expect(screen.getByLabelText(/^Tên sản phẩm/)).toHaveValue("Áo đang sửa");
  expect(screen.getByText("Đã mở lại nội dung bạn chưa lưu.")).toBeVisible();
  press("Lưu thay đổi");
  await waitFor(() => expect(lastSave()[0]).toMatchObject({ name: "Áo đang sửa", version: "3" }));
  await screen.findByText("Đã lưu sản phẩm.");
  again.unmount();
  open("&product=7");
  expect(await screen.findByDisplayValue("Áo linen")).toBeVisible();
  expect(screen.queryByText("Đã mở lại nội dung bạn chưa lưu.")).toBeNull();
});

it("sends only the pictures again when the product itself was saved", async () => {
  vi.mocked(storeProducts.replaceImages).mockRejectedValueOnce(lost());
  open("&product=7");
  await ready();
  const picture = new File(["x"], "ao.png", { type: "image/png" });
  fireEvent.change(screen.getByLabelText(/^Chọn ảnh/), { target: { files: [picture] } });
  press("Lưu thay đổi");
  expect(await screen.findByText(/Sản phẩm đã lưu nhưng ảnh chưa tải lên được/)).toBeVisible();
  press("Tải ảnh lại");
  await waitFor(() => expect(storeProducts.replaceImages).toHaveBeenCalledTimes(2));
  expect(storeProducts.replaceImages).toHaveBeenLastCalledWith("7", [picture]);
  expect(storeProducts.save).toHaveBeenCalledTimes(1);
});

it("refuses a picture the server would refuse", async () => {
  open("&product=7");
  await ready();
  fireEvent.change(screen.getByLabelText(/^Chọn ảnh/), { target: { files: [new File(["x"], "a.gif", { type: "image/gif" })] } });
  expect(await screen.findByText("Chỉ nhận ảnh JPG, PNG hoặc WebP, mỗi ảnh tối đa 5 MB.")).toBeVisible();
});

it("keeps the set of choices of a product that has stock", async () => {
  vi.mocked(storeProducts.read).mockResolvedValue({ ...saved, optionsLocked: true });
  open("&product=7");
  await screen.findByLabelText("Thêm Cỡ");
  expect(screen.queryByLabelText("Thêm Màu")).toBeNull();
  expect(screen.getByText(/đã có tồn hoặc đơn/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Bỏ Cỡ M" })).toBeNull();
  addChoice("Cỡ", "XL");
  expect(screen.getByRole("group", { name: "XL" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Bỏ Cỡ XL" })).toBeVisible();
});

it("asks again for the kind when the category has other kinds", async () => {
  open("&product=7");
  await ready();
  await chooseKind("apparel");
  type(/^Danh mục/, "13");
  // The only kind there is needs no question.
  expect(await screen.findByLabelText(/^Thương hiệu/)).toBeVisible();
  expect(screen.queryByLabelText(/^Chất liệu/)).toBeNull();
});

it("counts stock once when the answer was lost", async () => {
  vi.mocked(storeProducts.changeStock).mockRejectedValueOnce(lost()).mockResolvedValue({ balanceAfter: 9 });
  open("&product=7");
  const row = await screen.findByRole("group", { name: "M" });
  expect(within(row).getByText("Có thể bán 3")).toBeVisible();
  fireEvent.click(within(row).getByRole("button", { name: "Sửa tồn M" }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByRole("option", { name: "CN1 · Quận 1" });
  fireEvent.change(within(dialog).getByLabelText(/^Số lượng/), { target: { value: "5" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Ghi nhận" }));
  expect(await within(dialog).findByText(/chỉ được tính một lần/)).toBeVisible();
  vi.mocked(storeProducts.read).mockResolvedValue({ ...saved, optionsLocked: true, variants: [{ ...saved.variants[0], stock: [{ branchId: "5", onHand: 9, reserved: 1, available: 8 }] }] });
  fireEvent.click(within(dialog).getByRole("button", { name: "Ghi nhận" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const [first, second] = vi.mocked(storeProducts.changeStock).mock.calls;
  expect(first[0]).toEqual({ branchId: "5", variantId: "71", quantityDelta: 5, reason: "Nhập hàng" });
  expect(second).toEqual(first);
  expect(await within(row).findByText("Có thể bán 8")).toBeVisible();
});

it("takes stock away as a negative change under a new key", async () => {
  vi.mocked(storeProducts.changeStock).mockRejectedValueOnce(refusal(409, "INSUFFICIENT_STOCK")).mockResolvedValue({ balanceAfter: 2 });
  open("&product=7");
  fireEvent.click(await screen.findByRole("button", { name: "Sửa tồn M" }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByRole("option", { name: "CN1 · Quận 1" });
  fireEvent.click(within(dialog).getByLabelText("Giảm bớt"));
  const quantity = within(dialog).getByLabelText(/^Số lượng/);
  fireEvent.change(quantity, { target: { value: "9" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Ghi nhận" }));
  expect(await within(dialog).findByText("Số giảm lớn hơn số có thể bán.")).toBeVisible();
  fireEvent.change(quantity, { target: { value: "2" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Ghi nhận" }));
  await waitFor(() => expect(storeProducts.changeStock).toHaveBeenCalledTimes(2));
  const [first, second] = vi.mocked(storeProducts.changeStock).mock.calls;
  expect(second[0]).toMatchObject({ quantityDelta: -2, reason: "Kiểm kê" });
  expect(second[1]).not.toBe(first[1]);
});

it("searches, filters and turns pages on the server", async () => {
  open();
  expect(await screen.findByRole("link", { name: "Áo linen" })).toHaveAttribute("href", "/admin?tab=products&product=7");
  expect(screen.getByText("490.000 – 520.000 ₫")).toBeVisible();
  expect(screen.getByText("Hết hàng")).toBeVisible();
  press("Trang sau");
  await waitFor(() => expect(storeProducts.list).toHaveBeenLastCalledWith({ page: 2 }, expect.anything()));
  type("Trạng thái", "draft");
  await waitFor(() => expect(storeProducts.list).toHaveBeenLastCalledWith({ page: 1, status: "draft" }, expect.anything()));
  type("Tìm kiếm", "ao-m");
  await waitFor(() => expect(storeProducts.list).toHaveBeenLastCalledWith({ page: 1, status: "draft", q: "ao-m" }, expect.anything()));
});

it("waits for the fields of the category before it can save", async () => {
  vi.mocked(storeProducts.schema).mockRejectedValueOnce(lost());
  open("&product=7");
  expect(await screen.findByText(/Không kết nối được máy chủ/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Lưu thay đổi" })).toBeDisabled();
  press("Thử lại");
  await ready();
  expect(screen.getByRole("button", { name: "Lưu thay đổi" })).toBeEnabled();
});

it("says so when the product is not in this shop", async () => {
  vi.mocked(storeProducts.read).mockRejectedValue(refusal(404, "PRODUCT_NOT_FOUND"));
  open("&product=99");
  expect(await screen.findByText("Không tìm thấy sản phẩm này trong cửa hàng.")).toBeVisible();
  press("Về danh sách sản phẩm");
  expect(await screen.findByRole("link", { name: "Áo linen" })).toBeVisible();
});
