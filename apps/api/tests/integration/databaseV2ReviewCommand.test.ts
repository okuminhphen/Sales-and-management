import crypto from "node:crypto";
import { OwnReviewV2Service } from "../../src/modules/review/application/own-review-v2.service.js";
import { SequelizeOwnReviewV2Repository } from "../../src/modules/review/persistence/own-review-v2.repository.js";
import { FavoritesV2Service } from "../../src/modules/communication-ai/application/favorites-v2.service.js";
import { SequelizeFavoritesV2Repository } from "../../src/modules/communication-ai/persistence/favorites-v2.repository.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { QueryTypes, Sequelize } from "sequelize";
import { env } from "../../src/config/env.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { ReviewCommandV2Service } from "../../src/modules/review/application/review-command-v2.service.js";
import { SequelizeReviewCommandV2Repository } from "../../src/modules/review/persistence/review-command-v2.repository.js";
import { ReviewQueryV2Service } from "../../src/modules/review/application/review-query-v2.service.js";
import { SequelizeReviewQueryV2Repository } from "../../src/modules/review/persistence/review-query-v2.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { HAPPYSHOP, HAPPYSHOP_PROFILE } from "./support/happyshop.js";

const runDatabaseV2Tests = process.env.RUN_DATABASE_V2_TESTS === "true";

/** Fixtures without a shop land in happyshop, the first shop of every database. */
const happyshop = { storeId: "1" };

