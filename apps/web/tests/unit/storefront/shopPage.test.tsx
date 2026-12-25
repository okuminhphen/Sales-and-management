import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BlockPage from "../../../src/components/storefront/blocks/BlockPage";
import { getActiveBannerService } from "../../../src/services/bannerService";
import { getProductCategories } from "../../../src/services/productService";
import { shopProducts, type ShopFilters } from "../../../src/services/shopProductService";
import type { StorefrontBlock, StorefrontPage } from "../../../src/services/storefrontPage";

vi.mock("../../../src/services/shopProductService", async (original) => ({ ...await original<object>(),
  shopProducts: { list: vi.fn(), filters: vi.fn(), read: vi.fn() } }));
vi.mock("../../../src/services/productService", () => ({ getProductCategories: vi.fn() }));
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
    expect(within(group).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Áo5 sản phẩm", "/products?category=1"]]);
    unmount();
    show({ type: "categories", title: "Nhóm", style: "chips", categoryIds: ["4", "99", "1"] });
    expect((await screen.findAllByRole("link", { name: /sản phẩm/ })).map((link) => link.getAttribute("href"))).toEqual(["/products?category=4", "/products?category=1"]);
  });

  it("searches from the home page", () => {
    show({ type: "search", title: "Tìm món đồ" });
    const box = screen.getByRole("searchbox", { name: "Tìm món đồ" });
    fireEvent.change(box, { target: { value: "  áo linen " } });
    fireEvent.submit(box);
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
});
