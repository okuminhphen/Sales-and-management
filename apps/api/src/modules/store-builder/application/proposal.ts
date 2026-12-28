import { isDeepStrictEqual } from "node:util";
import { unsafeCopy, unsafeQuestion } from "./copy.js";
import { preferenceProblem } from "./preferences.js";
import { pageReferences } from "../../stores/application/storefront-references.js";
import { storefrontConfig, type StorefrontConfig } from "../../stores/application/storefront-config.js";
import { pagePart, proposalFor, type PageChange, type PagePart, type ProposeRequest } from "./assistant.contract.js";

export type ProposedPage = {
    /** A changed page keeps the title of the one it came from. */
    title: string | null; reason: string; tradeoff: string | null; recommended: boolean; changed: PagePart[]; page: StorefrontConfig;
};
export type Proposal = { question: string } | { pages: ProposedPage[] };
type Reason = "invalid_page" | "wrong_answer" | "same_layout" | "one_recommendation" | "not_in_shop" | "promise" | "locked" | "no_change" | "needs_photos" | "palette" | "search" | "pickup";

/** The model answered something the shop may not use. Nothing of the answer is kept. */
export class UnusableProposal extends Error {
    constructor(readonly reason: Reason) { super(reason); }
}

const texts = (value: unknown): string[] => typeof value === "string" ? [value]
    : value && typeof value === "object" ? Object.values(value).flatMap(texts) : [];

type Block = StorefrontConfig["home"][number];
const rejectPhoto = (block: Block) => {
    if ("imageAssetId" in block || "imageAlt" in block) throw new UnusableProposal("not_in_shop");
};
const keepPhoto = (before: Block | undefined, next: Block) => {
    if ((before?.type === "hero" || before?.type === "story") && before.type === next.type && before.imageAssetId) {
        next.imageAssetId = before.imageAssetId;
        if (before.imageAlt !== undefined) next.imageAlt = before.imageAlt;
    }
};

const applyChange = (page: StorefrontConfig, change: PageChange): void => {
    const { home } = page;
    const within = (index: number, end: number) => { if (index >= end) throw new UnusableProposal("invalid_page"); return index; };
    if ("block" in change) rejectPhoto(change.block);
    switch (change.do) {
        case "palette": page.palette = change.palette; break;
        case "fontPair": page.fontPair = change.fontPair; break;
        case "listing": page.listing.layout = change.layout; break;
        case "facets": page.listing.facets = change.facets; break;
        case "detail": page.detail.layout = change.layout; break;
        case "add": home.splice(within(change.at, home.length + 1), 0, change.block); break;
        case "replace":
            keepPhoto(home[within(change.at, home.length)], change.block);
            home[change.at] = change.block;
            break;
        case "remove": home.splice(within(change.at, home.length), 1); break;
        case "move": home.splice(within(change.to, home.length), 0, ...home.splice(within(change.from, home.length), 1)); break;
    }
};

export const changedParts = (before: StorefrontConfig, after: StorefrontConfig): PagePart[] =>
    pagePart.options.filter((part) => JSON.stringify(before[part]) !== JSON.stringify(after[part]));

/** Two pages with the same key differ in words and colours only. */
const layoutKey = ({ home }: StorefrontConfig) => JSON.stringify(home.map((block) =>
    [block.type, "source" in block ? block.source : null, "field" in block ? block.field : null]));

/**
 * Turns the answer of a model into pages the shop can look at, or refuses all of it.
 * The answer is untrusted input: only words, goods and filters the request offered may come back.
 */
