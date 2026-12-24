import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FaHeart, FaImage, FaRegHeart, FaShoppingBag, FaStar } from "react-icons/fa";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { useShop } from "../../providers/ShopProvider";
import { addViewAPI, getLikeStatusAPI, setLikeAPI } from "../../services/behaviorService";
import { formatV2Money } from "../../services/database-v2.contract";
import { getProductAvailability, getProductById, getRecommendProducts, type VariantAvailability } from "../../services/productService";
import { addReview, getReviewsByProductId, getOwnReview, updateOwnReview, deleteOwnReview, type OwnReview } from "../../services/reviewService";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { addToCartAsync } from "../../store/slices/cartSlice";
import type { ProductDto, RecommendationProductDto, SizeDto } from "../../types/catalog";
import ProductCard from "../storefront/ProductCard/ProductCard";
import QuantityControl from "../storefront/QuantityControl/QuantityControl";
import { Button, FeedbackState, IconButton } from "../ui";
import "./ProductDetails.scss";

interface ReviewView {
  createdAt: string;
  customerName: string | null;
  id: string;
  rating: number;
  reviewText: string;
}

const imageUrls = (value: unknown, depth = 0): string[] => {
  if (depth > 3 || value === null || value === undefined) return [];
  if (Array.isArray(value)) return value.flatMap((item) => imageUrls(item, depth + 1));
  if (typeof value === "object") {
    const url = (value as Record<string, unknown>).url;
    return typeof url === "string" && url.trim() ? [url.trim()] : [];
  }
  if (typeof value !== "string" || !value.trim()) return [];
  const candidate = value.trim();
  if (candidate.startsWith("[") || candidate.startsWith("{") || candidate.startsWith('"')) {
    try { return imageUrls(JSON.parse(candidate) as unknown, depth + 1); } catch { return []; }
  }
  return [candidate];
};

const normalizeReviews = (value: unknown): ReviewView[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const review = item as Record<string, unknown>;
    const author = review.user && typeof review.user === "object" ? (review.user as Record<string, unknown>).username : null;
    if ((typeof review.id !== "string" && typeof review.id !== "number") ||
      !Number.isInteger(review.rating) || Number(review.rating) < 1 || Number(review.rating) > 5 ||
      typeof review.createdAt !== "string" || !Number.isFinite(Date.parse(review.createdAt)) || typeof review.reviewText !== "string") return [];
    return [{
      createdAt: review.createdAt,
      customerName: typeof author === "string" && author.trim() ? author : null,
      id: String(review.id),
      rating: Number(review.rating),
      reviewText: typeof review.reviewText === "string" ? review.reviewText : "",
    }];
  });
};

const recommendationToProduct = (product: RecommendationProductDto): ProductDto => ({
  description: product.description,
  id: product.product_id,
  images: product.images,
  name: product.name,
  price: product.price,
});

