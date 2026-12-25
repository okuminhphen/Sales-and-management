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

type Question = URLSearchParams | Record<string, string | number>;
/** Goods that stand in for those of the shop of this page. */
export type ShopGoods = {
  list: (params: Question) => Promise<ShopProductPage>;
  filters: (categoryId: string) => Promise<ShopFilters>;
  read: (id: string) => Promise<ShopProduct>;
  availability: (id: string) => Promise<{ variantId: string; available: number }[]>;
};
let standIn: ShopGoods | null = null;
/** Only the preview of a shop without goods calls this. Every page and block reads its goods here, so all of them follow. */
export const replaceGoods = (goods: ShopGoods | null): void => { standIn = goods; };

export const shopProducts = {
  /** `shop` is the API path of a shop other than the one of this page, as the studio needs it. */
  async list(params: Question, signal?: AbortSignal, shop = "") {
    if (standIn) return standIn.list(params);
    return read(await axios.get<{ data?: ShopProductPage }>(`${shop}/products`, { params, signal }));
  },
  async filters(categoryId: string, signal?: AbortSignal, shop = "") {
    if (standIn) return standIn.filters(categoryId);
    return read(await axios.get<{ data?: ShopFilters }>(`${shop}/catalog/filters`, { params: categoryId ? { categoryId } : {}, signal }));
  },
  async read(id: string, signal?: AbortSignal) {
    if (standIn) return standIn.read(id);
    return read(await axios.get<{ data?: ShopProduct }>(`/products/${encodeURIComponent(id)}`, { signal }));
  },
};

/** What can be collected of the stand-ins, or null when the shop has goods of its own. */
export const standInAvailability = (id: string) => standIn?.availability(id) ?? null;

/** Why the server said no, and which parts of the question it did not accept. */
export const shopProblem = (error: unknown): { code?: string; refused: string[] } => {
  const problem = isAxiosError<{ error?: { code?: string; details?: { path: (string | number)[] }[] } }>(error) ? error.response?.data?.error : undefined;
  return { code: problem?.code, refused: (problem?.details ?? []).map(({ path }) => String(path[0])) };
};
