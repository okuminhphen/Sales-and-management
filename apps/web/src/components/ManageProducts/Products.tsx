import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getProductCategories, type ProductCategoryOption } from "../../services/productService";
import type { ProductQuery } from "../../services/storeProductService";
import { useAppSelector } from "../../store/hooks";
import { ProductEditor } from "./ProductEditor";
import { ProductList } from "./ProductList";
import { NEW_PRODUCT } from "./useProductEditor";
import "./Products.scss";

/** "Thời trang › Áo", so two groups with the same last name stay apart. The service refuses a loop. */
const withParents = (categories: readonly ProductCategoryOption[]) => {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const label = (category: ProductCategoryOption): string => {
    const parent = category.parentId ? byId.get(category.parentId) : undefined;
    return parent ? `${label(parent)} › ${category.name}` : category.name;
  };
  return categories.map((category) => ({ id: category.id, label: label(category) })).sort((a, b) => a.label.localeCompare(b.label, "vi"));
};
const addressOf = (id: string) => `?tab=products&product=${id}`;

/** The products of the shop. The address says which one is open, so a reload and the back button work. */
const Products = () => {
  const accountId = useAppSelector((state) => state.admin.adminInfo?.accountId);
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState<ProductQuery>({ page: 1 });
  const [list, setList] = useState<{ id: string; label: string }[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    getProductCategories(controller.signal).then((found) => { if (!controller.signal.aborted) setList(withParents(found)); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const categories = { list, failed, retry };
  const open = params.get("product");
  if (!open) return <ProductList addressOf={addressOf} categories={categories} onNew={() => setParams({ tab: "products", product: NEW_PRODUCT })} onQuery={setQuery} query={query} />;
  return <ProductEditor accountId={accountId} categories={categories} id={open} onClose={() => setParams({ tab: "products" })}
    onCreated={(id) => setParams({ tab: "products", product: id }, { replace: true })} />;
};

export default Products;
