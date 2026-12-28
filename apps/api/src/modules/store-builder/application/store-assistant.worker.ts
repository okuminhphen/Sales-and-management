import { logger } from "../../../observability/logger.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { ProposeRequest, Usage } from "./assistant.contract.js";
import { readProposal, UnusableProposal, type Proposal } from "./proposal.js";
import { DesignerFailed, type RunError, type StoreDesigner } from "./store-designer.js";

/** One run this worker may answer until its deadline. The lease proves it when the answer is written. */
export type ClaimedRun = StoreScope & Readonly<{ runId: string; sessionId: string; lease: string; request: ProposeRequest; original: ProposeRequest["page"] }>;
export type RunOutcome = Readonly<{ usage: Usage | null } & ({ proposal: Proposal } | { error: RunError })>;

export interface DesignRuns {
    /** Looks across every shop. */
    claim: () => Promise<ClaimedRun | null>;
    /** Answers whether the run still wanted this outcome. */
    finish: (run: ClaimedRun, outcome: RunOutcome) => Promise<boolean>;
    /** Ends what is overdue and deletes sessions past their last day. */
    sweep: () => Promise<void>;
}

/** Answers the requests of owners one at a time. Several of these may run side by side. */
export class StoreAssistantWorker {
    constructor(private readonly dependencies: { runs: DesignRuns; designer: StoreDesigner }) {}

    sweep = () => this.dependencies.runs.sweep();

    async runOnce(): Promise<boolean> {
        const run = await this.dependencies.runs.claim();
        if (!run) return false;
        const started = Date.now();
        const outcome = await this.answer(run);
        const kept = await this.dependencies.runs.finish(run, outcome);
        // Never the words of the owner or a page.
        logger.info("store_assistant.run_finished", { storeId: run.storeId, runId: run.runId, kind: run.request.kind, kept,
            outcome: "error" in outcome ? outcome.error : "OK", durationMs: Date.now() - started,
            inputTokens: outcome.usage?.inputTokens ?? null, outputTokens: outcome.usage?.outputTokens ?? null });
        return true;
    }

    private async answer({ request, runId, original }: ClaimedRun): Promise<RunOutcome> {
        let usage: Usage | null = null;
        try {
            const reply = await this.dependencies.designer.propose(request, `design-run-${runId}`);
            usage = reply.usage;
            return { proposal: readProposal({ ...request, page: original }, reply.result), usage };
        } catch (error) {
            if (error instanceof DesignerFailed) return { error: error.code, usage: error.usage };
            if (error instanceof UnusableProposal) {
                logger.warn("store_assistant.proposal_refused", { runId, reason: error.reason });
                return { error: "INVALID_PROPOSAL", usage };
            }
            return { error: "ASSISTANT_UNAVAILABLE", usage };
        }
    }
}
