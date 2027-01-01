import { API_BASE_URL } from "../config/constants";
import { managedStoreId, previewStoreId, shopAddressIsValid, shopApiPath, shopKey } from "../config/shop";
import { adminApi } from "../middlewares/axiosConfig";
import { vietnamToday } from "../utils/vietnamDay";

export type VisitStep = "visit" | "product" | "checkout";

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Marks once per shop, Vietnam day and step in sessionStorage before sending via fetch. */
export function recordVisit(step: VisitStep): void {
  const pathname = globalThis.window?.location?.pathname ?? "";
  const isPrivatePath = pathname === "/admin" || pathname.startsWith("/admin/")
    || pathname === "/studio" || pathname.startsWith("/studio/");
  if (!shopAddressIsValid || managedStoreId !== null || previewStoreId !== null || isPrivatePath) return;

  const key = shopKey(`visit:${vietnamToday()}:${step}`);
  try {
    const storage = globalThis.sessionStorage;
    if (storage.getItem(key) !== null) return;
    storage.setItem(key, "1");
  } catch {
    return;
  }

  try {
    if (typeof globalThis.fetch !== "function") return;
    void Promise.resolve(
      globalThis.fetch(`${API_BASE_URL}${shopApiPath}/visits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step }),
        credentials: "omit",
        referrerPolicy: "no-referrer",
      }),
    ).catch(() => undefined);
  } catch {
    // Contract: failures stay silent and produce no logs.
  }
}

export type VisitOrderScope = "shop" | "branches";

export type VisitCounts = {
  visits: number | null;
  productViews: number | null;
  checkouts: number | null;
  onlineOrders: number;
  trackedOrders: number;
  abandonmentPercent: number | null;
};

export type VisitPeriod = VisitCounts & { start: string };

export type VisitReport = VisitCounts & {
  from: string;
  to: string;
  by: "day" | "month";
  firstRecordedOn: string | null;
  orderScope: VisitOrderScope;
  periods: VisitPeriod[];
};

export type VisitQuery = { from: string; to: string; by: "day" | "month" };

const isNonNegativeInt = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

const isNullableCount = (value: unknown): value is number | null =>
  value === null || isNonNegativeInt(value);

const isNullablePercent = (value: unknown): value is number | null =>
  value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100);

const isCounts = (value: unknown): value is VisitCounts => {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return isNullableCount(record.visits)
    && isNullableCount(record.productViews)
    && isNullableCount(record.checkouts)
    && isNonNegativeInt(record.onlineOrders)
    && isNonNegativeInt(record.trackedOrders)
    && isNullablePercent(record.abandonmentPercent);
};

export const visitReport = {
  async read(query: VisitQuery, signal?: AbortSignal): Promise<VisitReport> {
    const { data } = await adminApi.get<{ data?: VisitReport }>("/reports/visits", {
      params: { from: query.from, to: query.to, by: query.by },
      signal,
    });
    const report = data?.data;
    if (
      !isCounts(report)
      || (report.by !== "day" && report.by !== "month")
      || (report.orderScope !== "shop" && report.orderScope !== "branches")
      || (report.firstRecordedOn !== null && (typeof report.firstRecordedOn !== "string" || !DAY_PATTERN.test(report.firstRecordedOn)))
      || !Array.isArray(report.periods)
      || !report.periods.every((period) => isCounts(period) && typeof period.start === "string")
    ) {
      throw new TypeError("Invalid visit report");
    }
    return report;
  },
};
