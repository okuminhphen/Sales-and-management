import { customerApi as axios } from "../middlewares/axiosConfig";
import type { ApiEnvelope, EntityId } from "../types/http";
import { parseV2EntityId } from "./database-v2.contract";

interface CreateReviewInput {
  productId: string;
  rating: number;
  comment: string;
}

const requireProductId = (value: EntityId): string => {
  const id = parseV2EntityId(value);
  if (!id) throw new TypeError("Invalid review product ID");
  return id;
};

const addReview = (reviewData: CreateReviewInput) => {
  const productId = requireProductId(reviewData.productId);
  const comment = reviewData.comment.trim();
  if (!Number.isInteger(reviewData.rating) || reviewData.rating < 1 || reviewData.rating > 5 ||
      comment.length === 0 || comment.length > 2_000) {
    throw new TypeError("Invalid review");
  }
  return axios.post<ApiEnvelope<{ id: string }>>("/review/add", {
    productId,
    rating: reviewData.rating,
    comment,
  });
};
const getReviewsByProductId = (productId: EntityId, page = 1) => {
  const id = requireProductId(productId);
  if (!Number.isSafeInteger(page) || page < 1) throw new TypeError("Invalid review page");
  return axios.get(`/review/product/${id}`, { params: { page, limit: 20 } });
};

export type OwnReview = { id: string; rating: number; comment: string };
const getOwnReview = async (productId: string): Promise<OwnReview | null> => {
  const response = await axios.get<ApiEnvelope<OwnReview | null>>(`/review/own/product/${requireProductId(productId)}`);
  const row = response.data.DT;
  if (Number(response.data.EC) !== 0 || (row !== null && (!row || !parseV2EntityId(row.id) || !Number.isInteger(row.rating) || row.rating < 1 || row.rating > 5 || typeof row.comment !== "string"))) throw new TypeError("Invalid own review");
  return row;
};
const updateOwnReview = (id: string, rating: number, comment: string) => axios.put<ApiEnvelope<null>>(`/review/own/${requireProductId(id)}`, { rating, comment: comment.trim() });
const deleteOwnReview = (id: string) => axios.delete<ApiEnvelope<null>>(`/review/own/${requireProductId(id)}`);
export { addReview, getReviewsByProductId, getOwnReview, updateOwnReview, deleteOwnReview };
