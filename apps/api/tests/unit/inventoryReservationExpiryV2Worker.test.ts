import { describe, expect, it } from "vitest";
import { InventoryReservationExpiryV2Worker } from "../../src/modules/inventory-transfer/application/inventory-reservation-expiry-v2.worker.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";

describe("InventoryReservationExpiryV2Worker", () => {
    const first = serializeEntityId("1");
    const second = serializeEntityId("2");
    // The two holds belong to different shops.
    const next = (afterId: string | null) => afterId === null ? { storeId: "7", reservationId: first }
        : afterId === first ? { storeId: "8", reservationId: second } : null;

    it("advances past an unresolved payment instead of starving later expired holds", async () => {
        const searched: Array<string | null> = [];
        const expired: string[] = [];
        const worker = new InventoryReservationExpiryV2Worker({ repository: {
            findNextCandidate: async (afterId) => {
                searched.push(afterId);
                return next(afterId);
            },
            expireCandidate: async ({ storeId }, id) => {
                if (id === first) return { kind: "skipped" };
                expired.push(`${storeId}:${id}`);
                return { kind: "expired" };
            },
        } });
        expect(await worker.runOnce()).toBe(false);
        expect(await worker.runOnce()).toBe(true);
        expect(expired).toEqual(["8:2"]);
        expect(await worker.runOnce()).toBe(false);
        expect(searched).toEqual([null, first, second]);
        expect(await worker.runOnce()).toBe(false);
        expect(searched[3]).toBeNull();
    });

    it("bounds a scan of 600 protected holds without sleeping once per row", async () => {
        let queries = 0;
        const worker = new InventoryReservationExpiryV2Worker({ repository: {
            findNextCandidate: async after => {
                queries++;
                const n = Number(after) + 1;
                return n > 601 ? null : { storeId: n === 601 ? "8" : "7", reservationId: serializeEntityId(String(n)) };
            },
            expireCandidate: async scope => ({ kind: scope.storeId === "7" ? "skipped" : "expired" }),
        } });
        for (let batch = 0; batch < 12; batch++) {
            expect(await worker.runBatch()).toEqual({ expired: 0, skipped: 50, exhausted: false });
        }
        expect(await worker.runBatch()).toEqual({ expired: 1, skipped: 0, exhausted: true });
        expect(queries).toBe(602);
    });

    it("goes on to the hold of the next shop after one fails", async () => {
        const worker = new InventoryReservationExpiryV2Worker({ repository: {
            findNextCandidate: async (afterId) => next(afterId),
            expireCandidate: async ({ storeId }) => {
                if (storeId === "7") throw new Error("connection lost");
                return { kind: "expired" };
            },
        } });
        await expect(worker.runOnce()).rejects.toThrow("connection lost");
        expect(await worker.runOnce()).toBe(true);
    });
});
