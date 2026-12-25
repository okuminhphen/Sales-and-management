import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { pageChoices, type Solution } from "../../src/modules/catalog/application/product-profiles.js";
import { description, intakeRequest, intakeResult, proposalFor, proposeRequest, type ProposeRequest } from "../../src/modules/store-builder/application/assistant.contract.js";
import { readProposal, UnusableProposal } from "../../src/modules/store-builder/application/proposal.js";
import { issuePlaces } from "./support/issuePlaces.js";

type Json = Record<string, unknown>;
const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../../contracts/${name}`, import.meta.url), "utf8"));
const shared = read("store-builder.v1.json") as {
    examples: Record<string, { contract: string; payload: Json }>;
    invalid: { name: string; base: string; patch?: Json; remove?: string[]; at: string }[];
    invalidChanges: { name: string; change: Json }[];
    refused: { name: string; request: string; use: string; sameBlocks?: boolean; recommended?: number[]; block?: Json; code: string }[];
    applied: { request: string; use: string; locked: string[]; changed: string[]; page: Json };
};
const contracts: Record<string, z.ZodType> = {
    intake_request: intakeRequest, intake_result: intakeResult, propose_request: proposeRequest, proposal: proposalFor("furniture"),
};
const places = (contract: string, payload: Json) => issuePlaces(contracts[contract].safeParse(payload).error);
const requestOf = (name: string) => structuredClone(shared.examples[name].payload) as unknown as ProposeRequest;

describe("what the assistant and the API say to each other", () => {
    it.each(Object.entries(shared.examples))("accepts the example %s", (_name, { contract, payload }) => {
        expect(places(contract, payload)).toEqual([]);
    });
    it.each(shared.invalid)("refuses $name", ({ base, patch, remove = [], at }) => {
        const { contract, payload } = structuredClone(shared.examples[base]);
        const wrong = { ...payload, ...patch };
        for (const key of remove) delete wrong[key];
        expect(places(contract, wrong)).toEqual([at]);
    });
    it.each(shared.invalidChanges)("knows no change for $name", ({ change }) => {
        expect(places("proposal", { outcome: "changes", reason: "Theo yêu cầu.", changes: [change] })).not.toEqual([]);
    });
    it("lists the filters and comparisons of each solution for the service that cannot look them up", () => {
        const { solutions } = read("storefront-config.v2.json") as { solutions: Record<Solution, { fields: string[]; kinds: string[] }> };
        for (const solution of Object.keys(solutions) as Solution[]) {
            const codes = (list: { code: string }[]) => list.map(({ code }) => code);
            expect(solutions[solution]).toEqual({ fields: codes(pageChoices(solution).fields), kinds: codes(pageChoices(solution).kinds) });
        }
    });
});

describe("an answer of the assistant", () => {
    const answerOf = ({ use, sameBlocks, recommended, block }: { use: string; sameBlocks?: boolean; recommended?: number[]; block?: Json }) => {
        const payload = structuredClone(shared.examples[use].payload) as { options: { recommended: boolean; page: { home: Json[] } }[] };
        payload.options?.forEach((option, index) => {
            if (sameBlocks) option.page.home = structuredClone(payload.options[0].page.home);
            if (recommended) option.recommended = recommended.includes(index);
            if (block && index === 1) option.page.home.push(block);
        });
        return payload;
    };
    const refusal = (work: () => unknown) => { try { work(); } catch (error) { if (error instanceof UnusableProposal) return error.reason; throw error; } };

    it("gives three pages, one of them recommended", () => {
        const result = readProposal(requestOf("options request"), shared.examples["three options"].payload);
        expect(result).toMatchObject({ pages: [{ title: "Vừa căn hộ", recommended: true, changed: [] }, { recommended: false }, { recommended: false }] });
    });
    it.each(shared.refused)("is refused for $name", ({ request, code, ...change }) => {
        expect(refusal(() => readProposal(requestOf(request), answerOf(change)))).toBe(code);
    });
    it("changes only what it names, and the page it started from stays as it was", () => {
        const { applied } = shared;
        const request = { ...requestOf(applied.request), locked: applied.locked } as ProposeRequest;
        const before = structuredClone(request.page);
        const result = readProposal(request, shared.examples[applied.use].payload);
        expect(result).toEqual({ pages: [{ title: null, tradeoff: null, recommended: false, reason: "Đưa số đo lên trước ảnh, giữ màu.", changed: applied.changed, page: applied.page }] });
        expect(request.page).toEqual(before);
    });
    it.each([
        [{ do: "remove", at: 0 }], [{ do: "remove", at: 3 }], [{ do: "add", at: 5, block: { type: "pickup", title: "Điểm nhận" } }], [{ do: "move", from: 0, to: 1 }],
        [{ do: "add", at: 1, block: { type: "hero", style: "plain", title: "Thêm một tiêu đề" } }],
    ])("is refused when %j leaves no valid page", (change) => {
        expect(refusal(() => readProposal(requestOf("refine request"), { outcome: "changes", reason: "Theo yêu cầu.", changes: [change] }))).toBe("invalid_page");
    });
    it("is refused when nothing changes", () => {
        const same = { outcome: "changes", reason: "Giữ nguyên.", changes: [{ do: "detail", layout: "galleryFirst" }] };
        expect(refusal(() => readProposal(requestOf("refine request"), same))).toBe("no_change");
    });
    it("may keep words and goods the owner put there", () => {
        const request = requestOf("refine request") as ProposeRequest & { page: { home: Json[] } };
        request.page.home = [{ type: "hero", style: "plain", title: "Miễn phí tư vấn", action: { label: "Xem món", to: "product", productId: "777" } }];
        const move = { outcome: "changes", reason: "Theo yêu cầu.", changes: [{ do: "detail", layout: "specsFirst" }] };
        expect(readProposal(request, move)).toMatchObject({ pages: [{ changed: ["detail"], page: { home: request.page.home } }] });
    });
    it("may be a question instead of a change", () => {
        expect(readProposal(requestOf("refine request"), shared.examples["question about a change"].payload))
            .toEqual({ question: "Bạn muốn đổi màu nền hay đổi tiêu đề?" });
    });
});

describe("a description", () => {
    it("loses ways to reach a person before it is kept or sent", () => {
        expect(description.parse("Gọi 0912 345 678 hoặc +84912345678, thư chu.shop@example.com. Bán sofa 2 chỗ, 160 cm."))
            .toBe("Gọi [đã ẩn] hoặc [đã ẩn], thư [đã ẩn]. Bán sofa 2 chỗ, 160 cm.");
    });
});
