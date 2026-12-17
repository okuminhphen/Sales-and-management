import { customerApi as axios } from "../middlewares/axiosConfig";
import type { EntityId } from "../types/http";
import { parseV2EntityId, parseV2Money, parseV2OffsetPagination } from "./database-v2.contract";

const setLikeAPI = (productId: EntityId, liked: boolean) => axios.put(`/behavior/like/${productId}`, { liked });
export type FavoriteProduct = { id: string; name: string; price: string; images: string[] };
const getFavorites = async (page = 1) => {
  const response = await axios.get("/behavior/favorites", { params: { page, limit: 20 } });
  const data = response.data;
  if (Number(data?.EC) !== 0 || !Array.isArray(data.DT)) throw new TypeError("Invalid favorites");
  const items: FavoriteProduct[] = data.DT.map((row: Record<string, unknown>) => {
    if (!row || !parseV2EntityId(row.id) || typeof row.name !== "string" || !parseV2Money(row.price) || !Array.isArray(row.images) || !row.images.every(image => typeof image === "string")) throw new TypeError("Invalid favorite");
    return { id: row.id as string, name: row.name, price: row.price as string, images: row.images as string[] };
  });
  const pagination = parseV2OffsetPagination(data.pagination, items.length);
  if (!pagination || pagination.page !== page) throw new TypeError("Invalid favorites pagination");
  return { items, pagination };
};

const addViewAPI = (productId: EntityId) => {
  return axios.post(`/behavior/view/${productId}`);
};

const toggleLikeAPI = (productId: EntityId) => {
  return axios.post(`/behavior/like/${productId}`);
};

const getLikeStatusAPI = (productId: EntityId) => {
  return axios.get(`/behavior/like-status/${productId}`);
};

export { addViewAPI, toggleLikeAPI, getLikeStatusAPI, setLikeAPI, getFavorites };
