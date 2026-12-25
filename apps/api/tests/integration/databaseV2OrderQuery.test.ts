import crypto from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QueryTypes, Sequelize } from "sequelize";
import { env } from "../../src/config/env.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { OrderQueryV2Service } from "../../src/modules/commerce/application/order-query-v2.service.js";
import { SequelizeOrderQueryV2Repository } from "../../src/modules/commerce/persistence/order-query-v2.repository.js";
import { createOrderReadV2Router } from "../../src/modules/commerce/interfaces/http/order-read-v2.routes.js";
import type { V2AuthenticatedRequest } from "../../src/modules/identity-access/interfaces/http/v2-auth.middleware.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { HAPPYSHOP } from "./support/happyshop.js";

const runDatabaseV2Tests = process.env.RUN_DATABASE_V2_TESTS === "true";

describe.skipIf(!runDatabaseV2Tests)("Database V2 order read scope on PostgreSQL", () => {
    let sequelize: Sequelize;
    let service: OrderQueryV2Service;
    const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    const one = async <Row extends object>(sql: string, replacements: unknown[]): Promise<Row> => {
        const rows = await sequelize.query<Row>(sql, { replacements, type: QueryTypes.SELECT });
        if (!rows[0]) throw new Error("Missing order read fixture.");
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
        service = new OrderQueryV2Service({ repository:
            new SequelizeOrderQueryV2Repository(createSalesV2Persistence(sequelize)) });
    });
    afterAll(async () => { await sequelize?.close(); });

    it("filters by customer or branch in SQL before pagination and hides foreign detail", async () => {
        const branchIds: string[] = [];
        const customerIds: string[] = [];
        for (const label of ["A", "B"]) {
            const code = `OQ-${label}-${suffix}`.toUpperCase();
            await sequelize.query(
                `INSERT INTO branches (store_id, code, name, address, type, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 'Test', 'branch', statement_timestamp(), statement_timestamp())`,
                { replacements: [code, `Order query ${label}`] },
            );
            branchIds.push((await one<{ id: string }>("SELECT id FROM branches WHERE code = ?", [code])).id);
            const name = `Order query customer ${label} ${suffix}`;
            await sequelize.query(
                `INSERT INTO customers (store_id, account_id, full_name, status, loyalty_points, created_at, updated_at) VALUES (${HAPPYSHOP}, NULL, ?, 'active', 0, statement_timestamp(), statement_timestamp())`,
                { replacements: [name] },
            );
            customerIds.push((await one<{ id: string }>("SELECT id FROM customers WHERE full_name = ?", [name])).id);
        }
        const createdIds: string[] = [];
        for (const index of [0, 1, 2]) {
            const key = `order-query-${index}-${suffix}`;
            const customerId = customerIds[index === 2 ? 0 : index];
            const branchId = branchIds[index === 1 ? 1 : 0];
            const fulfillmentType = index === 2 ? "delivery" : "store_pickup";
            await sequelize.query(
                `INSERT INTO orders (store_id, code, checkout_key, customer_id, fulfillment_branch_id,
                    channel, fulfillment_type, fulfillment_status, status, currency,
                    subtotal_amount, discount_amount, shipping_fee, total_amount,
                    customer_name, placed_at, created_at, updated_at)
                 VALUES (${HAPPYSHOP}, ?, ?, ?, ?, 'online', ?, 'unfulfilled', 'pending', 'VND',
                    '25.0000', '0.0000', '0.0000', '25.0000', ?, statement_timestamp(), statement_timestamp(), statement_timestamp())`,
                { replacements: [key, key, customerId, branchId, fulfillmentType, `Buyer ${index}`] },
            );
            const orderId = (await one<{ id: string }>("SELECT id FROM orders WHERE checkout_key = ?", [key])).id;
            createdIds.push(orderId);
            await sequelize.query(
                `INSERT INTO order_items (store_id, order_id, product_id, product_variant_id,
                    sku_snapshot, product_name_snapshot, options_snapshot, image_snapshot, unit_price,
                    discount_amount, quantity, line_total, created_at)
                 VALUES (${HAPPYSHOP}, ?, NULL, NULL, ?, 'Snapshot product', '[{"code":"size","label":"Cỡ","value":"M"}]', ?, '25.0000', '0.0000', 1,
                    '25.0000', statement_timestamp())`,
                { replacements: [orderId, `SKU-${index}-${suffix}`, JSON.stringify([`/snapshot-${index}.jpg`])] },
            );
        }
        await sequelize.query(
            `INSERT INTO shipments (store_id, order_id, provider, provider_request_key, tracking_number,
                recipient_name, recipient_phone, shipping_address, status, carrier_fee, cod_amount,
                created_at, updated_at)
             VALUES (${HAPPYSHOP}, ?, 'test-carrier', ?, 'TRACK-ORDER-QUERY', 'Recipient', '0900000000',
                'Private delivery address', 'shipping', '12.0000', '25.0000',
                statement_timestamp(), statement_timestamp())`,
            { replacements: [createdIds[2], `shipment-order-query-${suffix}`] },
        );
        const owner: V2AccessContext = {
            accountId: "1", storeId: "1", customerId: customerIds[0]!, employeeId: null,
            grants: [{ roleCode: "CUSTOMER", scope: { type: "global" }, permissions: ["order.read.own"] }],
        };
        const branchStaff: V2AccessContext = {
            accountId: "2", storeId: "1", customerId: null, employeeId: "1",
            grants: [{ roleCode: "BRANCH_MANAGER", scope: { type: "branch", branchId: branchIds[1]! },
                permissions: ["order.read.branch"] }],
        };
        const ownPage = await service.listOwn(owner, 1, 1);
        expect(ownPage.kind).toBe("orders");
        if (ownPage.kind !== "orders") throw new Error("Expected own orders.");
        expect(ownPage.page.totalItems).toBe(2);
        expect(ownPage.page.orders).toHaveLength(1);
        expect(ownPage.page.orders[0]?.items[0]?.skuSnapshot).toBe(`SKU-2-${suffix}`);
        expect(ownPage.page.orders[0]?.items[0]).toMatchObject({ productId: null,
            imageSnapshot: ["/snapshot-2.jpg"] });
        expect(ownPage.page.orders[0]?.totalAmount).toBe("25.0000");
        expect(ownPage.page.orders[0]).toMatchObject({ shipment: {
            provider: "test-carrier", status: "shipping", trackingNumber: "TRACK-ORDER-QUERY",
            codAmount: "25.0000", shippedAt: null, deliveredAt: null, returnedAt: null,
        } });
        const branchPage = await service.listBranch(branchStaff, branchIds[1], 1, 10);
        expect(branchPage.kind).toBe("orders");
        if (branchPage.kind !== "orders") throw new Error("Expected branch orders.");
        expect(branchPage.page.orders.map((order) => order.id)).toEqual([createdIds[1]]);
        expect(await service.detail(branchStaff, createdIds[0])).toEqual({ kind: "order_not_found" });
        expect((await service.detail(owner, createdIds[2])).kind).toBe("order");
        expect(await service.detail(owner, createdIds[1])).toEqual({ kind: "order_not_found" });
        const ownerApp = express();
        ownerApp.use("/api/v1", createOrderReadV2Router({ query: service, auth: (req, _res, next) => {
            (req as V2AuthenticatedRequest).v2AccessContext = owner;
            next();
        } }));
        const ownerResponse = await request(ownerApp).get("/api/v1/order/read/999?page=1&limit=10");
        expect(ownerResponse.status).toBe(200);
        expect(ownerResponse.body.pagination.totalItems).toBe(2);
        expect(ownerResponse.body.DT[0].ordersDetails[0].productImage).toEqual(["/snapshot-2.jpg"]);
        expect(ownerResponse.body.DT.map((row: { id: string }) => row.id).sort())
            .toEqual([createdIds[0], createdIds[2]].sort());
        const ownDetailResponse = await request(ownerApp).get(`/api/v1/order/${createdIds[2]}`);
        expect(ownDetailResponse.body.DT.id).toBe(createdIds[2]);
        expect(ownDetailResponse.body.DT.shipment).toMatchObject({ status: "shipping",
            trackingNumber: "TRACK-ORDER-QUERY", codAmount: "25.0000" });
        expect(ownDetailResponse.body.DT.shipment).not.toHaveProperty("providerRequestKey");
        expect(ownDetailResponse.body.DT.shipment).not.toHaveProperty("carrierFee");
        expect(ownDetailResponse.body.DT.shipment).not.toHaveProperty("shippingAddress");
        await request(ownerApp).get(`/api/v1/order/${createdIds[1]}`).expect(404);
        const staffApp = express();
        staffApp.use("/api/v1", createOrderReadV2Router({ query: service, auth: (req, _res, next) => {
            (req as V2AuthenticatedRequest).v2AccessContext = branchStaff;
            next();
        } }));
        await request(staffApp).get(`/api/v1/order/branch/${branchIds[0]}`).expect(403);
        const staffResponse = await request(staffApp).get(`/api/v1/order/branch/${branchIds[1]}`);
        expect(staffResponse.body.DT.map((row: { id: string }) => row.id)).toEqual([createdIds[1]]);
    });
});
