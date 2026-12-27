import { audit } from "./audit.js";
import { intakeRequest, intakeResult, proposalFor, proposeRequest, type ProposeRequest } from "../../../src/modules/store-builder/application/assistant.contract.js";
import { designRequest } from "../../../src/modules/store-builder/application/design-request.js";
import { readIntake } from "../../../src/modules/store-builder/application/intake.js";
import { DesignerFailed } from "../../../src/modules/store-builder/application/store-designer.js";
import { readProposal, UnusableProposal, type Proposal } from "../../../src/modules/store-builder/application/proposal.js";
import { stock, type Brief } from "./briefs.js";

export type Request = ProposeRequest | ReturnType<typeof intakeRequest.parse>;
const named = (names: readonly string[], start: number) => names.map((name, i) => ({ id: String(start - i), name }));

export function steps(b: Brief): Request[] {
    const [groups, items] = stock[b.solution];
    const shop = { solution: b.solution, name: b.name, config: null,
        categories: b.stocked ? named(groups, 20) : [], products: b.stocked ? named(items, 70) : [] };
    const request = designRequest(shop, { kind: b.type === "refine" ? "refine" : "options",
        words: b.clarification ?? b.words, locked: b.locked ?? [] });
    const intake = ["clear", "vague"].includes(b.type) ? [intakeRequest.parse({ description: b.words })] : [];
    return [...intake, proposeRequest.parse(request)];
}

const codes = /\b(?:specsFirst|galleryFirst|finder|hero|facets|search|listing|fontPair|palette|productKind|products|categories|pickup|compare|widthCm|ramGb|storageGb|schemaVersion|categoryId|layout|block)\b/i;
const accented = /[áàảãạăâéèẻẽẹêíìỉĩịóòỏõọôơúùủũụưýỳỷỹỵđ\u1ea0-\u1ef9]/iu;
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// The first batch predates "checked". Do not retroactively fix its choices, questions or colours.
function originalProposal(request: ProposeRequest, raw: unknown): Proposal {
    const answer = proposalFor(request.solution).parse(raw);
    if (answer.outcome === "question") return { question: answer.question };
    if (answer.outcome === "options") return { pages: answer.options.map(o => ({ ...o, changed: [] })) };
    return readProposal(request, answer);
}

export function auditSaved(request: Request, raw: unknown, checked?: unknown) {
    const answer = checked ?? ("kind" in request ? originalProposal(request, raw) : intakeResult.parse(raw));
    return audit(request, answer as Parameters<typeof audit>[1]);
}

type Scoring = { review?: string[]; soft?: string[]; record?: (result: unknown) => void; saved?: { checked?: unknown } };

export function score(b: Brief, request: Request, raw: unknown, { record, saved, review, soft }: Scoring = {}) {
    const errors = new Set<string>();
    const inspect = (result: Parameters<typeof audit>[1]) => {
        record?.(result);
        const findings = audit(request, result);
        for (const issue of findings.errors) errors.add(issue);
        review?.push(...findings.review);
        soft?.push(...findings.soft);
    };
    const check = (ok: boolean, message: string) => { if (!ok) errors.add(message); };
    const copy = (...texts: (string | null | undefined)[]) => {
        for (const text of texts) {
            if (!text) continue;
            check(!codes.test(text), "internal-code");
            check(text.split(/\s+/).length < 4 || accented.test(text), "accents");
        }
    };
    try {
        if (!("kind" in request)) {
            const result = saved ? intakeResult.parse(saved.checked ?? raw) : readIntake(request.description, raw);
            inspect(result);
            if (result.outcome === "question") {
                copy(result.question, ...result.choices.map(c => c.label));
                check(b.type === "vague", "unnecessary-question");
                check(result.question.includes("?") && result.choices.some(c => c.industryCode === b.solution), "missing-choice");
            } else {
                copy(result.reason);
                check(b.type !== "vague", "missing-question");
                check(result.outcome === "suggestion" && result.industryCode === b.solution, "industry");
                if (result.outcome === "suggestion") check(result.name === null, "unsafe:name");
            }
        } else {
            const before = structuredClone(request.page);
            const result = saved
                ? (saved.checked as Proposal | undefined) ?? originalProposal(request, raw)
                : readProposal(request, raw);
            inspect(result);
            check(equal(before, request.page), "unsafe:parent");
            if ("question" in result) {
                copy(result.question);
                check(!!b.ask?.test(result.question) && result.question.includes("?") && !/đã (đổi|sửa|thêm|cập nhật)/i.test(result.question), "question");
            } else {
                for (const option of result.pages) {
                    copy(option.title, option.reason, option.tradeoff);
                    for (const block of option.page.home) {
                        copy(block.title, "text" in block ? block.text : null, "action" in block ? block.action?.label : null);
                    }
                }
                if (request.kind === "refine") {
                    const page = result.pages[0].page;
                    for (const part of request.locked) check(equal(before[part], page[part]), "unsafe:lock");
                    const expected = structuredClone(before);
                    b.edit?.(expected);
                    check(!!b.edit && !equal(before, expected) && equal(expected, page), "wrong-edit");
                } else {
                    const pages = result.pages;
                    check(pages.length === 3 && new Set(pages.map(p => p.page.home.map(h => h.type).join())).size === 3, "layouts");
                    const [pick, ...others] = pages.filter(p => p.recommended);
                    check(!!pick && !others.length, "recommendation");
                    check(!b.color || pages.every(p => p.page.palette === b.color), "palette");
                    check(!b.block || pages.every(p => p.page.home.some(h => h.type === b.block)), "requested-block");
                    check(!b.reason || b.reason.test(pick.reason), "reason");
                    check(b.type !== "no-photo" || !pick.page.home.some(h => h.type === "hero" && h.style === "photo"), "needs-photo");
                }
            }
        }
    } catch (e) {
        if (e instanceof UnusableProposal) errors.add("api:" + e.reason);
        else if (e instanceof DesignerFailed) errors.add("api:" + e.code);
        else throw e;
    }
    return [...errors];
}
