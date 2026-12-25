import { describe, expect, it } from "vitest";
import { OutboxPublisherV2Worker, type OutboxV2Job } from "../../src/modules/outbox/application/outbox-publisher-v2.worker.js";
import { PUBLISHABLE_V2_EVENT_TYPES } from "../../src/modules/outbox/persistence/outbox-publisher-v2.repository.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";

const job: OutboxV2Job = {
    id: serializeEntityId("9007199254740993"), attempt: 1,
    event: { schemaVersion: 1, storeId: serializeEntityId("2"), eventId: "a32345aa-4113-4d3e-a89b-366e62640001", eventType: "catalog.product.upserted",
        aggregateType: "product", aggregateId: "9007199254740994", payload: { product_id: "9007199254740994" },
        occurredAt: "2026-09-25T00:00:00.000Z" },
};

describe("V2 outbox publisher worker", () => {
    it("publishes only the events a queue is bound to", () => {
        // The indexer binds catalog.product.*. Any other type would come back as unroutable on every attempt.
        expect(PUBLISHABLE_V2_EVENT_TYPES).toEqual(["catalog.product.upserted", "catalog.product.deleted"]);
    });
    it("marks published only after the broker confirms the same event identity", async () => {
        const sequence: string[] = [];
        const worker = new OutboxPublisherV2Worker({
            repository: {
                claimNext: async () => job,
                markPublished: async (_scope, id, attempt) => { sequence.push(`marked:${id}:${attempt}`); return true; },
                markFailed: async () => { throw new Error("must not fail"); },
            },
            publisher: { publish: async (event) => { sequence.push(`published:${event.eventId}`); } },
        });
        expect(await worker.runOnce()).toBe("published");
        expect(sequence).toEqual([`published:${job.event.eventId}`, `marked:${job.id}:1`]);
    });

    it("keeps the event unpublished when the broker rejects it", async () => {
        const sequence: string[] = [];
        const worker = new OutboxPublisherV2Worker({
            repository: {
                claimNext: async () => job,
                markPublished: async () => { throw new Error("must not mark published"); },
                markFailed: async (_scope, id, attempt) => { sequence.push(`failed:${id}:${attempt}`); return true; },
            },
            publisher: { publish: async () => { throw new Error("broker unavailable"); } },
        });
        expect(await worker.runOnce()).toBe("failed");
        expect(sequence).toEqual([`failed:${job.id}:1`]);
    });
});