const ProductDetails = () => {
  const shop = useShop();
  const { id } = useParams();
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const requestLogin = () => navigate("/login", { state: { from: { pathname, search, hash } } });
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.user.currentUser);
  const [product, setProduct] = useState<ProductDto | null>(null);
  const [status, setStatus] = useState<"loading" | "succeeded" | "failed">("loading");
  const [activeImage, setActiveImage] = useState(0);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const active = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const [selectedSize, setSelectedSize] = useState<SizeDto | null>(null);
  const [availability, setAvailability] = useState<VariantAvailability[] | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(true);
  const [availabilityError, setAvailabilityError] = useState(false);
  const loadAvailability = useCallback(async () => {
    if (!id) return;
    setAvailabilityLoading(true);
    setAvailabilityError(false);
    try {
      const rows = await getProductAvailability(id);
      if (active.current) setAvailability(rows);
    } catch {
      if (active.current) { setAvailability(null); setAvailabilityError(true); }
    } finally {
      if (active.current) setAvailabilityLoading(false);
    }
  }, [id]);
  useEffect(() => { void loadAvailability(); }, [loadAvailability]);
  const availableFor = (size: SizeDto): number => availability?.find(row => row.variantId === size.variantId)?.available ?? 0;
  const quantityLimit = selectedSize ? Math.min(99, availableFor(selectedSize)) : 0;
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const [liked, setLiked] = useState<boolean | null>(null);
  const [liking, setLiking] = useState(false);
  const likeBusy = useRef(false);
  const [likeLoading, setLikeLoading] = useState(Boolean(currentUser));
  const [likeError, setLikeError] = useState(false);
  const [reviews, setReviews] = useState<ReviewView[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState(false);
  const [reviewPage, setReviewPage] = useState(0);
  const [reviewTotalPages, setReviewTotalPages] = useState(0);
  const reviewRequest = useRef(0);
  const failedReviewPage = useRef(1);
  const [recommendations, setRecommendations] = useState<RecommendationProductDto[]>([]);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const reviewBusy = useRef(false);
  const [reviewError, setReviewError] = useState("");
  const [ownReview, setOwnReview] = useState<OwnReview | null>(null);
  const [ownReviewStatus, setOwnReviewStatus] = useState<"loading" | "ready" | "error">(currentUser ? "loading" : "ready");
  const ownReviewRequest = useRef(0);
  const [editingReview, setEditingReview] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const loadOwnReview = useCallback(async () => {
    if (!id || !currentUser) return;
    const request = ++ownReviewRequest.current;
    setOwnReviewStatus("loading");
    try { const row = await getOwnReview(id); if (active.current && request === ownReviewRequest.current) { setOwnReview(row); setOwnReviewStatus("ready"); } }
    catch { if (active.current && request === ownReviewRequest.current) setOwnReviewStatus("error"); }
  }, [id, currentUser?.userId]);
  useEffect(() => { void loadOwnReview(); }, [loadOwnReview]);

  const loadReviews = useCallback(async (page = 1) => {
    if (!id) return;
    const request = ++reviewRequest.current;
    failedReviewPage.current = page;
    setReviewsLoading(true);
    setReviewsError(false);
    try {
      const response = await getReviewsByProductId(id, page);
      const data = response.data;
      const pagination = data?.pagination;
      const next = normalizeReviews(data?.DT);
      if (Number(data?.EC) !== 0 || !Array.isArray(data?.DT) || next.length !== data.DT.length ||
        pagination?.page !== page || !Number.isSafeInteger(pagination?.totalPages) || pagination.totalPages < 0) {
        throw new TypeError("Invalid review page");
      }
      if (!active.current || request !== reviewRequest.current) return;
      setReviews((current) => page === 1 ? next : [...new Map([...current, ...next].map((review) => [review.id, review])).values()]);
      setReviewPage(page);
      setReviewTotalPages(pagination.totalPages);
    } catch {
      if (active.current && request === reviewRequest.current) setReviewsError(true);
    } finally {
      if (active.current && request === reviewRequest.current) setReviewsLoading(false);
    }
  }, [id]);

  const loadProduct = useCallback(async () => {
    if (!id) { setStatus("failed"); return; }
    setStatus("loading");
    try {
      const response = await getProductById(id);
      if (!active.current) return;
      setProduct(response.data.DT);
      setSelectedSize(null);
      setActiveImage(0);
      setQuantity(1);
      setStatus("succeeded");
    } catch {
      if (!active.current) return;
      setProduct(null);
      setStatus("failed");
    }
  }, [id]);

  useEffect(() => { void loadProduct(); void loadReviews(); }, [loadProduct, loadReviews]);

  useEffect(() => {
    if (!id) return;
    void getRecommendProducts(id)
      .then((response) => { if (active.current) setRecommendations(Array.isArray(response.data?.DT) ? response.data.DT.slice(0, 4) : []); })
      .catch(() => { if (active.current) setRecommendations([]); });
  }, [id]);

  const loadLike = useCallback(async () => {
    if (!id || !currentUser) return;
    setLikeLoading(true); setLikeError(false);
    try {
      const response = await getLikeStatusAPI(id);
      if (Number(response.data?.EC) !== 0 || typeof response.data.DT !== "boolean") throw new TypeError("Invalid favorite status");
      if (active.current) setLiked(response.data.DT);
    } catch { if (active.current) { setLiked(null); setLikeError(true); } }
    finally { if (active.current) setLikeLoading(false); }
  }, [id, currentUser?.userId]);
  useEffect(() => { if (id && currentUser) void addViewAPI(id).catch(() => undefined); void loadLike(); }, [loadLike]);

  const images = useMemo(() => imageUrls(product?.images), [product?.images]);

  const handleAddToCart = async () => {
    if (addingRef.current) return;
    if (!product || !selectedSize?.variantId) {
      toast.warning("Vui lòng chọn kích thước.");
      return;
    }
    if (availabilityLoading || availabilityError || quantity < 1 || quantity > quantityLimit) {
      toast.warning("Số lượng vượt tồn khả dụng. Vui lòng kiểm tra lại.");
      return;
    }
    addingRef.current = true; setAdding(true);
    try {
      await dispatch(addToCartAsync({
        images: product.images ?? [],
        name: product.name,
        price: product.price,
        productId: product.id,
        productVariantId: selectedSize.variantId,
        quantity,
        sizeId: selectedSize.id,
        sizeName: selectedSize.name,
      })).unwrap();
      if (active.current) toast.success("Đã thêm sản phẩm vào giỏ hàng.");
    } catch (error) {
      if (active.current) toast.error(typeof error === "string" ? error : "Không thể thêm vào giỏ hàng. Vui lòng thử lại.");
    } finally {
      addingRef.current = false; if (active.current) setAdding(false);
    }
  };

  const handleLike = async () => {
    if (!currentUser) { requestLogin(); return; }
    if (!id || liked === null || likeLoading || likeBusy.current) return;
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

  const submitReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (reviewBusy.current) return;
    if (!currentUser) { requestLogin(); return; }
    if (!product || rating === 0 || !comment.trim()) {
      toast.warning("Vui lòng chọn số sao và nhập nội dung đánh giá.");
      return;
    }
    reviewBusy.current = true; setReviewing(true); setReviewError("");
    try {
      const response = editingReview && ownReview ? await updateOwnReview(ownReview.id, rating, comment) : await addReview({ productId: product.id, rating, comment });
      if (Number(response.data.EC) !== 0) throw new Error("Review was not acknowledged");
      if (!active.current) return;
      setRating(0);
      setComment("");
      setEditingReview(false);
      await loadOwnReview();
      await loadReviews();
      if (active.current) toast.success("Đã lưu đánh giá của bạn.");
    } catch (error) {
      if (!active.current) return;
      const status = (error as { response?: { status?: number } })?.response?.status;
      setReviewError(status === 409 ? "Bạn đã đánh giá sản phẩm này. Nội dung đang nhập được giữ lại; hãy tải đánh giá của bạn để xem hoặc sửa." : "Không thể gửi đánh giá. Nội dung được giữ lại. Nếu mất phản hồi, hãy tải đánh giá của bạn trước khi gửi lại.");
      if (status === 409) await loadOwnReview();
    } finally {
      reviewBusy.current = false; if (active.current) setReviewing(false);
    }
  };
  const removeReview = async () => {
    if (!ownReview || reviewBusy.current) return;
    ++ownReviewRequest.current;
    setOwnReviewStatus("ready");
    reviewBusy.current = true; setReviewing(true); setReviewError("");
    try {
      const response = await deleteOwnReview(ownReview.id);
      if (Number(response.data.EC) !== 0) throw new Error("Review deletion was not acknowledged");
      if (!active.current) return;
      setOwnReview(null); setEditingReview(false); setConfirmDelete(false); setRating(0); setComment("");
      await loadReviews();
    } catch { if (active.current) setReviewError("Chưa xóa được đánh giá. Hãy tải đánh giá của bạn để kiểm tra rồi thử lại."); }
    finally { reviewBusy.current = false; if (active.current) setReviewing(false); }
  };

  if (status === "loading") return <div className="hs-product-detail hs-product-detail__state"><FeedbackState state="loading" title="Đang tải sản phẩm" message="Vui lòng đợi trong giây lát." /></div>;
  if (status === "failed" || !product) return <div className="hs-product-detail hs-product-detail__state"><FeedbackState action={<Button onClick={() => void loadProduct()}>Thử lại</Button>} state="error" title="Không thể tải sản phẩm" message="Sản phẩm có thể đã thay đổi hoặc kết nối đang gián đoạn." /></div>;

  return (
    <article className="hs-product-detail">
      <nav aria-label="Breadcrumb" className="hs-product-detail__breadcrumb"><Link to="/products">Sản phẩm</Link><span>/</span><span aria-current="page">{product.name}</span></nav>
      <section className="hs-product-detail__main">
        <div className="hs-product-detail__gallery">
          <div className="hs-product-detail__hero-image">
            {images[activeImage] && !failedImages.includes(images[activeImage]) ? <img alt={product.name} src={images[activeImage]} onError={() => setFailedImages((current) => [...current, images[activeImage]])} /> : <div aria-label={`Chưa có ảnh cho ${product.name}`} role="img"><FaImage aria-hidden="true" /></div>}
          </div>
          {images.length > 1 && <div aria-label="Ảnh sản phẩm" className="hs-product-detail__thumbnails">{images.map((url, index) => <button aria-label={`Xem ảnh ${index + 1}`} aria-pressed={activeImage === index} key={`${url}-${index}`} onClick={() => setActiveImage(index)} type="button">{failedImages.includes(url) ? <FaImage aria-hidden="true" /> : <img alt="" src={url} onError={() => setFailedImages((current) => [...current, url])} />}</button>)}</div>}
        </div>
        <div className="hs-product-detail__information">
          <p className="hs-product-detail__eyebrow">{shop.name} collection</p>
          <h1>{product.name}</h1>
          <p className="hs-product-detail__price">
            {formatV2Money(product.price) ? `${formatV2Money(product.price)} ₫` : "Liên hệ"}
          </p>
          <div className="hs-product-detail__description"><h2>Mô tả</h2><p>{product.description || "Thông tin chi tiết đang được cập nhật."}</p></div>
          <fieldset className="hs-product-detail__sizes">
            <legend>Chọn kích thước</legend>
            {product.sizes?.length ? <div>{product.sizes.map((size) => <label key={size.variantId ?? size.id}><input disabled={availabilityLoading || availabilityError || availableFor(size) === 0} checked={selectedSize?.variantId === size.variantId} name="product-size" onChange={() => { setSelectedSize(size); setQuantity(1); }} type="radio" /><span>{size.name}{!availabilityLoading && !availabilityError && availableFor(size) === 0 ? " · Hết hàng" : ""}</span></label>)}</div> : <p>Chưa có kích thước khả dụng.</p>}
          </fieldset>
          {availabilityLoading && <p role="status">Đang kiểm tra tồn kho...</p>}
          {availabilityError && <FeedbackState state="error" title="Chưa kiểm tra được tồn kho" message="Vui lòng thử lại trước khi thêm vào giỏ." action={<Button onClick={() => void loadAvailability()}>Thử lại tồn kho</Button>} />}
          {selectedSize && !availabilityLoading && !availabilityError && <p role="status">Size {selectedSize.name}: tối đa {availableFor(selectedSize)} sản phẩm tại một điểm nhận. Tồn kho được kiểm tra lại theo điểm nhận khi đặt hàng.</p>}
          <div className="hs-product-detail__purchase">
            <div><span>Số lượng</span><QuantityControl disabled={!selectedSize || quantityLimit === 0 || availabilityLoading || availabilityError} max={quantityLimit} onChange={setQuantity} value={quantity} /></div>
            <div className="hs-product-detail__actions">
              <Button disabled={!product.sizes?.length || availabilityLoading || availabilityError || (selectedSize ? quantityLimit === 0 : !product.sizes.some(size => availableFor(size) > 0))} loading={adding} onClick={() => void handleAddToCart()} size="lg"><FaShoppingBag aria-hidden="true" /> Thêm vào giỏ hàng</Button>
              <IconButton disabled={liking || likeLoading || Boolean(currentUser && liked === null)} label={likeLoading ? "Đang tải yêu thích" : liked === null && currentUser ? "Chưa xác định yêu thích" : liked ? "Bỏ khỏi yêu thích" : "Thêm vào yêu thích"} onClick={() => void handleLike()} size="lg">{liked ? <FaHeart /> : <FaRegHeart />}</IconButton>
            </div>
          </div>
          {likeError && <FeedbackState state="error" title="Chưa xác định trạng thái yêu thích" message="Không thể đọc trạng thái hiện tại." action={<Button disabled={likeLoading || liking} onClick={() => void loadLike()}>Thử tải lại yêu thích</Button>} />}
        </div>
      </section>

      <section aria-labelledby="product-reviews-title" className="hs-product-detail__reviews">
        <div className="hs-product-detail__section-heading"><p className="hs-product-detail__eyebrow">Từ khách hàng</p><h2 id="product-reviews-title">Đánh giá sản phẩm</h2></div>
        {currentUser && <div aria-label="Đánh giá của bạn">
          {ownReviewStatus === "loading" && <p role="status">Đang tải đánh giá của bạn...</p>}
          {ownReviewStatus === "error" && <p role="alert">Chưa tải được đánh giá của bạn.</p>}
          <Button disabled={reviewing || ownReviewStatus === "loading"} onClick={() => void loadOwnReview()} variant="secondary">Tải đánh giá của bạn</Button>
          {ownReview && <><p>{ownReview.rating} sao · {ownReview.comment}</p><Button disabled={reviewing} onClick={() => { setRating(ownReview.rating); setComment(ownReview.comment); setEditingReview(true); setConfirmDelete(false); }}>Sửa đánh giá của tôi</Button><Button disabled={reviewing} variant="danger" onClick={() => setConfirmDelete(true)}>Xóa đánh giá của tôi</Button></>}
          {confirmDelete && <div role="group" aria-label="Xác nhận xóa đánh giá"><p>Bạn muốn xóa đánh giá này?</p><Button loading={reviewing} variant="danger" onClick={() => void removeReview()}>Xác nhận xóa đánh giá</Button><Button disabled={reviewing} onClick={() => setConfirmDelete(false)}>Giữ đánh giá</Button></div>}
        </div>}
        {reviewError && <FeedbackState state="error" title="Chưa gửi được đánh giá" message={reviewError} />}
        <form onSubmit={submitReview}>
          <fieldset disabled={reviewing}><legend>Mức đánh giá</legend><div className="hs-product-detail__rating-input">{[1, 2, 3, 4, 5].map((value) => <label key={value}><input checked={rating === value} name="rating" onChange={() => setRating(value)} type="radio" /><span><FaStar aria-hidden="true" /> {value}</span></label>)}</div></fieldset>
          <label htmlFor="review-comment">Chia sẻ trải nghiệm</label>
          <textarea disabled={reviewing} id="review-comment" maxLength={2000} onChange={(event) => setComment(event.target.value)} rows={4} value={comment} />
          <Button loading={reviewing} type="submit">{editingReview ? "Lưu thay đổi đánh giá" : "Gửi đánh giá"}</Button>
          {editingReview && <Button disabled={reviewing} onClick={() => { setEditingReview(false); setRating(0); setComment(""); }}>Hủy sửa đánh giá</Button>}
        </form>
        <div className="hs-product-detail__review-list" aria-busy={reviewsLoading}>
          {reviews.map((review) => <article key={review.id}><header><strong>{review.customerName ?? `Khách hàng ${shop.name}`}</strong><span>{new Date(review.createdAt).toLocaleDateString("vi-VN")}</span></header><p aria-label={`${review.rating} trên 5 sao`} className="hs-product-detail__stars">{"★".repeat(review.rating)}{"☆".repeat(Math.max(0, 5 - review.rating))}</p><p>{review.reviewText}</p></article>)}
          {reviewsLoading && <p role="status">Đang tải đánh giá...</p>}
          {reviewsError && <FeedbackState state="error" title="Không thể tải đánh giá" message="Vui lòng thử lại. Các đánh giá đã tải vẫn được giữ." action={<Button onClick={() => void loadReviews(failedReviewPage.current)} disabled={reviewsLoading}>Thử tải lại đánh giá</Button>} />}
          {!reviewsLoading && !reviewsError && reviews.length === 0 && <p>Chưa có đánh giá nào. Hãy là người đầu tiên chia sẻ trải nghiệm.</p>}
          {!reviewsError && reviewPage < reviewTotalPages && <Button loading={reviewsLoading} disabled={reviewing} onClick={() => void loadReviews(reviewPage + 1)} variant="secondary">Xem thêm đánh giá</Button>}
        </div>
      </section>

      {recommendations.length > 0 && <section aria-labelledby="recommended-title" className="hs-product-detail__recommended"><div className="hs-product-detail__section-heading"><p className="hs-product-detail__eyebrow">Có thể bạn sẽ thích</p><h2 id="recommended-title">Sản phẩm gợi ý</h2></div><div>{recommendations.map((item) => <ProductCard key={item.product_id} product={recommendationToProduct(item)} />)}</div></section>}
    </article>
  );
};

const ProductDetailsRoute = () => {
  const { id } = useParams();
  const userId = useAppSelector(state => state.user.currentUser?.userId);
  return <ProductDetails key={`${id}:${userId ?? "guest"}`} />;
};

export default ProductDetailsRoute;
export { imageUrls, normalizeReviews };
