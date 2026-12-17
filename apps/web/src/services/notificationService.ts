import { adminApi, customerApi } from "../middlewares/axiosConfig";
import { parseV2EntityId } from "./database-v2.contract";
import type { ApiEnvelope } from "../types/http";

export type NotificationScope = "admin" | "customer";
export type NotificationCursor = { beforeCreatedAt: string; beforeId: string };
export type NotificationDto = { id: string; type: string; title: string; content: string; readAt: string | null; createdAt: string };
type Page = ApiEnvelope<NotificationDto[]> & { pagination: { nextCursor: NotificationCursor | null } };
const types = new Set(["order_new", "order_updated", "low_stock", "stock_request", "transfer_receipt", "system"]);
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const timestamp = (value: unknown): value is string => typeof value === "string"
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const validCursor = (value: unknown): value is NotificationCursor => record(value)
  && timestamp(value.beforeCreatedAt) && Boolean(parseV2EntityId(value.beforeId));
const client = (scope: NotificationScope) => scope === "admin" ? adminApi : customerApi;

export async function getMyNotifications(scope: NotificationScope, cursor?: NotificationCursor) {
  if (cursor && !validCursor(cursor)) throw new TypeError("Invalid notification cursor");
  const response = await client(scope).get<Page>("/notifications/my", { params: { limit: 30, ...cursor } });
  const data = response.data;
  if (!record(data) || data.EC !== 0 || !Array.isArray(data.DT) || data.DT.length > 30
    || !data.DT.every(row => record(row) && parseV2EntityId(row.id) && types.has(row.type as string)
      && typeof row.title === "string" && typeof row.content === "string" && timestamp(row.createdAt)
      && (row.readAt === null || timestamp(row.readAt)))
    || !record(data.pagination) || (data.pagination.nextCursor !== null && !validCursor(data.pagination.nextCursor))) {
    throw new TypeError("Invalid notification response");
  }
  return response;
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
