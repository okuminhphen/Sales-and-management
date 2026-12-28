import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Router, type Express, type RequestHandler } from "express";
import { QueryTypes, type Sequelize } from "sequelize";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
import type { ProposeRequest } from "../../src/modules/store-builder/application/assistant.contract.js";
import { DesignerFailed, type StoreDesigner } from "../../src/modules/store-builder/application/store-designer.js";
import { StoreAssistantWorker } from "../../src/modules/store-builder/application/store-assistant.worker.js";
import { createStoreAssistantRouter } from "../../src/modules/store-builder/interfaces/http/store-assistant.routes.js";
import { DesignRepository } from "../../src/modules/store-builder/persistence/design.repository.js";
import { createStudioRouter } from "../../src/modules/stores/interfaces/http/studio.routes.js";
import { StudioRepository } from "../../src/modules/stores/persistence/studio.repository.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { joinTestShop, openTestShop, stockTestShop } from "./support/testShop.js";

const shared = JSON.parse(readFileSync(new URL("../../../../contracts/store-builder.v1.json", import.meta.url), "utf8")) as
    { examples: Record<string, { payload: Record<string, unknown> }> };
const answer = (name: string) => structuredClone(shared.examples[name].payload);
/** The shared example names a category of its own shop. A new shop has others. */
const three = () => { const value = answer("three options") as { options: { page: { home: { categoryIds?: string[] }[] } }[] };
    for (const option of value.options) for (const block of option.page.home) delete block.categoryIds; return value; };
