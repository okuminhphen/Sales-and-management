import { parseV2EntityId } from "../services/database-v2.contract";

export type CheckoutDraft = { branchId: string; voucherCode: string | null; items: { variantId: string; quantity: number }[] };
export type CheckoutRecovery = { intent: string; checkoutKey: string; paymentKey: string; orderId: string | null; createdAt: number; draft?: CheckoutDraft };
const storageKey = (customerId: string) => `checkout-recovery:${customerId}`;
const REQUEST_KEY = /^[A-Za-z0-9._:-]{1,120}$/;
export const readCheckoutRecovery = (customerId: string | undefined): CheckoutRecovery | null => {
  if (!customerId) return null;
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey(customerId)) || "null") as CheckoutRecovery | null;
    if (!value || typeof value.intent !== "string" || !REQUEST_KEY.test(value.checkoutKey) || !REQUEST_KEY.test(value.paymentKey)
        || (value.orderId !== null && !parseV2EntityId(value.orderId)) || !Number.isFinite(value.createdAt)) return null;
    if (value.draft && (!parseV2EntityId(value.draft.branchId) || !Array.isArray(value.draft.items) || value.draft.items.length < 1 || value.draft.items.length > 100
      || value.draft.items.some(item => !parseV2EntityId(item.variantId) || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 2_147_483_647)
      || (value.draft.voucherCode !== null && (typeof value.draft.voucherCode !== "string" || value.draft.voucherCode.length > 50)))) return null;
    // Do not silently discard old uncertain intents: only explicit server resolution can release them.
    return value;
  } catch { return null; }
};
export const saveCheckoutRecovery = (customerId: string, value: CheckoutRecovery) => {
  sessionStorage.setItem(storageKey(customerId), JSON.stringify(value));
};
export const clearCheckoutRecovery = (customerId: string) => sessionStorage.removeItem(storageKey(customerId));
/** Non-secret comparison key only; backend still validates the full checkout payload hash. No recipient PII is stored. */
export const checkoutFingerprint = (value: unknown): string => {
  let hash = 14695981039346656037n;
  for (const char of JSON.stringify(value)) hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0)!)) * 1099511628211n);
  return hash.toString(16);
};
