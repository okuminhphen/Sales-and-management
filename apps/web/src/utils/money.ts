/** Reads 490000, 490.000 or 12,5 into what the server stores. Null when it is not a price. */
export const readMoney = (typed: string): string | null => {
  const text = typed.replace(/\s/g, "");
  const plain = /^\d{1,3}(?:\.\d{3})+(?:,\d{1,4})?$/.test(text) ? text.replaceAll(".", "") : text;
  return /^\d{1,15}(?:[.,]\d{1,4})?$/.test(plain) ? plain.replace(",", ".") : null;
};

/** The way a person writes a stored price: 490.000 or 12,5. `readMoney` reads it back. */
export const moneyText = (stored: string): string => {
  const [whole, part = ""] = stored.split(".");
  const decimals = part.replace(/0+$/, "");
  return whole.replace(/\B(?=(\d{3})+$)/g, ".") + (decimals && `,${decimals}`);
};
