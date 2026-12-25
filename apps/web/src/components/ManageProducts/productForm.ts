import type { FormField, KindForm, ProblemDetail, ProductChoice, ProductStatus, ProductWrite, StoreProduct } from "../../services/storeProductService";

/** Everything the form holds is text as it was typed. It becomes numbers only on the way out. */
export type SkuInput = { sku?: string; price: string; offered: boolean };
export type SizeRow = Record<string, string>;
export type ProductForm = {
  name: string; description: string; categoryId: string; kind: string; price: string;
  attributes: Record<string, string>; sizeGuide: SizeRow[]; axes: Record<string, string[]>;
  /** What was typed for one combination of choices. A combination without an entry is on sale with a suggested code. */
  skus: Record<string, SkuInput>;
};
export type SkuRow = { key: string; label: string; sku: string; price: string; offered: boolean; choices: Record<string, string> };
/** The place on the screen a message belongs to, for example `attributes.material` or `sku:<key>`. */
export type Problems = Record<string, string>;

export const emptyForm: ProductForm = { name: "", description: "", categoryId: "", kind: "", price: "", attributes: {}, sizeGuide: [], axes: {}, skus: {} };
export const sizeGuideMeasures = { chestCm: "Ngực", waistCm: "Eo", hipCm: "Mông", lengthCm: "Dài", footLengthCm: "Dài chân" };

const priceHint = "Nhập giá bằng số, ví dụ 490.000.";
const tidy = (value: string) => value.normalize("NFC").trim().replace(/\s+/g, " ");
const typedNumber = (value: number | string) => String(value).replace(".", ",");
const readNumber = (typed: string): number | null => {
  const text = typed.trim().replace(",", ".");
  return /^\d{1,9}(?:\.\d{1,4})?$/.test(text) ? Number(text) : null;
};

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

/** The same combination has the same key whatever the order of its choices and the case of its letters. */
export const keyOf = (choices: Record<string, ProductChoice>): string => JSON.stringify(Object.entries(choices)
  .map(([axis, value]) => [axis, String(value).toLowerCase()]).sort(([a], [b]) => a < b ? -1 : 1));
export const choiceText = (field: FormField, value: string): string =>
  field.type === "number" ? `${typedNumber(value)} ${field.unit}` : field.type === "choice" ? field.choices[value] ?? value : value;
const codePart = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[đĐ]/g, "D").toUpperCase()
  .replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");

type Combination = Record<string, string>;
const usedAxes = (form: ProductForm, kind: KindForm) => kind.axes.filter(({ code }) => (form.axes[code] ?? []).length > 0);
const combinationsOf = (form: ProductForm, axes: readonly { code: string }[]): Combination[] => axes.reduce<Combination[]>(
  (rows, { code }) => rows.flatMap((row) => form.axes[code].map((value) => ({ ...row, [code]: value }))), [{}]);

/** Every SKU the chosen values make, in the order of the choices. */
export const skuRows = (form: ProductForm, kind: KindForm): SkuRow[] => {
  const axes = usedAxes(form, kind);
  const name = codePart(form.name).slice(0, 40).replace(/-$/, "");
  return combinationsOf(form, axes).map((choices) => {
    const key = keyOf(choices);
    const typed = form.skus[key];
    const values = axes.map(({ code }) => choices[code]);
    return {
      key, choices, label: axes.map((axis) => choiceText(axis, choices[axis.code])).join(" · "), price: typed?.price ?? "", offered: typed?.offered ?? true,
      sku: typed?.sku ?? ([name, ...values.map(codePart)].filter(Boolean).join("-").slice(0, 100) || "SKU"),
    };
  });
};

/** The form after its category offers these kinds. A field both kinds ask for keeps its text if the new kind accepts it. */
export const withKinds = (form: ProductForm, kinds: readonly KindForm[]): ProductForm => {
  const code = kinds.some((kind) => kind.code === form.kind) ? form.kind : kinds.length === 1 ? kinds[0].code : "";
  return code === form.kind ? form : withKind(form, kinds.find((kind) => kind.code === code));
};
export const withKind = (form: ProductForm, kind: KindForm | undefined): ProductForm => {
  const refused = [...(kind?.required ?? []), ...(kind?.optional ?? [])].filter((field) => field.type === "choice" && !(form.attributes[field.code] in field.choices));
  return { ...form, kind: kind?.code ?? "", attributes: Object.fromEntries(Object.entries(form.attributes).filter(([code]) => !refused.some((field) => field.code === code))) };
};

