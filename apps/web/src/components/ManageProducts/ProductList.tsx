import { useEffect, useState } from "react";
import { FaBoxOpen } from "react-icons/fa";
import { Link } from "react-router-dom";
import { formatV2Money } from "../../services/database-v2.contract";
import { productProblem, storeProducts, type ProductPage, type ProductQuery, type ProductStatus, type StoreProductRow } from "../../services/storeProductService";
import { AdminFormField, AdminPageHeader, AdminToolbar, DataTableShell } from "../admin/AdminOperations";
import { Button, StatusBadge, type UiStatus } from "../ui";
import type { CategoryChoices } from "./ProductEditor";

const statuses: Record<ProductStatus, { label: string; look: UiStatus }> = {
  draft: { label: "Nháp", look: "neutral" }, active: { label: "Đang bán", look: "success" }, inactive: { label: "Ngừng bán", look: "warning" },
};
const priceOf = ({ minPrice, maxPrice }: StoreProductRow) => {
  const [low, high] = [formatV2Money(minPrice), formatV2Money(maxPrice)];
  return low === high ? `${low} ₫` : `${low} – ${high} ₫`;
};

type Props = { query: ProductQuery; categories: CategoryChoices; onQuery: (query: ProductQuery) => void; onNew: () => void; addressOf: (id: string) => string };

export function ProductList({ query, categories, onQuery, onNew, addressOf }: Props) {
  const [page, setPage] = useState<ProductPage>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState(query.q ?? "");

  useEffect(() => {
    const controller = new AbortController();
    setError(undefined);
    storeProducts.list(query, controller.signal).then((result) => { if (!controller.signal.aborted) setPage(result); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(productProblem(cause).message); });
    return () => controller.abort();
  }, [query, attempt]);
  useEffect(() => {
    const q = search.trim() || undefined;
    if (q === query.q) return;
    const timer = window.setTimeout(() => { const { q: _previous, ...rest } = query; onQuery({ ...rest, page: 1, ...(q ? { q } : {}) }); }, 300);
    return () => window.clearTimeout(timer);
  }, [search, query, onQuery]);

  const filter = (name: "status" | "categoryId", value: string) => {
    const { [name]: _previous, ...rest } = query;
    onQuery({ ...rest, page: 1, ...(value ? { [name]: value } : {}) });
  };
  const filtered = Boolean(query.q || query.status || query.categoryId);
  const pages = page ? Math.max(1, Math.ceil(page.totalItems / page.limit)) : 1;
  return (
    <section className="hs-product-list">
      <AdminPageHeader action={<Button onClick={onNew}>Thêm sản phẩm</Button>} description="Thông tin, giá, SKU và tồn kho của từng sản phẩm." eyebrow="Vận hành" title="Sản phẩm" />
      <AdminToolbar onSearchChange={setSearch} resultCount={page?.totalItems ?? 0} searchPlaceholder="Tên hoặc mã SKU" searchValue={search}>
        <AdminFormField label="Trạng thái" name="status" onChange={(event) => filter("status", event.target.value)} type="select" value={query.status}
          options={[{ value: "", label: "Tất cả" }, ...Object.entries(statuses).map(([value, { label }]) => ({ value, label }))]} />
        <AdminFormField label="Danh mục" name="categoryId" onChange={(event) => filter("categoryId", event.target.value)} type="select" value={query.categoryId}
          options={[{ value: "", label: "Tất cả" }, ...(categories.list ?? []).map(({ id, label }) => ({ value: id, label }))]} />
      </AdminToolbar>
      <DataTableShell caption="Danh sách sản phẩm" empty={page?.items.length === 0} error={error} loading={!page && !error} onRetry={() => setAttempt((value) => value + 1)}
        emptyMessage={filtered ? "Không có sản phẩm khớp bộ lọc." : "Cửa hàng chưa có sản phẩm. Bấm Thêm sản phẩm để bắt đầu."}>
        <thead><tr><th scope="col">Sản phẩm</th><th scope="col">Trạng thái</th><th className="hs-product-list__wide" scope="col">Giá</th><th scope="col">Có thể bán</th></tr></thead>
        <tbody>{page?.items.map((product) => <tr key={product.id}>
          <td><div className="hs-product-list__product">
            {product.image ? <img width="96" height="96" alt="" loading="lazy" src={product.image.url} /> : <span aria-hidden="true"><FaBoxOpen /></span>}
            <div><Link to={addressOf(product.id)}>{product.name}</Link><small>{product.categoryName} · {product.variantCount} SKU</small></div>
          </div></td>
          <td><StatusBadge status={statuses[product.status].look}>{statuses[product.status].label}</StatusBadge></td>
          <td className="hs-product-list__wide">{priceOf(product)}</td>
          <td>{product.available > 0 ? product.available : "Hết hàng"}</td>
        </tr>)}</tbody>
      </DataTableShell>
      {page && (pages > 1 || query.page > 1) && <nav aria-label="Trang danh sách sản phẩm" className="hs-product-list__pages">
        <Button disabled={query.page <= 1} onClick={() => onQuery({ ...query, page: query.page - 1 })} variant="secondary">Trang trước</Button>
        <span>Trang {query.page} / {pages}</span>
        <Button disabled={query.page >= pages} onClick={() => onQuery({ ...query, page: query.page + 1 })} variant="secondary">Trang sau</Button>
      </nav>}
    </section>
  );
}
