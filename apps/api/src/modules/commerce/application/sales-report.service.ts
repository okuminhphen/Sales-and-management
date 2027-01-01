import { z } from "zod";
import type { EntityId, Money } from "../../../shared/contracts/database-scalars.js";
import { visibleBranches } from "../../identity-access/application/visible-branches.js";
import type { V2AccessContext } from "../../identity-access/application/access-context.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { entityId } from "./checkout.contract.js";

const MAX_DAYS = 366, MAX_MONTHS = 36;
const monthOf = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
const day = z.iso.date().refine(value => !value.startsWith("0000-"), "invalid_date");

/** Days in Vietnam. `to` is the first day that does not count. */
export const salesQuery = z.object({ from: day, to: day, by: z.enum(["day", "month"]).default("day"), branchId: entityId.optional() }).strict()
    .superRefine(({ from, to, by }, context) => {
        const refuse = (field: "from" | "to", message: string) => context.addIssue({ code: "custom", path: [field], message });
        if (from >= to) refuse("to", "invalid_range");
        else if (by === "day" ? Date.parse(to) - Date.parse(from) > MAX_DAYS * 86_400_000 : monthOf(to) - monthOf(from) > MAX_MONTHS) refuse("to", "range_too_long");
        if (by === "month") for (const [field, value] of [["from", from], ["to", to]] as const) if (!value.endsWith("-01")) refuse(field, "not_a_month");
    });
export type SalesQuery = z.infer<typeof salesQuery>;

type Amounts = { sales: Money; orders: number; refunds: Money };
export type SalesReport = Amounts & { from: string; to: string; by: SalesQuery["by"]; periods: readonly (Amounts & { start: string })[] };
export interface SalesReportRepository {
    read: (scope: StoreScope, branchIds: readonly EntityId[] | null, query: SalesQuery) => Promise<SalesReport>;
}

/** What the shop handed over, never what it earned. Money that went back is a number of its own. */
export class SalesReportService {
    constructor(private readonly dependencies: { reports: SalesReportRepository }) {}

    async read(context: V2AccessContext, query: SalesQuery): Promise<SalesReport> {
        return this.dependencies.reports.read(context, visibleBranches(context, "report.read", query.branchId), query);
    }
}
