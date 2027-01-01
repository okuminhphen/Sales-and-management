import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminApi, customerApi } from "../../../src/middlewares/axiosConfig";
import {
  getMyNotifications,
  getUnreadNotificationCount,
} from "../../../src/services/notificationService";

vi.mock("../../../src/middlewares/axiosConfig", () => ({
  adminApi: { get: vi.fn(), patch: vi.fn() },
  customerApi: { get: vi.fn(), patch: vi.fn() },
}));

const baseRow = {
  id: "10",
  type: "order_new",
  title: "Đơn mới",
  content: "Khách vừa đặt đơn",
  readAt: null,
  createdAt: "2026-12-25T08:00:00.000Z",
};

describe("notificationService contract validation", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("parses order reference, normalizes missing order to null, and rejects invalid order shapes", async () => {
    vi.mocked(adminApi.get).mockResolvedValueOnce({
      data: {
        EC: 0,
        EM: "ok",
        DT: [
          { ...baseRow, id: "10", order: { id: "42", code: "ORD-42" } },
          { ...baseRow, id: "11", order: null },
          { ...baseRow, id: "12" }, // older API without order field
        ],
        pagination: { nextCursor: null },
      },
    } as never);

    const res = await getMyNotifications("admin");
    expect(res.data.DT.map((item) => item.order)).toEqual([
      { id: "42", code: "ORD-42" },
      null,
      null,
    ]);

    for (const badOrder of [{ id: "abc", code: "ORD-1" }, { id: "42", code: "" }, "42", 123]) {
      vi.mocked(customerApi.get).mockResolvedValueOnce({
        data: { EC: 0, EM: "ok", DT: [{ ...baseRow, order: badOrder }], pagination: { nextCursor: null } },
      } as never);
      await expect(getMyNotifications("customer")).rejects.toThrow("Invalid notification response");
    }
  });

  it("reads unread count from { EC: 0, DT: number } using the matching scope client and rejects invalid payloads", async () => {
    vi.mocked(adminApi.get).mockResolvedValueOnce({ data: { EC: 0, EM: "ok", DT: 7 } } as never);
    vi.mocked(customerApi.get).mockResolvedValueOnce({ data: { EC: 0, EM: "ok", DT: 0 } } as never);

    expect(await getUnreadNotificationCount("admin")).toBe(7);
    expect(await getUnreadNotificationCount("customer")).toBe(0);
    expect(adminApi.get).toHaveBeenCalledWith("/notifications/count", { params: { audience: "shop" }, signal: undefined });
    expect(customerApi.get).toHaveBeenCalledWith("/notifications/count", { params: { audience: "buyer" }, signal: undefined });

    for (const invalid of [{ EC: 0, DT: -1 }, { EC: 0, DT: 1.5 }, { EC: 0, DT: "3" }, { EC: 1, DT: 2 }]) {
      vi.mocked(adminApi.get).mockResolvedValueOnce({ data: invalid } as never);
      await expect(getUnreadNotificationCount("admin")).rejects.toThrow("Invalid notification count response");
    }
  });
});
