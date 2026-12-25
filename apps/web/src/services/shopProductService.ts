import { isAxiosError, type AxiosResponse } from "axios";
import axios from "../middlewares/axiosConfig";

/** Products as customers see them. Contract: specs/019-shop-by-sku/contracts/shop-api.md. */
export type Labelled = { code: string; label: string };
export type ShopProductRow = {
  id: string; name: string; slug: string; productKind: string | null; categoryId: string; image: { url: string } | null;
  minPrice: string; maxPrice: string; inStock: boolean; specs: (Labelled & { value: string })[];
};
export type ShopProductPage = { page: number; limit: number; totalItems: number; items: ShopProductRow[] };
export type ShopFilter = Labelled & (
  | { how: "match"; values: Labelled[] }
  | { how: "atMost"; unit: string; min: number; max: number });
export type ShopFilters = { categories: { id: string; count: number }[]; minPrice: string | null; maxPrice: string | null; filters: ShopFilter[] };
export type ShopSku = { id: string; choices: Record<string, string>; price: string; inStock: boolean };
export type ShopOption = Labelled & { values: Labelled[] };
export type ShopProduct = {
  id: string; name: string; slug: string; description: string | null; category: { id: string; name: string; slug: string };
  kind: (Labelled & { comparable: boolean; selfTransport: boolean }) | null; minPrice: string; maxPrice: string; images: { url: string }[];
  specs: (Labelled & { value: string })[]; sizeGuide: Record<string, string | number>[] | null;
  options: ShopOption[]; variants: ShopSku[];
};

/** A proxy can answer 200 with a page of its own, so the shape is checked once here. */
const read = <T>({ data }: AxiosResponse<{ data?: T }>): T => {
  if (!data || typeof data !== "object" || !data.data) throw new TypeError("Unexpected product response");
  return data.data;
};

export const shopProducts = {
  /** `shop` is the API path of a shop other than the one of this page, as the studio needs it. */
  async list(params: URLSearchParams | Record<string, string | number>, signal?: AbortSignal, shop = "") {
    return read(await axios.get<{ data?: ShopProductPage }>(`${shop}/products`, { params, signal }));
  },
  async filters(categoryId: string, signal?: AbortSignal, shop = "") {
    return read(await axios.get<{ data?: ShopFilters }>(`${shop}/catalog/filters`, { params: categoryId ? { categoryId } : {}, signal }));
  },
  async read(id: string, signal?: AbortSignal) {
    return read(await axios.get<{ data?: ShopProduct }>(`/products/${encodeURIComponent(id)}`, { signal }));
  },
};

/** Why the server said no, and which parts of the question it did not accept. */
export const shopProblem = (error: unknown): { code?: string; refused: string[] } => {
  const problem = isAxiosError<{ error?: { code?: string; details?: { path: (string | number)[] }[] } }>(error) ? error.response?.data?.error : undefined;
  return { code: problem?.code, refused: (problem?.details ?? []).map(({ path }) => String(path[0])) };
};
