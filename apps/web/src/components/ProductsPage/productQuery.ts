import type { ProductCategoryOption } from "../../services/productService";
import type { ShopFilter, ShopFilters } from "../../services/shopProductService";
import { moneyText } from "../../utils/money";

/** The address of the page holds the whole question, so it can be shared, saved and gone back to. */
export const sorts = { "": "Mới nhất", "name-asc": "Tên A–Z", "price-asc": "Giá tăng dần", "price-desc": "Giá giảm dần" };
export const pageSize = 12;

const serverNames: Record<string, string> = { search: "q", category: "categoryId" };
const own = new Set(["search", "category", "sort", "page"]);

export const toServer = (params: URLSearchParams): URLSearchParams => {
  const query = new URLSearchParams();
  params.forEach((value, name) => query.append(serverNames[name] ?? name, name === "sort" ? value.replace("-", "_") : value));
  query.set("limit", String(pageSize));
  return query;
};

/** The same address, in the same order, with other values. An empty value leaves the address. */
export const changed = (params: URLSearchParams, changes: Record<string, string | string[]>): URLSearchParams =>
  new URLSearchParams([...new Set([...params.keys(), ...Object.keys(changes)])].flatMap((name) =>
    (name in changes ? [changes[name]].flat().filter(Boolean) : params.getAll(name)).map((value) => [name, value])));

/** The address without what the server refused, or null when nothing of it is in the address. */
export const without = (params: URLSearchParams, refused: readonly string[]): URLSearchParams | null => {
  const names = [...new Set(params.keys())].filter((name) => refused.includes(serverNames[name] ?? name));
  return names.length > 0 ? changed(params, Object.fromEntries(names.map((name) => [name, ""]))) : null;
};

/** A number the way people type it, as the server reads it. */
export const readNumber = (typed: string): string | null => {
  const text = typed.trim().replace(",", ".");
  return /^\d{1,9}(?:\.\d{1,2})?$/.test(text) ? text : null;
};
export const numberText = (value: string): string => value.replace(".", ",");

/** The filters a shop shows, in its own order. A shop that names none shows price and stock only. */
export const facetsOf = (filters: readonly ShopFilter[], facets: readonly string[] | undefined): ShopFilter[] =>
  facets ? facets.flatMap((name) => filters.filter(({ code }) => code === name)) : [...filters];

export const filterNames = (params: URLSearchParams): string[] => [...new Set(params.keys())].filter((name) => !own.has(name));
export const isChosen = (params: URLSearchParams, name: string, code: string): boolean =>
  params.getAll(name).some((value) => value.toLowerCase() === code.toLowerCase());
export const toggled = (params: URLSearchParams, name: string, code: string): string[] => isChosen(params, name, code)
  ? params.getAll(name).filter((value) => value.toLowerCase() !== code.toLowerCase()) : [...params.getAll(name), code];

export type ChosenFilter = { key: string; label: string; changes: Record<string, string | string[]> };
/** Every filter in use, in words, with the change that removes it. */
export const chosenFilters = (params: URLSearchParams, filters: readonly ShopFilter[]): ChosenFilter[] => filterNames(params).flatMap((name): ChosenFilter[] => {
  const filter = filters.find(({ code }) => code === name);
  const one = (label: string): ChosenFilter[] => [{ key: name, label, changes: { [name]: "" } }];
  const value = params.get(name) ?? "";
  if (name === "inStock") return value === "true" ? one("Còn hàng") : [];
  if (name === "minPrice") return one(`Từ ${moneyText(value)} ₫`);
  if (name === "maxPrice") return one(`Đến ${moneyText(value)} ₫`);
  if (filter?.how === "atMost") return one(`${filter.label} tối đa ${numberText(value)} ${filter.unit}`);
  return params.getAll(name).map((item) => ({ key: `${name}=${item}`, changes: { [name]: toggled(params, name, item) },
    label: `${filter?.label ?? name}: ${filter?.values.find(({ code }) => code.toLowerCase() === item.toLowerCase())?.label ?? item}` }));
});

/** How many products each group shows: its own and those of every group below it. */
export const countsWithChildren = (categories: readonly ProductCategoryOption[], direct: ShopFilters["categories"]): Map<string, number> => {
  const parents = new Map(categories.map(({ id, parentId }) => [id, parentId]));
  const totals = new Map<string, number>();
  for (const { id, count } of direct) {
    for (let group: string | null | undefined = id; group; group = parents.get(group)) totals.set(group, (totals.get(group) ?? 0) + count);
  }
  return totals;
};
