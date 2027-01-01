import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { Button, FeedbackState } from "../components/ui";
import { managedStoreId, previewStoreId, shopAddressIsValid, shopSlug } from "../config/shop";
import { getManagedShop, getPreviewShop, getShop } from "../services/shopService";
import { getProductCategories } from "../services/productService";
import { replaceGoods, shopProducts } from "../services/shopProductService";
import { storeStudioEnabled } from "../services/storeStudio";
import { isStorefrontPage, type StorefrontPage } from "../services/storefrontPage";

export interface Shop {
  name: string;
  /** Public address, known in the back office. */
  slug?: string;
  /** Unknown on the pages of happyshop. The server uses happyshop when no shop is named. */
  storeId?: string;
  isHappyshop: boolean;
  /** How the shop arranged its pages. Happyshop has none until its owner publishes one. */
  page?: StorefrontPage;
  /** Address of the storefront, known in the back office once customers can visit it. */
  storefront?: string;
  /** The shop no longer sells. Its customers may still sign in and read their orders. */
  closed?: true;
  /** Only its owner sees this page, and nothing can be bought on it. */
  preview?: true;
  /** The shop has no goods on sale, so the preview shows examples. They exist in this browser only. */
  samples?: true;
}

const happyshop: Shop = { name: "HappyShop", slug: "happyshop", isHappyshop: true };
/** The name of a draft is private, so the back office has no name before the sign-in. */
const unnamed: Shop = { name: "Quản trị cửa hàng", isHappyshop: false };
const ShopContext = createContext<Shop>(happyshop);
export const useShop = () => useContext(ShopContext);

/** The static shell stays neutral until we know which shop is being visited. */
const setPageTitle = (title: string, description = title) => {
  document.title = title;
  document.querySelector('meta[name="description"]')?.setAttribute("content", description);
};
const PageTitle = ({ title, description }: { title: string; description?: string }) => {
  // Before the browser paints, so the tab never shows the name of the page before.
  useLayoutEffect(() => setPageTitle(title, description), [title, description]);
  return null;
};

/** The colours and letters of the shop, on the whole document because dialogs and messages open outside the page. */
const PageStyle = ({ page: { palette, fontPair } }: { page: StorefrontPage }) => {
  useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    Object.assign(dataset, { palette, fontPair });
    return () => { delete dataset.palette; delete dataset.fontPair; };
  }, [palette, fontPair]);
  return null;
};

type Loader = (signal: AbortSignal) => Promise<Shop | null>;
const visited: Loader = async (signal) => {
  const shop = await getShop(signal);
  if (!shop) return null;
  const { storeId, name, page } = shop;
  return { storeId, name, isHappyshop: false, ...(page ? { page } : { closed: true }) };
};
const managed: Loader = async (signal) => {
  const found = await getManagedShop(signal);
  if (!found) return null;
  const { storeId, slug, name, open } = found;
  return { storeId, slug, name, isHappyshop: false, ...(open && { storefront: `/s/${slug}` }) };
};

/** Shows the pages of a shop only after the server has said which shop it is. */
const LoadedShop = ({ load, suffix = "", children }: { load: Loader; suffix?: string; children: ReactNode }) => {
  const [shop, setShop] = useState<Shop | "loading" | "missing" | "failed">("loading");

  useEffect(() => {
    if (shop !== "loading") return;
    const controller = new AbortController();
    load(controller.signal).then(
      (found) => { if (!controller.signal.aborted) setShop(found ?? "missing"); },
      () => { if (!controller.signal.aborted) setShop("failed"); },
    );
    return () => controller.abort();
  }, [shop, load]);

  if (shop === "missing") return <MissingShop />;
  if (shop === "loading") {
    return <><PageTitle title="Cửa hàng" /><FeedbackState state="loading" title="Đang mở cửa hàng" message="Vui lòng đợi trong giây lát." /></>;
  }
  if (shop === "failed") {
    return <><PageTitle title="Cửa hàng" /><FeedbackState state="error" title="Chưa mở được cửa hàng" message="Vui lòng kiểm tra kết nối và thử lại."
      action={<><Button onClick={() => setShop("loading")}>Thử lại</Button>{storeStudioEnabled && (managedStoreId !== null || previewStoreId !== null) && <> <a href="/studio">Về danh sách cửa hàng</a></>}</>} /></>;
  }
  return <ShopContext.Provider value={shop}><PageTitle title={shop.name + suffix} description={shop.name} />{shop.page && <PageStyle page={shop.page} />}{children}</ShopContext.Provider>;
};

