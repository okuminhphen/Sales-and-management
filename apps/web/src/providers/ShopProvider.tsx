import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Button, FeedbackState } from "../components/ui";
import { shopSlug, shopSlugIsValid } from "../config/shop";
import { getShop } from "../services/shopService";

export interface Shop {
  name: string;
  /** Unknown on the pages of happyshop. The server uses happyshop when no shop is named. */
  storeId?: string;
  isHappyshop: boolean;
}

const happyshop: Shop = { name: "HappyShop", isHappyshop: true };
const ShopContext = createContext<Shop>(happyshop);
export const useShop = () => useContext(ShopContext);

/** Shows the pages of a shop only after the server has said that the shop is open. */
export const ShopProvider = ({ children }: { children: ReactNode }) => {
  const [shop, setShop] = useState<Shop | "loading" | "missing" | "failed">(
    shopSlug === null ? happyshop : shopSlugIsValid ? "loading" : "missing",
  );

  useEffect(() => {
    if (shop !== "loading") return;
    const controller = new AbortController();
    getShop(controller.signal).then(
      (found) => { if (!controller.signal.aborted) setShop(found ? { ...found, isHappyshop: false } : "missing"); },
      () => { if (!controller.signal.aborted) setShop("failed"); },
    );
    return () => controller.abort();
  }, [shop]);

  // The static page carries the title and description of happyshop.
  const title = typeof shop === "object" ? shop.name : shop === "missing" ? "Không tìm thấy cửa hàng" : "Cửa hàng";
  useEffect(() => {
    if (shopSlug === null) return;
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", title);
  }, [title]);

  if (shop === "loading") return <FeedbackState state="loading" title="Đang mở cửa hàng" message="Vui lòng đợi trong giây lát." />;
  if (shop === "missing") {
    return <FeedbackState state="error" title="Không tìm thấy cửa hàng" message="Địa chỉ này chưa có cửa hàng nào đang mở. Hãy kiểm tra lại đường dẫn." />;
  }
  if (shop === "failed") {
    return <FeedbackState state="error" title="Chưa mở được cửa hàng" message="Vui lòng kiểm tra kết nối và thử lại."
      action={<Button onClick={() => setShop("loading")}>Thử lại</Button>} />;
  }
  return <ShopContext.Provider value={shop}>{children}</ShopContext.Provider>;
};
