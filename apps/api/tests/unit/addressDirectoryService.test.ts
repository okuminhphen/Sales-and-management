import { describe, expect, it, vi } from "vitest";
import { AddressDirectoryService, type AddressDirectoryProvider } from "../../src/modules/address/application/address-directory.service.js";
import { normalizeGhnPublicApiUrl } from "../../src/infrastructure/shipping/ghn-address-directory.js";

const provider = (overrides: Partial<AddressDirectoryProvider> = {}): AddressDirectoryProvider => ({
    provinces: vi.fn(async () => [{ ProvinceID: 1, ProvinceName: "Hà Nội" }]),
    districts: vi.fn(async () => [{ DistrictID: 10 }]),
    wards: vi.fn(async () => [{ WardCode: "100" }]),
    ...overrides,
});

describe("AddressDirectoryService", () => {
    it("caches successful lookups until the TTL expires", async () => {
        let now = 0;
        const source = provider();
        const service = new AddressDirectoryService({ provider: source, ttlMs: 1_000, now: () => now });

        await expect(service.provinces()).resolves.toEqual({
            kind: "divisions", divisions: [{ ProvinceID: 1, ProvinceName: "Hà Nội" }],
        });
        await service.provinces();
        expect(source.provinces).toHaveBeenCalledTimes(1);

        now = 1_001;
        await service.provinces();
        expect(source.provinces).toHaveBeenCalledTimes(2);
    });

    it("keys districts and wards by parent id", async () => {
        const source = provider();
        const service = new AddressDirectoryService({ provider: source });
        await service.districts(1);
        await service.districts(2);
        await service.wards(10);
        expect(source.districts).toHaveBeenCalledTimes(2);
        expect(source.wards).toHaveBeenCalledWith(10);
    });

    it("maps provider failures to address_unavailable and does not cache them", async () => {
        const failing = vi.fn(async () => { throw new Error("timeout"); });
        const service = new AddressDirectoryService({ provider: provider({ provinces: failing }) });
        await expect(service.provinces()).resolves.toEqual({ kind: "address_unavailable" });
        await service.provinces();
        expect(failing).toHaveBeenCalledTimes(2);
    });
});

describe("normalizeGhnPublicApiUrl", () => {
    it("accepts both the gateway origin and the full public-api URL", () => {
        expect(normalizeGhnPublicApiUrl("https://dev-online-gateway.ghn.vn"))
            .toBe("https://dev-online-gateway.ghn.vn/shiip/public-api");
        expect(normalizeGhnPublicApiUrl("https://online-gateway.ghn.vn/shiip/public-api/"))
            .toBe("https://online-gateway.ghn.vn/shiip/public-api");
    });
});
