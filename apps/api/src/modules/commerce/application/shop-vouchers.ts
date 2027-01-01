import { z } from "zod";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import { hasStorePermission, type V2AccessContext } from "../../identity-access/application/access-context.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

const states = ["scheduled", "running", "paused", "used_up", "ended"] as const;
const numberParam = z.string().regex(/^\d+$/).transform(Number);
export const voucherQuery = z.strictObject({
    page: numberParam.pipe(z.int().min(1).max(100_000)).default(1),
    limit: numberParam.pipe(z.int().min(1).max(100)).default(20),
    q: z.string().trim().max(500).regex(/^[^\0]*$/).default(""),
    state: z.enum(["", ...states]).default(""),
});

const amount = z.string().regex(/^\d{1,15}(?:\.0{1,4})?$/);
const positive = amount.refine(value => Number(value) > 0, "positive");
const limit = z.int().positive().max(2_147_483_647).nullable();
const utc = z.iso.datetime().refine(value => !value.startsWith("0000"), "invalid_year")
    .refine(value => !/\.\d{4}/.test(value), "millisecond_precision");
// Match timestamptz(0) before comparing the two endpoints. Keep the edit token at millisecond precision.
const endpoint = utc.transform(value => new Date(Math.round(Date.parse(value) / 1000) * 1000).toISOString()).pipe(z.iso.datetime());
const fields = {
    description: z.string().max(500).regex(/^[^\0]*$/).nullable(),
    discountType: z.enum(["percent", "fixed"]), discountValue: positive,
    minOrderAmount: amount, maxDiscountAmount: positive.nullable(),
    usageLimit: limit, perCustomerLimit: limit, startsAt: endpoint, endsAt: endpoint,
};
const terms = z.strictObject(fields);
const validate = (input: z.output<typeof terms>, ctx: z.RefinementCtx) => {
    if (input.discountType === "percent" && Number(input.discountValue) > 100)
        ctx.addIssue({ code: "custom", path: ["discountValue"], message: "percent_range" });
    if (input.discountType === "fixed" && input.maxDiscountAmount !== null)
        ctx.addIssue({ code: "custom", path: ["maxDiscountAmount"], message: "percent_only" });
    if (input.endsAt <= input.startsAt)
        ctx.addIssue({ code: "custom", path: ["endsAt"], message: "after_start" });
};
export const createVoucher = terms.extend({ code: z.string().regex(/^[A-Za-z0-9_-]{3,50}$/).toUpperCase() }).superRefine(validate);
export const editVoucher = terms.extend({ updatedAt: utc }).superRefine(validate);
export const voucherStatus = z.strictObject({ status: z.enum(["active", "inactive"]), updatedAt: utc });

export type VoucherQuery = z.output<typeof voucherQuery>;
export type VoucherInput = z.output<typeof createVoucher>;
export type VoucherChange = z.output<typeof editVoucher> | z.output<typeof voucherStatus>;
export type Voucher = VoucherInput & z.output<typeof voucherStatus> & { id: string; state: typeof states[number]; usedCount: number };
export interface ShopVouchers {
    list(scope: StoreScope, query: VoucherQuery): Promise<{ vouchers: Voucher[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>;
    create(scope: StoreScope, input: VoucherInput): Promise<Voucher>;
    change(scope: StoreScope, id: string, input: VoucherChange): Promise<Voucher>;
}

export const voucherScope = (context: V2AccessContext): StoreScope => {
    if (!hasStorePermission(context, "voucher.manage.global")) throw new RequestProblem(403, "FORBIDDEN");
    return { storeId: context.storeId };
};
