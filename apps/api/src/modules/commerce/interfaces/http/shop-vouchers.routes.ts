import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { createV2HttpAudit, type V2HttpAuditWriter } from "../../../../observability/v2-http-audit.js";
import { dataEndpoint } from "../../../../shared/http/data-endpoint.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import { entityId } from "../../application/checkout.contract.js";
import { createVoucher, editVoucher, voucherQuery, voucherScope, voucherStatus, type ShopVouchers } from "../../application/shop-vouchers.js";

const params = z.strictObject({ id: entityId });
const empty = z.strictObject({});
export const createShopVouchersRouter = ({ auth, vouchers, audit }: {
    auth: RequestHandler; vouchers: ShopVouchers; audit?: V2HttpAuditWriter;
}): Router => {
    const router = Router();
    const scope = (request: Request) => voucherScope((request as V2AuthenticatedRequest).v2AccessContext!);
    const target = (request: Request) => {
        const store = scope(request);
        empty.parse(request.query);
        return store;
    };
    router.get("/vouchers", auth, dataEndpoint("commerce.vouchers", req =>
        vouchers.list(scope(req), voucherQuery.parse(req.query))));
    router.post("/vouchers", createV2HttpAudit("voucher.create", audit), auth, dataEndpoint("commerce.vouchers", req =>
        vouchers.create(target(req), createVoucher.parse(req.body)), 201));
    router.put("/vouchers/:id", createV2HttpAudit("voucher.update", audit), auth, dataEndpoint("commerce.vouchers", req =>
        vouchers.change(target(req), params.parse(req.params).id, editVoucher.parse(req.body))));
    router.put("/vouchers/:id/status", createV2HttpAudit("voucher.status", audit), auth, dataEndpoint("commerce.vouchers", req =>
        vouchers.change(target(req), params.parse(req.params).id, voucherStatus.parse(req.body))));
    return router;
};
