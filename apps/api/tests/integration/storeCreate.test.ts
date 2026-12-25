import { randomUUID } from "node:crypto";
import { Router, type Express } from "express";
import { QueryTypes, type Sequelize } from "sequelize";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import { solutionProfiles, type Solution } from "../../src/modules/catalog/application/product-profiles.js";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import { BranchV2Service } from "../../src/modules/identity-access/application/branch-v2.service.js";
import { createV2AuthMiddleware } from "../../src/modules/identity-access/interfaces/http/v2-auth.middleware.js";
import { SequelizeBranchV2Repository } from "../../src/modules/identity-access/persistence/branch-v2.repository.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { createStudioRouter } from "../../src/modules/stores/interfaces/http/studio.routes.js";
import { legacyStoreId } from "../../src/modules/stores/persistence/legacy-store.js";
import { StudioRepository } from "../../src/modules/stores/persistence/studio.repository.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { hireTestStaff, joinTestShop, need, openTestBuyer, openTestShop } from "./support/testShop.js";

type Category = { id: string; parentId: string | null; name: string; slug: string };
type Receipt = { storeId: string; slug: string; draftRevisionId: string; version: string };
type Listed = { storeId: string; role: string; status: string };

/** What each solution starts with: name, address and the product form it uses. */
const starters: Record<Solution, [string, string, string][]> = {
    fashion: [["Quần áo", "quan-ao", "fashion"], ["Túi xách", "tui-xach", "fashion"], ["Giày dép", "giay-dep", "fashion"]],
    electronics: [["Điện thoại", "dien-thoai", "electronics"], ["Đồng hồ", "dong-ho", "electronics"]],
    furniture: [["Sofa", "sofa", "furniture"], ["Bàn ghế", "ban-ghe", "furniture"]],
    general: [["Giày dép", "giay-dep", "fashion"], ["Quần áo", "quan-ao", "fashion"], ["Điện tử", "dien-tu", "electronics"],
        ["Tạp hóa", "tap-hoa", "general"], ["Nội thất", "noi-that", "furniture"]],
};
const solutions = Object.keys(starters) as Solution[];

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Opening a shop on PostgreSQL", () => {
    let db: Sequelize;
    let persistence: V2Persistence;
    let app: Express;
    let happyshop: string, adminId: string;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const run = (sql: string, replacements: unknown[] = []) => db.query(sql, { replacements });
    const as = (accountId: string, test: request.Test) => test.set("Authorization", `Bearer ${signV2AccessToken({ version: 2, accountId,
        customerId: null, employeeId: null, roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`);
    const seller = async () => {
        const id = await openTestBuyer(persistence);
        await joinTestShop(persistence, id, happyshop);
        return id;
    };
    const wish = (industryCode: Solution = "general") => ({ name: "Góc Phố", slug: `shop-${randomUUID()}`, industryCode });
    const open = (accountId: string, input: object, key: string = randomUUID()) =>
        as(accountId, request(app).post("/api/v1/stores")).set("Idempotency-Key", key).send(input);
    const opened = async (accountId: string, input: object, key?: string): Promise<Receipt> =>
        (await open(accountId, input, key).expect(201)).body.data;
    const at = (storeId: string, path = "") => `/api/v1/stores/${storeId}${path}`;
    const categories = async (accountId: string, storeId: string): Promise<Category[]> =>
        (await as(accountId, request(app).get(at(storeId, "/category/read"))).expect(200)).body.DT;
    const names = async (accountId: string, storeId: string) => (await categories(accountId, storeId)).map(({ name }) => name);
    const addCategory = async (accountId: string, storeId: string, body: object): Promise<string> =>
        (await as(accountId, request(app).post(at(storeId, "/category/create"))).send(body).expect(200)).body.DT.id;
    const formOf = async (categoryId: string) => (await rows<{ code: string }>(`SELECT p.code FROM categories c
        JOIN industry_profiles p ON p.id = c.catalog_profile_id WHERE c.id = ?`, [categoryId]))[0]!.code;
    const mine = async (accountId: string): Promise<Listed[]> =>
        (await as(accountId, request(app).get("/api/v1/me/stores")).expect(200)).body.data;

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        const email = `opening-admin-${randomUUID()}@example.test`;
        await seedV2Database(db, { email, password: randomUUID() });
        adminId = (await rows<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [email]))[0]!.id;
        happyshop = await legacyStoreId(persistence);
        const auth = createV2AuthMiddleware({ accessContexts: new SequelizeV2AccessContextRepository(persistence) });
        const api = Router();
        api.use(createStudioRouter(auth, new StudioRepository(persistence)));
        api.use(createApiV2Router({ persistence, mediaProvider: {} as CatalogMediaProvider }));
        app = createApp({ apiRouter: api });
    }, 60_000);
    afterAll(async () => db?.close());

    it.each(solutions)("fills a new %s shop with the categories the Studio suggests", async (solution) => {
        const ha = await seller();
        const input = wish(solution);
        const receipt = await opened(ha, input);
        expect(receipt).toEqual({ storeId: expect.any(String), slug: input.slug, draftRevisionId: expect.any(String), version: "1" });

        const created = await categories(ha, receipt.storeId);
        const found = await Promise.all(created.map(async ({ id, name, slug }) => [name, slug, await formOf(id)]));
        expect(found).toEqual(starters[solution]);
        expect(created.every(({ parentId }) => parentId === null)).toBe(true);
        for (const [, , form] of found) expect(solutionProfiles[solution]).toContain(form);

        const suggested = (await as(ha, request(app).get("/api/v1/industries")).expect(200)).body.data;
        expect(suggested.find(({ code }: { code: string }) => code === solution).categories).toEqual(starters[solution].map(([name]) => name));
        // The answer is enough to open the draft.
        const draft = (await as(ha, request(app).get(at(receipt.storeId, "/storefront"))).expect(200)).body.data;
        expect(draft).toMatchObject({ ...receipt, ...input, status: "active" });
    });

    it("lets the owner reshape the categories, which a late retry leaves alone", async () => {
        const ha = await seller(), other = await seller();
        const input = wish(), key = randomUUID();
        const shop = await opened(ha, input, key);
        const neighbour = await opened(other, wish());
        const [shoes, clothes, , groceries] = await categories(ha, shop.storeId);

        await as(ha, request(app).put(at(shop.storeId, `/category/update/${clothes!.id}`))).send({ name: "Áo quần" }).expect(200);
        await as(ha, request(app).delete(at(shop.storeId, `/category/delete/${groceries!.id}`))).expect(200);
        const after = ["Giày dép", "Áo quần", "Điện tử", "Nội thất"];
        expect(await names(ha, shop.storeId)).toEqual(after);
        expect(await opened(ha, input, key)).toEqual(shop);
        expect(await names(ha, shop.storeId)).toEqual(after);
        expect(await names(other, neighbour.storeId)).toEqual(starters.general.map(([name]) => name));

        // A group inside another sells the same kind of goods. A new group uses the form of the shop.
        expect(await formOf(await addCategory(ha, shop.storeId, { name: "Sneaker", parentId: shoes!.id }))).toBe("fashion");
        expect(await formOf(await addCategory(ha, shop.storeId, { name: "Văn phòng phẩm" }))).toBe("general");
        const nep = await opened(ha, wish("furniture"));
        expect(await formOf(await addCategory(ha, nep.storeId, { name: "Đèn" }))).toBe("furniture");
        const [theirs] = await categories(other, neighbour.storeId);
        await as(ha, request(app).post(at(shop.storeId, "/category/create"))).send({ name: "x", parentId: theirs!.id }).expect(404);
        await as(ha, request(app).delete(at(shop.storeId, `/category/delete/${theirs!.id}`))).expect(404);
    });

    it("answers one command sent eight times at once with one shop", async () => {
        const ha = await seller();
        const input = wish(), key = randomUUID();
        const answers = await Promise.all(Array.from({ length: 8 }, () => open(ha, input, key)));
        expect(answers.map(({ status }) => status)).toEqual(Array(8).fill(201));
        for (const answer of answers) expect(answer.body.data).toEqual(answers[0]!.body.data);
        const { storeId } = answers[0]!.body.data as Receipt;
        expect((await mine(ha)).map((shop) => shop.storeId)).toEqual([storeId]);
        expect(await names(ha, storeId)).toEqual(starters.general.map(([name]) => name));
        expect(await rows("SELECT id FROM outbox_events WHERE store_id = ? AND event_type = 'store.created'", [storeId])).toHaveLength(1);
    });

    it("gives an address to exactly one of two accounts that write it differently", async () => {
        const ha = await seller(), minh = await seller();
        const address = `goc-pho-${randomUUID().slice(0, 8)}`;
        const answers = await Promise.all([open(ha, { ...wish(), slug: `  ${address.toUpperCase()} ` }), open(minh, { ...wish(), slug: address })]);
        expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
        expect(answers.find(({ status }) => status === 409)!.body.error.code).toBe("SLUG_TAKEN");
        expect(answers.find(({ status }) => status === 201)!.body.data.slug).toBe(address);
        expect((await Promise.all([mine(ha), mine(minh)])).flat()).toHaveLength(1);
    });

    it("leaves nothing behind, whichever write fails", async () => {
        const ha = await seller();
        const input = wish(), key = randomUUID();
        let failed = 0;
        for (let reached = true; reached; failed += Number(reached)) {
            reached = false;
            let writes = 0;
            db.addHook("beforeQuery", "opening-failure", (options) => {
                if (options.type === QueryTypes.INSERT && ++writes === failed + 1) {
                    reached = true;
                    throw new Error("Write unavailable");
                }
            });
            const { status } = await open(ha, input, key);
            db.removeHook("beforeQuery", "opening-failure");
            expect(status).toBe(reached ? 503 : 201);
            // Categories, drafts and events point at their shop, so none of them can outlive it.
            expect(await rows("SELECT id FROM stores WHERE slug = ?", [input.slug])).toHaveLength(reached ? 0 : 1);
        }
        // Shop, categories, revision, draft pointer, event and command log.
        expect(failed).toBe(6);
        const [shop] = await mine(ha);
        expect(await names(ha, shop!.storeId)).toEqual(starters.general.map(([name]) => name));
    });

    it("lists the shops an account runs, with its role in each, as the back office sees it", async () => {
        const an = await seller();
        const own = await opened(an, wish());
        const nep = await openTestShop(persistence), goc = await openTestShop(persistence);
        const branch = async (owner: typeof nep) => {
            const created = await new BranchV2Service({ repository: new SequelizeBranchV2Repository(persistence) })
                .create(owner, { code: "QUAY", name: "Quầy", address: "1 Lê Lợi", type: "branch" });
            return need((created as { branch?: object }).branch ?? created, "id");
        };
        await hireTestStaff(persistence, an, { storeId: nep.storeId, branchId: await branch(nep), roleCode: "SALES_STAFF" });
        await joinTestShop(persistence, an, goc.storeId);
        const gate = async (storeId: string) => (await as(an, request(app).get(at(storeId)))).status;
        const listed = async () => (await mine(an)).map(({ storeId, role }) => [storeId, role]);

        expect(await listed()).toEqual([[nep.storeId, "SALES_STAFF"], [own.storeId, "STORE_OWNER"]]);
        expect([await gate(nep.storeId), await gate(own.storeId), await gate(goc.storeId)]).toEqual([200, 200, 401]);
        await as(an, request(app).get(at(nep.storeId, "/storefront"))).expect(404);
        // Hiring someone changes nothing for the owner.
        expect(await new StudioRepository(persistence).list(nep.accountId)).toMatchObject([{ storeId: nep.storeId, role: "STORE_OWNER" }]);
        // A second job in the same shop does not list it twice.
        const grant = (storeId: string, roleCode: string) => run(`INSERT INTO account_roles (account_id, role_id, scope_type, scope_key, store_id, assigned_at)
            SELECT ?, id, 'store', ?, ?, statement_timestamp() FROM roles WHERE code = ?`, [an, `STORE:${storeId}`, storeId, roleCode]);
        await grant(nep.storeId, "BRANCH_MANAGER");
        // A grant alone, in a shop that does not employ the account, opens nothing.
        await grant(goc.storeId, "SALES_STAFF");
        expect(await gate(goc.storeId)).toBe(401);
        expect(await listed()).toEqual([[nep.storeId, "BRANCH_MANAGER"], [own.storeId, "STORE_OWNER"]]);

        const employee = "UPDATE employees SET status = ? WHERE account_id = ? AND store_id = ?";
        await run(employee, ["inactive", an, nep.storeId]);
        expect(await listed()).toEqual([[own.storeId, "STORE_OWNER"]]);
        expect(await gate(nep.storeId)).toBe(401);
        await run(employee, ["active", an, nep.storeId]);
        expect(await listed()).toHaveLength(2);
        await run("DELETE FROM account_roles WHERE account_id = ? AND store_id = ?", [an, nep.storeId]);
        await grant(nep.storeId, "CUSTOMER");
        expect(await listed()).toEqual([[own.storeId, "STORE_OWNER"]]);
        expect(await gate(nep.storeId)).toBe(401);

        // An owner who also works a shift is still listed once, as the owner. A suspended shop stays in sight.
        const counter = await branch((await new SequelizeV2AccessContextRepository(persistence).findActiveByAccountId(an, own.storeId))!);
        await hireTestStaff(persistence, an, { storeId: own.storeId, branchId: counter, roleCode: "SALES_STAFF" });
        await run("UPDATE stores SET status = 'suspended' WHERE id = ?", [own.storeId]);
        expect(await mine(an)).toMatchObject([{ storeId: own.storeId, role: "STORE_OWNER", status: "suspended" }]);
    });

    it("does not list happyshop to a platform administrator, who uses its old address", async () => {
        expect(await mine(adminId)).toEqual([]);
    });
});
