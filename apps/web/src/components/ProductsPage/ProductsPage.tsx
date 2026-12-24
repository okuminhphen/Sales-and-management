import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { FaSearch, FaSlidersH } from "react-icons/fa";
import { useLocation, useNavigationType, useSearchParams } from "react-router-dom";

import { shopPath } from "../../config/shop";
import { useShop } from "../../providers/ShopProvider";
import { getProductCategories, type ProductCategoryOption } from "../../services/productService";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchProducts } from "../../store/slices/productSlice";
import { categoryProductCounts, categoryScope, searchableName, sortProducts, type SortOption } from "./productDiscovery";
import { forgetProductAnchor, readProductAnchor, rememberProductAnchor } from "./productDiscoveryNavigation";
import ProductCard from "../storefront/ProductCard/ProductCard";
import { Button, FeedbackState } from "../ui";
import "./ProductsPage.scss";

const pageSize = 12;
const sortLabels: Record<SortOption, string> = {
  featured: "Mới nhất", "name-asc": "Tên A–Z", "price-asc": "Giá tăng dần", "price-desc": "Giá giảm dần",
};

const ProductsPage = () => {
  const shop = useShop();
  const dispatch = useAppDispatch();
  const location = useLocation();
  const navigationType = useNavigationType();
  const { products, status, error, hasLoaded } = useAppSelector((state) => state.product);
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get("search") ?? "";
  const categoryId = searchParams.get("category") ?? "";
  const requestedSort = searchParams.get("sort");
  const sort: SortOption = ["name-asc", "price-asc", "price-desc"].includes(requestedSort ?? "")
    ? requestedSort as SortOption
    : "featured";
  const pageParam = searchParams.get("page") ?? "1";
  const requestedPage = Number(pageParam);
  const currentPage = /^[1-9]\d*$/.test(pageParam) && Number.isSafeInteger(requestedPage)
    ? requestedPage
    : 1;
  const [searchDraft, setSearchDraft] = useState(search);
  const [categories, setCategories] = useState<ProductCategoryOption[]>([]);
  const [categoryStatus, setCategoryStatus] = useState<"loading" | "ready" | "error">("loading");
  const [categoryAttempt, setCategoryAttempt] = useState(0);
  const productRead = useRef<{ abort: () => void } | null>(null);
  const [entrySettled, setEntrySettled] = useState(false);
  const refreshPending = useRef(false);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const resultsGrid = useRef<HTMLDivElement>(null);
  const focusAfterQuery = useRef(false);
  const restoredEntry = useRef<string | null>(null);
  // Capture on entry only. A newly saved outgoing link must not be restored before navigation commits.
  const returningAnchor = useMemo(() => navigationType === "POP"
    ? readProductAnchor(location.key, location.search) : undefined, [location.key, location.search, navigationType]);
  const catalogReady = hasLoaded || status === "succeeded";
  const categoryScopeReady = !categoryId || categoryStatus === "ready";

  const cancelPendingRestore = () => {
    restoredEntry.current = location.key;
    forgetProductAnchor(location.key);
  };

  useEffect(() => setSearchDraft(search), [search]);

  useEffect(() => {
    let active = true;
    const read = dispatch(fetchProducts());
    productRead.current = read;
    void read.then(() => { if (active) setEntrySettled(true); });
    return () => {
      active = false;
      productRead.current?.abort();
      productRead.current = null;
    };
  }, [dispatch]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setCategoryStatus("loading");
    void getProductCategories(controller.signal)
      .then((options) => {
        if (!active) return;
        setCategories(options);
        setCategoryStatus("ready");
      })
      .catch(() => {
        if (active) setCategoryStatus("error");
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [categoryAttempt]);

  const refreshProducts = () => {
    if (refreshPending.current || status === "loading") return;
    refreshPending.current = true;
    setCategoryStatus("loading");
    setCategoryAttempt(attempt => attempt + 1);
    const read = dispatch(fetchProducts());
    productRead.current = read;
    void read.finally(() => { refreshPending.current = false; });
  };

  const updateQuery = (changes: Record<string, string>, focusResults = true) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(changes).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    focusAfterQuery.current = focusResults;
    if (next.toString() === searchParams.toString()) {
      if (focusResults) resultsHeading.current?.focus();
      focusAfterQuery.current = false;
    } else setSearchParams(next);
  };

  const scopedCategories = useMemo(() => categoryScope(categories, categoryId), [categories, categoryId]);
  const searchIndex = useMemo(() => products.map(product => ({ product, name: searchableName(product.name) })), [products]);
  const filteredProducts = useMemo(() => {
    const normalizedSearch = searchableName(search);
    const filtered = searchIndex.filter(({ product, name }) => {
      const matchesCategory = !categoryId || (product.categoryId && scopedCategories.has(product.categoryId));
      const matchesSearch = !normalizedSearch || name.includes(normalizedSearch);
      return matchesCategory && matchesSearch;
    }).map(({ product }) => product);
    return sortProducts(filtered, sort);
  }, [categoryId, scopedCategories, searchIndex, search, sort]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const visiblePage = Math.min(currentPage, totalPages);
  const visibleProducts = filteredProducts.slice(
    (visiblePage - 1) * pageSize,
    visiblePage * pageSize,
  );

  useEffect(() => {
    // Clamp only after a complete read, never against the initial empty store.
    if (!entrySettled || status !== "succeeded" || !categoryScopeReady) return;
    const next = new URLSearchParams(searchParams);
    const canonicalPage = visiblePage === 1 ? null : String(visiblePage);
    if (next.has("page") && next.get("page") !== canonicalPage) {
      if (canonicalPage) next.set("page", canonicalPage);
      else next.delete("page");
    }
    if (requestedSort !== null && requestedSort !== sort) next.delete("sort");
    if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true });
  }, [entrySettled, categoryScopeReady, requestedSort, searchParams, setSearchParams, sort, status, visiblePage]);

  const categoryCounts = useMemo(() => categoryProductCounts(categories, products), [categories, products]);
  const missingCategory = categoryStatus === "ready" && categoryId && !categories.some(category => category.id === categoryId);

  useEffect(() => {
    if (!catalogReady || !categoryScopeReady || !focusAfterQuery.current) return;
    focusAfterQuery.current = false;
    resultsHeading.current?.focus();
  }, [catalogReady, categoryScopeReady, location.key, filteredProducts]);

  useEffect(() => {
    if (navigationType !== "POP" || !entrySettled || status === "loading" || !catalogReady
        || !categoryScopeReady || restoredEntry.current === location.key) return;
    const anchor = returningAnchor;
    if (!anchor) return;
    restoredEntry.current = location.key;
    forgetProductAnchor(location.key);
    const link = resultsGrid.current?.querySelector<HTMLAnchorElement>(`a[href="${shopPath(`/product/${anchor.productId}`)}"]`);
    if (link) {
      link.focus({ preventScroll: true });
      window.scrollTo({ top: Math.max(0, window.scrollY + link.getBoundingClientRect().top - anchor.offset), behavior: "instant" });
    } else {
      resultsHeading.current?.focus();
    }
  }, [navigationType, entrySettled, status, catalogReady, categoryScopeReady, location.key, returningAnchor, visibleProducts]);

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    updateQuery({ search: searchDraft.trim(), page: "" });
  };

  if (!catalogReady && (status === "idle" || status === "loading")) {
    return (
      <div className="hs-products-page hs-products-page__state">
        <FeedbackState state="loading" title="Đang tải sản phẩm" message="Vui lòng đợi trong giây lát." />
      </div>
    );
  }

  if (!catalogReady && status === "failed") {
    return (
      <div className="hs-products-page hs-products-page__state">
        <FeedbackState
          action={<Button onClick={refreshProducts}>Thử lại</Button>}
          message={error ?? "Vui lòng kiểm tra kết nối và thử lại."}
          state="error"
          title="Không thể tải sản phẩm"
        />
      </div>
    );
  }

  return (
    <div className="hs-products-page" onFocusCapture={cancelPendingRestore}
      onPointerDownCapture={cancelPendingRestore} onKeyDownCapture={cancelPendingRestore}>
      <header className="hs-products-page__header">
        <p className="hs-products-page__eyebrow">{shop.name} collection</p>
        <h1>Tất cả sản phẩm</h1>
        {shop.isHappyshop && <p>Khám phá những thiết kế dễ phối cho từng ngày.</p>}
      </header>

      <div className="hs-products-page__layout">
        <aside aria-labelledby="product-category-title" className="hs-products-page__category-panel">
          <h2 id="product-category-title"><FaSlidersH aria-hidden="true" /> Danh mục</h2>
          <div className="hs-products-page__categories">
          <button
            aria-pressed={!categoryId}
            onClick={() => updateQuery({ category: "", page: "" })}
            type="button"
          >
            <span>Tất cả sản phẩm</span><small>{products.length}</small>
          </button>
          {categories.map((category) => (
            <button
              aria-pressed={category.id === categoryId}
              key={category.id}
              onClick={() => updateQuery({ category: category.id, page: "" })}
              type="button"
            >
              <span>{category.name}</span>
              <small>{categoryCounts.get(category.id) ?? 0}</small>
            </button>
          ))}
          </div>
          {categoryStatus === "loading" && <p role="status">Đang tải danh mục…</p>}
          {categoryStatus === "error" && <div className="hs-products-page__category-feedback" role="status">
            <p>Chưa thể tải danh mục. Vui lòng thử lại để áp dụng đầy đủ bộ lọc.</p>
            <Button onClick={() => setCategoryAttempt(attempt => attempt + 1)} size="sm" variant="secondary">Thử lại danh mục</Button>
          </div>}
          {missingCategory && <div className="hs-products-page__category-feedback" role="status">
            <p>Danh mục này không còn khả dụng.</p>
            <Button onClick={() => updateQuery({ category: "", page: "" })} size="sm" variant="secondary">Bỏ lọc danh mục</Button>
          </div>}
        </aside>

        <section aria-busy={status === "loading"} aria-labelledby="product-results-title" className="hs-products-page__results">
          <div className="hs-products-page__toolbar">
            <form onSubmit={submitSearch} role="search">
              <label htmlFor="product-search">Tìm sản phẩm</label>
              <div>
                <input
                  id="product-search"
                  onChange={(event) => {
                    cancelPendingRestore();
                    setSearchDraft(event.target.value);
                  }}
                  placeholder="Tên sản phẩm..."
                  type="search"
                  value={searchDraft}
                />
                <Button aria-label="Tìm kiếm" type="submit"><FaSearch aria-hidden="true" /></Button>
              </div>
            </form>
            <label className="hs-products-page__sort">
              Sắp xếp
              <select
                onChange={(event) => updateQuery({ sort: event.target.value === "featured" ? "" : event.target.value, page: "" }, false)}
                value={sort}
              >
                <option value="featured">Mới nhất</option>
                <option value="name-asc">Tên A–Z</option>
                <option value="price-asc">Giá tăng dần</option>
                <option value="price-desc">Giá giảm dần</option>
              </select>
            </label>
          </div>

          <div className="hs-products-page__refresh">
            <Button disabled={status === "loading"} onClick={refreshProducts} size="sm" variant="secondary">Tải lại sản phẩm</Button>
            {status === "loading" && <span role="status">Đang cập nhật sản phẩm…</span>}
          </div>
          {status === "failed" && <FeedbackState
            state="error" title="Chưa thể cập nhật sản phẩm"
            message="Đang hiển thị kết quả từ lần tải trước. Vui lòng kiểm tra kết nối và tải lại."
          />}

          <div className="hs-products-page__summary">
            <h2 id="product-results-title" ref={resultsHeading} tabIndex={-1}>Kết quả</h2>
            <p aria-atomic="true" aria-label="Kết quả tìm kiếm" aria-live="polite" role="status">
              {categoryScopeReady ? <><strong>{filteredProducts.length}</strong> sản phẩm phù hợp. Trang {visiblePage} / {totalPages}. {sortLabels[sort]}.</>
                : categoryStatus === "loading" ? "Đang tải danh mục để áp dụng bộ lọc." : "Chưa thể áp dụng bộ lọc danh mục. Vui lòng thử lại."}
            </p>
          </div>

          {!categoryScopeReady ? <FeedbackState
            state={categoryStatus === "loading" ? "loading" : "error"}
            title={categoryStatus === "loading" ? "Đang áp dụng danh mục" : "Chưa thể áp dụng danh mục"}
            message="Bộ lọc bao gồm các danh mục con; cần tải đầy đủ danh mục để hiển thị kết quả chính xác."
          /> : visibleProducts.length > 0 ? (
            <div className="hs-products-page__grid" ref={resultsGrid}>
              {visibleProducts.map((product, index) => (
                <ProductCard key={product.id} priority={visiblePage === 1 && index < 2} product={product} onOpen={event => {
                  if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                    rememberProductAnchor(location.key, location.search, product.id, event.currentTarget);
                  }
                }} />
              ))}
            </div>
          ) : (
            <FeedbackState
              action={<Button onClick={() => { focusAfterQuery.current = true; setSearchParams({}); }} variant="secondary">Xóa bộ lọc</Button>}
              message="Hãy thử từ khóa hoặc danh mục khác."
              state="empty"
              title="Không tìm thấy sản phẩm"
            />
          )}

          {categoryScopeReady && totalPages > 1 && (
            <nav aria-label="Phân trang sản phẩm" className="hs-products-page__pagination">
              <Button disabled={visiblePage === 1} onClick={() => updateQuery({ page: String(visiblePage - 1) })} variant="secondary">Trang trước</Button>
              <span>Trang {visiblePage} / {totalPages}</span>
              <Button disabled={visiblePage === totalPages} onClick={() => updateQuery({ page: String(visiblePage + 1) })} variant="secondary">Trang sau</Button>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
};

export default ProductsPage;
export { sortProducts };
