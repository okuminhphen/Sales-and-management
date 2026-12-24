import { shopKey } from "../config/shop";
import { addItemToCart } from "./cartService";
import { readCompleteCart } from "./cartRead";
import type { NewCartItem } from "../utils/localStorageCart";

let queue: Promise<unknown> = Promise.resolve();
/** A whole-cart snapshot is only safe when mutations and reads share the same queue. */
export function runCartOperation<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.catch(() => undefined);
  return result;
}
export function cartSessionGuard() {
  const token = sessionStorage.getItem(shopKey("token"));
  return () => { if (sessionStorage.getItem(shopKey("token")) !== token) throw new Error("Phiên đăng nhập đã thay đổi. Hãy tải lại giỏ hàng."); };
}
export async function addCartWithReconciliation(customerId: string, item: NewCartItem, assertOwner: () => void) {
  const key = `cart-add:${customerId}:${item.productVariantId}`;
  const saved = sessionStorage.getItem(key);
  const rows = await readCompleteCart(customerId); assertOwner();
  const current = rows.find(row => row.productVariantId === item.productVariantId);
  if (saved) {
    const intent = JSON.parse(saved) as { target: number; acknowledged: boolean };
    if (!Number.isSafeInteger(intent.target) || intent.target < 1 || intent.target > 2_147_483_647 || typeof intent.acknowledged !== "boolean") throw new Error("Dữ liệu đối soát giỏ hàng không hợp lệ.");
    if (intent.acknowledged || (current?.quantity ?? 0) >= intent.target) {
      sessionStorage.removeItem(key);
      return rows;
    }
    throw new Error("Lần thêm trước chưa rõ kết quả. Chưa gửi thêm để tránh cộng trùng. Hãy tải lại giỏ và kiểm tra trước khi thử lại.");
  }
  const target = (current?.quantity ?? 0) + item.quantity;
  if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || !Number.isSafeInteger(target) || target > 2_147_483_647) throw new Error("Số lượng không hợp lệ.");
  // Persist before the increment: navigation/reload must not forget an uncertain write.
  sessionStorage.setItem(key, JSON.stringify({ target, acknowledged: false }));
  try {
    const response = await addItemToCart({ id: item.productId, sizeId: item.sizeId ?? "", quantity: item.quantity });
    assertOwner();
    if (Number(response.data.EC) !== 0) { sessionStorage.removeItem(key); throw new Error("Máy chủ từ chối thêm giỏ hàng."); }
    sessionStorage.setItem(key, JSON.stringify({ target, acknowledged: true }));
  } catch (error) {
    assertOwner();
    const status = (error as { response?: { status?: number } })?.response?.status;
    if (status && status >= 400 && status < 500) sessionStorage.removeItem(key);
    else if (sessionStorage.getItem(key)) throw new Error("Lần thêm trước chưa xác nhận được kết quả. Hãy kiểm tra giỏ trước khi thử lại; hệ thống sẽ đối soát để tránh cộng trùng.");
    throw error;
  }
  try {
    const refreshed = await readCompleteCart(customerId); assertOwner();
    sessionStorage.removeItem(key);
    return refreshed;
  } catch {
    throw new Error("Đã thêm sản phẩm nhưng chưa tải lại được giỏ. Hãy tải lại hoặc thử lại để đối soát; hệ thống không cộng thêm lần nữa.");
  }
}