describe.skipIf(!runDatabaseV2Tests)("Database V2 review command on PostgreSQL", () => {
    let sequelize: Sequelize;
    let service: ReviewCommandV2Service;
    let queryService: ReviewQueryV2Service;
    let owner: V2AccessContext;
    let other: V2AccessContext;
    let productId: string;
    let ownReviews: OwnReviewV2Service;
    let favorites: FavoritesV2Service;

    const one = async <Row extends object>(sql: string, replacements: unknown[]): Promise<Row> => {
        const rows = await sequelize.query<Row>(sql, { replacements, type: QueryTypes.SELECT });
        if (!rows[0]) throw new Error("Missing review fixture row.");
        return rows[0];
    };

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) {
            throw new Error("Database V2 tests require an explicit _test database.");
        }
        await runV2Migrations("up");
        sequelize = new Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE, env.DATABASE_USER, env.DATABASE_PASSWORD, {
            host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres", logging: false,
        });
        await sequelize.authenticate();
        ownReviews = new OwnReviewV2Service(new SequelizeOwnReviewV2Repository(createSalesV2Persistence(sequelize)));
        favorites = new FavoritesV2Service(new SequelizeFavoritesV2Repository(createSalesV2Persistence(sequelize)));
        service = new ReviewCommandV2Service({
            repository: new SequelizeReviewCommandV2Repository(createSalesV2Persistence(sequelize)),
        });
        queryService = new ReviewQueryV2Service({
            repository: new SequelizeReviewQueryV2Repository(createSalesV2Persistence(sequelize)),
        });
    });

    beforeEach(async () => {
        const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
        await sequelize.query(
            `INSERT INTO customers (store_id, account_id, full_name, phone, status, loyalty_points, created_at, updated_at) VALUES (${HAPPYSHOP}, NULL, ?, NULL, 'active', 0, statement_timestamp(), statement_timestamp()), (${HAPPYSHOP}, NULL, ?, NULL, 'active', 0, statement_timestamp(), statement_timestamp())`,
            { replacements: [`Review owner ${suffix}`, `Review other ${suffix}`] },
        );
        const ownerId = (await one<{ id: string }>("SELECT id FROM customers WHERE full_name = ?", [`Review owner ${suffix}`])).id;
        const otherId = (await one<{ id: string }>("SELECT id FROM customers WHERE full_name = ?", [`Review other ${suffix}`])).id;
        owner = { accountId: "1", storeId: "1", customerId: ownerId, employeeId: null, grants: [] };
        other = { accountId: "2", storeId: "1", customerId: otherId, employeeId: null, grants: [] };
        await sequelize.query(
            `INSERT INTO categories (store_id, catalog_profile_id, parent_id, code, name, slug, description, created_at, updated_at) VALUES (${HAPPYSHOP}, ${HAPPYSHOP_PROFILE}, NULL, ?, 'Review category', ?, NULL, statement_timestamp(), statement_timestamp())`,
            { replacements: [`REV_${suffix.toUpperCase()}`, `review-${suffix}`] },
        );
        const categoryId = (await one<{ id: string }>("SELECT id FROM categories WHERE code = ?", [`REV_${suffix.toUpperCase()}`])).id;
        await sequelize.query(
            `INSERT INTO products (store_id, category_id, name, slug, description, base_price, images, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Review product', ?, NULL, '100.0000', NULL, 'active', statement_timestamp(), statement_timestamp())`,
            { replacements: [categoryId, `review-product-${suffix}`] },
        );
        productId = (await one<{ id: string }>("SELECT id FROM products WHERE slug = ?", [`review-product-${suffix}`])).id;
    });

    afterAll(async () => { await sequelize?.close(); });

    it("edits and deletes only one's own review, including unchanged edits and a fresh review after deletion", async () => {
        const created = await service.create(owner, { productId, rating: 5, comment: "First" });
        expect(created.kind).toBe("created"); if (created.kind !== "created") throw new Error("fixture");
        await expect(ownReviews.execute(other, "read", productId)).resolves.toEqual({ kind: "read", review: null });
        await expect(ownReviews.execute(other, "update", created.reviewId, { rating: 1, comment: "Stolen" })).resolves.toEqual({ kind: "not_found" });
        await expect(ownReviews.execute(other, "delete", created.reviewId)).resolves.toEqual({ kind: "not_found" });
        await expect(ownReviews.execute(owner, "update", created.reviewId, { rating: 4, comment: " Updated " })).resolves.toEqual({ kind: "changed" });
        await expect(ownReviews.execute(owner, "update", created.reviewId, { rating: 4, comment: "Updated" })).resolves.toEqual({ kind: "changed" });
        await expect(ownReviews.execute(owner, "read", productId)).resolves.toMatchObject({ kind: "read", review: { id: created.reviewId, rating: 4, comment: "Updated" } });
        await expect(ownReviews.execute(owner, "delete", created.reviewId)).resolves.toEqual({ kind: "changed" });
        await expect(ownReviews.execute(owner, "read", productId)).resolves.toEqual({ kind: "read", review: null });
        expect((await service.create(owner, { productId, rating: 3, comment: "Again" })).kind).toBe("created");
    });
    it("sets favorites idempotently, isolates owners and paginates their active products", async () => {
        await expect(favorites.set(owner, productId, true)).resolves.toEqual({ kind: "updated", liked: true });
        await expect(favorites.set(owner, productId, true)).resolves.toEqual({ kind: "updated", liked: true });
        const list = await favorites.list(owner, 1, 1);
        expect(list).toMatchObject({ kind: "listed", totalItems: 1, items: [{ id: productId, price: "100.0000", images: [] }] });
        await expect(favorites.list(owner, 2, 1)).resolves.toMatchObject({ kind: "listed", totalItems: 1, items: [] });
        await expect(favorites.list(other, 1, 20)).resolves.toMatchObject({ kind: "listed", totalItems: 0, items: [] });
        const count = await one<{ total: number }>("SELECT COUNT(*) AS total FROM behavior_events WHERE customer_id = ? AND product_id = ? AND event_type = 'product_like'", [owner.customerId, productId]);
        expect(Number(count.total)).toBe(1);
        await sequelize.query("UPDATE products SET status = 'inactive' WHERE id = ?", { replacements: [productId] });
        await expect(favorites.list(owner, 1, 20)).resolves.toMatchObject({ kind: "listed", totalItems: 0 });
        await expect(favorites.set(owner, productId, false)).resolves.toEqual({ kind: "updated", liked: false });
    });

    it("stores one review per customer/product and isolates the customer ID from request data", async () => {
        const results = await Promise.all([
            service.create(owner, { productId, rating: 5, comment: "  Tốt  " }),
            service.create(owner, { productId, rating: 4, comment: "Khác" }),
        ]);
        expect(results.map((result) => result.kind).sort()).toEqual(["already_reviewed", "created"]);
        const persisted = await sequelize.query<{ id: string; customerId: string; rating: number; reviewText: string }>(
            "SELECT id, customer_id AS \"customerId\", rating, review_text AS \"reviewText\" FROM reviews WHERE product_id = ?",
            { replacements: [productId], type: QueryTypes.SELECT },
        );
        expect(persisted).toHaveLength(1);
        expect(persisted[0]?.customerId).toBe(owner.customerId);
        expect(["Tốt", "Khác"]).toContain(persisted[0]?.reviewText);
        const another = await service.create(other, { productId, rating: 3, comment: "Ổn" });
        expect(another.kind).toBe("created");
        const count = await one<{ total: number }>("SELECT COUNT(*) AS total FROM reviews WHERE product_id = ?", [productId]);
        expect(Number(count.total)).toBe(2);
    });

    it("rejects a missing product without creating a review", async () => {
        await expect(service.create(owner, {
            productId: "9223372036854775807", rating: 5, comment: "Không tồn tại",
        })).resolves.toEqual({ kind: "product_not_found" });
        const count = await one<{ total: number }>("SELECT COUNT(*) AS total FROM reviews WHERE customer_id = ?", [owner.customerId]);
        expect(Number(count.total)).toBe(0);
    });

    it("lists reviews in stable pages without leaking customer or account IDs", async () => {
        const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
        await sequelize.query(
            `INSERT INTO accounts
             (email, username, password_hash, status, email_verified_at, last_login_at, created_at, updated_at)
             VALUES (?, ?, NULL, 'active', statement_timestamp(), NULL, statement_timestamp(), statement_timestamp())`,
            { replacements: [`review-${suffix}@example.test`, `reviewer_${suffix}`] },
        );
        const accountId = (await one<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [`review-${suffix}@example.test`])).id;
        await sequelize.query("UPDATE customers SET account_id = ? WHERE id = ?", {
            replacements: [accountId, owner.customerId],
        });
        await service.create(owner, { productId, rating: 5, comment: "Một" });
        await service.create(other, { productId, rating: 4, comment: "Hai" });
        await sequelize.query("UPDATE reviews SET created_at = '2026-01-01 00:00:00' WHERE product_id = ?", {
            replacements: [productId],
        });
        const first = await queryService.listByProductId(happyshop, productId, { page: 1, limit: 1 });
        const second = await queryService.listByProductId(happyshop, productId, { page: 2, limit: 1 });
        expect(first).toMatchObject({ kind: "reviews", page: { totalItems: 2, totalPages: 2, limit: 1 } });
        expect(second).toMatchObject({ kind: "reviews", page: { totalItems: 2, totalPages: 2, limit: 1 } });
        if (first.kind !== "reviews" || second.kind !== "reviews") return;
        expect(BigInt(first.page.items[0]!.id)).toBeGreaterThan(BigInt(second.page.items[0]!.id));
        expect([first.page.items[0]?.authorUsername, second.page.items[0]?.authorUsername])
            .toEqual(expect.arrayContaining([`reviewer_${suffix}`, null]));
        expect(first.page.items[0]).not.toHaveProperty("customerId");
        expect(first.page.items[0]).not.toHaveProperty("accountId");
        const empty = await queryService.listByProductId(happyshop, "9223372036854775807");
        expect(empty).toMatchObject({ kind: "reviews", page: { items: [], totalItems: 0 } });
    });
});
