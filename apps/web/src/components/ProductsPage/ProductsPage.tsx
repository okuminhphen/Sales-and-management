import { type FormEvent, type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { FaSearch, FaSlidersH, FaTimes } from "react-icons/fa";
import { useLocation, useNavigationType, useSearchParams } from "react-router-dom";

import { shopPath } from "../../config/shop";
import { useShop } from "../../providers/ShopProvider";
import { getProductCategories, type ProductCategoryOption } from "../../services/productService";
import { shopProblem, shopProducts, type ShopFilters } from "../../services/shopProductService";
import { productCard, type CardProduct } from "../storefront/ProductCard/ProductCard";
import ProductGrid from "../storefront/ProductGrid/ProductGrid";
import { Button, FeedbackState } from "../ui";
import { forgetProductAnchor, readProductAnchor, rememberProductAnchor } from "./productDiscoveryNavigation";
import ProductFilters from "./ProductFilters";
import { changed, chosenFilters, countsWithChildren, facetsOf, filterNames, sorts, toServer, without } from "./productQuery";
import "./ProductsPage.scss";

/** The answer to one question. `question` is the address it was asked from. */
type Found = { question: string; products: CardProduct[]; total: number; page: number; pages: number };

const ProductsPage = () => {
  const shop = useShop();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [params, setParams] = useSearchParams();
  const question = params.toString();
  const search = params.get("search") ?? "";
  const categoryId = params.get("category") ?? "";
  const sort = params.get("sort") ?? "";

  const [searchDraft, setSearchDraft] = useState(search);
  const [found, setFound] = useState<Found | null>(null);
  const [failed, setFailed] = useState<{ question: string; code?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [categories, setCategories] = useState<ProductCategoryOption[] | null>(null);
  const [filterState, setFilters] = useState<{ categoryId: string; data: ShopFilters } | null>(null);
  const filters = filterState?.categoryId === categoryId ? filterState.data : null;
  const [sideFailed, setSideFailed] = useState(false);
  const [sideAttempt, setSideAttempt] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const heading = useRef<HTMLHeadingElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const focusResults = useRef(false);
  const restoredEntry = useRef<string | null>(null);
  // Read on entry only. The link that is about to be followed must not be restored before the page changes.
  const returningTo = useMemo(() => navigationType === "POP" ? readProductAnchor(location.key, location.search) : undefined,
    [location.key, location.search, navigationType]);

  const failure = failed?.question === question ? failed : null;
  const loading = !failure && found?.question !== question;

  useEffect(() => setSearchDraft(search), [search]);

  useEffect(() => {
    const controller = new AbortController();
    shopProducts.list(toServer(params), controller.signal).then(({ items, totalItems, limit, page }) => {
      if (controller.signal.aborted) return;
      const pages = Math.max(1, Math.ceil(totalItems / limit));
      if (page > pages) setParams(changed(params, { page: pages > 1 ? String(pages) : "" }), { replace: true });
      else setFound({ question, products: items.map(productCard), total: totalItems, page, pages });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const { code, refused } = shopProblem(error);
      // An old link can carry a filter this group no longer has. It still shows products.
      const accepted = without(params, refused);
      if (accepted) setParams(accepted, { replace: true });
      else setFailed({ question, code });
    });
    return () => controller.abort();
  }, [question, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    const lost = () => { if (!controller.signal.aborted) setSideFailed(true); };
    setSideFailed(false);
    if (!categories) getProductCategories(controller.signal).then((rows) => { if (!controller.signal.aborted) setCategories(rows); }).catch(lost);
    shopProducts.filters(categoryId, controller.signal).then((data) => { if (!controller.signal.aborted) setFilters({ categoryId, data }); }).catch(lost);
    return () => controller.abort();
  }, [categoryId, sideAttempt]);

  useEffect(() => {
    if (loading || !focusResults.current) return;
    focusResults.current = false;
    heading.current?.focus();
  }, [loading, location.key]);

  const stopRestoring = () => {
    restoredEntry.current = location.key;
    forgetProductAnchor(location.key);
  };
  useEffect(() => {
    if (!returningTo || loading || restoredEntry.current === location.key) return;
    stopRestoring();
    const link = grid.current?.querySelector<HTMLAnchorElement>(`a[href="${shopPath(`/product/${returningTo.productId}`)}"]`);
    if (!link) return void heading.current?.focus();
    link.focus({ preventScroll: true });
    window.scrollTo({ top: Math.max(0, window.scrollY + link.getBoundingClientRect().top - returningTo.offset), behavior: "instant" });
  }, [loading, location.key, returningTo]);

  /** Every change starts again at the first page unless it names one. */
  const ask = (changes: Record<string, string | string[]>, moveFocus = false) => {
    const next = changed(params, { page: "", ...changes });
    if (next.toString() !== question) {
      focusResults.current = moveFocus;
      setParams(next);
    } else if (moveFocus) heading.current?.focus();
  };
  const noFilters = Object.fromEntries(filterNames(params).map((name) => [name, ""]));
  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    ask({ search: searchDraft.trim() }, true);
  };
  const rememberLink = (id: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      rememberProductAnchor(location.key, location.search, id, event.currentTarget);
    }
  };

  const counts = useMemo(() => filters && countsWithChildren(categories ?? [], filters.categories), [categories, filters]);
  const chosen = chosenFilters(params, filters?.filters ?? []);
  const groups = [{ id: "", name: "Tất cả sản phẩm" }, ...categories ?? []];
  const everything = filters?.categories.reduce((sum, { count }) => sum + count, 0);

  return (
    <div className="hs-products-page" onFocusCapture={stopRestoring} onKeyDownCapture={stopRestoring} onPointerDownCapture={stopRestoring}>
      <header className="hs-products-page__header">
        <p className="hs-products-page__eyebrow">Bộ sưu tập của {shop.name}</p>
        <h1>Tất cả sản phẩm</h1>
        {shop.isHappyshop && <p>Khám phá những thiết kế dễ phối cho từng ngày.</p>}
      </header>

      <div className="hs-products-page__layout">
        <aside aria-label="Danh mục và bộ lọc" className="hs-products-page__category-panel">
          <h2><FaSlidersH aria-hidden="true" /> Danh mục</h2>
          <div className="hs-products-page__categories">
            {groups.map(({ id, name }) => (
              <button aria-pressed={id === categoryId} key={id} onClick={() => ask({ ...noFilters, category: id }, true)} type="button">
                <span>{name}</span>{counts && <> <small>{id ? counts.get(id) ?? 0 : everything}</small></>}
              </button>
            ))}
          </div>
          {sideFailed && <div className="hs-products-page__category-feedback" role="status">
            <p>Chưa tải đủ danh mục và bộ lọc.</p>
            <Button onClick={() => setSideAttempt((value) => value + 1)} size="sm" variant="secondary">Tải lại bộ lọc</Button>
          </div>}
          {filters && <>
            <Button aria-controls="product-filters" aria-expanded={filtersOpen} className="hs-products-page__filters-toggle"
              onClick={() => setFiltersOpen((open) => !open)} variant="secondary">
              Bộ lọc{chosen.length > 0 && ` (${chosen.length})`}
            </Button>
            <div className={`hs-products-page__filters${filtersOpen ? " is-open" : ""}`} id="product-filters">
              <ProductFilters data={{ ...filters, filters: facetsOf(filters.filters, shop.page?.listing.facets) }} key={categoryId} onChange={ask} params={params} />
            </div>
          </>}
        </aside>

        <section aria-busy={loading} aria-labelledby="product-results-title" className="hs-products-page__results">
          <div className="hs-products-page__toolbar">
            <form onSubmit={submitSearch} role="search">
              <label htmlFor="product-search">Tìm sản phẩm</label>
              <div>
                <input id="product-search" maxLength={100} onChange={(event) => setSearchDraft(event.target.value)} placeholder="Tên sản phẩm..."
                  type="search" value={searchDraft} />
                <Button aria-label="Tìm kiếm" type="submit"><FaSearch aria-hidden="true" /></Button>
              </div>
            </form>
            <label className="hs-products-page__sort">
              Sắp xếp
              <select onChange={(event) => ask({ sort: event.target.value })} value={sort in sorts ? sort : ""}>
                {Object.entries(sorts).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
          </div>

          {chosen.length > 0 && <div className="hs-products-page__chosen">
            <ul aria-label="Bộ lọc đang dùng">
              {chosen.map(({ key, label, changes }) => (
                <li key={key}><button aria-label={`Bỏ lọc ${label}`} onClick={() => ask(changes, true)} type="button">{label}<FaTimes aria-hidden="true" /></button></li>
              ))}
            </ul>
            <Button onClick={() => ask(noFilters, true)} size="sm" variant="ghost">Xóa bộ lọc</Button>
          </div>}

          <div className="hs-products-page__summary">
            <h2 id="product-results-title" ref={heading} tabIndex={-1}>Kết quả</h2>
            <p aria-atomic="true" aria-label="Kết quả tìm kiếm" aria-live="polite" role="status">
              {failure ? "Chưa có kết quả." : loading || !found ? "Đang tải sản phẩm…"
                : <><strong>{found.total}</strong> sản phẩm phù hợp. Trang {found.page} / {found.pages}. {sorts[(sort in sorts ? sort : "") as keyof typeof sorts]}.</>}
            </p>
          </div>

          {failure?.code === "CATEGORY_NOT_FOUND" ? (
            <FeedbackState action={<Button onClick={() => ask({ ...noFilters, category: "" }, true)}>Bỏ lọc danh mục</Button>}
              message="Cửa hàng đã bỏ hoặc đổi danh mục này." state="empty" title="Danh mục này không còn khả dụng" />
          ) : failure ? (
            <FeedbackState action={<Button onClick={() => { setFailed(null); setAttempt((value) => value + 1); }}>Thử lại</Button>}
              message="Vui lòng kiểm tra kết nối và thử lại." state="error" title="Không thể tải sản phẩm" />
          ) : !found ? (
            <FeedbackState message="Vui lòng đợi trong giây lát." state="loading" title="Đang tải sản phẩm" />
          ) : found.products.length > 0 ? (
            <ProductGrid firstOnPage={found.page === 1} layout={shop.page?.listing.layout} onOpen={rememberLink} products={found.products} ref={grid} />
          ) : (
            <FeedbackState action={<Button onClick={() => { focusResults.current = true; setParams({}); }} variant="secondary">Xem tất cả sản phẩm</Button>}
              message="Hãy thử từ khóa khác hoặc bỏ bớt bộ lọc." state="empty" title="Không tìm thấy sản phẩm" />
          )}

          {!failure && found && found.pages > 1 && (
            <nav aria-label="Phân trang sản phẩm" className="hs-products-page__pagination">
              <Button disabled={loading || found.page === 1} onClick={() => ask({ page: found.page === 2 ? "" : String(found.page - 1) }, true)} variant="secondary">Trang trước</Button>
              <span>Trang {found.page} / {found.pages}</span>
              <Button disabled={loading || found.page === found.pages} onClick={() => ask({ page: String(found.page + 1) }, true)} variant="secondary">Trang sau</Button>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
};

export default ProductsPage;
