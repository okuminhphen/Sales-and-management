import type { ProductDto } from "../../types/catalog";
import type { ProductCategoryOption } from "../../services/productService";
import { cartMoneyUnits } from "../../utils/cartMoney";

export type SortOption = "featured" | "name-asc" | "price-asc" | "price-desc";
export const searchableName = (value: string): string => value.trim().toLocaleLowerCase("vi")
  .normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/\s+/gu, " ");

export function sortProducts(products: ProductDto[], sort: SortOption): ProductDto[] {
  const result = [...products];
  if (sort === "featured") return result;
  const prices = new Map<string, bigint | null>();
  if (sort !== "name-asc") products.forEach(product => {
    try { prices.set(product.id, cartMoneyUnits(product.price)); } catch { prices.set(product.id, null); }
  });
  const collator = new Intl.Collator("vi");
  const ids = new Intl.Collator("en", { numeric: true });
  return result.sort((left, right) => {
    const tie = () => ids.compare(left.id, right.id);
    if (sort === "name-asc") return collator.compare(left.name, right.name) || tie();
    const a = prices.get(left.id) ?? null;
    const b = prices.get(right.id) ?? null;
    if (a === null) return b === null ? tie() : 1;
    if (b === null) return -1;
    const comparison = a < b ? -1 : a > b ? 1 : 0;
    return comparison ? comparison * (sort === "price-desc" ? -1 : 1) : tie();
  });
}

/** Read-only category forest; visited sets also bound work for malformed in-memory fixtures. */
export function categoryScope(categories: ProductCategoryOption[], categoryId: string): Set<string> {
  const children = new Map<string, string[]>();
  categories.forEach(category => {
    if (category.parentId) {
      const siblings = children.get(category.parentId) ?? [];
      siblings.push(category.id);
      children.set(category.parentId, siblings);
    }
  });
  const found = new Set<string>();
  const pending = [categoryId];
  for (let index = 0; index < pending.length; index++) {
    const id = pending[index];
    if (found.has(id)) continue;
    found.add(id);
    pending.push(...(children.get(id) ?? []));
  }
  return found;
}

export function categoryProductCounts(categories: ProductCategoryOption[], products: ProductDto[]): Map<string, number> {
  const counts = new Map<string, number>();
  products.forEach(product => {
    if (product.categoryId) counts.set(product.categoryId, (counts.get(product.categoryId) ?? 0) + 1);
  });
  const parents = new Map(categories.map(category => [category.id, category.parentId]));
  const remaining = new Map(categories.map(category => [category.id, 0]));
  categories.forEach(category => {
    if (category.parentId && remaining.has(category.parentId)) remaining.set(category.parentId, remaining.get(category.parentId)! + 1);
  });
  const leaves = categories.filter(category => remaining.get(category.id) === 0).map(category => category.id);
  for (let index = 0; index < leaves.length; index++) {
    const id = leaves[index];
    const parent = parents.get(id);
    if (!parent || !remaining.has(parent)) continue;
    counts.set(parent, (counts.get(parent) ?? 0) + (counts.get(id) ?? 0));
    remaining.set(parent, remaining.get(parent)! - 1);
    if (remaining.get(parent) === 0) leaves.push(parent);
  }
  return counts;
}
