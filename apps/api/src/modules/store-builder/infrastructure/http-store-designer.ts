import axios, { isAxiosError } from "axios";
import { z } from "zod";
import { intakeResult, usage, type IntakeResult, type ProposeRequest, type Usage } from "../application/assistant.contract.js";
import { readIntake } from "../application/intake.js";
import { DesignerFailed, type StoreDesigner } from "../application/store-designer.js";

const failure = z.object({ detail: z.object({ code: z.enum(["TIMEOUT", "ASSISTANT_UNAVAILABLE", "INVALID_PROPOSAL"]), usage: usage.nullable() }) });
const intakeAnswer = z.strictObject({ result: intakeResult, usage });
const proposeAnswer = z.strictObject({ result: z.unknown(), usage });

/** Calls the private service. It ends its own work five seconds before this gives up. */
export class HttpStoreDesigner implements StoreDesigner {
    constructor(private readonly options: { url: string; token: string; timeoutMs?: number }) {}

    async intake(description: string, requestId?: string) {
        const reply = await this.ask<IntakeResult>("intake", { description }, intakeAnswer, requestId);
        return { ...reply, result: readIntake(description, reply.result, reply.usage) };
    }
    async propose(request: ProposeRequest, requestId: string) { return this.ask<unknown>("propose", request, proposeAnswer, requestId); }

    private async ask<T>(path: string, body: object, answer: z.ZodType, requestId?: string): Promise<{ result: T; usage: Usage }> {
        const { url, token, timeoutMs = 44_000 } = this.options;
        try {
            const { data } = await axios.post<unknown>(`${url}/internal/store-builder/${path}`, body, {
                timeout: timeoutMs, maxRedirects: 0, maxContentLength: 200_000,
                headers: { "X-Service-Token": token, ...(requestId && { "X-Request-ID": requestId }) },
            });
            return answer.parse(data) as { result: T; usage: Usage };
        } catch (error) {
            if (error instanceof z.ZodError) throw new DesignerFailed("INVALID_PROPOSAL");
            if (!isAxiosError(error)) throw error;
            const said = failure.safeParse(error.response?.data);
            if (said.success) throw new DesignerFailed(said.data.detail.code, said.data.detail.usage);
            throw new DesignerFailed(error.code === "ECONNABORTED" ? "TIMEOUT" : "ASSISTANT_UNAVAILABLE");
        }
    }
}
