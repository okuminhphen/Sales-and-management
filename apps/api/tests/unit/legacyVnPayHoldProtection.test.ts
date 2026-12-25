import { describe, expect, it } from "vitest";
import type { Transaction } from "sequelize";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { SequelizeInventoryReservationV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-reservation-v2.repository.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";

/** Fixtures without a shop land in happyshop, the first shop of every database. */
const happyshop = { storeId: "1" };

const orderId = serializeEntityId("1");
const holdId = serializeEntityId("6");
type Payment = { provider: string; status: string; amount: string; definitiveFailure: number };

// Real repository transitions over a stateful persistence boundary. Successful
// mutations change the fixture so a blocked outcome cannot conceal a release.
function fixture(payments: Payment[]) {
  const order = { id: orderId, customerId: "7", branchId: "4", status: "pending", fulfillmentStatus: "unfulfilled",
    fulfillmentType: "store_pickup", totalAmount: "100000.0000", discountAmount: "0.0000" };
  const hold = { id: holdId, itemId: "2", orderItemId: "2", inventoryId: "3", quantity: 1, status: "active",
    confirmedAt: null as Date | null, expiresAt: new Date("2026-01-01T00:00:00Z") as Date | null, expired: 1 };
  const mutations: string[] = [];
  const query = async (sql: string) => {
    if (sql.startsWith("UPDATE") || sql.startsWith("INSERT")) {
      mutations.push(sql);
      if (sql.startsWith("UPDATE inventory_reservations SET status = ?")) hold.status = "released";
      if (sql.startsWith("UPDATE inventory_reservations SET confirmed_at")) {
        hold.confirmedAt = new Date(); hold.expiresAt = null;
      }
      return [];
    }
    if (sql.includes("FROM voucher_redemptions")) return [];
    if (sql.includes("FROM orders")) return [order];
    // Before refunds, because reading the payments also looks at what was given back.
    if (sql.includes("FROM payments")) return payments;
    if (sql.includes("FROM refunds")) return [];
    if (sql.includes("JOIN order_items")) return sql.includes("WHERE r.id =")
      ? [{ orderId, orderItemId: "2", inventoryId: "3" }] : [hold];
    if (sql.includes("FROM order_items")) return [{ id: "2", variantId: "5", quantity: 1 }];
    if (sql.includes("FROM inventories")) return [{ id: "3", branchId: "4", variantId: "5" }];
    if (sql.includes("FROM inventory_reservations")) return [hold];
    throw new Error(`Unexpected fixture query: ${sql}`);
  };
  const persistence = { sequelize: { query }, inTransaction: async (work: (transaction: Transaction) => Promise<unknown>) => work({} as Transaction) } as unknown as V2Persistence;
  return { order, hold, mutations,
    inventory: new SequelizeInventoryReservationV2Repository(persistence),
  };
}

const legacy = (status: string): Payment => ({ provider: "vnpay", status, amount: "100000.0000", definitiveFailure: 0 });
const completed: Payment = { provider: "vnpay", status: "completed", amount: "100000.0000", definitiveFailure: 0 };

describe("legacy VNPay outcomes cannot release or settle inventory holds", () => {
  it.each(["failed", "cancelled"])("protects the release primitive from an unproven %s payment", async status => {
    const f = fixture([legacy(status)]);
    f.order.status = "cancelled"; f.order.fulfillmentStatus = "cancelled";
    expect(await f.inventory.releaseCancelledOrderReservation(happyshop, holdId)).toEqual({ kind: "payment_unresolved" });
    expect(f.hold.status).toBe("active");
    expect(f.mutations).toEqual([]);
  });

  it.each(["failed", "cancelled"])("does not confirm an overdue hold with an additional unproven %s attempt", async status => {
    const f = fixture([completed, legacy(status)]);
    f.order.status = "confirmed";
    expect(await f.inventory.confirmOrderReservation(happyshop, holdId)).toEqual({ kind: "reservation_expired" });
    expect(f.hold.confirmedAt).toBeNull();
    expect(f.hold.expiresAt).not.toBeNull();
    expect(f.mutations).toEqual([]);
  });

  it("still releases a hold after a verified definitive failure", async () => {
    const f = fixture([{ ...legacy("failed"), definitiveFailure: 1 }]);
    f.order.status = "cancelled"; f.order.fulfillmentStatus = "cancelled";
    expect(await f.inventory.releaseCancelledOrderReservation(happyshop, holdId)).toEqual({ kind: "released" });
    expect(f.hold.status).toBe("released");
  });
});
