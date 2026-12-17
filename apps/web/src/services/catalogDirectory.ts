import type { AxiosResponse } from "axios";
import axios from "../middlewares/axiosConfig";
import type { ApiEnvelope } from "../types/http";
import { parseV2OffsetPagination } from "./database-v2.contract";

/** Complete catalog snapshot candidate: bounded reads, stable page order, no partial success. */
export async function loadCatalogDirectory<T extends { id: string }>(path: string, parse: (value: unknown) => T, signal?: AbortSignal) {
  const limit = 100;
  const seen = new Set<string>();
  let total: number | undefined;
  const read = async (page: number) => {
    signal?.throwIfAborted();
    const response = await axios.get<ApiEnvelope<unknown[]>>(path, { params: { page, limit }, signal });
    signal?.throwIfAborted();
    const rows = response.data.DT;
    const metadata = parseV2OffsetPagination(
      (response.data as ApiEnvelope<unknown[]> & { pagination?: unknown }).pagination,
      Array.isArray(rows) ? rows.length : 0,
    );
    if (Number(response.data.EC) !== 0 || !Array.isArray(rows) || !metadata
        || metadata.page !== page || metadata.limit !== limit || metadata.totalPages > 1000
        || (total !== undefined && metadata.totalItems !== total)
        || rows.length !== Math.max(0, Math.min(limit, metadata.totalItems - (page - 1) * limit))) {
      throw new TypeError("Danh sách sản phẩm hoặc danh mục đã thay đổi. Vui lòng tải lại.");
    }
    total ??= metadata.totalItems;
    const parsed = rows.map(value => {
      const item = parse(value);
      if (seen.has(item.id)) throw new TypeError("Danh sách bị trùng do thay đổi trong khi tải. Vui lòng tải lại.");
      seen.add(item.id);
      return item;
    });
    return { response: { ...response, data: { ...response.data, DT: parsed } }, pages: metadata.totalPages };
  };
  const first = await read(1);
  signal?.throwIfAborted();
  const pages: T[][] = [first.response.data.DT];
  let nextPage = 2;
  let stopped = false;
  const workers = Array.from({ length: Math.min(4, Math.max(0, first.pages - 1)) }, async () => {
    while (!stopped && nextPage <= first.pages) {
      signal?.throwIfAborted();
      const page = nextPage++;
      try { pages[page - 1] = (await read(page)).response.data.DT; }
      catch (error) { stopped = true; throw error; }
    }
  });
  // Settle in-flight reads so a failed directory never leaves a background page chain running.
  const settled = await Promise.allSettled(workers);
  const failure = settled.find((result): result is PromiseRejectedResult => result.status === "rejected");
  if (failure) throw failure.reason;
  const items = pages.flat();
  if (items.length !== total) throw new TypeError("Danh sách chưa đầy đủ. Vui lòng tải lại.");
  return { ...first.response, data: { ...first.response.data, DT: items } } as AxiosResponse<ApiEnvelope<T[]>>;
}
