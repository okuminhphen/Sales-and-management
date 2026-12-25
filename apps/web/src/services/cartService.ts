import { customerApi as axios } from "../middlewares/axiosConfig";
import type { CartItem } from "../utils/localStorageCart";
import type { ApiEnvelope, EntityId } from "../types/http";
import { parseV2EntityId } from "./database-v2.contract";

/** `quantity` is what the customer wants to have, `from` what the customer was looking at, 0 for a product that is not in the cart. */
export interface CartLineInput { variantId: string; quantity: number; from: number }

const getCart = (userId: EntityId, page = 1) => {
  return axios.get<ApiEnvelope<CartItem[]>>(`/cart/read/${userId}`, {
    params: { page, limit: 100 },
  });
};
/** Safe to send again. The server refuses it with 409 when the cart no longer holds `from`. */
const setCartLine = ({ variantId, quantity, from }: CartLineInput) => {
  if (!parseV2EntityId(variantId) || !Number.isInteger(quantity) || quantity < 1) throw new TypeError("Invalid cart line");
  return axios.put<{ data: { quantity: number } }>(`/cart/items/${variantId}`, { quantity, from });
};
const deleteItemInCart = (cartItemId: EntityId) => {
  if (!parseV2EntityId(cartItemId)) throw new TypeError("Invalid cart entity ID");
  return axios.delete<ApiEnvelope<null>>(`/cart/delete/${cartItemId}`);
};
export { getCart, setCartLine, deleteItemInCart };
