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
import { CatalogCategoryCommandV2Service } from "../../src/modules/catalog/application/catalog-category-command-v2.service.js";
import { CatalogProductCommandV2Service } from "../../src/modules/catalog/application/catalog-product-command-v2.service.js";
import { CatalogVariantCommandV2Service } from "../../src/modules/catalog/application/catalog-variant-command-v2.service.js";
import { SequelizeCatalogCategoryCommandV2Repository } from "../../src/modules/catalog/persistence/catalog-category-command-v2.repository.js";
import { SequelizeCatalogProductCommandV2Repository } from "../../src/modules/catalog/persistence/catalog-product-command-v2.repository.js";
import { SequelizeCatalogVariantCommandV2Repository } from "../../src/modules/catalog/persistence/catalog-variant-command-v2.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { BranchV2Service } from "../../src/modules/identity-access/application/branch-v2.service.js";
import { EmployeeAssignmentV2Service } from "../../src/modules/identity-access/application/employee-assignment-v2.service.js";
import { EmployeeV2Service } from "../../src/modules/identity-access/application/employee-v2.service.js";
import { SequelizeBranchV2Repository } from "../../src/modules/identity-access/persistence/branch-v2.repository.js";
import { SequelizeEmployeeAssignmentV2Repository } from "../../src/modules/identity-access/persistence/employee-assignment-v2.repository.js";
import { SequelizeEmployeeV2Repository } from "../../src/modules/identity-access/persistence/employee-v2.repository.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { InventoryAdjustmentV2Service } from "../../src/modules/inventory-transfer/application/inventory-adjustment-v2.service.js";
import { InventoryBalanceV2Service } from "../../src/modules/inventory-transfer/application/inventory-balance-v2.service.js";
import { InventoryBranchQueryV2Service } from "../../src/modules/inventory-transfer/application/inventory-branch-query-v2.service.js";
import { ProductAvailabilityV2Service } from "../../src/modules/inventory-transfer/application/product-availability-v2.service.js";
import { StockRequestDecisionV2Service } from "../../src/modules/inventory-transfer/application/stock-request-decision-v2.service.js";
import { StockRequestV2Service } from "../../src/modules/inventory-transfer/application/stock-request-v2.service.js";
import { TransferApprovalV2Service } from "../../src/modules/inventory-transfer/application/transfer-approval-v2.service.js";
import { TransferClosureV2Service } from "../../src/modules/inventory-transfer/application/transfer-closure-v2.service.js";
import { TransferDiscrepancyV2Service } from "../../src/modules/inventory-transfer/application/transfer-discrepancy-v2.service.js";
import { TransferDispatchV2Service } from "../../src/modules/inventory-transfer/application/transfer-dispatch-v2.service.js";
import { TransferQueryV2Service } from "../../src/modules/inventory-transfer/application/transfer-query-v2.service.js";
import { TransferReceiptV2Service } from "../../src/modules/inventory-transfer/application/transfer-receipt-v2.service.js";
import { SequelizeInventoryAdjustmentV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-adjustment-v2.repository.js";
import { SequelizeInventoryBalanceV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-balance-v2.repository.js";
import { SequelizeInventoryBranchV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-branch-query-v2.repository.js";
import { SequelizeInventoryTransferDispatchV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-transfer-dispatch-v2.repository.js";
import { SequelizeInventoryTransferReceiptV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-transfer-receipt-v2.repository.js";
import { SequelizeInventoryTransferReleaseV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-transfer-release-v2.repository.js";
import { SequelizeInventoryTransferReservationV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-transfer-reservation-v2.repository.js";
import { SequelizeProductAvailabilityV2Repository } from "../../src/modules/inventory-transfer/persistence/product-availability-v2.repository.js";
import { SequelizeStockRequestDecisionV2Repository } from "../../src/modules/inventory-transfer/persistence/stock-request-decision-v2.repository.js";
import { SequelizeStockRequestV2Repository } from "../../src/modules/inventory-transfer/persistence/stock-request-v2.repository.js";
import { SequelizeTransferApprovalV2Repository } from "../../src/modules/inventory-transfer/persistence/transfer-approval-v2.repository.js";
import { SequelizeTransferClosureV2Repository } from "../../src/modules/inventory-transfer/persistence/transfer-closure-v2.repository.js";
import { SequelizeTransferDiscrepancyV2Repository } from "../../src/modules/inventory-transfer/persistence/transfer-discrepancy-v2.repository.js";
import { SequelizeTransferDispatchV2Repository } from "../../src/modules/inventory-transfer/persistence/transfer-dispatch-v2.repository.js";
import { SequelizeTransferQueryV2Repository } from "../../src/modules/inventory-transfer/persistence/transfer-query-v2.repository.js";
import { SequelizeTransferReceiptV2Repository } from "../../src/modules/inventory-transfer/persistence/transfer-receipt-v2.repository.js";
import { createIdentityV2Router } from "../../src/routes/identity-v2.js";
import { createInventoryTransferV2Router } from "../../src/routes/inventory-transfer-v2.js";
import { createInventoryV2Router } from "../../src/routes/inventory-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { openTestShop } from "./support/testShop.js";

type Shop = { warehouse: string; outlet: string; employee: string; product: string; variant: string };
const tables = ["branches", "employees", "inventories", "inventory_reservations", "inventory_movements",
    "stock_requests", "stock_request_items", "stock_request_history",
    "transfer_receipts", "transfer_receipt_items", "transfer_history"];
const kind = (value: string) => ({ kind: value });
const eid = serializeEntityId;

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Branches, staff and stock of two shops on PostgreSQL", () => {
    let db: Sequelize;
    let persistence: V2Persistence;
    let app: express.Express;
    let platformAdmin: string, spareAccount: string, size: string;
    let happyshop: V2AccessContext, a: V2AccessContext, b: V2AccessContext;
    let inA: Shop, inB: Shop;

    let branches: BranchV2Service, employees: EmployeeV2Service, assignments: EmployeeAssignmentV2Service;
    let adjust: InventoryAdjustmentV2Service, balances: InventoryBalanceV2Service, stock: InventoryBranchQueryV2Service;
    let availability: ProductAvailabilityV2Service;
    let requests: StockRequestV2Service, decisions: StockRequestDecisionV2Service;
    let transfers: TransferQueryV2Service, approval: TransferApprovalV2Service, dispatch: TransferDispatchV2Service;
    let closure: TransferClosureV2Service, receipt: TransferReceiptV2Service, discrepancy: TransferDiscrepancyV2Service;
    let editCategory: CatalogCategoryCommandV2Service;
    let editProduct: CatalogProductCommandV2Service, editVariant: CatalogVariantCommandV2Service;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const count = async (table: string, storeId: string) => Number((await rows<{ n: string }>(
        `SELECT COUNT(*) AS n FROM ${table} WHERE store_id = ?`, [storeId]))[0]!.n);
    const snapshot = (storeId: string) => Promise.all(tables.map((table) =>
        rows(`SELECT * FROM ${table} WHERE store_id = ? ORDER BY id`, [storeId])));
    const need = <T extends object, K extends string>(result: T, key: K): string => {
        if (!(key in result)) throw new Error(`Fixture failed: ${JSON.stringify(result)}`);
        return String(result[key as unknown as keyof T]);
    };
    const need2 = (result: object, outer: string): string =>
        need((result as Record<string, object>)[outer] ?? result, "id");
    const account = async () => (await rows<{ id: string }>(`INSERT INTO accounts
        (email, status, email_verified_at, created_at, updated_at)
        VALUES (?, 'active', statement_timestamp(), statement_timestamp(), statement_timestamp()) RETURNING id`,
        [`${randomUUID()}@example.test`]))[0]!.id;

    /** The same branch codes, employee code and stock operation key in every shop. */
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const fill = async (owner: V2AccessContext): Promise<Shop> => {
        const place = async (code: string, type: "central" | "branch") => need2(await branches.create(owner,
            { code: `${code}-${suffix}`, name: code, address: "1 Lê Lợi", type }), "branch");
        const warehouse = await place("KHO", "central");
        const outlet = await place("QUAY", "branch");
        const employee = need2(await employees.create(owner,
            { branchId: outlet, code: `NV-${suffix}`, fullName: "An" }), "employee");
        const categoryId = need(await editCategory.create(owner, { name: "Ghế" }), "id");
        const product = need(await editProduct.create(owner,
            { name: "Ghế", price: "100.0000", categoryId, status: "active" }), "id");
        const variant = need(await editVariant.create(owner, product, { sizeId: size, sku: `GHE-${suffix}` }), "id");
        expect(await adjust.adjust(owner, { branchId: warehouse, variantId: variant, quantityDelta: 100,
            reason: "opening", idempotencyKey: `opening-${suffix}` })).toMatchObject({ kind: "adjusted", balanceAfter: 100 });
        return { warehouse, outlet, employee, product, variant };
    };
    /** Demand from the outlet to the warehouse, then the pending transfer that answers it. */
    const ask = async (owner: V2AccessContext, shop: Shop) => need(await requests.create(owner, {
        fromBranchId: shop.outlet, toBranchId: shop.warehouse,
        items: [{ productSizeId: shop.variant, quantity: 2 }] }), "id");
    const pendingTransfer = async (owner: V2AccessContext, shop: Shop) => {
        const requestId = await ask(owner, shop);
        const id = need(await decisions.approve(owner, requestId), "transferReceiptId");
        const [item] = await rows<{ id: string }>("SELECT id FROM transfer_receipt_items WHERE transfer_receipt_id = ?", [id]);
        return { requestId, id, item: item!.id };
    };
    const approvedTransfer = async (owner: V2AccessContext, shop: Shop) => {
        const transfer = await pendingTransfer(owner, shop);
        expect(await approval.approve(owner, transfer.id)).toMatchObject(kind("approved"));
        return transfer;
    };
    const sentTransfer = async (owner: V2AccessContext, shop: Shop) => {
        const transfer = await approvedTransfer(owner, shop);
        expect(await dispatch.dispatch(owner, transfer.id)).toMatchObject(kind("dispatched"));
        return transfer;
    };
    const all = (itemId: string) => [{ itemId, receivedQuantity: 2, lostQuantity: 0, nonSellableQuantity: 0 }];
    const oneLost = (itemId: string) => [{ itemId, receivedQuantity: 1, lostQuantity: 1, nonSellableQuantity: 0 }];

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        const email = `stock-admin-${randomUUID()}@example.test`;
        await seedV2Database(db, { email, password: "scope-admin-password-123" });
        const [admin] = await rows<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [email]);
        happyshop = (await new SequelizeV2AccessContextRepository(persistence).findActiveByAccountId(admin!.id))!;
        platformAdmin = `Bearer ${signV2AccessToken({ version: 2, accountId: admin!.id, customerId: null,
            employeeId: null, roleGrants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" } }] })}`;
        spareAccount = await account();
        const [row] = await rows<{ id: string }>(`INSERT INTO sizes (name, created_at, updated_at)
            VALUES (?, statement_timestamp(), statement_timestamp()) RETURNING id`, [`size-${randomUUID()}`]);
        size = row!.id;

        branches = new BranchV2Service({ repository: new SequelizeBranchV2Repository(persistence) });
        employees = new EmployeeV2Service({ repository: new SequelizeEmployeeV2Repository(persistence) });
        assignments = new EmployeeAssignmentV2Service({ repository: new SequelizeEmployeeAssignmentV2Repository(persistence) });
        adjust = new InventoryAdjustmentV2Service({ repository: new SequelizeInventoryAdjustmentV2Repository(persistence) });
        balances = new InventoryBalanceV2Service({ repository: new SequelizeInventoryBalanceV2Repository(persistence) });
        stock = new InventoryBranchQueryV2Service({ repository: new SequelizeInventoryBranchV2Repository(persistence) });
        availability = new ProductAvailabilityV2Service(new SequelizeProductAvailabilityV2Repository(persistence));
        requests = new StockRequestV2Service({ repository: new SequelizeStockRequestV2Repository(persistence) });
        decisions = new StockRequestDecisionV2Service({ repository: new SequelizeStockRequestDecisionV2Repository(persistence) });
        transfers = new TransferQueryV2Service({ repository: new SequelizeTransferQueryV2Repository(persistence) });
        approval = new TransferApprovalV2Service({ repository: new SequelizeTransferApprovalV2Repository(persistence) });
        dispatch = new TransferDispatchV2Service({ repository: new SequelizeTransferDispatchV2Repository(persistence) });
        closure = new TransferClosureV2Service({ repository: new SequelizeTransferClosureV2Repository(persistence) });
        receipt = new TransferReceiptV2Service({ repository: new SequelizeTransferReceiptV2Repository(persistence) });
        discrepancy = new TransferDiscrepancyV2Service({ repository: new SequelizeTransferDiscrepancyV2Repository(persistence) });
        editCategory = new CatalogCategoryCommandV2Service({ repository: new SequelizeCatalogCategoryCommandV2Repository(persistence) });
        editProduct = new CatalogProductCommandV2Service({ repository: new SequelizeCatalogProductCommandV2Repository(persistence) });
        editVariant = new CatalogVariantCommandV2Service({ repository: new SequelizeCatalogVariantCommandV2Repository(persistence) });
        app = express();
        app.use(express.json());
        app.use(createIdentityV2Router({ persistence }));
        app.use(createInventoryV2Router(persistence));
        app.use(createInventoryTransferV2Router({ persistence }));
    }, 60_000);
    beforeEach(async () => {
        a = await openTestShop(persistence);
        b = await openTestShop(persistence);
        inA = await fill(a);
        inB = await fill(b);
    }, 30_000);
    afterAll(async () => db?.close());

    it("writes a whole stock request and transfer into the shop of the caller", async () => {
        const before = await snapshot(happyshop.storeId);
        for (const [shop, ids] of [[a, inA], [b, inB]] as const) {
            const done = await sentTransfer(shop, ids);
            expect(await receipt.complete(shop, done.id, all(done.item))).toMatchObject(kind("completed"));
            const cancelled = await approvedTransfer(shop, ids);
            expect(await closure.cancel(shop, cancelled.id)).toEqual(kind("cancelled"));
            const lost = await sentTransfer(shop, ids);
            expect(await discrepancy.record(shop, lost.id, oneLost(lost.item), "vỡ")).toEqual(kind("recorded"));
            expect(await discrepancy.approve({ ...shop, accountId: spareAccount }, lost.id, "đồng ý"))
                .toMatchObject(kind("completed"));
            const changed = await ask(shop, ids);
            expect(await requests.update(shop, changed, { items: [{ productSizeId: ids.variant, quantity: 3 }] })).toEqual(kind("updated"));
            expect(await requests.cancel(shop, changed)).toEqual(kind("cancelled"));
            expect(await decisions.reject(shop, await ask(shop, ids), "hết hàng")).toEqual(kind("rejected"));
            const counts = Object.fromEntries(await Promise.all(tables.map(async (table) =>
                [table, await count(table, shop.storeId)] as const)));
            expect(counts).toEqual({ branches: 2, employees: 1, inventories: 2, inventory_reservations: 3,
                inventory_movements: 5, stock_requests: 5, stock_request_items: 5, stock_request_history: 11,
                transfer_receipts: 3, transfer_receipt_items: 3, transfer_history: 13 });
            expect(await balances.get(shop, ids.warehouse, ids.variant)).toMatchObject({ balance: { stock: 96, reserved: 0 } });
            expect(await balances.get(shop, ids.outlet, ids.variant)).toMatchObject({ balance: { stock: 3, reserved: 0 } });
        }
        expect(await snapshot(happyshop.storeId)).toEqual(before);
    });

    it("lists and counts only the asked shop", async () => {
        const requestInA = await ask(a, inA);
        await ask(b, inB);
        const transferInA = await approvedTransfer(a, inA);
        await approvedTransfer(b, inB);
        expect(await branches.list(a)).toMatchObject({ page: { totalItems: 2,
            branches: [{ id: inA.warehouse }, { id: inA.outlet }] } });
        // Customers do not collect at a warehouse.
        expect(await branches.listPickup(a)).toMatchObject({ page: { totalItems: 1, branches: [{ id: inA.outlet }] } });
        expect(await employees.listByBranch(a, inA.outlet)).toMatchObject({ page: { totalItems: 1, employees: [{ id: inA.employee }] } });
        expect(await requests.listPending(a, 1, 20)).toMatchObject({ page: { totalItems: 1, requests: [{ id: requestInA }] } });
        expect(await transfers.list(a, 1, 20)).toMatchObject({ page: { totalItems: 1, receipts: [{ id: transferInA.id }] } });
        expect(await stock.list(a, inA.warehouse)).toMatchObject({ products: [{ id: inA.product,
            sizes: [{ productSizeId: inA.variant, stock: 100, reserved: 2, available: 98 }] }] });
        expect(await availability.get(a, inA.product)).toMatchObject({ variants: [{ variantId: inA.variant, available: 98 }] });
    });

    it("answers records of another shop like missing ones", async () => {
        const transfer = await approvedTransfer(b, inB);
        expect(await branches.get(a, inB.outlet)).toEqual(kind("branch_not_found"));
        expect(await employees.listByBranch(a, inB.outlet)).toMatchObject({ page: { totalItems: 0, employees: [] } });
        expect(await stock.list(a, inB.warehouse)).toEqual(kind("branch_not_found"));
        expect(await balances.get(a, inB.warehouse, inB.variant)).toEqual(kind("inventory_not_found"));
        expect(await availability.get(a, inB.product)).toEqual(kind("product_not_found"));
        expect(await requests.listByBranch(a, inB.outlet, 1, 20)).toMatchObject({ page: { totalItems: 0, requests: [] } });
        expect(await transfers.detail(a, transfer.id)).toEqual(kind("transfer_not_found"));
    });

    it("rejects every branch, staff and stock command on another shop and changes nothing", async () => {
        const before = [await snapshot(a.storeId), await snapshot(b.storeId)];
        expect(await branches.update(a, inB.outlet, { name: "x" })).toEqual(kind("branch_not_found"));
        expect(await branches.assignManager(a, inB.outlet, inB.employee)).toEqual(kind("branch_not_found"));
        expect(await branches.assignManager(a, inA.outlet, inB.employee)).toEqual(kind("manager_not_eligible"));
        expect(await employees.create(a, { branchId: inB.outlet, code: "NV-X", fullName: "x" })).toEqual(kind("branch_not_found"));
        expect(await employees.update(a, inB.employee, { fullName: "x" })).toEqual(kind("employee_not_found"));
        expect(await employees.deactivate(a, inB.employee)).toEqual(kind("employee_not_found"));
        expect(await assignments.linkAccount(a, inB.employee, { accountId: spareAccount })).toEqual(kind("employee_not_found"));
        expect(await assignments.transfer(a, inB.employee, inA.outlet)).toEqual(kind("employee_not_found"));
        expect(await assignments.transfer(a, inA.employee, inB.outlet)).toEqual(kind("branch_not_found"));
        const move = { variantId: inB.variant, reason: "x", idempotencyKey: randomUUID() };
        expect(await adjust.adjust(a, { ...move, branchId: inB.warehouse, quantityDelta: -1 })).toEqual(kind("insufficient_stock"));
        for (const [branchId, variantId] of [[inB.warehouse, inB.variant], [inB.warehouse, inA.variant], [inA.warehouse, inB.variant]]) {
            expect(await adjust.adjust(a, { ...move, branchId, variantId, quantityDelta: 1 })).toEqual(kind("stock_target_not_found"));
        }
        const repository = new SequelizeEmployeeV2Repository(persistence);
        expect(await repository.updateEmployee(a, eid(inB.employee), eid(inB.outlet), { fullName: "x" })).toEqual(kind("employee_not_found"));
        expect(await repository.deactivateEmployee(a, eid(inB.employee), eid(inB.outlet))).toEqual(kind("branch_not_found"));
        expect([await snapshot(a.storeId), await snapshot(b.storeId)]).toEqual(before);
    });

    it("rejects every stock request command on another shop and changes nothing", async () => {
        const mine = await ask(a, inA);
        const theirs = await ask(b, inB);
        const before = [await snapshot(a.storeId), await snapshot(b.storeId)];
        const items = [{ productSizeId: inA.variant, quantity: 1 }];
        const foreignItems = [{ productSizeId: inB.variant, quantity: 1 }];
        expect(await requests.create(a, { fromBranchId: inB.outlet, toBranchId: inA.warehouse, items })).toEqual(kind("branch_not_found"));
        expect(await requests.create(a, { fromBranchId: inA.outlet, toBranchId: inB.warehouse, items })).toEqual(kind("branch_not_found"));
        expect(await requests.create(a, { fromBranchId: inA.outlet, toBranchId: inA.warehouse, items: foreignItems }))
            .toEqual(kind("variant_not_found"));
        expect(await requests.update(a, mine, { toBranchId: inB.warehouse })).toEqual(kind("branch_not_found"));
        expect(await requests.update(a, mine, { items: foreignItems })).toEqual(kind("variant_not_found"));
        // The same person may own both shops, so being the author of the request must not be enough.
        const author = { ...a, accountId: b.accountId };
        expect(await requests.update(author, theirs, { items })).toEqual(kind("request_not_found"));
        expect(await requests.cancel(author, theirs)).toEqual(kind("request_not_found"));
        expect(await decisions.approve(a, theirs)).toEqual(kind("request_not_found"));
        expect(await decisions.reject(a, theirs, "x")).toEqual(kind("request_not_found"));
        const repository = new SequelizeStockRequestV2Repository(persistence);
        expect(await repository.cancel(a, eid(theirs), eid(b.accountId), eid(inB.outlet))).toEqual(kind("request_not_found"));
        expect([await snapshot(a.storeId), await snapshot(b.storeId)]).toEqual(before);
    });

    it("rejects every transfer command on another shop and changes nothing", async () => {
        const pending = await pendingTransfer(b, inB);
        const approved = await approvedTransfer(b, inB);
        const sent = await sentTransfer(b, inB);
        const recorded = await sentTransfer(b, inB);
        expect(await discrepancy.record(b, recorded.id, oneLost(recorded.item), "vỡ")).toEqual(kind("recorded"));
        const done = await sentTransfer(b, inB);
        expect(await receipt.complete(b, done.id, all(done.item))).toMatchObject(kind("completed"));
        const before = [await snapshot(a.storeId), await snapshot(b.storeId)];
        const missing = kind("transfer_not_found");
        expect(await approval.approve(a, pending.id)).toEqual(missing);
        expect(await dispatch.dispatch(a, approved.id)).toEqual(missing);
        expect(await closure.cancel(a, approved.id)).toEqual(missing);
        expect(await closure.reject(a, pending.id, "x")).toEqual(missing);
        expect(await receipt.complete(a, sent.id, all(sent.item))).toEqual(missing);
        expect(await discrepancy.record(a, sent.id, oneLost(sent.item), "x")).toEqual(missing);
        expect(await discrepancy.approve(a, recorded.id, "x")).toEqual(missing);

        // The repositories hold the same line without the service in front of them.
        const actor = eid(a.accountId), from = eid(inB.warehouse), to = eid(inB.outlet);
        const lines = (item: string, lost: number) => [{ itemId: eid(item), receivedQuantity: 2 - lost, lostQuantity: lost, nonSellableQuantity: 0 }];
        expect(await new SequelizeTransferDispatchV2Repository(persistence).dispatch(a, eid(approved.id), actor, from)).toEqual(missing);
        expect(await new SequelizeTransferClosureV2Repository(persistence).close(a, eid(approved.id), actor, from, "cancelled", null)).toEqual(missing);
        expect(await new SequelizeTransferReceiptV2Repository(persistence).complete(a, eid(sent.id), actor, to, lines(sent.item, 0))).toEqual(missing);
        expect(await new SequelizeTransferDiscrepancyV2Repository(persistence).record(a, eid(sent.id), actor, to, lines(sent.item, 1), "x")).toEqual(missing);
        expect(await new SequelizeInventoryTransferReservationV2Repository(persistence).reserveTransferItem(a,
            { transferItemId: eid(approved.item), idempotencyKey: randomUUID() })).toEqual(kind("transfer_item_not_approvable"));
        expect(await new SequelizeInventoryTransferDispatchV2Repository(persistence).dispatchTransferItem(a,
            eid(sent.item), `transfer:${sent.id}:dispatch:${sent.item}`, actor)).toEqual(kind("transfer_item_not_dispatchable"));
        expect(await new SequelizeInventoryTransferReceiptV2Repository(persistence).receiveTransferItem(a,
            eid(done.item), randomUUID(), actor)).toEqual(kind("transfer_item_not_receivable"));
        expect(await new SequelizeInventoryTransferReleaseV2Repository(persistence).releaseCancelledTransferItem(a,
            eid(approved.item))).toEqual(kind("hold_not_found"));
        expect([await snapshot(a.storeId), await snapshot(b.storeId)]).toEqual(before);
    });

    it("does not tell a branch manager that a record of another shop exists", async () => {
        const managerOf = (branchId: string): V2AccessContext => ({ ...a, grants: [{ roleCode: "BRANCH_MANAGER",
            scope: { type: "branch", branchId },
            permissions: ["stock_request.manage.branch", "transfer.manage.branch", "transfer.read.branch"] }] });
        const manager = managerOf(inA.outlet);
        const asked = await ask(b, inB);
        const approved = await approvedTransfer(b, inB);
        const sent = await sentTransfer(b, inB);
        const missing = kind("transfer_not_found");
        expect(await requests.cancel(manager, asked)).toEqual(kind("request_not_found"));
        expect(await dispatch.dispatch(manager, approved.id)).toEqual(missing);
        expect(await closure.cancel(manager, approved.id)).toEqual(missing);
        expect(await receipt.complete(manager, sent.id, all(sent.item))).toEqual(missing);
        expect(await discrepancy.record(manager, sent.id, oneLost(sent.item), "x")).toEqual(missing);
        expect(await transfers.list(managerOf(inB.outlet), 1, 20)).toMatchObject({ page: { totalItems: 0, receipts: [] } });
    });

    it("accepts the same stock operation keys in two shops", async () => {
        const key = randomUUID();
        for (const [shop, ids] of [[a, inA], [b, inB]] as const) {
            const { id, item } = await pendingTransfer(shop, ids);
            const move = (status: string) => db.query("UPDATE transfer_receipts SET status = ? WHERE id = ?", { replacements: [status, id] });
            await move("approved");
            expect(await new SequelizeInventoryTransferReservationV2Repository(persistence).reserveTransferItem(shop,
                { transferItemId: eid(item), idempotencyKey: key })).toMatchObject(kind("reserved"));
            await move("in_transit");
            expect(await new SequelizeInventoryTransferDispatchV2Repository(persistence).dispatchTransferItem(shop,
                eid(item), `${key}-out`, eid(shop.accountId))).toMatchObject({ kind: "dispatched", balanceAfter: 98 });
            await move("completed");
            await db.query("UPDATE transfer_receipt_items SET received_quantity = quantity WHERE id = ?", { replacements: [item] });
            expect(await new SequelizeInventoryTransferReceiptV2Repository(persistence).receiveTransferItem(shop,
                eid(item), `${key}-in`, eid(shop.accountId))).toMatchObject({ kind: "received", balanceAfter: 2 });
        }
    });

    it("serves only happyshop on the routes that name no shop", async () => {
        const inHappyshop = await count("branches", happyshop.storeId) > 0 ? undefined : await fill(happyshop);
        const own = inHappyshop?.outlet ?? (await rows<{ id: string }>(
            "SELECT id FROM branches WHERE store_id = ? ORDER BY id LIMIT 1", [happyshop.storeId]))[0]!.id;
        const transfer = await approvedTransfer(b, inB);
        const asked = await ask(b, inB);
        const before = await snapshot(b.storeId);
        const get = (path: string) => request(app).get(path).set("Authorization", platformAdmin);
        const total = await count("branches", happyshop.storeId);
        expect((await request(app).get("/branch/pickup/read").expect(200)).body.pagination.totalItems)
            .toBe(Number((await rows<{ n: string }>("SELECT count(*) AS n FROM branches WHERE store_id = ? AND pickup_enabled",
                [happyshop.storeId]))[0]!.n));
        expect((await get("/branch/read").expect(200)).body.pagination.totalItems).toBe(total);
        await get(`/branch/${own}`).expect(200);
        await get(`/branch/${inB.outlet}`).expect(404);
        await get(`/inventory/${inB.warehouse}`).expect(404);
        await request(app).get(`/product/${inB.product}/availability`).expect(404);
        const put = (path: string, body: object) => request(app).put(path).set("Authorization", platformAdmin).send(body);
        await put(`/branch/update/${inB.outlet}`, { name: "x" }).expect(404);
        await put(`/branch/${inB.outlet}/manager`, { employeeId: inB.employee }).expect(404);
        await put(`/employee/update/${inB.employee}`, { fullName: "x" }).expect(404);
        await put(`/employee/${inB.employee}/transfer`, { branchId: own }).expect(404);
        expect(await decisions.approve(happyshop, asked)).toEqual(kind("request_not_found"));
        expect(await transfers.detail(happyshop, transfer.id)).toEqual(kind("transfer_not_found"));
        expect(await snapshot(b.storeId)).toEqual(before);
    });
});
