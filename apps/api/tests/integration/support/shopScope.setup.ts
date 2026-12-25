import { Sequelize } from "sequelize";
import { afterEach, expect } from "vitest";
import { createSalesV2Persistence } from "../../../src/database/v2/models.js";
import { shopTablesOf, tablesWithoutShop } from "./shopScopeOfSql.js";

/**
 * Runs with every integration test. A statement of the application that reads or writes a shop table must name the shop.
 * Work that must look across shops says why at the start of the statement: `every shop: one worker expires all of them`,
 * inside a block comment. Statements of the tests, the migrations and the seed are not checked.
 */
const tables = shopTablesOf(createSalesV2Persistence(new Sequelize({ dialect: "postgres", logging: false })));
const found = new Set<string>();
const send = Sequelize.prototype.query;

/** The line that sent the statement, or null when a test sent it, such as a stand-in for an outside service. */
const callerOf = (): string | null => {
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    const frames = (new Error().stack ?? "").replaceAll("\\", "/").split("\n");
    Error.stackTraceLimit = limit;
    const caller = frames.map((line) => /apps\/api\/((?:src|tests)\/[^?:)]+)(?:\?[^:]*)?:(\d+)/.exec(line))
        .find((match) => match && !match[1]!.startsWith("src/database/v2/") && !match[1]!.endsWith("shopScope.setup.ts"));
    return caller?.[1]!.startsWith("src/") ? `${caller[1]}:${caller[2]}` : null;
};

Sequelize.prototype.query = function (this: Sequelize, ...args: Parameters<typeof send>) {
    const missing = tablesWithoutShop(typeof args[0] === "string" ? args[0] : args[0].query, tables);
    const caller = missing.length > 0 ? callerOf() : null;
    if (caller) found.add(`${caller} does not say which shop: ${missing.join(", ")}`);
    return send.apply(this, args);
} as typeof send;

afterEach(() => {
    const report = [...found].sort();
    found.clear();
    expect(report).toEqual([]);
});
