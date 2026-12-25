import { randomUUID } from "node:crypto";
import { QueryTypes, type Sequelize } from "sequelize";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import { CatalogMediaCleanupV2Worker } from "../../src/modules/catalog/application/catalog-media-cleanup-v2.worker.js";
import { SequelizeCatalogMediaCleanupV2Repository } from "../../src/modules/catalog/persistence/catalog-media-cleanup-v2.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { OutboxPublisherV2Worker, type OutboxV2Event } from "../../src/modules/outbox/application/outbox-publisher-v2.worker.js";
import { SequelizeOutboxPublisherV2Repository } from "../../src/modules/outbox/persistence/outbox-publisher-v2.repository.js";
import { openTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

type Side = { owner: V2AccessContext; shop: StockedShop };

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Events and background jobs of two shops on PostgreSQL", () => {
    let db: Sequelize;
    let persistence: V2Persistence;
    let outbox: SequelizeOutboxPublisherV2Repository;
    let size: string;
    let a: Side, b: Side;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const addEvent = async (storeId: string, type: string, aggregateId: string) => (await rows<{ id: string }>(
        `INSERT INTO outbox_events (store_id, event_id, event_type, aggregate_type, aggregate_id, payload,
            occurred_at, created_at, updated_at)
         VALUES (?, ?, ?, 'test', ?, '{}', statement_timestamp(), statement_timestamp(), statement_timestamp())
         RETURNING id`, [storeId, randomUUID(), type, aggregateId]))[0]!.id;
    const state = async (id: string) => (await rows<{ attempts: number; done: boolean }>(
        "SELECT attempts, published_at IS NOT NULL AS done FROM outbox_events WHERE id = ?", [id]))[0]!;
    /** Runs the real publisher until nothing is left and returns what the broker would have received from both shops. */
    const publishAll = async (): Promise<OutboxV2Event[]> => {
        const sent: OutboxV2Event[] = [];
        const worker = new OutboxPublisherV2Worker({ repository: outbox,
            publisher: { publish: async (event) => { sent.push(event); } } });
        while (await worker.runOnce() !== "idle") { /* next event */ }
        const products = [a.shop.product, b.shop.product];
        return sent.filter((event) => products.includes(event.aggregateId));
    };

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        outbox = new SequelizeOutboxPublisherV2Repository(persistence);
        await seedV2Database(db, { email: `events-admin-${randomUUID()}@example.test`, password: "scope-admin-password-123" });
        size = (await rows<{ id: string }>(`INSERT INTO sizes (name, created_at, updated_at)
            VALUES (?, statement_timestamp(), statement_timestamp()) RETURNING id`, [`size-${randomUUID()}`]))[0]!.id;
    }, 60_000);
    beforeEach(async () => {
        const suffix = randomUUID().slice(0, 8).toUpperCase();
        const open = async (): Promise<Side> => {
            const owner = await openTestShop(persistence);
            return { owner, shop: await stockTestShop(persistence, owner, { size, price: "100.0000", suffix }) };
        };
        a = await open();
        b = await open();
    });
    afterAll(async () => { await db?.close(); });

    it("names the shop of every product event it publishes", async () => {
        const sent = await publishAll();
        for (const { owner, shop } of [a, b]) {
            const own = sent.filter((event) => event.aggregateId === shop.product);
            expect(own.length).toBeGreaterThan(0);
            for (const event of own) expect(event).toMatchObject({ schemaVersion: 1, storeId: owner.storeId });
        }
    });

    it("repeats the same event, shop included, after a failed delivery", async () => {
        const type = `test.events.${randomUUID().slice(0, 8)}`;
        const id = await addEvent(b.owner.storeId, type, b.shop.product);
        const repository = new SequelizeOutboxPublisherV2Repository(persistence, [type]);
        const first = (await repository.claimNext())!;
        expect(await repository.markFailed(first.event, first.id, first.attempt)).toBe(true);
        await db.query("UPDATE outbox_events SET locked_at = statement_timestamp() - INTERVAL '61 SECOND' WHERE id = ?",
            { replacements: [id] });
        const second = (await repository.claimNext())!;
        expect(second.attempt).toBe(2);
        expect(second.event).toEqual(first.event);
        expect(second.event.storeId).toBe(b.owner.storeId);
    });

    it("leaves order events untouched until something consumes them", async () => {
        const orders = await Promise.all(["created", "confirmed", "cancelled"].map((step) =>
            addEvent(a.owner.storeId, `commerce.order.${step}`, "1")));
        const product = await addEvent(a.owner.storeId, "catalog.product.upserted", a.shop.product);
        await publishAll();
        expect(await state(product)).toEqual({ attempts: 1, done: true });
        for (const id of orders) expect(await state(id)).toEqual({ attempts: 0, done: false });
    });

    it("never deletes an image that another shop still shows", async () => {
        const [shared, unusedInA, unusedInB] = [randomUUID(), randomUUID(), randomUUID()].map((id) => `products/${id}`) as [string, string, string];
        await db.query("UPDATE products SET images = ? WHERE id = ?", { replacements: [
            JSON.stringify([{ url: "https://example.test/shared.jpg", publicId: shared }]), b.shop.product] });
        const cleanup = "catalog.product.media_cleanup_requested";
        const jobs = [await addEvent(a.owner.storeId, cleanup, shared), await addEvent(a.owner.storeId, cleanup, unusedInA),
            await addEvent(b.owner.storeId, cleanup, unusedInB)];
        const deleted: string[] = [];
        const worker = new CatalogMediaCleanupV2Worker({
            repository: new SequelizeCatalogMediaCleanupV2Repository(persistence),
            mediaProvider: {
                upload: async () => { throw new Error("not used"); },
                delete: async (publicId) => { deleted.push(publicId); return { kind: "deleted" }; },
            },
        });
        while (await worker.runOnce()) { /* next job */ }
        expect(deleted.filter((id) => [shared, unusedInA, unusedInB].includes(id))).toEqual([unusedInA, unusedInB]);
        for (const id of jobs) expect(await state(id)).toEqual({ attempts: 1, done: true });
    });
});
