import { shopKey } from "../config/shop";
import { parseV2EntityId } from "../services/database-v2.contract";
import { paymentModes, type OrderInput } from "../services/checkoutService";

/** An order that was sent, without the person it is for: a shared computer keeps no name or phone number. */
export type CheckoutDraft = Omit<OrderInput, "recipientName" | "recipientPhone" | "checkoutKey">;
/** Without an order ID the answer got lost, and only the same request again can tell whether there is an order. */
export type CheckoutRecovery = { checkoutKey: string; paymentKey: string; createdAt: number } & ({ orderId: string; draft?: undefined } | { orderId: null; draft: CheckoutDraft });
const storageKey = (customerId: string) => shopKey(`checkout-recovery:${customerId}`);
const REQUEST_KEY = /^[A-Za-z0-9._:-]{1,120}$/;

const isDraft = (draft: CheckoutDraft | undefined): boolean => !!draft && !!parseV2EntityId(draft.branchId) && typeof draft.quoteToken === "string"
  && paymentModes.includes(draft.paymentMode) && (draft.voucherCode === null || typeof draft.voucherCode === "string")
  && Array.isArray(draft.items) && draft.items.length > 0 && draft.items.every((item) => parseV2EntityId(item.variantId) && Number.isSafeInteger(item.quantity) && item.quantity > 0);

export const readCheckoutRecovery = (customerId: string | undefined): CheckoutRecovery | null => {
  if (!customerId) return null;
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey(customerId)) || "null") as CheckoutRecovery | null;
    if (!value || !REQUEST_KEY.test(value.checkoutKey) || !REQUEST_KEY.test(value.paymentKey) || !Number.isFinite(value.createdAt)) return null;
    return (value.orderId === null ? isDraft(value.draft) : parseV2EntityId(value.orderId)) ? value : null;
  } catch { return null; }
};
export const saveCheckoutRecovery = (customerId: string, value: CheckoutRecovery) => {
  sessionStorage.setItem(storageKey(customerId), JSON.stringify(value));
};
export const clearCheckoutRecovery = (customerId: string) => sessionStorage.removeItem(storageKey(customerId));
