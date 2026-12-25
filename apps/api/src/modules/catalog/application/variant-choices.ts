import type { Field } from "./product-profiles.js";

/** One choice of a SKU in the words of its product: { code: "size", label: "Cỡ", value: "M" }. The only SKU of a product has none. */
export type VariantChoice = Readonly<{ code: string; label: string; value: string }>;

/** One line for lists, carts and orders: "M / Kem". */
export const choiceLabel = (choices: readonly VariantChoice[]): string => choices.map(({ value }) => value).join(" / ");

export type OptionValue = Readonly<{ code: string; label: string; numericValue: number | null }>;

/** How a declared value is stored: a code to compare by and a label to read. "Đen" and "đen" are one value, 38.5 reads "38,5 EU". */
export const optionValue = (field: Field, value: string | number): OptionValue => typeof value === "number"
    ? { code: String(value), numericValue: value,
        label: `${value.toLocaleString("vi-VN", { useGrouping: false })}${field.type === "number" ? ` ${field.unit}` : ""}` }
    : { code: value.toLowerCase(), numericValue: null, label: value };
