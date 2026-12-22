import { describe, expect, it, vi } from "vitest";
import type { Transaction } from "sequelize";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { SequelizeInventoryReservationExpiryV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-reservation-expiry-v2.repository.js";
import { SequelizeInventoryReservationV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-reservation-v2.repository.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";

/** Fixtures without a shop land in happyshop, the first shop of every database. */
const happyshop = { storeId: "1" };

function fixture(totalAmount: string) {
  const hold = { status: "active", confirmedAt: null as Date | null, expiresAt: new Date("2026-01-01T00:00:00Z") as Date | null, expired: 1, orderItemId: "2", inventoryId: "3", quantity: 1 };
  const order = { branchId: "4", status: "pending", fulfillmentStatus: "unfulfilled", totalAmount };
  const query = vi.fn(async (sql: string) => {
    if (sql.includes("JOIN order_items")) return [{ orderId: "1", orderItemId: "2", inventoryId: "3" }];
    if (sql.includes("FROM orders")) return [order];
    if (sql.includes("FROM payments")) return [];
    if (sql.includes("FROM order_items")) return [{ variantId: "5", quantity: 1 }];
    if (sql.includes("FROM inventories")) return [{ branchId: "4", variantId: "5" }];
    if (sql.includes("FROM inventory_reservations")) return [hold];
    if (sql.startsWith("UPDATE inventory_reservations SET status = 'expired'")) { hold.status = "expired"; return []; }
    if (sql.startsWith("UPDATE inventory_reservations SET confirmed_at")) { hold.confirmedAt = new Date(); hold.expiresAt = null; return []; }
    throw new Error(`Unexpected fixture query: ${sql}`);
  });
  const persistence = { sequelize: { query }, inTransaction: async (work: (t: Transaction) => Promise<unknown>) => work({} as Transaction) } as unknown as V2Persistence;
  return { order, hold, query, expiry: new SequelizeInventoryReservationExpiryV2Repository(persistence), reservation: new SequelizeInventoryReservationV2Repository(persistence) };
}

describe("zero-balance pickup reservation lifecycle", () => {
  it("retains a zero-total order hold past the payment deadline and permits subsequent staff confirmation", async () => {
    const f = fixture("0.0000");
    expect(await f.expiry.expireCandidate(happyshop, serializeEntityId("6"))).toEqual({ kind: "skipped" });
    expect(f.hold.status).toBe("active");
    expect(f.hold.confirmedAt).toBeNull();
    expect(f.order.status).toBe("pending");
    // The staff order-confirmation transaction first updates the order, then
    // invokes this existing reservation primitive. No zero-value payment exists.
    f.order.status = "confirmed";
    expect(await f.reservation.confirmOrderReservation(happyshop, "6")).toEqual({ kind: "confirmed" });
    expect(f.hold.status).toBe("active");
    expect(f.hold.expiresAt).toBeNull();
    expect(f.hold.confirmedAt).toBeInstanceOf(Date);
  });
  it("continues to expire an unpaid positive-balance order after its deadline", async () => {
    const f = fixture("100000.0000");
    expect(await f.expiry.expireCandidate(happyshop, serializeEntityId("6"))).toEqual({ kind: "expired" });
    expect(f.hold.status).toBe("expired");
  });
});
