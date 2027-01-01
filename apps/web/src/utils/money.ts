/** Reads 490000, 490.000 or 12,5 into what the server stores. Null when it is not a price. */
export const readMoney = (typed: string): string | null => {
  const text = typed.replace(/\s/g, "");
  const plain = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d{1,4})?$/.test(text) ? text.replaceAll(".", "") : text;
  if (!/^\d{1,15}(?:[.,]\d{1,4})?$/.test(plain)) return null;
  const [whole, part] = plain.replace(",", ".").split(".");
  const normalizedWhole = whole.replace(/^0+(?=\d)/, "");
  return part !== undefined ? `${normalizedWhole}.${part}` : normalizedWhole;
};

/** The way a person writes a stored price: 490.000 or 12,5. `readMoney` reads it back. */
export const moneyText = (stored: string): string => {
  const [whole, part = ""] = stored.split(".");
  const decimals = part.replace(/0+$/, "");
  return whole.replace(/\B(?=(\d{3})+$)/g, ".") + (decimals && `,${decimals}`);
};
