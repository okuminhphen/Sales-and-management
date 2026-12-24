import { randomUUID } from "node:crypto";
import express from "express";
import { QueryTypes, type Sequelize } from "sequelize";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import { BehaviorV2Service } from "../../src/modules/communication-ai/application/behavior-v2.service.js";
import { ConversationHandoffV2Service } from "../../src/modules/communication-ai/application/conversation-handoff-v2.service.js";
import { ConversationMessageV2Service } from "../../src/modules/communication-ai/application/conversation-message-v2.service.js";
import { ConversationV2Service } from "../../src/modules/communication-ai/application/conversation-v2.service.js";
import { FavoritesV2Service } from "../../src/modules/communication-ai/application/favorites-v2.service.js";
import { NotificationV2Service } from "../../src/modules/communication-ai/application/notification-v2.service.js";
import { SequelizeBehaviorV2Repository } from "../../src/modules/communication-ai/persistence/behavior-v2.repository.js";
import { SequelizeConversationHandoffV2Repository } from "../../src/modules/communication-ai/persistence/conversation-handoff-v2.repository.js";
import { SequelizeConversationMessageV2Repository } from "../../src/modules/communication-ai/persistence/conversation-message-v2.repository.js";
import { SequelizeConversationOpenV2Repository } from "../../src/modules/communication-ai/persistence/conversation-v2.repository.js";
import { SequelizeFavoritesV2Repository } from "../../src/modules/communication-ai/persistence/favorites-v2.repository.js";
import { SequelizeNotificationV2Repository } from "../../src/modules/communication-ai/persistence/notification-v2.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { OwnReviewV2Service } from "../../src/modules/review/application/own-review-v2.service.js";
import { ReviewCommandV2Service } from "../../src/modules/review/application/review-command-v2.service.js";
import { ReviewQueryV2Service } from "../../src/modules/review/application/review-query-v2.service.js";
import { createReviewV2Router } from "../../src/modules/review/interfaces/http/review-v2.routes.js";
import { SequelizeOwnReviewV2Repository } from "../../src/modules/review/persistence/own-review-v2.repository.js";
import { SequelizeReviewCommandV2Repository } from "../../src/modules/review/persistence/review-command-v2.repository.js";
import { SequelizeReviewQueryV2Repository } from "../../src/modules/review/persistence/review-query-v2.repository.js";
import { createStoreScopeResolver } from "../../src/modules/stores/persistence/legacy-store.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { joinTestShop, need, openTestBuyer, openTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

