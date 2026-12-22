import { describe, expect, it, vi } from "vitest";
import { PaymentStatusV2Service } from "../../src/modules/payment/application/payment-status-v2.service.js";

const context = { accountId: "1", storeId: "1", customerId: "10", employeeId: null, grants: [] };
const order = { id: "9", totalAmount: "150000.0000" };

describe("authoritative order payment status", () => {
    it.each([
        [[], [], "unpaid", "0.0000"],
        [[{ status: "pending", amount: "150000.0000" }], [], "pending", "0.0000"],
        [[{ status: "completed", amount: "50000.0000" }], [], "partially_paid", "50000.0000"],
        [[{ status: "completed", amount: "150000.0000" }], [], "paid", "150000.0000"],
        [[{ status: "failed", amount: "150000.0000" }], [], "unpaid", "0.0000"],
        [[{ status: "completed", amount: "150000.0000" }], [{ status: "completed", amount: "150000.0000" }], "refunded", "0.0000"],
        [[{ status: "completed", amount: "150000.0000" }], [{ status: "pending", amount: "1.0000" }], "pending", "150000.0000"],
    ])("derives %s/%s as %s without trusting callback parameters", async (payments, refunds, paymentStatus, amountPaid) => {
        const service = new PaymentStatusV2Service({
            orders: { detail: async () => ({ kind: "order", order }) } as never,
            repository: { read: async () => ({ payments, refunds }) },
        });
        expect(await service.read(context, "9")).toEqual({ kind: "status", status: {
            orderId: "9", totalAmount: "150000.0000", amountPaid, paymentStatus, recovery: { action: "none" },
        } });
    });

    it.each(["forbidden", "order_not_found", "invalid_order", "order_unavailable"])("never reads payments when order access returns %s", async (kind) => {
        const read = vi.fn();
        const service = new PaymentStatusV2Service({ orders: { detail: async () => ({ kind }) } as never, repository: { read } });
        expect(await service.read(context, "9")).toEqual({ kind });
        expect(read).not.toHaveBeenCalled();
    });
});
