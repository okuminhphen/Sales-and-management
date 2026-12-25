import type { ShopOption, ShopSku } from "../../services/shopProductService";

/** The value chosen for each option, for example `{ size: "m" }`. */
export type Picked = Record<string, string>;

export const fitting = (skus: readonly ShopSku[], picked: Picked): ShopSku[] =>
  skus.filter(({ choices }) => Object.entries(picked).every(([option, value]) => choices[option] === value));

/** What a value would lead to beside the other choices: something to buy, something sold out, or nothing the shop makes. */
export const valueState = (skus: readonly ShopSku[], picked: Picked, option: string, value: string): "ready" | "soldOut" | "none" => {
  const found = fitting(skus, { ...picked, [option]: value });
  return found.some(({ inStock }) => inStock) ? "ready" : found.length > 0 ? "soldOut" : "none";
};

/** An option with a single value is not a question. */
export const firstChoices = ({ options }: { options: readonly ShopOption[] }): Picked =>
  Object.fromEntries(options.filter(({ values }) => values.length === 1).map(({ code, values }) => [code, values[0].code]));
