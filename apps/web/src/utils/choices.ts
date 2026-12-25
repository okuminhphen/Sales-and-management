/** One thing a customer chose, for example Cỡ: M. A product with a single SKU has none. */
export type Choice = { code: string; label: string; value: string };

export const choiceText = (choices: readonly Choice[]): string => choices.map(({ label, value }) => `${label}: ${value}`).join(" · ");

/** How a list names one SKU: "Áo linen · Cỡ: M · Màu: Kem", or only the product when there is nothing to choose. */
export const skuName = (product: string, choices: readonly Choice[]): string => [product, choiceText(choices)].filter(Boolean).join(" · ");

/** The name of the SKU on one line of a stock request or a transfer. */
export const readSkuName = (row: Record<string, unknown>, variantId: string): string => {
  const { name } = (row.product ?? {}) as { name?: unknown };
  return skuName(typeof name === "string" && name ? name : `Biến thể #${variantId}`, parseChoices(row.choices) ?? []);
};

export const parseChoices = (value: unknown): Choice[] | null => {
  if (!Array.isArray(value)) return null;
  const choices = value.map((item: Partial<Choice> | null) => ({ code: item?.code, label: item?.label, value: item?.value }));
  return choices.every((choice): choice is Choice => Object.values(choice).every((text) => typeof text === "string" && text !== "")) ? choices : null;
};
