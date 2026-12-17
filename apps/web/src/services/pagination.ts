import type { AxiosResponse } from "axios";
import type { ApiEnvelope } from "../types/http";
import { parseV2OffsetPagination } from "./database-v2.contract";

/** Compatibility for screens with local filters/counts: never silently truncate server pages. */
export async function loadAllPages<T>(load: (page: number, limit: number) => Promise<AxiosResponse<ApiEnvelope<T[]>>>) {
  let first: AxiosResponse<ApiEnvelope<T[]>> | undefined;
  const items: T[] = [];
  let expectedTotal: number | undefined;
  for (let page = 1; page <= 1000; page += 1) {
    const response = await load(page, 100);
    if (+response.data.EC !== 0 || !Array.isArray(response.data.DT)) throw new TypeError("Invalid paginated response");
    const metadata = parseV2OffsetPagination((response.data as ApiEnvelope<T[]> & { pagination?: unknown }).pagination, response.data.DT.length);
    if (!metadata || metadata.page !== page || metadata.totalPages > 1000
        || (expectedTotal !== undefined && metadata.totalItems !== expectedTotal)) {
      throw new TypeError("List changed or pagination is invalid; reload the list");
    }
    first ??= response;
    expectedTotal = metadata.totalItems;
    items.push(...response.data.DT);
    if (page >= metadata.totalPages) {
      if (items.length !== expectedTotal) throw new TypeError("Incomplete paginated response");
      return { ...first, data: { ...first.data, DT: items } };
    }
  }
  throw new TypeError("Too many records; narrow the server query");
}
