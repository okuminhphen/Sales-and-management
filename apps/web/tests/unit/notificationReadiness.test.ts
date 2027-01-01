import { beforeEach, describe, expect, it, vi } from "vitest";

const clients = vi.hoisted(() => ({
  admin: { get: vi.fn(), patch: vi.fn() },
  customer: { get: vi.fn(), patch: vi.fn() },
}));
vi.mock("../../src/middlewares/axiosConfig", () => ({ default: clients.admin, adminApi: clients.admin, customerApi: clients.customer }));

import { getMyNotifications, markNotificationRead } from "../../src/services/notificationService";

const notificationId = "9007199254740993";
const timestamp = "2026-10-16T00:00:00.000Z";
const notification = { id: notificationId, type: "order_updated", title: "Đơn hàng", content: "Đơn đã cập nhật", readAt: null, createdAt: timestamp };
const cursor = { beforeCreatedAt: timestamp, beforeId: notificationId };
const envelope = { EC: 0, EM: "OK", DT: [notification], pagination: { nextCursor: cursor } };

describe("account-scoped notification contracts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const client of [clients.admin, clients.customer]) {
      client.get.mockResolvedValue({ data: envelope });
      client.patch.mockResolvedValue({ data: { EC: 0, EM: "OK", DT: { notificationId, alreadyRead: false } } });
    }
  });

  it.each(["admin", "customer"] as const)("reads %s notifications using only the matching identity client", async (scope) => {
    const response = await getMyNotifications(scope);
    expect(clients[scope].get).toHaveBeenCalledWith("/notifications/my", { params: { limit: 30, audience: scope === "admin" ? "shop" : "buyer" } });
    expect(clients[scope === "admin" ? "customer" : "admin"].get).not.toHaveBeenCalled();
    expect(response.data).toEqual({ ...envelope, DT: [{ ...notification, order: null }] });
  });

  it("passes the paired timestamp/ID cursor without coercing a bigint ID", async () => {
    await getMyNotifications("customer", cursor);
    expect(clients.customer.get).toHaveBeenCalledWith("/notifications/my", { params: { limit: 30, audience: "buyer", ...cursor } });
  });

  it.each(["admin", "customer"] as const)("marks an owned notification through the %s identity without sending account IDs", async (scope) => {
    const response = await markNotificationRead(scope, notificationId);
    expect(clients[scope].patch).toHaveBeenCalledWith(`/notifications/${notificationId}/read`, {});
    expect(clients[scope === "admin" ? "customer" : "admin"].patch).not.toHaveBeenCalled();
    expect(response.data.DT).toEqual({ notificationId, alreadyRead: false });
  });

  it("accepts a final empty page with no next cursor", async () => {
    clients.customer.get.mockResolvedValue({ data: { EC: 0, EM: "OK", DT: [], pagination: { nextCursor: null } } });
    expect((await getMyNotifications("customer")).data.DT).toEqual([]);
  });

  it.each([
    { ...envelope, EC: 1 },
    { ...envelope, DT: null },
    { ...envelope, DT: [{ ...notification, id: 7 }] },
    { ...envelope, DT: [{ ...notification, type: "unknown" }] },
    { ...envelope, DT: [{ ...notification, title: null }] },
    { ...envelope, DT: [{ ...notification, content: {} }] },
    { ...envelope, DT: [{ ...notification, createdAt: "yesterday" }] },
    { ...envelope, DT: [{ ...notification, readAt: "2026-10-16" }] },
    { ...envelope, pagination: { nextCursor: { beforeId: notificationId } } },
    { ...envelope, pagination: { nextCursor: { beforeCreatedAt: timestamp, beforeId: "01" } } },
  ])("rejects malformed notification envelopes %# before exposing them to UI", async (invalid) => {
    clients.customer.get.mockResolvedValue({ data: invalid });
    await expect(getMyNotifications("customer")).rejects.toThrow();
  });

  it("rejects acknowledgement for a different notification", async () => {
    clients.customer.patch.mockResolvedValue({ data: { EC: 0, EM: "OK", DT: { notificationId: "99", alreadyRead: false } } });
    await expect(markNotificationRead("customer", notificationId)).rejects.toThrow();
  });

  it("rejects an unsuccessful mark-read envelope", async () => {
    clients.customer.patch.mockResolvedValue({ data: { EC: 1, EM: "Failed", DT: null } });
    await expect(markNotificationRead("customer", notificationId)).rejects.toThrow();
  });
});