const MissingShop = () => <>
  <PageTitle title="Không tìm thấy cửa hàng" />
  <FeedbackState state="error" title="Không tìm thấy cửa hàng" message="Địa chỉ này chưa có cửa hàng nào đang mở. Hãy kiểm tra lại đường dẫn."
    action={storeStudioEnabled && (managedStoreId !== null || previewStoreId !== null) && <a href="/studio">Về danh sách cửa hàng</a>} />
</>;

const previewed: Loader = async (signal) => {
  replaceGoods(null);
  const [preview, goods] = await Promise.all([
    getPreviewShop(new URLSearchParams(window.location.search).get("revision"), signal),
    shopProducts.list({ limit: 1 }, signal).catch((error: unknown) => ({ error })),
  ]);
  if (!preview) return null;
  if ("error" in goods) throw goods.error;
  const { name, page, industryCode } = preview;
  const shop: Shop = { name, page, isHappyshop: false, preview: true };
  if (goods.totalItems > 0) return shop;
  const [groups, { sampleGoods }] = await Promise.all([getProductCategories(signal), import("../pages/StoreStudio/samples/sampleGoods")]);
  signal.throwIfAborted();
  replaceGoods(sampleGoods(industryCode, groups));
  return { ...shop, samples: true };
};

/** Shows what the studio around this frame is editing. Nobody else may send a page here. */
const EditedPage = ({ children }: { children: ReactNode }) => {
  const shop = useShop();
  const [page, setPage] = useState(shop.page);
  useEffect(() => {
    const studio = window.parent;
    if (studio === window) return;
    const receive = ({ origin, source, data }: MessageEvent<{ type?: unknown; page?: unknown } | null>) => {
      if (origin === window.location.origin && source === studio && data?.type === "preview:page" && isStorefrontPage(data.page)) setPage(data.page);
    };
    window.addEventListener("message", receive);
    studio.postMessage({ type: "preview:ready" }, window.location.origin);
    return () => window.removeEventListener("message", receive);
  }, []);
  return <ShopContext.Provider value={{ ...shop, page }}>{page && <PageStyle page={page} />}{children}</ShopContext.Provider>;
};

export const ShopProvider = ({ children }: { children: ReactNode }) => {
  if (!shopAddressIsValid) return <MissingShop />;
  if (shopSlug !== null) return <LoadedShop load={visited}>{children}</LoadedShop>;
  if (previewStoreId !== null) return <LoadedShop load={previewed} suffix=" · Xem thử"><EditedPage>{children}</EditedPage></LoadedShop>;
  if (managedStoreId === null) return <><PageTitle title={happyshop.name} description="HappyShop – Xem sản phẩm thời trang, đặt hàng trực tuyến và nhận tại cửa hàng." />{children}</>;
  return <ShopContext.Provider value={unnamed}><PageTitle title={unnamed.name} />{children}</ShopContext.Provider>;
};

const ManagedShop = ({ children }: { children: ReactNode }) => {
  // Signing out leaves this part of the page, and the name of the shop goes with it.
  useEffect(() => () => setPageTitle(unnamed.name), []);
  return <LoadedShop load={managed} suffix=" · Quản trị">{children}</LoadedShop>;
};

/** Names the shop of the back office. Only a signed-in page may use it. */
export const ManagedShopProvider = ({ children }: { children: ReactNode }) =>
  managedStoreId === null ? <>{children}</> : <ManagedShop>{children}</ManagedShop>;
