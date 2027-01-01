import type { V2Persistence } from "../../../src/database/v2/persistence.js";

/** One table of a statement, as the statement calls it. */
type Source = { table: string; alias: string; named: boolean };
type Scope = { parent: Scope | null; tokens: string[]; sources: Source[] };

const word = /^[a-z_][\w$>.-]*$/i;
const subquery = "(subquery)";
const afterTable = new Set(["on", "where", "set", "join", "left", "right", "inner", "cross", "full", "order", "group", "limit", "for", "using", "values",
    "select", "returning", "union", "having", "offset", "natural", "default", "lateral", "tablesample", "window", "fetch", "except", "intersect", "do", "conflict"]);

/** Words, quoted names without their quotes, and signs. Text values become `?`, so nothing inside them counts. */
const tokenize = (sql: string): string[] => (sql
    .replace(/\/\*[\s\S]*?\*\/|--[^\n]*/g, " ")
    .match(/'(?:[^']|'')*'|"(?:[^"]|"")*"(?:\s*\.\s*"(?:[^"]|"")*")*|[a-z_][\w$]*(?:\.(?:"[^"]*"|[a-z_][\w$]*|\*))*|\d+(?:\.\d+)?|::|<=|>=|<>|!=|[^\s\w]/gi) ?? [])
    .map((token) => token.startsWith("'") ? "?" : token.replace(/"\s*\.\s*"/g, ".").replaceAll('"', ""));

const isColumn = (token: string | undefined): boolean => token !== undefined && /(^|\.)store_id$/.test(token);

/** Splits a statement at its subqueries. Other brackets stay in the scope around them. */
const scopesOf = (sql: string): Scope[] => {
    const root: Scope = { parent: null, tokens: [], sources: [] }, scopes = [root], open: Scope[] = [];
    let scope = root;
    const tokens = tokenize(sql);
    tokens.forEach((token, index) => {
        if (token === "(") {
            open.push(scope);
            if (/^(select|with|update|delete|insert)$/i.test(tokens[index + 1] ?? "")) {
                scope.tokens.push(subquery);
                scope = { parent: scope, tokens: [], sources: [] };
                scopes.push(scope);
                return;
            }
        }
        if (token === ")") {
            const outer = open.pop();
            if (outer && outer !== scope) { scope = outer; return; }
        }
        // Both halves of a UNION are queries of their own.
        if (/^(union|except|intersect)$/i.test(token)) {
            scope = { parent: scope.parent, tokens: [], sources: [] };
            scopes.push(scope);
            return;
        }
        scope.tokens.push(token);
    });
    return scopes;
};

/** Work that must look across shops says so, and why, in the statement itself. */
const acrossShops = /\/\*\s*every shop: \S[^*]*\*\//;

/**
 * Names the shop tables a statement touches without saying which shop.
 * Every table needs `store_id` compared with a value, or with the shop of a table that has one.
 */
export const tablesWithoutShop = (sql: string, shopTables: ReadonlySet<string>): string[] => {
    if (acrossShops.test(sql)) return [];
    const scopes = scopesOf(sql), missing: string[] = [];
    for (const scope of scopes) {
        let inFrom = false, depth = 0;
        scope.tokens.forEach((token, index) => {
            const lower = token.toLowerCase(), previous = scope.tokens[index - 1]?.toLowerCase();
            if (token === "(") depth += 1;
            if (token === ")") depth -= 1;
            if (["from", "join", "using", "update"].includes(lower)) inFrom = true;
            else if (["where", "on", "set", "order", "group", "limit", "returning", "for", "values"].includes(lower)) inFrom = false;
            // `extract(epoch from x)` and `is distinct from x` name a value, not a table.
            const reads = previous === "from" && depth === 0 && scope.tokens[index - 2]?.toLowerCase() !== "distinct";
            const starts = reads || previous === "join" || previous === "update" || previous === "using"
                || previous === "only" || (previous === "," && inFrom && depth === 0) || (previous === "lateral" && token === subquery);
            if (!starts || !(word.test(token) || token === subquery) || (previous === "update" && index > 1 && scope.tokens[index - 2]?.toLowerCase() === "for")) return;
            // Sequelize names a table after its model, and "Order" is only a keyword without AS.
            const marked = scope.tokens[index + 1]?.toLowerCase() === "as", next = scope.tokens[index + (marked ? 2 : 1)];
            const alias = next && word.test(next) && (marked || !afterTable.has(next.toLowerCase())) ? next : null;
            scope.sources.push({ table: lower.replace(/^public\./, ""), alias: alias ?? token, named: alias !== null });
        });
    }
    const shopOwned = (source: Source) => shopTables.has(source.table);
    const find = (scope: Scope | null, column: string): Source | null => {
        const alias = column.replace(/\.?store_id$/, "");
        for (let current = scope; current; current = current.parent) {
            if (!alias && current.sources.length > 0) return current.sources[0]!;
            const source = current.sources.find((item) => item.alias === alias || (!item.named && item.table === alias));
            if (source) return source;
        }
        return null;
    };
    const known = new Set<Source>(), links: [Source, Source][] = [];
    for (const scope of scopes) {
        let assigning = false;
        scope.tokens.forEach((token, index) => {
            const lower = token.toLowerCase();
            if (lower === "set") assigning = true;
            if (["where", "from", "returning"].includes(lower)) assigning = false;
            if (assigning || !isColumn(token)) return;
            const source = find(scope, token);
            if (!source) return;
            for (const [sign, other] of [[index + 1, index + 2], [index - 1, index - 2]] as const) {
                const operator = scope.tokens[sign]?.toLowerCase(), value = scope.tokens[other];
                if (operator === "in" && sign > index) known.add(source);
                if (operator !== "=" || value === undefined) continue;
                const partner = isColumn(value) ? find(scope, value) : null;
                if (partner && partner !== source) links.push([source, partner]);
                else if (!isColumn(value)) known.add(source);
            }
        });
    }
    // A subquery is checked on its own, and a table shared by every shop has nothing to check.
    for (const scope of scopes) for (const source of scope.sources) if (!shopOwned(source)) known.add(source);
    for (let grew = true; grew;) {
        grew = false;
        for (const [left, right] of links) if (known.has(left) !== known.has(right)) { known.add(left); known.add(right); grew = true; }
    }
    for (const scope of scopes) for (const source of scope.sources) if (shopOwned(source) && !known.has(source)) missing.push(source.table);
    return [...new Set(missing)];
};

/** `account_roles` is left out: a platform-wide role belongs to no shop, and signing in reads the roles of every shop. */
export const shopTablesOf = ({ models }: { models: V2Persistence["models"] }): ReadonlySet<string> => new Set(models.names()
    // ShopVisit follows the Studio models' snake_case convention.
    .filter((name) => name === "ShopVisit" || (name !== "AccountRole" && "storeId" in models.get(name).getAttributes()))
    .map((name) => String(models.get(name).getTableName())));
