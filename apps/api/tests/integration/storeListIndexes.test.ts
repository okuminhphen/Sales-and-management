import { QueryTypes, Sequelize } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { StoreProductRepository } from "../../src/modules/catalog/persistence/store-product.repository.js";
import { shopOrdersQuery, type OrderVisibility } from "../../src/modules/commerce/application/order-query-v2.service.js";
import { SequelizeOrderQueryV2Repository } from "../../src/modules/commerce/persistence/order-query-v2.repository.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";

type PlanNode = { "Node Type": string; "Relation Name"?: string; "Index Name"?: string; "Index Cond"?: string; Filter?: string; Plans?: PlanNode[] };
const flatten = (node: PlanNode): PlanNode[] => [node, ...(node.Plans ?? []).flatMap(flatten)];

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Shop lists read their index in display order", () => {
    const scope = { storeId: "1" };
    const statements: string[] = [];
    let db: Sequelize;
    let orders: SequelizeOrderQueryV2Repository;
    let products: StoreProductRepository;

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = new Sequelize(target, env.DATABASE_USER, env.DATABASE_PASSWORD, {
            host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres",
            logging: (sql) => { statements.push(sql.replace(/^Executing \([^)]*\): /, "")); },
        });
        const persistence = createSalesV2Persistence(db);
        orders = new SequelizeOrderQueryV2Repository(persistence);
        products = new StoreProductRepository(persistence);
    }, 30_000);
    afterAll(async () => db?.close());

    /** Explains the page query the API really sent. With other plans off, a Sort only shows up when no index has the order. */
    const planOfPage = async (list: () => Promise<unknown>) => {
        statements.length = 0;
        await list();
        const page = statements.filter((sql) => /ORDER BY.* LIMIT /s.test(sql));
        expect(page).toHaveLength(1);
        return db.transaction(async (transaction) => {
            for (const plan of ["seqscan", "bitmapscan", "sort"]) await db.query(`SET LOCAL enable_${plan} = off`, { transaction });
            const [row] = await db.query<{ "QUERY PLAN": [{ Plan: PlanNode }] }>(
                `EXPLAIN (FORMAT JSON) ${page[0]}`, { type: QueryTypes.SELECT, transaction });
            const nodes = flatten(row["QUERY PLAN"][0].Plan);
            const scan = nodes[nodes.length - 1];
            return { nodes, steps: nodes.map((node) => node["Node Type"]), index: scan["Index Name"], bound: scan["Index Cond"], filter: scan.Filter };
        });
    };

    it.each<[string, OrderVisibility, string, string[]]>([
        ["the whole shop", { customerId: null, branchIds: null }, "idx_orders_store_placed", ["store_id"]],
        ["one branch", { customerId: null, branchIds: [serializeEntityId("2")] }, "idx_orders_branch_placed", ["store_id", "fulfillment_branch_id"]],
        ["one customer", { customerId: serializeEntityId("3"), branchIds: [] }, "idx_orders_customer_placed", ["store_id", "customer_id"]],
    ])("lists the orders of %s", async (_of, visible, index, columns) => {
        const plan = await planOfPage(() => orders.list(scope, visible, 1, 20));
        expect(plan).toMatchObject({ steps: ["Limit", "Index Scan"], index, filter: undefined });
        for (const column of columns) expect(plan.bound).toContain(column);
    });

    it("counts what waits in one shop without reading the orders and payments of the others", async () => {
        statements.length = 0;
        await orders.search(scope, null, shopOrdersQuery.parse({ need: "any" }));
        const waiting = statements.filter((sql) => sql.includes("w.need"));
        expect(waiting).toHaveLength(2);
        for (const sql of waiting) {
            const [row] = await db.transaction(async (transaction) => {
                await db.query("SET LOCAL enable_seqscan = off", { transaction });
                return db.query<{ "QUERY PLAN": [{ Plan: PlanNode }] }>(`EXPLAIN (FORMAT JSON) ${sql}`, { type: QueryTypes.SELECT, transaction });
            });
            const plan = row!["QUERY PLAN"][0].Plan;
            // A hashed subplan reads its table once for the whole platform.
            expect(JSON.stringify(plan)).not.toContain("hashed SubPlan");
            expect(flatten(plan).map((node) => node["Index Name"])).toEqual(expect.arrayContaining(["idx_orders_open", "idx_orders_cancelled"]));
        }
    });

    it("lists the products of one status in the back office, with or without a category", async () => {
        for (const categoryId of [undefined, "4"]) {
            const { nodes } = await planOfPage(() => products.list(scope, { page: 1, limit: 20, status: "active", categoryId }));
            const page = nodes.find((node) => node["Node Type"] === "Limit")!.Plans![0]!;
            expect(page).toMatchObject({ "Node Type": "Index Scan", "Index Name": "idx_products_store_status_created" });
            expect(page["Index Cond"]).toMatch(/store_id.*status/);
        }
    });

    it("drops the indexes the new ones replace, so a write maintains no more of them", async () => {
        const indexes = await db.query<{ name: string }>(
            "SELECT indexname AS name FROM pg_indexes WHERE schemaname = current_schema() AND tablename IN ('orders', 'products')",
            { type: QueryTypes.SELECT });
        const names = indexes.map((row) => row.name);
        for (const replaced of ["idx_orders_status_created", "idx_orders_branch_status_created", "idx_orders_customer_created",
            "idx_products_status_created"]) expect(names).not.toContain(replaced);
    });
});
