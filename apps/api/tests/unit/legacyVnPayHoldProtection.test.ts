import { describe, expect, it } from "vitest";
import type { Transaction } from "sequelize";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { SequelizeInventoryReservationExpiryV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-reservation-expiry-v2.repository.js";
import { SequelizeInventoryReservationV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-reservation-v2.repository.js";
import { SequelizeOrderCancellationV2Repository } from "../../src/modules/commerce/persistence/order-cancellation-v2.repository.js";
import { SequelizeOrderConfirmationV2Repository } from "../../src/modules/commerce/persistence/order-confirmation-v2.repository.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";

/** Fixtures without a shop land in happyshop, the first shop of every database. */
const happyshop = { storeId: "1" };

const orderId = serializeEntityId("1");
const holdId = serializeEntityId("6");
const command = { orderId, branchId: serializeEntityId("4"), actorAccountId: serializeEntityId("9") };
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
      if (sql.startsWith("UPDATE orders SET status = 'confirmed'")) order.status = "confirmed";
      if (sql.startsWith("UPDATE orders SET status = 'cancelled'")) {
        order.status = "cancelled"; order.fulfillmentStatus = "cancelled";
      }
      if (sql.startsWith("UPDATE inventory_reservations SET status = 'expired'")) hold.status = "expired";
      if (sql.startsWith("UPDATE inventory_reservations SET status = 'released'")) hold.status = "released";
      if (sql.startsWith("UPDATE inventory_reservations SET confirmed_at")) {
        hold.confirmedAt = new Date(); hold.expiresAt = null;
      }
      return [];
    }
    if (sql.includes("FROM voucher_redemptions") || sql.includes("FROM refunds")) return [];
    if (sql.includes("FROM orders")) return [order];
    if (sql.includes("FROM payments")) return payments;
    if (sql.includes("JOIN order_items")) return sql.includes("WHERE r.id =")
      ? [{ orderId, orderItemId: "2", inventoryId: "3" }] : [hold];
    if (sql.includes("FROM order_items")) return [{ id: "2", variantId: "5", quantity: 1 }];
    if (sql.includes("FROM inventories")) return [{ id: "3", branchId: "4", variantId: "5" }];
    if (sql.includes("FROM inventory_reservations")) return [hold];
    throw new Error(`Unexpected fixture query: ${sql}`);
  };
  const persistence = { sequelize: { query }, inTransaction: async (work: (transaction: Transaction) => Promise<unknown>) => work({} as Transaction) } as unknown as V2Persistence;
  return { order, hold, mutations,
    expiry: new SequelizeInventoryReservationExpiryV2Repository(persistence),
    inventory: new SequelizeInventoryReservationV2Repository(persistence),
    cancellation: new SequelizeOrderCancellationV2Repository(persistence),
    confirmation: new SequelizeOrderConfirmationV2Repository(persistence),
  };
}

const legacy = (status: string): Payment => ({ provider: "vnpay", status, amount: "100000.0000", definitiveFailure: 0 });
const completed: Payment = { provider: "vnpay", status: "completed", amount: "100000.0000", definitiveFailure: 0 };

describe("legacy VNPay outcomes cannot release or settle inventory holds", () => {
  it.each(["failed", "cancelled"])("keeps an overdue hold active for unproven %s payment", async status => {
    const f = fixture([legacy(status)]);
    expect(await f.expiry.expireCandidate(happyshop, holdId)).toEqual({ kind: "skipped" });
    expect(f.hold.status).toBe("active");
    expect(f.mutations).toEqual([]);
  });

  it.each(["failed", "cancelled"])("rejects cancellation before any mutation for unproven %s payment", async status => {
    const f = fixture([legacy(status)]);
    expect(await f.cancellation.cancel(happyshop, { ...command, reason: "Customer requested cancellation" })).toEqual({ kind: "payment_unresolved" });
    expect(f.order.status).toBe("pending");
    expect(f.hold.status).toBe("active");
    expect(f.mutations).toEqual([]);
  });

  it.each(["failed", "cancelled"])("protects the release primitive from an unproven %s payment", async status => {
    const f = fixture([legacy(status)]);
    f.order.status = "cancelled"; f.order.fulfillmentStatus = "cancelled";
    expect(await f.inventory.releaseCancelledOrderReservation(happyshop, holdId)).toEqual({ kind: "payment_unresolved" });
    expect(f.hold.status).toBe("active");
    expect(f.mutations).toEqual([]);
  });

  it.each(["failed", "cancelled"])("does not confirm a fully paid order while another %s attempt remains unproven", async status => {
    const f = fixture([completed, legacy(status)]);
    expect(await f.confirmation.confirm(happyshop, command)).toEqual({ kind: "payment_not_settled" });
    expect(f.order.status).toBe("pending");
    expect(f.hold.confirmedAt).toBeNull();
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

  it("still expires an overdue hold after a verified definitive failure", async () => {
    const f = fixture([{ ...legacy("failed"), definitiveFailure: 1 }]);
    expect(await f.expiry.expireCandidate(happyshop, holdId)).toEqual({ kind: "expired" });
    expect(f.hold.status).toBe("expired");
  });

  it("still cancels and releases a hold after a verified definitive failure", async () => {
    const f = fixture([{ ...legacy("failed"), definitiveFailure: 1 }]);
    expect(await f.cancellation.cancel(happyshop, { ...command, reason: "Customer requested cancellation" })).toEqual({ kind: "cancelled", orderId });
    expect(f.order.status).toBe("cancelled");
    expect(f.hold.status).toBe("released");
  });
});
