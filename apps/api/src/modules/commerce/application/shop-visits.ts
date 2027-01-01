import { z } from "zod";

export const visitBody = z.strictObject({ step: z.enum(["visit", "product", "checkout"]) });
export type VisitStep = z.infer<typeof visitBody>["step"];

/** Percentage points, rounded once after summing the observations in the period. */
export const abandonmentPercent = (checkouts: number | null, orders: number): number | null =>
    checkouts ? Math.round(1000 * Math.max(0, checkouts - orders) / checkouts) / 10 : null;

export type VisitCounts = {
    visits: number | null; productViews: number | null; checkouts: number | null;
    onlineOrders: number; trackedOrders: number;
};

export function sumVisits(periods: VisitCounts[]) {
    const known = periods.some(row => row.visits !== null);
    const sum = (key: keyof VisitCounts) => periods.reduce((total, row) => total + (row[key] ?? 0), 0);
    return {
        visits: known ? sum("visits") : null, productViews: known ? sum("productViews") : null,
        checkouts: known ? sum("checkouts") : null, onlineOrders: sum("onlineOrders"), trackedOrders: sum("trackedOrders"),
    };
}
