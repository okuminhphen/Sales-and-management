import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BlockPage from "../../../src/components/storefront/blocks/BlockPage";
import { getActiveBannerService } from "../../../src/services/bannerService";
import { getPickupBranches } from "../../../src/services/branchService";
import { getProductCategories } from "../../../src/services/productService";
import { shopProducts, type ShopFilters, type ShopProduct } from "../../../src/services/shopProductService";
import type { StorefrontBlock, StorefrontPage } from "../../../src/services/storefrontPage";

vi.mock("../../../src/services/shopProductService", async (original) => ({ ...await original<object>(),
  shopProducts: { list: vi.fn(), filters: vi.fn(), read: vi.fn() } }));
vi.mock("../../../src/services/productService", () => ({ getProductCategories: vi.fn() }));
vi.mock("../../../src/services/branchService", () => ({ getPickupBranches: vi.fn() }));
vi.mock("../../../src/services/bannerService", () => ({ getActiveBannerService: vi.fn() }));

const row = (id: string, name: string) => ({ id, name, slug: name, productKind: null, categoryId: "1", image: { url: `/${id}.jpg` },
  minPrice: "100000.0000", maxPrice: "100000.0000", inStock: true, specs: [] });
const found = (...items: ReturnType<typeof row>[]) => ({ page: 1, limit: 8, totalItems: items.length, items });
const filters: ShopFilters = { categories: [{ id: "1", count: 3 }, { id: "4", count: 2 }], minPrice: "1.0000", maxPrice: "2.0000", filters: [
  { code: "size", label: "Cỡ", how: "match", values: [{ code: "m", label: "M" }, { code: "l", label: "L" }] },
  { code: "widthCm", label: "Rộng", how: "atMost", unit: "cm", min: 40, max: 220 }] };
const page = (...home: StorefrontBlock[]): StorefrontPage => ({ schemaVersion: 2, palette: "rose", fontPair: "clean", home,
  listing: { layout: "portrait", facets: [] }, detail: { layout: "galleryFirst" } });

const Address = () => { const { pathname, search } = useLocation(); return <output aria-label="address">{pathname + decodeURIComponent(search)}</output>; };
const show = (...home: StorefrontBlock[]) => render(<MemoryRouter><BlockPage page={page(...home)} shopName="Mây" /><Address /></MemoryRouter>);
const address = () => screen.getByLabelText("address").textContent;
const banner = (...items: object[]) => vi.mocked(getActiveBannerService).mockResolvedValue({ data: { EC: 0, DT: items } } as never);

beforeEach(() => {
  vi.resetAllMocks();
  banner();
  vi.mocked(shopProducts.list).mockResolvedValue(found(row("5", "Áo linen")));
  vi.mocked(shopProducts.filters).mockResolvedValue(filters);
  vi.mocked(getProductCategories).mockResolvedValue([{ id: "1", name: "Áo", parentId: null }, { id: "2", name: "Quần", parentId: null }, { id: "4", name: "Sơ mi", parentId: "1" }]);
});