/** The form with one more value of a choice, or what is wrong with that value. */
export const addValue = (form: ProductForm, kind: KindForm, axis: FormField, typed: string, maxVariants: number): ProductForm | string => {
  let value = tidy(typed);
  if (!value) return "Nhập một giá trị.";
  if (axis.type === "number") {
    const number = readNumber(value);
    if (number === null) return `Nhập một số, ví dụ ${typedNumber(axis.min)}.`;
    if (number < axis.min || number > axis.max) return `Nhập từ ${typedNumber(axis.min)} đến ${typedNumber(axis.max)} ${axis.unit}.`;
    value = String(number);
  } else if (axis.type === "text" && value.length > axis.max) return `Nhập tối đa ${axis.max} ký tự.`;
  const values = form.axes[axis.code] ?? [];
  const same = values.find((one) => one.toLowerCase() === value.toLowerCase());
  if (same !== undefined) return `Đã có ${choiceText(axis, same)}.`;
  const next = { ...form, axes: { ...form.axes, [axis.code]: [...values, value] } };
  const count = usedAxes(next, kind).reduce((total, { code }) => total * next.axes[code].length, 1);
  return count > maxVariants ? `Một sản phẩm có tối đa ${maxVariants} phân loại.` : next;
};

type Written = { body: ProductWrite; problems: Problems; skuKeys: string[] };

/** What to send, which SKU each line of it is, and what cannot be read as a number yet. */
export const writeOf = (form: ProductForm, kind: KindForm, status: ProductStatus, version?: string): Written => {
  const problems: Problems = {};
  const money = (typed: string, place: string): string | undefined => {
    if (!typed.trim()) return undefined;
    const value = readMoney(typed);
    if (value === null) problems[place] = priceHint;
    return value ?? undefined;
  };
  const number = (typed: string, place: string): number | undefined => {
    const value = readNumber(typed);
    if (value === null) problems[place] = "Nhập một số.";
    return value ?? undefined;
  };

  const attributes: Record<string, unknown> = {};
  for (const field of [...kind.required, ...kind.optional]) {
    const place = `attributes.${field.code}`;
    if (field.type === "sizeGuide") {
      const rows = form.sizeGuide.filter((row) => Object.values(row).some((value) => value.trim())).map((row) => ({
        size: tidy(row.size ?? ""),
        ...Object.fromEntries(Object.keys(sizeGuideMeasures).filter((code) => row[code]?.trim()).map((code) => [code, number(row[code], place)])),
      }));
      if (rows.length > 0) attributes[field.code] = rows;
      continue;
    }
    const typed = form.attributes[field.code]?.trim();
    if (typed) attributes[field.code] = field.type === "number" ? number(typed, place) : typed;
  }

  const axes = usedAxes(form, kind);
  const isNumber = new Set(axes.filter(({ type }) => type === "number").map(({ code }) => code));
  const choice = (axis: string, value: string): ProductChoice => isNumber.has(axis) ? Number(value) : value;
  const sold = skuRows(form, kind).filter(({ offered }) => offered);
  const basePrice = money(form.price, "basePrice");
  const variants = sold.map(({ key, sku, price, choices }) => {
    const priceOverride = money(price, `price:${key}`);
    return { sku: sku.trim(), choices: Object.fromEntries(Object.entries(choices).map(([axis, value]) => [axis, choice(axis, value)])),
      ...(priceOverride === undefined ? {} : { priceOverride }) };
  });
  return {
    problems, skuKeys: sold.map(({ key }) => key),
    body: {
      name: form.name.trim(), description: form.description.trim() || null, categoryId: form.categoryId, status, ...(version ? { version } : {}),
      productKind: kind.code, ...(basePrice === undefined ? {} : { basePrice }), attributes,
      options: axes.map(({ code }) => ({ axis: code, values: form.axes[code].map((value) => choice(code, value)) })), variants,
    },
  };
};

