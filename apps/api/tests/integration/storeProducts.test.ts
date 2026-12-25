import { randomUUID } from "node:crypto";
import type { Express, RequestHandler } from "express";
import { QueryTypes, type Sequelize } from "sequelize";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import type { Solution } from "../../src/modules/catalog/application/product-profiles.js";
import { SequelizeCatalogProductMediaV2Repository } from "../../src/modules/catalog/persistence/catalog-product-media-v2.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { hireTestStaff, joinTestShop, openTestBuyer, openTestShop, publishTestShop, testPhone } from "./support/testShop.js";

vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_request, _response, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

type Shop = { owner: V2AccessContext; id: string; slug: string; groups: Record<string, string>; outlet: string; warehouse: string };
type Variant = { id: string; sku: string; choices: Record<string, string | number>; priceOverride: string | null };
type Doc = { id: string; version: string; slug: string; status: string; variants: Variant[]; retired: Variant[];
    options: { axis: string; label: string; values: (string | number)[] }[]; optionsLocked: boolean };

/** Products as an owner writes them and as a customer finds them. Cases C1 to C6 of docs/platform/specs/industry-catalog.md. */
describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Products with their own choices on PostgreSQL", () => {
    let db: Sequelize, persistence: V2Persistence, app: Express;
    let fashion: Shop, furniture: Shop, electronics: Shop, general: Shop;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const bearer = (accountId: string) => `Bearer ${signV2AccessToken({ version: 2, accountId: serializeEntityId(accountId),
        customerId: null, employeeId: null, roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`;
    type Method = "get" | "post" | "put";
    const call = (accountId: string, method: Method, url: string, body?: object) => {
        const sent = request(app)[method](url).set("Authorization", bearer(accountId));
        return body ? sent.send(body) : sent;
    };
    const office = (shop: Shop, method: Method, path: string, body?: object) =>
        call(shop.owner.accountId, method, `/api/v1/stores/${shop.id}${path}`, body);
    const create = async (shop: Shop, body: object): Promise<Doc> => {
        const response = await office(shop, "post", "/catalog/products", body);
        expect(response.body).toMatchObject({ data: { id: expect.any(String) } });
        expect(response.status).toBe(201);
        return response.body.data;
    };
    const change = (shop: Shop, id: string, body: object) => office(shop, "put", `/catalog/products/${id}`, body);
    const find = async (shop: Shop, query = "") =>
        (await request(app).get(`/api/v1/shops/${shop.slug}/products${query}`).expect(200)).body.data;
    const names = async (shop: Shop, query = "") => (await find(shop, query)).items.map((item: { name: string }) => item.name).sort();
    const code = async (test: request.Test, status: number) => (await test.expect(status)).body.error.code;
    const stock = (shop: Shop, variantId: string, quantityDelta: number, extra: object = {}, key: string = randomUUID()) =>
        office(shop, "post", "/stock-adjustments", { branchId: shop.outlet, variantId, quantityDelta, reason: "Kiểm kho", ...extra })
            .set("Idempotency-Key", key);

    const shirt = (shop: Shop, extra: object = {}) => ({
        name: "Áo linen", categoryId: shop.groups.fashion, status: "active", productKind: "apparel", basePrice: "490000",
        attributes: { material: "linen" },
        options: [{ axis: "size", values: ["M", "L"] }, { axis: "color", values: ["Kem", "Đen"] }],
        variants: [
            { sku: "AO-M-KEM", choices: { size: "M", color: "Kem" } },
            { sku: "AO-M-DEN", choices: { size: "M", color: "đen" } },
            { sku: "AO-L-KEM", choices: { color: "Kem", size: "L" }, priceOverride: "520000" },
        ], ...extra,
    });
    const table = (shop: Shop, extra: object = {}) => ({
        name: "Bàn sồi", categoryId: shop.groups.furniture, status: "active", productKind: "table", basePrice: "4500000",
        attributes: { room: "dining_room", material: "solid_wood", widthCm: 180, depthCm: 90, heightCm: 75 },
        options: [], variants: [{ sku: "BAN-180", choices: {} }], ...extra,
    });
    const phone = (shop: Shop, extra: object = {}) => ({
        name: "Máy Nova", categoryId: shop.groups.electronics, status: "active", productKind: "phone", basePrice: "9000000",
        attributes: { brand: "Nova", model: "N1", ramGb: 8 },
        options: [{ axis: "storageGb", values: [128, 256] }],
        variants: [{ sku: "NOVA-128", choices: { storageGb: 128 } }, { sku: "NOVA-256", choices: { storageGb: 256 }, priceOverride: "10500000" }],
        ...extra,
    });

    const open = async (solution: Solution): Promise<Shop> => {
        const owner = await openTestShop(persistence, solution);
        const groups = Object.fromEntries((await rows<{ id: string; code: string }>(
            `SELECT DISTINCT ON (p.code) c.id, p.code FROM categories c JOIN industry_profiles p ON p.id = c.catalog_profile_id
             WHERE c.store_id = ? ORDER BY p.code, c.id`, [owner.storeId])).map(({ id, code }) => [code, id]));
        const shop = { owner, id: owner.storeId, slug: await publishTestShop(persistence, owner.storeId), groups, outlet: "", warehouse: "" };
        const place = async (body: object) => (await office(shop, "post", "/branch/create", { address: "1 Lê Lợi", ...body }).expect(200)).body.DT;
        shop.outlet = (await place({ code: "QUAY", name: "Quầy", type: "branch" })).id;
        shop.warehouse = (await place({ code: "KHO", name: "Kho", type: "central" })).id;
        return shop;
    };

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        await seedV2Database(db, { email: `products-${randomUUID()}@example.test`, password: "products-admin-password-123" });
        app = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider: {} as CatalogMediaProvider }) });
        [fashion, furniture, electronics, general] = await Promise.all(
            (["fashion", "furniture", "electronics", "general"] as const).map(open)) as [Shop, Shop, Shop, Shop];
    }, 60_000);
    afterAll(async () => db?.close());

    it("tells the form what the category asks for", async () => {
        const schema = (await office(furniture, "get", `/catalog/schema?categoryId=${furniture.groups.furniture}`).expect(200)).body.data;
        expect(schema).toMatchObject({ profile: "furniture", maxVariants: 100 });
        const kind = schema.kinds.find((item: { code: string }) => item.code === "table");
        expect(kind).toMatchObject({ label: "Bàn", needsAxis: false });
        expect(kind.required).toContainEqual({ code: "widthCm", type: "number", label: "Rộng", unit: "cm", min: 0.01, max: 2000, step: 0.01, filter: "atMost" });
        expect(kind.axes.map((axis: { code: string }) => axis.code)).toEqual(["finish", "color"]);
        expect(await code(office(furniture, "get", `/catalog/schema?categoryId=${fashion.groups.fashion}`), 404)).toBe("CATEGORY_NOT_FOUND");
    });

    it("reads a product back exactly as it was written", async () => {
        const made = await create(fashion, shirt(fashion, { name: "Áo đọc lại", variants: [
            { sku: "DL-1", choices: { size: "M", color: "đen" } }, { sku: "DL-2", choices: { color: "Kem", size: "L" }, priceOverride: "520000" }] }));
        expect(made).toMatchObject({
            name: "Áo đọc lại", slug: "ao-doc-lai", description: null, categoryId: fashion.groups.fashion, status: "active", version: "1",
            productKind: "apparel", basePrice: "490000.0000", attributes: { material: "linen" }, images: [], retired: [], optionsLocked: false,
            options: [{ axis: "size", label: "Cỡ", values: ["M", "L"] }, { axis: "color", label: "Màu", values: ["Kem", "Đen"] }],
            variants: [
                { sku: "DL-1", choices: { size: "M", color: "Đen" }, priceOverride: null, stock: [] },
                { sku: "DL-2", choices: { size: "L", color: "Kem" }, priceOverride: "520000.0000", stock: [] },
            ],
        });
        expect((await office(fashion, "get", `/catalog/products/${made.id}`).expect(200)).body.data).toEqual(made);
        expect((await rows("SELECT event_type FROM outbox_events WHERE store_id = ? AND aggregate_type = 'product' AND aggregate_id = ?",
            [fashion.id, made.id]))).toEqual([{ event_type: "catalog.product.upserted" }]);
        // The same name again gets its own address.
        const twin = await create(fashion, shirt(fashion, { name: "Áo đọc lại", status: "draft", variants: [] }));
        expect(twin.slug).toMatch(/^ao-doc-lai-[a-z0-9]+$/);
        expect(await code(office(fashion, "post", "/catalog/products", shirt(fashion, { slug: "ao-doc-lai", variants: [{ sku: "DL-3",
            choices: { size: "M", color: "Kem" } }] })), 409)).toBe("SLUG_TAKEN");
    });

    it("C1: finds a product only when one SKU matches every condition", async () => {
        const made = await create(fashion, shirt(fashion));
        const [creamM, blackM, creamL] = made.variants.map(({ id }) => id) as [string, string, string];
        await stock(fashion, blackM, 5).expect(200);
        await stock(fashion, creamL, 5).expect(200);
        const only = async (query: string) => (await names(fashion, query)).filter((name: string) => name === "Áo linen");
        expect(await only("?size=M&color=kem&inStock=true")).toEqual([]);
        expect(await only("?size=M&color=kem")).toEqual(["Áo linen"]);
        expect(await only("?size=M&color=Đen&inStock=true")).toEqual(["Áo linen"]);
        expect(await only("?size=M&size=L&color=kem&inStock=true")).toEqual(["Áo linen"]);
        // The price belongs to the SKU as well: M costs 490.000, only L costs 520.000.
        expect(await only("?size=M&minPrice=500000")).toEqual([]);
        expect(await only("?size=L&minPrice=500000&maxPrice=520000")).toEqual(["Áo linen"]);
        const { items } = await find(fashion, "?color=kem&limit=100");
        expect(items.find((item: { id: string }) => item.id === made.id)).toMatchObject({
            slug: "ao-linen", minPrice: "490000.0000", maxPrice: "520000.0000", inStock: true });

        // Stock in the warehouse cannot be collected.
        await stock(fashion, creamM, 1, { branchId: fashion.warehouse }).expect(200);
        expect(await only("?size=M&color=kem&inStock=true")).toEqual([]);
        expect(await only(`?size=L&inStock=true&branchId=${fashion.outlet}`)).toEqual(["Áo linen"]);
        await db.query("UPDATE inventories SET stock = 0 WHERE store_id = ? AND product_variant_id = ?", { replacements: [fashion.id, blackM] });
        expect(await only("?size=M&inStock=true")).toEqual([]);

        const page = (await request(app).get(`/api/v1/shops/${fashion.slug}/products/${made.id}`).expect(200)).body.data;
        expect(page).toMatchObject({ name: "Áo linen", minPrice: "490000.0000", maxPrice: "520000.0000",
            kind: { code: "apparel", label: "Quần áo" }, specs: [{ code: "material", label: "Chất liệu", value: "Linen" }],
            options: [{ code: "size", label: "Cỡ", values: [{ code: "m", label: "M" }, { code: "l", label: "L" }] },
                { code: "color", label: "Màu", values: [{ code: "kem", label: "Kem" }, { code: "đen", label: "Đen" }] }],
            variants: [{ id: creamM, choices: { size: "m", color: "kem" }, price: "490000.0000", inStock: false },
                { id: blackM, choices: { size: "m", color: "đen" }, price: "490000.0000", inStock: false },
                { id: creamL, choices: { size: "l", color: "kem" }, price: "520000.0000", inStock: true }] });
        expect(JSON.stringify(page)).not.toContain("AO-M-KEM");
        expect(await code(request(app).get(`/api/v1/shops/${furniture.slug}/products/${made.id}`), 404)).toBe("PRODUCT_NOT_FOUND");
        expect(await code(request(app).get(`/api/v1/shops/${fashion.slug}/products/ao-linen`), 404)).toBe("PRODUCT_NOT_FOUND");
    });

    it("C2: sells a table without any choice and compares its width as a number", async () => {
        const made = await create(furniture, table(furniture));
        expect(made).toMatchObject({ options: [], variants: [{ sku: "BAN-180", choices: {} }] });
        expect(await names(furniture, "?widthCm=180")).toEqual(["Bàn sồi"]);
        expect(await names(furniture, "?widthCm=179.9")).toEqual([]);
        expect(await names(furniture, "?material=solid_wood&material=metal&widthCm=1000")).toEqual(["Bàn sồi"]);
        for (const widthCm of [-1, "180 cm"]) {
            const { body } = await office(furniture, "post", "/catalog/products", table(furniture, {
                attributes: { ...table(furniture).attributes, widthCm }, variants: [{ sku: "BAN-X", choices: {} }] })).expect(400);
            expect(body.error).toMatchObject({ code: "INVALID_INPUT", details: [{ path: ["attributes", "widthCm"] }] });
        }
        const page = (await request(app).get(`/api/v1/shops/${furniture.slug}/products/${made.id}`).expect(200)).body.data;
        expect(page.specs).toEqual(expect.arrayContaining([{ code: "widthCm", label: "Rộng", value: "180 cm" }, { code: "room", label: "Phòng", value: "Phòng ăn" }]));
        expect(page.options).toEqual([]);
        expect(page.kind).toEqual({ code: "table", label: "Bàn", comparable: false, selfTransport: true });
    });

    it("lists the products of one kind, and keeps a warranty of 0 months apart from one nobody declared", async () => {
        const shop = await open("electronics");
        const none = await create(shop, phone(shop, { name: "Máy A", attributes: { brand: "Nova", model: "A", warrantyMonths: 0 },
            variants: [{ sku: "A-128", choices: { storageGb: 128 } }] }));
        const unknown = await create(shop, phone(shop, { name: "Máy B", variants: [{ sku: "B-128", choices: { storageGb: 128 } }] }));
        await create(shop, phone(shop, { name: "Máy tính", productKind: "laptop", variants: [{ sku: "L-128", choices: { storageGb: 128 } }] }));
        expect(await names(shop, "?productKind=phone")).toEqual(["Máy A", "Máy B"]);
        expect(await names(shop, "?productKind=watch")).toEqual([]);
        expect(await code(request(app).get(`/api/v1/shops/${shop.slug}/products?productKind=car`), 400)).toBe("INVALID_INPUT");
        const warranty = async ({ id }: Doc) => (await request(app).get(`/api/v1/shops/${shop.slug}/products/${id}`).expect(200)).body.data.specs
            .filter((spec: { code: string }) => spec.code === "warrantyMonths");
        expect(await warranty(none)).toEqual([{ code: "warrantyMonths", label: "Bảo hành", value: "0 tháng" }]);
        expect(await warranty(unknown)).toEqual([]);
    });

    it("C3: keeps an order as it was sold when the product changes later", async () => {
        const made = await create(electronics, phone(electronics));
        const big = made.variants[1]!;
        await stock(electronics, big.id, 3).expect(200);
        const buyer = await openTestBuyer(persistence);
        const customer = await joinTestShop(persistence, buyer, electronics.id);
        const order = await call(buyer, "post", `/api/v1/shops/${electronics.slug}/order/create`, {
            checkoutKey: randomUUID(), branchId: electronics.outlet, recipientName: "Lan", recipientPhone: testPhone(), voucherCode: null,
            items: [{ variantId: big.id, quantity: 1 }] }).expect(200);
        const line = async () => (await rows(`SELECT product_name_snapshot, unit_price, options_snapshot FROM order_items WHERE store_id = ? AND order_id = ?`,
            [electronics.id, order.body.DT.orderId]))[0];
        const sold = { product_name_snapshot: "Máy Nova", unit_price: "10500000.0000",
            options_snapshot: [{ code: "storageGb", label: "Dung lượng", value: "256 GB" }] };
        expect(await line()).toEqual(sold);
        expect(customer.customerId).not.toBeNull();
        // One unit is left on the shelf, and it is held for this order.
        const available = () => names(electronics, "?storageGb=256&inStock=true");
        expect(await available()).toEqual(["Máy Nova"]);
        await stock(electronics, big.id, -2).expect(200);
        expect(await available()).toEqual([]);
        expect(await code(stock(electronics, big.id, -1), 409)).toBe("INSUFFICIENT_STOCK");

        const later = phone(electronics, { name: "Máy Nova 2", version: "1", basePrice: "8000000",
            variants: [{ sku: "NOVA-128", choices: { storageGb: 128 } }, { sku: "NOVA-256", choices: { storageGb: 256 }, priceOverride: "9900000" }] });
        const { body } = await change(electronics, made.id, later).expect(200);
        expect(body.data).toMatchObject({ version: "2", name: "Máy Nova 2", slug: "may-nova", optionsLocked: true });
        expect(body.data.variants.map(({ id }: Variant) => id)).toEqual(made.variants.map(({ id }) => id));
        expect(await line()).toEqual(sold);

        // The same combination in another order is still the same combination.
        const twice = shirt(fashion, { name: "Trùng", variants: [{ sku: "T-1", choices: { size: "M", color: "Kem" } },
            { sku: "T-2", choices: { color: "KEM", size: "m" } }] });
        const { body: refused } = await office(fashion, "post", "/catalog/products", twice).expect(400);
        expect(refused.error.details).toEqual([{ path: ["variants", 1, "choices"], code: "duplicate_choice" }]);
    });

    it("C4: lets two shops use the same names, and never each other's records", async () => {
        const other = await open("furniture");
        const here = await create(furniture, table(furniture, { slug: "ban-chung", variants: [{ sku: "CHUNG", choices: {} }] }));
        const there = await create(other, table(other, { slug: "ban-chung", variants: [{ sku: "CHUNG", choices: {} }] }));
        expect(await code(office(furniture, "post", "/catalog/products", table(furniture, { categoryId: other.groups.furniture,
            variants: [{ sku: "KHAC", choices: {} }] })), 404)).toBe("CATEGORY_NOT_FOUND");
        expect(await code(office(furniture, "get", `/catalog/products/${there.id}`), 404)).toBe("PRODUCT_NOT_FOUND");
        expect(await code(change(furniture, there.id, table(furniture, { version: "1" })), 404)).toBe("PRODUCT_NOT_FOUND");
        expect(await code(stock(furniture, there.variants[0]!.id, 1), 404)).toBe("STOCK_TARGET_NOT_FOUND");
        expect(await code(stock(furniture, here.variants[0]!.id, 1, { branchId: other.outlet }), 404)).toBe("STOCK_TARGET_NOT_FOUND");
        expect(await code(request(app).get(`/api/v1/shops/${furniture.slug}/products?branchId=${other.outlet}`), 404)).toBe("PICKUP_BRANCH_NOT_FOUND");
        const products = async (shop: Shop) => (await office(shop, "get", "/catalog/products?q=CHUNG").expect(200)).body.data;
        expect(await products(other)).toMatchObject({ totalItems: 1, items: [{ id: there.id, slug: "ban-chung", variantCount: 1, available: 0 }] });
        expect((await products(furniture)).items.map(({ id }: Doc) => id)).toEqual([here.id]);
        expect(await code(office(furniture, "post", "/catalog/products", table(furniture, { variants: [{ sku: "chung", choices: {} }] })), 409)).toBe("SKU_TAKEN");
    });

    it("C6: offers the conditions of the chosen group only", async () => {
        const refused = async (shop: Shop, query: string) => {
            const { body } = await request(app).get(`/api/v1/shops/${shop.slug}/products${query}`).expect(400);
            return body.error.details.map(({ path }: { path: string[] }) => path[0]);
        };
        expect(await refused(general, "?size=M")).toEqual(["size"]);
        await create(general, shirt(general));
        await create(general, phone(general));
        expect(await names(general)).toEqual(["Máy Nova", "Áo linen"]);
        expect(await names(general, `?categoryId=${general.groups.fashion}&size=M`)).toEqual(["Áo linen"]);
        expect(await names(general, `?categoryId=${general.groups.electronics}&storageGb=256&ramGb=8`)).toEqual(["Máy Nova"]);
        expect(await refused(general, `?categoryId=${general.groups.electronics}&size=M`)).toEqual(["size"]);
        expect(await refused(electronics, "?ramGb=nhiều&minPrice=-1&sort=random")).toEqual(expect.arrayContaining(["ramGb", "minPrice", "sort"]));
        const { body } = await office(general, "post", "/catalog/products", shirt(general, { categoryId: general.groups.electronics })).expect(400);
        expect(body.error.details).toMatchObject([{ path: ["productKind"] }]);
        const cheap = (await find(general, "?sort=price_asc&limit=1")).items;
        expect(cheap.map(({ name }: { name: string }) => name)).toEqual(["Áo linen"]);
        expect(await find(general, "?sort=price_desc&limit=1&page=2")).toMatchObject({ page: 2, totalItems: 2, items: [{ name: "Áo linen" }] });
    });

    it("C7: keeps the same phone apart in a general shop and an electronics shop", async () => {
        const [mixed, special] = [await open("general"), await open("electronics")];
        const [here, there] = [await create(mixed, phone(mixed)), await create(special, phone(special))];
        expect(here.variants.map(({ sku }) => sku)).toEqual(there.variants.map(({ sku }) => sku));
        await stock(mixed, here.variants[0]!.id, 1).expect(200);
        await stock(special, there.variants[0]!.id, 1).expect(200);
        const buyer = await openTestBuyer(persistence);
        await joinTestShop(persistence, buyer, mixed.id);
        const buy = (shop: Shop, variantId: string) => call(buyer, "post", `/api/v1/shops/${shop.slug}/order/create`, { checkoutKey: randomUUID(),
            branchId: shop.outlet, recipientName: "Lan", recipientPhone: testPhone(), voucherCode: null, items: [{ variantId, quantity: 1 }] });
        await buy(mixed, here.variants[0]!.id).expect(200);
        // The last one is sold here, and nothing moved in the other shop.
        expect(await names(mixed, "?inStock=true")).toEqual([]);
        expect(await names(special, "?inStock=true")).toEqual(["Máy Nova"]);
        await change(mixed, here.id, phone(mixed, { version: "1", basePrice: "1000000" })).expect(200);
        expect((await find(special)).items[0].minPrice).toBe("9000000.0000");
        // Somebody who buys in one shop is not a customer of the other.
        expect((await buy(special, there.variants[0]!.id)).status).toBeGreaterThanOrEqual(400);
        expect((await buy(mixed, there.variants[0]!.id)).status).toBeGreaterThanOrEqual(400);
        expect(await names(special, "?inStock=true")).toEqual(["Máy Nova"]);
    });

    it("finds a name by its words, with or without the accents, and sorts names", async () => {
        const shop = await open("general");
        const goods = (name: string, sku: string) => ({ name, categoryId: shop.groups.general, status: "active", productKind: "other",
            basePrice: "1000", attributes: {}, options: [], variants: [{ sku, choices: {} }] });
        for (const [index, name] of ["Đèn bàn Đà Lạt", "Áo mưa 100% nhựa", "Bàn ủi"].entries()) await create(shop, goods(name, `T-${index}`));
        const search = async (q: string) => names(shop, `?q=${encodeURIComponent(q)}`);
        expect(await search("den da lat")).toEqual(["Đèn bàn Đà Lạt"]);
        expect(await search("  LẠT   đèn ")).toEqual(["Đèn bàn Đà Lạt"]);
        expect(await search("ban")).toEqual(["Bàn ủi", "Đèn bàn Đà Lạt"]);
        // What people type is text, never a pattern.
        expect(await search("100%")).toEqual(["Áo mưa 100% nhựa"]);
        expect(await search("%_")).toEqual([]);
        expect((await find(shop, "?sort=name_asc")).items.map(({ name }: { name: string }) => name)).toEqual(["Áo mưa 100% nhựa", "Bàn ủi", "Đèn bàn Đà Lạt"]);
        const office_ = (await office(shop, "get", "/catalog/products?q=den%20ban").expect(200)).body.data.items;
        expect(office_.map(({ name }: { name: string }) => name)).toEqual(["Đèn bàn Đà Lạt"]);
    });

    it("shows chosen goods in the order asked for, without those no longer sold, and says what each one is", async () => {
        const shop = await open("furniture"), other = await open("furniture");
        const made = [];
        for (const sku of ["A", "B", "C"]) made.push(await create(shop, table(shop, { name: `Bàn ${sku}`, variants: [{ sku, choices: {} }] })));
        const [a, b, c] = made as [Doc, Doc, Doc];
        const theirs = await create(other, table(other));
        await change(shop, b.id, table(shop, { name: "Bàn B", version: "1", status: "inactive", variants: [{ sku: "B", choices: {} }] })).expect(200);
        const found = await find(shop, `?id=${c.id}&id=${b.id}&id=${theirs.id}&id=${a.id}`);
        expect(found.items.map(({ id }: Doc) => id)).toEqual([c.id, a.id]);
        expect(found.items[0].specs).toEqual([{ code: "room", label: "Phòng", value: "Phòng ăn" },
            { code: "material", label: "Chất liệu", value: "Gỗ tự nhiên" }, { code: "widthCm", label: "Rộng", value: "180 cm" }]);
        expect((await find(shop, `?id=${a.id}`)).items).toHaveLength(1);
        const many = Array.from({ length: 13 }, (_, index) => `id=${index + 1}`).join("&");
        for (const bad of [many, "id=x"]) {
            const { body } = await request(app).get(`/api/v1/shops/${shop.slug}/products?${bad}`).expect(400);
            expect(body.error.details[0].path[0]).toBe("id");
        }
    });

    it("offers to filter only by what is on sale", async () => {
        const shop = await open("general");
        const filters = async (query = "") => (await request(app).get(`/api/v1/shops/${shop.slug}/catalog/filters${query}`).expect(200)).body.data;
        expect(await filters()).toEqual({ categories: [], minPrice: null, maxPrice: null, filters: [] });
        await create(shop, shirt(shop, { options: [{ axis: "size", values: ["XL", "M", "2XL", "S"] }, { axis: "color", values: ["Kem", "Đen"] }],
            variants: ["XL", "M", "2XL", "S"].map((size) => ({ sku: `AO-${size}`, choices: { size, color: "Kem" } })) }));
        await create(shop, phone(shop));
        await create(shop, table(shop, { status: "inactive" }));
        expect(await filters()).toEqual({ minPrice: "490000.0000", maxPrice: "10500000.0000", filters: [], categories: expect.arrayContaining([
            { id: shop.groups.fashion, count: 1 }, { id: shop.groups.electronics, count: 1 }]) });

        // Black is declared, but no SKU has it.
        expect(await filters(`?categoryId=${shop.groups.fashion}`)).toMatchObject({ minPrice: "490000.0000", maxPrice: "490000.0000", filters: [
            { code: "material", label: "Chất liệu", how: "match", values: [{ code: "linen", label: "Linen" }] },
            { code: "size", label: "Cỡ", how: "match", values: [{ code: "s", label: "S" }, { code: "m", label: "M" }, { code: "xl", label: "XL" }, { code: "2xl", label: "2XL" }] },
            { code: "color", label: "Màu", how: "match", values: [{ code: "kem", label: "Kem" }] }] });
        const { filters: offered } = await filters(`?categoryId=${shop.groups.electronics}`);
        expect(offered).toEqual([
            { code: "brand", label: "Thương hiệu", how: "match", values: [{ code: "nova", label: "Nova" }] },
            { code: "ramGb", label: "RAM", how: "match", values: [{ code: "8", label: "8 GB" }] },
            { code: "storageGb", label: "Dung lượng", how: "match", values: [{ code: "128", label: "128 GB" }, { code: "256", label: "256 GB" }] }]);
        // Every value offered is one the list accepts.
        for (const { code: field, values } of offered) {
            expect(await names(shop, `?categoryId=${shop.groups.electronics}&${field}=${values[0].code}`)).toEqual(["Máy Nova"]);
        }

        const rooms = (await request(app).get(`/api/v1/shops/${furniture.slug}/catalog/filters`).expect(200)).body.data.filters;
        expect(rooms).toContainEqual({ code: "widthCm", label: "Rộng", how: "atMost", unit: "cm", min: 180, max: 180 });
        expect(await code(request(app).get(`/api/v1/shops/${shop.slug}/catalog/filters?categoryId=${fashion.groups.fashion}`), 404)).toBe("CATEGORY_NOT_FOUND");
    });

    it("puts any SKU in the cart and shows what was chosen, down to the order", async () => {
        const shop = await open("general");
        const desk = await create(shop, table(shop)), nova = await create(shop, phone(shop));
        const other = await create(fashion, shirt(fashion, { name: "Áo shop khác", variants: [{ sku: "KHAC-1", choices: { size: "M", color: "Kem" } }] }));
        const buyer = await openTestBuyer(persistence);
        await joinTestShop(persistence, buyer, shop.id);
        const at = `/api/v1/shops/${shop.slug}`;
        const add = (productVariantId: string, quantity = 1) => call(buyer, "post", `${at}/cart/add`, { productVariantId, quantity });
        const big = nova.variants[1]!;
        await add(desk.variants[0]!.id).expect(200);
        await add(big.id, 2).expect(200);
        await add(other.variants[0]!.id).expect(404);
        await call(buyer, "post", `${at}/cart/add`, { id: nova.id, quantity: 1 }).expect(400);
        const chosen = [{ code: "storageGb", label: "Dung lượng", value: "256 GB" }];
        const cart = (await call(buyer, "get", `${at}/cart/read/1`).expect(200)).body.DT;
        expect(cart).toMatchObject([
            { productId: desk.id, productVariantId: desk.variants[0]!.id, choices: [], price: "4500000.0000", quantity: 1 },
            { productId: nova.id, productVariantId: big.id, choices: chosen, price: "10500000.0000", quantity: 2 }]);

        for (const variantId of [desk.variants[0]!.id, big.id]) await stock(shop, variantId, 5).expect(200);
        const order = (await call(buyer, "post", `${at}/order/create`, { checkoutKey: randomUUID(), branchId: shop.outlet, recipientName: "Lan",
            recipientPhone: testPhone(), voucherCode: null, items: [{ variantId: desk.variants[0]!.id, quantity: 1 }, { variantId: big.id, quantity: 2 }] })
            .expect(200)).body.DT;
        const placed = (await call(buyer, "get", `${at}/order/${order.orderId}`).expect(200)).body.DT;
        expect(JSON.stringify(placed)).toContain(JSON.stringify(chosen));
        expect(JSON.stringify(placed)).toContain('"choices":[]');
    });

    it("saves an unfinished draft, and asks for the rest before it is sold", async () => {
        const draft = await create(furniture, { name: "Ghế nháp", categoryId: furniture.groups.furniture, status: "draft",
            productKind: "chair", attributes: {}, options: [{ axis: "color", values: ["Kem"] }], variants: [] });
        expect(draft).toMatchObject({ status: "draft", basePrice: "0.0000", options: [{ axis: "color", values: ["Kem"] }], variants: [] });
        expect(await names(furniture)).not.toContain("Ghế nháp");
        const { body } = await change(furniture, draft.id, { name: "Ghế nháp", categoryId: furniture.groups.furniture, status: "active",
            productKind: "chair", version: "1", attributes: {}, options: [], variants: [] }).expect(400);
        expect(body.error.details.map(({ path }: { path: string[] }) => path.join("."))).toEqual(expect.arrayContaining(
            ["basePrice", "attributes.room", "attributes.widthCm", "variants"]));
        const sold = (await change(furniture, draft.id, table(furniture, { name: "Ghế nháp", productKind: "chair", version: "1",
            variants: [{ sku: "GHE-NHAP", choices: {} }] })).expect(200)).body.data;
        expect(sold).toMatchObject({ status: "active", version: "2", options: [] });
        expect(await code(change(furniture, draft.id, table(furniture, { version: "2", status: "draft",
            variants: [{ sku: "GHE-NHAP", choices: {} }] })), 409)).toBe("ALREADY_PUBLISHED");
        const { data } = (await change(furniture, draft.id, table(furniture, { name: "Ghế nháp", version: "2", status: "inactive",
            variants: [{ sku: "GHE-NHAP", choices: {} }] })).expect(200)).body;
        expect(data.status).toBe("inactive");
        await request(app).get(`/api/v1/shops/${furniture.slug}/products/${draft.id}`).expect(404);
    });

    it("stops the second of two people who edit the same version", async () => {
        const made = await create(furniture, table(furniture, { name: "Bàn hai người", variants: [{ sku: "HN-1", choices: {} }] }));
        const edit = (basePrice: string, version: string) => change(furniture, made.id, table(furniture, { name: "Bàn hai người", basePrice, version,
            variants: [{ sku: "HN-1", choices: {} }] }));
        const results = await Promise.all([edit("100", "1"), edit("200", "1")]);
        expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
        expect(results.find(({ status }) => status === 409)!.body.error.code).toBe("VERSION_CONFLICT");
    });

    it("keeps the pictures out of the version, because saving a product never writes them", async () => {
        const body = table(furniture, { name: "Bàn có ảnh", variants: [{ sku: "ANH-1", choices: {} }] });
        const made = await create(furniture, body);
        const media = new SequelizeCatalogProductMediaV2Repository(persistence), publicId = `products/${randomUUID()}`;
        await media.reserveUpload(furniture.owner, publicId);
        const url = `https://res.cloudinary.com/demo/image/upload/${publicId}.jpg`;
        expect(await media.replaceImages(furniture.owner, serializeEntityId(made.id), [{ url, publicId }])).toBe("updated");
        // The form was opened before the picture arrived. It saves, and the picture stays.
        const saved = (await change(furniture, made.id, { ...body, basePrice: "500", version: "1" }).expect(200)).body.data;
        expect(saved).toMatchObject({ version: "2", basePrice: "500.0000", images: [{ url }] });
    });

    it("retires a SKU that was used, deletes one that was not, and brings a retired one back", async () => {
        const all = [["R-M-KEM", "M", "Kem"], ["R-M-DEN", "M", "Đen"], ["R-L-KEM", "L", "Kem"]] as const;
        const body = (skus: readonly (readonly [string, string, string])[], version?: string, sizes = ["M", "L"]) => shirt(fashion, { name: "Áo rút",
            ...(version ? { version } : {}), options: [{ axis: "size", values: sizes }, { axis: "color", values: ["Kem", "Đen"] }],
            variants: skus.map(([sku, size, color]) => ({ sku, choices: { size, color } })) });
        const made = await create(fashion, body(all));
        const used = made.variants[2]!.id;
        await stock(fashion, used, 1).expect(200);

        const less = (await change(fashion, made.id, body(all.slice(0, 1), "1", ["M"])).expect(200)).body.data as Doc;
        expect(less.variants.map(({ sku }) => sku)).toEqual(["R-M-KEM"]);
        expect(less.retired).toMatchObject([{ id: used, sku: "R-L-KEM", choices: { size: "L", color: "Kem" } }]);
        expect(less.options.map(({ values }) => values)).toEqual([["M"], ["Kem", "Đen"]]);
        expect((await rows("SELECT 1 FROM product_variants WHERE store_id = ? AND sku = 'R-M-DEN'", [fashion.id]))).toEqual([]);

        // It comes back as the same SKU, under a new code, and two SKUs may swap their codes.
        const swapped = (await change(fashion, made.id, body([["R-L-KEM", "M", "Kem"], ["R-M-KEM", "L", "Kem"]], "2")).expect(200)).body.data as Doc;
        expect(swapped.retired).toEqual([]);
        expect(swapped.variants.map(({ id, sku }) => [id, sku])).toEqual([[made.variants[0]!.id, "R-L-KEM"], [used, "R-M-KEM"]]);

        // What the sizes and colours mean is fixed once a SKU was used.
        expect(await code(change(fashion, made.id, shirt(fashion, { version: "3", options: [{ axis: "size", values: ["M"] }],
            variants: [{ sku: "R-M", choices: { size: "M" } }] })), 409)).toBe("OPTIONS_LOCKED");
    });

    it("leaves products and stock to the people who may change them", async () => {
        const made = await create(fashion, shirt(fashion, { name: "Áo quyền", variants: [{ sku: "Q-1", choices: { size: "M", color: "Kem" } }] }));
        const clerk = await openTestBuyer(persistence);
        await hireTestStaff(persistence, clerk, { storeId: fashion.id, branchId: fashion.outlet, roleCode: "INVENTORY_STAFF" });
        const at = `/api/v1/stores/${fashion.id}`;
        for (const [method, path] of [["get", "/catalog/products"], ["get", `/catalog/products/${made.id}`], ["post", "/catalog/products"],
            ["put", `/catalog/products/${made.id}`], ["get", `/catalog/schema?categoryId=${fashion.groups.fashion}`]] as const) {
            expect(await code(call(clerk, method, at + path, method === "get" ? undefined : shirt(fashion)), 403)).toBe("FORBIDDEN");
        }
        await request(app).get(`/api/v1/shops/${fashion.slug}/catalog/products`).expect(401);

        const adjust = (branchId: string, quantityDelta: number, key: string) => call(clerk, "post", `${at}/stock-adjustments`,
            { branchId, variantId: made.variants[0]!.id, quantityDelta, reason: "Nhập" }).set("Idempotency-Key", key);
        const key = randomUUID();
        expect((await adjust(fashion.outlet, 4, key).expect(200)).body.data).toMatchObject({ balanceAfter: 4, replayed: false });
        expect((await adjust(fashion.outlet, 4, key).expect(200)).body.data).toMatchObject({ balanceAfter: 4, replayed: true });
        expect(await code(adjust(fashion.outlet, 5, key), 409)).toBe("IDEMPOTENCY_CONFLICT");
        expect(await code(adjust(fashion.outlet, -5, randomUUID()), 409)).toBe("INSUFFICIENT_STOCK");
        expect(await code(adjust(fashion.warehouse, 1, randomUUID()), 403)).toBe("FORBIDDEN");
        expect(await code(call(clerk, "post", `${at}/stock-adjustments`, { branchId: fashion.outlet, variantId: made.variants[0]!.id,
            quantityDelta: 1.5, reason: "" }), 400)).toBe("INVALID_INPUT");
        const [variant] = (await office(fashion, "get", `/catalog/products/${made.id}`).expect(200)).body.data.variants;
        expect(variant.stock).toEqual([{ branchId: fashion.outlet, onHand: 4, reserved: 0, available: 4 }]);
    });

    it("sells for collection only at branches that hand over orders", async () => {
        const shop = await open("furniture");
        const made = await create(shop, table(shop));
        for (const branchId of [shop.outlet, shop.warehouse]) await stock(shop, made.variants[0]!.id, 2, { branchId }).expect(200);
        const pickups = async () => (await request(app).get(`/api/v1/shops/${shop.slug}/branch/pickup/read`).expect(200)).body.DT
            .map(({ id }: { id: string }) => id);
        const buyer = await openTestBuyer(persistence);
        await joinTestShop(persistence, buyer, shop.id);
        const buy = (branchId: string) => call(buyer, "post", `/api/v1/shops/${shop.slug}/order/create`, { checkoutKey: randomUUID(), branchId,
            recipientName: "Lan", recipientPhone: testPhone(), voucherCode: null, items: [{ variantId: made.variants[0]!.id, quantity: 1 }] });
        expect(await pickups()).toEqual([shop.outlet]);
        await buy(shop.warehouse).expect(409);
        await buy(shop.outlet).expect(200);
        await office(shop, "put", `/branch/update/${shop.outlet}`, { pickupEnabled: false }).expect(200);
        expect(await pickups()).toEqual([]);
        await buy(shop.outlet).expect(409);
        expect(await names(shop, "?inStock=true")).toEqual([]);
        expect(await code(request(app).get(`/api/v1/shops/${shop.slug}/products?branchId=${shop.outlet}`), 404)).toBe("PICKUP_BRANCH_NOT_FOUND");
    });

    it("names a SKU by its choices and its own price wherever stock is counted or moved", async () => {
        const made = await create(fashion, shirt(fashion, { name: "Áo trong kho", variants: [
            { sku: "KHO-M", choices: { size: "M", color: "Kem" } }, { sku: "KHO-L", choices: { size: "L", color: "Đen" }, priceOverride: "555000" }] }));
        const [plain, dear] = made.variants as [Variant, Variant];
        for (const { id } of [plain, dear]) await stock(fashion, id, 5, { branchId: fashion.warehouse }).expect(200);
        const chosen = (size: string, color: string) => [{ code: "size", label: "Cỡ", value: size }, { code: "color", label: "Màu", value: color }];

        const inventory = (await office(fashion, "get", `/inventory/${fashion.warehouse}`).expect(200)).body.DT;
        const row = inventory.find(({ id }: { id: string }) => id === made.id);
        expect(Object.keys(row).sort()).toEqual(["description", "id", "images", "name", "variants"]);
        expect(row.variants).toEqual([
            { productVariantId: plain.id, choices: chosen("M", "Kem"), price: "490000.0000", stock: 5, reserved: 0, available: 5 },
            { productVariantId: dear.id, choices: chosen("L", "Đen"), price: "555000.0000", stock: 5, reserved: 0, available: 5 }]);

        const line = { productVariantId: dear.id, quantity: 2, product: { id: made.id, name: "Áo trong kho" }, choices: chosen("L", "Đen") };
        const ask = { fromBranchId: fashion.outlet, toBranchId: fashion.warehouse, items: [{ productVariantId: dear.id, quantity: 2 }] };
        const old = { ...ask, items: [{ productSizeId: dear.id, quantity: 2 }] };
        const send = (body: object) => office(fashion, "post", "/stock-requests", body).set("Idempotency-Key", randomUUID());
        await send(old).expect(400);
        expect([200, 201]).toContain((await send(ask)).status);
        const [request] = (await office(fashion, "get", `/stock-requests/my/${fashion.outlet}`).expect(200)).body.DT;
        expect(request.items).toMatchObject([line]);
        expect(Object.keys(request.items[0]).sort()).toEqual(["choices", "id", "note", "product", "productVariantId", "quantity"]);
        await office(fashion, "post", `/admin/stock-requests/${request.id}/approve`).expect(200);
        const [transfer] = (await office(fashion, "get", "/transfer-receipts").expect(200)).body.DT;
        expect(transfer.items).toMatchObject([line]);
        expect(transfer.items[0]).not.toHaveProperty("productSize");
    });
});
