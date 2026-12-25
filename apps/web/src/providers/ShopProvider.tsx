import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Button, FeedbackState } from "../components/ui";
import { managedStoreId, shopAddressIsValid, shopSlug } from "../config/shop";
import { getManagedShop, getShop } from "../services/shopService";
import { storeStudioEnabled } from "../services/storeStudio";

export interface Shop {
  name: string;
  /** Public address, known in the back office. */
  slug?: string;
  /** Unknown on the pages of happyshop. The server uses happyshop when no shop is named. */
  storeId?: string;
  isHappyshop: boolean;
  /** Address of the storefront, known in the back office once customers can visit it. */
  storefront?: string;
}

const happyshop: Shop = { name: "HappyShop", slug: "happyshop", isHappyshop: true };
/** The name of a draft is private, so the back office has no name before the sign-in. */
const unnamed: Shop = { name: "Quản trị cửa hàng", isHappyshop: false };
const ShopContext = createContext<Shop>(happyshop);
export const useShop = () => useContext(ShopContext);

/** The static page carries the title and description of happyshop. */
const setPageTitle = (title: string) => {
  document.title = title;
  document.querySelector('meta[name="description"]')?.setAttribute("content", title);
};
const PageTitle = ({ title }: { title: string }) => {
  useEffect(() => setPageTitle(title), [title]);
  return null;
};

type Loader = (signal: AbortSignal) => Promise<Shop | null>;
const visited: Loader = async (signal) => {
  const shop = await getShop(signal);
  return shop && { ...shop, isHappyshop: false };
};
const managed: Loader = async (signal) => {
  const { storeId, slug, name, open } = await getManagedShop(signal);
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
      action={<Button onClick={() => setShop("loading")}>Thử lại</Button>} /></>;
  }
  return <ShopContext.Provider value={shop}><PageTitle title={shop.name + suffix} />{children}</ShopContext.Provider>;
};

const MissingShop = () => <>
  <PageTitle title="Không tìm thấy cửa hàng" />
  <FeedbackState state="error" title="Không tìm thấy cửa hàng" message="Địa chỉ này chưa có cửa hàng nào đang mở. Hãy kiểm tra lại đường dẫn."
    action={storeStudioEnabled && managedStoreId !== null && <a href="/studio">Về danh sách cửa hàng</a>} />
</>;

export const ShopProvider = ({ children }: { children: ReactNode }) => {
  if (!shopAddressIsValid) return <MissingShop />;
  if (shopSlug !== null) return <LoadedShop load={visited}>{children}</LoadedShop>;
  if (managedStoreId === null) return <>{children}</>;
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