describe("the home page of a shop", () => {
  it("shows the blocks in order, with the title of the hero as the title of the page", async () => {
    show({ type: "story", title: "Về Mây", text: "Xưởng nhỏ.\n\nMay theo đơn." }, { type: "hero", style: "plain", title: "Linen mỗi ngày", text: "Mát" },
      { type: "products", title: "Hàng mới về", source: "newest", limit: 8 });
    expect(await screen.findByRole("link", { name: "Xem Áo linen" })).toHaveAttribute("href", "/product/5");
    expect(screen.getAllByRole("heading").filter(({ tagName }) => tagName !== "H3").map((heading) => [heading.tagName, heading.textContent]))
      .toEqual([["H2", "Về Mây"], ["H1", "Linen mỗi ngày"], ["H2", "Hàng mới về"]]);
    expect(screen.getByText("Xưởng nhỏ.").tagName).toBe("P");
    expect(screen.getByText("May theo đơn.").tagName).toBe("P");
    // A hero without a button of its own still leads somewhere.
    expect(screen.getByRole("link", { name: "Xem sản phẩm" })).toHaveAttribute("href", "/products");
  });

  it("uses the name of the shop as the title when there is no hero, and skips a block it does not know", async () => {
    show({ type: "search", title: "Tìm món đồ" }, { type: "video", title: "Phim" } as never);
    expect(screen.getByRole("heading", { level: 1, name: "Mây" })).toBeVisible();
    expect(screen.queryByText("Phim")).toBeNull();
  });

  it.each([
    [{ to: "products" }, "/products"], [{ to: "category", categoryId: "12" }, "/products?category=12"], [{ to: "product", productId: "5" }, "/product/5"],
  ])("leads from the hero to %o", (target, href) => {
    show({ type: "hero", style: "plain", title: "Linen", action: { label: "Xem ngay", ...target } as never });
    expect(screen.getByRole("link", { name: "Xem ngay" })).toHaveAttribute("href", href);
  });

  it("takes the picture of a photo hero from the banner, then from the newest product, then goes without", async () => {
    const hero: StorefrontBlock = { type: "hero", style: "photo", title: "Linen" };
    banner({ image: "https://cdn.test/may.jpg", name: "Mùa hè", url: "/products?search=linen" });
    const first = show(hero);
    expect(await screen.findByRole("img", { name: "Mùa hè" })).toHaveAttribute("src", "https://cdn.test/may.jpg");
    expect(shopProducts.list).not.toHaveBeenCalled();
    first.unmount();

    banner();
    const second = show(hero);
    const picture = await screen.findByRole("img", { name: "Áo linen" });
    expect(picture).toHaveAttribute("src", "/5.jpg");
    fireEvent.error(picture);
    expect(screen.queryByRole("img")).toBeNull();
    second.unmount();

    vi.mocked(getActiveBannerService).mockRejectedValue(new Error("offline"));
    vi.mocked(shopProducts.list).mockRejectedValue(new Error("offline"));
    show(hero);
    await waitFor(() => expect(shopProducts.list).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("heading", { level: 1, name: "Linen" })).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    [{ source: "newest", limit: 8 }, { limit: "8" }, "/products"], [{ source: "available", limit: 4 }, { limit: "4", inStock: "true" }, "/products?inStock=true"],
    [{ source: "category", categoryId: "12", limit: 4 }, { limit: "4", categoryId: "12" }, "/products?category=12"],
  ])("asks for the goods of %o", async (source, question, all) => {
    show({ type: "products", title: "Hàng", ...source } as never);
    await screen.findByRole("link", { name: "Xem Áo linen" });
    expect(Object.fromEntries(vi.mocked(shopProducts.list).mock.calls[0]![0] as URLSearchParams)).toEqual(question);
    expect(screen.getByRole("link", { name: "Xem tất cả: Hàng" })).toHaveAttribute("href", all);
  });

  it("asks for goods picked by hand by name", async () => {
    show({ type: "products", title: "Chọn riêng", source: "picked", productIds: ["9", "5"] });
    await screen.findByRole("link", { name: "Xem Áo linen" });
    expect((vi.mocked(shopProducts.list).mock.calls[0]![0] as URLSearchParams).getAll("id")).toEqual(["9", "5"]);
  });

  it("hides a block without goods and keeps the others", async () => {
    vi.mocked(shopProducts.list).mockImplementation(async (params) => (params as URLSearchParams).has("categoryId") ? found() : found(row("5", "Áo linen")));
    show({ type: "products", title: "Giày", source: "category", categoryId: "3", limit: 4 }, { type: "products", title: "Mới", source: "newest", limit: 4 });
    expect(await screen.findByRole("link", { name: "Xem Áo linen" })).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Giày" })).toBeNull());
  });

  it("offers a retry inside the block that failed, and only there", async () => {
    vi.mocked(shopProducts.list).mockRejectedValueOnce(new Error("offline"));
    show({ type: "products", title: "Mới", source: "newest", limit: 4 }, { type: "categories", title: "Nhóm", style: "tiles" });
    expect(await screen.findByRole("link", { name: /Áo/ })).toBeVisible();
    fireEvent.click(await screen.findByRole("button", { name: "Tải lại: Mới" }));
    expect(await screen.findByRole("link", { name: "Xem Áo linen" })).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offers the groups that have goods, counting the groups below them, or the chosen ones in their order", async () => {
    const { unmount } = show({ type: "categories", title: "Nhóm", style: "tiles" });
    const group = await screen.findByRole("region", { name: "Nhóm" });
    // Trousers have nothing on sale. Shirts are inside tops.
    expect(within(group).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Áo 5 sản phẩm", "/products?category=1"]]);
    unmount();
    show({ type: "categories", title: "Nhóm", style: "chips", categoryIds: ["4", "99", "1"] });
    expect((await screen.findAllByRole("link", { name: /sản phẩm/ })).map((link) => link.getAttribute("href"))).toEqual(["/products?category=4", "/products?category=1"]);
  });

  it("searches from the home page", () => {
    show({ type: "search", title: "Tìm món đồ" });
    const box = screen.getByRole("searchbox", { name: "Tìm món đồ" });
    fireEvent.change(box, { target: { value: "  áo linen " } });
    fireEvent.submit(box.closest("form")!);
    expect(address()).toBe("/products?search=áo+linen");
  });

  it("finds by a value that is on sale", async () => {
    show({ type: "finder", title: "Tìm món vừa với bạn", field: "size" });
    fireEvent.click(await screen.findByRole("link", { name: "Cỡ M" }));
    expect(address()).toBe("/products?size=m");
  });

  it("finds by the room there is, and explains a value that is not a number", async () => {
    show({ type: "finder", title: "Nhà bạn còn bao nhiêu chỗ?", field: "widthCm" });
    const box = await screen.findByRole("textbox", { name: "Rộng tối đa (cm)" });
    for (const wrong of ["", "rộng"]) {
      fireEvent.change(box, { target: { value: wrong } });
      fireEvent.click(screen.getByRole("button", { name: "Tìm" }));
      expect(box).toHaveAccessibleDescription("Nhập một số, ví dụ 220.");
      expect(address()).toBe("/");
    }
    fireEvent.change(box, { target: { value: "180,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Tìm" }));
    expect(address()).toBe("/products?widthCm=180.5");
  });

  it("leaves out a finder nothing on sale answers to", async () => {
    show({ type: "finder", title: "Theo hãng", field: "brand" });
    await waitFor(() => expect(shopProducts.filters).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.queryByRole("heading", { name: "Theo hãng" })).toBeNull();
  });

  it("finds inside the group a general shop chose", async () => {
    show({ type: "finder", title: "Chọn cỡ áo", field: "size", categoryId: "4" });
    fireEvent.click(await screen.findByRole("link", { name: "Cỡ M" }));
    expect(shopProducts.filters).toHaveBeenCalledWith("4", expect.anything());
    expect(address()).toBe("/products?category=4&size=m");
  });

  it("shows where goods can be collected, and nothing when there is no such place", async () => {
    const places = vi.mocked(getPickupBranches);
    places.mockResolvedValue([{ id: "1", name: "Nếp Quận 1", address: "12 Lê Lợi", type: "branch" }, { id: "2", name: "Nếp Thủ Đức", address: "", type: "branch" }]);
    const view = show({ type: "pickup", title: "Ghé nhận hàng" });
    const items = await screen.findAllByRole("listitem");
    expect(items.map(({ textContent }) => textContent)).toEqual(["Nếp Quận 112 Lê Lợi", "Nếp Thủ Đức"]);
    view.unmount();

    places.mockResolvedValue([]);
    show({ type: "pickup", title: "Ghé nhận hàng" });
    await waitFor(() => expect(places).toHaveBeenCalledTimes(2));
    await act(async () => undefined);
    expect(screen.queryByRole("heading", { name: "Ghé nhận hàng" })).toBeNull();
  });
});

describe("comparing two products", () => {
  const spec = (code: string, label: string, value: string) => ({ code, label, value });
  const phone = (id: string, name: string, change: Partial<ShopProduct>): ShopProduct => ({ id, name, slug: name, description: null,
    category: { id: "1", name: "Điện thoại", slug: "dt" }, kind: { code: "phone", label: "Điện thoại", comparable: true, selfTransport: false },
    minPrice: "9000000.0000", maxPrice: "9000000.0000", images: [], specs: [], sizeGuide: null, options: [],
    variants: [{ id: `${id}1`, choices: {}, price: "9000000.0000", inStock: true }], ...change });
  const phones: Record<string, ShopProduct> = {
    "5": phone("5", "Nova A", { specs: [spec("brand", "Thương hiệu", "Nova"), spec("warrantyMonths", "Bảo hành", "0 tháng")], maxPrice: "10500000.0000",
      options: [{ code: "storageGb", label: "Dung lượng", values: [{ code: "128", label: "128 GB" }, { code: "256", label: "256 GB" }] }] }),
    "6": phone("6", "Nova B", { specs: [spec("brand", "Thương hiệu", "Nova"), spec("ramGb", "RAM", "8 GB")], variants: [{ id: "61", choices: {}, price: "9000000.0000", inStock: false }] }),
    "7": phone("7", "Nova C", { specs: [spec("ramGb", "RAM", "12 GB")] }),
  };
  const block: StorefrontBlock = { type: "compare", title: "Đặt hai máy cạnh nhau", productKind: "phone" };
  const line = (name: string) => within(screen.getByRole("row", { name: new RegExp(`^${name}`) })).getAllByRole("cell").map(({ textContent }) => textContent);
  beforeEach(() => {
    vi.mocked(shopProducts.list).mockResolvedValue(found(...Object.values(phones).map(({ id, name }) => row(id, name))));
    vi.mocked(shopProducts.read).mockImplementation(async (id) => phones[id]);
  });

  it("puts everything known about both side by side, and says what nobody declared", async () => {
    show(block);
    const table = await screen.findByRole("table", { name: "Đặt hai máy cạnh nhau" });
    await waitFor(() => expect(line("Giá")).toEqual(["Từ 9.000.000 ₫", "9.000.000 ₫"]));
    expect(shopProducts.list).toHaveBeenCalledWith({ productKind: "phone", sort: "name_asc", limit: 100 }, expect.anything());
    expect(within(table).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Nova A", "/product/5"], ["Nova B", "/product/6"]]);
    expect(line("Tình trạng")).toEqual(["Còn hàng", "Hết hàng"]);
    expect(line("Dung lượng")).toEqual(["128 GB, 256 GB", "Chưa công bố"]);
    // A warranty of 0 months is something the shop said. Silence is not.
    expect(line("Bảo hành")).toEqual(["0 tháng", "Chưa công bố"]);
    expect(line("RAM")).toEqual(["Chưa công bố", "8 GB"]);
  });

  it("changes one side and never puts a product next to itself", async () => {
    show(block);
    const second = await screen.findByRole("combobox", { name: "Sản phẩm thứ hai" });
    expect(within(second).getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["Nova B", "Nova C"]);
    fireEvent.change(second, { target: { value: "7" } });
    await waitFor(() => expect(line("RAM")).toEqual(["Chưa công bố", "12 GB"]));
    expect(within(screen.getByRole("combobox", { name: "Sản phẩm thứ nhất" })).getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["Nova A", "Nova B"]);
  });

  it("keeps the other side when one product cannot be read", async () => {
    vi.mocked(shopProducts.read).mockImplementation(async (id) => { if (id === "6") throw new Error("gone"); return phones[id]; });
    show(block);
    const again = await screen.findByRole("button", { name: "Tải lại: Nova B" });
    expect(line("Thương hiệu")).toEqual(["Nova", "–"]);
    vi.mocked(shopProducts.read).mockImplementation(async (id) => phones[id]);
    fireEvent.click(again);
    await waitFor(() => expect(line("Thương hiệu")).toEqual(["Nova", "Nova"]));
  });

  it("is left out until there are two products of that kind", async () => {
    vi.mocked(shopProducts.list).mockResolvedValue(found(row("5", "Nova A")));
    show(block);
    await waitFor(() => expect(shopProducts.list).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.queryByRole("heading", { name: block.title })).toBeNull();
  });
});
