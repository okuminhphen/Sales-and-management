import { Router, type Request, type RequestHandler } from "express";
import { createV2HttpAudit, type V2HttpAuditWriter } from "../../../../observability/v2-http-audit.js";
import { dataEndpoint, invalidInput, RequestProblem } from "../../../../shared/http/data-endpoint.js";
import { hasStorePermission, type V2AccessContext } from "../../../identity-access/application/access-context.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import type { StoreScopeResolver } from "../../../stores/application/store-scope.js";
import { entityId } from "../../../stores/application/studio.contract.js";
import { formSchema, officeListQuery, readProductWrite, readShopList } from "../../application/store-product.contract.js";
import type { ShopProductsRepository } from "../../persistence/shop-products.repository.js";
import type { StoreProductRepository } from "../../persistence/store-product.repository.js";

const mayEdit = (request: Request): V2AccessContext => {
    const context = (request as V2AuthenticatedRequest).v2AccessContext;
    if (!context) throw new RequestProblem(401, "UNAUTHENTICATED");
    if (!hasStorePermission(context, "catalog.manage.global")) throw new RequestProblem(403, "FORBIDDEN");
    return context;
};
/** An address that names nothing answers like a product that does not exist. */
const productId = (request: Request): string => {
    const id = entityId.safeParse(request.params.productId);
    if (!id.success) throw new RequestProblem(404, "PRODUCT_NOT_FOUND");
    return id.data;
};
const optionalId = (query: Record<string, unknown>, name: string): string | undefined => {
    if (query[name] === undefined) return undefined;
    const id = entityId.safeParse(query[name]);
    if (!id.success) throw invalidInput([{ path: [name], code: "invalid_format" }]);
    return id.data;
};

/** Contracts: specs/016-product-options/contracts/product-api.md and specs/019-shop-by-sku/contracts/shop-api.md. */
export const createStoreProductRouter = (dependencies: {
    auth: RequestHandler; store: StoreScopeResolver; office: StoreProductRepository; shop: ShopProductsRepository; audit?: V2HttpAuditWriter;
}): Router => {
    const { auth, store, office, shop, audit } = dependencies;
    const router = Router();
    const endpoint = (action: (request: Request) => Promise<unknown>, status?: number) => dataEndpoint("catalog.products", action, status);

    router.get("/catalog/schema", auth, endpoint(async (request) => {
        const context = mayEdit(request);
        return formSchema(await office.profileOf(context, entityId.parse(request.query.categoryId)));
    }));
    router.get("/catalog/products", auth, endpoint(async (request) => office.list(mayEdit(request), officeListQuery.parse(request.query))));
    router.get("/catalog/products/:productId", auth, endpoint(async (request) => office.read(mayEdit(request), productId(request))));
    router.post("/catalog/products", createV2HttpAudit("product.create", audit), auth, endpoint(async (request) => {
        const context = mayEdit(request);
        const input = await readProductWrite(request.body, true, (categoryId) => office.profileOf(context, categoryId));
        return office.read(context, await office.save(context, input));
    }, 201));
    router.put("/catalog/products/:productId", createV2HttpAudit("product.update", audit), auth, endpoint(async (request) => {
        const context = mayEdit(request), id = productId(request);
        const input = await readProductWrite(request.body, false, (categoryId) => office.profileOf(context, categoryId));
        return office.read(context, await office.save(context, input, id));
    }));

    router.get("/products", endpoint(async (request) => {
        const scope = await store(request), query = request.query as Record<string, unknown>;
        return shop.list(scope, readShopList(query, await shop.shopOf(scope, optionalId(query, "categoryId"))));
    }));
    router.get("/products/:productId", endpoint(async (request) =>
        shop.read(await store(request), productId(request), optionalId(request.query as Record<string, unknown>, "branchId"))));
    router.get("/catalog/filters", endpoint(async (request) =>
        shop.filters(await store(request), optionalId(request.query as Record<string, unknown>, "categoryId"))));
    return router;
};