const usage = { model: "fake-model", inputTokens: 900, outputTokens: 700 };

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("The store assistant on PostgreSQL", () => {
    let db: Sequelize, persistence: V2Persistence, app: Express, designs: DesignRepository;
    let owner: V2AccessContext, other: V2AccessContext;
    const propose = vi.fn<StoreDesigner["propose"]>();
    const intake = vi.fn<StoreDesigner["intake"]>();
    const designer: StoreDesigner = { propose, intake };
    let worker: StoreAssistantWorker;
    let serve: (using: StoreDesigner | null) => void;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) => db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const run = (sql: string, replacements: unknown[] = []) => db.query(sql, { replacements });
    const bearer = (accountId: string) => `Bearer ${signV2AccessToken({ version: 2, accountId, customerId: null, employeeId: null,
        roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`;
    const at = (path = "", shop = owner) => `/api/v1/stores/${shop.storeId}/design-sessions${path}`;
    const post = (path: string, body: object = {}, { as = owner, shop = owner, key = randomUUID() as string } = {}) => request(app)
        .post(at(path, shop)).set("Authorization", bearer(as.accountId)).set("Idempotency-Key", key).send(body);
    const read = async (sessionId: string) => (await request(app).get(at(`/${sessionId}`)).set("Authorization", bearer(owner.accountId)).expect(200)).body.data;
    const brief = { expectedVersion: "1", description: "Bán bàn ghế cho căn hộ nhỏ, nền kem. Gọi 0912345678" };
    const open = async (body: object = brief) => (await post("", body).expect(202)).body.data as { sessionId: string; runId: string };
    /** Opens a session and lets the assistant answer it. */
    const proposed = async () => { propose.mockResolvedValueOnce({ result: three(), usage }); const session = await open(); await worker.runOnce(); return { ...session, view: await read(session.sessionId) }; };
    const error = (response: request.Response) => response.body.error.code;

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        await seedV2Database(db, { email: `assistant-${randomUUID()}@example.test`, password: randomUUID() });
        const auth = createV2AuthMiddleware({ accessContexts: new SequelizeV2AccessContextRepository(persistence) });
        const studio = new StudioRepository(persistence);
        designs = new DesignRepository(persistence, studio);
        worker = new StoreAssistantWorker({ runs: designs, designer });
        serve = (using) => {
            const free: RequestHandler = (_request, _response, next) => next();
            app = createApp({ apiRouter: Router().use(createStudioRouter(auth, studio), createStoreAssistantRouter(auth, designs, using, free)) });
        };
        serve(designer);
    }, 60_000);
    beforeEach(async () => {
        propose.mockReset(); intake.mockReset();
        await run("DELETE FROM design_sessions");
        [owner, other] = [await openTestShop(persistence), await openTestShop(persistence)];
        await run(`INSERT INTO account_roles (account_id, role_id, scope_type, scope_key, assigned_at)
            SELECT a.id, r.id, 'global', 'GLOBAL', statement_timestamp() FROM accounts a CROSS JOIN roles r
            WHERE a.id IN (?) AND r.code = 'CUSTOMER'`, [[owner.accountId, other.accountId]]);
        for (const { accountId } of [owner, other]) await joinTestShop(persistence, accountId, "1");
    }, 30_000);
    afterAll(async () => db?.close());

    describe("reading a description", () => {
        const ask = (description: string) => request(app).post("/api/v1/store-intake").set("Authorization", bearer(owner.accountId)).send({ description });
        it("suggests a solution and creates no shop", async () => {
            intake.mockResolvedValue({ result: answer("suggestion") as never, usage });
            const before = await rows("SELECT id FROM stores");
            const { body } = await ask("Bán bàn gỗ, thư chu@example.com").expect(200);
            expect(body.data).toEqual(answer("suggestion"));
            expect(intake.mock.calls[0]![0]).toBe("Bán bàn gỗ, thư [đã ẩn]");
            expect(await rows("SELECT id FROM stores")).toEqual(before);
        });
        it("says so when no solution fits or the assistant is away", async () => {
            intake.mockResolvedValueOnce({ result: answer("unsupported") as never, usage });
            expect(error(await ask("Sửa xe tại nhà").expect(422))).toBe("UNSUPPORTED_INDUSTRY");
            intake.mockRejectedValueOnce(new DesignerFailed("TIMEOUT"));
            expect(error(await ask("Bán áo").expect(503))).toBe("ASSISTANT_UNAVAILABLE");
            expect(error(await ask("   ").expect(400))).toBe("INVALID_INPUT");
            await request(app).post("/api/v1/store-intake").send({ description: "Bán áo" }).expect(401);
        });
    });

    it("answers at once and shows three pages when they are ready", async () => {
        const goods = await stockTestShop(persistence, owner, { price: "100.0000", suffix: randomUUID().slice(0, 8).toUpperCase() });
        propose.mockResolvedValueOnce({ result: three(), usage });
        const { sessionId, runId } = await open();
        expect(await read(sessionId)).toMatchObject({ sessionId, status: "open", baseVersion: "1", runsLeft: 9, candidates: [],
            run: { runId, kind: "options", status: "queued", errorCode: null, question: null } });
        expect(await worker.runOnce()).toBe(true);
        const view = await read(sessionId);
        expect(view.run).toEqual({ runId, kind: "options", status: "succeeded", errorCode: null, question: null });
        expect(view.candidates.map(({ title, recommended, parentId }: Record<string, unknown>) => [title, recommended, parentId]))
            .toEqual([["Vừa căn hộ", true, null], ["Theo phòng", false, null], ["Gợi ý hôm nay", false, null]]);
        expect(view.candidates[0].config).toMatchObject({ schemaVersion: 2, detail: { layout: "specsFirst" } });
        // Only what the model needs, and nothing that reaches a person.
        const sent = propose.mock.calls[0]![0] as ProposeRequest & { description: string };
        expect(sent).toMatchObject({ kind: "options", solution: "furniture", shopName: "Nếp", description: "Bán bàn ghế cho căn hộ nhỏ, nền kem. Gọi [đã ẩn]",
            page: { schemaVersion: 2 }, products: [{ id: goods.product, name: "Ghế" }] });
        expect(sent.categories.map(({ name }) => name)).toEqual(expect.arrayContaining(["Sofa", "Ghế"]));
        expect(JSON.stringify(sent)).not.toMatch(/100\.0000|0912345678|Lê Lợi/);
        expect(await rows("SELECT input_tokens AS i, output_tokens AS o, model_ref AS m, lease_token AS l FROM design_runs WHERE id = ?", [runId]))
            .toEqual([{ i: 900, o: 700, m: "fake-model", l: null }]);
        expect(await worker.runOnce()).toBe(false);
        // Nothing of this touched the page of the shop.
        expect(await rows("SELECT version FROM storefronts WHERE store_id = ?", [owner.storeId])).toEqual([{ version: "1" }]);
    });

    it.each(["deleted", "discarded", "expired", "stale"])("protects applicable candidates and checks late proposals (%s)", async scenario => {
        const { sessionId } = await open();
        const claim = (await designs.claim())!;
        const id = "778899";
        await run("INSERT INTO store_assets (store_id, id, provider_key, url, created_at) VALUES (?, ?, 'late', 'https://example.test/late', now())",
            [owner.storeId, id]);
        const remove = () => request(app).delete(`/api/v1/stores/${owner.storeId}/storefront/assets/${id}`).set("Authorization", bearer(owner.accountId));
        if (scenario === "deleted") await remove().expect(200);
        expect(await designs.finish(claim, { usage, proposal: { pages: [{
            title: "Góc nhà", reason: "Gọn", recommended: true, tradeoff: "Ít chữ", changed: [],
            page: { schemaVersion: 2, palette: "cream", fontPair: "clean", listing: { layout: "wide", facets: [] }, detail: { layout: "galleryFirst" },
                home: [{ type: "story", title: "Xưởng", text: "Nhà", imageAssetId: id, imageAlt: "Sân" }] },
        }] } })).toBe(true);
        const view = await read(sessionId);
        if (scenario === "deleted") {
            expect(view.candidates).toEqual([]);
            expect(view.run.question).toMatch(/đã bị xóa/);
        } else {
            expect(view.candidates).toHaveLength(1);
            expect(error(await remove().expect(409))).toBe("PHOTO_IN_USE");
            if (scenario === "discarded") await post(`/${sessionId}/discard`).expect(200);
            if (scenario === "expired") await run(`UPDATE design_sessions SET created_at = created_at - interval '8 days',
                expires_at = expires_at - interval '7 days 1 minute' WHERE store_id = ? AND id = ?`, [owner.storeId, sessionId]);
            if (scenario === "stale") await run("UPDATE storefronts SET version = version + 1 WHERE store_id = ?", [owner.storeId]);
            await remove().expect(200);
        }
    });

    it("keeps photos on the server across options, moves, replacements and locked changes", async () => {
        const media = { imageAssetId: "88112233", imageAlt: "Góc xưởng riêng" };
        await run("INSERT INTO store_assets (store_id, id, provider_key, url, created_at) VALUES (?, ?, 'x', 'https://example.test/secret', now())",
            [owner.storeId, media.imageAssetId]);
        const page = { schemaVersion: 2, palette: "cream", fontPair: "clean", listing: { layout: "wide", facets: [] },
            detail: { layout: "galleryFirst" }, home: [{ type: "hero", style: "photo", title: "Nếp nhà", ...media }] };
        await run("UPDATE storefront_revisions SET config = ? WHERE store_id = ?", [JSON.stringify(page), owner.storeId]);
        const { sessionId, view } = await proposed();
        const parent = view.candidates[1];
        expect(propose.mock.calls[0]![0]).toMatchObject({ hasPhotos: true });
        expect(parent.config.home[0]).toMatchObject(media);
        const refine = async (candidateId: string, changes: object[], locked: string[] = []) => {
            propose.mockResolvedValueOnce({ result: { outcome: "changes", reason: "Theo yêu cầu của bạn.", changes }, usage });
            await post(`/${sessionId}/runs`, { kind: "refine", candidateId, instruction: "Sửa trang", locked }).expect(202);
            await worker.runOnce();
            return read(sessionId);
        };
        const block = { type: "hero", style: "photo", title: "Một góc mới" };
        const moved = (await refine(parent.candidateId, [{ do: "move", from: 0, to: 1 }, { do: "replace", at: 1, block }])).candidates.at(-1);
        expect(moved.config.home[1]).toEqual({ ...block, ...media });
        const locked = await refine(moved.candidateId, [{ do: "palette", palette: "blue" }], ["home"]);
        expect(locked.run.status).toBe("succeeded");
        expect(JSON.stringify(locked.candidates.at(-1).config.home)).toBe(JSON.stringify(moved.config.home));
        expect((await refine(moved.candidateId, [{ do: "replace", at: 1, block: { ...block, ...media } }])).run.errorCode).toBe("INVALID_PROPOSAL");
        expect(JSON.stringify(propose.mock.calls)).not.toMatch(/imageAssetId|imageAlt|88112233|Góc xưởng riêng|https:/);
    });

    it("changes one page into a new one and keeps the first", async () => {
        const { sessionId, view } = await proposed();
        const [, parent] = view.candidates;
        propose.mockResolvedValueOnce({ result: { outcome: "changes", reason: "Đưa số đo lên trước.", changes: [{ do: "detail", layout: "specsFirst" }] }, usage });
        await post(`/${sessionId}/runs`, { kind: "refine", candidateId: parent.candidateId, instruction: "Giữ màu, đưa thông số lên đầu", locked: ["palette"] }).expect(202);
        await worker.runOnce();
        expect(propose.mock.calls[1]![0]).toMatchObject({ kind: "refine", page: parent.config, locked: ["palette"], instruction: "Giữ màu, đưa thông số lên đầu" });
        const after = await read(sessionId);
        expect(after.candidates).toHaveLength(4);
        expect(after.candidates.slice(0, 3)).toEqual(view.candidates);
        expect(after.candidates[3]).toMatchObject({ parentId: parent.candidateId, title: "Theo phòng", recommended: false, changed: ["detail"],
            config: { ...parent.config, detail: { layout: "specsFirst" } } });
    });

    it("passes on a question instead of guessing", async () => {
        const { sessionId, view } = await proposed();
        propose.mockResolvedValueOnce({ result: answer("question about a change"), usage });
        await post(`/${sessionId}/runs`, { kind: "refine", candidateId: view.candidates[0].candidateId, instruction: "Đẹp hơn", locked: [] }).expect(202);
        await worker.runOnce();
        expect(await read(sessionId)).toMatchObject({ run: { status: "succeeded", question: "Mình chưa rõ phần cần đổi. Bạn muốn đổi màu nền hay đổi tiêu đề?" }, candidates: { length: 3 } });
    });

    it("keeps nothing of an answer that breaks a rule (AI6)", async () => {
        const wrong = answer("three options") as { options: object[] };
        for (const result of [wrong, { outcome: "publish" }, { ...three(), price: "1" }, null]) {
            await run("DELETE FROM design_sessions");
            propose.mockResolvedValueOnce({ result, usage });
            const { sessionId } = await open();
            await worker.runOnce();
            expect(await read(sessionId)).toMatchObject({ run: { status: "failed", errorCode: "INVALID_PROPOSAL" }, candidates: [] });
        }
    });

    it.each([["TIMEOUT", new DesignerFailed("TIMEOUT", { ...usage, inputTokens: null, outputTokens: null })], ["ASSISTANT_UNAVAILABLE", new DesignerFailed("ASSISTANT_UNAVAILABLE")],
        ["ASSISTANT_UNAVAILABLE", new Error("socket hang up")]])("ends a run as %s without calling the model again", async (code, failure) => {
        propose.mockRejectedValueOnce(failure);
        const { sessionId } = await open();
        await worker.runOnce(); await worker.runOnce();
        expect(await read(sessionId)).toMatchObject({ run: { status: "failed", errorCode: code } });
        expect(propose).toHaveBeenCalledTimes(1);
    });

    it("runs once for a request that arrives twice, and refuses another one with the same key (AI8)", async () => {
        const key = randomUUID();
        const send = (body: object = brief) => post("", body, { key });
        const answers = await Promise.all([send(), send(), send()]);
        expect(answers.map(({ status }) => status)).toEqual([202, 202, 202]);
        expect(new Set(answers.map(({ body }) => JSON.stringify(body.data))).size).toBe(1);
        expect(error(await send({ ...brief, description: "Bán áo" }).expect(409))).toBe("IDEMPOTENCY_CONFLICT");
        expect(await rows("SELECT id FROM design_runs WHERE store_id = ?", [owner.storeId])).toHaveLength(1);
        // The answer stays the same after the run is over.
        propose.mockResolvedValueOnce({ result: three(), usage });
        await worker.runOnce();
        expect((await send().expect(202)).body.data).toEqual(answers[0]!.body.data);
    });

    it("works on one request per shop, and on two shops at once", async () => {
        const [first, second] = await Promise.all([post("", brief), post("", brief)]);
        expect([first.status, second.status].sort()).toEqual([202, 409]);
        expect(error(first.status === 409 ? first : second)).toBe("RUN_IN_PROGRESS");
        await post("", brief, { as: other, shop: other }).expect(202);
        propose.mockResolvedValue({ result: three(), usage });
        const claimed = await Promise.all([worker.runOnce(), worker.runOnce(), worker.runOnce()]);
        expect(claimed.filter(Boolean)).toHaveLength(2);
        expect(propose).toHaveBeenCalledTimes(2);
    });

    it("waits for a page that is being saved instead of crossing its locks", async () => {
        const saving = await db.transaction();
        await db.query("SELECT id FROM accounts WHERE id = ? FOR UPDATE", { transaction: saving, replacements: [owner.accountId] });
        const opening = post("", brief).then((response) => response);
        await vi.waitFor(async () => expect(await rows("SELECT 1 AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'")).not.toEqual([]));
        // Saving takes the shop next. It would wait forever if the assistant already held it.
        await db.query("SELECT id FROM stores WHERE id = ? FOR NO KEY UPDATE NOWAIT", { transaction: saving, replacements: [owner.storeId] });
        await saving.commit();
        expect((await opening).status).toBe(202);
    });

    it("stops after ten requests in a day", async () => {
        const { sessionId } = await proposed();
        await run(`INSERT INTO design_runs (store_id, session_id, command_key, request_hash, kind, words, status, contract_version, deadline_at, created_at, finished_at)
            SELECT ?, ?, 'old-' || n, repeat('0', 64), 'options', 'x', 'failed', 1, statement_timestamp(), statement_timestamp() - interval '23 hours', statement_timestamp()
            FROM generate_series(1, 9) n`, [owner.storeId, sessionId]);
        const refused = await post(`/${sessionId}/runs`, { kind: "options", description: "Đổi bộ khác" }).expect(429);
        expect(error(refused)).toBe("QUOTA_EXCEEDED");
        expect(Number(refused.headers["retry-after"])).toBeGreaterThan(3_000);
        expect(Number(refused.headers["retry-after"])).toBeLessThanOrEqual(3_600);
        await run("UPDATE design_runs SET created_at = created_at - interval '2 hours' WHERE store_id = ? AND command_key LIKE 'old-%'", [owner.storeId]);
        await post(`/${sessionId}/runs`, { kind: "options", description: "Đổi bộ khác" }).expect(202);
    });

    it("throws away an answer that comes after a cancellation", async () => {
        const { sessionId, runId } = await open();
        propose.mockImplementationOnce(async () => {
            const { body } = await post(`/${sessionId}/runs/${runId}/cancel`).expect(200);
            expect(body.data.run.status).toBe("cancelled");
            return { result: three(), usage };
        });
        await worker.runOnce();
        expect(await read(sessionId)).toMatchObject({ run: { status: "cancelled" }, candidates: [] });
        // Cancelling a finished run changes nothing, and the next one may start.
        await post(`/${sessionId}/runs/${runId}/cancel`).expect(200);
        await post(`/${sessionId}/runs`, { kind: "options", description: "Thử lại" }).expect(202);
    });

    it.each([
        ["the shop is suspended", () => run("UPDATE stores SET status = 'suspended' WHERE id = ?", [owner.storeId])],
        ["the shop has another owner", () => run("UPDATE stores SET owner_account_id = ? WHERE id = ?", [other.accountId, owner.storeId])],
        ["the time is over", () => run("UPDATE design_runs SET deadline_at = statement_timestamp() WHERE store_id = ?", [owner.storeId])],
        ["the session was dropped", async () => { const [{ id }] = await rows<{ id: string }>("SELECT id FROM design_sessions WHERE store_id = ?", [owner.storeId]) as [{ id: string }]; await post(`/${id}/discard`).expect(200); }],
    ])("throws away an answer when %s", async (_name, change) => {
        await open();
        propose.mockImplementationOnce(async () => { await change(); return { result: three(), usage }; });
        await worker.runOnce();
        expect(await rows("SELECT id FROM design_candidates WHERE store_id = ?", [owner.storeId])).toEqual([]);
        expect(await rows("SELECT id FROM design_runs WHERE store_id = ? AND status = 'succeeded'", [owner.storeId])).toEqual([]);
    });

    it("never leaves a run hanging, with or without a worker", async () => {
        const { sessionId, runId } = await open();
        await run("UPDATE design_runs SET deadline_at = statement_timestamp() WHERE id = ?", [runId]);
        expect(await worker.runOnce()).toBe(false);
        expect(await read(sessionId)).toMatchObject({ run: { status: "failed", errorCode: "TIMEOUT" } });
        const next = await open();
        await run("UPDATE design_runs SET deadline_at = statement_timestamp() WHERE id = ?", [next.runId]);
        await worker.sweep();
        expect(await rows("SELECT status, error_code AS code FROM design_runs WHERE id = ?", [next.runId])).toEqual([{ status: "failed", code: "TIMEOUT" }]);
    });

    it("forgets the words and pages of a dropped session at once, and everything after a week", async () => {
        const { sessionId } = await proposed();
        expect((await post(`/${sessionId}/discard`).expect(200)).body.data).toEqual({ sessionId, status: "discarded" });
        expect(await rows("SELECT words FROM design_runs WHERE session_id = ?", [sessionId])).toEqual([{ words: null }]);
        expect(await rows("SELECT DISTINCT config FROM design_candidates WHERE session_id = ?", [sessionId])).toEqual([{ config: {} }]);
        expect(await read(sessionId)).toMatchObject({ status: "discarded", candidates: [], runsLeft: 9 });
        expect(error(await post(`/${sessionId}/runs`, { kind: "options", description: "Nữa" }).expect(409))).toBe("SESSION_CLOSED");
        await run("UPDATE design_sessions SET created_at = created_at - interval '8 days', expires_at = expires_at - interval '7 days 1 minute' WHERE id = ?", [sessionId]);
        await worker.sweep();
        expect(await rows("SELECT id FROM design_runs WHERE session_id = ?", [sessionId])).toEqual([]);
    });

    it("belongs to one owner (AI7)", async () => {
        const { sessionId, runId, view } = await proposed();
        const stranger = { as: other };
        const refused = await Promise.all([
            request(app).get(at(`/${sessionId}`)).set("Authorization", bearer(other.accountId)),
            post("", brief, stranger), post(`/${sessionId}/runs`, { kind: "options", description: "x" }, stranger),
            post(`/${sessionId}/runs/${runId}/cancel`, {}, stranger), post(`/${sessionId}/discard`, {}, stranger),
        ]);
        expect(refused.map(({ status, body }) => [status, body.error.code])).toEqual(refused.map(() => [404, "STORE_NOT_FOUND"]));
        // The same numbers under the shop of the other owner lead nowhere either.
        const mine = { as: other, shop: other };
        expect(error(await request(app).get(at(`/${sessionId}`, other)).set("Authorization", bearer(other.accountId)).expect(404))).toBe("SESSION_NOT_FOUND");
        expect(error(await post(`/${sessionId}/discard`, {}, mine).expect(404))).toBe("SESSION_NOT_FOUND");
        const session = (await post("", brief, mine).expect(202)).body.data.sessionId;
        await run("UPDATE design_runs SET status = 'failed', finished_at = statement_timestamp() WHERE session_id = ?", [session]);
        expect(error(await post(`/${session}/runs`, { kind: "refine", candidateId: view.candidates[0].candidateId, instruction: "x", locked: [] }, mine).expect(404))).toBe("CANDIDATE_NOT_FOUND");
    });

    describe("using a proposed page", () => {
        const draft = async () => (await request(app).get(`/api/v1/stores/${owner.storeId}/storefront`).set("Authorization", bearer(owner.accountId)).expect(200)).body.data;
        const apply = (sessionId: string, candidateId: string, { expectedVersion = "1", ...options }: { expectedVersion?: string; as?: V2AccessContext; shop?: V2AccessContext; key?: string } = {}) =>
            post(`/${sessionId}/apply`, { expectedVersion, candidateId }, options);

        it("makes it the draft in one step and leaves the live page alone (AI4)", async () => {
            await run("UPDATE storefronts SET live_revision_id = draft_revision_id WHERE store_id = ?", [owner.storeId]);
            const before = await draft();
            const { sessionId, view } = await proposed();
            const [, chosen] = view.candidates;
            const { body } = await apply(sessionId, chosen.candidateId).expect(200);
            const after = await draft();
            expect(body.data).toEqual({ storeId: owner.storeId, draftRevisionId: after.draftRevisionId, version: "2" });
            expect(after).toMatchObject({ version: "2", config: chosen.config, liveRevisionId: before.liveRevisionId, history: [{ source: "agent" }, { source: "initial" }] });
            expect(await read(sessionId)).toMatchObject({ status: "applied", candidates: { length: 3 } });
            expect(error(await post(`/${sessionId}/runs`, { kind: "options", description: "Nữa" }).expect(409))).toBe("SESSION_CLOSED");
            expect(error(await apply(sessionId, chosen.candidateId, { expectedVersion: "2" }).expect(409))).toBe("SESSION_CLOSED");
        });

        it("makes one draft of a request that arrives three times (AI5)", async () => {
            const { sessionId, view } = await proposed();
            const key = randomUUID(), [first, second] = view.candidates;
            const answers = await Promise.all([1, 2, 3].map(() => apply(sessionId, first.candidateId, { key })));
            expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
            expect(new Set(answers.map(({ body }) => JSON.stringify(body.data))).size).toBe(1);
            expect((await draft()).history).toHaveLength(2);
            expect(error(await apply(sessionId, second.candidateId, { key }).expect(409))).toBe("IDEMPOTENCY_CONFLICT");
        });

        it("never writes over a draft that changed after the session began (AI5)", async () => {
            const { sessionId, view } = await proposed();
            const { config } = await draft();
            await request(app).put(`/api/v1/stores/${owner.storeId}/storefront/draft`).set("Authorization", bearer(owner.accountId))
                .set("Idempotency-Key", randomUUID()).send({ expectedVersion: "1", config: { ...config, palette: "rose" } }).expect(200);
            for (const expectedVersion of ["1", "2"]) expect(error(await apply(sessionId, view.candidates[0].candidateId, { expectedVersion }).expect(409))).toBe("STALE_DRAFT");
            expect(await draft()).toMatchObject({ version: "2", config: { palette: "rose" } });
            expect(await read(sessionId)).toMatchObject({ status: "open" });
        });

        it("refuses a page that points to a group the shop no longer has", async () => {
            const { sessionId, view } = await proposed();
            const { candidateId } = view.candidates[0];
            await run(`UPDATE design_candidates SET config = jsonb_set(config, '{home,1}', '{"type":"products","title":"Bàn","source":"category","categoryId":"999999","limit":4}') WHERE id = ?`, [candidateId]);
            const refused = await apply(sessionId, candidateId).expect(400);
            expect(refused.body.error).toMatchObject({ code: "INVALID_INPUT", details: [{ path: ["config", "home", 1, "categoryId"], code: "not_in_shop" }] });
            expect((await draft()).version).toBe("1");
        });

        it("ends a run that is still going", async () => {
            const { sessionId, view } = await proposed();
            await post(`/${sessionId}/runs`, { kind: "options", description: "Bộ khác" }).expect(202);
            await apply(sessionId, view.candidates[0].candidateId).expect(200);
            expect(await read(sessionId)).toMatchObject({ status: "applied", run: { status: "cancelled" } });
        });

        it("belongs to the owner and to the session (AI7)", async () => {
            const { sessionId, view } = await proposed();
            const { candidateId } = view.candidates[0];
            expect(error(await apply(sessionId, candidateId, { as: other }).expect(404))).toBe("STORE_NOT_FOUND");
            expect(error(await apply(sessionId, candidateId, { as: other, shop: other }).expect(404))).toBe("SESSION_NOT_FOUND");
            expect(error(await apply(sessionId, "999999").expect(404))).toBe("CANDIDATE_NOT_FOUND");
        });

        it("still works while the assistant is switched off", async () => {
            const { sessionId, view } = await proposed();
            serve(null);
            try { await apply(sessionId, view.candidates[0].candidateId).expect(200); } finally { serve(designer); }
        });
    });

    it("finds the open session again after the tab was closed (AI8)", async () => {
        const latest = async (who = owner, shop = owner) => request(app).get(at("", shop)).set("Authorization", bearer(who.accountId));
        expect((await latest()).body).toEqual({ data: null });
        const first = await proposed();
        propose.mockResolvedValueOnce({ result: three(), usage });
        const second = await open(); await worker.runOnce();
        expect((await latest()).body.data).toEqual(await read(second.sessionId));
        await post(`/${second.sessionId}/discard`).expect(200);
        expect((await latest()).body.data.sessionId).toBe(first.sessionId);
        expect(error(await latest(other))).toBe("STORE_NOT_FOUND");
    });

    it("refuses an old draft, a suspended shop and anything it does not know", async () => {
        expect(error(await post("", { ...brief, expectedVersion: "2" }).expect(409))).toBe("STALE_DRAFT");
        for (const body of [{ ...brief, storeId: "1" }, { expectedVersion: "1" }, { ...brief, description: "a".repeat(2001) }]) await post("", body).expect(400);
        await run("UPDATE stores SET status = 'suspended' WHERE id = ?", [owner.storeId]);
        expect(error(await post("").send(brief).expect(403))).toBe("STORE_SUSPENDED");
    });

    it("is closed when it is switched off", async () => {
        serve(null);
        try {
            expect(error(await post("", brief).expect(503))).toBe("ASSISTANT_UNAVAILABLE");
            expect(error(await request(app).post("/api/v1/store-intake").set("Authorization", bearer(owner.accountId)).send({ description: "Bán áo" }).expect(503))).toBe("ASSISTANT_UNAVAILABLE");
        } finally { serve(designer); }
    });
});
