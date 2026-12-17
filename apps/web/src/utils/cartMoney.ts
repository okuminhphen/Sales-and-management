/** Four-place decimal arithmetic, including totals larger than a single DECIMAL(19,4) unit price. */
export const cartMoneyUnits = (value: unknown): bigint => {
  const text = typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER ? value.toFixed(4) : value;
  if (typeof text !== "string" || !/^\d+(\.\d{1,4})?$/.test(text)) throw new TypeError("Invalid cart price");
  const [integer, fraction = ""] = text.split(".");
  return BigInt(integer) * 10000n + BigInt(fraction.padEnd(4, "0"));
};
export const cartMoneyText = (units: bigint): string => `${units / 10000n}.${(units % 10000n).toString().padStart(4, "0")}`;
export const cartLineTotal = (price: unknown, quantity: number): string => cartMoneyText(cartMoneyUnits(price ?? 0) * BigInt(quantity));
export const cartTotal = (items: readonly { price?: unknown; quantity: number }[]): string => cartMoneyText(items.reduce((sum, item) => sum + cartMoneyUnits(item.price ?? 0) * BigInt(item.quantity), 0n));
export const formatCartMoney = (value: unknown): string | null => {
  try {
    const [integer, fraction] = cartMoneyText(cartMoneyUnits(value)).split(".");
    const decimal = fraction.replace(/0+$/, "");
    return `${integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${decimal ? `,${decimal}` : ""}`;
  } catch { return null; }
};
