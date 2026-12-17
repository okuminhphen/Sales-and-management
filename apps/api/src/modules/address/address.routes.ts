import { Router, type Response } from "express";
import { env } from "../../config/env.js";
import { GhnAddressDirectory } from "../../infrastructure/shipping/ghn-address-directory.js";
import { rateLimit } from "../../middlewares/rateLimit.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { AddressDirectoryService, type AddressDirectoryResult } from "./application/address-directory.service.js";
import { districtQuery, provinceQuery } from "./address.dto.js";

const send = (response: Response, result: AddressDirectoryResult, label: string): void => {
    if (result.kind === "divisions") {
        response.status(200).json({ EC: 0, EM: `Get ${label} successfully`, DT: result.divisions });
        return;
    }
    response.status(502).json({ EC: -1, EM: `Error getting ${label}`, DT: "" });
};

const defaultDirectory = (): AddressDirectoryService => new AddressDirectoryService({
    provider: new GhnAddressDirectory({
        baseUrl: env.GHN_BASE_URL, token: env.GHN_TOKEN, timeoutMs: env.GHN_TIMEOUT_MS,
    }),
});

/** Public address master-data lookup (province → district → ward) for checkout forms. */
export const createAddressRouter = (dependencies: { directory?: AddressDirectoryService } = {}): Router => {
    const router = Router();
    const directory = dependencies.directory ?? defaultDirectory();
    const limit = rateLimit({ keyPrefix: "rate-limit:address:ip", maxRequests: 60, windowSeconds: 60 });

    router.get("/address/provinces", limit, async (_request, response) => {
        send(response, await directory.provinces(), "provinces");
    });
    router.get("/address/districts", limit, validateRequest({ query: provinceQuery }), async (request, response) => {
        send(response, await directory.districts(Number(request.query.provinceId)), "districts");
    });
    router.get("/address/wards", limit, validateRequest({ query: districtQuery }), async (request, response) => {
        send(response, await directory.wards(Number(request.query.districtId)), "wards");
    });
    return router;
};