export function readProposal(request: ProposeRequest, answer: unknown): Proposal {
    const { solution, page: base } = request;
    const parsed = proposalFor(solution).safeParse(answer);
    if (!parsed.success) throw new UnusableProposal("invalid_page");
    const known = new Set([...request.categories.map(({ id }) => `category:${id}`), ...request.products.map(({ id }) => `product:${id}`),
        ...pageReferences(base).map(({ of, id }) => `${of}:${id}`)]);
    const own = new Set(texts(base.home));
    const evidence = [request.shopName, ...request.products.map(p => p.name), ...request.categories.map(c => c.name),
        request.kind === "options" ? request.description : request.instruction].join("\n");
    const checkCopy = (...items: string[]) => {
        if (items.some(text => unsafeCopy(text, evidence))) throw new UnusableProposal("promise");
    };
    const check = (page: StorefrontConfig): StorefrontConfig => {
        const whole = storefrontConfig(solution).safeParse(page);
        if (!whole.success) throw new UnusableProposal("invalid_page");
        if (pageReferences(whole.data).some(({ of, id }) => !known.has(`${of}:${id}`))) throw new UnusableProposal("not_in_shop");
        checkCopy(...texts(whole.data.home).filter(text => !own.has(text)));
        // Preserve the stored key order only where parsing changed no values.
        for (const part of pagePart.options) {
            if (isDeepStrictEqual(page[part], whole.data[part])) Object.assign(whole.data, { [part]: page[part] });
        }
        return whole.data;
    };
    const proposal = parsed.data;
    if (proposal.outcome === "question") {
        const owner = request.kind === "options" ? request.description : request.instruction;
        if (unsafeQuestion(proposal.question, owner)) throw new UnusableProposal("promise");
        if (request.kind === "refine" && request.locked.length) {
            const names = { palette: "màu", fontPair: "kiểu chữ", home: "trang chủ", listing: "trang danh sách", detail: "trang chi tiết" };
            const locks = "Bạn đang khóa " + [...new Set(request.locked)].map(part => names[part]).join(", ") + ". ";
            if (!/(?<!từ )(?<!\p{L})(?:khóa|khoá|locked)(?!\p{L})/iu.test(proposal.question)) {
                // The saved question has room for 200 characters, including the lock reminder.
                const full = locks + proposal.question;
                return { question: full.length <= 200 ? full : locks + "Bạn muốn mở khóa hay sửa phần khác?" };
            }
            if (!proposal.question.endsWith("?") || /\b(?:palette|fontPair|home|listing|detail|locked)\b/i.test(proposal.question)) {
                return { question: locks + "Bạn muốn mở khóa hay sửa phần khác?" };
            }
        }
        return { question: proposal.question };
    }
    if (proposal.outcome === "options") {
        if (request.kind !== "options") throw new UnusableProposal("wrong_answer");
        const stories = base.home.filter(block => block.type === "story");
        const pages = proposal.options.map(({ page, ...option }) => {
            let story = 0;
            for (const block of page.home) {
                rejectPhoto(block);
                if (block.type === "story") keepPhoto(stories[story++], block);
                if (block.type === "hero" && block.style === "photo") keepPhoto(base.home.find(b => b.type === "hero"), block);
            }
            checkCopy(option.title, option.reason, option.tradeoff);
            return { ...option, changed: [], page };
        });
        if (pages.filter(({ recommended }) => recommended).length !== 1) throw new UnusableProposal("one_recommendation");
        for (const item of pages) item.page = check(item.page);
        const problem = preferenceProblem(request.description, pages, request.hasPhotos);
        if (problem) throw new UnusableProposal(problem);
        if (new Set(pages.map(({ page }) => layoutKey(page))).size !== pages.length) throw new UnusableProposal("same_layout");
        return { pages };
    }
    if (request.kind !== "refine") throw new UnusableProposal("wrong_answer");
    checkCopy(proposal.reason);
    const draft = structuredClone(base);
    for (const change of proposal.changes) applyChange(draft, change);
    const page = check(draft);
    const changed = changedParts(base, page);
    if (changed.length === 0) throw new UnusableProposal("no_change");
    if (changed.some((part) => request.locked.includes(part))) throw new UnusableProposal("locked");
    return { pages: [{ title: null, tradeoff: null, recommended: false, reason: proposal.reason, changed, page }] };
}
