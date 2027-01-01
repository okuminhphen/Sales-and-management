import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { FaStar } from "react-icons/fa";
import { toast } from "react-toastify";

import { useShop } from "../../providers/ShopProvider";
import { addReview, getReviewsByProductId, getOwnReview, updateOwnReview, deleteOwnReview, type OwnReview } from "../../services/reviewService";
import { useAppSelector } from "../../store/hooks";
import { Button, FeedbackState } from "../ui";

interface ReviewView {
  createdAt: string;
  customerName: string | null;
  id: string;
  rating: number;
  reviewText: string;
}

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

const ProductReviews = ({ productId, onLogin }: { productId: string; onLogin: () => void }) => {
  const shop = useShop();
  const currentUser = useAppSelector((state) => state.user.currentUser);
  const active = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const [reviews, setReviews] = useState<ReviewView[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState(false);
  const [reviewPage, setReviewPage] = useState(0);
  const [reviewTotalPages, setReviewTotalPages] = useState(0);
  const reviewRequest = useRef(0);
  const failedReviewPage = useRef(1);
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
    if (!currentUser) return;
    const request = ++ownReviewRequest.current;
    setOwnReviewStatus("loading");
    try { const row = await getOwnReview(productId); if (active.current && request === ownReviewRequest.current) { setOwnReview(row); setOwnReviewStatus("ready"); } }
    catch { if (active.current && request === ownReviewRequest.current) setOwnReviewStatus("error"); }
  }, [productId, currentUser?.userId]);
  useEffect(() => { void loadOwnReview(); }, [loadOwnReview]);

  const loadReviews = useCallback(async (page = 1) => {
    const request = ++reviewRequest.current;
    failedReviewPage.current = page;
    setReviewsLoading(true);
    setReviewsError(false);
    try {
      const response = await getReviewsByProductId(productId, page);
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
  }, [productId]);
  useEffect(() => { void loadReviews(); }, [loadReviews]);

  const submitReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (reviewBusy.current) return;
    if (!currentUser) { onLogin(); return; }
    if (rating === 0 || !comment.trim()) {
      toast.warning("Vui lòng chọn số sao và nhập nội dung đánh giá.");
      return;
    }
    reviewBusy.current = true; setReviewing(true); setReviewError("");
    try {
      const response = editingReview && ownReview ? await updateOwnReview(ownReview.id, rating, comment) : await addReview({ productId, rating, comment });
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

  return (
    <section aria-labelledby="product-reviews-title" className="hs-product-detail__reviews">
      <div className="hs-product-detail__section-heading"><p className="hs-product-detail__eyebrow">Từ khách hàng</p><h2 id="product-reviews-title">Đánh giá sản phẩm</h2></div>
      {currentUser && <section aria-label="Đánh giá của bạn" className="hs-product-detail__own-review">
        {ownReviewStatus === "loading" && <p role="status">Đang tải đánh giá của bạn...</p>}
        {ownReviewStatus === "error" && <p role="alert">Chưa tải được đánh giá của bạn.</p>}
        <Button disabled={reviewing || ownReviewStatus === "loading"} onClick={() => void loadOwnReview()} variant="secondary">Tải đánh giá của bạn</Button>
        {ownReview && <><p>{ownReview.rating} sao · {ownReview.comment}</p><Button disabled={reviewing} onClick={() => { setRating(ownReview.rating); setComment(ownReview.comment); setEditingReview(true); setConfirmDelete(false); }}>Sửa đánh giá của tôi</Button><Button disabled={reviewing} variant="danger" onClick={() => setConfirmDelete(true)}>Xóa đánh giá của tôi</Button></>}
        {confirmDelete && <div role="group" aria-label="Xác nhận xóa đánh giá"><p>Bạn muốn xóa đánh giá này?</p><Button loading={reviewing} variant="danger" onClick={() => void removeReview()}>Xác nhận xóa đánh giá</Button><Button disabled={reviewing} onClick={() => setConfirmDelete(false)}>Giữ đánh giá</Button></div>}
      </section>}
      {reviewError && <div className="hs-product-detail__reviews-error"><FeedbackState state="error" title="Chưa gửi được đánh giá" message={reviewError} /></div>}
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
  );
};

export default ProductReviews;
