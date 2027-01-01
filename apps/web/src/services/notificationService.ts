import { adminApi, customerApi } from "../middlewares/axiosConfig";
import { parseV2EntityId } from "./database-v2.contract";
import type { ApiEnvelope } from "../types/http";

export type NotificationScope = "admin" | "customer";
export type NotificationCursor = { beforeCreatedAt: string; beforeId: string };
export type NotificationOrderRef = { id: string; code: string };
export type NotificationDto = {
  id: string;
  type: string;
  title: string;
  content: string;
  readAt: string | null;
  createdAt: string;
  order: NotificationOrderRef | null;
};
type Page = ApiEnvelope<NotificationDto[]> & { pagination: { nextCursor: NotificationCursor | null } };

const types = new Set(["order_new", "order_updated", "low_stock", "stock_request", "transfer_receipt", "system"]);
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const timestamp = (value: unknown): value is string => typeof value === "string"
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const validCursor = (value: unknown): value is NotificationCursor => record(value)
  && timestamp(value.beforeCreatedAt) && Boolean(parseV2EntityId(value.beforeId));
const validOrderRef = (value: unknown): value is NotificationOrderRef | null | undefined =>
  value === undefined || value === null || (
    record(value) && Boolean(parseV2EntityId(value.id)) && typeof value.code === "string" && value.code.trim().length > 0
  );
/** One account can run a shop and buy from it, so each side asks only for its own notices. */
const audienceOf = (scope: NotificationScope) => scope === "admin" ? "shop" : "buyer";
const client = (scope: NotificationScope) => scope === "admin" ? adminApi : customerApi;

export async function getMyNotifications(scope: NotificationScope, cursor?: NotificationCursor) {
  if (cursor && !validCursor(cursor)) throw new TypeError("Invalid notification cursor");
  const response = await client(scope).get<Page>("/notifications/my", { params: { limit: 30, audience: audienceOf(scope), ...cursor } });
  const data = response.data;
  if (!record(data) || data.EC !== 0 || !Array.isArray(data.DT) || data.DT.length > 30
    || !data.DT.every(row => record(row) && parseV2EntityId(row.id) && types.has(row.type as string)
      && typeof row.title === "string" && typeof row.content === "string" && timestamp(row.createdAt)
      && (row.readAt === null || timestamp(row.readAt)) && validOrderRef(row.order))
    || !record(data.pagination) || (data.pagination.nextCursor !== null && !validCursor(data.pagination.nextCursor))) {
    throw new TypeError("Invalid notification response");
  }
  const normalized = data.DT.map(row => ({ ...row, order: row.order ?? null }));
  return { ...response, data: { ...data, DT: normalized } };
}

export async function getUnreadNotificationCount(scope: NotificationScope, signal?: AbortSignal): Promise<number> {
  const response = await client(scope).get<ApiEnvelope<unknown>>("/notifications/count", { params: { audience: audienceOf(scope) }, signal });
  const data = response.data;
  if (!record(data) || data.EC !== 0 || typeof data.DT !== "number" || !Number.isSafeInteger(data.DT) || data.DT < 0) {
    throw new TypeError("Invalid notification count response");
  }
  return data.DT;
}

export async function markNotificationRead(scope: NotificationScope, notificationId: string) {
  const id = parseV2EntityId(notificationId);
  if (!id) throw new TypeError("Invalid notification ID");
  const response = await client(scope).patch<ApiEnvelope<{ notificationId: string; alreadyRead: boolean }>>(`/notifications/${id}/read`, {});
  if (response.data.EC !== 0 || response.data.DT?.notificationId !== id || typeof response.data.DT.alreadyRead !== "boolean") {
    throw new TypeError("Notification was not acknowledged");
  }
  return response;
}
