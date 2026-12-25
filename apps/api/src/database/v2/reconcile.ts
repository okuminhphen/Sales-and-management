import { readFileSync } from "node:fs";
import { QueryTypes, type Sequelize, type Transaction } from "sequelize";

/** What a table holds, in a form that carries no customer data: one hash per column. */
export type TableFingerprint = { rows: string; lastId: string | null; columns: Record<string, string> };
export type Fingerprint = Record<string, TableFingerprint>;
export type Total = { topic: string; key: string; rows: string; amount: string };
export type OpenException = { code: string; count: string; alert: boolean };

const reportSql = (name: string): string =>
    readFileSync(new URL(`../../../../../docs/sql/${name}`, import.meta.url), "utf8");
const name = (identifier: string): string => `"${identifier.replaceAll('"', '""')}"`;

/** Each value is hashed with the id of its row, so two rows that swap a value show up as a difference. */
export const readFingerprint = async (db: Sequelize, transaction?: Transaction): Promise<Fingerprint> => {
    const select = { type: QueryTypes.SELECT as const, transaction };
    const tables = await db.query<{ table: string; columns: string[]; lastId: string | null }>(`SELECT t.relname AS "table",
          (SELECT json_agg(a.attname ORDER BY a.attname) FROM pg_attribute a
            WHERE a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped) AS columns,
          (SELECT CAST(s.last_value AS TEXT) FROM pg_sequences s JOIN pg_class q ON q.relname = s.sequencename AND q.relnamespace = t.relnamespace
            JOIN pg_depend d ON d.objid = q.oid AND d.refobjid = t.oid AND d.deptype = 'i'
            WHERE s.schemaname = current_schema()) AS "lastId"
        FROM pg_class t WHERE t.relkind = 'r' AND t.relnamespace = current_schema()::regnamespace ORDER BY t.relname`, select);
    const fingerprint: Fingerprint = {};
    for (const { table, columns, lastId } of tables) {
        const row = columns.includes("id") ? "CAST(id AS TEXT)" : "''";
        const [read] = await db.query<{ rows: string; hashes: Record<string, string> }>(`/* every shop: a copy is compared whole */
            SELECT CAST(COUNT(*) AS TEXT) AS rows, json_build_object(${columns.map((column) =>
                `'${column.replaceAll("'", "''")}', CAST(COALESCE(SUM(hashtextextended(${row} || '|' || COALESCE(CAST(${name(column)} AS TEXT), '<null>'), 0)), 0) AS TEXT)`)
                .join(", ")}) AS hashes FROM ${name(table)}`, select);
        fingerprint[table] = { rows: read.rows, lastId, columns: read.hashes };
    }
    return fingerprint;
};

/** Order, money, stock and access totals. They read the same at every schema revision. */
export const readTotals = (db: Sequelize, transaction?: Transaction): Promise<Total[]> =>
    db.query<Total>(reportSql("business_totals.sql"), { type: QueryTypes.SELECT, transaction });

/** Cases that a person has to decide on. Needs the current schema. */
export const readOpenExceptions = (db: Sequelize, transaction?: Transaction): Promise<OpenException[]> =>
    db.query<OpenException>(reportSql("open_exceptions.sql"), { type: QueryTypes.SELECT, transaction });

const names = (before: object, after: object): string[] => [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();

export const compareRestore = (before: Fingerprint, after: Fingerprint): string[] => names(before, after).flatMap((table) => {
    const was = before[table], is = after[table];
    if (!is) return [`${table}: missing`];
    if (!was) return [`${table}: unexpected`];
    return [
        ...(was.rows === is.rows ? [] : [`${table}: ${was.rows} rows became ${is.rows}`]),
        ...(BigInt(is.lastId ?? 0) >= BigInt(was.lastId ?? 0) ? [] : [`${table}: the id counter went back from ${was.lastId} to ${is.lastId}`]),
        ...names(was.columns, is.columns).filter((column) => was.columns[column] !== is.columns[column])
            .map((column) => `${table}.${column}: values differ`),
    ];
});

/** New tables and columns are what an upgrade is for. Everything else it did to old data is listed. */
export const compareUpgrade = (before: Fingerprint, after: Fingerprint): string[] => Object.keys(before).sort().flatMap((table) => {
    const was = before[table], is = after[table];
    if (!is) return [`${table}: dropped`];
    if (was.rows !== is.rows) return [`${table}: ${was.rows} rows became ${is.rows}`];
    return Object.keys(was.columns).sort().filter((column) => was.columns[column] !== is.columns[column])
        .map((column) => `${table}.${column}: ${column in is.columns ? "values differ" : "dropped"}`);
});

export const compareTotals = (before: readonly Total[], after: readonly Total[]): string[] => {
    const read = (totals: readonly Total[]) =>
        Object.fromEntries(totals.map(({ topic, key, rows, amount }) => [`${topic} ${key}`, `${rows} / ${amount}`]));
    const was = read(before), is = read(after);
    return names(was, is).filter((total) => was[total] !== is[total])
        .map((total) => `${total}: ${was[total] ?? "nothing"} became ${is[total] ?? "nothing"}`);
};
