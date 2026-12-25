import type { V2Persistence } from "../../../src/database/v2/persistence.js";
import { OrderLifecycleService, type LifecycleCommand } from "../../../src/modules/commerce/application/order-lifecycle.service.js";
import { SequelizeOrderLifecycleRepository } from "../../../src/modules/commerce/persistence/order-lifecycle.repository.js";
import type { V2AccessContext } from "../../../src/modules/identity-access/application/access-context.js";
import { serializeEntityId } from "../../../src/shared/contracts/database-scalars.js";
import { RequestProblem } from "../../../src/shared/http/data-endpoint.js";

/** The commands of a pickup order. A refusal answers with its code, a success with where the order now is. */
export const createTestLifecycle = (persistence: V2Persistence) => {
    const service = new OrderLifecycleService({ orders: new SequelizeOrderLifecycleRepository(persistence) });
    const run = async (who: V2AccessContext, orderId: string, command: LifecycleCommand): Promise<string> => {
        try {
            const { status, fulfillmentStatus } = await service.run(who, serializeEntityId(orderId), command);
            return `${status}/${fulfillmentStatus}`;
        } catch (error) {
            if (error instanceof RequestProblem) return error.code;
            throw error;
        }
    };
    return {
        confirm: (who: V2AccessContext, orderId: string) => run(who, orderId, { action: "confirm" }),
        ready: (who: V2AccessContext, orderId: string) => run(who, orderId, { action: "ready" }),
        handover: (who: V2AccessContext, orderId: string, cashReceived: string | null) => run(who, orderId, { action: "handover", cashReceived }),
        cancel: (who: V2AccessContext, orderId: string, reason: string) => run(who, orderId, { action: "cancel", reason }),
    };
};
export type TestLifecycle = ReturnType<typeof createTestLifecycle>;
