import type { IntakeResult, ProposeRequest, Usage } from "./assistant.contract.js";

export type RunError = "TIMEOUT" | "ASSISTANT_UNAVAILABLE" | "INVALID_PROPOSAL";

/** The assistant gave no answer. The call may still have cost something, so nobody makes it again by itself. */
export class DesignerFailed extends Error {
    constructor(readonly code: RunError, readonly usage: Usage | null = null) { super(code); }
}

/** The service that asks a model. `result` of a proposal is untrusted and goes through readProposal. */
export interface StoreDesigner {
    intake: (description: string, requestId?: string) => Promise<{ result: IntakeResult; usage: Usage }>;
    propose: (request: ProposeRequest, requestId: string) => Promise<{ result: unknown; usage: Usage }>;
}
