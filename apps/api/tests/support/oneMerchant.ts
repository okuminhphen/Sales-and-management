import type { ShopGateways } from "../../src/modules/payment/application/shop-gateways.js";
import type { VnPayGatewayPort } from "../../src/modules/payment/application/vnpay-gateway.port.js";

const unused = (): never => { throw new Error("Not used by this test."); };

/** Every shop and every payment uses this one gateway, for tests about what happens after the merchant is known. */
export const oneMerchant = (gateway: Partial<VnPayGatewayPort> = {}): Pick<ShopGateways, "current" | "signerOf" | "verifyCallback"> => {
    const port: VnPayGatewayPort = {
        createPaymentUrl: (input) => (gateway.createPaymentUrl ?? unused).call(gateway, input),
        verifyCallback: (input) => (gateway.verifyCallback ?? unused).call(gateway, input),
    };
    return { current: async () => ({ configId: null, gateway: port }), signerOf: async () => port,
        verifyCallback: async (payload) => port.verifyCallback(payload) };
};
