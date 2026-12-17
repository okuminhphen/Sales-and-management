import { customerApi as axios } from "../middlewares/axiosConfig";
import type { CartItem } from "../utils/localStorageCart";
import type { ApiEnvelope, EntityId } from "../types/http";
import { parseV2EntityId } from "./database-v2.contract";

export interface UpdateCartItemInput {
  cartProductSizeId: string;
  quantity: number;
}

export interface AddCartItemInput {
  id: string;
  sizeId: string;
  quantity: number;
}

const getCart = (userId: EntityId, page = 1) => {
  return axios.get<ApiEnvelope<CartItem[]>>(`/cart/read/${userId}`, {
    params: { page, limit: 100 },
  });
};
const addItemToCart = (cartItem: AddCartItemInput) => {
  if (!parseV2EntityId(cartItem.id) || !parseV2EntityId(cartItem.sizeId)) {
    throw new TypeError("Invalid cart entity ID");
  }
  return axios.post<ApiEnvelope<null>>("/cart/add", cartItem);
};
const updateItemInCart = (cartItem: UpdateCartItemInput) => {
  if (!parseV2EntityId(cartItem.cartProductSizeId) || !Number.isInteger(cartItem.quantity) || cartItem.quantity < 1) {
    throw new TypeError("Invalid cart update");
  }
  return axios.put<ApiEnvelope<null>>("/cart/update", cartItem);
};
const deleteItemInCart = (cartProductSizeId: EntityId) => {
  if (!parseV2EntityId(cartProductSizeId)) throw new TypeError("Invalid cart entity ID");
  return axios.delete<ApiEnvelope<null>>(`/cart/delete/${cartProductSizeId}`);
};
export { getCart, addItemToCart, updateItemInCart, deleteItemInCart };