type Side = { owner: V2AccessContext; buyer: V2AccessContext; shop: StockedShop };
const tables = ["reviews", "customer_product_stats", "behavior_events", "conversations", "messages", "conversation_events", "notifications"];
const kind = (value: string) => ({ kind: value });
const eid = serializeEntityId;

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Reviews, favorites, chats and notifications of two shops on PostgreSQL", () => {
    let db: Sequelize;
    let persistence: V2Persistence;
    let size: string;
    /** One buyer in two shops. */
    let a: Side, b: Side;
    let notifications: NotificationV2Service, opening: ConversationV2Service;
    let messages: ConversationMessageV2Service, handoffs: ConversationHandoffV2Service;
    let reviews: ReviewCommandV2Service, ownReviews: OwnReviewV2Service, publicReviews: ReviewQueryV2Service;
    let favorites: FavoritesV2Service, behavior: BehaviorV2Service;

    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const rows = <T extends object>(sql: string, replacements: unknown[] = []) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const snapshot = async () => Promise.all([a, b].flatMap(({ owner }) => tables.map((table) =>
        rows(`SELECT * FROM ${table} WHERE store_id = ? ORDER BY id`, [owner.storeId]))));
    const counts = async (side: Side, ...names: string[]) => Promise.all(names.map(async (table) =>
        Number((await rows<{ n: string }>(`SELECT COUNT(*) AS n FROM ${table} WHERE store_id = ?`, [side.owner.storeId]))[0]!.n)));
    const notify = async (side: Side, title: string) => (await rows<{ id: string }>(`INSERT INTO notifications
        (store_id, recipient_account_id, type, title, content, created_at) VALUES (?, ?, 'system', ?, 'Test', statement_timestamp())
        RETURNING id`, [side.owner.storeId, side.buyer.accountId, title]))[0]!.id;
    const chat = async (side: Side) => {
        const opened = await opening.openOwn(side.buyer);
        if (opened.kind !== "conversation") throw new Error(`Fixture failed: ${opened.kind}`);
        return opened.conversation.id;
    };
    const review = (side: Side, productId = side.shop.product) =>
        reviews.create(side.buyer, { productId, rating: 5, comment: "Đẹp" });

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        await seedV2Database(db, { email: `engagement-admin-${randomUUID()}@example.test`, password: "scope-admin-password-123" });
        size = (await rows<{ id: string }>(`INSERT INTO sizes (name, created_at, updated_at)
            VALUES (?, statement_timestamp(), statement_timestamp()) RETURNING id`, [`size-${randomUUID()}`]))[0]!.id;
        notifications = new NotificationV2Service({ repository: new SequelizeNotificationV2Repository(persistence) });
        opening = new ConversationV2Service({ repository: new SequelizeConversationOpenV2Repository(persistence) });
        messages = new ConversationMessageV2Service({ repository: new SequelizeConversationMessageV2Repository(persistence) });
        handoffs = new ConversationHandoffV2Service({ repository: new SequelizeConversationHandoffV2Repository(persistence) });
        reviews = new ReviewCommandV2Service({ repository: new SequelizeReviewCommandV2Repository(persistence) });
        ownReviews = new OwnReviewV2Service(new SequelizeOwnReviewV2Repository(persistence));
        publicReviews = new ReviewQueryV2Service({ repository: new SequelizeReviewQueryV2Repository(persistence) });
        favorites = new FavoritesV2Service(new SequelizeFavoritesV2Repository(persistence));
        behavior = new BehaviorV2Service(new SequelizeBehaviorV2Repository(persistence));
    }, 60_000);
    beforeEach(async () => {
        const lan = await openTestBuyer(persistence);
        const open = async (): Promise<Side> => {
            const owner = await openTestShop(persistence);
            return { owner, shop: await stockTestShop(persistence, owner, { size, price: "100.0000", suffix }),
                buyer: await joinTestShop(persistence, lan, owner.storeId) };
        };
        a = await open();
        b = await open();
    }, 30_000);
    afterAll(async () => db?.close());

    it("shows an account only the notifications of the shop it is in", async () => {
        const mine = await notify(a, "Mây 1");
        const theirs = [await notify(b, "Nếp 1"), await notify(b, "Nếp 2")];
        expect(await notifications.listOwn(a.buyer)).toMatchObject({ page: { notifications: [{ id: mine, title: "Mây 1" }] } });
        expect(await notifications.listOwn(b.buyer)).toMatchObject({ page: { notifications: [{ id: theirs[1] }, { id: theirs[0] }] } });
        expect(await notifications.countUnreadOwn(a.buyer)).toEqual({ kind: "unread_count", count: 1 });

        const before = await snapshot();
        expect(await notifications.markOwnRead(a.buyer, theirs[0])).toEqual(kind("notification_not_found"));
        expect(await snapshot()).toEqual(before);
        expect(await notifications.markOwnRead(b.buyer, theirs[0])).toEqual(kind("marked"));
        expect(await notifications.countUnreadOwn(b.buyer)).toEqual({ kind: "unread_count", count: 1 });
    });

    it("keeps one chat per shop, even when both reuse the same keys", async () => {
        const keys = { clientMessageId: randomUUID(), commandKey: randomUUID() };
        for (const [side, content] of [[a, "Chào Mây"], [b, "Chào Nếp"]] as const) {
            const conversationId = await chat(side);
            expect(await chat(side)).toBe(conversationId);
            const send = { conversationId, clientMessageId: keys.clientMessageId, content };
            expect(await messages.sendOwn(side.buyer, send)).toMatchObject({ kind: "message", replayed: false });
            expect(await messages.sendOwn(side.buyer, send)).toMatchObject({ kind: "message", replayed: true });
            expect(await messages.listOwn(side.buyer, conversationId)).toMatchObject({ page: { messages: [{ content }] } });
            const ask = { conversationId, commandKey: keys.commandKey, expectedVersion: "0" };
            expect(await handoffs.requestHumanOwn(side.buyer, ask)).toMatchObject({ kind: "handoff_requested", replayed: false });
            expect(await handoffs.requestHumanOwn(side.buyer, ask)).toMatchObject({ kind: "handoff_requested", replayed: true });
            expect(await counts(side, "conversations", "messages", "conversation_events")).toEqual([1, 1, 2]);
        }
    });

    it("reaches no chat of another shop", async () => {
        const conversationId = eid(await chat(b));
        const before = await snapshot();
        expect(await messages.listOwn(a.buyer, conversationId)).toEqual(kind("conversation_not_found"));
        expect(await messages.sendOwn(a.buyer, { conversationId, clientMessageId: "m", content: "Hi" })).toEqual(kind("conversation_not_found"));
        expect(await handoffs.requestHumanOwn(a.buyer, { conversationId, commandKey: "h", expectedVersion: "0" }))
            .toEqual(kind("conversation_not_found"));

        // The customer id of the other shop opens nothing either.
        const foreign = { accountId: eid(b.buyer.accountId), customerId: eid(b.buyer.customerId), conversationId };
        const chats = new SequelizeConversationMessageV2Repository(persistence);
        expect(await new SequelizeConversationOpenV2Repository(persistence).openOrGetActive(a.owner, foreign)).toEqual(kind("customer_unavailable"));
        expect(await chats.listCustomerMessages(a.owner, { ...foreign, beforeSeq: null, limit: 10 })).toEqual(kind("conversation_not_found"));
        expect(await chats.sendCustomerMessage(a.owner, { ...foreign, dedupKey: "m", content: "Hi" })).toEqual(kind("conversation_not_found"));
        expect(await new SequelizeConversationHandoffV2Repository(persistence).requestCustomerHandoff(a.owner,
            { ...foreign, commandKey: "h", expectedVersion: "0" })).toEqual(kind("conversation_not_found"));
        expect(await snapshot()).toEqual(before);
    });

    it("keeps reviews inside the shop that sells the product", async () => {
        const ids: string[] = [];
        for (const side of [a, b]) {
            const created = await review(side);
            expect(created).toMatchObject(kind("created"));
            ids.push(need(created, "reviewId"));
            expect(await review(side)).toEqual(kind("already_reviewed"));
            expect(await counts(side, "reviews")).toEqual([1]);
            expect(await publicReviews.listByProductId(side.owner, side.shop.product)).toMatchObject({ page: { totalItems: 1, items: [{ rating: 5 }] } });
        }
        const before = await snapshot();
        expect(await publicReviews.listByProductId(a.owner, b.shop.product)).toMatchObject({ page: { totalItems: 0, items: [] } });
        expect(await review(a, b.shop.product)).toEqual(kind("product_not_found"));

        const edit = { rating: 1, comment: "Tệ" };
        // A context that mixes the shop of A with the customer id of B still reaches nothing.
        for (const context of [a.buyer, { ...a.buyer, customerId: b.buyer.customerId }]) {
            expect(await ownReviews.execute(context, "read", b.shop.product)).toEqual({ kind: "read", review: null });
            expect(await ownReviews.execute(context, "update", ids[1], edit)).toEqual(kind("not_found"));
            expect(await ownReviews.execute(context, "delete", ids[1])).toEqual(kind("not_found"));
        }
        expect(await snapshot()).toEqual(before);

        expect(await ownReviews.execute(b.buyer, "update", ids[1], edit)).toEqual(kind("changed"));
        expect(await ownReviews.execute(b.buyer, "read", b.shop.product)).toMatchObject({ review: { rating: 1 } });
        expect(await ownReviews.execute(b.buyer, "delete", ids[1])).toEqual(kind("changed"));
        expect([await counts(a, "reviews"), await counts(b, "reviews")]).toEqual([[1], [0]]);
    });

    it("counts views and favorites per shop", async () => {
        for (const side of [a, b]) {
            const { product } = side.shop;
            expect(await behavior.recordView(side.buyer, product)).toEqual(kind("view_recorded"));
            expect(await behavior.toggleLike(side.buyer, product)).toEqual({ kind: "like_status", isLiked: true });
            expect(await favorites.set(side.buyer, product, false)).toEqual({ kind: "updated", liked: false });
            expect(await favorites.set(side.buyer, product, true)).toEqual({ kind: "updated", liked: true });
            expect(await behavior.getLikeStatus(side.buyer, product)).toEqual({ kind: "like_status", isLiked: true });
            expect(await favorites.list(side.buyer, 1, 10)).toMatchObject({ totalItems: 1, items: [{ id: product }] });
            expect(await counts(side, "customer_product_stats", "behavior_events")).toEqual([1, 4]);
        }
        const before = await snapshot();
        const missing = kind("product_not_found");
        for (const context of [a.buyer, { ...a.buyer, customerId: b.buyer.customerId }]) {
            expect(await behavior.recordView(context, b.shop.product)).toEqual(missing);
            expect(await behavior.toggleLike(context, b.shop.product)).toEqual(missing);
            expect(await behavior.getLikeStatus(context, b.shop.product)).toEqual(missing);
            expect(await favorites.set(context, b.shop.product, false)).toEqual(kind("not_found"));
        }
        // A customer of another shop cannot react to a product of this one.
        const stranger = { ...a.buyer, customerId: b.buyer.customerId };
        expect(await behavior.recordView(stranger, a.shop.product)).toEqual(missing);
        expect(await favorites.set(stranger, a.shop.product, true)).toEqual(kind("not_found"));
        expect(await favorites.list(stranger, 1, 10)).toMatchObject({ totalItems: 0, items: [] });
        expect(await snapshot()).toEqual(before);
    });

    it("writes the first view and the first favorite into the shop", async () => {
        expect(await behavior.toggleLike(a.buyer, a.shop.product)).toMatchObject({ isLiked: true });
        expect(await favorites.set(b.buyer, b.shop.product, true)).toMatchObject({ liked: true });
        for (const side of [a, b]) expect(await counts(side, "customer_product_stats", "behavior_events")).toEqual([1, 1]);
    });

    it("serves the public reviews of happyshop only and hides them when the shop is unknown", async () => {
        await review(b);
        const app = (store: ReturnType<typeof createStoreScopeResolver>) => express().use(createReviewV2Router({
            auth: (_request, response) => { response.sendStatus(401); }, command: reviews, query: publicReviews, store }));
        const path = `/review/product/${b.shop.product}`;
        const listed = await request(app(createStoreScopeResolver(persistence))).get(path).expect(200);
        expect(listed.body).toMatchObject({ DT: [], pagination: { totalItems: 0 } });
        const inShop = await request(app(async () => b.owner)).get(path).expect(200);
        expect(inShop.body).toMatchObject({ DT: [{ rating: 5 }], pagination: { totalItems: 1 } });
        const unknown = await request(app(async () => { throw new Error("No shop."); })).get(path).expect(503);
        expect(unknown.body).toEqual({ EM: "Review service unavailable", EC: -1, DT: [] });
    });
});
