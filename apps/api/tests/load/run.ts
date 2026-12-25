import { randomUUID } from "node:crypto";
import { QueryTypes } from "sequelize";
import { databaseEnv } from "../../src/config/database-env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";

/** Asks a running API (LOAD_API_URL) for the pages shoppers and owners open most, on the data of fill.ts, and prints how long each took. */
const api = process.env.LOAD_API_URL ?? "http://127.0.0.1:8080", people = Number(process.env.LOAD_PEOPLE ?? 30), seconds = Number(process.env.LOAD_SECONDS ?? 40);
if (!databaseEnv.DATABASE_NAME.endsWith("_load")) throw new Error("Point DATABASE_NAME at the same _load database as the API.");
type Shop = { id: string; slug: string; owner: string; branch: string; product: string; variant: string; customers: string[] };
const db = createV2Sequelize();
const shops = await db.query<Shop>(`SELECT s.id, s.slug, s.owner_account_id AS owner, b.id AS branch, p.id AS product, v.id AS variant,
        (SELECT json_agg(CAST(c.account_id AS TEXT)) FROM customers c WHERE c.store_id = s.id) AS customers
    FROM stores s JOIN branches b ON b.store_id = s.id AND b.code = 'QUAY-TAI' JOIN products p ON p.store_id = s.id AND p.slug = 'ghe-tai-50'
    JOIN product_variants v ON v.store_id = s.id AND v.product_id = p.id ORDER BY s.id`, { type: QueryTypes.SELECT });
await db.close();

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
/** One visit in four goes to the shop that has a quarter of the orders. */
const anyShop = () => (Math.random() < 0.25 ? shops[0]! : pick(shops));
const bearer = (accountId: string) => `Bearer ${signV2AccessToken({ version: 2, accountId: serializeEntityId(accountId), customerId: null, employeeId: null,
    roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`;
const day = (daysAgo: number) => new Date(Date.now() + 7 * 3_600_000 - daysAgo * 86_400_000).toISOString().slice(0, 10);
const times = new Map<string, number[]>(), answers = new Map<string, number>();
const ask = async (name: string, path: string, who?: string, body?: object) => {
    const start = performance.now();
    const response = await fetch(`${api}/api/v1${path}`, { method: body ? "POST" : "GET", body: body && JSON.stringify(body),
        headers: { ...(who ? { Authorization: bearer(who) } : {}), ...(body ? { "Content-Type": "application/json" } : {}) } });
    const read = await response.json() as { data?: { quoteToken?: string }; error?: { code: string } };
    times.set(name, [...(times.get(name) ?? []), performance.now() - start]);
    const answer = `${name} ${response.status}${read.error ? ` ${read.error.code}` : ""}`;
    answers.set(answer, (answers.get(answer) ?? 0) + 1);
    return read.data;
};
const visits: readonly (readonly [weight: number, visit: (shop: Shop) => Promise<unknown>])[] = [
    [20, (shop) => ask("shop page", `/shops/${shop.slug}`)],
    [25, (shop) => ask("product list", `/shops/${shop.slug}/products?page=${1 + Math.floor(Math.random() * 5)}`)],
    [20, (shop) => ask("product", `/shops/${shop.slug}/products/${shop.product}`)],
    [10, async (shop) => {
        const who = pick(shop.customers), order = { branchId: shop.branch, items: [{ variantId: shop.variant, quantity: 1 }], voucherCode: null };
        const quote = await ask("quote", `/shops/${shop.slug}/checkout/quotes`, who, order);
        if (quote?.quoteToken) await ask("place order", `/shops/${shop.slug}/orders`, who, { ...order, checkoutKey: randomUUID(), recipientName: "Lan",
            recipientPhone: "0900000000", paymentMode: "cash_pickup", quoteToken: quote.quoteToken });
    }],
    [10, (shop) => ask("orders to work on", `/stores/${shop.id}/orders?need=any`, shop.owner)],
    [5, (shop) => ask("all orders", `/stores/${shop.id}/orders?page=${1 + Math.floor(Math.random() * 20)}`, shop.owner)],
    [5, (shop) => ask("find an order", `/stores/${shop.id}/orders?search=TAI${Math.floor(Math.random() * 200_000)}`, shop.owner)],
    [5, (shop) => ask("report of a month", `/stores/${shop.id}/reports/sales?from=${day(30)}&to=${day(0)}`, shop.owner)],
];
const total = visits.reduce((sum, [weight]) => sum + weight, 0), end = Date.now() + seconds * 1000;
await Promise.all(Array.from({ length: people }, async () => {
    while (Date.now() < end) {
        let at = Math.random() * total;
        await visits.find(([weight]) => (at -= weight) < 0)![1](anyShop());
    }
}));
const count = [...times.values()].reduce((sum, list) => sum + list.length, 0);
console.log(`${people} people for ${seconds} s: ${count} requests, ${Math.round(count / seconds)} a second`);
console.table(Object.fromEntries([...times].map(([name, list]) => {
    const sorted = [...list].sort((a, b) => a - b), at = (share: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]!);
    return [name, { requests: list.length, "p50 ms": at(0.5), "p95 ms": at(0.95), "p99 ms": at(0.99), "max ms": Math.round(sorted.at(-1)!) }];
})));
console.log(Object.fromEntries(answers));
const failed = [...answers].some(([name]) => / 5\d\d( |$)/.test(name));
const slow = [...times].filter(([, list]) => [...list].sort((a, b) => a - b)[Math.floor(list.length * 0.95)]! > 300).map(([name]) => name);
if (failed || slow.length > 0) { console.log(`NOT PASSED${failed ? ": server errors" : ""}${slow.length ? `: over 300 ms at p95: ${slow.join(", ")}` : ""}`); process.exitCode = 1; }
else console.log("PASSED");
