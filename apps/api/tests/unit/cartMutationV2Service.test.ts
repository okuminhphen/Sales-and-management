import { describe, expect, it, vi } from "vitest";
import { CartMutationV2Service } from "../../src/modules/commerce/application/cart-mutation-v2.service.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";

const context: V2AccessContext = { accountId: "1", storeId: "1", customerId: "3", employeeId: null, grants: [] };
const setup = () => {
    const repository = { set: vi.fn(async () => ({ kind: "set" as const, quantity: 2 })), remove: vi.fn(async () => ({ kind: "removed" as const })) };
    return { repository, service: new CartMutationV2Service({ repository }) };
};

describe("CartMutationV2Service", () => {
    it("asks for a customer profile before anything else", async () => {
        const { repository, service } = setup();
        const visitor = { ...context, customerId: null };
        await expect(service.set(visitor, { variantId: "9", quantity: 1, from: 0 })).resolves.toEqual({ kind: "customer_profile_required" });
        await expect(service.remove(visitor, { cartItemId: "9" })).resolves.toEqual({ kind: "customer_profile_required" });
        expect(repository.set).not.toHaveBeenCalled();
        expect(repository.remove).not.toHaveBeenCalled();
    });

    it("refuses quantities and ids that cannot exist without asking the database", async () => {
        const { repository, service } = setup();
        for (const [variantId, quantity, from] of [["9", 0, 0], ["9", 1.5, 0], ["9", 2_147_483_648, 0], ["9", 1, -1], ["9", 1, undefined], ["0", 1, 0], ["9", "1", 0]]) {
            await expect(service.set(context, { variantId, quantity, from })).resolves.toEqual({ kind: "invalid_cart_item" });
        }
        expect(repository.set).not.toHaveBeenCalled();
    });

    it("works in the shop and for the customer of the context", async () => {
        const { repository, service } = setup();
        await expect(service.set(context, { variantId: "9", quantity: 2, from: 1 })).resolves.toEqual({ kind: "set", quantity: 2 });
        expect(repository.set).toHaveBeenCalledExactlyOnceWith(context, "3", "9", 2, 1);
    });

    it("says that the cart is unavailable when the database fails", async () => {
        const { repository, service } = setup();
        repository.set.mockRejectedValue(new Error("database details"));
        repository.remove.mockRejectedValue(new Error("database details"));
        await expect(service.set(context, { variantId: "9", quantity: 2, from: 1 })).resolves.toEqual({ kind: "cart_unavailable" });
        await expect(service.remove(context, { cartItemId: "9" })).resolves.toEqual({ kind: "cart_unavailable" });
    });
});
