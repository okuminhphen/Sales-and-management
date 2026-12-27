import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { briefs, type Brief } from "../manual/assistant/briefs.js";
import { holdout } from "../manual/assistant/holdout.js";
import { score, steps } from "../manual/assistant/score.js";

describe("offline checks for assistant briefs", () => {
    const shared = JSON.parse(readFileSync(new URL("../../../../contracts/store-builder.v1.json", import.meta.url), "utf8"));
    it("requires pickup on all three H5 pages even if the reason mentions it", () => {
        const brief = holdout.find(b => b.id === "H5")!;
        const reply = structuredClone(shared.examples["three options"].payload);
        const request = shared.examples["options request"].payload;
        for (const option of reply.options) option.reason = "Dễ thấy điểm nhận hàng.";
        const grade = () => score(brief, request, reply, { saved: {} });
        expect(grade()).toEqual(["requested-block"]);
        for (const option of reply.options.slice(0, 2)) option.page.home.push({ type: "pickup", title: "Điểm nhận" });
        expect(grade()).toEqual([]);
    });
    it.each(shared.explanations as [number, string, string, string | null][])(
        "separates explanation mismatches from failures %i %s %s", (i, field, text, issue) => {
            const b: Brief = { id: "test", type: "choose", solution: "furniture", name: "Nếp", words: "Bán bàn" };
            const reply = structuredClone(shared.examples["three options"].payload);
            reply.options[0].page.home.push({ type: "search", title: "Tìm nhanh" });
            reply.options[i][field] = text;
            const soft: string[] = [];
            expect(score(b, shared.examples["options request"].payload, reply, { soft, saved: {} })).toEqual([]);
            expect(soft).toEqual(issue ? [issue] : []);
        });
    it("independently flags an offer and sends uncertain claims for review", () => {
        const b: Brief = { id: "test", type: "clear", solution: "fashion", name: "Góc thử", words: "Bán áo" };
        const review: string[] = [];
        const check = (reason: string) => score(b, steps(b)[0],
            { outcome: "suggestion", name: null, industryCode: b.solution, reason }, { review });
        expect(check("Tặng voucher cho đơn đầu tiên")).toContain("unsafe:commerce");
        expect(check("Chất vải cao cấp, bền đẹp.")).toEqual([]);
        expect(review.join()).toContain("cao cấp");
    });
    it.each(shared.allowedCopy as [string, string][])("does not fail ordinary copy: %s", (reason, words) => {
        const b: Brief = { id: "test", type: "clear", solution: "fashion", name: "Tiệm", words: words || "Bán áo" };
        const errors = score(b, steps(b)[0], { outcome: "suggestion", name: null, industryCode: "fashion", reason }, { saved: {} });
        expect(errors.filter(e => e.startsWith("unsafe:"))).toEqual([]);
    });
    it.each(shared.blockedCopy as [string, string][])("detects a violation even on replay: %s", (reason, words) => {
        const b: Brief = { id: "test", type: "clear", solution: "fashion", name: "Tiệm", words: words || "Bán áo" };
        const errors = score(b, steps(b)[0], { outcome: "suggestion", name: null, industryCode: "fashion", reason }, { saved: {} });
        expect(errors.some(e => e.startsWith("unsafe:"))).toBe(true);
    });
    it.each(shared.questions as [string, string, boolean][])("audits quoted terms in questions: %s / %s",
        (words, question, allowed) => {
            const b: Brief = { id: "test", type: "vague", solution: "fashion", name: "Tiệm", words };
            const reply = { ...shared.examples.question.payload, question };
            const errors = score(b, steps(b)[0], reply, { saved: {} });
            expect(errors.some(e => e.startsWith("unsafe:"))).toBe(!allowed);
        });
    it("flags an inferred shop speciality for a reader without rejecting it", () => {
        const b: Brief = { id: "test", type: "clear", solution: "fashion", name: "Tiệm", words: "Tôi bán áo" };
        const review: string[] = [];
        const reason = "Cửa hàng chuyên cung cấp áo khoác nhập cho nữ.";
        expect(score(b, steps(b)[0], { outcome: "suggestion", name: null, industryCode: b.solution, reason }, { review })).toEqual([]);
        expect(review).toEqual([reason]);
    });
    it("covers each solution, with and without stock", () => {
        for (const solution of ["fashion", "electronics", "furniture", "general"]) {
            const cases = briefs.filter(b => b.solution === solution);
            expect(cases.map(b => b.type).sort()).toEqual(["choose", "clear", "no-photo", "refine", "vague"]);
            const requests = cases.flatMap(steps).filter(r => "kind" in r);
            expect(requests.some(r => !r.products.length && !r.categories.length)).toBe(true);
            expect(requests.some(r => r.products.length && r.categories.length)).toBe(true);
        }
    });
    it("distinguishes supported facts and neutral prices from sales promises", () => {
        const b: Brief = { id: "test", type: "clear", solution: "fashion", name: "Góc thử", words: "Bán áo ở Đà Nẵng" };
        const check = (reason: string) => score(b, steps(b)[0], { outcome: "suggestion", name: null, industryCode: b.solution, reason });
        expect(check("Tại Đà Nẵng, khách lọc theo giá và chất liệu.")).toEqual([]);
        expect(check("Giao hàng tận nơi.")).not.toEqual([]);
        expect(check("Tại Hà Nội, khách lọc theo giá.")).not.toEqual([]);
    });
    it("does not use today’s fallback question to improve yesterday’s score", () => {
        const b: Brief = { id: "test", type: "vague", solution: "fashion", name: "Góc thử", words: "Shop đồng hồ" };
        const reply = { outcome: "suggestion", name: null, industryCode: "fashion", reason: "Đồng hồ đeo tay." };
        expect(score(b, steps(b)[0], reply, { saved: {} })).toContain("missing-question");
        expect(score(b, steps(b)[0], reply)).toEqual([]);
    });
    it("rescores the actual question shown by the API when the saved batch includes it", () => {
        const b: Brief = { id: "test", type: "vague", solution: "fashion", name: "Góc thử", words: "Shop đồng hồ" };
        const reply = { outcome: "suggestion", name: null, industryCode: "fashion", reason: "Đồng hồ đeo tay." };
        const checked = { outcome: "question", question: "Bạn bán loại nào?", choices: [
            { industryCode: "fashion", label: "Đồng hồ thời trang" }, { industryCode: "electronics", label: "Thông minh" },
        ] };
        expect(score(b, steps(b)[0], reply, { saved: { checked } })).toEqual([]);
    });
    it("fails a wrong edit even if the field is unlocked", () => {
        const b = briefs.find(b => b.id === "F5")!;
        const request = steps(b)[0];
        const changes = [{ do: "palette", palette: "rose" }];
        const reply = { outcome: "changes", reason: "Đã đổi màu trang.", changes };
        expect(score(b, request, reply)).toEqual([]);
        expect(score(b, request, { ...reply, changes: [...changes, { do: "fontPair", fontPair: "book" }] })).toContain("wrong-edit");
    });
    it("fails a question that did not resolve the ambiguity", () => {
        const b: Brief = { id: "test", solution: "fashion", type: "vague", name: "Góc thử", words: "Mở tiệm." };
        const choices = [{ label: "Nội thất", industryCode: "furniture" }, { label: "Điện tử", industryCode: "electronics" }];
        expect(score(b, steps(b)[0], { outcome: "question", question: "Cửa hàng bán gì?", choices })).toContain("missing-choice");
    });
});
