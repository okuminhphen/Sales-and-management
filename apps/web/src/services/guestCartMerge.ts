import { shopKey } from "../config/shop";
import { addItemToCart, updateItemInCart } from "./cartService";
import { readCompleteCart } from "./cartRead";
import { getLocalStorageCart, mergeLocalStorageCartWithServer } from "../utils/localStorageCart";

/** Never repeat an uncertain increment. Reconcile its recorded target through a fresh server read first. */
export async function mergeGuestCart(customerId: string): Promise<void> {
  const ownerToken = sessionStorage.getItem(shopKey("token"));
  const assertOwner = () => {
    if (sessionStorage.getItem(shopKey("token")) !== ownerToken) throw new Error("Phiên đăng nhập đã đổi. Giỏ khách được giữ lại để kiểm tra.");
  };
  const guest = getLocalStorageCart();
  await mergeLocalStorageCartWithServer(guest, async input => {
    const item = guest.find(value => value.productId === input.id && value.sizeId === input.sizeId);
    if (!item) throw new Error("Guest item unavailable");
    const key = `guest-merge:${customerId}:${item.id}`;
    const items = await readCompleteCart(customerId);
    assertOwner();
    const current = items.find(value => value.productVariantId === item.productVariantId);
    const saved = sessionStorage.getItem(key);
    const intent = saved ? JSON.parse(saved) as { target: number; attempted: boolean } : {
      target: (current?.quantity ?? 0) + item.quantity, attempted: false,
    };
    if (!Number.isSafeInteger(intent.target) || intent.target < 1 || intent.target > 2_147_483_647) throw new Error("Invalid merge quantity");
    if ((current?.quantity ?? 0) >= intent.target) {
      return { data: { EC: 0 } };
    }
    if (intent.attempted) throw new Error("Giỏ khách chưa rõ kết quả gộp. Hãy kiểm tra giỏ máy chủ trước khi thử lại; hệ thống không tự cộng trùng.");
    sessionStorage.setItem(key, JSON.stringify({ ...intent, attempted: true }));
    try {
      const mutation = current ? await updateItemInCart({ cartProductSizeId: current.id, quantity: intent.target })
        : await addItemToCart({ ...input, quantity: intent.target });
      assertOwner();
      return mutation;
    } catch (failure) {
      assertOwner();
      // These cart API statuses reject the write. Timeouts and server failures
      // cannot prove whether it committed, so their durable target stays intact.
      const response = (failure as { response?: { status?: number; data?: { EC?: unknown } } })?.response;
      if (response && [400, 403, 404, 409, 422].includes(response.status ?? 0)
          && [1, 3].includes(Number(response.data?.EC))) sessionStorage.removeItem(key);
      throw failure;
    }
  }, item => sessionStorage.removeItem(`guest-merge:${customerId}:${item.id}`));
}
