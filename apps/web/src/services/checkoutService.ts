import { isAxiosError } from "axios";

import { customerApi } from "../middlewares/axiosConfig";
import type { V2EntityId, V2Money } from "../types/database-v2";
import { parseV2EntityId, parseV2Money } from "./database-v2.contract";

export const paymentModes = ["cash_pickup", "vnpay", "none"] as const;
export type PaymentMode = typeof paymentModes[number];
export type CheckoutItem = { variantId: string; quantity: number };
export type QuoteLine = { variantId: V2EntityId; unitPrice: V2Money; quantity: number; lineTotal: V2Money };
export type PickupChoice = { id: V2EntityId; name: string; address: string; missing: V2EntityId[] };
export type CheckoutQuote = {
  /** Null until a pickup branch is chosen: only a quote for one branch can become an order. */
  quoteToken: string | null; expiresAt: string; items: QuoteLine[]; subtotalAmount: V2Money; discountAmount: V2Money; totalAmount: V2Money;
  paymentModes: PaymentMode[]; branches: PickupChoice[];
};
export type QuoteInput = { items: readonly CheckoutItem[]; voucherCode: string | null; branchId: string | null };
export type OrderInput = QuoteInput & { branchId: string; checkoutKey: string; quoteToken: string; recipientName: string; recipientPhone: string; paymentMode: PaymentMode };

const invalid = (): never => { throw new TypeError("Invalid checkout response"); };
const money = (value: unknown) => parseV2Money(value) ?? invalid();
const id = (value: unknown) => parseV2EntityId(value) ?? invalid();
const list = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value : invalid();
const mode = (value: unknown) => paymentModes.find((known) => known === value) ?? invalid();

export const readQuote = async (input: QuoteInput): Promise<CheckoutQuote> => {
  const { data } = (await customerApi.post<{ data?: Record<string, unknown> }>("/checkout/quotes", input)).data;
  if (!data || (data.quoteToken !== null && typeof data.quoteToken !== "string") || !Number.isFinite(Date.parse(String(data.expiresAt)))) return invalid();
  return {
    quoteToken: data.quoteToken as string | null, expiresAt: String(data.expiresAt),
    subtotalAmount: money(data.subtotalAmount), discountAmount: money(data.discountAmount), totalAmount: money(data.totalAmount),
    items: list(data.items).map((line) => ({ variantId: id(line.variantId), unitPrice: money(line.unitPrice), quantity: Number(line.quantity), lineTotal: money(line.lineTotal) })),
    paymentModes: (data.paymentModes as unknown[]).map(mode),
    branches: list(data.branches).map((branch) => ({ id: id(branch.id), name: String(branch.name), address: String(branch.address),
      missing: (branch.missing as unknown[]).map(id) })),
  };
};

export const placeOrder = async (input: OrderInput): Promise<{ id: V2EntityId; paymentMode: PaymentMode }> => {
  const { data } = (await customerApi.post<{ data?: Record<string, unknown> }>("/orders", input)).data;
  return { id: id(data?.id), paymentMode: mode(data?.paymentMode) };
};

/** `lines` are the positions of the goods in the request that a refusal is about. `reason` says why a voucher does not work. */
export type CheckoutProblem = { code?: string; lines: number[]; reason?: string };
export const checkoutProblem = (error: unknown): CheckoutProblem => {
  const problem = isAxiosError<{ error?: { code?: string; details?: { path: (string | number)[]; code: string }[] } }>(error) ? error.response?.data?.error : undefined;
  const details = problem?.details ?? [];
  return { code: problem?.code, reason: details[0]?.code, lines: details.filter(({ path }) => path[0] === "items").map(({ path }) => Number(path[1])) };
};
/** The server looks for an earlier order before it gives any of these answers, so after one of them no order was made. */
const refusals = new Set(["PRICE_CHANGED", "QUOTE_EXPIRED", "OUT_OF_STOCK", "BRANCH_UNAVAILABLE", "PRODUCT_UNAVAILABLE", "VOUCHER_NOT_ELIGIBLE",
  "PAYMENT_MODE_UNAVAILABLE", "TOO_MANY_OPEN_ORDERS", "STORE_CLOSED", "CHECKOUT_KEY_REUSED", "INVALID_INPUT", "CUSTOMER_PROFILE_REQUIRED"]);
export const isRefusal = ({ code }: CheckoutProblem): boolean => code !== undefined && refusals.has(code);
