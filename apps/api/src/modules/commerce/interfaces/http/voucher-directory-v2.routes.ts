import { Router } from "express";
import { reportDependencyFailure } from "../../../../observability/dependency-failure.js";
import type { StoreScope, StoreScopeResolver } from "../../../stores/application/store-scope.js";
import type { VoucherDirectoryResult, VoucherDirectoryV2Service } from "../../application/voucher-directory-v2.service.js";

export const createVoucherDirectoryV2Router = (service: VoucherDirectoryV2Service, store: StoreScopeResolver): Router => {
    const router = Router();
    router.get("/voucher/read", async (request, response) => {
        let scope: StoreScope | null = null;
        try { scope = await store(request); }
        catch (error) { reportDependencyFailure("commerce.store-scope", error); }
        const result: VoucherDirectoryResult = scope ? await service.listActiveOnline(scope)
            : { kind: "voucher_directory_unavailable" };
        if (result.kind === "voucher_directory_unavailable") {
            response.status(503).json({ EM: "Voucher directory unavailable", EC: -1, DT: null });
            return;
        }
        response.status(200).json({
            EM: "Get active vouchers successfully",
            EC: 0,
            DT: result.vouchers.map((voucher) => ({
                id: voucher.id,
                code: voucher.code,
                description: voucher.description,
                discount_type: voucher.discountType,
                discount_value: voucher.discountValue,
                min_order_value: voucher.minOrderAmount,
                max_discount_amount: voucher.maxDiscountAmount,
                quantity: voucher.remainingUses,
                expires_at: voucher.endsAt,
            })),
        });
    });
    return router;
};
