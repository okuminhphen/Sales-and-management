import { describe, expect, it, vi } from "vitest";
import { ShopGateways, type MerchantReader, type StoredMerchant } from "../../src/modules/payment/application/shop-gateways.js";
import type { VnPayGatewayPort } from "../../src/modules/payment/application/vnpay-gateway.port.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";

const happyshop = { storeId: "1" }, other = { storeId: "2" };
const configId = serializeEntityId("7");
const gateway = (): VnPayGatewayPort => ({ createPaymentUrl: vi.fn(), verifyCallback: vi.fn(() => ({ kind: "invalid" as const, reason: "invalid_signature" as const })) });
const stored = (open: StoredMerchant["open"] = () => ({ tmnCode: "OWN00001", hashSecret: "own" })): StoredMerchant => ({ configId, open });
const lost = () => { throw new Error("The key is lost."); };
const setup = (reader: Partial<MerchantReader>, hasPlatform = true) => {
    const platform = gateway(), own = gateway();
    const gateways = new ShopGateways({ platform: hasPlatform ? platform : undefined, connect: () => own,
        ownsPlatformMerchant: async ({ storeId }) => storeId === happyshop.storeId,
        merchants: { active: async () => null, byId: async () => null, ofPayment: async () => null, byCode: async () => [], ...reader } });
    return { gateways, platform, own };
};

describe("ShopGateways", () => {
    it("lends the merchant of the platform to happyshop only", async () => {
        const { gateways, platform } = setup({});
        expect(await gateways.current(happyshop)).toEqual({ configId: null, gateway: platform });
        expect(await gateways.current(other)).toBeNull();
        expect(await setup({}, false).gateways.current(happyshop)).toBeNull();
    });

    it("prefers the merchant of the shop, and offers nothing when its secret cannot be opened", async () => {
        const { gateways, own } = setup({ active: async () => stored() });
        expect(await gateways.current(happyshop)).toEqual({ configId, gateway: own });
        // Falling back would send the money of the shop to an account it left.
        const broken = setup({ active: async () => stored(lost) }).gateways;
        expect(await broken.current(happyshop)).toBeNull();
        expect(await broken.takesVnPay(happyshop)).toBe(false);
    });

    it("signs again only with the merchant the payment started with", async () => {
        const { gateways, own, platform } = setup({ byId: async () => stored() });
        expect(await gateways.signerOf(other, configId)).toBe(own);
        expect(await gateways.signerOf(other, null)).toBe(platform);
        await expect(setup({}).gateways.signerOf(other, configId)).rejects.toThrow();
        await expect(setup({}, false).gateways.signerOf(other, null)).rejects.toThrow();
    });

    it("asks only the merchant of the payment, and cannot answer without its secret", async () => {
        const { gateways, own, platform } = setup({ ofPayment: async () => ({ merchant: stored() }) });
        await gateways.verifyCallback({ vnp_TxnRef: "V242" });
        expect(own.verifyCallback).toHaveBeenCalledOnce();
        expect(platform.verifyCallback).not.toHaveBeenCalled();
        await expect(setup({ ofPayment: async () => ({ merchant: stored(lost) }) }).gateways.verifyCallback({ vnp_TxnRef: "V242" })).rejects.toThrow();
    });
});
