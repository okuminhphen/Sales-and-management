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
import { DeliveryShipmentV2Service } from "../../src/modules/commerce/application/delivery-shipment-v2.service.js";
import { OrderCheckoutV2Service } from "../../src/modules/commerce/application/order-checkout-v2.service.js";
import { OrderConfirmationV2Service } from "../../src/modules/commerce/application/order-confirmation-v2.service.js";
import { OrderQueryV2Service } from "../../src/modules/commerce/application/order-query-v2.service.js";
import { SequelizeDeliveryShipmentV2Repository } from "../../src/modules/commerce/persistence/delivery-shipment-v2.repository.js";
import { SequelizeOrderCheckoutV2Repository } from "../../src/modules/commerce/persistence/order-checkout-v2.repository.js";
import { SequelizeOrderConfirmationV2Repository } from "../../src/modules/commerce/persistence/order-confirmation-v2.repository.js";
import { SequelizeOrderQueryV2Repository } from "../../src/modules/commerce/persistence/order-query-v2.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { InventoryReservationConsumeV2Service } from "../../src/modules/inventory-transfer/application/inventory-reservation-consume-v2.service.js";
import { SequelizeInventoryReservationV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-reservation-v2.repository.js";
import { SequelizeInventoryReturnRestockV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-return-restock-v2.repository.js";
import { PaymentStatusV2Service } from "../../src/modules/payment/application/payment-status-v2.service.js";
import { VnPayAttemptV2Service } from "../../src/modules/payment/application/vnpay-attempt-v2.service.js";
import type { VnPayGatewayPort } from "../../src/modules/payment/application/vnpay-gateway.port.js";
import type { ApplyVnPayCallback } from "../../src/modules/payment/application/vnpay-payment-callback-v2.service.js";
import { SequelizePaymentStatusV2Repository } from "../../src/modules/payment/persistence/payment-status-v2.repository.js";
import { SequelizeVnPayAttemptV2Repository } from "../../src/modules/payment/persistence/vnpay-attempt-v2.repository.js";
import { SequelizeVnPayPaymentCallbackV2Repository } from "../../src/modules/payment/persistence/vnpay-payment-callback-v2.repository.js";
import { createPaymentV2Router } from "../../src/routes/payment-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId, serializeMoney } from "../../src/shared/contracts/database-scalars.js";
import { joinTestShop, need, openTestBuyer, openTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

type Side = { owner: V2AccessContext; buyer: V2AccessContext; shop: StockedShop; total: string };
const tables = ["orders", "payments", "payment_events", "refunds", "returns", "return_items", "shipments",
    "inventories", "inventory_movements"];
const kind = (value: string) => ({ kind: value });
const eid = serializeEntityId;

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Payments, returns and shipments of two shops on PostgreSQL", () => {
    let db: Sequelize;
    let persistence: V2Persistence;
    let happyshop: V2AccessContext, platformAdmin: string, size: string;
    /** One buyer in two shops that share codes, SKUs and keys but not prices. */
    let a: Side, b: Side;
    let checkout: OrderCheckoutV2Service, confirmation: OrderConfirmationV2Service, consume: InventoryReservationConsumeV2Service;
    let attempts: VnPayAttemptV2Service, callbacks: SequelizeVnPayPaymentCallbackV2Repository, status: PaymentStatusV2Service;
    let restock: SequelizeInventoryReturnRestockV2Repository, shipments: DeliveryShipmentV2Service;

    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const rows = <T extends object>(sql: string, replacements: unknown[] = []) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const run = (sql: string, replacements: unknown[] = []) => db.query(sql, { replacements });
    const insert = async (sql: string, replacements: unknown[]) => (await rows<{ id: string }>(`${sql} RETURNING id`, replacements))[0]!.id;
    const snapshot = async () => Promise.all([a, b].flatMap(({ owner }) => tables.map((table) =>
        rows(`SELECT * FROM ${table} WHERE store_id = ? ORDER BY id`, [owner.storeId]))));
    const counts = async (storeId: string, ...names: string[]) => Promise.all(names.map(async (table) =>
        Number((await rows<{ n: string }>(`SELECT COUNT(*) AS n FROM ${table} WHERE store_id = ?`, [storeId]))[0]!.n)));

    const placed = async ({ buyer, shop }: Side): Promise<string> => need(await checkout.checkoutOnlinePickup(buyer, {
        checkoutKey: randomUUID(), branchId: shop.outlet, items: [{ variantId: shop.variant, quantity: 1 }],
        recipientName: "Lan", recipientPhone: "0900000000", voucherCode: null }), "orderId");
    const opened = async (side: Side, orderId: string, requestKey: string = randomUUID()): Promise<string> =>
        need(await attempts.reserve(side.buyer, { orderId, requestKey }), "paymentId");
    /** What the gateway returns after it has verified a signed callback. It never names a shop. */
    const paidCallback = (paymentId: string, amount: string, transaction: string = randomUUID()): ApplyVnPayCallback => ({
        kind: "verified", paymentId: eid(paymentId), transactionReference: `V2${paymentId}`, amount: serializeMoney(amount),
        providerTransactionId: transaction, outcome: "completed", responseCode: "00", transactionStatus: "00", eventKey: `event-${transaction}` });
    /** An order whose goods have left the outlet. */
    const handedOver = async (side: Side) => {
        const orderId = await placed(side);
        await callbacks.apply(paidCallback(await opened(side, orderId), side.total));
        expect(await confirmation.confirm(side.owner, orderId)).toMatchObject(kind("confirmed"));
        await run("UPDATE orders SET fulfillment_status = 'fulfilled' WHERE id = ?", [orderId]);
        const [line] = await rows<{ item: string; hold: string }>(`SELECT oi.id AS item, r.id AS hold FROM order_items oi
            JOIN inventory_reservations r ON r.order_item_id = oi.id WHERE oi.order_id = ?`, [orderId]);
        expect(await consume.consume(side.owner, line!.hold, randomUUID())).toMatchObject(kind("consumed"));
        return { orderId, item: line!.item };
    };
    /** An inspected return at a second outlet, which has never stocked the product. */
    const returned = async (side: Side) => {
        const { storeId } = side.owner;
        const { orderId, item } = await handedOver(side);
        const depot = await insert(`INSERT INTO branches (store_id, code, name, type, address, created_at, updated_at)
            SELECT store_id, ?, name, type, address, created_at, updated_at FROM branches WHERE id = ?`,
            [`KHO-${randomUUID().slice(0, 8).toUpperCase()}`, side.shop.outlet]);
        const returnId = await insert(`INSERT INTO returns (store_id, code, request_key, order_id, receiving_branch_id, status, reason,
            inspected_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'inspected', 'Test', statement_timestamp(), statement_timestamp(),
            statement_timestamp())`, [storeId, `RET-${orderId}`, `ret-${orderId}`, orderId, depot]);
        const returnItem = await insert(`INSERT INTO return_items (store_id, return_id, order_item_id, requested_quantity, approved_quantity,
            received_quantity, restocked_quantity, created_at, updated_at) VALUES (?, ?, ?, 1, 1, 1, 1, statement_timestamp(), statement_timestamp())`,
            [storeId, returnId, item]);
        return { depot, returnItem: eid(returnItem) };
    };
    const parcel = async (side: Side) => {
        const orderId = await placed(side);
        await run("UPDATE orders SET fulfillment_type = 'delivery' WHERE id = ?", [orderId]);
        return { orderId, provider: "ghn", providerRequestKey: `delivery:${orderId}:1`, recipientName: "Lan", recipientPhone: "0900000000",
            shippingAddress: "1 Lê Lợi", provinceId: null, districtId: null, wardCode: null, codAmount: side.total };
    };

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        const email = `payment-admin-${randomUUID()}@example.test`;
        await seedV2Database(db, { email, password: "scope-admin-password-123" });
        const [admin] = await rows<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [email]);
        happyshop = (await new SequelizeV2AccessContextRepository(persistence).findActiveByAccountId(admin!.id))!;
        platformAdmin = `Bearer ${signV2AccessToken({ version: 2, accountId: admin!.id, customerId: null,
            employeeId: null, roleGrants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" } }] })}`;
        size = await insert("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp())",
            [`size-${randomUUID()}`]);

        const holds = new SequelizeInventoryReservationV2Repository(persistence);
        checkout = new OrderCheckoutV2Service({ repository: new SequelizeOrderCheckoutV2Repository(persistence) });
        confirmation = new OrderConfirmationV2Service({ repository: new SequelizeOrderConfirmationV2Repository(persistence) });
        consume = new InventoryReservationConsumeV2Service({ repository: holds });
        attempts = new VnPayAttemptV2Service({ repository: new SequelizeVnPayAttemptV2Repository(persistence) });
        callbacks = new SequelizeVnPayPaymentCallbackV2Repository(persistence);
        status = new PaymentStatusV2Service({ repository: new SequelizePaymentStatusV2Repository(persistence),
            orders: new OrderQueryV2Service({ repository: new SequelizeOrderQueryV2Repository(persistence) }) });
        restock = new SequelizeInventoryReturnRestockV2Repository(persistence);
        shipments = new DeliveryShipmentV2Service({ repository: new SequelizeDeliveryShipmentV2Repository(persistence) });
    }, 60_000);
    beforeEach(async () => {
        const lan = await openTestBuyer(persistence);
        const open = async (total: string): Promise<Side> => {
            const owner = await openTestShop(persistence);
            return { owner, total, shop: await stockTestShop(persistence, owner, { size, price: total, suffix }),
                buyer: await joinTestShop(persistence, lan, owner.storeId) };
        };
        a = await open("100.0000");
        b = await open("200.0000");
    }, 30_000);
    afterAll(async () => db?.close());

    it("collects the money of each order in its own shop", async () => {
        const legacy = await counts(happyshop.storeId, "payments", "payment_events");
        const requestKey = randomUUID();
        const transaction = randomUUID();
        for (const side of [a, b]) {
            const orderId = await placed(side);
            const attempt = await attempts.reserve(side.buyer, { orderId, requestKey });
            expect(attempt).toMatchObject({ kind: "created", amount: side.total });
            expect(await attempts.reserve(side.buyer, { orderId, requestKey })).toEqual({ ...attempt, kind: "replayed" });
            expect(await status.read(side.owner, orderId)).toMatchObject({ status: { paymentStatus: "pending", amountPaid: "0.0000" } });

            // Both shops see the same provider transaction and event key.
            const callback = paidCallback(need(attempt, "paymentId"), side.total, transaction);
            expect(await callbacks.apply(callback)).toMatchObject({ kind: "processed", status: "completed" });
            expect(await callbacks.apply(callback)).toMatchObject({ kind: "replayed", status: "completed" });
            expect(await status.read(side.owner, orderId)).toMatchObject({ status: { paymentStatus: "paid", amountPaid: side.total } });
            expect(await confirmation.confirm(side.owner, orderId)).toEqual({ kind: "confirmed", orderId });
            expect(await counts(side.owner.storeId, "payments", "payment_events")).toEqual([1, 1]);
        }
        expect(await counts(happyshop.storeId, "payments", "payment_events")).toEqual(legacy);
    });

    it("still reports a transaction that is used twice in one shop", async () => {
        const transaction = randomUUID();
        const [first, second] = [await opened(a, await placed(a)), await opened(a, await placed(a))];
        expect(await callbacks.apply(paidCallback(first, a.total, transaction))).toMatchObject(kind("processed"));
        const reused = paidCallback(second, a.total, transaction);
        expect(await callbacks.apply(reused)).toMatchObject(kind("provider_event_conflict"));
        expect(await callbacks.apply({ ...reused, eventKey: randomUUID() })).toMatchObject(kind("provider_transaction_conflict"));
    });

    it("records money that arrives after the shop was suspended", async () => {
        const payment = await opened(b, await placed(b));
        await run("UPDATE stores SET status = 'suspended' WHERE id = ?", [b.owner.storeId]);
        expect(await callbacks.apply(paidCallback(payment, b.total))).toMatchObject({ kind: "processed", status: "completed" });
        expect(await counts(b.owner.storeId, "payment_events")).toEqual([1]);
    });

    it("shows and opens no payment of another shop", async () => {
        const paid = await placed(b);
        const payment = await opened(b, paid);
        await callbacks.apply(paidCallback(payment, b.total));
        await insert(`INSERT INTO refunds (store_id, payment_id, idempotency_key, amount, status, reason, created_at, updated_at)
            VALUES (?, ?, ?, '1.0000', 'pending', 'Test', statement_timestamp(), statement_timestamp())`, [b.owner.storeId, payment, randomUUID()]);
        const waiting = await placed(b);
        const before = await snapshot();

        const facts = new SequelizePaymentStatusV2Repository(persistence);
        expect(await facts.read(a.owner, eid(paid))).toEqual({ payments: [], refunds: [] });
        expect(await facts.read(b.owner, eid(paid))).toMatchObject({ payments: [{ status: "completed" }], refunds: [{ status: "pending" }] });
        expect(await status.read(a.owner, paid)).toEqual(kind("order_not_found"));
        expect(await status.read(a.buyer, paid)).toEqual(kind("order_not_found"));

        expect(await attempts.reserve(a.buyer, { orderId: waiting, requestKey: "k" })).toEqual(kind("forbidden"));
        // The customer id of the other shop opens nothing either.
        expect(await new SequelizeVnPayAttemptV2Repository(persistence).reserve(a.owner,
            { orderId: eid(waiting), customerId: eid(b.buyer.customerId), requestKey: "k" })).toEqual(kind("forbidden"));
        expect(await snapshot()).toEqual(before);
    });

    it("puts returned goods back into the shop that sold them", async () => {
        const actor = eid(a.owner.accountId);
        const key = `restock-${randomUUID()}`;
        for (const side of [a, b]) {
            const { depot, returnItem } = await returned(side);
            expect(await restock.restockReturnItem(side.owner, returnItem, key, actor)).toEqual({ kind: "restocked", balanceAfter: 1 });
            expect(await restock.restockReturnItem(side.owner, returnItem, key, actor)).toEqual({ kind: "replayed", balanceAfter: 1 });
            expect(await rows(`SELECT store_id AS "storeId", stock FROM inventories WHERE branch_id = ?`, [depot]))
                .toEqual([{ storeId: side.owner.storeId, stock: 1 }]);
            expect(await rows(`SELECT store_id AS "storeId" FROM inventory_movements WHERE return_item_id = ?`, [returnItem]))
                .toEqual([{ storeId: side.owner.storeId }]);
        }
        const { returnItem } = await returned(b);
        const before = await snapshot();
        expect(await restock.restockReturnItem(a.owner, returnItem, randomUUID(), actor)).toEqual(kind("return_item_not_ready"));
        expect(await snapshot()).toEqual(before);
    });

    it("prepares parcels only for orders of the shop", async () => {
        const [mine, theirs] = [await parcel(a), await parcel(b)];
        for (const [side, input] of [[a, mine], [b, theirs]] as const) {
            const created = await shipments.create(side.owner, input);
            expect(created).toMatchObject(kind("created"));
            expect(await shipments.create(side.owner, input)).toEqual({ ...created, kind: "replayed" });
            expect(await counts(side.owner.storeId, "shipments")).toEqual([1]);
        }
        const next = await parcel(b);
        const before = await snapshot();
        expect(await shipments.create(a.owner, next)).toEqual(kind("order_not_found"));
        // The carrier sees this key without a shop, so it stays unique across shops.
        expect(await shipments.create(b.owner, { ...next, providerRequestKey: mine.providerRequestKey })).toEqual(kind("idempotency_conflict"));
        expect(await snapshot()).toEqual(before);
    });

    it("keeps the public payment routes working without a shop in their path", async () => {
        let verified: ReturnType<VnPayGatewayPort["verifyCallback"]> = { kind: "invalid", reason: "invalid_signature" };
        const gateway: VnPayGatewayPort = { verifyCallback: () => verified, createPaymentUrl: () => { throw new Error("Not used."); } };
        const app = express();
        app.use(express.json());
        app.use(createPaymentV2Router({ persistence, gateway }));
        const orderId = await placed(b);
        verified = paidCallback(await opened(b, orderId), b.total);

        const back = await request(app).get("/payment-return").query({ vnp_TxnRef: "x" }).expect(303);
        expect(new URL(back.headers.location!).searchParams.get("orderId")).toBe(orderId);
        expect(await counts(b.owner.storeId, "payment_events")).toEqual([0]);
        const ipn = () => request(app).get("/vnpay/ipn").query({ vnp_TxnRef: "x" }).expect(200);
        expect((await ipn()).body.RspCode).toBe("00");
        expect((await ipn()).body.RspCode).toBe("02");
        expect(await counts(b.owner.storeId, "payment_events")).toEqual([1]);
        verified = { ...verified, paymentId: eid("9000000000000000000") };
        expect((await ipn()).body.RspCode).toBe("01");
        await request(app).get(`/order/${orderId}/payment-status`).set("Authorization", platformAdmin).expect(404);
    });
});
