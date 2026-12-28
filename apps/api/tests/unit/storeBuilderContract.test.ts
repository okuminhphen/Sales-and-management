import { unsafeCopy } from "../../src/modules/store-builder/application/copy.js";
import { readIntake } from "../../src/modules/store-builder/application/intake.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { pageChoices, type Solution } from "../../src/modules/catalog/application/product-profiles.js";
import { description, intakeRequest, intakeResult, proposalFor, proposeRequest, type ProposeRequest } from "../../src/modules/store-builder/application/assistant.contract.js";
import { readProposal, UnusableProposal } from "../../src/modules/store-builder/application/proposal.js";
import { issuePlaces } from "./support/issuePlaces.js";
import { designRequest } from "../../src/modules/store-builder/application/design-request.js";

type Json = Record<string, unknown>;
const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../../contracts/${name}`, import.meta.url), "utf8"));
const shared = read("store-builder.v1.json") as {
    questions: [string, string, boolean][];
    explanations: [number, string, string, string | null][];
    allowedCopy: [string, string][];
    blockedCopy: [string, string][];
    preferences: [string, string | null][];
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

describe("visible words", () => {
    it.each(shared.allowedCopy)("allows %s", (text, evidence) => expect(unsafeCopy(text, evidence)).toBe(false));
    it.each(shared.blockedCopy)("rejects %s", (text, evidence) => expect(unsafeCopy(text, evidence)).toBe(true));
});

describe("what the assistant and the API say to each other", () => {
    it("never builds an outbound request containing a shop photo", () => {
        const { shopName: name, solution, page, products, categories } = requestOf("options request");
        const story = { type: "story", title: "Góc xưởng", text: "Sáng nay", imageAssetId: "99112233", imageAlt: "Sân phơi" };
        const config = { ...page, home: [story] };
        const request = designRequest({ name, solution, config, products, categories }, { kind: "refine", words: "Đổi màu", locked: ["home"] });
        expect(JSON.stringify(request)).not.toMatch(/imageAssetId|imageAlt|99112233|Sân phơi/);
        expect(story.imageAssetId).toBe("99112233");
    });

    it("builds both requests with the shop's own catalogue and saved page", () => {
        const { shopName: name, solution, page: config, products, categories } = requestOf("options request");
        const shop = { name, solution, config, products, categories };
        for (const kind of ["options", "refine"] as const) {
            const request = designRequest(shop, { kind, words: "Bàn gỗ", locked: ["home"] });
            expect(proposeRequest.parse(request)).toMatchObject({
                kind, solution, shopName: name, page: config, ...pageChoices(solution), categories, products,
                ...(kind === "options" ? { description: "Bàn gỗ" } : { instruction: "Bàn gỗ", locked: ["home"] }),
            });
        }
    });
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

    it.each([1, 2])("carries %i story photos into each new layout in order and rejects supplied images", count => {
        const request = requestOf("options request");
        request.page.home = ["5", "8"].slice(0, count).map(id => ({ type: "story", title: "Xưởng", text: "Sáng", imageAssetId: id, imageAlt: "Gỗ " + id }));
        const answer = answerOf({ use: "three options" });
        for (const option of answer.options.slice(0, 2)) {
            for (let n = 0; n < count; n++) option.page.home.push({ type: "story", title: "Nhà", text: "Chiều" });
        }
        const result = readProposal(request, answer);
        if (!("pages" in result)) throw new Error();
        for (const item of result.pages.slice(0, 2)) expect(item.page.home.slice(-count)).toEqual(
            request.page.home.map(block => ({ ...block, title: "Nhà", text: "Chiều" })));
        expect(result.pages[2].page.home).toEqual(answer.options[2].page.home);
        Object.assign(answer.options[0].page.home.at(-1)!, { imageAssetId: "5" });
        expect(() => readProposal(request, answer)).toThrow();
    });

    it("keeps two story photos with the blocks that move and change words, including locked parts", () => {
        const request = requestOf("refine request");
        if (request.kind !== "refine") throw new Error();
        request.locked = ["listing"];
        request.page.home = ["5", "8"].map(id => ({ type: "story", title: "Góc xưởng", text: "Sáng nay", imageAssetId: id, imageAlt: "Gỗ " + id }));
        const result = readProposal(request, { outcome: "changes", reason: "Đổi thứ tự.", changes: [
            { do: "move", from: 1, to: 0 }, { do: "replace", at: 0, block: { type: "story", title: "Nhà gỗ", text: "Chiều nay" } },
        ] });
        if (!("pages" in result)) throw new Error();
        expect(result.pages[0].page.home).toEqual([{ ...request.page.home[1], title: "Nhà gỗ", text: "Chiều nay" }, request.page.home[0]]);
        expect(JSON.stringify(result.pages[0].page.listing)).toBe(JSON.stringify(request.page.listing));
    });

    it.each(shared.questions)("checks echoes in both question types: %s / %s", (instruction, question, allowed) => {
        const request = { ...requestOf("refine request"), instruction, locked: [] };
        const refine = () => readProposal(request, { outcome: "question", question });
        const intake = () => readIntake(instruction, { ...shared.examples.question.payload, question });
        if (allowed) {
            expect(refine()).toEqual({ question });
            expect(intake()).toMatchObject({ question });
        } else {
            expect(refusal(refine)).toBe("promise");
            expect(intake).toThrow();
        }
    });
    it("does not move the question exception to visible text or choices", () => {
        const description = "Bảo hành 12 tháng";
        const request = { ...requestOf("options request"), description };
        for (const field of ["title", "reason", "tradeoff"]) {
            const answer = answerOf({ use: "three options" });
            Object.assign(answer.options[0], { [field]: description });
            expect(refusal(() => readProposal(request, answer))).toBe("promise");
        }
        const answer = answerOf({ use: "three options", block: { type: "search", title: description } });
        expect(refusal(() => readProposal(request, answer))).toBe("promise");
        const reply = structuredClone(shared.examples.question.payload);
        (reply.choices as Json[])[0].label = description;
        expect(() => readIntake(description, reply)).toThrow();
    });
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
    it("checks suggestions, tradeoffs and questions as well as page copy", () => {
        const request = requestOf("options request");
        for (const field of ["reason", "tradeoff", "title"]) {
            const options = answerOf({ use: "three options" });
            Object.assign(options.options[0], { [field]: "Bảo hành trọn đời" });
            expect(refusal(() => readProposal(request, options))).toBe("promise");
        }
        expect(refusal(() => readProposal(request, { outcome: "question", question: "Ưu đãi 10% nhé?" }))).toBe("promise");
    });
    it.each(shared.preferences)("checks preferences without rewriting pages: %s", (description, code) => {
        const request = { ...requestOf("options request"), description };
        const answer = answerOf({ use: "three options", recommended: [1] });
        Object.assign(answer.options[2].page, { palette: "green" });
        if (code) expect(refusal(() => readProposal(request, answer))).toBe(code);
        else expect(readProposal(request, answer)).toMatchObject({ pages: answer.options });
    });
    it("leaves even a full page intact when only the explanation is inconsistent", () => {
        const request = { ...requestOf("options request"), description: "Cần ô tìm kiếm" };
        const answer = answerOf({ use: "three options" });
        for (const option of answer.options) option.page.home.push({ type: "search", title: "Tìm nhanh" });
        const home = answer.options[0].page.home;
        while (home.length < 8) home.push({ type: "story", title: "Câu chuyện", text: "Chuyện nhà mình" });
        expect(readProposal(request, answer)).toMatchObject({ pages: answer.options });
        Object.assign(answer.options[0], { tradeoff: "Không có ô tìm kiếm." });
        expect(readProposal(request, answer)).toMatchObject({ pages: answer.options });
    });
    it("keeps distinct layouts even when moving search would collapse them", () => {
        const request = { ...requestOf("options request"), description: "Cần ô tìm kiếm" };
        const answer = answerOf({ use: "three options" });
        const search = { type: "search", title: "Tìm theo tên" };
        const blocks = answer.options[0].page.home;
        answer.options[1].page.home = [search, ...blocks];
        blocks.push(search);
        answer.options[2].page.home.push(search);
        expect(readProposal(request, answer)).toMatchObject({ pages: answer.options });
    });
    it("only saves validated keys and trimmed text, including edits on a stale base", () => {
        const request = requestOf("refine request");
        const reply = { outcome: "changes", reason: "Đổi chữ", changes: [{ do: "fontPair", fontPair: "book" }] };
        request.page.home[0].title = "  Góc nhỏ  ";
        const result = readProposal(request, reply);
        expect("pages" in result && result.pages[0].page.home[0].title).toBe("Góc nhỏ");
        Object.assign(request.page.home[0], { hidden: "extra" });
        expect(refusal(() => readProposal(request, reply))).toBe("invalid_page");
    });
    it("keeps the original home bytes even when the stored keys have another order", () => {
        const request = requestOf("refine request");
        request.page.home = [{ title: "Nếp Nhà", type: "hero", style: "plain" }];
        const result = readProposal(request, { outcome: "changes", reason: "Đổi kiểu chữ", changes: [{ do: "fontPair", fontPair: "book" }] });
        expect("pages" in result && result.pages[0].changed).toEqual(["fontPair"]);
        expect("pages" in result && JSON.stringify(result.pages[0].page.home)).toBe(JSON.stringify(request.page.home));
    });
    it("prefixes the actual locks and preserves the model’s explanation", () => {
        const request = requestOf("refine request");
        if (request.kind !== "refine") throw new Error("expected refine");
        const question = "Trang chưa hỗ trợ video. Bạn muốn thay bằng ảnh không?";
        const reply = { outcome: "question", question };
        expect(readProposal(request, reply)).toEqual({ question: "Bạn đang khóa màu. " + question });
        request.locked = ["home", "fontPair", "listing", "detail"];
        expect(readProposal(request, reply)).toEqual({
            question: "Bạn đang khóa trang chủ, kiểu chữ, trang danh sách, trang chi tiết. " + question,
        });
        request.locked = [];
        expect(readProposal(request, reply)).toEqual({ question });
    });
    it("keeps an explanation about a lock and stays within the saved question limit", () => {
        const request = requestOf("refine request");
        const question = "Màu đang bị khóa. Bạn muốn mở khóa để đổi sang xanh không?";
        expect(readProposal(request, { outcome: "question", question })).toEqual({ question });
        const long = "Chưa hỗ trợ " + "video ".repeat(26) + "Bạn muốn dùng ảnh thay thế?";
        const result = readProposal(request, { outcome: "question", question: long });
        expect("question" in result && result.question).toMatch(/^Bạn đang khóa màu\..*\?$/);
        expect("question" in result && result.question.length).toBeLessThanOrEqual(200);
    });
    it("turns a locked-part refusal into a usable question", () => {
        const request = requestOf("refine request");
        const result = readProposal(request, { outcome: "question", question: "Palette đã khóa." });
        expect(result).toEqual({ question: expect.stringMatching(/màu.*\?$/i) });
    });
    it("does not treat a product colour or a negated request as a page preference", () => {
        const request = { ...requestOf("options request"), description: "Bán bàn màu hồng, không dùng nền xanh lá." };
        const answer = answerOf({ use: "three options" });
        Object.assign(answer.options[2].page, { palette: "green" });
        const result = readProposal(request, answer);
        expect("pages" in result && result.pages.map(p => p.page.palette)).toEqual(["cream", "cream", "green"]);
    });
    it("may be a question instead of a change", () => {
        expect(readProposal(requestOf("refine request"), shared.examples["question about a change"].payload))
            .toEqual({ question: "Bạn đang khóa màu. Mình chưa rõ phần cần đổi. Bạn muốn đổi màu nền hay đổi tiêu đề?" });
    });
});

describe("a description", () => {
    it.each([
        "cửa hàng đồ đeo tay, decor nhẹ thôi", "Phụ kiện, giao diện đẹp và sang",
        "Shop đồng hồ, trang màu đỏ, decor đơn giản", "Đồ đeo tay, màu trắng, sang trọng",
        "Shop đồng hồ, tông xanh dương, đơn giản thôi", "Quà tặng, thích màu hồng",
        "Bán đồ dùng, nền kem, trang nhẹ nhàng", "phu kien, decor don gian mau xanh la",
    ])("does not infer an industry from style alone: %s", description => {
        expect(readIntake(description, shared.examples.suggestion.payload).outcome).toBe("question");
    });
    it.each(["Phụ kiện đèn", "Phụ kiện và kem", "Đồ đeo tay thông minh, decor nhẹ thôi", "Phụ kiện điện thoại, nền kem", "Quà tặng gốm, màu hồng"])(
        "keeps concrete goods alongside styling: %s", description => {
            expect(readIntake(description, shared.examples.suggestion.payload).outcome).toBe("suggestion");
        });
    it.each(["Mình muốn đăng bán đồ dùng, chưa biết bắt đầu từ đâu", "Shop đồng hồ, vậy thôi", "Phụ kiện", "Tiệm bán đồng hồ", "Đồ cho nhà mình", "Tui bán đồ dùng cho nhà"])("asks about an ambiguous category: %s", words => {
        const reply = { outcome: "suggestion", industryCode: "fashion", name: null, reason: "Thời trang." };
        expect(readIntake(words, reply)).toMatchObject({ outcome: "question" });
    });
    it.each(["Phụ kiện và bàn", "Bán đồ cho nhà bếp: nồi, chảo", "Đồ dùng học tập cho bé", "Quà tặng gốm sứ", "Shop đồng hồ, váy", "Đồng hồ thông minh", "Phụ kiện thời trang", "Đồ cho nhà mình, bàn ăn", "Bán túi và phụ kiện"])("keeps a specific description: %s", words => {
        const reply = { outcome: "suggestion", industryCode: "electronics", name: null, reason: "Mặt hàng điện tử." };
        expect(readIntake(words, reply)).toEqual(reply);
    });
    it("keeps a question the model already asked", () => {
        const question = { outcome: "question", question: "Đồng hồ nào?", choices: [
            { industryCode: "fashion", label: "Đeo tay" }, { industryCode: "electronics", label: "Thông minh" },
        ] };
        expect(readIntake("Đồng hồ", question)).toEqual(question);
    });
    it("does not give the shop a name the owner never mentioned", () => {
        const result = readIntake("Bán sofa", shared.examples.suggestion.payload);
        expect(result).toMatchObject({ outcome: "suggestion", name: null });
    });
    it("checks even an intake answer for promises", () => {
        expect(() => readIntake("Bán sofa", { ...shared.examples.suggestion.payload, reason: "Giá tốt" })).toThrow();
    });
    it("loses ways to reach a person before it is kept or sent", () => {
        expect(description.parse("Gọi 0912 345 678 hoặc +84912345678, thư chu.shop@example.com. Bán sofa 2 chỗ, 160 cm."))
            .toBe("Gọi [đã ẩn] hoặc [đã ẩn], thư [đã ẩn]. Bán sofa 2 chỗ, 160 cm.");
    });
});
