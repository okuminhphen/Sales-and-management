import { Router, type Request, type RequestHandler } from "express";
import { dataEndpoint } from "../../../../shared/http/data-endpoint.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import { shopOrdersQuery, type OrderQueryV2Service } from "../../application/order-query-v2.service.js";
import { salesQuery, type SalesReportService } from "../../application/sales-report.service.js";
import { displayOrder } from "./order-read-v2.controller.js";

/** What the people of a shop read about its orders: the list they work from, and what was sold. */
export const createShopOrdersRouter = ({ auth, orders, reports }: {
    auth: RequestHandler; orders: Pick<OrderQueryV2Service, "listShop">; reports: Pick<SalesReportService, "read">;
}): Router => {
    const router = Router();
    const context = (request: Request) => (request as V2AuthenticatedRequest).v2AccessContext!;
    router.get("/orders", auth, dataEndpoint("commerce.shop-orders", async (request) => {
        const { orders: found, ...page } = await orders.listShop(context(request), shopOrdersQuery.parse(request.query));
        return { ...page, orders: found.map(({ need, ...order }) => ({ ...displayOrder(order), need })) };
    }));
    router.get("/reports/sales", auth, dataEndpoint("commerce.sales-report", (request) => reports.read(context(request), salesQuery.parse(request.query))));
    return router;
};