/** The first form of this shop kept a description as titled blocks in JSON. */
const plainDescription = (stored: string | null): string => {
  if (!stored?.trimStart().startsWith("[")) return stored ?? "";
  try {
    const blocks: unknown = JSON.parse(stored);
    if (!Array.isArray(blocks)) return stored;
    return blocks.map((block: { title?: unknown; content?: unknown } | null) => {
      const title = typeof block?.title === "string" ? block.title.trim() : "", content = typeof block?.content === "string" ? block.content.trim() : "";
      return title.toLowerCase() === "mô tả" ? content : [title, content].filter(Boolean).join("\n");
    }).filter(Boolean).join("\n\n");
  } catch { return stored; }
};

export const formOf = (product: StoreProduct): ProductForm => {
  const { sizeGuide, ...attributes } = product.attributes ?? {};
  const axes = Object.fromEntries(product.options.map(({ axis, values }) => [axis, values.map(String)]));
  // Combinations nobody sells stay off, so opening and saving a product changes nothing.
  const skus: Record<string, SkuInput> = Object.fromEntries(product.options.length === 0 ? []
    : combinationsOf({ ...emptyForm, axes }, product.options.map(({ axis }) => ({ code: axis }))).map((choices) => [keyOf(choices), { price: "", offered: false }]));
  const remember = (offered: boolean) => ({ sku, choices, priceOverride }: StoreProduct["variants"][number]) => {
    skus[keyOf(choices)] = { sku, price: priceOverride === null ? "" : moneyText(priceOverride), offered };
  };
  product.retired.forEach(remember(false));
  product.variants.forEach(remember(true));
  return {
    name: product.name, description: plainDescription(product.description), categoryId: product.categoryId, kind: product.productKind ?? "",
    price: moneyText(product.basePrice), axes, skus,
    attributes: Object.fromEntries(Object.entries(attributes).map(([code, value]) => [code, typeof value === "number" ? typedNumber(value) : String(value)])),
    sizeGuide: Array.isArray(sizeGuide) ? sizeGuide.map((row: Record<string, unknown>) => Object.fromEntries(Object.entries(row)
      .map(([code, value]) => [code, typeof value === "number" ? typedNumber(value) : String(value)]))) : [],
  };
};

/** Where on the screen a problem of the request belongs. */
export const placeOf = (path: ProblemDetail["path"], body: ProductWrite, skuKeys: readonly string[]): string => {
  const [area, item, field] = path;
  if (area === "variants" && typeof item === "number") return `${field === "priceOverride" ? "price" : "sku"}:${skuKeys[item]}`;
  if (area === "options" && typeof item === "number") return `options.${body.options[item]?.axis}`;
  return area === "attributes" && item !== undefined ? `attributes.${item}` : String(area ?? "");
};

const problemMessages: Record<string, string> = {
  invalid_type: "Cần nhập thông tin này để mở bán.",
  sku_taken: "Mã này đã dùng cho sản phẩm khác.",
  duplicate_sku: "Mã này bị trùng trong sản phẩm.",
  duplicate_value: "Có giá trị bị trùng.",
  duplicate_size: "Có cỡ bị trùng trong bảng số đo.",
  measure_required: "Mỗi cỡ cần ít nhất một số đo.",
  single_variant_only: "Sản phẩm không có lựa chọn chỉ có một SKU.",
  invalid_value: "Chọn một giá trị trong danh sách.",
  not_multiple_of: "Số này lẻ quá mức cho phép.",
  too_big: "Giá trị này lớn hoặc dài quá mức cho phép.",
  too_small: "Giá trị này nhỏ hoặc ngắn quá mức cho phép.",
};
const placeMessages: Record<string, string> = {
  "variants:too_small": "Cần ít nhất một phân loại đang bán.",
  "options:too_small": "Loại hàng này cần ít nhất một lựa chọn.",
  "basePrice:invalid_format": "Giá bán phải lớn hơn 0.",
  "name:too_small": "Nhập tên sản phẩm.",
  "sku:too_small": "Nhập mã SKU.",
  "priceOverride:invalid_format": "Giá riêng phải lớn hơn 0.",
  "invalid_format": "Bỏ các ký tự < và >.",
};
export const problemText = ({ path, code }: ProblemDetail): string =>
  placeMessages[`${path.at(-1)}:${code}`] ?? placeMessages[code] ?? problemMessages[code] ?? "Kiểm tra lại ô này.";
