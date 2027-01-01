import { randomUUID } from "node:crypto";
import { Router, type Express } from "express";
import { QueryTypes, type Sequelize } from "sequelize";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import { CatalogMediaCleanupV2Worker } from "../../src/modules/catalog/application/catalog-media-cleanup-v2.worker.js";
import { SequelizeCatalogMediaCleanupV2Repository } from "../../src/modules/catalog/persistence/catalog-media-cleanup-v2.repository.js";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { createV2AuthMiddleware } from "../../src/modules/identity-access/interfaces/http/v2-auth.middleware.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { createPlatformRouter } from "../../src/modules/stores/interfaces/http/platform.routes.js";
import { createShopRouter } from "../../src/modules/stores/interfaces/http/shop.routes.js";
import { createStudioRouter } from "../../src/modules/stores/interfaces/http/studio.routes.js";
import { createOpenShopFinder, createShopPageReader } from "../../src/modules/stores/persistence/open-shop.repository.js";
import { StudioRepository } from "../../src/modules/stores/persistence/studio.repository.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { joinTestShop, openTestShop, stockTestShop } from "./support/testShop.js";

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Publishing a shop on PostgreSQL", () => {
    let db: Sequelize, persistence: V2Persistence, app: Express, admin: string;
    let owner: V2AccessContext, other: V2AccessContext, slug: string;

    const upload = vi.fn<CatalogMediaProvider["upload"]>(async (_, publicId) =>
        ({ kind: "uploaded", asset: { publicId, url: "https://cdn.example.test/" + publicId } }));
    const media: CatalogMediaProvider = { upload, delete: vi.fn(async () => ({ kind: "deleted" as const })) };
    const rows = <T extends object>(sql: string, replacements: unknown[] = []) => db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const run = (sql: string, replacements: unknown[] = []) => db.query(sql, { replacements });
    const bearer = (accountId: string) => `Bearer ${signV2AccessToken({ version: 2, accountId, customerId: null, employeeId: null,
        roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`;
    const at = (path = "", shop = owner) => `/api/v1/stores/${shop.storeId}/storefront${path}`;
    const read = async (shop = owner) => (await request(app).get(at("", shop)).set("Authorization", bearer(shop.accountId)).expect(200)).body.data;
    const send = (path: string, body: object, { as = owner.accountId, key = randomUUID() as string, method = path === "/draft" ? "put" as const : "post" as const } = {}) =>
        request(app)[method](at(path)).set("Authorization", bearer(as)).set("Idempotency-Key", key).send(body);
    const platform = (action: "suspend" | "resume", body: object = { reason: "policy" }, as = admin) => request(app)
        .post(`/api/v1/platform/stores/${owner.storeId}/${action}`).set("Authorization", bearer(as)).set("Idempotency-Key", randomUUID()).send(body);
    const visit = () => request(app).get(`/api/v1/shops/${slug}`);
    const events = async () => (await rows<{ type: string }>("SELECT event_type AS type FROM outbox_events WHERE store_id = ? AND event_type LIKE 'store%' ORDER BY id",
        [owner.storeId])).map(({ type }) => type);
    const publish = async () => { const { version, draftRevisionId } = await read(); return send("/publish", { expectedVersion: version, revisionId: draftRevisionId }); };
    /** Saves a page with this title and answers what was saved. */
    const write = async (title: string, home: object[] = []) => {
        const { version, config } = await read();
        return (await send("/draft", { expectedVersion: version, config: { ...config, home: [{ type: "hero", style: "plain", title }, ...home] } }).expect(200)).body.data;
    };
    const title = async () => (await visit().expect(200)).body.data.page.home[0].title;

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        const email = `platform-${randomUUID()}@example.test`;
        await seedV2Database(db, { email, password: randomUUID() });
        admin = (await rows<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [email]))[0]!.id;
        const auth = createV2AuthMiddleware({ accessContexts: new SequelizeV2AccessContextRepository(persistence) });
        const api = Router(), studio = new StudioRepository(persistence);
        api.use(createStudioRouter(auth, studio, media));
        api.use(createPlatformRouter(auth, studio));
        api.use(createShopRouter(createOpenShopFinder(persistence), createShopPageReader(persistence), Router()));
        app = createApp({ apiRouter: api });
    }, 60_000);
    beforeEach(async () => {
        upload.mockClear();
        vi.mocked(media.delete).mockClear();
        [owner, other] = [await openTestShop(persistence), await openTestShop(persistence)];
        // Everybody signs up as a customer of happyshop first.
        await run(`INSERT INTO account_roles (account_id, role_id, scope_type, scope_key, assigned_at)
            SELECT a.id, r.id, 'global', 'GLOBAL', statement_timestamp() FROM accounts a CROSS JOIN roles r
            WHERE a.id IN (?) AND r.code = 'CUSTOMER'`, [[owner.accountId, other.accountId]]);
        for (const { accountId } of [owner, other]) await joinTestShop(persistence, accountId, "1");
        slug = (await rows<{ slug: string }>("SELECT slug FROM stores WHERE id = ?", [owner.storeId]))[0]!.slug;
    }, 30_000);
    afterEach(() => { db.removeHook("beforeQuery", "failure"); });
    afterAll(async () => db?.close());

    const stock = () => stockTestShop(persistence, owner, { price: "100.0000", suffix: randomUUID().slice(0, 8).toUpperCase() });

    const photo = (key: string, shop = owner, bytes: number[] | Buffer = [255, 216, 255, 1], as = shop.accountId) =>
        request(app).post(at("/assets", shop)).set("Authorization", bearer(as)).set("Idempotency-Key", key)
            .attach("image", Buffer.from(bytes), { filename: "private.jpg", contentType: "image/jpeg" });
    const list = (shop = owner, as = shop.accountId) => request(app).get(at("/assets", shop)).set("Authorization", bearer(as));

    const remove = (id: string, as = owner.accountId) => request(app).delete(at("/assets/" + id)).set("Authorization", bearer(as));

    it("accepts the documented 5 MiB maximum, rejecting only larger photos before upload", async () => {
        const jpeg = (size: number) => {
            const bytes = Buffer.alloc(size);
            bytes.set([255, 216, 255, 1]);
            return bytes;
        };
        const mib = 1024 * 1024;
        await photo("medium", owner, jpeg(2 * mib)).expect(201);
        await photo("maximum", owner, jpeg(5 * mib)).expect(201);
        expect((await photo("over", owner, jpeg(5 * mib + 1)).expect(400)).body.error.code).toBe("PHOTO_TOO_LARGE");
        expect(upload).toHaveBeenCalledTimes(2);
    });

    it("removes an unused photo once, forgets no upload key and delegates deletion to the worker", async () => {
        const mine = (await photo("mine").expect(201)).body.data;
        const theirs = (await photo("mine", other).expect(201)).body.data;
        const key = upload.mock.calls[0]![1];
        await remove(mine.id, other.accountId).expect(404);
        const deleted = (await remove(mine.id).expect(200)).body;
        expect(deleted).toEqual({ data: null });
        for (const id of [mine.id, theirs.id, "999999999"]) expect((await remove(id).expect(200)).body).toEqual(deleted);
        expect((await list()).body.data).toEqual([]);
        expect((await list(other)).body.data).toEqual([theirs]);
        expect((await photo("mine").expect(409)).body.error.code).toBe("PHOTO_DELETED");
        expect(upload).toHaveBeenCalledTimes(2);
        expect(media.delete).not.toHaveBeenCalled();
        const worker = new CatalogMediaCleanupV2Worker({ repository: new SequelizeCatalogMediaCleanupV2Repository(persistence), mediaProvider: media });
        while (await worker.runOnce()) { /* drain due jobs */ }
        expect(vi.mocked(media.delete).mock.calls.filter(([id]) => id === key)).toHaveLength(1);
    });

    it("rolls back removal when the cleanup job cannot be recorded", async () => {
        const mine = (await photo("keep").expect(201)).body.data;
        db.addHook("beforeQuery", "failure", ({ type }) => {
            if (type === QueryTypes.INSERT) throw new Error("outbox unavailable");
        });
        await remove(mine.id).expect(503);
        db.removeHook("beforeQuery", "failure");
        expect((await list()).body.data).toEqual([mine]);
        expect((await photo("keep").expect(201)).body.data).toEqual(mine);
        expect(media.delete).not.toHaveBeenCalled();
    });

    it("protects exact IDs in drafts, published pages and historical revisions", async () => {
        await stock();
        for (const id of ["1", "12"]) await run("INSERT INTO store_assets (store_id, id, provider_key, url, created_at) VALUES (?, ?, ?, ?, now())",
            [owner.storeId, id, "fixture-" + id, "https://example.test/" + id]);
        await write("Nhà", [{ type: "story", title: "Nếp", text: "Gỗ", imageAssetId: "12" }]);
        await remove("1").expect(200);
        expect((await list()).body.data).toEqual([expect.objectContaining({ id: "12" })]);
        const blocked = async () => expect((await remove("12").expect(409)).body.error.code).toBe("PHOTO_IN_USE");
        await blocked();
        expect((await publish()).status).toBe(200);
        await write("Mới");
        await blocked();
        expect((await publish()).status).toBe(200);
        await blocked();
    });

    it("serializes removal and saving the same photo", async () => {
        const { id } = (await photo("race").expect(201)).body.data;
        const { version, config } = await read();
        const home = [{ type: "hero", style: "photo", title: "Góc nhà", imageAssetId: id }];
        const [save, deletion] = await Promise.all([send("/draft", { expectedVersion: version, config: { ...config, home } }), remove(id)]);
        expect([[200, 409], [400, 200]]).toContainEqual([save.status, deletion.status]);
        expect((await list()).body.data).toHaveLength(save.status === 200 ? 1 : 0);
        expect((await read()).config.home[0].imageAssetId).toBe(save.status === 200 ? id : undefined);
    });

    it("scopes uploads, live images, saved descriptions and restoration to one shop", async () => {
        await stock();
        const mine = (await photo("same").expect(201)).body.data;
        const theirs = (await photo("same", other).expect(201)).body.data;
        expect(mine.url).toMatch(/shop-photos\//);
        expect((await list().expect(200)).body.data).toEqual([mine]);
        expect((await list(other).expect(200)).body.data).toEqual([theirs]);
        const { config, version } = await read();
        const save = (imageAssetId: string) => send("/draft", { expectedVersion: version, config: { ...config, home: [
            { type: "hero", title: "Góc nhà", style: "photo", imageAssetId, imageAlt: "Bàn gỗ" },
            { type: "story", title: "Nếp", text: "Chuyện nhà", imageAssetId, imageAlt: "Xưởng mộc" },
        ] } });
        const denied = (await save(theirs.id).expect(400)).body.error.details;
        expect(denied).toEqual((await save("999999999").expect(400)).body.error.details);
        expect(denied[1]).toEqual({ path: ["config", "home", 1, "imageAssetId"], code: "not_in_shop" });
        const first = (await save(mine.id).expect(200)).body.data;
        const savedDraft = await read();
        expect(savedDraft.arrangements.hero.home[0]).toMatchObject({ imageAssetId: mine.id, imageAlt: "Bàn gỗ" });
        expect((await request(app).get(at(`/revisions/${first.draftRevisionId}/preview`))
            .set("Authorization", bearer(owner.accountId)).expect(200)).body.data.page.images).toEqual({ [mine.id]: mine.url });
        await photo("unused").expect(201);
        expect((await publish()).status).toBe(200);
        expect((await visit()).body.data.page.images).toEqual({ [mine.id]: mine.url });
        await write("Không ảnh");
        await publish();
        expect((await visit()).body.data.page.images).toBeUndefined();
        await send("/restore", { expectedVersion: (await read()).version, revisionId: first.draftRevisionId }).expect(200);
        expect((await read()).config.home[1]).toMatchObject({ imageAlt: "Xưởng mộc", imageAssetId: mine.id });
        expect((await publish()).status).toBe(200);
        expect((await visit()).body.data.page.images).toEqual({ [mine.id]: mine.url });
        await run("UPDATE storefront_revisions SET config = jsonb_set(config, '{home,0,imageAssetId}', to_jsonb(?::text)) WHERE store_id = ? AND id = ?",
            [theirs.id, owner.storeId, (await read()).draftRevisionId]);
        expect((await publish()).body.error).toMatchObject({ code: "NOT_READY", details: [{ path: ["home", 0, "imageAssetId"], code: "MISSING_REFERENCE" }] });
    });

    it("checks ownership before parsing, validates bytes and checks ownership again after upload", async () => {
        await list(owner, other.accountId).expect(404);
        await photo("bad", owner, [1], other.accountId).expect(404);
        await photo("bad", owner, [1]).expect(400);
        const wrong = (contentType: string, size: number) => request(app).post(at("/assets")).set("Authorization", bearer(owner.accountId))
            .set("Idempotency-Key", randomUUID()).attach("image", Buffer.alloc(size), { filename: "image", contentType });
        expect((await wrong("image/svg+xml", 32).expect(400)).body.error.code).toBe("INVALID_PHOTO");
        expect((await wrong("image/png", 5 * 1024 * 1024 + 1).expect(400)).body.error.code).toBe("PHOTO_TOO_LARGE");
        expect(upload).not.toHaveBeenCalled();
        upload.mockImplementationOnce(async (_, publicId) => {
            await run("UPDATE stores SET owner_account_id = ? WHERE id = ?", [other.accountId, owner.storeId]);
            return { kind: "uploaded", asset: { publicId, url: "https://example.test/a" } };
        });
        await photo("revoked").expect(404);
        await list().expect(404);
        expect((await list(owner, other.accountId)).body.data).toEqual([]);
    });

    it("serializes duplicate commands and concurrent uploads at the last place", async () => {
        const pair = await Promise.all([photo("double"), photo("double")]);
        expect(pair.map(result => result.status)).toEqual([201, 201]);
        expect(pair[1].body).toEqual(pair[0].body);
        expect(upload).toHaveBeenCalledTimes(1);
        await photo("double", owner, [255, 216, 255, 2]).expect(409);
        await run(`INSERT INTO store_assets (store_id, provider_key, url, created_at)
            SELECT ?, 'fixture-' || n, 'https://example.test/' || n, now() FROM generate_series(1,98) n`, [owner.storeId]);
        const last = await Promise.all([photo("one"), photo("two")]);
        expect(last.map(result => result.status).sort()).toEqual([201, 409]);
        expect(last.find(result => result.status === 409)?.body.error.code).toBe("PHOTO_LIMIT");
        expect((await list()).body.data).toHaveLength(100);
        await photo("double").expect(201);
        await remove(pair[0].body.data.id).expect(200);
        expect((await photo("double").expect(409)).body.error.code).toBe("PHOTO_DELETED");
        await photo("replacement").expect(201);
        expect((await list()).body.data).toHaveLength(100);
        await photo("one", other).expect(201);
    });

    it("retries an interrupted deletion once while keeping another shop's photo", async () => {
        const saved = (await photo("keep-in-other", other).expect(201)).body.data;
        const removed = (await photo("delete-in-mine").expect(201)).body.data;
        const publicId = upload.mock.calls[1]![1];
        const keptId = upload.mock.calls[0]![1];
        await remove(removed.id).expect(200);
        let attempts = 0, touchedOther = false;
        const worker = new CatalogMediaCleanupV2Worker({
            repository: new SequelizeCatalogMediaCleanupV2Repository(persistence),
            mediaProvider: { upload, delete: async id => {
                if (id === keptId) touchedOther = true;
                if (id === publicId && ++attempts === 1) throw new Error("temporary outage");
                return { kind: "not_found" };
            } },
        });
        while (await worker.runOnce()) { /* drain other due jobs */ }
        expect(attempts).toBe(1);
        await run(`UPDATE outbox_events SET locked_at = now() - interval '2 minutes'
            WHERE store_id = ? AND aggregate_id = ? AND published_at IS NULL`, [owner.storeId, publicId]);
        while (await worker.runOnce()) { /* retry after lease expiry */ }
        expect(attempts).toBe(2);
        expect(touchedOther).toBe(false);
        expect(await rows("SELECT id FROM outbox_events WHERE store_id = ? AND aggregate_id = ? AND published_at IS NULL",
            [owner.storeId, publicId])).toEqual([]);
        expect((await list(other)).body.data).toContainEqual(expect.objectContaining({ id: saved.id }));
    });

    it("cleans failed and interrupted uploads but never a committed photo", async () => {
        upload.mockResolvedValueOnce({ kind: "provider_error", message: "failed" });
        await photo("retry").expect(503);
        await photo("retry").expect(201);
        upload.mockImplementationOnce(async (_, publicId) => {
            db.addHook("beforeQuery", "failure", ({ type }) => {
                if (type === QueryTypes.INSERT) throw new Error("lost after upload");
            });
            return { kind: "uploaded", asset: { publicId, url: "https://example.test/lost" } };
        });
        await photo("crash").expect(503);
        db.removeHook("beforeQuery", "failure");
        const interrupted = upload.mock.calls[2]![1];
        const abandoned = upload.mock.calls[0]![1];
        const saved = upload.mock.calls[1]![1];
        await run("UPDATE outbox_events SET created_at = now() - interval '10 minutes' WHERE store_id = ? AND aggregate_id IN (?)", [owner.storeId, [abandoned, saved, interrupted]]);
        // Even after a long provider outage a photo must remain eligible for cleanup.
        await run("UPDATE outbox_events SET attempts = 20 WHERE store_id = ? AND aggregate_id = ?", [owner.storeId, abandoned]);
        // Simulate a stale duplicate job that points at a committed photo.
        await run("UPDATE outbox_events SET published_at = NULL WHERE store_id = ? AND aggregate_id = ?", [owner.storeId, saved]);
        const worker = new CatalogMediaCleanupV2Worker({ repository: new SequelizeCatalogMediaCleanupV2Repository(persistence), mediaProvider: media });
        // A prior test may have left other jobs due on the shared database.
        while (await worker.runOnce()) { /* drain due reservations */ }
        expect(media.delete).toHaveBeenCalledWith(interrupted);
        expect(media.delete).toHaveBeenCalledWith(abandoned);
        expect(media.delete).not.toHaveBeenCalledWith(saved);
    });

    it("reads a starter saved as version 1 as a page of version 2, with every arrangement of the solution", async () => {
        const draft = await read();
        expect(draft).toMatchObject({ storeId: owner.storeId, slug, name: "Nếp", status: "active", industryCode: "furniture", version: "1", liveRevisionId: null,
            config: { schemaVersion: 2, palette: "cream", home: [{ type: "hero", title: "Một góc để trở về" }, { type: "finder" }, { type: "products" }] },
            todo: [{ code: "PICKUP_BRANCH", path: [] }, { code: "STOCKED_PRODUCT", path: [] }],
            history: [{ revisionId: draft.draftRevisionId, source: "initial", createdAt: expect.any(String) }] });
        expect(draft.fields).toContainEqual({ code: "widthCm", label: "Rộng" });
        expect(draft.kinds).toEqual([]);
        expect(Object.keys(draft.arrangements)).toEqual(["hero", "categories", "list"]);
        for (const page of Object.values(draft.arrangements)) {
            expect(page).toMatchObject({ palette: "cream" });
            expect((page as { home: object[] }).home[0]).toMatchObject({ type: "hero", title: "Một góc để trở về" });
        }
        await send("/draft", { expectedVersion: "1", config: { schemaVersion: 1, palette: "rose", layout: "hero", headline: "Cũ" } }).expect(400);
    });

    it.each(["fashion", "electronics", "furniture", "general"] as const)("opens a %s shop with each arrangement, without any AI (F1)", async (solution) => {
        const shop = await openTestShop(persistence, solution);
        await run(`INSERT INTO account_roles (account_id, role_id, scope_type, scope_key, assigned_at)
            SELECT ?, id, 'global', 'GLOBAL', statement_timestamp() FROM roles WHERE code = 'CUSTOMER'`, [shop.accountId]);
        await joinTestShop(persistence, shop.accountId, "1");
        await stockTestShop(persistence, shop, { price: "100.0000", suffix: randomUUID().slice(0, 8).toUpperCase() });
        const command = (method: "put" | "post", path: string, body: object) => request(app)[method](at(path, shop))
            .set("Authorization", bearer(shop.accountId)).set("Idempotency-Key", randomUUID()).send(body);
        for (const layout of ["hero", "categories", "list"]) {
            const { version, arrangements, slug: address } = await read(shop);
            const config = { ...arrangements[layout], palette: "blue" };
            const { version: next, draftRevisionId } = (await command("put", "/draft", { expectedVersion: version, config }).expect(200)).body.data;
            expect((await read(shop)).todo).toEqual([]);
            await command("post", "/publish", { expectedVersion: next, revisionId: draftRevisionId }).expect(200);
            expect((await request(app).get(`/api/v1/shops/${address}`).expect(200)).body.data.page).toEqual(config);
        }
    });

    it("refuses to open a shop until customers can collect something, and names what is missing", async () => {
        const missing = (await publish()).body;
        expect(missing.error).toMatchObject({ code: "NOT_READY", details: [{ code: "PICKUP_BRANCH", path: [] }, { code: "STOCKED_PRODUCT", path: [] }] });
        const { outlet, product, variant } = await stock();
        expect((await read()).todo).toEqual([]);
        const undo: [string, string, string][] = [
            ["UPDATE branches SET pickup_enabled = FALSE WHERE id = ?", "UPDATE branches SET pickup_enabled = TRUE WHERE id = ?", outlet],
            ["UPDATE products SET status = 'inactive' WHERE id = ?", "UPDATE products SET status = 'active' WHERE id = ?", product],
            ["UPDATE product_variants SET status = 'inactive' WHERE id = ?", "UPDATE product_variants SET status = 'active' WHERE id = ?", variant],
            ["UPDATE inventories SET stock = 0 WHERE product_variant_id = ?", "UPDATE inventories SET stock = 5 WHERE product_variant_id = ?", variant],
        ];
        for (const [index, [close, open, id]] of undo.entries()) {
            await run(`/* every shop: test */ ${close}`, [id]);
            expect((await read()).todo, close).toEqual(index === 0 ? [{ code: "PICKUP_BRANCH", path: [] }, { code: "STOCKED_PRODUCT", path: [] }] : [{ code: "STOCKED_PRODUCT", path: [] }]);
            await visit().expect(404);
            await run(`/* every shop: test */ ${open}`, [id]);
        }
        const done = (await publish()).body.data;
        expect(done).toEqual({ storeId: owner.storeId, slug, version: "2", liveRevisionId: expect.any(String) });
        await visit().expect(200);
        // Selling the last one never closes the shop.
        await run("/* every shop: test */ UPDATE inventories SET stock = 0 WHERE product_variant_id = ?", [variant]);
        await visit().expect(200);
        expect(await events()).toEqual(["store.created", "storefront.published"]);
    });

    it("keeps customers on the published page while the owner edits, and brings an old page back as a draft (F2, F3)", async () => {
        await stock();
        const first = await write("Bản một");
        await publish();
        await write("Bản hai");
        expect(await title()).toBe("Bản một");
        await publish();
        expect(await title()).toBe("Bản hai");

        const before = await read();
        const restored = (await send("/restore", { expectedVersion: before.version, revisionId: first.draftRevisionId }).expect(200)).body.data;
        expect(restored.draftRevisionId).not.toBe(first.draftRevisionId);
        const draft = await read();
        expect(draft).toMatchObject({ draftRevisionId: restored.draftRevisionId, liveRevisionId: before.liveRevisionId, config: { home: [{ title: "Bản một" }] } });
        expect(draft.history.map(({ source }: { source: string }) => source)).toEqual(["restore", "manual", "manual", "initial"]);
        expect(await title()).toBe("Bản hai");
        await publish();
        expect(await title()).toBe("Bản một");
    });

    it("lets one of two tabs win and replays a command that was sent twice", async () => {
        await stock();
        const { version, draftRevisionId, config } = await read();
        const command = { expectedVersion: version, revisionId: draftRevisionId }, key = randomUUID();
        const tabs = await Promise.all([send("/publish", command), send("/draft", { expectedVersion: version, config })]);
        expect(tabs.map(({ status }) => status).sort()).toEqual([200, 409]);
        expect(tabs.find(({ status }) => status === 409)!.body.error.code).toBe("STALE_DRAFT");

        const now = await read();
        const again = { expectedVersion: now.version, revisionId: now.draftRevisionId };
        const sent = await Promise.all([send("/publish", again, { key }), send("/publish", again, { key })]);
        expect(sent.map(({ status }) => status)).toEqual([200, 200]);
        expect(sent[1]!.body).toEqual(sent[0]!.body);
        expect((await send("/publish", { ...again, revisionId: "1" }, { key }).expect(409)).body.error.code).toBe("IDEMPOTENCY_CONFLICT");
        const later = await write("Mới hơn");
        // The version is right, but the page on screen is not the newest draft.
        expect((await send("/publish", { expectedVersion: later.version, revisionId: now.draftRevisionId }).expect(409)).body.error.code).toBe("STALE_DRAFT");
    });

    it("accepts only groups and products of the same shop, and names the block to fix", async () => {
        const mine = await stock();
        const theirs = await stockTestShop(persistence, other, { price: "100.0000", suffix: randomUUID().slice(0, 8).toUpperCase() });
        const group = async (shop: V2AccessContext) => (await rows<{ id: string }>("SELECT id FROM categories WHERE store_id = ? AND name = 'Ghế'", [shop.storeId])).at(-1)!.id;
        const [ours, foreign] = [await group(owner), await group(other)];
        const { version, config } = await read();
        const save = (home: object[]) => send("/draft", { expectedVersion: version, config: { ...config, home } });
        const refused = await save([
            { type: "hero", style: "plain", title: "Nếp", action: { label: "Xem", to: "product", productId: theirs.product } },
            { type: "categories", title: "Nhóm", style: "chips", categoryIds: [ours, foreign] },
            { type: "products", title: "Một nhóm", source: "category", categoryId: foreign, limit: 4 },
            { type: "products", title: "Chọn", source: "picked", productIds: [mine.product, theirs.product] },
            { type: "finder", title: "Theo phòng", field: "room", categoryId: foreign },
        ]).expect(400);
        expect(refused.body.error).toMatchObject({ code: "INVALID_INPUT", details: [
            { path: ["config", "home", 0, "action", "productId"], code: "not_in_shop" }, { path: ["config", "home", 1, "categoryIds", 1], code: "not_in_shop" },
            { path: ["config", "home", 2, "categoryId"], code: "not_in_shop" }, { path: ["config", "home", 3, "productIds", 1], code: "not_in_shop" },
            { path: ["config", "home", 4, "categoryId"], code: "not_in_shop" }] });
        expect((await save([{ type: "hero", style: "photo", title: "Nếp", imageAssetId: "5" }]).expect(400)).body.error.details)
            .toEqual([{ path: ["config", "home", 0, "imageAssetId"], code: "not_in_shop" }]);
        expect((await save([{ type: "script", title: "Nếp" }]).expect(400)).body.error.details[0].path).toEqual(["config", "home", 0, "type"]);

        const saved = (await save([{ type: "products", title: "Chọn", source: "picked", productIds: [mine.product] }]).expect(200)).body.data;
        // The group and the product may go away after the page was saved.
        await run("UPDATE storefront_revisions SET config = jsonb_set(config, '{home,0,productIds,0}', '\"999999\"') WHERE store_id = ? AND id = ?", [owner.storeId, saved.draftRevisionId]);
        expect((await read()).todo).toEqual([{ code: "MISSING_REFERENCE", path: ["home", 0, "productIds", 0] }]);
        expect((await publish()).body.error).toMatchObject({ code: "NOT_READY", details: [{ code: "MISSING_REFERENCE", path: ["home", 0, "productIds", 0] }] });
        const { version: now } = await read();
        await send("/restore", { expectedVersion: now, revisionId: saved.draftRevisionId }).expect(200);
    });

    it("takes a shop offline at once and keeps its draft and history (F4)", async () => {
        await stock();
        await write("Đang bán");
        await publish();
        const { version, history, draftRevisionId } = await read();
        expect((await send("/unpublish", { expectedVersion: "1" }).expect(409)).body.error.code).toBe("STALE_DRAFT");
        expect((await send("/unpublish", { expectedVersion: version }).expect(200)).body.data).toEqual({ storeId: owner.storeId, version: String(Number(version) + 1) });
        await visit().expect(404);
        expect(await read()).toMatchObject({ liveRevisionId: null, draftRevisionId, history });
        await publish();
        expect(await title()).toBe("Đang bán");
        expect(await events()).toEqual(["store.created", "storefront.published", "storefront.unpublished", "storefront.published"]);
    });

    it("shows any saved page to its owner only", async () => {
        await stock();
        const { draftRevisionId } = await write("Xem thử");
        const preview = (shop: V2AccessContext, revision: string, as = shop.accountId) => request(app).get(at(`/revisions/${revision}/preview`, shop)).set("Authorization", bearer(as));
        const seen = await preview(owner, draftRevisionId).expect(200);
        expect(seen.body.data).toMatchObject({ revisionId: draftRevisionId, name: "Nếp", slug, page: { schemaVersion: 2, home: [{ title: "Xem thử" }] } });
        expect(seen.headers["cache-control"]).toBe("private, no-store");
        expect((await preview(owner, draftRevisionId, other.accountId).expect(404)).body.error.code).toBe("STORE_NOT_FOUND");
        expect((await preview(other, draftRevisionId).expect(404)).body.error.code).toBe("REVISION_NOT_FOUND");
        for (const [path, body] of [["/publish", { expectedVersion: "2", revisionId: draftRevisionId }], ["/unpublish", { expectedVersion: "2" }],
            ["/restore", { expectedVersion: "2", revisionId: draftRevisionId }]] as const) {
            expect((await send(path, body, { as: other.accountId }).expect(404)).body.error.code).toBe("STORE_NOT_FOUND");
        }
        const theirs = await read(other);
        expect((await send("/restore", { expectedVersion: "2", revisionId: theirs.draftRevisionId }).expect(404)).body.error.code).toBe("REVISION_NOT_FOUND");
    });

    it("suspends one shop for a reason and leaves opening it again to the owner (S3)", async () => {
        await stock();
        await publish();
        for (const as of [owner.accountId, other.accountId]) await platform("suspend", { reason: "policy" }, as).expect(404);
        await platform("suspend", {}).expect(400);
        expect((await platform("suspend").expect(200)).body.data).toEqual({ storeId: owner.storeId, status: "suspended", version: "3" });
        await visit().expect(404);
        // Whoever bought here before still finds the shop, closed, to read their orders.
        await joinTestShop(persistence, other.accountId, owner.storeId);
        const { name } = (await rows<{ name: string }>("SELECT name FROM stores WHERE id = ?", [owner.storeId]))[0]!;
        expect((await visit().expect(200)).body.data).toEqual({ storeId: owner.storeId, slug, name, open: false, page: null });
        await run("DELETE FROM customers WHERE store_id = ?", [owner.storeId]);
        await request(app).get(at()).set("Authorization", bearer(owner.accountId)).expect(403);
        await send("/publish", { expectedVersion: "3", revisionId: "1" }).expect(403);
        // Asking again changes nothing.
        expect((await platform("suspend").expect(200)).body.data.version).toBe("3");
        expect((await platform("resume", { reason: "owner_request" }).expect(200)).body.data).toEqual({ storeId: owner.storeId, status: "active", version: "3" });
        await visit().expect(404);
        await publish();
        await visit().expect(200);
        expect(await events()).toEqual(["store.created", "storefront.published", "store.suspended", "store.resumed", "storefront.published"]);
        expect(await rows(`SELECT action, reason_code AS reason, actor_account_id AS actor FROM store_commands WHERE store_id = ? AND reason_code IS NOT NULL ORDER BY id`,
            [owner.storeId])).toEqual([{ action: "suspend", reason: "policy", actor: admin }, { action: "resume", reason: "owner_request", actor: admin }]);
    });

    it("changes nothing when any part of publishing fails", async () => {
        await stock();
        const before = await read();
        // The event is written first and the command last, so this failure comes after every other change.
        let inserts = 0;
        db.addHook("beforeQuery", "failure", ({ type }) => { if (type === QueryTypes.INSERT && ++inserts === 2) throw new Error("Command log unavailable"); });
        expect((await publish()).status).toBe(503);
        db.removeHook("beforeQuery", "failure");
        expect(await read()).toEqual(before);
        await visit().expect(404);
        expect((await publish()).status).toBe(200);
    });
});
