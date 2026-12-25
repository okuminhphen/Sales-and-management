import { describe, expect, it, vi } from "vitest";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { SequelizeVnPayAttemptV2Repository } from "../../src/modules/payment/persistence/vnpay-attempt-v2.repository.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";

const scope = { storeId: "1" };
const createdAt = new Date("2026-10-23T00:00:00Z");
const input = { orderId: serializeEntityId("9"), customerId: serializeEntityId("10"), requestKey: "old-key", merchant: { configId: null } };
const payment = { id: "42", methodId: "1", provider: "vnpay", merchantReference: "vnpay:9:old-key",
    amount: "100000.0000", status: "pending", createdAt, configId: null, definitiveFailure: 1 };
const setup = (options: { payments?: typeof payment[]; refunds?: { status: string }[]; total?: string;
    customerId?: string; hold?: "active" | "expired" | "missing"; activeMethod?: boolean } = {}) => {
    const transaction = {};
    const statements: string[] = [];
    const query = vi.fn(async (sql: string, args: { transaction: unknown }) => {
        expect(args.transaction).toBe(transaction);
        statements.push(sql);
        if (sql.includes("FROM orders")) return [{ customerId: options.customerId ?? "10", branchId: "2", channel: "online",
            status: "pending", fulfillmentStatus: "unfulfilled", totalAmount: options.total ?? "100000.0000" }];
        if (sql.includes("FROM payment_methods")) return [{ id: "1", isActive: options.activeMethod ?? true }];
        if (sql.includes("FROM refunds")) return options.refunds ?? [];
        if (sql.includes("FROM payments WHERE payments.store_id = ? AND order_id")) return options.payments ?? [];
        if (sql.includes("FROM order_items")) return [{ id: "5", variantId: "6", quantity: 1 }];
        if (sql.includes("FROM inventories")) return [{ id: "7", variantId: "6" }];
        if (sql.includes("FROM inventory_reservations")) return options.hold === "missing" ? [] : [{ itemId: "5", inventoryId: "7",
            quantity: 1, status: "active", confirmedAt: null, expiresAt: createdAt, unexpired: options.hold !== "expired" }];
        if (sql.includes("INSERT INTO payments")) return [[{ id: "99" }], 1];
        if (sql.includes("SELECT created_at")) return [{ createdAt }];
        throw new Error("Unexpected payment repository statement");
    });
    const persistence = { sequelize: { query }, inTransaction: (operation: (tx: unknown) => unknown) => operation(transaction) };
    return { repository: new SequelizeVnPayAttemptV2Repository(persistence as unknown as V2Persistence), statements };
};

describe("payment recovery under order/payment locks", () => {
    it("preserves existing pending identity, even when the method is disabled", async () => {
        const { repository, statements } = setup({ payments: [payment], activeMethod: false });
        expect(await repository.reserve(scope, input)).toMatchObject({ kind: "replayed", paymentId: "42", status: "pending" });
        expect(statements.some(sql => sql.includes("INSERT"))).toBe(false);
    });

    it("retries a definitive failure with a new key only after validating current stock holds", async () => {
        const { repository, statements } = setup({ payments: [{ ...payment, status: "failed" }] });
        expect(await repository.reserve(scope, { ...input, requestKey: "new-key" }))
            .toMatchObject({ kind: "created", paymentId: "99", amount: "100000.0000" });
        const orderIndex = statements.findIndex(sql => sql.includes("FROM orders") && sql.includes("FOR UPDATE"));
        const paymentIndex = statements.findIndex(sql => sql.includes("FROM payments WHERE payments.store_id = ? AND order_id") && sql.includes("FOR UPDATE"));
        const holdIndex = statements.findIndex(sql => sql.includes("FROM inventory_reservations") && sql.includes("FOR UPDATE"));
        const insertIndex = statements.findIndex(sql => sql.includes("INSERT"));
        expect(orderIndex).toBeGreaterThanOrEqual(0);
        expect(paymentIndex).toBeGreaterThan(orderIndex);
        expect(holdIndex).toBeGreaterThan(paymentIndex);
        expect(insertIndex).toBeGreaterThan(holdIndex);
    });

    it.each(["expired", "missing"] as const)("does not retry a failed attempt with %s stock holds", async hold => {
        const { repository, statements } = setup({ payments: [{ ...payment, status: "failed" }], hold });
        expect(await repository.reserve(scope, { ...input, requestKey: "new-key" })).toEqual({ kind: "order_not_payable" });
        expect(statements.some(sql => sql.includes("INSERT"))).toBe(false);
    });

    it("blocks another key while any partial pending allocation is unresolved", async () => {
        const { repository, statements } = setup({ payments: [{ ...payment, amount: "40000.0000" }] });
        expect(await repository.reserve(scope, { ...input, requestKey: "new-key" })).toEqual({ kind: "payment_in_progress" });
        expect(statements.some(sql => sql.includes("INSERT"))).toBe(false);
    });

    it.each([
        [payment, { ...payment, id: "43", merchantReference: "vnpay:9:other-key", status: "completed" }],
        [payment, { ...payment, id: "43", merchantReference: "vnpay:9:other-key" }],
        [{ ...payment, amount: "80000.0000" }],
    ].map(payments => ({ payments })))("does not re-sign a pending attempt that no longer matches the payable balance", async ({ payments }) => {
        const { repository, statements } = setup({ payments });
        expect(await repository.reserve(scope, input)).toEqual({ kind: "payment_in_progress" });
        expect(statements.some(sql => sql.includes("INSERT"))).toBe(false);
    });

    it.each(["pending", "processing", "completed"])("prevents recovery from collecting again during a %s refund", async status => {
        const { repository, statements } = setup({ payments: [{ ...payment, status: "completed", amount: "40000.0000" }], refunds: [{ status }] });
        expect(await repository.reserve(scope, { ...input, requestKey: "new-key" }))
            .toEqual({ kind: status === "completed" ? "order_not_payable" : "payment_in_progress" });
        expect(statements.some(sql => sql.includes("INSERT"))).toBe(false);
    });

    it("never creates a provider payment for an order covered by a full discount", async () => {
        const { repository, statements } = setup({ total: "0.0000" });
        expect(await repository.reserve(scope, input)).toEqual({ kind: "order_not_payable" });
        expect(statements.some(sql => sql.includes("INSERT"))).toBe(false);
    });

    it("checks ownership before returning an existing recovery attempt", async () => {
        const { repository, statements } = setup({ customerId: "999", payments: [payment] });
        expect(await repository.reserve(scope, input)).toEqual({ kind: "forbidden" });
        expect(statements).toHaveLength(1);
    });
});
