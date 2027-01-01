import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FaHeart, FaImage, FaRegHeart, FaShoppingBag } from "react-icons/fa";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { useShop } from "../../providers/ShopProvider";
import { addViewAPI, getLikeStatusAPI, setLikeAPI } from "../../services/behaviorService";
import { formatV2Money } from "../../services/database-v2.contract";
import { getProductAvailability, getRecommendProducts, type VariantAvailability } from "../../services/productService";
import { shopProblem, shopProducts, standInAvailability, type ShopProduct } from "../../services/shopProductService";
import { recordVisit } from "../../services/visitService";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { addToCartAsync } from "../../store/slices/cartSlice";
import { choiceText } from "../../utils/choices";
import { sizeGuideMeasures } from "../../utils/sizeGuide";
import ProductCard, { type CardProduct } from "../storefront/ProductCard/ProductCard";
import QuantityControl from "../storefront/QuantityControl/QuantityControl";
import { Button, FeedbackState, IconButton } from "../ui";
import CollectNote from "./CollectNote";
import ProductReviews from "./ProductReviews";
import { firstChoices, fitting, type Picked, valueState } from "./skuChoice";
import "./ProductDetails.scss";

const noted = { ready: "", soldOut: " · Hết hàng", none: " · Không có" };

/** Only the columns somebody filled in. */
const SizeGuide = ({ rows }: { rows: NonNullable<ShopProduct["sizeGuide"]> }) => {
  const columns = Object.entries(sizeGuideMeasures).filter(([code]) => rows.some((row) => code in row));
  return (
    <details className="hs-product-detail__size-guide">
      <summary>Bảng số đo</summary>
      <div className="hs-product-detail__table">
        <table>
          <thead><tr><th scope="col">Cỡ</th>{columns.map(([code, label]) => <th key={code} scope="col">{label} (cm)</th>)}</tr></thead>
          <tbody>{rows.map((row) => <tr key={row.size}><th scope="row">{row.size}</th>
            {columns.map(([code]) => <td key={code}>{code in row ? String(row[code]).replace(".", ",") : "–"}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
};

/** Three measures read as one size. Goods that name fewer keep them apart. */
const withSize = (specs: ShopProduct["specs"]): ShopProduct["specs"] => {
  const sides = ["widthCm", "depthCm", "heightCm"].map((code) => specs.find((spec) => spec.code === code)?.value.replace(/ cm$/, ""));
  if (sides.includes(undefined)) return specs;
  const size = { code: "size", label: "Kích thước", value: `${sides.join(" × ")} cm (rộng × sâu × cao)` };
  return specs.flatMap((spec) => spec.code === "widthCm" ? [size] : spec.code === "depthCm" || spec.code === "heightCm" ? [] : [spec]);
};

const ProductDetails = () => {
  const shop = useShop();
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const requestLogin = () => navigate("/login", { state: { from: { pathname, search, hash } } });
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.user.currentUser);
  const active = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  const [product, setProduct] = useState<ShopProduct | null>(null);
  const [status, setStatus] = useState<"loading" | "succeeded" | "failed" | "gone">("loading");
  const [activeImage, setActiveImage] = useState(0);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [picked, setPicked] = useState<Picked>({});
  const [quantity, setQuantity] = useState(1);
  const [availability, setAvailability] = useState<VariantAvailability[] | null>(null);
  const [stockStatus, setStockStatus] = useState<"loading" | "ready" | "error">("loading");
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const [liked, setLiked] = useState<boolean | null>(null);
  const [liking, setLiking] = useState(false);
  const likeBusy = useRef(false);
  const [likeLoading, setLikeLoading] = useState(Boolean(currentUser));
  const [likeError, setLikeError] = useState(false);
  const [recommendations, setRecommendations] = useState<CardProduct[]>([]);

  const loadAvailability = useCallback(async () => {
    setStockStatus("loading");
    try {
      const rows = await (standInAvailability(id) ?? getProductAvailability(id));
      if (active.current) { setAvailability(rows); setStockStatus("ready"); }
    } catch { if (active.current) { setAvailability(null); setStockStatus("error"); } }
  }, [id]);
  const loadProduct = useCallback(async () => {
    setStatus("loading");
    try {
      const found = await shopProducts.read(id);
      if (!active.current) return;
      setProduct(found);
      setPicked(firstChoices(found));
      setStatus("succeeded");
    } catch (error) { if (active.current) setStatus(shopProblem(error).code === "PRODUCT_NOT_FOUND" ? "gone" : "failed"); }
  }, [id]);
  const loadLike = useCallback(async () => {
    if (!currentUser) return;
    setLikeLoading(true); setLikeError(false);
    try {
      const response = await getLikeStatusAPI(id);
      if (Number(response.data?.EC) !== 0 || typeof response.data.DT !== "boolean") throw new TypeError("Invalid favorite status");
      if (active.current) setLiked(response.data.DT);
    } catch { if (active.current) { setLiked(null); setLikeError(true); } }
    finally { if (active.current) setLikeLoading(false); }
  }, [id, currentUser?.userId]);

  useEffect(() => { void loadProduct(); void loadAvailability(); }, [loadProduct, loadAvailability]);
  useEffect(() => { if (currentUser) void addViewAPI(id).catch(() => undefined); void loadLike(); }, [loadLike]);
  useEffect(() => {
    if (shop.samples || shop.preview) return;
    void getRecommendProducts(id).then(({ data }) => {
      if (active.current && Array.isArray(data?.DT)) setRecommendations(data.DT.slice(0, 4).map((item) => ({ id: item.product_id, name: item.name, price: item.price, images: item.images })));
    }).catch(() => undefined);
  }, [id, shop.preview, shop.samples]);

  useEffect(() => {
    if (status !== "succeeded" || !product || shop.preview || shop.samples || shop.closed) return;
    recordVisit("product");
  }, [status, product, shop.preview, shop.samples, shop.closed]);

  // The number at one pickup point is newer than the page, so it decides what is sold out.
  const available = useMemo(() => new Map(availability?.map((row) => [row.variantId, row.available])), [availability]);
  const skus = useMemo(() => (product?.variants ?? []).map((sku) => availability ? { ...sku, inStock: (available.get(sku.id) ?? 0) > 0 } : sku),
    [product, availability, available]);

  if (status === "loading") return <div className="hs-product-detail hs-product-detail__state"><FeedbackState state="loading" title="Đang tải sản phẩm" message="Vui lòng đợi trong giây lát." /></div>;
  if (status === "gone") return <div className="hs-product-detail hs-product-detail__state"><FeedbackState action={<Link to="/products">Xem sản phẩm khác</Link>} state="empty" title="Sản phẩm này không còn bán" message="Cửa hàng đã ngừng bán hoặc đổi sản phẩm này." /></div>;
  if (status === "failed" || !product) return <div className="hs-product-detail hs-product-detail__state"><FeedbackState action={<Button onClick={() => void loadProduct()}>Thử lại</Button>} state="error" title="Không thể tải sản phẩm" message="Vui lòng kiểm tra kết nối và thử lại." /></div>;

  const { options, specs, sizeGuide } = product;
  const missing = options.filter(({ code }) => !picked[code]);
  const possible = fitting(skus, picked);
  const sku = missing.length === 0 ? possible[0] : undefined;
  const limit = sku ? Math.min(99, available.get(sku.id) ?? 0) : 0;
  const prices = [...possible].sort((a, b) => Number(a.price) - Number(b.price));
  const choices = options.flatMap(({ code, label, values }) => values.filter((value) => value.code === picked[code]).map((value) => ({ code, label, value: value.label })));
  const mayChooseAgain = options.length > 1 && options.some(({ code, values }) => values.length > 1 && picked[code]);
  const images = product.images.map(({ url }) => url);
  const pick = (next: Picked) => { setPicked(next); setQuantity(1); };

  const handleAddToCart = async () => {
    if (addingRef.current) return;
    if (!sku) return void toast.warning(`Vui lòng chọn ${missing.map(({ label }) => label.toLowerCase()).join(" và ")}.`);
    if (stockStatus !== "ready" || quantity < 1 || quantity > limit) return void toast.warning("Số lượng vượt tồn khả dụng. Vui lòng kiểm tra lại.");
    addingRef.current = true; setAdding(true);
    try {
      await dispatch(addToCartAsync({ images: product.images, name: product.name, price: sku.price, productId: product.id, productVariantId: sku.id, quantity, choices })).unwrap();
      if (active.current) toast.success("Đã thêm sản phẩm vào giỏ hàng.");
    } catch (error) {
      if (active.current) toast.error(typeof error === "string" ? error : "Không thể thêm vào giỏ hàng. Vui lòng thử lại.");
    } finally {
      addingRef.current = false; if (active.current) setAdding(false);
    }
  };

  const handleLike = async () => {
    if (!currentUser) { requestLogin(); return; }
    if (liked === null || likeLoading || likeBusy.current) return;
    likeBusy.current = true; setLiking(true); setLikeError(false);
    try {
      const response = await setLikeAPI(id, !liked);
      if (Number(response.data?.EC) !== 0 || typeof response.data.DT !== "boolean") throw new TypeError("Invalid favorite result");
      if (active.current) setLiked(response.data.DT);
    } catch {
      // An uncertain PUT is safe to retry; first reconcile what actually persisted.
      await loadLike();
      if (active.current) toast.info("Đã đối soát yêu thích. Nếu trạng thái chưa đổi, bạn có thể thử lại.");
    } finally {
      likeBusy.current = false; if (active.current) setLiking(false);
    }
  };

  const specsFirst = shop.page?.detail.layout === "specsFirst";
  const description = product.description && <div className="hs-product-detail__description"><h2>Mô tả</h2><p>{product.description}</p></div>;

  return (
    <article className={`hs-product-detail${specsFirst ? " hs-product-detail--specs-first" : ""}`}>
      <nav aria-label="Đường dẫn sản phẩm" className="hs-product-detail__breadcrumb">
        <Link to="/products">Sản phẩm</Link><span>/</span><Link to={`/products?category=${product.category.id}`}>{product.category.name}</Link><span>/</span><span aria-current="page">{product.name}</span>
      </nav>
      <section className="hs-product-detail__main">
        <div className="hs-product-detail__gallery">
          <div className="hs-product-detail__hero-image">
            {images[activeImage] && !failedImages.includes(images[activeImage]) ? <img width="640" height="800" alt={product.name} src={images[activeImage]} onError={() => setFailedImages((current) => [...current, images[activeImage]])} /> : <div aria-label={`Chưa có ảnh cho ${product.name}`} role="img"><FaImage aria-hidden="true" /></div>}
          </div>
          {images.length > 1 && <div aria-label="Ảnh sản phẩm" className="hs-product-detail__thumbnails" role="group">{images.map((url, index) => <button aria-label={`Xem ảnh ${index + 1}`} aria-pressed={activeImage === index} key={`${url}-${index}`} onClick={() => setActiveImage(index)} type="button">{failedImages.includes(url) ? <FaImage aria-hidden="true" /> : <img width="640" height="800" loading="lazy" alt="" src={url} onError={() => setFailedImages((current) => [...current, url])} />}</button>)}</div>}
        </div>
        <div className="hs-product-detail__information">
          <p className="hs-product-detail__eyebrow">{product.kind?.label ?? product.category.name}</p>
          <h1>{product.name}</h1>
          <p aria-live="polite" className="hs-product-detail__price">
            {prices.length > 0 && prices[0].price !== prices.at(-1)!.price && "Từ "}{formatV2Money(prices[0]?.price ?? product.minPrice)} ₫
          </p>
          {!specsFirst && description}
          {specs.length > 0 && <div className="hs-product-detail__specs"><h2>Thông số</h2><dl>{withSize(specs).map(({ code, label, value }) => <div key={code}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div>}
          {options.map(({ code, label, values }) => (
            <fieldset className="hs-product-detail__options" key={code}>
              <legend>Chọn {label.toLowerCase()}</legend>
              <div>{values.map((value) => {
                const state = valueState(skus, picked, code, value.code);
                return <label key={value.code}><input checked={picked[code] === value.code} disabled={state !== "ready"} name={`option-${code}`} onChange={() => pick({ ...picked, [code]: value.code })} type="radio" /><span>{value.label}{noted[state]}</span></label>;
              })}</div>
            </fieldset>
          ))}
          {mayChooseAgain && <Button onClick={() => pick(firstChoices(product))} size="sm" variant="ghost">Chọn lại</Button>}
          {sizeGuide && sizeGuide.length > 0 && <SizeGuide rows={sizeGuide} />}
          <div role="status">
            {stockStatus === "loading" ? <p>Đang kiểm tra tồn kho...</p> : stockStatus === "ready" && sku && (limit === 0 ? <p>Hết hàng ở mọi điểm nhận.</p>
              : <p>{choices.length > 0 && `${choiceText(choices)}. `}Tối đa {available.get(sku.id)} sản phẩm tại một điểm nhận. Tồn kho được kiểm tra lại theo điểm nhận khi đặt hàng.</p>)}
          </div>
          {stockStatus === "error" && <FeedbackState state="error" title="Chưa kiểm tra được tồn kho" message="Vui lòng thử lại trước khi thêm vào giỏ." action={<Button onClick={() => void loadAvailability()}>Thử lại tồn kho</Button>} />}
          {product.kind?.selfTransport && <CollectNote />}
          <div className="hs-product-detail__purchase">
            <div><span>Số lượng</span><QuantityControl disabled={shop.preview || limit === 0 || stockStatus !== "ready"} max={limit} onChange={setQuantity} value={quantity} /></div>
            {shop.preview ? <p>Đây là trang xem thử nên chưa thể đặt hàng.</p> : <div className="hs-product-detail__actions">
              <Button disabled={stockStatus !== "ready" || !possible.some(({ inStock }) => inStock)} loading={adding} onClick={() => void handleAddToCart()} size="lg"><FaShoppingBag aria-hidden="true" /> Thêm vào giỏ hàng</Button>
              <IconButton disabled={liking || likeLoading || Boolean(currentUser && liked === null)} label={likeLoading ? "Đang tải yêu thích" : liked === null && currentUser ? "Chưa xác định yêu thích" : liked ? "Bỏ khỏi yêu thích" : "Thêm vào yêu thích"} onClick={() => void handleLike()} size="lg">{liked ? <FaHeart /> : <FaRegHeart />}</IconButton>
            </div>}
          </div>
          {specsFirst && description}
          {likeError && <FeedbackState state="error" title="Chưa xác định trạng thái yêu thích" message="Không thể đọc trạng thái hiện tại." action={<Button disabled={likeLoading || liking} onClick={() => void loadLike()}>Thử tải lại yêu thích</Button>} />}
        </div>
      </section>

      {!shop.preview && <ProductReviews onLogin={requestLogin} productId={product.id} />}

      {recommendations.length > 0 && <section aria-labelledby="recommended-title" className="hs-product-detail__recommended"><div className="hs-product-detail__section-heading"><p className="hs-product-detail__eyebrow">{shop.name}</p><h2 id="recommended-title">Sản phẩm gợi ý</h2></div><div>{recommendations.map((item) => <ProductCard key={item.id} product={item} />)}</div></section>}
    </article>
  );
};

/** Another product or another customer starts from nothing. */
const ProductDetailsRoute = () => {
  const { id } = useParams();
  const userId = useAppSelector((state) => state.user.currentUser?.userId);
  return <ProductDetails key={`${id}:${userId ?? "guest"}`} />;
};

export default ProductDetailsRoute;
