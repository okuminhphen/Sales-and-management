// Utility functions for managing cart in localStorage (for non-logged-in users)
import { shopKey } from "../config/shop";
import { parseV2EntityId } from "../services/database-v2.contract";
import { cartMoneyUnits } from "./cartMoney";
import { parseChoices, type Choice } from "./choices";

const CART_STORAGE_KEY = shopKey("guest_cart");

export type CartImage = string | { url: string };

export interface CartItem {
  id: string;
  productId: string;
  /** V2 checkout consumes this immutable catalog variant identifier. */
  productVariantId: string;
  quantity: number;
  price?: number | string;
  name?: string;
  images?: string | readonly CartImage[];
  choices?: readonly Choice[];
  catalogActive?: boolean;
  userId?: string;
}

export type NewCartItem = Omit<CartItem, "id"> & {
  id?: string;
};
const validQuantity = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647;
const validItem = (value: unknown): value is CartItem => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as CartItem;
  if (typeof item.id !== "string" || !item.id || !parseV2EntityId(item.productId) || !parseV2EntityId(item.productVariantId) || !validQuantity(item.quantity)) return false;
  if ((item.name !== undefined && typeof item.name !== "string") || (item.choices !== undefined && !parseChoices(item.choices))) return false;
  if (item.images !== undefined && typeof item.images !== "string" && (!Array.isArray(item.images) || !item.images.every(image => typeof image === "string" || (image && typeof image === "object" && typeof image.url === "string")))) return false;
  try { cartMoneyUnits(item.price ?? 0); } catch { return false; }
  return true;
};

/** Carts saved before products had choices of their own named only a size. */
const withChoices = ({ size, sizeName, sizeId: _sizeId, ...item }: CartItem & { size?: unknown; sizeName?: unknown; sizeId?: unknown }): CartItem => {
  const value = sizeName ?? size;
  return !item.choices && typeof value === "string" && value ? { ...item, choices: [{ code: "size", label: "Cỡ", value }] } : item;
};

/**
 * Get cart from localStorage
 */
export const getLocalStorageCart = (): CartItem[] => {
  try {
    const cartData = localStorage.getItem(CART_STORAGE_KEY);
    const parsed: unknown = cartData ? JSON.parse(cartData) : [];
    return Array.isArray(parsed) ? parsed.filter(validItem).map(withChoices) : [];
  } catch (error) {
    return [];
  }
};

/**
 * Save cart to localStorage
 */
export const saveLocalStorageCart = (cartItems: readonly CartItem[]): void => {
  if (!cartItems.every(validItem)) throw new TypeError("Dữ liệu giỏ hàng không hợp lệ.");
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
};

/**
 * Add item to localStorage cart
 */
export const addToLocalStorageCart = (item: NewCartItem): CartItem[] => {
  if (!validItem({ ...item, id: item.id ?? "new" })) throw new TypeError("Dữ liệu giỏ hàng không hợp lệ.");
  const cartItems = getLocalStorageCart();

  const existingIndex = cartItems.findIndex((cartItem) => cartItem.productVariantId === item.productVariantId);

  if (existingIndex !== -1) {
    // Update quantity if item exists
    const quantity = cartItems[existingIndex].quantity + item.quantity;
    if (!validQuantity(quantity)) throw new RangeError("Số lượng vượt giới hạn.");
    cartItems[existingIndex].quantity = quantity;
  } else {
    // Add new item
    cartItems.push({
      ...item,
      id: item.id ?? `local_${Date.now()}_${Math.random()}`,
    } as CartItem);
  }

  saveLocalStorageCart(cartItems);
  return cartItems;
};

/**
 * Update item quantity in localStorage cart
 */
export const updateLocalStorageCartItem = (
  itemId: string,
  quantity: number
): CartItem[] => {
  if (!validQuantity(quantity)) throw new TypeError("Số lượng không hợp lệ.");
  const cartItems = getLocalStorageCart();
  const itemIndex = cartItems.findIndex((item) => item.id === itemId);

  if (itemIndex !== -1) {
    if (quantity <= 0) {
      // Remove item if quantity is 0 or less
      cartItems.splice(itemIndex, 1);
    } else {
      cartItems[itemIndex].quantity = quantity;
    }
    saveLocalStorageCart(cartItems);
  }

  return cartItems;
};

/**
 * Remove item from localStorage cart
 */
export const removeFromLocalStorageCart = (itemId: string): CartItem[] => {
  const cartItems = getLocalStorageCart();
  const filteredItems = cartItems.filter((item) => item.id !== itemId);
  saveLocalStorageCart(filteredItems);
  return filteredItems;
};

/**
 * Clear localStorage cart
 */
export const clearLocalStorageCart = (): void => {
  localStorage.removeItem(CART_STORAGE_KEY);
};

/** Moves every item with `add`, which resolves once the server has it. What could not be moved stays, and the first failure is thrown. */
export const mergeLocalStorageCartWithServer = async (
  localCartItems: readonly CartItem[],
  add: (item: CartItem) => Promise<unknown>,
  onAcknowledged?: (item: CartItem) => void,
): Promise<void> => {
  let offSale: unknown;
  for (const item of localCartItems) {
    try { await add(item); }
    catch (error) {
      // A product that is no longer sold must not hold back the ones after it.
      if ((error as { response?: { status?: number } } | null)?.response?.status !== 404) throw error;
      offSale ??= error;
      continue;
    }
    // Persist each acknowledgement before sending the next item; failures retain the remainder.
    removeFromLocalStorageCart(item.id);
    if (getLocalStorageCart().some(value => value.id === item.id)) throw new Error("Cannot persist guest cart acknowledgement");
    onAcknowledged?.(item);
  }
  if (offSale) throw offSale;
};
