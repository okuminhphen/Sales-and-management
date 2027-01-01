import { sameLogin } from "../config/session";
import { shopKey } from "../config/shop";
import { setCartLine } from "./cartService";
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
  return () => { if (!sameLogin(sessionStorage.getItem(shopKey("token")), token)) throw new Error("Phiên đăng nhập đã thay đổi. Hãy tải lại giỏ hàng."); };
}
export const responseStatus = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status;

type ProgressStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Adds to the cart on the server. What the cart should hold is saved under `key` before it is sent, so trying again
 * after a lost answer, even on a reloaded page, never adds twice. The caller removes the key once it has used the result.
 */
export async function addToServerCart(
  customerId: string,
  item: Pick<NewCartItem, "productVariantId" | "quantity">,
  key: string,
  assertOwner: () => void,
  progress: ProgressStorage = sessionStorage,
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    const rows = await readCompleteCart(customerId); assertOwner();
    const from = rows.find(row => row.productVariantId === item.productVariantId)?.quantity ?? 0;
    const sent = Number(progress.getItem(key));
    if (sent > 0 && from >= sent) return;
    const quantity = from + item.quantity;
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || quantity > 2_147_483_647) throw new Error("Số lượng không hợp lệ.");
    progress.setItem(key, String(quantity));
    try { await setCartLine({ variantId: item.productVariantId, quantity, from }); assertOwner(); return; }
    catch (error) {
      assertOwner();
      const status = responseStatus(error);
      // The server refused, so nothing was written. Any other failure leaves the answer unknown and the key in place.
      if (status && status >= 400 && status < 500 && status !== 408) progress.removeItem(key);
      if (status !== 409 || attempt === 3) throw error;
    }
  }
}

/** After a full read the customer can see the acknowledged quantities. The next click is a new addition. */
export function reconcileCartAdds(customerId: string, rows: readonly { productVariantId: string; quantity: number }[]) {
  for (const row of rows) {
    const key = shopKey(`cart-add:${customerId}:${row.productVariantId}`);
    const target = Number(sessionStorage.getItem(key));
    if (target > 0 && row.quantity >= target) sessionStorage.removeItem(key);
  }
}

export async function addToCustomerCart(customerId: string, item: NewCartItem, assertOwner: () => void) {
  const key = shopKey(`cart-add:${customerId}:${item.productVariantId}`);
  try { await addToServerCart(customerId, item, key, assertOwner); }
  catch (error) {
    assertOwner();
    if (responseStatus(error) === 404) throw new Error("Sản phẩm này hiện không bán.");
    if (sessionStorage.getItem(key)) throw new Error("Chưa nhận được xác nhận từ máy chủ. Hãy thêm lại, hệ thống không cộng hai lần.");
    throw new Error("Chưa thêm được vào giỏ. Vui lòng thử lại.");
  }
  try {
    const rows = await readCompleteCart(customerId); assertOwner();
    sessionStorage.removeItem(key);
    return rows;
  } catch (error) {
    assertOwner();
    throw new Error("Đã thêm sản phẩm nhưng chưa tải lại được giỏ. Hãy tải lại trang hoặc thêm lại, hệ thống không cộng hai lần.");
  }
}
